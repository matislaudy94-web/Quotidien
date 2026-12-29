// Tests de bout en bout (29/12/2026) : la fin d'une partie en gros plan, et « Autres jeux » après une partie entre amis.
// 1. Dans les six jeux de plateau, le résultat et « Rejouer » passent devant dès la fin, entiers sur l'écran, puis se reposent.
// 2. « Autres jeux » : contre un ami, leur conversation avec la liste des jeux ; contre quelqu'un d'autre ou un robot, l'accueil.
// Lancer : node tests/test_fin_avant.js (environ 1 min)
const { chromium, devices } = require("playwright");
const { spawn } = require("child_process");
const path = require("path");
const PORT = Number(process.env.PORT_TEST) || 8890, BASE = `http://localhost:${PORT}`;
const CAPT = process.env.CAPTURES || path.join(__dirname, "..", "captures_tests");
let echecs = 0;
const ok = (c, m, d) => { console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
const rpc = async (nom, params) => (await fetch(`${BASE}/rest/v1/rpc/${nom}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) })).json();
const attendre = async (f, ms = 9000) => { const fin = Date.now() + ms; for (;;) { const r = await f().catch(() => null); if (r || Date.now() > fin) return r; await new Promise(x => setTimeout(x, 40)); } };

(async () => {
  const srv = spawn("node", [path.join(__dirname, "serveur_test.js")], { env: { ...process.env, PORT: String(PORT) }, stdio: "inherit" });
  await new Promise(r => setTimeout(r, 800)); require("fs").mkdirSync(CAPT, { recursive: true });
  const browser = await chromium.launch(), erreurs = [];
  const joueur = async (pid, pseudo, options) => {
    const ctx = await browser.newContext(options || devices["iPhone 13"]); await ctx.addInitScript(() => { try { localStorage.setItem("quotidien_regles_vues", "true"); } catch (e) {} });
    const p = await ctx.newPage(); p.on("pageerror", e => erreurs.push(pseudo + " " + e)); p.on("console", m => { if (m.type() === "error") erreurs.push(pseudo + " " + m.text()); });
    await p.goto(`${BASE}/?p=${pid}`); await p.waitForSelector("#nav-bas:not(.hidden)"); await p.click('#nav-bas [data-ecran="amis"]'); await p.fill("#amis-champ-pseudo", pseudo); await p.click("#amis-form-profil button[type=submit]"); await p.waitForSelector("#amis-form-profil", { state: "detached" });
    return { p, id: await p.evaluate(() => localStorage.getItem("quotidien_appareil")) };
  };
  const photo = (p, nom, plus) => p.screenshot(Object.assign({ path: path.join(CAPT, "fa_" + nom + ".png") }, plus));
  const visible = (p) => p.locator(".ecran:not(.hidden)").evaluateAll(l => l.map(e => e.id).join());
  // Le bouton est entier dans l'écran et rien ne le recouvre (les confettis laissent passer le doigt).
  const devant = (p, texte) => p.evaluate((t) => { const b = [...document.querySelectorAll(".en-avant button")].find(x => x.innerText.trim().startsWith(t)); if (!b) return "absent"; const r = b.getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth && b.contains(e) || [r.top, r.bottom, innerHeight, e && e.outerHTML.slice(0, 80)]; }, texte);
  try {
    const session = await rpc("a_creer_session", { code: "code-test", p_nom: "Fins", p_calendrier: {} }), P = await rpc("a_creer_participants", { code: "code-test", p_session: session.id, n: 4 });
    const A = await joueur(P[0].id, "Alice"), B = await joueur(P[1].id, "Bob"), C = await joueur(P[2].id, "Chloé"), S = await joueur(P[3].id, "Sam", { ...devices["iPhone SE"], viewport: { width: 320, height: 568 } });
    const codeA = (await rpc("am_pouls", { p_joueur: A.id, p_complet: true })).code;
    for (const x of [B, S]) await rpc("am_ajouter", { p_joueur: x.id, p_code: codeA });
    for (const d of (await rpc("am_pouls", { p_joueur: A.id, p_complet: true })).demandes) await rpc("am_repondre", { p_joueur: A.id, p_lien: d.lien, p_accepter: true });
    const liens = (await rpc("am_pouls", { p_joueur: A.id, p_complet: true })).amis; ok(liens && liens.filter(x => !x.attente).length === 2, "Alice a deux amis : Bob et Sam", liens);
    const lien = (n) => liens.find(a => a.pseudo === n).lien;
    const a = { p_joueur: A.id, p_pseudo: "Alice" }, b = { p_joueur: B.id, p_pseudo: "Bob" };
    const conv = (await rpc("m_ouvrir", { p_joueur: A.id, p_liens: [lien("Bob")], p_nom: "" })).id;

    console.log("1. Entre amis : six jeux, l'adversaire abandonne");
    const JEUX = { puissance: ["p4", { p_duree: 0 }], dames: ["dm", { p_duree: 0 }], navale: ["bn", { p_duree: 0 }], yams: ["ym", { p_delai: 259200, p_places: 2 }], echecs: ["ec", { p_duree: 0, p_genre: "duel" }], couleur: ["pc", { p_format: "moyen" }] };
    const finir = async (jeu, qui, x, carte) => { const [pre, plus] = JEUX[jeu], c = (await rpc(pre + "_creer", { ...a, ...plus })).code; if (carte) await rpc("m_partie", { p_joueur: A.id, p_conv: conv, p_jeu: jeu, p_code: c });
      await rpc(pre + "_rejoindre", { p_code: c, p_joueur: qui.id, p_pseudo: x }); await qui.p.goto(`${BASE}/?p=${await qui.p.evaluate(() => JSON.parse(localStorage.getItem("quotidien_pid")))}&${jeu}=${c}`);
      if (jeu === "couleur") { await rpc("pc_pret", { p_code: c, p_joueur: A.id, p_manche: 1 }); await qui.p.click("#pc-pret"); await qui.p.waitForSelector("#pc-toile"); await qui.p.waitForTimeout(4500); await rpc("pc_abandonner", { p_code: c, p_joueur: A.id, p_manche: 1 }); }
      else { await qui.p.waitForSelector(`#${pre}-quitter`); await qui.p.waitForTimeout(500); const e = await rpc(pre + "_etat", { p_code: c, p_joueur: A.id }), s = e.salon || e, n = s.partie && s.partie.id || s.partie && s.partie.numero || 1; const r = await rpc(pre + "_abandonner", { p_code: c, p_joueur: A.id, p_partie: n }); if (!r.ok) console.log(jeu, r); }
      return c; };
    for (const jeu of Object.keys(JEUX)) {
      await finir(jeu, B, "Bob", true); const p = B.p, la = await p.waitForSelector(".en-avant", { timeout: 12000 }).catch(() => null); await p.waitForTimeout(450);
      ok(la && await devant(p, "Rejouer") === true && await devant(p, "Autres jeux") === true && /Tu gagnes|gagne/i.test(await p.locator(".en-avant h2").innerText()), `${jeu} : le résultat et « Rejouer » passent devant, entiers sur l'écran`, [await devant(p, "Rejouer"), await devant(p, "Autres jeux")]); await photo(p, "1_" + jeu);
      if (!la) continue;
      if (jeu === "puissance") await p.mouse.click(5, 300); else if (jeu === "dames") await p.keyboard.press("Escape"); else await p.locator("[data-voir-plateau]").click();
      ok(await p.locator(".en-avant").count() === 0 && await p.locator("[data-voir-plateau]").isHidden() && await p.locator(".ecran:not(.hidden) .btn", { hasText: "Rejouer" }).count() >= 1, `${jeu} : reposé (${jeu === "puissance" ? "toucher à côté" : jeu === "dames" ? "Échap" : "« Voir… »"}), le résultat reste dans la page`);
      if (jeu === "puissance") { await photo(p, "2_repose"); await p.waitForTimeout(2600); ok(await p.locator(".en-avant").count() === 0, "et il ne revient pas tout seul"); }
    }

    console.log("2. « Autres jeux » contre un ami : leur conversation, avec la liste des jeux");
    await finir("puissance", B, "Bob", true); await B.p.waitForSelector(".en-avant"); await B.p.locator(".en-avant .btn", { hasText: "Autres jeux" }).click();
    ok(await attendre(async () => await visible(B.p) === "ecran-conv" && /À quoi jouer/.test(await B.p.locator("#dlg-joueur").innerText()) && await B.p.locator("#joueur-corps [data-jeu]").count() >= 15), "la conversation avec Alice, et « À quoi jouer ? » ouvert", await visible(B.p)); await B.p.waitForTimeout(400); await photo(B.p, "3_autres_jeux");
    await B.p.locator('#joueur-corps [data-jeu="chevaux"]').click(); ok(await attendre(async () => await visible(B.p) === "ecran-chevaux"), "il choisit les petits chevaux : la partie est créée", await visible(B.p));
    await finir("dames", S, "Sam", false); await S.p.waitForSelector(".en-avant"); await S.p.waitForTimeout(400); await photo(S.p, "4_320"); ok(await S.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth) && await devant(S.p, "Rejouer") === true, "320 px : rien ne déborde, « Rejouer » se voit", await devant(S.p, "Rejouer"));
    await S.p.locator(".en-avant .btn", { hasText: "Autres jeux" }).click(); ok(await attendre(async () => await visible(S.p) === "ecran-conv" && /À quoi jouer/.test(await S.p.locator("#dlg-joueur").innerText()) && /Alice/.test(await S.p.locator("#conv-titre").innerText())), "partie jouée par un lien, sans conversation : celle avec son ami Alice s'ouvre quand même", await visible(S.p));

    console.log("3. Sinon : l'accueil et ses jeux");
    await finir("puissance", C, "Chloé", false); await C.p.waitForSelector(".en-avant"); await C.p.locator(".en-avant .btn", { hasText: "Autres jeux" }).click(); ok(await attendre(async () => await visible(C.p) === "ecran-accueil"), "contre quelqu'un qui n'est pas un ami : l'accueil", await visible(C.p));
    await finir("yams", B, "Bob", true); await B.p.waitForSelector(".en-avant"); const nb = erreurs.length; await B.p.evaluate(() => {}); await B.p.route("**/rpc/m_*", r => r.abort()); await B.p.locator(".en-avant .btn", { hasText: "Autres jeux" }).click(); ok(await attendre(async () => /ecran-(accueil|conv)/.test(await visible(B.p))), "sans réseau : pas d'impasse", await visible(B.p)); await B.p.unroute("**/rpc/m_*"); erreurs.length = nb;
    const p = C.p; await p.click("#btn-puissance"); await p.click('[data-niveau="facile"]'); await p.waitForSelector("#p4-plateau.a-toi");
    for (let i = 0; i < 90 && await p.locator(".en-avant").count() === 0; i++) { if (await p.locator("#p4-plateau.a-toi").count()) await p.locator("#p4-plateau [data-col]").nth([0, 1, 2, 3, 4, 5, 6][i % 7]).click({ timeout: 700 }).catch(() => {}); await p.waitForTimeout(200); }
    await p.waitForTimeout(450);
    ok(await devant(p, "Rejouer") === true, "contre le robot aussi, « Rejouer » passe devant", await devant(p, "Rejouer")); await photo(p, "5_robot");
    await p.locator(".en-avant .btn", { hasText: /^Rejouer$/ }).click(); ok(await attendre(async () => await p.locator(".en-avant").count() === 0 && await p.locator("#p4-plateau").isVisible() && await p.locator("#p4-fin").innerText() === ""), "« Rejouer » relance une partie, le gros plan disparaît");
    ok(erreurs.length === 0, "aucune erreur dans les pages", erreurs.slice(0, 6));
  } catch (e) { ok(false, "(exception) " + String(e).slice(0, 700)); }
  finally { await browser.close(); srv.kill(); }
  console.log(echecs ? `\n${echecs} échec(s)` : "\nTout est bon"); process.exit(echecs ? 1 : 0);
})();
