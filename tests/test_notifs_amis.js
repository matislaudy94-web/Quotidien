// NOTIFICATIONS ENTRE AMIS, côté joueur : activer, être invité, toucher le message et arriver dans la partie.
// Lancer : node tests/test_notifs_amis.js (démarre lui-même le serveur de test local, environ 1 minute).
// 1. sw.js : le message d'une invitation ouvre l'adresse de la partie ; la fonction d'envoi, rejouée ici. 2. Activer depuis l'onglet Amis, deux choix séparés
// dans la fenêtre 🔊. 3. Chaque jeu à plusieurs : l'adresse de la notification entre directement dans la partie.
// 4. L'ami qui invite sait que l'autre est prévenu. 5. iPhone : compte, écran d'accueil, dernière étape. 6. Changement de compte.
// Ce que ce test ne peut PAS vérifier : l'arrivée réelle du message sur un téléphone (le service du navigateur est simulé).
// Qui est prévenu, quand et avec quels mots : tests/test_notifs_amis_sql.js.
const { chromium, devices } = require("playwright");
const { spawn } = require("child_process");
const fs = require("fs"), path = require("path"), vm = require("vm");
const RACINE = path.join(__dirname, ".."), PORT = 8898, BASE = `http://localhost:${PORT}`, G = require(path.join(RACINE, "grilles.json"));
const CAPT = process.env.CAPTURES || path.join(RACINE, "captures_tests");
let echecs = 0;
const ok = (c, m, d) => { console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
const db = async () => (await fetch(BASE + "/__test/db")).json();
const rpc = async (nom, params) => (await fetch(`${BASE}/rest/v1/rpc/${nom}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) })).json();
const attendre = async (f, ms = 8000) => { const fin = Date.now() + ms; for (;;) { const r = await f().catch(() => null); if (r || Date.now() > fin) return r; await new Promise(x => setTimeout(x, 60)); } };

async function testerServiceWorker() {
  console.log("1. Le message reçu (sw.js)");
  const ecoutes = {}, vues = [];
  const self = { addEventListener: (n, f) => { ecoutes[n] = f; }, skipWaiting() {}, clients: {}, registration: { scope: "https://exemple.fr/Quotidien/", showNotification: (titre, o) => { vues.push({ titre, ...o }); return Promise.resolve(); } } };
  vm.runInNewContext(fs.readFileSync(path.join(RACINE, "sw.js"), "utf8"), { self });
  const recevoir = async (d) => { let p; ecoutes.push({ data: { json: () => d }, waitUntil: (x) => { p = x; } }); await p; return vues[vues.length - 1]; };
  let n = await recevoir({ genre: "parties", titre: "Alice t'invite à jouer", texte: "Puissance 4 : touche pour rejoindre la partie.", p: "ABC123", jeu: "puissance", code: "K7QX" });
  ok(n.titre === "Alice t'invite à jouer" && n.data.url === "https://exemple.fr/Quotidien/?p=ABC123&n=1&puissance=K7QX" && n.tag === "partie-K7QX" && n.renotify === true, "invitation : le toucher ouvrira " + n.data.url);
  n = await recevoir({ genre: "parties", titre: "À toi de jouer", texte: "2 parties t'attendent", p: "ABC123", jeu: null, code: null });
  ok(n.data.url === "https://exemple.fr/Quotidien/?p=ABC123&n=1" && n.tag === "partie-", "plusieurs parties : l'accueil");
  n = await recevoir({ genre: "parties", p: "ABC123", jeu: "x=1&y", code: "A&b=<2>" });
  ok(n.data.url === "https://exemple.fr/Quotidien/?p=ABC123&n=1", "jeu ou code malformés : jamais dans l'adresse", n.data.url);
}

// La fonction d'envoi elle-même (index.ts), avec une fausse base et de faux services de notification.
async function testerFonction() {
  const { stripTypeScriptTypes } = require("module"), os = require("os"), crypto = require("crypto");
  if (!stripTypeScriptTypes) return console.log("       fonction d'envoi non rejouée : il faut Node 22.13 ou plus récent");
  const D = path.join(RACINE, "supabase", "functions", "notif-quotidien"), T = fs.mkdtempSync(path.join(os.tmpdir(), "notif-"));
  fs.writeFileSync(path.join(T, "index.mjs"), stripTypeScriptTypes(fs.readFileSync(path.join(D, "index.ts"), "utf8")).replace("./push.js", "./push.mjs")); fs.copyFileSync(path.join(D, "push.js"), path.join(T, "push.mjs"));
  let repondre = null, refuseTout = false; const vrai = global.fetch, appels = [], envois = [], P = await import(path.join(T, "push.mjs")), cles = await P.creerCles();
  const ec = crypto.createECDH("prime256v1"); ec.generateKeys(); const u = (x) => Buffer.from(x).toString("base64url"), app = (n) => ({ endpoint: "https://web.push.apple.com/" + n, p256dh: u(ec.getPublicKey()), auth: u(crypto.randomBytes(16)), p: "PB" });
  const listes = { n_parties: [{ ...app("ok"), titre: "Alice t'invite à jouer", texte: "…", genre: "invitation", jeu: "puissance", code: "49A4E8" }, { ...app("mort"), titre: "À toi de jouer", texte: "…", genre: "tour", jeu: null, code: null }], n_a_envoyer: [app("matin")] };
  global.Deno = { env: { get: () => "http://base" }, serve: (f) => { repondre = f; } };
  global.fetch = async (url, o) => { const m = /\/rpc\/(\w+)$/.exec(url); if (!m) { envois.push({ url, ...o.headers });
      // Comme Apple : un sujet qui n'est pas du base64 complet fait refuser l'envoi (« grille-du-jour », 14 caractères, passe : vu en vrai).
      const s = o.headers.Topic; if (refuseTout ? s : s && s !== "grille-du-jour" && (s.length % 4 || s.length > 32 || /[^A-Za-z0-9_-]/.test(s))) return { status: 400, text: async () => '{"reason":"BadWebPushTopic"}' };
      return { status: /mort/.test(url) ? 410 : 201 }; }
    appels.push([m[1], JSON.parse(o.body)]); return { ok: true, json: async () => m[1] === "n_cles" ? { ok: true, ...cles, contact: "https://exemple.fr/" } : { ok: true, appareils: listes[m[1]] || [] } }; };
  const demander = async (corps, secret) => { appels.length = envois.length = 0; const r = await repondre(new Request("http://x/", { method: "POST", headers: { "x-notif-secret": secret }, body: JSON.stringify(corps) })); return { status: r.status, ...(await r.json()) }; };
  try {
    await import(path.join(T, "index.mjs")); const S = "s".repeat(48);
    ok((await demander({ genre: "parties" }, "court")).status === 401 && !appels.length, "fonction d'envoi : refusée sans le secret");
    let r = await demander({ genre: "parties" }, S); const res = appels.find(a => a[0] === "n_parties_resultat");
    ok(r.envoyees === 1 && r.mortes === 1 && !appels.some(a => a[0] === "n_a_envoyer") && res && res[1].p_envoyees[0].endsWith("/ok") && res[1].p_mortes[0].endsWith("/mort"), "entre amis : la liste des parties est envoyée, le résultat rendu, la grille du jour n'est pas touchée", r);
    const e = (sujet) => envois.find(x => (x.Topic || "").startsWith(sujet)) || {};   // les envois partent en parallèle : l'ordre ne compte pas
    ok(envois.length === 2, "le service d'Apple accepte le sujet du premier coup (un code de 6 caractères, comme en vrai)", envois.map(x => x.Topic));
    ok(e("partie-49A4E8").Urgency === "high" && e("partie-49A4E8").TTL === "1800" && e("parties").TTL === "43200", "une invitation est urgente et ne vaut qu'une demi-heure ; un tour attend 12 heures", envois.map(x => [x.Topic, x.TTL]));
    refuseTout = true; r = await demander({ genre: "parties" }, S); ok(r.envoyees === 1 && envois.some(x => !x.Topic), "un service qui refuse le sujet : le message part quand même, sans sujet", r); refuseTout = false;
    r = await demander({}, S); ok(r.envoyees === 1 && envois[0].Topic === "grille-du-jour" && envois[0].Urgency === "normal" && envois[0].TTL === "43200" && appels.some(a => a[0] === "n_resultat") && !appels.some(a => /parties/.test(a[0])), "la grille du matin : inchangée");
  } finally { global.fetch = vrai; delete global.Deno; fs.rmSync(T, { recursive: true, force: true }); }
}

// Faux service de notification : l'autorisation et l'abonnement survivent au rechargement de la page.
function fauxNavigateur({ permission, sansPush, installe }) {
  let perm = sessionStorage.getItem("__perm") || permission, abonnement = null;
  try { abonnement = JSON.parse(sessionStorage.getItem("__ab")); } catch (e) {}
  if (installe) Object.defineProperty(navigator, "standalone", { value: true, configurable: true });
  const N = function () {}; N.requestPermission = () => { perm = window.__reponse || "granted"; sessionStorage.setItem("__perm", perm); return Promise.resolve(perm); };
  Object.defineProperty(N, "permission", { get: () => perm }); Object.defineProperty(window, "Notification", { value: N, configurable: true });
  if (sansPush) { delete window.PushManager; return; }
  const objet = (a) => a && { endpoint: a.endpoint, options: {}, toJSON: () => a, unsubscribe: () => { abonnement = null; sessionStorage.removeItem("__ab"); return Promise.resolve(true); } };
  PushManager.prototype.getSubscription = () => Promise.resolve(objet(abonnement));
  PushManager.prototype.subscribe = () => { abonnement = { endpoint: "https://fcm.googleapis.com/fcm/send/appareil-" + Math.random().toString(36).slice(2, 10), keys: { p256dh: "B" + "a".repeat(86), auth: "c".repeat(22) } }; sessionStorage.setItem("__ab", JSON.stringify(abonnement)); return Promise.resolve(objet(abonnement)); };
}

(async () => {
  await testerServiceWorker(); await testerFonction();
  const srv = spawn("node", [path.join(__dirname, "serveur_test.js")], { env: { ...process.env, PORT: String(PORT) }, stdio: "inherit" });
  await new Promise(r => setTimeout(r, 800)); fs.mkdirSync(CAPT, { recursive: true });
  const browser = await chromium.launch(), erreurs = [];
  try {
    await fetch(`${BASE}/__test/interrupteurs?notification=tous&semblant=tous&comptes=tous`);
    const cal = {}; G.forEach((g, i) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + i); cal[new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(d)] = g.id; });
    const session = await rpc("a_creer_session", { code: "code-test", p_nom: "Notifs amis", p_calendrier: cal });
    const joueur = async (pseudo, appareil, faux) => {
      const ctx = await browser.newContext({ ...devices[appareil], deviceScaleFactor: 2 });
      await ctx.addInitScript(() => { try { localStorage.setItem("quotidien_regles_vues", "true"); localStorage.setItem("quotidien_compte_plus_tard", "1"); } catch (e) {} });
      await ctx.addInitScript(fauxNavigateur, faux);
      const p = await ctx.newPage(); p.on("pageerror", e => { if (p.url() !== "about:blank") erreurs.push(pseudo + " : " + e); }); p.on("console", m => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) erreurs.push(pseudo + " : " + m.text()); });
      const [{ id }] = await rpc("a_creer_participants", { code: "code-test", p_session: session.id, n: 1 });
      await p.goto(`${BASE}/?p=${id}`); await p.waitForSelector("#nav-bas:not(.hidden)"); await p.click('#nav-bas [data-ecran="amis"]'); await p.fill("#amis-champ-pseudo", pseudo); await p.click('#amis-form-profil [type="submit"]'); await p.waitForSelector("#amis-form-profil", { state: "detached" });
      p.pid = id; p.secret = await p.evaluate(() => localStorage.getItem("quotidien_appareil")); p.capture = (n) => p.screenshot({ path: path.join(CAPT, "notif_amis_" + n + ".png") });
      return p;
    };
    const [pa, pb, pi] = await Promise.all([joueur("Alice", "Pixel 7", { permission: "default" }), joueur("Bob", "iPhone 13", { permission: "default" }), joueur("Ines", "iPhone 13", { permission: "default", sansPush: true })]);
    ok(await pb.locator("#notif-amis").count() === 0, "sans ami : rien n'est proposé");
    const profils = (await db()).amis_profils, code = (n) => profils.find(x => x.pseudo === n);
    for (const [x, y] of [["Alice", "Bob"], ["Alice", "Ines"]]) { await rpc("am_ajouter", { p_joueur: code(x).joueur, p_code: code(y).code }); await rpc("am_ajouter", { p_joueur: code(y).joueur, p_code: code(x).code }); }
    const lienBob = (await db()).amis_liens.find(l => [l.a, l.b].includes(code("Bob").joueur)).id;

    console.log("2. Activer, et choisir");
    await pb.waitForSelector("#notif-amis", { timeout: 25000 }); await pb.locator("#notif-amis").scrollIntoViewIfNeeded(); await pb.capture("1_onglet_amis");
    const b = await pb.locator('#notif-amis [data-notif="parties"]').boundingBox(); ok(b.height >= 44, "onglet Amis, avec un ami : « Quand un ami t'invite », bouton « Activer » d'au moins 44 px", b);
    await pb.click('#notif-amis [data-notif="parties"]'); await pb.waitForSelector("#notif-amis", { state: "detached" });
    const app = async (pid) => (await db()).notif_abonnements.filter(x => x.participant_id === pid);
    let a = await app(pb.pid); ok(a.length === 1 && a[0].joueur === code("Bob").joueur && a[0].parties && !a[0].grille, "Bob active : son téléphone est relié à ses parties, et la grille du matin n'est pas activée dans son dos", a);
    await pb.click("#btn-son"); const regl = async (p) => [await p.locator("#reglage-notif").getAttribute("aria-checked"), await p.locator("#reglage-notif-parties").getAttribute("aria-checked")].join();
    ok(await regl(pb) === "false,true" && /Son et notifications/.test(await pb.locator("#son-titre").innerText()), "fenêtre 🔊 : deux réglages séparés", await regl(pb)); await pb.capture("2_reglages");
    await pb.click("#reglage-notif"); await pb.waitForSelector('#reglage-notif[aria-checked="true"]'); a = await app(pb.pid); ok(a.length === 1 && a[0].grille && a[0].parties, "la grille du matin en plus : même appareil, deux choix");
    await pb.click("#reglage-notif-parties"); await pb.waitForSelector('#reglage-notif-parties[aria-checked="false"]'); a = await app(pb.pid); ok(a.length === 1 && a[0].grille && !a[0].parties, "les parties en moins : la grille reste");
    await pb.click("#reglage-notif"); await pb.waitForSelector('#reglage-notif[aria-checked="false"]'); ok((await app(pb.pid)).length === 0, "tout arrêté : l'appareil n'est plus abonné");
    await pb.click("#reglage-notif-parties"); await pb.waitForSelector('#reglage-notif-parties[aria-checked="true"]'); await pb.click("#dlg-son [data-close]");

    console.log("3. Toucher la notification ouvre la partie, dans chaque jeu");
    const J = { p_joueur: code("Alice").joueur, p_pseudo: "Alice" }, CREER = { chevaux: ["c", { p_nom: "" }], bac: ["b", { p_nom: "" }], defi: ["g", { p_nom: "" }], puissance: ["p4", { p_duree: 0 }], cartes: ["dc", { p_nom: "" }], echecs: ["ec", { p_duree: 0, p_genre: "duel" }], navale: ["bn", { p_duree: 0 }], dames: ["dm", { p_duree: 0 }], couleur: ["pc", {}],
      yams: ["ym", { p_delai: 259200, p_places: 2 }], szpaki: ["sz", { p_delai: 259200, p_places: 2, p_cible: 11 }], bataille: ["bt", { p_jeu: 32, p_places: 2 }], semblant: ["fx", { p_mode: "distance" }], crayon: ["cr", {}], quiz: ["qz", {}], lieux: ["ou", {}], poker: ["pk", {}] };
    const format = fs.readFileSync(path.join(RACINE, "sql", "2026-12-23_passe_couleur.sql"), "utf8").match(/p_format[^']*'([a-z0-9_]+)'/i); CREER.couleur[1].p_format = format ? format[1] : "moyen";
    const rates = [];
    await pb.goto("about:blank");
    const essai = async (jeu) => {
      const [p, plus] = CREER[jeu], r = await rpc(p + "_creer", { ...J, ...plus }); if (!r.ok) return rates.push([jeu, "création", r]);
      const inv = await rpc("am_inviter", { p_joueur: J.p_joueur, p_liens: [lienBob], p_jeu: jeu, p_code: r.code }); if (!inv.ok) return rates.push([jeu, "invitation", inv]);
      const page = await pb.context().newPage(); page.on("pageerror", e => erreurs.push(jeu + " : " + e));
      await page.addInitScript(() => { sessionStorage.setItem("__perm", "granted"); });
      await page.goto(`${BASE}/?p=${pb.pid}&n=1&${jeu}=${r.code}`);
      const dedans = await attendre(async () => { const d = await db(), l = Object.keys(d).filter(k => /(^|_)membres$/.test(k)).flatMap(k => d[k]); return l.some(m => (m.salon === r.code || m.groupe === r.code) && m.joueur === code("Bob").joueur); });
      const vue = await attendre(async () => page.evaluate((c) => { const e = [...document.querySelectorAll('[id^="ecran-"]')].find(x => x.offsetParent && x.innerText.trim()); return e && !document.querySelector("#accueil")?.offsetParent && !/Chargement/.test(e.innerText) ? { id: e.id, form: !!e.querySelector("form input[required]") } : null; }, r.code));
      await page.waitForTimeout(500);
      const rangee = await attendre(async () => (await db()).amis_invitations.filter(x => x.code === r.code && x.vers === code("Bob").joueur).every(x => x.etat === "acceptee"));
      const bandeau = await page.locator("#invitation:not(.hidden)").count(), adresse = await page.evaluate(() => location.search);
      if (!dedans || !vue || vue.form || !rangee || adresse !== "?p=" + pb.pid) rates.push([jeu, { dedans, vue, rangee, bandeau, adresse }]);
      if (jeu === "puissance") await page.screenshot({ path: path.join(CAPT, "notif_amis_3_partie_ouverte.png") });
      await page.close();
    };
    const jeux = Object.keys(CREER); await essai("puissance"); await Promise.all([0, 1, 2, 3].map(async (k) => { for (let i = k; i < jeux.length; i += 4) if (jeux[i] !== "puissance") await essai(jeux[i]).catch(e => rates.push([jeux[i], e.message.split("\n")[0]])); }));
    ok(rates.length === 0, "les " + jeux.length + " jeux : Bob arrive dans la partie, sans formulaire, sans bandeau en double, et l'adresse redevient la sienne", rates);
    const vis = (await db()).evenements.filter(e => e.participant_id === pb.pid && e.type === "visite" && e.donnees.entree === "notification"); ok(vis.length === jeux.length, "ces visites sont notées « notification », jamais « retour spontané »", vis.length);

    console.log("4. Du côté de celui qui invite");
    await rpc("am_pouls", { p_joueur: code("Bob").joueur, p_activite: "absent", p_complet: false }); await rpc("am_pouls", { p_joueur: code("Ines").joueur, p_activite: "absent", p_complet: false }); await pi.goto("about:blank");
    await rpc("am_pouls", { p_joueur: code("Bob").joueur, p_activite: "absent", p_complet: false }); await rpc("am_pouls", { p_joueur: code("Ines").joueur, p_activite: "absent", p_complet: false });
    const inviter = async (nom) => { await pa.click('#nav-bas [data-ecran="amis"]'); const li = pa.locator("#amis-zone .amis-liste li", { hasText: nom }).last(); await attendre(async () => /Inviter/.test(await li.locator("[data-jouer]").innerText()), 25000); await li.locator("[data-jouer]").click(); await pa.locator('#amis-zone .amis-choix [data-jeu="puissance"]').click(); await pa.waitForSelector("#dlg-joueur[open]"); await pa.locator("#dlg-joueur button", { hasText: /Sans/ }).first().click(); await pa.waitForTimeout(150); const v = pa.locator("#dlg-joueur[open] button.primary"); if (await v.count()) await v.first().click(); await pa.waitForSelector("#a-prevenir"); };
    await inviter("Bob"); let t = await pa.locator("#a-prevenir").innerText(); ok(/Bob reçoit une notification/.test(t) && /Envoyer aussi le lien/.test(t), "Bob est absent et a activé : « " + t.split("\n")[0] + " »");
    ok(await pa.locator(".notif-attente [data-notif]").isVisible(), "salle d'attente sans chrono : « Me prévenir quand c'est à moi »"); await pa.capture("4_salle_attente");
    await pa.locator(".notif-attente [data-notif]").click(); await pa.waitForFunction(() => /Une notification te dira/.test(document.querySelector(".notif-attente").innerText));
    a = await app(pa.pid); ok(a.length === 1 && a[0].parties && !a[0].grille, "un toucher : Alice sera prévenue, et l'écran le dit");
    await pa.click('#nav-bas [data-ecran="accueil"]'); await inviter("Ines"); t = await pa.locator("#a-prevenir").innerText(); ok(/Ines est hors ligne : envoie-lui l'invitation/.test(t), "Ines n'a rien activé : on propose d'envoyer le lien, comme avant", t);

    console.log("5. iPhone");
    await pi.goto(`${BASE}/?p=${pi.pid}`); await pi.waitForSelector("#nav-bas:not(.hidden)"); await pi.click('#nav-bas [data-ecran="amis"]'); await pi.waitForSelector("#notif-amis", { timeout: 25000 }); await pi.click('#notif-amis [data-notif="parties"]'); await pi.waitForSelector("#dlg-notif[open]");
    t = await pi.locator("#dlg-notif").innerText(); ok(/Crée ton compte/.test(t) && /Sur l'écran d'accueil/.test(t) && /Activer les notifications/.test(t) && await pi.locator("#etapes-notif li").count() === 4, "Safari : quatre étapes, le compte d'abord (il ramène les amis dans l'application)"); await pi.capture("5_iphone_etapes");
    await pi.click("#notif-compte"); await pi.fill("#cpt-nom", "Ines"); await pi.fill("#cpt-mdp", "motdepasse"); await pi.locator("#dlg-joueur .primary").click(); await pi.waitForSelector("#cpt-code"); await pi.locator("#dlg-joueur .primary").click(); await pi.waitForTimeout(200);
    await pi.click('#notif-amis [data-notif="parties"]'); await pi.waitForSelector("#dlg-notif[open]"); t = await pi.locator("#dlg-notif").innerText();
    ok(await pi.locator("#etapes-notif li").count() === 3 && /Se connecter/.test(t) && /Ines/.test(t) && !/Crée ton compte/.test(t), "compte créé : trois étapes, avec son nom pour se connecter", t); await pi.click("#dlg-notif [data-close]");
    // L'application installée : autre mémoire, même adresse personnelle.
    const ctx = await browser.newContext({ ...devices["iPhone 13"], deviceScaleFactor: 2 }); await ctx.addInitScript(() => { try { localStorage.setItem("quotidien_regles_vues", "true"); } catch (e) {} }); await ctx.addInitScript(fauxNavigateur, { permission: "default", installe: true });
    const pw = await ctx.newPage(); pw.on("pageerror", e => erreurs.push("installée : " + e)); await pw.goto(`${BASE}/?p=${pi.pid}`); await pw.waitForSelector("#accueil-notif:not(.hidden)");
    const place = await pw.evaluate(() => ["accueil-compte", "accueil-notif", "carte-jour"].map(i => document.getElementById(i).getBoundingClientRect().top)); ok(place[0] < place[1] && place[1] < place[2] && place[1] < 420, "application installée : les deux dernières étapes sont en haut de l'accueil", place);
    ok(await pw.locator('#accueil-compte [data-compte="connecter"]').isVisible() && await pw.locator('#accueil-notif [data-notif="grille parties"]').isVisible(), "application installée : l'accueil propose de se connecter et d'activer les notifications"); await pw.waitForTimeout(600); await pw.screenshot({ path: path.join(CAPT, "notif_amis_6_application.png") });
    // Dans le désordre : elle active AVANT de se connecter. L'abonnement suit son compte.
    await pw.click('#accueil-notif [data-notif="grille parties"]'); await pw.waitForSelector("#accueil-notif", { state: "hidden" }); a = await app(pi.pid);
    ok(a.length === 1 && a[0].grille && a[0].parties && a[0].joueur !== code("Ines").joueur, "« Activer » : la grille et les parties d'un seul geste"); ok(await pw.evaluate(() => document.getElementById("accueil-maj").nextElementSibling.id) === "accueil-compte", "une fois fait, l'accueil reprend son ordre habituel");
    await pw.click('#accueil-compte [data-compte="connecter"]'); await pw.fill("#cpt-nom", "Ines"); await pw.fill("#cpt-mdp", "motdepasse"); await pw.locator("#dlg-joueur .primary").click();
    const suivi = await attendre(async () => { const l = (await db()).notif_abonnements.filter(x => x.endpoint === a[0].endpoint); return l.length === 1 && l[0].joueur === code("Ines").joueur && l[0].grille && l[0].parties; }, 10000);
    ok(suivi, "puis elle se connecte : son téléphone est relié à ses amis, sans rien refaire");

    console.log("6. Réglages et refus");
    await pi.click('#notif-amis [data-notif="non"]'); await pi.waitForSelector("#notif-amis", { state: "detached" }); await pi.goto(`${BASE}/?p=${pi.pid}`); await pi.waitForSelector("#nav-bas:not(.hidden)"); await pi.click('#nav-bas [data-ecran="amis"]'); await pi.waitForSelector("#amis-resume"); ok(await pi.locator("#notif-amis").count() === 0, "« Non merci » : ce n'est plus proposé");
    if (await pi.locator("#inv-non").isVisible()) await pi.click("#inv-non"); await pi.click("#btn-son"); ok(await pi.locator("#reglage-notif-parties").isVisible(), "… mais le réglage reste dans 🔊");
    ok(erreurs.length === 0, "aucune erreur", erreurs.slice(0, 5));
  } catch (e) { console.log("  ÉCHEC (exception) " + e.message.split("\n").slice(0, 4).join(" / ") + (e.stack.match(/amis\.js:\d+/g) || "")); echecs++; if (erreurs.length) console.log("erreurs : " + erreurs.slice(0, 5).join(" | ")); }
  await browser.close(); srv.kill(); console.log(echecs ? `\n${echecs} échec(s)` : "\nNotifications entre amis : tous les tests passent."); process.exit(echecs ? 1 : 0);
})();
