// GRILLE DU JOUR : après une erreur, q_essai dit combien de mots sont bons, jamais lesquels (sql/2026-12-28_mots_bons.sql),
// avec les vraies fonctions sur un Postgres en mémoire. Lancer : node tests/test_mots_bons_sql.js (a besoin de @electric-sql/pglite)
const { PGlite } = require("@electric-sql/pglite"), fs = require("fs"), path = require("path");
let total = 0, echecs = 0; const ok = (c, m, d) => { total++; console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
(async () => {
  const db = new PGlite(), lire = (f) => fs.readFileSync(path.join(__dirname, "..", "sql", f), "utf8"), BONS = "2026-12-28_mots_bons.sql";
  await db.exec(`create role anon; create role authenticated;
    create table public.sessions (id text primary key, calendrier jsonb, date_debut date, visibilite text, cree_le timestamptz default now());
    create table public.participants (id text primary key, session_id text, groupe text, invite_par text, grille_forcee text, lien_envoye_le timestamptz, created_at timestamptz default now());
    create function public._verifier_admin(c text) returns void language plpgsql as $$ begin if c <> 'admin' then raise exception 'code'; end if; end $$;`);
  await db.exec(lire("2026-11-14_grille_serveur.sql")); await db.exec(lire("2026-12-20_solution_apres_echec.sql"));
  const corps = async () => (await db.query("select prosrc s, proacl::text d from pg_proc where proname = 'q_essai'")).rows[0], avant = await corps();
  await db.exec(lire(BONS)); const apres = await corps(); await db.exec(lire(BONS)); const encore = await corps();
  ok(avant.s !== apres.s && apres.s === encore.s && apres.d === avant.d, "le fichier s'installe, se rejoue sans effet, et garde les droits"); ok(apres.s.replaceAll(", 'bons', v_max", "") === avant.s, "il n'ajoute que « bons »");
  const G = [["A1", "A2", "A3", "A4"], ["B1", "B2", "B3", "B4"], ["C1", "C2", "C3", "C4"], ["D1", "D2", "D3", "D4"]].map((mots, i) => ({ categorie: "Catégorie " + i, mots, explication: "Explication " + i, difficulte: ["facile", "moyen", "moyen", "difficile"][i] }));
  await db.query("insert into public.grilles_serveur (id, niveau, groupes) values ('t1', 'facile', $1)", [JSON.stringify(G)]);
  const joueur = async (id) => { await db.query("insert into public.participants (id, grille_forcee) values ($1, 't1')", [id]); }, essai = async (id, mots) => (await db.query("select public.q_essai($1, $2) r", [id, mots])).rows[0].r;
  await joueur("PA"); let r = await essai("PA", ["A1", "A2", "A3", "B1"]); ok(r.bons === 3 && r.presque && !r.juste && r.erreurs === 1, "3 mots d'un groupe : 3", r); ok(Object.keys(r).sort().join() === "bons,erreurs,gagnee,juste,ok,presque,terminee", "rien d'autre ne part : ni les mots, ni le groupe", r);
  r = await essai("PA", ["A1", "A2", "B1", "B2"]); ok(r.bons === 2 && !r.presque, "2 et 2 : 2", r); r = await essai("PA", ["A1", "B1", "C1", "D1"]); ok(r.bons === 1 && r.erreurs === 3, "quatre groupes différents : 1", r);
  r = await essai("PA", G[0].mots); ok(r.juste && r.bons === 4 && r.groupe.index === 0 && r.erreurs === 3, "un groupe entier : juste, comme avant", r); ok((await essai("PA", ["B1", "A1", "A2", "A3"])).deja === true, "déjà essayé : ne coûte toujours rien");
  const e = (await db.query("select essais from public.parties where participant_id = 'PA'")).rows[0].essais; ok(e.map(x => x.bons).join() === "3,2,1,4", "le nombre est gardé avec chaque essai", e);
  await joueur("PB"); for (const m of [["A1", "A2", "B1", "C1"], ["A1", "A3", "B1", "C1"], ["A1", "A4", "B1", "C1"], ["A2", "A3", "B1", "C1"]]) r = await essai("PB", m); ok(r.terminee && !r.gagnee && r.bons === 2 && r.solution.length === 4, "4 erreurs : la partie s'arrête avec la solution, comme avant");
  await db.exec("create or replace function public.q_essai(p_id text, p_mots text[], p_grille text default null) returns jsonb language sql as $$ select '{}'::jsonb $$"); let refuse = false; try { await db.exec(lire(BONS)); } catch (x) { refuse = /texte attendu absent/.test(x.message); } ok(refuse, "fonction inconnue : il s'arrête sans rien changer");
  console.log(`\n${total} vérifications, ${echecs} échec(s)`); process.exitCode = echecs ? 1 : 0;
})();
