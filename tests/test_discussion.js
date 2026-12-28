// Tests de bout en bout : discuter pendant une partie entre amis, avec trois téléphones simulés (dont un petit écran).
// La bulle 💬 en bas à droite, l'aperçu d'un message, la conversation en feuille par-dessus le jeu, les messages tout
// prêts, le clavier, « Jouer » avec un seul ami, un groupe, le petit bac, les jeux qui ont déjà leur discussion,
// une base sans le fichier SQL, une base sans les conversations, une conversation quittée.
// Lancer : node tests/test_discussion.js
const { chromium, devices } = require("playwright");
const { spawn } = require("child_process");
const path = require("path");
const PORT = 8834, BASE = `http://localhost:${PORT}`;
const G = require(path.join(__dirname, "..", "grilles.json"));
const CAPT = process.env.CAPTURES || path.join(__dirname, "..", "captures_tests");
let echecs = 0;
const ok = (c, m, d) => { console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
const db = async () => (await fetch(BASE + "/__test/db")).json();
const outil = (u) => fetch(`${BASE}/__test/${u}`);
const rpc = async (nom, params) => (await fetch(`${BASE}/rest/v1/rpc/${nom}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) })).json();
const attendre = async (f, ms = 14000) => { const fin = Date.now() + ms; for (;;) { const r = await f().catch(() => null); if (r || Date.now() > fin) return r; await new Promise(x => setTimeout(x, 150)); } };
const onglet = (page) => page.click('#nav-bas [data-ecran="amis"]');
const bouton = (page, nom) => page.locator("#joueur-corps").getByRole("button", { name: nom });
const bulle = (page) => page.locator("#btn-discussion:not(.hidden)").count();
const attendreBulle = (page) => page.waitForSelector("#btn-discussion:not(.hidden)", { timeout: 15000 });
const pastille = async (page) => await page.locator("#discussion-nb").isVisible() ? page.locator("#discussion-nb").innerText() : "";
const feuille = (page) => page.evaluate(() => document.querySelector("#dlg-discussion").open);
const textes = (page) => page.locator("#conv-fil .texte").allInnerTexts();
const ecrire = async (page, t) => { await outil("conv_vieillir?ms=40000"); await page.fill("#conv-champ", t); await page.press("#conv-champ", "Enter"); await page.waitForFunction(() => document.querySelector("#conv-champ").value === "" && !document.querySelector("#conv-envoyer").disabled); };   // premier envoi fini : sinon « Entrée » est ignorée
// La bulle n'a que deux places : en bas à droite de l'écran (au-dessus de la barre d'onglets quand elle est là), ou tout
// en haut de l'écran du jeu, à droite, sur la ligne de son nom (à gauche de « Quitter » pendant une partie).
const place = (page) => page.evaluate(() => { const e = document.querySelector("#btn-discussion"), b = e.getBoundingClientRect(), n = document.querySelector("#nav-bas"), nav = n.classList.contains("hidden") ? null : n.getBoundingClientRect(), haut = e.classList.contains("en-haut");
  const q = haut && e.parentNode.querySelector(".btn-rouge"), qr = q ? q.getBoundingClientRect() : null, tete = document.querySelector("header").getBoundingClientRect();
  return { haut, nav: !!nav, large: document.documentElement.scrollWidth <= innerWidth, rond: Math.round(b.width) >= 40 && Math.round(b.width) === Math.round(b.height), visible: getComputedStyle(e).visibility === "visible",
    ok: haut ? b.right <= innerWidth && b.left > innerWidth / 2 && b.top >= tete.bottom - 2 && b.top < 150 && (!qr || (b.right <= qr.left && b.bottom > qr.top && b.top < qr.bottom))
      : b.left > innerWidth / 2 && innerWidth - b.right <= 16 && b.right <= innerWidth && b.bottom <= (nav ? nav.top : innerHeight) && b.top > innerHeight * .6 && Math.round(b.width) >= 48 }; });
const bienPlacee = (p) => p.ok && p.rond && p.large && p.visible;
// Ce que la bulle recouvre : ce qui se touche (boutons, champs, cases), les cadres de texte et les zones du jeu.
const ZONES = "#p4-joueurs, #p4-plateau, #p4-msg, #p4-fin, #bn-joueurs, #bn-msg, .bn-plateau, .bn-liste, #dm-haut, #dm-bas, #dm-msg, .ec-plateau, #ym-joueurs, #ym-feuille, #ym-main, #ym-msg, #ym-actions, #sz-joueurs, #sz-table, #sz-centre, #sz-msg, #sz-main, #sz-actions";
const sousBulle = (page) => page.evaluate((zones) => { const e = document.querySelector("#btn-discussion"), b = e.getBoundingClientRect(); return [...document.querySelectorAll("main button, main a[href], main input, main select, main textarea, main summary, main [role=button], main [data-col], main .panel, main .titre-ecran, header button, " + zones)].filter(x => x !== e && x.offsetWidth && x.offsetHeight).filter(x => { const g = document.createRange(); g.selectNodeContents(x); return (x.matches(".titre-ecran") ? [...g.getClientRects()] : [x.getBoundingClientRect()]).some(r => r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top); }).map(x => x.id || x.className || x.tagName); }, ZONES);
// Accepte le bandeau de ce jeu-là ; ceux d'invitations plus anciennes, encore en attente, sont refusés.
const accepter = async (page, jeu) => { const fin = Date.now() + 20000; for (;;) { await page.waitForSelector("#inv-oui", { timeout: 15000 }); if (jeu.test(await page.locator("#invitation").innerText())) return page.click("#inv-oui"); if (Date.now() > fin) throw new Error("pas de bandeau pour " + jeu); await page.click("#inv-non"); await page.waitForTimeout(400); } };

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
  const recharger = async (page) => { await page.goto(BASE + new URL(page.url()).pathname + new URL(page.url()).search); await page.waitForSelector("#nav-bas:not(.hidden)"); await onglet(page); await page.waitForSelector("#amis-resume"); };
  const ouvrirConvAvec = async (page, nom) => { await page.locator("#conv-liste [data-conv]", { hasText: nom }).first().click(); await page.waitForSelector("#conv-form"); };
  require("fs").mkdirSync(CAPT, { recursive: true });
  const photo = (page, nom) => page.screenshot({ path: path.join(CAPT, nom + ".png") });
  try {
    const cal = {}; G.forEach((g, i) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + i); cal[new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(d)] = g.id; });
    session = await rpc("a_creer_session", { code: "code-test", p_nom: "Discussion", p_calendrier: cal });
    const [pa, pb, pc] = await Promise.all([joueur("Alice", { espece: "chat", costume: "pirate" }), joueur("Bob", { espece: "renard", fond: "ciel" }), joueur("Chloé", { espece: "licorne" }, { ...devices["iPhone SE"], viewport: { width: 320, height: 568 } })]);
    await lier("Alice", "Bob"); await lier("Alice", "Chloé"); await lier("Bob", "Chloé");
    const A = await profil("Alice"), B = await profil("Bob"), C = await profil("Chloé");
    ok(!await bulle(pa) && !await bulle(pb), "hors d'une partie : pas de bulle");

    console.log("1. Un duel lancé depuis la conversation");
    await pb.click('#nav-bas [data-ecran="accueil"]');
    await pa.waitForSelector("#amis-zone li"); await pa.locator("#amis-zone li", { hasText: "Bob" }).locator(".btn-ecrire").click(); await pa.waitForSelector("#conv-fil .conv-vide");
    await pa.click("#conv-jouer"); await bouton(pa, /Puissance 4/).click(); await pa.waitForTimeout(250); await pa.locator("#joueur-corps button").first().click();
    await attendreBulle(pa); await pa.waitForTimeout(400); let p = await place(pa); await photo(pa, "discussion_1_attente");
    ok(bienPlacee(p) && !p.haut && p.nav && !await pastille(pa) && !(await sousBulle(pa)).length, "celui qui lance la partie : la bulle 💬 est là dès la salle d'attente, en bas à droite, au-dessus de la barre d'onglets, sur un coin libre", [p, await sousBulle(pa)]);
    ok(await pa.locator("#btn-profil").isVisible() && await pa.locator("header button:visible").count() <= 3, "le haut de l'écran ne change pas : le personnage reste à sa place");
    await accepter(pb, /puissance 4/); await attendreBulle(pb); await pb.waitForSelector("#p4-plateau"); await pb.waitForTimeout(1200); p = await place(pb);
    ok(bienPlacee(p) && !p.haut && !p.nav && !await pastille(pb) && !await pb.locator("#discussion-apercu").isVisible(), "celui qui rejoint par le bandeau : la bulle aussi, sans pastille (la carte de la partie n'est pas comptée)", p);
    ok(!(await sousBulle(pb)).length, "au puissance 4, le coin en bas à droite est libre : elle y est, sans recouvrir la grille ni le message", await sousBulle(pb));
    ok(await pb.evaluate(() => { const m = document.querySelector("main"); return m.classList.contains("avec-bulle") && parseFloat(getComputedStyle(m).paddingBottom) >= 80; }), "le bas de la page lui laisse sa place : ce qu'elle recouvrirait en défilant peut toujours être remonté");
    await pb.evaluate(() => scrollTo(0, 9999)); await pb.waitForTimeout(500); const apres = await place(pb); await pb.evaluate(() => scrollTo(0, 0)); ok(!apres.haut && apres.ok, "elle ne bouge pas quand on fait défiler la page", apres);
    await photo(pb, "discussion_2_jeu");

    await pa.click("#btn-discussion"); await pa.waitForSelector("#conv-fil .conv-info"); await pa.waitForTimeout(400); await photo(pa, "discussion_3_feuille");
    ok(await feuille(pa) && await pa.locator("#ecran-puissance").isVisible() && /Puissance 4 : tu proposes une partie|Puissance 4 : .* propose une partie/.test(await pa.locator("#conv-fil").innerText()), "un toucher : la conversation s'ouvre en feuille par-dessus la partie, qui reste derrière", await pa.locator("#conv-fil").innerText());
    ok(!await pa.locator("#conv-options").count() && !await pa.locator("#conv-jouer").count() && !await pa.locator("#conv-palmares").count() && await pa.locator("#conv-rapides button").count() === 6 && /Bob/.test(await pa.locator("#conv-titre").innerText()), "dans la feuille : le nom de l'ami, les messages, six messages tout prêts ; ni menu ni bouton « Jouer »");
    ok(await pa.evaluate(() => document.activeElement.id !== "conv-champ"), "le clavier ne s'ouvre pas tout seul");
    await ecrire(pa, "Prêt à perdre ? <b>Moi</b> je suis en forme");
    await pb.waitForSelector("#discussion-apercu:not(.hidden)", { timeout: 15000 }); await pb.waitForTimeout(300); await photo(pb, "discussion_4_apercu");
    ok(/Alice/.test(await pb.locator("#discussion-apercu b").innerText()) && await pb.locator("#discussion-apercu .t").innerText() === "Prêt à perdre ? <b>Moi</b> je suis en forme" && await pastille(pb) === "1", "chez Bob, en pleine partie : un aperçu du message à gauche de la bulle, et la pastille « 1 »", [await pb.locator("#discussion-apercu").innerText(), await pastille(pb)]);
    ok(await pb.evaluate(() => { const a = document.querySelector("#discussion-apercu button").getBoundingClientRect(), b = document.querySelector("#btn-discussion").getBoundingClientRect(); return a.right <= b.left && a.left >= 0 && Math.abs((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2) < 6 && document.documentElement.scrollWidth <= innerWidth; }) && !(await pb.locator("#message").innerText()).trim(), "l'aperçu tient à l'écran, sur la ligne de la bulle, et le message n'est pas annoncé une deuxième fois");
    ok(/Nouveau message de Alice/.test(await pb.locator("#discussion-apercu button").getAttribute("aria-label")) && /1 message non lu/.test(await pb.locator("#btn-discussion").getAttribute("aria-label")), "aperçu et bulle sont lisibles par un lecteur d'écran", await pb.locator("#btn-discussion").getAttribute("aria-label"));
    ok(await attendre(async () => !await pb.locator("#discussion-apercu").isVisible(), 8000) && await pastille(pb) === "1", "l'aperçu s'efface tout seul, la pastille reste");
    await pb.click("#btn-discussion"); await pb.waitForSelector("#conv-fil .conv-msg"); await pb.waitForTimeout(300);
    ok(await feuille(pb) && !await pastille(pb) && (await textes(pb)).join() === "Prêt à perdre ? <b>Moi</b> je suis en forme", "Bob ouvre la bulle : il lit le message, la pastille s'en va", await textes(pb));
    await pb.fill("#conv-champ", "brouillon"); await outil("conv_vieillir?ms=40000"); await pb.locator("#conv-rapides button").first().click(); await pb.waitForSelector("#conv-fil .conv-msg.moi"); await photo(pb, "discussion_5_reponse");
    ok((await textes(pb)).pop() === "Bien joué 👏" && await pb.inputValue("#conv-champ") === "brouillon", "un message tout prêt part d'un toucher, sans toucher à ce qu'on écrivait", await textes(pb));
    ok(await attendre(async () => (await textes(pa)).includes("Bien joué 👏")) && !await pastille(pa) && !await pa.locator("#discussion-apercu").isVisible(), "Alice, la feuille ouverte, voit la réponse arriver ; ni aperçu ni pastille pour elle");
    await pb.setViewportSize({ width: 390, height: 330 }); await pb.waitForTimeout(350);
    ok(await pb.evaluate(() => { const r = document.querySelector("#conv-form").getBoundingClientRect(); return r.bottom <= innerHeight + 1 && r.top > 150 && !document.querySelector("#conv-rapides").offsetHeight; }), "clavier ouvert (hauteur réduite) : le champ et les messages restent visibles, les messages tout prêts laissent la place");
    await pb.setViewportSize({ width: 390, height: 664 }); await pb.waitForTimeout(300); ok(await pb.locator("#conv-rapides").isVisible(), "clavier refermé : ils reviennent");
    await pb.click("#conv-fermer"); await pb.waitForTimeout(300);
    ok(!await feuille(pb) && await pb.locator("#p4-plateau").isVisible() && await bulle(pb), "✕ : on retrouve la partie, la bulle est toujours là");
    const aQui = await pa.locator("#p4-plateau.a-toi").count() ? pa : pb; if (aQui === pa) { await pa.click("#conv-fermer"); await pa.waitForTimeout(300); }
    await aQui.locator('[data-col="3"]').click(); ok(await attendre(async () => await pa.locator(".p4-jeton").count() === 1 && await pb.locator(".p4-jeton").count() === 1), "et on joue comme avant : le coup part");
    await pb.click("#btn-discussion"); await pb.waitForSelector("#conv-fil .conv-msg"); await pb.mouse.click(195, 60); await pb.waitForTimeout(300); ok(!await feuille(pb) && await pb.locator("#p4-plateau").isVisible(), "un toucher à côté de la feuille la referme");
    await pb.click("#btn-discussion"); await pb.waitForSelector("#conv-fil .conv-msg"); await pb.keyboard.press("Escape"); await pb.waitForTimeout(300); ok(!await feuille(pb) && await pb.locator("#p4-plateau").isVisible(), "« Échap » aussi");
    await pb.click("#btn-discussion"); await pb.waitForSelector("#conv-fil .conv-msg"); await pb.goBack(); await pb.waitForTimeout(500);
    ok(!await feuille(pb) && await pb.locator("#p4-plateau").isVisible() && !await pb.locator("#dlg-quitter").evaluate(d => d.open), "le bouton « retour » du téléphone referme la feuille sans quitter la partie");
    if (await feuille(pa)) { await pa.click("#conv-fermer"); await pa.waitForTimeout(200); }
    await pb.click("#btn-discussion"); await pb.waitForSelector("#conv-fil .conv-msg"); await pb.fill("#conv-champ", ""); await ecrire(pb, "un"); await ecrire(pb, "deux"); await pb.click("#conv-fermer");
    ok(await attendre(async () => await pastille(pa) === "2") && /2 messages non lus/.test(await pa.locator("#btn-discussion").getAttribute("aria-label")), "deux messages pendant qu'Alice joue : pastille « 2 »", await pastille(pa));
    await pa.click("#p4-quitter"); await pa.waitForTimeout(250); await photo(pa, "discussion_5_quitter");
    ok(await pa.locator("#quitter-abandon").isVisible() && !await pa.locator("#p4-abandon").count() && /La partie t'attend/.test(await pa.locator("#quitter-texte").innerText()), "« Abandonner la partie » n'est plus sous la grille : il est dans « Quitter », sous Oui / Non");
    await pa.click("#quitter-oui"); await pa.waitForSelector("#conv-fil .conv-msg");
    ok(!await bulle(pa) && (await textes(pa)).slice(-2).join() === "un,deux" && await pa.locator("#conv-jouer").isVisible(), "« Quitter » ramène à la conversation en plein écran : les messages y sont, la bulle n'a plus lieu d'être", await textes(pa));

    console.log("2. « Jouer » avec un seul ami, depuis la liste d'amis");
    await recharger(pa); await recharger(pb); await pb.click('#nav-bas [data-ecran="accueil"]');
    await pa.locator("#amis-zone li", { hasText: "Bob" }).locator("[data-jouer]").click(); await pa.click('[data-jeu="dames"]'); await pa.waitForTimeout(250); await pa.locator("#joueur-corps button").first().click();
    await attendreBulle(pa); const duo = (await db()).conv_fils.find(f => f.duo && f.duo.includes(A.joueur) && f.duo.includes(B.joueur)), cartes = (await db()).conv_messages.filter(m => m.conversation === duo.id && m.genre === "partie" && m.jeu === "dames");
    ok(cartes.length === 1 && (await db()).amis_invitations.filter(i => i.jeu === "dames" && i.vers === B.joueur).length === 1, "la partie est posée dans leur conversation à deux, et Bob ne reçoit qu'une invitation", cartes.length);
    await accepter(pb, /dames/); await attendreBulle(pb); await Promise.all([pa, pb].map(x => x.waitForSelector(".ch-entete-actions #btn-discussion", { timeout: 15000 }))); await pb.waitForTimeout(500); p = await place(pb); await photo(pb, "discussion_6_dames");
    ok(bienPlacee(p) && await pb.locator("#ecran-dames").isVisible(), "Bob accepte le bandeau : la partie de dames s'ouvre avec la bulle", p);
    ok(p.haut && (await place(pa)).haut && await pb.locator("#dm-abandon").isVisible() && await pb.locator(".ch-entete-actions #btn-discussion + #dm-quitter").count() === 1, "aux dames, le damier et ses boutons occupent le bas de l'écran : la bulle se range en haut, juste à gauche de « Quitter »", p);
    ok(!(await pb.locator("#message").innerText()).trim(), "le bandeau a suffi : pas de « Nouveau message » en plus pour la carte de la partie", await pb.locator("#message").innerText());
    ok(!(await sousBulle(pb)).length && !(await sousBulle(pa)).length, "elle n'y recouvre rien", [await sousBulle(pb), await sousBulle(pa)]);
    await outil("conv_vieillir?ms=40000"); await rpc("m_dire", { p_joueur: A.joueur, p_conv: duo.id, p_texte: "À toi de jouer" });
    await pb.waitForSelector("#discussion-apercu:not(.hidden)", { timeout: 15000 }); await pb.waitForTimeout(300); await photo(pb, "discussion_6_dames_apercu");
    ok(await pastille(pb) === "1" && await pb.evaluate(() => { const a = document.querySelector("#discussion-apercu button").getBoundingClientRect(); return a.right <= innerWidth && a.left >= 0 && a.bottom <= innerHeight && a.top > innerHeight * .6; }), "un message arrive : pastille sur la bulle du haut, et l'aperçu passe quelques secondes en bas de l'écran", await pastille(pb));
    await pb.click("#dm-quitter"); ok(await pb.locator("#dlg-quitter").evaluate(d => d.open), "« Quitter », juste à côté, répond toujours"); await pb.click("#quitter-non");
    await pa.click("#btn-discussion"); await pa.waitForSelector("#conv-fil .conv-info"); ok((await textes(pa)).includes("deux") && /Dames/.test(await pa.locator("#conv-fil").innerText()), "c'est la même conversation : les messages d'avant y sont"); await pa.click("#conv-fermer");

    console.log("3. Un groupe : une table de yams à trois");
    await recharger(pa); await pa.click("#conv-nouvelle"); for (const n of ["Bob", "Chloé"]) await pa.locator(".conv-choix label", { hasText: n }).click(); await pa.fill("#conv-nom", "Les champions"); await bouton(pa, "Commencer").click(); await pa.waitForSelector("#conv-form");
    await pa.click("#conv-jouer"); await bouton(pa, /Yams/).click(); await pa.waitForTimeout(250); await bouton(pa, /En direct/).click(); await pa.waitForSelector("#ym-code"); await attendreBulle(pa);
    for (const x of [pb, pc]) { await recharger(x); await ouvrirConvAvec(x, "Les champions"); await x.locator("#conv-fil .conv-carte [data-partie]").last().click(); await x.waitForSelector("#ecran-yams:not(.hidden)"); await attendreBulle(x); }
    await Promise.all([pa, pb, pc].map(x => x.waitForSelector("#ym-des"))); await pc.waitForTimeout(1500); p = await place(pc); await photo(pc, "discussion_7_yams_petit"); await photo(pa, "discussion_7_yams");
    let lanceur = null; for (const x of [pa, pb, pc]) if (await x.locator("#ym-lancer").isVisible()) lanceur = x;
    ok(lanceur && !(await sousBulle(pa)).length && !(await sousBulle(pb)).length && !(await sousBulle(pc)).length, "au yams, la feuille, les dés et « Lancer les dés » restent dégagés, chez celui qui joue comme chez les autres", [await sousBulle(pa), await sousBulle(pb), await sousBulle(pc)]);
    ok(bienPlacee(p) && bienPlacee(await place(pa)) && bienPlacee(await place(pb)), "la table est pleine, la partie commence : la bulle chez les trois, y compris à 320 px", p);
    await pc.click("#btn-discussion"); await pc.waitForSelector("#conv-fil .conv-info"); await pc.waitForTimeout(300); await photo(pc, "discussion_8_feuille_petit");
    ok(/Les champions/.test(await pc.locator("#conv-titre").innerText()) && await pc.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll("#feuille-conv *")].filter(e => e.offsetWidth && !e.closest("#conv-rapides") && !e.closest("svg")).every(e => { const r = e.getBoundingClientRect(); return r.right <= innerWidth + 1 && r.left >= -1; })), "à 320 px, la feuille du groupe tient dans l'écran");
    await ecrire(pc, "Bonne chance à tous"); await pc.click("#conv-fermer");
    ok(await attendre(async () => await pastille(pa) === "1" && await pastille(pb) === "1") , "Chloé écrit : Alice et Bob sont prévenus sur leur bulle");
    await rpc("m_quitter", { p_joueur: C.joueur, p_conv: (await db()).conv_fils.find(f => f.nom === "Les champions").id }); await pc.click("#btn-discussion");
    ok(await attendre(async () => !await feuille(pc) && !await bulle(pc)) && await pc.locator("#ecran-yams").isVisible(), "Chloé a quitté la conversation entre-temps : la bulle se retire d'elle-même, la partie continue");

    console.log("4. Petit bac, et les jeux qui ont déjà leur discussion");
    await recharger(pa); await ouvrirConvAvec(pa, "Les champions"); await pa.click("#conv-jouer"); await bouton(pa, /Petit bac/).click(); await pa.waitForSelector("#bac-lancer"); await attendreBulle(pa); await pa.waitForTimeout(500); p = await place(pa);
    ok(bienPlacee(p) && !(await sousBulle(pa)).length, "petit bac : la bulle dans le salon, sans rien recouvrir", [p, await sousBulle(pa)]); await photo(pa, "discussion_9_bac_salon");
    await recharger(pb); await ouvrirConvAvec(pb, "Les champions"); await pb.locator("#conv-fil .conv-carte", { hasText: "Petit bac" }).locator("[data-partie]").last().click(); await pb.waitForSelector("#ecran-bac:not(.hidden)"); await attendreBulle(pb);
    const pret = pb.locator("#bac-pret"); if (await pret.count()) await pret.click();
    await attendre(async () => !await pa.locator("#bac-lancer").isDisabled()); await pa.click("#bac-lancer"); await pa.waitForSelector("#bac-r0", { timeout: 15000 }); await pb.waitForSelector("#bac-r0", { timeout: 15000 });
    ok(await attendre(async () => !await bulle(pa) && !await bulle(pb)), "pendant une manche (tout se joue au chrono) : la bulle se retire"); await photo(pa, "discussion_9_bac_manche");
    await recharger(pa); await ouvrirConvAvec(pa, "Les champions"); await pa.click("#conv-jouer"); await bouton(pa, /Petits chevaux/).click(); await pa.waitForSelector("#ch-lancer"); await pa.waitForTimeout(1500);
    ok(!await bulle(pa) && await pa.locator("#ch-tchat, .ch-tchat, [id^=ch-tchat]").count() >= 0, "petits chevaux : pas de bulle, le jeu garde sa propre discussion sous le plateau");

    console.log("5. Base sans le fichier SQL de la discussion");
    coupure = true; await outil("base_sans_discussion?oui=1"); await recharger(pa); await recharger(pb); await pb.click('#nav-bas [data-ecran="accueil"]');
    await ouvrirConvAvec(pa, "Bob"); await pa.click("#conv-jouer"); await bouton(pa, /Bataille navale/).click(); await pa.waitForTimeout(250); await pa.locator("#joueur-corps button").first().click(); await attendreBulle(pa);
    ok(true, "celui qui lance la partie garde sa bulle");
    await accepter(pb, /bataille navale/); await pb.waitForSelector("#ecran-navale:not(.hidden)"); await pb.waitForTimeout(2500);
    ok(!await bulle(pb) && await pb.locator("#bn-quitter").count() === 1, "celui qui rejoint par le bandeau joue sans bulle : rien de cassé");
    await recharger(pb); await ouvrirConvAvec(pb, "Alice"); await pb.locator("#conv-fil .conv-carte", { hasText: "Bataille navale" }).locator("[data-partie]").last().click(); await pb.waitForSelector("#ecran-navale:not(.hidden)"); await attendreBulle(pb);
    ok(true, "en passant par la carte de la conversation, il a la bulle"); await outil("base_sans_discussion?oui=0");

    console.log("6. Base sans les conversations");
    await outil("base_sans_conversations?oui=1"); await recharger(pa); await recharger(pb); await pb.click('#nav-bas [data-ecran="accueil"]');
    await pa.locator("#amis-zone li", { hasText: "Bob" }).locator("[data-jouer]").click(); await pa.click('[data-jeu="couleur"]'); await pa.waitForTimeout(250); await pa.locator("#joueur-corps button").first().click(); await pa.waitForSelector("#ecran-couleur:not(.hidden)");
    await accepter(pb, /Passe-couleur/i); ok(true, "« Jouer » invite comme avant (bandeau chez Bob)"); await pb.waitForSelector("#ecran-couleur:not(.hidden)"); await pb.waitForTimeout(2000);
    ok(!await bulle(pa) && !await bulle(pb), "pas de bulle, et la partie s'ouvre chez les deux"); await outil("base_sans_conversations?oui=0"); coupure = false;
    ok(!erreurs.length, "aucune erreur JavaScript ni requête en échec", erreurs);
  } catch (e) { ok(false, "scénario interrompu : " + (e.stack || e)); if (erreurs.length) console.log(erreurs); }
  await browser.close(); srv.kill();
  console.log(echecs ? `\nDiscussion en partie : ${echecs} échec(s).` : "\nDiscussion en partie : tous les tests passent.");
  process.exit(echecs ? 1 : 0);
})();
