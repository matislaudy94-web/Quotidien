// Quiz éclair : le code du jeu, chargé quand on l'ouvre (voir « Jeux chargés à la demande » dans index.html).
// Seul, chacun pour soi (2 à 12) ou en équipes. Le serveur tient tout : thèmes, questions, réponses, points, chronos
// (sql/2026-12-27_quiz_eclair.sql). Ce téléphone reçoit la question de son niveau, et la bonne réponse après la manche.
  let ticQz = null, vueQz = null, secQz = 0, forceQz = 0, podiumQz = null;
  const lienQz = (code) => location.origin + location.pathname + "?quiz=" + code;
  const mentionVisiteurQz = () => visiteurQuiz ? `<p class="visiteur-defi">Quotidien est un jeu de mots en cours de test. Ici, tu joues seulement à Quiz éclair.</p>` : "";
  const ptsQz = (n) => pluriel(n | 0, "point");
  const listeQz = (l) => l.length > 1 ? l.slice(0, -1).join(", ") + " et " + l[l.length - 1] : l[0] || "";
  // Le point d'interrogation ne passe jamais seul à la ligne.
  const typoQz = (t) => esc(t).replace(/ (?=[?!:;»%])/g, "\u00a0").replace(/« /g, "«\u00a0");
  const nbQz = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  const dessinQz = (g, m, taille) => htmlAvatarJoueur(m, taille, Math.max(0, g.membres.indexOf(m)));
  const enEquipes = (g) => !g.solo && g.reglages.mode === "equipes";
  // Ce qui marque : un joueur ou une équipe. { camp, nom, moi, membres, img(taille), …l'état envoyé par le serveur }.
  function campsQz(g) {
    const m = g.manche, eq = enEquipes(g); if (!m) return [];
    return m.camps.map(c => { const l = g.membres.filter(x => x.joue && x.camp === c.camp), parti = !eq && !l.length ? g.membres.find(x => x.siege === c.camp) : null, moi = l.some(x => x.moi), E = QZX.EQUIPES[c.camp];
      return Object.assign({}, c, { membres: l, moi, nom: eq ? E.nom : l[0] ? l[0].pseudo : parti ? parti.pseudo : "Parti", img: (t) => eq ? `<span class="qz-eq" style="width:${t}px;height:${t}px;font-size:${Math.round(t * .62)}px" aria-hidden="true">${E.ico}</span>` : l[0] || parti ? dessinQz(g, l[0] || parti, t) : `<span class="qz-eq" style="width:${t}px;height:${t}px" aria-hidden="true">👋</span>` }); });
  }
  const nomCampQz = (g, c) => `${esc(c.nom)}${c.moi ? (enEquipes(g) ? " (vous)" : " (toi)") : ""}`;
  const classesQz = (g) => campsQz(g).sort((a, b) => b.points - a.points || a.camp - b.camp), rangQz = (l, x) => l.findIndex(y => y.points === x.points);
  // L'écran ne s'éteint pas pendant une partie. Le système lâche ce verrou à l'arrière-plan : il est redemandé au retour.
  let veilleQz = null, veilleQzVoulue = false;
  async function veillerQz(oui) {
    if (oui === veilleQzVoulue && (!oui || (veilleQz && !veilleQz.released))) return; veilleQzVoulue = oui;
    if (!oui) { const v = veilleQz; veilleQz = null; if (v) v.release().catch(() => {}); return; }
    if (!navigator.wakeLock || document.hidden) return;
    try { const v = await navigator.wakeLock.request("screen"); if (!veilleQzVoulue || (veilleQz && !veilleQz.released)) v.release().catch(() => {}); else veilleQz = v; } catch (e) {}
  }
  function arreterQz() { veillerQz(false); clearTimeout(sondeQz); clearInterval(ticQz); sondeQz = ticQz = null; salonQz = null; etatSalonQz = null; vueQz = null; podiumQz = null; }

  // ---------- L'accueil du jeu ----------
  function ouvrirQuiz(depuisAmis) {
    if (typeof depuisAmis === "boolean") qzDepuisAmis = depuisAmis;
    quitterJeuPrincipal(); arreterQz();
    if (!qzOuvertTrace) { qzOuvertTrace = true; journalQz("ouverture", {}); }
    afficherEcran("quiz"); rendreQzAccueil();
    if (amis.profil) { pouls(); planifierPouls(); }
  }
  const LONGUEURS_QZ = { 7: "Courte", 12: "Normale", 18: "Longue" };
  const choixQz = (id, l) => `<div class="bac-themes" id="${id}">${l.map(([v, lib, on]) => `<button type="button" data-v="${v}" class="${on ? "on" : ""}" aria-pressed="${!!on}">${lib}</button>`).join("")}</div>`;
  const melangeQz = (r) => (r.jeu || "tout") === "tout";
  const choixReglagesQz = (id, r, themes) => `<p class="small" style="margin:0">Au programme</p>${choixQz(id + "-jeu", QZX.JEUX.map(x => [x.id, `${x.ico} ${x.nom}`, (r.jeu || "tout") === x.id]))}
      <p class="small" style="margin:10px 0 0">Longueur</p>${choixQz(id + "-manches", QZX.MANCHES.map(n => [n, `${LONGUEURS_QZ[n]} · ${melangeQz(r) ? n : n * 5}`, r.manches === n]))}
      ${melangeQz(r) ? `<p class="small" style="margin:10px 0 0">Familles de thèmes</p>${choixQz(id + "-familles", QZX.FAMILLES.filter(f => !themes || themes[f.id]).map(f => [f.id, `${f.ico} ${f.nom}`, r.familles.includes(f.id)]))}` : ""}
      <p class="small" style="margin:10px 0 0">Temps par question</p>${choixQz(id + "-calme", [["non", "Normal", !r.calme], ["oui", "Tranquille", r.calme]])}`;
  // Une pression sur un réglage : { manches }, { calme } ou { familles } (au moins une reste choisie), ou null.
  const reglageQz = (cle, b, r) => { const v = b.dataset.v; if (cle === "manches") return { manches: Number(v) }; if (cle === "jeu") return { jeu: v }; if (cle === "calme") return { calme: v === "oui" };
    const l = r.familles.includes(v) ? r.familles.filter(x => x !== v) : r.familles.concat(v); if (!l.length) { toastNav("Garde au moins une famille de thèmes."); return null; } return { familles: l }; };
  const longueurQz = (r) => r.jeu === "drapeaux" || r.jeu === "capitales" ? `${r.manches * 5} ${r.jeu}` : `${r.manches} manches`;
  function rendreQzAccueil() {
    const el = $("ecran-quiz"), e = QZX.memoire(profilDefi()), salons = e.salons, rec = e.records[QZX.cleRecord(e.seul.manches, e.seul.jeu)];
    barreBac(false);
    el.innerHTML = `${mentionVisiteurQz()}<span class="mode-badge quiz">Quiz éclair</span><h2 class="titre-ecran" style="margin-top:4px">Ose ta note, puis assume</h2>
      <div class="qz-echelle" aria-hidden="true">${[2, 4, 6, 8, 10].map(n => `<i class="n${n}">${n}</i>`).join("")}</div>
      <p class="sous-ecran">Un thème s'affiche. Tu te notes de 1 à 10 avant de voir la question : plus tu vises haut, plus elle est dure, et plus elle rapporte. De 1 à 5, quatre réponses au choix ; à partir de 6, tu l'écris. Et de temps en temps, une manche éclair : cinq drapeaux ou cinq capitales, le plus vite possible.</p>${boutonRegles("quiz")}
      ${visiteurQuiz ? "" : `<div class="panel" id="qz-seul"><h2>Jouer seul</h2>
        ${e.solo ? `<button class="btn btn-jaune btn-large" id="qz-reprendre">Reprendre ma partie</button><p class="small" style="margin:6px 0 10px">${esc(e.solo.titre || "")}</p>` : ""}
        <div id="qz-seul-reglages">${choixReglagesQz("qs", e.seul)}</div>
        ${rec ? `<p class="small" id="qz-record" style="margin:10px 0 0">🏆 Ton record sur ${longueurQz(e.seul)} : <strong>${ptsQz(rec)}</strong></p>` : ""}
        <div class="actions-fin"><button class="btn ${e.solo ? "" : "btn-jaune "}btn-large" id="qz-solo">${e.solo ? "Nouvelle partie" : "Jouer seul"}</button></div><p class="cr-err" id="qz-solo-err" role="alert"></p></div>`}
      <div class="panel"><h2>Jouer entre amis</h2>
        <p class="small" style="margin:0">De ${QZX.MIN} à ${QZX.MAX} joueurs, chacun sur son téléphone. Chacun pour soi ou en équipes.</p>
        <div class="actions-fin"><div class="rang"><button class="btn btn-jaune" id="qz-creer">Créer un salon</button><button class="btn" id="qz-rejoindre">J'ai un code</button></div></div></div>
      <div id="qz-form"></div>
      ${amisActif() ? `<div class="panel" id="qz-amis" data-jeu="quiz" data-salon="">${htmlAmisEnLigne("")}</div>` : ""}
      ${salons.length ? `<div class="panel" id="qz-salons"><h2>Mes salons</h2>${salons.slice(0, 6).map(x => `<div class="amis-ligne"><div class="qui"><strong>${esc(x.titre)}</strong><span class="small">${esc(x.code)}</span></div><button class="btn" data-salon="${esc(x.code)}">Ouvrir</button></div>`).join("")}</div>` : ""}`;
    const ouvrir = $("qz-reprendre"); if (ouvrir) ouvrir.addEventListener("click", () => ouvrirSalonQz(e.solo.code));
    if ($("qz-solo")) $("qz-solo").addEventListener("click", () => lancerSoloQz());
    ["jeu", "manches", "familles", "calme"].forEach(cle => el.querySelectorAll(`#qs-${cle} button`).forEach(b => b.addEventListener("click", () => {
      const r = reglageQz(cle, b, QZX.memoire(profilDefi()).seul); if (!r) return; const y = scrollY; QZX.reglerSeul(profilDefi(), r); rendreQzAccueil(); window.scrollTo(0, y); const f = el.querySelector(`#qs-${cle} [data-v="${b.dataset.v}"]`); if (f) f.focus({ preventScroll: true }); })));
    $("qz-creer").addEventListener("click", () => amis.profil ? defierAmis([], "quiz") : formulaireQz(true));
    $("qz-rejoindre").addEventListener("click", () => formulaireQz(false));
    el.querySelectorAll("#qz-salons [data-salon]").forEach(b => b.addEventListener("click", () => ouvrirSalonQz(b.dataset.salon)));
    const za = $("qz-amis"); if (za) brancherAmisEnLigne(za);
    brancherNav(el);
  }
  // Seul : la partie part aussitôt. Elle se garde sur le serveur : on peut fermer l'application et la reprendre.
  async function lancerSoloQz() {
    const b = $("qz-solo"), r = QZX.memoire(profilDefi()).seul, pseudo = (amis.profil && amis.profil.pseudo) || pseudoPropre(store.get("quotidien_pseudo")) || "Toi"; if (b.disabled) return;
    b.disabled = true; $("qz-solo-err").textContent = ""; debloquerSonCh();
    try {
      const x = await API.rpc("qz_creer", { p_joueur: joueurDefi(), p_pseudo: pseudo, p_solo: true, p_reglages: r }); if (ecranCourant !== "quiz" || salonQz) return;
      if (!x || !x.ok) throw new Error(RAISONS_QZ[x && x.raison] || "Impossible de lancer la partie.");
      journalQz("solo_lance", { manches: r.manches, familles: r.familles.length }); ouvrirSalonQz(x.code);
    } catch (e) { if ($("qz-solo-err")) { $("qz-solo-err").textContent = e.message && !/fetch|abort|network/i.test(e.message) ? e.message : "Connexion impossible. Vérifie ta connexion puis réessaie."; b.disabled = false; } }
  }
  const champPseudoQz = () => `<label class="small" for="qz-champ-pseudo">Ton pseudo (visible par les autres joueurs)</label>
    <input class="champ" id="qz-champ-pseudo" maxlength="16" autocomplete="nickname" value="${esc((amis.profil && amis.profil.pseudo) || store.get("quotidien_pseudo") || "")}" placeholder="Ex. Mat" required>`;
  function formulaireQz(creer) {
    const zone = $("qz-form");
    zone.innerHTML = `<div class="panel"><h2>${creer ? "Créer un salon" : "Rejoindre un salon"}</h2><form id="qz-form-salon">
        ${creer ? "" : `<label class="small" for="qz-champ-code">Code du salon (6 caractères)</label><input class="champ" id="qz-champ-code" maxlength="6" autocapitalize="characters" autocomplete="off" placeholder="Ex. 4C59K7" style="margin-bottom:10px;text-transform:uppercase" required>`}
        ${champPseudoQz()}
        <div class="actions" style="margin-top:10px"><button class="btn primary btn-large" type="submit">${creer ? "Créer le salon" : "Rejoindre"}</button></div><p class="cr-err" id="qz-err" role="alert"></p></form></div>`;
    zone.scrollIntoView({ behavior: "smooth", block: "center" });
    $("qz-form-salon").addEventListener("submit", async (ev) => {
      ev.preventDefault(); const pseudo = pseudoPropre($("qz-champ-pseudo").value); if (!pseudo) { $("qz-err").textContent = "Choisis un pseudo."; return; }
      store.set("quotidien_pseudo", pseudo); const b = ev.target.querySelector("[type=submit]"), lib = b.textContent; b.disabled = true; b.textContent = "Un instant…";
      try {
        const code = creer ? "" : $("qz-champ-code").value.toUpperCase().replace(/[^A-Z0-9]/g, "");
        const r = creer ? await API.rpc("qz_creer", { p_joueur: joueurDefi(), p_pseudo: pseudo }) : await API.rpc("qz_rejoindre", { p_code: code, p_joueur: joueurDefi(), p_pseudo: pseudo });
        if (!r || !r.ok) throw new Error(RAISONS_QZ[r && r.raison] || (creer ? "Création impossible." : "Impossible de rejoindre ce salon."));
        if (creer) journalQz("salon_cree", {}); else if (!r.deja) journalQz("salon_rejoint", {});
        assurerProfilAmis(pseudo); ouvrirSalonQz(creer ? r.code : code, creer);
      } catch (e) { $("qz-err").textContent = e.message && !/fetch|abort|network/i.test(e.message) ? e.message : "Connexion impossible. Vérifie ta connexion puis réessaie."; b.disabled = false; b.textContent = lib; }
    });
  }

  // ---------- Un salon : entrer, suivre l'état ----------
  // Invitation acceptée, en bandeau ou dans une conversation : on entre avec le pseudo du profil, sans formulaire.
  async function rejoindreSalonQz(code, conv) {
    const pseudo = (amis.profil && amis.profil.pseudo) || pseudoPropre(store.get("quotidien_pseudo"));
    if (pseudo) { try { const r = await API.rpc("qz_rejoindre", { p_code: code, p_joueur: joueurDefi(), p_pseudo: pseudo }); if (r && r.ok && !r.deja) journalQz("salon_rejoint", { par: "invitation" }); } catch (e) {} }
    return ouvrirSalonQz(code, false, conv);
  }
  async function ouvrirSalonQz(code, vientDeCreer, conv) {
    if (conv) qzDepuisAmis = true; quitterJeuPrincipal(); arreterQz();
    const D = salonQz = { code: String(code).toUpperCase(), vientDeCreer: !!vientDeCreer, conv: conv || null, charge: false, limite: null, note: null };
    afficherEcran("quiz"); barreBac(false);
    $("ecran-quiz").innerHTML = `<span class="mode-badge quiz">Quiz éclair</span><div class="panel"><span class="spin" aria-hidden="true"></span> Chargement…</div>`;
    if (amis.profil) { pouls(); planifierPouls(); }
    ticQz = setInterval(tictacQz, 200);
    await rafraichirSalonQz(); if (salonQz === D) planifierSondeQz();
  }
  // Seul, rien ne bouge sans moi : une demande de temps en temps suffit (la fin du chrono en déclenche une).
  function planifierSondeQz() {
    clearTimeout(sondeQz); if (!salonQz) return; const D = salonQz;
    sondeQz = setTimeout(async () => { if (ecranCourant === "quiz" && !document.hidden) await rafraichirSalonQz(); if (salonQz === D) planifierSondeQz(); }, etatSalonQz && etatSalonQz.solo ? 10000 : rythmeSonde(mancheQzEnCours()));
  }
  document.addEventListener("visibilitychange", () => { if (salonQz && ecranCourant === "quiz" && !document.hidden) rafraichirSalonQz(); });
  async function rafraichirSalonQz() {
    const D = salonQz; if (!D || D.charge) return; D.charge = true; const n = D.actions | 0; let g;
    try { g = await API.rpc("qz_etat", { p_code: D.code, p_joueur: joueurDefi() }); }
    catch (e) {
      if (salonQz === D && !etatSalonQz) { $("ecran-quiz").innerHTML = `<div class="panel"><h2>Connexion impossible</h2><p>Vérifie ta connexion, puis réessaie.</p><div class="actions-fin"><button class="btn primary btn-large" id="qz-reessayer">Réessayer</button></div></div>`; $("qz-reessayer").addEventListener("click", () => ouvrirSalonQz(D.code, D.vientDeCreer, D.conv)); }
      return;
    } finally { D.charge = false; }
    if (salonQz === D && ecranCourant === "quiz" && n === (D.actions | 0)) recevoirSalonQz(g);   // demandé avant un geste dont la réponse est déjà là : périmé
  }
  function recevoirSalonQz(g) {
    const el = $("ecran-quiz"), D = salonQz; if (!D) return;
    if (!g || !g.existe || (g.solo && !g.membre)) {
      QZX.oublierSalon(profilDefi(), D.code); arreterQz(); barreBac(false);
      el.innerHTML = `<div class="panel"><h2>Partie introuvable</h2><p>Ce lien ou ce code ne correspond à aucun salon. Vérifie qu'il a été copié en entier.</p><div class="actions-fin"><button class="btn primary btn-large" id="qz-retour">Retour à Quiz éclair</button></div></div>`;
      $("qz-retour").addEventListener("click", () => ouvrirQuiz()); return;
    }
    etatSalonQz = g; const m = g.manche, enJeu = mancheQzEnCours();
    if (g.solo) { const cle = m && enJeu ? `${m.genre === "eclair" ? m.titre + " : série" : "Manche"} ${m.manche} sur ${m.nb_manches}` : ""; if (cle !== D.solo) { D.solo = cle; QZX.memoriserSolo(profilDefi(), enJeu ? { code: g.code, titre: cle } : null); } }
    else if (g.membre) { QZX.memoriserSalon(profilDefi(), { code: g.code, titre: g.nom }); publierAvatarSiBesoin(g); }
    D.limite = m && m.reste_ms != null ? performance.now() + m.reste_ms : null; D.duree = m && m.pas !== D.pas && m.reste_ms ? m.reste_ms : D.duree;
    const etape = m ? [g.partie.numero, m.pas].join("|") : "", neuf = etape !== D.etape, premier = D.etape === undefined;
    if (neuf) { D.etape = etape; D.pas = m && m.pas; D.note = null; D.parti = false; if (!premier && !enJeu) fermerConfirmation(); if (enJeu && $("dlg-podium").open) $("dlg-podium").close(); }
    // Entre amis, l'XP est comptée avant de dessiner la fin : elle est dans le podium, qui s'ouvre aussitôt.
    if (neuf && !premier && !g.solo && m && m.phase === "fin" && m.complete) { const c = campsQz(g).find(x => x.moi); if (c) garderXp(D, g.partie.numero, xpDirect("quiz", g.code + "-" + g.partie.numero, c.points > 0 && c.points === classesQz(g)[0].points, true)); }
    if (!enJeu) { const a = document.activeElement, saisie = a && a.tagName === "INPUT" && !a.readOnly && el.contains(a); if (!saisie || g.membre) rendreSalonQz(g); }
    else rendreMancheQz(g);
    if (neuf && m) annoncerQz(g, premier);
    veillerQz(enJeu);
    if (typeof majRetour === "function") majRetour();
  }
  // Un geste : son bouton se bloque, le serveur répond avec le nouvel état, qui fait foi. Rend la réponse, ou null sans réseau.
  async function gesteQz(nom, params, b) {
    const D = salonQz; if (!D || D.envoi) return null; D.envoi = true; if (b) b.disabled = true; debloquerSonCh(); let r = null;
    try { r = await API.rpc(nom, Object.assign({ p_code: D.code, p_joueur: joueurDefi() }, params)); } catch (e) {}
    D.envoi = false; D.actions = (D.actions | 0) + 1; if (b && b.isConnected) b.disabled = false; if (salonQz !== D) return null;
    if (!r) { toastNav("Connexion impossible : rien n'est parti."); return null; }
    if (r.salon) recevoirSalonQz(r.salon);
    return r;
  }
  const pasQz = () => ({ p_pas: mancheQz() ? mancheQz().pas : 0 });
  const refusQz = (r) => { if (r && !r.ok && !["retard", "deja", "accord"].includes(r.raison)) toastNav(RAISONS_QZ[r.raison] || "Action impossible."); return r; };
  function abandonnerQz() { gesteQz("qz_abandonner", {}).then(r => { if (r && r.ok) { journalQz("abandon", {}); if (mancheQzEnCours()) quitterSalonQz(); } }); }

  // Le chrono, calé sur le temps restant donné par le serveur. À zéro, ce qui est écrit ou choisi part tout seul, puis on
  // redemande l'état : c'est cette demande qui fait avancer la partie.
  function tictacQz() {
    const D = salonQz, m = mancheQz(); if (!D || ecranCourant !== "quiz") return;
    const c = $("qz-chrono"); if (!c) return; c.classList.toggle("hidden", D.limite == null); if (D.limite == null) return;
    const t = $("qz-reste"), ms = Math.max(0, D.limite - performance.now()), s = Math.ceil(ms / 1000);
    if (s !== secQz || t.textContent !== String(s)) { secQz = s; t.textContent = s; }
    $("qz-jauge").style.width = Math.min(100, ms / (D.duree || 1) * 100) + "%"; $("qz-tete").classList.toggle("urgent", ms < (m && m.genre === "eclair" ? 4000 : 10000) && attenduQz());
    if ($("qz-rebours")) $("qz-rebours").textContent = Math.max(1, Math.min(3, s));
    if (!ms && m && !D.parti && m.genre !== "eclair" && attenduQz()) { D.parti = true; const v = m.phase === "note" ? D.note : $("qz-reponse") && $("qz-reponse").value.trim(); if (v) { envoyerQz(String(v), jePorteQz()); return; } }
    if (!ms && Date.now() - forceQz > 900) { forceQz = Date.now(); rafraichirSalonQz(); }
  }
  // Ce qui vient de changer : un son, une vibration, et le regard en haut de l'écran.
  function annoncerQz(g, premier) {
    const m = g.manche, D = salonQz, c = campsQz(g).find(x => x.moi); if (premier) return;
    window.scrollTo(0, 0);
    if (m.phase === "note" || m.phase === "depart") effetCh("tour", [40, 60, 40]);
    else if (m.phase === "question") effetCh("sortie", 30);
    else if (m.phase === "resultat") {
      effetCh(c && c.gain ? "victoire" : "prise", c && c.gain ? [40, 40, 80] : 40);
      if (c && D.jouee !== g.partie.numero) { D.jouee = g.partie.numero; journalQz("partie_jouee", { mode: g.solo ? "seul" : g.reglages.mode, joueurs: g.membres.filter(x => x.joue).length, manches: m.nb_manches }); }
    } else if (m.phase === "fin" && m.complete) {
      const l = classesQz(g), gagne = c && c.points > 0 && c.points === l[0].points, record = g.solo && c ? QZX.noterSolo(profilDefi(), QZX.cleRecord(m.nb_manches, g.reglages.jeu), c.points) : false; D.record = record;
      if (c) journalQz("partie_finie", { mode: g.solo ? "seul" : g.reglages.mode, joueurs: g.membres.filter(x => x.joue).length, manches: m.nb_manches, points: c.points, gagne: !!gagne });
      if (g.solo && c) { garderXp(D, g.partie.numero, xpDirect("quiz", g.code + "-" + g.partie.numero, record, false)); vueQz = null; rendreSalonQz(g); }
      const fete = g.solo ? record : gagne; effetCh(fete || (g.solo && c && c.points) ? "victoire" : "defaite", fete ? [60, 40, 60] : 0); if (fete) confettis();
    }
    const cible = m.phase === "question" && $("qz-reponse") && matchMedia("(hover: hover)").matches ? $("qz-reponse") : $("qz-titre"); if (cible) cible.focus({ preventScroll: true });
  }

  // ---------- Le salon : avant la partie, puis à la fin ----------
  function htmlPodiumQz(g) {
    const l = classesQz(g), max = l.length ? l[0].points : 0, un = l.filter(x => x.points === max), eq = enEquipes(g);
    const phrase = !max ? "Personne n'a marqué de point." : un.length > 1 ? `Égalité : ${listeQz(un.map(x => eq ? "les " + esc(x.nom) : x.moi ? "toi" : esc(x.nom)))}.` : eq ? `Les ${esc(un[0].nom)} gagnent la partie !` : `${un[0].moi ? "Tu gagnes" : esc(un[0].nom) + " gagne"} la partie !`;
    return `<h2 id="podium-titre">Partie terminée</h2><p class="podium-phrase" id="podium-phrase">🏆 ${phrase}</p>
      <ol class="podium" id="podium">${l.slice(0, 3).map((x, i) => { const r = rangQz(l, x) + 1; return `<li class="marche p${i + 1}${x.moi ? " moi" : ""}" data-pseudo="${esc(x.nom)}" data-rang="${r}"><span class="marche-av">${x.img(i ? 60 : 78)}</span><b class="marche-nom">${esc(x.nom)}${x.moi && !eq ? " (toi)" : ""}</b><span class="marche-pts">${ptsQz(x.points)}</span><span class="marche-bloc">${r}<sup>${r === 1 ? "er" : "e"}</sup></span></li>`; }).join("")}</ol><div class="podium-socle" aria-hidden="true"></div>
      ${l.length > 3 ? `<ol class="podium-suite" id="podium-suite" start="4">${l.slice(3).map(x => `<li class="${x.moi ? "moi" : ""}"><span class="rang">${rangQz(l, x) + 1}</span><span class="av">${x.img(36)}</span><span class="nom">${nomCampQz(g, x)}</span><span class="pts">${ptsQz(x.points)}</span></li>`).join("")}</ol>` : ""}
      ${xpGardee(salonQz, g.partie.numero)}<div class="actions-fin">${g.ouvert ? zoneRv("quiz") : ""}<button class="btn btn-large" id="podium-fermer">Fermer</button></div>`;
  }
  function ouvrirPodiumQz(g) {
    const d = $("dlg-podium"); $("podium-corps").innerHTML = htmlPodiumQz(g); $("podium-fermer").addEventListener("click", () => d.close()); majRv("quiz"); if (!d.open) { d.showModal(); d.scrollTop = 0; }
  }
  // Mon parcours : chaque manche, la note prise, réussie ou non, et ce que ça dit de moi.
  function htmlParcoursQz(g) {
    const c = campsQz(g).find(x => x.moi); if (!c || !(c.histo || []).length) return ""; const b = QZX.bilan(c.histo);
    return `<div class="panel" id="qz-parcours"><h2>${enEquipes(g) ? "Le parcours de l'équipe" : "Ton parcours"}</h2>
      ${b.profil ? `<p class="qz-profil"><span aria-hidden="true">${b.profil.ico}</span><span><b>${b.profil.nom}</b>${b.profil.texte}</span></p>` : ""}
      <ol class="qz-manches">${c.histo.map(x => `<li class="${x.j ? "ok" : "non"}"><span class="i" aria-hidden="true">${esc(x.i)}</span><span class="t">${esc(x.t)}<small>${x.g === "nombre" ? "le même nombre pour tous" : x.g === "eclair" ? `manche éclair, ${x.b | 0} sur 5` : `note ${x.n}${x.v ? ", le plus rapide" : ""}`}</small></span><b>${x.p ? "+" + x.p : x.j ? "✓" : "0"}</b></li>`).join("")}</ol></div>`;
  }
  function htmlDistinctionsQz(g) {
    const l = campsQz(g), d = l.length > 1 ? QZX.distinctions(l) : []; if (!d.length) return "";
    return `<div class="panel" id="qz-distinctions"><h2>Les distinctions</h2><ul class="qz-titres">${d.map(x => { const c = l.find(y => y.camp === x.camp); return `<li>${c.img(40)}<span><b>${x.ico} ${x.titre}</b><small>${nomCampQz(g, c)} · ${esc(x.detail)}</small></span></li>`; }).join("")}</ul></div>`;
  }
  function htmlClassementQz(g) {
    const l = classesQz(g); if (l.length < 2) return "";
    return `<div class="panel" id="qz-classement"><h2>Classement</h2><table class="classement">${l.map(x => `<tr class="${x.moi ? "moi" : ""}"><td class="rang">${["🥇", "🥈", "🥉"][rangQz(l, x)] || rangQz(l, x) + 1}</td><td><span class="nom-av">${x.img(26)}<span>${nomCampQz(g, x)}</span></span></td><td class="num">${ptsQz(x.points)}</td></tr>`).join("")}</table></div>`;
  }
  function htmlReglagesQz(g) {
    const r = g.reglages, tout = melangeQz(r), minutes = Math.round(r.manches * (tout ? (r.calme ? 95 : 60) : r.calme ? 85 : 52) / 60), duree = `Environ ${minutes} minutes.`;
    if (!g.hote) return `<div class="panel" id="qz-reglages"><h2>Réglages</h2><p style="margin:0">${r.mode === "equipes" ? `${r.equipes} équipes` : "Chacun pour soi"} · ${longueurQz(r)}${!tout ? "" : ` · ${r.familles.length === QZX.FAMILLES.length ? "tous les thèmes" : listeQz(QZX.FAMILLES.filter(f => r.familles.includes(f.id)).map(f => f.nom.toLowerCase()))}`}${r.calme ? " · temps tranquille" : ""}</p><p class="small" style="margin:6px 0 0">${duree} Seul l'hôte change les réglages.</p></div>`;
    return `<div class="panel" id="qz-reglages"><h2>Réglages</h2>
      <p class="small" style="margin:0">Façon de jouer</p>${choixQz("qr-mode", [["chacun", "Chacun pour soi", r.mode === "chacun"], [2, "2 équipes", r.mode === "equipes" && r.equipes === 2], [3, "3 équipes", r.mode === "equipes" && r.equipes === 3], [4, "4 équipes", r.mode === "equipes" && r.equipes === 4]])}
      <div style="height:10px"></div>${choixReglagesQz("qr", r, r.themes && Object.values(r.themes).some(Boolean) ? r.themes : null)}<p class="small" style="margin:8px 0 0">${duree}</p></div>`;
  }
  // En équipes : qui est où, et un bouton pour changer.
  function htmlEquipesQz(g) {
    const moi = g.membres.find(x => x.moi) || {};
    return `<div class="qz-equipes" id="qz-equipes">${QZX.EQUIPES.slice(0, g.reglages.equipes).map((E, k) => { const l = g.membres.filter(x => x.equipe === k);
      return `<section class="qz-equipe${moi.equipe === k ? " moi" : ""}" data-equipe="${k}"><h3><span aria-hidden="true">${E.ico}</span> ${E.nom}</h3>${l.length ? `<ul>${l.map(x => `<li class="${x.en_ligne ? "" : "absent"}" data-pseudo="${esc(x.pseudo)}">${dessinQz(g, x, 32)}<span>${esc(x.pseudo)}${x.moi ? " (toi)" : ""}</span>${x.pret ? `<b>✓</b>` : ""}</li>`).join("")}</ul>` : `<p class="small">Personne</p>`}
        ${moi.equipe === k ? "" : `<button type="button" class="btn" data-aller="${k}">Rejoindre</button>`}</section>`; }).join("")}</div>`;
  }
  function rendreSalonQz(g) {
    const el = $("ecran-quiz"), m = g.manche, D = salonQz, on = (id, f) => { const b = $(id); if (b) b.addEventListener("click", f); }, nb = g.membres.length, hote = g.membres.find(x => x.hote) || g.membres[0], moi = g.membres.find(x => x.moi) || {}, eq = enEquipes(g);
    const phase = !g.membre ? "dehors" : !m || m.phase === "attente" ? "attente" : m.phase;
    const sig = JSON.stringify([phase, D.etape, g.membres.map(x => [x.pseudo, x.en_ligne, x.pret, x.points, x.hote, x.avatar, x.equipe]), g.reglages, g.ouvert, g.hote]);
    if (sig !== vueQz) {
      vueQz = sig; barreBac(false);
      const badge = `${mentionVisiteurQz()}<span class="mode-badge quiz">Quiz éclair${g.hote && !g.solo ? " · tu es l'hôte" : ""}</span>`;
      const retour = `<div class="actions" style="margin-top:16px"><button class="lien-discret" id="qz-retour">${D.conv ? "Retour à la conversation" : "Retour à Quiz éclair"}</button></div>`;
      if (!g.membre) return rendreInviteQz(g, hote, badge, retour);
      if (g.solo) { rendreFinSoloQz(g, badge, retour); on("qz-retour", quitterSalonQz); brancherNav(el); majRv("quiz"); return; }
      const signaler = nb > 1 ? `<div class="actions" style="margin-top:6px"><button type="button" class="lien-discret" id="qz-signaler">Signaler ou bloquer un joueur</button></div>` : "";
      const cases = String(g.code).split("").map(c => `<span class="${/[0-9]/.test(c) ? "chiffre" : ""}">${esc(c)}</span>`).join(""), place = g.ouvert && nb < g.max_membres;
      const codeSalon = `<div class="bac-codebox${phase === "attente" && place ? "" : " petit"}" id="qz-codebox"><p class="etiq">Code${phase === "attente" && place ? " du salon" : ""}</p><p class="bac-code" id="qz-code" aria-label="Code du salon : ${esc(String(g.code).split("").join(" "))}">${cases}</p>${phase === "attente" && place ? `<p class="aide">Donne ce code à tes amis : ils le tapent dans l'onglet Amis, « Rejoindre une partie ».${/[0-9]/.test(g.code) ? " Cases bleues : des chiffres." : ""}</p><button class="btn" id="qz-copier-code">Copier le code</button>` : ""}</div>`;
      const invite = place ? `<details ${phase === "attente" && nb < QZX.MIN && !D.conv ? "open" : ""} style="margin-top:10px"><summary class="small pli">Inviter des amis (encore ${pluriel(g.max_membres - nb, "place")})</summary>
          <div class="linkbox" style="margin-top:4px"><input readonly value="${lienQz(g.code)}" aria-label="Lien du salon"><button class="btn" data-copie>Copier</button></div>
          <div class="actions" style="margin-top:8px"><button class="btn btn-large" id="qz-partager">Partager l'invitation</button></div><p class="small lien-partage hidden" id="qz-copie-ok">Invitation copiée : colle-la dans une conversation.</p></details>` : "";
      const joueurs = `<div class="panel"><h2>${eq ? "Équipes" : "Joueurs"} <span id="qz-compteur">(${nb}/${g.max_membres})</span></h2>${eq ? htmlEquipesQz(g) : htmlJoueurs(g.membres, phase === "attente")}${invite}</div>`;
      const ferme = g.ouvert ? "" : `<div class="panel"><p style="margin:0">Ce salon est fermé.</p></div>`;
      let corps;
      if (phase === "attente") {
        const ici = g.membres.filter(x => x.en_ligne || x.moi), attendus = ici.filter(x => !x.moi && !x.pret).map(x => `<strong>${esc(x.pseudo)}</strong>`), une = eq && new Set(ici.map(x => x.equipe)).size < 2;
        const lancer = !g.ouvert ? "" : `<div class="panel" id="qz-lancement"><h2>La partie</h2>${ici.length < QZX.MIN ? `<button class="btn primary btn-large" disabled>Je suis prêt</button><p class="small" id="qz-attente" style="margin:8px 0 0">Il faut au moins ${QZX.MIN} joueurs dans le salon : invite un ami.</p>`
          : moi.pret ? `<p style="margin:0" id="qz-attente" role="status"><span class="spin" aria-hidden="true" style="border-top-color:var(--c1e)"></span> <strong>Tu es prêt.</strong> ${une ? "Il faut du monde dans au moins deux équipes." : attendus.length ? `En attente de ${listeQz(attendus)}.` : "La partie démarre…"}</p><div class="actions" style="margin-top:10px"><button class="btn" id="qz-pas-pret">Annuler</button></div>`
          : `<button class="btn primary btn-large" id="qz-pret">Je suis prêt</button><p class="small" id="qz-attente" style="margin:8px 0 0">${une ? "Il faut du monde dans au moins deux équipes." : "La partie démarre quand tous les joueurs connectés sont prêts."}</p>`}</div>`;
        const zone = zoneAmisSalon("qz-amis", "quiz", g);
        corps = `<h2 class="titre-ecran" style="margin-top:4px">${esc(g.nom)}</h2>${codeSalon}${htmlAPrevenir(g.code)}${ferme}${joueurs}${nb < QZX.MIN ? zone : ""}${lancer}${htmlReglagesQz(g)}${nb < QZX.MIN ? "" : zone}<div style="margin-top:16px">${boutonRegles("quiz")}</div>`;
      } else {
        const l = classesQz(g);
        corps = `<h2 class="titre-ecran" style="margin-top:4px">Partie terminée</h2>
          <div class="panel" id="qz-fin"><p style="margin:0;font-weight:800">${m.complete ? "" : "La partie s'est arrêtée : il n'y avait plus assez de joueurs. "}${l.length ? htmlPodiumQz(g).match(/🏆 [^<]*/)[0] : ""}</p>
            <p class="small" style="margin:6px 0 0">Victoires dans ce salon : ${g.membres.map(x => `${x.moi ? "toi" : esc(x.pseudo)} ${x.victoires | 0}`).join(" · ")}</p>
            ${xpGardee(D, g.partie.numero)}<div class="actions-fin">${g.ouvert ? zoneRv("quiz", m.je_joue ? "Rejouer" : "Nouvelle partie") : ""}${l.length ? `<button class="btn btn-large" id="qz-voir-podium">Voir le podium</button>` : ""}${boutonAutresJeux()}</div></div>${ferme}
          ${htmlClassementQz(g)}${htmlDistinctionsQz(g)}${htmlParcoursQz(g)}${joueurs}${g.ouvert ? htmlReglagesQz(g) : ""}`;
      }
      el.innerHTML = badge + corps + signaler + retour;
      on("qz-retour", quitterSalonQz); on("qz-signaler", choisirJoueurQz); on("qz-voir-podium", () => ouvrirPodiumQz(etatSalonQz));
      on("qz-pret", () => gesteQz("qz_pret", { p_pret: true }, $("qz-pret")).then(refusQz)); on("qz-pas-pret", () => gesteQz("qz_pret", { p_pret: false }, $("qz-pas-pret")).then(refusQz));
      el.querySelectorAll("[data-aller]").forEach(b => b.addEventListener("click", () => gesteQz("qz_equipe", { p_equipe: Number(b.dataset.aller) }, b).then(refusQz)));
      on("qz-copier-code", async () => { let ok = false; try { await navigator.clipboard.writeText(g.code); ok = true; } catch (e) {} toastNav(ok ? `Code ${g.code} copié.` : `Le code est ${g.code}.`); });
      const partager = async () => {
        const texte = `🧠 QUIZ ÉCLAIR — ${moi.pseudo || hote.pseudo} t'invite : un thème, tu te notes de 1 à 10, et la question tombe ! (2 à 12 joueurs, seuls ou en équipes)\nCode : ${g.code}\n${lienQz(g.code)}`;
        try { if (navigator.share) { await navigator.share({ text: texte }); return; } await navigator.clipboard.writeText(texte); } catch (e) { if (e && e.name === "AbortError") return; try { await navigator.clipboard.writeText(texte); } catch (e2) {} }
        const c = $("qz-copie-ok"); if (c) c.classList.remove("hidden");
      };
      on("qz-partager", partager); brancherAPrevenir(partager); if ($("qz-amis")) monterZoneAmis("qz-amis"); brancherCopie(el); brancherNav(el); brancherReglagesQz(el);
    }
    if (phase === "fin") {
      majRv("quiz");
      const cle = g.code + "|" + g.partie.numero;   // le podium s'ouvre tout seul une fois, quand la partie finit sous mes yeux
      if (podiumQz === null) podiumQz = D.vue ? "" : cle; if (!g.solo && podiumQz !== cle && m.complete && classesQz(g).length && !document.querySelector("dialog[open]")) { podiumQz = cle; ouvrirPodiumQz(g); }
    } else D.vue = true;
  }
  function rendreFinSoloQz(g, badge, retour) {
    const m = g.manche, c = campsQz(g)[0] || { points: 0, histo: [] }, b = QZX.bilan(c.histo), rec = QZX.memoire(profilDefi()).records[QZX.cleRecord(m.nb_manches, g.reglages.jeu)];
    $("ecran-quiz").innerHTML = `${badge}<h2 class="titre-ecran" style="margin-top:4px">${m.complete ? "Partie terminée" : "Partie arrêtée"}</h2>
      <div class="panel qz-score-seul" id="qz-fin"><p class="n">${c.points}</p><p class="u">${c.points > 1 ? "points" : "point"}</p>${b.nb ? `<p class="small">${b.justes} ${b.justes > 1 ? "thèmes réussis" : "thème réussi"} sur ${b.nb}</p>` : ""}${b.eclairs ? `<p class="small">${b.vus} ${b.vus > 1 ? "bonnes réponses" : "bonne réponse"} sur ${b.eclairs} en manche éclair</p>` : ""}
        ${salonQz.record ? `<p class="qz-record">🏆 Nouveau record !</p>` : m.complete && rec ? `<p class="small">Ton record sur ${longueurQz(g.reglages)} : ${ptsQz(rec)}</p>` : ""}
        ${xpGardee(salonQz, g.partie.numero)}<div class="actions-fin">${g.ouvert ? zoneRv("quiz", "Rejouer") : ""}${boutonAutresJeux()}</div></div>${htmlParcoursQz(g)}${retour}`;
  }
  function brancherReglagesQz(el) {
    const regler = async (r, cible) => { if (!r) return; refusQz(await gesteQz("qz_reglages", { p_reglages: r })); const f = el.querySelector(cible); if (f) f.focus({ preventScroll: true }); };
    el.querySelectorAll("#qr-mode button").forEach(b => b.addEventListener("click", () => regler(b.dataset.v === "chacun" ? { mode: "chacun" } : { mode: "equipes", equipes: Number(b.dataset.v) }, `#qr-mode [data-v="${b.dataset.v}"]`)));
    ["jeu", "manches", "familles", "calme"].forEach(cle => el.querySelectorAll(`#qr-${cle} button`).forEach(b => b.addEventListener("click", () => regler(reglageQz(cle, b, etatSalonQz.reglages), `#qr-${cle} [data-v="${b.dataset.v}"]`))));
  }
  // Arrivé par un lien : voir qui joue, choisir son pseudo, entrer.
  function rendreInviteQz(g, hote, badge, retour) {
    const el = $("ecran-quiz"), raison = !g.ouvert ? "ferme" : g.membres.length >= g.max_membres ? "complet" : null;
    el.innerHTML = `${badge}<h2 class="titre-ecran" style="margin-top:4px">${esc(hote.pseudo)} t'invite à jouer</h2><p class="sous-ecran">Un thème, tu te notes de 1 à 10, et la question tombe.</p>
      <div class="panel"><h2>Joueurs (${g.membres.length}/${g.max_membres})</h2>${htmlJoueurs(g.membres)}</div>
      ${raison ? `<div class="panel"><p style="margin:0">${RAISONS_QZ[raison]}</p></div>` : `<div class="panel"><h2>Rejoindre le salon</h2><form id="qz-form-rejoindre">${champPseudoQz()}<div class="actions" style="margin-top:10px"><button class="btn primary btn-large" type="submit">Jouer</button></div><p class="cr-err" id="qz-err" role="alert"></p></form></div>`}<div style="margin-top:16px">${boutonRegles("quiz")}</div>${retour}`;
    $("qz-retour").addEventListener("click", quitterSalonQz);
    const f = $("qz-form-rejoindre"); if (f) f.addEventListener("submit", async (ev) => {
      ev.preventDefault(); const pseudo = pseudoPropre($("qz-champ-pseudo").value); if (!pseudo) return; store.set("quotidien_pseudo", pseudo); const b = f.querySelector("button"); b.disabled = true;
      try { const r = await API.rpc("qz_rejoindre", { p_code: g.code, p_joueur: joueurDefi(), p_pseudo: pseudo }); if (!r || !r.ok) { $("qz-err").textContent = RAISONS_QZ[r && r.raison] || "Impossible de rejoindre."; b.disabled = false; return; }
        journalQz("salon_rejoint", {}); assurerProfilAmis(pseudo); vueQz = null; if (document.activeElement) document.activeElement.blur(); rafraichirSalonQz();
      } catch (e) { $("qz-err").textContent = "Connexion impossible."; b.disabled = false; }
    });
  }

  // ---------- Une manche ----------
  // Le cadre est construit une fois par partie ; ensuite, seules les zones dont le contenu change sont refaites : le champ de
  // réponse garde ce qui est tapé pendant que les autres jouent.
  function majZoneQz(id, html) { const z = $(id); if (!z || z.dataset.sig === html) return false; z.dataset.sig = html; z.innerHTML = html; return true; }
  const envoyerQz = (v, valider, b) => gesteQz("qz_repondre", Object.assign(pasQz(), { p_valeur: v, p_valider: valider }, mancheQz().phase === "question" && salonQz.top != null ? { p_ms: Math.round(performance.now() - salonQz.top) } : null), b).then(refusQz);
  function rendreMancheQz(g) {
    const el = $("ecran-quiz"), m = g.manche, D = salonQz, cadre = "partie|" + g.partie.numero;
    if (vueQz !== cadre) {
      vueQz = cadre; D.vue = true; barreBac(true);
      el.innerHTML = `<div class="ch-entete"><span class="mode-badge quiz" id="qz-badge"></span><span class="ch-entete-actions"><button type="button" class="btn-rouge" id="qz-quitter">Quitter</button></span></div>
        <div class="bac-tete qz-tete" id="qz-tete"><div class="cr-phase"><h2 id="qz-titre" tabindex="-1"></h2><p id="qz-sous"></p></div><div class="bac-chrono hidden" id="qz-chrono"><span class="t"><span id="qz-reste"></span><small> s</small></span><div class="bac-barre"><i id="qz-jauge"></i></div></div></div>
        <div id="qz-carte"></div><div id="qz-equipe"></div><p class="cr-info" id="qz-info" role="status"></p><div id="qz-camps"></div><div id="qz-plus"></div>
        ${g.solo ? "" : `<div class="actions" style="margin-top:12px"><button type="button" class="lien-discret" id="qz-signaler">Signaler ou bloquer un joueur</button></div>`}`;
      $("qz-quitter").addEventListener("click", () => demanderQuitter()); if ($("qz-signaler")) $("qz-signaler").addEventListener("click", choisirJoueurQz);
    }
    const c = campsQz(g).find(x => x.moi), moi = m.moi, nombre = m.genre === "nombre", eq = enEquipes(g), porte = eq && moi ? g.membres.find(x => x.siege === moi.porte) : null;
    const eclair = m.genre === "eclair", E = m.eclair;
    $("qz-badge").textContent = `Quiz éclair · ${g.reglages.jeu && !melangeQz(g.reglages) ? "série " : ""}${m.manche} sur ${m.nb_manches}${m.double ? " · points doublés" : ""}`;
    $("qz-titre").textContent = eclair ? (m.phase === "depart" ? "Prêt ?" : `${m.titre === "Drapeaux" ? "Drapeau" : "Capitale"} ${E.n} sur ${E.sur}`) : m.phase === "note" ? (eq ? "Votre note sur 10 ?" : "Ta note sur 10 ?") : m.phase === "question" ? (nombre ? "Donne un nombre" : moi && moi.note ? `Question à ${moi.note}` : "Question") : "Résultats";
    $("qz-sous").textContent = eclair ? (m.phase === "depart" ? "" : m.phase === "question" && eq && moi && !moi.repondu ? "Le premier qui touche répond pour l'équipe" : `${ptsQz(moi ? moi.cumul : 0)} dans cette série`) : m.phase === "resultat" ? (g.solo && c ? `Total : ${ptsQz(c.points)}` : "") : porte ? (porte.moi ? "Tu réponds pour l'équipe" : `${porte.pseudo} répond pour l'équipe`) : m.phase === "note" ? "Avant de voir la question" : "";
    if (eclair) rendreEclairQz(g, m, moi, c, eq);
    else if (m.phase === "note") rendreNoteQz(g, m, moi, c);
    else if (m.phase === "question") rendreQuestionQz(g, m, moi, c, nombre);
    else rendreResultatQz(g, m, moi, c, nombre);
    if (m.phase !== "resultat") majZoneQz("qz-plus", "");
    rendreAvisQz(g, m, moi, eq); rendreCampsQz(g, m, eq); rendreInfoQz(g, m, moi, eq); tictacQz();
  }
  const htmlThemeQz = (m, petit) => `<div class="qz-theme${petit ? " petit" : ""}" data-famille="${esc(m.famille)}"><span class="ico" aria-hidden="true">${esc(m.ico)}</span><span class="txt"><small>${QZX.famille(m.famille).ico} ${QZX.famille(m.famille).nom}</small><b id="qz-theme">${esc(m.titre)}</b></span></div>`;
  function rendreNoteQz(g, m, moi, c) {
    const D = salonQz, peut = moi && moi.note == null, mienne = moi && moi.note != null ? moi.note : D.note;
    const h = `${htmlThemeQz(m)}${moi ? `<div class="qz-notes" role="group" aria-label="Ta note sur 10">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => `${n === 1 ? `<p>4 réponses au choix</p>` : n === QZX.CHOIX_MAX + 1 ? `<p>Réponse à écrire</p>` : ""}<button type="button" class="n${n}" data-n="${n}"${peut ? "" : " disabled"}>${n}</button>`).join("")}</div>
      <div class="actions" id="qz-valider-zone">${peut ? `<button type="button" class="btn primary btn-large" id="qz-valider" disabled></button>` : ""}</div>` : ""}`;
    if (majZoneQz("qz-carte", h) && moi) {
      $("qz-carte").querySelectorAll("[data-n]").forEach(b => b.addEventListener("click", () => { D.note = Number(b.dataset.n); effetCh("deplacement"); montrerNoteQz(); if (enEquipes(g)) envoyerQz(String(D.note), false); }));
      if ($("qz-valider")) $("qz-valider").addEventListener("click", () => { if (D.note) envoyerQz(String(D.note), true, $("qz-valider")); });
    }
    if (moi) montrerNoteQz(mienne);
  }
  // ---------- Manche éclair : cinq drapeaux ou cinq capitales, quatre réponses, et le temps qui compte ----------
  // Le temps part quand l'image (ou la question d'un thème) est vraiment affichée, sur ce téléphone : une connexion lente ne coûte pas de point.
  const secondesQz = (ms) => (Math.max(0, ms) / 1000).toFixed(1).replace(".", ",") + " s";
  function rendreEclairQz(g, m, moi, c, eq) {
    const D = salonQz, E = m.eclair, fini = m.phase === "resultat", drapeaux = m.titre === "Drapeaux", image = E.drapeau && (!fini || drapeaux);
    if (m.phase === "depart") {
      majZoneQz("qz-carte", `${htmlThemeQz(m)}<p class="qz-rebours" id="qz-rebours" aria-hidden="true">3</p><p class="qz-consigne">${E.sur} ${drapeaux ? "drapeaux" : "capitales"} à la suite, quatre réponses à chaque fois.<br>1 point par bonne réponse, ${g.solo ? `2 en moins de ${g.reglages.calme ? 5 : 3} secondes` : "2 pour le plus rapide"}.</p>`);
      return;
    }
    const mienne = fini ? c && c.reponse : moi && moi.reponse, choix = moi && moi.choix || [], peut = !fini && moi && !moi.repondu;
    const etat = (x) => fini ? (x === E.reponse ? " bon" : x === mienne ? " rate" : " pale") : mienne ? (x === mienne ? " pris" : " pale") : "";
    const bilan = !fini ? "" : `<div class="qz-eclair-bilan ${c && c.gain ? "bien" : "rate"}" id="qz-verdict" role="status"><b>${c && c.gain ? "+" + c.gain : "0"}</b><span>${!c ? "" : c.juste ? (c.exact ? (g.solo ? "Vite et bien !" : "Le plus rapide !") : "Bonne réponse") : c.reponse ? "Raté" : "Trop tard"}${c && c.juste ? ` <i>${secondesQz(c.ms)}</i>` : ""}<small>${esc(E.pays)}${E.capitale ? `, capitale : ${esc(E.capitale)}` : ""}</small></span></div>`;
    const suite = !fini || !moi ? "" : E.n >= E.sur ? `<div class="actions qz-suite">${moi.suite ? `<p class="small" role="status"><span class="spin" aria-hidden="true"></span> On attend les autres…</p>` : `<button type="button" class="btn primary btn-large" id="qz-suite">${m.manche >= m.nb_manches ? "Voir le résultat" : `Série finie : ${moi.bons} sur ${E.sur}. Suite`}</button>`}</div>`
      : g.solo ? `<div class="actions qz-suite"><button type="button" class="lien-discret" id="qz-suite">Suivant</button></div>` : "";
    const h = `<div class="qz-pas" aria-hidden="true">${Array.from({ length: E.sur }, (_, k) => `<i class="${k < E.n - 1 ? "fait" : k === E.n - 1 ? "ici" : ""}"></i>`).join("")}</div>
      ${image ? `<div class="qz-drapeau"><img id="qz-drapeau" src="drapeaux/${E.drapeau | 0}.webp" width="480" height="360" alt="${fini ? "Drapeau : " + esc(E.pays) : "Un drapeau à reconnaître"}"></div>` : ""}
      <div class="qz-question${drapeaux ? " courte" : ""}" id="qz-question"><p class="q">${typoQz(E.question || "")}</p></div>
      ${choix.length ? `<div class="qz-choix eclair" role="group" aria-label="Quatre réponses">${choix.map((x, k) => `<button type="button" class="btn${etat(x)}" data-k="${k}"${peut ? "" : " disabled"}>${esc(x)}</button>`).join("")}</div>` : moi ? "" : `<p class="qz-consigne">Tu regardes la partie.</p>`}${bilan}${suite}`;
    if (!majZoneQz("qz-carte", h)) return;
    if (peut && D.vu !== m.pas) {
      D.vu = m.pas; D.top = null; const partir = () => { if (D.top === null && D.vu === m.pas) requestAnimationFrame(() => { if (D.top === null) D.top = performance.now(); }); }, i = $("qz-drapeau");
      if (!i || (i.complete && i.naturalWidth)) partir(); else { i.addEventListener("load", partir); i.addEventListener("error", () => { i.replaceWith(Object.assign(document.createElement("p"), { className: "qz-consigne", textContent: "L'image n'arrive pas : tente ta chance." })); partir(); }); }
    }
    $("qz-carte").querySelectorAll("[data-k]").forEach(b => b.addEventListener("click", () => {
      const ms = D.top === null ? 0 : Math.round(performance.now() - D.top); b.classList.add("pris");
      gesteQz("qz_repondre", Object.assign(pasQz(), { p_valeur: choix[Number(b.dataset.k)], p_valider: true, p_ms: ms }), b).then(refusQz).then(r => { if (!r && b.isConnected) b.classList.remove("pris"); });
    }));
    const s = $("qz-suite"); if (s) s.addEventListener("click", () => gesteQz("qz_suite", pasQz(), s).then(refusQz));
  }
  function montrerNoteQz(n) {
    const D = salonQz, note = n || D.note, b = $("qz-valider"), porte = jePorteQz();
    $("qz-carte").querySelectorAll("[data-n]").forEach(x => { const on = Number(x.dataset.n) === note; x.classList.toggle("on", on); x.setAttribute("aria-pressed", on); });
    if (b) { b.disabled = !note || !porte; b.textContent = !note ? "Choisis ta note" : !porte ? `Tu proposes ${note}` : `${enEquipes(etatSalonQz) ? "On se met" : "Je me mets"} ${note} · ${ptsQz(QZX.vaut(note, mancheQz().double))} en jeu`; }
  }
  function rendreQuestionQz(g, m, moi, c, nombre) {
    const D = salonQz, eq = enEquipes(g), porte = jePorteQz();
    let h = htmlThemeQz(m, true);
    if (moi && moi.question && !moi.repondu) {
      h += `<div class="qz-question" id="qz-question"><p class="q">${typoQz(moi.question)}</p><p class="v">${nombre ? (g.solo ? "5 points à moins de 20 %, 10 si c'est exact" : "5 points au plus proche, 10 si c'est exact") : `${ptsQz(QZX.vaut(moi.note, m.double))} en jeu${g.solo ? "" : `, +${QZX.vaut(1, m.double)} pour le plus rapide`}`}</p></div>`;
      if (moi.choix) h += `<div class="qz-choix" id="qz-choix" role="group" aria-label="Quatre réponses">${moi.choix.map((x, k) => `<button type="button" class="btn" data-k="${k}">${esc(x)}</button>`).join("")}</div>`;
      else h += `<form class="cr-form qz-form" id="qz-form-reponse"><input class="champ" id="qz-reponse" maxlength="${QZX.MAX_REPONSE}" ${nombre ? `inputmode="numeric"` : ""} autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="send" placeholder="${nombre ? "Un nombre" + (moi.unite ? ` (${esc(moi.unite)})` : "") : "Ta réponse"}" aria-label="Ta réponse"><button class="btn primary" type="submit">${porte ? "Valider" : "Proposer"}</button></form>`;
    } else if (moi && moi.repondu) h += `<div class="qz-question" id="qz-question"><p class="q">${typoQz(moi.question)}</p></div><div class="qz-donnee" id="qz-donnee"><small>${eq ? "La réponse de l'équipe" : "Ta réponse"}</small><b>${esc(nombre ? nbQz(moi.reponse) : moi.reponse)}</b></div>`;
    else h += `<div class="qz-question" id="qz-question"><p class="q">${moi ? "Tu arrives en cours de manche : tu joues à la prochaine." : "Tu regardes la partie."}</p></div>`;
    const ecrit = $("qz-reponse") && $("qz-reponse").dataset.pas === String(m.pas) ? $("qz-reponse").value : "";
    if (!majZoneQz("qz-carte", h)) return;
    if (moi && moi.question && !moi.repondu && D.vu !== m.pas) { D.vu = m.pas; D.top = null; requestAnimationFrame(() => { if (D.top === null) D.top = performance.now(); }); }
    const f = $("qz-form-reponse"), ch = $("qz-reponse");
    if (ch) { ch.dataset.pas = m.pas; if (ecrit) ch.value = ecrit; ch.addEventListener("focus", () => setTimeout(() => { if (document.activeElement === ch && window.visualViewport && visualViewport.height < 560) $("qz-question").scrollIntoView({ block: "start" }); }, 350)); }
    if (f) { f.querySelector("button").addEventListener("pointerdown", (e) => e.preventDefault());   // toucher « Valider » ne ferme pas le clavier
      f.addEventListener("submit", async (ev) => { ev.preventDefault(); const t = ch.value.replace(/\s+/g, " ").trim(); if (!t) { ch.focus(); return; } const r = await envoyerQz(t, jePorteQz(), f.querySelector("button")); if (r && r.ok) ch.blur(); }); }
    $("qz-carte").querySelectorAll("[data-k]").forEach(b => b.addEventListener("click", () => envoyerQz(moi.choix[Number(b.dataset.k)], jePorteQz(), b)));
  }
  // En équipes : ce que chacun propose. Le porte-parole touche une proposition pour la reprendre.
  function rendreAvisQz(g, m, moi, eq) {
    const l = eq && moi && m.genre !== "eclair" && m.phase !== "resultat" && !(m.phase === "note" ? moi.note != null : moi.repondu) ? moi.props : [], porte = jePorteQz(), nom = (s) => { const x = g.membres.find(y => y.siege === s); return x ? (x.moi ? "Toi" : esc(x.pseudo)) : "?"; };
    if (!majZoneQz("qz-equipe", l.length ? `<div class="qz-avis"><h3>L'avis de l'équipe</h3><ul>${l.map(x => { const texte = `<span>${nom(x.siege)}</span><b>${esc(x.v)}</b>`; return `<li>${porte && x.siege !== moi.porte ? `<button type="button" data-v="${esc(x.v)}">${texte}</button>` : `<span class="p">${texte}</span>`}</li>`; }).join("")}</ul></div>` : "")) return;
    $("qz-equipe").querySelectorAll("[data-v]").forEach(b => b.addEventListener("click", () => { const v = b.dataset.v, m2 = mancheQz(); if (m2.phase === "note") { salonQz.note = Number(v); montrerNoteQz(); } else if (m2.moi.choix) envoyerQz(v, true, b); else if ($("qz-reponse")) { $("qz-reponse").value = v; $("qz-reponse").focus(); } }));
  }
  function rendreResultatQz(g, m, moi, c, nombre) {
    const eq = enEquipes(g), mienne = nombre ? m.reponses[0] : c && m.reponses.find(x => x.id === c.question), autres = nombre ? [] : m.reponses.filter(x => x !== mienne);
    const src = (x) => x.source ? `<p class="s">Source : ${/^https:\/\//.test(x.lien || "") ? `<a href="${esc(x.lien)}" target="_blank" rel="noopener noreferrer">${esc(x.source)}</a>` : esc(x.source)}</p>` : "";
    const bonne = (x) => nombre ? `${nbQz(x.reponse)}${x.unite ? " " + esc(x.unite) : ""}` : esc(x.reponse);
    const bloc = (x) => `<div class="qz-rep"><p class="q">${nombre ? "" : `<i class="n${x.note}">${x.note}</i> `}${typoQz(x.question)}</p><p class="r"><small>Réponse</small><b>${bonne(x)}</b></p>${x.explication ? `<p class="e">${typoQz(x.explication)}</p>` : ""}${src(x)}<button type="button" class="lien-discret qz-probleme" data-q="${x.id || 0}">Un problème avec cette question ?</button></div>`;
    const verdict = !c || (!nombre && !c.note) ? "" : `<div class="qz-verdict ${c.gain ? "bien" : "rate"}" id="qz-verdict"><b>${c.gain ? `+${c.gain}` : "0"}</b><span>${nombre ? (c.exact ? "Exactement ça !" : c.juste ? (g.solo ? "Bien visé !" : "Au plus près !") : c.reponse ? "Trop loin" : "Pas de réponse") : c.juste ? (c.exact ? "Bonne réponse, et le plus rapide !" : "Bonne réponse !") : c.reponse ? "Raté" : "Pas de réponse"}<small>${!nombre && c.exact ? `${QZX.vaut(c.note, m.double)} + ${QZX.vaut(1, m.double)} pour la vitesse. ` : ""}${c.reponse ? `${eq ? "Votre" : "Ta"} réponse : ${esc(nombre ? nbQz(c.reponse) : c.reponse)}` : "Le temps est écoulé"}</small></span></div>`;
    const doute = c && !nombre && c.reponse && !c.juste && c.note > QZX.CHOIX_MAX ? (c.conteste ? `<p class="small qz-doute">Demande envoyée : ${pluriel(c.accords, "accord")} pour l'instant.</p>` : `<button type="button" class="lien-discret" id="qz-contester">${g.solo ? "Ma réponse était bonne" : "Ma réponse était bonne : demander aux autres"}</button>`) : "";
    const lu = moi && moi.suite, dernier = m.manche >= m.nb_manches;
    const suite = moi ? `<div class="actions qz-suite">${lu ? `<p class="small" role="status"><span class="spin" aria-hidden="true"></span> On attend les autres…</p>` : `<button type="button" class="btn primary btn-large" id="qz-suite">${dernier ? "Voir le résultat" : "Suite"}</button>`}</div>` : "";
    const h = `${verdict}${mienne ? `<div class="panel qz-corrige">${bloc(mienne)}${doute}</div>` : ""}${suite}`, plus = autres.length ? `<div class="panel qz-corrige" id="qz-autres"><h2>Les autres questions</h2>${autres.map(bloc).join("")}</div>` : "";
    if (majZoneQz("qz-carte", h)) {
      const b = $("qz-suite"), d = $("qz-contester"); if (b) b.addEventListener("click", () => gesteQz("qz_suite", pasQz(), b).then(refusQz));
      if (d) d.addEventListener("click", () => gesteQz("qz_accorder", Object.assign(pasQz(), { p_camp: c.camp }), d).then(refusQz));
      brancherProblemeQz($("qz-carte"));
    }
    if (majZoneQz("qz-plus", plus)) brancherProblemeQz($("qz-plus"));
  }
  const MOTIFS_QZ = [["fausse", "La réponse est fausse"], ["ambigue", "Plusieurs réponses possibles"], ["ecrite", "Ma réponse était bonne"], ["niveau", "Trop facile ou trop dure pour sa note"]];
  function brancherProblemeQz(z) {
    z.querySelectorAll("[data-q]").forEach(b => b.addEventListener("click", () => {
      const code = salonQz && salonQz.code, q = Number(b.dataset.q) || null;
      vueJoueur("Un problème avec cette question ?", "<p>Ton signalement aide à la corriger.</p>", MOTIFS_QZ.map(([motif, lib]) => [lib, async () => {
        fermerJoueur(); let r = null; try { r = await API.rpc("qz_signaler", { p_code: code, p_joueur: joueurDefi(), p_question: q, p_motif: motif }); } catch (e) {}
        toastNav(r && r.ok ? "Merci, c'est noté." : r && r.raison === "trop" ? "Trop de signalements aujourd'hui." : r ? "Trop tard : la manche est passée." : "Connexion impossible."); if (r && r.ok && b.isConnected) { b.textContent = "Signalé, merci"; b.disabled = true; }
      }]).concat([["Annuler", fermerJoueur]]));
    }));
  }
  function rendreCampsQz(g, m, eq) {
    const fini = m.phase === "resultat"; if (g.solo) { majZoneQz("qz-camps", ""); return; }
    const l = fini ? classesQz(g) : campsQz(g).sort((a, b) => b.points - a.points || a.camp - b.camp);
    const etat = (c) => { const ici = c.membres.some(x => x.en_ligne || x.moi); if (!c.membres.length || !ici) return "absent";
      if (m.genre === "eclair") return m.phase === "depart" ? "se prépare" : fini ? `${c.reponse ? `${esc(c.reponse)} · ${secondesQz(c.ms)}` : "trop tard"}${m.eclair.n >= m.eclair.sur ? ` · ${c.bons} sur ${m.eclair.sur}` : ""}` : c.repondu ? "✓ répondu" : "cherche…";
      if (fini) { const rep = c.reponse ? (m.genre === "nombre" ? nbQz(c.reponse) : `« ${esc(c.reponse)} »`) : c.note || m.genre === "nombre" ? "pas de réponse" : "n'a pas joué"; return `${c.note ? `${c.note}/10 · ` : ""}${rep}${m.genre === "theme" && c.ms != null ? ` · ${c.exact ? "⚡ " : ""}${secondesQz(c.ms)}` : ""}`; }
      if (m.phase === "note") return c.choisi ? "✓ a choisi" : "réfléchit…"; const n = c.note ? `<i class="n${c.note}" aria-label="note ${c.note}">${c.note}</i> ` : ""; return m.genre === "theme" && !c.note ? "attend" : c.repondu ? n + "✓ répondu" : n + "cherche…"; };
    const accord = (c) => fini && c.conteste && !c.juste && !c.moi && m.je_joue ? (c.j_accorde ? `<small class="oui">Accord donné</small>` : `<button type="button" class="btn" data-accord="${c.camp}">Accepter sa réponse</button>`) : "";
    if (!majZoneQz("qz-camps", `<ul class="cr-joueurs qz-camps${fini ? " fini" : ""}" aria-label="${eq ? "Les équipes" : "Les joueurs"}">${l.map(c => `<li class="${fini ? (c.juste ? "trouve" : "") : (m.phase === "note" ? c.choisi : c.repondu) ? "trouve" : ""}${c.moi ? " moi" : ""}" data-pseudo="${esc(c.nom)}"><span class="av">${c.img(32)}</span><span class="qui"><b>${nomCampQz(g, c)}</b><small>${etat(c)}</small>${accord(c)}</span><span class="pts">${fini && c.gain ? `<em>+${c.gain}</em>` : ""}${c.points | 0}</span></li>`).join("")}</ul>`)) return;
    $("qz-camps").querySelectorAll("[data-accord]").forEach(b => b.addEventListener("click", () => gesteQz("qz_accorder", Object.assign(pasQz(), { p_camp: Number(b.dataset.accord) }), b).then(refusQz)));
  }
  function rendreInfoQz(g, m, moi, eq) {
    let t = ""; if (!m.je_joue) t = "Tu as quitté cette partie : tu regardes la suite.";
    else if (!g.solo && moi && ((m.phase === "note" && moi.note != null) || (m.phase === "question" && moi.repondu && m.genre !== "eclair"))) t = "C'est noté. On attend les autres.";
    else if (eq && moi && m.phase === "question" && moi.note && !jePorteQz() && moi.prop) t = "Proposition envoyée à ton équipe.";
    majZoneQz("qz-info", t);
  }
  // Signaler ou bloquer : les joueurs du salon.
  function choisirJoueurQz() {
    const g = etatSalonQz; if (!g || !g.membre) return;
    const l = g.membres.filter(m => !m.moi).map(m => ({ pseudo: m.pseudo, cible: { salon: g.code, pseudo: m.pseudo, jeu: "quiz" } }));
    if (l.length === 1) return ouvrirJoueur(l[0].cible, l[0].pseudo);
    vueJoueur(l.length ? "Quel joueur ?" : "Signaler ou bloquer", l.length ? "" : "<p>Il n'y a pas d'autre joueur dans ce salon.</p>", l.map(x => [esc(x.pseudo), () => ouvrirJoueur(x.cible, x.pseudo)]).concat([["Annuler", fermerJoueur]]));
  }
