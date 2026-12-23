// Tests du moteur « Dames » (dames.js) : règles du jeu de dames international, robot à trois niveaux, mémoire locale.
// Lancer : node tests/test_dames.js
const fs = require("fs"), path = require("path"), vm = require("vm");
const mem = {}, window = { document: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "dames.js"), "utf8"), { window, Date, Math, localStorage: { getItem: k => mem[k] || null, setItem: (k, v) => { mem[k] = v; } } });
const D = window.QuotidienDames; let echecs = 0;
const ok = (c, m, d) => { console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
let g = 7; const rnd = () => { g = (g * 1103515245 + 12345) % 2147483648; return g / 2147483648; };
// Une position : les cases des blancs, puis des noirs, par leur numéro officiel (1 à 50) ; « D » devant une dame.
const pos = (blancs, noirs) => { const t = Array(50).fill("."); [[blancs, "b", "B"], [noirs, "n", "N"]].forEach(([l, pion, dame]) => l.forEach(x => { const d = String(x)[0] === "D"; t[Number(d ? String(x).slice(1) : x) - 1] = d ? dame : pion; })); return t.join(""); };
const coups = (blancs, noirs, camp) => D.coupsDe(pos(blancs, noirs), camp || 0).join(" ");

console.log("Règles");
const e0 = D.lire("");
ok(e0.coups.length === 9 && e0.camp === 0 && e0.gagnant === null && e0.nb.join() === "20,20" && D.texte(e0.cases) === "n".repeat(20) + ".".repeat(10) + "b".repeat(20), "départ : 20 pions chacun, 9 coups pour les blancs");
ok([1, 2, 3, 4, 5, 6].map(n => D.compter(n)).join() === "9,81,658,4265,27117,167140", "nombre de parties possibles en 1 à 6 coups : les valeurs connues du jeu international");
// Deux positions de référence (dames, rafles, prise majoritaire). Les valeurs publiées confondent les rafles qui
// partent et arrivent aux mêmes cases en prenant les mêmes pièces : on les confond aussi pour comparer.
const L = D.LIG, C = D.COL, idx = (l, c) => l * 5 + (c >> 1);
function jouerTexte(p, code) {
  const t = p.split(""), ch = code.match(/../g).map(x => Number(x) - 1), pris = []; let pc = t[ch[0]]; t[ch[0]] = ".";
  for (let i = 1; i < ch.length; i++) { const a = ch[i - 1], b = ch[i], dl = Math.sign(L(b) - L(a)), dc = Math.sign(C(b) - C(a)); for (let l = L(a) + dl, c = C(a) + dc; l !== L(b); l += dl, c += dc) if (t[idx(l, c)] !== ".") pris.push(idx(l, c)); }
  pris.forEach(x => { t[x] = "."; }); const a = ch[ch.length - 1]; if (pc === "b" && a < 5) pc = "B"; if (pc === "n" && a >= 45) pc = "N"; t[a] = pc;
  return [t.join(""), ch[0] + ">" + a + ":" + pris.sort((x, y) => x - y).join()];
}
function compterSansDoublon(p, c, n) { const vus = new Set(); let tot = 0; for (const code of D.coupsDe(p, c)) { const [q, cle] = jouerTexte(p, code); if (vus.has(cle)) continue; vus.add(cle); tot += n <= 1 ? 1 : compterSansDoublon(q, 1 - c, n - 1); } return tot; }
const ref1 = pos([6, 9, 10, 11, 20, 21, 22, 23, 30, "D31", 33, 37, 41, 42, 43, 44, 46], ["D17", "D24"]), ref2 = pos([25, 27, 28, 30, 32, 33, 34, 35, 37, 38], [12, 13, 14, 16, 18, 19, 21, 23, 24, 26]);
ok([1, 2, 3, 4].map(n => compterSansDoublon(ref1, 1, n)).join() === "14,55,1168,5432", "position de référence avec deux dames noires : 14, 55, 1168, 5432");
ok([1, 2, 3, 4, 5].map(n => compterSansDoublon(ref2, 0, n)).join() === "6,12,30,73,215", "position de référence sans dame : 6, 12, 30, 73, 215");
ok(coups([28, 45], [23]) === "2819", "prendre est obligatoire : le pion libre ne peut pas bouger", coups([28, 45], [23]));
ok(coups([28], [33]) === "2839", "un pion prend aussi vers l'arrière", coups([28], [33]));
ok(coups([28], [23, 13, 32]) === "281908", "il faut prendre le plus de pièces possible (2 plutôt que 1)", coups([28], [23, 13, 32]));
ok(coups(["D46"], [28]) === "4605 4610 4614 4619 4623", "la dame prend à distance et se pose où elle veut derrière la pièce", coups(["D46"], [28]));
ok(coups(["D46"], []) === "4605 4610 4614 4619 4623 4628 4632 4637 4641", "la dame se déplace d'autant de cases qu'elle veut", coups(["D46"], []));
ok(coups(["D46", 37], []).split(" ").filter(c => c.startsWith("46")).join() === "4641", "elle ne saute pas ses propres pièces");
ok(coups(["D46"], [37, 32]) === "4641" && coups(["D41"], [46]).split(" ").every(c => c.length === 4 && c !== "4146"), "ni deux pièces qui se suivent, ni une pièce dans le coin", [coups(["D46"], [37, 32]), coups(["D41"], [46])]);
ok(coups(["D26"], [37, 43, 29, 41]) === "26483401 26483407 26483412 26483418 26483423", "les pièces prises restent sur le damier jusqu'à la fin de la rafle : elles barrent le passage", coups(["D26"], [37, 43, 29, 41]));
ok(coups(["D28"], [22, 12, 13, 23]).split(" ").every(c => c.length === 10) && coups(["D28"], [22, 12, 13, 23]).includes("2817081928"), "une rafle peut repasser par sa case de départ", coups(["D28"], [22, 12, 13, 23]));
const promo = D.lire("130211", pos([13], [8, 7, 50]) + "0"), promo2 = D.lire("0701", pos([7], [50]) + "0");
ok(promo && promo.cases[10] === 1 && promo.dernier.pris.join() === "7,6" && !promo.dernier.promu, "un pion qui passe par la dernière rangée pendant une rafle reste pion");
ok(promo2 && promo2.cases[0] === 2 && promo2.dernier.promu && promo2.dames.join() === "1,0", "un pion qui finit son coup sur la dernière rangée devient dame");
ok(coups([], [44], 1) === "4449 4450" && coups([7], [], 0) === "0701 0702", "les noirs descendent, les blancs montent");
const sansPiece = D.lire("", pos([], [1]) + "0"), bloque = D.lire("", pos([6], [1, 2]) + "0"), gagne = D.lire("2819", pos([28], [23]) + "0");
ok(sansPiece.gagnant === 1 && sansPiece.fin === "prise" && bloque.gagnant === 1 && bloque.fin === "bloque" && gagne.gagnant === 0 && gagne.fin === "prise" && !gagne.coups.length, "plus de pièce, ou plus de coup : perdu");
ok(D.lire("3228 1923 2819") && D.lire("3228 1923 2819").liste.join(" ") === "32-28 19-23 28×19" && D.lire("3228 1923 2819").nb.join() === "20,19", "une partie se lit coup par coup, avec sa notation");
ok(D.lire("3228 1923 3329") === null && D.lire("3226") === null && D.lire("1923") === null && D.lire("32-28") === null && D.lire("322") === null && D.lire(null) === null && D.lire("2819", pos([28], [23]) + "0 ") === null,
  "prise oubliée, coup impossible, coup des noirs en premier, écriture inattendue : refusés");
ok(D.jouable("", "3228") && !D.jouable("", "3226") && !D.jouable("3228", "3127") && D.jouable("3228 1923", "2819") && !D.jouable("3228 1923", "3126"), "coups jouables");

console.log("Parties nulles");
// La même position trois fois : deux dames de chaque côté vont et viennent.
const duo = pos(["D47", "D49"], ["D2", "D4"]) + "0", va = ["4742", "0207", "4247", "0702"];
const rep7 = D.lire(va.concat(va).slice(0, 7).join(" "), duo), rep8 = D.lire(va.concat(va).join(" "), duo);
ok(rep7 && rep7.gagnant === null && rep8 && rep8.gagnant === "nul" && rep8.fin === "repetition", "la même position pour la troisième fois : nulle", rep8 && rep8.fin);
// Les autres règles : des parties depuis une position qui s'y prête, jusqu'à en trouver une de chaque sorte. Les deux
// camps jouent au hasard, mais prudemment : sans rien donner à prendre et sans répéter la position, quand c'est possible.
function hasard(depuis, veut, essais) {
  for (let k = 0; k < essais; k++) { let s = ""; for (;;) { const e = D.lire(s, depuis); if (!e) return { erreur: s }; if (e.gagnant !== null) { if (e.fin === veut) return { s, e }; break; }
    const apres = (m) => D.lire(s + (s ? " " : "") + m.code, depuis), surs = e.coups.filter(m => { const x = apres(m); return x.gagnant === null && !x.coups[0].pris.length; }), l = surs.length ? surs : e.coups;
    s += (s ? " " : "") + l[Math.floor(rnd() * l.length)].code; } }
  return null;
}
const d25 = pos(["D46", "D47", 45], ["D4", "D5", 6]) + "0", n25 = hasard(d25, "25coups", 300);
ok(n25 && n25.e.gagnant === "nul" && n25.e.n >= 50 && D.lire(n25.s.split(" ").slice(0, -1).join(" "), d25).gagnant === null, "25 coups chacun sans prise ni coup de pion : nulle", n25 && n25.e.n);
const d16 = pos(["D46", "D47", "D48"], ["D3"]) + "1", n16 = hasard(d16, "16coups", 300);
ok(n16 && n16.e.n === 32 && n16.e.nb.join() === "3,1" && D.lire(n16.s.split(" ").slice(0, -1).join(" "), d16).gagnant === null, "une dame seule contre trois pièces dont une dame : nulle après 16 coups chacun", n16 && n16.e.n);
const d5 = pos(["D46", 45], ["D3"]) + "1", n5 = hasard(d5, "5coups", 300);
ok(n5 && n5.e.n === 10 && D.lire(n5.s.split(" ").slice(0, -1).join(" "), d5).gagnant === null, "une dame seule contre une dame et un pion : nulle après 5 coups chacun", n5 && n5.e.n);
const fins = {}; let faux = 0, total = 0;
for (let k = 0; k < 400; k++) { let s = ""; for (;;) { const e = D.lire(s); if (!e) { faux++; break; } if (e.gagnant !== null) { fins[e.fin] = (fins[e.fin] || 0) + 1; total += e.n;
    if (e.coups.length || (e.gagnant !== "nul" && e.gagnant !== (e.n - 1) % 2) || (e.fin === "prise" && e.nb[1 - e.gagnant] !== 0) || (e.fin === "bloque" && e.nb[1 - e.gagnant] === 0)) faux++; break; }
  s += (s ? " " : "") + e.coups[Math.floor(rnd() * e.coups.length)].code; } }
ok(!faux && fins.prise > 0 && fins.bloque > 0, `400 parties au hasard : toujours une fin cohérente (${JSON.stringify(fins)}, ${Math.round(total / 400)} coups en moyenne)`);

console.log("Robot");
const mat1 = pos([28, 40], [23]) + "0";
for (const niv of ["facile", "intermediaire", "expert"]) ok(D.choisir("3228 1923", niv, { rnd, temps: 60 }) === "2819", `${niv} : prend quand c'est obligatoire`);
ok(D.choisir("2819", "expert", { temps: 60 }) === null && D.lire("2819", mat1).gagnant === 0, "partie finie : aucun coup");
let legal = true;
function duel(a, b, nb) { const v = { [a]: 0, [b]: 0, nul: 0 };
  for (let k = 0; k < nb; k++) { const q = k % 2 ? [b, a] : [a, b]; let s = ""; for (;;) { const e = D.lire(s); if (e.gagnant !== null) { v[e.gagnant === "nul" ? "nul" : q[e.gagnant]]++; break; } const c = D.choisir(s, q[e.camp], { rnd, temps: 50 }); if (!D.jouable(s, c)) { legal = false; return v; } s += (s ? " " : "") + c; } } return v; }
const d1 = duel("intermediaire", "facile", 30), d2 = duel("expert", "intermediaire", 8), d3 = duel("expert", "facile", 8);
ok(d1.intermediaire >= 25, "intermédiaire bat facile", d1); ok(d2.expert >= 6 && d2.intermediaire <= 1, "expert bat intermédiaire, même avec 50 ms par coup", d2); ok(d3.expert === 8, "expert bat toujours facile", d3);
console.log("       ", JSON.stringify([d1, d2, d3])); ok(legal, "aucun coup interdit");
const t0 = Date.now(); D.choisir("3228 1923 2819 1423", "expert"); ok(Date.now() - t0 < 1300, "expert : répond en une seconde environ", Date.now() - t0);
const c1 = D.choisir("", "expert", { temps: 5000, rnd }); ok(D.jouable("", c1), "premier coup de l'expert : un coup permis", c1);
ok(D.coupsDe(ref1, 1).length > 14, "plusieurs chemins pour une même rafle : tous sont acceptés (le robot, lui, n'en regarde qu'un)");

console.log("Mémoire locale");
D.garderSolo("x", { coups: "3228 1923", niveau: "expert", moi: 1 }); ok(D.memoire("x").solo.coups === "3228 1923", "partie seul gardée");
D.enregistrerPartie("x", "expert", "gagne"); D.enregistrerPartie("x", "expert", "nul"); D.enregistrerPartie("x", "facile", "perdu");
const m = D.memoire("x"); ok(m.solo === null && m.bilans.expert.parties === 2 && m.bilans.expert.victoires === 1 && m.bilans.expert.nuls === 1 && m.bilans.facile.parties === 1 && m.bilans.facile.victoires === 0, "bilan par niveau, partie finie oubliée", m);
for (let i = 0; i < 10; i++) D.memoriserSalon("x", { code: "C" + i, titre: "T" }); D.memoriserSalon("x", { code: "C5" }); ok(D.memoire("x").salons.length === 8 && D.memoire("x").salons[0].code === "C5", "8 parties entre amis au plus, la dernière d'abord");
D.oublierSalon("x", "C5"); ok(D.memoire("x").salons.length === 7 && !D.memoire("x").salons.some(s => s.code === "C5"), "un duel introuvable est oublié");
mem.quotidien_dames_y = "[1"; mem.quotidien_dames_z = JSON.stringify({ solo: { coups: "3226", niveau: "expert", moi: 0 }, salons: 3, bilans: 4 });
ok(D.memoire("y").salons.length === 0 && D.memoire("z").solo === null, "mémoire abîmée : on repart de zéro");
mem.quotidien_dames_w = JSON.stringify({ solo: { coups: "3228", niveau: "expert", moi: 0, maj: Date.now() - 25 * 3600 * 1000 } }); ok(D.memoire("w").solo === null, "partie laissée plus de 24 heures : abandonnée");
console.log(echecs ? `\n${echecs} ÉCHEC(S)` : "\nTout est bon."); process.exit(echecs ? 1 : 0);
