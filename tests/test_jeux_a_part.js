// Chargement du site : les jeux téléchargés à la demande (jeux/*.js) et le site gardé sur le téléphone (sw.js).
// node tests/test_jeux_a_part.js   (port 8857)
const http = require("http"), fs = require("fs"), path = require("path"), { chromium, devices } = require("playwright");
const RACINE = path.join(__dirname, ".."), PORT = 8857, BASE = `http://localhost:${PORT}`;
let nb = 0, ko = 0; const ok = (c, t, d) => { nb++; if (!c) ko++; console.log(`  ${c ? "OK  " : "ÉCHEC"} ${t}`); if (!c && d !== undefined) console.log("       ", JSON.stringify(d)); };
const lire = (f) => fs.readFileSync(path.join(RACINE, f), "utf8");

// ---------- 1. Les noms partagés ----------
console.log("1. Noms partagés entre index.html et jeux/");
const sansTexte = (t) => t.replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/ .*$/gm, "");
const page = lire("index.html"), coeur = page.slice(page.lastIndexOf("<script>\n")), jeux = fs.readdirSync(path.join(RACINE, "jeux")).map(f => f.replace(".js", ""));
const declares = (t) => { const s = new Set(); for (const l of t.split("\n")) { let m = l.match(/^ {0,2}(?:async )?function (\w+)/); if (m) for (const x of l.matchAll(/(?:^ {0,2}|\} )(?:async )?function (\w+)\(/g)) s.add(x[1]);
  m = l.match(/^ {0,2}(?:const|let) (.*)/); if (m) { s.add((m[1].match(/^\w+/) || [""])[0]); if (/^ {0,2}let /.test(l)) for (const x of m[1].matchAll(/, (\w+) = (?:null|false|true|0|\[\]|\{\}|"")(?=[,;])/g)) s.add(x[1]); } } s.delete(""); return s; };
const dansCoeur = declares(coeur), codeCoeur = sansTexte(coeur), codes = Object.fromEntries(jeux.map(j => [j, lire(`jeux/${j}.js`)]));
const temoins = Object.fromEntries([...coeur.match(/const TEMOINS = \{([^}]*)\}/)[1].matchAll(/(\w+): "(\w+)"/g)].map(m => [m[1], m[2]]));
ok(Object.keys(temoins).sort().join() === jeux.slice().sort().join(), "chaque fichier de jeux/ a son témoin, et inversement", Object.keys(temoins));
ok(jeux.every(j => new RegExp(`function ${temoins[j]}\\(`).test(codes[j]) && dansCoeur.has(temoins[j])), "chaque témoin existe dans le jeu, et sa doublure dans index.html");
const oublis = [];
for (const j of jeux) for (const n of declares(codes[j])) {
  if (dansCoeur.has(n)) { if (!new RegExp(`function ${n}\\(`).test(codes[j])) oublis.push(`${j} redéclare ${n}`); continue; }
  const r = new RegExp(`(?<![\\w.$"'-])${n}(?![\\w"'-])`);
  if (n.length > 3 && r.test(codeCoeur)) oublis.push(`index.html utilise ${n} (jeux/${j}.js) sans doublure`);
  for (const k of jeux) if (k < j && declares(codes[k]).has(n)) oublis.push(`${k} et ${j} déclarent tous deux ${n}`);
  for (const k of jeux) if (k !== j && !["flottant"].includes(n) && n.length > 3 && r.test(sansTexte(codes[k]))) oublis.push(`jeux/${k}.js utilise ${n} (jeux/${j}.js)`);
}
ok(!oublis.length, "aucun nom d'un jeu utilisé d'ailleurs sans avoir été chargé", oublis);

// ---------- Le site de test : le dépôt, avec des fichiers remplacés ou en panne ----------
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".woff2": "font/woff2", ".png": "image/png" };
let remplace = {}, enPanne = new Set(), attente = {}, coupe = false, demandes = [], config = { memoire: "aucun" };
const serveur = http.createServer(async (q, r) => {
  let f = q.url.split("?")[0].slice(1) || "index.html"; demandes.push(f);
  if (coupe) return q.socket.destroy();
  if (attente[f]) await new Promise(x => setTimeout(x, attente[f]));
  if (enPanne.has(f)) { r.statusCode = 503; return r.end(); }
  const c = path.join(RACINE, path.normalize(f)); if (!c.startsWith(RACINE) || !fs.existsSync(c)) { r.statusCode = 404; return r.end(); }
  r.setHeader("Content-Type", types[path.extname(f)] || "application/octet-stream"); r.setHeader("Cache-Control", "no-cache");
  r.end(f === "config.js" ? `window.QUOTIDIEN_CONFIG=${JSON.stringify(config)};` : remplace[f] || fs.readFileSync(c));
});
const attendre = async (f, ms = 20000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await f()) return true; } catch (e) {} await new Promise(r => setTimeout(r, 100)); } return false; };

(async () => {
  await new Promise(r => serveur.listen(PORT, r)); const b = await chromium.launch(), erreurs = [];
  const ouvrir = async (o) => { const c = await b.newContext({ ...devices["iPhone 13"], ...o }), p = await c.newPage(); p.on("pageerror", e => erreurs.push(e.message)); return p; };
  const accueil = async (p) => { await p.goto(`${BASE}/?demo=1`); await p.waitForSelector("#btn-yams"); };
  try {
    console.log("2. Chaque jeu arrive quand on l'ouvre, et lui seul");
    let p = await ouvrir(); demandes = []; await accueil(p); await p.waitForTimeout(500);
    ok(!demandes.some(f => /^jeux\//.test(f)), "à l'ouverture du site, aucun jeu n'est téléchargé", demandes.filter(f => /^jeux/.test(f)));
    for (const j of jeux.filter(x => x !== "regles")) {
      await accueil(p); demandes = []; await p.click("#btn-" + j); const vu = await attendre(() => p.locator("#ecran-" + j).isVisible(), 8000);
      ok(vu && (await p.locator("#ecran-" + j).innerText()).length > 40, `${j} s'ouvre`);
      await p.waitForTimeout(100); const l = demandes.filter(f => /^jeux\//.test(f)); if (l.length > 1) ok(false, `${j} ne charge que lui`, l);
    }
    await p.click("[data-regles]"); ok(await attendre(() => p.locator("#dlg-regles-jeu").isVisible(), 8000), "les règles d'un jeu s'ouvrent");
    ok(!erreurs.length, "aucune erreur", erreurs);

    console.log("3. Réseau lent, réseau coupé");
    await p.context().close(); p = await ouvrir(); await accueil(p); attente = { "jeux/yams.js": 1500 };
    await p.click("#btn-yams"); ok(await attendre(() => p.locator("#charge-jeu").isVisible(), 1200), "jeu long à venir : « Le jeu arrive… »");
    ok(await attendre(() => p.locator("#ecran-yams").isVisible()) && !await p.locator("#charge-jeu").isVisible(), "puis il s'ouvre");
    await p.context().close(); p = await ouvrir(); await accueil(p);
    await p.click("#btn-yams"); await p.click('#nav-bas [data-ecran="progression"]'); await p.waitForTimeout(2200);
    ok(await p.locator("#ecran-progression").isVisible() && !await p.locator("#ecran-yams").isVisible(), "parti ailleurs entre-temps : le jeu ne s'impose pas");
    await p.context().close(); p = await ouvrir(); await accueil(p); attente["jeux/dames.js"] = 100; attente["jeux/yams.js"] = 4000; await p.waitForTimeout(800);
    await p.click("#btn-yams"); await p.click("#btn-dames"); await p.waitForTimeout(4500);
    ok(await p.locator("#ecran-dames").isVisible(), "deux jeux touchés de suite : le dernier gagne"); attente = {};
    await accueil(p); enPanne.add("jeux/szpaki.js"); await p.click("#btn-szpaki");
    ok(await attendre(async () => /Connexion impossible/.test(await p.locator("body > .bulle").innerText()), 5000) && await p.locator("#ecran-accueil").isVisible(), "jeu injoignable : c'est dit, l'accueil reste là");
    enPanne.clear(); await p.click("#btn-szpaki"); ok(await attendre(() => p.locator("#ecran-szpaki").isVisible(), 8000), "on retouche : il s'ouvre");
    ok(!erreurs.length, "aucune erreur", erreurs); await p.context().close();

    console.log("4. Le site gardé sur le téléphone");
    config = { memoire: "tous" }; p = await ouvrir(); await accueil(p);
    const etat = () => p.evaluate(async () => { const r = await (await caches.open("quotidien-etat")).match("etat"); return r ? r.json() : {}; });
    const revenir = () => p.evaluate(async () => { const c = await caches.open("quotidien-etat"), e = await (await c.match("etat")).json(); delete e.verifiee; await c.put("etat", new Response(JSON.stringify(e))); });   // comme si cinq minutes avaient passé
    ok(await attendre(async () => !!(await etat()).actuelle), "quelques secondes après l'ouverture, une copie complète est gardée");
    const gardes = await p.evaluate(async () => (await (await caches.open((await (await (await caches.open("quotidien-etat")).match("etat")).json()).actuelle)).keys()).map(k => new URL(k.url).pathname.slice(1)));
    ok(jeux.every(j => gardes.includes(`jeux/${j}.js`)) && gardes.includes("") && gardes.includes("grilles.js") && gardes.some(f => /woff2$/.test(f)) && !gardes.some(f => /mystere_mots|mp3|admin/.test(f)), `page, scripts, polices et ${jeux.length} jeux`, gardes);
    coupe = true; await accueil(p); await p.click("#btn-puissance"); ok(await attendre(() => p.locator("#ecran-puissance").isVisible(), 8000), "réseau coupé : le site et un jeu s'ouvrent quand même"); coupe = false;
    await accueil(p); demandes = []; await accueil(p); ok(!demandes.some(f => f === "index.html" || f === "grilles.js"), "à la visite suivante, rien n'est attendu du réseau", demandes);
    demandes = []; await p.goto(`${BASE}/admin.html`); ok(demandes.includes("admin.html") && demandes.includes("config.js") && demandes.includes("grilles.js"), "l'administration passe toujours par le réseau", demandes);

    console.log("5. Une nouvelle version est publiée");
    await accueil(p); await revenir(); demandes = []; remplace = { "index.html": page.replace("<body", '<body data-version="2"'), "jeux/yams.js": codes.yams + '\n  document.body.dataset.yams = "2";\n' };
    enPanne.add("jeux/bac.js"); await accueil(p); ok(await attendre(() => demandes.includes("jeux/bac.js")), "elle est cherchée après l'ouverture"); await p.waitForTimeout(1000);
    ok(!(await etat()).suivante && !await p.locator("#accueil-maj").isVisible(), "un fichier en panne : rien ne change, jamais de mélange"); enPanne.clear();
    await accueil(p); ok(await attendre(() => p.locator("#accueil-maj").isVisible()) && await p.evaluate(() => !document.body.dataset.version), "version complète reçue : l'accueil propose de mettre à jour, la partie en cours n'est pas touchée");
    if (process.env.CAPTURES) await p.screenshot({ path: path.join(process.env.CAPTURES, "maj.png") });
    await p.click("#btn-maj"); await p.waitForSelector("#btn-yams"); ok(await attendre(() => p.evaluate(() => document.body.dataset.version === "2")), "« Mettre à jour » ouvre la nouvelle version");
    await p.click("#btn-yams"); ok(await attendre(() => p.evaluate(() => document.body.dataset.yams === "2")), "avec les jeux de la même version");
    ok((await p.evaluate(() => caches.keys())).length === 2, "l'ancienne copie est effacée", await p.evaluate(() => caches.keys()));
    await revenir(); await accueil(p); ok(await attendre(async () => !!(await etat()).verifiee) && !(await etat()).suivante && !await p.locator("#accueil-maj").isVisible(), "rien de neuf : rien n'est proposé");
    // Une version cassée, puis sa correction : la correction arrive même si la page ne demande plus rien.
    remplace = { "index.html": page.replace("<body", '<body data-version="3"').replace('"use strict";\n  const API', '"use strict";\n  ceci est cassé;\n  const API') };
    await revenir(); await accueil(p); await attendre(async () => !!(await etat()).suivante); await p.goto(`${BASE}/?demo=1`); await p.waitForTimeout(500);
    const cassee = await p.locator("#btn-yams").count() === 0; await revenir(); remplace = {}; await p.goto(`${BASE}/?demo=1`);
    const corrigee = await attendre(async () => !!(await etat()).suivante); await accueil(p); ok(cassee && corrigee, "version cassée publiée puis corrigée : le téléphone reçoit la correction tout seul", { cassee, corrigee });
    erreurs.splice(0, erreurs.length, ...erreurs.filter(e => !/Unexpected identifier/.test(e)));
    config = { memoire: "aucun" }; await p.waitForTimeout(7000); await revenir(); await accueil(p); await attendre(async () => !!(await etat()).suivante); await accueil(p); await p.waitForTimeout(7000);
    ok(await attendre(() => p.evaluate(async () => (await caches.keys()).length === 0)), "interrupteur « memoire » sur « aucun » : tout est effacé");
    demandes = []; await accueil(p); ok(demandes.includes("index.html"), "et le site repasse par le réseau"); ok(!erreurs.length, "aucune erreur", erreurs);
  } catch (e) { ko++; console.log("  ÉCHEC", e); }
  await b.close(); serveur.close(); console.log(`\n${nb} vérifications, ${ko} échec(s)`); process.exit(ko ? 1 : 0);
})();
