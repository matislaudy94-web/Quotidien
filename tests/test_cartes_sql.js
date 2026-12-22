// Les règles de « DERNIÈRE CARTE » existent deux fois : cartes.js (navigateur, parties contre les robots) et les fonctions
// SQL _dc_* (serveur, salons). Ce test rejoue les mêmes parties dans les deux moteurs, avec les mêmes paquets et les mêmes
// choix, et exige les mêmes états, les mêmes événements, les mêmes cartes posables, le même choix du robot et la même
// vue de chaque siège, à chaque coup. Il vérifie ensuite les salons : mains cachées, tours, manches, robots, discussion,
// conversations, blocage, droits.
// Il lui faut un Postgres en mémoire : npm install --no-save @electric-sql/pglite (dans tests/ ou via NODE_PATH),
// puis : node tests/test_cartes_sql.js   (10 parties rejouées, environ 8 minutes : le Postgres en mémoire est lent ; PARTIES=40 pour en rejouer davantage)
const fs = require("fs"), path = require("path"), vm = require("vm");
const RACINE = path.join(__dirname, "..");
let echecs = 0, total = 0;
const ok = (c, m, d) => { total++; console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };

const window = {};
vm.runInContext(fs.readFileSync(path.join(RACINE, "cartes.js"), "utf8"), vm.createContext({ window, localStorage: { getItem: () => null, setItem() {} }, console }));
const K = window.QuotidienCartes;
let graine = 20261222;
const rnd = () => (graine = (graine * 1664525 + 1013904223) >>> 0) / 4294967296;
const canon = (v) => Array.isArray(v) ? "[" + v.map(canon).join(",") + "]" : v && typeof v === "object" ? "{" + Object.keys(v).sort().map(k => JSON.stringify(k) + ":" + canon(v[k])).join(",") + "}" : JSON.stringify(v);
const net = (v) => JSON.parse(JSON.stringify(v));

(async () => {
  let PGlite;
  try { ({ PGlite } = require("@electric-sql/pglite")); }
  catch (e) { console.log("Postgres en mémoire absent : npm install --no-save @electric-sql/pglite (dans tests/), puis relancer."); process.exit(2); }
  const db = new PGlite(), lire = (f) => fs.readFileSync(path.join(RACINE, "sql", f), "utf8");
  await db.exec("create role anon; create role authenticated;");
  for (const f of ["2026-12-21_amis_petits_chevaux.sql", "2026-12-22_conversations.sql", "2026-12-22_parties_abandonnees.sql", "2026-12-22_puissance4.sql", "2026-12-22_derniere_carte.sql", "2026-12-22_derniere_carte.sql"]) await db.exec(lire(f));
  // Les invitations regardent aussi les salons du petit bac et les groupes du Défi : tables réduites à ce qu'elles en lisent.
  await db.exec("create table if not exists public.bac_salons (code text, expire_le timestamptz); create table if not exists public.bac_membres (salon text, joueur text); create table if not exists public.defi_groupes (code text, expire_le timestamptz); create table if not exists public.defi_membres (groupe text, joueur text);");
  ok(true, "le fichier SQL s'installe après ceux des amis, des conversations et du puissance 4, et se rejoue tel quel");
  const un = async (q, p) => (await db.query(q, p)).rows[0].r;

  console.log("Les cartes et la donne");
  const cartes = Array.from({ length: 108 }, (_, i) => i);
  const fiche = await un("select jsonb_agg(jsonb_build_array(public._dc_famille(c), public._dc_valeur(c), public._dc_points(c)) order by c) as r from generate_series(0, 107) c");
  ok(canon(fiche) === canon(cartes.map(c => [K.famille(c), K.valeur(c), K.points(c)])), "108 cartes : même famille, même valeur et mêmes points des deux côtés");
  const parValeur = {}; cartes.forEach(c => { const k = K.valeur(c); parValeur[k] = (parValeur[k] || 0) + 1; });
  ok(parValeur[0] === 4 && [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].every(v => parValeur[v] === 8) && parValeur[13] === 4 && parValeur[14] === 4 && [0, 1, 2, 3].every(f => cartes.filter(c => K.famille(c) === f).length === 25),
    "le paquet : 4 familles de 25 cartes (un 0, deux fois 1 à 9, 2 Blocage, 2 Demi-tour, 2 +2), 4 jokers et 4 jokers +4");
  const paquets = [], cas = [];
  for (let i = 0; i < 120; i++) { const p = K.paquetMele(rnd), nb = 2 + i % 5, main = [5, 7, 9][i % 3]; paquets.push(p); cas.push([nb, main]); }
  const sqlEq = (await db.query("select t.o::int as o, public._dc_equilibre(public._dc_liste(t.p -> 'p'), (t.p ->> 'nb')::int, (t.p ->> 'm')::int) as avant, to_jsonb(public._dc_equilibrer(public._dc_liste(t.p -> 'p'), (t.p ->> 'nb')::int, (t.p ->> 'm')::int)) as apres from jsonb_array_elements($1::jsonb) with ordinality as t(p, o) order by t.o",
    [JSON.stringify(paquets.map((p, i) => ({ p, nb: cas[i][0], m: cas[i][1] })))])).rows;
  const ecartsEq = paquets.filter((p, i) => sqlEq[i].avant !== K.equilibre(p, ...cas[i]) || canon(sqlEq[i].apres) !== canon(K.equilibrer(p, ...cas[i])));
  ok(ecartsEq.length === 0 && paquets.every((p, i) => K.equilibre(K.equilibrer(p, ...cas[i]), ...cas[i])) && paquets.some((p, i) => !K.equilibre(p, ...cas[i])),
    `120 paquets rééquilibrés à l'identique des deux côtés (2 à 6 joueurs, mains de 5, 7 ou 9) ; après, la donne est toujours équilibrée`);
  const mel = await un("select jsonb_agg(public._dc_melanger(public._dc_liste(t.p), 1 + t.o::bigint * 7919) order by t.o) as r from jsonb_array_elements($1::jsonb) with ordinality as t(p, o)", [JSON.stringify(paquets.slice(0, 30).map((p, i) => p.slice(0, 1 + i * 3)))]);
  ok(canon(mel) === canon(paquets.slice(0, 30).map((p, i) => K.melanger(p.slice(0, 1 + i * 3), 1 + (i + 1) * 7919))), "le mélange de la défausse (remise en pioche) est le même des deux côtés");
  let donnes = 0, mauvaises = 0; for (let nb = 2; nb <= 6; nb++) for (const main of [5, 7, 9]) for (let k = 0; k < 12; k++) { const p = await un("select to_jsonb(public._dc_paquet($1, $2)) as r", [nb, main]);
    donnes++; if (p.slice().sort((a, b) => a - b).join() !== cartes.join() || !K.equilibre(p, nb, main)) mauvaises++; }
  ok(mauvaises === 0, `${donnes} paquets tirés par le serveur : 108 cartes différentes, donne équilibrée à chaque fois`);

  // Rejoue une suite d'actions côté SQL. Chaque pas renvoie le résultat de l'action, puis (si la manche continue) les
  // cartes posables, leurs notes, le choix du robot et du pilote automatique, la vue d'un siège.
  await db.exec(`create or replace function public._test_cartes(p_actions jsonb) returns jsonb language plpgsql as $$
    declare e jsonb := null; r jsonb; a jsonb; sortie jsonb := '[]'::jsonb; ligne jsonb; v_siege int;
    begin
      for a in select t.v from jsonb_array_elements(p_actions) with ordinality as t(v, o) order by t.o loop
        if a ->> 'a' = 'donne' then r := public._dc_donner(a -> 'o');
        elsif a ->> 'a' = 'refus' then
          sortie := sortie || jsonb_build_array(jsonb_build_object('refus', public._dc_agir(e, a -> 'essai') is null)); continue;
        else r := public._dc_agir(e, a); end if;
        if r is null then return sortie || jsonb_build_array(jsonb_build_object('nul', a)); end if;
        e := r -> 'etat'; v_siege := (e ->> 'n')::int % (e ->> 'nb')::int;
        ligne := jsonb_build_object('res', r, 'duree', public._dc_duree(jsonb_build_array(r -> 'evt')), 'vue', public._dc_vue(e, v_siege), 'vue_evt', public._dc_vue_evt(r -> 'evt', v_siege), 'spectateur', public._dc_vue(e, null));
        if jsonb_typeof(e -> 'gagnant') = 'null' then
          ligne := ligne || jsonb_build_object('possibles', to_jsonb(public._dc_coups(e)), 'robot', public._dc_choisir(e, true), 'auto', public._dc_choisir(e, false),
            'notes', (select coalesce(jsonb_agg(public._dc_noter(e, c) order by o), '[]'::jsonb) from unnest(public._dc_coups(e)) with ordinality as t(c, o)));
        end if;
        sortie := sortie || jsonb_build_array(ligne);
      end loop;
      return sortie;
    end $$;`);

  console.log("Les règles : le serveur et le navigateur sont d'accord");
  const PARTIES = Number(process.env.PARTIES || 10);
  const vus = { pose: 0, pioche: 0, passe: 0, blocage: 0, demi: 0, plus2: 0, plus4: 0, joker: 0, echange: 0, ronde: 0, oubli: 0, derniere: 0, annonce: 0, contre: 0, encaisse: 0, remelange: 0, manches: 0, bloque: 0, refus: 0 };
  let ecarts = 0, premier = null, actionsTotal = 0;
  const VARIANTES = [{}, { cumul: true }, { pioche: true }, { sept: true }, { cumul: true, pioche: true, sept: true, annonce: false }, { main: 5, but: 1 }, { main: 9, cumul: true }];
  for (let g = 0; g < PARTIES; g++) {
    const nb = 2 + g % 5, regles = Object.assign({ but: g % 4 === 0 ? 3 : 1 }, VARIANTES[g % VARIANTES.length]), hasard = g % 3 === 2; // une partie sur trois : coups au hasard
    const actions = [], attendu = [];
    const ligne = (r, e) => { const siege = e.n % e.nb, l = { res: r, duree: K.duree([r.evt]), vue: K.vue(e, siege), vue_evt: K.vueEvt(r.evt, siege), spectateur: K.vue(e, null) };
      if (e.gagnant == null) { const c = K.coups(e); Object.assign(l, { possibles: c, robot: K.choisir(e, true), auto: K.choisir(e, false), notes: c.map(x => K.noter(e, x)) }); }
      return l; };
    let o = { nb, regles, paquet: K.paquetEquilibre(rnd, nb, K.regles(regles).main), premier: Math.floor(rnd() * nb), graine: K.tirerGraine(rnd) };
    let r = K.donner(o), e = r.etat; actions.push({ a: "donne", o }); attendu.push(ligne(r, e));
    for (let pas = 0; pas < 6000; pas++) {
      if (e.gagnant != null) {
        vus.manches++; if (e.champion != null) break;
        o = { nb: e.nb, regles: e.regles, paquet: K.paquetEquilibre(rnd, nb, e.regles.main), premier: (e.premier + 1) % e.nb, graine: e.graine, manche: e.manche + 1, scores: e.scores, points: e.points, n: e.n };
        r = K.mancheSuivante(e, o.paquet); e = r.etat; actions.push({ a: "donne", o }); attendu.push(ligne(r, e)); continue;
      }
      // De temps en temps, un coup interdit : il doit être refusé des deux côtés (carte qui n'est pas en main, carte qui ne se pose pas, joker sans famille, passer sans avoir pioché).
      if (pas % 9 === 4) {
        const main = e.mains[e.tour], injouable = main.find(c => !K.jouable(e, c)), absente = Array.from({ length: 108 }, (_, i) => i).find(c => !main.includes(c)), jok = main.find(c => K.valeur(c) >= 13 && K.jouable(e, c));
        const essai = [injouable != null && { a: "jouer", carte: injouable, choix: 0, annonce: true }, { a: "jouer", carte: absente, choix: 0, annonce: true }, jok != null && { a: "jouer", carte: jok, choix: null, annonce: true },
          e.piochee == null && { a: "passer" }, e.piochee != null && { a: "piocher" }].filter(Boolean)[pas % 3] || { a: "jouer", carte: absente, choix: 1, annonce: false };
        actions.push({ a: "refus", essai }); attendu.push({ refus: K.agir(e, essai) === null }); vus.refus++;
      }
      // Et, hors de son tour, un « Contre ! » ou une annonce qui ne sont pas permis (personne à contrer, soi-même, pour un autre).
      if (pas % 11 === 5) {
        const essai = e.oubli != null ? [{ a: "contrer", j: e.oubli }, { a: "annoncer", j: (e.oubli + 1) % e.nb }, { a: "contrer", j: e.nb }][pas % 3] : [{ a: "contrer", j: e.tour }, { a: "annoncer", j: e.tour }, { a: "contrer" }][pas % 3];
        actions.push({ a: "refus", essai }); attendu.push({ refus: K.agir(e, essai) === null }); vus.refus++;
      }
      let a = K.choisir(e, true);
      // Une dernière carte pas annoncée : dans les parties au hasard, l'étourdi se rattrape ou un autre siège le contre.
      if (hasard && e.oubli != null && rnd() < .7) a = rnd() < .5 ? { a: "annoncer", j: e.oubli } : { a: "contrer", j: (e.oubli + 1 + Math.floor(rnd() * (e.nb - 1))) % e.nb };
      else if (hasard) {
        const c = K.coups(e), tirage = rnd();
        if (c.length && tirage < .8) { const carte = c[Math.floor(rnd() * c.length)], v = K.valeur(carte);
          a = { a: "jouer", carte, choix: v >= 13 ? Math.floor(rnd() * 4) : e.regles.sept && v === 7 && e.mains[e.tour].length > 1 ? K.suivant(e, e.tour, 1 + Math.floor(rnd() * (e.nb - 1))) : null, annonce: rnd() < .6 }; }
        else a = { a: e.piochee != null ? "passer" : "piocher" };
      }
      const avant = e; r = K.agir(e, a);
      if (!r) { ecarts++; premier = premier || `partie ${g} : action refusée en JS ${JSON.stringify(a)}`; break; }
      e = r.etat; actions.push(a); attendu.push(ligne(r, e)); actionsTotal++;
      const v = r.evt; vus[v.t]++; if (v.effet) vus[v.effet]++; if (v.oubli) vus.oubli++; if (v.derniere) vus.derniere++; if (v.suite === "encaisse") vus.encaisse++; if (v.bloque) vus.bloque++;
      if (e.defausse.length < avant.defausse.length) vus.remelange++;
    }
    if (e.champion == null) { ecarts++; premier = premier || `partie ${g} : pas finie`; }
    const obtenu = await un("select public._test_cartes($1::jsonb) as r", [JSON.stringify(actions)]), voulu = net(attendu);
    if (obtenu.length !== voulu.length) { ecarts++; premier = premier || `partie ${g} : ${obtenu.length} pas en SQL, ${voulu.length} en JS ; dernier : ${canon(obtenu[obtenu.length - 1]).slice(0, 300)}`; }
    for (let i = 0; i < Math.min(voulu.length, obtenu.length); i++) if (canon(voulu[i]) !== canon(obtenu[i])) { ecarts++;
      if (!premier) { const cles = Object.keys(voulu[i]).filter(k => canon(voulu[i][k]) !== canon(obtenu[i][k])); premier = `partie ${g}, pas ${i}, action ${JSON.stringify(actions[i]).slice(0, 200)} : écart sur ${cles.join(", ")}\n  JS  ${canon(voulu[i][cles[0]]).slice(0, 900)}\n  SQL ${canon(obtenu[i][cles[0]]).slice(0, 900)}`; } break; }
  }
  ok(ecarts === 0, `${PARTIES} parties complètes rejouées (2 à 6 joueurs, toutes les variantes, ${actionsTotal} actions) : états, événements, cartes posables, notes, choix du robot et du pilote automatique, vues et durées identiques en JS et en SQL` + (premier ? "\n" + premier : ""));
  // Manche bloquée (pioche vide, personne ne peut poser) : trop rare pour sortir d'une partie au hasard, on la construit.
  // Alice a 1 et 2 de Soleil (3 points), Bob un 1 de Vague (1 point), le dessus est un 5 de Trèfle : la manche va à Bob.
  { let e = Object.assign({}, K.donner({ nb: 2, regles: { but: 3 }, paquet: K.paquetEquilibre(rnd, 2, 7), premier: 0, graine: 7 }).etat, { mains: [[1, 2], [26]], pioche: [], defausse: [55], famille: 2, tour: 0 });
    const pasA = K.piocher(e), sqlA = await un("select public._dc_agir($1::jsonb, $2::jsonb) as r", [JSON.stringify(e), JSON.stringify({ a: "piocher" })]);
    const pasB = K.piocher(pasA.etat), sqlB = await un("select public._dc_agir($1::jsonb, $2::jsonb) as r", [JSON.stringify(pasA.etat), JSON.stringify({ a: "piocher" })]);
    if (pasB.evt.bloque) vus.bloque++;
    ok(canon(net(pasA)) === canon(sqlA) && canon(net(pasB)) === canon(sqlB) && pasA.evt.tirees === 0 && pasA.etat.tour === 1 && pasB.evt.bloque === true && pasB.etat.gagnant === 1 && canon(pasB.etat.scores) === canon([0, 1]) && canon(pasB.etat.points) === canon([3, 1]),
      "manche bloquée (plus rien à piocher, personne ne peut poser) : elle va à la main la plus légère, pareil des deux côtés", { js: pasB.evt, sql: sqlB && sqlB.evt }); }
  ok(["pose", "pioche", "passe", "blocage", "demi", "plus2", "plus4", "joker", "echange", "ronde", "oubli", "derniere", "annonce", "contre", "encaisse", "remelange", "bloque", "refus"].every(k => vus[k] > 0) && vus.manches > PARTIES,
    "les cas des règles sont bien rencontrés : " + Object.entries(vus).map(([k, n]) => `${k} ${n}`).join(", "));

  // ---------- Un salon ----------
  console.log("Un salon : ce que chaque téléphone reçoit");
  await db.exec("set role anon");
  const f = (nom, ...a) => un(`select public.${nom}(${a.map((_, i) => "$" + (i + 1)).join(",")}) as r`, a);
  const admin = async (q, p) => { await db.exec("reset role"); const r = await db.query(q, p); await db.exec("set role anon"); return r.rows; };
  const J = { A: "appareil-alice", B: "appareil-bob-1", C: "appareil-chloe", D: "appareil-david" };
  let interdit = 0; for (const q of ["select * from public.cartes_salons", "select * from public.cartes_membres", "select * from public.cartes_messages", "select public._dc_paquet(4, 7)", "select public._dc_vue_salon('X', 'Y', 0)", "select public._dc_annuler('X')"]) { try { await db.query(q); } catch (e) { interdit++; } }
  ok(interdit === 6, "avec la clé publique : ni les tables, ni les fonctions internes (paquet, vue, annulation) ne sont accessibles");
  const S = (await f("dc_creer", J.A, "Alice", "Les cousins")).code;
  ok(/^[A-Z0-9]{6}$/.test(S), "Alice crée une table : code de 6 caractères");
  ok((await f("dc_rejoindre", S, J.B, "alice")).raison === "pseudo_pris" && (await f("dc_rejoindre", S, J.B, "Bob")).ok && (await f("dc_rejoindre", S, J.B, "Bob")).deja && (await f("dc_rejoindre", "ZZZZZZ", J.B, "Bob")).raison === "inconnu",
    "Bob rejoint (pseudo déjà pris refusé, code inconnu refusé, rejoindre deux fois ne double rien)");
  ok((await f("dc_lancer", S, J.B, 4, {}, [])).raison === "pas_hote", "seul l'hôte lance la partie");
  const lance = await f("dc_lancer", S, J.A, 4, { cumul: true, main: 5, but: 3, n_importe: "quoi" }, ["Léa", "alice", "Bob"]);
  let vA = await f("dc_etat", S, J.A, 0), vB = await f("dc_etat", S, J.B, 0), vC = await f("dc_etat", S, J.C, 0);
  const brut = (await admin("select etat, sieges from public.cartes_salons where code = $1", [S]))[0];
  ok(lance.ok && lance.numero === 1 && vA.partie.sieges.length === 4 && vA.partie.sieges.filter(x => x.bot).length === 2 && new Set(vA.partie.sieges.map(x => x.pseudo.toLowerCase())).size === 4
    && vA.partie.mon_siege === 0 && vB.partie.mon_siege === 2, "partie à 4 : Alice et Bob face à face, 2 robots aux pseudos tous différents", vA.partie.sieges);
  ok(canon(vA.partie.etat.regles) === canon({ cumul: true, pioche: false, sept: false, annonce: true, main: 5, but: 3 }), "les règles choisies par l'hôte sont remises en forme par le serveur", vA.partie.etat.regles);
  const texteA = JSON.stringify(vA), mainB = brut.etat.mains[2], mainA = brut.etat.mains[0];
  ok(canon(vA.partie.etat.main) === canon(mainA) && canon(vB.partie.etat.main) === canon(mainB) && vC.partie.etat.main === null && canon(vA.partie.etat.nbs) === canon([5, 5, 5, 5]), "chacun reçoit sa main ; un visiteur n'en reçoit aucune");
  ok(!("mains" in vA.partie.etat) && !("graine" in vA.partie.etat) && !("defausse" in vA.partie.etat) && typeof vA.partie.etat.pioche === "number" && !texteA.includes(J.B) && !texteA.includes(J.A)
    && vA.partie.journal.every(v => Object.keys(v.secret).every(k => k === "0")) && vC.partie.journal.every(v => Object.keys(v.secret).length === 0),
    "ni les mains des autres, ni la pioche, ni la graine, ni les identifiants ne sortent du serveur (état et journal)");
  ok(vA.partie.journal.length === 1 && vA.partie.journal[0].t === "donne" && (await f("dc_etat", S, J.A, vA.partie.etat.n)).partie.journal.length === 0, "le journal ne renvoie que les événements que le téléphone n'a pas encore montrés");

  console.log("Jouer : le serveur vérifie tout");
  // Met la table dans une position choisie (mains d'Alice et de Bob, dessus de la défausse), puis donne la main à un siège.
  const poser = async (changes) => admin("update public.cartes_salons set etat = etat || $2::jsonb, agir_le = now() - interval '1 second', tour_le = now() where code = $1", [S, JSON.stringify(changes)]);
  const etatBrut = async () => (await admin("select etat from public.cartes_salons where code = $1", [S]))[0].etat;
  let e0 = await etatBrut();
  // Alice (siège 0) : un 3 de Soleil (3), un 5 de Vague (30), un joker (100). Dessus : 4 de Soleil (4).
  const mains = e0.mains.slice(); const libres = [...e0.pioche, ...e0.defausse, ...mains[0], ...mains[2]].filter(c => ![3, 30, 100, 4, 28, 12].includes(c));
  mains[0] = [3, 30, 100]; mains[2] = [28, 12]; const autres = [...mains[1], ...mains[3], 3, 30, 100, 4, 28, 12];
  await poser({ mains, defausse: [4], pioche: cartes.filter(c => !autres.includes(c)), famille: 0, tour: 0, sens: 1, cumul: 0, piochee: null });
  e0 = await etatBrut();
  ok((await f("dc_jouer", S, J.B, e0.n, { a: "jouer", carte: 28 })).raison === "pas_ton_tour", "Bob ne peut pas jouer pendant le tour d'Alice");
  ok((await f("dc_jouer", S, J.A, e0.n, { a: "jouer", carte: 30 })).raison === "coup" && (await f("dc_jouer", S, J.A, e0.n, { a: "jouer", carte: 28 })).raison === "coup" && (await f("dc_jouer", S, J.A, e0.n, { a: "jouer", carte: 100 })).raison === "coup"
    && (await f("dc_jouer", S, J.A, e0.n, { a: "passer" })).raison === "coup" && (await f("dc_jouer", S, J.A, e0.n, { a: "tricher" })).raison === "coup" && (await f("dc_jouer", S, J.A, e0.n, null)).raison === "coup",
    "refusés : une carte qui ne se pose pas, une carte qu'elle n'a pas, un joker sans famille, passer sans avoir pioché, une action inconnue");
  ok((await f("dc_jouer", S, J.A, e0.n - 1, { a: "jouer", carte: 3 })).raison === "retard", "un téléphone en retard d'un événement ne joue pas");
  const j1 = await f("dc_jouer", S, J.A, e0.n, { a: "jouer", carte: 3 });
  ok(j1.ok && j1.salon.partie.etat.dessus === 3 && canon(j1.salon.partie.etat.main) === canon([30, 100]) && j1.salon.partie.journal.length === 1 && j1.salon.partie.journal[0].t === "pose" && j1.salon.partie.etat.tour === 1,
    "Alice pose son 3 de Soleil : sa main, le dessus de la défausse et le tour changent");
  ok((await f("dc_jouer", S, J.A, e0.n, { a: "jouer", carte: 30 })).ok === false, "le même envoi parti deux fois n'est joué qu'une fois");
  // Alice a 2 cartes : sans annonce, pas de pénalité d'office, mais elle peut être contrée jusqu'au coup suivant.
  e0 = await etatBrut(); await poser({ tour: 0, defausse: [29], famille: 1 }); e0 = await etatBrut();
  const j2 = await f("dc_jouer", S, J.A, e0.n, { a: "jouer", carte: 30, annonce: false });
  ok(j2.ok && j2.salon.partie.journal[0].oubli === true && j2.salon.partie.etat.main.length === 1 && j2.salon.partie.etat.oubli === 0 && j2.salon.partie.etat.tour === 1 && (await f("dc_etat", S, J.B, e0.n)).partie.etat.oubli === 0,
    "avant-dernière carte posée sans « Dernière carte ! » : pas de pénalité d'office, tout le monde voit l'oubli");
  e0 = await etatBrut();
  ok((await f("dc_jouer", S, J.A, e0.n, { a: "contrer" })).raison === "coup" && (await f("dc_jouer", S, J.B, e0.n, { a: "annoncer" })).raison === "coup" && (await f("dc_jouer", S, J.C, e0.n, { a: "contrer" })).raison === "pas_ton_tour"
    && (await f("dc_jouer", S, J.B, e0.n - 1, { a: "contrer" })).raison === "retard" && (await etatBrut()).n === e0.n,
    "on ne se contre pas soi-même, on n'annonce pas pour un autre, un visiteur ne contre pas, un téléphone en retard non plus");
  // Elle le dit après coup, hors de son tour (c'est au robot du siège 1) : plus personne ne peut la contrer.
  const t1 = await f("dc_jouer", S, J.A, e0.n, { a: "annoncer", j: 3 });
  ok(t1.ok && t1.salon.partie.journal[0].t === "annonce" && t1.salon.partie.journal[0].j === 0 && t1.salon.partie.etat.oubli === null && t1.salon.partie.etat.main.length === 1 && t1.salon.partie.etat.tour === 1
    && (await f("dc_jouer", S, J.B, e0.n + 1, { a: "contrer" })).raison === "coup", "« Dernière carte ! » dite après coup, hors de son tour : elle est à l'abri, le tour ne change pas");
  // Même oubli, mais Bob (siège 2) dit « Contre ! » le premier. Le siège vient du serveur : celui de la demande (0, Alice) est ignoré.
  await poser({ oubli: 0 }); e0 = await etatBrut();
  const c1 = await f("dc_jouer", S, J.B, e0.n, { a: "contrer", j: 0 }), ev1 = c1.salon.partie.journal[0];
  ok(c1.ok && ev1.t === "contre" && ev1.j === 2 && ev1.cible === 0 && ev1.tirees === 2 && c1.salon.partie.etat.nbs[0] === 3 && c1.salon.partie.etat.oubli === null && c1.salon.partie.etat.tour === 1 && Object.keys(ev1.secret).length === 0
    && (await f("dc_etat", S, J.A, e0.n)).partie.etat.main.length === 3 && (await f("dc_jouer", S, J.B, e0.n + 1, { a: "contrer" })).raison === "coup" && (await f("dc_jouer", S, J.A, e0.n + 1, { a: "annoncer" })).raison === "coup",
    "« Contre ! » de Bob, hors de son tour : Alice pioche 2 cartes (qu'elle seule voit), une seule fois, et le tour ne change pas");
  e0 = await etatBrut(); const m2 = e0.mains.slice(); const rendues = m2[0].filter(c => c !== 100); m2[0] = [100, 5];
  await poser({ mains: m2, pioche: e0.pioche.filter(c => c !== 5).concat(rendues), tour: 0, defausse: [4], famille: 0 }); e0 = await etatBrut();
  const j3 = await f("dc_jouer", S, J.A, e0.n, { a: "jouer", carte: 5, annonce: true });
  ok(j3.ok && j3.salon.partie.journal[0].derniere === true && j3.salon.partie.etat.main.length === 1, "avec l'annonce : pas de pénalité, tout le monde voit « Dernière carte ! »");
  // Variante « cumul » : Bob reçoit un +2, renchérit avec le sien ; le suivant encaisse 4 cartes.
  e0 = await etatBrut(); const m3 = e0.mains.slice(); m3[2] = [23, 28]; m3[3] = [51, 52, 53, 54, 55, 56, 57];   // le robot d'après n'a que des chiffres
  await poser({ mains: m3, pioche: e0.pioche.filter(c => c !== 23 && c !== 28), tour: 2, defausse: [48], famille: 1, cumul: 2 }); e0 = await etatBrut();
  ok((await f("dc_jouer", S, J.B, e0.n, { a: "jouer", carte: 28 })).raison === "coup", "avec des cartes à piocher en attente, on ne peut que renchérir ou piocher");
  const j4 = await f("dc_jouer", S, J.B, e0.n, { a: "jouer", carte: 23, annonce: true });
  ok(j4.ok && j4.salon.partie.etat.cumul === 4 && j4.salon.partie.etat.tour === 3, "variante « cumul » : Bob pose un +2 sur le +2, le total passe à 4 pour le suivant");

  console.log("Robots, temps, manches");
  const avancer = async () => { await admin("update public.cartes_salons set agir_le = now() - interval '1 second', suite_le = case when suite_le is not null then now() - interval '1 second' end where code = $1", [S]); return f("dc_etat", S, J.A, 0); };
  let v = await avancer(); const subi = v.partie.etat;
  ok(subi.nbs[3] === 11 && subi.cumul === 0 && subi.tour === 0, "le robot suivant, qui n'a pas de +2, pioche les 4 cartes et passe son tour", subi.nbs);
  // Le serveur attend la fin des animations avant de faire jouer un robot.
  const fige = await f("dc_etat", S, J.B, 0); await new Promise(r => setTimeout(r, 30)); const fige2 = await f("dc_etat", S, J.B, 0);
  ok(fige.partie.etat.n === fige2.partie.etat.n, "un robot ne joue pas tant que les téléphones montrent le coup précédent");
  const limite = (await admin("select extract(epoch from tour_le + interval '30 seconds' - now()) as s, extract(epoch from agir_le - tour_le) * 1000 as souffle from public.cartes_salons where code = $1", [S]))[0];
  ok(limite.s > 29 && limite.s < 40 && Math.round(limite.souffle) === K.RYTHME.souffle, "30 secondes par tour, comptées après les animations ; un robot attend " + K.RYTHME.souffle + " ms de plus");
  // Alice n'a pas annoncé et c'est au robot du siège 1 : il la contre (graine choisie pour), puis joue, dans la foulée.
  e0 = await etatBrut(); const grC = e0.graine + Array.from({ length: 40 }, (_, i) => i).find(i => K.robotContre({ graine: e0.graine + i, n: e0.n }));
  await poser({ tour: 1, oubli: 0, graine: grC, cumul: 0, piochee: null });
  const vr = await f("dc_etat", S, J.A, e0.n), jr = vr.partie.journal;
  ok(jr.length >= 2 && jr[0].t === "contre" && jr[0].j === 1 && jr[0].cible === 0 && jr[0].tirees === 2 && jr[1].j === 1 && jr[1].t !== "contre" && vr.partie.etat.oubli === null && vr.partie.etat.nbs[0] === e0.mains[0].length + 2,
    "un robot dont le tour arrive dit « Contre ! » au joueur qui n'a pas annoncé, puis joue son coup", jr.map(x => x.t));
  // Le temps laissé pour parler : après une avant-dernière carte posée sans annonce, le robot suivant attend 2,6 s de plus.
  ok((await admin("select public._dc_duree($1::jsonb) as r", [JSON.stringify([{ t: "pose", effet: null, oubli: true }])]))[0].r === K.RYTHME.pose + K.RYTHME.oubli && K.RYTHME.oubli === 2600, "une dernière carte pas annoncée laisse 2,6 secondes pour parler avant qu'un robot ne joue");
  // Joueur présent mais lent : au 2e retard, pilote automatique. Tout le monde en automatique jusqu'à la fin de la manche.
  await admin("update public.cartes_salons set etat = jsonb_set(etat, '{tour}', '0'), agir_le = now() - interval '1 second', tour_le = now() - interval '31 seconds' where code = $1", [S]);
  v = await f("dc_etat", S, J.B, 0);
  ok((await admin("select retards, auto from public.cartes_membres where salon = $1 and joueur = $2", [S, J.A]))[0].retards === 1, "Alice laisse passer ses 30 secondes : le serveur joue pour elle");
  await admin("update public.cartes_salons set etat = jsonb_set(etat, '{tour}', '0'), agir_le = now() - interval '1 second', tour_le = now() - interval '31 seconds' where code = $1 and etat ->> 'gagnant' is null", [S]);
  v = await f("dc_etat", S, J.B, 0);
  const autoA = (await admin("select retards, auto from public.cartes_membres where salon = $1 and joueur = $2", [S, J.A]))[0];
  ok(autoA.auto === true || v.partie.etat.gagnant !== null, "au 2e retard de suite, elle passe en pilote automatique");
  ok((await f("dc_reprendre", S, J.A)).ok && (await admin("select auto from public.cartes_membres where salon = $1 and joueur = $2", [S, J.A]))[0].auto === false, "« Reprendre la main » l'en sort");
  await f("dc_quitter", S, J.A); await f("dc_quitter", S, J.B);
  ok((await admin("select count(*)::int as n from public.cartes_membres where salon = $1 and auto", [S]))[0].n === 2, "quitter en cours de partie : le serveur joue à la place du joueur, qui reste dans le salon");
  let manchesVues = new Set([(await etatBrut()).manche]), tours = 0;
  for (; tours < 4000; tours++) { v = await avancer(); const x = v.partie; manchesVues.add(x.etat.manche); if (x.finie) break; }
  const fin = v.partie.etat, finBrut = await etatBrut();
  ok(v.partie.finie && fin.champion !== null && fin.scores[fin.champion] === 3 && fin.scores.reduce((a, b) => a + b, 0) === fin.manche && manchesVues.size === fin.manche,
    `la partie va au bout toute seule : ${fin.manche} manches, le premier à 3 manches gagne`, { scores: fin.scores, champion: fin.champion, manche: fin.manche, vues: [...manchesVues], finie: v.partie.finie, tours });
  ok(K.etatValide(Object.assign({}, finBrut, { graine: Number(finBrut.graine) })), "l'état final est cohérent : 108 cartes, chacune à un seul endroit");
  const compte = await admin("select pseudo, parties, victoires, manches, auto from public.cartes_membres where salon = $1 order by pseudo", [S]);
  const gagnantHumain = v.partie.sieges[fin.champion].bot ? null : v.partie.sieges[fin.champion].pseudo;
  ok(compte.every(m => m.parties === 1 && !m.auto && m.victoires === (m.pseudo === gagnantHumain ? 1 : 0)) && compte[0].manches === fin.scores[0] && compte[1].manches === fin.scores[2], "compteurs du salon : une partie chacun, la victoire au gagnant, les manches gagnées", compte);
  ok((await f("dc_jouer", S, J.A, fin.n, { a: "piocher" })).raison === "pas_de_partie", "partie finie : plus aucun coup");
  const relance = await f("dc_lancer", S, J.A, 2, { but: 1 }, []);
  v = await f("dc_etat", S, J.A, 0);
  ok(relance.numero === 2 && v.partie.sieges.length === 2 && v.partie.sieges.every(x => !x.bot) && v.partie.etat.manche === 1 && canon(v.partie.etat.scores) === canon([0, 0]) && v.partie.etat.main.length === 7, "l'hôte relance : à deux, sans robot, 7 cartes chacun, scores à zéro");
  ok((await f("dc_lancer", S, J.A, 2, {}, [])).raison === "en_cours" && (await f("dc_supprimer", S, J.B)).raison === "pas_hote" && (await f("dc_supprimer", S, J.A)).ok && (await f("dc_etat", S, J.A, 0)).partie === null,
    "une partie en cours ne se relance pas ; l'hôte peut la supprimer");
  await f("dc_lancer", S, J.A, 3, { but: 1 }, ["Zoé"]);
  await admin("update public.cartes_salons set tour_le = now() - interval '25 hours' where code = $1", [S]);
  ok((await f("dc_etat", S, J.A, 0)).partie === null && (await admin("select annulees from public.cartes_salons where code = $1", [S]))[0].annulees === 2, "24 heures sans aucun coup : la partie est abandonnée");

  console.log("Discussion, réactions");
  ok((await f("dc_dire", S, J.C, "coucou")).raison === "pas_membre" && (await f("dc_messages", S, J.C, 0)).raison === "pas_membre", "seuls les joueurs du salon écrivent et lisent");
  const d1 = await f("dc_dire", S, J.A, "  Bien joué\n Bob, espèce de CONNARD 😂 ");
  const lus = await f("dc_messages", S, J.B, 0);
  ok(d1.ok && lus.messages.length === 1 && lus.messages[0].texte === "Bien joué Bob, espèce de ******* 😂" && lus.messages[0].pseudo === "Alice" && lus.messages[0].moi === false && (await f("dc_etat", S, J.B, 0)).tchat === d1.id,
    "le message arrive aux autres, insultes masquées par le serveur : " + lus.messages[0].texte);
  ok((await f("dc_dire", S, J.A, "encore")).raison === "trop_vite" && (await f("dc_dire", S, J.B, "   ")).raison === "vide", "un message par seconde ; pas de message vide");
  await f("dc_lancer", S, J.A, 2, { but: 1 }, []);
  ok((await f("dc_reagir", S, J.B, 3)).ok && (await f("dc_reagir", S, J.B, 9)).ok === false && (await f("dc_etat", S, J.A, 0)).partie.sieges[1].reaction.e === 3, "une réaction (un numéro de 1 à 6) s'affiche chez l'autre joueur");

  console.log("Amis, conversations, blocage");
  const code = {}; for (const [k, n] of [["A", "Alice"], ["B", "Bob"], ["D", "David"]]) code[k] = (await f("am_profil", J[k], n)).code;
  for (const [x, y] of [["A", "D"]]) { await f("am_ajouter", J[x], code[y]); await f("am_ajouter", J[y], code[x]); }
  const pouls = (k) => f("am_pouls", J[k], "amis", true), lien = async (k, n) => (await pouls(k)).amis.find(x => x.pseudo === n).lien;
  const dem = await f("am_demander", J.A, S, "Bob");
  ok(dem.ok && dem.amis === false && (await f("am_demander", J.B, S, "Alice")).amis === true, "« + Ami » depuis la table de cartes : demande, puis acceptation croisée");
  ok((await f("am_inviter", J.A, [await lien("A", "David")], "cartes", S)).envoyees === 1 && (await pouls("D")).invitations.some(i => i.jeu === "cartes" && i.code === S), "Alice invite David à sa table : il reçoit l'invitation");
  ok((await f("am_inviter", J.D, [await lien("D", "Alice")], "cartes", S)).raison === "salon", "on n'invite que dans un salon dont on est membre");
  await f("dc_rejoindre", S, J.D, "David");
  ok((await f("dc_etat", S, J.D, 0)).membre && !(await pouls("D")).invitations.some(i => i.code === S), "David rejoint : l'invitation disparaît");
  const duo = (await f("m_ouvrir", J.A, [await lien("A", "David")], "")).id;
  const carte = await f("m_partie", J.A, duo, "cartes", S);
  const fil = await f("m_messages", J.D, duo, null, null);
  const msg = fil.messages.find(x => x.genre === "partie");
  ok(carte.ok && msg && msg.jeu === "cartes" && msg.salon.nb === 3 && msg.salon.max === 6 && msg.salon.membre === true, "la table posée dans une conversation : carte avec le nombre de joueurs", msg && msg.salon);
  const bilan = (await admin("select public._conv_bilan('cartes', $1) as r", [S]))[0].r;
  ok(bilan.n === 1 && bilan.scores.length === 2, "bilan pour la conversation : 1 partie finie (les abandonnées et celle en cours ne comptent pas)", bilan);
  const sig = await f("am_signaler", J.B, { salon: S, pseudo: "Alice", jeu: "cartes" }, "insultes", false);
  const signal = (await admin("select pseudo, salon, messages from public.signalements order by id desc limit 1"))[0];
  ok(sig.ok && signal.pseudo === "Alice" && signal.salon === S && signal.messages.length === 1 && /\*{7}/.test(signal.messages[0]), "signaler un joueur de la table : ses derniers messages (déjà masqués) sont joints");
  ok((await f("am_signaler", J.B, { salon: S, pseudo: "Alice" }, "insultes", false)).raison === "inconnu", "sans préciser le jeu, le salon est cherché aux petits chevaux : inconnu");
  await f("am_bloquer", J.A, { salon: S, pseudo: "David", jeu: "cartes" });
  ok(!(await f("dc_etat", S, J.A, 0)).membres.some(m => m.pseudo === "David") && (await f("dc_rejoindre", S, J.D, "Dav")).raison === "refuse", "l'hôte bloque David : il sort de la table et n'y rentre plus");
  const ch = (await f("c_creer", J.A, "Alice", "")).code; await f("c_rejoindre", ch, J.B, "Bob");
  ok((await f("am_demander", J.A, ch, "Bob")).ok && (await f("am_inviter", J.A, [await lien("A", "Bob")], "chevaux", ch)).envoyees === 1 && (await f("am_signaler", J.A, { salon: ch, pseudo: "Bob" }, "autre", false)).ok,
    "les petits chevaux marchent comme avant (demande d'ami, invitation, signalement)");

  console.log(`\n${total - echecs}/${total} vérifications réussies`);
  process.exit(echecs ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
