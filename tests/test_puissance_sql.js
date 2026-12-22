// PUISSANCE 4 entre amis : les vraies fonctions SQL (sql/2026-12-22_puissance4.sql) sur un Postgres en mémoire.
// Règles (comparées au moteur du navigateur), tours, revanche, chrono, conversation, blocage, droits.
// Prérequis : npm install --no-save @electric-sql/pglite (dans tests/ ou via NODE_PATH), puis node tests/test_puissance_sql.js
const fs = require("fs"), path = require("path");
let echecs = 0, total = 0;
const ok = (c, m, d) => { total++; console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
global.window = {}; require("../puissance4.js"); const P4 = window.QuotidienPuissance; delete global.window;   // sinon Postgres se croit dans une page
(async () => {
  let PGlite;
  try { ({ PGlite } = require("@electric-sql/pglite")); }
  catch (e) { console.log("Postgres en mémoire absent : npm install --no-save @electric-sql/pglite (dans tests/), puis relancer."); process.exit(2); }
  const db = new PGlite(), lire = (f) => fs.readFileSync(path.join(__dirname, "..", "sql", f), "utf8");
  await db.exec("create role anon; create role authenticated;");
  for (const f of ["2026-12-21_amis_petits_chevaux.sql", "2026-12-22_conversations.sql", "2026-12-22_puissance4.sql", "2026-12-22_puissance4.sql"]) await db.exec(lire(f));
  ok(true, "le fichier SQL s'installe après ceux des amis et des conversations, et se rejoue tel quel");
  const un = async (q, p) => (await db.query(q, p)).rows[0].r, admin = async (q) => { await db.exec("reset role"); const r = await db.query(q); await db.exec("set role anon"); return r.rows; };
  const f = (nom, ...a) => un(`select public.${nom}(${a.map((_, i) => "$" + (i + 1)).join(",")}) as r`, a);

  console.log("Règles : le serveur et le navigateur sont d'accord");
  const parties = [];
  for (let n = 0; n < 700; n++) { let c = ""; for (;;) { parties.push(c); const e = P4.lire(c); if (e.gagnant !== null) break; const l = [0, 1, 2, 3, 4, 5, 6].filter(x => P4.jouable(c, x)); c += l[Math.floor(Math.random() * l.length)]; } }
  // Parties nulles : rares au hasard, donc fabriquées en évitant tout alignement.
  let nulles = 0; for (let n = 0; n < 20000 && nulles < 15; n++) { let c = ""; for (;;) { const e = P4.lire(c); if (e.gagnant === "nul") { parties.push(c); nulles++; break; } const l = [0, 1, 2, 3, 4, 5, 6].filter(x => P4.jouable(c, x) && [null, "nul"].includes(P4.lire(c + x).gagnant)); if (!l.length) break; c += l[Math.floor(Math.random() * l.length)]; } }
  const issues = (await db.query("select array_agg(public._p4_issue(c) order by n) as r from unnest($1::text[]) with ordinality as x(c, n)", [parties])).rows[0].r;
  const faux = parties.filter((c, i) => { const g = P4.lire(c).gagnant; return issues[i] !== (g === "nul" ? 2 : g); });
  ok(!faux.length && nulles > 0, `${parties.length} positions lues pareil des deux côtés, dont ${nulles} parties nulles`, faux.slice(0, 3));
  ok(await un("select public._p4_issue('0000000') as r") === -1 && await un("select public._p4_issue('37') as r") === -1 && await un("select public._p4_issue('3x') as r") === -1, "colonne pleine ou inexistante : coup refusé");

  await db.exec("set role anon");
  const J = { A: "appareil-alice", B: "appareil-bob-1", C: "appareil-chloe" }, code = {};
  for (const [k, n] of [["A", "Alice"], ["B", "Bob"], ["C", "Chloé"]]) code[k] = (await f("am_profil", J[k], n)).code;
  for (const [x, y] of [["A", "B"], ["A", "C"]]) { await f("am_ajouter", J[x], code[y]); await f("am_ajouter", J[y], code[x]); }
  const pouls = (k) => f("am_pouls", J[k], "amis", true), lien = async (k, n) => (await pouls(k)).amis.find(x => x.pseudo === n).lien, etat = (k, c) => f("p4_etat", c, J[k]);
  const jouer = async (k, c, col) => { const p = (await etat(k, c)).partie; return f("p4_jouer", c, J[k], p.numero, p.coups.length, col); };
  const camps = async (c) => (await etat("A", c)).partie.mon_camp === 0 ? ["A", "B"] : ["B", "A"];

  console.log("Un duel dans la conversation");
  const duo = (await f("m_ouvrir", J.A, [await lien("A", "Bob")], "")).id;
  const D = (await f("p4_creer", J.A, "Alice", 0)).code;
  ok(/^[A-Z0-9]{6}$/.test(D) && (await f("m_partie", J.A, duo, "puissance", D)).envoyees === 1, "Alice crée un duel et le pose dans la conversation : Bob est invité");
  const inv = (await pouls("B")).invitations[0]; ok(inv && inv.jeu === "puissance" && inv.code === D, "Bob voit l'invitation", inv);
  let carte = (await f("m_messages", J.B, duo, null, null)).messages.find(m => m.genre === "partie");
  ok(carte.salon.ouvert && carte.salon.nb === 1 && !carte.salon.membre && carte.salon.a_moi === false && carte.salon.duree === 0, "la carte : une place libre", carte.salon);
  ok((await etat("A", D)).partie === null && (await jouer("A", D, 3).catch(() => ({ raison: "rien" }))).raison === "rien", "pas de partie tant qu'Alice est seule");
  ok((await f("p4_rejoindre", D, J.B, "alice")).raison === "pseudo_pris" && (await f("p4_rejoindre", D, J.B, "Bob")).ok && (await f("p4_rejoindre", D, J.B, "Bob")).deja && (await f("p4_rejoindre", D, J.C, "Chloé")).raison === "complet" && (await f("p4_rejoindre", "ZZZZZZ", J.C, "Chloé")).raison === "inconnu", "Bob rejoint ; une troisième personne ne peut pas");
  const [X, Y] = await camps(D), eB = await etat("B", D);
  ok(eB.partie.numero === 1 && eB.partie.restes === null && eB.membres.length === 2 && !(await pouls("B")).invitations.length, "la partie commence toute seule ; l'invitation de Bob est réglée", eB);
  ok((await etat("C", D)).partie === null && (await etat("C", D)).membre === false && !/appareil/.test(JSON.stringify(eB)), "la partie reste privée ; aucun identifiant d'appareil ne sort");
  ok((await f("p4_jouer", D, J[Y], 1, 0, 3)).raison === "pas_ton_tour" && (await f("p4_jouer", D, J.C, 1, 0, 3)).raison === "pas_membre" && (await f("p4_jouer", D, J[X], 1, 0, 7)).raison === "colonne" && (await f("p4_jouer", D, J[X], 1, 0, null)).raison === "colonne", "hors de son tour, étranger ou colonne impossible : refusé");
  const c1 = await f("p4_jouer", D, J[X], 1, 0, 3), c2 = await f("p4_jouer", D, J[X], 1, 0, 3);
  ok(c1.ok && c1.salon.partie.coups === "3" && c2.raison === "retard" && c2.salon.partie.coups === "3", "le même coup envoyé deux fois n'est joué qu'une fois", [c1, c2]);
  carte = async (k) => (await f("m_messages", J[k], duo, null, null)).messages.find(m => m.genre === "partie").salon;
  ok((await carte(Y)).a_moi === true && (await carte(X)).a_moi === false, "la carte dit à qui de jouer");
  await admin("update public.p4_membres set vu_le = now() - interval '1 minute'"); await f("p4_jouer", D, J[Y], 1, 1, 0);
  ok((await pouls(X)).invitations.some(i => i.jeu === "puissance" && i.code === D), "l'autre a quitté l'écran : le bandeau le prévient que c'est à lui");
  await etat(X, D); ok(!(await pouls(X)).invitations.length, "il revient : le bandeau disparaît");
  for (const [k, c] of [[X, 3], [Y, 0], [X, 3], [Y, 0]]) await jouer(k, D, c);
  const fin = (await jouer(X, D, 3)).salon;
  ok(fin.partie.gagnant === 0 && fin.partie.fin === null && fin.membres.find(m => m.moi).victoires === 1 && fin.membres.every(m => m.parties === 1), "quatre alignés : gagné, scores à jour", fin);
  ok((await jouer(Y, D, 0)).raison === "pas_de_partie", "la partie finie ne se joue plus");
  const bil = (await f("m_messages", J.A, duo, null, null)); ok(bil.messages.find(m => m.genre === "partie").bilan.n === 1 && bil.palmares[0].jeu === "puissance" && bil.palmares[0].scores[0].v === 1, "le résultat est dans la conversation", bil.palmares);
  const r1 = await f("p4_rejouer", D, J.A, 1), r2 = await f("p4_rejouer", D, J.B, 1);
  ok(r1.salon.partie.numero === 2 && r2.salon.partie.numero === 2 && (await camps(D))[0] === Y, "revanche demandée par les deux : une seule partie, l'autre commence");
  ok((await f("p4_abandonner", D, J.A, 1)).salon.partie.gagnant === null, "un abandon en retard d'une partie ne compte pas");
  const ab = (await f("p4_abandonner", D, J.A, 2)).salon.partie; ok(ab.fin === "abandon" && ab.gagnant === 1 - ab.mon_camp, "abandonner donne la partie à l'autre", ab);

  console.log("Avec un chrono");
  ok((await f("p4_creer", J.A, "Alice", 45)).raison === "duree", "durée libre refusée : sans chrono, 1, 3, 5 ou 10 minutes");
  const T = (await f("p4_creer", J.A, "Alice", 300)).code; await f("p4_rejoindre", T, J.B, "Bob");
  const recule = (s) => admin(`update public.p4_salons set tour_depuis = tour_depuis - interval '${s} seconds' where code = '${T}'`), proche = (a, b) => Math.abs(a - b) < 1500;
  let [U, V] = await camps(T), p = (await etat("A", T)).partie;
  ok(p.restes.join() === "300000,300000" && !p.tourne, "5 minutes chacun, chrono arrêté au départ", p);
  p = (await jouer(U, T, 3)).salon.partie; ok(!p.tourne, "après un seul coup, il ne tourne pas encore");
  p = (await jouer(V, T, 3)).salon.partie; ok(p.tourne, "chacun a joué une fois : il part");
  await recule(100); p = (await etat("A", T)).partie; ok(proche(p.restes[0], 200000) && p.restes[1] === 300000, "seul le temps de celui qui réfléchit descend", p);
  p = (await jouer(U, T, 2)).salon.partie; ok(proche(p.restes[0], 200000) && proche(p.restes[1], 300000), "son coup joué, son temps est gardé");
  await recule(40); await jouer(V, T, 2); await recule(201);
  const tard = await f("p4_jouer", T, J[U], 1, 4, 0);
  ok(tard.raison === "pas_de_partie" && tard.salon.partie.fin === "temps" && tard.salon.partie.gagnant === 1 && tard.salon.partie.restes[0] === 0 && proche(tard.salon.partie.restes[1], 260000), "temps écoulé : le coup arrive trop tard, l'autre gagne", tard);
  await etat("A", T); const e = await etat("B", T); ok(e.membres.every(m => m.parties === 1) && e.membres.reduce((n, m) => n + m.victoires, 0) === 1, "la défaite au temps n'est comptée qu'une fois");
  p = (await f("p4_rejouer", T, J.B, 1)).salon.partie; ok(p.restes.join() === "300000,300000" && !p.tourne && p.fin === null, "revanche : les deux chronos repartent de 5 minutes");

  console.log("Blocage et droits");
  await f("am_bloquer", J.B, { lien: await lien("B", "Alice") });
  ok((await etat("A", D)).ouvert === false && (await etat("A", T)).ouvert === false && (await f("p4_rejouer", D, J.A, 2)).raison === "ferme", "bloquer ferme les duels entre les deux");
  const E = (await f("p4_creer", J.A, "Alice", 0)).code; ok((await f("p4_rejoindre", E, J.B, "Bob")).raison === "refuse", "et on ne peut plus se rejoindre");
  const interdit = async (q) => { try { await db.query(q); return false; } catch (e) { return /permission denied/.test(e.message); } };
  ok(await interdit("select * from public.p4_salons") && await interdit("select * from public.p4_membres") && await interdit("select public._p4_vue('A', 'B')") && await interdit("select public._p4_finir('A', 1, null)") && await interdit("select public._p4_temps('A')"), "clé publique : ni les tables, ni les fonctions internes");
  await db.close(); console.log(`\n${total - echecs}/${total} vérifications réussies`); process.exit(echecs ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
