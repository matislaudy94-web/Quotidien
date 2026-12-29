// DÉCOUVRIR LES AUTRES JEUX : sql/2026-12-29_decouvrir.sql joué sur un Postgres en mémoire, avec les vraies fonctions des amis et du
// puissance 4 : qui est inscrit, rattaché à qui, et qui devient ami avec qui (ou pas).
// Prérequis : npm install --no-save @electric-sql/pglite (dans tests/ ou via NODE_PATH), puis node tests/test_decouvrir_sql.js
const fs = require("fs"), path = require("path");
let echecs = 0, total = 0;
const ok = (c, m, d) => { total++; console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
(async () => {
  let PGlite;
  try { ({ PGlite } = require("@electric-sql/pglite")); }
  catch (e) { console.log("Postgres en mémoire absent : npm install --no-save @electric-sql/pglite (dans tests/), puis relancer."); process.exit(2); }
  const db = new PGlite(), lire = (f) => fs.readFileSync(path.join(__dirname, "..", "sql", f), "utf8"), F = "2026-12-29_decouvrir.sql";
  // Tables du test et q_rejoindre : comme dans la base en ligne (relevé du 29/12/2026).
  await db.exec(`create role anon; create role authenticated; alter default privileges in schema public grant execute on functions to anon;
    create table public.sessions (id text primary key, active boolean default true, created_at timestamptz default now());
    create table public.participants (id text primary key, session_id text references public.sessions(id), groupe text check (groupe in ('R', 'S', 'invite', 'organique')), invite_par text references public.participants(id), grille_forcee text, lien_envoye_le timestamptz, created_at timestamptz default now());
    create table public.evenements (id bigserial primary key, participant_id text references public.participants(id), session_id text, type text, donnees jsonb, created_at timestamptz default now());
    create function public._nouvel_id() returns text language sql as $$ select upper(substr(md5(random()::text), 1, 8)) $$;
    create function public.q_rejoindre(p_invite_par text) returns jsonb language plpgsql security definer set search_path to '' as $$
    declare inviteur public.participants; sid text; g text; nid text; n int;
    begin
      if p_invite_par is not null then select * into inviteur from public.participants where id = upper(p_invite_par); end if;
      if inviteur.id is not null then sid := inviteur.session_id; g := 'invite';
      else select id into sid from public.sessions where active order by created_at desc limit 1; g := 'organique'; end if;
      if sid is null then return jsonb_build_object('ok', false, 'raison', 'aucune session active'); end if;
      select count(*) into n from public.participants where session_id = sid and groupe in ('invite','organique');
      if n >= 300 then return jsonb_build_object('ok', false, 'raison', 'limite atteinte'); end if;
      nid := public._nouvel_id();
      insert into public.participants (id, session_id, groupe, invite_par) values (nid, sid, g, inviteur.id);
      return jsonb_build_object('ok', true, 'id', nid);
    end $$;`);
  for (const f of ["2026-12-21_amis_petits_chevaux.sql", "2026-12-22_conversations.sql", "2026-12-22_puissance4.sql", F, F]) await db.exec(lire(f));
  ok(true, "le fichier s'installe et se rejoue tel quel");
  // Les autres jeux : leurs colonnes utiles seulement (mêmes noms que dans la base en ligne).
  const T = { navale: "bn", dames: "dm", couleur: "pc", yams: "ym", szpaki: "sz", bataille: "bt", semblant: "fx", crayon: "cr", quiz: "qz", lieux: "ou", poker: "pk", echecs: "echecs", chevaux: "chevaux", cartes: "cartes", bac: "bac" };
  for (const t of Object.values(T)) if (t !== "chevaux") await db.exec(`create table if not exists public.${t}_salons (code text, hote text); create table if not exists public.${t}_membres (salon text, joueur text);`);
  await db.exec("create table public.defi_groupes (code text, hote text); create table public.defi_membres (groupe text, joueur text);");
  const admin = async (q, p) => { await db.exec("reset role"); const r = await db.query(q, p); await db.exec("set role anon"); return r.rows; };
  const f = async (nom, ...a) => (await db.query(`select public.${nom}(${a.map((_, i) => "$" + (i + 1)).join(",")}) as r`, a)).rows[0].r;
  await db.exec("set role anon");
  const profil = async (j, n) => (await f("am_profil", j, n)).code, nb = async () => Number((await admin("select count(*) n from public.participants"))[0].n);
  const p = async (id) => (await admin("select groupe, invite_par, session_id from public.participants where id = $1", [id]))[0], lien = async (a, b) => (await admin("select etat from public.amis_liens where (a = $1 and b = $2) or (a = $2 and b = $1)", [a, b])).map(x => x.etat).join();
  const A = "appareil-alice", visite = (id, j) => admin("insert into public.evenements (participant_id, session_id, type, donnees) values ($1, 'S1', 'visite', jsonb_build_object('appareil', $2::text))", [id, j]);
  await profil("appareil-perdu", "Perdu");
  ok((await f("q_decouvrir", "appareil-perdu", "puissance", "ABC234")).raison === "aucune session active" && await nb() === 0, "test fermé : personne n'est inscrit");
  await admin("insert into public.sessions (id) values ('S1')"); await admin("insert into public.participants (id, session_id, groupe) values ('PALICE', 'S1', 'R')"); await visite("PALICE", A);
  const codeA = await profil(A, "Alice");

  console.log("Par le lien d'une partie");
  const c = (await f("p4_creer", A, "Alice", 0)).code; await f("p4_rejoindre", c, "appareil-zoe", "Zoé"); await profil("appareil-zoe", "Zoé");
  ok(await nb() === 1, "tant que Zoé ne fait que jouer, elle n'est comptée nulle part");
  let r = await f("q_decouvrir", "appareil-zoe", "puissance", c.toLowerCase());
  ok(r.ok && r.ami === "Alice" && Object.keys(r).sort().join() === "ami,id,ok", "elle découvre les autres jeux : inscrite, amie avec Alice ; rien d'autre n'est dit sur Alice", r);
  const z = await p(r.id); ok(z.groupe === "invite" && z.invite_par === "PALICE" && z.session_id === "S1" && await nb() === 2, "comptée comme invitée par Alice, une seule fois", z);
  ok(await lien(A, "appareil-zoe") === "ok" && (await f("am_pouls", A, null, true)).amis.some(x => x.pseudo === "Zoé" && !x.attente) && (await f("am_pouls", "appareil-zoe", null, true)).amis.some(x => x.pseudo === "Alice" && !x.attente), "chacune voit l'autre dans sa liste d'amis");

  console.log("Pas d'amitié d'office");
  const essai = async (j, nom, avant, entrer = true) => { await profil(j, nom); const s = (await f("p4_creer", A, "Alice", 0)).code; if (entrer) await f("p4_rejoindre", s, j, nom); if (avant) await avant(); const x = await f("q_decouvrir", j, "puissance", s); return { ok: x.ok, ami: x.ami, lien: await lien(A, j), inv: (await p(x.id)).invite_par, g: (await p(x.id)).groupe }; };
  r = await essai("appareil-curieux", "Curieux", null, false); ok(r.ok && r.ami === null && r.lien === "" && r.inv === null && r.g === "invite", "quelqu'un qui connaît le code sans avoir rejoint la partie : inscrit, mais pas ami", r);
  r = await essai("appareil-bloque", "Bloqué", () => admin(`insert into public.amis_blocages (qui, cible, pseudo) values ('${A}', 'appareil-bloque', 'Bloqué')`)); ok(r.ok && r.ami === null && r.lien === "", "bloqué par Alice : pas ami", r);
  r = await essai("appareil-bloqueur", "Bloqueur", () => admin(`insert into public.amis_blocages (qui, cible, pseudo) values ('appareil-bloqueur', '${A}', 'Alice')`)); ok(r.ok && r.ami === null && r.lien === "", "a bloqué Alice : pas ami non plus", r);
  await admin("insert into public.participants (id, session_id, groupe) values ('PANCIEN', 'S1', 'R')"); await visite("PANCIEN", "appareil-ancien");
  r = await essai("appareil-ancien", "Ancien"); ok(r.ok && r.ami === null && r.lien === "", "un appareil déjà joueur de Quotidien passe par une demande d'ami normale", r);
  const s1 = (await f("p4_creer", A, "Alice", 0)).code; await f("p4_rejoindre", s1, "appareil-sansprofil", "Sans"); r = await f("q_decouvrir", "appareil-sansprofil", "puissance", s1); ok(r.ok && r.ami === null, "sans liste d'amis : inscrit seulement", r);
  const s2 = (await f("p4_creer", "appareil-hote2", "Hôte", 0)).code; await f("p4_rejoindre", s2, "appareil-invit2", "Invit"); await profil("appareil-invit2", "Invit"); r = await f("q_decouvrir", "appareil-invit2", "puissance", s2); ok(r.ok && r.ami === null && (await p(r.id)).groupe === "invite", "la personne qui invite n'a pas de liste d'amis : inscrit seulement", r);

  console.log("Demandes déjà envoyées, lien d'ami, codes absurdes");
  r = await essai("appareil-demande", "Demande", () => f("am_ajouter", "appareil-demande", codeA)); ok(r.ami === "Alice" && r.lien === "ok", "une demande en attente devient une amitié, sans doublon", r);
  await profil("appareil-lien", "Lien"); await f("am_ajouter", "appareil-lien", codeA); r = await f("q_decouvrir", "appareil-lien", "ami", codeA); ok(r.ok && r.ami === null && await lien(A, "appareil-lien") === "attente" && (await p(r.id)).invite_par === "PALICE", "lien d'ami : inscrit, invité par Alice ; la demande attend toujours sa réponse", r);
  for (const [j, c2] of [["puissance", "ZZZZZZ"], ["inconnu", "ABC234"], [null, null], ["p4_salons; drop table x", "'"]]) { r = await f("q_decouvrir", "appareil-" + Math.random().toString(36).slice(2, 10), j, c2); if (!r.ok || r.ami !== null) ok(false, "code ou jeu inconnu", [j, r]); }
  ok(true, "code, jeu inconnu ou vide : inscrit, sans ami et sans erreur"); ok(!(await f("q_decouvrir", "abc", "puissance", c)).ok, "identifiant d'appareil trop court : refusé");

  console.log("Les 17 jeux entre amis");
  const rates = []; let i = 0;
  for (const [jeu, t] of Object.entries(T).concat([["defi", "defi"]])) { const j = "appareil-jeu-" + (++i), code = "J" + String(i).padStart(5, "0"); await profil(j, "Joueur" + i);
    if (jeu === "defi") { await admin(`insert into public.defi_groupes values ('${code}', '${A}')`); await admin(`insert into public.defi_membres values ('${code}', '${j}')`); }
    else if (jeu === "chevaux") { const s = (await f("c_creer", A, "Alice", "Salon")).code; await f("c_rejoindre", s, j, "Joueur" + i); r = await f("q_decouvrir", j, jeu, s); if (r.ami !== "Alice") rates.push([jeu, r]); continue; }
    else { await admin(`insert into public.${t}_salons (code, hote) values ('${code}', '${A}')`); await admin(`insert into public.${t}_membres (salon, joueur) values ('${code}', '${j}')`); }
    r = await f("q_decouvrir", j, jeu, code); if (r.ami !== "Alice") rates.push([jeu, r]); }
  ok(!rates.length && i === 16, "chacun des seize autres jeux rend amis aussi", rates);
  await db.close(); console.log(echecs ? `\n${echecs} échec(s) sur ${total}` : `\nTout est bon (${total} vérifications)`); process.exit(echecs ? 1 : 0);
})().catch(e => { console.log("  ÉCHEC (exception) " + e.message); process.exit(1); });
