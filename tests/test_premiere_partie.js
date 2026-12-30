// L'arrivée d'un inconnu (30/12/2026) : règles en une page, première grille facile, chrono arrêté pendant la lecture,
// vies, et la grille du lendemain annoncée à la fin. node tests/test_premiere_partie.js
const { chromium, devices } = require("playwright");
const { spawn } = require("child_process");
const path = require("path");
const PORT = 8897, BASE = `http://localhost:${PORT}`, CAPT = process.env.CAPTURES;
const G = require(path.join(__dirname, "..", "grilles.json")), E = require(path.join(__dirname, "..", "entrainement.json"));
const EX = (Array.isArray(E) ? E : E.grilles)[0], jour = (id) => G.find(g => g.id === id);
let echecs = 0;
const ok = (c, m, vu) => { console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || vu === undefined ? "" : " → " + JSON.stringify(vu))); if (!c) echecs++; };
const rpc = async (nom, params) => (await fetch(`${BASE}/rest/v1/rpc/${nom}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) })).json();

(async () => {
  const srv = spawn("node", [path.join(__dirname, "serveur_test.js")], { env: { ...process.env, PORT: String(PORT) }, stdio: "inherit" });
  await new Promise(r => setTimeout(r, 900));
  const browser = await chromium.launch(), erreurs = [];
  const nouveau = async (largeur = 390, hauteur = 664, plus) => { const c = await browser.newContext({ ...devices["iPhone 13"], viewport: { width: largeur, height: hauteur }, reducedMotion: "reduce", ...plus }), p = await c.newPage(); p.on("pageerror", e => erreurs.push(String(e))); await p.goto(BASE + "/"); await p.waitForSelector("#ecran-accueil:not(.hidden)"); return p; };
  const photo = (p, nom) => CAPT ? p.screenshot({ path: path.join(CAPT, "pp_" + nom + ".png") }) : null;
  const chrono = async (p) => { const m = (await p.locator("#chrono").innerText()).match(/(\d+):(\d+)/); return m[1] * 60 + +m[2]; };
  const taper = async (p, mots) => { for (const m of mots) await p.getByRole("button", { name: m, exact: true }).click(); await p.click("#btn-valider"); await p.waitForTimeout(350); };
  const gagner = async (p, g) => { for (const x of g.groupes) await taper(p, x.mots); await p.waitForSelector("#fin:not(.hidden)"); await p.waitForTimeout(400); };
  const perdre = async (p, g) => { for (let i = 0; i < 4; i++) { await p.click("#btn-effacer", { timeout: 800 }).catch(() => {}); await taper(p, g.groupes.map((x, j) => x.mots[(i * (j + 1) + (j === 3 ? i : 0)) % 4])); } await p.waitForSelector("#fin:not(.hidden)", { state: "attached" }); };
  const session = async (id) => { const cal = {}; [id, "g15", "g8"].forEach((x, i) => { const d = new Date(new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(new Date()) + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + i); cal[d.toISOString().slice(0, 10)] = x; }); const s = await rpc("a_creer_session", { code: "code-test", p_nom: id, p_calendrier: cal }); await rpc("a_maj_session", { code: "code-test", p_session: s.id, p_calendrier: null, p_active: true }); };
  try {
    console.log("1. Une grille du jour difficile : une page de règles, une grille facile proposée");
    await session("g21");
    const p = await nouveau(); await p.click("#btn-jouer"); await p.waitForSelector("#dlg-regles[open]"); await p.waitForTimeout(2300); await photo(p, "1_regles");
    ok(await p.locator(".tuto-etape:visible").count() === 1 && await p.locator("#tuto-pages").isHidden() && await p.locator("#tuto-facile.primary").isVisible() && /^Jouer la grille du jour$/.test(await p.locator("#tuto-jouer").innerText()), "une seule page, deux boutons : grille facile en vert, grille du jour en dessous");
    ok(await chrono(p) === 0, "le chrono n'avance pas pendant la lecture", await chrono(p));
    await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); await p.waitForTimeout(1200);
    ok(await chrono(p) === 0, "ni en revenant sur la page, règles encore ouvertes", await chrono(p));
    await p.click("#tuto-facile"); await p.waitForFunction((m) => [...document.querySelectorAll(".tile")].some(t => t.textContent.trim() === m), EX.groupes[0].mots[0]); await photo(p, "2_facile");
    ok(!await p.locator("dialog[open]").count() && /Exercice/.test(await p.locator("#date-grille").innerText()), "la grille facile s'ouvre tout de suite, sans autre fenêtre");
    await p.waitForTimeout(1300); ok(await chrono(p) >= 1, "le chrono tourne pendant la partie");
    ok(/Vies/.test(await p.locator(".status").innerText()) && !/Erreurs/.test(await p.locator(".status").innerText()) && await p.locator("#points").getAttribute("aria-label") === "4 vies restantes sur 4", "« Vies » à la place de « Erreurs »");
    await gagner(p, EX); await photo(p, "3_fin_facile");
    ok(await p.locator("#entr-jour.primary").isVisible() && await p.locator("#entr-suivant").count() === 0 && await p.locator("#demain").isHidden(), "réussie : le bouton vert mène à la grille du jour");
    ok(await p.evaluate(() => document.querySelector("#entr-jour").getBoundingClientRect().bottom < innerHeight - document.querySelector("#nav-bas").offsetHeight), "ce bouton est visible sans faire défiler");
    await p.click("#entr-jour"); await p.waitForFunction((m) => [...document.querySelectorAll(".tile")].some(t => t.textContent.trim() === m), jour("g21").groupes[0].mots[0]);
    ok(await p.locator(".tile").count() === 16 && /Grille du/.test(await p.locator("#date-grille").innerText()) && await chrono(p) <= 1 && !await p.locator("dialog[open]").count(), "la grille du jour commence, chrono à zéro, sans revoir les règles");
    await gagner(p, jour("g21")); await photo(p, "4_fin_jour");
    const z = await p.evaluate(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(); return { visible: r("#demain").bottom + scrollY < innerHeight - r("#nav-bas").height, sous: r("#demain").top >= r("#resume").bottom, avant: r("#demain").bottom <= r("#continuer").top, h: r("#demain").height }; });
    ok(/nouvelle grille demain/i.test(await p.locator("#demain").innerText()) && await p.locator("#suite-entr").count() === 0 && z.sous && z.avant && z.h < 90, "fin de la grille du jour : « Nouvelle grille demain », en une ligne, avant les grilles bonus", z);
    ok(z.visible, "visible sans faire défiler", z);

    console.log("2. Grille du jour choisie directement, puis perdue");
    const q = await nouveau(); await q.click("#btn-jouer"); await q.click("#tuto-jouer"); await q.waitForTimeout(1300);
    ok(!await q.locator("dialog[open]").count() && await chrono(q) >= 1 && await chrono(q) <= 3 && /Grille du/.test(await q.locator("#date-grille").innerText()), "« Jouer la grille du jour » : elle commence, le chrono part à la fermeture");
    await q.click("#btn-regles"); ok(await q.locator('.tuto-etape[data-etape="1"]').isVisible() && await q.locator("#tuto-depart").isHidden() && /4 vies/.test(await q.locator('.tuto-etape[data-etape="3"]').textContent()), "le « ? » garde les règles complètes, en trois pages"); await q.keyboard.press("Escape");
    await perdre(q, jour("g21")); await q.waitForSelector("#dlg-perdu[open]"); await q.locator("#dlg-perdu button").first().click(); await q.waitForTimeout(500);
    ok(await q.locator("#demain").isVisible(), "grille perdue : la grille de demain est annoncée aussi");

    console.log("3. Grille facile perdue, petits écrans, fermeture au clavier");
    const r = await nouveau(320, 568); await r.click("#btn-jouer"); await r.waitForTimeout(300); await photo(r, "5_regles_320");
    ok(await r.evaluate(() => { const b = document.querySelector("#tuto-jouer").getBoundingClientRect(), d = document.querySelector("#dlg-regles"); return b.bottom <= innerHeight && d.scrollWidth <= d.clientWidth; }), "320 px : les deux boutons sont visibles sans défiler");
    await r.click("#tuto-facile"); await r.waitForTimeout(300); await perdre(r, EX); await r.waitForTimeout(500);
    ok(await r.locator("#entr-reessayer").isVisible() && await r.locator("#entr-jour").isVisible() && await r.locator("#entr-passer").count() === 0, "grille facile perdue : réessayer, ou passer à la grille du jour");
    await r.click("#entr-jour"); await r.waitForTimeout(300); await r.click("#btn-regles"); await r.click("#tuto-suiv"); await r.click("#tuto-suiv"); await photo(r, "6_regles3_320");
    ok(await r.evaluate(() => { const b = document.querySelector("#tuto-suiv").getBoundingClientRect(); return b.bottom <= innerHeight && b.top > 0; }), "320 px : le bouton de la page 3 reste visible");
    const s = await nouveau(360, 640); await s.click("#btn-jouer"); await s.keyboard.press("Escape"); await s.waitForTimeout(1300); ok(await chrono(s) >= 1, "règles fermées sans choisir : la grille du jour commence");

    console.log("4. Grille du jour déjà facile");
    await session("g1"); const f = await nouveau(); await f.click("#btn-jouer"); await f.waitForSelector("#dlg-regles[open]"); await photo(f, "7_regles_facile");
    ok(await f.locator("#tuto-facile").isHidden() && await f.locator("#tuto-jouer.primary").isVisible() && /C'est parti/.test(await f.locator("#tuto-jouer").innerText()), "un seul bouton : « C'est parti ! »");
    ok(!erreurs.length, "aucune erreur dans la page", erreurs);
  } catch (e) { console.log("  ÉCHEC arrêt : " + e.message.slice(0, 600)); echecs++; } finally { await browser.close(); srv.kill(); }
  console.log(echecs ? `\n${echecs} échec(s)` : "\nTout est bon."); process.exit(echecs ? 1 : 0);
})();
