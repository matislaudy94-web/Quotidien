// Puissance 4, dames, échecs et bataille navale au chrono, deux téléphones : un coup joué sans réseau (il est annulé, l'horloge
// continue), puis l'autre parti avant son premier coup (je peux quitter, et la fenêtre Quitter dit vrai). Petits chevaux : arrivé
// après le lancement. Bataille : au retour, la ligne et le bouton disent la même chose. Lancer : node tests/test_chrono_attente.js
const { chromium, devices } = require("playwright"), { spawn } = require("child_process"), path = require("path"), fs = require("fs");
const PORT = 8985, BASE = `http://localhost:${PORT}`, CAPT = process.env.CAPTURES || path.join(__dirname, "..", "captures_tests");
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
    const p = await c.newPage(); p.nom = nom; p.setDefaultTimeout(12000); p.on("pageerror", e => erreurs.push(nom + " " + e)); await p.goto(lien);
    if (X) { await p.fill(`#${X}-champ-pseudo`, nom); await p.click(`#${X}-form-rejoindre button`); } return p; };
  const texte = (p, s) => p.evaluate((s) => { const e = document.querySelector(s); return e && e.offsetWidth ? e.innerText.replace(/\s+/g, " ").trim() : ""; }, s);
  const photo = (p, n) => p.screenshot({ path: path.join(CAPT, n + ".png") });
  const J = {
    puissance: { X: "p4", a: "#p4-plateau.a-toi", bob: async (p) => p.click('#p4-plateau [data-col="3"]'), alice: (p) => p.evaluate(() => 0).then(() => ({ f: "p4_jouer", plus: { p_colonne: 0 } })) },
    dames: { X: "dm", a: "#dm-damier.a-toi", bob: async (p) => { await p.locator("#dm-cases button.peut").first().click(); if (await p.locator("#dm-cases button.cible").count()) await p.locator("#dm-cases button.cible").first().click(); },
      alice: async (p, g) => ({ f: "dm_jouer", plus: { p_coup: await p.evaluate(c => window.QuotidienDames.lire(c).coups[0].code, g.partie.coups) } }) },
    echecs: { X: "ec", a: "#ec-damier.a-toi", bob: async (p, g) => { const c = await p.evaluate(l => window.QuotidienEchecs.lire(l).coups[0], g.partie.coups); await p.click(`#ec-cases [data-x="${c.de}"]`); await p.click(`#ec-cases [data-x="${c.a}"]`); },
      alice: async (p, g) => ({ f: "ec_jouer", plus: { p_coup: await p.evaluate(c => window.QuotidienEchecs.lire(c).coups[0].uci, g.partie.coups) } }) },
    navale: { X: "bn", a: "#bn-plateau.a-toi", bob: async (p) => { await pause(300); await p.locator("#bn-cible [data-x]:not([disabled])").first().click(); }, alice: async (p, g) => ({ f: "bn_tirer", plus: { p_case: 99 - g.partie.tirs.length / 2 } }) } };
  const nb = (g, url) => { const p = g.partie; return p.tirs != null ? p.tirs.length / 2 : url === "puissance" ? p.coups.length : p.coups.split(" ").filter(Boolean).length; };
  // Alice n'a pas d'écran : elle existe par ses appels au serveur, et n'est « en ligne » que tant qu'elle appelle.
  const duel = async (url, k) => {
    const { X } = J[url], j = `hote-${X}-${k}`, { code } = await rpc(X + "_creer", { p_joueur: j, p_pseudo: "Alice", p_duree: 180, p_genre: "duel" }), ids = { p_code: code, p_joueur: j }, pb = await telephone("Bob", "iPhone SE", `${BASE}/?${url}=${code}`, X);
    const etat = () => rpc(X + "_etat", { ...ids, p_partie: null }), D = { pb, etat, ids, la: true }; D.vivant = setInterval(() => { if (D.la) etat().catch(() => {}); }, 2000);
    if (X === "bn") { await pb.click("#bn-pret"); const f = await pb.evaluate(() => window.QuotidienNavale.flotteAleatoire()); await rpc("bn_placer", { ...ids, p_partie: 1, p_flotte: f }); await attendre(async () => (await etat()).partie.phase !== "placement" && await pb.locator("#bn-cible").count()); }
    await pb.waitForSelector(J[url].a.split(".")[0]); D.premier = !!await attendre(async () => await pb.locator(J[url].a).count(), 1500);
    D.alice = async () => { const g = await etat(), c = await J[url].alice(pb, g); return rpc(c.f, { ...ids, p_partie: url === "echecs" ? g.partie.id : g.partie.numero, p_n: nb(g, url), ...c.plus }); };
    D.fin = async () => { clearInterval(D.vivant); await pb.context().close(); }; return D; };
  try {
    const essai = async (url, nom) => {
      const { X, a, bob } = J[url], MSG = `#${X}-msg`, dit = (m) => `${nom} : ${m}`;
      const coupe = async () => {
        const D = await duel(url, 1), { pb } = D, moi = async () => (await D.etat()).partie, sec = (t) => { const m = /(\d+):(\d\d)/.exec(t || ""); return m ? m[1] * 60 + +m[2] : null; };
        // Chacun joue une fois, puis c'est à Bob : le chrono tourne.
        for (let i = 0; i < 40 && !((await moi()).tourne && await pb.locator(a).count()); i++) { if (await pb.locator(a).count()) { await bob(pb, await D.etat()); await attendre(async () => !await pb.locator(a).count(), 1500); } else { await D.alice(); await attendre(async () => await pb.locator(a).count(), 2500); } }
        const camp = 1 - (await moi()).mon_camp, H = () => texte(pb, `#${X}-h${camp}`).then(sec), n = nb(await D.etat(), url), g0 = await D.etat();
        ok((await moi()).tourne && await pb.locator(a).count() === 1, dit("chacun a joué, c'est à Bob, le chrono tourne"));
        await pb.context().setOffline(true); await bob(pb, g0);
        ok(await attendre(async () => /n'est pas parti/.test(await pb.evaluate(() => document.body.innerText)) && await pb.locator(a).count() === 1, 9000), dit("sans réseau, le coup est annulé et Bob est prévenu"));
        const h1 = await H(), m1 = await texte(pb, MSG); await photo(pb, "horloge_" + url); await pause(3000); const h2 = await H(), vrai = (await moi()).restes[camp] / 1000;
        ok(h1 != null && h1 - h2 >= 2 && h1 - h2 <= 4, dit("son horloge continue de descendre"), [h1, h2]); ok(Math.abs(h2 - vrai) <= 1.5, dit("et elle dit le vrai temps du serveur"), [h2, vrai]);
        ok(!/Le chrono part/.test(m1 + await texte(pb, MSG)), dit("la phrase fausse a disparu"), m1);
        await pb.context().setOffline(false); await attendre(async () => !/Connexion perdue/.test(await texte(pb, MSG)), 6000); await pause(400); await bob(pb, await D.etat()); ok(await attendre(async () => nb(await D.etat(), url) === n + 1, 6000), dit("réseau revenu : Bob rejoue et le coup part"));
        await pb.click(`#${X}-quitter`); ok(/Ton chrono continue de tourner pendant ton tour/.test(await texte(pb, "#quitter-texte")), dit("chrono parti : la fenêtre Quitter prévient toujours")); await D.fin(); };
      // L'autre part avant son premier coup. commence : Bob a déjà joué le sien, ou non.
      const part = async (commence) => {
        let D = null; for (let k = 0; k < 14; k++) { D = await duel(url, `${commence}${k}`); if (D.premier === commence) break; await D.fin(); D = null; }
        if (!D) { console.log("  (sans objet) " + dit(`Bob ne commence ${commence ? "jamais" : "que lui"} la première partie`)); return; }
        const { pb } = D; if (commence) { for (let i = 0; i < 40 && await pb.locator(a).count(); i++) { await bob(pb, await D.etat()); await pause(900); } }
        D.la = false; const quitter = async () => { await pb.click(`#${X}-quitter`); const t = await texte(pb, "#quitter-texte"); await photo(pb, `quitter_${url}_${commence ? "joue" : "pas_joue"}`); await pb.click("#quitter-non"); return t; }, mot = X === "bn" ? "tir" : "coup";
        const attendu = commence ? `Alice n'est pas là. Tu peux quitter : ton chrono ne partira qu'après son premier ${mot}.` : "Alice n'est pas là. Tu peux quitter : la partie t'attend.";
        ok(await attendre(async () => (await texte(pb, MSG)).endsWith(attendu), 22000), dit(`Alice partie, Bob ${commence ? "a déjà joué" : "n'a pas encore joué"} : « ${attendu} »`), await texte(pb, MSG)); await photo(pb, `absent_${url}_${commence ? "joue" : "pas_joue"}`);
        const q = await quitter(); ok(commence ? q === "Ton chrono partira quand Alice aura joué pour la première fois. Tu peux revenir tant que la partie n'est pas finie." : q === "Le chrono n'est pas parti : la partie t'attend, tu peux la reprendre quand tu veux.", dit("la fenêtre Quitter dit la même chose"), q);
        D.la = true; ok(await attendre(async () => /À Alice de (jouer|tirer)…/.test(await texte(pb, MSG)), 8000), dit("Alice revient : la ligne normale aussi"), await texte(pb, MSG));
        // Ce qui est promis est vrai : tant que l'autre n'a pas joué, le chrono de Bob ne bouge pas.
        const p = (await D.etat()).partie; ok(!p.tourne && p.restes[1 - p.mon_camp] === 180000, dit("le temps de Bob est resté entier"), p.restes); await D.fin(); };
      await Promise.all([coupe(), part(true), part(false)]); };
    const chevaux = async () => {
      const j = "hote-ch-1", { code } = await rpc("c_creer", { p_joueur: j, p_pseudo: "Alice", p_nom: "" }), ids = { p_code: code, p_joueur: j }; await rpc("c_lancer", { ...ids, p_total: 2, p_nb: 2, p_bots: [] });
      const pb = await telephone("Bob", "iPhone SE", `${BASE}/?chevaux=${code}`, "ch"); ok(await attendre(async () => await texte(pb, "#ch-suite") === "Tu joueras la partie suivante."), "Petits chevaux : arrivé après le lancement, Bob lit qu'il jouera la suivante", await texte(pb, "#ecran-chevaux"));
      const vu = await pb.evaluate(() => { const r = document.querySelector("#ch-suite").getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight + 1; }); ok(vu, "Petits chevaux : la phrase se voit sans défiler, même sur le plus petit iPhone"); await photo(pb, "chevaux_spectateur"); await pb.context().close();
      const { code: c2 } = await rpc("c_creer", { p_joueur: j, p_pseudo: "Alice", p_nom: "" }), pc = await telephone("Bob", "iPhone SE", `${BASE}/?chevaux=${c2}`, "ch"); await pause(500); await rpc("c_lancer", { p_code: c2, p_joueur: j, p_total: 2, p_nb: 2, p_bots: [] });
      await pc.waitForSelector("#ch-msg"); ok(await pc.locator("#ch-suite").count() === 0 && await pc.locator("#ch-reactions").count() === 1, "Petits chevaux : celui qui joue ne voit pas cette phrase"); await pc.context().close(); };
    const bataille = async () => {
      const j = "hote-bt-1", { code } = await rpc("bt_creer", { p_joueur: j, p_pseudo: "Alice", p_jeu: 32, p_places: 2 }), ids = { p_code: code, p_joueur: j }, lien = `${BASE}/?bataille=${code}`, pb = await telephone("Bob", "iPhone SE", lien, "bt"); await pb.waitForSelector("#bt-msg"); await pb.goto("about:blank");
      const auto = await attendre(async () => { const g = await rpc("bt_etat", { ...ids, p_partie: null }); return g.membres.find(m => m.pseudo === "Bob").auto; }, 20000); ok(auto, "Bataille : Bob parti plus de 10 secondes, il passe en automatique");
      await pb.goto(lien); await pb.waitForSelector("#bt-retourner"); const lib = await texte(pb, "#bt-retourner"), msg = await texte(pb, "#bt-msg"); await photo(pb, "bataille_retour");
      ok(/Reprendre la main/.test(lib) && msg === "Le serveur retourne tes cartes à ta place. Touche « Reprendre la main » pour les retourner toi-même.", "Bataille : au retour, la ligne et le bouton disent tous les deux « Reprendre la main »", [lib, msg]);
      await attendre(async () => !await pb.locator("#bt-retourner").isDisabled()); await pb.click("#bt-retourner"); ok(await attendre(async () => !/Reprendre la main/.test(await texte(pb, "#bt-retourner")), 6000), "Bataille : le bouton rend bien la main", await texte(pb, "#bt-retourner")); await pb.context().close(); };
    await Promise.all([essai("puissance", "Puissance 4"), chevaux()]); await Promise.all([essai("dames", "Dames"), bataille()]); await essai("echecs", "Échecs"); await essai("navale", "Bataille navale");
    ok(!erreurs.length, "aucune erreur dans les pages", erreurs);
  } catch (e) { ok(false, "arrêt : " + e.stack.slice(0, 600)); }
  await nav.close(); srv.kill(); console.log(echecs ? `\n${echecs} échec(s) sur ${total}` : `\n${total} vérifications, tout est bon`); process.exit(echecs ? 1 : 0);
})();
