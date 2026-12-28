// Tests de bout en bout : les règles détaillées de chaque jeu (node tests/test_regles.js ; Playwright, Chromium en
// émulation iPhone 13 et petit écran de 320 px). Depuis le 23/12/2026 : un bouton « Règles du jeu » sur l'accueil de
// chaque jeu ouvre une fenêtre qui explique le jeu à quelqu'un qui ne le connaît pas ; pendant une partie, le « ? » de
// l'en-tête ouvre la même fenêtre. Voir « Les règles de chaque jeu » dans le README.
const { chromium, devices } = require("playwright");
const { spawn } = require("child_process");
const path = require("path");
const PORT = 8832, BASE = `http://localhost:${PORT}`;
const G = require(path.join(__dirname, "..", "grilles.json"));
const CAPT = process.env.CAPTURES || path.join(__dirname, "..", "captures_tests");
let echecs = 0;
const ok = (cond, msg) => { console.log((cond ? "  OK   " : "  ÉCHEC ") + msg); if (!cond) echecs++; };
const rpc = async (nom, params) => (await fetch(`${BASE}/rest/v1/rpc/${nom}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) })).json();
// tuile de l'accueil, écran du jeu, titre de la fenêtre, mots que les règles doivent contenir
const JEUX = [
  ["defi", "defi", "Défi express", ["30 secondes pour toute la partie", "rend 2 secondes", "retire 2", "palier"]],
  ["expression", "expression", "Expression mystère", ["indice", "4 mots", "Valider", "XP"]],
  ["intrus", "intrus", "Le mot intrus", ["intrus", "point commun", "Question suivante"]],
  ["chevaux", "chevaux", "Petits chevaux", ["1 ou 6", "écurie", "étoile", "nombre exact", "tous ses chevaux"]],
  ["bac", "bac", "Petit bac", ["lettre", "STOP", "2 points", "1 point", "de 2 à 6"]],
  ["puissance", "puissance", "Puissance 4", ["7 colonnes", "4 jetons", "diagonale", "match nul"]],
  ["cartes", "cartes", "Ultimo", ["même famille", "même valeur", "Blocage", "Demi-tour", "Joker +4", "Contre !", "Pioche"]],
  ["echecs", "echecs", "Échecs", ["échec et mat", "Le roi", "La dame", "La tour", "Le fou", "Le cavalier", "Le pion", "Pat", "roque", "prise en passant", "promotion"]],
  ["navale", "navale", "Bataille navale", ["5 navires", "porte-avions", "ne se touchent jamais", "Touché-coulé", "À l'eau"]],
  ["dames", "dames", "Dames", ["10 cases sur 10", "Prendre est obligatoire", "rafle", "le plus de pièces", "dernière rangée", "dame"]],
  ["couleur", "couleur", "Passe-couleur", ["bond", "de sa couleur", "pastille", "palier", "étoile"]],
  ["sudoku", "sudoku", "Sudoku", ["chaque ligne", "chaque colonne", "chaque carré", "une seule solution", "Notes", "Indice", "Effacer", "rouge", "sudoku du jour", "24 heures"]],
  ["yams", "yams", "Yams", ["deux relances", "Brelan", "Carré", "Full", "Petite suite", "Grande suite", "Chance", "63 points", "13 tours"]],
  ["mystere", "mystere", "Le mot mystère", ["6 essais", "Bien placée", "Ailleurs", "Absente", "POIRE", "accents", "indice", "mot du jour", "mots libres"]],
  ["caches", "caches", "Mots cachés", ["CHÂTAIGNE", "un seul essai", "Valider", "É vaut E", "Combien de lettres", "6 mots d'un même thème", "jamais à l'envers", "temps"]],
  ["szpaki", "szpaki", "Szpaki", ["exactement 11", "4 cartes au centre", "Valet", "Dame", "Roi", "plus de trèfles", "2 de pique", "10 de carreau", "5 points par manche", "se partagent", "21 points", "dernier joueur à avoir fait une prise"]],
  ["bataille", "bataille", "Bataille", ["52 cartes", "32 cartes", "face cachée", "plus forte", "sous son tas", "couleur ne compte pas", "une carte face cachée", "Nouvelle bataille", "ramasse tout", "dernier joueur à avoir des cartes", "1 à 3 robots", "Rapide", "table de 2 à 4 joueurs", "10 secondes", "Reprendre la main", "Revanche", "plusieurs tables"]],
  ["poker", "poker", "Poker", ["Texas Hold'em", "1 à 6 joueurs", "fictifs", "petite et la grosse blinde", "deux cartes cachées", "trois cartes", "cinq meilleures cartes", "Se coucher", "Parole", "Suivre", "relance", "Tapis", "pot séparé", "quinte flush", "brelan", "partagé", "30 secondes", "en pause", "regardes", "abandonnes", "Revanche"]],
  ["crayon", "crayon", "Coup de crayon", ["2 à 8 joueurs", "nombre de manches", "de 1 à 10", "un mot parmi trois", "80 secondes", "interdit d'écrire", "nombre de lettres", "Tu chauffes", "50 à 100 points", "80 points", "égalité", "absent", "abandonnes", "Revanche"]],
  ["quiz", "quiz", "Quiz éclair", ["1 à 10", "autant de points que ta note", "le chrono ne tourne que pendant une question", "2 à 12 joueurs", "2 à 4 équipes", "porte-parole", "20 secondes", "45 secondes", "De 1 à 5", "À partir de 6", "le plus rapide à trouver", "Au plus près", "10", "compte double", "Ma réponse était bonne", "source", "signale-la", "abandonnes", "égalité", "Revanche"]],
  ["lieux", "lieux", "Où ça ?", ["roulette", "ville", "monument", "pays", "20 secondes", "zéro", "loupe", "Deux doigts", "0 à 100 points", "1 390 km", "350 km", "140 km", "partout à l'intérieur", "compte double", "égalité", "Monde", "Europe", "France", "5, 10 ou 15 lieux", "de 2 à 12 joueurs", "de 2 à 4 équipes", "porte-parole", "arriver en cours de partie", "abandonnes", "Revanche"]],
  ["semblant", "semblant", "Faux-semblant", ["3 à 10 joueurs", "Initiés", "Décalé", "Sans-Mot", "indice", "secret", "Égalité", "tirage au sort", "un essai", "qu'un Initié", "2 points", "6 points", "10 points", "45 secondes", "90 secondes", "Autour de la table", "abandonne", "Revanche"]],
];

(async () => {
  const srv = spawn("node", [path.join(__dirname, "serveur_test.js")], { env: { ...process.env, PORT: String(PORT) }, stdio: "inherit" });
  await new Promise(r => setTimeout(r, 800));
  const browser = await chromium.launch();
  const erreurs = [];
  const nouveau = async (device) => {
    const ctx = await browser.newContext({ ...device });
    await ctx.addInitScript(() => { try { localStorage.setItem("quotidien_regles_vues", "true"); localStorage.setItem("quotidien_regles_vues_demo", "true"); } catch (e) {} });
    const page = await ctx.newPage();
    page.on("pageerror", e => erreurs.push(String(e)));
    page.on("console", m => { if (m.type() === "error" && !/401|Failed to load resource/.test(m.text())) erreurs.push(m.text()); });
    return { ctx, page };
  };
  require("fs").mkdirSync(CAPT, { recursive: true });
  try {
    const cal = {}; G.forEach((g, i) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + i); cal[new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(d)] = g.id; });
    const s = await rpc("a_creer_session", { code: "code-test", p_nom: "Règles", p_calendrier: cal });
    const [{ id: A }, { id: B }] = await rpc("a_creer_participants", { code: "code-test", p_session: s.id, n: 2 });

    for (const [nomEcran, device, pid] of [["iPhone 13", devices["iPhone 13"], A], ["petit écran de 320 px", { viewport: { width: 320, height: 568 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, B]]) {
      console.log(`1. Accueil de chaque jeu : un bouton « Règles du jeu », une fenêtre lisible (${nomEcran})`);
      const { ctx, page } = await nouveau(device);
      await page.goto(`${BASE}/?p=${pid}`); await page.waitForSelector("#carte-jour"); await page.waitForTimeout(400);
      for (const [tuile, ecran, titre, mots] of JEUX) {
        await page.click("#btn-" + tuile); await page.waitForSelector(`#ecran-${ecran}:not(.hidden)`);
        const bouton = page.locator(`#ecran-${ecran} .btn-regles-jeu`);
        // Hauteur de mise en page (offsetHeight) : pendant le fondu d'arrivée de l'écran, la boîte mesurée à l'écran peut
        // valoir 43,99 px (arrondi d'une translation en cours), ce qui faisait échouer la vérification une fois sur dix.
        const etatB = { nb: await bouton.count(), h: await bouton.evaluate(b => b.offsetHeight), sansAide: await page.locator("#btn-regles").isHidden(), retour: await page.locator("#btn-quitter").isVisible() };
        const unSeul = etatB.nb === 1 && etatB.h >= 44 && etatB.sansAide && etatB.retour;
        await bouton.click(); await page.waitForSelector("#dlg-regles-jeu[open]");
        const m = await page.evaluate(() => { const d = document.getElementById("dlg-regles-jeu").getBoundingClientRect(), c = document.getElementById("rj-corps"), f = document.querySelector("#dlg-regles-jeu [data-close]").getBoundingClientRect();
          return { titre: document.getElementById("rj-titre").textContent, texte: c.innerText.replace(/\s+/g, " "), but: !!c.querySelector(".rj-but"), blocs: c.querySelectorAll("h3").length, lignes: c.querySelectorAll("li").length,
            dans: d.top >= 0 && d.left >= 0 && d.right <= innerWidth && d.bottom <= innerHeight, fermer: f.bottom <= innerHeight && f.height >= 44, defile: c.scrollHeight > c.clientHeight && getComputedStyle(c).overflowY === "auto",
            large: c.scrollWidth <= c.clientWidth && document.documentElement.scrollWidth <= innerWidth, vide: /undefined|NaN|\[object/.test(c.innerHTML) }; });
        const manquants = mots.filter(x => !m.texte.includes(x));
        ok(unSeul && m.titre === titre && m.but && m.blocs >= 4 && m.lignes >= 10 && !manquants.length && !m.vide,
          `${titre} : un bouton « Règles du jeu » (44 px), fenêtre au nom du jeu, le but, ${m.blocs} parties, ${m.lignes} lignes${manquants.length ? " ; MANQUE : " + manquants.join(", ") : ""}${unSeul ? "" : " ; BOUTON : " + JSON.stringify(etatB)}${m.titre === titre ? "" : " ; TITRE : " + m.titre}`);
        ok(m.dans && m.fermer && m.defile && m.large, `${titre} : la fenêtre tient dans l'écran, le texte défile dedans, « J'ai compris » reste visible, rien ne dépasse en largeur`);
        if (tuile === "mystere") ok(await page.locator("#rj-corps .my-case.my-b").count() === 3 && await page.locator("#rj-corps .my-case.my-m").count() === 2 && await page.locator("#rj-corps .my-case.my-a").count() === 3,
          "Le mot mystère : les trois marques sont dessinées comme dans le jeu, avec un essai d'exemple (PRUNE pour POIRE : 2 bien placées, 1 ailleurs, 2 absentes)");
        if (tuile === "echecs" || tuile === "yams") await page.screenshot({ path: path.join(CAPT, `regles_${tuile}_${device.viewport.width}.png`) });
        await page.click("#dlg-regles-jeu [data-close]"); await page.waitForSelector("#dlg-regles-jeu:not([open])", { state: "attached" });
        await page.click("#btn-quitter"); await page.waitForSelector("#ecran-accueil:not(.hidden)");
      }
      await page.click("#btn-entr"); await page.waitForSelector("#ecran-entrainement:not(.hidden)");
      await page.click("#ecran-entrainement .btn-regles-jeu"); await page.waitForSelector("#dlg-regles[open]");
      ok(await page.locator("#dlg-regles-jeu[open]").count() === 0 && /16 mots/.test(await page.locator("#dlg-regles").innerText()), "Entraînement : le bouton ouvre les règles de la grille (16 mots, 4 groupes), en trois étapes");
      await page.keyboard.press("Escape"); await page.click("#btn-quitter"); await page.waitForSelector("#ecran-accueil:not(.hidden)");

      console.log(`2. Pendant une partie : le « ? » de l'en-tête ouvre les règles du jeu en cours (${nomEcran})`);
      await page.click("#btn-regles"); await page.waitForSelector("#dlg-regles[open]");
      ok(await page.locator("#dlg-regles-jeu[open]").count() === 0, "sur l'accueil, le « ? » ouvre toujours les règles de la grille du jour");
      await page.keyboard.press("Escape");
      await page.click("#btn-puissance"); await page.waitForSelector("#ecran-puissance:not(.hidden)");
      await page.click('#ecran-puissance [data-niveau="facile"]'); await page.waitForSelector("#p4-quitter");
      const entete = await page.evaluate(() => ({ boutons: [...document.querySelectorAll("header .row-entete > button")].filter(b => b.getBoundingClientRect().width > 0).length, large: document.documentElement.scrollWidth <= innerWidth,
        logo: document.querySelector("header .logo").getBoundingClientRect().right <= document.querySelector("header .row-entete").getBoundingClientRect().left + 1 }));
      ok(await page.locator("#btn-regles").isVisible() && await page.locator("#btn-quitter").isHidden() && entete.boutons <= 3 && entete.large && entete.logo, `partie de puissance 4 : le « ? » est en haut, ${entete.boutons} boutons au plus dans l'en-tête, le logo reste entier`);
      await page.click("#btn-regles"); await page.waitForSelector("#dlg-regles-jeu[open]");
      ok(await page.locator("#rj-titre").innerText() === "Puissance 4" && await page.locator("#dlg-regles[open]").count() === 0, "il ouvre les règles du puissance 4, pas celles de la grille");
      const jetons = await page.locator("#ecran-puissance .p4-jeton, #ecran-puissance [class*=jeton]").count();
      await page.goBack(); await page.waitForSelector("#dlg-regles-jeu:not([open])", { state: "attached" });
      ok(await page.locator("#ecran-puissance:not(.hidden)").count() === 1 && await page.locator("#p4-quitter").count() === 1 && await page.locator("#dlg-quitter[open]").count() === 0 && await page.locator("#ecran-puissance .p4-jeton, #ecran-puissance [class*=jeton]").count() >= jetons,
        "le bouton retour du téléphone ferme la fenêtre : la partie est toujours là, sans question « Êtes-vous sûr de quitter ? »");
      await page.click("#btn-regles"); await page.waitForSelector("#dlg-regles-jeu[open]"); await page.mouse.click(4, 4); await page.waitForSelector("#dlg-regles-jeu:not([open])", { state: "attached" });
      ok(true, "toucher en dehors de la fenêtre la ferme aussi");
      await page.click("#p4-quitter"); await page.click("#quitter-oui"); await page.waitForSelector("#ecran-accueil:not(.hidden)");
      await page.click("#btn-intrus"); await page.waitForSelector("#ecran-intrus:not(.hidden)"); await page.click("#intrus-go"); await page.waitForSelector("#ecran-intrus .btn-rouge");
      await page.click("#btn-regles"); await page.waitForSelector("#dlg-regles-jeu[open]");
      ok(await page.locator("#rj-titre").innerText() === "Le mot intrus", "série de mot intrus : le « ? » ouvre les règles du mot intrus");
      await page.click("#dlg-regles-jeu [data-close]");
      await page.click('#nav-bas [data-ecran="amis"]').catch(() => {}); if (await page.locator("#dlg-quitter[open]").count()) await page.click("#quitter-oui");
      await page.waitForSelector("#ecran-amis:not(.hidden)");
      ok(await page.locator("#btn-regles").isHidden(), "onglet Amis : pas de « ? »");
      await ctx.close();
    }

    console.log("3. Démo : les mêmes règles, sans participant");
    const { ctx: cd, page: pd } = await nouveau(devices["iPhone 13"]);
    await pd.goto(`${BASE}/?demo=1`); await pd.waitForSelector("#carte-jour"); await pd.waitForTimeout(300);
    await pd.click("#btn-echecs"); await pd.waitForSelector("#ecran-echecs:not(.hidden)"); await pd.click("#ecran-echecs .btn-regles-jeu"); await pd.waitForSelector("#dlg-regles-jeu[open]");
    ok(/250 robots/.test(await pd.locator("#rj-corps").innerText()), "démo, échecs : la fenêtre s'ouvre, les chiffres viennent du jeu (250 robots)");
    await cd.close();

    console.log("4. Aucun événement en plus");
    const ev = (await (await fetch(BASE + "/__test/db")).json()).evenements.filter(e => e.type === "regles");
    ok(ev.length === 2 && ev.every(e => !e.donnees || !e.donnees.jeu), `seules les règles de la grille, ouvertes par le « ? » de l'accueil, laissent une trace (${ev.length}, comme avant) ; les règles des jeux n'enregistrent rien`);
    ok(erreurs.length === 0, "aucune erreur dans la console" + (erreurs.length ? " : " + erreurs.join(" | ") : ""));
  } catch (e) { console.log("  ÉCHEC exception : " + (e && e.stack || e)); echecs++; }
  await browser.close(); srv.kill();
  console.log(echecs ? `\n${echecs} test(s) en échec.` : "\nTout est bon.");
  process.exit(echecs ? 1 : 0);
})();
