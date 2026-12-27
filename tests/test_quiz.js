// QUIZ ÉCLAIR, le moteur (quiz.js) : points, bilan, distinctions, mémoire de l'appareil ; et le jugement des réponses de la
// base simulée, sur les mêmes cas que les vraies fonctions SQL. node tests/test_quiz.js
const fs = require("fs"), path = require("path"), vm = require("vm");
let echecs = 0, total = 0;
const ok = (c, m, d) => { total++; console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d).slice(0, 500))); if (!c) echecs++; };
const stock = {}, w = {}; vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "quiz.js"), "utf8"), vm.createContext({ window: w, localStorage: { getItem: k => k in stock ? stock[k] : null, setItem: (k, v) => { stock[k] = v; } } }));
const M = w.QuotidienQuiz, B = require("./quiz_banque.js"), S = require("./quiz_base.js"), th = (n, j, plus) => Object.assign({ g: "theme", t: "Thème " + n, i: "x", n, j, a: false, p: j ? n : 0 }, plus);
console.log("Jugement des réponses (mêmes cas que le serveur)");
{ const faux = B.JUGER.filter(([t, r, a, f, v]) => S.juger(t, r, a, f) !== v); ok(!faux.length, `${B.JUGER.length} réponses`, faux);
  const q = B.THEMES.flatMap(x => x.questions); ok(q.length === 80 && q.every(x => S.juger(x.reponse, x.reponse, x.autres, x.fausses) && x.fausses.length === 3 && x.fausses.every(f => !S.juger(f, x.reponse, x.autres, x.fausses))), "banque de test : la bonne réponse passe, les trois fausses jamais"); }
console.log("Points");
ok(M.vaut(7, false, false) === 7 && M.vaut(7, true, false) === 4 && M.vaut(1, true, false) === 1 && M.vaut(10, false, true) === 20 && M.vaut(7, true, true) === 8, "la note, sa moitié arrondie au-dessus avec l'aide, le double à la fin");
console.log("Bilan");
{ const p = (l) => (M.bilan(l).profil || {}).nom;
  ok(M.bilan([]).profil === null && M.bilan(null).nb === 0 && !p([th(5, true), th(5, true), th(5, true)]), "trop peu de manches : aucun profil");
  ok(p([2, 3, 4, 3].map(n => th(n, true))) === "Prudent" && p([7, 8, 6, 9].map((n, i) => th(n, i < 3))) === "Lucide" && p([8, 9, 7, 6].map(n => th(n, false))) === "Téméraire" && p([3, 2, 4, 3].map(n => th(n, false))) === "En rodage" && p([5, 6, 4, 5].map((n, i) => th(n, i % 2))) === "Équilibré", "les cinq profils");
  const b = M.bilan([th(3, true), th(9, false), th(8, true), { g: "nombre", t: "Au plus près", n: null, j: true, p: 5 }]); ok(b.nb === 3 && b.justes === 2 && b.coup.n === 8 && b.moyenne === 20 / 3, "« au plus près » ne compte pas dans les notes", b); }
console.log("Distinctions");
{ const a = { camp: 0, histo: [th(9, false), th(9, true), th(9, false)] }, b = { camp: 1, histo: [th(2, true), th(3, true), th(2, true)] }, d = M.distinctions([a, b]);
  ok(d.length === 3 && d[0].camp === 0 && d[1].camp === 1 && d[2].camp === 0 && d[1].detail === "3 sur 3", "culotté, fiable, beau coup", d); ok(M.distinctions([a, { camp: 1, histo: a.histo }]).length === 0, "jamais à égalité"); ok(M.distinctions([a]).length === 0 && M.distinctions([a, { camp: 1, histo: [] }]).length === 0, "jamais tout seul"); }
console.log("Mémoire de l'appareil");
{ for (let i = 0; i < 12; i++) M.memoriserSalon("p", { code: "S" + i }); M.memoriserSalon("p", { code: "S9", titre: "Avec Bob" }); M.oublierSalon("p", "S11"); ok(M.memoire("p").salons.length === 7 && M.memoire("p").salons[0].titre === "Avec Bob", "les salons rejoints, le plus récent d'abord, huit au plus");
  ok(!M.noterSolo("p", 7, 20) && M.noterSolo("p", 7, 25) && !M.noterSolo("p", 7, 25) && !M.noterSolo("p", 12, 9) && M.memoire("p").records[7] === 25 && M.memoire("p").parties === 4, "record par longueur : la première partie n'en bat aucun");
  M.reglerSeul("p", { manches: 12, familles: ["loisir"], calme: true }); const s = M.memoire("p").seul; ok(s.manches === 12 && s.familles.join() === "loisir" && s.calme, "réglages gardés"); M.reglerSeul("p", { manches: 99, familles: ["inconnue"] }); ok(M.memoire("p").seul.manches === 7 && M.memoire("p").seul.familles.length === M.FAMILLES.length, "un réglage impossible revient à la normale");
  M.memoriserSolo("p", { code: "ABC", titre: "Manche 2 sur 7" }); ok(M.memoire("p").solo.code === "ABC", "partie seul à reprendre"); M.oublierSalon("p", "ABC"); ok(!M.memoire("p").solo, "partie seul oubliée"); stock.quotidien_quiz_x = "{abîmé"; ok(M.memoire("x").salons.length === 0 && M.memoire("x").seul.manches === 7, "une mémoire abîmée n'empêche rien"); }
{ M.reglerSeul("p", { choix: true }); ok(M.memoire("p").seul.choix && !M.noterSolo("p", M.cleRecord(7, true), 40) && M.memoire("p").records["7c"] === 40 && M.memoire("p").records[7] === 25, "4 choix : réglage gardé, record à part"); }
{ const ec = (b) => ({ g: "eclair", t: "Drapeaux", b, p: b }), a = { camp: 0, histo: [ec(5), ec(4)] }, z = { camp: 1, histo: [ec(5), ec(2)] }, d = M.distinctions([a, z]); ok(M.bilan(a.histo).vus === 9 && M.bilan(a.histo).eclairs === 10 && M.bilan(a.histo).nb === 0, "manches éclair : comptées à part"); ok(d.length === 1 && d[0].camp === 0 && /globe/.test(d[0].titre) && /^9 /.test(d[0].detail), "le globe-trotteur", d);
  M.reglerSeul("p", { jeu: "drapeaux" }); ok(M.memoire("p").seul.jeu === "drapeaux" && M.cleRecord(7, true, "drapeaux") === "7d" && M.cleRecord(7, true, "capitales") === "7k" && M.cleRecord(7, true, "tout") === "7c" && M.famille("eclair").nom === "Manche éclair", "que des drapeaux : réglage gardé, record à part"); M.reglerSeul("p", { jeu: "x" }); ok(M.memoire("p").seul.jeu === "tout", "un programme inconnu revient à la normale"); }
console.log(`\n${total - echecs}/${total} vérifications passées`); process.exit(echecs ? 1 : 0);
