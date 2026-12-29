// LANCER SANS L'HÔTE PARTI : sql/2026-12-29_lancer_sans_hote.sql sur un Postgres en mémoire, après tous les autres fichiers.
// Petits chevaux, bataille, mini-tournoi d'échecs : hôte présent, parti, revenu ; ce que le remplaçant ne peut pas faire.
// Prérequis : npm install --no-save @electric-sql/pglite (dans tests/ ou via NODE_PATH), puis node tests/test_lancer_sans_hote_sql.js
const fs = require("fs"), path = require("path"), { FICHIERS } = require("./sql_tous.js"), F = "2026-12-29_lancer_sans_hote.sql";
let echecs = 0, total = 0;
const ok = (c, m, d) => { total++; console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d).slice(0, 700))); if (!c) echecs++; };
(async () => {
  let PGlite;
  try { ({ PGlite } = require("@electric-sql/pglite")); }
  catch (e) { console.log("Postgres en mémoire absent : npm install --no-save @electric-sql/pglite (dans tests/), puis relancer."); process.exit(2); }
  const db = new PGlite(), lire = (f) => fs.readFileSync(path.join(__dirname, "..", "sql", f), "utf8");
  await db.exec("create role anon; create role authenticated; alter default privileges in schema public grant execute on functions to anon; create function public._verifier_admin(c text) returns void language plpgsql as $$ begin if c <> 'admin' then raise exception 'code'; end if; end $$;");
  for (const f of FICHIERS.filter(x => x !== F)) await db.exec(lire(f));
  const q = async (s, p) => (await db.query(s, p)).rows, f = async (nom, ...a) => (await q(`select public.${nom}(${a.map((_, i) => "$" + (i + 1)).join(",")}) as r`, a.map(x => x && typeof x === "object" ? JSON.stringify(x) : x)))[0].r;
  const droits = async () => JSON.stringify(await q("select oid::regprocedure::text n, prosecdef, proacl::text from pg_proc where pronamespace = 'public'::regnamespace and proname <> '_salon_lanceur' order by 1"));
  const avant = await droits(); await db.exec(lire(F)); await db.exec(lire(F));
  ok(await droits() === avant && !(await q("select has_function_privilege('anon', 'public._salon_lanceur(text,text)', 'execute') v"))[0].v, "le fichier s'installe, se rejoue, et ne change aucun droit");
  const J = ["Alice", "Bob", "Chloe"], app = (i) => "appareil-" + i + "-xxxx";
  const JEUX = [
    { nom: "Petits chevaux", T: "chevaux_membres", creer: () => f("c_creer", app(0), J[0], ""), joindre: "c_rejoindre", etat: (c, i) => f("c_etat", c, app(i)), lancer: (c, i) => f("c_lancer", c, app(i), 3, 2, []), partie: "select partie n from public.chevaux_salons where code = $1" },
    { nom: "Bataille", T: "bt_membres", creer: () => f("bt_creer", app(0), J[0], 32, 4), joindre: "bt_rejoindre", etat: (c, i) => f("bt_etat", c, app(i)), lancer: (c, i) => f("bt_demarrer", c, app(i), 0), partie: "select partie n from public.bt_salons where code = $1" },
    { nom: "Mini-tournoi d'échecs", T: "echecs_membres", creer: () => f("ec_creer", app(0), J[0], 180, "tournoi"), joindre: "ec_rejoindre", etat: (c, i) => f("ec_etat", c, app(i), null), lancer: (c, i) => f("ec_lancer", c, app(i)), partie: "select tournoi n from public.echecs_salons where code = $1" }];
  for (const X of JEUX) {
    console.log(X.nom);
    const vu = (c, i, s) => q(`update public.${X.T} set vu_le = now() - make_interval(secs => ${s}) where salon = $1 and joueur = $2`, [c, app(i)]), n = async (c) => (await q(X.partie, [c]))[0].n;
    const salon = async () => { const c = (await X.creer()).code; for (const i of [1, 2]) { await f(X.joindre, c, app(i), J[i]); if (X.T !== "bt_membres") await q(`update public.${X.T} set rejoint_le = now() + make_interval(secs => ${i}) where salon = $1 and joueur = $2`, [c, app(i)]); } return c; };
    const qui = async (c, i) => { const g = await X.etat(c, i); return [g.membres.filter(m => m.lance).map(m => m.pseudo).join(), g.membres.filter(m => m.hote).map(m => m.pseudo).join(), g.hote].join(":"); };
    let c = await salon(), r = await X.lancer(c, 1);
    ok(await qui(c, 1) === "Alice:Alice:false" && !r.ok && await n(c) === 0, "hôte présent : lui seul lance", [await qui(c, 1), r.raison]);
    await vu(c, 0, 13); r = await X.lancer(c, 2);
    ok(await qui(c, 1) === "Bob:Alice:false" && await qui(c, 2) === "Bob:Alice:false" && !r.ok && await n(c) === 0, "hôte parti : le premier arrivé des présents peut lancer, l'autre non ; l'hôte reste l'hôte", [await qui(c, 1), r.raison]);
    await vu(c, 1, 13); ok(await qui(c, 2) === "Chloe:Alice:false", "Bob parti aussi : c'est Chloé"); await X.etat(c, 1);
    await X.etat(c, 0); r = await X.lancer(c, 1); ok(await qui(c, 1) === "Alice:Alice:false" && !r.ok, "l'hôte revient : son rôle aussi");
    await vu(c, 0, 13); r = await X.lancer(c, 1); ok(r.ok && await n(c) === 1, "sans l'hôte, la partie démarre", r); r = await X.lancer(c, 1); ok(await n(c) === 1, "un second toucher n'en lance pas une autre", r);
    c = await salon(); await vu(c, 0, 60); r = await X.lancer(c, 0); ok(r.ok && await n(c) === 1, "l'hôte qui vient de rallumer son téléphone lance aussitôt", r);
    c = await salon(); for (const i of [0, 1, 2]) await vu(c, i, 60); ok((await q("select public._salon_lanceur($1, $2) v", [{ chevaux_membres: "chevaux", bt_membres: "bataille", echecs_membres: "echecs" }[X.T], c]))[0].v === app(0), "plus personne : le rôle reste à l'hôte");
    r = await f(X.T === "echecs_membres" ? "ec_lancer" : X.T === "bt_membres" ? "bt_demarrer" : "c_lancer", ...(X.T === "echecs_membres" ? [c, "inconnu-0001-xx"] : X.T === "bt_membres" ? [c, "inconnu-0001-xx", 0] : [c, "inconnu-0001-xx", 2, 2, []])); ok(!r.ok && await n(c) === 0, "quelqu'un d'extérieur ne lance rien", r);
  }
  console.log("Limites du remplaçant");
  const c = (await f("c_creer", app(0), J[0], "")).code; await f("c_rejoindre", c, app(1), J[1]); await f("c_lancer", c, app(0), 2, 2, []);
  await q("update public.chevaux_membres set vu_le = now() - interval '1 minute' where salon = $1 and joueur = $2", [c, app(0)]);
  let r = await f("c_supprimer", c, app(1)); ok(!r.ok, "petits chevaux : il ne supprime pas la partie en cours", r);
  await q("update public.chevaux_salons set etat = jsonb_set(etat, '{gagnant}', '0'), finie_le = now() where code = $1", [c]);
  r = await f("c_lancer", c, app(1), 2, 2, []); ok(!r.ok && r.raison === "pas_hote", "petits chevaux : après une partie, c'est « Rejouer », pas un lancement forcé", r);
  r = await f("rv_repondre", "chevaux", c, app(1), 1, true, null); ok(r.ok, "et « Rejouer » répond toujours", r);
  const e = (await f("ec_creer", app(0), J[0], 180, "tournoi")).code; for (const i of [1, 2]) await f("ec_rejoindre", e, app(i), J[i]); await f("ec_lancer", e, app(0));
  await q("update public.echecs_membres set vu_le = now() - interval '1 minute' where salon = $1 and joueur = $2", [e, app(0)]);
  r = await f("ec_clore", e, app(1)); ok(!r.ok && r.raison === "pas_hote", "échecs : il ne termine pas le tournoi", r);
  await q("update public.echecs_parties set gagnant = 2 where salon = $1", [e]); await q("update public.echecs_salons set fini_le = now() where code = $1", [e]); r = await f("ec_lancer", e, app(1)); ok(r.ok && r.salon.tournoi.numero === 2, "échecs : il peut lancer le tournoi suivant", r.raison);
  console.log(`\nLancer sans l'hôte (base) : ${total} vérifications, ${echecs ? echecs + " ÉCHEC(S)" : "tout passe"}.`); process.exit(echecs ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
