// Tests du moteur « Puissance 4 » (puissance4.js) : règles, robot à trois niveaux, mémoire locale.
// Lancer : node tests/test_puissance.js
const fs = require("fs"), path = require("path"), vm = require("vm");
const mem = {}, window = { document: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "puissance4.js"), "utf8"), { window, Date, Math, localStorage: { getItem: k => mem[k] || null, setItem: (k, v) => { mem[k] = v; } } });
const P = window.QuotidienPuissance; let echecs = 0;
const ok = (c, m, d) => { console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
let g = 7; const rnd = () => { g = (g * 1103515245 + 12345) % 2147483648; return g / 2147483648; };

console.log("Règles");
const issue = (s) => { const e = P.lire(s); return e && e.gagnant; };
ok(issue("0011223") === 0 && P.lire("0011223").ligne.slice().sort((a, b) => a - b).join() === "0,6,12,18", "quatre à l'horizontale, et les cases gagnantes");
ok(issue("0101010") === 0 && issue("60101011") === null && issue("6010101") === null && issue("60202030") === 1, "quatre à la verticale, pas trois");
ok(issue("01122323363") === 0, "diagonale montante");
ok(issue("65544343303") === 0, "diagonale descendante");
ok(issue("60516253") === 1, "le second joueur peut gagner");
ok(P.lire("0011223" + "4") === null && P.lire("0000000") === null && P.lire("7") === null && P.lire(null) === null, "coup après la fin, colonne pleine, valeur inattendue : refusés");
ok(!P.jouable("000000", 0) && P.jouable("000000", 1) && !P.jouable("0011223", 5) && !P.jouable("", 7), "colonnes jouables");
let nuls = 0, faux = 0;
for (let k = 0; k < 3000; k++) { let s = ""; while (issue(s) === null) { const l = [0, 1, 2, 3, 4, 5, 6].filter(c => P.jouable(s, c)); s += l[Math.floor(rnd() * l.length)]; }
  const e = P.lire(s); if (e.gagnant === "nul") { nuls++; if (s.length !== 42) faux++; } else if (e.ligne.length < 4 || e.ligne.some(x => e.cases[x] !== e.gagnant) || (s.length - 1) % 2 !== e.gagnant) faux++; }
ok(!faux && nuls > 0, `3 000 parties au hasard : toujours une fin cohérente (${nuls} nulles)`);

console.log("Robot");
for (const niv of ["intermediaire", "expert"]) {
  ok(P.choisir("001122", niv, { rnd, temps: 60 }) === 3, `${niv} : gagne quand c'est possible`);
  ok(P.choisir("50515", niv, { rnd, temps: 60 }) === 5, `${niv} : pare une victoire`);
}
ok(P.choisir("", "expert", { temps: 300 }) === 3, "expert : commence au centre");
ok([1, 4].includes(P.choisir("362", "expert", { temps: 300 })), "expert : ne laisse pas deux jetons ouverts des deux côtés", P.choisir("362", "expert", { temps: 300 }));
ok(P.choisir("0011223", "expert") === null, "partie finie : aucun coup");
let legal = true;
function duel(a, b, nb) { const v = { [a]: 0, [b]: 0, nul: 0 };
  for (let k = 0; k < nb; k++) { const q = k % 2 ? [b, a] : [a, b]; let s = ""; while (issue(s) === null) { const c = P.choisir(s, q[s.length % 2], { rnd, temps: 60 }); if (!P.jouable(s, c)) { legal = false; return v; } s += c; }
    const w = issue(s); v[w === "nul" ? "nul" : q[w]]++; } return v; }
const d1 = duel("intermediaire", "facile", 60), d2 = duel("expert", "intermediaire", 24), d3 = duel("expert", "facile", 20);
ok(d1.intermediaire >= 54, "intermédiaire bat facile", d1); ok(d2.expert >= 21, "expert bat intermédiaire, même avec 60 ms par coup", d2); ok(d3.expert === 20, "expert bat toujours facile", d3);
console.log("       ", JSON.stringify([d1, d2, d3])); ok(legal, "aucun coup interdit");
const t0 = Date.now(); P.choisir("3", "expert"); ok(Date.now() - t0 < 1300, "expert : répond en une seconde environ", Date.now() - t0);

console.log("Mémoire locale");
P.garderSolo("x", { coups: "33", niveau: "expert", moi: 1 }); ok(P.memoire("x").solo.coups === "33", "partie seul gardée");
P.enregistrerPartie("x", "expert", "gagne"); P.enregistrerPartie("x", "expert", "nul"); P.enregistrerPartie("x", "facile", "perdu");
const m = P.memoire("x"); ok(m.solo === null && m.bilans.expert.parties === 2 && m.bilans.expert.victoires === 1 && m.bilans.expert.nuls === 1 && m.bilans.facile.parties === 1 && m.bilans.facile.victoires === 0, "bilan par niveau, partie finie oubliée", m);
for (let i = 0; i < 10; i++) P.memoriserSalon("x", { code: "C" + i, titre: "T" }); P.memoriserSalon("x", { code: "C5" }); ok(P.memoire("x").salons.length === 8 && P.memoire("x").salons[0].code === "C5", "8 parties entre amis au plus, la dernière d'abord");
mem.quotidien_puissance_y = "[1"; mem.quotidien_puissance_z = JSON.stringify({ solo: { coups: "0000000", niveau: "expert", moi: 0 }, salons: 3, bilans: 4 });
ok(P.memoire("y").salons.length === 0 && P.memoire("z").solo === null, "mémoire abîmée : on repart de zéro");
console.log(echecs ? `\n${echecs} ÉCHEC(S)` : "\nTout est bon."); process.exit(echecs ? 1 : 0);
