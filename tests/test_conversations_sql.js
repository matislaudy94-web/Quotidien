// CONVERSATIONS entre amis : les vraies fonctions SQL (sql/2026-12-22_conversations.sql) sur un Postgres en mémoire.
// Qui peut lire et écrire, historique gardé, groupes, blocage, signalement, parties et bilans, droits.
// Prérequis : npm install --no-save @electric-sql/pglite (dans tests/ ou via NODE_PATH), puis node tests/test_conversations_sql.js
const fs = require("fs"), path = require("path");
let echecs = 0, total = 0;
const ok = (c, m, d) => { total++; console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
(async () => {
  let PGlite;
  try { ({ PGlite } = require("@electric-sql/pglite")); }
  catch (e) { console.log("Postgres en mémoire absent : npm install --no-save @electric-sql/pglite (dans tests/), puis relancer."); process.exit(2); }
  const db = new PGlite(), lire = (f) => fs.readFileSync(path.join(__dirname, "..", "sql", f), "utf8");
  await db.exec("create role anon; create role authenticated;");
  await db.exec(lire("2026-12-21_amis_petits_chevaux.sql")); await db.exec(lire("2026-12-22_conversations.sql")); await db.exec(lire("2026-12-22_conversations.sql"));
  ok(true, "le fichier SQL s'installe après celui des amis, et se rejoue tel quel");
  // Petit bac et Défi : tables réduites aux colonnes lues par les bilans.
  await db.exec(`create table public.bac_salons (code text primary key, max_membres int default 6, expire_le timestamptz default now() + interval '1 day'); create table public.bac_membres (salon text, joueur text, pseudo text);
    create table public.bac_manches (id bigint primary key, salon text, close_le timestamptz); create table public.bac_reponses (manche bigint, joueur text, total numeric);
    create table public.defi_groupes (code text primary key, max_membres int default 6, expire_le timestamptz default now() + interval '1 day'); create table public.defi_membres (groupe text, joueur text, pseudo text);
    create table public.defi_manches (id bigint primary key, groupe text, statut text); create table public.defi_resultats (manche bigint, joueur text, paliers int, temps_ms int, termine_le timestamptz);
    create function public._g_statut(m bigint) returns text language sql stable as $$ select statut from public.defi_manches where id = m $$;`);
  const un = async (q, p) => (await db.query(q, p)).rows[0].r, admin = async (q) => { await db.exec("reset role"); const r = await db.query(q); await db.exec("set role anon"); return r.rows; };
  const f = (nom, ...a) => un(`select public.${nom}(${a.map((_, i) => "$" + (i + 1)).join(",")}) as r`, a);
  await db.exec("set role anon");
  const J = { A: "appareil-alice", B: "appareil-bob-1", C: "appareil-chloe", D: "appareil-david", M: "appareil-max-1" }, code = {};
  for (const [k, n] of [["A", "Alice"], ["B", "Bob"], ["C", "Chloé"], ["D", "David"], ["M", "Max"]]) code[k] = (await f("am_profil", J[k], n)).code;
  const amis = async (x, y) => { await f("am_ajouter", J[x], code[y]); await f("am_ajouter", J[y], code[x]); };
  await amis("A", "B"); await amis("A", "C"); await amis("B", "M"); await amis("A", "M");
  const pouls = (k) => f("am_pouls", J[k], "amis", true), lien = async (k, n) => (await pouls(k)).amis.find(x => x.pseudo === n).lien;
  const plusTard = () => admin("update public.conv_messages set cree_le = cree_le - interval '40 seconds'");   // contourne le débit entre deux envois
  const dire = async (k, c, t) => { await plusTard(); return f("m_dire", J[k], c, t); }, voir = (k, c, ap, av) => f("m_messages", J[k], c, ap || null, av || null);

  console.log("À deux");
  const duo = (await f("m_ouvrir", J.A, [await lien("A", "Bob")], "")).id, duo2 = (await f("m_ouvrir", J.B, [await lien("B", "Alice")], "")).id;
  ok(duo && duo === duo2, "ouverte par Alice ou par Bob, c'est la même conversation");
  ok((await pouls("A")).conversations.length === 0 && (await pouls("B")).conversations.length === 0, "sans message, elle n'apparaît dans aucune liste");
  await dire("A", duo, "  Salut   Bob\n ça va ? "); await dire("A", duo, "quel connard ce dé");
  const pB = await pouls("B"), cB = pB.conversations[0];
  ok(pB.non_lus === 2 && cB.non_lus === 2 && cB.dernier.pseudo === "Alice" && !cB.dernier.moi && cB.membres.find(m => !m.moi).en_ligne === true, "Bob voit la conversation, 2 messages non lus et Alice en ligne", pB);
  ok((await pouls("A")).non_lus === 0, "ses propres messages ne comptent pas comme non lus");
  const vB = await voir("B", duo);
  ok(vB.messages.map(m => m.texte).join("|") === "Salut Bob ça va ?|quel ******* ce dé" && (await pouls("B")).non_lus === 0, "Bob lit les deux messages (espaces nettoyés, insulte masquée) ; plus rien de non lu", vB.messages);
  ok(!/appareil/.test(JSON.stringify([vB, pB])), "aucun identifiant d'appareil ne sort");
  ok((await voir("C", duo)).raison === "pas_membre" && (await dire("C", duo, "coucou")).raison === "pas_membre" && (await f("m_ajouter", J.C, duo, [await lien("C", "Alice")])).raison === "pas_membre" && (await f("m_partie", J.C, duo, "chevaux", "AAAAAA")).raison === "pas_membre", "Chloé, qui n'en est pas, ne peut ni lire, ni écrire, ni inviter, ni lancer une partie");
  ok((await f("m_ouvrir", J.B, [await lien("A", "Chloé")], "")).raison === "plus_amis" && (await f("m_ouvrir", J.D, [], "")).raison === "plus_amis", "on n'ouvre une conversation qu'avec ses propres amis");
  await plusTard(); await f("m_dire", J.A, duo, "un"); ok((await f("m_dire", J.A, duo, "deux")).raison === "trop_vite" && (await dire("A", duo, " ")).raison === "vide" && (await dire("A", duo, "x".repeat(500))).ok && (await voir("A", duo)).messages.pop().texte.length === 300, "débit d'un message par seconde, message vide refusé, 300 caractères au plus");
  await admin(`insert into public.conv_messages (conversation, joueur, pseudo, genre, texte, cree_le) select ${duo}, '${J.B}', 'Bob', 'texte', 'n' || g, now() - interval '100 days' from generate_series(1, 90) g`);
  const p1 = await voir("A", duo), p2 = await voir("A", duo, null, p1.messages[0].id), p3 = await voir("A", duo, null, p2.messages[0].id);
  ok(p1.messages.length === 40 && p2.messages.length === 40 && p3.messages.length === 14 && p3.messages[0].texte === "Salut Bob ça va ?" && p2.messages[39].id < p1.messages[0].id, "vieux de 100 jours, tout est encore là : on remonte par pages de 40 jusqu'au premier message", [p1.messages.length, p2.messages.length, p3.messages.length]);
  ok((await voir("A", duo, p1.dernier)).messages.length === 0, "la sonde ne renvoie que les nouveaux messages");
  await admin(`insert into public.conv_messages (conversation, joueur, pseudo, genre, texte, cree_le) select ${duo}, '${J.B}', 'Bob', 'texte', 'm' || g, now() - interval '1 day' from generate_series(1, 2050) g`); await dire("A", duo, "fin");
  ok(Number((await admin(`select count(*) as n from public.conv_messages where conversation = ${duo}`))[0].n) === 2000, "au-delà de 2 000 messages écrits, les plus anciens partent");

  console.log("Parties");
  const s = (await f("c_creer", J.A, "Alice", "")).code; await f("c_rejoindre", s, J.B, "Bob");
  ok((await f("m_partie", J.C, duo, "chevaux", s)).raison === "pas_membre" && (await f("m_partie", J.A, duo, "chevaux", "ZZZZZZ")).raison === "salon" && (await f("m_partie", J.A, duo, "poker", s)).raison === "salon", "carte refusée : pas de la conversation, salon inconnu, jeu inconnu");
  const c1 = await f("m_partie", J.A, duo, "chevaux", s), c2 = await f("m_partie", J.A, duo, "chevaux", s), inv = (await pouls("B")).invitations;
  ok(c1.ok && c1.envoyees === 1 && c1.id === c2.id && inv.length === 1 && inv[0].code === s && inv[0].de === "Alice", "une seule carte par salon, et Bob reçoit l'invitation une seule fois", [c1, c2, inv]);
  const carte = async (k) => (await voir(k, duo)).messages.find(m => m.id === c1.id);
  let k1 = await carte("B"); ok(k1.salon.ouvert && k1.salon.membre && k1.salon.nb === 2 && k1.bilan.n === 0, "la carte dit que le salon est ouvert, combien ils sont, et que Bob y est déjà", k1);
  await admin(`update public.chevaux_salons set partie = 3, etat = '{"gagnant":0}', finie_le = now() where code = '${s}'; `); await admin(`update public.chevaux_membres set parties = 3, victoires = case when joueur = '${J.A}' then 2 else 1 end where salon = '${s}'`);
  const v3 = await voir("B", duo); k1 = v3.messages.find(m => m.id === c1.id);
  ok(k1.bilan.n === 3 && k1.bilan.scores[0].pseudo === "Alice" && k1.bilan.scores[0].v === 2 && k1.bilan.scores[1].moi && v3.parties[0].bilan.n === 3, "après 3 parties : bilan 2 à 1", k1);
  await f("c_quitter", s, J.B); ok((await carte("A")).bilan.scores.find(x => x.pseudo === "Bob").v === 1, "Bob quitte le salon : son score reste dans le bilan");
  await admin(`delete from public.chevaux_salons where code = '${s}'`); k1 = await carte("A"); ok(k1.bilan.n === 3 && !k1.salon.ouvert, "salon effacé : le bilan reste, la carte n'est plus ouvrable", k1);
  await admin(`insert into public.bac_salons (code) values ('BACBAC')`); await admin(`insert into public.bac_membres values ('BACBAC', '${J.A}', 'Alice'), ('BACBAC', '${J.B}', 'Bob')`);
  await admin(`insert into public.bac_manches values (1, 'BACBAC', now()), (2, 'BACBAC', now()), (3, 'BACBAC', null)`); await admin(`insert into public.bac_reponses values (1, '${J.A}', 8), (1, '${J.B}', 5), (2, '${J.A}', 4), (2, '${J.B}', 4), (3, '${J.A}', 9)`);
  await admin(`insert into public.defi_groupes (code) values ('DEFDEF')`); await admin(`insert into public.defi_membres values ('DEFDEF', '${J.A}', 'Alice'), ('DEFDEF', '${J.B}', 'Bob')`);
  await admin(`insert into public.defi_manches values (1, 'DEFDEF', 'terminee'), (2, 'DEFDEF', 'en_cours')`); await admin(`insert into public.defi_resultats values (1, '${J.A}', 3, 9000, now()), (1, '${J.B}', 3, 8000, now()), (2, '${J.A}', 5, 1, now())`);
  await f("m_partie", J.B, duo, "bac", "BACBAC"); await f("m_partie", J.B, duo, "defi", "DEFDEF");
  const pal = Object.fromEntries((await voir("A", duo)).palmares.map(x => [x.jeu, x])), sc = (x) => x.n + ":" + x.scores.map(y => y.pseudo + y.v).join(",");
  ok(sc(pal.bac) === "2:Alice2,Bob1" && sc(pal.defi) === "1:Bob1,Alice0" && sc(pal.chevaux) === "3:Alice2,Bob1", "palmarès par jeu : manches finies seulement ; égalité au petit bac gagnée par les deux ; au Défi, le plus rapide gagne", pal);

  console.log("Groupe");
  const g = (await f("m_ouvrir", J.A, [await lien("A", "Bob"), await lien("A", "Chloé")], "Les  Champions")).id, vG = await voir("C", g);
  ok(g !== duo && vG.nom === "Les Champions" && vG.membres.length === 3 && vG.messages[0].genre === "info" && vG.messages[0].texte === "a créé la conversation" && (await pouls("C")).non_lus === 0 && (await pouls("C")).conversations[0].id === g, "groupe à trois, visible tout de suite chez chacun, sans compter comme un message");
  ok(vG.membres.find(m => m.pseudo === "Alice").en_ligne === true && vG.membres.find(m => m.pseudo === "Bob").en_ligne === null, "Chloé ne voit pas si Bob est en ligne : ils ne sont pas amis");
  await dire("A", g, "avant Max"); const aj = await f("m_ajouter", J.B, g, [await lien("B", "Max")]); await dire("C", g, "bienvenue");
  const vM = await voir("M", g);
  ok(aj.ok && aj.id === g && vM.messages.map(m => m.texte).join("|") === "a ajouté Max|bienvenue" && (await voir("A", g)).messages.length === 4, "Bob ajoute son ami Max : Max lit à partir de son arrivée, les autres gardent tout", vM.messages);
  ok((await voir("M", g, null, 999999)).messages.length === 2, "en remontant l'historique, Max ne voit pas davantage");
  ok((await f("m_ajouter", J.B, g, [await lien("B", "Max")])).raison === "deja" && (await f("m_ajouter", J.B, g, [999])).raison === "deja", "déjà membre, ou lien inconnu : refusé");
  const g2 = await f("m_ajouter", J.A, duo, [await lien("A", "Chloé")]);
  ok(g2.ok && g2.id !== duo && (await voir("C", g2.id)).messages.length === 1 && (await voir("C", g2.id)).membres.length === 3 && (await voir("C", duo)).raison === "pas_membre", "inviter quelqu'un dans une conversation à deux crée un groupe neuf : les messages privés ne sont pas montrés");
  await f("m_quitter", J.C, g); ok((await voir("C", g)).raison === "pas_membre" && (await voir("A", g)).messages.pop().texte === "a quitté la conversation" && !(await pouls("C")).conversations.some(x => x.id === g), "Chloé quitte : elle ne lit plus rien, les autres le voient");
  for (const k of ["A", "B", "M"]) await f("m_quitter", J[k], g); ok(!(await admin(`select 1 from public.conv_fils where id = ${g}`)).length, "le dernier parti, la conversation est effacée");
  await admin(`insert into public.amis_profils (joueur, code, pseudo) select 'copain-num-' || g, 'COP' || g, 'Copain' || g from generate_series(1, 9) g`); await admin(`insert into public.amis_liens (a, b) select '${J.D}', 'copain-num-' || g from generate_series(1, 9) g`);
  const ld = (await pouls("D")).amis.map(x => x.lien);
  const g8 = await f("m_ouvrir", J.D, ld.slice(0, 7), ""); ok((await f("m_ouvrir", J.D, ld.slice(0, 8), "")).raison === "complet" && g8.ok && (await f("m_ajouter", J.D, g8.id, ld.slice(7, 8))).raison === "complet", "8 joueurs au plus");

  console.log("Effacer, bloquer, signaler");
  await f("m_quitter", J.B, duo); ok(!(await pouls("B")).conversations.some(x => x.id === duo) && (await voir("B", duo)).messages.length === 0 && (await voir("A", duo)).messages.length === 40, "Bob efface la conversation : elle disparaît chez lui, pas chez Alice");
  await dire("A", duo, "tu es là ?"); ok((await pouls("B")).conversations.find(x => x.id === duo).non_lus === 1 && (await voir("B", duo)).messages.length === 1, "un nouveau message la fait revenir, sans les anciens");
  const max = (await f("m_ouvrir", J.A, [await lien("A", "Max")], "")).id; await dire("M", max, "message gênant"); await dire("M", g2.id, "x");
  const tri = (await f("m_ouvrir", J.A, [await lien("A", "Max"), await lien("A", "Bob")], "")).id; await dire("M", tri, "dans le groupe");
  const mid = (await voir("A", max)).messages[0].id, sig = await f("am_signaler", J.A, { conversation: max, message: mid }, "insultes", true), ligne = (await admin("select * from public.signalements"))[0];
  ok(sig.ok && ligne.cible === J.M && JSON.stringify(ligne.messages) === '["message gênant"]' && ligne.salon === null, "signaler depuis un message : les messages de cette conversation seulement sont joints", ligne);
  ok(!(await pouls("A")).conversations.some(x => x.id === max) && (await dire("M", max, "réponds")).raison === "plus_amis" && (await voir("M", max)).ouverte === false && (await voir("M", max)).messages.length === 1, "Max bloqué : la conversation disparaît chez Alice, Max ne peut plus y écrire mais relit la sienne");
  ok(!(await voir("A", tri)).messages.some(m => m.pseudo === "Max") && (await voir("B", tri)).messages.some(m => m.texte === "dans le groupe") && (await pouls("A")).conversations.find(x => x.id === tri).non_lus === 0, "dans un groupe commun, Alice ne voit plus les messages de Max ; Bob, si");
  ok((await f("m_ajouter", J.B, g2.id, [await lien("B", "Max")])).raison === "refuse", "Bob ne peut pas ajouter Max à un groupe où Alice l'a bloqué");
  ok((await f("am_signaler", J.C, { conversation: tri, message: 1 }, "autre", false)).raison === "inconnu" && (await f("am_bloquer", J.A, { conversation: g2.id, membre: (await voir("A", g2.id)).membres.find(m => m.pseudo === "Chloé").id })).ok, "on ne vise que les membres de ses propres conversations ; un membre se bloque par son numéro");
  await f("am_retirer", J.A, await lien("A", "Bob")); ok((await dire("A", duo, "encore ?")).raison === "plus_amis" && (await voir("A", duo)).messages.length === 40, "Bob retiré des amis : on ne s'écrit plus, l'historique reste");
  await amis("A", "B"); ok((await f("m_ouvrir", J.A, [await lien("A", "Bob")], "")).id === duo && (await dire("A", duo, "de retour")).ok, "de nouveau amis : la même conversation reprend");
  await db.exec("reset role");
  const d = (await db.query("select bool_or(has_table_privilege('anon', c.oid, 'select') or has_table_privilege('anon', c.oid, 'insert')) as t, bool_and(c.relrowsecurity) as rls, count(*)::int as n from pg_class c where c.relname in ('conv_fils', 'conv_membres', 'conv_messages')")).rows[0];
  const e = (await db.query("select bool_or(has_function_privilege('anon', oid, 'execute')) filter (where proname like '\\_conv%') as interne, bool_and(has_function_privilege('anon', oid, 'execute')) filter (where proname like 'm\\_%') as publique, count(*) filter (where proname like 'm\\_%')::int as n from pg_proc where pronamespace = 'public'::regnamespace")).rows[0];
  ok(!d.t && d.rls && d.n === 3 && !e.interne && e.publique && e.n === 6, "tables et fonctions internes fermées à la clé publique, les 6 fonctions m_* ouvertes", [d, e]);
  console.log(`\n${total - echecs}/${total} vérifications réussies`);
  await db.close(); process.exit(echecs ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
