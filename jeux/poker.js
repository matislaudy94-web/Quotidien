// Poker : le code du jeu, chargé quand on l'ouvre (voir « Jeux chargés à la demande » dans index.html).
// Une seule table à l'écran, pour jouer seul contre des robots (tout se passe ici, avec poker.js) ou entre amis (le serveur
// distribue et garde les cartes). Dans les deux cas, l'écran ne connaît que la « vue » de ma place, et rejoue un à un les
// évènements numérotés que rendent les règles : distribution, mises, cartes du milieu, abattage, gains.
//
// partiePk : { mode (« solo » ou « table »), noms (par siège), joueurs (table : ce que le serveur dit de chacun), A (ce que
// l'écran montre, une vue), cible (la vue à atteindre), file (évènements à montrer), anim, fini, gestes (dernier geste de
// chacun), gagnants, relance (montant choisi, null : volet fermé), limite (fin de mon temps), numero ; solo : E, force }.
  let ticPk = null, vuePk = null, podiumPk = null, forcePk = 0;
  const lienPk = (code) => location.origin + location.pathname + "?poker=" + code;
  const mentionVisiteurPk = () => visiteurPoker ? `<p class="visiteur-defi">Quotidien est un jeu de mots en cours de test. Ici, tu joues seulement au poker.</p>` : "";
  const jtPk = (n) => String(n | 0).replace(/\B(?=(\d{3})+$)/g, " "), rangPk = (i) => i === 1 ? "1er" : i + "e";
  const listePk = (l) => l.length > 1 ? l.slice(0, -1).join(", ") + " et " + l[l.length - 1] : l[0] || "";
  const reduitPk = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ROBOTS_PK = ["Lola", "Hugo", "Stella", "Marius", "Nina", "Oscar", "Rita", "Félix", "Gina", "Victor", "Zoé", "Basile"];

  // ---------- Les dessins : couleurs, cartes, jetons ----------
  const TRACES_PK = ["M12 1.5c5.6 5 9.6 8.2 9.6 12.6a4.9 4.9 0 0 1-8.3 3.5l1.7 5H9l1.7-5a4.9 4.9 0 0 1-8.3-3.5c0-4.4 4-7.6 9.6-12.6z", "M12 22C5.2 16 2 12.6 2 8.2a5.3 5.3 0 0 1 10-2.4 5.3 5.3 0 0 1 10 2.4c0 4.4-3.2 7.8-10 13.8z", "M12 1.2 20.6 12 12 22.8 3.4 12z", "M12 1.6a4.9 4.9 0 0 1 3.7 8.1 4.9 4.9 0 1 1-2.4 8.2l1.7 4.7H9l1.7-4.7a4.9 4.9 0 1 1-2.4-8.2A4.9 4.9 0 0 1 12 1.6z"];
  const symbPk = (k, cl) => `<svg class="${cl}" viewBox="0 0 24 24" aria-hidden="true"><path d="${TRACES_PK[k]}"/></svg>`;
  const LETTRES_PK = ["", "A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "V", "D", "R"], COURONNE_PK = `<svg class="c" viewBox="0 0 24 18" aria-hidden="true"><path d="M2 5l5 4.5L12 2l5 7.5L22 5l-2 11H4z"/></svg>`;
  function htmlCartePk(c, cl) {
    if (c == null) return `<span class="pk-carte dos ${cl || ""}"></span>`;
    const v = PKX.valeur(c), k = PKX.couleur(c);
    return `<span class="pk-carte ${k === 1 || k === 2 ? "r" : ""}${v === 10 ? " dix" : ""} ${cl || ""}" role="img" aria-label="${PKX.nomCarte(c)}"><b aria-hidden="true">${LETTRES_PK[v]}</b>${symbPk(k, "p")}${v > 10 ? COURONNE_PK : ""}${symbPk(k, "s")}</span>`;
  }
  // Une pile de jetons vaut (à peu près) son montant : les plus gros d'abord, trois colonnes de cinq au plus.
  const JETONS_PK = [[5000, "#d9a63f", "#7d5a18"], [1000, "#24202b", "#000"], [500, "#1f8a59", "#0a4a2e"], [100, "#2a62b8", "#143872"], [50, "#c22b3c", "#6d1322"], [10, "#f1e6cf", "#a8976f"]];
  function svgPilePk(m, cl, max = 15) {
    const l = []; let r = m; JETONS_PK.forEach((j, i) => { let n = Math.floor(r / j[0]); r -= n * j[0]; while (n-- > 0 && l.length < max) l.push(i); });
    if (!l.length) l.push(5); const cols = []; for (let i = 0; i < l.length; i += 5) cols.push(l.slice(i, i + 5));
    const h = 14 + 4 * (Math.max(...cols.map(c => c.length)) - 1), w = 22 * cols.length, H = 30;
    return `<svg class="pk-pile ${cl || ""}" viewBox="0 0 ${w} ${H}" style="aspect-ratio:${w}/${H}" aria-hidden="true">${cols.map((c, x) => c.map((i, y) => { const cx = 11 + 22 * x, cy = H - 7 - 4 * y, [, a, b] = JETONS_PK[i], clair = i === 5;
      return `<path d="M${cx - 10} ${cy}v3.2a10 5.4 0 0 0 20 0v-3.2z" fill="${b}"/><path d="M${cx - 6.5} ${cy + 4.2}v3.2M${cx} ${cy + 5.6}v3M${cx + 6.5} ${cy + 4.2}v3.2" stroke="${clair ? "#c22b3c" : "#fff6e0"}" stroke-width="2.6"/><ellipse cx="${cx}" cy="${cy}" rx="10" ry="5.4" fill="${a}"/><ellipse cx="${cx}" cy="${cy}" rx="8.7" ry="4.5" fill="none" stroke="${clair ? "#c22b3c" : "#fff6e0"}" stroke-width="1.8" stroke-dasharray="4.2 4"/><ellipse cx="${cx}" cy="${cy}" rx="5.4" ry="2.7" fill="${a}" stroke="${clair ? "#a8976f" : "rgba(255,246,224,.7)"}" stroke-width=".8"/>`; }).join("")).join("")}</svg>`;
  }
  const htmlEventailPk = () => `<div class="eventail">${[9, 10, 11, 12, 0].map((c, i) => htmlCartePk(c).replace("<span ", `<span style="transform:rotate(${(i - 2) * 13}deg)" `)).join("")}</div>`;   // une quinte royale à pique
  const htmlVitrinePk = () => `<div class="pk-vitrine" aria-hidden="true">${htmlEventailPk()}${svgPilePk(11650, "a")}${svgPilePk(1660, "b")}<span class="nom">POKER</span></div>`;

  // ---------- L'accueil du jeu ----------
  // L'écran reste allumé pendant une partie : on attend souvent son tour sans rien toucher.
  let veillePk = null, veilleVouluePk = false;
  async function veillerPk(oui) {
    if (oui === veilleVouluePk && (!oui || (veillePk && !veillePk.released))) return; veilleVouluePk = oui;
    if (!oui) { const v = veillePk; veillePk = null; if (v) v.release().catch(() => {}); return; }
    if (!navigator.wakeLock || document.hidden) return;
    try { const v = await navigator.wakeLock.request("screen"); if (!veilleVouluePk || (veillePk && !veillePk.released)) v.release().catch(() => {}); else veillePk = v; } catch (e) {}
  }
  function arreterPk() {
    veillerPk(false);
    clearTimeout(sondePk); clearInterval(ticPk); sondePk = ticPk = null; if (partiePk) clearTimeout(partiePk.minuteur);
    partiePk = null; tablePk = null; etatTablePk = null; vuePk = null; podiumPk = null; document.body.classList.remove("casino"); document.querySelectorAll(".pk-vol").forEach(x => x.remove());
    const el = $("ecran-poker"); if (el) el.classList.remove("pk-jeu");
  }
  function ouvrirPoker(depuisAmis) {
    if (typeof depuisAmis === "boolean") pkDepuisAmis = depuisAmis;
    quitterJeuPrincipal(); arreterPk();
    if (!pkOuvertTrace) { pkOuvertTrace = true; journalPk("ouverture", {}); }
    afficherEcran("poker"); rendrePkAccueil(); window.scrollTo(0, 0);
    if (amis.profil) { pouls(); planifierPouls(); }
  }
  const choixPk = (id, l, courant) => `<div class="bac-themes" id="${id}">${l.map(([v, lib]) => `<button type="button" data-v="${v}" class="${v === courant ? "on" : ""}" aria-pressed="${v === courant}">${lib}</button>`).join("")}</div>`;
  const vitPk = (id) => { const v = PKX.vitesse(id); return `${jtPk(v.jetons)} jetons chacun, ${v.detail}. Les mises obligatoires montent toutes les ${v.mains} mains.`; };
  const EXEMPLES_PK = [["Quinte flush", "cinq cartes qui se suivent, même couleur", [21, 22, 23, 24, 25], 5], ["Carré", "quatre cartes de même valeur", [12, 25, 38, 51, 6], 4], ["Full", "un brelan et une paire", [0, 13, 26, 47, 34], 5], ["Couleur", "cinq cartes de même couleur", [39, 49, 46, 44, 41], 5], ["Quinte", "cinq cartes qui se suivent", [4, 18, 32, 46, 8], 5],
    ["Brelan", "trois cartes de même valeur", [11, 24, 37, 45, 1], 3], ["Deux paires", "deux fois deux cartes", [10, 23, 34, 47, 5], 4], ["Paire", "deux cartes de même valeur", [13, 39, 11, 20, 3], 2], ["Carte haute", "rien de tout cela : la plus forte carte", [26, 10, 21, 44, 2], 1]];
  const htmlMainsPk = () => `<ol class="pk-mains" id="pk-mains">${EXEMPLES_PK.map(([n, t, l, k]) => `<li><span class="ex" aria-hidden="true">${l.map((c, i) => htmlCartePk(c, i < k ? "" : "eteinte")).join("")}</span><span class="txt"><b>${n}</b>${t}</span></li>`).join("")}</ol>`;
  function rendrePkAccueil() {
    const el = $("ecran-poker"), m = PKX.memoire(profilDefi()), r = m.reglages, b = m.bilan, s = m.solo; barreBac(false); vuePk = null;
    el.innerHTML = `${mentionVisiteurPk()}<span class="mode-badge poker">Poker</span><h2 class="titre-ecran" style="margin-top:4px">Prends place à la table</h2>${htmlVitrinePk()}
      ${boutonRegles("poker")}
      ${s ? `<div class="panel" id="pk-reprise"><h2>Partie en cours</h2><p style="margin:0">Main ${s.E.main} · tu as <strong>${jtPk(s.E.jetons[0])} jetons</strong>.</p><div class="actions-fin"><button class="btn primary btn-large" id="pk-reprendre">Reprendre ma place</button></div></div>` : ""}
      <div class="panel" id="pk-solo"><h2>Jouer seul</h2>
        <p class="small" style="margin:0">Adversaires (des robots)</p>${choixPk("pk-adversaires", [1, 2, 3, 4, 5].map(n => [n, String(n)]), r.adversaires)}
        <p class="small" style="margin:10px 0 0">Leur niveau</p>${choixPk("pk-force", PKX.NIVEAUX.map(x => [x.id, x.nom]), r.force)}
        <p class="small" style="margin:10px 0 0">Durée de la partie</p>${choixPk("pk-vitesse", PKX.VITESSES.map(x => [x.id, x.nom]), r.vitesse)}<p class="small" id="pk-vitesse-aide" style="margin:2px 0 0">${vitPk(r.vitesse)}</p>
        <div class="actions-fin"><button class="btn ${s ? "" : "primary "}btn-large" id="pk-jouer">${s ? "Nouvelle partie" : "S'asseoir à la table"}</button></div></div>
      <div class="panel" id="pk-entre-amis"><h2>Jouer entre amis</h2><p class="small" style="margin:0">Jusqu'à ${PKX.MAX_JOUEURS} joueurs, chacun sur son téléphone. Des robots peuvent prendre les places libres.</p>
        <div class="actions-fin"><div class="rang"><button class="btn btn-jaune" id="pk-creer">Créer une table</button><button class="btn" id="pk-rejoindre">J'ai un code</button></div></div></div>
      <div id="pk-form"></div>
      ${amisActif() ? `<div class="panel" id="pk-amis" data-jeu="poker" data-salon="">${htmlAmisEnLigne("")}</div>` : ""}
      ${m.salons.length ? `<div class="panel" id="pk-salons"><h2>Mes tables</h2>${m.salons.slice(0, 6).map(x => `<div class="amis-ligne"><div class="qui"><strong>${esc(x.titre)}</strong><span class="small">${esc(x.code)}</span></div><button class="btn" data-salon="${esc(x.code)}">Ouvrir</button></div>`).join("")}</div>` : ""}
      ${b.parties || b.mains ? `<div class="panel" id="pk-bilan"><h2>Mon bilan</h2><p style="margin:0">${b.parties ? `${pluriel(b.victoires, "victoire")} sur ${pluriel(b.parties, "partie")}` : "Première partie en cours"}${b.podiums ? ` · ${pluriel(b.podiums, "podium")}` : ""}</p><p class="small" style="margin:6px 0 0">${pluriel(b.mains, "main")} gagnée${b.mains > 1 ? "s" : ""}${b.pot ? ` · plus gros pot : ${jtPk(b.pot)}` : ""}${b.main ? ` · meilleure main : ${PKX.nomMain(b.main)}` : ""}</p></div>` : ""}
      <div class="panel"><details id="pk-regles"><summary class="pli">Quelle main bat quelle main ?</summary><p class="small" style="margin:0">De la plus forte à la plus faible.</p>${htmlMainsPk()}</details></div>
      <p class="small" id="pk-fictif" style="text-align:center;color:var(--muted);margin:14px 6px 0">Jetons fictifs : ils ne s'achètent pas et ne valent rien. Ici, on joue pour le plaisir.</p>`;
    const regler = (id, cle, nombre) => el.querySelectorAll(`#${id} button`).forEach(x => x.addEventListener("click", () => { const v = nombre ? Number(x.dataset.v) : x.dataset.v; PKX.reglerSolo(profilDefi(), { [cle]: v });
      el.querySelectorAll(`#${id} button`).forEach(y => { y.classList.toggle("on", y === x); y.setAttribute("aria-pressed", y === x); }); if (cle === "vitesse") $("pk-vitesse-aide").textContent = vitPk(v); }));
    regler("pk-adversaires", "adversaires", true); regler("pk-force", "force", true); regler("pk-vitesse", "vitesse");
    const on = (id, f) => { const x = $(id); if (x) x.addEventListener("click", f); };
    on("pk-reprendre", () => lancerSoloPk(true));
    on("pk-jouer", () => s ? confirmerDlg("Commencer une nouvelle partie ?", "Celle en cours est abandonnée.", () => lancerSoloPk(false)) : lancerSoloPk(false));
    on("pk-creer", () => amis.profil ? defierAmis([], "poker") : formulairePk(true)); on("pk-rejoindre", () => formulairePk(false));
    el.querySelectorAll("#pk-salons [data-salon]").forEach(x => x.addEventListener("click", () => ouvrirTablePk(x.dataset.salon)));
    const za = $("pk-amis"); if (za) brancherAmisEnLigne(za); brancherNav(el);
  }
  const champPseudoPk = () => `<label class="small" for="pk-champ-pseudo">Ton pseudo (visible par les autres joueurs)</label>
    <input class="champ" id="pk-champ-pseudo" maxlength="16" autocomplete="nickname" value="${esc((amis.profil && amis.profil.pseudo) || store.get("quotidien_pseudo") || "")}" placeholder="Ex. Mat" required>`;
  function formulairePk(creer) {
    const zone = $("pk-form");
    zone.innerHTML = `<div class="panel"><h2>${creer ? "Créer une table" : "Rejoindre une table"}</h2><form id="pk-form-table">
        ${creer ? "" : `<label class="small" for="pk-champ-code">Code de la table (6 caractères)</label><input class="champ" id="pk-champ-code" maxlength="6" autocapitalize="characters" autocomplete="off" placeholder="Ex. 4C59K7" style="margin-bottom:10px;text-transform:uppercase" required>`}
        ${champPseudoPk()}
        <div class="actions" style="margin-top:10px"><button class="btn primary btn-large" type="submit">${creer ? "Créer la table" : "Rejoindre"}</button></div><p class="pk-err" id="pk-err" role="alert"></p></form></div>`;
    zone.scrollIntoView({ behavior: "smooth", block: "center" });
    $("pk-form-table").addEventListener("submit", async (ev) => {
      ev.preventDefault(); const pseudo = pseudoPropre($("pk-champ-pseudo").value); if (!pseudo) { $("pk-err").textContent = "Choisis un pseudo."; return; }
      store.set("quotidien_pseudo", pseudo); const b = ev.target.querySelector("[type=submit]"), lib = b.textContent; b.disabled = true; b.textContent = "Un instant…";
      try {
        const code = creer ? "" : $("pk-champ-code").value.toUpperCase().replace(/[^A-Z0-9]/g, "");
        const r = creer ? await API.rpc("pk_creer", { p_joueur: joueurDefi(), p_pseudo: pseudo }) : await API.rpc("pk_rejoindre", { p_code: code, p_joueur: joueurDefi(), p_pseudo: pseudo });
        if (!r || !r.ok) throw new Error(RAISONS_PK[r && r.raison] || (creer ? "Création impossible." : "Impossible de rejoindre cette table."));
        if (creer) journalPk("salon_cree", {}); else if (!r.deja) journalPk("salon_rejoint", {});
        assurerProfilAmis(pseudo); ouvrirTablePk(creer ? r.code : code, creer);
      } catch (e) { $("pk-err").textContent = e.message && !/fetch|abort|network/i.test(e.message) ? e.message : "Connexion impossible. Vérifie ta connexion puis réessaie."; b.disabled = false; b.textContent = lib; }
    });
  }

  // ---------- Seul contre les robots ----------
  // Le paquet est mélangé ici ; window.__paquetPoker ne sert qu'aux tests, sur un serveur local.
  const paquetPk = () => { const l = /^(localhost|127\.)/.test(location.hostname) && Array.isArray(window.__paquetPoker) ? window.__paquetPoker : null; return l && l.length === 52 ? l.slice() : PKX.melanger(); };
  function lancerSoloPk(reprendre) {
    arreterPk(); debloquerSonCh(); quitterJeuPrincipal();
    const m = PKX.memoire(profilDefi()); let s = reprendre ? m.solo : null, evts = [];
    if (!s) {
      const nb = m.reglages.adversaires + 1, libres = ROBOTS_PK.slice(), noms = ["Toi"]; while (noms.length < nb) noms.push(libres.splice(Math.floor(Math.random() * libres.length), 1)[0]);
      const r = PKX.distribuer(PKX.nouvelle({ nb, vitesse: m.reglages.vitesse, humains: noms.map((_, i) => !i), graine: 1 + Math.floor(Math.random() * 2147483640), donneur: quiCommence("poker", nb, Math.floor(Math.random() * nb)) }), paquetPk());
      s = { noms, E: r.etat, force: m.reglages.force }; evts = r.evts; journalPk("solo_debut", { joueurs: nb, vitesse: m.reglages.vitesse, niveau: s.force });
    }
    const P = partiePk = { mode: "solo", noms: s.noms, joueurs: null, E: s.E, force: s.force, A: null, cible: null, file: [], anim: false, fini: false, gestes: {}, gagnants: null, relance: null, limite: null, numero: 0, minuteur: null };
    const v = PKX.vue(s.E, 0); P.A = evts.length ? avantDonnePk(v, evts[0]) : v; garderPk(P); afficherEcran("poker"); monterPk(); suivrePk(P, v, evts);
  }
  const garderPk = (P) => PKX.garderSolo(profilDefi(), { noms: P.noms, E: P.E, force: P.force });
  // Un geste des règles : l'état avance tout de suite (et se garde), l'écran suit à son rythme.
  function avancerSoloPk(r) { const P = partiePk; if (!P || !r) return; P.E = r.etat; if (P.E.champion == null) garderPk(P); else finirSoloPk(P); suivrePk(P, PKX.vue(P.E, 0), r.evts); }
  function finirSoloPk(P) { const E = P.E; if (P.compte) return; P.compte = true; PKX.enregistrerPartie(profilDefi(), { place: E.places[0], nb: E.nb }); P.xp = xpSeul("poker", P, E.places[0] === 1); journalPk("solo_fin", { joueurs: E.nb, place: E.places[0], mains: E.main, vitesse: E.vitesse, niveau: P.force }); }
  // Après les animations : le robot suivant joue, ou la main suivante se prépare.
  function suiteSoloPk() {
    const P = partiePk; if (!P || P.anim || P.fini) return; const E = P.E; clearTimeout(P.minuteur);
    const plusTard = (f, ms) => { P.minuteur = setTimeout(() => { if (partiePk !== P || ecranCourant !== "poker") return; if (document.querySelector("dialog[open]")) return plusTard(f, 500); f(); }, ms); };
    if (E.champion != null) return void plusTard(() => montrerFinPk(), reduitPk() ? 1200 : 2600);
    if (E.etape === 4) { P.suite = true; rendreBarrePk(); return void plusTard(mainSuivantePk, E.dernier.seul ? 2600 : 6500); }
    if (E.tour === 0) return;
    const vite = E.couche[0]; plusTard(() => { const g = PKX.decider(E, E.tour, P.force); avancerSoloPk(PKX.agir(E, E.tour, g.a, g.m) || PKX.agir(E, E.tour, "coucher", 0)); }, vite ? 160 : 420 + Math.random() * 700);
  }
  function mainSuivantePk() { const P = partiePk; if (!P || P.mode !== "solo" || P.anim || P.E.etape !== 4 || P.E.champion != null) return; clearTimeout(P.minuteur); P.suite = false; avancerSoloPk(PKX.distribuer(P.E, paquetPk())); }

  // ---------- Rejouer les évènements ----------
  // La table telle qu'elle était juste avant une distribution.
  function avantDonnePk(v, evt) {
    const A = JSON.parse(JSON.stringify(v)), zero = A.mises.map(() => 0); A.jetons = A.jetons.map((x, j) => x + A.engage[j]); A.mises = zero.slice(); A.engage = zero.slice(); A.cartes = zero.map(() => null); A.couche = zero.map(() => true); A.tableau = []; A.montrees = []; A.dernier = null; A.etape = 4; A.tour = -1;
    if (evt) A.donneur = evt.donneur; A.champion = null; return A;
  }
  function suivrePk(P, cible, evts) {
    P.cible = cible; P.file.push(...evts);
    // Trop de retard (écran éteint, page en arrière-plan) : droit au présent, sans tout rejouer.
    if (P.file.length > 30 || document.hidden) P.file = [];
    if (!P.anim) deroulerPk(P);
  }
  async function deroulerPk(P) {
    const vivant = () => partiePk === P && ecranCourant === "poker" && !!$("pk-scene"); P.anim = true; P.relance = null;
    while (vivant() && P.file.length) { rendreBarrePk(); await montrerPk(P, P.file.shift(), vivant); }
    if (!vivant()) { P.anim = false; return; }
    P.A = JSON.parse(JSON.stringify(P.cible)); P.anim = false; if (P.A.etape < 4) P.gagnants = null; rendrePk();
    if (P.A.tour >= 0 && P.A.tour === P.A.moi && P.sonne !== P.A.n) { P.sonne = P.A.n; effetCh("tour", [30, 50, 30]); const b = $("pk-dit"); if (b && document.activeElement === document.body) b.focus({ preventScroll: true }); }
    if (P.mode === "solo") suiteSoloPk(); else suiteTablePk();
  }
  const libGestePk = { coucher: "Couché", parole: "Parole", suivre: "Suit", relancer: "Relance", miser: "Mise" };
  const nomPk = (P, j) => j === P.A.moi ? "Tu" : P.noms[j], vitePk = (P) => reduitPk() ? .5 : P.mode === "solo" && P.A.moi >= 0 && P.A.couche[P.A.moi] && P.A.etape < 4 ? .5 : 1;
  // Montre un évènement : l'état affiché avance, l'écran se redessine, puis ce qui bouge part de son ancienne place.
  async function montrerPk(P, x, vivant) {
    const A = P.A, k = vitePk(P), ms = PKX.duree(x) * k, attendre = async (t) => { await pauseCh(t); return vivant(); }, moi = (j) => j === A.moi;
    if (x.t === "donne") {
      A.main = x.main; A.donneur = x.donneur; A.petite = x.petite; A.grosse = x.grosse; A.etape = 0; A.tableau = []; A.montrees = []; A.dernier = null; A.tour = -1; P.gestes = {}; P.gagnants = null;
      A.mises = A.mises.map(() => 0); A.engage = A.mises.slice(); A.cartes = x.mains.map((m) => m || null); A.couche = x.mains.map(m => !m); P.cachees = true; rendrePk(); direPk(`Main ${x.main}. ${x.monte ? `Les blindes montent : ${x.petite} et ${x.grosse}.` : `Blindes ${x.petite} et ${x.grosse}.`}`);
      if (x.monte) eclatPk("Blindes " + x.grosse, 1100, true); donnerPk(P, ms * .62); if (!await attendre(ms * .68)) return;
      P.cachees = false; x.blindes.forEach(([j, m]) => { A.jetons[j] -= m; A.mises[j] = m; A.engage[j] = m; }); rendrePk(); x.blindes.forEach(([j]) => glisserPk(`mise${j}`, `s${j}`, 260)); effetCh("jetons"); await attendre(ms * .32);
    } else if (x.t === "mise") {
      if (x.r && !moi(x.j)) { A.tour = x.j; P.vise = null; rendrePk(); if (!await attendre(x.r * k)) return; }
      A.tour = -1; if (x.a === "coucher") A.couche[x.j] = true; else { A.jetons[x.j] -= x.m; A.mises[x.j] = x.total; A.engage[x.j] += x.m; }
      P.gestes[x.j] = { t: x.tapis ? "Tapis !" : libGestePk[x.a] + (x.a === "suivre" ? "" : x.a === "relancer" || x.a === "miser" ? " " + jtPk(x.total) : ""), cl: x.tapis ? "fort" : x.a === "coucher" || x.a === "parole" ? "doux" : "" };
      if (x.a === "coucher") jeterPk(x.j); rendrePk(); if (x.m) glisserPk(`mise${x.j}`, `s${x.j}`, 260);
      effetCh(x.tapis ? "tapis" : x.m ? "jetons" : x.a === "coucher" ? "pioche" : "pas", moi(x.j) ? 15 : 0); if (x.tapis) eclatPk("Tapis !", 1300);
      direPk(`${nomPk(P, x.j)} ${moi(x.j) ? { coucher: "te couches", parole: "passes ton tour", suivre: `suis ${jtPk(x.m)}`, relancer: `relances à ${jtPk(x.total)}`, miser: `mises ${jtPk(x.total)}` }[x.a] : { coucher: "se couche", parole: "passe son tour", suivre: `suit ${jtPk(x.m)}`, relancer: `relance à ${jtPk(x.total)}`, miser: `mise ${jtPk(x.total)}` }[x.a]}${x.tapis ? " : tapis !" : "."}`);
      await attendre(ms);
    } else if (x.t === "rue") {
      await ramasserPk(P, 300 * k); if (!vivant()) return; A.mises = A.mises.map(() => 0); A.etape = x.etape; P.gestes = {}; const n0 = A.tableau.length; A.tableau = A.tableau.concat(x.cartes); rendrePk();
      retournerPk(n0, k); direPk(`${["", "Le flop", "Le tournant", "La rivière"][x.etape]} : ${x.cartes.map(PKX.nomCarte).join(", ")}.`); await attendre(ms - 300 * k);
    } else if (x.t === "rendu") {
      A.jetons[x.j] += x.m; A.mises[x.j] = Math.max(0, A.mises[x.j] - x.m); A.engage[x.j] -= x.m; rendrePk(); await attendre(ms);
    } else if (x.t === "abattage") {
      A.montrees = x.mains.map((m, j) => m ? j : -1).filter(j => j >= 0); A.cartes = A.cartes.map((c, j) => x.mains[j] || c); P.gestes = {}; rendrePk(); effetCh("carte");
      A.montrees.filter(j => !moi(j)).forEach(j => animerPk(`#pk-s${j} .pk-main`, [{ transform: "translateX(-50%) scaleX(.1)", opacity: .4 }, { transform: "translateX(-50%) scaleX(1)", opacity: 1 }], 320)); direPk("Abattage : les mains se montrent."); await attendre(ms);
    } else if (x.t === "gain") {
      await ramasserPk(P, 260 * k); if (!vivant()) return; A.mises = A.mises.map(() => 0); A.etape = 4; P.gestes = {}; A.dernier = x;
      const l = gagnantsPk(x); P.gagnants = l; rendrePk(); effetCh("ramasse"); direPk(phraseGainPk(P, l));
      l.forEach(([j, m]) => volPk("pk-pot", idSiegePk(j), svgPilePk(m), 620 * k)); if (!await attendre(640 * k)) return;
      l.forEach(([j, m]) => { A.jetons[j] += m; }); A.engage = A.engage.map(() => 0); P.potVide = true; rendrePk(); P.potVide = false;
      const mien = l.find(([j]) => moi(j)); if (mien) { effetCh("maison", [40, 40, 40]); PKX.noterMain(profilDefi(), mien[1], x.seul ? null : mien[2]); } await attendre(ms - 640 * k);
    } else if (x.t === "sortie") { A.places[x.j] = x.place; rendrePk(); direPk(`${nomPk(P, x.j)} ${moi(x.j) ? "es éliminé" : "n'a plus de jetons"} : ${rangPk(x.place)}.`); if (moi(x.j)) effetCh("defaite"); await attendre(ms); }
    else if (x.t === "quitte") { A.quitte[x.j] = true; A.jetons[x.j] = 0; A.couche[x.j] = true; rendrePk(); direPk(`${nomPk(P, x.j)} ${moi(x.j) ? "quittes" : "quitte"} la table.`); await attendre(ms); }
    else if (x.t === "fin") { A.champion = x.champion; A.places = x.places.slice(); rendrePk(); await attendre(ms); }
  }
  // Ce que chacun ramasse, tous pots confondus : [siège, jetons, valeur de sa main].
  const gagnantsPk = (d) => { const t = {}; d.pots.forEach(p => p.g.forEach((j, i) => { t[j] = (t[j] || 0) + p.parts[i]; })); return Object.keys(t).map(j => [Number(j), t[j], d.points[j]]).sort((a, b) => b[1] - a[1]); };
  const phraseGainPk = (P, l) => l.length === 1 ? `${l[0][0] === P.A.moi ? "Tu gagnes" : P.noms[l[0][0]] + " gagne"} ${jtPk(l[0][1])}${l[0][2] ? " : " + PKX.nomMain(l[0][2]) : ""}.` : listePk(l.map(([j, m]) => `${j === P.A.moi ? "toi" : P.noms[j]} ${jtPk(m)}`)) + ".";

  // ---------- Ce qui bouge ----------
  const boitePk = (id) => { const e = $(id); return e && e.getBoundingClientRect(); };
  const idSiegePk = (j) => partiePk && j === basePk(partiePk) ? "pk-moi-plaque" : `pk-s${j}`;
  function animerPk(sel, images, ms, o) { const e = typeof sel === "string" ? document.querySelector(sel) : sel; if (!e || !e.animate || reduitPk()) return null; return e.animate(images, Object.assign({ duration: ms, easing: "cubic-bezier(.2,.8,.3,1)" }, o)); }
  // Un objet passager qui va du centre d'une zone à une autre.
  function volPk(de, vers, html, ms, o) {
    const a = boitePk(de), b = boitePk(vers); if (!a || !b || reduitPk()) return; const x = document.createElement("div"); x.className = "pk-vol"; x.innerHTML = html; document.body.appendChild(x); const w = x.offsetWidth / 2, h = x.offsetHeight / 2, p = (r) => `translate(${Math.round(r.left + r.width / 2 - w)}px, ${Math.round(r.top + r.height / 2 - h)}px)`;
    const t = x.animate([{ transform: p(a) + " scale(.9)" }, { transform: p(b) + " scale(1)", offset: .85 }, { transform: p(b) + " scale(.8)", opacity: 0 }], Object.assign({ duration: ms, easing: "cubic-bezier(.3,.7,.3,1)", fill: "both" }, o)); t.onfinish = t.oncancel = () => x.remove();
  }
  // Une mise qui arrive : les jetons glissent de la place du joueur à leur endroit sur le tapis.
  function glisserPk(id, depuis, ms) { const e = $("pk-" + id), a = boitePk(idSiegePk(Number(depuis.slice(1)))), b = e && e.getBoundingClientRect(); if (!e || !a) return; animerPk(e, [{ transform: `translate(-50%, -50%) translate(${a.left + a.width / 2 - b.left - b.width / 2}px, ${a.top + a.height / 2 - b.top - b.height / 2}px) scale(.7)`, opacity: .3 }, { transform: "translate(-50%, -50%)", opacity: 1 }], ms); }
  async function ramasserPk(P, ms) {
    const l = P.A.mises.map((m, j) => m ? j : -1).filter(j => j >= 0), b = boitePk("pk-pot"); if (!l.length) return; if (b) l.forEach(j => { const e = $(`pk-mise${j}`), a = e && e.getBoundingClientRect(); if (e) animerPk(e, [{ transform: "translate(-50%, -50%)" }, { transform: `translate(-50%, -50%) translate(${b.left + b.width / 2 - a.left - a.width / 2}px, ${b.top + b.height / 2 - a.top - a.height / 2}px) scale(.7)`, opacity: .2 }], ms, { fill: "forwards" }); });
    effetCh("jetons"); await pauseCh(ms);
  }
  // La donne : une carte à chacun, deux fois, en partant de la gauche du donneur.
  function donnerPk(P, ms) {
    const A = P.A, l = []; for (let k = 1; k <= A.nb; k++) { const j = (A.donneur + k) % A.nb; if (A.cartes[j]) l.push(j); } const pas = ms / (2 * l.length + 2), dos = `<span class="pk-carte dos" style="--l:30px"></span>`;
    for (let t = 0; t < 2; t++) l.forEach((j, i) => { const d = (t * l.length + i) * pas; volPk("pk-pot", idSiegePk(j), dos, pas * 3, { delay: d }); if ((t * l.length + i) % 2 === 0) setTimeout(() => { if (partiePk === P) effetCh("pioche"); }, d); });
  }
  function retournerPk(n0, k) { document.querySelectorAll("#pk-tableau .pk-carte").forEach((c, i) => { if (i < n0) return; const d = (i - n0) * 130 * k; animerPk(c, [{ transform: "translateY(-46px) scaleX(.05) rotate(-5deg)", opacity: 0 }, { transform: "translateY(-8px) scaleX(.05)", opacity: 1, offset: .45 }, { transform: "none", opacity: 1 }], 420 * k, { delay: d, fill: "backwards" }); setTimeout(() => effetCh("carte"), d + 160 * k); }); }
  function jeterPk(j) { const m = document.querySelector(`#pk-s${j} .pk-main`); if (m) volPk(`pk-s${j}`, "pk-pot", `<span class="pk-carte dos" style="--l:22px"></span>`, 380); }
  function eclatPk(t, ms, petit) { const s = $("pk-scene"); if (!s) return; const e = document.createElement("div"); e.className = "pk-eclat"; e.setAttribute("aria-hidden", "true"); e.textContent = t; if (petit) e.style.fontSize = "clamp(24px, 8vw, 36px)"; s.appendChild(e); animerPk(e, [{ transform: "translate(-50%, -50%) scale(.4)", opacity: 0 }, { transform: "translate(-50%, -50%) scale(1.12)", opacity: 1, offset: .2 }, { transform: "translate(-50%, -50%) scale(1)", opacity: 1, offset: .75 }, { transform: "translate(-50%, -50%) scale(1)", opacity: 0 }], ms); setTimeout(() => e.remove(), ms); }

  // ---------- La table à l'écran ----------
  // Les places des autres, dans l'ordre où l'on parle : à partir de ma gauche, en tournant. [horizontal, vertical] en % ; puis
  // l'endroit de leur mise et du bouton du donneur.
  const PLACES_PK = { 1: [[50, 9]], 2: [[14, 27], [86, 27]], 3: [[11, 64], [50, 9], [89, 64]], 4: [[11, 65], [19, 18], [81, 18], [89, 65]], 5: [[11, 66], [13, 25], [50, 9], [87, 25], [89, 66]] };
  const basePk = (P) => P.A.moi >= 0 ? P.A.moi : 0;
  function geoPk(P, j) {   // k : 0 pour moi
    const A = P.A, k = (j - basePk(P) + A.nb) % A.nb; if (!k) return { x: 50, y: 100, mx: 50, my: 66, dx: "72%", dy: "78%", moi: true };
    const [x, y] = PLACES_PK[A.nb - 1][k - 1], g = x < 40, d = x > 60, haut = !g && !d;
    // La mise à côté du visage, le bouton du donneur au coin de la plaque : rien ne se touche, même à 320 px.
    const bas = y > 40, dx = g ? 1 : -1;
    return { x, y, cote: g ? "gauche" : d ? "droite" : "haut", mx: haut ? 50 : x + dx * (bas ? 22 : 20), my: haut ? 24 : y - (bas ? 8 : 3.5), dx: `calc(clamp(var(--bord), ${x}%, 100% - var(--bord)) ${d ? "-" : "+"} var(--demi))`, dy: `calc(${y}% + var(--av) / 2 + 15px)` };
  }
  function monterPk() {
    const P = partiePk, el = $("ecran-poker"); barreBac(true); document.body.classList.add("casino"); el.classList.add("pk-jeu"); vuePk = "partie";
    const son = () => SON.reglages().bruitages;
    el.innerHTML = `<div class="ch-entete"><div class="pk-infos" id="pk-infos"></div><span class="ch-entete-actions"><button type="button" class="pk-son" id="pk-aide" aria-label="Quelle main bat quelle main ?">?</button><button type="button" class="btn-rouge" id="pk-quitter">Quitter</button></span></div>
      <div class="pk-scene" id="pk-scene"><div class="pk-table"><div class="pk-feutre"><div class="pk-marque" id="pk-marque" aria-hidden="true"><b>QUOTIDIEN</b><svg viewBox="0 0 108 24" fill="currentColor">${TRACES_PK.map((t, i) => `<path d="${t}" transform="translate(${i * 28})"/>`).join("")}</svg></div></div></div>
        <div id="pk-sieges"></div><div id="pk-mises"></div><span class="pk-donneur" id="pk-donneur" aria-hidden="true">D</span>
        <div class="pk-milieu"><div class="pk-pot" id="pk-pot"></div><div class="pk-tableau" id="pk-tableau"></div><div id="pk-annonce"></div></div><div class="pk-moi" id="pk-moi"></div></div>
      <div class="pk-barre" id="pk-barre"><div id="pk-volet"></div><p class="pk-dit" id="pk-dit" tabindex="-1" style="outline:none"></p><div id="pk-gestes"></div></div><p class="cache-txt" id="pk-voix" role="log" aria-live="polite"></p>`;
    $("pk-quitter").addEventListener("click", () => demanderQuitter());
    $("pk-aide").addEventListener("click", () => { const d = $("dlg-podium"); $("podium-corps").innerHTML = `<h2 id="podium-titre">Quelle main bat quelle main ?</h2><p class="small" style="margin:4px 0 0">De la plus forte à la plus faible.</p><div style="text-align:left">${htmlMainsPk()}</div><div class="actions" style="margin-top:14px"><button class="btn primary btn-large" id="podium-fermer">Revenir à la table</button></div>`; $("podium-fermer").addEventListener("click", () => d.close()); d.showModal(); d.scrollTop = 0; });
    veillerPk(true); clearInterval(ticPk); ticPk = setInterval(tictacPk, 200); window.scrollTo(0, 0); rendrePk(); if (typeof majRetour === "function") majRetour();
  }
  const poserPk = (id, html) => { const z = $(id); if (z && z.dataset.sig !== html) { z.dataset.sig = html; z.innerHTML = html; } };
  const direPk = (t) => { const v = $("pk-voix"); if (v) { const p = document.createElement("span"); p.textContent = t + " "; v.appendChild(p); while (v.childNodes.length > 12) v.firstChild.remove(); } };
  function rendrePk() {
    const P = partiePk, A = P && P.A; if (!P || !$("pk-scene")) return; const base = basePk(P), v = PKX.vitesse(A.vitesse), d = A.etape === 4 && A.dernier;
    const reste = v.mains - (A.main - 1) % v.mains - 1; poserPk("pk-infos", `Main ${A.main}<small>Blindes ${jtPk(A.petite)} / ${jtPk(A.grosse)}${reste ? "" : " · montent bientôt"}</small>`);
    // Les cartes gagnantes en lumière, les autres dans l'ombre.
    const l = P.gagnants, sommet = d && !d.seul && l && l.length ? l.reduce((a, b) => b[2] > a[2] ? b : a) : null, or = new Set(); if (sommet) d.points.forEach((s, j) => { if (s === sommet[2] && A.cartes[j]) PKX.meilleures(A.cartes[j].concat(A.tableau)).forEach(c => or.add(c)); });
    const cl = (c) => sommet ? (or.has(c) ? "gagne" : "eteinte") : "";
    poserPk("pk-tableau", [0, 1, 2, 3, 4].map(i => A.tableau[i] == null ? `<span class="vide"></span>` : htmlCartePk(A.tableau[i], cl(A.tableau[i]))).join(""));
    const range = A.etape === 4 && !P.anim;   // la main est finie : les jetons sont chez les gagnants
    const pot = P.potVide || range ? 0 : A.engage.reduce((a, b) => a + b, 0) - A.mises.reduce((a, b) => a + b, 0), total = range ? 0 : pot + A.mises.reduce((a, b) => a + b, 0); poserPk("pk-pot", total && !(d && !total) ? `${pot ? svgPilePk(pot) : ""}<span><small>POT</small> ${jtPk(total)}</span>` : "");
    const dansMain = (j) => A.cartes[j] && !A.couche[j], sieges = [], mises = [];
    for (let j = 0; j < A.nb; j++) {
      const g = geoPk(P, j), J = P.joueurs ? P.joueurs[j] : null, hors = A.places[j] > 1 || A.quitte[j], geste = P.gestes[j], gagne = l && l.some(x => x[0] === j);
      if (A.mises[j] && !range) mises.push(`<span class="pk-mise" id="pk-mise${j}" style="left:${g.mx}%;top:${g.my}%">${svgPilePk(A.mises[j], "", 5)}<span>${jtPk(A.mises[j])}</span></span>`);
      const etat = A.quitte[j] ? "Parti" : hors ? `${rangPk(A.places[j])}` : A.montrees.includes(j) && d && d.points[j] ? PKX.nomMain(d.points[j]).split(/[,:]/)[0].replace(/ (de|d'|aux|au|à l'as|à la).*$/, "") : A.jetons[j] ? jtPk(A.jetons[j]) : A.etape < 4 && !A.couche[j] ? "Tapis" : "0";
      const classes = `${A.tour === j ? " tour" : ""}${hors ? " hors" : A.couche[j] && A.etape < 4 && !P.cachees ? " couche" : ""}${gagne ? " pk-gagnant" : ""}`, bulle = J && J.auto && !hors && !(P.anim && geste) ? `<span class="pk-geste doux">En pause</span>` : geste && !hors ? `<span class="pk-geste ${geste.cl}">${geste.t}</span>` : J && !J.bot && !J.en_ligne && !hors ? `<span class="pk-geste doux">Absent</span>` : "";
      const av = J && !J.bot ? htmlAvatarJoueur(J, g.moi ? 40 : avPk(), j) : j === A.moi ? htmlAvatarJoueur({ moi: true, pseudo: "Toi" }, 40, 0) : htmlRobotPk(P.noms[j], avPk());
      if (g.moi) {
        const mc = A.cartes[j], connu = mc && Array.isArray(mc), nom = connu && !P.cachees && !A.couche[j] && !hors ? (A.tableau.length ? PKX.nomMain(PKX.score(mc.concat(A.tableau))) : PKX.valeur(mc[0]) === PKX.valeur(mc[1]) ? PKX.nomMain(PKX.score(mc)) : "") : "";
        const m = $("pk-moi"); m.className = "pk-moi" + classes; poserPk("pk-moi", `<div class="pk-mescartes">${mc && !P.cachees ? (connu ? mc.map(c => htmlCartePk(c, sommet && A.montrees.includes(j) ? cl(c) : "")).join("") : htmlCartePk(null) + htmlCartePk(null)) : ""}</div><div class="pk-plaque" id="pk-moi-plaque">${bulle}<span class="rond">${av}<span class="pk-anneau"></span></span><span><b>${j === A.moi ? "Toi" : esc(P.noms[j])}</b><i>${hors ? (A.quitte[j] ? "Parti" : "Éliminé") : jtPk(A.jetons[j])}</i></span><span class="ma-main" id="pk-ma-main">${nom}</span></div>`);
        continue;
      }
      const vues = A.montrees.includes(j) && Array.isArray(A.cartes[j]);
      sieges.push(`<div class="pk-siege ${g.cote}${classes}" id="pk-s${j}" style="left:clamp(var(--bord), ${g.x}%, calc(100% - var(--bord)));top:${g.y}%" data-siege="${j}" role="group" aria-label="${esc(P.noms[j])}, ${hors ? "hors jeu" : jtPk(A.jetons[j]) + " jetons"}">${bulle}<span class="rond">${av}<span class="pk-anneau"></span></span>${dansMain(j) && !P.cachees ? `<span class="pk-main${vues ? " vues" : ""}">${vues ? A.cartes[j].map(c => htmlCartePk(c, cl(c))).join("") : htmlCartePk(null) + htmlCartePk(null)}</span>` : ""}<span class="pk-plaque"><b>${esc(P.noms[j])}</b><i>${etat}</i></span></div>`);
    }
    poserPk("pk-sieges", sieges.join("")); poserPk("pk-mises", mises.join("")); const gd = geoPk(P, A.donneur), D = $("pk-donneur"); D.style.left = gd.dx; D.style.top = gd.dy;
    const seul = d && l && l.length === 1; poserPk("pk-annonce", d && l && l.length ? `<div class="pk-annonce">${seul ? `<b>${l[0][0] === A.moi ? "Tu gagnes" : esc(P.noms[l[0][0]]) + " gagne"} ${jtPk(l[0][1])}</b>` : `<b>${sommet && l.every(x => x[2] === sommet[2]) ? "Pot partagé" : "Pots séparés"}</b><small>${l.map(([j, m]) => `${j === A.moi ? "toi" : esc(P.noms[j])} ${jtPk(m)}`).join(" · ")}</small>`}${seul ? `<small>${d.seul ? "Tous les autres couchés" : PKX.nomMain(sommet[2])}</small>` : ""}</div>` : "");
    $("pk-marque").style.opacity = d && l ? 0 : 1; rendreBarrePk(); tictacPk();
  }
  const avPk = () => { const s = $("pk-scene"); return s ? parseInt(getComputedStyle(s).getPropertyValue("--av"), 10) || 46 : 46; };
  // Les robots : un personnage à eux, toujours le même pour un même prénom (avatar.js en vérifie chaque choix).
  function htmlRobotPk(nom, taille) {
    let h = 7; const avatar = {}; for (const c of nom) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    AV.PARTIES.forEach(p => { const l = AV.CATALOGUE[p].options.filter(o => !o.niveau); h = (Math.imul(h, 1103515245) + 12345) >>> 0; avatar[p] = l[(h >>> 8) % l.length].id; });
    return htmlAvatarJoueur({ pseudo: nom, avatar }, taille, nom.length);
  }

  // ---------- Mes gestes ----------
  function rendreBarrePk() {
    const P = partiePk, A = P && P.A; if (!P || !$("pk-gestes")) return; const j = A.moi, libre = !P.anim && !P.envoi && A.etape < 4 && A.tour === j && j >= 0, auto = P.joueurs && j >= 0 && P.joueurs[j].auto && !A.places[j];
    let dit = "", b = "", n = "un"; if (!libre) P.relance = null;
    if (libre) {
      const c = PKX.choix(A, j), haut = !!c.relance, r = P.relance; n = r != null ? "deux" : haut ? "" : "deux"; const tout = c.suivre && c.suivre === A.jetons[j];
      dit = r != null ? "Choisis le montant de ta mise." : c.suivre ? `À toi : <b>${jtPk(c.suivre)}</b> pour rester${tout ? " (tous tes jetons)" : ""}` : "À toi : tu peux passer ton tour ou miser";
      b = r != null ? `<button type="button" class="pk-b" data-g="fermer">Retour</button><button type="button" class="pk-b or" data-g="miser">${r === c.relance.max ? "Tapis" : A.haute ? "Relancer à" : "Miser"}<small>${jtPk(r)}</small></button>`
        : `<button type="button" class="pk-b coucher" data-g="coucher">Se coucher</button><button type="button" class="pk-b suivre" data-g="${c.suivre ? "suivre" : "parole"}">${c.suivre ? `${tout ? "Tapis" : "Suivre"}<small>${jtPk(c.suivre)}</small>` : "Parole"}</button>${haut ? `<button type="button" class="pk-b or" data-g="ouvrir">${c.relance.min === c.relance.max ? `Tapis<small>${jtPk(c.relance.max)}</small>` : A.haute ? "Relancer" : "Miser"}</button>` : ""}`;
      rendreVoletPk(P, c);
    } else {
      $("pk-volet").innerHTML = ""; $("pk-volet").dataset.sig = "";
      if (P.envoi) dit = `<span class="spin" aria-hidden="true"></span>`;
      else if (auto) { dit = "Tu es en pause : tu joues au plus prudent."; b = `<button type="button" class="pk-b or" data-g="revenir">Je reprends ma place</button>`; }
      else if (j < 0) dit = "Tu regardes : tu joueras à la prochaine partie."; else if (A.quitte[j]) dit = "Tu as quitté cette partie."; else if (A.places[j] > 1) dit = `Tu finis ${rangPk(A.places[j])}. La partie continue…`;
      else if (A.etape === 4) { dit = A.champion != null ? "La partie est finie." : P.anim ? "" : P.mode === "solo" ? "" : "La main suivante arrive…"; if (P.suite && !P.anim) b = `<button type="button" class="pk-b or" data-g="suite">Main suivante</button>`; }
      else if (A.tour >= 0) dit = `<b>${esc(P.noms[A.tour])}</b> réfléchit…`; else if (A.couche[j] && !P.cachees) dit = "Tu es couché : tu attends la main suivante.";
    }
    poserPk("pk-dit", dit); const z = $("pk-gestes"), html = b ? `<div class="pk-gestes ${n}">${b}</div>` : `<div class="pk-gestes un"></div>`;
    if (z.dataset.sig !== html) { z.dataset.sig = html; z.innerHTML = html; z.querySelectorAll("[data-g]").forEach(x => x.addEventListener("click", () => gestePk(x.dataset.g))); }
  }
  // Le volet de relance : curseur, plus et moins, et quatre raccourcis.
  function rendreVoletPk(P, c) {
    const v = $("pk-volet"), r = P.relance; if (r == null || !c.relance) { v.innerHTML = ""; v.dataset.sig = ""; return; } const A = P.A, { min, max } = c.relance, pas = PKX.PAS, borne = (x) => x >= max ? max : Math.max(min, Math.min(max, Math.round(x / pas) * pas));
    const pot = PKX.pot(A) + c.suivre, rac = [["Mini", min], ["½ pot", borne(A.haute + pot / 2)], ["Pot", borne(A.haute + pot)], ["Tapis", max]], choisir = (x) => { if (partiePk !== P || P.relance == null) return; P.relance = borne(x); effetCh("pas"); rendreBarrePk(); };
    if (v.dataset.sig !== "volet" + A.n) {
      v.dataset.sig = "volet" + A.n; v.innerHTML = `<div class="pk-relance" id="pk-relance"><div class="haut"><span class="rappel" aria-hidden="true">${A.cartes[A.moi].map(c => htmlCartePk(c)).join("")}</span><p class="montant" id="pk-montant" aria-live="polite"></p></div><div class="pk-curseur"><button type="button" data-d="-1" aria-label="Moins">−</button><input type="range" id="pk-curseur" min="0" max="1000" step="1" aria-label="Montant de la mise"><button type="button" data-d="1" aria-label="Plus">+</button></div>
        <div class="pk-rapides">${rac.map(([n, m]) => `<button type="button" data-m="${m}">${n}</button>`).join("")}</div></div>`;
      // Le curseur est plus fin en bas : une petite relance se règle au jeton près même avec un gros tapis.
      const val = (t) => min + (max - min) * Math.pow(t / 1000, 2.2); $("pk-curseur").addEventListener("input", (e) => { P.relance = borne(val(Number(e.target.value))); rendreBarrePk(); });
      v.querySelectorAll("[data-d]").forEach(b => b.addEventListener("click", () => choisir((P.relance === max && Number(b.dataset.d) < 0 ? Math.ceil(max / A.grosse) * A.grosse : P.relance) + Number(b.dataset.d) * A.grosse))); v.querySelectorAll("[data-m]").forEach(b => b.addEventListener("click", () => choisir(Number(b.dataset.m))));
    }
    const t = max > min ? Math.pow((r - min) / (max - min), 1 / 2.2) : 1, cu = $("pk-curseur"); if (document.activeElement !== cu || Math.abs(Number(cu.value) / 1000 - t) > .02) cu.value = Math.round(t * 1000); cu.style.setProperty("--p", t * 100 + "%"); cu.setAttribute("aria-valuetext", jtPk(r));
    $("pk-montant").textContent = jtPk(r); let choisi = false; v.querySelectorAll("[data-m]").forEach(b => { const oui = !choisi && Number(b.dataset.m) === r; choisi = choisi || oui; b.setAttribute("aria-pressed", oui); });
  }
  function gestePk(g) {
    const P = partiePk; if (!P) return; debloquerSonCh(); const A = P.A; if (g === "suite") return mainSuivantePk(); if (g === "revenir") return void envoyerPk("pk_revenir", { p_vu: P.n });
    if (P.anim || P.envoi || A.tour !== A.moi) return; const c = PKX.choix(A, A.moi); if (!c) return;
    if (g === "fermer") { P.relance = null; return rendreBarrePk(); }
    if (g === "ouvrir" && c.relance.min < c.relance.max) { P.relance = c.relance.min; effetCh("pas"); return rendreBarrePk(); }
    const a = g === "ouvrir" || g === "miser" ? "relancer" : g, m = g === "ouvrir" ? c.relance.max : g === "miser" ? P.relance : 0;
    // Passer son tour est gratuit : se coucher à ce moment-là est presque toujours une erreur de doigt.
    if (a === "coucher" && !c.suivre && !P.averti) { P.averti = true; return confirmerDlg("Te coucher quand même ?", "Tu peux passer ton tour sans rien payer, avec « Parole ».", () => { if (partiePk === P && !P.anim && P.A.tour === P.A.moi) jouerPk("coucher", 0); }); }
    jouerPk(a, m);
  }
  function jouerPk(a, m) { const P = partiePk; P.relance = null; if (P.mode === "solo") return avancerSoloPk(PKX.agir(P.E, 0, a, m)); return envoyerPk("pk_jouer", { p_n: P.A.n, p_action: a, p_montant: m }); }
  // L'anneau du temps autour de celui qui doit parler.
  function tictacPk() {
    const P = partiePk, A = P && P.A; if (!P || !$("pk-scene") || A.tour < 0) return; const s = document.querySelector(A.tour === basePk(P) ? "#pk-moi .pk-anneau" : `#pk-s${A.tour} .pk-anneau`); if (!s) return;
    const ms = P.limite != null && !P.anim ? Math.max(0, P.limite - performance.now()) : null; s.style.setProperty("--t", ms == null ? 1 : Math.min(1, ms / 30000)); s.style.setProperty("--ton", ms != null && ms < 8000 ? "#ff6b5c" : "#ffd76a");
    if (ms === 0 && Date.now() - forcePk > 1200) { forcePk = Date.now(); rafraichirTablePk(); }
  }

  // ---------- La fin d'une partie seul ----------
  function htmlPlacesPk(P) {
    const A = P.A, l = A.places.map((p, j) => [p, j]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    return `<ol class="pk-places" id="pk-classement">${l.map(([p, j]) => `<li class="${j === A.moi ? "moi" : ""}"><span class="r">${["", "🥇", "🥈", "🥉"][p] || rangPk(p)}</span>${P.joueurs && !P.joueurs[j].bot ? htmlAvatarJoueur(P.joueurs[j], 34, j) : j === A.moi ? htmlAvatarJoueur({ moi: true, pseudo: "Toi" }, 34, 0) : htmlRobotPk(P.noms[j], 34)}<span class="n">${j === A.moi ? "Toi" : esc(P.noms[j])}</span></li>`).join("")}</ol>`;
  }
  function montrerFinPk() {
    const P = partiePk; if (!P || P.fini) return; P.fini = true; veillerPk(false); clearInterval(ticPk); const A = P.A, place = A.places[0], gagne = place === 1, b = PKX.memoire(profilDefi()).bilan, el = $("ecran-poker");
    document.body.classList.remove("casino"); el.classList.remove("pk-jeu"); barreBac(false); fermerConfirmation();
    el.innerHTML = `${mentionVisiteurPk()}<span class="mode-badge poker">Poker</span>${htmlVitrinePk()}<div class="panel" id="pk-fin"><h2 id="pk-titre-fin" tabindex="-1" style="outline:none">${gagne ? "🏆 Tu rafles tous les jetons !" : `Tu finis ${rangPk(place)} sur ${A.nb}`}</h2><p style="margin:0">${gagne ? `La table est à toi après ${pluriel(A.main, "main")}.` : `Tu as tenu ${pluriel(A.main, "main")}.`}</p>${htmlPlacesPk(P)}
      <p class="small" style="margin:10px 0 0">${pluriel(b.victoires, "victoire")} sur ${pluriel(b.parties, "partie")}${b.pot ? ` · plus gros pot : ${jtPk(b.pot)}` : ""}</p>${P.xp || ""}<div class="actions-fin"><button class="btn primary btn-large" id="pk-rejouer">Rejouer</button>${rangFin("pk-reglages-solo", "Réglages")}</div></div>`;
    $("pk-rejouer").addEventListener("click", () => lancerSoloPk(false)); $("pk-reglages-solo").addEventListener("click", () => ouvrirPoker()); brancherNav(el); window.scrollTo(0, 0); effetCh(gagne ? "victoire" : "defaite", gagne ? [60, 40, 60, 40, 160] : 0); if (gagne) confettis(); $("pk-titre-fin").focus({ preventScroll: true });
    if (typeof majRetour === "function") majRetour();
  }

  // ---------- Entre amis : entrer, suivre la table ----------
  async function rejoindreTablePk(code, conv) {
    const pseudo = (amis.profil && amis.profil.pseudo) || pseudoPropre(store.get("quotidien_pseudo"));
    if (pseudo) { try { const r = await API.rpc("pk_rejoindre", { p_code: code, p_joueur: joueurDefi(), p_pseudo: pseudo }); if (r && r.ok && !r.deja) journalPk("salon_rejoint", { par: "invitation" }); } catch (e) {} }
    return ouvrirTablePk(code, false, conv);
  }
  async function ouvrirTablePk(code, vientDeCreer, conv) {
    pkDepuisAmis = true; quitterJeuPrincipal(); arreterPk(); const D = tablePk = { code: String(code).toUpperCase(), vientDeCreer: !!vientDeCreer, conv: conv || null, charge: false };
    afficherEcran("poker"); barreBac(false); $("ecran-poker").innerHTML = `<span class="mode-badge poker">Poker</span><div class="panel"><span class="spin" aria-hidden="true"></span> Chargement de la table…</div>`;
    if (amis.profil) { pouls(); planifierPouls(); }
    await rafraichirTablePk(); if (tablePk === D) planifierSondePk();
  }
  function planifierSondePk() { clearTimeout(sondePk); if (!tablePk) return; const D = tablePk; sondePk = setTimeout(async () => { if (ecranCourant === "poker" && !document.hidden) await rafraichirTablePk(); if (tablePk === D) planifierSondePk(); }, rythmeSonde(tablePkEnCours())); }
  document.addEventListener("visibilitychange", () => { if (ecranCourant !== "poker" || document.hidden) return; if (veilleVouluePk) veillerPk(true); if (tablePk) rafraichirTablePk(); });
  async function rafraichirTablePk() {
    const D = tablePk; if (!D || D.charge) return; D.charge = true; const n = D.actions | 0, P = partiePk; let g;
    try { g = await API.rpc("pk_etat", { p_code: D.code, p_joueur: joueurDefi(), p_vu: P && P.mode === "table" ? P.n : 0 }); }
    catch (e) {
      if (tablePk === D && !etatTablePk) { $("ecran-poker").innerHTML = `<div class="panel"><h2>Connexion impossible</h2><p>Vérifie ta connexion, puis réessaie.</p><div class="actions-fin"><button class="btn primary btn-large" id="pk-reessayer">Réessayer</button></div></div>`; $("pk-reessayer").addEventListener("click", () => ouvrirTablePk(D.code, D.vientDeCreer, D.conv)); }
      return;
    } finally { D.charge = false; }
    if (tablePk === D && ecranCourant === "poker" && n === (D.actions | 0)) recevoirTablePk(g);   // sinon : un geste est passé entre-temps, cet état est périmé
  }
  function recevoirTablePk(g) {
    const el = $("ecran-poker"), D = tablePk; if (!D) return;
    if (!g || !g.existe) {
      PKX.oublierSalon(profilDefi(), D.code); arreterPk(); barreBac(false); el.innerHTML = `<div class="panel"><h2>Table introuvable</h2><p>Ce lien ou ce code ne correspond à aucune table. Vérifie qu'il a été copié en entier.</p><div class="actions-fin"><button class="btn primary btn-large" id="pk-retour">Retour au poker</button></div></div>`;
      $("pk-retour").addEventListener("click", () => ouvrirPoker()); return;
    }
    etatTablePk = g; if (g.membre) { PKX.memoriserSalon(profilDefi(), { code: g.code, titre: g.nom }); publierAvatarSiBesoin(g); }
    const p = g.partie; let P = partiePk;
    if (p && g.ouvert && (!p.finie || (P && P.numero === p.numero && !P.fini))) {
      const joueurs = p.sieges, noms = joueurs.map(x => x.pseudo), e = p.etat;
      if (!P || P.numero !== p.numero) {
        if ($("dlg-podium").open) $("dlg-podium").close();
        P = partiePk = { mode: "table", noms, joueurs, A: e, cible: e, file: [], anim: false, fini: false, gestes: {}, gagnants: e.dernier ? gagnantsPk(e.dernier) : null, relance: null, limite: null, numero: p.numero, minuteur: null, n: e.n, sonne: D.vue ? null : e.n };
        const neuve = D.vue && e.main === 1 && e.etape === 0; if (neuve) P.A = avantDonnePk(e); D.vue = true; monterPk();
        if (neuve) { P.anim = true; P.A.etape = 0; P.A.cartes = e.cartes.map((c, j) => e.places[j] ? null : c || 0); P.A.couche = P.A.couche.map(() => false); P.cachees = true; rendrePk(); donnerPk(P, 900); setTimeout(() => { P.cachees = false; if (partiePk === P) deroulerPk(P); }, 1000); } else deroulerPk(P);
      } else {
        P.joueurs = joueurs; P.noms = noms;
        if (e.n > P.n) { const trou = !p.journal.length || p.journal[0].n !== P.n + 1; P.n = e.n; if (trou) P.file = []; suivrePk(P, e, trou ? [] : p.journal); } else if (!P.anim && e.n === P.n) { P.A = JSON.parse(JSON.stringify(e)); rendrePk(); }
      }
      P.limite = p.reste_ms != null && e.etape < 4 ? performance.now() + p.reste_ms : null;
    } else rendreSallePk(g);
    if (typeof majRetour === "function") majRetour();
  }
  // Après les animations d'une table : la partie finie laisse voir le dernier pot, puis le classement.
  function suiteTablePk() { const P = partiePk; if (!P || P.A.champion == null || P.fini) return; clearTimeout(P.minuteur); P.minuteur = setTimeout(() => { if (partiePk !== P || !etatTablePk) return; P.fini = true; finTablePk(P); rendreSallePk(etatTablePk); }, 2600); }
  function finTablePk(P) {
    const A = P.A, moi = A.moi; if (moi < 0) return; const gagne = A.places[moi] === 1; if (!A.quitte[moi]) garderXp(tablePk, P.numero, xpDirect("poker", etatTablePk.code + "-" + P.numero, gagne, P.joueurs.some((x, j) => !x.bot && j !== moi))); journalPk("partie_finie", { joueurs: A.nb, robots: P.joueurs.filter(x => x.bot).length, place: A.places[moi], mains: A.main }); effetCh(gagne ? "victoire" : "defaite", gagne ? [60, 40, 60] : 0); if (gagne) confettis();
  }
  async function envoyerPk(nom, params, b) {
    const D = tablePk, P = partiePk; if (!D || D.envoi) return null; D.envoi = true; if (P) P.envoi = true; if (b) b.disabled = true; debloquerSonCh(); if (P) rendreBarrePk(); let r = null;
    try { r = await API.rpc(nom, Object.assign({ p_code: D.code, p_joueur: joueurDefi() }, params)); } catch (e) {}
    D.envoi = false; D.actions = (D.actions | 0) + 1; if (P) P.envoi = false; if (b && b.isConnected) b.disabled = false; if (tablePk !== D) return null;
    if (!r) { toastNav("Connexion impossible : rien n'est parti."); if (P && partiePk === P) rendreBarrePk(); return null; }
    if (nom === "pk_jouer" && r.ok && P && !P.trace) { P.trace = true; journalPk("partie_jouee", { joueurs: P.A.nb, robots: P.joueurs.filter(x => x.bot).length }); }
    if (r.salon) recevoirTablePk(r.salon); if (partiePk) rendreBarrePk();
    if (!r.ok && !["retard", "pas_ton_tour"].includes(r.raison)) toastNav(RAISONS_PK[r.raison] || "Action impossible."); return r;
  }
  function abandonnerPk() { envoyerPk("pk_abandonner", { p_vu: partiePk ? partiePk.n : 0 }).then(r => { if (r && r.ok) { journalPk("abandon", {}); if (tablePkEnCours()) quitterTablePk(); } }); }

  // ---------- La salle : avant la partie, et à la fin ----------
  function htmlReglagesPk(g) {
    const r = g.reglages, max = PKX.MAX_JOUEURS - g.membres.length, robots = Math.min(r.robots, max);
    if (!g.hote) return `<div class="panel" id="pk-reglages"><h2>Réglages</h2><p style="margin:0">Partie ${PKX.vitesse(r.vitesse).nom.toLowerCase()} · ${robots ? `${pluriel(robots, "robot")}, niveau ${PKX.NIVEAUX[r.force].nom.toLowerCase()}` : "sans robot"}</p><p class="small" style="margin:6px 0 0">${vitPk(r.vitesse)} Seul l'hôte change les réglages.</p></div>`;
    return `<div class="panel" id="pk-reglages"><h2>Réglages</h2>
      <p class="small" style="margin:0">Robots pour compléter la table</p>${choixPk("pk-t-robots", Array.from({ length: max + 1 }, (_, i) => [i, i ? String(i) : "Aucun"]), robots)}${robots ? `<p class="small" style="margin:10px 0 0">Leur niveau</p>${choixPk("pk-t-force", PKX.NIVEAUX.map(x => [x.id, x.nom]), r.force)}` : ""}
      <p class="small" style="margin:10px 0 0">Durée de la partie</p>${choixPk("pk-t-vitesse", PKX.VITESSES.map(x => [x.id, x.nom]), r.vitesse)}<p class="small" style="margin:2px 0 0">${vitPk(r.vitesse)}</p></div>`;
  }
  function rendreSallePk(g) {
    const el = $("ecran-poker"), D = tablePk, p = g.partie, on = (id, f) => { const b = $(id); if (b) b.addEventListener("click", f); }, nb = g.membres.length, hote = g.membres.find(x => x.hote) || g.membres[0], moi = g.membres.find(x => x.moi) || {}, fin = !!p && p.finie;
    const sig = JSON.stringify([fin && p.numero, g.membre, g.membres.map(x => [x.pseudo, x.en_ligne, x.pret, x.victoires, x.hote, x.avatar]), g.reglages, g.ouvert, g.hote]);
    if (sig === vuePk) { if (fin) majRv("poker"); return; }
    const a = document.activeElement; if (!g.membre && a && a.tagName === "INPUT" && el.contains(a)) return;
    if (partiePk) { clearTimeout(partiePk.minuteur); if (!partiePk.fini) partiePk = null; } veillerPk(false); clearInterval(ticPk); document.body.classList.remove("casino"); el.classList.remove("pk-jeu"); vuePk = sig; barreBac(false); D.vue = true; fermerConfirmation();
    const badge = `${mentionVisiteurPk()}<span class="mode-badge poker">Poker${g.hote ? " · tu es l'hôte" : ""}</span>`, retour = `<div class="actions" style="margin-top:16px"><button class="lien-discret" id="pk-retour">${D.conv ? "Retour à la conversation" : "Retour au poker"}</button></div>`;
    if (!g.membre) return rendreInvitePk(g, hote, badge, retour);
    const place = g.ouvert && nb < g.max_membres, enLigne = g.membres.filter(x => x.en_ligne || x.moi).length, assez = enLigne + g.reglages.robots >= 2, attendus = g.membres.filter(x => !x.moi && x.en_ligne && !x.pret).map(x => `<strong>${esc(x.pseudo)}</strong>`);
    const cases = String(g.code).split("").map(c => `<span class="${/[0-9]/.test(c) ? "chiffre" : ""}">${esc(c)}</span>`).join(""), signaler = nb > 1 ? `<div class="actions" style="margin-top:6px"><button type="button" class="lien-discret" id="pk-signaler">Signaler ou bloquer un joueur</button></div>` : "", ferme = g.ouvert ? "" : `<div class="panel"><p style="margin:0">Cette table est fermée.</p></div>`;
    const codebox = `<div class="bac-codebox${!fin && place ? "" : " petit"}" id="pk-codebox"><p class="etiq">Code${!fin && place ? " de la table" : ""}</p><p class="bac-code" id="pk-code" aria-label="Code de la table : ${esc(String(g.code).split("").join(" "))}">${cases}</p>${!fin && place ? `<p class="aide">Donne ce code à tes amis : ils le tapent dans l'onglet Amis, « Rejoindre une partie ».${/[0-9]/.test(g.code) ? " Cases bleues : des chiffres." : ""}</p><button class="btn" id="pk-copier-code">Copier le code</button>` : ""}</div>`;
    const invite = place ? `<details ${!fin && nb < 2 && !D.conv ? "open" : ""} style="margin-top:10px"><summary class="small pli">Inviter des amis (encore ${pluriel(g.max_membres - nb, "place")})</summary><div class="linkbox" style="margin-top:4px"><input readonly value="${lienPk(g.code)}" aria-label="Lien de la table"><button class="btn" data-copie>Copier</button></div>
        <div class="actions" style="margin-top:8px"><button class="btn btn-large" id="pk-partager">Partager l'invitation</button></div><p class="small lien-partage hidden" id="pk-copie-ok">Invitation copiée : colle-la dans une conversation.</p></details>` : "";
    const joueurs = `<div class="panel"><h2>Joueurs <span id="pk-compteur">(${nb}/${g.max_membres})</span></h2>${htmlJoueurs(g.membres, !fin)}${invite}</div>`; let corps;
    if (!fin) {
      const lancer = !g.ouvert ? "" : `<div class="panel" id="pk-lancement"><h2>La partie</h2>${!assez ? `<button class="btn primary btn-large" disabled>Je suis prêt</button><p class="small" id="pk-attente" style="margin:8px 0 0">Invite un ami${g.hote ? ", ou ajoute des robots dans les réglages" : ""}.</p>`
        : moi.pret ? `<p style="margin:0" id="pk-attente" role="status"><span class="spin" aria-hidden="true" style="border-top-color:var(--c1e)"></span> <strong>Tu es prêt.</strong> ${attendus.length ? `En attente de ${listePk(attendus)}.` : "Les cartes arrivent…"}</p><div class="actions" style="margin-top:10px"><button class="btn" id="pk-pas-pret">Annuler</button></div>`
        : `<button class="btn primary btn-large" id="pk-pret">Je suis prêt</button><p class="small" id="pk-attente" style="margin:8px 0 0">La partie démarre quand tous les joueurs connectés sont prêts.</p>`}</div>`, zone = zoneAmisSalon("pk-amis", "poker", g);
      corps = `<h2 class="titre-ecran" style="margin-top:4px">${esc(g.nom)}</h2>${codebox}${htmlAPrevenir(g.code)}${ferme}${joueurs}${nb < 2 ? zone : ""}${lancer}${htmlReglagesPk(g)}${nb < 2 ? "" : zone}<div style="margin-top:16px">${boutonRegles("poker")}</div>`;
    } else {
      const e = p.etat, F = { A: e, noms: p.sieges.map(x => x.pseudo), joueurs: p.sieges }, c = e.champion;
      corps = `${htmlVitrinePk()}<div class="panel" id="pk-fin"><h2 id="pk-titre-fin">🏆 ${c === e.moi ? "Tu rafles tous les jetons !" : `${esc(F.noms[c])} gagne la partie`}</h2>${htmlPlacesPk(F)}<p class="small" style="margin:8px 0 0">Victoires à cette table : ${g.membres.map(x => `${x.moi ? "toi" : esc(x.pseudo)} ${x.victoires | 0}`).join(" · ")}</p>${xpGardee(D, p.numero)}
        <div class="actions-fin">${g.ouvert ? zoneRv("poker", e.moi >= 0 ? "Revanche" : "Nouvelle partie") : ""}${boutonAutresJeux()}</div></div>${ferme}${joueurs}${g.ouvert ? htmlReglagesPk(g) : ""}`;
    }
    el.innerHTML = badge + corps + signaler + retour; on("pk-retour", quitterTablePk); on("pk-signaler", choisirJoueurPk); on("pk-pret", () => envoyerPk("pk_pret", { p_pret: true }, $("pk-pret"))); on("pk-pas-pret", () => envoyerPk("pk_pret", { p_pret: false }, $("pk-pas-pret")));
    on("pk-copier-code", async () => { let ok = false; try { await navigator.clipboard.writeText(g.code); ok = true; } catch (e) {} toastNav(ok ? `Code ${g.code} copié.` : `Le code est ${g.code}.`); });
    const partager = async () => {
      const texte = `♠️ POKER — ${moi.pseudo || hote.pseudo} t'invite à sa table ! (jetons fictifs, jusqu'à 6 joueurs)\nCode : ${g.code}\n${lienPk(g.code)}`;
      try { if (navigator.share) { await navigator.share({ text: texte }); return; } await navigator.clipboard.writeText(texte); } catch (e) { if (e && e.name === "AbortError") return; try { await navigator.clipboard.writeText(texte); } catch (e2) {} } const c = $("pk-copie-ok"); if (c) c.classList.remove("hidden");
    };
    on("pk-partager", partager); brancherAPrevenir(partager); if ($("pk-amis")) monterZoneAmis("pk-amis"); brancherCopie(el); brancherNav(el);
    [["pk-t-robots", "robots", 1], ["pk-t-force", "force", 1], ["pk-t-vitesse", "vitesse", 0]].forEach(([id, cle, nombre]) => el.querySelectorAll(`#${id} button`).forEach(b => b.addEventListener("click", async () => { await envoyerPk("pk_reglages", { p_reglages: { [cle]: nombre ? Number(b.dataset.v) : b.dataset.v } }); const f = el.querySelector(`#${id} [data-v="${b.dataset.v}"]`); if (f) f.focus({ preventScroll: true }); })));
    if (fin) { window.scrollTo(0, 0); majRv("poker"); }
  }
  function rendreInvitePk(g, hote, badge, retour) {
    const el = $("ecran-poker"), raison = !g.ouvert ? "ferme" : g.membres.length >= g.max_membres ? "complet" : null;
    el.innerHTML = `${badge}<h2 class="titre-ecran" style="margin-top:4px">${esc(hote.pseudo)} t'invite à sa table</h2>${htmlVitrinePk()}<div class="panel"><h2>Joueurs (${g.membres.length}/${g.max_membres})</h2>${htmlJoueurs(g.membres)}</div>
      ${raison ? `<div class="panel"><p style="margin:0">${RAISONS_PK[raison]}</p></div>` : `<div class="panel"><h2>Rejoindre la table</h2><form id="pk-form-rejoindre">${champPseudoPk()}<div class="actions" style="margin-top:10px"><button class="btn primary btn-large" type="submit">Prendre place</button></div><p class="pk-err" id="pk-err" role="alert"></p></form></div>`}<div style="margin-top:16px">${boutonRegles("poker")}</div>${retour}`;
    $("pk-retour").addEventListener("click", quitterTablePk); const f = $("pk-form-rejoindre"); if (f) f.addEventListener("submit", async (ev) => {
      ev.preventDefault(); const pseudo = pseudoPropre($("pk-champ-pseudo").value); if (!pseudo) return; store.set("quotidien_pseudo", pseudo); const b = f.querySelector("button"); b.disabled = true;
      try { const r = await API.rpc("pk_rejoindre", { p_code: g.code, p_joueur: joueurDefi(), p_pseudo: pseudo }); if (!r || !r.ok) { $("pk-err").textContent = RAISONS_PK[r && r.raison] || "Impossible de rejoindre."; b.disabled = false; return; }
        journalPk("salon_rejoint", {}); assurerProfilAmis(pseudo); vuePk = null; if (document.activeElement) document.activeElement.blur(); rafraichirTablePk();
      } catch (e) { $("pk-err").textContent = "Connexion impossible."; b.disabled = false; }
    });
  }
  function choisirJoueurPk() {
    const g = etatTablePk; if (!g || !g.membre) return; const l = g.membres.filter(m => !m.moi).map(m => ({ pseudo: m.pseudo, cible: { salon: g.code, pseudo: m.pseudo, jeu: "poker" } })); if (l.length === 1) return ouvrirJoueur(l[0].cible, l[0].pseudo);
    vueJoueur(l.length ? "Quel joueur ?" : "Signaler ou bloquer", l.length ? "" : "<p>Il n'y a pas d'autre joueur à cette table.</p>", l.map(x => [esc(x.pseudo), () => ouvrirJoueur(x.cible, x.pseudo)]).concat([["Annuler", fermerJoueur]]));
  }
