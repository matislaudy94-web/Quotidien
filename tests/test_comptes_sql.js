// COMPTES : les vraies fonctions SQL (sql/2026-12-25_comptes.sql) sur un Postgres en mémoire, avec pgcrypto.
// Prérequis : npm install --no-save @electric-sql/pglite (dans tests/ ou via NODE_PATH), puis node tests/test_comptes_sql.js
const fs = require("fs"), path = require("path");
let echecs = 0, total = 0;
const ok = (c, m, d) => { total++; console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
(async () => {
  let PGlite, pgcrypto;
  try { ({ PGlite } = require("@electric-sql/pglite")); ({ pgcrypto } = require("@electric-sql/pglite/contrib/pgcrypto")); }
  catch (e) { console.log("Postgres en mémoire absent : npm install --no-save @electric-sql/pglite (dans tests/), puis relancer."); process.exit(2); }
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec("create role anon; create role authenticated; create schema extensions; create extension pgcrypto schema extensions; grant usage on schema extensions to public; alter default privileges in schema public grant execute on functions to anon; alter default privileges in schema public grant all on tables to anon;");   // comme sur Supabase
  const sql = fs.readFileSync(path.join(__dirname, "..", "sql", "2026-12-25_comptes.sql"), "utf8"); await db.exec(sql); await db.exec(sql); ok(true, "le fichier s'installe et se rejoue");
  await db.exec("set role anon");
  const f = async (nom, ...a) => (await db.query(`select public.${nom}(${a.map((_, i) => "$" + (i + 1)).join(",")}) as r`, a)).rows[0].r, admin = async (q) => { await db.exec("reset role"); const r = await db.query(q); await db.exec("set role anon"); return r.rows; };
  const refuse = async (q) => { try { await db.query(q); return false; } catch (e) { return /permission denied/.test(e.message); } };

  console.log("Créer");
  const d1 = { quotidien_a: { n: 1 } }, c = await f("cp_creer", "Matis", "secret1", "aappareil01", "P123", d1);
  ok(c.ok && c.jeton.length === 64 && c.secours.length === 12 && c.rev === 1, "compte créé : un jeton et un code de secours", c);
  for (const [n, m, j, r] of [["ma", "secret1", "aappareil02", "nom"], ["ma tis", "secret1", "aappareil02", "nom"], ["<b>x</b>", "secret1", "aappareil02", "nom"], ["Bob", "court", "aappareil02", "mdp"], ["Bob", "x".repeat(80), "aappareil02", "mdp"], ["Bob", "secret1", "", "appareil"], ["MATIS", "secret1", "aappareil02", "pris"], ["Bob", "secret1", "aappareil01", "deja"]])
    ok((await f("cp_creer", n, m, j, "P9", {})).raison === r, `refusé (${r}) : « ${n.slice(0, 12)} »`);
  ok((await f("cp_creer", "Gros", "secret1", "aappareil03", "P9", { x: "a".repeat(700000) })).raison === "taille", "données trop lourdes : refusées");
  const b = (await admin("select * from public.comptes"))[0], s = (await admin("select * from public.comptes_sessions"))[0];
  ok(b.mdp.startsWith("$2") && !JSON.stringify(b).includes("secret1") && !JSON.stringify(b).includes(c.secours) && s.jeton !== c.jeton, "la base ne contient ni le mot de passe, ni le code de secours, ni le jeton");
  ok(await refuse("select * from public.comptes") && await refuse("select * from public.comptes_sessions") && await refuse("select public._cp_session(1)") && await refuse("select public._cp_vue(1)") && await refuse("select public._cp_verifier('Matis','x','mdp')"), "tables et fonctions internes fermées au public");

  console.log("Se connecter");
  const l = await f("cp_connecter", " matis ", "secret1"); ok(l.ok && l.jeton !== c.jeton && l.nom === "Matis" && l.joueur === "aappareil01" && l.participant === "P123" && l.donnees.quotidien_a.n === 1, "autre téléphone, nom en minuscules : identité et données retrouvées", l);
  const faux = await f("cp_connecter", "Matis", "secret2"), inconnu = await f("cp_connecter", "Personne", "secret2");
  ok(!faux.ok && JSON.stringify(faux) === JSON.stringify(inconnu), "mauvais mot de passe et nom inconnu : la même réponse", [faux, inconnu]);

  console.log("Enregistrer et lire");
  let r = await f("cp_sauver", l.jeton, 1, { quotidien_a: { n: 5 } }, "PX"); ok(r.ok && r.rev === 2, "enregistré : version 2");
  r = await f("cp_sauver", c.jeton, 1, { quotidien_a: { n: 3 } }, "PX"); ok(!r.ok && r.raison === "conflit" && r.rev === 2 && r.donnees.quotidien_a.n === 5 && (await admin("select participant from public.comptes"))[0].participant === "P123", "un téléphone en retard n'écrase rien : il reçoit la version à réunir");
  r = await f("cp_lire", c.jeton, 2); ok(r.ok && !("donnees" in r), "rien de neuf : les données ne repartent pas"); ok((await f("cp_lire", c.jeton, 1)).donnees.quotidien_a.n === 5, "version ancienne : les données arrivent");
  ok((await f("cp_lire", "0".repeat(64), 1)).raison === "session" && (await f("cp_sauver", "", 1, {}, "PX")).raison === "session" && (await f("cp_sauver", null, 1, {}, "PX")).raison === "session", "jeton faux ou vide : refusé");
  await f("cp_deconnecter", c.jeton); ok((await f("cp_lire", c.jeton, 1)).raison === "session" && (await f("cp_lire", l.jeton, 2)).ok, "se déconnecter ne ferme que ce téléphone");

  console.log("Essais répétés, mot de passe oublié");
  for (let i = 0; i < 8; i++) await f("cp_connecter", "Matis", "non" + i);
  ok((await f("cp_connecter", "Matis", "secret1")).ok, "neuf erreurs en tout, puis le bon : ça passe et le compteur repart");
  for (let i = 0; i < 10; i++) await f("cp_connecter", "Matis", "non" + i);
  ok((await f("cp_connecter", "Matis", "secret1")).raison === "trop_d_essais" && (await f("cp_secours", "Matis", c.secours, "nouveau1")).raison === "trop_d_essais", "dix erreurs de suite : pause, même avec le bon mot de passe");
  await admin("update public.comptes set bloque_le = now() - interval '16 minutes'"); ok((await f("cp_connecter", "Matis", "secret1")).ok, "quinze minutes plus tard : rouvert");
  ok((await f("cp_secours", "Matis", "AAAAAAAAAAAA", "nouveau1")).raison === "identifiants" && (await f("cp_secours", "Matis", c.secours, "x")).raison === "mdp", "mauvais code, ou nouveau mot de passe trop court : refusés");
  r = await f("cp_secours", "matis", c.secours.toLowerCase().replace(/(.{4})/g, "$1-"), "nouveau1"); ok(r.ok && r.secours !== c.secours && r.donnees.quotidien_a.n === 5, "code de secours (tirets et minuscules acceptés) : nouveau mot de passe, nouveau code, données intactes", r);
  ok((await f("cp_lire", l.jeton, 1)).raison === "session" && !(await f("cp_connecter", "Matis", "secret1")).ok && !(await f("cp_secours", "Matis", c.secours, "nouveau2")).ok && (await f("cp_connecter", "Matis", "nouveau1")).ok, "anciennes sessions, ancien mot de passe et ancien code ne marchent plus");
  for (let i = 0; i < 12; i++) await f("cp_connecter", "Matis", "nouveau1"); ok((await admin("select count(*)::int as n from public.comptes_sessions"))[0].n === 10, "dix sessions au plus par compte");

  console.log("Supprimer");
  const j = (await f("cp_connecter", "Matis", "nouveau1")).jeton; ok(!(await f("cp_supprimer", j, "faux00")).ok && (await f("cp_supprimer", j, "nouveau1")).ok, "supprimer demande le mot de passe");
  ok((await admin("select (select count(*) from public.comptes)::int + (select count(*) from public.comptes_sessions)::int as n"))[0].n === 0 && (await f("cp_creer", "Matis", "secret1", "aappareil01", null, null)).ok, "tout est effacé ; le nom redevient libre");
  console.log(echecs ? `\n${echecs} échec(s) sur ${total}` : `\nTout est bon (${total})`); process.exit(echecs ? 1 : 0);
})();
