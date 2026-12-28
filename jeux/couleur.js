// Passe-couleur : ce que le joueur voit et touche. Chargé à la demande par index.html (« Jeux chargés à la demande »), dont il partage les noms.
"use strict";

  const lienDuelPc = (code) => location.origin + location.pathname + "?couleur=" + code;
  const mentionVisiteurPc = () => visiteurCouleur ? `<p class="visiteur-defi">Quotidien est un jeu de mots en cours de test. Ici, tu joues seulement à Passe-couleur.</p>` : "";
  const FORMATS_DUEL_PC = ["facile", "moyen", "difficile", "express30", "express60"];
  const libFormatPc = (id) => { const f = PCX.FORMATS[id]; return !f ? "" : f.express ? `défi express, le plus haut en ${f.temps} secondes` : `${f.nom.toLowerCase()}, premier arrivé (${f.temps / 60 === Math.floor(f.temps / 60) ? f.temps / 60 + " min" : Math.floor(f.temps / 60) + " min 30"} au plus)`; };
  const chronoPc = (s) => { const t = Math.max(0, Math.ceil(s)); return Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0"); };
  const secondesPc = (s) => (Math.round(s * 10) / 10).toFixed(1).replace(".", ",") + " s";
  const etoilesPc = (n) => `<span class="pc-etoiles" aria-label="${pluriel(n, "étoile")} sur 3">${[1, 2, 3].map(k => `<i class="${k <= n ? "on" : ""}">★</i>`).join("")}</span>`;
  function arreterJeuPc() { if (jeuPc) { jeuPc.arret = true; cancelAnimationFrame(jeuPc.anim); } jeuPc = null; }
  function arreterPc() { clearTimeout(sondePc); sondePc = null; arreterJeuPc(); duelPc = null; etatDuelPc = null; vuePc = null; }

  // depuisAmis : même règle que pour le puissance 4 (onglet allumé).
  function ouvrirCouleur(depuisAmis) {
    if (typeof depuisAmis === "boolean") pcDepuisAmis = depuisAmis;
    quitterJeuPrincipal(); arreterPc();
    if (!pcOuvertTrace) { pcOuvertTrace = true; journalPc("ouverture", {}); }
    afficherEcran("couleur"); rendrePcAccueil();
    if (amis.profil) { pouls(); planifierPouls(); }
  }

  function rendrePcAccueil() {
    const ec = PCX.memoire(profilDefi()), el = $("ecran-couleur"), ouvert = PCX.niveauOuvert(ec), jour = jourParis(), nbEt = Object.values(ec.niveaux).reduce((n, x) => n + x.etoiles, 0);
    const defi = (id, ico, nom, texte) => { const d = ec.defis[id], auj = d.jour === jour ? d.duJour : 0;
      return `<button type="button" data-defi="${id}"><span class="pc-ico" aria-hidden="true">${ico}</span><span class="txt"><b>${nom}</b><small>${texte}</small></span><small class="bilan">${d.record ? `record ${d.record} m${id !== "survie" && auj ? ` · aujourd'hui ${auj} m` : ""}` : "pas encore joué"}</small></button>`; };
    barreBac(false);
    el.innerHTML = `${mentionVisiteurPc()}
      <span class="mode-badge couleur">Passe-couleur</span><h2 class="titre-ecran" style="margin-top:4px">Monte, mais seulement par ta couleur</h2>
      <p class="sous-ecran">Touche l'écran : la bille bondit. Elle ne traverse que sa couleur.</p>${boutonRegles("couleur")}
      <div class="panel"><details><summary class="pli">Les règles en bref</summary>
        <ul class="bn-regles"><li>Chaque toucher fait <strong>bondir</strong> la bille ; sinon, elle retombe. À toi de doser.</li><li>Les obstacles tournent ou défilent. La bille ne passe que par la partie de <strong>sa couleur</strong> (et de son signe : ●, ▬, ○ ou ••).</li>
          <li>Une <strong>pastille</strong> lui donne une autre couleur.</li><li>Tu touches une autre couleur ? Retour au dernier <strong>palier</strong> franchi.</li></ul></details></div>
      <div class="panel"><h2>Niveaux <small class="pc-total">${nbEt} ★ sur ${PCX.NIVEAUX.length * 3}</small></h2>
        <p class="small" style="margin:0 0 8px">Arrive en haut avant la fin du chrono. Trois étoiles : sous le temps cible, sans aucun choc.</p>
        <div class="pc-niveaux">${PCX.NIVEAUX.map(n => { const f = ec.niveaux[n.id], ferme = n.id > ouvert;
          return `<button type="button" data-niveau="${n.id}" ${ferme ? "disabled" : ""} class="${f ? "fait" : n.id === ouvert ? "suivant" : ""}" aria-label="Niveau ${n.id}${ferme ? ", fermé : termine d'abord le niveau " + (n.id - 1) : f ? ", " + pluriel(f.etoiles, "étoile") : ""}"><b>${ferme ? "🔒" : n.id}</b>${ferme ? "" : etoilesPc(f ? f.etoiles : 0)}</button>`; }).join("")}</div></div>
      <div class="panel"><h2>Défis express</h2>
        <p class="small" style="margin:0 0 4px">Monte le plus haut possible. Le parcours du jour est le même pour tout le monde.</p>
        <div class="p4-niveaux pc-defis">${defi("express30", "⚡", "30 secondes", "Un sprint : chaque choc coûte cher.")}${defi("express60", "⏱", "60 secondes", "Plus long, et de plus en plus serré.")}${defi("survie", "🎯", "Sans filet", "Pas de chrono, mais un seul choc et c'est fini.")}</div></div>
      <div class="panel"><h2>Avec un ami</h2>
        <p class="small" style="margin:0">Une course à deux sur le même parcours, chacun sur son téléphone, en même temps : premier arrivé, ou le plus haut en 30 ou 60 secondes.</p>
        <div class="actions-fin"><div class="rang"><button class="btn btn-jaune" id="pc-creer">Créer une course</button><button class="btn" id="pc-rejoindre">J'ai un code</button></div></div></div>
      <div id="pc-form"></div>
      ${amisActif() ? `<div class="panel" id="pc-amis" data-jeu="couleur" data-salon="">${htmlAmisEnLigne("")}</div>` : ""}
      ${ec.salons.length ? `<div class="panel"><h2>Mes courses</h2>${ec.salons.slice(0, 6).map(x => `<div class="amis-ligne"><div class="qui"><strong>${esc(x.titre)}</strong><span class="small">${esc(x.code)}</span></div><button class="btn" data-duel="${esc(x.code)}">Ouvrir</button></div>`).join("")}</div>` : ""}`;
    el.querySelectorAll("[data-niveau]").forEach(b => b.addEventListener("click", () => { debloquerSonCh(); lancerSoloPc("niveau", Number(b.dataset.niveau)); }));
    el.querySelectorAll("[data-defi]").forEach(b => b.addEventListener("click", () => { debloquerSonCh(); lancerSoloPc("defi", b.dataset.defi); }));
    $("pc-creer").addEventListener("click", () => amis.profil ? choisirFormatPc(f => defierAmis([], "couleur", null, f)) : formulairePc("creer"));
    $("pc-rejoindre").addEventListener("click", () => formulairePc("rejoindre"));
    el.querySelectorAll("[data-duel]").forEach(b => b.addEventListener("click", () => ouvrirDuelPc(b.dataset.duel)));
    const za = $("pc-amis"); if (za) brancherAmisEnLigne(za);
    brancherNav(el);
  }

  // Le format d'une course, choisi d'un geste avant de la créer. « suite » reçoit l'identifiant du format.
  function choisirFormatPc(suite) {
    vueJoueur("Quelle course ?", `<p>Vous jouez en même temps, sur le même parcours. La course part quand vous êtes prêts tous les deux.</p>`,
      FORMATS_DUEL_PC.map((id, i) => { const f = PCX.FORMATS[id]; return [f.express ? `⚡ ${f.nom} · le plus haut gagne` : `🏁 ${f.nom} · premier arrivé`, async () => { $("joueur-corps").querySelectorAll("button").forEach(b => { b.disabled = true; }); await suite(id); fermerJoueur(); }, i ? "" : "primary"]; })
        .concat([["Annuler", () => { fermerJoueur(); if (amis.choix !== null) { amis.choix = null; majVuesAmis(); } }]]));
  }

  const champPseudoPc = () => `<label class="small" for="pc-champ-pseudo">Ton pseudo (visible par ton adversaire)</label>
    <input class="champ" id="pc-champ-pseudo" maxlength="16" autocomplete="nickname" value="${esc((amis.profil && amis.profil.pseudo) || store.get("quotidien_pseudo") || "")}" placeholder="Ex. Mat" required>`;
  function formulairePc(type) {
    const zone = $("pc-form"), creer = type === "creer"; let format = "facile";
    zone.innerHTML = `<div class="panel"><h2>${creer ? "Créer une course" : "Rejoindre une course"}</h2><form id="pc-form-duel">
        ${creer ? `<p class="small" style="margin:0">Quelle course ?</p><div class="bac-themes" id="pc-formats">${FORMATS_DUEL_PC.map((id, i) => `<button type="button" data-v="${id}" class="${i ? "" : "on"}" aria-pressed="${!i}">${PCX.FORMATS[id].nom}</button>`).join("")}</div>`
          : `<label class="small" for="pc-champ-code">Code de la course (6 caractères)</label><input class="champ" id="pc-champ-code" maxlength="6" autocapitalize="characters" autocomplete="off" placeholder="Ex. 4C59K7" style="margin-bottom:10px;text-transform:uppercase" required>`}
        ${champPseudoPc()}
        <div class="actions" style="margin-top:10px"><button class="btn primary btn-large" type="submit">${creer ? "Créer la course" : "Rejoindre"}</button></div><p class="small" id="pc-err" role="alert" style="color:#c0392b"></p></form></div>`;
    zone.scrollIntoView({ behavior: "smooth", block: "center" });
    zone.querySelectorAll("#pc-formats button").forEach(b => b.addEventListener("click", () => { format = b.dataset.v; zone.querySelectorAll("#pc-formats button").forEach(x => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", String(x === b)); }); }));
    $("pc-form-duel").addEventListener("submit", async (ev) => {
      ev.preventDefault(); const pseudo = pseudoPropre($("pc-champ-pseudo").value); if (!pseudo) { $("pc-err").textContent = "Choisis un pseudo."; return; }
      store.set("quotidien_pseudo", pseudo); const bt = ev.target.querySelector("[type=submit]"), lib = bt.textContent; bt.disabled = true; bt.textContent = "Un instant…";
      try {
        const code = creer ? "" : $("pc-champ-code").value.toUpperCase().replace(/[^A-Z0-9]/g, "");
        const r = creer ? await API.rpc("pc_creer", { p_joueur: joueurDefi(), p_pseudo: pseudo, p_format: format }) : await API.rpc("pc_rejoindre", { p_code: code, p_joueur: joueurDefi(), p_pseudo: pseudo });
        if (!r || !r.ok) throw new Error(RAISONS_PC[r && r.raison] || (creer ? "Création impossible." : "Impossible de rejoindre cette course."));
        if (creer) journalPc("salon_cree", { format }); else if (!r.deja) journalPc("salon_rejoint", {});
        assurerProfilAmis(pseudo); ouvrirDuelPc(creer ? r.code : code, creer);
      } catch (e) { $("pc-err").textContent = e.message && !/fetch|abort|network/i.test(e.message) ? e.message : "Connexion impossible. Vérifie ta connexion puis réessaie."; bt.disabled = false; bt.textContent = lib; }
    });
  }

  // ---------- Course entre amis : salle d'attente, prêts, mises à jour ----------
  // Invitation acceptée, en bandeau ou dans une conversation : on entre avec le pseudo du profil, sans formulaire.
  async function rejoindreDuelPc(code, conv) {
    const pseudo = (amis.profil && amis.profil.pseudo) || pseudoPropre(store.get("quotidien_pseudo"));
    if (pseudo) { try { const r = await API.rpc("pc_rejoindre", { p_code: code, p_joueur: joueurDefi(), p_pseudo: pseudo }); if (r && r.ok && !r.deja) journalPc("salon_rejoint", { par: "invitation" }); } catch (e) {} }
    return ouvrirDuelPc(code, false, conv);
  }
  async function ouvrirDuelPc(code, vientDeCreer, conv) {
    pcDepuisAmis = true; quitterJeuPrincipal(); arreterPc();
    const D = duelPc = { code: String(code).toUpperCase(), vientDeCreer: !!vientDeCreer, conv: conv || null };
    afficherEcran("couleur"); barreBac(false);
    $("ecran-couleur").innerHTML = `<span class="mode-badge couleur">Passe-couleur</span><div class="panel"><span class="spin" aria-hidden="true"></span> Chargement de la course…</div>`;
    if (amis.profil) { pouls(); planifierPouls(); }
    await rafraichirDuelPc(); if (duelPc === D) planifierSondePc();
  }
  // Pendant la course, ce sont les annonces de hauteur (pc_progres) qui rapportent l'état : la sonde ne sert qu'autour.
  function planifierSondePc() {
    clearTimeout(sondePc); if (!duelPc) return; const D = duelPc;
    sondePc = setTimeout(async () => { if (ecranCourant === "couleur" && !document.hidden && !(jeuPc && jeuPc.mode === "duel" && jeuPc.phase === "jeu")) await rafraichirDuelPc(); if (duelPc === D) planifierSondePc(); }, (majDirect(), etatDuelPc && etatDuelPc.manche) ? 1000 : 2500);
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden && duelPc && ecranCourant === "couleur") rafraichirDuelPc(); });
  async function rafraichirDuelPc() {
    const D = duelPc; if (!D || D.charge) return; D.charge = true; let g;
    try { g = await API.rpc("pc_etat", { p_code: D.code, p_joueur: joueurDefi() }); }
    catch (e) {
      if (duelPc !== D) return;
      if (!etatDuelPc) { $("ecran-couleur").innerHTML = `<div class="panel"><h2>Connexion impossible</h2><p>Vérifie ta connexion, puis réessaie.</p><div class="actions-fin"><button class="btn primary btn-large" id="pc-reessayer">Réessayer</button></div></div>`; $("pc-reessayer").addEventListener("click", () => ouvrirDuelPc(D.code, D.vientDeCreer, D.conv)); }
      return;
    } finally { D.charge = false; }
    if (duelPc === D && ecranCourant === "couleur") recevoirDuelPc(g);
  }
  function recevoirDuelPc(g) {
    const el = $("ecran-couleur");
    if (!g || !g.existe) {
      PCX.oublierSalon(profilDefi(), duelPc.code); arreterPc(); barreBac(false);
      el.innerHTML = `<div class="panel"><h2>Course introuvable</h2><p>Ce lien ou ce code ne correspond à aucune course. Vérifie qu'il a été copié en entier.</p><div class="actions-fin"><button class="btn primary btn-large" id="pc-retour">Retour à Passe-couleur</button></div></div>`;
      $("pc-retour").addEventListener("click", () => ouvrirCouleur()); return;
    }
    const m = g.manche, J = jeuPc && jeuPc.mode === "duel" ? jeuPc : null;
    if (J && m && m.numero < J.manche) return;   // réponse partie avant la revanche : on garde ce qui est à l'écran
    etatDuelPc = g; if (g.membre) publierAvatarSiBesoin(g);
    if (m) PCX.memoriserSalon(profilDefi(), { code: g.code, titre: "Contre " + (g.membres.find(x => !x.moi) || { pseudo: "ton ami" }).pseudo });
    else if (g.membre) PCX.memoriserSalon(profilDefi(), { code: g.code, titre: "Course en attente" });
    if (m && m.depart_ms != null && FORMATS_DUEL_PC.includes(g.format)) {   // course lancée, ou jugée
      if (J && J.manche === m.numero) { suivreCoursePc(J, g); return; }
      if (m.gagnant == null) { vuePc = null; lancerCoursePc(g); return; }
    }
    // Salle d'attente, salle de départ, ou résultat d'une course rouverte après coup.
    if (J) arreterJeuPc();
    const a = document.activeElement, saisie = a && a.tagName === "INPUT" && el.contains(a), sig = JSON.stringify([g.membres.map(x => [x.pseudo, x.en_ligne, x.pret, x.victoires, x.parties]), g.membre, g.ouvert, m && [m.numero, m.gagnant]]);
    if (sig !== vuePc && !saisie) { vuePc = sig; rendreSallePc(g); }
  }

  function rendreSallePc(g) {
    const el = $("ecran-couleur"), hote = g.membres.find(x => x.hote) || g.membres[0], m = g.manche, on = (id, f) => { const b = $(id); if (b) b.addEventListener("click", f); };
    const retour = `<div class="actions" style="margin-top:16px"><button class="lien-discret" id="pc-retour">${duelPc.conv ? "Retour à la conversation" : "Retour à Passe-couleur"}</button></div>`;
    const tete = `${mentionVisiteurPc()}<span class="mode-badge couleur">Passe-couleur</span>`;
    barreBac(false);
    if (!g.membre) {
      const plein = g.membres.length >= 2;
      el.innerHTML = `${tete}<h2 class="titre-ecran" style="margin-top:4px">${esc(hote.pseudo)} te défie</h2>
        <p class="sous-ecran">Une course de billes : ${libFormatPc(g.format)}.</p><div class="panel">${htmlJoueurs(g.membres)}</div>
        ${!g.ouvert || plein ? `<div class="panel"><p style="margin:0">${RAISONS_PC[g.ouvert ? "complet" : "ferme"]}</p></div>` : `<div class="panel"><h2>Relever le défi</h2><form id="pc-form-rejoindre">${champPseudoPc()}
          <div class="actions" style="margin-top:10px"><button class="btn primary btn-large" type="submit">Jouer</button></div><p class="small" id="pc-err" role="alert" style="color:#c0392b"></p></form></div>`}${retour}`;
      const f = $("pc-form-rejoindre"); if (f) f.addEventListener("submit", async (ev) => {
        ev.preventDefault(); const pseudo = pseudoPropre($("pc-champ-pseudo").value); if (!pseudo) return; store.set("quotidien_pseudo", pseudo); const bt = f.querySelector("button"); bt.disabled = true;
        try { const r = await API.rpc("pc_rejoindre", { p_code: g.code, p_joueur: joueurDefi(), p_pseudo: pseudo }); if (!r || !r.ok) { $("pc-err").textContent = RAISONS_PC[r && r.raison] || "Impossible de rejoindre."; bt.disabled = false; return; }
          journalPc("salon_rejoint", {}); assurerProfilAmis(pseudo); vuePc = null; if (document.activeElement) document.activeElement.blur(); rafraichirDuelPc();
        } catch (e) { $("pc-err").textContent = "Connexion impossible."; bt.disabled = false; }
      });
      on("pc-retour", quitterDuelPc); return;
    }
    if (!m) {   // seul dans la course : on attend l'adversaire
      el.innerHTML = `${tete}<h2 class="titre-ecran" style="margin-top:4px">${g.ouvert ? "En attente de ton adversaire" : "Cette course est fermée"}</h2>
        <p class="sous-ecran">Code <strong id="pc-code">${esc(g.code)}</strong> · ${libFormatPc(g.format)}</p>
        ${g.ouvert ? `${htmlAPrevenir(g.code)}<div class="panel"><p style="margin:0"><span class="spin" aria-hidden="true" style="border-top-color:var(--c1e)"></span> ${duelPc.conv ? "La course est dans la conversation : le premier qui la rejoint court contre toi." : "Dès qu'un ami rejoint, vous vous dites prêts et la course part."}</p>
          <p class="small" style="margin:6px 0 0">La course se joue à deux en même temps : reste dans les parages.</p>
          <details ${duelPc.conv ? "" : "open"} style="margin-top:10px"><summary class="small pli">Inviter par un lien</summary>
            <div class="linkbox" style="margin-top:8px"><input readonly value="${lienDuelPc(g.code)}" aria-label="Lien de la course"><button class="btn" data-copie>Copier</button></div>
            <div class="actions" style="margin-top:8px"><button class="btn btn-large" id="pc-partager">Partager l'invitation</button></div><p class="small lien-partage hidden" id="pc-copie-ok">Invitation copiée : colle-la dans une conversation.</p></details></div>
        ${amisActif() && !duelPc.conv ? `<div class="panel" id="pc-amis" data-jeu="couleur" data-salon="${esc(g.code)}">${htmlAmisEnLigne(g.code)}</div>` : ""}` : ""}${retour}`;
      const partager = async () => {
        const texte = `🔵🟡 PASSE-COULEUR — ${(g.membres.find(x => x.moi) || hote).pseudo} te défie à la course (${PCX.FORMATS[g.format].nom.toLowerCase()}).\nCode : ${g.code}\n${lienDuelPc(g.code)}`;
        try { if (navigator.share) { await navigator.share({ text: texte }); return; } await navigator.clipboard.writeText(texte); } catch (e) { if (e && e.name === "AbortError") return; try { await navigator.clipboard.writeText(texte); } catch (e2) {} }
        const c = $("pc-copie-ok"); if (c) c.classList.remove("hidden");
      };
      on("pc-partager", partager); brancherAPrevenir(partager); on("pc-retour", quitterDuelPc);
      const za = $("pc-amis"); if (za) brancherAmisEnLigne(za);
      brancherCopie(el); return;
    }
    // Les deux joueurs sont là : salle de départ (personne ne court), ou résultat d'une manche finie.
    const moi = g.membres.find(x => x.moi), autre = g.membres.find(x => !x.moi), finie = m.gagnant != null;
    el.innerHTML = `${tete}<h2 class="titre-ecran" style="margin-top:4px">${finie ? "" : m.numero > 1 ? "Revanche : " : ""}${finie ? titreFinDuelPc(g) : `Course contre ${esc(autre.pseudo)}`}</h2>
      <p class="sous-ecran">${libFormatPc(g.format)[0].toUpperCase() + libFormatPc(g.format).slice(1)}.</p>
      <div class="panel">${htmlJoueurs(g.membres, !finie)}<p class="pc-score">Toi ${moi.victoires} · ${esc(autre.pseudo)} ${autre.victoires}</p>${finie ? `<p style="margin:6px 0 0;text-align:center">${detailFinDuelPc(g)}</p>` : ""}</div>
      ${!g.ouvert ? `<div class="panel"><p style="margin:0">Cette course est fermée.</p></div>` : finie ? `<div class="actions-fin">${htmlRejouer("Rejouer", 0, 2, false, "pc-revanche")}</div>`
        : `<div class="panel"><p style="margin:0" id="pc-etat-pret" aria-live="polite">${moi.pret ? (autre.en_ligne ? `En attente de ${esc(autre.pseudo)}…` : `${esc(autre.pseudo)} n'est pas là : il est prévenu.`) : autre.pret ? m.numero > 1 ? `<b>${esc(autre.pseudo)} veut rejouer !</b> Le départ est donné 4 secondes après ton accord.` : `${esc(autre.pseudo)} t'attend sur la ligne de départ.` : "Le départ est donné 4 secondes après que vous êtes prêts tous les deux."}</p>
          <div class="actions-fin">${m.numero > 1 ? htmlRejouer("Rejouer", (moi.pret ? 1 : 0) + (autre.pret ? 1 : 0), 2, moi.pret, "pc-pret") : `<button class="btn primary btn-large" id="pc-pret" ${moi.pret ? "disabled" : ""}>${moi.pret ? "Prêt ✓" : "Je suis prêt"}</button>`}</div></div>`}${finie ? `<div class="actions-fin" style="margin-top:10px">${boutonAutresJeux()}</div>` : ""}${retour}`;
    on("pc-pret", () => { if (moi.pret) return; debloquerSonCh(); appelDuelPc("pc_pret", $("pc-pret")); });
    on("pc-revanche", () => { debloquerSonCh(); appelDuelPc("pc_rejouer", $("pc-revanche")); });
    on("pc-retour", quitterDuelPc); brancherNav(el);
  }
  async function appelDuelPc(nom, b) {
    const D = duelPc, m = etatDuelPc && etatDuelPc.manche; if (!D || !m) return; if (b) b.disabled = true;
    try { const r = await API.rpc(nom, { p_code: D.code, p_joueur: joueurDefi(), p_manche: m.numero }); if (duelPc !== D) return; if (r && r.salon) { vuePc = null; recevoirDuelPc(r.salon); } if (!r || !r.ok) toastNav(RAISONS_PC[r && r.raison] || "Action impossible."); }
    catch (e) { toastNav("Connexion impossible."); if (b) b.disabled = false; }
  }
  // Quitter une course lancée : elle est donnée à l'adversaire.
  async function abandonnerCoursePc() { const D = duelPc, J = jeuPc; if (D && J && J.mode === "duel") { try { await API.rpc("pc_abandonner", { p_code: D.code, p_joueur: joueurDefi(), p_manche: J.manche }); } catch (e) {} } if (duelPc === D) quitterDuelPc(); }
  const titreFinDuelPc = (g) => { const m = g.manche, autre = g.membres.find(x => !x.moi), c = m.fin === "abandon" ? " par abandon" : ""; return m.gagnant === 2 ? "Égalité" : m.gagnant === m.mon_siege ? `🏆 Tu gagnes${c} !` : `${esc(autre.pseudo)} gagne${c}`; };
  function detailFinDuelPc(g) {
    const m = g.manche, moi = g.membres.find(x => x.moi), autre = g.membres.find(x => !x.moi), t = (x) => x.temps_ms != null ? secondesPc(x.temps_ms / 1000) : `${PCX.metres(x.hauteur)} m`;
    return m.fin === "abandon" ? "" : `Toi ${t(moi)} · ${esc(autre.pseudo)} ${t(autre)}`;
  }

  // ---------- La partie : piste, boucle, dessin ----------
  const COULEURS_PC = ["#ffd23f", "#6fd96b", "#5cb6f7", "#d08af5"], ENCRE_PC = "#22184f";
  // La piste et ce qui l'entoure. titre : le badge ; sous : la ligne sous la piste (adversaire, consigne).
  function monterJeuPc(J, titre) {
    const el = $("ecran-couleur");
    barreBac(true);
    el.innerHTML = `<div class="ch-entete"><span class="mode-badge couleur">${titre}</span><span class="ch-entete-actions"><button class="btn-rouge" id="pc-quitter">Quitter</button></span></div>
      <div class="pc-tete"><span class="pc-chrono" id="pc-chrono"></span><span class="pc-haut" id="pc-haut">0 m</span></div>
      <div class="pc-piste" id="pc-piste" role="button" tabindex="0" aria-label="Faire bondir la bille"><canvas id="pc-toile"></canvas>
        <div class="pc-jauge" aria-hidden="true"><span class="drapeau">🏁</span><i class="autre hidden" id="pc-j-autre"></i><i class="moi" id="pc-j-moi"></i></div>
        <p class="pc-annonce" id="pc-annonce" aria-live="polite"></p></div>
      <p class="pc-sous" id="pc-sous"></p>
      <div id="pc-fin"></div>`;
    const piste = $("pc-piste"), toile = $("pc-toile"), l = Math.min(piste.clientWidth || 340, 440), h = Math.round(Math.max(360, Math.min(l * 1.55, window.innerHeight - 210))), dpr = Math.min(2, window.devicePixelRatio || 1);
    toile.style.width = l + "px"; toile.style.height = h + "px"; toile.width = Math.round(l * dpr); toile.height = Math.round(h * dpr);
    Object.assign(J, { ctx: toile.getContext("2d"), l, h, dpr, k: l / PCX.LARGEUR, cam: -70, acc: 0, vu: performance.now(), saut: false, eclats: null, sig: {}, autreY: 0 });
    const toucher = (ev) => { if (ev) ev.preventDefault(); if (!jeuPc || jeuPc !== J || J.clos) return; debloquerSonCh(); if (J.phase === "pret") { J.phase = "jeu"; annoncePc(J, ""); } if (J.phase === "jeu") J.saut = true; };
    piste.addEventListener("pointerdown", toucher);
    piste.addEventListener("keydown", (ev) => { if (ev.key === " " || ev.key === "Enter" || ev.key === "ArrowUp") { if (!ev.repeat) toucher(ev); else ev.preventDefault(); } });
    $("pc-quitter").addEventListener("click", () => demanderQuitter(partieAQuitter() ? null : J.mode === "duel" ? quitterDuelPc : () => ouvrirCouleur()));
    piste.focus({ preventScroll: true });
    J.anim = requestAnimationFrame(function boucle(t) { if (jeuPc !== J || J.arret) return; J.anim = requestAnimationFrame(boucle); imagePc(J, t); });
  }
  // Une annonce qui reste (« Touche pour partir », le compte à rebours) barre la piste ; une annonce de passage (palier,
  // retour au palier) est une petite étiquette en haut, pour ne jamais cacher la bille.
  function annoncePc(J, texte, duree) { const a = $("pc-annonce"); if (!a) return; a.textContent = texte; a.classList.toggle("on", !!texte); if (texte) a.classList.toggle("petit", !!duree); clearTimeout(J.minAnnonce); if (texte && duree) J.minAnnonce = setTimeout(() => { if (jeuPc === J && a.textContent === texte) { a.textContent = ""; a.classList.remove("on"); } }, duree); }
  const majPc = (J, id, texte) => { if (J.sig[id] === texte) return; J.sig[id] = texte; const e = $(id); if (e) e.textContent = texte; };

  // Seul : un niveau (id de 1 à 12) ou un défi express ("express30", "express60", "survie").
  function lancerSoloPc(mode, id) {
    arreterJeuPc();
    const niveau = mode === "niveau" ? PCX.NIVEAUX[id - 1] : null, format = niveau || PCX.FORMATS[id], jour = jourParis();
    const P = PCX.parcours(niveau ? niveau.graine : id === "survie" ? (Date.now() & 0x7fffffff) : PCX.graineDuJour(jour, id), format);
    const J = jeuPc = { mode, id, niveau, format, jour, P, E: PCX.nouvelEtat(P), limite: format.temps, phase: "pret", clos: false, record: mode === "defi" ? PCX.memoire(profilDefi()).defis[id].record : 0 };
    afficherEcran("couleur"); monterJeuPc(J, niveau ? "Niveau " + id : format.nom);
    $("pc-sous").textContent = niveau ? `Arrive en haut avant la fin du chrono. Temps cible : ${niveau.cible}\u00a0s.` : format.survie ? "Un seul choc et c'est fini. Monte le plus haut possible." : `Le plus haut possible en ${format.temps} secondes. Un choc te ramène au dernier palier.`;
    annoncePc(J, "Touche pour partir");
    journalPc("partie_lancee", niveau ? { mode, niveau: id } : { mode, defi: id });
  }
  // Entre amis : la manche est lancée côté serveur. Le parcours vient de sa graine ; l'horloge, de ses réponses.
  function lancerCoursePc(g) {
    arreterJeuPc();
    const m = g.manche, format = PCX.FORMATS[g.format], P = PCX.parcours(m.graine, format), t = performance.now(), autre = g.membres.find(x => !x.moi) || { pseudo: "Ton ami" };
    const J = jeuPc = { mode: "duel", id: g.format, format, P, E: PCX.nouvelEtat(P), limite: format.temps, phase: "decompte", clos: false, manche: m.numero, departA: t + m.depart_ms, finA: t + m.reste_ms, envoiLe: 0, envoi: false, autre, record: 0 };
    monterJeuPc(J, format.nom); suivreCoursePc(J, g);
    journalPc("partie_lancee", { mode: "duel", format: g.format });
  }
  // Une réponse du serveur pendant la course : l'adversaire, l'horloge, et le verdict quand il tombe.
  function suivreCoursePc(J, g) {
    const m = g.manche, autre = g.membres.find(x => !x.moi), t = performance.now();
    if (autre) J.autre = autre;
    if (m.gagnant == null && Math.abs(t + m.reste_ms - J.finA) > 700) { J.finA = t + m.reste_ms; J.departA = t + m.depart_ms; }   // horloge recalée sur le serveur
    majPc(J, "pc-sous", autre ? `${autre.pseudo} : ${autre.temps_ms != null ? "arrivé !" : PCX.metres(autre.hauteur) + " m"}${autre.en_ligne || m.gagnant != null ? "" : " · absent"}` : "");
    if (m.gagnant != null && !J.clos) finPc(J, m.fin);
  }
  async function annoncerPc(J) {
    if (J.envoi || !duelPc) return; J.envoi = true; J.envoiLe = performance.now(); const D = duelPc;
    try { const r = await API.rpc("pc_progres", { p_code: D.code, p_joueur: joueurDefi(), p_manche: J.manche, p_hauteur: Math.floor(J.E.haut), p_chutes: J.E.chutes, p_temps_ms: Math.round(J.E.tic * PCX.DT * 1000) });
      if (duelPc === D && jeuPc === J && r && r.salon) recevoirDuelPc(r.salon); } catch (e) {}
    J.envoi = false;
  }

  // Une image : le temps avance par pas de 1/60 s (jamais plus de 6 d'un coup : un écran figé ne fait pas sauter la bille).
  function imagePc(J, t) {
    const dt = Math.min(.1, Math.max(0, (t - J.vu) / 1000)); J.vu = t;
    if (J.mode === "duel" && !J.clos) {
      if (J.phase === "decompte") { const r = (J.departA - t) / 1000; if (r <= 0) { J.phase = "jeu"; annoncePc(J, "Partez !", 900); effetCh("tour"); } else { const n = String(Math.ceil(r)); if (J.sig.dec !== n) { J.sig.dec = n; annoncePc(J, "Départ dans " + n); effetCh("pas"); } } }
      else if (J.phase === "jeu" && t >= J.finA) { J.phase = "attente"; annoncePc(J, "Temps écoulé !"); annoncerPc(J); }
      if (J.phase !== "decompte" && t - J.envoiLe > 700) annoncerPc(J);
    }
    const vite = J.mode !== "duel" && window.QuotidienCouleurPilote && window.QuotidienCouleurPilote.vitesse || 1;   // tests seulement : le temps d'une partie en solo passe plus vite
    if (J.phase === "jeu") { J.acc += dt * vite; let n = 0; while (J.acc >= PCX.DT && n++ < 6 * vite && J.phase === "jeu") { J.acc -= PCX.DT; pasPc(J); } }
    dessinerPc(J, dt);
    const reste = J.mode === "duel" ? (J.finA - Math.max(t, J.departA)) / 1000 : J.limite ? J.limite - J.E.tic * PCX.DT : null;
    majPc(J, "pc-chrono", reste == null ? "" : chronoPc(reste)); const ch = $("pc-chrono"); if (ch && reste != null) ch.classList.toggle("presse", reste <= 10);
    majPc(J, "pc-haut", PCX.metres(J.E.haut) + " m");
    // La jauge : où j'en suis (et l'adversaire) entre le départ et l'arrivée ; en défi express, par rapport au meilleur des deux ou au record.
    const echelle = J.format.express ? Math.max(1200, 1.2 * Math.max(J.E.haut, (J.autre && J.autre.hauteur) || 0, J.record * 10)) : J.P.arrivee, pct = (y) => Math.round(Math.min(1, y / echelle) * 1000) / 10 + "%";
    const jm = $("pc-j-moi"), ja = $("pc-j-autre"); if (jm && J.sig.jm !== pct(J.E.haut)) { J.sig.jm = pct(J.E.haut); jm.style.bottom = J.sig.jm; }
    if (ja && J.autre) { ja.classList.remove("hidden"); const p = pct(J.autre.hauteur || 0); if (J.sig.ja !== p) { J.sig.ja = p; ja.style.bottom = p; ja.textContent = (J.autre.pseudo || "?")[0].toUpperCase(); } }
  }
  // Un pas de la partie. window.QuotidienCouleurPilote n'existe que dans les tests : un joueur automatique y décide des
  // touchers (tests/couleur_robot.js), pour jouer de vraies parties sans dépendre du rythme d'affichage.
  function pasPc(J) {
    const saut = J.saut || (typeof window.QuotidienCouleurPilote === "function" && !!window.QuotidienCouleurPilote(PCX, J.P, J.E)); J.saut = false;
    const ev = PCX.pas(J.P, J.E, saut);
    if (ev === "saut") effetCh("pas");
    else if (ev === "couleur") effetCh("carte");
    else if (ev === "palier") { effetCh("sortie", 20); annoncePc(J, "Palier " + J.E.palier + " ✓", 1000); }
    else if (ev === "choc") { effetCh("prise", [30, 30, 60]); J.eclats = { y: J.E.y, c: J.E.couleur }; if (J.format.survie) { finPc(J, "choc"); return; } annoncePc(J, J.E.palier ? "Retour au palier " + J.E.palier : "Retour au départ", 900); }
    else if (ev === "arrivee") { if (J.mode === "duel") { J.phase = "attente"; annoncePc(J, "Arrivé ! 🏁"); annoncerPc(J); effetCh("maison"); } else finPc(J, "arrivee"); return; }
    if (J.mode !== "duel" && J.limite && J.E.tic * PCX.DT >= J.limite) finPc(J, "temps");
  }

  // Le signe d'une couleur, pour qui distingue mal les couleurs : ● ▬ ○ ••
  function signePc(c, x, y, s, n) {
    c.fillStyle = ENCRE_PC; c.strokeStyle = ENCRE_PC; c.lineWidth = s * .42; c.beginPath();
    if (n === 0) { c.arc(x, y, s * .55, 0, 7); c.fill(); }
    else if (n === 1) { c.rect(x - s, y - s * .28, s * 2, s * .56); c.fill(); }
    else if (n === 2) { c.arc(x, y, s * .62, 0, 7); c.stroke(); }
    else { c.arc(x - s * .62, y, s * .42, 0, 7); c.arc(x + s * .62, y, s * .42, 0, 7); c.fill(); }
  }
  // ---------- Le décor : du pré jusqu'aux étoiles ----------
  // Le fond change avec la hauteur : un pré et ses collines au départ, le ciel de jour et ses nuages, le soir, puis la nuit
  // claire, la lune, les étoiles et, tout en haut, une planète. Tout reste pâle : les quatre couleurs du jeu et leur
  // contour d'encre doivent se lire partout. Chaque plan défile moins vite que la piste (plus il est loin, plus il est
  // lent), ce qui donne de la profondeur. Rien ici ne touche au jeu : ce n'est que du dessin.
  const CIEL_PC = [[0, [253, 245, 224]], [650, [224, 242, 252]], [1500, [232, 233, 252]], [2400, [254, 231, 226]], [3600, [238, 226, 250]], [5600, [215, 208, 245]], [9000, [190, 184, 236]]];
  function cielPc(y) {
    let i = 1; while (i < CIEL_PC.length - 1 && y > CIEL_PC[i][0]) i++;
    const a = CIEL_PC[i - 1], b = CIEL_PC[i], p = Math.min(1, Math.max(0, (y - a[0]) / (b[0] - a[0])));
    return `rgb(${a[1].map((v, n) => Math.round(v + (b[1][n] - v) * p)).join(",")})`;
  }
  const aleaPc = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };   // un « hasard » fixe : le décor ne bouge pas d'une image à l'autre
  const CALME_PC = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;                 // mouvement réduit : nuages, oiseaux et ballons ne dérivent pas
  function decorPc(J, c, X, Y) {
    const k = J.k, L = J.l, H = J.h, cam = J.cam, haut = H / k, T = CALME_PC ? 0 : performance.now() / 1000;
    const Yd = (a, p) => H - (a - cam * p) * k, vu = (a, p, m) => a > cam * p - m && a < cam * p + haut + m;   // un plan qui défile à la vitesse p
    const entre = (v, a, b) => Math.min(1, Math.max(0, (v - a) / (b - a))), tour = (x) => ((x % 540) + 540) % 540 - 270;   // dérive d'un bord à l'autre
    const fond = c.createLinearGradient(0, 0, 0, H); fond.addColorStop(0, cielPc(cam + haut)); fond.addColorStop(1, cielPc(cam)); c.fillStyle = fond; c.fillRect(0, 0, L, H);
    c.lineCap = "round"; c.lineJoin = "round";
    // Très loin (vitesse 0,2) : les étoiles, la lune, la planète.
    const nuit = entre(cam, 2700, 4600);
    if (nuit > 0) for (let gy = Math.floor(cam * .2 / 64); gy * 64 < cam * .2 + haut; gy++) for (let gx = -3; gx < 3; gx++) {
      const n = gx * 31 + gy * 57, r = aleaPc(n); if (r > .62) continue;
      const x = X(gx * 64 + aleaPc(n + 1) * 64), y = Yd(gy * 64 + aleaPc(n + 2) * 64, .2), s = (1.6 + 3.2 * aleaPc(n + 3)) * k;
      c.globalAlpha = nuit * (.55 + .45 * Math.sin(T * 1.7 + r * 40)); c.fillStyle = "#fff"; c.beginPath();
      c.moveTo(x, y - s * 1.6); c.quadraticCurveTo(x, y, x + s * 1.6, y); c.quadraticCurveTo(x, y, x, y + s * 1.6); c.quadraticCurveTo(x, y, x - s * 1.6, y); c.quadraticCurveTo(x, y, x, y - s * 1.6); c.fill();
    }
    c.globalAlpha = 1;
    if (vu(385, .2, 70)) { const x = X(-112), y = Yd(385, .2), r = 27 * k;   // le soleil, pâle
      c.fillStyle = "rgba(255,246,206,.55)"; c.beginPath(); c.arc(x, y, r * 1.5, 0, 7); c.fill(); c.fillStyle = "#fff3c4"; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); }
    if (vu(900, .2, 80)) { const x = X(104), y = Yd(900, .2), r = 46 * k;   // la lune
      c.fillStyle = "rgba(255,255,255,.5)"; c.beginPath(); c.arc(x, y, r * 1.22, 0, 7); c.fill(); c.fillStyle = "#fffdf4"; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
      c.fillStyle = "rgba(34,24,79,.07)"; [[-.3, -.25, .24], [.34, .1, .17], [-.08, .45, .13], [.2, -.5, .09]].forEach(q => { c.beginPath(); c.arc(x + q[0] * r, y + q[1] * r, q[2] * r, 0, 7); c.fill(); }); }
    if (vu(1720, .2, 90)) { const x = X(-96), y = Yd(1720, .2), r = 34 * k;   // la planète et son anneau
      c.save(); c.translate(x, y); c.rotate(-.35);
      c.strokeStyle = "rgba(255,255,255,.85)"; c.lineWidth = 5 * k; c.beginPath(); c.ellipse(0, 0, r * 1.85, r * .5, 0, Math.PI, Math.PI * 2); c.stroke();
      c.fillStyle = "#ffc9b8"; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill(); c.save(); c.clip(); c.fillStyle = "rgba(255,255,255,.4)"; c.fillRect(-r, -r * .45, 2 * r, r * .22); c.fillRect(-r, r * .1, 2 * r, r * .32); c.restore();
      c.beginPath(); c.ellipse(0, 0, r * 1.85, r * .5, 0, 0, Math.PI); c.stroke(); c.restore(); }
    // Loin : les montagnes (0,3), puis deux rangs de collines (0,45 et 0,7) et leurs arbres.
    const relief = (p, base, creux, pas, teinte, graine) => { if (!vu(0, p, base + creux + 20)) return; c.fillStyle = teinte; c.beginPath(); c.moveTo(0, H + 4);
      for (let x = -210; x <= 210 + pas; x += pas) { const h = base + creux * aleaPc(graine + x), xm = X(x - pas / 2); if (x === -210) c.lineTo(X(x), Yd(h, p)); else c.quadraticCurveTo(xm, Yd(base + creux * aleaPc(graine + x - .5 * pas) + creux * .5, p), X(x), Yd(h, p)); }
      c.lineTo(L, H + 4); c.closePath(); c.fill(); };
    if (vu(0, .3, 320)) { c.fillStyle = "#e3dbf0"; c.beginPath(); c.moveTo(0, H + 4);   // montagnes : des pointes
      for (let i = 0; i <= 7; i++) { const x = -210 + i * 60; c.lineTo(X(x), Yd(i % 2 ? 190 + 90 * aleaPc(i + 7) : 110 + 40 * aleaPc(i + 3), .3)); } c.lineTo(L, H + 4); c.closePath(); c.fill();
      c.fillStyle = "rgba(255,255,255,.75)"; for (let i = 1; i <= 7; i += 2) { const x = -210 + i * 60, h = 190 + 90 * aleaPc(i + 7), y = Yd(h, .3); c.beginPath(); c.moveTo(X(x), y); c.lineTo(X(x + 13), Yd(h - 30, .3)); c.lineTo(X(x + 4), Yd(h - 24, .3)); c.lineTo(X(x - 3), Yd(h - 33, .3)); c.lineTo(X(x - 13), Yd(h - 30, .3)); c.closePath(); c.fill(); } }
    relief(.45, 84, 50, 90, "#d3e4c3", 11);
    relief(.7, 44, 34, 70, "#bfdba6", 23);
    if (vu(0, .7, 160)) for (let i = 0; i < 6; i++) { const x = -165 + i * 66 + 30 * aleaPc(i + 40), h = 78 + 22 * aleaPc(i + 60), r = (15 + 7 * aleaPc(i + 80)) * k;   // arbres
      c.strokeStyle = "rgba(34,24,79,.3)"; c.lineWidth = 3 * k; c.beginPath(); c.moveTo(X(x), Yd(h - 34, .7)); c.lineTo(X(x), Yd(h, .7)); c.stroke();
      c.fillStyle = i % 2 ? "#9ccb8c" : "#8fc3a0"; c.beginPath(); c.arc(X(x), Yd(h + 8, .7), r, 0, 7); c.fill(); c.fillStyle = "rgba(255,255,255,.22)"; c.beginPath(); c.arc(X(x) - r * .3, Yd(h + 8, .7) - r * .3, r * .45, 0, 7); c.fill(); }
    // À mi-distance (0,45) : les nuages, qui dérivent ; ils s'effacent quand la nuit vient.
    const voile = 1 - .7 * entre(cam, 4200, 6400);
    for (let i = Math.max(0, Math.floor((cam * .45 - 330) / 130)); i < 26; i++) { const a = 175 + i * 130 + 70 * aleaPc(i + 5); if (a > cam * .45 + haut + 60) break;
      const w = (72 + 62 * aleaPc(i + 9)) * k, h = w * .3, x = X(tour(aleaPc(i + 50) * 540 + T * (4 + 7 * aleaPc(i + 70)))), y = Yd(a, .45);
      const forme = (dy, teinte) => { c.fillStyle = teinte; c.beginPath(); c.arc(x - w * .27, y + dy, h * .56, 0, 7); c.arc(x + w * .02, y - h * .36 + dy, h * .82, 0, 7); c.arc(x + w * .3, y - h * .04 + dy, h * .62, 0, 7); c.rect(x - w * .27, y - h * .06 + dy, w * .57, h * .62); c.fill(); };
      c.globalAlpha = voile; forme(3.5 * k, "rgba(34,24,79,.07)"); forme(0, "#fff"); }
    c.globalAlpha = 1;
    // Plus près (0,6) : des oiseaux et deux montgolfières.
    [240, 410, 600, 830].forEach((a, i) => { if (!vu(a, .6, 40)) return; c.strokeStyle = "rgba(34,24,79,.34)"; c.lineWidth = 1.8 * k;
      for (let j = 0; j < 3; j++) { const x = X(tour(aleaPc(i + 90) * 540 + (i % 2 ? -1 : 1) * T * (15 + 4 * i)) + j * 17 - (j === 1 ? 4 : 0)), y = Yd(a + (j === 1 ? 9 : 0), .6), e = (5.5 + j) * k, b = (2.2 + 1.8 * Math.sin(T * 7 + i + j)) * k;
        c.beginPath(); c.moveTo(x - e, y - b); c.quadraticCurveTo(x - e * .4, y - b - 2 * k, x, y); c.quadraticCurveTo(x + e * .4, y - b - 2 * k, x + e, y - b); c.stroke(); } });
    [[560, -116, 30, "#ffab99", "#fff3e6"], [1480, 120, 24, "#ffc78a", "#fff6e6"]].forEach((m, i) => { if (!vu(m[0], .6, 110)) return;
      const x = X(m[1] + 7 * Math.sin(T * .4 + i * 2)), y = Yd(m[0] + 5 * Math.sin(T * .7 + i), .6), r = m[2] * k;
      c.strokeStyle = "rgba(34,24,79,.4)"; c.lineWidth = 1.2 * k; c.beginPath(); c.moveTo(x - r * .62, y + r * .78); c.lineTo(x - r * .2, y + r * 1.62); c.moveTo(x + r * .62, y + r * .78); c.lineTo(x + r * .2, y + r * 1.62); c.stroke();
      c.save(); c.beginPath(); c.arc(x, y, r, 0, 7); c.clip(); c.fillStyle = m[3]; c.fillRect(x - r, y - r, 2 * r, 2 * r); c.fillStyle = m[4]; c.fillRect(x - r * .62, y - r, r * .4, 2 * r); c.fillRect(x + r * .22, y - r, r * .4, 2 * r); c.restore();
      c.strokeStyle = "rgba(34,24,79,.45)"; c.lineWidth = 1.8 * k; c.beginPath(); c.arc(x, y, r, 0, 7); c.stroke(); c.fillStyle = "#b98a5f"; c.fillRect(x - r * .24, y + r * 1.6, r * .48, r * .36); c.strokeRect(x - r * .24, y + r * 1.6, r * .48, r * .36); });
    // Le pré du départ (vitesse de la piste) : herbe, touffes et fleurs, sous la ligne de sol.
    const y0 = Y(0); if (y0 < H + 6) { c.fillStyle = "#b5d894"; c.fillRect(0, y0, L, H - y0 + 6); c.fillStyle = "rgba(255,255,255,.16)"; c.fillRect(0, y0, L, 7 * k);
      for (let i = 0; i < 9; i++) { const x = X(-168 + i * 42 + 22 * aleaPc(i + 100)), y = y0 + (16 + 34 * aleaPc(i + 120)) * k;
        if (i % 3 === 1) { c.fillStyle = "#fff"; for (let q = 0; q < 5; q++) { c.beginPath(); c.arc(x + 3.4 * k * Math.cos(q * 1.257), y + 3.4 * k * Math.sin(q * 1.257), 2.3 * k, 0, 7); c.fill(); } c.fillStyle = "#ff9d8a"; c.beginPath(); c.arc(x, y, 2.2 * k, 0, 7); c.fill(); }
        else { c.strokeStyle = "rgba(34,24,79,.28)"; c.lineWidth = 1.6 * k; c.beginPath(); c.moveTo(x - 5 * k, y); c.lineTo(x - 2 * k, y - 7 * k); c.moveTo(x, y); c.lineTo(x, y - 9 * k); c.moveTo(x + 5 * k, y); c.lineTo(x + 2 * k, y - 7 * k); c.stroke(); } }
      c.fillStyle = ENCRE_PC; c.fillRect(0, y0 - 1.5, L, 3); }
    c.lineCap = "butt"; c.lineJoin = "miter";
  }
  function dessinerPc(J, dt) {
    const c = J.ctx, k = J.k, E = J.E, P = J.P, t = E.tic * PCX.DT, L = J.l, H = J.h, R = PCX.RAYON, Q = PCX.QUART;
    // La caméra suit la bille (un peu sous le milieu), sans descendre sous le sol du départ.
    const cible = Math.max(-70, E.y - H / k * .4); J.cam += (cible - J.cam) * Math.min(1, dt * 9);
    const X = (x) => L / 2 + x * k, Y = (y) => H - (y - J.cam) * k, bas = J.cam - 40, haut = J.cam + H / k + 40;
    c.setTransform(J.dpr, 0, 0, J.dpr, 0, 0); decorPc(J, c, X, Y);
    c.strokeStyle = "rgba(34,24,79,.1)"; c.lineWidth = 2; c.setLineDash([2, 10]); c.beginPath(); c.moveTo(L / 2, 0); c.lineTo(L / 2, H); c.stroke(); c.setLineDash([]);
    c.font = `800 ${Math.round(11 * k + 2)}px system-ui, sans-serif`; c.textBaseline = "middle";
    // Paliers, arrivée (le sol du départ est dans le décor).
    P.paliers.forEach((p, i) => { if (!i || p.y < bas || p.y > haut) return; const y = Y(p.y), fait = i <= E.palier; c.strokeStyle = fait ? "#2f9a35" : "rgba(34,24,79,.45)"; c.lineWidth = 2.5; c.setLineDash([9, 6]); c.beginPath(); c.moveTo(0, y); c.lineTo(L, y); c.stroke(); c.setLineDash([]);
      c.fillStyle = fait ? "#2f9a35" : "rgba(34,24,79,.6)"; c.textAlign = "left"; c.fillText(`Palier ${i}${fait ? " ✓" : ""}`, 8, y - 9 * k - 2); });
    if (P.arrivee < haut) { const y = Y(P.arrivee), s = L / 18; for (let i = 0; i < 18; i++) for (let j = 0; j < 2; j++) { c.fillStyle = (i + j) % 2 ? ENCRE_PC : "#fff"; c.fillRect(i * s, y - (j + 1) * s, s + .5, s + .5); } }
    // Pastilles encore à prendre : un losange de la couleur qu'elles donnent.
    for (let i = E.iCh; i < P.changeurs.length; i++) { const p = P.changeurs[i]; if (p.y > haut) break; if (p.y < bas) continue; const x = X(0), y = Y(p.y), s = 13 * k;
      c.beginPath(); c.moveTo(x, y - s); c.lineTo(x + s, y); c.lineTo(x, y + s); c.lineTo(x - s, y); c.closePath(); c.fillStyle = COULEURS_PC[p.vers]; c.fill(); c.strokeStyle = ENCRE_PC; c.lineWidth = 2.5; c.stroke(); signePc(c, x, y, 4.2 * k, p.vers); }
    // Obstacles : un contour d'encre, puis les couleurs, puis les signes.
    for (const g of P.groupes) { if (g.haut < bas) continue; if (g.bas > haut) break;
      for (const o of g.parts) {
        if (o.t === "a") { const x = X(0), y = Y(o.cy), r = o.R * k;
          c.lineCap = "butt"; c.strokeStyle = ENCRE_PC; c.lineWidth = (o.e + 5) * k; c.beginPath(); c.arc(x, y, r, 0, 7); c.stroke();
          for (let i = 0; i < 4; i++) { const a = o.ph + o.w * t + i * Q, n = ((o.c0 + (o.m ? -i : i)) % 4 + 4) % 4; c.strokeStyle = COULEURS_PC[n]; c.lineWidth = o.e * k; c.beginPath(); c.arc(x, y, r, -a - .02, -(a + Q) + .02, true); c.stroke();
            signePc(c, x + r * Math.cos(a + Q / 2), y - r * Math.sin(a + Q / 2), 3.6 * k, n); }
        } else if (o.t === "b") { const y = Y(o.cy), e = o.e * k, dec = o.ph + o.v * t, j0 = Math.floor((-PCX.LARGEUR / 2 - dec) / o.L);
          c.fillStyle = ENCRE_PC; c.fillRect(0, y - e / 2 - 2.5 * k, L, e + 5 * k);
          for (let j = j0; dec + j * o.L < PCX.LARGEUR / 2; j++) { const n = ((o.c0 + j) % 4 + 4) % 4, x0 = X(dec + j * o.L); c.fillStyle = COULEURS_PC[n]; c.fillRect(x0 + 1.5 * k, y - e / 2, o.L * k - 3 * k, e); signePc(c, x0 + o.L * k / 2, y, 3.8 * k, n); }
        } else { const x = X(o.cx), y = Y(o.cy); c.lineCap = "round";
          for (let pass = 0; pass < 2; pass++) for (let i = 0; i < 4; i++) { const a = o.ph + o.w * t + i * Q, n = (o.c0 + i) % 4, x1 = x + o.A * k * Math.cos(a), y1 = y - o.A * k * Math.sin(a);
            c.strokeStyle = pass ? COULEURS_PC[n] : ENCRE_PC; c.lineWidth = (o.e + (pass ? 0 : 5)) * k; c.beginPath(); c.moveTo(x, y); c.lineTo(x1, y1); c.stroke(); if (pass) signePc(c, x + o.A * k * .62 * Math.cos(a), y - o.A * k * .62 * Math.sin(a), 3.2 * k, n); }
          c.fillStyle = ENCRE_PC; c.beginPath(); c.arc(x, y, 9 * k, 0, 7); c.fill(); }
      } }
    // L'adversaire : un anneau pointillé à la hauteur qu'il a annoncée (elle glisse d'une annonce à la suivante).
    if (J.mode === "duel" && J.autre) { J.autreY += ((J.autre.hauteur || 0) - J.autreY) * Math.min(1, dt * 4); const y = Y(Math.max(R, J.autreY)); if (y > -20 && y < H + 20) { c.globalAlpha = .55; c.strokeStyle = ENCRE_PC; c.lineWidth = 2.5; c.setLineDash([4, 4]); c.beginPath(); c.arc(X(0), y, R * k, 0, 7); c.stroke(); c.setLineDash([]);
      c.fillStyle = ENCRE_PC; c.textAlign = "left"; c.fillText(J.autre.pseudo || "", X(0) + (R + 6) * k, y); c.globalAlpha = 1; } }
    // La bille, ou ses éclats après un choc.
    if (E.gel > 0 && J.eclats) { const p = 1 - E.gel / PCX.GEL; c.fillStyle = COULEURS_PC[J.eclats.c]; c.strokeStyle = ENCRE_PC; c.lineWidth = 1.5;
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + .3, d = (10 + 46 * p) * k; c.globalAlpha = 1 - p; c.beginPath(); c.arc(X(0) + d * Math.cos(a), Y(J.eclats.y) - d * Math.sin(a) + 30 * p * p * k, (5 - 3 * p) * k, 0, 7); c.fill(); c.stroke(); } c.globalAlpha = 1; }
    else if (!(J.clos && J.format.survie && J.eclats)) { const x = X(0), y = Y(E.y); c.beginPath(); c.arc(x, y, R * k, 0, 7); c.fillStyle = COULEURS_PC[E.couleur]; c.fill(); c.strokeStyle = ENCRE_PC; c.lineWidth = 2.5; c.stroke(); signePc(c, x, y, 4.4 * k, E.couleur); }
  }

  // ---------- Fin de partie ----------
  function finPc(J, raison) {
    if (J.clos) return; J.clos = true; J.phase = "fin"; fermerConfirmation(); barreBac(false);
    const z = $("pc-fin"), E = J.E, secondes = E.tic * PCX.DT, m = PCX.metres(E.haut), q = $("pc-quitter"); if (q) q.classList.add("hidden");
    let titre, corps, boutons, gagne = false, xp = "";
    if (J.mode === "niveau") {
      const n = J.niveau, suivant = PCX.NIVEAUX[n.id]; gagne = raison === "arrivee";
      if (gagne) { const nb = PCX.etoiles(n, secondes, E.chutes), r = PCX.noterNiveau(profilDefi(), n.id, nb, secondes);
        titre = `🏁 Niveau ${n.id} réussi !`; corps = `${etoilesPc(nb)}<br>${secondesPc(secondes)} · ${E.chutes ? pluriel(E.chutes, "choc") : "aucun choc"}${r.record ? " · record !" : ""}<br><small>${nb === 3 ? "Trois étoiles : parfait." : nb === 2 ? "La troisième étoile : sans aucun choc." : `La deuxième étoile : en ${n.cible} s ou moins.`}</small>`; }
      else { titre = "⏱ Temps écoulé"; corps = `Tu étais à ${m} m sur ${PCX.metres(J.P.arrivee)}.`; }
      boutons = boutonsNiveauFin(gagne, `<button class="btn btn-large" data-rejouer>Rejouer</button>`, gagne && suivant ? `<button class="btn btn-large" data-suivant="${suivant.id}">Niveau ${suivant.id}</button>` : "") + rangFin("pc-accueil", visiteurDefi ? "Niveaux, défis ou course" : "Niveaux et défis");
      journalPc("partie_finie", { mode: "niveau", niveau: n.id, gagne, chutes: E.chutes, secondes: Math.round(secondes) });
    } else if (J.mode === "defi") {
      const r = PCX.noterDefi(profilDefi(), J.id, m, J.jour), d = PCX.memoire(profilDefi()).defis[J.id]; gagne = r.record && m > 0;
      titre = `${J.format.survie ? "🎯" : "⚡"} ${m} m`; corps = `${J.format.nom}${raison === "arrivee" ? " : tu es arrivé au bout du parcours !" : ""}<br>${r.record ? "<strong>Nouveau record !</strong>" : `Ton record : ${d.record} m`}${J.format.survie ? "" : ` · aujourd'hui : ${d.duJour} m`}`;
      boutons = `<button class="btn primary btn-large" data-rejouer>Rejouer</button>` + rangFin("pc-accueil", visiteurDefi ? "Niveaux, défis ou course" : "Niveaux et défis");
      journalPc("partie_finie", { mode: "defi", defi: J.id, metres: m, chutes: E.chutes });
    } else {
      const g = etatDuelPc, moi = g.membres.find(x => x.moi), autre = g.membres.find(x => !x.moi); gagne = g.manche.gagnant === g.manche.mon_siege;
      titre = titreFinDuelPc(g); corps = `${detailFinDuelPc(g)}${detailFinDuelPc(g) ? "<br>" : ""}Toi ${moi.victoires} · ${esc(autre.pseudo)} ${autre.victoires}`;
      boutons = `${g.ouvert ? `${htmlRejouer("Rejouer", 0, 2, false, "pc-revanche")}` : `<p class="small" style="margin:0">Cette course est fermée.</p>`}<button class="btn btn-large" id="pc-accueil">${duelPc.conv ? "Retour à la conversation" : "Retour à Passe-couleur"}</button>${boutonAutresJeux()}`;
      const quitte = g.manche.fin === "abandon" && !gagne && g.manche.gagnant !== 2;
      if (!quitte) xp = xpDirect("couleur", g.code + "-" + g.manche.numero, gagne, true);
      journalPc("partie_finie", { mode: "duel", format: g.format, gagne, nul: g.manche.gagnant === 2, fin: g.manche.fin });
    }
    if (J.mode !== "duel") xp = xpSeul("couleur", J, gagne);
    annoncePc(J, "");
    z.innerHTML = `<div class="panel p4-resultat"><h2 id="pc-titre-fin" tabindex="-1">${titre}</h2><p>${corps}</p>${xp}<div class="actions-fin">${boutons}</div></div>`; brancherNav(z);
    const rj = z.querySelector("[data-rejouer]"); if (rj) rj.addEventListener("click", () => lancerSoloPc(J.mode, J.id));
    const sv = z.querySelector("[data-suivant]"); if (sv) sv.addEventListener("click", () => lancerSoloPc("niveau", Number(sv.dataset.suivant)));
    $("pc-accueil").addEventListener("click", () => J.mode === "duel" ? quitterDuelPc() : ouvrirCouleur());
    const rv = $("pc-revanche"); if (rv) rv.addEventListener("click", () => { debloquerSonCh(); appelDuelPc("pc_rejouer", rv); });
    effetCh(gagne ? "victoire" : J.mode === "duel" && etatDuelPc.manche.gagnant !== 2 ? "defaite" : "tour", gagne ? [60, 40, 60, 40, 160] : 0); if (gagne) confettis();
    setTimeout(() => { if (jeuPc !== J) return; const t = $("pc-titre-fin"); if (t) { t.focus({ preventScroll: true }); z.scrollIntoView({ behavior: "smooth", block: "nearest" }); } }, 600);
  }
