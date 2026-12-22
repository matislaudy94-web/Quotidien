// Tests de bout en bout : l'accueil et le chemin pour retrouver un jeu (node tests/test_accueil.js ; Playwright, Chromium
// en émulation iPhone 13 et petit écran de 320 px). Refonte du 22/12/2026 : niveau en bande basse, une tuile par jeu
// ouvert à place fixe, « Continue à jouer » réduit au jeu mis en avant, ligne « Un ami t'a donné un code ? », sommaire
// de l'onglet Jeux. Voir « L'accueil » dans le README.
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
const ORDRE = ["defi", "expression", "intrus", "entr", "chevaux", "bac", "puissance", "cartes"];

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
    ok((await tuiles(page)).join() === ORDRE.join(), "huit tuiles, une par jeu ouvert, dans l'ordre : " + (await tuiles(page)).join(", "));
    ok(await page.locator("#btn-jouer.primary").count() === 1 && await page.locator("#mini-jeux .primary").count() === 0, "le seul bouton vert reste celui de la grille du jour");
    ok(/Une nouvelle grille chaque jour/.test(await page.locator("#carte-jour").innerText()) && /une seule solution/.test(await page.locator("#carte-jour").innerText()), "première visite : la carte du jour explique les règles en entier");
    const txt = async (id) => (await page.locator("#carte-" + id).innerText()).replace(/\s+/g, " ");
    ok(/Défi express 30 s au chrono/.test(await txt("defi")) && /Petits chevaux Seul ou entre amis/.test(await txt("chevaux")) && /Petit bac 2 à 6 joueurs/.test(await txt("bac")) && /Entraînement 0\/20 réussis/.test(await txt("entr")),
      "chaque tuile dit ce qu'est le jeu, sans faux score (dont les petits chevaux et le petit bac, absents de l'accueil avant)");
    const nav = await haut(page, "#nav-bas");
    ok(await haut(page, "#carte-jour") < await haut(page, "#mini-jeux") && await bas(page, "#carte-defi") <= nav, "la première rangée de tuiles est entière sur le premier écran (bas de la tuile : " + await bas(page, "#carte-defi") + " px, barre du bas : " + nav + " px)");
    const tailles = await page.$$eval("#mini-jeux .mini-zone, #accueil-rejoindre, #carte-xp .xp-zone", b => b.map(x => Math.round(Math.min(x.getBoundingClientRect().width, x.getBoundingClientRect().height))));
    ok(tailles.length === 10 && tailles.every(t => t >= 44), "zones tactiles d'au moins 44 px (tuiles, « Rejoindre », bande du niveau) : " + tailles.join(", "));
    await page.screenshot({ path: path.join(CAPT, "accueil_1_nouveau.png"), fullPage: true });

    console.log("2. Chaque tuile ouvre son jeu, le retour ramène à l'accueil");
    for (const [id, ecran] of [["defi", "defi"], ["expression", "expression"], ["intrus", "intrus"], ["entr", "entrainement"], ["chevaux", "chevaux"], ["bac", "bac"], ["puissance", "puissance"], ["cartes", "cartes"]]) {
      await page.click("#btn-" + id); await page.waitForSelector(`#ecran-${ecran}:not(.hidden)`);
      const onglet = await page.evaluate(() => { const b = document.querySelector("#nav-bas button.on"); return b ? b.dataset.ecran : ""; });
      ok(onglet === (id === "bac" ? "amis" : "jeux"), `tuile « ${id} » : un geste, écran du jeu ouvert, onglet ${onglet} allumé`);
      await page.click('#nav-bas [data-ecran="accueil"]'); await page.waitForSelector("#ecran-accueil:not(.hidden)");
    }

    console.log("3. Niveau : la bande ouvre la progression");
    ok(/Niveau 1/i.test(await page.locator("#carte-xp").innerText()) && /0 \/ 120 XP vers le niveau 2/.test((await page.locator("#carte-xp").innerText()).replace(/\s+/g, " ")), "bande du niveau : niveau, XP et ce qui manque pour le suivant");
    ok(await page.locator("#carte-xp .pill-niveau").count() === 0 && await bas(page, "#carte-xp") - await haut(page, "#carte-xp") <= 80, "plus de bouton « Ma progression » : la bande fait " + (await bas(page, "#carte-xp") - await haut(page, "#carte-xp")) + " px de haut");
    await page.click("#carte-xp .xp-zone"); await page.waitForSelector("#ecran-progression:not(.hidden)");
    ok(true, "un toucher sur la bande ouvre l'onglet Progression");
    await page.click('#nav-bas [data-ecran="accueil"]'); await page.waitForSelector("#ecran-accueil:not(.hidden)");

    console.log("4. « Un ami t'a donné un code ? » : le champ du code à un geste");
    ok(/Un ami t'a donné un code/.test(await page.locator("#accueil-code").innerText()) && await page.locator("#accueil-code .amis-resume").count() === 1, "la ligne est sous les tuiles, avec l'état de la liste d'amis");
    ok(await haut(page, "#accueil-code") > await bas(page, "#carte-bac") - 1, "elle suit la dernière tuile");
    await page.click("#accueil-rejoindre"); await page.waitForSelector("#ecran-amis:not(.hidden)");
    ok(await page.evaluate(() => document.activeElement && document.activeElement.id === "rejoindre-code") && await page.evaluate(() => { const r = document.getElementById("rejoindre-code").getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight; }),
      "« Rejoindre » ouvre l'onglet Amis, le curseur dans le champ du code, visible à l'écran");
    await page.click('#nav-bas [data-ecran="accueil"]'); await page.waitForSelector("#ecran-accueil:not(.hidden)");

    console.log("5. Onglet Jeux : sommaire, petit bac, renvoi vers Amis");
    await page.click('#mini-jeux [data-ecran="jeux"]'); await page.waitForSelector("#ecran-jeux:not(.hidden)");
    const cases = await page.$$eval("#ecran-jeux .jeux-sommaire a", a => a.map(x => x.textContent.replace(/\u00ad/g, "").replace(/\s+/g, " ").trim()));
    ok(cases.length === 10 && /Petit bac$/.test(cases[9]) && /Défi express$/.test(cases[0]), "« Règles et records » ouvre Jeux ; sommaire : une case par carte, plus le petit bac → " + cases.join(" | "));
    ok(await page.$$eval("#ecran-jeux .jeux-sommaire a", a => a.every(x => x.getBoundingClientRect().height >= 44 && x.scrollWidth <= x.clientWidth + 1)), "cases du sommaire : au moins 44 px de haut, aucun nom coupé");
    const ordreCartes = await page.$$eval("#ecran-jeux .carte-jeu", c => c.map(x => x.id));
    const ordreSommaire = await page.$$eval("#ecran-jeux .jeux-sommaire a[data-saut]", a => a.map(x => x.dataset.saut));
    ok(ordreCartes.join() === ordreSommaire.join(), "le sommaire suit l'ordre des cartes de la page");
    await page.click('#ecran-jeux .jeux-sommaire [data-saut="jeu-records"]'); await page.waitForTimeout(900);
    ok(await page.evaluate(() => { const r = document.getElementById("jeu-records").getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight / 2; }), "un toucher sur « Records » amène la carte en haut de l'écran (elle était à plus de six écrans)");
    ok(await page.evaluate(() => { const v = document.querySelector("#ecran-jeux .vers-amis"), d = document.getElementById("jeu-entr"); return !!v && !!d && v.getBoundingClientRect().top < d.getBoundingClientRect().top; })
      && await page.locator("#ecran-jeux #jeu-bac, #ecran-jeux #jeu-petit-bac").count() === 0, "le renvoi vers l'onglet Amis suit les défis rapides (plus tout en bas) ; toujours pas de carte de jeu à plusieurs dans Jeux");
    await page.evaluate(() => scrollTo(0, 0));
    await page.click("#jeux-sommaire-bac"); await page.waitForSelector("#ecran-bac:not(.hidden)");
    ok(!page.url().endsWith("#"), "la case « Petit bac » ouvre le jeu, sans toucher à l'adresse");
    await page.screenshot({ path: path.join(CAPT, "accueil_2_jeux.png") });

    console.log("6. Grille du jour terminée : un jeu mis en avant, les tuiles restent à leur place");
    await page.click('#nav-bas [data-ecran="accueil"]'); await page.waitForSelector("#ecran-accueil:not(.hidden)");
    await page.click("#btn-jouer"); await page.waitForSelector(".tile");
    const g = G.find(x => x.id === Object.values(cal)[0]);
    for (const gr of g.groupes) { for (const w of gr.mots) await page.getByRole("button", { name: w, exact: true }).click(); await page.getByRole("button", { name: "Valider" }).click(); await page.waitForTimeout(400); }
    await page.waitForSelector("#fin:not(.hidden)");
    await page.click('#nav-bas [data-ecran="accueil"]'); await page.waitForSelector("#accueil-continuer:not(.hidden)"); await page.waitForTimeout(400);
    ok(await page.locator("#accueil-continuer .continuer-vedette").count() === 1 && await page.locator("#accueil-continuer [data-continuer]").count() === 1 && await page.locator("#accueil-continuer .continuer-autres").count() === 0,
      "« Continue à jouer » : un seul jeu mis en avant (" + (await page.locator("#accueil-continuer .continuer-vedette h3").innerText()) + ")");
    ok((await tuiles(page)).join() === ORDRE.join(), "les huit tuiles sont toujours là, dans le même ordre");
    ok(await bas(page, "#carte-jour") <= await haut(page, "#accueil-continuer") && await bas(page, "#accueil-continuer") <= await haut(page, "#mini-jeux"), "ordre de la page : carte du jour, jeu mis en avant, tous les jeux");
    await page.screenshot({ path: path.join(CAPT, "accueil_3_grille_faite.png"), fullPage: true });

    console.log("7. Le lendemain : le joueur connaît la grille, les jeux remontent");
    const hautAvant = 480; // haut de la première tuile pour un nouveau joueur (mesuré à l'étape 1, rappelé ici pour le message)
    await fetch(BASE + "/__test/decaler?jours=1");
    await page.clock.install({ time: new Date(Date.now() + 86400000) });
    await page.goto(`${BASE}/?p=${A}`); await page.waitForSelector("#carte-jour"); await page.waitForTimeout(500);
    const cj = (await page.locator("#carte-jour").innerText()).replace(/\s+/g, " ");
    ok(/À jouer/.test(cj) && /16 mots, 4 groupes à retrouver, 4 erreurs permises\./.test(cj) && !/Une nouvelle grille chaque jour|une seule solution/.test(cj), "carte du jour : les règles tiennent en une ligne → " + cj);
    ok(await bas(page, "#carte-entr") <= await haut(page, "#nav-bas"), "deux rangées de tuiles entières sur le premier écran (haut de la première : " + await haut(page, "#carte-defi") + " px, contre " + hautAvant + " px à la première visite)");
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
    await ps.click('#nav-bas [data-ecran="jeux"]'); await ps.waitForSelector("#ecran-jeux:not(.hidden)");
    ok(!(await ps.evaluate(() => document.documentElement.scrollWidth > innerWidth)) && await ps.$$eval("#ecran-jeux .jeux-sommaire a", a => a.every(x => x.scrollWidth <= x.clientWidth + 1)), "onglet Jeux : sommaire sans débordement ni nom coupé");
    await fetch(BASE + "/__test/interrupteurs?chevaux=aucun&bac=aucun&amis=aucun&defi=aucun&puissance=aucun&cartes=aucun");
    await ps.goto(`${BASE}/?p=${C}`); await ps.waitForSelector("#carte-jour"); await ps.waitForTimeout(400);
    ok((await tuiles(ps)).join() === "expression,intrus,entr" && await ps.locator("#accueil-code").isHidden(), "jeux à plusieurs et Défi éteints : trois tuiles (" + (await tuiles(ps)).join(", ") + "), pas de ligne « code »");
    await ps.click('#nav-bas [data-ecran="jeux"]'); await ps.waitForSelector("#ecran-jeux:not(.hidden)");
    ok(await ps.locator("#jeux-sommaire-bac").count() === 0 && await ps.locator("#ecran-jeux .vers-amis").count() === 0, "onglet Jeux : ni case « Petit bac » ni renvoi vers Amis");
    await fetch(BASE + "/__test/interrupteurs");

    console.log("10. Démo");
    const { page: pd } = await nouveau();
    await pd.goto(`${BASE}/?demo=1`); await pd.waitForSelector("#carte-jour"); await pd.waitForTimeout(400);
    ok((await tuiles(pd)).join() === ORDRE.join() && /16 mots, 4 groupes/.test(await pd.locator("#carte-jour").innerText()), "démo : les huit tuiles, la carte de la grille garde ses règles");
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
