// Puissance 4 : ce que le joueur voit et touche. Chargé à la demande par index.html (« Jeux chargés à la demande »), dont il partage les noms.
"use strict";

  const lienDuelP4 = (code) => location.origin + location.pathname + "?puissance=" + code;
  const TEMPS_P4 = [[0, "Sans chrono"], [60, "1 min"], [180, "3 min"], [300, "5 min"], [600, "10 min"]];
  function arreterP4() { clearTimeout(sondeP4); sondeP4 = null; clearInterval(ticP4); ticP4 = null; duelP4 = null; etatDuelP4 = null; vueP4 = null; partieP4 = null; }

  // depuisAmis : même règle que pour les petits chevaux (onglet allumé).
  function ouvrirPuissance(depuisAmis) {
    if (typeof depuisAmis === "boolean") p4DepuisAmis = depuisAmis;
    quitterJeuPrincipal(); arreterP4();
    if (!p4OuvertTrace) { p4OuvertTrace = true; journalP4("ouverture", {}); }
    afficherEcran("puissance"); rendreP4Accueil();
    if (amis.profil) { pouls(); planifierPouls(); }
  }
  const bilanP4 = (b) => b.parties ? `${pluriel(b.victoires, "victoire")} sur ${b.parties}${b.nuls ? ` · ${b.nuls} nulle${b.nuls > 1 ? "s" : ""}` : ""}` : "pas encore joué";

  function rendreP4Accueil() {
    const ec = P4.memoire(profilDefi()), el = $("ecran-puissance"), desc = { facile: "Il se défend, mais fait des étourderies.", intermediaire: "Il pare tes menaces, et attaque.", expert: "Il calcule loin. Bon courage." };
    barreBac(false);
    el.innerHTML = `${mentionVisiteur(true)}
      <span class="mode-badge puissance">Puissance 4</span><h2 class="titre-ecran" style="margin-top:4px">Aligne quatre jetons</h2>
      <p class="sous-ecran">En ligne, en colonne ou en diagonale. Touche une colonne : ton jeton tombe tout en bas.</p>${boutonRegles("puissance")}
      <div class="panel"><h2>Seul, contre le robot</h2>
        ${ec.solo ? `<div class="actions-fin" style="margin:6px 0 14px"><button class="btn primary btn-large" id="p4-reprendre">Reprendre ma partie · ${nomNiveauP4(ec.solo.niveau)}</button></div>` : ""}
        <div class="p4-niveaux">${P4.NIVEAUX.map((n, i) => `<button type="button" data-niveau="${n.id}"><span class="barres" aria-hidden="true">${[0, 1, 2].map(k => `<i class="${k <= i ? "on" : ""}"></i>`).join("")}</span><span class="txt"><b>${n.nom}</b><small>${desc[n.id]}</small></span><small class="bilan">${bilanP4(ec.bilans[n.id])}</small></button>`).join("")}</div></div>
      <div class="panel"><h2>Avec un ami</h2>
        <p class="small" style="margin:0">Un contre un, chacun sur son téléphone. Sans chrono, vous jouez quand vous voulez ; sinon, choisis de 1 à 10 minutes par joueur.</p>
        <div class="actions-fin"><div class="rang"><button class="btn btn-jaune" id="p4-creer">Créer un duel</button><button class="btn" id="p4-rejoindre">J'ai un code</button></div></div></div>
      <div id="p4-form"></div>
      ${amisActif() ? `<div class="panel" id="p4-amis" data-jeu="puissance" data-salon="">${htmlAmisEnLigne("")}</div>` : ""}
      ${ec.salons.length ? `<div class="panel"><h2>Mes duels</h2>${ec.salons.slice(0, 6).map(x => `<div class="amis-ligne"><div class="qui"><strong>${esc(x.titre)}</strong><span class="small">${esc(x.code)}</span></div><button class="btn" data-duel="${esc(x.code)}">Ouvrir</button></div>`).join("")}</div>` : ""}`;
    const rep = $("p4-reprendre"); if (rep) rep.addEventListener("click", () => lancerSoloP4(null));
    el.querySelectorAll("[data-niveau]").forEach(b => b.addEventListener("click", () => lancerSoloP4(b.dataset.niveau)));
    $("p4-creer").addEventListener("click", () => amis.profil ? choisirTempsP4(d => defierAmis([], "puissance", null, d)) : formulaireP4("creer"));
    $("p4-rejoindre").addEventListener("click", () => formulaireP4("rejoindre"));
    el.querySelectorAll("[data-duel]").forEach(b => b.addEventListener("click", () => ouvrirDuelP4(b.dataset.duel)));
    const za = $("p4-amis"); if (za) brancherAmisEnLigne(za);
    brancherNav(el);
  }

  // Le temps d'un duel, choisi d'un geste avant de le créer. « suite » reçoit les secondes par joueur (0 : sans chrono).
  function choisirTempsP4(suite) {
    vueJoueur("Combien de temps ?", `<p>Au chrono, chaque joueur a ce temps pour toute la partie : à zéro, il perd. Il ne démarre qu'après le premier coup de chacun.</p>`,
      TEMPS_P4.map(([d, lib], i) => [d ? `⏱ ${lib} par joueur` : "Sans chrono · chacun joue quand il veut", async () => { $("joueur-corps").querySelectorAll("button").forEach(b => { b.disabled = true; }); await suite(d); fermerJoueur(); }, i ? "" : "primary"])
        .concat([["Annuler", () => { fermerJoueur(); if (amis.choix !== null) { amis.choix = null; majVuesAmis(); } }]]));
  }

  const champPseudoP4 = () => `<label class="small" for="p4-champ-pseudo">Ton pseudo (visible par ton adversaire)</label>
    <input class="champ" id="p4-champ-pseudo" maxlength="16" autocomplete="nickname" value="${esc((amis.profil && amis.profil.pseudo) || store.get("quotidien_pseudo") || "")}" placeholder="Ex. Mat" required>`;
  function formulaireP4(type) {
    const zone = $("p4-form"), creer = type === "creer"; let duree = 0;
    zone.innerHTML = `<div class="panel"><h2>${creer ? "Créer un duel" : "Rejoindre un duel"}</h2><form id="p4-form-duel">
        ${creer ? `<p class="small" style="margin:0">Temps par joueur</p><div class="bac-themes" id="p4-temps">${TEMPS_P4.map(([d, lib]) => `<button type="button" data-v="${d}" class="${d ? "" : "on"}" aria-pressed="${!d}">${lib}</button>`).join("")}</div>`
          : `<label class="small" for="p4-champ-code">Code du duel (6 caractères)</label><input class="champ" id="p4-champ-code" maxlength="6" autocapitalize="characters" autocomplete="off" placeholder="Ex. 4C59K7" style="margin-bottom:10px;text-transform:uppercase" required>`}
        ${champPseudoP4()}
        <div class="actions" style="margin-top:10px"><button class="btn primary btn-large" type="submit">${creer ? "Créer le duel" : "Rejoindre"}</button></div><p class="small" id="p4-err" role="alert" style="color:#c0392b"></p></form></div>`;
    zone.scrollIntoView({ behavior: "smooth", block: "center" });
    zone.querySelectorAll("#p4-temps button").forEach(b => b.addEventListener("click", () => { duree = Number(b.dataset.v); zone.querySelectorAll("#p4-temps button").forEach(x => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", String(x === b)); }); }));
    $("p4-form-duel").addEventListener("submit", async (ev) => {
      ev.preventDefault(); const pseudo = pseudoPropre($("p4-champ-pseudo").value); if (!pseudo) { $("p4-err").textContent = "Choisis un pseudo."; return; }
      store.set("quotidien_pseudo", pseudo); const bt = ev.target.querySelector("[type=submit]"), lib = bt.textContent; bt.disabled = true; bt.textContent = "Un instant…";
      try {
        const code = creer ? "" : $("p4-champ-code").value.toUpperCase().replace(/[^A-Z0-9]/g, "");
        const r = creer ? await API.rpc("p4_creer", { p_joueur: joueurDefi(), p_pseudo: pseudo, p_duree: duree }) : await API.rpc("p4_rejoindre", { p_code: code, p_joueur: joueurDefi(), p_pseudo: pseudo });
        if (!r || !r.ok) throw new Error(RAISONS_P4[r && r.raison] || (creer ? "Création impossible." : "Impossible de rejoindre ce duel."));
        if (creer) journalP4("salon_cree", { temps: duree }); else if (!r.deja) journalP4("salon_rejoint", {});
        assurerProfilAmis(pseudo); ouvrirDuelP4(creer ? r.code : code, creer);
      } catch (e) { $("p4-err").textContent = e.message && !/fetch|abort|network/i.test(e.message) ? e.message : "Connexion impossible. Vérifie ta connexion puis réessaie."; bt.disabled = false; bt.textContent = lib; }
    });
  }

  // ---------- Duel : salle d'attente et mises à jour ----------
  // Invitation acceptée, en bandeau ou dans une conversation : on entre avec le pseudo du profil, sans formulaire.
  async function rejoindreDuelP4(code, conv) {
    const pseudo = (amis.profil && amis.profil.pseudo) || pseudoPropre(store.get("quotidien_pseudo"));
    if (pseudo) { try { const r = await API.rpc("p4_rejoindre", { p_code: code, p_joueur: joueurDefi(), p_pseudo: pseudo }); if (r && r.ok && !r.deja) journalP4("salon_rejoint", { par: "invitation" }); } catch (e) {} }
    return ouvrirDuelP4(code, false, conv);
  }
  async function ouvrirDuelP4(code, vientDeCreer, conv) {
    p4DepuisAmis = true; quitterJeuPrincipal(); arreterP4();
    const D = duelP4 = { code: String(code).toUpperCase(), vientDeCreer: !!vientDeCreer, conv: conv || null };
    afficherEcran("puissance"); barreBac(false);
    $("ecran-puissance").innerHTML = `<span class="mode-badge puissance">Puissance 4</span><div class="panel"><span class="spin" aria-hidden="true"></span> Chargement du duel…</div>`;
    if (amis.profil) { pouls(); planifierPouls(); }
    await rafraichirDuelP4(); if (duelP4 === D) planifierSondeP4();
  }
  function planifierSondeP4() {
    clearTimeout(sondeP4); if (!duelP4) return; const D = duelP4;
    sondeP4 = setTimeout(async () => { if (ecranCourant === "puissance" && !document.hidden) await rafraichirDuelP4(); if (duelP4 === D) planifierSondeP4(); }, rythmeSonde(duelP4EnCours()));
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden && duelP4 && ecranCourant === "puissance") rafraichirDuelP4(); });
  async function rafraichirDuelP4() {
    const D = duelP4; if (!D || D.charge) return; D.charge = true; let g;
    try { g = await API.rpc("p4_etat", { p_code: D.code, p_joueur: joueurDefi() }); }
    catch (e) {
      if (duelP4 !== D) return;
      if (!etatDuelP4) { $("ecran-puissance").innerHTML = `<div class="panel"><h2>Connexion impossible</h2><p>Vérifie ta connexion, puis réessaie.</p><div class="actions-fin"><button class="btn primary btn-large" id="p4-reessayer">Réessayer</button></div></div>`; $("p4-reessayer").addEventListener("click", () => ouvrirDuelP4(D.code, D.vientDeCreer, D.conv)); }
      return;
    } finally { D.charge = false; }
    if (duelP4 === D && ecranCourant === "puissance") recevoirDuelP4(g);
  }
  // sur : réponse à un coup ou à une revanche ; elle fait foi, même si le téléphone affichait autre chose.
  function recevoirDuelP4(g, sur) {
    const el = $("ecran-puissance"); lienVivant(duelP4);
    if (!g || !g.existe) {
      P4.oublierSalon(profilDefi(), duelP4.code); arreterP4(); barreBac(false);
      el.innerHTML = `<div class="panel"><h2>Duel introuvable</h2><p>Ce lien ou ce code ne correspond à aucun duel. Vérifie qu'il a été copié en entier.</p><div class="actions-fin"><button class="btn primary btn-large" id="p4-retour">Retour au puissance 4</button></div></div>`;
      $("p4-retour").addEventListener("click", () => ouvrirPuissance()); return;
    }
    const p = g.partie;
    if (!p) {   // salle d'attente, ou duel dont on n'est pas joueur
      etatDuelP4 = g; if (g.membre) { P4.memoriserSalon(profilDefi(), { code: g.code, titre: "Duel en attente" }); publierAvatarSiBesoin(g); }
      const a = document.activeElement, saisie = a && a.tagName === "INPUT" && el.contains(a), sig = JSON.stringify([g.membres, g.membre, g.ouvert]);
      if (sig !== vueP4 && !saisie) { vueP4 = sig; rendreAttenteP4(g); }
      return;
    }
    const P = partieP4, meme = P && P.mode === "duel" && P.numero === p.numero;
    // Réponse partie avant mon dernier coup, ou coup encore en route : on garde ce qui est à l'écran.
    if (!sur && P && P.mode === "duel" && (P.envoi || p.numero < P.numero || (meme && p.coups.length < P.coups.length))) return;
    etatDuelP4 = g; vueP4 = null; publierAvatarSiBesoin(g);
    const moi = g.membres.find(m => m.moi), autre = g.membres.find(m => !m.moi) || { pseudo: "Ton ami" };
    const suivi = { numero: p.numero, moi: p.mon_camp, coups: p.coups, gagnant: p.gagnant, fin: p.fin, duree: g.duree, restes: p.restes, tourne: p.tourne, recu: performance.now(), ouvert: g.ouvert };
    if (!meme) {
      P4.memoriserSalon(profilDefi(), { code: g.code, titre: "Contre " + autre.pseudo });
      partieP4 = Object.assign({ mode: "duel", affiche: "", envoi: false, direct: p.gagnant == null, siege: moi.hote ? 0 : 1 }, suivi);
      if (p.gagnant == null) suivreXp("puissance", g.code + "-" + p.numero); monterPlateauP4(); if (P && P.mode === "duel") { effetCh("tour"); }
      return;
    }
    const neuf = p.coups.length > P.affiche.length; Object.assign(P, suivi); poserJetonsP4(true);
    if (neuf && p.gagnant == null) effetCh("jeton", P4.lire(P.coups).camp === P.moi ? 25 : 0);
    rendreP4();
  }

  function rendreAttenteP4(g) {
    const el = $("ecran-puissance"), hote = g.membres.find(m => m.hote) || g.membres[0], on = (id, f) => { const b = $(id); if (b) b.addEventListener("click", f); };
    const retour = `<div class="actions" style="margin-top:16px"><button class="lien-discret" id="p4-retour">${duelP4.conv ? "Retour à la conversation" : "Retour au puissance 4"}</button></div>`;
    if (!g.membre) {
      const plein = g.membres.length >= 2;
      el.innerHTML = `${mentionVisiteur()}<span class="mode-badge puissance">Puissance 4</span><h2 class="titre-ecran" style="margin-top:4px">${esc(hote.pseudo)} te défie</h2>
        <p class="sous-ecran">Le premier qui aligne quatre jetons gagne · ${libTempsP4(g.duree)}.</p><div class="panel">${htmlJoueurs(g.membres)}</div>
        ${!g.ouvert || plein ? `<div class="panel"><p style="margin:0">${RAISONS_P4[g.ouvert ? "complet" : "ferme"]}</p></div>` : `<div class="panel"><h2>Relever le défi</h2><form id="p4-form-rejoindre">${champPseudoP4()}
          <div class="actions" style="margin-top:10px"><button class="btn primary btn-large" type="submit">Jouer</button></div><p class="small" id="p4-err" role="alert" style="color:#c0392b"></p></form></div>`}${retour}`;
      const f = $("p4-form-rejoindre"); if (f) f.addEventListener("submit", async (ev) => {
        ev.preventDefault(); const pseudo = pseudoPropre($("p4-champ-pseudo").value); if (!pseudo) return; store.set("quotidien_pseudo", pseudo); const bt = f.querySelector("button"); bt.disabled = true;
        try { const r = await API.rpc("p4_rejoindre", { p_code: g.code, p_joueur: joueurDefi(), p_pseudo: pseudo }); if (!r || !r.ok) { $("p4-err").textContent = RAISONS_P4[r && r.raison] || "Impossible de rejoindre."; bt.disabled = false; return; }
          journalP4("salon_rejoint", {}); assurerProfilAmis(pseudo); vueP4 = null; if (document.activeElement) document.activeElement.blur(); rafraichirDuelP4();
        } catch (e) { $("p4-err").textContent = "Connexion impossible."; bt.disabled = false; }
      });
      on("p4-retour", quitterDuelP4); return;
    }
    el.innerHTML = `${mentionVisiteur()}<span class="mode-badge puissance">Puissance 4</span><h2 class="titre-ecran" style="margin-top:4px">${g.ouvert ? "En attente de ton adversaire" : "Ce duel est fermé"}</h2>
      <p class="sous-ecran">Code <strong id="p4-code">${esc(g.code)}</strong> · ${libTempsP4(g.duree)}</p>
      ${g.ouvert ? `${htmlAPrevenir(g.code)}<div class="panel"><p style="margin:0"><span class="spin" aria-hidden="true" style="border-top-color:var(--c1e)"></span> ${duelP4.conv ? "Le duel est dans la conversation : le premier qui le rejoint joue contre toi." : "La partie commence dès qu'un ami rejoint."}</p>
        <p class="small" style="margin:6px 0 0">Tu peux quitter cet écran : ${g.duree ? "le chrono ne démarre qu'après le premier coup de chacun." : "la partie t'attend."}</p>${g.duree ? "" : htmlNotifAttente()}
        <details ${duelP4.conv ? "" : "open"} style="margin-top:10px"><summary class="small pli">Inviter par un lien</summary>
          <div class="linkbox" style="margin-top:8px"><input readonly value="${lienDuelP4(g.code)}" aria-label="Lien du duel"><button class="btn" data-copie>Copier</button></div>
          <div class="actions" style="margin-top:8px"><button class="btn btn-large" id="p4-partager">Partager l'invitation</button></div><p class="small lien-partage hidden" id="p4-copie-ok">Invitation copiée : colle-la dans une conversation.</p></details></div>
      ${amisActif() && !duelP4.conv ? `<div class="panel" id="p4-amis" data-jeu="puissance" data-salon="${esc(g.code)}">${htmlAmisEnLigne(g.code)}</div>` : ""}` : ""}${retour}`;
    const partager = () => inviterParMessage("puissance", (g.membres.find(m => m.moi) || hote).pseudo, g.code, lienDuelP4(g.code), "p4-copie-ok", rythmeInvit(g.duree));
    on("p4-partager", partager); brancherAPrevenir(partager); on("p4-retour", quitterDuelP4);
    const za = $("p4-amis"); if (za) brancherAmisEnLigne(za);
    brancherCopie(el);
  }

  // ---------- Seul, contre le robot ----------
  // niveau null : reprendre la partie gardée sur l'appareil. On commence une partie sur deux.
  function lancerSoloP4(niveau) {
    arreterP4(); debloquerSonCh();
    const ec = P4.memoire(profilDefi()), solo = niveau ? { coups: "", niveau, moi: quiCommence("puissance", 2) } : ec.solo; if (!solo) return rendreP4Accueil();
    if (niveau) journalP4("solo_debut", { niveau });
    partieP4 = { mode: "solo", coups: solo.coups, niveau: solo.niveau, moi: solo.moi, affiche: "", reflechit: false, siege: 0, direct: true, gagnant: null, fin: null };
    P4.garderSolo(profilDefi(), { coups: solo.coups, niveau: solo.niveau, moi: solo.moi });
    monterPlateauP4(); tourRobotP4();
  }
  // Le robot réfléchit dans une tâche de fond (Worker) pour ne pas figer l'écran ; sans Worker, il réfléchit ici.
  function demanderRobotP4(coups, niveau) {
    return new Promise((ok) => {
      const ici = () => setTimeout(() => ok(P4.choisir(coups, niveau)), 30);
      try {
        if (!robotP4) { const w = new Worker("puissance4.js"); robotP4 = { w, n: 0, attente: {} };
          w.onmessage = (ev) => { const f = robotP4.attente[ev.data.id]; delete robotP4.attente[ev.data.id]; if (f) f.ok(ev.data.c); };
          w.onerror = () => { const l = Object.values(robotP4.attente); robotP4.attente = {}; robotP4.casse = true; l.forEach(f => f.ici()); }; }
        if (robotP4.casse) return ici();
        const id = ++robotP4.n; robotP4.attente[id] = { ok, ici }; robotP4.w.postMessage({ id, coups, niveau });
      } catch (e) { robotP4 = { casse: true }; ici(); }
    });
  }
  async function tourRobotP4() {
    const P = partieP4, e = P4.lire(P.coups); if (P.mode !== "solo" || e.gagnant !== null || e.camp === P.moi) return;
    P.reflechit = true; rendreP4(); const coups = P.coups, t0 = Date.now(), c = await demanderRobotP4(coups, P.niveau);
    await pauseCh(Math.max(0, 750 - (Date.now() - t0)));   // un coup trop rapide serait difficile à suivre
    if (partieP4 !== P || P.coups !== coups || c == null) return;
    P.reflechit = false; jouerSoloP4(c);
  }
  function jouerSoloP4(c) {
    const P = partieP4; P.coups += c; const e = P4.lire(P.coups); poserJetonsP4(true);
    if (e.gagnant === null) { P4.garderSolo(profilDefi(), { coups: P.coups, niveau: P.niveau, moi: P.moi }); effetCh("jeton"); }
    else { P.gagnant = e.gagnant === "nul" ? 2 : e.gagnant; const r = P.gagnant === 2 ? "nul" : P.gagnant === P.moi ? "gagne" : "perdu"; P4.enregistrerPartie(profilDefi(), P.niveau, r); journalP4("solo_fin", { niveau: P.niveau, gagne: r === "gagne", nul: r === "nul", coups: e.n }); }
    rendreP4(); if (e.gagnant === null) tourRobotP4();
  }

  // ---------- Plateau ----------
  // Couleur d'un camp : 0 jaune, 1 rouge. Seul, je suis toujours jaune ; en duel, celui qui a créé le duel, partie après partie.
  const couleurP4 = (camp) => camp === partieP4.moi ? partieP4.siege : 1 - partieP4.siege;
  const autreP4 = () => partieP4.mode === "solo" ? { pseudo: "Le robot", robot: true, en_ligne: true } : etatDuelP4.membres.find(m => !m.moi) || { pseudo: "Ton ami" };
  function monterPlateauP4() {
    const P = partieP4, el = $("ecran-puissance"); barreBac(true); P.affiche = ""; P.clos = false;
    el.innerHTML = `<div class="ch-entete"><span class="mode-badge puissance">${P.mode === "solo" ? `Robot · ${nomNiveauP4(P.niveau)}` : `Duel · partie ${P.numero}`}</span><span class="ch-entete-actions"><button class="btn-rouge" id="p4-quitter">Quitter</button></span></div>
      <div class="ch-joueurs" id="p4-joueurs"></div>
      <div class="p4-plateau" id="p4-plateau"><div class="p4-grille"><div id="p4-jetons"></div><div class="p4-facade"></div><div class="p4-cols">${Array.from({ length: P4.COLS }, (_, c) => `<button type="button" data-col="${c}"></button>`).join("")}</div></div></div>
      <p class="p4-msg" id="p4-msg" role="status" aria-live="polite"></p><div id="p4-fin"></div>`;
    $("p4-quitter").addEventListener("click", () => demanderQuitter(partieAQuitter() ? null : partieP4.mode === "duel" ? quitterDuelP4 : () => ouvrirPuissance()));
    el.querySelectorAll("[data-col]").forEach(b => b.addEventListener("click", () => toucherColonneP4(Number(b.dataset.col))));
    clearInterval(ticP4); ticP4 = P.duree || P.mode === "duel" ? setInterval(() => { horlogesP4(); if (duelP4 && partieP4) veillerLien(duelP4, partieP4.gagnant == null && ecranCourant === "puissance", "p4-msg"); }, 200) : null;
    poserJetonsP4(false); rendreP4(); window.scrollTo(0, 0);
  }
  // Ajoute les jetons qui manquent à l'écran ; si la partie affichée n'est pas le début de la vraie, on repart de zéro.
  function poserJetonsP4(anime) {
    const P = partieP4, z = $("p4-jetons"), e = P4.lire(P.coups); if (!z || !e) return;
    if (!P.coups.startsWith(P.affiche)) { P.affiche = ""; z.innerHTML = ""; }
    const h = Array(P4.COLS).fill(0); for (const c of P.affiche) h[c]++;
    for (let i = P.affiche.length; i < P.coups.length; i++) { const c = Number(P.coups[i]), l = h[c]++, j = document.createElement("i"), chute = P4.LIGNES - l;
      j.className = "p4-jeton c" + couleurP4(i % 2) + (anime ? " tombe" : ""); j.dataset.x = c * P4.LIGNES + l;
      j.style.cssText = `left:${c * 100 / P4.COLS}%;bottom:${l * 100 / P4.LIGNES}%;--chute:${chute};animation-duration:${180 + chute * 45}ms`; z.appendChild(j); }
    P.affiche = P.coups; z.querySelectorAll(".dernier").forEach(j => j.classList.remove("dernier"));
    if (e.derniere != null) z.querySelector(`[data-x="${e.derniere}"]`).classList.add("dernier");
    z.classList.toggle("finie", e.ligne.length > 0); e.ligne.forEach(x => z.querySelector(`[data-x="${x}"]`).classList.add("gagne"));
  }
  // [moi, l'autre] : qui a déjà joué ? Le chrono part quand les deux l'ont fait.
  const dejaJoueP4 = () => [partieP4.moi, 1 - partieP4.moi].map(c => partieP4.coups.length > c);
  function texteQuitterP4() { return texteQuitterDuel(partieP4.duree, dejaJoueP4(), autreP4().pseudo); }
  function horlogesP4() {
    const P = partieP4; if (!P || !P.restes) return;
    [0, 1].forEach(c => { const z = $("p4-h" + c); if (!z) return; const r = resteP4(c), txt = tempsP4(r); if (z.textContent !== txt) z.textContent = txt; z.classList.toggle("urgent", r < 20000); });
    // À zéro, c'est le serveur qui tranche : on lui demande tout de suite.
    if (P.gagnant == null && P.tourne && !P.envoi && !resteP4(P4.lire(P.coups).camp) && Date.now() - (P.verifie || 0) > 800) { P.verifie = Date.now(); rafraichirDuelP4(); }
  }
  function rendreP4() {
    const P = partieP4, e = P4.lire(P.coups), a = autreP4(), solo = P.mode === "solo", moi = solo ? { pseudo: "Toi", moi: true } : etatDuelP4.membres.find(m => m.moi), aMoi = monTourP4(), fini = P.gagnant != null;
    const carte = (x, camp) => `<div class="ch-joueur ${couleurP4(camp) ? "p0" : "p2"}${!fini && e.gagnant === null && e.camp === camp ? " actif" : ""}${x.en_ligne || x.moi ? "" : " absent"}"><span class="ch-perso">${x.robot ? `<span class="ch-robot" aria-hidden="true">🤖</span>` : htmlAvatarJoueur(x, 30, camp)}</span>
      <span class="txt"><b>${esc(x.pseudo)}</b><small>${P.duree ? `<span class="p4-horloge" id="p4-h${camp}" aria-label="Temps restant"></span>` : solo && x.robot ? nomNiveauP4(P.niveau) : couleurP4(camp) ? "rouge" : "jaune"}${solo || x.moi || x.en_ligne ? "" : " · absent"}</small></span>${solo ? "" : htmlScore(x)}</div>`;
    const html = carte(moi, P.moi) + carte(a, 1 - P.moi), zj = $("p4-joueurs"); if (zj.dataset.sig !== html) { zj.dataset.sig = html; zj.innerHTML = html; }
    horlogesP4();
    $("p4-plateau").classList.toggle("a-toi", aMoi);
    document.querySelectorAll("#p4-plateau [data-col]").forEach((b, c) => { const l = P4.LIGNES - e.hauteurs[c]; b.disabled = !aMoi || !l; b.setAttribute("aria-label", `Colonne ${c + 1}, ${l ? `${l} case${l > 1 ? "s" : ""} libre${l > 1 ? "s" : ""}` : "pleine"}`); });
    const vu = e.n && e.camp === P.moi ? `${solo ? "Le robot" : a.pseudo} a joué en colonne ${Number(P.coups[e.n - 1]) + 1}. ` : "", depart = P.duree && !P.tourne ? " Le chrono part après le premier coup de chacun." : "";
    const msg = fini ? "" : !solo && !P.ouvert ? "Ce duel est fermé." : aMoi ? `${vu}${e.n ? "À toi !" : "Tu commences : touche une colonne."}${depart}` : P.envoi ? "Coup envoyé…" : solo ? "Le robot réfléchit…"
      : a.en_ligne ? `À ${a.pseudo} de jouer…${depart}` : P.duree ? P.tourne ? `${a.pseudo} est absent : son chrono tourne.` : texteAbsentDuel(a.pseudo, dejaJoueP4()) : `À ${a.pseudo} de jouer. Tu peux quitter : la partie t'attend.`;
    const zm = $("p4-msg"); if (zm.textContent !== msg) zm.textContent = msg; zm.classList.toggle("hidden", !msg);
    if (fini) finP4();
  }
  async function toucherColonneP4(c) {
    const P = partieP4; if (!P || !monTourP4() || !P4.jouable(P.coups, c)) return; debloquerSonCh();
    if (P.mode === "solo") return jouerSoloP4(c);
    // Le jeton tombe tout de suite ; mon chrono s'arrête à l'écran, le serveur donne ensuite le temps exact.
    const n = P.coups.length, avant = P.coups, chrono = { restes: P.restes, recu: P.recu, tourne: P.tourne }; if (P.restes) { P.restes = [0, 1].map(resteP4); P.recu = performance.now(); P.tourne = false; }
    P.envoi = true; P.coups += c; poserJetonsP4(true); effetCh("jeton"); rendreP4();
    let r = null; for (let essai = 0; essai < 3 && !r && partieP4 === P; essai++) { if (essai) await pauseCh(700 * essai); try { r = await API.rpc("p4_jouer", { p_code: duelP4.code, p_joueur: joueurDefi(), p_partie: P.numero, p_n: n, p_colonne: c }); } catch (e) {} }
    if (partieP4 !== P) return; P.envoi = false;
    // « retard » après un nouvel essai : le premier envoi était bien arrivé.
    if (r && r.salon) { if (!r.ok && r.raison !== "retard" && r.raison !== "pas_de_partie") toastNav("Coup refusé."); return recevoirDuelP4(r.salon, true); }
    // Rien n'est parti : mon temps continue de descendre depuis la dernière réponse du serveur.
    Object.assign(P, chrono); P.coups = avant; poserJetonsP4(false); rendreP4(); toastNav("Connexion impossible : ton coup n'est pas parti."); rafraichirDuelP4();
  }
  async function appelDuelP4(nom, b) {
    const P = partieP4; b.disabled = true;
    try { const r = await API.rpc(nom, { p_code: duelP4.code, p_joueur: joueurDefi(), p_partie: P.numero }); if (partieP4 !== P) return; if (r && r.salon) recevoirDuelP4(r.salon, true); if (!r || !r.ok) toastNav(RAISONS_P4[r && r.raison] || "Action impossible."); }
    catch (e) { toastNav("Connexion impossible."); }
    b.disabled = false;
  }
  function abandonnerP4() { confirmerDlg("Abandonner la partie ?", `${autreP4().pseudo} la gagne.`, () => { const b = $("p4-quitter"); if (b && duelP4EnCours()) appelDuelP4("p4_abandonner", b); }); }

  // Fin de partie : le plateau reste affiché, avec la ligne gagnante ; le résultat vient dessous.
  function finP4() {
    const P = partieP4, z = $("p4-fin"), solo = P.mode === "solo", a = autreP4(), gagne = P.gagnant === P.moi, nul = P.gagnant === 2, nom = solo ? "Le robot" : a.pseudo;
    const comment = P.fin === "temps" ? " au temps" : P.fin === "abandon" ? " par abandon" : "", titre = nul ? "Match nul" : gagne ? `🏆 Tu gagnes${comment} !` : `${esc(nom)} gagne${comment}`;
    const i = P4.NIVEAUX.findIndex(n => n.id === P.niveau), suivant = solo ? P4.NIVEAUX[i + 1] : null;
    let sous = "";
    if (solo) sous = `Niveau ${nomNiveauP4(P.niveau).toLowerCase()} : ${bilanP4(P4.memoire(profilDefi()).bilans[P.niveau])}`;
    else { const m = etatDuelP4.membres.find(x => x.moi), nulles = m.parties - m.victoires - (a.victoires | 0); sous = finDuel(m, a, nulles); }
    const quitte = P.fin === "abandon" && !gagne, xp = solo ? xpSeul("puissance", P, gagne, quitte) : xpAmi("puissance", etatDuelP4.code + "-" + P.numero, gagne, quitte);
    const html = `<div class="panel p4-resultat"><h2 id="p4-titre-fin" tabindex="-1">${titre}</h2><div class="sous-fin">${sous}</div>${xp}
      <div class="actions-fin">${solo ? `${boutonsNiveauFin(gagne, `<button class="btn btn-large" data-niveau="${P.niveau}">Rejouer</button>`, suivant ? `<button class="btn btn-large" data-niveau="${suivant.id}">${gagne ? "Passer au" : "Essayer le"} niveau ${suivant.nom.toLowerCase()}</button>` : "")}${rangFin("p4-accueil", visiteurDefi ? "Changer de niveau ou défier un ami" : "Niveaux et amis")}`
        : `${P.ouvert ? zoneRv("puissance") : `<p class="small" style="margin:0">Ce duel est fermé.</p>`}<button class="btn btn-large" id="p4-accueil">${duelP4.conv ? "Retour à la conversation" : "Retour au puissance 4"}</button>${boutonAutresJeux()}`}</div>${boutonPlateau()}</div>`;
    if (z.dataset.sig === html) return majRv("puissance"); z.dataset.sig = html; z.innerHTML = html; brancherNav(z);
    z.querySelectorAll("[data-niveau]").forEach(b => b.addEventListener("click", () => lancerSoloP4(b.dataset.niveau)));
    majRv("puissance"); $("p4-accueil").addEventListener("click", () => solo ? ouvrirPuissance() : quitterDuelP4());
    if (P.clos) return; P.clos = true; fermerConfirmation(); barreBac(false); clearInterval(ticP4); ticP4 = null;
    if (!P.direct) return;   // duel rouvert après la fin : ni bruit ni trace
    if (!solo) journalP4("partie_finie", { gagne, nul, temps: P.duree, fin: P.fin || "plateau" });
    effetCh(gagne ? "victoire" : nul ? "tour" : "defaite", gagne ? [60, 40, 60, 40, 160] : 0); if (gagne) confettis();
    setTimeout(() => { if (partieP4 !== P) return; const t = $("p4-titre-fin"); if (t) { t.focus({ preventScroll: true }); mettreEnAvant(z); } }, 900);
  }
