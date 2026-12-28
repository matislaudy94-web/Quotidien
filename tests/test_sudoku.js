// Tests unitaires du Sudoku (node tests/test_sudoku.js).
const path = require("path");
const memoire = {};
global.window = global;
global.localStorage = { getItem: k => (k in memoire ? memoire[k] : null), setItem: (k, v) => { memoire[k] = String(v); }, removeItem: k => { delete memoire[k]; } };
require(path.join(__dirname, "..", "sudoku.js"));
const S = window.QuotidienSudoku;
let ko = 0; const ok = (c, m) => { console.log((c ? "  OK   " : "  ÉCHEC ") + m); if (!c) ko++; };
// Refait ici, sans le moteur : une grille pleine est juste si chaque ligne, colonne et carré a les neuf chiffres.
const juste = (s) => { const n = (l) => new Set(l).size === 9 && !l.includes("0");
  for (let a = 0; a < 9; a++) { const L = [], C = [], K = []; for (let k = 0; k < 9; k++) { L.push(s[a * 9 + k]); C.push(s[k * 9 + a]); K.push(s[(Math.floor(a / 3) * 3 + Math.floor(k / 3)) * 9 + (a % 3) * 3 + k % 3]); } if (!n(L) || !n(C) || !n(K)) return false; } return true; };
// Compte les solutions par une méthode différente de celle du moteur (case par case, sans masques), arrêtée à 2.
function solutions(g) { const t = [...g].map(Number); let nb = 0;
  const peut = (i, d) => { for (let k = 0; k < 81; k++) if (t[k] === d && k !== i && (Math.floor(k / 9) === Math.floor(i / 9) || k % 9 === i % 9 || (Math.floor(k / 27) === Math.floor(i / 27) && Math.floor(k % 9 / 3) === Math.floor(i % 9 / 3)))) return false; return true; };
  (function f() { let ici = -1, l = null; for (let i = 0; i < 81; i++) if (!t[i]) { const c = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter(d => peut(i, d)); if (!l || c.length < l.length) { ici = i; l = c; } }
    if (ici < 0) { nb++; return; } for (const d of l) { t[ici] = d; f(); if (nb > 1) return; } t[ici] = 0; })(); return nb; }
const remplir = (P) => { const s = S.solution(P); for (let i = 0; i < 81; i++) if (P.cases[i] !== s[i]) S.poser(P, i, +s[i]); };

console.log("1. Les grilles");
for (const n of S.NIVEAUX) {
  let pire = 0; const l = Array.from({ length: 60 }, (_, k) => { const t = Date.now(), f = S.fabriquer(k * 104729 + 7, n.id); pire = Math.max(pire, Date.now() - t); return f; });
  ok(l.every(f => juste(f.solution) && [...f.grille].every((c, i) => c === "0" || c === f.solution[i])), `${n.nom} : 60 grilles, chaque solution est juste et respecte les chiffres de départ`);
  ok(l.every(f => solutions(f.grille) === 1), `${n.nom} : une seule solution à chaque fois (comptée par un autre calcul)`);
  ok(l.every(f => S.niveauDe([...f.grille].map(Number)) === n.technique), `${n.nom} : trouvable sans deviner, avec la technique du niveau (${n.technique})`);
  const d = l.map(f => 81 - f.grille.split("0").length + 1); ok(Math.max(...d) <= n.donnes + 2 && Math.min(...d) >= n.donnes - 1, `${n.nom} : de ${Math.min(...d)} à ${Math.max(...d)} chiffres au départ`);
  ok(new Set(l.map(f => f.grille)).size === 60, `${n.nom} : 60 graines, 60 grilles différentes (la plus longue à fabriquer : ${pire} ms)`);
}
ok(S.fabriquer(42, "difficile").grille === S.fabriquer(42, "difficile").grille, "même graine, même grille");

console.log("2. Le sudoku du jour");
const j1 = S.duJour("2026-12-28"), j2 = S.duJour("2026-12-29"), dim = S.duJour("2027-01-03");
ok(j1.numero === 1 && j2.numero === 2 && dim.numero === 7, "28/12/2026 : n° 1 ; 29/12 : n° 2 ; 3/01/2027 : n° 7");
ok(j1.niveau === "moyen" && dim.niveau === "difficile" && S.duJour("2027-01-04").niveau === "moyen", "moyen tous les jours, difficile le dimanche");
// Figées : si ces deux lignes changent, le générateur a changé et deux versions du site n'ont plus la même grille du jour.
const F = [["2026-12-28", "508000013400005900000002075000030701050709060109020000810900000006400007740000109"], ["2027-01-03", "030020080008050017600400200160000000050304060000000074006002008810040900090010040"]];
F.forEach(([iso, g]) => ok(S.fabriquer(S.duJour(iso).graine, S.duJour(iso).niveau).grille === g, `grille du ${iso} inchangée`));
const an = Array.from({ length: 365 }, (_, k) => S.duJour(new Date(Date.UTC(2026, 11, 28 + k)).toISOString().slice(0, 10)));
ok(new Set(an.map(x => x.graine)).size === 365 && an.every((x, k) => x.numero === k + 1), "une année entière : 365 graines différentes, numéros à la suite (changements d'heure compris)");
ok(!/\.sort\(/.test(require("fs").readFileSync(path.join(__dirname, "..", "sudoku.js"), "utf8").replace(/\/\/.*$/gm, "")), "aucun tri au hasard dans le moteur (il donnerait une autre grille sur un autre navigateur)");

console.log("3. Jouer");
let P = S.nouvellePartie("libre", { niveau: "facile", graine: 5 }), sol = S.solution(P);
const vides = [...P.grille].map((c, i) => c === "0" ? i : -1).filter(i => i >= 0), depart = P.grille.search(/[1-9]/), a = vides[0];
ok(!S.poser(P, depart, 5) && !S.poser(P, depart, 0) && !S.noter(P, depart, 5) && P.cases === P.grille, "un chiffre de départ ne change jamais");
ok(S.poser(P, a, 3) && P.cases[a] === "3" && S.poser(P, a, 3) && P.cases[a] === "0", "un chiffre s'écrit ; le même une seconde fois l'efface");
const v = vides.find(i => i !== a && S.VOISINES[a].includes(i)), loin = vides.find(i => i !== a && !S.VOISINES[a].includes(i));
S.noter(P, v, 4); S.noter(P, v, 7); S.noter(P, loin, 4); S.noter(P, a, 2); S.poser(P, a, 4);
ok(P.notes[v] === 1 << 7 && P.notes[loin] === 1 << 4 && P.notes[a] === 0, "écrire un 4 efface les notes 4 de la ligne, de la colonne et du carré, pas celles d'ailleurs");
ok(!S.noter(P, a, 5) && S.poser(P, a, 0) && P.cases[a] === "0" && S.poser(P, v, 0) && P.notes[v] === 0 && !S.poser(P, v, 0), "pas de note sur un chiffre ; effacer retire le chiffre, puis les notes, puis ne fait plus rien");
const autre = S.VOISINES[a].find(i => P.cases[i] !== "0"); S.poser(P, a, +P.cases[autre]);
ok(S.conflits(P).has(a) && S.conflits(P).has(autre) && S.conflits(S.nouvellePartie("libre", { niveau: "moyen", graine: 9 })).size === 0, "un chiffre en double est repéré, des deux côtés ; aucune grille neuve n'en a");
ok(S.erreurs(P).join() === String(a) && (S.poser(P, a, +sol[a]), S.erreurs(P).length === 0), "« Vérifier » trouve la case fausse, et rien quand tout est juste");

console.log("4. L'indice");
P = S.nouvellePartie("libre", { niveau: "difficile", graine: 77 }); sol = S.solution(P);
const c0 = P.cases.indexOf("0"); ok(S.indice(P, c0) === c0 && P.cases[c0] === sol[c0] && P.indices === 1, "remplit la case choisie avec le bon chiffre");
const c1 = P.cases.indexOf("0"); S.poser(P, c1, +sol[c1] % 9 + 1); ok(S.indice(P, c1) === c1 && P.cases[c1] === sol[c1], "corrige la case choisie si elle est fausse");
const c2 = S.indice(P, c1); ok(c2 >= 0 && c2 !== c1 && P.cases[c2] === sol[c2], "case choisie déjà juste : il en remplit une autre");
let n = 0; while (S.indice(P, -1) >= 0) n++; ok(S.reussie(P) && n > 40 && P.indices === n + 3, "des indices jusqu'au bout donnent la solution, et tous sont comptés");

console.log("5. Finir, série et records");
const jouer = (iso, ms, aide) => { const Q = S.nouvellePartie("jour", S.duJour(iso)); Q.temps = ms; remplir(Q); if (aide) Q.verifs = 1; return S.terminer("A", Q); };
let r = jouer("2026-12-28", 300000); ok(r.nouveauRecord && r.ancien === null && r.etat.serie === 1 && r.etat.niveaux.moyen.record === 300, "premier sudoku du jour : série 1, premier record (5 min)");
r = jouer("2026-12-29", 200000, true); ok(!r.nouveauRecord && r.etat.serie === 2 && r.etat.niveaux.moyen.record === 300 && r.etat.niveaux.moyen.finies === 2 && r.etat.niveaux.moyen.sansAide === 1, "avec une aide : la série avance, le record ne bouge pas");
r = jouer("2026-12-30", 240000); ok(r.nouveauRecord && r.ancien === 300 && r.etat.niveaux.moyen.record === 240 && r.etat.serie === 3, "plus vite et sans aide : nouveau record");
ok(S.serieActuelle(S.lire("A"), "2026-12-31") === 3 && S.serieActuelle(S.lire("A"), "2027-01-01") === 0, "la série tient jusqu'au lendemain, puis se perd");
r = jouer("2027-01-02", 999000); ok(r.etat.serie === 1 && r.etat.record === 3 && r.etat.jours === 4, "un jour manqué : la série repart à 1, son record reste à 3");
const relu = S.partieDuJour("A", "2027-01-02"); ok(relu.fini && S.terminer("A", relu).deja && S.lire("A").jours === 4 && S.partieDuJour("A", "2027-01-03") === null, "une grille finie n'est comptée qu'une fois ; elle ne sert plus le lendemain");
const pasFini = S.nouvellePartie("libre", { niveau: "facile", graine: 1 }); S.terminer("B", pasFini); ok(!pasFini.fini && S.lire("B").niveaux.facile.finies === 0, "une grille incomplète ne peut pas être finie");
ok(S.lire("A").dernieres.length === 4, "les derniers résultats sont gardés");

console.log("6. Mémoire");
P = S.nouvellePartie("libre", { niveau: "moyen", graine: 3 }); S.poser(P, P.cases.indexOf("0"), 1); P.temps = 65000; S.garder("C", P);
ok(JSON.stringify(S.libreEnCours("C")) === JSON.stringify(P), "une grille libre quittée se retrouve à l'identique (chiffres, notes, temps)");
const e = JSON.parse(memoire.quotidien_sudoku_C); e.libre.maj = Date.now() - S.DELAI_LIBRE_MS - 1000; memoire.quotidien_sudoku_C = JSON.stringify(e); ok(S.libreEnCours("C") === null && S.lire("C").libre === null, "après 24 heures, elle est abandonnée");
S.garder("C", P); S.oublierLibre("C"); ok(S.libreEnCours("C") === null, "elle peut être supprimée");
const abimees = ["{", "[]", "12", '"x"', '{"jour":5,"libre":{"type":"libre"},"niveaux":"x","dernieres":{}}', JSON.stringify({ libre: Object.assign({}, P, { grille: "0".repeat(81), cases: "0".repeat(81) }) }), JSON.stringify({ libre: Object.assign({}, P, { cases: "<b>" }) }), JSON.stringify({ libre: Object.assign({}, P, { notes: ["<b>"] }) })];
ok(abimees.every(t => { memoire.quotidien_sudoku_D = t; const x = S.lire("D"); return x.libre === null && x.jour === null && x.niveaux.moyen.finies === 0 && x.dernieres.length === 0; }), "mémoire abîmée ou grille impossible : on repart de zéro, sans erreur");

console.log("7. Textes");
ok(S.duree(48) === "48 s" && S.duree(245) === "4 min 05" && S.duree(3720) === "1 h 02 min" && S.chrono(245900) === "4:05" && S.chrono(3729000) === "1:02:09", "durées : 48 s, 4 min 05, 1 h 02 min ; chrono : 4:05, 1:02:09");
const pj = S.partieDuJour("A", "2027-01-02"), tp = S.textePartage(pj); ok(tp === "QUOTIDIEN · Sudoku du jour n° 6 (moyen) : 16 min 39 · sans aide" && !/\d{5}/.test(tp), "résultat partagé : temps et aide, jamais la grille → " + tp);
ok(S.texteAide({ indices: 2, verifs: 1 }) === "2 indices, 1 vérification", "aides écrites en toutes lettres");

console.log(ko ? `\n${ko} ÉCHEC(S)` : "\nTous les tests du sudoku passent"); process.exit(ko ? 1 : 0);
