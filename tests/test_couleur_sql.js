// PASSE-COULEUR entre amis : les vraies fonctions SQL (sql/2026-12-23_passe_couleur.sql) sur un Postgres en mémoire.
// Formats (comparés à couleur.js), prêts et départ, annonces de hauteur, arrivée, fin du temps, revanche, abandon,
// conversation, blocage, droits, garde-fou des fonctions partagées.
// Prérequis : npm install --no-save @electric-sql/pglite (dans tests/ ou via NODE_PATH), puis node tests/test_couleur_sql.js
const fs = require("fs"), path = require("path");
let echecs = 0, total = 0;
const ok = (c, m, d) => { total++; console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
global.window = {}; global.localStorage = { getItem: () => null, setItem() {} }; require("../couleur.js"); const PC = window.QuotidienCouleur; delete global.window;   // sinon Postgres se croit dans une page
(async () => {
  let PGlite;
  try { ({ PGlite } = require("@electric-sql/pglite")); }
  catch (e) { console.log("Postgres en mémoire absent : npm install --no-save @electric-sql/pglite (dans tests/), puis relancer."); process.exit(2); }
  const db = new PGlite(), lire = (f) => fs.readFileSync(path.join(__dirname, "..", "sql", f), "utf8");
  await db.exec("create role anon; create role authenticated;");
  for (const f of ["2026-12-21_amis_petits_chevaux.sql", "2026-12-22_conversations.sql", "2026-12-22_parties_abandonnees.sql", "2026-12-22_puissance4.sql", "2026-12-22_derniere_carte.sql",
    "2026-12-22_echecs.sql", "2026-12-22_bataille_navale.sql", "2026-12-23_dames.sql", "2026-12-23_passe_couleur.sql", "2026-12-23_passe_couleur.sql"]) await db.exec(lire(f));
  ok(true, "le fichier SQL s'installe après ceux des amis, des conversations et des sept autres jeux, et se rejoue tel quel");
  await db.exec("create table if not exists public.bac_salons (code text, expire_le timestamptz); create table if not exists public.bac_membres (salon text, joueur text); create table if not exists public.defi_groupes (code text, expire_le timestamptz); create table if not exists public.defi_membres (groupe text, joueur text);");
  const un = async (q, p) => (await db.query(q, p)).rows[0].r, admin = async (q) => { await db.exec("reset role"); const r = await db.query(q); await db.exec("set role anon"); return r.rows; };
  const f = (nom, ...a) => un(`select public.${nom}(${a.map((_, i) => "$" + (i + 1)).join(",")}) as r`, a);

  console.log("Formats : le serveur et le navigateur sont d'accord");
  const ids = ["facile", "moyen", "difficile", "express30", "express60"], faux = [];
  for (const id of ids) { const d = await un("select public._pc_duree($1) as r", [id]), a = await un("select public._pc_arrivee($1) as r", [id]); if (d !== PC.FORMATS[id].temps || a !== PC.FORMATS[id].longueur) faux.push([id, d, a]); }
  ok(!faux.length && await un("select public._pc_duree('survie') as r") === null, "durée et hauteur de l'arrivée des cinq formats de course : les mêmes des deux côtés", faux);
  ok(Math.abs(PC.ELAN - 470) < 1e-9, "la vitesse de montée admise par le serveur (470 unités par seconde) est l'élan de la bille");

  await db.exec("set role anon");
  const J = { A: "appareil-alice", B: "appareil-bob-1", C: "appareil-chloe" }, code = {};
  for (const [k, n] of [["A", "Alice"], ["B", "Bob"], ["C", "Chloé"]]) code[k] = (await f("am_profil", J[k], n)).code;
  for (const [x, y] of [["A", "B"], ["A", "C"]]) { await f("am_ajouter", J[x], code[y]); await f("am_ajouter", J[y], code[x]); }
  const pouls = (k) => f("am_pouls", J[k], "amis", true), lien = async (k, n) => (await pouls(k)).amis.find(x => x.pseudo === n).lien, etat = (k, c) => f("pc_etat", c, J[k]);
  // Le temps passe : tout ce qui est daté dans le duel recule de s secondes.
  const passe = (c, s) => admin(`update public.pc_salons set depart_le = depart_le - interval '${s} seconds', fin_le = fin_le - interval '${s} seconds', cloture_le = cloture_le - interval '${s} seconds' where code = '${c}'`);
  const proche = (a, b, tol) => Math.abs(a - b) < (tol || 1500), moi = (e) => e.membres.find(m => m.moi), autre = (e) => e.membres.find(m => !m.moi);

  console.log("Une course dans la conversation");
  const duo = (await f("m_ouvrir", J.A, [await lien("A", "Bob")], "")).id;
  ok((await f("pc_creer", J.A, "Alice", "survie")).raison === "format" && (await f("pc_creer", J.A, "Alice", null)).raison === "format" && (await f("pc_creer", J.A, "", "facile")).raison === "pseudo", "format inconnu ou pseudo vide : refusé");
  const Du = (await f("pc_creer", J.A, "Alice", "facile")).code;
  ok(/^[A-Z0-9]{6}$/.test(Du) && (await f("m_partie", J.A, duo, "couleur", Du)).envoyees === 1, "Alice crée une course et la pose dans la conversation : Bob est invité");
  const inv = (await pouls("B")).invitations[0]; ok(inv && inv.jeu === "couleur" && inv.code === Du, "Bob voit l'invitation", inv);
  let carte = async (k) => (await f("m_messages", J[k], duo, null, null)).messages.find(m => m.genre === "partie").salon;
  let c0 = await carte("B"); ok(c0.ouvert && c0.nb === 1 && !c0.membre && c0.a_moi === false && c0.duree === 120 && c0.format === "facile", "la carte : une place libre, course facile de 2 minutes", c0);
  ok((await etat("A", Du)).manche === null && (await f("pc_pret", Du, J.A, 1)).salon.manche === null && (await f("pc_progres", Du, J.A, 1, 50, 0, 1000)).raison === "pas_de_course", "pas de manche tant qu'Alice est seule");
  ok((await f("pc_rejoindre", Du, J.B, "alice")).raison === "pseudo_pris" && (await f("pc_rejoindre", Du, J.B, "Bob")).ok && (await f("pc_rejoindre", Du, J.B, "Bob")).deja && (await f("pc_rejoindre", Du, J.C, "Chloé")).raison === "complet" && (await f("pc_rejoindre", "ZZZZZZ", J.C, "Chloé")).raison === "inconnu", "Bob rejoint ; une troisième personne ne peut pas");
  let eB = await etat("B", Du), eA = await etat("A", Du);
  ok(eB.manche.numero === 1 && eB.manche.depart_ms === null && eB.manche.gagnant === null && eB.manche.graine === eA.manche.graine && eB.manche.graine > 0 && eB.manche.mon_siege === 1 && eA.manche.mon_siege === 0 && eB.format === "facile" && eB.duree === 120 && eB.arrivee === 2000
    && eB.membres.length === 2 && eB.membres.every(m => !m.pret && m.hauteur === 0 && m.temps_ms === null) && !(await pouls("B")).invitations.length, "la manche 1 attend : même graine de parcours pour les deux, personne n'est prêt ; l'invitation de Bob est réglée", eB);
  ok((await etat("C", Du)).manche === null && (await etat("C", Du)).membre === false && !/appareil/.test(JSON.stringify(eB)), "la manche reste privée ; aucun identifiant d'appareil ne sort");
  ok((await carte("A")).a_moi === true && (await carte("B")).a_moi === true, "la carte dit à chacun qu'on l'attend");
  ok((await f("pc_pret", Du, J.C, 1)).raison === "pas_membre" && (await f("pc_progres", Du, J.C, 1, 10, 0, 100)).raison === "pas_membre" && (await f("pc_progres", Du, J.A, 1, 10, 0, 100)).raison === "pas_de_course", "un étranger ne peut rien ; pas d'annonce avant le départ");

  console.log("Prêts, départ");
  let r = await f("pc_pret", Du, J.A, 1); ok(r.ok && moi(r.salon).pret && !autre(r.salon).pret && r.salon.manche.depart_ms === null && (await carte("A")).a_moi === false && (await carte("B")).a_moi === true, "Alice est prête : on attend Bob");
  ok((await f("pc_pret", Du, J.A, 2)).salon.manche.depart_ms === null && (await f("pc_pret", Du, J.A, 1)).salon.manche.depart_ms === null, "redire prêt, ou pour une autre manche, ne lance rien");
  await admin(`update public.pc_membres set vu_le = now() - interval '1 minute' where salon = '${Du}' and siege = 0`);
  r = await f("pc_pret", Du, J.B, 1); ok(r.salon.manche.depart_ms === null && moi(r.salon).pret && !autre(r.salon).pret && (await pouls("A")).invitations.some(i => i.jeu === "couleur" && i.code === Du), "Bob est prêt mais Alice a quitté l'écran : pas de départ dans son dos, elle devra le redire, et le bandeau la prévient");
  await etat("A", Du); const vuA = !(await pouls("A")).invitations.length;
  r = await f("pc_pret", Du, J.A, 1); ok(vuA && proche(r.salon.manche.depart_ms, 4000, 600) && proche(r.salon.manche.reste_ms, 124000, 600), "Alice revient (le bandeau disparaît) et se dit prête : départ dans 4 secondes, 2 minutes de course", r.salon.manche);
  ok((await f("pc_progres", Du, J.A, 1, 30, 0, 0)).raison === "trop_tot" && (await etat("A", Du)).membres[0].hauteur === 0 && (await carte("A")).a_moi === false, "pendant le compte à rebours, aucune annonce n'est prise");

  console.log("La course");
  await passe(Du, 14);   // 10 secondes de course
  r = await f("pc_progres", Du, J.A, 1, 900, 1, 9800); ok(r.ok && moi(r.salon).hauteur === 900 && moi(r.salon).chutes === 1 && proche(r.salon.manche.depart_ms, -10000, 600) && proche(r.salon.manche.reste_ms, 110000, 600), "Alice annonce 90 mètres après 10 secondes", r.salon);
  ok(autre((await f("pc_progres", Du, J.B, 1, 400, 0, 9900)).salon).hauteur === 900, "Bob voit où en est Alice dans la réponse à sa propre annonce");
  r = await f("pc_progres", Du, J.A, 1, 700, 0, 10000); ok(r.ok && moi(r.salon).hauteur === 900 && moi(r.salon).chutes === 1, "une hauteur ne redescend pas");
  r = await f("pc_progres", Du, J.B, 1, 5000, 0, 10100); ok(r.raison === "impossible" && moi(r.salon).hauteur === 400 && moi(r.salon).temps_ms === null && r.salon.manche.gagnant === null, "une hauteur que la bille n'a pas pu atteindre en 10 secondes : refusée", r);
  ok((await f("pc_progres", Du, J.B, 1, -50, -3, null)).ok && (await f("pc_progres", Du, J.B, 2, 600, 0, 100)).raison === "pas_de_course" && (await etat("B", Du)).membres[1].hauteur === 400, "annonce farfelue ou d'une autre manche : sans effet");
  await passe(Du, 20);   // 30 secondes de course
  r = await f("pc_progres", Du, J.B, 1, 2000, 2, 12000); let tB = moi(r.salon).temps_ms;
  ok(r.ok && moi(r.salon).hauteur === 2000 && proche(tB, 27000, 700) && r.salon.manche.gagnant === null, "Bob arrive et prétend 12 secondes : le serveur retient son horloge, à 3 secondes près", tB);
  r = await f("pc_progres", Du, J.A, 1, 2000, 1, 29900); const tA = moi(r.salon).temps_ms;
  ok(proche(tA, 29900, 700) && r.salon.manche.gagnant === 1 && r.salon.manche.fin === "arrivee" && r.salon.membres.every(m => m.parties === 1 && !m.pret) && r.salon.membres[1].victoires === 1 && r.salon.membres[0].victoires === 0, "Alice arrive juste après : les deux sont arrivés, le meilleur temps gagne (Bob)", r.salon);
  ok((await f("pc_progres", Du, J.A, 1, 2000, 0, 100)).raison === "pas_de_course" && (await f("pc_pret", Du, J.A, 1)).salon.manche.gagnant === 1 && (await etat("A", Du)).membres.every(m => m.parties === 1), "la manche finie ne bouge plus, et n'est comptée qu'une fois");
  const bil = await f("m_messages", J.A, duo, null, null); ok(bil.messages.find(m => m.genre === "partie").bilan.n === 1 && bil.palmares[0].jeu === "couleur" && bil.palmares[0].n === 1, "le résultat est dans la conversation", bil.palmares);

  console.log("Revanche, premier arrivé, abandon");
  const r1 = await f("pc_rejouer", Du, J.A, 1); ok(r1.salon.manche.numero === 2 && r1.salon.manche.graine !== eA.manche.graine && r1.salon.manche.depart_ms === null && moi(r1.salon).pret && !autre(r1.salon).pret && r1.salon.membres.every(m => m.hauteur === 0 && m.temps_ms === null && m.chutes === 0), "Alice demande la revanche : nouveau parcours, elle est déjà prête", r1.salon);
  const r2 = await f("pc_rejouer", Du, J.B, 1); ok(r2.salon.manche.numero === 2 && proche(r2.salon.manche.depart_ms, 4000, 600), "Bob touche « Revanche » à son tour : une seule manche, et elle part", r2.salon.manche);
  await passe(Du, 24); r = await f("pc_progres", Du, J.A, 2, 2000, 0, 19500);
  ok(r.ok && r.salon.manche.gagnant === null && proche(moi(r.salon).temps_ms, 19500, 700), "manche 2 : Alice arrive la première, le résultat attend 2 secondes l'annonce de Bob");
  await passe(Du, 3); r = await etat("B", Du); ok(r.manche.gagnant === 0 && r.manche.fin === "arrivee" && r.membres[0].victoires === 1 && r.membres[1].victoires === 1 && (await f("pc_progres", Du, J.B, 2, 2000, 0, 100)).raison === "pas_de_course", "Bob n'est pas arrivé à temps : Alice gagne ; son arrivée tardive ne compte plus", r.manche);
  await f("pc_rejouer", Du, J.B, 2); ok((await f("pc_abandonner", Du, J.A, 3)).salon.manche.gagnant === null, "abandonner avant le départ ne compte pas");
  await f("pc_pret", Du, J.A, 3); ok((await f("pc_abandonner", Du, J.A, 2)).salon.manche.gagnant === null, "un abandon en retard d'une manche non plus");
  const ab = (await f("pc_abandonner", Du, J.A, 3)).salon.manche; ok(ab.fin === "abandon" && ab.gagnant === 1, "abandonner une course lancée la donne à l'autre", ab);

  console.log("Défi express : le plus haut au bout du temps");
  const X = (await f("pc_creer", J.A, "Alice", "express30")).code; await f("pc_rejoindre", X, J.B, "Bob"); await f("pc_pret", X, J.A, 1); r = await f("pc_pret", X, J.B, 1);
  ok(r.salon.duree === 30 && r.salon.arrivee === 9000 && proche(r.salon.manche.reste_ms, 34000, 600), "30 secondes de course", r.salon.manche);
  await passe(X, 24); await f("pc_progres", X, J.A, 1, 1500, 3, 20000); await f("pc_progres", X, J.B, 1, 1800, 1, 20000);
  await passe(X, 10.5); r = await etat("A", X); ok(r.manche.reste_ms === 0 && r.manche.gagnant === null, "temps écoulé : le serveur attend encore un instant la dernière annonce de chacun", r.manche);
  r = await f("pc_progres", X, J.A, 1, 2500, 4, 30000); ok(r.ok && moi(r.salon).hauteur === 2500, "la dernière annonce d'Alice, partie à la fin du temps, est prise");
  await passe(X, 2); r = await f("pc_progres", X, J.B, 1, 9000, 1, 30000); ok(r.raison === "trop_tard" && r.salon.manche.gagnant === 0 && r.salon.manche.fin === "temps" && r.salon.membres[1].hauteur === 1800, "après la clôture, plus rien n'est pris : Alice, la plus haute, gagne", r.salon.manche);
  await f("pc_rejouer", X, J.A, 1); await f("pc_pret", X, J.B, 2); await passe(X, 40); r = await etat("A", X);
  ok(r.manche.gagnant === 2 && r.manche.fin === "temps" && r.membres.every(m => m.parties === 2) && r.membres[0].victoires === 1 && r.membres[1].victoires === 0, "personne n'a bougé : égalité, comptée sans vainqueur", r);

  console.log("Invitation, blocage et droits");
  const I = (await f("pc_creer", J.A, "Alice", "moyen")).code;
  ok((await f("am_inviter", J.A, [await lien("A", "Chloé")], "couleur", I)).envoyees === 1 && (await pouls("C")).invitations.some(i => i.jeu === "couleur" && i.code === I) && (await f("am_inviter", J.C, [await lien("C", "Alice")], "couleur", I)).raison === "salon", "inviter un ami depuis la course ; pas depuis une course dont on n'est pas joueur");
  const Q = (await f("p4_creer", J.A, "Alice", 0)).code, Dm = (await f("dm_creer", J.A, "Alice", 0)).code; await f("m_partie", J.A, duo, "dames", Dm);
  ok((await f("am_inviter", J.A, [await lien("A", "Chloé")], "puissance", Q)).envoyees === 1 && (await f("am_inviter", J.A, [await lien("A", "Chloé")], "cartes", (await f("dc_creer", J.A, "Alice", "")).code)).envoyees === 1
    && (await f("am_inviter", J.A, [await lien("A", "Chloé")], "echecs", (await f("ec_creer", J.A, "Alice", 0, "duel")).code)).envoyees === 1 && (await f("am_inviter", J.A, [await lien("A", "Chloé")], "navale", (await f("bn_creer", J.A, "Alice", 0)).code)).envoyees === 1
    && (await f("m_messages", J.B, duo, null, null)).messages.filter(m => m.genre === "partie").pop().jeu === "dames", "les autres jeux gardent leurs invitations et leur carte");
  await f("am_bloquer", J.B, { lien: await lien("B", "Alice") });
  ok((await etat("A", Du)).ouvert === false && (await etat("A", X)).ouvert === false && (await f("pc_rejouer", Du, J.A, 3)).raison === "ferme" && (await f("pc_pret", X, J.A, 2)).raison === "ferme" && (await etat("A", I)).ouvert === true && (await f("dm_etat", Dm, J.A)).ouvert === true, "bloquer ferme les courses entre les deux , pas ce qu'Alice a créé seule (une course, un duel de dames)");
  ok((await f("pc_rejoindre", I, J.B, "Bob")).raison === "refuse", "et on ne peut plus se rejoindre");
  const interdit = async (q) => { try { await db.query(q); return false; } catch (e) { return /permission denied/.test(e.message); } };
  ok(await interdit("select * from public.pc_salons") && await interdit("select * from public.pc_membres") && await interdit("select public._pc_vue('A', 'B')") && await interdit("select public._pc_finir('A', 1, null)")
    && await interdit("select public._pc_cloture('A')") && await interdit("select public._pc_prevenir('A', 'B')") && await interdit("select public._pc_duree('facile')") && await interdit("select public._pc_arrivee('facile')"), "clé publique : ni les tables, ni les fonctions internes");

  console.log("Fonctions partagées avec les autres jeux");
  const corps = (texte, nom) => (texte.match(new RegExp("create or replace function public\\." + nom + "\\([\\s\\S]*?\\nend \\$\\$;")) || [""])[0].split("\n");
  const avant = lire("2026-12-23_dames.sql"), apres = lire("2026-12-23_passe_couleur.sql"); let intactes = true; const ajouts = [];
  for (const nom of ["_conv_salon", "_conv_bilan", "am_inviter", "_amis_bloquer"]) { const a = corps(avant, nom), b = corps(apres, nom); let i = 0; if (a.length < 5) intactes = false;
    for (const l of b) { if (i < a.length && l === a[i]) i++; else ajouts.push(l); } if (i !== a.length) intactes = false; }
  ok(intactes && ajouts.every(l => !/p4_|bn_|dm_|echecs_|cartes_|chevaux_|bac_|defi_/.test(l)) && ajouts.filter(l => /pc_salons/.test(l)).length === 4 && ajouts.length === 11, "les quatre fonctions gardent, ligne pour ligne, les branches des autres jeux ; seules des lignes sur Passe-couleur s'ajoutent", ajouts.length);
  await db.exec("reset role");
  let refusDames = ""; try { await db.exec(lire("2026-12-23_dames.sql")); } catch (e) { refusDames = e.message; await db.exec("rollback").catch(() => {}); }
  ok(/couleur/.test(refusDames) && /ne connaît pas/.test(refusDames), "rejouer le fichier des dames après celui-ci s'arrête : il effacerait Passe-couleur", refusDames);
  await db.exec("alter table public.amis_invitations drop constraint amis_invitations_jeu_check; alter table public.amis_invitations add constraint amis_invitations_jeu_check check (jeu in ('chevaux', 'bac', 'defi', 'puissance', 'cartes', 'echecs', 'navale', 'dames', 'couleur', 'tarot'))");
  let refus = ""; try { await db.exec(lire("2026-12-23_passe_couleur.sql")); } catch (e) { refus = e.message; await db.exec("rollback").catch(() => {}); }
  ok(/tarot/.test(refus) && /ne connaît pas/.test(refus), "la base connaît un jeu de plus : ce fichier s'arrête au lieu de l'effacer", refus);
  const def = (await db.query("select pg_get_constraintdef(oid) as r from pg_constraint where conname = 'amis_invitations_jeu_check'")).rows[0].r;
  ok(/tarot/.test(def) && /couleur/.test(def) && /dames/.test(def), "et rien n'a changé dans la base", def);
  await db.close(); console.log(`\n${total - echecs}/${total} vérifications réussies`); process.exit(echecs ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
