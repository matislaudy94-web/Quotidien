// Défi express : ce que le joueur voit et touche. Chargé à la demande par index.html (« Jeux chargés à la demande »), dont il partage les noms.
"use strict";

  const lienDefi = (code) => location.origin + location.pathname + "?defi=" + code;

  function ouvrirDefi(depuisAmis) {
    defiDepuisAmis = depuisAmis === true; // les boutons passent leur événement : seul un vrai « true » compte
    quitterJeuPrincipal();
    if (!defiOuvertTrace) { defiOuvertTrace = true; journalDefi("ouverture", {}); }
    rendreDefiAccueil(); afficherEcran("defi");
  }

  function rendreDefiAccueil() {
    const ed = DF.lire(profilDefi()), el = $("ecran-defi");
    el.innerHTML = `${visiteurDefi ? `<p class="visiteur-defi">Quotidien est un jeu de mots en cours de test. Ici, tu joues seulement au Défi.</p>` : ""}
      <span class="mode-badge defi">Défi express</span><h2 class="titre-ecran" style="margin-top:4px">30 secondes pour aller le plus loin</h2>${boutonRegles("defi")}
      <div class="panel" style="margin-top:8px"><div class="actions-fin"><button class="btn primary btn-large" id="defi-solo">Jouer en solo</button>
        <div class="rang"><button class="btn" id="defi-creer">Créer un groupe</button><button class="btn" id="defi-rejoindre">J'ai un code</button></div></div>
        <p class="small" style="margin:8px 0 0">En groupe (2 à 6), comme au petit bac : l'hôte lance la manche, tout le monde joue en même temps le même tirage, et chaque manche rapporte des points.</p>
        <details class="regles-bref"${ed.parties || ed.salons.length ? "" : " open"}><summary class="pli">Les règles en bref</summary><ul class="regles-defi">
        <li>Tu démarres avec <strong>30 secondes pour toute la partie</strong>.</li>
        <li>Chaque groupe trouvé <strong>rajoute 2 secondes</strong>, chaque erreur <strong>en retire 2</strong>. La partie s'arrête quand le chrono tombe à zéro.</li>
        <li>Regroupe les mots par catégorie : touche les mots d'un même groupe, la vérification est automatique.</li>
        <li>Les paliers grandissent : de 2 groupes de 2 mots jusqu'à 4 groupes de 3 (30 paliers).</li>
        <li>Les mots sont tirés au hasard à chaque partie. Le chrono ne s'arrête pas si tu quittes l'écran.</li></ul></details></div>
      <div class="carte-xp"><div class="ligne"><div class="niv">${ed.record ? `${ed.record.paliers} <small>palier${ed.record.paliers > 1 ? "s" : ""}</small>` : "– <small>pas encore de record</small>"}</div><div class="xp-txt">Record</div></div>
        <div class="sous">${ed.record ? `atteint en ${fmtDuree(ed.record.temps_ms)} · ` : ""}${ed.parties} partie${ed.parties > 1 ? "s" : ""} jouée${ed.parties > 1 ? "s" : ""}${!ed.record && ed.ancienRecord ? ` · ancien record (anciennes règles, 30 s par palier) : ${ed.ancienRecord.paliers} palier${ed.ancienRecord.paliers > 1 ? "s" : ""}` : ""}</div></div>
      <div id="defi-form"></div>
      ${ed.salons.length ? `<div class="panel"><h2>Mes groupes</h2>${ed.salons.slice(0, 6).map(x => `<div class="actions" style="justify-content:space-between;align-items:center;margin:6px 0;flex-wrap:nowrap"><span><strong>${esc(x.titre || x.code)}</strong> <span class="small">· ${esc(x.code)}</span></span><button class="btn" data-groupe="${esc(x.code)}">Ouvrir</button></div>`).join("")}</div>` : ""}`;
    $("defi-solo").addEventListener("click", () => lancerDefi({ graine: DF.nouvelleGraine(), groupe: null }));
    $("defi-creer").addEventListener("click", () => formulaireGroupe("creer"));
    $("defi-rejoindre").addEventListener("click", () => formulaireGroupe("rejoindre"));
    el.querySelectorAll("[data-groupe]").forEach(b => b.addEventListener("click", () => ouvrirGroupe(b.dataset.groupe)));
    brancherNav(el);
  }

  // Formulaire de pseudo (gardé dans le navigateur pour la prochaine fois).
  function formulairePseudo(suite, cible) {
    const zone = cible || $("defi-form");
    zone.innerHTML = `<div class="panel"><h2>Ton pseudo</h2><p class="small">Visible par les joueurs du défi. Un surnom suffit (16 caractères au plus).</p>
      <form id="form-pseudo"><input class="champ" id="champ-pseudo" maxlength="16" autocomplete="nickname" value="${esc(store.get("quotidien_pseudo") || "")}" placeholder="Ex. Mat" required>
      <div class="actions" style="margin-top:10px"><button class="btn primary btn-large" type="submit">Continuer</button></div>
      <p class="small" id="pseudo-err" style="color:#c0392b"></p></form></div>`;
    zone.scrollIntoView({ behavior: "smooth", block: "center" });
    const f = $("form-pseudo");
    f.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const v = $("champ-pseudo").value.trim().replace(/[<>"&]/g, "").slice(0, 16);
      if (!v) { $("pseudo-err").textContent = "Choisis un pseudo."; return; }
      store.set("quotidien_pseudo", v);
      const b = f.querySelector("button"); b.disabled = true; b.textContent = "Un instant…";
      try { await suite(v); } catch (e) { $("pseudo-err").textContent = "Connexion impossible. Vérifie ta connexion puis réessaie."; b.disabled = false; b.textContent = "Continuer"; }
    });
  }
  const lienGroupe = (code) => location.origin + location.pathname + "?groupe=" + code;

  function formulaireGroupe(type) {
    const zone = $("defi-form");
    zone.innerHTML = `<div class="panel"><h2>${type === "creer" ? "Créer un groupe" : "Rejoindre un groupe"}</h2>
      <form id="form-groupe">
        ${type === "creer" ? `<label class="small" for="champ-nom">Nom du groupe</label><input class="champ" id="champ-nom" maxlength="16" placeholder="Ex. Les cousins" style="margin-bottom:10px">`
          : `<label class="small" for="champ-code">Code du groupe (6 caractères)</label><input class="champ" id="champ-code" maxlength="6" autocapitalize="characters" autocomplete="off" placeholder="Ex. 4C59K7" style="margin-bottom:10px;text-transform:uppercase" required>`}
        <label class="small" for="champ-pseudo">Ton pseudo (visible par le groupe)</label>
        <input class="champ" id="champ-pseudo" maxlength="16" autocomplete="nickname" value="${esc(store.get("quotidien_pseudo") || "")}" placeholder="Ex. Mat" required>
        <div class="actions" style="margin-top:10px"><button class="btn primary btn-large" type="submit">${type === "creer" ? "Créer le groupe" : "Rejoindre"}</button></div>
        <p class="small" id="groupe-err" style="color:#c0392b"></p></form></div>`;
    zone.scrollIntoView({ behavior: "smooth", block: "center" });
    $("form-groupe").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const pseudo = $("champ-pseudo").value.trim().replace(/[<>"&]/g, "").slice(0, 16);
      if (!pseudo) { $("groupe-err").textContent = "Choisis un pseudo."; return; }
      store.set("quotidien_pseudo", pseudo);
      const bt = ev.target.querySelector("button"); bt.disabled = true; bt.textContent = "Un instant…";
      try {
        if (type === "creer") {
          const r = await API.rpc("g_creer", { p_joueur: joueurDefi(), p_pseudo: pseudo, p_nom: ($("champ-nom").value || "").trim() });
          if (!r || !r.ok) throw new Error(RAISONS_G[r && r.raison] || "Création impossible.");
          journalDefi("groupe_cree", {});
          return ouvrirGroupe(r.code, true);
        }
        const code = ($("champ-code").value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
        const r = await API.rpc("g_rejoindre", { p_code: code, p_joueur: joueurDefi(), p_pseudo: pseudo });
        if (!r || !r.ok) throw new Error(RAISONS_G[r && r.raison] || "Impossible de rejoindre ce groupe.");
        if (!r.deja) journalDefi("groupe_rejoint", {});
        ouvrirGroupe(code);
      } catch (e) { $("groupe-err").textContent = e.message && !/fetch|abort/i.test(e.message) ? e.message : "Connexion impossible. Vérifie ta connexion puis réessaie."; bt.disabled = false; bt.textContent = type === "creer" ? "Créer le groupe" : "Rejoindre"; }
    });
  }

  function arreterSondeGroupe() { clearInterval(sondeGroupe); sondeGroupe = null; clearInterval(minuterieCompteManche); minuterieCompteManche = null; }

  async function ouvrirGroupe(code, vientDeCreer) {
    defiDepuisAmis = true;
    quitterJeuPrincipal(); arreterSondeGroupe();
    groupeOuvert = { code: String(code).toUpperCase(), vientDeCreer: !!vientDeCreer }; dernierEtatGroupe = null; departAuto = null;
    afficherEcran("defi");
    $("ecran-defi").innerHTML = `<span class="mode-badge defi">Groupe</span><div class="panel"><span class="spin" aria-hidden="true"></span> Chargement du groupe…</div>`;
    await rafraichirGroupe();
    // Mise à jour toutes les 2,5 s tant que l'écran du groupe est affiché (présence, lancement, résultats en direct).
    sondeGroupe = setInterval(() => { if (ecranCourant !== "defi" || !groupeOuvert || document.hidden) return; rafraichirGroupe(); }, 2500);
  }

  async function rafraichirGroupe() {
    if (!groupeOuvert) return;
    const code = groupeOuvert.code;
    let g;
    try { g = await API.rpc("g_etat", { p_code: code, p_joueur: joueurDefi() }); }
    catch (e) { if (!dernierEtatGroupe) { $("ecran-defi").innerHTML = `<div class="panel"><h2>Connexion impossible</h2><p>Vérifie ta connexion, puis réessaie.</p><div class="actions-fin"><button class="btn primary btn-large" id="g-reessayer">Réessayer</button></div></div>`; $("g-reessayer").addEventListener("click", () => ouvrirGroupe(code)); } return; }
    if (!groupeOuvert || groupeOuvert.code !== code || ecranCourant !== "defi") return;
    if (!g || !g.existe) { arreterSondeGroupe(); $("ecran-defi").innerHTML = `<div class="panel"><h2>Groupe introuvable</h2><p>Ce lien ou ce code ne correspond à aucun groupe. Vérifie qu'il a été copié en entier.</p><div class="actions-fin"><button class="btn primary btn-large" id="g-solo">Jouer au Défi en solo</button></div></div>`; $("g-solo").addEventListener("click", ouvrirDefi); return; }
    decalageServeur = Date.parse(g.maintenant) - Date.now();
    if (g.membre) DF.memoriserSalon(profilDefi(), { code: g.code, titre: g.nom, cree: new Date().toISOString() });
    publierAvatarSiBesoin(g);
    // Badge Champion : gagner une manche terminée avec au moins 2 classés
    const mt = g.manche;
    if (mt && mt.statut === "terminee") { const cl = mt.resultats.filter(r => r.termine).sort(DF.comparer); if (cl.length >= 2 && cl[0].moi && DF.comparer(cl[0], cl[1]) < 0) { const b = DF.marquerChampion(profilDefi()); if (b) toastNav("Badge débloqué : " + b.icone + " " + b.nom); } }
    const signature = JSON.stringify([g.membres, g.manche, g.general, g.membre, g.hote]);
    const actif = document.activeElement;
    const saisie = actif && actif.tagName === "INPUT" && $("ecran-defi").contains(actif);
    if (signature !== dernierEtatGroupe && !saisie) { dernierEtatGroupe = signature; rendreGroupe(g); }
    gererCompteManche(g);
  }

  function htmlManche(g) {
    const m = g.manche, prochain = m ? m.numero + 1 : 1, nb = g.membres.length;
    const hoteNom = (g.membres.find(x => x.hote) || {}).pseudo || "l'hôte";
    const boutonLancer = (n) => g.hote ? `<button class="btn primary btn-large" id="g-lancer" ${nb < 2 ? "disabled" : ""}>Lancer la manche ${n}</button>
        ${nb < 2 ? `<p class="small" style="margin:6px 0 0">Il faut au moins 2 membres. Envoie le lien ou le code à tes amis.</p>` : `<p class="small" style="margin:6px 0 0">Tout le monde démarre ensemble après un compte à rebours de 5 secondes.</p>`}`
      : `<p style="margin:0"><span class="spin" aria-hidden="true" style="border-top-color:var(--c3)"></span> En attente : <strong>${esc(hoteNom)}</strong> lance la manche ${n}.</p><p class="small" style="margin:6px 0 0">Reste sur cet écran : la partie démarrera toute seule.</p>`;
    if (!m) return `<h2>Manche 1</h2>${boutonLancer(1)}`;
    const classes = m.resultats.filter(r => r.termine).sort(DF.comparer), enCours = m.resultats.filter(r => !r.termine);
    const pts = (i) => { // points du petit bac, égalités comprises
      const r = classes[i]; const rang = classes.findIndex(x => DF.comparer(x, r) === 0); return classes.length - rang; };
    const tableau = (m.resultats.length ? `<table class="classement">${classes.map((r, i) => { const rang = classes.findIndex(x => DF.comparer(x, r) === 0);
        return `<tr class="${r.moi ? "moi" : ""}"><td class="rang">${["🥇", "🥈", "🥉"][rang] || rang + 1}</td><td>${htmlNomJoueur(g, r)}</td><td class="num">${r.paliers} pal.</td><td class="num small">${fmtDuree(r.temps_ms)}</td>${m.statut === "terminee" ? `<td class="num">+${pts(i)} pt${pts(i) > 1 ? "s" : ""}</td>` : ""}</tr>`; }).join("")}
        ${enCours.map(r => `<tr class="${r.moi ? "moi" : ""}"><td class="rang">⏳</td><td>${htmlNomJoueur(g, r)}</td><td class="num small" colspan="${m.statut === "terminee" ? 3 : 2}">${m.statut === "terminee" ? "abandon" : "joue…"}</td></tr>`).join("")}</table>` : "");
    if (m.statut === "compte_a_rebours") return `<h2>Manche ${m.numero}</h2>${m.je_participe ? `<div class="compte"><span class="compte-lib">Départ dans</span><span class="compte-chiffres" id="compte-manche">5</span></div>` : `<p>La manche ${m.numero} démarre. Tu es arrivé après son lancement : tu joueras la suivante.</p>`}`;
    if (m.statut === "en_cours") {
      const r = m.mon_resultat;
      let haut;
      if (!m.je_participe) haut = `<p>La manche ${m.numero} est en cours. Tu es arrivé après son lancement : tu joueras la suivante.</p>`;
      else if (!r) haut = `<button class="btn primary btn-large" id="g-jouer">Jouer la manche ${m.numero}</button><p class="small" style="margin:6px 0 0">Une seule partie par manche.</p>`;
      else if (!r.termine) haut = `<p>Ta partie de la manche ${m.numero} a été interrompue : elle sera comptée au dernier palier réussi.</p>`;
      else haut = `<p><strong>Ton score : ${r.paliers} palier${r.paliers > 1 ? "s" : ""}</strong> en ${fmtDuree(r.temps_ms)}. En attente des autres joueurs…</p>`;
      return `<h2>Manche ${m.numero} en cours</h2>${haut}${tableau}${g.hote && m.cloturable ? `<div class="actions-fin"><button class="btn btn-large" id="g-clore">Clore la manche</button><p class="small" style="margin:0">Les membres qui n'ont pas joué ne marquent pas de point.</p></div>` : ""}`;
    }
    return `<h2>Résultats de la manche ${m.numero}</h2>${tableau || `<p class="small">Personne n'a joué cette manche.</p>`}<div class="actions-fin">${boutonLancer(prochain)}</div>`;
  }

  function rendreGroupe(g) {
    const el = $("ecran-defi");
    if (!g.membre) {
      el.innerHTML = `${visiteurDefi ? `<p class="visiteur-defi">Quotidien est un jeu de mots en cours de test. Ici, tu joues seulement au Défi.</p>` : ""}
        <span class="mode-badge defi">Groupe</span><h2 class="titre-ecran" style="margin-top:4px">${esc(g.nom)}</h2>
        <p class="sous-ecran">${g.membres.length}/${g.max_membres} membres. On joue des manches de Défi express ensemble, comme au petit bac.</p>
        <div class="panel" style="margin-top:8px"><h2>Déjà dans le groupe</h2>${htmlJoueurs(g.membres)}</div>
        ${!g.ouvert ? `<div class="panel"><p>Ce groupe est fermé.</p></div>` : g.membres.length >= g.max_membres ? `<div class="panel"><p>Ce groupe est complet (${g.max_membres} membres).</p></div>`
          : `<div class="panel"><h2>Rejoindre le groupe</h2><form id="form-rejoindre"><label class="small" for="champ-pseudo">Ton pseudo (visible par le groupe)</label>
            <input class="champ" id="champ-pseudo" maxlength="16" autocomplete="nickname" value="${esc(store.get("quotidien_pseudo") || "")}" placeholder="Ex. Mat" required>
            <div class="actions" style="margin-top:10px"><button class="btn primary btn-large" type="submit">Rejoindre</button></div><p class="small" id="groupe-err" style="color:#c0392b"></p></form></div>`}
        ${visiteurDefi ? `<div class="actions" style="margin-top:16px"><button class="lien-discret" id="g-retour">Retour au Défi</button></div>` : ""}`;
      const f = $("form-rejoindre");
      if (f) f.addEventListener("submit", async (ev) => {
        ev.preventDefault(); const pseudo = $("champ-pseudo").value.trim().replace(/[<>"&]/g, "").slice(0, 16); if (!pseudo) return;
        store.set("quotidien_pseudo", pseudo); const bt = f.querySelector("button"); bt.disabled = true;
        try { const r = await API.rpc("g_rejoindre", { p_code: g.code, p_joueur: joueurDefi(), p_pseudo: pseudo });
          if (!r || !r.ok) { $("groupe-err").textContent = RAISONS_G[r && r.raison] || "Impossible de rejoindre."; bt.disabled = false; return; }
          journalDefi("groupe_rejoint", {}); dernierEtatGroupe = null; document.activeElement.blur(); rafraichirGroupe();
        } catch (e) { $("groupe-err").textContent = "Connexion impossible."; bt.disabled = false; }
      });
      if ($("g-retour")) $("g-retour").addEventListener("click", () => { arreterSondeGroupe(); groupeOuvert = null; ouvrirDefi(true); });
      return;
    }
    el.innerHTML = `${visiteurDefi ? `<p class="visiteur-defi">Quotidien est un jeu de mots en cours de test. Ici, tu joues seulement au Défi.</p>` : ""}
      <span class="mode-badge defi">Groupe${g.hote ? " · tu es l'hôte" : ""}</span>
      <h2 class="titre-ecran" style="margin-top:4px">${esc(g.nom)}</h2>
      <p class="sous-ecran">Code <strong id="g-code">${esc(g.code)}</strong> · ${g.membres.length}/${g.max_membres} membres · ${g.manches_jouees} manche${g.manches_jouees > 1 ? "s" : ""} jouée${g.manches_jouees > 1 ? "s" : ""}</p>
      ${htmlAPrevenir(g.code)}
      <div class="panel" style="margin-top:8px"><h2>Membres</h2>
        ${htmlJoueurs(g.membres)}
        <p class="small" style="margin:10px 0 0">« Connecté » : dans le groupe en ce moment.</p>
        ${g.membres.length < g.max_membres ? `<details ${groupeOuvert.vientDeCreer || g.membres.length < 2 ? "open" : ""} style="margin-top:10px"><summary class="small" style="cursor:pointer;font-weight:800">Inviter des amis (encore ${g.max_membres - g.membres.length} place${g.max_membres - g.membres.length > 1 ? "s" : ""})</summary>
          <div class="linkbox" style="margin-top:8px"><input readonly value="${lienGroupe(g.code)}" aria-label="Lien du groupe"><button class="btn" data-copie>Copier</button></div>
          <div class="actions" style="margin-top:8px"><button class="btn btn-large" id="g-partager">Partager l'invitation</button></div>
          <p class="small lien-partage hidden" id="g-copie">Invitation copiée : colle-la dans une conversation.</p></details>` : ""}</div>
      ${zoneAmisSalon("g-amis", "defi", g)}
      <div class="panel" id="g-manche">${htmlManche(g)}</div>
      ${g.general.some(x => x.manches) ? `<div class="panel"><h2>Classement général</h2><table class="classement">${g.general.map((x) => { const i = g.general.findIndex(y => y.points === x.points && y.victoires === x.victoires && y.paliers === x.paliers); return `<tr class="${x.moi ? "moi" : ""}"><td class="rang">${["🥇", "🥈", "🥉"][i] || i + 1}</td><td>${htmlNomJoueur(g, x)}</td><td class="num">${x.points} pt${x.points > 1 ? "s" : ""}</td><td class="num small">${x.victoires} victoire${x.victoires > 1 ? "s" : ""}</td></tr>`; }).join("")}</table>
        <p class="small" style="margin:8px 0 0">Points par manche : le premier marque autant de points qu'il y a de joueurs classés, le dernier 1 point. Dans une manche, à égalité de paliers, le plus rapide passe devant. Au général, à égalité de points : le plus de victoires, puis le plus de paliers ; sinon ex æquo.</p></div>` : ""}
      ${visiteurDefi ? `<div class="actions" style="margin-top:16px"><button class="lien-discret" id="g-retour">Retour au Défi</button></div>` : ""}`;
    const on = (id, f) => { const b = $(id); if (b) b.addEventListener("click", f); };
    on("g-retour", () => { arreterSondeGroupe(); groupeOuvert = null; ouvrirDefi(true); });
    on("g-partager", () => partagerGroupe(g)); brancherAPrevenir(() => partagerGroupe(g)); monterZoneAmis("g-amis");
    on("g-lancer", async () => { const b = $("g-lancer"); b.disabled = true; try { const r = await API.rpc("g_lancer", { p_code: g.code, p_joueur: joueurDefi() });
      if (!r || !r.ok) toastNav({ seul: "Il faut au moins 2 membres.", en_cours: "La manche précédente n'est pas finie.", pas_hote: "Seul l'hôte lance les manches." }[r && r.raison] || "Lancement impossible.");
      else journalDefi("manche_lancee", { numero: r.numero }); } catch (e) { toastNav("Connexion impossible."); } dernierEtatGroupe = null; rafraichirGroupe(); });
    on("g-jouer", () => jouerManche(g.code));
    on("g-clore", async () => { const b = $("g-clore"); if (!b.dataset.confirme) { b.dataset.confirme = "1"; b.textContent = "Confirmer : clore la manche"; return; }
      b.disabled = true; try { await API.rpc("g_cloturer", { p_code: g.code, p_joueur: joueurDefi() }); } catch (e) {} dernierEtatGroupe = null; rafraichirGroupe(); });
    brancherCopie(el);
  }

  // Compte à rebours commun (heure du serveur) ; départ automatique pour les membres présents sur l'écran du groupe.
  let secCompteSon = null; // dernier chiffre du décompte annoncé par un bip
  function gererCompteManche(g) {
    const m = g.manche;
    if (!m || m.statut !== "compte_a_rebours" || !m.je_participe || m.mon_resultat) {
      // Le serveur annonce le départ avant que le décompte local ait sonné (nouvelles reçues pile à la fin du compte à rebours) :
      // le membre était présent pendant le décompte, sa partie démarre quand même toute seule (correction du 21/12/2026).
      const arme = !!minuterieCompteManche && !!m && m.statut === "en_cours" && m.je_participe && !m.mon_resultat && departAuto === g.code + "#" + m.numero;
      clearInterval(minuterieCompteManche); minuterieCompteManche = null;
      if (arme && ecranCourant === "defi" && groupeOuvert && groupeOuvert.code === g.code) jouerManche(g.code);
      return;
    }
    if (departAuto === g.code + "#" + m.numero) return;
    departAuto = g.code + "#" + m.numero;
    clearInterval(minuterieCompteManche);
    const depart = Date.parse(m.demarre_le);
    const tic = () => {
      const reste = depart - (Date.now() + decalageServeur), el = $("compte-manche");
      if (el) el.textContent = Math.max(0, Math.ceil(reste / 1000));
      const sec = Math.ceil(reste / 1000);
      if (el && sec !== secCompteSon) { secCompteSon = sec; SON.jouer(sec > 0 ? "compte" : "depart"); }
      if (reste <= 0) { clearInterval(minuterieCompteManche); minuterieCompteManche = null; if (ecranCourant === "defi" && groupeOuvert && groupeOuvert.code === g.code) jouerManche(g.code); }
    };
    tic(); minuterieCompteManche = setInterval(tic, 200);
  }

  async function jouerManche(code, essai) {
    let r;
    try { r = await API.rpc("g_commencer", { p_code: code, p_joueur: joueurDefi() }); } catch (e) { toastNav("Connexion impossible."); return; }
    if (r && !r.ok && r.raison === "pas_encore" && (essai | 0) < 6) return setTimeout(() => jouerManche(code, (essai | 0) + 1), 500); // petite avance d'horloge
    if (!r || !r.ok) { toastNav({ deja_joue: "Tu as déjà joué cette manche.", terminee: "Cette manche est terminée.", arrive_apres: "Tu joueras la prochaine manche." }[r && r.raison] || "Impossible de jouer cette manche."); dernierEtatGroupe = null; return rafraichirGroupe(); }
    arreterSondeGroupe();
    lancerDefi({ graine: r.graine, groupe: { code, numero: r.numero } });
  }

  async function partagerGroupe(g) {
    const pseudo = store.get("quotidien_pseudo") || "Quelqu'un";
    const texte = `⚡ DÉFI QUOTIDIEN — ${pseudo} t'invite dans le groupe « ${g.nom} » : 30 secondes au chrono, +2 s par groupe trouvé, −2 s par erreur, tout le monde en même temps, comme au petit bac (2 à 6 joueurs).\nCode : ${g.code}\n${lienGroupe(g.code)}`;
    try { if (navigator.share) { await navigator.share({ text: texte }); return; } await navigator.clipboard.writeText(texte); }
    catch (e) { if (e && e.name === "AbortError") return; try { await navigator.clipboard.writeText(texte); } catch (e2) {} }
    const c = $("g-copie"); if (c) c.classList.remove("hidden");
  }

  // ---------- Partie de Défi ----------
  function lancerDefi(opts) {
    quitterJeuPrincipal();
    // Un seul chrono pour toute la partie : P.reste = temps restant au dernier repère (P.repere), hors pauses.
    // P.ecoule = temps de jeu écoulé ; P.temps = temps écoulé au dernier palier réussi (départage du classement).
    partieDefi = { graine: opts.graine, groupe: opts.groupe || null, suite: DF.genererSuite(opts.graine), n: 1, temps: 0, erreurs: 0,
      serie: 0, serieMax: 0, meilleur: null, fin: null, nouveauFormat: false, reste: DF.DUREE_MS, repere: Date.now(), ecoule: 0, pause: false };
    if (partieDefi.groupe) store.set(CLE_ENCOURS, { code: partieDefi.groupe.code, numero: partieDefi.groupe.numero, paliers: 0, temps_ms: 0, profil: profilDefi() });
    afficherEcran("defi-jeu");
    demarrerPalier();
  }
  function demarrerPalier() {
    const P = partieDefi; P.palier = P.suite[P.n - 1]; P.trouves = []; P.selection = []; P.erreursPalier = 0; P.verrou = false;
    P.debutPalier = P.ecoule; P.repere = Date.now(); P.pause = false;
    rendreDefiJeu();
    clearInterval(minuterieDefi); minuterieDefi = setInterval(ticDefi, 100); ticDefi();
  }
  const resteDefi = () => partieDefi.pause ? partieDefi.reste : partieDefi.reste - (Date.now() - partieDefi.repere);
  const ecouleDefi = () => partieDefi.pause ? partieDefi.ecoule : partieDefi.ecoule + (Date.now() - partieDefi.repere);
  // Fige le chrono à l'instant présent (avant un bonus, une pénalité ou une pause).
  function figerDefi() { const P = partieDefi; if (P.pause) return; const t = Date.now(); P.reste -= t - P.repere; P.ecoule += t - P.repere; P.repere = t; }
  window.__resteDefi = () => partieDefi && !partieDefi.fin ? resteDefi() : null; // lecture pour les tests automatiques
  function ajusterDefi(ms) { const P = partieDefi; figerDefi(); P.reste += ms; }
  function ticDefi() {
    const P = partieDefi; if (!P || P.fin) return;
    const r = resteDefi(), b = $("defi-chrono"); if (!b) return;
    b.querySelector("i").style.width = Math.max(0, Math.min(100, 100 * r / DF.DUREE_MS)) + "%";
    b.querySelector("b").textContent = Math.max(0, Math.ceil(r / 1000)) + " s";
    b.classList.toggle("urgent", r < 8000);
    // Dernières secondes : tic-tac à chaque seconde (de plus en plus pressant) et musique légèrement accélérée.
    SON.urgence(r < 8000);
    const sec = Math.ceil(r / 1000);
    if (r > 0 && r < 8000 && sec !== P.secSon) { P.secSon = sec; SON.jouer("tic", sec); }
    if (r <= 0) finDefi("temps");
  }
  function rendreDefiJeu() {
    const P = partieDefi, p = P.palier;
    const restants = p.mots.filter(m => !P.trouves.some(gi => p.groupes[gi].mots.includes(m)));
    const col = p.mots.length <= 4 ? "col2" : "col3";
    $("ecran-defi-jeu").innerHTML = `<div class="defi-tete"><div><span class="mode-badge defi">${P.groupe ? "Groupe · manche " + P.groupe.numero : "Défi express"}</span><div class="palier">Palier ${P.n} <small>/ ${DF.MAX_PALIERS}</small></div></div>
        <div class="format ${P.nouveauFormat ? "change" : ""}">${P.nouveauFormat ? `<span class="nouveau">Nouveau !</span>` : ""}<b>${p.groupes.length} groupes</b><br>de ${p.taille} mots</div></div>
      <div class="chrono-defi" id="defi-chrono" role="timer" aria-label="Temps restant"><i></i><b></b></div>
      ${(() => { const q = P.suite[P.n]; return q && P.n < DF.MAX_PALIERS && (q.groupes.length !== p.groupes.length || q.taille !== p.taille)
        ? `<p class="defi-prochain">Attention : au prochain palier, ${q.groupes.length} groupes de ${q.taille} mots</p>` : ""; })()}
      <div class="defi-trouves" id="defi-trouves">${P.trouves.map((gi, k) => `<span class="puce c${k % 4}"><b>${esc(p.groupes[gi].nom)}</b> · ${p.groupes[gi].mots.map(esc).join(", ")}</span>`).join("")}</div>
      <div class="board defi ${col}" id="defi-plateau">${restants.map(m => `<button class="tile td ${m.length > 12 ? "l3" : m.length > 9 ? "l2" : ""} ${P.selection.includes(m) ? "sel" : ""}" data-mot="${esc(m)}" aria-pressed="${P.selection.includes(m)}"><span>${esc(m)}</span></button>`).join("")}</div>
      <div class="defi-pied"><span>${P.n > 1 || P.trouves.length ? "+2 s par groupe · −2 s par erreur" : "Touche les mots d'un même groupe"}</span><button class="btn-rouge" id="defi-abandon">Quitter</button></div>`;
    $("defi-plateau").querySelectorAll("[data-mot]").forEach(b => b.addEventListener("click", () => toucherDefi(b.dataset.mot, b)));
    $("defi-abandon").addEventListener("click", () => demanderQuitter());
    ticDefi();
  }
  function flottant(html, classe) { const f = document.createElement("div"); f.className = "flottant " + (classe || ""); f.innerHTML = html; document.body.appendChild(f); setTimeout(() => f.remove(), 850); }
  function toucherDefi(mot, bouton) {
    const P = partieDefi; if (!P || P.fin || P.verrou) return;
    P.selection = P.selection.includes(mot) ? P.selection.filter(m => m !== mot) : P.selection.concat([mot]);
    bouton.classList.toggle("sel", P.selection.includes(mot)); bouton.setAttribute("aria-pressed", P.selection.includes(mot)); vibrer(8);
    if (P.selection.length < P.palier.taille) return;
    P.verrou = true;
    setTimeout(() => { // laisse voir la sélection une fraction de seconde
      const gi = DF.groupeDe(P.palier, P.selection);
      if (gi >= 0) {
        P.trouves.push(gi); P.selection = []; vibrer(25);
        if (P.trouves.length < P.palier.groupes.length) SON.jouer("bon");
        ajusterDefi(DF.BONUS_MS); flottant("+2 s", "plus");
        P.verrou = false;
        if (P.trouves.length === P.palier.groupes.length) return palierReussi();
        rendreDefiJeu();
      } else {
        ajusterDefi(-DF.PENALITE_MS); P.erreurs++; P.erreursPalier++; vibrer([40, 30, 40]); SON.jouer("faux");
        flottant("−2 s", "moins");
        const fautes = P.selection.slice(); P.selection = [];
        $("defi-plateau").querySelectorAll(".tile.sel").forEach(t => { t.classList.remove("sel"); t.classList.add("faux"); });
        setTimeout(() => { P.verrou = false; if (!P.fin) rendreDefiJeu(); }, 380);
        if (resteDefi() <= 0) finDefi("temps");
      }
    }, 140);
  }
  function palierReussi() {
    const P = partieDefi; clearInterval(minuterieDefi);
    figerDefi(); P.pause = true; // le chrono s'arrête pendant l'animation « Palier réussi »
    SON.jouer("palier");
    const duree = P.ecoule - P.debutPalier;
    P.temps = P.ecoule; P.meilleur = P.meilleur == null ? duree : Math.min(P.meilleur, duree);
    P.serie = P.erreursPalier ? 0 : P.serie + 1; P.serieMax = Math.max(P.serieMax, P.serie);
    if (P.groupe) store.set(CLE_ENCOURS, { code: P.groupe.code, numero: P.groupe.numero, paliers: P.n, temps_ms: P.temps, profil: profilDefi() });
    rendreDefiJeu();
    flottant(`Palier ${P.n} !<small>${(duree / 1000).toFixed(1).replace(".", ",")} s</small>`);
    setTimeout(() => {
      if (P.fin) return;
      if (P.n >= DF.MAX_PALIERS) return finDefi("complet");
      const avant = P.palier, apres = P.suite[P.n];
      const change = apres.groupes.length !== avant.groupes.length || apres.taille !== avant.taille;
      const suite = () => { if (P.fin) return; P.n++; P.nouveauFormat = change; demarrerPalier(); };
      if (change) annoncerFormat(avant, apres, suite); else suite();
    }, 800);
  }
  // Changement de format (ex. de 2 groupes de 2 mots à 2 groupes de 3) : annonce plein écran, chrono arrêté.
  // Elle se ferme d'elle-même après 2,6 s, ou d'un toucher.
  function annoncerFormat(avant, apres, suite) {
    const nG = apres.groupes.length, t = apres.taille;
    const tailleChange = apres.taille !== avant.taille, groupesChange = nG !== avant.groupes.length;
    const consigne = tailleChange && groupesChange ? `${nG} groupes à trouver, et chaque groupe compte maintenant <b>${t} mots</b>.`
      : tailleChange ? `Chaque groupe compte maintenant <b>${t} mots</b> : touche ${t} mots pour former un groupe.`
      : `Il y a maintenant <b>${nG} groupes</b> à trouver.`;
    const el = document.createElement("div"); el.className = "annonce-format"; el.id = "annonce-format";
    el.setAttribute("role", "alertdialog"); el.setAttribute("aria-live", "assertive");
    el.innerHTML = `<div class="carte"><div class="surtitre">Nouveau format · palier ${apres.n}</div>
      <h2><em>${nG} groupes</em> de <em>${t} mots</em></h2>
      <p class="avant">Avant : ${avant.groupes.length} groupes de ${avant.taille} mots</p>
      <div class="schema" aria-hidden="true">${Array.from({ length: nG }, (_, g) => `<div>${Array.from({ length: t }, (_, k) => `<i style="background:var(--c${g % 4});animation-delay:${(g * t + k) * 45}ms"></i>`).join("")}</div>`).join("")}</div>
      <p class="consigne">${consigne}</p>
      <button class="btn primary" id="annonce-ok">C'est parti</button></div>`;
    document.body.appendChild(el); vibrer([20, 40, 20]);
    let fait = false;
    const fermer = () => { if (fait) return; fait = true; clearTimeout(minuteur); el.remove(); suite(); };
    const minuteur = setTimeout(fermer, 2600);
    el.addEventListener("click", fermer);
  }
  async function finDefi(raison) {
    const P = partieDefi; if (!P || P.fin) return;
    fermerConfirmation();
    figerDefi(); P.fin = raison; clearInterval(minuterieDefi);
    SON.jouer(raison === "temps" ? "fin" : raison === "complet" ? "victoire" : null); SON.ambiance("calme");
    const annonce = $("annonce-format"); if (annonce) annonce.remove();
    // Pendant l'animation « Palier réussi », le palier en cours est déjà gagné.
    const paliers = raison === "complet" ? DF.MAX_PALIERS : (P.pause ? P.n : P.n - 1);
    const res = DF.enregistrerPartie(profilDefi(), { paliers, temps_ms: P.temps, serieSansErreur: P.serieMax, meilleurPalierMs: P.meilleur, salon: P.groupe ? P.groupe.code : null });
    if (raison !== "abandon") P.xp = P.groupe ? xpDirect("defi", P.groupe.code + "-" + P.groupe.numero, res.nouveauRecord && paliers > 0, true) : xpSeul("defi", P, res.nouveauRecord && paliers > 0);
    journalDefi("fin", { paliers, temps_ms: P.temps, erreurs: P.erreurs, groupe: !!P.groupe, raison });
    if (P.groupe) { try { await API.rpc("g_score", { p_code: P.groupe.code, p_joueur: joueurDefi(), p_numero: P.groupe.numero, p_paliers: paliers, p_temps_ms: Math.max(P.temps, paliers * 500) }); store.del(CLE_ENCOURS); } catch (e) { /* renvoyé au prochain chargement */ } }
    if (raison === "temps") { flottant("Temps écoulé !"); await new Promise(r => setTimeout(r, 700)); }
    // Partie quittée : pas d'écran de résultat, retour direct au groupe ou à l'écran d'où l'on venait.
    if (raison === "abandon") {
      if (P.groupe) ouvrirGroupe(P.groupe.code); else if (visiteurDefi) ouvrirDefi(); else sortirDuJeu("defi");
      if (paliers) toastNav(`${res.nouveauRecord ? "Nouveau record" : "Partie arrêtée"} : ${pluriel(paliers, "palier")}.`);
      return;
    }
    if (res.nouveauRecord && paliers > 0) confettis();
    rendreDefiFin(paliers, res, raison);
  }
  function rendreDefiFin(paliers, res, raison) {
    const P = partieDefi, ed = res.etat;
    const motif = { temps: `Temps écoulé au palier ${P.n}.`, complet: "Les 30 paliers réussis, chapeau !" }[raison];
    $("ecran-defi").innerHTML = `<span class="mode-badge defi">${P.groupe ? "Groupe · manche " + P.groupe.numero : "Défi express"}</span>
      <div class="panel" style="text-align:center"><h2 class="titre-victoire ${paliers ? "gagne" : ""}" style="margin:4px 0">${paliers} palier${paliers > 1 ? "s" : ""}</h2>
        <p>${motif}${paliers ? ` Dernier palier atteint après ${fmtDuree(P.temps)} de jeu.` : ""}</p>
        <div class="stats"><div class="stat"><div class="v">${paliers}</div><div class="l">Paliers</div></div><div class="stat"><div class="v">${P.erreurs}</div><div class="l">Erreur${P.erreurs > 1 ? "s" : ""}</div></div><div class="stat"><div class="v">${ed.record ? ed.record.paliers : 0}</div><div class="l">Record</div></div></div>
        ${res.nouveauRecord ? `<p style="font-family:var(--title);font-weight:700;font-size:20px;color:var(--c3e)">Nouveau record !</p>` : ""}
        ${res.badges.length ? `<div class="recompenses" style="margin-top:10px"><ul>${res.badges.map(b => `<li><span class="ico">${b.icone}</span>Badge : ${b.nom}</li>`).join("")}</ul></div>` : ""}
        ${P.xp || ""}<div class="actions-fin">${P.groupe ? `<button class="btn primary btn-large" id="fin-classement">Voir les résultats du groupe</button>`
          : `<button class="btn primary btn-large" id="fin-rejouer">Rejouer (nouveau tirage)</button><button class="btn btn-large" id="fin-defier">Jouer avec des amis (créer un groupe)</button>`}
          <div class="rang"><button class="btn" id="fin-partager">Partager mon score</button>${visiteurDefi ? `<button class="btn" id="fin-solo">Jouer en solo</button>` : `<button class="btn autres" data-ecran="accueil">Autres jeux</button>`}</div>
          <button class="lien-discret" id="fin-defi">Retour au Défi</button></div>
        <p class="small lien-partage hidden" id="defi-copie">Lien copié : colle-le dans une conversation.</p></div>
      <div id="defi-form"></div>`;
    const on = (id, f) => { const b = $(id); if (b) b.addEventListener("click", f); };
    on("fin-classement", () => ouvrirGroupe(P.groupe.code));
    on("fin-rejouer", () => lancerDefi({ graine: DF.nouvelleGraine(), groupe: null }));
    on("fin-defier", () => formulaireGroupe("creer"));
    on("fin-defi", ouvrirDefi); on("fin-solo", () => lancerDefi({ graine: DF.nouvelleGraine(), groupe: null }));
    on("fin-partager", async () => {
      const m = await partagerScore(`QUOTIDIEN · Défi express : ${paliers} palier${paliers > 1 ? "s" : ""}${ed.record ? ` (mon record : ${ed.record.paliers})` : ""}\n${"🟩".repeat(Math.min(paliers, 15))}${paliers > 15 ? "+" : ""}\n30 s au chrono, +2 s par groupe trouvé, −2 s par erreur.`, $("defi-copie"));
      journalDefi("partage", { methode: m, paliers }); });
    brancherNav($("ecran-defi"));
    afficherEcran("defi");
  }
