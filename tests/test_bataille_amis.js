// Tests de bout en bout : la bataille entre amis. Table à deux lancée depuis une conversation (chacun touche
// « Retourner », bataille, délai passé et pilote automatique, rythme « Auto », fin de partie, revanche, abandon, bandeau,
// quitter et revenir, coupure de réseau) ; table à trois (code, lien d'un visiteur, départ, bataille entre deux joueurs,
// abandon en cours de partie, joueur sans carte) ; petit écran ; interrupteur.
// Lancer : node tests/test_bataille_amis.js
const { chromium, devices } = require("playwright");
const { spawn } = require("child_process");
const path = require("path"), fs = require("fs");
const PORT = 8819, BASE = `http://localhost:${PORT}`;
const G = require(path.join(__dirname, "..", "grilles.json"));
const CAPT = process.env.CAPTURES || path.join(__dirname, "..", "captures_tests");
let echecs = 0;
const ok = (c, m, d) => { console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
const db = async () => (await fetch(BASE + "/__test/db")).json();
const outil = (u, corps) => fetch(`${BASE}/__test/${u}`, corps === undefined ? {} : { method: "POST", body: JSON.stringify(corps) }).then(r => r.text());
const rpc = async (nom, params) => (await fetch(`${BASE}/rest/v1/rpc/${nom}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) })).json();
const attendre = async (f, ms = 12000) => { const fin = Date.now() + ms; for (;;) { const r = await f().catch(() => null); if (r || Date.now() > fin) return r; await new Promise(x => setTimeout(x, 100)); } };
const sansDebord = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll("#ecran-bataille *")].filter(e => e.offsetWidth && !e.closest("svg") && !e.closest(".sz-vol")).every(e => { const r = e.getBoundingClientRect(); return r.right <= innerWidth + 1 && r.left >= -1; }));
const bouton = (page, nom) => page.locator("#joueur-corps").getByRole("button", { name: nom });
// Une carte par sa valeur (1 : As … 13 : Roi) et sa couleur (0 pique, 1 cœur…).
const V = (v, coul) => (coul || 0) * 13 + v - 1;
// Ce que l'écran montre : le message, le bouton, le nombre de cartes de chacun (moi d'abord), les cartes retournées.
const msg = (page) => page.locator("#bt-msg").innerText(), lib = (page) => page.locator("#bt-retourner").innerText().then(t => t.trim()), actif = (page) => page.locator("#bt-retourner").isEnabled();
const tas = (page) => page.evaluate(() => [document.querySelector("#bt-montas b")].concat([...document.querySelectorAll("#bt-robots [data-tas]")]).map(e => e.textContent.trim()).join(" "));
const posees = (page) => page.$$eval("#bt-moi .sz-carte[data-c], #bt-robots .sz-carte[data-c]", l => l.map(e => Number(e.dataset.c)));
const marques = (page) => page.$$eval("#bt-robots [data-marque]", l => l.map(e => e.dataset.marque).join(" "));
const calme = (page) => page.waitForSelector('#bt-table[data-anim="0"]');
const retourner = async (page) => { await page.locator("#bt-retourner:not(:disabled)").click(); };
const fin = (page) => page.locator("#bt-titre-fin").innerText({ timeout: 300 }), texteFin = (page) => page.locator("#bt-fin").innerText();
// La bulle « 💬 » de discussion pendant une partie (mêmes contrôles que tests/test_discussion.js) : sa place, et ce qu'elle recouvre.
const bulle = (page) => page.locator("#btn-discussion:not(.hidden)").count();
// La bulle n'a que deux places : en bas à droite de l'écran (au-dessus de la barre d'onglets quand elle est là), ou tout
// en haut de l'écran du jeu, à droite, sur la ligne de son nom (à gauche de « Quitter » pendant une partie).
const place = (page) => page.evaluate(() => { const e = document.querySelector("#btn-discussion"), b = e.getBoundingClientRect(), n = document.querySelector("#nav-bas"), nav = n.classList.contains("hidden") ? null : n.getBoundingClientRect(), haut = e.classList.contains("en-haut");
  const q = haut && e.parentNode.querySelector(".btn-rouge"), qr = q ? q.getBoundingClientRect() : null, tete = document.querySelector("header").getBoundingClientRect();
  return { haut, nav: !!nav, large: document.documentElement.scrollWidth <= innerWidth, rond: Math.round(b.width) >= 40 && Math.round(b.width) === Math.round(b.height), visible: getComputedStyle(e).visibility === "visible",
    ok: haut ? b.right <= innerWidth && b.left > innerWidth / 2 && b.top >= tete.bottom - 2 && b.top < 150 && (!qr || (b.right <= qr.left && b.bottom > qr.top && b.top < qr.bottom))
      : b.left > innerWidth / 2 && innerWidth - b.right <= 16 && b.right <= innerWidth && b.bottom <= (nav ? nav.top : innerHeight) && b.top > innerHeight * .6 && Math.round(b.width) >= 48 }; });
const bienPlacee = (p) => p.ok && p.rond && p.large && p.visible;
const sousBulle = (page) => page.evaluate(() => { const e = document.querySelector("#btn-discussion"), b = e.getBoundingClientRect(); return [...document.querySelectorAll("main button, main a[href], main input, main select, main textarea, main summary, main [role=button], main .panel, main .titre-ecran, header button, #bt-parts, #bt-tapis, #bt-delai, #bt-msg, #bt-montas, #bt-rythme, #bt-fin")].filter(x => x !== e && x.offsetWidth && x.offsetHeight).filter(x => { const r = x.getBoundingClientRect(); return r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top; }).map(x => x.id || x.className || x.tagName); });
// Un pli à une table : chaque téléphone dont le bouton est actif le touche, jusqu'à ce que le serveur ait retourné. Après
// chaque touche, on attend que le serveur l'ait reçue : sinon un téléphone pourrait toucher une fois de trop, pour le pli d'après.
const pli = async (lire, ...pages) => { const avant = (await lire()).coup, fait = async () => (await lire()).coup > avant, prets = async () => (await lire()).membres.filter(m => m.pret).length;
  await attendre(async () => { for (const p of pages) { if (await fait()) return true; await calme(p); if (await fait()) return true;
    if (await actif(p)) { const n = await prets(); await p.click("#bt-retourner", { timeout: 1000 }).catch(() => {}); await attendre(async () => await fait() || await prets() > n, 3000); } } return fait(); }, 20000);
  for (const p of pages) await calme(p); };
const choixFin = (page) => page.locator("#bt-fin .actions-fin button").allInnerTexts().then(l => l.map(t => t.trim()).join(" | "));

(async () => {
  const srv = spawn("node", [path.join(__dirname, "serveur_test.js")], { env: { ...process.env, PORT: String(PORT) }, stdio: "inherit" });
  await new Promise(r => setTimeout(r, 800));
  const browser = await chromium.launch(), erreurs = []; let session = null, coupure = false;
  // Les pauses de l'écran sont raccourcies (QuotidienBatailleAlea.vite) : les retournements se voient, sans attendre.
  const telephone = async (nom, options = devices["iPhone 13"]) => {
    const ctx = await browser.newContext(options); await ctx.addInitScript(() => { try { localStorage.setItem("quotidien_regles_vues", "true"); delete Navigator.prototype.share; } catch (e) {}
      window.QuotidienBatailleAlea = Object.assign(() => Math.random(), { vite: true }); });
    const page = await ctx.newPage(); page.on("pageerror", e => erreurs.push(nom + " " + e)); page.on("console", m => { if (m.type() === "error" && !coupure) erreurs.push(nom + " " + m.text()); }); return page;
  };
  const joueur = async (pseudo, avatar, options) => {
    const page = await telephone(pseudo, options), [{ id }] = await rpc("a_creer_participants", { code: "code-test", p_session: session.id, n: 1 });
    await page.goto(`${BASE}/?p=${id}`); await page.waitForSelector("#nav-bas:not(.hidden)"); await page.evaluate(([i, a]) => window.QuotidienAvatar.enregistrer(i, Object.assign({ choisi: true }, a)), [id, avatar]); await page.reload();
    await page.click('#nav-bas [data-ecran="amis"]'); await page.fill("#amis-champ-pseudo", pseudo); await page.click("#amis-form-profil button[type=submit]"); await page.waitForSelector("#amis-code", { state: "attached" }); return page;
  };
  const profil = async (ps) => (await db()).amis_profils.find(x => x.pseudo === ps), table = async (c) => JSON.parse(await outil(`bt_lire?code=${c}`));
  const lier = async (a, b) => { const x = await profil(a), y = await profil(b); await rpc("am_ajouter", { p_joueur: x.joueur, p_code: y.code }); await rpc("am_ajouter", { p_joueur: y.joueur, p_code: x.code }); };
  // Les tas de la partie en cours, posés par le test (dans l'ordre des sièges) ; chaque téléphone les reprend au prochain appel.
  const poser = async (c, t, pages, plus) => { const r = await outil(`bt_poser?code=${c}`, Object.assign({ tas: t }, plus)); const attendu = t.map(x => x.length);
    for (const [page, moi] of pages) await attendre(async () => { const l = (await tas(page)).split(" ").map(Number), n = t.length; return attendu.every((v, s) => l[(s - moi + n) % n] === v || (v === 0 && isNaN(l[(s - moi + n) % n]))); }); return r; };
  fs.mkdirSync(CAPT, { recursive: true });
  const photo = (page, nom, plus) => page.screenshot(Object.assign({ path: path.join(CAPT, nom + ".png") }, plus));
  try {
    const cal = {}; G.forEach((gr, i) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + i); cal[new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(d)] = gr.id; });
    session = await rpc("a_creer_session", { code: "code-test", p_nom: "Bataille", p_calendrier: cal });
    const [pa, pb, pc] = await Promise.all([joueur("Alice", { espece: "chat", costume: "pirate" }), joueur("Bob", { espece: "renard", fond: "ciel" }, { ...devices["iPhone SE"], viewport: { width: 320, height: 568 } }), joueur("Chloé", { espece: "lapin" })]);
    await lier("Alice", "Bob"); await lier("Alice", "Chloé");

    console.log("1. L'accueil de la bataille propose de jouer entre amis");
    await pa.click('#nav-bas [data-ecran="accueil"]'); ok(/Bataille[\s\S]*Seul ou jusqu'à 4/.test(await pa.locator("#carte-bataille").innerText()), "la tuile annonce qu'on y joue seul ou jusqu'à 4 (même libellé que Szpaki et le yams)", await pa.locator("#carte-bataille").innerText());
    await pa.click("#btn-bataille"); await pa.waitForSelector("#bt-creer"); await pa.waitForTimeout(300); await photo(pa, "bt_amis_1_accueil", { fullPage: true });
    const acc = await pa.locator("#ecran-bataille").innerText();
    ok(/Contre les robots/.test(acc) && /Entre amis[\s\S]*De 2 à 4 joueurs[\s\S]*On rejoue dès que tout le monde a touché « Rejouer »/.test(acc) && await pa.locator("#bt-creer").isVisible() && await pa.locator("#bt-rejoindre").isVisible() && await pa.locator("#bt-tables").count() === 0, "« Contre les robots » et « Entre amis » : créer une table, ou entrer un code");
    ok((await db()).bt_salons.length === 0, "tant qu'on ne crée pas de table, rien n'est envoyé au serveur");

    console.log("2. Une table à deux depuis la conversation");
    await pa.click('#nav-bas [data-ecran="amis"]'); await pa.locator("#amis-zone li", { hasText: "Bob" }).locator(".btn-ecrire").click(); await pa.waitForSelector("#conv-titre b"); await pa.waitForFunction(() => /Bob/.test(document.querySelector("#conv-titre").textContent));
    await pa.click("#conv-jouer"); await pa.click('#joueur-corps [data-jeu="bataille"]'); await pa.waitForTimeout(250);
    ok(/Quel jeu de cartes/.test(await pa.locator("#joueur-titre").innerText()) && await pa.locator("#joueur-corps button").count() === 3 && /32 cartes[\s\S]*52 cartes/.test(await pa.locator("#joueur-corps").innerText()), "« Jouer », « Bataille » : à deux dans la conversation, on ne choisit que le jeu de cartes", await pa.locator("#joueur-corps").innerText());
    await bouton(pa, /32 cartes/).click(); await pa.waitForSelector("#bt-code"); const C = await pa.locator("#bt-code").innerText(); await pa.waitForTimeout(400); await photo(pa, "bt_amis_2_attente");
    ok(!await pa.locator("#dlg-joueur").evaluate(d => d.open) && (await table(C)).jeu === 32 && (await table(C)).places === 2 && /En attente des joueurs \(1\/2\)/.test(await pa.locator("#ecran-bataille").innerText()) && await pa.locator("#bt-demarrer").count() === 0, "la table attend Bob (2 places, 32 cartes)");
    await pb.waitForSelector("#invitation:not(.hidden)"); ok(/Alice t'attend à la bataille/.test(await pb.locator("#invitation").innerText()), "Bob reçoit le bandeau « Alice t'attend à la bataille »", await pb.locator("#invitation").innerText());
    await pb.locator("#conv-liste [data-conv]").click(); await pb.waitForSelector(".conv-carte [data-partie]");
    ok(/Bataille[\s\S]*1\/2 joueurs/.test(await pb.locator(".conv-carte").innerText()) && await pb.locator(".conv-carte [data-partie]").innerText() === "Rejoindre", "et la carte dans la conversation", await pb.locator(".conv-carte").innerText());
    await pb.locator(".conv-carte [data-partie]").click(); await pb.waitForSelector("#bt-tapis"); await pa.waitForSelector("#bt-tapis");
    ok(await tas(pa) === "16 16" && await tas(pb) === "16 16" && /Les cartes sont distribuées : 16 chacun\. Retourne ta première carte/.test(await msg(pa)) && await lib(pb) === "Retourner ma carte", "Bob s'assoit : la table est pleine, la partie commence, 16 cartes chacun", [await tas(pa), await msg(pa)]);
    ok(await pa.locator("#bt-robots .bt-nom").innerText() === "Bob" && await pb.locator("#bt-robots .bt-nom").innerText() === "Alice" && await pa.locator("#bt-robots .bt-av svg").count() === 1 && await pa.locator("#bt-robots .ch-robot").count() === 0 && await pa.locator("#bt-rythme button").count() === 2,
      "en face, l'ami et son personnage (pas un robot) ; deux rythmes seulement : à la main, auto");
    await pa.waitForSelector("#btn-discussion:not(.hidden)"); await pb.waitForSelector("#btn-discussion:not(.hidden)"); await pa.waitForTimeout(500);
    const bA = await place(pa), bB = await place(pb);
    ok(bienPlacee(bA) && bienPlacee(bB) && !(await sousBulle(pa)).length && !(await sousBulle(pb)).length, "la table vient d'une conversation : la bulle 💬 est là chez les deux, sans rien recouvrir (cartes, boutons, message), y compris à 320 px", [bA, bB, await sousBulle(pa), await sousBulle(pb)]);
    ok(bA.haut && bB.haut && await pa.locator(".ch-entete-actions #btn-discussion + #bt-quitter").count() === 1, "à la bataille, le tas et les boutons occupent le bas de l'écran : elle se range en haut, juste à gauche de « Quitter »", [bA.haut, bB.haut]);
    await photo(pa, "bt_amis_7_bulle"); await photo(pb, "bt_amis_7_bulle_320");
    const t0 = await table(C); ok(t0.membres.every(m => m.tas.length === 16) && new Set(t0.membres[0].tas.concat(t0.membres[1].tas)).size === 32, "le serveur a distribué les 32 cartes");
    const sources = await pa.evaluate(() => JSON.stringify(Object.keys(localStorage).map(k => localStorage.getItem(k))));
    ok(!/"tas"/.test(sources), "les tas ne sont pas sur le téléphone : seul le serveur les connaît");

    // Roi contre Dame ; 7 contre 7 (bataille : 9 et Valet cachés, 8 contre As) ; 10 contre 8.
    await poser(C, [[V(13), V(7), V(9), V(8, 1), V(10)], [V(12), V(7, 1), V(11), V(1), V(8)]], [[pa, 0], [pb, 1]]);
    await retourner(pa);
    ok(await attendre(async () => !await actif(pa) && await lib(pa) === "En attente de Bob…") && (await table(C)).coup === 0 && (await posees(pa)).length === 0, "Alice touche « Retourner » : rien ne se retourne, son bouton attend Bob", await lib(pa));
    ok(await attendre(async () => await marques(pb) === "pret") && await actif(pb), "chez Bob, une coche montre qu'Alice a retourné"); await photo(pb, "bt_amis_3_attendu");
    ok(await sansDebord(pb), "rien ne déborde à 320 px");
    await retourner(pb);
    ok(await attendre(async () => await tas(pa) === "6 4" && await tas(pb) === "4 6") && /Ton Roi l'emporte : tu ramasses 2 cartes/.test(await msg(pa)) && /Alice l'emporte avec son Roi et ramasse 2 cartes/.test(await msg(pb)), "Bob aussi : les cartes se retournent chez les deux, le Roi d'Alice ramasse", [await tas(pa), await msg(pa), await msg(pb)]);
    await calme(pa); await calme(pb); ok(await lib(pa) === "Retourner ma carte" && await actif(pa) && await marques(pa) === "", "et tout le monde est de nouveau attendu");
    await retourner(pb); await retourner(pa);
    ok(await attendre(async () => /Bataille de 7 entre toi et Bob/.test(await msg(pa))) && await attendre(async () => /Bataille de 7 entre toi et Alice/.test(await msg(pb))), "7 contre 7 : bataille, annoncée chez les deux", await msg(pa));
    await calme(pa); await calme(pb); await pa.waitForTimeout(150); await photo(pa, "bt_amis_4_bataille");
    ok(await lib(pa) === "Bataille ! Retourner" && await tas(pa) === "5 3" && /En jeu : 2 cartes/.test(await pa.locator("#bt-enjeu").innerText()) && (await posees(pa)).sort((x, y) => x - y).join() === [V(7), V(7, 1)].join(), "les deux 7 restent sur le tapis, 2 cartes en jeu", [await lib(pa), await tas(pa), await posees(pa)]);
    await retourner(pa); await retourner(pb);
    ok(await attendre(async () => await tas(pa) === "3 7" && await tas(pb) === "7 3") && /Bob l'emporte avec son As et ramasse 6 cartes/.test(await msg(pa)), "une carte cachée, une carte retournée : l'As de Bob ramasse les 6 cartes", [await tas(pa), await msg(pa)]);
    await calme(pa); await calme(pb);

    console.log("3. Délai passé, pilote automatique, rythme « Auto »");
    await retourner(pa); await attendre(async () => !await actif(pa)); await outil(`bt_temps?code=${C}&ms=11000`);
    ok(await attendre(async () => await tas(pa) === "4 6") && await attendre(async () => await marques(pa) === "auto"), "Bob ne retourne pas dans les 10 secondes : le serveur retourne pour lui, Alice le voit « auto »", [await tas(pa), await marques(pa)]);
    ok(await attendre(async () => await lib(pb) === "Reprendre la main" && /Le serveur retourne tes cartes à ta place/.test(await msg(pb))), "Bob est prévenu, son bouton dit « Reprendre la main »", [await lib(pb), await msg(pb)]);
    await calme(pa); await poser(C, [[V(13), V(12), V(11), V(10), V(9)], [V(2), V(3), V(4), V(5), V(6), V(7)]], [[pa, 0], [pb, 1]]);
    await retourner(pa); ok(await attendre(async () => await tas(pa) === "6 5"), "tant que Bob est en pilote automatique, Alice ne l'attend pas", await tas(pa));
    await calme(pb); await attendre(async () => await tas(pb) === "5 6"); await retourner(pb);
    ok(await attendre(async () => await marques(pa) === "pret") && await attendre(async () => await lib(pb) === "En attente de Alice…" || await lib(pb) === "En attente de Alice…"), "Bob reprend la main : il n'est plus « auto », et c'est Alice qu'on attend", [await marques(pa), await lib(pb)]);
    await calme(pa); await pa.locator('#bt-rythme [data-v="auto"]').click();
    ok(await attendre(async () => await tas(pa) === "7 4") && await lib(pa) === "⏸ Reprendre la main", "Alice passe en « Auto » : son téléphone retourne pour elle", [await tas(pa), await lib(pa)]);
    await calme(pb); await attendre(async () => await tas(pb) === "4 7"); await retourner(pb);
    ok(await attendre(async () => await tas(pb) === "3 8"), "ensuite, chaque touche de Bob retourne les deux cartes", await tas(pb));
    await calme(pa); await pa.click("#bt-retourner"); ok(await attendre(async () => await lib(pa) === "Retourner ma carte" || await lib(pa) === "En attente de Bob…"), "« Reprendre la main » : Alice retourne de nouveau elle-même", await lib(pa));

    console.log("4. Fin de partie, revanche, abandon");
    await calme(pa); await calme(pb); await poser(C, [[V(1), V(1, 1)], [V(2)]], [[pa, 0], [pb, 1]]);
    if (await actif(pa)) await retourner(pa); await retourner(pb);
    ok(await attendre(async () => /Tu gagnes la partie/.test(await fin(pa))) && await attendre(async () => /Alice gagne la partie/.test(await fin(pb))), "Bob n'a plus de cartes : Alice gagne, les deux le voient", [await fin(pa).catch(() => ""), await fin(pb).catch(() => "")]);
    await pa.waitForTimeout(500); await photo(pa, "bt_amis_5_fin");
    ok(/Tu as ramassé les 3 cartes/.test(await texteFin(pa)) && /Victoires à cette table : toi 1 · Bob 0/.test(await texteFin(pa)) && /Victoires à cette table : Alice 1 · toi 0/.test(await texteFin(pb)) && await choixFin(pa) === "Rejouer | Retour à la conversation | Autres jeux", "la table compte les victoires ; « Revanche » est proposée", [await texteFin(pa), await choixFin(pa)]);
    await pb.click("#bt-revanche"); await pa.locator("#bt-revanche", { hasText: /\d\/\d/ }).click();
    ok(await attendre(async () => await tas(pb) === "16 16") && await attendre(async () => await tas(pa) === "16 16") && /partie 2/i.test(await pa.locator("#bt-titre").innerText()) && await pa.locator("#bt-fin").innerText() === "", "Bob propose la revanche, Alice accepte : une deuxième partie commence chez les deux, sans rien recréer", await pa.locator("#bt-titre").innerText());
    await pb.click("#bt-abandon"); ok(/Ton adversaire gagne la partie/.test(await pb.locator("#quitter-texte").innerText()), "abandonner à deux : la confirmation dit que l'adversaire gagne"); await pb.click("#quitter-oui");
    ok(await attendre(async () => /Tu gagnes la partie par abandon/.test(await fin(pa))) && await attendre(async () => /Alice gagne la partie par abandon/.test(await fin(pb))) && /Tu as abandonné cette partie/.test(await texteFin(pb)) && /toi 2 · Bob 0/.test(await texteFin(pa)), "Bob abandonne : Alice gagne par abandon, deuxième victoire", [await fin(pa).catch(() => ""), await texteFin(pb)]);
    // Bob retourne à l'accueil ; Alice relance : il reçoit le bandeau, et « Mes tables » garde la table.
    await pb.getByRole("button", { name: "Autres jeux" }).click(); ok(await attendre(async () => await pb.locator("#ecran-conv").isVisible() && /À quoi jouer/.test(await pb.locator("#dlg-joueur").innerText())), "« Autres jeux » après une partie entre amis : leur conversation, avec la liste des jeux");
    await pb.locator("#dlg-joueur").getByRole("button", { name: "Annuler" }).click(); await pb.click("#conv-retour"); await pb.click('#nav-bas [data-ecran="accueil"]'); await pb.waitForSelector("#ecran-accueil:not(.hidden)"); await outil(`bt_absents?code=${C}&pseudo=Bob`);
    await pa.click("#bt-revanche");
    await pb.waitForSelector("#invitation:not(.hidden)"); ok(/Alice t'attend à la bataille/.test(await pb.locator("#invitation").innerText()), "Alice propose la revanche pendant que Bob est ailleurs : il reçoit le bandeau");
    await pb.click("#btn-bataille"); await pb.waitForSelector("#bt-tables");
    ok(/Avec Alice/.test(await pb.locator("#bt-tables").innerText()), "« Mes tables » garde la table", await pb.locator("#bt-tables").innerText());
    ok((await table(C)).partie === 2, "sans son accord, rien n'est lancé");
    await pb.locator("#bt-tables [data-table]").click(); await pb.locator("#bt-revanche", { hasText: /\d\/\d/ }).click(); await attendre(async () => /partie 3/i.test(await pb.locator("#bt-titre").innerText()));
    // (Le bandeau a pu mettre plus de 10 secondes à arriver : le serveur a alors commencé à retourner pour les deux.)
    const memeTas = (page, moi) => attendre(async () => { const t = await table(C); return await tas(page) === `${t.membres[moi].tas.length} ${t.membres[1 - moi].tas.length}`; });
    ok(/partie 3/i.test(await pb.locator("#bt-titre").innerText()) && await memeTas(pb, 1), "Bob rouvre la table et accepte : la troisième partie est là, telle que le serveur la tient", await tas(pb));
    // Chacun touche son bouton tant que le serveur retourne à sa place ; puis un pli joué à la main par les deux.
    await attendre(async () => { const t = await table(C); if (t.membres.every(m => !m.auto)) return true;
      for (const [p, ps] of [[pa, "Alice"], [pb, "Bob"]]) if (t.membres.find(m => m.pseudo === ps).auto) await p.click("#bt-retourner", { timeout: 1000 }).catch(() => {}); return false; }, 20000);
    await pli(() => table(C), pa, pb);
    ok((await table(C)).membres.every(m => !m.auto) && await memeTas(pa, 0) && await memeTas(pb, 1), "les deux ont repris la main : plus personne en pilote automatique, les deux écrans d'accord avec le serveur", [await tas(pa), await tas(pb)]);
    await pb.click("#bt-quitter"); ok(/La partie continue sans toi : le serveur retourne tes cartes à ta place/.test(await pb.locator("#quitter-texte").innerText()), "quitter en pleine partie : Bob est prévenu que le serveur jouera pour lui", await pb.locator("#quitter-texte").innerText());
    await pb.click("#quitter-oui"); await pb.waitForSelector("#bt-creer"); await pb.locator("#bt-tables [data-table]").click(); await pb.waitForSelector("#bt-tapis");
    ok(await memeTas(pb, 1), "il revient : la partie est telle que le serveur la tient", await tas(pb));
    // Coupure de réseau : rien ne part, le bouton revient.
    await calme(pb); await attendre(async () => await actif(pb) && await lib(pb) === "Retourner ma carte"); coupure = true; await pb.context().setOffline(true); await pb.click("#bt-retourner");
    ok(await attendre(async () => /Connexion impossible/.test(await pb.locator("body > .bulle").innerText({ timeout: 300 }).catch(() => ""))) && await attendre(async () => await actif(pb)), "sans réseau : « Connexion impossible », et le bouton revient");
    await pb.context().setOffline(false); await pb.waitForTimeout(400); coupure = false;
    await pa.click("#bt-abandon"); await pa.click("#quitter-oui"); await attendre(async () => /Bob gagne|Tu gagnes/.test(await fin(pb)));
    ok(/Tu gagnes la partie par abandon/.test(await fin(pb)) && /Alice 2 · toi 1/.test(await texteFin(pb)), "Alice abandonne la troisième : Bob marque sa première victoire", await texteFin(pb));

    console.log("5. Une table à trois : code, lien, bataille entre deux, abandon");
    await pa.getByRole("button", { name: "Retour à la conversation" }).click(); await pa.waitForSelector(".conv-carte");
    ok(/Bataille/.test(await pa.locator(".conv-carte").last().innerText()), "retour à la conversation, où la carte de la table est restée", await pa.locator(".conv-carte").last().innerText());
    await pa.goto(pa.url()); await pa.waitForSelector("#nav-bas:not(.hidden)"); await pa.click("#btn-bataille"); await pa.click("#bt-creer");
    ok(/Combien de joueurs/.test(await pa.locator("#joueur-titre").innerText()), "« Créer une table » : d'abord le nombre de joueurs"); await bouton(pa, "3 joueurs").click();
    ok(/Quel jeu de cartes/.test(await pa.locator("#joueur-titre").innerText()), "puis le jeu de cartes"); await bouton(pa, /52 cartes/).click();
    await pa.waitForSelector("#bt-code"); const T = await pa.locator("#bt-code").innerText();
    ok(T !== C && /En attente des joueurs \(1\/3\)/.test(await pa.locator("#ecran-bataille").innerText()) && /52 cartes/.test(await pa.locator("#ecran-bataille").innerText()) && (await pa.locator("#ecran-bataille .linkbox input").inputValue()).endsWith("?bataille=" + T), "une deuxième table, à trois, avec son code et son lien", T);
    await pc.click('#nav-bas [data-ecran="accueil"]'); await pc.click("#btn-bataille"); await pc.click("#bt-rejoindre"); await pc.fill("#bt-champ-code", "zzzzzz"); await pc.click("#bt-form-table button[type=submit]");
    ok(await attendre(async () => /Code de table introuvable/.test(await pc.locator("#bt-err").innerText())), "« J'ai un code » : un code inconnu est refusé");
    await pc.fill("#bt-champ-code", T.toLowerCase()); await pc.click("#bt-form-table button[type=submit]"); await pc.waitForSelector("#bt-code");
    ok(await attendre(async () => /En attente des joueurs \(2\/3\)/.test(await pa.locator("#ecran-bataille").innerText())) && await attendre(async () => await pa.locator("#bt-demarrer").count() === 1) && /Commencer à 2/.test(await pa.locator("#bt-demarrer").innerText()) && await pc.locator("#bt-demarrer").count() === 0, "Chloé entre avec le code ; l'hôte peut commencer à deux, pas elle");
    const pv = await telephone("Visiteur"); await pv.goto(`${BASE}/?bataille=${T}`); await pv.waitForSelector("#bt-form-rejoindre");
    ok(/Alice t'invite à sa table/.test(await pv.locator("#ecran-bataille").innerText()) && /Une bataille à 3 · 52 cartes/.test(await pv.locator("#ecran-bataille").innerText()) && /tu joues sans t'inscrire/.test(await pv.locator("#ecran-bataille").innerText()) && await pv.locator("#nav-bas").isHidden(), "le lien ouvre la table à quelqu'un qui n'a pas Quotidien : il ne voit que la bataille", (await pv.locator("#ecran-bataille").innerText()).slice(0, 160));
    await pv.fill("#bt-champ-pseudo", "David"); await pv.click("#bt-form-rejoindre button[type=submit]"); await pv.waitForSelector("#bt-tapis"); await pa.waitForSelector("#bt-tapis"); await pc.waitForSelector("#bt-tapis");
    ok(await tas(pa) === "17 17 17" && /17 chacun, 1 carte écartée/.test(await msg(pa)) && (await pa.locator("#bt-robots .bt-nom").allInnerTexts()).join() === "Chloé,David" && (await pc.locator("#bt-robots .bt-nom").allInnerTexts()).join() === "David,Alice" && (await pv.locator("#bt-robots .bt-nom").allInnerTexts()).join() === "Alice,Chloé",
      "David s'assoit : la table est pleine, 17 cartes chacun, 1 écartée ; chacun voit les autres dans l'ordre de la table", [await tas(pa), await msg(pa)]);
    // 10 contre 10 contre 4 : bataille entre Alice et Chloé.
    await poser(T, [[V(10), V(2), V(8), V(9)], [V(10, 1), V(3), V(9, 1), V(11)], [V(4), V(5), V(6)]], [[pa, 0], [pc, 1], [pv, 2]]);
    await retourner(pa); await retourner(pc); ok(await attendre(async () => await lib(pa) === "En attente de David…") && await attendre(async () => await marques(pv) === "pret pret"), "à trois, on attend le dernier : David voit deux coches", [await lib(pa), await marques(pv)]);
    await retourner(pv);
    ok(await attendre(async () => /Bataille de 10 entre toi et Chloé/.test(await msg(pa))) && await attendre(async () => /Bataille de 10 entre Alice et Chloé ! Tu attends la suite/.test(await msg(pv))), "10 contre 10 contre 4 : bataille entre Alice et Chloé seulement", [await msg(pa), await msg(pv)]);
    await calme(pa); await calme(pc); await calme(pv); await pv.waitForTimeout(150); await photo(pv, "bt_amis_6_trois");
    ok(await lib(pv) === "Bataille en cours…" && !await actif(pv) && await lib(pa) === "Bataille ! Retourner" && await tas(pv) === "2 3 3", "David, hors de la bataille, n'a rien à retourner", [await lib(pv), await tas(pv)]);
    await retourner(pa); await retourner(pc);
    ok(await attendre(async () => await tas(pv) === "2 1 8") && /Chloé l'emporte avec son 9 et ramasse 7 cartes/.test(await msg(pv)), "la bataille se joue sans lui : Chloé ramasse les 7 cartes, dont son 4", [await tas(pv), await msg(pv)]);
    await calme(pa); await calme(pc); await calme(pv);
    await pv.click("#bt-abandon"); ok(/Tes cartes sont remises en jeu : le gagnant du prochain pli les ramasse/.test(await pv.locator("#quitter-texte").innerText()), "abandonner à trois : la confirmation dit où vont les cartes", await pv.locator("#quitter-texte").innerText()); await pv.click("#quitter-oui");
    ok(await attendre(async () => /David abandonne : ses 2 cartes sont remises en jeu/.test(await msg(pa))) && await attendre(async () => /abandon/.test(await tas(pa))) && /En jeu : 2 cartes/.test(await pa.locator("#bt-enjeu").innerText()), "David abandonne : ses cartes sont remises en jeu, la partie continue à deux", [await msg(pa), await tas(pa)]);
    ok(await attendre(async () => /Tu as abandonné : tu peux regarder la fin de la partie/.test(await msg(pv))) && await lib(pv) === "Tu regardes la partie" && !await actif(pv) && await pv.locator("#bt-abandon").isDisabled(), "lui regarde la fin, sans bouton à toucher", [await msg(pv), await lib(pv)]);
    await calme(pa); await calme(pc); await poser(T, [[V(2)], [V(9), V(4)], []], [[pa, 0], [pc, 1]], { pot: [V(5), V(6)] });
    await retourner(pa); await retourner(pc);
    ok(await attendre(async () => /Chloé gagne la partie/.test(await fin(pa))) && await attendre(async () => /Tu gagnes la partie/.test(await fin(pc))) && await attendre(async () => /Chloé gagne la partie/.test(await fin(pv))), "Alice n'a plus de cartes : Chloé, dernière en jeu, gagne ; les trois le voient", [await fin(pa).catch(() => ""), await fin(pc).catch(() => "")]);
    ok(/Tu as ramassé les 5 cartes/.test(await texteFin(pc)) && /Victoires à cette table : Alice 0 · toi 1 · David 0/.test(await texteFin(pc)) && await choixFin(pv) === "Rejouer | Retour à la bataille | Découvrir les autres jeux", "victoires de la table à trois ; le visiteur a « Découvrir les autres jeux » à la place de « Autres jeux »", [await texteFin(pc), await choixFin(pv)]);
    await pv.click("#bt-revanche"); await pa.locator("#bt-revanche", { hasText: /\d\/\d/ }).click(); await pc.locator("#bt-revanche", { hasText: /\d\/\d/ }).click(); ok(await attendre(async () => await tas(pa) === "17 17 17" && await tas(pv) === "17 17 17"), "le visiteur propose la revanche, les deux autres acceptent : tout le monde rejoue");
    // Alice joue deux tables à la fois : la table à deux l'attend toujours.
    await pa.click("#bt-quitter"); await pa.click("#quitter-oui"); await pa.waitForSelector("#bt-tables");
    ok(await pa.locator("#bt-tables [data-table]").count() === 2 && /Avec Chloé, David[\s\S]*Avec Bob/.test(await pa.locator("#bt-tables").innerText()), "« Mes tables » d'Alice : ses deux tables, la plus récente d'abord", await pa.locator("#bt-tables").innerText());
    await pa.locator("#bt-tables [data-table]").nth(1).click(); await attendre(async () => /Tu gagnes|Bob gagne/.test(await fin(pa))); await pa.click("#bt-revanche"); if (await pb.locator("#bt-revanche").count()) await pb.locator("#bt-revanche", { hasText: /\d\/\d/ }).click();
    ok(await attendre(async () => await tas(pa) === "16 16") && (await table(C)).partie === 4 && (await table(T)).partie === 2 && (await table(T)).gagnant === null, "elle rouvre la table de Bob et lance une quatrième partie, pendant que l'autre table continue");

    console.log("6. Onglet Amis, interrupteur, traces");
    await pa.click("#bt-quitter"); await pa.click("#quitter-oui"); await pa.click('#nav-bas [data-ecran="amis"]'); await pa.click("#amis-creer-btn"); await pa.waitForSelector("#jeu-bataille-table-btn");
    ok(/Bataille[\s\S]*2 à 4 joueurs/.test(await pa.locator(".mini-jeu", { has: pa.locator("#jeu-bataille-table-btn") }).innerText()) && await pa.locator('[data-partie="bataille"]').count() === 2, "l'onglet Amis propose la bataille et liste les deux tables d'Alice");
    await outil("interrupteurs?bataille=aucun"); await pb.goto(pb.url()); await pb.waitForSelector("#nav-bas:not(.hidden)"); await pb.waitForSelector("#carte-puissance:not(.hidden)");
    ok(!await pb.locator("#carte-bataille").count(), "interrupteur sur « aucun » : la tuile disparaît");
    await pb.click('#nav-bas [data-ecran="amis"]'); ok(await pb.locator("#jeu-bataille-table-btn").count() === 0, "et la bataille n'est plus proposée entre amis");
    const pw = await telephone("Visiteur2"); await pw.goto(`${BASE}/?bataille=${T}`); await pw.waitForSelector("#ecran-bataille:not(.hidden)"); ok(await attendre(async () => /Alice t'invite à sa table|Cette table est complète/.test(await pw.locator("#ecran-bataille").innerText())), "fermé, le lien d'une table reste lisible par un visiteur");
    await outil("interrupteurs");
    const l = (await db()).evenements.filter(e => e.type === "minijeu" && e.donnees && e.donnees.jeu === "bataille"), a = new Set(l.map(e => e.donnees.action)), pf = l.find(e => e.donnees.action === "partie_finie");
    ok(["ouverture", "salon_cree", "salon_rejoint", "partie_finie"].every(x => a.has(x)) && pf && pf.donnees.joueurs >= 2 && [32, 52].includes(pf.donnees.cartes) && typeof pf.donnees.gagne === "boolean" && !("pseudo" in pf.donnees), "traces « minijeu » envoyées, sans pseudo ni carte", [...a]);
    ok(!erreurs.length, "aucune erreur JavaScript", erreurs.slice(0, 5));
  } catch (e) { console.error(e); echecs++; }
  await browser.close(); srv.kill(); console.log(echecs ? `\n${echecs} échec(s)` : "\nTous les tests passent"); process.exit(echecs ? 1 : 0);
})();
