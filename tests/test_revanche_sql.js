// REVANCHE ACCEPTÉE : les vraies fonctions SQL (sql/2026-12-24_revanche_acceptee.sql) sur un Postgres en mémoire, posées
// par-dessus celles des huit jeux. Une partie finie ne repart que si tout le monde dit oui ; un refus l'arrête.
// Prérequis : npm install --no-save @electric-sql/pglite (dans tests/ ou via NODE_PATH), puis node tests/test_revanche_sql.js
const fs = require("fs"), path = require("path");
let echecs = 0, total = 0;
const ok = (c, m, d) => { total++; console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
(async () => {
  let PGlite;
  try { ({ PGlite } = require("@electric-sql/pglite")); }
  catch (e) { console.log("Postgres en mémoire absent : npm install --no-save @electric-sql/pglite (dans tests/), puis relancer."); process.exit(2); }
  const db = new PGlite(), lire = (f) => fs.readFileSync(path.join(__dirname, "..", "sql", f), "utf8");
  await db.exec("create role anon; create role authenticated; alter default privileges in schema public grant execute on functions to anon;");   // comme sur Supabase
  const RV = "2026-12-24_revanche_acceptee.sql", P4 = "2026-12-22_puissance4.sql";
  for (const f of ["2026-12-21_amis_petits_chevaux.sql", "2026-12-22_conversations.sql", "2026-12-22_parties_abandonnees.sql", P4, "2026-12-22_derniere_carte.sql", "2026-12-22_echecs.sql", "2026-12-22_bataille_navale.sql",
    "2026-12-23_dames.sql", "2026-12-23_passe_couleur.sql", "2026-12-23_yams.sql", "2026-12-23_szpaki.sql", "2026-12-23_bataille.sql", RV, RV, "2026-12-23_bataille.sql", RV]) await db.exec(lire(f));
  await db.exec("create table if not exists public.bac_salons (code text, expire_le timestamptz); create table if not exists public.bac_membres (salon text, joueur text); create table if not exists public.defi_groupes (code text, expire_le timestamptz); create table if not exists public.defi_membres (groupe text, joueur text);");
  ok(true, "le fichier s'installe après les huit jeux, se rejoue, et se rejoue encore après une réinstallation du puissance 4");
  const un = async (q, p) => (await db.query(q, p)).rows[0].r, admin = async (q) => { await db.exec("reset role"); const r = await db.query(q); await db.exec("set role anon"); return r.rows; };
  const f = (nom, ...a) => un(`select public.${nom}(${a.map((_, i) => "$" + (i + 1)).join(",")}) as r`, a);
  await db.exec("set role anon");
  const J = { A: "appareil-alice", B: "appareil-bob-1", C: "appareil-chloe" }, NOM = { A: "Alice", B: "Bob", C: "Chloé" }, amis = {};
  for (const k in J) amis[k] = (await f("am_profil", J[k], NOM[k])).code;
  for (const [x, y] of [["A", "B"], ["A", "C"], ["B", "C"]]) { await f("am_ajouter", J[x], amis[y]); await f("am_ajouter", J[y], amis[x]); }
  const absent = (t, k) => admin(`update public.${t} set vu_le = now() - interval '1 minute' where joueur = '${J[k]}'`);

  // Chaque duel : créer, rejoindre, finir (en base), puis proposer / refuser / accepter.
  const DUELS = {
    puissance: { p: "p4", creer: () => f("p4_creer", J.A, "Alice", 0), fin: (c) => admin(`update public.p4_salons set gagnant = 0 where code = '${c}'`), numero: (e) => e.partie.numero, membres: "p4_membres" },
    navale: { p: "bn", creer: () => f("bn_creer", J.A, "Alice", 0), fin: (c) => admin(`update public.bn_salons set gagnant = 0 where code = '${c}'`), numero: (e) => e.partie.numero, membres: "bn_membres" },
    dames: { p: "dm", creer: () => f("dm_creer", J.A, "Alice", 0), fin: (c) => admin(`update public.dm_salons set gagnant = 0 where code = '${c}'`), numero: (e) => e.partie.numero, membres: "dm_membres" },
    echecs: { p: "ec", creer: () => f("ec_creer", J.A, "Alice", 0, "duel"), fin: (c) => admin(`update public.echecs_parties set gagnant = 0 where salon = '${c}'`), numero: (e) => e.partie.id, membres: "echecs_membres" },
  };
  for (const [jeu, D] of Object.entries(DUELS)) {
    console.log("Duel : " + jeu);
    const c = (await D.creer()).code, etat = (k) => D.p === "ec" ? f("ec_etat", c, J[k], null) : f(D.p + "_etat", c, J[k]);
    await f(D.p + "_rejoindre", c, J.B, "Bob");
    let e = await etat("A"); const n = D.numero(e), rejouer = (k) => f(D.p + "_rejouer", c, J[k], n), rep = (k, oui) => f("rv_repondre", jeu, c, J[k], n, oui, null);
    ok(e.revanche === null && (await rejouer("A")).ok && D.numero(await etat("A")) === n, "partie en cours : pas de revanche possible, rien ne bouge");
    await D.fin(c);
    let r = await rejouer("A"); e = await etat("B");
    ok(r.ok && !r.lancee && D.numero(r.salon) === n && r.salon.revanche.moi && r.salon.revanche.attend[0] === "Bob" && D.numero(e) === n && !e.revanche.moi && e.revanche.qui[0] === "Alice", "Alice propose (par l'ancien nom de la fonction) : la partie ne repart PAS, Bob voit la proposition", [r, e.revanche]);
    ok(!(await rejouer("A")).lancee && D.numero(await etat("A")) === n, "Alice insiste : toujours pas de partie sans Bob");
    r = await rep("B", false); e = await etat("A");
    ok(r.ok && e.revanche.refus === "Bob" && !e.revanche.refus_moi && !e.revanche.moi && r.salon.revanche.refus_moi && D.numero(e) === n, "Bob refuse : Alice voit que Bob s'arrête là, pas de partie", e.revanche);
    await rep("B", true); e = await etat("A");
    ok(e.revanche.refus === null && e.revanche.qui[0] === "Bob" && D.numero(e) === n, "Bob change d'avis et propose à son tour : c'est à Alice de répondre");
    await rep("B", false); e = await etat("A");
    ok(e.revanche.qui.length === 0 && e.revanche.refus === null, "Bob retire sa proposition : ce n'est pas un refus");
    await absent(D.membres, "B"); await admin("delete from public.amis_invitations"); r = await rep("A", true);
    ok(!r.lancee && (await f("am_pouls", J.B, "amis", true)).invitations.some(i => i.jeu === jeu && i.code === c), "Bob est parti : pas de partie, mais il reçoit une invitation");
    r = await rep("B", true);
    ok(r.ok && r.lancee && D.numero(r.salon) !== n && r.salon.revanche === null && (await etat("A")).revanche === null, "Bob revient et accepte : la partie part, une seule fois", r);
    const n2 = D.numero(r.salon);
    ok((await rep("A", true)).lancee === false && (await rep("B", false)).ok && D.numero(await etat("A")) === n2 && (await etat("A")).revanche === null, "réponses en retard (ancienne partie) : ignorées");
    ok((await f("rv_repondre", jeu, c, J.C, n2, true, null)).raison === "pas_membre", "quelqu'un d'extérieur ne peut pas répondre");
  }

  for (const [jeu, p, creer, fin, t] of [["yams", "ym", () => f("ym_creer", J.A, "Alice", 60, 3), "ym", "ym_membres"], ["szpaki", "sz", () => f("sz_creer", J.A, "Alice", 60, 3, 11), "sz", "sz_membres"], ["bataille", "bt", () => f("bt_creer", J.A, "Alice", 32, 3), "bt", "bt_membres"]]) {
    console.log("À trois : " + jeu);
    const cr = await creer(), c = cr.code; if (!c) { ok(false, "création", cr); continue; }
    for (const k of ["B", "C"]) await f(p + "_rejoindre", c, J[k], NOM[k]);
    const etat = (k) => f(p + "_etat", c, J[k]);
    let r = await f(p + "_demarrer", c, J.A, 0); ok(r.ok && r.salon.partie.numero === 1, "la première partie : l'hôte lance, comme avant", r);
    await admin(`update public.${p}_salons set gagnant = 0 where code = '${c}'`);
    for (const k of ["A", "B", "C"]) await etat(k);
    await f(p + "_demarrer", c, J.B, 1); r = await f(p + "_demarrer", c, J.A, 1);
    ok(!r.lancee && r.salon.partie.numero === 1 && r.salon.revanche.qui.join() === "Bob,Alice" && r.salon.revanche.attend.join() === "Chloé", "deux sur trois d'accord, la troisième est là : on l'attend", r.salon.revanche);
    await absent(t, "C"); let e = (await f("rv_repondre", jeu, c, J.A, 1, false, null)).salon; ok(e.revanche.qui.join() === "Bob", "Alice se retire");
    await absent(t, "C"); r = await f(p + "_demarrer", c, J.A, 1);
    ok(r.lancee && r.salon.partie.numero === 2, "la troisième est partie : les deux autres d'accord, ça part", r);
  }

  for (const [jeu, p, table, lancer, champ] of [["chevaux", "c", "chevaux", (c, tot) => f("c_lancer", c, J.A, tot, 2, ["Zoé", "Léo"]), "gagnant"], ["cartes", "dc", "cartes", (c, tot) => f("dc_lancer", c, J.A, tot, { main: 5, manches: 2 }, ["Zoé", "Léo"]), "champion"]]) {
    console.log("Table avec robots : " + jeu);
    const c = (await f(p + "_creer", J.A, "Alice", "Table")).code, etat = (k) => jeu === "cartes" ? f("dc_etat", c, J[k], 0) : f("c_etat", c, J[k]), num = (e) => e.partie.numero;
    const finir = () => admin(`update public.${table}_salons set etat = jsonb_set(jsonb_set(etat, '{${champ}}', '0'), '{gagnant}', '0'), finie_le = now() where code = '${c}'`);
    let r = await lancer(c, 3); ok(r.ok && num(await etat("A")) === 1, "première partie : l'hôte lance directement", r);
    await finir(); r = await lancer(c, 3); ok(r.ok && num(await etat("A")) === 2, "seul contre des robots : la revanche part aussitôt", r);
    await f(p + "_rejoindre", c, J.B, "Bob"); await finir(); await etat("B"); r = await lancer(c, 4); let e = await etat("B");
    ok(r.ok && num(e) === 2 && e.revanche.qui[0] === "Alice" && !e.revanche.moi, "Bob est entré : l'hôte propose, rien ne part sans Bob", e.revanche);
    r = await f("rv_repondre", jeu, c, J.B, 2, true, { total: 2, regles: {} }); e = await etat("B");
    ok(r.lancee && num(e) === 3 && e.partie.sieges.length === 4 && e.partie.sieges.filter(s => s.bot).length === 2, "Bob accepte : la partie part avec les réglages de l'hôte (pas les siens)", e.partie.sieges);
    await finir(); await etat("A"); r = await f("rv_repondre", jeu, c, J.B, 3, true, null); e = await etat("A"); ok(!r.lancee && e.revanche.qui[0] === "Bob", "un invité peut proposer aussi");
    r = await f("rv_repondre", jeu, c, J.A, 3, true, null); e = await etat("A"); ok(r.lancee && num(e) === 4 && e.partie.sieges.length === 4 && (jeu !== "cartes" || e.partie.etat.regles.main === 5), "l'hôte accepte sans rien changer : mêmes réglages que la partie d'avant", e.partie);
    ok((await lancer(c, 3)).raison === "en_cours", "pas de nouvelle partie pendant une partie");
    await finir(); await etat("A"); await etat("B"); await lancer(c, 4); r = await f("rv_repondre", jeu, c, J.B, 4, true, null); ok(r.lancee, "encore une"); await finir(); await etat("A"); await etat("B");
    await f("rv_repondre", jeu, c, J.B, 5, true, null); r = await f("rv_repondre", jeu, c, J.A, 5, true, { total: "x", nb: "x", regles: 3 }); ok(r.ok === false || r.lancee, "réglages absurdes : aucune erreur brute", r);
  }

  console.log("Droits");
  const refuse = async (q) => { try { await db.query(q); return false; } catch (e) { return /permission denied/.test(e.message); } };
  ok(await refuse("select * from public.revanches"), "la table des revanches est illisible");
  const internes = ["_p4_relancer('A','b',1)", "_bn_relancer('A','b',1)", "_dm_relancer('A','b',1)", "_ec_relancer('A','b',1)", "_ym_relancer('A','b',1)", "_sz_relancer('A','b',1)", "_ch_relancer('A','b',1,1,'[]')", "_dc_relancer('A','b',1,'{}','[]')",
    "_p4_vue('A','b')", "_p4_vue_sans_rv('A','b')", "_dc_vue_salon('A','b',0)", "_dc_vue_salon_sans_rv('A','b',0)", "_rv_salon('puissance','A')", "_rv_vue('puissance','A','b')", "_rv_etat('puissance','A','b')", "_ch_vue('A','b')", "_ec_vue('A','b',1)"], ouvertes = [];
  for (const q of internes) if (!await refuse("select public." + q)) ouvertes.push(q);
  ok(!ouvertes.length, "impossible de relancer une partie sans passer par l'accord", ouvertes);
  ok((await f("rv_repondre", "nimporte", "AAAAAA", J.A, 1, true, null)).ok === false && (await f("rv_repondre", null, null, null, null, null, null)).ok === false, "demandes absurdes : refusées proprement");
  console.log(`\n${total - echecs}/${total} vérifications réussies`); process.exit(echecs ? 1 : 0);
})().catch(e => { console.log("ERREUR", e); process.exit(1); });
