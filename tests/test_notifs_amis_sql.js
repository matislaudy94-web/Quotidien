// NOTIFICATIONS ENTRE AMIS : sql/2026-12-28_notifications_amis.sql joué sur un Postgres en mémoire, par-dessus les vraies
// fonctions des amis, des conversations et des jeux sans chrono. Qui est prévenu, quand, avec quels mots, et jamais deux fois.
// pg_net et pg_cron, absents ici, sont remplacés par de fausses fonctions qui notent les appels.
// Prérequis : npm install --no-save @electric-sql/pglite (dans tests/ ou via NODE_PATH), puis node tests/test_notifs_amis_sql.js
const fs = require("fs"), path = require("path");
let echecs = 0, total = 0;
const ok = (c, m, d) => { total++; console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
(async () => {
  let PGlite;
  try { ({ PGlite } = require("@electric-sql/pglite")); }
  catch (e) { console.log("Postgres en mémoire absent : npm install --no-save @electric-sql/pglite (dans tests/), puis relancer."); process.exit(2); }
  const db = new PGlite(), RACINE = path.join(__dirname, ".."), lire = (f) => fs.readFileSync(path.join(RACINE, "sql", f), "utf8"), NA = "2026-12-28_notifications_amis.sql";
  await db.exec(`create role anon; create role authenticated; alter default privileges in schema public grant execute on functions to anon; create schema extensions;
    create function extensions.gen_random_bytes(n int) returns bytea language sql as $$ select substring(decode(md5(random()::text) || md5(random()::text) || md5(random()::text), 'hex') from 1 for n) $$;
    create table public.sessions (id text primary key, nom text, calendrier jsonb, active boolean default true, created_at timestamptz default now());
    create table public.participants (id text primary key, session_id text references public.sessions(id), groupe text, invite_par text, grille_forcee text, lien_envoye_le timestamptz, created_at timestamptz default now());
    create table public.evenements (id bigserial primary key, participant_id text references public.participants(id), session_id text, visite_id text, grille text, type text, donnees jsonb, created_at timestamptz default now());
    create table public.rappels (token text primary key, participant_id text, grille text, created_at timestamptz default now());
    create function public._jour_paris(t timestamptz) returns date language sql immutable as $$ select (t at time zone 'Europe/Paris')::date $$;
    create schema net; create table net.appels (id serial, url text, headers jsonb, body jsonb); create table net.panne (oui boolean);
    create function net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds int) returns bigint language plpgsql as $$ begin
      if exists (select 1 from net.panne) then raise exception 'pg_net en panne'; end if; insert into net.appels (url, headers, body) values ($1, $2, $3); return 1; end $$;
    create schema cron; create table cron.job (jobname text primary key, schedule text, command text); create table cron.job_run_details (end_time timestamptz);
    create function cron.schedule(a text, b text, c text) returns bigint language sql as $$ insert into cron.job values (a, b, c) on conflict (jobname) do update set schedule = b, command = c; select 1::bigint $$;`);
  await db.exec(lire("2026-12-22_notifications.sql").split("-- ---------- 5. Envoi programmé")[0]);
  for (const f of ["2026-12-21_amis_petits_chevaux.sql", "2026-12-22_conversations.sql", "2026-12-22_parties_abandonnees.sql", "2026-12-22_puissance4.sql", "2026-12-22_derniere_carte.sql", "2026-12-22_echecs.sql", "2026-12-22_bataille_navale.sql",
    "2026-12-23_dames.sql", "2026-12-23_passe_couleur.sql", "2026-12-23_yams.sql", "2026-12-23_szpaki.sql", "2026-12-23_bataille.sql", "2026-12-24_revanche_acceptee.sql", "2026-12-27_regles_navale_szpaki_bataille.sql"]) await db.exec(lire(f));
  await db.exec("create table if not exists public.bac_salons (code text, expire_le timestamptz, max_membres int); create table if not exists public.bac_membres (salon text, joueur text); create table if not exists public.defi_groupes (code text, expire_le timestamptz, max_membres int); create table if not exists public.defi_membres (groupe text, joueur text);");
  // Un appareil abonné avant ce fichier : il ne doit rien recevoir de plus sans l'avoir demandé.
  const cle = "B" + "a".repeat(86), auth = "c".repeat(22), ab = (n) => JSON.stringify({ endpoint: "https://web.push.apple.com/" + n, p256dh: cle, auth });
  await db.exec("insert into public.sessions (id, nom, calendrier) values ('S1', 'ouverte', '{}'); insert into public.participants (id, session_id, groupe) values ('PA', 'S1', 'R'), ('PB', 'S1', 'R'), ('PC', 'S1', 'R'), ('PV', 'S1', 'R')");
  await db.query("select public.q_notif_abonner('PV', $1::jsonb)", [ab("vieux")]);
  await db.exec(lire(NA)); await db.exec(lire(NA));
  ok(true, "le fichier s'installe après les notifications, les amis et les jeux, et se rejoue tel quel");
  const admin = async (q, p) => { await db.exec("reset role"); const r = await db.query(q, p); await db.exec("set role anon"); return r.rows; };
  const v = async (q, p) => (await admin(`select (${q}) as v`, p))[0].v;
  const f = async (nom, ...a) => (await db.query(`select public.${nom}(${a.map((_, i) => "$" + (i + 1)).join(",")}) as r`, a)).rows[0].r;
  await db.exec("set role anon");
  const corps = await admin("select proname, prosrc from pg_proc where proname in ('_p4_prevenir', '_bn_prevenir', '_dm_prevenir', '_ec_prevenir', '_ym_prevenir', '_sz_prevenir')");
  ok(corps.length === 6 && corps.every(c => c.prosrc.split("_notif_parti(").length === 2), "les six jeux sans chrono : la règle « il vient de partir » est ajoutée une seule fois, même rejouée");
  ok((await admin("select jobname, schedule from cron.job order by 1")).map(j => j.jobname + " " + j.schedule).join() === "journal-cron 40 3 * * *,notif-parties */2 * * * *", "rattrapage toutes les deux minutes, ménage du journal chaque nuit");
  const html = fs.readFileSync(path.join(RACINE, "index.html"), "utf8"), table = (nom) => { const m = html.match(new RegExp("const " + nom + " = (\\{[^}]*\\})")); return new Function("return " + m[1])(); };
  const LIB = table("LIB_JEU_AMIS"), NOM = table("NOM_JEU"), faux = [];
  for (const j of Object.keys(LIB)) if ((await v("public._notif_jeu($1, true)", [j])) !== LIB[j] || (await v("public._notif_jeu($1, false)", [j])) !== NOM[j]) faux.push(j);
  ok(faux.length === 0 && Object.keys(LIB).length === 17, "les noms des 17 jeux sont les mêmes que dans l'application", faux);
  const interdits = []; for (const q of ["select * from public.notif_parties", "select * from public._notif_a_dire()", "select public._notif_appeler()", "select * from public.notif_abonnements"]) await db.query(q).then(() => interdits.push(q), () => {});
  ok(interdits.length === 0, "un joueur ne peut ni lire ces tables, ni appeler les fonctions internes", interdits);

  console.log("Abonnement et choix");
  const secret = await v("select valeur from public.notif_reglages where cle = 'secret'"), J = { A: "appareil-alice", B: "appareil-bob-1", C: "appareil-chloe" }, PS = { A: "Alice", B: "Bob", C: "Chloé" }, amis = {}, lien = {};
  const app = async (n) => (await admin("select joueur, grille, parties from public.notif_abonnements where endpoint like '%/' || $1", [n]))[0];
  ok(JSON.stringify(await app("vieux")) === JSON.stringify({ joueur: null, grille: true, parties: false }), "appareil déjà abonné : toujours la grille du jour, rien d'autre");
  await f("q_notif_abonner", "PV", ab("vieux")); ok((await app("vieux")).parties === false, "page d'avant (deux arguments) : ses choix ne changent pas");
  await f("q_notif_abonner", "PB", ab("b1"), J.B, JSON.stringify({ grille: false, parties: true })); await f("q_notif_abonner", "PC", ab("c1"), J.C, JSON.stringify({ grille: true, parties: false }));
  const b1 = await app("b1"); ok(b1.joueur === J.B && !b1.grille && b1.parties, "Bob ne demande que les parties", b1);
  await f("q_notif_abonner", "PB", ab("b1")); ok((await app("b1")).joueur === J.B && (await app("b1")).parties, "réabonné sans choix ni joueur : ils restent");
  const traces = async (p) => (await admin("select donnees from public.evenements where participant_id = $1 and type = 'notification' order by id", [p])).map(e => e.donnees);
  ok(JSON.stringify(await traces("PB")) === JSON.stringify([{ action: "activee", grille: false, parties: true }]), "une seule trace « activee », avec ses choix", await traces("PB"));
  await f("q_notif_abonner", "PC", ab("c1"), J.C, JSON.stringify({ grille: true, parties: true })); await f("q_notif_abonner", "PC", ab("c1"), J.C, JSON.stringify({ grille: true, parties: false }));
  ok((await traces("PC")).map(t => t.action + t.parties).join() === "activeefalse,choixtrue,choixfalse", "changer d'avis laisse une trace « choix »");
  const auj = await v("public._jour_paris(now())::text"), heure = await v("extract(hour from (now() at time zone 'Europe/Paris'))::int");
  await admin("update public.sessions set calendrier = jsonb_build_object($1::text, 'g1')", [auj]); await admin("update public.notif_reglages set valeur = $1 where cle = 'heure'", [String(heure)]);
  ok((await f("n_a_envoyer", secret)).appareils.map(a => a.p).sort().join() === "PC,PV", "la grille du jour ne part qu'aux appareils qui l'ont demandée");

  console.log("Invitation");
  for (const k in J) amis[k] = (await f("am_profil", J[k], PS[k])).code;
  for (const [x, y] of [["A", "B"], ["A", "C"], ["B", "C"]]) { await f("am_ajouter", J[x], amis[y]); await f("am_ajouter", J[y], amis[x]); }
  lien.B = await v("select id from public.amis_liens where (a = $1 and b = $2) or (a = $2 and b = $1)", [J.A, J.B]); lien.C = await v("select id from public.amis_liens where (a = $1 and b = $2) or (a = $2 and b = $1)", [J.A, J.C]);
  // parti : page fermée il y a « s » secondes, départ signalé. eteint : plus rien reçu de lui, sans signal de départ.
  const parti = (k, s = 3600) => admin("update public.amis_profils set vu_le = now() - $2 * interval '1 second', parti_le = now() - $2 * interval '1 second' + interval '1 millisecond' where joueur = $1", [J[k], s]);
  const present = (k) => admin("update public.amis_profils set vu_le = now(), parti_le = null where joueur = $1", [J[k]]);
  const appels = () => v("select count(*)::int from net.appels"), envois = async () => (await f("n_parties", secret)).appareils, raz = async () => { for (const q of ["truncate public.notif_parties", "truncate net.appels", "delete from public.amis_invitations"]) await admin(q); };
  // L'heure lue par la règle est remplacée (midi, puis la nuit plus bas) : le test dit la même chose à toute heure.
  const regle = await v("select pg_get_functiondef('public._notif_a_dire()'::regprocedure)"), HEURE = /extract\(hour from \(now\(\) at time zone 'Europe\/Paris'\)\)/i;
  ok(HEURE.test(regle), "la règle lit l'heure de Paris"); const aHeure = (h) => admin(regle.replace(HEURE, String(h))); await aHeure(12);
  const vieillir = (min) => admin("update public.notif_parties set envoyee_le = envoyee_le - $1 * interval '1 minute'", [min]);
  await parti("B"); await parti("C");
  let c = (await f("p4_creer", J.A, "Alice", 0)).code; await raz();
  await f("am_inviter", J.A, [lien.B, lien.C], "puissance", c);
  ok((await appels()) >= 1, "Alice invite Bob, qui n'est pas là : la fonction d'envoi est appelée tout de suite");
  const ap = (await admin("select * from net.appels order by id limit 1"))[0]; ok(/functions\/v1\/notif-quotidien$/.test(ap.url) && ap.body.genre === "parties" && ap.headers["x-notif-secret"] === secret, "… avec le secret et « genre : parties »");
  ok((await f("n_parties", "x".repeat(48))).ok === false && (await f("n_parties", null)).ok === false && (await f("n_parties_resultat", "x".repeat(48), [], ["https://web.push.apple.com/b1"])).ok === false && (await app("b1")), "sans le secret : aucune liste, aucun effet");
  let e = await envois();
  ok(e.length === 1 && e[0].endpoint.endsWith("/b1") && e[0].p === "PB" && e[0].jeu === "puissance" && e[0].code === c && e[0].genre === "invitation", "un seul message, pour Bob : Chloé n'a pas demandé les parties", e);
  ok(e[0].titre === "Alice t'invite à jouer" && e[0].texte === "Puissance 4 : touche pour rejoindre la partie.", "→ « " + e[0].titre + " » / « " + e[0].texte + " »");
  ok((await envois()).length === 0, "deuxième appel : rien, le message n'est jamais donné deux fois");
  await f("am_inviter", J.A, [lien.B], "puissance", c); ok((await envois()).length === 0, "Alice insiste pour la même partie : pas de second message avant 10 minutes");
  ok(JSON.stringify(await f("am_prevenables", J.A, [lien.B, lien.C])) === JSON.stringify([lien.B]) && (await f("am_prevenables", J.C, [lien.B])).length === 0 && (await f("am_prevenables", null, [lien.B])).length === 0, "Alice sait que Bob sera prévenu, pas Chloé ; un autre joueur n'apprend rien de cette amitié");
  await raz(); await present("B"); await f("am_inviter", J.A, [lien.B], "puissance", c);
  ok((await appels()) === 0 && (await envois()).length === 0, "Bob est dans Quotidien : le bandeau suffit, pas de notification");
  await f("am_pouls", J.B, "amis", false); await parti("B", -1); await admin("update public.amis_profils set parti_le = vu_le + interval '1 second' where joueur = $1", [J.B]);
  ok((await envois()).length === 0, "il a vu le bandeau puis il est parti : pas de rappel");
  await raz(); await admin("update public.amis_profils set vu_le = now() - interval '20 seconds', parti_le = null where joueur = $1", [J.B]); await f("am_inviter", J.A, [lien.B], "puissance", c);
  ok((await envois()).length === 0, "Bob vient de disparaître sans prévenir (20 s) : on le croit encore là…");
  await admin("update public.amis_profils set vu_le = vu_le - interval '20 seconds' where joueur = $1", [J.B]); await admin("select public._notif_appeler()");
  ok((await appels()) === 1 && (await envois()).length === 1, "… et le rattrapage le prévient ensuite");
  await raz(); await parti("B"); await admin("insert into net.panne values (true)"); const r = await f("am_inviter", J.A, [lien.B], "puissance", c); await admin("truncate net.panne");
  ok(r.ok && r.envoyees === 1 && (await envois()).length === 1, "envoi en panne : l'invitation passe quand même, et le message part au rattrapage", r);
  await raz(); await f("am_inviter", J.A, [lien.B], "puissance", c); await admin("update public.amis_invitations set expire_le = now() - interval '1 second'"); ok((await envois()).length === 0, "invitation expirée : rien");
  await raz(); await f("am_inviter", J.A, [lien.B], "puissance", c); await admin("insert into public.amis_blocages (qui, cible, pseudo) values ($1, $2, 'Alice')", [J.B, J.A]); ok((await envois()).length === 0, "Bob a bloqué Alice : rien"); await admin("delete from public.amis_blocages");
  await raz(); for (let i = 0; i < 12; i++) await admin("insert into public.notif_parties (vers, de, jeu, code, genre) values ($1, $2, 'dames', $3, 'invitation')", [J.B, J.A, "X" + i]);
  await f("am_inviter", J.A, [lien.B], "puissance", c); ok((await envois()).length === 0, "plus de 10 messages en une heure à cause du même ami : on s'arrête là");

  console.log("À toi de jouer");
  const tour = async (nom, joue, jeu, attendu) => { await vieillir(3); await parti("B", 3); await joue(); const x = await envois(); const m = x.find(y => y.jeu === jeu);
    ok(x.length === 1 && m && m.genre === "tour" && m.titre === "À toi de jouer" && m.texte === attendu, nom + " : Bob, parti depuis 3 secondes, est prévenu → « " + (m && m.texte) + " »", x); };
  await raz(); await f("p4_rejoindre", c, J.B, "Bob"); await raz();
  const jouerP4 = async (k, col) => { const s = (await admin("select partie, length(coups) as n from public.p4_salons where code = $1", [c]))[0]; return f("p4_jouer", c, J[k], s.partie, s.n, col); };
  const aQui = async () => (await v("select (s.premier + length(s.coups)) % 2 from public.p4_salons s where code = $1", [c])) === (await v("select siege from public.p4_membres where salon = $1 and joueur = $2", [c, J.A])) ? "A" : "B";
  if (await aQui() === "B") await jouerP4("B", 0);
  await raz(); let jr; await tour("puissance 4", async () => { jr = await jouerP4("A", 3); }, "puissance", "Alice t'attend au puissance 4."); if (!jr || !jr.ok) ok(false, "coup joué", jr);
    ok((await envois()).length === 0, "une fois par tour, pas plus");
    await parti("A"); await jouerP4("B", 0); await parti("B", 3); await jouerP4("A", 3); ok((await envois()).length === 0, "Bob répond, Alice rejoue dans la foulée : pas de nouveau message avant 2 minutes…"); await vieillir(3); ok((await envois()).length === 1, "… puis il part, si c'est toujours à lui");
    await jouerP4("B", 1); await parti("B", 3); await raz(); await jouerP4("A", 5); await f("am_pouls", J.B, "puissance", false); await jouerP4("B", 1); await admin("update public.amis_profils set parti_le = vu_le + interval '1 millisecond' where joueur = $1", [J.B]); ok((await envois()).length === 0, "Bob a déjà rejoué : on ne lui dit pas que c'est à lui");
  // Dames, échecs, navale, yams et Szpaki passent par leur propre fonction _prevenir : on l'appelle dans une vraie partie en cours.
  for (const [jeu, p, nom, creer] of [["dames", "dm", "aux dames", () => f("dm_creer", J.A, "Alice", 0)], ["navale", "bn", "à la bataille navale", () => f("bn_creer", J.A, "Alice", 0)], ["echecs", "ec", "aux échecs", () => f("ec_creer", J.A, "Alice", 0, "duel")], ["yams", "ym", "au yams", () => f("ym_creer", J.A, "Alice", 259200, 2)], ["szpaki", "sz", "à Szpaki", () => f("sz_creer", J.A, "Alice", 259200, 2, 11)]]) {
    const cr = await creer(), k = cr.code; if (!k) { ok(false, jeu + " : création", cr); continue; }
    await f(p + "_rejoindre", k, J.B, "Bob"); if (p === "ym" || p === "sz") await f(p + "_demarrer", k, J.A, 0).catch(() => {});
    if (p === "dm") await admin("update public.dm_salons set premier = (select siege from public.dm_membres where salon = $1 and joueur = $2) where code = $1", [k, J.B]);
    if (p === "ec") await admin("update public.echecs_parties set blanc = $2, noir = $3 where salon = $1", [k, J.B, J.A]);
    if (p === "ym" || p === "sz") await admin(`update public.${p}_salons set tour = (select siege from public.${p}_membres where salon = $1 and joueur = $2) where code = $1`, [k, J.B]); if (p === "sz") await admin("update public.sz_salons set phase = 'jeu' where code = $1", [k]);
    await raz(); await tour(jeu, () => admin(p === "ec" ? "select public._ec_prevenir($1, $2, $3)" : p === "ym" || p === "sz" ? `select public._${p}_prevenir($1, $2, false)` : `select public._${p}_prevenir($1, $2)`, p === "ec" ? [k, J.A, J.B] : [k, J.A]), jeu, "Alice t'attend " + nom + ".");
    amis[jeu] = k;
  }
  // Partie finie : « Rejouer » prévient l'ami parti, avec ses mots à lui, même la nuit ; un toucher suffira (voir test_revanche_parcours.js).
  await aHeure(2); const fini = (await v("select partie from public.p4_salons where code = $1", [c])); await f("p4_abandonner", c, J.B, fini); await raz(); await parti("B"); await admin("update public.p4_membres set vu_le = now() - interval '1 hour' where salon = $1 and joueur = $2", [c, J.B]);
  const rj = await f("rv_repondre", "puissance", c, J.A, fini, true, null); e = await envois(); ok(rj.ok && !rj.lancee && e.length === 1 && e[0].genre === "rejouer" && e[0].code === c && e[0].titre === "Alice veut rejouer" && e[0].texte === "Puissance 4 : touche pour relancer la partie.", "« Rejouer » → « " + (e[0] || {}).titre + " » / « " + (e[0] || {}).texte + " »", [rj.ok, e]);
  await aHeure(12);
  await raz(); await parti("B"); await aHeure(2);
  await admin("select public._dm_prevenir($1, $2)", [amis.dames, J.A]); await admin("select public._ec_prevenir($1, $2, $3)", [amis.echecs, J.A, J.B]);
  ok((await envois()).length === 0, "à 2 h du matin : « à toi de jouer » attend");
  const c2 = (await f("bn_creer", J.A, "Alice", 0)).code; await f("am_inviter", J.A, [lien.B], "navale", c2); e = await envois(); ok(e.length === 1 && e[0].genre === "invitation" && e[0].code === c2, "une invitation, elle, part tout de suite", e);
  await aHeure(8); e = await envois(); ok(e.length === 1 && e[0].titre === "À toi de jouer" && /^2 parties t'attendent : (Dames, Échecs|Échecs, Dames)\.$/.test(e[0].texte) && e[0].jeu === null && e[0].code === null, "à 8 h : un seul message pour les deux parties → « " + (e[0] || {}).texte + " »", e);
  await aHeure(12);
  // Conversation : la carte de partie invite aussi, par m_partie.
  await raz(); await parti("B"); const conv = await f("m_ouvrir", J.A, [lien.B], null), idConv = conv.id; const c3 = (await f("dm_creer", J.A, "Alice", 0)).code;
  if (idConv) { const mp = await f("m_partie", J.A, idConv, "dames", c3); e = await envois(); ok(mp.ok && e.length === 1 && e[0].code === c3 && e[0].texte === "Dames : touche pour rejoindre la partie.", "invitation posée dans une conversation : prévenu aussi", [mp, e]); } else ok(false, "conversation ouverte", conv);

  console.log("Compte rendu d'envoi");
  await admin("delete from public.evenements"); await f("n_parties_resultat", secret, ["https://web.push.apple.com/b1"], []); await f("n_parties_resultat", secret, ["https://web.push.apple.com/b1"], []);
  ok(JSON.stringify(await traces("PB")) === JSON.stringify([{ genre: "parties", action: "envoyee" }]), "une trace « envoyee » au plus toutes les 3 heures", await traces("PB"));
  await admin("insert into public.evenements (participant_id, session_id, type, donnees, created_at) values ('PB', 'S1', 'visite', '{}', now() - interval '2 days')");
  ok((await f("q_visite", "PB", "v1", "lien_personnel", null, "g1", "app")).classe === "retour_notification", "sa visite suivante est classée « retour_notification », jamais « spontané »");
  await f("n_parties_resultat", secret, [], ["https://web.push.apple.com/b1"]); ok(!(await app("b1")), "appareil disparu : abonnement retiré");
  await raz(); await f("am_inviter", J.A, [lien.B], "puissance", c2); ok((await appels()) === 0, "plus aucun appareil : plus aucun appel");
  console.log(echecs ? `\n${echecs} échec(s) sur ${total}` : `\nNotifications entre amis, SQL : ${total} vérifications passent.`);
  process.exit(echecs ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
