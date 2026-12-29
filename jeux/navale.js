// Bataille navale : ce que le joueur voit et touche. Chargé à la demande par index.html (« Jeux chargés à la demande »), dont il partage les noms.
"use strict";

  const lienDuelBn = (code) => location.origin + location.pathname + "?navale=" + code;
  const TEMPS_BN = [[0, "Sans chrono"], [180, "3 min"], [300, "5 min"], [600, "10 min"]];
  const libNavireBn = (i) => `${BN.NAVIRES[i].nom} (${BN.NAVIRES[i].t} cases)`;
  function arreterBn() { clearTimeout(sondeBn); sondeBn = null; clearInterval(ticBn); ticBn = null; duelBn = null; etatDuelBn = null; vueBn = null; partieBn = null; }

  // depuisAmis : même règle que pour les petits chevaux (onglet allumé).
  function ouvrirNavale(depuisAmis) {
    if (typeof depuisAmis === "boolean") bnDepuisAmis = depuisAmis;
    quitterJeuPrincipal(); arreterBn();
    if (!bnOuvertTrace) { bnOuvertTrace = true; journalBn("ouverture", {}); }
    afficherEcran("navale"); rendreBnAccueil();
    if (amis.profil) { pouls(); planifierPouls(); }
  }
  const bilanBn = (b) => b.parties ? `${pluriel(b.victoires, "victoire")} sur ${b.parties}` : "pas encore joué";

  function rendreBnAccueil() {
    const ec = BN.memoire(profilDefi()), el = $("ecran-navale"), desc = { facile: "Il tire au hasard, et oublie parfois d'achever un navire.", intermediaire: "Il achève tout ce qu'il touche.", expert: "Il calcule où se cachent tes navires." };
    barreBac(false);
    el.innerHTML = `${mentionVisiteur(true)}
      <span class="mode-badge navale">Bataille navale</span><h2 class="titre-ecran" style="margin-top:4px">Coule la flotte adverse</h2>
      <p class="sous-ecran">Place tes cinq navires, puis tirez chacun votre tour. Celui qui touche un navire tire encore. Le premier qui coule toute la flotte d'en face gagne.</p>${boutonRegles("navale")}
      <div class="panel"><h2>Seul, contre le robot</h2>
        ${ec.solo ? `<div class="actions-fin" style="margin:6px 0 14px"><button class="btn primary btn-large" id="bn-reprendre">Reprendre ma partie · ${nomNiveauBn(ec.solo.niveau)}</button></div>` : ""}
        <div class="p4-niveaux">${BN.NIVEAUX.map((n, i) => `<button type="button" data-niveau="${n.id}"><span class="barres" aria-hidden="true">${[0, 1, 2].map(k => `<i class="${k <= i ? "on" : ""}"></i>`).join("")}</span><span class="txt"><b>${n.nom}</b><small>${desc[n.id]}</small></span><small class="bilan">${bilanBn(ec.bilans[n.id])}</small></button>`).join("")}</div></div>
      <div class="panel"><h2>Avec un ami</h2>
        <p class="small" style="margin:0">Un contre un, chacun sur son téléphone. Sans chrono, vous jouez quand vous voulez ; sinon, choisis de 3 à 10 minutes par joueur.</p>
        <div class="actions-fin"><div class="rang"><button class="btn btn-jaune" id="bn-creer">Créer un duel</button><button class="btn" id="bn-rejoindre">J'ai un code</button></div></div></div>
      <div id="bn-form"></div>
      ${amisActif() ? `<div class="panel" id="bn-amis" data-jeu="navale" data-salon="">${htmlAmisEnLigne("")}</div>` : ""}
      ${ec.salons.length ? `<div class="panel"><h2>Mes duels</h2>${ec.salons.slice(0, 6).map(x => `<div class="amis-ligne"><div class="qui"><strong>${esc(x.titre)}</strong><span class="small">${esc(x.code)}</span></div><button class="btn" data-duel="${esc(x.code)}">Ouvrir</button></div>`).join("")}</div>` : ""}
      <div class="panel" id="bn-regles"><h2>Les règles</h2>
        <div class="bn-parade">${BN.NAVIRES.map((n, i) => `${silhouetteBn(i)}<span>${n.nom} · ${n.t} cases</span>`).join("")}</div><ul class="bn-regles">
        <li>Chacun place <strong>cinq navires</strong> sur sa grille de 10 cases sur 10, à l'horizontale ou à la verticale : ${BN.NAVIRES.map((n, i) => i && n.nom === BN.NAVIRES[i - 1].nom ? "" : `${BN.NAVIRES.filter(x => x.nom === n.nom).length > 1 ? "deux " + n.nom.toLowerCase() + "s" : "un " + n.nom.toLowerCase()} (${n.t} cases)`).filter(Boolean).join(", ")}.</li>
        <li>Deux navires <strong>ne se touchent jamais</strong>, même par un coin.</li>
        <li>Chacun son tour, on tire sur <strong>une case</strong> de la grille adverse : « à l'eau », « touché », ou « touché-coulé » quand toutes les cases du navire sont touchées.</li>
        <li><strong>Touché ? Tu tires encore.</strong> À l'eau, c'est à l'autre.</li>
        <li>Autour d'un navire coulé, les cases sont forcément vides : elles s'éteignent toutes seules.</li>
        <li>Le premier qui coule <strong>toute la flotte</strong> adverse gagne.</li></ul></div>`;
    const rep = $("bn-reprendre"); if (rep) rep.addEventListener("click", () => lancerSoloBn(null));
    el.querySelectorAll("[data-niveau]").forEach(b => b.addEventListener("click", () => lancerSoloBn(b.dataset.niveau)));
    $("bn-creer").addEventListener("click", () => amis.profil ? choisirTempsBn(d => defierAmis([], "navale", null, d)) : formulaireBn("creer"));
    $("bn-rejoindre").addEventListener("click", () => formulaireBn("rejoindre"));
    el.querySelectorAll("[data-duel]").forEach(b => b.addEventListener("click", () => ouvrirDuelBn(b.dataset.duel)));
    const za = $("bn-amis"); if (za) brancherAmisEnLigne(za);
    brancherNav(el);
  }

  // Le temps d'un duel, choisi d'un geste avant de le créer. « suite » reçoit les secondes par joueur (0 : sans chrono).
  function choisirTempsBn(suite) {
    vueJoueur("Combien de temps ?", `<p>Au chrono, chaque joueur a ce temps pour tous ses tirs : à zéro, il perd. Il ne tourne pas pendant le placement des navires et ne démarre qu'après le premier tir de chacun.</p>`,
      TEMPS_BN.map(([d, lib], i) => [d ? `⏱ ${lib} par joueur` : "Sans chrono · chacun joue quand il veut", async () => { $("joueur-corps").querySelectorAll("button").forEach(b => { b.disabled = true; }); await suite(d); fermerJoueur(); }, i ? "" : "primary"])
        .concat([["Annuler", () => { fermerJoueur(); if (amis.choix !== null) { amis.choix = null; majVuesAmis(); } }]]));
  }

  const champPseudoBn = () => `<label class="small" for="bn-champ-pseudo">Ton pseudo (visible par ton adversaire)</label>
    <input class="champ" id="bn-champ-pseudo" maxlength="16" autocomplete="nickname" value="${esc((amis.profil && amis.profil.pseudo) || store.get("quotidien_pseudo") || "")}" placeholder="Ex. Mat" required>`;
  function formulaireBn(type) {
    const zone = $("bn-form"), creer = type === "creer"; let duree = 0;
    zone.innerHTML = `<div class="panel"><h2>${creer ? "Créer un duel" : "Rejoindre un duel"}</h2><form id="bn-form-duel">
        ${creer ? `<p class="small" style="margin:0">Temps par joueur</p><div class="bac-themes" id="bn-temps">${TEMPS_BN.map(([d, lib]) => `<button type="button" data-v="${d}" class="${d ? "" : "on"}" aria-pressed="${!d}">${lib}</button>`).join("")}</div>`
          : `<label class="small" for="bn-champ-code">Code du duel (6 caractères)</label><input class="champ" id="bn-champ-code" maxlength="6" autocapitalize="characters" autocomplete="off" placeholder="Ex. 4C59K7" style="margin-bottom:10px;text-transform:uppercase" required>`}
        ${champPseudoBn()}
        <div class="actions" style="margin-top:10px"><button class="btn primary btn-large" type="submit">${creer ? "Créer le duel" : "Rejoindre"}</button></div><p class="small" id="bn-err" role="alert" style="color:#c0392b"></p></form></div>`;
    zone.scrollIntoView({ behavior: "smooth", block: "center" });
    zone.querySelectorAll("#bn-temps button").forEach(b => b.addEventListener("click", () => { duree = Number(b.dataset.v); zone.querySelectorAll("#bn-temps button").forEach(x => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", String(x === b)); }); }));
    $("bn-form-duel").addEventListener("submit", async (ev) => {
      ev.preventDefault(); const pseudo = pseudoPropre($("bn-champ-pseudo").value); if (!pseudo) { $("bn-err").textContent = "Choisis un pseudo."; return; }
      store.set("quotidien_pseudo", pseudo); const bt = ev.target.querySelector("[type=submit]"), lib = bt.textContent; bt.disabled = true; bt.textContent = "Un instant…";
      try {
        const code = creer ? "" : $("bn-champ-code").value.toUpperCase().replace(/[^A-Z0-9]/g, "");
        const r = creer ? await API.rpc("bn_creer", { p_joueur: joueurDefi(), p_pseudo: pseudo, p_duree: duree }) : await API.rpc("bn_rejoindre", { p_code: code, p_joueur: joueurDefi(), p_pseudo: pseudo });
        if (!r || !r.ok) throw new Error(RAISONS_BN[r && r.raison] || (creer ? "Création impossible." : "Impossible de rejoindre ce duel."));
        if (creer) journalBn("salon_cree", { temps: duree }); else if (!r.deja) journalBn("salon_rejoint", {});
        assurerProfilAmis(pseudo); ouvrirDuelBn(creer ? r.code : code, creer);
      } catch (e) { $("bn-err").textContent = e.message && !/fetch|abort|network/i.test(e.message) ? e.message : "Connexion impossible. Vérifie ta connexion puis réessaie."; bt.disabled = false; bt.textContent = lib; }
    });
  }

  // ---------- Duel : salle d'attente et mises à jour ----------
  // Invitation acceptée, en bandeau ou dans une conversation : on entre avec le pseudo du profil, sans formulaire.
  async function rejoindreDuelBn(code, conv) {
    const pseudo = (amis.profil && amis.profil.pseudo) || pseudoPropre(store.get("quotidien_pseudo"));
    if (pseudo) { try { const r = await API.rpc("bn_rejoindre", { p_code: code, p_joueur: joueurDefi(), p_pseudo: pseudo }); if (r && r.ok && !r.deja) journalBn("salon_rejoint", { par: "invitation" }); } catch (e) {} }
    return ouvrirDuelBn(code, false, conv);
  }
  async function ouvrirDuelBn(code, vientDeCreer, conv) {
    bnDepuisAmis = true; quitterJeuPrincipal(); arreterBn();
    const D = duelBn = { code: String(code).toUpperCase(), vientDeCreer: !!vientDeCreer, conv: conv || null };
    afficherEcran("navale"); barreBac(false);
    $("ecran-navale").innerHTML = `<span class="mode-badge navale">Bataille navale</span><div class="panel"><span class="spin" aria-hidden="true"></span> Chargement du duel…</div>`;
    if (amis.profil) { pouls(); planifierPouls(); }
    await rafraichirDuelBn(); if (duelBn === D) planifierSondeBn();
  }
  function planifierSondeBn() {
    clearTimeout(sondeBn); if (!duelBn) return; const D = duelBn;
    sondeBn = setTimeout(async () => { if (ecranCourant === "navale" && !document.hidden) await rafraichirDuelBn(); if (duelBn === D) planifierSondeBn(); }, rythmeSonde(duelBnEnCours()));
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden && duelBn && ecranCourant === "navale") rafraichirDuelBn(); });
  async function rafraichirDuelBn() {
    const D = duelBn; if (!D || D.charge) return; D.charge = true; let g;
    try { g = await API.rpc("bn_etat", { p_code: D.code, p_joueur: joueurDefi() }); }
    catch (e) {
      if (duelBn !== D) return;
      if (!etatDuelBn) { $("ecran-navale").innerHTML = `<div class="panel"><h2>Connexion impossible</h2><p>Vérifie ta connexion, puis réessaie.</p><div class="actions-fin"><button class="btn primary btn-large" id="bn-reessayer">Réessayer</button></div></div>`; $("bn-reessayer").addEventListener("click", () => ouvrirDuelBn(D.code, D.vientDeCreer, D.conv)); }
      return;
    } finally { D.charge = false; }
    if (duelBn === D && ecranCourant === "navale") recevoirDuelBn(g);
  }
  // Une flotte tirée au hasard, navire par navire : le point de départ du placement.
  const placementBn = () => BN.lireFlotte(BN.flotteAleatoire()).navires.map(n => n.pos);
  // sur : réponse à un tir, à l'envoi de ma flotte ou à une revanche ; elle fait foi, même si le téléphone affichait autre chose.
  function recevoirDuelBn(g, sur) {
    const el = $("ecran-navale"); lienVivant(duelBn);
    if (!g || !g.existe) {
      BN.oublierSalon(profilDefi(), duelBn.code); arreterBn(); barreBac(false);
      el.innerHTML = `<div class="panel"><h2>Duel introuvable</h2><p>Ce lien ou ce code ne correspond à aucun duel. Vérifie qu'il a été copié en entier.</p><div class="actions-fin"><button class="btn primary btn-large" id="bn-retour">Retour à la bataille navale</button></div></div>`;
      $("bn-retour").addEventListener("click", () => ouvrirNavale()); return;
    }
    const p = g.partie;
    if (!p) {   // salle d'attente, ou duel dont on n'est pas joueur
      etatDuelBn = g; if (g.membre) { BN.memoriserSalon(profilDefi(), { code: g.code, titre: "Duel en attente" }); publierAvatarSiBesoin(g); }
      const a = document.activeElement, saisie = a && a.tagName === "INPUT" && el.contains(a), sig = JSON.stringify([g.membres, g.membre, g.ouvert]);
      if (sig !== vueBn && !saisie) { vueBn = sig; rendreAttenteBn(g); }
      return;
    }
    const P = partieBn, meme = P && P.mode === "duel" && P.numero === p.numero;
    // Réponse partie avant mon dernier tir, ou envoi encore en route : on garde ce qui est à l'écran.
    if (!sur && P && P.mode === "duel" && (P.envoi || p.numero < P.numero || (meme && p.tirs.length < P.tirs.length))) return;
    etatDuelBn = g; vueBn = null; publierAvatarSiBesoin(g);
    const autre = g.membres.find(m => !m.moi) || { pseudo: "Ton ami" }, phase = p.flotte ? "tirs" : p.gagnant != null ? "fin" : "placement";
    const suivi = { numero: p.numero, moi: p.mon_camp, flotte: p.flotte, tirs: p.tirs, camps: p.camps || BN.alternance(p.tirs), res: p.res || "", coules: p.coules || [], adversePret: !!p.adverse_pret, flotteAdverse: p.flotte_adverse || null,
      gagnant: p.gagnant, fin: p.fin, duree: g.duree, restes: p.restes, tourne: p.tourne, recu: performance.now(), ouvert: g.ouvert };
    if (!meme) {
      BN.memoriserSalon(profilDefi(), { code: g.code, titre: "Contre " + autre.pseudo });
      partieBn = Object.assign({ mode: "duel", envoi: false, direct: p.gagnant == null, phase, placement: phase === "placement" ? placementBn() : null, choisi: null }, suivi);
      if (p.gagnant == null) suivreXp("navale", g.code + "-" + p.numero); monterBn(); if (P && P.mode === "duel") effetCh("tour");
      return;
    }
    Object.assign(P, suivi);
    if (P.phase !== phase) { P.phase = phase; monterBn(); return; }   // ma flotte est arrivée, ou la partie a fini pendant mon placement
    rendreBn();
  }

  function rendreAttenteBn(g) {
    const el = $("ecran-navale"), hote = g.membres.find(m => m.hote) || g.membres[0], on = (id, f) => { const b = $(id); if (b) b.addEventListener("click", f); };
    const retour = `<div class="actions" style="margin-top:16px"><button class="lien-discret" id="bn-retour">${duelBn.conv ? "Retour à la conversation" : "Retour à la bataille navale"}</button></div>`;
    if (!g.membre) {
      const plein = g.membres.length >= 2;
      el.innerHTML = `${mentionVisiteur()}<span class="mode-badge navale">Bataille navale</span><h2 class="titre-ecran" style="margin-top:4px">${esc(hote.pseudo)} te défie</h2>
        <p class="sous-ecran">Le premier qui coule toute la flotte adverse gagne · ${libTempsP4(g.duree)}.</p><div class="panel">${htmlJoueurs(g.membres)}</div>
        ${!g.ouvert || plein ? `<div class="panel"><p style="margin:0">${RAISONS_BN[g.ouvert ? "complet" : "ferme"]}</p></div>` : `<div class="panel"><h2>Relever le défi</h2><form id="bn-form-rejoindre">${champPseudoBn()}
          <div class="actions" style="margin-top:10px"><button class="btn primary btn-large" type="submit">Jouer</button></div><p class="small" id="bn-err" role="alert" style="color:#c0392b"></p></form></div>`}${retour}`;
      const f = $("bn-form-rejoindre"); if (f) f.addEventListener("submit", async (ev) => {
        ev.preventDefault(); const pseudo = pseudoPropre($("bn-champ-pseudo").value); if (!pseudo) return; store.set("quotidien_pseudo", pseudo); const bt = f.querySelector("button"); bt.disabled = true;
        try { const r = await API.rpc("bn_rejoindre", { p_code: g.code, p_joueur: joueurDefi(), p_pseudo: pseudo }); if (!r || !r.ok) { $("bn-err").textContent = RAISONS_BN[r && r.raison] || "Impossible de rejoindre."; bt.disabled = false; return; }
          journalBn("salon_rejoint", {}); assurerProfilAmis(pseudo); vueBn = null; if (document.activeElement) document.activeElement.blur(); rafraichirDuelBn();
        } catch (e) { $("bn-err").textContent = "Connexion impossible."; bt.disabled = false; }
      });
      on("bn-retour", quitterDuelBn); return;
    }
    el.innerHTML = `${mentionVisiteur()}<span class="mode-badge navale">Bataille navale</span><h2 class="titre-ecran" style="margin-top:4px">${g.ouvert ? "En attente de ton adversaire" : "Ce duel est fermé"}</h2>
      <p class="sous-ecran">Code <strong id="bn-code">${esc(g.code)}</strong> · ${libTempsP4(g.duree)}</p>
      ${g.ouvert ? `${htmlAPrevenir(g.code)}<div class="panel"><p style="margin:0"><span class="spin" aria-hidden="true" style="border-top-color:var(--c1e)"></span> ${duelBn.conv ? "Le duel est dans la conversation : le premier qui le rejoint joue contre toi." : "Dès qu'un ami rejoint, chacun place sa flotte."}</p>
        <p class="small" style="margin:6px 0 0">Tu peux quitter cet écran : ${g.duree ? "le chrono ne démarre qu'après le premier tir de chacun." : "la partie t'attend."}</p>${g.duree ? "" : htmlNotifAttente()}
        <details ${duelBn.conv ? "" : "open"} style="margin-top:10px"><summary class="small pli">Inviter par un lien</summary>
          <div class="linkbox" style="margin-top:8px"><input readonly value="${lienDuelBn(g.code)}" aria-label="Lien du duel"><button class="btn" data-copie>Copier</button></div>
          <div class="actions" style="margin-top:8px"><button class="btn btn-large" id="bn-partager">Partager l'invitation</button></div><p class="small lien-partage hidden" id="bn-copie-ok">Invitation copiée : colle-la dans une conversation.</p></details></div>
      ${amisActif() && !duelBn.conv ? `<div class="panel" id="bn-amis" data-jeu="navale" data-salon="${esc(g.code)}">${htmlAmisEnLigne(g.code)}</div>` : ""}` : ""}${retour}`;
    const partager = () => inviterParMessage("navale", (g.membres.find(m => m.moi) || hote).pseudo, g.code, lienDuelBn(g.code), "bn-copie-ok", rythmeInvit(g.duree));
    on("bn-partager", partager); brancherAPrevenir(partager); on("bn-retour", quitterDuelBn);
    const za = $("bn-amis"); if (za) brancherAmisEnLigne(za);
    brancherCopie(el);
  }

  // ---------- Seul, contre le robot ----------
  // niveau null : reprendre la partie gardée sur l'appareil. Sinon on place d'abord sa flotte ; on commence une partie sur deux.
  function lancerSoloBn(niveau) {
    arreterBn(); debloquerSonCh();
    const ec = BN.memoire(profilDefi()), s = ec.solo;
    if (!niveau) { if (!s) return rendreBnAccueil();
      partieBn = { mode: "solo", phase: "tirs", flotte: s.flotte, robot: s.robot, tirs: s.tirs, camps: s.camps, niveau: s.niveau, moi: s.moi, gagnant: null, fin: null, direct: true };
      BN.garderSolo(profilDefi(), { flotte: s.flotte, robot: s.robot, tirs: s.tirs, camps: s.camps, niveau: s.niveau, moi: s.moi }); monterBn(); return tourRobotBn(); }
    partieBn = { mode: "solo", phase: "placement", placement: placementBn(), choisi: null, niveau, moi: quiCommence("navale", 2), tirs: "", camps: "0", gagnant: null, fin: null, direct: true };
    monterBn();
  }
  // Le robot ne connaît que ses propres tirs et leurs résultats (lectureBn().ses) : jamais ma flotte.
  async function tourRobotBn() {
    const P = partieBn; if (!P || P.mode !== "solo" || P.phase !== "tirs" || P.gagnant != null) return; const L = lectureBn(); if (L.camp === P.moi) return;
    const tirs = P.tirs; rendreBn(); await pauseCh(P.vueMoi ? 850 : VUE_MOI_BN + 450);   // le temps de lire mon tir, puis de voir ma flotte arriver en grand
    if (partieBn !== P || P.tirs !== tirs) return;
    const x = BN.choisir(BN.connaissance(L.ses.cases, L.ses.res, L.ses.coules), P.niveau); if (x != null) tirSoloBn(x);
  }
  function tirSoloBn(x) {
    const P = partieBn, camp = BN.auTour(P.camps); P.tirs += BN.codeCase(x);
    P.camps += BN.suivant(camp, BN.subir(camp === P.moi ? P.robot : P.flotte, BN.casesTirs(P.tirs, P.camps, camp)).res.slice(-1)); const L = lectureBn();
    if (L.gagnant === null) BN.garderSolo(profilDefi(), { flotte: P.flotte, robot: P.robot, tirs: P.tirs, camps: P.camps, niveau: P.niveau, moi: P.moi });
    else { P.gagnant = L.gagnant; const gagne = P.gagnant === P.moi; BN.enregistrerPartie(profilDefi(), P.niveau, gagne ? "gagne" : "perdu"); journalBn("solo_fin", { niveau: P.niveau, gagne, tirs: L.mes.cases.length }); }
    rendreBn(); if (L.gagnant === null) tourRobotBn();
  }

  // ---------- Placement de la flotte ----------
  // Pose le navire i, proue en (c, l) ; ramené dans la grille s'il dépasse. Faux (et rien ne bouge) s'il touche un autre navire.
  function poserBn(i, c, l, sens) {
    const P = partieBn, max = BN.COTE - BN.NAVIRES[i].t;
    c = Math.max(0, Math.min(c, sens === "h" ? max : BN.COTE - 1)); l = Math.max(0, Math.min(l, sens === "v" ? max : BN.COTE - 1));
    const essai = P.placement.slice(); essai[i] = "" + c + l + sens; if (!BN.lirePlacement(essai)) return false;
    P.placement = essai; return true;
  }
  // Tourne le navire i autour de sa case k (celle qu'on a touchée) ; s'il n'y a pas la place, autour d'une autre de ses cases.
  function pivoterBn(i, k) {
    const pos = partieBn.placement[i], c = Number(pos[0]), l = Number(pos[1]), h = pos[2] === "h";
    for (const j of [k || 0].concat(Array.from({ length: BN.NAVIRES[i].t }, (_, n) => n))) if (poserBn(i, h ? c + j : c - j, h ? l - j : l + j, h ? "v" : "h")) return true;
    return false;
  }
  function toucherPlacementBn(x) {
    const P = partieBn; if (!P || P.phase !== "placement" || P.envoi) return; const F = BN.lirePlacement(P.placement), i = F.grille[x]; P.msg = "";
    if (i >= 0 && P.choisi === i) { if (pivoterBn(i, F.navires[i].cases.indexOf(x))) effetCh("pas"); else P.msg = "Pas la place de le tourner ici : deux navires ne se touchent jamais."; }
    else if (i >= 0) P.choisi = i;
    else if (P.choisi == null) P.msg = "Touche d'abord un navire, puis la case où le mettre.";
    else if (poserBn(P.choisi, x % BN.COTE, Math.floor(x / BN.COTE), P.placement[P.choisi][2])) effetCh("pas");
    else P.msg = "Trop près d'un autre navire : il faut au moins une case d'écart.";
    rendreBn();
  }
  function brancherPlacementBn() {
    const z = $("bn-pose"); let G = null, glisse = 0;
    const caseSous = (ev) => { const a = z.querySelector('[data-x="0"]').getBoundingClientRect(), b = z.querySelector('[data-x="99"]').getBoundingClientRect(), borne = (v) => Math.max(0, Math.min(BN.COTE - 1, Math.floor(v)));
      return [borne((ev.clientX - a.left) / (b.right - a.left) * BN.COTE), borne((ev.clientY - a.top) / (b.bottom - a.top) * BN.COTE)]; };
    z.addEventListener("click", (ev) => { const b = ev.target.closest("[data-x]"); if (!b || Date.now() - glisse < 400) return; debloquerSonCh(); toucherPlacementBn(Number(b.dataset.x)); });
    // Glisser un navire : il suit le doigt de case en case, et reste où il était quand la case visée est trop près d'un autre.
    z.addEventListener("pointerdown", (ev) => { const P = partieBn, b = ev.target.closest("[data-x]"); G = null; if (!b || !P || P.phase !== "placement" || P.envoi) return;
      const x = Number(b.dataset.x), F = BN.lirePlacement(P.placement), i = F.grille[x]; if (i >= 0) G = { i, k: F.navires[i].cases.indexOf(x), x, id: ev.pointerId, bouge: false }; });
    z.addEventListener("pointermove", (ev) => { const P = partieBn; if (!G || ev.pointerId !== G.id || !P || P.phase !== "placement" || P.envoi) return;
      if (ev.pointerType === "mouse" && !(ev.buttons & 1)) { G = null; return; }
      const [c, l] = caseSous(ev), x = l * BN.COTE + c; if (x === G.x) return; G.x = x; G.bouge = true; P.choisi = G.i; P.msg = "";
      const s = P.placement[G.i][2]; poserBn(G.i, s === "h" ? c - G.k : c, s === "h" ? l : l - G.k, s); rendreBn(); });
    const lacher = (ev) => { if (G && ev.pointerId === G.id) { if (G.bouge) glisse = Date.now(); G = null; } };
    z.addEventListener("pointerup", lacher); z.addEventListener("pointercancel", lacher);
    document.querySelectorAll("#bn-navires [data-navire]").forEach(b => b.addEventListener("click", () => { const P = partieBn, i = Number(b.dataset.navire); if (P.envoi) return; P.choisi = P.choisi === i ? null : i; P.msg = ""; rendreBn(); }));
    $("bn-melanger").addEventListener("click", () => { const P = partieBn; if (P.envoi) return; debloquerSonCh(); P.placement = placementBn(); P.choisi = null; P.msg = ""; effetCh("de"); rendreBn(); });
    $("bn-pivoter").addEventListener("click", () => { const P = partieBn; if (P.envoi || P.choisi == null) return; debloquerSonCh(); P.msg = pivoterBn(P.choisi) ? "" : "Pas la place de le tourner ici : deux navires ne se touchent jamais."; rendreBn(); });
    $("bn-pret").addEventListener("click", validerFlotteBn);
  }
  function peindrePlacementBn() {
    const P = partieBn, F = BN.lirePlacement(P.placement), z = $("bn-pose"); if (!z || !F) return;
    const halo = new Set();
    // Navire choisi : on montre où il ne peut pas aller (les cases qui touchent les autres navires).
    if (P.choisi != null) F.navires.forEach(n => { if (n.i !== P.choisi) n.cases.forEach(x => BN.VOISINES[x].forEach(v => { if (F.grille[v] < 0) halo.add(v); })); });
    calqueBn("bn-pose", F.navires.map(n => ({ i: n.i, pos: n.pos, classe: n.i === P.choisi ? "choisi" : "" })));
    z.querySelectorAll("[data-x]").forEach(b => { const x = Number(b.dataset.x), i = F.grille[x], c = i >= 0 ? "nav" : halo.has(x) ? "halo" : ""; if (b.className !== c) b.className = c;
      const lab = `${BN.nomCase(x)} : ${i >= 0 ? libNavireBn(i) + (i === P.choisi ? ", choisi" : "") : "eau"}`; if (b.getAttribute("aria-label") !== lab) b.setAttribute("aria-label", lab); });
    document.querySelectorAll("#bn-navires [data-navire]").forEach(b => { const on = Number(b.dataset.navire) === P.choisi; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); });
    $("bn-pivoter").disabled = P.choisi == null || !!P.envoi; $("bn-melanger").disabled = !!P.envoi;
  }
  async function validerFlotteBn() {
    const P = partieBn; if (!P || P.phase !== "placement" || P.envoi) return; const flotte = P.placement.join(""); if (!BN.lireFlotte(flotte)) return; debloquerSonCh();
    if (P.mode === "solo") {
      Object.assign(P, { phase: "tirs", flotte, robot: BN.flotteAleatoire(), tirs: "", camps: "0" });
      BN.garderSolo(profilDefi(), { flotte, robot: P.robot, tirs: "", camps: "0", niveau: P.niveau, moi: P.moi }); journalBn("solo_debut", { niveau: P.niveau });
      effetCh("tour"); monterBn(); return tourRobotBn();
    }
    if (!P.ouvert) return; P.envoi = true; rendreBn(); let r = null;
    for (let essai = 0; essai < 3 && !r && partieBn === P; essai++) { if (essai) await pauseCh(700 * essai); try { r = await API.rpc("bn_placer", { p_code: duelBn.code, p_joueur: joueurDefi(), p_partie: P.numero, p_flotte: flotte }); } catch (e) {} }
    if (partieBn !== P) return; P.envoi = false;
    if (r && r.salon) { if (!r.ok && (r.raison === "flotte" || r.raison === "ferme")) toastNav(RAISONS_BN[r.raison]); else if (r.ok) effetCh("tour"); return recevoirDuelBn(r.salon, true); }
    rendreBn(); toastNav(r ? RAISONS_BN[r.raison] || "Action impossible." : "Connexion impossible : ta flotte n'est pas partie."); if (r) rafraichirDuelBn();
  }

  // ---------- Bruitages ----------
  // Fabriqués par le navigateur comme ceux des autres jeux (aucun fichier son, même réglage « Bruitages » du bouton Son),
  // mais avec du souffle (un bruit blanc filtré) en plus des notes : un « plouf » quand le tir tombe à l'eau, un choc sourd
  // quand un navire est touché, une explosion quand il coule. volume : 1 pour mes tirs, moins pour ceux que je reçois.
  let bruitBn = null;
  function effetBn(nom, vibration, volume) {
    if (vibration) vibrer(vibration);
    try {
      const A = ctxSonCh, k = volume || 1; if (!sonChActif() || !A || A.state !== "running") return;
      if (!bruitBn || bruitBn.sampleRate !== A.sampleRate) { bruitBn = A.createBuffer(1, Math.floor(A.sampleRate * 1.5), A.sampleRate); const d = bruitBn.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
      const t0 = A.currentTime + 0.01;
      const enveloppe = (g, d, l, v) => { g.gain.setValueAtTime(0.0001, t0 + d); g.gain.exponentialRampToValueAtTime(v * k, t0 + d + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + l); g.connect(A.destination); };
      // Un souffle : du bruit passé dans un filtre dont la hauteur glisse de f0 à f1 (départ d, durée l, volume v).
      const souffle = (type, f0, f1, d, l, v, q) => { const s = A.createBufferSource(), f = A.createBiquadFilter(), g = A.createGain(); s.buffer = bruitBn; f.type = type; f.Q.value = q || 1;
        f.frequency.setValueAtTime(f0, t0 + d); f.frequency.exponentialRampToValueAtTime(f1, t0 + d + l); enveloppe(g, d, l, v); s.connect(f); f.connect(g); s.start(t0 + d, Math.random() * 0.4); s.stop(t0 + d + l + 0.05); };
      // Une note qui glisse de f0 à f1.
      const note = (forme, f0, f1, d, l, v) => { const o = A.createOscillator(), g = A.createGain(); o.type = forme; o.frequency.setValueAtTime(f0, t0 + d); o.frequency.exponentialRampToValueAtTime(f1, t0 + d + l);
        enveloppe(g, d, l, v); o.connect(g); o.start(t0 + d); o.stop(t0 + d + l + 0.05); };
      if (nom === "eau") { note("sine", 560, 150, 0, .17, .14); souffle("bandpass", 2600, 500, .04, .4, .24, .8); souffle("highpass", 5200, 2600, .1, .3, .05); }   // plouf : la goutte, puis l'éclaboussure
      else if (nom === "touche") { souffle("lowpass", 1900, 280, 0, .24, .32); note("square", 190, 58, 0, .2, .11); note("triangle", 920, 400, 0, .09, .08); }   // choc sourd, un peu métallique
      else { souffle("lowpass", 1500, 80, 0, .95, .4); note("sine", 130, 32, 0, .8, .28); note("sawtooth", 240, 48, 0, .3, .09); souffle("bandpass", 3200, 650, .18, .6, .09, .7); }   // explosion : un grave qui roule, puis les débris
    } catch (e) {}
  }

  // ---------- Les deux grilles ----------
  const autreBn = () => partieBn.mode === "solo" ? { pseudo: "Le robot", robot: true, en_ligne: true } : etatDuelBn.membres.find(m => !m.moi) || { pseudo: "Ton ami" };
  // Ce que chacun a tiré et obtenu. mes : mes tirs sur la flotte d'en face ; ses : les siens sur la mienne.
  // Seul, tout se calcule ici. En duel, le résultat de mes tirs vient du serveur (je ne connais pas la flotte adverse).
  function lectureBn() {
    const P = partieBn, n = P.tirs.length / 2;
    if (P.mode === "solo") { const e = BN.lire(P.moi ? P.robot : P.flotte, P.moi ? P.flotte : P.robot, P.tirs, P.camps), de = (c) => ({ cases: e.cases[c], res: e.res[c], coules: e.coules[c] });
      return { n, camp: e.camp, gagnant: e.gagnant, mes: de(P.moi), ses: de(1 - P.moi) }; }
    const ses = BN.casesTirs(P.tirs, P.camps, 1 - P.moi), s = BN.subir(P.flotte, ses) || { res: "", coules: [] };
    return { n, camp: BN.auTour(P.camps), gagnant: P.gagnant, mes: { cases: BN.casesTirs(P.tirs, P.camps, P.moi), res: P.res, coules: P.coules }, ses: { cases: ses, res: s.res, coules: s.coules } };
  }
  // Une grille et ses repères (A à J, 1 à 10) : des boutons (grille où l'on agit) ou de simples cases (ma flotte pendant les tirs).
  const grilleBn = (id, agir, classe) => `<div class="bn-grille${classe ? " " + classe : ""}" id="${id}"><div class="bn-reps haut" aria-hidden="true">${[...BN.LETTRES].map(l => `<span>${l}</span>`).join("")}</div>
    <div class="bn-reps cote" aria-hidden="true">${Array.from({ length: BN.COTE }, (_, l) => `<span>${l + 1}</span>`).join("")}</div><div class="bn-cases">${
    Array.from({ length: BN.CASES }, (_, x) => agir ? `<button type="button" data-x="${x}"></button>` : `<i data-x="${x}"></i>`).join("")}<div class="bn-navires" id="${id}-navires"></div></div></div>`;
  // Le dessin d'un navire vu du dessus, proue à gauche (debout : proue en haut). Une case vaut 100 unités. Chaque type a sa
  // silhouette : le porte-avions et sa piste, le croiseur à trois tourelles, le contre-torpilleur à deux, le petit torpilleur.
  // Les couleurs viennent du CSS (--coque, --bord, --pont…) : le même dessin sert à flot, choisi ou coulé.
  function dessinNavireBn(i, debout) {
    const t = BN.NAVIRES[i].t, L = t * 100, T = `stroke="var(--trait)" stroke-width="4" stroke-linejoin="round"`;
    const coque = (nez) => `M8,50 Q${nez},20 ${nez + 46},20 L${L - 24},20 Q${L - 8},20 ${L - 8},36 L${L - 8},64 Q${L - 8},80 ${L - 24},80 L${nez + 46},80 Q${nez},80 8,50 Z`;
    const tourelle = (cx, sens, r) => `<path d="M${cx},45 h${sens * (r + 13)} M${cx},55 h${sens * (r + 13)}" stroke="var(--trait)" stroke-width="5" stroke-linecap="round"/><circle cx="${cx}" cy="50" r="${r}" fill="var(--detail)" ${T}/>`;
    const bloc = (x, l, h) => `<rect x="${x}" y="${50 - h / 2}" width="${l}" height="${h}" rx="7" fill="var(--pont)" ${T}/>`;
    const cheminee = (cx, r) => `<circle cx="${cx}" cy="50" r="${r}" fill="var(--trait)"/><circle cx="${cx}" cy="50" r="${r - 5}" fill="var(--detail)"/>`;
    const d = coque(t === 5 ? 12 : 30);
    const pont = t === 5 ? `<rect x="76" y="31" width="${L - 112}" height="38" rx="8" fill="var(--piste)"/><path d="M104,50 H${L - 64}" stroke="#fff" stroke-width="5" stroke-dasharray="24 18" stroke-linecap="round"/>
        <path d="M88,37 v26 M${L - 48},37 v26" stroke="var(--c0)" stroke-width="6" stroke-linecap="round"/><rect x="286" y="13" width="78" height="21" rx="6" fill="var(--pont)" ${T}/><circle cx="346" cy="23.5" r="5" fill="var(--trait)"/>`
      : t === 4 ? tourelle(96, -1, 12) + tourelle(134, -1, 12) + bloc(166, 106, 36) + `<rect x="178" y="40" width="34" height="20" rx="4" fill="var(--detail)"/>` + cheminee(246, 11) + tourelle(314, 1, 12)
      : t === 3 ? tourelle(92, -1, 11) + bloc(122, 80, 34) + `<rect x="132" y="41" width="24" height="18" rx="4" fill="var(--detail)"/>` + cheminee(180, 10) + tourelle(236, 1, 11)
      : tourelle(80, -1, 9) + bloc(102, 56, 30) + `<rect x="110" y="42" width="16" height="16" rx="4" fill="var(--detail)"/>`;
    const corps = `<path d="${d}" transform="translate(${debout ? "7,0" : "0,7"})" fill="var(--bord)" ${T}/><path d="${d}" fill="var(--coque)" ${T}/>${t === 5 ? "" : `<path d="M${L - 36},23 v54" stroke="var(--bande)" stroke-width="9"/>`}${pont}`;
    return `<svg viewBox="0 0 ${debout ? `100 ${L}` : `${L} 100`}" preserveAspectRatio="none" aria-hidden="true" focusable="false">${debout ? `<g transform="translate(100,0) rotate(90)">${corps}</g>` : corps}</svg>`;
  }
  const silhouetteBn = (i) => `<span class="bn-coque" aria-hidden="true" style="aspect-ratio:${BN.NAVIRES[i].t}/1">${dessinNavireBn(i, false)}</span>`;
  // Pose les navires d'une liste ({ i, pos, classe }) sur le calque d'une grille. Chaque navire garde son élément d'un
  // dessin à l'autre : pendant le placement, il glisse d'une case à la suivante.
  function calqueBn(id, liste) {
    const z = $(id + "-navires"); if (!z) return; const vus = new Set();
    liste.forEach(n => { vus.add(String(n.i)); let e = z.querySelector(`[data-n="${n.i}"]`); if (!e) { e = document.createElement("div"); e.dataset.n = n.i; z.appendChild(e); }
      const c = Number(n.pos[0]), l = Number(n.pos[1]), s = n.pos[2], t = BN.NAVIRES[n.i].t, classe = `bn-navire${n.classe ? " " + n.classe : ""}`;
      const style = `left:${c * 10}%;top:${l * 10}%;width:${(s === "h" ? t : 1) * 10}%;height:${(s === "v" ? t : 1) * 10}%`;
      if (e.dataset.s !== s) { e.dataset.s = s; e.innerHTML = dessinNavireBn(n.i, s === "v"); } if (e.className !== classe) e.className = classe; if (e.getAttribute("style") !== style) e.setAttribute("style", style); });
    z.querySelectorAll("[data-n]").forEach(e => { if (!vus.has(e.dataset.n)) e.remove(); });
  }
  function monterBn() {
    const P = partieBn, el = $("ecran-navale"); barreBac(true); P.clos = false; P.enRoute = null; P.msg = ""; clearTimeout(vueTempsBn); P.vueCle = null; P.vueMoi = false;
    const entete = `<div class="ch-entete"><span class="mode-badge navale">${P.mode === "solo" ? `Robot · ${nomNiveauBn(P.niveau)}` : `Duel · partie ${P.numero}`}</span><span class="ch-entete-actions"><button class="btn-rouge" id="bn-quitter">Quitter</button></span></div>
      <div class="ch-joueurs" id="bn-joueurs"></div>`;
    el.innerHTML = P.phase === "placement" ? `${entete}<h2 class="titre-ecran" style="margin-top:6px">Place ta flotte</h2>
      <p class="sous-ecran" style="margin-bottom:8px">Glisse un navire, ou touche-le puis touche la case où le mettre. Touche-le encore pour le tourner. Deux navires ne se touchent jamais, même par un coin.</p>
      <div class="bn-plateau">${grilleBn("bn-pose", true, "pose")}</div><p class="bn-msg" id="bn-msg" role="status" aria-live="polite"></p>
      <div class="panel" style="margin-top:4px"><div class="bac-themes" id="bn-navires" style="margin-top:0">${BN.NAVIRES.map((n, i) => `<button type="button" data-navire="${i}" aria-pressed="false">${n.nom} · ${n.t}</button>`).join("")}</div>
        <div class="actions-fin" style="margin-top:10px"><div class="rang"><button class="btn" id="bn-melanger">🔀 Mélanger</button><button class="btn" id="bn-pivoter">↻ Tourner</button></div>
        <button class="btn primary btn-large" id="bn-pret">Flotte prête : à l'attaque !</button></div></div>`
      : P.phase === "fin" ? `${entete}<div id="bn-fin"></div>`
      : `${entete}<p class="bn-msg" id="bn-msg" role="status" aria-live="polite"></p><div id="bn-fin"></div>
      <div class="bn-scene" id="bn-scene"><div class="bn-plateau" id="bn-plateau"><div class="bn-titre"><b>Flotte adverse</b><span id="bn-compte"></span></div>${grilleBn("bn-cible", true)}</div>
        <div class="bn-plateau" id="bn-plateau-moi"><div class="bn-titre"><b>Ma flotte</b><span id="bn-compte-moi"></span></div>${grilleBn("bn-moi", false)}</div>
        <div class="bn-liste"><h3>À couler</h3><ul id="bn-adv"></ul></div></div>`;
    $("bn-quitter").addEventListener("click", () => demanderQuitter(partieAQuitter() ? null : partieBn.mode === "duel" ? quitterDuelBn : () => ouvrirNavale()));
    clearInterval(ticBn); ticBn = P.duree || P.mode === "duel" ? setInterval(() => { horlogesBn(); if (duelBn && partieBn) veillerLien(duelBn, partieBn.gagnant == null && ecranCourant === "navale", "bn-msg"); }, 200) : null;
    if (P.phase === "placement") brancherPlacementBn();
    else if (P.phase === "tirs") {
      brancherTirsBn(); P.vu = P.tirs.length / 2;
      // En arrivant : si l'autre vient de tirer, ses tirs d'abord, en grand ; puis la grille où je tire.
      const n = P.vu; P.vueMoi = P.gagnant == null && n > 0 && (BN.auTour(P.camps) !== P.moi || Number(P.camps[n - 1]) !== P.moi); $("bn-scene").classList.toggle("vue-moi", P.vueMoi);
    }
    rendreBn(); window.scrollTo(0, 0);
  }
  // [moi, l'autre] : qui a déjà tiré ? Le chrono part quand les deux l'ont fait. « camps » se termine par celui dont c'est le tour.
  const dejaJoueBn = () => { const P = partieBn, ont = P.camps.slice(0, P.tirs.length / 2); return [P.moi, 1 - P.moi].map(c => ont.includes(String(c))); };
  function texteQuitterBn() { return texteQuitterDuel(partieBn.duree && partieBn.phase === "tirs", dejaJoueBn(), autreBn().pseudo); }
  function horlogesBn() {
    const P = partieBn; if (!P || !P.restes) return;
    [0, 1].forEach(c => { const z = $("bn-h" + c); if (!z) return; const r = resteBn(c), txt = tempsP4(r); if (z.textContent !== txt) z.textContent = txt; z.classList.toggle("urgent", r < 20000); });
    // À zéro, c'est le serveur qui tranche : on lui demande tout de suite.
    if (P.gagnant == null && P.tourne && !P.envoi && !resteBn(BN.auTour(P.camps)) && Date.now() - (P.verifie || 0) > 800) { P.verifie = Date.now(); rafraichirDuelBn(); }
  }
  function rendreBn() {
    const P = partieBn; if (!P || !$("bn-joueurs")) return;
    const solo = P.mode === "solo", pose = P.phase === "placement", fini = P.gagnant != null, a = autreBn(), moi = solo ? { pseudo: "Toi", moi: true } : etatDuelBn.membres.find(m => m.moi);
    const L = P.phase === "tirs" ? lectureBn() : null, pret = !!L && (solo || P.adversePret), enJeu = pret && !fini;
    const sous = (x) => pret ? `${BN.NAVIRES.length - (x.moi ? L.ses : L.mes).coules.length}/${BN.NAVIRES.length} à flot${solo || x.moi || x.en_ligne ? "" : " · absent"}`
      : fini ? "" : x.moi ? (pose ? "place ta flotte" : "flotte prête ✓") : x.robot ? nomNiveauBn(P.niveau) : `${P.adversePret ? "flotte prête ✓" : "place sa flotte…"}${x.en_ligne ? "" : " · absent"}`;
    const carte = (x, camp, coul) => `<div class="ch-joueur ${coul}${enJeu && L.camp === camp ? " actif" : ""}${x.en_ligne || x.moi ? "" : " absent"}"><span class="ch-perso">${x.robot ? `<span class="ch-robot" aria-hidden="true">🤖</span>` : htmlAvatarJoueur(x, 30, camp)}</span>
      <span class="txt"><b>${esc(x.pseudo)}</b><small>${P.duree ? `<span class="p4-horloge" id="bn-h${camp}" aria-label="Temps restant"></span> ` : ""}${sous(x)}</small></span>${solo ? "" : htmlScore(x)}</div>`;
    const html = carte(moi, P.moi, "p2") + carte(a, 1 - P.moi, "p0"), zj = $("bn-joueurs"); if (zj.dataset.sig !== html) { zj.dataset.sig = html; zj.innerHTML = html; }
    horlogesBn();
    const dire = (msg) => { const zm = $("bn-msg"); if (!zm) return; if (zm.textContent !== msg) zm.textContent = msg; zm.classList.toggle("hidden", !msg); };
    if (P.phase === "fin") return finBn();
    if (pose) {
      peindrePlacementBn(); $("bn-pret").disabled = !!P.envoi || (!solo && !P.ouvert);
      return dire(!solo && !P.ouvert ? "Ce duel est fermé." : P.envoi ? "Envoi de ta flotte…" : P.msg || (P.choisi != null ? `${libNavireBn(P.choisi)} : touche la case où le mettre, ou touche-le pour le tourner.` : "Touche un navire pour le choisir, ou glisse-le."));
    }
    // Le dernier tir de la partie : qui, où, et ce qu'il a donné.
    const der = L.n ? (() => { const camp = Number(P.camps[L.n - 1]), q = camp === P.moi ? L.mes : L.ses, j = q.cases.length - 1, r = q.res[j];
      return r ? { camp, x: q.cases[j], r, navire: r === "c" ? q.coules[q.coules.length - 1].i : null } : null; })() : null;
    // La salve de l'autre : ses tirs à la suite, la dernière fois qu'il a eu la main (il rejoue tant qu'il touche). Elle
    // reste entourée jusqu'à la suivante.
    const lui = 1 - P.moi, tireurs = P.camps.slice(0, L.n), nSalve = (tireurs.slice(0, tireurs.lastIndexOf(lui) + 1).match(new RegExp(lui + "+$")) || [""])[0].length;
    const salve = nSalve ? L.ses.cases.slice(-nSalve) : [], neufs = L.n > P.vu ? tireurs.slice(P.vu).split(lui).length - 1 : 0;
    const k = BN.connaissance(L.mes.cases, L.mes.res, L.mes.coules), aMoi = pret && monTourBn(), F = BN.lireFlotte(P.flotte);
    // Grille adverse : ce que mes tirs ont appris ; à la fin, les navires qui restaient à flot apparaissent.
    const flotteAdv = fini ? (solo ? P.robot : P.flotteAdverse) : null;
    calqueBn("bn-cible", L.mes.coules.map(n => ({ i: n.i, pos: n.pos, classe: "epave" })).concat(flotteAdv ? BN.lireFlotte(flotteAdv).navires.filter(n => !L.mes.coules.some(c => c.i === n.i)).map(n => ({ i: n.i, pos: n.pos, classe: "revele" })) : []));
    const ETATS = ["pas encore visée", "à l'eau", "touché", "coulé", "vide, à côté d'un navire coulé"];
    $("bn-cible").querySelectorAll("[data-x]").forEach(b => { const x = Number(b.dataset.x), e = k.etats[x];
      let c = ["", "eau", "touche", "coule", "eteinte"][e];
      if (x === P.enRoute) c += " route"; if (der && der.camp === P.moi && der.x === x) c += " dernier";
      c = c.trim(); if (b.className !== c) b.className = c; const non = !aMoi || P.vueMoi || e !== 0; if (b.disabled !== non) b.disabled = non;
      const lab = `${BN.nomCase(x)} : ${ETATS[e]}`; if (b.getAttribute("aria-label") !== lab) b.setAttribute("aria-label", lab); });
    // Ma flotte : mes navires, et les tirs reçus.
    const subi = {}, auFond = new Set(L.ses.coules.map(n => n.i)); L.ses.cases.forEach((x, j) => { subi[x] = L.ses.res[j]; });
    calqueBn("bn-moi", F.navires.map(n => ({ i: n.i, pos: n.pos, classe: auFond.has(n.i) ? "epave" : "" })));
    $("bn-moi").querySelectorAll("[data-x]").forEach(b => { const x = Number(b.dataset.x); let c = "";
      if (subi[x]) c = subi[x] === "e" ? "eau" : auFond.has(F.grille[x]) ? "coule" : "touche";
      // Plusieurs tirs d'un coup (le téléphone n'avait pas encore l'état à jour) : ils tombent l'un après l'autre.
      const rang = salve.indexOf(x); if (rang >= 0) { c += " dernier"; const d = Math.max(0, rang - (nSalve - neufs)) * SALVE_BN + "ms"; if (neufs && b.style.getPropertyValue("--d") !== d) b.style.setProperty("--d", d); }
      c = c.trim(); if (b.className !== c) b.className = c; });
    $("bn-plateau").classList.toggle("a-toi", aMoi && !P.vueMoi);
    const texte = (id, t) => { const z = $(id); if (z.textContent !== t) z.textContent = t; };
    texte("bn-compte", k.restants.length ? `${pluriel(k.restants.length, "navire")} à couler` : "flotte coulée"); texte("bn-compte-moi", `${BN.NAVIRES.length - L.ses.coules.length}/${BN.NAVIRES.length} à flot`);
    const liste = BN.NAVIRES.map((n, i) => { const c = L.mes.coules.some(q => q.i === i); return `<li class="${c ? "coule" : ""}">${silhouetteBn(i)}<span>${n.nom}${c ? " · coulé" : ""}</span></li>`; }).join(""), zl = $("bn-adv");
    if (zl.dataset.sig !== liste) { zl.dataset.sig = liste; zl.innerHTML = liste; }
    // Le message : le résultat du dernier tir, comme on l'annonce à voix haute, puis à qui de jouer.
    const nomA = solo ? "Le robot" : a.pseudo, mien = der && der.camp !== P.moi ? BN.NAVIRES[F.grille[der.x]] : null, nTouches = nSalve - (der && der.r === "e" ? 1 : 0);
    const vu = !der ? "" : der.camp === P.moi ? `${BN.nomCase(der.x)} : ${der.r === "e" ? "à l'eau." : der.r === "t" ? "touché !" : `touché-coulé ! ${libNavireBn(der.navire)}.`} `
      : nTouches && der.r === "e" ? `${nomA} touche ${nTouches > 1 ? `${nTouches} fois` : "une fois"} (${salve.slice(0, nTouches).slice(-4).map(BN.nomCase).join(", ")}), puis tire à l'eau en ${BN.nomCase(der.x)}. `
      : `${nomA} tire en ${BN.nomCase(der.x)} : ${der.r === "e" ? "à l'eau." : `ton ${mien.nom.toLowerCase()} est ${der.r === "t" ? "touché" : "coulé"}.`} `;
    const depart = P.duree && !P.tourne && (aMoi || a.en_ligne) && !(tireurs.includes("0") && tireurs.includes("1")) ? " Le chrono part après le premier tir de chacun." : "";
    dire(fini ? "" : !solo && !P.ouvert ? "Ce duel est fermé." : !pret ? `Ta flotte est en place. ${a.pseudo} place encore la sienne…${a.en_ligne ? "" : " Tu peux quitter : la partie t'attend."}`
      : P.envoi ? `Tir en ${BN.nomCase(P.enRoute)}…` : aMoi ? `${vu}${der && der.camp === P.moi ? "Rejoue !" : L.n ? "À toi !" : "Tu commences : touche une case de la grille adverse."}${depart}` : solo ? `${vu}Le robot ${der && der.camp !== P.moi ? "rejoue" : "vise"}…`
      : `${vu}${a.en_ligne ? (der && der.camp !== P.moi ? `${a.pseudo} rejoue…` : `À ${a.pseudo} de tirer…`) : P.duree ? P.tourne ? `${a.pseudo} est absent : son chrono tourne.` : texteAbsentDuel(a.pseudo, dejaJoueBn(), "tir") : `À ${a.pseudo} de tirer. Tu peux quitter : la partie t'attend.`}${depart}`);
    if (pret) reglerVueBn(!fini && L.camp !== P.moi, neufs, fini);
    // Un bruit par tir nouveau : plouf à l'eau, choc sur un navire, explosion quand il coule. Les tirs reçus sonnent moins fort.
    if (L.n > P.vu) { P.vu = L.n; if (der && P.direct) effetBn({ e: "eau", t: "touche", c: "coule" }[der.r], der.r === "c" ? [40, 30, 110] : der.r === "t" ? 25 : 0, der.camp === P.moi ? 1 : 0.55); }
    if (fini) finBn();
  }
  // ---------- Quelle grille en grand ? ----------
  // Toujours celle sur laquelle on tire : la flotte adverse à mon tour, la mienne quand l'autre joue (on voit ses tirs
  // tomber en grand). L'échange attend un peu, le temps de lire le dernier tir. Toucher la petite grille l'agrandit ;
  // toucher l'écran pendant ces attentes les écourte.
  const VUE_MOI_BN = 400, VUE_CIBLE_BN = 1000, SALVE_BN = 260;
  let vueTempsBn = null;
  function basculerBn(moi) {
    const P = partieBn, z = $("bn-scene"); if (!P || !z || P.vueMoi === moi) return;
    clearTimeout(vueTempsBn); P.vueMoi = moi; P.basculeLe = performance.now(); z.classList.toggle("vue-moi", moi); rendreBn();
  }
  // moi : ma flotte doit passer en grand. Une seule décision par tir : si le joueur change de grille entre-temps, on le laisse.
  function reglerVueBn(moi, neufs, fini) {
    const P = partieBn, cle = `${P.tirs.length}/${moi}/${fini}`; if (P.vueCle === cle) return; P.vueCle = cle; clearTimeout(vueTempsBn); if (P.vueMoi === moi) return;
    vueTempsBn = setTimeout(() => { if (partieBn === P) basculerBn(moi); }, moi ? VUE_MOI_BN : VUE_CIBLE_BN + (fini ? 500 : 0) + Math.max(0, neufs - 1) * SALVE_BN);
  }
  // Un toucher sur une case tire : la case réagit dès que le doigt se pose, le tir part quand il se lève (faire défiler
  // la page l'annule). Juste après un échange de grilles, le toucher était destiné à l'autre : il ne tire pas.
  function brancherTirsBn() {
    $("bn-scene").addEventListener("click", (ev) => {
      const P = partieBn; if (!P) return; debloquerSonCh();
      if (ev.target.closest(P.vueMoi ? "#bn-plateau" : "#bn-plateau-moi")) return basculerBn(!P.vueMoi);
      if (P.vueMoi) { if (P.gagnant == null && monTourBn()) basculerBn(false); return; }
      const b = ev.target.closest("#bn-cible [data-x]"); if (b && !b.disabled && performance.now() - (P.basculeLe || -1e4) > 250) tirerBn(Number(b.dataset.x));
    });
  }
  async function tirerBn(x) {
    const P = partieBn; if (!P || !monTourBn()) return; const L = lectureBn(); if (BN.connaissance(L.mes.cases, L.mes.res, L.mes.coules).etats[x] !== 0) return;
    if (P.mode === "solo") return tirSoloBn(x);
    // Mon chrono s'arrête à l'écran ; le serveur donne ensuite le temps exact et le résultat du tir.
    const n = P.tirs.length / 2, chrono = { restes: P.restes, recu: P.recu, tourne: P.tourne }; if (P.restes) { P.restes = [0, 1].map(resteBn); P.recu = performance.now(); P.tourne = false; }
    P.envoi = true; P.enRoute = x; rendreBn();
    let r = null; for (let essai = 0; essai < 3 && !r && partieBn === P; essai++) { if (essai) await pauseCh(700 * essai); try { r = await API.rpc("bn_tirer", { p_code: duelBn.code, p_joueur: joueurDefi(), p_partie: P.numero, p_n: n, p_case: x }); } catch (e) {} }
    if (partieBn !== P) return; P.envoi = false; P.enRoute = null;
    // « retard » après un nouvel essai : le premier envoi était bien arrivé.
    if (r && r.salon) { if (!r.ok && r.raison !== "retard" && r.raison !== "pas_de_partie") toastNav("Tir refusé."); return recevoirDuelBn(r.salon, true); }
    Object.assign(P, chrono); rendreBn(); toastNav("Connexion impossible : ton tir n'est pas parti."); rafraichirDuelBn();
  }
  async function appelDuelBn(nom, b) {
    const P = partieBn; b.disabled = true;
    try { const r = await API.rpc(nom, { p_code: duelBn.code, p_joueur: joueurDefi(), p_partie: P.numero }); if (partieBn !== P) return; if (r && r.salon) recevoirDuelBn(r.salon, true); if (!r || !r.ok) toastNav(RAISONS_BN[r && r.raison] || "Action impossible."); }
    catch (e) { toastNav("Connexion impossible."); }
    b.disabled = false;
  }
  function abandonnerBn() { confirmerDlg("Abandonner la partie ?", `${autreBn().pseudo} la gagne.`, () => { const b = $("bn-quitter"); if (b && duelBnEnCours()) appelDuelBn("bn_abandonner", b); }); }

  // Fin de partie : le résultat vient au-dessus des grilles, qui restent affichées (la flotte adverse apparaît en entier).
  function finBn() {
    const P = partieBn, z = $("bn-fin"), solo = P.mode === "solo", a = autreBn(), gagne = P.gagnant === P.moi, nom = solo ? "Le robot" : a.pseudo, L = P.phase === "tirs" ? lectureBn() : null;
    const comment = P.fin === "temps" ? " au temps" : P.fin === "abandon" ? " par abandon" : "", titre = gagne ? `🏆 Tu gagnes${comment} !` : `${esc(nom)} gagne${comment}`;
    const i = BN.NIVEAUX.findIndex(n => n.id === P.niveau), suivant = solo ? BN.NIVEAUX[i + 1] : null;
    const detail = P.fin || !L ? "" : gagne ? `Flotte adverse coulée en ${pluriel(L.mes.cases.length, "tir")}. ` : `Ta flotte est coulée : il te restait ${pluriel(BN.NAVIRES.length - L.mes.coules.length, "navire")} à couler. `;
    let sous = "";
    if (solo) sous = `Niveau ${nomNiveauBn(P.niveau).toLowerCase()} : ${bilanBn(BN.memoire(profilDefi()).bilans[P.niveau])}`;
    else { const m = etatDuelBn.membres.find(x => x.moi); sous = finDuel(m, a, 0); }
    const quitte = P.fin === "abandon" && !gagne, xp = solo ? xpSeul("navale", P, gagne, quitte) : xpAmi("navale", etatDuelBn.code + "-" + P.numero, gagne, quitte);
    const html = `<div class="panel p4-resultat bn-resultat"><h2 id="bn-titre-fin" tabindex="-1">${titre}</h2><div class="sous-fin">${detail}${sous}</div>${xp}
      <div class="actions-fin">${solo ? `${boutonsNiveauFin(gagne, `<button class="btn btn-large" data-niveau="${P.niveau}">Rejouer</button>`, suivant ? `<button class="btn btn-large" data-niveau="${suivant.id}">${gagne ? "Passer au" : "Essayer le"} niveau ${suivant.nom.toLowerCase()}</button>` : "")}${rangFin("bn-accueil", visiteurDefi ? "Changer de niveau ou défier un ami" : "Niveaux et amis")}`
        : `${P.ouvert ? zoneRv("navale") : `<p class="small" style="margin:0">Ce duel est fermé.</p>`}<button class="btn btn-large" id="bn-accueil">${duelBn.conv ? "Retour à la conversation" : "Retour à la bataille navale"}</button>${boutonAutresJeux()}`}</div>${boutonPlateau("Voir les grilles")}</div>`;
    if (z.dataset.sig === html) return majRv("navale"); z.dataset.sig = html; z.innerHTML = html; brancherNav(z);
    z.querySelectorAll("[data-niveau]").forEach(b => b.addEventListener("click", () => lancerSoloBn(b.dataset.niveau)));
    majRv("navale"); $("bn-accueil").addEventListener("click", () => solo ? ouvrirNavale() : quitterDuelBn());
    if (P.clos) return; P.clos = true; fermerConfirmation(); barreBac(false); clearInterval(ticBn); ticBn = null;
    if (!P.direct) return;   // duel rouvert après la fin : ni bruit ni trace
    if (!solo) journalBn("partie_finie", { gagne, temps: P.duree, fin: P.fin || "flotte" });
    effetCh(gagne ? "victoire" : "defaite", gagne ? [60, 40, 60, 40, 160] : 0); if (gagne) confettis();
    setTimeout(() => { if (partieBn !== P) return; const t = $("bn-titre-fin"); if (t) { t.focus({ preventScroll: true }); window.scrollTo(0, 0); mettreEnAvant(z); } }, 900);
  }
