// Tests unitaires du personnage (avatar.js) : catalogue, dessin, hasard, objets de niveau, stockage. node tests/test_avatar.js
const path = require("path");
const memoire = {};
global.window = global;
global.localStorage = { getItem: k => (k in memoire ? memoire[k] : null), setItem: (k, v) => { memoire[k] = String(v); }, removeItem: k => { delete memoire[k]; } };
require(path.join(__dirname, "..", "progression.js"));
require(path.join(__dirname, "..", "avatar.js"));
const A = window.QuotidienAvatar, P = window.QuotidienProgression;
let ko = 0; const ok = (c, m) => { console.log((c ? "  OK   " : "  ÉCHEC ") + m); if (!c) ko++; };

console.log("1. Catalogue");
ok(A.PARTIES.join() === "espece,tuile,coiffure,cheveux,yeux,bouche,lunettes,chapeau,costume,tenue,fond", "11 parties : " + A.PARTIES.join(", "));
ok(A.CATALOGUE.espece.options.length === 14 && A.CATALOGUE.espece.options[0].id === "humain", "14 espèces, « humain » par défaut : " + A.CATALOGUE.espece.options.map(o => o.nom).join(", "));
ok(["clair", "beige", "dore", "caramel", "brun", "ebene"].every(id => A.option("tuile", id)) && A.CATALOGUE.tuile.options.length === 14, "peau : 6 teintes naturelles du clair à l'ébène, et les couleurs des tuiles du jeu (14 en tout)");
ok(A.CATALOGUE.costume.options.filter(o => !o.niveau).length === 9 && A.CATALOGUE.costume.options[0].id === "tshirt", "9 tenues libres, t-shirt par défaut : " + A.CATALOGUE.costume.options.map(o => o.nom).join(", "));
ok(A.DEGUISEMENTS.length === 6 && A.DEGUISEMENTS.every(d => d.nom && Object.keys(d.parties).every(p => { const o = A.option(p, d.parties[p]); return o && !o.niveau; })), "6 déguisements complets, faits seulement de pièces libres dès le niveau 1 : " + A.DEGUISEMENTS.map(d => d.nom).join(", "));
ok(A.PARTIES.every(p => { const ids = A.CATALOGUE[p].options.map(o => o.id); return ids.length >= 5 && new Set(ids).size === ids.length; }), "au moins 5 options par partie, identifiants uniques");
ok(A.PARTIES.every(p => A.CATALOGUE[p].options.every(o => o.nom && /^[a-z_]+$/.test(o.id))), "chaque option a un nom affichable et un identifiant simple");
ok(A.PARTIES.every(p => !A.CATALOGUE[p].options[0].niveau), "l'option par défaut de chaque partie est libre dès le départ");
const combinaisons = A.PARTIES.reduce((n, p) => n * A.CATALOGUE[p].options.filter(o => !o.niveau).length, 1);
ok(combinaisons > 100000, `personnages possibles dès le niveau 1 : ${combinaisons.toLocaleString("fr-FR")}`);

console.log("2. Objets de niveau");
const niveaux = P.NIVEAUX.map(n => n.n);
ok(A.objetsDuNiveau(1).length === 0, "aucun objet réservé au niveau 1");
// Objets des niveaux 6 à 20 ajoutés le 29/12/2026, dessins validés par le fondateur.
ok(niveaux.length === 20 && niveaux.slice(1).every(n => A.objetsDuNiveau(n).length === 1), "un objet à gagner à chaque niveau de 2 à 20", niveaux.map(n => A.objetsDuNiveau(n).length));
ok(A.PARTIES.every(p => A.CATALOGUE[p].options.every(o => /^[a-z0-9_-]{1,24}$/.test(o.id))), "chaque identifiant est accepté par le serveur (perso_avatar)");
ok(A.PARTIES.every(p => A.CATALOGUE[p].options.every(o => !o.niveau || niveaux.includes(o.niveau))), "aucun objet n'exige un niveau qui n'existe pas dans progression.js");
ok(A.prochainObjet(1).niveau === 2 && A.prochainObjet(3).niveau === 4 && A.prochainObjet(5).niveau === 6 && A.prochainObjet(19).niveau === 20 && A.prochainObjet(20) === null, "prochain objet : niveau 2 au départ, niveau 4 au niveau 3, niveau 6 au niveau 5, plus rien au niveau 20");
const couronne = A.option("chapeau", "couronne");
ok(!A.debloquee(couronne, 4) && A.debloquee(couronne, 5), "la couronne est verrouillée jusqu'au niveau 5");

console.log("3. Normalisation");
const vide = A.normaliser(null);
ok(A.PARTIES.every(p => vide[p] === A.CATALOGUE[p].options[0].id) && vide.choisi === false, "rien → personnage par défaut complet, non choisi");
const abime = A.normaliser({ tuile: "<script>", coiffure: 12, yeux: "rieurs", chapeau: "couronne", choisi: 1, autre: "x" }, 1);
ok(abime.tuile === "creme" && abime.coiffure === "aucune" && abime.yeux === "rieurs" && abime.choisi === true && !("autre" in abime), "valeurs inconnues remplacées, valeurs valides gardées, champs étrangers écartés");
ok(abime.espece === "humain" && abime.costume === "tshirt", "un personnage enregistré avant les espèces et les tenues reste valide : humain en t-shirt");
ok(abime.chapeau === "aucun" && A.normaliser({ chapeau: "couronne" }, 5).chapeau === "couronne", "un objet de niveau non atteint n'est pas porté ; il l'est au bon niveau");
ok(A.normaliser({ chapeau: "couronne" }).chapeau === "couronne", "sans niveau précisé (stockage), l'objet est conservé");

console.log("4. Dessin");
let dessinsOk = true, nb = 0;
A.PARTIES.forEach(p => A.CATALOGUE[p].options.forEach(o => {
  const s = A.svg(Object.assign({}, vide, { coiffure: "longs", [p]: o.id })); nb++;
  if (!/^<svg [^>]*viewBox="0 0 120 120"/.test(s) || !s.endsWith("</svg>") || /undefined|NaN|null/.test(s)) dessinsOk = false;
  if ((s.match(/<g[ >]/g) || []).length !== (s.match(/<\/g>/g) || []).length) dessinsOk = false;
}));
ok(dessinsOk, `les ${nb} options se dessinent (SVG fermé, sans valeur manquante)`);
let croises = true; A.CATALOGUE.espece.options.forEach(e => A.CATALOGUE.costume.options.forEach(c => A.CATALOGUE.chapeau.options.forEach(h => { const s = A.svg({ espece: e.id, costume: c.id, chapeau: h.id, lunettes: "masque" }); if (/undefined|NaN/.test(s) || !s.endsWith("</svg>")) croises = false; })));
ok(croises, "toutes les combinaisons espèce × tenue × chapeau se dessinent");
ok(A.svg({ costume: "pirate" }).match(/url\(#(qav\d+b)\)/) && new Set((A.svg({ costume: "pirate" }) + A.svg({ costume: "sport" })).match(/clipPath id="qav\d+b?"/g)).size === 4, "les découpes du buste ont elles aussi un identifiant propre à chaque dessin");
const s1 = A.svg(vide), s2 = A.svg(vide);
ok(s1.match(/id="(qav\d+)"/)[1] !== s2.match(/id="(qav\d+)"/)[1], "deux dessins sur la même page n'ont pas le même identifiant de découpe");
ok(!/<script|onload|onerror|href/i.test(A.svg({ tuile: "\"><script>", fond: "javascript:" }, { titre: "\"><script>alert(1)</script>" })), "aucune valeur du stockage ni du titre n'est recopiée telle quelle dans le dessin");
ok(/width="40" height="40"/.test(A.svg(vide, { taille: 40 })) && /aria-hidden="true"/.test(A.svg(vide)) && /role="img" aria-label="Ton personnage"/.test(A.svg(vide, { titre: "Ton personnage" })), "taille demandée respectée ; décoratif par défaut, nommé quand un titre est donné");
ok(!A.svg({ chapeau: "couronne" }, { niveau: 2 }).includes("#f0b90b") && A.svg({ chapeau: "couronne" }, { niveau: 5 }).includes("#f0b90b"), "la couronne n'est dessinée qu'au niveau 5");

console.log("5. Hasard");
ok(JSON.stringify(A.parDefaut("ABC123")) === JSON.stringify(A.parDefaut("ABC123")), "même profil → même personnage proposé");
const proposes = new Set(); for (let i = 0; i < 200; i++) proposes.add(JSON.stringify(A.parDefaut("P" + i)));
ok(proposes.size > 190, `200 profils → ${proposes.size} personnages différents`);
let verrouTire = false; for (let i = 0; i < 2000; i++) { const a = A.auHasard(1); if (A.PARTIES.some(p => !A.debloquee(A.option(p, a[p]), 1))) verrouTire = true; }
ok(!verrouTire, "au niveau 1, le hasard ne tire jamais un objet verrouillé (2 000 tirages)");
let couronneTiree = false; for (let i = 0; i < 2000; i++) if (A.auHasard(5).chapeau === "couronne") couronneTiree = true;
ok(couronneTiree, "au niveau 5, le hasard peut tirer la couronne");
ok(A.auHasard(1).choisi === false, "un personnage tiré au hasard n'est pas encore « choisi »");

console.log("6. Stockage");
ok(!A.estChoisi("p1") && JSON.stringify(A.lire("p1")) === JSON.stringify(A.normaliser(A.parDefaut("p1"))), "rien d'enregistré : le personnage proposé, non choisi");
A.enregistrer("p1", Object.assign(A.lire("p1"), { tuile: "vert", chapeau: "couronne", choisi: true }));
ok(A.estChoisi("p1") && A.lire("p1").tuile === "vert", "enregistré puis relu");
ok(A.lire("p1", 1).chapeau === "aucun" && A.lire("p1", 5).chapeau === "couronne", "l'objet de niveau reste en mémoire : caché au niveau 1, porté au niveau 5");
ok(!A.estChoisi("p2") && A.lire("p2").tuile !== undefined && Object.keys(memoire).filter(k => k.startsWith("quotidien_avatar_")).join() === "quotidien_avatar_p1", "un autre profil a son propre personnage ; lire n'écrit rien");
memoire["quotidien_avatar_p3"] = "{pas du json";
ok(A.lire("p3").tuile && !A.estChoisi("p3"), "stockage illisible : on retombe sur le personnage proposé, sans erreur");
memoire["quotidien_avatar_p4"] = JSON.stringify(["tableau"]);
ok(A.PARTIES.every(p => A.option(p, A.lire("p4")[p])), "stockage d'une autre forme : personnage valide quand même");
A.reinitialiser("p1"); ok(!A.estChoisi("p1"), "réinitialiser efface le personnage du profil");
const avant = JSON.stringify(P.calculer(P.lireJournal("p1"), "2026-12-21"));
A.enregistrer("p1", A.auHasard(1));
ok(JSON.stringify(P.calculer(P.lireJournal("p1"), "2026-12-21")) === avant && !Object.keys(memoire).some(k => k.startsWith("quotidien_journal_")), "le personnage ne touche pas à la progression (aucune XP, aucun journal)");

console.log(ko ? `${ko} échec(s)` : "Personnage (catalogue, dessin, stockage) : tous les tests passent.");
process.exit(ko ? 1 : 0);
