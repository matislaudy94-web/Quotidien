// YAMS entre amis : les vraies fonctions SQL (sql/2026-12-23_yams.sql) sur un Postgres en mémoire.
// Points (comparés au moteur du navigateur), table de 2 à 4, dés lancés par le serveur, tours, délai passé (le serveur
// joue), fin de partie, revanche, abandon, conversation, blocage, droits, garde-fou des fonctions partagées.
// Prérequis : npm install --no-save @electric-sql/pglite (dans tests/ ou via NODE_PATH), puis node tests/test_yams_sql.js
const fs = require("fs"), path = require("path");
let echecs = 0, total = 0;
const ok = (c, m, d) => { total++; console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
global.window = {}; global.localStorage = { getItem: () => null, setItem() {} }; require("../yams.js"); const Y = window.QuotidienYams; delete global.window;   // sinon Postgres se croit dans une page
let g = 5; const rnd = () => { g = (g * 1103515245 + 12345) % 2147483648; return g / 2147483648; };
(async () => {
  let PGlite;
  try { ({ PGlite } = require("@electric-sql/pglite")); }
  catch (e) { console.log("Postgres en mémoire absent : npm install --no-save @electric-sql/pglite (dans tests/), puis relancer."); process.exit(2); }
  const db = new PGlite(), lire = (f) => fs.readFileSync(path.join(__dirname, "..", "sql", f), "utf8");
  await db.exec("create role anon; create role authenticated;");
  for (const f of ["2026-12-21_amis_petits_chevaux.sql", "2026-12-22_conversations.sql", "2026-12-22_parties_abandonnees.sql", "2026-12-22_puissance4.sql", "2026-12-22_derniere_carte.sql",
    "2026-12-22_echecs.sql", "2026-12-22_bataille_navale.sql", "2026-12-23_dames.sql", "2026-12-23_passe_couleur.sql", "2026-12-23_yams.sql", "2026-12-23_yams.sql"]) await db.exec(lire(f));
  ok(true, "le fichier SQL s'installe après ceux des amis, des conversations et des huit autres jeux, et se rejoue tel quel");
  await db.exec("create table if not exists public.bac_salons (code text, expire_le timestamptz); create table if not exists public.bac_membres (salon text, joueur text); create table if not exists public.defi_groupes (code text, expire_le timestamptz); create table if not exists public.defi_membres (groupe text, joueur text);");
  const un = async (q, p) => (await db.query(q, p)).rows[0].r, admin = async (q) => { await db.exec("reset role"); const r = await db.query(q); await db.exec("set role anon"); return r.rows; };
  const f = (nom, ...a) => un(`select public.${nom}(${a.map((_, i) => "$" + (i + 1)).join(",")}) as r`, a);

  console.log("Points : le serveur et le navigateur sont d'accord");
  // Les 252 jeux de cinq dés possibles (à l'ordre près), dans les 13 cases, en une seule requête.
  const tous = (await db.query(`select array[a, b, c, d, e] as des, (select array_agg(public._ym_points(array[a, b, c, d, e], k) order by k) from generate_series(0, 12) k) as pts
    from generate_series(1, 6) a, generate_series(1, 6) b, generate_series(1, 6) c, generate_series(1, 6) d, generate_series(1, 6) e where a <= b and b <= c and c <= d and d <= e`)).rows;
  const faux = tous.filter(r => r.pts.some((p, k) => p !== Y.points(r.des, k)));
  ok(tous.length === 252 && !faux.length, "les 252 jeux de dés possibles, dans les 13 cases : mêmes points des deux côtés", faux.slice(0, 3));
  const ordre = [[6, 1, 6, 1, 6], [5, 3, 4, 2, 6], [2, 5, 3, 1, 4], [4, 4, 1, 4, 4], [3, 6, 4, 5, 3], [1, 3, 2, 6, 4]], fauxO = [];
  for (const d of ordre) { const pts = await un("select array_agg(public._ym_points($1::int[], k) order by k) as r from generate_series(0, 12) k", [d]); if (pts.some((p, k) => p !== Y.points(d, k))) fauxO.push(d); }
  ok(!fauxO.length && await un("select public._ym_points('{6,6,6,1,1}', 8) as r") === 25 && await un("select public._ym_points('{6,6,6,6,6}', 8) as r") === 0 && await un("select public._ym_points('{6,6,6,6,6}', 6) as r") === 30
    && await un("select public._ym_points('{1,3,4,5,6}', 9) as r") === 30 && await un("select public._ym_points('{1,3,4,5,6}', 10) as r") === 0 && await un("select public._ym_points('{2,3,4,5,6}', 10) as r") === 40
    && await un("select public._ym_points('{2,2,2,2,2}', 11) as r") === 50 && await un("select public._ym_points('{1,2,3,4,5}', 13) as r") === 0, "l'ordre des dés ne compte pas ; full, suites et yams comme dans la règle (cinq dés identiques ne font pas un full)", fauxO);
  const grilles = [Y.vide(), Array(13).fill(0), [3, 6, 9, 12, 15, 18, -1, -1, -1, -1, -1, -1, -1], [3, 6, 9, 12, 15, 17, 30, 30, 25, 30, 40, 50, 30], [5, 10, 15, 20, 25, 30, 30, 30, 25, 30, 40, 50, 30]], fauxT = [];
  for (let i = 0; i < 60; i++) grilles.push(Array.from({ length: 13 }, (_, k) => rnd() < .3 ? -1 : Math.floor(rnd() * (k < 6 ? 5 * (k + 1) + 1 : 51))));
  for (const gr of grilles) { const t = await un("select public._ym_total($1::int[]) as r", [gr]); if (t !== Y.total(gr)) fauxT.push([gr, t, Y.total(gr)]); }
  ok(!fauxT.length && Y.total(grilles[2]) === 98 && Y.total(grilles[3]) === 297, "total d'une grille et bonus de 35 à partir de 63 : les mêmes des deux côtés (62 ne suffit pas)", fauxT.slice(0, 2));
  const tirages = (await db.query("select public._ym_des('{}', '') as r from generate_series(1, 300)")).rows.map(r => r.r), vus = new Set([].concat(...tirages));
  ok(tirages.every(d => d.length === 5 && d.every(x => Number.isInteger(x) && x >= 1 && x <= 6)) && vus.size === 6, "le serveur tire cinq dés de 1 à 6, et les six valeurs sortent");
  const gardes = (await db.query("select public._ym_des('{6,5,4,3,2}', '10101') as r from generate_series(1, 60)")).rows.map(r => r.r);
  ok(gardes.every(d => d[0] === 6 && d[2] === 4 && d[4] === 2) && new Set(gardes.map(d => d[1])).size > 2 && new Set(gardes.map(d => d[3])).size > 2, "les dés gardés restent à leur place, les autres sont relancés");

  await db.exec("set role anon");
  const J = { A: "appareil-alice", B: "appareil-bob-1", C: "appareil-chloe", D: "appareil-david" }, code = {};
  for (const [k, n] of [["A", "Alice"], ["B", "Bob"], ["C", "Chloé"], ["D", "David"]]) code[k] = (await f("am_profil", J[k], n)).code;
  for (const [x, y] of [["A", "B"], ["A", "C"], ["B", "C"]]) { await f("am_ajouter", J[x], code[y]); await f("am_ajouter", J[y], code[x]); }
  const pouls = (k) => f("am_pouls", J[k], "amis", true), lien = async (k, n) => (await pouls(k)).amis.find(x => x.pseudo === n).lien, etat = (k, c) => f("ym_etat", c, J[k]);
  const CLE = ["A", "B", "C", "D"], qui = (e) => CLE[e.partie.tour], moi = (e) => e.membres.find(m => m.moi), proche = (a, b, tol) => Math.abs(a - b) < (tol || 1500);
  // Le temps passe : l'heure limite du tour recule de s secondes. Les dés du tour sont posés (pour des points connus).
  const passe = (c, s) => admin(`update public.ym_salons set tour_fin = tour_fin - interval '${s} seconds' where code = '${c}'`);
  const poser = (c, des) => admin(`update public.ym_salons set des = '{${des.join(",")}}', lancers = greatest(lancers, 1) where code = '${c}'`);
  const remplir = (c, siege, grille) => admin(`update public.ym_membres set grille = '{${grille.join(",")}}' where salon = '${c}' and siege = ${siege}`);
  const lancer = async (k, c, garder) => { const e = await etat(k, c); return f("ym_lancer", c, J[k], e.partie.numero, e.partie.coup, garder || ""); };
  const noter = async (k, c, cas) => { const e = await etat(k, c); return f("ym_noter", c, J[k], e.partie.numero, e.partie.coup, cas); };

  console.log("Une table à deux dans la conversation");
  const duo = (await f("m_ouvrir", J.A, [await lien("A", "Bob")], "")).id;
  ok((await f("ym_creer", J.A, "Alice", 45, 2)).raison === "delai" && (await f("ym_creer", J.A, "Alice", null, 2)).raison === "delai" && (await f("ym_creer", J.A, "Alice", 60, 5)).raison === "places" && (await f("ym_creer", J.A, "Alice", 60, 1)).raison === "places"
    && (await f("ym_creer", J.A, "", 60, 2)).raison === "pseudo", "rythme inconnu, 1 ou 5 places, pseudo vide : refusé");
  const T = (await f("ym_creer", J.A, "Alice", 60, 2)).code;
  ok(/^[A-Z0-9]{6}$/.test(T) && (await f("m_partie", J.A, duo, "yams", T)).envoyees === 1, "Alice crée une table à deux, en direct, et la pose dans la conversation : Bob est invité");
  const inv = (await pouls("B")).invitations[0]; ok(inv && inv.jeu === "yams" && inv.code === T, "Bob voit l'invitation", inv);
  const carte = async (k) => (await f("m_messages", J[k], duo, null, null)).messages.find(m => m.genre === "partie").salon;
  let c0 = await carte("B"); ok(c0.ouvert && c0.nb === 1 && c0.max === 2 && !c0.membre && c0.a_moi === false && c0.duree === 60, "la carte : une place libre sur deux, 60 secondes par tour", c0);
  let eA = await etat("A", T);
  ok(eA.partie === null && eA.en_cours === false && eA.hote && eA.max_membres === 2 && (await f("ym_demarrer", T, J.A, 0)).raison === "seul" && (await f("ym_lancer", T, J.A, 0, 0, "")).raison === "pas_de_partie", "pas de partie tant qu'Alice est seule, et elle ne peut pas la lancer seule");
  ok((await f("ym_rejoindre", T, J.B, "alice")).raison === "pseudo_pris" && (await f("ym_rejoindre", T, J.B, "Bob")).ok && (await f("ym_rejoindre", T, J.B, "Bob")).deja && (await f("ym_rejoindre", T, J.C, "Chloé")).raison === "complet" && (await f("ym_rejoindre", "ZZZZZZ", J.C, "Chloé")).raison === "inconnu", "Bob rejoint ; une troisième personne ne peut pas s'asseoir à une table de deux");
  let eB = await etat("B", T); eA = await etat("A", T);
  ok(eB.partie.numero === 1 && eB.en_cours && [0, 1].includes(eB.partie.tour) && eB.partie.des.length === 0 && eB.partie.lancers === 0 && eB.partie.coup === 0 && eB.partie.gagnant === null && eB.partie.mon_siege === 1 && eA.partie.mon_siege === 0
    && eB.membres.length === 2 && eB.membres.every(m => m.joue && !m.abandon && m.total === 0 && m.grille.length === 13 && m.grille.every(x => x === -1)) && proche(eB.partie.reste_ms, 60000) && !(await pouls("B")).invitations.length,
    "la table est pleine : la partie 1 commence, grilles vides, 60 secondes pour jouer ; l'invitation de Bob est réglée", eB);
  const eC = await etat("C", T); ok(eC.partie === null && eC.membre === false && eC.en_cours === true && eC.membres.every(m => m.grille === null && m.total === null) && !/appareil/.test(JSON.stringify(eB) + JSON.stringify(eC)), "la partie et les grilles restent privées ; aucun identifiant d'appareil ne sort");
  const P = qui(eA), S = P === "A" ? "B" : "A";   // P joue, S attend
  ok((await carte(P)).a_moi === true && (await carte(S)).a_moi === false, "la carte dit « à toi de jouer » à celui dont c'est le tour, pas à l'autre");

  console.log("Un tour : trois lancers, puis une case");
  ok((await f("ym_lancer", T, J[S], 1, 0, "")).raison === "pas_ton_tour" && (await f("ym_noter", T, J[S], 1, 0, 12)).raison === "pas_ton_tour" && (await f("ym_lancer", T, J.C, 1, 0, "")).raison === "pas_membre" && (await f("ym_noter", T, J.C, 1, 0, 12)).raison === "pas_membre"
    && (await f("ym_noter", T, J[P], 1, 0, 12)).raison === "pas_lance", "on ne joue pas hors de son tour ; un étranger ne peut rien ; on ne note pas avant d'avoir lancé");
  let r = await f("ym_lancer", T, J[P], 1, 0, "");
  ok(r.ok && r.salon.partie.des.length === 5 && r.salon.partie.des.every(x => x >= 1 && x <= 6) && r.salon.partie.lancers === 1 && r.salon.partie.coup === 1, "premier lancer : cinq dés tirés par le serveur", r.salon.partie);
  const d1 = r.salon.partie.des;
  r = await f("ym_lancer", T, J[P], 1, 0, "11111"); ok(r.raison === "retard" && r.salon.partie.lancers === 1 && r.salon.partie.des.join() === d1.join(), "le même lancer envoyé deux fois : rien n'est relancé");
  ok((await f("ym_lancer", T, J[P], 1, 1, "")).raison === "garder" && (await f("ym_lancer", T, J[P], 1, 1, "1x100")).raison === "garder" && (await f("ym_lancer", T, J[P], 2, 1, "11000")).raison === "retard", "pour relancer, il faut dire quels dés on garde ; un envoi pour une autre partie est écarté");
  r = await f("ym_lancer", T, J[P], 1, 1, "11000"); const d2 = r.salon.partie.des;
  ok(r.ok && d2[0] === d1[0] && d2[1] === d1[1] && r.salon.partie.lancers === 2 && r.salon.partie.coup === 2, "deuxième lancer : les deux dés gardés n'ont pas bougé", [d1, d2]);
  ok((await etat(S, T)).partie.des.join() === d2.join(), "l'autre joueur voit les mêmes dés");
  r = await f("ym_lancer", T, J[P], 1, 2, "11111"); ok(r.ok && r.salon.partie.des.join() === d2.join() && r.salon.partie.lancers === 3, "troisième lancer (tout gardé : rien ne change)");
  ok((await f("ym_lancer", T, J[P], 1, 3, "00000")).raison === "lancers", "pas de quatrième lancer");
  await poser(T, [6, 6, 6, 2, 2]);
  ok((await f("ym_noter", T, J[P], 1, 3, 13)).raison === "case" && (await f("ym_noter", T, J[P], 1, 3, -1)).raison === "case" && (await f("ym_noter", T, J[P], 1, 3, null)).raison === "case" && (await f("ym_noter", T, J[P], 1, 2, 8)).raison === "retard", "case inconnue ou envoi en retard : refusé");
  r = await f("ym_noter", T, J[P], 1, 3, 8);
  ok(r.ok && moi(r.salon).grille[8] === 25 && moi(r.salon).total === 25 && r.salon.partie.tour === moi(r.salon).siege ^ 1 && r.salon.partie.des.length === 0 && r.salon.partie.lancers === 0 && r.salon.partie.coup === 4 && proche(r.salon.partie.reste_ms, 60000),
    "6 6 6 2 2 notés en Full : 25 points comptés par le serveur ; la main passe, avec un nouveau délai", r.salon);
  ok((await f("ym_noter", T, J[P], 1, 4, 5)).raison === "pas_ton_tour" && (await carte(S)).a_moi === true && (await carte(P)).a_moi === false, "le tour est fini ; la carte de la conversation suit");
  await lancer(S, T); await poser(T, [1, 2, 3, 4, 6]);
  r = await noter(S, T, 10); ok(r.ok && moi(r.salon).grille[10] === 0 && moi(r.salon).total === 0, "1 2 3 4 6 en Grande suite : la case est barrée (0 point)", moi(r.salon).grille);
  await lancer(P, T); await poser(T, [5, 5, 5, 5, 1]);
  ok((await noter(P, T, 8)).raison === "case", "une case déjà remplie ne se remplit pas deux fois");
  r = await noter(P, T, 4); ok(r.ok && moi(r.salon).grille[4] === 20 && moi(r.salon).total === 45, "quatre 5 dans la case des Cinq : 20 points");

  console.log("Délai passé : le serveur joue le tour");
  await admin(`update public.ym_membres set vu_le = now() - interval '1 minute' where salon = '${T}'`);
  await passe(T, 61); r = await etat(P, T); const mS = r.membres.find(m => !m.moi);
  ok(r.partie.tour === moi(r).siege && mS.auto === true && mS.grille.filter(x => x >= 0).length === 2 && r.partie.coup === 9, `${S} n'a pas joué en 60 secondes : le serveur a lancé et noté pour lui, la main revient à ${P}`, mS);
  const gS = mS.grille.slice();
  await lancer(P, T); await poser(T, [3, 3, 4, 5, 6]); r = await noter(P, T, 9);
  ok(r.ok && moi(r.salon).grille[9] === 30 && proche(r.salon.partie.reste_ms, 5000, 1200) && (await pouls(S)).invitations.some(i => i.jeu === "yams" && i.code === T), `${S} est toujours absent : son tour ne durera que 5 secondes, et le bandeau le prévient`, r.salon.partie);
  r = await etat(S, T);
  ok(moi(r).auto === false && proche(r.partie.reste_ms, 60000) && r.partie.tour === moi(r).siege && !(await pouls(S)).invitations.length, `${S} revient devant la table : il reprend la main, avec tout son délai, et le bandeau disparaît`, r.partie);
  await lancer(S, T); await poser(T, [2, 2, 2, 6, 6]); await passe(T, 61); r = await etat(P, T); const mS2 = r.membres.find(m => !m.moi);
  ok(mS2.grille[8] === 25 && mS2.grille.filter(x => x >= 0).length === gS.filter(x => x >= 0).length + 1 && mS2.auto, "délai passé après un lancer : le serveur note les dés là où ils rapportent le plus (2 2 2 6 6 : Full)", mS2.grille);

  console.log("Fin de partie, revanche");
  const sP = P === "A" ? 0 : 1, sS = 1 - sP;
  await remplir(T, sP, [3, 6, 9, 12, 15, 18, 20, 0, 25, 30, 40, 0, -1]); await remplir(T, sS, [1, 2, 3, 4, 5, 6, 10, 0, 25, 0, 0, 0, 20]);
  await lancer(P, T); await poser(T, [6, 6, 5, 5, 4]); r = await noter(P, T, 12);
  ok(r.salon.partie.gagnant === sP && r.salon.partie.fin === "grille" && r.salon.partie.tour === null && r.salon.en_cours === false && moi(r.salon).total === 63 + 35 + 115 + 26 && r.salon.membres.every(m => m.parties === 1) && moi(r.salon).victoires === 1 && r.salon.membres.find(m => !m.moi).victoires === 0,
    "dernière case : toutes les grilles sont pleines, le plus grand total gagne (bonus de 35 compris)", r.salon);
  ok((await f("ym_lancer", T, J[P], 1, r.salon.partie.coup, "")).raison === "pas_de_partie" && (await f("ym_abandonner", T, J[S], 1)).salon.partie.gagnant === sP && (await etat("A", T)).membres.every(m => m.parties === 1), "la partie finie ne bouge plus, et n'est comptée qu'une fois");
  const bil = await f("m_messages", J.A, duo, null, null); ok(bil.messages.find(m => m.genre === "partie").bilan.n === 1 && bil.palmares[0].jeu === "yams" && bil.palmares[0].n === 1 && (await carte("A")).a_moi === false, "le résultat est dans la conversation", bil.palmares);
  const premier1 = (await admin(`select premier as r from public.ym_salons where code = '${T}'`))[0].r;
  const r1 = await f("ym_demarrer", T, J[S], 1), r2 = await f("ym_demarrer", T, J[P], 1);
  ok(r1.ok && r1.salon.partie.numero === 2 && r2.salon.partie.numero === 2 && r1.salon.partie.tour === 1 - premier1 && r1.salon.partie.coup === 0 && r1.salon.membres.every(m => m.total === 0 && m.joue && !m.auto && m.grille.every(x => x === -1)),
    "revanche : une seule partie démarre même si les deux la demandent ; grilles vides, l'autre joueur commence", r1.salon.partie);
  const Q2 = qui(await etat("A", T)), R2 = Q2 === "A" ? "B" : "A";
  await remplir(T, 0, [1, 2, 3, 4, 5, 6, 0, 0, 0, 0, 0, 0, Q2 === "A" ? -1 : 9]); await remplir(T, 1, [1, 2, 3, 4, 5, 6, 0, 0, 0, 0, 0, 0, Q2 === "B" ? -1 : 9]);
  await lancer(Q2, T); await poser(T, [1, 1, 2, 2, 3]); r = await noter(Q2, T, 12);
  ok(r.salon.partie.gagnant === -1 && r.salon.partie.fin === "grille" && r.salon.membres.every(m => m.parties === 2 && m.total === 30) && r.salon.membres.reduce((n, m) => n + m.victoires, 0) === 1, "égalité en tête : personne ne gagne (-1), la partie est comptée sans vainqueur", r.salon.partie);

  console.log("Table de trois ou quatre : départ, abandon");
  const U = (await f("ym_creer", J.A, "Alice", 259200, 4)).code; await f("ym_rejoindre", U, J.B, "Bob");
  ok((await etat("A", U)).partie === null && (await f("ym_demarrer", U, J.B, 0)).raison === "hote", "table de quatre, deux joueurs : la partie attend ; seul l'hôte peut la lancer sans attendre");
  await f("ym_rejoindre", U, J.C, "Chloé");
  r = await f("ym_demarrer", U, J.A, 0);
  ok(r.ok && r.salon.partie.numero === 1 && r.salon.membres.length === 3 && r.salon.membres.every(m => m.joue) && [0, 1, 2].includes(r.salon.partie.tour) && proche(r.salon.partie.reste_ms, 259200000, 5000) && (await f("ym_demarrer", U, J.A, 0)).salon.partie.numero === 1,
    "l'hôte lance à trois : partie tranquille, 3 jours par tour ; relancer ne recommence rien", r.salon.partie);
  ok((await f("ym_rejoindre", U, J.D, "David")).raison === "en_cours", "on ne s'assoit pas pendant une partie");
  const t0 = r.salon.partie.tour, ordreTours = [t0];
  for (let i = 0; i < 3; i++) { const k = CLE[(await etat("A", U)).partie.tour]; await lancer(k, U); r = await noter(k, U, i); ordreTours.push(r.salon.partie.tour); }
  ok(ordreTours.join() === [t0, (t0 + 1) % 3, (t0 + 2) % 3, t0].join(), "à trois, la main tourne dans l'ordre des sièges", ordreTours);
  const kAb = CLE[(t0 + 1) % 3];   // ce joueur abandonne alors que ce n'est pas son tour
  r = await f("ym_abandonner", U, J[kAb], 1);
  ok(r.ok && moi(r.salon).abandon && r.salon.partie.gagnant === null && r.salon.partie.tour === t0 && (await f("ym_abandonner", U, J[kAb], 2)).salon.partie.gagnant === null, "un joueur sur trois abandonne : la partie continue entre les deux autres");
  await lancer(CLE[t0], U); r = await noter(CLE[t0], U, 5);
  ok(r.salon.partie.tour === (t0 + 2) % 3 && (await f("ym_lancer", U, J[kAb], 1, r.salon.partie.coup, "")).raison === "pas_ton_tour", "celui qui a abandonné est sauté, et ne peut plus jouer");
  r = await f("ym_abandonner", U, J[CLE[(t0 + 2) % 3]], 1);
  ok(r.salon.partie.gagnant === t0 && r.salon.partie.fin === "abandon" && r.salon.membres.every(m => m.parties === 1) && r.salon.membres.find(m => m.siege === t0).victoires === 1, "abandon pendant son tour, il ne reste qu'un joueur : il gagne", r.salon.partie);
  ok((await f("ym_rejoindre", U, J.D, "David")).ok && (await etat("D", U)).partie.gagnant === t0 && (await etat("D", U)).membres.find(m => m.moi).joue === false, "entre deux parties, la quatrième place se prend ; le nouveau n'a pas joué la partie finie");
  r = await f("ym_demarrer", U, J.D, 1); ok(r.salon.partie.numero === 2 && r.salon.membres.length === 4 && r.salon.membres.every(m => m.joue && !m.abandon) && (await f("ym_rejoindre", U, J.D, "David")).deja, "n'importe quel joueur lance la suivante : tout le monde rejoue, à quatre");
  const V = (await f("ym_creer", J.A, "Alice", 30, 3)).code; await f("ym_rejoindre", V, J.B, "Bob"); const avantPlein = (await etat("A", V)).partie; await f("ym_rejoindre", V, J.C, "Chloé"); r = await etat("C", V);
  ok(avantPlein === null && r.partie.numero === 1 && r.delai === 30 && proche(r.partie.reste_ms, 30000), "table de trois en éclair : la partie commence toute seule à l'arrivée du troisième, 30 secondes par tour", r.partie);

  console.log("Invitation, blocage et droits");
  const I = (await f("ym_creer", J.A, "Alice", 259200, 3)).code;
  ok((await f("am_inviter", J.A, [await lien("A", "Chloé")], "yams", I)).envoyees === 1 && (await pouls("C")).invitations.some(i => i.jeu === "yams" && i.code === I) && (await f("am_inviter", J.C, [await lien("C", "Alice")], "yams", I)).raison === "salon", "inviter un ami depuis la table ; pas depuis une table où l'on n'est pas assis");
  const Q = (await f("p4_creer", J.A, "Alice", 0)).code, Dm = (await f("dm_creer", J.A, "Alice", 0)).code, Pc = (await f("pc_creer", J.A, "Alice", "facile")).code; await f("m_partie", J.A, duo, "couleur", Pc);
  ok((await f("am_inviter", J.A, [await lien("A", "Chloé")], "puissance", Q)).envoyees === 1 && (await f("am_inviter", J.A, [await lien("A", "Chloé")], "cartes", (await f("dc_creer", J.A, "Alice", "")).code)).envoyees === 1
    && (await f("am_inviter", J.A, [await lien("A", "Chloé")], "echecs", (await f("ec_creer", J.A, "Alice", 0, "duel")).code)).envoyees === 1 && (await f("am_inviter", J.A, [await lien("A", "Chloé")], "navale", (await f("bn_creer", J.A, "Alice", 0)).code)).envoyees === 1
    && (await f("am_inviter", J.A, [await lien("A", "Chloé")], "dames", Dm)).envoyees === 1 && (await f("am_inviter", J.A, [await lien("A", "Chloé")], "couleur", Pc)).envoyees === 1
    && (await f("m_messages", J.B, duo, null, null)).messages.filter(m => m.genre === "partie").pop().salon.format === "facile", "les autres jeux gardent leurs invitations et leur carte");
  const W = (await f("ym_creer", J.C, "Chloé", 60, 3)).code; await f("ym_rejoindre", W, J.A, "Alice"); await f("ym_rejoindre", W, J.B, "Bob");   // table de Chloé où Alice et Bob sont assis
  await f("am_bloquer", J.B, { lien: await lien("B", "Alice") });
  ok((await etat("A", T)).ouvert === false && (await etat("A", U)).ouvert === false && (await f("ym_demarrer", T, J.A, 2)).raison === "ferme" && (await f("ym_lancer", U, J.A, 2, 0, "")).raison === "ferme"
    && (await etat("A", I)).ouvert === true && (await etat("A", W)).ouvert === true && (await f("dm_etat", Dm, J.A)).ouvert === true, "bloquer ferme les tables d'Alice où Bob est assis ; pas la table qu'elle a créée seule, ni celle d'une amie commune, ni son duel de dames");
  ok((await f("ym_rejoindre", I, J.B, "Bob")).raison === "refuse", "et Bob ne peut plus s'asseoir à une table d'Alice");
  const interdit = async (q) => { try { await db.query(q); return false; } catch (e) { return /permission denied/.test(e.message); } };
  ok(await interdit("select * from public.ym_salons") && await interdit("select * from public.ym_membres") && await interdit("select public._ym_vue('A', 'B')") && await interdit("select public._ym_finir('A', 'grille')")
    && await interdit("select public._ym_des('{}', '')") && await interdit("select public._ym_points('{1,1,1,1,1}', 11)") && await interdit("select public._ym_total('{1}')") && await interdit("select public._ym_debut('A', 0)")
    && await interdit("select public._ym_suivant('A')") && await interdit("select public._ym_temps('A')") && await interdit("select public._ym_prevenir('A', 'B', true)"), "clé publique : ni les tables, ni les fonctions internes (on ne tire pas ses dés soi-même)");

  console.log("Fonctions partagées avec les autres jeux");
  const corps = (texte, nom) => (texte.match(new RegExp("create or replace function public\\." + nom + "\\([\\s\\S]*?\\nend \\$\\$;")) || [""])[0].split("\n");
  const avant = lire("2026-12-23_passe_couleur.sql"), apres = lire("2026-12-23_yams.sql"); let intactes = true; const ajouts = [];
  for (const nom of ["_conv_salon", "_conv_bilan", "am_inviter", "_amis_bloquer"]) { const a = corps(avant, nom), b = corps(apres, nom); let i = 0; if (a.length < 5) intactes = false;
    for (const l of b) { if (i < a.length && l === a[i]) i++; else ajouts.push(l); } if (i !== a.length) intactes = false; }
  ok(intactes && ajouts.every(l => !/p4_|bn_|dm_|pc_|echecs_|cartes_|chevaux_|bac_|defi_/.test(l)) && ajouts.filter(l => /ym_salons/.test(l)).length === 4 && ajouts.length === 10, "les quatre fonctions gardent, ligne pour ligne, les branches des autres jeux ; seules des lignes sur le yams s'ajoutent", ajouts.length);
  await db.exec("reset role");
  let refusPc = ""; try { await db.exec(lire("2026-12-23_passe_couleur.sql")); } catch (e) { refusPc = e.message; await db.exec("rollback").catch(() => {}); }
  ok(/yams/.test(refusPc) && /ne connaît pas/.test(refusPc), "rejouer le fichier de Passe-couleur après celui-ci s'arrête : il effacerait le yams", refusPc);
  await db.exec("alter table public.amis_invitations drop constraint amis_invitations_jeu_check; alter table public.amis_invitations add constraint amis_invitations_jeu_check check (jeu in ('chevaux', 'bac', 'defi', 'puissance', 'cartes', 'echecs', 'navale', 'dames', 'couleur', 'yams', 'tarot'))");
  let refus = ""; try { await db.exec(lire("2026-12-23_yams.sql")); } catch (e) { refus = e.message; await db.exec("rollback").catch(() => {}); }
  ok(/tarot/.test(refus) && /ne connaît pas/.test(refus), "la base connaît un jeu de plus : ce fichier s'arrête au lieu de l'effacer", refus);
  const def = (await db.query("select pg_get_constraintdef(oid) as r from pg_constraint where conname = 'amis_invitations_jeu_check'")).rows[0].r;
  ok(/tarot/.test(def) && /yams/.test(def) && /couleur/.test(def), "et rien n'a changé dans la base", def);
  await db.close(); console.log(`\n${total - echecs}/${total} vérifications réussies`); process.exit(echecs ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
