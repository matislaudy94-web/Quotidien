// Tests de bout en bout : les dames. Seul contre le robot (prise obligatoire, rafle, victoire, abandon, reprise) ; duel
// lancé depuis une conversation entre deux téléphones, nulle proposée, revanche, chrono, coupure de réseau, lien d'un
// visiteur, petit écran.
// Lancer : node tests/test_dames_parcours.js
const { chromium, devices } = require("playwright");
const { spawn } = require("child_process");
const fs = require("fs"), path = require("path"), vm = require("vm");
const PORT = 8809, BASE = `http://localhost:${PORT}`;
const G = require(path.join(__dirname, "..", "grilles.json"));
const CAPT = process.env.CAPTURES || path.join(__dirname, "..", "captures_tests");
const D = (() => { const w = { document: {} }; vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "dames.js"), "utf8"), vm.createContext({ window: w, localStorage: { getItem: () => null, setItem() {} } })); return w.QuotidienDames; })();
let echecs = 0;
const ok = (c, m, d) => { console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
const db = async () => (await fetch(BASE + "/__test/db")).json();
const outil = (u) => fetch(`${BASE}/__test/${u}`);
const rpc = async (nom, params) => (await fetch(`${BASE}/rest/v1/rpc/${nom}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) })).json();
const attendre = async (f, ms = 12000) => { const fin = Date.now() + ms; for (;;) { const r = await f().catch(() => null); if (r || Date.now() > fin) return r; await new Promise(x => setTimeout(x, 100)); } };
const sansDebord = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll("#ecran-dames *")].filter(e => e.offsetWidth && !e.closest("svg") && !e.closest(".dm-damier") && !e.closest(".ec-coups")).every(e => { const r = e.getBoundingClientRect(); return r.right <= innerWidth + 1 && r.left >= -1; }));
const bouton = (page, nom) => page.locator("#joueur-corps").getByRole("button", { name: nom });
const msg = (page) => page.locator("#dm-msg").innerText(), fin = (page) => page.locator("#dm-titre-fin").innerText({ timeout: 300 }), pieces = (page) => page.locator(".dm-p:not(.prise)").count(), nbCoups = (page) => page.locator("#dm-coups b").count();
const quitter = async (page) => { await page.click("#dm-quitter"); await page.click("#quitter-oui"); };
// Jouer un coup : la pièce, puis chaque case où elle se pose (le jeu s'arrête de lui-même dès que le coup est joué).
const jouer = async (page, code) => { await page.waitForSelector("#dm-damier.a-toi"); const n = await nbCoups(page);
  for (const c of code.match(/../g)) { if (await nbCoups(page) > n) break; await page.locator(`#dm-cases [data-x="${Number(c) - 1}"]`).click(); }
  await attendre(async () => await nbCoups(page) > n, 3000); };
const ajoute = (s, c) => s + (s ? " " : "") + c;
let g = 5; const rnd = () => { g = (g * 1103515245 + 12345) % 2147483648; return g / 2147483648; };

// Une partie gagnée par les blancs (l'expert contre le niveau facile), moins son dernier coup : aux blancs de jouer et de gagner.
function partieGagnee() { for (;;) { let s = ""; for (;;) { const e = D.lire(s); if (e.gagnant !== null) { if (e.gagnant === 0) return s.split(" "); break; } s = ajoute(s, D.choisir(s, e.camp ? "facile" : "expert", { rnd, temps: 25 })); } } }
// Une position où le camp au trait doit prendre au moins deux pièces d'un coup.
function positionRafle() { for (;;) { let s = ""; for (;;) { const e = D.lire(s); if (e.gagnant !== null) break; if (e.coups[0].pris.length >= 2) return { coups: s, camp: e.camp, coup: e.coups[0] }; s = ajoute(s, e.coups[Math.floor(rnd() * e.coups.length)].code); } } }

(async () => {
  const GAGNE = partieGagnee(), AVANT = GAGNE.slice(0, -1).join(" "), DERNIER = GAGNE[GAGNE.length - 1], RAFLE = positionRafle();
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
  const profil = async (ps) => (await db()).amis_profils.find(x => x.pseudo === ps), duel = async (c) => (await db()).dm_salons.find(x => x.code === c);
  const lier = async (a, b) => { const x = await profil(a), y = await profil(b); await rpc("am_ajouter", { p_joueur: x.joueur, p_code: y.code }); await rpc("am_ajouter", { p_joueur: y.joueur, p_code: x.code }); };
  fs.mkdirSync(CAPT, { recursive: true });
  const photo = (page, nom, plus) => page.screenshot(Object.assign({ path: path.join(CAPT, nom + ".png") }, plus));
  try {
    const cal = {}; G.forEach((gr, i) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + i); cal[new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(d)] = gr.id; });
    session = await rpc("a_creer_session", { code: "code-test", p_nom: "Dames", p_calendrier: cal });
    const [pa, pb] = await Promise.all([joueur("Alice", { espece: "chat", costume: "pirate" }), joueur("Bob", { espece: "renard", fond: "ciel" }, { ...devices["iPhone SE"], viewport: { width: 320, height: 568 } })]);
    await lier("Alice", "Bob");

    console.log("1. Seul contre le robot");
    await pa.click('#nav-bas [data-ecran="accueil"]'); ok(/Dames[\s\S]*Seul ou à deux/.test(await pa.locator("#carte-dames").innerText()), "l'accueil a sa tuile « Dames »");
    await pa.click("#btn-dames"); await pa.waitForSelector(".p4-niveaux"); await pa.waitForTimeout(300); await photo(pa, "dm_1_accueil", { fullPage: true });
    ok(await pa.locator("[data-niveau]").count() === 3 && /Facile[\s\S]*Intermédiaire[\s\S]*Expert/.test(await pa.locator(".p4-niveaux").innerText()) && /règles en bref/.test(await pa.locator("#ecran-dames").innerText()) && await sansDebord(pa), "de l'accueil, un geste : les trois niveaux, et les règles en bref");
    await pa.click('[data-niveau="facile"]'); await pa.waitForSelector("#dm-damier.a-toi");
    ok(/Tu commences/.test(await msg(pa)) && await pieces(pa) === 40 && await pa.locator("#dm-cases button").count() === 50 && !await pa.locator("#nav-bas").isVisible() && await sansDebord(pa), "un geste de plus : la partie est lancée, 20 pions chacun, je commence", await msg(pa));
    ok(await pa.locator("#dm-cases button").first().getAttribute("data-x") === "0" && await pa.locator("#dm-cases button.peut").count() === 5, "avec les blancs, mon camp est en bas ; mes cinq pions qui peuvent bouger sont entourés");
    await pa.locator('#dm-cases [data-x="31"]').click(); ok(await pa.locator("#dm-cases button.cible").count() === 2 && await pa.locator('#dm-cases [data-x="31"].choisie').count() === 1, "je touche un pion : ses deux cases d'arrivée s'allument"); await photo(pa, "dm_2_choix");
    await pa.locator('#dm-cases [data-x="20"]').click(); ok(await pa.locator("#dm-cases button.choisie").count() === 0 && await nbCoups(pa) === 0, "toucher ailleurs annule le choix, sans rien jouer");
    await jouer(pa, "3228"); ok(/réfléchit/.test(await msg(pa)) && await pa.locator("#dm-damier.a-toi").count() === 0, "mon pion avance, le robot réfléchit, je ne peux pas jouer à sa place");
    ok(await attendre(async () => await nbCoups(pa) === 2 && /Le robot a joué \d+[-×]\d+\. /.test(await msg(pa))), "le robot répond, et le jeu dit où", await msg(pa)); await photo(pa, "dm_3_solo");
    await pa.goBack(); ok(/Êtes-vous sûr de quitter/.test(await pa.locator("#quitter-titre").innerText()) && /24 heures/.test(await pa.locator("#quitter-texte").innerText()), "retour du téléphone : la même question que dans les autres jeux"); await pa.click("#quitter-non"); ok(await nbCoups(pa) === 2, "« Non » : la partie continue");
    await quitter(pa); await pa.waitForSelector("#parties-en-cours"); ok(/Dames[\s\S]*niveau facile/.test(await pa.locator('[data-partie="dames"]').innerText()), "« Oui » : accueil, « Parties en cours »");
    await pa.click('[data-partie="dames"] [data-reprendre]'); ok(await nbCoups(pa) === 2 && await pa.locator("#dm-damier.a-toi").count() === 1, "« Reprendre » : la partie est gardée");
    const cle = await pa.evaluate(() => Object.keys(localStorage).find(k => k.startsWith("quotidien_dames_")));
    const reprendre = async (solo) => { await quitter(pa); await pa.evaluate(([k, s]) => { const e = JSON.parse(localStorage.getItem(k)); e.solo = s; localStorage.setItem(k, JSON.stringify(e)); }, [cle, solo]); await pa.reload(); await pa.click("#btn-dames"); await pa.click("#dm-reprendre"); await pa.waitForSelector("#dm-cases button"); };
    // Une prise de plusieurs pièces : elle est obligatoire, et se joue case après case.
    await reprendre({ coups: RAFLE.coups, niveau: "facile", moi: RAFLE.camp }); await pa.waitForSelector("#dm-damier.a-toi"); const nR = RAFLE.coup.pris.length, avantR = await pieces(pa);
    ok(new RegExp(`Tu dois prendre ${nR} pièces`).test(await msg(pa)) && await pa.locator("#dm-cases button").first().getAttribute("data-x") === (RAFLE.camp ? "49" : "0"), `une prise de ${nR} pièces est possible : le jeu dit qu'elle est obligatoire${RAFLE.camp ? " ; avec les noirs, le damier est retourné" : ""}`, await msg(pa));
    const departs = await pa.$$eval("#dm-cases button.peut", l => l.map(b => Number(b.dataset.x))), permis = new Set(D.lire(RAFLE.coups).coups.map(m => m.chemin[0]));
    ok(departs.length === permis.size && departs.every(x => permis.has(x)), "seules les pièces qui peuvent faire cette prise sont proposées", departs); await photo(pa, "dm_4_rafle");
    await jouer(pa, RAFLE.coup.code); ok(await nbCoups(pa) === D.lire(RAFLE.coups).n + 1 && /×/.test(await pa.locator("#dm-coups b.der").innerText()) && await attendre(async () => await pieces(pa) <= avantR - nR, 3000), "la rafle est jouée : les pièces prises quittent le damier", [avantR, await pieces(pa)]);
    // Une partie presque gagnée, puis la victoire.
    await reprendre({ coups: AVANT, niveau: "facile", moi: 0 }); await jouer(pa, DERNIER); await attendre(() => fin(pa)); await pa.waitForTimeout(900); await photo(pa, "dm_5_victoire");
    ok(/Tu gagnes/.test(await fin(pa)) && /1 victoire sur 1/.test(await pa.locator("#dm-fin").innerText()) && /pris toutes ses pièces|ne peut plus bouger/.test(await pa.locator("#dm-fin").innerText()), "victoire : la raison, et le bilan du niveau à jour", await pa.locator("#dm-fin").innerText());
    // Fin de partie, la même règle dans tous les jeux : rejouer, le niveau au-dessus, le menu du jeu, les autres jeux.
    const choixFin = (page) => page.locator("#dm-fin .actions-fin button").allInnerTexts().then(l => l.map(t => t.trim()).join(" | "));
    ok(await choixFin(pa) === "Passer au niveau intermédiaire | Rejouer | Niveaux et amis | Autres jeux" && await pa.locator("#dm-fin .btn.primary").innerText() === "Passer au niveau intermédiaire" && await sansDebord(pa), "fin gagnée : le niveau au-dessus en avant, puis rejouer, le menu du jeu et les autres jeux", await choixFin(pa));
    await pa.getByRole("button", { name: "Passer au niveau intermédiaire" }).click(); ok(await attendre(async () => await pieces(pa) === 40 && await nbCoups(pa) === 0) && /intermédiaire/i.test(await pa.locator(".ch-entete").innerText()), "« Passer au niveau intermédiaire » enchaîne");
    await reprendre({ coups: AVANT, niveau: "expert", moi: 1 }); // au robot, qui a les blancs : il gagne tout de suite
    ok(await attendre(async () => /Le robot gagne/.test(await fin(pa))), "l'expert ne rate pas une victoire");
    ok(await choixFin(pa) === "Rejouer | Niveaux et amis | Autres jeux" && await pa.locator("#dm-fin .btn.primary").innerText() === "Rejouer", "fin perdue au plus haut niveau : rejouer, le menu du jeu, les autres jeux", await choixFin(pa));
    await pa.getByRole("button", { name: "Autres jeux" }).click(); await pa.waitForSelector("#ecran-accueil:not(.hidden)"); ok(await pa.locator("#carte-puissance").isVisible() && await pa.locator("#parties-en-cours").count() === 0, "« Autres jeux » ramène à l'accueil des jeux, sans partie en cours"); await pa.click("#btn-dames");
    await pa.click('[data-niveau="facile"]'); await pa.waitForSelector("#dm-abandon"); await pa.click("#dm-abandon"); ok(/Le robot la gagne/.test(await pa.locator("#quitter-texte").innerText()), "contre le robot aussi, on peut abandonner : confirmation"); await pa.click("#quitter-oui");
    ok(await attendre(async () => /Le robot gagne par abandon/.test(await fin(pa))) && /1 victoire sur 2/.test(await pa.locator("#dm-fin").innerText()) && await choixFin(pa) === "Rejouer | Essayer le niveau intermédiaire | Niveaux et amis | Autres jeux", "abandon : la partie est comptée perdue ; le niveau au-dessus reste proposé", await pa.locator("#dm-fin").innerText());
    await pa.click("#dm-accueil"); const t0 = Date.now(); await pa.click('[data-niveau="expert"]'); await pa.waitForSelector("#dm-cases button");
    // À l'expert, j'ai déjà une partie au compteur : j'ai les noirs, le robot commence.
    ok(await attendre(async () => await nbCoups(pa) === 1 && /À toi/.test(await msg(pa))) && Date.now() - t0 < 6000 && await pa.locator("#dm-cases button").first().getAttribute("data-x") === "49", "une partie sur deux, le robot a les blancs et commence ; l'expert répond en moins de 6 secondes");
    await quitter(pa); await pa.waitForSelector("#ecran-accueil:not(.hidden)"); ok(/Partie en cours/.test(await pa.locator("#carte-dames").innerText()) && /niveau expert/.test(await pa.locator('[data-partie="dames"]').innerText()), "l'accueil propose de reprendre (tuile « Partie en cours », « Parties en cours »)");
    await pa.click('[data-partie="dames"] [data-supprimer]'); await pa.click("#quitter-oui"); ok(await pa.locator('[data-partie="dames"]').count() === 0, "« Supprimer » l'efface");
    await pa.evaluate((k) => { const e = JSON.parse(localStorage.getItem(k)); e.solo = { coups: "3228", niveau: "facile", moi: 1, maj: Date.now() - 25 * 3600000 }; localStorage.setItem(k, JSON.stringify(e)); }, cle); await pa.reload(); await pa.click("#btn-dames"); await pa.waitForSelector("[data-niveau]"); ok(await pa.locator("#dm-reprendre").count() === 0 && await pa.locator("[data-niveau]").count() === 3, "25 heures plus tard, la partie est abandonnée");
    ok((await db()).dm_salons.length === 0, "contre le robot, rien n'est envoyé au serveur");

    console.log("2. Un duel depuis la conversation");
    await pa.click('#nav-bas [data-ecran="amis"]'); await pa.locator("#amis-zone li", { hasText: "Bob" }).locator(".btn-ecrire").click(); await pa.waitForSelector("#conv-titre b"); await pa.waitForFunction(() => /Bob/.test(document.querySelector("#conv-titre").textContent));
    await pa.click("#conv-jouer"); await bouton(pa, /Dames/).click(); await pa.waitForTimeout(250); await photo(pa, "dm_6_temps");
    ok(/Combien de temps/.test(await pa.locator("#joueur-titre").innerText()) && await pa.locator("#joueur-corps button").count() === 6 && /15 min/.test(await pa.locator("#joueur-corps").innerText()), "« Jouer », « Dames » : on choisit sans chrono, 3, 5, 10 ou 15 minutes");
    await bouton(pa, /Sans chrono/).click(); await pa.waitForSelector("#dm-code"); const C = await pa.locator("#dm-code").innerText(); await photo(pa, "dm_7_attente");
    ok(!await pa.locator("#dlg-joueur").evaluate(d => d.open) && (await duel(C)).duree === 0, "le duel attend Bob");
    await pb.waitForSelector("#invitation:not(.hidden)"); ok(/Alice t'attend aux dames/.test(await pb.locator("#invitation").innerText()), "Bob reçoit le bandeau « Alice t'attend aux dames »", await pb.locator("#invitation").innerText());
    await pb.locator("#conv-liste [data-conv]").click(); await pb.waitForSelector(".conv-carte [data-partie]"); await photo(pb, "dm_8_carte");
    ok(/Dames[\s\S]*en attente d'un adversaire · sans chrono/.test(await pb.locator(".conv-carte").innerText()), "et la carte dans la conversation", await pb.locator(".conv-carte").innerText());
    await pb.locator(".conv-carte [data-partie]").click(); await Promise.all([pa, pb].map(p => p.waitForSelector("#dm-damier")));
    const X = (await duel(C)).premier === 0 ? pa : pb, Y = X === pa ? pb : pa, nX = X === pa ? "Alice" : "Bob", nY = X === pa ? "Bob" : "Alice";
    ok(await attendre(async () => /Tu commences/.test(await msg(X)) && new RegExp(`À ${nX} de jouer`).test(await msg(Y))), "un toucher : la partie commence chez les deux");
    ok(await Y.locator("#dm-damier.a-toi").count() === 0 && await Y.locator("#dm-cases button.peut").count() === 0 && await Y.locator("#dm-cases button").first().getAttribute("data-x") === "49" && await sansDebord(pb), "pas mon tour : rien à toucher ; celui qui a les noirs voit le damier de son côté ; rien ne déborde à 320 px");
    await Y.locator('#dm-cases [data-x="18"]').click(); ok(await Y.locator("#dm-cases button.choisie").count() === 0, "toucher un pion hors de son tour ne fait rien");
    await jouer(X, "3228"); ok(await attendre(async () => await nbCoups(Y) === 1 && /a joué 32-28\. À toi/.test(await msg(Y))), "le coup arrive chez l'autre", await msg(Y));
    await jouer(Y, "1923"); ok(await attendre(async () => /a joué 19-23\. Tu dois prendre\./.test(await msg(X))) && await X.locator("#dm-cases button.peut").count() === 1, "un pion est en prise : le jeu dit qu'il faut prendre, et ne propose que cette pièce", await msg(X));
    await X.locator('#dm-cases [data-x="30"]').click(); ok(await X.locator("#dm-cases button.choisie").count() === 0, "un autre pion ne se laisse pas choisir");
    await jouer(X, "2819"); await jouer(Y, "1423"); ok(await attendre(async () => await nbCoups(X) === 4 && await pieces(X) === 38) && await pieces(Y) === 38, "prise et reprise : 19 pions chacun, sur les deux téléphones", [await pieces(X), await pieces(Y)]);
    await Y.waitForTimeout(500); await photo(pb, "dm_9_duel_petit"); await photo(pa, "dm_9_duel");
    ok(/19 pièces/.test(await X.locator("#dm-haut").innerText()) && /19 pièces/.test(await X.locator("#dm-bas").innerText()) && /32-28[\s\S]*28×19/.test(await X.locator("#dm-coups").innerText()), "le compte des pièces et la liste des coups suivent");
    // X part : il revient par la conversation, qui lui dit que c'est à lui.
    await X.click("#dm-quitter"); ok(/La partie t'attend/.test(await X.locator("#quitter-texte").innerText()), "sans chrono, la question le rassure"); await X.click("#quitter-oui"); await X.waitForSelector("#conv-fil"); ok(true, "« Quitter » ramène à la conversation");
    await X.waitForFunction(() => { const c = document.querySelector(".conv-carte"); return !!c && /à toi de jouer/.test(c.textContent); }); ok(await X.locator(".conv-carte .btn.primary").innerText() === "Jouer", "la carte dit « à toi de jouer »");
    let partie = "3228 1923 2819 1423"; const coupLibre = () => D.lire(partie).coups[0].code;
    await X.locator(".conv-carte [data-partie]").click(); await X.waitForSelector("#dm-damier.a-toi"); ok(await nbCoups(X) === 4, "« Jouer » rouvre la partie où elle en était");
    let c = coupLibre(); await jouer(X, c); partie = ajoute(partie, c); await outil(`dm_absents?code=${C}`); await X.click("#dm-quitter"); await X.click("#quitter-oui"); await X.waitForSelector("#conv-fil"); await X.click("#conv-retour"); await X.click('#nav-bas [data-ecran="accueil"]');
    await outil(`dm_absents?code=${C}`); c = coupLibre(); await jouer(Y, c); partie = ajoute(partie, c);
    await X.waitForSelector("#invitation:not(.hidden)"); ok(new RegExp(`${nY} t'attend`).test(await X.locator("#invitation").innerText()), "ailleurs dans Quotidien, le bandeau le prévient");
    await X.click("#inv-oui"); await X.waitForSelector("#dm-damier.a-toi"); ok(await nbCoups(X) === 6, "« Rejoindre » rouvre la partie");
    // Proposer la nulle : refusée, puis la fin de partie.
    await X.click("#dm-nulle"); ok(await attendre(async () => new RegExp(`${nX} propose la nulle`).test(await Y.locator("#dm-offre").innerText())) && /Nulle proposée/.test(await X.locator("#dm-offre").innerText()), "proposer la nulle : l'autre la voit"); await photo(Y, "dm_10_nulle");
    await Y.click("#dm-nulle-non"); ok(await attendre(async () => !(await X.locator("#dm-offre").innerText()).trim() && await X.locator("#dm-nulle").isDisabled() === false) && (await duel(C)).nulle_par === null, "refusée : la partie continue");
    await X.click("#dm-nulle"); ok(await attendre(async () => /attends deux coups/.test(await X.locator("#toast-nav, .toast").first().innerText().catch(() => "")), 3000) || (await duel(C)).nulle_par === null, "pas de nouvelle proposition avant deux coups");
    ok(await (await outil(`dm_poser?code=${C}&coups=${encodeURIComponent(AVANT)}`)).text() === "ok", "(le test pose une fin de partie)"); await attendre(async () => await nbCoups(X) === GAGNE.length - 1);
    await jouer(X, DERNIER);
    ok(await attendre(async () => /Tu gagnes/.test(await fin(X)) && new RegExp(`${nX} gagne`).test(await fin(Y))), "dernière prise : gagné d'un côté, perdu de l'autre"); await Y.waitForTimeout(900); await photo(Y, "dm_11_defaite");
    ok(/Toi 1 · /.test(await X.locator("#dm-fin").innerText()) && await Y.locator("#dm-fin .actions-fin button").allInnerTexts().then(l => l.join(" | ")) === "Revanche | Retour à la conversation | Autres jeux" && await X.locator("#dm-fin .actions-fin button").allInnerTexts().then(l => l.join(" | ")) === "Revanche | Retour aux dames | Autres jeux", "le score du duel ; revanche, retour (à la conversation, ou aux dames pour qui est venu par le bandeau), autres jeux", await X.locator("#dm-fin").innerText());
    await Promise.all([X.click("#dm-revanche"), Y.click("#dm-revanche").catch(() => {})]);
    ok(await attendre(async () => /Tu commences/.test(await msg(Y)) && /partie 2/i.test(await X.locator(".ch-entete").innerText())) && (await duel(C)).partie === 2 && await attendre(async () => await Y.locator("#dm-cases button").first().getAttribute("data-x") === "0"), "revanche demandée par les deux : une seule partie, l'autre prend les blancs");
    await jouer(Y, "3228"); await jouer(X, "1822"); await Y.waitForSelector("#dm-damier.a-toi"); await Y.click("#dm-nulle"); await X.waitForSelector("#dm-nulle-oui"); await X.click("#dm-nulle-oui");
    ok(await attendre(async () => /Partie nulle/.test(await fin(X)) && /Partie nulle/.test(await fin(Y))) && /commun accord/.test(await Y.locator("#dm-fin").innerText()) && /1 nulle/.test(await Y.locator("#dm-fin").innerText()), "nulle acceptée : partie nulle des deux côtés", await Y.locator("#dm-fin").innerText());
    await X.click("#dm-revanche"); await Y.locator("#dm-revanche", { hasText: "Accepter" }).click(); await X.waitForSelector("#dm-damier.a-toi"); await jouer(X, "3228"); await X.click("#dm-abandon"); ok(new RegExp(`${nY} la gagne`).test(await X.locator("#quitter-texte").innerText()), "abandonner demande confirmation"); await X.click("#quitter-oui");
    ok(await attendre(async () => /Tu gagnes par abandon/.test(await fin(Y)) && /gagne par abandon/.test(await fin(X))), "abandon : l'autre gagne");
    await Y.click("#dm-accueil"); await Y.waitForSelector(".conv-palmares:not(.hidden)"); const pal = await Y.locator("#conv-palmares").innerText(); await photo(Y, "dm_12_bilan");
    ok(/3 parties : (toi 1 · (Alice|Bob) 1|(Alice|Bob) 1 · toi 1)/.test(pal) && await Y.locator("#conv-palmares svg.ico-jeu").count() === 1, "retour à la conversation : le total des parties y est (une victoire chacun, une nulle)", pal);

    console.log("3. Au chrono");
    await pa.goto(pa.url()); await pb.goto(pb.url()); await pa.click('#nav-bas [data-ecran="amis"]'); await pa.locator("#conv-liste [data-conv]").click(); await pa.waitForSelector("#conv-titre b"); await pa.waitForFunction(() => /Bob/.test(document.querySelector("#conv-titre").textContent));
    await pa.click("#conv-jouer"); await bouton(pa, /Dames/).click(); await bouton(pa, /^⏱ 5 min/).click(); await pa.waitForSelector("#dm-code"); const T = await pa.locator("#dm-code").innerText();
    await pb.waitForSelector("#invitation:not(.hidden)"); await pb.click("#inv-oui"); await Promise.all([pa, pb].map(p => p.waitForSelector("#dm-damier")));
    const U = (await duel(T)).premier === 0 ? pa : pb, V = U === pa ? pb : pa, heure = (p, camp) => p.locator("#dm-h" + camp).innerText();
    ok(await heure(U, 0) === "5:00" && await heure(U, 1) === "5:00" && /chrono part après/.test(await msg(U)), "5:00 chacun, chrono arrêté jusqu'au premier coup de chacun");
    await jouer(U, "3530"); await jouer(V, "1722"); await U.waitForSelector("#dm-damier.a-toi"); await U.waitForTimeout(2300); const h = [await heure(U, 0), await heure(U, 1)];
    ok(/^4:5[5-8]$/.test(h[0]) && h[1] === "5:00", "le temps de celui qui réfléchit descend, pas l'autre", h); await photo(U, "dm_13_chrono"); ok(await sansDebord(pb), "avec les chronos, rien ne déborde à 320 px");
    await jouer(U, "3025"); ok(await attendre(async () => /^4:5/.test(await heure(V, 0)) && /^4:5/.test(await heure(V, 1))), "son coup joué, c'est le chrono de l'autre qui tourne");
    await V.click("#dm-quitter"); ok(/chrono continue/.test(await V.locator("#quitter-texte").innerText()), "quitter une partie au chrono : la question prévient que le temps continue"); await outil(`dm_temps?code=${T}&ms=290000`);
    await attendre(async () => await V.locator(".ec-horloge.urgent").count() === 1); await photo(V, "dm_14_urgent");
    ok(await attendre(async () => /Tu gagnes au temps/.test(await fin(U)) && /gagne au temps/.test(await fin(V)), 15000), "à zéro : perdu au temps, des deux côtés"); ok(!await V.locator("#dlg-quitter").evaluate(d => d.open), "la question se ferme quand la partie finit");
    const sT = (await db()).dm_membres.filter(m => m.salon === T); ok(sT.every(m => m.parties === 1) && sT.reduce((n, m) => n + m.victoires, 0) === 1, "la partie n'est comptée qu'une fois");

    console.log("4. Réseau, liens, codes");
    await U.click("#dm-revanche"); await V.locator("#dm-revanche", { hasText: "Accepter" }).click(); await V.waitForSelector("#dm-damier.a-toi"); coupure = true; await V.context().setOffline(true);
    await V.locator('#dm-cases [data-x="31"]').click(); await V.locator('#dm-cases [data-x="27"]').click(); ok(await nbCoups(V) === 1, "hors ligne : le pion avance");
    ok(await attendre(async () => await nbCoups(V) === 0 && /À toi|Tu commences/.test(await msg(V)) && await V.locator('.dm-p[data-x="31"]').count() === 1), "le coup n'est pas parti : il est repris, on peut rejouer"); await V.context().setOffline(false); await jouer(V, "3228"); ok(await attendre(async () => await nbCoups(U) === 1), "le réseau revient : le coup passe"); coupure = false;
    const pv = await telephone("Visiteur"); await pa.goto(pa.url()); await pa.click('#nav-bas [data-ecran="amis"]'); await pa.click("#amis-creer-btn"); await pa.click("#jeu-dames-duel-btn"); await bouton(pa, /3 min/).click(); await pa.waitForSelector("#dm-code"); const L = await pa.locator("#dm-code").innerText();
    ok(await pa.locator("#dm-amis").count() === 1 && await pa.locator("#ecran-dames .linkbox input").inputValue() === `${BASE}/?dames=${L}`, "depuis « Créer une partie » : un lien à envoyer, et les amis en ligne à inviter");
    await pv.goto(`${BASE}/?dames=${L}`); await pv.waitForSelector("#dm-champ-pseudo"); await photo(pv, "dm_15_visiteur"); ok(/Alice te défie/.test(await pv.locator("#ecran-dames").innerText()) && !await pv.locator("#nav-bas").isVisible(), "un visiteur ouvre le lien : le défi, rien d'autre");
    await pv.fill("#dm-champ-pseudo", "alice"); await pv.click("#dm-form-rejoindre button"); await attendre(async () => /déjà ce pseudo/.test(await pv.locator("#dm-err").innerText())); await pv.fill("#dm-champ-pseudo", "Zoé"); await pv.click("#dm-form-rejoindre button"); await pv.waitForSelector("#dm-damier");
    await pa.waitForSelector("#dm-damier"); ok(/Zoé/.test(await pa.locator("#dm-haut").innerText()), "pseudo déjà pris refusé, puis la partie commence");
    await pb.goto(pb.url()); await pb.click('#nav-bas [data-ecran="amis"]'); await pb.fill("#rejoindre-code", L); await pb.click("#rejoindre-form button[type=submit]"); ok(await attendre(async () => /déjà ses deux joueurs/.test(await pb.locator("#rejoindre-err").innerText())), "« Rejoindre une partie » connaît les codes de duel, et dit quand c'est complet");
    ok(/Dames/.test(await pb.locator("#amis-parties").innerText()), "« Mes parties » liste les duels");
    const l = (await db()).evenements.filter(e => e.type === "minijeu" && e.donnees && e.donnees.jeu === "dames"), a = new Set(l.map(e => e.donnees.action));
    ok(["ouverture", "solo_debut", "solo_fin", "salon_cree", "salon_rejoint", "partie_finie"].every(x => a.has(x)), "traces « minijeu » envoyées", [...a]);
    ok(!erreurs.length, "aucune erreur JavaScript", erreurs.slice(0, 5));
  } catch (e) { console.error(e); echecs++; }
  await browser.close(); srv.kill(); console.log(echecs ? `\n${echecs} échec(s)` : "\nTous les tests passent"); process.exit(echecs ? 1 : 0);
})();
