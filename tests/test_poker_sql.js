// POKER entre amis : les vraies fonctions SQL (sql/2026-12-27_poker.sql) sur un Postgres en mémoire.
// 1. Le moteur du serveur donne exactement la même chose que poker.js : valeur des mains, distribution, gestes, pots,
//    robots, départs, fin de partie. 2. Les tables : prêts, robots, chrono, pause, abandon, revanche, conversation, blocage,
//    droits ; et surtout le secret : ce que chaque téléphone reçoit, à chaque instant.
// Prérequis : npm install --no-save @electric-sql/pglite (dans tests/ ou via NODE_PATH), puis node tests/test_poker_sql.js
const fs = require("fs"), path = require("path");
let echecs = 0, total = 0;
const ok = (c, m, d) => { total++; console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d).slice(0, 900))); if (!c) echecs++; };
require("../poker.js"); const P = globalThis.QuotidienPoker;
const alea = (g) => () => { g = g * 48271 % 2147483647; return g / 2147483647; };
const trier = (x) => Array.isArray(x) ? x.map(trier) : x && typeof x === "object" ? Object.fromEntries(Object.keys(x).sort().map(k => [k, trier(x[k])])) : x, meme = (a, b) => JSON.stringify(trier(a)) === JSON.stringify(trier(b));
(async () => {
  let PGlite;
  try { ({ PGlite } = require("@electric-sql/pglite")); }
  catch (e) { console.log("Postgres en mémoire absent : npm install --no-save @electric-sql/pglite (dans tests/), puis relancer."); process.exit(2); }
  const db = new PGlite(), lire = (f) => fs.readFileSync(path.join(__dirname, "..", "sql", f), "utf8"), PK = "2026-12-27_poker.sql", PREMIER = "2026-12-27_premier_joueur.sql";
  await db.exec("create role anon; create role authenticated; alter default privileges in schema public grant execute on functions to anon;");   // comme sur Supabase
  const COMMUNES = ["_conv_salon", "_conv_bilan", "am_inviter", "_amis_bloquer", "_amis_cible", "_rv_salon", "_rv_etat", "rv_repondre"];
  const corps = async () => Object.fromEntries((await db.query("select proname n, prosrc s from pg_proc where pronamespace = 'public'::regnamespace and proname = any($1)", [COMMUNES])).rows.map(x => [x.n, x.s]));
  for (const f of require("./sql_tous.js").FICHIERS.filter(x => x !== PK && x !== PREMIER)) await db.exec(lire(f));
  const avant = await corps(); await db.exec(lire(PK)); const apres = await corps(); await db.exec(lire(PK)); await db.exec(lire(PREMIER));   // « qui commence » passe après tous les jeux
  ok(meme(apres, await corps()), "le fichier SQL s'installe après tous les autres, et se rejoue tel quel");
  const perdues = []; for (const n of COMMUNES) { const b = apres[n].split("\n"); let i = 0; for (const l of avant[n].split("\n")) { const k = b.findIndex((x, m) => m >= i && x === l); if (k < 0) perdues.push(n + " : " + l.trim().slice(0, 70)); else i = k + 1; } }
  ok(perdues.length === 3 && perdues.every(x => /^(_rv_etat|rv_repondre)/.test(x)), "fonctions communes : tout ce qu'elles faisaient pour les autres jeux est conservé (3 lignes complétées)", perdues);
  ok(COMMUNES.every(n => /poker|pk_salons/.test(apres[n])), "les huit fonctions communes connaissent le jeu");
  const val = async (q, p) => (await db.query(q, p)).rows[0].r;

  // ---------- 1. Le moteur ----------
  { const rnd = alea(77), cas = []; for (let i = 0; i < 6000; i++) cas.push(P.melanger(rnd).slice(0, i % 3 ? 7 : 5 + i % 2));
    // des mains rares, pour que toutes les catégories y soient
    cas.push([0, 12, 11, 10, 9, 20, 33], [0, 1, 2, 3, 4, 30, 45], [0, 13, 26, 39, 5, 6, 7], [12, 25, 38, 0, 13, 5, 6], [12, 25, 38, 0, 13, 26, 6], [0, 14, 28, 42, 4, 12, 11]);
    const r = await val("select jsonb_agg(public._pk_score(array(select x::int from jsonb_array_elements_text(t.v) x)) order by t.o) r from jsonb_array_elements($1::jsonb) with ordinality t(v, o)", [JSON.stringify(cas)]);
    const faux = cas.findIndex((c, i) => P.score(c) !== r[i]); ok(faux < 0, "valeur des mains : 6 006 mains, mêmes nombres que poker.js", faux >= 0 && [cas[faux], P.score(cas[faux]), r[faux]]);
    ok(new Set(r.map(P.categorie)).size === 9, "… et les neuf catégories y sont"); }
  const versJs = (s) => { const { c1, c2, evts, ...e } = s; e.cartes = c1.map((c, k) => c == null ? null : [c, c2[k]]); e.graine = Number(e.graine); return e; };
  const appel = async (f, args) => { const r = await val(`select to_jsonb(x) r from ${f} x`, args); return r && r.nb != null ? r : null; };
  { const rnd = alea(4242); let mains = 0, coups = 0, refus = 0, departs = 0, faux = null, fins = 0;
    for (let g = 0; g < 26 && !faux; g++) {
      const nb = 2 + g % 5, v = ["rapide", "normale", "longue"][g % 3], humains = Array.from({ length: nb }, (_, j) => g % 4 === 0 || j < 2), graine = 1 + Math.floor(rnd() * 2e9), d = Math.floor(rnd() * nb);
      let e = P.nouvelle({ nb, vitesse: v, humains, graine, donneur: d }), s = await appel("public._pk_nouvelle($1, $2, $3, $4, $5)", [nb, v, humains, graine, d]);
      for (let k = 0; k < 260 && e.champion == null && !faux; k++) {
        const S = JSON.stringify(Object.assign({}, s, { evts: [] })); let r, t, quoi;
        if (rnd() < .012) { const j = Math.floor(rnd() * nb); r = P.quitter(e, j); quoi = ["quitter", j]; t = await appel("public._pk_quitter(jsonb_populate_record(null::public._pk_jeu, $1), $2)", [S, j]); departs++; }
        else if (e.etape === 4) { const p = P.melanger(rnd); r = P.distribuer(e, p); quoi = ["distribuer"]; t = await appel("public._pk_distribuer(jsonb_populate_record(null::public._pk_jeu, $1), $2)", [S, p]); mains++; }
        else {
          const niv = Math.floor(rnd() * 3), dj = P.decider(e, e.tour, niv), ds = await val("select public._pk_decider(jsonb_populate_record(null::public._pk_jeu, $1), $2) r", [S, niv]);
          if (!meme(dj, ds)) { faux = ["robot", dj, ds, e]; break; }
          const c = P.choix(e, e.tour), x = rnd(); let a = dj;   // une fois sur trois, un geste au hasard, permis ou non
          if (x < .33) { const m = c.relance ? c.relance.min + Math.floor(rnd() * 30 - 3) * 10 : 40; a = [{ a: "relancer", m }, { a: "relancer", m: c.relance ? c.relance.max : 7 }, { a: "parole", m: 0 }, { a: "suivre", m: 0 }, { a: "relancer", m: m + 3 }][Math.floor(rnd() * 5)]; }
          r = P.agir(e, e.tour, a.a, a.m); quoi = a; t = await appel("public._pk_agir(jsonb_populate_record(null::public._pk_jeu, $1), $2, $3)", [S, a.a, a.m]); coups++; if (!r) refus++;
        }
        if (!r !== !t) { faux = ["permis ?", quoi, !!r, !!t, e]; break; }
        if (!r) continue;
        if (!meme(r.etat, versJs(t)) || !meme(r.evts, t.evts)) { const a = trier(r.etat), b = trier(versJs(t)); faux = [quoi, Object.keys(a).filter(k => JSON.stringify(a[k]) !== JSON.stringify(b[k])).map(k => [k, a[k], b[k]]), r.evts, t.evts]; break; }
        const du = await val("select public._pk_duree($1::jsonb) r", [JSON.stringify(r.evts)]); if (du !== r.evts.reduce((q, y) => q + P.duree(y), 0)) { faux = ["durée", r.evts, du]; break; }
        if (k % 5 === 0) { const j = Math.floor(rnd() * (nb + 1)) - 1, vs = await val("select public._pk_vue_jeu(jsonb_populate_record(null::public._pk_jeu, $1), $2) r", [JSON.stringify(t), j]); if (!meme(vs, P.vue(r.etat, j))) { faux = ["vue", j, vs, P.vue(r.etat, j)]; break; }
          const vj = await val("select jsonb_agg(public._pk_vue_evt(x, $2)) r from jsonb_array_elements($1::jsonb) x", [JSON.stringify(r.evts), j]); if (!meme(vj, r.evts.map(y => P.vueEvt(y, j)))) { faux = ["vue évènement", vj]; break; } }
        e = r.etat; s = t;
      }
      if (e.champion != null) fins++;
    }
    ok(!faux, `moteur : ${coups} gestes (dont ${refus} refusés), ${mains} mains, ${departs} départs, ${fins} parties finies : même état, mêmes évènements, mêmes robots, mêmes vues`, faux);
    ok(mains > 150 && refus > 100 && fins > 5, "… sur assez de cas", { mains, refus, fins }); }

  // ---------- 2. Les tables ----------
  await db.exec("create table if not exists public.defi_groupes (code text, expire_le timestamptz); create table if not exists public.defi_membres (groupe text, joueur text); set role anon");
  const admin = async (q, p) => { await db.exec("reset role"); try { return (await db.query(q, p)).rows; } finally { await db.exec("set role anon"); } };
  const [A, B, C] = ["poker_aaaa", "poker_bbbb", "poker_cccc"], rpc = (f, ...a) => val(`select public.${f}(${a.map((_, i) => "$" + (i + 1)).join(", ")}) r`, a.map(x => x && typeof x === "object" ? JSON.stringify(x) : x));
  const etat = (c, j, vu) => rpc("pk_etat", c, j, vu || 0), brut = async (c) => (await admin("select * from public.pk_salons where code = $1", [c]))[0], temps = (c, s) => admin("update public.pk_salons set tour_le = tour_le - make_interval(secs => $2), suite_le = suite_le - make_interval(secs => $2) where code = $1", [c, s]);
  // Le secret : rien de ce qui part vers un téléphone ne doit contenir les cartes des autres ou celles à venir.
  let fuites = [], recus = 0;
  const controler = async (c, j, r) => {
    const g = r && r.salon ? r.salon : r, s = await brut(c); if (!g || !g.partie || !s.etat) return; recus++;
    const e = s.etat, k = s.sieges.findIndex(x => x.joueur === j), t = JSON.stringify(g), v = g.partie.etat;
    if (/graine|reserve|"c1"|"c2"|"joueur"/.test(t) || t.includes(A) || t.includes(B) || t.includes(C)) fuites.push("mot interdit");
    v.cartes.forEach((x, i) => { if (x && i !== k && !e.montrees.includes(i)) fuites.push(["cartes de", i]); });
    g.partie.journal.filter(x => x.t === "donne").forEach(x => x.mains.forEach((m, i) => { if (Array.isArray(m) && i !== k) fuites.push(["journal", i]); }));
  };
  { const r = await rpc("pk_creer", A, "Ana"), c = r.code; ok(r.ok && /^[A-Z0-9]{6}$/.test(c), "créer une table");
    let g = await etat(c, A); ok(g.existe && g.hote && g.membre && g.partie === null && g.max_membres === 6 && meme(g.reglages, { robots: 0, vitesse: "normale", force: 1 }), "la table attend, avec ses réglages de départ", g);
    let x = await rpc("pk_pret", c, A, true); ok(x.ok && !x.salon.partie, "seul et sans robot : la partie ne part pas");
    ok((await rpc("pk_reglages", c, B, { robots: 2 })).raison === "pas_hote", "seul l'hôte règle la table");
    ok((await rpc("pk_reglages", c, A, { robots: 9 })).raison === "reglages" && (await rpc("pk_reglages", c, A, { vitesse: "folle" })).raison === "reglages", "réglages impossibles refusés");
    ok((await rpc("pk_rejoindre", c, B, "ana")).raison === "pseudo_pris" && (await rpc("pk_rejoindre", c, B, "Ben")).ok && (await rpc("pk_rejoindre", c, B, "Ben")).deja === true && (await rpc("pk_rejoindre", "ZZZZZZ", B, "Ben")).raison === "inconnu", "rejoindre : pseudo pris, entrée, déjà là, code inconnu");
    x = await rpc("pk_reglages", c, A, { robots: 1, vitesse: "rapide", force: 2 }); ok(x.ok && meme(x.salon.reglages, { robots: 1, vitesse: "rapide", force: 2 }), "réglages enregistrés");
    ok((await etat(c, C)).membre === false && (await etat(c, C)).partie === null, "de l'extérieur, on ne voit pas la partie");
    await etat(c, B); x = await rpc("pk_pret", c, B, true); ok(x.salon.partie && x.salon.partie.etat.nb === 3, "tout le monde est prêt : trois joueurs, dont un robot, et les cartes sont données", x);
    const s = await brut(c); ok(s.sieges.filter(y => y.bot).length === 1 && s.sieges.filter(y => !y.bot).length === 2 && s.etat.jetons.length === 3, "les sièges sont bien ceux attendus");
    ok((await rpc("pk_reglages", c, A, { robots: 0 })).raison === "en_cours", "pas de réglage pendant une partie");
    // Une partie entière, jouée par deux téléphones qui suivent les robots de poker.js ; le chrono est avancé à la main.
    const J = [A, B], vus = { [A]: 0, [B]: 0 }; let fini = false, tours = 0, sauts = 0, refuses = {}, dern = null;
    for (; tours < 1500 && !fini; tours++) {
      for (const j of J) { const h = await etat(c, j, vus[j]); await controler(c, j, h); const l = h.partie.journal; if (l.length && l[0].n !== vus[j] + 1 && vus[j]) sauts++; vus[j] = h.partie.etat.n; if (h.partie.finie) fini = true; dern = h; }
      if (fini) break; const b = await brut(c), e = b.etat;
      if (e.etape === 4) { await temps(c, 60); continue; }
      const j = b.sieges[e.tour].joueur, autre = J.find(y => y !== j);
      if (tours % 9 === 0) { const n = (await rpc("pk_jouer", c, autre, e.n, "coucher", 0)).raison; refuses[n] = 1; refuses[(await rpc("pk_jouer", c, j, e.n - 1, "coucher", 0)).raison] = 1; refuses[(await rpc("pk_jouer", c, j, e.n, "relancer", 3)).raison] = 1; }
      const f = versJs(e), d = P.decider(f, e.tour, 1), z = await rpc("pk_jouer", c, j, e.n, d.a, d.m); if (!z.ok) { fuites.push(["geste refusé", d, z.raison]); break; } await controler(c, j, z);
    }
    ok(fini && dern.partie.etat.champion != null, `une partie entière va au bout (${tours} gestes)`); ok(!fuites.length, `secret : ${recus} réponses contrôlées, aucune carte cachée, aucun identifiant`, fuites.slice(0, 4));
    ok(!sauts, "chaque téléphone reçoit tous les évènements, sans trou"); ok(refuses.pas_ton_tour && refuses.retard && refuses.mise, "gestes refusés : pas son tour, écran périmé, mise impossible", refuses);
    const fin = await etat(c, A), ga = fin.membres.map(m => m.victoires).reduce((a, b) => a + b, 0); ok(fin.membres.every(m => m.parties === 1) && ga === (fin.partie.sieges[fin.partie.etat.champion].bot ? 0 : 1) && [...fin.partie.etat.places].sort().join("") === "123", "bilan : une partie chacun, une victoire au plus, trois places", fin.membres);
    // Revanche
    await etat(c, B); x = await rpc("rv_repondre", "poker", c, A, 1, true); ok(x.ok && !x.lancee && x.salon.revanche.moi, "revanche proposée"); x = await rpc("rv_repondre", "poker", c, B, 1, true); ok(x.lancee && x.salon.partie.numero === 2 && !x.salon.partie.finie, "acceptée : la deuxième partie part", x);
    ok(x.salon.partie.etat.n > fin.partie.etat.n, "le numéro des évènements continue d'une partie à l'autre");
    // Chrono et pause
    const attendre = async () => { for (let k = 0; k < 60; k++) { const b = await brut(c); if (b.etat.etape < 4) return b; await temps(c, 60); await etat(c, A); await etat(c, B); } };
    let b = await attendre(), j = b.sieges[b.etat.tour].joueur, n = b.etat.n; await temps(c, 20); await etat(c, j); ok((await brut(c)).etat.n === n, "avant 30 secondes, le serveur attend");
    await temps(c, 15 + 10); let h = await etat(c, J.find(y => y !== j), n); ok(h.partie.etat.n > n && h.partie.sieges.some(y => y.auto) && h.partie.journal[0].t === "mise" && ["parole", "coucher"].includes(h.partie.journal[0].a), "temps écoulé : parole ou couché, et le joueur est en pause", h.partie.journal[0]);
    x = await rpc("pk_revenir", c, j, 0); ok(x.ok && !x.salon.partie.sieges.some(y => y.auto), "« Je reprends » : la pause est finie");
    b = await attendre(); n = b.etat.n; await temps(c, 3600); await etat(c, A); await etat(c, B); ok((await brut(c)).etat.n === n, "table laissée en plan une heure : le chrono repart, personne n'est puni");
    // Abandon
    x = await rpc("pk_abandonner", c, B, 0); const e2 = (await brut(c)).etat, kb = (await brut(c)).sieges.findIndex(y => y.joueur === B); ok(x.ok && (e2.quitte[kb] || e2.champion != null) && e2.jetons[kb] === 0, "abandon : ses jetons sortent du jeu", e2);
    x = await rpc("pk_abandonner", c, A, 0); ok((await brut(c)).etat.champion != null, "plus aucun humain : la partie s'arrête"); ok((await rpc("pk_abandonner", c, C, 0)).raison === "pas_membre", "un inconnu n'abandonne rien");
  }
  { // Seul en ligne avec cinq robots
    const c = (await rpc("pk_creer", A, "Ana")).code; await rpc("pk_reglages", c, A, { robots: 5 }); const x = await rpc("pk_pret", c, A, true); ok(x.salon.partie && x.salon.partie.etat.nb === 6 && new Set(x.salon.partie.sieges.map(y => y.pseudo.toLowerCase())).size === 6, "seul avec cinq robots : la table est pleine, six prénoms différents", x);
    await rpc("pk_rejoindre", c, C, "Cléo"); const g = await etat(c, C); await controler(c, C, g); ok(g.partie.etat.moi === -1 && g.partie.etat.cartes.every(y => !y), "arrivé en cours de partie : spectateur, sans voir aucune carte"); }
  // Amis : invitation, conversation, blocage
  { for (const [j, p] of [[A, "Ana"], [B, "Ben"]]) await rpc("am_profil", j, p).catch(() => null);
    const c = (await rpc("pk_creer", A, "Ana")).code; await rpc("pk_rejoindre", c, B, "Ben");
    const v = (await admin("select public._conv_salon('poker', $1, $2) r", [c, A]))[0].r; ok(v.ouvert && v.nb === 2 && v.max === 6 && v.membre && v.a_moi === false, "conversation : la carte de la partie connaît la table", v);
    const f = (await admin("select public._amis_cible($1, $2::jsonb) r", [A, JSON.stringify({ jeu: "poker", salon: c, pseudo: "Ben" })]))[0].r; ok(f && JSON.stringify(f).includes(B), "signaler ou bloquer : le joueur visé est trouvé", f);
    await admin("select public._amis_bloquer($1, $2, $3)", [A, B, "Ben"]); ok((await etat(c, A)).ouvert === false, "bloquer quelqu'un ferme la table partagée"); }
  // Droits
  { const l = await admin("select p.proname n, has_function_privilege('anon', p.oid, 'execute') a, has_function_privilege('authenticated', p.oid, 'execute') b from pg_proc p where p.pronamespace = 'public'::regnamespace and (proname like 'pk\\_%' or proname like '\\_pk\\_%')");
    ok(l.filter(x => x.a).map(x => x.n).sort().join() === "pk_abandonner,pk_creer,pk_etat,pk_jouer,pk_pret,pk_reglages,pk_rejoindre,pk_revenir" && !l.some(x => x.b), "droits : seules les huit fonctions du jeu sont appelables", l.filter(x => x.a).map(x => x.n));
    let n = 0; for (const t of ["pk_salons", "pk_membres"]) await db.query("select * from public." + t).catch(() => n++); ok(n === 2, "les tables ne se lisent pas de l'extérieur"); }
  console.log(`\n${total - echecs}/${total} vérifications réussies.`); process.exit(echecs ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
