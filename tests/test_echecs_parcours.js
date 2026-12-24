// Tests de bout en bout : les échecs. Seul contre les robots (250, en 10 ligues), aide « Coups possibles », promotion,
// reprise ; duel entre deux téléphones depuis une conversation, discussion, nulle, revanche, abandon, chrono de 20 minutes ;
// mini-tournoi à trois (code, lien d'un visiteur), classement général, forfait, tournoi au chrono ; petit écran.
// Lancer : node tests/test_echecs_parcours.js
const { chromium, devices } = require("playwright");
const { spawn } = require("child_process");
const path = require("path");
const PORT = 8807, BASE = `http://localhost:${PORT}`;
const G = require(path.join(__dirname, "..", "grilles.json"));
const CAPT = process.env.CAPTURES || path.join(__dirname, "..", "captures_tests");
let echecs = 0;
const ok = (c, m, d) => { console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
const db = async () => (await fetch(BASE + "/__test/db")).json();
const outil = (u, corps) => fetch(`${BASE}/__test/${u}`, corps === undefined ? {} : { method: "POST", body: corps });
const rpc = async (nom, params) => (await fetch(`${BASE}/rest/v1/rpc/${nom}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) })).json();
const attendre = async (f, ms = 12000) => { const fin = Date.now() + ms; for (;;) { const r = await f().catch(() => null); if (r || Date.now() > fin) return r; await new Promise(x => setTimeout(x, 100)); } };
const sansDebord = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll("#ecran-echecs *")].filter(e => e.offsetWidth && !e.closest("svg") && !e.closest(".ec-damier") && !e.closest(".ec-coups") && !e.closest(".ec-ligues")).every(e => { const r = e.getBoundingClientRect(); return r.right <= innerWidth + 1 && r.left >= -1; }));
const bouton = (page, nom) => page.locator("#joueur-corps").getByRole("button", { name: nom });
const msg = (page) => page.locator("#ec-msg").innerText(), fin = (page) => page.locator("#ec-titre-fin").innerText({ timeout: 300 }), pieces = (page) => page.locator("#ec-pieces .ec-p:not(.prise)").count();
const quitter = async (page) => { await page.click("#ec-quitter"); await page.click("#quitter-oui"); };
const num = (c) => (8 - Number(c[1])) * 8 + "abcdefgh".indexOf(c[0]);
const toucher = (page, c) => page.locator(`#ec-cases [data-x="${num(c)}"]`).click();
// Joue un coup comme le joueur : sa pièce, puis la case d'arrivée (« e2e4 »).
const jouer = async (page, coup) => { await page.waitForSelector("#ec-damier.a-toi"); await toucher(page, coup.slice(0, 2)); await toucher(page, coup.slice(2, 4)); };
// Fait glisser une pièce d'une case à l'autre, à la souris.
const centre = async (page, c) => { const b = await page.locator(`#ec-cases [data-x="${num(c)}"]`).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
const glisser = async (page, de, a) => { const [x0, y0] = await centre(page, de), [x1, y1] = await centre(page, a); await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 4 }); await page.mouse.move(x1, y1, { steps: 4 }); await page.mouse.up(); };
const MAT_BERGER = "e2e4 e7e5 f1c4 b8c6 d1h5 g8f6";   // aux blancs : Dxf7 mat
const MAT_SOT = "f2f3 e7e5 g2g4";                      // aux noirs : Dh4 mat

(async () => {
  const srv = spawn("node", [path.join(__dirname, "serveur_test.js")], { env: { ...process.env, PORT: String(PORT) }, stdio: "inherit" });
  await new Promise(r => setTimeout(r, 800));
  const browser = await chromium.launch(), erreurs = []; let session = null, coupure = false;
  const telephone = async (nom, options = devices["iPhone 13"]) => {
    const ctx = await browser.newContext(options); await ctx.addInitScript(() => { try { localStorage.setItem("quotidien_regles_vues", "true"); delete Navigator.prototype.share; } catch (e) {} });
    const page = await ctx.newPage(); page.on("pageerror", e => erreurs.push(nom + " " + e)); page.on("console", m => { if (m.type() === "error" && !coupure) erreurs.push(nom + " " + m.text()); }); return page;
  };
  const joueur = async (pseudo, avatar, options) => {
    const page = await telephone(pseudo, options), [{ id }] = await rpc("a_creer_participants", { code: "code-test", p_session: session.id, n: 1 });
    await page.goto(`${BASE}/?p=${id}`); await page.waitForSelector("#nav-bas:not(.hidden)"); await page.evaluate(([i, a]) => window.QuotidienAvatar.enregistrer(i, Object.assign({ choisi: true }, a)), [id, avatar]); await page.reload();
    await page.click('#nav-bas [data-ecran="amis"]'); await page.fill("#amis-champ-pseudo", pseudo); await page.click("#amis-form-profil button[type=submit]"); await page.waitForSelector("#amis-code", { state: "attached" }); return page;
  };
  const profil = async (ps) => (await db()).amis_profils.find(x => x.pseudo === ps), salon = async (c) => (await db()).echecs_salons.find(x => x.code === c), partiesDe = async (c) => (await db()).echecs_parties.filter(x => x.salon === c);
  const lier = async (a, b) => { const x = await profil(a), y = await profil(b); await rpc("am_ajouter", { p_joueur: x.joueur, p_code: y.code }); await rpc("am_ajouter", { p_joueur: y.joueur, p_code: x.code }); };
  require("fs").mkdirSync(CAPT, { recursive: true });
  const photo = (page, nom, plus) => page.screenshot(Object.assign({ path: path.join(CAPT, nom + ".png") }, plus));
  try {
    const cal = {}; G.forEach((g, i) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + i); cal[new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(d)] = g.id; });
    session = await rpc("a_creer_session", { code: "code-test", p_nom: "Échecs", p_calendrier: cal });
    const [pa, pb] = await Promise.all([joueur("Alice", { espece: "chat", costume: "pirate" }), joueur("Bob", { espece: "renard", fond: "ciel" }, { ...devices["iPhone SE"], viewport: { width: 320, height: 568 } })]);
    await lier("Alice", "Bob");

    console.log("1. Seul, contre les robots");
    await pa.click('#nav-bas [data-ecran="accueil"]'); ok(/Échecs[\s\S]*250 robots/.test(await pa.locator("#carte-echecs").innerText()), "l'accueil a sa tuile « Échecs »");
    await pa.click("#btn-echecs"); await pa.waitForSelector(".ec-robots"); await pa.waitForTimeout(300); await photo(pa, "ec_1_accueil", { fullPage: true });
    ok(await pa.locator("[data-ligue]").count() === 10 && await pa.locator("[data-robot]").count() === 25 && /0 \/ 250 robots battus/.test(await pa.locator("#ecran-echecs").innerText()) && await sansDebord(pa), "10 ligues de 25 robots : 250 adversaires, du n° 1 au n° 250");
    await pa.click('[data-ligue="9"]'); ok(/Robots 226 à 250/.test(await pa.locator("#ec-ligue").innerText()) && await pa.locator('[data-robot="250"]').count() === 1, "la dernière ligue va jusqu'au robot n° 250", await pa.locator("#ec-ligue").innerText());
    await pa.click('[data-robot="250"]'); ok(/n° 250/.test(await pa.locator("#joueur-titre").innerText()) && /Ligue Légende/.test(await pa.locator("#joueur-corps").innerText()), "n'importe quel robot peut être défié, même le plus fort"); await bouton(pa, "Annuler").click();
    await pa.click("#ec-prochain"); await pa.waitForTimeout(200); await photo(pa, "ec_2_robot"); await bouton(pa, "Jouer avec les blancs").click(); await pa.waitForSelector("#ec-damier.a-toi");
    ok(await pieces(pa) === 32 && /à toi de commencer/.test(await msg(pa)) && !await pa.locator("#nav-bas").isVisible() && await sansDebord(pa), "la partie contre le robot n° 1 est lancée, j'ai les blancs", await msg(pa));
    ok(await pa.locator("#ec-aide").getAttribute("aria-pressed") === "true", "« Coups possibles » est allumé au départ");
    await toucher(pa, "e2"); ok(await pa.locator("#ec-cases .cible").count() === 2 && await pa.locator("#ec-cases .choisie").count() === 1, "je touche un pion : ses deux cases possibles s'affichent"); await photo(pa, "ec_3_coups_possibles");
    await pa.click("#ec-aide"); ok(await pa.locator("#ec-aide").getAttribute("aria-pressed") === "false" && await pa.locator("#ec-cases .cible").count() === 0 && await pa.locator("#ec-cases .choisie").count() === 1, "interrupteur éteint : plus de trajectoire, la pièce reste choisie");
    await toucher(pa, "e4"); ok(await attendre(async () => /a joué .+\. À toi/.test(await msg(pa))) && /e4/.test(await pa.locator("#ec-coups").innerText()), "sans l'aide, le coup se joue pareil ; le robot répond et le jeu dit quoi", await msg(pa));
    await pa.reload(); await pa.click("#btn-echecs"); await pa.click("#ec-reprendre"); await pa.waitForSelector("#ec-damier.a-toi"); await toucher(pa, "d2");
    ok(await pa.locator("#ec-aide").getAttribute("aria-pressed") === "false" && await pa.locator("#ec-cases .cible").count() === 0, "le réglage est gardé d'une visite à l'autre"); await pa.click("#ec-aide"); ok(await pa.locator("#ec-cases .cible").count() === 2, "rallumé : la trajectoire revient aussitôt");
    await pa.click("#ec-reprise"); ok(await attendre(async () => /à toi de commencer/.test(await msg(pa))) && await pieces(pa) === 32, "« Reprendre mon coup » : mon coup et la réponse du robot sont repris");
    await glisser(pa, "d2", "d4"); ok(await attendre(async () => /^1\.\s*d4/.test(await pa.locator("#ec-coups").innerText()) && /a joué .+\. À toi/.test(await msg(pa))), "une pièce se joue aussi en la faisant glisser jusqu'à sa case", await pa.locator("#ec-coups").innerText());
    await pa.goBack(); ok(/24 heures/.test(await pa.locator("#quitter-texte").innerText()), "retour du téléphone : la même question que dans les autres jeux"); await pa.click("#quitter-non");
    await quitter(pa); await pa.waitForSelector("#parties-en-cours"); ok(/Échecs[\s\S]*robot n° 1/.test(await pa.locator('[data-partie="echecs"]').innerText()) && /Partie en cours/.test(await pa.locator("#carte-echecs").innerText()), "« Quitter » : la partie attend sur l'accueil");
    await pa.click('[data-partie="echecs"] [data-reprendre]'); await pa.waitForSelector("#ec-damier.a-toi"); ok(/d4/.test(await pa.locator("#ec-coups").innerText()), "« Reprendre » : elle est où je l'ai laissée");
    const cle = await pa.evaluate(() => Object.keys(localStorage).find(k => k.startsWith("quotidien_echecs_")));
    const reprendre = async (solo) => { if (await pa.locator("#ec-quitter").count()) { await pa.click("#ec-quitter"); if (await pa.locator("#dlg-quitter").evaluate(d => d.open)) await pa.click("#quitter-oui"); }
      await pa.evaluate(([k, s]) => { const e = JSON.parse(localStorage.getItem(k)); e.solo = s; localStorage.setItem(k, JSON.stringify(e)); }, [cle, solo]); await pa.goto(pa.url()); await pa.click("#btn-echecs"); await pa.click("#ec-reprendre"); await pa.waitForSelector("#ec-cases"); };
    // Une prise possible : anneau rouge sur la pièce attaquée.
    await reprendre({ coups: "e2e4 d7d5", niveau: 1, moi: 0 }); await toucher(pa, "e4"); await pa.waitForTimeout(150); await photo(pa, "ec_4_prise_possible");
    ok(await pa.locator(`#ec-cases [data-x="${num("d5")}"].prise`).count() === 1 && await pa.locator(`#ec-cases [data-x="${num("e5")}"].cible`).count() === 1, "ce que la pièce peut prendre est entouré de rouge, ses autres cases ont un point");
    await toucher(pa, "d5"); ok(await attendre(async () => /exd5/.test(await pa.locator("#ec-coups").innerText())), "la prise est notée « exd5 »");
    // Promotion : le pion choisit sa pièce.
    await reprendre({ coups: "a2a4 b7b5 a4b5 a7a6 b5a6 c8b7 a6b7 b8c6", niveau: 1, moi: 0 }); await toucher(pa, "b7"); await toucher(pa, "a8"); await pa.waitForSelector("#ec-promo:not(.hidden)"); await photo(pa, "ec_5_promotion");
    ok(await pa.locator("#ec-promo [data-promo]:not(.lien-discret)").count() === 4, "un pion arrive au bout : dame, tour, fou ou cavalier"); await pa.click('#ec-promo [data-promo="n"]');
    ok(await attendre(async () => await pa.locator(`#ec-pieces .ec-p[data-x="${num("a8")}"]`).getAttribute("data-p") === "N") && /bxa8=C/.test(await pa.locator("#ec-coups").innerText()), "le pion devient le cavalier choisi", await pa.locator("#ec-coups").innerText());
    // Victoire : avec les noirs, le plateau est retourné.
    await reprendre({ coups: MAT_SOT, niveau: 1, moi: 1 }); ok(await pa.locator("#ec-cases button").first().getAttribute("data-x") === "63", "avec les noirs, le plateau est retourné : mes pièces sont en bas");
    await jouer(pa, "d8h4"); await attendre(() => fin(pa)); await pa.waitForTimeout(900); await photo(pa, "ec_6_victoire", { fullPage: true });
    ok(/Tu gagnes par échec et mat/.test(await fin(pa)) && /battu pour la première fois : 1 robot sur 250/.test(await pa.locator("#ec-fin").innerText()), "échec et mat : gagné, 1 robot battu sur 250", await pa.locator("#ec-fin").innerText());
    const choixFin = (page) => page.locator("#ec-fin .actions-fin button").allInnerTexts().then(l => l.map(t => t.trim()).join(" | "));
    ok(/^Affronter Tom · n° 2 \| Rejouer contre \S+ \| Autre robot \| Autres jeux$/.test(await choixFin(pa)) && /Affronter Tom/.test(await pa.locator("#ec-fin .btn.primary").innerText()), "fin gagnée : le robot au-dessus en avant, puis rejouer, un autre robot et les autres jeux", await choixFin(pa));
    await pa.getByRole("button", { name: /Affronter Tom · n° 2/ }).click(); ok(await attendre(async () => /n° 2/i.test(await pa.locator(".ch-entete").innerText()) && await pieces(pa) >= 31), "« Affronter Tom · n° 2 » enchaîne sur le robot suivant");
    await reprendre({ coups: MAT_SOT, niveau: 250, moi: 0 }); ok(await attendre(async () => /gagne par échec et mat/.test(await fin(pa)), 20000), "le robot n° 250 ne rate pas un mat", await msg(pa));
    await pa.click("#ec-accueil"); await pa.waitForSelector(".ec-robots"); ok(/1<\/strong> \/ 250/.test(await pa.locator("#ecran-echecs").innerHTML()) && await pa.locator('[data-robot="1"].battu').count() === 1 && await pa.locator('[data-robot="2"].prochain').count() === 1, "l'échelle : robot 1 coché, robot 2 en prochain défi");
    await pa.evaluate((k) => { const e = JSON.parse(localStorage.getItem(k)); e.solo = { coups: "e2e4", niveau: 3, moi: 1, maj: Date.now() - 25 * 3600000 }; localStorage.setItem(k, JSON.stringify(e)); }, cle); await pa.reload(); await pa.click("#btn-echecs"); ok(await pa.locator("#ec-reprendre").count() === 0, "25 heures plus tard, la partie est abandonnée");
    ok((await db()).echecs_salons.length === 0, "contre les robots, rien n'est envoyé au serveur");

    console.log("2. Un duel depuis la conversation");
    await pa.click('#nav-bas [data-ecran="amis"]'); await pa.locator("#amis-zone li", { hasText: "Bob" }).locator(".btn-ecrire").click(); await pa.waitForSelector("#conv-titre b"); await pa.waitForFunction(() => /Bob/.test(document.querySelector("#conv-titre").textContent));
    await pa.click("#conv-jouer"); await bouton(pa, /Échecs/).click(); await pa.waitForTimeout(200); ok(/Duel ou mini-tournoi/.test(await pa.locator("#joueur-titre").innerText()), "« Jouer », « Échecs » : duel ou mini-tournoi ?");
    await bouton(pa, /Duel/).click(); await pa.waitForTimeout(200); await photo(pa, "ec_7_temps");
    ok(await pa.locator("#joueur-corps button").count() === 8 && await bouton(pa, /20 min/).count() === 1, "puis le temps : sans chrono, 1, 3, 5, 10, 15 ou 20 minutes");
    await bouton(pa, /Sans chrono/).click(); await pa.waitForSelector("#ec-code"); const C = await pa.locator("#ec-code").innerText(); await outil(`echecs_imposer?code=${C}&blanc=0`); await photo(pa, "ec_8_attente");
    ok((await salon(C)).duree === 0 && (await salon(C)).genre === "duel", "le duel attend Bob");
    await pb.waitForSelector("#invitation:not(.hidden)"); ok(/Alice t'invite aux échecs/.test(await pb.locator("#invitation").innerText()), "Bob reçoit le bandeau « Alice t'invite aux échecs »", await pb.locator("#invitation").innerText());
    await pb.locator("#conv-liste [data-conv]").click(); await pb.waitForSelector(".conv-carte [data-partie]");
    ok(/Échecs[\s\S]*en attente d'un adversaire · sans chrono/.test(await pb.locator(".conv-carte").innerText()), "et la carte dans la conversation", await pb.locator(".conv-carte").innerText());
    await pb.locator(".conv-carte [data-partie]").click(); await Promise.all([pa, pb].map(p => p.waitForSelector("#ec-cases")));
    ok(await attendre(async () => /à toi de commencer/.test(await msg(pa)) && /À Alice de jouer/.test(await msg(pb))), "un toucher : la partie commence chez les deux");
    ok(await pb.locator("#ec-cases button").first().getAttribute("data-x") === "63" && await pb.locator(`#ec-cases [data-x="${num("e7")}"].prenable`).count() === 0 && await sansDebord(pb), "Bob a les noirs en bas, ne peut pas jouer hors de son tour ; rien ne déborde à 320 px"); await photo(pb, "ec_9_duel_petit");
    await jouer(pa, "e2e4"); ok(await attendre(async () => /Alice a joué e4\. À toi/.test(await msg(pb)) && await pb.locator("#ec-cases .dernier").count() === 2), "le coup arrive chez l'autre, ses deux cases en jaune", await msg(pb));
    await jouer(pb, "e7e5"); await pa.waitForSelector("#ec-damier.a-toi");
    await pb.fill("#ec-tchat-champ", "Bonne chance !"); await pb.click("#ec-tchat-form button");
    ok(await attendre(async () => /Bob[\s\S]*Bonne chance/.test(await pa.locator("#ec-tchat-liste").innerText()) && /Bonne chance/.test(await pa.locator("#ec-dit").innerText())), "Bob écrit à son adversaire : le message arrive, et s'affiche un instant sur le plateau"); await photo(pa, "ec_10_discussion");
    await pa.click("#ec-nulle"); await pb.waitForSelector("#ec-nulle-oui"); ok(/Alice propose la nulle/.test(await pb.locator("#ec-offre").innerText()) && /Nulle proposée à Bob/.test(await pa.locator("#ec-offre").innerText()), "proposer la nulle : l'autre peut accepter ou refuser"); await photo(pb, "ec_11_nulle");
    await pb.click("#ec-nulle-non"); ok(await attendre(async () => await pa.locator("#ec-offre").innerText() === ""), "refusée : la partie continue");
    for (const [p, c] of [[pa, "f1c4"], [pb, "b8c6"], [pa, "d1h5"], [pb, "g8f6"], [pa, "h5f7"]]) await jouer(p, c);
    ok(await attendre(async () => /Tu gagnes par échec et mat/.test(await fin(pa)) && /Alice gagne par échec et mat/.test(await fin(pb))), "échec et mat : gagné d'un côté, perdu de l'autre"); await pb.waitForTimeout(900); await photo(pb, "ec_12_defaite", { fullPage: true });
    ok(/Toi 1 · Bob 0/.test(await pa.locator("#ec-fin").innerText()) && await sansDebord(pb), "le score du duel", await pa.locator("#ec-fin").innerText());
    await Promise.all([pa.click("#ec-revanche"), pb.click("#ec-revanche").catch(() => {})]);
    ok(await attendre(async () => /à toi de commencer/.test(await msg(pb)) && /Bob/.test(await msg(pa))) && (await partiesDe(C)).length === 2, "revanche demandée par les deux : une seule partie, les couleurs s'inversent");
    ok(await pa.locator("#ec-nulle").isDisabled(), "pas de nulle avant un coup de chacun"); await jouer(pb, "e2e4"); await jouer(pa, "e7e5"); await pb.waitForSelector("#ec-damier.a-toi"); await pb.click("#ec-nulle"); await pa.click("#ec-nulle-oui");
    ok(await attendre(async () => /Partie nulle/.test(await fin(pa)) && /Partie nulle/.test(await fin(pb))) && /commun accord/.test(await pa.locator("#ec-fin").innerText()), "nulle acceptée : partie nulle des deux côtés");
    await pb.click("#ec-revanche"); await pa.locator("#ec-revanche", { hasText: "Accepter" }).click(); await pa.waitForSelector("#ec-damier.a-toi"); await jouer(pa, "d2d4"); await pa.click("#ec-abandon"); ok(/Bob la gagne/.test(await pa.locator("#quitter-texte").innerText()), "abandonner demande confirmation"); await pa.click("#quitter-oui");
    ok(await attendre(async () => /Tu gagnes par abandon/.test(await fin(pb)) && /Bob gagne par abandon/.test(await fin(pa))), "abandon : l'autre gagne");
    await pa.click("#ec-signaler"); ok(/Bob/.test(await pa.locator("#joueur-titre").innerText()) && await bouton(pa, /Signaler/).count() >= 1, "« Signaler ou bloquer un joueur » sous la discussion", await pa.locator("#joueur-titre").innerText()); await pa.evaluate(() => document.getElementById("dlg-joueur").close());
    await pa.click("#ec-accueil"); await pa.waitForSelector(".conv-palmares:not(.hidden)"); const pal = await pa.locator("#conv-palmares").innerText();
    ok(/3 parties/.test(pal) && /toi 1/.test(pal) && /Bob 1/.test(pal), "retour à la conversation : le total des parties y est", pal);

    console.log("3. Au chrono : 20 minutes");
    await pa.goto(pa.url()); await pb.goto(pb.url()); await pa.click("#btn-echecs"); await pa.click("#ec-creer-duel"); await bouton(pa, /^⏱ 20 min/).click(); await pa.waitForSelector("#ec-code"); const T = await pa.locator("#ec-code").innerText(); await outil(`echecs_imposer?code=${T}&blanc=0`);
    ok(await pa.locator("#ecran-echecs .linkbox input").inputValue() === `${BASE}/?echecs=${T}` && /20 min par joueur/.test(await pa.locator("#ecran-echecs").innerText()), "« Créer un duel », 20 min : un lien à envoyer");
    await pa.locator("#ec-amis [data-inviter]").first().click(); await pb.waitForSelector("#invitation:not(.hidden)"); await pb.click("#inv-oui"); await Promise.all([pa, pb].map(p => p.waitForSelector("#ec-cases")));
    const heures = (p) => p.locator(".ec-horloge").allInnerTexts();
    ok(await attendre(async () => (await heures(pa)).join() === "20:00,20:00") && /chrono part après/.test(await msg(pa)), "Bob invité d'un geste ; 20:00 chacun, chrono arrêté jusqu'au premier coup de chacun", await heures(pa));
    await jouer(pa, "e2e4"); await jouer(pb, "e7e5"); await pa.waitForSelector("#ec-damier.a-toi"); await pa.waitForTimeout(2300); const h = await heures(pa);
    ok(h[0] === "20:00" && /^19:5[5-8]$/.test(h[1]), "le temps de celui qui réfléchit descend, pas l'autre", h); await photo(pa, "ec_13_chrono"); ok(await sansDebord(pb), "avec les chronos, rien ne déborde à 320 px");
    await pb.click("#ec-quitter"); ok(/chrono continue/.test(await pb.locator("#quitter-texte").innerText()), "quitter une partie au chrono : la question prévient que le temps continue"); await pb.click("#quitter-non");
    await outil(`echecs_temps?code=${T}&ms=1190000`); await attendre(async () => await pa.locator(".ec-horloge.urgent").count() === 1); await photo(pa, "ec_14_urgent");
    ok(await attendre(async () => /Tu gagnes au temps/.test(await fin(pb)) && /Bob gagne au temps/.test(await fin(pa)), 15000), "à zéro : perdu au temps, des deux côtés");
    const sT = (await db()).echecs_membres.filter(m => m.salon === T); ok(sT.every(m => m.parties === 1) && sT.reduce((n, m) => n + m.victoires, 0) === 1, "la partie n'est comptée qu'une fois");
    await pb.click("#ec-revanche"); await pa.locator("#ec-revanche", { hasText: "Accepter" }).click(); await pb.waitForSelector("#ec-damier.a-toi"); coupure = true; await pb.context().setOffline(true); await toucher(pb, "e2"); await toucher(pb, "e4");
    ok(await attendre(async () => /Les coups joués/.test(await pb.locator("#ec-coups").innerText()) && /à toi de commencer/.test(await msg(pb)), 15000), "hors ligne : le coup n'est pas parti, il est repris"); await pb.context().setOffline(false); await jouer(pb, "e2e4");
    ok(await attendre(async () => /Bob a joué e4/.test(await msg(pa))), "le réseau revient : le coup passe"); coupure = false;

    console.log("4. Mini-tournoi à trois");
    const pv = await telephone("Visiteur"); await pa.goto(pa.url()); await pb.goto(pb.url());
    await pa.click('#nav-bas [data-ecran="amis"]'); await pa.click("#amis-creer-btn"); await pa.click("#jeu-echecs-salon-btn"); await bouton(pa, /Mini-tournoi/).click(); await bouton(pa, /Sans chrono/).click(); await pa.waitForSelector("#ec-code"); const M = await pa.locator("#ec-code").innerText(); await outil(`echecs_imposer?code=${M}&ordre=1`);
    ok(/au moins 3 joueurs/.test(await pa.locator("#ec-zone").innerText()) && await pa.locator("#ec-lancer").count() === 0 && (await salon(M)).genre === "tournoi", "« Créer une partie », « Échecs », « Mini-tournoi » : il faut au moins 3 joueurs"); await photo(pa, "ec_15_tournoi_attente", { fullPage: true });
    await pb.click('#nav-bas [data-ecran="amis"]'); await pb.fill("#rejoindre-code", M); await pb.click("#rejoindre-form button[type=submit]"); await pb.waitForSelector("#ec-zone"); ok(/Alice lance le tournoi/.test(await pb.locator("#ec-zone").innerText()), "Bob entre avec le code, depuis « Rejoindre une partie »");
    await pv.goto(`${BASE}/?echecs=${M}`); await pv.waitForSelector("#ec-champ-pseudo"); ok(/Tournoi de Alice/.test(await pv.locator("#ec-zone").innerText()) && !await pv.locator("#nav-bas").isVisible(), "un visiteur ouvre le lien : le tournoi, rien d'autre"); await photo(pv, "ec_16_visiteur");
    await pv.fill("#ec-champ-pseudo", "bob"); await pv.click("#ec-form-rejoindre button"); await attendre(async () => /déjà pris/.test(await pv.locator("#ec-err").innerText())); await pv.fill("#ec-champ-pseudo", "Zoé"); await pv.click("#ec-form-rejoindre button");
    await pa.waitForSelector("#ec-lancer"); ok(/Lancer le tournoi à 3/.test(await pa.locator("#ec-lancer").innerText()), "pseudo déjà pris refusé ; à trois, l'hôte peut lancer");
    await pv.fill("#ec-tchat-champ", "Prêts ?"); await pv.click("#ec-tchat-form button"); ok(await attendre(async () => /Zoé[\s\S]*Prêts/.test(await pb.locator("#ec-tchat-liste").innerText())), "la discussion du salon relie tous les joueurs");
    await pa.click("#ec-lancer"); await Promise.all([pa, pb, pv].map(p => p.waitForSelector(".ec-classement"))); await pa.waitForTimeout(300); await photo(pa, "ec_17_tournoi", { fullPage: true });
    const lp = await partiesDe(M); ok(lp.length === 3 && await pa.locator("#ec-zone [data-voir]").count() >= 2 && await pa.locator(".ec-classement tbody tr").count() === 3 && await sansDebord(pb), "lancé : chacun rencontre les deux autres (3 parties), le classement est affiché", lp.length);
    // Ordre imposé (Alice, Bob, Zoé) : ronde 1 Bob – Zoé, ronde 2 Zoé – Alice, ronde 3 Alice – Bob. id("Bob") : la partie où Bob a les blancs.
    const id = (blanc) => lp.find(g => g.ronde === { Bob: 1, "Zoé": 2, Alice: 3 }[blanc]).id;
    // Alice (blancs) contre Bob : un coup avant le mat.
    await outil(`echecs_coups?partie=${id("Alice")}`, MAT_BERGER);
    await pa.locator(".amis-ligne", { hasText: "Contre Bob" }).locator("[data-voir]").click(); await pa.waitForSelector("#ec-damier.a-toi"); ok(/tournoi · ronde 3/i.test(await pa.locator(".ch-entete").innerText()), "« Jouer » ouvre ma partie contre Bob", await pa.locator(".ch-entete").innerText());
    await jouer(pa, "h5f7"); ok(await attendre(async () => /Tu gagnes par échec et mat/.test(await fin(pa))), "je gagne ma partie"); await pa.getByRole("button", { name: "Retour au tournoi" }).click(); await pa.waitForSelector(".ec-classement");
    ok(await attendre(async () => /^1\s+Alice \(toi\)\s+1\s+1/.test(await pa.locator(".ec-classement tbody tr").first().innerText())), "retour au tournoi : 1 point, première au classement", await pa.locator(".ec-classement tbody").innerText());
    // Alice regarde Bob – Zoé pendant que Zoé (noirs) fait mat.
    await outil(`echecs_coups?partie=${id("Bob")}`, MAT_SOT); await pa.locator(".ec-toutes summary").click(); await pa.locator(".ec-toutes .amis-ligne", { hasText: "Bob – Zoé" }).locator("[data-voir]").click(); await pa.waitForSelector("#ec-cases");
    ok(/Aux noirs de jouer \(Zoé\)/.test(await msg(pa)) && await pa.locator("#ec-cases .prenable").count() === 0 && await pa.locator("#ec-abandon").count() === 0, "« Regarder » : je suis la partie des autres sans pouvoir y toucher", await msg(pa));
    await pv.locator(".amis-ligne", { hasText: "Contre Bob" }).locator("[data-voir]").click(); await jouer(pv, "d8h4");
    ok(await attendre(async () => /Zoé gagne par échec et mat/.test(await fin(pa))), "le mat de Zoé arrive en direct chez la spectatrice"); await pa.click("#ec-accueil"); await pv.getByRole("button", { name: "Retour au tournoi" }).click();
    // Dernière partie : Zoé (blancs) contre Alice, qui fait mat.
    await outil(`echecs_coups?partie=${id("Zoé")}`, MAT_SOT); await pa.locator(".amis-ligne", { hasText: "Contre Zoé" }).locator("[data-voir]").click(); await jouer(pa, "d8h4"); await attendre(() => fin(pa)); await pa.getByRole("button", { name: "Retour au tournoi" }).click();
    await Promise.all([pa, pb, pv].map(p => p.waitForSelector(".ec-podium"))); await pa.waitForTimeout(900); await photo(pa, "ec_18_classement_general", { fullPage: true }); await photo(pb, "ec_19_classement_petit", { fullPage: true });
    const lignes = await pa.locator(".ec-classement tbody tr").allInnerTexts();
    ok(/Classement général/.test(await pa.locator("#ec-zone").innerText()) && /Tu remportes le tournoi/.test(await pa.locator("#ec-zone").innerText()) && /^1\s+Alice/.test(lignes[0]) && /^2\s+Zoé/.test(lignes[1]) && /^3\s+Bob/.test(lignes[2]), "toutes les parties finies : classement général, Alice 2 points, Zoé 1, Bob 0", lignes);
    ok(/Tu finis 3e sur 3/.test(await pb.locator("#ec-zone").innerText()) && await pb.locator(".ec-podium > div").count() === 3 && await sansDebord(pb), "chacun voit son rang et le podium ; rien ne déborde à 320 px", await pb.locator("#ec-zone .sous-ecran").innerText());
    ok((await db()).echecs_membres.find(m => m.salon === M && m.pseudo === "Alice").titres === 1, "la gagnante a un titre");
    // Tournoi n° 2 : forfait, puis l'hôte termine.
    await pa.click("#ec-lancer"); await pb.waitForSelector("#ec-forfait"); await pb.click("#ec-forfait"); ok(/perdues par forfait/.test(await pb.locator("#quitter-texte").innerText()), "« Quitter le tournoi » prévient : forfait"); await pb.click("#quitter-oui");
    ok(await attendre(async () => /Tu as quitté ce tournoi/.test(await pb.locator("#ec-zone").innerText()) && /forfait/.test(await pa.locator(".ec-classement").innerText())), "forfait : ses parties sont perdues, les autres le voient");
    await pa.click("#ec-clore"); await pa.click("#quitter-oui"); ok(await attendre(async () => /Classement général/.test(await pa.locator("#ec-zone").innerText())) && (await partiesDe(M)).some(g => g.gagnant === 3), "l'hôte termine le tournoi : les parties non finies sont annulées");
    await pb.goto(pb.url()); await pb.click('#nav-bas [data-ecran="amis"]'); ok(/Tournoi de Alice\s+♟️ Échecs/.test(await pb.locator("#amis-parties").innerText()), "« Mes parties » liste le tournoi", await pb.locator("#amis-parties").innerText());

    console.log("5. Mini-tournoi au chrono");
    await pa.goto(pa.url()); await pa.click("#btn-echecs"); await pa.click("#ec-creer-tournoi"); await bouton(pa, /^⏱ 3 min/).click(); await pa.waitForSelector("#ec-code"); const K = await pa.locator("#ec-code").innerText(); await outil(`echecs_imposer?code=${K}&ordre=1`);
    await pb.fill("#rejoindre-code", K); await pb.click("#rejoindre-form button[type=submit]"); await pb.waitForSelector("#ec-zone"); await pv.goto(`${BASE}/?echecs=${K}`); await pv.waitForSelector("#ec-form-rejoindre"); await pv.click("#ec-form-rejoindre button");
    await pa.waitForSelector("#ec-lancer"); await pa.click("#ec-lancer");
    await Promise.all([pb, pv].map(p => p.waitForSelector("#ec-cases"))); ok(/La ronde commence dans \d+ s/.test(await msg(pb)) && /Ronde 1 sur 3/.test(await pa.locator("#ec-zone").innerText()), "au chrono : la partie de la ronde s'ouvre d'office chez les deux joueurs, compte à rebours de 10 s", await msg(pb)); await photo(pb, "ec_20_ronde");
    ok((await heures(pb)).join() === "3:00,3:00" && await pa.locator("#ec-cases").count() === 0, "3:00 chacun ; Alice, au repos cette ronde, reste sur la page du tournoi");
    await outil(`echecs_temps?code=${K}&ms=200000`); ok(await attendre(async () => /gagne au temps/.test(await fin(pb).catch(() => "")) || /au temps/.test(await pb.locator("#ec-fin").innerText()), 15000), "Bob ne joue pas : perdu au temps");
    await pa.waitForSelector("#ec-cases", { timeout: 15000 }); ok(/ronde 2/i.test(await pa.locator(".ch-entete").innerText()), "la ronde suivante s'ouvre toute seule chez Alice", await pa.locator(".ch-entete").innerText());

    const l = (await db()).evenements.filter(e => e.type === "minijeu" && e.donnees && e.donnees.jeu === "echecs"), a = new Set(l.map(e => e.donnees.action));
    ok(["ouverture", "solo_debut", "solo_fin", "aide_coups", "salon_cree", "salon_rejoint", "partie_finie", "tournoi_lance", "tournoi_fini"].every(x => a.has(x)), "traces « minijeu » envoyées", [...a]);
    ok(!erreurs.length, "aucune erreur JavaScript", erreurs.slice(0, 5));
  } catch (e) { console.error(e); echecs++; }
  await browser.close(); srv.kill(); console.log(echecs ? `\n${echecs} échec(s)` : "\nTous les tests passent"); process.exit(echecs ? 1 : 0);
})();
