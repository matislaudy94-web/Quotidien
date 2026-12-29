// NOTIFICATION D'ESSAI : sql/2026-12-29_notification_essai.sql joué sur un Postgres en mémoire.
// Prérequis : npm install --no-save @electric-sql/pglite (dans tests/ ou via NODE_PATH), puis node tests/test_notif_essai_sql.js
const fs = require("fs"), path = require("path");
let echecs = 0;
const ok = (c, m, d) => { console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
(async () => {
  let PGlite; try { ({ PGlite } = require("@electric-sql/pglite")); } catch (e) { console.log("Postgres en mémoire absent : npm install --no-save @electric-sql/pglite (dans tests/), puis relancer."); process.exit(2); }
  const db = new PGlite(), lire = (f) => fs.readFileSync(path.join(__dirname, "..", "sql", f), "utf8");
  await db.exec(`create role anon; create role authenticated; alter default privileges in schema public grant execute on functions to anon; create schema extensions;
    create function extensions.gen_random_bytes(n int) returns bytea language sql as $$ select substring(decode(md5(random()::text) || md5(random()::text), 'hex') from 1 for n) $$;
    create table public.sessions (id text primary key, calendrier jsonb, active boolean default true);
    create table public.participants (id text primary key, session_id text, grille_forcee text);
    create table public.evenements (id bigserial primary key, participant_id text, session_id text, visite_id text, grille text, type text, donnees jsonb, created_at timestamptz default now());
    create table public.rappels (token text, participant_id text, created_at timestamptz default now());
    create function public._jour_paris(t timestamptz) returns date language sql immutable as $$ select (t at time zone 'Europe/Paris')::date $$;
    create schema net; create table net.appels (id serial, headers jsonb, body jsonb); create table net.panne (oui boolean);
    create function net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds int) returns bigint language plpgsql as $$ begin
      if exists (select 1 from net.panne) then raise exception 'pg_net en panne'; end if; insert into net.appels (headers, body) values ($2, $3); return 1; end $$;`);
  await db.exec(lire("2026-12-22_notifications.sql").split("-- ---------- 5. Envoi programmé")[0]);
  const F = "2026-12-29_notification_essai.sql"; await db.exec(lire(F)); await db.exec(lire(F)); ok(true, "le fichier s'installe et se rejoue tel quel");
  const cle = "B" + "a".repeat(86), auth = "c".repeat(22), ep = (n) => "https://web.push.apple.com/" + n;
  await db.exec("insert into public.sessions values ('S1', '{}'); insert into public.participants values ('PA', 'S1'), ('PB', 'S1')");
  const admin = async (q, p) => { await db.exec("reset role"); const r = await db.query(q, p); await db.exec("set role anon"); return r.rows; };
  await db.exec("set role anon"); const f = async (nom, ...a) => (await db.query(`select public.${nom}(${a.map((_, i) => "$" + (i + 1)).join(",")}) as r`, a)).rows[0].r;
  for (const [p, n] of [["PA", "a1"], ["PA", "a2"], ["PB", "b1"]]) await f("q_notif_abonner", p, JSON.stringify({ endpoint: ep(n), p256dh: cle, auth }));
  const secret = (await admin("select valeur from public.notif_reglages where cle = 'secret'"))[0].valeur, traces = (await admin("select count(*)::int n from public.evenements"))[0].n;
  const vieillir = (s) => admin(`update public.notif_essais set demande_le = demande_le - interval '${s} seconds'`), appels = () => admin("select headers, body from net.appels order by id");
  const interdits = []; for (const q of ["select * from public.notif_essais", "insert into public.notif_essais (participant_id, endpoint) values ('PA', 'x')"]) await db.query(q).then(() => interdits.push(q), () => {});
  ok(!interdits.length, "un joueur ne peut ni lire ni écrire la table", interdits);
  ok((await f("q_notif_essai", "PB", ep("a1"))).raison === "inconnu" && (await f("q_notif_essai", "PA", ep("rien"))).raison === "inconnu" && !(await appels()).length, "l'appareil d'un autre, ou une adresse inconnue : refusé, rien ne part");
  ok((await f("q_notif_essai", "pa", ep("a1"))).ok, "le joueur demande un essai pour son appareil");
  let a = await appels(); ok(a.length === 1 && a[0].headers["x-notif-secret"] === secret && a[0].body.genre === "essai" && a[0].body.attente === 8, "la fonction d'envoi est appelée une fois, avec le secret et l'attente", a[0] && a[0].body); const no = a[0].body.numero;
  ok((await f("q_notif_essai_etat", "PA", ep("a1"))).etat === "attente" && !(await f("q_notif_essai_etat", "PB", ep("a1"))).ok, "en attente, visible de lui seul");
  ok((await f("q_notif_essai", "PA", ep("a1"))).raison === "trop" && (await f("q_notif_essai", "PB", ep("b1"))).ok, "deux essais de suite : refusé ; un autre joueur n'est pas gêné");
  ok(!(await f("n_essai", "x".repeat(48), no)).ok && !(await f("n_essai_resultat", "x".repeat(48), no, "ok")).ok, "sans le secret : rien");
  let r = await f("n_essai", secret, no); ok(r.appareils.length === 1 && r.appareils[0].endpoint === ep("a1") && r.appareils[0].p === "PA", "la fonction reçoit cet appareil, pas les autres du joueur", r);
  ok((await f("n_essai", secret, no)).appareils.length === 0, "jamais deux fois");
  await f("n_essai_resultat", secret, no, "ok"); ok((await f("q_notif_essai_etat", "PA", ep("a1"))).etat === "ok", "parti : le joueur le voit");
  await vieillir(20); await f("q_notif_essai", "PA", ep("a1")); a = await appels(); await vieillir(70); ok((await f("n_essai", secret, a[a.length - 1].body.numero)).appareils.length === 0, "un essai de plus d'une minute n'est plus envoyé");
  await f("q_notif_essai", "PA", ep("a1")); a = await appels(); await f("n_essai_resultat", secret, a[a.length - 1].body.numero, "morte");
  ok((await admin("select count(*)::int n from public.notif_abonnements where endpoint = $1", [ep("a1")]))[0].n === 0 && (await f("q_notif_essai_etat", "PA", ep("a1"))).etat === "morte", "appareil disparu : retiré, et le joueur le sait");
  let faits = 0; for (let i = 0; i < 12; i++) { if ((await f("q_notif_essai", "PA", ep("a2"))).ok) faits++; await vieillir(20); } ok(faits === 10, "dix essais par jour au plus", faits);
  await vieillir(90000); await admin("insert into net.panne values (true)"); const avant = (await admin("select count(*)::int n from public.notif_essais"))[0].n;
  ok((await f("q_notif_essai", "PA", ep("a2"))).raison === "serveur" && (await admin("select count(*)::int n from public.notif_essais"))[0].n === avant, "envoi en panne : le joueur le sait, l'essai n'est pas compté"); await admin("delete from net.panne");
  await vieillir(700000); await f("q_notif_essai", "PA", ep("a2")); ok((await admin("select count(*)::int n from public.notif_essais"))[0].n === 1, "les essais de plus d'une semaine sont effacés");
  ok((await admin("select count(*)::int n from public.evenements"))[0].n === traces, "aucun essai dans les mesures");
  console.log(echecs ? `\n${echecs} échec(s)` : "\nNotification d'essai (base) : tous les tests passent."); process.exit(echecs ? 1 : 0);
})();
