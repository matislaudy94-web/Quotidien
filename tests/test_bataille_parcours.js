// Tests de bout en bout : la Bataille (le jeu de cartes), contre 1 à 3 robots. De vraies parties jouées au doigt sur un
// téléphone simulé : un pli, une bataille, une double bataille, quitter et reprendre (aussi en pleine bataille), les
// fins de partie (victoire, défaite, à court de cartes pendant une bataille), l'abandon, la partie automatique, les
// parties à 3 et 4 joueurs (bataille entre robots, robot éliminé, moi éliminé), l'historique et les traces.
// Lancer : node tests/test_bataille_parcours.js
const { chromium, devices } = require("playwright");
const { spawn } = require("child_process");
const fs = require("fs"), path = require("path");
const PORT = 8818, BASE = `http://localhost:${PORT}`;
const G = require(path.join(__dirname, "..", "grilles.json"));
const CAPT = process.env.CAPTURES || path.join(__dirname, "..", "captures_tests");
let echecs = 0, total = 0;
const ok = (c, m, d) => { total++; console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
const db = async () => (await fetch(BASE + "/__test/db")).json();
const rpc = async (nom, params) => (await fetch(`${BASE}/rest/v1/rpc/${nom}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) })).json();
const attendre = async (f, ms = 15000) => { const fin = Date.now() + ms; for (;;) { const r = await f().catch(() => null); if (r || Date.now() > fin) return r; await new Promise(x => setTimeout(x, 60)); } };
const hors = (page) => page.evaluate(() => [...document.querySelectorAll("#ecran-bataille *")].filter(e => e.offsetWidth && !e.closest("svg") && !e.classList.contains("sz-vol")).filter(e => { const r = e.getBoundingClientRect(); return r.right > innerWidth + 1 || r.left < -1; }).map(e => e.tagName + "." + e.className + " " + Math.round(e.getBoundingClientRect().left) + "→" + Math.round(e.getBoundingClientRect().right)).slice(0, 6));
const sansDebord = async (page) => await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth) && (await hors(page)).length === 0;

// Une carte s'écrit valeur + couleur : "6c" (6 de cœur), "Vp" (valet de pique), "10k" (10 de carreau), "At" (as de trèfle).
const VAL = { A: 1, V: 11, D: 12, R: 13 }, COUL = { p: 0, c: 1, k: 2, t: 3 };
const C = (s) => COUL[s.slice(-1)] * 13 + (VAL[s.slice(0, -1)] || Number(s.slice(0, -1))) - 1;
const L = (s) => s ? s.split(" ").map(C) : [];
const N = (c) => (["", "A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "V", "D", "R"][c % 13 + 1]) + "pckt"[Math.floor(c / 13)];
const JEU = (jeu) => Array.from({ length: 52 }, (_, i) => i).filter(c => jeu !== 32 || c % 13 === 0 || c % 13 >= 6);
// Un paquet arrangé : le dessus du tas de chaque joueur, dans l'ordre où ses cartes seront retournées. Les cartes sont
// données une par une en commençant par moi : la carte n° i va au joueur i modulo le nombre de joueurs.
const arrange = (tas, jeu) => { const dessus = tas.map(L), nb = tas.length, reste = JEU(jeu).filter(c => ![].concat(...dessus).includes(c)), p = [];
  for (let k = 0; k * nb < JEU(jeu).length; k++) for (let j = 0; j < nb && p.length < JEU(jeu).length; j++) p.push(dessus[j][k] != null ? dessus[j][k] : reste.shift());
  return p; };
// Une partie gardée : les tas donnés (le dernier reçoit tout le reste du jeu, sous les cartes écrites).
const etat = (tas, jeu, plus) => { const t = tas.map(L), reste = JEU(jeu || 32).filter(c => ![].concat(...t).includes(c)); t[t.length - 1] = t[t.length - 1].concat(reste);
  return Object.assign({ nb: t.length, jeu: jeu || 32, tas: t, pot: [], lice: null, ecart: [], elimines: [], phase: "jeu", gagnant: null, nul: false, limite: false, tours: 200, plis: 150, batailles: 20, serie: 0, plusLongue: 2 }, plus || {}); };

// Ce que l'écran montre.
const nombre = (page, sel) => page.locator(sel).innerText().then(t => parseInt(t.trim(), 10));
const tas = (page, j) => nombre(page, `[data-tas="${j}"]`);
const pose = (page, j) => page.locator(`#bt-pose-${j} [data-c]`).getAttribute("data-c", { timeout: 300 }).then(c => N(Number(c))).catch(() => "");
const msg = (page) => page.locator("#bt-msg").innerText(), bouton = (page) => page.locator("#bt-retourner").innerText();
const enjeu = (page) => page.locator("#bt-enjeu").innerText();
const fini = (page) => page.locator("#bt-titre-fin").count();
// Un retournement : toucher le bouton (ou mon tas), puis attendre la fin du dessin.
const repos = (page) => page.waitForSelector('#bt-table[data-anim="0"], #bt-titre-fin');
const retourner = async (page, sel) => { await page.click(sel || "#bt-retourner"); await repos(page); };
const quitter = async (page) => { await page.click("#bt-quitter"); await page.click("#quitter-oui"); };
const titreFin = (page) => page.locator("#bt-titre-fin").innerText({ timeout: 2000 }), texteFin = (page) => page.locator("#bt-fin").innerText();
const choixFin = (page) => page.locator("#bt-fin .actions-fin button").allInnerTexts().then(l => l.map(t => t.trim()).join(" | "));
// La mémoire de l'appareil : la partie gardée, les bilans, l'historique.
const memoire = (page) => page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k => k.startsWith("quotidien_bataille_"))) || "null"));

(async () => {
  const srv = spawn("node", [path.join(__dirname, "serveur_test.js")], { env: { ...process.env, PORT: String(PORT) }, stdio: "inherit" });
  await new Promise(r => setTimeout(r, 800));
  const browser = await chromium.launch(), erreurs = [];
  // Les cartes sont battues sur le téléphone : le test range le paquet de la prochaine partie (window.__paquets, vidé au
  // fur et à mesure ; vide, le paquet est battu au sort) et fait jouer la partie sans pauses.
  const telephone = async (nom, options = devices["iPhone 13"]) => {
    const ctx = await browser.newContext(options); await ctx.addInitScript(() => { try { localStorage.setItem("quotidien_regles_vues", "true"); } catch (e) {}
      window.__paquets = []; window.QuotidienBataillePaquet = () => window.__paquets.shift() || null;
      window.QuotidienBatailleAlea = Object.assign(() => Math.random(), { vite: true }); });
    const page = await ctx.newPage(); page.on("pageerror", e => erreurs.push(nom + " " + e)); page.on("console", m => { if (m.type() === "error") erreurs.push(nom + " " + m.text()); }); return page;
  };
  const joueur = async (nom, options) => {
    const page = await telephone(nom, options), [{ id }] = await rpc("a_creer_participants", { code: "code-test", p_session: session.id, n: 1 });
    await page.goto(`${BASE}/?p=${id}`); await page.waitForSelector("#nav-bas:not(.hidden)"); await page.waitForSelector("#btn-bataille"); return page;
  };
  const paquet = (page, p) => page.evaluate((x) => { window.__paquets.push(x); }, p);
  // Pose une partie gardée sur l'appareil, puis la rouvre depuis l'accueil du jeu.
  const reprendre = async (page, solo) => {
    await page.evaluate((s) => { const k = Object.keys(localStorage).find(x => x.startsWith("quotidien_bataille_")), e = JSON.parse(localStorage.getItem(k)); e.solo = Object.assign({ maj: Date.now() }, s); localStorage.setItem(k, JSON.stringify(e)); }, solo);
    await page.reload(); await page.waitForSelector("#btn-bataille"); await page.click("#btn-bataille"); await page.click("#bt-reprendre"); await page.waitForSelector("#bt-retourner");
  };
  fs.mkdirSync(CAPT, { recursive: true });
  const photo = (page, nom, plus) => page.screenshot(Object.assign({ path: path.join(CAPT, nom + ".png") }, plus));
  let session = null;
  try {
    const cal = {}; G.forEach((gr, i) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + i); cal[new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(d)] = gr.id; });
    session = await rpc("a_creer_session", { code: "code-test", p_nom: "Bataille", p_calendrier: cal });
    const pa = await joueur("Alice");

    console.log("1. L'accueil du jeu");
    ok(/Bataille[\s\S]*Seul ou jusqu'à 4/.test(await pa.locator("#carte-bataille").innerText()) && !/navale/i.test(await pa.locator("#carte-bataille").innerText()), "l'accueil a sa tuile « Bataille »", await pa.locator("#carte-bataille").innerText());
    ok(await pa.$$eval('[data-rangee="cartes"] .mini-jeu', t => { const ids = t.map(x => x.id); return ids.indexOf("carte-bataille") === ids.indexOf("carte-szpaki") + 1 && ids.indexOf("carte-szpaki") >= 0; }), "sa tuile vient juste après celle de Szpaki, dans la rangée « Jeux de cartes » (accueil par catégories, 24/12/2026)");
    await pa.click("#btn-bataille"); await pa.waitForSelector("#bt-nouvelle"); await pa.waitForTimeout(300); await photo(pa, "bt_1_accueil", { fullPage: true });
    const acc = (await pa.locator("#ecran-bataille").innerText()).replace(/\s+/g, " ");
    ok(/La plus forte carte ramasse tout/.test(acc) && /Nouvelle partie/.test(acc) && /Règles du jeu/.test(acc) && /Deux cartes égales : bataille !/.test(acc) && /face cachée/.test(acc) && /dernier à avoir des cartes gagne/.test(acc) && /jeu de hasard/.test(acc) && await pa.locator(".sz-apercu .sz-carte").count() === 5 && await pa.locator("#ecran-bataille .btn-regles-jeu").count() === 1 && await pa.locator("#bt-regles[open]").count() === 1,
      "nom du jeu, cartes en illustration, principe, « Nouvelle partie », règles ouvertes la première fois", acc.slice(0, 200));
    ok((await pa.locator("#bt-nb button").allInnerTexts()).join("|") === "2 joueurs|3 joueurs|4 joueurs" && (await pa.locator("#bt-jeu button").allInnerTexts()).join("|") === "32 cartes|52 cartes" && await pa.locator('#bt-jeu [data-v="32"]').getAttribute("aria-pressed") === "true" && await pa.locator('#bt-nb [data-v="1"]').getAttribute("aria-pressed") === "true",
      "on choisit 2, 3 ou 4 joueurs et le jeu de 32 ou de 52 cartes ; au départ : 2 joueurs, 32 cartes");
    ok(await pa.locator("#bt-reprendre").count() === 0 && await pa.locator("#bt-historique").count() === 0 && await sansDebord(pa), "pas de partie à reprendre ni d'historique au début ; rien ne dépasse", await hors(pa));
    await pa.click('#bt-jeu [data-v="52"]'); ok(/Le jeu entier : une partie longue[\s\S]*52 cartes : pas encore joué/.test(await pa.locator("#bt-desc").innerText()) && await pa.locator('#bt-jeu [data-v="52"]').getAttribute("aria-pressed") === "true", "le jeu choisi est expliqué, avec son bilan", await pa.locator("#bt-desc").innerText());
    await pa.click('#bt-jeu [data-v="32"]'); ok(/Du 7 à l'As : une partie rapide/.test(await pa.locator("#bt-desc").innerText()), "retour au jeu de 32 cartes");

    console.log("2. Une partie à 2 joueurs, au doigt : un pli, une bataille, une double bataille");
    // Moi : R♠ 8♠ 9♠ (7♦ cachée) D♠ 10♠ (7♠ cachée) V♠ (8♥ cachée) A♠. Le robot : 7♥ A♥ 9♥ (8♦ cachée) 10♥ 10♦ (7♣ cachée) V♥ (8♣ cachée) R♥.
    await paquet(pa, arrange(["Rp 8p 9p 7k Dp 10p 7p Vp 8c Ap", "7c Ac 9c 8k 10c 10k 7t Vc 8t Rc"], 32));
    await pa.click("#bt-nouvelle"); await pa.waitForSelector("#bt-retourner"); await repos(pa); await pa.waitForTimeout(400); await photo(pa, "bt_2_table");
    const robot = await pa.locator("#bt-p-1 .bt-nom").innerText();
    ok(await tas(pa, 0) === 16 && await tas(pa, 1) === 16 && /Les cartes sont distribuées : 16 chacun\. Retourne ta première carte/.test(await msg(pa)) && await bouton(pa) === "Retourner ma carte" && await enjeu(pa) === "", "16 cartes chacun, le bouton « Retourner ma carte »", [await tas(pa, 0), await tas(pa, 1), await msg(pa)]);
    ok(/Bataille · 32 cartes/i.test(await pa.locator("#bt-titre").innerText()) && robot.length > 2 && await pa.locator("#bt-parts i").count() === 2 && /Toi : 16 cartes, .* : 16 cartes/.test(await pa.locator("#bt-parts").getAttribute("aria-label")), "le titre dit le jeu de cartes ; la barre montre la part de chacun", await pa.locator("#bt-parts").getAttribute("aria-label"));
    ok(await pa.locator("#ecran-bataille [data-c]").count() === 0 && await pa.locator("#ecran-bataille").evaluate(el => !/ de (pique|cœur|carreau|trèfle)/.test(el.innerHTML)), "aucune carte n'est dans la page avant d'être retournée (ni les miennes, ni celles du robot)");
    ok(await pa.locator('#bt-rythme [data-v="main"]').getAttribute("aria-pressed") === "true" && await pa.locator("#bt-rythme button").count() === 3 && await sansDebord(pa), "trois rythmes : « À la main » (choisi), « Auto », « Rapide » ; rien ne dépasse", await hors(pa));
    const visible = await pa.evaluate(() => ["bt-retourner", "bt-montas", "bt-rythme"].every(id => { const b = document.getElementById(id).getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight + 1; }));
    ok(visible, "mon tas, le bouton et le rythme sont à l'écran sans faire défiler");
    await retourner(pa);
    ok(await tas(pa, 0) === 17 && await tas(pa, 1) === 15 && await msg(pa) === "Ton Roi l'emporte : tu ramasses 2 cartes." && await pose(pa, 0) === "" && await pose(pa, 1) === "", "Roi contre 7 : je ramasse les 2 cartes, le tapis est vide", [await msg(pa), await tas(pa, 0), await tas(pa, 1)]);
    await retourner(pa, "#bt-montas");
    ok(await tas(pa, 0) === 16 && await tas(pa, 1) === 16 && await msg(pa) === `${robot} l'emporte avec son As et ramasse 2 cartes.`, "8 contre As (en touchant mon tas) : le robot ramasse", [await msg(pa), await tas(pa, 0), await tas(pa, 1)]);
    await retourner(pa); await pa.waitForTimeout(350); await photo(pa, "bt_3_bataille");
    ok(await msg(pa) === `Bataille de 9 entre toi et ${robot} !` && await bouton(pa) === "Bataille ! Retourner" && await enjeu(pa) === "En jeu : 2 cartes" && await tas(pa, 0) === 15 && await tas(pa, 1) === 15, "9 contre 9 : bataille, les 2 cartes restent en jeu", [await msg(pa), await bouton(pa), await enjeu(pa)]);
    ok(await pose(pa, 0) === "9p" && await pose(pa, 1) === "9c" && await pa.locator(".bt-pose.forte").count() === 2 && await pa.locator("#bt-parts .pot").count() === 1 && await pa.locator("#bt-effet").evaluate(e => e.textContent) === "Bataille !", "les deux 9 restent sur le tapis, entourés ; bandeau « Bataille ! »", [await pose(pa, 0), await pose(pa, 1)]);

    console.log("3. Quitter, reprendre (en pleine bataille)");
    await pa.click("#bt-quitter"); ok(/gardée 24 heures/.test(await pa.locator("#dlg-quitter").innerText()), "« Quitter » : la partie est gardée 24 heures", await pa.locator("#dlg-quitter").innerText());
    await pa.click("#quitter-non"); ok(await pa.locator("#bt-tapis").count() === 1, "« Non » : on reste à la table");
    await quitter(pa); await pa.waitForSelector("#parties-en-cours");
    ok(/Bataille[\s\S]*contre 1 robot · tu as 15 cartes/.test(await pa.locator('[data-partie="bataille"]').innerText()) && /Partie en cours/.test(await pa.locator("#carte-bataille").innerText()), "« Oui » : accueil, « Parties en cours », et la tuile le dit", await pa.locator('[data-partie="bataille"]').innerText());
    await pa.click('[data-partie="bataille"] [data-reprendre]'); await pa.waitForSelector("#bt-retourner");
    ok(await msg(pa) === `Bataille en cours entre toi et ${robot} : 2 cartes en jeu. À toi de retourner.` && await bouton(pa) === "Bataille ! Retourner" && await enjeu(pa) === "En jeu : 2 cartes" && await tas(pa, 0) === 15 && await tas(pa, 1) === 15, "« Reprendre » : la bataille m'attend, avec ses 2 cartes en jeu", await msg(pa));
    await pa.reload(); await pa.waitForSelector("#btn-bataille"); await pa.click("#btn-bataille"); await pa.waitForSelector("#ecran-bataille:not(.hidden)");
    ok(new RegExp("Ta partie t'attend[\\s\\S]*32 cartes · toi 15 · " + robot + " 15").test(await pa.locator("#ecran-bataille").innerText()) && await pa.locator("#bt-regles[open]").count() === 0, "page rechargée : l'accueil du jeu propose de reprendre", (await pa.locator("#ecran-bataille").innerText()).slice(0, 200));
    await pa.click("#bt-reprendre"); await pa.waitForSelector("#bt-retourner");
    // Pendant la partie : un seul bouton pour sortir (« Quitter », petit et rouge), la flèche « ← » s'efface, le « ? » ouvre les règles du jeu.
    ok(await pa.locator("#btn-quitter").isHidden() && await pa.locator("#btn-regles").isVisible() && await pa.locator("#bt-quitter").evaluate(b => b.offsetHeight) === 30, "en partie : pas de flèche « ← » en plus du « Quitter » rouge (30 px, comme dans les autres jeux), et le « ? » est en haut");
    await pa.click("#btn-regles"); await pa.waitForSelector("#dlg-regles-jeu[open]"); const regles = (await pa.locator("#rj-corps").innerText()).replace(/\s+/g, " ");
    ok(await pa.locator("#rj-titre").innerText() === "Bataille" && /As, Roi, Dame, Valet/.test(regles) && /une carte face cachée/.test(regles) && /dernier joueur à avoir des cartes/.test(regles) && /couleur ne compte pas/.test(regles), "le « ? » ouvre les règles détaillées de la bataille");
    await pa.click("#dlg-regles-jeu [data-close]"); await pa.waitForSelector("#dlg-regles-jeu:not([open])", { state: "attached" });
    await pa.click("#bt-voir-regles"); await pa.waitForSelector("#dlg-regles-jeu[open]"); ok(await pa.locator("#rj-titre").innerText() === "Bataille", "le bouton « Règles » sous la table ouvre la même fenêtre"); await pa.click("#dlg-regles-jeu [data-close]"); await pa.waitForSelector("#dlg-regles-jeu:not([open])", { state: "attached" });
    await pa.goBack(); ok(await attendre(async () => /gardée 24 heures/.test(await pa.locator("#dlg-quitter[open]").innerText())), "le bouton retour du téléphone, en pleine partie, demande confirmation"); await pa.click("#quitter-non"); ok(await pa.locator("#bt-tapis").count() === 1, "« Non » : la partie est toujours là");
    // La bataille se joue : une carte cachée chacun, puis Dame contre 10.
    await retourner(pa);
    ok(await msg(pa) === "Ta Dame l'emporte : tu ramasses 6 cartes." && await tas(pa, 0) === 19 && await tas(pa, 1) === 13 && await enjeu(pa) === "" && await pa.locator("#bt-effet").evaluate(e => e.textContent) === "Tu gagnes la bataille !", "une carte cachée, puis Dame contre 10 : je ramasse les 6 cartes", [await msg(pa), await tas(pa, 0), await tas(pa, 1)]);
    // Double bataille : 10 contre 10, puis Valet contre Valet, puis As contre Roi.
    await retourner(pa); ok(await msg(pa) === `Bataille de 10 entre toi et ${robot} !` && await enjeu(pa) === "En jeu : 2 cartes", "10 contre 10 : bataille", await msg(pa));
    await retourner(pa); await pa.waitForTimeout(350); await photo(pa, "bt_4_double_bataille");
    ok(await msg(pa) === `Bataille de Valets entre toi et ${robot} !` && await enjeu(pa) === "En jeu : 6 cartes" && await pose(pa, 0) === "Vp" && await pose(pa, 1) === "Vc" && await pa.locator('[data-posees="0"]').innerText() === "×3" && await pa.locator('[data-posees="1"]').innerText() === "×3" && await tas(pa, 0) === 16 && await tas(pa, 1) === 10,
      "Valet contre Valet pendant la bataille : nouvelle bataille, 6 cartes en jeu (3 devant chacun)", [await msg(pa), await enjeu(pa)]);
    await retourner(pa);
    ok(await msg(pa) === "Ton As l'emporte : tu ramasses 10 cartes." && await tas(pa, 0) === 24 && await tas(pa, 1) === 8, "As contre Roi : je ramasse les 10 cartes", [await msg(pa), await tas(pa, 0), await tas(pa, 1)]);
    let m = await memoire(pa);
    ok(m.solo && m.solo.E.tours === 7 && m.solo.E.batailles === 3 && m.solo.E.plusLongue === 2 && m.solo.E.plis === 4 && m.solo.E.tas[0].length === 24 && new Set([].concat(...m.solo.E.tas)).size === 32, "la partie est gardée à chaque retournement, sans carte perdue", m.solo && [m.solo.E.tours, m.solo.E.batailles]);

    console.log("4. Les fins de partie");
    // Il ne reste qu'une carte au robot : mon Roi la prend.
    await reprendre(pa, { noms: ["Toi", "Hector"], E: (() => { const E = etat(["7c", ""]); E.tas = [E.tas[1], E.tas[0]]; E.tas[0] = [C("Rp")].concat(E.tas[0].filter(c => c !== C("Rp"))); return E; })() });
    ok(await tas(pa, 0) === 31 && await tas(pa, 1) === 1 && await msg(pa) === "Ta partie reprend. Retourne ta carte !", "partie gardée rouverte : 31 cartes contre 1", [await tas(pa, 0), await msg(pa)]);
    await retourner(pa); await pa.waitForTimeout(500); await photo(pa, "bt_5_victoire");
    ok(await titreFin(pa) === "🏆 Tu gagnes la partie !" && /Tu as ramassé les 32 cartes\./.test(await texteFin(pa)) && /201 retournements · 20 batailles · 2 batailles d'affilée/.test(await texteFin(pa)) && /32 cartes : 1 victoire sur 1/.test(await texteFin(pa)), "je ramasse sa dernière carte : victoire, avec le résumé de la partie", await texteFin(pa));
    ok(await choixFin(pa) === "Rejouer | Réglages et historique | Autres jeux" && await pa.locator("#bt-table").isHidden() && await pa.locator("#nav-bas").isVisible() && await sansDebord(pa), "« Rejouer », « Réglages et historique », « Autres jeux » ; la barre d'onglets revient", await choixFin(pa));
    m = await memoire(pa); ok(!m.solo && m.bilans[32].parties === 1 && m.bilans[32].victoires === 1 && m.historique.length === 1 && m.historique[0].gagnant === 0 && m.historique[0].tours === 201 && m.records.courte === 201, "la partie finie quitte la mémoire et entre dans le bilan, l'historique et les records", m.bilans);
    // Il ne me reste qu'une carte : le Roi du robot la prend.
    await pa.click("#bt-accueil"); await pa.waitForSelector("#bt-nouvelle");
    await reprendre(pa, { noms: ["Toi", "Hector"], E: (() => { const E = etat(["7c", "Rp"]); return E; })() });
    await retourner(pa);
    ok(await titreFin(pa) === "Hector gagne la partie" && /Hector a ramassé les 32 cartes\./.test(await texteFin(pa)) && /32 cartes : 1 victoire sur 2/.test(await texteFin(pa)), "ma dernière carte est prise : défaite", await texteFin(pa));
    // Ma dernière carte fait bataille : je n'ai plus de carte pour la jouer.
    await pa.click("#bt-accueil"); await pa.waitForSelector("#bt-nouvelle");
    await reprendre(pa, { noms: ["Toi", "Hector"], E: etat(["9p", "9c"]) });
    await retourner(pa);
    ok(await fini(pa) === 0 && await msg(pa) === "Bataille de 9 entre toi et Hector !" && await tas(pa, 0) === 0 && await bouton(pa) === "Bataille ! Retourner" && (await memoire(pa)).solo, "ma dernière carte fait bataille : la partie n'est pas encore finie", await msg(pa));
    await retourner(pa);
    ok(await titreFin(pa) === "Hector gagne la partie" && /202 retournements · 21 batailles/.test(await texteFin(pa)) && (await memoire(pa)).bilans[32].parties === 3, "sans carte pour la bataille, je la perds, et la partie avec", await texteFin(pa));
    // Une seule carte pour la bataille : elle est retournée directement, sans carte cachée.
    await pa.click("#bt-accueil"); await pa.waitForSelector("#bt-nouvelle");
    await reprendre(pa, { noms: ["Toi", "Hector"], E: etat(["9p Ap", "9c 7c 8c"]) });
    await retourner(pa); await retourner(pa);
    ok(await msg(pa) === "Ton As l'emporte : tu ramasses 5 cartes." && await tas(pa, 0) === 5 && await tas(pa, 1) === 27 && await fini(pa) === 0, "il ne me reste qu'une carte pour la bataille : je la retourne sans carte cachée (5 cartes ramassées, pas 6)", [await msg(pa), await tas(pa, 0)]);
    // « Rejouer » depuis l'écran de fin, puis abandon.
    await pa.click("#bt-abandon"); ok(/Abandonner la partie[\s\S]*compte comme une défaite/.test(await pa.locator("#dlg-quitter").innerText()), "« Abandonner » demande confirmation", await pa.locator("#dlg-quitter").innerText());
    await pa.click("#quitter-oui"); await pa.waitForSelector("#bt-titre-fin");
    ok(await titreFin(pa) === "Partie abandonnée" && /Tu avais 5 cartes sur 32\./.test(await texteFin(pa)) && /32 cartes : 1 victoire sur 4/.test(await texteFin(pa)), "abandon : il compte comme une défaite", await texteFin(pa));
    m = await memoire(pa); ok(!m.solo && m.historique[0].abandon && m.historique[0].gagnant === -1 && m.historique.length === 4, "l'abandon entre dans l'historique");
    await pa.click("#bt-rejouer"); await pa.waitForSelector("#bt-retourner"); await repos(pa);
    ok(await tas(pa, 0) === 16 && await tas(pa, 1) === 16 && await fini(pa) === 0 && (await memoire(pa)).solo.E.tours === 0, "« Rejouer » : une partie neuve, avec les mêmes réglages");

    console.log("5. La partie automatique");
    // Sans le mode « sans pauses » du test : les cartes se retournent toutes seules, à leur rythme.
    await pa.evaluate(() => { window.QuotidienBatailleAlea.vite = false; });
    await pa.click('#bt-rythme [data-v="auto"]');
    ok(await bouton(pa) === "⏸ Reprendre la main" && await pa.locator('#bt-rythme [data-v="auto"]').getAttribute("aria-pressed") === "true", "« Auto » : le bouton devient « Reprendre la main »", await bouton(pa));
    ok(await attendre(async () => (await memoire(pa)).solo.E.tours >= 2, 9000), "les cartes se retournent toutes seules");
    // Une fenêtre ouverte (les règles) fait attendre la partie.
    await pa.click("#bt-voir-regles"); await pa.waitForSelector("#dlg-regles-jeu[open]"); await pa.waitForTimeout(2600);
    const t1 = (await memoire(pa)).solo.E.tours; await pa.waitForTimeout(1600); const t2 = (await memoire(pa)).solo.E.tours;
    ok(t1 === t2, "règles ouvertes : la partie attend", [t1, t2]);
    await pa.click("#dlg-regles-jeu [data-close]"); await pa.waitForSelector("#dlg-regles-jeu:not([open])", { state: "attached" });
    ok(await attendre(async () => (await memoire(pa)).solo.E.tours > t2, 9000), "règles fermées : elle repart");
    await pa.click("#bt-retourner"); await pa.waitForSelector('#bt-table[data-anim="0"]');
    ok(await bouton(pa) !== "⏸ Reprendre la main" && await pa.locator('#bt-rythme [data-v="main"]').getAttribute("aria-pressed") === "true", "« Reprendre la main » : retour au rythme « À la main »", await bouton(pa));
    const t3 = (await memoire(pa)).solo.E.tours; await pa.waitForTimeout(1600); ok((await memoire(pa)).solo.E.tours === t3, "plus rien ne bouge tant que je ne retourne pas", t3);
    await pa.click('#bt-rythme [data-v="rapide"]'); await pa.waitForTimeout(3000); const t4 = (await memoire(pa)).solo; ok(!t4 || t4.E.tours >= t3 + 3, "« Rapide » : au moins 3 retournements en 3 secondes", t4 && [t3, t4.E.tours]);
    // Le reste de la partie se joue seul, sans pauses, jusqu'au bout.
    await pa.evaluate(() => { window.QuotidienBatailleAlea.vite = true; });
    await pa.waitForSelector("#bt-titre-fin", { timeout: 120000 });
    m = await memoire(pa); const h = m.historique[0];
    ok(/gagne/.test(await titreFin(pa)) && !m.solo && h.tours > 0 && !h.abandon && m.historique.length === 5 && await sansDebord(pa), "la partie automatique va au bout toute seule et affiche le résultat", [await titreFin(pa), h.tours]);

    console.log("6. L'historique, les records, la tuile");
    await pa.click("#bt-accueil"); await pa.waitForSelector("#bt-nouvelle");
    ok(await pa.locator("#bt-regles[open]").count() === 0 && /Historique · 5 parties/.test(await pa.locator("#bt-historique summary").innerText()), "accueil du jeu : les règles sont repliées, l'historique compte 5 parties", await pa.locator("#bt-historique summary").innerText());
    await pa.click("#bt-historique summary"); await pa.waitForTimeout(200); await photo(pa, "bt_6_historique", { fullPage: true });
    const hist = (await pa.locator("#bt-historique").innerText()).replace(/\s+/g, " ");
    ok(/32 cartes : \d victoires? sur 5 · 52 cartes : pas encore joué/.test(hist) && /Abandon · 32 cartes/.test(hist) && /Victoire · 32 cartes · 201 retournements · 20 batailles/.test(hist) && /Défaite · 32 cartes · 202 retournements · 21 batailles/.test(hist) && /1\. Hector · 2\. Toi/.test(hist) && await pa.locator(".sz-histo").count() === 5,
      "l'historique donne le résultat, le jeu de cartes, la durée et le classement de chaque partie", hist.slice(0, 300));
    ok(/Records : .*victoire la plus rapide : \d+ retournements · partie la plus longue : \d+ retournements/.test(await pa.locator("#bt-records").innerText()) && await sansDebord(pa), "les records sont rappelés", await pa.locator("#bt-records").innerText());
    await pa.click('#nav-bas [data-ecran="accueil"]'); await pa.waitForSelector("#btn-bataille");
    ok(/\d victoires? sur 5/.test(await pa.locator("#carte-bataille").innerText()) && await pa.locator('[data-partie="bataille"]').count() === 0, "la tuile de l'accueil rappelle le bilan ; plus de partie en cours", await pa.locator("#carte-bataille").innerText());
    // « Supprimer » une partie gardée depuis l'accueil.
    await pa.click("#btn-bataille"); await pa.click("#bt-nouvelle"); await pa.waitForSelector("#bt-retourner"); await retourner(pa); await quitter(pa); await pa.waitForSelector('[data-partie="bataille"]');
    await pa.click('[data-partie="bataille"] [data-supprimer]'); await pa.click("#quitter-oui"); ok(await pa.locator('[data-partie="bataille"]').count() === 0 && !(await memoire(pa)).solo && (await memoire(pa)).historique.length === 5, "« Supprimer » efface la partie gardée, sans la compter");
    // « Nouvelle partie » alors qu'une partie attend : confirmation.
    await pa.click("#btn-bataille"); await pa.click("#bt-nouvelle"); await pa.waitForSelector("#bt-retourner"); await retourner(pa); await quitter(pa); await pa.waitForSelector("#btn-bataille"); await pa.click("#btn-bataille"); await pa.waitForSelector("#bt-reprendre");
    await pa.click("#bt-nouvelle"); ok(/Commencer une nouvelle partie[\s\S]*sera abandonnée/.test(await pa.locator("#dlg-quitter").innerText()), "« Nouvelle partie » avec une partie en attente : confirmation demandée"); await pa.click("#quitter-oui"); await pa.waitForSelector("#bt-retourner");
    ok((await memoire(pa)).solo.E.tours === 0, "… puis une partie neuve"); await quitter(pa); await pa.waitForSelector("#btn-bataille");

    console.log("7. À 3 et à 4 joueurs, et sur un petit écran");
    const pb = await joueur("Bob", { ...devices["iPhone SE"], viewport: { width: 320, height: 568 } });
    await pb.click("#btn-bataille"); await pb.waitForSelector("#bt-nouvelle"); ok(await sansDebord(pb), "320 px : l'accueil du jeu tient dans l'écran", await hors(pb));
    // À 3 avec 32 cartes : 10 cartes chacun, 2 écartées. Moi : 7♠ 8♠. Les robots : R♥ (7♥ cachée) A♥, et R♦ (7♦ cachée) 8♦.
    await pb.click('#bt-nb [data-v="2"]'); await paquet(pb, arrange(["7p 8p", "Rc 7c Ac", "Rk 7k 8k"], 32));
    await pb.click("#bt-nouvelle"); await pb.waitForSelector("#bt-retourner"); await repos(pb); await pb.waitForTimeout(300);
    const [r1, r2] = await pb.locator("#bt-robots .bt-nom").allInnerTexts();
    ok(await pb.locator("#bt-robots .bt-place").count() === 2 && await pb.locator("#bt-robots.n3").count() === 1 && await tas(pb, 0) === 10 && await tas(pb, 1) === 10 && await tas(pb, 2) === 10 && /10 chacun, 2 cartes écartées/.test(await msg(pb)) && r1 !== r2 && await sansDebord(pb), "3 joueurs sur 320 px : 10 cartes chacun, 2 cartes écartées, rien ne dépasse", [await msg(pb), await hors(pb)]);
    const dansEcran = (page) => page.evaluate(() => ["bt-retourner", "bt-montas", "bt-rythme"].every(id => { const b = document.getElementById(id).getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight + 1 && b.height >= 44; }));
    ok(await dansEcran(pb), "3 joueurs sur 320 px : mon tas, le bouton et le rythme sont à l'écran, assez grands pour le pouce");
    await retourner(pb); await pb.waitForTimeout(350); await photo(pb, "bt_7_bataille_robots_320");
    ok(await msg(pb) === `Bataille de Rois entre ${r1} et ${r2} ! Tu attends la suite.` && await bouton(pb) === "Voir la bataille" && await enjeu(pb) === "En jeu : 3 cartes" && await pose(pb, 0) === "7p" && await pb.locator("#bt-pose-0.faible").count() === 1 && await pb.locator(".bt-pose.forte").count() === 2 && await pb.locator(".bt-place.lice").count() === 2 && await sansDebord(pb),
      "deux Rois chez les robots : bataille entre eux seulement, ma carte reste en jeu et je regarde", [await msg(pb), await bouton(pb), await hors(pb)]);
    await retourner(pb);
    ok(await msg(pb) === `${r1} l'emporte avec son As et ramasse 7 cartes.` && await tas(pb, 0) === 9 && await tas(pb, 1) === 14 && await tas(pb, 2) === 7 && await bouton(pb) === "Retourner ma carte", "le robot qui gagne la bataille ramasse les 7 cartes, la mienne comprise", [await msg(pb), await tas(pb, 1)]);
    // Un robot n'a plus de cartes : il est éliminé, la partie continue à deux.
    await quitter(pb); await pb.waitForSelector("#btn-bataille"); await pb.click("#btn-bataille"); await pb.waitForSelector("#bt-nouvelle");
    await reprendre(pb, { noms: ["Toi", "Judith", "Ogier"], E: (() => { const E = etat(["Rp Ap", "7c", "8c 9c"], 32, { ecart: L("7p 7k") }); E.tas[2] = E.tas[2].filter(c => !E.ecart.includes(c)); return E; })() });
    await retourner(pb); await pb.waitForTimeout(300); await photo(pb, "bt_8_elimine_320");
    ok(await msg(pb) === "Judith n'a plus de cartes : hors jeu." && await pb.locator("#bt-p-1.out").count() === 1 && /hors jeu/.test(await pb.locator("#bt-tas-1").innerText()) && await tas(pb, 0) === 4 && await fini(pb) === 0 && /Judith : hors jeu/.test(await pb.locator("#bt-parts").getAttribute("aria-label")) && await sansDebord(pb), "un robot sans carte est éliminé, et ça se voit ; la partie continue", [await msg(pb), await hors(pb)]);
    await retourner(pb); ok(await msg(pb) === "Ton As l'emporte : tu ramasses 2 cartes." && await pose(pb, 1) === "" && (await memoire(pb)).solo.E.elimines.join() === "1", "l'éliminé ne retourne plus rien : le pli se joue à deux", await msg(pb));
    // Je n'ai plus de cartes alors que deux robots jouent encore : ils finissent entre eux.
    await quitter(pb); await pb.waitForSelector("#btn-bataille"); await pb.click("#btn-bataille"); await pb.waitForSelector("#bt-nouvelle");
    await pb.click('#bt-nb [data-v="3"]'); await paquet(pb, arrange(["7p", "Rc", "8c", "9c"], 32));
    await pb.click("#bt-nouvelle"); await pb.click("#quitter-oui"); await pb.waitForSelector("#bt-retourner"); await repos(pb); await pb.waitForTimeout(300); await photo(pb, "bt_9_table_4_320");
    const robots4 = await pb.locator("#bt-robots .bt-nom").allInnerTexts();
    ok(await pb.locator("#bt-robots .bt-place").count() === 3 && await pb.locator("#bt-robots.n4").count() === 1 && await tas(pb, 0) === 8 && await tas(pb, 3) === 8 && /8 chacun\./.test(await msg(pb)) && new Set(robots4).size === 3 && await sansDebord(pb) && await dansEcran(pb), "4 joueurs sur 320 px : 8 cartes chacun, trois robots différents, rien ne dépasse, tout est sous le pouce", [await msg(pb), await hors(pb)]);
    await retourner(pb); ok(await msg(pb) === `${robots4[0]} l'emporte avec son Roi et ramasse 4 cartes.` && await tas(pb, 1) === 11 && await pb.locator(".bt-place").count() === 3, "à 4 : la plus forte des quatre cartes ramasse tout", await msg(pb));
    await reprendre(pb, { noms: ["Toi", "Judith", "Ogier", "Pallas"], E: etat(["7p", "Rc 8c 9c", "8p 9p 10p", "Dc"], 32) });
    await retourner(pb); await pb.waitForTimeout(500); await photo(pb, "bt_10_elimine_moi_320");
    const fin4 = (await texteFin(pb)).replace(/\s+/g, " "), m4 = await memoire(pb);
    ok(/^(Judith|Ogier|Pallas) gagne la partie$/.test(await titreFin(pb)) && /Tu n'as plus de cartes : tu finis 4e sur 4\. Les robots ont fini la partie entre eux\./.test(fin4) && /1\. (Judith|Ogier|Pallas) · 2\. (Judith|Ogier|Pallas) · 3\. (Judith|Ogier|Pallas) · 4\. Toi/.test(fin4) && /201 retournements/.test(fin4) && await sansDebord(pb),
      "je n'ai plus de cartes : les robots finissent entre eux, le classement me met 4e ; seuls mes retournements sont comptés", fin4);
    ok(!m4.solo && m4.historique[0].rangs.length === 4 && m4.historique[0].rangs[3] === 0 && m4.historique[0].gagnant > 0 && m4.historique[0].tours === 201 && m4.bilans[32].victoires === 0, "… et la partie est rangée comme une défaite", m4.historique[0]);
    // 52 cartes à 3 joueurs : 17 chacun, 1 carte écartée. La partie entière se joue en « Rapide ».
    await pb.click("#bt-accueil"); await pb.waitForSelector("#bt-nouvelle"); await pb.click('#bt-nb [data-v="2"]'); await pb.click('#bt-jeu [data-v="52"]'); await pb.click("#bt-nouvelle"); await pb.waitForSelector("#bt-retourner"); await repos(pb);
    ok(/17 chacun, 1 carte écartée\./.test(await msg(pb)) && /Bataille · 52 cartes/i.test(await pb.locator("#bt-titre").innerText()) && (await memoire(pb)).solo.E.ecart.length === 1, "52 cartes à 3 joueurs : 17 chacun, 1 carte écartée", await msg(pb));
    await pb.click('#bt-rythme [data-v="rapide"]'); await pb.waitForSelector("#bt-titre-fin", { timeout: 180000 });
    const m5 = await memoire(pb); ok(!m5.solo && m5.bilans[52].parties === 1 && m5.historique[0].jeu === 52 && m5.historique[0].rangs.length === 3 && await sansDebord(pb), "une partie entière de 52 cartes à 3 joueurs va au bout", [await titreFin(pb), m5.historique[0].tours]);

    console.log("8. Traces et interrupteur");
    const l = (await attendre(async () => { const x = (await db()).evenements.filter(e => e.type === "minijeu" && e.donnees && e.donnees.jeu === "bataille"); return x.filter(e => e.donnees.action === "solo_fin").length >= 7 ? x : null; })) || [], a = new Set(l.map(e => e.donnees.action));
    ok(["ouverture", "solo_debut", "solo_fin"].every(x => a.has(x)) && a.size === 3, "traces « minijeu » envoyées : ouverture, partie lancée, partie finie", [...a]);
    const f = l.find(e => e.donnees.action === "solo_fin" && e.donnees.gagne && e.donnees.tours === 201); ok(f && f.donnees.jeu === "bataille" && f.donnees.cartes === 32 && f.donnees.joueurs === 2 && f.donnees.rang === 1 && f.donnees.batailles === 20 && f.donnees.fin === "cartes", "la victoire est tracée avec le nombre de joueurs, le rang et la durée", f && f.donnees);
    const fa = l.find(e => e.donnees.action === "solo_fin" && e.donnees.fin === "abandon"), f4 = l.find(e => e.donnees.action === "solo_fin" && e.donnees.joueurs === 4);
    ok(fa && fa.donnees.gagne === false && f4 && f4.donnees.rang === 4 && f4.donnees.gagne === false, "l'abandon et la défaite à 4 joueurs aussi", [fa && fa.donnees, f4 && f4.donnees]);
    const d1 = l.find(e => e.donnees.action === "solo_debut"); ok(d1 && d1.donnees.jeu === "bataille" && [32, 52].includes(d1.donnees.cartes) && [2, 3, 4].includes(d1.donnees.joueurs), "une partie lancée est tracée avec son jeu de cartes et son nombre de joueurs", d1 && d1.donnees);
    ok(l.every(e => !/Toi|Hector|Judith|Ogier|Pallas|Lancelot|Rachel|Argine|César/.test(JSON.stringify(e.donnees))), "aucun nom dans les traces");
    await fetch(BASE + "/__test/interrupteurs?bataille=aucun");
    const pc = await telephone("Chloé"); await pc.goto(`${BASE}/?demo=1`); await pc.waitForSelector("#nav-bas:not(.hidden)"); await pc.waitForSelector("#btn-szpaki");
    ok(await pc.locator("#carte-bataille").isHidden() && await pc.locator("#btn-bataille").count() === 0, "interrupteur « bataille » sur « aucun » : la tuile disparaît");
    await fetch(BASE + "/__test/interrupteurs");
    const pd = await telephone("Denis"); await pd.goto(`${BASE}/?demo=1`); await pd.waitForSelector("#btn-bataille"); await pd.click("#btn-bataille"); await pd.waitForSelector("#bt-nouvelle"); await pd.click("#bt-nouvelle"); await pd.waitForSelector("#bt-retourner"); await retourner(pd);
    ok(await fini(pd) === 0 && await tas(pd, 0) + await tas(pd, 1) + (parseInt(await enjeu(pd).then(t => t.replace(/\D/g, "")), 10) || 0) === 32, "en démonstration aussi, la bataille se joue");

    ok(erreurs.length === 0, "aucune erreur dans la page", erreurs.slice(0, 5));
  } catch (e) { console.log("  ÉCHEC exception : " + (e && e.stack || e)); echecs++; }
  finally { await browser.close(); srv.kill(); }
  console.log(echecs ? `\n${echecs} ÉCHEC(S) sur ${total} vérifications.` : `\nTout est bon (${total} vérifications).`);
  process.exit(echecs ? 1 : 0);
})();
