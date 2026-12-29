// Tests de bout en bout : quitter une partie (« Tu veux vraiment quitter ? »), « Parties en cours » (reprendre, supprimer),
// abandon après 24 heures (node tests/test_quitter.js ; Playwright, Chromium en émulation iPhone).
const { chromium, devices } = require("playwright");
const { spawn } = require("child_process");
const path = require("path");
const PORT = 8803, BASE = `http://localhost:${PORT}`, CAPT = process.env.CAPTURES || path.join(__dirname, "..", "captures_tests");
let echecs = 0;
const ok = (c, m) => { console.log((c ? "  OK   " : "  ÉCHEC ") + m); if (!c) echecs++; };
const rpc = async (nom, params) => (await fetch(`${BASE}/rest/v1/rpc/${nom}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) })).json();
(async () => {
  require("fs").mkdirSync(CAPT, { recursive: true });
  const srv = spawn("node", [path.join(__dirname, "serveur_test.js")], { env: { ...process.env, PORT: String(PORT) }, stdio: "inherit" });
  await new Promise(r => setTimeout(r, 700));
  const nav = await chromium.launch(), erreurs = [];
  const nouveau = async () => { const c = await nav.newContext({ ...devices["iPhone SE"], locale: "fr-FR" }); const p = await c.newPage(); p.setDefaultTimeout(9000); p.on("pageerror", e => erreurs.push(e.message)); return p; };
  const visible = (p, s) => p.waitForSelector(s + ":not(.hidden)");
  const capt = (p, n) => p.screenshot({ path: path.join(CAPT, n) });
  const onglet = (p, n) => p.click(`#nav-bas [data-ecran="${n}"]`);
  // Vieillit de 25 heures toutes les parties gardées sur l'appareil.
  const vieillir = (p) => p.evaluate(() => { const v = Date.now() - 25 * 3600e3; Object.keys(localStorage).forEach(k => { let o; try { o = JSON.parse(localStorage[k]); } catch (e) { return; } if (!o || typeof o !== "object") return;
    if (o.maj) o.maj = v; if (o.solo && o.solo.maj) o.solo.maj = v; localStorage[k] = JSON.stringify(o); }); });
  try {
    const p = await nouveau(); await p.goto(`${BASE}/?demo=1`); await p.waitForSelector("#btn-jouer");
    console.log("1. Grille");
    await p.click("#btn-jouer"); if (await p.locator("#dlg-regles[open]").count()) await p.keyboard.press("Escape");
    await p.waitForSelector("#plateau .tile"); await p.click("#btn-quitter");
    ok((await p.locator("#quitter-titre").innerText()) === "Tu veux vraiment quitter\u00a0?", "la question est posée");
    ok(await p.locator("#btn-quitter").evaluate(b => getComputedStyle(b).backgroundColor) === "rgb(198, 40, 40)", "le bouton « Quitter » est rouge");
    await capt(p, "quitter_1_question.png");
    await p.click("#quitter-non"); ok(await p.locator("#plateau .tile").count() === 16, "« Non » : la partie continue"); await capt(p, "quitter_2_grille.png");
    await p.click("#btn-quitter"); await p.click("#quitter-oui"); await visible(p, "#ecran-accueil"); ok(true, "« Oui » : accueil");

    console.log("2. Mot intrus et Expression mystère");
    await p.click("#btn-intrus"); await p.waitForSelector("#ecran-intrus:not(.hidden)"); ok(await p.locator("#btn-quitter").innerText() === "←" && await p.locator("#btn-quitter").isVisible(), "écran d'un jeu, sans partie en cours : flèche « ← » en haut"); await p.click("#intrus-go"); await p.locator("#ecran-intrus [data-mot]").first().click(); await p.waitForSelector("#intrus-suite");
    await onglet(p, "progression"); ok(await p.locator("#dlg-quitter[open]").count() === 1, "toucher un autre onglet pendant une partie pose aussi la question");
    await p.click("#quitter-non"); ok(await p.locator("#btn-quitter").isHidden(), "pendant la série : un seul bouton pour sortir, le « Quitter » rouge de la page"); await p.locator("#ecran-intrus .btn-rouge").click(); await p.click("#quitter-oui"); await visible(p, "#ecran-accueil");
    await p.click("#btn-expression"); await p.click("#expr-go"); await p.waitForSelector("#expr-valider"); await p.goBack(); await p.click("#quitter-oui"); await visible(p, "#ecran-accueil");
    await p.click("#btn-chevaux"); await p.click("#ch-solo"); await p.waitForSelector("#ch-plateau"); await capt(p, "quitter_3_chevaux.png"); await p.click("#ch-quitter"); await p.click("#quitter-oui"); await visible(p, "#ecran-accueil");
    await p.click("#btn-entr"); await p.click("#btn-entr-continuer"); await p.locator("#plateau .tile").first().click(); await p.click("#btn-quitter"); await p.click("#quitter-oui"); await visible(p, "#ecran-entrainement"); await p.click("#btn-quitter"); await visible(p, "#ecran-accueil");
    ok(await p.locator(".en-cours-ligne").count() === 4, "« Parties en cours » : exercice, expression, intrus, petits chevaux");
    await p.locator("#parties-en-cours").scrollIntoViewIfNeeded(); await capt(p, "quitter_4_en_cours.png");
    await p.reload(); await p.waitForSelector("#btn-jouer");
    await p.click('[data-partie="intrus"] [data-reprendre]'); ok(/Question 2/.test(await p.locator("#ecran-intrus .palier").innerText()) && await p.locator("#ecran-intrus .pastilles li").first().innerText() !== "1", "page rechargée, mot intrus repris à la question 2, première réponse gardée");
    for (let k = 1; k < 5; k++) { await p.locator("#ecran-intrus [data-mot]:not([disabled])").first().click(); await p.click("#intrus-suite"); }
    await p.waitForSelector("#intrus-rejouer"); await onglet(p, "accueil"); ok(await p.locator("#dlg-quitter[open]").count() === 0 && await p.locator('[data-partie="intrus"]').count() === 0, "série finie : plus de question, plus « en cours »");

    console.log("3. Supprimer");
    await p.click('[data-partie="chevaux"] [data-supprimer]'); await p.click("#quitter-non"); ok(await p.locator('[data-partie="chevaux"]').count() === 1, "« Non » : la partie reste");
    await p.click('[data-partie="chevaux"] [data-supprimer]'); await p.click("#quitter-oui"); ok(await p.locator('[data-partie="chevaux"]').count() === 0, "« Oui » : petits chevaux supprimés");
    await p.click('[data-partie="e01"] [data-supprimer]'); await p.click("#quitter-oui"); await p.click("#btn-entr"); ok(/Jouer l'exercice 1/.test(await p.locator("#btn-entr-continuer").innerText()), "exercice supprimé : il repart de zéro");

    console.log("4. Abandon après 24 heures");
    await p.click("#btn-entr-continuer"); await p.locator("#plateau .tile").first().click(); await p.click("#btn-quitter"); await p.click("#quitter-oui"); await p.click("#btn-quitter"); await visible(p, "#ecran-accueil");
    await p.click("#btn-chevaux"); await p.click("#ch-solo"); await p.click("#ch-quitter"); await p.click("#quitter-oui"); await visible(p, "#ecran-accueil");
    ok(await p.locator(".en-cours-ligne").count() === 3, "trois parties en cours");
    await vieillir(p); await p.reload(); await p.waitForSelector("#btn-jouer");
    ok(await p.locator("#parties-en-cours").count() === 0, "25 heures plus tard : tout est abandonné");
    await p.click("#btn-chevaux"); ok(await p.locator("#ch-reprendre").count() === 0, "petits chevaux : rien à reprendre");

    console.log("5. Entre amis : petits chevaux");
    const jour = new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(new Date()), session = await rpc("a_creer_session", { code: "code-test", p_nom: "Quitter", p_calendrier: { [jour]: "g1" } });
    const A = await nouveau(), B = await nouveau(), [{ id: PA }] = await rpc("a_creer_participants", { code: "code-test", p_session: session.id, n: 1 });
    await A.goto(`${BASE}/?p=${PA}`); await A.waitForSelector("#btn-jouer");
    const ja = await A.evaluate(() => localStorage.quotidien_appareil), code = (await rpc("c_creer", { p_joueur: ja, p_pseudo: "Alice", p_nom: "Salon" })).code;
    await A.goto(`${BASE}/?p=${PA}&chevaux=${code}`); await A.waitForSelector("#ch-lancer");
    await B.goto(`${BASE}/?chevaux=${code}`); await B.fill("#ch-champ-pseudo", "Bob"); await B.click("#ch-form-rejoindre button"); await B.waitForSelector("#ch-tchat-champ, #ch-attente");
    await A.click("#ch-lancer"); await A.waitForSelector("#ch-plateau"); await B.waitForSelector("#ch-plateau");
    await A.click("#ch-quitter"); await A.click("#quitter-oui"); await A.waitForSelector("#ch-supprimer"); ok(/Reprendre la partie/.test(await A.locator("#ch-revoir").innerText()), "« Oui » : page du salon, avec « Reprendre la partie »"); await capt(A, "quitter_5_salon.png");
    await A.click("#ch-revoir"); await A.waitForSelector("#ch-plateau"); await A.waitForTimeout(1500); ok(await A.locator("#ch-main").count() === 0, "reprise : le robot rend la main tout seul");
    await A.click("#ch-quitter"); await A.click("#quitter-oui"); await A.click("#ch-supprimer"); await A.click("#quitter-oui"); await A.waitForSelector("#ch-lancer"); await B.waitForSelector("#ch-attente"); ok(await B.locator("#ch-plateau").count() === 0, "l'hôte supprime la partie : tout le monde revient au salon");
    await A.click("#ch-lancer"); await A.waitForSelector("#ch-plateau"); await B.waitForSelector("#ch-plateau"); ok(true, "une nouvelle partie se lance et s'affiche chez tous");

    console.log("6. Entre amis : petit bac");
    const cb = (await rpc("b_creer", { p_joueur: ja, p_pseudo: "Alice", p_nom: "Bac" })).code, C = await nouveau();
    await A.goto(`${BASE}/?p=${PA}&bac=${cb}`); await A.waitForSelector("#bac-lancer"); await C.goto(`${BASE}/?bac=${cb}`); await C.fill("#bac-champ-pseudo", "Chloé"); await C.click("#bac-form-rejoindre button");
    await C.waitForSelector("#bac-pret"); await A.waitForFunction(() => /Chloé/.test(document.getElementById("ecran-bac").innerText)); await C.click("#bac-pret"); await A.click("#bac-lancer");
    await C.waitForSelector("#bac-r0", { timeout: 20000 }); await C.fill("#bac-r0", "Zzz"); await C.locator("#bac-quitter").scrollIntoViewIfNeeded(); await capt(C, "quitter_6_bac.png");
    await C.click("#bac-quitter"); await C.click("#quitter-oui"); await C.waitForSelector("#bac-reprendre"); ok(true, "« Oui » : page du salon"); await C.waitForTimeout(1500);
    ok(await C.locator("#bac-reprendre").count() === 1, "le joueur n'est pas ramené de force dans la manche"); await C.click("#bac-reprendre"); ok(await C.inputValue("#bac-r0") === "Zzz", "reprise : les réponses sont toujours là");
    await C.click("#bac-quitter"); await C.click("#quitter-oui"); await fetch(`${BASE}/__test/bac_fin?code=${cb}&dans=200`); await C.waitForSelector("#bac-resultats", { timeout: 12000 }); ok(/Zzz/i.test(await C.locator("#ecran-bac").innerText()), "fin de manche : résultats affichés, réponses envoyées comptées");
    ok(!erreurs.length, "aucune erreur JavaScript " + erreurs.join(" | "));
  } catch (e) { console.error(e); echecs++; }
  await nav.close(); srv.kill();
  console.log(echecs ? `\n${echecs} échec(s).` : "\nQuitter une partie : tous les tests passent."); process.exit(echecs ? 1 : 0);
})();
