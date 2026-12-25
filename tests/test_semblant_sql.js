// FAUX-SEMBLANT entre amis : les vraies fonctions SQL (sql/2026-12-25_faux_semblant.sql) sur un Postgres en mémoire.
// Mêmes règles que semblant.js, tirages, manches complètes, égalités, essai du Sans-Mot, absents, abandons, mode « table »,
// revanche, conversation, blocage, droits ; et surtout les secrets : ce que chaque téléphone reçoit, à chaque instant.
// Les paires de mots sont celles de tests/semblant_cas.json : la vraie banque n'est pas dans ce dépôt.
// Prérequis : npm install --no-save @electric-sql/pglite (dans tests/ ou via NODE_PATH), puis node tests/test_semblant_sql.js
const fs = require("fs"), path = require("path");
let echecs = 0, total = 0;
const ok = (c, m, d) => { total++; console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d).slice(0, 900))); if (!c) echecs++; };
global.window = {}; global.localStorage = { getItem: () => null, setItem() {} }; require("../bac.js"); require("../semblant.js"); const M = window.QuotidienSemblant; delete global.window;
const CAS = JSON.parse(fs.readFileSync(path.join(__dirname, "semblant_cas.json"), "utf8"));
(async () => {
  let PGlite;
  try { ({ PGlite } = require("@electric-sql/pglite")); }
  catch (e) { console.log("Postgres en mémoire absent : npm install --no-save @electric-sql/pglite (dans tests/), puis relancer."); process.exit(2); }
  const db = new PGlite(), lire = (f) => fs.readFileSync(path.join(__dirname, "..", "sql", f), "utf8"), FX = "2026-12-25_faux_semblant.sql";
  await db.exec("create role anon; create role authenticated; alter default privileges in schema public grant execute on functions to anon;");   // comme sur Supabase
  for (const f of ["2026-12-21_petit_bac.sql", "2026-12-22_petit_bac_reponses_proches.sql", "2026-12-21_amis_petits_chevaux.sql", "2026-12-22_conversations.sql", "2026-12-22_parties_abandonnees.sql", "2026-12-22_puissance4.sql", "2026-12-22_derniere_carte.sql", "2026-12-22_echecs.sql",
    "2026-12-22_bataille_navale.sql", "2026-12-23_dames.sql", "2026-12-23_passe_couleur.sql", "2026-12-23_yams.sql", "2026-12-23_szpaki.sql", "2026-12-23_bataille.sql", "2026-12-24_revanche_acceptee.sql", FX, FX]) await db.exec(lire(f));
  ok(true, "le fichier SQL s'installe après tous les autres jeux et la revanche, et se rejoue tel quel");
  await db.exec("create table if not exists public.defi_groupes (code text, expire_le timestamptz); create table if not exists public.defi_membres (groupe text, joueur text);");
  const un = async (q, p) => (await db.query(q, p)).rows[0].r, admin = async (q, p) => { await db.exec("reset role"); try { return (await db.query(q, p)).rows; } finally { await db.exec("set role anon"); } };
  const f = (nom, ...a) => un(`select public.${nom}(${a.map((_, i) => "$" + (i + 1)).join(",")}) as r`, a.map(x => x && typeof x === "object" && !Array.isArray(x) ? JSON.stringify(x) : x));

  console.log("Mêmes règles des deux côtés");
  const faux = []; for (const [t, m, d, r] of CAS.indices) { const s = await un("select public._fx_refus($1, $2, $3::text[]) as r", [t, m, d]); if (s !== r || s !== M.refus(t, m, d)) faux.push([t, m, d, r, s]); }
  ok(!faux.length, `${CAS.indices.length} indices : même verdict sur le téléphone et sur le serveur`, faux);
  const fr = []; for (let n = 3; n <= 10; n++) for (const [d, s] of [[null, null], [0, 0], [1, 0], [0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [2, 2], [-1, 2]]) { const r = await un("select public._fx_repartition($1, $2, $3) as r", [n, d, s]); if (String(r) !== String(M.repartition(n, d, s))) fr.push([n, d, s, r]); }
  ok(!fr.length, "80 répartitions : même résultat des deux côtés", fr);
  await db.exec("set role anon");

  const NOMS = ["Alice", "Bob", "Chloé", "David", "Emma", "Farid", "Gaëlle", "Hugo", "Inès", "Jules"], J = NOMS.map((n, i) => "appareil-" + i + "-xxxx"), amis = [];
  for (let i = 0; i < 10; i++) amis.push((await f("am_profil", J[i], NOMS[i])).code);
  for (const [a, b] of [[0, 1], [0, 2], [1, 2]]) { await f("am_ajouter", J[a], amis[b]); await f("am_ajouter", J[b], amis[a]); }
  const etat = (c, i) => f("fx_etat", c, J[i]), sql1 = async (q) => (await admin(q))[0];
  const S = (c) => sql1(`select * from public.fx_salons where code = '${c}'`), MB = (c) => admin(`select * from public.fx_membres where salon = '${c}' order by siege`);
  const passer = (c) => admin(`update public.fx_salons set phase_fin = now() - interval '1 second' where code = '${c}'`);   // le chrono est écoulé
  const absent = (c, i, s = 60) => admin(`update public.fx_membres set vu_le = now() - interval '${s} seconds' where salon = '${c}' and joueur = '${J[i]}'`);
  async function salon(n, mode = "distance", reglages) { const c = (await f("fx_creer", J[0], NOMS[0], mode)).code; for (let i = 1; i < n; i++) await f("fx_rejoindre", c, J[i], NOMS[i]); if (reglages) { const r = await f("fx_reglages", c, J[0], reglages); if (!r.ok) throw new Error("réglages " + r.raison); } return c; }
  const prets = async (c, n) => { for (let i = 0; i < n; i++) await f("fx_pret", c, J[i], true); };
  // Des rôles et des mots connus du test, dans l'ordre des sièges.
  const imposer = async (c, roles) => { await admin(`update public.fx_salons set mot_inities = 'Guitare', mot_decales = 'Violon' where code = '${c}'`); for (let i = 0; i < roles.length; i++) await admin(`update public.fx_membres set role = ${roles[i]} where salon = '${c}' and siege = ${i}`); };
  const lancee = async (roles, mode, reglages) => { const n = roles.length, c = await salon(n, mode, Object.assign({ decales: roles.filter(r => r === 1).length, sansmots: roles.filter(r => r === 2).length }, reglages)); await prets(c, n); await imposer(c, roles); return c; };
  let mot = 0; const parler = async (c) => { for (let k = 0; k < 12; k++) { const s = await S(c); if (s.phase === "mots") { await passer(c); await etat(c, 0); continue; } if (s.phase !== "indices") return; const r = await f("fx_indice", c, J[s.courant], s.pas, "indice " + (++mot)); if (!r.ok) throw new Error("indice " + r.raison); } };
  const auVote = async (c) => { await parler(c); const s = await S(c); if (s.phase === "discussion") { await passer(c); await etat(c, 0); } else if (s.phase === "parole") { const g = (await etat(c, 0)); await f("fx_suite", c, J[0], g.manche.pas); } };
  // votes : { votant: cible }
  const voter = async (c, votes) => { let r; for (const [v, x] of Object.entries(votes)) { r = await f("fx_voter", c, J[v], (await S(c)).pas, x); if (!r.ok) return r; } return r; };

  console.log("Banque vide");
  { const c = await salon(3); const r = await f("fx_pret", c, J[0], true); ok(r.raison === "banque" && !r.ok && r.salon.partie === null, "sans paires chargées, on le dit et aucune partie ne part", r.raison); }
  for (let i = 0; i < CAS.paires.length; i++) await admin("insert into public.fx_mots (id, a, b, niveau) values ($1, $2, $3, $4)", [i + 1, ...CAS.paires[i]]);

  console.log("Salon");
  { ok((await f("fx_creer", "x", "Alice", "distance")).raison === "pseudo" && (await f("fx_creer", J[0], "", "distance")).raison === "pseudo" && (await f("fx_creer", J[0], "Alice", "autre")).raison === "mode", "création refusée sans appareil, sans pseudo ou avec un mode inconnu");
    const c = await salon(2); ok(/^[A-Z2-9]{6}$/.test(c), "code de 6 caractères", c);
    ok((await f("fx_rejoindre", c, J[2], "alice")).raison === "pseudo_pris" && (await f("fx_rejoindre", c, J[1], "Bob")).deja && (await f("fx_rejoindre", "ZZZZZZ", J[2], "C")).raison === "inconnu", "pseudo déjà pris, déjà membre, code inconnu");
    let g = await etat(c, 3); ok(g.existe && !g.membre && g.manche === null && g.partie === null && g.membres.length === 2 && !JSON.stringify(g).includes("appareil-"), "un visiteur voit les joueurs, sans identifiant d'appareil");
    await prets(c, 2); g = await etat(c, 0); ok(g.partie === null && g.membres.every(m => m.pret), "prêts à deux : il faut être trois");
    await f("fx_rejoindre", c, J[2], "Chloé"); g = await etat(c, 0); ok(g.partie === null, "un troisième arrive, pas encore prêt : on l'attend");
    await absent(c, 2); g = await etat(c, 0); ok(g.partie === null, "il s'éloigne : à deux devant l'écran, pas de départ");
    g = (await f("fx_pret", c, J[2], true)).salon; ok(g.partie.numero === 1 && g.manche.phase === "mots" && g.manche.numero === 1 && g.manche.nb === 3, "tous prêts : la partie part", g.manche);
    ok((await f("fx_reglages", c, J[0], { niveau: 1 })).raison === "en_cours", "réglages figés pendant la partie"); }
  { const c = await salon(5); ok((await f("fx_reglages", c, J[1], { niveau: 1 })).raison === "pas_hote", "seul l'hôte règle la partie");
    ok((await f("fx_reglages", c, J[0], { decales: 2, sansmots: 1 })).raison === "repartition" && (await f("fx_reglages", c, J[0], { decales: 0, sansmots: 0 })).raison === "repartition", "répartition interdite : trop d'infiltrés, ou aucun");
    ok((await f("fx_reglages", c, J[0], { niveau: 9 })).raison === "reglages" && (await f("fx_reglages", c, J[0], { manches: 4 })).raison === "reglages" && (await f("fx_reglages", c, J[0], { mode: "x" })).raison === "reglages" && (await f("fx_reglages", c, J[0], { niveau: "abc" })).raison === "reglages", "réglages inconnus refusés");
    let r = await f("fx_reglages", c, J[0], { decales: 0, sansmots: 2, niveau: 2, manches: 5, mode: "table" }); ok(r.ok && String(r.salon.reglages.repartition) === "3,0,2" && r.salon.reglages.choisie && r.salon.reglages.niveau === 2 && r.salon.reglages.manches === 5 && r.salon.reglages.mode === "table", "réglages pris en compte", r.salon.reglages);
    r = await f("fx_reglages", c, J[0], { decales: null }); ok(String(r.salon.reglages.repartition) === "3,1,1" && !r.salon.reglages.choisie, "retour à la répartition conseillée");
    for (let i = 5; i < 10; i++) await f("fx_rejoindre", c, J[i], NOMS[i]); ok((await f("fx_rejoindre", c, "appareil-11-xx", "Zoé")).raison === "complet", "dix joueurs au plus"); }

  console.log("Tirages (120 manches)");
  { const stats = { sansmotPremier: 0, rep: 0, premier: {}, decale: {}, envers: 0, paires: new Set() }; const c = await salon(6, "distance", { manches: 10 }); await prets(c, 6);
    for (let k = 0; k < 120; k++) { if (k) { await admin(`update public.fx_membres set vu_le = now() where salon = '${c}'`); await admin(`select public._fx_manche('${c}', 12)`); } await passer(c); await etat(c, 0);
      const s = await S(c), m = await MB(c); if (m[s.ordre[0]].role === 2) stats.sansmotPremier++; if (String([0, 1, 2].map(r => m.filter(x => x.role === r).length)) !== "4,1,1") stats.rep++; if (s.courant !== s.ordre[0] || new Set(s.ordre).size !== 6) stats.rep++;
      stats.premier[s.ordre[0]] = (stats.premier[s.ordre[0]] || 0) + 1; const d = m.find(x => x.role === 1).siege; stats.decale[d] = (stats.decale[d] || 0) + 1; const p = CAS.paires.findIndex(x => x.includes(s.mot_inities) && x.includes(s.mot_decales)); if (p < 0 || s.mot_inities === s.mot_decales) stats.rep++; if (CAS.paires[p][0] !== s.mot_inities) stats.envers++;
      if (k < 12) stats.paires.add(p); if (k === 11) ok(stats.paires.size === 12, "douze manches, douze paires : aucune ne revient tant qu'il en reste", [...stats.paires]); if (k === 12) ok(p !== stats.der, "la banque épuisée, elle repart sans resservir la dernière"); stats.der = p; }
    ok(!stats.sansmotPremier, "le Sans-Mot ne parle jamais en premier au premier tour"); ok(!stats.rep, "à chaque manche : 4 Initiés, 1 Décalé, 1 Sans-Mot, deux mots d'une même paire, chacun parle une fois");
    ok(Object.keys(stats.premier).length === 6 && Object.keys(stats.decale).length === 6 && stats.envers > 30 && stats.envers < 90, "tout le monde peut commencer, être Décalé ; les deux mots d'une paire changent de camp", stats); }
  { const c = await salon(3, "distance", { niveau: 3, manches: 10 }); await prets(c, 3); const vus = []; for (let k = 0; k < 8; k++) { if (k) await admin(`select public._fx_manche('${c}', 60)`); vus.push((await S(c)).vues.slice(-1)[0]); }
    ok(vus.every(v => CAS.paires[v - 1][2] === 3) && new Set(vus.slice(0, 4)).size === 4 && vus[4] !== vus[3], "un niveau choisi : ses paires seulement, toutes avant d'en revoir une", vus); }

  console.log("Secrets : ce que chaque téléphone reçoit");
  { const c = await lancee([0, 0, 0, 1, 2]), forme = (x) => Array.isArray(x) ? x.map(forme) : x && typeof x === "object" ? Object.fromEntries(Object.keys(x).sort().map(k => [k, forme(x[k])])) : typeof x;
    // Vérifie, à un instant donné, les réponses faites aux cinq téléphones.
    const fuites = []; const controle = async (quand, sortis = []) => { const g = []; for (let i = 0; i < 5; i++) g.push(await etat(c, i)); g.forEach((x, i) => { const txt = JSON.stringify(x), m = x.manche;
        if (i < 3 && (/Violon/.test(txt) || m.mot !== "Guitare")) fuites.push([quand, i, "mot"]); if (i === 3 && (/Guitare/.test(txt) || m.mot !== "Violon")) fuites.push([quand, i, "mot"]); if (i === 4 && (/Guitare|Violon/.test(txt) || m.mot !== null || m.sans_mot !== true)) fuites.push([quand, i, "mot"]);
        if (i < 4 && m.sans_mot !== false) fuites.push([quand, i, "sans_mot"]); if (m.mots !== null || m.issue !== null || m.essai !== null) fuites.push([quand, i, "fin"]); if (/appareil-/.test(txt)) fuites.push([quand, i, "appareil"]);
        x.membres.forEach(y => { if ((y.role !== null) !== sortis.includes(y.siege)) fuites.push([quand, i, "role", y.siege]); }); });
      if (JSON.stringify(forme(g[1])) !== JSON.stringify(forme(g[3]))) fuites.push([quand, "forme différente entre Initié et Décalé"]);
      // À part son mot (et « moi »), un Décalé reçoit exactement ce que reçoit un Initié.
      const nu = (x) => { const y = JSON.parse(JSON.stringify(x)); y.manche.mot = y.manche.reste_ms = y.manche.mon_vote = 0; y.hote = y.meneur = 0; y.membres.forEach(m => { m.moi = 0; }); y.manche.messages.forEach(m => { m.moi = 0; }); return JSON.stringify(y); };
      if (nu(g[1]) !== nu(g[3])) fuites.push([quand, "contenu différent entre Initié et Décalé"]); return g; };
    await controle("mots"); await passer(c); await etat(c, 0); await controle("indices");
    let s = await S(c); const refuse = async (i, t) => { await admin(`update public.fx_salons set courant = ${i} where code = '${c}'`); const r = await f("fx_indice", c, J[i], s.pas, t); return r.raison; };
    ok(await refuse(0, "une guitare") === "mot" && await refuse(3, "Violons") === "mot" && await refuse(4, "") === "vide" && await refuse(2, "x".repeat(31)) === "long", "indice refusé : le mot du joueur, vide, trop long");
    const cour = (await S(c)).courant; ok((await f("fx_indice", c, J[(cour + 1) % 5], s.pas, "bois")).raison === "pas_ton_tour" && (await f("fx_indice", c, J[cour], s.pas - 1, "bois")).raison === "retard" && (await f("fx_indice", c, J[7], s.pas, "bois")).raison === "pas_membre", "ni le tour d'un autre, ni un envoi en retard, ni un inconnu");
    // Un Initié qui donne le mot du Décalé (ou l'inverse) n'est pas arrêté : le refus dirait trop.
    await admin(`update public.fx_salons set courant = ordre[1] where code = '${c}'`); s = await S(c); const p0 = s.ordre[0];
    ok((await f("fx_indice", c, J[p0], s.pas, "Musique")).ok, "premier indice accepté"); s = await S(c); ok(s.courant === s.ordre[1] && (await f("fx_indice", c, J[s.courant], s.pas, "la musique")).raison === "deja" && (await f("fx_indice", c, J[s.courant], s.pas, "MÚSIQUE")).raison === "deja", "un indice déjà donné est refusé, sans accents, majuscules ni article");
    await controle("indices en cours"); await parler(c); ok((await S(c)).phase === "discussion", "tout le monde a parlé : discussion");
    ok((await f("fx_dire", c, J[3], "Je me méfie de Bob")).ok && (await f("fx_dire", c, J[3], "vite")).raison === "trop_vite" && (await f("fx_dire", c, J[6], "coucou")).raison === "pas_membre", "discussion écrite, un message par seconde, joueurs du salon seulement");
    let g = await controle("discussion"); ok(g[0].manche.messages.length === 1 && g[0].manche.messages[0].pseudo === "David" && !g[0].manche.messages[0].moi && g[3].manche.messages[0].moi, "le message arrive à tous");
    for (let i = 0; i < 4; i++) await f("fx_suite", c, J[i], (await S(c)).pas); ok((await S(c)).phase === "discussion", "quatre joueurs sur cinq prêts à voter : on discute encore"); await f("fx_suite", c, J[4], (await S(c)).pas); ok((await S(c)).phase === "vote", "tous prêts à voter : le vote s'ouvre avant la fin du chrono");
    ok((await voter(c, { 0: 0 })).raison === "cible" && (await voter(c, { 0: 9 })).raison === "cible", "on ne vote ni pour soi, ni pour personne");
    await voter(c, { 0: 4, 1: 4, 3: 1 }); g = await controle("vote en cours"); ok(g.every(x => x.manche.dernier === null && x.membres.filter(m => m.a_vote).length === 3) && g[0].manche.mon_vote === 4 && g[4].manche.mon_vote === null && !/"vote"|"pour"/.test(JSON.stringify(g).replace(/"phase":"vote"/g, "")), "vote secret : on sait qui a voté, jamais pour qui");
    await voter(c, { 3: 4 }); await voter(c, { 2: 4, 4: 0 }); g = await controle("essai du Sans-Mot", [4]); s = await S(c);
    ok(s.phase === "devine" && g[0].manche.devineur === 4 && g[0].manche.dernier.votes.length === 5 && g[0].manche.dernier.role === 2, "le plus désigné sort ; votes et rôle montrés d'un coup ; il a un essai", g[0].manche);
    ok((await f("fx_deviner", c, J[0], s.pas, "Guitare")).raison === "pas_ton_tour" && (await f("fx_deviner", c, J[4], s.pas, " ")).raison === "vide", "personne ne devine à sa place");
    ok((await f("fx_deviner", c, J[4], s.pas, "Tambour")).ok && (await S(c)).phase === "sortie", "essai raté : la manche continue"); g = await controle("après l'essai raté", [4]);
    ok(!/Tambour/.test(JSON.stringify(g)), "l'essai raté reste caché jusqu'à la fin de la manche");
    ok((await f("fx_dire", c, J[4], "c'est David !")).raison === "sorti" && (await f("fx_voter", c, J[4], (await S(c)).pas, 3)).raison === "retard", "un éliminé ne peut plus écrire");
    await passer(c); await etat(c, 0); s = await S(c); ok(s.phase === "indices" && s.tour === 2 && s.ordre.length === 4 && !s.ordre.includes(4), "deuxième tour, sans l'éliminé"); await auVote(c); await controle("deuxième vote", [4]);
    ok((await f("fx_voter", c, J[4], (await S(c)).pas, 3)).raison === "sorti" && (await voter(c, { 0: 4 })).raison === "cible", "un éliminé ne vote plus, et on ne vote plus pour lui");
    ok(!fuites.length, "à chaque étape : chacun son mot, le Sans-Mot seul sait son rôle, un Décalé reçoit la même chose qu'un Initié", fuites);
    await voter(c, { 0: 3, 1: 3, 2: 3, 3: 0 }); g = []; for (let i = 0; i < 5; i++) g.push(await etat(c, i));
    ok(g.every(x => x.manche.phase === "resultat" && x.manche.issue === "inities" && String(x.manche.mots) === "Guitare,Violon" && x.manche.essai === "Tambour" && x.membres.every(m => m.role !== null)), "fin de manche : les deux mots, l'essai et tous les rôles sont montrés", g[0].manche);
    ok(String(g[0].membres.map(m => m.points)) === "2,2,2,0,0", "les Initiés marquent 2 points chacun", g[0].membres.map(m => m.points)); }

  console.log("Fins de manche et points");
  { let c = await lancee([0, 0, 0, 1, 2]); await auVote(c); await voter(c, { 0: 4, 1: 4, 2: 4, 3: 4, 4: 0 }); let r = await f("fx_deviner", c, J[4], (await S(c)).pas, "les guitares");
    ok(r.salon.manche.issue === "sansmot" && String(r.salon.membres.map(m => m.points)) === "0,0,0,0,6", "le Sans-Mot trouve (pluriel accepté) : il gagne aussitôt, seul, 6 points", r.salon.membres.map(m => m.points));
    c = await lancee([0, 0, 0, 1, 2]); await auVote(c); await voter(c, { 0: 1, 1: 0, 2: 1, 3: 1, 4: 1 }); let s = await S(c); ok(s.phase === "sortie" && s.dernier.role === 0, "un Initié sort : son rôle est montré, la manche continue", s.dernier);
    await passer(c); await etat(c, 0); await auVote(c); await voter(c, { 0: 2, 2: 0, 3: 2, 4: 2 }); let g = await etat(c, 0); ok(g.manche.issue === "infiltres" && String(g.membres.map(m => m.points)) === "0,0,0,10,6", "il ne reste qu'un Initié : les infiltrés encore en jeu gagnent (Décalé 10, Sans-Mot 6)", g.membres.map(m => m.points));
    c = await lancee([0, 0, 0, 0, 1, 1, 2]); await auVote(c); await voter(c, { 0: 4, 1: 4, 2: 4, 3: 4, 4: 0, 5: 4, 6: 4 }); for (const x of [1, 2, 3]) { await passer(c); await etat(c, 0); await auVote(c); const viv = (await MB(c)).filter(m => m.sorti === null).map(m => m.siege); await voter(c, Object.fromEntries(viv.map(v => [v, v === x ? 0 : x]))); }
    g = await etat(c, 0); ok(g.manche.issue === "infiltres" && String(g.membres.map(m => m.points)) === "0,0,0,0,0,10,6", "un infiltré déjà sorti ne marque rien", g.membres.map(m => m.points));
    c = await lancee([0, 0, 1]); await auVote(c); await voter(c, { 0: 2, 1: 2, 2: 0 }); g = await etat(c, 0); ok(g.manche.issue === "inities" && g.manche.phase === "resultat", "à trois : le Décalé démasqué, la manche est finie"); }

  console.log("Égalités");
  { let c = await lancee([0, 0, 0, 1]); await auVote(c); await voter(c, { 0: 1, 1: 0, 2: 1, 3: 0 }); let s = await S(c); ok(s.phase === "vote" && s.scrutin === 2 && String(s.candidats) === "0,1" && s.dernier.quoi === "egalite", "égalité : nouveau vote entre les ex æquo", s.dernier);
    ok((await voter(c, { 2: 3 })).raison === "cible", "au nouveau vote, seuls les ex æquo peuvent être désignés");
    await voter(c, { 0: 1, 1: 0, 2: 1, 3: 0 }); s = await S(c); ok(s.phase === "sortie" && s.dernier.quoi === "personne" && s.sans_sortie === 1 && (await MB(c)).every(m => m.sorti === null), "encore égalité : personne ne sort");
    await passer(c); await etat(c, 0); await auVote(c); await voter(c, { 0: 1, 1: 0, 2: 1, 3: 0 }); await voter(c, { 0: 1, 1: 0, 2: 1, 3: 0 }); s = await S(c); const m = (await MB(c)).filter(x => x.sorti !== null);
    ok(m.length === 1 && [0, 1].includes(m[0].siege) && m[0].sorti_par === "sort" && s.dernier.sort === true && s.sans_sortie === 0, "deux tours de suite sans sortie : tirage au sort entre les ex æquo", s.dernier);
    const tires = {}; let bancal = 0; for (let k = 0; k < 30; k++) { await admin(`update public.fx_membres set sorti = null, sorti_par = null, vote = (siege + 1) % 4 where salon = '${c}'`); await admin(`update public.fx_salons set phase = 'vote', scrutin = 2, sans_sortie = 1, candidats = null where code = '${c}'`); await admin(`select public._fx_depouiller('${c}')`); const l = (await MB(c)).filter(x => x.sorti !== null); if (l.length !== 1) bancal++; else tires[l[0].siege] = 1; }
    ok(!bancal && Object.keys(tires).length === 4, "trente tirages : toujours un seul joueur sort, et chacun peut l'être", tires);
    c = await lancee([0, 0, 0, 1]); await auVote(c); await passer(c); await etat(c, 0); s = await S(c); ok(s.scrutin === 2 && s.candidats.length === 4, "personne ne vote : c'est une égalité entre tous"); await passer(c); await etat(c, 0); ok((await S(c)).dernier.quoi === "personne", "toujours personne : pas de sortie");
    c = await lancee([0, 0, 0, 1]); await auVote(c); await voter(c, { 0: 3, 1: 3 }); await passer(c); ok((await etat(c, 0)).manche.issue === "inities", "fin du chrono : les votes reçus suffisent"); }

  console.log("Absents, abandons, retours");
  { let c = await lancee([0, 0, 0, 1]); await passer(c); await etat(c, 0); let s = await S(c), i = s.courant; const autre = [0, 1, 2, 3].find(x => x !== i); ok(s.phase_fin - s.phase_le === 45000, "45 secondes pour un indice", s.phase_fin - s.phase_le);
    await absent(c, i); await passer(c); let g = await etat(c, autre); s = await S(c); ok(s.courant !== i && g.manche.indices.length === 1 && g.manche.indices[0].texte === null && (await MB(c))[i].auto, "absent : son tour passe à la fin du chrono");
    for (const x of [0, 1, 2, 3]) if (x !== i) await etat(c, x); await parler(c); s = await S(c); ok(s.phase === "discussion" && s.phase_fin - s.phase_le === 90000, "90 secondes de discussion"); for (const x of [0, 1, 2, 3]) if (x !== i) await f("fx_suite", c, J[x], s.pas); s = await S(c); ok(s.phase === "vote" && s.phase_fin - s.phase_le === 30000, "l'absent n'est pas attendu pour ouvrir le vote ; 30 secondes pour voter");
    const viv = [0, 1, 2, 3].filter(x => x !== i); await voter(c, { [viv[0]]: viv[1], [viv[1]]: viv[0], [viv[2]]: i }); s = await S(c); ok(s.scrutin === 2, "ni pour le clore"); await voter(c, { [viv[0]]: viv[1], [viv[1]]: viv[0], [viv[2]]: viv[0] }); s = await S(c);
    if (s.phase === "sortie") { await passer(c); await etat(c, viv[1]); for (let k = 0; k < 4 && (s = await S(c)).phase === "indices" && s.courant !== i; k++) await f("fx_indice", c, J[s.courant], s.pas, "suite " + k); ok(s.courant === i && s.phase_fin - s.phase_le === 10000, "les tours suivants d'un absent : 10 secondes"); await etat(c, i); s = await S(c); ok(s.phase_fin - Date.now() > 35000, "il revient pendant son tour : il retrouve son temps", s.phase_fin - Date.now()); } else ok(false, "la manche devait continuer", s.phase);
    c = await lancee([0, 0, 0, 1, 2]); await parler(c); let r = await f("fx_abandonner", c, J[4]); ok(r.ok && r.salon.manche.phase === "discussion" && r.salon.membres[4].role === 2 && r.salon.membres[4].sorti_par === "abandon" && r.salon.manche.devineur === null, "le Sans-Mot abandonne : rôle montré, pas d'essai, la manche continue");
    r = await f("fx_abandonner", c, J[3]); ok(r.salon.manche.issue === "inities" && String(r.salon.membres.map(m => m.points)) === "2,2,2,0,0", "le dernier infiltré abandonne : les Initiés gagnent");
    c = await lancee([0, 0, 0, 1]); await passer(c); await etat(c, 0); s = await S(c); i = s.courant; r = await f("fx_abandonner", c, J[i]); ok(i === 3 ? r.salon.manche.phase === "resultat" : r.salon.manche.courant !== i && r.salon.manche.phase === "indices", "abandon pendant son tour : au suivant");
    c = await lancee([0, 0, 0, 1, 2]); await auVote(c); await voter(c, { 0: 4, 1: 4, 2: 4, 3: 4, 4: 0 }); r = await f("fx_abandonner", c, J[4]); ok(r.salon.manche.phase === "sortie", "abandon pendant son essai : la manche reprend");
    c = await lancee([0, 0, 1]); r = await f("fx_abandonner", c, J[0]); ok(r.salon.manche.issue === "infiltres" && String(r.salon.membres.map(m => m.points)) === "0,0,10", "un Initié abandonne à trois : il n'en reste qu'un, le Décalé gagne", r.salon.membres.map(m => m.points));
    r = await f("fx_rejoindre", c, J[5], "Farid"); g = await etat(c, 5); ok(r.ok && g.membre && !g.manche.je_joue && g.manche.mot === null, "arriver en cours de partie : on regarde");
    for (const x of [0, 1, 2, 5]) await etat(c, x); await passer(c); g = await etat(c, 5); ok(g.manche.numero === 2 && g.manche.je_joue && g.membres.length === 4 && g.membres.every(m => m.joue) && String(g.manche.repartition) === "3,1,0", "puis on joue la manche suivante", g.manche);
    c = await lancee([0, 0, 1]); await f("fx_rejoindre", c, J[5], "Farid"); g = await etat(c, 5); ok(!g.manche.je_joue && !g.manche.sans_mot && !/Guitare|Violon/.test(JSON.stringify(g)) && (await f("fx_dire", c, J[5], "ah")).raison === "sorti", "un arrivant ne reçoit aucun mot et ne peut pas écrire");
    c = await lancee([0, 0, 1]); await admin(`update public.fx_salons set phase_le = now() - interval '3 hours' where code = '${c}'`); g = await etat(c, 0); ok(g.manche.phase === "fin" && g.membres.every(m => m.parties === 0) && g.manche.mots === null, "manche laissée en plan deux heures : partie arrêtée, elle ne compte pas"); }

  console.log("Partie, podium, revanche");
  { const c = await lancee([0, 0, 1], "distance", { manches: 1 }); await auVote(c); await voter(c, { 0: 1, 1: 0, 2: 0 }); let g = await etat(c, 0);
    ok(g.manche.phase === "fin" && g.partie.finie && !g.en_cours && String(g.membres.map(m => m.victoires)) === "0,0,1" && g.membres.every(m => m.parties === 1), "une manche demandée : podium aussitôt, victoire au plus grand total", g.membres);
    let r = await f("rv_repondre", "semblant", c, J[0], 1, true, null); ok(r.ok && !r.lancee && r.salon.revanche.moi && r.salon.revanche.attend.length === 2, "une revanche se propose", r); await f("rv_repondre", "semblant", c, J[1], 1, true, null);
    await absent(c, 2); r = await f("rv_repondre", "semblant", c, J[0], 1, true, null); ok(!r.lancee, "deux accords et un absent : pas de partie à deux"); g = await etat(c, 2); ok(g.revanche.qui.length === 2 && g.partie.numero === 1, "il voit la proposition");
    r = await f("rv_repondre", "semblant", c, J[2], 1, true, null); ok(r.lancee && r.salon.partie.numero === 2 && r.salon.manche.numero === 1 && r.salon.membres.every(m => m.points === 0) && r.salon.revanche === null, "les trois acceptent : nouvelle partie, points à zéro", r);
    ok(!(await f("rv_repondre", "semblant", c, J[2], 1, true, null)).lancee, "une réponse en retard ne relance rien"); }
  { const c = await lancee([0, 0, 1], "distance", { manches: 3 }); await auVote(c); await voter(c, { 0: 2, 1: 2, 2: 0 }); let s = await S(c); ok(s.phase === "resultat" && s.phase_fin - s.phase_le === 25000, "la manche suivante part seule après 25 secondes"); ok((await f("fx_suite", c, J[1], s.pas)).raison === "pas_meneur" && (await f("fx_suite", c, J[0], s.pas)).salon.manche.numero === 2, "ou tout de suite, si le meneur le demande");
    await admin(`update public.fx_salons set phase = 'resultat', phase_fin = now() - interval '1 second', phase_le = now() where code = '${c}'`); await absent(c, 1); await absent(c, 2); let g = await etat(c, 0); ok(g.manche.phase === "resultat" && g.manche.numero === 2, "seul devant l'écran : on attend les autres"); await admin(`update public.fx_salons set phase_fin = now() - interval '11 minutes' where code = '${c}'`); g = await etat(c, 0); ok(g.manche.phase === "fin", "dix minutes sans assez de joueurs : la partie s'arrête"); }

  console.log("Autour de la table");
  { const c = await lancee([0, 0, 0, 1, 2], "table"); let g = await etat(c, 1); ok(g.manche.phase === "parole" && g.manche.reste_ms === null && g.manche.ordre.length === 5, "pas de chrono ; l'ordre de parole est donné", g.manche); await admin(`update public.fx_salons set phase_le = now() - interval '50 minutes' where code = '${c}'`); ok((await etat(c, 1)).manche.phase === "parole", "on peut parler longtemps");
    ok((await f("fx_suite", c, J[1], g.manche.pas)).raison === "pas_meneur" && (await f("fx_dire", c, J[1], "hé")).raison === "retard", "seul le meneur ouvre le vote ; rien ne s'écrit"); let r = await f("fx_suite", c, J[0], g.manche.pas); ok(r.ok && r.salon.manche.phase === "vote" && r.salon.manche.reste_ms === null, "l'hôte ouvre le vote");
    await voter(c, { 0: 4, 1: 4 }); r = await f("fx_suite", c, J[0], (await S(c)).pas); ok(r.salon.manche.phase === "devine" && r.salon.manche.reste_ms === null, "il clôt le vote sans attendre un téléphone muet"); ok((await f("fx_suite", c, J[0], r.salon.manche.pas)).raison === "devine", "il ne peut pas couper l'essai d'un Sans-Mot présent");
    await absent(c, 4); r = await f("fx_suite", c, J[0], r.salon.manche.pas); ok(r.salon.manche.phase === "sortie", "sauf s'il est parti"); await absent(c, 0); g = await etat(c, 1); ok(g.meneur && (await f("fx_suite", c, J[1], g.manche.pas)).salon.manche.phase === "parole", "hôte absent : le premier joueur présent mène"); ok((await S(c)).tour === 2, "deuxième tour"); }

  console.log("Conversation, invitations, signalement, blocage, droits");
  { const c = await salon(1); const cs = await admin(`select public._conv_salon('semblant', '${c}', '${J[0]}') as r`); ok(cs[0].r.ouvert && cs[0].r.nb === 1 && cs[0].r.max === 10 && cs[0].r.membre && !cs[0].r.a_moi, "carte de conversation : salon ouvert, places", cs[0].r);
    ok((await admin(`select public._conv_salon('bataille', 'ZZZZZZ', 'x') as r`)).length === 1, "les autres jeux répondent toujours");
    const lien = (await f("am_pouls", J[0], "amis", true)).amis.find(a => a.pseudo === "Bob").lien; const inv = await f("am_inviter", J[0], [lien], "semblant", c); ok(inv.envoyees === 1, "inviter un ami dans le salon", inv);
    ok((await f("am_pouls", J[1], "amis", true)).invitations.some(i => i.jeu === "semblant" && i.code === c), "il reçoit l'invitation"); await f("fx_rejoindre", c, J[1], "Bob"); await etat(c, 1); ok(!(await f("am_pouls", J[1], "amis", true)).invitations.some(i => i.code === c), "entrer dans le salon y répond");
    const c2 = await lancee([0, 0, 1], "distance", { manches: 1 }); ok((await admin(`select public._conv_bilan('semblant', '${c2}') as r`))[0].r === null || !(await admin(`select public._conv_bilan('semblant', '${c2}') as r`))[0].r.n, "partie en cours : pas de résultat dans la conversation"); await parler(c2); await f("fx_dire", c2, J[1], "un mot de trop"); await auVote(c2);
    const as = await admin(`select public._conv_salon('semblant', '${c2}', '${J[0]}') as r`); ok(as[0].r.a_moi, "« à toi de jouer » quand le vote attend");
    const sg = await f("am_signaler", J[0], { salon: c2, jeu: "semblant", pseudo: "Bob" }, "insultes", false); const l = await admin("select * from public.signalements order by id desc limit 1").catch(() => admin("select * from public.signalements")); ok(sg.ok && sg.pseudo === "Bob" && JSON.stringify(l[0].messages).includes("un mot de trop"), "signaler un message de la discussion : le serveur joint ce que le joueur a écrit", [sg, l[0]]);
    await voter(c2, { 0: 2, 1: 2, 2: 0 }); const b = (await admin(`select public._conv_bilan('semblant', '${c2}') as r`))[0].r; ok(b.n === 1 && b.scores.filter(x => x.v === 1).length === 2, "partie finie : le résultat est dans la conversation", b);
    const c3 = await salon(3); await f("am_bloquer", J[0], { lien }); ok(!(await etat(c3, 0)).ouvert && !(await etat(c3, 1)).ouvert, "bloquer un ami ferme le salon commun"); ok((await f("fx_pret", c3, J[0], true)).raison === "ferme", "plus rien ne s'y joue"); }
  { await db.exec("set role anon"); const interdits = []; for (const t of ["fx_mots", "fx_salons", "fx_membres", "fx_indices", "fx_messages"]) { try { await db.query(`select * from public.${t}`); interdits.push(t); } catch (e) {} } ok(!interdits.length, "aucune table lisible avec la clé publique, la banque de mots comprise", interdits);
    const fn = await admin("select p.proname as n, has_function_privilege('anon', p.oid, 'execute') as a from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'public' and p.proname ~ '^_?fx_'"); ok(fn.length === 34 && fn.every(x => x.a === (x.n[0] !== "_")), "seules les fonctions du jeu sont appelables, jamais les fonctions internes", fn.filter(x => x.a === (x.n[0] === "_")));
    const partages = await admin("select p.proname as n, has_function_privilege('anon', p.oid, 'execute') as a from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'public' and p.proname in ('_conv_salon', '_conv_bilan', '_amis_bloquer', '_amis_cible', '_rv_salon', '_rv_pret', '_rv_etat')"); ok(partages.every(x => !x.a), "les fonctions communes internes restent interdites", partages); }
  // Les fonctions communes, réécrites en entier ici : chaque ligne de leur version d'avant y est encore, dans l'ordre.
  { const corps = (src, nom) => { const i = src.indexOf(`create or replace function public.${nom}(`), s = src.slice(i), m = /^(end \$\$;|\$\$;)$/m.exec(s); return s.slice(0, m.index).split("\n"); }, perdues = [];
    for (const [fic, noms] of [["2026-12-23_bataille.sql", ["_conv_salon", "_conv_bilan", "am_inviter", "_amis_bloquer"]], ["2026-12-22_echecs.sql", ["_amis_cible", "am_signaler"]], ["2026-12-24_revanche_acceptee.sql", ["_rv_salon", "_rv_pret", "_rv_etat", "rv_repondre"]]])
      for (const nom of noms) { const a = corps(lire(fic), nom), b = corps(lire(FX), nom); let i = 0; if (a.length < 3) perdues.push(nom); for (const l of a) { const k = b.findIndex((x, n) => n >= i && x === l); if (k < 0) perdues.push(nom + " : " + l.trim().slice(0, 90)); else i = k + 1; } }
    ok(perdues.length === 5 && perdues.every(x => /^(am_signaler : select id, texte from public.chevaux|_rv_pret : select count|_rv_etat|rv_repondre)/.test(x)), "fonctions communes : tout ce qu'elles faisaient pour les autres jeux est conservé (5 lignes complétées)", perdues); }
  { await db.exec("reset role"); await db.exec("alter table public.conv_messages drop constraint conv_messages_jeu_check; alter table public.conv_messages add constraint conv_messages_jeu_check check (jeu in ('semblant', 'nouveaujeu')) not valid"); let msg = ""; try { await db.exec(lire(FX)); } catch (e) { msg = e.message; await db.exec("rollback"); } ok(/nouveaujeu/.test(msg), "garde-fou : un jeu inconnu dans la base arrête le fichier", msg); }
  console.log(`\n${total - echecs}/${total} vérifications passées`); process.exit(echecs ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
