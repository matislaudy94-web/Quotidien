// COUP DE CRAYON, le moteur (crayon.js) : opérations de dessin, dessinateur et spectateur sur un réseau qui perd des messages,
// mémoire de l'appareil ; et le jugement des réponses de la base simulée, sur les mêmes cas que les vraies fonctions SQL.
// node tests/test_crayon.js
const fs = require("fs"), path = require("path"), vm = require("vm");
let echecs = 0, total = 0;
const ok = (c, m, d) => { total++; console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d).slice(0, 500))); if (!c) echecs++; };
const stock = {}, w = {}, lire = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8"), dormir = (ms) => new Promise(r => setTimeout(r, ms));
const ctx = vm.createContext({ window: w, localStorage: { getItem: k => k in stock ? stock[k] : null, setItem: (k, v) => { stock[k] = v; } }, setInterval, clearInterval, setTimeout, clearTimeout, performance, document: { hidden: false }, requestAnimationFrame: (f) => setTimeout(() => f(performance.now()), 16), cancelAnimationFrame: clearTimeout });
vm.runInContext(lire("crayon.js"), ctx);
const M = w.QuotidienCrayon, CAS = JSON.parse(lire("tests/crayon_cas.json")), B = require("./crayon_base.js");
// Une toile qui note seulement le tracé fait depuis la dernière page blanche.
const toile = () => { const c = { width: 800, height: 600, trace: [] }, x = {}; for (const n of ["beginPath", "stroke", "fill", "setTransform"]) x[n] = () => {}; for (const n of ["moveTo", "lineTo", "quadraticCurveTo", "arc"]) x[n] = (...a) => c.trace.push(n + a.join()); x.fillRect = () => { c.trace = []; }; c.getContext = () => x; return c; };
(async () => {
  console.log("Jugement et cases (mêmes cas que le serveur)");
  let faux = CAS.juger.filter(([t, m, a, v]) => B.juger(t, m, a) !== v).map(x => [x, B.juger(x[0], x[1], x[2])]); ok(!faux.length, `${CAS.juger.length} réponses`, faux);
  faux = CAS.cases.filter(([m, a, v]) => B.cases(m, a) !== v); ok(!faux.length, `${CAS.cases.length} mots en cases`, faux);
  faux = CAS.ops.filter(([o, v]) => M.opOk(o) !== v); ok(!faux.length, `${CAS.ops.length} opérations de dessin`, faux);

  console.log("La feuille");
  { const f = M.feuille(toile()); ok(f.vide() && !f.annulable(), "neuve : rien à annuler"); f.appliquer(["t", 0, 0, [1, 1, 5, 5]]); f.appliquer(["t", 1, 1, [9, 9]]); f.appliquer(["v"]); ok(f.vide() && f.annulable(), "tout effacer peut s'annuler"); f.appliquer(["a"]); ok(!f.vide(), "le dessin revient"); f.appliquer(["a"]); f.appliquer(["a"]); ok(f.vide() && !f.annulable(), "trait par trait jusqu'à la page blanche"); }

  console.log("En direct, avec des pertes");
  { const ca = toile(), cb = toile(), cc = toile(), fa = M.feuille(ca), serveur = []; let perdre = false, envois = 0, regards = [];
    const A = M.dessinateur(fa, { diffuser: (o) => { envois++; const t = JSON.stringify(o); regards.forEach((s, i) => { if (!(perdre && (i === 0 || envois % 2))) s.recevoir(JSON.parse(t)); }); }, copier: async (n, ops) => { ops.forEach((o, i) => { if (n + i === serveur.length) serveur.push(o); }); return serveur.length; }, copieMs: () => 900 });
    const demander = async (n) => ({ de: n, ops: serveur.slice(n) }); regards = [cb, cc].map(c => M.spectateur(M.feuille(c), { demander }));
    const trait = async (y) => { A.debut(10, y, 2, 1); for (let i = 1; i < 60; i++) { A.suite(10 + i * 10, y + (i % 7) * 4); if (i % 6 === 0) await dormir(20); } A.fin(); };
    await trait(50); await dormir(1300); ok(regards.every(r => r.nb() === A.nb()) && cb.trace[cb.trace.length - 1] === ca.trace[ca.trace.length - 1], "sans perte : les écrans arrivent au même point", [A.nb(), regards.map(r => r.nb())]);
    perdre = true; await trait(150); A.annuler(); await trait(250); A.vider(); A.annuler(); await dormir(900); perdre = false; await trait(350); await A.arreter(); await dormir(300); regards.forEach(r => r.serveur(serveur.length, true)); await dormir(1500);
    ok(serveur.length === A.nb(), "la copie du serveur est complète à la fin", [serveur.length, A.nb()]); ok(regards.every(r => r.nb() === serveur.length && r.enRetard() === 0), "messages perdus : comblés par la copie", regards.map(r => [r.nb(), r.enRetard()]));
    ok(JSON.stringify(serveur.filter(o => o[0] === "a" || o[0] === "v").map(o => o[0])) === '["a","v","a"]', "annuler et tout effacer voyagent comme le reste");
    regards[0].recevoir({ s: "autre", n: 0, o: [["t", 0, 0, [1, 1]]] }); await dormir(700); ok(regards[0].nb() >= 1 && cb.trace.length > 0, "dessinateur qui recharge sa page : on repart de la copie");
    const n = regards[1].nb(); [null, {}, { s: "x", n: -1, o: [] }, { s: 3, n: 0, o: [] }, { s: "x", n: 0, o: "a" }].forEach(m => regards[1].recevoir(m)); ok(regards[1].nb() === n, "un message mal formé est ignoré"); regards.forEach(r => r.arreter()); }
  { let refus = 0; const A = M.dessinateur(M.feuille(toile()), { diffuser: () => {}, copier: async () => { refus++; return null; }, copieMs: () => 0 }); A.debut(1, 1, 0, 0); A.fin(); await A.arreter(); const n = refus; await dormir(700); ok(refus === n && n <= 3, "copie refusée par le serveur : pas d'insistance sans fin", [n, refus]); ok(A.debut(2, 2, 0, 0) === false, "dessin terminé : plus un trait"); }

  console.log("Mémoire de l'appareil");
  for (let i = 0; i < 12; i++) M.memoriserSalon("p", { code: "S" + i }); M.memoriserSalon("p", { code: "S9", titre: "Avec Bob" }); M.oublierSalon("p", "S11");
  ok(M.memoire("p").salons.length === 7 && M.memoire("p").salons[0].titre === "Avec Bob", "les salons rejoints, le plus récent d'abord, huit au plus"); stock.quotidien_crayon_x = "{abîmé"; ok(M.memoire("x").salons.length === 0, "une mémoire abîmée n'empêche rien");
  console.log(`\n${total - echecs}/${total} vérifications passées`); process.exit(echecs ? 1 : 0);
})();
