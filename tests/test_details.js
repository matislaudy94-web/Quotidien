// Détails communs à tous les jeux : jouer avant de lire, lignes dépliantes reconnaissables, mots longs de la grille.
// node tests/test_details.js
const { chromium } = require("playwright");
const { spawn } = require("child_process");
const path = require("path");
const PORT = 8899, BASE = `http://localhost:${PORT}`;
const G = require(path.join(__dirname, "..", "grilles.json"));
let echecs = 0;
const ok = (cond, msg, vu) => { console.log((cond ? "  OK   " : "  ÉCHEC ") + msg + (cond || vu === undefined ? "" : " → " + JSON.stringify(vu))); if (!cond) echecs++; };
const rpc = async (nom, params) => (await fetch(`${BASE}/rest/v1/rpc/${nom}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) })).json();
// Bouton à toucher pour jouer, dans les jeux dont les règles passaient avant.
const JOUER = { bac: "#bac-creer", defi: "#defi-solo", chevaux: "#ch-solo", cartes: "#dc-solo", intrus: "#intrus-go", expression: "#expr-go", dames: '[data-niveau="facile"]', yams: '[data-niveau="facile"]' };

(async () => {
  const srv = spawn("node", [path.join(__dirname, "serveur_test.js")], { env: { ...process.env, PORT: String(PORT) }, stdio: "inherit" });
  await new Promise(r => setTimeout(r, 900));
  const browser = await chromium.launch();
  try {
    const cal = {}; G.forEach((g, i) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + i); cal[new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(d)] = g.id; });
    const s = await rpc("a_creer_session", { code: "code-test", p_nom: "D", p_calendrier: cal });
    const liens = await rpc("a_creer_participants", { code: "code-test", p_session: s.id, n: 2 });
    const erreurs = [];
    await Promise.all([320, 390].map(async (larg, k) => {
      const page = await (await browser.newContext({ viewport: { width: larg, height: 664 }, isMobile: true, hasTouch: true })).newPage();
      page.on("pageerror", e => erreurs.push(String(e)));
      await page.addInitScript(() => { localStorage.setItem("quotidien_regles_vues", "true"); localStorage.setItem("quotidien_regles_vues_demo", "true"); });
      const url = `${BASE}/?p=${liens[k].id}`; await page.goto(url); await page.waitForSelector("#mini-jeux [id^=btn-]");
      const ids = await page.$$eval('#mini-jeux .mini-zone[id^="btn-"]', t => t.map(x => x.id.slice(4))), sansSigne = [], caches = [], codes = [], debords = [];
      for (const id of ids) {
        await page.click("#btn-" + id); await page.waitForSelector("#btn-quitter:visible"); await page.waitForTimeout(450);
        const r = await page.evaluate((sel) => {
          const b = sel && document.querySelector(sel), nav = document.querySelector("#nav-bas"), bas = nav && nav.offsetHeight ? nav.getBoundingClientRect().top : innerHeight;
          return { bouton: !sel || (!!b && b.getBoundingClientRect().bottom <= bas),
            sans: [...document.querySelectorAll("main summary")].filter(x => x.checkVisibility()).filter(x => !/[+–]/.test(getComputedStyle(x, "::after").content) || x.getBoundingClientRect().height < 44).map(x => x.innerText),
            rejoindre: [...document.querySelectorAll('main button[id$="-rejoindre"]')].filter(x => x.checkVisibility()).map(x => x.innerText).filter(x => x !== "J'ai un code"),
            deborde: document.documentElement.scrollWidth > innerWidth };
        }, JOUER[id]);
        if (!r.bouton) caches.push(id); if (r.sans.length) sansSigne.push(id, ...r.sans); if (r.rejoindre.length) codes.push(id, ...r.rejoindre); if (r.deborde) debords.push(id);
        await page.goto(url); await page.waitForSelector("#mini-jeux [id^=btn-]");
      }
      ok(Object.keys(JOUER).every(j => ids.includes(j)) && !caches.length, `${larg} px : le bouton pour jouer se voit sans défiler, dans les ${Object.keys(JOUER).length} jeux revus`, [ids, caches]);
      ok(!sansSigne.length, `${larg} px : toute ligne dépliante a son signe « + » ou « – » et 44 px de haut (${ids.length} jeux)`, sansSigne);
      ok(!codes.length, `${larg} px : le bouton pour entrer un code s'appelle partout « J'ai un code »`, codes);
      ok(!debords.length, `${larg} px : aucun écran ne déborde`, debords);
      if (larg === 390) {
        await page.click("#btn-intrus"); const d = page.locator("#ecran-intrus .regles-bref"); await d.waitFor();
        ok(await d.evaluate(x => x.open) && /4 mots/.test(await d.innerText()), "jamais joué : les règles en bref sont ouvertes");
        await d.locator("summary").click(); ok(!(await d.evaluate(x => x.open)) && await d.locator("summary").evaluate(x => /\+/.test(getComputedStyle(x, "::after").content)), "un toucher les replie, le signe devient « + »");
        await d.locator("summary").click(); await page.click("#intrus-go"); await page.waitForTimeout(400); await page.goto(url); await page.click("#btn-intrus"); await d.waitFor();
        ok(!(await d.evaluate(x => x.open)), "une partie commencée : elles sont repliées");
      }
      // La grille : tous les mots des 45 grilles, dans les vraies cases.
      await page.goto(BASE + "/?demo=1"); await page.click("#btn-jouer"); await page.waitForSelector("#plateau .tile"); await page.evaluate(() => document.fonts.ready);
      const mots = [...new Set(G.flatMap(g => g.groupes.flatMap(x => x.mots)))];
      const m = await page.evaluate((mots) => {
        const t = [...document.querySelectorAll("#plateau .tile")]; let min = 99, serre = 1; const hors = [];
        for (let i = 0; i < mots.length; i += 16) {
          t.forEach((x, k) => { x.firstElementChild.textContent = mots[i + k] || "A"; }); window.dispatchEvent(new Event("resize"));
          t.forEach((x, k) => { const e = x.firstElementChild, r = e.getBoundingClientRect(); min = Math.min(min, parseFloat(getComputedStyle(x).fontSize)); serre = Math.min(serre, r.width / e.offsetWidth); if (r.width > x.clientWidth) hors.push(mots[i + k]); });
        }
        t[0].firstElementChild.textContent = "FOURCHETTE"; window.dispatchEvent(new Event("resize"));
        return { min, serre, hors, fourchette: parseFloat(getComputedStyle(t[0]).fontSize) };
      }, mots);
      ok(!m.hors.length && m.min >= 11 && m.fourchette >= (larg === 390 ? 14 : 12), `${larg} px : les ${mots.length} mots des grilles tiennent dans leur case, à 11 px au moins (FOURCHETTE : ${m.fourchette} px)`, m);
    }));
    // Le haut de l'écran sur iPhone (30/12/2026). Chromium ne peint pas la barre d'état : on vérifie ce que l'iPhone demande
    // (fixe, collé en haut, large, plus de 10 px, couleur opaque) et que le joueur ne voit rien et ne sent rien.
    {
      const page = await (await browser.newContext({ viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" })).newPage();
      page.on("pageerror", e => erreurs.push(String(e)));
      await page.addInitScript(() => localStorage.setItem("quotidien_regles_vues", "true"));
      await page.goto(`${BASE}/?p=${liens[0].id}`); await page.waitForSelector("#btn-chevaux");
      const mesure = () => page.evaluate(() => {
        const e = document.querySelector("body > .haut-iphone"), s = getComputedStyle(e), r = e.getBoundingClientRect();
        return { place: s.position === "fixed" && r.top === 0 && r.left === 0 && r.width >= innerWidth * .9 && r.height > 10, vu: s.display !== "none" && s.visibility === "visible" && s.opacity === "1", couleur: s.backgroundColor, page: getComputedStyle(document.body).backgroundColor, clip: s.webkitBackgroundClip || s.backgroundClip, touchers: s.pointerEvents };
      });
      for (const [nom, aller] of [["accueil défilé", async () => { await page.evaluate(() => scrollTo(0, 420)); }], ["petits chevaux", async () => { await page.click("#btn-chevaux"); await page.waitForSelector("#btn-quitter:visible"); }], ["poker (décor de casino)", async () => { await page.click("#btn-quitter"); await page.click("#btn-poker"); await page.waitForSelector("#ecran-poker:not(.hidden)"); await page.evaluate(() => document.body.classList.add("casino")); }]]) {
        await aller(); await page.waitForTimeout(400);
        const m = await mesure();
        ok(m.place && m.vu && /^rgb\(/.test(m.couleur) && m.couleur === m.page && m.clip === "text" && m.touchers === "none", `${nom} : l'iPhone peut peindre la zone de l'heure de la couleur du fond (${m.couleur})`, m);
        const zone = { x: 0, y: 0, width: 390, height: 40 }, avec = await page.screenshot({ clip: zone, animations: "disabled" });
        await page.evaluate(() => { document.querySelector(".haut-iphone").style.display = "none"; }); const sans = await page.screenshot({ clip: zone, animations: "disabled" });
        await page.evaluate(() => { document.querySelector(".haut-iphone").style.display = ""; });
        ok(avec.equals(sans), `${nom} : rien ne se voit dans la page, au pixel près`);
      }
    }
    ok(!erreurs.length, "aucune erreur dans la page", erreurs);
  } finally { await browser.close(); srv.kill(); }
  console.log(echecs ? `\n${echecs} échec(s)` : "\nTout est bon."); process.exit(echecs ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
