// Dames : ce que le joueur voit et touche. Chargé à la demande par index.html (« Jeux chargés à la demande »), dont il partage les noms.
"use strict";

  const lienDuelDm = (code) => location.origin + location.pathname + "?dames=" + code;
  const TEMPS_DM = [[0, "Sans chrono"], [180, "3 min"], [300, "5 min"], [600, "10 min"], [900, "15 min"]];
  function arreterDm() { clearTimeout(sondeDm); sondeDm = null; clearInterval(ticDm); ticDm = null; duelDm = null; etatDuelDm = null; vueDm = null; partieDm = null; }

  // depuisAmis : même règle que pour le puissance 4 (onglet allumé).
  function ouvrirDames(depuisAmis) {
    if (typeof depuisAmis === "boolean") dmDepuisAmis = depuisAmis;
    quitterJeuPrincipal(); arreterDm();
    if (!dmOuvertTrace) { dmOuvertTrace = true; journalDm("ouverture", {}); }
    afficherEcran("dames"); rendreDmAccueil();
    if (amis.profil) { pouls(); planifierPouls(); }
  }
  const bilanDm = (b) => b.parties ? `${pluriel(b.victoires, "victoire")} sur ${b.parties}${b.nuls ? ` · ${b.nuls} nulle${b.nuls > 1 ? "s" : ""}` : ""}` : "pas encore joué";

  function rendreDmAccueil() {
    const ec = DMX.memoire(profilDefi()), el = $("ecran-dames"), desc = { facile: "Il joue vite et laisse des pions en prise.", intermediaire: "Il voit les échanges et les rafles simples.", expert: "Il calcule plusieurs coups d'avance. Bon courage." };
    barreBac(false);
    el.innerHTML = `${mentionVisiteur(true)}
      <span class="mode-badge dames">Dames</span><h2 class="titre-ecran" style="margin-top:4px">Prends tous les pions adverses</h2>
      <p class="sous-ecran">Le jeu de dames sur 100 cases. Touche un pion, puis la case où il va.</p>${boutonRegles("dames")}
      <div class="panel"><h2>Seul, contre le robot</h2>
        ${ec.solo ? `<div class="actions-fin" style="margin:6px 0 14px"><button class="btn primary btn-large" id="dm-reprendre">Reprendre ma partie · ${nomNiveauDm(ec.solo.niveau)}</button></div>` : ""}
        <div class="p4-niveaux">${DMX.NIVEAUX.map((n, i) => `<button type="button" data-niveau="${n.id}"><span class="barres" aria-hidden="true">${[0, 1, 2].map(k => `<i class="${k <= i ? "on" : ""}"></i>`).join("")}</span><span class="txt"><b>${n.nom}</b><small>${desc[n.id]}</small></span><small class="bilan">${bilanDm(ec.bilans[n.id])}</small></button>`).join("")}</div></div>
      <div class="panel"><h2>Avec un ami</h2>
        <p class="small" style="margin:0">Un contre un, chacun sur son téléphone. Sans chrono, vous jouez quand vous voulez ; sinon, choisis de 3 à 15 minutes par joueur.</p>
        <div class="actions-fin"><div class="rang"><button class="btn btn-jaune" id="dm-creer">Créer un duel</button><button class="btn" id="dm-rejoindre">J'ai un code</button></div></div></div>
      <div id="dm-form"></div>
      ${amisActif() ? `<div class="panel" id="dm-amis" data-jeu="dames" data-salon="">${htmlAmisEnLigne("")}</div>` : ""}
      ${ec.salons.length ? `<div class="panel"><h2>Mes duels</h2>${ec.salons.slice(0, 6).map(x => `<div class="amis-ligne"><div class="qui"><strong>${esc(x.titre)}</strong><span class="small">${esc(x.code)}</span></div><button class="btn" data-duel="${esc(x.code)}">Ouvrir</button></div>`).join("")}</div>` : ""}
      <div class="panel"><details><summary class="pli">Les règles en bref</summary>
        <ul class="bn-regles"><li>Un pion avance d'une case en diagonale. Les blancs commencent.</li><li><strong>Prendre est obligatoire</strong> : on saute par-dessus la pièce adverse, en avant comme en arrière, et on continue tant qu'on peut prendre. S'il y a le choix, il faut prendre le plus de pièces possible.</li>
          <li>Un pion qui finit son coup sur la dernière rangée devient <strong>dame</strong> : elle glisse aussi loin qu'elle veut, et prend de loin.</li><li>Tu gagnes quand ton adversaire n'a plus de pièce, ou ne peut plus bouger.</li></ul></details></div>`;
    const rep = $("dm-reprendre"); if (rep) rep.addEventListener("click", () => lancerSoloDm(null));
    el.querySelectorAll("[data-niveau]").forEach(b => b.addEventListener("click", () => lancerSoloDm(b.dataset.niveau)));
    $("dm-creer").addEventListener("click", () => amis.profil ? choisirTempsDm(d => defierAmis([], "dames", null, d)) : formulaireDm("creer"));
    $("dm-rejoindre").addEventListener("click", () => formulaireDm("rejoindre"));
    el.querySelectorAll("[data-duel]").forEach(b => b.addEventListener("click", () => ouvrirDuelDm(b.dataset.duel)));
    const za = $("dm-amis"); if (za) brancherAmisEnLigne(za);
    brancherNav(el);
  }

  // Le temps d'un duel, choisi d'un geste avant de le créer. « suite » reçoit les secondes par joueur (0 : sans chrono).
  function choisirTempsDm(suite) {
    vueJoueur("Combien de temps ?", `<p>Au chrono, chaque joueur a ce temps pour toute la partie : à zéro, il perd. Il ne démarre qu'après le premier coup de chacun.</p>`,
      TEMPS_DM.map(([d, lib], i) => [d ? `⏱ ${lib} par joueur` : "Sans chrono · chacun joue quand il veut", async () => { $("joueur-corps").querySelectorAll("button").forEach(b => { b.disabled = true; }); await suite(d); fermerJoueur(); }, i ? "" : "primary"])
        .concat([["Annuler", () => { fermerJoueur(); if (amis.choix !== null) { amis.choix = null; majVuesAmis(); } }]]));
  }

  const champPseudoDm = () => `<label class="small" for="dm-champ-pseudo">Ton pseudo (visible par ton adversaire)</label>
    <input class="champ" id="dm-champ-pseudo" maxlength="16" autocomplete="nickname" value="${esc((amis.profil && amis.profil.pseudo) || store.get("quotidien_pseudo") || "")}" placeholder="Ex. Mat" required>`;
  function formulaireDm(type) {
    const zone = $("dm-form"), creer = type === "creer"; let duree = 0;
    zone.innerHTML = `<div class="panel"><h2>${creer ? "Créer un duel" : "Rejoindre un duel"}</h2><form id="dm-form-duel">
        ${creer ? `<p class="small" style="margin:0">Temps par joueur</p><div class="bac-themes" id="dm-temps">${TEMPS_DM.map(([d, lib]) => `<button type="button" data-v="${d}" class="${d ? "" : "on"}" aria-pressed="${!d}">${lib}</button>`).join("")}</div>`
          : `<label class="small" for="dm-champ-code">Code du duel (6 caractères)</label><input class="champ" id="dm-champ-code" maxlength="6" autocapitalize="characters" autocomplete="off" placeholder="Ex. 4C59K7" style="margin-bottom:10px;text-transform:uppercase" required>`}
        ${champPseudoDm()}
        <div class="actions" style="margin-top:10px"><button class="btn primary btn-large" type="submit">${creer ? "Créer le duel" : "Rejoindre"}</button></div><p class="small" id="dm-err" role="alert" style="color:#c0392b"></p></form></div>`;
    zone.scrollIntoView({ behavior: "smooth", block: "center" });
    zone.querySelectorAll("#dm-temps button").forEach(b => b.addEventListener("click", () => { duree = Number(b.dataset.v); zone.querySelectorAll("#dm-temps button").forEach(x => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", String(x === b)); }); }));
    $("dm-form-duel").addEventListener("submit", async (ev) => {
      ev.preventDefault(); const pseudo = pseudoPropre($("dm-champ-pseudo").value); if (!pseudo) { $("dm-err").textContent = "Choisis un pseudo."; return; }
      store.set("quotidien_pseudo", pseudo); const bt = ev.target.querySelector("[type=submit]"), lib = bt.textContent; bt.disabled = true; bt.textContent = "Un instant…";
      try {
        const code = creer ? "" : $("dm-champ-code").value.toUpperCase().replace(/[^A-Z0-9]/g, "");
        const r = creer ? await API.rpc("dm_creer", { p_joueur: joueurDefi(), p_pseudo: pseudo, p_duree: duree }) : await API.rpc("dm_rejoindre", { p_code: code, p_joueur: joueurDefi(), p_pseudo: pseudo });
        if (!r || !r.ok) throw new Error(RAISONS_DM[r && r.raison] || (creer ? "Création impossible." : "Impossible de rejoindre ce duel."));
        if (creer) journalDm("salon_cree", { temps: duree }); else if (!r.deja) journalDm("salon_rejoint", {});
        assurerProfilAmis(pseudo); ouvrirDuelDm(creer ? r.code : code, creer);
      } catch (e) { $("dm-err").textContent = e.message && !/fetch|abort|network/i.test(e.message) ? e.message : "Connexion impossible. Vérifie ta connexion puis réessaie."; bt.disabled = false; bt.textContent = lib; }
    });
  }

  // ---------- Duel : salle d'attente et mises à jour ----------
  // Invitation acceptée, en bandeau ou dans une conversation : on entre avec le pseudo du profil, sans formulaire.
  async function rejoindreDuelDm(code, conv) {
    const pseudo = (amis.profil && amis.profil.pseudo) || pseudoPropre(store.get("quotidien_pseudo"));
    if (pseudo) { try { const r = await API.rpc("dm_rejoindre", { p_code: code, p_joueur: joueurDefi(), p_pseudo: pseudo }); if (r && r.ok && !r.deja) journalDm("salon_rejoint", { par: "invitation" }); } catch (e) {} }
    return ouvrirDuelDm(code, false, conv);
  }
  async function ouvrirDuelDm(code, vientDeCreer, conv) {
    dmDepuisAmis = true; quitterJeuPrincipal(); arreterDm();
    const D = duelDm = { code: String(code).toUpperCase(), vientDeCreer: !!vientDeCreer, conv: conv || null };
    afficherEcran("dames"); barreBac(false);
    $("ecran-dames").innerHTML = `<span class="mode-badge dames">Dames</span><div class="panel"><span class="spin" aria-hidden="true"></span> Chargement du duel…</div>`;
    if (amis.profil) { pouls(); planifierPouls(); }
    await rafraichirDuelDm(); if (duelDm === D) planifierSondeDm();
  }
  function planifierSondeDm() {
    clearTimeout(sondeDm); if (!duelDm) return; const D = duelDm;
    sondeDm = setTimeout(async () => { if (ecranCourant === "dames" && !document.hidden) await rafraichirDuelDm(); if (duelDm === D) planifierSondeDm(); }, rythmeSonde(duelDmEnCours()));
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden && duelDm && ecranCourant === "dames") rafraichirDuelDm(); });
  async function rafraichirDuelDm() {
    const D = duelDm; if (!D || D.charge) return; D.charge = true; let g;
    try { g = await API.rpc("dm_etat", { p_code: D.code, p_joueur: joueurDefi() }); }
    catch (e) {
      if (duelDm !== D) return;
      if (!etatDuelDm) { $("ecran-dames").innerHTML = `<div class="panel"><h2>Connexion impossible</h2><p>Vérifie ta connexion, puis réessaie.</p><div class="actions-fin"><button class="btn primary btn-large" id="dm-reessayer">Réessayer</button></div></div>`; $("dm-reessayer").addEventListener("click", () => ouvrirDuelDm(D.code, D.vientDeCreer, D.conv)); }
      return;
    } finally { D.charge = false; }
    if (duelDm === D && ecranCourant === "dames") recevoirDuelDm(g);
  }
  // sur : réponse à un coup, à une proposition de nulle ou à une revanche ; elle fait foi, même si le téléphone affichait autre chose.
  function recevoirDuelDm(g, sur) {
    const el = $("ecran-dames"); lienVivant(duelDm);
    if (!g || !g.existe) {
      DMX.oublierSalon(profilDefi(), duelDm.code); arreterDm(); barreBac(false);
      el.innerHTML = `<div class="panel"><h2>Duel introuvable</h2><p>Ce lien ou ce code ne correspond à aucun duel. Vérifie qu'il a été copié en entier.</p><div class="actions-fin"><button class="btn primary btn-large" id="dm-retour">Retour aux dames</button></div></div>`;
      $("dm-retour").addEventListener("click", () => ouvrirDames()); return;
    }
    const p = g.partie;
    if (!p) {   // salle d'attente, ou duel dont on n'est pas joueur
      etatDuelDm = g; if (g.membre) { DMX.memoriserSalon(profilDefi(), { code: g.code, titre: "Duel en attente" }); publierAvatarSiBesoin(g); }
      const a = document.activeElement, saisie = a && a.tagName === "INPUT" && el.contains(a), sig = JSON.stringify([g.membres, g.membre, g.ouvert]);
      if (sig !== vueDm && !saisie) { vueDm = sig; rendreAttenteDm(g); }
      return;
    }
    if (!DMX.lire(p.coups)) return;   // partie illisible (ne devrait pas arriver) : on garde ce qui est à l'écran
    const P = partieDm, meme = P && P.mode === "duel" && P.numero === p.numero;
    // Réponse partie avant mon dernier coup, ou coup encore en route : on garde ce qui est à l'écran.
    if (!sur && P && P.mode === "duel" && (P.envoi || p.numero < P.numero || (meme && p.coups.length < P.coups.length))) return;
    etatDuelDm = g; vueDm = null; publierAvatarSiBesoin(g);
    const autre = g.membres.find(m => !m.moi) || { pseudo: "Ton ami" };
    const suivi = { numero: p.numero, moi: p.mon_camp, coups: p.coups, gagnant: p.gagnant, fin: p.fin, nulle: p.nulle, duree: g.duree, restes: p.restes, tourne: p.tourne, recu: performance.now(), ouvert: g.ouvert };
    if (!meme) {
      DMX.memoriserSalon(profilDefi(), { code: g.code, titre: "Contre " + autre.pseudo });
      partieDm = Object.assign({ mode: "duel", envoi: false, direct: p.gagnant == null }, suivi);
      if (p.gagnant == null) suivreXp("dames", g.code + "-" + p.numero); monterPlateauDm(); if (P && P.mode === "duel") effetCh("tour");
      return;
    }
    const neuf = p.coups !== P.coups; Object.assign(P, suivi); if (neuf) P.choix = [];
    poserPiecesDm(true);
    if (neuf && p.gagnant == null) effetCh("jeton", DMX.lire(P.coups).camp === P.moi ? 25 : 0);
    rendreDm();
  }

  function rendreAttenteDm(g) {
    const el = $("ecran-dames"), hote = g.membres.find(m => m.hote) || g.membres[0], on = (id, f) => { const b = $(id); if (b) b.addEventListener("click", f); };
    const retour = `<div class="actions" style="margin-top:16px"><button class="lien-discret" id="dm-retour">${duelDm.conv ? "Retour à la conversation" : "Retour aux dames"}</button></div>`;
    if (!g.membre) {
      const plein = g.membres.length >= 2;
      el.innerHTML = `${mentionVisiteur()}<span class="mode-badge dames">Dames</span><h2 class="titre-ecran" style="margin-top:4px">${esc(hote.pseudo)} te défie</h2>
        <p class="sous-ecran">Une partie de dames sur 100 cases · ${libTempsP4(g.duree)}.</p><div class="panel">${htmlJoueurs(g.membres)}</div>
        ${!g.ouvert || plein ? `<div class="panel"><p style="margin:0">${RAISONS_DM[g.ouvert ? "complet" : "ferme"]}</p></div>` : `<div class="panel"><h2>Relever le défi</h2><form id="dm-form-rejoindre">${champPseudoDm()}
          <div class="actions" style="margin-top:10px"><button class="btn primary btn-large" type="submit">Jouer</button></div><p class="small" id="dm-err" role="alert" style="color:#c0392b"></p></form></div>`}${retour}`;
      const f = $("dm-form-rejoindre"); if (f) f.addEventListener("submit", async (ev) => {
        ev.preventDefault(); const pseudo = pseudoPropre($("dm-champ-pseudo").value); if (!pseudo) return; store.set("quotidien_pseudo", pseudo); const bt = f.querySelector("button"); bt.disabled = true;
        try { const r = await API.rpc("dm_rejoindre", { p_code: g.code, p_joueur: joueurDefi(), p_pseudo: pseudo }); if (!r || !r.ok) { $("dm-err").textContent = RAISONS_DM[r && r.raison] || "Impossible de rejoindre."; bt.disabled = false; return; }
          journalDm("salon_rejoint", {}); assurerProfilAmis(pseudo); vueDm = null; if (document.activeElement) document.activeElement.blur(); rafraichirDuelDm();
        } catch (e) { $("dm-err").textContent = "Connexion impossible."; bt.disabled = false; }
      });
      on("dm-retour", quitterDuelDm); return;
    }
    el.innerHTML = `${mentionVisiteur()}<span class="mode-badge dames">Dames</span><h2 class="titre-ecran" style="margin-top:4px">${g.ouvert ? "En attente de ton adversaire" : "Ce duel est fermé"}</h2>
      <p class="sous-ecran">Code <strong id="dm-code">${esc(g.code)}</strong> · ${libTempsP4(g.duree)}</p>
      ${g.ouvert ? `${htmlAPrevenir(g.code)}<div class="panel"><p style="margin:0"><span class="spin" aria-hidden="true" style="border-top-color:var(--c1e)"></span> ${duelDm.conv ? "Le duel est dans la conversation : le premier qui le rejoint joue contre toi." : "La partie commence dès qu'un ami rejoint."}</p>
        <p class="small" style="margin:6px 0 0">Tu peux quitter cet écran : ${g.duree ? "le chrono ne démarre qu'après le premier coup de chacun." : "la partie t'attend."}</p>${g.duree ? "" : htmlNotifAttente()}
        <details ${duelDm.conv ? "" : "open"} style="margin-top:10px"><summary class="small pli">Inviter par un lien</summary>
          <div class="linkbox" style="margin-top:8px"><input readonly value="${lienDuelDm(g.code)}" aria-label="Lien du duel"><button class="btn" data-copie>Copier</button></div>
          <div class="actions" style="margin-top:8px"><button class="btn btn-large" id="dm-partager">Partager l'invitation</button></div><p class="small lien-partage hidden" id="dm-copie-ok">Invitation copiée : colle-la dans une conversation.</p></details></div>
      ${amisActif() && !duelDm.conv ? `<div class="panel" id="dm-amis" data-jeu="dames" data-salon="${esc(g.code)}">${htmlAmisEnLigne(g.code)}</div>` : ""}` : ""}${retour}`;
    const partager = () => inviterParMessage("dames", (g.membres.find(m => m.moi) || hote).pseudo, g.code, lienDuelDm(g.code), "dm-copie-ok", rythmeInvit(g.duree));
    on("dm-partager", partager); brancherAPrevenir(partager); on("dm-retour", quitterDuelDm);
    const za = $("dm-amis"); if (za) brancherAmisEnLigne(za);
    brancherCopie(el);
  }

  // ---------- Seul, contre le robot ----------
  // niveau null : reprendre la partie gardée sur l'appareil. On a les blancs (qui commencent) une partie sur deux.
  function lancerSoloDm(niveau) {
    arreterDm(); debloquerSonCh();
    const ec = DMX.memoire(profilDefi()), solo = niveau ? { coups: "", niveau, moi: quiCommence("dames", 2) } : ec.solo; if (!solo) return rendreDmAccueil();
    if (niveau) journalDm("solo_debut", { niveau });
    partieDm = { mode: "solo", coups: solo.coups, niveau: solo.niveau, moi: solo.moi, reflechit: false, direct: true, gagnant: null, fin: null };
    DMX.garderSolo(profilDefi(), { coups: solo.coups, niveau: solo.niveau, moi: solo.moi });
    monterPlateauDm(); tourRobotDm();
  }
  // Le robot réfléchit dans une tâche de fond (Worker) pour ne pas figer l'écran ; sans Worker, il réfléchit ici.
  function demanderRobotDm(coups, niveau) {
    return new Promise((ok) => {
      const ici = () => setTimeout(() => ok(DMX.choisir(coups, niveau)), 30);
      try {
        if (!robotDm) { const w = new Worker("dames.js"); robotDm = { w, n: 0, attente: {} };
          w.onmessage = (ev) => { const f = robotDm.attente[ev.data.id]; delete robotDm.attente[ev.data.id]; if (f) f.ok(ev.data.c); };
          w.onerror = () => { const l = Object.values(robotDm.attente); robotDm.attente = {}; robotDm.casse = true; l.forEach(f => f.ici()); }; }
        if (robotDm.casse) return ici();
        const id = ++robotDm.n; robotDm.attente[id] = { ok, ici }; robotDm.w.postMessage({ id, coups, niveau });
      } catch (e) { robotDm = { casse: true }; ici(); }
    });
  }
  async function tourRobotDm() {
    const P = partieDm, e = DMX.lire(P.coups); if (P.mode !== "solo" || P.gagnant != null || e.gagnant !== null || e.camp === P.moi) return;
    P.reflechit = true; rendreDm(); const coups = P.coups, t0 = Date.now(), c = await demanderRobotDm(coups, P.niveau);
    await pauseCh(Math.max(0, 750 - (Date.now() - t0)));   // un coup trop rapide serait difficile à suivre
    if (partieDm !== P || P.coups !== coups || P.gagnant != null || c == null) return;
    P.reflechit = false; jouerSoloDm(c);
  }
  function jouerSoloDm(code) {
    const P = partieDm; P.coups += (P.coups ? " " : "") + code; P.choix = []; const e = DMX.lire(P.coups); poserPiecesDm(true);
    if (e.gagnant === null) { DMX.garderSolo(profilDefi(), { coups: P.coups, niveau: P.niveau, moi: P.moi }); effetCh("jeton"); }
    else finirSoloDm(e.gagnant === "nul" ? 2 : e.gagnant, e.fin);
    rendreDm(); if (e.gagnant === null) tourRobotDm();
  }
  // gagnant : 0 ou 1 (camp), 2 (nulle). Sert aussi à l'abandon contre le robot.
  function finirSoloDm(gagnant, fin) {
    const P = partieDm, r = gagnant === 2 ? "nul" : gagnant === P.moi ? "gagne" : "perdu"; P.gagnant = gagnant; P.fin = fin; P.reflechit = false; P.choix = [];
    DMX.enregistrerPartie(profilDefi(), P.niveau, r); journalDm("solo_fin", { niveau: P.niveau, gagne: r === "gagne", nul: r === "nul", coups: DMX.lire(P.coups).n, fin });
  }

  // ---------- Damier ----------
  // Une case : son indice de 0 à 49 (numéro officiel moins un). Mon camp est en bas : le damier est retourné quand j'ai les noirs.
  const NOM_PIECE_DM = ["", "pion blanc", "dame blanche", "pion noir", "dame noire"];
  const placeDm = (x) => { const r = partieDm.moi === 1, l = DMX.LIG(x), c = DMX.COL(x); return `left:${(r ? 9 - c : c) * 10}%;top:${(r ? 9 - l : l) * 10}%`; };
  // Un pion : un disque épais. Une dame : le même, avec une couronne (un signe de plus que la couleur).
  const svgPionDm = (p) => `<svg viewBox="0 0 100 100" class="dm-pion ${p < 3 ? "blanc" : "noir"}" aria-hidden="true"><circle cx="50" cy="56" r="38"/><circle cx="50" cy="47" r="38"/><circle class="d" cx="50" cy="47" r="27"/>${p % 2 ? "" : `<path class="c" d="M31 60 27 35 41 47 50 29 59 47 73 35 69 60Z"/>`}</svg>`;
  const autreDm = () => partieDm.mode === "solo" ? { pseudo: "Le robot", robot: true, en_ligne: true } : etatDuelDm.membres.find(m => !m.moi) || { pseudo: "Ton ami" };
  function monterPlateauDm() {
    const P = partieDm, el = $("ecran-dames"), solo = P.mode === "solo"; barreBac(true);
    Object.assign(P, { affiche: null, clos: false, choix: [], sig: {}, anim: 0 });
    el.innerHTML = `<div class="ch-entete"><span class="mode-badge dames">${solo ? `Robot · ${nomNiveauDm(P.niveau)}` : `Duel · partie ${P.numero}`}</span><span class="ch-entete-actions"><button class="btn-rouge" id="dm-quitter">Quitter</button></span></div>
      <div id="dm-haut"></div>
      <div class="ec-plateau"><div class="dm-damier" id="dm-damier"><div class="dm-cases" id="dm-cases"></div><div class="dm-pieces" id="dm-pieces"></div></div></div>
      <div id="dm-bas"></div>
      <p class="ec-msg" id="dm-msg" role="status" aria-live="polite"></p><div id="dm-offre"></div>
      <div class="ec-outils" id="dm-outils"></div>
      <div class="ec-coups" id="dm-coups" aria-label="Coups joués" tabindex="0"></div>
      <div id="dm-fin"></div>`;
    $("dm-quitter").addEventListener("click", () => demanderQuitter(partieAQuitter() ? null : partieDm.mode === "duel" ? quitterDuelDm : () => ouvrirDames()));
    // Les 100 cases, ligne après ligne : seules les foncées servent, ce sont des boutons.
    const r = P.moi === 1; let h = "";
    for (let l = 0; l < 10; l++) for (let c = 0; c < 10; c++) { const lg = r ? 9 - l : l, cl = r ? 9 - c : c, x = lg * 5 + (cl >> 1); h += (lg + cl) % 2 ? `<button type="button" data-x="${x}"></button>` : "<i></i>"; }
    $("dm-cases").innerHTML = h;
    $("dm-cases").addEventListener("click", (ev) => { const b = ev.target.closest("button[data-x]"); if (b) toucherCaseDm(Number(b.dataset.x)); });
    clearInterval(ticDm); ticDm = P.duree || P.mode === "duel" ? setInterval(() => { horlogesDm(); if (duelDm && partieDm) veillerLien(duelDm, partieDm.gagnant == null && ecranCourant === "dames", "dm-msg"); }, 200) : null;
    poserPiecesDm(false); rendreDm(); window.scrollTo(0, 0);
  }
  // Dessine les pièces. Si la partie vient d'avancer d'un coup, la pièce suit son chemin case après case, et les pièces
  // prises s'effacent au passage ; sinon (ouverture, reprise, retour arrière), la position est posée d'un coup.
  function poserPiecesDm(anime) {
    const P = partieDm, z = $("dm-pieces"), e = DMX.lire(P.coups); if (!z || !e || P.affiche === P.coups) return;
    const dessiner = (cases) => { z.innerHTML = Array.from(cases, (p, x) => p ? `<span class="dm-p" data-x="${x}" style="${placeDm(x)}">${svgPionDm(p)}</span>` : "").join(""); };
    const jeton = ++P.anim, d = e.dernier, i0 = P.coups.lastIndexOf(" "), avant = i0 < 0 ? "" : P.coups.slice(0, i0);
    const suit = anime && d && P.affiche === avant && !matchMedia("(prefers-reduced-motion: reduce)").matches;
    P.affiche = P.coups; if (!suit) return dessiner(e.cases);
    dessiner(DMX.lire(avant).cases);
    const el = z.querySelector(`[data-x="${d.chemin[0]}"]`); el.classList.add("bouge"); void el.offsetWidth; let i = 1;
    const pas = () => {
      if (partieDm !== P || P.anim !== jeton) return;
      if (i >= d.chemin.length) return dessiner(e.cases);
      el.style.cssText = placeDm(d.chemin[i]); const pr = d.pris[i - 1] != null && z.querySelector(`[data-x="${d.pris[i - 1]}"]`); if (pr) setTimeout(() => pr.classList.add("prise"), 90);
      i++; setTimeout(pas, 210);
    };
    pas();
  }
  // [moi, l'autre] : qui a déjà joué ? Le chrono part quand les deux l'ont fait.
  const dejaJoueDm = () => [partieDm.moi, 1 - partieDm.moi].map(c => DMX.lire(partieDm.coups).n > c);
  function texteQuitterDm() { return texteQuitterDuel(partieDm.duree, dejaJoueDm(), autreDm().pseudo); }
  function horlogesDm() {
    const P = partieDm; if (!P || !P.restes) return;
    [0, 1].forEach(c => { const z = $("dm-h" + c); if (!z) return; const r = resteDm(c), txt = tempsP4(r); if (z.textContent !== txt) z.textContent = txt; z.classList.toggle("urgent", r < 20000); });
    // À zéro, c'est le serveur qui tranche : on lui demande tout de suite.
    if (P.gagnant == null && P.tourne && !P.envoi && !resteDm(DMX.lire(P.coups).camp) && Date.now() - (P.verifie || 0) > 800) { P.verifie = Date.now(); rafraichirDuelDm(); }
  }
  // Change le contenu d'une zone seulement s'il a changé (l'écran est redessiné à chaque réponse du serveur).
  function majZoneDm(id, html) { const P = partieDm, z = $(id); if (!z || P.sig[id] === html) return false; P.sig[id] = html; z.innerHTML = html; return true; }
  // Les coups qui commencent par les cases déjà touchées (P.choix : la pièce, puis les cases où elle s'est posée).
  const candidatsDm = (e) => { const P = partieDm; return P.choix.length ? e.coups.filter(m => P.choix.every((x, i) => m.chemin[i] === x)) : []; };
  // Les cases d'arrivée qu'on peut toucher directement : celles où mène un seul coup, ou plusieurs qui prennent les mêmes pièces.
  function finsDm(cand) {
    const parFin = new Map(), r = new Map(), cle = (m) => m.pris.slice().sort((a, b) => a - b).join();
    cand.forEach(m => { const f = m.chemin[m.chemin.length - 1]; if (!parFin.has(f)) parFin.set(f, []); parFin.get(f).push(m); });
    parFin.forEach((l, f) => { if (l.every(m => cle(m) === cle(l[0]))) r.set(f, l[0]); }); return r;
  }
  function rendreDm() {
    const P = partieDm, e = P && DMX.lire(P.coups); if (!e || !$("dm-cases")) return;
    const solo = P.mode === "solo", fini = P.gagnant != null, enCours = !fini && e.gagnant === null, aMoi = monTourDm(), a = autreDm(), moi = solo ? { pseudo: "Toi", moi: true } : etatDuelDm.membres.find(m => m.moi);
    const carte = (x, camp) => `<div class="ec-joueur${enCours && e.camp === camp ? " actif" : ""}${x.en_ligne || x.moi ? "" : " absent"}"><span class="ch-perso">${x.robot ? `<span class="ch-robot" aria-hidden="true">🤖</span>` : htmlAvatarJoueur(x, 36, camp)}</span>
        <span class="txt"><b><i class="ec-pastille ${camp ? "noir" : "blanc"}" aria-hidden="true"></i><span>${esc(x.pseudo)}</span></b><small><span>${camp ? "Noirs" : "Blancs"} · ${pluriel(e.nb[camp], "pièce")}${e.dames[camp] ? `, dont ${pluriel(e.dames[camp], "dame")}` : ""}${x.en_ligne || x.moi ? "" : " · absent"}</span></small></span>
        ${solo ? "" : htmlScore(x)}${P.restes ? `<span class="ec-horloge" id="dm-h${camp}" aria-label="Temps restant"></span>` : ""}</div>`;
    majZoneDm("dm-haut", carte(a, 1 - P.moi)); majZoneDm("dm-bas", carte(moi, P.moi)); horlogesDm();
    // Cases : le dernier coup ; mes pièces qui peuvent bouger ; la pièce choisie, et où elle peut aller.
    const k = aMoi ? P.choix.length : 0, cand = aMoi ? candidatsDm(e) : [], departs = new Set(aMoi ? e.coups.map(m => m.chemin[0]) : []), suites = new Set(cand.map(m => m.chemin[k])), fins = finsDm(cand), trace = new Set(e.dernier ? e.dernier.chemin : []);
    document.querySelectorAll("#dm-cases button").forEach(b => {
      const x = Number(b.dataset.x), p = e.cases[x], cible = k > 0 && (suites.has(x) || fins.has(x)), choisie = k > 0 && P.choix.includes(x), peut = !k && departs.has(x);
      const cl = `${trace.has(x) ? "dernier " : ""}${choisie ? "choisie " : ""}${cible ? "cible " : ""}${peut ? "peut" : ""}`.trim(); if (b.className !== cl) b.className = cl;
      const lib = `Case ${x + 1}${p ? `, ${NOM_PIECE_DM[p]}` : ""}${cible ? ", arrivée possible" : peut ? ", peut jouer" : ""}`; if (b.getAttribute("aria-label") !== lib) b.setAttribute("aria-label", lib);
    });
    $("dm-damier").classList.toggle("a-toi", aMoi);
    const n = aMoi && e.coups.length ? e.coups[0].pris.length : 0, vu = e.n && e.camp === P.moi ? `${solo ? "Le robot" : a.pseudo} a joué ${e.liste[e.n - 1]}. ` : "", depart = P.duree && !P.tourne ? " Le chrono part après le premier coup de chacun." : "";
    const msg = fini ? "" : !solo && !P.ouvert ? "Ce duel est fermé." : aMoi ? (k > 1 ? "Continue ta prise : touche la case suivante." : `${vu}${n ? `Tu dois prendre${n > 1 ? ` ${n} pièces` : ""}.` : e.n ? "À toi !" : "Tu commences : touche un pion, puis sa case d'arrivée."}${depart}`)
      : P.envoi ? "Coup envoyé…" : solo ? "Le robot réfléchit…" : a.en_ligne ? `À ${a.pseudo} de jouer…${depart}` : P.duree ? P.tourne ? `${a.pseudo} est absent : son chrono tourne.` : texteAbsentDuel(a.pseudo, dejaJoueDm()) : `À ${a.pseudo} de jouer. Tu peux quitter : la partie t'attend.`;
    const zm = $("dm-msg"); if (zm.textContent !== msg) zm.textContent = msg; zm.classList.toggle("hidden", !msg);
    // Proposition de nulle (duel)
    const actif = !solo && enCours && P.ouvert;
    if (majZoneDm("dm-offre", actif && P.nulle === 1 - P.moi ? `<div class="ec-offre"><p><strong>${esc(a.pseudo)}</strong> propose la nulle.</p><button class="btn primary" id="dm-nulle-oui">Accepter</button><button class="btn" id="dm-nulle-non">Refuser</button></div>` : actif && P.nulle === P.moi ? `<p class="ec-offre-note">Nulle proposée à ${esc(a.pseudo)}. Elle tombe si un coup est joué.</p>` : "")) {
      const oui = $("dm-nulle-oui"), non = $("dm-nulle-non");
      if (oui) oui.addEventListener("click", () => appelDuelDm("dm_nulle", oui, { p_action: "accepter" })); if (non) non.addEventListener("click", () => appelDuelDm("dm_nulle", non, { p_action: "refuser" })); }
    // Coups joués
    if (majZoneDm("dm-coups", e.n ? e.liste.map((s, i) => `${i % 2 ? "" : `<span class="n">${i / 2 + 1}.</span>`}<b${i === e.n - 1 ? ' class="der"' : ""}>${esc(s)}</b>`).join("") : `<span class="n">Les coups joués s'affichent ici.</span>`)) { const zc = $("dm-coups"); zc.scrollLeft = zc.scrollWidth; }
    // Outils : proposer la nulle (duel), abandonner
    const outils = actif ? `<button type="button" class="ec-outil" id="dm-nulle"${P.nulle != null || P.envoi || e.n < 2 ? " disabled" : ""}>½ Proposer la nulle</button><button type="button" class="ec-outil" id="dm-abandon"${P.envoi ? " disabled" : ""}>🏳 Abandonner</button>`
      : solo && enCours ? `<button type="button" class="ec-outil" id="dm-abandon">🏳 Abandonner</button>` : "";
    if (majZoneDm("dm-outils", outils)) {
      const ab = $("dm-abandon"), nu = $("dm-nulle");
      if (nu) nu.addEventListener("click", () => appelDuelDm("dm_nulle", nu, { p_action: "proposer" }));
      if (ab) ab.addEventListener("click", () => confirmerDlg("Abandonner la partie ?", `${autreDm().pseudo} la gagne.`, () => { if (partieDm !== P || P.gagnant != null) return; if (solo) { finirSoloDm(1 - P.moi, "abandon"); rendreDm(); } else appelDuelDm("dm_abandonner", $("dm-abandon"), {}); }));
    }
    if (fini) finDm();
  }
  // Toucher une case foncée : choisir une pièce, puis la case où elle va. Pour une prise de plusieurs pièces, on touche
  // les cases une à une ; dès qu'il ne reste qu'un coup possible, ou si on touche directement la dernière case, il se joue.
  function toucherCaseDm(x) {
    const P = partieDm; if (!P || !monTourDm()) return; debloquerSonCh();
    const e = DMX.lire(P.coups), k = P.choix.length, cand = candidatsDm(e), suite = k ? cand.filter(m => m.chemin[k] === x) : [];
    if (suite.length) {
      if (suite.length === 1 || suite[0].chemin.length === k + 1) return jouerCoupDm(suite[0].code);
      P.choix.push(x); return rendreDm();
    }
    const fin = k ? finsDm(cand).get(x) : null; if (fin) return jouerCoupDm(fin.code);
    P.choix = e.coups.some(m => m.chemin[0] === x) && !(k === 1 && P.choix[0] === x) ? [x] : []; rendreDm();
  }
  async function jouerCoupDm(code) {
    const P = partieDm; P.choix = [];
    if (P.mode === "solo") return jouerSoloDm(code);
    // La pièce part tout de suite ; mon chrono s'arrête à l'écran, le serveur donne ensuite le temps exact.
    const n = DMX.lire(P.coups).n, avant = P.coups, chrono = { restes: P.restes, recu: P.recu, tourne: P.tourne }; if (P.restes) { P.restes = [0, 1].map(resteDm); P.recu = performance.now(); P.tourne = false; }
    P.envoi = true; P.nulle = null; P.coups = avant + (avant ? " " : "") + code; poserPiecesDm(true); effetCh("jeton"); rendreDm();
    let r = null; for (let essai = 0; essai < 3 && !r && partieDm === P; essai++) { if (essai) await pauseCh(700 * essai); try { r = await API.rpc("dm_jouer", { p_code: duelDm.code, p_joueur: joueurDefi(), p_partie: P.numero, p_n: n, p_coup: code }); } catch (e) {} }
    if (partieDm !== P) return; P.envoi = false;
    // « retard » après un nouvel essai : le premier envoi était bien arrivé.
    if (r && r.salon) { if (!r.ok && r.raison !== "retard" && r.raison !== "pas_de_partie") toastNav("Coup refusé."); return recevoirDuelDm(r.salon, true); }
    // Rien n'est parti : mon temps continue de descendre depuis la dernière réponse du serveur.
    Object.assign(P, chrono); P.coups = avant; P.affiche = null; poserPiecesDm(false); rendreDm(); toastNav("Connexion impossible : ton coup n'est pas parti."); rafraichirDuelDm();
  }
  async function appelDuelDm(nom, b, plus) {
    const P = partieDm; if (b) b.disabled = true;
    try { const r = await API.rpc(nom, Object.assign({ p_code: duelDm.code, p_joueur: joueurDefi(), p_partie: P.numero }, plus || {})); if (partieDm !== P) return; if (r && r.salon) recevoirDuelDm(r.salon, true); if (!r || !r.ok) toastNav(RAISONS_DM[r && r.raison] || "Action impossible."); }
    catch (e) { toastNav("Connexion impossible."); }
    if (b) b.disabled = false;
  }

  // Fin de partie : le damier reste affiché ; le résultat vient dessous.
  const LIB_NULLE_DM = { repetition: "La même position est revenue trois fois.", "25coups": "25 coups chacun sans prise ni coup de pion.", "16coups": "Une dame seule a tenu 16 coups contre trois pièces.", "5coups": "Une dame seule a tenu 5 coups contre une ou deux pièces.", accord: "Nulle d'un commun accord." };
  function finDm() {
    const P = partieDm, z = $("dm-fin"), solo = P.mode === "solo", a = autreDm(), gagne = P.gagnant === P.moi, nul = P.gagnant === 2, nom = solo ? "Le robot" : a.pseudo;
    const comment = P.fin === "temps" ? " au temps" : P.fin === "abandon" ? " par abandon" : "", titre = nul ? "Partie nulle" : gagne ? `🏆 Tu gagnes${comment} !` : `${esc(nom)} gagne${comment}`;
    const raison = nul ? LIB_NULLE_DM[P.fin] || "" : P.fin === "bloque" ? `${gagne ? esc(nom) + " ne peut" : "Tu ne peux"} plus bouger.` : P.fin === "prise" ? (gagne ? "Tu as pris toutes ses pièces." : "Toutes tes pièces sont prises.") : "";
    const i = DMX.NIVEAUX.findIndex(n => n.id === P.niveau), suivant = solo ? DMX.NIVEAUX[i + 1] : null;
    let sous = "";
    if (solo) sous = `Niveau ${nomNiveauDm(P.niveau).toLowerCase()} : ${bilanDm(DMX.memoire(profilDefi()).bilans[P.niveau])}`;
    else { const m = etatDuelDm.membres.find(x => x.moi), nulles = m.parties - m.victoires - (a.victoires | 0); sous = finDuel(m, a, nulles); }
    const quitte = P.fin === "abandon" && !gagne, xp = solo ? xpSeul("dames", P, gagne, quitte) : xpAmi("dames", etatDuelDm.code + "-" + P.numero, gagne, quitte);
    const html = `<div class="panel p4-resultat"><h2 id="dm-titre-fin" tabindex="-1">${titre}</h2><div class="sous-fin">${raison ? raison + "<br>" : ""}${sous}</div>${xp}
      <div class="actions-fin">${solo ? `${boutonsNiveauFin(gagne, `<button class="btn btn-large" data-niveau="${P.niveau}">Rejouer</button>`, suivant ? `<button class="btn btn-large" data-niveau="${suivant.id}">${gagne ? "Passer au" : "Essayer le"} niveau ${suivant.nom.toLowerCase()}</button>` : "")}${rangFin("dm-accueil", visiteurDefi ? "Changer de niveau ou défier un ami" : "Niveaux et amis")}`
        : `${P.ouvert ? zoneRv("dames") : `<p class="small" style="margin:0">Ce duel est fermé.</p>`}<button class="btn btn-large" id="dm-accueil">${duelDm.conv ? "Retour à la conversation" : "Retour aux dames"}</button>${boutonAutresJeux()}`}</div>${boutonPlateau()}</div>`;
    if (z.dataset.sig === html) return majRv("dames"); z.dataset.sig = html; z.innerHTML = html; brancherNav(z);
    z.querySelectorAll("[data-niveau]").forEach(b => b.addEventListener("click", () => lancerSoloDm(b.dataset.niveau)));
    majRv("dames"); $("dm-accueil").addEventListener("click", () => solo ? ouvrirDames() : quitterDuelDm());
    if (P.clos) return; P.clos = true; fermerConfirmation(); barreBac(false); clearInterval(ticDm); ticDm = null;
    if (!P.direct) return;   // duel rouvert après la fin : ni bruit ni trace
    if (!solo) journalDm("partie_finie", { gagne, nul, temps: P.duree, fin: P.fin || "plateau" });
    effetCh(gagne ? "victoire" : nul ? "tour" : "defaite", gagne ? [60, 40, 60, 40, 160] : 0); if (gagne) confettis();
    setTimeout(() => { if (partieDm !== P) return; const t = $("dm-titre-fin"); if (t) { t.focus({ preventScroll: true }); mettreEnAvant(z); } }, 900);
  }
