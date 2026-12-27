// SZPAKI entre amis : les vraies fonctions SQL (sql/2026-12-23_szpaki.sql, puis sql/2026-12-27_regles_navale_szpaki_bataille.sql : une Dame ou un Roi à la fois) sur un Postgres en mémoire.
// Prises permises et décompte comparés au moteur du navigateur (szpaki.js), parties entières jouées coup par coup des
// deux côtés, mains cachées, coups refusés, délai passé (le serveur joue), manche suivante, fin de partie, revanche,
// abandon, conversation, blocage, droits, garde-fou des fonctions partagées.
// Prérequis : npm install --no-save @electric-sql/pglite (dans tests/ ou via NODE_PATH), puis node tests/test_szpaki_sql.js
const fs = require("fs"), path = require("path");
let echecs = 0, total = 0;
const ok = (c, m, d) => { total++; console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
global.window = {}; global.localStorage = { getItem: () => null, setItem() {} }; require("../szpaki.js"); const S = window.QuotidienSzpaki; delete global.window;   // sinon Postgres se croit dans une page
let g = 11; const rnd = () => { g = (g * 1103515245 + 12345) % 2147483648; return g / 2147483648; };
const tri = (l) => l.slice().sort((a, b) => a - b), cle = (l) => tri(l).join(","), six = (x) => Math.round(x * 6), canon = (x) => Array.isArray(x) ? x.map(canon) : x && typeof x === "object" ? Object.keys(x).sort().reduce((o, k) => { o[k] = canon(x[k]); return o; }, {}) : x, meme = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
const tab = (l) => `'{${l.join(",")}}'`;
const { FICHIERS } = require("./sql_tous.js");
(async () => {
  let PGlite;
  try { ({ PGlite } = require("@electric-sql/pglite")); }
  catch (e) { console.log("Postgres en mémoire absent : npm install --no-save @electric-sql/pglite (dans tests/), puis relancer."); process.exit(2); }
  const db = new PGlite(), lire = (f) => fs.readFileSync(path.join(__dirname, "..", "sql", f), "utf8");
  await db.exec("create role anon; create role authenticated;");
  for (const f of [...FICHIERS, FICHIERS[FICHIERS.length - 1]]) await db.exec(lire(f));
  ok(true, "tous les fichiers SQL des amis et de leurs jeux s'installent dans l'ordre, et le dernier (règles du 27/12/2026) se rejoue tel quel");
  await db.exec("create table if not exists public.bac_salons (code text, expire_le timestamptz); create table if not exists public.bac_membres (salon text, joueur text); create table if not exists public.defi_groupes (code text, expire_le timestamptz); create table if not exists public.defi_membres (groupe text, joueur text);");
  const un = async (q, p) => (await db.query(q, p)).rows[0].r, admin = async (q) => { await db.exec("reset role"); const r = await db.query(q); await db.exec("set role anon"); return r.rows; };
  const f = (nom, ...a) => un(`select public.${nom}(${a.map((_, i) => "$" + (i + 1)).join(",")}) as r`, a);

  console.log("Prises permises : le serveur et le navigateur sont d'accord");
  // 300 centres tirés au sort (0 à 13 cartes) ; pour chacun, les 52 cartes jouées, en une requête.
  const faux = []; let nbPrises = 0;
  for (let i = 0; i < 300; i++) {
    const p = S.melanger(S.paquet(), rnd), centre = p.slice(0, i < 12 ? i : Math.floor(rnd() * 14));
    const lignes = (await db.query("select c, (select jsonb_agg(to_jsonb(o)) from public._sz_options($1::int[], c) o) as o from generate_series(0, 51) c", [centre])).rows;
    for (const l of lignes) { if (centre.includes(l.c)) continue; const a = (l.o || []).map(cle).sort(), b = S.options(centre, l.c).map(cle).sort(); nbPrises += b.length; if (!meme(a, b)) faux.push([centre, l.c, a, b]); }
  }
  ok(!faux.length && nbPrises > 3000, `300 centres, chaque carte du paquet : les mêmes prises permises des deux côtés (${nbPrises} prises comparées)`, faux.slice(0, 2));
  const opt = async (centre, c) => ((await un("select jsonb_agg(to_jsonb(o)) as r from public._sz_options($1::int[], $2) o", [centre, c])) || []).map(cle).sort();
  // 6♠ = 5, 5♥ = 17, 5♦ = 30, 3♦ = 28, 3♣ = 41, 2♠ = 1, As♥ = 13, V♠ = 10, V♥ = 23, D♥ = 24, D♦ = 37, D♣ = 50, R♠ = 12, R♥ = 25, 4♠ = 3.
  ok(meme(await opt([17, 30, 28, 41, 1, 13], 5), ["1,28", "1,41", "17", "30"].sort()) && meme(await opt([28, 13, 1, 0], 7), ["0,1", "1,13", "28"].sort()) && meme(await opt([17, 12, 24], 0), []) && meme(await opt([], 5), []),
    "un 6 fait 11 avec un 5, ou avec 3 + 2 ; un 8 avec un 3, ou avec 2 + As : chaque façon est une prise, les figures ne comptent pas dans une somme");
  ok(meme(await opt([3, 17, 24, 12], 23), ["3,17"]) && meme(await opt([3, 17, 10, 24], 23), ["10"]) && meme(await opt([24, 12], 23), []), "un Valet ramasse toutes les cartes de l'As au 10 ; s'il y a un Valet au centre, il ne prend que lui ; rien à prendre sinon");
  ok(meme(await opt([24, 37, 12, 3], 50), ["24", "37"]) && meme(await opt([24, 37, 12, 3], 25), ["12"]) && meme(await opt([12, 3], 50), []) && meme(await opt([24, 3], 25), []), "une Dame prend une Dame (au choix s'il y en a deux), un Roi un Roi, et rien d'autre");

  await db.exec("set role anon");
  const J = { A: "appareil-alice", B: "appareil-bob-1", C: "appareil-chloe", D: "appareil-david" }, code = {};
  for (const [k, n] of [["A", "Alice"], ["B", "Bob"], ["C", "Chloé"], ["D", "David"]]) code[k] = (await f("am_profil", J[k], n)).code;
  for (const [x, y] of [["A", "B"], ["A", "C"], ["B", "C"]]) { await f("am_ajouter", J[x], code[y]); await f("am_ajouter", J[y], code[x]); }
  const pouls = (k) => f("am_pouls", J[k], "amis", true), lien = async (k, n) => (await pouls(k)).amis.find(x => x.pseudo === n).lien, etat = (k, c) => f("sz_etat", c, J[k]);
  const CLE = ["A", "B", "C", "D"], moi = (e) => e.membres.find(m => m.moi), proche = (a, b, tol) => Math.abs(a - b) < (tol || 1500);
  // Ce que la base contient vraiment (lu sans passer par les fonctions du jeu).
  const base = async (c) => (await admin(`select jsonb_build_object('s', to_jsonb(s), 'ms', (select jsonb_agg(to_jsonb(m) order by m.siege) from public.sz_membres m where m.salon = s.code)) as r from public.sz_salons s where s.code = '${c}'`))[0].r;
  const passe = (c, s) => admin(`update public.sz_salons set tour_fin = tour_fin - interval '${s} seconds' where code = '${c}'`);
  const absents = (c) => admin(`update public.sz_membres set vu_le = now() - interval '1 minute' where salon = '${c}'`);
  // Une position posée à la main : le centre, la pioche, le tour, et pour chaque siège sa main, ses prises et son score (en sixièmes).
  const poser = async (c, o) => { await admin(`update public.sz_salons set centre = ${tab(o.centre || [])}, pioche = ${tab(o.pioche || [])}, tour = ${o.tour}, dernier = ${o.dernier == null ? "null" : o.dernier}, phase = 'jeu', journal = '[]' where code = '${c}'`);
    for (let j = 0; j < o.mains.length; j++) await admin(`update public.sz_membres set main = ${tab(o.mains[j])}, prises = ${tab((o.prises || [])[j] || [])}${o.scores ? `, score = ${o.scores[j]}` : ""} where salon = '${c}' and siege = ${j}`); };
  const jouer = async (k, c, carte, prise) => { const e = await etat(k, c); return f("sz_jouer", c, J[k], e.partie.numero, e.partie.coup, carte, prise || []); };

  console.log("Une table à deux dans la conversation");
  const duo = (await f("m_ouvrir", J.A, [await lien("A", "Bob")], "")).id;
  ok((await f("sz_creer", J.A, "Alice", 45, 2, 21)).raison === "delai" && (await f("sz_creer", J.A, "Alice", null, 2, 21)).raison === "delai" && (await f("sz_creer", J.A, "Alice", 60, 5, 21)).raison === "places" && (await f("sz_creer", J.A, "Alice", 60, 1, 21)).raison === "places"
    && (await f("sz_creer", J.A, "Alice", 60, 2, 20)).raison === "cible" && (await f("sz_creer", J.A, "Alice", 60, 2, null)).raison === "cible" && (await f("sz_creer", J.A, "", 60, 2, 21)).raison === "pseudo", "rythme inconnu, 1 ou 5 places, 20 points, pseudo vide : refusé (jamais plus de quatre joueurs)");
  const T = (await f("sz_creer", J.A, "Alice", 60, 2, 21)).code;
  ok(/^[A-Z0-9]{6}$/.test(T) && (await f("m_partie", J.A, duo, "szpaki", T)).envoyees === 1, "Alice crée une table à deux, en direct, en 21 points, et la pose dans la conversation : Bob est invité");
  const inv = (await pouls("B")).invitations[0]; ok(inv && inv.jeu === "szpaki" && inv.code === T, "Bob voit l'invitation", inv);
  const carte = async (k) => (await f("m_messages", J[k], duo, null, null)).messages.find(m => m.genre === "partie").salon;
  const c0 = await carte("B"); ok(c0.ouvert && c0.nb === 1 && c0.max === 2 && !c0.membre && c0.a_moi === false && c0.duree === 60, "la carte : une place libre sur deux, 60 secondes par tour", c0);
  let eA = await etat("A", T);
  ok(eA.partie === null && eA.en_cours === false && eA.hote && eA.max_membres === 2 && eA.cible === 21 && (await f("sz_demarrer", T, J.A, 0)).raison === "seul" && (await f("sz_jouer", T, J.A, 0, 0, 5, [])).raison === "pas_de_partie", "pas de partie tant qu'Alice est seule, et elle ne peut pas la lancer seule");
  ok((await f("sz_rejoindre", T, J.B, "alice")).raison === "pseudo_pris" && (await f("sz_rejoindre", T, J.B, "Bob")).ok && (await f("sz_rejoindre", T, J.B, "Bob")).deja && (await f("sz_rejoindre", T, J.C, "Chloé")).raison === "complet" && (await f("sz_rejoindre", "ZZZZZZ", J.C, "Chloé")).raison === "inconnu", "Bob rejoint ; une troisième personne ne peut pas s'asseoir à une table de deux");
  let eB = await etat("B", T); eA = await etat("A", T); let B0 = await base(T);
  const toutes = (b) => b.s.centre.concat(b.s.pioche, ...b.ms.map(m => m.main), ...b.ms.map(m => m.prises));
  ok(eB.partie.numero === 1 && eB.en_cours && eB.partie.manche === 1 && eB.partie.phase === "jeu" && eB.partie.nb === 2 && [0, 1].includes(eB.partie.tour) && eB.partie.tour === eB.partie.premier0 && eB.partie.centre.length === 4 && eB.partie.pioche === 40
    && eB.partie.main.length === 4 && eA.partie.main.length === 4 && eB.partie.gagnant === null && eB.partie.mon_siege === 1 && eA.partie.mon_siege === 0 && eB.partie.journal.length === 0 && eB.partie.decompte === null
    && eB.membres.length === 2 && eB.membres.every(m => m.joue && !m.abandon && m.score === 0 && m.cartes === 4 && m.prises === 0 && m.trefles === 0 && !m.deux && !m.dix) && proche(eB.partie.reste_ms, 60000) && !(await pouls("B")).invitations.length,
    "la table est pleine : la partie 1 commence, 4 cartes au centre, 4 cartes chacun, 40 à la pioche, 60 secondes pour jouer ; l'invitation de Bob est réglée", eB);
  ok(new Set(toutes(B0)).size === 52 && toutes(B0).length === 52 && meme(eA.partie.main, B0.ms[0].main) && meme(eB.partie.main, B0.ms[1].main) && meme(eA.partie.centre, B0.s.centre), "les 52 cartes sont en jeu, une fois chacune ; chacun reçoit sa main, et le même centre");
  const CLES_M = ["abandon", "auto", "avatar", "cartes", "deux", "dix", "en_ligne", "hote", "joue", "moi", "parties", "prises", "pseudo", "score", "siege", "trefles", "victoires"];
  const CLES_P = ["centre", "coup", "decompte", "dernier", "fin", "gagnant", "journal", "main", "manche", "mon_siege", "nb", "numero", "phase", "pioche", "premier0", "reste_ms", "tour"];
  const secret = (e, b, siege) => meme(Object.keys(e.partie).sort(), CLES_P) && e.membres.every(m => meme(Object.keys(m).sort(), CLES_M)) && typeof e.partie.pioche === "number" && meme(e.partie.main, b.ms[siege].main);
  ok(secret(eA, B0, 0) && secret(eB, B0, 1) && !meme(eA.partie.main, eB.partie.main), "un téléphone ne reçoit que sa main : des autres, le nombre de cartes ; de la pioche, le nombre de cartes");
  const eC = await etat("C", T); ok(eC.partie === null && eC.membre === false && eC.en_cours === true && eC.membres.every(m => !("score" in m) && !("cartes" in m) && !("prises" in m)) && !/appareil/.test(JSON.stringify(eB) + JSON.stringify(eC)), "quelqu'un qui n'est pas à la table ne voit rien de la partie ; aucun identifiant d'appareil ne sort");
  const sP = eA.partie.tour, sS = 1 - sP, P = CLE[sP], Sx = CLE[sS];   // P joue, Sx attend
  ok((await carte(P)).a_moi === true && (await carte(Sx)).a_moi === false, "la carte dit « à toi de jouer » à celui dont c'est le tour, pas à l'autre");

  console.log("Les coups : ce que le serveur accepte et refuse");
  const mains = (mP, mS) => sP === 0 ? [mP, mS] : [mS, mP];
  await poser(T, { centre: [17, 28, 41, 12], tour: sP, mains: mains([5, 33, 23, 50], [0, 13, 2, 20]), pioche: B0.s.pioche });
  const c1 = (await etat(P, T)).partie.coup;
  ok((await f("sz_jouer", T, J[Sx], 1, c1, 0, [])).raison === "pas_ton_tour" && (await f("sz_jouer", T, J.C, 1, c1, 5, [17])).raison === "pas_membre" && (await f("sz_jouer", T, J[P], 1, c1, 0, [])).raison === "carte"
    && (await f("sz_jouer", T, J[P], 1, c1, null, [])).raison === "carte" && (await f("sz_jouer", T, J[P], 1, c1, 99, [])).raison === "carte", "on ne joue pas hors de son tour ; un étranger ne peut rien ; on ne joue pas une carte qu'on n'a pas (celle de l'autre non plus)");
  ok((await f("sz_jouer", T, J[P], 1, c1, 5, [])).raison === "prise_obligatoire" && (await f("sz_jouer", T, J[P], 1, c1, 5, null)).raison === "prise_obligatoire" && (await f("sz_jouer", T, J[P], 1, c1, 5, [28])).raison === "prise"
    && (await f("sz_jouer", T, J[P], 1, c1, 5, [17, 99])).raison === "prise" && (await f("sz_jouer", T, J[P], 1, c1, 5, [17, 17])).raison === "prise" && (await f("sz_jouer", T, J[P], 1, c1, 5, [12])).raison === "prise" && (await f("sz_jouer", T, J[P], 1, c1, 33, [28, 41])).raison === "prise"
    && (await f("sz_jouer", T, J[P], 1, c1 - 1, 33, [28])).raison === "retard" && (await f("sz_jouer", T, J[P], 2, c1, 33, [28])).raison === "retard" && meme((await base(T)).s.centre, [17, 28, 41, 12]),
    "un 6 qui peut prendre un 5 ne se pose pas ; 6 + 3 ne fait pas 11 ; une carte absente du centre, prise deux fois ou une figure dans la somme : refusé ; une seule façon à la fois ; envoi en retard écarté ; rien n'a bougé");
  let r = await f("sz_jouer", T, J[P], 1, c1, 33, [41]);
  ok(r.ok && meme(r.salon.partie.centre, [17, 28, 12]) && moi(r.salon).prises === 2 && moi(r.salon).trefles === 1 && moi(r.salon).cartes === 3 && meme(r.salon.partie.main, [5, 23, 50]) && r.salon.partie.dernier === sP && r.salon.partie.tour === sS && r.salon.partie.coup === c1 + 1
    && meme(r.salon.partie.journal, [{ n: c1 + 1, j: sP, c: 33, p: [41], s: null, r: null }]) && proche(r.salon.partie.reste_ms, 60000), "un 8 prend l'un des deux 3 (le joueur choisit lequel) : 2 cartes ramassées, dont un trèfle ; la main passe, avec un nouveau délai", r.salon.partie);
  ok((await f("sz_jouer", T, J[P], 1, c1, 33, [41])).raison === "retard" && (await f("sz_jouer", T, J[P], 1, c1 + 1, 5, [17])).raison === "pas_ton_tour" && (await carte(Sx)).a_moi === true && (await carte(P)).a_moi === false, "la même carte envoyée deux fois n'est jouée qu'une fois ; le tour est fini ; la carte de la conversation suit");
  ok((await jouer(Sx, T, 0, [17])).raison === "prise", "un As ne prend pas un 5 seul"); r = await jouer(Sx, T, 0, []);
  ok(r.ok && meme(r.salon.partie.centre, [17, 28, 12, 0]) && moi(r.salon).prises === 0 && r.salon.partie.dernier === sP && meme(r.salon.partie.journal.map(x => x.c), [33, 0]), "l'As ne fait 11 avec rien : il est posé au centre, face visible", r.salon.partie.centre);
  ok((await jouer(P, T, 23, [17])).raison === "prise" && (await jouer(P, T, 23, [0, 17, 28, 12])).raison === "prise", "un Valet ne choisit pas : il ramasse toutes les cartes de l'As au 10, pas les figures"); r = await jouer(P, T, 23, [28, 0, 17]);
  ok(r.ok && meme(r.salon.partie.centre, [12]) && moi(r.salon).prises === 6 && meme(r.salon.partie.journal[2].p, [0, 17, 28]), "le Valet ramasse l'As, le 5 et le 3 ; le Roi reste au centre", r.salon.partie);
  ok(!JSON.stringify((await etat(Sx, T)).partie.journal).includes("50") && meme((await etat(Sx, T)).partie.journal, r.salon.partie.journal), "les deux joueurs voient les mêmes cartes jouées (jamais celles qui sont encore en main)");
  await poser(T, { centre: [10, 3, 24, 37, 12], tour: sP, mains: mains([49, 50, 25, 19], [0, 13, 2, 20]), pioche: B0.s.pioche });
  ok((await jouer(P, T, 49, [3])).raison === "prise" && (await jouer(P, T, 49, [3, 10])).raison === "prise" && (await jouer(P, T, 50, [24, 37])).raison === "prise" && (await jouer(P, T, 50, [])).raison === "prise_obligatoire" && (await jouer(P, T, 25, [])).raison === "prise_obligatoire" && (await jouer(P, T, 19, [3])).ok,
    "Valet au centre : un Valet ne prend que lui ; une Dame ne prend pas deux Dames ; un Roi qui peut prendre un Roi le prend ; 7 + 4 = 11");

  console.log("Délai passé : le serveur joue la carte");
  await poser(T, { centre: [17, 2], tour: sS, mains: mains([49, 50, 25], [5, 7, 12, 0]), pioche: B0.s.pioche });
  await admin(`update public.sz_salons set tour_fin = now() + interval '60 seconds' where code = '${T}'`); await absents(T);
  const c2 = (await base(T)).s.coup; await passe(T, 61); r = await etat(P, T); let mS = r.membres.find(m => !m.moi);
  ok(r.partie.tour === sP && mS.auto === true && mS.cartes === 3 && mS.prises === 2 && r.partie.coup === c2 + 1 && meme(r.partie.journal.slice(-1)[0], { n: c2 + 1, j: sS, c: 5, p: [17], s: null, r: null }),
    `${Sx} n'a pas joué en 60 secondes : le serveur a joué pour lui la carte qui ramasse le plus (à égalité, la plus petite), la main revient à ${P}`, r.partie.journal);
  r = await jouer(P, T, 50, []);
  ok(r.ok && proche(r.salon.partie.reste_ms, 5000, 1200) && (await pouls(Sx)).invitations.some(i => i.jeu === "szpaki" && i.code === T), `${Sx} est toujours absent : son tour ne durera que 5 secondes, et le bandeau le prévient`, r.salon.partie.reste_ms);
  r = await etat(Sx, T);
  ok(moi(r).auto === false && proche(r.partie.reste_ms, 60000) && r.partie.tour === sS && !(await pouls(Sx)).invitations.length, `${Sx} revient devant la table : il reprend la main, avec tout son délai, et le bandeau disparaît`, r.partie.reste_ms);
  await poser(T, { centre: [12], tour: sS, mains: mains([49, 25], [20, 2, 23]), pioche: B0.s.pioche }); await admin(`update public.sz_salons set tour_fin = now() + interval '60 seconds' where code = '${T}'`);
  await absents(T); await passe(T, 61); r = await etat(P, T);
  ok(meme(r.partie.centre, [12, 2]) && r.membres.find(m => !m.moi).auto && r.partie.journal.slice(-1)[0].c === 2 && r.partie.journal.slice(-1)[0].p.length === 0, "aucune carte ne prend rien (un Valet seul face à un Roi non plus) : le serveur pose la plus petite, le 3", r.partie.journal.slice(-1));

  console.log("Fin d'une manche : le reste du centre, le décompte, la manche suivante");
  // Dernières cartes : P joue un 6 qui prend un 5 ; l'autre pose un Roi ; P, dernier à avoir pris, ramasse le reste.
  const reste = Array.from({ length: 52 }, (_, i) => i).filter(c => ![5, 12, 17, 30].includes(c));
  const trefles = reste.filter(c => c >= 39), autres = reste.filter(c => c < 39 && c !== 1 && c !== 35);   // 13 trèfles ; 33 autres cartes, sans le 2 de pique ni le 10 de carreau
  // P : 7 trèfles, le 10 de carreau et 14 autres = 22 cartes ; l'autre : 6 trèfles, le 2 de pique et 19 autres = 26 cartes.
  const prP = trefles.slice(0, 7).concat([35], autres.slice(0, 14)), prS = trefles.slice(7).concat([1], autres.slice(14));
  const finManche = async (c, scores) => { await poser(c, { centre: [17, 30], tour: sP, mains: mains([5], [12]), prises: mains(prP, prS), scores: scores && mains(scores[0], scores[1]), pioche: [] }); await jouer(P, c, 5, [17]); return jouer(Sx, c, 12, []); };
  r = await finManche(T, [0, 0]); let D = r.salon.partie.decompte; const parSiege = (a, b) => mains(a, b);
  ok(r.ok && r.salon.partie.phase === "decompte" && r.salon.partie.tour === null && r.salon.partie.gagnant === null && meme(r.salon.partie.centre, []) && meme(r.salon.partie.journal.slice(-1)[0].r, { j: sP, cartes: [30, 12] }) && r.salon.partie.journal.slice(-1)[0].s === "manche"
    && meme(D.ramasse, { j: sP, cartes: [30, 12] }) && r.salon.membres.every(m => m.prises === 26 && m.cartes === 0), "dernière carte de la manche : le dernier joueur à avoir fait une prise ramasse le reste du centre (26 cartes chacun)", r.salon.partie);
  ok(D.manche === 1 && meme(D.cartes, [26, 26]) && meme(D.plusCartes, [true, true]) && meme(D.ptsCartes, [6, 6]) && meme(D.trefles, parSiege(7, 6)) && meme(D.plusTrefles, parSiege(true, false)) && meme(D.ptsTrefles, parSiege(6, 0))
    && D.dix === sP && D.deux === sS && meme(D.points, parSiege(18, 12)) && meme(D.avant, [0, 0]) && meme(D.apres, parSiege(18, 12)) && D.points[0] + D.points[1] === 30 && r.salon.membres.find(m => m.siege === sP).score === 18,
    "décompte : égalité aux cartes, 1 point chacun (au lieu de 2) ; le plus de trèfles 1 point ; 2 de pique 1 point ; 10 de carreau 1 point : 3 points et 2 points, 5 en tout", D);
  ok(proche(r.salon.partie.reste_ms, 60000) && (await jouer(P, T, 5, [])).raison === "pas_de_partie" && (await f("sz_suite", T, J.C, 1, 1)).raison === "pas_membre" && (await f("sz_suite", T, J[P], 1, 2)).salon.partie.phase === "decompte" && (await f("sz_suite", T, J[P], 2, 1)).salon.partie.phase === "decompte",
    "pendant le décompte on ne joue pas ; un étranger, ou une demande pour une autre manche, ne lance rien");
  const cD = r.salon.partie.coup, s1 = await f("sz_suite", T, J[Sx], 1, 1), s2 = await f("sz_suite", T, J[P], 1, 1); B0 = await base(T);
  ok(s1.ok && s1.salon.partie.manche === 2 && s2.salon.partie.manche === 2 && s2.salon.partie.coup === cD + 1 && s1.salon.partie.phase === "jeu" && s1.salon.partie.tour === sS && s1.salon.partie.journal.length === 0 && s1.salon.partie.decompte.manche === 1
    && s1.salon.partie.centre.length === 4 && s1.salon.partie.main.length === 4 && s1.salon.partie.pioche === 40 && new Set(toutes(B0)).size === 52 && s1.salon.membres.every(m => m.prises === 0 && m.cartes === 4) && s1.salon.membres.find(m => m.siege === sP).score === 18,
    "manche suivante : une seule est donnée même si les deux la demandent ; nouveau paquet, l'autre joueur commence, les scores restent, le dernier décompte reste lisible", s1.salon.partie);
  // Une manche sans aucune prise : les cartes du centre ne vont à personne, personne ne marque.
  await poser(T, { centre: [], tour: sP, mains: mains([12], [11]), prises: [[], []], pioche: [] }); await jouer(P, T, 12, []); r = await jouer(Sx, T, 11, []); D = r.salon.partie.decompte;
  ok(r.salon.partie.phase === "decompte" && meme(D.ramasse, { j: null, cartes: [12, 11] }) && meme(r.salon.partie.centre, [12, 11]) && meme(D.points, [0, 0]) && meme(D.plusCartes, [false, false]) && meme(D.plusTrefles, [false, false]) && D.deux === -1 && D.dix === -1,
    "une manche sans aucune prise (règle provisoire) : les cartes du centre ne vont à personne, et personne ne marque", D);
  await absents(T); await passe(T, 61); r = await etat(P, T);
  ok(r.partie.manche === 3 && r.partie.phase === "jeu" && r.partie.main.length === 4 && r.partie.tour === sP, "personne ne demande la manche suivante : passé le délai, le serveur la donne", r.partie);

  console.log("Fin de partie, revanche");
  r = await finManche(T, [19 * 6, 20 * 6]);
  ok(r.salon.partie.phase === "decompte" && r.salon.partie.gagnant === null && r.salon.membres.every(m => m.score === 22 * 6) && r.salon.en_cours, "les deux joueurs passent 21 au même décompte, à égalité (22 partout) : une manche de plus (règle provisoire)", r.salon.membres.map(m => m.score));
  await f("sz_suite", T, J[P], 1, r.salon.partie.manche); r = await finManche(T, [20 * 6, 20 * 6]);
  ok(r.salon.partie.phase === "fin" && r.salon.partie.gagnant === sP && r.salon.partie.fin === "score" && r.salon.partie.tour === null && r.salon.partie.reste_ms === null && r.salon.en_cours === false && r.salon.membres.every(m => m.parties === 1)
    && r.salon.membres.find(m => m.siege === sP).victoires === 1 && r.salon.membres.find(m => m.siege === sS).victoires === 0 && meme(r.salon.partie.decompte.apres, parSiege(23 * 6, 22 * 6)),
    "23 contre 22 : les deux ont passé 21, le plus haut score gagne (règle provisoire)", r.salon.partie);
  ok((await jouer(P, T, 5, [])).raison === "pas_de_partie" && (await f("sz_abandonner", T, J[Sx], 1)).salon.partie.gagnant === sP && (await f("sz_suite", T, J[Sx], 1, r.salon.partie.manche)).salon.partie.phase === "fin" && (await etat("A", T)).membres.every(m => m.parties === 1), "la partie finie ne bouge plus, et n'est comptée qu'une fois");
  const bil = await f("m_messages", J.A, duo, null, null); ok(bil.messages.find(m => m.genre === "partie").bilan.n === 1 && bil.palmares[0].jeu === "szpaki" && bil.palmares[0].n === 1 && (await carte("A")).a_moi === false, "le résultat est dans la conversation", bil.palmares);
  const fini = (await base(T)).s, ouvreur = (fini.premier0 + fini.manche - 1) % 2, r0 = await f("sz_demarrer", T, J[Sx], 1), r1 = await f("sz_demarrer", T, J[P], 1), r2 = await f("sz_demarrer", T, J[Sx], 1);
  ok(r0.salon.partie.numero === 1 && r1.ok && r1.salon.partie.numero === 2 && r2.salon.partie.numero === 2 && r1.salon.partie.tour === 1 - ouvreur && r1.salon.partie.manche === 1 && r1.salon.partie.decompte === null && r1.salon.membres.every(m => m.score === 0 && m.joue && !m.auto && m.cartes === 4),
    "revanche : elle part quand les deux l'ont acceptée, une seule fois ; scores à zéro, celui qui n'a pas ouvert la dernière manche commence", r1.salon.partie);
  const Tc = (await f("sz_creer", J.A, "Alice", 30, 2, 11)).code; await f("sz_rejoindre", Tc, J.B, "Bob"); const sPc = (await etat("A", Tc)).partie.tour;
  if (sPc !== sP) await admin(`update public.sz_salons set premier0 = ${sP}, tour = ${sP} where code = '${Tc}'`);
  r = await finManche(Tc, [8 * 6, 9 * 6 + 3]);
  ok(r.salon.partie.phase === "fin" && r.salon.partie.gagnant === sS && meme(r.salon.partie.decompte.apres, parSiege(11 * 6, 11 * 6 + 3)) && r.salon.cible === 11 && proche((await etat("A", (await f("sz_creer", J.A, "Alice", 30, 2, 25)).code)).cible, 25, 1),
    "partie en 11 points : 11 contre 11½, le demi-point d'un partage décide ; le but choisi à la création est gardé", r.salon.partie.decompte);

  console.log("Le décompte : le serveur et le navigateur sont d'accord");
  const Z = (await f("sz_creer", J.A, "Alice", 259200, 4, 25)).code; await f("sz_rejoindre", Z, J.B, "Bob"); await f("sz_rejoindre", Z, J.C, "Chloé"); await f("sz_rejoindre", Z, J.D, "David");
  const fauxD = []; let partages = 0, tiers = 0;
  for (let i = 0; i < 240; i++) {
    const nb = 2 + i % 3, p = S.melanger(S.paquet(), rnd), prises = Array.from({ length: nb }, () => []);
    // Une fois sur trois, des tas de même taille (pour les égalités : 17 cartes chacun à trois, 13 à quatre) ; parfois des cartes restées au centre, ou personne.
    const egaux = Math.floor(i / 3) % 3 === 0, nbCartes = i % 40 === 39 ? 0 : egaux ? (nb === 3 ? 51 : 52) : i % 7 === 6 ? 40 : 52;
    p.slice(0, nbCartes).forEach((c, k) => prises[egaux ? k % nb : Math.min(nb - 1, Math.floor(rnd() * nb * (i % 2 ? 1 : 1.3)))].push(c));
    const d = S.decompte(prises), att = { cartes: d.cartes, trefles: d.trefles, plusCartes: d.plusCartes, plusTrefles: d.plusTrefles, ptsCartes: d.ptsCartes.map(six), ptsTrefles: d.ptsTrefles.map(six), deux: d.deux, dix: d.dix, points: d.points.map(six) };
    await db.exec("reset role");
    await db.exec(`update public.sz_salons set nb = ${nb}, phase = 'jeu', gagnant = null, manche = 1 where code = '${Z}'; update public.sz_membres set score = 0, joue = siege < ${nb}, prises = '{}' where salon = '${Z}';`
      + prises.map((l, j) => `update public.sz_membres set prises = ${tab(l)} where salon = '${Z}' and siege = ${j};`).join("") + `select public._sz_compter('${Z}', null);`);
    const v = (await db.query(`select decompte as r from public.sz_salons where code = '${Z}'`)).rows[0].r; await db.exec("set role anon");
    const recu = { cartes: v.cartes, trefles: v.trefles, plusCartes: v.plusCartes, plusTrefles: v.plusTrefles, ptsCartes: v.ptsCartes, ptsTrefles: v.ptsTrefles, deux: v.deux, dix: v.dix, points: v.points };
    if (!meme(recu, att) || !meme(v.apres, att.points) || (nbCartes === 52 && v.points.reduce((a, b) => a + b, 0) !== 30)) fauxD.push([prises.map(l => l.length), recu, att]);
    if (d.plusCartes.filter(Boolean).length > 1 || d.plusTrefles.filter(Boolean).length > 1) partages++; if (d.plusCartes.filter(Boolean).length >= 3 || d.plusTrefles.filter(Boolean).length >= 3) tiers++;
  }
  ok(!fauxD.length && partages > 40 && tiers > 20, `240 manches à 2, 3 et 4 joueurs : le même décompte des deux côtés, 5 points par manche quand toutes les cartes sont ramassées (${partages} partages, dont ${tiers} à trois ou quatre)`, fauxD.slice(0, 2));
  await admin(`update public.sz_salons set expire_le = now() - interval '1 hour' where code = '${Z}'`);

  console.log("Parties entières, coup par coup, des deux côtés");
  // Le paquet du serveur est relu dans la base, le moteur du navigateur rejoue la même donne : après chaque carte, les
  // deux états doivent être les mêmes (centre, pioche, mains, prises, scores, tour, dernier preneur, phase, vainqueur).
  const noms = ["Alice", "Bob", "Chloé", "David"]; let nbCoups = 0, nbManches = 0; const ecarts = [], vues = [];
  const paquetDe = (b) => { const s = b.s, p0 = (s.premier0 + s.manche - 1) % s.nb; let p = s.centre.slice(); for (let i = 0; i < s.nb; i++) p = p.concat(b.ms[(p0 + i) % s.nb].main); return p.concat(s.pioche); };
  const pareil = (E, b) => meme(E.centre, b.s.centre) && meme(E.pioche, b.s.pioche) && E.mains.every((m, j) => meme(m, b.ms[j].main)) && E.prises.every((p, j) => meme(p, b.ms[j].prises)) && E.scores.every((x, j) => six(x) === b.ms[j].score)
    && E.manche === b.s.manche && E.phase === b.s.phase && (E.phase !== "jeu" || E.tour === b.s.tour) && E.dernier === b.s.dernier && (E.gagnant == null ? null : E.gagnant) === b.s.gagnant;
  for (const [nb, cible] of [[2, 11], [2, 21], [3, 15], [3, 25], [4, 11], [4, 21]]) {
    const c = (await f("sz_creer", J.A, "Alice", 259200, nb, cible)).code; for (let j = 1; j < nb; j++) await f("sz_rejoindre", c, J[CLE[j]], noms[j]);
    let b = await base(c), E = S.nouvelle({ nb, cible, premier: b.s.premier0, paquet: paquetDe(b) }), coup = b.s.coup, bon = pareil(E, b) && S.etatOk(E);
    for (let garde = 0; bon && garde < 3000; garde++) {
      if (E.phase === "fin") break;
      if (E.phase === "decompte") {
        const k = CLE[Math.floor(rnd() * nb)], rs = await f("sz_suite", c, J[k], 1, E.manche); b = await base(c); S.mancheSuivante(E, null, paquetDe(b)); coup = rs.salon.partie.coup; nbManches++;
        if (!pareil(E, b) || new Set(toutes(b)).size !== 52) { bon = false; ecarts.push(["manche", nb, cible, E.manche]); } continue;
      }
      const l = S.coups(E), x = l[Math.floor(rnd() * l.length)], k = CLE[E.tour], evt = S.jouer(E, x.carte, x.prise), rj = await f("sz_jouer", c, J[k], 1, coup, x.carte, x.prise); nbCoups++;
      b = await base(c); coup = b.s.coup;
      const dernierCoup = rj.salon && rj.salon.partie.journal.slice(-1)[0];
      if (!rj.ok || !pareil(E, b) || !dernierCoup || dernierCoup.c !== x.carte || !meme(dernierCoup.p, tri(x.prise)) || dernierCoup.s !== evt.suite || !meme(rj.salon.partie.main, b.ms[rj.salon.partie.mon_siege].main)) { bon = false; ecarts.push(["coup", nb, cible, x, rj.raison]); }
      if (evt.suite === "manche") { const d = E.decompte, v = b.s.decompte;
        if (!meme([v.cartes, v.trefles, v.points, v.avant, v.apres, v.deux, v.dix, v.manche, v.ramasse], [d.cartes, d.trefles, d.points.map(six), d.avant.map(six), d.apres.map(six), d.deux, d.dix, d.manche, d.ramasse])) { bon = false; ecarts.push(["décompte", nb, cible, v, d]); } }
      if (garde % 25 === 0) for (let j = 0; j < nb; j++) { const e = await etat(CLE[j], c); vues.push(secret(e, b, j) && e.membres.every((m, i) => m.cartes === b.ms[i].main.length && m.prises === b.ms[i].prises.length)); }
    }
    const fin = await etat("A", c);
    ok(bon && E.phase === "fin" && fin.partie.phase === "fin" && fin.partie.gagnant === E.gagnant && fin.partie.fin === "score" && fin.membres.find(m => m.siege === E.gagnant).score >= cible * 6 && fin.membres.find(m => m.siege === E.gagnant).victoires === 1,
      `partie à ${nb} en ${cible} points : ${E.manche} manches, les mêmes états des deux côtés jusqu'au vainqueur (${E.scores.map(x => Math.round(x * 100) / 100).join(" · ")})`, ecarts.slice(-1));
  }
  ok(!ecarts.length && nbCoups > 1200 && nbManches > 20 && vues.length > 100 && vues.every(Boolean), `${nbCoups} cartes jouées et ${nbManches} manches redonnées sans un écart ; à chaque contrôle, chacun n'a reçu que sa main (${vues.length} vues)`, ecarts.slice(0, 2));

  console.log("Table de trois ou quatre : départ, abandon");
  const U = (await f("sz_creer", J.A, "Alice", 259200, 4, 21)).code; await f("sz_rejoindre", U, J.B, "Bob");
  ok((await etat("A", U)).partie === null && (await f("sz_demarrer", U, J.B, 0)).raison === "hote", "table de quatre, deux joueurs : la partie attend ; seul l'hôte peut la lancer sans attendre");
  await f("sz_rejoindre", U, J.C, "Chloé");
  r = await f("sz_demarrer", U, J.A, 0);
  ok(r.ok && r.salon.partie.numero === 1 && r.salon.partie.nb === 3 && r.salon.membres.length === 3 && r.salon.membres.every(m => m.joue && m.cartes === 4) && r.salon.partie.pioche === 36 && [0, 1, 2].includes(r.salon.partie.tour) && proche(r.salon.partie.reste_ms, 259200000, 5000)
    && (await f("sz_demarrer", U, J.A, 0)).salon.partie.numero === 1, "l'hôte lance à trois : partie tranquille, 3 jours par tour, 36 cartes à la pioche ; relancer ne recommence rien", r.salon.partie);
  ok((await f("sz_rejoindre", U, J.D, "David")).raison === "en_cours", "on ne s'assoit pas pendant une partie");
  const t0 = r.salon.partie.tour, ordre = [t0], legal = async (k, c) => { const e = await etat(k, c), x = e.partie.main[0], o = S.options(e.partie.centre, x); return f("sz_jouer", c, J[k], e.partie.numero, e.partie.coup, x, o[0] || []); };
  for (let i = 0; i < 3; i++) { r = await legal(CLE[(await etat("A", U)).partie.tour], U); ordre.push(r.salon.partie.tour); }
  ok(ordre.join() === [t0, (t0 + 1) % 3, (t0 + 2) % 3, t0].join(), "à trois, la main tourne dans l'ordre des sièges", ordre);
  const sAb = (t0 + 1) % 3, kAb = CLE[sAb], kT0 = CLE[t0], kFin = CLE[(t0 + 2) % 3];   // ce joueur abandonne alors que ce n'est pas son tour
  r = await f("sz_abandonner", U, J[kAb], 1); const cAb = r.salon.partie.coup;
  ok(r.ok && moi(r.salon).abandon && r.salon.partie.gagnant === null && r.salon.partie.tour === t0 && r.salon.partie.coup === cAb && (await f("sz_abandonner", U, J[kAb], 2)).salon.partie.gagnant === null, "un joueur sur trois abandonne : la partie continue");
  r = await legal(kT0, U);
  ok(r.ok && r.salon.partie.tour === (t0 + 2) % 3 && r.salon.partie.coup === cAb + 2 && r.salon.partie.journal.slice(-1)[0].j === sAb && r.salon.membres.find(m => m.siege === sAb).cartes === 2 && (await f("sz_jouer", U, J[kAb], 1, cAb + 2, (await etat(kAb, U)).partie.main[0], [])).raison === "pas_ton_tour",
    "quand vient son tour, le serveur joue aussitôt une de ses cartes (toutes les cartes restent en jeu) ; lui ne peut plus jouer", r.salon.partie);
  // Fin de manche à trois : t0 prend un 5 avec son 6, le serveur pose le Roi du joueur parti, le troisième pose une Dame.
  const mains3 = (a, b, c) => { const l = [[], [], []]; l[t0] = a; l[sAb] = b; l[(t0 + 2) % 3] = c; return l; };
  const fin3 = async (scores) => { await poser(U, { centre: [17, 30], tour: t0, mains: mains3([5], [12], [11]), prises: [[], [], []], scores: mains3(...scores), pioche: [] }); await jouer(kT0, U, 5, [17]); return jouer(kFin, U, 11, []); };
  r = await fin3([18 * 6, 25 * 6, 6]);
  ok(r.ok && r.salon.partie.phase === "decompte" && r.salon.partie.gagnant === null && meme(r.salon.partie.decompte.apres, mains3(20 * 6, 25 * 6, 6)) && meme(r.salon.partie.decompte.ramasse, { j: t0, cartes: [30, 12, 11] }),
    "le joueur parti a 25 points, plus que le but : il ne peut plus gagner, la partie continue entre les autres", r.salon.partie.decompte);
  ok((await f("sz_suite", U, J[kAb], 1, r.salon.partie.manche)).salon.partie.phase === "decompte" && (await f("sz_suite", U, J[kFin], 1, r.salon.partie.manche)).salon.partie.phase === "jeu", "il ne lance pas non plus la manche suivante ; un joueur resté, oui");
  r = await fin3([20 * 6, 25 * 6, 6]);
  ok(r.salon.partie.phase === "fin" && r.salon.partie.gagnant === t0 && r.salon.partie.fin === "score" && r.salon.membres.find(m => m.siege === t0).victoires === 1 && r.salon.membres.find(m => m.siege === sAb).victoires === 0 && r.salon.membres.every(m => m.parties === 1),
    "22 points : le premier des joueurs restés à atteindre le but gagne, même derrière le joueur parti", r.salon.partie);
  ok((await f("sz_rejoindre", U, J.D, "David")).ok && (await etat("D", U)).partie.gagnant === t0 && moi(await etat("D", U)).joue === false && meme((await etat("D", U)).partie.main, []), "entre deux parties, la quatrième place se prend ; le nouveau n'a pas joué la partie finie");
  for (const k of ["D", "A", "B", "C"]) if ((r = await f("sz_demarrer", U, J[k], 1)).salon.partie.numero === 2) break;
  ok(r.salon.partie.numero === 2 && r.salon.partie.nb === 4 && r.salon.membres.length === 4 && r.salon.membres.every(m => m.joue && !m.abandon && m.cartes === 4 && m.score === 0) && r.salon.partie.pioche === 32 && (await f("sz_rejoindre", U, J.D, "David")).deja
    && (await f("sz_rejoindre", U, "appareil-emile", "Émile")).raison === "complet", "tous acceptent la suivante : tout le monde rejoue, à quatre (32 cartes à la pioche) ; un cinquième ne peut pas s'asseoir", r.salon.partie);
  const V = (await f("sz_creer", J.A, "Alice", 30, 3, 15)).code; await f("sz_rejoindre", V, J.B, "Bob"); const avantPlein = (await etat("A", V)).partie; await f("sz_rejoindre", V, J.C, "Chloé"); r = await etat("C", V);
  ok(avantPlein === null && r.partie.numero === 1 && r.delai === 30 && r.cible === 15 && proche(r.partie.reste_ms, 30000), "table de trois en éclair : la partie commence toute seule à l'arrivée du troisième, 30 secondes par tour", r.partie);
  const v0 = r.partie.tour, cV = r.partie.coup; r = await f("sz_abandonner", V, J[CLE[v0]], 1);
  ok(r.salon.partie.gagnant === null && r.salon.partie.tour === (v0 + 1) % 3 && r.salon.partie.coup === cV + 1 && r.salon.partie.journal[0].j === v0 && moi(r.salon).cartes === 3, "abandon pendant son tour, à trois : le serveur joue sa carte tout de suite, la main passe");
  r = await f("sz_abandonner", V, J[CLE[(v0 + 1) % 3]], 1);
  ok(r.salon.partie.gagnant === (v0 + 2) % 3 && r.salon.partie.fin === "abandon" && r.salon.partie.phase === "fin" && r.salon.membres.every(m => m.parties === 1) && r.salon.membres.find(m => m.siege === (v0 + 2) % 3).victoires === 1 && r.salon.en_cours === false, "il ne reste qu'un joueur : il gagne", r.salon.partie);
  const X = (await f("sz_creer", J.B, "Bob", 60, 2, 21)).code; await f("sz_rejoindre", X, J.C, "Chloé"); r = await f("sz_abandonner", X, J.C, 1);
  ok(r.salon.partie.gagnant === 0 && r.salon.partie.fin === "abandon" && r.salon.membres.find(m => m.siege === 0).victoires === 1, "à deux, un abandon donne la partie à l'autre");

  console.log("Invitation, blocage et droits");
  const I = (await f("sz_creer", J.A, "Alice", 259200, 3, 21)).code;
  ok((await f("am_inviter", J.A, [await lien("A", "Chloé")], "szpaki", I)).envoyees === 1 && (await pouls("C")).invitations.some(i => i.jeu === "szpaki" && i.code === I) && (await f("am_inviter", J.C, [await lien("C", "Alice")], "szpaki", I)).raison === "salon", "inviter un ami depuis la table ; pas depuis une table où l'on n'est pas assis");
  const Q = (await f("p4_creer", J.A, "Alice", 0)).code, Dm = (await f("dm_creer", J.A, "Alice", 0)).code, Pc = (await f("pc_creer", J.A, "Alice", "facile")).code, Ym = (await f("ym_creer", J.A, "Alice", 60, 2)).code; await f("m_partie", J.A, duo, "yams", Ym);
  ok((await f("am_inviter", J.A, [await lien("A", "Chloé")], "puissance", Q)).envoyees === 1 && (await f("am_inviter", J.A, [await lien("A", "Chloé")], "cartes", (await f("dc_creer", J.A, "Alice", "")).code)).envoyees === 1
    && (await f("am_inviter", J.A, [await lien("A", "Chloé")], "echecs", (await f("ec_creer", J.A, "Alice", 0, "duel")).code)).envoyees === 1 && (await f("am_inviter", J.A, [await lien("A", "Chloé")], "navale", (await f("bn_creer", J.A, "Alice", 0)).code)).envoyees === 1
    && (await f("am_inviter", J.A, [await lien("A", "Chloé")], "dames", Dm)).envoyees === 1 && (await f("am_inviter", J.A, [await lien("A", "Chloé")], "couleur", Pc)).envoyees === 1 && (await f("am_inviter", J.A, [await lien("A", "Chloé")], "yams", Ym)).envoyees === 1
    && (await f("m_messages", J.B, duo, null, null)).messages.filter(m => m.genre === "partie").pop().salon.duree === 60, "les autres jeux gardent leurs invitations et leur carte");
  const W = (await f("sz_creer", J.C, "Chloé", 60, 3, 21)).code; await f("sz_rejoindre", W, J.A, "Alice"); await f("sz_rejoindre", W, J.B, "Bob");   // table de Chloé où Alice et Bob sont assis
  await f("am_bloquer", J.B, { lien: await lien("B", "Alice") });
  ok((await etat("A", T)).ouvert === false && (await etat("A", U)).ouvert === false && !(await f("sz_demarrer", T, J.A, 2)).lancee && !(await f("sz_demarrer", T, J.B, 2)).lancee && (await f("sz_jouer", U, J.A, 2, 1, 0, [])).raison === "ferme" && (await etat("B", X)).ouvert === true
    && (await etat("A", I)).ouvert === true && (await etat("A", W)).ouvert === true && (await f("dm_etat", Dm, J.A)).ouvert === true, "bloquer ferme les tables d'Alice où Bob est assis ; pas la table qu'elle a créée seule, ni celle d'une amie commune, ni son duel de dames");
  ok((await f("sz_rejoindre", I, J.B, "Bob")).raison === "refuse", "et Bob ne peut plus s'asseoir à une table d'Alice");
  const interdit = async (q) => { try { await db.query(q); return false; } catch (e) { return /permission denied/.test(e.message); } };
  ok(await interdit("select * from public.sz_salons") && await interdit("select * from public.sz_membres") && await interdit("select public._sz_vue('A', 'B')") && await interdit("select public._sz_options('{1}', 2)")
    && await interdit("select public._sz_donne('A')") && await interdit("select public._sz_manche('A', null)") && await interdit("select public._sz_compter('A', null)") && await interdit("select public._sz_poser('A', 1, '{}')")
    && await interdit("select public._sz_auto('A')") && await interdit("select public._sz_avancer('A')") && await interdit("select public._sz_debut('A', 0)") && await interdit("select public._sz_finir_abandon('A')")
    && await interdit("select public._sz_temps('A')") && await interdit("select public._sz_prevenir('A', 'B', true)"), "clé publique : ni les tables (les mains et la pioche y sont), ni les fonctions internes (on ne distribue pas soi-même)");

  console.log("Fonctions partagées avec les autres jeux");
  const corps = (texte, nom) => (texte.match(new RegExp("create or replace function public\\." + nom + "\\([\\s\\S]*?\\nend \\$\\$;")) || [""])[0].split("\n");
  const avant = lire("2026-12-23_yams.sql"), apres = lire("2026-12-23_szpaki.sql"); let intactes = true; const ajouts = [];
  for (const nom of ["_conv_salon", "_conv_bilan", "am_inviter", "_amis_bloquer"]) { const a = corps(avant, nom), b = corps(apres, nom); let i = 0; if (a.length < 5) intactes = false;
    for (const l of b) { if (i < a.length && l === a[i]) i++; else ajouts.push(l); } if (i !== a.length) intactes = false; }
  ok(intactes && ajouts.every(l => !/p4_|bn_|dm_|pc_|ym_|echecs_|cartes_|chevaux_|bac_|defi_/.test(l)) && ajouts.filter(l => /sz_salons/.test(l)).length === 4 && ajouts.length === 10, "les quatre fonctions gardent, ligne pour ligne, les branches des autres jeux ; seules des lignes sur Szpaki s'ajoutent", ajouts.length);
  await db.exec("reset role");
  let refusYm = ""; try { await db.exec(lire("2026-12-23_yams.sql")); } catch (e) { refusYm = e.message; await db.exec("rollback").catch(() => {}); }
  ok(/szpaki/.test(refusYm) && /ne connaît pas/.test(refusYm), "rejouer le fichier du yams après celui-ci s'arrête : il effacerait Szpaki", refusYm);
  await db.exec("alter table public.amis_invitations drop constraint amis_invitations_jeu_check; alter table public.amis_invitations add constraint amis_invitations_jeu_check check (jeu in ('chevaux', 'bac', 'defi', 'puissance', 'cartes', 'echecs', 'navale', 'dames', 'couleur', 'yams', 'szpaki', 'tarot'))");
  let refus = ""; try { await db.exec(lire("2026-12-23_szpaki.sql")); } catch (e) { refus = e.message; await db.exec("rollback").catch(() => {}); }
  ok( /ne connaît pas/.test(refus), "la base connaît des jeux de plus : ce fichier s'arrête au lieu de les effacer", refus);
  const def = (await db.query("select pg_get_constraintdef(oid) as r from pg_constraint where conname = 'amis_invitations_jeu_check'")).rows[0].r;
  ok(/tarot/.test(def) && /szpaki/.test(def) && /yams/.test(def), "et rien n'a changé dans la base", def);
  await db.close(); console.log(`\n${total - echecs}/${total} vérifications réussies`); process.exit(echecs ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
