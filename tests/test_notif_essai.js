// NOTIFICATION D'ESSAI (fenêtre 🔊) : la demander, quitter Quotidien, revenir, dire ce qui s'est affiché.
// Lancer : node tests/test_notif_essai.js (démarre lui-même le serveur de test local, moins d'une minute).
// 1. La fonction d'envoi (index.ts), avec une fausse base et un faux service. 2. Le parcours sur iPhone installé.
// 3. Les cas qui ratent. 4. Android : le vrai sw.js reçoit le message dans Chromium et la page le sait.
// Ce que ce test ne peut PAS vérifier : l'affichage réel en haut de l'écran d'un téléphone. Côté base : test_notif_essai_sql.js.
const { chromium, devices } = require("playwright");
const { spawn } = require("child_process");
const fs = require("fs"), path = require("path");
const RACINE = path.join(__dirname, ".."), PORT = 8983, BASE = `http://localhost:${PORT}`, G = require(path.join(RACINE, "grilles.json"));
const CAPT = process.env.CAPTURES || path.join(RACINE, "captures_tests");
let echecs = 0;
const ok = (c, m, d) => { console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
const db = async () => (await fetch(BASE + "/__test/db")).json();
const essai = (etat) => fetch(`${BASE}/__test/essai?etat=${etat}`);
const rpc = async (nom, params) => (await fetch(`${BASE}/rest/v1/rpc/${nom}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) })).json();

async function testerFonction() {
  console.log("1. La fonction d'envoi");
  const { stripTypeScriptTypes } = require("module"), os = require("os"), crypto = require("crypto");
  if (!stripTypeScriptTypes) return console.log("       non rejouée : il faut Node 22.13 ou plus récent");
  const D = path.join(RACINE, "supabase", "functions", "notif-quotidien"), T = fs.mkdtempSync(path.join(os.tmpdir(), "essai-"));
  fs.writeFileSync(path.join(T, "index.mjs"), stripTypeScriptTypes(fs.readFileSync(path.join(D, "index.ts"), "utf8")).replace("./push.js", "./push.mjs")); fs.copyFileSync(path.join(D, "push.js"), path.join(T, "push.mjs"));
  let repondre = null, liste = [], statut = 201; const vrai = global.fetch, appels = [], envois = [], P = await import(path.join(T, "push.mjs")), cles = await P.creerCles();
  const ec = crypto.createECDH("prime256v1"); ec.generateKeys(); const u = (x) => Buffer.from(x).toString("base64url"), tel = { endpoint: "https://web.push.apple.com/moi", p256dh: u(ec.getPublicKey()), auth: u(crypto.randomBytes(16)), p: "PB" };
  global.Deno = { env: { get: () => "http://base" }, serve: (f) => { repondre = f; } };
  global.fetch = async (url, o) => { const m = /\/rpc\/(\w+)$/.exec(url); if (!m) { envois.push(o.headers); return { status: statut, text: async () => '{"reason":"BadDeviceToken"}' }; }
    appels.push([m[1], JSON.parse(o.body)]); return { ok: true, json: async () => m[1] === "n_cles" ? { ok: true, ...cles, contact: "https://exemple.fr/" } : { ok: true, appareils: liste } }; };
  const demander = async (corps) => { appels.length = envois.length = 0; const t = Date.now(), r = await repondre(new Request("http://x/", { method: "POST", headers: { "x-notif-secret": "s".repeat(48) }, body: JSON.stringify(corps) })); return { duree: Date.now() - t, ...(await r.json()) }; };
  try {
    await import(path.join(T, "index.mjs")); liste = [tel];
    let r = await demander({ genre: "essai", numero: 7, attente: 1 }); const noms = () => appels.map(a => a[0]).join(), res = () => appels.find(a => a[0] === "n_essai_resultat")[1];
    ok(r.envoyees === 1 && r.duree >= 990 && noms() === "n_cles,n_essai,n_essai_resultat" && appels[1][1].p_numero === 7 && res().p_resultat === "ok", "l'essai attend le temps demandé, part, et rend compte ; ni la grille du jour ni les parties ne sont touchées", [r, noms()]);
    ok(envois[0].Urgency === "high" && envois[0].TTL === "60" && envois[0].Topic.length % 4 === 0, "urgent, valable une minute, avec un sujet qu'Apple accepte", envois[0].Topic);
    statut = 410; r = await demander({ genre: "essai", numero: 8 }); ok(r.mortes === 1 && res().p_resultat === "morte", "téléphone désinscrit : « morte »");
    statut = 403; r = await demander({ genre: "essai", numero: 9 }); ok(res().p_resultat === "refus" && /403 BadDeviceToken/.test(res().p_raison), "refus du service : la raison est gardée", res());
    liste = []; r = await demander({ genre: "essai", numero: 9 }); ok(r.envoyees === 0 && !envois.length && noms() === "n_cles,n_essai", "essai déjà parti ou trop vieux : rien n'est envoyé");
  } finally { global.fetch = vrai; delete global.Deno; fs.rmSync(T, { recursive: true, force: true }); }
}

// Faux service de notification : l'abonnement survit au rechargement. « Quitter » l'application : la page se dit cachée.
function fauxNavigateur({ installe }) {
  let abonnement = null, cachee = false; try { abonnement = JSON.parse(localStorage.getItem("__ab")); } catch (e) {}
  if (installe) Object.defineProperty(navigator, "standalone", { value: true, configurable: true });
  const N = function () {}; N.requestPermission = () => Promise.resolve("granted"); N.permission = "granted"; Object.defineProperty(window, "Notification", { value: N, configurable: true });
  const objet = (a) => a && { endpoint: a.endpoint, options: {}, toJSON: () => a, unsubscribe: () => { abonnement = null; localStorage.removeItem("__ab"); return Promise.resolve(true); } };
  if (window.PushManager) { PushManager.prototype.getSubscription = () => Promise.resolve(objet(abonnement));
    PushManager.prototype.subscribe = () => { abonnement = { endpoint: "https://fcm.googleapis.com/fcm/send/appareil-" + Math.random().toString(36).slice(2, 10), keys: { p256dh: "B" + "a".repeat(86), auth: "c".repeat(22) } }; localStorage.setItem("__ab", JSON.stringify(abonnement)); return Promise.resolve(objet(abonnement)); }; }
  Object.defineProperty(document, "hidden", { get: () => cachee, configurable: true });
  window.__quitter = (v) => { cachee = v; document.dispatchEvent(new Event("visibilitychange")); };
}

(async () => {
  await testerFonction();
  const srv = spawn("node", [path.join(__dirname, "serveur_test.js")], { env: { ...process.env, PORT: String(PORT) }, stdio: "inherit" });
  await new Promise(r => setTimeout(r, 800)); fs.mkdirSync(CAPT, { recursive: true });
  const browser = await chromium.launch(), erreurs = []; let complet = null;
  try {
    await fetch(`${BASE}/__test/interrupteurs?notification=tous&comptes=tous`);
    const cal = {}; G.forEach((g, i) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + i); cal[new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(d)] = g.id; });
    const session = await rpc("a_creer_session", { code: "code-test", p_nom: "Essai", p_calendrier: cal });
    const joueur = async (appareil, faux, nav = browser) => {
      const ctx = await nav.newContext({ ...devices[appareil] }); await ctx.addInitScript(() => { localStorage.setItem("quotidien_regles_vues", "true"); localStorage.setItem("quotidien_compte_plus_tard", "1"); }); await ctx.addInitScript(fauxNavigateur, faux);
      const p = await ctx.newPage(); p.on("pageerror", e => erreurs.push(String(e))); p.on("console", m => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) erreurs.push(m.text()); });
      [{ id: p.pid }] = await rpc("a_creer_participants", { code: "code-test", p_session: session.id, n: 1 });
      p.titre = () => p.locator("#essai-titre").innerText(); p.dit = async () => (await p.locator("#dlg-essai").innerText()).replace(/\s+/g, " ");
      p.attendreTitre = (t) => p.waitForFunction((x) => document.getElementById("dlg-essai").open && document.getElementById("essai-titre").textContent === x, t, { timeout: 8000 });
      p.choisir = (id) => p.click(`#essai-actions [data-essai="${id}"]`); p.recevoir = () => p.evaluate(async () => (await caches.open("essai-notif")).put("recu", new Response(String(Date.now()))));
      p.capture = async (n) => { await p.waitForTimeout(350); await p.screenshot({ path: path.join(CAPT, "notif_essai_" + n + ".png") }); };
      p.ouvrir = async () => { await p.goto(`${BASE}/?p=${p.pid}`); await p.waitForSelector("#nav-bas:not(.hidden)"); };
      p.lancer = async () => { await essai("effacer"); if (!await p.locator("#dlg-essai").evaluate(d => d.open)) { if (!await p.locator("#dlg-son").evaluate(d => d.open)) await p.click("#btn-son"); await p.click("#btn-essai-notif"); } await p.choisir("lancer"); await p.waitForSelector("#essai-secondes"); };
      await p.ouvrir(); return p;
    };

    console.log("2. Le parcours, sur iPhone installé");
    const p = await joueur("iPhone 13", { installe: true });
    await p.click("#btn-son"); ok(await p.locator("#btn-essai-notif").isHidden(), "notifications pas encore activées : pas de bouton d'essai");
    await p.click("#reglage-notif-parties"); await p.waitForSelector("#btn-essai-notif:not(.hidden)"); ok((await p.locator("#btn-essai-notif").boundingBox()).height >= 44, "une fois activées : « Envoyer une notification d'essai » apparaît"); await p.capture("1_reglages");
    await p.click("#btn-essai-notif"); let t = await p.dit(); ok(/Quitte Quotidien tout de suite/.test(t) && /écran d'accueil de ton téléphone/.test(t) && !(await p.locator("#dlg-son").evaluate(d => d.open)), "l'essai est expliqué en trois étapes"); await p.capture("2_explication");
    await p.lancer(); ok(await p.titre() === "C'est parti !" && /Quitte Quotidien maintenant/.test(await p.dit()) && /^([1-9]|10)$/.test(await p.locator("#essai-secondes").innerText()), "la demande est reçue : « Quitte Quotidien maintenant », et le temps qui reste"); await p.capture("3_attente");
    const l = (await db()).notif_essais; ok(l.length === 1 && l[0].endpoint === (await db()).notif_abonnements[0].endpoint, "un seul essai demandé, pour cet appareil");
    await p.evaluate(() => __quitter(true)); await p.waitForTimeout(1200); await p.recevoir(); await essai("ok");
    await p.ouvrir(); await p.attendreTitre("Tu l'as vu ?"); ok(await p.locator("#essai-actions button").count() === 3, "la notification touchée rouvre Quotidien : « Tu l'as vu ? », trois réponses"); await p.capture("4_question");
    await p.choisir("vu"); await p.attendreTitre("Tout est bon !"); await p.choisir("fermer"); await p.ouvrir(); await p.waitForTimeout(500); ok(!(await p.locator("#dlg-essai").evaluate(d => d.open)), "« Oui » : tout est bon, et la question ne revient pas");
    await p.lancer(); await p.evaluate(() => __quitter(true)); await p.recevoir(); await p.evaluate(() => __quitter(false)); await p.attendreTitre("Tu l'as vu ?"); ok(true, "retour par l'icône, sans rechargement : la même question");
    await p.choisir("cherche"); await p.attendreTitre("Un réglage à changer"); t = await p.dit(); ok(/Réglages → Notifications → Quotidien/.test(t) && /Bannières/.test(t) && /Distribution immédiate/.test(t) && /mode de concentration/.test(t), "« j'ai dû le chercher » : les réglages de l'iPhone, avec leurs vrais noms"); await p.capture("5_reglage");
    ok(await p.evaluate(() => { const d = document.getElementById("dlg-essai"); return d.scrollHeight <= innerHeight && document.documentElement.scrollWidth <= innerWidth; }), "tout tient à l'écran");

    console.log("3. Les cas qui ratent");
    await p.lancer(); await p.recevoir(); await p.attendreTitre("Le message est arrivé"); ok(/encore ouvert/.test(await p.dit()), "resté dans Quotidien : l'essai ne prouve rien, on propose de le refaire");
    await p.lancer(); await p.evaluate(() => __quitter(true)); await p.recevoir(); await p.evaluate(() => __quitter(false)); await p.attendreTitre("Tu l'as vu ?"); await p.choisir("rien"); await p.attendreTitre("Un réglage à changer"); ok(/bien reçu le message, mais il ne te l'a pas montré/.test(await p.dit()), "« rien reçu », alors que le téléphone l'a reçu : c'est un réglage d'affichage");
    const vieillir = (s) => p.evaluate((x) => { const e = JSON.parse(localStorage.getItem("quotidien_notif_essai")); e.t -= x * 1000; localStorage.setItem("quotidien_notif_essai", JSON.stringify(e)); }, s);
    await p.evaluate(() => caches.delete("essai-notif")); await p.lancer(); await p.evaluate(() => __quitter(true)); await essai("ok"); await p.evaluate(() => __quitter(false)); await p.waitForTimeout(300); ok(/en route/.test(await p.dit()), "revenu trop tôt : « encore un instant »");
    await vieillir(20); await p.attendreTitre("Tu l'as vu ?"); await p.choisir("rien"); await p.attendreTitre("Rien n'est arrivé"); ok(/Vérifie ta connexion/.test(await p.dit()), "parti mais pas arrivé : connexion et réglages");
    await p.lancer(); await essai("refus"); await vieillir(12); await p.attendreTitre("L'essai n'est pas parti"); ok(true, "refusé par le service : « pas parti », réessayer");
    await p.choisir("lancer"); await p.waitForFunction(() => /un peu avant de recommencer/.test(document.getElementById("essai-corps").textContent)); ok(await p.locator("#essai-actions button").count() === 1, "deux essais en moins de 15 secondes : patienter, pas de bouton pour insister"); await p.choisir("fermer");
    const morte = (await db()).notif_abonnements[0].endpoint; await p.lancer(); await essai("morte"); await vieillir(12); await p.attendreTitre("À réactiver"); await p.choisir("reactiver"); await p.attendreTitre("Notification d'essai"); const neuf = (await db()).notif_abonnements; ok(neuf.length === 1 && neuf[0].endpoint !== morte, "appareil plus inscrit : un toucher le réinscrit, à une adresse neuve, et on peut refaire l'essai");
    await p.choisir("lancer"); await p.waitForSelector("#essai-secondes"); await p.choisir("fermer"); await p.waitForTimeout(1300); ok(!(await p.locator("#dlg-essai").evaluate(d => d.open)) && await p.evaluate(() => localStorage.getItem("quotidien_notif_essai")) === null, "annulé : rien ne se rouvre");
    ok(!(await db()).evenements.some(e => /essai/.test(JSON.stringify(e.donnees))), "aucun essai dans les mesures");
    await p.setViewportSize({ width: 320, height: 568 }); await p.click("#btn-son"); ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector("#btn-essai-notif").scrollWidth <= document.querySelector("#btn-essai-notif").clientWidth), "petit écran (320 px) : rien ne dépasse");

    console.log("4. Android : le vrai sw.js");
    // Le Chromium complet : la version allégée de Playwright refuse toute notification.
    complet = await chromium.launch({ channel: "chromium" });
    const a = await joueur("Pixel 7", {}, complet); await a.context().grantPermissions(["notifications"], { origin: BASE }); await a.click("#btn-son"); await a.click("#reglage-notif-parties"); await a.waitForSelector("#btn-essai-notif:not(.hidden)");
    const cdp = await a.context().newCDPSession(a); let reg = null; cdp.on("ServiceWorker.workerRegistrationUpdated", (e) => { reg = (e.registrations.find(r => !r.isDeleted) || {}).registrationId || reg; }); await cdp.send("ServiceWorker.enable"); await a.waitForTimeout(400);
    await a.lancer(); await a.evaluate(() => __quitter(true));
    await cdp.send("ServiceWorker.deliverPushMessage", { origin: BASE, registrationId: reg, data: JSON.stringify({ titre: "Notification d'essai", texte: "…", genre: "essai", p: a.pid }) });
    const n = await a.evaluate(async () => { const r = await navigator.serviceWorker.ready; let l = []; for (let i = 0; i < 50 && !l.length; i++) { l = await r.getNotifications(); await new Promise(x => setTimeout(x, 100)); } return l.map(x => ({ titre: x.title, tag: x.tag, url: x.data.url })); });
    ok(n.length === 1 && n[0].tag === "essai" && n[0].url === `${BASE}/?p=${a.pid}`, "message affiché ; le toucher ouvre Quotidien sans compter une visite « venue par la notification »", n);
    await a.evaluate(() => __quitter(false)); await a.attendreTitre("Tu l'as vu ?"); await a.choisir("cherche"); await a.attendreTitre("Un réglage à changer"); ok(/Paramètres → Applications/.test(await a.dit()), "la page sait que le téléphone l'a reçu ; réglages d'Android");
    ok(erreurs.length === 0, "aucune erreur", erreurs.slice(0, 5));
  } catch (e) { console.log("  ÉCHEC (exception) " + e.message.split("\n").slice(0, 4).join(" / ") + (e.stack.match(/essai\.js:\d+/g) || "")); echecs++; if (erreurs.length) console.log("erreurs : " + erreurs.slice(0, 5).join(" | ")); }
  if (complet) await complet.close(); await browser.close(); srv.kill(); console.log(echecs ? `\n${echecs} échec(s)` : "\nNotification d'essai : tous les tests passent."); process.exit(echecs ? 1 : 0);
})();
