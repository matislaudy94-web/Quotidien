// Le fichier sql/2026-12-22_notifications.sql joué dans un vrai Postgres en mémoire : abonnement, désabonnement, choix
// des appareils à prévenir, compte rendu d'envoi, classement des visites. L'envoi programmé (fin du fichier : pg_cron et
// pg_net, absents d'un Postgres en mémoire) n'est pas joué ici.
// Il lui faut : npm install --no-save @electric-sql/pglite (hors du dépôt, puis NODE_PATH=…/node_modules)
const fs = require("fs"), path = require("path");
const RACINE = path.join(__dirname, "..");
let echecs = 0, total = 0;
const ok = (c, m) => { total++; console.log((c ? "  OK   " : "  ÉCHEC ") + m); if (!c) echecs++; };
(async () => {
  let PGlite;
  try { ({ PGlite } = require("@electric-sql/pglite")); }
  catch (e) { console.log("Postgres en mémoire absent : npm install --no-save @electric-sql/pglite, puis relancer."); process.exit(2); }
  const db = new PGlite();
  // Ce qui existe déjà dans la base et que le fichier suppose : rôles, tables du test, jour de Paris, tirage d'octets.
  await db.exec(`create role anon; create role authenticated; create schema extensions;
    create function extensions.gen_random_bytes(n int) returns bytea language sql as $$ select substring(decode(md5(random()::text) || md5(random()::text) || md5(random()::text), 'hex') from 1 for n) $$;
    create table public.sessions (id text primary key, nom text, calendrier jsonb, active boolean default true, created_at timestamptz default now());
    create table public.participants (id text primary key, session_id text references public.sessions(id), groupe text, invite_par text, grille_forcee text, lien_envoye_le timestamptz, created_at timestamptz default now());
    create table public.evenements (id bigserial primary key, participant_id text references public.participants(id), session_id text, visite_id text, grille text, type text, donnees jsonb, created_at timestamptz default now());
    create table public.rappels (token text primary key, participant_id text, grille text, created_at timestamptz default now());
    create function public._jour_paris(t timestamptz) returns date language sql immutable as $$ select (t at time zone 'Europe/Paris')::date $$;`);
  const sql = fs.readFileSync(path.join(RACINE, "sql", "2026-12-22_notifications.sql"), "utf8");
  const sansCron = sql.split("-- ---------- 5. Envoi programmé")[0];
  ok(sansCron.length < sql.length && /cron\.schedule\('notif-quotidien'/.test(sql), "le fichier se termine par l'envoi programmé (non joué ici)");
  await db.exec(sansCron); await db.exec(sansCron);
  ok(true, "le fichier s'installe, et se rejoue tel quel");
  const un = async (q, p) => (await db.query(q, p)).rows[0];
  const v = async (q, p) => (await un(`select (${q}) as v`, p)).v;
  const secret = await v("select valeur from public.notif_reglages where cle = 'secret'");
  ok(/^[0-9a-f]{48}$/.test(secret) && (await v("select count(*)::int from public.notif_reglages")) === 3, "réglages : secret tiré une seule fois (48 caractères), heure et contact ; rien de doublé en rejouant");
  ok((await v("select has_table_privilege('anon', 'public.notif_reglages', 'select') or has_table_privilege('anon', 'public.notif_abonnements', 'select')")) === false
    && (await v("select bool_and(relrowsecurity) from pg_class where relname in ('notif_reglages', 'notif_abonnements')")) === true, "tables fermées au public (ni lecture ni écriture directe)");

  const auj = await v("public._jour_paris(now())::text"), heure = await v("extract(hour from (now() at time zone 'Europe/Paris'))::int");
  await db.query("insert into public.sessions (id, nom, calendrier) values ('S1', 'ouverte', $1), ('S2', 'sans grille aujourd''hui', '{}'), ('S3', 'fermée', $1)", [JSON.stringify({ [auj]: "g1" })]);
  await db.exec("update public.sessions set active = false where id = 'S3'");
  await db.exec("insert into public.participants (id, session_id, groupe) values ('AAA', 'S1', 'R'), ('BBB', 'S1', 'S'), ('CCC', 'S2', 'S'), ('DDD', 'S3', 'R'), ('EEE', 'S1', 'S')");
  const cle = "B" + "a".repeat(86), auth = "c".repeat(22);
  const ab = (ep) => JSON.stringify({ endpoint: ep, p256dh: cle, auth });
  const abonner = (id, ep, a) => v("public.q_notif_abonner($1, $2::jsonb)", [id, a || ab(ep)]);

  console.log("Abonnement");
  ok((await abonner("aaa", "https://fcm.googleapis.com/fcm/send/a1")).ok === true && (await abonner("BBB", "https://web.push.apple.com/b1")).ok === true
    && (await abonner("CCC", "https://updates.push.services.mozilla.com/wpush/v2/c1")).ok === true && (await abonner("DDD", "https://wns2-par02p.notify.windows.com/w/d1")).ok === true,
    "Chrome, Safari, Firefox, Edge : abonnements acceptés (identifiant en minuscules compris)");
  const refus = [];
  for (const ep of ["https://exemple.fr/x", "http://fcm.googleapis.com/fcm/send/x", "https://fcm.googleapis.com.exemple.fr/x", "https://exemple.fr/?https://fcm.googleapis.com/", "https://fcm.googleapis.com:8443/x", "https://10.0.0.1/x", "", "https://fcm.googleapis.com/" + "x".repeat(600)])
    refus.push((await abonner("AAA", ep)).raison);
  ok(refus.every(r => r === "adresse"), "toute adresse hors des services de notification des navigateurs est refusée (" + refus.length + " cas) : " + [...new Set(refus)].join());
  ok((await abonner("AAA", "", JSON.stringify({ endpoint: "https://fcm.googleapis.com/fcm/send/a9", p256dh: "court", auth }))).raison === "cles"
    && (await abonner("AAA", "", JSON.stringify({ endpoint: "https://fcm.googleapis.com/fcm/send/a9", p256dh: cle, auth: "<script>" }))).raison === "cles"
    && (await abonner("ZZZ", "https://fcm.googleapis.com/fcm/send/z")).raison === "inconnu" && (await v("public.q_notif_abonner('AAA', null)")).raison === "adresse", "clés malformées, joueur inconnu, abonnement vide : refusés");
  await abonner("AAA", "https://fcm.googleapis.com/fcm/send/a1");
  ok((await v("select count(*)::int from public.evenements where participant_id = 'AAA' and type = 'notification' and donnees ->> 'action' = 'activee'")) === 1
    && (await v("select count(*)::int from public.notif_abonnements where participant_id = 'AAA'")) === 1, "le même appareil confié deux fois : une seule ligne, une seule trace « activee »");
  for (let i = 2; i <= 7; i++) { await db.query("select pg_sleep(0.002)"); await abonner("AAA", "https://fcm.googleapis.com/fcm/send/a" + i); }
  const gardes = (await db.query("select endpoint from public.notif_abonnements where participant_id = 'AAA' order by cree_le")).rows.map(r => r.endpoint.slice(-2));
  ok(gardes.join() === "a3,a4,a5,a6,a7", "cinq appareils au plus par joueur, les plus récents : " + gardes.join());
  await abonner("EEE", "https://fcm.googleapis.com/fcm/send/a7");
  ok((await v("select participant_id from public.notif_abonnements where endpoint like '%/a7'")) === "EEE", "un appareil qui change de joueur (même navigateur, autre lien) suit le dernier");
  await abonner("AAA", "https://fcm.googleapis.com/fcm/send/a7");

  console.log("Qui prévenir");
  const aEnvoyer = async (essai) => v("public.n_a_envoyer($1, $2)", [secret, essai || null]);
  ok((await v("public.n_a_envoyer('faux-secret-faux-secret-faux-secret-xx', null)")).ok === false && (await v("public.n_a_envoyer(null, 'AAA')")).ok === false && (await v("public.n_a_envoyer('', null)")).ok === false
    && (await v("public.n_cles('faux-secret-faux-secret-faux-secret-xx')")).ok === false && (await v("public.n_resultat('faux-secret-faux-secret-faux-secret-xx', array['x'], array['https://fcm.googleapis.com/fcm/send/a3'])")).ok === false
    && (await v("select count(*)::int from public.notif_abonnements")) === 8, "sans le secret : aucune liste, aucune clé, aucun effet");
  await db.query("update public.notif_reglages set valeur = $1 where cle = 'heure'", [String((heure + 3) % 24)]);
  ok((await aEnvoyer()).appareils.length === 0, "en dehors de l'heure choisie : personne");
  ok((await aEnvoyer("aaa")).appareils.length === 5 && (await aEnvoyer("aaa")).essai === true, "envoi d'essai : les appareils du joueur nommé, quelle que soit l'heure");
  await db.query("update public.notif_reglages set valeur = $1 where cle = 'heure'", [String(heure)]);
  const joueurs = async () => [...new Set((await aEnvoyer()).appareils.map(a => a.p))].sort().join();
  ok((await joueurs()) === "AAA,BBB", "à l'heure choisie : les joueurs d'une session ouverte qui ont une grille aujourd'hui (ni session sans grille, ni session fermée) → " + await joueurs());
  await db.exec("update public.participants set grille_forcee = 'g9' where id = 'CCC'");
  ok((await joueurs()) === "AAA,BBB,CCC", "une grille forcée par l'administrateur compte comme une grille aujourd'hui");
  await db.exec("update public.participants set grille_forcee = null where id = 'CCC'");
  await db.exec("insert into public.evenements (participant_id, session_id, type, donnees) values ('BBB', 'S1', 'visite', '{\"classe\":\"retour_spontane\"}')");
  ok((await joueurs()) === "AAA", "un joueur déjà venu aujourd'hui n'est pas prévenu");
  await db.exec("update public.evenements set created_at = now() - interval '1 day' where participant_id = 'BBB' and type = 'visite'");
  ok((await joueurs()) === "AAA,BBB", "venu hier seulement : il est prévenu");
  if (heure > 0) { await db.query("update public.notif_reglages set valeur = $1 where cle = 'heure'", [String(heure - 1)]); ok((await joueurs()) === "AAA,BBB", "l'heure suivante rattrape un envoi manqué"); await db.query("update public.notif_reglages set valeur = $1 where cle = 'heure'", [String(heure)]); }

  console.log("Compte rendu d'envoi");
  await v("public.n_resultat($1, $2::text[], $3::text[], true)", [secret, ["https://web.push.apple.com/b1"], []]);
  ok((await v("select count(*)::int from public.evenements where type = 'notification' and donnees ->> 'action' = 'envoyee'")) === 0 && (await joueurs()) === "AAA,BBB", "envoi d'essai : aucune trace, et le vrai envoi du jour reste à faire");
  await v("public.n_resultat($1, $2::text[], $3::text[])", [secret, ["https://fcm.googleapis.com/fcm/send/a3", "https://fcm.googleapis.com/fcm/send/a4", "https://web.push.apple.com/b1"], ["https://fcm.googleapis.com/fcm/send/a5"]]);
  const env = (await db.query("select participant_id, count(*)::int as n from public.evenements where type = 'notification' and donnees ->> 'action' = 'envoyee' group by 1 order by 1")).rows;
  ok(env.map(r => r.participant_id + r.n).join() === "AAA1,BBB1", "une trace « envoyee » par joueur servi, même avec deux appareils");
  ok((await v("select count(*)::int from public.notif_abonnements where endpoint like '%/a5'")) === 0, "abonnement mort (appareil disparu) retiré");
  const reste = (await aEnvoyer()).appareils.map(a => a.endpoint.slice(-2)).sort().join();
  ok(reste === "a6,a7", "les appareils déjà servis aujourd'hui ne le sont pas deux fois ; ceux en échec restent pour l'heure suivante → " + reste);
  await db.exec("update public.notif_abonnements set envoyee_le = now() - interval '1 day'");
  ok((await joueurs()) === "AAA,BBB", "le lendemain, tout le monde est de nouveau à prévenir");

  console.log("Clés d'envoi");
  let c = await v("public.n_cles($1)", [secret]);
  ok(c.ok && c.publique === null && c.privee === null && /^https:\/\//.test(c.contact), "avant la première exécution : pas encore de clés");
  c = await v("public.n_cles($1, 'PUB1', 'PRIV1')", [secret]); const c2 = await v("public.n_cles($1, 'PUB2', 'PRIV2')", [secret]);
  ok(c.publique === "PUB1" && c2.publique === "PUB1" && c2.privee === "PRIV1", "les premières clés sont gardées, jamais remplacées (un abonnement resterait sinon sans effet)");

  console.log("Désabonnement");
  ok((await v("public.q_notif_desabonner('BBB', 'https://fcm.googleapis.com/fcm/send/a6')")).ok === true && (await v("select count(*)::int from public.notif_abonnements where endpoint like '%/a6'")) === 1, "on ne retire pas l'appareil d'un autre joueur");
  await v("public.q_notif_desabonner('bbb', 'https://web.push.apple.com/b1')"); await v("public.q_notif_desabonner('BBB', 'https://web.push.apple.com/b1')");
  ok((await v("select count(*)::int from public.notif_abonnements where participant_id = 'BBB'")) === 0
    && (await v("select count(*)::int from public.evenements where participant_id = 'BBB' and type = 'notification' and donnees ->> 'action' = 'desactivee'")) === 1, "désabonné : ligne retirée, une seule trace « desactivee »");

  console.log("Classement des visites");
  const visite = async (id, entree, token) => (await v("public.q_visite($1, $2, $3, $4, 'g1', 'app')", [id, "v" + Math.random(), entree, token || null])).classe;
  const hier = (id) => db.query("update public.evenements set created_at = created_at - interval '1 day' where participant_id = $1 and type = 'visite'", [id]);
  await db.exec("insert into public.participants (id, session_id, groupe) values ('V1', 'S1', 'S'), ('V2', 'S1', 'S'), ('V3', 'S1', 'R'), ('V4', 'S1', 'S'), ('V5', 'S1', 'S')");
  const premieres = []; for (const id of ["V1", "V2", "V3", "V4", "V5"]) { premieres.push(await visite(id, "notification")); await hier(id); }
  ok(premieres.every(c => c === "premiere_visite"), "première visite : « premiere_visite », même arrivée par une notification");
  ok((await visite("V1", "lien_personnel")) === "retour_spontane" && (await visite("V1", "notification")) === "revisite_meme_jour", "sans notification : retour spontané, puis revisite le même jour (inchangé)");
  ok((await visite("V2", "notification")) === "retour_notification", "arrivé en touchant la notification : « retour_notification »");
  await db.exec("insert into public.evenements (participant_id, session_id, type, donnees) values ('V4', 'S1', 'notification', '{\"action\":\"envoyee\"}'), ('V5', 'S1', 'notification', '{\"action\":\"activee\"}')");
  ok((await visite("V4", "lien_personnel")) === "retour_notification", "notification envoyée dans les 24 heures, venu par son lien : « retour_notification »");
  ok((await visite("V5", "lien_personnel")) === "retour_spontane", "notification seulement activée, jamais envoyée : retour spontané");
  await db.exec("insert into public.rappels (token, participant_id, grille) values ('abc123', 'V3', 'g1'); insert into public.evenements (participant_id, session_id, type, donnees) values ('V3', 'S1', 'notification', '{\"action\":\"envoyee\"}')");
  ok((await visite("V3", "rappel", "abc123")) === "retour_apres_rappel", "lien de rappel et notification le même jour : le lien de rappel l'emporte (« retour_apres_rappel »)");
  await hier("V3"); ok((await visite("V3", "notification")) === "retour_rappel_probable", "rappel envoyé dans les 24 heures, arrivé par la notification : « retour_rappel_probable », comme avant");
  await hier("V4"); await db.exec("update public.evenements set created_at = now() - interval '25 hours' where participant_id = 'V4' and type = 'notification'");
  ok((await visite("V4", "defi")) === "retour_defi", "lien d'un ami : « retour_defi », comme avant"); await hier("V4");
  ok((await visite("V4", "lien_personnel")) === "retour_spontane", "notification vieille de plus de 24 heures : retour spontané");
  ok((await v("select donnees from public.evenements where participant_id = 'V2' and type = 'visite' order by id desc limit 1")).entree === "notification", "l'entrée « notification » est gardée avec la visite");

  console.log(echecs ? `\n${echecs} échec(s) sur ${total}` : `\nNotification, SQL : ${total} vérifications passent.`);
  process.exit(echecs ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
