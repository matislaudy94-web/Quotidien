// PASSE-COULEUR : le moteur (couleur.js), sans page. Parcours reproductibles, physique, contacts, paliers, mémoire, et
// un joueur automatique (tests/couleur_robot.js) qui termine chaque niveau et chaque format de course.
// Lancer : node tests/test_couleur.js
const fs = require("fs"), path = require("path"), vm = require("vm");
let echecs = 0, total = 0;
const ok = (c, m, d) => { total++; console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
const boite = {}, ctx = { localStorage: { getItem: (k) => k in boite ? boite[k] : null, setItem: (k, v) => { boite[k] = String(v); } } }; ctx.globalThis = ctx;
vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "couleur.js"), "utf8"), ctx);
const PC = ctx.QuotidienCouleur, { jouer } = require("./couleur_robot.js"), txt = (x) => JSON.stringify(x);

console.log("Parcours");
const F = PC.FORMATS, P1 = PC.parcours(12345, F.moyen), P1b = PC.parcours(12345, F.moyen), P2 = PC.parcours(12346, F.moyen);
ok(txt(P1) === txt(P1b) && txt(P1) !== txt(P2), "même graine : même parcours ; autre graine : autre parcours");
const tous = PC.NIVEAUX.map(n => PC.parcours(n.graine, n)).concat(["facile", "moyen", "difficile", "express30", "express60", "survie"].flatMap(id => [1, 2, 3, 4, 5, 6, 7, 8].map(g => PC.parcours(g * 7919, F[id]))));
const rangs = tous.every(P => P.groupes.every((g, i) => g.bas < g.haut && (!i || P.groupes[i - 1].haut + 150 <= g.bas)) && P.groupes[0].bas >= 200 && P.groupes[P.groupes.length - 1].haut + 140 <= P.arrivee);
ok(rangs, `${tous.length} parcours : les obstacles se suivent sans se chevaucher, avec la place de rebondir entre deux, et l'arrivée est dégagée`);
const libres = tous.every(P => P.changeurs.concat(P.paliers.slice(1)).every(x => P.groupes.every(g => x.y < g.bas - 30 || x.y > g.haut + 30)) && P.changeurs.every((c, i) => c.vers >= 0 && c.vers < 4 && c.vers !== (i ? P.changeurs[i - 1].vers : P.depart)));
ok(libres, "pastilles et paliers sont entre les obstacles ; une pastille donne toujours une autre couleur");
const types = new Set(tous.flatMap(P => P.groupes.map(g => g.type)));
ok(["anneau", "barre", "feu", "moulin", "double", "deux"].every(t => types.has(t)) && PC.parcours(1, PC.NIVEAUX[0]).groupes.every(g => ["anneau", "barre", "feu"].includes(g.type)), "six sortes d'obstacles ; le premier niveau n'a que les plus simples", [...types]);
ok(PC.NIVEAUX.length === 12 && PC.NIVEAUX.every((n, i) => n.id === i + 1 && (!i || (n.longueur > PC.NIVEAUX[i - 1].longueur && n.d1 >= PC.NIVEAUX[i - 1].d1)) && n.cible < n.temps), "12 niveaux, de plus en plus longs et difficiles");
ok(PC.graineDuJour("2026-12-24", "express30") === PC.graineDuJour("2026-12-24", "express30") && PC.graineDuJour("2026-12-24", "express30") !== PC.graineDuJour("2026-12-25", "express30") && PC.graineDuJour("2026-12-24", "express30") !== PC.graineDuJour("2026-12-24", "express60"), "le parcours du jour : le même pour tous, un autre le lendemain");

console.log("Deux anneaux l'un dans l'autre");
let duos = 0, accord = true;
for (const P of tous) for (const g of P.groupes) if (g.type === "deux") { duos++; const [a, b] = g.parts;
  for (let k = 0; k < 400; k++) { const t = k * .0371 + 1e-4; for (const ang of [PC.QUART, 3 * PC.QUART]) if (PC.coulArc(a, ang, t) !== PC.coulArc(b, ang, t)) accord = false; } }
ok(duos > 20 && accord, `${duos} doubles anneaux : sur le trajet de la bille, les deux montrent toujours la même couleur`);

console.log("La bille");
const vide = { depart: 2, groupes: [], changeurs: [{ y: 300, vers: 0 }], paliers: [{ y: 0 }, { y: 400 }], arrivee: 700 };
let E = PC.nouvelEtat(vide); for (let i = 0; i < 30; i++) PC.pas(vide, E, false);
ok(E.y === PC.RAYON && E.vy === 0 && E.tic === 30, "au départ, elle attend posée sur le sol");
ok(PC.pas(vide, E, true) === "saut", "un toucher : elle saute"); let sommet = E.y; for (let i = 0; i < 80; i++) { PC.pas(vide, E, false); sommet = Math.max(sommet, E.y); }
ok(sommet > PC.RAYON + 55 && sommet < PC.RAYON + 75 && E.y === PC.RAYON, "un bond d'environ 6 mètres, puis elle retombe sur le sol", sommet);
const monter = (P, e, jusqua) => { const evs = []; for (let i = 0; i < 3000 && e.y < jusqua && !e.fini; i++) { const ev = PC.pas(P, e, e.vy <= 0); if (ev && ev !== "saut") evs.push(ev); if (ev === "choc") break; } return evs; };   // monte d'un bond à chaque sommet, s'arrête au premier choc
let evs = monter(vide, E, 380); ok(evs.join() === "couleur" && E.couleur === 0 && E.iCh === 1, "la pastille lui donne sa couleur", evs);
evs = monter(vide, E, 440); ok(evs.includes("palier") && E.sol === 400 && E.palier === 1, "palier franchi : il devient le sol");
for (let i = 0; i < 200; i++) PC.pas(vide, E, false); ok(E.y === 400 + PC.RAYON, "elle ne retombe pas plus bas que le palier");
evs = monter(vide, E, 9999); ok(evs.pop() === "arrivee" && E.fini && PC.pas(vide, E, true) === null && PC.metres(E.haut) === 70, "la ligne d'arrivée arrête la partie", E);

console.log("Les obstacles");
// Une barre immobile : segments de 100, la bille (x = 0) est dans le segment de couleur c0.
const barre = (c0, v) => ({ depart: 1, groupes: [{ type: "barre", bas: 200, haut: 218, parts: [{ t: "b", cy: 209, e: 18, L: 100, v: v || 0, ph: -50, c0 }] }], changeurs: [], paliers: [{ y: 0 }], arrivee: 600 });
E = PC.nouvelEtat(barre(1)); evs = monter(barre(1), E, 300); ok(!evs.includes("choc") && E.y >= 300 && E.chutes === 0, "sa couleur : elle traverse");
const B0 = barre(0); E = PC.nouvelEtat(B0); evs = monter(B0, E, 300); ok(evs.join() === "choc" && E.chutes === 1 && E.gel === PC.GEL && E.y < 209, "une autre couleur : choc", evs);
let n = 0; while (PC.pas(B0, E, true) !== "retour" && n < 100) n++; ok(n === PC.GEL - 1 && E.y === PC.RAYON && E.couleur === 1, "elle repart du sol un peu plus d'une demi-seconde après, les touchers pendant l'attente ne comptent pas", n);
const Bb = barre(1); Bb.groupes[0].parts[0].ph = -2; ok(PC.contact(Bb.groupes[0].parts[0], 209, 0) === 0b11 && PC.contact(Bb.groupes[0].parts[0], 150, 0) === 0, "à cheval sur deux segments, elle touche les deux couleurs ; loin de la barre, rien");
const Bv = barre(0, -100); E = PC.nouvelEtat(Bv); evs = monter(Bv, E, 300);
ok(!evs.includes("choc") && E.tic > 30 && E.tic < 90, "la barre défile : le temps d'arriver, c'est son segment qui est devant elle", [evs, E.tic]);
// Un anneau immobile : arc du bas de couleur 3, arc du haut de couleur 1 ; une pastille au milieu.
const A = { t: "a", cy: 400, R: 100, e: 16, w: 0, ph: PC.QUART / 2, c0: 1, m: false };
ok(PC.coulArc(A, PC.QUART, 0) === 1 && PC.coulArc(A, 3 * PC.QUART, 0) === 3 && PC.contact(A, 400, 0) === 0 && PC.contact(A, 300, 0) === 1 << 3 && PC.contact(A, 500, 0) === 1 << 1, "un anneau : la bille ne le touche qu'en le traversant, en bas puis en haut");
const An = (pastille) => ({ depart: 3, groupes: [{ type: "anneau", bas: 292, haut: 508, parts: [A] }], changeurs: pastille ? [{ y: 400, vers: 1 }] : [], paliers: [{ y: 0 }], arrivee: 800 });
E = PC.nouvelEtat(An(true)); evs = monter(An(true), E, 600); ok(evs.join() === "couleur" && E.y >= 600, "elle entre par l'arc de sa couleur, change au milieu, sort par l'autre", evs);
E = PC.nouvelEtat(An(false)); evs = monter(An(false), E, 600); ok(evs.join() === "choc" && E.y > 400 && E.y < 500, "sans la pastille, la sortie lui est fermée", evs);
// Un moulin immobile : un bras de couleur 2 couché en travers de la piste.
const M = { t: "m", cx: 62, cy: 400, A: 100, e: 14, w: 0, ph: Math.PI, c0: 2 };
ok(PC.contact(M, 400, 0) === 1 << 2 && PC.contact(M, 430, 0) === 0 && PC.contact(M, 370, 0) === 0, "un moulin : seul le bras qui barre la piste est touché");
M.ph = Math.PI + PC.QUART / 2; ok(PC.contact(M, 400, 0) === 0, "entre deux bras, la piste est libre");
// Après un palier, un choc ramène au palier avec la couleur et les pastilles du passage.
const PP = { depart: 0, groupes: [{ type: "barre", bas: 600, haut: 618, parts: [{ t: "b", cy: 609, e: 18, L: 100, v: 0, ph: -50, c0: 3 }] }], changeurs: [{ y: 150, vers: 2 }, { y: 450, vers: 1 }], paliers: [{ y: 0 }, { y: 300 }], arrivee: 900 };
E = PC.nouvelEtat(PP); evs = monter(PP, E, 700); while (E.gel) PC.pas(PP, E, false);
ok(evs.join() === "couleur,palier,couleur,choc" && E.y === 300 + PC.RAYON && E.couleur === 2 && E.iCh === 1, "choc après un palier : retour au palier, avec la couleur qu'elle y avait ; la pastille d'après est à reprendre", [evs, E]);

console.log("Le joueur automatique termine tout");
const lents = [], t0 = Date.now();
for (const nv of PC.NIVEAUX) { const r = jouer(PC, PC.parcours(nv.graine, nv), nv.temps); if (!r.fini || r.chutes || r.secondes > nv.cible || r.secondes > nv.temps * .45) lents.push([nv.id, r]); }
ok(!lents.length, "les 12 niveaux : arrivée sans choc, sous le temps cible, en moins de la moitié du temps accordé", lents);
const rates = []; let pire = 0;
for (const id of ["facile", "moyen", "difficile"]) for (let g = 1; g <= 12; g++) { const r = jouer(PC, PC.parcours(g * 104729 + 17, F[id]), F[id].temps); pire = Math.max(pire, r.secondes / F[id].temps); if (!r.fini || r.chutes) rates.push([id, g, r]); }
ok(!rates.length && pire < .4, `36 courses tirées au hasard (facile, moyenne, difficile) : toutes terminées sans choc, au pire en ${Math.round(pire * 100)} % du temps`, rates.slice(0, 2));
const hauts = ["express30", "express60"].map(id => [1, 2, 3, 4].map(g => jouer(PC, PC.parcours(PC.graineDuJour("2026-12-2" + g, id), F[id]), F[id].temps)));
ok(hauts.every((l, i) => l.every(r => !r.fini && !r.chutes && r.haut > 1500 && r.haut < 40 + PC.ELAN * (i ? 60 : 30))), "défis express : il monte sans choc pendant tout le temps, sans jamais atteindre le bout du parcours ni dépasser la vitesse que le serveur admet", hauts.map(l => l.map(r => PC.metres(r.haut))));
const s = jouer(PC, PC.parcours(99, F.survie), 120); ok(!s.fini && !s.chutes && s.haut > 8000, "« sans filet » : deux minutes sans choc, le parcours continue", PC.metres(s.haut));
console.log(`  (joueur automatique : ${((Date.now() - t0) / 1000).toFixed(1)} s)`);

console.log("Étoiles et mémoire");
const N1 = PC.NIVEAUX[0];
ok(PC.etoiles(N1, N1.cible + 1, 0) === 1 && PC.etoiles(N1, N1.cible, 2) === 2 && PC.etoiles(N1, N1.cible - 3, 0) === 3, "une étoile à l'arrivée, deux sous le temps cible, trois sans aucun choc");
let m = PC.memoire("p1"); ok(PC.niveauOuvert(m) === 1 && !Object.keys(m.niveaux).length && m.defis.express30.record === 0 && !m.salons.length, "au début : seul le niveau 1 est ouvert");
ok(PC.noterNiveau("p1", 1, 2, 24.26).record && !PC.noterNiveau("p1", 1, 1, 30).record && PC.noterNiveau("p1", 1, 3, 20).record, "un niveau terminé : le meilleur temps fait le record");
m = PC.memoire("p1"); ok(m.niveaux[1].etoiles === 3 && m.niveaux[1].temps === 20 && PC.niveauOuvert(m) === 2 && PC.niveauOuvert(PC.memoire("p2")) === 1, "meilleures étoiles et meilleur temps gardés ; le niveau 2 s'ouvre ; un autre profil n'a rien");
PC.noterNiveau("p1", 1, 1, 50); ok(PC.memoire("p1").niveaux[1].etoiles === 3, "refaire moins bien n'enlève pas d'étoile");
const d1 = PC.noterDefi("p1", "express30", 120, "2026-12-24"), d2 = PC.noterDefi("p1", "express30", 90, "2026-12-24"), d3 = PC.noterDefi("p1", "express30", 100, "2026-12-25"); m = PC.memoire("p1").defis.express30;
ok(d1.record && d1.recordDuJour && !d2.record && !d2.recordDuJour && !d3.record && d3.recordDuJour && m.record === 120 && m.duJour === 100 && m.jour === "2026-12-25" && m.essais === 1, "défi express : record de toujours et meilleur score du jour, remis à zéro chaque jour", m);
PC.memoriserSalon("p1", { code: "ABC123", titre: "Contre Bob" }); PC.memoriserSalon("p1", { code: "DEF456" }); PC.memoriserSalon("p1", { code: "ABC123", titre: "Contre Bob" });
ok(PC.memoire("p1").salons.map(x => x.code).join() === "ABC123,DEF456" && PC.oublierSalon("p1", "ABC123").salons.length === 1, "les courses entre amis sont retenues, la plus récente d'abord");
boite.quotidien_couleur_p3 = "{pas du json"; ok(PC.niveauOuvert(PC.memoire("p3")) === 1, "une mémoire abîmée ne casse rien");

console.log(`\n${total - echecs}/${total} vérifications réussies`); process.exit(echecs ? 1 : 0);
