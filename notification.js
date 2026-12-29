// Notifications. Deux choix séparés, chacun demandé par le joueur :
// - « grille » (depuis le 22/12/2026) : chaque matin où une grille l'attend, s'il n'est pas encore venu ;
// - « parties » (depuis le 28/12/2026) : un ami l'invite, ou c'est à lui de jouer. Toucher le message ouvre la partie.
// Le message arrive même Quotidien fermé. C'est la notification standard des navigateurs (« Web Push ») :
// - ce fichier demande l'autorisation, abonne l'appareil et confie l'abonnement à la base (q_notif_abonner) ;
// - sw.js, lancé par le navigateur à l'arrivée du message, affiche la notification et ouvre le jeu quand on la touche ;
// - la base choisit chaque matin qui prévenir, et la fonction « notif-quotidien » envoie (voir
//   sql/2026-12-22_notifications.sql et supabase/functions/notif-quotidien) ; entre amis, l'envoi part de l'invitation
//   ou du coup joué (sql/2026-12-28_notifications_amis.sql).
// Appareils : Android, ordinateur (Chrome, Edge, Firefox, Safari). Sur iPhone et iPad, Apple n'autorise la notification
// d'un site que s'il est installé sur l'écran d'accueil (iOS 16.4 ou plus) : le manifeste (manifest.webmanifest) n'est
// donc ajouté à la page qu'au moment où le joueur le demande, pour que le raccourci des autres reste un simple favori.
// Interrupteur : « notification » dans config.js ; « notificationCle » est la clé publique d'envoi (sans elle, rien).
// Gardé ici (quotidien_notif_<identifiant>) : l'adresse de l'abonnement, le joueur et ses deux choix, pour savoir ce qui est actif.
(function () {
  "use strict";
  const cfg = window.QUOTIDIEN_CONFIG || {}, api = window.QuotidienAPI;
  const cle = (pid) => "quotidien_notif_" + pid;
  const memoire = {};
  function lire(pid) { if (cle(pid) in memoire) return memoire[cle(pid)]; try { return JSON.parse(localStorage.getItem(cle(pid))); } catch (e) { return null; } }
  function ecrire(pid, v) { try { localStorage.setItem(cle(pid), JSON.stringify(v)); delete memoire[cle(pid)]; } catch (e) { memoire[cle(pid)] = v; } }
  function effacer(pid) { delete memoire[cle(pid)]; try { localStorage.removeItem(cle(pid)); } catch (e) {} }

  // Un abonnement d'avant le 28/12/2026 n'a que la grille du jour.
  const choix = (pid) => { const g = lire(pid); return { grille: !!g && g.grille !== false, parties: !!g && g.parties === true }; };

  const iphone = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const installe = () => navigator.standalone === true || !!(window.matchMedia && window.matchMedia("(display-mode: standalone)").matches);
  const possible = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window && window.isSecureContext !== false;

  // « indisponible » : pas de clé d'envoi, ou navigateur sans notification. « iphone » : possible après installation sur
  // l'écran d'accueil. « refusee » : le joueur a bloqué les notifications du site. « possible » : il suffit de demander.
  // « active » : cet appareil est abonné (genre « grille » ou « parties » : à ces messages-là).
  function etat(pid, genre) {
    if (!cfg.notificationCle || !pid || !api) return "indisponible";
    if (!possible()) return iphone() && !installe() ? "iphone" : "indisponible";
    if (Notification.permission === "denied") return "refusee";
    return Notification.permission === "granted" && lire(pid) && (!genre || choix(pid)[genre]) ? "active" : "possible";
  }

  // Clé publique (base64url) → octets, forme attendue par le navigateur.
  function octets(b64) {
    const t = atob((b64 + "===".slice((b64.length + 3) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(t, c => c.charCodeAt(0));
  }
  const b64url = (tampon) => btoa(String.fromCharCode(...new Uint8Array(tampon))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  // Un abonnement pris avec une autre clé d'envoi (clé changée côté serveur) ne recevrait plus rien : on le refait.
  const memeCle = (ab) => !ab.options || !ab.options.applicationServerKey || b64url(ab.options.applicationServerKey) === cfg.notificationCle;

  async function abonnement(creer) {
    const reg = await navigator.serviceWorker.register("sw.js");
    await navigator.serviceWorker.ready;
    let ab = await reg.pushManager.getSubscription();
    if (ab && !memeCle(ab)) { await ab.unsubscribe(); ab = null; }
    if (!ab && creer) ab = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: octets(cfg.notificationCle) });
    return ab;
  }
  async function confier(pid, ab, joueur, c) {
    const j = ab.toJSON(), k = j.keys || {};
    const r = await api.rpc("q_notif_abonner", { p_id: pid, p_abonnement: { endpoint: j.endpoint, p256dh: k.p256dh, auth: k.auth }, p_joueur: joueur, p_choix: c });
    if (!r || !r.ok) return false;
    ecrire(pid, { endpoint: j.endpoint, joueur, grille: c.grille, parties: c.parties });
    return true;
  }

  // À appeler dans le geste du joueur (un toucher) : les navigateurs refusent la question sinon.
  // Réponse : { ok: true } ou { ok: false, raison: "refusee" | "ignoree" | "serveur" | "appareil" }.
  // genres : ce que le joueur vient de demander ("grille", "parties" ou les deux) ; ses autres choix ne changent pas.
  async function activer(pid, joueur, genres) {
    if (etat(pid) === "indisponible" || etat(pid) === "iphone") return { ok: false, raison: "appareil" };
    let perm;
    try { perm = await Notification.requestPermission(); } catch (e) { return { ok: false, raison: "appareil" }; }
    if (perm !== "granted") return { ok: false, raison: perm === "denied" ? "refusee" : "ignoree" };
    let ab;
    try { ab = await abonnement(true); } catch (e) { return { ok: false, raison: "appareil" }; }
    const c = choix(pid); genres.forEach(g => { c[g] = true; });
    try { return (await confier(pid, ab, joueur, c)) ? { ok: true } : { ok: false, raison: "serveur" }; } catch (e) { return { ok: false, raison: "serveur" }; }
  }

  // Un des deux choix s'arrête. Le dernier arrêté : l'appareil n'est plus abonné du tout. La base est prévenue d'abord : si elle ne répond pas, le navigateur se désabonne
  // quand même, et l'abonnement mort sera retiré au premier envoi refusé.
  async function desactiver(pid, joueur, genre) {
    const garde = lire(pid), c = choix(pid); c[genre] = false;
    let ab = null;
    try { ab = possible() ? await abonnement(false) : null; } catch (e) { ab = null; }
    if (ab && (c.grille || c.parties)) { try { return { ok: await confier(pid, ab, joueur, c) }; } catch (e) { return { ok: false }; } }
    const adresse = (ab && ab.endpoint) || (garde && garde.endpoint);
    if (adresse) { try { await api.rpc("q_notif_desabonner", { p_id: pid, p_endpoint: adresse }); } catch (e) { /* voir plus haut */ } }
    if (ab) { try { await ab.unsubscribe(); } catch (e) {} }
    effacer(pid);
    return { ok: true };
  }

  // Au démarrage : un abonnement peut disparaître (autorisation retirée, données du navigateur effacées) ou changer
  // d'adresse. Disparu : l'appareil redevient « à activer ». Changé : la nouvelle adresse est confiée à la base.
  // Un compte ouvert ou fermé change le joueur de cet appareil : l'abonnement le suit, avec les mêmes choix. Sans cela,
  // l'appareil recevrait encore les invitations du joueur d'avant.
  async function verifier(pid, joueur) {
    let garde = lire(pid), ancien = null;
    if (!possible() || !cfg.notificationCle) return;
    if (!garde) { try { ancien = Object.keys(localStorage).filter(k => k.indexOf("quotidien_notif_") === 0).map(k => k.slice(16)).find(x => x !== pid && (lire(x) || {}).endpoint) || null; } catch (e) {} }
    if (!garde && !ancien) return;
    const oublier = () => { effacer(pid); if (ancien) effacer(ancien); };
    try {
      if (Notification.permission !== "granted") return oublier();
      const ab = await abonnement(false);
      if (!ab) return oublier();
      const c = choix(ancien || pid);
      if (ancien) { if (await confier(pid, ab, joueur, c)) effacer(ancien); return; }
      if (ab.endpoint !== garde.endpoint || garde.joueur !== joueur) await confier(pid, ab, joueur, c);
    } catch (e) { /* on réessaiera à la prochaine visite */ }
  }

  // iPhone : le manifeste fait du raccourci de l'écran d'accueil une application, seule forme où Apple autorise la
  // notification. Il n'est ajouté qu'à la demande (voir en tête de fichier).
  function preparerInstallation() {
    if (document.querySelector('link[rel="manifest"]')) return;
    const l = document.createElement("link"); l.rel = "manifest"; l.href = "manifest.webmanifest";
    document.head.appendChild(l);
  }

  // Essai (29/12/2026) : un message pour cet appareil seulement, une dizaine de secondes après la demande.
  // Réponse : { ok: true } ou { ok: false, raison: "absent" | "trop" | "serveur" }.
  // Une adresse morte pour le service : le navigateur, lui, la rendrait encore. On la jette, pour que réactiver en donne une neuve.
  async function jeter(pid) { effacer(pid); try { const ab = await abonnement(false); if (ab) await ab.unsubscribe(); } catch (e) {} }
  async function essayer(pid, joueur) {
    await verifier(pid, joueur);                       // un abonnement disparu ou changé d'adresse est remis d'aplomb d'abord
    const g = lire(pid); if (!g || !g.endpoint) return { ok: false, raison: "absent" };
    try { const r = await api.rpc("q_notif_essai", { p_id: pid, p_endpoint: g.endpoint });
      if (r && r.ok) return { ok: true };
      if (r && r.raison === "inconnu") { await jeter(pid); return { ok: false, raison: "absent" }; }
      return { ok: false, raison: r && r.raison === "trop" ? "trop" : "serveur" };
    } catch (e) { return { ok: false, raison: "serveur" }; }
  }
  // Où en est-il ? « attente », « ok » (parti), « morte » (appareil plus joignable : à réactiver), « refus », ou null sans réseau.
  async function essaiEtat(pid) {
    const g = lire(pid); if (!g) return "morte";
    try { const r = await api.rpc("q_notif_essai_etat", { p_id: pid, p_endpoint: g.endpoint }), e = r && r.ok ? r.etat : null; if (e === "morte") await jeter(pid); return e; } catch (e) { return null; }
  }
  // Vrai si ce téléphone a reçu un essai depuis cette heure, même sans l'avoir montré (noté par sw.js).
  async function essaiRecu(depuis) {
    try { const r = await (await caches.open("essai-notif")).match("recu"); return !!r && Number(await r.text()) >= depuis; } catch (e) { return false; }
  }
  const systeme = () => iphone() ? "iphone" : /Android/.test(navigator.userAgent) ? "android" : "ordinateur";

  window.QuotidienNotif = { essayer, essaiEtat, essaiRecu, systeme, etat, choix, activer, desactiver, verifier, preparerInstallation, installe };
})();
