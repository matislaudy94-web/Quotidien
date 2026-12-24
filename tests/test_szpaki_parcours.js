// Tests de bout en bout : Szpaki (le jeu du 11), contre 1 à 3 robots. Une vraie partie jouée au doigt sur un téléphone
// simulé : choix d'une prise, figures, pose, nouvelle distribution, décompte, manche suivante, reprise, fins de partie,
// points partagés à égalité (demi-points), abandon, historique, et la mise en page à 2, 3 et 4 joueurs (aussi sur un écran de 320 px).
// Lancer : node tests/test_szpaki_parcours.js
const { chromium, devices } = require("playwright");
const { spawn } = require("child_process");
const fs = require("fs"), path = require("path");
const PORT = 8814, BASE = `http://localhost:${PORT}`;
const G = require(path.join(__dirname, "..", "grilles.json"));
const CAPT = process.env.CAPTURES || path.join(__dirname, "..", "captures_tests");
let echecs = 0;
const ok = (c, m, d) => { console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
const db = async () => (await fetch(BASE + "/__test/db")).json();
const rpc = async (nom, params) => (await fetch(`${BASE}/rest/v1/rpc/${nom}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) })).json();
const attendre = async (f, ms = 15000) => { const fin = Date.now() + ms; for (;;) { const r = await f().catch(() => null); if (r || Date.now() > fin) return r; await new Promise(x => setTimeout(x, 60)); } };
const hors = (page) => page.evaluate(() => [...document.querySelectorAll("#ecran-szpaki *")].filter(e => e.offsetWidth && !e.closest("svg") && !e.classList.contains("sz-vol")).filter(e => { const r = e.getBoundingClientRect(); return r.right > innerWidth + 1 || r.left < -1; }).map(e => e.tagName + "." + e.className + " " + Math.round(e.getBoundingClientRect().left) + "→" + Math.round(e.getBoundingClientRect().right)).slice(0, 6));
const sansDebord = async (page) => await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth) && (await hors(page)).length === 0;

// Une carte s'écrit valeur + couleur : "6c" (6 de cœur), "Vp" (valet de pique), "10k" (10 de carreau), "At" (as de trèfle).
const VAL = { A: 1, V: 11, D: 12, R: 13 }, COUL = { p: 0, c: 1, k: 2, t: 3 };
const C = (s) => COUL[s.slice(-1)] * 13 + (VAL[s.slice(0, -1)] || Number(s.slice(0, -1))) - 1;
const L = (s) => s ? s.split(" ").map(C) : [];
const N = (c) => (["", "A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "V", "D", "R"][c % 13 + 1]) + "pckt"[Math.floor(c / 13)];
const noms = (l) => l.slice().sort((a, b) => a - b).map(N).join(" ");
const TOUTES = Array.from({ length: 52 }, (_, i) => i);
// Un paquet arrangé : le centre, puis la main de chaque joueur (en partant de celui qui commence), puis le reste.
const arrange = (centre, mains, suite) => { const debut = L(centre).concat(...mains.map(L), L(suite || "")); return debut.concat(TOUTES.filter(c => !debut.includes(c))); };

// Ce que l'écran montre.
const centre = (page) => page.$$eval("#sz-centre [data-c]", l => l.map(e => Number(e.dataset.c))).then(noms);
const main = (page) => page.$$eval("#sz-main [data-c]", l => l.map(e => Number(e.dataset.c))).then(noms);
const msg = (page) => page.locator("#sz-msg").innerText(), bouton = (page) => page.locator("#sz-jouer").innerText({ timeout: 400 }).catch(() => "");
const nombre = (page, sel) => page.locator(sel).innerText().then(t => parseInt(t.trim(), 10));
const tas = (page, j) => nombre(page, `[data-tas="${j}"]`), trefles = (page, j) => nombre(page, `[data-trefles="${j}"]`), score = (page, j) => nombre(page, `[data-score="${j}"]`);
const dos = (page, j) => page.locator(`[data-main="${j}"] i`).count();
const options = (page) => page.locator(".sz-option").evaluateAll(l => l.map(b => b.getAttribute("aria-label")));
const toucher = (page, c) => page.locator(`#sz-main [data-c="${C(c)}"]`).click(), auCentre = (page, c) => page.locator(`#sz-centre [data-c="${C(c)}"]`).click();
const aMoi = (page) => attendre(async () => await page.locator("#sz-main button.sz-carte:not([disabled])").count() > 0 || await page.locator("#sz-titre-fin").count() > 0);
const quitter = async (page) => { await page.click("#sz-quitter"); await page.click("#quitter-oui"); };
const titreFin = (page) => page.locator("#sz-titre-fin").innerText({ timeout: 400 }), texteFin = (page) => page.locator("#sz-fin").innerText();
const choixFin = (page) => page.locator("#sz-fin .actions-fin button").allInnerTexts().then(l => l.map(t => t.trim()).join(" | "));
const dec = (page, ligne, j) => page.locator(`[data-dec="${ligne}-${j}"]`).innerText().then(t => t.replace(/\s+/g, ""));
// La mémoire de l'appareil : la partie gardée, les bilans, l'historique.
const memoire = (page) => page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k => k.startsWith("quotidien_szpaki_"))) || "null"));
// Je joue seul jusqu'à la fin de la manche : ma première carte, sa première prise s'il y en a plusieurs.
const finirManche = async (page) => {
  for (let i = 0; i < 80; i++) {
    await aMoi(page); if (await page.locator("#sz-titre-fin").count()) return true;
    await page.locator("#sz-main button.sz-carte").first().click();
    if (await page.locator(".sz-option").count()) await page.locator(".sz-option").first().click();
    await page.click("#sz-jouer");
  }
  return false;
};

(async () => {
  const srv = spawn("node", [path.join(__dirname, "serveur_test.js")], { env: { ...process.env, PORT: String(PORT) }, stdio: "inherit" });
  await new Promise(r => setTimeout(r, 800));
  const browser = await chromium.launch(), erreurs = [];
  // Les cartes sont battues sur le téléphone : le test range le paquet de la prochaine manche (window.__paquets, vidé au
  // fur et à mesure ; vide, le paquet est battu au sort), fixe le hasard des robots (window.__hasard) et les fait jouer sans pauses.
  const telephone = async (nom, options = devices["iPhone 13"]) => {
    const ctx = await browser.newContext(options); await ctx.addInitScript(() => { try { localStorage.setItem("quotidien_regles_vues", "true"); } catch (e) {}
      window.__paquets = []; window.__hasard = null; window.QuotidienSzpakiPaquet = () => window.__paquets.shift() || null;
      window.QuotidienSzpakiAlea = Object.assign(() => window.__hasard == null ? Math.random() : window.__hasard, { vite: true }); });
    const page = await ctx.newPage(); page.on("pageerror", e => erreurs.push(nom + " " + e)); page.on("console", m => { if (m.type() === "error") erreurs.push(nom + " " + m.text()); }); return page;
  };
  const joueur = async (nom, options) => {
    const page = await telephone(nom, options), [{ id }] = await rpc("a_creer_participants", { code: "code-test", p_session: session.id, n: 1 });
    await page.goto(`${BASE}/?p=${id}`); await page.waitForSelector("#nav-bas:not(.hidden)"); await page.waitForSelector("#btn-szpaki"); return page;
  };
  const paquet = (page, p, hasard) => page.evaluate(([x, h]) => { window.__paquets.push(x); window.__hasard = h; }, [p, hasard === undefined ? 0 : hasard]);
  // Pose une partie gardée sur l'appareil, puis la rouvre depuis l'accueil du jeu.
  const reprendre = async (page, solo) => {
    await page.evaluate((s) => { const k = Object.keys(localStorage).find(x => x.startsWith("quotidien_szpaki_")), e = JSON.parse(localStorage.getItem(k)); e.solo = Object.assign({ maj: Date.now() }, s); localStorage.setItem(k, JSON.stringify(e)); }, solo);
    await page.reload(); await page.waitForSelector("#btn-szpaki"); await page.click("#btn-szpaki"); await page.click("#sz-reprendre"); await page.waitForSelector("#sz-centre");
  };
  // Une fin de manche à 2 joueurs : il me reste une carte, au robot aussi, la pioche est vide.
  const finA2 = (scores, mesPrises, niveau) => { const moi = L("6t"), robot = L("Rc"), c = L("5p"), miennes = L(mesPrises), reste = TOUTES.filter(x => ![].concat(moi, robot, c, miennes).includes(x));
    return { niveau: niveau || "facile", noms: ["Toi", "Merle"], E: { nb: 2, scores, manche: 3, premier0: 0, tour: 0, pioche: [], centre: c, mains: [moi, robot], prises: [miennes, reste], dernier: 1, donne: 6, phase: "jeu", decompte: null, gagnant: null, coups: 46 } }; };
  fs.mkdirSync(CAPT, { recursive: true });
  const photo = (page, nom, plus) => page.screenshot(Object.assign({ path: path.join(CAPT, nom + ".png") }, plus));
  let session = null;
  try {
    const cal = {}; G.forEach((gr, i) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + i); cal[new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(d)] = gr.id; });
    session = await rpc("a_creer_session", { code: "code-test", p_nom: "Szpaki", p_calendrier: cal });
    const pa = await joueur("Alice");

    console.log("1. L'accueil du jeu");
    ok(/Szpaki[\s\S]*Seul ou jusqu'à 4/.test(await pa.locator("#carte-szpaki").innerText()), "l'accueil a sa tuile « Szpaki »", await pa.locator("#carte-szpaki").innerText());
    await pa.click("#btn-szpaki"); await pa.waitForSelector("#sz-nouvelle"); await pa.waitForTimeout(300); await photo(pa, "sz_1_accueil", { fullPage: true });
    const acc = await pa.locator("#ecran-szpaki").innerText();
    ok(/Fais 11, ramasse les cartes/.test(acc) && /Nouvelle partie/.test(acc) && /Règles du jeu/.test(acc) && /exactement 11/.test(acc) && /21 points/.test(acc) && /5 points par manche, jamais plus/.test(acc) && /se partagent les points/.test(acc) && await pa.locator(".sz-apercu .sz-carte").count() === 5 && await pa.locator("#ecran-szpaki .btn-regles-jeu").count() === 1, "nom du jeu, cartes en illustration, principe, « Nouvelle partie », règles ouvertes la première fois");
    ok((await pa.locator("#sz-nb button").allInnerTexts()).join("|") === "2 joueurs|3 joueurs|4 joueurs" && (await pa.locator("#sz-niveau button").allInnerTexts()).join("|") === "Facile|Moyen|Difficile", "on choisit 2, 3 ou 4 joueurs (jamais plus) et le niveau des robots");
    ok(await pa.locator("#sz-reprendre").count() === 0 && await pa.locator("#sz-historique").count() === 0 && await sansDebord(pa), "pas de partie à reprendre ni d'historique au début ; rien ne dépasse", await hors(pa));
    ok((await pa.locator("#sz-cible button").allTextContents()).join("|") === "11 points|15 points|21 points|25 points" && (await pa.locator("#sz-cible button").evaluateAll(l => new Set(l.map(b => Math.round(b.getBoundingClientRect().top))).size)) === 1 && await pa.locator('#sz-cible [data-v="21"]').getAttribute("aria-pressed") === "true" && await pa.locator('#sz-cible [aria-pressed="true"]').count() === 1 && /21 points : le jeu de base/.test(await pa.locator("#sz-desc-cible").innerText())
      && (await pa.locator("#sz-cible button").evaluateAll(l => l.every(b => b.offsetHeight >= 44))), "on choisit en combien de points se joue la partie : 11, 15, 21 (proposé d'abord, le jeu de base) ou 25, quatre boutons sur une ligne");
    await pa.click('#sz-cible [data-v="15"]');
    ok(await pa.locator("#sz-but").innerText() === "15" && /15 points : une partie courte/.test(await pa.locator("#sz-desc-cible").innerText()) && await pa.locator('#sz-cible [data-v="15"]').getAttribute("aria-pressed") === "true" && await pa.locator('#sz-cible [aria-pressed="true"]').count() === 1 && (await memoire(pa)).reglages.cible === 15,
      "15 points choisis : la phrase du haut le dit (« Le premier à 15 points gagne »), le choix est gardé sur l'appareil");
    await pa.click('#sz-cible [data-v="25"]'); ok(/25 points : une partie longue/.test(await pa.locator("#sz-desc-cible").innerText()) && await sansDebord(pa), "25 points : une partie longue ; rien ne dépasse", await hors(pa));
    await pa.click('#sz-cible [data-v="21"]'); ok(await pa.locator("#sz-but").innerText() === "21" && (await memoire(pa)).reglages.cible === 21, "retour à 21 points");
    await pa.click('#sz-niveau [data-v="facile"]'); ok(/un peu au hasard[\s\S]*Niveau facile : pas encore joué/.test(await pa.locator("#sz-desc").innerText()) && await pa.locator('#sz-niveau [data-v="facile"]').getAttribute("aria-pressed") === "true", "le niveau choisi est expliqué, avec son bilan");

    console.log("2. Une manche à 2 joueurs, au doigt");
    // Centre : 5♠ 3♣ 3♦ 6♥. Moi : 3♥ 6♣ V♠ D♦. Le robot : A♠ D♠ R♠ R♥. Deuxième distribution : moi 10♦ 7♥ 8♥ 9♥, le robot 2♠ 4♠ 7♠ 8♠.
    await paquet(pa, arrange("5p 3t 3k 6c", ["3c 6t Vp Dk", "Ap Dp Rp Rc"], "10k 7c 8c 9c 2p 4p 7p 8p"));
    await pa.click("#sz-nouvelle"); await pa.waitForSelector("#sz-main .sz-carte"); await aMoi(pa); await pa.waitForTimeout(500); await photo(pa, "sz_2_table");
    ok(await centre(pa) === noms(L("5p 3t 3k 6c")) && await main(pa) === noms(L("3c 6t Vp Dk")) && await dos(pa, 1) === 4, "4 cartes au centre, 4 dans ma main, 4 cartes cachées chez le robot", [await centre(pa), await main(pa)]);
    ok(/Pioche : 40/.test(await pa.locator("#sz-pioche").innerText()) && /Pas encore de prise/.test(await pa.locator("#sz-dernier").innerText()) && await score(pa, 0) === 0 && await score(pa, 1) === 0 && await tas(pa, 0) === 0 && await trefles(pa, 1) === 0, "pioche restante, scores, cartes ramassées et trèfles de chacun sont affichés");
    ok(/Manche 1 · robot facile/i.test(await pa.locator("#sz-titre").innerText()) && await pa.locator("#sz-j-0.actif").count() === 1 && /choisis une carte|Tu commences/.test(await msg(pa)) && await sansDebord(pa), "c'est mon tour, et ça se voit ; rien ne dépasse", [await msg(pa), await hors(pa)]);
    ok(await pa.locator("#ecran-szpaki").evaluate(el => [0, 11, 12, 25].every(c => !el.querySelector(`[data-c="${c}"]`)) && !/As de pique|Roi de/.test(el.innerHTML)), "les cartes du robot ne sont nulle part dans la page");
    // Le 6 de trèfle : une seule prise possible (le 5), choisie d'office.
    await toucher(pa, "6t"); ok(await bouton(pa) === "Prendre 1 carte" && /6 \+ 5 = 11/.test(await msg(pa)) && await pa.locator("#sz-centre .prenable").count() === 1 && await pa.locator("#sz-centre .hors").count() === 3 && await pa.locator(".sz-option").count() === 0, "6 de trèfle : le 5 s'allume, les autres s'éteignent, « Prendre 1 carte »", [await bouton(pa), await msg(pa)]);
    // Le Valet : toutes les cartes de l'As au 10. La Dame : rien à prendre.
    await toucher(pa, "Vp"); ok(await bouton(pa) === "Ramasser 4 cartes" && /Valet ramasse les 4 cartes/.test(await msg(pa)) && await pa.locator("#sz-centre .prenable").count() === 4, "Valet : il ramasserait les 4 cartes du centre", [await bouton(pa), await msg(pa)]);
    await toucher(pa, "Dk"); ok(await bouton(pa) === "Poser la Dame de carreau" && /Pas de Dame au centre/.test(await msg(pa)) && await pa.locator("#sz-centre .prenable").count() === 0, "Dame sans Dame au centre : elle ne peut qu'être posée", [await bouton(pa), await msg(pa)]);
    // Le 3 de cœur : deux façons de faire 11 (5 + 3 de trèfle, 5 + 3 de carreau). Je dois en choisir une.
    await toucher(pa, "3c"); await photo(pa, "sz_3_choix");
    ok((await options(pa)).slice().sort().join(" | ") === "Prendre 5 de pique et 3 de carreau | Prendre 5 de pique et 3 de trèfle", "3 de cœur : les deux façons de faire 11 sont proposées", await options(pa));
    ok(await pa.locator("#sz-jouer").isDisabled() && /2 façons de faire 11/.test(await msg(pa)) && await pa.locator("#sz-centre button.prenable").count() === 3 && await pa.locator("#sz-centre .hors").count() === 1, "tant que rien n'est choisi, impossible de jouer ; le 6, qui ne sert à rien, n'est pas touchable", [await bouton(pa), await msg(pa)]);
    await auCentre(pa, "5p"); ok(await pa.locator("#sz-jouer").isDisabled() && /3 \+ 5 = 8 : il manque 3/.test(await msg(pa)), "5 touché : « 3 + 5 = 8 : il manque 3 »", await msg(pa));
    await auCentre(pa, "3k"); ok(await bouton(pa) === "Prendre 2 cartes" && /3 \+ 5 \+ 3 = 11/.test(await msg(pa)) && await pa.locator(".sz-option.on").count() === 1, "puis le 3 de carreau : 11, « Prendre 2 cartes »", [await bouton(pa), await msg(pa)]);
    await auCentre(pa, "3t"); ok(await pa.locator("#sz-centre .choisie").count() === 1 && await pa.locator("#sz-jouer").isDisabled(), "toucher l'autre 3 ne permet pas de dépasser 11 : le choix repart de cette carte");
    await pa.locator(".sz-option").nth(1).click(); const choisi = await pa.$$eval("#sz-centre .choisie", l => l.map(e => Number(e.dataset.c)));
    ok(choisi.length === 2 && await bouton(pa) === "Prendre 2 cartes", "une étiquette choisit la combinaison d'un coup", noms(choisi));
    await pa.click("#sz-jouer"); await aMoi(pa);
    const reste1 = TOUTES.filter(c => L("5p 3t 3k 6c").includes(c) && !choisi.includes(c));
    ok(await tas(pa, 0) === 3 && await main(pa) === noms(L("6t Vp Dk")) && /Dernière prise : toi/.test(await pa.locator("#sz-dernier").innerText()), "prise faite : 3 cartes dans mon tas (la mienne et les deux du centre), « Dernière prise : toi »", [await tas(pa, 0), await main(pa)]);
    const robot = (await memoire(pa)).solo.noms[1];
    // Le robot (hasard fixé) a joué sa première carte : l'As de pique, qui ne fait 11 avec rien, est posé.
    ok(await centre(pa) === noms(reste1.concat(L("Ap"))) && await dos(pa, 1) === 3 && await tas(pa, 1) === 0, "le robot a posé une carte : elle est au centre, il lui en reste 3", await centre(pa));
    // Ma Dame ne prend toujours rien ; mon Valet ramasse les cartes de l'As au 10.
    await toucher(pa, "Vp"); await pa.click("#sz-jouer"); await pa.waitForSelector("#sz-effet:not(.hidden)", { timeout: 3000 }).catch(() => {});
    await aMoi(pa); ok(await tas(pa, 0) === 7 && await trefles(pa, 0) + await trefles(pa, 1) === 1, "Valet joué : 4 cartes de plus dans mon tas (lui et les 3 cartes de l'As au 10) ; les trèfles ramassés sont comptés", await tas(pa, 0));
    // Le robot a posé la Dame de pique : ma Dame la prend, et seulement elle.
    ok(await centre(pa) === noms(L("Dp")), "le robot a posé sa Dame", await centre(pa));
    await toucher(pa, "Dk"); ok(await bouton(pa) === "Prendre 1 carte" && /Ta Dame prend la Dame/.test(await msg(pa)), "Dame sur Dame : « Prendre 1 carte »", await msg(pa));
    await toucher(pa, "Dk"); await aMoi(pa);
    ok(await tas(pa, 0) === 9 && await centre(pa) === noms(L("Rp")) && await main(pa) === noms(L("6t")), "toucher une deuxième fois la carte choisie la joue ; le robot a posé un Roi", [await tas(pa, 0), await centre(pa)]);
    // Ma dernière carte : rien à prendre. Puis le robot : son Roi prend le Roi. Nouvelle distribution.
    await toucher(pa, "6t"); ok(await bouton(pa) === "Poser le 6 de trèfle" && /Rien ne fait 11/.test(await msg(pa)), "6 de trèfle sans 5 au centre : il est posé", await msg(pa));
    await pa.click("#sz-jouer"); await attendre(async () => await main(pa) === noms(L("10k 7c 8c 9c")));
    await aMoi(pa); ok(await main(pa) === noms(L("10k 7c 8c 9c")) && await centre(pa) === noms(L("6t")) && /Pioche : 32/.test(await pa.locator("#sz-pioche").innerText()) && await dos(pa, 1) === 4, "tout le monde a joué ses 4 cartes : 4 nouvelles chacun, rien de plus au centre, pioche à 32", [await main(pa), await centre(pa)]);
    ok(await tas(pa, 1) === 2 && (await pa.locator("#sz-dernier").innerText()).trim() === "Dernière prise : " + robot && await pa.locator("#sz-j-0.actif").count() === 1, "le Roi du robot a pris le Roi (2 cartes) ; c'est encore moi qui ouvre la distribution", [await tas(pa, 1), await pa.locator("#sz-dernier").innerText()]);
    await photo(pa, "sz_4_deuxieme_donne");

    console.log("3. Quitter, reprendre");
    const avant = [await centre(pa), await main(pa), await tas(pa, 0), await tas(pa, 1)].join("/");
    await pa.click("#sz-quitter"); ok(/gardée 24 heures/.test(await pa.locator("#dlg-quitter").innerText()), "« Quitter » : la partie est gardée 24 heures", await pa.locator("#dlg-quitter").innerText());
    await pa.click("#quitter-non"); ok(await pa.locator("#sz-centre").count() === 1, "« Non » : on reste à la table");
    await quitter(pa); await pa.waitForSelector("#parties-en-cours");
    ok(/Szpaki[\s\S]*contre 1 robot · manche 1/.test(await pa.locator('[data-partie="szpaki"]').innerText()) && /Partie en cours/.test(await pa.locator("#carte-szpaki").innerText()), "« Oui » : accueil, « Parties en cours », et la tuile le dit", await pa.locator('[data-partie="szpaki"]').innerText());
    await pa.click('[data-partie="szpaki"] [data-reprendre]'); await pa.waitForSelector("#sz-centre"); await aMoi(pa);
    ok([await centre(pa), await main(pa), await tas(pa, 0), await tas(pa, 1)].join("/") === avant, "« Reprendre » : la table est telle que je l'ai laissée", avant);
    await pa.reload(); await pa.waitForSelector("#btn-szpaki"); await pa.click("#btn-szpaki"); await pa.waitForSelector("#ecran-szpaki:not(.hidden)"); ok(new RegExp("Ta partie t'attend[\\s\\S]*Manche 1 · en 21 points · toi 0 · " + robot + " 0").test(await pa.locator("#ecran-szpaki").innerText()) && await pa.locator("#sz-regles[open]").count() === 0, "page rechargée : l'accueil du jeu propose de reprendre");
    await pa.click("#sz-reprendre"); await pa.waitForSelector("#sz-centre"); await aMoi(pa); ok([await centre(pa), await main(pa), await tas(pa, 0), await tas(pa, 1)].join("/") === avant, "même après un rechargement, la partie est intacte");
    // Pendant la partie : un seul bouton pour sortir (« Quitter », petit et rouge), la flèche « ← » s'efface, le « ? » ouvre les règles du jeu.
    ok(await pa.locator("#btn-quitter").isHidden() && await pa.locator("#btn-regles").isVisible() && await pa.locator("#sz-quitter").evaluate(b => b.offsetHeight) === 30, "en partie : pas de flèche « ← » en plus du « Quitter » rouge (30 px, comme dans les autres jeux), et le « ? » est en haut");
    await pa.click("#btn-regles"); await pa.waitForSelector("#dlg-regles-jeu[open]"); const regles = (await pa.locator("#rj-corps").innerText()).replace(/\s+/g, " ");
    ok(await pa.locator("#rj-titre").innerText() === "Szpaki" && /exactement 11/.test(regles) && /5 points par manche, jamais plus/.test(regles) && /se partagent les points/.test(regles) && /un demi-point chacun/.test(regles), "le « ? » ouvre les règles détaillées de Szpaki (faire 11, 5 points par manche, partage à égalité)");
    await pa.click("#dlg-regles-jeu [data-close]"); await pa.waitForSelector("#dlg-regles-jeu:not([open])", { state: "attached" });
    await pa.click("#sz-voir-regles"); await pa.waitForSelector("#dlg-regles-jeu[open]"); ok(await pa.locator("#rj-titre").innerText() === "Szpaki", "le bouton « Règles » sous la table ouvre la même fenêtre"); await pa.click("#dlg-regles-jeu [data-close]"); await pa.waitForSelector("#dlg-regles-jeu:not([open])", { state: "attached" });
    await pa.goBack(); ok(await attendre(async () => /gardée 24 heures/.test(await pa.locator("#dlg-quitter[open]").innerText())), "le bouton retour du téléphone, en pleine partie, demande confirmation"); await pa.click("#quitter-non"); ok(await pa.locator("#sz-centre").count() === 1, "« Non » : la partie est toujours là");

    console.log("4. La fin de la manche et le décompte");
    await pa.evaluate(() => { window.__hasard = null; });
    ok(await finirManche(pa), "la manche se joue jusqu'au bout (6 distributions à 2 joueurs)");
    await pa.waitForTimeout(300); await photo(pa, "sz_5_decompte", { fullPage: true });
    let m = await memoire(pa), D = m.solo.E.decompte, P = m.solo.E.prises;
    const pts = [0, 1].map(j => { const a = 1 - j, nt = (l) => l.filter(c => c >= 39).length; return (P[j].length > P[a].length ? 2 : P[j].length === P[a].length ? 1 : 0) + (nt(P[j]) > nt(P[a]) ? 1 : 0) + (P[j].includes(1) ? 1 : 0) + (P[j].includes(35) ? 1 : 0); });
    ok(P[0].length + P[1].length === 52 && m.solo.E.centre.length === 0 && m.solo.E.phase === "decompte", "à la fin, les 52 cartes sont dans les tas : le dernier à avoir pris a ramassé le reste", [P[0].length, P[1].length]);
    ok(D.points.join() === pts.join() && m.solo.E.scores.join() === pts.join() && Math.max(...pts) <= 5 && pts[0] + pts[1] === 5, "les points de la manche sont justes (recomptés par le test) : 5 en tout", [D.points, pts]);
    ok(/Fin de la manche 1/.test(await titreFin(pa)) && (await dec(pa, "Cartes", 0)).startsWith(String(P[0].length)) && (await dec(pa, "Cartes", 1)).startsWith(String(P[1].length)) && await dec(pa, "sz-manche", 0) === "+" + pts[0] && await dec(pa, "sz-total", 1) === String(pts[1]), "le décompte montre cartes, trèfles, 2 de pique, 10 de carreau, la manche et le score", await texteFin(pa));
    ok(/dernière prise et ramassé le reste|Le centre était vide/.test(await texteFin(pa)) && (await texteFin(pa)).includes(robot + " commencera") && await choixFin(pa) === "Manche suivante" && await sansDebord(pa), "il dit qui a ramassé le reste et qui commencera ; rien ne dépasse", await hors(pa));
    await pa.reload(); await pa.waitForSelector("#btn-szpaki"); await pa.click("#btn-szpaki"); await pa.click("#sz-reprendre");
    ok(await attendre(async () => /Fin de la manche 1/.test(await titreFin(pa))) && await dec(pa, "sz-total", 0) === String(pts[0]), "page rechargée au décompte : il revient tel quel");
    // Manche 2 : le premier joueur change. Le robot ouvre.
    await paquet(pa, arrange("Rp Rc Rk Rt", ["Dp Dc Dk Dt", "Ap 2p 3p 4p"]), null);
    await pa.click("#sz-suivante"); await pa.waitForSelector("#sz-main .sz-carte"); await aMoi(pa);
    ok(/Manche 2/i.test(await pa.locator("#sz-titre").innerText()) && await dos(pa, 1) === 3 && (await centre(pa)).split(" ").length === 5, "manche 2 : le robot a commencé (il a déjà joué quand vient mon tour)", [await centre(pa), await dos(pa, 1)]);
    ok(await score(pa, 0) === pts[0] && await score(pa, 1) === pts[1] && await tas(pa, 0) === 0 && /Pioche : 40/.test(await pa.locator("#sz-pioche").innerText()) && await main(pa) === noms(L("Ap 2p 3p 4p")), "les scores sont gardés, les tas repartent de zéro, le paquet est neuf", [await score(pa, 0), await main(pa)]);
    m = await memoire(pa); ok(m.solo.E.manche === 2 && m.solo.E.premier0 === 0 && m.solo.E.donne === 1, "le moteur est bien à la manche 2, première distribution");

    console.log("5. Les fins de partie");
    // Je suis à 17, il me reste une carte : je prends le 5, le robot pose son Roi, et le dernier à avoir pris (moi) ramasse le reste.
    await reprendre(pa, finA2([17, 9], "2p 10k At 2t 3t 4t 5t 7t 8t 9t 10t Vt Dt Rt Ac 2c 3c 4c 5c 6c 7c 8c 9c 10c Vc Dc Ak 2k 3k 4k"));
    await aMoi(pa); ok(await score(pa, 0) === 17 && await main(pa) === "6t" && /Pioche : 0/.test(await pa.locator("#sz-pioche").innerText()) && await pa.locator('[data-point="0-2p"]').count() === 1 && await pa.locator('[data-point="0-10k"]').count() === 1 && await pa.locator('[data-point^="1-"]').count() === 0, "partie rouverte à la dernière carte ; le 2 de pique et le 10 de carreau sont marqués sur ma fiche"); await photo(pa, "sz_6_derniere_carte");
    await toucher(pa, "6t"); await pa.click("#sz-jouer");
    ok(await attendre(async () => /Tu gagnes la partie/.test(await titreFin(pa))), "à 21 points ou plus, la partie s'arrête : « Tu gagnes la partie ! »", await titreFin(pa).catch(() => ""));
    await pa.waitForTimeout(400); await photo(pa, "sz_7_victoire", { fullPage: true });
    ok(await dec(pa, "Cartes", 0) === "33+2" && await dec(pa, "Trèfles", 0) === "13+1" && await dec(pa, "2 de pique", 0) === "+1" && await dec(pa, "10 de carreau", 0) === "+1" && await dec(pa, "sz-manche", 0) === "+5" && await dec(pa, "sz-total", 0) === "22" && await dec(pa, "sz-manche", 1) === "+0" && await dec(pa, "sz-total", 1) === "9", "décompte final : 33 cartes (+2), 13 trèfles (+1), 2 de pique (+1), 10 de carreau (+1) = 5, soit 22 à 9", await texteFin(pa));
    ok(/1\. Toi 22 · 2\. Merle 9/.test(await texteFin(pa)) && /Tu as fait la dernière prise et ramassé le reste du centre \(1 carte\)/.test(await texteFin(pa)), "classement final et dernière prise", await texteFin(pa));
    ok(await choixFin(pa) === "Passer au niveau moyen | Rejouer | Réglages et historique | Autres jeux" && await pa.locator("#sz-fin .btn.primary").innerText() === "Passer au niveau moyen" && await sansDebord(pa), "fin gagnée : le niveau au-dessus en avant, puis rejouer, l'accueil du jeu, les autres jeux", await choixFin(pa));
    m = await memoire(pa); ok(!m.solo && m.bilans.facile.parties === 1 && m.bilans.facile.victoires === 1 && m.historique.length === 1 && m.historique[0].gagnant === 0 && m.historique[0].scores.join() === "22,9", "la partie est rangée : bilan du niveau, historique, plus rien à reprendre", m.historique[0]);
    await pa.getByRole("button", { name: "Passer au niveau moyen" }).click(); await pa.waitForSelector("#sz-main .sz-carte");
    ok(/Manche 1 · robot moyen/i.test(await pa.locator("#sz-titre").innerText()) && await score(pa, 0) === 0, "« Passer au niveau moyen » enchaîne sur une partie neuve");
    // Défaite : le robot est à 19 et a presque tout ramassé.
    await reprendre(pa, finA2([3, 19], "", "difficile")); await aMoi(pa); await toucher(pa, "6t"); await pa.click("#sz-jouer");
    ok(await attendre(async () => /Merle gagne la partie/.test(await titreFin(pa))) && /1\. Merle 24 · 2\. Toi 3/.test(await texteFin(pa)) && await dec(pa, "sz-manche", 1) === "+5" && await dec(pa, "10 de carreau", 0) === "–", "le robot passe 21 : « Merle gagne la partie », 24 à 3", await texteFin(pa).catch(() => ""));
    ok(await choixFin(pa) === "Rejouer | Réglages et historique | Autres jeux" && await pa.locator("#sz-fin .btn.primary").innerText() === "Rejouer", "fin perdue au plus haut niveau : rejouer, l'accueil du jeu, les autres jeux", await choixFin(pa)); await photo(pa, "sz_8_defaite", { fullPage: true });
    // Deux joueurs à 21 ou plus au même décompte : le plus haut score gagne (règle provisoire).
    await reprendre(pa, finA2([20, 20], "2p 10k Ap", "moyen")); await aMoi(pa); await toucher(pa, "6t"); await pa.click("#sz-jouer");
    ok(await attendre(async () => /Merle gagne la partie/.test(await titreFin(pa))) && /1\. Merle 23 · 2\. Toi 22/.test(await texteFin(pa)), "tous deux passent 21 au même décompte : le plus haut score gagne (règle provisoire)", await texteFin(pa).catch(() => ""));
    await reprendre(pa, finA2([20, 18], "2p 10k Ap", "moyen")); await aMoi(pa); await toucher(pa, "6t"); await pa.click("#sz-jouer");
    ok(await attendre(async () => /Tu gagnes la partie/.test(await titreFin(pa))) && /1\. Toi 22 · 2\. Merle 21/.test(await texteFin(pa)), "22 contre 21 : je gagne, même si le robot a 21", await texteFin(pa).catch(() => ""));
    // … et à égalité au sommet, une manche de plus (règle provisoire).
    // Égalité sur le nombre de cartes (26 partout) : les 2 points se partagent, 1 chacun.
    await reprendre(pa, finA2([5, 5], "2p 10k Ac 2c 3c 4c 5c 6c 7c 8c 9c 10c Vc Dc Ak 2k 3k 4k 5k 6k 7k 8k 9k", "moyen")); await aMoi(pa); await toucher(pa, "6t"); await pa.click("#sz-jouer");
    ok(await attendre(async () => /Fin de la manche 3/.test(await titreFin(pa))) && await dec(pa, "Cartes", 0) === "26+1" && await dec(pa, "Cartes", 1) === "26+1" && await dec(pa, "sz-manche", 0) === "+3" && await dec(pa, "sz-manche", 1) === "+2" && await dec(pa, "sz-total", 0) === "8" && /Égalité aux cartes : les 2 points sont partagés à deux/.test(await texteFin(pa)), "26 cartes partout : 1 point chacun au lieu de 2, et le décompte le dit (5 points en tout)", await texteFin(pa).catch(() => ""));
    await photo(pa, "sz_9_partage_cartes", { fullPage: true });
    // Égalité sur les trèfles à 3 joueurs (5, 5 et 3) : le point se partage, un demi chacun. Les scores comptent alors des demis.
    const mesT = L("At 2t 3t 4t"), aPie = L("Vt Dt Rt 2p 10k"), hors3 = [].concat(L("6t 5p Rc Rk"), mesT, aPie);
    await reprendre(pa, { niveau: "facile", noms: ["Toi", "Merle", "Pie"], E: { nb: 3, scores: [20, 3, 3], manche: 2, premier0: 2, tour: 0, pioche: [], centre: L("5p"), mains: [L("6t"), L("Rc"), L("Rk")], prises: [mesT, TOUTES.filter(c => !hors3.includes(c)), aPie], dernier: 1, donne: 4, phase: "jeu", decompte: null, gagnant: null, coups: 45 } });
    await aMoi(pa); await toucher(pa, "6t"); await pa.click("#sz-jouer");
    ok(await attendre(async () => /Fin de la manche 2/.test(await titreFin(pa))) && await dec(pa, "Trèfles", 0) === "5+½" && await dec(pa, "Trèfles", 1) === "5+½" && await dec(pa, "Trèfles", 2) === "3" && await dec(pa, "sz-manche", 0) === "+½" && await dec(pa, "sz-manche", 1) === "+2½" && await dec(pa, "sz-manche", 2) === "+2", "5 trèfles chacun : un demi-point chacun (le troisième, avec 3 trèfles, rien)", await texteFin(pa).catch(() => ""));
    ok(await dec(pa, "sz-total", 0) === "20½" && await dec(pa, "sz-total", 1) === "5½" && await dec(pa, "sz-total", 2) === "5" && /Égalité aux trèfles : le point est partagé à deux/.test(await texteFin(pa)) && await choixFin(pa) === "Manche suivante" && await sansDebord(pa), "20 et demi : pas encore 21, la partie continue ; le décompte dit que le point est partagé", await texteFin(pa)); await photo(pa, "sz_9_partage_trefles", { fullPage: true });
    m = await memoire(pa); ok(m.solo.E.scores.join() === "20.5,5.5,5" && m.solo.E.decompte.points.reduce((x, y) => x + y, 0) === 5, "le moteur tient les demi-points exactement : 5 points distribués en tout");
    await pa.click("#sz-suivante"); await pa.waitForSelector("#sz-main .sz-carte"); await aMoi(pa); ok((await pa.locator('[data-score="0"]').innerText()).replace(/\s+/g, "") === "20½/21" && await sansDebord(pa), "à la table, ma fiche affiche « 20½ / 21 »", await pa.locator('[data-score="0"]').innerText()); await photo(pa, "sz_9_demi_point");
    await reprendre(pa, finA2([20, 19], "2p 10k Ap", "moyen")); await aMoi(pa); await toucher(pa, "6t"); await pa.click("#sz-jouer");
    ok(await attendre(async () => /Fin de la manche 3/.test(await titreFin(pa))) && /Égalité à 21 ou plus : on joue une manche de plus/.test(await texteFin(pa)) && await dec(pa, "sz-total", 0) === "22" && await dec(pa, "sz-total", 1) === "22" && await choixFin(pa) === "Manche suivante", "22 partout : pas de vainqueur, « on joue une manche de plus » (règle provisoire)", await texteFin(pa).catch(() => "")); await photo(pa, "sz_9_egalite", { fullPage: true });
    await pa.click("#sz-suivante"); await pa.waitForSelector("#sz-main .sz-carte"); ok(/Manche 4/i.test(await pa.locator("#sz-titre").innerText()), "la manche de plus se lance");

    console.log("6. Abandon, historique, suppression");
    await aMoi(pa); await pa.click("#sz-abandon"); ok(/compte comme une défaite/.test(await pa.locator("#dlg-quitter").innerText()), "« Abandonner » demande confirmation"); await pa.click("#quitter-oui");
    ok(await attendre(async () => /Partie abandonnée/.test(await titreFin(pa))) && await choixFin(pa) === "Rejouer | Essayer le niveau difficile | Réglages et historique | Autres jeux", "abandon : « Partie abandonnée », et de quoi rejouer", await choixFin(pa));
    await pa.click("#sz-accueil"); await pa.waitForSelector("#sz-nouvelle"); await pa.locator("#sz-historique summary").click(); await pa.waitForTimeout(200); await photo(pa, "sz_10_historique", { fullPage: true });
    const histo = await pa.locator("#sz-historique").innerText();
    ok(/Historique · 5 parties/.test(histo) && /Abandon/.test(histo) && /Victoire[\s\S]*Toi 22 · Merle 9/.test(histo) && /Défaite[\s\S]*Toi 3 · Merle 24/.test(histo) && /Facile : 1 victoire sur 1/.test(histo) && /Moyen : 1 victoire sur 3/.test(histo) && await pa.locator(".sz-histo").count() === 5 && await sansDebord(pa), "l'historique liste les 5 parties finies, avec les bilans par niveau", histo);
    await pa.click('#sz-nb [data-v="3"]'); await pa.click('#sz-niveau [data-v="difficile"]'); await pa.click("#sz-nouvelle"); await pa.waitForSelector("#sz-main .sz-carte"); await quitter(pa); await pa.waitForSelector("#parties-en-cours");
    ok(/contre 3 robots/.test(await pa.locator('[data-partie="szpaki"]').innerText()), "une partie à 4 gardée : « contre 3 robots »");
    await pa.click('[data-partie="szpaki"] [data-supprimer]'); await pa.click("#quitter-oui"); ok(await pa.locator('[data-partie="szpaki"]').count() === 0 && !(await memoire(pa)).solo, "« Supprimer » efface la partie gardée");
    ok(/2 victoires sur 5/.test(await pa.locator("#carte-szpaki").innerText()), "la tuile de l'accueil rappelle le bilan", await pa.locator("#carte-szpaki").innerText());

    console.log("7. À 3 et à 4 joueurs, et sur un petit écran");
    const pb = await joueur("Bob", { ...devices["iPhone SE"], viewport: { width: 320, height: 568 } });
    await pb.click("#btn-szpaki"); await pb.waitForSelector("#sz-nouvelle"); ok(await sansDebord(pb), "320 px : l'accueil du jeu tient dans l'écran", await hors(pb)); await photo(pb, "sz_11_accueil_320", { fullPage: true });
    for (const [adv, nom] of [[2, "3 joueurs"], [3, "4 joueurs"]]) {
      await pb.click(`#sz-nb [data-v="${adv}"]`); await pb.click('#sz-niveau [data-v="difficile"]');
      if (await pb.locator("#sz-reprendre").count()) { await pb.click("#sz-nouvelle"); await pb.click("#quitter-oui"); } else await pb.click("#sz-nouvelle");
      await pb.waitForSelector("#sz-main .sz-carte"); await aMoi(pb); await pb.waitForTimeout(300);
      ok(await pb.locator(".sz-joueur").count() === adv + 1 && await pb.locator("#sz-joueurs.n" + (adv + 1)).count() === 1 && await sansDebord(pb), `${nom} sur 320 px : ${adv + 1} fiches, rien ne dépasse`, await hors(pb)); await photo(pb, `sz_12_table_${adv + 1}_320`);
      const visible = await pb.evaluate(() => { const b = document.querySelector("#sz-main").getBoundingClientRect(); return b.bottom <= innerHeight + 1 && b.top >= 0; });
      ok(visible, `${nom} sur 320 px : ma main est à l'écran sans faire défiler`);
      await pb.locator("#sz-main button.sz-carte").first().click(); if (await pb.locator(".sz-option").count()) await pb.locator(".sz-option").first().click();
      const b = await pb.locator("#sz-jouer").boundingBox(); ok(b && b.y + b.height <= 568 + 1 && b.height >= 44, `${nom} sur 320 px : le bouton pour jouer est à l'écran, assez grand pour le pouce`, b); await pb.click("#sz-jouer");
      ok(await finirManche(pb), `${nom} : la manche va au bout`); await pb.waitForTimeout(300);
      const mm = await memoire(pb), tot = mm.solo.E.prises.reduce((n, p) => n + p.length, 0);
      ok(tot === 52 && mm.solo.E.nb === adv + 1 && mm.solo.E.decompte.points.every(x => x >= 0 && x <= 5) && await pb.locator(".sz-feuille thead th").count() === adv + 1 && await sansDebord(pb), `${nom} : décompte à ${adv + 1} colonnes, 52 cartes ramassées, rien ne dépasse`, [tot, await hors(pb)]); await photo(pb, `sz_13_decompte_${adv + 1}_320`, { fullPage: true });
      const idx = (mm.solo.E.premier0 + mm.solo.E.manche) % mm.solo.E.nb;
      ok((await texteFin(pb)).includes(idx ? mm.solo.noms[idx] + " commencera" : "Tu commenceras") && idx === 1, `${nom} : le premier joueur de la manche suivante est annoncé`, await texteFin(pb));
      await quitter(pb); await pb.waitForSelector("#btn-szpaki"); await pb.click("#btn-szpaki"); await pb.waitForSelector("#sz-nouvelle");
    }
    // Aucune prise de toute la manche : en vrai, c'est presque impossible ; le test fabrique donc un état où personne n'a
    // pris (dernier : null) et où les deux dernières cartes ne prennent rien. Les cartes du centre ne vont à personne (règle provisoire).
    const m0 = L("Rp"), m1 = L("Dp"), c0 = L("5c 7k"), autres = TOUTES.filter(c => ![].concat(m0, m1, c0).includes(c));
    await reprendre(pb, { niveau: "facile", noms: ["Toi", "Merle"], E: { nb: 2, scores: [4, 2], manche: 2, premier0: 1, tour: 0, pioche: [], centre: c0, mains: [m0, m1], prises: [autres.slice(0, 24), autres.slice(24)], dernier: null, donne: 6, phase: "jeu", decompte: null, gagnant: null, coups: 46 } });
    await aMoi(pb); await pb.locator("#sz-main button.sz-carte").first().click(); ok(/Poser le Roi de pique/.test(await bouton(pb)), "Roi sans Roi au centre : posé", await bouton(pb)); await pb.click("#sz-jouer");
    ok(await attendre(async () => /Fin de la manche 2/.test(await titreFin(pb))) && /Personne n'a fait de prise : les cartes du centre ne vont à personne/.test(await texteFin(pb)) && (await memoire(pb)).solo.E.prises.reduce((n, x) => n + x.length, 0) === 48, "aucune prise de toute la manche : personne ne ramasse le centre (règle provisoire)", await texteFin(pb).catch(() => ""));

    console.log("8. Le nombre de points de la partie");
    const but = (page) => page.locator("#sz-j-0 .sz-score small").innerText(), avecBut = (solo, cible) => { solo.E.cible = cible; return solo; };
    const grosTas = "2p 10k At 2t 3t 4t 5t 7t 8t 9t 10t Vt Dt Rt Ac 2c 3c 4c 5c 6c 7c 8c 9c 10c Vc Dc Ak 2k 3k 4k";
    // En 15 points : je suis à 11, je marque les 5 points de la manche, 16 suffit.
    await reprendre(pa, avecBut(finA2([11, 4], grosTas), 15)); await aMoi(pa);
    ok(await but(pa) === "/15" && await score(pa, 0) === 11, "partie en 15 points : le but est écrit à côté de chaque score (« 11/15 »)", await but(pa));
    await toucher(pa, "6t"); await pa.click("#sz-jouer");
    ok(await attendre(async () => /Tu gagnes la partie/.test(await titreFin(pa))) && await dec(pa, "sz-total", 0) === "16" && /but : 15/.test(await texteFin(pa)), "à 16 points, une partie en 15 points est gagnée ; le décompte rappelle « but : 15 »", await texteFin(pa));
    m = await memoire(pa); ok(m.historique[0].cible === 15 && m.historique[0].scores.join() === "16,4" && !m.solo, "elle est rangée dans l'historique avec son but", m.historique[0]);
    // En 25 points : les mêmes cartes à partir de 17 font 22, la partie continue.
    await pa.click("#sz-accueil"); await pa.waitForSelector("#sz-nouvelle"); await pa.locator("#sz-historique summary").click();
    ok(/Victoire[^\n]*en 15 points[\s\S]*Toi 16 · Merle 4/.test(await pa.locator("#sz-historique").innerText()) && /en 21 points/.test(await pa.locator("#sz-historique").innerText()) && await sansDebord(pa), "l'historique dit en combien de points chaque partie s'est jouée (21 pour les parties d'avant)", await pa.locator("#sz-historique").innerText());
    await reprendre(pa, avecBut(finA2([17, 9], grosTas), 25)); await aMoi(pa);
    ok(await but(pa) === "/25", "partie en 25 points : « 17/25 »", await but(pa));
    await toucher(pa, "6t"); await pa.click("#sz-jouer");
    ok(await attendre(async () => /Fin de la manche 3/.test(await titreFin(pa))) && await dec(pa, "sz-total", 0) === "22" && /but : 25/.test(await texteFin(pa)) && await pa.locator("#sz-suivante").count() === 1, "à 22 points, une partie en 25 points continue : « Fin de la manche 3 », manche suivante", await texteFin(pa));
    m = await memoire(pa); ok(m.solo && m.solo.E.cible === 25 && m.solo.E.phase === "decompte", "la partie est gardée avec son but", m.solo && m.solo.E.cible);
    await pa.click("#sz-suivante"); await pa.waitForSelector("#sz-main .sz-carte"); ok(await but(pa) === "/25" && await score(pa, 0) === 22, "manche suivante : toujours en 25 points, 22 au compteur");
    await quitter(pa); await pa.waitForSelector("#btn-szpaki"); await pa.click("#btn-szpaki"); await pa.waitForSelector("#sz-reprendre");
    ok(/Manche 4 · en 25 points/.test(await pa.locator("#ecran-szpaki").innerText()), "accueil du jeu : « Manche 4 · en 25 points » sur la partie qui attend", (await pa.locator("#ecran-szpaki .panel").first().innerText()).slice(0, 120));
    // Depuis l'accueil du jeu : 11 points choisis, partie neuve.
    await pa.click('#sz-cible [data-v="11"]'); await pa.click('#sz-nb [data-v="1"]'); await pa.click("#sz-nouvelle"); await pa.click("#quitter-oui"); await pa.waitForSelector("#sz-main .sz-carte");
    m = await memoire(pa); ok(await but(pa) === "/11" && m.solo.E.cible === 11 && m.reglages.cible === 11 && await score(pa, 0) === 0, "« 11 points » choisi sur l'accueil du jeu : la partie neuve se joue en 11 points (« 0/11 »)", await but(pa));
    await photo(pa, "sz_14_partie_en_11");
    await quitter(pa); await pa.goto(pa.url()); await pa.waitForSelector("#btn-szpaki"); await pa.click("#btn-szpaki"); await pa.waitForSelector("#sz-nouvelle");
    ok(await pa.locator('#sz-cible [data-v="11"]').getAttribute("aria-pressed") === "true" && await pa.locator("#sz-but").innerText() === "11", "le choix est retrouvé à la visite suivante"); await photo(pa, "sz_15_choix_points", { fullPage: true });

    console.log("9. Les traces");
    const l = (await attendre(async () => { const x = (await db()).evenements.filter(e => e.type === "minijeu" && e.donnees && e.donnees.jeu === "szpaki"); return x.some(e => e.donnees.action === "solo_fin") && x.some(e => e.donnees.action === "solo_debut" && e.donnees.cible === 11) ? x : null; })) || [], a = new Set(l.map(e => e.donnees.action));
    ok(["ouverture", "solo_debut", "solo_fin"].every(x => a.has(x)), "traces « minijeu » envoyées", [...a]);
    const f = l.find(e => e.donnees.action === "solo_fin" && e.donnees.gagne); ok(f && f.donnees.niveau === "facile" && f.donnees.score === 22 && f.donnees.joueurs === 2, "la fin de partie gagnée est tracée avec son niveau et son score", f && f.donnees);
    const d11 = l.find(e => e.donnees.action === "solo_debut" && e.donnees.cible === 11), f15 = l.find(e => e.donnees.action === "solo_fin" && e.donnees.cible === 15);
    ok(d11 && f15 && f15.donnees.gagne && f15.donnees.score === 16 && l.filter(e => /^solo_/.test(e.donnees.action)).every(e => [11, 15, 21, 25].includes(e.donnees.cible)), "le début et la fin d'une partie disent en combien de points elle se joue", [d11 && d11.donnees, f15 && f15.donnees]);
    ok(erreurs.length === 0, "aucune erreur dans la console", erreurs.slice(0, 5));
  } catch (e) { console.log("  ÉCHEC (exception) " + (e.stack || e)); echecs++; }
  finally { await browser.close(); srv.kill(); }
  console.log(echecs ? `\n${echecs} échec(s)` : "\nTous les tests Szpaki (parcours) passent");
  process.exit(echecs ? 1 : 0);
})();
