// Tests de bout en bout de l'onglet « Amis » et de la fusion Progression + Statistiques (Playwright, Chromium en
// émulation iPhone 13 et iPhone SE) : barre du bas, volets, rejoindre avec un seul code (salon du petit bac ou groupe du
// Défi), « Mes parties », création (une ligne par jeu), bouton retour, interrupteurs.
// Lancer : node tests/test_amis.js
const { chromium, devices } = require("playwright");
const { spawn } = require("child_process");
const path = require("path");
const PORT = 8794, BASE = `http://localhost:${PORT}`;
const G = require(path.join(__dirname, "..", "grilles.json"));
const CAPT = process.env.CAPTURES || path.join(__dirname, "..", "captures_tests");
let echecs = 0;
const ok = (c, m) => { console.log((c ? "  OK   " : "  ÉCHEC ") + m); if (!c) echecs++; };
const db = async () => (await fetch(BASE + "/__test/db")).json();
const rpc = async (nom, params) => (await fetch(`${BASE}/rest/v1/rpc/${nom}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) })).json();
const ongletAllume = (page) => page.locator("#nav-bas button[aria-current=page]").getAttribute("data-ecran");
const sansDebord = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

(async () => {
  const srv = spawn("node", [path.join(__dirname, "serveur_test.js")], { env: { ...process.env, PORT: String(PORT) }, stdio: "inherit" });
  await new Promise(r => setTimeout(r, 800));
  const browser = await chromium.launch();
  const erreurs = [];
  const nouveau = async (device = devices["iPhone 13"]) => {
    const ctx = await browser.newContext({ ...device, permissions: ["clipboard-read", "clipboard-write"] });
    await ctx.addInitScript(() => { try { localStorage.setItem("quotidien_regles_vues", "true"); localStorage.setItem("quotidien_regles_vues_demo", "true"); delete Navigator.prototype.share; } catch (e) {} });
    const page = await ctx.newPage();
    page.on("pageerror", e => erreurs.push(String(e)));
    page.on("console", m => { if (m.type() === "error" && !/401|Failed to load resource/.test(m.text())) erreurs.push(m.text()); });
    return { ctx, page };
  };
  require("fs").mkdirSync(CAPT, { recursive: true });
  try {
    const cal = {}; G.forEach((g, i) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + i); cal[new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(d)] = g.id; });
    const s = await rpc("a_creer_session", { code: "code-test", p_nom: "Amis", p_calendrier: cal });
    const [{ id: A }, { id: B }] = await rpc("a_creer_participants", { code: "code-test", p_session: s.id, n: 2 });

    console.log("1. Barre du bas : Accueil, Amis, Progression");
    const { page: pa } = await nouveau();
    await pa.goto(`${BASE}/?p=${A}`); await pa.waitForSelector("#nav-bas:not(.hidden)");
    const libs = await pa.$$eval("#nav-bas button", b => b.map(x => x.textContent.replace(/\s+/g, " ").trim()));
    ok(libs.join("|") === "🏠Accueil|👥Amis|🏆Progression", "trois onglets : " + libs.join(" · "));
    ok(await pa.locator("#volets-profil").isHidden(), "accueil : pas de volets");

    console.log("2. Progression et Statistiques : un seul onglet, deux volets");
    await pa.click('#nav-bas [data-ecran="progression"]'); await pa.waitForSelector("#ecran-progression:not(.hidden)");
    ok(await pa.locator("#volets-profil").isVisible() && await pa.locator("#volets-profil [aria-selected=true]").innerText() === "🏆 Progression", "onglet Progression : deux volets, « Progression » ouvert");
    await pa.click('#volets-profil [data-ecran="stats"]'); await pa.waitForSelector("#ecran-stats:not(.hidden)");
    ok(await pa.locator("#ecran-progression").isHidden() && /Mes statistiques/.test(await pa.locator("#ecran-stats").innerText()), "volet « Statistiques » : la page des statistiques remplace la progression");
    ok(await ongletAllume(pa) === "progression" && await pa.locator("#volets-profil [aria-selected=true]").innerText() === "📊 Statistiques" && await pa.getAttribute("#btn-profil", "aria-current") === "page", "l'onglet Progression reste allumé, le volet « Statistiques » est marqué, le profil aussi");
    ok(await pa.$$eval("#volets-profil button", t => t.every(b => b.getBoundingClientRect().height >= 44)), "volets : zones tactiles d'au moins 44 px");
    await pa.screenshot({ path: path.join(CAPT, "amis_1_statistiques.png") });
    await pa.click('#volets-profil [data-ecran="progression"]'); await pa.waitForSelector("#ecran-progression:not(.hidden)");
    ok(await pa.locator("#ecran-stats").isHidden() && await pa.locator("#prog-personnage").count() === 1, "retour au volet « Progression »");
    await pa.goBack(); await pa.waitForSelector("#ecran-accueil:not(.hidden)");
    ok(await pa.locator("#volets-profil").isHidden(), "bouton retour : accueil, volets cachés");

    console.log("3. Les jeux à plusieurs : onglet Amis, sans renvoi ailleurs");
    ok(await pa.locator("#ecran-jeux, .vers-amis, #accueil-code").count() === 0, "plus d'onglet Jeux ni de renvoi « dans l'onglet Amis » : la barre du bas suffit");
    await pa.click('#nav-bas [data-ecran="amis"]'); await pa.waitForSelector("#ecran-amis:not(.hidden)");
    ok(await ongletAllume(pa) === "amis", "l'onglet Amis s'ouvre depuis la barre du bas");

    console.log("4. Onglet Amis : rejoindre, créer");
    const ta = await pa.locator("#ecran-amis").innerText();
    ok(/^Amis\n/.test(ta.trim()) && !/Entre amis/.test(ta) && /Jouer à plusieurs/.test(ta) && /Rejoindre une partie/.test(ta) && /Créer une partie/.test(ta), "titre « Amis », comme l'onglet ; un bloc « Jouer à plusieurs » : créer une partie, rejoindre une partie");
    ok(await pa.locator("#amis-creer-btn").getAttribute("aria-expanded") === "false" && await pa.locator("#amis-creer .mini-jeu:visible").count() === 0, "« Créer une partie » : un seul bouton, le choix du jeu est replié");
    const hAvant = await pa.evaluate(() => document.documentElement.scrollHeight);
    ok(hAvant < 1000, "onglet d'un nouveau joueur : moins de 1 000 px de haut (" + hAvant + " px ; 2 575 px avant la remise en ordre)");
    await pa.click("#amis-creer-btn");
    const creer = await pa.$$eval("#amis-creer-choix .creer-cat, #amis-creer-choix .mini-jeu", t => t.map(e => e.classList.contains("creer-cat") ? "[" + e.textContent.trim() + "]" : e.querySelector("h3").textContent.trim() + " : " + e.querySelector(".chiffre").textContent.trim()));
    ok(creer.join(" | ") === "[Jeux de mots] | Défi express : 2 à 6 joueurs | Petit bac : 2 à 6 joueurs | Faux-semblant : 3 à 10 joueurs | [Jeux de plateau] | Échecs : Duel ou tournoi | Dames : 2 joueurs | Puissance 4 : 2 joueurs | Bataille navale : 2 joueurs | Petits chevaux : 2 à 4 joueurs | [Jeux de cartes] | Ultimo : 2 à 6 joueurs | Szpaki : 2 à 4 joueurs | Bataille : 2 à 4 joueurs | [Autres jeux] | Yams : 2 à 4 joueurs | Passe-couleur : 2 joueurs | Coup de crayon : 3 à 8 joueurs",
      "un toucher déplie les 13 jeux, rangés par catégorie et dans l'ordre de l'accueil → " + creer.join(" | "));
    ok(await pa.locator("#amis-creer-btn").getAttribute("aria-expanded") === "true" && await pa.$$eval("#amis-creer-choix .mini-zone", l => l.every(b => b.getBoundingClientRect().height >= 44)) && await pa.locator("#amis-bac-regles").count() === 0 && await pa.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "chaque jeu est une tuile d'au moins 44 px de haut, avec l'icône de l'accueil ; pas de défilement de côté");
    ok(await pa.$$eval("#amis-creer-choix .mini-jeu .ico", (l) => l.map(i => i.innerHTML).join("")) === await pa.evaluate(() => ["defi", "bac", "semblant", "echecs", "dames", "puissance", "navale", "chevaux", "cartes", "szpaki", "bataille", "yams", "couleur", "crayon"].map(j => document.querySelector("#btn-" + j + " .ico").innerHTML).join("")), "les icônes sont exactement celles des tuiles de l'accueil");
    await pa.screenshot({ path: path.join(CAPT, "amis_2b_creer.png"), fullPage: true });
    await pa.click("#amis-creer-btn");
    ok(await pa.locator("#amis-creer .mini-jeu:visible").count() === 0 && /Créer une partie/.test(await pa.locator("#amis-creer-btn").innerText()), "un second toucher le replie");
    ok(await pa.locator("#ecran-amis").count() === 1 && /Retrouve tes amis/.test(ta), "un seul écran Amis, avec la liste d'amis à activer");
    ok(await pa.locator("#amis-parties").count() === 0, "aucune partie pour l'instant : pas de liste « Mes parties »");
    ok(/Sans pseudo/.test(await pa.locator("#amis-moi").innerText()) && await pa.locator("#amis-moi .avatar-svg").count() === 1, "carte du joueur : son personnage, pas encore de pseudo");
    // Au dixième de pixel près : la mesure d'un bouton de 44 px varie de quelques cent-millièmes selon sa position.
    const petits = await pa.$$eval("#ecran-amis button, #ecran-amis input", t => t.filter(b => b.offsetParent && b.getBoundingClientRect().height < 43.9).map(b => `${b.id || b.textContent.trim().slice(0, 20)} : ${b.getBoundingClientRect().height} px`));
    ok(!petits.length, "boutons et champs : au moins 44 px de haut " + petits.join(", "));
    await pa.screenshot({ path: path.join(CAPT, "amis_2_onglet.png"), fullPage: true });
    // Code inconnu, code trop court
    ok(!(await pa.locator("#rejoindre-pseudo").isVisible()), "« Rejoindre » : une ligne, le code et le bouton ; le pseudo n'est pas demandé d'avance");
    await pa.fill("#rejoindre-code", "abc"); await pa.click("#rejoindre-form button[type=submit]");
    ok(/6 caractères/.test(await pa.locator("#rejoindre-err").innerText()) && !(await pa.locator("#rejoindre-pseudo").isVisible()), "code trop court : message clair, aucun appel");
    await pa.fill("#rejoindre-code", "zzzzzz"); await pa.click("#rejoindre-form button[type=submit]");
    ok(/Choisis ton pseudo/.test(await pa.locator("#rejoindre-err").innerText()) && await pa.locator("#rejoindre-pseudo").isVisible(), "code complet mais pas encore de pseudo : le champ du pseudo apparaît à ce moment-là, sous le code");
    await pa.fill("#rejoindre-pseudo", "Matis"); await pa.click("#rejoindre-form button[type=submit]");
    await pa.waitForFunction(() => /introuvable/.test(document.getElementById("rejoindre-err").textContent));
    ok(await pa.locator("#ecran-amis:not(.hidden)").count() === 1 && await pa.locator("#rejoindre-form button[type=submit]").isEnabled(), "code inconnu : « Code introuvable », on reste sur l'onglet, le bouton est de nouveau utilisable");

    console.log("5. Créer un salon du petit bac depuis Amis, le rejoindre avec le code");
    await pa.click("#amis-creer-btn"); await pa.click("#jeu-bac-btn"); await pa.waitForSelector("#bac-form-salon");
    ok(await ongletAllume(pa) === "amis" && await pa.inputValue("#bac-champ-pseudo") === "Matis", "« Créer un salon » ouvre le formulaire du petit bac, pseudo déjà rempli, onglet Amis allumé");
    await pa.fill("#bac-champ-nom", "Les cousins"); await pa.click("#bac-form-salon button[type=submit]"); await pa.waitForSelector("#bac-code");
    const codeSalon = (await pa.locator("#bac-code").textContent()).trim();
    ok(/^[A-Z0-9]{6}$/.test(codeSalon) && await ongletAllume(pa) === "amis", "salon créé (code " + codeSalon + "), toujours dans l'onglet Amis");
    const { page: pb } = await nouveau();
    await pb.goto(`${BASE}/?p=${B}`); await pb.waitForSelector("#nav-bas:not(.hidden)");
    await pb.click('#nav-bas [data-ecran="amis"]'); await pb.waitForSelector("#rejoindre-form");
    await pb.fill("#rejoindre-code", codeSalon.toLowerCase()); await pb.click("#rejoindre-form button[type=submit]"); await pb.fill("#rejoindre-pseudo", "Matis"); await pb.click("#rejoindre-form button[type=submit]");
    await pb.waitForFunction(() => /déjà pris/.test(document.getElementById("rejoindre-err").textContent));
    ok(true, "pseudo déjà pris dans le salon : le message du petit bac est repris tel quel");
    await pb.fill("#rejoindre-pseudo", "Lina"); await pb.click("#rejoindre-form button[type=submit]"); await pb.waitForSelector("#bac-code");
    ok((await pb.locator("#bac-code").textContent()).trim() === codeSalon && /Les cousins/.test(await pb.locator("#ecran-bac").innerText()), "le code (tapé en minuscules) mène au salon du petit bac");
    ok(await ongletAllume(pb) === "amis", "le salon appartient à l'onglet Amis");

    console.log("6. Créer un groupe du Défi depuis Amis, le rejoindre avec le même champ");
    await pa.click('#nav-bas [data-ecran="amis"]'); await pa.waitForSelector("#amis-parties");
    ok(/Les cousins/.test(await pa.locator("#amis-parties").innerText()) && /Petit bac/.test(await pa.locator("#amis-parties").innerText()), "« Mes parties » montre le salon créé, avec son jeu");
    ok(/Matis/.test(await pa.locator("#amis-moi").innerText()), "carte du joueur : le pseudo choisi");
    await pa.click("#amis-creer-btn"); await pa.click("#jeu-defi-groupe-btn"); await pa.waitForSelector("#form-groupe");
    ok(await ongletAllume(pa) === "amis", "« Créer un groupe » ouvre le formulaire du Défi, onglet Amis allumé");
    await pa.fill("#champ-nom", "Les rapides"); await pa.click("#form-groupe button[type=submit]"); await pa.waitForSelector("#g-code");
    const codeGroupe = (await pa.locator("#g-code").innerText()).trim();
    ok(/^[A-Z0-9]{6}$/.test(codeGroupe) && codeGroupe !== codeSalon && await ongletAllume(pa) === "amis", "groupe créé (code " + codeGroupe + "), onglet Amis allumé");
    await pb.click('#nav-bas [data-ecran="amis"]'); await pb.waitForSelector("#rejoindre-form");
    ok(await pb.inputValue("#rejoindre-pseudo") === "Lina", "le pseudo est retenu pour la partie suivante");
    await pb.fill("#rejoindre-code", codeGroupe); await pb.click("#rejoindre-form button[type=submit]"); await pb.waitForSelector("#g-code");
    ok((await pb.locator("#g-code").innerText()).trim() === codeGroupe && /Les rapides/.test(await pb.locator("#ecran-defi").innerText()), "le même champ mène au groupe du Défi");
    ok(await ongletAllume(pb) === "amis", "le groupe appartient à l'onglet Amis");
    await pb.screenshot({ path: path.join(CAPT, "amis_3_groupe.png") });

    console.log("7. Mes parties, retours");
    await pb.goBack(); await pb.waitForSelector("#ecran-amis:not(.hidden)");
    ok(await ongletAllume(pb) === "amis", "bouton retour du téléphone depuis un groupe : onglet Amis");
    const lignes = await pb.$$eval("#amis-parties .amis-ligne", t => t.map(e => e.innerText.replace(/\s+/g, " ").trim()));
    ok(lignes.length === 2 && /Les cousins.*Petit bac/.test(lignes[0]) && /Les rapides.*Défi en groupe/.test(lignes[1]), "« Mes parties » : le salon et le groupe, chacun avec son jeu (" + lignes.join(" | ") + ")");
    await pb.screenshot({ path: path.join(CAPT, "amis_4_mes_parties.png"), fullPage: true });
    await pb.click('#amis-parties [data-partie="defi"]'); await pb.waitForSelector("#g-code");
    ok((await pb.locator("#g-code").innerText()).trim() === codeGroupe, "« Ouvrir » rouvre le groupe sans redemander le pseudo");
    ok(await pb.locator("#g-retour").count() === 0, "dans un groupe : plus de lien « Retour à Entre amis » en bas de page");
    await pb.click("#btn-quitter"); await pb.waitForSelector("#ecran-amis:not(.hidden)");
    ok(true, "le bouton « retour » du haut ramène à l'onglet Amis depuis un groupe");
    await pb.click('#amis-parties [data-partie="bac"]'); await pb.waitForSelector("#bac-code");
    ok((await pb.locator("#bac-code").textContent()).trim() === codeSalon, "« Ouvrir » rouvre le salon");
    await pb.goBack(); await pb.waitForSelector("#bac-creer"); await pb.goBack(); await pb.waitForSelector("#ecran-amis:not(.hidden)");
    ok(true, "retours depuis un salon : accueil du petit bac, puis onglet Amis");
    // Le même jeu ouvert par sa tuile de l'accueil appartient à l'accueil : le retour y ramène.
    await pb.click('#nav-bas [data-ecran="accueil"]'); await pb.click("#btn-bac"); await pb.waitForSelector("#bac-solo");
    ok(await ongletAllume(pb) === "accueil" && !/Retour à « Entre amis »/.test(await pb.locator("#ecran-bac").innerText()), "petit bac ouvert par sa tuile : onglet Accueil allumé, règles et entraînement seul sur cet écran");
    await pb.click("#btn-quitter"); await pb.waitForSelector("#ecran-accueil:not(.hidden)");
    ok(true, "bouton « retour » depuis l'accueil du petit bac ouvert par sa tuile : accueil");
    await pb.click("#btn-defi"); await pb.waitForSelector("#defi-solo");
    ok(await ongletAllume(pb) === "accueil" && !/Retour aux jeux/.test(await pb.locator("#ecran-defi").innerText()), "le Défi ouvert depuis l'accueil reste dans l'onglet Accueil");
    await pb.goBack(); await pb.waitForSelector("#ecran-accueil:not(.hidden)");
    ok(true, "bouton retour du téléphone depuis le Défi en solo : accueil");

    console.log("8. Modifier son pseudo depuis Amis ; mesures");
    await pb.click('#nav-bas [data-ecran="amis"]'); await pb.waitForSelector("#amis-modifier");
    await pb.click("#amis-modifier"); await pb.waitForSelector("#dlg-avatar[open]");
    await pb.fill("#av-pseudo", "Lina2"); await pb.click("#av-enregistrer");
    await pb.waitForFunction(() => /Lina2/.test(document.getElementById("amis-moi").textContent));
    ok(await pb.inputValue("#rejoindre-pseudo") === "Lina2", "« Modifier » ouvre l'éditeur du personnage ; le nouveau pseudo est repris dans l'onglet");
    const base = await db();
    const types = [...new Set(base.evenements.map(e => e.type))].sort().join();
    ok(!/amis/.test(types), "l'onglet Amis n'enregistre aucun événement nouveau (" + types + ")");
    ok(base.bac_membres.filter(m => m.salon === codeSalon).length === 2 && base.membres.filter(m => m.groupe === codeGroupe).length === 2, "base : deux joueurs dans le salon, deux dans le groupe");

    console.log("9. iPhone SE");
    const { page: ps } = await nouveau(devices["iPhone SE"]);
    await ps.goto(`${BASE}/?demo=1`); await ps.waitForSelector("#nav-bas:not(.hidden)");
    ok(await ps.$$eval("#nav-bas button", b => b.every(x => x.scrollWidth <= x.clientWidth + 1 && x.getBoundingClientRect().height >= 44)), "barre du bas : les trois libellés tiennent, 44 px de haut");
    await ps.click('#nav-bas [data-ecran="amis"]'); await ps.waitForSelector("#rejoindre-form");
    ok(await sansDebord(ps), "onglet Amis : pas de défilement horizontal");
    ok(await ps.$eval("#rejoindre-form", f => { const c = f.querySelector("#rejoindre-code").getBoundingClientRect(), b = f.querySelector("button[type=submit]").getBoundingClientRect(); return c.width >= 130 && b.width >= 100 && Math.abs(c.top - b.top) < 6 && b.right <= innerWidth; }), "le code et le bouton « Rejoindre » tiennent sur une ligne, le champ reste assez large pour six caractères");
    await ps.screenshot({ path: path.join(CAPT, "amis_5_se.png") });
    await ps.click('#nav-bas [data-ecran="progression"]'); await ps.click('#volets-profil [data-ecran="stats"]'); await ps.waitForSelector("#ecran-stats:not(.hidden)");
    ok(await sansDebord(ps) && await ps.$$eval("#volets-profil button", t => t.every(b => b.scrollWidth <= b.clientWidth + 1)), "volets : pas de débordement, libellés entiers");

    console.log("10. Interrupteurs : sans jeu à plusieurs, pas d'onglet Amis");
    const { page: po } = await nouveau();
    await po.route("**/config.js", r => r.fulfill({ contentType: "application/javascript", body: `window.QUOTIDIEN_CONFIG={supabaseUrl:"${BASE}",supabaseKey:"test",bac:"aucun",semblant:"aucun",crayon:"aucun",defi:"aucun",chevaux:"aucun",amis:"aucun",puissance:"aucun",cartes:"aucun",echecs:"aucun",navale:"aucun",dames:"aucun",couleur:"aucun",yams:"aucun",szpaki:"aucun",bataille:"aucun"};` }));
    await po.goto(`${BASE}/?demo=1`); await po.waitForSelector("#nav-bas:not(.hidden)");
    const visibles = await po.$$eval("#nav-bas button", b => b.filter(x => x.offsetParent).map(x => x.dataset.ecran).join());
    ok(visibles === "accueil,progression", "jeux à plusieurs et liste d'amis éteints : deux onglets (" + visibles + ")");
    const { page: pq } = await nouveau();
    await pq.route("**/config.js", r => r.fulfill({ contentType: "application/javascript", body: `window.QUOTIDIEN_CONFIG={supabaseUrl:"${BASE}",supabaseKey:"test",bac:"aucun",semblant:"aucun",crayon:"aucun",chevaux:"aucun",amis:"aucun",puissance:"aucun",cartes:"aucun",echecs:"aucun",navale:"aucun",dames:"aucun",couleur:"aucun",yams:"aucun",szpaki:"aucun",bataille:"aucun"};` }));
    await pq.goto(`${BASE}/?demo=1`); await pq.waitForSelector("#nav-bas:not(.hidden)");
    await pq.click('#nav-bas [data-ecran="amis"]'); await pq.waitForSelector("#rejoindre-form");
    ok(await pq.locator("#jeu-bac-btn").count() === 0 && await pq.locator("#jeu-defi-groupe-btn").count() === 1, "petit bac, petits chevaux et liste d'amis éteints : l'onglet Amis ne propose que le Défi en groupe");

    ok(erreurs.length === 0, "aucune erreur JavaScript " + erreurs.join(" | "));
  } catch (e) { console.error(e); echecs++; }
  finally {
    await browser.close(); srv.kill();
    console.log(echecs ? `${echecs} échec(s)` : "Onglet Amis et volets : tous les tests passent.");
    process.exit(echecs ? 1 : 0);
  }
})();
