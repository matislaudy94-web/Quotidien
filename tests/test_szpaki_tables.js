// Tests de bout en bout : Szpaki entre amis. Table à deux lancée depuis une conversation (cartes données par le serveur,
// main cachée, prises au doigt, délai passé, bandeau, coupure de réseau, décompte, manche suivante, fin, revanche,
// abandon) ; table à trois (code, lien d'un visiteur, ordre des joueurs, abandon : le serveur joue les cartes du joueur
// parti) ; table de quatre lancée à deux ; onglet « Entre amis », interrupteur, traces ; petit écran.
// Lancer : node tests/test_szpaki_tables.js
const { chromium, devices } = require("playwright");
const { spawn } = require("child_process");
const fs = require("fs"), path = require("path");
const PORT = 8815, BASE = `http://localhost:${PORT}`;
const G = require(path.join(__dirname, "..", "grilles.json"));
const CAPT = process.env.CAPTURES || path.join(__dirname, "..", "captures_tests");
global.window = {}; global.localStorage = { getItem: () => null, setItem() {} }; require("../szpaki.js"); const SZ = window.QuotidienSzpaki; delete global.window;
let echecs = 0;
const ok = (c, m, d) => { console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
const db = async () => (await fetch(BASE + "/__test/db")).json();
const outil = (u, corps) => fetch(`${BASE}/__test/${u}`, corps === undefined ? {} : { method: "POST", body: JSON.stringify(corps) }).then(r => r.text());
const rpc = async (nom, params) => (await fetch(`${BASE}/rest/v1/rpc/${nom}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) })).json();
const attendre = async (f, ms = 12000) => { const fin = Date.now() + ms; for (;;) { const r = await f().catch(() => null); if (r || Date.now() > fin) return r; await new Promise(x => setTimeout(x, 100)); } };
const meme = (a, b) => JSON.stringify(a) === JSON.stringify(b), tri = (l) => l.slice().sort((a, b) => a - b);
const sansDebord = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll("#ecran-szpaki *")].filter(e => e.offsetWidth && !e.closest("svg")).every(e => { const r = e.getBoundingClientRect(); return r.right <= innerWidth + 1 && r.left >= -1; }));
const bouton = (page, nom) => page.locator("#joueur-corps").getByRole("button", { name: nom });
// Une carte par son nom court : valeur (A, 2 à 10, V, D, R) et couleur (p pique, c cœur, k carreau, t trèfle).
const K = (t) => { const m = /^(10|[2-9AVDR])([pckt])$/.exec(t); return "pckt".indexOf(m[2]) * 13 + ({ A: 1, V: 11, D: 12, R: 13 }[m[1]] || Number(m[1])) - 1; };
// Un paquet qui commence par ces cartes (centre, puis 4 cartes par joueur en partant du premier), le reste à la suite.
const paquet = (debut) => { const d = debut.map(K); return d.concat(Array.from({ length: 52 }, (_, i) => i).filter(c => !d.includes(c))); };
const FRAC = ["", "⅙", "⅓", "½", "⅔", "⅚"], pt = (k) => (Math.floor(k / 6) || (k % 6 ? "" : "0")) + FRAC[k % 6];   // un score en sixièmes de point, comme l'écran l'écrit
// Ce que l'écran montre.
const centre = (page) => page.$$eval("#sz-centre [data-c]", l => l.map(e => Number(e.dataset.c))), main = (page) => page.$$eval("#sz-main [data-c]", l => l.map(e => Number(e.dataset.c)));
const msg = (page) => page.locator("#sz-msg").innerText(), noms = (page) => page.$$eval("#sz-joueurs .sz-nom", l => l.map(e => e.textContent.trim()));
const nombre = (page, sel) => page.locator(sel).innerText({ timeout: 300 }).then(t => Number(t.trim())), tas = (page, j) => nombre(page, `[data-tas="${j}"]`), dos = (page, j) => page.locator(`[data-main="${j}"] i`).count();
const score = (page, j) => page.locator(`[data-score="${j}"]`).innerText({ timeout: 300 }).then(t => t.replace(/\s/g, "")), chrono = (page) => page.locator("#sz-chrono").innerText();
const titreFin = (page) => page.locator("#sz-titre-fin").innerText({ timeout: 300 }), texteFin = (page) => page.locator("#sz-fin").innerText(), choixFin = (page) => page.locator("#sz-fin .actions-fin button").allInnerTexts().then(l => l.map(t => t.trim()).join(" | "));
const dec = (page, ligne, j) => page.locator(`[data-dec="${ligne}-${j}"]`).innerText({ timeout: 300 }).then(t => t.replace(/\s/g, ""));
// Jouer au doigt : la carte de ma main, les cartes du centre s'il faut choisir (sinon la première façon proposée), puis le bouton.
const jouer = async (page, c, prise) => {
  await page.locator(`#sz-main button[data-c="${c}"]:not(:disabled)`).click();
  if (prise) for (const x of prise) await page.locator(`#sz-centre button[data-c="${x}"]`).click(); else if (await page.locator("#sz-jouer:disabled").count()) await page.locator(".sz-option").first().click();
  await page.click("#sz-jouer:not(:disabled)");
};

(async () => {
  const srv = spawn("node", [path.join(__dirname, "serveur_test.js")], { env: { ...process.env, PORT: String(PORT) }, stdio: "inherit" });
  await new Promise(r => setTimeout(r, 800));
  const browser = await chromium.launch(), erreurs = [], recus = {}; let session = null, coupure = false;
  // vite : les cartes sont montrées sans pauses (le troisième téléphone garde les vraies animations).
  const telephone = async (nom, options = devices["iPhone 13"], vite = true) => {
    const ctx = await browser.newContext(options); await ctx.addInitScript((v) => { try { localStorage.setItem("quotidien_regles_vues", "true"); delete Navigator.prototype.share; } catch (e) {}
      if (v) window.QuotidienSzpakiAlea = Object.assign(() => Math.random(), { vite: true }); }, vite);
    const page = await ctx.newPage(); recus[nom] = []; page.on("pageerror", e => erreurs.push(nom + " " + e)); page.on("console", m => { if (m.type() === "error" && !coupure) erreurs.push(nom + " " + m.text()); });
    // Tout ce que ce téléphone reçoit du serveur sur une table de Szpaki.
    page.on("response", async (r) => { if (!/\/rpc\/sz_/.test(r.url())) return; try { const j = await r.json(); recus[nom].push(j && j.salon ? j.salon : j); } catch (e) {} });
    return page;
  };
  const joueur = async (pseudo, avatar, options) => {
    const page = await telephone(pseudo, options), [{ id }] = await rpc("a_creer_participants", { code: "code-test", p_session: session.id, n: 1 });
    await page.goto(`${BASE}/?p=${id}`); await page.waitForSelector("#nav-bas:not(.hidden)"); await page.evaluate(([i, a]) => window.QuotidienAvatar.enregistrer(i, Object.assign({ choisi: true }, a)), [id, avatar]); await page.reload();
    await page.click('#nav-bas [data-ecran="amis"]'); await page.fill("#amis-champ-pseudo", pseudo); await page.click("#amis-form-profil button[type=submit]"); await page.waitForSelector("#amis-code", { state: "attached" }); return page;
  };
  const profil = async (ps) => (await db()).amis_profils.find(x => x.pseudo === ps), table = async (c) => JSON.parse(await outil(`sz_lire?code=${c}`));
  const lier = async (a, b) => { const x = await profil(a), y = await profil(b); await rpc("am_ajouter", { p_joueur: x.joueur, p_code: y.code }); await rpc("am_ajouter", { p_joueur: y.joueur, p_code: x.code }); };
  // Le test joue à la place des joueurs (par le serveur, comme le feraient leurs téléphones) jusqu'à ce qu'il ne reste que « garder » cartes à jouer dans la manche.
  const filer = async (code, garder) => { const ms = (await db()).sz_membres.filter(m => m.salon === code).sort((a, b) => a.siege - b.siege);
    for (;;) { const L = await table(code); if (L.phase !== "jeu" || L.pioche.length + L.mains.reduce((n, m) => n + m.length, 0) <= garder) return L;
      const c = L.mains[L.tour][0], r = await rpc("sz_jouer", { p_code: code, p_joueur: ms[L.tour].joueur, p_partie: L.partie, p_coup: L.coup, p_carte: c, p_prise: SZ.options(L.centre, c)[0] || [] }); if (!r.ok) throw new Error("coup refusé : " + r.raison); } };
  fs.mkdirSync(CAPT, { recursive: true });
  const photo = (page, nom, plus) => page.screenshot(Object.assign({ path: path.join(CAPT, nom + ".png") }, plus));
  try {
    const cal = {}; G.forEach((gr, i) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + i); cal[new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(d)] = gr.id; });
    session = await rpc("a_creer_session", { code: "code-test", p_nom: "Szpaki", p_calendrier: cal });
    const [pa, pb] = await Promise.all([joueur("Alice", { espece: "chat", costume: "pirate" }), joueur("Bob", { espece: "renard", fond: "ciel" }, { ...devices["iPhone SE"], viewport: { width: 320, height: 568 } })]);
    await lier("Alice", "Bob");

    console.log("1. L'accueil de Szpaki propose les tables");
    await pa.click('#nav-bas [data-ecran="accueil"]'); ok(/Szpaki[\s\S]*Seul ou jusqu'à 4/.test(await pa.locator("#carte-szpaki").innerText()), "la tuile « Szpaki » annonce qu'on y joue seul ou jusqu'à 4 (libellés des tuiles harmonisés le 24/12/2026)", await pa.locator("#carte-szpaki").innerText());
    await pa.click("#btn-szpaki"); await pa.waitForSelector("#sz-creer"); await pa.waitForTimeout(300); await photo(pa, "sz_t1_accueil", { fullPage: true });
    ok(/Entre amis[\s\S]*De 2 à 4 joueurs[\s\S]*personne ne voit la main des autres/.test(await pa.locator("#ecran-szpaki").innerText()) && await pa.locator("#sz-rejoindre").count() === 1 && await pa.locator("#sz-amis").count() === 1 && await pa.locator("#sz-nouvelle").count() === 1 && await sansDebord(pa),
      "sous la partie contre les robots : « Entre amis », avec « Créer une table » et « J'ai un code », et les amis en ligne");
    ok(await pa.locator('#nav-bas [data-ecran="accueil"].on, #nav-bas [data-ecran="accueil"][aria-current]').count() >= 1 || await pa.locator("#nav-bas .on").getAttribute("data-ecran") === "accueil", "ouvert depuis l'accueil, le jeu laisse l'onglet « Accueil » allumé");

    console.log("2. Une table à deux depuis la conversation");
    await pa.click('#nav-bas [data-ecran="amis"]'); await pa.locator("#amis-zone li", { hasText: "Bob" }).locator(".btn-ecrire").click(); await pa.waitForSelector("#conv-titre b"); await pa.waitForFunction(() => /Bob/.test(document.querySelector("#conv-titre").textContent));
    await pa.click("#conv-jouer"); await bouton(pa, /Szpaki/).click(); await pa.waitForTimeout(250);
    ok(/À quel rythme/.test(await pa.locator("#joueur-titre").innerText()) && await pa.locator("#joueur-corps button").count() === 4 && /Tranquille[\s\S]*En direct · 60 secondes[\s\S]*Éclair · 30 secondes/.test(await pa.locator("#joueur-corps").innerText()), "« Jouer », « Szpaki » : à deux dans la conversation, on choisit d'abord le rythme", await pa.locator("#joueur-corps").innerText());
    await bouton(pa, /En direct/).click(); await pa.waitForTimeout(250); await photo(pa, "sz_t2_points");
    ok(/En combien de points/.test(await pa.locator("#joueur-titre").innerText()) && await pa.locator("#joueur-corps button").count() === 5 && /11 points[\s\S]*15 points[\s\S]*21 points[\s\S]*25 points/.test(await pa.locator("#joueur-corps").innerText()) && /21 points/.test(await pa.locator("#joueur-corps button.primary").innerText()),
      "puis le nombre de points : 11, 15, 21 (le jeu de base, mis en avant) ou 25", await pa.locator("#joueur-corps").innerText());
    await bouton(pa, /^11 points/).click(); await pa.waitForSelector("#sz-code"); const C = await pa.locator("#sz-code").innerText(); await photo(pa, "sz_t3_attente");
    let L = await table(C);
    ok(!await pa.locator("#dlg-joueur").evaluate(d => d.open) && L.delai === 60 && L.places === 2 && L.cible === 11 && /En attente des joueurs \(1\/2\)/.test(await pa.locator("#ecran-szpaki").innerText()) && /en 11 points · 60 secondes par tour/.test(await pa.locator("#ecran-szpaki").innerText()) && await pa.locator("#sz-demarrer").count() === 0,
      "la table attend Bob (2 places, en 11 points, 60 secondes par tour)", L);
    // Centre : 5♥ 3♦ 3♣ R♠. Alice : As♠ 6♠ V♥ 8♦. Bob : 2♠ 9♥ D♥ 10♦. Deuxième donne : Alice 4♠ 7♥ R♥ 9♣, Bob 4♥ 7♦ V♠ 5♣.
    await outil(`sz_premier?code=${C}&siege=0`); ok(await outil(`sz_paquets?code=${C}`, [paquet(["5c", "3k", "3t", "Rp", "Ap", "6p", "Vc", "8k", "2p", "9c", "Dc", "10k", "4p", "7c", "Rc", "9t", "4c", "7k", "Vp", "5t"])]) === "ok", "(le test range le paquet de la première manche)");
    await pb.waitForSelector("#invitation:not(.hidden)"); ok(/Alice t'attend à Szpaki/.test(await pb.locator("#invitation").innerText()), "Bob reçoit le bandeau « Alice t'attend à Szpaki »", await pb.locator("#invitation").innerText());
    await pb.locator("#conv-liste [data-conv]").click(); await pb.waitForSelector(".conv-carte [data-partie]"); await photo(pb, "sz_t4_carte");
    ok(/Szpaki[\s\S]*1\/2 joueurs · 60 secondes par tour/.test(await pb.locator(".conv-carte").innerText()) && await pb.locator(".conv-carte [data-partie]").innerText() === "Rejoindre", "et la carte dans la conversation", await pb.locator(".conv-carte").innerText());
    await pb.locator(".conv-carte [data-partie]").click(); await Promise.all([pa, pb].map(p => p.waitForSelector("#sz-main [data-c]")));
    ok(await attendre(async () => /À toi : choisis une carte/.test(await msg(pa)) && /Alice commence la partie/.test(await msg(pb))) && (await table(C)).partie === 1, "un toucher : la table est pleine, la partie commence chez les deux", [await msg(pa), await msg(pb)]);
    L = await table(C);
    ok(meme(await main(pa), ["Ap", "6p", "Vc", "8k"].map(K)) && meme(await main(pb), tri(["2p", "9c", "Dc", "10k"].map(K))) && meme(await centre(pa), ["5c", "3k", "3t", "Rp"].map(K)) && meme(await centre(pb), await centre(pa)) && meme(L.mains[0], await main(pa)) && meme(L.mains[1], await main(pb)),
      "le serveur a donné les cartes : chacun voit sa main, et le même centre", [await main(pa), await main(pb), await centre(pa)]);
    ok(meme(await noms(pa), ["Toi", "Bob"]) && meme(await noms(pb), ["Toi", "Alice"]) && await dos(pa, 1) === 4 && await dos(pb, 1) === 4 && /Pioche : 40/.test(await pa.locator("#sz-pioche").innerText()) && /en 11 points/i.test(await pb.locator("#sz-titre").innerText())
      && await pa.locator(".sz-joueur.actif .sz-nom").innerText() === "Toi" && await pb.locator(".sz-joueur.actif .sz-nom").innerText() === "Alice", "chacun se voit en premier ; de l'autre, le dos de ses 4 cartes ; le joueur dont c'est le tour est allumé");
    const vuesBob = () => recus.Bob.filter(v => v && v.partie), alice0 = L.mains[0];
    ok(vuesBob().length > 0 && vuesBob().every(v => typeof v.partie.pioche === "number" && v.partie.main.every(c => !alice0.includes(c)) && v.membres.every(m => !("main" in m) && typeof m.prises === "number" && typeof m.cartes === "number") && !/"mains"|"joueur"/.test(JSON.stringify(v)))
      && await pb.evaluate((l) => l.every(c => !document.querySelector(`#ecran-szpaki [data-c="${c}"]`)), alice0), "le téléphone de Bob n'a reçu ni la main d'Alice ni la pioche : des nombres de cartes, rien d'autre", vuesBob()[0]);
    ok(await pb.locator("#sz-main button:disabled").count() === 4 && await pb.locator("#sz-jouer").count() === 0 && /^(1:00|0:5\d)$/.test(await chrono(pa)) && /^(1:00|0:5\d)$/.test(await chrono(pb)) && await sansDebord(pb) && await sansDebord(pa),
      "pas mon tour : mes cartes ne se jouent pas ; le temps du tour s'affiche chez les deux ; rien ne déborde, même à 320 px", [await chrono(pa), await chrono(pb)]); await photo(pb, "sz_t5_table_petit");
    // Alice : son 8 peut prendre le 3 de carreau ou le 3 de trèfle. Elle choisit le trèfle.
    await pa.locator(`#sz-main button[data-c="${K("8k")}"]`).click();
    ok(await pa.locator(".sz-option").count() === 2 && await pa.locator("#sz-jouer:disabled").count() === 1 && /2 façons de faire 11/.test(await msg(pa)), "Alice touche son 8 : deux façons de faire 11, à elle de choisir", await msg(pa)); await photo(pa, "sz_t6_choix");
    await pa.locator(`#sz-centre button[data-c="${K("3t")}"]`).click(); await pa.click("#sz-jouer:not(:disabled)");
    ok(await attendre(async () => meme(await centre(pa), ["5c", "3k", "Rp"].map(K)) && meme(await centre(pb), ["5c", "3k", "Rp"].map(K)) && await tas(pa, 0) === 2 && await tas(pb, 1) === 2 && /À toi/.test(await msg(pb))) && await nombre(pb, '[data-trefles="1"]') === 1 && await dos(pb, 1) === 3 && /Dernière prise : Alice/.test(await pb.locator("#sz-dernier").innerText()) && /Dernière prise : toi/.test(await pa.locator("#sz-dernier").innerText()),
      "elle prend le 3 de trèfle : le serveur l'accepte, Bob voit le centre changer, les 2 cartes et le trèfle d'Alice ; à lui de jouer", [await centre(pb), await msg(pb)]);
    L = await table(C); ok(L.coup === 2 && meme(L.prises[0], [K("8k"), K("3t")].sort((a, b) => a - b)) || meme(tri(L.prises[0]), tri([K("8k"), K("3t")])), "le serveur a les deux cartes dans le tas d'Alice", L.prises);
    await jouer(pb, K("2p"));
    ok(await attendre(async () => meme(await centre(pa), ["5c", "3k", "Rp", "2p"].map(K)) && /À toi/.test(await msg(pa))) && await tas(pa, 1) === 0, "Bob pose son 2 de pique (rien ne fait 11 avec lui) : Alice le voit arriver au centre", await centre(pa));
    await jouer(pa, K("6p"), [K("3k"), K("2p")]);
    ok(await attendre(async () => meme(await centre(pb), ["5c", "Rp"].map(K)) && await tas(pb, 1) === 5) && await pb.locator('[data-point="1-2p"]').count() === 1 && await pa.locator('[data-point="0-2p"]').count() === 1, "Alice fait 6 + 3 + 2 = 11 au doigt, sur deux cartes du centre : le 2 de pique (1 point) s'affiche à son nom chez les deux", await centre(pb));
    // Bob pose sa Dame, puis s'en va : au tour d'Alice, puis de nouveau au sien, le bandeau le prévient.
    await jouer(pb, K("Dc")); await attendre(async () => /À toi/.test(await msg(pa)));
    await pb.click("#sz-quitter"); ok(/La partie continue sans toi[\s\S]*le serveur joue ta carte/.test(await pb.locator("#quitter-texte").innerText()), "quitter une partie en direct : la question prévient que le serveur jouera ma carte", await pb.locator("#quitter-texte").innerText()); await pb.click("#quitter-oui"); await pb.waitForSelector("#conv-fil"); ok(true, "« Quitter » ramène à la conversation");
    ok(await attendre(async () => /Szpaki[\s\S]*2\/2 joueurs/.test(await pb.locator(".conv-carte").innerText())) && await pb.locator(".conv-carte [data-partie]").innerText() === "Ouvrir", "la carte : table pleine, « Ouvrir »", await pb.locator(".conv-carte").innerText());
    await pb.click("#conv-retour"); await pb.click('#nav-bas [data-ecran="accueil"]'); await outil(`sz_absents?code=${C}&pseudo=Bob`);
    await jouer(pa, K("Vc"));
    ok(await attendre(async () => meme(await centre(pa), ["Rp", "Dc"].map(K)) && await tas(pa, 0) === 7), "le Valet d'Alice ramasse le 5 (toutes les cartes de l'As au 10), pas le Roi ni la Dame", await centre(pa));
    await pb.waitForSelector("#invitation:not(.hidden)"); ok(/Alice t'attend à Szpaki/.test(await pb.locator("#invitation").innerText()), "c'est à Bob, qui est ailleurs dans Quotidien : le bandeau le prévient", await pb.locator("#invitation").innerText());
    // Bob ne vient pas : le délai passe, le serveur joue pour lui.
    await outil(`sz_temps?code=${C}&ms=61000`);
    ok(await attendre(async () => meme(await centre(pa), ["Rp", "Dc", "9c"].map(K)) && /À toi/.test(await msg(pa))) && (await table(C)).membres[1].auto === true && await dos(pa, 1) === 1, "60 secondes sans jouer : le serveur joue pour Bob (rien à prendre : sa plus petite carte, le 9, est posée), la main revient à Alice", [await centre(pa), await msg(pa)]);
    await jouer(pa, K("Ap"));
    ok(await attendre(async () => /^0:0[0-5]$/.test(await chrono(pa)), 3000), "Bob est toujours absent : son tour ne dure plus que 5 secondes", await chrono(pa));
    await pb.click("#inv-oui"); await pb.waitForSelector("#sz-main [data-c]");
    ok(await attendre(async () => /À toi/.test(await msg(pb)) && /^(1:00|0:5\d)$/.test(await chrono(pb))) && meme(await main(pb), [K("10k")]) && meme(await centre(pb), ["Rp", "Dc", "9c", "Ap"].map(K)) && (await table(C)).membres[1].auto === false, "« Rejoindre » : Bob retrouve la table, la carte jouée par le serveur, et tout son délai", [await chrono(pb), await main(pb)]);
    await jouer(pb, K("10k"));
    ok(await attendre(async () => (await main(pa)).length === 4 && (await main(pb)).length === 4 && /Pioche : 32/.test(await pa.locator("#sz-pioche").innerText()) && /Pioche : 32/.test(await pb.locator("#sz-pioche").innerText()) && /À toi/.test(await msg(pa)))
      && meme(await main(pa), tri(["4p", "7c", "Rc", "9t"].map(K))) && meme(await main(pb), tri(["4c", "7k", "Vp", "5t"].map(K))) && await pb.locator('[data-point="0-10k"]').count() === 1 && await pa.locator('[data-point="1-10k"]').count() === 1 && meme(await centre(pa), ["Rp", "Dc", "9c"].map(K)) && await dos(pa, 1) === 4,
      "10 + As = 11 : Bob prend le 10 de carreau (1 point) ; tout le monde a joué ses 4 cartes, chacun en reçoit 4 nouvelles, rien de plus au centre", [await main(pa), await main(pb), await centre(pa)]); await photo(pa, "sz_t7_table");
    // Coupure de réseau pendant une carte : rien n'est perdu, rien n'est joué deux fois.
    const avantCoupure = (await table(C)).coup; coupure = true; await pa.context().setOffline(true); await jouer(pa, K("Rc"));
    ok(await attendre(async () => /Connexion impossible/.test(await pa.locator("body > .bulle").innerText({ timeout: 300 }).catch(() => "")), 9000) && (await table(C)).coup === avantCoupure && (await main(pa)).length === 4, "hors ligne : la carte ne part pas, le jeu le dit, elle reste en main");
    await pa.context().setOffline(false); await attendre(async () => await pa.locator(`#sz-main button[data-c="${K("Rc")}"]:not(:disabled)`).count() === 1); await jouer(pa, K("Rc"));
    ok(await attendre(async () => meme(await centre(pb), ["Dc", "9c"].map(K)) && /À toi/.test(await msg(pb))) && (await table(C)).coup === avantCoupure + 1, "le réseau revient : le Roi prend le Roi, une seule fois"); coupure = false;
    // La suite de la manche est jouée d'un trait (le test joue pour les deux) ; les deux dernières cartes se jouent au doigt.
    L = await filer(C, 2); const derniers = [pa, pb];
    ok(await attendre(async () => meme(await centre(pa), L.centre) && meme(await centre(pb), L.centre) && (await main(pa)).length === 1 && (await main(pb)).length === 1 && /Pioche : 0/.test(await pb.locator("#sz-pioche").innerText())) && await tas(pa, 0) === L.prises[0].length && await tas(pb, 0) === L.prises[1].length && await tas(pb, 1) === L.prises[0].length,
      "beaucoup de cartes jouées d'un coup : les deux téléphones retrouvent l'état du serveur (centre, tas, dernière carte en main)", [await centre(pa), L.centre]);
    for (let i = 0; i < 2; i++) { const t = (await table(C)).tour, pg = derniers[t]; await attendre(async () => /À toi/.test(await msg(pg))); await jouer(pg, (await main(pg))[0]); }
    ok(await attendre(async () => /Fin de la manche 1/.test(await titreFin(pa)) && /Fin de la manche 1/.test(await titreFin(pb))), "dernière carte : le décompte s'affiche chez les deux", [await titreFin(pa).catch(() => ""), await titreFin(pb).catch(() => "")]);
    L = await table(C); let D = L.decompte; await pa.waitForTimeout(300); await photo(pa, "sz_t8_decompte"); await photo(pb, "sz_t8_decompte_petit");
    ok(L.phase === "decompte" && D.points[0] + D.points[1] === 30 && await dec(pa, "Cartes", 0) === `${D.cartes[0]}${D.ptsCartes[0] ? "+" + pt(D.ptsCartes[0]) : ""}` && await dec(pa, "sz-manche", 0) === "+" + pt(D.points[0]) && await dec(pa, "sz-manche", 1) === "+" + pt(D.points[1])
      && await dec(pa, "sz-total", 0) === pt(D.apres[0]) && await dec(pb, "sz-total", 0) === pt(D.apres[1]) && await dec(pb, "sz-total", 1) === pt(D.apres[0]) && await dec(pb, "Trèfles", 1) === `${D.trefles[0]}${D.ptsTrefles[0] ? "+" + pt(D.ptsTrefles[0]) : ""}`,
      "le décompte est celui du serveur (5 points en tout), chacun dans sa colonne « Toi »", [D, await texteFin(pa)]);
    ok(await pa.locator("table.sz-feuille thead th").allInnerTexts().then(l => l.join()) === "Toi,Bob" && await pb.locator("table.sz-feuille thead th").allInnerTexts().then(l => l.join()) === "Toi,Alice" && /Manche suivante/.test(await choixFin(pa)) && /Bob commencera/.test(await texteFin(pa)) && /Tu commenceras/.test(await texteFin(pb))
      && /part toute seule à la fin du compte à rebours/.test(await texteFin(pb)) && /^(1:00|0:[345]\d)$/.test(await chrono(pb)) && await pa.locator("#sz-table").isHidden() && await sansDebord(pb), "« Manche suivante » chez les deux, qui commencera, et le compte à rebours : sans réponse, la manche part toute seule", [await texteFin(pb), await chrono(pb)]);
    await Promise.all([pa.click("#sz-suivante"), pb.click("#sz-suivante").catch(() => {})]);
    ok(await attendre(async () => /Manche 2/i.test(await pa.locator("#sz-titre").innerText()) && /Manche 2/i.test(await pb.locator("#sz-titre").innerText()) && (await main(pa)).length === 4 && (await main(pb)).length === 4 && /À toi/.test(await msg(pb))) && (await table(C)).manche === 2 && (await table(C)).coup === L.coup + 1
      && await score(pa, 0) === `${pt(D.apres[0])}/11` && await score(pb, 0) === `${pt(D.apres[1])}/11` && await tas(pa, 0) === 0 && /Pioche : 40/.test(await pa.locator("#sz-pioche").innerText()),
      "manche suivante demandée par les deux : une seule est donnée ; les scores restent, les tas repartent de zéro, et c'est Bob qui commence", [await msg(pa), await msg(pb), await score(pa, 0), await score(pb, 0), D.apres, await tas(pa, 0), await pa.locator("#sz-pioche").innerText(), (await table(C)).manche, (await table(C)).coup, L.coup, await pa.locator("#sz-titre").innerText(), await pb.locator("#sz-titre").innerText(), await main(pa), await main(pb)]);
    await pa.click("#sz-voir-decompte"); await pa.waitForTimeout(250);
    ok(/Décompte de la manche 1/.test(await pa.locator("#joueur-titre").innerText()) && await pa.locator("#joueur-corps table.sz-feuille").count() === 1 && await pa.locator('#joueur-corps [data-dec="sz-total-0"]').innerText().then(t => t.replace(/\s/g, "")) === pt(D.apres[0]), "« 📊 Décompte » : le décompte de la manche d'avant reste à portée de main"); await photo(pa, "sz_t9_decompte_revu"); await bouton(pa, "Fermer").click();
    // Personne ne demande la manche suivante : passé le délai, le serveur la donne.
    L = await filer(C, 2); for (let i = 0; i < 2; i++) { const t = (await table(C)).tour, pg = derniers[t]; await attendre(async () => /À toi/.test(await msg(pg)) && (await main(pg)).length === 1); await jouer(pg, (await main(pg))[0]); }
    ok(await attendre(async () => /Fin de la manche 2/.test(await titreFin(pa)) && /Fin de la manche 2/.test(await titreFin(pb))), "fin de la manche 2"); await outil(`sz_temps?code=${C}&ms=61000`);
    ok(await attendre(async () => /Manche 3/i.test(await pa.locator("#sz-titre").innerText()) && /Manche 3/i.test(await pb.locator("#sz-titre").innerText()) && /À toi/.test(await msg(pa))) && (await table(C)).manche === 3, "personne ne touche « Manche suivante » : à la fin du compte à rebours, le serveur donne la manche 3", [await msg(pa), await msg(pb), await pa.locator("#sz-titre").innerText(), await pb.locator("#sz-titre").innerText(), (await table(C)).manche]);
    // Fin de partie : le test avance les scores à 10½ et 10 ; cette manche désigne le vainqueur.
    L = await filer(C, 2); await outil(`sz_scores?code=${C}`, [10.5, 10]);
    for (let i = 0; i < 2; i++) { const t = (await table(C)).tour, pg = derniers[t]; await attendre(async () => /À toi/.test(await msg(pg)) && (await main(pg)).length === 1); await jouer(pg, (await main(pg))[0]); }
    await attendre(async () => (await table(C)).phase === "fin"); L = await table(C); D = L.decompte; const g = L.gagnant, [pg, pp] = g === 0 ? [pa, pb] : [pb, pa], nomG = g === 0 ? "Alice" : "Bob";
    ok(await attendre(async () => /Tu gagnes la partie/.test(await titreFin(pg)) && new RegExp(nomG + " gagne la partie").test(await titreFin(pp))) && L.fin === "score" && D.apres[g] >= 66 && D.apres[g] > D.apres[1 - g], "au but (11 points) : gagné d'un côté, perdu de l'autre ; le plus haut score gagne", [await titreFin(pa).catch(() => ""), await titreFin(pb).catch(() => ""), D.apres]);
    await pp.waitForTimeout(900); await photo(pp, "sz_t10_defaite"); await photo(pg, "sz_t10_victoire");
    ok(new RegExp(`1\\. Toi ${pt(D.apres[g])} · 2\\. ${g === 0 ? "Bob" : "Alice"} ${pt(D.apres[1 - g])}`).test(await texteFin(pg)) && new RegExp(`Victoires : ${g === 0 ? "toi 1 · Bob 0" : "toi 0 · Bob 1"}`).test(await texteFin(pa)) && await choixFin(pa) === "Revanche | Retour à la conversation | Autres jeux" && await choixFin(pb) === "Revanche | Retour à Szpaki | Autres jeux"
      && await pa.locator("#sz-chrono").isHidden() && await pg.locator("table.sz-feuille th.actif").innerText() === "Toi", "le classement, la feuille de la dernière manche, le score de la table ; revanche, retour (à la conversation, ou à Szpaki pour qui est venu par le bandeau), autres jeux", await texteFin(pa));
    L = await table(C); ok(L.membres.every(m => m.parties === 1) && L.membres[g].victoires === 1 && L.membres[1 - g].victoires === 0, "la partie n'est comptée qu'une fois");
    await Promise.all([pa.click("#sz-revanche"), pb.click("#sz-revanche").catch(() => {})]);
    ok(await attendre(async () => /Manche 1/i.test(await pa.locator("#sz-titre").innerText()) && /À toi/.test(await msg(pb)) && /Bob commence la partie/.test(await msg(pa))) && (await table(C)).partie === 2 && await score(pa, 0) === "0/11" && await tas(pb, 0) === 0, "revanche demandée par les deux : une seule partie, scores à zéro, et c'est Bob qui commence", [await msg(pa), await msg(pb), await pa.locator("#sz-titre").innerText(), (await table(C)).partie, await score(pa, 0), await tas(pb, 0)]);
    await pb.click("#sz-abandon"); ok(/Alice gagnera la partie/.test(await pb.locator("#quitter-texte").innerText()), "abandonner demande confirmation", await pb.locator("#quitter-texte").innerText()); await pb.click("#quitter-oui");
    ok(await attendre(async () => /Tu gagnes par abandon/.test(await titreFin(pa)) && /Alice gagne par abandon/.test(await titreFin(pb))) && /Bob 0 \(abandon\)/.test(await texteFin(pa)), "abandon à deux : l'autre gagne", [await titreFin(pa).catch(() => ""), await titreFin(pb).catch(() => "")]);
    await pa.click("#sz-accueil"); await pa.waitForSelector(".conv-palmares:not(.hidden)"); const pal = await pa.locator("#conv-palmares").innerText(); await photo(pa, "sz_t11_bilan");
    ok(/2 parties/.test(pal) && /2 parties/.test(await pa.locator(".conv-carte").innerText()), "retour à la conversation : le total des parties y est", pal);

    console.log("3. Une table à trois : code, lien, ordre des joueurs, abandon");
    await pa.goto(pa.url()); await pb.goto(pb.url()); await pa.click('#nav-bas [data-ecran="amis"]'); await pa.click("#amis-creer-btn"); await pa.click("#jeu-szpaki-table-btn"); await pa.waitForTimeout(250);
    ok(/Combien de joueurs/.test(await pa.locator("#joueur-titre").innerText()) && /2 joueurs[\s\S]*3 joueurs[\s\S]*4 joueurs/.test(await pa.locator("#joueur-corps").innerText()), "depuis « Créer une partie » : d'abord le nombre de joueurs", await pa.locator("#joueur-corps").innerText());
    await bouton(pa, /3 joueurs/).click(); ok(/À quel rythme/.test(await pa.locator("#joueur-titre").innerText()), "puis le rythme"); await bouton(pa, /Tranquille/).click(); ok(/En combien de points/.test(await pa.locator("#joueur-titre").innerText()), "puis les points"); await bouton(pa, /^21 points/).click();
    await pa.waitForSelector("#sz-code"); const T = await pa.locator("#sz-code").innerText();
    ok(/En attente des joueurs \(1\/3\)/.test(await pa.locator("#ecran-szpaki").innerText()) && /en 21 points · partie tranquille/.test(await pa.locator("#ecran-szpaki").innerText()) && await pa.locator("#sz-amis").count() === 1 && await pa.locator("#ecran-szpaki .linkbox input").inputValue() === `${BASE}/?szpaki=${T}` && /Tu peux quitter cet écran/.test(await pa.locator("#ecran-szpaki").innerText()),
      "la table attend : un lien à envoyer, les amis en ligne à inviter ; en partie tranquille, on peut quitter l'écran");
    // Centre : 5♥ 6♦ R♣ 2♣. Alice : 6♠ 7♠ 8♠ 9♠. Bob : 5♠ 10♠ V♠ D♠. Zoé : 9♦ As♥ 2♥ 3♥.
    await outil(`sz_premier?code=${T}&siege=0`); await outil(`sz_paquets?code=${T}`, [paquet(["5c", "6k", "Rt", "2t", "6p", "7p", "8p", "9p", "5p", "10p", "Vp", "Dp", "9k", "Ac", "2c", "3c"])]);
    await pb.click('#nav-bas [data-ecran="amis"]'); await pb.fill("#rejoindre-code", T); await pb.click("#rejoindre-form button[type=submit]"); await pb.waitForSelector("#sz-code");
    ok(await attendre(async () => /\(2\/3\)/.test(await pa.locator("#ecran-szpaki").innerText()) && /Commencer à 2/.test(await pa.locator("#sz-demarrer").innerText())) && await pb.locator("#sz-demarrer").count() === 0 && /quand Alice la lance/.test(await pb.locator("#ecran-szpaki").innerText()),
      "« Rejoindre une partie » connaît les codes de table ; à deux sur trois, l'hôte (et lui seul) peut lancer sans attendre", await pb.locator("#ecran-szpaki").innerText()); await photo(pa, "sz_t12_attente_trois");
    const pv = await telephone("Zoé", devices["iPhone 13"], false); await pv.goto(`${BASE}/?szpaki=${T}`); await pv.waitForSelector("#sz-champ-pseudo"); await photo(pv, "sz_t13_visiteur", { fullPage: true });
    ok(/Alice t'invite à sa table/.test(await pv.locator("#ecran-szpaki").innerText()) && /Une partie de Szpaki \(le jeu du 11\) à 3, en 21 points · partie tranquille/.test(await pv.locator("#ecran-szpaki").innerText()) && !await pv.locator("#nav-bas").isVisible() && /tu joues seulement à Szpaki/.test(await pv.locator("#ecran-szpaki").innerText())
      && /Les règles en bref/.test(await pv.locator("#ecran-szpaki").innerText()), "un visiteur ouvre le lien : l'invitation, les règles, rien d'autre", await pv.locator("#ecran-szpaki").innerText());
    await pv.fill("#sz-champ-pseudo", "bob"); await pv.click("#sz-form-rejoindre button"); await attendre(async () => /déjà ce pseudo/.test(await pv.locator("#sz-err").innerText())); await pv.fill("#sz-champ-pseudo", "Zoé"); await pv.click("#sz-form-rejoindre button");
    await Promise.all([pa, pb, pv].map(p => p.waitForSelector("#sz-main [data-c]")));
    ok(await attendre(async () => /À toi/.test(await msg(pa)) && /Alice commence la partie/.test(await msg(pv))) && (await table(T)).partie === 1 && (await table(T)).membres.length === 3, "pseudo déjà pris refusé ; puis la table est pleine : la partie commence chez les trois");
    ok(meme(await noms(pa), ["Toi", "Bob", "Zoé"]) && meme(await noms(pb), ["Toi", "Zoé", "Alice"]) && meme(await noms(pv), ["Toi", "Alice", "Bob"]) && /Pioche : 36/.test(await pv.locator("#sz-pioche").innerText()) && await pa.locator("#sz-chrono").isHidden()
      && meme(await main(pv), tri(["9k", "Ac", "2c", "3c"].map(K))) && await sansDebord(pb) && await sansDebord(pa) && await sansDebord(pv), "à trois : chacun se voit en premier, les autres dans l'ordre du jeu ; pas de chrono en partie tranquille ; rien ne déborde, même à 320 px", [await noms(pa), await noms(pb), await noms(pv)]); await photo(pb, "sz_t14_trois_petit");
    await jouer(pa, K("6p")); await attendre(async () => /À toi/.test(await msg(pb))); await jouer(pb, K("5p")); await attendre(async () => /À toi/.test(await msg(pv)), 20000); await jouer(pv, K("9k"));
    ok(await attendre(async () => meme(await centre(pa), [K("Rt")]) && meme(await centre(pb), [K("Rt")]) && meme(await centre(pv), [K("Rt")]) && /À toi/.test(await msg(pa)) && await tas(pv, 0) === 2 && await tas(pb, 1) === 2, 20000) && await tas(pa, 0) === 2 && await tas(pa, 1) === 2 && await tas(pa, 2) === 2
      && await nombre(pa, '[data-trefles="2"]') === 1 && await nombre(pv, '[data-trefles="0"]') === 1 && /Dernière prise : Zoé/.test(await pa.locator("#sz-dernier").innerText()),
      "chacun son tour, dans l'ordre des sièges ; les trois téléphones voient le même centre et les mêmes tas (avec les vraies animations chez Zoé)", [await centre(pa), await centre(pb), await centre(pv)]); await photo(pv, "sz_t15_trois");
    await pa.click("#sz-quitter"); ok(/La partie t'attend : tu as 3 jours/.test(await pa.locator("#quitter-texte").innerText()), "quitter une partie tranquille : la question rassure (3 jours par carte)", await pa.locator("#quitter-texte").innerText()); await pa.click("#quitter-non");
    await pv.click("#sz-abandon"); ok(/La partie continue sans toi[\s\S]*le serveur jouera tes cartes[\s\S]*tu ne pourras plus gagner/.test(await pv.locator("#quitter-texte").innerText()), "abandonner à trois : la partie continuera, le serveur jouera mes cartes", await pv.locator("#quitter-texte").innerText()); await pv.click("#quitter-oui");
    ok(await attendre(async () => await pa.locator(".sz-joueur.parti").count() === 1 && await pv.locator("#sz-abandon:disabled").count() === 1) && (await table(T)).gagnant === null && /Zoé 🏳/.test((await noms(pa)).join()), "Zoé abandonne : la partie continue entre Alice et Bob, son nom porte un drapeau", await noms(pa));
    await jouer(pa, K("7p")); await attendre(async () => /À toi/.test(await msg(pb))); await jouer(pb, K("10p"));
    ok(await attendre(async () => /À toi/.test(await msg(pa)) && await dos(pa, 2) === 2 && await tas(pa, 2) === 4 && meme(await centre(pa), [K("Rt"), K("7p")])) && await attendre(async () => (await main(pv)).length === 2 && await tas(pv, 0) === 4, 20000) && (await table(T)).tour === 0,
      "au tour de Zoé, le serveur joue aussitôt une de ses cartes (son As prend le 10 de Bob) : toutes les cartes restent en jeu, la main passe à Alice", [await centre(pa), await dos(pa, 2), await main(pv)]);
    await pb.click("#sz-abandon"); ok(/Alice gagnera la partie/.test(await pb.locator("#quitter-texte").innerText()), "il ne reste que deux joueurs : abandonner donne la partie à l'autre", await pb.locator("#quitter-texte").innerText()); await pb.click("#quitter-oui");
    ok(await attendre(async () => /Tu gagnes par abandon/.test(await titreFin(pa)) && /Alice gagne par abandon/.test(await titreFin(pv)), 20000), "Alice gagne par abandon ; Zoé le voit aussi");
    ok(/Bob 0 \(abandon\)/.test(await texteFin(pa)) && /Zoé 0 \(abandon\)/.test(await texteFin(pa)), "le classement dit qui a abandonné", await texteFin(pa));
    // Une table de quatre lancée à deux par l'hôte ; un troisième arrive pendant la partie.
    await pa.click("#sz-accueil"); await pa.waitForSelector("#sz-creer"); ok(/Mes tables[\s\S]*Avec Bob, Zoé/.test(await pa.locator("#ecran-szpaki").innerText()), "l'accueil de Szpaki liste « Mes tables »");
    await pa.click("#sz-creer"); await bouton(pa, /4 joueurs/).click(); await bouton(pa, /Éclair/).click(); await bouton(pa, /^15 points/).click(); await pa.waitForSelector("#sz-code"); const Q = await pa.locator("#sz-code").innerText();
    await pb.click("#sz-accueil"); await pb.waitForSelector("#sz-rejoindre"); await pb.click("#sz-rejoindre"); await pb.fill("#sz-champ-code", Q.toLowerCase()); await pb.click("#sz-form-table button[type=submit]"); await pb.waitForSelector("#sz-code");
    await pa.waitForSelector("#sz-demarrer"); await pa.click("#sz-demarrer"); await Promise.all([pa, pb].map(p => p.waitForSelector("#sz-main [data-c]")));
    ok((await table(Q)).partie === 1 && (await table(Q)).cible === 15 && await pa.locator(".sz-joueur").count() === 2 && /en 15 points/i.test(await pa.locator("#sz-titre").innerText()) && await attendre(async () => /^0:[23]\d$/.test(await chrono(pa))), "« J'ai un code » sur l'accueil de Szpaki ; l'hôte lance à deux une table de quatre, en éclair (30 secondes par carte), en 15 points", [await chrono(pa), await table(Q), await pa.locator(".sz-joueur").count(), await pa.locator("#sz-titre").innerText()]);
    await pv.click("#sz-accueil"); await pv.waitForSelector("#sz-rejoindre"); ok(await pv.locator("#sz-nouvelle").count() === 1 && !await pv.locator("#nav-bas").isVisible(), "le visiteur a aussi le jeu contre les robots, et rien d'autre");
    await pv.click("#sz-rejoindre"); await pv.fill("#sz-champ-code", Q); await pv.click("#sz-form-table button[type=submit]");
    ok(await attendre(async () => /Une partie est en cours/.test(await pv.locator("#sz-err").innerText())), "on ne s'assoit pas pendant une partie : le jeu dit d'attendre la fin", await pv.locator("#sz-err").innerText());
    // Formulaire sans profil d'ami : un nouveau visiteur crée une table (joueurs, rythme, points).
    const pn = await telephone("Nina"); await pn.goto(`${BASE}/?szpaki=${T}`); await pn.waitForSelector("#ecran-szpaki:not(.hidden)"); await attendre(async () => /Alice t'invite|complète/.test(await pn.locator("#ecran-szpaki").innerText()));
    ok(/Cette table est complète/.test(await pn.locator("#ecran-szpaki").innerText()) && await pn.locator("#sz-form-rejoindre").count() === 0, "une table pleine le dit au visiteur suivant", await pn.locator("#ecran-szpaki").innerText());
    await pn.click("#sz-retour"); await pn.waitForSelector("#sz-creer"); await pn.click("#sz-creer"); await pn.waitForSelector("#sz-form-table");
    ok(await pn.locator("#sz-t-places button").count() === 3 && await pn.locator("#sz-t-rythme button").count() === 3 && await pn.locator("#sz-t-cible button").count() === 4 && await pn.locator('#sz-t-cible button[aria-pressed="true"]').innerText().then(t => /21/.test(t)), "sans profil d'ami : un formulaire (joueurs, rythme, points, pseudo)");
    await pn.locator("#sz-t-places button", { hasText: "4" }).click(); await pn.locator("#sz-t-cible button", { hasText: "25" }).click(); await pn.fill("#sz-champ-pseudo", "Nina"); await pn.click("#sz-form-table button[type=submit]"); await pn.waitForSelector("#sz-code");
    const N = await pn.locator("#sz-code").innerText(); L = await table(N); ok(L.places === 4 && L.cible === 25 && L.delai === 259200 && /\(1\/4\)/.test(await pn.locator("#ecran-szpaki").innerText()), "la table est créée comme demandé (4 joueurs, 25 points, tranquille)", L);

    console.log("4. Onglet « Entre amis », interrupteur, traces");
    await pb.goto(pb.url()); await pb.click('#nav-bas [data-ecran="amis"]');
    ok(/Szpaki/.test(await pb.locator("#amis-parties").innerText()) && await pb.locator("#jeu-szpaki-table-btn").count() === 1 && /Szpaki[\s\S]*2 à 4 joueurs/.test(await pb.locator(".mini-jeu", { has: pb.locator("#jeu-szpaki-table-btn") }).textContent()), "« Mes parties » liste les tables de Szpaki, « Créer une partie » propose Szpaki");
    await pb.locator('#amis-parties [data-partie="szpaki"]').first().click(); await pb.waitForSelector("#sz-main, #sz-code, #sz-titre-fin"); ok(await pb.locator('#nav-bas .on').getAttribute("data-ecran") === "amis", "une table se rouvre depuis « Mes parties », onglet « Amis » allumé");
    await outil("interrupteurs?szpaki=aucun"); await pb.goto(pb.url()); await pb.waitForSelector("#nav-bas:not(.hidden)"); await pb.waitForSelector("#carte-puissance:not(.hidden)");
    ok(await pb.locator("#carte-szpaki").isHidden() && await pb.evaluate(() => !document.querySelector("#btn-szpaki")), "interrupteur sur « aucun » : la tuile disparaît");
    await pb.click('#nav-bas [data-ecran="amis"]'); ok(await pb.locator("#jeu-szpaki-table-btn").count() === 0, "et Szpaki n'est plus proposé entre amis");
    const pw = await telephone("Visiteur2"); await pw.goto(`${BASE}/?szpaki=${N}`); await pw.waitForSelector("#ecran-szpaki:not(.hidden)"); ok(await attendre(async () => /Nina t'invite à sa table/.test(await pw.locator("#ecran-szpaki").innerText())), "fermé, le lien d'une table reste jouable par un visiteur");
    await outil("interrupteurs");
    const l = (await db()).evenements.filter(e => e.type === "minijeu" && e.donnees && e.donnees.jeu === "szpaki"), a = new Set(l.map(e => e.donnees.action)), finie = l.find(e => e.donnees.action === "partie_finie");
    ok(["ouverture", "salon_cree", "salon_rejoint", "partie_finie"].every(x => a.has(x)) && finie && finie.donnees.cible === 11 && finie.donnees.joueurs === 2, "traces « minijeu » envoyées", [...a]);
    ok(!erreurs.length, "aucune erreur JavaScript", erreurs.slice(0, 5));
  } catch (e) { console.error(e); echecs++; }
  await browser.close(); srv.kill(); console.log(echecs ? `\n${echecs} échec(s)` : "\nTous les tests Szpaki (tables) passent"); process.exit(echecs ? 1 : 0);
})();
