// Notification de la grille du jour (depuis le 22/12/2026).
// Le joueur qui le demande reçoit chaque matin un message sur son appareil, même Quotidien fermé, s'il a une grille
// ce jour-là et n'est pas encore venu. C'est la notification standard des navigateurs (« Web Push ») :
// - ce fichier demande l'autorisation, abonne l'appareil et confie l'abonnement à la base (q_notif_abonner) ;
// - sw.js, lancé par le navigateur à l'arrivée du message, affiche la notification et ouvre le jeu quand on la touche ;
// - la base choisit chaque matin qui prévenir, et la fonction « notif-quotidien » envoie (voir
//   sql/2026-12-22_notifications.sql et supabase/functions/notif-quotidien).
// Appareils : Android, ordinateur (Chrome, Edge, Firefox, Safari). Sur iPhone et iPad, Apple n'autorise la notification
// d'un site que s'il est installé sur l'écran d'accueil (iOS 16.4 ou plus) : le manifeste (manifest.webmanifest) n'est
// donc ajouté à la page qu'au moment où le joueur le demande, pour que le raccourci des autres reste un simple favori.
// Interrupteur : « notification » dans config.js ; « notificationCle » est la clé publique d'envoi (sans elle, rien).
// Rien n'est gardé ici hors l'adresse de l'abonnement (quotidien_notif_<identifiant>), pour savoir s'il est actif.
(function () {
  "use strict";
  const cfg = window.QUOTIDIEN_CONFIG || {}, api = window.QuotidienAPI;
  const cle = (pid) => "quotidien_notif_" + pid;
  const memoire = {};
  function lire(pid) { if (cle(pid) in memoire) return memoire[cle(pid)]; try { return JSON.parse(localStorage.getItem(cle(pid))); } catch (e) { return null; } }
  function ecrire(pid, v) { try { localStorage.setItem(cle(pid), JSON.stringify(v)); delete memoire[cle(pid)]; } catch (e) { memoire[cle(pid)] = v; } }
  function effacer(pid) { delete memoire[cle(pid)]; try { localStorage.removeItem(cle(pid)); } catch (e) {} }

  const iphone = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const installe = () => navigator.standalone === true || !!(window.matchMedia && window.matchMedia("(display-mode: standalone)").matches);
  const possible = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window && window.isSecureContext !== false;

  // « indisponible » : pas de clé d'envoi, ou navigateur sans notification. « iphone » : possible après installation sur
  // l'écran d'accueil. « refusee » : le joueur a bloqué les notifications du site. « possible » : il suffit de demander.
  // « active » : cet appareil est abonné.
  function etat(pid) {
    if (!cfg.notificationCle || !pid || !api) return "indisponible";
    if (!possible()) return iphone() && !installe() ? "iphone" : "indisponible";
    if (Notification.permission === "denied") return "refusee";
    return Notification.permission === "granted" && lire(pid) ? "active" : "possible";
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
  async function confier(pid, ab) {
    const j = ab.toJSON(), k = j.keys || {};
    const r = await api.rpc("q_notif_abonner", { p_id: pid, p_abonnement: { endpoint: j.endpoint, p256dh: k.p256dh, auth: k.auth } });
    if (!r || !r.ok) return false;
    ecrire(pid, { endpoint: j.endpoint });
    return true;
  }

  // À appeler dans le geste du joueur (un toucher) : les navigateurs refusent la question sinon.
  // Réponse : { ok: true } ou { ok: false, raison: "refusee" | "ignoree" | "serveur" | "appareil" }.
  async function activer(pid) {
    if (etat(pid) === "indisponible" || etat(pid) === "iphone") return { ok: false, raison: "appareil" };
    let perm;
    try { perm = await Notification.requestPermission(); } catch (e) { return { ok: false, raison: "appareil" }; }
    if (perm !== "granted") return { ok: false, raison: perm === "denied" ? "refusee" : "ignoree" };
    let ab;
    try { ab = await abonnement(true); } catch (e) { return { ok: false, raison: "appareil" }; }
    try { return (await confier(pid, ab)) ? { ok: true } : { ok: false, raison: "serveur" }; } catch (e) { return { ok: false, raison: "serveur" }; }
  }

  // L'appareil n'est plus prévenu. La base est prévenue d'abord : si elle ne répond pas, le navigateur se désabonne
  // quand même, et l'abonnement mort sera retiré au premier envoi refusé.
  async function desactiver(pid) {
    const garde = lire(pid);
    let ab = null;
    try { ab = possible() ? await abonnement(false) : null; } catch (e) { ab = null; }
    const adresse = (ab && ab.endpoint) || (garde && garde.endpoint);
    if (adresse) { try { await api.rpc("q_notif_desabonner", { p_id: pid, p_endpoint: adresse }); } catch (e) { /* voir plus haut */ } }
    if (ab) { try { await ab.unsubscribe(); } catch (e) {} }
    effacer(pid);
    return { ok: true };
  }

  // Au démarrage : un abonnement peut disparaître (autorisation retirée, données du navigateur effacées) ou changer
  // d'adresse. Disparu : l'appareil redevient « à activer ». Changé : la nouvelle adresse est confiée à la base.
  async function verifier(pid) {
    const garde = lire(pid);
    if (!garde || !possible() || !cfg.notificationCle) return;
    try {
      if (Notification.permission !== "granted") return effacer(pid);
      const ab = await abonnement(false);
      if (!ab) return effacer(pid);
      if (ab.endpoint !== garde.endpoint) await confier(pid, ab);
    } catch (e) { /* on réessaiera à la prochaine visite */ }
  }

  // iPhone : le manifeste fait du raccourci de l'écran d'accueil une application, seule forme où Apple autorise la
  // notification. Il n'est ajouté qu'à la demande (voir en tête de fichier).
  function preparerInstallation() {
    if (document.querySelector('link[rel="manifest"]')) return;
    const l = document.createElement("link"); l.rel = "manifest"; l.href = "manifest.webmanifest";
    document.head.appendChild(l);
  }

  window.QuotidienNotif = { etat, activer, desactiver, verifier, preparerInstallation, installe };
})();
