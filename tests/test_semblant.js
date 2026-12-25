// FAUX-SEMBLANT, le moteur (semblant.js) : répartition des rôles, contrôle d'un indice, mémoire de l'appareil.
// node tests/test_semblant.js
const fs = require("fs"), path = require("path"), vm = require("vm");
let echecs = 0, total = 0;
const ok = (c, m, d) => { total++; console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
const stock = {}, w = {}, ctx = vm.createContext({ window: w, localStorage: { getItem: k => k in stock ? stock[k] : null, setItem: (k, v) => { stock[k] = v; } } });
const lire = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
vm.runInContext(lire("bac.js"), ctx); vm.runInContext(lire("semblant.js"), ctx);
const F = w.QuotidienSemblant, CAS = JSON.parse(lire("tests/semblant_cas.json"));

console.log("Répartition");
const attendu = { 3: "2,1,0", 4: "3,1,0", 5: "3,1,1", 6: "4,1,1", 7: "4,2,1", 8: "5,2,1", 9: "6,2,1", 10: "6,3,1" };
ok(Object.keys(attendu).every(n => String(F.repartition(Number(n))) === attendu[n]), "de 3 à 10 joueurs : la répartition conseillée du cahier des charges");
ok(Object.keys(attendu).every(n => { const [i, d, s] = F.repartition(Number(n)); return i + d + s === Number(n) && i > d + s && d + s >= 1; }), "elle compte tout le monde, avec au moins un infiltré et plus d'Initiés que d'infiltrés");
ok([3, 4, 5, 6, 7, 8, 9, 10].every(n => F.repartitions(n).every(([i, d, s]) => i + d + s === n && d + s >= 1 && i > d + s) && F.repartitions(n).some(r => String(r) === attendu[n])), "les répartitions proposées à l'hôte respectent la règle et contiennent la conseillée");
ok(F.repartitions(3).length === 2 && !F.possible(4, 1, 1) && !F.possible(5, 0, 0) && F.possible(5, 0, 2) && !F.possible(6, 3, 0) && !F.possible(5, 0.5, 1) && !F.possible(5, -1, 2), "à 3 : un Décalé ou un Sans-Mot ; jamais zéro infiltré, jamais l'égalité, jamais un nombre bancal");
ok(String(F.repartition(5, 0, 2)) === "3,0,2" && String(F.repartition(4, 0, 2)) === "3,1,0", "un choix devenu impossible (un joueur en moins) laisse la place à la répartition conseillée");

console.log("Indices");
const faux = CAS.indices.filter(([t, m, d, r]) => F.refus(t, m, d) !== r).map(c => [c, F.refus(c[0], c[1], c[2])]);
ok(!faux.length, `${CAS.indices.length} cas : mot secret, accents, pluriels, mots courts, indices déjà donnés, trop longs`, faux);
ok(CAS.paires.every(([a, b]) => F.refus(b, a, []) === null || F.contient(b, a)) && F.refus("Violon", "Guitare", []) === null, "un indice qui est le mot de l'autre camp n'est pas refusé : le refus ne renseigne jamais sur les autres");

console.log("Mémoire de l'appareil");
F.memoriserSalon("p", { code: "ABC234", titre: "Avec Bob" }); F.memoriserSalon("p", { code: "DEF567" }); F.memoriserSalon("p", { code: "ABC234", titre: "Avec Bob et Chloé" });
ok(JSON.stringify(F.memoire("p").salons) === JSON.stringify([{ code: "ABC234", titre: "Avec Bob et Chloé" }, { code: "DEF567", titre: "DEF567" }]), "les salons rejoints sont gardés, le plus récent d'abord, sans doublon");
for (let i = 0; i < 12; i++) F.memoriserSalon("p", { code: "S" + i }); F.oublierSalon("p", "S11");
ok(F.memoire("p").salons.length === 7 && F.memoire("p").salons[0].code === "S10", "huit au plus ; un salon disparu est oublié");
stock.quotidien_semblant_x = "{abîmé"; ok(F.memoire("x").salons.length === 0, "une mémoire abîmée n'empêche rien");
console.log(`\n${total - echecs}/${total} vérifications passées`); process.exit(echecs ? 1 : 0);
