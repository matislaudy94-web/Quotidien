// Tests du moteur des PETITS CHEVAUX (chevaux.js), sans navigateur : plateau, règles (1 ou 6 pour sortir, prises, cases sûres,
// nombre exact, trois 6), robot, noms de robots, parties complètes, mémoire locale. Lancer : node tests/test_chevaux.js
const fs = require("fs"), path = require("path"), vm = require("vm");
const RACINE = path.join(__dirname, "..");
let echecs = 0, total = 0;
const ok = (c, m) => { total++; console.log((c ? "  OK   " : "  ÉCHEC ") + m); if (!c) echecs++; };

const memoire = {};
const window = { localStorage: null };
const localStorage = { getItem: k => (k in memoire ? memoire[k] : null), setItem: (k, v) => { memoire[k] = String(v); }, removeItem: k => { delete memoire[k]; } };
const ctx = vm.createContext({ window, localStorage, console });
vm.runInContext(fs.readFileSync(path.join(RACINE, "chevaux.js"), "utf8"), ctx);
const C = window.QuotidienChevaux;
// Générateur reproductible (les tests ne dépendent pas du hasard du jour).
const alea = (g) => () => { g = (g * 1664525 + 1013904223) >>> 0; return g / 4294967296; };
const etat = (pions, plus) => Object.assign(C.creer({ joueurs: pions.length, nb: pions[0].length, premier: 0 }), { pions }, plus || {});
const lance = (e, de) => C.lancer(e, de);

console.log("1. Plateau");
ok(C.PISTE.length === 52 && new Set(C.PISTE.map(c => c.join())).size === 52 && C.PISTE.every(([x, y]) => x >= 0 && x < 15 && y >= 0 && y < 15), "piste : 52 cases distinctes sur une grille de 15 × 15");
ok(C.PISTE.every((c, i) => { const s = C.PISTE[(i + 1) % 52]; return Math.abs(c[0] - s[0]) <= 1 && Math.abs(c[1] - s[1]) <= 1; }), "la piste est continue : chaque case touche la suivante");
ok(C.COULOIRS.length === 4 && C.COULOIRS.every(l => l.length === 5) && new Set(C.COULOIRS.flat().concat(C.PISTE).map(c => c.join())).size === 72, "4 couloirs de 5 cases, hors de la piste");
ok(C.DEPARTS.join() === "0,13,26,39" && C.SURES.length === 8 && C.DEPARTS.every(d => C.estSure(d)), "départs tous les 13 cases ; 8 cases sûres, dont les 4 départs");
ok([0, 1, 2, 3].every(p => { const [x, y] = C.tourner(...C.centre(p, -1, 0), C.quartsPour(p)); return x < 7.5 && y > 7.5; }), "la vue tourne pour que chaque joueur ait son écurie en bas à gauche");
ok(JSON.stringify(C.PLACES_PAR_NB[2]) === "[0,2]" && C.PLACES_PAR_NB[3].length === 3 && C.PLACES_PAR_NB[4].length === 4, "à 2 joueurs, les écuries sont face à face");

console.log("2. Sortir de l'écurie");
let e = etat([[-1, -1], [-1, -1]]);
ok([2, 3, 4, 5].every(d => C.coups(e, d).length === 0) && [1, 6].every(d => C.coups(e, d).join() === "0,1"), "avec 2, 3, 4 ou 5, aucun cheval ne sort ; avec un 1 ou un 6, n'importe lequel peut sortir");
let r = lance(e, 3);
ok(r.evt.suite === "passe" && r.etat.tour === 1 && r.etat.de == null, "un 3 et tous les chevaux à l'écurie : le tour passe");
r = C.jouer(lance(e, 1).etat, 1);
ok(r.etat.pions[0].join() === "-1,0" && !r.evt.rejoue && r.etat.tour === 1 && r.etat.six === 0, "un 1 : le cheval choisi sort sur sa case de départ, mais on ne rejoue pas (seul le 6 fait rejouer)");
r = lance(e, 6); const sorti = C.jouer(r.etat, 0);
ok(r.evt.suite === "choix" && sorti.etat.pions[0][0] === 0 && sorti.etat.tour === 0 && sorti.evt.rejoue && sorti.etat.six === 1, "un 6 : le cheval se pose sur sa case de départ, et le joueur rejoue");
ok(C.jouer(r.etat, 5) === null && C.jouer(lance(e, 3).etat, 0) === null, "coups impossibles refusés (cheval inexistant, pas de dé à jouer)");

console.log("3. Prises et cases sûres");
// Joueur 0 (place 0) en 9 ; joueur 1 (place 2, départ 26) : sa case relative 35 est la case absolue 9 + 2 = 11 → 37.
e = etat([[9, -1], [37, -1]]);
ok(C.caseAbs(0, 11) === C.caseAbs(2, 37), "deux joueurs se croisent sur la même case de la piste");
r = C.jouer(lance(e, 2).etat, 0);
ok(r.etat.pions[1][0] === -1 && r.evt.prises.length === 1 && r.etat.tour === 0 && r.evt.rejoue, "arriver sur un cheval adverse le renvoie à l'écurie, et on rejoue");
ok(lance(r.etat, 3).etat.pions[1][0] === -1 && C.coups(Object.assign({}, r.etat, { tour: 1 }), 5).length === 0 && [1, 6].every(d => C.coups(Object.assign({}, r.etat, { tour: 1 }), d).length === 2), "le cheval pris doit refaire un 1 ou un 6 pour ressortir");
e = etat([[6, -1], [34, -1]]); // la case absolue 8 est sûre
r = C.jouer(lance(e, 2).etat, 0);
ok(C.estSure(8) && r.etat.pions[1][0] === 34 && r.evt.prises.length === 0 && r.etat.tour === 1, "sur une case sûre (étoile), pas de prise : les deux chevaux cohabitent");
e = etat([[9, 9], [37, 37]]);
r = C.jouer(lance(e, 2).etat, 0);
ok(r.evt.prises.length === 2 && r.etat.pions[1].join() === "-1,-1", "deux chevaux adverses sur la même case : pris tous les deux");
e = etat([[9, 11], [-1, -1]]);
r = C.jouer(lance(e, 2).etat, 0);
ok(r.etat.pions[0].join() === "11,11" && r.evt.prises.length === 0, "on ne prend jamais ses propres chevaux");

console.log("4. Couloir et maison");
e = etat([[50, -1], [-1, -1]]);
r = C.jouer(lance(e, 3).etat, 0);
ok(r.etat.pions[0][0] === 53 && C.DERNIERE_PISTE === 50, "après un tour de plateau, le cheval monte son couloir");
e = etat([[53, -1], [-1, -1]]);
ok(C.coups(e, 4).length === 0 && C.coups(e, 3).length === 1 && C.destination(53, 3) === C.MAISON, "la maison demande le nombre exact");
e = etat([[53, 10], [37, -1]]);
r = C.jouer(lance(e, 3).etat, 0);
ok(r.etat.pions[0][0] === 56 && r.etat.tour === 0 && r.evt.rejoue && r.etat.gagnant == null, "rentrer un cheval fait rejouer");
e = etat([[56, 53], [37, -1]]);
r = C.jouer(lance(e, 3).etat, 1);
ok(r.etat.gagnant === 0 && r.evt.gagne && C.classement(r.etat)[0].j === 0 && C.coups(r.etat, 6).length === 0, "tous les chevaux à la maison : victoire, plus aucun coup");
e = etat([[52, -1], [12, -1]]);
ok(C.jouer(lance(Object.assign(e, { tour: 1 }), 6).etat, 0).evt.prises.length === 0, "un cheval dans son couloir est hors d'atteinte");

console.log("5. Trois 6 de suite");
e = etat([[3, 20], [-1, -1]]);
let s = C.jouer(lance(e, 6).etat, 0).etat; s = C.jouer(lance(s, 6).etat, 0).etat;
r = lance(s, 6);
ok(s.six === 2 && r.evt.suite === "trois_six" && r.etat.tour === 1 && r.etat.six === 0 && r.etat.pions[0].join() === "15,20", "au troisième 6 de suite, le tour passe sans bouger");

console.log("6. Robot");
e = etat([[9, 20], [37, 10]]);
ok(C.choisir(lance(e, 2).etat) === 0, "le robot prend un cheval adverse quand il le peut");
e = etat([[53, 20], [37, 10]]);
ok(C.choisir(lance(e, 3).etat) === 0, "le robot rentre un cheval à la maison quand il le peut");
e = etat([[-1, 30], [-1, -1]]);
ok(C.choisir(lance(e, 6).etat) === 0, "avec un 6, le robot sort un cheval plutôt que d'avancer");
e = etat([[-1, -1], [-1, -1]]);
ok(C.choisir(lance(e, 6).etat) === 0 && C.choisir(e) === null, "à égalité, le premier cheval ; sans dé, aucun coup");

console.log("7. Parties complètes");
for (const [joueurs, nb] of [[2, 2], [3, 2], [4, 2], [2, 4], [4, 4]]) {
  const rnd = alea(joueurs * 100 + nb); let lancers = 0, max = 0, finies = 0;
  for (let p = 0; p < 60; p++) {
    let x = C.creer({ joueurs, nb, premier: p % joueurs }), n = 0, bon = true;
    while (x.gagnant == null && n < 5000) { const a = C.lancer(x, C.tirerDe(rnd)); x = a.etat; n++;
      if (a.evt.suite === "choix") { const b = C.jouer(x, C.choisir(x)); if (!b) { bon = false; break; } x = b.etat; }
      if (!C.etatValide(x)) { bon = false; break; } }
    if (bon && x.gagnant != null && x.pions[x.gagnant].every(v => v === C.MAISON)) finies++;
    lancers += n; max = Math.max(max, n);
  }
  ok(finies === 60, `${joueurs} joueurs × ${nb} chevaux : 60 parties de robots vont au bout (${Math.round(lancers / 60)} lancers en moyenne, ${max} au plus)`);
}
const tirages = Array.from({ length: 6000 }, ((rnd) => () => C.tirerDe(rnd))(alea(7)));
ok([1, 2, 3, 4, 5, 6].every(v => { const k = tirages.filter(x => x === v).length; return k > 850 && k < 1150; }), "le dé est équilibré (6 000 lancers)");

const R = C.RYTHME, dep = C.lancer(etat([[4, -1], [-1, -1]]), 5), av = C.jouer(dep.etat, 0);
ok(C.duree([dep.evt, av.evt]) === R.de + R.resultat + 5 * R.pas && R.pas >= 250 && C.duree([]) === 0, `rythme : un 5 joué se regarde en ${C.duree([dep.evt, av.evt]) / 1000} s (dé, résultat, puis un arrêt sur chacune des 5 cases)`);

console.log("8. Noms de robots");
const rndN = alea(42), noms = []; for (let i = 0; i < 3000; i++) noms.push(C.nomRobot(rndN, noms.slice(-3)));
ok(noms.every(n => typeof n === "string" && n.length >= 3 && n.length <= 16 && !/[<>"&]/.test(n)), "3 000 noms : tous entre 3 et 16 caractères, sans caractère interdit");
ok(new Set(noms).size > 2000, `les noms sont variés (${new Set(noms).size} noms différents sur 3 000)`);
ok(noms.every((n, i) => !noms.slice(Math.max(0, i - 3), i).some(d => d.toLowerCase() === n.toLowerCase())), "jamais deux fois le même nom autour d'un plateau");

console.log("9. Mémoire locale");
ok(JSON.stringify(C.lire("x")) === JSON.stringify({ salons: [], adversaires: 3, nb: 2, parties: 0, victoires: 0, solo: null }), "profil neuf : 3 adversaires, 2 chevaux, aucune partie");
C.reglages("x", { adversaires: 1, nb: 4 }); C.memoriserSalon("x", { code: "ABC123", titre: "Les cousins" }); C.memoriserSalon("x", { code: "ABC123", titre: "Les cousins" });
ok(C.lire("x").adversaires === 1 && C.lire("x").nb === 4 && C.lire("x").salons.length === 1, "réglages et salons gardés, sans doublon");
const part = C.creer({ joueurs: 2, nb: 2, premier: 0 });
C.garderSolo("x", { etat: part, sieges: [{ place: 0, pseudo: "Moi", bot: false, moi: true }, { place: 2, pseudo: "Zed", bot: true, moi: false }], lancers: 0 });
ok(C.lire("x").solo && C.lire("x").solo.sieges.length === 2, "partie rapide en cours gardée");
C.enregistrerPartie("x", true); C.oublierSalon("x", "ABC123");
ok(C.lire("x").parties === 1 && C.lire("x").victoires === 1 && C.lire("x").solo === null && C.lire("x").salons.length === 0 && C.lire("autre").parties === 0, "partie comptée, partie en cours effacée, salon oublié ; un profil ne voit pas l'autre");
memoire["quotidien_chevaux_x"] = "{\"solo\":{\"etat\":{\"pions\":\"x\"}},\"salons\":3}";
ok(C.lire("x").solo === null && C.lire("x").salons.length === 0, "contenu abîmé : on repart proprement, sans planter");
ok(!C.etatValide({ nb: 2, places: [0, 2], pions: [[99, -1], [-1, -1]], tour: 0, de: null, six: 0, gagnant: null, n: 0 }) && C.etatValide(part), "un état incohérent est refusé");

console.log(echecs ? `${echecs} échec(s) sur ${total}` : `Petits chevaux (moteur) : ${total} vérifications passent.`);
process.exit(echecs ? 1 : 0);
