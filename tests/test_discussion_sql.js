// DISCUSSION PENDANT UNE PARTIE : la vraie fonction SQL (sql/2026-12-23_discussion_en_partie.sql) sur un Postgres en mémoire.
// Elle retrouve la conversation où la carte d'un salon est posée, pour un membre seulement, sans rien écrire ni rien
// marquer comme lu ; le fichier n'ajoute qu'un index et une fonction, et ne change aucune fonction existante.
// Prérequis : npm install --no-save @electric-sql/pglite (dans tests/ ou via NODE_PATH), puis node tests/test_discussion_sql.js
const fs = require("fs"), path = require("path");
let echecs = 0, total = 0;
const ok = (c, m, d) => { total++; console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
(async () => {
  let PGlite;
  try { ({ PGlite } = require("@electric-sql/pglite")); }
  catch (e) { console.log("Postgres en mémoire absent : npm install --no-save @electric-sql/pglite (dans tests/), puis relancer."); process.exit(2); }
  const db = new PGlite(), lire = (f) => fs.readFileSync(path.join(__dirname, "..", "sql", f), "utf8");
  await db.exec("create role anon; create role authenticated;");
  for (const f of ["2026-12-21_amis_petits_chevaux.sql", "2026-12-22_conversations.sql", "2026-12-22_parties_abandonnees.sql", "2026-12-22_puissance4.sql", "2026-12-22_derniere_carte.sql",
    "2026-12-22_echecs.sql", "2026-12-22_bataille_navale.sql", "2026-12-23_dames.sql", "2026-12-23_passe_couleur.sql", "2026-12-23_yams.sql", "2026-12-23_szpaki.sql"]) await db.exec(lire(f));
  await db.exec("create table if not exists public.bac_salons (code text, expire_le timestamptz); create table if not exists public.bac_membres (salon text, joueur text); create table if not exists public.defi_groupes (code text, expire_le timestamptz); create table if not exists public.defi_membres (groupe text, joueur text);");
  const empreinte = async () => (await db.query("select string_agg(p.proname || ':' || md5(p.prosrc), ',' order by p.proname, p.oid) as r from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname <> 'm_de_partie'")).rows[0].r;
  const avant = await empreinte();
  await db.exec(lire("2026-12-23_discussion_en_partie.sql")); await db.exec(lire("2026-12-23_discussion_en_partie.sql"));
  ok(true, "le fichier SQL s'installe après ceux des conversations et des jeux, et se rejoue tel quel");
  ok(await empreinte() === avant, "aucune fonction existante n'est modifiée : le fichier n'ajoute que m_de_partie");
  const un = async (q, p) => (await db.query(q, p)).rows[0].r, admin = async (q) => { await db.exec("reset role"); const r = await db.query(q); await db.exec("set role anon"); return r.rows; };
  const f = (nom, ...a) => un(`select public.${nom}(${a.map((_, i) => "$" + (i + 1)).join(",")}) as r`, a);
  await db.exec("set role anon");
  const J = { A: "appareil-alice", B: "appareil-bob-1", C: "appareil-chloe", D: "appareil-david" }, code = {};
  for (const [k, n] of [["A", "Alice"], ["B", "Bob"], ["C", "Chloé"], ["D", "David"]]) code[k] = (await f("am_profil", J[k], n)).code;
  const amis = async (x, y) => { await f("am_ajouter", J[x], code[y]); await f("am_ajouter", J[y], code[x]); };
  await amis("A", "B"); await amis("A", "C"); await amis("B", "C");
  const lien = async (k, n) => (await f("am_pouls", J[k], "amis", true)).amis.find(x => x.pseudo === n).lien;

  console.log("La conversation d'une partie");
  const duo = (await f("m_ouvrir", J.A, [await lien("A", "Bob")], "")).id, groupe = (await f("m_ouvrir", J.A, [await lien("A", "Bob"), await lien("A", "Chloé")], "Trio")).id;
  const p4 = (await f("p4_creer", J.A, "Alice", 0)).code;
  ok((await f("m_de_partie", J.A, "puissance", p4)).id === null && (await f("m_de_partie", J.A, "puissance", p4)).ok === true, "un duel sans carte : aucune conversation (id null), sans erreur");
  ok((await f("m_partie", J.A, duo, "puissance", p4)).ok, "Alice pose la carte du duel dans sa conversation avec Bob");
  const rA = await f("m_de_partie", J.A, "puissance", p4), rB = await f("m_de_partie", J.B, "puissance", p4);
  ok(rA.id === duo && rB.id === duo, "Alice et Bob retrouvent tous les deux leur conversation à partir du duel", [rA, rB]);
  ok((await f("m_de_partie", J.C, "puissance", p4)).id === null && (await f("m_de_partie", J.D, "puissance", p4)).id === null && (await f("m_de_partie", "inconnu", "puissance", p4)).id === null, "Chloé (amie, hors de la conversation), David et un appareil inconnu : rien");
  ok((await f("m_de_partie", J.B, "puissance", ` ${p4.toLowerCase().slice(0, 3)}-${p4.toLowerCase().slice(3)} `)).id === duo, "le code est nettoyé comme partout ailleurs (minuscules, espaces, tiret)");
  ok((await f("m_de_partie", J.B, "dames", p4)).id === null && (await f("m_de_partie", J.B, "puissance", "ZZZZZZ")).id === null && (await f("m_de_partie", J.B, null, null)).id === null, "autre jeu, autre code ou rien : aucune conversation");
  ok(JSON.stringify(Object.keys(rB).sort()) === '["id","ok"]' && !/appareil/.test(JSON.stringify(rB)), "la réponse ne contient que le numéro de la conversation : ni message ni identifiant");
  ok((await f("am_pouls", J.B, "amis", true)).non_lus === 1, "demander la conversation ne marque rien comme lu (la carte reste non lue chez Bob)");

  console.log("Plusieurs conversations, départs");
  const ym = (await f("ym_creer", J.A, "Alice", 60, 3)).code; await f("m_partie", J.A, groupe, "yams", ym);
  ok((await f("m_de_partie", J.C, "yams", ym)).id === groupe && (await f("m_de_partie", J.B, "yams", ym)).id === groupe && (await f("m_de_partie", J.B, "puissance", p4)).id === duo, "une table posée dans le groupe : ses trois membres retrouvent le groupe, le duel reste dans la conversation à deux");
  await f("m_partie", J.A, groupe, "puissance", p4);
  ok((await f("m_de_partie", J.A, "puissance", p4)).id === groupe && (await f("m_de_partie", J.C, "puissance", p4)).id === groupe, "la même partie posée dans deux conversations : la carte la plus récente l'emporte");
  await f("m_quitter", J.B, groupe);
  ok((await f("m_de_partie", J.B, "puissance", p4)).id === duo && (await f("m_de_partie", J.B, "yams", ym)).id === null, "Bob quitte le groupe : il ne retrouve plus que sa conversation à deux");
  await f("m_quitter", J.B, duo);
  ok((await f("m_de_partie", J.B, "puissance", p4)).id === duo, "conversation à deux effacée chez Bob : il peut toujours y écrire pendant la partie");

  console.log("Droits");
  const droits = await admin("select has_function_privilege('anon', 'public.m_de_partie(text, text, text)', 'execute') as a, has_function_privilege('authenticated', 'public.m_de_partie(text, text, text)', 'execute') as b, has_table_privilege('anon', 'public.conv_messages', 'select') as c");
  ok(droits[0].a === true && droits[0].b === false && droits[0].c === false, "appelable avec la clé publique seulement ; la table des messages reste illisible", droits[0]);
  const plan = await admin("select indexdef from pg_indexes where schemaname = 'public' and indexname = 'conv_messages_partie'");
  ok(plan.length === 1 && /\(jeu, code\)/.test(plan[0].indexdef) && /partie/.test(plan[0].indexdef), "l'index des cartes de partie existe", plan);
  console.log(echecs ? `\nDiscussion en partie (SQL) : ${echecs} échec(s) sur ${total}.` : `\nDiscussion en partie (SQL) : les ${total} vérifications passent.`);
  process.exit(echecs ? 1 : 0);
})();
