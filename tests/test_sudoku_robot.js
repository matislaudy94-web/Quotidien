// Sudoku : un robot joue au hasard dans la vraie page (cases, chiffres, notes, effacer, annuler, indice, clavier, quitter et
// reprendre, recharger) et compare l'écran, après chaque coup, à un modèle écrit à part, sans le code du jeu.
// node tests/test_sudoku_robot.js [graine] [coups par grille]
const { chromium, devices } = require("playwright");
const { spawn } = require("child_process");
const path = require("path");
const PORT = +process.env.PORT_ROBOT || 8876, BASE = `http://localhost:${PORT}`, GRAINE = +process.argv[2] || 1, COUPS = +process.argv[3] || 220;
let echecs = 0; const ok = (cond, msg) => { console.log((cond ? "  OK   " : "  ÉCHEC ") + msg); if (!cond) echecs++; };
const parente = (a, b) => a !== b && (Math.floor(a / 9) === Math.floor(b / 9) || a % 9 === b % 9 || (Math.floor(a / 27) === Math.floor(b / 27) && Math.floor(a % 9 / 3) === Math.floor(b % 9 / 3)));
function resoudre(t) { const g = t.map(Number); return (function f() { let ici = -1, l = null; for (let i = 0; i < 81; i++) if (!g[i]) { const c = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter(d => !g.some((x, k) => x === d && parente(i, k))); if (!l || c.length < l.length) { ici = i; l = c; } }
  if (ici < 0) return true; for (const d of l) { g[ici] = d; if (f()) return true; } g[ici] = 0; return false; })() ? g : null; }
const lire = (page) => page.evaluate(() => ({
  cases: [...document.querySelectorAll("#sk-grille .sk-case")].map(b => +(b.firstChild && b.firstChild.nodeType === 3 ? b.firstChild.nodeValue : 0)),
  notes: [...document.querySelectorAll("#sk-grille .sk-case")].map(b => [...b.querySelectorAll("em:not(.non)")].map(x => x.textContent).join("")),
  rouges: [...document.querySelectorAll("#sk-grille .sk-case")].map((b, i) => b.classList.contains("faute") && b.querySelector("i") ? i : -1).filter(i => i >= 0).join(),
  choisie: [...document.querySelectorAll("#sk-grille .sk-case")].findIndex(b => b.classList.contains("choisie")),
  restes: [...document.querySelectorAll("#sk-chiffres small")].map(x => x.textContent === "✓" ? 0 : +x.textContent).join(),
  annuler: !document.querySelector("#sk-annuler").disabled, notesOn: document.querySelector("#sk-notes").getAttribute("aria-pressed") === "true", message: document.querySelector("#sk-message").textContent }));

(async () => {
  const srv = spawn("node", [path.join(__dirname, "serveur_test.js")], { env: { ...process.env, PORT: String(PORT) }, stdio: "inherit" });
  await new Promise(r => setTimeout(r, 800)); const browser = await chromium.launch(), erreurs = [];
  async function jouer(niveau, graine) {
    let s = graine; const alea = (n) => { s = (s * 1103515245 + 12345) % 2147483648; return Math.floor(s / 2147483648 * n); };
    const ctx = await browser.newContext(devices["iPhone 13"]); await ctx.addInitScript(() => { localStorage.setItem("quotidien_regles_vues", "true"); localStorage.setItem("quotidien_regles_vues_demo", "true"); });
    const page = await ctx.newPage(); page.on("pageerror", e => erreurs.push(niveau + " : " + e)); page.on("console", m => { if (m.type() === "error" && !/401/.test(m.text())) erreurs.push(niveau + " : " + m.text()); });
    const clic = (sel) => page.evaluate(q => document.querySelector(q).click(), sel);
    const accueilJeu = async () => { await page.goto(`${BASE}/?demo=1`); await page.waitForSelector("#btn-sudoku"); await clic("#btn-sudoku"); await page.waitForSelector("[data-sk-niveau]"); };
    const bouton = niveau === "jour" ? "#sk-jour" : `[data-sk-niveau="${niveau}"]`, ouvrir = async () => { await clic(bouton); await page.waitForSelector("#sk-grille"); };
    await accueilJeu(); await ouvrir();
    const depart = (await lire(page)).cases, sol = resoudre(depart); let G = depart.slice(), N = depart.map(() => new Set()), passe = [], ici = -1, notes = false, indices = 0, confirme = false, erreursFaites = 0, commence = false;
    const photo = () => ({ G: G.slice(), N: N.map(x => new Set(x)) }); let journal = [];
    const poserM = (d) => { // le modèle : ce que le règlement du jeu dit
      confirme = false; if (ici < 0 || depart[ici] || G[ici] === sol[ici]) return;
      if (notes && d) { if (G[ici]) return; passe.push(photo()); N[ici].has(d) ? N[ici].delete(d) : N[ici].add(d); commence = true; return; }
      if (d === 0) { if (!G[ici] && !N[ici].size) return; passe.push(photo()); if (G[ici]) G[ici] = 0; else N[ici].clear(); commence = true; return; }
      passe.push(photo()); commence = true; if (G[ici] === d) { G[ici] = 0; return; }
      G[ici] = d; N[ici].clear(); if (d === sol[ici]) for (let k = 0; k < 81; k++) { if (parente(ici, k)) N[k].delete(d); } else erreursFaites++;
    };
    let coups = 0, ecart = null, reprises = 0;
    while (coups < COUPS && !ecart) {
      const r = alea(100), manque = G.filter((x, i) => x !== sol[i]).length; let quoi;
      if (r < 34) { ici = alea(81); confirme = false; quoi = "case " + ici; await clic(`[data-case="${ici}"]`); }
      else if (r < 74) { let d = 1 + alea(9); if (ici >= 0 && !notes && alea(3) === 0) d = sol[ici]; if (manque <= 2 && ici >= 0 && d === sol[ici]) continue; // ne pas finir trop tôt
        quoi = "chiffre " + d; if (alea(4)) await clic(`[data-chiffre="${d}"]`); else await page.keyboard.press(String(d)); poserM(d); }
      else if (r < 80) { quoi = "effacer"; if (alea(2)) await clic("#sk-effacer"); else await page.keyboard.press("Backspace"); poserM(0); }
      else if (r < 86) { quoi = "notes"; await clic("#sk-notes"); notes = !notes; confirme = false; }
      else if (r < 93) { quoi = "annuler"; if (alea(2)) await clic("#sk-annuler"); else await page.keyboard.press("Control+z"); if (passe.length) { const a = passe.pop(); G = a.G; N = a.N; confirme = false; } }
      else if (r < 96) { if (manque <= 2) continue; quoi = "indice"; await clic("#sk-indice");
        if (!indices && !confirme) confirme = true; else { const avant = photo(), vu = await lire(page), k = vu.choisie; confirme = false; indices++; commence = true;
          if (k < 0 || G[k] === sol[k] || (ici >= 0 && G[ici] !== sol[ici] && k !== ici)) { ecart = `indice donné en ${k}`; break; }
          passe.push(avant); ici = k; G[k] = sol[k]; N[k].clear(); for (let q = 0; q < 81; q++) if (parente(k, q)) N[q].delete(sol[k]); } }
      else if (r < 98) { const f = { ArrowUp: -9, ArrowDown: 9, ArrowLeft: -1, ArrowRight: 1 }, t = Object.keys(f)[alea(4)]; quoi = t; await page.keyboard.press(t); confirme = false;
        if (ici < 0) ici = 40; else if (!(t === "ArrowLeft" && ici % 9 === 0) && !(t === "ArrowRight" && ici % 9 === 8) && ici + f[t] >= 0 && ici + f[t] <= 80) ici += f[t]; }
      else if (commence && alea(2)) { quoi = "quitter et reprendre"; reprises++;
        if (alea(2)) await accueilJeu(); else { await clic('#ecran-sudoku [data-ecran="accueil"]'); await page.locator("#dlg-quitter button", { hasText: /Oui/ }).click(); await page.waitForSelector("#ecran-accueil:not(.hidden)"); await clic("#btn-sudoku"); await page.waitForSelector("[data-sk-niveau]"); }
        await ouvrir(); ici = -1; notes = false; passe = []; confirme = false; }
      else continue;
      coups++; journal.push(quoi); const v = await lire(page), attendu = { cases: G.join(""), notes: N.map(x => [...x].sort().join("")).join("|"), rouges: G.map((x, i) => x && x !== sol[i] ? i : -1).filter(i => i >= 0).join(), choisie: ici,
        restes: [1, 2, 3, 4, 5, 6, 7, 8, 9].map(d => sol.filter((x, i) => x === d && G[i] !== d).length).join(), annuler: passe.length > 0, notesOn: notes };
      const vu = { cases: v.cases.join(""), notes: v.notes.join("|"), rouges: v.rouges, choisie: v.choisie, restes: v.restes, annuler: v.annuler, notesOn: v.notesOn };
      for (const k in attendu) if (attendu[k] !== vu[k]) ecart = `coup ${coups} (${journal.slice(-6).join(" → ")}) : ${k} attendu ${attendu[k]}, vu ${vu[k]}`;
      if (!v.message) ecart = `coup ${coups} : message vide`;
    }
    ok(!ecart, `${niveau} : ${coups} coups au hasard, ${reprises} reprises, ${indices} indices, ${erreursFaites} erreurs : l'écran dit toujours juste${ecart ? " → " + ecart : ""}`);
    if (!ecart) { // puis il finit la grille
      if (notes) await clic("#sk-notes"); for (let i = 0; i < 81; i++) if (G[i] !== sol[i]) { await clic(`[data-case="${i}"]`); await clic(`[data-chiffre="${sol[i]}"]`); }
      await page.waitForSelector("#sk-fin"); const t = (await page.locator("#sk-fin").innerText()).replace(/\s+/g, " ");
      const aide = `${erreursFaites ? `${erreursFaites} erreur${erreursFaites > 1 ? "s" : ""}` : "Sans erreur"}, ${indices ? `${indices} indice${indices > 1 ? "s" : ""}` : "sans indice"}`;
      ok(t.includes(aide) && (indices > 0) === /ne compte pas pour le record/.test(t) && !/NaN|undefined|null/.test(t) && (niveau === "jour" || /Grille suivante : 2 sur 500/.test(t)), `${niveau} : grille finie, « ${aide} » exact`);
      await accueilJeu(); const a = (await page.locator("#ecran-sudoku").innerText()).replace(/\s+/g, " ");
      ok(niveau === "jour" ? /Réussi en/.test(a) && /Série : 1 jour/.test(a) : await page.locator(bouton).innerText().then(x => /Grille 2 sur 500/.test(x.replace(/\s+/g, " "))), `${niveau} : après rechargement, le résultat et la grille suivante sont là`);
    }
    await ctx.close();
  }
  try { await Promise.all(["jour", "debutant", "facile"].map((n, i) => jouer(n, GRAINE * 7919 + i * 101))); await Promise.all(["moyen", "difficile", "expert"].map((n, i) => jouer(n, GRAINE * 6007 + i * 211)));
    ok(!erreurs.length, "aucune erreur dans la page" + (erreurs.length ? " : " + erreurs.slice(0, 3).join(" | ") : ""));
  } catch (e) { echecs++; console.log("  ÉCHEC " + e); } finally { await browser.close(); srv.kill(); }
  console.log(echecs ? `\n${echecs} ÉCHEC(S)` : "\nLe robot n'a trouvé aucune erreur"); process.exit(echecs ? 1 : 0);
})();
