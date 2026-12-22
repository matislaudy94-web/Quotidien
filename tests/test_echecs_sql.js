// ÉCHECS entre amis : les vraies fonctions SQL (sql/2026-12-22_echecs.sql) sur un Postgres en mémoire.
// Règles (comparées position par position au moteur du navigateur), duel, nulle, chrono, tournoi (rondes, forfait,
// classement), discussion, conversation, signalement, blocage, droits.
// Prérequis : npm install --no-save @electric-sql/pglite (dans tests/ ou via NODE_PATH), puis node tests/test_echecs_sql.js
const fs = require("fs"), path = require("path");
let echecs = 0, total = 0;
const ok = (c, m, d) => { total++; console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
global.window = {}; require("../echecs.js"); const E = window.QuotidienEchecs; delete global.window;   // sinon Postgres se croit dans une page
(async () => {
  let PGlite;
  try { ({ PGlite } = require("@electric-sql/pglite")); }
  catch (e) { console.log("Postgres en mémoire absent : npm install --no-save @electric-sql/pglite (dans tests/), puis relancer."); process.exit(2); }
  const db = new PGlite(), lire = (f) => fs.readFileSync(path.join(__dirname, "..", "sql", f), "utf8");
  await db.exec("create role anon; create role authenticated;");
  for (const f of ["2026-12-21_amis_petits_chevaux.sql", "2026-12-22_conversations.sql", "2026-12-22_puissance4.sql", "2026-12-22_derniere_carte.sql", "2026-12-22_echecs.sql", "2026-12-22_echecs.sql"]) await db.exec(lire(f));
  // Les tables du petit bac et du défi de groupe, que am_inviter consulte : leur fichier SQL n'est pas rejoué ici.
  await db.exec("create table if not exists public.bac_salons (code text, expire_le timestamptz); create table if not exists public.bac_membres (salon text, joueur text); create table if not exists public.defi_groupes (code text, expire_le timestamptz); create table if not exists public.defi_membres (groupe text, joueur text);");
  ok(true, "le fichier SQL s'installe après ceux des amis, des conversations, du puissance 4 et des cartes, et se rejoue tel quel");
  const un = async (q, p) => (await db.query(q, p)).rows[0].r, admin = async (q, p) => { await db.exec("reset role"); const r = await db.query(q, p); await db.exec("set role anon"); return r.rows; };
  const f = (nom, ...a) => un(`select public.${nom}(${a.map((_, i) => "$" + (i + 1)).join(",")}) as r`, a);
  let g = 11; const rnd = () => { g = (g * 1103515245 + 12345) % 2147483648; return g / 2147483648; };

  console.log("Règles : le serveur et le navigateur sont d'accord");
  const DEP = ["r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1", "8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1", "r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1",
    "rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8", "r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10", "8/P6k/8/8/8/8/6p1/K7 w - - 0 1", "4k3/8/8/2pP4/8/8/8/R3K2R w KQ c6 0 2"];
  const fens = new Set([E.DEPART]);
  // Des parties au hasard depuis le départ, et depuis des positions riches en roques, prises en passant, promotions et clouages.
  for (let k = 0; k < 16; k++) { let fen = k < 6 ? E.DEPART : DEP[k % DEP.length]; for (let i = 0; i < 400 && !E.issueFen(fen); i++) { fens.add(fen); const l = E.coupsFen(fen); fen = E.apresFen(fen, l[Math.floor(rnd() * l.length)]); } fens.add(fen); }
  ["7k/5Q2/6K1/8/8/8/8/8 b - - 0 1", "7k/6Q1/6K1/8/8/8/8/8 b - - 0 1", "8/8/4k3/8/8/3K4/8/8 w - - 0 1", "8/8/4k3/8/8/3KN3/8/8 w - - 0 1", "8/8/4kb2/8/8/3KB3/8/8 w - - 0 1", "8/8/4k1b1/8/8/3KB3/8/8 w - - 0 1",
    "8/8/4k3/8/8/3KNN2/8/8 w - - 0 1", "8/8/4k3/8/8/3KR3/8/8 w - - 100 80", "8/8/4k3/8/8/3KR3/8/8 w - - 99 80", "rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3"].forEach(x => fens.add(x));
  const L = [...fens], t0 = Date.now();
  const r = (await db.query("select array_agg(array_to_string(array(select unnest(public._ec_legaux(x.f)) order by 1), ' ') order by x.n) as l, array_agg(coalesce(public._ec_issue(x.f), '-') order by x.n) as i from unnest($1::text[]) with ordinality as x(f, n)", [L])).rows[0];
  const faux = L.filter((fen, i) => r.l[i] !== E.coupsFen(fen).sort().join(" ") || r.i[i] !== (E.issueFen(fen) || "-"));
  const fins = {}; L.forEach(x => { const i = E.issueFen(x); if (i) fins[i] = (fins[i] || 0) + 1; });
  ok(!faux.length && L.length > 1500 && ["mat", "pat", "materiel", "cinquante"].every(k => fins[k]), `${L.length} positions : mêmes coups permis et même issue des deux côtés (${Math.round((Date.now() - t0) / L.length * 10) / 10} ms par position)`, faux.slice(0, 2).concat([fins]));
  const paires = []; L.forEach(fen => { const l = E.coupsFen(fen); if (l.length) { paires.push([fen, l[Math.floor(rnd() * l.length)]]); const sp = l.find(u => u.length === 5 || /^e[18][cg][18]$/.test(u)); if (sp) paires.push([fen, sp]); } });
  DEP.forEach(fen => E.coupsFen(fen).forEach(u => paires.push([fen, u])));
  const r2 = (await db.query("select array_agg(public._ec_apres(x.f, x.m) order by x.n) as l from unnest($1::text[], $2::text[]) with ordinality as x(f, m, n)", [paires.map(p => p[0]), paires.map(p => p[1])])).rows[0];
  const faux2 = paires.filter((p, i) => E.apresFen(p[0], p[1]) !== r2.l[i]);
  ok(!faux2.length && paires.some(p => p[1].length === 5), `${paires.length} coups joués : même position après, des deux côtés (roques, prises en passant, promotions)`, faux2.slice(0, 2));
  ok((await db.query("select public._ec_legaux($1, public._ec_case('e2'), false) as r", [E.DEPART])).rows[0].r.sort().join() === "e2e3,e2e4" && (await db.query("select public._ec_legaux('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', null, true) as r")).rows[0].r.length === 0, "coups d'une seule case ; aucun coup quand il y a pat");
  ok(await un("select public._ec_roi_seul('8/8/4k3/8/8/3KR3/8/8 w - - 0 1', 1) as r") === true && await un("select public._ec_roi_seul('8/8/4k3/8/8/3KR3/8/8 w - - 0 1', 0) as r") === false, "roi seul reconnu");

  await db.exec("set role anon");
  const noms = { A: "Alice", B: "Bob", C: "Chloé", D: "David", F: "Fanny", G: "Gaël", H: "Hugo", I: "Inès", K: "Karim" }, J = {}, code = {};
  for (const k of Object.keys(noms)) { J[k] = "appareil-" + k.toLowerCase() + "-1234"; code[k] = (await f("am_profil", J[k], noms[k])).code; }
  for (const y of ["B", "C", "D"]) { await f("am_ajouter", J.A, code[y]); await f("am_ajouter", J[y], code.A); }
  const pouls = (k) => f("am_pouls", J[k], "amis", true), lien = async (k, n) => (await pouls(k)).amis.find(x => x.pseudo === n).lien;
  const etat = (k, c, id) => f("ec_etat", c, J[k], id === undefined ? null : id);
  // Jouer une suite de coups dans une partie : chaque coup est envoyé par le joueur dont c'est le tour.
  const camps = async (c, id) => { const p = (await etat("A", c, id)).partie, tous = Object.keys(noms); return [tous.find(k => noms[k] === p.blanc), tous.find(k => noms[k] === p.noir)]; };
  const suite = async (c, id, coups) => { const [b, n] = await camps(c, id); let rep = null; for (const u of coups.split(" ")) { const p = (await etat(b, c, id)).partie, nb = p.coups ? p.coups.split(" ").length : 0; rep = await f("ec_jouer", c, J[nb % 2 ? n : b], p.id, nb, u); if (!rep.ok) break; } return rep; };
  const BERGER = "e2e4 e7e5 f1c4 b8c6 d1h5 g8f6 h5f7";

  console.log("Un duel dans la conversation");
  const duo = (await f("m_ouvrir", J.A, [await lien("A", "Bob")], "")).id;
  const D = (await f("ec_creer", J.A, "Alice", 0, "duel")).code;
  ok(/^[A-Z0-9]{6}$/.test(D) && (await f("m_partie", J.A, duo, "echecs", D)).envoyees === 1, "Alice crée un duel et le pose dans la conversation : Bob est invité");
  const inv = (await pouls("B")).invitations[0]; ok(inv && inv.jeu === "echecs" && inv.code === D, "Bob voit l'invitation", inv);
  let carte = (await f("m_messages", J.B, duo, null, null)).messages.find(m => m.genre === "partie");
  ok(carte.jeu === "echecs" && carte.salon.ouvert && carte.salon.nb === 1 && carte.salon.max === 2 && !carte.salon.membre && carte.salon.a_moi === false && carte.salon.duree === 0 && carte.salon.tournoi === false, "la carte : une place libre", carte.salon);
  ok((await etat("A", D)).partie === null && (await f("ec_jouer", D, J.A, 1, 0, "e2e4")).raison === "pas_de_partie", "pas de partie tant qu'Alice est seule");
  ok((await f("ec_rejoindre", D, J.B, "alice")).raison === "pseudo_pris" && (await f("ec_rejoindre", D, J.B, "Bob")).ok && (await f("ec_rejoindre", D, J.B, "Bob")).deja && (await f("ec_rejoindre", D, J.C, "Chloé")).raison === "complet" && (await f("ec_rejoindre", "ZZZZZZ", J.C, "Chloé")).raison === "inconnu", "Bob rejoint ; une troisième personne ne peut pas");
  let [X, Y] = await camps(D), eB = await etat("B", D); const P1 = eB.partie.id;
  ok(eB.genre === "duel" && eB.partie.coups === "" && eB.partie.restes === null && eB.partie.mon_camp === (X === "B" ? 0 : 1) && eB.partie.ouverte && eB.tournoi === null && eB.membres.length === 2 && !(await pouls("B")).invitations.length, "la partie commence toute seule, les couleurs sont tirées ; l'invitation de Bob est réglée", eB);
  ok((await etat("C", D)).partie === null && (await etat("C", D)).membre === false && (await etat("C", D, P1)).partie === null && !/appareil/.test(JSON.stringify(eB)), "la partie reste privée ; aucun identifiant d'appareil ne sort");
  ok((await f("ec_jouer", D, J[Y], P1, 0, "e7e5")).raison === "pas_ton_tour" && (await f("ec_jouer", D, J.C, P1, 0, "e2e4")).raison === "pas_membre" && (await f("ec_jouer", D, J[X], P1, 0, "e2e5")).raison === "coup"
    && (await f("ec_jouer", D, J[X], P1, 0, "e7e5")).raison === "coup" && (await f("ec_jouer", D, J[X], P1, 0, "e2e4; drop")).raison === "coup" && (await f("ec_jouer", D, J[X], P1, 0, null)).raison === "coup" && (await f("ec_jouer", D, J[X], P1 + 999, 0, "e2e4")).raison === "pas_de_partie",
    "hors de son tour, étranger, coup interdit, pièce adverse, texte inattendu : refusé");
  const c1 = await f("ec_jouer", D, J[X], P1, 0, "e2e4"), c2 = await f("ec_jouer", D, J[X], P1, 0, "e2e4");
  ok(c1.ok && c1.salon.partie.coups === "e2e4" && c2.raison === "retard" && c2.salon.partie.coups === "e2e4", "le même coup envoyé deux fois n'est joué qu'une fois", [c1, c2]);
  const laCarte = async (k, conv) => (await f("m_messages", J[k], conv || duo, null, null)).messages.find(m => m.genre === "partie").salon;
  ok((await laCarte(Y)).a_moi === true && (await laCarte(X)).a_moi === false, "la carte dit à qui de jouer");
  await admin("update public.echecs_membres set vu_le = now() - interval '1 minute'"); await f("ec_jouer", D, J[Y], P1, 1, "e7e5");
  ok((await pouls(X)).invitations.some(i => i.jeu === "echecs" && i.code === D), "l'autre a quitté l'écran : le bandeau le prévient que c'est à lui");
  await etat(X, D); ok(!(await pouls(X)).invitations.length, "il revient : le bandeau disparaît");
  const fin = (await suite(D, P1, "f1c4 b8c6 d1h5 g8f6 h5f7")).salon;
  ok(fin.partie.gagnant === 0 && fin.partie.fin === "mat" && fin.partie.coups === BERGER && fin.membres.find(m => m.pseudo === noms[X]).victoires === 1 && fin.membres.every(m => m.parties === 1 && m.nulles === 0), "échec et mat : gagné, scores à jour", fin);
  ok((await f("ec_jouer", D, J[Y], P1, 7, "e8f7")).raison === "pas_de_partie" && (await f("ec_nulle", D, J[Y], P1, "proposer")).raison === "pas_de_partie", "la partie finie ne se joue plus");
  const bil = await f("m_messages", J.A, duo, null, null); ok(bil.messages.find(m => m.genre === "partie").bilan.n === 1 && bil.palmares[0].jeu === "echecs" && bil.palmares[0].scores[0].v === 1, "le résultat est dans la conversation", bil.palmares);
  const r1 = await f("ec_rejouer", D, J.A, P1), r2b = await f("ec_rejouer", D, J.B, P1), P2 = r1.salon.partie.id;
  ok(P2 !== P1 && r2b.salon.partie.id === P2 && r1.salon.partie.coups === "" && (await camps(D))[0] === Y, "revanche demandée par les deux : une seule partie, les couleurs s'inversent");
  ok((await f("ec_abandonner", D, J.A, P1)).salon.partie.fin === "mat" && (await etat("A", D)).partie.gagnant === null, "un abandon en retard d'une partie ne compte pas");
  [X, Y] = await camps(D);
  // Prise en passant, roque et promotion passent par le serveur.
  const sp = await suite(D, P2, "e2e4 a7a6 e4e5 d7d5 e5d6 b7b5 g1f3 b5b4 f1e2 b4b3 e1g1 b3a2 d6c7 a2b1");
  ok(sp.raison === "coup" && sp.salon.partie.coups.split(" ").length === 13 && (await suite(D, P2, "a2b1n")).ok && (await suite(D, P2, "c7d8q")).salon.partie.coups.endsWith("a2b1n c7d8q"), "prise en passant et roque acceptés ; promotion : la pièce doit être choisie", sp);

  console.log("Nulle, abandon");
  const nul = (k, a, id) => f("ec_nulle", D, J[k], id || P2, a);
  let n1 = await nul(Y, "proposer"); ok(n1.ok && n1.salon.partie.nulle === 1 && (await nul(Y, "proposer")).salon.partie.nulle === 1 && (await nul(Y, "accepter")).salon.partie.gagnant === null, "nulle proposée ; on n'accepte pas sa propre proposition", n1);
  ok((await nul(X, "refuser")).salon.partie.nulle === null && (await nul(Y, "proposer")).raison === "trop_tot" && (await nul("C", "proposer")).raison === "pas_ta_partie" && (await nul(X, "danser")).raison === "action", "refusée : pas de nouvelle proposition tout de suite");
  await suite(D, P2, "e8d8"); ok((await nul(Y, "proposer")).raison === "trop_tot", "ni après un seul coup"); await suite(D, P2, "f3e5");
  n1 = await nul(Y, "proposer"); ok(n1.ok && n1.salon.partie.nulle === 1, "après un coup de chacun, elle peut être reproposée");
  await suite(D, P2, "d8c7"); ok((await etat(X, D)).partie.nulle === null && (await nul(X, "accepter")).salon.partie.gagnant === null, "un coup joué fait tomber la proposition");
  await nul(X, "proposer"); const acc = await nul(Y, "accepter");
  ok(acc.salon.partie.gagnant === 2 && acc.salon.partie.fin === "accord" && acc.salon.membres.every(m => m.parties === 2 && m.nulles === 1), "proposée puis acceptée : partie nulle, comptée pour les deux", acc.salon.partie);
  const P3 = (await f("ec_rejouer", D, J.B, P2)).salon.partie.id;
  await f("ec_nulle", D, J.A, P3, "proposer"); ok((await f("ec_nulle", D, J.B, P3, "proposer")).salon.partie.fin === "accord", "les deux la proposent : nulle");
  const P4 = (await f("ec_rejouer", D, J.A, P3)).salon.partie.id;
  const rep = await suite(D, P4, "g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8"); ok(rep.salon.partie.fin === "repetition" && rep.salon.partie.gagnant === 2, "la même position trois fois : nulle, décidée par le serveur", rep.salon.partie);
  const P5 = (await f("ec_rejouer", D, J.A, P4)).salon.partie.id;
  const ab = (await f("ec_abandonner", D, J.A, P5)).salon.partie; ok(ab.fin === "abandon" && ab.gagnant === 1 - ab.mon_camp && (await f("ec_abandonner", D, J.C, P5)).raison === "pas_ta_partie", "abandonner donne la partie à l'autre", ab);
  ok((await f("ec_quitter", D, J.B)).raison === "genre" && (await f("ec_lancer", D, J.A)).raison === "genre" && (await f("ec_clore", D, J.A)).raison === "pas_de_tournoi", "un duel ne se quitte pas et ne se lance pas comme un tournoi");

  console.log("Avec un chrono");
  ok((await f("ec_creer", J.A, "Alice", 45, "duel")).raison === "duree" && (await f("ec_creer", J.A, "Alice", 1800, "duel")).raison === "duree" && (await f("ec_creer", J.A, "Alice", 300, "blitz")).raison === "genre" && (await f("ec_creer", J.A, "  ", 300, "duel")).raison === "pseudo", "durée libre ou genre inconnu refusés");
  for (const d of [60, 180, 600, 900, 1200]) { const c = await f("ec_creer", J.A, "Alice", d, "duel"); if (!c.ok || (await etat("A", c.code)).duree !== d) ok(false, "durée " + d, c); }
  ok(true, "1, 3, 10, 15 et 20 minutes acceptées");
  const T = (await f("ec_creer", J.A, "Alice", 300, "duel")).code; await f("ec_rejoindre", T, J.B, "Bob");
  const recule = (s, c) => admin(`update public.echecs_parties set tour_depuis = tour_depuis - interval '${s} seconds' where salon = '${c || T}' and gagnant is null`), proche = (a, b) => Math.abs(a - b) < 1500;
  let [U, V] = await camps(T), p = (await etat("A", T)).partie; const T1 = p.id;
  ok(p.restes.join() === "300000,300000" && !p.tourne && p.depart_dans === null, "5 minutes chacun, chrono arrêté au départ", p);
  p = (await suite(T, T1, "e2e4")).salon.partie; ok(!p.tourne, "après un seul coup, il ne tourne pas encore");
  p = (await suite(T, T1, "e7e5")).salon.partie; ok(p.tourne, "chacun a joué une fois : il part");
  await recule(100); p = (await etat("A", T)).partie; ok(proche(p.restes[0], 200000) && p.restes[1] === 300000, "seul le temps de celui qui réfléchit descend", p);
  p = (await suite(T, T1, "g1f3")).salon.partie; ok(proche(p.restes[0], 200000) && proche(p.restes[1], 300000), "son coup joué, son temps est gardé");
  await recule(40); await suite(T, T1, "b8c6"); await recule(201);
  const tard = await f("ec_jouer", T, J[U], T1, 4, "f1c4");
  ok(tard.raison === "pas_de_partie" && tard.salon.partie.fin === "temps" && tard.salon.partie.gagnant === 1 && tard.salon.partie.restes[0] === 0 && proche(tard.salon.partie.restes[1], 260000), "temps écoulé : le coup arrive trop tard, l'autre gagne", tard);
  await etat("A", T); const e = await etat("B", T); ok(e.membres.every(m => m.parties === 1) && e.membres.reduce((n, m) => n + m.victoires, 0) === 1, "la défaite au temps n'est comptée qu'une fois");
  p = (await f("ec_rejouer", T, J.B, T1)).salon.partie; const T2 = p.id; ok(p.restes.join() === "300000,300000" && !p.tourne && p.fin === null, "revanche : les deux chronos repartent de 5 minutes");
  await suite(T, T2, "e2e4 e7e5");
  await admin(`update public.echecs_parties set fen = '8/8/4k3/8/8/3KQ3/8/8 w - - 0 40', tour_depuis = now() - interval '400 seconds' where id = ${T2}`);
  p = (await etat("A", T)).partie; ok(p.fin === "temps" && p.gagnant === 2, "temps écoulé face à un roi seul : nulle, il ne pouvait plus mater", p);
  const V20 = (await f("ec_creer", J.A, "Alice", 1200, "duel")).code; await f("ec_rejoindre", V20, J.B, "Bob"); p = (await etat("A", V20)).partie;
  await f("m_partie", J.A, duo, "echecs", V20);
  ok(p.restes.join() === "1200000,1200000" && (await f("m_messages", J.B, duo, null, null)).messages.filter(m => m.genre === "partie").pop().salon.duree === 1200, "partie de 20 minutes : 20 minutes chacun, la durée est sur la carte", p);

  console.log("Mini-tournoi sans chrono (3 joueurs)");
  const groupe = (await f("m_ouvrir", J.A, [await lien("A", "Bob"), await lien("A", "Chloé"), await lien("A", "David")], "Les pions")).id;
  const N = (await f("ec_creer", J.A, "Alice", 0, "tournoi")).code;
  ok((await f("m_partie", J.A, groupe, "echecs", N)).envoyees === 3 && (await laCarte("C", groupe)).tournoi === true && (await laCarte("C", groupe)).max === 8, "un tournoi posé dans un groupe : les trois amis sont invités, la carte dit que c'est un tournoi");
  ok((await f("ec_lancer", N, J.A)).raison === "pas_assez" && (await f("ec_rejoindre", N, J.B, "Bob")).genre === "tournoi" && (await etat("B", N)).partie === null && (await f("ec_lancer", N, J.A)).raison === "pas_assez" && (await f("ec_lancer", N, J.B)).raison === "pas_hote", "il faut trois joueurs, et c'est l'hôte qui lance");
  await f("ec_rejoindre", N, J.D, "David"); ok((await f("ec_quitter", N, J.D)).ok && (await etat("A", N)).membres.length === 2 && (await f("ec_quitter", N, J.A)).ok && (await etat("A", N)).membres.length === 2, "avant le départ, un joueur peut repartir ; l'hôte reste");
  await f("ec_rejoindre", N, J.C, "Chloé");
  let tn = (await f("ec_lancer", N, J.A)).salon.tournoi;
  const nbJ = (t, nom) => t.parties.filter(x => x.blanc === nom || x.noir === nom).length, nbB = (t, nom) => t.parties.filter(x => x.blanc === nom).length;
  ok(tn.numero === 1 && tn.rondes === 3 && tn.ronde === 3 && !tn.fini && tn.parties.length === 3 && tn.parties.every(x => x.ouverte && x.gagnant === null) && ["Alice", "Bob", "Chloé"].every(n => nbJ(tn, n) === 2 && nbB(tn, n) === 1)
    && tn.classement.length === 3 && tn.classement.every(c => c.points === 0 && c.rang === 1 && c.joues === 0), "3 joueurs : 3 parties, chacun rencontre les deux autres, une fois avec les blancs, une fois avec les noirs ; tout est ouvert", tn);
  ok((await f("ec_lancer", N, J.A)).raison === "en_cours" && (await f("ec_rejouer", N, J.A, tn.parties[0].id)).raison === "genre", "un tournoi en cours ne se relance pas");
  ok((await f("ec_rejoindre", N, J.D, "David")).ok && (await etat("D", N)).tournoi.classement.length === 3 && (await f("ec_jouer", N, J.D, tn.parties[0].id, 0, "e2e4")).raison === "pas_ta_partie" && (await f("ec_quitter", N, J.D)).forfait === undefined, "David arrive pendant le tournoi : il regarde, il jouera le suivant");
  await f("ec_rejoindre", N, J.D, "David");
  const partieDe = (t, a, b) => t.parties.find(x => [x.blanc, x.noir].sort().join() === [a, b].sort().join());
  const ab1 = partieDe(tn, "Alice", "Bob"), ac1 = partieDe(tn, "Alice", "Chloé"), bc1 = partieDe(tn, "Bob", "Chloé");
  const vu = (await etat("C", N, ab1.id)).partie; ok(vu.id === ab1.id && vu.mon_camp === null && vu.blanc === ab1.blanc && (await etat("C", N)).partie === null, "Chloé peut regarder la partie d'Alice et Bob", vu);
  const moi = (await etat("A", N)).tournoi.parties; ok(moi.filter(x => x.mienne).length === 2 && moi.filter(x => x.a_moi).length === 1 && (await laCarte("A", groupe)).a_moi === true, "chacun voit ses parties et celles où c'est à lui de jouer", moi);
  // Alice bat Bob (mat), Alice et Chloé font nulle, Bob bat Chloé (abandon).
  const cleN = Object.keys(noms).reduce((o, k) => (o[noms[k]] = k, o), {});
  const gagne = async (c, pa, nom) => pa.blanc === nom ? suite(c, pa.id, BERGER) : suite(c, pa.id, "f2f3 e7e5 g2g4 d8h4");
  await gagne(N, ab1, "Alice"); tn = (await etat("A", N)).tournoi;
  ok(!tn.fini && tn.classement[0].pseudo === "Alice" && tn.classement[0].points === 1 && tn.classement[0].rang === 1 && tn.classement.find(c => c.pseudo === "Bob").d === 1, "une partie finie : le classement bouge, le tournoi continue", tn.classement);
  await f("ec_nulle", N, J.A, ac1.id, "proposer"); await f("ec_nulle", N, J.C, ac1.id, "accepter");
  const der = await f("ec_abandonner", N, J.C, bc1.id); tn = der.salon.tournoi;
  const cl = (t, n) => t.classement.find(c => c.pseudo === n);
  ok(tn.fini && tn.classement.map(c => c.pseudo).join() === "Alice,Bob,Chloé" && cl(tn, "Alice").points === 1.5 && cl(tn, "Bob").points === 1 && cl(tn, "Chloé").points === 0.5 && tn.classement.map(c => c.rang).join() === "1,2,3"
    && cl(tn, "Alice").depart === 1.25 && cl(tn, "Bob").depart === 0.5 && cl(tn, "Chloé").depart === 0.75 && cl(tn, "Alice").v === 1 && cl(tn, "Alice").n === 1 && cl(tn, "Chloé").d === 1, "dernière partie finie : classement général (points, puis départage)", tn.classement);
  let mb = (await etat("A", N)).membres; ok(mb.find(m => m.pseudo === "Alice").titres === 1 && mb.filter(m => m.titres).length === 1 && mb.find(m => m.pseudo === "Alice").parties === 2, "la première gagne un titre", mb);
  ok((await f("ec_jouer", N, J.A, ab1.id, 7, "a2a3")).raison === "pas_de_partie" && (await f("ec_clore", N, J.A)).raison === "pas_de_tournoi" && (await f("ec_quitter", N, J.D)).ok && (await etat("A", N)).membres.length === 3, "tournoi fini : plus rien ne se joue ; on peut quitter le salon");
  const bilT = await admin("select public._conv_bilan('echecs', $1) as r", [N]); ok(bilT[0].r.n === 3 && bilT[0].r.scores[0].p === "Alice", "le bilan du tournoi pour la conversation : 3 parties", bilT[0].r);

  console.log("Tournoi suivant, forfait, clôture par l'hôte");
  await f("ec_rejoindre", N, J.D, "David");
  tn = (await f("ec_lancer", N, J.A)).salon.tournoi;
  ok(tn.numero === 2 && tn.rondes === 3 && tn.parties.length === 6 && tn.classement.length === 4 && tn.classement.every(c => c.points === 0) && ["Alice", "Bob", "Chloé", "David"].every(n => nbJ(tn, n) === 3 && [1, 2].includes(nbB(tn, n))), "tournoi n° 2 à quatre : 6 parties, 3 chacun, classement remis à zéro", tn);
  const q = await f("ec_quitter", N, J.D); tn = (await etat("A", N)).tournoi;
  ok(q.forfait === true && cl(tn, "David").forfait && cl(tn, "David").d === 3 && tn.parties.filter(x => x.fin === "forfait").length === 3 && ["Alice", "Bob", "Chloé"].every(n => cl(tn, n).points === 1) && !tn.fini && (await etat("A", N)).membres.length === 4, "David quitte en plein tournoi : forfait, ses trois parties sont perdues, il reste au classement", tn.classement);
  await gagne(N, partieDe(tn, "Alice", "Bob"), "Bob");
  ok((await f("ec_clore", N, J.B)).raison === "pas_hote", "seul l'hôte peut arrêter le tournoi");
  tn = (await f("ec_clore", N, J.A)).salon.tournoi; mb = (await etat("A", N)).membres;
  ok(tn.fini && tn.parties.filter(x => x.gagnant === 3 && x.fin === "annulee").length === 2 && cl(tn, "Bob").points === 2 && cl(tn, "Bob").rang === 1 && cl(tn, "Bob").joues === 2 && mb.find(m => m.pseudo === "Bob").titres === 1 && mb.find(m => m.pseudo === "Alice").titres === 1
    && mb.find(m => m.pseudo === "Chloé").parties === 3, "l'hôte arrête : les parties non finies sont annulées (elles ne comptent pas), le classement est arrêté, le premier a son titre", [tn.classement, mb]);

  console.log("Tournoi au chrono : ronde par ronde");
  const R = (await f("ec_creer", J.A, "Alice", 60, "tournoi")).code; for (const k of ["B", "C", "D"]) await f("ec_rejoindre", R, J[k], noms[k]);
  tn = (await f("ec_lancer", R, J.A)).salon.tournoi;
  ok(tn.ronde === 1 && tn.rondes === 3 && tn.parties.filter(x => x.ouverte).length === 2 && tn.parties.filter(x => x.ouverte).every(x => x.ronde === 1) && tn.parties.filter(x => x.a_moi).length <= 1, "au chrono, seule la première ronde est ouverte : deux parties en même temps", tn.parties);
  const mienne = (t, nom, ronde) => t.parties.find(x => x.ronde === ronde && (x.blanc === nom || x.noir === nom));
  let pa = mienne(tn, "Alice", 1), pr2 = mienne(tn, "Alice", 2);
  p = (await etat("A", R, pa.id)).partie; ok(p.restes.join() === "60000,60000" && !p.tourne && p.depart_dans > 8000 && p.depart_dans <= 10000, "les chronos partent 10 secondes après le début de la ronde", p);
  ok((await f("ec_jouer", R, J[cleN[pr2.blanc]], pr2.id, 0, "e2e4")).raison === "pas_de_partie" && (await f("ec_abandonner", R, J[cleN[pr2.blanc]], pr2.id)).salon.partie.gagnant === null, "une partie de la ronde suivante ne se joue pas encore");
  await gagne(R, pa, pa.blanc); tn = (await etat("A", R)).tournoi; ok(tn.ronde === 1 && tn.parties.filter(x => x.gagnant !== null).length === 1, "une partie finie, l'autre continue : on attend");
  await recule(80, R); tn = (await etat("A", R)).tournoi; const autre = tn.parties.find(x => x.ronde === 1 && x.id !== pa.id);
  ok(autre.fin === "temps" && autre.gagnant === 1 && tn.ronde === 2 && tn.parties.filter(x => x.ouverte && x.gagnant === null).length === 2, "un absent perd au temps : la ronde suivante s'ouvre toute seule", autre);
  p = (await etat("A", R, pr2.id)).partie; ok(p.ouverte && p.depart_dans > 8000 && p.restes.join() === "60000,60000", "nouvelle ronde : chronos neufs", p);
  await recule(11, R); p = (await suite(R, pr2.id, "e2e4")).salon.partie; ok(p.tourne && p.restes[0] < 60000 && p.restes[0] > 55000 && p.restes[1] === 60000, "en tournoi, le chrono tourne dès le premier coup", p);
  await recule(80, R); await etat("B", R); await recule(80, R); tn = (await etat("C", R)).tournoi; mb = (await etat("C", R)).membres;
  ok(tn.fini && tn.parties.every(x => x.gagnant !== null) && tn.classement.reduce((s, c) => s + c.points, 0) === 6 && mb.filter(m => m.titres).length >= 1 && mb.reduce((s, m) => s + m.parties, 0) === 12, "tout le monde absent : le tournoi se termine quand même, classement complet", tn.classement);

  console.log("Jusqu'à 8 joueurs");
  const G = (await f("ec_creer", J.A, "Alice", 0, "tournoi")).code; for (const k of ["B", "C", "D", "F"]) await f("ec_rejoindre", G, J[k], noms[k]);
  tn = (await f("ec_lancer", G, J.A)).salon.tournoi; const cinq = ["Alice", "Bob", "Chloé", "David", "Fanny"];
  ok(tn.rondes === 5 && tn.parties.length === 10 && cinq.every(n => nbJ(tn, n) === 4 && nbB(tn, n) === 2) && new Set(tn.parties.map(x => [x.blanc, x.noir].sort().join())).size === 10
    && [1, 2, 3, 4, 5].every(r => tn.parties.filter(x => x.ronde === r).length === 2), "5 joueurs : 10 parties en 5 rondes, un joueur au repos à chaque ronde, deux fois les blancs chacun", tn.parties);
  await f("ec_clore", G, J.A); tn = (await etat("A", G)).tournoi; mb = (await etat("A", G)).membres; ok(tn.fini && mb.every(m => m.titres === 0), "tournoi arrêté sans aucune partie jouée : pas de titre");
  for (const k of ["G", "H", "I"]) await f("ec_rejoindre", G, J[k], noms[k]);
  ok((await f("ec_rejoindre", G, J.K, "Karim")).raison === "complet", "8 joueurs au plus");
  tn = (await f("ec_lancer", G, J.A)).salon.tournoi;
  ok(tn.rondes === 7 && tn.parties.length === 28 && Object.values(noms).slice(0, 8).every(n => nbJ(tn, n) === 7 && [3, 4].includes(nbB(tn, n))) && new Set(tn.parties.map(x => [x.blanc, x.noir].sort().join())).size === 28, "8 joueurs : 28 parties en 7 rondes, couleurs équilibrées");

  console.log("Discussion");
  ok((await f("ec_dire", D, J.C, "coucou")).raison === "pas_membre" && (await f("ec_messages", D, J.C, 0)).raison === "pas_membre", "seuls les joueurs du salon écrivent et lisent");
  const d1 = await f("ec_dire", D, J.A, "  Bien joué\n Bob, espèce de CONNARD 😂 "), lus = await f("ec_messages", D, J.B, 0);
  ok(d1.ok && lus.messages.length === 1 && lus.messages[0].texte === "Bien joué Bob, espèce de ******* 😂" && lus.messages[0].pseudo === "Alice" && lus.messages[0].moi === false && (await etat("B", D)).tchat === d1.id && !/appareil/.test(JSON.stringify(lus)),
    "le message arrive à l'adversaire, insultes masquées par le serveur : " + lus.messages[0].texte);
  ok((await f("ec_dire", D, J.A, "encore")).raison === "trop_vite" && (await f("ec_dire", D, J.B, "   ")).raison === "vide" && (await f("ec_dire", D, J.B, "x".repeat(300))).ok && (await f("ec_messages", D, J.A, d1.id)).messages[0].texte.length === 140, "un message par seconde ; pas de message vide ; 140 caractères");
  await f("ec_dire", N, J.C, "bravo Alice"); const lusN = await f("ec_messages", N, J.B, 0); ok(lusN.messages.length === 1 && lusN.messages[0].pseudo === "Chloé" && (await f("ec_messages", N, J.K, 0)).raison === "pas_membre", "dans un tournoi, tous les joueurs du salon se parlent");

  console.log("Invitation, signalement, blocage, droits");
  const S2 = (await f("ec_creer", J.A, "Alice", 0, "duel")).code;
  ok((await f("am_inviter", J.A, [await lien("A", "Chloé")], "echecs", S2)).envoyees === 1 && (await pouls("C")).invitations.some(i => i.jeu === "echecs" && i.code === S2) && (await f("am_inviter", J.C, [await lien("C", "Alice")], "echecs", S2)).raison === "salon", "inviter un ami dans son salon d'échecs ; pas dans celui d'un autre");
  const sig = await f("am_signaler", J.B, { salon: D, pseudo: "Alice", jeu: "echecs" }, "insultes", false);
  const signal = (await admin("select pseudo, salon, messages from public.signalements order by id desc limit 1"))[0];
  ok(sig.ok && signal.pseudo === "Alice" && signal.salon === D && signal.messages.length === 1 && /\*{7}/.test(signal.messages[0]), "signaler son adversaire : ses derniers messages (déjà masqués) sont joints", signal);
  ok((await f("am_signaler", J.B, { salon: D, pseudo: "Alice" }, "insultes", false)).raison === "inconnu" && (await f("am_signaler", J.C, { salon: D, pseudo: "Alice", jeu: "echecs" }, "insultes", false)).raison === "inconnu", "sans préciser le jeu, ou sans être dans le salon : inconnu");
  ok((await f("am_signaler", J.B, { salon: N, message: lusN.messages[0].id, jeu: "echecs" }, "autre", false)).pseudo === "Chloé", "signaler depuis un message de la discussion");
  // Les autres jeux n'ont pas bougé : un duel de puissance 4 et sa carte.
  const Q = (await f("p4_creer", J.A, "Alice", 0)).code; await f("m_partie", J.A, duo, "puissance", Q);
  ok((await f("m_messages", J.B, duo, null, null)).messages.filter(m => m.genre === "partie").pop().jeu === "puissance" && (await f("am_inviter", J.A, [await lien("A", "Bob")], "puissance", Q)).envoyees === 1, "les autres jeux gardent leur carte et leurs invitations");
  await f("am_bloquer", J.B, { salon: N, pseudo: "Chloé", jeu: "echecs" });
  ok((await etat("B", N)).membres.find(m => m.pseudo === "Chloé").bloque === true && (await f("ec_messages", N, J.B, 0)).messages.length === 0 && (await etat("B", N)).tchat === 0 && (await etat("B", N)).ouvert === true, "bloquer un joueur du tournoi : ses messages disparaissent pour moi, le tournoi continue");
  await f("am_bloquer", J.B, { lien: await lien("B", "Alice") });
  ok((await etat("A", D)).ouvert === false && (await etat("A", T)).ouvert === false && (await f("ec_rejouer", D, J.A, P5)).raison === "ferme" && (await laCarte("A")).ouvert === false, "bloquer ferme les duels entre les deux");
  const P6 = (await admin(`select id from public.echecs_parties where salon = '${V20}'`))[0].id;
  ok((await f("ec_jouer", V20, J[(await camps(V20))[0]], P6, 0, "e2e4")).raison === "ferme", "et plus aucun coup n'y est accepté");
  const Z = (await f("ec_creer", J.A, "Alice", 0, "duel")).code, Z2 = (await f("ec_creer", J.A, "Alice", 0, "tournoi")).code;
  await f("am_bloquer", J.A, { lien: await lien("A", "David") });
  ok((await f("ec_rejoindre", Z, J.B, "Bob")).raison === "refuse" && (await f("ec_rejoindre", Z2, J.D, "David")).raison === "refuse" && (await f("ec_rejoindre", Z2, J.C, "Chloé")).ok, "plus de duel entre eux ; un joueur bloqué par l'hôte n'entre plus dans son tournoi");
  const interdit = async (q) => { try { await db.query(q); return false; } catch (e) { return /permission denied/.test(e.message); } };
  ok(await interdit("select * from public.echecs_salons") && await interdit("select * from public.echecs_membres") && await interdit("select * from public.echecs_parties") && await interdit("select * from public.echecs_messages")
    && await interdit("select public._ec_vue('A', 'B', null)") && await interdit("select public._ec_finir(1, 1, null)") && await interdit("select public._ec_temps('A')") && await interdit("select public._ec_ronde('A')") && await interdit("select public._ec_classement('A', 1, 'B')"), "clé publique : ni les tables, ni les fonctions internes");
  await db.close(); console.log(`\n${total - echecs}/${total} vérifications réussies`); process.exit(echecs ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
