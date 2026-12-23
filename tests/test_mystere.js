// Tests unitaires du mini-jeu « Le mot mystère » (node tests/test_mystere.js).
const path = require("path"), fs = require("fs");
const memoire = {};
global.window = global;
global.localStorage = { getItem: k => (k in memoire ? memoire[k] : null), setItem: (k, v) => { memoire[k] = String(v); }, removeItem: k => { delete memoire[k]; } };
const B = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "mystere.json"), "utf8"));
// Les deux fichiers que charge la page : la banque générée et le dictionnaire.
require(path.join(__dirname, "..", "mystere_banque.js"));
require(path.join(__dirname, "..", "mystere_mots.js"));
require(path.join(__dirname, "..", "mystere.js"));
const M = window.QuotidienMystere, D = window.QUOTIDIEN_MYSTERE_MOTS;
let ko = 0; const ok = (c, m) => { console.log((c ? "  OK   " : "  ÉCHEC ") + m); if (!c) ko++; };
const jouer = (p, mots) => mots.map(m => M.proposer(p, m));

console.log("1. Banque et dictionnaire");
const copie = Object.assign({}, B); delete copie._note;
ok(JSON.stringify(window.QUOTIDIEN_MYSTERE) === JSON.stringify(copie), "mystere_banque.js est à jour avec mystere.json");
ok(B.jour.length >= 100 && B.libres.length >= 100, `${B.jour.length} mots du jour, ${B.libres.length} mots libres`);
const sj = B.jour.map(e => M.normaliser(e.mot)), sl = B.libres.map(e => M.normaliser(e.mot));
ok(new Set(sj.concat(sl)).size === sj.length + sl.length, "aucun mot en double, et aucun mot libre au calendrier");
ok(sj.concat(sl).every(m => /^[A-Z]{5,7}$/.test(m)), "tous les mots ont 5 à 7 lettres une fois les accents retirés");
ok(M.dicoPret() && [5, 6, 7].every(L => D[L].length % L === 0 && D[L].length / L > 5000), `dictionnaire chargé : ${[5, 6, 7].map(L => D[L].length / L + " mots de " + L + " lettres").join(", ")}`);
ok([5, 6, 7].every(L => { for (let i = L; i < D[L].length; i += L) if (D[L].substr(i - L, L) >= D[L].substr(i, L)) return false; return true; }), "dictionnaire trié, sans doublon (la recherche par dichotomie en dépend)");
ok(sj.concat(sl).every(m => M.estMot(m)), "chaque mot à trouver est une proposition acceptée");
ok(["MANGE", "CHATS", "COEUR", "ECOLE", "JARDIN", "FROMAGE", "PIXEL", "SELFIE"].every(m => M.estMot(m)), "mots courants, formes conjuguées, pluriels et ajouts acceptés (MANGE, CHATS, COEUR, PIXEL…)");
ok(["AAAAA", "ZZZZZZ", "QWERTY", "ABCDEFG", "JARDI", "JARDINS"].filter(m => M.estMot(m)).join() === "JARDINS", "suites de lettres refusées (AAAAA, QWERTY…), et un mot n'est cherché que dans sa longueur");
ok(M.estMot("PIXEL", {}) && !M.estMot("MANGE", {}) && !M.dicoPret({}) && !M.dicoPret(null) === !window.QUOTIDIEN_MYSTERE_MOTS, "sans dictionnaire : seuls les mots de la banque et les ajouts sont connus");

console.log("2. Accents et saisie");
ok(M.normaliser("crêpe") === "CREPE" && M.normaliser("Œuvre") === "OEUVRE" && M.normaliser("garçon") === "GARCON" && M.normaliser("  é-t'é 2 ") === "ETE", "É = E, Ç = C, Œ = OE ; chiffres, espaces et signes retirés");

console.log("3. Marques des lettres");
ok(M.noter("SAPIN", "SAPIN") === "bbbbb", "mot trouvé : toutes les lettres bien placées");
ok(M.noter("LIVRE", "SAPIN") === "amaaa", "I est dans SAPIN, mais ailleurs ; les autres lettres sont absentes");
ok(M.noter("PAPAS", "APPEL") === "mmbaa", "lettres en double : un seul P reste à placer, le second A est absent");
ok(M.noter("ELEVE", "REINE") === "maaab", "ÉLÈVE contre REINE : le dernier E est bien placé, un seul autre E est « ailleurs » (REINE n'en a que deux)");
ok(M.noter("ALLEE", "BELLE") === "ambmb", "ALLÉE contre BELLE : un L bien placé et l'autre ailleurs, un E bien placé et l'autre ailleurs");
ok(M.noter("SALADE", "BANANE") === "ababab" && M.noter("TOMATES", "FROMAGE") === "ammmama", "mots de 6 et 7 lettres");
let coherent = true;
for (let g = 0; g < 400; g++) { const r = M.aleatoire(g), a = sj[Math.floor(r() * sj.length)], b = sj.filter(x => x.length === a.length)[Math.floor(r() * sj.filter(x => x.length === a.length).length)];
  const n = M.noter(a, b); const cpt = (s, c) => s.split(c).length - 1;
  for (const c of new Set(a)) { const marques = [...a].filter((x, i) => x === c && n[i] !== "a").length; if (marques !== Math.min(cpt(a, c), cpt(b, c))) coherent = false; }
  if ([...a].some((x, i) => (x === b[i]) !== (n[i] === "b"))) coherent = false; }
ok(coherent, "400 paires tirées dans la banque : une lettre est marquée (bien placée ou ailleurs) autant de fois qu'elle est dans les deux mots, jamais plus");
const cl = M.clavier(["LIVRE", "PIANO", "SATIN"], "SAPIN");
ok(cl.L === "a" && cl.I === "b" && cl.P === "m" && cl.S === "b" && cl.T === "a" && cl.N === "b" && cl.A === "b" && cl.Z === undefined, "clavier : chaque lettre garde sa meilleure marque (I d'abord ailleurs, puis bien placée)");

console.log("4. Mot du jour");
const j1 = M.motDuJour("2026-12-23"), j2 = M.motDuJour("2026-12-24");
ok(j1.numero === 1 && j1.mot === "SAPIN" && j1.longueur === 5 && j2.numero === 2 && j2.mot === "CADEAU", "23/12/2026 : mot n° 1 (SAPIN), 24/12 : n° 2 (CADEAU, 6 lettres)");
ok(M.motDuJour("2027-01-06").mot === "GALETTE" && M.motDuJour("2027-02-02").affiche === "CRÊPE" && M.motDuJour("2027-02-02").mot === "CREPE" && M.motDuJour("2027-05-01").mot === "MUGUET", "mots posés sur leur date (galette le 6 janvier, crêpe le 2 février avec son accent à l'affichage, muguet le 1er mai)");
ok(JSON.stringify(M.motDuJour("2027-03-10")) === JSON.stringify(M.motDuJour("2027-03-10")) && M.motDuJour("2027-03-10").mot !== M.motDuJour("2027-03-11").mot, "même jour → même mot pour tout le monde ; le lendemain, un autre");
const N = B.jour.length, fin = new Date(Date.UTC(2026, 11, 23) + N * 864e5).toISOString().slice(0, 10);
ok(M.motDuJour(fin).mot === "SAPIN" && M.motDuJour(fin).numero === N + 1, `au bout des ${N} mots, le calendrier recommence et le numéro continue (n° ${N + 1})`);
ok(M.motDuJour("2027-03-28").numero === 96 && M.motDuJour("2027-03-29").numero === 97 && M.motDuJour("2026-10-25").numero - M.motDuJour("2026-10-24").numero === 1, "changements d'heure : un jour = un numéro, sans saut ni doublon");
let voisins = 0; for (let k = 1; k < N; k++) if (sj[k][0] === sj[k - 1][0]) voisins++;
ok(voisins === 0, "deux jours de suite ne commencent jamais par la même lettre");
ok(new Set(sj.map(m => m.length)).size === 3, "des mots de 5, 6 et 7 lettres au calendrier");

console.log("5. Mots libres");
const l1 = M.tirerLibre([], 7);
ok(sl.includes(l1.mot) && !sj.includes(l1.mot) && JSON.stringify(M.tirerLibre([], 7)) === JSON.stringify(l1), "un mot libre n'est jamais un mot du calendrier ; même graine → même mot");
let neuf = true; const dejaVus = sl.slice(0, sl.length - 3); for (let g = 0; g < 80; g++) if (dejaVus.includes(M.tirerLibre(dejaVus, g).mot)) neuf = false;
ok(neuf, "les mots déjà joués ne reviennent pas tant qu'il en reste de nouveaux");
ok(sl.includes(M.tirerLibre(sl, 3).mot), "tout a été joué : le tour recommence");

console.log("6. Une partie");
let p = M.nouvellePartie("jour", j1, "2026-12-23");
ok(M.proposer(p, "SAP").raison === "court" && M.proposer(p, "SAPINS").raison === "long" && M.proposer(p, "XQZWK").raison === "inconnu" && p.essais.length === 0, "proposition trop courte, trop longue ou inconnue : refusée, aucun essai compté");
let r = M.proposer(p, "livre");
ok(r.ok && r.note === "amaaa" && !r.fini && p.essais.join() === "LIVRE", "LIVRE accepté (minuscules comprises) : essai compté, marques rendues");
ok(M.proposer(p, "LIVRE").raison === "deja" && p.essais.length === 1, "le même mot deux fois : refusé, pas d'essai perdu");
ok(!M.indiceOuvert(p), "l'indice est fermé après un seul essai");
M.proposer(p, "PIANO");
ok(M.indiceOuvert(p) && M.fiche(p).indice === j1.indice && /décembre/.test(M.fiche(p).indice), "il s'ouvre après le 2e essai : « " + M.fiche(p).indice + " »");
r = M.proposer(p, "sapin");
ok(r.ok && r.gagne && r.fini && p.fini && p.gagne && p.essais.length === 3 && M.proposer(p, "LAPIN").raison === "fini", "SAPIN au 3e essai : gagné, partie finie, plus aucune proposition");
ok(M.textePartage(p) === "QUOTIDIEN · Mot mystère n° 1 : 3/6 · sans indice\n⬛🟠⬛⬛⬛\n🟠🟠🟠🟠⬛\n🟩🟩🟩🟩🟩" && !/SAPIN/.test(M.textePartage(p)), "texte à partager : numéro, score, une ligne par essai, jamais le mot");
let q = M.nouvellePartie("jour", j1, "2026-12-23");
const six = ["LIVRE", "PIANO", "TABLE", "ROUTE", "NUAGE", "GLACE"]; const rs = jouer(q, six);
ok(rs.every(x => x.ok) && rs[5].fini && !rs[5].gagne && q.fini && !q.gagne && /raté · sans indice/.test(M.textePartage(q)), "six essais sans trouver : perdu");
ok(M.proposer(M.nouvellePartie("jour", j1, "2026-12-23"), "MANGE", {}).raison === "dico" && M.proposer(M.nouvellePartie("jour", j1, "2026-12-23"), "SAPIN", {}).gagne, "dictionnaire pas encore chargé : la proposition attend (« dico »), sauf pour un mot de la banque");

console.log("7. Mémoire, série et trophées");
const jourN = (n) => new Date(Date.UTC(2026, 11, 23) + (n - 1) * 864e5).toISOString().slice(0, 10);
const gagner = (profil, n, essais, indice) => { const iso = jourN(n), m = M.motDuJour(iso), pa = M.nouvellePartie("jour", m, iso); pa.indiceVu = !!indice;
  const leurres = sj.filter(x => x.length === m.longueur && x !== m.mot).slice(0, essais - 1); jouer(pa, leurres.concat(m.mot)); M.garder(profil, pa); return M.terminer(profil, pa); };
const perdre = (profil, n) => { const iso = jourN(n), m = M.motDuJour(iso), pa = M.nouvellePartie("jour", m, iso); jouer(pa, sj.filter(x => x.length === m.longueur && x !== m.mot).slice(0, 6)); return M.terminer(profil, pa); };
ok(M.lire("t").joues === 0 && M.partieDuJour("t", jourN(1)) === null && M.libreEnCours("t") === null, "profil neuf : rien de joué, rien en cours");
let pa = M.nouvellePartie("jour", j1, jourN(1)); M.proposer(pa, "LIVRE"); M.garder("t", pa);
ok(M.partieDuJour("t", jourN(1)).essais.join() === "LIVRE" && M.partieDuJour("t", jourN(2)) === null && M.lire("t").joues === 0, "partie du jour gardée après un essai ; le lendemain, elle n'est plus celle du jour ; rien n'est compté avant la fin");
let t = gagner("t", 1, 3);
ok(t.badges.map(b => b.id).join() === "premier,eclair" && t.etat.joues === 1 && t.etat.trouves === 1 && t.etat.serie === 1 && t.etat.repartition.join() === "0,0,1,0,0,0", "mot trouvé en 3 essais : trophées « Premier mot » et « Coup d'éclat », série de 1");
ok(M.partieDuJour("t", jourN(1)).fini && M.partieDuJour("t", jourN(1)).compte, "la partie finie reste visible toute la journée");
const encore = M.terminer("t", M.partieDuJour("t", jourN(1)));
ok(encore.deja && M.lire("t").joues === 1 && M.lire("t").dernieres.length === 1, "une partie n'est comptée qu'une fois");
t = gagner("t", 2, 5, true);
ok(t.etat.serie === 2 && t.etat.sansIndice === 1 && t.badges.length === 0, "le lendemain, avec l'indice : série de 2, « sans indice » inchangé");
ok(M.serieActuelle(M.lire("t"), jourN(2)) === 2 && M.serieActuelle(M.lire("t"), jourN(3)) === 2 && M.serieActuelle(M.lire("t"), jourN(4)) === 0, "la série tient encore le lendemain tant que le mot du jour n'est pas joué ; un jour sauté, elle retombe à zéro");
t = gagner("t", 4, 4);
ok(t.etat.serie === 1 && t.etat.record === 2, "un jour sauté : la série repart à 1, le record reste à 2");
t = perdre("t", 5);
ok(t.etat.serie === 0 && t.etat.joues === 4 && t.etat.trouves === 3 && t.etat.dernieres[0].gagne === false, "mot raté : série à zéro, compté parmi les mots joués");
for (let n = 6; n <= 12; n++) t = gagner("t", n, 4);
ok(t.etat.serie === 7 && t.etat.record === 7 && t.badges.some(b => b.id === "semaine") && M.lire("t").badges.tete_froide, "sept jours de suite : « Sept à la suite » ; cinq mots sans indice : « Tête froide »");
ok(t.etat.repartition.reduce((a, b) => a + b, 0) === t.etat.trouves && t.etat.dernieres.length === 10, "répartition des essais = mots trouvés ; dix derniers résultats gardés");
// Mot libre
const lb = M.nouvellePartie("libre", l1); M.proposer(lb, sl.find(x => x.length === l1.longueur && x !== l1.mot)); M.garder("t", lb);
ok(M.libreEnCours("t").mot === l1.mot && M.lire("t").joues === 11, "mot libre gardé en cours, sans toucher aux mots du jour");
const vieux = JSON.parse(memoire.quotidien_mystere_t); vieux.libre.maj = Date.now() - 25 * 3600 * 1000; memoire.quotidien_mystere_t = JSON.stringify(vieux);
ok(M.libreEnCours("t") === null && M.lire("t").libre === null, "au-delà de 24 heures, le mot libre en cours est abandonné");
M.proposer(lb, l1.mot); const tl = M.terminer("t", lb);
ok(tl.etat.libresJoues === 1 && tl.etat.libresTrouves === 1 && tl.etat.vus.join() === l1.mot && tl.etat.serie === 7 && tl.etat.joues === 11 && tl.badges.length === 0 && M.terminer("t", lb).deja, "mot libre trouvé : compté à part, ni série ni trophée ; compté une seule fois");
ok(/mot libre\) : 2\/6/.test(M.textePartage(lb)), "texte à partager d'un mot libre : sans numéro");
memoire.quotidien_mystere_x = "[1,2"; ok(M.lire("x").joues === 0, "mémoire abîmée : on repart de zéro, sans erreur");
memoire.quotidien_mystere_y = JSON.stringify({ jour: { type: "jour", iso: jourN(1), mot: "SAPIN", essais: ["TROPLONG"] }, repartition: [1, 2] });
ok(M.lire("y").jour === null && M.lire("y").repartition.length === 6, "partie gardée incohérente : ignorée");
ok(!Object.keys(memoire).some(k => /journal/.test(k)), "aucune écriture dans le journal de progression (pas d'XP)");

console.log(ko ? `${ko} échec(s)` : "Mot mystère : tous les tests passent.");
process.exit(ko ? 1 : 0);
