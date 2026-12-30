// Tests de bout en bout du personnage (avatar) : en haut à droite dès la première visite (un toucher ouvre la
// Progression), gardé ou modifié dans la Progression, objets de niveau, aucune donnée envoyée (node tests/test_avatar_parcours.js ; Playwright,
// Chromium en émulation iPhone 13 et iPhone SE).
const { chromium, devices } = require("playwright");
const { spawn } = require("child_process");
const path = require("path");
const PORT = 8792, BASE = `http://localhost:${PORT}`;
const G = require(path.join(__dirname, "..", "grilles.json"));
const CAPT = process.env.CAPTURES || path.join(__dirname, "..", "captures_tests");
let echecs = 0;
const ok = (cond, msg) => { console.log((cond ? "  OK   " : "  ÉCHEC ") + msg); if (!cond) echecs++; };
const db = async () => (await fetch(BASE + "/__test/db")).json();
const rpc = async (nom, params) => (await fetch(`${BASE}/rest/v1/rpc/${nom}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) })).json();
// Le dessin sans ses identifiants de découpe (ils changent à chaque dessin) ni sa taille.
const dessin = async (page, sel) => (await page.locator(sel + " svg.avatar-svg").first().evaluate(e => e.innerHTML)).replace(/qav\d+/g, "");
// Du profil (en haut à droite) à l'éditeur, en passant par la Progression.
const ouvrirEditeur = async (page) => { await page.click("#btn-profil"); await page.waitForSelector("#btn-avatar-prog"); await page.click("#btn-avatar-prog"); await page.waitForSelector("#dlg-avatar[open]"); };
const stocke = (page) => page.evaluate(() => { const k = Object.keys(localStorage).find(x => x.startsWith("quotidien_avatar_")); return k ? { cle: k, v: JSON.parse(localStorage.getItem(k)) } : null; });

(async () => {
  const srv = spawn("node", [path.join(__dirname, "serveur_test.js")], { env: { ...process.env, PORT: String(PORT) }, stdio: "inherit" });
  await new Promise(r => setTimeout(r, 800));
  const browser = await chromium.launch();
  const erreurs = [];
  require("fs").mkdirSync(CAPT, { recursive: true });
  const nouveau = async (device = devices["iPhone 13"]) => {
    const ctx = await browser.newContext({ ...device });
    const page = await ctx.newPage();
    page.on("pageerror", e => erreurs.push(String(e)));
    page.on("console", m => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) erreurs.push(m.text()); });
    return { ctx, page };
  };
  try {
    const cal = {}; G.forEach((g, i) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + i); cal[new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(d)] = g.id; });
    await rpc("a_creer_session", { code: "code-test", p_nom: "Avatar", p_calendrier: cal });

    console.log("1. Première visite d'un participant : le personnage est en haut à droite, l'accueil reste aux jeux");
    const { page } = await nouveau();
    const appels = []; page.on("request", r => { if (r.url().includes("/rest/v1/rpc/")) appels.push(r.url().split("/").pop() + " " + (r.postData() || "")); });
    await page.goto(BASE + "/"); await page.waitForSelector("#ecran-accueil:not(.hidden)");
    const participant = await page.evaluate(() => !!localStorage.getItem("quotidien_pid"));
    ok(participant, "participant inscrit (lien sans identifiant)");
    ok(await page.locator("#btn-profil:not(.hidden) svg.avatar-svg").count() === 1, "le personnage est affiché dans l'en-tête dès la première visite");
    const place = await page.evaluate(() => { const r = document.getElementById("btn-profil").getBoundingClientRect(), q = document.getElementById("btn-regles").getBoundingClientRect(); return { droite: window.innerWidth - r.right, haut: r.top, l: r.width, h: r.height, apresRegles: r.left >= q.right }; });
    ok(place.droite >= 0 && place.droite <= 24 && place.haut < 60 && place.apresRegles, "il est tout en haut à droite, après le bouton des règles");
    ok(place.l >= 44 && place.h >= 44, "zone tactile du profil : au moins 44 px");
    ok(await page.locator("#btn-profil .av-point").count() === 1 && /nouveau/.test(await page.getAttribute("#btn-profil", "aria-label")), "un point jaune (et le nom du bouton) signale le nouveau personnage");
    const ordre = await page.evaluate(() => [...document.querySelectorAll("#ecran-accueil > *")].filter(e => !e.classList.contains("hidden")).map(e => e.id).slice(0, 2).join());
    ok(ordre === "accueil-promesse,carte-defis" && await page.locator("#ecran-accueil .avatar-svg").count() === 0, "l'accueil ne montre pas le personnage : la phrase d'accueil, puis les défis du jour (la bande du niveau attend les premiers XP) (" + ordre + ")");
    ok(await page.locator("#btn-jouer").isEnabled() && await page.locator("dialog[open]").count() === 0, "rien ne bloque : « Jouer maintenant » est utilisable, aucune fenêtre ouverte");
    ok(await page.evaluate(() => { const r = document.getElementById("btn-jouer").getBoundingClientRect(); return r.bottom <= window.innerHeight; }), "« Jouer maintenant » est visible sans défiler");
    ok(await stocke(page) === null, "rien n'est écrit tant que le joueur ne fait rien");
    const propose = await dessin(page, "#btn-profil");
    await page.screenshot({ path: path.join(CAPT, "avatar_1_accueil.png") });
    await page.reload(); await page.waitForSelector("#btn-profil:not(.hidden)");
    ok(await dessin(page, "#btn-profil") === propose, "après rechargement : le même personnage est proposé");
    await page.click("#btn-profil"); await page.waitForSelector("#ecran-progression:not(.hidden) #prog-personnage");
    ok(await page.locator("#nav-bas [data-ecran=progression][aria-current=page]").count() === 1 && await page.getAttribute("#btn-profil", "aria-current") === "page", "toucher le profil ouvre l'onglet Progression");
    ok(await dessin(page, "#prog-personnage") === propose && await page.locator("#prog-personnage svg[role=img][aria-label='Ton personnage']").count() === 1, "la Progression montre le même personnage en grand, avec un nom pour les lecteurs d'écran");
    ok(await page.locator("#av-nouveau").count() === 1 && /Voici ton personnage/.test(await page.locator("#av-nouveau").innerText()) && await page.locator("#btn-avatar-prog").count() === 0, "première visite : « Voici ton personnage », avec 🎲, Modifier et Je le garde");
    await page.screenshot({ path: path.join(CAPT, "avatar_2_bienvenue.png") });

    console.log("2. « Un autre », puis « Je le garde »");
    let autre = propose; for (let i = 0; i < 4 && autre === propose; i++) { await page.click("#av-autre"); autre = await dessin(page, "#prog-personnage"); }
    ok(autre !== propose, "🎲 propose un autre personnage");
    ok(await dessin(page, "#btn-profil") === autre, "le profil en haut à droite suit le tirage");
    let s = await stocke(page);
    ok(s && s.v.choisi === false, "le nouveau tirage est mémorisé, pas encore « choisi »");
    await page.reload(); await page.waitForSelector("#btn-profil:not(.hidden)");
    ok(await dessin(page, "#btn-profil") === autre && await page.locator("#btn-profil .av-point").count() === 1, "après rechargement : le tirage est conservé, le point jaune toujours là");
    await page.click("#btn-profil"); await page.waitForSelector("#av-nouveau");
    const tactile = await page.$$eval("#av-nouveau button", t => t.length === 3 && t.every(b => b.getBoundingClientRect().height >= 44 && b.getBoundingClientRect().width >= 44));
    ok(tactile, "les trois boutons : zones tactiles d'au moins 44 px");
    await page.click("#av-garder");
    await page.waitForSelector("#btn-avatar-prog");
    ok(await page.locator("#av-nouveau").count() === 0 && await page.locator("#btn-profil .av-point").count() === 0, "« Je le garde » : le message de bienvenue et le point jaune disparaissent");
    ok(await dessin(page, "#btn-profil") === autre && await dessin(page, "#prog-personnage") === autre, "le personnage gardé est celui du profil et de la progression");
    s = await stocke(page);
    ok(s.v.choisi === true && /^quotidien_avatar_[A-Z0-9]+$/.test(s.cle), "enregistré pour ce participant (" + s.cle.replace(/_[A-Z0-9]+$/, "_…") + ")");
    await page.reload(); await page.waitForSelector("#btn-profil:not(.hidden)");
    ok(await page.locator("#btn-profil .av-point").count() === 0 && await dessin(page, "#btn-profil") === autre, "après rechargement : plus de point jaune, même personnage");

    console.log("3. Éditeur : modifier, annuler, objets verrouillés, enregistrer");
    await ouvrirEditeur(page);
    ok(await page.evaluate(() => document.activeElement && document.activeElement.id) !== "av-pseudo", "à l'ouverture, le champ du pseudo n'a pas le focus (le clavier du téléphone ne s'ouvre pas)");
    ok(await page.locator("#av-onglets [role=tab]").count() === 5 && await page.locator("#av-onglets [aria-selected=true]").innerText() === "Corps", "5 onglets, « Corps » ouvert");
    const avantModif = await dessin(page, "#av-apercu");
    const tuileActuelle = (await stocke(page)).v.tuile, nouvelleTuile = tuileActuelle === "vert" ? "bleu" : "vert";
    await page.click(`.av-opt[data-partie="tuile"][data-id="${nouvelleTuile}"]`);
    ok(await dessin(page, "#av-apercu") !== avantModif && await page.locator(`.av-opt[data-partie="tuile"][data-id="${nouvelleTuile}"][aria-pressed=true]`).count() === 1, "choisir une couleur change l'aperçu et marque l'option");
    await page.click("#dlg-avatar [data-close]");
    ok(await page.locator("#dlg-avatar[open]").count() === 0 && (await stocke(page)).v.tuile === tuileActuelle && await dessin(page, "#btn-profil") === autre, "« Annuler » : rien n'est enregistré");

    await ouvrirEditeur(page);
    await page.click(`.av-opt[data-partie="tuile"][data-id="${nouvelleTuile}"]`);
    ok(await page.locator('.av-opt[data-partie="espece"]').count() === 14 && await page.locator('.av-opt[data-partie="tuile"]').count() === 14, "onglet Corps : 14 espèces (humain, animaux, créatures) et 14 couleurs de peau");
    await page.click('.av-opt[data-partie="espece"][data-id="chat"]');
    ok((await page.locator("#av-apercu svg").innerHTML()).includes("M31 36L33 7L56 27Z") && await page.locator("#av-info").innerText() === "Chat", "choisir « Chat » : les oreilles apparaissent sur l'aperçu, le nom du choix est annoncé");
    await page.click('[data-onglet="tenue"]');
    ok(await page.locator(".av-opt[data-deguisement]").count() === 6 && await page.locator('.av-opt[data-partie="costume"]').count() === 14 && await page.locator('.av-opt.verrou[data-partie="costume"]').count() === 5, "onglet Tenue : 6 déguisements complets, 9 tenues libres et 5 à gagner");
    await page.click('.av-opt[data-deguisement="pirate"]');
    ok(await page.locator('.av-opt[data-deguisement="pirate"][aria-pressed=true]').count() === 1 && await page.locator('.av-opt[data-partie="costume"][data-id="pirate"][aria-pressed=true]').count() === 1, "déguisement « Pirate » : marqué choisi, la tenue de pirate aussi");
    await page.click('[data-onglet="objets"]');
    ok(await page.locator('.av-opt[data-id="tricorne"][aria-pressed=true]').count() === 1 && await page.locator('.av-opt[data-id="cache"][aria-pressed=true]').count() === 1, "le déguisement a aussi mis le chapeau de pirate et le cache-œil");
    await page.click('[data-onglet="cheveux"]'); await page.click('.av-opt[data-partie="coiffure"][data-id="boucles"]'); await page.click('.av-opt[data-partie="cheveux"][data-id="roux"]');
    await page.click('[data-onglet="visage"]'); await page.click('.av-opt[data-partie="yeux"][data-id="rieurs"]'); await page.click('.av-opt[data-partie="bouche"][data-id="rire"]');
    await page.click('[data-onglet="objets"]');
    ok(await page.locator('.av-opt.verrou[data-partie="chapeau"], .av-opt.verrou[data-partie="lunettes"]').count() === await page.locator(".av-opt.verrou").count() && await page.locator(".av-opt.verrou").count() === 13, "onglet Objets : 13 objets à gagner");
    const verrous = await page.$$eval(".av-opt.verrou", t => t.map(b => b.dataset.id + ":" + b.querySelector(".av-cadenas").textContent.trim()).sort().join());
    ok(verrous === "ampoule:🔒 Niv. 15,casque_aile:🔒 Niv. 18,casque_audio:🔒 Niv. 7,casquette:🔒 Niv. 2,couronne:🔒 Niv. 5,etoiles:🔒 Niv. 11,explorateur:🔒 Niv. 3,flammes:🔒 Niv. 20,haut_de_forme:🔒 Niv. 10,inventeur:🔒 Niv. 14,laurier:🔒 Niv. 9,monocle:🔒 Niv. 4,tour:🔒 Niv. 13", "au niveau 1, chaque objet verrouillé montre son niveau (" + verrous + ")");
    await page.click('.av-opt[data-id="rondes"]'); await page.click('.av-opt[data-id="noeud"]');
    const avantVerrou = await dessin(page, "#av-apercu");
    await page.locator('.av-opt[data-id="couronne"]').dispatchEvent("click"); // bouton marqué indisponible : Playwright refuse de le cliquer
    ok(/Couronne du maître des mots.*niveau 5 \(Maître des mots\)/.test(await page.locator("#av-info").innerText()) && await dessin(page, "#av-apercu") === avantVerrou, "toucher un objet verrouillé explique comment l'obtenir, sans le donner");
    const zones = await page.$$eval("#dlg-avatar button", t => t.filter(b => b.offsetParent).every(b => b.getBoundingClientRect().height >= 44 && b.getBoundingClientRect().width >= 44));
    ok(zones, "éditeur : tous les boutons font au moins 44 px");
    await page.screenshot({ path: path.join(CAPT, "avatar_3_editeur.png") });
    await page.fill("#av-pseudo", '  Mat<b>"&  ');
    await page.click("#av-enregistrer");
    ok(await page.locator("#dlg-avatar[open]").count() === 0, "« Enregistrer » ferme l'éditeur");
    s = await stocke(page);
    ok(s.v.tuile === nouvelleTuile && s.v.coiffure === "boucles" && s.v.cheveux === "roux" && s.v.yeux === "rieurs" && s.v.bouche === "rire" && s.v.lunettes === "rondes" && s.v.chapeau === "noeud" && s.v.espece === "chat" && s.v.costume === "pirate" && s.v.choisi === true, "toutes les parties choisies sont enregistrées (chat, boucles rousses, tenue de pirate, lunettes, nœud)");
    ok(await page.evaluate(() => JSON.parse(localStorage.getItem("quotidien_pseudo"))) === "Matb", "pseudo nettoyé (balises et guillemets retirés) : « Matb »");
    ok(await dessin(page, "#btn-profil") !== autre && await dessin(page, "#btn-profil") === await dessin(page, "#prog-personnage"), "le profil en haut à droite et la progression montrent le personnage modifié");

    console.log("4. Onglet Progression : le personnage en tête, les objets par niveau");
    await page.click('#nav-bas [data-ecran="progression"]'); await page.waitForSelector("#prog-personnage");
    ok((await stocke(page)).v.coiffure === "boucles" && (await page.locator("#prog-personnage svg").innerHTML()).includes("#e2622b"), "le personnage enregistré (boucles rousses) est dessiné en tête de la progression");
    await page.click('#nav-bas [data-ecran="accueil"]'); await page.waitForSelector("#ecran-accueil:not(.hidden)");
    ok(await page.locator("#ecran-accueil .avatar-svg").count() === 0 && await page.locator("#btn-profil:not(.hidden)").count() === 1, "accueil : pas de carte du personnage, il reste en haut à droite");
    await page.screenshot({ path: path.join(CAPT, "avatar_2b_accueil_apres.png") });
    await page.click('#nav-bas [data-ecran="amis"]'); await page.waitForSelector("#ecran-amis:not(.hidden)");
    ok(await page.locator("#btn-profil:not(.hidden)").count() === 1, "le profil reste en haut à droite sur l'onglet Amis");
    await page.click("#btn-profil"); await page.waitForSelector("#ecran-progression:not(.hidden) #prog-personnage");
    const tete = await page.locator("#prog-personnage").innerText();
    ok(/Matb/.test(tete) && /NIVEAU 1/i.test(tete) && /Prochain objet : Casquette du curieux, au niveau 2/.test(tete), "pseudo, niveau et prochain objet affichés");
    const objets = await page.$$eval(".parcours .av-objet", t => t.map(e => e.innerText.replace(/\s+/g, " ").trim()));
    ok(objets.length === 4 && objets.every(t => /Objet à gagner/.test(t)) && /Casquette du curieux/.test(objets[0]) && /Couronne du maître des mots/.test(objets[3]), "les prochains niveaux : un objet à gagner aux niveaux 2, 3, 4 et 5");
    await page.click("#tous-niveaux summary"); const tous = await page.$$eval("#tous-niveaux li", t => t.map(e => (e.querySelector("em") || {}).textContent + "|" + e.querySelectorAll("svg").length + "|" + (e.scrollWidth <= e.clientWidth + 1)));
    ok(tous.length === 20 && tous[0] === "undefined|0|true" && tous.slice(1).every(t => /^[^|]{5,}\|1\|true$/.test(t) && !/undefined/.test(t)) && /Couronne de flammes/.test(tous[19]), "« Voir les 20 niveaux » : l'objet de chaque niveau, avec son dessin (" + tous.join(", ") + ")");
    await page.locator("#tous-niveaux").screenshot({ path: path.join(CAPT, "avatar_8_niveaux.png") }); await page.click("#tous-niveaux summary");
    await page.screenshot({ path: path.join(CAPT, "avatar_4_progression.png") });
    await page.click("#btn-avatar-prog"); await page.waitForSelector("#dlg-avatar[open]");
    ok(await page.inputValue("#av-pseudo") === "Matb", "« Modifier mon personnage » rouvre l'éditeur avec le pseudo");
    await page.click('.av-opt[data-partie="fond"][data-id="menthe"]'); await page.click("#av-enregistrer");
    ok((await stocke(page)).v.fond === "menthe" && (await page.locator("#prog-personnage svg").innerHTML()).includes("#a8ecc0"), "enregistré depuis la progression : l'écran est redessiné");
    await page.goBack(); await page.waitForSelector("#ecran-accueil:not(.hidden)");
    ok(await page.locator("#btn-profil:not(.hidden) .avatar-svg").count() === 1, "bouton retour du téléphone : retour à l'accueil, profil toujours là");

    console.log("5. Rien n'est envoyé au serveur");
    const base = await db();
    const types = [...new Set(base.evenements.map(e => e.type))].sort().join();
    ok(types === "visite", "événements enregistrés : seulement les visites (" + types + ")");
    ok(!appels.some(a => /avatar|tuile|coiffure|Matb/.test(a)), "aucun appel au serveur ne contient le personnage ni le pseudo");
    ok(JSON.stringify(base).indexOf("Matb") === -1, "le pseudo du personnage n'est pas dans la base");

    console.log("6. Démo : montée de niveau, objet gagné, puis porté");
    const d = await nouveau();
    await d.ctx.addInitScript(() => { try { localStorage.setItem("quotidien_regles_vues_demo", "true"); } catch (e) {} });
    const p = d.page;
    await p.goto(BASE + "/?demo=1"); await p.waitForSelector("#btn-profil:not(.hidden) .av-point");
    ok(true, "démo : le personnage est proposé aussi, en haut à droite");
    await p.click("#btn-profil"); await p.waitForSelector("#av-nouveau");
    await p.click("#av-modifier"); await p.waitForSelector("#dlg-avatar[open]");
    ok(await p.locator("#av-titre").innerText() === "Ton personnage", "« Modifier » ouvre l'éditeur dès la première visite");
    await p.click("#av-hasard"); await p.click("#av-enregistrer");
    await p.waitForSelector("#btn-avatar-prog");
    ok(await p.locator("#av-nouveau").count() === 0 && await p.locator("#btn-profil .av-point").count() === 0 && (await stocke(p)).cle === "quotidien_avatar_demo", "enregistrer depuis l'éditeur vaut « je le garde » (profil de démo à part)");
    await p.click('#nav-bas [data-ecran="accueil"]'); await p.waitForSelector("#btn-jouer");
    await p.click("#btn-jouer"); await p.waitForSelector("#plateau .tile");
    ok(await p.locator("#btn-profil.hidden").count() === 1 && await p.locator("#btn-quitter:not(.hidden)").count() === 1, "pendant une partie : le profil laisse la place au bouton « quitter »");
    for (const gr of G[0].groupes) { for (const m of gr.mots) await p.getByRole("button", { name: m, exact: true }).click(); await p.getByRole("button", { name: "Valider" }).click(); await p.waitForTimeout(450); }
    await p.waitForSelector("#fin:not(.hidden)");
    const fin = await p.locator("#recompenses").evaluate(e => e.textContent);
    ok(await p.locator("#btn-profil:not(.hidden)").count() === 1, "partie terminée : le profil revient");
    ok(/Niveau supérieur/.test(fin) && /Pour ton personnage : Casquette du curieux/.test(fin), "grille 1 résolue sans faute → niveau 2 : « Pour ton personnage : Casquette du curieux » dans le détail des gains");
    await p.click("#btn-profil"); await p.waitForSelector("#ecran-progression:not(.hidden) #prog-personnage");
    const objets2 = await p.$$eval(".parcours .av-objet", t => t.map(e => e.innerText.replace(/\s+/g, " ").trim()));
    ok(/Objet gagné : Casquette du curieux/.test(objets2[0]) && /Objet à gagner/.test(objets2[1]) && /Prochain objet : Chapeau d'explorateur, au niveau 3/.test(await p.locator("#prog-personnage").innerText()), "progression : casquette gagnée, chapeau d'explorateur annoncé pour le niveau 3");
    await p.click("#btn-avatar-prog"); await p.waitForSelector("#dlg-avatar[open]");
    await p.click('[data-onglet="objets"]');
    ok(await p.locator('.av-opt[data-id="casquette"]:not(.verrou)').count() === 1 && await p.locator(".av-opt.verrou").count() === 12, "éditeur : la casquette est débloquée, les douze autres objets restent verrouillés");
    await p.click('.av-opt[data-partie="chapeau"][data-id="aucun"]'); // un personnage tiré au hasard peut déjà porter un chapeau
    await p.click('.av-opt[data-id="casquette"]'); await p.click("#av-enregistrer");
    ok((await p.locator("#prog-personnage svg").innerHTML()).includes("M58 29H98") && (await p.locator("#btn-profil .avatar-svg").innerHTML()).includes("M58 29H98") && (await stocke(p)).v.chapeau === "casquette", "la casquette est portée dans la progression et sur le profil");
    await p.screenshot({ path: path.join(CAPT, "avatar_5_niveau2.png") });
    // Progression de démo remise à zéro : le personnage reste, l'objet de niveau n'est plus porté (il reviendra avec le niveau).
    await p.click('#nav-bas [data-ecran="progression"]'); await p.click('#volets-profil [data-ecran="stats"]'); await p.click("#btn-reinit");
    await p.click('#nav-bas [data-ecran="accueil"]'); await p.waitForSelector("#ecran-accueil:not(.hidden)");
    ok(!(await p.locator("#btn-profil .avatar-svg").innerHTML()).includes("M58 29H98") && (await stocke(p)).v.chapeau === "casquette" && await p.locator("#btn-profil .av-point").count() === 0, "démo remise à zéro : personnage gardé, casquette retirée tant que le niveau 2 n'est pas regagné");

    console.log("6 bis. Niveau 20 : tout est gagné et se porte");
    const max = await nouveau(), pm = max.page;
    await pm.goto(BASE + "/?demo=1"); await pm.waitForSelector("#btn-profil:not(.hidden)");
    await pm.evaluate(() => { const jours = {}; for (let i = 0; i < 300; i++) jours[new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10)] = { szpaki: ["a" + i + ":ba", "b" + i + ":ba", "c" + i + ":ba"] }; localStorage.setItem("quotidien_xpjeux_demo", JSON.stringify({ jours, suivis: [] })); });
    await pm.reload(); await pm.waitForSelector("#btn-profil:not(.hidden)"); await pm.click("#btn-profil"); await pm.waitForSelector("#prog-personnage");
    const gagnes = await pm.$$eval(".parcours .av-objet", t => t.map(e => e.textContent));
    ok(gagnes.length >= 1 && gagnes.every(t => /Objet gagné/.test(t)) && !/Prochain objet/.test(await pm.locator("#prog-personnage").innerText()), "niveau 20 : objets gagnés, plus de « prochain objet »", gagnes.length);
    if (await pm.locator("#av-nouveau").count()) await pm.locator("#av-nouveau button", { hasText: /Changer|Modifier/ }).first().click(); else await pm.click("#btn-avatar-prog");
    await pm.waitForSelector("#dlg-avatar[open]");
    const mettre = async (onglet, partie, ids) => { await pm.click(`[data-onglet="${onglet}"]`); for (const id of ids) { const av = await dessin(pm, "#av-apercu"); await pm.click(`.av-opt[data-partie="${partie}"][data-id="${id}"]`); if (await pm.locator(".av-opt.verrou").count() || await dessin(pm, "#av-apercu") === av) return id; } await pm.screenshot({ path: path.join(CAPT, `avatar_9_${partie}.png`) }); return ""; };
    const refus = [await mettre("tenue", "costume", ["officier", "kimono", "quatre_as", "titan", "cape_royale"]), await mettre("objets", "chapeau", ["casque_audio", "laurier", "haut_de_forme", "tour", "ampoule", "casque_aile", "flammes"]), await mettre("objets", "lunettes", ["inventeur", "etoiles"]), await mettre("corps", "fond", ["galaxie"])];
    ok(refus.join("") === "", "les quinze objets des niveaux 6 à 20 se portent, sans cadenas", refus);
    await pm.click("#av-enregistrer"); const sm = (await stocke(pm)).v;
    ok(sm.costume === "cape_royale" && sm.chapeau === "flammes" && sm.lunettes === "etoiles" && sm.fond === "galaxie" && (await pm.locator("#btn-profil .avatar-svg").innerHTML()).includes("#fff3a8"), "enregistrés, et portés sur le profil", sm);

    console.log("7. iPhone SE : pas de débordement, l'éditeur tient dans l'écran");
    const se = await nouveau(devices["iPhone SE"]); const ps = se.page;
    await ps.goto(BASE + "/?demo=1"); await ps.waitForSelector("#btn-profil:not(.hidden)");
    ok(await ps.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "accueil : pas de défilement horizontal");
    ok(await ps.evaluate(() => { const h = document.querySelector("header"), r = document.getElementById("btn-profil").getBoundingClientRect(), l = document.querySelector(".logo").getBoundingClientRect(), q = document.getElementById("btn-son").getBoundingClientRect(), t = [...document.querySelectorAll(".logo span")]; return h.scrollWidth <= h.clientWidth + 1 && r.right <= window.innerWidth && l.right <= q.left && r.width >= 44 && t.length === 9 && t.every(x => x.offsetWidth >= 12 && x.scrollWidth <= x.clientWidth + 1); }), "en-tête : le logo entier (9 lettres), le son, les règles et le profil tiennent sur une ligne sans se chevaucher");
    await ps.click("#btn-profil"); await ps.waitForSelector("#av-nouveau");
    ok(await ps.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "progression avec le message de bienvenue : pas de défilement horizontal");
    ok(await ps.$$eval("#av-nouveau button", t => t.every(b => b.scrollWidth <= b.clientWidth + 1)), "les libellés des trois boutons tiennent dans leur bouton");
    await ps.screenshot({ path: path.join(CAPT, "avatar_6_bienvenue_se.png") });
    await ps.click("#av-modifier"); await ps.waitForSelector("#dlg-avatar[open]");
    for (const o of ["corps", "cheveux", "visage", "tenue", "objets"]) {
      await ps.click(`[data-onglet="${o}"]`);
      const tient = await ps.evaluate(() => { const r = document.getElementById("dlg-avatar").getBoundingClientRect(), b = document.getElementById("av-enregistrer").getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight + 1 && b.bottom <= window.innerHeight && r.left >= 0 && r.right <= window.innerWidth; });
      ok(tient, `onglet « ${o} » : l'éditeur et le bouton « Enregistrer » sont entièrement à l'écran`);
    }
    ok(await ps.$$eval("#av-onglets button", t => t.every(b => b.scrollWidth <= b.clientWidth + 1)), "les noms des onglets tiennent dans leur bouton");
    await ps.screenshot({ path: path.join(CAPT, "avatar_7_editeur_se.png") });
    await ps.keyboard.press("Escape");
    ok(await ps.locator("#dlg-avatar[open]").count() === 0 && await ps.locator("#av-nouveau").count() === 1, "Échap ferme l'éditeur sans rien enregistrer : le message de bienvenue reste");
    await ps.click("#av-garder"); await ps.waitForSelector("#btn-avatar-prog");
    ok(await ps.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "progression : pas de défilement horizontal");

    console.log("8. Interrupteur « avatar » éteint, visiteur d'un salon");
    const off = await nouveau();
    await off.page.route("**/config.js", r => r.fulfill({ contentType: "application/javascript", body: `window.QUOTIDIEN_CONFIG={supabaseUrl:"${BASE}",supabaseKey:"test",avatar:"aucun"};` }));
    await off.page.goto(BASE + "/?demo=1"); await off.page.waitForSelector("#ecran-accueil:not(.hidden)");
    ok(await off.page.locator("#btn-profil.hidden").count() === 1 && await off.page.locator("#btn-profil svg").count() === 0, "avatar: \"aucun\" → pas de profil en haut à droite");
    await off.page.click('#nav-bas [data-ecran="progression"]'); await off.page.waitForSelector("#ecran-progression .carte-xp");
    ok(await off.page.locator("#prog-personnage").count() === 0 && await off.page.locator(".av-objet").count() === 0 && await off.page.locator("#ecran-progression .carte-xp .niv").count() === 1, "progression inchangée : niveau sans personnage, aucun objet annoncé");
    const dm = await nouveau();
    await dm.page.route("**/config.js", r => r.fulfill({ contentType: "application/javascript", body: `window.QUOTIDIEN_CONFIG={supabaseUrl:"${BASE}",supabaseKey:"test",avatar:"demo"};` }));
    await dm.page.goto(BASE + "/?demo=1"); await dm.page.waitForSelector("#ecran-accueil:not(.hidden)");
    ok(await dm.page.locator("#btn-profil:not(.hidden) .avatar-svg").count() === 1, "avatar: \"demo\" → proposé en démo");

    ok(erreurs.length === 0, "aucune erreur JavaScript " + erreurs.join(" | "));
  } catch (e) { console.error(e); echecs++; }
  finally {
    await browser.close(); srv.kill();
    console.log(echecs ? `${echecs} échec(s)` : "Personnage (parcours) : tous les tests passent.");
    process.exit(echecs ? 1 : 0);
  }
})();
