// Banc de mesure du démarrage (21/12/2026). Usage : node tests/banc_demarrage.js [index.html à comparer]
// Mesure, sur un iPhone 13 simulé en « 4G correcte » et « 4G faible » (réseau et processeur ralentis), le temps entre
// l'ouverture du lien personnel et l'apparition du bouton Jouer, chronométré DANS la page (le chronométrage de Playwright
// ajoute jusqu'à 450 ms qui ne viennent pas du jeu). 5 essais par profil, à lire en médiane.
// - port 8801 : fichiers statiques compressés (gzip), comme GitHub Pages ; config.js pointe la base vers le port 8802.
// - port 8802 : base « distante » (autre origine → vérification OPTIONS comme pour Supabase) qui relaie vers la base
//   simulée (port 8803) en ajoutant le temps de traitement réel relevé dans les journaux Supabase.
const http = require("http"), fs = require("fs"), path = require("path"), zlib = require("zlib");
const { spawn } = require("child_process");
const { chromium, devices } = require("playwright");
const RACINE = path.join(__dirname, ".."), INDEX = process.argv[2] || path.join(RACINE, "index.html");
const STAT = 8801, API = 8802, SIMU = 8803;
const types = { ".js": "application/javascript", ".html": "text/html; charset=utf-8", ".woff2": "font/woff2", ".png": "image/png", ".json": "application/json" };
// Temps de traitement côté Supabase (journaux du 20-21/12/2026) : 1er appel d'une session « à froid » ~300-600 ms, puis 30-60 ms.
const TRAITEMENT = { froid: 400, chaud: 45 };
let nbAppels = 0;
http.createServer((req, res) => {
  const u = new URL(req.url, "http://x"); let f = u.pathname === "/" ? "/index.html" : u.pathname;
  let corps;
  if (f === "/config.js") corps = Buffer.from(`window.QUOTIDIEN_CONFIG={supabaseUrl:"http://localhost:${API}",supabaseKey:"test",grilleServeur:true};`);
  else if (f === "/index.html") corps = fs.readFileSync(INDEX);
  else { const p = path.join(RACINE, f); if (!p.startsWith(RACINE) || !fs.existsSync(p)) { res.statusCode = 404; return res.end(); } corps = fs.readFileSync(p); }
  res.setHeader("Content-Type", types[path.extname(f)] || "application/octet-stream");
  if (/\.(js|html|json)$/.test(f)) { res.setHeader("Content-Encoding", "gzip"); corps = zlib.gzipSync(corps, { level: 6 }); }
  res.end(corps);
}).listen(STAT);
http.createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "apikey, authorization, content-type");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  if (req.method === "OPTIONS") { res.statusCode = 200; return res.end(); }
  let b = ""; req.on("data", c => b += c); req.on("end", () => {
    const attente = nbAppels++ === 0 ? TRAITEMENT.froid : TRAITEMENT.chaud;
    setTimeout(() => {
      const r = http.request({ host: "localhost", port: SIMU, path: req.url, method: "POST", headers: { "Content-Type": "application/json" } }, rr => {
        let o = ""; rr.on("data", c => o += c); rr.on("end", () => { res.setHeader("Content-Type", "application/json"); res.statusCode = rr.statusCode; res.end(o); });
      }); r.end(b);
    }, attente);
  });
}).listen(API);

const PROFILS = {
  "4G correcte": { latency: 60, downloadThroughput: 9e6 / 8, uploadThroughput: 3e6 / 8, cpu: 2 },
  "4G faible": { latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 0.75e6 / 8, cpu: 4 },
};
const rpc = async (nom, corps) => (await fetch(`http://localhost:${SIMU}/rest/v1/rpc/${nom}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) })).json();
const jour = (d) => new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(d || new Date());

(async () => {
  const srv = spawn("node", [path.join(RACINE, "tests", "serveur_test.js")], { env: { ...process.env, PORT: String(SIMU) }, stdio: "ignore" });
  for (let i = 0; i < 50; i++) { try { await fetch(`http://localhost:${SIMU}/__test/db`); break; } catch (e) { await new Promise(r => setTimeout(r, 100)); } }
  const G = require(path.join(RACINE, "grilles.json")); const cal = {}; cal[jour()] = G[0].id;
  const ses = await rpc("a_creer_session", { code: "code-test", p_nom: "Banc", p_calendrier: cal });
  const ids = (await rpc("a_creer_participants", { code: "code-test", p_session: ses.id, n: 40 })).map(p => p.id);
  const browser = await chromium.launch();
  const resultats = {};
  for (const [nom, pr] of Object.entries(PROFILS)) {
    const mesures = [];
    for (let essai = 0; essai < 5; essai++) {
      nbAppels = 0;
      const ctx = await browser.newContext({ ...devices["iPhone 13"] });
      await ctx.addInitScript(() => { try { localStorage.setItem("quotidien_regles_vues", "true"); } catch (e) {} });
      await ctx.addInitScript(() => {
        window.__j = [];
        const f0 = window.fetch; window.fetch = async (u, o) => { const n = String(u).split("/").pop(), t = performance.now(); try { return await f0(u, o); } finally { window.__j.push([n, Math.round(t), Math.round(performance.now())]); } };
        const boucle = () => { const b = document.getElementById("btn-jouer"), c = document.getElementById("chargement");
          if (c && c.classList.contains("hidden") && !window.__cache) window.__cache = Math.round(performance.now());
          if (b && b.offsetParent && !window.__vu) { window.__vu = Math.round(performance.now()); const st = getComputedStyle(b); window.__op = st.opacity; }
          if (!window.__vu) requestAnimationFrame(boucle); };
        requestAnimationFrame(boucle);
        document.addEventListener("DOMContentLoaded", () => window.__dcl = Math.round(performance.now()));
      });
      const page = await ctx.newPage();
      const cdp = await ctx.newCDPSession(page);
      await cdp.send("Network.enable");
      await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: pr.latency, downloadThroughput: pr.downloadThroughput, uploadThroughput: pr.uploadThroughput });
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: pr.cpu });
      const req = [];
      page.on("requestfinished", r => { const t = r.timing(); req.push({ url: r.url().replace(/http:\/\/localhost:\d+/, ""), m: r.method(), debut: t.startTime, fin: t.startTime + t.responseEnd }); });
      const t0 = Date.now();
      await page.goto(`http://localhost:${STAT}/?p=${ids.pop()}`, { waitUntil: "commit" });
      const pret = await page.waitForSelector("#btn-jouer", { state: "visible", timeout: 60000 }).then(() => Date.now() - t0, () => null);
      const nav = await page.evaluate(() => { const n = performance.getEntriesByType("navigation")[0]; return { dcl: Math.round(n.domContentLoadedEventEnd), charge: Math.round(n.loadEventEnd) }; });
      const interne = await page.evaluate(() => ({ dcl: window.__dcl, appels: window.__j.map(x => x.join(" ")).join(" | "), chargement_cache: window.__cache, bouton_visible: window.__vu, opacite: window.__op }));
      const api = req.filter(r => r.url.startsWith("/rest/"));
      const dl = req.filter(r => !r.url.startsWith("/rest/"));
      mesures.push({ interne, accueil: pret, dcl: nav.dcl, fichiers_fin: Math.round(Math.max(...dl.map(r => r.fin)) - t0),
        api_debut: api.length ? Math.round(Math.min(...api.map(r => r.debut)) - t0) : null,
        api: api.map(r => `${r.m === "OPTIONS" ? "opt " : ""}${r.url.split("/").pop()} ${Math.round(r.fin - r.debut)}`).join(", ") });
      await ctx.close();
    }
    resultats[nom] = mesures;
  }
  const med = a => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
  for (const [nom, m] of Object.entries(resultats)) console.log(`${nom.padEnd(12)} accueil affiché en ${med(m.map(x => x.interne.bouton_visible))} ms (médiane) · fichiers lus (DOMContentLoaded) ${med(m.map(x => x.interne.dcl))} ms · appels du 1er essai : ${m[0].interne.appels}`);
  if (process.env.DETAIL) console.log(JSON.stringify(resultats, null, 1));
  await browser.close(); srv.kill(); process.exit(0);
})();
