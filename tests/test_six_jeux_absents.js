// Puissance 4, dames, échecs, bataille navale, bataille et petits chevaux entre amis : réseau coupé en pleine partie (c'est
// écrit, puis ça s'efface), avec et sans chrono. Petits chevaux, bataille et mini-tournoi d'échecs : lancer sans l'hôte parti.
// Lancer : node tests/test_six_jeux_absents.js
const { chromium, devices } = require("playwright"), { spawn } = require("child_process"), path = require("path"), fs = require("fs");
const PORT = 8984, BASE = `http://localhost:${PORT}`, CAPT = process.env.CAPTURES || path.join(__dirname, "..", "captures_tests"), PHRASE = "Connexion perdue : ça reprend dès son retour.";
let echecs = 0, total = 0;
const ok = (c, m, d) => { total++; console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
const pause = (ms) => new Promise(r => setTimeout(r, ms));
const rpc = async (n, p) => (await fetch(`${BASE}/rest/v1/rpc/${n}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(p) })).json();
const attendre = async (f, ms = 12000) => { const fin = Date.now() + ms; for (;;) { const r = await f().catch(() => null); if (r || Date.now() > fin) return r; await pause(80); } };
(async () => {
  const srv = spawn("node", [path.join(__dirname, "serveur_test.js")], { env: { ...process.env, PORT: String(PORT) } }); await pause(900); fs.mkdirSync(CAPT, { recursive: true });
  const nav = await chromium.launch(), erreurs = [];
  const telephone = async (nom, appareil, lien, X) => {
    const c = await nav.newContext({ ...devices[appareil], reducedMotion: "reduce" }); await c.addInitScript(() => { try { localStorage.setItem("quotidien_regles_vues", "true"); } catch (e) {} });
    const p = await c.newPage(); p.setDefaultTimeout(12000); p.on("pageerror", e => erreurs.push(nom + " " + e)); await p.goto(lien); await p.fill(`#${X}-champ-pseudo`, nom); await p.click(`#${X}-form-rejoindre button[type=submit], #${X}-form-rejoindre button`); return p; };
  const A = (x) => "hote-" + x + "-0001";
  try {
    // X : préfixe ; url : nom dans le lien ; I : ligne d'information.
    const couper = async (nom, X, url, ecran, creer, lancer, avant) => {
      const j = A(nom.replace(/\W/g, "").slice(0, 8)), dit = (m) => `${nom} : ${m}`, { code } = await rpc(creer[0], { p_joueur: j, p_pseudo: "Alice", ...creer[1] }), ids = { p_code: code, p_joueur: j }, I = `#${X}-msg`;
      const pb = await telephone("Bob", "iPhone SE", `${BASE}/?${url}=${code}`, X), R = X === "ch" ? "c" : X, vivant = setInterval(() => rpc(R + "_etat", { ...ids, p_partie: null }).catch(() => {}), 2000);
      if (lancer) { await pause(500); await rpc(lancer, { ...ids, p_total: 2, p_nb: 2, p_bots: [], p_partie: 0 }); }
      await pb.waitForSelector(I, { state: "attached" }); if (avant) await avant(pb); await pause(1200);
      const info = () => pb.evaluate((s) => { const e = document.querySelector(s); return e && e.offsetWidth ? e.textContent : ""; }, I), texteAvant = await info();
      await pb.context().setOffline(true); await pause(4000); ok(!/Connexion perdue/.test(await info()), dit("une coupure de quelques secondes ne dit rien"), await info());
      ok(await attendre(async () => await info() === PHRASE, 9000), dit("coupure qui dure : c'est écrit"), await info()); await pause(500);
      // Pendant le placement de la flotte, la ligne est sous la grille : il faut descendre un peu pour la voir, comme avant.
      const place = await pb.evaluate((s) => { const e = document.querySelector(s); if (document.querySelector("#bn-pret")) e.scrollIntoView({ block: "nearest", behavior: "instant" }); const r = e.getBoundingClientRect(); return [e.scrollWidth <= e.clientWidth + 1, r.top >= -1 && r.bottom <= innerHeight + 1, document.documentElement.scrollWidth <= innerWidth]; }, I); ok(place.every(Boolean), dit("lisible en entier sur le plus petit iPhone"), place);
      await pb.screenshot({ path: path.join(CAPT, `coupure_${nom.replace(/\W+/g, "_")}.png`) });
      await pb.context().setOffline(false); ok(await attendre(async () => { const t = await info(); return t && !/Connexion perdue/.test(t); }, 6000), dit("connexion revenue : le message part, la ligne du jeu revient"), [texteAvant, await info()]);
      clearInterval(vivant); await pb.context().close();
    };
    const lots = [
      () => couper("Puissance 4 sans chrono", "p4", "puissance", "puissance", ["p4_creer", { p_duree: 0 }]),
      () => couper("Puissance 4 au chrono", "p4", "puissance", "puissance", ["p4_creer", { p_duree: 60 }]),
      () => couper("Dames", "dm", "dames", "dames", ["dm_creer", { p_duree: 0 }]),
      () => couper("Echecs", "ec", "echecs", "echecs", ["ec_creer", { p_duree: 0, p_genre: "duel" }]),
      () => couper("Echecs au chrono", "ec", "echecs", "echecs", ["ec_creer", { p_duree: 180, p_genre: "duel" }]),
      () => couper("Navale placement", "bn", "navale", "navale", ["bn_creer", { p_duree: 0 }]),
      () => couper("Navale flotte prete", "bn", "navale", "navale", ["bn_creer", { p_duree: 180 }], null, async (p) => { await p.click("#bn-pret"); }),
      () => couper("Bataille", "bt", "bataille", "bataille", ["bt_creer", { p_jeu: 32, p_places: 2 }]),
      () => couper("Petits chevaux", "ch", "chevaux", "chevaux", ["c_creer", { p_nom: "" }], "c_lancer")];
    for (let i = 0; i < lots.length; i += 3) await Promise.all(lots.slice(i, i + 3).map(f => f()));

    // L'hôte ferme l'application avant d'avoir lancé.
    const sansHote = async (nom, X, url, creer, bouton, enJeu, etat) => {
      const j = A("parti" + X), dit = (m) => `${nom} : ${m}`, { code } = await rpc(creer[0], { p_joueur: j, p_pseudo: "Alice", ...creer[1] }), lien = `${BASE}/?${url}=${code}`, ici = () => rpc(etat, { p_code: code, p_joueur: j, p_partie: null });
      const pb = await telephone("Bob", "iPhone SE", lien, X); await pause(400); const pc = await telephone("Chloe", "iPhone 13", lien, X); await pc.waitForSelector(`#ecran-${url} .spin`); await ici(); const txt = (p) => p.locator("#ecran-" + url).innerText(), a = (p) => p.locator(bouton).count();
      ok(await attendre(async () => /Alice/.test(await txt(pc)) && await a(pb) === 0 && await a(pc) === 0, 4000), dit("hôte présent : lui seul peut lancer"));
      ok(await attendre(async () => await a(pb) === 1 && /Alice n'est plus là : tu peux lancer/.test(await txt(pb)), 20000) && await a(pc) === 0, dit("Alice partie : Bob a le bouton, Chloe non"), await txt(pb));
      ok(await attendre(async () => /Bob (la )?lance/.test(await txt(pc)), 5000), dit("Chloe lit que c'est Bob qui lance"), (await txt(pc)).slice(0, 400));
      await pb.locator(bouton).scrollIntoViewIfNeeded(); await pb.screenshot({ path: path.join(CAPT, `sans_hote_${X}.png`) });
      await ici(); ok(await attendre(async () => await a(pb) === 0, 5000), dit("Alice revient : le bouton repart chez elle"));
      await attendre(async () => await a(pb) === 1, 20000); await pb.click(bouton);
      ok(await attendre(async () => await pb.locator(enJeu).count() > 0 && await pc.locator(enJeu).count() > 0, 10000), dit("Bob lance : la partie s'ouvre chez les deux"), await txt(pb));
      for (const p of [pb, pc]) await p.context().close();
    };
    await Promise.all([
      sansHote("Petits chevaux", "ch", "chevaux", ["c_creer", { p_nom: "" }], "#ch-lancer", "#ch-msg", "c_etat"),
      sansHote("Bataille", "bt", "bataille", ["bt_creer", { p_jeu: 32, p_places: 4 }], "#bt-demarrer", "#bt-msg", "bt_etat"),
      sansHote("Mini-tournoi", "ec", "echecs", ["ec_creer", { p_duree: 180, p_genre: "tournoi" }], "#ec-lancer", "#ec-msg, .ec-classement", "ec_etat")]);
    ok(!erreurs.length, "aucune erreur dans les pages", erreurs);
  } catch (e) { ok(false, "arrêt : " + e.message.slice(0, 500)); }
  await nav.close(); srv.kill(); console.log(echecs ? `\n${echecs} échec(s) sur ${total}` : `\n${total} vérifications, tout est bon`); process.exit(echecs ? 1 : 0);
})();
