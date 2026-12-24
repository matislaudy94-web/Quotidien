// Tests de bout en bout du SON (Playwright, Chromium en émulation iPhone) : musique d'ambiance (calme / express),
// tic-tac des dernières secondes, bruitages, réglages gardés sur l'appareil, fichiers chargés seulement si besoin.
// Lancer : node tests/test_son.js (environ 1 min 30 : le test attend la fin réelle d'un chrono de 30 s et d'un de 60 s).
// Ce test vérifie que les sons sont DÉCLENCHÉS au bon moment ; il n'écoute pas : le rendu sonore se juge à l'oreille.
const { chromium, devices } = require("playwright");
const { spawn } = require("child_process");
const path = require("path");
const PORT = 8781, BASE = `http://localhost:${PORT}`;
const G = require(path.join(__dirname, "..", "grilles.json"));
let echecs = 0;
const ok = (c, m) => { console.log((c ? "  OK   " : "  ÉCHEC ") + m); if (!c) echecs++; };
const rpc = async (nom, params) => (await fetch(`${BASE}/rest/v1/rpc/${nom}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) })).json();
const etat = (page) => page.evaluate(() => window.QuotidienSon.etat());
const noms = (e, depuis = 0) => e.bruitages.slice(depuis).map(b => b.nom);
const attendre = (page, f, arg, timeout = 8000) => page.waitForFunction(f, arg, { timeout }).then(() => true, () => false);

// Groupes du palier de Défi affiché (chaque mot appartient à une seule catégorie de la banque).
const groupesDefi = (page) => page.evaluate(() => {
  const cats = window.QUOTIDIEN_DEFI.categories, g = {};
  for (const b of document.querySelectorAll("#defi-plateau [data-mot]")) { const m = b.dataset.mot, c = cats.find(c => c.mots.includes(m)); (g[c.id] = g[c.id] || []).push(m); }
  return Object.values(g);
});

(async () => {
  const srv = spawn("node", [path.join(__dirname, "serveur_test.js")], { env: { ...process.env, PORT: String(PORT) }, stdio: "inherit" });
  await new Promise(r => setTimeout(r, 800));
  const browser = await chromium.launch();
  const erreurs = [];
  const nouveau = async (device = devices["iPhone 13"], avant) => {
    const ctx = await browser.newContext({ ...device });
    await ctx.addInitScript(() => { try { localStorage.setItem("quotidien_regles_vues", "true"); localStorage.setItem("quotidien_regles_vues_demo", "true"); } catch (e) {} });
    const page = await ctx.newPage(), sons = [];
    page.on("pageerror", e => erreurs.push(String(e)));
    page.on("console", m => { if (m.type() === "error" && !/401|Failed to load resource/.test(m.text())) erreurs.push(m.text()); });
    page.on("request", r => { if (/\/sons\//.test(r.url())) sons.push(r.url().split("/").pop()); });
    if (avant) await avant(page);
    return { ctx, page, sons };
  };
  try {
    const cal = {}; G.forEach((g, i) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + i); cal[new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(d)] = g.id; });
    const s = await rpc("a_creer_session", { code: "code-test", p_nom: "Son", p_calendrier: cal });
    const [{ id: A }, { id: B }, { id: C }] = await rpc("a_creer_participants", { code: "code-test", p_session: s.id, n: 3 });

    console.log("1. Ouverture : rien avant le premier toucher");
    const { page: pa, sons: sa } = await nouveau();
    await pa.goto(`${BASE}/?p=${A}`); await pa.waitForSelector("#carte-defi");
    await pa.waitForTimeout(600);
    let e = await etat(pa);
    ok(sa.length === 0 && e.contexte === null, "aucun fichier de musique téléchargé ni son préparé avant le premier toucher");
    ok(await pa.locator("#btn-son").isVisible() && (await pa.locator("#btn-son").innerText()).includes("🔊"), "bouton « Son » dans l'en-tête, son activé par défaut");
    const taille = await pa.locator("#btn-son").boundingBox();
    ok(taille.width >= 44 && taille.height >= 44, "bouton « Son » : zone tactile d'au moins 44 px");

    console.log("2. Musique calme dès le premier toucher");
    await pa.click('#nav-bas [data-ecran="accueil"]'); await pa.waitForSelector("#btn-defi");
    ok(await attendre(pa, () => window.QuotidienSon.etat().musique === "calme"), "après le premier toucher, la musique calme démarre");
    e = await etat(pa);
    ok(e.contexte === "running" && sa.join() === "ambiance.mp3", "seul le fichier de la musique calme est téléchargé (" + sa.join() + ")");

    // En parallèle (le chrono dure 60 s) : entraînement seul du petit bac sur un autre téléphone.
    const { page: pb } = await nouveau();
    await pb.goto(`${BASE}/?p=${B}`); await pb.waitForSelector("#carte-defi");
    await pb.click("#btn-bac"); await pb.waitForSelector("#bac-solo"); await pb.click("#bac-solo"); await pb.waitForSelector("#bac-reste");
    const departBac = Date.now();

    console.log("3. Défi express : musique rapide et bruitages");
    await pa.click("#btn-defi"); await pa.waitForSelector("#defi-solo");
    ok(await attendre(pa, () => window.QuotidienSon.etat().chargees.includes("express")), "écran du Défi : la musique express est préparée avant la partie");
    ok((await etat(pa)).musique === "calme", "tant que la partie n'a pas commencé, la musique reste calme");
    await pa.click("#defi-solo"); await pa.waitForSelector("#defi-plateau [data-mot]");
    ok(await attendre(pa, () => window.QuotidienSon.etat().musique === "express"), "partie lancée : la musique express remplace la musique calme");
    let gr = await groupesDefi(pa);
    for (const m of gr[0]) await pa.click(`#defi-plateau [data-mot="${m}"]`);
    await pa.waitForTimeout(300);
    ok(noms(await etat(pa)).includes("bon"), "groupe trouvé : bruitage « bon »");
    for (const m of gr[1]) await pa.click(`#defi-plateau [data-mot="${m}"]`);
    await pa.waitForTimeout(300);
    ok(noms(await etat(pa)).includes("palier"), "palier réussi : bruitage « palier »");
    await pa.waitForTimeout(1000); await pa.waitForSelector("#defi-plateau [data-mot]");
    gr = await groupesDefi(pa);
    await pa.click(`#defi-plateau [data-mot="${gr[0][0]}"]`); await pa.click(`#defi-plateau [data-mot="${gr[1][0]}"]`);
    await pa.waitForTimeout(300);
    e = await etat(pa);
    ok(noms(e).includes("faux"), "erreur : bruitage « faux »");
    ok(!noms(e).includes("tic") && e.urgent === false && e.vitesse === 1, "loin de la fin : pas de tic-tac, musique à vitesse normale");

    console.log("4. Dernières secondes : tic-tac, musique accélérée, fin du temps");
    ok(await attendre(pa, () => { const r = window.__resteDefi(); return r != null && r < 5000; }, null, 40000), "le chrono arrive dans ses dernières secondes");
    e = await etat(pa);
    const tics = e.bruitages.filter(b => b.nom === "tic");
    ok(tics.length >= 3 && tics[0].valeur === 8 && tics.every((t, i) => !i || t.valeur === tics[i - 1].valeur - 1) && tics.every(t => t.joue), "un tic-tac par seconde à partir de 8 s (" + tics.map(t => t.valeur).join(", ") + ")");
    ok(e.urgent === true && e.vitesse > 1.03, "musique express accélérée dans les dernières secondes (× " + (e.vitesse || 0).toFixed(2) + ")");
    await pa.waitForSelector("#fin-rejouer", { timeout: 15000 });
    e = await etat(pa);
    const fin = e.bruitages.filter(b => b.nom === "tic" || b.nom === "fin").map(b => b.nom === "fin" ? "fin" : b.valeur);
    ok(fin.slice(-2).join() === "1,fin", "à zéro : dernier tic à 1 s puis bruitage de fin du temps (" + fin.slice(-4).join(", ") + ")");
    ok(await attendre(pa, () => window.QuotidienSon.etat().musique === "calme") && (await etat(pa)).urgent === false, "partie finie : retour à la musique calme");

    console.log("5. Réglages : coupure à tout moment, mémorisés");
    await pa.click("#btn-son"); await pa.waitForSelector("#dlg-son[open]");
    ok(await pa.locator('#dlg-son [data-son="musique"]').getAttribute("aria-checked") === "true" && await pa.locator('#dlg-son [data-son="bruitages"]').getAttribute("aria-checked") === "true", "les deux réglages sont affichés activés");
    await pa.click('#dlg-son [data-son="musique"]');
    ok(await attendre(pa, () => window.QuotidienSon.etat().musique === null) && await pa.locator('#dlg-son [data-son="musique"]').getAttribute("aria-checked") === "false", "musique coupée d'un toucher");
    ok((await pa.locator("#btn-son").innerText()).includes("🔊"), "les bruitages restent actifs : le bouton reste 🔊");
    await pa.click('#dlg-son [data-son="bruitages"]');
    ok((await pa.locator("#btn-son").innerText()).includes("🔇") && /coupé/.test(await pa.locator("#btn-son").getAttribute("aria-label")), "tout coupé : le bouton passe à 🔇");
    ok(JSON.stringify(await pa.evaluate(() => JSON.parse(localStorage.getItem("quotidien_son")))) === JSON.stringify({ musique: false, bruitages: false }), "réglages gardés sur l'appareil (quotidien_son)");
    await pa.click("#dlg-son [data-close]");
    sa.length = 0;
    await pa.reload(); await pa.waitForSelector("#carte-defi");
    ok((await pa.locator("#btn-son").innerText()).includes("🔇"), "après rechargement : le son reste coupé");
    await pa.click('#nav-bas [data-ecran="accueil"]'); await pa.waitForSelector("#btn-defi"); await pa.waitForTimeout(500);
    e = await etat(pa);
    ok(sa.length === 0 && e.contexte === null, "son coupé : aucun fichier téléchargé, rien de préparé");
    await pa.click("#btn-son"); await pa.click('#dlg-son [data-son="musique"]');
    ok(await attendre(pa, () => window.QuotidienSon.etat().musique === "calme"), "musique réactivée : elle repart aussitôt");
    ok((await pa.locator("#btn-son").innerText()).includes("🔊"), "le bouton repasse à 🔊");
    await pa.click("#dlg-son [data-close]");
    await pa.click("#btn-intrus"); await pa.waitForSelector("#intrus-go, #ecran-intrus [data-mot]");
    if (await pa.locator("#intrus-go").count()) await pa.click("#intrus-go");
    await pa.waitForSelector("#ecran-intrus [data-mot]:not([disabled])");
    await pa.locator("#ecran-intrus [data-mot]").first().click(); await pa.waitForTimeout(200);
    e = await etat(pa);
    ok(e.bruitages.length === 1 && /bon|faux/.test(e.bruitages[0].nom) && e.bruitages[0].joue === false, "bruitages coupés : la réponse au mot intrus ne produit aucun son");

    console.log("6. Grille du jour : bruitages, en-tête sur petit écran");
    const { page: pc } = await nouveau(devices["iPhone SE"]);
    await pc.goto(`${BASE}/?p=${C}`); await pc.waitForSelector("#btn-jouer"); await pc.click("#btn-jouer"); await pc.waitForSelector("#plateau .tile");
    const boutons = await pc.$$eval("header .icon-btn:not(.hidden)", t => t.map(b => { const r = b.getBoundingClientRect(), a = getComputedStyle(b, "::after"), z = a.content !== "none";
      // « Quitter » est petit (30 px de haut) : sa zone de toucher, elle, est agrandie par ::after.
      return { id: b.id, l: r.width - (z ? parseFloat(a.left) + parseFloat(a.right) : 0), h: r.height - (z ? parseFloat(a.top) + parseFloat(a.bottom) : 0), haut: r.height, d: r.right }; }));
    const largeur = await pc.evaluate(() => ({ page: document.documentElement.scrollWidth, ecran: innerWidth, logo: document.querySelector(".logo").getBoundingClientRect().width }));
    ok(boutons.length === 3 && boutons.every(b => b.l >= 44 && b.h >= 44 && b.d <= largeur.ecran) && boutons[0].haut <= 32 && largeur.page <= largeur.ecran && largeur.logo > 20,
      "iPhone SE, partie en cours : 3 boutons à la zone de toucher de 44 px (« Quitter », petit : 30 px de haut ; son ; règles), logo réduit, aucun débordement (" + boutons.map(b => b.id).join(", ") + ")");
    const mots = await pc.$$eval("#plateau .tile", t => t.map(x => x.textContent.trim()));
    const duJour = G.find(g => g.groupes.flatMap(x => x.mots).sort().join() === mots.slice().sort().join());
    ok(!!duJour, "grille du jour reconnue à l'écran");
    const toucher = async (liste) => { if (await pc.locator("#plateau .tile.sel").count()) await pc.click("#btn-effacer"); for (const m of liste) await pc.locator("#plateau .tile", { hasText: new RegExp("^\\s*" + m.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*$") }).click(); await pc.click("#btn-valider"); await pc.waitForTimeout(500); };
    await toucher(duJour.groupes[0].mots.slice(0, 3).concat(duJour.groupes[1].mots[0]));
    ok(noms(await etat(pc)).join() === "faux", "grille : mauvais groupe, bruitage « faux »");
    await toucher(duJour.groupes[0].mots);
    ok(noms(await etat(pc)).join() === "faux,bon", "grille : groupe trouvé, bruitage « bon »");
    for (const g of duJour.groupes.slice(1)) await toucher(g.mots);
    await pc.waitForSelector("#fin:not(.hidden)", { timeout: 8000 });
    ok(noms(await etat(pc)).slice(-1)[0] === "victoire", "grille réussie : bruitage « victoire »");
    ok((await etat(pc)).musique === "calme", "pendant la grille : musique calme");

    console.log("7. Petit bac (entraînement seul) : tic-tac des 10 dernières secondes");
    await pb.waitForSelector("#bac-reste", { state: "detached", timeout: Math.max(5000, 66000 - (Date.now() - departBac)) }).catch(() => {});
    e = await etat(pb);
    const ticsBac = e.bruitages.filter(b => b.nom === "tic").map(b => b.valeur);
    ok(ticsBac.join() === "10,9,8,7,6,5,4,3,2,1", "petit bac : un tic-tac par seconde de 10 à 1 (" + ticsBac.join(", ") + ")");
    ok(noms(e).slice(-1)[0] === "fin" && noms(e).filter(n => n === "fin").length === 1, "petit bac : bruitage de fin du temps, une seule fois");
    ok(e.mode === "bac", "petit bac : sa propre musique (l'express est réservée au Défi)");

    console.log("8. Fichiers de musique indisponibles : le jeu continue");
    const { page: pd, sons: sd } = await nouveau(devices["iPhone 13"], (page) => page.route("**/sons/**", r => r.abort()));
    await pd.goto(`${BASE}/?demo=1`); await pd.waitForSelector("#carte-defi");
    await pd.click('#nav-bas [data-ecran="accueil"]'); await pd.waitForSelector("#btn-defi"); await pd.click("#btn-defi"); await pd.waitForSelector("#defi-solo");
    await pd.click("#defi-solo"); await pd.waitForSelector("#defi-plateau [data-mot]");
    gr = await groupesDefi(pd);
    for (const m of gr[0]) await pd.click(`#defi-plateau [data-mot="${m}"]`);
    await pd.waitForTimeout(400);
    e = await etat(pd);
    ok(sd.length >= 1 && e.musique === null && e.chargees.length === 0 && noms(e).includes("bon") && e.bruitages.every(b => b.joue), "sans les fichiers : pas de musique, les bruitages et la partie fonctionnent");

    ok(erreurs.length === 0, "aucune erreur JavaScript " + erreurs.join(" | "));
  } catch (e) { console.error(e); echecs++; }
  finally {
    await browser.close(); srv.kill();
    console.log(echecs ? `${echecs} échec(s)` : "Son : tous les tests passent.");
    process.exit(echecs ? 1 : 0);
  }
})();
