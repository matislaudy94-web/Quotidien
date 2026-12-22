// Tests du moteur de « DERNIÈRE CARTE » (cartes.js), sans navigateur : paquet, donne équilibrée, règles de base (famille
// ou valeur, Blocage, Demi-tour, +2, jokers, pioche, annonce), variantes (cumul, pioche, sept), remélange, manche bloquée,
// manches et partie, vues sans fuite, robot, équité entre les sièges, mémoire locale. Lancer : node tests/test_cartes.js
const fs = require("fs"), path = require("path"), vm = require("vm");
const RACINE = path.join(__dirname, "..");
let echecs = 0, total = 0;
const ok = (c, m) => { total++; console.log((c ? "  OK   " : "  ÉCHEC ") + m); if (!c) echecs++; };

const memoire = {};
const window = {};
const localStorage = { getItem: k => (k in memoire ? memoire[k] : null), setItem: (k, v) => { memoire[k] = String(v); }, removeItem: k => { delete memoire[k]; } };
vm.runInContext(fs.readFileSync(path.join(RACINE, "cartes.js"), "utf8"), vm.createContext({ window, localStorage, console }));
const K = window.QuotidienCartes, V = K.V;
// Générateur reproductible (les tests ne dépendent pas du hasard du jour).
const alea = (g) => () => { g = (g * 1664525 + 1013904223) >>> 0; return g / 4294967296; };
const carte = (f, rang) => 25 * f + rang;   // rang : 0 = le 0 ; 1 à 9 = les chiffres ; 19 Blocage ; 21 Demi-tour ; 23 +2
// Un état construit à la main : les mains et le dessus donnés, le reste du paquet en pioche.
function etat(mains, dessus, plus) {
  const prises = new Set(mains.flat().concat([dessus])), pioche = []; for (let c = K.TOTAL - 1; c >= 0; c--) if (!prises.has(c)) pioche.push(c);
  return Object.assign({ nb: mains.length, regles: K.regles(), mains: mains.map(m => m.slice()), pioche, defausse: [dessus], famille: K.famille(dessus) % 4, sens: 1, tour: 0, cumul: 0, piochee: null, passes: 0,
    gagnant: null, champion: null, manche: 1, premier: 0, scores: mains.map(() => 0), points: mains.map(() => 0), graine: 12345, n: 0 }, plus || {});
}
const regles = (o) => K.regles(o);

console.log("1. Le paquet");
const toutes = Array.from({ length: K.TOTAL }, (_, i) => i), compte = (f) => toutes.filter(f).length;
ok(K.TOTAL === 108 && compte(c => K.famille(c) < 4) === 100 && [0, 1, 2, 3].every(f => compte(c => K.famille(c) === f) === 25), "108 cartes : 4 familles de 25 cartes et 8 jokers");
ok([0, 1, 2, 3].every(f => compte(c => K.famille(c) === f && K.valeur(c) === 0) === 1 && [1, 2, 3, 4, 5, 6, 7, 8, 9].every(v => compte(c => K.famille(c) === f && K.valeur(c) === v) === 2)), "par famille : un 0 et deux fois chaque chiffre de 1 à 9");
ok([0, 1, 2, 3].every(f => [V.B, V.D, V.P2].every(v => compte(c => K.famille(c) === f && K.valeur(c) === v) === 2)) && compte(c => K.valeur(c) === V.J) === 4 && compte(c => K.valeur(c) === V.P4) === 4, "par famille : 2 Blocage, 2 Demi-tour, 2 « +2 » ; 4 Joker et 4 Joker +4");
ok(K.points(carte(0, 7)) === 7 && K.points(carte(1, 19)) === 20 && K.points(carte(2, 23)) === 20 && K.points(100) === 50 && K.points(107) === 50 && K.pointsMain([carte(0, 7), 100, carte(3, 0)]) === 57, "points : la valeur du chiffre, 20 pour une carte d'action, 50 pour un joker");
ok(K.nomCarte(carte(3, 7)) === "7 de Lune" && K.nomCarte(carte(1, 21)) === "Demi-tour de Vague" && K.nomCarte(102) === "Joker" && K.nomCarte(105) === "Joker +4" && K.FAMILLES.join() === "Soleil,Vague,Trèfle,Lune", "noms : familles Soleil, Vague, Trèfle, Lune (rien d'un jeu du commerce)");
ok(JSON.stringify(regles()) === JSON.stringify({ cumul: false, pioche: false, sept: false, annonce: true, main: 7, but: 3 }) && regles({ main: 8, but: 4 }).main === 7 && regles({ but: 10, main: 9, cumul: 1, annonce: false }).but === 10 && regles({ annonce: false }).annonce === false, "règles par défaut : 7 cartes, 3 manches, annonce obligatoire ; valeurs inconnues ramenées au défaut");

console.log("2. La donne");
{
  const rnd = alea(7); let bon = true, chiffre = true, equil = true;
  for (let k = 0; k < 400; k++) { const nb = 2 + k % 5, main = [5, 7, 9][k % 3], p = K.paquetEquilibre(rnd, nb, main), r = K.donner({ nb, regles: { main }, paquet: p, premier: k, graine: K.tirerGraine(rnd) }), e = r.etat;
    bon = bon && K.etatValide(e) && e.mains.every(m => m.length === main) && e.pioche.length === 108 - nb * main - 1 && e.tour === k % nb && e.premier === k % nb && r.evt.t === "donne" && e.n === 1;
    chiffre = chiffre && K.valeur(K.dessus(e)) <= 9 && e.famille === K.famille(K.dessus(e));
    equil = equil && new Set(p).size === 108 && K.equilibre(p, nb, main); }
  ok(bon, "400 donnes (2 à 6 joueurs, 5, 7 ou 9 cartes) : état complet, chacun sa main, le premier joueur demandé commence");
  ok(chiffre, "la première carte retournée est toujours un chiffre, et c'est sa famille qui est demandée");
  ok(equil, "chaque donne est équilibrée : entre deux mains, une carte spéciale d'écart au plus, un joker d'écart au plus");
  let brut = 0; const r2 = alea(99); for (let k = 0; k < 2000; k++) if (K.equilibre(K.paquetMele(r2), 4, 7)) brut++;
  console.log(`       (sans rééquilibrage, ${(brut / 20).toFixed(0)} % seulement des donnes à 4 joueurs le seraient)`);
  ok(brut < 1400, "le rééquilibrage sert à quelque chose : un simple mélange donne souvent des mains inégales");
  const p = K.paquetMele(alea(3)), q = K.equilibrer(p, 4, 7); let diff = 0; p.forEach((c, i) => { if (c !== q[i]) diff++; });
  ok(diff <= 12 && JSON.stringify(q.slice(28).filter((c, i) => c === p[28 + i]).length) !== "0" && JSON.stringify(K.equilibrer(q, 4, 7)) === JSON.stringify(q), "rééquilibrer n'échange que quelques cartes entre les mains, et ne change plus rien une fois l'équilibre atteint");
  // Chaque siège reçoit en moyenne autant de cartes spéciales et de jokers.
  const sp = [0, 0, 0, 0], jk = [0, 0, 0, 0], r3 = alea(2026); const N = 6000;
  for (let k = 0; k < N; k++) { const pq = K.paquetEquilibre(r3, 4, 7); for (let i = 0; i < 28; i++) { const v = K.valeur(pq[i]); if (v >= V.B) sp[i % 4]++; if (v >= V.J) jk[i % 4]++; } }
  console.log("       cartes spéciales par main, en moyenne, siège par siège :", sp.map(x => (x / N).toFixed(2)).join(" · "), "| jokers :", jk.map(x => (x / N).toFixed(2)).join(" · "));
  ok(Math.max(...sp) / Math.min(...sp) < 1.04 && Math.max(...jk) / Math.min(...jk) < 1.08, "sur 6 000 donnes, aucun siège n'est mieux servi qu'un autre");
}

console.log("3. Poser une carte");
{
  const e = etat([[carte(0, 3), carte(1, 5), carte(2, 9), 100, carte(1, 19)], [carte(3, 1), carte(3, 2)]], carte(1, 3));
  ok(K.jouable(e, carte(0, 3)) && K.jouable(e, carte(1, 5)) && !K.jouable(e, carte(2, 9)) && K.jouable(e, 100) && K.jouable(e, carte(1, 19)), "se posent : même valeur, même famille, joker ; pas une carte d'une autre famille et d'une autre valeur");
  ok(K.coups(e).length === 4 && K.jouer(e, carte(2, 9)) === null && K.jouer(e, carte(3, 1)) === null, "un coup interdit, ou une carte qu'on n'a pas, est refusé");
  const r = K.jouer(e, carte(0, 3));
  ok(r.etat.tour === 1 && r.etat.famille === 0 && K.dessus(r.etat) === carte(0, 3) && r.etat.mains[0].length === 4 && r.evt.t === "pose" && r.evt.effet === null && r.evt.n === 1 && e.mains[0].length === 5, "poser : la carte passe sur la défausse, sa famille est demandée, le tour passe (l'état d'avant n'est pas modifié)");
  ok(K.jouer(e, 100) === null && K.jouer(e, 100, 7) === null && K.jouer(e, 100, 3).etat.famille === 3 && K.jouer(e, 100, 3).evt.effet === "joker", "joker : il faut choisir une famille (0 à 3), qui devient la famille demandée");
  const j = K.jouer(e, 100, 3).etat;
  ok(K.jouable(j, carte(3, 1)) && !K.jouable(Object.assign({}, j, { mains: [[], [carte(0, 3)]] }), carte(0, 3)), "sur un joker, seule la famille demandée (ou un autre joker) se pose");
  const b = K.jouer(e, carte(1, 19));
  ok(b.evt.effet === "blocage" && b.evt.cible === 1 && b.etat.tour === 0, "Blocage : le suivant passe son tour (à 2, on rejoue)");
  const e3 = etat([[carte(1, 21), carte(0, 1), carte(0, 2)], [carte(3, 1), carte(3, 2)], [carte(2, 1), carte(2, 2)]], carte(1, 3)), d = K.jouer(e3, carte(1, 21));
  ok(d.evt.effet === "demi" && d.etat.sens === -1 && d.etat.tour === 2, "Demi-tour à 3 : le sens change, le joueur d'avant joue");
  const e2 = etat([[carte(1, 21), carte(0, 1), carte(0, 2)], [carte(3, 1), carte(3, 2)]], carte(1, 3));
  ok(K.jouer(e2, carte(1, 21)).etat.tour === 0, "Demi-tour à 2 : il vaut un Blocage, on rejoue");
  const p2 = K.jouer(etat([[carte(1, 23), carte(0, 1), carte(0, 2)], [carte(3, 1), carte(3, 2)], [carte(2, 1)]], carte(1, 3)), carte(1, 23));
  ok(p2.evt.effet === "plus2" && p2.evt.cible === 1 && p2.evt.tirees === 2 && p2.etat.mains[1].length === 4 && p2.etat.tour === 2 && p2.etat.cumul === 0, "+2 : le suivant pioche 2 cartes et passe son tour");
  const p4 = K.jouer(etat([[104, carte(0, 1), carte(0, 2)], [carte(3, 1), carte(3, 2)], [carte(2, 1)]], carte(1, 3)), 104, 2);
  ok(p4.evt.effet === "plus4" && p4.evt.tirees === 4 && p4.etat.mains[1].length === 6 && p4.etat.tour === 2 && p4.etat.famille === 2, "Joker +4 : famille choisie, le suivant pioche 4 cartes et passe son tour");
  ok(p2.evt.secret[0] && p2.evt.secret[1] && !p2.evt.secret[2] && p2.evt.apres.nbs.join() === "2,4,1", "l'événement emporte l'état public et seulement les mains qui ont changé");
}

console.log("4. Piocher");
{
  const base = [[carte(2, 9), carte(2, 8)], [carte(3, 1), carte(3, 2)]];
  let e = etat(base, carte(1, 3)); e.pioche.push(carte(0, 4));       // la prochaine carte ne se pose pas
  let r = K.piocher(e);
  ok(r.evt.t === "pioche" && r.evt.tirees === 1 && r.evt.suite === "passe" && r.etat.tour === 1 && r.etat.mains[0].length === 3 && r.etat.piochee === null, "rien à poser : on pioche une carte ; si elle ne se pose pas, le tour passe");
  e = etat(base, carte(1, 3)); e.pioche = e.pioche.filter(c => c !== carte(1, 7)); e.pioche.push(carte(1, 7));   // la prochaine se pose
  r = K.piocher(e);
  ok(r.evt.suite === "choix" && r.etat.tour === 0 && r.etat.piochee === carte(1, 7) && K.coups(r.etat).join() === String(carte(1, 7)) && K.piocher(r.etat) === null, "la carte piochée se pose : le joueur choisit, et ne peut poser qu'elle (ni repiocher)");
  ok(K.jouer(r.etat, carte(1, 7)).etat.tour === 1 && K.passer(r.etat).etat.tour === 1 && K.passer(r.etat).evt.t === "passe" && K.passer(e) === null, "il la joue, ou il la garde (passer) ; on ne passe pas sans avoir pioché");
  e = etat([[carte(1, 9), carte(2, 8)], base[1]], carte(1, 3));
  ok(K.piocher(e) !== null, "on peut piocher même avec une carte à poser");
  e = etat(base, carte(1, 3), { regles: regles({ pioche: true }) }); e.pioche = e.pioche.filter(c => c !== carte(1, 7)); e.pioche.push(carte(1, 7), carte(0, 4), carte(0, 5), carte(0, 6));
  r = K.piocher(e);
  ok(r.evt.tirees === 4 && r.evt.suite === "choix" && r.etat.piochee === carte(1, 7) && r.etat.mains[0].length === 6, "variante « piocher jusqu'à pouvoir jouer » : on tire jusqu'à une carte qui se pose");
  // Pioche vide : la défausse (sauf le dessus) est remélangée, toujours de la même façon pour une même graine.
  e = etat(base, carte(1, 3)); e.defausse = e.pioche.splice(0).concat(e.defausse);
  const a = K.piocher(e), b = K.piocher(e);
  ok(a.evt.tirees === 1 && a.etat.defausse.length === 1 && a.etat.pioche.length === 102 && a.etat.graine !== e.graine && JSON.stringify(a.etat) === JSON.stringify(b.etat) && K.etatValide(a.etat), "pioche vide : la défausse est remélangée (même graine, même mélange), le dessus reste en place");
  ok(JSON.stringify(K.melanger([1, 2, 3, 4, 5, 6, 7, 8], 42)) === JSON.stringify(K.melanger([1, 2, 3, 4, 5, 6, 7, 8], 42)) && K.melanger([1, 2, 3, 4, 5, 6, 7, 8], 42).liste.join() !== "1,2,3,4,5,6,7,8", "mélange reproductible");
  // Plus rien à piocher et personne ne pose : au bout d'un tour de table, la manche va à la main la plus légère.
  e = etat([[carte(0, 1), carte(0, 2)], [carte(1, 1)]], carte(2, 5)); e.pioche = [];
  r = K.piocher(e); const f = K.piocher(r.etat);
  ok(r.evt.tirees === 0 && r.etat.tour === 1 && !r.evt.fin && f.evt.bloque && f.evt.fin && f.etat.gagnant === 1 && f.etat.scores.join() === "0,1" && f.etat.points.join() === "3,1", "manche bloquée : elle va à la main qui vaut le moins de points");
}

console.log("5. « Dernière carte ! »");
{
  const e = etat([[carte(1, 5), carte(1, 6)], [carte(3, 1), carte(3, 2)]], carte(1, 3));
  const dit = K.jouer(e, carte(1, 5), null, true), oubli = K.jouer(e, carte(1, 5), null, false);
  ok(dit.evt.derniere && !dit.evt.oubli && dit.etat.mains[0].length === 1, "annoncée en posant l'avant-dernière carte : rien à piocher");
  ok(oubli.evt.oubli && !oubli.evt.derniere && oubli.etat.mains[0].length === 1 && oubli.etat.oubli === 0 && oubli.etat.tour === 1 && K.publique(oubli.etat).oubli === 0 && K.vue(oubli.etat, 1).oubli === 0 && dit.etat.oubli === null,
    "oubliée : pas de pénalité d'office, mais tout le monde voit qu'elle n'est pas annoncée");
  // « Dernière carte ! » dite après coup, ou « Contre ! » : le premier qui parle l'emporte.
  const tard = K.annoncer(oubli.etat, 0), contre = K.contrer(oubli.etat, 1);
  ok(tard.evt.t === "annonce" && tard.evt.j === 0 && tard.etat.oubli === null && tard.etat.mains[0].length === 1 && tard.etat.tour === 1 && tard.etat.n === oubli.etat.n + 1 && K.contrer(tard.etat, 1) === null,
    "dite après coup : plus personne ne peut contrer, le tour ne change pas");
  ok(contre.evt.t === "contre" && contre.evt.j === 1 && contre.evt.cible === 0 && contre.evt.tirees === 2 && contre.etat.mains[0].length === 3 && contre.etat.oubli === null && contre.etat.tour === 1 && Object.keys(contre.evt.secret).join() === "0"
    && K.annoncer(contre.etat, 0) === null && K.contrer(contre.etat, 1) === null && K.etatValide(contre.etat), "« Contre ! » : l'étourdi pioche 2 cartes, une seule fois, et le tour ne change pas");
  ok(K.annoncer(oubli.etat, 1) === null && K.contrer(oubli.etat, 0) === null && K.contrer(oubli.etat, 2) === null && K.contrer(oubli.etat, null) === null && K.contrer(dit.etat, 1) === null && K.annoncer(dit.etat, 0) === null
    && K.agir(oubli.etat, { a: "contrer", j: 1 }).evt.t === "contre" && K.agir(oubli.etat, { a: "annoncer", j: 0 }).evt.t === "annonce",
    "personne ne se contre soi-même, n'annonce pour un autre, ni ne contre une carte annoncée");
  const apres = K.piocher(Object.assign({}, oubli.etat, { pioche: oubli.etat.pioche.concat([carte(0, 4)]) }));
  ok(apres.etat.oubli === null && K.contrer(apres.etat, 1) === null && K.annoncer(apres.etat, 0) === null && K.jouer(oubli.etat, carte(3, 1) + 0, null, false) === null,
    "dès que le joueur suivant a joué, l'oubli est effacé : trop tard pour contrer");
  // Au numéro d'événement 1 : graine 10 → ⌊17 / 8⌋ = 2, le robot contre ; graine 30 → ⌊37 / 8⌋ = 4, multiple de 4 : il laisse passer.
  ok(oubli.etat.n === 1 && K.choisir(Object.assign({}, oubli.etat, { graine: 10 }), true).a === "contrer" && K.choisir(Object.assign({}, oubli.etat, { graine: 10 }), true).j === 1 && K.choisir(Object.assign({}, oubli.etat, { graine: 10 }), false).a !== "contrer"
    && Array.from({ length: 32 }, (_, n) => n).filter(n => K.robotContre({ graine: 8, n })).length === 24 && K.choisir(Object.assign({}, oubli.etat, { graine: 30 }), true).a !== "contrer",
    "un robot dont le tour arrive contre trois fois sur quatre ; le pilote automatique ne contre jamais");
  ok(K.etatValide(oubli.etat) && !K.etatValide(Object.assign({}, oubli.etat, { oubli: 1 })) && !K.etatValide(Object.assign({}, oubli.etat, { oubli: 7 })) && K.etatValide((() => { const x = Object.assign({}, dit.etat); delete x.oubli; return x; })()),
    "un état gardé avant cette règle (sans « oubli ») reste lisible ; un oubli impossible est refusé");
  const sans = K.jouer(Object.assign({}, e, { regles: regles({ annonce: false }) }), carte(1, 5), null, false);
  ok(!sans.evt.oubli && sans.etat.mains[0].length === 1, "variante sans annonce : aucun oubli possible");
  const fin = K.jouer(dit.etat.tour === 1 ? K.piocher(Object.assign({}, dit.etat, { pioche: dit.etat.pioche.concat([carte(0, 4)]) })).etat : dit.etat, carte(1, 6));
  ok(fin.evt.fin && fin.etat.gagnant === 0 && fin.etat.scores.join() === "1,0" && fin.etat.champion === null && fin.evt.mains[1].length === 3 && fin.etat.points[1] === K.pointsMain(fin.evt.mains[1]) && K.jouer(fin.etat, carte(3, 1)) === null && K.piocher(fin.etat) === null,
    "dernière carte posée : manche gagnée (1 point), les cartes restées comptent contre leur joueur, plus aucun coup");
  ok([0, 1, 2, 3, 4, 5, 6, 7].filter(n => K.robotAnnonce({ graine: 8, n })).length === 7, "un robot oublie l'annonce une fois sur huit");
}

console.log("6. Variantes : cumul, 7 et 0");
{
  const R = regles({ cumul: true });
  let e = etat([[carte(1, 23), carte(0, 1), carte(0, 2)], [carte(3, 23), carte(3, 2), carte(3, 4)], [carte(2, 1), carte(2, 2)]], carte(1, 3), { regles: R });
  let r = K.jouer(e, carte(1, 23));
  ok(r.evt.effet === "plus2" && r.evt.tirees == null && r.etat.cumul === 2 && r.etat.tour === 1 && r.etat.mains[1].length === 3, "cumul : le +2 reste en attente, le suivant peut répondre");
  ok(K.coups(r.etat).join() === String(carte(3, 23)), "avec des cartes en attente, seul un +2 se pose (pas une carte de la famille)");
  const r2 = K.jouer(r.etat, carte(3, 23));
  ok(r2.etat.cumul === 4 && r2.etat.tour === 2 && K.coups(r2.etat).length === 0, "il renchérit : +4 en attente pour le suivant");
  const r3 = K.piocher(r2.etat);
  ok(r3.evt.suite === "encaisse" && r3.evt.tirees === 4 && r3.etat.mains[2].length === 6 && r3.etat.cumul === 0 && r3.etat.tour === 0, "le premier qui ne peut pas renchérir pioche le tout et passe son tour");
  e = etat([[104, carte(0, 1), carte(0, 2)], [105, carte(1, 23), carte(3, 4)], [carte(2, 1)]], carte(1, 3), { regles: R });
  r = K.jouer(e, 104, 1);
  ok(r.etat.cumul === 4 && K.coups(r.etat).join() === "105", "un +4 se cumule avec un +4, pas avec un +2");
  const S = regles({ sept: true });
  e = etat([[carte(1, 7), carte(0, 1), carte(0, 2)], [carte(3, 1)], [carte(2, 1), carte(2, 2), carte(2, 3), carte(2, 4)]], carte(1, 3), { regles: S });
  ok(K.jouer(e, carte(1, 7)) === null && K.jouer(e, carte(1, 7), 0) === null, "variante 7 : il faut désigner un autre joueur");
  r = K.jouer(e, carte(1, 7), 2);
  ok(r.evt.effet === "echange" && r.evt.cible === 2 && r.etat.mains[0].length === 4 && r.etat.mains[2].join() === [carte(0, 1), carte(0, 2)].join() && r.etat.tour === 1 && !r.evt.oubli, "7 : les deux mains sont échangées (sans pénalité d'annonce)");
  e = etat([[carte(1, 0), carte(0, 1), carte(0, 2)], [carte(3, 1)], [carte(2, 1), carte(2, 2)]], carte(1, 3), { regles: S });
  r = K.jouer(e, carte(1, 0));
  ok(r.evt.effet === "ronde" && r.etat.mains[1].join() === [carte(0, 1), carte(0, 2)].join() && r.etat.mains[2].join() === String(carte(3, 1)) && r.etat.mains[0].length === 2, "0 : chaque main passe au joueur suivant");
  ok(K.jouer(etat([[carte(1, 7)], [carte(3, 1)]], carte(1, 3), { regles: S }), carte(1, 7)).evt.fin, "un 7 posé en dernière carte gagne la manche, sans échange");
}

console.log("7. Manches et partie");
{
  let e = etat([[carte(1, 5)], [carte(3, 1), carte(3, 2)]], carte(1, 3), { regles: regles({ but: 3 }), scores: [2, 1] });
  const r = K.jouer(e, carte(1, 5));
  ok(r.etat.champion === 0 && r.etat.scores.join() === "3,1", "3 manches gagnées sur 3 demandées : la partie est gagnée");
  e = K.donner({ nb: 3, regles: {}, paquet: K.paquetEquilibre(alea(5), 3, 7), premier: 2, graine: 77 }).etat;
  const fini = Object.assign({}, e, { gagnant: 1, scores: [0, 1, 0], points: [12, 0, 30], n: 40 });
  const s = K.mancheSuivante(fini, K.paquetEquilibre(alea(6), 3, 7));
  ok(s.etat.manche === 2 && s.etat.premier === 0 && s.etat.tour === 0 && s.etat.scores.join() === "0,1,0" && s.etat.points.join() === "12,0,30" && s.etat.gagnant === null && s.etat.n === 41 && s.evt.n === 41 && K.etatValide(s.etat), "manche suivante : le joueur d'après commence, les scores et les numéros d'événements continuent");
  ok(K.classement({ scores: [1, 3, 1, 0], points: [40, 90, 12, 5], champion: 1 }).map(x => x.j).join() === "1,2,0,3", "classement : manches gagnées, puis le moins de points restés en main");
}

console.log("8. Ce qu'un téléphone reçoit");
{
  const e = K.donner({ nb: 4, regles: {}, paquet: K.paquetEquilibre(alea(11), 4, 7), premier: 0, graine: 5 }), v = K.vue(e.etat, 2), txt = JSON.stringify(v);
  ok(v.main.join() === e.etat.mains[2].join() && v.nbs.join() === "7,7,7,7" && v.pioche === 79 && !("mains" in v) && !("graine" in v) && !("defausse" in v) && typeof v.pioche === "number", "la vue d'un siège : sa main, le nombre de cartes des autres, la taille de la pioche (ni les mains, ni la pioche, ni la graine)");
  ok(K.vue(e.etat, null).main === null && Object.keys(K.vueEvt(e.evt, 2).secret).join() === "2" && Object.keys(K.vueEvt(e.evt, null).secret).length === 0 && txt.length < 600, "un événement ne livre à un siège que sa propre main ; rien à un spectateur");
  let x = etat([[carte(2, 9), carte(2, 8)], [carte(3, 1), carte(3, 2)]], carte(1, 3)); x.pioche = x.pioche.filter(c => c !== carte(1, 7)); x.pioche.push(carte(1, 7));
  x = K.piocher(x).etat;
  ok(K.vue(x, 0).ma_piochee === carte(1, 7) && K.vue(x, 1).ma_piochee === null && K.vue(x, 1).piochee === true, "la carte piochée n'est montrée qu'à celui qui l'a tirée");
}

console.log("9. Le robot, et des parties entières");
{
  let e = etat([[carte(1, 5), carte(1, 19), 104, carte(1, 9)], [carte(3, 1), carte(3, 2)], [carte(2, 1), carte(2, 2), carte(2, 3)]], carte(1, 3));
  ok(K.choisir(e, true).carte === 104, "le suivant n'a plus que 2 cartes : le robot sort son Joker +4");
  e.mains[1] = [carte(3, 1), carte(3, 2), carte(3, 3), carte(3, 4)];
  ok(K.choisir(e, true).carte === carte(1, 19), "sinon il garde ses jokers pour plus tard et pose plutôt une carte d'action");
  e = etat([[104, carte(2, 1), carte(2, 2), carte(0, 4)], [carte(3, 1), carte(3, 2), carte(3, 3)]], carte(1, 3));
  const c = K.choisir(e, true);
  ok(c.a === "jouer" && c.carte === 104 && c.choix === 2, "sans autre carte à poser : son joker, en demandant la famille qu'il a le plus");
  ok(K.choisir(etat([[carte(2, 1)], [carte(3, 1)]], carte(1, 3)), true).a === "piocher" && K.choisir(etat([[carte(1, 5), carte(1, 6)], [carte(3, 1)]], carte(1, 3)), false).annonce === true, "rien à poser : il pioche ; le pilote automatique d'un joueur annonce toujours");
  // Parties entières entre robots : toutes les variantes, 2 à 6 joueurs. À chaque coup, l'état reste complet et la vue
  // d'un téléphone donne exactement les mêmes cartes posables que le moteur.
  const rnd = alea(2026); let valides = true, memes = true, finies = 0, actions = 0, longue = 0; const cas = {};
  for (let g = 0; g < 240; g++) {
    const nb = 2 + g % 5, R = regles({ cumul: !!(g & 1), pioche: !!(g & 2) && g % 3 === 0, sept: !!(g & 4), annonce: g % 7 !== 0, main: [5, 7, 9][g % 3], but: [1, 3][g % 2] });
    let x = K.donner({ nb, regles: R, paquet: K.paquetEquilibre(rnd, nb, R.main), premier: g, graine: K.tirerGraine(rnd) }).etat, n = 0;
    while (x.champion == null && n < 20000) {
      if (x.gagnant != null) { x = K.mancheSuivante(x, K.paquetEquilibre(rnd, nb, R.main)).etat; continue; }
      const v = K.vue(x, x.tour); memes = memes && K.coupsVue(v, x.tour).join() === K.coups(x).join() && K.coupsVue(K.vue(x, (x.tour + 1) % nb), (x.tour + 1) % nb).length === 0;
      const r = K.agir(x, K.choisir(x, true)); if (!r) { valides = false; break; }
      x = r.etat; n++; valides = valides && K.etatValide(x); const k = r.evt.effet || (r.evt.bloque ? "bloque" : r.evt.suite || r.evt.t); cas[k] = (cas[k] || 0) + 1; if (r.evt.oubli) cas.oubli = (cas.oubli || 0) + 1;
      if (r.evt.oubli && x.gagnant == null && x.oubli !== r.evt.j) valides = false;
      if (r.evt.t !== "contre" && r.evt.t !== "annonce" && !r.evt.oubli && x.oubli != null) valides = false;
    }
    if (x.champion != null) finies++; actions += n; longue = Math.max(longue, n);
  }
  ok(finies === 240 && valides, `240 parties entre robots vont au bout (${actions} actions, la plus longue : ${longue}), l'état reste complet à chaque coup`);
  ok(memes, "à chaque coup, un téléphone (qui ne connaît que sa vue) trouve les mêmes cartes posables que le serveur");
  ok(["blocage", "demi", "plus2", "plus4", "joker", "echange", "ronde", "encaisse", "choix", "passe", "oubli", "contre"].every(k => cas[k] > 0) && cas.contre > cas.oubli * .6 && cas.contre < cas.oubli * .9, "tous les cas des règles sont rencontrés : " + Object.keys(cas).sort().map(k => k + " " + cas[k]).join(", "));
}

console.log("10. Équité : aucun siège n'est avantagé");
{
  const rnd = alea(4242);
  for (const nb of [2, 4, 6]) {
    const N = nb === 2 ? 3000 : 2400, gains = Array(nb).fill(0); let coups = 0;
    for (let g = 0; g < N; g++) {
      let x = K.donner({ nb, regles: {}, paquet: K.paquetEquilibre(rnd, nb, 7), premier: Math.floor(rnd() * nb), graine: K.tirerGraine(rnd) }).etat;
      while (x.gagnant == null) { x = K.agir(x, K.choisir(x, false)).etat; coups++; }
      gains[x.gagnant]++;
    }
    const parts = gains.map(x => 100 * x / N), ecart = Math.max(...parts) - Math.min(...parts);
    console.log(`       ${nb} joueurs, ${N} manches entre robots identiques : ${parts.map(x => x.toFixed(1) + " %").join(" · ")} (attendu ${(100 / nb).toFixed(1)} %), ${Math.round(coups / N)} actions par manche`);
    ok(ecart < (nb === 2 ? 5 : 6), `à ${nb} joueurs, chaque siège gagne à peu près aussi souvent (écart de ${ecart.toFixed(1)} points)`);
  }
}

console.log("11. Rythme et mémoire locale");
{
  const R = K.RYTHME;
  ok(K.duree([{ t: "donne" }]) === R.donne && K.duree([{ t: "pioche", tirees: 9 }, { t: "passe" }]) === R.pioche + 6 * R.carte + R.passe && K.duree([{ t: "pose", effet: "plus2", oubli: true, fin: true }]) === R.pose + R.effet + R.oubli + R.fin
    && K.duree([{ t: "annonce" }, { t: "contre", tirees: 2 }]) === R.annonce + R.contre && R.oubli >= 2000, "durée des animations : la somme des événements (le serveur attend aussi longtemps avant de faire jouer le suivant)");
  const d = K.lire("t");
  ok(d.adversaires === 3 && d.regles.but === 3 && d.parties === 0 && d.solo === null && d.salons.length === 0, "mémoire vide : 3 adversaires, règles de base");
  K.reglages("t", { adversaires: 5, regles: { but: 10, cumul: true } }); K.reglages("t", { adversaires: 9, regles: { sept: true } });
  ok(K.lire("t").adversaires === 5 && K.lire("t").regles.but === 10 && K.lire("t").regles.cumul && K.lire("t").regles.sept && K.lire("u").adversaires === 3, "réglages gardés par profil (valeur hors limites ignorée)");
  const e = K.donner({ nb: 3, regles: {}, paquet: K.paquetEquilibre(alea(1), 3, 7), premier: 0, graine: 9 }).etat, sieges = [{ pseudo: "Moi" }, { pseudo: "A", bot: true }, { pseudo: "B", bot: true }];
  K.garderSolo("t", { etat: e, sieges });
  ok(K.lire("t").solo && K.lire("t").solo.etat.mains[0].join() === e.mains[0].join(), "partie contre les robots gardée pour être reprise");
  const cle = "quotidien_cartes_t", brut = JSON.parse(memoire[cle]); brut.solo.maj = Date.now() - 25 * 3600 * 1000; memoire[cle] = JSON.stringify(brut);
  ok(K.lire("t").solo === null, "abandonnée au bout de 24 heures");
  K.garderSolo("t", { etat: Object.assign({}, e, { pioche: e.pioche.slice(1) }), sieges });
  ok(K.lire("t").solo === null, "un état abîmé (carte manquante) n'est pas repris");
  K.garderSolo("t", { etat: e, sieges }); K.enregistrerPartie("t", true, 3); K.enregistrerPartie("t", false, 1);
  ok(K.lire("t").parties === 2 && K.lire("t").victoires === 1 && K.lire("t").manches === 4 && K.lire("t").solo === null, "partie finie : compteurs à jour, plus rien à reprendre");
  K.memoriserSalon("t", { code: "AAA111", titre: "Les cousins" }); K.memoriserSalon("t", { code: "BBB222" }); K.memoriserSalon("t", { code: "AAA111", titre: "Les cousins" });
  ok(K.lire("t").salons.map(x => x.code).join() === "AAA111,BBB222" && (K.oublierSalon("t", "AAA111"), K.lire("t").salons.length === 1), "tables rejointes : la plus récente d'abord, sans doublon, oubliées sur demande");
}

console.log(`\n${total - echecs}/${total} vérifications réussies`);
process.exit(echecs ? 1 : 0);
