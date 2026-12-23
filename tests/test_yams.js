// YAMS : le moteur (yams.js) sans navigateur. Points des treize cases, bonus, déroulé d'un tour et d'une partie, robot à
// trois niveaux (il joue toujours un coup permis, et ses niveaux sont bien rangés par force), mémoire de l'appareil.
// Lancer : node tests/test_yams.js
const fs = require("fs"), path = require("path"), vm = require("vm");
let echecs = 0, total = 0;
const ok = (c, m, d) => { total++; console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
const stock = {}; let heure = null;
const w = {}; vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "yams.js"), "utf8"), vm.createContext({ window: w, localStorage: { getItem: (k) => k in stock ? stock[k] : null, setItem: (k, v) => { stock[k] = String(v); } },
  Date: Object.assign(function () { return new Date(); }, { now: () => heure == null ? Date.now() : heure }), JSON, Math, Array, Number, Object, Map }));
const Y = w.QuotidienYams;
let g = 7; const rnd = () => { g = (g * 1103515245 + 12345) % 2147483648; return g / 2147483648; };
// Des dés choisis : lancer(E, garder, suite([...])) donne ces valeurs, dans l'ordre, aux dés relancés.
const suite = (l) => { let i = 0; return () => (l[i++ % l.length] - 0.5) / 6; };

console.log("Points");
const P = (des) => Array.from({ length: 13 }, (_, k) => Y.points(des, k));
ok(P([1, 1, 2, 3, 6]).slice(0, 6).join() === "2,2,3,0,0,6" && P([5, 5, 5, 5, 5])[4] === 25, "As à Six : la somme des dés de la valeur");
ok(Y.points([3, 3, 3, 2, 6], 6) === 17 && Y.points([3, 3, 2, 2, 6], 6) === 0 && Y.points([4, 4, 4, 4, 1], 6) === 17 && Y.points([4, 4, 4, 4, 1], 7) === 17 && Y.points([4, 4, 4, 2, 1], 7) === 0, "Brelan et Carré : le total des cinq dés, s'il y a 3 ou 4 dés identiques");
ok(Y.points([2, 2, 5, 5, 5], 8) === 25 && Y.points([5, 2, 5, 2, 5], 8) === 25 && Y.points([2, 2, 5, 5, 6], 8) === 0 && Y.points([5, 5, 5, 5, 2], 8) === 0 && Y.points([6, 6, 6, 6, 6], 8) === 0, "Full : 25 pour 3 + 2 ; quatre ou cinq dés identiques n'en font pas un");
ok(Y.points([1, 2, 3, 4, 6], 9) === 30 && Y.points([2, 3, 4, 5, 5], 9) === 30 && Y.points([6, 5, 4, 3, 1], 9) === 30 && Y.points([1, 2, 3, 5, 6], 9) === 0 && Y.points([1, 2, 3, 4, 5], 9) === 30, "Petite suite : 30 pour quatre dés qui se suivent (dans n'importe quel ordre)");
ok(Y.points([1, 2, 3, 4, 5], 10) === 40 && Y.points([6, 2, 4, 3, 5], 10) === 40 && Y.points([1, 2, 3, 4, 6], 10) === 0 && Y.points([1, 3, 4, 5, 6], 10) === 0, "Grande suite : 40 pour cinq dés qui se suivent");
ok(Y.points([4, 4, 4, 4, 4], 11) === 50 && Y.points([4, 4, 4, 4, 3], 11) === 0 && Y.points([6, 5, 1, 1, 2], 12) === 15 && Y.points([6, 6, 6, 6, 6], 6) === 30, "Yams : 50 ; Chance : le total ; cinq dés identiques comptent aussi comme brelan et carré");
ok(Y.points([1, 2, 3], 12) === 0 && Y.points([1, 2, 3, 4, 7], 12) === 0 && Y.points([1, 2, 3, 4, 5], 13) === 0 && Y.points(null, 0) === 0 && Y.points([1, 2, 3, 4, 5], "0") === 0, "des dés ou une case qui n'existent pas : 0, sans erreur");
const pleine62 = [3, 6, 9, 12, 15, 17, 0, 0, 0, 0, 0, 0, 0], pleine63 = [3, 6, 9, 12, 15, 18, 0, 0, 0, 0, 0, 0, 0];
ok(Y.total(Y.vide()) === 0 && Y.sousTotal(pleine62) === 62 && Y.bonus(pleine62) === 0 && Y.total(pleine62) === 62 && Y.bonus(pleine63) === 35 && Y.total(pleine63) === 98 && Y.total([5, 10, 15, 20, 25, 30, 30, 30, 25, 30, 40, 50, 30]) === 375,
  "bonus de 35 à partir de 63 sur les six premières cases (62 ne suffit pas) ; la grille parfaite fait 375");
ok(Y.total([-1, 4, -1, -1, -1, -1, -1, -1, 25, -1, -1, -1, -1]) === 29 && !Y.pleine(pleine62.map((x, i) => i ? x : -1)) && Y.pleine(pleine62) && Y.CASES.length === 13 && Y.vide().every(x => x === -1), "une case vide ne compte pas ; une grille est pleine quand ses treize cases sont notées");

console.log("Un tour, une partie");
let E = Y.nouvelle(2, 1);
ok(E.tour === 1 && E.grilles.length === 2 && E.des.length === 0 && E.lancers === 0 && !Y.finie(E) && Y.noter(E, 0) === false, "nouvelle partie : grilles vides, le joueur désigné commence, on ne note pas avant d'avoir lancé");
ok(Y.lancer(E, null, suite([6, 6, 2, 3, 4])) && E.des.join() === "6,6,2,3,4" && E.lancers === 1, "premier lancer : cinq dés", E.des);
ok(Y.lancer(E, [true, true, false, false, false], suite([6, 1, 1])) && E.des.join() === "6,6,6,1,1" && E.lancers === 2, "relance : les dés gardés ne bougent pas", E.des);
ok(Y.lancer(E, [true, true, true, true, true], suite([3])) && E.des.join() === "6,6,6,1,1" && E.lancers === 3 && Y.lancer(E, [false, false, false, false, false], suite([3])) === false && E.des.join() === "6,6,6,1,1", "trois lancers au plus");
ok(Y.noter(E, 13) === false && Y.noter(E, -1) === false && Y.noter(E, 8) === true && E.grilles[1][8] === 25 && E.tour === 0 && E.des.length === 0 && E.lancers === 0, "noter en Full : 25 points, la main passe, les dés sont rendus");
Y.lancer(E, null, suite([1, 2, 3, 4, 6])); ok(Y.noter(E, 10) && E.grilles[0][10] === 0 && E.tour === 1, "des dés qui ne correspondent pas : la case est barrée (0)");
Y.lancer(E, null, suite([5])); ok(Y.noter(E, 8) === false && E.tour === 1 && Y.noter(E, 4) && E.grilles[1][4] === 25, "une case déjà notée ne se note pas deux fois");
// Une partie entière au hasard : 26 tours, puis plus rien ne bouge.
E = Y.nouvelle(2, 0); let tours = 0, ordre = true;
while (!Y.finie(E) && tours < 40) { if (E.tour !== tours % 2) ordre = false; Y.lancer(E, null, rnd); if (rnd() < .7) Y.lancer(E, E.des.map(() => rnd() < .5), rnd); Y.noter(E, E.grilles[E.tour].indexOf(-1)); tours++; }
ok(tours === 26 && ordre && Y.finie(E) && E.grilles.every(Y.pleine) && Y.lancer(E, null, rnd) === false && Y.noter(E, 0) === false, "une partie à deux dure 26 tours, chacun son tour ; finie, elle ne bouge plus", tours);
const t = E.grilles.map(Y.total); ok(Y.gagnant(E) === (t[0] === t[1] ? -1 : t[0] > t[1] ? 0 : 1), "le plus grand total gagne", t);
ok(Y.gagnant({ grilles: [pleine62, pleine62.slice()] }) === -1 && Y.gagnant({ grilles: [pleine62, pleine63, pleine62] }) === 1, "égalité en tête : personne ne gagne");
E = Y.nouvelle(4, 2); const o4 = []; for (let i = 0; i < 6; i++) { o4.push(E.tour); Y.lancer(E, null, rnd); Y.noter(E, E.grilles[E.tour].indexOf(-1)); }
ok(o4.join() === "2,3,0,1,2,3", "à quatre, la main tourne dans l'ordre", o4);

console.log("Le robot");
const permis = (c, gr, des, lancers) => c && ((Number.isInteger(c.noter) && gr[c.noter] < 0 && !c.garder) || (lancers < 3 && Array.isArray(c.garder) && c.garder.length === 5 && c.garder.some(x => !x) && c.noter === undefined));
// Joue une grille entière seul, au niveau donné ; rend son total. Vérifie au passage que chaque conseil est permis.
let interdits = 0, plusLong = 0;
function partieRobot(niveau) {
  const e = Y.nouvelle(1, 0);
  while (!Y.finie(e)) { Y.lancer(e, null, rnd);
    for (;;) { const d = Date.now(), c = Y.conseil(e.grilles[0], e.des, e.lancers, niveau); plusLong = Math.max(plusLong, Date.now() - d); if (!permis(c, e.grilles[0], e.des, e.lancers)) { interdits++; Y.noter(e, e.grilles[0].indexOf(-1)); break; }
      if (c.garder) Y.lancer(e, c.garder, rnd); else { Y.noter(e, c.noter); break; } } }
  return Y.total(e.grilles[0]);
}
const moyenne = (niveau, n) => { let s = 0; for (let i = 0; i < n; i++) s += partieRobot(niveau); return s / n; };
const mF = moyenne("facile", 60), mM = moyenne("moyen", 60), mD = moyenne("difficile", 60);
ok(!interdits, "à chaque décision, le robot garde des dés ou note dans une case vide, jamais autre chose", interdits);
ok(mF > 100 && mF < 185 && mM > mF + 25 && mD > mM + 5 && mD > 205, `les trois niveaux sont rangés par force (moyennes sur 60 parties : ${Math.round(mF)}, ${Math.round(mM)}, ${Math.round(mD)})`);
ok(plusLong < 1500, `le robot répond vite (au plus ${plusLong} ms pour une décision)`);
ok(Y.conseil(Y.vide(), [6, 6, 6, 6, 6], 1, "difficile").noter === 11 && Y.conseil(Y.vide(), [6, 6, 6, 6, 6], 1, "moyen").noter === 11 && Y.conseil(Y.vide(), [6, 6, 6, 6, 6], 1, "facile").noter === 11, "un yams au premier lancer : tous les niveaux le notent en Yams");
ok(Y.conseil(Y.vide(), [1, 2, 3, 4, 5], 1, "difficile").noter === 10 && Y.conseil(Y.vide(), [2, 2, 5, 5, 5], 2, "moyen").noter === 8, "une grande suite ou un full servis : notés tels quels");
const cg = Y.conseil(Y.vide(), [6, 6, 6, 2, 1], 1, "difficile"); ok(cg.garder && cg.garder.join() === "true,true,true,false,false", "trois 6, deux lancers restants : le robot difficile garde les 6 et relance le reste", cg);
const cf = Y.conseil(Y.vide(), [4, 4, 1, 2, 6], 1, "facile"); ok(cf.garder && cf.garder.join() === "true,true,false,false,false" && Y.conseil(Y.vide(), [4, 4, 1, 2, 6], 2, "facile").noter !== undefined, "le robot facile garde sa paire, et ne relance qu'une fois", cf);
const presque = Y.vide().map((x, k) => k === 3 ? -1 : 0); ok(Y.conseil(presque, [1, 1, 1, 1, 1], 3, "difficile").noter === 3 && Y.conseil(presque, [1, 1, 1, 1, 1], 3, "facile").noter === 3, "dernière case : il la note, même pour 0");
ok(Y.conseil(Y.vide().fill(0), [1, 2, 3, 4, 5], 1, "moyen") === null && Y.conseil(Y.vide(), [1, 2, 3], 1, "moyen") === null, "grille pleine ou dés absents : pas de conseil, sans erreur");

console.log("Mémoire de l'appareil");
let m = Y.memoire("p1");
ok(m.salons.length === 0 && m.solo === null && m.record === 0 && Y.NIVEAUX.every(n => m.bilans[n.id].parties === 0), "au départ : rien");
Y.memoriserSalon("p1", { code: "AAAAAA", titre: "Avec Bob" }); Y.memoriserSalon("p1", { code: "BBBBBB", titre: "Avec Chloé" }); Y.memoriserSalon("p1", { code: "AAAAAA", titre: "Avec Bob, David" });
m = Y.memoire("p1"); ok(m.salons.map(x => x.code).join() === "AAAAAA,BBBBBB" && m.salons[0].titre === "Avec Bob, David" && Y.memoire("p2").salons.length === 0, "les tables ouvertes sont gardées, la plus récente d'abord, sans doublon, par profil");
Y.oublierSalon("p1", "AAAAAA"); ok(Y.memoire("p1").salons.map(x => x.code).join() === "BBBBBB", "une table introuvable est oubliée");
for (let i = 0; i < 12; i++) Y.memoriserSalon("p1", { code: "C" + String(i).padStart(5, "0") }); ok(Y.memoire("p1").salons.length === 8, "huit tables au plus");
const solo = { niveau: "moyen", grilles: [Y.vide(), Y.vide()], tour: 0, des: [1, 2, 3, 4, 5], lancers: 1 }; solo.grilles[1][12] = 17;
Y.garderSolo("p1", solo); m = Y.memoire("p1");
ok(m.solo && m.solo.niveau === "moyen" && m.solo.des.join() === "1,2,3,4,5" && m.solo.lancers === 1 && m.solo.grilles[1][12] === 17 && m.solo.tour === 0, "la partie contre le robot est gardée telle quelle (grilles, dés du tour, lancers faits)");
heure = Date.now() + 23 * 3600000; const encore = !!Y.memoire("p1").solo; heure = Date.now() + 25 * 3600000; const perdue = Y.memoire("p1").solo === null; heure = null;
ok(encore && perdue, "elle est gardée 24 heures, pas plus");
for (const [mauvais, quoi] of [[{ niveau: "expert" }, "niveau inconnu"], [{ des: [1, 2, 3, 4, 7] }, "dé impossible"], [{ des: [] }, "lancer sans dés"], [{ lancers: 4 }, "quatre lancers"], [{ tour: 2 }, "joueur inconnu"], [{ grilles: [Y.vide()] }, "une seule grille"], [{ grilles: [Y.vide().fill(0), Y.vide().fill(0)] }, "partie déjà finie"]]) {
  Y.garderSolo("p1", Object.assign({}, solo, mauvais)); if (Y.memoire("p1").solo !== null) ok(false, "une partie gardée abîmée est écartée : " + quoi); }
stock["quotidien_yams_p1"] = "{pas du json"; ok(Y.memoire("p1").solo === null && Y.memoire("p1").salons.length === 0, "une partie gardée abîmée (niveau, dés, lancers, grilles) ou une mémoire illisible est écartée, sans erreur");
delete stock["quotidien_yams_p1"]; Y.garderSolo("p1", solo);
Y.enregistrerPartie("p1", "moyen", "gagne", 231); Y.enregistrerPartie("p1", "moyen", "perdu", 180); Y.enregistrerPartie("p1", "facile", "nul", 150); Y.enregistrerPartie("p1", "moyen", "perdu", 0);
m = Y.memoire("p1"); ok(m.bilans.moyen.parties === 3 && m.bilans.moyen.victoires === 1 && m.bilans.facile.nuls === 1 && m.bilans.difficile.parties === 0 && m.record === 231 && m.solo === null, "bilan par niveau, record gardé, et la partie finie n'est plus « en cours »", m);

console.log(`\n${total - echecs}/${total} vérifications réussies`); process.exit(echecs ? 1 : 0);
