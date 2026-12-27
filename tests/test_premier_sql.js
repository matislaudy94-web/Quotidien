// QUI COMMENCE : les vraies fonctions SQL (sql/2026-12-27_premier_joueur.sql, après tous les autres) sur un Postgres en mémoire.
// Entre les mêmes joueurs, la main tourne d'une partie à l'autre et d'une table à l'autre, robots compris ; Szpaki et Ultimo
// tiennent compte des manches ; les tables d'avant le fichier continuent leur tour ; rien ne sort pour les téléphones.
// Prérequis : npm install --no-save @electric-sql/pglite (dans tests/ ou via NODE_PATH), puis node tests/test_premier_sql.js
const fs = require("fs"), path = require("path"), { FICHIERS } = require("./sql_tous.js"), PJ = "2026-12-27_premier_joueur.sql";
let echecs = 0; const ok = (c, m, d) => { console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
(async () => {
  let PGlite;
  try { ({ PGlite } = require("@electric-sql/pglite")); } catch (e) { console.log("Postgres en mémoire absent : npm install --no-save @electric-sql/pglite (dans tests/), puis relancer."); process.exit(2); }
  const db = new PGlite(), lire = (f) => fs.readFileSync(path.join(__dirname, "..", "sql", f), "utf8");
  await db.exec("create role anon; create role authenticated;");
  for (const f of FICHIERS.filter(x => x !== PJ)) await db.exec(lire(f));
  const admin = async (q, p) => { await db.exec("reset role"); try { return (await db.query(q, p)).rows; } finally { await db.exec("set role anon"); } };
  const f = async (nom, ...a) => (await db.query(`select public.${nom}(${a.map((_, i) => "$" + (i + 1)).join(",")}) as r`, a)).rows[0].r;
  await db.exec("set role anon");
  const A = "appareil-alice", B = "appareil-bob-1", C = "appareil-chloe", nom = { [A]: "Alice", [B]: "Bob", [C]: "Chloé" };
  const alterne = (l) => l.every((x, i) => !i || x !== l[i - 1]);

  // Une table créée avant le fichier : Szpaki, deux manches jouées. Le siège 1 a commencé la deuxième.
  const vieux = (await f("sz_creer", A, "Alice", 60, 2, 21)).code; await f("sz_rejoindre", vieux, B, "Bob");
  await admin(`update public.sz_salons set premier0 = 0, manche = 2, phase = 'fin', gagnant = 0, fin = 'cartes', tour = null where code = '${vieux}'`);
  await db.exec("reset role"); await db.exec(lire(PJ)); await db.exec(lire(PJ)); await db.exec("set role anon"); ok(true, "le fichier s'installe après tous les autres, et se rejoue tel quel");
  const suite = (c, n) => admin(`select premier0, tour, partie, manche from public.sz_salons where code = '${c}'`).then(r => r[0]);
  await f("sz_demarrer", vieux, A, 1); await f("sz_demarrer", vieux, B, 1); let s = await suite(vieux);
  ok(s.partie === 2 && s.premier0 === 0 && s.tour === 0, "Szpaki, table d'avant : Bob avait commencé la dernière manche, Alice commence la partie suivante", s);

  // Szpaki : cinq tables de suite à deux, chacune avec 1, 2 ou 3 manches ; personne ne commence deux manches de suite, d'une table à l'autre non plus.
  const debuts = [];   // qui a commencé chaque manche
  const seat = async (c) => (await admin(`select m.joueur from public.sz_salons s join public.sz_membres m on m.salon = s.code and m.siege = s.tour where s.code = '${c}'`))[0].joueur;
  debuts.push(await seat(vieux));
  for (const [hote, autre, manches] of [[A, B, 1], [A, B, 2], [B, A, 2], [A, B, 3], [B, A, 1]]) {
    const c = (await f("sz_creer", hote, nom[hote], 60, 2, 21)).code; await f("sz_rejoindre", c, autre, nom[autre]); debuts.push(await seat(c));
    for (let k = 1; k < manches; k++) { await db.exec("reset role"); await db.query("select public._sz_manche($1, null)", [c]); await db.exec("set role anon"); debuts.push(await seat(c)); }
  }
  ok(debuts.length === 10 && alterne(debuts), "Szpaki : dix manches sur six tables entre Alice et Bob, jamais le même deux fois de suite", debuts);
  const mains = await admin("select cardinality(main) as n from public.sz_membres"); ok(mains.every(x => x.n === 4), "les mains sont bien distribuées à tout le monde");
  // À trois : chacun son tour, même si l'ordre des sièges change.
  const trois = []; for (const l of [[A, B, C], [C, A, B], [B, C, A], [A, C, B], [C, B, A], [B, A, C]]) { const c = (await f("sz_creer", l[0], nom[l[0]], 60, 3, 21)).code; for (const j of l.slice(1)) await f("sz_rejoindre", c, j, nom[j]); trois.push(await seat(c)); }
  ok(new Set(trois.slice(0, 3)).size === 3 && trois.slice(3).join() === trois.slice(0, 3).join(), "Szpaki à trois : chacun commence une fois sur trois, quel que soit l'ordre d'arrivée", trois);

  // Les duels et le yams : des tables neuves, l'hôte change ; puis la revanche.
  const jeux = { p4: ["p4_creer", [0]], bn: ["bn_creer", [0]], dm: ["dm_creer", [0]], ym: ["ym_creer", [60, 2]] };
  for (const [x, [creer, args]] of Object.entries(jeux)) {
    const l = [], qui = async (c) => { const r = (await admin(`select m.joueur, s.partie${x === "ym" ? ", s.tour, s.premier" : ""} from public.${x}_salons s join public.${x}_membres m on m.salon = s.code and m.siege = s.premier where s.code = '${c}'`))[0]; if (x === "ym" && r.tour !== r.premier) l.push("tour ≠ premier"); return r.joueur; };
    for (let i = 0; i < 6; i++) {
      const [h, a] = i % 3 ? [A, B] : [B, A], r = await f(creer, h, nom[h], ...args), c = r.code; await f(x + "_rejoindre", c, a, nom[a]); l.push(await qui(c));
      if (i % 2) { await admin(`update public.${x}_salons set gagnant = 0, fin = 'abandon'${x === "ym" ? ", tour = null" : ""} where code = '${c}'`); const re = x === "ym" ? "ym_demarrer" : x + "_rejouer"; await f(re, c, A, 1); await f(re, c, B, 1); l.push(await qui(c)); }
    }
    ok(l.length === 9 && alterne(l), `${{ p4: "Puissance 4", bn: "Bataille navale", dm: "Dames", ym: "Yams" }[x]} : neuf parties sur six tables, revanches comprises, chacun son tour`, l);
  }
  // Échecs : les blancs.
  { const l = [], blancs = async (c) => (await admin(`select blanc from public.echecs_parties where salon = '${c}' order by id desc limit 1`))[0];
    for (let i = 0; i < 4; i++) { const r = await f("ec_creer", A, "Alice", 0, "duel").catch(e => ({ e: String(e) })); if (!r.code) { l.push(r); break; } await f("ec_rejoindre", r.code, B, "Bob"); l.push((await blancs(r.code)).blanc);
      if (i === 1) { const g = (await admin(`update public.echecs_parties set gagnant = 0, fin = 'abandon' where salon = '${r.code}' returning id`))[0].id; await f("ec_rejouer", r.code, A, g); await f("ec_rejouer", r.code, B, g); l.push((await blancs(r.code)).blanc); } }
    ok(l.length === 5 && alterne(l), "Échecs en duel : les blancs tournent, revanche comprise", l); }

  // Petits chevaux et Ultimo, avec des robots : la main passe à tous les sièges avant de revenir.
  { const c = (await f("c_creer", A, "Alice", null).catch(() => null)) || {}; const code = c.code; const l = [];
    if (code) for (let i = 0; i < 8; i++) { const r = await f("c_lancer", code, A, 4, 2, JSON.stringify(["Rob", "Ada", "Max"])); if (!r.ok) { l.push(r); break; } l.push((await admin(`select (etat ->> 'tour')::int as t from public.chevaux_salons where code = '${code}'`))[0].t); await admin(`update public.chevaux_salons set etat = jsonb_set(etat, '{gagnant}', '0'), finie_le = now() where code = '${code}'`); }
    ok(l.length === 8 && new Set(l.slice(0, 4)).size === 4 && l.slice(4).join() === l.slice(0, 4).join(), "Petits chevaux avec trois robots : quatre parties, quatre premiers joueurs, puis le tour recommence", code ? l : c); }
  { const r0 = (await f("dc_creer", A, "Alice", null).catch(e => ({ e: String(e) }))), code = r0.code, l = [];
    if (code) for (let i = 0; i < 6; i++) { const r = await f("dc_lancer", code, A, 3, JSON.stringify({ but: 3 }), JSON.stringify(["Rob", "Ada"])); if (!r.ok) { l.push(r); break; }
      const e = (await admin(`select (etat ->> 'premier')::int as p, sieges, journal from public.cartes_salons where code = '${code}'`))[0]; l.push(e.p);
      if (i === 2) { await db.exec("reset role"); await db.query("update public.cartes_salons set etat = etat || jsonb_build_object('manche', 2, 'premier', $1::int) where code = $2", [(e.p + 1) % 3, code]); await db.exec("set role anon"); l.push((e.p + 1) % 3); }
      await admin(`update public.cartes_salons set etat = etat || '{"champion": 0, "gagnant": 0}', finie_le = now() where code = '${code}'`); }
    ok(l.length === 7 && alterne(l) && new Set(l.slice(0, 3)).size === 3, "Ultimo avec deux robots : tout le monde commence à son tour, et la dernière manche compte", code ? l : r0); }

  ok((await admin("select count(*)::int as n from public.premiers where groupe like '%robot%'"))[0].n > 0 && await db.query("select * from public.premiers").then(() => false, () => true) && await f("_premier", "szpaki", [A, B]).then(() => false, () => true), "un téléphone ne peut ni lire la table ni appeler ces fonctions");
  await admin("update public.premiers set vu_le = now() - interval '61 days'"); const n0 = (await admin("select count(*)::int as n from public.premiers"))[0].n; { const c = (await f("p4_creer", A, "Alice", 0)).code; await f("p4_rejoindre", c, C, "Chloé"); }
  const n1 = (await admin("select count(*)::int as n from public.premiers"))[0].n; ok(n0 > 5 && n1 <= Math.max(1, n0 - 49), "au bout de 60 jours, les lignes s'effacent toutes seules", [n0, n1]);
  console.log(echecs ? `\n${echecs} échec(s)` : "\nTout est bon"); process.exit(echecs ? 1 : 0);
})().catch(e => { console.log("  ÉCHEC (exception) " + e.message + " " + (e.where || "") + (e.stack.match(/premier_sql\.js:\d+/) || "")); process.exit(1); });
