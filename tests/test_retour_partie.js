// Quiz éclair, Coup de crayon et Où ça ?, trois téléphones : l'un est absent au lancement puis revient (il joue), abandonne (il regarde),
// et un autre perd sa connexion (c'est écrit, puis ça disparaît quand elle revient). Lancer : node tests/test_retour_partie.js
const { chromium, devices } = require("playwright"), { spawn } = require("child_process"), path = require("path"), fs = require("fs");
const PORT = 8987, BASE = `http://localhost:${PORT}`, G = require(path.join(__dirname, "..", "grilles.json")), CAPT = process.env.CAPTURES || path.join(__dirname, "..", "captures_tests");
let echecs = 0, total = 0;
const ok = (c, m, d) => { total++; console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
const outil = (u) => fetch(`${BASE}/__test/${u}`).then(r => r.text()), pause = (ms) => new Promise(r => setTimeout(r, ms));
const rpc = async (n, p) => (await fetch(`${BASE}/rest/v1/rpc/${n}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(p) })).json();
const attendre = async (f, ms = 12000) => { const fin = Date.now() + ms; for (;;) { const r = await f().catch(() => null); if (r || Date.now() > fin) return r; await pause(80); } };
(async () => {
  const srv = spawn("node", [path.join(__dirname, "serveur_test.js")], { env: { ...process.env, PORT: String(PORT) } }); await pause(900); fs.mkdirSync(CAPT, { recursive: true });
  const nav = await chromium.launch(), erreurs = [];
  try {
    const cal = {}; G.forEach((g, i) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + i); cal[new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(d)] = g.id; });
    const ses = await rpc("a_creer_session", { code: "code-test", p_nom: "Retour", p_calendrier: cal });
    const page = async (ctx, nom) => { const p = await ctx.newPage(); p.setDefaultTimeout(12000); p.on("pageerror", e => erreurs.push(nom + " " + e)); return p; };
    const telephone = async () => { const c = await nav.newContext({ ...devices["iPhone 13"], reducedMotion: "reduce" }); await c.addInitScript(() => { try { localStorage.setItem("quotidien_regles_vues", "true"); } catch (e) {} }); return c; };
    // X : les identifiants de l'écran ; O : les outils du serveur de test ; I : la ligne d'information.
    const jouer = async (jeu, nom, X, O = X, I = `#${X}-info`, repere = I) => {
      const lire = async (c) => JSON.parse(await outil(`${O}_lire?code=${c}`)), dit = (m) => `${nom} : ${m}`;
      const [{ id }] = await rpc("a_creer_participants", { code: "code-test", p_session: ses.id, n: 1 }), ca = await telephone(), pa = await page(ca, "Alice"); await pa.goto(`${BASE}/?p=${id}`); await pa.waitForSelector("#nav-bas:not(.hidden)"); await pa.click('#nav-bas [data-ecran="amis"]'); await pa.fill("#amis-champ-pseudo", "Alice " + X); await pa.click("#amis-form-profil button[type=submit]"); await pa.waitForSelector("#amis-code", { state: "attached" });
      await pa.click('#nav-bas [data-ecran="accueil"]'); await pa.click(`#btn-${jeu}`); await pa.click(`#${X}-creer`); await pa.waitForSelector(`#${X}-code`); const code = (await pa.locator(`#${X}-code`).innerText()).replace(/\s/g, ""), lien = `${BASE}/?${jeu}=${code}`;
      const inviter = async (n) => { const c = await telephone(), p = await page(c, n); await p.goto(lien); await p.fill(`#${X}-champ-pseudo`, n); await p.click(`#${X}-form-rejoindre button`); await p.waitForSelector(`#${X}-codebox`); return p; };
      const pb = await inviter("Bob"); let pc = await inviter("Chloé"); const cc = pc.context(), texte = (p) => p.locator(`#ecran-${jeu}`).innerText(), membre = async (n) => (await lire(code)).membres.find(m => m.pseudo === n);
      await pc.close(); await outil(`${O}_absents?code=${code}&pseudo=${encodeURIComponent("Chloé")}`); await pa.click(`#${X}-pret`); await pb.click(`#${X}-pret`); await attendre(async () => (await lire(code)).partie === 1); ok(!(await membre("Chloé")).joue, dit("la partie part sans l'absente"));
      pc = await page(cc, "Chloé"); await pc.goto(lien); await pc.waitForSelector(I, { state: "attached" }); ok(await attendre(async () => (await membre("Chloé")).joue) && !/Tu as quitté|Tu regardes la partie/.test(await texte(pc)), dit("elle revient : elle joue, et rien ne dit qu'elle a quitté"));
      await pc.click(`#${X}-quitter`); await pc.click("#quitter-abandon"); if (await attendre(async () => /Abandonner/.test(await pc.locator("#quitter-titre").innerText()), 1500)) await pc.click("#quitter-oui"); await attendre(async () => !(await membre("Chloé")).joue); await pc.goto(lien); ok(await attendre(async () => /Tu as quitté cette partie|Tu regardes la partie/.test(await texte(pc))) && !(await membre("Chloé")).joue, dit("elle abandonne : elle regarde la suite"));
      if (jeu === "crayon") { await outil(`cr_temps?code=${code}&ms=16000`); await attendre(async () => (await lire(code)).phase === "dessin"); }
      const info = (p) => p.locator(I).innerText(); await pause(500); const haut = await pb.locator(repere).boundingBox(); await pb.context().setOffline(true); await pause(4000); ok(!/Connexion perdue/.test(await info(pb)), dit("une coupure de quelques secondes ne dit rien")); ok(await attendre(async () => /^Connexion perdue : ça reprend dès son retour\.$/.test(await info(pb)), 9000), dit("coupure qui dure : c'est écrit sous le jeu"));
      const b = await pb.locator(repere).boundingBox(); ok(!haut || Math.abs(b.y - haut.y) < 2 && (repere === I || Math.abs(b.height - haut.height) < 2), dit("rien ne se décale au-dessus"), [haut, b]); await pb.screenshot({ path: path.join(CAPT, `retour_coupure_${jeu}.png`) });
      ok(!/Connexion perdue/.test(await info(pa)), dit("les autres ne voient rien")); await pb.context().setOffline(false); ok(await attendre(async () => !/Connexion perdue/.test(await info(pb)), 6000), dit("connexion revenue : le message part tout seul"));
      for (const p of [pa, pb, pc]) await p.context().close();
    };
    await Promise.all([jouer("quiz", "Quiz éclair", "qz"), jouer("crayon", "Coup de crayon", "cr"), jouer("lieux", "Où ça ?", "lx", "ou", "#lx-bas .lx-note", "#lx-cadre")]); ok(!erreurs.length, "aucune erreur dans les pages", erreurs);
  } catch (e) { ok(false, "arrêt : " + e.message.slice(0, 500)); }
  await nav.close(); srv.kill(); console.log(echecs ? `\n${echecs} échec(s) sur ${total}` : `\n${total} vérifications, tout est bon`); process.exit(echecs ? 1 : 0);
})();
