// REVENIR DANS UNE PARTIE COMMENCÉE SANS SOI : sql/2026-12-29_retour_en_partie.sql sur un Postgres en mémoire, après tous les
// autres fichiers. Absent au lancement puis revenu : il joue ; abandon : il reste dehors jusqu'à la partie suivante.
// Prérequis : npm install --no-save @electric-sql/pglite (dans tests/ ou via NODE_PATH), puis node tests/test_retour_partie_sql.js
const fs = require("fs"), path = require("path"), B = require("./quiz_banque.js"), OU = require("./lieux_banque.js"), { FICHIERS } = require("./sql_tous.js"), F = "2026-12-29_retour_en_partie.sql";
const MOTS = JSON.parse(fs.readFileSync(path.join(__dirname, "crayon_cas.json"), "utf8")).mots;
let echecs = 0, total = 0;
const ok = (c, m, d) => { total++; console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d).slice(0, 700))); if (!c) echecs++; };
(async () => {
  let PGlite;
  try { ({ PGlite } = require("@electric-sql/pglite")); }
  catch (e) { console.log("Postgres en mémoire absent : npm install --no-save @electric-sql/pglite (dans tests/), puis relancer."); process.exit(2); }
  const db = new PGlite(), lire = (f) => fs.readFileSync(path.join(__dirname, "..", "sql", f), "utf8");
  await db.exec("create role anon; create role authenticated; alter default privileges in schema public grant execute on functions to anon; create function public._verifier_admin(c text) returns void language plpgsql as $$ begin if c <> 'admin' then raise exception 'code'; end if; end $$;");
  for (const f of FICHIERS.filter(x => x !== F)) await db.exec(lire(f));
  const NOMS = ["cr_etat", "cr_abandonner", "_cr_partie", "qz_etat", "qz_abandonner", "_qz_partie", "ou_etat", "ou_abandonner", "_ou_partie"], droits = async () => JSON.stringify((await db.query("select proname, prosecdef, has_function_privilege('anon', oid, 'execute') a from pg_proc where pronamespace = 'public'::regnamespace and proname = any($1) order by 1", [NOMS])).rows);
  const avant = await droits(); await db.exec(lire(F)); await db.exec(lire(F)); ok(await droits() === avant, "le fichier s'installe, se rejoue, et ne change aucun droit");
  const q = async (s, p) => (await db.query(s, p)).rows, f = async (nom, ...a) => (await q(`select public.${nom}(${a.map((_, i) => "$" + (i + 1)).join(",")}) as r`, a.map(x => x && typeof x === "object" ? JSON.stringify(x) : x)))[0].r;
  for (let i = 0; i < MOTS.length; i++) await q("insert into public.cr_mots (id, mot, autres, niveau) values ($1, $2, $3, $4)", [i + 1, ...MOTS[i]]);
  let id = 0; for (let t = 0; t < B.THEMES.length; t++) { const T = B.THEMES[t]; await q("insert into public.qz_themes (id, famille, titre, ico) values ($1, $2, $3, $4)", [t + 1, T.famille, T.titre, T.ico]);
    for (let n = 0; n < 10; n++) { const x = T.questions[n]; await q("insert into public.qz_questions (id, theme, niveau, question, reponse, autres, fausses, explication, source, lien) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)", [++id, t + 1, n + 1, x.question, x.reponse, x.autres, x.fausses, x.explication, x.source, x.lien]); } }
  for (const l of OU.LIEUX) await q("insert into public.ou_lieux (id, nom, pays, region, sorte, lon, lat, monde, europe, france) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)", l);
  const J = ["Alice", "Bob", "Chloé", "Dany"], app = (i) => "appareil-" + i + "-xxxx";

  for (const [X, jeu] of [["cr", "Coup de crayon"], ["qz", "Quiz éclair"], ["ou", "Où ça ?"]]) {
    console.log(jeu);
    const T = `public.${X}_membres`, absent = (c, i) => q(`update ${T} set vu_le = now() - interval '60 seconds' where salon = '${c}' and joueur = '${app(i)}'`), etat = (c, i) => f(`${X}_etat`, c, app(i)), M = async (c, i) => (await q(`select * from ${T} where salon = '${c}' and joueur = '${app(i)}'`))[0];
    const salon = async (n) => { const c = (await f(`${X}_creer`, app(0), J[0])).code; for (let i = 1; i < n; i++) await f(`${X}_rejoindre`, c, app(i), J[i]); return c; }, lancer = async (c, l) => { for (const i of l) await f(`${X}_pret`, c, app(i), true); };
    let c = await salon(4); await absent(c, 3); await lancer(c, [0, 1, 2]); ok(!(await M(c, 3)).joue && (await etat(c, 0)).partie.numero === 1, "la partie part sans l'absent");
    let g = await etat(c, 3); ok(g.manche.je_joue && g.membres.find(m => m.moi).joue && (await M(c, 3)).joue, "il revient : il joue, dès sa première réponse du serveur", g.manche);
    if (X !== "cr") ok(g.manche.camps.length === 4 && g.manche.camps.some(k => k.camp === 3 && Number(k.points) === 0), "il a sa place au tableau, avec 0 point", g.manche.camps);
    if (X === "qz") { const r = await f("qz_repondre", c, app(3), g.manche.pas, "4", true); ok(r.ok || r.raison === "retard", "sa note est acceptée", r.raison); }
    else if (X === "cr") ok((await M(c, 3)).dessins === 0, "il dessinera à son rang");
    ok(!(await etat(c, 3)).manche.je_joue === false && (await q(`select count(*)::int n from ${T} where salon = '${c}'`))[0].n === 4, "rien n'est créé en double");
    await f(`${X}_abandonner`, c, app(3)); g = await etat(c, 3); ok(!g.manche.je_joue && !(await M(c, 3)).joue, "un vrai abandon : il regarde, même en rouvrant la partie");
    await f(`${X}_abandonner`, c, app(2)); g = (await f(`${X}_abandonner`, c, app(1))).salon; ok(g.manche.phase === "fin", "il ne reste qu'un joueur : la partie s'arrête"); ok((await etat(c, 3)).manche.phase === "fin" && !(await M(c, 3)).joue, "partie finie : personne n'y entre");
    for (const i of [0, 1, 2, 3]) { await etat(c, i); } for (const i of [0, 1, 2, 3]) await f("rv_repondre", { cr: "crayon", qz: "quiz", ou: "lieux" }[X], c, app(i), 1, true, null); g = await etat(c, 3); ok(g.partie.numero === 2 && g.manche.je_joue && !(await M(c, 3)).sorti, "« Rejouer » : qui avait abandonné est de la partie suivante", g.partie);
    ok((await f(`${X}_etat`, c, "appareil-inconnu")).membre === false, "un visiteur qui n'est pas du salon n'entre pas tout seul");
    if (X === "cr") { c = await salon(3); await absent(c, 2); await f("cr_reglages", c, app(0), { tours: 3 }); await lancer(c, [0, 1]); await q(`update public.cr_salons set tour = 3 where code = '${c}'`); await etat(c, 2); ok((await M(c, 2)).dessins === 2, "revenu à la troisième manche : il ne rattrape pas les deux premières"); }
    else { c = await salon(4); await f(`${X}_reglages`, c, app(0), { mode: "equipes", equipes: 2 }); for (const [i, e] of [[0, 0], [1, 1], [2, 1], [3, 0]]) await f(`${X}_equipe`, c, app(i), e); await absent(c, 3); await lancer(c, [0, 1, 2]); g = await etat(c, 3); ok(g.manche.je_joue && (await M(c, 3)).camp === 0 && g.manche.camps.length === 2, "en équipes : il retrouve la sienne", g.manche.moi); }
    if (X === "ou") { c = await salon(3); await absent(c, 2); await lancer(c, [0, 1]); await q(`update public.ou_salons set manche = 3, phase = 'question', phase_le = now(), phase_fin = now() + interval '20 seconds' where code = '${c}'`); await etat(c, 2); const k = (await q(`select temps, points from public.ou_camps where salon = '${c}' and camp = 2`))[0]; ok(k.temps === 40000 && Number(k.points) === 0, "revenu au troisième lieu : tout le temps des deux premiers est compté", k); }
  }
  await db.close(); console.log(echecs ? `\n${echecs} échec(s) sur ${total}` : `\n${total} vérifications, tout est bon`); process.exit(echecs ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
