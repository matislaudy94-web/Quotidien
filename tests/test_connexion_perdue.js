// Petit bac, Faux-semblant, Poker, Yams, Szpaki, Ultimo et Passe-couleur : quand le réseau tombe en pleine partie entre amis,
// c'est écrit dans la ligne d'information du jeu, puis ça s'efface au retour. Et au Petit bac, une partie se lance sans l'hôte
// parti (il retrouve son rôle à son retour). Lancer : node tests/test_connexion_perdue.js
const { chromium, devices } = require("playwright"), { spawn } = require("child_process"), path = require("path"), fs = require("fs");
const PORT = 8986, BASE = `http://localhost:${PORT}`, CAPT = process.env.CAPTURES || path.join(__dirname, "..", "captures_tests"), PHRASE = "Connexion perdue : ça reprend dès son retour.";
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
    const p = await c.newPage(); p.setDefaultTimeout(12000); p.on("pageerror", e => erreurs.push(nom + " " + e)); await p.goto(lien); await p.fill(`#${X}-champ-pseudo`, nom); await p.click(`#${X}-form-rejoindre button`); return p; };
  try {
    // I : la ligne d'information ; T : ce qui se voit une fois la partie lancée ; seul : Passe-couleur se joue à deux.
    const jouer = async (jeu, nom, X, I, T, creer, lancer, seul) => {
      const A = "hote-" + jeu + "-0001", dit = (m) => `${nom} : ${m}`, { code } = await rpc(creer[0], { p_joueur: A, p_pseudo: "Alice", ...creer[1] }), lien = `${BASE}/?${jeu}=${code}`;
      const pb = await telephone("Bob", "iPhone SE", lien, X), pc = seul ? null : await telephone("Chloé", "iPhone 13", lien, X), ids = { p_code: code, p_joueur: A };
      const vivant = setInterval(() => rpc({ bac: "b", semblant: "fx", poker: "pk", yams: "ym", szpaki: "sz", cartes: "dc", couleur: "pc" }[jeu] + "_etat", { ...ids, p_vu: 0 }).catch(() => {}), 2000);   // Alice reste connectée
      await lancer(ids, [pb, pc].filter(Boolean)); await pb.waitForSelector(T); await pause(1500);
      const info = (p) => p.evaluate((s) => { const e = document.querySelector(s); return e && e.offsetWidth ? e.textContent : ""; }, I);
      await pb.context().setOffline(true); await pause(4000); ok(!/Connexion perdue/.test(await info(pb)), dit("une coupure de quelques secondes ne dit rien"), await info(pb));
      ok(await attendre(async () => await info(pb) === PHRASE, 9000), dit("coupure qui dure : c'est écrit"), await info(pb)); await pause(700); await pb.screenshot({ path: path.join(CAPT, `connexion_${jeu}.png`) });
      const place = await pb.evaluate((s) => { const e = document.querySelector(s), r = e.getBoundingClientRect(); return [e.scrollWidth <= e.clientWidth + 1, r.top >= 0 && r.bottom <= innerHeight, document.documentElement.scrollWidth <= innerWidth]; }, I); ok(place.every(Boolean), dit("en entier à l'écran, sur le plus petit iPhone"), place);
      if (jeu === "bac") ok(await pb.evaluate(() => { const r = document.querySelector("#bac-lettre").getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }), dit("la manche commence en haut de la page : la lettre se voit"));
      if (pc) ok(!/Connexion perdue/.test(await info(pc)), dit("les autres ne voient rien"));
      await pb.context().setOffline(false); ok(await attendre(async () => !/Connexion perdue/.test(await pb.locator("#ecran-" + jeu).innerText()), 6000), dit("connexion revenue : le message part tout seul"));
      clearInterval(vivant); for (const p of [pb, pc].filter(Boolean)) await p.context().close();
    };
    const prets = (sel, f) => async (ids, l) => { for (const p of l) await p.click(sel); await rpc(...f(ids)); };
    const lots = [
      () => jouer("bac", "Petit bac", "bac", "#bac-stop-msg", "#bac-copie", ["b_creer", { p_nom: "Essai" }], async (ids, l) => { for (const p of l) await p.click("#bac-pret"); await attendre(async () => (await rpc("b_etat", ids)).membres.filter(m => m.pret).length === 2); await rpc("b_lancer", { ...ids, p_categories: ["Prénom", "Animal", "Ville"].map(n => ({ id: n[0].toLowerCase(), nom: n })), p_lettres: "A", p_duree: 90 }); }),
      () => jouer("semblant", "Faux-semblant", "fx", "#fx-info", "#fx-mot-zone", ["fx_creer", { p_mode: "distance" }], prets("#fx-pret", ids => ["fx_pret", { ...ids, p_pret: true }])),
      () => jouer("poker", "Poker", "pk", "#pk-dit", "#pk-scene", ["pk_creer", {}], prets("#pk-pret", ids => ["pk_pret", { ...ids, p_pret: true }])),
      () => jouer("yams", "Yams", "ym", "#ym-msg", "#ym-main", ["ym_creer", { p_delai: 30, p_places: 3 }], async () => {}),
      () => jouer("szpaki", "Szpaki", "sz", "#sz-msg", "#sz-table", ["sz_creer", { p_delai: 30, p_places: 3, p_cible: 11 }], async () => {}),
      () => jouer("cartes", "Ultimo", "dc", "#dc-msg", "#dc-table", ["dc_creer", { p_nom: "" }], async (ids) => { await rpc("dc_lancer", { ...ids, p_total: 3, p_regles: {}, p_bots: [] }); }),
      () => jouer("couleur", "Passe-couleur", "pc", "#pc-sous", "#pc-toile", ["pc_creer", { p_format: "facile" }], async (ids, l) => { await l[0].click("#pc-pret"); await attendre(async () => (await rpc("pc_etat", ids)).membres.some(m => m.pret)); await rpc("pc_pret", { ...ids, p_manche: 1 }); }, true)];
    for (let i = 0; i < lots.length; i += 4) await Promise.all(lots.slice(i, i + 4).map(f => f()));

    // Petit bac : l'hôte ferme l'application pour de bon.
    const H = { p_joueur: "hote-parti-0001" }, { code } = await rpc("b_creer", { ...H, p_pseudo: "Alice", p_nom: "Essai" }); H.p_code = code;
    const lien = `${BASE}/?bac=${code}`, pb = await telephone("Bob", "iPhone 13", lien, "bac"); await pb.waitForSelector("#bac-pret"); const pc = await telephone("Chloé", "iPhone 13", lien, "bac"); await pc.waitForSelector("#bac-pret");
    const lire = (p) => p.locator("#ecran-bac").innerText();
    ok(/Alice compris/.test(await lire(pb)) && await pb.locator("#bac-choix-duree").count() === 0, "hôte présent : c'est Alice qui lance et qui règle");
    ok(await attendre(async () => await pb.locator("#bac-lancer").count() === 1 && /Bob compris/.test(await lire(pc)), 20000) && await pb.locator("#bac-choix-duree").count() === 1 && await pc.locator("#bac-choix-duree").count() === 0, "Alice partie : Bob, arrivé le premier, tient son rôle");
    await rpc("b_etat", H); ok(await attendre(async () => await pb.locator("#bac-pret").count() === 1 && /Alice compris/.test(await lire(pc))), "Alice revient : son rôle aussi");
    await attendre(async () => await pb.locator("#bac-lancer").count() === 1, 20000); await pc.click("#bac-pret"); await pb.click("#bac-lancer");
    ok(await attendre(async () => await pb.locator("#bac-roulette").count() === 1 && await pc.locator("#bac-roulette").count() === 1, 8000), "Bob et Chloé sont prêts : la partie démarre sans elle", (await lire(pb)).slice(0, 200));
    ok(!erreurs.length, "aucune erreur dans les pages", erreurs);
  } catch (e) { ok(false, "arrêt : " + e.message.slice(0, 500)); }
  await nav.close(); srv.kill(); console.log(echecs ? `\n${echecs} échec(s) sur ${total}` : `\n${total} vérifications, tout est bon`); process.exit(echecs ? 1 : 0);
})();
