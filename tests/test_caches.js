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
ok(C.BADGES.length === 6 && C.BADGES.every(b => b.id && b.nom && b.icone && /\.$/.test(b.description)), "6 trophées décrits (4 pour les séries, 2 pour les grilles)");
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

console.log("6. La grille : les listes de mots");
const TG = C.THEMES_GRILLE, N = C.COTE;
ok(N === 8 && C.MOTS_GRILLE === 6 && TG.length === B.themes.length, `les ${B.themes.length} thèmes ont une liste de mots pour les grilles de ${N} × ${N}`);
ok(B.themes.every(t => Array.isArray(t.mots) && t.mots.length >= 18 && t.mots.every(m => /^[A-Z]{3,8}$/.test(norm(m)))), "au moins 18 mots par thème, de 3 à 8 lettres, sans tiret ni apostrophe");
ok(B.themes.every(t => new Set(t.mots.map(norm)).size === t.mots.length), "aucun mot en double dans une liste");
const LEX = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "caches_lexiques.json"), "utf8"));
ok(B.themes.every(t => t.mots.every(m => LEX[t.id].some(w => w.toUpperCase() === m))), "chaque mot de grille est dans le lexique de son thème, écrit pareil (accents compris)");

console.log("7. La grille : fabrication");
// 400 grilles par thème à chaque passage. Pour un contrôle de masse : GRILLES=10000 node tests/test_caches.js (130 000 grilles, une dizaine de minutes).
const PAR_THEME = Math.max(50, +process.env.GRILLES || 400);
// Recherche refaite ici, sans le moteur : toutes les lectures d'un mot dans la grille (8 directions).
const DIRS = [[0, 1], [1, 0], [1, 1], [-1, 1], [0, -1], [-1, 0], [-1, -1], [1, -1]];
const lectures = (g, w) => { const l = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) for (const [dy, dx] of DIRS) {
    let k = 0; for (; k < w.length; k++) { const yy = y + dy * k, xx = x + dx * k; if (yy < 0 || xx < 0 || yy >= N || xx >= N || g[yy * N + xx] !== w[k]) break; }
    if (k === w.length) l.push({ y, x, dy, dx }); }
  return l; };
const GROS = ["CUL", "CON", "PUTE", "BITE", "MERDE", "SALOP", "NIQUE", "CHIE", "NAZI", "VIOL", "SEXE", "ANUS", "PENIS"];
let nb = 0, rates = 0, forme = 0, places = 0, uniques = 0, intrus = 0, sousMots = 0, courts = 0, gros = 0; const sens = {}, tirages = {}; let croisees = 0;
for (const th of TG) { const liste = th.mots.map(norm); tirages[th.id] = new Set();
  for (let g = 1; g <= PAR_THEME; g++) { const G = C.creerGrille(th.id, g * 31 + 7); nb++;
    if (!G) { rates++; continue; }
    const L = G.lettres, mots = G.mots.map(m => m.lettres);
    if (!(/^[A-Z]{64}$/.test(L) && G.cote === 8 && G.mots.length === 6 && G.theme === th.id && G.themeNom === th.nom && G.mots.every(m => th.mots.includes(m.mot) && norm(m.mot) === m.lettres) && new Set(mots).size === 6)) forme++;
    for (const m of G.mots) { sens[m.dl + "," + m.dc] = (sens[m.dl + "," + m.dc] || 0) + 1; tirages[th.id].add(m.mot);
      const lu = lectures(L, m.lettres), pal = m.lettres === m.lettres.split("").reverse().join("");
      if (!lu.some(o => o.y === m.l && o.x === m.c && o.dy === m.dl && o.dx === m.dc) || ![[0, 1], [1, 0], [1, 1], [-1, 1]].some(d => d[0] === m.dl && d[1] === m.dc)) places++;
      if (lu.length !== (pal ? 2 : 1)) uniques++; }
    // Un autre mot de la liste ne peut se lire qu'à l'intérieur d'un mot à trouver (OURS dans SOURIS), jamais ailleurs.
    const zones = G.mots.map(m => new Set(C.casesDuMot(m)));
    if (liste.some(w => !mots.includes(w) && lectures(L, w).some(o => !zones.some(z => Array.from({ length: w.length }, (_, k) => (o.y + o.dy * k) * N + o.x + o.dx * k).every(c => z.has(c)))))) intrus++;
    if (mots.some(a => mots.some(b => a !== b && (b.includes(a) || b.includes(a.split("").reverse().join("")))))) sousMots++;
    if (mots.filter(w => w.length === 3).length > 1 || mots.filter(w => w.length === 8).length > 1) courts++;
    // Un gros mot ne peut se lire que s'il est déjà dans un mot posé (CON dans CONGO), jamais dans le remplissage.
    const pose = new Set(G.mots.flatMap(m => C.casesDuMot(m)));
    for (const w of GROS) for (const o of lectures(L, w)) { const cs = Array.from({ length: w.length }, (_, k) => (o.y + o.dy * k) * N + o.x + o.dx * k); if (!cs.every(c => pose.has(c))) gros++; }
    const compte = {}; G.mots.forEach(m => C.casesDuMot(m).forEach(c => { compte[c] = (compte[c] || 0) + 1; })); if (Object.values(compte).some(v => v > 1)) croisees++;
  } }
ok(rates === 0, `${nb} grilles demandées (${PAR_THEME} par thème), toutes fabriquées`);
ok(forme === 0, "chaque grille : 64 lettres sans accent, 6 mots différents du thème, avec leur écriture accentuée");
ok(places === 0, "chaque mot se lit bien à la place annoncée, dans un des 4 sens permis (→ ↓ ↘ ↗), jamais à l'envers");
ok(uniques === 0, "chaque mot à trouver ne se lit qu'à UN endroit de la grille, toutes directions confondues");
ok(intrus === 0, "aucun autre mot de la liste du thème ne se lit dans la grille, même à l'envers (sauf à l'intérieur d'un mot à trouver : OURS dans SOURIS)");
ok(sousMots === 0 && courts === 0, "aucun mot contenu dans un autre ; un seul mot de 3 lettres et un seul de 8 au plus");
ok(gros === 0, "le remplissage ne forme aucun mot grossier");
ok(Object.keys(sens).length === 4 && Object.values(sens).every(v => v > nb * 6 * 0.15), `les 4 sens sont tous bien servis (${Object.entries(sens).map(([k, v]) => k + " : " + v).join(" ; ")})`);
ok(croisees > nb * 0.2, `des mots se croisent dans une bonne part des grilles (${croisees} sur ${nb})`);
const jamais = TG.flatMap(th => th.mots.filter(m => !tirages[th.id].has(m)));
ok(jamais.length === 0, "d'une grille à l'autre les mots changent : tous les mots de chaque liste finissent par sortir" + (jamais.length ? " (jamais sortis : " + jamais.join(", ") + ")" : ""));
const g1 = C.creerGrille("animaux", 42), g2 = C.creerGrille("animaux", 42), g3 = C.creerGrille("animaux", 43);
ok(JSON.stringify(g1) === JSON.stringify(g2) && g1.lettres !== g3.lettres, "même graine, même grille ; autre graine, autre grille");
ok(C.creerGrille("inconnu", 1) === null, "thème inconnu : pas de grille, pas d'erreur");
ok(JSON.stringify(g1.mots.map(m => m.lettres)) === JSON.stringify(g1.mots.map(m => m.lettres).slice().sort()), "la liste des mots est rendue dans l'ordre alphabétique (elle ne dit rien de leur place)");

console.log("8. La grille : entourer un mot");
const m0 = g1.mots[0], cs0 = C.casesDuMot(m0), d0 = cs0[0], f0 = cs0[cs0.length - 1];
ok(cs0.length === m0.lettres.length && cs0.map(c => g1.lettres[c]).join("") === m0.lettres, "les cases d'un mot portent bien ses lettres");
let j = C.jugerGrille(g1, d0, f0);
ok(j.aligne && j.mot === 0 && JSON.stringify(j.cases) === JSON.stringify(cs0), "de la première à la dernière lettre : le mot est reconnu");
ok(C.jugerGrille(g1, f0, d0).mot === 0, "de la dernière à la première : reconnu aussi (le sens du geste ne compte pas)");
ok(C.jugerGrille(g1, d0, cs0[cs0.length - 2]).mot === -1 && C.jugerGrille(g1, cs0[1], f0).mot === -1, "un mot entouré à moitié n'est pas accepté");
ok(C.jugerGrille(g1, 0, 10).aligne === false && C.jugerGrille(g1, 0, 10).mot === -1, "deux cases qui ne sont ni sur une ligne, ni sur une colonne, ni sur une diagonale : refusé");
ok(JSON.stringify(C.chemin(0, 3)) === "[0,1,2,3]" && JSON.stringify(C.chemin(3, 0)) === "[3,2,1,0]" && JSON.stringify(C.chemin(0, 27)) === "[0,9,18,27]" && JSON.stringify(C.chemin(56, 35)) === "[56,49,42,35]" && JSON.stringify(C.chemin(5, 5)) === "[5]" && C.chemin(0, 17) === null, "tracé d'un trait : ligne, colonne, diagonales, une seule case");
ok(C.aimanter(0, 3) === 3 && C.aimanter(0, 11) === 3 && C.aimanter(0, 25) === 24 && C.aimanter(0, 26) === 27 && C.aimanter(63, 46) === 45 && C.aimanter(0, 34) === 27 && C.aimanter(7, 22) === 21, "glissé : le doigt qui s'écarte est ramené sur la droite la plus proche");
ok([...Array(64).keys()].every(a => [...Array(64).keys()].every(b => { const k = C.aimanter(a, b); return k >= 0 && k < 64 && C.chemin(a, k) !== null; })), "glissé : quelle que soit la case survolée, le trait reste droit et dans la grille");

console.log("9. La grille : record, tour des thèmes, trophées");
ok(C.lire("g").grilles === 0 && C.lire("g").meilleurTemps === null && C.lire("g").themesGrille.length === 0, "avant la première grille : rien");
let rg = C.enregistrerGrille("g", { theme: "animaux", duree_s: 95.4 });
ok(rg.nouveauRecord && rg.etat.grilles === 1 && rg.etat.meilleurTemps === 95 && rg.badges.map(b => b.id).join() === "grille", "première grille : record (95 s) et trophée « Grille nettoyée »");
rg = C.enregistrerGrille("g", { theme: "corps", duree_s: 120 });
ok(!rg.nouveauRecord && rg.etat.meilleurTemps === 95 && rg.badges.length === 0, "grille plus lente : le record reste");
rg = C.enregistrerGrille("g", { theme: "pays", duree_s: 59 });
ok(rg.nouveauRecord && rg.etat.meilleurTemps === 59 && rg.badges.map(b => b.id).join() === "eclair", "moins d'une minute : nouveau record et trophée « Coup d'œil éclair »");
e = C.lire("g");
ok(e.dernieres.length === 3 && e.dernieres[0].grille === true && e.dernieres[0].theme === "pays" && e.dernieres[0].duree_s === 59 && e.series === 0 && e.meilleur === null, "les grilles sont gardées à part des séries (le record des séries n'est pas touché)");
ok(JSON.stringify(e.themesGrille) === JSON.stringify(["animaux", "corps", "pays"]), "les thèmes joués sont retenus");
ok([1, 2, 3, 4, 5, 6, 7, 8].every(g => !e.themesGrille.includes(C.choisirTheme(e.themesGrille, g))), "la grille suivante prend un thème pas encore joué");
TG.forEach(th => C.enregistrerGrille("g", { theme: th.id, duree_s: 200 }));
ok(C.lire("g").themesGrille.length === 0 && !!C.choisirTheme([], 3), "tous les thèmes joués : le tour recommence");
C.enregistrerSerie("g", { score: 6, total: 6, indices: 0, ids: [] });
ok(C.lire("g").grilles === 3 + TG.length && C.lire("g").meilleurTemps === 59 && C.lire("g").series === 1, "une série jouée ensuite ne touche pas aux grilles");
ok(C.duree(48) === "48 s" && C.duree(60) === "1 min" && C.duree(72) === "1 min 12 s" && C.duree(0.2) === "0 s", "durées écrites en clair");
const tg = C.textePartageGrille("Animaux", 6, 72);
ok(tg === "QUOTIDIEN · Mots cachés, la grille « Animaux » : 6 mots débusqués en 1 min 12 s" && g1.mots.every(m => !tg.includes(m.lettres)), "texte partagé d'une grille : le thème et le temps, aucun mot");

console.log(ko ? `${ko} échec(s)` : "Mots cachés (moteur et banque) : tous les tests passent.");
process.exit(ko ? 1 : 0);
