// Les règles des PETITS CHEVAUX existent deux fois : chevaux.js (navigateur, partie rapide) et les fonctions SQL _ch_*
// (serveur, salons). Ce test rejoue les mêmes parties dans les deux moteurs, avec les mêmes dés, et exige les mêmes
// états, les mêmes événements, les mêmes coups possibles et le même choix du robot, à chaque coup.
// Il vérifie aussi la discussion des salons : même filtre des insultes en JS (tests/tchat_filtre.js) et en SQL, envoi,
// lecture, débit, ménage et droits.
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
  const sql = fs.readFileSync(path.join(RACINE, "sql", "2026-12-21_amis_petits_chevaux.sql"), "utf8")
    + "\n" + fs.readFileSync(path.join(RACINE, "sql", "2026-12-22_conversations.sql"), "utf8")
    + "\n" + fs.readFileSync(path.join(RACINE, "sql", "2026-12-22_parties_abandonnees.sql"), "utf8");   // am_pouls et am_signaler lisent aussi les conversations
  await db.exec(sql);
  await db.exec(sql);
  ok(true, "les fichiers SQL (amis et petits chevaux, conversations) s'installent, et se rejouent tels quels");

  // Rejoue une partie côté SQL : à chaque dé, l'état et l'événement du lancer ; puis, s'il y a un choix, les coups
  // possibles, le choix du robot, un coup interdit (doit être refusé), et le coup demandé.
  await db.exec(`create or replace function public._test_rejouer(e jsonb, des int[], choix int[]) returns jsonb language plpgsql as $$
    declare r jsonb; sortie jsonb := '[]'::jsonb; i int; interdit int; ligne jsonb;
    begin
      for i in 1 .. cardinality(des) loop
        r := public._ch_lancer(e, des[i]); e := r -> 'etat';
        ligne := jsonb_build_object('lancer', r);
        if r -> 'evt' ->> 'suite' = 'choix' then
          select min(g) into interdit from generate_series(0, (e ->> 'nb')::int - 1) g where not (g = any(public._ch_coups(e, (e ->> 'de')::int)));
          ligne := ligne || jsonb_build_object('possibles', to_jsonb(public._ch_coups(e, (e ->> 'de')::int)), 'robot', public._ch_choisir(e),
            'refus', interdit is null or public._ch_jouer(e, interdit) is null,
            'notes', (select jsonb_agg(public._ch_noter(e, g) order by g) from generate_series(0, (e ->> 'nb')::int - 1) g));
          r := public._ch_jouer(e, choix[i]); e := r -> 'etat';
          ligne := ligne || jsonb_build_object('coup', r);
        end if;
        ligne := ligne || jsonb_build_object('duree', public._ch_duree(jsonb_build_array(ligne -> 'lancer' -> 'evt') || case when ligne ? 'coup' then jsonb_build_array(ligne -> 'coup' -> 'evt') else '[]'::jsonb end));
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
        ligne.possibles = possibles; ligne.robot = C.choisir(e); ligne.refus = interdit === undefined || C.jouer(e, interdit) === null;
        ligne.notes = Array.from({ length: nb }, (_, i) => C.noter(e, i));
        const c = C.jouer(e, pion); ligne.coup = c; e = c.etat; choix.push(pion); coupsJoues++; prises += c.evt.prises.length;
      } else choix.push(-1);
      ligne.duree = C.duree([ligne.lancer.evt].concat(ligne.coup ? [ligne.coup.evt] : []));
      attendu.push(ligne);
    }
    const res = await db.query("select public._test_rejouer($1::jsonb, $2::int[], $3::int[]) as r", [JSON.stringify(depart), des, choix]);
    const obtenu = res.rows[0].r;
    for (let i = 0; i < attendu.length; i++) if (canon(attendu[i]) !== canon(obtenu[i])) { ecarts++; if (!premier) premier = `partie ${g}, lancer ${i} :\n  JS  ${canon(attendu[i])}\n  SQL ${canon(obtenu[i])}`; break; }
    if (obtenu.length !== attendu.length) ecarts++;
    if (e.gagnant == null) ecarts++;
  }
  ok(ecarts === 0, `${PARTIES} parties complètes rejouées (2 à 4 joueurs, 2 ou 4 chevaux) : états, événements, coups possibles, notes et choix du robot, durée à l'écran identiques en JS et en SQL` + (premier ? "\n" + premier : ""));
  ok(coupsJoues > 5000 && prises > 100 && troisSix > 5 && passes > 500, `les cas des règles sont bien rencontrés : ${coupsJoues} coups, ${prises} prises, ${passes} tours passés, ${troisSix} fois trois 6 de suite`);

  // ---------- Partie en salon : le joueur choisit son cheval dès que plusieurs peuvent bouger, le chrono attend la fin de l'animation ----------
  const fait = async (q, params) => (await db.query(q, params)).rows[0].r;
  const cj = (await fait("select public.c_creer('appareil-alice-1', 'Alice', '') as r")).code;
  await fait("select public.c_rejoindre($1, 'appareil-bob-22', 'Bob') as r", [cj]);
  await fait("select public.c_lancer($1, 'appareil-alice-1', 2, 2, '[]'::jsonb) as r", [cj]);
  const vus = {}; let choisi = true, delais = true;
  for (let k = 0; k < 80; k++) {
    await db.query(`update public.chevaux_salons set etat = etat || '{"tour":0,"de":null,"six":0,"pions":[[-1,-1],[-1,-1]]}'::jsonb where code = $1`, [cj]);
    const { salon } = await fait("select public.c_de($1, 'appareil-alice-1') as r", [cj]), x = salon.partie, evt = x.journal[x.journal.length - 1];
    vus[evt.de] = true;
    if (evt.t !== "de" || (evt.suite === "choix") !== [1, 6].includes(evt.de) || x.etat.pions[0].join() !== "-1,-1" || (evt.suite === "choix" && (x.etat.de !== evt.de || x.etat.tour !== 0))) choisi = false;
    const ecart = Date.parse(x.limite_le) - Date.parse(salon.maintenant) - 30000; if (Math.abs(ecart - C.duree([evt])) > 2) delais = false;
  }
  ok(Object.keys(vus).length === 6 && choisi, "en salon, 80 lancers avec tous les chevaux à l'écurie : un 1 ou un 6 laisse le joueur choisir (rien n'est joué à sa place), le reste passe le tour");
  ok(delais, "les 30 secondes du joueur suivant ne démarrent qu'une fois le dé et le cheval montrés à l'écran");
  await db.query(`update public.chevaux_salons set etat = etat || '{"tour":0,"de":1,"six":0,"pions":[[-1,-1],[-1,-1]]}'::jsonb where code = $1`, [cj]);
  const coup = await fait("select public.c_coup($1, 'appareil-alice-1', 1) as r", [cj]);
  ok(coup.ok && coup.salon.partie.etat.pions[0].join() === "-1,0" && coup.salon.partie.etat.tour === 1, "avec un 1, Alice sort son 2e cheval ; la main passe à Bob");
  let seul = 0, ouvert = 0, faux = 0;   // un cheval en piste, un à l'écurie : seul le 1 et le 6 laissent un choix
  for (let k = 0; k < 60; k++) {
    await db.query(`update public.chevaux_salons set etat = etat || '{"tour":0,"de":null,"six":0,"pions":[[-1,10],[-1,-1]]}'::jsonb where code = $1`, [cj]);
    const { salon } = await fait("select public.c_de($1, 'appareil-alice-1') as r", [cj]), x = salon.partie, [a, b] = x.journal.slice(-2), chrono = Date.parse(x.limite_le) - Date.parse(salon.maintenant) - 30000;
    if (b.t === "de" && [1, 6].includes(b.de) && x.etat.pions[0].join() === "-1,10" && x.etat.de === b.de) ouvert++;
    else if (b.t === "coup" && ![1, 6].includes(b.de) && b.pion === 1 && x.etat.pions[0].join() === "-1," + (10 + b.de) && x.etat.tour === 1 && Math.abs(chrono - C.duree([a, b])) <= 2) seul++;
    else faux++;
  }
  ok(faux === 0 && seul > 0 && ouvert > 0, `un seul cheval peut bouger : il avance d'office (${seul} fois) ; deux possibles : le joueur choisit (${ouvert} fois)`);
  await db.query("delete from public.chevaux_salons where code = $1", [cj]);

  // ---------- Discussion du salon : même filtre des insultes en JS (serveur de test) et en SQL, puis c_dire / c_messages ----------
  const F = require("./tchat_filtre.js");
  const phrases = ["Quel connard ce dé", "CONNARDS !", "coooonnnard", "c0n", "$alope", "Pétasse", "ÉNCULÉ", "Enculés", "merdeeee", "ntm fdp tg", "putain", "fils de pute 😂 pd",
    "ta gueule", "TA   GUEULE !!", "taaa gueule", "sale arabe", "une salle arabe", "ta mère va bien ?", "p.u.t.e", "c o n", "s a l o p e s !", "p  u  t  e", "a b c", "t g", "il y a à boire",
    "le concours, la dispute, le calcul du député", "un cône", "j'ai fait 507 puis 3 six", "habite", "bien joué 👏", "le cul de la bouteille", "des cons, des idiotes et des crétins",
    "🔥🔥 batard 🔥", "œuf", "ça va ? ok", "", "   ", "***", "Ñoño", "straße", "привет", "con con con", "trop con.", "(merde)", "nique-toi", "N1QUE", "b1te", "sal0pe", "pd?", "le pdg",
    "bravo les minus", "tu rates tout", "une tare", "à 1 près", "8===D", "connnard et connnasse", "puuuuute", "salopard,enfoiré;ordure", "zzz", "aaa", "essss"];
  for (const m of F.MOTS) phrases.push(m, m.toUpperCase() + "S", "x" + m, m + "y", m.split("").join("."));
  for (const m of F.PAIRES) phrases.push(m, m.toUpperCase() + " !", m.replace(" ", "  "), "x" + m);
  ok([...F.MOTS].every(m => /^[a-z]+$/.test(m)) && [...F.PAIRES].every(m => /^[a-z]+ [a-z]+$/.test(m) && F.masquer(m) === m.replace(/[a-z]/g, "*")),
    `la liste est bien formée (${F.MOTS.size} mots, ${F.PAIRES.size} expressions en deux mots) et chaque expression est masquée : ` + F.masquer("Sale Chinois, ta gueule"));
  const res = await db.query("select t.o::int as o, public._tchat_masquer(t.v) as m from unnest($1::text[]) with ordinality as t(v, o) order by t.o", [phrases]);
  const ecartsFiltre = phrases.map((p, i) => [p, F.masquer(p), res.rows[i].m]).filter(x => x[1] !== x[2]);
  ok(ecartsFiltre.length === 0, `filtre des insultes : ${phrases.length} messages masqués à l'identique en JS et en SQL` + (ecartsFiltre.length ? "\n  " + JSON.stringify(ecartsFiltre.slice(0, 5)) : ""));
  ok([...F.MOTS].every(m => /^\*+$/.test(F.masquer(m)) && /^\*+$/.test(F.masquer(m.toUpperCase() + "S")) && (m.length < 3 || /^\*+$/.test(F.masquer(m.split("").join("."))))),
    `chacun des ${F.MOTS.size} mots de la liste est masqué en entier : tel quel, en majuscules au pluriel, et lettres détachées (à partir de 3 lettres)`);
  ok([...F.MOTS].every(m => F.MOTS.has("x" + m) || F.masquer("x" + m) === "x" + m) && F.masquer("le concours, la dispute, le calcul du député") === "le concours, la dispute, le calcul du député",
    "un mot qui contient une insulte sans en être une n'est pas touché (concours, dispute, calcul, député)");
  ok(F.masquer("Quel connard 😂 !") === "Quel ******* 😂 !" && F.masquer("ta gueule") === "** ******" && F.masquer("ta mère va bien ?") === "ta mère va bien ?",
    "le message garde sa longueur, sa ponctuation et ses emojis ; « ta gueule » est masqué, « ta mère va bien ? » ne l'est pas");

  const un = async (q, params) => (await db.query(q, params)).rows[0].r;
  const code = (await un("select public.c_creer('appareil-alice-1', 'Alice', '') as r")).code;
  await un("select public.c_rejoindre($1, 'appareil-bob-22', 'Bob') as r", [code]);
  ok((await un("select public.c_etat($1, 'appareil-alice-1') as r", [code])).tchat === 0, "salon neuf : aucun message annoncé");
  const d1 = await un("select public.c_dire($1, 'appareil-alice-1', $2) as r", [code, "  Salut\n\tBob,   espèce de CONNARD 😂  "]);
  ok(d1.ok === true && d1.id > 0, "un joueur du salon écrit un message");
  const vu = await un("select public.c_etat($1, 'appareil-bob-22') as r", [code]);
  ok(vu.tchat === d1.id, "l'autre téléphone apprend par l'état du salon qu'il y a un nouveau message");
  const lu = await un("select public.c_messages($1, 'appareil-bob-22', 0) as r", [code]);
  ok(lu.ok && lu.messages.length === 1 && lu.messages[0].texte === "Salut Bob, espèce de ******* 😂" && lu.messages[0].pseudo === "Alice" && lu.messages[0].moi === false,
    "il le lit : espaces remis en ordre, insulte en étoiles, pseudo de l'auteur : " + JSON.stringify(lu.messages[0] && lu.messages[0].texte));
  ok(!JSON.stringify(lu).includes("appareil-"), "aucun identifiant d'appareil dans la discussion");
  ok((await db.query("select texte from public.chevaux_messages")).rows.every(x => !/connard/i.test(x.texte)), "le texte d'origine n'est gardé nulle part : la base ne contient que la version masquée");
  ok((await un("select public.c_dire($1, 'appareil-alice-1', 'encore') as r", [code])).raison === "trop_vite", "deux messages dans la même seconde : le second est refusé");
  ok((await un("select public.c_dire($1, 'appareil-bob-22', '   ') as r", [code])).raison === "vide", "message vide refusé");
  ok((await un("select public.c_dire($1, 'appareil-inconnu', 'coucou') as r", [code])).raison === "pas_membre" && (await un("select public.c_messages($1, 'appareil-inconnu', 0) as r", [code])).raison === "pas_membre"
    && (await un("select public.c_etat($1, 'appareil-inconnu') as r", [code])).tchat === 0, "quelqu'un qui n'est pas dans le salon ne peut ni écrire, ni lire, ni savoir s'il y a des messages");
  const long = await un("select public.c_dire($1, 'appareil-bob-22', $2) as r", [code, "é".repeat(300)]);
  const apres = await un("select public.c_messages($1, 'appareil-alice-1', $2) as r", [code, d1.id]);
  ok(long.ok && apres.messages.length === 1 && Array.from(apres.messages[0].texte).length === 140 && apres.messages[0].moi === false, "message coupé à 140 caractères ; « après tel message » ne renvoie que les nouveaux");
  // Débit : 10 messages par demi-minute (les dates sont reculées pour ne pas attendre), puis ménage au-delà de 60 messages.
  await db.exec("update public.chevaux_messages set cree_le = cree_le - interval '2 seconds'");
  let acceptes = 0, raison = null;
  for (let i = 0; i < 12; i++) { const r = await un("select public.c_dire($1, 'appareil-alice-1', $2) as r", [code, "message " + i]); if (r.ok) acceptes++; else raison = r.raison;
    await db.exec("update public.chevaux_messages set cree_le = cree_le - interval '2 seconds'"); }
  ok(acceptes === 9 && raison === "trop", `10 messages par demi-minute au plus (${acceptes} de plus acceptés après le premier, puis « ${raison} »)`);
  await db.exec("update public.chevaux_messages set cree_le = cree_le - interval '1 minute'");
  await db.query("insert into public.chevaux_messages (salon, joueur, pseudo, texte, cree_le) select $1, 'appareil-bob-22', 'Bob', 'ancien ' || g, now() - interval '1 hour' from generate_series(1, 80) g", [code]);
  await un("select public.c_dire($1, 'appareil-alice-1', 'le dernier') as r", [code]);
  const tout = await un("select public.c_messages($1, 'appareil-alice-1', 0) as r", [code]);
  const nbGardes = Number((await db.query("select count(*) as n from public.chevaux_messages where salon = $1", [code])).rows[0].n);
  ok(nbGardes === 60 && tout.messages.length === 40 && tout.messages[39].texte === "le dernier" && tout.messages[39].moi === true, `le salon ne garde que ses 60 derniers messages (${nbGardes}) et en renvoie 40 au plus, le plus récent en dernier`);
  await db.query("delete from public.chevaux_salons where code = $1", [code]);
  ok(Number((await db.query("select count(*) as n from public.chevaux_messages")).rows[0].n) === 0, "les messages partent avec le salon");
  const droits = (await db.query(`select p.proname, has_function_privilege('anon', p.oid, 'execute') as anon from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('c_dire', 'c_messages', '_tchat_masquer') order by 1`)).rows;
  ok(droits.length === 3 && droits.find(x => x.proname === "c_dire").anon && droits.find(x => x.proname === "c_messages").anon && !droits.find(x => x.proname === "_tchat_masquer").anon
    && !(await db.query("select has_table_privilege('anon', 'public.chevaux_messages', 'select') as r")).rows[0].r, "avec la clé publique : c_dire et c_messages appelables, table des messages illisible");

  // Bloquer et signaler : les vraies fonctions SQL, appelées avec la clé publique (rôle anon).
  await db.exec(`create or replace function public._verifier_admin(code text) returns void language plpgsql security definer as $$ begin if code <> 'bon' then raise exception 'Code invalide'; end if; end $$; set role anon;`);
  const [jA, jB, jM] = ["appareil-alice-1", "appareil-bob-22", "appareil-max-333"], cA = (await un("select public.am_profil($1, 'Alice') as r", [jA])).code;
  for (const [j, n] of [[jB, "Bob"], [jM, "Max"]]) await un("select public.am_profil($1, $2) as r", [j, n]);
  const sal = (await un("select public.c_creer($1, 'Alice', '') as r", [jA])).code;
  for (const [j, n] of [[jB, "Bob"], [jM, "Max"]]) await un("select public.c_rejoindre($1, $2, $3) as r", [sal, j, n]);
  await un("select public.am_demander($1, $2, 'Alice') as r", [jM, sal]);
  const lien = (await un("select public.am_pouls($1, 'amis', true) as r", [jA])).demandes[0].lien;
  const m1 = await un("select public.c_dire($1, $2, 'gros connard') as r", [sal, jM]);
  const bloquer = (j, c) => un("select public.am_bloquer($1, $2::jsonb) as r", [j, JSON.stringify(c)]), signaler = (j, c, m, b) => un("select public.am_signaler($1, $2::jsonb, $3, $4) as r", [j, JSON.stringify(c), m, b]);
  const etat = (j) => un("select public.c_etat($1, $2) as r", [sal, j]);
  ok((await bloquer(jB, { salon: sal, pseudo: "Bob" })).ok === false && (await bloquer(jB, { salon: sal, pseudo: "Personne" })).ok === false && (await bloquer("appareil-inconnu", { salon: sal, pseudo: "Max" })).ok === false
    && (await bloquer(jB, { lien })).ok === false && (await bloquer(jB, {})).ok === false && (await bloquer(jB, null)).ok === false, "bloquer : ni soi-même, ni un inconnu, ni depuis l'extérieur du salon, ni par le lien d'ami de quelqu'un d'autre");
  ok((await bloquer(jB, { salon: sal, pseudo: "max" })).ok && (await un("select public.c_messages($1, $2, 0) as r", [sal, jB])).messages.length === 0 && (await un("select public.c_messages($1, $2, 0) as r", [sal, jA])).messages.length === 1, "Bob bloque Max : il ne reçoit plus ses messages, Alice si");
  const vB = await etat(jB);
  ok(vB.tchat === 0 && vB.membres.find(x => x.pseudo === "Max").bloque === true && (await etat(jM)).membres.every(x => x.bloque === false) && vB.membres.length === 3, "l'état du salon le dit à Bob seulement ; Max reste dans ce salon, qui n'est pas à Bob");
  ok((await un("select public.am_demander($1, $2, 'Bob') as r", [jM, sal])).raison === "refuse" && (await un("select public.am_demander($1, $2, 'Max') as r", [jB, sal])).raison === "bloque", "plus de demande d'ami possible entre eux, dans les deux sens");
  ok((await signaler(jA, { salon: sal, message: m1.id }, "nimporte", false)).raison === "motif", "motif inconnu refusé");
  const s1 = await signaler(jA, { salon: sal, message: m1.id }, "insultes", true), s2 = await signaler(jB, { salon: sal, message: m1.id }, "autre", false), s3 = await signaler(jB, { salon: sal, message: m1.id }, "autre", false);
  ok(s1.ok && !s1.deja && s2.ok && !s2.deja && s3.ok && s3.deja, "signaler par un message : possible même après le départ du joueur, une fois par jour et par joueur");
  const vA = await etat(jA), pA = await un("select public.am_pouls($1, 'amis', true) as r", [jA]);
  ok(vA.membres.length === 2 && pA.demandes.length === 0 && pA.bloques.length === 1 && pA.bloques[0].pseudo === "Max" && (await un("select public.c_rejoindre($1, $2, 'Autre') as r", [sal, jM])).raison === "refuse", "Alice, l'hôte, bloque : Max sort du salon, sa demande d'ami disparaît, il ne peut plus entrer");
  ok((await un("select public.am_ajouter($1, $2) as r", [jM, cA])).raison === "refuse", "ni la redemander en ami par son code");
  let refuse = false; try { await un("select public.a_signalements('faux') as r", []); } catch (e) { refuse = /invalide/.test(e.message); }
  const lus = await un("select public.a_signalements('bon') as r", []);
  ok(refuse && lus.length === 2 && lus.every(x => x.par === 2 && x.pseudo === "Max" && x.messages.join() === "gros *******") && !JSON.stringify(lus).includes("appareil-"), "tableau de bord : code exigé, messages masqués, aucun identifiant d'appareil");
  await un("select public.a_signalement_traite('bon', $1, true) as r", [lus[0].id]);
  ok((await un("select public.a_signalements('bon') as r", [])).map(x => x.traite).join() === "false,true", "un signalement traité passe après les autres");
  ok((await un("select public.am_debloquer($1, $2) as r", [jB, pA.bloques[0].id])).ok === false && (await un("select public.am_debloquer($1, $2) as r", [jA, pA.bloques[0].id])).ok && (await un("select public.c_rejoindre($1, $2, 'Max') as r", [sal, jM])).ok, "on ne débloque que ses propres blocages ; débloqué, Max peut revenir");
  // Personnage des joueurs : la vraie fonction perso_avatar (sql/2026-12-21_personnage_joueurs.sql), avec les tables du
  // petit bac et des groupes du Défi réduites aux colonnes qu'elle touche.
  await db.exec("reset role");
  const perso = fs.readFileSync(path.join(RACINE, "sql", "2026-12-21_personnage_joueurs.sql"), "utf8"), morceau = (nom) => perso.match(new RegExp("create or replace function public\\." + nom + "\\([\\s\\S]*?\\n(?:end )?\\$\\$;"))[0];
  await db.exec("create table public.bac_membres (joueur text, avatar jsonb); create table public.defi_membres (joueur text, avatar jsonb);" + morceau("_avatar_propre") + morceau("perso_avatar") + "grant execute on function public.perso_avatar(text, jsonb) to anon; set role anon;");
  const poser = (j, a) => un("select public.perso_avatar($1, $2::jsonb) as r", [j, JSON.stringify(a)]), renard = { espece: "renard", chapeau: "couronne" };
  const avant = await etat(jA), rB = await poser(jB, { ...renard, texte: "libre", fond: "PAS BON" }), rB2 = await poser(jB, renard), avecPerso = await etat(jA);
  ok(avant.membres.every(x => x.avatar === null) && rB.ok && rB.chevaux === 1 && rB.amis === 1 && rB2.chevaux === 0 && rB2.amis === 0 && canon(avecPerso.membres.find(x => x.pseudo === "Bob").avatar) === canon(renard)
    && avecPerso.membres.filter(x => x.avatar).length === 1, "perso_avatar : le personnage de Bob arrive dans son salon et dans sa fiche d'ami, à lui seul, choix connus seulement ; un second envoi ne réécrit rien");
  const sansAvatar = (v) => ({ ...v, maintenant: 0, membres: v.membres.map(({ avatar, ...m }) => m) });
  ok(canon(sansAvatar(avant)) === canon(sansAvatar(avecPerso)), "le reste de l'état du salon ne change pas");
  const cB = (await un("select public.am_profil($1, 'Bob') as r", [jB])).code; await un("select public.am_ajouter($1, $2) as r", [jA, cB]); await poser(jA, { espece: "chat" });
  const p1 = await un("select public.am_pouls($1, 'amis', true) as r", [jA]), p2 = await un("select public.am_pouls($1, 'amis', true) as r", [jB]);
  ok(p1.avatar.espece === "chat" && p1.amis[0].attente && p1.amis[0].avatar === null && p2.demandes[0].avatar.espece === "chat", "demande en attente : celui qui demande ne voit pas le personnage de l'autre ; celui qui la reçoit voit qui demande");
  await un("select public.am_repondre($1, $2, true) as r", [jB, p2.demandes[0].lien]);
  ok((await un("select public.am_pouls($1, 'amis', true) as r", [jA])).amis[0].avatar.espece === "renard" && (await un("select public.am_pouls($1, 'amis', true) as r", [jB])).amis[0].avatar.espece === "chat", "demande acceptée : chacun voit le personnage de l'autre");
  await db.exec("reset role");
  const fermes = (await db.query("select has_table_privilege('anon', 'public.amis_blocages', 'select') or has_table_privilege('anon', 'public.signalements', 'select') as t, bool_or(has_function_privilege('anon', p.oid, 'execute')) as f from pg_proc p where p.proname in ('_amis_bloque', '_amis_bloquer', '_amis_cible')")).rows[0];
  ok(!fermes.t && !fermes.f, "tables et fonctions internes fermées à la clé publique");

  // Parties abandonnées (24 heures sans aucun coup) et supprimées par l'hôte.
  const sa = (await un("select public.c_creer('appareil-alice-1', 'Alice', 'Abandon') as r", [])).code;
  await un("select public.c_rejoindre($1, 'appareil-bob-22', 'Bob') as r", [sa]);
  const lancerA = () => un("select public.c_lancer($1, 'appareil-alice-1', 2, 2, '[]'::jsonb) as r", [sa]), voirA = () => un("select public.c_etat($1, 'appareil-bob-22') as r", [sa]);
  const reculer = (h) => db.query("update public.chevaux_salons set tour_le = now() - make_interval(hours => $2), agir_le = now() - make_interval(hours => $2) where code = $1", [sa, h]);
  await lancerA(); await reculer(23); ok(!!(await voirA()).partie, "23 heures sans coup : la partie continue");
  await reculer(25); ok((await voirA()).partie === null, "25 heures sans coup : la partie est abandonnée");
  ok((await un("select public._conv_bilan('chevaux', $1) as r", [sa])).n === 0, "une partie abandonnée ne compte pas dans le bilan");
  ok((await lancerA()).numero === 2, "une nouvelle partie peut être lancée");
  const suppr = (j) => un("select public.c_supprimer($1, $2) as r", [sa, j]);
  ok((await suppr("appareil-bob-22")).raison === "pas_hote" && !!(await voirA()).partie, "seul l'hôte supprime la partie en cours");
  ok((await suppr("appareil-alice-1")).ok && (await voirA()).partie === null && (await suppr("appareil-alice-1")).raison === "pas_de_partie", "l'hôte supprime la partie");

  console.log(`\n${total - echecs}/${total} vérifications réussies`);
  await db.close();
  process.exit(echecs ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
