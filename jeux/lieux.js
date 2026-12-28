// Où ça ? : le code du jeu, chargé quand on l'ouvre (voir « Jeux chargés à la demande » dans index.html).
// Seul, chacun pour soi (2 à 12) ou en équipes. Le serveur tient tout : lieux, positions, distances, points, chronos
// (sql/2026-12-28_ou_ca.sql). Ce téléphone reçoit le nom du lieu, et sa position une fois le temps fini. La carte est dans
// planisphere.js ; ses fonds, dans planispheres/, sont téléchargés dès le salon.
  let ticLx = null, vueLx = null, secLx = 0, forceLx = 0, podiumLx = null, carteLx = null;
  const lienLx = (code) => location.origin + location.pathname + "?lieux=" + code;
  const mentionVisiteurLx = () => visiteurLieux ? `<p class="visiteur-defi">Quotidien est un jeu de mots en cours de test. Ici, tu joues seulement à « Où ça ? »</p>` : "";
  const ptsLx = (n) => LXX.points(n);
  const listeLx = (l) => l.length > 1 ? l.slice(0, -1).join(", ") + " et " + l[l.length - 1] : l[0] || "";
  const dessinLx = (g, m, taille) => htmlAvatarJoueur(m, taille, Math.max(0, g.membres.indexOf(m)));
  const enEquipesLx = (g) => !g.solo && g.reglages.mode === "equipes";
  // Ce qui marque : un joueur ou une équipe. { camp, nom, moi, membres, img(taille), …l'état envoyé par le serveur }.
  function campsLx(g) {
    const m = g.manche, eq = enEquipesLx(g); if (!m) return [];
    return m.camps.map(c => { const l = g.membres.filter(x => x.joue && x.camp === c.camp), parti = !eq && !l.length ? g.membres.find(x => x.siege === c.camp) : null, moi = l.some(x => x.moi), E = LXX.EQUIPES[c.camp];
      return Object.assign({}, c, { membres: l, moi, nom: eq ? E.nom : l[0] ? l[0].pseudo : parti ? parti.pseudo : "Parti", img: (t) => eq ? `<span class="qz-eq" style="width:${t}px;height:${t}px;font-size:${Math.round(t * .62)}px" aria-hidden="true">${E.ico}</span>` : l[0] || parti ? dessinLx(g, l[0] || parti, t) : `<span class="qz-eq" style="width:${t}px;height:${t}px" aria-hidden="true">👋</span>` }); });
  }
  const nomCampLx = (g, c) => `${esc(c.nom)}${c.moi ? (enEquipesLx(g) ? " (vous)" : " (toi)") : ""}`;
  const classesLx = (g) => campsLx(g).sort((a, b) => b.points - a.points || a.temps - b.temps || a.camp - b.camp), rangLx = (l, x) => l.findIndex(y => y.points === x.points && (y.temps === x.temps || !x.points));
  // L'écran ne s'éteint pas pendant une partie. Le système lâche ce verrou à l'arrière-plan : il est redemandé au retour.
  let veilleLx = null, veilleLxVoulue = false;
  async function veillerLx(oui) {
    if (oui === veilleLxVoulue && (!oui || (veilleLx && !veilleLx.released))) return; veilleLxVoulue = oui;
    if (!oui) { const v = veilleLx; veilleLx = null; if (v) v.release().catch(() => {}); return; }
    if (!navigator.wakeLock || document.hidden) return;
    try { const v = await navigator.wakeLock.request("screen"); if (!veilleLxVoulue || (veilleLx && !veilleLx.released)) v.release().catch(() => {}); else veilleLx = v; } catch (e) {}
  }
  function arreterLx() { veillerLx(false); clearTimeout(sondeLx); clearInterval(ticLx); sondeLx = ticLx = null; salonLx = null; retirerCarteLx(); etatSalonLx = null; vueLx = null; podiumLx = null; }

  // ---------- L'accueil du jeu ----------
  function ouvrirLieux(depuisAmis) {
    if (typeof depuisAmis === "boolean") lxDepuisAmis = depuisAmis;
    quitterJeuPrincipal(); arreterLx();
    if (!lxOuvertTrace) { lxOuvertTrace = true; journalLx("ouverture", {}); }
    afficherEcran("lieux"); rendreLxAccueil();
    if (amis.profil) { pouls(); planifierPouls(); }
  }
  const choixLx = (id, l) => `<div class="bac-themes" id="${id}">${l.map(([v, lib, on]) => `<button type="button" data-v="${v}" class="${on ? "on" : ""}" aria-pressed="${!!on}">${lib}</button>`).join("")}</div>`;
  const choixReglagesLx = (id, r) => `<p class="small" style="margin:0">Carte</p>${choixLx(id + "-carte", LXX.CARTES.map(x => [x.id, `${x.ico} ${x.nom}`, r.carte === x.id]))}
      <p class="small" style="margin:10px 0 0">Difficulté</p>${choixLx(id + "-niveau", LXX.NIVEAUX.map(x => [x.id, x.nom, r.niveau === x.id]))}
      <p class="small" style="margin:10px 0 0">Longueur</p>${choixLx(id + "-lieux", LXX.LIEUX.map(n => [n, `${n} lieux`, r.lieux === n]))}
      <p class="small" style="margin:10px 0 0">Temps par lieu</p>${choixLx(id + "-calme", [["non", "20 secondes", !r.calme], ["oui", "40 secondes", r.calme]])}`;
  // Une pression sur un réglage : { carte }, { niveau }, { lieux } ou { calme }.
  const reglageLx = (cle, b) => ({ [cle]: cle === "lieux" ? Number(b.dataset.v) : cle === "calme" ? b.dataset.v === "oui" : b.dataset.v });
  const REGLAGES_LX = ["carte", "niveau", "lieux", "calme"], longueurLx = (r) => `${LXX.carte(r.carte).nom}, ${LXX.niveau(r.niveau).nom.toLowerCase()}, ${r.lieux} lieux`;
  function rendreLxAccueil() {
    const el = $("ecran-lieux"), e = LXX.memoire(profilDefi()), salons = e.salons, rec = e.records[LXX.cleRecord(e.seul)];
    barreBac(false); fondLx(e.seul.carte).catch(() => {});
    el.innerHTML = `${mentionVisiteurLx()}<span class="mode-badge lieux">Où ça ?</span><h2 class="titre-ecran" style="margin-top:4px">Pose le doigt au bon endroit</h2>
      <p class="sous-ecran">La roulette s'arrête sur une ville, un monument ou un pays. Tu le places sur une carte sans noms, en 20 secondes. Plus tu es près, plus tu marques : 100 points pile dessus.</p>${boutonRegles("lieux")}
      ${visiteurLieux ? "" : `<div class="panel" id="lx-seul"><h2>Jouer seul</h2>
        ${e.solo ? `<button class="btn btn-jaune btn-large" id="lx-reprendre">Reprendre ma partie</button><p class="small" style="margin:6px 0 10px">${esc(e.solo.titre || "")}</p>` : ""}
        <div id="lx-seul-reglages">${choixReglagesLx("qs", e.seul)}</div>
        ${rec ? `<p class="small" id="lx-record" style="margin:10px 0 0">🏆 Ton record (${longueurLx(e.seul)}) : <strong>${ptsLx(rec)}</strong> sur ${LXX.maximum(e.seul.lieux)}</p>` : ""}
        <div class="actions-fin"><button class="btn ${e.solo ? "" : "btn-jaune "}btn-large" id="lx-solo">${e.solo ? "Nouvelle partie" : "Jouer seul"}</button></div><p class="cr-err" id="lx-solo-err" role="alert"></p></div>`}
      <div class="panel"><h2>Jouer entre amis</h2>
        <p class="small" style="margin:0">De ${LXX.MIN} à ${LXX.MAX} joueurs, chacun sur son téléphone. Chacun pour soi ou en équipes.</p>
        <div class="actions-fin"><div class="rang"><button class="btn btn-jaune" id="lx-creer">Créer un salon</button><button class="btn" id="lx-rejoindre">J'ai un code</button></div></div></div>
      <div id="lx-form"></div>
      ${amisActif() ? `<div class="panel" id="lx-amis" data-jeu="lieux" data-salon="">${htmlAmisEnLigne("")}</div>` : ""}
      ${salons.length ? `<div class="panel" id="lx-salons"><h2>Mes salons</h2>${salons.slice(0, 6).map(x => `<div class="amis-ligne"><div class="qui"><strong>${esc(x.titre)}</strong><span class="small">${esc(x.code)}</span></div><button class="btn" data-salon="${esc(x.code)}">Ouvrir</button></div>`).join("")}</div>` : ""}`;
    const ouvrir = $("lx-reprendre"); if (ouvrir) ouvrir.addEventListener("click", () => ouvrirSalonLx(e.solo.code));
    if ($("lx-solo")) $("lx-solo").addEventListener("click", () => lancerSoloLx());
    REGLAGES_LX.forEach(cle => el.querySelectorAll(`#qs-${cle} button`).forEach(b => b.addEventListener("click", () => {
      const r = reglageLx(cle, b), y = scrollY; LXX.reglerSeul(profilDefi(), r); rendreLxAccueil(); window.scrollTo(0, y); const f = el.querySelector(`#qs-${cle} [data-v="${b.dataset.v}"]`); if (f) f.focus({ preventScroll: true }); })));
    $("lx-creer").addEventListener("click", () => amis.profil ? defierAmis([], "lieux") : formulaireLx(true));
    $("lx-rejoindre").addEventListener("click", () => formulaireLx(false));
    el.querySelectorAll("#lx-salons [data-salon]").forEach(b => b.addEventListener("click", () => ouvrirSalonLx(b.dataset.salon)));
    const za = $("lx-amis"); if (za) brancherAmisEnLigne(za);
    brancherNav(el);
  }
  // Seul : la partie part aussitôt. Elle se garde sur le serveur : on peut fermer l'application et la reprendre.
  async function lancerSoloLx() {
    const b = $("lx-solo"), r = LXX.memoire(profilDefi()).seul, pseudo = (amis.profil && amis.profil.pseudo) || pseudoPropre(store.get("quotidien_pseudo")) || "Toi"; if (b.disabled) return;
    b.disabled = true; $("lx-solo-err").textContent = ""; debloquerSonCh();
    try {
      const x = await API.rpc("ou_creer", { p_joueur: joueurDefi(), p_pseudo: pseudo, p_solo: true, p_reglages: r }); if (ecranCourant !== "lieux" || salonLx) return;
      if (!x || !x.ok) throw new Error(RAISONS_LX[x && x.raison] || "Impossible de lancer la partie.");
      journalLx("solo_lance", { carte: r.carte, niveau: r.niveau, lieux: r.lieux }); ouvrirSalonLx(x.code);
    } catch (e) { if ($("lx-solo-err")) { $("lx-solo-err").textContent = e.message && !/fetch|abort|network/i.test(e.message) ? e.message : "Connexion impossible. Vérifie ta connexion puis réessaie."; b.disabled = false; } }
  }
  const champPseudoLx = () => `<label class="small" for="lx-champ-pseudo">Ton pseudo (visible par les autres joueurs)</label>
    <input class="champ" id="lx-champ-pseudo" maxlength="16" autocomplete="nickname" value="${esc((amis.profil && amis.profil.pseudo) || store.get("quotidien_pseudo") || "")}" placeholder="Ex. Mat" required>`;
  function formulaireLx(creer) {
    const zone = $("lx-form");
    zone.innerHTML = `<div class="panel"><h2>${creer ? "Créer un salon" : "Rejoindre un salon"}</h2><form id="lx-form-salon">
        ${creer ? "" : `<label class="small" for="lx-champ-code">Code du salon (6 caractères)</label><input class="champ" id="lx-champ-code" maxlength="6" autocapitalize="characters" autocomplete="off" placeholder="Ex. 4C59K7" style="margin-bottom:10px;text-transform:uppercase" required>`}
        ${champPseudoLx()}
        <div class="actions" style="margin-top:10px"><button class="btn primary btn-large" type="submit">${creer ? "Créer le salon" : "Rejoindre"}</button></div><p class="cr-err" id="lx-err" role="alert"></p></form></div>`;
    zone.scrollIntoView({ behavior: "smooth", block: "center" });
    $("lx-form-salon").addEventListener("submit", async (ev) => {
      ev.preventDefault(); const pseudo = pseudoPropre($("lx-champ-pseudo").value); if (!pseudo) { $("lx-err").textContent = "Choisis un pseudo."; return; }
      store.set("quotidien_pseudo", pseudo); const b = ev.target.querySelector("[type=submit]"), lib = b.textContent; b.disabled = true; b.textContent = "Un instant…";
      try {
        const code = creer ? "" : $("lx-champ-code").value.toUpperCase().replace(/[^A-Z0-9]/g, "");
        const r = creer ? await API.rpc("ou_creer", { p_joueur: joueurDefi(), p_pseudo: pseudo }) : await API.rpc("ou_rejoindre", { p_code: code, p_joueur: joueurDefi(), p_pseudo: pseudo });
        if (!r || !r.ok) throw new Error(RAISONS_LX[r && r.raison] || (creer ? "Création impossible." : "Impossible de rejoindre ce salon."));
        if (creer) journalLx("salon_cree", {}); else if (!r.deja) journalLx("salon_rejoint", {});
        assurerProfilAmis(pseudo); ouvrirSalonLx(creer ? r.code : code, creer);
      } catch (e) { $("lx-err").textContent = e.message && !/fetch|abort|network/i.test(e.message) ? e.message : "Connexion impossible. Vérifie ta connexion puis réessaie."; b.disabled = false; b.textContent = lib; }
    });
  }

  // ---------- Un salon : entrer, suivre l'état ----------
  // Invitation acceptée, en bandeau ou dans une conversation : on entre avec le pseudo du profil, sans formulaire.
  async function rejoindreSalonLx(code, conv) {
    const pseudo = (amis.profil && amis.profil.pseudo) || pseudoPropre(store.get("quotidien_pseudo"));
    if (pseudo) { try { const r = await API.rpc("ou_rejoindre", { p_code: code, p_joueur: joueurDefi(), p_pseudo: pseudo }); if (r && r.ok && !r.deja) journalLx("salon_rejoint", { par: "invitation" }); } catch (e) {} }
    return ouvrirSalonLx(code, false, conv);
  }
  async function ouvrirSalonLx(code, vientDeCreer, conv) {
    if (conv) lxDepuisAmis = true; quitterJeuPrincipal(); arreterLx();
    const D = salonLx = { code: String(code).toUpperCase(), vientDeCreer: !!vientDeCreer, conv: conv || null, charge: false, limite: null };
    afficherEcran("lieux"); barreBac(false);
    $("ecran-lieux").innerHTML = `<span class="mode-badge lieux">Où ça ?</span><div class="panel"><span class="spin" aria-hidden="true"></span> Chargement…</div>`;
    if (amis.profil) { pouls(); planifierPouls(); }
    ticLx = setInterval(tictacLx, 200);
    await rafraichirSalonLx(); if (salonLx === D) planifierSondeLx();
  }
  // Seul, rien ne bouge sans moi : une demande de temps en temps suffit (la fin du chrono en déclenche une).
  function planifierSondeLx() {
    clearTimeout(sondeLx); if (!salonLx) return; const D = salonLx;
    sondeLx = setTimeout(async () => { if (ecranCourant === "lieux" && !document.hidden) await rafraichirSalonLx(); if (salonLx === D) planifierSondeLx(); }, etatSalonLx && etatSalonLx.solo ? 10000 : rythmeSonde(mancheLxEnCours()));
  }
  document.addEventListener("visibilitychange", () => { if (salonLx && ecranCourant === "lieux" && !document.hidden) rafraichirSalonLx(); });
  async function rafraichirSalonLx() {
    const D = salonLx; if (!D || D.charge) return; D.charge = true; const n = D.actions | 0; let g;
    try { g = await API.rpc("ou_etat", { p_code: D.code, p_joueur: joueurDefi() }); }
    catch (e) {
      if (salonLx === D && !etatSalonLx) { $("ecran-lieux").innerHTML = `<div class="panel"><h2>Connexion impossible</h2><p>Vérifie ta connexion, puis réessaie.</p><div class="actions-fin"><button class="btn primary btn-large" id="lx-reessayer">Réessayer</button></div></div>`; $("lx-reessayer").addEventListener("click", () => ouvrirSalonLx(D.code, D.vientDeCreer, D.conv)); }
      return;
    } finally { D.charge = false; }
    if (salonLx === D && ecranCourant === "lieux" && n === (D.actions | 0)) recevoirSalonLx(g);   // demandé avant un geste dont la réponse est déjà là : périmé
  }
  function recevoirSalonLx(g) {
    const el = $("ecran-lieux"), D = salonLx; if (!D) return;
    if (!g || !g.existe || (g.solo && !g.membre)) {
      LXX.oublierSalon(profilDefi(), D.code); arreterLx(); barreBac(false);
      el.innerHTML = `<div class="panel"><h2>Partie introuvable</h2><p>Ce lien ou ce code ne correspond à aucun salon. Vérifie qu'il a été copié en entier.</p><div class="actions-fin"><button class="btn primary btn-large" id="lx-retour">Retour à Où ça ?</button></div></div>`;
      $("lx-retour").addEventListener("click", () => ouvrirLieux()); return;
    }
    etatSalonLx = g; fondLx(g.reglages.carte).catch(() => {}); const m = g.manche, enJeu = mancheLxEnCours();
    if (g.solo) { const cle = m && enJeu ? `${LXX.carte(m.carte).nom} : lieu ${Math.max(1, m.manche)} sur ${m.nb_lieux}` : ""; if (cle !== D.solo) { D.solo = cle; LXX.memoriserSolo(profilDefi(), enJeu ? { code: g.code, titre: cle } : null); } }
    else if (g.membre) { LXX.memoriserSalon(profilDefi(), { code: g.code, titre: g.nom }); publierAvatarSiBesoin(g); }
    D.limite = m && m.reste_ms != null ? performance.now() + m.reste_ms : null; if (m) D.tirage = m.tirage_ms > 0 ? performance.now() + m.tirage_ms : 0;
    const etape = m ? [g.partie.numero, m.pas].join("|") : "", neuf = etape !== D.etape, premier = D.etape === undefined;
    if (neuf) { D.etape = etape; D.pas = m && m.pas; D.parti = false; if (!premier && !enJeu) fermerConfirmation(); if (enJeu && $("dlg-podium").open) $("dlg-podium").close(); }
    // Entre amis, l'XP est comptée avant de dessiner la fin : elle est dans le podium, qui s'ouvre aussitôt.
    if (neuf && !premier && !g.solo && m && m.phase === "fin" && m.complete) { const c = campsLx(g).find(x => x.moi); if (c) garderXp(D, g.partie.numero, xpDirect("lieux", g.code + "-" + g.partie.numero, c.points > 0 && rangLx(classesLx(g), classesLx(g).find(x => x.moi)) === 0, true)); }
    if (!enJeu) { const a = document.activeElement, saisie = a && a.tagName === "INPUT" && !a.readOnly && el.contains(a); if (!saisie || g.membre) rendreSalonLx(g); }
    else rendreMancheLx(g);
    if (neuf && m) annoncerLx(g, premier);
    veillerLx(enJeu);
    if (typeof majRetour === "function") majRetour();
  }
  // Un geste : son bouton se bloque, le serveur répond avec le nouvel état, qui fait foi. Rend la réponse, ou null sans réseau.
  async function gesteLx(nom, params, b) {
    const D = salonLx; if (!D || D.envoi) return null; D.envoi = true; if (b) b.disabled = true; debloquerSonCh(); let r = null;
    try { r = await API.rpc(nom, Object.assign({ p_code: D.code, p_joueur: joueurDefi() }, params)); } catch (e) {}
    D.envoi = false; D.actions = (D.actions | 0) + 1; if (b && b.isConnected) b.disabled = false; if (salonLx !== D) return null;
    if (!r) { toastNav("Connexion impossible : rien n'est parti."); return null; }
    if (r.salon) recevoirSalonLx(r.salon);
    return r;
  }
  const pasLx = () => ({ p_pas: mancheLx() ? mancheLx().pas : 0 });
  const refusLx = (r) => { if (r && !r.ok && !["retard", "deja"].includes(r.raison)) toastNav(RAISONS_LX[r.raison] || "Action impossible."); return r; };
  function abandonnerLx() { gesteLx("ou_abandonner", {}).then(r => { if (r && r.ok) { journalLx("abandon", {}); if (mancheLxEnCours()) quitterSalonLx(); } }); }

  // Le chrono, calé sur le temps restant donné par le serveur. À zéro, le point posé part tout seul, puis on redemande
  // l'état : c'est cette demande qui fait avancer la partie.
  function tictacLx() {
    const D = salonLx, m = mancheLx(); if (!D || ecranCourant !== "lieux") return;
    const c = $("lx-chrono"); if (!c) return; c.classList.toggle("hidden", D.limite == null || m.phase === "resultat"); if (D.limite == null) return;
    const duree = (etatSalonLx.reglages.calme ? 40 : 20) * 1000, ms = Math.max(0, D.limite - performance.now()), s = Math.ceil(Math.min(ms, m.phase === "question" ? duree : ms) / 1000);
    if (s !== secLx || $("lx-reste").textContent !== String(s)) { secLx = s; $("lx-reste").textContent = s; }
    c.classList.toggle("vite", m.phase === "question" && ms < 5000 && attenduLx()); c.style.setProperty("--p", Math.min(1, ms / (m.phase === "question" ? duree : 3000)));
    if ($("lx-rebours")) $("lx-rebours").textContent = Math.max(1, Math.min(3, s));
    if (!ms && m && !D.parti && attenduLx()) { D.parti = true; carteLx && carteLx.bloquer(true); if (carteLx && carteLx.point()) { envoyerLx(jePorteLx()); return; } }
    if (!ms && Date.now() - forceLx > 900) { forceLx = Date.now(); rafraichirSalonLx(); }
  }
  // Ce qui vient de changer : un son, une vibration, et le regard en haut de l'écran.
  function annoncerLx(g, premier) {
    const m = g.manche, D = salonLx, c = campsLx(g).find(x => x.moi); if (premier) return;
    window.scrollTo(0, 0);
    if (m.phase === "depart") effetCh("tour", [40, 60, 40]);
    else if (m.phase === "question") { if (!rouletteEnCoursLx()) effetCh("sortie", 30); }
    else if (m.phase === "resultat") {
      const bien = c && c.gain >= 60 * (m.double ? 2 : 1); effetCh(bien ? "victoire" : "prise", bien ? [40, 40, 80] : 40);
      if (c && D.jouee !== g.partie.numero) { D.jouee = g.partie.numero; journalLx("partie_jouee", { mode: g.solo ? "seul" : g.reglages.mode, joueurs: g.membres.filter(x => x.joue).length, lieux: m.nb_lieux, carte: m.carte, niveau: g.reglages.niveau }); }
    } else if (m.phase === "fin" && m.complete) {
      const l = classesLx(g), gagne = c && c.points > 0 && rangLx(l, c) === 0, record = g.solo && c ? LXX.noterSolo(profilDefi(), LXX.cleRecord(g.reglages), c.points) : false; D.record = record;
      if (c) journalLx("partie_finie", { mode: g.solo ? "seul" : g.reglages.mode, joueurs: g.membres.filter(x => x.joue).length, lieux: m.nb_lieux, carte: m.carte, niveau: g.reglages.niveau, points: Math.round(c.points), gagne: !!gagne });
      if (g.solo && c) { garderXp(D, g.partie.numero, xpDirect("lieux", g.code + "-" + g.partie.numero, record, false)); vueLx = null; rendreSalonLx(g); }
      const fete = g.solo ? record : gagne; effetCh(fete || (g.solo && c && c.points) ? "victoire" : "defaite", fete ? [60, 40, 60] : 0); if (fete) confettis();
    }
    const cible = $("lx-titre"); if (cible) cible.focus({ preventScroll: true });
  }

  // ---------- Le salon : avant la partie, puis à la fin ----------
  function htmlPodiumLx(g) {
    const l = classesLx(g), max = l.length ? l[0].points : 0, un = l.filter(x => rangLx(l, x) === 0), eq = enEquipesLx(g);
    const phrase = !max ? "Personne n'a marqué de point." : un.length > 1 ? `Égalité : ${listeLx(un.map(x => eq ? "les " + esc(x.nom) : x.moi ? "toi" : esc(x.nom)))}.` : eq ? `Les ${esc(un[0].nom)} gagnent la partie !` : `${un[0].moi ? "Tu gagnes" : esc(un[0].nom) + " gagne"} la partie !`;
    return `<h2 id="podium-titre">Partie terminée</h2><p class="podium-phrase" id="podium-phrase">🏆 ${phrase}</p>
      <ol class="podium" id="podium">${l.slice(0, 3).map((x, i) => { const r = rangLx(l, x) + 1; return `<li class="marche p${i + 1}${x.moi ? " moi" : ""}" data-pseudo="${esc(x.nom)}" data-rang="${r}"><span class="marche-av">${x.img(i ? 60 : 78)}</span><b class="marche-nom">${esc(x.nom)}${x.moi && !eq ? " (toi)" : ""}</b><span class="marche-pts">${ptsLx(x.points)}</span><span class="marche-bloc">${r}<sup>${r === 1 ? "er" : "e"}</sup></span></li>`; }).join("")}</ol><div class="podium-socle" aria-hidden="true"></div>
      ${l.length > 3 ? `<ol class="podium-suite" id="podium-suite" start="4">${l.slice(3).map(x => `<li class="${x.moi ? "moi" : ""}"><span class="rang">${rangLx(l, x) + 1}</span><span class="av">${x.img(36)}</span><span class="nom">${nomCampLx(g, x)}</span><span class="pts">${ptsLx(x.points)}</span></li>`).join("")}</ol>` : ""}
      ${xpGardee(salonLx, g.partie.numero)}<div class="actions-fin">${g.ouvert ? zoneRv("lieux") : ""}<button class="btn btn-large" id="podium-fermer">Fermer</button></div>`;
  }
  function ouvrirPodiumLx(g) {
    const d = $("dlg-podium"); $("podium-corps").innerHTML = htmlPodiumLx(g); $("podium-fermer").addEventListener("click", () => d.close()); majRv("lieux"); if (!d.open) { d.showModal(); d.scrollTop = 0; }
  }
  // Mon parcours : chaque lieu, à combien de kilomètres, et ce que ça a rapporté.
  function htmlParcoursLx(g) {
    const c = campsLx(g).find(x => x.moi); if (!c || !(c.histo || []).length) return ""; const n = g.manche.nb_lieux, b = LXX.bilan(c.histo, n);
    return `<div class="panel" id="lx-parcours"><h2>${enEquipesLx(g) ? "Le parcours de l'équipe" : "Ton parcours"}</h2>
      ${b.profil && g.manche.complete ? `<p class="qz-profil lx-profil"><span aria-hidden="true">${b.profil.ico}</span><span><b>${b.profil.nom}</b>${b.profil.texte}</span></p>` : ""}
      <ol class="qz-manches">${c.histo.map(x => `<li><span class="t">${esc(x.n)}<small>${esc(x.o || "")}${x.m === n ? `${x.o ? " · " : ""}compte double` : ""}</small></span><span class="lx-km">${x.km == null ? "sans réponse" : LXX.km(x.km)}</span><b>${LXX.nombre(x.p, 1)}</b></li>`).join("")}</ol></div>`;
  }
  function htmlDistinctionsLx(g) {
    const l = campsLx(g), d = l.length > 1 ? LXX.distinctions(l, g.manche.nb_lieux) : []; if (!d.length) return "";
    return `<div class="panel" id="lx-distinctions"><h2>Les distinctions</h2><ul class="qz-titres">${d.map(x => { const c = l.find(y => y.camp === x.camp); return `<li>${c.img(40)}<span><b>${x.ico} ${x.titre}</b><small>${nomCampLx(g, c)} · ${esc(x.detail)}</small></span></li>`; }).join("")}</ul></div>`;
  }
  function htmlClassementLx(g) {
    const l = classesLx(g); if (l.length < 2) return "";
    return `<div class="panel" id="lx-classement"><h2>Classement</h2><table class="classement">${l.map(x => `<tr class="${x.moi ? "moi" : ""}"><td class="rang">${["🥇", "🥈", "🥉"][rangLx(l, x)] || rangLx(l, x) + 1}</td><td><span class="nom-av">${x.img(26)}<span>${nomCampLx(g, x)}</span></span></td><td class="num">${ptsLx(x.points)}</td></tr>`).join("")}</table></div>`;
  }
  function htmlReglagesLx(g) {
    const r = g.reglages, minutes = Math.max(1, Math.round((r.lieux * (r.calme ? 48 : 31)) / 60)), duree = `Environ ${pluriel(minutes, "minute")}.`;
    if (!g.hote) return `<div class="panel" id="lx-reglages"><h2>Réglages</h2><p style="margin:0">${r.mode === "equipes" ? `${r.equipes} équipes` : "Chacun pour soi"} · ${longueurLx(r)}${r.calme ? " · 40 secondes par lieu" : ""}</p><p class="small" style="margin:6px 0 0">${duree} Seul l'hôte change les réglages.</p></div>`;
    return `<div class="panel" id="lx-reglages"><h2>Réglages</h2>
      <p class="small" style="margin:0">Façon de jouer</p>${choixLx("qr-mode", [["chacun", "Chacun pour soi", r.mode === "chacun"], [2, "2 équipes", r.mode === "equipes" && r.equipes === 2], [3, "3 équipes", r.mode === "equipes" && r.equipes === 3], [4, "4 équipes", r.mode === "equipes" && r.equipes === 4]])}
      <div style="height:10px"></div>${choixReglagesLx("qr", r)}<p class="small" style="margin:8px 0 0">${duree}</p></div>`;
  }
  // En équipes : qui est où, et un bouton pour changer.
  function htmlEquipesLx(g) {
    const moi = g.membres.find(x => x.moi) || {};
    return `<div class="qz-equipes" id="lx-equipes">${LXX.EQUIPES.slice(0, g.reglages.equipes).map((E, k) => { const l = g.membres.filter(x => x.equipe === k);
      return `<section class="qz-equipe${moi.equipe === k ? " moi" : ""}" data-equipe="${k}"><h3><span aria-hidden="true">${E.ico}</span> ${E.nom}</h3>${l.length ? `<ul>${l.map(x => `<li class="${x.en_ligne ? "" : "absent"}" data-pseudo="${esc(x.pseudo)}">${dessinLx(g, x, 32)}<span>${esc(x.pseudo)}${x.moi ? " (toi)" : ""}</span>${x.pret ? `<b>✓</b>` : ""}</li>`).join("")}</ul>` : `<p class="small">Personne</p>`}
        ${moi.equipe === k ? "" : `<button type="button" class="btn" data-aller="${k}">Rejoindre</button>`}</section>`; }).join("")}</div>`;
  }
  function rendreSalonLx(g) {
    const el = $("ecran-lieux"), m = g.manche, D = salonLx, on = (id, f) => { const b = $(id); if (b) b.addEventListener("click", f); }, nb = g.membres.length, hote = g.membres.find(x => x.hote) || g.membres[0], moi = g.membres.find(x => x.moi) || {}, eq = enEquipesLx(g);
    const phase = !g.membre ? "dehors" : !m || m.phase === "attente" ? "attente" : m.phase;
    const sig = JSON.stringify([phase, D.etape, g.membres.map(x => [x.pseudo, x.en_ligne, x.pret, x.points, x.hote, x.avatar, x.equipe]), g.reglages, g.ouvert, g.hote]);
    if (sig !== vueLx) {
      vueLx = sig; barreBac(false); retirerCarteLx();   // l'écran redevient une page qui défile
      const badge = `${mentionVisiteurLx()}<span class="mode-badge lieux">Où ça ?${g.hote && !g.solo ? " · tu es l'hôte" : ""}</span>`;
      const retour = `<div class="actions" style="margin-top:16px"><button class="lien-discret" id="lx-retour">${D.conv ? "Retour à la conversation" : "Retour à Où ça ?"}</button></div>`;
      if (!g.membre) return rendreInviteLx(g, hote, badge, retour);
      if (g.solo) { rendreFinSoloLx(g, badge, retour); on("lx-retour", quitterSalonLx); brancherNav(el); majRv("lieux"); return; }
      const signaler = nb > 1 ? `<div class="actions" style="margin-top:6px"><button type="button" class="lien-discret" id="lx-signaler">Signaler ou bloquer un joueur</button></div>` : "";
      const cases = String(g.code).split("").map(c => `<span class="${/[0-9]/.test(c) ? "chiffre" : ""}">${esc(c)}</span>`).join(""), place = g.ouvert && nb < g.max_membres;
      const codeSalon = `<div class="bac-codebox${phase === "attente" && place ? "" : " petit"}" id="lx-codebox"><p class="etiq">Code${phase === "attente" && place ? " du salon" : ""}</p><p class="bac-code" id="lx-code" aria-label="Code du salon : ${esc(String(g.code).split("").join(" "))}">${cases}</p>${phase === "attente" && place ? `<p class="aide">Donne ce code à tes amis : ils le tapent dans l'onglet Amis, « Rejoindre une partie ».${/[0-9]/.test(g.code) ? " Cases bleues : des chiffres." : ""}</p><button class="btn" id="lx-copier-code">Copier le code</button>` : ""}</div>`;
      const invite = place ? `<details ${phase === "attente" && nb < LXX.MIN && !D.conv ? "open" : ""} style="margin-top:10px"><summary class="small pli">Inviter des amis (encore ${pluriel(g.max_membres - nb, "place")})</summary>
          <div class="linkbox" style="margin-top:4px"><input readonly value="${lienLx(g.code)}" aria-label="Lien du salon"><button class="btn" data-copie>Copier</button></div>
          <div class="actions" style="margin-top:8px"><button class="btn btn-large" id="lx-partager">Partager l'invitation</button></div><p class="small lien-partage hidden" id="lx-copie-ok">Invitation copiée : colle-la dans une conversation.</p></details>` : "";
      const joueurs = `<div class="panel"><h2>${eq ? "Équipes" : "Joueurs"} <span id="lx-compteur">(${nb}/${g.max_membres})</span></h2>${eq ? htmlEquipesLx(g) : htmlJoueurs(g.membres, phase === "attente")}${invite}</div>`;
      const ferme = g.ouvert ? "" : `<div class="panel"><p style="margin:0">Ce salon est fermé.</p></div>`;
      let corps;
      if (phase === "attente") {
        const ici = g.membres.filter(x => x.en_ligne || x.moi), attendus = ici.filter(x => !x.moi && !x.pret).map(x => `<strong>${esc(x.pseudo)}</strong>`), une = eq && new Set(ici.map(x => x.equipe)).size < 2;
        const lancer = !g.ouvert ? "" : `<div class="panel" id="lx-lancement"><h2>La partie</h2>${ici.length < LXX.MIN ? `<button class="btn primary btn-large" disabled>Je suis prêt</button><p class="small" id="lx-attente" style="margin:8px 0 0">Il faut au moins ${LXX.MIN} joueurs dans le salon : invite un ami.</p>`
          : moi.pret ? `<p style="margin:0" id="lx-attente" role="status"><span class="spin" aria-hidden="true" style="border-top-color:var(--c1e)"></span> <strong>Tu es prêt.</strong> ${une ? "Il faut du monde dans au moins deux équipes." : attendus.length ? `En attente de ${listeLx(attendus)}.` : "La partie démarre…"}</p><div class="actions" style="margin-top:10px"><button class="btn" id="lx-pas-pret">Annuler</button></div>`
          : `<button class="btn primary btn-large" id="lx-pret">Je suis prêt</button><p class="small" id="lx-attente" style="margin:8px 0 0">${une ? "Il faut du monde dans au moins deux équipes." : "La partie démarre quand tous les joueurs connectés sont prêts."}</p>`}</div>`;
        const zone = zoneAmisSalon("lx-amis", "lieux", g);
        corps = `<h2 class="titre-ecran" style="margin-top:4px">${esc(g.nom)}</h2>${codeSalon}${htmlAPrevenir(g.code)}${ferme}${joueurs}${nb < LXX.MIN ? zone : ""}${lancer}${htmlReglagesLx(g)}${nb < LXX.MIN ? "" : zone}<div style="margin-top:16px">${boutonRegles("lieux")}</div>`;
      } else {
        const l = classesLx(g);
        corps = `<h2 class="titre-ecran" style="margin-top:4px">Partie terminée</h2>
          <div class="panel" id="lx-fin"><p style="margin:0;font-weight:800">${m.complete ? "" : "La partie s'est arrêtée : il n'y avait plus assez de joueurs. "}${l.length ? htmlPodiumLx(g).match(/🏆 [^<]*/)[0] : ""}</p>
            <p class="small" style="margin:6px 0 0">Victoires dans ce salon : ${g.membres.map(x => `${x.moi ? "toi" : esc(x.pseudo)} ${x.victoires | 0}`).join(" · ")}</p>
            ${xpGardee(D, g.partie.numero)}<div class="actions-fin">${g.ouvert ? zoneRv("lieux", m.je_joue ? "Rejouer" : "Nouvelle partie") : ""}${l.length ? `<button class="btn btn-large" id="lx-voir-podium">Voir le podium</button>` : ""}${boutonAutresJeux()}</div></div>${ferme}
          ${htmlClassementLx(g)}${htmlDistinctionsLx(g)}${htmlParcoursLx(g)}${joueurs}${g.ouvert ? htmlReglagesLx(g) : ""}`;
      }
      el.innerHTML = badge + corps + signaler + retour;
      on("lx-retour", quitterSalonLx); on("lx-signaler", choisirJoueurLx); on("lx-voir-podium", () => ouvrirPodiumLx(etatSalonLx));
      on("lx-pret", () => gesteLx("ou_pret", { p_pret: true }, $("lx-pret")).then(refusLx)); on("lx-pas-pret", () => gesteLx("ou_pret", { p_pret: false }, $("lx-pas-pret")).then(refusLx));
      el.querySelectorAll("[data-aller]").forEach(b => b.addEventListener("click", () => gesteLx("ou_equipe", { p_equipe: Number(b.dataset.aller) }, b).then(refusLx)));
      on("lx-copier-code", async () => { let ok = false; try { await navigator.clipboard.writeText(g.code); ok = true; } catch (e) {} toastNav(ok ? `Code ${g.code} copié.` : `Le code est ${g.code}.`); });
      const partager = async () => {
        const texte = `📍 OÙ ÇA ? — ${moi.pseudo || hote.pseudo} t'invite : une ville s'affiche, à toi de la placer sur la carte ! (2 à 12 joueurs, seuls ou en équipes)\nCode : ${g.code}\n${lienLx(g.code)}`;
        try { if (navigator.share) { await navigator.share({ text: texte }); return; } await navigator.clipboard.writeText(texte); } catch (e) { if (e && e.name === "AbortError") return; try { await navigator.clipboard.writeText(texte); } catch (e2) {} }
        const c = $("lx-copie-ok"); if (c) c.classList.remove("hidden");
      };
      on("lx-partager", partager); brancherAPrevenir(partager); if ($("lx-amis")) monterZoneAmis("lx-amis"); brancherCopie(el); brancherNav(el); brancherReglagesLx(el);
    }
    if (phase === "fin") {
      majRv("lieux");
      const cle = g.code + "|" + g.partie.numero;   // le podium s'ouvre tout seul une fois, quand la partie finit sous mes yeux
      if (podiumLx === null) podiumLx = D.vue ? "" : cle; if (!g.solo && podiumLx !== cle && m.complete && classesLx(g).length && !document.querySelector("dialog[open]")) { podiumLx = cle; ouvrirPodiumLx(g); }
    } else D.vue = true;
  }
  function rendreFinSoloLx(g, badge, retour) {
    const m = g.manche, c = campsLx(g)[0] || { points: 0, histo: [] }, rec = LXX.memoire(profilDefi()).records[LXX.cleRecord(g.reglages)];
    $("ecran-lieux").innerHTML = `${badge}<h2 class="titre-ecran" style="margin-top:4px">${m.complete ? "Partie terminée" : "Partie arrêtée"}</h2>
      <div class="panel qz-score-seul" id="lx-fin"><p class="n">${LXX.nombre(c.points, 1)}</p><p class="u">points sur ${LXX.maximum(m.nb_lieux)}</p><p class="small">${longueurLx(g.reglages)}</p>
        ${salonLx.record ? `<p class="qz-record">🏆 Nouveau record !</p>` : m.complete && rec ? `<p class="small">Ton record : ${ptsLx(rec)}</p>` : ""}
        ${xpGardee(salonLx, g.partie.numero)}<div class="actions-fin">${g.ouvert ? zoneRv("lieux", "Rejouer") : ""}${boutonAutresJeux()}</div></div>${htmlParcoursLx(g)}${retour}`;
  }
  function brancherReglagesLx(el) {
    const regler = async (r, cible) => { if (!r) return; refusLx(await gesteLx("ou_reglages", { p_reglages: r })); const f = el.querySelector(cible); if (f) f.focus({ preventScroll: true }); };
    el.querySelectorAll("#qr-mode button").forEach(b => b.addEventListener("click", () => regler(b.dataset.v === "chacun" ? { mode: "chacun" } : { mode: "equipes", equipes: Number(b.dataset.v) }, `#qr-mode [data-v="${b.dataset.v}"]`)));
    REGLAGES_LX.forEach(cle => el.querySelectorAll(`#qr-${cle} button`).forEach(b => b.addEventListener("click", () => regler(reglageLx(cle, b), `#qr-${cle} [data-v="${b.dataset.v}"]`))));
  }
  // Arrivé par un lien : voir qui joue, choisir son pseudo, entrer.
  function rendreInviteLx(g, hote, badge, retour) {
    const el = $("ecran-lieux"), raison = !g.ouvert ? "ferme" : g.membres.length >= g.max_membres ? "complet" : null;
    el.innerHTML = `${badge}<h2 class="titre-ecran" style="margin-top:4px">${esc(hote.pseudo)} t'invite à jouer</h2><p class="sous-ecran">Une ville ou un pays s'affiche, à toi de le placer sur la carte.</p>
      <div class="panel"><h2>Joueurs (${g.membres.length}/${g.max_membres})</h2>${htmlJoueurs(g.membres)}</div>
      ${raison ? `<div class="panel"><p style="margin:0">${RAISONS_LX[raison]}</p></div>` : `<div class="panel"><h2>Rejoindre le salon</h2><form id="lx-form-rejoindre">${champPseudoLx()}<div class="actions" style="margin-top:10px"><button class="btn primary btn-large" type="submit">Jouer</button></div><p class="cr-err" id="lx-err" role="alert"></p></form></div>`}<div style="margin-top:16px">${boutonRegles("lieux")}</div>${retour}`;
    $("lx-retour").addEventListener("click", quitterSalonLx);
    const f = $("lx-form-rejoindre"); if (f) f.addEventListener("submit", async (ev) => {
      ev.preventDefault(); const pseudo = pseudoPropre($("lx-champ-pseudo").value); if (!pseudo) return; store.set("quotidien_pseudo", pseudo); const b = f.querySelector("button"); b.disabled = true;
      try { const r = await API.rpc("ou_rejoindre", { p_code: g.code, p_joueur: joueurDefi(), p_pseudo: pseudo }); if (!r || !r.ok) { $("lx-err").textContent = RAISONS_LX[r && r.raison] || "Impossible de rejoindre."; b.disabled = false; return; }
        journalLx("salon_rejoint", {}); assurerProfilAmis(pseudo); vueLx = null; if (document.activeElement) document.activeElement.blur(); rafraichirSalonLx();
      } catch (e) { $("lx-err").textContent = "Connexion impossible."; b.disabled = false; }
    });
  }

  // ---------- La carte ----------
  // Un fond par carte, gardé le temps de la visite. Demandé dès l'accueil et le salon, pour être là au départ.
  const fondsLx = {}; let formesLx = null;
  // Avec la carte du monde ou d'Europe, la forme des pays (« pays ») : la roulette peut tomber sur l'un d'eux.
  const fondLx = (nom) => { if (nom !== "france" && nom !== "pays") fondLx("pays").then(f => { formesLx = f; }).catch(() => {}); return fondsLx[nom] || (fondsLx[nom] = fetch(`planispheres/${nom}.json`).then(r => { if (!r.ok) throw new Error("carte"); return r.json(); }).catch(e => { delete fondsLx[nom]; throw e; })); };
  function retirerCarteLx() { const el = $("ecran-lieux"); if (el) el.classList.remove("lx-jeu"); if (carteLx) carteLx.detruire(); carteLx = null; }
  async function poserCarteLx(D, nom) {
    if (D.fond === nom) return; D.fond = nom;
    try { const f = await fondLx(nom); if (salonLx !== D || !$("lx-fond") || carteLx) return;
      carteLx = QuotidienPlanisphere.creer($("lx-fond"), f, { couleur: LXX.MOI, titre: `Carte sans noms : ${LXX.carte(nom).nom}. Touche pour poser ton point.`, auChoix: pointChoisiLx, zone: $("lx-cadre"), auGeste: () => { const a = $("lx-aide"); if (a) a.classList.add("hidden"); } }); $("lx-attente").classList.add("hidden"); D.dessin = null; if (etatSalonLx && mancheLxEnCours()) rendreMancheLx(etatSalonLx);
    } catch (e) { D.fond = null; if (salonLx === D && $("lx-attente")) { $("lx-attente").classList.remove("hidden"); $("lx-attente").textContent = "La carte n'arrive pas. Nouvel essai…"; setTimeout(() => { if (salonLx === D && mancheLxEnCours()) poserCarteLx(D, nom); }, 1500); } }
  }
  // Le point vient d'être posé ou déplacé. En équipes, les équipiers le voient : il part quand le doigt s'arrête.
  function pointChoisiLx() {
    const D = salonLx, m = mancheLx(); if (!D || !m || !attenduLx()) return;
    if (!D.pose) { D.pose = true; effetCh("deplacement"); } $("lx-aide").classList.add("hidden"); majBasLx();
    if (!enEquipesLx(etatSalonLx)) return; clearTimeout(D.avis); const pas = m.pas;
    D.avis = setTimeout(() => { if (salonLx === D && mancheLx() && mancheLx().pas === pas && attenduLx() && carteLx && carteLx.point() && !D.envoi) envoyerLx(false); }, 450);
  }
  function envoyerLx(valider, b) {
    const p = carteLx && carteLx.point(), D = salonLx; if (!p) return Promise.resolve(null); clearTimeout(D.avis);
    return gesteLx("ou_placer", Object.assign(pasLx(), { p_lon: p.lon, p_lat: p.lat, p_valider: valider }, D.top != null ? { p_ms: Math.round(performance.now() - D.top) } : null), b).then(refusLx);
  }

  // ---------- Un lieu ----------
  // L'écran tient d'un seul tenant : le nom du lieu, la carte, un bouton. Le cadre et la carte sont construits une fois par
  // partie ; ensuite, seules les zones dont le contenu change sont refaites.
  function majZoneLx(id, html) { const z = $(id); if (!z || z.dataset.sig === html) return false; z.dataset.sig = html; z.innerHTML = html; return true; }
  const ecartLx = (m, km) => m.lieu && m.lieu.sorte === "pays" && !km ? "En plein dedans !" : `à ${LXX.km(km)}`;
  const nomLieuLx = (m) => m.lieu ? m.lieu.nom : "", tempsLx = (ms) => LXX.nombre(ms / 1000, 1) + " s", couleurLx = (c) => c.moi ? LXX.MOI : LXX.COULEURS[c.camp % LXX.COULEURS.length];
  function rendreMancheLx(g) {
    const el = $("ecran-lieux"), m = g.manche, D = salonLx, cadre = "partie|" + g.partie.numero;
    if (vueLx !== cadre) {
      vueLx = cadre; D.vue = true; barreBac(true); retirerCarteLx(); D.fond = D.dessin = null; el.classList.add("lx-jeu");
      el.innerHTML = `<div class="ch-entete"><span class="mode-badge lieux" id="lx-badge"></span><span class="ch-entete-actions"><button type="button" class="btn-rouge" id="lx-quitter">Quitter</button></span></div>
        <div class="lx-tete"><div class="lx-lieu"><p id="lx-sous"></p><h2 id="lx-titre" tabindex="-1"></h2></div><div class="lx-chrono hidden" id="lx-chrono"><span id="lx-reste"></span></div></div>
        <div class="lx-cadre" id="lx-cadre"><div id="lx-fond"></div><p id="lx-attente" class="lx-mot" role="status">La carte arrive…</p>
          <p id="lx-aide" class="lx-mot hidden">Touche pour poser ton point. Garde le doigt appuyé pour viser à la loupe. Deux doigts pour zoomer.</p><div class="lx-roulette hidden" id="lx-roulette"></div><p class="lx-rebours hidden" id="lx-rebours" aria-hidden="true">3</p>
          <div class="lx-zoom"><button type="button" data-z="1.8" aria-label="Agrandir la carte">+</button><button type="button" data-z="0.55" aria-label="Réduire la carte">−</button></div></div>
        <div id="lx-camps"></div><div id="lx-bas"></div>`;
      $("lx-quitter").addEventListener("click", () => demanderQuitter()); el.querySelectorAll("[data-z]").forEach(b => b.addEventListener("click", () => { if (carteLx) carteLx.agrandir(Number(b.dataset.z)); }));
    }
    poserCarteLx(D, m.carte);
    const moi = m.moi, eq = enEquipesLx(g), porte = eq && moi ? g.membres.find(x => x.siege === moi.porte) : null, depart = m.phase === "depart", res = m.phase === "resultat", roule = m.phase === "question" && rouletteEnCoursLx(), ou = m.lieu && m.lieu.ou;
    if (roule) lancerRouletteLx(m); else if (!$("lx-roulette").classList.contains("hidden")) { clearTimeout(D.finRoulette); D.tirage = 0; $("lx-roulette").classList.add("hidden"); $("lx-roulette").innerHTML = ""; }
    $("lx-badge").textContent = depart ? "Où ça ?" : `Lieu ${m.manche} sur ${m.nb_lieux}${m.double ? " · compte double" : ""}`;
    $("lx-titre").textContent = depart ? "Prêt ?" : roule ? "Où va-t-on ?" : nomLieuLx(m); $("lx-titre").classList.toggle("long", !roule && nomLieuLx(m).length > 17);
    $("lx-sous").textContent = depart ? `${LXX.carte(m.carte).nom} · ${m.nb_lieux} lieux` : roule ? "La roulette tourne" : m.lieu.sorte === "pays" ? (ou ? `Un pays : ${ou}` : "Un pays à trouver") : ou ? ou : !res && porte ? (porte.moi ? "Tu réponds pour l'équipe" : `${porte.pseudo} répond pour l'équipe`) : "Où est-ce ?";
    $("lx-rebours").classList.toggle("hidden", !depart || !carteLx); el.classList.toggle("lx-montre", res); el.classList.toggle("lx-attend", depart || roule);
    rendreCampsLx(g, m, res); majBasLx(); dessinerCarteLx(g, m, moi, eq); majBasLx(); tictacLx();   // la carte en dernier : elle se cadre sur la place qui reste
  }
  // ---------- La roulette ----------
  // Les noms défilent à toute vitesse, ralentissent, et s'arrêtent sur le lieu. Purement visuel : il est déjà tiré par le
  // serveur, qui donne aussi l'heure de l'arrêt. Tous les téléphones s'arrêtent donc ensemble, et le temps part là.
  function lancerRouletteLx(m) {
    const D = salonLx, z = $("lx-roulette"), fin = D.tirage; if (D.roule === m.pas) return; D.roule = m.pas; clearTimeout(D.finRoulette);
    const nom = nomLieuLx(m), calme = matchMedia("(prefers-reduced-motion: reduce)").matches, t0 = performance.now(), ms = Math.max(0, fin - t0 - 520), N = calme || ms < 500 ? 0 : Math.round(Math.min(120, ms / 20)), l = LXX.tirage(m.carte, nom, N ? N + 1 : 0), H = 62;
    const span = (x) => `<span class="${x.length > 19 ? "long" : ""}">${esc(x)}</span>`, bande = l.map(span).join("");
    z.innerHTML = `<div class="fenetre" aria-hidden="true"><div class="bande">${bande}</div><div class="milieu"><div class="bande">${bande}</div></div></div>`; z.classList.remove("hidden", "pose");
    const [a, b] = z.querySelectorAll(".bande"), aller = (x) => { a.style.transform = `translate3d(0,${H - x * H}px,0)`; b.style.transform = `translate3d(0,${-x * H}px,0)`; }; let dernier = -1, bip = 0;
    const encore = () => salonLx === D && D.roule === m.pas && z.isConnected, poser = () => { aller(l.length - 1); z.classList.add("pose"); effetCh("tour", 40); };
    const pas = (t) => { if (!encore()) return; const k = ms ? Math.min(1, Math.max(0, (t - t0) / ms)) : 1, x = (l.length - 1) * (1 - (1 - k) ** 4); aller(x); const i = Math.round(x); if (i !== dernier && t - bip > 45) { bip = t; effetCh("pas"); } dernier = i; if (k < 1) requestAnimationFrame(pas); else poser(); };
    aller(N ? 0 : l.length - 1); if (N) requestAnimationFrame(pas); else poser();
    D.finRoulette = setTimeout(() => { if (!encore()) return; D.tirage = 0; z.classList.add("hidden"); z.innerHTML = ""; const g = etatSalonLx, n = mancheLx(); if (n && n.pas === m.pas && n.phase === "question") { D.dessin = null; effetCh("sortie", 30); rendreMancheLx(g); $("lx-titre").focus({ preventScroll: true }); } }, Math.max(0, fin - t0));
  }
  // Ce que montre la carte : vide au départ d'un lieu, les points des équipiers pendant, tout le monde à la fin.
  function dessinerCarteLx(g, m, moi, eq) {
    const D = salonLx; if (!carteLx) return; const cle = m.phase + m.pas, neuf = D.dessin !== cle; D.dessin = cle;
    if (m.phase === "depart") { if (neuf) { carteLx.effacer(); carteLx.bloquer(true); } return; }
    if (m.phase === "question") {
      if (rouletteEnCoursLx()) { if (neuf) carteLx.effacer(); carteLx.bloquer(true); $("lx-aide").classList.add("hidden"); return; }
      if (neuf) { carteLx.effacer(); D.pose = false; if (moi && !moi.repondu) requestAnimationFrame(() => { if (D.vu !== m.pas) { D.vu = m.pas; D.top = performance.now(); } }); }
      if (neuf && moi) { const p = moi.point || (moi.props.find(x => g.membres.some(y => y.moi && y.siege === x.siege))); if (p) { carteLx.poser(p); D.pose = true; } }   // revenu en cours de route
      carteLx.bloquer(!moi || moi.repondu); if (moi && moi.repondu && moi.point && eq && !jePorteLx()) carteLx.poser(moi.point, true);
      carteLx.voisins(eq && moi && !moi.repondu ? moi.props.map(x => ({ x, p: g.membres.find(y => y.siege === x.siege) })).filter(y => y.p && !y.p.moi).map(y => ({ lon: y.x.lon, lat: y.x.lat, nom: y.p.pseudo, couleur: LXX.COULEURS[y.p.siege % LXX.COULEURS.length] })) : []);
      $("lx-aide").classList.toggle("hidden", !(moi && !moi.repondu && !D.pose && m.manche === 1 && LXX.memoire(profilDefi()).parties < 3)); return;
    }
    $("lx-aide").classList.add("hidden");
    if (neuf) { const l = campsLx(g).filter(c => c.lon != null).sort((a, b) => a.moi - b.moi), court = l.length <= 5; carteLx.bloquer(true); carteLx.montrer({ lon: m.lieu.lon, lat: m.lieu.lat, nom: m.lieu.nom, forme: m.lieu.code && formesLx ? QuotidienPlanisphere.forme(formesLx, m.lieu.code) : null }, l.map(c => ({ lon: c.lon, lat: c.lat, km: c.km, couleur: couleurLx(c), nom: g.solo ? "" : c.moi ? (eq ? "Vous" : "Toi") : court ? c.nom : "" }))); }
  }
  // En bas : valider pendant le temps, mon résultat ensuite. Un seul bouton, toujours au même endroit.
  function majBasLx() {
    const g = etatSalonLx, m = mancheLx(), D = salonLx; if (!m || !$("lx-bas")) return; const moi = m.moi, eq = enEquipesLx(g), c = campsLx(g).find(x => x.moi), pose = !!(carteLx && carteLx.point());
    let note = "", bouton = "", action = null;
    if (m.phase === "depart") note = `Place chaque lieu sur ${LXX.carte(m.carte).sur}. Le dernier compte double.`;
    else if (!m.je_joue) note = "Tu regardes la partie.";
    else if (rouletteEnCoursLx()) note = m.double ? "<b>Dernier lieu !</b>Il compte double." : "";
    else if (m.phase === "question") {
      if (!moi) note = "Tu joues au prochain lieu.";
      else if (moi.repondu) note = g.solo ? "" : "<b>C'est noté.</b>On attend les autres.";
      else if (!jePorteLx()) note = pose ? "<b>Ton équipe voit ton point.</b>Le porte-parole valide." : "Pose un point : ton équipe le verra.";
      else { note = !carteLx ? "" : pose ? "Ajuste ton point, puis valide." : "Pose ton point sur la carte."; bouton = `<button type="button" class="btn primary btn-large" id="lx-valider"${pose ? "" : " disabled"}>Valider</button>`; action = ["lx-valider", (b) => { carteLx.bloquer(true); envoyerLx(true, b).then(r => { if (!r && carteLx && attenduLx()) carteLx.bloquer(false); }); }]; }
    } else {
      note = !c ? "" : c.km == null ? "<b>0 point</b>Aucun point posé à temps" : `<b id="lx-gain">${ptsLx(c.gain)}</b>${ecartLx(m, c.km)}${g.solo ? ` · total ${LXX.nombre(c.points, 1)}` : ""}`;
      if (moi) { if (moi.suite) note += `<small role="status">On attend les autres…</small>`; else { bouton = `<button type="button" class="btn primary btn-large" id="lx-suite">${m.manche >= m.nb_lieux ? "Voir le résultat" : "Lieu suivant"}</button>`; action = ["lx-suite", (b) => gesteLx("ou_suite", pasLx(), b).then(refusLx)]; } }
    }
    if (majZoneLx("lx-bas", `<p class="lx-note" role="status">${note}</p>${bouton}`) && action) $(action[0]).addEventListener("click", () => action[1]($(action[0])));
  }
  // Les autres : une rangée d'avatars pendant le temps ; les points et les distances ensuite.
  function rendreCampsLx(g, m, res) {
    if (g.solo) { majZoneLx("lx-camps", ""); return; }
    const l = campsLx(g), ici = (c) => c.membres.some(x => x.en_ligne || x.moi);
    if (!res) { majZoneLx("lx-camps", `<ul class="lx-rangee" aria-label="Qui a répondu">${l.map(c => `<li class="${c.repondu ? "ok" : ici(c) ? "" : "absent"}" data-pseudo="${esc(c.nom)}">${c.img(30)}<span class="hidden-a11y">${esc(c.nom)}${c.repondu ? " a répondu" : ""}</span></li>`).join("")}</ul>`); return; }
    l.sort((a, b) => (a.km == null) - (b.km == null) || a.km - b.km || a.camp - b.camp);
    majZoneLx("lx-camps", `<ol class="lx-resultats" aria-label="Du plus près au plus loin">${l.map(c => `<li class="${c.moi ? "moi" : ""}" data-pseudo="${esc(c.nom)}"><i style="background:${couleurLx(c)}" aria-hidden="true"></i>${c.img(28)}<span class="qui"><b>${nomCampLx(g, c)}</b><small>${c.km == null ? (ici(c) ? "pas de réponse" : "absent") : m.lieu.sorte === "pays" && !c.km ? "en plein dedans" : LXX.km(c.km)}</small></span><span class="pts"><b>+${LXX.nombre(c.gain, 1)}</b><small>${LXX.nombre(c.points, 1)}</small></span></li>`).join("")}</ol>`);
  }
  // Signaler ou bloquer : les joueurs du salon.
  function choisirJoueurLx() {
    const g = etatSalonLx; if (!g || !g.membre) return;
    const l = g.membres.filter(m => !m.moi).map(m => ({ pseudo: m.pseudo, cible: { salon: g.code, pseudo: m.pseudo, jeu: "lieux" } }));
    if (l.length === 1) return ouvrirJoueur(l[0].cible, l[0].pseudo);
    vueJoueur(l.length ? "Quel joueur ?" : "Signaler ou bloquer", l.length ? "" : "<p>Il n'y a pas d'autre joueur dans ce salon.</p>", l.map(x => [esc(x.pseudo), () => ouvrirJoueur(x.cible, x.pseudo)]).concat([["Annuler", fermerJoueur]]));
  }
