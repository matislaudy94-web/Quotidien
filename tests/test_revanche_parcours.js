// Tests de bout en bout du lot « parties entre amis » du 24/12/2026 : « Rejouer 1/2 » (la partie repart quand tout le monde l'a touché), le direct (l'autre
// téléphone voit le coup tout de suite), le score bien visible, la musique de chaque jeu et la fin du temps.
// Lancer : node tests/test_revanche_parcours.js (environ 1 min)
const { chromium, devices } = require("playwright");
const { spawn } = require("child_process");
const path = require("path");
const PORT = Number(process.env.PORT_TEST) || 8851, BASE = `http://localhost:${PORT}`;
const G = require(path.join(__dirname, "..", "grilles.json"));
const CAPT = process.env.CAPTURES || path.join(__dirname, "..", "captures_tests");
let echecs = 0;
const ok = (c, m, d) => { console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
const db = async () => (await fetch(BASE + "/__test/db")).json();
const rpc = async (nom, params) => (await fetch(`${BASE}/rest/v1/rpc/${nom}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) })).json();
const attendre = async (f, ms = 9000) => { const fin = Date.now() + ms; for (;;) { const r = await f().catch(() => null); if (r || Date.now() > fin) return r; await new Promise(x => setTimeout(x, 40)); } };
const son = (page) => page.evaluate(() => window.QuotidienSon.etat()), direct = (page) => page.evaluate(() => window.QuotidienDirect.etat());
const sansDebord = (page, e) => page.evaluate((s) => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll(s + " *")].filter(x => x.offsetWidth && !x.closest("svg") && !x.closest(".p4-grille") && !x.closest(".cache-txt")).every(x => { const r = x.getBoundingClientRect(); return r.right <= innerWidth + 1 && r.left >= -1; }), e);

(async () => {
  const srv = spawn("node", [path.join(__dirname, "serveur_test.js")], { env: { ...process.env, PORT: String(PORT) }, stdio: "inherit" });
  await new Promise(r => setTimeout(r, 800)); require("fs").mkdirSync(CAPT, { recursive: true });
  const browser = await chromium.launch(), erreurs = []; let session;
  const joueur = async (pseudo, options) => {
    const ctx = await browser.newContext(options); await ctx.addInitScript(() => { try { localStorage.setItem("quotidien_regles_vues", "true"); } catch (e) {} });
    const page = await ctx.newPage(); page.on("pageerror", e => erreurs.push(pseudo + " " + e)); page.on("console", m => { if (m.type() === "error") erreurs.push(pseudo + " " + m.text()); });
    const [{ id }] = await rpc("a_creer_participants", { code: "code-test", p_session: session.id, n: 1 }); page.id = id;
    await page.goto(`${BASE}/?p=${id}`); await page.waitForSelector("#nav-bas:not(.hidden)"); await page.click('#nav-bas [data-ecran="amis"]'); await page.fill("#amis-champ-pseudo", pseudo); await page.click("#amis-form-profil button[type=submit]"); await page.waitForSelector("#amis-code", { state: "attached" });
    page.j = (await db()).amis_profils.find(x => x.pseudo === pseudo).joueur; return page;
  };
  const photo = (page, nom, plus) => page.screenshot(Object.assign({ path: path.join(CAPT, "rv_" + nom + ".png") }, plus));
  try {
    const cal = {}; G.forEach((g, i) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + i); cal[new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(d)] = g.id; });
    session = await rpc("a_creer_session", { code: "code-test", p_nom: "Revanche", p_calendrier: cal });
    const [pa, pb] = await Promise.all([joueur("Alice", devices["iPhone 13"]), joueur("Bob", { ...devices["iPhone SE"], viewport: { width: 320, height: 568 } })]);

    console.log("1. Puissance 4 : direct, score, chrono");
    let C; for (let i = 0; i < 30; i++) { C = (await rpc("p4_creer", { p_joueur: pa.j, p_pseudo: "Alice", p_duree: 180 })).code; await rpc("p4_rejoindre", { p_code: C, p_joueur: pb.j, p_pseudo: "Bob" }); if ((await db()).p4_salons.find(x => x.code === C).premier === 0) break; } // le premier joueur est tiré au sort : ici, Alice
    await Promise.all([pa.goto(`${BASE}/?p=${pa.id}&puissance=${C}`), pb.goto(`${BASE}/?p=${pb.id}&puissance=${C}`)]); await pa.waitForSelector("#p4-plateau.a-toi"); await pb.waitForSelector("#p4-plateau");
    ok(await attendre(async () => (await direct(pa)).pret && (await direct(pb)).pret), "les deux téléphones sont reliés en direct", [await direct(pa), await direct(pb)]);
    const jetons = (p) => p.locator(".p4-jeton").count(), delais = []; let n = 0;
    const jouer = async (de, vers, c) => { await de.waitForSelector("#p4-plateau.a-toi"); const v = vers.evaluate((k) => new Promise(r => { const t = () => document.querySelectorAll(".p4-jeton").length >= k ? r(Date.now()) : requestAnimationFrame(t); t(); }), n + 1); const t0 = Date.now(); await de.locator(`[data-col="${c}"]`).click(); delais.push((await v) - t0); n++; };
    for (const [d, v, c] of [[pa, pb, 0], [pb, pa, 1], [pa, pb, 0], [pb, pa, 1], [pa, pb, 0], [pb, pa, 1]]) await jouer(d, v, c);
    ok(Math.max(...delais) < 700, "chaque coup apparaît chez l'autre en moins de 0,7 s", delais); console.log("       délais mesurés (ms) : " + delais.join(", "));
    ok(await pa.locator("#p4-joueurs .score").allInnerTexts().then(l => l.join()) === "0,0" && await pa.locator("#p4-joueurs .p4-horloge").count() === 2 && await pa.locator("#p4-joueurs .score").first().evaluate(e => parseFloat(getComputedStyle(e).fontSize)) >= 24, "le score est écrit en grand à côté des noms, le chrono dessous");
    ok(await sansDebord(pa, "#ecran-puissance") && await sansDebord(pb, "#ecran-puissance"), "rien ne dépasse, même sur un écran de 320 px"); await photo(pb, "1_partie_320"); await photo(pa, "1_partie");

    console.log("2. Musique du jeu, et fin du temps");
    ok(await attendre(async () => (await son(pa)).musique === "puissance"), "la musique du puissance 4 joue", await son(pa));
    ok(!(await son(pa)).urgent, "loin de la fin du temps : vitesse normale");
    await fetch(`${BASE}/__test/p4_temps?code=${C}&ms=168000`).catch(() => {}); let presse = await attendre(async () => { const e = await son(pa); return e.urgent && e.vitesse > 1.02; }, 5000);
    ok(presse && (await son(pa)).vitesse > 1.02 && !(await son(pb)).urgent, "moins de 15 s : la musique accélère chez celui qui joue, pas chez l'autre", await son(pa));
    ok(await attendre(async () => (await son(pa)).bruitages.filter(b => b.nom === "tic").length >= 2, 9000), "dernières secondes : le tic-tac");
    await jouer(pa, pb, 0); await pa.waitForSelector("#p4-revanche");
    ok(await attendre(async () => !(await son(pa)).urgent), "partie finie : la musique reprend sa vitesse");

    console.log("3. La revanche se demande et s'accepte");
    ok(await pa.locator("#p4-fin .score-final b").allInnerTexts().then(l => l.join()) === "1,0" && /Toi 1 · Bob 0/.test(await pa.locator("#p4-fin").innerText()), "fin de partie : le score en très grand"); await pa.waitForTimeout(900); await photo(pa, "2_fin");
    const parties = async () => (await db()).p4_salons.find(x => x.code === C).partie;
    const btn = async (p) => (await p.locator("#p4-revanche").innerText()).replace(/\s+/g, " "), rv = (p) => p.locator(".rv").innerText();
    ok(await btn(pa) === "Rejouer" && await btn(pb) === "Rejouer", "le même bouton « Rejouer » chez les deux"); const place = await pa.locator("#p4-revanche").boundingBox();
    await pa.click("#p4-revanche"); ok(await attendre(async () => await btn(pa) === "✓ Rejouer 1/2" && /On attend Bob/.test(await rv(pa))), "Alice touche : « ✓ Rejouer 1/2 », on attend Bob", await btn(pa));
    ok(Math.abs((await pa.locator("#p4-revanche").boundingBox()).height - place.height) < 1, "le bouton garde sa taille");
    ok(await attendre(async () => await btn(pb) === "Rejouer 1/2" && /Alice veut rejouer/.test(await rv(pb))) && await parties() === 1, "Bob voit « Rejouer 1/2 » et « Alice veut rejouer ! » ; aucune partie n'est lancée"); await pb.waitForTimeout(2400); await photo(pb, "3_recue_320"); await photo(pa, "3_proposee");
    ok(await sansDebord(pb, "#ecran-puissance") && await pb.locator(".rv button").evaluateAll(l => l.every(b => b.getBoundingClientRect().height >= 44)), "tout tient à 320 px, 44 px de haut au moins", await pb.locator(".rv button").evaluateAll(l => l.map(b => b.getBoundingClientRect().height)));
    await pa.click("#p4-revanche", { force: true }); await pa.waitForTimeout(500); ok(await btn(pa) === "✓ Rejouer 1/2" && await parties() === 1 && await pa.locator("#p4-fin").isVisible(), "un deuxième toucher d'Alice n'annule rien et ne lance rien");
    await pb.click("[data-rv-non]"); ok(await attendre(async () => /Bob préfère s'arrêter là/.test(await rv(pa)) && await btn(pa) === "Rejouer") && await parties() === 1, "« Non merci » : Alice l'apprend, pas de partie"); await photo(pa, "4_refus");
    await pa.click("#p4-revanche"); await pa.locator("[data-rv-non]", { hasText: "Annuler" }).click(); ok(await attendre(async () => await btn(pa) === "Rejouer" && await btn(pb) === "Rejouer"), "redemander, puis annuler : la demande disparaît");
    await pb.click("#p4-revanche"); await pa.locator("#p4-revanche", { hasText: "1/2" }).click(); ok(await attendre(async () => await jetons(pa) === 0 && await jetons(pb) === 0 && await parties() === 2), "Bob touche, Alice touche : la partie 2 démarre des deux côtés, sans rien d'autre");
    ok(await pa.locator("#p4-joueurs .score").allInnerTexts().then(l => l.join()) === "1,0" && await pb.locator("#p4-joueurs .score").allInnerTexts().then(l => l.join()) === "0,1", "le score suit : 1 à 0");

    console.log("4. Adversaire parti");
    await pb.waitForSelector("#p4-plateau.a-toi"); await pa.click("#p4-quitter"); await pa.click("#quitter-oui"); await pb.waitForTimeout(300);
    await pa.goto(`${BASE}/?p=${pa.id}`); await pa.waitForSelector("#nav-bas:not(.hidden)"); ok((await direct(pa)).sujet === null, "hors d'une partie entre amis, aucune liaison directe n'est ouverte");
    ok(await attendre(async () => ["calme"].includes((await pa.click('#nav-bas [data-ecran="accueil"]'), await son(pa)).musique)), "à l'accueil : la musique calme");

    console.log("4 bis. Il est parti faire autre chose : un seul toucher suffit");
    const nbP = async (c) => (await db()).p4_salons.find(x => x.code === c).partie, C2 = (await rpc("p4_creer", { p_joueur: pa.j, p_pseudo: "Alice", p_duree: 0 })).code; await rpc("p4_rejoindre", { p_code: C2, p_joueur: pb.j, p_pseudo: "Bob" });
    const profils = (await db()).amis_profils, cod = (j) => profils.find(x => x.joueur === j).code; await rpc("am_ajouter", { p_joueur: pa.j, p_code: cod(pb.j) }); await rpc("am_ajouter", { p_joueur: pb.j, p_code: cod(pa.j) });
    await rpc("p4_abandonner", { p_code: C2, p_joueur: pb.j, p_partie: 1 }); await pb.goto(`${BASE}/?p=${pb.id}`); await pb.waitForSelector("#nav-bas:not(.hidden)");
    await pa.goto(`${BASE}/?p=${pa.id}&puissance=${C2}`); await pa.waitForSelector("#p4-revanche"); await pa.waitForTimeout(300); await fetch(`${BASE}/__test/p4_absents?code=${C2}`).catch(() => {}); await pa.click("#p4-revanche");
    ok(await attendre(async () => /Bob n'est plus là : la partie repart dès son retour/.test(await rv(pa)) && await btn(pa) === "✓ Rejouer 1/2", 16000), "Bob a quitté l'écran : Alice le sait", await rv(pa)); await photo(pa, "4b_absent");
    if (await pb.waitForSelector("#invitation:not(.hidden)", { timeout: 26000 }).catch(() => null)) { await pb.click("#inv-oui"); ok(await attendre(async () => await nbP(C2) === 2 && await jetons(pb) === 0 && await pb.locator("#p4-plateau").isVisible()), "Bob touche « Rejoindre » sur le bandeau : la partie repart aussitôt, sans second bouton"); } else ok(false, "bandeau chez Bob");
    // Invité à une NOUVELLE partie, finie dans les secondes qui suivent son arrivée : son « Rejoindre » ne vaut pas un oui pour la revanche.
    const C3 = (await rpc("p4_creer", { p_joueur: pa.j, p_pseudo: "Alice", p_duree: 0 })).code, lien = (await db()).amis_liens.find(l => [l.a, l.b].includes(pa.j) && [l.a, l.b].includes(pb.j)).id;
    await pb.goto(`${BASE}/?p=${pb.id}`); await pb.waitForSelector("#nav-bas:not(.hidden)"); await pa.goto(`${BASE}/?p=${pa.id}&puissance=${C3}`); await pa.waitForSelector("#p4-code");
    await rpc("am_inviter", { p_joueur: pa.j, p_liens: [lien], p_jeu: "puissance", p_code: C3 }); await pb.waitForSelector("#invitation:not(.hidden)", { timeout: 26000 }); await pb.click("#inv-oui"); await pb.waitForSelector("#p4-plateau");
    await rpc("p4_abandonner", { p_code: C3, p_joueur: pa.j, p_partie: 1 }); await pa.waitForSelector("#p4-revanche"); await pb.waitForSelector("#p4-revanche"); await pa.click("#p4-revanche");
    ok(await attendre(async () => await btn(pb) === "Rejouer 1/2", 5000) && await nbP(C3) === 1, "nouvelle partie finie aussitôt : on demande à Bob s'il veut rejouer, rien ne part sans lui", await nbP(C3));

    console.log("5. Ultimo : trait immobile, score, revanche à la table");
    const D = (await rpc("dc_creer", { p_joueur: pa.j, p_pseudo: "Alice", p_nom: "Table" })).code; await rpc("dc_rejoindre", { p_code: D, p_joueur: pb.j, p_pseudo: "Bob" });
    await Promise.all([pa.goto(`${BASE}/?p=${pa.id}&cartes=${D}`), pb.goto(`${BASE}/?p=${pb.id}&cartes=${D}`)]); await pa.click("#dc-lancer"); await pb.waitForSelector("#dc-table .dc-siege");
    ok(await pa.evaluate(() => getComputedStyle(document.querySelector(".dc-sens ellipse")).animationName) === "none" && await pa.evaluate(() => document.getAnimations().filter(a => a.effect.getTiming().iterations === Infinity && document.querySelector("#ecran-cartes").contains(a.effect.target)).length) === 0, "le trait de la table ne tourne plus, et rien d'autre ne bouge sans fin");
    ok(/Toi\s*0[\s\S]*Bob\s*0/.test(await pa.locator("#dc-score .dc-scores").innerText()), "le score de chacun est affiché en haut de la table", await pa.locator("#dc-score").innerText()); await pa.waitForTimeout(1500); await photo(pa, "5_ultimo"); await photo(pb, "5_ultimo_320");
    ok(await attendre(async () => (await son(pa)).musique === "cartes"), "la musique d'Ultimo joue", (await son(pa)).musique);
    ok(erreurs.length === 0, "aucune erreur dans les consoles", erreurs.slice(0, 4));
  } catch (e) { console.log("  ÉCHEC (exception) " + e.message.split("\n").slice(0, 5).join(" / ")); echecs++; if (erreurs.length) console.log(erreurs.slice(0, 5)); }
  await browser.close(); srv.kill();
  console.log(echecs ? `\n${echecs} échec(s)` : "\nTout est bon"); process.exit(echecs ? 1 : 0);
})();
