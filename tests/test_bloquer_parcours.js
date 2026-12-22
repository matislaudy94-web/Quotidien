// Tests de bout en bout de « Signaler ou bloquer un joueur » (Playwright, émulation iPhone) : depuis la salle d'attente,
// pendant la partie et depuis la liste d'amis ; effets du blocage (messages, réactions, amitié, invitations, salons de
// celui qui bloque), déblocage, lecture des signalements dans admin.html, petit écran.
// Lancer : node tests/test_bloquer_parcours.js
const { chromium, devices } = require("playwright");
const { spawn } = require("child_process");
const path = require("path");
const PORT = 8791, BASE = `http://localhost:${PORT}`;
const CAPT = process.env.CAPTURES || path.join(__dirname, "..", "captures_tests");
let echecs = 0;
const ok = (c, m) => { console.log((c ? "  OK   " : "  ÉCHEC ") + m); if (!c) echecs++; };
const db = async () => (await fetch(BASE + "/__test/db")).json();
const rpc = async (nom, params) => (await fetch(`${BASE}/rest/v1/rpc/${nom}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) })).json();
const texte = (page, id = "ecran-chevaux") => page.locator("#" + id).innerText();
const attendre = (page, re, id = "ecran-chevaux", timeout = 9000) => page.waitForFunction(([i, s, f]) => new RegExp(s, f).test(document.getElementById(i).innerText), [id, re.source, re.flags], { timeout });
const bouton = (page, nom) => page.locator("#dlg-joueur button", { hasText: nom }).first();
const options = (page, pseudo) => page.locator(`[data-options][data-pseudo="${pseudo}"]`).first();
const dire = async (page, t) => { await page.fill("#ch-tchat-champ", t); await page.press("#ch-tchat-champ", "Enter"); await page.waitForFunction(() => document.getElementById("ch-tchat-champ").value === ""); };
const lisible = (page, re) => page.waitForFunction(([s, f]) => new RegExp(s, f).test(document.getElementById("ch-tchat-liste").innerText), [re.source, re.flags], { timeout: 9000 });

(async () => {
  const srv = spawn("node", [path.join(__dirname, "serveur_test.js")], { env: { ...process.env, PORT: String(PORT) }, stdio: "inherit" });
  await new Promise(r => setTimeout(r, 800));
  const browser = await chromium.launch(), erreurs = [];
  const nouveau = async (options = devices["iPhone 13"]) => {
    const page = await (await browser.newContext(options)).newPage();
    page.on("pageerror", e => erreurs.push(String(e)));
    page.on("console", m => { if (m.type() === "error" && !/401/.test(m.text())) erreurs.push(m.text()); });
    return page;
  };
  const entrer = async (code, pseudo, o) => { const p = await nouveau(o); await p.goto(`${BASE}/?chevaux=${code}`); await p.fill("#ch-champ-pseudo", pseudo); await p.click("#ch-form-rejoindre button"); await p.waitForSelector("#ch-attente"); return p; };
  require("fs").mkdirSync(CAPT, { recursive: true });
  try {
    // Alice est l'hôte ; Bob, Chloé et Max la rejoignent par le lien du salon.
    const { code: PORTE } = await rpc("c_creer", { p_joueur: "porte-dentree", p_pseudo: "Porte", p_nom: "" });
    const pa = await entrer(PORTE, "Alice"); await pa.click("#ch-retour"); await pa.waitForSelector("#ch-creer"); await pa.click("#ch-creer");
    await pa.fill("#ch-champ-pseudo", "Alice"); await pa.click("#ch-form-salon button[type=submit]"); await pa.waitForSelector("#ch-lancer");
    const CODE = (await pa.locator("#ch-code").innerText()).trim();
    const pb = await entrer(CODE, "Bob"), pc = await entrer(CODE, "Chloé"), pm = await entrer(CODE, "Max", { ...devices["iPhone SE"], viewport: { width: 320, height: 568 } });
    await attendre(pa, /4\/4 joueurs/);

    console.log("1. Salle d'attente : un bouton par joueur");
    ok((await pa.locator("#ch-attente [data-options]").count()) === 3 && (await options(pa, "Alice").count()) === 0, "un bouton « ⋯ » à côté de chaque autre joueur, pas à côté de soi");
    ok((await options(pa, "Max").getAttribute("aria-label")) === "Signaler ou bloquer Max", "le bouton a un nom lisible par un lecteur d'écran");
    const taille = await options(pa, "Max").boundingBox(); ok(taille.width >= 44 && taille.height >= 44, "il est assez grand pour le doigt (44 px)");
    ok(await pm.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "écran de 320 px : rien ne dépasse en largeur");
    await pm.screenshot({ path: path.join(CAPT, "bloquer_0_petit_ecran.png"), fullPage: true });
    await dire(pm, "vous êtes nuls bande de cons"); await dire(pb, "bonjour à tous"); await lisible(pa, /nuls/); await lisible(pa, /bonjour/); await lisible(pb, /nuls/);
    await options(pa, "Max").click();
    ok(await bouton(pa, "Bloquer").isVisible() && await bouton(pa, "Signaler").isVisible() && !(await pa.locator("#dlg-joueur").innerText()).includes("Retirer"), "le menu propose « Bloquer » et « Signaler »");
    await bouton(pa, "Annuler").click(); ok(await pa.locator("#dlg-joueur").isHidden() && (await db()).amis_blocages.length === 0, "« Annuler » ne fait rien");

    console.log("2. Un joueur qui n'est pas l'hôte bloque : il ne voit plus les messages");
    await options(pb, "Max").click(); await bouton(pb, "Bloquer").click();
    ok(/Bloquer Max \?/.test(await pb.locator("#dlg-joueur").innerText()) && (await db()).amis_blocages.length === 0, "une confirmation explique les effets avant de bloquer");
    await pb.screenshot({ path: path.join(CAPT, "bloquer_1_confirmation.png") });
    await bouton(pb, "Bloquer").click(); await attendre(pb, /Bloqué/);
    ok(!/nuls/.test(await pb.locator("#ch-tchat-liste").innerText()) && /bonjour/.test(await pb.locator("#ch-tchat-liste").innerText()), "les messages de Max disparaissent de la discussion de Bob, les autres restent");
    await pm.waitForTimeout(1100); await dire(pm, "toujours là"); await lisible(pa, /toujours là/); await pb.waitForTimeout(3000);
    ok(!/toujours là/.test(await pb.locator("#ch-tchat-liste").innerText()), "les nouveaux messages de Max arrivent chez Alice, pas chez Bob");
    ok(/4\/4 joueurs/.test(await texte(pm)) && !/bloqué/i.test(await texte(pm)), "Max reste dans le salon (Bob n'est pas l'hôte) et rien ne lui dit qu'il est bloqué");
    await options(pm, "Bob"); await pm.click('[data-ami="Bob"]'); await pm.waitForTimeout(500);
    ok(!(await db()).amis_liens.length, "Max ne peut pas demander Bob en ami");
    await options(pb, "Max").click(); ok(!(await pb.locator("#dlg-joueur button", { hasText: "Bloquer" }).count()) && /Joueurs bloqués/.test(await pb.locator("#dlg-joueur").innerText()), "déjà bloqué : le menu dit où débloquer");
    await bouton(pb, "Annuler").click();

    console.log("3. Pendant la partie : signaler, et bloquer en même temps");
    await pa.click("#ch-lancer"); await pa.waitForSelector("#ch-plateau"); await pb.waitForSelector("#ch-plateau"); await pm.waitForSelector("#ch-plateau");
    await rpc("c_reagir", { p_code: CODE, p_joueur: (await db()).chevaux_membres.find(m => m.pseudo === "Max").joueur, p_reaction: 1 });
    await pc.waitForSelector(".ch-bulle", { timeout: 6000 }); await pb.waitForTimeout(1200);
    ok((await pb.locator(".ch-bulle").count()) === 0, "la réaction de Max s'affiche chez Chloé, pas chez Bob qui l'a bloqué");
    await pa.click("#ch-signaler");
    ok((await pa.locator("#dlg-joueur .btn").allInnerTexts()).join("|") === "Bob|Chloé|Max|Annuler", "« Signaler ou bloquer un joueur » sous la discussion : on choisit qui");
    await bouton(pa, "Max").click(); await bouton(pa, "Signaler").click();
    ok(await pa.locator("#joueur-aussi").isChecked() && (await pa.locator("#dlg-joueur .btn").allInnerTexts()).join("|") === "Insultes ou harcèlement|Pseudo choquant|Autre comportement gênant|Annuler", "3 motifs, et « Bloquer aussi » coché d'avance");
    await pa.screenshot({ path: path.join(CAPT, "bloquer_2_signaler.png") });
    // Chloé a déjà la fenêtre ouverte sur Max quand Alice le fait sortir du salon.
    await pc.click("#ch-signaler"); await bouton(pc, "Max").click(); await bouton(pc, "Signaler").click(); await pc.uncheck("#joueur-aussi");
    await bouton(pa, "Insultes").click(); await attendre(pa, /Ton signalement est envoyé[^]*Max est maintenant bloqué/, "joueur-corps");
    await bouton(pa, "Fermer").click();
    let z = await db();
    ok(z.signalements.length === 1 && z.signalements[0].pseudo === "Max" && z.signalements[0].de_pseudo === "Alice" && z.signalements[0].messages.length === 2 && /\*{4}/.test(z.signalements[0].messages[0]), "le signalement garde le motif et les messages de Max, insultes masquées");
    ok(!z.chevaux_membres.some(m => m.salon === CODE && m.pseudo === "Max"), "Alice est l'hôte : Max sort du salon");
    await pm.waitForSelector("#ch-form-rejoindre", { timeout: 9000 });
    await pm.fill("#ch-champ-pseudo", "Maxou"); await pm.click("#ch-form-rejoindre button"); await attendre(pm, /Tu ne peux pas rejoindre ce salon/);
    ok(true, "Max est ramené à l'entrée du salon et ne peut plus y revenir, même avec un autre pseudo");
    await attendre(pa, /pilote auto/); ok(await pa.locator("#ch-plateau").isVisible(), "la partie continue : le serveur joue à la place de Max");
    // L'auteur d'un message parti du salon reste signalable.
    await bouton(pc, "Pseudo").click(); await attendre(pc, /envoyé/, "joueur-corps"); await bouton(pc, "Fermer").click();
    z = await db();
    ok(z.signalements.length === 2 && z.signalements[1].motif === "pseudo" && z.signalements[1].messages.length === 2 && !z.amis_blocages.some(b => b.qui === z.signalements[1].de), "Max sort du salon pendant que Chloé a la fenêtre ouverte : son signalement part quand même (par ses messages), sans le bloquer");
    await pc.click("#ch-signaler"); await bouton(pc, "Max").click(); await bouton(pc, "Signaler").click(); await pc.uncheck("#joueur-aussi"); await bouton(pc, "Autre").click(); await attendre(pc, /déjà signalé/, "joueur-corps"); await bouton(pc, "Fermer").click();
    ok((await db()).signalements.length === 2, "un second signalement du même joueur le même jour n'est pas compté deux fois");

    console.log("4. Depuis la liste d'amis : retirer, bloquer, débloquer");
    const jA = z.chevaux_membres.find(m => m.salon === CODE && m.pseudo === "Alice").joueur, jC = z.chevaux_membres.find(m => m.pseudo === "Chloé").joueur, code = (j) => z.amis_profils.find(p => p.joueur === j).code;
    const amis = async () => { await rpc("am_ajouter", { p_joueur: jC, p_code: code(jA) }); await rpc("am_ajouter", { p_joueur: jA, p_code: code(jC) }); };
    await amis(); await pa.goto(`${BASE}/?ami=${code(jC)}`); await attendre(pa, /sur 1 ami/, "ecran-amis");
    await pa.screenshot({ path: path.join(CAPT, "bloquer_3_amis.png"), fullPage: true });
    ok(/Joueurs bloqués\s*Max\s*Débloquer/.test(await texte(pa, "ecran-amis")), "« Mes amis » montre les joueurs bloqués");
    await options(pa, "Chloé").click(); await bouton(pa, "Retirer").click(); await attendre(pa, /Pas encore d'ami/, "ecran-amis");
    ok(!(await db()).amis_liens.length && !(await db()).amis_blocages.some(b => b.pseudo === "Chloé"), "« Retirer de mes amis » est passé dans le menu : retirer ne bloque pas");
    await amis(); await attendre(pa, /sur 1 ami/, "ecran-amis"); await options(pa, "Chloé").click(); await bouton(pa, "Bloquer").click(); await bouton(pa, "Bloquer").click();
    await attendre(pa, /Joueurs bloqués\s*Chloé/, "ecran-amis"); ok(/Pas encore d'ami/.test(await texte(pa, "ecran-amis")) && !(await db()).amis_liens.length, "bloquer un ami le retire de la liste");
    ok((await rpc("am_ajouter", { p_joueur: jC, p_code: code(jA) })).raison === "refuse", "Chloé ne peut plus demander Alice en ami");
    await pa.fill("#amis-champ-code", code(jC)); await pa.click("#amis-form-code button[type=submit]"); await attendre(pa, /débloque-le d'abord/, "ecran-amis");
    ok(true, "Alice qui l'ajoute elle-même est invitée à débloquer d'abord");
    await pa.click('[aria-label="Débloquer Chloé"]'); await pa.waitForSelector('[aria-label="Débloquer Chloé"]', { state: "detached" });
    ok((await rpc("am_ajouter", { p_joueur: jC, p_code: code(jA) })).ok === true, "débloquée, Chloé peut de nouveau demander");
    await pa.waitForSelector("[data-refuser]"); ok((await options(pa, "Chloé").count()) === 1, "une demande d'ami reçue a aussi le bouton « ⋯ »");

    await pa.setViewportSize({ width: 320, height: 640 }); const nomL = await pa.locator("li", { has: pa.locator("[data-refuser]") }).locator(".nom").boundingBox();
    ok(nomL.width >= 72 && await pa.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "écran de 320 px : le pseudo de la demande reste lisible à côté des trois boutons");
    await pa.screenshot({ path: path.join(CAPT, "bloquer_5_demande_320.png") });

    console.log("5. Tableau de bord");
    const adm = await nouveau({ viewport: { width: 1280, height: 900 } });
    await adm.goto(`${BASE}/admin.html`); await adm.fill("#code", "code-test"); await adm.click("#form-connexion button"); await adm.waitForSelector("[data-traite]");
    const tab = await adm.locator("#tab-signalements").innerText();
    ok(/Max/.test(tab) && /Insultes ou harcèlement/.test(tab) && /2 joueurs en tout/.test(tab) && /toujours là/.test(tab), "les signalements sont lisibles : pseudo, motif, nombre de joueurs, messages");
    ok(!(z.signalements.some(s => tab.includes(s.cible) || tab.includes(s.de))), "aucun identifiant d'appareil n'y figure");
    await adm.locator("#tab-signalements").screenshot({ path: path.join(CAPT, "bloquer_4_admin.png") });
    await adm.locator("[data-traite]").first().click(); await adm.waitForFunction(() => /Rouvrir/.test(document.getElementById("tab-signalements").innerText));
    ok((await db()).signalements.filter(s => s.traite_le).length === 1 && /Traité/.test(await adm.locator("[data-traite]").first().innerText()), "« Traité » classe le signalement en bas du tableau");
    ok(erreurs.length === 0, "aucune erreur JavaScript " + erreurs.join(" | "));
  } catch (e) { console.error(e); if (erreurs.length) console.error("Erreurs JavaScript :", erreurs); echecs++; }
  finally {
    await browser.close(); srv.kill();
    console.log(echecs ? `${echecs} échec(s)` : "Signaler et bloquer : tous les tests passent.");
    process.exit(echecs ? 1 : 0);
  }
})();
