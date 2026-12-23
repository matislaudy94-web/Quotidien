// Tests unitaires du mini-jeu « Mots cachés » (node tests/test_caches.js).
const path = require("path"), fs = require("fs");
const memoire = {};
global.window = global;
global.localStorage = { getItem: k => (k in memoire ? memoire[k] : null), setItem: (k, v) => { memoire[k] = String(v); }, removeItem: k => { delete memoire[k]; } };
window.QUOTIDIEN_CACHES = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "caches.json"), "utf8"));
require(path.join(__dirname, "..", "caches.js"));
const C = window.QuotidienCaches, B = window.QUOTIDIEN_CACHES, Q = B.questions;
const CAL = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "grilles.json"), "utf8"));
let ko = 0; const ok = (c, m) => { console.log((c ? "  OK   " : "  ÉCHEC ") + m); if (!c) ko++; };
// Même calcul que le moteur, refait ici : le test ne doit pas dépendre du code qu'il vérifie.
const norm = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
const occurrences = (m, c) => { let n = 0, i = -1; while ((i = m.indexOf(c, i + 1)) >= 0) n++; return n; };

console.log("1. Banque");
ok(Q.length >= 150 && B.themes.length >= 10, `banque suffisante : ${Q.length} questions en ${B.themes.length} thèmes`);
ok(new Set(Q.map(q => q.id)).size === Q.length, "identifiants uniques");
ok(Q.every(q => B.themes.some(t => t.id === q.theme)), "chaque question a un thème connu");
ok(B.themes.every(t => /\?$/.test(t.question) && t.nom && t.icone), "chaque thème a un nom, une icône et sa question");
ok(Q.every(q => occurrences(norm(q.mot), norm(q.cache)) === 1), "le mot caché apparaît lettre par lettre, une seule fois, dans son mot hôte (accents ignorés)");
ok(Q.every(q => norm(q.cache).length >= C.MIN_LETTRES && norm(q.cache).length <= norm(q.mot).length - 2), "mot caché d'au moins 3 lettres, et au moins 2 de moins que le mot hôte");
ok(Q.every(q => /^[A-Z]+$/.test(norm(q.mot)) && norm(q.mot).length >= 5 && norm(q.mot).length <= 12), "mots hôtes de 5 à 12 lettres, sans tiret, apostrophe ni lettre liée");
ok(new Set(Q.map(q => norm(q.mot))).size === Q.length, "aucun mot hôte en double");
const motsCal = new Set(CAL.flatMap(g => g.groupes.flatMap(x => x.mots)).map(norm));
ok(Q.every(q => !motsCal.has(norm(q.mot))), "aucun mot hôte n'est un mot du calendrier du test");
const parNiv = (n) => Q.filter(q => q.difficulte === n).length;
ok(["facile", "moyen", "difficile"].every(n => parNiv(n) >= 12), `assez de questions par niveau : ${parNiv("facile")} faciles, ${parNiv("moyen")} moyennes, ${parNiv("difficile")} difficiles`);
// La difficulté suit la règle écrite dans le README : au bord et long = facile ; au bord et court, ou dans un mot de 7 lettres au plus = moyen ; au milieu d'un mot long = difficile.
const regle = (q) => { const m = norm(q.mot), c = norm(q.cache), i = m.indexOf(c), bord = i === 0 || i + c.length === m.length; return bord && c.length >= 4 ? "facile" : bord || m.length <= 7 ? "moyen" : "difficile"; };
ok(Q.every(q => q.difficulte === regle(q)), "la difficulté déclarée suit la règle (place et longueur du mot caché)");

console.log("2. Accents et place du mot caché");
ok(C.sansAccents("Éléphant çà") === "ELEPHANT CA", "les accents ne comptent pas : É = E, Ç = C");
const ch = { mot: "CHÂTAIGNE", cache: "CHAT" };
ok(JSON.stringify(C.position(ch)) === JSON.stringify({ debut: 0, fin: 3 }), "CHÂTAIGNE cache CHAT de la 1re à la 4e lettre, malgré l'accent");
ok(JSON.stringify(C.decouper(ch)) === JSON.stringify({ avant: "", dedans: "CHÂT", apres: "AIGNE" }), "le découpage garde les accents du mot hôte (CHÂT·AIGNE)");
const em = { mot: "DEMEURE", cache: "ÉMEU" };
ok(JSON.stringify(C.position(em)) === JSON.stringify({ debut: 1, fin: 4 }) && C.decouper(em).dedans === "EMEU", "DEMEURE cache ÉMEU : l'accent du mot caché ne compte pas non plus");
ok(C.position({ mot: "TABLE", cache: "CHAT" }) === null, "mot absent : pas de place");
ok(C.juger(ch, 0, 3).juste && C.juger(ch, 3, 0).juste, "la bonne sélection est juste, dans un sens comme dans l'autre");
ok(!C.juger(ch, 0, 2).juste && !C.juger(ch, 0, 4).juste && !C.juger(ch, 1, 3).juste && !C.juger(ch, 0, 8).juste, "une lettre de trop ou de moins, ou le mot entier : faux");
ok(C.juger(ch, 4, 1).choix === "HATA" && C.juger(ch, 4, 1).debut === 1 && C.juger(ch, 4, 1).fin === 4, "la sélection est rendue dans l'ordre de lecture, sans accents");
ok(Q.every(q => { const p = C.position(q); return p && C.juger(q, p.debut, p.fin).juste && !C.juger(q, p.debut, p.fin + (p.fin < norm(q.mot).length - 1 ? 1 : -1)).juste; }), "chaque question de la banque a une seule bonne sélection");

console.log("3. Tirage d'une série");
const s = C.tirerSerie([], 42);
ok(s.length === 6 && s.map(q => q.difficulte).join() === "facile,facile,moyen,moyen,difficile,difficile", "6 mots : 2 faciles, 2 moyens, 2 difficiles, dans cet ordre");
ok(new Set(s.map(q => q.id)).size === 6, "aucune question en double dans une série");
ok(JSON.stringify(C.tirerSerie([], 42)) === JSON.stringify(s), "même graine → même série (reproductible)");
ok(s.every(q => q.lettres === norm(q.mot) && q.lettres.slice(q.debut, q.fin + 1) === norm(q.cache) && q.question && q.icone && q.themeNom), "chaque mot tiré porte ses lettres sans accent, la place du mot caché et la question de son thème");
let varie = true, sansRedite = true;
for (let g = 0; g < 300; g++) { const t = C.tirerSerie([], g); if (new Set(t.map(q => q.theme)).size !== 6) varie = false; if (new Set(t.map(q => norm(q.cache))).size !== 6) sansRedite = false; }
ok(varie, "six thèmes différents dans une série (300 tirages)");
ok(sansRedite, "jamais deux fois le même mot caché dans une série (300 tirages)");
const faciles = Q.filter(q => q.difficulte === "facile"), vues = faciles.slice(0, faciles.length - 2).map(q => q.id);
let evite = true; for (let g = 0; g < 50; g++) if (C.tirerSerie(vues, g).some(q => vues.includes(q.id))) evite = false;
ok(evite, "les questions déjà vues ne reviennent pas tant qu'il reste des questions neuves");
ok(C.tirerSerie(Q.map(q => q.id), 7).length === 6, "tout a été vu : une série complète sort quand même");
const themesVus = new Set(), idsVus = new Set(); for (let g = 0; g < 2000; g++) C.tirerSerie([], g).forEach(q => { themesVus.add(q.theme); idsVus.add(q.id); });
ok(themesVus.size === B.themes.length && idsVus.size === Q.length, "tous les thèmes et toutes les questions peuvent sortir");

console.log("4. Records et trophées (stockage local, sans XP)");
let r = C.enregistrerSerie("t", { score: 3, total: 6, indices: 1, ids: s.map(q => q.id) });
ok(r.nouveauRecord && r.etat.meilleur === 3 && r.badges.length === 0, "première série 3/6 : record 3, aucun trophée");
r = C.enregistrerSerie("t", { score: 2, total: 6, indices: 0, ids: [] });
ok(!r.nouveauRecord && C.lire("t").meilleur === 3, "série moins bonne : le record reste 3/6");
r = C.enregistrerSerie("t", { score: 6, total: 6, indices: 2, ids: [] });
ok(r.nouveauRecord && r.badges.map(b => b.id).join() === "oeil", "6/6 avec indices : nouveau record et trophée « Œil perçant », mais pas « Sans filet »");
r = C.enregistrerSerie("t", { score: 6, total: 6, indices: 0, ids: [] });
ok(r.badges.map(b => b.id).join() === "sans_filet", "6/6 sans indice : trophée « Sans filet »");
r = C.enregistrerSerie("t", { score: 6, total: 6, indices: 0, ids: [] });
ok(r.badges.map(b => b.id).join() === "trois_parfaites", "trois séries à 6/6 : trophée « Chasseur de mots » (une seule fois)");
let e = C.lire("t");
ok(e.series === 5 && e.bonnes === 23 && e.repondues === 30 && e.indices === 3 && e.parfaites === 3, "compteurs : 5 séries, 23 mots trouvés sur 30, 3 indices, 3 séries parfaites");
ok(e.dernieres.length === 5 && e.dernieres[0].score === 6 && e.dernieres[4].score === 3 && e.dernieres[2].indices === 2, "les dernières séries sont gardées, la plus récente d'abord");
for (let k = 0; k < 5; k++) r = C.enregistrerSerie("t", { score: 6, total: 6, indices: 0, ids: [] });
ok(C.lire("t").bonnes === 53 && !!C.lire("t").badges.cinquante, "50 mots trouvés : trophée « Cinquante trouvés »");
for (let k = 0; k < 10; k++) C.enregistrerSerie("t", { score: 1, total: 6, indices: 0, ids: [] });
ok(C.lire("t").dernieres.length === 10, "dix dernières séries au plus");
ok(C.BADGES.length === 4 && C.BADGES.every(b => b.id && b.nom && b.icone && /\.$/.test(b.description)), "4 trophées décrits");
// Le tour d'un niveau recommence quand toutes ses questions ont été vues ; les autres niveaux gardent leur mémoire.
const moyens = Q.filter(q => q.difficulte === "moyen").map(q => q.id), unFacile = faciles[0].id;
C.enregistrerSerie("tour", { score: 0, total: 6, indices: 0, ids: moyens.slice(1).concat([unFacile]) });
ok(C.lire("tour").vues.length === moyens.length, "questions vues retenues d'une série à l'autre");
C.enregistrerSerie("tour", { score: 0, total: 6, indices: 0, ids: [moyens[0]] });
ok(JSON.stringify(C.lire("tour").vues) === JSON.stringify([unFacile]), "tous les mots moyens vus : leur tour recommence, les faciles déjà vus restent écartés");
memoire["quotidien_caches_casse"] = "[1,2"; ok(C.lire("casse").series === 0 && C.lire("casse").meilleur === null, "mémoire illisible : on repart de zéro, sans erreur");
memoire["quotidien_caches_casse"] = JSON.stringify({ badges: [], vues: "x", dernieres: 3 }); e = C.lire("casse");
ok(Array.isArray(e.vues) && Array.isArray(e.dernieres) && !Array.isArray(e.badges), "mémoire au mauvais format : remise d'aplomb");
ok(C.lire("autre").series === 0, "chaque profil a sa propre mémoire");

console.log("5. Partage");
const t = C.textePartage([{ juste: true }, { juste: true, indice: true }, { juste: false, indice: true }, { juste: true }, { juste: false }, { juste: true }], 6);
ok(t === "QUOTIDIEN · Mots cachés : 4/6\n✅💡❌✅❌✅", "texte partagé : le score et une ligne de pastilles (💡 = trouvé avec l'indice)");
ok(s.every(q => !t.includes(norm(q.cache)) && !t.includes(norm(q.mot))), "le texte partagé ne dévoile aucun mot");

console.log(ko ? `${ko} échec(s)` : "Mots cachés (moteur et banque) : tous les tests passent.");
process.exit(ko ? 1 : 0);
