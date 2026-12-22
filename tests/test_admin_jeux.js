// Tableau de bord : « Quel jeu fait revenir ? », détail des jeux entre amis, retour la 2e semaine et export.
// Les données sont inventées ici et servies à la place de la base ; les nombres attendus sont calculés à la main.
// Lancer : node tests/test_admin_jeux.js   (port 8793, démarre lui-même le serveur de test local)
const { chromium } = require("playwright"), { spawn } = require("child_process"), path = require("path"), fs = require("fs");
const PORT = 8793, BASE = `http://localhost:${PORT}`;
let echecs = 0, total = 0;
const ok = (c, m) => { total++; console.log((c ? "  OK   " : "  ÉCHEC ") + m); if (!c) echecs++; };
let n = 0; const EV = [];
const ev = (p, quand, type, donnees = {}) => EV.push({ id: ++n, participant_id: p, session_id: "S1", visite_id: "v" + n, grille: ["debut", "fin"].includes(type) ? "g1" : null, type, donnees, created_at: `2027-01-${quand}:00Z` });
const jeu = (p, q, j, action, d = {}) => ev(p, q, "minijeu", { jeu: j, action, ...d });
const visite = (p, q, classe) => ev(p, q, "visite", { classe, appareil: "a" + p });
// Ana : grille le 4 ; revient seule le 5 (petit bac puis grille) et le 12 (petit bac).
visite("ANA", "04T09:00", "premiere"); ev("ANA", "04T09:01", "debut"); ev("ANA", "04T09:05", "fin", { gagne: true });
visite("ANA", "05T18:00", "retour_spontane"); jeu("ANA", "05T18:01", "bac", "ouverture"); jeu("ANA", "05T18:02", "bac", "salon_cree"); jeu("ANA", "05T18:05", "bac", "manche_jouee"); ev("ANA", "05T18:20", "debut"); ev("ANA", "05T18:25", "fin", { gagne: false });
visite("ANA", "12T18:00", "retour_spontane"); jeu("ANA", "12T18:05", "bac", "manche_jouee"); jeu("ANA", "12T18:09", "bac", "manche_jouee");
// Ben : ouvre les petits chevaux sans finir, puis revient par le lien d'un ami (pas un retour sans rappel) et joue.
visite("BEN", "04T10:00", "premiere"); jeu("BEN", "04T10:01", "chevaux", "ouverture");
visite("BEN", "06T10:00", "retour_defi"); jeu("BEN", "06T10:01", "chevaux", "salon_rejoint"); jeu("BEN", "06T10:20", "chevaux", "partie_finie", { gagne: true }); jeu("BEN", "06T10:30", "amis", "profil"); jeu("BEN", "06T10:31", "amis", "ajout");
// Cléo : revient seule le 11 (7 jours après) sans rien finir ; sa visite de 23 h 30 UTC compte pour le lendemain à Paris.
visite("CLE", "04T10:00", "premiere"); ev("CLE", "04T10:01", "entrainement", { action: "fin", bonus: 1, gagne: true }); ev("CLE", "04T10:09", "entrainement", { action: "fin", gagne: true });
visite("CLE", "10T23:30", "retour_spontane"); jeu("CLE", "10T23:31", "intrus", "ouverture");
const PARTS = [["ANA", "S"], ["BEN", "R"], ["CLE", "S"], ["DAN", "R"]].map(([id, groupe]) => ({ id, groupe, session_id: "S1", lien_envoye_le: "2027-01-04T08:00:00Z", invite_par: null, grille_forcee: null }));
(async () => {
  const srv = spawn("node", [path.join(__dirname, "serveur_test.js")], { env: { ...process.env, PORT: String(PORT) }, stdio: "inherit" });
  await new Promise(r => setTimeout(r, 800));
  const nav = await chromium.launch();
  try {
    const page = await (await nav.newContext({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 2 })).newPage(), erreurs = [];
    page.on("pageerror", e => erreurs.push(String(e)));
    const servir = (nom, corps) => page.route("**/rest/v1/rpc/" + nom, r => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(corps) }));
    await servir("a_sessions", [{ id: "S1", nom: "Essai", active: true, calendrier: { "2027-01-04": "g1" } }]); await servir("a_grilles_serveur", []);
    await servir("a_donnees", { participants: PARTS, rappels: [], evenements: EV });
    await page.goto(BASE + "/admin.html"); await page.fill("#code", "x"); await page.click("#form-connexion button"); await page.waitForSelector("#tab-jeux tr:nth-child(9)");
    const lignes = async (t) => Object.fromEntries(await page.locator(`#${t} tr`).evaluateAll(l => l.map(r => [...r.cells].map(c => c.innerText.trim().replace(/\s+/g, " "))).map(c => [c[0], c.slice(1)])));
    const J = await lignes("tab-jeux"), vaut = (nom, attendu, m) => ok(J[nom] && J[nom].join(",") === attendu, `${nom} : ${J[nom] && J[nom].join(", ")} — ${m}`);
    console.log("1. Quel jeu fait revenir ? (ouvert, joué, 2 jours ou plus, en revenant, premier jeu au retour)");
    vaut("Petit bac", "1,1,1,1,2", "Ana y joue deux jours, et c'est son premier jeu à ses deux retours");
    vaut("Grille du jour", "1,1,1,1,0", "Ana la refait à un retour, mais après le petit bac");
    vaut("Petits chevaux", "1,1,0,0,0", "Ben revient par le lien d'un ami : joué, mais pas un retour sans rappel");
    vaut("Mot intrus", "1,0,0,0,0", "Cléo l'ouvre sans finir : ouvert, pas joué");
    vaut("Grilles bonus", "1,1,0,0,0", "séparées de l'entraînement"); vaut("Entraînement", "1,1,0,0,0", "séparé des grilles bonus");
    vaut("Défi express", "0,0,0,0,0", "personne"); vaut("Expression mystère", "0,0,0,0,0", "personne");
    ok((J["Revenu sans rappel mais sans finir aucun jeu ce jour-là"] || [""])[0] === "1 jour(s) sur 3", "un retour sur trois sans jeu fini (Cléo)");
    console.log("2. Entonnoir et détail");
    const E = await lignes("tab-entonnoir"), D = await lignes("tab-entrainement"), tot = (T, debut) => { const k = Object.keys(T).find(x => x.startsWith(debut)); return k ? T[k][4] : "absent"; };
    ok(tot(E, "Revenu sans rappel la 2e semaine") === "2 (50 %)", "2e semaine : Ana (8 jours après) et Cléo (7 jours après, à l'heure de Paris) → " + tot(E, "Revenu sans rappel la 2e semaine"));
    ok(tot(E, "Revenu par le lien d'un ami") === "1 (25 %)", "retour par le lien d'un ami : Ben");
    for (const [l, v] of [["Petit bac : a créé un salon", 1], ["Petit bac : a joué au moins une manche", 1], ["Petit bac : s'est entraîné seul", 0], ["Petits chevaux : a rejoint", 1], ["Petits chevaux : a fini une partie de salon", 1], ["Amis : a au moins un ami", 1], ["Amis : a invité", 0]])
      ok(tot(D, l).startsWith(v + " "), `${l} : ${tot(D, l)}`);
    console.log("3. Export");
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#btn-csv-participants")]);
    const csv = fs.readFileSync(await dl.path(), "utf8").replace(/^\uFEFF/, "").trim().split(/\r?\n/), sep = csv[0].includes(";") ? ";" : ",", cols = csv.map(l => l.split(sep).map(x => x.replace(/^"|"$/g, "")));
    const ana = Object.fromEntries(cols[0].map((c, i) => [c, cols.find(l => l[0] === "ANA")[i]]));
    ok(cols.every(l => l.length === cols[0].length) && ana["jours_joues : Petit bac"] === "2" && ana["jours_premier_jeu_au_retour : Petit bac"] === "2" && ana.jours_revenu_semaine_2 === "1", "l'export des participants donne les jours joués par jeu et le retour en 2e semaine");
    await servir("a_donnees", { participants: [], rappels: [], evenements: [] }); await page.click("#btn-actualiser"); await page.waitForTimeout(300);
    ok(/Petit bac\s+0\s+0/.test(await page.locator("#tab-jeux").innerText()), "session vide : des zéros, pas d'erreur");
    ok(!erreurs.length, "aucune erreur JavaScript " + erreurs.join(" | "));
    if (process.env.CAPTURES) { await page.unroute("**/rest/v1/rpc/a_donnees"); await servir("a_donnees", { participants: PARTS, rappels: [], evenements: EV }); await page.click("#btn-actualiser"); await page.waitForTimeout(300);
      await page.locator("section", { has: page.locator("#tab-jeux") }).screenshot({ path: path.join(process.env.CAPTURES, "admin_jeux.png") }); }
  } finally { await nav.close(); srv.kill(); }
  console.log(`\nTableau de bord (jeux) : ${total} vérifications, ${echecs ? echecs + " ÉCHEC(S)" : "tout passe"}.`); process.exit(echecs ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
