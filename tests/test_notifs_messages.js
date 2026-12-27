// NOTIFICATIONS DE MESSAGES façon messagerie : pastille sur l'onglet Amis, bandeau, conversation en gras, et tout s'efface dès
// qu'on ouvre la conversation, même si le réseau est lent. Lancer : node tests/test_notifs_messages.js (environ 30 s)
const { chromium, devices } = require("playwright");
const { spawn } = require("child_process");
const path = require("path");
const PORT = 8855, BASE = `http://localhost:${PORT}`, G = require(path.join(__dirname, "..", "grilles.json"));
const CAPT = process.env.CAPTURES || path.join(__dirname, "..", "captures_tests");
let echecs = 0;
const ok = (c, m, d) => { console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
const db = async () => (await fetch(BASE + "/__test/db")).json();
const rpc = async (nom, params) => (await fetch(`${BASE}/rest/v1/rpc/${nom}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) })).json();
const attendre = async (f, ms = 13000) => { const fin = Date.now() + ms; for (;;) { const r = await f().catch(() => null); if (r || Date.now() > fin) return r; await new Promise(x => setTimeout(x, 60)); } };
(async () => {
  const srv = spawn("node", [path.join(__dirname, "serveur_test.js")], { env: { ...process.env, PORT: String(PORT) }, stdio: "inherit" });
  await new Promise(r => setTimeout(r, 800)); require("fs").mkdirSync(CAPT, { recursive: true });
  const browser = await chromium.launch(), erreurs = [];
  try {
    const cal = {}; G.forEach((g, i) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + i); cal[new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(d)] = g.id; });
    const session = await rpc("a_creer_session", { code: "code-test", p_nom: "Notifs", p_calendrier: cal });
    const joueur = async (pseudo, options) => { const ctx = await browser.newContext(options); await ctx.addInitScript(() => { try { localStorage.setItem("quotidien_regles_vues", "true"); } catch (e) {} }); const p = await ctx.newPage(); p.on("pageerror", e => erreurs.push(String(e)));
      const [{ id }] = await rpc("a_creer_participants", { code: "code-test", p_session: session.id, n: 1 }); await p.goto(`${BASE}/?p=${id}`); await p.waitForSelector("#nav-bas:not(.hidden)"); await p.click('#nav-bas [data-ecran="amis"]'); await p.fill("#amis-champ-pseudo", pseudo); await p.click("#amis-form-profil button[type=submit]"); await p.waitForSelector("#amis-code", { state: "attached" }); return p; };
    const [pa, pb] = await Promise.all([joueur("Alice", devices["iPhone 13"]), joueur("Bob", { ...devices["iPhone SE"], viewport: { width: 320, height: 568 } })]);
    const x = (await db()).amis_profils, A = x.find(y => y.pseudo === "Alice"), B = x.find(y => y.pseudo === "Bob"); await rpc("am_ajouter", { p_joueur: A.joueur, p_code: B.code }); await rpc("am_ajouter", { p_joueur: B.joueur, p_code: A.code });
    await pb.click('#nav-bas [data-ecran="accueil"]'); await pa.locator("#amis-zone li", { hasText: "Bob" }).locator(".btn-ecrire").click(); await pa.waitForSelector("#conv-champ");
    const dire = async (t) => { await pa.fill("#conv-champ", t); await pa.press("#conv-champ", "Enter"); }, pastille = () => pb.locator("#nav-non-lus:not(.hidden)");
    await dire("Tu fais un puissance 4 ?"); const t0 = Date.now(); await pb.waitForSelector("#nav-non-lus:not(.hidden)", { timeout: 15000 });
    console.log(`       pastille arrivée en ${Date.now() - t0} ms`); ok(await pastille().innerText() === "1" && /^\(1\)/.test(await pb.title()), "Bob, sur l'accueil : pastille « 1 » sur l'onglet Amis et dans le titre de la page");
    ok(/Alice[\s\S]*Tu fais un puissance 4/.test(await pb.locator(".annonce-msg").innerText()), "un bandeau montre qui écrit et le début du message"); await pb.waitForTimeout(400); await pb.screenshot({ path: path.join(CAPT, "msg_1_bandeau.png") });
    await pb.locator(".annonce-msg").waitFor({ state: "detached", timeout: 9000 }); ok(await pastille().count() === 1, "le bandeau s'en va seul, la pastille reste");
    await pb.click('#nav-bas [data-ecran="amis"]'); await pb.waitForSelector("[data-conv]"); const gras = () => pb.locator("[data-conv]").first().evaluate(e => Math.max(...[...e.querySelectorAll("*")].filter(y => /puissance 4/.test(y.textContent)).map(y => +getComputedStyle(y).fontWeight)));
    const g1 = await attendre(async () => await gras() >= 800 && await gras()); ok(g1 >= 800, "dans la liste, le message est en gras", g1); await pb.locator("[data-conv]").first().scrollIntoViewIfNeeded(); await pb.screenshot({ path: path.join(CAPT, "msg_2_gras.png") });
    await pb.route("**/rest/v1/rpc/**", async r => { await new Promise(z => setTimeout(z, 1500)); await r.continue().catch(() => {}); }); await pb.locator("[data-conv]").first().click(); await pb.waitForTimeout(150); ok(await pastille().count() === 0 && !/^\(/.test(await pb.title()), "dès qu'on appuie dessus, la pastille disparaît (réseau lent : 1,5 s)");
    await pb.waitForTimeout(4000); ok(await pastille().count() === 0, "elle ne revient pas pendant que le serveur se met à jour"); await pb.unrouteAll({ behavior: "ignoreErrors" });
    await dire("Alors ?"); await attendre(async () => /Alors/.test(await pb.locator("#conv-fil").innerText())); ok(await pastille().count() === 0 && await pb.locator(".annonce-msg").count() === 0, "conversation ouverte : le message suivant s'affiche, sans pastille ni bandeau");
    await pb.click("#conv-retour"); await pb.waitForSelector("[data-conv]"); await pb.waitForTimeout(2500); ok(await pastille().count() === 0 && !await pb.locator("[data-conv] .nb, [data-conv].neuf").count(), "de retour dans la liste : plus rien en gras");
    // Pendant une partie : Bob est sur la grille du jour. Le message passe en haut, sans gêner ni quitter le jeu.
    await pb.click('#nav-bas [data-ecran="accueil"]'); await pb.evaluate(() => { const b = document.querySelector("#btn-jouer, #carte-jour button"); b.click(); }); await pb.waitForSelector("#jeu:not(.hidden)");
    await dire("Tu joues ? J'ai gagné ma partie de dames contre Zoé"); await pb.waitForSelector(".annonce-msg", { timeout: 25000 }); await pb.waitForTimeout(350);
    const enJeu = await pb.locator(".annonce-msg").evaluate(e => { const r = e.getBoundingClientRect(), x = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { cl: e.classList.contains("en-jeu"), touche: e.contains(x), h: r.height, g: r.left, d: r.right, t: e.innerText }; });
    ok(enJeu.cl && !enJeu.touche && enJeu.h <= 44 && enJeu.g >= 0 && enJeu.d <= 320 && /Alice[\s\S]*Tu joues/.test(enJeu.t), "pendant la grille du jour : une ligne en haut dit qui écrit et quoi, et laisse passer les doigts", enJeu); await pb.screenshot({ path: path.join(CAPT, "msg_3_en_jeu.png") });
    await pb.locator(".annonce-msg").waitFor({ state: "detached", timeout: 9000 }); ok(await pb.locator("#jeu:not(.hidden)").count() === 1 && await pastille().innerText() === "1", "au bout de quelques secondes elle s'en va, la partie n'a pas bougé, la pastille attend");
    ok(erreurs.length === 0, "aucune erreur", erreurs.slice(0, 3));
  } catch (e) { console.log("  ÉCHEC (exception) " + e.message.split("\n").slice(0, 4).join(" / ") + (e.stack.match(/messages\.js:\d+/) || "")); echecs++; }
  await browser.close(); srv.kill(); console.log(echecs ? `\n${echecs} échec(s)` : "\nTout est bon"); process.exit(echecs ? 1 : 0);
})();
