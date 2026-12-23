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
const ORDRE = ["defi", "expression", "intrus", "entr", "chevaux", "bac", "puissance", "cartes", "echecs", "navale", "dames", "couleur", "yams", "caches", "szpaki", "bataille"];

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
  const tuiles = (p) => p.evaluate(() => [...document.querySelectorAll("#mini-jeux .mini-jeu:not(.hidden)")].map(e => e.id.replace("carte-", "")));
  const haut = (p, sel) => p.evaluate((s) => Math.round(document.querySelector(s).getBoundingClientRect().top), sel);
  const bas = (p, sel) => p.evaluate((s) => Math.round(document.querySelector(s).getBoundingClientRect().bottom), sel);
  require("fs").mkdirSync(CAPT, { recursive: true });
  try {
    const cal = {}; G.forEach((g, i) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + i); cal[new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(d)] = g.id; });
    const s = await rpc("a_creer_session", { code: "code-test", p_nom: "Accueil", p_calendrier: cal });
    const [{ id: A }, { id: B }, { id: C }] = await rpc("a_creer_participants", { code: "code-test", p_session: s.id, n: 3 });
    const { page } = await nouveau();

    console.log("1. Nouveau joueur : la grille du jour d'abord, tous les jeux juste dessous");
    await page.goto(`${BASE}/?p=${A}`); await page.waitForSelector("#carte-jour"); await page.waitForTimeout(500);
    ok((await tuiles(page)).join() === ORDRE.join(), "seize tuiles, une par jeu ouvert, dans l'ordre : " + (await tuiles(page)).join(", "));
    ok(await page.locator("#btn-jouer.primary").count() === 1 && await page.locator("#mini-jeux .primary").count() === 0, "le seul bouton vert reste celui de la grille du jour");
    ok(/Une nouvelle grille chaque jour/.test(await page.locator("#carte-jour").innerText()) && /une seule solution/.test(await page.locator("#carte-jour").innerText()), "première visite : la carte du jour explique les règles en entier");
    const txt = async (id) => (await page.locator("#carte-" + id).innerText()).replace(/\s+/g, " ");
    ok(/Défi express 30 s au chrono/.test(await txt("defi")) && /Petits chevaux Seul ou entre amis/.test(await txt("chevaux")) && /Petit bac 2 à 6 joueurs/.test(await txt("bac")) && /Entraînement 0\/20 réussis/.test(await txt("entr")),
      "chaque tuile dit ce qu'est le jeu, sans faux score (dont les petits chevaux et le petit bac, absents de l'accueil avant)");
    const nav = await haut(page, "#nav-bas");
    // Depuis le 23/12/2026, le mot mystère du jour a sa carte entre la grille du jour et les tuiles : à la première visite,
    // les deux rendez-vous du jour tiennent en entier sur le premier écran et les tuiles commencent juste dessous.
    ok(await bas(page, "#carte-jour") <= await haut(page, "#carte-mystere") && await bas(page, "#carte-mystere") <= await haut(page, "#mini-jeux") && await bas(page, "#carte-mystere") <= nav && await haut(page, "#carte-defi") < nav,
      "grille du jour puis mot mystère du jour, entiers sur le premier écran ; les tuiles commencent juste dessous (bas de la carte du mot : " + await bas(page, "#carte-mystere") + " px, haut des tuiles : " + await haut(page, "#carte-defi") + " px, barre du bas : " + nav + " px)");
    ok(await page.locator("#carte-mystere #btn-mystere:not(.primary)").count() === 1 && await page.$$eval("#btn-mystere, #btn-mystere-fiche", b => b.every(x => x.getBoundingClientRect().height >= 44)), "carte du mot mystère : un bouton « Deviner » (pas vert tant que la grille reste à jouer), zones tactiles d'au moins 44 px");
    const tailles = await page.$$eval("#mini-jeux .mini-zone, #carte-xp .xp-zone", b => b.map(x => Math.round(Math.min(x.getBoundingClientRect().width, x.getBoundingClientRect().height))));
    ok(tailles.length === 17 && tailles.every(t => t >= 44), "zones tactiles d'au moins 44 px (tuiles, bande du niveau) : " + tailles.join(", "));
    await page.screenshot({ path: path.join(CAPT, "accueil_1_nouveau.png"), fullPage: true });

    console.log("2. Chaque tuile ouvre son jeu, le bouton « retour » ramène à l'accueil");
    for (const [id, ecran] of [["defi", "defi"], ["expression", "expression"], ["intrus", "intrus"], ["entr", "entrainement"], ["chevaux", "chevaux"], ["bac", "bac"], ["puissance", "puissance"], ["cartes", "cartes"]]) {
      await page.click("#btn-" + id); await page.waitForSelector(`#ecran-${ecran}:not(.hidden)`);
      const onglet = await page.evaluate(() => { const b = document.querySelector("#nav-bas button.on"); return b ? b.dataset.ecran : ""; });
      ok(onglet === "accueil" && await page.locator("#btn-quitter").isVisible(), `tuile « ${id} » : un geste, écran du jeu ouvert, onglet ${onglet} allumé, bouton « retour » en haut`);
      ok(!/Retour aux jeux|Retour à « Entre amis »/.test(await page.locator(`#ecran-${ecran}`).innerText()), `« ${id} » : plus de lien « Retour… » en bas de l'écran`);
      await page.click("#btn-quitter"); await page.waitForSelector("#ecran-accueil:not(.hidden)");
    }

    console.log("3. Niveau : la bande ouvre la progression");
    ok(/Niveau 1/i.test(await page.locator("#carte-xp").innerText()) && /0 \/ 120 XP vers le niveau 2/.test((await page.locator("#carte-xp").innerText()).replace(/\s+/g, " ")), "bande du niveau : niveau, XP et ce qui manque pour le suivant");
    ok(await page.locator("#carte-xp .pill-niveau").count() === 0 && await bas(page, "#carte-xp") - await haut(page, "#carte-xp") <= 80, "plus de bouton « Ma progression » : la bande fait " + (await bas(page, "#carte-xp") - await haut(page, "#carte-xp")) + " px de haut");
    await page.click("#carte-xp .xp-zone"); await page.waitForSelector("#ecran-progression:not(.hidden)");
    ok(true, "un toucher sur la bande ouvre l'onglet Progression");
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
    await page.click("#jeu-bac-btn"); await page.waitForSelector("#bac-form-salon");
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
    ok(await bas(page, "#carte-jour") <= await haut(page, "#accueil-continuer") && await bas(page, "#accueil-continuer") <= await haut(page, "#mini-jeux"), "ordre de la page : carte du jour, jeu mis en avant, tous les jeux");
    ok(await page.locator("#btn-mystere.primary").count() === 1 && await page.locator("#ecran-accueil .btn.primary").count() === 1 && await bas(page, "#carte-jour") <= await haut(page, "#carte-mystere") && await bas(page, "#carte-mystere") <= await haut(page, "#accueil-continuer") && await page.locator('#accueil-continuer [data-continuer="mystere"]').count() === 0,
      "grille faite : le bouton vert passe au mot mystère du jour, dont la carte reste sous celle de la grille ; « Continue à jouer » ne le répète pas");
    await page.screenshot({ path: path.join(CAPT, "accueil_3_grille_faite.png"), fullPage: true });

    console.log("6 bis. Toutes les grilles du jour faites (grille du jour et 3 grilles bonus) : elles quittent l'accueil");
    await page.evaluate(() => window.scrollTo(0, 0)); const hautTuilesAvant = await haut(page, "#mini-jeux");
    await page.evaluate((pid) => localStorage.setItem("quotidien_bonus_" + pid, JSON.stringify({ jour: new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(new Date()), faites: [1, 2] })), A);
    await page.click('#nav-bas [data-ecran="amis"]'); await page.click('#nav-bas [data-ecran="accueil"]'); await page.waitForSelector("#accueil-continuer:not(.hidden)");
    ok(/Grille bonus 3\/3/.test(await page.locator("#accueil-continuer .continuer-vedette").innerText()) && await page.locator("#carte-jour.compacte").isVisible() && await page.locator("#accueil-jour-fini").isHidden(),
      "il reste une grille bonus : la carte du jour et « Grille bonus 3/3 » sont toujours là");
    await page.evaluate((pid) => localStorage.setItem("quotidien_bonus_" + pid, JSON.stringify({ jour: new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(new Date()), faites: [1, 2, 3] })), A);
    await page.click('#nav-bas [data-ecran="amis"]'); await page.click('#nav-bas [data-ecran="accueil"]'); await page.waitForSelector("#accueil-jour-fini:not(.hidden)"); await page.waitForTimeout(400); await page.evaluate(() => window.scrollTo(0, 0));
    ok(await page.locator("#carte-jour").isHidden() && await page.locator("#accueil-continuer").isHidden() && await page.locator("#accueil-continuer [data-continuer]").count() === 0,
      "les 3 grilles bonus faites : plus de carte « Grille du jour terminée » ni de « Continue à jouer » sur l'accueil");
    ok((await tuiles(page)).join() === ORDRE.join() && await haut(page, "#mini-jeux") < hautTuilesAvant && await bas(page, "#carte-xp") <= await haut(page, "#mini-jeux"),
      "toutes les tuiles remontent sous la bande du niveau (haut des jeux : " + hautTuilesAvant + " px avant, " + await haut(page, "#mini-jeux") + " px après)");
    const pied = (await page.locator("#accueil-jour-fini").innerText()).replace(/\s+/g, " ");
    ok(/Grilles du jour terminées/.test(pied) && /Prochaine grille dans \d+ h \d{2} min \d{2} s/.test(pied) && /Mon résultat/.test(pied) && await haut(page, "#accueil-jour-fini") >= await bas(page, "#accueil-objectifs"),
      "tout en bas de la page, une ligne : « " + pied + " »");
    ok(await page.locator("#btn-jouer").count() === 1 && await page.locator("#compte-accueil").count() === 1 && (await page.locator("#btn-jouer").boundingBox()).height >= 44, "un seul bouton « Mon résultat » et un seul compte à rebours dans la page, zone tactile de 44 px");
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "pas de défilement horizontal");
    await page.screenshot({ path: path.join(CAPT, "accueil_3b_grilles_finies.png"), fullPage: true });
    await page.click("#btn-jouer"); await page.waitForSelector("#fin:not(.hidden)");
    ok(await page.locator("#solution .group").count() === 4, "« Mon résultat » rouvre le résultat de la grille du jour");
    await page.click("#btn-quitter"); await page.waitForSelector("#accueil-jour-fini:not(.hidden)");

    console.log("7. Le lendemain : le joueur connaît la grille, les jeux remontent");
    const hautAvant = 580; // haut de la première tuile pour un nouveau joueur (mesuré à l'étape 1, rappelé ici pour le message)
    await fetch(BASE + "/__test/decaler?jours=1");
    await page.clock.install({ time: new Date(Date.now() + 86400000) });
    await page.goto(`${BASE}/?p=${A}`); await page.waitForSelector("#carte-jour"); await page.waitForTimeout(500);
    const cj = (await page.locator("#carte-jour").innerText()).replace(/\s+/g, " ");
    ok(/À jouer/.test(cj) && /16 mots, 4 groupes à retrouver, 4 erreurs permises\./.test(cj) && !/Une nouvelle grille chaque jour|une seule solution/.test(cj), "carte du jour : les règles tiennent en une ligne → " + cj);
    ok(await bas(page, "#carte-defi") <= await haut(page, "#nav-bas"), "sous les deux cartes du jour, la première rangée de tuiles est entière sur le premier écran (haut de la rangée : " + await haut(page, "#carte-defi") + " px, contre " + hautAvant + " px à la première visite)");
    await page.click("#btn-jouer"); await page.waitForSelector(".tile");
    await page.locator(".tile").first().click(); await page.waitForTimeout(300);
    await page.goto(`${BASE}/?p=${A}`); await page.waitForSelector("#carte-jour");
    ok(/Ta partie t'attend/.test(await page.locator("#carte-jour").innerText()) && /Reprendre la partie/.test(await page.locator("#btn-jouer").innerText()), "partie laissée en cours : « Ta partie t'attend », bouton « Reprendre la partie »");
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
    await fetch(BASE + "/__test/interrupteurs?chevaux=aucun&bac=aucun&amis=aucun&defi=aucun&puissance=aucun&cartes=aucun&echecs=aucun&navale=aucun&dames=aucun&couleur=aucun&yams=aucun&szpaki=aucun&bataille=aucun");
    await ps.goto(`${BASE}/?p=${C}`); await ps.waitForSelector("#carte-jour"); await ps.waitForTimeout(400);
    ok((await tuiles(ps)).join() === "expression,intrus,entr,caches", "jeux à plusieurs et Défi éteints : quatre tuiles (" + (await tuiles(ps)).join(", ") + ")");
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

    ok(erreurs.length === 0, "aucune erreur JavaScript" + (erreurs.length ? " → " + erreurs.join(" | ") : ""));
  } catch (e) { console.error(e); echecs++; }
  finally { await browser.close(); srv.kill(); }
  console.log(echecs ? `\n${echecs} échec(s)` : "\nTout est bon.");
  process.exit(echecs ? 1 : 0);
})();
