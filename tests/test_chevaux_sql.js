// Les règles des PETITS CHEVAUX existent deux fois : chevaux.js (navigateur, partie rapide) et les fonctions SQL _ch_*
// (serveur, salons). Ce test rejoue les mêmes parties dans les deux moteurs, avec les mêmes dés, et exige les mêmes
// états, les mêmes événements, les mêmes coups possibles et le même choix du robot, à chaque coup.
// Il lui faut un Postgres en mémoire : npm install --no-save @electric-sql/pglite (dans tests/ ou via NODE_PATH),
// puis : node tests/test_chevaux_sql.js   (PARTIES=400 pour en rejouer davantage)
const fs = require("fs"), path = require("path"), vm = require("vm");
const RACINE = path.join(__dirname, "..");
let echecs = 0, total = 0;
const ok = (c, m) => { total++; console.log((c ? "  OK   " : "  ÉCHEC ") + m); if (!c) echecs++; };

const window = {};
vm.runInContext(fs.readFileSync(path.join(RACINE, "chevaux.js"), "utf8"), vm.createContext({ window, localStorage: { getItem: () => null, setItem() {} }, console }));
const C = window.QuotidienChevaux;
let graine = 20261221;
const rnd = () => (graine = (graine * 1664525 + 1013904223) >>> 0) / 4294967296;
const canon = (v) => Array.isArray(v) ? "[" + v.map(canon).join(",") + "]" : v && typeof v === "object" ? "{" + Object.keys(v).sort().map(k => JSON.stringify(k) + ":" + canon(v[k])).join(",") + "}" : JSON.stringify(v);

(async () => {
  let PGlite;
  try { ({ PGlite } = require("@electric-sql/pglite")); }
  catch (e) { console.log("Postgres en mémoire absent : npm install --no-save @electric-sql/pglite (dans tests/), puis relancer."); process.exit(2); }
  const db = new PGlite();
  await db.exec("create role anon; create role authenticated;");
  const sql = fs.readFileSync(path.join(RACINE, "sql", "2026-12-21_amis_petits_chevaux.sql"), "utf8");
  await db.exec(sql);
  await db.exec(sql);
  ok(true, "le fichier SQL s'installe, et se rejoue tel quel");

  // Rejoue une partie côté SQL : à chaque dé, l'état et l'événement du lancer ; puis, s'il y a un choix, les coups
  // sans doublon, le choix du robot, un coup interdit (doit être refusé), et le coup demandé.
  await db.exec(`create or replace function public._test_rejouer(e jsonb, des int[], choix int[]) returns jsonb language plpgsql as $$
    declare r jsonb; sortie jsonb := '[]'::jsonb; i int; interdit int; ligne jsonb;
    begin
      for i in 1 .. cardinality(des) loop
        r := public._ch_lancer(e, des[i]); e := r -> 'etat';
        ligne := jsonb_build_object('lancer', r);
        if r -> 'evt' ->> 'suite' = 'choix' then
          select min(g) into interdit from generate_series(0, (e ->> 'nb')::int - 1) g where not (g = any(public._ch_coups(e, (e ->> 'de')::int)));
          ligne := ligne || jsonb_build_object('distincts', to_jsonb(public._ch_distincts(e, (e ->> 'de')::int)), 'robot', public._ch_choisir(e),
            'refus', interdit is null or public._ch_jouer(e, interdit) is null,
            'notes', (select jsonb_agg(public._ch_noter(e, g) order by g) from generate_series(0, (e ->> 'nb')::int - 1) g));
          r := public._ch_jouer(e, choix[i]); e := r -> 'etat';
          ligne := ligne || jsonb_build_object('coup', r);
        end if;
        sortie := sortie || jsonb_build_array(ligne);
      end loop;
      return sortie;
    end $$;`);

  const PARTIES = Number(process.env.PARTIES || 120);
  let coupsJoues = 0, prises = 0, troisSix = 0, passes = 0, ecarts = 0, premier = null;
  for (let g = 0; g < PARTIES; g++) {
    const joueurs = 2 + (g % 3), nb = g % 2 ? 4 : 2, hasard = g % 4 === 3; // une partie sur quatre : coups au hasard, pas ceux du robot
    const depart = C.creer({ joueurs, nb, premier: g % joueurs });
    let e = depart; const des = [], choix = [], attendu = [];
    while (e.gagnant == null && des.length < 3000) {
      const de = C.tirerDe(rnd), r = C.lancer(e, de), ligne = { lancer: r };
      e = r.etat; des.push(de);
      if (r.evt.suite === "trois_six") troisSix++; if (r.evt.suite === "passe") passes++;
      if (r.evt.suite === "choix") {
        const possibles = C.coups(e, e.de), pion = hasard ? possibles[Math.floor(rnd() * possibles.length)] : C.choisir(e);
        const interdit = Array.from({ length: nb }, (_, i) => i).find(i => !possibles.includes(i));
        ligne.distincts = C.coupsDistincts(e, e.de); ligne.robot = C.choisir(e); ligne.refus = interdit === undefined || C.jouer(e, interdit) === null;
        ligne.notes = Array.from({ length: nb }, (_, i) => C.noter(e, i));
        const c = C.jouer(e, pion); ligne.coup = c; e = c.etat; choix.push(pion); coupsJoues++; prises += c.evt.prises.length;
      } else choix.push(-1);
      attendu.push(ligne);
    }
    const res = await db.query("select public._test_rejouer($1::jsonb, $2::int[], $3::int[]) as r", [JSON.stringify(depart), des, choix]);
    const obtenu = res.rows[0].r;
    for (let i = 0; i < attendu.length; i++) if (canon(attendu[i]) !== canon(obtenu[i])) { ecarts++; if (!premier) premier = `partie ${g}, lancer ${i} :\n  JS  ${canon(attendu[i])}\n  SQL ${canon(obtenu[i])}`; break; }
    if (obtenu.length !== attendu.length) ecarts++;
    if (e.gagnant == null) ecarts++;
  }
  ok(ecarts === 0, `${PARTIES} parties complètes rejouées (2 à 4 joueurs, 2 ou 4 chevaux) : états, événements, coups possibles, notes et choix du robot identiques en JS et en SQL` + (premier ? "\n" + premier : ""));
  ok(coupsJoues > 5000 && prises > 100 && troisSix > 5 && passes > 500, `les cas des règles sont bien rencontrés : ${coupsJoues} coups, ${prises} prises, ${passes} tours passés, ${troisSix} fois trois 6 de suite`);

  console.log(`\n${total - echecs}/${total} vérifications réussies`);
  await db.close();
  process.exit(echecs ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
