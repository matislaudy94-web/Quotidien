// DAMES entre amis : les vraies fonctions SQL (sql/2026-12-23_dames.sql) sur un Postgres en mémoire.
// Règles (comparées au moteur du navigateur), tours, nulle proposée, revanche, chrono, conversation, blocage, droits,
// garde-fou des fonctions partagées.
// Prérequis : npm install --no-save @electric-sql/pglite (dans tests/ ou via NODE_PATH), puis node tests/test_dames_sql.js
const fs = require("fs"), path = require("path");
let echecs = 0, total = 0;
const ok = (c, m, d) => { total++; console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
global.window = {}; global.localStorage = { getItem: () => null, setItem() {} }; require("../dames.js"); const D = window.QuotidienDames; delete global.window;   // sinon Postgres se croit dans une page
let g = 11; const rnd = () => { g = (g * 1103515245 + 12345) % 2147483648; return g / 2147483648; };
const pos = (blancs, noirs) => { const t = Array(50).fill("."); [[blancs, "b", "B"], [noirs, "n", "N"]].forEach(([l, pion, dame]) => l.forEach(x => { const d = String(x)[0] === "D"; t[Number(d ? String(x).slice(1) : x) - 1] = d ? dame : pion; })); return t.join(""); };
(async () => {
  let PGlite;
  try { ({ PGlite } = require("@electric-sql/pglite")); }
  catch (e) { console.log("Postgres en mémoire absent : npm install --no-save @electric-sql/pglite (dans tests/), puis relancer."); process.exit(2); }
  const db = new PGlite(), lire = (f) => fs.readFileSync(path.join(__dirname, "..", "sql", f), "utf8");
  await db.exec("create role anon; create role authenticated;");
  for (const f of ["2026-12-21_amis_petits_chevaux.sql", "2026-12-22_conversations.sql", "2026-12-22_parties_abandonnees.sql", "2026-12-22_puissance4.sql", "2026-12-22_derniere_carte.sql",
    "2026-12-22_echecs.sql", "2026-12-22_bataille_navale.sql", "2026-12-23_dames.sql", "2026-12-23_dames.sql"]) await db.exec(lire(f));
  ok(true, "le fichier SQL s'installe après ceux des amis, des conversations et des six autres jeux, et se rejoue tel quel");
  // am_inviter cite aussi le petit bac et le Défi : tables minimales, comme dans tests/test_cartes_sql.js.
  await db.exec("create table if not exists public.bac_salons (code text, expire_le timestamptz); create table if not exists public.bac_membres (salon text, joueur text); create table if not exists public.defi_groupes (code text, expire_le timestamptz); create table if not exists public.defi_membres (groupe text, joueur text);");
  const un = async (q, p) => (await db.query(q, p)).rows[0].r, admin = async (q) => { await db.exec("reset role"); const r = await db.query(q); await db.exec("set role anon"); return r.rows; };
  const f = (nom, ...a) => un(`select public.${nom}(${a.map((_, i) => "$" + (i + 1)).join(",")}) as r`, a);

  console.log("Règles : le serveur et le navigateur sont d'accord");
  // Coups permis : les positions de parties au hasard, plus des positions à dames et à rafles.
  const parties = [], positions = [];
  for (let k = 0; k < 60; k++) { let s = ""; for (;;) { const e = D.lire(s); parties.push(s); positions.push([D.texte(e.cases), e.camp]); if (e.gagnant !== null) break; s += (s ? " " : "") + e.coups[Math.floor(rnd() * e.coups.length)].code; } }
  const nbHasard = positions.length;
  positions.push([pos([6, 9, 10, 11, 20, 21, 22, 23, 30, "D31", 33, 37, 41, 42, 43, 44, 46], ["D17", "D24"]), 1], [pos([25, 27, 28, 30, 32, 33, 34, 35, 37, 38], [12, 13, 14, 16, 18, 19, 21, 23, 24, 26]), 0],
    [pos(["D26"], [37, 43, 29, 41]), 0], [pos(["D28"], [22, 12, 13, 23]), 0], [pos([28], [23, 13, 32]), 0], [pos(["D46"], [28]), 0], [pos([13], [8, 7, 50]), 0], [pos([6], [1, 2]), 0], [pos([], [44]), 1], [pos([], [1]), 0]);
  // Des positions tirées au hasard, pièces et dames mêlées : les rafles y sont nombreuses.
  for (let k = 0; k < 300; k++) { const t = Array(50).fill("."), n = 4 + Math.floor(rnd() * 14); for (let i = 0; i < n; i++) { const x = Math.floor(rnd() * 50), p = "bBnN"[Math.floor(rnd() * 4)]; if ((p === "b" && x < 5) || (p === "n" && x >= 45)) continue; t[x] = p; } positions.push([t.join(""), k % 2]); }
  const permis = (await db.query("select array_agg(array_to_string(public._dm_coups(x ->> 0, (x ->> 1)::int), ' ') order by n) as r from jsonb_array_elements($1::jsonb) with ordinality as y(x, n)", [JSON.stringify(positions)])).rows[0].r;
  const fauxC = positions.filter(([p, c], i) => permis[i] !== D.coupsDe(p, c).join(" ")), rafles = positions.filter(([p, c]) => (D.coupsDe(p, c)[0] || "").length > 4).length;
  ok(!fauxC.length && rafles > 300, `${positions.length} positions : mêmes coups permis des deux côtés (${rafles} avec une prise obligatoire)`, fauxC.slice(0, 2));
  // Parties : position, trait, issue et raison, coup après coup.
  const lus = (await db.query("select array_agg(public._dm_lire(c)::text order by n) as r from unnest($1::text[]) with ordinality as x(c, n)", [parties])).rows[0].r.map(x => JSON.parse(x));
  const pareil = (s, e) => s.pos === D.texte(e.cases) && s.camp === e.camp && s.n === e.n && s.gagnant === (e.gagnant === "nul" ? 2 : e.gagnant) && s.fin === e.fin && s.coups.join(" ") === (e.gagnant === null ? e.coups.map(m => m.code).sort().join(" ") : s.coups.join(" "));
  const fauxP = parties.filter((c, i) => !pareil(lus[i], D.lire(c))), finies = parties.filter(c => D.lire(c).gagnant !== null).length;
  ok(!fauxP.length && finies === 60 && nbHasard === parties.length, `${parties.length} positions de 60 parties lues pareil des deux côtés, jusqu'à la fin`, fauxP.slice(0, 2));
  // Parties nulles : chaque règle, depuis une position qui s'y prête ; et le coup d'avant ne finit pas la partie.
  function hasard(depuis, veut, essais) {
    for (let k = 0; k < essais; k++) { let s = ""; for (;;) { const e = D.lire(s, depuis); if (e.gagnant !== null) { if (e.fin === veut) return s; break; }
      const surs = e.coups.filter(m => { const x = D.lire(s + (s ? " " : "") + m.code, depuis); return x.gagnant === null && !x.coups[0].pris.length; }), l = surs.length ? surs : e.coups;
      s += (s ? " " : "") + l[Math.floor(rnd() * l.length)].code; } }
    return null;
  }
  const duoD = pos(["D47", "D49"], ["D2", "D4"]) + "0", va = ["4742", "0207", "4247", "0702"], nulles = [[va.concat(va).join(" "), duoD, "repetition"]];
  for (const [d, fin] of [[pos(["D46", "D47", 45], ["D4", "D5", 6]) + "0", "25coups"], [pos(["D46", "D47", "D48"], ["D3"]) + "1", "16coups"], [pos(["D46", 45], ["D3"]) + "1", "5coups"], [pos(["D46", "D47"], ["D3"]) + "1", "5coups"]])
    for (let k = 0; k < 3; k++) { const s = hasard(d, fin, 400); if (s) nulles.push([s, d, fin]); }
  const cas = nulles.flatMap(([s, d]) => [[s, d], [s.split(" ").slice(0, -1).join(" "), d]]);
  const lusN = (await db.query("select array_agg(public._dm_lire(x ->> 0, x ->> 1)::text order by n) as r from jsonb_array_elements($1::jsonb) with ordinality as y(x, n)", [JSON.stringify(cas)])).rows[0].r.map(x => JSON.parse(x));
  const fauxN = cas.filter(([s, d], i) => !pareil(lusN[i], D.lire(s, d))), sortes = new Set(nulles.map(x => x[2]));
  ok(!fauxN.length && sortes.size === 4 && nulles.every(([s, d, fin], i) => lusN[2 * i].gagnant === 2 && lusN[2 * i].fin === fin && lusN[2 * i + 1].gagnant === null),
    `${nulles.length} parties nulles (répétition, 25 coups, 16 coups, 5 coups) : même verdict, et pas un coup trop tôt`, [fauxN.slice(0, 1), [...sortes]]);
  ok(await un("select public._dm_lire('') -> 'coups' ? '3228' as r") === true && await un("select public._dm_lire('') -> 'coups' ? '3226' as r") === false && await un("select public._dm_lire('3228 1923') ->> 'coups' as r") === '["2819"]', "le serveur connaît les coups permis : la prise est obligatoire");

  await db.exec("set role anon");
  const J = { A: "appareil-alice", B: "appareil-bob-1", C: "appareil-chloe" }, code = {};
  for (const [k, n] of [["A", "Alice"], ["B", "Bob"], ["C", "Chloé"]]) code[k] = (await f("am_profil", J[k], n)).code;
  for (const [x, y] of [["A", "B"], ["A", "C"]]) { await f("am_ajouter", J[x], code[y]); await f("am_ajouter", J[y], code[x]); }
  const pouls = (k) => f("am_pouls", J[k], "amis", true), lien = async (k, n) => (await pouls(k)).amis.find(x => x.pseudo === n).lien, etat = (k, c) => f("dm_etat", c, J[k]);
  const jouer = async (k, c, coup) => { const p = (await etat(k, c)).partie; return f("dm_jouer", c, J[k], p.numero, D.lire(p.coups).n, coup); };
  const camps = async (c) => (await etat("A", c)).partie.mon_camp === 0 ? ["A", "B"] : ["B", "A"];

  console.log("Un duel dans la conversation");
  const duo = (await f("m_ouvrir", J.A, [await lien("A", "Bob")], "")).id;
  const Du = (await f("dm_creer", J.A, "Alice", 0)).code;
  ok(/^[A-Z0-9]{6}$/.test(Du) && (await f("m_partie", J.A, duo, "dames", Du)).envoyees === 1, "Alice crée un duel et le pose dans la conversation : Bob est invité");
  const inv = (await pouls("B")).invitations[0]; ok(inv && inv.jeu === "dames" && inv.code === Du, "Bob voit l'invitation", inv);
  let carte = (await f("m_messages", J.B, duo, null, null)).messages.find(m => m.genre === "partie");
  ok(carte.salon.ouvert && carte.salon.nb === 1 && !carte.salon.membre && carte.salon.a_moi === false && carte.salon.duree === 0, "la carte : une place libre", carte.salon);
  ok((await etat("A", Du)).partie === null && (await f("dm_jouer", Du, J.A, 1, 0, "3228")).raison === "pas_de_partie", "pas de partie tant qu'Alice est seule");
  ok((await f("dm_rejoindre", Du, J.B, "alice")).raison === "pseudo_pris" && (await f("dm_rejoindre", Du, J.B, "Bob")).ok && (await f("dm_rejoindre", Du, J.B, "Bob")).deja && (await f("dm_rejoindre", Du, J.C, "Chloé")).raison === "complet" && (await f("dm_rejoindre", "ZZZZZZ", J.C, "Chloé")).raison === "inconnu", "Bob rejoint ; une troisième personne ne peut pas");
  const [X, Y] = await camps(Du), eB = await etat("B", Du);
  ok(eB.partie.numero === 1 && eB.partie.restes === null && eB.partie.coups === "" && eB.partie.nulle === null && eB.membres.length === 2 && !(await pouls("B")).invitations.length, "la partie commence toute seule ; l'invitation de Bob est réglée", eB);
  ok((await etat("C", Du)).partie === null && (await etat("C", Du)).membre === false && !/appareil/.test(JSON.stringify(eB)), "la partie reste privée ; aucun identifiant d'appareil ne sort");
  ok((await f("dm_jouer", Du, J[Y], 1, 0, "3228")).raison === "pas_ton_tour" && (await f("dm_jouer", Du, J.C, 1, 0, "3228")).raison === "pas_membre" && (await f("dm_jouer", Du, J[X], 1, 0, "3226")).raison === "coup"
    && (await f("dm_jouer", Du, J[X], 1, 0, "1923")).raison === "coup" && (await f("dm_jouer", Du, J[X], 1, 0, null)).raison === "coup" && (await f("dm_jouer", Du, J[X], 1, 0, "32-28")).raison === "coup", "hors de son tour, étranger, coup impossible ou mal écrit : refusé");
  const c1 = await f("dm_jouer", Du, J[X], 1, 0, "3228"), c2 = await f("dm_jouer", Du, J[X], 1, 0, "3228");
  ok(c1.ok && c1.salon.partie.coups === "3228" && c2.raison === "retard" && c2.salon.partie.coups === "3228", "le même coup envoyé deux fois n'est joué qu'une fois", [c1, c2]);
  carte = async (k) => (await f("m_messages", J[k], duo, null, null)).messages.find(m => m.genre === "partie").salon;
  ok((await carte(Y)).a_moi === true && (await carte(X)).a_moi === false, "la carte dit à qui de jouer");
  await admin("update public.dm_membres set vu_le = now() - interval '1 minute'"); await jouer(Y, Du, "1923");
  ok((await pouls(X)).invitations.some(i => i.jeu === "dames" && i.code === Du), "l'autre a quitté l'écran : le bandeau le prévient que c'est à lui");
  await etat(X, Du); ok(!(await pouls(X)).invitations.length, "il revient : le bandeau disparaît");
  ok((await jouer(X, Du, "3127")).raison === "coup" && (await jouer(X, Du, "2819")).salon.partie.coups === "3228 1923 2819", "le serveur refuse d'oublier une prise, puis l'accepte");
  // La partie va jusqu'au bout, au hasard : le serveur et le navigateur voient la même fin.
  let fin = null, tours = 0;
  for (; tours < 400 && !fin; tours++) { const p = (await etat("A", Du)).partie, e = D.lire(p.coups); if (p.gagnant !== null) { fin = p; break; }
    const k = e.camp === 0 ? X : Y, r = await f("dm_jouer", Du, J[k], 1, e.n, e.coups[Math.floor(rnd() * e.coups.length)].code); if (!r.ok) { fin = { erreur: r }; break; } }
  const eFin = D.lire(fin.coups), vA = (await etat("A", Du)).membres;
  ok(eFin && eFin.gagnant !== null && fin.gagnant === (eFin.gagnant === "nul" ? 2 : eFin.gagnant) && fin.fin === eFin.fin && vA.every(m => m.parties === 1) && vA.reduce((n, m) => n + m.victoires, 0) === (fin.gagnant === 2 ? 0 : 1),
    `une partie entière (${eFin && eFin.n} coups) : même fin des deux côtés (${fin.fin}), scores à jour`, fin);
  ok((await f("dm_jouer", Du, J[X], 1, eFin.n, "3228")).raison === "pas_de_partie" && (await f("dm_nulle", Du, J[X], 1, "proposer")).raison === "pas_de_partie", "la partie finie ne se joue plus");
  const bil = (await f("m_messages", J.A, duo, null, null)); ok(bil.messages.find(m => m.genre === "partie").bilan.n === 1 && bil.palmares[0].jeu === "dames" && bil.palmares[0].n === 1, "le résultat est dans la conversation", bil.palmares);
  const r1 = await f("dm_rejouer", Du, J.A, 1), r2 = await f("dm_rejouer", Du, J.B, 1);
  ok(r1.salon.partie.numero === 2 && r2.salon.partie.numero === 2 && r2.salon.partie.coups === "" && (await camps(Du))[0] === Y, "revanche demandée par les deux : une seule partie, l'autre prend les blancs");
  ok((await f("dm_abandonner", Du, J.A, 1)).salon.partie.gagnant === null, "un abandon en retard d'une partie ne compte pas");
  const ab = (await f("dm_abandonner", Du, J.A, 2)).salon.partie; ok(ab.fin === "abandon" && ab.gagnant === 1 - ab.mon_camp, "abandonner donne la partie à l'autre", ab);

  console.log("Proposer la nulle");
  await f("dm_rejouer", Du, J.A, 2); const [N0, N1] = await camps(Du);
  let n1 = await f("dm_nulle", Du, J[N0], 3, "proposer");
  ok(n1.ok && n1.salon.partie.nulle === 0 && (await etat(N1, Du)).partie.nulle === 0 && (await f("dm_nulle", Du, J.C, 3, "proposer")).raison === "pas_membre" && (await f("dm_nulle", Du, J[N0], 3, "danser")).raison === "action", "la proposition est vue par les deux joueurs");
  ok((await f("dm_nulle", Du, J[N0], 3, "accepter")).salon.partie.gagnant === null, "on n'accepte pas sa propre proposition");
  ok((await f("dm_nulle", Du, J[N1], 3, "refuser")).salon.partie.nulle === null && (await f("dm_nulle", Du, J[N0], 3, "proposer")).raison === "trop_tot", "refusée : pas de nouvelle proposition avant deux coups");
  await jouer(N0, Du, "3228"); await jouer(N1, Du, "1823");
  ok((await f("dm_nulle", Du, J[N0], 3, "proposer")).salon.partie.nulle === 0 && (await jouer(N0, Du, "3329")).salon.partie.nulle === null, "une proposition tombe dès qu'un coup est joué");
  await f("dm_nulle", Du, J[N1], 3, "proposer"); const acc = await f("dm_nulle", Du, J[N0], 3, "accepter"), mA = acc.salon.membres;
  ok(acc.salon.partie.gagnant === 2 && acc.salon.partie.fin === "accord" && mA.every(m => m.parties === 3) && (await f("dm_nulle", Du, J[N0], 2, "proposer")).raison === "pas_de_partie", "acceptée : partie nulle, comptée sans vainqueur", acc.salon.partie);

  console.log("Avec un chrono");
  ok((await f("dm_creer", J.A, "Alice", 45)).raison === "duree" && (await f("dm_creer", J.A, "Alice", 60)).raison === "duree", "durée libre refusée : sans chrono, 3, 5, 10 ou 15 minutes");
  const T = (await f("dm_creer", J.A, "Alice", 300)).code; await f("dm_rejoindre", T, J.B, "Bob");
  const recule = (s) => admin(`update public.dm_salons set tour_depuis = tour_depuis - interval '${s} seconds' where code = '${T}'`), proche = (a, b) => Math.abs(a - b) < 1500;
  let [U, V] = await camps(T), p = (await etat("A", T)).partie;
  ok(p.restes.join() === "300000,300000" && !p.tourne, "5 minutes chacun, chrono arrêté au départ", p);
  p = (await jouer(U, T, "3228")).salon.partie; ok(!p.tourne, "après un seul coup, il ne tourne pas encore");
  p = (await jouer(V, T, "1822")).salon.partie; ok(p.tourne, "chacun a joué une fois : il part");
  await recule(100); p = (await etat("A", T)).partie; ok(proche(p.restes[0], 200000) && p.restes[1] === 300000, "seul le temps de celui qui réfléchit descend", p);
  p = (await jouer(U, T, "3430")).salon.partie; ok(proche(p.restes[0], 200000) && proche(p.restes[1], 300000), "son coup joué, son temps est gardé", p);
  await recule(40); await jouer(V, T, "2024"); await recule(201);
  const tard = await f("dm_jouer", T, J[U], 1, 4, "3530");
  ok(tard.raison === "pas_de_partie" && tard.salon.partie.fin === "temps" && tard.salon.partie.gagnant === 1 && tard.salon.partie.restes[0] === 0 && proche(tard.salon.partie.restes[1], 260000), "temps écoulé : le coup arrive trop tard, l'autre gagne", tard);
  await etat("A", T); const e = await etat("B", T); ok(e.membres.every(m => m.parties === 1) && e.membres.reduce((n, m) => n + m.victoires, 0) === 1, "la défaite au temps n'est comptée qu'une fois");
  p = (await f("dm_rejouer", T, J.B, 1)).salon.partie; ok(p.restes.join() === "300000,300000" && !p.tourne && p.fin === null, "revanche : les deux chronos repartent de 5 minutes");

  console.log("Invitation, blocage et droits");
  const I = (await f("dm_creer", J.A, "Alice", 0)).code;
  ok((await f("am_inviter", J.A, [await lien("A", "Chloé")], "dames", I)).envoyees === 1 && (await pouls("C")).invitations.some(i => i.jeu === "dames" && i.code === I) && (await f("am_inviter", J.C, [await lien("C", "Alice")], "dames", I)).raison === "salon", "inviter un ami depuis le duel ; pas depuis un duel dont on n'est pas joueur");
  const Q = (await f("p4_creer", J.A, "Alice", 0)).code, Bn = (await f("bn_creer", J.A, "Alice", 0)).code; await f("m_partie", J.A, duo, "navale", Bn);
  ok((await f("am_inviter", J.A, [await lien("A", "Chloé")], "puissance", Q)).envoyees === 1 && (await f("am_inviter", J.A, [await lien("A", "Chloé")], "cartes", (await f("dc_creer", J.A, "Alice", "")).code)).envoyees === 1
    && (await f("am_inviter", J.A, [await lien("A", "Chloé")], "echecs", (await f("ec_creer", J.A, "Alice", 0, "duel")).code)).envoyees === 1
    && (await f("m_messages", J.B, duo, null, null)).messages.filter(m => m.genre === "partie").pop().jeu === "navale", "les autres jeux gardent leurs invitations et leur carte");
  await f("am_bloquer", J.B, { lien: await lien("B", "Alice") });
  ok((await etat("A", Du)).ouvert === false && (await etat("A", T)).ouvert === false && (await f("dm_rejouer", Du, J.A, 3)).raison === "ferme" && (await etat("A", I)).ouvert === true, "bloquer ferme les duels entre les deux, pas les autres");
  ok((await f("dm_rejoindre", I, J.B, "Bob")).raison === "refuse", "et on ne peut plus se rejoindre");
  const interdit = async (q) => { try { await db.query(q); return false; } catch (e) { return /permission denied/.test(e.message); } };
  ok(await interdit("select * from public.dm_salons") && await interdit("select * from public.dm_membres") && await interdit("select public._dm_vue('A', 'B')") && await interdit("select public._dm_finir('A', 1, null)")
    && await interdit("select public._dm_temps('A')") && await interdit("select public._dm_lire('')") && await interdit("select public._dm_coups(repeat('.', 50), 0)") && await interdit("select public._dm_poser(repeat('b', 50), '3228')"), "clé publique : ni les tables, ni les fonctions internes");

  console.log("Fonctions partagées avec les autres jeux");
  // Les branches des autres jeux sont celles du fichier de la bataille navale, ligne pour ligne ; ce fichier n'ajoute
  // que des lignes sur les dames.
  const corps = (texte, nom) => (texte.match(new RegExp("create or replace function public\\." + nom + "\\([\\s\\S]*?\\nend \\$\\$;")) || [""])[0].split("\n");
  const avant = lire("2026-12-22_bataille_navale.sql"), apres = lire("2026-12-23_dames.sql"); let intactes = true; const ajouts = [];
  for (const nom of ["_conv_salon", "_conv_bilan", "am_inviter", "_amis_bloquer"]) { const a = corps(avant, nom), b = corps(apres, nom); let i = 0; if (a.length < 5) intactes = false;
    for (const l of b) { if (i < a.length && l === a[i]) i++; else ajouts.push(l); } if (i !== a.length) intactes = false; }
  ok(intactes && ajouts.length > 8 && ajouts.every(l => !/p4_|bn_|echecs_|cartes_|chevaux_|bac_|defi_/.test(l)) && ajouts.filter(l => /dm_salons/.test(l)).length === 4 && ajouts.length === 11, "les quatre fonctions gardent, ligne pour ligne, les branches des autres jeux ; seules des lignes sur les dames s'ajoutent", ajouts.length);
  await db.exec("reset role");
  let refusNavale = ""; try { await db.exec(lire("2026-12-22_bataille_navale.sql")); } catch (e) { refusNavale = e.message; await db.exec("rollback").catch(() => {}); }
  ok(/dames/.test(refusNavale) && /ne connaît pas/.test(refusNavale), "rejouer le fichier de la bataille navale après celui-ci s'arrête : il effacerait les dames", refusNavale);
  await db.exec("alter table public.amis_invitations drop constraint amis_invitations_jeu_check; alter table public.amis_invitations add constraint amis_invitations_jeu_check check (jeu in ('chevaux', 'bac', 'defi', 'puissance', 'cartes', 'echecs', 'navale', 'dames', 'tarot'))");
  let refus = ""; try { await db.exec(lire("2026-12-23_dames.sql")); } catch (e) { refus = e.message; await db.exec("rollback").catch(() => {}); }
  ok(/tarot/.test(refus) && /ne connaît pas/.test(refus), "la base connaît un jeu de plus : ce fichier s'arrête au lieu de l'effacer", refus);
  const def = (await db.query("select pg_get_constraintdef(oid) as r from pg_constraint where conname = 'amis_invitations_jeu_check'")).rows[0].r;
  ok(/tarot/.test(def) && /dames/.test(def) && /navale/.test(def), "et rien n'a changé dans la base", def);
  await db.close(); console.log(`\n${total - echecs}/${total} vérifications réussies`); process.exit(echecs ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
