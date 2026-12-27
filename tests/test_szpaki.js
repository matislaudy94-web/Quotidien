// SZPAKI (le jeu du 11) : le moteur (szpaki.js) sans navigateur. Les 30 situations demandées par le fondateur
// (combinaisons, figures, distribution, rotation, récupération finale, scores), puis les coups refusés, les parties
// entières à 2, 3 et 4 joueurs, les robots (coups toujours permis, rien de caché dans ce qu'ils voient, niveaux rangés
// par force) et la mémoire de l'appareil.
// Lancer : node tests/test_szpaki.js
const fs = require("fs"), path = require("path"), vm = require("vm");
let echecs = 0, total = 0;
const ok = (c, m, d) => { total++; console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
const stock = {}; let heure = null;
const w = {}; vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "szpaki.js"), "utf8"), vm.createContext({ window: w, localStorage: { getItem: (k) => k in stock ? stock[k] : null, setItem: (k, v) => { stock[k] = String(v); } },
  Date: Object.assign(function () { return new Date(); }, { now: () => heure == null ? Date.now() : heure }), JSON, Math, Array, Number, Object, Set }));
const S = w.QuotidienSzpaki;
let g = 11; const rnd = () => { g = (g * 1103515245 + 12345) % 2147483648; return g / 2147483648; };
// Une carte s'écrit valeur + couleur : "6c" (6 de cœur), "Vp" (valet de pique), "10k" (10 de carreau), "At" (as de trèfle).
const VAL = { A: 1, V: 11, D: 12, R: 13 }, COUL = { p: 0, c: 1, k: 2, t: 3 };
const C = (s) => S.carte(VAL[s.slice(0, -1)] || Number(s.slice(0, -1)), COUL[s.slice(-1)]);
const L = (s) => s ? s.split(" ").map(C) : [];
const N = (c) => (["", "A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "V", "D", "R"][S.valeur(c)]) + "pckt"[S.couleur(c)];
const noms = (l) => l.slice().sort((a, b) => a - b).map(N).join(" ");
const opts = (centre, c) => S.options(L(centre), C(c)).map(noms);
// Un paquet arrangé : le centre, puis la main de chaque joueur (en partant de celui qui commence), puis le reste.
const arrange = (centre, mains, suite) => { const debut = L(centre).concat(...mains.map(L), L(suite || "")); return debut.concat(S.paquet().filter(c => !debut.includes(c))); };
const partie = (nb, centre, mains, premier, suite) => S.nouvelle({ nb, premier: premier || 0, paquet: arrange(centre, mains, suite) });
const entier = (E) => { const t = E.pioche.concat(E.centre, ...E.mains, ...E.prises); return t.length === 52 && new Set(t).size === 52; };
// Une partie jouée jusqu'au bout par des robots (niveaux : un par joueur).
function jouerPartie(nb, niveaux, alea, limite) {
  const E = S.nouvelle({ nb, alea }); let manches = 0, tours = 0;
  for (;;) {
    while (E.phase === "jeu") { const j = E.tour, c = S.conseil(S.vue(E, j), niveaux[j], alea); if (!c || !S.jouer(E, c.carte, c.prise)) return { erreur: "coup refusé", E, c }; if (!entier(E)) return { erreur: "carte perdue", E }; tours++; }
    manches++;
    if (E.phase === "fin" || manches >= (limite || 400)) return { E, manches, tours };
    S.mancheSuivante(E, alea);
  }
}

console.log("Les cartes");
ok(S.paquet().length === 52 && new Set(S.paquet()).size === 52 && [0, 1, 2, 3].every(k => S.paquet().filter(c => S.couleur(c) === k).length === 13) && [1, 5, 10, 11, 12, 13].every(v => S.paquet().filter(c => S.valeur(c) === v).length === 4),
  "52 cartes : 13 piques, 13 cœurs, 13 carreaux, 13 trèfles ; quatre cartes de chaque valeur");
ok(S.valeur(C("Ap")) === 1 && S.valeur(C("10t")) === 10 && S.valeur(C("Vc")) === 11 && S.valeur(C("Dk")) === 12 && S.valeur(C("Rt")) === 13 && !S.estFigure(C("10c")) && S.estFigure(C("Vc")) && C("2p") === S.DEUX_PIQUE && C("10k") === S.DIX_CARREAU && S.nomCarte(C("2p")) === "2 de pique" && S.nomCarte(C("Dt")) === "Dame de trèfle",
  "As = 1, 2 à 10 à leur valeur ; Valet, Dame, Roi sont des figures ; le 2 de pique et le 10 de carreau sont repérés");
const m1 = S.melanger(S.paquet(), rnd), m2 = S.melanger(S.paquet(), rnd);
ok(new Set(m1).size === 52 && m1.join() !== S.paquet().join() && m1.join() !== m2.join(), "mélanger garde les 52 cartes et change leur ordre");

console.log("Combinaisons (tests 1 à 6)");
ok(opts("5p Rc 9t 2k", "6c").join("|") === "5p", "1. un 6 récupère un 5", opts("5p Rc 9t 2k", "6c"));
ok(opts("5p Rc 9t 3k", "2c").join("|") === "9t", "2. un 2 récupère un 9", opts("5p Rc 9t 3k", "2c"));
ok(opts("5p 3t Rc 9k", "3c").join("|") === "5p 3t", "3. un 3 récupère un 5 et un 3", opts("5p 3t Rc 9k", "3c"));
ok(opts("2p 3t 5k", "Ac").join("|") === "2p 5k 3t" && opts("2p 5k", "4c").join("|") === "2p 5k", "un As récupère 2 + 3 + 5 ; un 4 récupère 2 + 5", opts("2p 3t 5k", "Ac"));
let E = partie(2, "5p 4t Rc 9k", ["6c 2c 3c 7c", "Ap Ac Ak At"]);
ok(S.jouer(E, C("6c"), L("4t")) === null && S.jouer(E, C("6c"), L("5p 4t")) === null && S.jouer(E, C("6c"), L("9k")) === null && S.jouer(E, C("6c"), L("Rc")) === null && E.mains[0].length === 4 && E.centre.length === 4 && E.tour === 0,
  "4. une combinaison qui ne fait pas 11 est refusée (6 + 4, 6 + 5 + 4, 6 + 9, 6 + un Roi), et rien ne bouge");
ok(opts("5p 3t 2k Ac", "6c").join("|") === "5p|2k 3t", "5. un 6 devant 5, 3, 2 et 1 : deux combinaisons, le joueur choisit (le 5, ou le 3 et le 2)", opts("5p 3t 2k Ac", "6c"));
E = partie(2, "5p 3t 2k Ac", ["6c 7c 8c 9c", "Ap 2c Ak At"]);
ok(S.jouer(E, C("6c")) === null && S.jouer(E, C("6c"), []) === null, "… sans dire laquelle, le coup est refusé ; poser la carte en renonçant à la prise aussi");
let r = S.jouer(E, C("6c"), L("3t 2k"));
ok(r && r.genre === "onze" && noms(r.prise) === noms(L("3t 2k")) && noms(E.centre) === noms(L("5p Ac")) && noms(E.prises[0]) === noms(L("6c 3t 2k")) && E.tour === 1,
  "… il prend le 3 et le 2 : le 5 et l'As restent au centre, les trois cartes vont dans son tas", { centre: noms(E.centre), prises: noms(E.prises[0]) });
E = partie(2, "5p 3t Rc 9k", ["10c 7c 8c 9c", "Ap 2c Ak At"]);
ok(opts("5p 3t Rc 9k", "10c").length === 0 && S.jouer(E, C("10c"), L("5p")) === null, "6. un 10 sans As au centre ne prend rien (et une prise inventée est refusée)");
r = S.jouer(E, C("10c"));
ok(r && r.genre === "pose" && !r.prise.length && E.centre.includes(C("10c")) && E.centre.length === 5 && !E.prises[0].length && E.dernier === null && E.tour === 1, "… la carte est posée au centre, face visible, et le tour passe");
ok(opts("5p 5c 6k Ap At", "5k").slice().sort().join("|") === ["6k", "Ap 5p", "5p At", "Ap 5c", "5c At"].sort().join("|"),
  "toutes les façons de faire 11 sont trouvées (un 5 devant 5, 5, 6, As, As : cinq prises)", opts("5p 5c 6k Ap At", "5k"));
ok(S.options(L("5p 5c 6k Ap At"), C("5k")).every(o => o.reduce((s, c) => s + S.valeur(c), 5) === 11) && opts("Vp Dc Rk", "5c").length === 0 && opts("10p", "Ac").join() === "10p" && opts("10p Ap", "10c").join() === "Ap",
  "chaque prise fait exactement 11 avec la carte jouée ; les figures n'entrent jamais dans une somme");

console.log("Figures (tests 7 à 11)");
ok(opts("Ap 5c 10k Dt Rc", "Vp").join("|") === "Ap 5c 10k", "7. un Valet sans autre Valet au centre récupère toutes les cartes de l'As au 10 (ni la Dame ni le Roi)", opts("Ap 5c 10k Dt Rc", "Vp"));
E = partie(2, "Ap 5c 10k Dt", ["Vp 7c 8c 9c", "Ac 2c Ak At"]); r = S.jouer(E, C("Vp"));
ok(r && r.genre === "valet" && r.prise.length === 3 && noms(E.centre) === "Dt" && E.prises[0].length === 4 && E.dernier === 0, "… en une seule prise : le Valet et les trois cartes vont dans son tas, la Dame reste");
ok(opts("Ap 5c Vk Dt", "Vp").join("|") === "Vk" && opts("Ap Vc Vk Dt", "Vp").join("|") === "Vc Vk", "8. avec un Valet déjà au centre, le Valet ne récupère que le ou les Valets", opts("Ap 5c Vk Dt", "Vp"));
E = partie(2, "Ap 5c Vk Dt", ["Vp 7c 8c 9c", "Ac 2c Ak At"]);
ok(S.jouer(E, C("Vp"), L("Ap 5c")) === null && S.jouer(E, C("Vp"), L("Ap 5c Vk")) === null && (r = S.jouer(E, C("Vp"), L("Vk"))) && r.genre === "valets" && noms(E.centre) === noms(L("Ap 5c Dt")), "… il ne peut plus prendre les cartes de l'As au 10");
ok(opts("Dp Dc 5k Vt Rc", "Dt").join("|") === "Dp|Dc" && opts("5k Vt Rc", "Dt").length === 0, "9. une Dame récupère une seule Dame, au choix s'il y en a deux", opts("Dp Dc 5k Vt Rc", "Dt"));
ok(opts("Rp 5k Vt Dc", "Rt").join("|") === "Rp" && opts("Rp Rc 5k", "Rt").join("|") === "Rp|Rc" && opts("5k Vt Dc", "Rt").length === 0, "10. un Roi récupère un seul Roi, au choix s'il y en a deux", opts("Rp 5k Vt Dc", "Rt"));
E = partie(2, "Dp Rc Vk 5t", ["Dc 7c 8c 9c", "Ac 2c Ak At"]);
ok(S.jouer(E, C("Dc"), L("Rc")) === null && S.jouer(E, C("Dc"), L("Dp 5t")) === null && (r = S.jouer(E, C("Dc"), L("Dp"))) && r.genre === "dames", "… une Dame ne prend ni Roi, ni Valet, ni carte de l'As au 10");
E = partie(2, "Dp Dc 5k Vt", ["Dt 7c 8c 9c", "Ac 2c Ak At"]);
ok(S.jouer(E, C("Dt")) === null && S.jouer(E, C("Dt"), L("Dp Dc")) === null && (r = S.jouer(E, C("Dt"), L("Dc"))) && r.prise.length === 1 && E.prises[0].length === 2 && noms(E.centre) === noms(L("Dp 5k Vt")), "deux Dames au centre : la mienne en prend une (2 cartes dans mon tas), l'autre reste", noms(E.centre));
E = partie(2, "Dp Rc 5k 6t", ["Vp Rt 8c 9c", "Vc Dc Ak At"], 0);
ok(opts("Dp Rc", "Vp").length === 0 && opts("5k 6t", "Dc").length === 0 && opts("Dp 5k", "Rt").length === 0, "11. une figure sans cible ne prend rien (Valet devant des figures seules, Dame sans Dame, Roi sans Roi)");
E = partie(2, "Dp Rc Dk Rt", ["Vp 7c 8c 9c", "Ac 2c Ak At"]); r = S.jouer(E, C("Vp"));
ok(r && r.genre === "pose" && E.centre.length === 5 && E.centre.includes(C("Vp")) && E.tour === 1, "… elle est posée sur la table et le tour se termine");

console.log("Distribution (tests 12 à 16)");
[2, 3, 4].forEach(nb => { const e = S.nouvelle({ nb, alea: rnd });
  ok(e.mains.length === nb && e.mains.every(m => m.length === 4) && e.centre.length === 4 && e.pioche.length === 48 - 4 * nb && entier(e) && e.prises.every(p => !p.length) && e.manche === 1 && e.donne === 1,
    `12-13. à ${nb} joueurs : 4 cartes chacun, 4 cartes au centre, ${48 - 4 * nb} dans la pioche`); });
// Une donne entière sans aucune prise : des figures au centre, des figures et des gros nombres en main.
E = partie(2, "Dp Dc Rp Rc", ["10p 10c 9p 9c", "10k 10t 9k 9t"], 1);
const centreAvant = E.centre.slice(), ordre = [];
for (let i = 0; i < 8; i++) { ordre.push(E.tour); r = S.jouer(E, E.mains[E.tour][0]); }
ok(r && r.suite === "donne" && E.mains.every(m => m.length === 4) && E.donne === 2 && E.pioche.length === 32, "14. tout le monde a joué ses 4 cartes : une redistribution donne 4 cartes à chacun");
ok(centreAvant.every(c => E.centre.includes(c)) && E.centre.length === 12 && E.prises.every(p => !p.length), "15. le centre n'est pas renouvelé : il garde ses cartes (les 4 du début et les 8 posées), rien n'y est ajouté");
ok(ordre.join("") === "10101010" && E.tour === 1 && S.premierDe(E) === 1 && E.manche === 1, "16. le premier joueur ne change pas à la redistribution : l'ordre de jeu continue", ordre.join(""));
const e3 = S.nouvelle({ nb: 3, premier: 2, alea: rnd }), o3 = []; let d3 = 0;
while (e3.phase === "jeu" && e3.manche === 1) { if (e3.mains.every(m => m.length === 4)) { d3++; o3.push(e3.tour); } const c = S.coups(e3)[0]; S.jouer(e3, c.carte, c.prise); }
ok(d3 === 4 && o3.join("") === "2222", "à 3 joueurs : quatre distributions par manche, et c'est toujours le même joueur qui ouvre chacune", { d3, o3 });

console.log("Rotation (tests 17 à 20)");
const premiers = (nb, p0, n) => { const e = S.nouvelle({ nb, premier: p0, alea: rnd }), l = []; for (let m = 0; m < n; m++) { l.push(e.tour); while (e.phase === "jeu") { const c = S.coups(e)[0]; S.jouer(e, c.carte, c.prise); } e.scores = e.scores.map(() => 0); e.phase = "decompte"; e.gagnant = null; S.mancheSuivante(e, rnd); } return l.join(""); };
ok(premiers(2, 0, 4) === "0101" && premiers(2, 1, 4) === "1010", "17. à deux joueurs, le premier joueur alterne à chaque manche", premiers(2, 0, 4));
ok(premiers(3, 0, 4) === "0120", "18. à trois joueurs, la rotation suit l'ordre des joueurs", premiers(3, 0, 4));
ok(premiers(4, 0, 6) === "012301", "19. à quatre joueurs, la rotation suit l'ordre des joueurs", premiers(4, 0, 6));
ok(premiers(4, 2, 5) === "23012" && premiers(3, 2, 5) === "20120", "20. après le dernier joueur, la rotation revient au premier");

console.log("Récupération finale (tests 21 à 23)");
// Dernière distribution à deux : on fabrique la fin d'une manche (pioche vide), avec des tas déjà ramassés.
function finDeManche(centre, mains, prises, dernier, scores, tour) {
  const e = S.nouvelle({ nb: mains.length, premier: 0, alea: rnd }), pris = L(centre).concat(...mains.map(L), ...prises.map(L));
  const reste = S.paquet().filter(c => !pris.includes(c));
  e.pioche = []; e.centre = L(centre); e.mains = mains.map(L); e.prises = prises.map(L); e.dernier = dernier; e.tour = tour || 0; e.donne = 6;
  e.prises[dernier == null ? 0 : dernier].push(...reste); if (scores) e.scores = scores.slice();
  return e;
}
E = finDeManche("Dp Rc 9k 4t", ["6c", "8c"], ["", ""], 1); E.prises = [[], S.paquet().filter(c => !L("Dp Rc 9k 4t 6c 8c").includes(c))];
// Le joueur 0 pose son 6 (pas de 5 au centre), le joueur 1 pose son 8 : personne ne prend ; le dernier à avoir pris est le joueur 1.
E.centre = L("Dp Rc 9k 4t"); r = S.jouer(E, C("6c")); const avantFin = E.prises[1].length; r = S.jouer(E, C("8c"));
ok(r && r.suite === "manche" && r.ramasse && r.ramasse.j === 1 && r.ramasse.cartes.length === 6 && !E.centre.length, "21. fin de manche : le dernier joueur à avoir fait une prise récupère tout ce qui reste au centre (nombres et figures)", r && r.ramasse);
ok(E.prises[1].length === avantFin + 6 && E.prises[1].length === 52 && E.decompte.cartes.join() === "0,52" && E.decompte.trefles.join() === "0,13", "22. ces cartes entrent dans son tas et dans le décompte (cartes, trèfles, 2 de pique, 10 de carreau)", E.decompte);
ok(E.decompte.points.join() === "0,5" && E.scores.join() === "0,5", "23. aucun point bonus pour cette récupération : 5 points au plus par manche", E.decompte.points);
// La dernière prise est faite par le joueur 0 au dernier tour de table : c'est lui qui ramasse.
E = finDeManche("5p Rc 9k", ["6c", "8c"], ["Ap", "2c"], 1); r = S.jouer(E, C("6c"), L("5p")); r = S.jouer(E, C("8c"));
ok(r.ramasse.j === 0 && noms(r.ramasse.cartes) === noms(L("Rc 9k 8c")) && E.dernier === 0, "le dernier à avoir pris est retenu coup après coup : une prise au dernier tour change celui qui ramasse", r.ramasse);
E = finDeManche("Rc", ["6c", "Rp"], ["Ap", "2c"], 0); S.jouer(E, C("6c")); r = S.jouer(E, C("Rp"), L("Rc"));
ok(r.genre === "rois" && r.ramasse.j === 1 && noms(r.ramasse.cartes) === "6c", "la toute dernière carte fait une prise : son joueur ramasse aussi le reste");

console.log("Scores (tests 24 à 30)");
let d = S.decompte([L("Ap Ac Ak 3p 3c"), L("4p 4c 4k")]);
ok(d.plusCartes.join() === "true,false" && d.points.join() === "2,0", "24. le joueur qui a le plus de cartes gagne 2 points", d);
d = S.decompte([L("Ap Ac At"), L("4p 4c 4t"), L("5p")]);
ok(d.plusCartes.join() === "true,true,false" && d.plusTrefles.join() === "true,true,false" && d.ptsCartes.join() === "1,1,0" && d.ptsTrefles.join() === "0.5,0.5,0" && d.points.join() === "1.5,1.5,0", "25. à égalité, les joueurs concernés se partagent les points : 1 point chacun pour les cartes (au lieu de 2), un demi-point chacun pour les trèfles", d);
// Le partage à trois ou à quatre : des tiers et des demis, tenus exactement.
const somme = (l) => l.reduce((a, b) => a + b, 0), tiers = (x, n) => Math.round(x * 6) === n;
d = S.decompte([L("Ap At"), L("4p 4t"), L("5p 5t"), L("6c")]);
ok(d.ptsCartes.slice(0, 3).every(x => tiers(x, 4)) && d.ptsCartes[3] === 0 && d.ptsTrefles.slice(0, 3).every(x => tiers(x, 2)) && d.points.slice(0, 3).every(x => x === 1) && d.points[3] === 0, "trois joueurs à égalité : deux tiers de point chacun pour les cartes, un tiers pour les trèfles (ici 1 point chacun, exactement)", d);
d = S.decompte([L("Ap"), L("4p"), L("5p"), L("6p")]);
ok(d.points.join() === "0.5,0.5,0.5,0.5" && d.ptsTrefles.join() === "0,0,0,0", "quatre joueurs à égalité de cartes : un demi-point chacun ; sans aucun trèfle, personne ne marque les trèfles", d);
d = S.decompte([L("Ap Ac 2p At"), L("4p 4c 10k 4t")]);
ok(d.points.join() === "2.5,2.5" && somme(d.points) === 5, "égalité partout à deux : 2,5 points chacun, 5 points distribués en tout, jamais plus", d);
d = S.decompte([L("2p"), L("4c 4k 5c")]);
ok(d.deux === 0 && d.points.join() === "1,2", "26. le 2 de pique rapporte 1 point", d);
d = S.decompte([L("10k"), L("4c 4k 5c")]);
ok(d.dix === 0 && d.points.join() === "1,2" && S.decompte([L("10c 10p 10t 2c 2k 2t"), L("Ap")]).points.join() === "3,0", "27. le 10 de carreau rapporte 1 point (pas les autres 10, ni les autres 2)", d);
d = S.decompte([L("At 2t 3t 4c"), L("5t 6t 7c 8c 9c")]);
ok(d.trefles.join() === "3,2" && d.plusTrefles.join() === "true,false" && d.points.join() === "1,2", "28. le joueur qui a le plus de trèfles gagne 1 point", d);
d = S.decompte([S.paquet(), []]);
ok(d.points.join() === "5,0" && S.decompte([[], []]).points.join() === "0,0", "5 points au plus par joueur et par manche ; sans aucune carte, personne ne marque");
E = finDeManche("Rc", ["6c", "Rp"], ["", ""], 0, [7, 9]); E.prises = [L("2p 10k At 2t"), S.paquet().filter(c => !L("2p 10k At 2t Rc 6c Rp").includes(c))];
S.jouer(E, C("6c")); r = S.jouer(E, C("Rp"), L("Rc"));
ok(r.decompte.points.join() === "2,3" && E.scores.join() === "9,12" && r.decompte.avant.join() === "7,9" && r.decompte.apres.join() === "9,12" && E.phase === "decompte" && E.gagnant === null, "29. les points de la manche s'ajoutent au score général", { points: r.decompte.points, scores: E.scores });
ok(S.mancheSuivante(E, rnd) && E.manche === 2 && E.scores.join() === "9,12" && E.tour === 1 && E.centre.length === 4 && E.mains.every(m => m.length === 4) && E.prises.every(p => !p.length) && E.dernier === null && entier(E), "… la manche suivante repart de zéro (cartes, tas, dernière prise), les scores restent, le premier joueur change");
E = finDeManche("Rc", ["6c", "Rp"], ["", ""], 0, [18, 16]); E.prises = [S.paquet().filter(c => !L("Rc 6c Rp At 2t 3t").includes(c)), L("At 2t 3t")];
S.jouer(E, C("6c")); r = S.jouer(E, C("Rp"), L("Rc"));
ok(r.decompte.points[0] === 5 && E.scores[0] === 23 && E.gagnant === 0 && E.phase === "fin" && r.gagnant === 0, "30. le premier joueur qui atteint ou dépasse 21 points gagne la partie", { scores: E.scores, gagnant: E.gagnant });
ok(!S.mancheSuivante(E, rnd) && S.jouer(E, 0) === null && !S.coups(E).length, "… plus rien ne se joue après la fin");
ok(S.vainqueur([20, 20]) === null && S.vainqueur([21, 3, 20]) === 0 && S.vainqueur([20, 25, 22, 3]) === 1, "la victoire se lit sur les scores : personne à 21, un seul à 21, plusieurs au-dessus (le plus haut)");

console.log("Cas que les règles ne fixent pas (réglages provisoires, à valider par le fondateur)");
ok(S.vainqueur([22, 22]) === null && S.vainqueur([21, 24, 24]) === null, "plusieurs joueurs à 21 ou plus et à égalité en tête : pas encore de gagnant, on joue une manche de plus");
E = partie(2, "Dp Dc Rp Rc", ["10p 10c 9p 9c", "10k 10t 9k 9t"]);
E.pioche = []; r = null; for (let i = 0; i < 8; i++) r = S.jouer(E, E.mains[E.tour][0]);
// (le reste du paquet a été retiré pour l'essai : on ne regarde que la fin de manche)
ok(r && r.suite === "manche" && r.ramasse && r.ramasse.j === null && E.centre.length === 12 && E.prises.every(p => !p.length) && r.decompte.points.join() === "0,0",
  "aucune prise de toute la manche : les cartes du centre ne vont à personne et personne ne marque", r && { ramasse: r.ramasse.j, points: r.decompte.points });

console.log("Coups refusés");
E = S.nouvelle({ nb: 3, premier: 1, alea: rnd });
const pasMoi = E.mains[0][0], copie = JSON.stringify(E);
ok(S.jouer(E, pasMoi) === null && S.jouer(E, 99) === null && S.jouer(E, "5") === null && S.jouer(E, null) === null && S.jouer(null, 3) === null && JSON.stringify(E) === copie,
  "une carte qu'on n'a pas en main (celle d'un autre, une carte qui n'existe pas) : refusé, rien ne change");
const posee = S.coups(E).find(c => !c.prise.length);
ok(!posee || (S.jouer(E, posee.carte, [E.centre[0]]) === null && JSON.stringify(E) === copie), "prendre une carte du centre avec une carte qui ne prend rien : refusé");
ok(S.coups(E).length > 0 && S.coups(E).every(c => E.mains[1].includes(c.carte)) && E.tour === 1, "les coups permis sont ceux du joueur dont c'est le tour");

console.log("Parties entières");
[2, 3, 4].forEach(nb => {
  let pb = null, manches = 0, parties = 0, maxManche = 0;
  for (let i = 0; i < 40 && !pb; i++) { const p = jouerPartie(nb, Array(nb).fill("facile"), rnd); if (p.erreur) pb = p.erreur; else { parties++; manches += p.manches; maxManche = Math.max(maxManche, p.manches);
    const E2 = p.E; if (E2.phase !== "fin" || E2.gagnant == null || E2.scores[E2.gagnant] < 21 || E2.scores.some((s, j) => j !== E2.gagnant && s >= E2.scores[E2.gagnant])) pb = "fin incohérente " + JSON.stringify(E2.scores); } }
  ok(!pb && parties === 40, `à ${nb} joueurs : 40 parties jouées jusqu'à 21, aucune carte perdue, un seul gagnant en tête (${(manches / 40).toFixed(1)} manches en moyenne, ${maxManche} au plus)`, pb);
});
// Chaque manche distribue toutes les cartes : somme des tas = 52 à chaque décompte, et 13 trèfles.
E = S.nouvelle({ nb: 4, alea: rnd }); let bon = true, pts = [];
for (let m = 0; m < 30; m++) { while (E.phase === "jeu") { const c = S.conseil(S.vue(E, E.tour), "moyen", rnd); S.jouer(E, c.carte, c.prise); }
  const D = E.decompte; bon = bon && D.cartes.reduce((a, b) => a + b, 0) === 52 && D.trefles.reduce((a, b) => a + b, 0) === 13 && D.deux >= 0 && D.dix >= 0 && D.points.every(p => p >= 0 && p <= 5); pts.push(D.points.reduce((a, b) => a + b, 0));
  E.scores = [0, 0, 0, 0]; E.phase = "decompte"; E.gagnant = null; S.mancheSuivante(E, rnd); }
ok(bon && pts.every(x => Math.abs(x - 5) < 1e-9), "à chaque décompte : 52 cartes et 13 trèfles répartis, le 2 de pique et le 10 de carreau chez quelqu'un, 5 points distribués en tout, ni plus ni moins", pts);
// Scores avec des demis et des tiers : trois tiers font exactement 1, et 20,5 + 0,5 fait exactement 21.
E = S.nouvelle({ nb: 4, alea: rnd }); let sc = 0; for (let i = 0; i < 3; i++) sc = Math.round((sc + S.decompte([L("At"), L("4t"), L("5t"), L("6c 7c")]).ptsTrefles[0]) * 6) / 6;
ok(sc === 1 && S.vainqueur([20.5, 3]) === null && S.vainqueur([21, 20.5]) === 0 && S.vainqueur([20.5 + 0.5, 20.5]) === 0 && S.vainqueur([21.5, 21.5]) === null, "les demis et les tiers s'additionnent sans erreur ; 20,5 ne suffit pas, 21 oui");
E = S.nouvelle({ nb: 2, alea: rnd }); E.scores = [10.5, 4 + 1 / 3]; const okDemi = S.etatOk(E); E.scores = [10.1, 4];
ok(okDemi && !S.etatOk(E), "partie gardée : un score en demis ou en tiers est accepté, un score impossible (10,1) refusé");

console.log("Robots");
E = S.nouvelle({ nb: 4, alea: rnd }); const V = S.vue(E, 2), texteVue = JSON.stringify(V);
ok(V.main.join() === E.mains[2].join() && V.tailles.join() === "4,4,4,4" && V.pioche === 32 && !("mains" in V) && !Array.isArray(V.pioche) && [0, 1, 3].every(j => E.mains[j].every(c => !V.main.includes(c)))
  && E.pioche.concat(E.mains[0], E.mains[1], E.mains[3]).every(c => !V.main.includes(c) && !V.centre.includes(c)) && texteVue.length < 400,
  "ce qu'un robot voit : sa main, le centre, les tas ramassés et des nombres de cartes ; jamais la main des autres ni la pioche");
// Deux parties aux mains adverses différentes mais à la vue identique donnent le même conseil.
const Ea = partie(2, "5p 3t 2k Ac", ["6c 7c 8c 9c", "Ap 2c Ak At"]), Eb = partie(2, "5p 3t 2k Ac", ["6c 7c 8c 9c", "Rp Rc Rk Rt"]);
ok(["moyen", "difficile"].every(n => { let a = 5, b = 5; const ra = () => { a = (a * 1103515245 + 12345) % 2147483648; return a / 2147483648; }, rb = () => { b = (b * 1103515245 + 12345) % 2147483648; return b / 2147483648; };
  return JSON.stringify(S.conseil(S.vue(Ea, 0), n, ra)) === JSON.stringify(S.conseil(S.vue(Eb, 0), n, rb)); }), "le conseil ne dépend pas des cartes cachées de l'adversaire");
ok(JSON.stringify(S.conseil(S.vue(partie(2, "5p Ap Dc Rk", ["6c 9t 8c 7c", "Ac 2c Ak At"]), 0), "moyen", rnd)) === JSON.stringify({ carte: C("6c"), prise: L("5p") }), "moyen : il fait la prise quand il y en a une");
ok(S.conseil(S.vue(partie(2, "9k 3t Dc Rk", ["2c 8k 7c 6c", "Ac 2k Ak At"]), 0), "moyen", rnd).carte === C("8k") && S.conseil(S.vue(partie(2, "9k Ap Dc Rk", ["2c 10k 4c 6c", "Ac 2k Ak At"]), 0), "moyen", rnd).carte === C("10k"),
  "moyen : entre deux prises, celle qui rapporte le plus (deux cartes dont un trèfle… ou le 10 de carreau)");
ok(![C("2p"), C("10k")].includes(S.conseil(S.vue(partie(2, "Dp Dc Rp Rc", ["2p 10k 4c 6c", "Ac 3c Ak At"]), 0), "moyen", rnd).carte) && ![C("2p"), C("10k")].includes(S.conseil(S.vue(partie(2, "Dp Dc Rp Rc", ["2p 10k 4c 6c", "Ac 3c Ak At"]), 0), "difficile", rnd).carte),
  "moyen et difficile : sans prise possible, ils ne posent ni le 2 de pique ni le 10 de carreau s'ils ont autre chose");
ok(S.conseil(S.vue(partie(2, "Ap Dc Rc Rk", ["Vp 10c 4c 6c", "Ac 3c Ak At"]), 0), "difficile", rnd).carte !== C("Vp") && S.conseil(S.vue(partie(2, "Ap 3p 5c 6k", ["Vp Dc Rp Rc", "Ac 3c Ak At"]), 0), "difficile", rnd).carte === C("Vp"),
  "difficile : il garde son Valet devant une seule petite carte, et le joue devant un centre garni");
let refus = null;
["facile", "moyen", "difficile"].forEach(n => { for (let i = 0; i < 12 && !refus; i++) { const p = jouerPartie(2 + i % 3, Array(4).fill(n), rnd); if (p.erreur) refus = n + " : " + p.erreur; } });
ok(!refus, "les trois niveaux ne jouent que des coups permis, à 2, 3 et 4 joueurs, jusqu'au bout de la partie", refus);
// Force : un niveau contre celui du dessous, à deux, en alternant celui qui commence.
const duel = (a, b, n) => { let va = 0; for (let i = 0; i < n; i++) { const p = jouerPartie(2, i % 2 ? [b, a] : [a, b], rnd); if (p.E.gagnant === (i % 2 ? 1 : 0)) va++; } return va / n; };
const fm = duel("moyen", "facile", 300), dm = duel("difficile", "moyen", 300), df = duel("difficile", "facile", 200);
console.log(`  (moyen bat facile ${Math.round(fm * 100)} % du temps, difficile bat moyen ${Math.round(dm * 100)} %, difficile bat facile ${Math.round(df * 100)} %)`);
ok(fm > 0.7 && dm > 0.55 && df > 0.8, "les niveaux sont rangés par force : moyen bat facile, difficile bat moyen", { fm, dm, df });
const t0 = Date.now(); E = S.nouvelle({ nb: 4, alea: rnd }); let nC = 0; while (E.phase === "jeu") { const c = S.conseil(S.vue(E, E.tour), "difficile", rnd); S.jouer(E, c.carte, c.prise); nC++; }
ok((Date.now() - t0) / nC < 20, `le robot difficile répond vite (${((Date.now() - t0) / nC).toFixed(2)} ms par coup)`);

console.log("Nombre de points de la partie (choisi avant de jouer)");
ok(S.CIBLES.join() === "11,15,21,25" && S.CIBLE === 21, "quatre buts proposés : 11, 15, 21 (le jeu de base) et 25 points");
ok(S.nouvelle({ nb: 2, alea: rnd }).cible === 21 && S.nouvelle({ nb: 2, cible: 15, alea: rnd }).cible === 15 && S.nouvelle({ nb: 4, cible: 25, alea: rnd }).cible === 25 && S.nouvelle({ nb: 3, cible: 11, alea: rnd }).cible === 11,
  "une partie neuve se joue en 21 points si rien n'est choisi, sinon dans le nombre choisi");
ok([10, 12, 0, -15, 100, "15", 15.5, null].every(c => S.nouvelle({ nb: 2, cible: c, alea: rnd }).cible === 21), "un nombre de points qui n'est pas proposé est refusé : la partie se joue en 21");
ok(S.vainqueur([11, 3], 11) === 0 && S.vainqueur([10.5, 3], 11) === null && S.vainqueur([14.5, 15], 15) === 1 && S.vainqueur([14, 3], 15) === null && S.vainqueur([22, 3], 25) === null && S.vainqueur([24, 26, 25], 25) === 1,
  "le gagnant se lit sur le but de la partie : 11 suffit en 11 points, 22 ne suffit pas en 25");
ok(S.vainqueur([15, 15], 15) === null && S.vainqueur([12, 12, 3], 11) === null && S.vainqueur([13, 12], 11) === 0, "à égalité en tête au-dessus du but, quel qu'il soit : une manche de plus ; le plus haut gagne");
ok(S.vainqueur([20, 3], 12) === null && S.vainqueur([21, 3], 12) === 0 && S.vainqueur([21, 3]) === 0, "sans but valable, la règle de base s'applique : 21 points");
{ // Des parties entières, robots contre robots, dans chaque nombre de points : elles s'arrêtent au premier décompte où un seul joueur mène au but ou au-dessus, jamais avant.
  const moyennes = {}; let justes = true, detail = "";
  S.CIBLES.forEach(cible => { let somme = 0, n = 0;
    for (let k = 0; k < 40; k++) { const nb = 2 + k % 3, E0 = S.nouvelle({ nb, cible, alea: rnd }); let manches = 0, avant = null;
      for (;;) {
        while (E0.phase === "jeu") { const j = E0.tour, c = S.conseil(S.vue(E0, j), ["facile", "moyen", "difficile"][(j + k) % 3], rnd); S.jouer(E0, c.carte, c.prise); }
        manches++;
        const m = Math.max(...E0.scores), enTete = E0.scores.filter(x => x === m).length;
        const doitFinir = m >= cible && enTete === 1;
        if ((E0.phase === "fin") !== doitFinir || (E0.phase === "fin" && E0.scores[E0.gagnant] !== m) || E0.cible !== cible || S.vue(E0, 0).cible !== cible) { justes = false; detail = `but ${cible}, scores ${E0.scores.join("/")}, phase ${E0.phase}`; }
        if (avant && Math.max(...avant) >= cible && avant.filter(x => x === Math.max(...avant)).length === 1) { justes = false; detail = `but ${cible} : partie continuée après ${avant.join("/")}`; }
        if (E0.phase === "fin" || manches > 300) break;
        avant = E0.scores.slice(); S.mancheSuivante(E0, rnd);
      }
      somme += manches; n++; }
    moyennes[cible] = somme / n; });
  ok(justes, "160 parties entières (40 par but, de 2 à 4 joueurs) : chacune finit au premier décompte où un seul joueur mène au but ou au-dessus, pas avant" + (detail ? " ; " + detail : ""));
  ok(moyennes[11] < moyennes[15] && moyennes[15] < moyennes[21] && moyennes[21] < moyennes[25], `plus le but est haut, plus la partie est longue (manches en moyenne : ${S.CIBLES.map(c => `${c} points ${moyennes[c].toFixed(1)}`).join(", ")})`);
}
{ const Ec = S.nouvelle({ nb: 2, cible: 25, alea: rnd }); while (Ec.phase === "jeu") { const c = S.coups(Ec)[0]; S.jouer(Ec, c.carte, c.prise); }
  const copie = (f) => { const x = JSON.parse(JSON.stringify(Ec)); f(x); return x; };
  ok(Ec.phase === "decompte" && S.etatOk(Ec) && S.etatOk(copie(x => { x.scores = [22, 3]; })) && !S.etatOk(copie(x => { x.scores = [22, 3]; x.cible = 21; })) && !S.etatOk(copie(x => { x.scores = [12, 3]; x.cible = 11; })),
    "une partie gardée au décompte : 22 points ne finissent pas une partie en 25, mais finissent une partie en 21");
  ok(!S.etatOk(copie(x => { x.cible = 12; })) && !S.etatOk(copie(x => { x.cible = "21"; })), "une partie gardée avec un but qui n'existe pas n'est pas reprise");
  const ancienne = copie(x => { delete x.cible; });
  ok(S.etatOk(ancienne) && S.cibleDe(ancienne) === 21 && S.cibleDe(Ec) === 25 && S.cibleDe(null) === 21 && S.vue(ancienne, 0).cible === 21, "une partie gardée avant ce choix (sans but écrit) se reprend et se joue en 21 points"); }

console.log("Mémoire de l'appareil");
let M = S.memoire("t");
ok(M.solo === null && M.reglages.adversaires === 1 && M.reglages.niveau === "moyen" && M.reglages.cible === 21 && !M.historique.length && M.bilans.facile.parties === 0, "appareil neuf : pas de partie, un adversaire de niveau moyen proposé, partie en 21 points, aucun historique");
S.reglerSolo("t", { cible: 15 }); const c15 = S.memoire("t").reglages.cible; S.reglerSolo("t", { cible: 12 }); S.reglerSolo("t", { cible: "25" });
ok(c15 === 15 && S.memoire("t").reglages.cible === 15, "le nombre de points choisi est gardé ; un nombre qui n'est pas proposé (12, ou un texte) est ignoré");
S.reglerSolo("t", { cible: 21 });
S.reglerSolo("t", { adversaires: 3, niveau: "difficile" }); S.reglerSolo("t", { adversaires: 7, niveau: "expert" });
ok(S.memoire("t").reglages.adversaires === 3 && S.memoire("t").reglages.niveau === "difficile", "les réglages sont gardés ; une valeur qui n'existe pas est ignorée (jamais plus de 4 joueurs)");
E = S.nouvelle({ nb: 3, alea: rnd }); for (let i = 0; i < 5; i++) { const c = S.coups(E)[0]; S.jouer(E, c.carte, c.prise); }
S.garderSolo("t", { niveau: "moyen", noms: ["Toi", "Zoé", "Max"], E }); M = S.memoire("t");
ok(M.solo && JSON.stringify(M.solo.E) === JSON.stringify(E) && M.solo.noms.join() === "Toi,Zoé,Max" && M.solo.niveau === "moyen", "la partie en cours est gardée telle quelle (mains, centre, pioche, tas, scores, tour)");
const abime = (f) => { const e = JSON.parse(stock.quotidien_szpaki_t); f(e.solo.E, e.solo); stock.quotidien_szpaki_t = JSON.stringify(e); const res = S.memoire("t").solo; S.garderSolo("t", { niveau: "moyen", noms: ["Toi", "Zoé", "Max"], E }); return res; };
ok(abime(x => { x.mains[0][0] = x.mains[1][0]; }) === null && abime(x => { x.centre.push(12); }) === null && abime(x => { x.pioche.pop(); }) === null && abime(x => { x.tour = 5; }) === null && abime(x => { x.phase = "fin"; }) === null
  && abime(x => { x.scores = [1, 2]; }) === null && abime((x, s) => { s.noms = ["Toi"]; }) === null && abime((x, s) => { s.niveau = "expert"; }) === null && abime(x => { x.nb = 5; }) === null && S.memoire("t").solo !== null,
  "une partie abîmée (carte en double, en trop ou manquante, tour, phase, scores, noms, niveau) n'est pas reprise");
heure = Date.now() + 23 * 3600 * 1000; const encore = S.memoire("t").solo; heure = Date.now() + 25 * 3600 * 1000; const perdue = S.memoire("t").solo; heure = null;
ok(encore !== null && perdue === null, "la partie est gardée 24 heures, pas plus");
while (E.phase === "jeu") { const c = S.coups(E)[0]; S.jouer(E, c.carte, c.prise); }
S.garderSolo("t", { niveau: "moyen", noms: ["Toi", "Zoé", "Max"], E });
ok(E.phase === "decompte" ? S.memoire("t").solo !== null && S.memoire("t").solo.E.phase === "decompte" : true, "une partie arrêtée entre deux manches (au décompte) se reprend aussi");
S.enregistrerPartie("t", { niveau: "moyen", noms: ["Toi", "Zoé", "Max"], scores: [22, 14, 9], gagnant: 0, manches: 7 });
S.enregistrerPartie("t", { niveau: "moyen", noms: ["Toi", "Zoé"], scores: [12, 21], gagnant: 1, manches: 6 });
S.enregistrerPartie("t", { niveau: "difficile", noms: ["Toi", "Zoé"], scores: [3, 8], gagnant: null, manches: 2, abandon: true });
M = S.memoire("t");
ok(M.solo === null && M.bilans.moyen.parties === 2 && M.bilans.moyen.victoires === 1 && M.bilans.difficile.parties === 1 && M.bilans.difficile.victoires === 0 && M.bilans.facile.parties === 0, "fin de partie : le bilan du niveau compte les parties et les victoires (un abandon compte comme une défaite), la partie en cours est effacée", M.bilans);
ok(M.historique.length === 3 && M.historique[0].abandon === true && M.historique[1].gagnant === 1 && M.historique[2].scores.join() === "22,14,9" && M.historique[2].manches === 7 && M.historique[2].noms.join() === "Toi,Zoé,Max", "l'historique garde les parties, la plus récente d'abord (joueurs, scores, gagnant, manches)");
for (let i = 0; i < 30; i++) S.enregistrerPartie("t", { niveau: "facile", noms: ["Toi", "Zoé"], scores: [21, i % 20], gagnant: 0, manches: 5 });
ok(S.memoire("t").historique.length === 20 && S.memoire("t").bilans.facile.parties === 30, "l'historique s'arrête aux 20 dernières parties ; les bilans comptent tout");
stock.quotidien_szpaki_t = "{pas du json"; ok(S.memoire("t").solo === null && S.memoire("t").historique.length === 0, "une mémoire illisible repart de zéro, sans erreur");
ok(S.memoire("autre").bilans.facile.parties === 0, "chaque profil a sa mémoire");
delete stock.quotidien_szpaki_h; S.enregistrerPartie("h", { niveau: "moyen", noms: ["Toi", "Zoé"], scores: [15.5, 9], gagnant: 0, manches: 6, cible: 15 }); S.enregistrerPartie("h", { niveau: "moyen", noms: ["Toi", "Zoé"], scores: [3, 22], gagnant: 1, manches: 7 });
{ const h = S.memoire("h").historique, vieux = JSON.parse(stock.quotidien_szpaki_h); delete vieux.historique[1].cible; stock.quotidien_szpaki_h = JSON.stringify(vieux);
  ok(h.length === 2 && h[1].cible === 15 && h[0].cible === 21 && S.cibleDe(S.memoire("h").historique[1]) === 21, "l'historique garde le but de chaque partie ; une partie d'avant ce choix compte comme une partie en 21"); }

console.log(`\n${total - echecs}/${total} vérifications réussies`);
process.exit(echecs ? 1 : 0);
