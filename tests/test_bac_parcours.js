// Tests de bout en bout du PETIT BAC (Playwright, émulation iPhone) : salon à 3 téléphones (hôte participant, participant
// arrivé par le lien, visiteur non participant), choix des colonnes et du nombre de manches, saisie, STOP, points
// automatiques (2 seul, 1 en double), réponses contestées ou accordées par les joueurs, manche suivante automatique,
// retardataire, fin de partie, solo, démo, mesures du test non contaminées. Lancer : node tests/test_bac_parcours.js
const { chromium, devices } = require("playwright");
const { spawn } = require("child_process");
const path = require("path");
const PORT = 8774, BASE = `http://localhost:${PORT}`;
const G = require(path.join(__dirname, "..", "grilles.json"));
const BANQUE = require(path.join(__dirname, "..", "bac.json"));
const CAPT = process.env.CAPTURES || path.join(__dirname, "..", "captures_tests");
let echecs = 0;
const ok = (c, m) => { console.log((c ? "  OK   " : "  ÉCHEC ") + m); if (!c) echecs++; };
const db = async () => (await fetch(BASE + "/__test/db")).json();
const rpc = async (nom, params) => (await fetch(`${BASE}/rest/v1/rpc/${nom}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) })).json();
const texte = (page) => page.locator("#ecran-bac").innerText();
const remplir = async (page, reponses) => { for (let i = 0; i < reponses.length; i++) await page.fill("#bac-r" + i, reponses[i]); };

(async () => {
  const srv = spawn("node", [path.join(__dirname, "serveur_test.js")], { env: { ...process.env, PORT: String(PORT) }, stdio: "inherit" });
  await new Promise(r => setTimeout(r, 800));
  const browser = await chromium.launch();
  const erreurs = [];
  const nouveau = async (device = devices["iPhone 13"]) => {
    const ctx = await browser.newContext({ ...device, permissions: ["clipboard-read", "clipboard-write"] });
    await ctx.addInitScript(() => { try { localStorage.setItem("quotidien_regles_vues", "true"); localStorage.setItem("quotidien_regles_vues_demo", "true"); delete Navigator.prototype.share; } catch (e) {} });
    const page = await ctx.newPage();
    page.on("pageerror", e => erreurs.push(String(e)));
    page.on("console", m => { if (m.type() === "error" && !/401/.test(m.text())) erreurs.push(m.text()); });
    return { ctx, page };
  };
  require("fs").mkdirSync(CAPT, { recursive: true });
  try {
    const cal = {}; G.forEach((g, i) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + i); cal[new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(d)] = g.id; });
    const s = await rpc("a_creer_session", { code: "code-test", p_nom: "Bac", p_calendrier: cal });
    const [{ id: A }, { id: B }] = await rpc("a_creer_participants", { code: "code-test", p_session: s.id, n: 2 });

    console.log("1. Accès au petit bac et création d'un salon");
    const { page: pa } = await nouveau();
    await pa.goto(`${BASE}/?p=${A}`); await pa.waitForSelector("#nav-bas:not(.hidden)");
    await pa.click('#nav-bas [data-ecran="amis"]'); await pa.waitForSelector("#amis-creer-btn");
    await pa.click("#amis-creer-btn"); // « Créer une partie » déplie le choix du jeu (24/12/2026)
    ok(/Petit bac\s*2 à 6 joueurs/.test(await pa.locator("#amis-creer .mini-jeu", { has: pa.locator("#jeu-bac-btn") }).innerText()), "onglet Amis : tuile « Petit bac » (2 à 6 joueurs) dans « Créer une partie »");
    await pa.screenshot({ path: path.join(CAPT, "bac_0_onglet_amis.png"), fullPage: true });
    await pa.click('#nav-bas [data-ecran="accueil"]'); await pa.click("#btn-bac"); await pa.waitForSelector("#bac-creer");
    ok(new RegExp(`${BANQUE.categories.length} colonnes possibles, ${BANQUE.themes.length} thèmes`).test(await texte(pa)), "tuile de l'accueil : l'écran du petit bac, avec le nombre de colonnes possibles et de thèmes");
    ok(/STOP/.test(await texte(pa)) && /2 points/.test(await texte(pa)) && /1 point/.test(await texte(pa)) && /touchez-la/.test(await texte(pa)) && /majorité/.test(await texte(pa)) && /nombre de manches/.test(await texte(pa)) && /part toute seule/.test(await texte(pa)) && !/note/i.test(await pa.locator(".regles-defi").innerText()),
      "règles affichées : colonnes et nombre de manches au choix, STOP, 2 points seul, 1 point en double, manche suivante automatique, réponse fausse contestée à la majorité, aucune notation");
    await pa.click(".bac-liste summary");
    ok((await pa.locator(".bac-liste .bac-themes span").count()) === BANQUE.themes.length && (await pa.locator(".bac-liste .bac-famille").count()) === BANQUE.familles.length, `les ${BANQUE.themes.length} thèmes sont listés, rangés en ${BANQUE.familles.length} familles`);
    await pa.screenshot({ path: path.join(CAPT, "bac_1_accueil.png"), fullPage: true });
    await pa.click("#bac-creer"); await pa.fill("#bac-champ-nom", "Les cousins"); await pa.fill("#bac-champ-pseudo", "Alice");
    await pa.click("#bac-form-salon button[type=submit]"); await pa.waitForSelector("#bac-lancer");
    const CODE = (await pa.locator("#bac-code").textContent()).trim();
    ok(/^[A-Z0-9]{6}$/.test(CODE) && /Les cousins/.test(await texte(pa)) && /tu es l'hôte/i.test(await texte(pa)), "salon créé : code à 6 caractères, nom, hôte");
    const vueCode = await pa.evaluate(() => { const b = document.querySelector("#bac-codebox"), cs = [...b.querySelectorAll(".bac-code span")], r = cs[0].getBoundingClientRect(), bb = b.getBoundingClientRect();
      return { petit: b.classList.contains("petit"), cases: cs.length, haut: r.height, police: parseFloat(getComputedStyle(cs[0]).fontSize), dansEcran: bb.top >= 0 && bb.bottom <= innerHeight && bb.left >= 0 && bb.right <= innerWidth,
        chiffres: cs.filter(c => c.classList.contains("chiffre")).map(c => c.textContent).join(""), texte: b.innerText }; });
    ok(!vueCode.petit && vueCode.cases === 6 && vueCode.haut >= 56 && vueCode.police >= 34 && vueCode.dansEcran && /Code du salon/i.test(vueCode.texte) && /onglet Amis, « Rejoindre une partie »/.test(vueCode.texte),
      `à la création, le code est affiché en grand en haut de l'écran : 6 cases de ${Math.round(vueCode.haut)} px, sans faire défiler`);
    ok(vueCode.chiffres === CODE.replace(/[^0-9]/g, ""), "les chiffres du code ont une case d'une autre couleur que les lettres");
    await pa.click("#bac-copier-code");
    ok((await pa.evaluate(() => navigator.clipboard.readText())) === CODE, "« Copier le code » met le code dans le presse-papiers");
    ok(await pa.locator("#bac-lancer").isDisabled() && /au moins 2 joueurs/.test(await texte(pa)), "seul dans le salon : lancement impossible");
    ok((await pa.inputValue(".linkbox input")) === `${BASE}/?bac=${CODE}`, "lien d'invitation ?bac=CODE affiché");

    console.log("2. Un participant et un visiteur rejoignent par le lien");
    const { page: pb } = await nouveau();
    await pb.goto(`${BASE}/?p=${B}`); await pb.waitForSelector("#nav-bas:not(.hidden)");
    const pb2 = pb;
    await pb2.goto(`${BASE}/?bac=${CODE}`); await pb2.waitForSelector("#bac-form-rejoindre");
    ok(/Les cousins/.test(await texte(pb2)) && /Alice/.test(await texte(pb2)), "participant arrivé par le lien : nom du salon et joueurs visibles avant de rejoindre");
    await pb2.fill("#bac-champ-pseudo", "Alice"); await pb2.click("#bac-form-rejoindre button[type=submit]"); await pb2.waitForTimeout(500);
    ok(/déjà pris/.test(await texte(pb2)), "pseudo déjà pris dans le salon : refusé");
    await pb2.fill("#bac-champ-pseudo", "Bob"); await pb2.click("#bac-form-rejoindre button[type=submit]"); await pb2.waitForSelector("#bac-manche");
    ok((await pb2.locator("#bac-pret").count()) === 1 && /Je suis prêt/.test(await pb2.locator("#bac-pret").innerText()) && /quand tout le monde est prêt, Alice compris/.test(await texte(pb2)) && (await pb2.locator("#bac-lancer").count()) === 0, "invité : bouton « Je suis prêt », la partie démarre quand tout le monde l'est");
    const nbParticipants = (await db()).participants.length;
    const { page: pc } = await nouveau();
    await pc.goto(`${BASE}/?bac=${CODE}`); await pc.waitForSelector("#bac-form-rejoindre");
    ok(/tu joues sans t'inscrire/.test(await texte(pc)) && await pc.locator("#nav-bas").isHidden(), "visiteur non participant : mention dédiée, pas de barre de navigation");
    ok(/Salon de petit bac/.test(await pc.locator("footer").innerText()), "visiteur : le bas de page dit ce que voient les joueurs du salon");
    await pc.fill("#bac-champ-pseudo", "Chloé"); await pc.click("#bac-form-rejoindre button[type=submit]"); await pc.waitForSelector("#bac-manche");
    const d1 = await db();
    ok(d1.participants.length === nbParticipants && !d1.evenements.some(e => e.type === "visite" && !d1.participants.some(p => p.id === e.participant_id)), "le visiteur n'est PAS inscrit au test (aucun participant, aucune visite)");
    const visB = d1.evenements.filter(e => e.participant_id === B && e.type === "visite");
    ok(visB.length >= 1 && visB[visB.length - 1].donnees.entree === "defi", "participant arrivé par le lien d'un salon : entrée « defi » (jamais un retour spontané)");
    await pa.waitForFunction(() => /3\/6 joueurs/.test(document.querySelector("#ecran-bac").innerText));
    ok(/Bob/i.test(await texte(pa)) && /Chloé/i.test(await texte(pa)) && !(await pa.locator("#bac-lancer").isDisabled()), "l'hôte voit les 3 joueurs, le lancement devient possible");

    console.log("3. Colonnes choisies ensemble, nombre de manches et durée réglés par l'hôte");
    const resume = (page) => page.locator("#bac-resume").innerText(), attendreResume = (page, motif) => page.waitForFunction((m) => new RegExp(m).test((document.querySelector("#bac-resume") || {}).innerText || ""), motif, { timeout: 6000 });
    const salon = async () => (await db()).bac_salons.find(x => x.code === CODE), nomDe = id => BANQUE.categories.find(c => c.id === id).nom;
    const CLASSIQUES = BANQUE.defaut.map(nomDe).join(", ");
    ok(CLASSIQUES === "Prénom, Animal, Métier, Pays, Ville" && new RegExp(`Colonnes : ${CLASSIQUES} · 5 manches · 90 secondes`).test(await resume(pb)) && (await salon()).themes.length === 0,
      "sans rien choisir : les 5 colonnes classiques (Prénom, Animal, Métier, Pays, Ville), 5 manches de 90 secondes");
    ok((await pb.locator("#bac-colonnes [data-col]").count()) === 5 && (await pc.locator("#bac-vedettes [data-col]").count()) === BANQUE.vedettes.length && (await pc.locator("details.bac-theme").count()) === BANQUE.themes.length
      && (await pc.locator("details.bac-theme [data-col]").count()) === BANQUE.categories.length && (await pb.locator("#bac-vedettes [data-col].on").count()) === 5,
      `chaque joueur voit ses 5 colonnes, ${BANQUE.vedettes.length} incontournables à cocher et les ${BANQUE.categories.length} colonnes rangées en ${BANQUE.themes.length} thèmes`);
    ok(["capitale", "objet", "ville", "pays"].every(id => BANQUE.vedettes.includes(id)) && /Capitale/.test(await pb.locator("#bac-vedettes").innerText()) && /Objet/.test(await pb.locator("#bac-vedettes").innerText()), "Objet, Capitale, Ville et Pays font partie des incontournables");
    ok((await pb.locator("#bac-choix-duree").count()) === 0 && (await pb.locator("#bac-choix-manches").count()) === 0 && /5 manches, réglées par Alice/.test(await texte(pb)) && /90 secondes, réglées par Alice/.test(await texte(pb))
      && (await pa.locator("#bac-choix-manches button").count()) === 4, "invité : il voit le nombre de manches et la durée, mais seul l'hôte a les boutons (3, 5, 7 ou 10 manches)");
    await pa.click("#bac-hasard"); await pa.waitForFunction((c) => !new RegExp(c).test(document.querySelector("#bac-resume").innerText), CLASSIQUES);
    const hasard = (await salon()).themes;
    ok(hasard.length === 5 && new Set(hasard).size === 5 && hasard.every(id => BANQUE.categories.some(c => c.id === id)), "« 5 au hasard » : 5 colonnes de la banque, enregistrées pour tout le salon");
    await attendreResume(pb, nomDe(hasard[0]).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    await pb.click("#bac-classiques"); await attendreResume(pb, CLASSIQUES); await attendreResume(pa, CLASSIQUES);
    ok((await salon()).themes.length === 0, "« Les 5 classiques » (cliqué par un invité) : retour aux colonnes de départ, chez tout le monde");
    await pb.click('#bac-colonnes [data-col="prenom"]'); await attendreResume(pb, "Colonnes : Animal, Métier, Pays, Ville ·"); await attendreResume(pa, "Colonnes : Animal, Métier, Pays, Ville ·");
    ok(JSON.stringify((await salon()).themes) === '["animal","metier","pays","ville"]' && (await pa.locator("#bac-colonnes [data-col]").count()) === 4, "un invité retire « Prénom » : il reste 4 colonnes, l'hôte le voit sans rien faire");
    const jBob = (await db()).bac_membres.find(x => x.pseudo === "Bob").joueur, jAlice = (await salon()).hote;
    const R = (j, o) => rpc("b_reglages", Object.assign({ p_code: CODE, p_joueur: j, p_theme: null, p_actif: null, p_duree: null, p_manches: null }, o));
    await R(jBob, { p_theme: "ville,couleur" }); await attendreResume(pa, "Colonnes : Ville, Couleur ou nuance ·");
    ok(await pa.locator("#bac-lancer").isDisabled() && /Il faut au moins 3 colonnes/.test(await texte(pa)), "2 colonnes seulement : lancement impossible, il en faut au moins 3");
    const deuxCol = await rpc("b_lancer", { p_code: CODE, p_joueur: jAlice, p_categories: [{ id: "ville", nom: "Ville" }, { id: "couleur", nom: "Couleur ou nuance" }], p_lettres: "ABC", p_duree: 60 });
    ok(!deuxCol.ok && deuxCol.raison === "categories" && (await db()).bac_manches.length === 0, "le serveur refuse aussi une partie à 2 colonnes");
    await pc.click("#bac-plus summary"); await pc.click('details.bac-theme[data-theme="classique"] summary'); await pc.click('details.bac-theme[data-theme="classique"] [data-col="transport"]');
    await attendreResume(pc, "Ville, Couleur ou nuance, Moyen de transport ·"); await attendreResume(pa, "Moyen de transport ·");
    ok(await pc.locator("#bac-plus").evaluate(e => e.open) && await pc.locator('details.bac-theme[data-theme="classique"]').evaluate(e => e.open) && (await pc.locator('details.bac-theme[data-theme="classique"] summary b').innerText()).trim() === "3"
      && !(await pa.locator("#bac-lancer").isDisabled()), "le visiteur ajoute « Moyen de transport » depuis un thème : le thème reste déplié et compte 3 colonnes choisies, le lancement redevient possible");
    for (const id of ["vetement", "qualite_defaut", "animal", "metier", "pays"]) { await pa.click(`#bac-vedettes [data-col="${id}"]`); await attendreResume(pa, nomDe(id) + " ·"); }
    ok(/8 sur 8/i.test(await pa.locator("#bac-nb-colonnes").innerText()) && (await salon()).themes.length === 8, "l'hôte en ajoute 5 parmi les incontournables : 8 colonnes sur 8");
    await pa.click('#bac-vedettes [data-col="fruit_legume"]'); await pa.waitForFunction(() => /8 colonnes au plus/.test(document.body.innerText));
    const neuf = await R(jBob, { p_theme: "fruit_legume", p_actif: true });
    ok((await salon()).themes.length === 8 && !neuf.ok && neuf.raison === "trop_de_themes", "une 9e colonne est refusée, par l'écran comme par le serveur");
    for (const id of ["animal", "metier", "pays"]) { await pa.click(`#bac-colonnes [data-col="${id}"]`); await pa.waitForFunction((n) => !document.querySelector(`#bac-colonnes [data-col="${n}"]`), id); }
    const COLS = ["ville", "couleur", "transport", "vetement", "qualite_defaut"];
    ok(JSON.stringify((await salon()).themes) === JSON.stringify(COLS), "l'hôte en retire 3 : Ville, Couleur, Transport, Vêtement, Qualité ou défaut");
    const refusDuree = await R(jBob, { p_duree: 120 }), refusManches = await R(jBob, { p_manches: 3 }), refusIntrus = await R("espion-123", { p_theme: "film", p_actif: true });
    const refusTheme = await R(jBob, { p_theme: "<É !>", p_actif: true }), refusValeur = await R(jAlice, { p_duree: 45 }), refusNb = await R(jAlice, { p_manches: 4 });
    ok(refusDuree.raison === "pas_hote" && refusManches.raison === "pas_hote" && refusIntrus.raison === "pas_membre" && refusTheme.raison === "theme" && refusValeur.raison === "duree" && refusNb.raison === "manches"
      && (await salon()).duree_s === 90 && (await salon()).nb_manches === 5 && (await salon()).themes.length === 5, "serveur : un invité ne règle ni la durée ni le nombre de manches, un inconnu ne touche à rien, une valeur invalide est refusée");
    await pa.click('#bac-choix-manches [data-manches="3"]'); await attendreResume(pa, "3 manches"); await pa.click('#bac-choix-duree [data-duree="60"]'); await attendreResume(pa, "60 secondes"); await attendreResume(pb, "3 manches · 60 secondes");
    ok(/Qualité ou défaut · 3 manches · 60 secondes/.test(await resume(pa)) && /3 manches, réglées par Alice/.test(await texte(pb)), "l'hôte choisit 3 manches de 60 secondes : tout le monde le voit");
    await pa.screenshot({ path: path.join(CAPT, "bac_2_salon_hote.png"), fullPage: true });
    await pb.screenshot({ path: path.join(CAPT, "bac_2_salon_invite.png"), fullPage: true });

    console.log("3b. Personne ne démarre sans les autres ; bouton de lancement flottant");
    const membres = async () => Object.fromEntries((await db()).bac_membres.filter(x => x.salon === CODE).map(x => [x.pseudo, !!x.pret]));
    await pa.locator("#bac-choix-duree").scrollIntoViewIfNeeded();
    await pa.waitForSelector("#bac-flottant:not(.hidden)", { timeout: 4000 });
    const flot = await pa.evaluate(() => { const b = document.querySelector("#bac-flottant-btn").getBoundingClientRect(), v = document.querySelector("#bac-lancer").getBoundingClientRect(), n = document.querySelector("#nav-bas").getBoundingClientRect();
      return { dansEcran: b.top >= 0 && b.bottom <= n.top + 1 && b.left >= 0 && b.right <= innerWidth, vraiHorsVue: v.bottom < 0 || v.top > innerHeight, texte: document.querySelector("#bac-flottant-btn").innerText, haut: b.height }; });
    ok(flot.dansEcran && flot.vraiHorsVue && /Lancer la partie/i.test(flot.texte) && flot.haut >= 44, "descendu aux réglages (manches, durée) : un bouton « Lancer la partie » flotte en bas de l'écran, au-dessus de la barre");
    await pa.screenshot({ path: path.join(CAPT, "bac_2d_bouton_flottant.png") });
    await pa.locator("#bac-lancer").scrollIntoViewIfNeeded(); await pa.waitForSelector("#bac-flottant.hidden", { state: "attached", timeout: 4000 });
    ok(await pa.locator("#bac-flottant").isHidden(), "le vrai bouton revenu à l'écran, le bouton flottant s'efface");
    await pb.locator("#bac-plus").scrollIntoViewIfNeeded(); await pb.evaluate(() => scrollTo(0, document.body.scrollHeight));
    await pb.waitForSelector("#bac-flottant:not(.hidden)", { timeout: 4000 });
    ok(/Je suis prêt/i.test(await pb.locator("#bac-flottant-btn").innerText()), "chez l'invité, le bouton flottant dit « Je suis prêt »");
    await pa.locator("#bac-choix-duree").scrollIntoViewIfNeeded(); await pa.waitForSelector("#bac-flottant:not(.hidden)");
    await pa.click("#bac-flottant-btn");
    await pa.waitForSelector("#bac-pas-pret");
    const seule = await rpc("b_lancer", { p_code: CODE, p_joueur: jAlice, p_categories: COLS.map(id => ({ id, nom: nomDe(id) })), p_lettres: "ABC", p_duree: 60 });
    ok(/Tu es prêt/.test(await texte(pa)) && /En attente de Bob et Chloé/.test(await texte(pa)) && (await pa.locator("#bac-flottant").count()) === 0 && (await db()).bac_manches.length === 0 && !seule.ok && seule.raison === "pas_prets",
      "l'hôte touche « Lancer la partie » : rien ne démarre, « En attente de Bob et Chloé » (le serveur refuse aussi un lancement forcé)");
    await pb.waitForFunction(() => /prêt ✓/.test((document.querySelector('#ecran-bac .joueur[data-pseudo="Alice"]') || {}).innerText || ""));
    await pb.click("#bac-flottant-btn"); await pb.waitForSelector("#bac-pas-pret");
    await pa.waitForFunction(() => /En attente de Chloé\./.test(document.querySelector("#ecran-bac").innerText));
    ok(/Tu es prêt/.test(await texte(pb)) && /En attente de Chloé/.test(await texte(pb)) && /prêt ✓/.test(await pa.locator('#ecran-bac .joueur[data-pseudo="Bob"]').innerText()) && (await db()).bac_manches.length === 0, "Bob est prêt : on attend encore Chloé, toujours aucune manche");
    await pa.evaluate(() => scrollTo(0, 0)); await pa.screenshot({ path: path.join(CAPT, "bac_2e_attente_prets.png"), fullPage: true });
    await pb.click("#bac-pas-pret"); await pb.waitForSelector("#bac-pret");
    ok((await membres()).Bob === false && (await membres()).Alice === true, "« Annuler » : Bob n'est plus prêt");
    await pb.click("#bac-pret"); await pb.waitForSelector("#bac-pas-pret");
    await pa.waitForTimeout(2200);
    ok((await db()).bac_manches.length === 0, "deux joueurs prêts sur trois : la partie ne démarre pas sans Chloé");
    await pc.click("#bac-pret");
    await pa.waitForSelector("#bac-compte", { timeout: 8000 });
    ok((await db()).bac_manches.length === 1 && Object.values(await membres()).every(x => x === false), "Chloé est prête à son tour : la partie démarre toute seule, chez tout le monde");
    await fetch(`${BASE}/__test/bac_lettre?code=${CODE}&lettre=B`);
    const m1 = (await db()).bac_manches[0], partie1 = (await salon()).partie;
    ok(m1.categories.map(c => c.id).join() === COLS.join() && m1.duree_s === 60 && partie1.nb === 3 && partie1.debut === 1 && partie1.lettres === "ABCFLMNPRSTV",
      "manche 1 : exactement les 5 colonnes choisies, 60 secondes, partie de 3 manches, lettres jouables avec ces colonnes (" + partie1.lettres + ")");
    await pb.waitForSelector("#bac-roulette"); await pc.waitForSelector("#bac-roulette");
    ok(/Manche 1 sur 3/.test(await texte(pb)) && await pb.locator("#nav-bas").isHidden() && (await pb.locator(".roul-cases i").count()) === BANQUE.lettres.length && (await pb.locator(".roul-cases i.grise").count()) === 0
      && (await pb.locator(".roul-lettre.pose").count()) === 0 && !/lettre B/i.test(await texte(pb)), `« Manche 1 sur 3 », tirage de la lettre : les ${BANQUE.lettres.length} lettres défilent, aucune n'est barrée, la lettre tirée n'est pas encore annoncée, la barre du bas s'efface`);
    const vues = new Set(); for (let i = 0; i < 12; i++) { vues.add((await pb.locator("#bac-roulette-lettre").innerText()).trim()); await pb.waitForTimeout(60); }
    ok(vues.size >= 3, `la lumière court de lettre en lettre (${[...vues].join(" ")})`);
    await pb.screenshot({ path: path.join(CAPT, "bac_2b_tirage.png"), fullPage: true });
    const e0 = await rpc("b_etat", { p_code: CODE, p_joueur: "espion" });
    ok(e0.manche.phase === "compte_a_rebours" && e0.manche.lettre === "B" && e0.manche.categories === undefined && e0.manche.mes_reponses === undefined && e0.partie.manche === 1 && e0.partie.nb === 3 && !e0.partie.finie, "pendant le tirage, le serveur donne la lettre (pour l'animation) mais pas encore les colonnes");
    const poses = await Promise.all([pa, pb, pc].map(async p => { await p.waitForSelector(".roul-lettre.pose", { timeout: 8000 }); return Date.now(); }));
    const grandes = await Promise.all([pa, pb, pc].map(p => p.locator("#bac-roulette-lettre").innerText()));
    ok(grandes.every(x => x.trim() === "B") && (await pb.locator('.roul-cases i.tiree').getAttribute("data-l")) === "B" && /C'est la lettre B/.test(await texte(pb)) && (await pb.locator("#bac-r0").count()) === 0,
      "la lumière s'arrête sur la case B chez les 3 joueurs, la lettre se pose en grand avant le départ");
    ok(Math.max(...poses) - Math.min(...poses) < 1000, `les 3 téléphones s'arrêtent au même moment (écart ${Math.max(...poses) - Math.min(...poses)} ms)`);
    await pb.screenshot({ path: path.join(CAPT, "bac_2c_lettre_tiree.png"), fullPage: true });
    await Promise.all([pa, pb, pc].map(p => p.waitForSelector("#bac-r0", { timeout: 9000 })));
    ok((await pa.locator("#bac-lettre").innerText()).trim() === "B" && (await pa.locator(".bac-cat").allInnerTexts()).join("|") === "Ville|Couleur ou nuance|Moyen de transport|Vêtement ou accessoire|Qualité ou défaut" && /manche 1 sur 3/i.test(await texte(pa)), "la lettre et les 5 colonnes choisies s'affichent chez tout le monde au même moment");

    console.log("4. Saisie, aide à la lettre, STOP");
    await pa.fill("#bac-r0", "B");
    const seulB = await pa.evaluate(() => { const i = document.querySelector("#bac-r0"); return { ok: i.classList.contains("ok"), non: i.classList.contains("non"), marque: document.querySelector("#bac-e0").textContent, stop: document.querySelector("#bac-stop").disabled }; });
    await pa.locator("#bac-r1").focus();
    await pa.waitForFunction(() => /Une lettre seule ne compte pas/.test(document.querySelector("#bac-aide").textContent), null, { timeout: 3000 });
    ok(!seulB.ok && !seulB.non && seulB.marque === "" && seulB.stop, "la lettre « B » toute seule n'est pas un mot : ni ✓ ni ✗, STOP impossible, rappel « Une lettre seule ne compte pas »");
    await pb.fill("#bac-r1", "Bleus"); await pb.fill("#bac-r4", "Gentil");
    ok(await pb.locator("#bac-r1").evaluate(e => e.classList.contains("ok")) && await pb.locator("#bac-r4").evaluate(e => e.classList.contains("non")) && /ne commence pas par B/.test(await texte(pb)), "aide : ✓ pour un mot en B, ✗ pour « Gentil »");
    await pb.waitForTimeout(2300); // plusieurs rafraîchissements passent pendant qu'on écrit
    ok((await pb.inputValue("#bac-r1")) === "Bleus" && (await pb.inputValue("#bac-r4")) === "Gentil", "les mises à jour du salon n'effacent pas ce qui est en cours de saisie");
    await pb.fill("#bac-r0", "Brest"); await pb.fill("#bac-r2", "Le brise-glace");
    ok(await pb.locator("#bac-r2").evaluate(e => e.classList.contains("ok")) && await pb.locator("#bac-stop").isDisabled(), "« Le brise-glace » compte pour B (article ignoré) ; STOP impossible tant qu'une case est vide ou fausse");
    await remplir(pc, ["brest", "Bordeaux", "Bicyclette", "Bijoux", "Bavard"]);
    await pa.screenshot({ path: path.join(CAPT, "bac_3_saisie_vide.png") });
    await remplir(pa, ["Bayonne", "Bleu", "Banane", "Bermuda", "Bienveillant"]);
    ok(!(await pa.locator("#bac-stop").isDisabled()) && /dis STOP/.test(await texte(pa)), "5 cases remplies avec la bonne lettre : STOP disponible");
    await pa.screenshot({ path: path.join(CAPT, "bac_3_saisie.png") });
    await pb.waitForTimeout(1200); // la copie de Bob part au fil de l'eau
    const avantStop = (await db()).bac_reponses.find(r => r.reponses[2] === "Le brise-glace");
    ok(!!avantStop && avantStop.reponses[1] === "Bleus", "la copie est sauvegardée au fil de la saisie (avant le STOP)");
    const triche = await rpc("b_repondre", { p_code: CODE, p_joueur: avantStop.joueur, p_numero: 1, p_reponses: avantStop.reponses, p_stop: true });
    ok(triche.ok && !triche.stop && !(await db()).bac_manches[0].stop_par, "STOP refusé par le serveur si la copie n'est pas complète");
    await pa.click("#bac-stop");
    await pb.waitForFunction(() => /STOP ! Alice a tout rempli/.test(document.querySelector("#bac-stop-msg").textContent), null, { timeout: 4000 });
    ok(true, "STOP d'Alice annoncé aux autres, avec le temps restant");
    await Promise.all([pa, pb, pc].map(p => p.waitForSelector("#bac-resultats", { timeout: 12000 })));
    const d2 = await db();
    ok(d2.bac_manches[0].stop_par && d2.bac_manches[0].close_le && d2.bac_reponses.length === 3 && d2.bac_reponses.every(r => r.reponses.length === 5), "3 secondes après le STOP, les 3 copies sont ramassées et les résultats s'affichent tout de suite (aucune étape de notation)");

    console.log("5. Points automatiques : 2 seul, 1 en double");
    const points = async () => { const d = await db(); return Object.fromEntries(d.bac_reponses.filter(r => r.manche === 1).map(r => [d.bac_membres.find(m => m.joueur === r.joueur).pseudo, r])); };
    let pts = await points();
    ok(JSON.stringify(pts.Alice.points) === "[2,1,2,2,2]" && pts.Alice.total === 9, "Alice : Bayonne 2 (seule) + Bleu 1 (Bob a « Bleus », le même mot au pluriel) + Banane 2 + Bermuda 2 + Bienveillant 2 = 9");
    ok(JSON.stringify(pts.Bob.points) === "[1,1,2,0,0]" && pts.Bob.total === 4, "Bob : Brest 1 (« brest » chez Chloé) + Bleus 1 + Le brise-glace 2 + case vide 0 + « Gentil » 0 (ne commence pas par B) = 4");
    ok(JSON.stringify(pts["Chloé"].points) === "[1,2,2,2,2]" && pts["Chloé"].total === 9, "Chloé : brest 1 + Bordeaux 2 + Bicyclette 2 + Bijoux 2 + Bavard 2 = 9");
    const tp = (await texte(pa)).replace(/\n/g, " ");
    ok(/Manche 1 sur 3 · lettre B/.test(tp) && /Alice \(toi\)\s*\+9 pts/.test(tp) && /Bob\s*\+4 pts/.test(tp) && /Classement de la partie/.test(tp) && await pa.locator("#nav-bas").isVisible(), "résultats de la manche et classement de la partie affichés ; la barre du bas revient");
    ok(/même mot que « Bleus »/.test(tp) && /même mot que « Bleu »/.test(tp) && !/même mot que « brest »/i.test(tp), "« Bleu » et « Bleus » : l'écran dit avec quel mot la réponse a été rapprochée ; « Brest / brest » reste « même réponse qu'un autre joueur »");
    // Personnages des joueurs (21/12/2026) : chaque ligne d'un classement montre le personnage du joueur, ou l'initiale de son pseudo s'il n'en a pas (visiteur).
    const lignesAv = await pa.$$eval("#ecran-bac .classement tr", trs => trs.map(t => ({ dessin: t.querySelectorAll(".nom-av .avatar-svg").length, initiale: t.querySelectorAll(".nom-av .av-initiale").length })));
    ok(lignesAv.length >= 4 && lignesAv.every(l => l.dessin + l.initiale === 1) && lignesAv.some(l => l.dessin === 1), "classements de la manche et de la partie : un personnage (ou une initiale) devant chaque pseudo, " + lignesAv.length + " lignes");
    ok(await pa.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "les classements avec personnages ne débordent pas");
    ok((await pa.locator(".bac-notes").count()) === 0 && (await pa.locator("#bac-pret").count()) === 0 && (await pa.locator("#bac-clore").count()) === 0 && !/très bien|J'ai fini de noter|Note les réponses/i.test(tp), "plus aucune notation : ni boutons 1, 2, 3, ni « J'ai fini de noter »");
    ok(/2 pts\s*tu es le seul/.test(tp) && /1 pt\s*un autre joueur a le même mot/.test(tp) && /Touche-la/.test(tp) && /s'il y a 2 joueurs \(sur 2 autres\) à la toucher/.test(tp), "légende : 2 points seul, 1 point en double, et « touche-la » pour contester une réponse fausse");
    ok(await pa.locator("#bac-detail").evaluate(e => e.open) && /Bob/i.test(await pa.locator("#bac-detail").innerText()) && /Chloé/i.test(await pa.locator("#bac-detail").innerText()) && /même réponse qu'un autre joueur/.test(tp) && /ne commence pas par B/.test(tp) && /pas de réponse/.test(tp),
      "toutes les réponses sont affichées d'office, avec les noms ; doubles, hors lettre et cases vides signalés");
    ok((await pa.locator("#bac-detail button.mot").count()) === 9 && (await pa.locator("#bac-detail li.moi button").count()) === 0, "Alice peut toucher les 9 réponses des autres (pas les siennes, pas la case vide)");
    const s0 = Number(await pb.locator("#bac-suite").innerText());
    ok(s0 > 15 && s0 <= 30 && /Manche 2 sur 3/.test(await pb.locator("#bac-suite-box").innerText()) && /démarre toute seule/.test(await pb.locator("#bac-suite-box").innerText()) && (await pb.locator("#bac-lancer").count()) === 0
      && /Lancer tout de suite/.test(await pa.locator("#bac-lancer").innerText()), `compte à rebours vers la manche 2 chez tout le monde (${s0} s) ; seul l'hôte peut la lancer tout de suite`);
    ok((await pa.locator("#bac-themes").count()) === 0 && (await pa.locator("#bac-manche").count()) === 0 && await pa.evaluate((code) => { const b = document.querySelector("#bac-codebox"); return b.classList.contains("petit") && document.querySelector("#bac-code").textContent === code && !document.querySelector("#bac-copier-code"); }, CODE),
      "pendant la partie, on ne change plus les colonnes ; le code du salon reste affiché en haut, en plus petit");
    await fetch(`${BASE}/__test/bac_suite?code=${CODE}&dans=300000`);   // le test prend son temps : la manche 2 est repoussée de 5 minutes
    await pa.waitForFunction(() => Number(document.querySelector("#bac-suite").innerText) > 100);
    await pa.screenshot({ path: path.join(CAPT, "bac_5_resultats.png"), fullPage: true });

    console.log("6. Les joueurs contestent ou accordent une réponse en la touchant");
    const ligne = (p, cat, mot) => p.locator("#bac-detail .bac-vote").nth(cat).locator(`li:has(button.mot:text-is("${mot}"))`).first();
    const toucher = async (p, cat, mot, classe) => { await ligne(p, cat, mot).locator("button.mot").click();
      await p.waitForFunction(([c, m, k]) => { const li = [...document.querySelectorAll("#bac-detail .bac-vote")[c].querySelectorAll("li")].find(x => (x.querySelector("button.mot") || {}).textContent === m);
        return !!li && !li.querySelector("button.mot").disabled && (k ? li.classList.contains(k) : !li.classList.contains("conteste-moi") && !li.classList.contains("accorde-moi")); }, [cat, mot, classe]); };
    const attendre = (p, motif) => p.waitForFunction((m) => new RegExp(m).test(document.querySelector("#ecran-bac").innerText.replace(/\n/g, " ")), motif, { timeout: 6000 });
    const jeton = (manche, joueur, cat) => require("crypto").createHash("md5").update(`${manche}:${joueur}:${cat}`, "utf8").digest("hex").slice(0, 12);
    await toucher(pb, 2, "Banane", "conteste-moi");
    await attendre(pa, "contestée par 1 joueur sur 2");
    pts = await points();
    ok(pts.Alice.total === 9 && /Tu la contestes : touche le mot pour annuler/.test(await ligne(pb, 2, "Banane").innerText()) && /2 pts/.test(await pa.locator("#bac-detail .bac-vote").nth(2).locator("li.moi").innerText()),
      "Bob touche « Banane » (pas un moyen de transport) : 1 contestation sur 2 autres joueurs, la réponse compte encore");
    await toucher(pc, 2, "Banane", "conteste-moi");
    await attendre(pa, "refusée par les joueurs"); await attendre(pa, "Alice \\(toi\\)\\s*\\+7 pts");
    pts = await points();
    ok(JSON.stringify(pts.Alice.points) === "[2,1,0,2,2]" && pts.Alice.total === 7 && /0 pt/.test(await pa.locator("#bac-detail .bac-vote").nth(2).locator("li.moi").innerText()), "Chloé la touche aussi : 2 sur 2, « Banane » tombe à 0 et le total d'Alice passe de 9 à 7, en direct");
    await toucher(pa, 0, "Brest", "conteste-moi"); await toucher(pa, 0, "Brest", "");
    ok((await db()).bac_votes.length === 2 && (await points()).Bob.total === 4, "retoucher le mot annule : Alice conteste « Brest » puis se ravise (2 contestations enregistrées, pas 3)");
    await toucher(pa, 4, "Gentil", "accorde-moi");
    await attendre(pb, "ne commence pas par B · 1 accord sur 2");
    ok(/0 pt/.test(await pb.locator("#bac-detail .bac-vote").nth(4).locator("li.moi").innerText()) && /Tu l'accordes/.test(await ligne(pa, 4, "Gentil").innerText()), "Alice accorde « Gentil » (hors lettre) : 1 accord sur 2, pas assez pour compter");
    await toucher(pc, 4, "Gentil", "accorde-moi");
    await attendre(pb, "accordée par les joueurs"); await attendre(pb, "Bob \\(toi\\)\\s*\\+6 pts");
    pts = await points();
    ok(JSON.stringify(pts.Bob.points) === "[1,1,2,0,2]" && pts.Bob.total === 6, "Chloé l'accorde aussi : « Gentil » compte, 2 points de plus pour Bob (4 → 6)");
    const dv = await db(), joueurDe = ps => dv.bac_membres.find(x => x.pseudo === ps).joueur, V = (j, cible, cat, note, jet) => rpc("b_voter", { p_code: CODE, p_joueur: j, p_numero: 1, p_jeton: jet || jeton(1, joueurDe(cible), cat), p_note: note });
    const auto = await V(joueurDe("Bob"), "Bob", 0, 0), intrus = await V("espion", "Alice", 0, 0), hors = await V(joueurDe("Alice"), "Bob", 0, 9), faux = await V(joueurDe("Alice"), "Bob", 0, 0, "000000000000");
    ok(!auto.ok && auto.raison === "cible" && !intrus.ok && intrus.raison === "pas_joueur" && !hors.ok && hors.raison === "note" && !faux.ok && faux.raison === "cible" && (await db()).bac_votes.length === 4, "le serveur refuse qu'on touche sa propre réponse, le geste d'un non-joueur, une valeur invalide et un jeton inconnu");
    const esp = await rpc("b_etat", { p_code: CODE, p_joueur: "espion" });
    ok(esp.manche.contestable === false && esp.general.slice(0, 3).map(x => `${x.pseudo} ${x.points} ${x.victoires}`).join(", ") === "Chloé 9 1, Alice 7 0, Bob 6 0" && !JSON.stringify(esp).includes(joueurDe("Alice")) && !JSON.stringify(esp).includes(joueurDe("Bob")),
      "classement de la partie recalculé (Chloé 9, Alice 7, Bob 6) ; l'état du salon ne contient aucun identifiant d'appareil");
    await pb.screenshot({ path: path.join(CAPT, "bac_5b_contestation.png"), fullPage: true });

    console.log("7. La manche suivante part toute seule ; retardataire ; fin de partie");
    await fetch(`${BASE}/__test/bac_suite?code=${CODE}&dans=1500`);
    await Promise.all([pa, pb, pc].map(p => p.waitForSelector("#bac-roulette", { timeout: 8000 })));
    const m2 = (await db()).bac_manches[1];
    ok((await db()).bac_manches.length === 2 && m2.lettre !== "B" && m2.categories.map(c => c.id).join() === COLS.join() && m2.duree_s === 60 && /Manche 2 sur 3/.test(await texte(pc)),
      `à la fin du compte à rebours, la manche 2 démarre chez les 3 joueurs sans que personne ne touche rien : mêmes colonnes, autre lettre (${m2.lettre})`);
    ok((await pa.locator(".roul-cases i.grise").count()) === 1 && (await pa.locator(".roul-cases i.grise").getAttribute("data-l")) === "B" && /déjà tombées dans ce salon/.test(await texte(pa)), "tirage de la manche 2 : la lettre B, déjà tombée, est barrée");
    const tard = await V(joueurDe("Bob"), "Alice", 0, 0);
    ok(!tard.ok && tard.raison === "trop_tard", "la manche 1 ne peut plus être contestée une fois la manche 2 lancée");
    await pa.waitForSelector(".roul-lettre.pose", { timeout: 8000 });
    ok((await pa.locator("#bac-roulette-lettre").innerText()).trim() === m2.lettre && (await pa.locator(".roul-cases i.tiree").getAttribute("data-l")) === m2.lettre, `la roulette s'arrête sur ${m2.lettre}`);
    const { page: pd } = await nouveau();
    await pd.goto(`${BASE}/?bac=${CODE}`); await pd.waitForSelector("#bac-form-rejoindre");
    await pd.fill("#bac-champ-pseudo", "Dan"); await pd.click("#bac-form-rejoindre button[type=submit]");
    await pd.waitForFunction(() => /tu joueras la suivante/.test(document.querySelector("#ecran-bac").innerText));
    ok(true, "arrivé pendant la manche : « tu joueras la suivante »");
    await Promise.all([pa, pb, pc].map(p => p.waitForSelector("#bac-r0", { timeout: 9000 })));
    const l2 = m2.lettre;
    await pa.fill("#bac-r0", l2 + "aaa"); await pb.fill("#bac-r0", "Kiwi"); await pc.fill("#bac-r0", l2); await pa.waitForTimeout(1300);   // « Kiwi » : aucune manche ne se joue avec K
    await fetch(`${BASE}/__test/bac_fin?code=${CODE}&dans=600`);
    await Promise.all([pa, pb, pc].map(p => p.waitForSelector("#bac-resultats", { timeout: 12000 })));
    ok(await pa.locator("#bac-r0").count() === 0 && /Manche 2 sur 3/.test(await texte(pa)) && /Aaa/i.test(await texte(pa)) && /Manche 3 sur 3/.test(await pa.locator("#bac-suite-box").innerText()), "temps écoulé : les copies sont ramassées telles quelles, les résultats s'affichent, la manche 3 est annoncée");
    const m2c = (await db()).bac_reponses.filter(r => r.manche === m2.id).map(r => r.total).sort().join();
    ok(/une lettre seule, pas un mot/.test(await texte(pa)) && m2c === "0,0,2", `Chloé n'a écrit que « ${l2} » : « une lettre seule, pas un mot », 0 point (totaux de la manche : ${m2c})`);
    // Le retardataire ne joue pas la manche : il n'a pas de chrono local et relit le salon toutes les secondes.
    const vuParDan = await pd.waitForSelector("#bac-resultats", { timeout: 5000 }).then(() => true, () => false);
    ok(vuParDan && /aaa/i.test(await texte(pd)) && (await pd.locator("button.mot").count()) === 0 && !/Touche-la/.test(await texte(pd)), "le retardataire voit les réponses de la manche, sans pouvoir les contester (écran à jour en moins de 5 s)");
    await pa.click("#bac-lancer");
    await Promise.all([pa, pb, pc, pd].map(p => p.waitForSelector("#bac-roulette", { timeout: 8000 })));
    const m3 = (await db()).bac_manches[2];
    ok((await db()).bac_manches.length === 3 && ![m2.lettre, "B"].includes(m3.lettre) && /Manche 3 sur 3/.test(await texte(pd)), `l'hôte n'attend pas : « Lancer tout de suite » démarre la manche 3 (lettre ${m3.lettre}), le retardataire la joue`);
    await Promise.all([pa, pb, pc, pd].map(p => p.waitForSelector("#bac-r0", { timeout: 12000 })));
    const l3 = m3.lettre;
    await pa.fill("#bac-r0", l3 + "bbb"); await pd.fill("#bac-r0", l3 + "bbb"); await pb.fill("#bac-r0", l3 + "ccc"); await pa.waitForTimeout(1300);
    await fetch(`${BASE}/__test/bac_fin?code=${CODE}&dans=600`);
    await Promise.all([pa, pb, pc, pd].map(p => p.waitForSelector("#bac-fin", { timeout: 12000 })));
    const fin = await rpc("b_etat", { p_code: CODE, p_joueur: "espion" });
    ok(fin.partie.finie && fin.partie.manche === 3 && fin.manche.suite_le === null && fin.general.map(x => `${x.pseudo} ${x.points} ${x.victoires}`).join(", ") === "Alice 10 1, Chloé 9 1, Bob 8 1, Dan 1 0",
      "après la 3e manche, la partie est finie : Alice 10 (7 + 2 + 1), Chloé 9, Bob 8 (6 + 0 + 2), Dan 1 (même mot qu'Alice)");
    ok(/Partie terminée/.test(await texte(pa)) && /Tu gagnes la partie avec 10 pts/.test(await texte(pa)) && /Alice gagne la partie avec 10 pts/.test(await texte(pb)) && (await pb.locator("#bac-suite").count()) === 0
      && /^Rejouer$/.test(await pa.locator("#bac-lancer").innerText()) && (await pa.locator("#bac-themes").count()) === 1 && (await pc.locator("#bac-pret").count()) === 1, "« Partie terminée », le gagnant est annoncé, plus de compte à rebours ; l'hôte peut rejouer et les colonnes redeviennent modifiables");
    ok((await Promise.all([pa, pb, pc, pd].map(p => p.waitForSelector("#dlg-podium[open]", { timeout: 6000 }).then(() => p.locator("#podium .marche.p1").getAttribute("data-pseudo"), () => null)))).every(x => x === "Alice"), "le podium s'ouvre chez les 4 joueurs, Alice sur la première marche");
    for (const p of [pa, pb, pc, pd]) await p.click("#podium-fermer");
    ok(await pc.locator("#bac-fin [data-decouvrir]").isVisible() && await pa.locator("[data-decouvrir]").count() === 0, "fin de partie : le visiteur, et lui seul, peut « Découvrir les autres jeux »"); await pc.screenshot({ path: path.join(CAPT, "bac_visiteur_fin.png"), fullPage: true });
    await pa.screenshot({ path: path.join(CAPT, "bac_7_fin_partie.png"), fullPage: true });
    await fetch(`${BASE}/__test/bac_suite?code=${CODE}&dans=0`); await pa.waitForTimeout(3200);
    ok((await db()).bac_manches.length === 3, "aucune 4e manche ne part toute seule après la fin de la partie");
    for (const p of [pb, pc, pd]) { await p.click("#bac-pret"); await p.waitForSelector("#bac-pas-pret"); }
    ok((await db()).bac_manches.length === 3, "rejouer : les 3 invités sont prêts, mais rien ne part tant que l'hôte n'a pas lancé");
    await pa.click("#bac-lancer"); await Promise.all([pa, pb].map(p => p.waitForSelector("#bac-roulette", { timeout: 8000 })));
    const s4 = await salon(), e4 = await rpc("b_etat", { p_code: CODE, p_joueur: "espion" });
    ok(s4.partie.debut === 4 && s4.partie.nb === 3 && e4.partie.manche === 1 && e4.general.every(x => x.points === 0 && x.manches === 0) && e4.manches_jouees === 0 && /Manche 1 sur 3/.test(await texte(pb)),
      "« Rejouer » : nouvelle partie de 3 manches avec les mêmes colonnes, le classement repart de zéro");
    await Promise.all([pa, pb].map(p => p.waitForSelector("#bac-r0", { timeout: 12000 })));
    await fetch(`${BASE}/__test/bac_fin?code=${CODE}&dans=300`);
    await Promise.all([pa, pb].map(p => p.waitForSelector("#bac-resultats", { timeout: 12000 })));
    await fetch(`${BASE}/__test/bac_suite?code=${CODE}&dans=500000`);   // la suite du test ne joue plus : la manche suivante est repoussée
    ok(/4\/6 joueurs · 1 manche jouée sur 3/.test(await texte(pa)), "en-tête du salon : 4 joueurs, 1 manche jouée sur 3");

    console.log("8. Navigation");
    await pb.goBack(); await pb.waitForSelector("#bac-creer");
    ok(/Mes salons/.test(await texte(pb)) && /Les cousins/.test(await texte(pb)), "retour arrière depuis le salon : accueil du petit bac, salon mémorisé");
    await pb.click('[data-salon]'); await pb.waitForSelector("#bac-resultats");
    ok(/Les cousins/.test(await texte(pb)), "« Mes salons » rouvre le salon sans redemander le pseudo");
    await pb.goBack(); await pb.waitForSelector("#bac-creer"); await pb.goBack(); await pb.waitForSelector("#amis-creer-btn");
    ok(await pb.locator('#nav-bas [data-ecran="amis"][aria-current=page]').count() === 1 && /Les cousins/.test(await pb.locator("#amis-parties").innerText()) && /Petit bac/.test(await pb.locator("#amis-parties").innerText()), "second retour : onglet Amis, « Mes parties » rappelle le salon");

    console.log("9. Entraînement solo");
    await pb.click('#nav-bas [data-ecran="accueil"]'); await pb.click("#btn-bac"); await pb.click("#bac-solo"); await pb.waitForSelector("#bac-roulette");
    ok((await pb.locator("#bac-r0").count()) === 0 && (await pb.locator(".roul-cases i.grise").count()) === 0 && (await pb.locator("#bac-themes").count()) === 0 && await pb.locator("#nav-bas").isHidden(), "solo : la lettre est tirée à la roulette avant le chrono, sans colonne à choisir");
    await pb.waitForSelector(".roul-lettre.pose"); const lr = (await pb.locator("#bac-roulette-lettre").innerText()).trim();
    await pb.waitForSelector("#bac-r0");
    const ls = (await pb.locator("#bac-lettre").innerText()).trim();
    ok(/^[A-Z]$/.test(ls) && ls === lr && /J'ai fini/.test(await pb.locator("#bac-stop").innerText()) && Number(await pb.locator("#bac-reste").innerText()) >= 58, "solo : la lettre de la roulette, 5 catégories, 60 secondes qui ne partent qu'après le tirage");
    await remplir(pb, [ls + "aa", ls + "bb", "", "zzz" + (ls === "Z" ? "" : ""), ls + "cc"]);
    await pb.click("#bac-stop"); await pb.waitForSelector("#bac-rejouer");
    ok(new RegExp(`${ls === "Z" ? 4 : 3}/5 avec la lettre ${ls}`).test(await texte(pb)) && /personne ne valide/.test(await texte(pb)), "solo : score = réponses qui commencent par la lettre, sans validation");
    ok((await pb.locator("#ecran-bac .actions-fin button").allInnerTexts()).map(t => t.trim()).join(" | ") === "Rejouer | Jouer à plusieurs | Autres jeux", "fin de l'entraînement : rejouer, jouer à plusieurs, ou les autres jeux");
    await pb.screenshot({ path: path.join(CAPT, "bac_6_solo.png"), fullPage: true });
    const tirees = [ls];
    for (let i = 0; i < 3; i++) { // on rejoue : la lettre change à chaque partie, les précédentes sont barrées (même si la partie est abandonnée)
      if (i === 1) { await pb.goBack(); await pb.click("#quitter-oui"); await pb.waitForSelector("#amis-creer-btn:visible, #btn-bac:visible"); if (await pb.locator("#amis-creer-btn:visible").count()) await pb.locator("#amis-creer-btn").click(); await pb.locator("#jeu-bac-btn:visible, #btn-bac:visible").first().click(); await pb.click("#bac-solo"); } else await pb.click("#bac-rejouer");
      await pb.waitForSelector("#bac-roulette");
      const barrees = await pb.locator(".roul-cases i.grise").evaluateAll(xs => xs.map(x => x.dataset.l).join(""));
      await pb.waitForSelector(".roul-lettre.pose"); const l = (await pb.locator("#bac-roulette-lettre").innerText()).trim();
      ok(!tirees.includes(l) && barrees === tirees.slice().sort().join(""), `solo, partie ${i + 2} : lettres barrées ${barrees}, nouvelle lettre ${l}`);
      tirees.push(l);
      if (i === 0) continue; // partie abandonnée pendant le tirage : on revient à l'accueil du petit bac au tour suivant
      await pb.waitForSelector("#bac-r0"); await pb.click("#bac-stop"); await pb.waitForSelector("#bac-rejouer");
    }

    console.log("10. Mesures du test non contaminées");
    const d5 = await db();
    const mini = d5.evenements.filter(e => e.type === "minijeu" && e.donnees.jeu === "bac");
    ok(["ouverture", "salon_cree", "partie_lancee", "manche_lancee", "manche_jouee", "salon_rejoint", "solo_debut", "solo_fin"].every(a => mini.some(e => e.donnees.action === a)), "traces « minijeu » du bac : " + [...new Set(mini.map(e => e.donnees.action))].join(", "));
    ok(mini.every(e => [A, B].includes(e.participant_id)) && !JSON.stringify(mini).match(/Bleu|Banane|Brest|Bayonne|Alice|Bob/), "seuls les participants laissent des traces ; elles ne contiennent ni réponses ni pseudos");
    ok(!d5.evenements.some(e => ["debut", "essai", "fin", "defi", "entrainement"].includes(e.type)), "aucun événement de la grille du jour, du Défi ou de l'entraînement");
    const xp = await pa.evaluate(() => Object.keys(localStorage).filter(k => /journal|prog/i.test(k)).map(k => localStorage.getItem(k)).join(""));
    ok(!/bac/i.test(xp), "le petit bac n'écrit rien dans le journal des grilles (son XP est rangée à part)");

    console.log("11. Départ automatique : il faut 2 joueurs en ligne");
    const s2 = await rpc("b_creer", { p_joueur: "appareil-hote", p_pseudo: "Hugo", p_nom: "Duo" }), C2 = s2.code, etat2 = (j) => rpc("b_etat", { p_code: C2, p_joueur: j }), manches2 = async () => (await db()).bac_manches.filter(x => x.salon === C2).length;
    await rpc("b_rejoindre", { p_code: C2, p_joueur: "appareil-ines", p_pseudo: "Inès" });
    await rpc("b_pret", { p_code: C2, p_joueur: "appareil-ines", p_pret: true });
    const l1 = await rpc("b_lancer", { p_code: C2, p_joueur: "appareil-hote", p_categories: ["ville", "pays", "animal"].map(id => ({ id, nom: BANQUE.categories.find(c => c.id === id).nom })), p_lettres: "ABC", p_duree: 60 });
    await fetch(`${BASE}/__test/bac_fin?code=${C2}&dans=-4000`);
    const apres = await etat2("appareil-hote");
    ok(s2.ok && l1.ok && l1.manches === 5 && apres.manche.phase === "terminee" && apres.partie.nb === 5 && !apres.partie.finie && Math.abs(Date.parse(apres.manche.suite_le) - Date.parse(apres.maintenant) - 30000) < 1500,
      "partie de 5 manches par défaut ; la manche close, la suivante est annoncée 30 secondes plus tard");
    await fetch(`${BASE}/__test/bac_suite?code=${C2}&dans=-100`); await fetch(`${BASE}/__test/bac_absent?code=${C2}`);
    await etat2("appareil-hote"); await etat2("espion-456");
    ok((await manches2()) === 1, "l'heure est passée mais un seul joueur est en ligne : la manche 2 attend (et un inconnu ne déclenche rien)");
    const e2 = await etat2("appareil-ines");
    ok((await manches2()) === 2 && e2.manche.numero === 2 && e2.manche.phase === "compte_a_rebours" && e2.partie.manche === 2, "dès que le 2e joueur revient, la manche 2 démarre, une seule fois");
    await etat2("appareil-hote"); ok((await manches2()) === 2, "le passage suivant de l'hôte ne crée pas de manche en double");
    await fetch(`${BASE}/__test/bac_fin?code=${C2}&dans=-4000`); await etat2("appareil-hote");
    await fetch(`${BASE}/__test/bac_suite?code=${C2}&dans=-600000`);   // résultats affichés depuis plus de 10 minutes
    await etat2("appareil-ines"); const vieux = await etat2("appareil-hote");
    await rpc("b_pret", { p_code: C2, p_joueur: "appareil-ines", p_pret: true });
    const neuve = await rpc("b_lancer", { p_code: C2, p_joueur: "appareil-hote", p_categories: ["ville", "pays", "animal"].map(id => ({ id, nom: BANQUE.categories.find(c => c.id === id).nom })), p_lettres: "ABC", p_duree: 60 });
    ok((await manches2()) === 3 && vieux.partie.finie && vieux.manche.suite_le === null && neuve.ok && !neuve.suite && neuve.numero === 3 && (await db()).bac_salons.find(x => x.code === C2).partie.debut === 3,
      "partie laissée plus de 10 minutes entre deux manches : elle est abandonnée (aucun départ automatique), l'hôte relance une nouvelle partie");

    console.log("11b. Serveur : prêt obligatoire, et une lettre seule n'est pas un mot");
    const s3 = await rpc("b_creer", { p_joueur: "appareil-jade", p_pseudo: "Jade", p_nom: "Duo 2" }), C3 = s3.code, cats3 = ["ville", "pays", "animal"].map(id => ({ id, nom: BANQUE.categories.find(c => c.id === id).nom }));
    const L3 = () => rpc("b_lancer", { p_code: C3, p_joueur: "appareil-jade", p_categories: cats3, p_lettres: "D", p_duree: 60 });
    await rpc("b_rejoindre", { p_code: C3, p_joueur: "appareil-karl", p_pseudo: "Karl" });
    const sansKarl = await L3(), inconnu3 = await rpc("b_pret", { p_code: C3, p_joueur: "espion-789", p_pret: true });
    const pretKarl = await rpc("b_pret", { p_code: C3, p_joueur: "appareil-karl", p_pret: true });
    const vuPret = (await rpc("b_etat", { p_code: C3, p_joueur: "appareil-jade" })).membres.map(x => `${x.pseudo} ${x.pret}`).join(", ");
    await fetch(`${BASE}/__test/bac_absent?code=${C3}`);
    const absent3 = await L3();                                   // Karl est prêt, mais il n'est plus en ligne
    await rpc("b_etat", { p_code: C3, p_joueur: "appareil-karl" });   // il revient
    const avecKarl = await L3(), apres3 = (await db()).bac_membres.filter(x => x.salon === C3);
    ok(sansKarl.raison === "pas_prets" && inconnu3.raison === "pas_membre" && pretKarl.ok && vuPret === "Jade false, Karl true" && absent3.raison === "pas_prets" && avecKarl.ok && avecKarl.numero === 1 && apres3.every(x => !x.pret),
      "l'hôte ne lance pas tant que l'autre joueur n'est pas prêt, ni s'il est prêt mais absent ; une fois la partie lancée, tout le monde repasse à « pas prêt »");
    await new Promise(r => setTimeout(r, 6300));   // le tirage de la lettre (6 secondes) passe, la saisie s'ouvre
    const m3id = (await db()).bac_manches.find(x => x.salon === C3).id;
    const rJade = await rpc("b_repondre", { p_code: C3, p_joueur: "appareil-jade", p_numero: 1, p_reponses: ["D", "d", "D."], p_stop: true });
    const rKarl = await rpc("b_repondre", { p_code: C3, p_joueur: "appareil-karl", p_numero: 1, p_reponses: ["Dakar", "Danemark", "Dé"], p_stop: true });
    ok(rJade.ok && !rJade.stop && rKarl.ok && rKarl.stop, "STOP refusé avec trois cases « D » ; accepté avec Dakar, Danemark, Dé (2 lettres suffisent)");
    await fetch(`${BASE}/__test/bac_fin?code=${C3}&dans=-4000`);
    const copie3 = async (ps) => (await rpc("b_etat", { p_code: C3, p_joueur: "appareil-karl" })).manche.copies.find(c => c.pseudo === ps);
    const j0 = await copie3("Jade"), k0 = await copie3("Karl");
    ok(j0.total === 0 && j0.reponses.every(r => r.auto === "court" && r.refuse && r.points === 0) && k0.total === 6, "résultats : « D », « d » et « D. » valent 0 (une lettre seule) ; Karl marque 6");
    const accord3 = await rpc("b_voter", { p_code: C3, p_joueur: "appareil-karl", p_numero: 1, p_jeton: jeton(m3id, "appareil-jade", 0), p_note: 1 }), j1 = await copie3("Jade");
    ok(accord3.ok && j1.total === 2 && j1.reponses[0].auto === "court" && !j1.reponses[0].refuse && j1.reponses[0].points === 2, "les joueurs gardent la main : si l'autre joueur l'accorde en la touchant, la réponse compte");

    console.log("12. Salon complet, lien invalide, démo");
    for (const nom of ["Eve", "Fay"]) await rpc("b_rejoindre", { p_code: CODE, p_joueur: "appareil-" + nom, p_pseudo: nom });
    const plein = await rpc("b_rejoindre", { p_code: CODE, p_joueur: "appareil-7", p_pseudo: "Gus" });
    ok(!plein.ok && plein.raison === "complet", "7e joueur refusé par le serveur");
    const { page: pg } = await nouveau();
    await pg.goto(`${BASE}/?bac=${CODE}`); await pg.waitForFunction(() => /complet/.test(document.querySelector("#ecran-bac").innerText));
    ok((await pg.locator("#bac-form-rejoindre").count()) === 0, "salon complet (6 joueurs) : pas de formulaire");
    const { page: px } = await nouveau();
    await px.goto(`${BASE}/?bac=ZZZZZZ`); await px.waitForFunction(() => /Salon introuvable/.test(document.querySelector("#ecran-bac").innerText));
    await px.click("#bac-retour"); await px.waitForSelector("#bac-creer");
    ok(await px.locator("#nav-bas").isHidden(), "lien inconnu : « Salon introuvable », puis accueil du petit bac (toujours sans le reste du jeu)");
    const avant = (await db()).evenements.length;
    const { page: pdm } = await nouveau();
    await pdm.goto(`${BASE}/?demo=1`); await pdm.waitForSelector("#nav-bas:not(.hidden)");
    await pdm.click("#btn-bac"); await pdm.click("#bac-solo"); await pdm.waitForSelector("#bac-r0");
    await pdm.click("#bac-stop"); await pdm.waitForSelector("#bac-rejouer");
    ok(/0\/5/.test(await texte(pdm)) && (await db()).evenements.length === avant, "démo : le petit bac se joue, aucun événement envoyé");

    ok(erreurs.length === 0, "aucune erreur JavaScript " + erreurs.join(" | "));
  } catch (e) { console.error(e); echecs++; }
  finally {
    await browser.close(); srv.kill();
    console.log(echecs ? `${echecs} échec(s)` : "Petit bac : tous les tests passent.");
    process.exit(echecs ? 1 : 0);
  }
})();
