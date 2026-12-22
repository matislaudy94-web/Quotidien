// Tests du moteur « Échecs » (echecs.js) : règles (comptes de référence, roque, prise en passant, promotion, fins de
// partie), notation, 250 robots gradués, mémoire locale.
// Lancer : node tests/test_echecs.js   (environ 1 minute)
const fs = require("fs"), path = require("path"), vm = require("vm");
const mem = {}, window = { document: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "echecs.js"), "utf8"), { window, Date, Math, localStorage: { getItem: k => mem[k] || null, setItem: (k, v) => { mem[k] = v; } } });
const E = window.QuotidienEchecs; let echecs = 0;
const ok = (c, m, d) => { console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
let g = 7; const rnd = () => { g = (g * 1103515245 + 12345) % 2147483648; return g / 2147483648; };

console.log("Règles : nombre de positions atteintes, comparé aux comptes de référence connus (perft)");
// Ces positions sont les positions d'essai classiques des programmes d'échecs : elles exercent roques, prises en passant,
// promotions, clouages et échecs à la découverte. Un seul coup mal généré fausse le compte.
[["rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", [20, 400, 8902, 197281], "position de départ"],
  ["r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1", [48, 2039, 97862], "roques et clouages"],
  ["8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1", [14, 191, 2812, 43238, 674624], "finale, prise en passant clouée"],
  ["r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1", [6, 264, 9467, 422333], "promotions"],
  ["rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8", [44, 1486, 62379], "promotion avec prise"],
  ["r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10", [46, 2079, 89890], "milieu de partie"]]
  .forEach(([fen, l, nom]) => { const r = l.map((_, i) => E.perft(fen, i + 1)); ok(r.join() === l.join(), `${nom} : ${l.join(", ")}`, r); });

console.log("Lecture d'une partie");
const L = (s) => E.lire(s);
ok(L("").n === 0 && L("").trait === 0 && L("").coups.length === 20 && L("").fen === E.DEPART && L("").cases[0] === "r" && L("").cases[60] === "K", "départ : 20 coups, les blancs en bas (case 60 = e1)");
ok(L("e2e4 e7e5").trait === 0 && L("e2e4").trait === 1 && L("e2e4").dernier.de === 52 && L("e2e4").dernier.a === 36, "les camps alternent ; le dernier coup est gardé");
ok(L("e2e5") === null && L("e7e5") === null && L("e2e4 e2e4") === null && L("x") === null && L(null) === null && L("e2e4  e7e5") === null, "coup interdit, mauvais camp, écriture inattendue : refusés");
const berger = "e2e4 e7e5 f1c4 b8c6 d1h5 g8f6 h5f7";
ok(L(berger).fin === "mat" && L(berger).gagnant === 0 && L(berger).coups.length === 0 && L(berger).echec && L(berger).roi === 4 && L(berger + " e8f7") === null, "mat du berger : les blancs gagnent, plus aucun coup");
ok(L("f2f3 e7e5 g2g4 d8h4").gagnant === 1, "mat du lion : les noirs gagnent");
ok(L(berger).san.join(" ") === "e4 e5 Fc4 Cc6 Dh5 Cf6 Dxf7#", "notation française : F, C, D, prise, mat", L(berger).san);
const roque = "e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 e1g1";
ok(L(roque).san[6] === "O-O" && L(roque).cases[62] === "K" && L(roque).cases[61] === "R" && L(roque).cases[63] === null, "petit roque : le roi et la tour bougent ensemble");
ok(!E.jouable("e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 e1e2 d7d6 e2e1 d6d5", "e1g1"), "roi déjà déplacé : plus de roque");
ok(!E.jouable("e2e4 e7e5 f1c4 f8c5 g1h3 d8h4 d2d3 h4f2", "e1g1") && L("e2e4 e7e5 f1c4 f8c5 g1h3 d8h4 d2d3 h4f2").echec, "en échec : pas de roque");
ok(!E.jouable("e2e4 b7b6 g1f3 c8a6 f1a6 b8a6 d2d3 a6b4 a2a3 b4d3 c2d3 e7e6 h2h3 d8f6 h3h4 f6f1", "e1g1"), "une case traversée est attaquée, ou la tour a été prise : pas de roque");
const passant = "e2e4 a7a6 e4e5 d7d5";
ok(E.jouable(passant, "e5d6") && L(passant + " e5d6").cases[27] === null && L(passant + " e5d6").san[4] === "exd6" && L(passant + " e5d6").prises[0].join() === "p", "prise en passant : le pion pris disparaît");
ok(!E.jouable(passant + " h2h3 h7h6", "e5d6") && / d6 /.test(L(passant).fen) && / - 0 /.test(L("e2e4").fen), "elle ne vaut qu'au coup suivant ; elle n'est notée que si un pion peut la faire");
const promo = "a2a4 b7b5 a4b5 a7a6 b5a6 c8b7 a6b7 b8c6";
ok(["b7a8q", "b7a8r", "b7a8b", "b7a8n", "b7b8q"].every(u => E.jouable(promo, u)) && !E.jouable(promo, "b7a8") && L(promo + " b7a8n").cases[0] === "N" && L(promo + " b7a8q").san[8] === "bxa8=D", "promotion : quatre pièces au choix, obligatoire");
ok(L("e2e4 e7e5 d1h5 e8e7 h5e5").echec && L("e2e4 e7e5 d1h5 e8e7 h5e5").san[4] === "Dxe5#" , "échec et mat signalés dans la notation");
ok(L("g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8").fin === "repetition" && L("g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1").fin === null && L("g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8").gagnant === "nul", "même position trois fois : nulle");
ok(E.issueFen("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1") === "pat" && E.issueFen("7k/6Q1/6K1/8/8/8/8/8 b - - 0 1") === "mat", "pat (nulle) et mat distingués");
ok(E.issueFen("8/8/4k3/8/8/3K4/8/8 w - - 0 1") === "materiel" && E.issueFen("8/8/4k3/8/8/3KN3/8/8 w - - 0 1") === "materiel" && E.issueFen("8/8/4k3/8/8/3KB3/8/8 b - - 0 1") === "materiel"
  && E.issueFen("8/8/4kb2/8/8/3KB3/8/8 w - - 0 1") === "materiel" && E.issueFen("8/8/4k1b1/8/8/3KB3/8/8 w - - 0 1") === null && E.issueFen("8/8/4k3/8/8/3KNN2/8/8 w - - 0 1") === null && E.issueFen("8/8/4k3/8/8/3KP3/8/8 w - - 0 1") === null,
  "matériel insuffisant : roi seul, une pièce mineure, fous de même couleur ; pas avec un pion, deux cavaliers ou des fous de couleurs opposées");
ok(E.issueFen("8/8/4k3/8/8/3KR3/8/8 w - - 100 80") === "cinquante" && E.issueFen("8/8/4k3/8/8/3KR3/8/8 w - - 99 80") === null, "50 coups sans prise ni coup de pion : nulle");
ok(E.roiSeul("e2e4 d7d5 e4d5 d8d5 d1g4 d5g2 g4c8", 0) === false && E.avantage(L("e2e4 d7d5 e4d5")) === 1 && E.avantage(L("e2e4 d7d5 e4d5 d8d5")) === 0, "avantage matériel compté en points");
let faux = 0, fins = {}, plus = 0;
for (let k = 0; k < 150; k++) { let s = ""; for (;;) { const e = L(s); if (!e) { faux++; break; } if (e.fin) { fins[e.fin] = (fins[e.fin] || 0) + 1; if ((e.fin === "mat") !== (e.gagnant === 0 || e.gagnant === 1) || e.san.length !== e.n) faux++; break; }
  if (e.n > 900) { plus++; break; } s += (s ? " " : "") + e.coups[Math.floor(rnd() * e.coups.length)].uci; } }
ok(!faux && !plus && Object.keys(fins).length >= 3, `150 parties au hasard : toujours une fin cohérente`, fins);

console.log("Robots");
ok(E.ROBOTS.length === 250 && E.NB_ROBOTS === 250 && new Set(E.ROBOTS.map(r => r.nom)).size === 250 && E.ROBOTS.every((r, i) => r.n === i + 1 && r.ligue === Math.floor(i / 25) && /^\p{Lu}[\p{L}]+$/u.test(r.nom)) && E.LIGUES.length === 10, "250 robots, 250 prénoms différents, 10 ligues de 25");
const R = Array.from({ length: 250 }, (_, i) => E.reglages(i + 1));
ok(R.every((r, i) => !i || (r.hasard <= R[i - 1].hasard && r.bruit <= R[i - 1].bruit && r.prof >= R[i - 1].prof && r.temps >= R[i - 1].temps && r.calme >= R[i - 1].calme)), "du niveau 1 au niveau 250, aucun réglage ne recule");
ok(R[0].hasard > 0.5 && R[0].prof === 1 && R[249].hasard === 0 && R[249].bruit === 0 && R[249].temps === 2500 && new Set(R.map(r => [r.hasard, r.bruit, r.prof, r.temps].join())).size === 250, "250 réglages tous différents : du coup au hasard à 2,5 s de calcul");
ok(E.choisir("e2e4 e7e5 f1c4 b8c6 d1h5 g8f6", 250, { temps: 150 }) === "h5f7" && E.choisir("e2e4 e7e5 f1c4 b8c6 d1h5 g8f6", 150) === "h5f7" && E.choisir("f2f3 e7e5 g2g4", 120) === "d8h4", "mat en un coup trouvé");
ok(E.choisir("e2e4 e7e5 f1c4 b8c6 d1h5", 200) !== null && L("e2e4 e7e5 f1c4 b8c6 d1h5 " + E.choisir("e2e4 e7e5 f1c4 b8c6 d1h5", 200) + " h5f7").fin !== "mat", "menace de mat en un coup parée");
ok([1, 40, 80, 120, 160, 200].every(n => { let s = "e2e4 d7d5 e4d5 d8d5 b1c3 d5e5 f1e2 e5g5"; for (let i = 0; i < 12; i++) { const c = E.choisir(s, n, { rnd }); if (!E.jouable(s, c)) return false; s += " " + c; } return true; }), "le robot joue toujours un coup permis");
ok(E.choisir("e2e4 e7e5 d1h5 b8c6 h5f7", 250) === "e8f7", "il reprend la dame qu'on lui offre");
ok(E.choisir(berger, 250) === null, "partie finie : pas de coup");
const t0 = Date.now(), c250 = E.choisir("e2e4 e7e5 g1f3 b8c6 f1b5 a7a6", 250), duree = Date.now() - t0;
ok(E.jouable("e2e4 e7e5 g1f3 b8c6 f1b5 a7a6", c250) && duree > 1200 && duree < 3200, `le robot 250 réfléchit le temps prévu (${duree} ms), pas plus`);
const t1 = Date.now(); for (const n of [1, 30, 60, 90, 120, 150, 180, 200]) E.choisir("e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4 g8f6 e1g1 f8e7 f1e1 b7b5 a4b3 d7d6 c2c3 e8g8", n);
ok(Date.now() - t1 < 4000, `les robots 1 à 200 répondent vite (${Date.now() - t1} ms pour huit coups)`);
// Des matchs entre robots : le plus fort doit l'emporter nettement. Moins de coups au hasard = pas de partie interminable.
function partie(a, b) { let s = ""; for (let i = 0; i < 400; i++) { const e = L(s); if (e.fin) return e.gagnant; const n = i % 2 ? b : a; s += (s ? " " : "") + E.choisir(s, n, Object.assign({ rnd }, n > 200 ? { temps: 40 } : {})); } return "nul"; }
function match(fort, faible, nb) { let p = 0; for (let k = 0; k < nb; k++) { const r = k % 2 ? partie(faible, fort) : partie(fort, faible); p += r === "nul" ? 0.5 : r === (k % 2 ? 1 : 0) ? 1 : 0; } return p; }
for (const [fort, faible, mini] of [[60, 1, 5], [110, 50, 5], [160, 100, 5], [210, 150, 4.5]]) { const p = match(fort, faible, 6); ok(p >= mini, `le robot ${fort} bat le robot ${faible} : ${p} sur 6`); }

console.log("Mémoire de l'appareil");
const M = () => E.memoire("p1");
ok(M().solo === null && M().salons.length === 0 && M().battus === 0 && M().record === 0 && M().aide === true && E.prochain(M()) === 1, "mémoire vide : aucun robot battu, aide aux coups allumée, premier défi : le robot 1");
E.garderSolo("p1", { coups: "e2e4 e7e5", niveau: 12, moi: 0 }); ok(M().solo.coups === "e2e4 e7e5" && M().solo.niveau === 12 && M().solo.moi === 0 && E.memoire("p2").solo === null, "la partie en cours est gardée, par profil");
E.reglerAide("p1", false); ok(M().aide === false && M().solo.niveau === 12, "l'aide aux coups se coupe, et le réglage est gardé"); E.reglerAide("p1", true); ok(M().aide === true, "et se rallume");
E.enregistrerPartie("p1", 12, "gagne"); ok(M().solo === null && M().bots[12].join() === "1,0,0" && M().battus === 1 && M().record === 12 && E.prochain(M()) === 13, "victoire : robot battu, partie rangée, défi suivant");
E.enregistrerPartie("p1", 13, "perdu"); E.enregistrerPartie("p1", 13, "nul"); ok(M().bots[13].join() === "0,1,1" && M().battus === 1 && E.prochain(M()) === 13, "défaite et nulle comptées, le robot n'est pas battu");
E.enregistrerPartie("p1", 250, "gagne"); ok(M().record === 250 && E.prochain(M()) === 1, "le plus fort battu : le défi suivant revient au premier jamais battu");
mem["quotidien_echecs_p3"] = JSON.stringify({ solo: { coups: "e2e5", niveau: 3, moi: 0 }, bots: { 999: [1, 0, 0], x: 3, 4: "a" }, salons: "non" }); ok(E.memoire("p3").solo === null && Object.keys(E.memoire("p3").bots).length === 0 && E.memoire("p3").salons.length === 0, "mémoire abîmée : ignorée sans erreur");
mem["quotidien_echecs_p4"] = JSON.stringify({ solo: { coups: "e2e4", niveau: 3, moi: 1, maj: Date.now() - 25 * 3600 * 1000 } }); ok(E.memoire("p4").solo === null, "partie laissée plus de 24 heures : abandonnée");
E.memoriserSalon("p1", { code: "ABC123", titre: "Contre Bob" }); E.memoriserSalon("p1", { code: "TTT999", titre: "Tournoi", tournoi: true }); E.memoriserSalon("p1", { code: "ABC123", titre: "Contre Bob" });
ok(M().salons.map(x => x.code).join() === "ABC123,TTT999" && M().salons[1].tournoi === true, "salons mémorisés sans doublon, le dernier ouvert en tête"); E.oublierSalon("p1", "ABC123"); ok(M().salons.length === 1, "et oubliés");

console.log(echecs ? `\n${echecs} vérification(s) en échec` : "\nTout est bon.");
process.exit(echecs ? 1 : 0);
