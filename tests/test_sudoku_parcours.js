// Tests de bout en bout du Sudoku (Playwright, Chromium en émulation iPhone 13, petit écran de 320 px, tablette et ordinateur).
// node tests/test_sudoku_parcours.js
const { chromium, devices } = require("playwright");
const { spawn } = require("child_process");
const path = require("path");
const PORT = 8873, BASE = `http://localhost:${PORT}`;
const G = require(path.join(__dirname, "..", "grilles.json"));
const CAPT = process.env.CAPTURES || path.join(__dirname, "..", "captures_tests");
let echecs = 0;
const ok = (cond, msg) => { console.log((cond ? "  OK   " : "  ÉCHEC ") + msg); if (!cond) echecs++; };
const db = async () => (await fetch(BASE + "/__test/db")).json();
const rpc = async (nom, params) => (await fetch(`${BASE}/rest/v1/rpc/${nom}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) })).json();
const jourParis = (d) => new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(d || new Date());
const texte = async (page, sel = "#ecran-sudoku") => (await page.locator(sel).innerText()).replace(/\s+/g, " ");
const lire = (page) => page.$$eval("#sk-grille .sk-case", t => t.map(b => ({ c: (b.firstChild && b.firstChild.nodeType === 3 ? b.firstChild.nodeValue : "") || "0", cl: b.className, lib: b.getAttribute("aria-label"), notes: [...b.querySelectorAll("em:not(.non)")].map(x => x.textContent).join("") })));
// Résout la grille lue à l'écran, sans le code du jeu.
const parente = (a, b) => a !== b && (Math.floor(a / 9) === Math.floor(b / 9) || a % 9 === b % 9 || (Math.floor(a / 27) === Math.floor(b / 27) && Math.floor(a % 9 / 3) === Math.floor(b % 9 / 3)));
function resoudre(t) { const g = t.map(Number); return (function f() { let ici = -1, l = null; for (let i = 0; i < 81; i++) if (!g[i]) { const c = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter(d => !g.some((x, k) => x === d && parente(i, k))); if (!l || c.length < l.length) { ici = i; l = c; } }
  if (ici < 0) return true; for (const d of l) { g[ici] = d; if (f()) return true; } g[ici] = 0; return false; })() ? g : null; }
const case_ = (page, i) => page.click(`[data-case="${i}"]`), chiffre = (page, d) => page.click(`[data-chiffre="${d}"]`);
const ecrire = async (page, i, d) => { await case_(page, i); await chiffre(page, d); };
const finir = async (page, sol) => { const c = await lire(page); for (let i = 0; i < 81; i++) if (+c[i].c !== sol[i]) await ecrire(page, i, sol[i]); await page.waitForSelector("#sk-fin"); };
const message = (page) => texte(page, "#sk-message");

(async () => {
  const srv = spawn("node", [path.join(__dirname, "serveur_test.js")], { env: { ...process.env, PORT: String(PORT) }, stdio: "inherit" });
  await new Promise(r => setTimeout(r, 800));
  const browser = await chromium.launch(), erreurs = [];
  const nouveau = async (device = devices["iPhone 13"], graine) => {
    const ctx = await browser.newContext({ ...device, permissions: ["clipboard-read", "clipboard-write"] });
    await ctx.addInitScript((g) => { try { localStorage.setItem("quotidien_regles_vues", "true"); localStorage.setItem("quotidien_regles_vues_demo", "true"); } catch (e) {} if (g != null) window.QuotidienSudokuGraine = g; }, graine);
    const page = await ctx.newPage();
    page.on("pageerror", e => erreurs.push(String(e)));
    page.on("console", m => { if (m.type() === "error" && !/401/.test(m.text())) erreurs.push(m.text()); });
    return { ctx, page };
  };
  require("fs").mkdirSync(CAPT, { recursive: true });
  try {
    const cal = {}; G.forEach((g, i) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + i); cal[jourParis(d)] = g.id; });
    const s = await rpc("a_creer_session", { code: "code-test", p_nom: "Sudoku", p_calendrier: cal });
    const [{ id: A }, { id: B }] = await rpc("a_creer_participants", { code: "code-test", p_session: s.id, n: 2 });
    const numero = Math.round((Date.parse(jourParis()) - Date.parse("2026-12-28")) / 864e5) + 1, niveauJour = new Date(jourParis() + "T12:00:00Z").getUTCDay() === 0 ? "difficile" : "moyen";

    console.log("1. La tuile et l'accueil du jeu");
    const { page, ctx } = await nouveau();
    await page.goto(`${BASE}/?p=${A}`); await page.waitForSelector("#btn-sudoku");
    ok(/Sudoku Une grille par jour/.test(await texte(page, "#carte-sudoku")) && await page.locator('[data-rangee="autres"] #carte-sudoku').count() === 1, "tuile « Sudoku · Une grille par jour » dans « Autres jeux »");
    await page.click("#btn-sudoku"); await page.waitForSelector("#sk-jour");
    const acc = await texte(page);
    ok(new RegExp(`Sudoku du jour n° ${numero} · ${niveauJour}`).test(acc) && /Facile/.test(acc) && /Moyen/.test(acc) && /Difficile/.test(acc) && /pas de série en cours/i.test(acc) && /Aucun sudoku du jour fini/.test(acc), "sudoku du jour, trois niveaux de grilles libres, aucun score inventé");
    ok(await page.locator("#ecran-sudoku .btn.primary").count() === 1 && await page.locator('#nav-bas [data-ecran="accueil"].on').count() === 1, "un seul bouton vert, onglet Accueil allumé");

    console.log("2. La grille à l'écran");
    await page.click("#sk-jour"); await page.waitForSelector("#sk-grille"); await page.waitForTimeout(400);
    const depart = await lire(page), sol = resoudre(depart.map(x => x.c)), vides = depart.map((x, i) => x.c === "0" ? i : -1).filter(i => i >= 0);
    ok(!!sol && depart.length === 81 && depart.filter(x => x.cl.includes("depart")).length === 81 - vides.length, `81 cases, ${81 - vides.length} chiffres de départ, grille résolue par le test sans le code du jeu`);
    ok(/^Ligne 1, colonne 1 : /.test(depart[0].lib) && /^Ligne 9, colonne 9 : /.test(depart[80].lib) && depart.every(x => /(vide|chiffre de départ)$/.test(x.lib)), "chaque case se lit à voix haute : ligne, colonne, contenu");
    ok(/Touche une case, puis un chiffre/.test(await message(page)) && await page.locator("#nav-bas").isHidden() && await page.locator("#btn-regles").isVisible(), "la consigne est écrite, la barre d'onglets s'efface, le « ? » reste");
    await chiffre(page, 1); ok(/Touche d'abord une case/.test(await message(page)), "un chiffre sans case choisie : le jeu dit quoi faire");
    const a = vides[0]; await case_(page, a); let c = await lire(page);
    ok(c.every((x, i) => i === a ? x.cl.includes("choisie") : x.cl.includes("voisine") === parente(a, i)), "case touchée : sa ligne, sa colonne et son carré s'éclairent, rien d'autre");
    const dep = depart.findIndex(x => x.c !== "0"); await case_(page, dep); c = await lire(page);
    ok(c.every((x, i) => x.cl.includes("pareille") === (i !== dep && x.c === depart[dep].c)), "chiffre touché : tous les mêmes s'éclairent");
    await chiffre(page, 5); ok(/depuis le départ/.test(await message(page)) && (await lire(page))[dep].c === depart[dep].c, "un chiffre de départ ne change pas, et le jeu le dit");

    console.log("3. Écrire, se tromper, noter, annuler");
    await ecrire(page, a, sol[a]); c = await lire(page);
    ok(+c[a].c === sol[a] && !c[a].cl.includes("depart") && new RegExp(`${vides.length - 1} cases à remplir`).test(await message(page)), "le chiffre s'écrit, le nombre de cases à remplir baisse");
    const b = vides[1], dbl = +depart.find((x, i) => x.c !== "0" && parente(b, i)).c; await ecrire(page, b, dbl); c = await lire(page);
    ok(c[b].cl.includes("double") && await page.locator(`[data-case="${b}"] i`).innerText() === "!" && /en double/.test(c[b].lib) && new RegExp(`déjà un ${dbl}`).test(await message(page)), "chiffre déjà présent : rouge, avec un « ! » et une phrase (jamais la couleur seule)");
    await page.screenshot({ path: path.join(CAPT, "sk_2_erreur.png") });
    await page.click("#sk-annuler"); c = await lire(page); ok(c[b].c === "0" && +c[a].c === sol[a], "Annuler retire seulement le dernier coup");
    await page.click("#sk-notes"); await case_(page, b); for (const d of [2, 5, 9]) await chiffre(page, d); await chiffre(page, 5);
    ok((await lire(page))[b].notes === "29" && /vide, notes 2, 9$/.test((await lire(page))[b].lib) && await page.locator('#sk-notes[aria-pressed="true"]').innerText() === "Notes : oui", "mode notes : petits chiffres, un second toucher les enlève, le bouton dit « Notes : oui »");
    await page.click("#sk-annuler"); ok((await lire(page))[b].notes === "259", "Annuler marche aussi pour les notes"); await page.click("#sk-notes");
    await chiffre(page, 0); ok((await lire(page))[b].notes === "", "Effacer vide les notes de la case");

    console.log("4. Le chrono, quitter et reprendre");
    const secondes = async () => { const [m, x] = (await page.locator("#sk-chrono").innerText()).split(":").map(Number); return m * 60 + x; };
    const t0 = await secondes(); await page.waitForTimeout(2100); const t1 = await secondes(); ok(t1 - t0 >= 1 && t1 - t0 <= 4, `le chrono avance (${t0} s puis ${t1} s)`);
    await page.click("#btn-regles"); await page.waitForSelector("#dlg-regles-jeu[open]"); const t2 = await secondes(); await page.waitForTimeout(2100);
    ok(await secondes() - t2 <= 1 && /Sudoku/.test(await texte(page, "#rj-titre")), "« ? » ouvre les règles du sudoku, et le chrono s'arrête pendant la lecture");
    await page.click("#dlg-regles-jeu [data-close]"); await page.click('#ecran-sudoku [data-ecran="accueil"]'); await page.waitForSelector("#dlg-quitter[open]");
    ok(/le chrono s'arrête/.test(await texte(page, "#dlg-quitter")) && /jusqu'à minuit/.test(await texte(page, "#dlg-quitter")), "Quitter demande confirmation et dit que la grille est gardée jusqu'à minuit");
    const t3 = await secondes(); await page.locator("#dlg-quitter button", { hasText: /Oui/ }).click(); await page.waitForSelector("#ecran-accueil:not(.hidden)");
    ok(/Partie en cours/.test(await texte(page, "#carte-sudoku")), "la tuile dit « Partie en cours »");
    await page.waitForTimeout(1500); await page.reload(); await page.waitForSelector("#btn-sudoku"); await page.click("#btn-sudoku"); await page.waitForSelector("#sk-jour");
    ok(/Reprendre le sudoku du jour/.test(await texte(page, "#sk-jour")), "page rechargée : « Reprendre le sudoku du jour »");
    await page.click("#sk-jour"); await page.waitForSelector("#sk-grille"); const t4 = await secondes();
    ok(+(await lire(page))[a].c === sol[a] && Math.abs(t4 - t3) <= 1, `la grille revient telle quelle, le temps d'absence ne compte pas (${t3} s puis ${t4} s)`);

    console.log("5. Finir le sudoku du jour");
    await finir(page, sol); const fin = await texte(page, "#sk-fin");
    ok(/Grille réussie/.test(fin) && new RegExp(`Niveau ${niveauJour}, sans aide`).test(fin) && /Premier record/.test(fin) && /demain, dès minuit/.test(fin), "écran de fin : temps, niveau, sans aide, premier record, prochain demain");
    await page.waitForTimeout(3000); await page.screenshot({ path: path.join(CAPT, "sk_3_fin.png"), fullPage: true });
    await page.evaluate(() => { navigator.share = undefined; }); await page.click("#sk-partager"); await page.waitForSelector("#sk-partage-ok:not(.hidden)");
    const colle = await page.evaluate(() => navigator.clipboard.readText()); ok(new RegExp(`^QUOTIDIEN · Sudoku du jour n° ${numero} \\(${niveauJour}\\) : .+ · sans aide$`).test(colle) && !/http|\d{5}/.test(colle), "partage : le temps, jamais la grille ni un lien → " + colle);
    await page.click('#ecran-sudoku .rang [data-ecran="accueil"]'); await page.waitForSelector("#ecran-accueil:not(.hidden)"); ok(/Fait en/.test(await texte(page, "#carte-sudoku")), "la tuile dit en combien de temps il a été fait");
    await page.click("#btn-sudoku"); await page.waitForSelector("#sk-carte-jour"); const apres = await texte(page);
    ok(/Le sudoku du jour est fait/.test(apres) && await page.locator("#sk-jour").count() === 0 && /1 jour de suite/i.test(apres), "le sudoku du jour ne se rejoue pas ; série : 1 jour");
    await page.click('#nav-bas [data-ecran="progression"]'); await page.click('#volets-profil [data-ecran="stats"]'); await page.waitForSelector("#ecran-stats:not(.hidden)");
    ok(/SUDOKU 1 Sudokus du jour série : 1 · record : 1/i.test(await texte(page, "#ecran-stats")), "statistiques : le sudoku a sa partie, avec le bon compte");

    console.log("6. Le même pour tout le monde");
    const { page: p2, ctx: c2 } = await nouveau({ viewport: { width: 320, height: 568 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await p2.goto(`${BASE}/?p=${B}`); await p2.waitForSelector("#btn-sudoku"); await p2.click("#btn-sudoku"); await p2.click("#sk-jour"); await p2.waitForSelector("#sk-grille");
    ok((await lire(p2)).map(x => x.c).join("") === depart.map(x => x.c).join(""), "un autre joueur, sur un autre téléphone, a exactement la même grille du jour");
    await p2.click('#ecran-sudoku [data-ecran="accueil"]'); ok(/rien n'est perdu/.test(await texte(p2, "#dlg-quitter")), "quitter sans avoir rien écrit : rien à garder, et c'est dit"); await p2.locator("#dlg-quitter button", { hasText: /Oui/ }).click();
    await p2.waitForSelector("#ecran-accueil:not(.hidden)"); ok(/Une grille par jour/.test(await texte(p2, "#carte-sudoku")), "aucune partie gardée dans ce cas");
    await c2.close();

    console.log("7. Grille libre : indice, vérification, record, partie en cours");
    await page.evaluate(() => { window.QuotidienSudokuGraine = 21; }); await page.click('#nav-bas [data-ecran="accueil"]'); await page.click("#btn-sudoku"); await page.click('[data-sk-niveau="facile"]'); await page.waitForSelector("#sk-grille");
    const g7 = await lire(page), s7 = resoudre(g7.map(x => x.c)), v7 = g7.map((x, i) => x.c === "0" ? i : -1).filter(i => i >= 0);
    await page.click("#sk-verifier"); ok(/rien à vérifier/.test(await message(page)), "Vérifier sur une grille intacte : rien à vérifier, rien de compté");
    // Un chiffre faux qui n'est en double nulle part : seul « Vérifier » peut le trouver.
    const cache = v7.flatMap(i => [1, 2, 3, 4, 5, 6, 7, 8, 9].filter(d => d !== s7[i] && !g7.some((x, k) => +x.c === d && parente(i, k))).map(d => [i, d]))[0];
    await ecrire(page, cache[0], cache[1]); ok(!/double|faute/.test((await lire(page))[cache[0]].cl) && /cases à remplir/.test(await message(page)), "erreur qui ne se voit pas : le jeu ne la signale pas de lui-même");
    await page.click("#sk-verifier"); ok(/pas de record de temps/.test(await message(page)) && !(await lire(page))[cache[0]].cl.includes("faute"), "première aide : le jeu prévient qu'il n'y aura pas de record et attend un second toucher");
    await page.click("#sk-verifier"); ok(/^1 erreur, marquée d'une croix/.test(await message(page)) && await page.locator(`[data-case="${cache[0]}"] i`).innerText() === "✗", "Vérifier marque l'erreur d'une croix");
    await page.screenshot({ path: path.join(CAPT, "sk_4_verifier.png") });
    await ecrire(page, cache[0], s7[cache[0]]); ok(!(await lire(page))[cache[0]].cl.includes("faute"), "corrigée, la croix disparaît");
    const v = v7.find(i => i !== cache[0]); await case_(page, v); await page.click("#sk-indice"); ok(+(await lire(page))[v].c === s7[v] && /va ici/.test(await message(page)), "Indice remplit la case choisie avec le bon chiffre");
    await page.click('#ecran-sudoku [data-ecran="accueil"]'); ok(/24 heures/.test(await texte(page, "#dlg-quitter")), "quitter une grille libre : gardée 24 heures"); await page.locator("#dlg-quitter button", { hasText: /Oui/ }).click(); await page.waitForSelector("#ecran-accueil:not(.hidden)");
    ok(new RegExp(`Sudoku facile · ${v7.length - 2} cases à remplir`).test(await texte(page, "#ecran-accueil")), "elle est dans « Parties en cours » de l'accueil, avec ce qu'il reste à remplir");
    await page.click("#btn-sudoku"); await page.click("#sk-reprendre"); await page.waitForSelector("#sk-grille"); await finir(page, s7);
    const f7 = await texte(page, "#sk-fin"); ok(/1 indice, 1 vérification/.test(f7) && /ne compte pas pour le record/.test(f7) && /Une autre grille/.test(f7) && /Passer en moyen/.test(f7), "fin d'une grille aidée : aides dites, pas de record, niveau au-dessus proposé");
    await page.click('#sk-fin [data-sk-niveau="moyen"]'); await page.waitForSelector("#sk-grille"); ok(/Sudoku moyen/i.test(await texte(page, "#ecran-sudoku .mode-badge")) && await page.locator("#sk-annuler").isDisabled(), "« Passer en moyen » lance une grille neuve");

    console.log("8. Tailles d'écran");
    for (const [nom, o, min] of [["320 × 568", { viewport: { width: 320, height: 568 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 30], ["iPhone 13", devices["iPhone 13"], 35], ["390 × 844 (appli installée)", { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 38], ["768 × 1024", { viewport: { width: 768, height: 1024 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true }, 55]]) {
      const { page: p, ctx: cx } = await nouveau(o, 12); await p.goto(`${BASE}/?demo=1`); await p.waitForSelector("#btn-sudoku"); await p.click("#btn-sudoku"); await p.waitForSelector("#sk-jour");
      const large = await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth); await p.waitForTimeout(400); await p.screenshot({ path: path.join(CAPT, `sk_1_accueil_${o.viewport.width}x${o.viewport.height}.png`), fullPage: true });
      await p.click('[data-sk-niveau="difficile"]'); await p.waitForSelector("#sk-grille"); await p.waitForTimeout(400);
      const m = await p.evaluate(() => { const r = (x) => x.getBoundingClientRect(), g = r(document.getElementById("sk-grille")), t = [...document.querySelectorAll(".sk-outil, .sk-chiffre")].map(r), ms = r(document.getElementById("sk-message")), e = r(document.querySelector("#ecran-sudoku .ch-entete"));
        return { c: Math.round(r(document.querySelector(".sk-case")).width * 10) / 10, defile: document.documentElement.scrollHeight - innerHeight, large: document.documentElement.scrollWidth <= innerWidth, touche: Math.min(...t.map(x => Math.min(x.width, x.height))), bas: Math.max(...t.map(x => x.bottom)) <= innerHeight, ordre: e.bottom <= g.top && g.bottom <= ms.top + 1, dedans: g.left >= 0 && g.right <= innerWidth, carre: Math.abs(g.width - g.height) < 1 }; });
      ok(large && m.large && m.defile <= 0 && m.bas && m.dedans && m.carre && m.ordre, `${nom} : tout tient sans défiler, rien ne couvre la grille`);
      ok(m.c >= min && m.touche >= 44, `${nom} : cases de ${m.c} px, boutons d'au moins ${Math.round(m.touche)} px`);
      await p.screenshot({ path: path.join(CAPT, `sk_5_jeu_${o.viewport.width}x${o.viewport.height}.png`) }); await cx.close();
    }

    console.log("9. Au clavier, sur un ordinateur");
    const { page: po, ctx: co } = await nouveau({ viewport: { width: 1280, height: 800 } }, 33);
    await po.goto(`${BASE}/?demo=1`); await po.waitForSelector("#btn-sudoku"); await po.click("#btn-sudoku"); await po.click('[data-sk-niveau="facile"]'); await po.waitForSelector("#sk-grille");
    const g9 = await lire(po), v9 = g9.findIndex(x => x.c === "0"); await case_(po, v9); await po.keyboard.press("n"); await po.keyboard.press("3"); await po.keyboard.press("n"); ok((await lire(po))[v9].notes === "3", "N écrit des notes, puis les quitte");
    await po.keyboard.press("7"); const ecrit = (await lire(po))[v9].c; await po.keyboard.press("Backspace"); ok(ecrit === "7" && (await lire(po))[v9].c === "0", "les chiffres écrivent, Retour arrière efface");
    await po.keyboard.press("Control+z"); ok((await lire(po))[v9].c === "7", "Ctrl + Z annule"); await case_(po, 0); await po.keyboard.press("ArrowLeft"); await po.keyboard.press("ArrowDown"); await po.keyboard.press("ArrowRight");
    ok((await lire(po))[10].cl.includes("choisie") && await po.evaluate(() => document.activeElement.dataset.case) === "10", "les flèches déplacent la case choisie sans sortir de la grille"); await co.close();

    console.log("10. L'interrupteur");
    await fetch(BASE + "/__test/interrupteurs?sudoku=essai"); const { page: pe, ctx: ce } = await nouveau(); await pe.goto(`${BASE}/?p=${B}`); await pe.waitForSelector("#btn-yams");
    ok(await pe.locator("#btn-sudoku").count() === 0, "« essai » : personne ne voit le jeu"); await pe.goto(`${BASE}/?p=${B}&essai=1`); await pe.waitForSelector("#btn-yams"); await pe.waitForTimeout(300); ok(await pe.locator("#btn-sudoku").count() === 1, "sauf l'appareil qui a ouvert le site avec ?essai=1");
    await fetch(BASE + "/__test/interrupteurs?sudoku=aucun"); await pe.goto(`${BASE}/?p=${B}`); await pe.waitForSelector("#btn-yams"); ok(await pe.locator("#btn-sudoku").count() === 0, "« aucun » : plus personne"); await ce.close(); await fetch(BASE + "/__test/interrupteurs");

    console.log("11. Les traces");
    await page.waitForTimeout(500); const ev = (await db()).evenements.filter(e => e.participant === A || e.participant_id === A), sk = ev.filter(e => e.type === "minijeu" && e.donnees.jeu === "sudoku"), act = (x) => sk.filter(e => e.donnees.action === x);
    ok(act("ouverture").length >= 1 && act("debut").length === 2 && act("fin").length === 2 && act("indice").length === 1 && act("partage").length === 1, "ouverture, 2 débuts, 2 fins, 1 indice, 1 partage : " + sk.map(e => e.donnees.action).join(", "));
    ok(!ev.some(e => ["debut", "essai", "fin", "indice", "recompense"].includes(e.type)), "aucun événement du test, aucune XP");
    ok(!/[1-9]{9}/.test(JSON.stringify(sk.map(e => e.donnees))), "la grille n'est jamais envoyée");
    ok(!erreurs.length, "aucune erreur dans la page" + (erreurs.length ? " : " + erreurs.slice(0, 3).join(" | ") : "")); await ctx.close();
  } catch (e) { echecs++; console.log("  ÉCHEC exception : " + (e.stack || e)); }
  await browser.close(); srv.kill();
  console.log(echecs ? `\n${echecs} ÉCHEC(S)` : "\nTous les tests du parcours sudoku passent"); process.exit(echecs ? 1 : 0);
})();
