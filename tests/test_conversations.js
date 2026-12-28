// Tests de bout en bout : les conversations de l'onglet Amis, avec trois téléphones simulés (dont un petit écran).
// Écrire, retrouver l'historique après rechargement, non lus, groupe, inviter, jouer depuis la conversation, bilans,
// bloquer, effacer, quitter, clavier, coupure de réseau, base sans les conversations.
// Lancer : node tests/test_conversations.js
const { chromium, devices } = require("playwright");
const { spawn } = require("child_process");
const path = require("path");
const PORT = 8799, BASE = `http://localhost:${PORT}`;
const G = require(path.join(__dirname, "..", "grilles.json"));
const CAPT = process.env.CAPTURES || path.join(__dirname, "..", "captures_tests");
let echecs = 0;
const ok = (c, m, d) => { console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
const db = async () => (await fetch(BASE + "/__test/db")).json();
const outil = (u) => fetch(`${BASE}/__test/${u}`);
const rpc = async (nom, params) => (await fetch(`${BASE}/rest/v1/rpc/${nom}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) })).json();
const attendre = async (f, ms = 14000) => { const fin = Date.now() + ms; for (;;) { const r = await f().catch(() => null); if (r || Date.now() > fin) return r; await new Promise(x => setTimeout(x, 150)); } };
const sansDebord = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll("#ecran-conv *, #conv-liste *")].filter(e => e.offsetWidth && !e.closest(".conv-palmares") && !e.closest("svg")).every(e => { const r = e.getBoundingClientRect(); return r.right <= innerWidth + 1 && r.left >= -1; }));
const onglet = (page) => page.click('#nav-bas [data-ecran="amis"]');
const textes = (page) => page.locator("#conv-fil .texte").allInnerTexts();
const dire = async (page, t) => { await outil("conv_vieillir?ms=40000"); await page.fill("#conv-champ", t); await page.press("#conv-champ", "Enter"); await page.waitForFunction(() => document.querySelector("#conv-champ").value === "" && !document.querySelector("#conv-envoyer").disabled); }; // le champ se vide avant la fin de l'envoi ; le bouton se rallume une fois le message affiché
const bouton = (page, nom) => page.locator("#joueur-corps").getByRole("button", { name: nom, exact: true });

(async () => {
  const srv = spawn("node", [path.join(__dirname, "serveur_test.js")], { env: { ...process.env, PORT: String(PORT) }, stdio: "inherit" });
  await new Promise(r => setTimeout(r, 800));
  const browser = await chromium.launch(), erreurs = []; let session = null, coupure = false;
  const joueur = async (pseudo, avatar, options = devices["iPhone 13"]) => {
    const ctx = await browser.newContext(options); await ctx.addInitScript(() => { try { localStorage.setItem("quotidien_regles_vues", "true"); delete Navigator.prototype.share; } catch (e) {} });
    const page = await ctx.newPage(); page.on("pageerror", e => erreurs.push(pseudo + " " + e)); page.on("console", m => { if (m.type() === "error" && !coupure) erreurs.push(pseudo + " " + m.text()); });
    const [{ id }] = await rpc("a_creer_participants", { code: "code-test", p_session: session.id, n: 1 });
    await page.goto(`${BASE}/?p=${id}`); await page.waitForSelector("#nav-bas:not(.hidden)"); await page.evaluate(([i, a]) => window.QuotidienAvatar.enregistrer(i, Object.assign({ choisi: true }, a)), [id, avatar]); await page.reload();
    await onglet(page); await page.fill("#amis-champ-pseudo", pseudo); await page.click("#amis-form-profil button[type=submit]"); await page.waitForSelector("#amis-code", { state: "attached" }); return page;
  };
  const profil = async (ps) => (await db()).amis_profils.find(x => x.pseudo === ps);
  const lier = async (a, b) => { const x = await profil(a), y = await profil(b); await rpc("am_ajouter", { p_joueur: x.joueur, p_code: y.code }); await rpc("am_ajouter", { p_joueur: y.joueur, p_code: x.code }); };
  require("fs").mkdirSync(CAPT, { recursive: true });
  const photo = (page, nom) => page.screenshot({ path: path.join(CAPT, nom + ".png") });
  try {
    const cal = {}; G.forEach((g, i) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + i); cal[new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(d)] = g.id; });
    session = await rpc("a_creer_session", { code: "code-test", p_nom: "Conversations", p_calendrier: cal });
    const [pa, pb, pc] = await Promise.all([joueur("Alice", { espece: "chat", costume: "pirate" }), joueur("Bob", { espece: "renard", fond: "ciel" }), joueur("Chloé", { espece: "licorne" }, { ...devices["iPhone SE"], viewport: { width: 320, height: 568 } })]);
    ok(!await pa.locator("#conv-liste").count(), "sans ami : pas de zone « Conversations »");
    await lier("Alice", "Bob"); await lier("Alice", "Chloé");

    console.log("1. À deux");
    await pa.waitForSelector("#conv-nouvelle"); ok(/lancez vos parties/.test(await pa.locator("#conv-liste").innerText()), "avec des amis : la zone apparaît et dit à quoi elle sert");
    await pb.click('#nav-bas [data-ecran="accueil"]');
    await pa.locator("#amis-zone li", { hasText: "Bob" }).locator(".btn-ecrire").click(); await pa.waitForSelector("#conv-fil .conv-vide");
    await pa.waitForFunction(() => /Bob/.test(document.querySelector("#conv-titre").textContent));
    ok(!await pa.locator("#nav-bas").isVisible() && await pa.locator("#conv-titre small").innerText() === "en ligne" && await sansDebord(pa), "💬 ouvre la conversation avec Bob en plein écran, et dit qu'il est en ligne");
    await dire(pa, "Salut Bob, on joue ?"); await dire(pa, "quel connard ce <b>dé</b>");
    ok(JSON.stringify(await textes(pa)) === JSON.stringify(["Salut Bob, on joue ?", "quel ******* ce <b>dé</b>"]), "les messages s'affichent, insulte masquée, rien n'est interprété comme du code", await textes(pa));
    ok(await attendre(async () => await pb.locator("#nav-non-lus").innerText() === "2"), "Bob, sur l'accueil : pastille « 2 » sur l'onglet Amis"); await photo(pb, "conv_1_pastille");
    await onglet(pb); const li = pb.locator("#conv-liste [data-conv]"); await li.waitFor(); await photo(pb, "conv_2_liste");
    ok(/Alice/.test(await li.innerText()) && await li.locator(".nb").innerText() === "2" && await sansDebord(pb), "dans l'onglet Amis : la conversation, son dernier message et 2 non lus");
    await li.click(); await pb.waitForSelector(".conv-msg"); ok(await pb.locator("#conv-fil .conv-msg.moi").count() === 0 && (await textes(pb)).length === 2, "Bob lit les deux messages");
    await dire(pb, "Oui !"); ok(await attendre(async () => (await textes(pa)).includes("Oui !")), "la réponse arrive chez Alice sans rien toucher");
    await pb.click("#conv-retour"); ok(await attendre(async () => !await pb.locator("#nav-non-lus").isVisible() && !await pb.locator("#conv-liste .nb").count()), "de retour dans l'onglet : plus rien de non lu");
    await pb.reload(); await onglet(pb); await pb.locator("#conv-liste [data-conv]").click(); ok(await attendre(async () => (await textes(pb)).length === 3), "page rechargée : tout l'historique est là");

    console.log("2. Jouer depuis la conversation");
    await pa.click("#conv-jouer"); await photo(pa, "conv_3_jeux"); await pa.locator("#joueur-corps").getByRole("button", { name: /Petits chevaux/ }).click(); await pa.waitForSelector("#ch-lancer");
    const code = (await pa.locator("#ch-code").innerText()).trim(); await pb.waitForSelector(".conv-carte [data-partie]");
    ok(/Petits chevaux[\s\S]*Alice propose une partie · 1\/4 joueurs/.test(await pb.locator(".conv-carte").innerText()) && !await pb.locator("#invitation").isVisible(), "Bob voit la carte « Rejoindre » dans la conversation, sans bandeau en double", await pb.locator(".conv-carte").innerText());
    await photo(pb, "conv_4_carte"); await pb.locator(".conv-carte [data-partie]").click();
    ok(await attendre(async () => (await db()).chevaux_membres.filter(m => m.salon === code).length === 2), "un toucher : Bob est dans le salon d'Alice"); 
    await pa.waitForSelector('#ecran-chevaux [data-reglage] [data-v="2"]').catch(() => {}); await attendre(async () => /2\/4/.test(await pa.locator("#ecran-chevaux").innerText()));
    await pa.click("#ch-lancer"); await pa.waitForSelector("#ch-de"); await outil(`chevaux_des?code=${code}&des=2`);
    const nb = (await db()).chevaux_salons.find(x => x.code === code).etat.nb, tete = Array(nb).fill(56); tete[0] = 54; const aJ = (await profil("Alice")).joueur, sg = (await db()).chevaux_salons.find(x => x.code === code).sieges.findIndex(x => x.joueur === aJ);
    await fetch(`${BASE}/__test/chevaux_etat?code=${code}`, { method: "POST", body: JSON.stringify({ pions: (await db()).chevaux_salons.find(x => x.code === code).etat.pions.map((p, i) => i === sg ? tete : p.map(() => -1)), tour: sg, de: null, six: 0, n: 400 }) });
    await pa.waitForFunction(() => { const d = document.querySelector("#ch-de"); return d && !d.disabled; }, null, { timeout: 12000 }); await pa.waitForTimeout(1000); await pa.locator("#ch-de").click({ force: true });
    ok(await attendre(async () => (await db()).chevaux_membres.some(m => m.salon === code && m.victoires === 1)), "la partie se joue et Alice gagne");
    await pb.reload(); await onglet(pb); await pb.locator("#conv-liste [data-conv]").click(); await pb.waitForSelector(".conv-carte .bilan"); await photo(pb, "conv_5_bilan");
    ok(await pb.locator(".conv-carte .bilan").innerText() === "1 partie : Alice 1 · toi 0" && /1 partie : Alice 1 · toi 0/.test(await pb.locator("#conv-palmares").innerText()), "le résultat reste dans la conversation, et en haut le total de vos parties", await pb.locator(".conv-carte .bilan").innerText());
    await outil(`base_sans_conversations?oui=0`);

    console.log("3. Groupe");
    await pa.goto(BASE + new URL(pa.url()).pathname + new URL(pa.url()).search); await onglet(pa); await pa.click("#conv-nouvelle"); ok(await bouton(pa, "Commencer").isDisabled(), "« Commencer » attend qu'on choisisse quelqu'un");
    for (const n of ["Bob", "Chloé"]) await pa.locator(".conv-choix label", { hasText: n }).click(); await pa.fill("#conv-nom", "Les champions"); await photo(pa, "conv_6_nouvelle"); await bouton(pa, "Commencer").click();
    await pa.waitForFunction(() => /Les champions/.test(document.querySelector("#conv-titre") && document.querySelector("#conv-titre").textContent)); await dire(pa, "Bienvenue à tous dans le groupe des champions, on lance un petit bac ce soir ?");
    await pc.locator("#conv-liste [data-conv]", { hasText: "Les champions" }).click(); await pc.waitForSelector(".conv-msg"); await dire(pc, "Présente !");
    ok(/3 joueurs · 1 ami en ligne/.test(await pc.locator("#conv-titre small").innerText()) && await pc.locator(".conv-msg:not(.moi) .bulle-conv b").innerText() === "Alice" && await pc.locator(".conv-msg:not(.moi) .av svg").count() === 1 && await sansDebord(pc), "Chloé (écran de 320 px) lit le groupe : pseudo et personnage devant chaque message, rien ne dépasse", await pc.locator("#conv-titre small").innerText()); await photo(pc, "conv_7_groupe_320");
    await pc.click("#conv-options"); ok(await pc.locator("#joueur-corps .amis-liste li").count() === 3 && await pc.locator("#joueur-corps li", { hasText: "Bob" }).locator(".pastille").count() === 0, "le menu liste les joueurs ; Bob n'est pas son ami : sa présence n'est pas montrée"); await bouton(pc, "Fermer").click();
    await pb.click("#conv-retour"); await pb.locator("#conv-liste [data-conv]", { hasText: "Alice" }).filter({ hasNotText: "Les champions" }).first().waitFor();
    await pa.click("#conv-retour"); await pa.locator("#conv-liste [data-conv]").filter({ hasNotText: "Les champions" }).click(); await pa.waitForSelector(".conv-carte"); await pa.click("#conv-options"); await bouton(pa, "Inviter des amis").click();
    ok(/restent entre vous/.test(await pa.locator("#joueur-corps").innerText()) && await pa.locator(".conv-choix label").count() === 1, "inviter dans une conversation à deux : on est prévenu qu'un groupe neuf est créé"); await pa.locator(".conv-choix label").click(); await bouton(pa, "Inviter").click();
    await pa.waitForFunction(() => /3 joueurs/.test(document.querySelector("#conv-titre").textContent)); ok((await textes(pa)).length === 0 && !await pa.locator(".conv-carte").count(), "le groupe neuf ne montre rien des messages à deux");

    console.log("4. Historique long, clavier, coupure");
    const duo = (await db()).conv_fils.find(f => f.duo && f.duo.includes(aJ)), b = await profil("Bob");
    for (let i = 1; i <= 60; i++) { await outil("conv_vieillir?ms=40000"); await rpc("m_dire", { p_joueur: b.joueur, p_conv: duo.id, p_texte: "message " + i }); }
    await outil("conv_vieillir?ms=172800000"); await pa.click("#conv-retour"); await pa.locator("#conv-liste [data-conv]", { hasText: "message 60" }).click(); await pa.waitForSelector("#conv-anciens");
    ok((await textes(pa)).length === 40 && await pa.evaluate(() => { const f = document.querySelector("#conv-fil"); return f.scrollHeight - f.scrollTop - f.clientHeight < 3; }), "40 derniers messages, et on arrive en bas");
    await pa.evaluate(() => { document.querySelector("#conv-fil").scrollTop = 0; }); const haut = await pa.locator("#conv-fil .conv-msg").first().innerText(); await pa.click("#conv-anciens"); await attendre(async () => (await textes(pa)).length === 63);
    ok((await textes(pa))[0] === "Salut Bob, on joue ?" && !await pa.locator("#conv-anciens").count() && await pa.evaluate((h) => { const e = [...document.querySelectorAll("#conv-fil .conv-msg")].find(x => x.innerText.split("\n")[0] === h.split("\n")[0]), r = e.getBoundingClientRect(); return r.top > 0 && r.top < innerHeight; }, haut), "« Messages plus anciens » remonte jusqu'au premier, sans perdre sa place");
    await pa.fill("#conv-champ", "brouillon"); await pa.waitForTimeout(3500); ok(await pa.inputValue("#conv-champ") === "brouillon" && await pa.evaluate(() => document.activeElement.id === "conv-champ"), "la mise à jour n'efface pas ce qu'on écrit");
    await pa.setViewportSize({ width: 390, height: 360 }); await pa.waitForTimeout(300); ok(await pa.evaluate(() => { const r = document.querySelector("#conv-form").getBoundingClientRect(); return r.bottom <= innerHeight + 1 && r.top > 200; }), "clavier ouvert (hauteur réduite) : le champ reste visible"); await pa.setViewportSize({ width: 390, height: 664 });
    coupure = true; await pa.context().setOffline(true); await pa.press("#conv-champ", "Enter"); await pa.waitForFunction(() => /Connexion impossible/.test(document.querySelector("#conv-note").textContent));
    ok(await pa.inputValue("#conv-champ") === "brouillon", "réseau coupé : c'est dit, et le message n'est pas perdu"); await pa.context().setOffline(false); await attendre(async () => !await pa.locator("#conv-note").isVisible()); coupure = false;
    await pa.fill("#conv-champ", "");
    await pa.goBack(); ok(await attendre(async () => await pa.locator("#ecran-amis").isVisible() && await pa.locator("#nav-bas").isVisible()), "bouton « retour » du téléphone : on revient à l'onglet Amis");

    console.log("5. Effacer, quitter, bloquer");
    await pa.locator("#conv-liste [data-conv]", { hasText: "message 60" }).click(); await pa.waitForSelector(".conv-msg"); await pa.click("#conv-options"); await bouton(pa, "Effacer la conversation").click(); await bouton(pa, "Effacer").click();
    ok(await attendre(async () => await pa.locator("#ecran-amis").isVisible() && !await pa.locator("#conv-liste [data-conv]", { hasText: "message 60" }).count()) && await pb.locator("#conv-liste [data-conv]", { hasText: "message 60" }).count() === 1, "effacée chez Alice, toujours là chez Bob");
    await pc.click("#conv-options"); await pc.locator("#joueur-corps li", { hasText: "Alice" }).locator("[data-options]").click(); await bouton(pc, "Signaler").click(); await pc.getByRole("button", { name: "Insultes ou harcèlement" }).click(); await bouton(pc, "Fermer").click();
    const z = await db(); ok(z.signalements.length === 1 && z.signalements[0].messages.length === 1 && /Bienvenue/.test(z.signalements[0].messages[0]) && await attendre(async () => (await textes(pc)).join() === "Présente !"), "Chloé signale et bloque Alice : ses messages partent avec le signalement et disparaissent de l'écran");
    await pc.click("#conv-options"); await bouton(pc, "Quitter la conversation").click(); await bouton(pc, "Quitter").click(); await pc.waitForSelector("#ecran-amis:not(.hidden)"); await pa.locator("#conv-liste [data-conv]", { hasText: "Les champions" }).click(); ok(await attendre(async () => /Chloé a quitté la conversation/.test(await pa.locator("#conv-fil").innerText())), "Chloé quitte le groupe : c'est écrit dans la conversation");

    console.log("6. Base sans les conversations");
    await outil("base_sans_conversations?oui=1"); const avant = (await db()).compteurs || {}; await pb.reload(); await onglet(pb); await pb.waitForSelector("#amis-resume"); await pb.waitForTimeout(1500);
    ok(!await pb.locator("#conv-liste").count() && !await pb.locator(".btn-ecrire").count() && !await pb.locator("#nav-non-lus").isVisible(), "rien ne s'affiche, la liste d'amis marche comme avant");
    ok(!erreurs.length, "aucune erreur JavaScript ni requête en échec", erreurs);
  } catch (e) { ok(false, "scénario interrompu : " + (e.stack || e)); if (erreurs.length) console.log(erreurs); }
  await browser.close(); srv.kill();
  console.log(echecs ? `\nConversations : ${echecs} échec(s).` : "\nConversations : tous les tests passent.");
  process.exit(echecs ? 1 : 0);
})();
