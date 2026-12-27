// Tests du moteur « Bataille navale » (navale.js) : flotte, tirs, robot à trois niveaux, mémoire locale.
// Lancer : node tests/test_navale.js
const fs = require("fs"), path = require("path"), vm = require("vm");
const mem = {}, window = { document: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "navale.js"), "utf8"), { window, Date, Math, localStorage: { getItem: k => mem[k] || null, setItem: (k, v) => { mem[k] = v; } } });
const N = window.QuotidienNavale; let echecs = 0;
const ok = (c, m, d) => { console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
// Hasard reproductible (mulberry32) : les mêmes parties à chaque lancement.
let g = 20261222; const rnd = () => { g = (g + 0x6D2B79F5) | 0; let t = Math.imul(g ^ (g >>> 15), 1 | g); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const code = (nom) => "" + "ABCDEFGHIJ".indexOf(nom[0]) + (Number(nom.slice(1)) - 1), tirs = (...noms) => noms.map(code).join("");

console.log("Grille et flotte");
ok(N.COTE === 10 && N.CASES === 100 && N.NAVIRES.map(n => n.t).join() === "5,4,3,3,2" && N.NAVIRES.reduce((s, n) => s + n.t, 0) === 17, "grille de 10 × 10, cinq navires de 5, 4, 3, 3 et 2 cases (17 cases)");
ok(N.nomCase(0) === "A1" && N.nomCase(9) === "J1" && N.nomCase(90) === "A10" && N.nomCase(99) === "J10" && N.codeCase(34) === "43" && N.nomCase(34) === "E4", "cases nommées de A1 à J10");
ok(N.casesNavire("00h", 5).join() === "0,1,2,3,4" && N.casesNavire("00v", 3).join() === "0,10,20" && N.casesNavire("60h", 5) === null && N.casesNavire("50h", 5).join() === "5,6,7,8,9" && N.casesNavire("07v", 4) === null && N.casesNavire("0xh", 2) === null,
  "un navire tient dans la grille, à l'horizontale ou à la verticale");
// Flotte de référence :        porte-avions A1→E1, croiseur A3→D3, contre-torpilleurs A5→C5 et A7→C7, torpilleur A9→B9
const F1 = "00h02h04h06h08h", F2 = "90v70v50v30v10v";
ok(!!N.lireFlotte(F1) && !!N.lireFlotte(F2) && N.lireFlotte(F1).grille.filter(x => x >= 0).length === 17, "flotte valable : 17 cases occupées");
ok(N.lireFlotte("00h00v04h06h08h") === null, "deux navires qui se chevauchent : refusé");
ok(N.lireFlotte("00h01h04h06h08h") === null, "deux navires côte à côte : refusé");
ok(N.lireFlotte("00h51h04h06h08h") === null && !!N.lireFlotte("00h61h04h06h08h"), "deux navires qui se touchent par un coin : refusé ; une case d'écart : accepté");
ok(N.lireFlotte("00h02h04h06h") === null && N.lireFlotte("00h02h04h06h08h08h") === null && N.lireFlotte(null) === null && N.lireFlotte("00h02h04h06h98h") === null, "flotte incomplète, trop longue ou hors grille : refusée");
ok(!!N.lirePlacement(["00h", null, null, null, null]) && N.lirePlacement(["00h", "01h", null, null, null]) === null, "placement en cours : mêmes règles, navire par navire");
let mauvaises = 0; const vues = new Set();
for (let k = 0; k < 3000; k++) { const f = N.flotteAleatoire(rnd); vues.add(f); if (!N.lireFlotte(f)) mauvaises++; }
ok(!mauvaises && vues.size > 2990, `3 000 flottes au hasard : toutes valables, ${vues.size} différentes`);

console.log("Tirs");
const s1 = N.subir(F1, [0, 1, 50, 2, 3, 4]);
ok(s1.res === "ttettc" && s1.coules.length === 1 && s1.coules[0].i === 0 && s1.coules[0].pos === "00h" && !s1.perdu, "à l'eau, touché, puis touché-coulé à la dernière case du navire", s1);
ok(N.subir(F1, [0, 0]) === null && N.subir(F1, [100]) === null && N.subir(F1, [-1]) === null && N.subir(F1, [1.5]) === null, "même case visée deux fois, case hors grille : refusées");
const toutF1 = N.lireFlotte(F1).navires.flatMap(n => n.cases), toutF2 = N.lireFlotte(F2).navires.flatMap(n => n.cases);
ok(N.subir(F1, toutF1).perdu && N.subir(F1, toutF1).coules.length === 5 && N.subir(F1, toutF1.concat([99])) === null, "17 touches : flotte coulée, plus aucun tir ensuite");
ok(N.casesTirs(tirs("A1", "J10", "B1", "A10"), "01010", 0).join() === "0,1" && N.casesTirs(tirs("A1", "J10", "B1", "A10"), "00110", 1).join() === "1,90", "« camps » dit qui a tiré chaque case");
ok(N.suivant(0, "t") === 0 && N.suivant(0, "c") === 0 && N.suivant(0, "e") === 1 && N.suivant(1, "t") === 1 && N.suivant(1, "e") === 0 && N.auTour("0") === 0 && N.auTour("0011") === 1, "touché ou coulé : on tire encore ; à l'eau : à l'autre");
ok(N.alternance("") === "0" && N.alternance("001122") === "0101", "parties d'avant la règle : un tir chacun");
// Une partie : chaque tir est joué par le camp dont c'est le tour ; camps se construit comme dans l'écran et la base.
const derouler = (f0, f1, cases) => { let t = "", c = "0"; for (const x of cases) { const camp = N.auTour(c); t += N.codeCase(x); c += N.suivant(camp, N.subir(camp ? f0 : f1, N.casesTirs(t, c, camp)).res.slice(-1)); } return [t, c]; };
// Partie entière : le camp 0 tire à l'eau, le camp 1 aussi, puis le camp 0 coule tout en 17 tirs à la suite.
const eauF1 = Array.from({ length: 100 }, (_, x) => x).filter(x => N.lireFlotte(F1).grille[x] < 0);
const eauF2 = Array.from({ length: 100 }, (_, x) => x).filter(x => N.lireFlotte(F2).grille[x] < 0);
const [partie, campsP] = derouler(F1, F2, [eauF2[0], eauF1[0], ...toutF2]), e1 = N.lire(F1, F2, partie, campsP);
ok(campsP.startsWith("01" + "0".repeat(17)) && e1 && e1.gagnant === 0 && e1.n === 19 && e1.res[0].endsWith("c") && e1.coules[0].length === 5 && e1.res[1] === "e", "le premier qui coule toute la flotte adverse gagne", e1 && e1.gagnant);
ok(N.lire(F1, F2, partie + "00", campsP + "0") === null, "aucun tir après la fin");
ok(N.lire(F1, F2, "", "0").camp === 0 && N.lire(F1, F2, "00", "01").camp === 1 && N.lire(F1, F2, "0000", "010").n === 2 && N.lire(F1, F2, "000011", "0101") && N.lire(F1, F2, "00" + "11" + "00", "0101") === null, "le même camp ne vise jamais deux fois la même case ; l'autre camp peut viser la même");
ok(N.lire(F1, F2, "0", "0") === null && N.lire(F1, F2, "0a", "01") === null && N.lire("x", F2, "", "0") === null && N.lire(F1, F2, null, "0") === null, "tir mal écrit, flotte non valable : refusés");
ok(N.lire(F1, F2, "00", "0") === null && N.lire(F1, F2, "00", "02") === null && N.lire(F1, F2, "", "1") === null && N.lire(F1, F2, "") === null, "« camps » absent, trop court ou mal écrit : refusé");
const k1 = N.connaissance([0, 1, 2, 3, 4, 50], "ttttce", [{ i: 0, pos: "00h" }]);
ok(k1.etats[0] === 3 && k1.etats[4] === 3 && k1.etats[50] === 1 && k1.etats[10] === 4 && k1.etats[15] === 4 && k1.etats[5] === 4 && k1.etats[16] === 0 && k1.restants.join() === "4,3,3,2", "navire coulé : les cases qui le touchent sont de l'eau, il sort de la liste des navires à trouver", k1.restants);

console.log("Robot");
const jouer = (f, niveau) => { const cases = []; let s = N.subir(f, cases);
  while (!s.perdu) { const x = N.choisir(N.connaissance(cases, s.res, s.coules), niveau, { rnd }); if (x == null || cases.includes(x)) return null; cases.push(x); s = N.subir(f, cases); if (!s) return null; }
  return cases; };
const moyennes = {}; let illegal = false, autour = 0;
for (const niv of ["facile", "intermediaire", "expert"]) {
  let total = 0; const nb = niv === "expert" ? 150 : 300;
  for (let k = 0; k < nb; k++) { const f = N.flotteAleatoire(rnd), cs = jouer(f, niv); if (!cs) { illegal = true; break; } total += cs.length;
    if (niv !== "facile") { const F = N.lireFlotte(f), dessus = new Set(F.navires.flatMap(n => n.cases)); let coules = [];   // jamais de tir contre un navire déjà coulé
      cs.forEach((x, i) => { if (!dessus.has(x) && coules.some(n => n.cases.some(c => N.VOISINES[c].includes(x)))) autour++; const s = N.subir(f, cs.slice(0, i + 1)); coules = s.coules.map(c => F.navires[c.i]); }); } }
  moyennes[niv] = Math.round(total / nb * 10) / 10;
}
ok(!illegal, "aucun tir interdit, et chaque partie va jusqu'au bout");
ok(moyennes.expert < moyennes.intermediaire - 5 && moyennes.intermediaire < moyennes.facile - 8, "nombre moyen de tirs pour tout couler : expert < intermédiaire < facile", moyennes);
console.log("       ", JSON.stringify(moyennes));
ok(moyennes.expert < 42 && moyennes.intermediaire > 45 && moyennes.intermediaire < 54 && moyennes.facile > 58, "expert sous 42 tirs en moyenne, intermédiaire entre 45 et 54, facile au-dessus de 58", moyennes);
ok(autour === 0, "intermédiaire et expert ne tirent jamais sur une case qui touche un navire coulé", autour);
ok([10, 12, 21].includes(N.choisir(N.connaissance([0, 1, 11], "eet", []), "intermediaire", { rnd })) && [10, 12, 21].includes(N.choisir(N.connaissance([0, 1, 11], "eet", []), "expert", { rnd })), "intermédiaire et expert : après une touche, ils visent une case voisine encore inconnue");
ok(N.choisir(N.connaissance([0, 11, 12, 10], "ette", []), "expert", { rnd }) === 13, "expert : deux touches alignées, une extrémité fermée : il vise l'autre");
ok(N.choisir(N.connaissance([0, 11, 12, 10], "ette", []), "intermediaire", { rnd }) === 13, "intermédiaire : même situation, même réponse");
ok(N.choisir(N.connaissance(toutF1, "t".repeat(17), N.subir(F1, toutF1).coules), "expert") === null, "tout est coulé : aucun tir");
function duel(a, b, nb) { const v = { [a]: 0, [b]: 0 };
  for (let k = 0; k < nb; k++) { const q = k % 2 ? [b, a] : [a, b], f = [N.flotteAleatoire(rnd), N.flotteAleatoire(rnd)]; let t = "", c = "0", e = N.lire(f[0], f[1], t, c);
    while (e.gagnant === null) { const x = N.choisir(N.connaissance(e.cases[e.camp], e.res[e.camp], e.coules[e.camp]), q[e.camp], { rnd }); t += N.codeCase(x); c += N.suivant(e.camp, N.subir(f[1 - e.camp], N.casesTirs(t, c, e.camp)).res.slice(-1)); e = N.lire(f[0], f[1], t, c); if (!e) { illegal = true; return v; } }
    v[q[e.gagnant]]++; } return v; }
const d1 = duel("intermediaire", "facile", 100), d2 = duel("expert", "intermediaire", 100), d3 = duel("expert", "facile", 60);
ok(d1.intermediaire >= 65, "intermédiaire bat le plus souvent facile", d1); ok(d2.expert >= 70, "expert bat le plus souvent intermédiaire", d2); ok(d3.expert >= 53, "expert bat presque toujours facile", d3);
console.log("       ", JSON.stringify([d1, d2, d3])); ok(!illegal, "duels de robots : aucun coup interdit");
const t0 = Date.now(); for (let k = 0; k < 20; k++) N.choisir(N.connaissance([], "", []), "expert"); ok(Date.now() - t0 < 600, "expert : répond en quelques millisecondes", Date.now() - t0);

console.log("Mémoire locale");
N.garderSolo("x", { flotte: F1, robot: F2, tirs: "0011", camps: "001", niveau: "expert", moi: 1 }); ok(N.memoire("x").solo.tirs === "0011" && N.memoire("x").solo.camps === "001" && N.memoire("x").solo.moi === 1, "partie seul gardée, avec qui a tiré");
mem.quotidien_navale_u = JSON.stringify({ solo: { flotte: F1, robot: F2, tirs: "0011", niveau: "expert", moi: 1, maj: Date.now() } }); ok(N.memoire("u").solo && N.memoire("u").solo.camps === "010", "partie commencée avant la règle : reprise, un tir chacun jusque-là", N.memoire("u").solo);
N.enregistrerPartie("x", "expert", "gagne"); N.enregistrerPartie("x", "expert", "perdu"); N.enregistrerPartie("x", "facile", "perdu");
const m = N.memoire("x"); ok(m.solo === null && m.bilans.expert.parties === 2 && m.bilans.expert.victoires === 1 && m.bilans.facile.parties === 1 && m.bilans.facile.victoires === 0, "bilan par niveau, partie finie oubliée", m);
for (let i = 0; i < 10; i++) N.memoriserSalon("x", { code: "C" + i, titre: "T" }); N.memoriserSalon("x", { code: "C5" }); ok(N.memoire("x").salons.length === 8 && N.memoire("x").salons[0].code === "C5", "8 parties entre amis au plus, la dernière d'abord");
N.oublierSalon("x", "C5"); ok(N.memoire("x").salons.length === 7 && !N.memoire("x").salons.some(s => s.code === "C5"), "duel oublié");
mem.quotidien_navale_y = "[1"; mem.quotidien_navale_z = JSON.stringify({ solo: { flotte: F1, robot: "00h01h04h06h08h", tirs: "", niveau: "expert", moi: 0 }, salons: 3, bilans: 4 });
mem.quotidien_navale_w = JSON.stringify({ solo: { flotte: F1, robot: F2, tirs: partie, camps: campsP, niveau: "expert", moi: 0 } });
ok(N.memoire("y").salons.length === 0 && N.memoire("z").solo === null && N.memoire("w").solo === null, "mémoire abîmée, flotte non valable ou partie déjà finie : on repart de zéro");
mem.quotidien_navale_v = JSON.stringify({ solo: { flotte: F1, robot: F2, tirs: "", niveau: "facile", moi: 0, maj: Date.now() - 25 * 3600 * 1000 } });
ok(N.memoire("v").solo === null, "partie contre le robot laissée plus de 24 heures : abandonnée");
console.log(echecs ? `\n${echecs} ÉCHEC(S)` : "\nTout est bon."); process.exit(echecs ? 1 : 0);
