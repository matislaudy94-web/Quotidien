// Tests de bout en bout du PETIT BAC (Playwright, émulation iPhone) : salon à 3 téléphones (hôte participant, participant
// arrivé par le lien, visiteur non participant), saisie, STOP, votes, points, deuxième manche, retardataire, solo, démo,
// mesures du test non contaminées. Lancer : node tests/test_bac_parcours.js
const { chromium, devices } = require("playwright");
const { spawn } = require("child_process");
const path = require("path");
const PORT = 8774, BASE = `http://localhost:${PORT}`;
const G = require(path.join(__dirname, "..", "grilles.json"));
const BANQUE = require(path.join(__dirname, "..", "bac.json"));
const CAPT = process.env.CAPTURES || path.join(__dirname, "..", "captures_tests");
let echecs = 0;
const ok = (c, m) => { console.log((c ? "  OK   " : "  ÉCHEC ") + m); if (!c) echecs++; };
const db = async () => (await fetch(BASE + "/__test/db")).json();
const rpc = async (nom, params) => (await fetch(`${BASE}/rest/v1/rpc/${nom}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) })).json();
const texte = (page) => page.locator("#ecran-bac").innerText();
const remplir = async (page, reponses) => { for (let i = 0; i < reponses.length; i++) await page.fill("#bac-r" + i, reponses[i]); };

(async () => {
  const srv = spawn("node", [path.join(__dirname, "serveur_test.js")], { env: { ...process.env, PORT: String(PORT) }, stdio: "inherit" });
  await new Promise(r => setTimeout(r, 800));
  const browser = await chromium.launch();
  const erreurs = [];
  const nouveau = async (device = devices["iPhone 13"]) => {
    const ctx = await browser.newContext({ ...device, permissions: ["clipboard-read", "clipboard-write"] });
    await ctx.addInitScript(() => { try { localStorage.setItem("quotidien_regles_vues", "true"); localStorage.setItem("quotidien_regles_vues_demo", "true"); delete Navigator.prototype.share; } catch (e) {} });
    const page = await ctx.newPage();
    page.on("pageerror", e => erreurs.push(String(e)));
    page.on("console", m => { if (m.type() === "error" && !/401/.test(m.text())) erreurs.push(m.text()); });
    return { ctx, page };
  };
  require("fs").mkdirSync(CAPT, { recursive: true });
  try {
    const cal = {}; G.forEach((g, i) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + i); cal[new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(d)] = g.id; });
    const s = await rpc("a_creer_session", { code: "code-test", p_nom: "Bac", p_calendrier: cal });
    const [{ id: A }, { id: B }] = await rpc("a_creer_participants", { code: "code-test", p_session: s.id, n: 2 });

    console.log("1. Accès au petit bac et création d'un salon");
    const { page: pa } = await nouveau();
    await pa.goto(`${BASE}/?p=${A}`); await pa.waitForSelector("#nav-bas:not(.hidden)");
    await pa.click('#nav-bas [data-ecran="jeux"]'); await pa.waitForSelector("#jeu-bac-btn");
    ok(/Petit bac/.test(await pa.locator("#jeu-bac").innerText()) && new RegExp(`${BANQUE.categories.length} catégories · ${BANQUE.themes.length} thèmes`).test(await pa.locator("#jeu-bac").innerText()), "onglet Jeux : carte « Petit bac » avec le nombre de catégories et de thèmes");
    await pa.screenshot({ path: path.join(CAPT, "bac_0_onglet_jeux.png"), fullPage: true });
    await pa.click("#jeu-bac-btn"); await pa.waitForSelector("#bac-creer");
    ok(/STOP/.test(await texte(pa)) && /10 points/.test(await texte(pa)) && /5 points/.test(await texte(pa)) && /majorité/.test(await texte(pa)), "règles affichées (STOP, validation à la majorité, 10 et 5 points)");
    await pa.click(".bac-liste summary");
    ok((await pa.locator(".bac-liste .bac-themes span").count()) === BANQUE.themes.length && (await pa.locator(".bac-liste .bac-famille").count()) === BANQUE.familles.length, `les ${BANQUE.themes.length} thèmes sont listés, rangés en ${BANQUE.familles.length} familles`);
    await pa.screenshot({ path: path.join(CAPT, "bac_1_accueil.png"), fullPage: true });
    await pa.click("#bac-creer"); await pa.fill("#bac-champ-nom", "Les cousins"); await pa.fill("#bac-champ-pseudo", "Alice");
    await pa.click("#bac-form-salon button[type=submit]"); await pa.waitForSelector("#bac-lancer");
    const CODE = (await pa.locator("#bac-code").innerText()).trim();
    ok(/^[A-Z0-9]{6}$/.test(CODE) && /Les cousins/.test(await texte(pa)) && /tu es l'hôte/i.test(await texte(pa)), "salon créé : code à 6 caractères, nom, hôte");
    ok(await pa.locator("#bac-lancer").isDisabled() && /au moins 2 joueurs/.test(await texte(pa)), "seul dans le salon : lancement impossible");
    ok((await pa.inputValue(".linkbox input")) === `${BASE}/?bac=${CODE}`, "lien d'invitation ?bac=CODE affiché");

    console.log("2. Un participant et un visiteur rejoignent par le lien");
    const { page: pb } = await nouveau();
    await pb.goto(`${BASE}/?p=${B}`); await pb.waitForSelector("#nav-bas:not(.hidden)");
    const pb2 = pb;
    await pb2.goto(`${BASE}/?bac=${CODE}`); await pb2.waitForSelector("#bac-form-rejoindre");
    ok(/Les cousins/.test(await texte(pb2)) && /Alice/.test(await texte(pb2)), "participant arrivé par le lien : nom du salon et joueurs visibles avant de rejoindre");
    await pb2.fill("#bac-champ-pseudo", "Alice"); await pb2.click("#bac-form-rejoindre button[type=submit]"); await pb2.waitForTimeout(500);
    ok(/déjà pris/.test(await texte(pb2)), "pseudo déjà pris dans le salon : refusé");
    await pb2.fill("#bac-champ-pseudo", "Bob"); await pb2.click("#bac-form-rejoindre button[type=submit]"); await pb2.waitForSelector("#bac-manche");
    ok(/Alice.* lance la manche 1/s.test(await texte(pb2)), "invité : « En attente : Alice lance la manche 1 »");
    const nbParticipants = (await db()).participants.length;
    const { page: pc } = await nouveau();
    await pc.goto(`${BASE}/?bac=${CODE}`); await pc.waitForSelector("#bac-form-rejoindre");
    ok(/tu joues seulement au petit bac/.test(await texte(pc)) && await pc.locator("#nav-bas").isHidden(), "visiteur non participant : mention dédiée, pas de barre de navigation");
    ok(/Salon de petit bac/.test(await pc.locator("footer").innerText()), "visiteur : le bas de page dit ce que voient les joueurs du salon");
    await pc.fill("#bac-champ-pseudo", "Chloé"); await pc.click("#bac-form-rejoindre button[type=submit]"); await pc.waitForSelector("#bac-manche");
    const d1 = await db();
    ok(d1.participants.length === nbParticipants && !d1.evenements.some(e => e.type === "visite" && !d1.participants.some(p => p.id === e.participant_id)), "le visiteur n'est PAS inscrit au test (aucun participant, aucune visite)");
    const visB = d1.evenements.filter(e => e.participant_id === B && e.type === "visite");
    ok(visB.length >= 1 && visB[visB.length - 1].donnees.entree === "defi", "participant arrivé par le lien d'un salon : entrée « defi » (jamais un retour spontané)");
    await pa.waitForFunction(() => /3\/6 joueurs/.test(document.querySelector("#ecran-bac").innerText));
    ok(/Bob/i.test(await texte(pa)) && /Chloé/i.test(await texte(pa)) && !(await pa.locator("#bac-lancer").isDisabled()), "l'hôte voit les 3 joueurs, le lancement devient possible");

    console.log("3. Réglages de l'hôte et lancement");
    await pa.click("#bac-reglages summary");
    ok((await pa.locator("#bac-choix-themes button").count()) === BANQUE.themes.length + 1, "réglages : un bouton par thème, plus « Tout mélanger »");
    await pa.click('#bac-choix-themes [data-theme="classique"]'); await pa.click('#bac-choix-duree [data-duree="60"]');
    ok(/Thèmes : Les classiques · 60 secondes/.test(await texte(pa)) && await pa.locator("#bac-reglages").evaluate(e => e.open), "thème « Les classiques » et 60 secondes choisis, le panneau reste ouvert");
    await pa.screenshot({ path: path.join(CAPT, "bac_2_salon_hote.png"), fullPage: true });
    await pa.click("#bac-lancer"); await pa.waitForSelector("#bac-compte");
    await fetch(`${BASE}/__test/bac_lettre?code=${CODE}&lettre=B`);
    const m1 = (await db()).bac_manches[0];
    ok(m1.categories.length === 5 && m1.categories.every(c => (BANQUE.categories.find(x => x.id === c.id) || {}).theme === "classique") && m1.duree_s === 60, "manche 1 : 5 catégories du thème choisi, 60 secondes");
    await pb.waitForSelector("#bac-compte"); await pc.waitForSelector("#bac-compte");
    ok(await pb.locator("#nav-bas").isHidden() && !/B\b.*catégories vont/.test(await texte(pb)), "compte à rebours commun : la lettre n'est pas encore montrée, la barre du bas s'efface");
    const e0 = await rpc("b_etat", { p_code: CODE, p_joueur: "espion" });
    ok(e0.manche.phase === "compte_a_rebours" && e0.manche.lettre === undefined && e0.manche.categories === undefined, "pendant le compte à rebours, le serveur n'envoie ni la lettre ni les catégories");
    await Promise.all([pa, pb, pc].map(p => p.waitForSelector("#bac-r0", { timeout: 9000 })));
    ok((await pa.locator("#bac-lettre").innerText()).trim() === "B" && (await pa.locator(".bac-cat").allInnerTexts()).join("|") === m1.categories.map(c => c.nom).join("|"), "la lettre et les 5 catégories s'affichent chez tout le monde au même moment");

    console.log("4. Saisie, aide à la lettre, STOP");
    await pb.fill("#bac-r0", "Baba"); await pb.fill("#bac-r3", "Tata");
    ok(await pb.locator("#bac-r0").evaluate(e => e.classList.contains("ok")) && await pb.locator("#bac-r3").evaluate(e => e.classList.contains("non")) && /ne commence pas par B/.test(await texte(pb)), "aide : ✓ pour un mot en B, ✗ pour « Tata »");
    await pb.waitForTimeout(2300); // plusieurs rafraîchissements passent pendant qu'on écrit
    ok((await pb.inputValue("#bac-r0")) === "Baba" && (await pb.inputValue("#bac-r3")) === "Tata", "les mises à jour du salon n'effacent pas ce qui est en cours de saisie");
    await pb.fill("#bac-r1", "Brest"); await pb.fill("#bac-r4", "Le Bourget");
    ok(await pb.locator("#bac-r4").evaluate(e => e.classList.contains("ok")) && await pb.locator("#bac-stop").isDisabled(), "« Le Bourget » compte pour B (article ignoré) ; STOP impossible tant qu'une case est vide ou fausse");
    await remplir(pc, ["Bébé", "brest", "Bison", "Bague", "Bulle"]);
    await pa.screenshot({ path: path.join(CAPT, "bac_3_saisie_vide.png") });
    await remplir(pa, ["Baba", "Bali", "Bobo", "Bibi", "Bubu"]);
    ok(!(await pa.locator("#bac-stop").isDisabled()) && /dis STOP/.test(await texte(pa)), "5 cases remplies avec la bonne lettre : STOP disponible");
    await pa.screenshot({ path: path.join(CAPT, "bac_3_saisie.png") });
    await pb.waitForTimeout(1200); // la copie de Bob part au fil de l'eau
    const avantStop = (await db()).bac_reponses.find(r => r.joueur !== undefined && r.reponses[4] === "Le Bourget");
    ok(!!avantStop && avantStop.reponses[0] === "Baba", "la copie est sauvegardée au fil de la saisie (avant le STOP)");
    const triche = await rpc("b_repondre", { p_code: CODE, p_joueur: avantStop.joueur, p_numero: 1, p_reponses: avantStop.reponses, p_stop: true });
    ok(triche.ok && !triche.stop && !(await db()).bac_manches[0].stop_par, "STOP refusé par le serveur si la copie n'est pas complète");
    await pa.click("#bac-stop");
    await pb.waitForFunction(() => /STOP ! Alice a tout rempli/.test(document.querySelector("#bac-stop-msg").textContent), null, { timeout: 4000 });
    ok(true, "STOP d'Alice annoncé aux autres, avec le temps restant");
    await pb.fill("#bac-r2", "").catch(() => {});
    await Promise.all([pa, pb, pc].map(p => p.waitForSelector(".bac-refus, #bac-pret", { timeout: 12000 })));
    const d2 = await db();
    ok(d2.bac_manches[0].stop_par && d2.bac_reponses.length === 3 && d2.bac_reponses.every(r => r.reponses.length === 5), "3 secondes après le STOP, les 3 copies sont ramassées");

    console.log("5. Validation des réponses à plusieurs");
    ok((await pa.locator(".bac-vote").count()) === 5 && (await pa.locator(".bac-refus").count()) === 8, "Alice peut refuser les 8 réponses valables des autres (pas les siennes, pas les cases vides ou hors lettre)");
    ok(/pas de réponse/.test(await texte(pa)) && /ne commence pas par B/.test(await texte(pa)) && /même réponse qu'un autre joueur/.test(await texte(pa)), "réponses vides, hors lettre et en double signalées");
    await pa.screenshot({ path: path.join(CAPT, "bac_4_vote.png"), fullPage: true });
    await pb.click('.bac-refus[data-cible="Alice"][data-cat="4"]'); await pb.waitForSelector('.bac-refus.on[data-cible="Alice"][data-cat="4"]');
    await pa.waitForFunction(() => /1 refus/.test(document.querySelector("#ecran-bac").innerText));
    ok(!/refusée \(/.test(await texte(pa)), "1 refus sur 2 autres joueurs : la réponse reste valable");
    await pc.click('.bac-refus[data-cible="Alice"][data-cat="4"]');
    await pa.waitForFunction(() => /refusée \(2 refus\)/.test(document.querySelector("#ecran-bac").innerText));
    ok(true, "2 refus sur 2 : « Bubu » est refusée, Alice le voit en direct");
    await pa.click('.bac-refus[data-cible="Chloé"][data-cat="2"]'); await pa.waitForSelector('.bac-refus.on[data-cible="Chloé"][data-cat="2"]');
    await pa.click('.bac-refus[data-cible="Bob"][data-cat="1"]'); await pa.waitForSelector('.bac-refus.on[data-cible="Bob"][data-cat="1"]');
    await pa.click('.bac-refus.on[data-cible="Bob"][data-cat="1"]'); await pa.waitForSelector('.bac-refus:not(.on)[data-cible="Bob"][data-cat="1"]');
    ok((await db()).bac_votes.length === 3, "un refus peut être retiré (3 refus enregistrés)");
    const auto = await rpc("b_voter", { p_code: CODE, p_joueur: avantStop.joueur, p_numero: 1, p_cible: "Bob", p_categorie: 0, p_refus: true });
    const intrus = await rpc("b_voter", { p_code: CODE, p_joueur: "espion", p_numero: 1, p_cible: "Alice", p_categorie: 0, p_refus: true });
    ok(!auto.ok && !intrus.ok && (await db()).bac_votes.length === 3, "le serveur refuse un vote sur sa propre réponse et le vote d'un non-joueur");
    await pa.click("#bac-pret"); await pb.click("#bac-pret");
    await pa.waitForFunction(() => /En attente de : Chloé/.test(document.querySelector("#ecran-bac").innerText));
    ok(true, "après « J'ai fini de voter » : on voit qui manque");
    await pc.click("#bac-pret");
    await Promise.all([pa, pb, pc].map(p => p.waitForSelector("#bac-detail", { timeout: 8000 })));

    console.log("6. Points et classement");
    const d3 = await db(), pts = Object.fromEntries(d3.bac_reponses.map(r => [d3.bac_membres.find(m => m.joueur === r.joueur).pseudo, r]));
    ok(JSON.stringify(pts.Alice.points) === "[5,10,10,10,0]" && pts.Alice.total === 35, "Alice : 5 (même réponse que Bob) + 10 + 10 + 10 + 0 (refusée) = 35");
    ok(JSON.stringify(pts.Bob.points) === "[5,5,0,0,10]" && pts.Bob.total === 20, "Bob : 5 + 5 (« Brest » = « brest ») + 0 (vide) + 0 (hors lettre) + 10 = 20");
    ok(JSON.stringify(pts["Chloé"].points) === "[10,5,10,10,10]" && pts["Chloé"].total === 45, "Chloé : 10 + 5 + 10 (1 refus sur 2 ne suffit pas) + 10 + 10 = 45");
    const tp = await texte(pa);
    ok(/Manche 1 · lettre B/.test(tp) && /Chloé\s*\+45 pts/.test(tp.replace(/\n/g, " ")) && /Alice \(toi\)\s*\+35 pts/.test(tp.replace(/\n/g, " ")), "résultats de la manche affichés, du premier au dernier");
    ok(/Classement général/.test(tp) && /1 manche gagnée/.test(tp) && await pa.locator("#nav-bas").isVisible(), "classement général, manches gagnées ; la barre du bas revient");
    await pa.click("#bac-detail summary");
    ok(/refusée \(2 refus\)/.test(await texte(pa)) && /Bubu/.test(await texte(pa)), "détail : toutes les réponses, avec leurs points");
    await pa.screenshot({ path: path.join(CAPT, "bac_5_resultats.png"), fullPage: true });
    ok(/Lancer la manche 2/.test(await texte(pa)) && /Alice.* lance la manche 2/s.test(await texte(pc)), "l'hôte peut lancer la manche 2, les autres attendent");

    console.log("7. Manche 2 : retardataire, temps écoulé, clôture par l'hôte");
    if (!(await pa.locator("#bac-reglages").evaluate(e => e.open))) await pa.click("#bac-reglages summary");
    await pa.click('#bac-choix-themes [data-theme=""]');
    ok(/tout mélangé \(42 thèmes\)/.test(await texte(pa)), "retour à « Tout mélanger »");
    await pa.click("#bac-lancer"); await pa.waitForSelector("#bac-compte");
    const m2 = (await db()).bac_manches[1];
    ok(m2.lettre !== "B" && m2.categories.every(c => !m1.categories.some(x => x.id === c.id)), `manche 2 : autre lettre (${m2.lettre}), 5 nouvelles catégories`);
    const { page: pd } = await nouveau();
    await pd.goto(`${BASE}/?bac=${CODE}`); await pd.waitForSelector("#bac-form-rejoindre");
    await pd.fill("#bac-champ-pseudo", "Dan"); await pd.click("#bac-form-rejoindre button[type=submit]");
    await pd.waitForFunction(() => /tu joueras la suivante/.test(document.querySelector("#ecran-bac").innerText));
    ok(true, "arrivé pendant la manche : « tu joueras la suivante »");
    await Promise.all([pa, pb, pc].map(p => p.waitForSelector("#bac-r0", { timeout: 9000 })));
    const l2 = m2.lettre;
    await pa.fill("#bac-r0", l2 + "aaa"); await pa.waitForTimeout(1300);
    await fetch(`${BASE}/__test/bac_fin?code=${CODE}&dans=600`);
    await pa.waitForSelector("#bac-clore", { timeout: 12000 });
    ok(await pa.locator("#bac-r0").count() === 0 && /Aaa/i.test(await texte(pa)), "temps écoulé : les copies sont ramassées telles quelles, le vote s'ouvre");
    ok(/Tu regardes cette manche/.test(await texte(pd)) && (await pd.locator(".bac-refus").count()) === 0, "le retardataire regarde le vote sans voter");
    await pa.click("#bac-clore"); ok(/Confirmer/.test(await pa.locator("#bac-clore").innerText()), "clôture par l'hôte : confirmation demandée");
    await pa.click("#bac-clore"); await pa.waitForSelector("#bac-lancer");
    const d4 = await db();
    ok(d4.bac_manches[1].close_le && /Lancer la manche 3/.test(await texte(pa)) && /4\/6 joueurs/.test(await texte(pa)), "manche 2 close, 4 joueurs pour la manche 3");
    const gen = (await rpc("b_etat", { p_code: CODE, p_joueur: "espion" })).general;
    ok(gen.slice(0, 2).map(x => `${x.pseudo} ${x.points} ${x.victoires}`).join(", ") === "Alice 45 1, Chloé 45 1" && gen.find(x => x.pseudo === "Bob").points === 20 && gen.find(x => x.pseudo === "Dan").manches === 0, "classement général : Alice (35 + 10) et Chloé à 45 points et 1 manche gagnée chacune, Bob 20, Dan n'a pas encore joué");
    ok(!JSON.stringify(await rpc("b_etat", { p_code: CODE, p_joueur: "espion" })).includes(d4.bac_membres[0].joueur), "l'état du salon ne contient aucun identifiant d'appareil");

    console.log("8. Navigation");
    await pb.goBack(); await pb.waitForSelector("#bac-creer");
    ok(/Mes salons/.test(await texte(pb)) && /Les cousins/.test(await texte(pb)), "retour arrière depuis le salon : accueil du petit bac, salon mémorisé");
    await pb.click('[data-salon]'); await pb.waitForSelector("#bac-manche");
    ok(/Les cousins/.test(await texte(pb)), "« Mes salons » rouvre le salon sans redemander le pseudo");
    await pb.goBack(); await pb.waitForSelector("#bac-creer"); await pb.goBack(); await pb.waitForSelector("#jeu-bac-btn");
    ok(/Ton dernier salon : Les cousins/.test(await pb.locator("#jeu-bac").innerText()), "second retour : onglet Jeux, la carte rappelle le dernier salon");

    console.log("9. Entraînement solo");
    await pb.click("#jeu-bac-btn"); await pb.click("#bac-solo"); await pb.waitForSelector("#bac-r0");
    const ls = (await pb.locator("#bac-lettre").innerText()).trim();
    ok(/^[A-Z]$/.test(ls) && /J'ai fini/.test(await pb.locator("#bac-stop").innerText()) && await pb.locator("#nav-bas").isHidden(), "solo : une lettre, 5 catégories, 60 secondes");
    await remplir(pb, [ls + "aa", ls + "bb", "", "zzz" + (ls === "Z" ? "" : ""), ls + "cc"]);
    await pb.click("#bac-stop"); await pb.waitForSelector("#bac-rejouer");
    ok(new RegExp(`${ls === "Z" ? 4 : 3}/5 avec la lettre ${ls}`).test(await texte(pb)) && /personne ne valide/.test(await texte(pb)), "solo : score = réponses qui commencent par la lettre, sans validation");
    await pb.screenshot({ path: path.join(CAPT, "bac_6_solo.png"), fullPage: true });

    console.log("10. Mesures du test non contaminées");
    const d5 = await db();
    const mini = d5.evenements.filter(e => e.type === "minijeu" && e.donnees.jeu === "bac");
    ok(["ouverture", "salon_cree", "manche_lancee", "manche_jouee", "salon_rejoint", "solo_debut", "solo_fin"].every(a => mini.some(e => e.donnees.action === a)), "traces « minijeu » du bac : " + [...new Set(mini.map(e => e.donnees.action))].join(", "));
    ok(mini.every(e => [A, B].includes(e.participant_id)) && !JSON.stringify(mini).match(/Baba|Bubu|Brest|Alice|Bob/), "seuls les participants laissent des traces ; elles ne contiennent ni réponses ni pseudos");
    ok(!d5.evenements.some(e => ["debut", "essai", "fin", "defi", "entrainement"].includes(e.type)), "aucun événement de la grille du jour, du Défi ou de l'entraînement");
    const xp = await pa.evaluate(() => Object.keys(localStorage).filter(k => /journal|prog/i.test(k)).map(k => localStorage.getItem(k)).join(""));
    ok(!/bac/i.test(xp), "aucune XP : le petit bac n'écrit rien dans la progression");

    console.log("11. Salon complet, lien invalide, démo");
    for (const nom of ["Eve", "Fay"]) await rpc("b_rejoindre", { p_code: CODE, p_joueur: "appareil-" + nom, p_pseudo: nom });
    const plein = await rpc("b_rejoindre", { p_code: CODE, p_joueur: "appareil-7", p_pseudo: "Gus" });
    ok(!plein.ok && plein.raison === "complet", "7e joueur refusé par le serveur");
    const { page: pg } = await nouveau();
    await pg.goto(`${BASE}/?bac=${CODE}`); await pg.waitForFunction(() => /complet/.test(document.querySelector("#ecran-bac").innerText));
    ok((await pg.locator("#bac-form-rejoindre").count()) === 0, "salon complet (6 joueurs) : pas de formulaire");
    const { page: px } = await nouveau();
    await px.goto(`${BASE}/?bac=ZZZZZZ`); await px.waitForFunction(() => /Salon introuvable/.test(document.querySelector("#ecran-bac").innerText));
    await px.click("#bac-retour"); await px.waitForSelector("#bac-creer");
    ok(await px.locator("#nav-bas").isHidden(), "lien inconnu : « Salon introuvable », puis accueil du petit bac (toujours sans le reste du jeu)");
    const avant = (await db()).evenements.length;
    const { page: pdm } = await nouveau();
    await pdm.goto(`${BASE}/?demo=1`); await pdm.waitForSelector("#nav-bas:not(.hidden)");
    await pdm.click('#nav-bas [data-ecran="jeux"]'); await pdm.click("#jeu-bac-btn"); await pdm.click("#bac-solo"); await pdm.waitForSelector("#bac-r0");
    await pdm.click("#bac-stop"); await pdm.waitForSelector("#bac-rejouer");
    ok(/0\/5/.test(await texte(pdm)) && (await db()).evenements.length === avant, "démo : le petit bac se joue, aucun événement envoyé");

    ok(erreurs.length === 0, "aucune erreur JavaScript " + erreurs.join(" | "));
  } catch (e) { console.error(e); echecs++; }
  finally {
    await browser.close(); srv.kill();
    console.log(echecs ? `${echecs} échec(s)` : "Petit bac : tous les tests passent.");
    process.exit(echecs ? 1 : 0);
  }
})();
