// Tests de bout en bout : « Découvrir les autres jeux » (29/12/2026). Une personne ouvre le lien d'une partie, joue sans être
// inscrite, puis touche le bouton : elle est inscrite à ce moment-là, devient amie avec la personne qui a créé la partie, garde
// son pseudo et ses parties, et arrive dans Quotidien en entier. Vérifié pour les 17 jeux entre amis et pour le lien d'ami.
// Lancer : node tests/test_decouvrir_parcours.js (environ 1 min)
const { chromium, devices } = require("playwright");
const { spawn } = require("child_process");
const path = require("path");
const PORT = Number(process.env.PORT_TEST) || 8879, BASE = `http://localhost:${PORT}`;
const G = require(path.join(__dirname, "..", "grilles.json"));
const CAPT = process.env.CAPTURES || path.join(__dirname, "..", "captures_tests");
let echecs = 0;
const ok = (c, m, d) => { console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
const db = async () => (await fetch(BASE + "/__test/db")).json();
const rpc = async (nom, params) => (await fetch(`${BASE}/rest/v1/rpc/${nom}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) })).json();
const attendre = async (f, ms = 9000) => { const fin = Date.now() + ms; for (;;) { const r = await f().catch(() => null); if (r || Date.now() > fin) return r; await new Promise(x => setTimeout(x, 40)); } };

(async () => {
  const srv = spawn("node", [path.join(__dirname, "serveur_test.js")], { env: { ...process.env, PORT: String(PORT) }, stdio: "inherit" });
  await new Promise(r => setTimeout(r, 800)); require("fs").mkdirSync(CAPT, { recursive: true });
  const browser = await chromium.launch(), erreurs = [];
  const telephone = async (nom, options = devices["iPhone 13"]) => {
    const ctx = await browser.newContext(options); await ctx.addInitScript(() => { try { localStorage.setItem("quotidien_regles_vues", "true"); } catch (e) {} });
    const page = await ctx.newPage(); page.on("pageerror", e => erreurs.push(nom + " " + e)); page.on("console", m => { if (m.type() === "error") erreurs.push(nom + " " + m.text()); }); return page;
  };
  const photo = (page, nom, plus) => page.screenshot(Object.assign({ path: path.join(CAPT, "dv_" + nom + ".png") }, plus));
  const bouton = (page) => page.locator("[data-decouvrir]:visible").first(), accueil = (page) => page.waitForSelector("#ecran-accueil:not(.hidden)", { timeout: 9000 });
  const joueurDe = (page) => page.evaluate(() => localStorage.getItem("quotidien_appareil")), pidDe = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("quotidien_pid")));
  const rejoindre = async (page, pseudo) => { const f = page.locator('form[id$="form-rejoindre"]'); await f.waitFor(); await f.locator("input").first().fill(pseudo); await f.locator("button[type=submit]").click(); await f.waitFor({ state: "detached" }); };
  try {
    const cal = {}; G.forEach((g, i) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + i); cal[new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(d)] = g.id; });
    const session = await rpc("a_creer_session", { code: "code-test", p_nom: "Découvrir", p_calendrier: cal }), [{ id: PA }] = await rpc("a_creer_participants", { code: "code-test", p_session: session.id, n: 1 });
    const pa = await telephone("Alice"); await pa.goto(`${BASE}/?p=${PA}`); await pa.waitForSelector("#nav-bas:not(.hidden)"); await pa.click('#nav-bas [data-ecran="amis"]'); await pa.fill("#amis-champ-pseudo", "Alice"); await pa.click("#amis-form-profil button[type=submit]"); await pa.waitForSelector("#amis-form-profil", { state: "detached" });
    const A = await joueurDe(pa);

    console.log("1. Puissance 4 : une vraie partie, jusqu'au bout");
    const c = (await rpc("p4_creer", { p_joueur: A, p_pseudo: "Alice", p_duree: 0 })).code, avant = (await db()).participants.length;
    const pv = await telephone("Zoé"); await pv.goto(`${BASE}/?puissance=${c}`); await pv.waitForSelector("#p4-form-rejoindre");
    ok(/tu joues sans t'inscrire/.test(await pv.locator("#ecran-puissance").innerText()) && !await bouton(pv).isVisible() && !/en cours de test/.test(await pv.locator("body").innerText()), "à l'arrivée : la phrase dit qu'on joue sans s'inscrire, pas encore de bouton"); await photo(pv, "1_arrivee");
    await rejoindre(pv, "Zoé"); await pv.waitForSelector("#p4-plateau"); ok(!await bouton(pv).isVisible(), "pendant la partie : rien ne gêne le jeu");
    await rpc("p4_abandonner", { p_code: c, p_joueur: A, p_partie: 1 }); await bouton(pv).waitFor();
    ok(/Rejouer/.test(await pv.locator("#p4-fin, .actions-fin").first().innerText()) && await pv.evaluate(() => { const b = document.querySelector("[data-decouvrir]"), r = [...document.querySelectorAll("#ecran-puissance button")].find(x => /Rejouer/.test(x.innerText)); return b.getBoundingClientRect().top > r.getBoundingClientRect().bottom; }), "à la fin : « Rejouer » reste en premier, « Découvrir les autres jeux » vient après");
    await pv.waitForTimeout(700); await photo(pv, "2_fin", { fullPage: true });
    let d = await db(); ok(d.participants.length === avant && await pidDe(pv) === null, "tant qu'on n'a pas touché le bouton, personne n'est inscrit");
    await pv.evaluate(() => { const b = document.querySelector("[data-decouvrir]"); b.click(); b.click(); }); // double toucher
    await accueil(pv); ok(await pv.locator(".bulle", { hasText: "Alice et toi êtes maintenant amis" }).isVisible(), "arrivée sur l'accueil : « Alice et toi êtes maintenant amis »"); await photo(pv, "3_accueil");
    const pid = await pidDe(pv); d = await db(); const nouv = d.participants.filter(x => x.id === pid)[0];
    ok(d.participants.length === avant + 1 && nouv && nouv.groupe === "invite" && nouv.invite_par === PA, "une seule inscription malgré le double toucher, invitée par Alice", nouv);
    ok(await pv.locator("#nav-bas").isVisible() && new URL(pv.url()).search === "?p=" + pid, "les quatre onglets sont là, l'adresse est devenue son lien personnel");
    ok(await attendre(async () => (await db()).evenements.some(e => e.participant_id === pid && e.type === "visite" && e.donnees.entree === "decouverte" && e.donnees.classe === "premiere_visite")), "sa première visite est comptée, avec l'entrée « decouverte »");
    await pv.click('#nav-bas [data-ecran="amis"]'); const texteAmis = async () => (await pv.locator("#ecran-amis").innerText());
    ok(await attendre(async () => /Alice/.test(await pv.locator("#amis-zone").innerText())) && !await pv.locator("#amis-champ-pseudo").isVisible(), "onglet Amis : Alice est dans sa liste, son pseudo est gardé");
    ok(await pv.evaluate((p) => !Object.keys(localStorage).some(k => /_invite$/.test(k)) && JSON.parse(localStorage.getItem("quotidien_puissance_" + p)).salons.length === 1, pid) && await pv.locator('[data-partie="puissance"]').count() === 1, "sa partie avec Alice l'a suivie", (await texteAmis()).slice(0, 300)); await photo(pv, "4_amis", { fullPage: true });
    ok(await attendre(async () => /Zoé/.test(await pa.locator("#amis-zone").innerText())), "chez Alice, Zoé apparaît dans la liste d'amis, sans demande à accepter");
    await pv.goto(`${BASE}/?puissance=${c}`); await pv.waitForSelector("#p4-revanche, #p4-plateau"); ok(!await bouton(pv).isVisible() && await pv.locator('#ecran-puissance [data-ecran="accueil"]', { hasText: "Autres jeux" }).count() === 1 && (await db()).participants.length === avant + 1, "le même lien rouvert plus tard : joueuse normale, avec « Autres jeux », sans nouvelle inscription");
    await pv.reload(); await pv.waitForTimeout(500); ok(await pv.locator(".bulle", { hasText: "Bienvenue" }).count() === 0, "la bienvenue ne revient pas");

    console.log("2. Panne, puis test complet");
    const c2 = (await rpc("p4_creer", { p_joueur: A, p_pseudo: "Alice", p_duree: 0 })).code, pw = await telephone("Yan", { ...devices["iPhone SE"], viewport: { width: 320, height: 568 } }); await pw.goto(`${BASE}/?puissance=${c2}`); await rejoindre(pw, "Yan"); await pw.waitForSelector("#p4-plateau");
    await rpc("p4_abandonner", { p_code: c2, p_joueur: A, p_partie: 1 }); await bouton(pw).waitFor(); const nb = (await db()).participants.length;
    ok(await pw.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector("[data-decouvrir]").scrollWidth <= document.querySelector("[data-decouvrir]").clientWidth), "écran de 320 px : le bouton tient sans déborder"); await photo(pw, "5_fin_320", { fullPage: true });
    const nbErr = erreurs.length; await pw.route("**/rpc/q_decouvrir", r => r.abort()); await bouton(pw).click(); await pw.locator(".bulle", { hasText: "Connexion impossible" }).waitFor(); ok(await bouton(pw).isEnabled() && (await db()).participants.length === nb, "sans réseau : un message, le bouton redevient utilisable, rien n'est inscrit");
    await pw.unroute("**/rpc/q_decouvrir"); await pw.route("**/rpc/q_decouvrir", r => r.fulfill({ json: { ok: false, raison: "limite atteinte" } })); await bouton(pw).click(); await pw.locator(".bulle", { hasText: "complet pour le moment" }).waitFor(); ok(await pidDe(pw) === null, "plus de place : dit clairement, et on peut continuer à jouer"); await pw.unroute("**/rpc/q_decouvrir"); erreurs.length = nbErr;
    await pw.click("#p4-accueil"); await bouton(pw).waitFor(); ok(/Contre|Seul/.test(await pw.locator("#ecran-puissance").innerText()), "retour à l'accueil du jeu : le bouton y est aussi, plus d'impasse"); await photo(pw, "6_accueil_jeu_320"); await bouton(pw).click(); await accueil(pw); ok(await pw.locator(".bulle", { hasText: "Alice et toi" }).isVisible(), "et il marche");

    console.log("3. Les seize autres jeux");
    const B = { p_joueur: A, p_pseudo: "Alice" }, JEUX = { chevaux: ["c_creer", { p_nom: "" }], cartes: ["dc_creer", { p_nom: "" }], bac: ["b_creer", { p_nom: "" }], groupe: ["g_creer", { p_nom: "" }], echecs: ["ec_creer", { p_duree: 0, p_genre: "duel" }], navale: ["bn_creer", { p_duree: 0 }], dames: ["dm_creer", { p_duree: 0 }],
      couleur: ["pc_creer", { p_format: "moyen" }], yams: ["ym_creer", { p_delai: 259200, p_places: 3 }], szpaki: ["sz_creer", { p_delai: 259200, p_places: 3, p_cible: 11 }], bataille: ["bt_creer", { p_jeu: 32, p_places: 3 }], semblant: ["fx_creer", { p_mode: "distance" }], crayon: ["cr_creer", {}], quiz: ["qz_creer", {}], lieux: ["ou_creer", {}], poker: ["pk_creer", {}] };
    const essai = async ([jeu, [fn, plus]], i) => { const cr = await rpc(fn, { ...B, ...plus }); if (!cr.code) return [jeu, "création", cr];
      const nom = "Ami" + i, p = await telephone(jeu, devices["iPhone 13"]); await p.goto(`${BASE}/?${jeu}=${cr.code}`); await rejoindre(p, nom); await p.waitForTimeout(600);
      // Comme après une partie : un bouton « Découvrir », où qu'il soit dans la page (ici, celui que pose l'accueil du jeu).
      const retour = p.locator('[id$="-retour"]:visible'); if (await retour.count()) await retour.first().click(); else await p.evaluate(() => history.back());
      const oui = p.locator("dialog[open] button, #joueur-corps button").filter({ hasText: /^(Quitter|Oui)/ }); if (await oui.count()) await oui.first().click();
      try { await bouton(p).waitFor({ timeout: 6000 }); } catch (e) { return [jeu, "pas de bouton", (await p.locator("main").innerText()).slice(0, 200)]; }
      if (!/rejoint ta liste d'amis/.test(await p.locator(".decouvrir").first().innerText())) return [jeu, "l'amitié n'est pas annoncée"];
      await bouton(p).click(); await accueil(p); const j = await joueurDe(p), x = await db(), l = x.amis_liens.find(l => [l.a, l.b].includes(j) && [l.a, l.b].includes(A));
      const moi = await pidDe(p), part = x.participants.find(y => y.id === moi); await p.context().close(); return l && l.etat === "ok" && part && part.invite_par === PA ? null : [jeu, "amis ?", l, part]; };
    const liste = Object.entries(JEUX), rates = []; for (let i = 0; i < liste.length; i += 4) rates.push(...(await Promise.all(liste.slice(i, i + 4).map((x, k) => essai(x, i + k).catch(e => [x[0], e.message.slice(0, 200)])))).filter(Boolean));
    ok(liste.length === 16 && !rates.length, "chaque jeu : le bouton, l'inscription, l'amitié avec Alice", rates);

    console.log("4. Lien d'ami");
    const code = (await db()).amis_profils.find(x => x.joueur === A).code, pl = await telephone("Lou"); await pl.goto(`${BASE}/?ami=${code}`); await pl.fill("#amis-champ-pseudo", "Lou"); ok(!/rejoint ta liste/.test(await pl.locator("#ecran-amis").innerText()), "le texte ne promet pas une amitié immédiate"); await photo(pl, "7_lien_ami");
    await pl.click("#amis-form-profil button[type=submit]"); await pl.waitForSelector("#amis-form-profil", { state: "detached" }); await attendre(async () => (await db()).amis_liens.some(l => l.etat === "attente")); await bouton(pl).click(); await accueil(pl);
    const j = await joueurDe(pl), pidLou = await pidDe(pl), x = await db(); ok(x.amis_liens.find(l => l.a === j && l.b === A).etat === "attente" && x.participants.find(y => y.id === pidLou).invite_par === PA, "inscrit, et la demande attend toujours la réponse d'Alice");
    const pm = await telephone("Max"); await pm.goto(`${BASE}/?ami=${code}`); await bouton(pm).click(); await pm.waitForSelector("#amis-champ-pseudo"); await pm.fill("#amis-champ-pseudo", "Max"); await pm.click("#amis-form-profil button[type=submit]");
    ok(await attendre(async () => { const y = await db(), m = y.amis_profils.find(z => z.pseudo === "Max"); return m && y.amis_liens.some(l => l.a === m.joueur && l.b === A && l.etat === "attente"); }) && await pm.locator("#nav-bas").isVisible(), "bouton touché avant d'avoir choisi un pseudo : la demande d'ami n'est pas perdue");
    const c3 = (await rpc("p4_creer", { p_joueur: A, p_pseudo: "Alice", p_duree: 0 })).code, pn = await telephone("Nour"); await pn.goto(`${BASE}/?puissance=${c3}`); await pn.waitForSelector("#p4-form-rejoindre"); await pn.click("#p4-retour"); await bouton(pn).waitFor();
    ok(!/liste d'amis/.test(await pn.locator(".decouvrir").first().innerText()), "partie pas rejointe : aucune amitié annoncée"); await bouton(pn).click(); await accueil(pn); ok(await pn.locator(".bulle", { hasText: /^Bienvenue dans Quotidien !$/ }).isVisible(), "et aucune créée");
    const bulle = await pn.locator(".bulle", { hasText: "Bienvenue" }).boundingBox(); ok(Math.abs(bulle.x + bulle.width / 2 - 195) < 4, "le message est centré dès son apparition", bulle);
    ok(erreurs.length === 0, "aucune erreur dans les consoles", erreurs.slice(0, 4));
  } catch (e) { console.log("  ÉCHEC (exception) " + e.message.split("\n").slice(0, 5).join(" / ")); echecs++; if (erreurs.length) console.log(erreurs.slice(0, 5)); }
  await browser.close(); srv.kill();
  console.log(echecs ? `\n${echecs} échec(s)` : "\nTout est bon"); process.exit(echecs ? 1 : 0);
})();
