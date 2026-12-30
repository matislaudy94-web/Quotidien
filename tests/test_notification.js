// Tests de la NOTIFICATION de la grille du jour et du nouvel ordre de l'écran de fin (22/12/2026).
// Lancer : node tests/test_notification.js (démarre lui-même le serveur de test local, environ 1 minute).
// 1. sw.js (lancé à part, comme le ferait le navigateur) : notification affichée, lien ouvert au toucher.
// 2. Fonction d'envoi (supabase/functions/notif-quotidien/push.js) : message déchiffré par un appareil simulé,
//    signature vérifiée, abonnement mort reconnu.
// 3. Parcours dans le navigateur (Chromium en émulation de téléphone) : grille du jour → grille bonus → « Rendez-vous
//    demain » → « Activer la notification » → désactiver ; refus ; iPhone ; classement de la visite du lendemain.
// Ce que ce test ne peut PAS vérifier : l'arrivée réelle d'une notification sur un téléphone. Le service de
// notification du navigateur est remplacé ici par un faux abonnement ; l'envoi réel se vérifie sur un vrai appareil.
const { chromium, devices } = require("playwright");
const { spawn } = require("child_process");
const fs = require("fs"), path = require("path"), vm = require("vm"), crypto = require("crypto");
const RACINE = path.join(__dirname, ".."), PORT = 8805, BASE = `http://localhost:${PORT}`;
const G = require(path.join(RACINE, "grilles.json"));
let echecs = 0;
const ok = (c, m) => { console.log((c ? "  OK   " : "  ÉCHEC ") + m); if (!c) echecs++; };
const rpc = async (nom, params) => (await fetch(`${BASE}/rest/v1/rpc/${nom}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) })).json();
const db = async () => (await fetch(BASE + "/__test/db")).json();
const jourParis = (d) => new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(d || new Date());
const b64u = (o) => Buffer.from(o).toString("base64url");

// ---------- 1. sw.js ----------
async function testerServiceWorker() {
  console.log("1. Service worker (sw.js)");
  const ecoutes = {}, affichees = [], ouvertes = [];
  const fenetre = { url: "https://exemple.fr/Quotidien/?p=ABC123", navigations: [], navigate(u) { this.navigations.push(u); return Promise.resolve(this); }, focus() { this.focus_ = true; return Promise.resolve(this); } };
  const self = {
    addEventListener: (n, f) => { ecoutes[n] = f; }, skipWaiting() {},
    registration: { scope: "https://exemple.fr/Quotidien/", showNotification: (titre, o) => { affichees.push({ titre, ...o }); return Promise.resolve(); } },
    clients: { claim: () => Promise.resolve(), liste: [], matchAll() { return Promise.resolve(this.liste); }, openWindow: (u) => { ouvertes.push(u); return Promise.resolve(); } },
  };
  vm.runInNewContext(fs.readFileSync(path.join(RACINE, "sw.js"), "utf8"), { self });
  ok(ecoutes.push && ecoutes.notificationclick, "sw.js : écoute les notifications (le site gardé sur le téléphone est vérifié par test_jeux_a_part.js)");
  const lancer = async (nom, ev) => { let p = null; ecoutes[nom]({ ...ev, waitUntil: (x) => { p = x; } }); await p; };
  await lancer("push", { data: { json: () => ({ titre: "La grille du jour t'attend", texte: "4 groupes à trouver. À toi de jouer !", p: "abc123" }) } });
  ok(affichees.length === 1 && affichees[0].titre === "La grille du jour t'attend" && affichees[0].body === "4 groupes à trouver. À toi de jouer !" && affichees[0].tag === "grille-du-jour" && affichees[0].data.url === "https://exemple.fr/Quotidien/?p=ABC123&n=1",
    "message reçu : notification affichée, avec le lien personnel marqué « n=1 » → " + affichees[0].data.url);
  await lancer("push", { data: null });
  await lancer("push", { data: { json: () => { throw new Error("illisible"); } } });
  ok(affichees.length === 3 && affichees[1].body && affichees[2].title !== "" && affichees[1].data.url === "https://exemple.fr/Quotidien/?n=1", "message vide ou illisible : une notification par défaut est quand même affichée");
  await lancer("push", { data: { json: () => ({ p: "<script>&x=1" }) } });
  ok(affichees[3].data.url === "https://exemple.fr/Quotidien/?p=SCRIPTX1&n=1", "identifiant nettoyé avant d'entrer dans le lien (lettres et chiffres seulement)");
  let fermee = false;
  await lancer("notificationclick", { notification: { close: () => { fermee = true; }, data: { url: "https://exemple.fr/Quotidien/?p=ABC123&n=1" } } });
  ok(fermee && ouvertes.join() === "https://exemple.fr/Quotidien/?p=ABC123&n=1", "toucher la notification, Quotidien fermé : le lien s'ouvre");
  self.clients.liste = [{ url: "https://ailleurs.fr/" }, fenetre];
  await lancer("notificationclick", { notification: { close() {}, data: { url: "https://exemple.fr/Quotidien/?p=ABC123&n=1" } } });
  ok(ouvertes.length === 1 && fenetre.navigations.join() === "https://exemple.fr/Quotidien/?p=ABC123&n=1" && fenetre.focus_, "toucher la notification, Quotidien déjà ouvert : la fenêtre est reprise, pas de doublon");
}

// ---------- 2. Fonction d'envoi ----------
// Appareil simulé : déchiffre comme le ferait un navigateur (RFC 8291), avec le chiffrement de Node, écrit à part.
function dechiffrer(corps, appareil, auth) {
  const sel = corps.subarray(0, 16), n = corps[20], cleEnvoi = corps.subarray(21, 21 + n), chiffre = corps.subarray(21 + n);
  const partage = appareil.computeSecret(cleEnvoi);
  const hkdf = (ikm, salt, info, taille) => Buffer.from(crypto.hkdfSync("sha256", ikm, salt, info, taille));
  const ikm = hkdf(partage, auth, Buffer.concat([Buffer.from("WebPush: info\0"), appareil.getPublicKey(), cleEnvoi]), 32);
  const cle = hkdf(ikm, sel, Buffer.from("Content-Encoding: aes128gcm\0"), 16), nonce = hkdf(ikm, sel, Buffer.from("Content-Encoding: nonce\0"), 12);
  const d = crypto.createDecipheriv("aes-128-gcm", cle, nonce); d.setAuthTag(chiffre.subarray(chiffre.length - 16));
  const clair = Buffer.concat([d.update(chiffre.subarray(0, chiffre.length - 16)), d.final()]);
  return { texte: clair.subarray(0, clair.length - 1).toString("utf8"), fin: clair[clair.length - 1], taille: corps.readUInt32BE(16) };
}
async function testerEnvoi() {
  console.log("2. Fonction d'envoi (push.js)");
  const P = await import(path.join(RACINE, "supabase", "functions", "notif-quotidien", "push.js"));
  const appareil = crypto.createECDH("prime256v1"); appareil.generateKeys(); const auth = crypto.randomBytes(16);
  const ab = { endpoint: "https://fcm.googleapis.com/fcm/send/abc", p256dh: b64u(appareil.getPublicKey()), auth: b64u(auth) };
  const cles = await P.creerCles();
  ok(/^[A-Za-z0-9_-]{87}$/.test(cles.publique) && JSON.parse(cles.privee).crv === "P-256", "clés d'envoi créées : clé publique de 87 caractères, comme l'attend le navigateur");
  let recu = null;
  const r = await P.envoyer(ab, { titre: "La grille du jour t'attend", texte: "4 groupes à trouver. À toi de jouer !", p: "ABC123" }, cles, "https://exemple.fr/", async (url, o) => { recu = { url, ...o }; return { status: 201 }; });
  const d = dechiffrer(Buffer.from(recu.body), appareil, auth);
  ok(r.ok && recu.url === ab.endpoint && recu.method === "POST" && d.fin === 2 && d.taille === 4096 && JSON.parse(d.texte).texte === "4 groupes à trouver. À toi de jouer !" && JSON.parse(d.texte).p === "ABC123",
    "message chiffré pour l'appareil, et lui seul : il le déchiffre → " + d.texte);
  ok(recu.headers["Content-Encoding"] === "aes128gcm" && recu.headers.TTL === "43200" && recu.headers.Topic === "grille-du-jour", "en-têtes : chiffrement « aes128gcm », 12 heures pour livrer, un seul message en attente");
  const [, jeton, k] = recu.headers.Authorization.match(/^vapid t=([^,]+), k=(.+)$/) || [];
  const [tete, corps, signature] = (jeton || "").split("."), brut = Buffer.from(k || "", "base64url");
  const publique = crypto.createPublicKey({ key: { kty: "EC", crv: "P-256", x: b64u(brut.subarray(1, 33)), y: b64u(brut.subarray(33)) }, format: "jwk" });
  const contenu = JSON.parse(Buffer.from(corps, "base64url").toString());
  ok(k === cles.publique && crypto.verify("sha256", Buffer.from(tete + "." + corps), { key: publique, dsaEncoding: "ieee-p1363" }, Buffer.from(signature, "base64url")), "signature de l'envoi valide pour la clé publique donnée au navigateur");
  ok(contenu.aud === "https://fcm.googleapis.com" && contenu.sub === "https://exemple.fr/" && contenu.exp - Date.now() / 1000 > 11 * 3600 && contenu.exp - Date.now() / 1000 <= 12 * 3600, "jeton destiné au seul service de notification visé, valable 12 heures");
  const mort = await P.envoyer(ab, {}, cles, "https://exemple.fr/", async () => ({ status: 410 })), inconnu = await P.envoyer(ab, {}, cles, "https://exemple.fr/", async () => ({ status: 404 }));
  const panne = await P.envoyer(ab, {}, cles, "https://exemple.fr/", async () => ({ status: 500 })), coupure = await P.envoyer(ab, {}, cles, "https://exemple.fr/", async () => { throw new Error("réseau"); });
  ok(mort.mort && inconnu.mort && panne.erreur === 500 && !panne.mort && coupure.erreur === "réseau" && !coupure.mort, "appareil disparu (410, 404) : abonnement à retirer ; panne passagère : gardé pour l'heure suivante");
}

// ---------- 3. Parcours ----------
// Faux service de notification du navigateur : l'autorisation et l'abonnement se pilotent depuis le test.
function fauxNavigateur({ permission, sansPush }) {
  // L'autorisation donnée et l'abonnement survivent au rechargement de la page, comme dans un vrai navigateur.
  let perm = sessionStorage.getItem("__perm") || permission, abonnement = null;
  try { abonnement = JSON.parse(sessionStorage.getItem("__ab")); } catch (e) {}
  const N = function () {}; N.requestPermission = () => { window.__demandes = (window.__demandes || 0) + 1; perm = window.__reponse || perm; sessionStorage.setItem("__perm", perm); return Promise.resolve(perm); };
  Object.defineProperty(N, "permission", { get: () => perm });
  Object.defineProperty(window, "Notification", { value: N, configurable: true });
  if (sansPush) { delete window.PushManager; try { Object.defineProperty(window, "PushManager", { value: undefined, configurable: true }); delete window.PushManager; } catch (e) {} return; }
  const objet = (a) => a && { endpoint: a.endpoint, options: {}, toJSON: () => a, unsubscribe: () => { abonnement = null; sessionStorage.removeItem("__ab"); return Promise.resolve(true); } };
  PushManager.prototype.getSubscription = () => Promise.resolve(objet(abonnement));
  PushManager.prototype.subscribe = (o) => {
    window.__cle = btoa(String.fromCharCode(...new Uint8Array(o.applicationServerKey))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    abonnement = { endpoint: "https://fcm.googleapis.com/fcm/send/appareil-" + Math.random().toString(36).slice(2, 10), keys: { p256dh: "B" + "a".repeat(86), auth: "c".repeat(22) } };
    sessionStorage.setItem("__ab", JSON.stringify(abonnement)); return Promise.resolve(objet(abonnement));
  };
}
async function jouerGrille(page, g) {
  for (const gr of g.groupes) { for (const m of gr.mots) await page.getByRole("button", { name: m, exact: true }).click(); await page.getByRole("button", { name: "Valider" }).click(); }
  await page.waitForSelector("#fin:not(.hidden)");
}
const bonusDuJour = (iso) => {
  const V = require(path.join(RACINE, "variantes.json")), par = { facile: [], intermediaire: [], difficile: [] };
  Object.values(V).flat().sort((a, b) => a.id.slice(-1) < b.id.slice(-1) ? -1 : a.id.slice(-1) > b.id.slice(-1) ? 1 : parseInt(a.id.slice(1), 10) - parseInt(b.id.slice(1), 10)).forEach(g => par[g.niveau].push(g));
  const [y, m, d] = iso.split("-").map(Number), k = ((Math.round((Date.UTC(y, m - 1, d) - Date.UTC(2026, 11, 21)) / 86400000) % 30) + 30) % 30;
  return ["facile", "intermediaire", "difficile"].map(n => par[n][k]);
};

(async () => {
  await testerServiceWorker();
  await testerEnvoi();

  const srv = spawn("node", [path.join(__dirname, "serveur_test.js")], { env: { ...process.env, PORT: String(PORT) }, stdio: "inherit" });
  await new Promise(r => setTimeout(r, 800));
  const browser = await chromium.launch();
  const erreurs = [];
  const nouveau = async (appareil, faux) => {
    const ctx = await browser.newContext({ ...devices[appareil] });
    await ctx.addInitScript(() => { try { localStorage.setItem("quotidien_regles_vues", "true"); } catch (e) {} });
    await ctx.addInitScript(fauxNavigateur, faux);
    const page = await ctx.newPage();
    page.on("pageerror", e => erreurs.push(String(e)));
    page.on("console", m => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) erreurs.push(m.text()); });
    return page;
  };
  const ouvrir = async (page, url) => { await page.goto(url); await page.waitForSelector("#btn-jouer"); };
  try {
    const auj = jourParis(), cal = {};
    G.forEach((g, i) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + i); cal[jourParis(d)] = g.id; });
    const s = await rpc("a_creer_session", { code: "code-test", p_nom: "Notification", p_calendrier: cal });
    const [{ id: A }, { id: B }, { id: C }, { id: D }, { id: E }] = await rpc("a_creer_participants", { code: "code-test", p_session: s.id, n: 5 });
    const bonus = bonusDuJour(auj);
    await fetch(`${BASE}/__test/interrupteurs?notification=tous`);

    console.log("3. Grille du jour, puis grilles bonus, puis « Rendez-vous demain »");
    const pa = await nouveau("Pixel 7", { permission: "default" });
    await ouvrir(pa, `${BASE}/?p=${A}`); await pa.click("#btn-jouer");
    await jouerGrille(pa, G[0]);
    ok(await pa.locator("#suite").isHidden() && await pa.locator("#btn-notif").count() === 0 && await pa.locator("#compte-a-rebours").count() === 0
      && /Continue à jouer/.test(await pa.locator("#continuer").innerText()) && /Grille bonus 1\/3/.test(await pa.locator("#continuer .continuer-vedette").innerText()),
      "fin de la grille du jour : « Continue à jouer », grille bonus 1/3, sans « Rendez-vous demain »");
    await pa.click('#continuer [data-continuer="bonus"]'); await pa.waitForSelector(".tile");
    await jouerGrille(pa, bonus[0]);
    ok(await pa.locator("#bonus-suivant").count() === 1 && await pa.locator("#rdv-bonus").count() === 0 && await pa.locator("#btn-notif").count() === 0, "fin de la grille bonus 1 : la suivante est proposée, toujours pas de rendez-vous");
    await pa.click("#bonus-suivant"); await pa.waitForSelector(".tile"); await jouerGrille(pa, bonus[1]);
    await pa.click("#bonus-suivant"); await pa.waitForSelector(".tile"); await jouerGrille(pa, bonus[2]);
    const rdv = await pa.locator("#rdv-bonus").innerText();
    ok(/Rendez-vous demain/.test(rdv) && /Prochaine grille dans/i.test(rdv) && /Série/.test(rdv) && await pa.locator("#btn-notif").isVisible() && await pa.locator("#btn-demande").count() === 0,
      "fin de la 3e grille bonus réussie : « Rendez-vous demain » (série, compte à rebours) avec le bouton « Activer la notification »");
    ok(await pa.evaluate(() => { const h = (id) => document.getElementById(id).getBoundingClientRect(); return h("resume").bottom <= h("rdv-bonus").top && h("rdv-bonus").bottom <= h("continuer-bonus").top; })
      && (await pa.locator("#btn-notif").boundingBox()).height >= 44, "ordre : résultat, rendez-vous, puis les autres jeux ; bouton d'au moins 44 px de haut");

    console.log("4. Activer la notification");
    await pa.evaluate(() => { window.__reponse = "granted"; });
    await pa.click("#btn-notif"); await pa.waitForSelector(".notif-ok");
    let d = await db();
    const abA = d.notif_abonnements.filter(x => x.participant_id === A), evA = d.evenements.filter(e => e.participant_id === A);
    ok(await pa.evaluate(() => window.__demandes) === 1 && abA.length === 1 && /^https:\/\/fcm\.googleapis\.com\//.test(abA[0].endpoint), "un toucher : le navigateur pose la question une fois, l'abonnement de l'appareil est confié à la base");
    ok(await pa.evaluate(() => window.__cle === window.QUOTIDIEN_CONFIG.notificationCle) && await pa.evaluate(() => navigator.serviceWorker.getRegistration().then(r => !!r && /\/sw\.js$/.test((r.active || r.installing || r.waiting).scriptURL))),
      "abonnement pris avec la clé d'envoi de config.js ; sw.js installé");
    ok(evA.filter(e => e.type === "notification").map(e => e.donnees.action).join() === "activee", "trace « notification / activee », écrite par la base");
    await pa.waitForTimeout(400); d = await db();
    const demA = d.evenements.filter(e => e.participant_id === A && e.type === "demande_suivante");
    ok(demA.length === 1 && demA[0].grille === G[0].id && demA[0].donnees.via === "notification", "la demande de la prochaine grille est notée aussi, rattachée à la grille du jour, avec « via : notification »");
    ok(/Notification activée/.test(await pa.locator("#rdv-bonus").innerText()) && await pa.locator("#btn-notif").count() === 0 && await pa.locator("#btn-notif-off").isVisible(), "écran : « Notification activée », avec de quoi la désactiver");

    console.log("5. Le réglage reste, et s'arrête depuis le bouton 🔊");
    await ouvrir(pa, `${BASE}/?p=${A}`);
    await pa.waitForTimeout(500);
    ok((await db()).notif_abonnements.filter(x => x.participant_id === A).length === 1 && (await db()).evenements.filter(e => e.participant_id === A && e.type === "notification").length === 1, "nouvelle visite : l'abonnement est reconnu, rien n'est renvoyé à la base");
    await pa.click("#btn-son");
    ok(/Son et notification/.test(await pa.locator("#son-titre").innerText()) && await pa.locator("#reglage-notif").getAttribute("aria-checked") === "true", "fenêtre 🔊 : « Notification de la grille du jour » est allumée");
    await pa.click("#reglage-notif"); await pa.waitForSelector('#reglage-notif[aria-checked="false"]');
    d = await db();
    ok(d.notif_abonnements.filter(x => x.participant_id === A).length === 0 && d.evenements.filter(e => e.participant_id === A && e.type === "notification").map(e => e.donnees.action).join() === "activee,desactivee"
      && await pa.evaluate(() => navigator.serviceWorker.getRegistration().then(r => r.pushManager.getSubscription()).then(a => a === null)), "désactivée : abonnement retiré de la base et du navigateur, trace « desactivee »");
    await pa.click("#reglage-notif"); await pa.waitForSelector('#reglage-notif[aria-checked="true"]');
    await pa.waitForTimeout(300); d = await db();
    ok(d.notif_abonnements.filter(x => x.participant_id === A).length === 1 && d.evenements.filter(e => e.participant_id === A && e.type === "demande_suivante").length === 1, "réactivée depuis la fenêtre 🔊 : de nouveau abonné, la demande du jour n'est pas comptée deux fois");
    await pa.click("#dlg-son [data-close]");
    // Abonnement disparu du navigateur (données effacées) : l'appareil redevient « à activer » à la visite suivante.
    await pa.evaluate(() => sessionStorage.removeItem("__ab"));
    await ouvrir(pa, `${BASE}/?p=${A}`); await pa.waitForTimeout(400); await pa.click("#btn-son");
    ok(await pa.locator("#reglage-notif").getAttribute("aria-checked") === "false", "abonnement disparu du navigateur : le réglage repasse à « éteint », sans erreur");
    await pa.click("#dlg-son [data-close]");

    console.log("6. Refus, question laissée sans réponse, panne du serveur");
    const pb = await nouveau("Pixel 7", { permission: "default" });
    await pb.addInitScript(([id, j]) => localStorage.setItem("quotidien_bonus_" + id, JSON.stringify({ jour: j, faites: [1, 2, 3] })), [B, auj]);
    await ouvrir(pb, `${BASE}/?p=${B}`); await pb.click("#btn-jouer"); await jouerGrille(pb, G[0]);
    ok(/Rendez-vous demain/.test(await pb.locator("#suite").innerText()) && await pb.locator("#suite #btn-notif").isVisible(), "sans grille bonus à jouer : le rendez-vous et la notification sont sur l'écran de fin de la grille du jour");
    await pb.click("#btn-notif"); await pb.waitForSelector(".notif-note");
    ok(/pas répondu/.test(await pb.locator("#rdv-action").innerText()) && await pb.locator("#btn-notif").isEnabled() && (await db()).notif_abonnements.filter(x => x.participant_id === B).length === 0, "question fermée sans réponse : message, bouton de nouveau disponible, rien d'enregistré");
    await pb.route("**/rest/v1/rpc/q_notif_abonner", r => r.abort());
    await pb.evaluate(() => { window.__reponse = "granted"; });
    await pb.click("#btn-notif"); await pb.waitForFunction(() => /Vérifie ta connexion/.test(document.getElementById("rdv-action").innerText));
    ok(await pb.locator("#btn-notif").isEnabled() && await pb.locator(".notif-ok").count() === 0, "serveur injoignable : « Vérifie ta connexion et réessaie », pas de faux « activée »");
    await pb.unroute("**/rest/v1/rpc/q_notif_abonner");
    const pc = await nouveau("Pixel 7", { permission: "default" });
    await pc.addInitScript(([id, j]) => localStorage.setItem("quotidien_bonus_" + id, JSON.stringify({ jour: j, faites: [1, 2, 3] })), [C, auj]);
    await ouvrir(pc, `${BASE}/?p=${C}`); await pc.click("#btn-jouer"); await jouerGrille(pc, G[0]);
    await pc.evaluate(() => { window.__reponse = "denied"; });
    await pc.click("#btn-notif"); await pc.waitForSelector("#btn-demande");
    ok(/bloquées/.test(await pc.locator("#rdv-action").innerText()) && await pc.locator("#btn-notif").count() === 0, "notification refusée : explication, et le bouton « Oui, je veux jouer la prochaine » reprend sa place");
    await pc.click("#btn-demande"); await pc.waitForSelector("#apres-demande:not(.hidden)"); await pc.waitForTimeout(400);
    const demC = (await db()).evenements.filter(e => e.participant_id === C && e.type === "demande_suivante");
    ok(demC.length === 1 && !("via" in demC[0].donnees) && (await db()).notif_abonnements.filter(x => x.participant_id === C).length === 0, "ce bouton garde sa trace d'origine (« demande_suivante » sans « via »)");

    console.log("6 bis. Dès la fin de la grille du jour : « Nouvelle grille demain » (30/12/2026)");
    { const [{ id: F }, { id: H }] = await rpc("a_creer_participants", { code: "code-test", p_session: s.id, n: 2 });
      const pf = await nouveau("iPhone 13", { permission: "default" }); // un iPhone où Quotidien est installé : la notification y est possible
      await ouvrir(pf, `${BASE}/?p=${F}`); await pf.click("#btn-jouer"); await jouerGrille(pf, G[0]);
      const bt = pf.locator('#demain [data-notif="grille"]');
      ok(await bt.isVisible() && (await bt.boundingBox()).height >= 44 && await pf.evaluate(() => { const d = document.querySelector("#demain"); return d.scrollWidth <= d.clientWidth && d.offsetHeight < 100; }), "la ligne et son bouton « Me prévenir » tiennent sur un iPhone, 44 px au moins");
      if (process.env.CAPTURES) await pf.screenshot({ path: path.join(process.env.CAPTURES, "pp_8_demain_notif.png") });
      const pg = await nouveau("Pixel 7", { permission: "default" }); await ouvrir(pg, `${BASE}/?p=${H}`); await pg.click("#btn-jouer"); await jouerGrille(pg, G[0]);
      await pg.evaluate(() => { window.__reponse = "granted"; }); await pg.click('#demain [data-notif="grille"]'); await pg.waitForFunction(() => /Un message te le rappellera/.test(document.querySelector("#demain").innerText)); await pg.waitForTimeout(400);
      const dh = await db();
      ok(await pg.locator("#demain [data-notif]").count() === 0 && dh.notif_abonnements.filter(x => x.participant_id === H).length === 1 && dh.evenements.filter(e => e.participant_id === H && e.type === "demande_suivante" && e.donnees.via === "notification").length === 1, "un toucher : notification activée, demande de la prochaine grille notée une fois, le bouton laisse la place à la confirmation");
      await pf.context().close(); await pg.context().close(); }

    console.log("7. iPhone : installation sur l'écran d'accueil d'abord");
    const pi = await nouveau("iPhone 13", { permission: "default", sansPush: true });
    await pi.addInitScript(([id, j]) => localStorage.setItem("quotidien_bonus_" + id, JSON.stringify({ jour: j, faites: [1, 2, 3] })), [D, auj]);
    await ouvrir(pi, `${BASE}/?p=${D}`);
    ok(await pi.evaluate(() => !document.querySelector('link[rel="manifest"]')), "iPhone, avant toute demande : pas de manifeste, le raccourci de l'écran d'accueil reste un favori");
    await pi.click("#btn-jouer"); await jouerGrille(pi, G[0]);
    await pi.click("#btn-notif"); await pi.waitForSelector("#dlg-notif[open]");
    const manif = await pi.evaluate(async () => { const l = document.querySelector('link[rel="manifest"]'); const r = l ? await fetch(l.href) : null; return r && r.ok ? await r.json() : null; });
    ok(/écran d'accueil/.test(await pi.locator("#dlg-notif").innerText()) && manif && manif.display === "standalone" && !("start_url" in manif) && await pi.evaluate(() => !window.__demandes),
      "iPhone dans Safari : la marche à suivre s'affiche, le manifeste est ajouté (application, sans adresse imposée : le lien personnel est gardé), aucune question posée");
    await pi.click("#dlg-notif [data-close]");
    ok(await pi.locator("#btn-notif").isEnabled() && await pi.evaluate(() => location.search) === "?p=" + D, "marche à suivre fermée : le bouton reste disponible, l'adresse reste le lien personnel");

    console.log("8. Interrupteur : « aucun » et « essai »");
    await fetch(`${BASE}/__test/interrupteurs?notification=essai`);
    const pe = await nouveau("Pixel 7", { permission: "default" });
    await pe.addInitScript(([id, j]) => localStorage.setItem("quotidien_bonus_" + id, JSON.stringify({ jour: j, faites: [1, 2, 3] })), [E, auj]);
    await ouvrir(pe, `${BASE}/?p=${E}`); await pe.click("#btn-jouer"); await jouerGrille(pe, G[0]);
    await pe.click("#btn-son");
    ok(await pe.locator("#btn-notif").count() === 0 && await pe.locator("#btn-demande").isVisible() && await pe.locator("#reglage-notif").isHidden() && (await pe.locator("#son-titre").innerText()) === "Son",
      "« essai », appareil ordinaire : aucun bouton de notification, l'écran est celui d'avant");
    await pe.click("#dlg-son [data-close]");
    // Un invité arrivé par un lien d'ami ou de salon est « à l'essai » pour les jeux, pas pour la notification.
    await pe.evaluate(() => localStorage.setItem("quotidien_essai", "1"));
    await pe.goto(`${BASE}/?p=${E}`); await pe.waitForSelector("#btn-jouer"); await pe.click("#btn-jouer"); await pe.waitForSelector("#fin:not(.hidden)");
    ok(await pe.locator("#btn-notif").count() === 0 && await pe.locator("#btn-demande").isVisible(), "« essai », invité arrivé par un lien d'ami : toujours pas de bouton de notification");
    await pe.goto(`${BASE}/?p=${E}&essai=1`); await pe.waitForSelector("#btn-jouer"); await pe.click("#btn-jouer"); await pe.waitForSelector("#fin:not(.hidden)");
    ok(await pe.locator("#btn-notif").isVisible(), "« essai », appareil passé par ?essai=1 : le bouton de notification apparaît");
    await pi.goto(`${BASE}/?p=${D}&essai=1`); await pi.waitForSelector("#btn-jouer"); await pi.click("#btn-jouer"); await pi.waitForSelector("#fin:not(.hidden)");
    await pi.click("#btn-notif"); await pi.waitForSelector("#dlg-notif[open]");
    ok(await pi.evaluate(() => location.search) === "?p=" + D + "&essai=1", "« essai », iPhone : l'adresse gardée par l'écran d'accueil porte l'essai (le jeu installé a sa propre mémoire)");
    await pi.goto(`${BASE}/?p=${D}&essai=non`); await pi.waitForSelector("#btn-jouer"); await pi.click("#btn-jouer"); await pi.waitForSelector("#fin:not(.hidden)");
    ok(await pi.locator("#btn-notif").count() === 0, "?essai=non referme l'essai de la notification sur cet appareil");
    await fetch(`${BASE}/__test/interrupteurs`);
    await pe.goto(`${BASE}/?p=${E}`); await pe.waitForSelector("#btn-jouer"); await pe.click("#btn-jouer"); await pe.waitForSelector("#fin:not(.hidden)");
    ok(await pe.locator("#btn-notif").count() === 0 && await pe.locator("#btn-demande").isVisible() && await pe.evaluate(() => navigator.serviceWorker.getRegistration().then(r => !r)), "interrupteur fermé (valeur par défaut) : pas de bouton, sw.js jamais installé");

    console.log("9. Le lendemain : une visite venue d'une notification n'est jamais un retour spontané");
    await fetch(`${BASE}/__test/decaler?jours=1`);
    await fetch(`${BASE}/__test/notif_envoyee?id=${B}`); // l'envoi du matin, ce jour-là
    const pn = await nouveau("Pixel 7", { permission: "granted" });
    await ouvrir(pn, `${BASE}/?p=${A}&n=1`); await pn.waitForTimeout(300);
    ok(pn.url().endsWith("?p=" + A), "arrivée par la notification : l'adresse redevient le lien personnel, sans « n=1 »");
    await ouvrir(pn, `${BASE}/?p=${B}`); await pn.waitForTimeout(300);
    await ouvrir(pn, `${BASE}/?p=${C}`); await pn.waitForTimeout(300);
    d = await db();
    const derniere = (id) => d.evenements.filter(e => e.participant_id === id && e.type === "visite").pop().donnees;
    ok(derniere(A).classe === "retour_notification" && derniere(A).entree === "notification", "notification touchée : visite classée « retour_notification », entrée « notification »");
    ok(derniere(B).classe === "retour_notification" && derniere(B).entree === "lien_personnel", "notification envoyée dans les 24 heures, joueur venu sans la toucher : « retour_notification » aussi");
    ok(derniere(C).classe === "retour_spontane", "aucune notification envoyée : « retour_spontane », comme avant");
    await fetch(`${BASE}/__test/decaler?jours=0`);

    ok(erreurs.length === 0, "aucune erreur JavaScript " + erreurs.slice(0, 3).join(" | "));
  } catch (e) { console.error(e); echecs++; }
  await browser.close(); srv.kill();
  console.log(echecs ? `\n${echecs} échec(s)` : "\nNotification : tous les tests passent.");
  process.exit(echecs ? 1 : 0);
})();
