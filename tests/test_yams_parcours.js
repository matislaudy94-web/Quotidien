// Tests de bout en bout : le yams. Seul contre le robot (lancers, dés gardés, case notée, reprise, fins de partie) ;
// table à deux lancée depuis une conversation (dés du serveur vus par les deux, délai passé, bandeau, revanche, abandon,
// coupure de réseau) ; table à trois (code, lien d'un visiteur, départ avant que la table soit pleine) ; petit écran.
// Lancer : node tests/test_yams_parcours.js
const { chromium, devices } = require("playwright");
const { spawn } = require("child_process");
const fs = require("fs"), path = require("path");
const PORT = 8812, BASE = `http://localhost:${PORT}`;
const G = require(path.join(__dirname, "..", "grilles.json"));
const CAPT = process.env.CAPTURES || path.join(__dirname, "..", "captures_tests");
let echecs = 0;
const ok = (c, m, d) => { console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
const db = async () => (await fetch(BASE + "/__test/db")).json();
const outil = (u, corps) => fetch(`${BASE}/__test/${u}`, corps === undefined ? {} : { method: "POST", body: JSON.stringify(corps) }).then(r => r.text());
const rpc = async (nom, params) => (await fetch(`${BASE}/rest/v1/rpc/${nom}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) })).json();
const attendre = async (f, ms = 12000) => { const fin = Date.now() + ms; for (;;) { const r = await f().catch(() => null); if (r || Date.now() > fin) return r; await new Promise(x => setTimeout(x, 100)); } };
const sansDebord = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll("#ecran-yams *")].filter(e => e.offsetWidth && !e.closest("svg")).every(e => { const r = e.getBoundingClientRect(); return r.right <= innerWidth + 1 && r.left >= -1; }));
const hors = (page) => page.evaluate(() => [...document.querySelectorAll("#ecran-yams *")].filter(e => e.offsetWidth && !e.closest("svg")).filter(e => { const r = e.getBoundingClientRect(); return r.right > innerWidth + 1 || r.left < -1; }).map(e => e.tagName + "." + e.className + " " + Math.round(e.getBoundingClientRect().left) + "→" + Math.round(e.getBoundingClientRect().right)).slice(0, 6));
const bouton = (page, nom) => page.locator("#joueur-corps").getByRole("button", { name: nom });
const msg = (page) => page.locator("#ym-msg").innerText(), fin = (page) => page.locator("#ym-titre-fin").innerText({ timeout: 300 }), texteFin = (page) => page.locator("#ym-fin").innerText();
// Ce que l'écran montre : les cinq dés (0 : pas lancé), une case de la feuille (joueur, case), un total, les cases proposées.
const des = (page) => page.$$eval("#ym-des .ym-de", l => l.map(b => Number((b.getAttribute("aria-label").match(/: (\d)/) || [0, 0])[1])).join(""));
const cellule = (page, j, k) => page.locator(`[data-case="${j}-${k}"]`).innerText({ timeout: 300 }).then(t => t.trim()), total = (page, j) => page.locator(`[data-total="${j}"]`).innerText().then(Number);
const remplies = (page, j) => page.$$eval(`[data-case^="${j}-"]`, l => l.filter(c => c.textContent.trim() !== "").length);
const propose = (page, k) => page.locator(`.ym-case[data-k="${k}"]`).innerText({ timeout: 300 }).then(Number);
const lancer = async (page) => { const a = await page.locator("#ym-des .ym-de.roule, #ym-des .ym-de").count(); await page.click("#ym-lancer"); return a; };
const noter = async (page, k) => { await page.locator(`.ym-case[data-k="${k}"]`).click(); await page.click("#ym-noter"); };
const quitter = async (page) => { await page.click("#ym-quitter"); await page.click("#quitter-oui"); };
const choixFin = (page) => page.locator("#ym-fin .actions-fin button").allInnerTexts().then(l => l.map(t => t.trim()).join(" | "));

(async () => {
  const srv = spawn("node", [path.join(__dirname, "serveur_test.js")], { env: { ...process.env, PORT: String(PORT) }, stdio: "inherit" });
  await new Promise(r => setTimeout(r, 800));
  const browser = await chromium.launch(), erreurs = []; let session = null, coupure = false;
  // Contre le robot, les dés sont tirés sur le téléphone : le test les choisit (window.__des, vidé au fur et à mesure ;
  // vide, les dés sont tirés au sort) et fait jouer le robot sans pauses.
  const telephone = async (nom, options = devices["iPhone 13"]) => {
    const ctx = await browser.newContext(options); await ctx.addInitScript(() => { try { localStorage.setItem("quotidien_regles_vues", "true"); delete Navigator.prototype.share; } catch (e) {}
      window.__des = []; window.QuotidienYamsAlea = Object.assign(() => window.__des.length ? (window.__des.shift() - 0.5) / 6 : Math.random(), { vite: true }); });
    const page = await ctx.newPage(); page.on("pageerror", e => erreurs.push(nom + " " + e)); page.on("console", m => { if (m.type() === "error" && !coupure) erreurs.push(nom + " " + m.text()); }); return page;
  };
  const joueur = async (pseudo, avatar, options) => {
    const page = await telephone(pseudo, options), [{ id }] = await rpc("a_creer_participants", { code: "code-test", p_session: session.id, n: 1 });
    await page.goto(`${BASE}/?p=${id}`); await page.waitForSelector("#nav-bas:not(.hidden)"); await page.evaluate(([i, a]) => window.QuotidienAvatar.enregistrer(i, Object.assign({ choisi: true }, a)), [id, avatar]); await page.reload();
    await page.click('#nav-bas [data-ecran="amis"]'); await page.fill("#amis-champ-pseudo", pseudo); await page.click("#amis-form-profil button[type=submit]"); await page.waitForSelector("#amis-code", { state: "attached" }); return page;
  };
  const profil = async (ps) => (await db()).amis_profils.find(x => x.pseudo === ps), table = async (c) => JSON.parse(await outil(`ym_lire?code=${c}`));
  const lier = async (a, b) => { const x = await profil(a), y = await profil(b); await rpc("am_ajouter", { p_joueur: x.joueur, p_code: y.code }); await rpc("am_ajouter", { p_joueur: y.joueur, p_code: x.code }); };
  const imposer = (page, l) => page.evaluate((x) => { window.__des.push(...x); }, l);
  fs.mkdirSync(CAPT, { recursive: true });
  const photo = (page, nom, plus) => page.screenshot(Object.assign({ path: path.join(CAPT, nom + ".png") }, plus));
  try {
    const cal = {}; G.forEach((gr, i) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + i); cal[new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(d)] = gr.id; });
    session = await rpc("a_creer_session", { code: "code-test", p_nom: "Yams", p_calendrier: cal });
    const [pa, pb] = await Promise.all([joueur("Alice", { espece: "chat", costume: "pirate" }), joueur("Bob", { espece: "renard", fond: "ciel" }, { ...devices["iPhone SE"], viewport: { width: 320, height: 568 } })]);
    await lier("Alice", "Bob");

    console.log("1. Seul contre le robot");
    await pa.click('#nav-bas [data-ecran="accueil"]'); ok(/Yams[\s\S]*Seul ou jusqu'à 4/.test(await pa.locator("#carte-yams").innerText()), "l'accueil a sa tuile « Yams »", await pa.locator("#carte-yams").innerText());
    await pa.click("#btn-yams"); await pa.waitForSelector(".p4-niveaux"); await pa.waitForTimeout(300); await photo(pa, "ym_1_accueil", { fullPage: true });
    ok(await pa.locator("[data-niveau]").count() === 3 && /Facile[\s\S]*Moyen[\s\S]*Difficile/.test(await pa.locator(".p4-niveaux").innerText()) && /règles en bref/.test(await pa.locator("#ecran-yams").innerText()) && await sansDebord(pa), "de l'accueil, un geste : les trois niveaux, et les règles en bref");
    await pa.click('[data-niveau="facile"]'); await pa.waitForSelector("#ym-lancer");
    ok(/À toi ! Lance les dés/.test(await msg(pa)) && await des(pa) === "00000" && await pa.locator("#ym-des .ym-de:disabled").count() === 5 && await pa.locator(".ym-case").count() === 0 && !await pa.locator("#nav-bas").isVisible() && await total(pa, 0) === 0 && await total(pa, 1) === 0,
      "un geste de plus : la partie est lancée, je commence, les dés attendent", await msg(pa));
    ok(await pa.locator("table.ym-feuille").count() === 2 && await pa.evaluate(() => { const t = [...document.querySelectorAll("table.ym-feuille")].map(x => x.getBoundingClientRect()); return Math.abs(t[0].top - t[1].top) < 2 && t[1].left > t[0].right; })
      && await pa.evaluate(() => document.querySelector("#ym-main").getBoundingClientRect().bottom <= innerHeight + 1) && await sansDebord(pa), "à deux, la feuille tient en deux moitiés côte à côte ; les dés et le bouton sont à l'écran, rien ne déborde");
    await imposer(pa, [6, 6, 2, 3, 4]); await lancer(pa); await pa.waitForSelector(".ym-case");
    ok(await des(pa) === "66234" && await pa.locator(".ym-case").count() === 13 && await propose(pa, 5) === 12 && await propose(pa, 12) === 21 && await propose(pa, 1) === 2 && await propose(pa, 8) === 0 && await pa.locator(".ym-case.zero").count() === 8,
      "premier lancer : cinq dés, et chaque case vide de ma grille montre ce qu'ils y vaudraient (Deux 2, Six 12, Chance 21, Full 0)", await des(pa));
    ok(/Tout relancer[\s\S]*encore 2/.test(await pa.locator("#ym-lancer").innerText()) && await pa.locator("#ym-noter").isDisabled() && /Choisis une case/.test(await pa.locator("#ym-noter").innerText()) && /Touche les dés à garder/.test(await msg(pa)), "je peux relancer (encore 2 fois) ou choisir une case"); await photo(pa, "ym_2_lancer");
    await pa.locator(".ym-de").nth(0).click(); await pa.locator(".ym-de").nth(1).click();
    ok(await pa.locator(".ym-de.garde").count() === 2 && await pa.locator(".ym-de").nth(0).getAttribute("aria-pressed") === "true" && /Relancer 3 dés/.test(await pa.locator("#ym-lancer").innerText()), "je touche deux dés : ils sont gardés, le bouton relance les trois autres");
    await pa.locator(".ym-de").nth(1).click(); ok(await pa.locator(".ym-de.garde").count() === 1 && /Relancer 4 dés/.test(await pa.locator("#ym-lancer").innerText()), "toucher encore un dé gardé le remet en jeu"); await pa.locator(".ym-de").nth(1).click();
    await imposer(pa, [6, 1, 1]); await lancer(pa); await attendre(async () => await des(pa) === "66611");
    ok(await des(pa) === "66611" && await propose(pa, 8) === 25 && await pa.locator(".ym-de.garde").count() === 2 && /encore 1/.test(await pa.locator("#ym-lancer").innerText()), "relance : les deux 6 gardés n'ont pas bougé ; 6 6 6 1 1, le Full vaut 25", await des(pa)); await photo(pa, "ym_3_garde");
    for (const i of [2, 3, 4]) await pa.locator(".ym-de").nth(i).click(); ok(await pa.locator("#ym-lancer").isDisabled() && /Tout est gardé/.test(await pa.locator("#ym-lancer").innerText()), "tous les dés gardés : rien à relancer");
    await pa.locator('.ym-case[data-k="12"]').click(); ok(await pa.locator(".ym-case.choisie").count() === 1 && /Noter 20 · Chance/.test(await pa.locator("#ym-noter").innerText()) && /Valide ta case/.test(await msg(pa)) && await cellule(pa, 0, 12).catch(() => "") === "", "je touche une case : elle est choisie, rien n'est encore noté", await pa.locator("#ym-noter").innerText());
    await pa.locator('.ym-case[data-k="8"]').click(); ok(await pa.locator(".ym-case.choisie").count() === 1 && /Noter 25 · Full/.test(await pa.locator("#ym-noter").innerText()), "je change d'avis : une seule case choisie à la fois"); await photo(pa, "ym_4_choix");
    await pa.click("#ym-noter");
    ok(await attendre(async () => await cellule(pa, 0, 8) === "25" && await total(pa, 0) === 25) && await attendre(async () => await remplies(pa, 1) === 1 && await pa.locator("#ym-lancer").count() === 1 && /À toi/.test(await msg(pa))),
      "« Noter » : 25 points dans ma grille ; le robot joue son tour (il lance, garde, note), puis c'est de nouveau à moi", [await total(pa, 0), await remplies(pa, 1)]);
    ok(await total(pa, 1) === Number(await pa.$$eval('[data-case^="1-"]', l => l.map(c => c.textContent.trim()).filter(Boolean)[0])), "le total du robot suit sa case");
    // Trois lancers, puis une case qui ne correspond pas : elle est barrée.
    await imposer(pa, [1, 2, 3, 4, 6]); await lancer(pa); await pa.waitForSelector(".ym-case"); await imposer(pa, [1, 2, 3, 4, 6]); await lancer(pa); await attendre(async () => /encore 1/.test(await pa.locator("#ym-lancer").innerText())); await imposer(pa, [1, 2, 3, 4, 6]); await lancer(pa);
    ok(await attendre(async () => await pa.locator("#ym-lancer").count() === 0 && /Plus de lancer/.test(await msg(pa))) && await pa.locator("#ym-des .ym-de:disabled").count() === 5 && await des(pa) === "12346", "trois lancers : plus de bouton pour relancer, il faut choisir une case", await msg(pa));
    await pa.locator('.ym-case[data-k="10"]').click(); await pa.locator('.ym-case[data-k="10"]').click();
    ok(await attendre(async () => await cellule(pa, 0, 10) === "0") && await pa.locator('[data-case="0-10"].ym-barre').count() === 1 && await total(pa, 0) === 25, "toucher deux fois la même case la valide ; 1 2 3 4 6 en Grande suite : la case est barrée, 0 point");
    await attendre(async () => await pa.locator("#ym-lancer").count() === 1 && await remplies(pa, 1) === 2);
    await pa.goBack(); ok(/Êtes-vous sûr de quitter/.test(await pa.locator("#quitter-titre").innerText()) && /24 heures/.test(await pa.locator("#quitter-texte").innerText()), "retour du téléphone : la même question que dans les autres jeux"); await pa.click("#quitter-non"); ok(await remplies(pa, 0) === 2, "« Non » : la partie continue");
    await quitter(pa); await pa.waitForSelector("#parties-en-cours"); ok(/Yams[\s\S]*niveau facile/.test(await pa.locator('[data-partie="yams"]').innerText()) && /Partie en cours/.test(await pa.locator("#carte-yams").innerText()), "« Oui » : accueil, « Parties en cours », et la tuile le dit");
    await pa.click('[data-partie="yams"] [data-reprendre]'); await pa.waitForSelector("#ym-lancer"); ok(await cellule(pa, 0, 8) === "25" && await cellule(pa, 0, 10) === "0" && await remplies(pa, 1) === 2, "« Reprendre » : la partie est gardée");
    await imposer(pa, [5, 5, 5, 2, 1]); await lancer(pa); await pa.waitForSelector(".ym-case"); await pa.reload(); await pa.click("#btn-yams"); await pa.click("#ym-reprendre"); await pa.waitForSelector(".ym-case");
    ok(await des(pa) === "55521" && /encore 2/.test(await pa.locator("#ym-lancer").innerText()) && await propose(pa, 4) === 15, "page rechargée au milieu d'un tour : les dés lancés et le nombre de lancers sont gardés (on ne retire pas ses dés)", await des(pa));
    const cle = await pa.evaluate(() => Object.keys(localStorage).find(k => k.startsWith("quotidien_yams_")));
    const reprendre = async (solo) => { if (await pa.locator("#ym-quitter").count()) { await pa.click("#ym-quitter"); if (await pa.locator("#dlg-quitter").evaluate(d => d.open).catch(() => false)) await pa.click("#quitter-oui"); }
      await pa.evaluate(([k, s]) => { const e = JSON.parse(localStorage.getItem(k)); e.solo = Object.assign({ des: [], lancers: 0, maj: Date.now() }, s); localStorage.setItem(k, JSON.stringify(e)); }, [cle, solo]); await pa.reload(); await pa.click("#btn-yams"); await pa.click("#ym-reprendre"); await pa.waitForSelector("#ym-des"); };
    // Dernière case, et la victoire (avec le bonus).
    const MOI = [3, 6, 9, 12, 15, 18, 20, 0, 25, 30, 0, 0, -1], ROBOT = [5, 5, 5, 5, 5, 5, 5, 5, 0, 0, 0, 0, 5];
    await reprendre({ niveau: "facile", grilles: [MOI, ROBOT], tour: 0 }); await pa.waitForSelector("#ym-lancer");
    ok(await pa.locator('[data-bonus="0"]').innerText() === "+35" && /^30\s*\/63$/.test(await pa.locator('[data-bonus="1"]').innerText()) && await total(pa, 0) === 173 && await total(pa, 1) === 45, "63 points sur les six premières cases : bonus de 35 acquis ; sinon le compteur dit où on en est", await pa.locator('[data-bonus="1"]').innerText());
    await imposer(pa, [6, 6, 6, 6, 5]); await lancer(pa); await pa.waitForSelector(".ym-case"); ok(await pa.locator(".ym-case").count() === 1, "il ne me reste qu'une case"); await noter(pa, 12); await attendre(() => fin(pa)); await pa.waitForTimeout(900); await photo(pa, "ym_5_victoire");
    ok(/Tu gagnes/.test(await fin(pa)) && /Toi 202 · Robot 45/.test(await texteFin(pa)) && /Nouveau record : 202 points/.test(await texteFin(pa)) && /1 victoire sur 1/.test(await texteFin(pa)) && await pa.locator("#nav-bas").isVisible() && await pa.locator("#ym-main").isHidden(),
      "toutes les cases sont notées : victoire, les totaux, le record et le bilan du niveau", await texteFin(pa));
    ok(await choixFin(pa) === "Passer au niveau moyen | Rejouer | Niveaux et amis | Autres jeux" && await pa.locator("#ym-fin .btn.primary").innerText() === "Passer au niveau moyen" && await pa.locator("table.ym-feuille").count() === 2 && await sansDebord(pa), "fin gagnée : le niveau au-dessus en avant, puis rejouer, le menu du jeu et les autres jeux ; la feuille reste visible", await choixFin(pa));
    await pa.getByRole("button", { name: "Passer au niveau moyen" }).click(); ok(await attendre(async () => await pa.locator("#ym-lancer").count() === 1 && await remplies(pa, 0) === 0) && /moyen/i.test(await pa.locator(".ch-entete").innerText()), "« Passer au niveau moyen » enchaîne");
    await reprendre({ niveau: "difficile", grilles: [[1, 2, 3, 4, 5, 6, 0, 0, 0, 0, 0, 0, -1], [3, 6, 9, 12, 15, 18, 20, 20, 25, 30, 40, 0, 20]], tour: 0 }); await imposer(pa, [1, 1, 1, 2, 2]); await lancer(pa); await pa.waitForSelector(".ym-case"); await noter(pa, 12);
    ok(await attendre(async () => /Le robot gagne/.test(await fin(pa))) && /Robot 253 · Toi 28/.test(await texteFin(pa)) && await choixFin(pa) === "Rejouer | Niveaux et amis | Autres jeux" && await pa.locator("#ym-fin .btn.primary").innerText() === "Rejouer", "fin perdue au plus haut niveau : rejouer, le menu du jeu, les autres jeux", await texteFin(pa));
    await reprendre({ niveau: "moyen", grilles: [[1, 2, 3, 4, 5, 6, 0, 0, 0, 0, 0, 0, 9], [1, 2, 3, 4, 5, 6, 0, 0, 0, 0, 0, -1, 9]], tour: 1 });
    ok(await attendre(async () => /Égalité|Le robot gagne/.test(await fin(pa))) && await remplies(pa, 1) === 13, "au robot de noter sa dernière case : il le fait seul, et la partie se termine", await fin(pa).catch(() => ""));
    await pa.getByRole("button", { name: "Autres jeux" }).click(); await pa.waitForSelector("#ecran-accueil:not(.hidden)"); ok(await pa.locator("#carte-puissance").isVisible() && await pa.locator("#parties-en-cours").count() === 0 && /Record : 202 points/.test(await pa.locator("#carte-yams").innerText()), "« Autres jeux » ramène à l'accueil des jeux, sans partie en cours ; la tuile garde le record"); await pa.click("#btn-yams");
    ok(/Ton record : 202 points/.test(await pa.locator("#ecran-yams").innerText()) && /1 victoire sur 1/.test(await pa.locator('[data-niveau="facile"]').innerText()), "l'accueil du yams rappelle le record et le bilan de chaque niveau");
    // La partie du niveau moyen a compté aussi : la main tourne d'une partie à l'autre, pas niveau par niveau.
    const commence = () => pa.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k => k.startsWith("quotidien_commence_")))).yams); ok(await commence() === 1, "deux parties lancées, à deux niveaux différents : j'ai commencé la première, le robot la deuxième");
    await pa.evaluate(() => { const k = Object.keys(localStorage).find(x => x.startsWith("quotidien_commence_")); localStorage.setItem(k, '{"yams":0}'); });
    // Celle d'après, au niveau facile : le robot commence. Puis l'abandon.
    await pa.click('[data-niveau="facile"]'); ok(await attendre(async () => await remplies(pa, 1) === 1 && await pa.locator("#ym-lancer").count() === 1 && await remplies(pa, 0) === 0), "une partie sur deux, c'est le robot qui commence");
    await pa.click("#ym-abandon"); ok(/Le robot la gagne/.test(await pa.locator("#quitter-texte").innerText()), "contre le robot aussi, on peut abandonner : confirmation"); await pa.click("#quitter-oui");
    ok(await attendre(async () => /Le robot gagne par abandon/.test(await fin(pa))) && /1 victoire sur 2/.test(await texteFin(pa)) && await choixFin(pa) === "Rejouer | Essayer le niveau moyen | Niveaux et amis | Autres jeux", "abandon : la partie est comptée perdue ; le niveau au-dessus reste proposé", await texteFin(pa));
    await pa.click("#ym-accueil"); await pa.click('[data-niveau="difficile"]'); await attendre(async () => await pa.locator("#ym-lancer").count() === 1); await quitter(pa); await pa.waitForSelector("#parties-en-cours");
    await pa.click('[data-partie="yams"] [data-supprimer]'); await pa.click("#quitter-oui"); ok(await pa.locator('[data-partie="yams"]').count() === 0, "« Supprimer » efface la partie gardée");
    await pa.evaluate((k) => { const e = JSON.parse(localStorage.getItem(k)); e.solo = { niveau: "facile", grilles: [Array(13).fill(-1), Array(13).fill(-1)], tour: 0, des: [], lancers: 0, maj: Date.now() - 25 * 3600000 }; localStorage.setItem(k, JSON.stringify(e)); }, cle); await pa.reload(); await pa.click("#btn-yams");
    await pa.waitForSelector("#ecran-yams [data-niveau]"); ok(await pa.locator("#ym-reprendre").count() === 0 && await pa.locator("[data-niveau]").count() === 3, "25 heures plus tard, la partie est abandonnée");
    ok((await db()).ym_salons.length === 0, "contre le robot, rien n'est envoyé au serveur");

    console.log("2. Une table à deux depuis la conversation");
    await pa.click('#nav-bas [data-ecran="amis"]'); await pa.locator("#amis-zone li", { hasText: "Bob" }).locator(".btn-ecrire").click(); await pa.waitForSelector("#conv-titre b"); await pa.waitForFunction(() => /Bob/.test(document.querySelector("#conv-titre").textContent));
    await pa.click("#conv-jouer"); await bouton(pa, /Yams/).click(); await pa.waitForTimeout(250); await photo(pa, "ym_6_rythme");
    ok(/À quel rythme/.test(await pa.locator("#joueur-titre").innerText()) && await pa.locator("#joueur-corps button").count() === 4 && /Tranquille[\s\S]*En direct · 60 secondes[\s\S]*Éclair · 30 secondes/.test(await pa.locator("#joueur-corps").innerText()), "« Jouer », « Yams » : à deux dans la conversation, on ne choisit que le rythme (tranquille, 60 ou 30 secondes par tour)", await pa.locator("#joueur-corps").innerText());
    await bouton(pa, /En direct/).click(); await pa.waitForSelector("#ym-code"); const C = await pa.locator("#ym-code").innerText(); await photo(pa, "ym_7_attente");
    ok(!await pa.locator("#dlg-joueur").evaluate(d => d.open) && (await table(C)).delai === 60 && (await table(C)).places === 2 && /En attente des joueurs \(1\/2\)/.test(await pa.locator("#ecran-yams").innerText()) && await pa.locator("#ym-demarrer").count() === 0, "la table attend Bob (2 places, 60 secondes par tour)");
    await outil(`ym_premier?code=${C}&siege=0`);
    await pb.waitForSelector("#invitation:not(.hidden)"); ok(/Alice t'attend au yams/.test(await pb.locator("#invitation").innerText()), "Bob reçoit le bandeau « Alice t'attend au yams »", await pb.locator("#invitation").innerText());
    await pb.locator("#conv-liste [data-conv]").click(); await pb.waitForSelector(".conv-carte [data-partie]"); await photo(pb, "ym_8_carte");
    ok(/Yams[\s\S]*1\/2 joueurs · 60 secondes par tour/.test(await pb.locator(".conv-carte").innerText()) && await pb.locator(".conv-carte [data-partie]").innerText() === "Rejoindre", "et la carte dans la conversation", await pb.locator(".conv-carte").innerText());
    await outil(`ym_des?code=${C}`, [[4, 4, 2, 5, 6], [4, 4, 4, 4, 1]]);
    await pb.locator(".conv-carte [data-partie]").click(); await Promise.all([pa, pb].map(p => p.waitForSelector("#ym-des")));
    ok(await attendre(async () => /À toi ! Lance les dés/.test(await msg(pa)) && /À Alice de jouer/.test(await msg(pb))) && (await table(C)).partie === 1, "un toucher : la table est pleine, la partie commence chez les deux");
    ok(await pb.locator("#ym-lancer").count() === 0 && await pb.locator(".ym-case").count() === 0 && await pb.locator("#ym-des .ym-de:disabled").count() === 5 && /^(1:00|0:5\d)$/.test(await pa.locator("#ym-chrono").innerText()) && /^(1:00|0:5\d)$/.test(await pb.locator("#ym-chrono").innerText()),
      "pas mon tour : rien à toucher ; le temps du tour s'affiche chez les deux", [await pa.locator("#ym-chrono").innerText(), await pb.locator("#ym-chrono").innerText()]);
    ok(await pb.locator("table.ym-feuille").count() === 2 && await pb.evaluate(() => { const t = [...document.querySelectorAll("table.ym-feuille")].map(x => x.getBoundingClientRect()); return Math.abs(t[0].top - t[1].top) < 2 && t[1].left > t[0].right; }) && await sansDebord(pb) && await sansDebord(pa), "à 320 px aussi, la feuille tient en deux moitiés côte à côte, et rien ne déborde"); await photo(pb, "ym_9_table_petit");
    await lancer(pa); ok(await attendre(async () => await des(pa) === "44256" && await des(pb) === "44256") && await pb.locator(".ym-case").count() === 0 && await pa.locator(".ym-case").count() === 13, "Alice lance : le serveur tire les dés, les deux téléphones voient les mêmes", [await des(pa), await des(pb)]);
    await pa.locator(".ym-de").nth(0).click(); await pa.locator(".ym-de").nth(1).click(); await lancer(pa);
    ok(await attendre(async () => await des(pa) === "44441" && await des(pb) === "44441") && (await table(C)).lancers === 2, "elle garde ses deux 4 et relance : les dés gardés restent, le serveur relance les trois autres", await des(pa)); await photo(pa, "ym_10_table");
    await noter(pa, 7);
    ok(await attendre(async () => await cellule(pb, 0, 7) === "17" && await total(pb, 0) === 17 && /À toi ! Lance les dés/.test(await msg(pb))) && await cellule(pa, 0, 7) === "17" && /À Bob de jouer/.test(await msg(pa)) && (await table(C)).membres[0].grille[7] === 17,
      "elle note son carré : 17 points comptés par le serveur, visibles chez Bob ; à lui de jouer", await msg(pb));
    ok(await pb.locator('[data-case="0-7"].ym-vient').count() === 1 && await pb.locator(".ym-joueur.actif .ym-nom").innerText() === "Toi" && await pa.locator(".ym-joueur.actif .ym-nom").innerText() === "Bob", "la case qui vient d'être notée est surlignée ; le joueur dont c'est le tour est allumé");
    // Bob joue, puis s'en va : au tour d'Alice, puis de nouveau au sien, le bandeau le prévient.
    await outil(`ym_des?code=${C}`, [[1, 2, 3, 4, 5]]); await lancer(pb); await pb.waitForSelector(".ym-case"); ok(await propose(pb, 10) === 40 && await sansDebord(pb), "Bob lance : grande suite servie, 40 points proposés ; rien ne déborde à 320 px avec les cases à toucher"); await photo(pb, "ym_11_cases_petit");
    await noter(pb, 10); await attendre(async () => /À toi/.test(await msg(pa)));
    await pb.click("#ym-quitter"); ok(/La partie continue sans toi[\s\S]*le serveur joue ton tour/.test(await pb.locator("#quitter-texte").innerText()), "quitter une partie en direct : la question prévient que le serveur jouera mon tour", await pb.locator("#quitter-texte").innerText()); await pb.click("#quitter-oui"); await pb.waitForSelector("#conv-fil"); ok(true, "« Quitter » ramène à la conversation");
    ok(await attendre(async () => /Yams[\s\S]*2\/2 joueurs/.test(await pb.locator(".conv-carte").innerText())) && await pb.locator(".conv-carte [data-partie]").innerText() === "Ouvrir", "la carte : table pleine, « Ouvrir »", await pb.locator(".conv-carte").innerText());
    await pb.click("#conv-retour"); await pb.click('#nav-bas [data-ecran="accueil"]'); await outil(`ym_absents?code=${C}&pseudo=Bob`);
    await outil(`ym_des?code=${C}`, [[2, 2, 3, 3, 6]]); await lancer(pa); await pa.waitForSelector(".ym-case"); await noter(pa, 1);
    await pb.waitForSelector("#invitation:not(.hidden)"); ok(/Alice t'attend au yams/.test(await pb.locator("#invitation").innerText()), "c'est à Bob, qui est ailleurs dans Quotidien : le bandeau le prévient", await pb.locator("#invitation").innerText());
    ok(/Bob est absent/.test(await msg(pa)), "Alice voit que Bob est absent : le serveur jouera son tour à la fin du délai", await msg(pa));
    // Bob ne vient pas : le délai passe, le serveur joue pour lui.
    await outil(`ym_des?code=${C}`, [[6, 6, 6, 5, 5]]); await outil(`ym_temps?code=${C}&ms=61000`);
    ok(await attendre(async () => await cellule(pa, 1, 6) === "28" && /À toi/.test(await msg(pa))) && (await table(C)).membres[1].auto === true, "60 secondes sans jouer : le serveur lance pour Bob et note là où les dés rapportent le plus (6 6 6 5 5 : Brelan, 28), la main revient à Alice", await msg(pa));
    await outil(`ym_des?code=${C}`, [[1, 1, 3, 4, 6]]); await lancer(pa); await pa.waitForSelector(".ym-case"); await noter(pa, 0);
    ok(await attendre(async () => /^0:0[0-5]$/.test(await pa.locator("#ym-chrono").innerText()), 3000), "Bob est toujours absent : son tour ne dure plus que 5 secondes", await pa.locator("#ym-chrono").innerText());
    await pb.click("#inv-oui"); await pb.waitForSelector("#ym-des");
    ok(await attendre(async () => /À toi ! Lance les dés/.test(await msg(pb)) && /^(1:00|0:5\d)$/.test(await pb.locator("#ym-chrono").innerText())) && await cellule(pb, 1, 6) === "28" && (await table(C)).membres[1].auto === false, "« Rejoindre » : Bob retrouve la table, sa case jouée par le serveur, et tout son délai", await pb.locator("#ym-chrono").innerText());
    // Coupure de réseau pendant un lancer : rien n'est perdu, rien n'est joué deux fois.
    coupure = true; await pb.context().setOffline(true); await pb.click("#ym-lancer");
    ok(await attendre(async () => /Connexion impossible/.test(await pb.locator("body > .bulle").innerText({ timeout: 300 }).catch(() => "")), 8000) && await des(pb) === "00000" && (await table(C)).lancers === 0, "hors ligne : le lancer ne part pas, le jeu le dit");
    await pb.context().setOffline(false); await outil(`ym_des?code=${C}`, [[3, 3, 3, 3, 3]]); await attendre(async () => await pb.locator("#ym-lancer:not(:disabled)").count() === 1); await lancer(pb);
    ok(await attendre(async () => await des(pb) === "33333") && (await table(C)).lancers === 1, "le réseau revient : le lancer passe, une seule fois"); coupure = false;
    await noter(pb, 11); ok(await attendre(async () => await cellule(pa, 1, 11) === "50" && await total(pa, 1) === 118), "un yams : 50 points", await total(pa, 1));
    // Fin de partie : le test remplit les grilles, chacun note sa dernière case.
    await outil(`ym_grille?code=${C}&siege=0`, [3, 6, 9, 12, 15, 18, 20, 17, 25, 30, 40, 0, -1]); await outil(`ym_grille?code=${C}&siege=1`, [1, 2, 3, 4, 5, 6, 10, 0, 25, 0, 40, 50, -1]);
    await outil(`ym_des?code=${C}`, [[6, 6, 5, 5, 4], [1, 1, 1, 1, 2]]);
    await pa.waitForSelector("#ym-lancer"); await lancer(pa); await pa.waitForSelector(".ym-case"); await noter(pa, 12); await pb.waitForSelector("#ym-lancer"); await lancer(pb); await pb.waitForSelector(".ym-case"); await noter(pb, 12);
    ok(await attendre(async () => /Tu gagnes/.test(await fin(pa)) && /Alice gagne/.test(await fin(pb))), "dernières cases : gagné d'un côté, perdu de l'autre", [await fin(pa).catch(() => ""), await fin(pb).catch(() => "")]); await pb.waitForTimeout(900); await photo(pb, "ym_12_defaite"); await photo(pa, "ym_12_victoire");
    ok(/Toi 256 · Bob 152/.test(await texteFin(pa)) && /Alice 256 · Toi 152/.test(await texteFin(pb)) && /Victoires : toi 1 · Bob 0/.test(await texteFin(pa)) && await choixFin(pa) === "Revanche | Retour à la conversation | Autres jeux" && await choixFin(pb) === "Revanche | Retour au yams | Autres jeux" && await pa.locator("#ym-chrono").isHidden(),
      "les totaux (bonus compris), le score de la table ; revanche, retour (à la conversation, ou au yams pour qui est venu par le bandeau), autres jeux", await texteFin(pb));
    const tC = await table(C); ok(tC.gagnant === 0 && tC.fin === "grille" && tC.membres.every(m => m.parties === 1) && tC.membres[0].victoires === 1, "la partie n'est comptée qu'une fois");
    await Promise.all([pa.click("#ym-revanche"), pb.click("#ym-revanche").catch(() => {})]);
    ok(await attendre(async () => /partie 2/i.test(await pa.locator(".ch-entete").innerText()) && /À toi ! Lance les dés/.test(await msg(pb)) && /À Bob de jouer/.test(await msg(pa))) && (await table(C)).partie === 2 && await remplies(pa, 0) === 0, "revanche demandée par les deux : une seule partie, grilles vides, et c'est Bob qui commence");
    await pb.click("#ym-abandon"); ok(/Alice la gagne/.test(await pb.locator("#quitter-texte").innerText()), "abandonner demande confirmation"); await pb.click("#quitter-oui");
    ok(await attendre(async () => /Tu gagnes par abandon/.test(await fin(pa)) && /Alice gagne par abandon/.test(await fin(pb))), "abandon à deux : l'autre gagne");
    await pa.click("#ym-accueil"); await pa.waitForSelector(".conv-palmares:not(.hidden)"); const pal = await pa.locator("#conv-palmares").innerText(); await photo(pa, "ym_13_bilan");
    ok(/2 parties : toi 2/.test(pal) && /2 parties : toi 2/.test(await pa.locator(".conv-carte").innerText()), "retour à la conversation : le total des parties y est", pal);

    console.log("3. Une table à trois : code, lien, départ");
    await pa.goto(pa.url()); await pb.goto(pb.url()); await pa.click('#nav-bas [data-ecran="amis"]'); await pa.click("#amis-creer-btn"); await pa.click("#jeu-yams-table-btn"); await pa.waitForTimeout(250);
    ok(/Combien de joueurs/.test(await pa.locator("#joueur-titre").innerText()) && /2 joueurs[\s\S]*3 joueurs[\s\S]*4 joueurs/.test(await pa.locator("#joueur-corps").innerText()), "depuis « Créer une partie » : d'abord le nombre de joueurs", await pa.locator("#joueur-corps").innerText());
    await bouton(pa, /3 joueurs/).click(); ok(/À quel rythme/.test(await pa.locator("#joueur-titre").innerText()), "puis le rythme"); await bouton(pa, /Tranquille/).click(); await pa.waitForSelector("#ym-code"); const T = await pa.locator("#ym-code").innerText();
    ok(/En attente des joueurs \(1\/3\)/.test(await pa.locator("#ecran-yams").innerText()) && /partie tranquille/.test(await pa.locator("#ecran-yams").innerText()) && await pa.locator("#ym-amis").count() === 1 && await pa.locator("#ecran-yams .linkbox input").inputValue() === `${BASE}/?yams=${T}` && /Tu peux quitter cet écran/.test(await pa.locator("#ecran-yams").innerText()),
      "la table attend : un lien à envoyer, les amis en ligne à inviter ; en partie tranquille, on peut quitter l'écran");
    await outil(`ym_premier?code=${T}&siege=0`);
    await pb.click('#nav-bas [data-ecran="amis"]'); await pb.fill("#rejoindre-code", T); await pb.click("#rejoindre-form button[type=submit]"); await pb.waitForSelector("#ym-code");
    ok(await attendre(async () => /\(2\/3\)/.test(await pa.locator("#ecran-yams").innerText()) && /Commencer à 2/.test(await pa.locator("#ym-demarrer").innerText())) && await pb.locator("#ym-demarrer").count() === 0 && /quand Alice la lance/.test(await pb.locator("#ecran-yams").innerText()),
      "« Rejoindre une partie » connaît les codes de table ; à deux sur trois, l'hôte (et lui seul) peut lancer sans attendre", await pb.locator("#ecran-yams").innerText()); await photo(pa, "ym_14_attente_trois");
    const pv = await telephone("Visiteur"); await pv.goto(`${BASE}/?yams=${T}`); await pv.waitForSelector("#ym-champ-pseudo"); await photo(pv, "ym_15_visiteur");
    ok(/Alice t'invite à sa table/.test(await pv.locator("#ecran-yams").innerText()) && /Une partie de yams à 3 · partie tranquille/.test(await pv.locator("#ecran-yams").innerText()) && !await pv.locator("#nav-bas").isVisible() && /tu joues seulement au yams/.test(await pv.locator("#ecran-yams").innerText()), "un visiteur ouvre le lien : l'invitation, rien d'autre", await pv.locator("#ecran-yams").innerText());
    await pv.fill("#ym-champ-pseudo", "bob"); await pv.click("#ym-form-rejoindre button"); await attendre(async () => /déjà ce pseudo/.test(await pv.locator("#ym-err").innerText())); await pv.fill("#ym-champ-pseudo", "Zoé"); await pv.click("#ym-form-rejoindre button");
    await Promise.all([pa, pb, pv].map(p => p.waitForSelector("#ym-des")));
    ok(await attendre(async () => /À toi ! Lance les dés/.test(await msg(pa)) && /À Alice de jouer/.test(await msg(pv))) && (await table(T)).partie === 1 && (await table(T)).membres.length === 3, "pseudo déjà pris refusé ; puis la table est pleine : la partie commence chez les trois");
    ok(await pb.locator("table.ym-feuille").count() === 1 && await pb.locator("table.ym-feuille thead th").count() === 3 && await pb.locator(".ym-joueur").count() === 3 && await pa.locator("#ym-chrono").isHidden() && await sansDebord(pb) && await sansDebord(pa) && await sansDebord(pv),
      "à trois, la feuille est un seul tableau à trois colonnes ; pas de chrono en partie tranquille ; rien ne déborde, même à 320 px", [await pb.locator("table.ym-feuille").count(), await pb.locator("table.ym-feuille thead th").count(), await pb.locator(".ym-joueur").count(), await pa.locator("#ym-chrono").isHidden(), await sansDebord(pb), await sansDebord(pa), await sansDebord(pv), await hors(pb)]); await photo(pb, "ym_16_trois_petit");
    const tour = async (page, k, d) => { await outil(`ym_des?code=${T}`, [d]); await page.waitForSelector("#ym-lancer"); await lancer(page); await page.waitForSelector(".ym-case"); await noter(page, k); };
    await tour(pa, 5, [6, 6, 6, 1, 2]); await tour(pb, 4, [5, 5, 1, 2, 3]); await tour(pv, 12, [6, 5, 4, 2, 2]);
    ok(await attendre(async () => await cellule(pa, 2, 12) === "19" && /À toi/.test(await msg(pa)) && await cellule(pv, 0, 5) === "18" && await cellule(pv, 1, 4) === "10" && await total(pb, 2) === 19), "chacun son tour, dans l'ordre des sièges ; les trois grilles se voient sur les trois téléphones", [await msg(pa), await table(T)]); await photo(pa, "ym_17_trois");
    await pa.click("#ym-quitter"); ok(/La partie t'attend : tu as 3 jours/.test(await pa.locator("#quitter-texte").innerText()), "quitter une partie tranquille : la question rassure (3 jours par tour)", await pa.locator("#quitter-texte").innerText()); await pa.click("#quitter-non");
    await pv.click("#ym-abandon"); ok(/Elle continue sans toi/.test(await pv.locator("#quitter-texte").innerText()), "abandonner à trois : la partie continuera entre les autres"); await pv.click("#quitter-oui");
    ok(await attendre(async () => /Tu as abandonné/.test(await msg(pv)) && await pv.locator("#ym-abandon").count() === 0) && await attendre(async () => await pa.locator(".ym-joueur.parti").count() === 1) && (await table(T)).gagnant === null, "Zoé abandonne : la partie continue entre Alice et Bob, Zoé la regarde", await msg(pv));
    await tour(pa, 0, [1, 1, 1, 2, 3]); await tour(pb, 0, [1, 1, 4, 5, 6]);
    ok(await attendre(async () => /À toi/.test(await msg(pa))) && (await table(T)).tour === 0, "le tour de Zoé est sauté");
    await pb.click("#ym-abandon"); ok(/Alice la gagne/.test(await pb.locator("#quitter-texte").innerText()), "il ne reste que deux joueurs : abandonner donne la partie à l'autre"); await pb.click("#quitter-oui");
    ok(await attendre(async () => /Tu gagnes par abandon/.test(await fin(pa)) && /Alice gagne par abandon/.test(await fin(pv))), "Alice gagne par abandon ; Zoé le voit aussi");
    ok(/Bob 12 \(abandon\)/.test(await texteFin(pa)) && /Zoé 19 \(abandon\)/.test(await texteFin(pa)), "les totaux disent qui a abandonné", await texteFin(pa));
    // Une table de quatre lancée à deux par l'hôte ; un troisième arrive pendant la partie.
    await pa.click("#ym-accueil"); await pa.waitForSelector("#ym-creer"); ok(/Mes tables[\s\S]*Avec Bob, Zoé/.test(await pa.locator("#ecran-yams").innerText()), "l'accueil du yams liste « Mes tables »");
    await pa.click("#ym-creer"); await bouton(pa, /4 joueurs/).click(); await bouton(pa, /Éclair/).click(); await pa.waitForSelector("#ym-code"); const Q = await pa.locator("#ym-code").innerText();
    await pb.click("#ym-accueil"); await pb.waitForSelector("#ym-rejoindre"); await pb.click("#ym-rejoindre"); await pb.fill("#ym-champ-code", Q.toLowerCase()); await pb.click("#ym-form-table button[type=submit]"); await pb.waitForSelector("#ym-code");
    await pa.waitForSelector("#ym-demarrer"); await pa.click("#ym-demarrer"); await Promise.all([pa, pb].map(p => p.waitForSelector("#ym-des")));
    ok((await table(Q)).partie === 1 && await pa.locator(".ym-joueur").count() === 2 && await pa.locator("table.ym-feuille").count() === 2 && await attendre(async () => /^0:[23]\d$/.test(await pa.locator("#ym-chrono").innerText())), "« J'ai un code » sur l'accueil du yams ; l'hôte lance à deux une table de quatre, en éclair (30 secondes par tour)", await pa.locator("#ym-chrono").innerText());
    await pv.click("#ym-accueil"); await pv.waitForSelector("#ym-rejoindre"); await pv.click("#ym-rejoindre"); await pv.fill("#ym-champ-code", Q); await pv.click("#ym-form-table button[type=submit]");
    ok(await attendre(async () => /Une partie est en cours/.test(await pv.locator("#ym-err").innerText())), "on ne s'assoit pas pendant une partie : le jeu dit d'attendre la fin", await pv.locator("#ym-err").innerText());

    console.log("4. Onglet « Entre amis », interrupteur, traces");
    await pb.goto(pb.url()); await pb.click('#nav-bas [data-ecran="amis"]');
    ok(/Yams/.test(await pb.locator("#amis-parties").innerText()) && await pb.locator("#jeu-yams-table-btn").count() === 1 && /Yams[\s\S]*2 à 4 joueurs/.test(await pb.locator(".mini-jeu", { has: pb.locator("#jeu-yams-table-btn") }).textContent()), "« Mes parties » liste les tables de yams, « Créer une partie » propose le yams");
    await pb.locator('#amis-parties [data-partie="yams"]').first().click(); await pb.waitForSelector("#ym-des, #ym-code"); ok(true, "une table se rouvre depuis « Mes parties »");
    await outil("interrupteurs?yams=aucun"); await pb.goto(pb.url()); await pb.waitForSelector("#nav-bas:not(.hidden)"); await pb.waitForSelector("#carte-puissance:not(.hidden)");
    ok(await pb.locator("#carte-yams").isHidden() && await pb.evaluate(() => !document.querySelector("#btn-yams")), "interrupteur sur « aucun » : la tuile disparaît");
    await pb.click('#nav-bas [data-ecran="amis"]'); ok(await pb.locator("#jeu-yams-table-btn").count() === 0, "et le yams n'est plus proposé entre amis");
    const pw = await telephone("Visiteur2"); await pw.goto(`${BASE}/?yams=${T}`); await pw.waitForSelector("#ecran-yams:not(.hidden)"); ok(await attendre(async () => /Alice t'invite à sa table|S'asseoir/.test(await pw.locator("#ecran-yams").innerText())), "fermé, le lien d'une table reste jouable par un visiteur");
    await outil("interrupteurs");
    const l = (await db()).evenements.filter(e => e.type === "minijeu" && e.donnees && e.donnees.jeu === "yams"), a = new Set(l.map(e => e.donnees.action));
    ok(["ouverture", "solo_debut", "solo_fin", "salon_cree", "salon_rejoint", "partie_finie"].every(x => a.has(x)), "traces « minijeu » envoyées", [...a]);
    ok(!erreurs.length, "aucune erreur JavaScript", erreurs.slice(0, 5));
  } catch (e) { console.error(e); echecs++; }
  await browser.close(); srv.kill(); console.log(echecs ? `\n${echecs} échec(s)` : "\nTous les tests passent"); process.exit(echecs ? 1 : 0);
})();
