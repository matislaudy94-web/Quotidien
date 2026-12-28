// Fabrique sudoku_banque.js : les graines des 2 500 grilles numérotées du Sudoku, 500 par niveau, de la plus facile à la plus dure.
// node generer_sudoku.js (environ trois minutes). À relancer seulement si sudoku.js change sa façon de fabriquer une grille.
const { Worker, isMainThread, parentPort, workerData } = require("worker_threads");
const fs = require("fs"), path = require("path"), os = require("os");
const PAR_NIVEAU = 500, CANDIDATES = 1400;
if (!global.localStorage) global.localStorage = { getItem: () => null, setItem() {} };
global.window = global; require("./sudoku.js");
const S = window.QuotidienSudoku;

// Note de difficulté : on résout comme un joueur, un chiffre à la fois, toujours par le plus facile à voir. Chaque chiffre
// coûte selon la façon de le trouver (dans un carré, dans une ligne, ou en éliminant les huit autres), et davantage quand peu
// de cases sont trouvables à cet instant. Les techniques avancées (paires, trios, rectangles) coûtent beaucoup plus.
const COUT = { carre: 1, ligne: 1.6, seul: 2.2, 2: 8, 3: 18 };
function noter(grille) {
  const g = [...grille].map(Number), C = g.map((v, i) => v ? 0 : S.possibles(g, i)); let note = 0, reste = g.filter(v => !v).length;
  while (reste) {
    const trouve = { carre: new Map(), ligne: new Map(), seul: new Map() };
    S.GROUPES.forEach((u, k) => { for (let d = 1; d < 10; d++) { const l = u.filter(i => C[i] >> d & 1); if (l.length === 1) trouve[k % 3 === 2 ? "carre" : "ligne"].set(l[0], d); } });
    for (let i = 0; i < 81; i++) if (S.nbBits(C[i]) === 1) trouve.seul.set(i, 31 - Math.clz32(C[i]));
    const f = ["carre", "ligne", "seul"].find(x => trouve[x].size);
    if (f) { const [i, d] = trouve[f].entries().next().value; note += COUT[f] + 1.5 / trouve[f].size; g[i] = d; C[i] = 0; reste--; for (const v of S.VOISINES[i]) C[v] &= ~(1 << d); continue; }
    const t = S.eliminer(C, 2) ? 2 : S.eliminer(C, 3) ? 3 : 0; if (!t) return Infinity; note += COUT[t];
  }
  return note;
}
module.exports = { noter, PAR_NIVEAU };

if (!isMainThread) { // un ouvrier : les graines « debut, debut + pas, … » d'un niveau, tant qu'on ne lui dit pas d'arrêter
  const { id, debut, pas, combien } = workerData, l = [];
  for (let graine = debut; l.length < combien; graine += pas) { const f = S.fabriquer(graine, id, 1); if (f) l.push([Math.round(noter(f.grille) * 100) / 100, graine, f.grille]); } // du premier coup : rapide à refaire sur le téléphone
  parentPort.postMessage(l);
} else if (require.main === module) (async () => {
  const n = Math.min(4, os.cpus().length), par = {}, t = Date.now();
  for (const { id } of S.NIVEAUX) { const l = (await Promise.all(Array.from({ length: n }, (_, k) => new Promise((ok, ko) => new Worker(__filename, { workerData: { id, debut: k + 1, pas: n, combien: Math.ceil(CANDIDATES / n) } }).on("message", ok).on("error", ko))))).flat();
    par[id] = l.filter(x => Number.isFinite(x[0])).sort((a, b) => a[0] - b[0] || a[1] - b[1]); console.log(id, par[id].length, "candidates, notes", par[id][0][0], "→", par[id][par[id].length - 1][0], `(${Math.round((Date.now() - t) / 1000)} s)`); }
  // Les niveaux ne se chevauchent pas : la coupure entre deux niveaux est au milieu de leurs médianes. La plus dure d'un
  // niveau reste donc plus facile que la première du suivant.
  const ids = S.NIVEAUX.map(x => x.id), med = ids.map(id => par[id][par[id].length >> 1][0]), out = {}, vues = new Set();
  ids.forEach((id, k) => { const bas = k ? (med[k - 1] + med[k]) / 2 : -1, haut = k < ids.length - 1 ? (med[k] + med[k + 1]) / 2 : Infinity;
    const l = par[id].filter(x => x[0] >= bas && x[0] < haut && !vues.has(x[2]) && vues.add(x[2])); if (l.length < PAR_NIVEAU) throw new Error(`${id} : seulement ${l.length} grilles`);
    const choisies = Array.from({ length: PAR_NIVEAU }, (_, i) => l[Math.floor(i * l.length / PAR_NIVEAU)]); // bien réparties entre la plus facile et la plus dure
    out[id] = choisies.map(x => x[1].toString(36)).join(" "); console.log(id, "gardées : notes", choisies[0][0], "→", choisies[PAR_NIVEAU - 1][0]); });
  fs.writeFileSync(path.join(__dirname, "sudoku_banque.js"), "// Généré par generer_sudoku.js (ne pas modifier à la main) : graines des grilles numérotées du Sudoku, de la plus facile à la plus dure.\nwindow.QUOTIDIEN_SUDOKU = " + JSON.stringify(out, null, 1) + ";\n");
  console.log("sudoku_banque.js écrit,", fs.statSync(path.join(__dirname, "sudoku_banque.js")).size, "octets,", Math.round((Date.now() - t) / 1000), "s");
})();
