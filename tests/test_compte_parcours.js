// COMPTES, de bout en bout : créer, retrouver son profil sur un autre téléphone, deux téléphones à la fois, sans réseau,
// mot de passe oublié, déconnexion, suppression. Lancer : node tests/test_compte_parcours.js (environ 1 min)
const { chromium, devices } = require("playwright");
const { spawn } = require("child_process");
const path = require("path");
const PORT = 8853, BASE = `http://localhost:${PORT}`, G = require(path.join(__dirname, "..", "grilles.json"));
const CAPT = process.env.CAPTURES || path.join(__dirname, "..", "captures_tests");
let echecs = 0;
const ok = (c, m, d) => { console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
const db = async () => (await fetch(BASE + "/__test/db")).json();
const rpc = async (nom, params) => (await fetch(`${BASE}/rest/v1/rpc/${nom}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) })).json();
const attendre = async (f, ms = 12000) => { const fin = Date.now() + ms; for (;;) { const r = await f().catch(() => null); if (r || Date.now() > fin) return r; await new Promise(x => setTimeout(x, 80)); } };
const lire = (p, k) => p.evaluate((k) => { const t = localStorage.getItem(k); try { return JSON.parse(t); } catch (e) { return t; } }, k), poser = (p, k, v) => p.evaluate(([k, v]) => localStorage.setItem(k, JSON.stringify(v)), [k, v]);
(async () => {
  const srv = spawn("node", [path.join(__dirname, "serveur_test.js")], { env: { ...process.env, PORT: String(PORT) }, stdio: "inherit" });
  await new Promise(r => setTimeout(r, 800)); require("fs").mkdirSync(CAPT, { recursive: true });
  const browser = await chromium.launch(), erreurs = []; let session, attendue = false;
  const telephone = async (options, url) => { const ctx = await browser.newContext(options); await ctx.addInitScript(() => { try { localStorage.setItem("quotidien_regles_vues", "true"); } catch (e) {} });
    const p = await ctx.newPage(); p.on("pageerror", e => erreurs.push(String(e))); p.on("console", m => { if (m.type() === "error" && !attendue) erreurs.push(m.text()); }); await p.goto(BASE + "/" + (url || "")); await p.waitForSelector("#nav-bas:not(.hidden)"); return p; };
  const photo = (p, n) => p.screenshot({ path: path.join(CAPT, "cpt_" + n + ".png") }), prog = (p) => p.click('#nav-bas [data-ecran="progression"]');
  const bouton = (p, t) => p.locator("#dlg-joueur .btn", { hasText: t }), petit = { ...devices["iPhone SE"], viewport: { width: 320, height: 568 } };
  const tient = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll("#dlg-joueur[open] *, #compte-zone *, #accueil-compte *")].every(x => { const r = x.getBoundingClientRect(); return !r.width || (r.right <= innerWidth + 1 && r.left >= -1); }));
  const connecter = async (p, nom, mdp) => { await p.fill("#cpt-nom", nom); await p.fill("#cpt-mdp", mdp); await p.press("#cpt-mdp", "Enter"); };
  const ouvert = (p) => attendre(async () => await p.evaluate(() => { const e = window.QuotidienCompte && window.QuotidienCompte.etat(); return e && !e.expire; }) && await p.locator("#nav-bas:not(.hidden)").count());
  try {
    const cal = {}; G.forEach((g, i) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + i); cal[new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(d)] = g.id; });
    session = await rpc("a_creer_session", { code: "code-test", p_nom: "Comptes", p_calendrier: cal });
    const ids = (await rpc("a_creer_participants", { code: "code-test", p_session: session.id, n: 3 })).map(x => x.id);

    console.log("1. Créer un compte");
    const a = await telephone(devices["iPhone 13"], "?p=" + ids[0]), J = "quotidien_journal_" + ids[0], jour = (n) => ({ grille: "essai-" + n, jour: "2026-12-2" + n, gagne: true, difficulte: "facile", groupes: 4, erreurs: 0, t: n });
    await poser(a, J, [jour(1)]); await a.reload(); await a.waitForSelector("#accueil-compte .btn"); ok(await tient(a), "l'accueil propose le compte, sans rien imposer"); await a.locator("#accueil-compte").screenshot({ path: path.join(CAPT, "cpt_1_accueil.png") });
    const joueurA = await lire(a, "quotidien_appareil"), xpA = await a.locator("#carte-xp .xp-txt").innerText();
    await a.click('#accueil-compte [data-compte="creer"]'); await a.fill("#cpt-nom", "ma"); await a.fill("#cpt-mdp", "secret1"); await bouton(a, "Créer mon compte").click(); ok(await attendre(async () => /3 à 16/.test(await a.locator("#joueur-err").innerText())), "nom trop court : la raison est écrite, rien n'est perdu");
    await a.fill("#cpt-nom", "Matis"); await photo(a, "2_creer"); await a.press("#cpt-mdp", "Enter"); await a.waitForSelector("#cpt-code"); const code = await a.locator("#cpt-code").innerText(); await photo(a, "3_secours");
    ok(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(code), "le code de secours s'affiche une fois"); await bouton(a, "C'est noté").click();
    let c = (await db()).comptes[0]; ok(c.joueur === joueurA && c.participant === ids[0] && c.donnees[J].length === 1 && !Object.keys(c.donnees).some(k => /appareil|_pid|_file|compte/.test(k)), "le compte garde l'identité et la progression, pas ce qui est propre au téléphone", Object.keys(c.donnees));
    ok(await a.locator("#accueil-compte").isHidden(), "l'invitation disparaît de l'accueil"); await prog(a); ok(/Matis[\s\S]*enregistrée automatiquement/.test(await a.locator("#compte-zone").innerText())); await a.locator("#compte-zone").scrollIntoViewIfNeeded(); await photo(a, "4_progression");

    console.log("2. Retrouver son profil sur un autre téléphone");
    const b = await telephone(petit, "?p=" + ids[1]); await poser(b, "quotidien_journal_" + ids[1], [jour(7)]); await b.reload(); await b.click('#accueil-compte [data-compte="connecter"]');
    ok(/mis de côté/.test(await b.locator("#dlg-joueur").innerText()) && await tient(b), "prévenu : le profil d'ici est mis de côté (tient à 320 px)"); await photo(b, "5_connexion_320"); const joueurB = await lire(b, "quotidien_appareil");
    await connecter(b, "matis", "faux123"); ok(await attendre(async () => /ne correspondent pas/.test(await b.locator("#joueur-err").innerText())), "mauvais mot de passe : refusé");
    await connecter(b, "matis", "secret1"); await ouvert(b); await b.waitForSelector("#carte-xp .xp-txt");
    ok(await b.locator("#carte-xp .xp-txt").innerText() === xpA && await lire(b, "quotidien_appareil") === joueurA && await lire(b, "quotidien_pid") === ids[0], "même niveau, même joueur (amis, messages), même grille du jour", [xpA, await b.locator("#carte-xp .xp-txt").innerText()]);
    await b.goto(BASE + "/?p=" + ids[1]); await b.waitForSelector("#nav-bas:not(.hidden)"); ok(await lire(b, "quotidien_pid") === ids[0] && b.url().includes(ids[0]), "un ancien lien personnel ne fait pas perdre le compte");

    console.log("3. Deux téléphones en même temps");
    await poser(a, J, [jour(1), jour(2)]); await poser(b, J, [jour(1), jour(3)]); await a.evaluate(() => window.QuotidienCompte.sauver()); ok(await b.evaluate(() => window.QuotidienCompte.sauver()), "le deuxième enregistre aussi");
    c = (await db()).comptes[0]; ok(c.donnees[J].map(x => x.t).sort().join() === "1,2,3", "les parties des deux téléphones sont réunies", c.donnees[J].map(x => x.t));
    await a.reload(); await a.waitForSelector("#nav-bas:not(.hidden)"); ok((await lire(a, J)).length === 3, "à la réouverture, le premier les a toutes");
    const f = await a.evaluate(() => window.QuotidienCompte._fusion({ r: 5, l: [1], s: "a", o: { x: 1, y: 1 }, z: 1 }, { r: 9, l: [1, 2], s: "a", o: { x: 2, y: 1 } }, { r: 7, l: [1, 3], s: "b", o: { x: 1, y: 4 }, z: 1 }));
    ok(JSON.stringify(f) === JSON.stringify({ r: 9, l: [1, 3, 2], s: "b", o: { x: 2, y: 4 } }), "fusion : meilleur record, listes réunies, changement d'un seul côté repris, effacement respecté", f);
    await poser(a, J, [1, 2, 3, 4].map(jour)); ok(await attendre(async () => (await db()).comptes[0].donnees[J].length === 4, 12000), "une nouvelle partie part toute seule en quelques secondes");

    console.log("4. Sans réseau");
    attendue = true; await a.route("**/rest/v1/rpc/cp_*", r => r.abort()); await poser(a, J, [1, 2, 3, 4, 5].map(jour)); const t0 = Date.now(); await a.reload(); await a.waitForSelector("#nav-bas:not(.hidden)");
    ok(Date.now() - t0 < 6000 && (await lire(a, J)).length === 5, "le jeu s'ouvre avec les données du téléphone", Date.now() - t0); await prog(a); await a.click('[data-compte="sortir"]'); await bouton(a, "Se déconnecter").click();
    ok(await attendre(async () => /non enregistrées/.test(await a.locator("#joueur-titre").innerText())), "se déconnecter sans réseau : prévenu avant de perdre des parties"); await photo(a, "6_non_enregistre"); await bouton(a, "Annuler").click(); await a.unroute("**/rest/v1/rpc/cp_*"); attendue = false;
    ok(await attendre(async () => (await db()).comptes[0].donnees[J].length === 5), "le réseau revient : la partie est enregistrée");

    console.log("5. Se déconnecter, mot de passe oublié, supprimer");
    await prog(b); await b.click('[data-compte="sortir"]'); await bouton(b, "Se déconnecter").click(); await attendre(async () => await lire(b, "quotidien_pid") === ids[1] && await b.locator("#accueil-compte .btn").count());
    ok(await lire(b, "quotidien_appareil") === joueurB && (await lire(b, "quotidien_journal_" + ids[1]))[0].t === 7 && await lire(b, J) === null, "le profil d'avant revient, celui du compte quitte le téléphone");
    await b.click('#accueil-compte [data-compte="connecter"]'); await b.fill("#cpt-nom", "Matis"); await bouton(b, "Mot de passe oublié").click(); ok(await b.inputValue("#cpt-nom") === "Matis" && await tient(b), "mot de passe oublié : le nom déjà tapé est gardé"); await b.fill("#cpt-secours", code.toLowerCase()); await b.fill("#cpt-mdp", "nouveau1"); await photo(b, "7_oublie_320"); await bouton(b, "Changer le mot de passe").click();
    await b.waitForSelector("#cpt-code"); ok(await b.locator("#cpt-code").innerText() !== code, "un nouveau code de secours est donné"); await bouton(b, "C'est noté").click(); await b.waitForTimeout(500); await ouvert(b); await attendre(async () => (await lire(b, J)).length === 5); ok((await lire(b, J)).length === 5, "profil retrouvé avec le code de secours");
    await a.reload(); await a.waitForSelector("#accueil-compte .btn"); ok(/session est fermée/.test(await a.locator("#accueil-compte").innerText()) && (await lire(a, J)).length === 5, "l'autre téléphone doit se reconnecter ; ses données restent"); await a.click('#accueil-compte [data-compte="connecter"]'); await connecter(a, "Matis", "nouveau1"); ok(await ouvert(a), "reconnecté");
    await a.waitForTimeout(400); await prog(a); await a.click('[data-compte="supprimer"]'); await a.fill("#cpt-mdp", "nouveau1"); await bouton(a, "Supprimer le compte").click(); ok(await attendre(async () => (await db()).comptes.length === 0) && (await lire(a, J)).length === 5 && await attendre(async () => /Créer mon compte/.test(await a.locator("#compte-zone").innerText())), "compte supprimé du serveur, progression gardée ici");

    console.log("6. Joueur venu par le lien d'un ami");
    const s = (await rpc("p4_creer", { p_joueur: "appareilalice", p_pseudo: "Alice", p_duree: 0 })).code, ctx = await browser.newContext(petit), v = await ctx.newPage(); v.on("pageerror", e => erreurs.push(String(e))); await v.goto(`${BASE}/?puissance=${s}`); await v.waitForSelector("#p4-pseudo, #ecran-puissance input");
    ok(await v.evaluate(() => window.QuotidienCompte.etat()) === null, "il joue sans compte, comme avant");
    ok(erreurs.length === 0, "aucune erreur dans les consoles", erreurs.slice(0, 4));
  } catch (e) { console.log("  ÉCHEC (exception) " + e.message.split("\n").slice(0, 5).join(" / ") + (e.stack.match(/parcours\.js:\d+/) || "")); echecs++; if (erreurs.length) console.log(erreurs.slice(0, 5)); }
  await browser.close(); srv.kill(); console.log(echecs ? `\n${echecs} échec(s)` : "\nTout est bon"); process.exit(echecs ? 1 : 0);
})();
