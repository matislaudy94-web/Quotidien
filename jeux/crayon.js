// Coup de crayon : le code du jeu, chargé quand on l'ouvre (voir « Jeux chargés à la demande » dans index.html).
// Entre amis seulement, de 2 à 8 joueurs. Le serveur tient tout : le mot, les réponses, l'ordre, les points et les chronos.
// Ce téléphone ne reçoit le mot que si son joueur dessine ou l'a trouvé. Le dessin passe par le direct (direct.js, évènement
// « trait ») et par une copie sur le serveur : voir crayon.js.
  let ticCr = null, vueCr = null, secCr = 0, forceCr = 0, podiumCr = null;
  const lienCr = (code) => location.origin + location.pathname + "?crayon=" + code;
  const ptsCr = (n) => pluriel(n | 0, "point");
  const listeCr = (l) => l.length > 1 ? l.slice(0, -1).join(", ") + " et " + l[l.length - 1] : l[0] || "";
  const medailleCr = (i) => ["🥇", "🥈", "🥉"][i] || i + 1;
  const nomCr = (m) => m ? (m.moi ? "Toi" : esc(m.pseudo)) : "?";
  const parSiegeCr = (g, k) => g.membres.find(x => x.siege === k);
  const dessinCr = (g, m, taille) => htmlAvatarJoueur(m, taille, Math.max(0, g.membres.indexOf(m)));
  // Pendant une partie, on regarde souvent sans toucher : l'écran du téléphone ne doit pas s'éteindre. Le système lâche ce
  // verrou quand l'application passe à l'arrière-plan : il est redemandé au retour. Sans effet là où il n'existe pas.
  let veilleCr = null, veilleDemandee = false;
  async function veillerCr(oui) {
    if (oui === veilleDemandee && (!oui || (veilleCr && !veilleCr.released))) return; veilleDemandee = oui;
    if (!oui) { const v = veilleCr; veilleCr = null; if (v) v.release().catch(() => {}); return; }
    if (!navigator.wakeLock || document.hidden) return;
    try { const v = await navigator.wakeLock.request("screen"); if (!veilleDemandee || (veilleCr && !veilleCr.released)) v.release().catch(() => {}); else veilleCr = v; } catch (e) {}
  }
  function arreterCr() { veillerCr(false); clearTimeout(sondeCr); clearInterval(ticCr); sondeCr = ticCr = null; if (salonCr) poserMainCr(salonCr, null); DIRECT.quandTrait(null); salonCr = null; etatSalonCr = null; vueCr = null; podiumCr = null; }

  // ---------- L'accueil du jeu ----------
  function ouvrirCrayon(depuisAmis) {
    if (typeof depuisAmis === "boolean") crDepuisAmis = depuisAmis;
    quitterJeuPrincipal(); arreterCr();
    if (!crOuvertTrace) { crOuvertTrace = true; journalCr("ouverture", {}); }
    afficherEcran("crayon"); rendreCrAccueil();
    if (amis.profil) { pouls(); planifierPouls(); }
  }
  function rendreCrAccueil() {
    const el = $("ecran-crayon"), salons = CRX.memoire(profilDefi()).salons;
    barreBac(false);
    el.innerHTML = `${mentionVisiteur(true)}<span class="mode-badge crayon">Coup de crayon</span><h2 class="titre-ecran" style="margin-top:4px">Dessine, les autres devinent</h2>
      <svg class="cr-croquis" viewBox="0 0 220 84" aria-hidden="true"><path d="M20 66V38l26-20 26 20v28zM38 66V48h14v18"/><path class="b" d="M112 60c-16 0-16-22 0-21 2-15 26-15 28 0 17-2 17 21 0 21z"/><path class="c" d="M176 62l4-16 22-22 11 11-22 22zM180 46l11 11"/></svg>
      <p class="sous-ecran">L'un dessine un mot au doigt, les autres le devinent en direct. Plus tu trouves vite, plus tu marques.</p>${boutonRegles("crayon")}
      <div class="panel"><h2>Jouer entre amis</h2>
        <p class="small" style="margin:0">De ${CRX.MIN} à ${CRX.MAX} joueurs, chacun sur son téléphone.</p>
        <div class="actions-fin"><div class="rang"><button class="btn btn-jaune" id="cr-creer">Créer un salon</button><button class="btn" id="cr-rejoindre">J'ai un code</button></div></div></div>
      <div id="cr-form"></div>
      ${amisActif() ? `<div class="panel" id="cr-amis" data-jeu="crayon" data-salon="">${htmlAmisEnLigne("")}</div>` : ""}
      ${salons.length ? `<div class="panel" id="cr-salons"><h2>Mes salons</h2>${salons.slice(0, 6).map(x => `<div class="amis-ligne"><div class="qui"><strong>${esc(x.titre)}</strong><span class="small">${esc(x.code)}</span></div><button class="btn" data-salon="${esc(x.code)}">Ouvrir</button></div>`).join("")}</div>` : ""}
      <div class="panel"><details id="cr-regles"${salons.length ? "" : " open"}><summary class="pli">Les règles en bref</summary><ul class="bn-regles">
        <li>Chacun dessine à son tour : il choisit <strong>un mot parmi trois</strong> et a <strong>80 secondes</strong>.</li>
        <li>Les autres <strong>tapent leurs réponses</strong>, autant qu'ils veulent. Le nombre de lettres est affiché ; une ou deux lettres apparaissent vers la fin.</li>
        <li>Trouver rapporte de <strong>50 à 100 points</strong> : plus c'est rapide, plus ça rapporte.</li>
        <li>Le dessinateur marque jusqu'à <strong>80 points</strong>, selon le nombre de joueurs qui trouvent.</li>
        <li>Interdit d'écrire le mot, ou des lettres, sur le dessin.</li></ul></details></div>`;
    $("cr-creer").addEventListener("click", () => amis.profil ? defierAmis([], "crayon") : formulaireCr(true));
    $("cr-rejoindre").addEventListener("click", () => formulaireCr(false));
    el.querySelectorAll("#cr-salons [data-salon]").forEach(b => b.addEventListener("click", () => ouvrirSalonCr(b.dataset.salon)));
    const za = $("cr-amis"); if (za) brancherAmisEnLigne(za);
    brancherNav(el);
  }
  const champPseudoCr = () => `<label class="small" for="cr-champ-pseudo">Ton pseudo (visible par les autres joueurs)</label>
    <input class="champ" id="cr-champ-pseudo" maxlength="16" autocomplete="nickname" value="${esc((amis.profil && amis.profil.pseudo) || store.get("quotidien_pseudo") || "")}" placeholder="Ex. Mat" required>`;
  function formulaireCr(creer) {
    const zone = $("cr-form");
    zone.innerHTML = `<div class="panel"><h2>${creer ? "Créer un salon" : "Rejoindre un salon"}</h2><form id="cr-form-salon">
        ${creer ? "" : `<label class="small" for="cr-champ-code">Code du salon (6 caractères)</label><input class="champ" id="cr-champ-code" maxlength="6" autocapitalize="characters" autocomplete="off" placeholder="Ex. 4C59K7" style="margin-bottom:10px;text-transform:uppercase" required>`}
        ${champPseudoCr()}
        <div class="actions" style="margin-top:10px"><button class="btn primary btn-large" type="submit">${creer ? "Créer le salon" : "Rejoindre"}</button></div><p class="cr-err" id="cr-err" role="alert"></p></form></div>`;
    zone.scrollIntoView({ behavior: "smooth", block: "center" });
    $("cr-form-salon").addEventListener("submit", async (ev) => {
      ev.preventDefault(); const pseudo = pseudoPropre($("cr-champ-pseudo").value); if (!pseudo) { $("cr-err").textContent = "Choisis un pseudo."; return; }
      store.set("quotidien_pseudo", pseudo); const b = ev.target.querySelector("[type=submit]"), lib = b.textContent; b.disabled = true; b.textContent = "Un instant…";
      try {
        const code = creer ? "" : $("cr-champ-code").value.toUpperCase().replace(/[^A-Z0-9]/g, "");
        const r = creer ? await API.rpc("cr_creer", { p_joueur: joueurDefi(), p_pseudo: pseudo }) : await API.rpc("cr_rejoindre", { p_code: code, p_joueur: joueurDefi(), p_pseudo: pseudo });
        if (!r || !r.ok) throw new Error(RAISONS_CR[r && r.raison] || (creer ? "Création impossible." : "Impossible de rejoindre ce salon."));
        if (creer) journalCr("salon_cree", {}); else if (!r.deja) journalCr("salon_rejoint", {});
        assurerProfilAmis(pseudo); ouvrirSalonCr(creer ? r.code : code, creer);
      } catch (e) { $("cr-err").textContent = e.message && !/fetch|abort|network/i.test(e.message) ? e.message : "Connexion impossible. Vérifie ta connexion puis réessaie."; b.disabled = false; b.textContent = lib; }
    });
  }

  // ---------- Un salon : entrer, suivre l'état ----------
  // Invitation acceptée, en bandeau ou dans une conversation : on entre avec le pseudo du profil, sans formulaire.
  async function rejoindreSalonCr(code, conv) {
    const pseudo = (amis.profil && amis.profil.pseudo) || pseudoPropre(store.get("quotidien_pseudo"));
    if (pseudo) { try { const r = await API.rpc("cr_rejoindre", { p_code: code, p_joueur: joueurDefi(), p_pseudo: pseudo }); if (r && r.ok && !r.deja) journalCr("salon_rejoint", { par: "invitation" }); } catch (e) {} }
    return ouvrirSalonCr(code, false, conv);
  }
  async function ouvrirSalonCr(code, vientDeCreer, conv) {
    crDepuisAmis = true; quitterJeuPrincipal(); arreterCr();
    const D = salonCr = { code: String(code).toUpperCase(), vientDeCreer: !!vientDeCreer, conv: conv || null, charge: false, limite: null, outil: { c: 0, e: 0 }, main: null, dessin: null, tampon: [] };
    afficherEcran("crayon"); barreBac(false);
    $("ecran-crayon").innerHTML = `<span class="mode-badge crayon">Coup de crayon</span><div class="panel"><span class="spin" aria-hidden="true"></span> Chargement du salon…</div>`;
    if (amis.profil) { pouls(); planifierPouls(); }
    ticCr = setInterval(tictacCr, 200); DIRECT.quandTrait(recevoirTraitCr);
    await rafraichirSalonCr(); if (salonCr === D) planifierSondeCr();
  }
  function planifierSondeCr() {
    clearTimeout(sondeCr); if (!salonCr) return; const D = salonCr;
    sondeCr = setTimeout(async () => { if (ecranCourant === "crayon" && !document.hidden) await rafraichirSalonCr(); if (salonCr === D) planifierSondeCr(); }, rythmeSonde(mancheCrEnCours()));
  }
  document.addEventListener("visibilitychange", () => { if (!salonCr || ecranCourant !== "crayon") return; if (!document.hidden) rafraichirSalonCr(); else if (salonCr.main && salonCr.main.garder) salonCr.main.garder(); });
  async function rafraichirSalonCr() {
    const D = salonCr; if (!D || D.charge) return; D.charge = true; const n = D.actions | 0; let g;
    try { g = await API.rpc("cr_etat", { p_code: D.code, p_joueur: joueurDefi() }); }
    catch (e) {
      if (salonCr === D && !etatSalonCr) { $("ecran-crayon").innerHTML = `<div class="panel"><h2>Connexion impossible</h2><p>Vérifie ta connexion, puis réessaie.</p><div class="actions-fin"><button class="btn primary btn-large" id="cr-reessayer">Réessayer</button></div></div>`; $("cr-reessayer").addEventListener("click", () => ouvrirSalonCr(D.code, D.vientDeCreer, D.conv)); }
      return;
    } finally { D.charge = false; }
    // Partie avant un geste dont la réponse est déjà là : cet état est périmé.
    if (salonCr === D && ecranCourant === "crayon" && n === (D.actions | 0)) recevoirSalonCr(g);
  }
  function recevoirSalonCr(g) {
    const el = $("ecran-crayon"), D = salonCr; if (!D) return;
    if (!g || !g.existe) {
      CRX.oublierSalon(profilDefi(), D.code); arreterCr(); barreBac(false);
      el.innerHTML = `<div class="panel"><h2>Salon introuvable</h2><p>Ce lien ou ce code ne correspond à aucun salon. Vérifie qu'il a été copié en entier.</p><div class="actions-fin"><button class="btn primary btn-large" id="cr-retour">Retour à Coup de crayon</button></div></div>`;
      $("cr-retour").addEventListener("click", () => ouvrirCrayon()); return;
    }
    etatSalonCr = g; D.nouvelle = performance.now(); D.coupe = false; if (g.membre) { CRX.memoriserSalon(profilDefi(), { code: g.code, titre: g.nom }); publierAvatarSiBesoin(g); }
    const m = g.manche, enJeu = mancheCrEnCours();
    D.limite = m && m.reste_ms != null ? performance.now() + m.reste_ms : null; D.duree = m && m.pas !== D.pas && m.reste_ms ? m.reste_ms : D.duree;
    const etape = m ? [g.partie.numero, m.dessin, m.phase, m.pas].join("|") : "", neuf = etape !== D.etape, premier = D.etape === undefined;
    if (neuf) { D.etape = etape; D.pas = m && m.pas; if (!premier && !enJeu) fermerConfirmation(); if (enJeu && $("dlg-podium").open) $("dlg-podium").close(); }
    // L'XP est comptée avant de dessiner la fin : elle est dans le podium, qui s'ouvre aussitôt.
    if (neuf && !premier && m && m.phase === "fin" && m.complete) { const l = classesCr(g), x = l.find(y => y.moi); if (x) garderXp(D, g.partie.numero, xpDirect("crayon", g.code + "-" + g.partie.numero, x.points > 0 && x.points === l[0].points, true)); }
    if (!enJeu) { const a = document.activeElement, saisie = a && a.tagName === "INPUT" && !a.readOnly && el.contains(a); if (!saisie || g.membre) rendreSalonCr(g); }
    else rendreMancheCr(g);
    if (neuf && m) annoncerCr(g, premier);
    veillerCr(enJeu);
    if (typeof majRetour === "function") majRetour();
  }
  // Un geste : son bouton se bloque, le serveur répond avec le nouvel état, qui fait foi. Rend la réponse, ou null sans réseau.
  async function gesteCr(nom, params, b) {
    const D = salonCr; if (!D || D.envoi) return null; D.envoi = true; if (b) b.disabled = true; debloquerSonCh(); let r = null;
    try { r = await API.rpc(nom, Object.assign({ p_code: D.code, p_joueur: joueurDefi() }, params)); } catch (e) {}
    D.envoi = false; D.actions = (D.actions | 0) + 1; if (b && b.isConnected) b.disabled = false; if (salonCr !== D) return null;
    if (!r) { toastNav("Connexion impossible : rien n'est parti."); return null; }
    if (r.salon) recevoirSalonCr(r.salon);
    return r;
  }
  const pasCr = () => ({ p_pas: mancheCr() ? mancheCr().pas : 0 });
  const refusCr = (r) => { if (r && !r.ok && !["retard", "pas_ton_tour", "vide", "trouve"].includes(r.raison)) toastNav(RAISONS_CR[r.raison] || "Action impossible."); };
  function abandonnerCr() { gesteCr("cr_abandonner", {}).then(r => { if (r && r.ok) { journalCr("abandon", {}); if (mancheCrEnCours()) quitterSalonCr(); } }); }   // mon départ a pu finir la partie : je reste voir le résultat

  // Le chrono, calé sur le temps restant donné par le serveur. À zéro, on redemande l'état sans attendre : c'est cette
  // demande qui fait avancer la partie.
  // Plus de nouvelles du serveur depuis 8 secondes, en pleine partie : on le dit, sinon on dessinerait dans le vide sans le
  // savoir. Au sortir d'une veille, le compte repart : les 8 secondes sont celles d'un écran allumé.
  function veillerLienCr(D) {
    const t = performance.now(); if (t - (D.tic || t) > 2000) D.nouvelle = t; D.tic = t;
    if (D.coupe || !mancheCrEnCours() || t - D.nouvelle < 8000 || !$("cr-info")) return;
    D.coupe = true; majZoneCr("cr-info", "Connexion perdue : ça reprend dès son retour."); $("cr-info").className = "cr-info chaud";
  }
  function tictacCr() {
    const D = salonCr; const m = mancheCr(); if (!D || ecranCourant !== "crayon") return;
    veillerLienCr(D);
    const t = $("cr-reste"); if (D.limite == null || !t) return;
    const ms = Math.max(0, D.limite - performance.now()), s = Math.ceil(ms / 1000);
    if (s !== secCr || t.textContent !== String(s)) { secCr = s; t.textContent = s; }
    const j = $("cr-jauge"), tete = $("cr-tete"); if (j) j.style.width = Math.min(100, ms / (D.duree || 1) * 100) + "%";
    if (tete) tete.classList.toggle("urgent", ms < 10000 && m && (m.phase === "dessin" || attenduCr()));
    if (!ms && Date.now() - forceCr > 900) { forceCr = Date.now(); rafraichirSalonCr(); }
  }
  // Ce qui vient de changer : un son, une vibration, et le regard sur la bonne zone.
  function annoncerCr(g, premier) {
    const m = g.manche, moi = g.membres.find(x => x.moi) || {}, D = salonCr, champ = $("cr-reponse"), ecrit = champ && document.activeElement === champ;
    if (premier) return;
    if (!ecrit) window.scrollTo(0, 0);
    if (m.phase === "choix" && attenduCr()) effetCh("tour", [40, 60, 40]);
    else if (m.phase === "dessin") effetCh("sortie", 30);
    else if (m.phase === "revele") {
      effetCh("prise", 40); if (moi.joue && D.jouee !== g.partie.numero) { D.jouee = g.partie.numero; journalCr("partie_jouee", { joueurs: g.membres.filter(x => x.joue).length, tours: m.nb_tours }); }
    } else if (m.phase === "fin" && m.complete) {
      const max = Math.max(...g.membres.filter(x => x.joue).map(x => x.points)), gagne = moi.joue && max > 0 && moi.points === max;
      if (moi.joue) journalCr("partie_finie", { joueurs: g.membres.filter(x => x.joue).length, tours: m.nb_tours, points: moi.points, gagne: !!gagne });
      effetCh(gagne ? "victoire" : "defaite", gagne ? [60, 40, 60] : 0); if (gagne) confettis();
    }
    if (ecrit) return; if (m.phase === "dessin" && champ && matchMedia("(hover: hover)").matches) champ.focus({ preventScroll: true }); else if ($("cr-titre")) $("cr-titre").focus({ preventScroll: true });
  }

  // ---------- Le salon : avant la partie, puis à la fin ----------
  // Le classement de la partie.
  const classesCr = (g) => g.membres.filter(x => x.joue).sort((a, b) => b.points - a.points || a.siege - b.siege);
  const rangCr = (l, x) => l.findIndex(y => y.points === x.points);
  function htmlClassementCr(g) {
    const l = classesCr(g); if (!l.length) return "";
    return `<div class="panel" id="cr-classement"><h2>Classement</h2><table class="classement">${l.map(x => `<tr class="${x.moi ? "moi" : ""}"><td class="rang">${medailleCr(rangCr(l, x))}</td><td>${htmlNomJoueur(g, x)}</td><td class="num">${ptsCr(x.points)}</td></tr>`).join("")}</table></div>`;
  }
  function htmlPodiumCr(g) {
    const l = classesCr(g), max = l.length ? l[0].points : 0, un = l.filter(x => x.points === max), nom = (x) => `${esc(x.pseudo)}${x.moi ? " (toi)" : ""}`;
    const phrase = !max ? "Personne n'a marqué de point." : un.length > 1 ? `Égalité : ${listeCr(un.map(x => x.moi ? "toi" : esc(x.pseudo)))}.` : `${un[0].moi ? "Tu gagnes" : esc(un[0].pseudo) + " gagne"} la partie !`;
    return `<h2 id="podium-titre">Partie terminée</h2><p class="podium-phrase" id="podium-phrase">🏆 ${phrase}</p>
      <ol class="podium" id="podium">${l.slice(0, 3).map((x, i) => { const r = rangCr(l, x) + 1; return `<li class="marche p${i + 1}${x.moi ? " moi" : ""}" data-pseudo="${esc(x.pseudo)}" data-rang="${r}"><span class="marche-av">${dessinCr(g, x, i ? 60 : 78)}</span><b class="marche-nom">${nom(x)}</b><span class="marche-pts">${ptsCr(x.points)}</span><span class="marche-bloc">${r}<sup>${r === 1 ? "er" : "e"}</sup></span></li>`; }).join("")}</ol><div class="podium-socle" aria-hidden="true"></div>
      ${l.length > 3 ? `<ol class="podium-suite" id="podium-suite" start="4">${l.slice(3).map(x => `<li class="${x.moi ? "moi" : ""}"><span class="rang">${rangCr(l, x) + 1}</span><span class="av">${dessinCr(g, x, 36)}</span><span class="nom">${nom(x)}</span><span class="pts">${ptsCr(x.points)}</span></li>`).join("")}</ol>` : ""}
      ${xpGardee(salonCr, g.partie.numero)}<div class="actions-fin">${g.ouvert ? zoneRv("crayon") : ""}<button class="btn btn-large" id="podium-fermer">Fermer</button></div>`;
  }
  function ouvrirPodiumCr(g) {
    const d = $("dlg-podium"); $("podium-corps").innerHTML = htmlPodiumCr(g); $("podium-fermer").addEventListener("click", () => d.close()); majRv("crayon"); if (!d.open) { d.showModal(); d.scrollTop = 0; }
  }
  const choixCr = (id, l, courant, titre) => `<div class="bac-themes" id="${id}" role="group" aria-label="${titre}">${l.map(([v, lib]) => `<button type="button" data-v="${v}" class="${v === courant ? "on" : ""}" aria-pressed="${v === courant}">${lib}</button>`).join("")}</div>`;
  // Une manche : chacun dessine une fois. L'hôte en choisit le nombre avant la partie, juste au-dessus de « Je suis prêt ».
  function htmlManchesCr(g) {
    const r = g.reglages, n = Math.max(CRX.MIN, g.membres.length), min = Math.round(n * r.tours * 95 / 60), h = Math.floor(min / 60), duree = `${pluriel(r.tours, "manche")} à ${n} joueurs : ${pluriel(n * r.tours, "dessin")}, ${h ? `${h} h ${min % 60 ? String(min % 60).padStart(2, "0") : ""}`.trim() : `${min} minutes`} au plus.`;
    return `<div id="cr-manches">${g.hote ? `<p style="margin:0;font-weight:800">Combien de manches ?</p>${choixCr("cr-tours", CRX.TOURS.map(x => [x, x]), r.tours, "Nombre de manches")}` : ""}<p class="small" style="margin:2px 0 12px">Une manche : chacun dessine une fois. ${duree}</p></div>`;
  }
  function htmlReglagesCr(g, fin) {
    const r = g.reglages;
    if (!g.hote) return `<div class="panel" id="cr-reglages"><h2>Réglages</h2>${fin ? htmlManchesCr(g) : ""}<p style="margin:0">Mots : ${CRX.NIVEAUX[r.niveau].nom.toLowerCase()}</p><p class="small" style="margin:6px 0 0">Seul l'hôte change les réglages.</p></div>`;
    return `<div class="panel" id="cr-reglages"><h2>${fin ? "Prochaine partie" : "Réglages"}</h2>${fin ? htmlManchesCr(g) : ""}
      <p class="small" style="margin:0">Mots à dessiner</p>${choixCr("cr-niveau", CRX.NIVEAUX.map(x => [x.id, x.nom]), r.niveau, "Mots à dessiner")}</div>`;
  }
  function rendreSalonCr(g) {
    const el = $("ecran-crayon"), m = g.manche, D = salonCr, on = (id, f) => { const b = $(id); if (b) b.addEventListener("click", f); }, nb = g.membres.length, hote = g.membres.find(x => x.hote) || g.membres[0], moi = g.membres.find(x => x.moi) || {};
    const phase = !g.membre ? "dehors" : !m || m.phase === "attente" ? "attente" : m.phase;
    const sig = JSON.stringify([phase, D.etape, g.membres.map(x => [x.pseudo, x.en_ligne, x.pret, x.points, x.hote, x.avatar]), g.reglages, g.ouvert, g.hote]);
    if (sig !== vueCr) {
      vueCr = sig; barreBac(false); poserMainCr(D, null);
      const badge = `${mentionVisiteur()}<span class="mode-badge crayon">Coup de crayon${g.hote ? " · tu es l'hôte" : ""}</span>`;
      const retour = `<div class="actions" style="margin-top:16px"><button class="lien-discret" id="cr-retour">${D.conv ? "Retour à la conversation" : "Retour à Coup de crayon"}</button></div>`;
      if (!g.membre) return rendreInviteCr(g, hote, badge, retour);
      const signaler = nb > 1 ? `<div class="actions" style="margin-top:6px"><button type="button" class="lien-discret" id="cr-signaler">Signaler ou bloquer un joueur</button></div>` : "";
      const cases = String(g.code).split("").map(c => `<span class="${/[0-9]/.test(c) ? "chiffre" : ""}">${esc(c)}</span>`).join(""), place = g.ouvert && nb < g.max_membres;
      const codeSalon = `<div class="bac-codebox${phase === "attente" && place ? "" : " petit"}" id="cr-codebox"><p class="etiq">Code${phase === "attente" && place ? " du salon" : ""}</p><p class="bac-code" id="cr-code" aria-label="Code du salon : ${esc(String(g.code).split("").join(" "))}">${cases}</p>${phase === "attente" && place ? `<p class="aide">Donne ce code à tes amis : ils le tapent dans l'onglet Amis, « Rejoindre une partie ».${/[0-9]/.test(g.code) ? " Cases bleues : des chiffres." : ""}</p><button class="btn" id="cr-copier-code">Copier le code</button>` : ""}</div>`;
      const invite = place ? `<details ${phase === "attente" && nb < CRX.MIN && !D.conv ? "open" : ""} style="margin-top:10px"><summary class="small pli">Inviter des amis (encore ${pluriel(g.max_membres - nb, "place")})</summary>
          <div class="linkbox" style="margin-top:4px"><input readonly value="${lienCr(g.code)}" aria-label="Lien du salon"><button class="btn" data-copie>Copier</button></div>
          <div class="actions" style="margin-top:8px"><button class="btn btn-large" id="cr-partager">Partager l'invitation</button></div><p class="small lien-partage hidden" id="cr-copie-ok">Invitation copiée : colle-la dans une conversation.</p></details>` : "";
      const joueurs = `<div class="panel"><h2>Joueurs <span id="cr-compteur">(${nb}/${g.max_membres})</span></h2>${htmlJoueurs(g.membres, phase === "attente")}${invite}</div>`;
      const ferme = g.ouvert ? "" : `<div class="panel"><p style="margin:0">Ce salon est fermé.</p></div>`;
      let corps;
      if (phase === "attente") {
        const attendus = g.membres.filter(x => !x.moi && x.en_ligne && !x.pret).map(x => `<strong>${esc(x.pseudo)}</strong>`), enLigne = g.membres.filter(x => x.en_ligne || x.moi).length;
        const lancer = !g.ouvert ? "" : `<div class="panel" id="cr-lancement"><h2>La partie</h2>${htmlManchesCr(g)}${enLigne < CRX.MIN ? `<button class="btn primary btn-large" disabled>Je suis prêt</button><p class="small" id="cr-attente" style="margin:8px 0 0">Il faut au moins ${CRX.MIN} joueurs dans le salon : invite un ami.</p>`
          : moi.pret ? `<p style="margin:0" id="cr-attente" role="status"><span class="spin" aria-hidden="true" style="border-top-color:var(--c1e)"></span> <strong>Tu es prêt.</strong> ${attendus.length ? `En attente de ${listeCr(attendus)}.` : "La partie démarre…"}</p><div class="actions" style="margin-top:10px"><button class="btn" id="cr-pas-pret">Annuler</button></div>`
          : `<button class="btn primary btn-large" id="cr-pret">Je suis prêt</button><p class="small" id="cr-attente" style="margin:8px 0 0">La partie démarre quand tous les joueurs connectés sont prêts.</p>`}</div>`;
        const zone = zoneAmisSalon("cr-amis", "crayon", g);
        corps = `<h2 class="titre-ecran" style="margin-top:4px">${esc(g.nom)}</h2>${codeSalon}${htmlAPrevenir(g.code)}${ferme}${joueurs}${nb < CRX.MIN ? zone : ""}${lancer}${htmlReglagesCr(g)}${nb < CRX.MIN ? "" : zone}<div style="margin-top:16px">${boutonRegles("crayon")}</div>`;
      } else {
        const complete = m.complete;
        corps = `<h2 class="titre-ecran" style="margin-top:4px">Partie terminée</h2>
          <div class="panel" id="cr-fin"><p style="margin:0;font-weight:800">${complete ? "" : "La partie s'est arrêtée : il n'y avait plus assez de joueurs. "}${classesCr(g).length ? htmlPodiumCr(g).match(/🏆 [^<]*/)[0] : ""}</p>
            <p class="small" style="margin:6px 0 0">Victoires dans ce salon : ${g.membres.map(x => `${x.moi ? "toi" : esc(x.pseudo)} ${x.victoires | 0}`).join(" · ")}</p>
            ${xpGardee(D, g.partie.numero)}<div class="actions-fin">${g.ouvert ? zoneRv("crayon", moi.joue ? "Rejouer" : "Nouvelle partie") : ""}${classesCr(g).length ? `<button class="btn btn-large" id="cr-voir-podium">Voir le podium</button>` : ""}${boutonAutresJeux()}</div></div>${ferme}
          ${htmlClassementCr(g)}${joueurs}${g.ouvert ? htmlReglagesCr(g, true) : ""}`;
      }
      el.innerHTML = badge + corps + signaler + retour;
      on("cr-retour", quitterSalonCr); on("cr-signaler", choisirJoueurCr); on("cr-voir-podium", () => ouvrirPodiumCr(etatSalonCr));
      on("cr-pret", () => gesteCr("cr_pret", { p_pret: true }, $("cr-pret")).then(refusCr)); on("cr-pas-pret", () => gesteCr("cr_pret", { p_pret: false }, $("cr-pas-pret")).then(refusCr));
      on("cr-copier-code", async () => { let ok = false; try { await navigator.clipboard.writeText(g.code); ok = true; } catch (e) {} toastNav(ok ? `Code ${g.code} copié.` : `Le code est ${g.code}.`); });
      const partager = () => inviterParMessage("crayon", moi.pseudo || hote.pseudo, g.code, lienCr(g.code), "cr-copie-ok");
      on("cr-partager", partager); brancherAPrevenir(partager); if ($("cr-amis")) monterZoneAmis("cr-amis"); brancherCopie(el); brancherNav(el); brancherReglagesCr(el);
    }
    if (phase === "fin") {
      majRv("crayon");
      const cle = g.code + "|" + g.partie.numero;   // le podium s'ouvre tout seul une fois, quand la partie finit sous mes yeux
      if (podiumCr === null) podiumCr = D.vue ? "" : cle; if (podiumCr !== cle && m.complete && classesCr(g).length && !document.querySelector("dialog[open]")) { podiumCr = cle; ouvrirPodiumCr(g); }
    } else D.vue = true;
  }
  function brancherReglagesCr(el) {
    const regler = async (r, cible) => { const x = await gesteCr("cr_reglages", { p_reglages: r }); refusCr(x); const f = cible && el.querySelector(cible); if (f) f.focus({ preventScroll: true }); };
    [["cr-tours", "tours"], ["cr-niveau", "niveau"]].forEach(([id, cle]) => el.querySelectorAll(`#${id} button`).forEach(b => b.addEventListener("click", () => regler({ [cle]: Number(b.dataset.v) }, `#${id} [data-v="${b.dataset.v}"]`))));
  }
  // Arrivé par un lien : voir qui joue, choisir son pseudo, entrer.
  function rendreInviteCr(g, hote, badge, retour) {
    const el = $("ecran-crayon"), raison = !g.ouvert ? "ferme" : g.membres.length >= g.max_membres ? "complet" : null;
    el.innerHTML = `${badge}<h2 class="titre-ecran" style="margin-top:4px">${esc(hote.pseudo)} t'invite à jouer</h2><p class="sous-ecran">L'un dessine un mot, les autres le devinent en direct.</p>
      <div class="panel"><h2>Joueurs (${g.membres.length}/${g.max_membres})</h2>${htmlJoueurs(g.membres)}</div>
      ${raison ? `<div class="panel"><p style="margin:0">${RAISONS_CR[raison]}</p></div>` : `<div class="panel"><h2>Rejoindre le salon</h2><form id="cr-form-rejoindre">${champPseudoCr()}<div class="actions" style="margin-top:10px"><button class="btn primary btn-large" type="submit">Jouer</button></div><p class="cr-err" id="cr-err" role="alert"></p></form></div>`}<div style="margin-top:16px">${boutonRegles("crayon")}</div>${retour}`;
    $("cr-retour").addEventListener("click", quitterSalonCr);
    const f = $("cr-form-rejoindre"); if (f) f.addEventListener("submit", async (ev) => {
      ev.preventDefault(); const pseudo = pseudoPropre($("cr-champ-pseudo").value); if (!pseudo) return; store.set("quotidien_pseudo", pseudo); const b = f.querySelector("button"); b.disabled = true;
      try { const r = await API.rpc("cr_rejoindre", { p_code: g.code, p_joueur: joueurDefi(), p_pseudo: pseudo }); if (!r || !r.ok) { $("cr-err").textContent = RAISONS_CR[r && r.raison] || "Impossible de rejoindre."; b.disabled = false; return; }
        journalCr("salon_rejoint", {}); assurerProfilAmis(pseudo); vueCr = null; if (document.activeElement) document.activeElement.blur(); rafraichirSalonCr();
      } catch (e) { $("cr-err").textContent = "Connexion impossible."; b.disabled = false; }
    });
  }

  // ---------- Une partie ----------
  // Le cadre est construit une fois par partie : la feuille et le champ de réponse restent en place d'un dessin à l'autre
  // (le clavier ne se ferme pas), seules les zones changent.
  function majZoneCr(id, html) { const z = $(id); if (!z || z.dataset.sig === html) return false; z.dataset.sig = html; z.innerHTML = html; return true; }
  function rendreMancheCr(g) {
    const el = $("ecran-crayon"), m = g.manche, D = salonCr, moi = g.membres.find(x => x.moi), d = parSiegeCr(g, m.dessinateur) || {}, jeDessine = moi.siege === m.dessinateur, cadre = "partie|" + g.partie.numero;
    if (vueCr !== cadre) {
      vueCr = cadre; D.vue = true; barreBac(true); poserMainCr(D, null);
      el.innerHTML = `<div class="ch-entete"><span class="mode-badge crayon" id="cr-badge"></span><span class="ch-entete-actions"><button type="button" class="btn-rouge" id="cr-quitter">Quitter</button></span></div>
        <div class="bac-tete cr-tete" id="cr-tete"><div class="cr-phase"><h2 id="cr-titre" tabindex="-1"></h2><div id="cr-mot"></div></div><div class="bac-chrono" id="cr-chrono"><span class="t"><span id="cr-reste"></span><small> s</small></span><div class="bac-barre"><i id="cr-jauge"></i></div></div></div>
        <div class="cr-feuille" id="cr-feuille"><canvas id="cr-toile" width="800" height="600" role="img"></canvas><div id="cr-voile"></div></div>
        <div id="cr-outils"></div>
        <form class="cr-form hidden" id="cr-form-reponse"><input class="champ" id="cr-reponse" maxlength="${CRX.MAX_ESSAI}" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="send" placeholder="Ta réponse…" aria-label="Ta réponse"><button class="btn primary" type="submit">Envoyer</button></form>
        <p class="cr-info" id="cr-info" role="status"></p>
        <div class="cr-fil" id="cr-fil" role="log" aria-live="polite" aria-label="Les réponses"></div><div id="cr-joueurs"></div>
        <div class="actions" style="margin-top:12px"><button type="button" class="lien-discret" id="cr-signaler">Signaler ou bloquer un joueur</button></div>`;
      $("cr-quitter").addEventListener("click", () => demanderQuitter()); $("cr-signaler").addEventListener("click", choisirJoueurCr);
      D.feuille = CRX.feuille($("cr-toile")); D.dessin = null; D.fil = null; D.chaud = null; cadrerCr(); brancherToileCr(D); brancherReponseCr(D);
    }
    $("cr-badge").textContent = m.nb_tours > 1 ? `Coup de crayon · manche ${m.tour} sur ${m.nb_tours}` : "Coup de crayon";
    $("cr-titre").textContent = m.phase === "revele" ? "Le mot était" : jeDessine ? (m.phase === "choix" ? "À toi de dessiner" : "Dessine") : m.phase === "choix" ? `Au tour de ${d.pseudo || "?"}` : `${d.pseudo || "?"} dessine`;
    $("cr-toile").setAttribute("aria-label", m.phase === "choix" ? "Feuille blanche" : `Dessin de ${jeDessine ? "toi" : d.pseudo || "?"}`);
    // Le mot pour ceux qui le connaissent, des cases pour les autres.
    const lettres = m.cases ? [...m.cases].filter(c => !" -'’".includes(c)).length : 0;
    majZoneCr("cr-mot", m.mot ? `<b class="cr-mot" id="cr-mot-texte">${esc(m.mot)}</b>` : m.cases ? `<span class="cr-cases" id="cr-cases" role="img" aria-label="${lettres} lettres : ${esc([...m.cases].map(c => c === "_" ? "?" : c === " " ? "espace" : c).join(" "))}">${m.cases.split(" ").map(w => `<span class="mot">${[...w].map(c => c === "_" ? "<i></i>" : "-'’".includes(c) ? `<em>${esc(c)}</em>` : `<i class="vue">${esc(c)}</i>`).join("")}</span>`).join("")}<small>${lettres}</small></span>` : "");
    suivreDessinCr(g, m, jeDessine); rendreVoileCr(m, d, jeDessine); rendreOutilsCr(m, jeDessine);
    const cherche = m.phase === "dessin" && m.je_joue && !jeDessine && moi.trouve == null, garde = !jeDessine && m.je_joue && document.activeElement === $("cr-reponse");
    $("cr-form-reponse").classList.toggle("hidden", !cherche && !garde); $("cr-form-reponse").classList.toggle("pause", !cherche);
    if (m.pas !== D.pasInfo) { D.pasInfo = m.pas; D.chaud = null; if (m.phase === "choix") $("cr-reponse").value = ""; }
    rendreInfoCr(g, m, moi, d, jeDessine); rendreFilCr(m); rendreJoueursCr(g, m); tictacCr();
  }
  function rendreInfoCr(g, m, moi, d, jeDessine) {
    const cherchent = g.membres.filter(x => x.joue && x.siege !== m.dessinateur), ont = cherchent.filter(x => x.trouve != null).length; let t = "", genre = "";
    if (m.phase === "revele") { const n = ont; t = jeDessine ? (n ? `${n === cherchent.length ? "Tout le monde a" : pluriel(n, "joueur") + (n > 1 ? " ont" : " a")} trouvé : + ${ptsCr(moi.gain)} pour toi.` : "Personne n'a trouvé ton dessin.") : moi.trouve != null ? `Bien vu : + ${ptsCr(moi.gain)} pour toi.` : n ? "" : "Personne n'a trouvé."; genre = moi.gain > 0 ? "bien" : ""; }
    else if (!m.je_joue) t = "Tu as quitté cette partie : tu regardes la suite.";
    else if (m.phase === "choix") t = jeDessine ? "Sans choix de ta part, le premier mot sera pris." : "";
    else if (jeDessine) t = ont ? `${ont} sur ${cherchent.length} ${ont > 1 ? "ont" : "a"} trouvé.` : "Ni lettre, ni chiffre, ni mot écrit.";
    else if (moi.trouve != null) { t = `Trouvé ! + ${ptsCr(moi.gain)}. On attend les autres.`; genre = "bien"; }
    else if (salonCr.chaud) { t = `🔥 Tu chauffes ! « ${esc(salonCr.chaud)} » est tout près.`; genre = "chaud"; }
    if (majZoneCr("cr-info", t) || true) $("cr-info").className = "cr-info " + genre;
  }
  // Pendant le choix : les trois mots pour le dessinateur, un mot d'attente pour les autres, posés sur la feuille.
  function rendreVoileCr(m, d, jeDessine) {
    const h = m.phase !== "choix" ? "" : jeDessine && m.choix ? `<div class="cr-voile"><p>Choisis ton mot</p>${m.choix.map((x, k) => `<button type="button" class="btn" data-choix="${k}"><b>${esc(x.mot)}</b><small>${CRX.NIVEAUX[x.niveau].nom}</small></button>`).join("")}</div>`
      : `<div class="cr-voile attente"><p><span class="spin" aria-hidden="true" style="border-top-color:var(--c1e)"></span> <strong>${esc(d.pseudo || "?")}</strong> choisit son mot…</p></div>`;
    if (majZoneCr("cr-voile", h)) $("cr-voile").querySelectorAll("[data-choix]").forEach(b => b.addEventListener("click", () => gesteCr("cr_choisir", Object.assign(pasCr(), { p_choix: Number(b.dataset.choix) }), b).then(refusCr)));
  }

  // ---------- Le dessin ----------
  // « main » : celui qui tient le dessin en cours, dessinateur ou spectateur (crayon.js). Un seul à la fois.
  function poserMainCr(D, x) { if (D.main) D.main.arreter(); D.main = x; }
  const demanderDessinCr = (D, n) => async (de) => { const r = await API.rpc("cr_dessin", { p_code: D.code, p_joueur: joueurDefi(), p_dessin: n, p_de: de }); return r && r.ok ? r : null; };
  function suivreDessinCr(g, m, jeDessine) {
    const D = salonCr, n = m.dessin, demander = demanderDessinCr(D, n);
    if (m.phase === "choix") { if (D.dessin !== null) { poserMainCr(D, null); D.dessin = null; D.feuille.vider(); } return; }
    if (D.dessin !== n) {
      D.dessin = n; poserMainCr(D, null); D.feuille.vider(); D.outil = { c: 0, e: 0 };
      if (jeDessine && m.phase === "dessin") {
        const main = CRX.dessinateur(D.feuille, { diffuser: (o) => DIRECT.envoyerTrait(Object.assign({ d: n }, o)), copieMs: () => DIRECT.connecte() ? CRX.COPIE_MS : 1000,
          copier: async (de, ops) => { const r = await API.rpc("cr_tracer", { p_code: D.code, p_joueur: joueurDefi(), p_dessin: n, p_de: de, p_ops: ops }); return r && r.ok ? r.n : null; } });
        poserMainCr(D, main); D.pret = !m.traits;
        // Page rechargée en plein dessin : on repart de la copie, avant de rendre la main.
        if (m.traits) (async () => { for (let k = 0; k < 8 && D.main === main; k++) { const r = await demander(0).catch(() => null); if (r && D.main === main) { main.reprendre(r.ops); D.pret = true; majAnnulerCr(); return; } await new Promise(x => setTimeout(x, 700)); } if (D.main === main) D.pret = true; })();
      } else { const main = CRX.spectateur(D.feuille, { demander }); poserMainCr(D, main); D.tampon.filter(x => x.d === n).forEach(main.recevoir); }
      D.tampon = [];
    }
    if (!D.main) return;
    if (D.main.serveur) D.main.serveur(m.traits, m.phase === "revele" && m.reste_ms < 4500);   // la dernière copie du dessinateur arrive juste après la fin
    else if (m.phase === "revele" && !D.rendu) { D.rendu = true; D.main.arreter(); } if (m.phase === "dessin") D.rendu = false;
  }
  function recevoirTraitCr(x) {
    const D = salonCr; if (!D || !x || !Number.isInteger(x.d)) return;
    if (x.d === D.dessin) { if (D.main && D.main.recevoir) D.main.recevoir(x); } else if (D.tampon.length < 60) D.tampon.push(x);   // le trait a devancé l'état : gardé pour l'ouverture du dessin
  }
  function cadrerCr() { const c = $("cr-toile"); if (c && salonCr && salonCr.feuille && c.clientWidth) salonCr.feuille.cadrer(c.clientWidth * Math.min(3, devicePixelRatio || 1)); }
  // Clavier ouvert : la feuille rapetisse pour rester visible au-dessus du champ.
  function mesurerCr() { const e = $("ecran-crayon"), v = window.visualViewport; if (!salonCr || !$("cr-toile")) return; e.style.setProperty("--vvh", Math.round(v ? v.height : innerHeight) + "px"); cadrerCr(); }
  window.addEventListener("resize", mesurerCr); if (window.visualViewport) window.visualViewport.addEventListener("resize", mesurerCr);
  function brancherToileCr(D) {
    const c = $("cr-toile"); let doigt = null, cadre = null;
    const actif = () => salonCr === D && D.main && D.main.debut && D.pret && mancheCr() && mancheCr().phase === "dessin";
    const point = (e) => [Math.max(0, Math.min(CRX.LARGEUR, Math.round((e.clientX - cadre.left) / cadre.width * CRX.LARGEUR))), Math.max(0, Math.min(CRX.HAUTEUR, Math.round((e.clientY - cadre.top) / cadre.height * CRX.HAUTEUR)))];
    c.addEventListener("pointerdown", (e) => { if (!actif() || doigt !== null || (e.pointerType === "mouse" && e.button !== 0)) return; e.preventDefault(); cadre = c.getBoundingClientRect(); const [x, y] = point(e);
      if (!D.main.debut(x, y, D.outil.c, D.outil.e)) { toastNav("La feuille est pleine : efface tout pour continuer."); return; } doigt = e.pointerId; try { c.setPointerCapture(doigt); } catch (x) {} majAnnulerCr(); });
    c.addEventListener("pointermove", (e) => { if (e.pointerId !== doigt || !actif()) return; e.preventDefault(); const l = e.getCoalescedEvents ? e.getCoalescedEvents() : []; (l.length ? l : [e]).forEach(p => { const [x, y] = point(p); D.main.suite(x, y); }); });
    const lever = (e) => { if (e.pointerId !== doigt) return; doigt = null; if (D.main && D.main.fin) D.main.fin(); };
    ["pointerup", "pointercancel", "lostpointercapture"].forEach(t => c.addEventListener(t, lever)); c.addEventListener("contextmenu", (e) => e.preventDefault());
  }
  function rendreOutilsCr(m, jeDessine) {
    const D = salonCr;
    if (!majZoneCr("cr-outils", jeDessine && m.phase === "dessin" && m.je_joue ? `<div class="cr-outils"><div class="cr-couleurs" role="group" aria-label="Couleur">${CRX.COULEURS.map((x, k) => `<button type="button" data-c="${k}" aria-label="${x.nom}"><i style="background:${x.c}"></i></button>`).join("")}</div>
        <div class="cr-rang"><div class="cr-tailles" role="group" aria-label="Épaisseur">${CRX.EPAISSEURS.map((x, k) => `<button type="button" data-e="${k}" aria-label="Trait ${x.nom.toLowerCase()}"><i style="width:${[7, 13, 22][k]}px;height:${[7, 13, 22][k]}px"></i></button>`).join("")}</div>
          <button type="button" class="cr-outil" data-c="${CRX.GOMME}">Gomme</button><button type="button" class="cr-outil" id="cr-annuler">Annuler</button><button type="button" class="cr-outil" id="cr-effacer">Tout effacer</button></div></div>` : "")) return;
    const z = $("cr-outils"); if (!z.firstChild) return;
    const montrer = () => { z.querySelectorAll("[data-c]").forEach(b => b.setAttribute("aria-pressed", Number(b.dataset.c) === D.outil.c)); z.querySelectorAll("[data-e]").forEach(b => b.setAttribute("aria-pressed", Number(b.dataset.e) === D.outil.e)); majAnnulerCr(); };
    z.querySelectorAll("[data-c]").forEach(b => b.addEventListener("click", () => { const c = Number(b.dataset.c); D.outil = { c, e: c === CRX.GOMME && D.outil.c !== c ? Math.max(1, D.outil.e) : D.outil.e }; montrer(); }));
    z.querySelectorAll("[data-e]").forEach(b => b.addEventListener("click", () => { D.outil.e = Number(b.dataset.e); montrer(); }));
    $("cr-annuler").addEventListener("click", () => { if (D.main && D.main.annuler && D.pret) D.main.annuler(); majAnnulerCr(); }); $("cr-effacer").addEventListener("click", () => { if (D.main && D.main.vider && D.pret) D.main.vider(); majAnnulerCr(); });
    montrer();
  }
  function majAnnulerCr() { const D = salonCr, a = $("cr-annuler"), v = $("cr-effacer"); if (!D || !a) return; a.disabled = !D.feuille.annulable(); v.disabled = D.feuille.vide(); }

  // ---------- Les réponses ----------
  function brancherReponseCr(D) {
    const f = $("cr-form-reponse"), c = $("cr-reponse"), b = f.querySelector("button"), el = $("ecran-crayon");
    b.addEventListener("pointerdown", (e) => e.preventDefault());   // toucher « Envoyer » ne ferme pas le clavier
    c.addEventListener("focus", () => { el.classList.add("cr-saisie"); mesurerCr(); setTimeout(() => { if (document.activeElement === c && window.visualViewport && visualViewport.height < 560) $("cr-tete").scrollIntoView({ block: "start" }); }, 350); });
    c.addEventListener("blur", () => { el.classList.remove("cr-saisie"); cadrerCr(); if (etatSalonCr && mancheCrEnCours() && salonCr === D && $("cr-form-reponse")) rendreMancheCr(etatSalonCr); });
    f.addEventListener("submit", async (ev) => {
      ev.preventDefault(); const t = c.value.replace(/\s+/g, " ").trim(), m = mancheCr(); if (!t || D.envoi || !m || m.phase !== "dessin") return;
      c.value = ""; const r = await gesteCr("cr_essayer", Object.assign(pasCr(), { p_texte: t })); if (salonCr !== D) return;
      if (!r) { if (!c.value) c.value = t; return; }
      if (r.ok) { if (r.verdict === "trouve") { effetCh("victoire", [40, 40, 80]); c.blur(); } else if (r.verdict === "proche") effetCh("alerte", 40); D.chaud = r.verdict === "proche" ? t : null; if (mancheCrEnCours()) rendreMancheCr(etatSalonCr); }
      else { if (r.raison === "trop" && !c.value) c.value = t; refusCr(r); }
    });
  }
  function rendreFilCr(m) {
    const D = salonCr, l = $("cr-fil"), sig = m.dessin + "|" + m.phase + "|" + m.essais.map(x => x.id).join(); if (!l || D.fil === sig) return;
    const colle = D.fil === null || l.scrollHeight - l.scrollTop - l.clientHeight < 30, avant = D.filN || 0, dernier = m.essais[m.essais.length - 1]; D.fil = sig; D.filN = dernier ? dernier.id : avant;
    if (dernier && dernier.id > avant && dernier.sorte === "trouve" && !dernier.moi) effetCh("reaction");
    l.innerHTML = m.essais.length ? m.essais.map(x => x.sorte === "trouve" ? `<p class="trouve"><b>${x.moi ? "Tu as" : esc(x.pseudo) + " a"} trouvé !</b></p>` : `<p class="${x.moi ? "moi" : ""}${x.sorte === "proche" ? " proche" : ""}"><b>${x.moi ? "Toi" : esc(x.pseudo)}</b> ${esc(x.texte)}${x.sorte === "proche" ? ` <span>${x.moi ? "tu chauffes" : "tout près"}</span>` : ""}</p>`).join("") : `<p class="rien">Les réponses s'affichent ici.</p>`;
    if (colle) l.scrollTop = l.scrollHeight;
  }
  function rendreJoueursCr(g, m) {
    const l = g.membres.filter(x => x.joue || x.en_ligne).sort((a, b) => (b.joue - a.joue) || b.points - a.points || a.siege - b.siege);
    const etat = (x) => !x.joue ? "regarde" : m.phase === "revele" ? (x.gain ? `+ ${x.gain}` : "") : x.siege === m.dessinateur ? "✏️ dessine" : x.trouve != null ? `✓ + ${x.gain}` : !x.en_ligne && !x.moi ? "absent" : "";
    majZoneCr("cr-joueurs", `<ul class="cr-joueurs" aria-label="Les joueurs">${l.map(x => `<li class="${x.siege === m.dessinateur ? "dessine" : x.trouve != null ? "trouve" : ""}${x.joue && (x.en_ligne || x.moi) ? "" : " absent"}" data-pseudo="${esc(x.pseudo)}"><span class="av">${dessinCr(g, x, 32)}</span><span class="qui"><b>${nomCr(x)}</b><small>${etat(x)}</small></span><span class="pts">${x.points | 0}</span></li>`).join("")}</ul>`);
  }
  // Signaler ou bloquer : les joueurs du salon.
  function choisirJoueurCr() {
    const g = etatSalonCr; if (!g || !g.membre) return;
    const l = g.membres.filter(m => !m.moi).map(m => ({ pseudo: m.pseudo, cible: { salon: g.code, pseudo: m.pseudo, jeu: "crayon" } }));
    if (l.length === 1) return ouvrirJoueur(l[0].cible, l[0].pseudo);
    vueJoueur(l.length ? "Quel joueur ?" : "Signaler ou bloquer", l.length ? "" : "<p>Il n'y a pas d'autre joueur dans ce salon.</p>", l.map(x => [esc(x.pseudo), () => ouvrirJoueur(x.cible, x.pseudo)]).concat([["Annuler", fermerJoueur]]));
  }
