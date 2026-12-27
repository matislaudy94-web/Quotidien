// BATAILLE (le jeu de cartes) : le moteur (bataille.js) sans navigateur. La force des cartes, la distribution, un pli,
// la bataille (simple, double, à trois), les joueurs à court de cartes, l'élimination, la fin de partie, les cinq
// points que la tradition ne fixe pas, des milliers de parties entières à 2, 3 et 4 joueurs (aucune carte perdue, toutes
// finies, hasard équitable) et la mémoire de l'appareil.
// Lancer : node tests/test_bataille.js
const fs = require("fs"), path = require("path"), vm = require("vm");
let echecs = 0, total = 0;
const ok = (c, m, d) => { total++; console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
const stock = {}; let heure = null;
const w = {}; vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "bataille.js"), "utf8"), vm.createContext({ window: w, localStorage: { getItem: (k) => k in stock ? stock[k] : null, setItem: (k, v) => { stock[k] = String(v); } },
  Date: Object.assign(function () { return new Date(); }, { now: () => heure == null ? Date.now() : heure }), JSON, Math, Array, Number, Object, Set }));
const B = w.QuotidienBataille;
// Un hasard reproductible (mulberry32).
let g = 20261223; const rnd = () => { g = (g + 0x6D2B79F5) | 0; let t = Math.imul(g ^ (g >>> 15), 1 | g); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
// Une carte s'écrit valeur + couleur : "6c" (6 de cœur), "Vp" (valet de pique), "10k" (10 de carreau), "At" (as de trèfle).
const VAL = { A: 1, V: 11, D: 12, R: 13 }, COUL = { p: 0, c: 1, k: 2, t: 3 };
const C = (s) => B.carte(VAL[s.slice(0, -1)] || Number(s.slice(0, -1)), COUL[s.slice(-1)]);
const L = (s) => s ? s.split(" ").map(C) : [];
const N = (c) => (["", "A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "V", "D", "R"][B.valeur(c)]) + "pckt"[B.couleur(c)];
const noms = (l) => l.map(N).join(" "), tries = (l) => l.slice().sort((a, b) => a - b).map(N).join(" ");
// Une partie dont on choisit le dessus de chaque tas (dans l'ordre où les cartes seront retournées) ; le reste du
// paquet est partagé à la suite. Avec « seules », les tas ne contiennent que les cartes données (fins de partie).
function partie(tas, jeu, seules) {
  const nb = tas.length, dessus = tas.map(L), pris = [].concat(...dessus), reste = B.paquet(jeu || 52).filter(c => !pris.includes(c));
  const E = B.nouvelle({ nb, jeu: jeu || 52 });
  if (seules) { E.tas = dessus.map(t => t.slice()); E.ecart = []; E.pot = []; E.horsJeu = reste; return E; }
  const part = Math.floor(B.paquet(jeu || 52).length / nb);
  E.tas = dessus.map(t => t.concat(reste.splice(0, part - t.length))); E.ecart = reste;
  return E;
}
const cartes = (E) => E.pot.concat(E.ecart, ...E.tas, E.horsJeu || []);
const entier = (E) => { const t = cartes(E), n = B.paquet(E.jeu).length; return t.length === n && new Set(t).size === n; };
const tailles = (E) => E.tas.map(t => t.length).join(",");
// Une partie jouée jusqu'au bout.
function jouerPartie(nb, jeu, alea) {
  const E = B.nouvelle({ nb, jeu, alea }); let moi = null;
  while (E.phase === "jeu") { const e = B.retourner(E, alea); if (!e) return { erreur: "retournement refusé", E }; if (!entier(E)) return { erreur: "carte perdue", E }; if (moi == null && E.elimines.includes(0)) moi = E.tours; }
  return { E, moi: moi == null ? E.tours : moi };
}

console.log("1. Les cartes et leur force");
ok(B.paquet(52).length === 52 && new Set(B.paquet(52)).size === 52 && B.paquet(32).length === 32, "un jeu de 52 cartes, un jeu de 32 cartes");
ok(tries(B.paquet(32).filter(c => B.couleur(c) === 0)) === "Ap 7p 8p 9p 10p Vp Dp Rp" && [0, 1, 2, 3].every(k => B.paquet(32).filter(c => B.couleur(c) === k).length === 8), "le jeu de 32 : du 7 à l'As, 8 cartes par couleur", tries(B.paquet(32).filter(c => B.couleur(c) === 0)));
const ordre = "A R D V 10 9 8 7 6 5 4 3 2".split(" ").map(v => C(v + "p"));
ok(ordre.every((c, i) => i === 0 || B.force(ordre[i - 1]) > B.force(c)) && B.force(C("Ap")) === B.AS, "ordre des cartes : As, Roi, Dame, Valet, 10, 9 … 2 (l'As bat tout)", ordre.map(B.force));
ok(["p", "c", "k", "t"].every(k => B.force(C("R" + k)) === 13 && B.force(C("2" + k)) === 2 && B.force(C("A" + k)) === 14), "la couleur ne compte pas : les quatre Rois se valent");
ok(B.nomCarte(C("Dt")) === "Dame de trèfle" && B.nomCarte(C("Ac")) === "As de cœur" && B.nomCarte(C("10k")) === "10 de carreau", "une carte a un nom");
ok(B.paquetOk(B.paquet(52), 52) && B.paquetOk(B.melanger(B.paquet(32), rnd), 32) && !B.paquetOk(B.paquet(52), 32) && !B.paquetOk(B.paquet(32), 52) && !B.paquetOk(B.paquet(52).slice(1).concat([1]), 52) && !B.paquetOk(null, 52), "un paquet incomplet, en double ou du mauvais jeu est refusé");
const m1 = B.melanger(B.paquet(52), rnd); ok(tries(m1) === tries(B.paquet(52)) && noms(m1) !== noms(B.paquet(52)), "battre les cartes ne perd ni n'ajoute aucune carte");

console.log("2. La distribution");
for (const [nb, jeu, part, ecart] of [[2, 52, 26, 0], [3, 52, 17, 1], [4, 52, 13, 0], [2, 32, 16, 0], [3, 32, 10, 2], [4, 32, 8, 0]]) {
  const E = B.nouvelle({ nb, jeu, alea: rnd });
  ok(E.tas.length === nb && E.tas.every(t => t.length === part) && E.ecart.length === ecart && entier(E) && E.phase === "jeu" && !E.pot.length && E.lice == null && !E.elimines.length, `${jeu} cartes à ${nb} joueurs : ${part} cartes chacun${ecart ? `, ${ecart} écartée${ecart > 1 ? "s" : ""}` : ""}`, [tailles(E), E.ecart.length]);
}
const pq = B.paquet(52), Ed = B.nouvelle({ nb: 3, jeu: 52, paquet: pq });
ok(noms(Ed.tas[0].slice(0, 3)) === noms([pq[0], pq[3], pq[6]]) && noms(Ed.tas[2].slice(0, 2)) === noms([pq[2], pq[5]]) && noms(Ed.ecart) === noms([pq[51]]), "les cartes sont données une par une, en commençant par le joueur 0 ; la dernière est écartée à 3 joueurs");
ok(B.nouvelle({ nb: 7 }).nb === 2 && B.nouvelle({ nb: 1 }).nb === 2 && B.nouvelle({ nb: 5, jeu: 40 }).jeu === 52 && B.nouvelle({}).tas.length === 2 && B.nouvelle().jeu === 52, "jamais moins de 2 joueurs ni plus de 4 ; un jeu inconnu devient le jeu de 52");
ok(B.nouvelle({ nb: 2, jeu: 32, paquet: B.paquet(52) }).tas.every(t => t.every(c => B.force(c) >= 7)), "un paquet arrangé du mauvais jeu n'est pas pris");

console.log("3. Un pli : la plus forte ramasse");
let E = partie(["Rp", "7c"]), e = B.retourner(E);
ok(e && !e.bataille && e.joue.length === 2 && e.joue[0].carte === C("Rp") && e.joue[1].carte === C("7c") && e.joue.every(x => x.cachee == null) && e.fortes.join() === "0" && e.gagnant === 0 && !e.egalite, "Roi contre 7 : le Roi l'emporte", e);
ok(tailles(E) === "27,25" && tries(e.butin) === tries(L("Rp 7c")) && tries(E.tas[0].slice(-2)) === tries(L("Rp 7c")) && !E.pot.length && E.plis === 1 && E.tours === 1 && entier(E), "le gagnant glisse les 2 cartes sous son tas", [tailles(E), noms(E.tas[0].slice(-2))]);
E = partie(["2p", "Ac"]); e = B.retourner(E); ok(e.gagnant === 1 && tailles(E) === "25,27", "2 contre As : l'As l'emporte", [e.gagnant, tailles(E)]);
E = partie(["10p", "Vc"]); e = B.retourner(E); ok(e.gagnant === 1, "10 contre Valet : le Valet l'emporte");
E = partie(["Dk", "Vt"]); e = B.retourner(E); ok(e.gagnant === 0, "Dame contre Valet : la Dame l'emporte");
E = partie(["9p", "Rc", "4k", "Dt"]); e = B.retourner(E);
ok(e.joue.length === 4 && e.gagnant === 1 && tailles(E) === "12,16,12,12" && e.butin.length === 4 && entier(E), "à 4 joueurs, la plus forte des quatre ramasse les 4 cartes", [e.gagnant, tailles(E)]);
E = partie(["9p", "Rc", "Ak"]); e = B.retourner(E); ok(e.gagnant === 2 && tailles(E) === "16,16,19" && E.ecart.length === 1, "à 3 joueurs aussi (la carte écartée ne bouge pas)", tailles(E));
// Les cartes gagnées ne sont jamais mélangées : l'ordre sous le tas ne dépend que du pli.
const vus = [0, 1, 2, 3].map(t => { const X = partie(["Rp", "7c"]); X.tours = t; B.retourner(X); return X.tas[0].slice(-2).map(c => c === C("Rp") ? "R" : "7").join(""); });
ok(vus.join() === "R7,R7,7R,R7", "jamais mélangées : la carte du gagnant d'abord, puis l'autre ; une fois sur trois, l'inverse", vus);
ok([1, 2, 3].map(t => B.ramasser([1, 2, 3, 4], [2, 4], t).join("")).join() === "2413,2413,1324", "chaque groupe garde l'ordre dans lequel il a été posé", [1, 2, 3].map(t => B.ramasser([1, 2, 3, 4], [2, 4], t).join("")));
const rejoue = () => { const X = partie(["9p 2k Rt", "9c 3k 5t"]); B.retourner(X); return noms(X.tas[0]); }; ok(rejoue() === rejoue(), "la même partie rejouée donne exactement les mêmes tas");

console.log("4. La bataille");
E = partie(["9p 2k Rt", "9c 3k 5t"]); e = B.retourner(E);
ok(e.egalite && e.gagnant == null && e.fortes.join() === "0,1" && E.lice.join() === "0,1" && E.pot.length === 2 && tailles(E) === "25,25" && E.batailles === 1 && E.serie === 1 && E.plis === 0, "9 contre 9 : bataille, les 2 cartes restent en jeu", e);
e = B.retourner(E);
ok(e.bataille && e.joue[0].cachee === C("2k") && e.joue[0].carte === C("Rt") && e.joue[1].cachee === C("3k") && e.joue[1].carte === C("5t") && e.gagnant === 0, "chacun pose une carte cachée puis en retourne une : Roi contre 5, le Roi l'emporte", e);
ok(e.butin.length === 6 && tries(e.butin) === tries(L("9p 2k Rt 9c 3k 5t")) && tailles(E) === "29,23" && E.lice == null && !E.pot.length && E.serie === 0 && E.plusLongue === 1 && E.plis === 1 && E.tours === 2 && entier(E), "il ramasse les 6 cartes, cartes cachées comprises", [tailles(E), noms(e.butin)]);
// Double bataille.
E = partie(["9p 2k Rt 4p 6p", "9c 3k Rc 5p Ak"]); B.retourner(E); e = B.retourner(E);
ok(e.bataille && e.egalite && e.gagnant == null && E.pot.length === 6 && E.batailles === 2 && E.serie === 2 && E.lice.join() === "0,1", "Roi contre Roi pendant la bataille : nouvelle bataille", e);
e = B.retourner(E);
ok(e.gagnant === 1 && e.butin.length === 10 && tailles(E) === "21,31" && E.plusLongue === 2 && E.serie === 0 && entier(E), "la deuxième bataille départage : 10 cartes ramassées d'un coup", [tailles(E), e.butin.length]);
// À trois : seuls les joueurs à égalité font la bataille, la carte du troisième reste en jeu.
E = partie(["Rp 2k 7t", "5c 8k 9k", "Rk 3t 10p"]); e = B.retourner(E);
ok(e.egalite && e.fortes.join() === "0,2" && E.lice.join() === "0,2" && E.pot.length === 3 && tailles(E) === "16,16,16", "à 3 joueurs, deux Rois et un 5 : bataille entre les deux Rois seulement", e);
e = B.retourner(E);
ok(e.joue.length === 2 && e.joue.map(x => x.j).join() === "0,2" && e.gagnant === 2 && e.butin.length === 7 && e.butin.includes(C("5c")) && tailles(E) === "14,16,21" && noms(E.tas[1].slice(0, 2)) === "8k 9k" && entier(E), "le troisième ne joue pas : sa carte va au gagnant de la bataille (7 cartes)", [tailles(E), e.joue.map(x => x.j)]);
// Égalité entre des cartes qui ne sont pas les plus fortes : pas de bataille.
E = partie(["7p", "7c", "Rk"]); e = B.retourner(E); ok(!e.egalite && e.gagnant === 2 && E.batailles === 0, "deux 7 et un Roi : pas de bataille, le Roi ramasse tout");
// Bataille à trois, puis à deux.
E = partie(["Ap 2p Dp", "Ac 2c Dc", "Ak 2k 3k", "4t"]); e = B.retourner(E);
ok(e.fortes.join() === "0,1,2" && E.lice.length === 3, "trois As : bataille à trois");
e = B.retourner(E); ok(e.joue.length === 3 && e.egalite && e.fortes.join() === "0,1" && E.lice.join() === "0,1" && E.serie === 2 && E.pot.length === 10, "deux Dames et un 3 : la bataille continue entre les deux Dames", e);

console.log("5. À court de cartes pendant une bataille");
// Une seule carte : elle est retournée directement, sans carte cachée.
E = partie(["9p Rp", "9c 3k 5t"], 52, true); B.retourner(E); e = B.retourner(E);
ok(e.joue[0].cachee == null && e.joue[0].carte === C("Rp") && e.joue[1].cachee === C("3k") && e.joue[1].carte === C("5t") && e.gagnant === 0 && tailles(E) === "5,0", "il ne me reste qu'une carte : je la retourne directement, sans carte cachée (et elle gagne)", e);
ok(e.fin && e.gagnantPartie === 0 && E.phase === "fin" && E.gagnant === 0 && e.elimines.join() === "1" && entier(E), "l'autre n'a plus de cartes : il est éliminé, je gagne la partie");
// Plus aucune carte : la bataille est perdue.
E = partie(["9p", "9c 3k 5t"], 52, true); e = B.retourner(E);
ok(e.egalite && !e.fin && E.phase === "jeu" && !E.elimines.length && E.lice.join() === "0,1", "ma dernière carte fait bataille : je ne suis pas encore éliminé");
e = B.retourner(E);
ok(e.bataille && e.forfaits.join() === "0" && !e.joue.length && e.gagnant === 1 && e.butin.length === 2 && e.elimines.join() === "0" && e.fin && E.gagnant === 1 && tailles(E) === "0,4" && entier(E), "sans carte pour la bataille, je la perds : l'autre ramasse sans retourner, et gagne la partie", e);
// À trois : celui qui n'a plus de carte sort de la bataille, les deux autres la finissent.
E = partie(["Ap", "Ac 2c Dc 4c", "Ak 2k 3k 5k"], 52, true); B.retourner(E); e = B.retourner(E);
ok(e.forfaits.join() === "0" && e.joue.length === 2 && e.gagnant === 1 && e.elimines.join() === "0" && !e.fin && E.elimines.join() === "0" && tailles(E) === "0,8,1" && e.butin.length === 7 && entier(E), "à 3 : le joueur sans carte perd la bataille, les deux autres la finissent sans lui", e);
// Tous les joueurs en bataille sont à court : ils sortent, les cartes restent en jeu pour le pli suivant.
E = partie(["Ap", "Ac", "5k 9k", "6t 2t"], 52, true); B.retourner(E); e = B.retourner(E);
ok(e.bataille && e.forfaits.join() === "0,1" && e.gagnant == null && e.reste === 4 && e.elimines.join() === "0,1" && !e.fin && E.pot.length === 4 && E.lice == null && B.enJeu(E).join() === "2,3", "deux joueurs en bataille sans carte : éliminés tous les deux, les 4 cartes restent en jeu", e);
e = B.retourner(E); ok(!e.bataille && e.gagnant === 2 && e.butin.length === 6 && tailles(E) === "0,0,6,0" && e.fin && E.gagnant === 2 && entier(E), "le gagnant du pli suivant ramasse aussi ces cartes (6 cartes) ; ici, il gagne la partie", [tailles(E), e.butin.length]);
// … et s'il ne reste alors qu'un joueur, il gagne et ramasse tout.
E = partie(["Ap", "Ac", "5k 9k"], 52, true); B.retourner(E); e = B.retourner(E);
ok(e.fin && e.gagnantPartie === 2 && E.gagnant === 2 && tailles(E) === "0,0,4" && !E.pot.length && B.classement(E).join() === "2,1,0" && entier(E), "s'il ne reste qu'un joueur, il gagne la partie et ramasse les cartes en jeu", [tailles(E), B.classement(E)]);
// À deux, tous les deux à court : partie nulle.
E = partie(["9p", "9c"], 52, true); B.retourner(E); e = B.retourner(E);
ok(e.fin && e.nul && e.gagnantPartie == null && E.nul && E.gagnant == null && E.phase === "fin" && E.elimines.length === 2 && E.pot.length === 2, "à 2 joueurs, plus personne n'a de carte : partie nulle", e);

console.log("6. Élimination et fin de partie");
E = partie(["3p", "Rc 2c", "Ak 5k"], 52, true); e = B.retourner(E);
ok(e.gagnant === 2 && e.elimines.join() === "0" && !e.fin && E.elimines.join() === "0" && B.enJeu(E).join() === "1,2" && tailles(E) === "0,1,4", "un joueur sans carte est éliminé, les autres continuent", e);
e = B.retourner(E); ok(e.joue.length === 2 && e.joue.every(x => x.j !== 0), "l'éliminé ne retourne plus rien");
e = B.retourner(E) || e;
ok(E.phase === "fin" && E.gagnant != null && B.classement(E)[0] === E.gagnant && B.classement(E)[2] === 0 && B.classement(E).length === 3, "le dernier à avoir des cartes gagne ; classement : le gagnant, puis les éliminés du dernier au premier", B.classement(E));
ok(B.retourner(E) === null && E.phase === "fin", "partie finie : plus aucun retournement");
ok(B.retourner(null) === null && B.retourner(undefined) === null, "sans partie, rien ne se passe");
// Deux joueurs éliminés au même pli : rangés dans l'ordre des joueurs.
E = partie(["3p", "4c", "Ak 5k", "2t 8t"], 52, true); e = B.retourner(E); ok(e.elimines.join() === "0,1" && B.classement(E).join() === "2,3,1,0", "deux éliminés au même pli ; avant la fin, le classement suit la taille des tas", B.classement(E));
// Le garde-fou : au-delà de LIMITE retournements, le plus gros tas gagne.
E = partie(["Rp", "7c"]); E.tours = B.LIMITE - 1; e = B.retourner(E);
ok(e.fin && e.limite && E.limite && E.gagnant === 0 && !E.nul && E.phase === "fin", "garde-fou : la partie s'arrête, le plus gros tas gagne", e);
E = partie(["9p 2k", "9c 3k"]); E.tours = B.LIMITE - 1; e = B.retourner(E); ok(e.fin && e.limite && E.nul && E.gagnant == null && E.lice == null, "garde-fou à égalité de cartes : partie nulle");
// « finir » joue la partie jusqu'au bout.
E = B.nouvelle({ nb: 4, jeu: 32, alea: rnd }); B.finir(E); ok(E.phase === "fin" && (E.gagnant != null || E.nul) && entier(E) && B.finir(E) === E, "« finir » mène la partie à son terme (les robots entre eux)", [E.tours, E.gagnant]);

console.log("6 bis. Abandonner (table entre amis)");
// À trois : les cartes de celui qui abandonne sont remises en jeu, le gagnant du pli suivant les ramasse.
E = partie(["Rp 2k", "5c 3k", "9t 4k"], 52, true);
let ea = B.abandonner(E, 2, rnd);
ok(ea && ea.abandon === 2 && ea.cartes === 2 && !ea.fin && E.tas[2].length === 0 && E.elimines.join() === "2" && E.pot.length === 2 && E.phase === "jeu", "à trois, un joueur abandonne : ses 2 cartes sont remises en jeu, la partie continue", ea);
let ep = B.retourner(E);
ok(ep.gagnant === 0 && ep.butin.length === 4 && E.tas[0].length === 5 && E.pot.length === 0 && ep.joue.length === 2, "le gagnant du pli suivant ramasse aussi ces cartes", [ep.gagnant, ep.butin.length, E.tas.map(t => t.length)]);
ok(B.abandonner(E, 2, rnd) === null && B.abandonner(E, 7, rnd) === null, "on n'abandonne pas deux fois, ni à une place qui n'existe pas");
// En pleine bataille : celui qui abandonne sort de la bataille ; s'il n'y reste personne d'autre, elle s'arrête.
E = partie(["9p 2k Rt", "9c 3k 5t", "4p 6k 7t"], 52, true); B.retourner(E);
ok(E.lice.join() === "0,1", "(bataille entre les deux premiers)");
ea = B.abandonner(E, 1, rnd);
ok(E.lice.join() === "0" && E.pot.length === 5 && !ea.fin && E.tas[0].length + E.tas[1].length + E.tas[2].length + E.pot.length === 9, "abandon en pleine bataille : il en sort, ses cartes rejoignent les cartes en jeu", [E.lice, E.pot.length]);
ep = B.retourner(E);
ok(ep.bataille && ep.gagnant === 0 && E.tas[0].length === 7 && E.pot.length === 0 && E.lice === null, "celui qui reste en bataille la finit seul et ramasse tout", [ep.gagnant, E.tas.map(t => t.length)]);
// À deux : l'autre gagne tout de suite, avec toutes les cartes.
E = partie(["9p 2k", "9c 3k"], 52, true); B.retourner(E); ea = B.abandonner(E, 0, rnd);
ok(ea.fin && ea.gagnantPartie === 1 && E.phase === "fin" && E.gagnant === 1 && E.tas[1].length === 4 && E.pot.length === 0 && E.lice === null, "à deux, même en pleine bataille : l'autre gagne et ramasse toutes les cartes", [ea, E.tas.map(t => t.length)]);
ok(B.abandonner(E, 1, rnd) === null, "une fois la partie finie, plus d'abandon");

console.log("7. Des parties entières : aucune carte perdue, toutes finies, hasard équitable");
for (const [nb, jeu, parties] of [[2, 32, 1500], [3, 32, 1200], [4, 32, 1200], [2, 52, 700], [3, 52, 500], [4, 52, 500]]) {
  const gains = Array(nb).fill(0), tours = []; let erreur = null, nuls = 0, limites = 0, pasToutes = 0, serie = 0, classementFaux = 0;
  for (let i = 0; i < parties && !erreur; i++) {
    const r = jouerPartie(nb, jeu, rnd); if (r.erreur) { erreur = r.erreur; break; }
    const X = r.E; tours.push(X.tours); if (X.nul) nuls++; else gains[X.gagnant]++; if (X.limite) limites++;
    if (!X.nul && X.tas[X.gagnant].length !== B.paquet(jeu).length - X.ecart.length) pasToutes++;
    const c = B.classement(X); if (c.length !== nb || new Set(c).size !== nb || (!X.nul && c[0] !== X.gagnant)) classementFaux++;
    serie = Math.max(serie, X.plusLongue);
  }
  tours.sort((a, b) => a - b); const med = tours[tours.length >> 1], part = parties / nb;
  ok(!erreur && !limites && !pasToutes && !classementFaux, `${jeu} cartes à ${nb} joueurs, ${parties} parties : toutes finies, le gagnant a toutes les cartes, aucune carte perdue (médiane ${med} retournements, plus longue ${tours[tours.length - 1]}, ${serie} batailles d'affilée au plus)`, { erreur, limites, pasToutes, classementFaux });
  ok(gains.every(n => Math.abs(n - part) < 4.5 * Math.sqrt(part * (1 - 1 / nb))) && nuls < 3, `   chacun gagne à peu près une fois sur ${nb} : ${gains.join(" / ")}`, [gains, nuls]);
}

console.log("8. La mémoire de l'appareil");
const P = "essai";
let mem = B.memoire(P);
ok(mem.solo === null && mem.reglages.adversaires === 1 && mem.reglages.jeu === 32 && mem.bilans[32].parties === 0 && mem.bilans[52].victoires === 0 && !mem.historique.length && mem.records.serie === 0, "au début : rien de gardé, 2 joueurs, jeu de 32 cartes");
B.reglerSolo(P, { adversaires: 3 }); B.reglerSolo(P, { jeu: 52 }); B.reglerSolo(P, { adversaires: 9, jeu: 40 }); mem = B.memoire(P);
ok(mem.reglages.adversaires === 3 && mem.reglages.jeu === 52, "les réglages sont gardés ; une valeur impossible est ignorée", mem.reglages);
E = B.nouvelle({ nb: 3, jeu: 32, alea: rnd }); B.retourner(E); B.retourner(E);
B.garderSolo(P, { noms: ["Toi", "Hector", "Judith"], E }); mem = B.memoire(P);
ok(mem.solo && mem.solo.noms.join() === "Toi,Hector,Judith" && JSON.stringify(mem.solo.E) === JSON.stringify(E) && mem.solo.E !== E, "la partie en cours est gardée telle quelle, au retournement près");
// Une bataille en cours se garde aussi.
let Eb = partie(["9p 2k Rt", "9c 3k 5t"]); B.retourner(Eb); B.garderSolo(P, { noms: ["Toi", "Hector"], E: Eb });
ok(B.etatOk(Eb) && B.memoire(P).solo.E.lice.join() === "0,1" && B.memoire(P).solo.E.pot.length === 2, "une bataille en cours est gardée (les cartes en jeu et les joueurs en bataille)");
// Une partie abîmée n'est pas reprise.
const abime = (f) => { const X = JSON.parse(JSON.stringify(Eb)); f(X); return B.etatOk(X); };
ok(!abime(X => X.tas[0].pop()) && !abime(X => { X.tas[0][0] = X.tas[1][0]; }) && !abime(X => { X.tas[0].push(99); }), "une carte en moins, en double ou inconnue : la partie n'est pas reprise");
ok(!abime(X => { X.nb = 5; }) && !abime(X => { X.jeu = 40; }) && !abime(X => { X.phase = "fin"; }) && !abime(X => { X.gagnant = 0; }) && !abime(X => { X.lice = [0]; }) && !abime(X => { X.lice = [0, 0]; }) && !abime(X => { X.lice = null; }) && !abime(X => { X.elimines = [1]; }) && !abime(X => { X.tours = -1; }) && !abime(X => { X.serie = 0; }) && !abime(X => { X.tas = null; }) && !B.etatOk(null) && !B.etatOk("x"),
  "un état qui n'a pas de sens (joueurs, jeu, bataille sans cartes en jeu, éliminé qui a des cartes, compteurs) est refusé");
ok(!abime(X => { X.pot = []; X.tas[0].push(...Eb.pot); }) && abime(X => { X.pot = []; X.tas[0].push(...Eb.pot); X.lice = null; X.serie = 0; }), "une bataille sans carte en jeu est refusée ; le même état hors bataille est accepté");
// Passé 24 heures, la partie est abandonnée.
heure = Date.now() + 23 * 3600 * 1000; ok(B.memoire(P).solo !== null, "23 heures après : la partie est toujours là");
heure = Date.now() + 25 * 3600 * 1000; ok(B.memoire(P).solo === null, "25 heures après : elle n'est plus proposée"); heure = null;
// Une partie où le joueur de l'appareil est éliminé n'est jamais reprise.
const Ee = B.nouvelle({ nb: 3, jeu: 32, alea: rnd }); Ee.tas[1].push(...Ee.tas[0]); Ee.tas[0] = []; Ee.elimines = [0];
B.garderSolo(P, { noms: ["Toi", "Hector", "Judith"], E: Ee }); ok(B.etatOk(Ee) && B.memoire(P).solo === null, "une partie où je suis déjà éliminé n'est pas proposée");
B.garderSolo(P, { noms: ["Toi", "Hector"], E: Eb }); B.garderSolo(P, null); ok(B.memoire(P).solo === null, "la partie gardée s'efface");
stock["quotidien_bataille_" + P + "2"] = "{pas du json"; ok(B.memoire(P + "2").solo === null && B.memoire(P + "2").bilans[32].parties === 0, "une mémoire illisible repart de zéro");
// Bilans, records, historique.
B.garderSolo(P, { noms: ["Toi", "Hector"], E: Eb });
B.enregistrerPartie(P, { jeu: 32, noms: ["Toi", "Hector"], rangs: [0, 1], gagnant: 0, tours: 120, batailles: 14, serie: 2 }); mem = B.memoire(P);
ok(mem.bilans[32].parties === 1 && mem.bilans[32].victoires === 1 && mem.bilans[52].parties === 0 && mem.solo === null && mem.historique.length === 1 && mem.historique[0].gagnant === 0 && mem.historique[0].tours === 120 && mem.historique[0].rangs.join() === "0,1", "une victoire entre dans le bilan du jeu de 32 et dans l'historique ; la partie gardée s'efface", mem.bilans);
ok(mem.records.serie === 2 && mem.records.courte === 120 && mem.records.longue === 120, "records : batailles d'affilée, victoire la plus rapide, partie la plus longue", mem.records);
B.enregistrerPartie(P, { jeu: 52, noms: ["Toi", "Hector", "Judith"], rangs: [1, 0, 2], gagnant: 1, tours: 60, batailles: 9, serie: 3 }); mem = B.memoire(P);
ok(mem.bilans[52].parties === 1 && mem.bilans[52].victoires === 0 && mem.records.serie === 3 && mem.records.courte === 120 && mem.records.longue === 120 && mem.historique[0].gagnant === 1 && mem.historique.length === 2, "une défaite compte une partie, pas de victoire ; elle ne change pas le record de la victoire la plus rapide", [mem.bilans, mem.records]);
B.enregistrerPartie(P, { jeu: 32, noms: ["Toi", "Hector"], rangs: [1, 0], gagnant: null, tours: 900, batailles: 80, serie: 5, abandon: true }); mem = B.memoire(P);
ok(mem.bilans[32].parties === 2 && mem.bilans[32].victoires === 1 && mem.historique[0].abandon && mem.historique[0].gagnant === -1 && mem.records.serie === 3 && mem.records.longue === 120, "un abandon compte comme une défaite et ne change aucun record", [mem.bilans, mem.records]);
B.enregistrerPartie(P, { jeu: 32, noms: ["Toi", "Hector"], rangs: [0, 1], gagnant: null, tours: 30, batailles: 15, serie: 15, nul: true }); mem = B.memoire(P);
ok(mem.bilans[32].parties === 3 && mem.bilans[32].victoires === 1 && mem.historique[0].nul && mem.records.serie === 15 && mem.records.courte === 120, "une partie nulle n'est pas une victoire");
B.enregistrerPartie(P, { jeu: 40, noms: ["Toi", "Hector"], rangs: [0, 1], gagnant: 0, tours: 10, batailles: 1, serie: 1 }); ok(B.memoire(P).historique.length === 4, "une partie d'un jeu inconnu n'est pas enregistrée");
for (let i = 0; i < 25; i++) B.enregistrerPartie(P, { jeu: 32, noms: ["Toi", "Hector"], rangs: [0, 1], gagnant: 0, tours: 100 + i, batailles: 10, serie: 1 }); mem = B.memoire(P);
ok(mem.historique.length === 20 && mem.historique[0].tours === 124 && mem.bilans[32].parties === 28 && mem.records.courte === 100 && mem.records.longue === 124, "l'historique garde les 20 dernières parties, la plus récente en premier", [mem.historique.length, mem.records]);
stock["quotidien_bataille_" + P] = JSON.stringify(Object.assign(JSON.parse(stock["quotidien_bataille_" + P]), { historique: [{ jeu: 32, noms: ["Toi", "x"], rangs: [0, 5] }, { jeu: 32, noms: ["Toi"], rangs: [0, 1] }, null, { t: 1, jeu: 52, noms: ["Toi", "Ogier"], rangs: [1, 0], gagnant: 1, tours: 5, batailles: 0 }] }));
ok(B.memoire(P).historique.length === 1 && B.memoire(P).historique[0].noms[1] === "Ogier", "un historique abîmé est nettoyé");
ok(B.memoire("autre").bilans[32].parties === 0 && B.memoire("autre").historique.length === 0, "chaque profil a sa mémoire");
// Les tables entre amis : seuls le code et un titre sont gardés, 8 au plus, la plus récente d'abord.
ok(B.memoire("tables").salons.length === 0, "au début : aucune table gardée");
B.memoriserSalon("tables", { code: "AAAAAA", titre: "Avec Bob" }); B.memoriserSalon("tables", { code: "BBBBBB", titre: "Avec Chloé" }); B.memoriserSalon("tables", { code: "AAAAAA", titre: "Avec Bob, David" });
ok(JSON.stringify(B.memoire("tables").salons) === JSON.stringify([{ code: "AAAAAA", titre: "Avec Bob, David" }, { code: "BBBBBB", titre: "Avec Chloé" }]), "une table rouverte remonte en tête, sans doublon ; rien d'autre que le code et le titre", B.memoire("tables").salons);
for (let i = 0; i < 10; i++) B.memoriserSalon("tables", { code: "T" + i, titre: "" });
ok(B.memoire("tables").salons.length === 8 && B.memoire("tables").salons[0].code === "T9" && B.memoire("tables").salons[0].titre === "T9", "8 tables au plus ; sans titre, le code en tient lieu");
B.oublierSalon("tables", "T9"); B.oublierSalon("tables", "inconnu"); ok(B.memoire("tables").salons.length === 7 && B.memoire("tables").salons[0].code === "T8", "une table fermée est oubliée");
B.reglerSolo("tables", { jeu: 52 }); B.enregistrerPartie("tables", { jeu: 32, noms: ["Toi", "Hector"], rangs: [0, 1], gagnant: 0, tours: 50, batailles: 3, serie: 1 });
ok(B.memoire("tables").salons.length === 7 && B.memoire("tables").bilans[32].parties === 1, "les tables et les parties contre les robots se gardent côte à côte");

console.log(echecs ? `\n${echecs} ÉCHEC(S) sur ${total} vérifications.` : `\nTout est bon (${total} vérifications).`);
process.exit(echecs ? 1 : 0);
