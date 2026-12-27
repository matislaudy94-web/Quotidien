// BATAILLE NAVALE entre amis : les vraies fonctions SQL (sql/2026-12-22_bataille_navale.sql, puis sql/2026-12-27_regles_navale_szpaki_bataille.sql : qui touche
// rejoue) sur un Postgres en mémoire.
// Règles (comparées au moteur du navigateur), flotte cachée, placement, tirs, revanche, chrono, conversation, blocage,
// droits, garde-fou des fonctions partagées.
// Prérequis : npm install --no-save @electric-sql/pglite (dans tests/ ou via NODE_PATH), puis node tests/test_navale_sql.js
const fs = require("fs"), path = require("path");
let echecs = 0, total = 0;
const ok = (c, m, d) => { total++; console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
global.window = {}; require("../navale.js"); const N = window.QuotidienNavale; delete global.window;   // sinon Postgres se croit dans une page
const { FICHIERS } = require("./sql_tous.js");
(async () => {
  let PGlite;
  try { ({ PGlite } = require("@electric-sql/pglite")); }
  catch (e) { console.log("Postgres en mémoire absent : npm install --no-save @electric-sql/pglite (dans tests/), puis relancer."); process.exit(2); }
  const db = new PGlite(), lire = (f) => fs.readFileSync(path.join(__dirname, "..", "sql", f), "utf8");
  await db.exec("create role anon; create role authenticated;");
  for (const f of [...FICHIERS, FICHIERS[FICHIERS.length - 1]]) await db.exec(lire(f));
  ok(true, "tous les fichiers SQL des amis et de leurs jeux s'installent dans l'ordre, et le dernier (règles du 27/12/2026) se rejoue tel quel");
  // am_inviter cite aussi le petit bac et le Défi : tables minimales, comme dans tests/test_cartes_sql.js.
  await db.exec("create table if not exists public.bac_salons (code text, expire_le timestamptz); create table if not exists public.bac_membres (salon text, joueur text); create table if not exists public.defi_groupes (code text, expire_le timestamptz); create table if not exists public.defi_membres (groupe text, joueur text);");
  const un = async (q, p) => (await db.query(q, p)).rows[0].r, admin = async (q) => { await db.exec("reset role"); const r = await db.query(q); await db.exec("set role anon"); return r.rows; };
  const f = (nom, ...a) => un(`select public.${nom}(${a.map((_, i) => "$" + (i + 1)).join(",")}) as r`, a);

  console.log("Règles : le serveur et le navigateur sont d'accord");
  // Flottes : des valables tirées au hasard, et des écritures au hasard (presque toutes refusées).
  const flottes = []; for (let k = 0; k < 400; k++) flottes.push(N.flotteAleatoire());
  for (let k = 0; k < 1200; k++) flottes.push(Array.from({ length: 5 }, () => "" + Math.floor(Math.random() * 10) + Math.floor(Math.random() * 10) + (Math.random() < 0.5 ? "h" : "v")).join(""));
  flottes.push("", "00h", "00h02h04h06h08x", "00h02h04h06h08h08h", "00h01h04h06h08h", "00h51h04h06h08h", "00h61h04h06h08h", "60h02h04h06h08h");
  const grilles = (await db.query("select array_agg(public._bn_grille(c)::text order by n) as r from unnest($1::text[]) with ordinality as x(c, n)", [flottes])).rows[0].r;
  const texte = (F) => F ? "{" + F.grille.map(x => x + 1).join(",") + "}" : null;
  const fauxF = flottes.filter((c, i) => grilles[i] !== texte(N.lireFlotte(c))), valables = flottes.filter(c => N.lireFlotte(c)).length;
  ok(!fauxF.length && valables >= 400 && valables < flottes.length - 1000, `${flottes.length} flottes lues pareil des deux côtés (${valables} valables)`, fauxF.slice(0, 3));
  // Tirs : des suites de cases au hasard sur des flottes valables, jusqu'à tout couler ; plus des tirs impossibles.
  const cas = [];
  for (let k = 0; k < 300; k++) { const fl = flottes[k], ordre = Array.from({ length: 100 }, (_, x) => x).sort(() => Math.random() - 0.5), cs = [];
    for (const x of ordre) { cs.push(x); if (N.subir(fl, cs).perdu) break; if (cs.length % 9 === 0) cas.push([fl, cs.slice()]); } cas.push([fl, cs.slice()]); cas.push([fl, cs.concat([ordre[99]])]); }
  cas.push([flottes[0], [0, 0]], [flottes[0], [100]], [flottes[0], [-1]], [flottes[0], []], ["x", [1]]);
  const subis = (await db.query("select array_agg(public._bn_subir(c.f, c.cs)::text order by n) as r from (select n, x ->> 0 as f, array(select jsonb_array_elements_text(x -> 1)::int) as cs from jsonb_array_elements($1::jsonb) with ordinality as y(x, n)) c", [JSON.stringify(cas)])).rows[0].r;
  const forme = (r) => r && [r.res, r.perdu, r.coules.map(c => c.i + c.pos).join()].join("|");   // l'ordre des clés diffère entre les deux
  const fauxS = cas.filter(([fl, cs], i) => forme(subis[i] === null ? null : JSON.parse(subis[i])) !== forme(N.subir(fl, cs)));
  ok(!fauxS.length && cas.some(([fl, cs]) => N.subir(fl, cs) && N.subir(fl, cs).perdu), `${cas.length} suites de tirs : mêmes résultats, mêmes navires coulés, mêmes refus`, fauxS.slice(0, 2));
  ok((await un("select public._bn_cases('00991190', '00110', 0)::text as r")) === "{0,99}" && (await un("select public._bn_cases('00991190', '00110', 1)::text as r")) === "{11,9}" && (await un("select public._bn_cases('', '0', 0)::text as r")) === "{}", "« camps » dit qui a tiré chaque case");

  await db.exec("set role anon");
  const J = { A: "appareil-alice", B: "appareil-bob-1", C: "appareil-chloe" }, code = {};
  for (const [k, n] of [["A", "Alice"], ["B", "Bob"], ["C", "Chloé"]]) code[k] = (await f("am_profil", J[k], n)).code;
  for (const [x, y] of [["A", "B"], ["A", "C"]]) { await f("am_ajouter", J[x], code[y]); await f("am_ajouter", J[y], code[x]); }
  const pouls = (k) => f("am_pouls", J[k], "amis", true), lien = async (k, n) => (await pouls(k)).amis.find(x => x.pseudo === n).lien, etat = (k, c) => f("bn_etat", c, J[k]);
  const tirer = async (k, c, x) => { const p = (await etat(k, c)).partie; return f("bn_tirer", c, J[k], p.numero, p.tirs.length / 2, x); };
  const camps = async (c) => (await etat("A", c)).partie.mon_camp === 0 ? ["A", "B"] : ["B", "A"];
  // Flottes des tests : celle d'Alice en haut à gauche, celle de Bob en colonnes.
  const FA = "00h02h04h06h08h", FB = "90v70v50v30v10v", casesDe = (fl) => N.lireFlotte(fl).navires.flatMap(n => n.cases), eauDe = (fl) => Array.from({ length: 100 }, (_, x) => x).filter(x => N.lireFlotte(fl).grille[x] < 0);
  const FL = { A: FA, B: FB };

  console.log("Un duel dans la conversation");
  const duo = (await f("m_ouvrir", J.A, [await lien("A", "Bob")], "")).id;
  const D = (await f("bn_creer", J.A, "Alice", 0)).code;
  ok(/^[A-Z0-9]{6}$/.test(D) && (await f("m_partie", J.A, duo, "navale", D)).envoyees === 1, "Alice crée un duel et le pose dans la conversation : Bob est invité");
  const inv = (await pouls("B")).invitations[0]; ok(inv && inv.jeu === "navale" && inv.code === D, "Bob voit l'invitation", inv);
  let carte = (await f("m_messages", J.B, duo, null, null)).messages.find(m => m.genre === "partie");
  ok(carte.salon.ouvert && carte.salon.nb === 1 && !carte.salon.membre && carte.salon.a_moi === false && carte.salon.duree === 0, "la carte : une place libre", carte.salon);
  ok((await etat("A", D)).partie === null && (await f("bn_placer", D, J.A, 1, FA)).raison === "pas_de_partie" && (await f("bn_tirer", D, J.A, 1, 0, 3)).raison === "pas_de_partie", "pas de partie tant qu'Alice est seule");
  ok((await f("bn_rejoindre", D, J.B, "alice")).raison === "pseudo_pris" && (await f("bn_rejoindre", D, J.B, "Bob")).ok && (await f("bn_rejoindre", D, J.B, "Bob")).deja && (await f("bn_rejoindre", D, J.C, "Chloé")).raison === "complet" && (await f("bn_rejoindre", "ZZZZZZ", J.C, "Chloé")).raison === "inconnu", "Bob rejoint ; une troisième personne ne peut pas");
  const [X, Y] = await camps(D); let eB = await etat("B", D);
  ok(eB.partie.numero === 1 && eB.partie.flotte === null && eB.partie.adverse_pret === false && eB.partie.tirs === "" && eB.partie.restes === null && eB.membres.length === 2 && !(await pouls("B")).invitations.length, "la partie s'ouvre par le placement ; l'invitation de Bob est réglée", eB);
  ok((await etat("C", D)).partie === null && (await etat("C", D)).membre === false && !/appareil/.test(JSON.stringify(eB)), "la partie reste privée ; aucun identifiant d'appareil ne sort");
  carte = async (k) => (await f("m_messages", J[k], duo, null, null)).messages.find(m => m.genre === "partie").salon;
  ok((await carte("A")).a_moi === true && (await carte("B")).a_moi === true, "la carte dit à chacun de placer sa flotte");

  console.log("Placement");
  ok((await f("bn_tirer", D, J[X], 1, 0, 3)).raison === "placement", "aucun tir avant que les deux flottes soient placées");
  ok((await f("bn_placer", D, J.A, 1, "00h01h04h06h08h")).raison === "flotte" && (await f("bn_placer", D, J.A, 1, "00h51h04h06h08h")).raison === "flotte" && (await f("bn_placer", D, J.A, 1, "60h02h04h06h08h")).raison === "flotte"
    && (await f("bn_placer", D, J.A, 1, null)).raison === "flotte" && (await f("bn_placer", D, J.A, 1, "00h02h04h06h")).raison === "flotte", "navires côte à côte, coin contre coin, hors grille, flotte incomplète : refusés");
  ok((await f("bn_placer", D, J.C, 1, FA)).raison === "pas_membre" && (await f("bn_placer", D, J.A, 2, FA)).raison === "retard", "étranger ou partie d'avant : refusé");
  const pA = await f("bn_placer", D, J.A, 1, FA);
  ok(pA.ok && pA.salon.partie.flotte === FA && pA.salon.partie.adverse_pret === false && (await etat("B", D)).partie.adverse_pret === true && (await etat("B", D)).partie.flotte === null, "Alice place sa flotte : Bob sait seulement qu'elle est prête", pA);
  const pA2 = await f("bn_placer", D, J.A, 1, FB); ok(pA2.ok && pA2.raison === "deja_placee" && pA2.salon.partie.flotte === FA, "une flotte placée ne se change plus", pA2);
  ok((await carte("A")).a_moi === false && (await carte("B")).a_moi === true && (await f("bn_tirer", D, J[X], 1, 0, 3)).raison === "placement", "la carte attend Bob ; toujours aucun tir");
  await admin("update public.bn_membres set vu_le = now() - interval '1 minute'"); await f("bn_placer", D, J.B, 1, FB);
  ok((await pouls("A")).invitations.some(i => i.jeu === "navale" && i.code === D), "Alice a quitté l'écran : le bandeau la prévient que la partie avance");
  await etat("A", D); ok(!(await pouls("A")).invitations.length, "elle revient : le bandeau disparaît");
  ok((await carte(X)).a_moi === true && (await carte(Y)).a_moi === false, "les deux flottes placées : la carte dit à qui de tirer");

  console.log("Tirs");
  const eau = { A: eauDe(FB), B: eauDe(FA) }, but = { A: casesDe(FB), B: casesDe(FA) };   // ce qu'Alice vise chez Bob, et l'inverse
  ok((await f("bn_tirer", D, J[Y], 1, 0, 3)).raison === "pas_ton_tour" && (await f("bn_tirer", D, J.C, 1, 0, 3)).raison === "pas_membre" && (await f("bn_tirer", D, J[X], 1, 0, 100)).raison === "case"
    && (await f("bn_tirer", D, J[X], 1, 0, -1)).raison === "case" && (await f("bn_tirer", D, J[X], 1, 0, null)).raison === "case", "hors de son tour, étranger ou case hors grille : refusé");
  const c1 = await f("bn_tirer", D, J[X], 1, 0, eau[X][0]), c2 = await f("bn_tirer", D, J[X], 1, 0, eau[X][0]);
  ok(c1.ok && c1.salon.partie.tirs === N.codeCase(eau[X][0]) && c1.salon.partie.res === "e" && c2.raison === "retard" && c2.salon.partie.tirs.length === 2, "à l'eau ; le même tir envoyé deux fois n'est joué qu'une fois", [c1, c2]);
  ok((await carte(Y)).a_moi === true && (await carte(X)).a_moi === false, "la carte passe à l'autre");
  const t1 = await tirer(Y, D, but[Y][0]); ok(t1.ok && t1.salon.partie.res === "t" && t1.salon.partie.coules.length === 0, "touché", t1.salon.partie);
  ok((await tirer(X, D, eau[X][1])).raison === "pas_ton_tour" && (await carte(Y)).a_moi === true && (await carte(X)).a_moi === false && (await etat(X, D)).partie.camps === "011", "celui qui touche tire encore : l'autre attend, la carte aussi", (await etat(X, D)).partie);
  const t0 = await tirer(Y, D, eau[Y][0]); ok(t0.salon.partie.res === "te" && t0.salon.partie.camps === "0110" && (await carte(X)).a_moi === true, "à l'eau : la main passe", t0.salon.partie);
  ok((await tirer(X, D, eau[X][0])).raison === "case", "une case déjà visée : refusée");
  await tirer(X, D, eau[X][1]);
  // Le camp Y coule le torpilleur adverse (2 cases) : le sien est le dernier navire de la flotte.
  const torp = N.lireFlotte(FL[X]).navires[4].cases;
  await tirer(Y, D, torp[0]); const t2 = await tirer(Y, D, torp[1]);
  ok(t2.salon.partie.res === "tetc" && t2.salon.partie.camps === "0110111" && t2.salon.partie.coules.length === 1 && t2.salon.partie.coules[0].i === 4 && t2.salon.partie.coules[0].pos === FL[X].substr(12, 3), "touché-coulé : le navire coulé est montré au tireur", t2.salon.partie);
  const vX = (await etat(X, D)).partie, vY = (await etat(Y, D)).partie;
  ok(vX.flotte === FL[X] && vX.flotte_adverse === null && vY.flotte_adverse === null && !JSON.stringify(vX).includes(FL[Y]) && !JSON.stringify(vY).includes(FL[X]) && vX.tirs === vY.tirs && vX.res === "ee" && vX.coules.length === 0,
    "pendant la partie, chacun ne reçoit que sa flotte : jamais celle d'en face", [vX, vY]);
  // On va au bout : Y tire une fois à l'eau, X aussi, puis Y coule tout le reste à la suite.
  let n = 3; await tirer(Y, D, eau[Y][1]); await tirer(X, D, eau[X][n++]); const restant = but[Y].filter(x => x !== but[Y][0] && !torp.includes(x)); let fin = null;
  for (const x of restant) fin = (await tirer(Y, D, x)).salon;
  ok(fin.partie.gagnant === fin.partie.mon_camp && fin.partie.fin === null && fin.partie.coules.length === 5 && fin.partie.res.replace(/e/g, "").length === 17 && fin.membres.find(m => m.moi).victoires === 1 && fin.membres.every(m => m.parties === 1), "toute la flotte coulée : gagné, scores à jour", fin);
  ok(fin.partie.flotte_adverse === FL[X] && (await etat(X, D)).partie.flotte_adverse === FL[Y], "la partie finie, chacun découvre la flotte de l'autre");
  ok((await tirer(X, D, eau[X][n])).raison === "pas_de_partie" && (await f("bn_placer", D, J.A, 1, FA)).raison === "pas_de_partie", "la partie finie ne se joue plus");
  const e0 = (await etat("A", D)).partie, local = N.lire(e0.mon_camp === 0 ? FA : FB, e0.mon_camp === 0 ? FB : FA, e0.tirs, e0.camps);
  ok(local && local.gagnant === e0.gagnant && local.res[e0.mon_camp] === e0.res, "la partie entière relue par le navigateur donne le même gagnant et les mêmes résultats", local && local.gagnant);
  const bil = (await f("m_messages", J.A, duo, null, null)); ok(bil.messages.find(m => m.genre === "partie").bilan.n === 1 && bil.palmares[0].jeu === "navale" && bil.palmares[0].scores[0].v === 1, "le résultat est dans la conversation", bil.palmares);
  const r1 = await f("bn_rejouer", D, J.A, 1), r2 = await f("bn_rejouer", D, J.B, 1);
  ok(r1.salon.partie.numero === 1 && r2.salon.partie.numero === 2 && r2.salon.partie.flotte === null && r2.salon.partie.tirs === "" && (await camps(D))[0] === Y, "revanche : elle attend l'accord des deux, puis une seule partie, flottes à replacer, l'autre tire le premier");
  ok((await f("bn_abandonner", D, J.A, 1)).salon.partie.gagnant === null, "un abandon en retard d'une partie ne compte pas");
  const ab = (await f("bn_abandonner", D, J.A, 2)).salon.partie; ok(ab.fin === "abandon" && ab.gagnant === 1 - ab.mon_camp && ab.flotte_adverse === null, "abandonner pendant le placement donne la partie à l'autre", ab);

  console.log("Avec un chrono");
  ok((await f("bn_creer", J.A, "Alice", 60)).raison === "duree" && (await f("bn_creer", J.A, "Alice", 45)).raison === "duree", "durée libre refusée : sans chrono, 3, 5 ou 10 minutes");
  const T = (await f("bn_creer", J.A, "Alice", 300)).code; await f("bn_rejoindre", T, J.B, "Bob");
  const recule = (s) => admin(`update public.bn_salons set tour_depuis = tour_depuis - interval '${s} seconds' where code = '${T}'`), proche = (a, b) => Math.abs(a - b) < 1500;
  let [U, V] = await camps(T), p = (await etat("A", T)).partie;
  ok(p.restes.join() === "300000,300000" && !p.tourne, "5 minutes chacun, chrono arrêté pendant le placement", p);
  await f("bn_placer", T, J.A, 1, FA); p = (await f("bn_placer", T, J.B, 1, FB)).salon.partie; ok(!p.tourne && p.restes.join() === "300000,300000", "flottes placées : il ne tourne pas encore");
  p = (await tirer(U, T, eau[U][0])).salon.partie; ok(!p.tourne, "après un seul tir, il ne tourne pas encore");
  p = (await tirer(V, T, eau[V][0])).salon.partie; ok(p.tourne && p.camps === "010", "chacun a tiré une fois : il part");
  await recule(100); p = (await etat("A", T)).partie; ok(proche(p.restes[0], 200000) && p.restes[1] === 300000, "seul le temps de celui qui vise descend", p);
  p = (await tirer(U, T, eau[U][1])).salon.partie; ok(proche(p.restes[0], 200000) && proche(p.restes[1], 300000), "son tir fait, son temps est gardé");
  await recule(40); await tirer(V, T, eau[V][1]); await recule(201);
  const tard = await f("bn_tirer", T, J[U], 1, 4, eau[U][2]);
  ok(tard.raison === "pas_de_partie" && tard.salon.partie.fin === "temps" && tard.salon.partie.gagnant === 1 && tard.salon.partie.restes[0] === 0 && proche(tard.salon.partie.restes[1], 260000), "temps écoulé : le tir arrive trop tard, l'autre gagne", tard);
  await etat("A", T); const e = await etat("B", T); ok(e.membres.every(m => m.parties === 1) && e.membres.reduce((s, m) => s + m.victoires, 0) === 1, "la défaite au temps n'est comptée qu'une fois");
  await f("bn_rejouer", T, J.B, 1); p = (await f("bn_rejouer", T, J.A, 1)).salon.partie; ok(p.camps === "0" && p.restes.join() === "300000,300000" && !p.tourne && p.fin === null, "revanche : les deux chronos repartent de 5 minutes");

  console.log("Invitation, blocage et droits");
  const I = (await f("bn_creer", J.A, "Alice", 0)).code;
  ok((await f("am_inviter", J.A, [await lien("A", "Chloé")], "navale", I)).envoyees === 1 && (await pouls("C")).invitations.some(i => i.jeu === "navale" && i.code === I) && (await f("am_inviter", J.C, [await lien("C", "Alice")], "navale", I)).raison === "salon", "inviter un ami depuis le duel ; pas depuis un duel dont on n'est pas joueur");
  ok((await f("am_inviter", J.A, [await lien("A", "Chloé")], "puissance", (await f("p4_creer", J.A, "Alice", 0)).code)).envoyees === 1 && (await f("am_inviter", J.A, [await lien("A", "Chloé")], "cartes", (await f("dc_creer", J.A, "Alice", "")).code)).envoyees === 1, "les invitations au puissance 4 et aux cartes marchent toujours");
  await f("am_bloquer", J.B, { lien: await lien("B", "Alice") });
  ok((await etat("A", D)).ouvert === false && (await etat("A", T)).ouvert === false && !(await f("bn_rejouer", D, J.A, 2)).lancee && !(await f("bn_rejouer", D, J.B, 2)).lancee && (await etat("A", I)).ouvert === true, "bloquer ferme les duels entre les deux, pas les autres");
  ok((await f("bn_rejoindre", I, J.B, "Bob")).raison === "refuse", "et on ne peut plus se rejoindre");
  const interdit = async (q) => { try { await db.query(q); return false; } catch (e) { return /permission denied/.test(e.message); } };
  ok(await interdit("select * from public.bn_salons") && await interdit("select * from public.bn_membres") && await interdit("select public._bn_vue('A', 'B')") && await interdit("select public._bn_finir('A', 1, null)")
    && await interdit("select public._bn_temps('A')") && await interdit("select public._bn_subir('00h02h04h06h08h', '{1}')") && await interdit("select public._bn_cases('', '0', 0)") && await interdit("select public._bn_grille('00h02h04h06h08h')"), "clé publique : ni les tables, ni les fonctions internes");

  console.log("Garde-fou des fonctions partagées");
  await db.exec("reset role");
  await db.exec("alter table public.amis_invitations drop constraint amis_invitations_jeu_check; alter table public.amis_invitations add constraint amis_invitations_jeu_check check (jeu in ('chevaux', 'bac', 'defi', 'puissance', 'cartes', 'echecs', 'navale', 'dames'))");
  let refus = ""; try { await db.exec(lire("2026-12-22_bataille_navale.sql")); } catch (e) { refus = e.message; await db.exec("rollback").catch(() => {}); }
  ok(/dames/.test(refus) && /ne connaît pas/.test(refus), "la base connaît un jeu de plus : le fichier s'arrête au lieu de l'effacer", refus);
  const def = (await db.query("select pg_get_constraintdef(oid) as r from pg_constraint where conname = 'amis_invitations_jeu_check'")).rows[0].r;
  ok(/dames/.test(def) && /echecs/.test(def) && /navale/.test(def), "et rien n'a changé dans la base", def);
  await db.close(); console.log(`\n${total - echecs}/${total} vérifications réussies`); process.exit(echecs ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
