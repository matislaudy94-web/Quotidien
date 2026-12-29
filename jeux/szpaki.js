// Szpaki : ce que le joueur voit et touche. Chargé à la demande par index.html (« Jeux chargés à la demande »), dont il partage les noms.
"use strict";

  const lienTableSz = (code) => location.origin + location.pathname + "?szpaki=" + code;
  const nomNiveauSz = (id) => (SZX.NIVEAUX.find(x => x.id === id) || {}).nom || "";
  // Les tests posent window.QuotidienSzpakiAlea (tirages choisis, partie jouée sans pauses) et window.QuotidienSzpakiPaquet
  // (une fonction qui rend le paquet de la prochaine manche, déjà rangé).
  const aleaSz = () => (window.QuotidienSzpakiAlea || Math.random)();
  const viteSz = () => !!(window.QuotidienSzpakiAlea && window.QuotidienSzpakiAlea.vite);
  const pauseSz = (ms) => pauseCh(viteSz() ? 15 : partieSz && partieSz.presse ? ms * .45 : ms);   // presse : plusieurs cartes jouées pendant que je ne regardais pas
  const paquetSz = () => typeof window.QuotidienSzpakiPaquet === "function" ? window.QuotidienSzpakiPaquet() : null;
  function arreterSz() { clearTimeout(sondeSz); sondeSz = null; clearInterval(ticSz); ticSz = null; tableSz = null; etatTableSz = null; vueSz = null; partieSz = null; }
  const ROBOTS_SZ = ["Merle", "Pinson", "Pie", "Geai", "Moineau", "Mésange", "Héron", "Colibri"];
  const nomCarteSz = (c) => SZX.nomCarte(c);
  // « le 6 de cœur », « l'As de pique », « la Dame de trèfle ».
  const leSz = (c) => { const v = SZX.valeur(c); return (v === 1 ? "l'" : v === 12 ? "la " : "le ") + nomCarteSz(c); };
  const cleSz = (l) => l.slice().sort((a, b) => a - b).join(",");
  // Un nombre de points : à égalité les points se partagent, un score peut donc compter des demis ou des tiers (« 10½ »).
  const FRAC_SZ = ["", "⅙", "⅓", "½", "⅔", "⅚"];
  const ptSz = (x) => { const k = Math.round(x * 6), e = Math.floor(k / 6), f = FRAC_SZ[k % 6]; return f ? (e ? e + f : f) : String(e); };
  const ptHtmlSz = (x) => { const k = Math.round(x * 6), e = Math.floor(k / 6), f = FRAC_SZ[k % 6]; return f ? `${e || ""}<span class="sz-frac">${f}</span>` : String(e); };

  // ---------- Accueil du jeu : règles, réglages de la partie, historique ----------
  // depuisAmis : même règle que pour le puissance 4 (onglet allumé).
  function ouvrirSzpaki(depuisAmis) {
    if (typeof depuisAmis === "boolean") szDepuisAmis = depuisAmis;
    quitterJeuPrincipal(); arreterSz();
    if (!szOuvertTrace) { szOuvertTrace = true; journalSz("ouverture", {}); }
    afficherEcran("szpaki"); rendreSzAccueil();
    if (amis.profil) { pouls(); planifierPouls(); }
  }
  const bilanSz = (b) => b.parties ? `${pluriel(b.victoires, "victoire")} sur ${b.parties}` : "pas encore joué";
  const htmlReglesSz = () => `<ul class="bn-regles">
    <li>Au début d'une manche : <strong>4 cartes au centre</strong>, face visible, et <strong>4 cartes par joueur</strong>. Chacun joue <strong>une carte</strong> à son tour.</li>
    <li><strong>Faire 11.</strong> Une carte de l'As (1) au 10 ramasse une ou plusieurs cartes du centre qui font <strong>exactement 11</strong> avec elle : un 6 prend un 5, un 3 prend un 5 et un 3. S'il y a plusieurs façons, tu en choisis une seule.</li>
    <li><strong>Valet</strong> ${etiSz(10)} : il ramasse <strong>toutes les cartes de l'As au 10</strong> du centre. S'il y a déjà un Valet au centre, il ne prend que le ou les Valets.</li>
    <li><strong>Dame</strong> ${etiSz(24)} : elle prend une seule Dame. <strong>Roi</strong> ${etiSz(51)} : il prend un seul Roi.</li>
    <li>Une carte qui ne peut rien prendre est <strong>posée au centre</strong>. Une carte qui peut prendre prend toujours.</li>
    <li>Quand tout le monde a joué ses 4 cartes, chacun en reçoit <strong>4 nouvelles</strong> (rien de plus au centre), jusqu'à la fin de la pioche.</li>
    <li>À la fin de la manche, le <strong>dernier joueur à avoir fait une prise</strong> ramasse ce qui reste au centre.</li>
    <li><strong>Points de la manche.</strong> Le plus de cartes : 2 points. Le plus de trèfles <span class="sz-eti">${picSz(3)}</span> : 1 point. Le 2 de pique ${etiSz(1)} : 1 point. Le 10 de carreau ${etiSz(35)} : 1 point. Soit <strong>5 points par manche</strong>, jamais plus.</li>
    <li><strong>À égalité</strong>, les premiers se partagent les points : à deux, 1 point chacun pour les cartes (au lieu de 2) et un demi-point chacun pour les trèfles.</li>
    <li>Le premier joueur change à chaque manche. Le premier à <strong>${SZX.CIBLE} points</strong> gagne la partie. Tu peux aussi jouer en ${SZX.CIBLES.filter(c => c !== SZX.CIBLE).join(", ").replace(/, ([^,]*)$/, " ou $1")} points : choisis avant de commencer.</li></ul>`;
  function rendreSzAccueil() {
    const ec = SZX.memoire(profilDefi()), el = $("ecran-szpaki"), r = ec.reglages, total = SZX.NIVEAUX.reduce((n, x) => n + ec.bilans[x.id].parties, 0);
    const desc = { facile: "Il joue ses cartes un peu au hasard.", moyen: "Il prend ce qui rapporte le plus, sans voir plus loin.", difficile: "Il compte les cartes et pense au coup d'après. Bon courage." };
    const choix = (id, l, courant) => `<div class="bac-themes" id="${id}">${l.map(([v, lib]) => `<button type="button" data-v="${v}" class="${v === courant ? "on" : ""}" aria-pressed="${v === courant}">${lib}</button>`).join("")}</div>`;
    const jour = (t) => { try { return new Date(t).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }); } catch (e) { return ""; } };
    // Une manche donne 5 points en tout : le nombre de manches dépend surtout du nombre de joueurs.
    const descCible = (c) => c === SZX.CIBLE ? "21 points : le jeu de base." : c < SZX.CIBLE ? `${c} points : une partie courte.` : `${c} points : une partie longue.`;
    barreBac(false);
    el.innerHTML = `${mentionVisiteur(true)}
      <span class="mode-badge szpaki">Szpaki</span><h2 class="titre-ecran" style="margin-top:4px">Fais 11, ramasse les cartes</h2>
      <div class="sz-apercu" aria-hidden="true">${[[18, -2], [4, -1], [10, 0], [1, 1], [35, 2]].map(([c, i]) => `<span class="sz-carte" style="--i:${i}">${svgCarteSz(c)}</span>`).join("")}</div>
      <p class="sous-ecran">Joue une carte qui fait 11 avec celles du centre pour les ramasser. Les figures ont leurs règles. Le premier à <span id="sz-but">${r.cible}</span> points gagne.</p>${boutonRegles("szpaki")}
      <div class="panel"><h2>${ec.solo ? "Ta partie t'attend" : "Nouvelle partie"}</h2>
        ${ec.solo ? `<p class="small" style="margin:0 0 4px">Manche ${ec.solo.E.manche} · en ${SZX.cibleDe(ec.solo.E)} points · ${ec.solo.noms.map((n, j) => `${j ? esc(n) : "toi"} ${ptSz(ec.solo.E.scores[j])}`).join(" · ")}</p><div class="actions-fin" style="margin:6px 0 14px"><button class="btn primary btn-large" id="sz-reprendre">Reprendre ma partie</button></div>` : ""}
        <p class="small" style="margin:0">Nombre de joueurs (toi et des robots 🤖)</p>${choix("sz-nb", [[1, "2 joueurs"], [2, "3 joueurs"], [3, "4 joueurs"]], r.adversaires)}
        <p class="small" style="margin:8px 0 0">Niveau des robots</p>${choix("sz-niveau", SZX.NIVEAUX.map(n => [n.id, n.nom]), r.niveau)}
        <p class="small" id="sz-desc" style="margin:4px 0 0">${desc[r.niveau]} <span id="sz-bilan">Niveau ${nomNiveauSz(r.niveau).toLowerCase()} : ${bilanSz(ec.bilans[r.niveau])}.</span></p>
        <p class="small" style="margin:8px 0 0">Partie en combien de points ?</p>${choix("sz-cible", SZX.CIBLES.map(c => [c, `${c}<span class="sz-lu"> points</span>`]), r.cible)}
        <p class="small" id="sz-desc-cible" style="margin:4px 0 0">${descCible(r.cible)}</p>
        <div class="actions-fin"><button class="btn ${ec.solo ? "" : "primary "}btn-large" id="sz-nouvelle">Nouvelle partie</button></div></div>
      <div class="panel"><h2>Entre amis</h2>
        <p class="small" style="margin:0">De 2 à 4 joueurs, chacun sur son téléphone : c'est le serveur qui distribue les cartes, et personne ne voit la main des autres. Partie tranquille (chacun joue quand il veut) ou en direct, 60 ou 30 secondes par carte.</p>
        <div class="actions-fin"><div class="rang"><button class="btn btn-jaune" id="sz-creer">Créer une table</button><button class="btn" id="sz-rejoindre">J'ai un code</button></div></div></div>
      <div id="sz-form"></div>
      ${amisActif() ? `<div class="panel" id="sz-amis" data-jeu="szpaki" data-salon="">${htmlAmisEnLigne("")}</div>` : ""}
      ${ec.salons.length ? `<div class="panel"><h2>Mes tables</h2>${ec.salons.slice(0, 6).map(x => `<div class="amis-ligne"><div class="qui"><strong>${esc(x.titre)}</strong><span class="small">${esc(x.code)}</span></div><button class="btn" data-table="${esc(x.code)}">Ouvrir</button></div>`).join("")}</div>` : ""}
      <div class="panel"><details id="sz-regles"${total || ec.solo ? "" : " open"}><summary class="pli">Les règles en bref</summary>${htmlReglesSz()}</details></div>
      ${ec.historique.length ? `<div class="panel"><details id="sz-historique"><summary class="pli">Historique · ${pluriel(total, "partie")}</summary>
        <p class="small" style="margin:0 0 6px">${SZX.NIVEAUX.map(n => `${n.nom} : ${bilanSz(ec.bilans[n.id])}`).join(" · ")}</p>
        ${ec.historique.map(h => `<div class="sz-histo"><span class="quand">${jour(h.t)}</span><span class="quoi"><strong>${h.abandon ? "Abandon" : h.gagnant === 0 ? "Victoire" : "Défaite"}</strong> · ${nomNiveauSz(h.niveau).toLowerCase()} · ${pluriel(h.manches, "manche")} · en ${SZX.cibleDe(h)} points<br><span class="small">${h.noms.map((n, j) => `${j ? esc(n) : "Toi"} ${ptSz(h.scores[j])}`).join(" · ")}</span></span></div>`).join("")}</details></div>` : ""}`;
    const rep = $("sz-reprendre"); if (rep) rep.addEventListener("click", () => lancerSoloSz(true));
    const brancher = (id, f) => el.querySelectorAll(`#${id} button`).forEach(b => b.addEventListener("click", () => { f(b.dataset.v); el.querySelectorAll(`#${id} button`).forEach(x => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", String(x === b)); }); }));
    brancher("sz-nb", v => { SZX.reglerSolo(profilDefi(), { adversaires: Number(v) }); });
    brancher("sz-cible", v => { const c = SZX.reglerSolo(profilDefi(), { cible: Number(v) }).reglages.cible; $("sz-but").textContent = c; $("sz-desc-cible").textContent = descCible(c); });
    brancher("sz-niveau", v => { const m = SZX.reglerSolo(profilDefi(), { niveau: v }); $("sz-desc").innerHTML = `${desc[v]} <span id="sz-bilan">Niveau ${nomNiveauSz(v).toLowerCase()} : ${bilanSz(m.bilans[v])}.</span>`; });
    $("sz-nouvelle").addEventListener("click", () => SZX.memoire(profilDefi()).solo ? confirmerDlg("Commencer une nouvelle partie ?", "Ta partie en cours sera abandonnée.", () => lancerSoloSz(false)) : lancerSoloSz(false));
    $("sz-creer").addEventListener("click", () => amis.profil ? choisirTableSz(o => defierAmis([], "szpaki", null, o)) : formulaireSz("creer"));
    $("sz-rejoindre").addEventListener("click", () => formulaireSz("rejoindre"));
    el.querySelectorAll("[data-table]").forEach(b => b.addEventListener("click", () => ouvrirTableSz(b.dataset.table)));
    const za = $("sz-amis"); if (za) brancherAmisEnLigne(za);
    brancherNav(el);
  }

  // ---------- Entre amis : créer ou rejoindre une table ----------
  // Le nombre de joueurs, le rythme et le but d'une table, choisis en trois gestes avant de la créer. « suite » reçoit
  // { delai, places, cible }. places connu (les amis sont déjà choisis) : on ne le demande pas.
  function choisirTableSz(suite, places) {
    const annuler = ["Annuler", () => { fermerJoueur(); if (amis.choix !== null) { amis.choix = null; majVuesAmis(); } }];
    const but = (n, d) => vueJoueur("En combien de points ?", `<p>Une manche donne 5 points en tout. ${SZX.CIBLE} points : le jeu de base.</p>`,
      SZX.CIBLES.map(c => [`${c} points`, async () => { $("joueur-corps").querySelectorAll("button").forEach(b => { b.disabled = true; }); await suite({ delai: d, places: n, cible: c }); fermerJoueur(); }, c === SZX.CIBLE ? "primary" : ""]).concat([annuler]));
    const rythme = (n) => vueJoueur("À quel rythme ?", `<p>Passé le délai d'un tour (3 jours en partie tranquille), le serveur joue une carte à la place du joueur : personne ne bloque la table.</p>`,
      RYTHMES_YM.map(([d, lib, detail], i) => [`${lib} · ${detail}`, () => but(n, d), i ? "" : "primary"]).concat([annuler]));
    if (places) return rythme(places);
    vueJoueur("Combien de joueurs ?", `<p>La partie commence dès que la table est pleine. Tu pourras aussi la lancer avant, dès que vous êtes deux.</p>`,
      [2, 3, 4].map((n, i) => [`${n} joueurs`, () => rythme(n), i ? "" : "primary"]).concat([annuler]));
  }
  const champPseudoSz = () => `<label class="small" for="sz-champ-pseudo">Ton pseudo (visible par les autres joueurs)</label>
    <input class="champ" id="sz-champ-pseudo" maxlength="16" autocomplete="nickname" value="${esc((amis.profil && amis.profil.pseudo) || store.get("quotidien_pseudo") || "")}" placeholder="Ex. Mat" required>`;
  function formulaireSz(type) {
    const zone = $("sz-form"), creer = type === "creer"; let delai = RYTHMES_YM[0][0], places = 2, cible = SZX.CIBLE;
    const choix = (id, l, courant) => `<div class="bac-themes" id="${id}">${l.map(([v, lib]) => `<button type="button" data-v="${v}" class="${v === courant ? "on" : ""}" aria-pressed="${v === courant}">${lib}</button>`).join("")}</div>`;
    zone.innerHTML = `<div class="panel"><h2>${creer ? "Créer une table" : "Rejoindre une table"}</h2><form id="sz-form-table">
        ${creer ? `<p class="small" style="margin:0">Nombre de joueurs</p>${choix("sz-t-places", [[2, "2 joueurs"], [3, "3 joueurs"], [4, "4 joueurs"]], places)}<p class="small" style="margin:8px 0 0">Rythme</p>${choix("sz-t-rythme", RYTHMES_YM, delai)}
            <p class="small" style="margin:8px 0 0">Partie en combien de points ?</p>${choix("sz-t-cible", SZX.CIBLES.map(c => [c, `${c}<span class="sz-lu"> points</span>`]), cible)}`
          : `<label class="small" for="sz-champ-code">Code de la table (6 caractères)</label><input class="champ" id="sz-champ-code" maxlength="6" autocapitalize="characters" autocomplete="off" placeholder="Ex. 4C59K7" style="margin-bottom:10px;text-transform:uppercase" required>`}
        ${champPseudoSz()}
        <div class="actions" style="margin-top:10px"><button class="btn primary btn-large" type="submit">${creer ? "Créer la table" : "Rejoindre"}</button></div><p class="small" id="sz-err" role="alert" style="color:#c0392b"></p></form></div>`;
    zone.scrollIntoView({ behavior: "smooth", block: "center" });
    const brancher = (id, f) => zone.querySelectorAll(`#${id} button`).forEach(b => b.addEventListener("click", () => { f(Number(b.dataset.v)); zone.querySelectorAll(`#${id} button`).forEach(x => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", String(x === b)); }); }));
    brancher("sz-t-places", v => { places = v; }); brancher("sz-t-rythme", v => { delai = v; }); brancher("sz-t-cible", v => { cible = v; });
    $("sz-form-table").addEventListener("submit", async (ev) => {
      ev.preventDefault(); const pseudo = pseudoPropre($("sz-champ-pseudo").value); if (!pseudo) { $("sz-err").textContent = "Choisis un pseudo."; return; }
      store.set("quotidien_pseudo", pseudo); const bt = ev.target.querySelector("[type=submit]"), lib = bt.textContent; bt.disabled = true; bt.textContent = "Un instant…";
      try {
        const code = creer ? "" : $("sz-champ-code").value.toUpperCase().replace(/[^A-Z0-9]/g, "");
        const r = creer ? await API.rpc("sz_creer", { p_joueur: joueurDefi(), p_pseudo: pseudo, p_delai: delai, p_places: places, p_cible: cible }) : await API.rpc("sz_rejoindre", { p_code: code, p_joueur: joueurDefi(), p_pseudo: pseudo });
        if (!r || !r.ok) throw new Error(RAISONS_SZ[r && r.raison] || (creer ? "Création impossible." : "Impossible de rejoindre cette table."));
        if (creer) journalSz("salon_cree", { places, rythme: delai, cible }); else if (!r.deja) journalSz("salon_rejoint", {});
        assurerProfilAmis(pseudo); ouvrirTableSz(creer ? r.code : code, creer);
      } catch (e) { $("sz-err").textContent = e.message && !/fetch|abort|network/i.test(e.message) ? e.message : "Connexion impossible. Vérifie ta connexion puis réessaie."; bt.disabled = false; bt.textContent = lib; }
    });
  }

  // ---------- Table : salle d'attente et mises à jour ----------
  // Invitation acceptée, en bandeau ou dans une conversation : on entre avec le pseudo du profil, sans formulaire.
  async function rejoindreTableSz(code, conv) {
    const pseudo = (amis.profil && amis.profil.pseudo) || pseudoPropre(store.get("quotidien_pseudo"));
    if (pseudo) { try { const r = await API.rpc("sz_rejoindre", { p_code: code, p_joueur: joueurDefi(), p_pseudo: pseudo }); if (r && r.ok && !r.deja) journalSz("salon_rejoint", { par: "invitation" }); } catch (e) {} }
    return ouvrirTableSz(code, false, conv);
  }
  async function ouvrirTableSz(code, vientDeCreer, conv) {
    szDepuisAmis = true; quitterJeuPrincipal(); arreterSz();
    const D = tableSz = { code: String(code).toUpperCase(), vientDeCreer: !!vientDeCreer, conv: conv || null };
    afficherEcran("szpaki"); barreBac(false);
    $("ecran-szpaki").innerHTML = `<span class="mode-badge szpaki">Szpaki</span><div class="panel"><span class="spin" aria-hidden="true"></span> Chargement de la table…</div>`;
    if (amis.profil) { pouls(); planifierPouls(); }
    await rafraichirTableSz(); if (tableSz === D) planifierSondeSz();
  }
  function planifierSondeSz() {
    clearTimeout(sondeSz); if (!tableSz) return; const D = tableSz;
    sondeSz = setTimeout(async () => { if (ecranCourant === "szpaki" && !document.hidden) await rafraichirTableSz(); if (tableSz === D) planifierSondeSz(); }, rythmeSonde(tableSzEnCours()));
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden && tableSz && ecranCourant === "szpaki") rafraichirTableSz(); });
  async function rafraichirTableSz() {
    const D = tableSz; if (!D || D.charge) return; D.charge = true; let g;
    try { g = await API.rpc("sz_etat", { p_code: D.code, p_joueur: joueurDefi() }); }
    catch (e) {
      if (tableSz !== D) return;
      if (!etatTableSz) { $("ecran-szpaki").innerHTML = `<div class="panel"><h2>Connexion impossible</h2><p>Vérifie ta connexion, puis réessaie.</p><div class="actions-fin"><button class="btn primary btn-large" id="sz-reessayer">Réessayer</button></div></div>`; $("sz-reessayer").addEventListener("click", () => ouvrirTableSz(D.code, D.vientDeCreer, D.conv)); }
      return;
    } finally { D.charge = false; }
    if (tableSz === D && ecranCourant === "szpaki") recevoirTableSz(g);
  }
  // Ce que le serveur envoie, rangé pour l'écran : les joueurs à partir de moi, les sièges changés en rangs, les
  // scores (comptés en sixièmes de point par le serveur) en points.
  function lireTableSz(g) {
    const p = g.partie, nb = p.nb, J0 = g.membres.filter(m => m.joue).sort((a, b) => a.siege - b.siege), joue = J0.some(m => m.moi), dec = joue ? p.mon_siege : 0;
    const rg = (x) => x == null || x < 0 ? null : (x - dec + nb) % nb, J = J0.slice().sort((a, b) => rg(a.siege) - rg(b.siege));
    const tourner = (l) => { const r = []; l.forEach((v, x) => { r[rg(x)] = v; }); return r; }, pts = (l) => tourner(l).map(x => x / 6), d = p.decompte;
    const D = d ? { manche: d.manche, cartes: tourner(d.cartes), trefles: tourner(d.trefles), plusCartes: tourner(d.plusCartes), plusTrefles: tourner(d.plusTrefles), ptsCartes: pts(d.ptsCartes), ptsTrefles: pts(d.ptsTrefles),
      deux: d.deux < 0 ? -1 : rg(d.deux), dix: d.dix < 0 ? -1 : rg(d.dix), points: pts(d.points), avant: pts(d.avant), apres: pts(d.apres), ramasse: d.ramasse ? { j: rg(d.ramasse.j), cartes: d.ramasse.cartes.slice() } : null } : null;
    const scores = J.map(m => m.score / 6), main = joue ? p.main.slice() : [];
    const E = { nb, cible: g.cible, phase: p.phase, tour: rg(p.tour), manche: p.manche, premier0: rg(p.premier0), centre: p.centre.slice(), mains: [main], scores, decompte: D, gagnant: rg(p.gagnant), dernier: rg(p.dernier) };
    const aff = { centre: p.centre.slice(), main: main.slice(), tailles: J.map(m => m.cartes), nPrises: J.map(m => m.prises), nTrefles: J.map(m => m.trefles), points: J.map(m => [!!m.deux, !!m.dix]), scores: scores.slice(), pioche: p.pioche,
      tour: E.tour, dernier: E.dernier, manche: p.manche, marque: null, posee: null, neuves: false, bosse: null };
    return { numero: p.numero, coup: p.coup, moi: joue ? 0 : -1, noms: J.map(m => m.pseudo), joueurs: J, E, aff, rg, journal: p.journal || [], delai: g.delai, ouvert: g.ouvert, reste: p.reste_ms || 0, recu: performance.now(), fin: p.fin,
      attente: g.membres.filter(m => !m.joue).map(m => m.pseudo) };
  }
  const evenementSz = (N, e, suivants) => ({ j: N.rg(e.j), carte: e.c, prise: e.p, genre: e.p.length ? SZX.genre(e.c, e.p) : null, suite: e.s, ramasse: e.r ? { j: N.rg(e.r.j), cartes: e.r.cartes } : null,
    // Après une nouvelle donne, ma main est celle que le serveur vient d'envoyer, plus les cartes que j'ai jouées depuis.
    main: e.s === "donne" ? N.aff.main.concat(suivants.filter(x => N.rg(x.j) === 0).map(x => x.c)).sort((a, b) => a - b) : null });
  // sur : réponse à une carte jouée, à une manche demandée, à un abandon ou à une revanche ; elle fait foi, même si le téléphone affichait autre chose.
  function recevoirTableSz(g, sur) {
    const el = $("ecran-szpaki");
    if (!g || !g.existe) {
      SZX.oublierSalon(profilDefi(), tableSz.code); arreterSz(); barreBac(false);
      el.innerHTML = `<div class="panel"><h2>Table introuvable</h2><p>Ce lien ou ce code ne correspond à aucune table. Vérifie qu'il a été copié en entier.</p><div class="actions-fin"><button class="btn primary btn-large" id="sz-retour">Retour à Szpaki</button></div></div>`;
      $("sz-retour").addEventListener("click", () => ouvrirSzpaki()); return;
    }
    const p = g.partie;
    if (!p) {   // salle d'attente, ou table dont on n'est pas joueur
      etatTableSz = g; if (g.membre) { SZX.memoriserSalon(profilDefi(), { code: g.code, titre: "Table en attente" }); publierAvatarSiBesoin(g); }
      const a = document.activeElement, saisie = a && a.tagName === "INPUT" && el.contains(a), sig = JSON.stringify([g.membres.map(m => [m.pseudo, m.en_ligne]), g.membre, g.ouvert, g.en_cours]);
      if (sig !== vueSz && !saisie) { vueSz = sig; partieSz = null; clearInterval(ticSz); ticSz = null; rendreAttenteSz(g); }
      return;
    }
    const P = partieSz, meme = !!P && P.table && P.numero === p.numero;
    // Réponse partie avant ma dernière action, ou action encore en route : on garde ce qui est à l'écran.
    if (!sur && P && P.table && (P.envoi || p.numero < P.numero || (meme && (p.coup < P.coup || (P.E.phase === "fin" && p.phase !== "fin"))))) return;
    // Des cartes sont en train d'être montrées : la réponse attend la fin (la plus récente fait foi).
    if (meme && P.anim) { if (!P.suivant || p.coup >= P.suivant.partie.coup) P.suivant = g; return; }
    etatTableSz = g; vueSz = null; publierAvatarSiBesoin(g);
    const N = lireTableSz(g), table = () => { $("sz-fin").innerHTML = ""; $("sz-table").classList.remove("hidden"); barreBac(true); };
    const resume = () => { const e = N.journal[N.journal.length - 1]; if (!e) return null; const j = N.rg(e.j); return `${j ? N.noms[j] + " a joué" : "Tu as joué"} ${leSz(e.c)}${e.p.length ? ` et ramassé ${pluriel(e.p.length + 1, "carte")}` : ""}.`; };
    if (!meme) {
      SZX.memoriserSalon(profilDefi(), { code: g.code, titre: "Avec " + (g.membres.filter(m => !m.moi).map(m => m.pseudo).join(", ") || "des amis") });
      partieSz = Object.assign({ table: true, niveau: null, carte: null, opts: [], sel: [], anim: false, envoi: false, robot: false, abandon: false, msg: null, suivant: null, presse: false, clos: false, fini: N.E.phase === "fin", direct: N.E.phase !== "fin" }, N);
      if (N.E.phase !== "fin" && N.moi === 0) suivreXp("szpaki", g.code + "-" + N.numero);
      monterSz();
      if (N.E.phase !== "jeu") return montrerDecompteSz(false);
      if (N.journal.length) { partieSz.msg = N.E.tour === 0 ? null : resume(); rendreSz(); } else annoncerDonneSz();
      if (P && P.table) effetCh("tour");
      return;
    }
    const av = { coup: P.coup, phase: P.E.phase, manche: P.E.manche };
    if (p.coup === av.coup && N.E.phase === av.phase) {   // rien de joué : qui est là, le temps qui reste
      const finAvant = JSON.stringify([P.ouvert, P.attente]);
      Object.assign(P, { joueurs: N.joueurs, noms: N.noms, delai: N.delai, ouvert: N.ouvert, reste: N.reste, recu: N.recu, attente: N.attente });
      if (av.phase === "jeu") rendreSz(); else if (finAvant !== JSON.stringify([P.ouvert, P.attente])) montrerDecompteSz(false, true); else if (av.phase === "fin") majRv("szpaki");
      return;
    }
    // Les cartes jouées depuis ce que l'écran montre : si le journal les a toutes (et qu'elles sont peu), on les regarde une à une.
    const evts = av.phase === "jeu" && N.E.manche === av.manche ? N.journal.filter(e => e.n > av.coup) : [];
    if (evts.length && evts.length === p.coup - av.coup && evts.length <= 6 && $("sz-centre")) return suivreTableSz(P, N, evts);
    Object.assign(P, N, { carte: null, opts: [], sel: [], msg: null, fini: N.E.phase === "fin" });
    if (N.E.phase !== "jeu") return montrerDecompteSz(av.phase === "jeu");
    table();
    if (N.E.manche !== av.manche && !N.journal.length) { annoncerDonneSz(); window.scrollTo(0, 0); }
    else { if (N.E.manche !== av.manche) window.scrollTo(0, 0); P.msg = N.E.tour === 0 ? null : resume(); rendreSz(); }
    if (P.E.tour === 0 && !P.joueurs[0].abandon) effetCh("tour", 25);
  }
  // Les cartes jouées par les autres (ou la mienne, quand le serveur l'a acceptée), montrées dans l'ordre ; puis l'état du serveur fait foi.
  async function suivreTableSz(P, N, evts) {
    P.anim = true; P.presse = evts.length > 2; P.carte = null; P.opts = []; P.sel = []; P.coup = N.coup;
    for (let i = 0; i < evts.length; i++) {
      await montrerCoupSz(P, P.aff, evenementSz(N, evts[i], evts.slice(i + 1)));
      if (partieSz !== P || ecranCourant !== "szpaki" || !$("sz-centre")) return;
    }
    P.anim = false; P.presse = false; effetSz(null);
    Object.assign(P, N, { msg: null, fini: N.E.phase === "fin" });
    const s = P.suivant; P.suivant = null;
    if (N.E.phase !== "jeu") montrerDecompteSz(true); else { rendreSz(); if (P.E.tour === 0 && !P.joueurs[0].abandon) effetCh("tour", 25); }
    if (s && partieSz === P) recevoirTableSz(s, true);
  }

  function rendreAttenteSz(g) {
    const el = $("ecran-szpaki"), hote = g.membres.find(m => m.hote) || g.membres[0], nb = g.membres.length, on = (id, f) => { const b = $(id); if (b) b.addEventListener("click", f); };
    const retour = `<div class="actions" style="margin-top:16px"><button class="lien-discret" id="sz-retour">${tableSz.conv ? "Retour à la conversation" : "Retour à Szpaki"}</button></div>`;
    barreBac(false);
    if (!g.membre) {
      const raison = !g.ouvert ? "ferme" : nb >= g.max_membres ? "complet" : g.en_cours ? "en_cours" : null;
      el.innerHTML = `${mentionVisiteur()}<span class="mode-badge szpaki">Szpaki</span><h2 class="titre-ecran" style="margin-top:4px">${esc(hote.pseudo)} t'invite à sa table</h2>
        <p class="sous-ecran">Une partie de Szpaki (le jeu du 11) à ${g.max_membres}, en ${g.cible} points · ${libRythmeYm(g.delai)}.</p><div class="panel">${htmlJoueurs(g.membres)}</div>
        ${raison ? `<div class="panel"><p style="margin:0">${RAISONS_SZ[raison]}</p></div>` : `<div class="panel"><h2>S'asseoir à la table</h2><form id="sz-form-rejoindre">${champPseudoSz()}
          <div class="actions" style="margin-top:10px"><button class="btn primary btn-large" type="submit">Jouer</button></div><p class="small" id="sz-err" role="alert" style="color:#c0392b"></p></form></div>
          <div class="panel"><details><summary class="pli">Les règles en bref</summary>${htmlReglesSz()}</details></div>`}${retour}`;
      const f = $("sz-form-rejoindre"); if (f) f.addEventListener("submit", async (ev) => {
        ev.preventDefault(); const pseudo = pseudoPropre($("sz-champ-pseudo").value); if (!pseudo) return; store.set("quotidien_pseudo", pseudo); const bt = f.querySelector("button"); bt.disabled = true;
        try { const r = await API.rpc("sz_rejoindre", { p_code: g.code, p_joueur: joueurDefi(), p_pseudo: pseudo }); if (!r || !r.ok) { $("sz-err").textContent = RAISONS_SZ[r && r.raison] || "Impossible de rejoindre."; bt.disabled = false; return; }
          journalSz("salon_rejoint", {}); assurerProfilAmis(pseudo); vueSz = null; if (document.activeElement) document.activeElement.blur(); rafraichirTableSz();
        } catch (e) { $("sz-err").textContent = "Connexion impossible."; bt.disabled = false; }
      });
      on("sz-retour", quitterTableSz); return;
    }
    el.innerHTML = `${mentionVisiteur()}<span class="mode-badge szpaki">Szpaki</span><h2 class="titre-ecran" style="margin-top:4px">${g.ouvert ? `En attente des joueurs (${nb}/${g.max_membres})` : "Cette table est fermée"}</h2>
      <p class="sous-ecran">Code <strong id="sz-code">${esc(g.code)}</strong> · en ${g.cible} points · ${libRythmeYm(g.delai)}</p>
      <div class="panel">${htmlJoueurs(g.membres)}${g.ouvert && g.hote && nb >= 2 ? `<div class="actions-fin"><button class="btn primary btn-large" id="sz-demarrer">Commencer à ${nb}</button></div>` : ""}</div>
      ${g.ouvert ? `${htmlAPrevenir(g.code)}<div class="panel"><p style="margin:0"><span class="spin" aria-hidden="true" style="border-top-color:var(--c1e)"></span> ${nb >= 2 && !g.hote ? `La partie commence quand la table est pleine, ou quand ${esc(hote.pseudo)} la lance.` : tableSz.conv ? "La table est dans la conversation : la partie commence dès qu'elle est pleine." : "La partie commence dès que la table est pleine."}</p>
        <p class="small" style="margin:6px 0 0">${g.delai > 3600 ? "Tu peux quitter cet écran : la table t'attend." : "Reste sur cet écran : en direct, la partie démarre dès que la table est pleine."}</p>${g.delai > 3600 ? htmlNotifAttente() : ""}
        <details ${tableSz.conv ? "" : "open"} style="margin-top:10px"><summary class="small pli">Inviter par un lien</summary>
          <div class="linkbox" style="margin-top:8px"><input readonly value="${lienTableSz(g.code)}" aria-label="Lien de la table"><button class="btn" data-copie>Copier</button></div>
          <div class="actions" style="margin-top:8px"><button class="btn btn-large" id="sz-partager">Partager l'invitation</button></div><p class="small lien-partage hidden" id="sz-copie-ok">Invitation copiée : colle-la dans une conversation.</p></details></div>
      ${amisActif() && !tableSz.conv ? `<div class="panel" id="sz-amis" data-jeu="szpaki" data-salon="${esc(g.code)}">${htmlAmisEnLigne(g.code)}</div>` : ""}` : ""}${retour}`;
    const partager = async () => {
      const texte = `♠️ SZPAKI — ${(g.membres.find(m => m.moi) || hote).pseudo} t'invite à sa table (${g.max_membres} joueurs, en ${g.cible} points, ${libRythmeYm(g.delai)}).\nCode : ${g.code}\n${lienTableSz(g.code)}`;
      try { if (navigator.share) { await navigator.share({ text: texte }); return; } await navigator.clipboard.writeText(texte); } catch (e) { if (e && e.name === "AbortError") return; try { await navigator.clipboard.writeText(texte); } catch (e2) {} }
      const c = $("sz-copie-ok"); if (c) c.classList.remove("hidden");
    };
    on("sz-partager", partager); brancherAPrevenir(partager); on("sz-retour", quitterTableSz);
    on("sz-demarrer", () => { debloquerSonCh(); appelTableSz("sz_demarrer", $("sz-demarrer")); });
    const za = $("sz-amis"); if (za) brancherAmisEnLigne(za);
    brancherCopie(el);
  }
  // Une carte jouée, envoyée au serveur (trois essais si la connexion flanche). Sa réponse fait foi.
  async function envoyerSz(nom, plus) {
    const P = partieSz; P.envoi = true; rendreSz(); let r = null;
    for (let essai = 0; essai < 3 && !r && partieSz === P; essai++) { if (essai) await pauseCh(700 * essai); try { r = await API.rpc(nom, Object.assign({ p_code: tableSz.code, p_joueur: joueurDefi(), p_partie: P.numero }, plus)); } catch (e) {} }
    if (partieSz !== P) return; P.envoi = false; P.carte = null; P.opts = []; P.sel = [];
    // « retard » après un nouvel essai : le premier envoi était bien arrivé.
    if (r && r.salon) { if (!r.ok && r.raison !== "retard" && r.raison !== "pas_de_partie") toastNav(RAISONS_SZ[r.raison] || "Coup refusé."); return recevoirTableSz(r.salon, true); }
    rendreSz(); toastNav(r && r.raison ? RAISONS_SZ[r.raison] || "Coup refusé." : "Connexion impossible : rien n'est parti."); rafraichirTableSz();
  }
  // Lancer la partie, la revanche, la manche suivante, abandonner.
  async function appelTableSz(nom, b, plus) {
    const P = partieSz, D = tableSz; if (b) b.disabled = true;
    try { const r = await API.rpc(nom, Object.assign({ p_code: D.code, p_joueur: joueurDefi(), p_partie: P ? P.numero : 0 }, plus)); if (tableSz !== D) return; if (r && r.salon) recevoirTableSz(r.salon, true); if (!r || !r.ok) toastNav(RAISONS_SZ[r && r.raison] || "Action impossible."); }
    catch (e) { toastNav("Connexion impossible."); }
    if (b && b.isConnected) b.disabled = false;
  }
  function chronoSz() {
    const P = partieSz, z = $("sz-chrono"); if (!P || !P.table || !z) return;
    const montre = P.delai <= 3600 && P.E.phase !== "fin" && P.ouvert && !P.anim; z.classList.toggle("hidden", !montre); if (!montre) return;
    const r = resteSz(), txt = tempsP4(r); if (z.textContent !== txt) z.textContent = txt; z.classList.toggle("urgent", r < 10000);
    // À zéro, c'est le serveur qui joue la carte (ou donne la manche suivante) : on lui demande tout de suite.
    if (!r && !P.envoi && Date.now() - (P.verifie || 0) > 900) { P.verifie = Date.now(); rafraichirTableSz(); }
  }

  // ---------- La partie ----------
  // reprendre : la partie gardée sur l'appareil. Sinon une partie neuve, avec les réglages de l'accueil ; celui qui
  // commence la première manche change d'une partie à l'autre.
  function lancerSoloSz(reprendre) {
    arreterSz(); debloquerSonCh();
    const ec = SZX.memoire(profilDefi()); let solo = reprendre ? ec.solo : null, neuve = false;
    if (!solo) {
      const nb = ec.reglages.adversaires + 1, niveau = ec.reglages.niveau, libres = ROBOTS_SZ.slice(), noms = ["Toi"];
      for (let i = 1; i < nb; i++) noms.push(libres.splice(Math.floor(Math.random() * libres.length), 1)[0]);
      solo = { niveau, noms, E: SZX.nouvelle({ nb, cible: ec.reglages.cible, premier: quiCommence("szpaki", nb), alea: aleaSz, paquet: paquetSz() }) }; neuve = true;
      journalSz("solo_debut", { niveau, joueurs: nb, cible: solo.E.cible });
    }
    const P = partieSz = { table: false, moi: 0, niveau: solo.niveau, noms: solo.noms, E: solo.E, carte: null, opts: [], sel: [], anim: false, robot: false, fini: false, abandon: false, msg: null, aff: null };
    garderSz(); P.aff = affSz(P.E);
    afficherEcran("szpaki"); monterSz();
    if (P.E.phase === "decompte") return montrerDecompteSz(false);
    if (neuve) annoncerDonneSz(); else rendreSz();
    tourRobotSz();
  }
  const garderSz = () => { const P = partieSz; SZX.garderSolo(profilDefi(), { niveau: P.niveau, noms: P.noms, E: P.E }); };
  // Ce que l'écran montre d'un état du moteur : ma main, le centre, et des nombres pour le reste.
  const pointsSz = (l) => [l.includes(SZX.DEUX_PIQUE), l.includes(SZX.DIX_CARREAU)];
  const affSz = (E) => ({ centre: E.centre.slice(), main: E.mains[0].slice(), tailles: E.mains.map(m => m.length), nPrises: E.prises.map(p => p.length), nTrefles: E.prises.map(p => p.filter(c => SZX.couleur(c) === SZX.TREFLE).length),
    points: E.prises.map(pointsSz), scores: E.decompte ? E.decompte.avant.slice() : E.scores.slice(), pioche: E.pioche.length, tour: E.tour, dernier: E.dernier, manche: E.manche, marque: null, posee: null, neuves: false, bosse: null });
  const ajouterTasSz = (a, j, cartes) => { a.nPrises[j] += cartes.length; a.nTrefles[j] += cartes.filter(c => SZX.couleur(c) === SZX.TREFLE).length; const p = pointsSz(cartes); a.points[j] = [a.points[j][0] || p[0], a.points[j][1] || p[1]]; a.dernier = j; };
  const pretSz = () => { const P = partieSz; return P.carte != null && (!P.opts.length || P.opts.some(o => cleSz(o) === cleSz(P.sel))); };
  const nomSz = (j) => j ? partieSz.noms[j] : "Toi";

  function monterSz() {
    const P = partieSz, el = $("ecran-szpaki"); barreBac(true); P.sig = {};
    el.innerHTML = `<div class="ch-entete"><span class="mode-badge szpaki" id="sz-titre"></span><span class="ch-entete-actions"><span class="ym-chrono hidden" id="sz-chrono" aria-label="Temps restant"></span><button class="btn-rouge" id="sz-quitter">Quitter</button></span></div>
      <div id="sz-fin"></div>
      <div class="sz-table" id="sz-table">
        <div class="sz-joueurs n${P.E.nb}" id="sz-joueurs"></div>
        <div class="sz-tapis"><div class="sz-infos" id="sz-infos"></div><div class="sz-centre" id="sz-centre" role="group" aria-label="Cartes du centre"></div><p class="sz-effet hidden" id="sz-effet" aria-hidden="true"></p></div>
        <div class="sz-bas"><p class="sz-msg" id="sz-msg" role="status" aria-live="polite"></p>
          <div class="sz-options" id="sz-options"></div>
          <div class="sz-main" id="sz-main" role="group" aria-label="Ta main"></div>
          <div class="sz-actions" id="sz-actions"></div></div>
        <div class="ec-outils"><button type="button" class="ec-outil" id="sz-voir-regles" data-regles="szpaki" aria-haspopup="dialog">📖 Règles</button><button type="button" class="ec-outil hidden" id="sz-voir-decompte" aria-haspopup="dialog">📊 Décompte</button><button type="button" class="ec-outil" id="sz-abandon">🏳 Abandonner</button></div>
      </div>`;
    $("sz-quitter").addEventListener("click", () => demanderQuitter(partieAQuitter() ? null : partieSz.table ? quitterTableSz : () => ouvrirSzpaki()));
    $("sz-main").addEventListener("click", (ev) => { const b = ev.target.closest("button[data-c]"); if (b) toucherMainSz(Number(b.dataset.c)); });
    $("sz-centre").addEventListener("click", (ev) => { const b = ev.target.closest("button[data-c]"); if (b) toucherCentreSz(Number(b.dataset.c)); });
    $("sz-options").addEventListener("click", (ev) => { const b = ev.target.closest("button[data-o]"); if (b) choisirOptionSz(Number(b.dataset.o)); });
    $("sz-actions").addEventListener("click", (ev) => { const b = ev.target.closest("#sz-jouer"); if (b && !b.disabled) validerSz(); });
    $("sz-abandon").addEventListener("click", () => P.table
      ? confirmerDlg("Abandonner la partie ?", P.joueurs.filter(x => !x.abandon).length > 2 ? "La partie continue sans toi : le serveur jouera tes cartes, et tu ne pourras plus gagner." : `${(P.joueurs.find((x, j) => j && !x.abandon) || P.joueurs[1]).pseudo} gagnera la partie.`, () => { if (partieSz === P && !P.fini) appelTableSz("sz_abandonner", null); })
      : confirmerDlg("Abandonner la partie ?", "Elle compte comme une défaite.", () => { if (partieSz !== P || P.fini) return; finirSoloSz(true); montrerDecompteSz(true); }));
    // À une table, la manche suivante peut partir avant qu'on ait fini de lire : le dernier décompte reste à portée de main.
    $("sz-voir-decompte").addEventListener("click", () => { const Q = partieSz; if (Q && Q.E.decompte) vueJoueur(`Décompte de la manche ${Q.E.decompte.manche}`, htmlFeuilleSz(Q, Q.E.decompte, false), [["Fermer", fermerJoueur, "primary"]]); });
    clearInterval(ticSz); ticSz = P.table && P.delai <= 3600 ? setInterval(chronoSz, 250) : null;
    window.scrollTo(0, 0);
  }
  // Bandeau au milieu du tapis : « 6 + 5 = 11 ! », « Le Valet ramasse tout ! »…
  function effetSz(texte, classe) {
    const z = $("sz-effet"); if (!z) return;
    if (!texte) { z.classList.add("hidden"); return; }
    z.className = "sz-effet hidden" + (classe ? " " + classe : ""); z.textContent = texte; void z.offsetWidth; z.classList.remove("hidden");
  }
  // Change le contenu d'une zone seulement s'il a changé (à une table, l'écran est redessiné à chaque réponse du serveur).
  function majZoneSz(id, html) { const P = partieSz, z = $(id); if (!z || P.sig[id] === html) return false; P.sig[id] = html; z.innerHTML = html; return true; }
  function rendreSz() {
    const P = partieSz; if (!P || !$("sz-centre")) return;
    const a = P.aff, nb = P.E.nb, T = P.table, aMoi = monTourSz(), choisie = aMoi && P.carte != null, prenables = choisie ? new Set([].concat(...P.opts)) : null, plusieurs = choisie && P.opts.length > 1;
    $("sz-titre").textContent = T ? `Manche ${a.manche} · en ${SZX.cibleDe(P.E)} points` : `Manche ${a.manche} · ${nb > 2 ? "robots" : "robot"} ${nomNiveauSz(P.niveau).toLowerCase()}`;
    // Les joueurs : score, cartes en main (les dos), cartes ramassées, trèfles, et les deux cartes à 1 point.
    majZoneSz("sz-joueurs", P.noms.map((nom, j) => `<div class="sz-joueur${j === a.tour && !P.fini ? " actif" : ""}${a.bosse === j ? " bosse" : ""}${T && P.joueurs[j].abandon ? " parti" : ""}" id="sz-j-${j}" data-joueur="${j}">
        <span class="sz-qui"><span class="sz-av">${T ? htmlAvatarJoueur(P.joueurs[j], 24, j) : j ? `<span class="ch-robot" aria-hidden="true">🤖</span>` : htmlAvatarJoueur({ pseudo: (amis.profil && amis.profil.pseudo) || "Toi", moi: true }, 24, 0)}</span><span class="sz-nom">${j ? esc(nom) : "Toi"}${T && P.joueurs[j].abandon ? " 🏳" : ""}</span></span>
        <b class="sz-score" data-score="${j}" aria-label="${ptSz(a.scores[j])} ${a.scores[j] > 1.5 ? "points" : "point"} sur ${SZX.cibleDe(P.E)}">${ptHtmlSz(a.scores[j])}<small>/${SZX.cibleDe(P.E)}</small></b>
        <span class="sz-stats"><span data-tas="${j}" aria-label="${pluriel(a.nPrises[j], "carte ramassée")}"><i class="sz-ico-tas" aria-hidden="true"></i>${a.nPrises[j]}</span><span data-trefles="${j}" aria-label="${pluriel(a.nTrefles[j], "trèfle")}">${picSz(3)}${a.nTrefles[j]}</span></span>
        <span class="sz-plus">${j ? `<span class="sz-dos" data-main="${j}" role="img" aria-label="${pluriel(a.tailles[j], "carte")} en main">${"<i></i>".repeat(a.tailles[j])}</span>` : ""}${a.points[j][0] ? `<span class="sz-pt" data-point="${j}-2p" role="img" aria-label="a le 2 de pique">2${picSz(0)}</span>` : ""}${a.points[j][1] ? `<span class="sz-pt rouge" data-point="${j}-10k" role="img" aria-label="a le 10 de carreau">10${picSz(2)}</span>` : ""}</span></div>`).join(""));
    majZoneSz("sz-infos", `<span id="sz-pioche" aria-label="Pioche : ${pluriel(a.pioche, "carte")}"><i class="dc-dos" aria-hidden="true"></i>Pioche : ${a.pioche}</span><span id="sz-dernier">${a.dernier == null ? "Pas encore de prise" : `Dernière prise : ${a.dernier ? esc(P.noms[a.dernier]) : "toi"}`}</span>`);
    // Le centre. Ma carte choisie : ce qu'elle peut prendre s'allume, le reste s'éteint.
    majZoneSz("sz-centre", a.centre.length ? a.centre.map((c, i) => {
      const pren = !!prenables && prenables.has(c), sel = (choisie && P.sel.includes(c)) || (a.marque && a.marque.includes(c));
      const cls = `sz-carte${sel ? " choisie" : ""}${pren ? " prenable" : choisie ? " hors" : ""}${a.posee === c ? " posee" : ""}${a.neuves ? " neuve" : ""}`;
      return plusieurs && pren ? `<button type="button" class="${cls}" style="--i:${i}" data-c="${c}" aria-pressed="${!!sel}" aria-label="${nomCarteSz(c)}">${svgCarteSz(c)}</button>` : `<span class="${cls}" style="--i:${i}" data-c="${c}" role="img" aria-label="${nomCarteSz(c)}${pren ? " : sera ramassée" : ""}">${svgCarteSz(c)}</span>`; }).join("")
      : `<p class="sz-vide">Le centre est vide.</p>`);
    // Les façons de prendre, quand il y en a plusieurs (faire 11 ; choisir sa Dame ou son Roi).
    majZoneSz("sz-options", plusieurs ? P.opts.map((o, i) => { const on = cleSz(o) === cleSz(P.sel);
      return `<button type="button" class="sz-option${on ? " on" : ""}" data-o="${i}" aria-pressed="${on}" aria-label="Prendre ${o.map(nomCarteSz).join(" et ")}">${o.map(etiSz).join(`<i>+</i>`)}</button>`; }).join("") : "");
    // Ma main.
    majZoneSz("sz-main", a.main.length ? a.main.map((c, i) => `<button type="button" class="sz-carte${choisie && P.carte === c ? " choisie" : ""}${a.neuves ? " neuve" : ""}" style="--i:${i}" data-c="${c}" ${aMoi ? `aria-pressed="${P.carte === c}"` : "disabled"} aria-label="${nomCarteSz(c)}">${svgCarteSz(c)}</button>`).join("")
      : `<p class="sz-vide">${P.fini || P.E.phase !== "jeu" ? "" : "Tu as joué tes 4 cartes."}</p>`);
    let actions = "", msg = P.msg || "";
    if (choisie) {
      const c = P.carte, v = SZX.valeur(c), n = P.sel.length, somme = P.sel.reduce((s, x) => s + SZX.valeur(x), v);
      if (!P.opts.length) {
        actions = `<button class="btn primary btn-large" id="sz-jouer">Poser ${leSz(c)}</button>`;
        msg = v === SZX.VALET ? "Rien à ramasser pour ce Valet : il sera posé au centre." : v === SZX.DAME ? "Pas de Dame au centre : elle sera posée." : v === SZX.ROI ? "Pas de Roi au centre : il sera posé." : `Rien ne fait 11 avec ${leSz(c)} : il sera posé au centre.`;
      } else if (pretSz()) {
        const g = SZX.genre(c, P.sel);
        actions = `<button class="btn primary btn-large" id="sz-jouer">${g === "valet" ? "Ramasser" : "Prendre"} ${pluriel(n, "carte")}</button>`;
        msg = g === "onze" ? `${[c].concat(P.sel).map(x => SZX.valeur(x)).join(" + ")} = 11 : tu peux prendre.` : g === "valet" ? `Ton Valet ramasse ${n > 1 ? `les ${n} cartes` : "la carte"} de l'As au 10.` : g === "valets" ? "Un Valet est au centre : ton Valet ne prend que les Valets." : g === "dames" ? `Ta Dame prend ${leSz(P.sel[0])}.` : `Ton Roi prend ${leSz(P.sel[0])}.`;
      } else {
        actions = `<button class="btn btn-large" id="sz-jouer" disabled>${v === SZX.DAME ? "Choisis la Dame à prendre" : v === SZX.ROI ? "Choisis le Roi à prendre" : "Choisis les cartes à prendre"}</button>`;
        msg = v === SZX.DAME ? `${P.opts.length} Dames au centre : la tienne n'en prend qu'une, touche-la.` : v === SZX.ROI ? `${P.opts.length} Rois au centre : le tien n'en prend qu'un, touche-le.` : n ? `${[c].concat(P.sel).map(x => SZX.valeur(x)).join(" + ")} = ${somme} : il manque ${SZX.ONZE - somme}.` : `${pluriel(P.opts.length, "façon")} de faire 11 avec ${leSz(c)} : choisis-en une.`;
      }
    } else if (!msg && !P.fini && P.E.phase === "jeu") msg = aMoi ? "À toi : choisis une carte de ta main." : P.envoi ? "Un instant…" : P.E.tour ? `${P.noms[P.E.tour]} réfléchit…` : "";
    majZoneSz("sz-actions", actions);
    const zm = $("sz-msg"); if (zm.textContent !== msg) zm.textContent = msg;
    $("sz-abandon").disabled = P.fini || (T && (P.moi !== 0 || P.joueurs[0].abandon));
    $("sz-voir-decompte").classList.toggle("hidden", !T || !P.E.decompte);
  }
  // Toucher une carte de ma main : la choisir (ce qu'elle peut prendre s'allume) ; la toucher encore : la jouer, si le
  // coup est complet (ou la reposer, s'il reste des cartes à choisir au centre).
  function toucherMainSz(c) {
    const P = partieSz; if (!monTourSz() || !P.E.mains[0].includes(c)) return; debloquerSonCh();
    if (P.carte === c) { if (pretSz()) return validerSz(); P.carte = null; P.opts = []; P.sel = []; return rendreSz(); }
    P.carte = c; P.opts = SZX.options(P.E.centre, c); P.sel = P.opts.length === 1 ? P.opts[0].slice() : []; P.msg = null; effetCh("pas"); rendreSz();
  }
  // Plusieurs façons de faire 11 : on touche les cartes du centre (seules celles qui mènent encore à 11 s'ajoutent), ou une étiquette.
  function toucherCentreSz(c) {
    const P = partieSz; if (!monTourSz() || P.carte == null || P.opts.length < 2 || !P.opts.some(o => o.includes(c))) return; debloquerSonCh();
    if (P.sel.includes(c)) P.sel = P.sel.filter(x => x !== c);
    else { const avec = P.sel.concat([c]); P.sel = P.opts.some(o => avec.every(x => o.includes(x))) ? avec : [c]; }
    effetCh("pas"); rendreSz();
  }
  function choisirOptionSz(i) { const P = partieSz; if (!monTourSz() || P.carte == null || !P.opts[i]) return; debloquerSonCh(); P.sel = P.opts[i].slice(); effetCh("pas"); rendreSz(); }
  function validerSz() { const P = partieSz; if (!monTourSz() || !pretSz()) return; debloquerSonCh(); coupSz(P.carte, P.opts.length ? P.sel.slice() : []); }

  // Une carte vole d'un point à un autre (de : un élément, ou sa place relevée avant de redessiner). Sans animation si le système le demande.
  function volSz(de, vers, c, ms) {
    const scene = $("sz-table");
    if (!scene || !de || !vers || !scene.animate || viteSz() || matchMedia("(prefers-reduced-motion: reduce)").matches) return pauseSz(ms * .6);
    const s = scene.getBoundingClientRect(), a = de.getBoundingClientRect ? de.getBoundingClientRect() : de, b = vers.getBoundingClientRect(), l = 50, el = document.createElement("span");
    el.className = "sz-carte sz-vol"; el.style.setProperty("--lc", l + "px"); el.innerHTML = svgCarteSz(c);
    el.style.left = (a.left + a.width / 2 - s.left - l / 2) + "px"; el.style.top = (a.top + a.height / 2 - s.top - l * .7) + "px";
    scene.appendChild(el);
    const dx = b.left + b.width / 2 - a.left - a.width / 2, dy = b.top + b.height / 2 - a.top - a.height / 2;
    return new Promise(fin => { let fait = false; const oter = () => { if (fait) return; fait = true; el.remove(); fin(); };
      try { const an = el.animate([{ transform: "translate(0, 0) rotate(-8deg) scale(1)" }, { transform: `translate(${dx}px, ${dy}px) rotate(5deg) scale(.82)` }], { duration: ms, easing: "cubic-bezier(.3, .7, .3, 1)", fill: "forwards" }); an.onfinish = oter; an.oncancel = oter; } catch (e) {}
      setTimeout(oter, ms + 80); });
  }
  // Un coup, le mien ou celui d'un robot : le moteur le juge, la partie est gardée, puis l'écran le montre.
  async function coupSz(c, prise) {
    if (partieSz.table) return envoyerSz("sz_jouer", { p_coup: partieSz.coup, p_carte: c, p_prise: prise });   // à une table, c'est le serveur qui juge
    const P = partieSz, E = P.E, avant = affSz(E), evt = SZX.jouer(E, c, prise);
    if (!evt) { P.carte = null; P.opts = []; P.sel = []; rendreSz(); toastNav("Ce coup n'est pas permis."); return; }
    if (E.phase === "fin") finirSoloSz(false); else garderSz();
    P.anim = true; P.carte = null; P.opts = []; P.sel = [];
    await montrerCoupSz(P, avant, evt);
    if (partieSz !== P || P.abandon) return;
    P.anim = false; P.msg = null; effetSz(null); P.aff = affSz(E);
    if (evt.suite === "manche") return montrerDecompteSz(true);
    rendreSz(); if (E.tour === 0) effetCh("tour");
    tourRobotSz();
  }
  async function montrerCoupSz(P, a, evt) {
    const vivant = () => partieSz === P && ecranCourant === "szpaki" && !P.abandon && !!$("sz-centre"), j = evt.j, moi = j === 0, qui = moi ? "Tu" : P.noms[j], n = evt.prise.length;
    const source = moi ? $("sz-main").querySelector(`[data-c="${evt.carte}"]`) : $("sz-j-" + j), place = source ? source.getBoundingClientRect() : null;
    P.aff = a; a.tailles[j]--; if (moi) a.main = a.main.filter(x => x !== evt.carte);
    P.msg = `${qui} ${moi ? "joues" : "joue"} ${leSz(evt.carte)}.`; rendreSz(); effetCh("carte");
    await volSz(place, $("sz-centre"), evt.carte, 320); if (!vivant()) return;
    a.centre.push(evt.carte);
    if (!n) { a.posee = evt.carte; P.msg = `${qui} ${moi ? "poses" : "pose"} ${leSz(evt.carte)} au centre.`; rendreSz(); await pauseSz(moi ? 450 : 900); if (!vivant()) return; a.posee = null; }
    else {
      const lot = [evt.carte].concat(evt.prise), g = evt.genre;
      a.marque = lot; P.msg = `${qui} ${moi ? "ramasses" : "ramasse"} ${pluriel(lot.length, "carte")}.`; rendreSz();
      effetSz(g === "onze" ? `${lot.map(x => SZX.valeur(x)).join(" + ")} = 11 !` : g === "valet" ? "Le Valet ramasse tout !" : g === "valets" ? "Valet prend Valet !" : g === "dames" ? "Dame prend Dame !" : "Roi prend Roi !", g === "valet" ? "valet" : "bravo");
      effetCh(g === "valet" ? "maison" : "sortie", moi ? 25 : 0);
      await pauseSz(g === "valet" ? 1150 : 900); if (!vivant()) return;
      await ramasserSz(P, a, j, lot); if (!vivant()) return;
    }
    a.tour = (j + 1) % P.E.nb;
    if (evt.suite === "donne") {
      P.msg = "Tout le monde a joué : 4 nouvelles cartes chacun."; effetSz(null); rendreSz(); await pauseSz(700); if (!vivant()) return;
      // À une table, le téléphone ne connaît que sa main : les autres ont de nouveau 4 cartes, la pioche en compte 4 de moins par joueur.
      const b = P.table ? Object.assign(a, { main: evt.main.slice(), tailles: a.tailles.map(() => SZX.MAIN), pioche: Math.max(0, a.pioche - SZX.MAIN * P.E.nb) }) : affSz(P.E);
      b.centre = a.centre.slice(); P.aff = b; donnerSz(b); await pauseSz(650);
    } else if (evt.suite === "manche") {
      const r = evt.ramasse; effetSz(null);
      if (r && r.j != null) {
        a.marque = r.cartes.slice(); P.msg = `Fin de la manche : ${r.j ? P.noms[r.j] + " a fait" : "tu as fait"} la dernière prise et ${r.j ? "ramasse" : "ramasses"} le reste (${pluriel(r.cartes.length, "carte")}).`; rendreSz();
        effetSz(`${r.j ? P.noms[r.j] + " ramasse" : "Tu ramasses"} le reste !`, "bravo"); effetCh("maison"); await pauseSz(1300); if (!vivant()) return;
        await ramasserSz(P, a, r.j, r.cartes); if (!vivant()) return;
      } else if (r) { P.msg = "Fin de la manche : personne n'a fait de prise, ces cartes ne vont à personne."; rendreSz(); await pauseSz(1500); }
      else { P.msg = "Fin de la manche : le centre est vide."; rendreSz(); await pauseSz(700); }
    }
  }
  // Des cartes du centre s'envolent vers le tas d'un joueur, dont les compteurs montent.
  async function ramasserSz(P, a, j, lot) {
    const centre = $("sz-centre"), places = lot.map(c => { const e = centre.querySelector(`[data-c="${c}"]`); return [c, e ? e.getBoundingClientRect() : null]; });
    a.centre = a.centre.filter(c => !lot.includes(c)); a.marque = null; rendreSz();
    await Promise.all(places.map(([c, r], i) => volSz(r, $("sz-j-" + j), c, 340 + Math.min(i, 6) * 45)));
    if (partieSz !== P || P.abandon || !$("sz-centre")) return;
    effetSz(null); ajouterTasSz(a, j, lot); a.bosse = j; rendreSz(); effetCh("pas"); await pauseSz(280); a.bosse = null;
  }
  // Distribution : les cartes arrivent une à une (la classe « neuve » ne sert qu'à ce dessin-là).
  function donnerSz(a) { a.neuves = true; effetCh("pioche"); rendreSz(); a.neuves = false; }
  function annoncerDonneSz() {
    const P = partieSz, p = SZX.premierDe(P.E);
    P.msg = P.E.manche === 1 ? (p ? `${P.noms[p]} commence la partie.` : "Tu commences la partie.") : (p ? `Manche ${P.E.manche} : ${P.noms[p]} commence.` : `Manche ${P.E.manche} : tu commences.`);
    donnerSz(P.aff); if (p === 0) P.msg = null;
  }
  // Les robots jouent à vue, l'un après l'autre, jusqu'à ce que ce soit à moi.
  async function tourRobotSz() {
    const P = partieSz; if (!P || P.robot) return; P.robot = true;
    while (partieSz === P && !P.fini && P.E.phase === "jeu" && P.E.tour !== 0) {
      await pauseSz(P.msg ? 1100 : 750); if (partieSz !== P || P.fini || P.E.phase !== "jeu" || P.E.tour === 0) break;
      const c = SZX.conseil(SZX.vue(P.E, P.E.tour), P.niveau, aleaSz); if (!c) break;
      await coupSz(c.carte, c.prise); if (partieSz !== P) return;   // coupSz ne relance pas cette boucle : P.robot est vrai
    }
    P.robot = false;
  }
  // La partie est finie (quelqu'un a atteint le but), ou je l'abandonne : elle entre dans le bilan et l'historique.
  function finirSoloSz(abandon) {
    const P = partieSz, E = P.E; if (P.fini) return; P.fini = true; P.abandon = !!abandon;
    SZX.enregistrerPartie(profilDefi(), { niveau: P.niveau, noms: P.noms, scores: E.scores, gagnant: abandon ? null : E.gagnant, manches: E.manche, abandon: !!abandon, cible: SZX.cibleDe(E) });
    xpSeul("szpaki", P, E.gagnant === 0, abandon);   // comptée tout de suite : quitter pendant les cartes qui tombent ne perd rien
    journalSz("solo_fin", { niveau: P.niveau, joueurs: E.nb, cible: SZX.cibleDe(E), gagne: !abandon && E.gagnant === 0, score: E.scores[0], manches: E.manche, fin: abandon ? "abandon" : "score" });
  }
  function mancheSuivanteSz() {
    const P = partieSz; if (!P || P.fini || P.E.phase !== "decompte") return; debloquerSonCh();
    SZX.mancheSuivante(P.E, aleaSz, paquetSz()); aCommence("szpaki", SZX.premierDe(P.E)); garderSz();
    $("sz-fin").innerHTML = ""; $("sz-table").classList.remove("hidden"); barreBac(true);
    P.anim = false; P.aff = affSz(P.E); annoncerDonneSz(); window.scrollTo(0, 0); tourRobotSz();
  }
  // Fin d'une manche : le décompte, ligne par ligne ; à 21, le gagnant et le classement. direct : la manche vient de
  // finir sous mes yeux (bruit, confettis) ; sinon c'est une partie rouverte au décompte.
  // La feuille du décompte d'une manche : une colonne par joueur.
  function htmlFeuilleSz(P, D, fin) {
    const E = P.E, J = P.noms.map((n, j) => j), nom = (j) => j === P.moi ? "Toi" : esc(P.noms[j]), pts = (n) => n ? `<em>+${ptHtmlSz(n)}</em>` : "";
    const ligne = (lib, aide, f, cls) => `<tr${cls ? ` class="${cls}"` : ""}><th scope="row"><b>${lib}</b>${aide ? `<small>${aide}</small>` : ""}</th>${J.map(j => `<td data-dec="${cls || lib}-${j}">${f(j)}</td>`).join("")}</tr>`;
    return `<table class="sz-feuille n${E.nb}"><thead><tr><td></td>${J.map(j => `<th scope="col"${fin && j === E.gagnant ? ` class="actif"` : ""}>${nom(j)}</th>`).join("")}</tr></thead><tbody>
          ${ligne("Cartes", "le plus : 2 points", j => `${D.cartes[j]}${pts(D.ptsCartes[j])}`)}
          ${ligne("Trèfles", "le plus : 1 point", j => `${D.trefles[j]}${pts(D.ptsTrefles[j])}`)}
          ${ligne("2 de pique", "1 point", j => D.deux === j ? pts(1) : "–")}
          ${ligne("10 de carreau", "1 point", j => D.dix === j ? pts(1) : "–")}
          ${ligne("Manche", "", j => `+${ptHtmlSz(D.points[j])}`, "sz-manche")}
          ${ligne("Score", `but : ${SZX.cibleDe(E)}`, j => ptHtmlSz(D.apres[j]), "sz-total")}</tbody></table>`;
  }
  // Fin d'une manche : le décompte, ligne par ligne ; au but, le gagnant et le classement. direct : la manche vient de
  // finir sous mes yeux (bruit, confettis) ; sinon c'est une partie rouverte au décompte. discret : l'écran est déjà là,
  // seul un détail a changé (quelqu'un s'est assis à la table). À une table, « Manche suivante » et « Revanche » passent par le serveur.
  function montrerDecompteSz(direct, discret) {
    const P = partieSz, E = P.E, D = E.decompte, z = $("sz-fin"), T = P.table, fin = E.phase === "fin", g = E.gagnant, gagne = fin && g === P.moi && !P.abandon, J = P.noms.map((n, j) => j);
    const parAbandon = T && fin && P.fin === "abandon", parti = (j) => T && !!P.joueurs[j].abandon;
    $("sz-table").classList.add("hidden"); $("sz-titre").textContent = fin || P.abandon ? "Partie terminée" : `Manche ${E.manche} · décompte`;
    const nom = (j) => j === P.moi ? "Toi" : esc(P.noms[j]);
    const classement = J.slice().sort((x, y) => E.scores[y] - E.scores[x]), rangs = classement.map((j, i) => `${i + 1}. ${nom(j)} ${ptSz(E.scores[j])}${parti(j) ? " (abandon)" : ""}`).join(" · ");
    let html, detail = "";   // partie finie : la feuille de décompte passe sous les boutons, « Rejouer » se voit tout de suite
    if (P.abandon) html = `<div class="panel p4-resultat"><h2 id="sz-titre-fin" tabindex="-1">Partie abandonnée</h2><p>${J.map(j => `${nom(j)} ${ptSz(E.scores[j])}`).join(" · ")}<br>Niveau ${nomNiveauSz(P.niveau).toLowerCase()} : ${bilanSz(SZX.memoire(profilDefi()).bilans[P.niveau])}</p>`;
    else if (parAbandon || !D) html = `<div class="panel p4-resultat"><h2 id="sz-titre-fin" tabindex="-1">${gagne ? "🏆 Tu gagnes par abandon !" : `${nom(g)} gagne par abandon`}</h2><p>${rangs}</p>`;
    else {
      // Un joueur qui a abandonné ne gagne plus : le but atteint par lui seul ne fait ni vainqueur ni égalité.
      const r = D.ramasse, reste = J.filter(j => !parti(j)), egalite = !fin && Math.max.apply(null, reste.map(j => E.scores[j])) >= SZX.cibleDe(E);
      const titre = fin ? (gagne ? "🏆 Tu gagnes la partie !" : `${nom(g)} gagne la partie`) : `Fin de la manche ${D.manche}`;
      // À égalité, les points se partagent : le décompte le dit.
      const nC = D.plusCartes.filter(Boolean).length, nT = D.plusTrefles.filter(Boolean).length, mots = ["", "", "deux", "trois", "quatre"];
      const partage = [nC > 1 ? `Égalité aux cartes : les 2 points sont partagés à ${mots[nC]}.` : "", nT > 1 ? `Égalité aux trèfles : le point est partagé à ${mots[nT]}.` : ""].filter(Boolean).join(" ");
      html = `<div class="panel p4-resultat"><h2 id="sz-titre-fin" tabindex="-1">${titre}</h2>
        ${fin ? scoreFinal(classement.map(j => ({ nom: j === P.moi ? "Toi" : P.noms[j], v: E.scores[j], gagne: j === g }))) : ""}<p>${fin ? `<span class="cache-txt">${rangs}</span>` : ""}${r ? (r.j == null ? "Personne n'a fait de prise : les cartes du centre ne vont à personne." : `${r.j === P.moi ? "Tu as" : nom(r.j) + " a"} fait la dernière prise et ramassé le reste du centre (${pluriel(r.cartes.length, "carte")}).`) : "Le centre était vide à la fin de la manche."}${partage ? `<br>${partage}` : ""}${egalite ? `<br>Égalité à ${SZX.cibleDe(E)} ou plus : on joue une manche de plus.` : ""}</p>
        ${fin ? "" : htmlFeuilleSz(P, D, fin)}`; if (fin) detail = htmlFeuilleSz(P, D, fin);
    }
    const i = SZX.NIVEAUX.findIndex(n => n.id === P.niveau), plusFort = SZX.NIVEAUX[i + 1], suivant = (SZX.premierDe(E) + 1) % E.nb, commencera = `<p class="small" style="margin:0;text-align:center">${suivant === P.moi ? "Tu commenceras." : `${nom(suivant)} commencera.`}`;
    const xp = P.abandon || !fin ? "" : !T ? xpSeul("szpaki", P, gagne) : P.moi === 0 ? xpAmi("szpaki", etatTableSz.code + "-" + P.numero, gagne, parti(0)) : "";
    if (T) html += fin ? `<p class="small" id="sz-victoires" style="text-align:center">Victoires : ${etatTableSz.membres.map(m => `${m.moi ? "toi" : esc(m.pseudo)} ${m.victoires}`).join(" · ")}${P.attente.length ? `<br>${P.attente.map(esc).join(", ")} ${P.attente.length > 1 ? "attendent" : "attend"} la prochaine partie.` : ""}</p>${xp}
        <div class="actions-fin">${P.ouvert ? zoneRv("szpaki", P.moi === 0 ? "" : "Nouvelle partie") : `<p class="small" style="margin:0">Cette table est fermée.</p>`}<button class="btn btn-large" id="sz-accueil">${tableSz.conv ? "Retour à la conversation" : "Retour à Szpaki"}</button>${boutonAutresJeux()}</div>${detail}</div>`
      : `<div class="actions-fin">${!P.ouvert ? `<p class="small" style="margin:0">Cette table est fermée.</p>` : P.moi === 0 && !parti(0) ? `<button class="btn primary btn-large" id="sz-suivante">Manche suivante</button>${commencera} ${P.delai > 3600 ? "Sans réponse, la manche part toute seule au bout de 3 jours." : "Sans réponse, la manche part toute seule à la fin du compte à rebours."}</p>`
        : `${commencera} Tu as abandonné : les autres joueurs lancent la manche suivante.</p>`}</div></div>`;
    else html += fin || P.abandon ? `${xp}<div class="actions-fin">${boutonsNiveauFin(gagne, `<button class="btn btn-large" id="sz-rejouer">Rejouer</button>`, plusFort ? `<button class="btn btn-large" id="sz-plus-fort">${gagne ? "Passer au" : "Essayer le"} niveau ${plusFort.nom.toLowerCase()}</button>` : "")}${rangFin("sz-accueil", "Réglages et historique")}</div>${detail}</div>`
      : `<div class="actions-fin"><button class="btn primary btn-large" id="sz-suivante">Manche suivante</button>${commencera}</p></div></div>`;
    z.innerHTML = html; brancherNav(z);
    const on = (id, f) => { const b = $(id); if (b) b.addEventListener("click", f); };
    on("sz-suivante", () => T ? (debloquerSonCh(), appelTableSz("sz_suite", $("sz-suivante"), { p_manche: E.manche })) : mancheSuivanteSz());
    on("sz-rejouer", () => lancerSoloSz(false)); on("sz-accueil", () => T ? quitterTableSz() : ouvrirSzpaki());
    on("sz-plus-fort", () => { SZX.reglerSolo(profilDefi(), { niveau: plusFort.id }); lancerSoloSz(false); });
    if (T && fin) majRv("szpaki");
    if (discret) return;
    window.scrollTo(0, 0);
    if (fin || P.abandon) { fermerConfirmation(); barreBac(false); if ($("dlg-joueur").open && $("joueur-titre") && /^Décompte/.test($("joueur-titre").textContent)) fermerJoueur(); }
    if (T && fin && P.direct && !P.clos) { P.clos = true; if (P.moi === 0) journalSz("partie_finie", { gagne, joueurs: E.nb, rythme: P.delai, cible: SZX.cibleDe(E), manches: E.manche, fin: P.fin || "score" }); }
    if (!direct) return;
    if (fin) { effetCh(gagne ? "victoire" : "defaite", gagne ? [60, 40, 60, 40, 160] : 0); if (gagne) confettis(); } else if (!P.abandon) effetCh("tour");
    setTimeout(() => { if (partieSz !== P) return; const t = $("sz-titre-fin"); if (t) t.focus({ preventScroll: true }); }, 400);
  }
