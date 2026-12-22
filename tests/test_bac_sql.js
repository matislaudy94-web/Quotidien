// La lecture des réponses du PETIT BAC existe deux fois : bac.js (navigateur) et les fonctions SQL _bac_* (serveur, qui compte
// les points). Ce test joue les fichiers SQL dans un vrai Postgres en mémoire et exige les mêmes réponses des deux côtés, sur
// les cas de tests/bac_cas.json et sur des milliers de mots abîmés au hasard ; puis les points d'une manche.
// Il lui faut : npm install --no-save @electric-sql/pglite (hors du dépôt, puis NODE_PATH=…/node_modules)
const fs = require("fs"), path = require("path"), vm = require("vm");
const RACINE = path.join(__dirname, ".."), CAS = require("./bac_cas.json");
let echecs = 0, total = 0;
const ok = (c, m) => { total++; console.log((c ? "  OK   " : "  ÉCHEC ") + m); if (!c) echecs++; };
const window = {};
vm.runInNewContext(fs.readFileSync(path.join(RACINE, "bac.js"), "utf8"), { window, localStorage: { getItem: () => null, setItem() {} } });
const BAC = window.QuotidienBac;
(async () => {
  let PGlite;
  try { ({ PGlite } = require("@electric-sql/pglite")); }
  catch (e) { console.log("Postgres en mémoire absent : npm install --no-save @electric-sql/pglite, puis relancer."); process.exit(2); }
  const db = new PGlite();
  await db.exec("create role anon; create role authenticated;");
  // Lecture du pseudo : fonction du Défi, déjà dans la base, absente des fichiers du dossier sql/.
  await db.exec(`create function public._defi_pseudo(p text) returns text language sql immutable as $$ select left(regexp_replace(btrim(coalesce(p, '')), '[<>"&]', '', 'g'), 16) $$`);
  for (const f of ["2026-12-21_petit_bac.sql", "2026-12-22_petit_bac_prets.sql", "2026-12-22_petit_bac_reponses_proches.sql", "2026-12-22_petit_bac_reponses_proches.sql"])
    await db.exec(fs.readFileSync(path.join(RACINE, "sql", f), "utf8"));
  ok(true, "les trois fichiers SQL s'installent, et le dernier se rejoue tel quel");
  const val = async (q, p) => (await db.query(q, p)).rows.map(r => r.v);
  const lot = async (expr, cas) => val(`select ${expr} as v from jsonb_array_elements($1::jsonb) with ordinality x(c, n) order by n`, [JSON.stringify(cas)]);
  const ecarts = (cas, recu, attendu) => cas.filter((c, i) => recu[i] !== attendu(c)).slice(0, 5).map(c => " " + JSON.stringify(c)).join("");
  let e = ecarts(CAS.norme, await lot("public._bac_norme(c ->> 0)", CAS.norme), c => c[1]); ok(!e, "SQL, norme : " + CAS.norme.length + " cas" + e);
  e = ecarts(CAS.cle, await lot("public._bac_cle(c ->> 0)", CAS.cle), c => c[1]); ok(!e, "SQL, clé : " + CAS.cle.length + " cas" + e);
  e = ecarts(CAS.commence, await lot("public._bac_commence(c ->> 0, c ->> 1)", CAS.commence), c => c[2]); ok(!e, "SQL, première lettre : " + CAS.commence.length + " cas" + e);
  const MEME = "public._bac_meme(c ->> 0, c ->> 1, c ->> 2)";
  e = ecarts(CAS.meme, await lot(MEME, CAS.meme), c => c[3]); ok(!e, "SQL, même mot : " + CAS.meme.length + " cas" + e);
  // Mots abîmés au hasard : le navigateur et la base doivent toujours dire la même chose.
  let g = 20261222; const h = (n) => (g = (g * 1664525 + 1013904223) >>> 0) % n;
  const mots = CAS.meme.flatMap(c => [c[0], c[1]]).concat(CAS.norme.map(c => c[0]), CAS.cle.map(c => c[0]), ["", "x", "Les Misérables", "Pirates des Caraïbes", "Star Wars IV", "2CV", "l'an 2000"]);
  const abimer = (m) => { const t = [...m]; for (let k = h(3); k >= 0; k--) { const i = h(t.length + 1), l = "aeiostxlrv 'é2-"[h(15)], quoi = h(4);
    if (quoi === 0) t.splice(i, 1); else if (quoi === 1) t.splice(i, 0, l); else if (quoi === 2) t[i] = l; else if (i > 0 && i < t.length) [t[i - 1], t[i]] = [t[i], t[i - 1]]; } return t.join(""); };
  const alea = []; for (let k = 0; k < 6000; k++) { const m = mots[h(mots.length)]; alea.push([h(3) ? abimer(m) : m, h(8) ? abimer(m) : mots[h(mots.length)], ["ville", "prenom", "film", ""][h(4)]]); }
  const recu = await lot(MEME, alea); e = ecarts(alea, recu, c => BAC.meme(c[0], c[1], c[2]));
  ok(!e, `navigateur et base d'accord sur 6 000 paires au hasard (${recu.filter(Boolean).length} « même mot »)` + e);
  // Points d'une manche à trois joueurs.
  const code = (await val("select public.b_creer('joueur-un-0001', 'Un', 'Essai') ->> 'code' as v"))[0];
  for (const [j, p] of [["joueur-deux-001", "Deux"], ["joueur-trois-01", "Trois"]]) await db.query("select public.b_rejoindre($1, $2, $3)", [code, j, p]);
  for (const j of ["joueur-deux-001", "joueur-trois-01"]) await db.query("select public.b_pret($1, $2, true)", [code, j]);
  const lance = (await val("select public.b_lancer($1, 'joueur-un-0001', $2::jsonb, 'B', 60) as v", [code, JSON.stringify([{ id: "groupe", nom: "Groupe" }, { id: "prenom", nom: "Prénom" }, { id: "ville", nom: "Ville" }])]))[0];
  ok(lance.ok, "une manche démarre avec trois joueurs prêts " + JSON.stringify(lance));
  await db.exec("update public.bac_manches set demarre_le = now() - interval '1 second'");
  for (const [j, r] of [["joueur-un-0001", ["Beatles", "Bastien", "Bologne"]], ["joueur-deux-001", ["Beattles", "Bastian", "Boulogne"]], ["joueur-trois-01", ["Blur", "Bastiens", "b"]]])
    await db.query("select public.b_repondre($1, $2, 1, $3::jsonb, false)", [code, j, JSON.stringify(r)]);
  await db.exec("update public.bac_manches set demarre_le = now() - interval '70 seconds', fin_le = now() - interval '4 seconds'");
  const etat = (await val("select public.b_etat($1, 'joueur-un-0001') as v", [code]))[0], pts = etat.manche.copies.map(c => c.reponses.map(r => Number(r.points)).join(","));
  ok(JSON.stringify(pts) === JSON.stringify(["1,2,2", "1,2,2", "2,2,0"]), "points : Beatles / Beattles 1 et 1, prénoms proches et Bologne / Boulogne restent à 2 → " + JSON.stringify(pts));
  ok(etat.general.map(x => Number(x.points)).join(",") === "5,5,4", "le classement suit → " + etat.general.map(x => x.pseudo + " " + x.points).join(", "));
  const droits = await val("select has_function_privilege(r, f, 'execute') as v from unnest(array['anon','authenticated']) r, unnest(array['public._bac_forme(text,boolean)','public._bac_faute(text,text)','public._bac_meme(text,text,text)','public._bac_copies(bigint)']) f");
  ok(droits.every(v => v === false), "les fonctions internes ne sont pas appelables avec la clé publique");
  console.log(`\nPetit bac (navigateur et base) : ${total} vérifications, ${echecs ? echecs + " ÉCHEC(S)" : "tout passe"}.`); process.exit(echecs ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
