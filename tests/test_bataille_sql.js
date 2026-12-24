// BATAILLE entre amis : les vraies fonctions SQL (sql/2026-12-23_bataille.sql) sur un Postgres en mémoire.
// Cartes (comparées au moteur du navigateur), table de 2 à 4, distribution, retournement quand tous ont touché
// « Retourner », bataille simple, double et à trois, joueurs à court de cartes, délai passé (pilote automatique),
// abandon, fin de partie, revanche, plusieurs tables à la fois, conversation, blocage, droits, garde-fou des fonctions
// partagées. Chaque retournement du serveur est comparé à celui de bataille.js, sur des parties entières.
// Prérequis : npm install --no-save @electric-sql/pglite (dans tests/ ou via NODE_PATH), puis node tests/test_bataille_sql.js
const fs = require("fs"), path = require("path");
let echecs = 0, total = 0;
const ok = (c, m, d) => { total++; console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
global.window = {}; global.localStorage = { getItem: () => null, setItem() {} }; require("../bataille.js"); const B = window.QuotidienBataille; delete global.window;   // sinon Postgres se croit dans une page
// Hasard reproductible (mulberry32).
let g = 20261223; const rnd = () => { g = (g + 0x6D2B79F5) | 0; let x = Math.imul(g ^ (g >>> 15), 1 | g); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
const tri = (l) => l.slice().sort((a, b) => a - b).join();
(async () => {
  let PGlite;
  try { ({ PGlite } = require("@electric-sql/pglite")); }
  catch (e) { console.log("Postgres en mémoire absent : npm install --no-save @electric-sql/pglite (dans tests/), puis relancer."); process.exit(2); }
  const db = new PGlite(), lire = (f) => fs.readFileSync(path.join(__dirname, "..", "sql", f), "utf8");
  await db.exec("create role anon; create role authenticated;");
  for (const f of ["2026-12-21_amis_petits_chevaux.sql", "2026-12-22_conversations.sql", "2026-12-22_parties_abandonnees.sql", "2026-12-22_puissance4.sql", "2026-12-22_derniere_carte.sql",
    "2026-12-22_echecs.sql", "2026-12-22_bataille_navale.sql", "2026-12-23_dames.sql", "2026-12-23_passe_couleur.sql", "2026-12-23_yams.sql", "2026-12-23_szpaki.sql", "2026-12-23_bataille.sql", "2026-12-23_bataille.sql"]) await db.exec(lire(f));
  ok(true, "le fichier SQL s'installe après ceux des amis, des conversations et des neuf autres jeux, et se rejoue tel quel");
  await db.exec("create table if not exists public.bac_salons (code text, expire_le timestamptz, max_membres int); create table if not exists public.bac_membres (salon text, joueur text); create table if not exists public.defi_groupes (code text, expire_le timestamptz, max_membres int); create table if not exists public.defi_membres (groupe text, joueur text);");
  const un = async (q, p) => (await db.query(q, p)).rows[0].r, admin = async (q) => { await db.exec("reset role"); const r = await db.query(q); await db.exec("set role anon"); return r.rows; };
  const f = (nom, ...a) => un(`select public.${nom}(${a.map((_, i) => "$" + (i + 1)).join(",")}) as r`, a);

  console.log("Cartes : le serveur et le navigateur sont d'accord");
  const forces = (await db.query("select c, public._bt_force(c) as f from generate_series(0, 51) c")).rows;
  ok(forces.length === 52 && forces.every(r => r.f === B.force(r.c)) && forces.find(r => r.c === 0).f === 14 && forces.find(r => r.c === 12).f === 13 && forces.find(r => r.c === 1).f === 2, "la force des 52 cartes : la même des deux côtés (l'As au-dessus du Roi, le 2 tout en bas)");
  const p32 = await un("select public._bt_paquet(32) as r"), p52 = await un("select public._bt_paquet(52) as r"), autre = await un("select public._bt_paquet(32) as r");
  ok(B.paquetOk(p32, 32) && B.paquetOk(p52, 52) && p32.join() !== autre.join() && p32.join() !== B.paquet(32).join(), "un paquet de 32 (du 7 à l'As) ou de 52 cartes, chaque carte une fois, mélangé");
  const mel = await un("select public._bt_melanger('{3,9,14,27,40,51,8}') as r");
  ok(tri(mel) === tri([3, 9, 14, 27, 40, 51, 8]) && (await un("select public._bt_melanger('{}') as r")).length === 0, "des cartes mélangées : les mêmes, aucune perdue (et rien pour une liste vide)");

  await db.exec("set role anon");
  const J = { A: "appareil-alice", B: "appareil-bob-1", C: "appareil-chloe", D: "appareil-david" }, code = {};
  for (const [k, n] of [["A", "Alice"], ["B", "Bob"], ["C", "Chloé"], ["D", "David"]]) code[k] = (await f("am_profil", J[k], n)).code;
  for (const [x, y] of [["A", "B"], ["A", "C"], ["B", "C"]]) { await f("am_ajouter", J[x], code[y]); await f("am_ajouter", J[y], code[x]); }
  const pouls = (k) => f("am_pouls", J[k], "amis", true), lien = async (k, n) => (await pouls(k)).amis.find(x => x.pseudo === n).lien, etat = (k, c) => f("bt_etat", c, J[k]);
  const moi = (e) => e.membres.find(m => m.moi), proche = (a, b, tol) => Math.abs(a - b) < (tol || 1500);
  const retourner = async (k, c) => { const e = await etat(k, c); return f("bt_retourner", c, J[k], e.partie.numero, e.partie.coup); };
  // Ce que la base garde (lu en administrateur) ; poser les tas d'une table ; faire passer le temps.
  const base = async (c) => { const s = (await admin(`select * from public.bt_salons where code = '${c}'`))[0]; s.membres = await admin(`select * from public.bt_membres where salon = '${c}' order by siege`); return s; };
  const poser = async (c, tas, plus) => { for (let j = 0; j < tas.length; j++) await admin(`update public.bt_membres set tas = '{${tas[j].join(",")}}' where salon = '${c}' and siege = ${j}`);
    await admin(`update public.bt_salons set pot = '{${((plus && plus.pot) || []).join(",")}}', lice = '{${((plus && plus.lice) || []).join(",")}}' where code = '${c}'`); };
  const passe = (c, s) => admin(`update public.bt_salons set tour_fin = tour_fin - interval '${s} seconds' where code = '${c}'`);
  const V = (v, coul) => B.carte(v, coul || 0);   // une carte par sa valeur (1 : As … 13 : Roi)

  console.log("Une table à deux");
  ok((await f("bt_creer", J.A, "Alice", 40, 2)).raison === "jeu" && (await f("bt_creer", J.A, "Alice", null, 2)).raison === "jeu" && (await f("bt_creer", J.A, "Alice", 32, 5)).raison === "places" && (await f("bt_creer", J.A, "Alice", 32, 1)).raison === "places"
    && (await f("bt_creer", J.A, "", 32, 2)).raison === "pseudo", "jeu de cartes inconnu, 1 ou 5 places, pseudo vide : refusé");
  const T = (await f("bt_creer", J.A, "Alice", 32, 2)).code;
  let r = await etat("A", T);
  ok(/^[A-Z0-9]{6}$/.test(T) && r.existe && r.membre && r.hote && r.jeu === 32 && r.max_membres === 2 && r.partie === null && !r.en_cours && r.membres.length === 1, "table créée : un code de 6 caractères, l'hôte assis, pas encore de partie", r);
  ok((await f("bt_demarrer", T, J.A, 0)).raison === "seul" && (await f("bt_rejoindre", "ZZZZZZ", J.B, "Bob")).raison === "inconnu" && (await f("bt_rejoindre", T, J.B, "alice")).raison === "pseudo_pris" && (await etat("B", T)).partie === null && !(await etat("B", T)).membre,
    "seul, on ne commence pas ; code inconnu et pseudo déjà pris refusés ; un visiteur voit la table, pas de partie");
  ok((await f("bt_rejoindre", T, J.B, "Bob")).ok && (await f("bt_rejoindre", T, J.B, "Bob")).deja && (await f("bt_rejoindre", T, J.C, "Chloé")).raison === "complet", "Bob s'assoit ; une deuxième fois ne change rien ; la table de deux est complète");
  r = await etat("A", T); let s = await base(T);
  ok(r.en_cours && r.partie.numero === 1 && r.partie.coup === 0 && r.partie.pot === 0 && r.partie.lice.length === 0 && r.partie.ecart === 0 && r.membres.every(m => m.cartes === 16 && m.joue && !m.pret && !m.auto) && proche(r.partie.reste_ms, 10000),
    "la table pleine, la partie commence : 16 cartes chacun, 10 secondes pour retourner", r.partie);
  ok(B.paquetOk(s.membres[0].tas.concat(s.membres[1].tas), 32), "les deux tas forment le jeu de 32 cartes, chaque carte une fois");
  const vues = JSON.stringify([await etat("A", T), await etat("B", T), await etat("C", T)]);
  ok(!/"tas"/.test(vues) && !/appareil-/.test(vues) && (await etat("C", T)).membres.every(m => m.cartes === null), "ce que reçoit un téléphone : ni les tas, ni l'identifiant d'un joueur ; un visiteur ne voit pas le nombre de cartes");

  console.log("Retourner : le serveur attend tout le monde");
  await poser(T, [[V(13), V(7), V(9), V(8, 1), V(10)], [V(12), V(7, 1), V(11), V(1), V(8)]]);   // Roi contre Dame ; 7 contre 7 (bataille : 9 et Valet cachés, 8 contre As) ; puis 10 contre 8
  r = await retourner("A", T);
  ok(r.ok && r.salon.partie.coup === 0 && moi(r.salon).pret && !r.salon.membres[1].pret && r.salon.partie.dernier === null, "Alice touche « Retourner » : rien ne se retourne tant que Bob ne l'a pas fait", r.salon.partie);
  ok((await f("bt_retourner", T, J.B, 1, 5)).raison === "retard" && (await f("bt_retourner", T, J.B, 2, 0)).raison === "retard" && (await f("bt_retourner", T, J.C, 1, 0)).raison === "pas_membre" && (await etat("B", T)).partie.coup === 0, "une demande en retard (autre coup, autre partie) ou d'un inconnu ne retourne rien");
  r = await retourner("B", T); let d = r.salon.partie.dernier;
  ok(r.ok && r.salon.partie.coup === 1 && r.salon.partie.tours === 1 && d.coup === 1 && !d.bataille && d.joue.length === 2 && d.joue[0].carte === V(13) && d.joue[1].carte === V(12) && d.joue.every(x => x.cachee === false) && d.fortes.join() === "0" && d.gagnant === 0 && d.butin === 2
    && r.salon.membres[0].cartes === 6 && r.salon.membres[1].cartes === 4 && r.salon.partie.pot === 0 && r.salon.membres.every(m => !m.pret), "Bob aussi : les deux cartes se retournent, le Roi d'Alice ramasse les 2 cartes, tout le monde est de nouveau attendu", d);
  s = await base(T);
  ok(s.membres[0].tas.slice(0, 4).join() === [V(7), V(9), V(8, 1), V(10)].join() && tri(s.membres[0].tas.slice(4)) === tri([V(13), V(12)]), "les cartes gagnées passent sous le tas du gagnant");
  await retourner("B", T); r = await retourner("A", T); d = r.salon.partie.dernier;
  ok(d.egalite && d.gagnant === null && d.fortes.join() === "0,1" && r.salon.partie.lice.join() === "0,1" && r.salon.partie.pot === 2 && r.salon.partie.batailles === 1 && r.salon.membres[0].cartes === 5, "7 contre 7 : bataille, les deux cartes restent en jeu", d);
  await retourner("A", T); r = await retourner("B", T); d = r.salon.partie.dernier;
  ok(d.bataille && d.joue.every(x => x.cachee === true) && d.joue[0].carte === V(8, 1) && d.joue[1].carte === V(1) && d.gagnant === 1 && d.butin === 6 && r.salon.partie.lice.length === 0 && r.salon.membres[1].cartes === 7 && r.salon.membres[0].cartes === 3
    && !JSON.stringify(r.salon).includes(`"carte": ${V(9)}`) && !new RegExp(`\\b(${V(9)}|${V(11)})\\b`).test(JSON.stringify(d.joue.map(x => x.cachee))), "une carte cachée puis une carte retournée : l'As de Bob ramasse les 6 cartes ; la valeur des cartes cachées ne sort pas", d);
  ok(JSON.stringify(Object.keys(d).sort()) === JSON.stringify(["bataille", "butin", "coup", "egalite", "elimines", "fin", "forfaits", "fortes", "gagnant", "joue", "reste"]) && d.joue.every(x => Object.keys(x).sort().join() === "cachee,carte,j"), "le dernier retournement ne porte que ce qui est visible sur la table");

  console.log("Délai passé : pilote automatique");
  await retourner("A", T); await passe(T, 11); r = await etat("A", T);
  ok(r.partie.coup === 4 && r.membres[1].auto && !r.membres[0].auto && r.partie.dernier.gagnant === 0, "Bob ne retourne pas dans les 10 secondes : le serveur retourne pour lui, il passe en pilote automatique", r.partie);
  await poser(T, [[V(13), V(12), V(11), V(10)], [V(2), V(3), V(4), V(5), V(6)]]);
  r = await retourner("A", T);
  ok(r.salon.partie.coup === 5 && r.salon.membres[1].auto, "ensuite, Alice n'attend plus Bob : sa carte se retourne dès qu'elle touche « Retourner »");
  await admin(`update public.bt_membres set auto = true where salon = '${T}'`); await admin(`update public.bt_salons set tour_fin = now() + interval '1500 milliseconds' where code = '${T}'`);
  r = await etat("A", T); const c5 = r.partie.coup; await passe(T, 2); r = await etat("A", T);
  ok(c5 === 5 && r.partie.coup === 6 && proche(r.partie.reste_ms, 1500, 400) && (await etat("A", T)).partie.coup === 6, "tous en pilote automatique : un pli toutes les 1,5 seconde, pas plus vite, un seul par appel", r.partie);
  r = await f("bt_retourner", T, J.B, 1, 2);   // Bob revient, avec un coup de retard
  ok(r.raison === "retard" && !moi(r.salon).auto && r.salon.partie.coup === 6 && proche(r.salon.partie.reste_ms, 10000), "Bob touche « Retourner » avec un coup de retard : il reprend la main et retrouve ses 10 secondes", r.salon.partie);
  r = await retourner("B", T);
  ok(r.ok && r.salon.partie.coup === 7 && r.salon.membres[0].auto && !r.salon.membres[1].auto, "il retourne : Alice, toujours en pilote automatique, ne le fait pas attendre");

  console.log("Fin de partie, revanche");
  await poser(T, [[V(1), V(1, 1)], [V(2)]]); await admin(`update public.bt_membres set auto = false where salon = '${T}'`);
  await retourner("A", T); r = await retourner("B", T); d = r.salon.partie.dernier;
  ok(d.gagnant === 0 && d.elimines.join() === "1" && d.fin === true && r.salon.partie.gagnant === 0 && r.salon.partie.fin === "cartes" && r.salon.partie.sortis.join() === "1" && !r.salon.en_cours && r.salon.partie.reste_ms === null
    && r.salon.membres[0].victoires === 1 && r.salon.membres[1].victoires === 0 && r.salon.membres.every(m => m.parties === 1), "Bob n'a plus de cartes : Alice gagne la partie, une victoire au compteur de la table", r.salon.partie);
  ok((await f("bt_retourner", T, J.A, 1, r.salon.partie.coup)).raison === "pas_de_partie" && (await f("bt_abandonner", T, J.A, 1)).salon.partie.gagnant === 0, "partie finie : plus rien ne se retourne, on n'abandonne plus");
  r = await f("bt_demarrer", T, J.B, 1); const r2 = await f("bt_demarrer", T, J.A, 1);
  ok(r.ok && r.salon.partie.numero === 2 && r2.salon.partie.numero === 2 && r.salon.partie.coup === 0 && r.salon.partie.dernier === null && r.salon.membres.every(m => m.cartes === 16 && !m.abandon) && r.salon.membres[0].victoires === 1, "revanche : n'importe quel joueur la lance, deux touches en même temps ne lancent qu'une partie, les victoires restent", r.salon.partie);

  console.log("Chaque retournement comparé au moteur du navigateur");
  // Une table d'essai par nombre de joueurs ; on y pose un état, on retourne côté serveur (_bt_pli) et côté navigateur
  // (retourner), et on compare ce qui en sort. Les cartes gagnées sont mélangées des deux côtés : on compare leur ensemble.
  const tables = {};
  for (const n of [2, 3, 4]) { const c = (await f("bt_creer", J.A, "Alice", 52, n)).code; await f("bt_rejoindre", c, J.B, "Bob"); if (n > 2) await f("bt_rejoindre", c, J.C, "Chloé"); if (n > 3) await f("bt_rejoindre", c, J.D, "David"); tables[n] = c; }
  ok((await etat("A", tables[3])).partie.ecart === 1 && (await etat("A", tables[3])).membres.every(m => m.cartes === 17) && (await etat("D", tables[4])).membres.every(m => m.cartes === 13), "à trois avec 52 cartes : 17 chacun, une carte écartée ; à quatre : 13 chacun");
  const mettre = async (c, E) => { await admin(`update public.bt_salons set pot = '{${E.pot.join(",")}}', lice = '{${(E.lice || []).join(",")}}', sortis = '{${E.elimines.join(",")}}', tours = ${E.tours}, gagnant = null, fin = null, tour_fin = now() + interval '10 seconds' where code = '${c}'`);
    for (let j = 0; j < E.nb; j++) await admin(`update public.bt_membres set tas = '{${E.tas[j].join(",")}}', joue = true, abandon = false where salon = '${c}' and siege = ${j}`); };
  const ecarts = [];
  const comparer = async (c, E, quoi) => {
    const avant = E.tas.map(t => t.length), evt = B.retourner(E, rnd); await admin(`select public._bt_pli('${c}')`); const b = await base(c), dd = b.dernier, pb = [];
    if (dd.bataille !== evt.bataille || dd.egalite !== evt.egalite || dd.gagnant !== evt.gagnant || dd.butin !== evt.butin.length || dd.reste !== evt.reste || dd.fin !== evt.fin) pb.push("issue");
    if (JSON.stringify(dd.joue) !== JSON.stringify(evt.joue.map(x => ({ j: x.j, carte: x.carte, cachee: x.cachee != null })))) pb.push("cartes retournées");
    if (dd.fortes.join() !== evt.fortes.join() || dd.forfaits.join() !== evt.forfaits.join() || dd.elimines.join() !== evt.elimines.join()) pb.push("joueurs");
    if (tri(b.pot) !== tri(E.pot) || b.lice.join() !== (E.lice || []).join() || b.sortis.join() !== E.elimines.join() || b.tours !== E.tours) pb.push("état");
    for (let j = 0; j < E.nb; j++) { const t = b.membres[j].tas, u = E.tas[j], garde = Math.max(0, avant[j] - (avant[j] - Math.min(avant[j], u.length)));
      if (t.length !== u.length || tri(t) !== tri(u)) pb.push("tas " + j);
      else { const n = evt.joue.filter(x => x.j === j).reduce((k, x) => k + (x.cachee != null ? 2 : 1), 0), reste = avant[j] - n; if (t.slice(0, reste).join() !== u.slice(0, reste).join()) pb.push("ordre du tas " + j); } }
    const fini = E.phase === "fin";
    if (fini !== (b.gagnant !== null) || (fini && (b.gagnant !== (E.nul ? -1 : E.gagnant) || b.fin !== (E.limite ? "limite" : E.nul ? "nul" : "cartes")))) pb.push("fin de partie");
    if (pb.length) ecarts.push([quoi, pb, dd, evt]);
    return evt;
  };
  // Les cartes gagnées ne sont pas mélangées pareil des deux côtés : on repart du même état pour le retournement suivant.
  const caler = async (c, E) => { if (E.phase !== "jeu") return; const b = await base(c); for (let j = 0; j < E.nb; j++) E.tas[j] = b.membres[j].tas.slice(); E.pot = b.pot.slice(); };
  // Des situations construites, une par règle.
  const cas = [
    ["pli simple à 2", 2, [[V(9), V(2)], [V(5), V(3)]]],
    ["bataille à 2", 2, [[V(9), V(2), V(4), V(6)], [V(9, 1), V(3), V(12), V(7)]], 2],
    ["double bataille", 2, [[V(9), V(2), V(4), V(6), V(1), V(3)], [V(9, 1), V(3, 1), V(4, 1), V(7), V(13), V(8)]], 3],
    ["bataille à trois, puis entre deux", 3, [[V(10), V(2), V(8), V(3), V(1)], [V(10, 1), V(3, 1), V(8, 1), V(4), V(5)], [V(10, 2), V(5, 1), V(6), V(7)]], 3],
    ["la carte d'un joueur hors bataille va au gagnant", 3, [[V(10), V(2), V(8), V(11)], [V(10, 1), V(3), V(9), V(12)], [V(4), V(5), V(6)]], 2],
    ["en bataille avec une seule carte : retournée sans carte cachée", 2, [[V(9), V(13)], [V(9, 1), V(3), V(4), V(5)]], 2],
    ["en bataille sans carte : il la perd", 2, [[V(9)], [V(9, 1), V(3), V(4)]], 2],
    ["tous à court de cartes à 2 : partie nulle", 2, [[V(9)], [V(9, 1)]], 2],
    ["à trois, les deux en bataille sont à court de cartes : le troisième gagne", 3, [[V(9)], [V(9, 1)], [V(4), V(5)]], 2],
    ["à quatre, les deux en bataille sont à court : le pot va au pli suivant", 4, [[V(9)], [V(9, 1)], [V(4), V(5), V(13)], [V(2), V(6), V(3)]], 3],
    ["dernière carte perdue : hors jeu, la partie continue à trois", 4, [[V(2)], [V(9), V(4)], [V(10), V(5)], [V(11), V(6)]], 2],
  ];
  let faits = 0;
  for (const [nom, n, tas, plis] of cas) { const E = B.nouvelle({ nb: n, jeu: 52 }); E.tas = tas.map(t => t.slice()); E.ecart = []; await mettre(tables[n], E);
    for (let i = 0; i < (plis || 1) && E.phase === "jeu"; i++) { await comparer(tables[n], E, nom + ", retournement " + (i + 1)); faits++; await caler(tables[n], E); } }
  ok(!ecarts.length && faits >= 20, `${cas.length} situations construites (bataille double, à trois, joueur à court de cartes, partie nulle, élimination) : ${faits} retournements identiques des deux côtés`, ecarts.slice(0, 2));
  // La limite de retournements.
  { const E = B.nouvelle({ nb: 3, jeu: 52 }); E.tas = [[V(9), V(2), V(3)], [V(5), V(4)], [V(6), V(7)]]; E.ecart = []; E.tours = B.LIMITE - 1; await mettre(tables[3], E); const avant = ecarts.length; await comparer(tables[3], E, "limite");
    const b = await base(tables[3]); ok(ecarts.length === avant && b.fin === "limite" && b.gagnant === 0 && E.limite, `au ${B.LIMITE}e retournement la partie s'arrête : le plus gros tas gagne, des deux côtés`, [b.fin, b.gagnant]); }
  // Des parties entières, tirées au sort.
  let parties = 0, plis = 0, finies = 0; const avantParties = ecarts.length;
  for (const [n, jeu, nbp] of [[2, 32, 5], [3, 32, 4], [4, 32, 4], [2, 52, 2], [4, 52, 2]]) for (let k = 0; k < nbp; k++) {
    const E = B.nouvelle({ nb: n, jeu, alea: rnd }); await mettre(tables[n], E); parties++;
    for (let i = 0; i < 400 && E.phase === "jeu"; i++) {
      await comparer(tables[n], E, `partie ${parties} (${n} joueurs, ${jeu} cartes), retournement ${i + 1}`); plis++;
      await caler(tables[n], E);
    }
    if (E.phase === "fin") finies++;
  }
  ok(ecarts.length === avantParties && plis > 1500 && finies >= 8, `${parties} parties tirées au sort à 2, 3 et 4 joueurs, 32 et 52 cartes : ${plis} retournements identiques des deux côtés (${finies} parties finies)`, ecarts.slice(0, 2));
  s = await base(tables[4]);
  ok(B.paquetOk([].concat(...s.membres.map(m => m.tas), s.pot), 52), "après ces parties, la table de quatre a toujours ses 52 cartes, chacune une fois");

  console.log("À trois : bataille entre deux, abandon");
  const U = (await f("bt_creer", J.A, "Alice", 32, 3)).code; await f("bt_rejoindre", U, J.B, "Bob");
  ok((await f("bt_demarrer", U, J.B, 0)).raison === "hote" && (await etat("B", U)).partie === null, "avant la première partie, seul l'hôte peut commencer sans attendre");
  r = await f("bt_demarrer", U, J.A, 0); ok(r.ok && r.salon.partie.numero === 1 && r.salon.membres.every(m => m.cartes === 16), "l'hôte commence à deux une table de trois");
  ok((await f("bt_rejoindre", U, J.C, "Chloé")).raison === "en_cours", "on ne s'assoit pas pendant une partie");
  await f("bt_abandonner", U, J.B, 1); r = await etat("A", U);
  ok(r.partie.gagnant === 0 && r.partie.fin === "abandon" && r.membres[1].abandon && r.membres[0].cartes === 32 && r.partie.dernier.abandon === 1 && r.partie.dernier.cartes === 16 && r.partie.dernier.fin === true, "à deux, celui qui abandonne laisse la partie et toutes les cartes à l'autre", r.partie);
  ok((await f("bt_rejoindre", U, J.C, "Chloé")).ok && (await etat("C", U)).membres.find(m => m.moi).joue === false, "entre deux parties, la troisième place se prend");
  r = await f("bt_demarrer", U, J.C, 1); s = await base(U);
  ok(r.salon.partie.numero === 2 && r.salon.partie.ecart === 2 && r.salon.membres.every(m => m.cartes === 10 && m.joue && !m.abandon) && new Set([].concat(...s.membres.map(m => m.tas))).size === 30, "la nouvelle venue lance la suivante : à trois avec 32 cartes, 10 chacun, 2 écartées");
  await poser(U, [[V(10), V(2), V(8), V(9)], [V(10, 1), V(3), V(9, 1), V(11)], [V(4), V(5), V(6)]]);
  await retourner("A", U); await retourner("B", U); r = await retourner("C", U);
  ok(r.salon.partie.coup === 1 && r.salon.partie.lice.join() === "0,1" && r.salon.partie.pot === 3, "10 contre 10 contre 4 : bataille entre Alice et Bob seulement");
  ok((await f("bt_retourner", U, J.C, 2, 1)).raison === "pas_toi" && (await etat("C", U)).partie.coup === 1 && !(await etat("C", U)).membres[2].pret, "Chloé, hors de la bataille, n'a rien à retourner");
  await retourner("A", U); r = await retourner("B", U);
  ok(r.salon.partie.coup === 2 && r.salon.partie.dernier.gagnant === 1 && r.salon.partie.dernier.butin === 7 && r.salon.membres[1].cartes === 8 && r.salon.membres[2].cartes === 2, "la bataille se joue sans attendre Chloé : Bob ramasse les 7 cartes, dont le 4 de Chloé", r.salon.partie.dernier);
  await poser(U, [[V(10), V(2), V(8)], [V(10, 1), V(3), V(9, 1)], [V(4), V(5)]]); await retourner("A", U); await retourner("B", U); await retourner("C", U);
  r = await f("bt_abandonner", U, J.A, 2); d = r.salon.partie.dernier;
  ok(r.salon.partie.coup === 4 && d.abandon === 0 && d.cartes === 2 && d.fin === false && r.salon.partie.lice.join() === "1" && r.salon.partie.sortis.join() === "0" && r.salon.partie.pot === 5 && moi(r.salon).abandon && moi(r.salon).cartes === 0 && r.salon.partie.gagnant === null,
    "Alice abandonne en pleine bataille : hors jeu, ses 2 cartes sont remises en jeu, la partie continue", r.salon.partie);
  ok((await f("bt_retourner", U, J.A, 2, 4)).raison === "pas_toi" && (await f("bt_abandonner", U, J.A, 2)).salon.partie.coup === 4, "elle ne retourne plus rien, et un second abandon ne change rien");
  r = await retourner("B", U); d = r.salon.partie.dernier;
  ok(d.bataille && d.joue.length === 0 && d.gagnant === 1 && d.butin === 5 && r.salon.partie.lice.length === 0, "Bob, seul dans la bataille, ramasse les 5 cartes", d);
  r = await f("bt_abandonner", U, J.C, 2);
  ok(r.salon.partie.gagnant === 1 && r.salon.partie.fin === "abandon" && r.salon.membres[1].cartes === 8 && r.salon.membres[0].cartes === 0 && r.salon.membres[2].cartes === 0 && r.salon.membres[1].victoires === 1 && r.salon.membres.every(m => m.parties === (m.siege === 2 ? 1 : 2)), "Chloé abandonne à son tour : Bob, dernier en jeu, gagne avec toutes les cartes de la table", r.salon.membres);

  console.log("Plusieurs tables à la fois, conversation");
  const duo = (await f("m_ouvrir", J.A, [await lien("A", "Bob")], "")).id;
  const T2 = (await f("bt_creer", J.A, "Alice", 32, 2)).code; await f("bt_rejoindre", T2, J.B, "Bob");
  ok((await etat("A", T)).en_cours && (await etat("A", T2)).en_cours && (await etat("A", T)).partie.numero === 2 && (await etat("A", T2)).partie.numero === 1, "Alice et Bob jouent deux batailles en même temps, à deux tables");
  await f("m_partie", J.A, duo, "bataille", T2);
  let carte = (await f("m_messages", J.B, duo, null, null)).messages.filter(m => m.genre === "partie").pop();
  ok(carte.jeu === "bataille" && carte.code === T2 && carte.salon.ouvert && carte.salon.membre && carte.salon.nb === 2 && carte.salon.max === 2 && carte.salon.a_moi === true && carte.salon.duree === 10 && carte.bilan.n === 0, "la table posée dans la conversation : ouverte, 2 sur 2, à Bob de retourner", carte);
  await retourner("B", T2); carte = (await f("m_messages", J.B, duo, null, null)).messages.filter(m => m.genre === "partie").pop();
  ok(carte.salon.a_moi === false && (await f("m_messages", J.A, duo, null, null)).messages.filter(m => m.genre === "partie").pop().salon.a_moi === true, "Bob a retourné : la carte de la conversation attend Alice");
  await f("bt_abandonner", T2, J.A, 1); carte = (await f("m_messages", J.B, duo, null, null)).messages.filter(m => m.genre === "partie").pop();
  ok(carte.bilan.n === 1 && carte.bilan.scores[0].pseudo === "Bob" && carte.bilan.scores[0].v === 1 && carte.salon.a_moi === false, "partie finie : le bilan de la conversation compte la victoire de Bob", carte.bilan);

  console.log("Invitation, blocage et droits");
  const I = (await f("bt_creer", J.A, "Alice", 52, 3)).code;
  ok((await f("am_inviter", J.A, [await lien("A", "Chloé")], "bataille", I)).envoyees === 1 && (await pouls("C")).invitations.some(i => i.jeu === "bataille" && i.code === I) && (await f("am_inviter", J.C, [await lien("C", "Alice")], "bataille", I)).raison === "salon", "inviter un ami depuis la table ; pas depuis une table où l'on n'est pas assis");
  await f("bt_etat", I, J.C); const encore = (await pouls("C")).invitations.some(i => i.jeu === "bataille" && i.code === I); await f("bt_rejoindre", I, J.C, "Chloé"); await f("bt_etat", I, J.C);
  ok(encore && !(await pouls("C")).invitations.some(i => i.jeu === "bataille" && i.code === I), "regarder la table sans s'asseoir laisse l'invitation ; assise devant la table, Chloé y a répondu");
  await f("bt_abandonner", T, J.B, 2); await admin(`update public.bt_membres set vu_le = now() - interval '1 minute' where salon = '${T}' and joueur = '${J.B}'`); await f("bt_demarrer", T, J.A, 2);
  ok((await pouls("B")).invitations.some(i => i.jeu === "bataille" && i.code === T), "Alice lance une revanche pendant que Bob est ailleurs : il reçoit le bandeau");
  const Q = (await f("p4_creer", J.A, "Alice", 0)).code, Ym = (await f("ym_creer", J.A, "Alice", 60, 2)).code, Dm = (await f("dm_creer", J.A, "Alice", 0)).code; await f("m_partie", J.A, duo, "yams", Ym);
  ok((await f("am_inviter", J.A, [await lien("A", "Chloé")], "puissance", Q)).envoyees === 1 && (await f("am_inviter", J.A, [await lien("A", "Chloé")], "cartes", (await f("dc_creer", J.A, "Alice", "")).code)).envoyees === 1
    && (await f("am_inviter", J.A, [await lien("A", "Chloé")], "echecs", (await f("ec_creer", J.A, "Alice", 0, "duel")).code)).envoyees === 1 && (await f("am_inviter", J.A, [await lien("A", "Chloé")], "navale", (await f("bn_creer", J.A, "Alice", 0)).code)).envoyees === 1
    && (await f("am_inviter", J.A, [await lien("A", "Chloé")], "dames", Dm)).envoyees === 1 && (await f("am_inviter", J.A, [await lien("A", "Chloé")], "yams", Ym)).envoyees === 1 && (await f("am_inviter", J.A, [await lien("A", "Chloé")], "szpaki", (await f("sz_creer", J.A, "Alice", 60, 2, 11)).code)).envoyees === 1
    && (await f("m_messages", J.B, duo, null, null)).messages.filter(m => m.genre === "partie").pop().salon.duree === 60, "les autres jeux gardent leurs invitations et leur carte");
  const W = (await f("bt_creer", J.C, "Chloé", 32, 3)).code; await f("bt_rejoindre", W, J.A, "Alice"); await f("bt_rejoindre", W, J.B, "Bob");   // table de Chloé où Alice et Bob sont assis
  await f("am_bloquer", J.B, { lien: await lien("B", "Alice") });
  ok((await etat("A", T)).ouvert === false && (await etat("A", U)).ouvert === false && (await f("bt_demarrer", T, J.A, 3)).raison === "ferme" && (await f("bt_retourner", T, J.A, 3, 0)).raison === "ferme"
    && (await etat("A", I)).ouvert === true && (await etat("A", W)).ouvert === true && (await f("dm_etat", Dm, J.A)).ouvert === true && (await f("ym_etat", Ym, J.A)).ouvert === true,
    "bloquer ferme les tables d'Alice où Bob est assis ; pas la table qu'elle a créée seule, ni celle d'une amie commune, ni ses autres jeux");
  ok((await f("bt_rejoindre", I, J.B, "Bob")).raison === "refuse", "et Bob ne peut plus s'asseoir à une table d'Alice");
  const interdit = async (q) => { try { await db.query(q); return false; } catch (e) { return /permission denied/.test(e.message); } };
  ok(await interdit("select * from public.bt_salons") && await interdit("select * from public.bt_membres") && await interdit("select public._bt_vue('A', 'B')") && await interdit("select public._bt_finir('A', 'cartes')")
    && await interdit("select public._bt_paquet(32)") && await interdit("select public._bt_melanger('{1}')") && await interdit("select public._bt_force(3)") && await interdit("select public._bt_debut('A')")
    && await interdit("select public._bt_pli('A')") && await interdit("select public._bt_avancer('A')") && await interdit("select public._bt_attendus('A')") && await interdit("select public._bt_attendre('A')") && await interdit("select public._bt_prevenir('A', 'B')"),
    "clé publique : ni les tables, ni les fonctions internes (on ne lit pas un tas, on ne retourne pas à la place des autres)");

  console.log("Fonctions partagées avec les autres jeux");
  const corps = (texte, nom) => (texte.match(new RegExp("create or replace function public\\." + nom + "\\([\\s\\S]*?\\nend \\$\\$;")) || [""])[0].split("\n");
  const avant = lire("2026-12-23_szpaki.sql"), apres = lire("2026-12-23_bataille.sql"); let intactes = true; const ajouts = [];
  for (const nom of ["_conv_salon", "_conv_bilan", "am_inviter", "_amis_bloquer"]) { const a = corps(avant, nom), b = corps(apres, nom); let i = 0; if (a.length < 5) intactes = false;
    for (const l of b) { if (i < a.length && l === a[i]) i++; else ajouts.push(l); } if (i !== a.length) intactes = false; }
  ok(intactes && ajouts.every(l => !/p4_|bn_|dm_|pc_|ym_|sz_|echecs_|cartes_|chevaux_|bac_|defi_/.test(l)) && ajouts.filter(l => /bt_salons/.test(l)).length === 4 && ajouts.length === 11, "les quatre fonctions gardent, ligne pour ligne, les branches des autres jeux ; seules des lignes sur la bataille s'ajoutent", ajouts.length);
  await db.exec("reset role");
  let refusSz = ""; try { await db.exec(lire("2026-12-23_szpaki.sql")); } catch (e) { refusSz = e.message; await db.exec("rollback").catch(() => {}); }
  ok(/bataille/.test(refusSz) && /ne connaît pas/.test(refusSz), "rejouer le fichier de Szpaki après celui-ci s'arrête : il effacerait la bataille", refusSz);
  let refusYm = ""; try { await db.exec(lire("2026-12-23_yams.sql")); } catch (e) { refusYm = e.message; await db.exec("rollback").catch(() => {}); }
  ok(/bataille/.test(refusYm) && /szpaki/.test(refusYm) && /ne connaît pas/.test(refusYm), "celui du yams aussi : il effacerait Szpaki et la bataille", refusYm);
  await db.exec("alter table public.amis_invitations drop constraint amis_invitations_jeu_check; alter table public.amis_invitations add constraint amis_invitations_jeu_check check (jeu in ('chevaux', 'bac', 'defi', 'puissance', 'cartes', 'echecs', 'navale', 'dames', 'couleur', 'yams', 'szpaki', 'bataille', 'tarot'))");
  let refus = ""; try { await db.exec(lire("2026-12-23_bataille.sql")); } catch (e) { refus = e.message; await db.exec("rollback").catch(() => {}); }
  ok(/tarot/.test(refus) && /ne connaît pas/.test(refus), "la base connaît un jeu de plus : ce fichier s'arrête au lieu de l'effacer", refus);
  const def = (await db.query("select pg_get_constraintdef(oid) as r from pg_constraint where conname = 'amis_invitations_jeu_check'")).rows[0].r;
  ok(/tarot/.test(def) && /bataille/.test(def) && /szpaki/.test(def) && /yams/.test(def), "et rien n'a changé dans la base", def);
  await db.close(); console.log(`\n${total - echecs}/${total} vérifications réussies`); process.exit(echecs ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
