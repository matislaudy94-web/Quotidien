// Tests de bout en bout : l'accueil et le chemin pour retrouver un jeu (node tests/test_accueil.js ; Playwright, Chromium
// en émulation iPhone 13 et petit écran de 320 px). Refonte du 22/12/2026 : niveau en bande basse, une tuile par jeu
// ouvert à place fixe, « Continue à jouer » réduit au jeu mis en avant. Simplification du même jour : trois onglets
// (Accueil, Amis, Progression), un seul bouton « retour » en haut de chaque écran. Voir « L'accueil » et « Navigation » dans le README.
const { chromium, devices } = require("playwright");
const { spawn } = require("child_process");
const path = require("path");
const PORT = 8798, BASE = `http://localhost:${PORT}`;
const G = require(path.join(__dirname, "..", "grilles.json"));
const CAPT = process.env.CAPTURES || path.join(__dirname, "..", "captures_tests");
let echecs = 0;
const ok = (cond, msg) => { console.log((cond ? "  OK   " : "  ÉCHEC ") + msg); if (!cond) echecs++; };
const db = async () => (await fetch(BASE + "/__test/db")).json();
const rpc = async (nom, params) => (await fetch(`${BASE}/rest/v1/rpc/${nom}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) })).json();
// Depuis le 24/12/2026, les jeux sont rangés par catégorie : jeux de mots, de plateau, de cartes, autres jeux.
const CATEGORIES = { mots: ["caches", "bac", "defi", "expression", "intrus", "semblant", "entr"], plateau: ["echecs", "puissance", "chevaux", "dames", "navale"], cartes: ["poker", "szpaki", "cartes", "bataille"], autres: ["quiz", "lieux", "yams", "sudoku", "couleur", "crayon"] };
const ORDRE = Object.values(CATEGORIES).flat();

(async () => {
  const srv = spawn("node", [path.join(__dirname, "serveur_test.js")], { env: { ...process.env, PORT: String(PORT) }, stdio: "inherit" });
  await new Promise(r => setTimeout(r, 800));
  const browser = await chromium.launch();
  const erreurs = [];
  const nouveau = async (device = devices["iPhone 13"]) => {
    const ctx = await browser.newContext({ ...device });
    await ctx.addInitScript(() => { try { localStorage.setItem("quotidien_regles_vues", "true"); localStorage.setItem("quotidien_regles_vues_demo", "true"); } catch (e) {} });
    const page = await ctx.newPage();
    page.on("pageerror", e => erreurs.push(String(e)));
    page.on("console", m => { if (m.type() === "error" && !/401|Failed to load resource/.test(m.text())) erreurs.push(m.text()); });
    return { ctx, page };
  };
  // Tuiles visibles de l'accueil, dans l'ordre de l'écran : la grille les place dans l'ordre de la page (on ne lit pas
  // leur position, qui bouge pendant l'animation d'arrivée).
  const tuiles = (p) => p.evaluate(() => [...document.querySelectorAll('#mini-jeux .mini-jeu[id^="carte-"]')].map(e => e.id.replace("carte-", "")));
  const haut = (p, sel) => p.evaluate((s) => Math.round(document.querySelector(s).getBoundingClientRect().top), sel);
  const bas = (p, sel) => p.evaluate((s) => Math.round(document.querySelector(s).getBoundingClientRect().bottom), sel);
  require("fs").mkdirSync(CAPT, { recursive: true });
  try {
    const cal = {}; G.forEach((g, i) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + i); cal[new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(d)] = g.id; });
    const s = await rpc("a_creer_session", { code: "code-test", p_nom: "Accueil", p_calendrier: cal });
    const [{ id: A }, { id: B }, { id: C }, { id: D }] = await rpc("a_creer_participants", { code: "code-test", p_session: s.id, n: 4 });
    const { page } = await nouveau();

    console.log("1. Nouveau joueur : la grille du jour d'abord, tous les jeux juste dessous");
    await page.goto(`${BASE}/?p=${A}`); await page.waitForSelector("#carte-jour"); await page.waitForTimeout(500);
    ok((await tuiles(page)).join() === ORDRE.join(), "seize tuiles, une par jeu ouvert, dans l'ordre : " + (await tuiles(page)).join(", "));
    ok(await page.locator("#btn-jouer.primary").count() === 1 && await page.locator("#mini-jeux .primary").count() === 0, "le seul bouton vert reste celui de la grille du jour");
    const promesse = (await page.locator("#accueil-promesse").innerText()).replace(/\s+/g, " ");
    ok(promesse === "Chaque jour, trois défis à résoudre. Et plus de 20 jeux, seul ou entre amis.", "nouveau joueur : une phrase dit ce qu'est Quotidien → " + promesse);
    const lignes = await page.$$eval("#carte-defis .cd-ligne:not(.hidden)", l => l.map(x => (x.querySelector(".cd-txt").innerText + " " + x.querySelector(".btn").innerText).replace(/\s+/g, " ").trim()));
    ok(lignes.length === 3 && /^La grille du jour 16 mots, 4 groupes à retrouver Jouer maintenant$/.test(lignes[0]) && /^Le mot mystère (\? ){5,7}Deviner$/.test(lignes[1]) && /^Le sudoku du jour Niveau (moyen|difficile) Jouer$/.test(lignes[2]) && /0\/3/.test(await page.locator("#cd-points").innerText()), "carte « Aujourd'hui », 0/3 : " + lignes.join(" | "));
    const txt = async (id) => (await page.locator("#carte-" + id).innerText()).replace(/\s+/g, " ");
    ok(/Défi express 30 s au chrono/.test(await txt("defi")) && /Petits chevaux Seul ou entre amis/.test(await txt("chevaux")) && /Petit bac 2 à 6 joueurs/.test(await txt("bac")) && /Entraînement 0\/20 réussis/.test(await txt("entr")),
      "chaque tuile dit ce qu'est le jeu, sans faux score (dont les petits chevaux et le petit bac, absents de l'accueil avant)");
    const nav = await haut(page, "#nav-bas");
    // Depuis le 30/12/2026 : une carte pour les trois défis, puis trois jeux pour essayer, tout sur le premier écran.
    ok(await bas(page, "#carte-jour") <= await haut(page, "#carte-mystere") && await bas(page, "#carte-mystere") <= await haut(page, "#defi-sudoku") && await bas(page, "#carte-defis") <= await haut(page, "#mini-jeux") && await haut(page, '[data-debut="puissance"]') < nav - 60,
      "les trois défis dans l'ordre, puis les jeux, visibles dès le premier écran (bas de la carte : " + await bas(page, "#carte-defis") + " px, haut des tuiles : " + await haut(page, '[data-debut="puissance"]') + " px, barre du bas : " + nav + " px)");
    // Le nombre de cases suit le mot : 5, 6 ou 7 lettres, sur un grand comme sur un petit téléphone.
    const vueCases = page.viewportSize(), tenues = [];
    for (const larg of [390, 360, 320]) { await page.setViewportSize({ width: larg, height: 664 }); tenues.push(...await page.evaluate((larg) => [5, 6, 7].map(n => { const z = document.querySelector("#carte-mystere .cd-cases"), avant = [z.innerHTML, z.style.cssText]; z.style.setProperty("--n", n); z.innerHTML = '<span class="my-case vide">?</span>'.repeat(n);
      const c = z.firstChild, d = z.lastChild.getBoundingClientRect(), b = document.querySelector("#btn-mystere").getBoundingClientRect(), r = [larg, n, c.offsetWidth, c.offsetHeight, d.right <= b.left && b.top < d.bottom]; [z.innerHTML, z.style.cssText] = avant; return r; }), larg)); }
    await page.setViewportSize(vueCases);
    ok(tenues.every(([, , l, h, cote]) => l === h && l >= 19 && cote), "mot mystère de 5, 6 ou 7 lettres : cases carrées et lisibles, « Deviner » reste à côté → " + JSON.stringify(tenues));
    ok(await page.locator("#carte-mystere #btn-mystere:not(.primary)").count() === 1 && await page.$$eval("#btn-mystere, #btn-mystere-fiche", b => b.every(x => x.getBoundingClientRect().height >= 44)), "ligne du mot mystère : un bouton « Deviner » (pas vert tant que la grille reste à jouer), zones tactiles d'au moins 44 px");
    const tailles = await page.$$eval("#mini-jeux .mini-zone", b => b.map(x => Math.round(Math.min(x.getBoundingClientRect().width, x.getBoundingClientRect().height))));
    ok(tailles.length === 25 && tailles.every(t => t >= 44), "zones tactiles d'au moins 44 px (22 tuiles, 3 de « Joue seul ou entre amis ») : " + tailles.join(", "));
    // 29/12/2026 : pour un nouveau joueur, pas de « Niveau 1, 0 XP » et trois jeux « Joue seul ou entre amis » avant les catégories.
    ok(await page.locator("#carte-xp").isHidden() && await page.evaluate(() => [...document.querySelectorAll("#ecran-accueil > *")].find(e => e.offsetHeight).id) === "accueil-promesse", "0 XP : pas de bande de niveau, la phrase d'accueil est tout en haut");
    const debut = await page.$$eval("#mini-jeux .rangee:first-child", r => ({ id: r[0].dataset.rangee, titre: r[0].querySelector("h2").innerText, tout: !!r[0].querySelector("[data-categorie]"), jeux: [...r[0].querySelectorAll(".mini-jeu")].map(t => t.dataset.debut + " : " + t.querySelector(".chiffre").innerText), dedans: [...r[0].querySelectorAll(".mini-jeu")].every(t => { const c = t.getBoundingClientRect(); return c.left >= 0 && c.right <= innerWidth; }) }));
    ok(debut.id === "debut" && debut.titre === "Joue seul ou entre amis" && /^Inviter un ami/.test(await page.locator("#debut-ami #btn-ami").innerText()) && await page.locator("#carte-ami").isHidden() && !debut.tout && debut.dedans && debut.jeux.join(" | ") === "puissance : Seul ou à deux | chevaux : Seul ou entre amis | quiz : Seul ou jusqu'à 12", "« Joue seul ou entre amis » en première rangée, avec « Inviter un ami » : trois jeux jouables seul, entiers à l'écran → " + debut.jeux.join(" | "));
    const vue1 = page.viewportSize(); await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(200);
    ok(await bas(page, '[data-rangee="debut"] .rangee-piste .mini-jeu') <= await haut(page, "#nav-bas"), "appli ouverte depuis l'icône (844 px) : les trois jeux se voient en entier sans défiler (bas : " + await bas(page, '[data-rangee="debut"] .rangee-piste .mini-jeu') + " px, barre : " + await haut(page, "#nav-bas") + " px)");
    await page.setViewportSize({ width: 320, height: 568 }); await page.waitForTimeout(200);
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('[data-rangee="debut"] .mini-jeu')].every(t => { const c = t.getBoundingClientRect(), n = t.querySelector(".mini-txt"); return c.right <= innerWidth && n.scrollWidth <= n.clientWidth + 1; })), "petit écran (320 px) : les trois jeux tiennent côte à côte, aucun texte coupé");
    await page.setViewportSize(vue1); await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(CAPT, "accueil_1_nouveau.png"), fullPage: true });
    const { page: pn } = await nouveau(); await pn.goto(`${BASE}/?p=${C}`); await pn.waitForSelector('[data-rangee="debut"]');
    for (const [id, ecran] of [["puissance", "puissance"], ["chevaux", "chevaux"], ["quiz", "quiz"]]) {
      await pn.evaluate(() => localStorage.removeItem("quotidien_jeux_recents")); await pn.reload(); await pn.waitForSelector('[data-rangee="debut"]');
      await pn.click(`[data-debut="${id}"] button`); await pn.waitForSelector(`#ecran-${ecran}:not(.hidden)`); await pn.click("#btn-quitter"); await pn.waitForSelector("#ecran-accueil:not(.hidden)");
      ok(await pn.locator('[data-rangee="debut"]').count() === 0 && await pn.locator(`#mini-jeux .rangee:first-child[data-rangee="recents"] [data-recent="${id}"]`).count() === 1, `« Joue seul ou entre amis » : ${id} s'ouvre ; au retour, « Tes jeux » a pris la place`);
    }
    ok(await pn.locator("#accueil-promesse").isHidden() && await pn.locator("#carte-ami #btn-ami").isVisible(), "un jeu ouvert : la phrase d'accueil s'en va, « Jouer avec un ami » reprend sa bande");
    // Le sudoku du jour se lance d'un geste et n'entre pas dans « Tes jeux » : il a déjà sa ligne.
    await pn.evaluate(() => localStorage.removeItem("quotidien_jeux_recents")); await pn.reload(); await pn.waitForSelector("#btn-sudoku-jour");
    await pn.click("#btn-sudoku-jour"); await pn.waitForSelector("#sk-jeu"); const nomSk = await pn.locator("#sk-jeu .mode-badge").innerText();
    await pn.click("#ecran-sudoku .btn-rouge"); await pn.waitForTimeout(300); if (await pn.locator("#quitter-oui").isVisible()) await pn.click("#quitter-oui"); await pn.waitForSelector("#ecran-accueil:not(.hidden)");
    ok(/Sudoku du jour/i.test(nomSk) && await pn.locator('[data-rangee="debut"]').count() === 1, "« Le sudoku du jour » : un geste et la grille est là ; au retour, les trois jeux proposés n'ont pas bougé");
    await pn.context().close();

    console.log("2. Chaque tuile ouvre son jeu, le bouton « retour » ramène à l'accueil");
    for (const [id, ecran] of [["defi", "defi"], ["expression", "expression"], ["intrus", "intrus"], ["entr", "entrainement"], ["chevaux", "chevaux"], ["bac", "bac"], ["puissance", "puissance"], ["cartes", "cartes"]]) {
      await page.click("#btn-" + id); await page.waitForSelector(`#ecran-${ecran}:not(.hidden)`);
      const onglet = await page.evaluate(() => { const b = document.querySelector("#nav-bas button.on"); return b ? b.dataset.ecran : ""; });
      ok(onglet === "accueil" && await page.locator("#btn-quitter").isVisible(), `tuile « ${id} » : un geste, écran du jeu ouvert, onglet ${onglet} allumé, bouton « retour » en haut`);
      ok(!/Retour aux jeux|Retour à « Entre amis »/.test(await page.locator(`#ecran-${ecran}`).innerText()), `« ${id} » : plus de lien « Retour… » en bas de l'écran`);
      await page.click("#btn-quitter"); await page.waitForSelector("#ecran-accueil:not(.hidden)");
    }

    console.log("3. Niveau : la bande ouvre la progression");
    // La bande n'apparaît qu'avec des XP : un joueur à part, qui a déjà une partie de Szpaki (A reste à 0 XP).
    ok(await page.locator("#carte-xp").isHidden(), "des jeux ouverts mais aucun XP gagné : toujours pas de bande");
    const { page: px } = await nouveau(); await px.goto(`${BASE}/?p=${C}`); await px.waitForSelector("#carte-jour");
    await px.evaluate((id) => localStorage.setItem("quotidien_xpjeux_" + id, JSON.stringify({ jours: { "2026-12-01": { szpaki: ["a:b"] } }, suivis: [] })), C); await px.reload(); await px.waitForSelector("#carte-xp:not(.hidden)"); await px.waitForTimeout(400);
    const xpBande = await px.locator("#carte-xp .xp-txt").innerText();
    ok(/^[1-9]\d* XP$/.test(xpBande) && await px.$eval("#carte-xp .xp-zone", b => b.offsetHeight >= 44), "premiers XP : la bande apparaît (" + xpBande + "), zone tactile de 44 px");
    ok(/Niveau 1/i.test(await px.locator("#carte-xp").innerText()) && /[1-9]\d* \/ 120 XP vers le niveau 2/.test((await px.locator("#carte-xp").innerText()).replace(/\s+/g, " ")), "bande du niveau : niveau, XP et ce qui manque pour le suivant");
    ok(await px.locator("#carte-xp .pill-niveau").count() === 0 && await bas(px, "#carte-xp") - await haut(px, "#carte-xp") <= 80, "plus de bouton « Ma progression » : la bande fait " + (await bas(px, "#carte-xp") - await haut(px, "#carte-xp")) + " px de haut");
    await px.click("#carte-xp .xp-zone"); await px.waitForSelector("#ecran-progression:not(.hidden)");
    ok(true, "un toucher sur la bande ouvre l'onglet Progression");
    await px.context().close();
    await page.click('#nav-bas [data-ecran="accueil"]'); await page.waitForSelector("#ecran-accueil:not(.hidden)");

    console.log("4. Trois onglets, rien en double sur l'accueil");
    const onglets = await page.$$eval("#nav-bas button:not(.hidden)", b => b.map(x => x.dataset.ecran));
    ok(onglets.join() === "accueil,amis,progression", "barre du bas : " + onglets.join(" · ") + " (plus d'onglet « Quotidien » ni « Jeux » : l'accueil lance déjà la grille du jour et tous les jeux)");
    ok(await page.locator("#accueil-code, #accueil-rejoindre").count() === 0 && await page.locator('#ecran-accueil [data-ecran="amis"], #ecran-accueil [data-ecran="jeux"]').count() === 0,
      "accueil : ni ligne « Un ami t'a donné un code ? » (c'est l'onglet Amis) ni lien « Règles et records »");
    ok(await page.locator("#btn-quitter").isHidden() && await page.locator("#btn-regles").isVisible(), "accueil : pas de bouton « retour », le « ? » des règles de la grille est là");

    console.log("5. Un seul bouton « retour », en haut");
    await page.click('#nav-bas [data-ecran="amis"]'); await page.waitForSelector("#ecran-amis:not(.hidden)");
    ok(await page.locator("#btn-quitter").isHidden() && await page.locator("#btn-regles").isHidden(), "onglet Amis : ni « retour » ni « ? » (les règles de la grille n'ont rien à y faire)");
    await page.click("#amis-creer-btn"); await page.click("#jeu-bac-btn"); await page.waitForSelector("#bac-form-salon");
    ok(await page.evaluate(() => document.querySelector("#nav-bas button.on").dataset.ecran) === "amis" && await page.locator("#btn-quitter").isVisible(), "« Créer » un salon de petit bac depuis Amis : onglet Amis allumé, bouton « retour »");
    await page.click("#btn-quitter"); await page.waitForSelector("#ecran-amis:not(.hidden)");
    ok(true, "le « retour » ramène à l'onglet Amis (au même jeu ouvert par sa tuile, il ramène à l'accueil)");
    await page.click('#nav-bas [data-ecran="progression"]'); await page.waitForSelector("#ecran-progression:not(.hidden)");
    ok(await page.locator("#btn-quitter").isHidden(), "onglet Progression : pas de bouton « retour »");
    await page.click('#nav-bas [data-ecran="accueil"]'); await page.waitForSelector("#ecran-accueil:not(.hidden)");
    await page.click("#btn-defi"); await page.waitForSelector("#defi-solo");
    await page.screenshot({ path: path.join(CAPT, "accueil_2_retour.png") });
    await page.click("#btn-quitter"); await page.waitForSelector("#ecran-accueil:not(.hidden)");

    console.log("6. Grille du jour terminée : un jeu mis en avant, les tuiles restent à leur place");
    await page.click("#btn-jouer"); await page.waitForSelector(".tile");
    const g = G.find(x => x.id === Object.values(cal)[0]);
    for (const gr of g.groupes) { for (const w of gr.mots) await page.getByRole("button", { name: w, exact: true }).click(); await page.getByRole("button", { name: "Valider" }).click(); await page.waitForTimeout(400); }
    await page.waitForSelector("#fin:not(.hidden)");
    ok(await page.locator("#nav-bas button.on").getAttribute("data-ecran") === "accueil" && await page.locator("#btn-quitter").isVisible() && await page.locator("#retour-accueil-fin").count() === 0,
      "écran de fin : onglet Accueil allumé, bouton « retour » en haut, plus de bouton « Retour à l'accueil » en bas de page");
    await page.click("#btn-quitter"); await page.waitForSelector("#accueil-continuer:not(.hidden)"); await page.waitForTimeout(400);
    ok(await page.locator("#accueil-continuer .continuer-vedette").count() === 1 && await page.locator("#accueil-continuer [data-continuer]").count() === 1 && await page.locator("#accueil-continuer .continuer-autres").count() === 0,
      "« Continue à jouer » : un seul jeu mis en avant (" + (await page.locator("#accueil-continuer .continuer-vedette h3").innerText()) + ")");
    ok((await tuiles(page)).join() === ORDRE.join(), "les seize tuiles sont toujours là, dans le même ordre");
    ok(await bas(page, "#carte-defis") <= await haut(page, "#accueil-continuer") && await bas(page, "#accueil-continuer") <= await haut(page, "#mini-jeux"), "ordre de la page : carte du jour, jeu mis en avant, tous les jeux");
    ok(await page.locator("#btn-mystere.primary").count() === 1 && await page.locator("#ecran-accueil .btn.primary").count() === 1 && await bas(page, "#carte-jour") <= await haut(page, "#carte-mystere") && await bas(page, "#carte-mystere") <= await haut(page, "#accueil-continuer") && await page.locator('#accueil-continuer [data-continuer="mystere"]').count() === 0,
      "grille faite : le bouton vert passe au mot mystère du jour, dont la carte reste sous celle de la grille ; « Continue à jouer » ne le répète pas");
    await page.screenshot({ path: path.join(CAPT, "accueil_3_grille_faite.png"), fullPage: true });

    console.log("6 bis. Toutes les grilles du jour faites (grille du jour et 3 grilles bonus) : elles quittent l'accueil");
    await page.evaluate(() => window.scrollTo(0, 0)); const hautTuilesAvant = await haut(page, "#mini-jeux");
    await page.evaluate((pid) => localStorage.setItem("quotidien_bonus_" + pid, JSON.stringify({ jour: new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(new Date()), faites: [1, 2] })), A);
    await page.click('#nav-bas [data-ecran="amis"]'); await page.click('#nav-bas [data-ecran="accueil"]'); await page.waitForSelector("#accueil-continuer:not(.hidden)");
    ok(/Grille bonus 3\/3/.test(await page.locator("#accueil-continuer .continuer-vedette").innerText()) && await page.locator('#carte-jour[data-etat="terminee"]').isVisible() && /1\/3/.test(await page.locator("#cd-points").innerText()),
      "il reste une grille bonus : la grille du jour est cochée (1/3) et « Grille bonus 3/3 » est proposée");
    await page.evaluate((pid) => localStorage.setItem("quotidien_bonus_" + pid, JSON.stringify({ jour: new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(new Date()), faites: [1, 2, 3] })), A);
    await page.click('#nav-bas [data-ecran="amis"]'); await page.click('#nav-bas [data-ecran="accueil"]'); await page.waitForSelector("#accueil-continuer", { state: "hidden" }); await page.waitForTimeout(400);
    ok(await page.locator("#carte-jour").isVisible() && await page.locator("#cd-fini").isHidden(), "les 3 grilles bonus faites, mot mystère et sudoku à jouer : plus de « Continue à jouer », la carte reste");
    ok(await page.locator("#btn-jouer").count() === 1 && await page.locator("#compte-accueil").count() === 1 && (await page.locator("#btn-jouer").boundingBox()).height >= 44, "un seul bouton de résultat et un seul compte à rebours dans la page, zone tactile de 44 px");
    // Le mot mystère, puis le sudoku : le bouton vert avance, puis la carte se replie en une bande (demande du fondateur, 30/12/2026).
    await page.evaluate(() => { const p = profilDefi(), iso = jourParis(), P = MY.nouvellePartie("jour", MY.motDuJour(iso), iso); P.essais = [P.mot]; P.fini = P.gagne = true; MY.garder(p, P); ouvrirAccueil(); });
    ok(/2\/3/.test(await page.locator("#cd-points").innerText()) && await page.locator("#btn-sudoku-jour.primary").count() === 1 && await page.locator("#ecran-accueil .btn.primary").count() === 1, "mot mystère fait : 2/3, le bouton vert passe au sudoku");
    const hautAvantFini = await haut(page, "#mini-jeux");
    await page.evaluate(() => { const P = SKX.nouvellePartie("jour", SKX.duJour(jourParis())); P.cases = SKX.solution(P); P.fini = true; P.duree_s = 312; SKX.garder(profilDefi(), P); ouvrirAccueil(); scrollTo(0, 0); }); await page.waitForTimeout(300);
    const bande = (await page.locator("#carte-defis").innerText()).replace(/\s+/g, " ").trim();
    ok(/^✓ Défis du jour terminés › Prochaine grille dans \d+ h \d{2} min \d{2} s$/.test(bande) && await page.locator("#carte-jour, #carte-mystere, #defi-sudoku").first().isHidden() && await page.locator("#ecran-accueil .btn.primary").count() === 0, "tout est fait : la carte se replie en une bande → « " + bande + " »");
    ok((await tuiles(page)).join() === ORDRE.join() && await haut(page, "#mini-jeux") < hautAvantFini - 150 && await bas(page, "#carte-defis") - await haut(page, "#carte-defis") <= 90, "les jeux remontent (haut des jeux : " + hautAvantFini + " px avant, " + await haut(page, "#mini-jeux") + " px après)");
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "pas de défilement horizontal");
    await page.screenshot({ path: path.join(CAPT, "accueil_3b_grilles_finies.png"), fullPage: true });
    await page.click("#cd-fini"); const ouverte = (await page.locator("#carte-defis").innerText()).replace(/\s+/g, " ");
    ok(await page.getAttribute("#cd-fini", "aria-expanded") === "true" && /La grille du jour.*Résultat.*Trouvé en 1 essai.*Mot libre.*Réussi en 5 min 12.*Résultat/.test(ouverte), "un toucher rouvre les trois résultats et le mot libre → " + ouverte);
    await page.click("#cd-fini"); ok(await page.locator("#btn-jouer").isHidden() && await page.getAttribute("#cd-fini", "aria-expanded") === "false", "un second toucher les referme");
    await page.click("#cd-fini"); await page.click("#btn-jouer"); await page.waitForSelector("#fin:not(.hidden)");
    ok(await page.locator("#solution .group").count() === 4, "« Résultat » rouvre le résultat de la grille du jour");
    await page.click("#btn-quitter"); await page.waitForSelector("#cd-fini:not(.hidden)");

    console.log("7. Le lendemain : le joueur connaît la grille, les jeux remontent");
    const hautAvant = 580; // haut de la première tuile pour un nouveau joueur (mesuré à l'étape 1, rappelé ici pour le message)
    await fetch(BASE + "/__test/decaler?jours=1");
    await page.clock.install({ time: new Date(Date.now() + 86400000) });
    await page.goto(`${BASE}/?p=${A}`); await page.waitForSelector("#carte-jour"); await page.waitForTimeout(500);
    const cj = (await page.locator("#carte-jour").innerText()).replace(/\s+/g, " ");
    ok(/16 mots, 4 groupes à retrouver/.test(cj) && /Jouer maintenant/.test(cj) && /0\/3/.test(await page.locator("#cd-points").innerText()) && await page.locator("#cd-fini").isHidden() && await page.locator("#accueil-promesse").isHidden(), "le lendemain : la carte se rouvre, trois nouveaux défis, plus de phrase d'accueil → " + cj);
    // Depuis le 24/12/2026, la première rangée est « Tes jeux » (ce joueur a ouvert des jeux à l'étape 2). Mesurée en plein
    // écran (844 px) depuis que « Jouer avec un ami » est au-dessus : à 664 px, elle est juste sous la barre du bas.
    const taille = page.viewportSize(); await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(200);
    ok(await page.locator('#mini-jeux .rangee').first().getAttribute("data-rangee") === "recents" && await bas(page, "#mini-jeux .rangee:first-child .rangee-piste .mini-jeu") <= await haut(page, "#nav-bas") && await page.$eval("#mini-jeux .rangee:first-child", e => { const t = e.querySelector(".rangee-tete").getBoundingClientRect(), p = e.querySelector(".rangee-piste").getBoundingClientRect(), j = e.querySelector(".mini-jeu").getBoundingClientRect(); return p.left >= t.right && p.right >= innerWidth - 1 && p.width >= 240 && j.height >= 48 && getComputedStyle(e.querySelector(".mini-jeu")).backgroundColor !== "rgba(0, 0, 0, 0)"; }), "sous les deux cartes du jour, la première rangée de tuiles (« Tes jeux » : le titre à gauche, les jeux à sa droite jusqu'au bord de l'écran) est entière sur le premier écran (bas de la rangée : " + await bas(page, "#mini-jeux .rangee:first-child .rangee-piste .mini-jeu") + " px, barre du bas : " + await haut(page, "#nav-bas") + " px ; haut de la rangée : " + await haut(page, "#mini-jeux .rangee:first-child .rangee-piste") + " px, contre " + hautAvant + " px à la première visite)");
    await page.setViewportSize(taille);
    await page.click("#btn-jouer"); await page.waitForSelector(".tile");
    await page.locator(".tile").first().click(); await page.waitForTimeout(300);
    await page.goto(`${BASE}/?p=${A}`); await page.waitForSelector("#carte-jour");
    ok(/ta partie t'attend/.test(await page.locator("#carte-jour").innerText()) && /Reprendre la partie/.test(await page.locator("#btn-jouer").innerText()), "partie laissée en cours : « En cours : ta partie t'attend », bouton « Reprendre la partie »");
    await fetch(BASE + "/__test/decaler?jours=0");

    console.log("8. Parties en cours : les tuiles le disent");
    const { page: pb } = await nouveau();
    await pb.goto(`${BASE}/?p=${B}`); await pb.waitForSelector("#btn-entr");
    await pb.click("#btn-entr"); await pb.waitForSelector("#btn-entr-continuer");
    ok(true, "entraînement jamais commencé : la tuile ouvre le parcours");
    await pb.click("#btn-entr-continuer"); await pb.waitForSelector("#plateau .tile");
    await pb.locator("#plateau .tile").first().click(); await pb.waitForTimeout(300);
    await pb.goto(`${BASE}/?p=${B}`); await pb.waitForSelector("#btn-entr");
    ok(/En cours · Exercice 1\/20/.test(await pb.locator("#carte-entr").innerText()), "exercice laissé en cours : la tuile dit « En cours · Exercice 1/20 »");
    await pb.click("#btn-entr"); await pb.waitForSelector("#plateau .tile");
    ok(await pb.locator("#ecran-entrainement").isHidden(), "et un toucher reprend l'exercice directement, sans repasser par le parcours");
    await pb.goto(`${BASE}/?p=${B}`); await pb.waitForSelector("#btn-chevaux");
    await pb.click("#btn-chevaux"); await pb.waitForSelector("#ch-solo"); await pb.click("#ch-solo"); await pb.waitForTimeout(1500);
    await pb.goto(`${BASE}/?p=${B}`); await pb.waitForSelector("#btn-chevaux");
    ok(/Partie en cours/.test(await pb.locator("#carte-chevaux").innerText()), "partie rapide de petits chevaux commencée : la tuile dit « Partie en cours »");
    await pb.click("#btn-chevaux"); await pb.waitForSelector("#ch-reprendre");
    ok(true, "la tuile mène à « Reprendre ma partie »");

    console.log("9. Petit écran (320 px) et jeux éteints");
    const { page: ps } = await nouveau({ ...devices["iPhone SE"], viewport: { width: 320, height: 568 } });
    await ps.goto(`${BASE}/?p=${C}`); await ps.waitForSelector("#carte-jour"); await ps.waitForTimeout(400);
    ok(!(await ps.evaluate(() => document.documentElement.scrollWidth > innerWidth)), "accueil : aucun défilement horizontal");
    ok(await ps.$$eval("#mini-jeux .mini-zone h3", h => h.every(x => x.scrollWidth <= x.clientWidth + 1)), "aucun nom de jeu coupé");
    const tp = await ps.$$eval("#mini-jeux .mini-zone", b => b.map(x => Math.round(Math.min(x.getBoundingClientRect().width, x.getBoundingClientRect().height))));
    ok(tp.every(t => t >= 44), "tuiles d'au moins 44 px : " + tp.join(", "));
    await ps.screenshot({ path: path.join(CAPT, "accueil_4_petit_ecran.png"), fullPage: true });
    await ps.click("#btn-defi"); await ps.waitForSelector("#defi-solo");
    ok(!(await ps.evaluate(() => document.documentElement.scrollWidth > innerWidth)) && await ps.evaluate(() => { const h = document.querySelector("header").getBoundingClientRect(); return [...document.querySelectorAll("header button:not(.hidden)")].every(b => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.width >= 44; }) && h.right <= innerWidth; }),
      "écran d'un jeu : l'en-tête (logo, retour, son, personnage) tient sans débordement, boutons d'au moins 44 px");
    await fetch(BASE + "/__test/interrupteurs?chevaux=aucun&bac=aucun&amis=aucun&defi=aucun&puissance=aucun&cartes=aucun&echecs=aucun&navale=aucun&dames=aucun&couleur=aucun&yams=aucun&szpaki=aucun&bataille=aucun&semblant=aucun&crayon=aucun&quiz=aucun&lieux=aucun&poker=aucun&sudoku=aucun");
    await ps.goto(`${BASE}/?p=${C}`); await ps.waitForSelector("#carte-jour"); await ps.waitForTimeout(400);
    ok((await tuiles(ps)).join() === "caches,expression,intrus,entr", "jeux à plusieurs et Défi éteints : quatre tuiles (" + (await tuiles(ps)).join(", ") + ")");
    const ongletsRestants = await ps.$$eval("#nav-bas button:not(.hidden)", b => b.map(x => x.dataset.ecran));
    ok(ongletsRestants.join() === "accueil,progression", "sans jeu à plusieurs ni liste d'amis : deux onglets (" + ongletsRestants.join(", ") + ")");
    await fetch(BASE + "/__test/interrupteurs");

    console.log("10. Démo");
    const { page: pd } = await nouveau();
    await pd.goto(`${BASE}/?demo=1`); await pd.waitForSelector("#carte-jour"); await pd.waitForTimeout(400);
    ok((await tuiles(pd)).join() === ORDRE.join() && /16 mots, 4 groupes/.test(await pd.locator("#carte-jour").innerText()), "démo : les seize tuiles, la carte de la grille garde ses règles");
    const avant = (await db()).evenements.length;
    await pd.click("#btn-entr"); await pd.waitForSelector("#btn-entr-continuer");
    await pd.click('#nav-bas [data-ecran="accueil"]'); await pd.waitForSelector("#ecran-accueil:not(.hidden)");
    ok((await db()).evenements.length === avant, "démo : aucun événement envoyé en passant par les tuiles");

    console.log("11. Jeux rangés par catégorie, « Tout voir », « Tes jeux »");
    const { page: pc } = await nouveau();
    await pc.goto(`${BASE}/?p=${D}`); await pc.waitForSelector("#carte-jour"); await pc.waitForTimeout(500);
    const rangees = await pc.$$eval("#mini-jeux .rangee", r => r.map(x => x.dataset.rangee + ":" + [...x.querySelectorAll(".mini-jeu")].map(t => t.id.replace("carte-", "")).join("+")));
    ok(rangees.shift() === "debut:++", "nouveau joueur : « Joue seul ou entre amis » passe avant les catégories");
    ok(rangees.join(" | ") === Object.entries(CATEGORIES).map(([c, l]) => c + ":" + l.join("+")).join(" | "), "nouveau joueur : quatre rangées (mots, plateau, cartes, autres), pas de « Tes jeux » → " + rangees.join(" | "));
    ok((await pc.$$eval("#mini-jeux .rangee-tete h2", h => h.map(x => x.innerText))).join() === "Joue seul ou entre amis,Jeux de mots,Jeux de plateau,Jeux de cartes,Autres jeux", "titres des rangées : Joue seul ou entre amis, Jeux de mots, Jeux de plateau, Jeux de cartes, Autres jeux");
    const coupe = await pc.evaluate(() => { const p = document.querySelector('[data-rangee="mots"] .rangee-piste'), t = p.querySelectorAll(".mini-jeu")[2].getBoundingClientRect(); return { defile: p.scrollWidth > p.clientWidth + 20, gauche: Math.round(t.left), droite: Math.round(t.right), ecran: innerWidth }; });
    ok(coupe.defile && coupe.gauche < coupe.ecran - 40 && coupe.droite > coupe.ecran + 20, `la rangée se fait défiler au doigt et la troisième tuile est coupée au bord (de ${coupe.gauche} à ${coupe.droite} px, écran de ${coupe.ecran} px) : on voit qu'il y a une suite`);
    ok(await pc.locator(".rangee-tout[data-categorie]").count() === 4 && await pc.$$eval(".rangee-tout[data-categorie]", b => b.every(x => x.getBoundingClientRect().height >= 44)), "« Tout voir » sur les rangées qui dépassent l'écran (les quatre ont trois jeux ou plus), zone tactile de 44 px");
    ok(await pc.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "les rangées défilent sans faire défiler la page de côté");
    await pc.click('[data-categorie="mots"]'); await pc.waitForSelector("#ecran-categorie:not(.hidden)");
    const page7 = await pc.$$eval("#ecran-categorie .mini-jeu", t => t.map(x => x.dataset.jeu));
    ok(page7.join() === CATEGORIES.mots.concat("mystere").join() && /Jeux de mots/.test(await pc.locator("#ecran-categorie h2").innerText()) && /8 jeux/.test(await pc.locator("#ecran-categorie").innerText()), "« Tout voir » ouvre la page « Jeux de mots » : ses sept jeux et le mot mystère → " + page7.join(", "));
    ok(await pc.locator("#btn-quitter").isVisible() && await pc.locator("#nav-bas button.on").getAttribute("data-ecran") === "accueil" && await pc.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "page de catégorie : bouton « retour » en haut, onglet Accueil allumé, pas de défilement de côté");
    await pc.waitForTimeout(900); await pc.screenshot({ path: path.join(CAPT, "accueil_6_categorie.png") });
    await pc.click('#ecran-categorie [data-lancer="intrus"]'); await pc.waitForSelector("#ecran-intrus:not(.hidden)");
    await pc.click("#btn-quitter"); await pc.waitForSelector("#ecran-categorie:not(.hidden)");
    ok(true, "un jeu ouvert depuis la page de catégorie : « retour » ramène à la catégorie, pas à l'accueil");
    await pc.click('#ecran-categorie [data-categorie="cartes"]'); await pc.waitForSelector("#ecran-categorie:not(.hidden)");
    ok((await pc.$$eval("#ecran-categorie .mini-jeu", t => t.map(x => x.dataset.jeu))).join() === CATEGORIES.cartes.join(), "« Autres catégories » : on passe aux jeux de cartes sans repasser par l'accueil");
    await pc.goBack(); await pc.waitForSelector("#ecran-accueil:not(.hidden)");
    ok(true, "le geste « retour » du téléphone ramène de la catégorie à l'accueil");
    await pc.click("#btn-intrus"); await pc.waitForSelector("#ecran-intrus:not(.hidden)"); await pc.click("#btn-quitter"); await pc.waitForSelector("#ecran-accueil:not(.hidden)");
    ok(true, "après un passage par l'accueil, le même jeu ouvert par sa tuile ramène à l'accueil");
    await pc.click("#btn-yams"); await pc.waitForSelector("#ecran-yams:not(.hidden)"); await pc.click("#btn-quitter"); await pc.waitForSelector("#ecran-accueil:not(.hidden)"); await pc.waitForTimeout(300);
    const recents = await pc.$$eval('[data-rangee="recents"] .mini-jeu', t => t.map(x => x.dataset.recent));
    ok(recents.join() === "yams,intrus" && await pc.locator("#mini-jeux .rangee").first().getAttribute("data-rangee") === "recents" && (await tuiles(pc)).join() === ORDRE.join(), "« Tes jeux » en première rangée : les derniers jeux ouverts, le plus récent d'abord (" + recents.join(", ") + ") ; les rangées des catégories ne bougent pas");
    await pc.click('[data-rangee="recents"] [data-lancer="yams"]'); await pc.waitForSelector("#ecran-yams:not(.hidden)");
    ok(true, "une tuile de « Tes jeux » ouvre son jeu");
    await pc.click("#btn-quitter"); await pc.waitForSelector("#ecran-accueil:not(.hidden)"); await pc.waitForTimeout(900); // les tuiles arrivent en fondu
    await pc.screenshot({ path: path.join(CAPT, "accueil_5_categories.png") });
    await pc.screenshot({ path: path.join(CAPT, "accueil_5b_categories_page.png"), fullPage: true });
    const { page: pt } = await nouveau({ viewport: { width: 820, height: 1106 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await pt.goto(`${BASE}/?p=${D}`); await pt.waitForSelector("#carte-jour"); await pt.waitForTimeout(500);
    const largT = await pt.evaluate(() => Math.round(document.querySelector("main").getBoundingClientRect().width));
    ok(largT === 720 && await pt.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "tablette debout (820 px) : la page prend 720 px de large au lieu de 480 (" + largT + " px), sans défilement de côté");
    await pt.waitForTimeout(900); await pt.screenshot({ path: path.join(CAPT, "accueil_7_tablette.png"), fullPage: true });
    await pt.click("#btn-dames"); await pt.waitForSelector("#ecran-dames:not(.hidden)");
    ok(await pt.evaluate(() => Math.round(document.querySelector("main").getBoundingClientRect().width)) === 720, "tablette debout : l'écran d'un jeu prend la même largeur");

    console.log("12. Onglet Progression allégé");
    const { page: pg } = await nouveau();
    await pg.goto(`${BASE}/?p=${D}`); await pg.waitForSelector("#carte-jour"); await pg.waitForTimeout(400);
    await pg.click('#nav-bas [data-ecran="progression"]'); await pg.waitForSelector("#ecran-progression:not(.hidden)"); await pg.waitForTimeout(300);
    ok(await pg.locator("#ecran-progression > h2.titre-ecran").first().innerText() === "Objectifs", "le titre « Progression » n'est plus répété sous le volet « Progression » : le premier titre est « Objectifs »");
    const objVus = await pg.locator("#objectifs > .objectif").count(), objReplies = await pg.locator("#objectifs .repli .objectif").count();
    ok(objVus === 3 && objReplies === 13 && !(await pg.locator("#objectifs .repli").evaluate(d => d.open)) && /Voir les 13 autres objectifs/.test(await pg.locator("#objectifs .repli > summary").innerText()), "objectifs : les trois prochains affichés, les 13 autres repliés (" + objVus + " + " + objReplies + ")");
    await pg.click("#objectifs .repli > summary");
    ok(await pg.locator("#objectifs .repli .objectif").first().isVisible() && (await pg.locator("#objectifs .repli > summary").boundingBox()).height >= 44, "un toucher les déplie (ligne de 44 px au moins)");
    await pg.click("#objectifs .repli > summary");
    const badges = await pg.$$eval("#ecran-progression .badge", l => l.map(b => { const r = b.getBoundingClientRect(); return { l: r.width, h: r.height, texte: getComputedStyle(b.querySelector("p")).display }; }));
    ok(badges.length === 29 && badges.every(b => b.l >= 44 && b.h >= 44 && b.texte === "none") && await pg.locator(".badge-detail:visible").count() === 0, "badges et trophées (29) : grille serrée, l'image et le nom seulement, chaque case fait au moins 44 px");
    await pg.locator("#ecran-progression .badge").nth(1).click();
    ok(/^Sans-faute · Résoudre une grille sans erreur\. .*À débloquer$/.test((await pg.locator(".badge-detail").first().innerText()).replace(/\s+/g, " ")) && await pg.locator("#ecran-progression .badge.choisi").count() === 1, "un toucher sur un badge écrit sous la grille comment l'obtenir → " + (await pg.locator(".badge-detail").first().innerText()).replace(/\s+/g, " "));
    const xp = pg.locator("#prog-xp");
    ok(!(await xp.evaluate(d => d.open)) && /Comment gagner de l'XP/.test(await xp.locator("summary").innerText()) && !(await xp.locator("p").first().isVisible()), "« Comment gagner de l'XP » est replié");
    await xp.locator("summary").click(); ok(await xp.locator("p").first().isVisible(), "et se déplie d'un toucher"); await xp.locator("summary").click();
    const hautProg = await pg.evaluate(() => document.documentElement.scrollHeight);
    ok(hautProg < 4200 && await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "la page fait moins de 4 200 px de haut pour un nouveau joueur (6 637 px avant) : " + hautProg + " px, sans défilement de côté");
    await pg.screenshot({ path: path.join(CAPT, "accueil_8_progression.png"), fullPage: true });
    await pg.setViewportSize({ width: 320, height: 568 }); await pg.waitForTimeout(200);
    ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth) && await pg.$$eval("#ecran-progression .grille-badges", g => getComputedStyle(g[0]).gridTemplateColumns.split(" ").length) === 3, "petit écran (320 px) : trois badges par rangée, sans défilement de côté");

    ok(erreurs.length === 0, "aucune erreur JavaScript" + (erreurs.length ? " → " + erreurs.join(" | ") : ""));
  } catch (e) { console.error(e); echecs++; }
  finally { await browser.close(); srv.kill(); }
  console.log(echecs ? `\n${echecs} échec(s)` : "\nTout est bon.");
  process.exit(echecs ? 1 : 0);
})();
