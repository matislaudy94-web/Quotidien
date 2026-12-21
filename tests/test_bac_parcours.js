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
    await pa.click('#nav-bas [data-ecran="amis"]'); await pa.waitForSelector("#jeu-bac-btn");
    ok(/Petit bac/.test(await pa.locator("#jeu-bac").innerText()) && new RegExp(`${BANQUE.categories.length} catégories · ${BANQUE.themes.length} thèmes`).test(await pa.locator("#jeu-bac").innerText()), "onglet Amis : carte « Petit bac » avec le nombre de catégories et de thèmes");
    await pa.screenshot({ path: path.join(CAPT, "bac_0_onglet_amis.png"), fullPage: true });
    await pa.click("#amis-bac-regles"); await pa.waitForSelector("#bac-creer");
    ok(/STOP/.test(await texte(pa)) && /1 point/.test(await texte(pa)) && /un demi-point/.test(await texte(pa)) && /vraiment recherché/.test(await texte(pa)) && /majorité/.test(await texte(pa)), "règles affichées (STOP, notes de 1 à 3, demi-point pour une réponse en double, refus à la majorité)");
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

    console.log("3. Thèmes choisis ensemble, durée réglée par l'hôte, lancement");
    const resume = (page) => page.locator("#bac-resume").innerText(), attendreResume = (page, motif) => page.waitForFunction((m) => new RegExp(m).test(document.querySelector("#bac-resume").innerText), motif, { timeout: 6000 });
    ok(await pa.locator("#bac-reglages").evaluate(e => e.open) && await pb.locator("#bac-reglages").evaluate(e => e.open) && await pc.locator("#bac-reglages").evaluate(e => e.open), "avant la première manche, les thèmes sont affichés d'office chez l'hôte comme chez les invités");
    ok((await pa.locator("#bac-choix-themes button").count()) === BANQUE.themes.length + 1 && (await pb.locator("#bac-choix-themes button").count()) === BANQUE.themes.length + 1, "un bouton par thème, plus « Tout mélanger », pour tous les joueurs");
    ok(/tout mélangé \(42 thèmes\) · 90 secondes/.test(await resume(pb)) && (await pb.locator("#bac-choix-duree").count()) === 0 && /90 secondes, réglées par Alice/.test(await texte(pb)), "invité : il voit les réglages en cours, mais pas les boutons de durée");
    await pa.click('#bac-choix-themes [data-theme="classique"]'); await attendreResume(pa, "Les classiques");
    await attendreResume(pb, "Les classiques"); await attendreResume(pc, "Les classiques");
    ok(await pb.locator('#bac-choix-themes [data-theme="classique"]').evaluate(e => e.classList.contains("on")), "l'hôte coche « Les classiques » : les invités le voient coché sans rien faire");
    await pb.click('#bac-choix-themes [data-theme="insolite"]'); await attendreResume(pb, "Les classiques, Insolite"); await attendreResume(pa, "Les classiques, Insolite");
    ok(await pa.locator('#bac-choix-themes [data-theme="insolite"]').evaluate(e => e.classList.contains("on")), "un invité coche « Insolite » : l'hôte le voit, la liste est commune");
    await attendreResume(pc, "Insolite"); await pc.click('#bac-choix-themes [data-theme="insolite"]'); await attendreResume(pc, "Les classiques ·"); await attendreResume(pa, "Les classiques ·");
    ok(JSON.stringify((await db()).bac_salons[0].themes) === '["classique"]', "un autre joueur le décoche : il ne reste que « Les classiques » dans le salon");
    const jBob = (await db()).bac_membres.find(x => x.pseudo === "Bob").joueur;
    const refusDuree = await rpc("b_reglages", { p_code: CODE, p_joueur: jBob, p_theme: null, p_actif: null, p_duree: 120 }), refusIntrus = await rpc("b_reglages", { p_code: CODE, p_joueur: "espion-123", p_theme: "cinema", p_actif: true, p_duree: null });
    const refusTheme = await rpc("b_reglages", { p_code: CODE, p_joueur: jBob, p_theme: "<É !>", p_actif: true, p_duree: null }), refusValeur = await rpc("b_reglages", { p_code: CODE, p_joueur: (await db()).bac_salons[0].hote, p_theme: null, p_actif: null, p_duree: 45 });
    ok(refusDuree.raison === "pas_hote" && refusIntrus.raison === "pas_membre" && refusTheme.raison === "theme" && refusValeur.raison === "duree" && (await db()).bac_salons[0].duree_s === 90 && (await db()).bac_salons[0].themes.length === 1,
      "serveur : un invité ne règle pas la durée, un inconnu ne touche à rien, un thème ou une durée invalide est refusé");
    await pa.click('#bac-choix-duree [data-duree="60"]'); await attendreResume(pa, "60 secondes"); await attendreResume(pb, "60 secondes");
    ok(/Thèmes : Les classiques · 60 secondes/.test(await resume(pa)) && /Thèmes : Les classiques · 60 secondes/.test(await resume(pb)) && await pa.locator("#bac-reglages").evaluate(e => e.open), "l'hôte passe à 60 secondes : tout le monde le voit, le panneau reste ouvert");
    await pa.screenshot({ path: path.join(CAPT, "bac_2_salon_hote.png"), fullPage: true });
    await pb.screenshot({ path: path.join(CAPT, "bac_2_salon_invite.png"), fullPage: true });
    await pa.click("#bac-lancer"); await pa.waitForSelector("#bac-compte");
    await fetch(`${BASE}/__test/bac_lettre?code=${CODE}&lettre=B`);
    const tire = (await db()).bac_manches[0];
    ok(tire.categories.length === 5 && tire.categories.every(c => (BANQUE.categories.find(x => x.id === c.id) || {}).theme === "classique") && tire.duree_s === 60, "manche 1 : 5 catégories du thème choisi, 60 secondes");
    // Pour la suite, la lettre et les catégories sont imposées : la partie jouée est une vraie partie, avec de vrais mots.
    await fetch(`${BASE}/__test/bac_categories?code=${CODE}&ids=couleur,ville_france,vetement,qualite_defaut,transport`);
    const m1 = (await db()).bac_manches[0];
    await pb.waitForSelector("#bac-roulette"); await pc.waitForSelector("#bac-roulette");
    ok(await pb.locator("#nav-bas").isHidden() && (await pb.locator(".roul-cases i").count()) === BANQUE.lettres.length && (await pb.locator(".roul-cases i.grise").count()) === 0
      && (await pb.locator(".roul-lettre.pose").count()) === 0 && !/lettre B/i.test(await texte(pb)), `tirage de la lettre : les ${BANQUE.lettres.length} lettres défilent, aucune n'est barrée, la lettre tirée n'est pas encore annoncée, la barre du bas s'efface`);
    const vues = new Set(); for (let i = 0; i < 12; i++) { vues.add((await pb.locator("#bac-roulette-lettre").innerText()).trim()); await pb.waitForTimeout(60); }
    ok(vues.size >= 3, `la lumière court de lettre en lettre (${[...vues].join(" ")})`);
    await pb.screenshot({ path: path.join(CAPT, "bac_2b_tirage.png"), fullPage: true });
    const e0 = await rpc("b_etat", { p_code: CODE, p_joueur: "espion" });
    ok(e0.manche.phase === "compte_a_rebours" && e0.manche.lettre === "B" && e0.manche.categories === undefined && e0.manche.mes_reponses === undefined, "pendant le tirage, le serveur donne la lettre (pour l'animation) mais pas les catégories");
    const poses = await Promise.all([pa, pb, pc].map(async p => { await p.waitForSelector(".roul-lettre.pose", { timeout: 8000 }); return Date.now(); }));
    const grandes = await Promise.all([pa, pb, pc].map(p => p.locator("#bac-roulette-lettre").innerText()));
    ok(grandes.every(x => x.trim() === "B") && (await pb.locator('.roul-cases i.tiree').getAttribute("data-l")) === "B" && /C'est la lettre B/.test(await texte(pb)) && (await pb.locator("#bac-r0").count()) === 0,
      "la lumière s'arrête sur la case B chez les 3 joueurs, la lettre se pose en grand avant le départ");
    ok(Math.max(...poses) - Math.min(...poses) < 1000, `les 3 téléphones s'arrêtent au même moment (écart ${Math.max(...poses) - Math.min(...poses)} ms)`);
    await pb.screenshot({ path: path.join(CAPT, "bac_2c_lettre_tiree.png"), fullPage: true });
    await Promise.all([pa, pb, pc].map(p => p.waitForSelector("#bac-r0", { timeout: 9000 })));
    ok((await pa.locator("#bac-lettre").innerText()).trim() === "B" && (await pa.locator(".bac-cat").allInnerTexts()).join("|") === m1.categories.map(c => c.nom).join("|"), "la lettre et les 5 catégories s'affichent chez tout le monde au même moment");

    console.log("4. Saisie, aide à la lettre, STOP");
    await pb.fill("#bac-r0", "Bleu"); await pb.fill("#bac-r3", "Gentil");
    ok(await pb.locator("#bac-r0").evaluate(e => e.classList.contains("ok")) && await pb.locator("#bac-r3").evaluate(e => e.classList.contains("non")) && /ne commence pas par B/.test(await texte(pb)), "aide : ✓ pour un mot en B, ✗ pour « Gentil »");
    await pb.waitForTimeout(2300); // plusieurs rafraîchissements passent pendant qu'on écrit
    ok((await pb.inputValue("#bac-r0")) === "Bleu" && (await pb.inputValue("#bac-r3")) === "Gentil", "les mises à jour du salon n'effacent pas ce qui est en cours de saisie");
    await pb.fill("#bac-r1", "Brest"); await pb.fill("#bac-r4", "Le brise-glace");
    ok(await pb.locator("#bac-r4").evaluate(e => e.classList.contains("ok")) && await pb.locator("#bac-stop").isDisabled(), "« Le brise-glace » compte pour B (article ignoré) ; STOP impossible tant qu'une case est vide ou fausse");
    await remplir(pc, ["Bordeaux", "brest", "Bijoux", "Bavard", "Bicyclette"]);
    await pa.screenshot({ path: path.join(CAPT, "bac_3_saisie_vide.png") });
    await remplir(pa, ["Bleu", "Bayonne", "Bermuda", "Bienveillant", "Banane"]);
    ok(!(await pa.locator("#bac-stop").isDisabled()) && /dis STOP/.test(await texte(pa)), "5 cases remplies avec la bonne lettre : STOP disponible");
    await pa.screenshot({ path: path.join(CAPT, "bac_3_saisie.png") });
    await pb.waitForTimeout(1200); // la copie de Bob part au fil de l'eau
    const avantStop = (await db()).bac_reponses.find(r => r.joueur !== undefined && r.reponses[4] === "Le brise-glace");
    ok(!!avantStop && avantStop.reponses[0] === "Bleu", "la copie est sauvegardée au fil de la saisie (avant le STOP)");
    const triche = await rpc("b_repondre", { p_code: CODE, p_joueur: avantStop.joueur, p_numero: 1, p_reponses: avantStop.reponses, p_stop: true });
    ok(triche.ok && !triche.stop && !(await db()).bac_manches[0].stop_par, "STOP refusé par le serveur si la copie n'est pas complète");
    await pa.click("#bac-stop");
    await pb.waitForFunction(() => /STOP ! Alice a tout rempli/.test(document.querySelector("#bac-stop-msg").textContent), null, { timeout: 4000 });
    ok(true, "STOP d'Alice annoncé aux autres, avec le temps restant");
    await pb.fill("#bac-r2", "").catch(() => {});
    await Promise.all([pa, pb, pc].map(p => p.waitForSelector(".bac-notes, #bac-pret", { timeout: 12000 })));
    const d2 = await db();
    ok(d2.bac_manches[0].stop_par && d2.bac_reponses.length === 3 && d2.bac_reponses.every(r => r.reponses.length === 5), "3 secondes après le STOP, les 3 copies sont ramassées");

    console.log("5. Validation des réponses à plusieurs");
    // Un joueur note une réponse anonyme, repérée par son texte dans la catégorie : 1 = moyen (par défaut), 2 = bien, 3 = très bien avec les boutons ;
    // 0 = faux en touchant le mot lui-même (il se barre).
    const ligne = (p, cat, mot) => p.locator(".bac-vote").nth(cat).locator(`li.a-noter:has(.rep:text-is("${mot}"))`).first();
    const noter = async (p, cat, mot, note) => {
      if (note === 0) { if (await ligne(p, cat, mot).evaluate(li => li.classList.contains("faux-moi"))) throw new Error(mot + " est déjà compté faux"); await ligne(p, cat, mot).locator("button.mot").click(); }
      else await ligne(p, cat, mot).locator(`.bac-notes button[data-note="${note}"]`).click();
      await p.waitForFunction(([c, m, n]) => { const li = [...document.querySelectorAll(".bac-vote")[c].querySelectorAll("li.a-noter")].find(x => (x.querySelector(".rep") || {}).textContent === m); if (!li || li.querySelector("button.mot").disabled) return false;
        return n === 0 ? li.classList.contains("faux-moi") && !li.querySelector(".bac-notes button.on") : !li.classList.contains("faux-moi") && li.querySelector(`.bac-notes button[data-note="${n}"]`).classList.contains("on"); }, [cat, mot, note]); };
    const jeton = (manche, joueur, cat) => require("crypto").createHash("md5").update(`${manche}:${joueur}:${cat}`, "utf8").digest("hex").slice(0, 12);
    ok((await pa.locator(".bac-vote").count()) === 5 && (await pa.locator(".bac-notes").count()) === 9 && (await pa.locator("button.mot").count()) === 9 && (await pa.locator('.bac-notes button.on[data-note="1"]').count()) === 8 && (await pa.locator(".bac-notes button").count()) === 27,
      "Alice peut noter les 9 réponses des autres (pas les siennes, pas les cases vides) : 3 boutons de note chacune, les 8 qui commencent par B sur « 1 Moyen » par défaut");
    ok((await pa.locator("li.faux-moi").count()) === 1 && /Gentil/.test(await pa.locator("li.faux-moi").innerText()) && /ne commence pas par B/.test(await pa.locator("li.faux-moi").innerText()) && /Faute de frappe \? Donne-lui une note/.test(await pa.locator("li.faux-moi").innerText()),
      "« Gentil » ne commence pas par B : barré d'office, mais Alice peut l'accorder en lui donnant une note");
    ok(/Moyen : un mot courant/.test(await texte(pa)) && /Très bien : un mot vraiment recherché/.test(await texte(pa)) && /touche le mot/.test(await texte(pa)) && /Il faut 2 « Faux » \(sur 2 autres joueurs\)/.test(await texte(pa)) && /elle compte s'il y a 2 notes \(sur 2 autres joueurs\)/.test(await texte(pa)),
      "légende : les notes, « touche le mot » pour compter faux, les seuils pour annuler et pour accorder");
    ok(/ne commence pas par B/.test(await texte(pa)) && /même réponse qu'un autre joueur/.test(await texte(pa)), "réponses hors lettre et en double signalées");
    const panneaux = (await pa.locator(".bac-vote").allInnerTexts()).join("\n");
    ok(!/Bob|Chloé/i.test(panneaux) && /Alice \(toi\)/i.test(panneaux) && /Brest/.test(panneaux) && /Bordeaux/.test(panneaux) && /Notation anonyme/.test(await texte(pa)), "notation anonyme : Alice voit les réponses des autres sans aucun nom (seule la sienne est signée)");
    const dv = await db(), idManche = dv.bac_manches[0].id, joueurDe = ps => dv.bac_membres.find(x => x.pseudo === ps).joueur;
    const ev = (await rpc("b_etat", { p_code: CODE, p_joueur: joueurDe("Alice") })).manche, brut = JSON.stringify([ev.a_noter, ev.ma_copie]);
    ok(ev.copies === undefined && !/Bob|Chloé|pseudo/.test(brut) && !brut.includes(joueurDe("Bob")) && !brut.includes(joueurDe("Chloé")) && ev.votants.map(v => v.pseudo).join() === "Alice,Bob,Chloé", "le serveur n'envoie ni le nom ni l'identifiant de l'auteur des réponses à noter (seulement qui participe)");
    ok(ev.a_noter.length === 5 && ev.a_noter.every(l => l.every((x, i) => i === 0 || l[i - 1].jeton < x.jeton)) && new Set(ev.a_noter.flat().map(x => x.jeton)).size === 9 && ev.a_noter[2].length === 1, "chaque réponse a son jeton, l'ordre suit les jetons (pas l'ordre des joueurs), une case vide n'est pas proposée");
    await pa.screenshot({ path: path.join(CAPT, "bac_4_vote.png"), fullPage: true });
    await noter(pb, 4, "Banane", 0);
    await pa.waitForFunction(() => /1 refus/.test(document.querySelector("#ecran-bac").innerText));
    ok(!/refusée \(/.test(await texte(pa)), "1 refus sur 2 autres joueurs : la réponse reste valable");
    await noter(pc, 4, "Banane", 0);
    await pa.waitForFunction(() => /refusée \(2 refus\)/.test(document.querySelector("#ecran-bac").innerText));
    ok(true, "2 « Faux » sur 2 : « Banane » (qui n'est pas un moyen de transport) est refusée, Alice le voit en direct");
    await noter(pa, 2, "Bijoux", 0);
    await noter(pa, 1, "Brest", 0); await noter(pa, 1, "Brest", 1);
    ok((await db()).bac_votes.length === 3, "une note peut être changée : revenir à « 1 » retire le refus (3 refus enregistrés)");
    const auto = await rpc("b_voter", { p_code: CODE, p_joueur: joueurDe("Bob"), p_numero: 1, p_jeton: jeton(idManche, joueurDe("Bob"), 0), p_note: 3 });
    const intrus = await rpc("b_voter", { p_code: CODE, p_joueur: "espion", p_numero: 1, p_jeton: jeton(idManche, joueurDe("Alice"), 0), p_note: 3 });
    const hors = await rpc("b_voter", { p_code: CODE, p_joueur: joueurDe("Alice"), p_numero: 1, p_jeton: jeton(idManche, joueurDe("Bob"), 0), p_note: 9 });
    const faux = await rpc("b_voter", { p_code: CODE, p_joueur: joueurDe("Alice"), p_numero: 1, p_jeton: "000000000000", p_note: 2 });
    ok(!auto.ok && auto.raison === "cible" && !intrus.ok && !hors.ok && hors.raison === "note" && !faux.ok && faux.raison === "cible" && (await db()).bac_votes.length === 3, "le serveur refuse une note sur sa propre réponse, la note d'un non-joueur, une note hors de 0 à 3 et un jeton inconnu");
    // Une seule voix pour accorder « Gentil » (hors lettre) sur 2 autres joueurs : ce n'est pas plus de la moitié, il reste à 0.
    await noter(pa, 3, "Gentil", 2);
    await pb.waitForFunction(() => /ne commence pas par B · 1 accord sur 2/.test(document.querySelector("#ecran-bac").innerText));
    ok(/0 pt/.test(await pb.locator(".bac-vote").nth(3).locator("li.moi").innerText()) && !(await ligne(pa, 3, "Gentil").evaluate(li => li.classList.contains("faux-moi"))), "Alice accorde « Gentil » : Bob voit « 1 accord sur 2 », pas assez pour compter");
    await noter(pb, 1, "Bayonne", 3); await noter(pc, 1, "Bayonne", 2);   // Bayonne : (3 + 2) / 2 = 2,5 → 3
    await pa.waitForFunction(() => /très bien/.test(document.querySelector("#ecran-bac").innerText) && /3 pts/.test(document.querySelector("#ecran-bac").innerText));
    ok(true, "Alice voit en direct la note de sa réponse (« très bien », 3 pts)");
    await noter(pb, 2, "Bermuda", 2);                                   // Bermuda : (2 + 1 par défaut) / 2 = 1,5 → 2
    await noter(pc, 3, "Bienveillant", 3);                                   // Bienveillant : (3 + 1) / 2 = 2
    await noter(pc, 0, "Bleu", 3);                                   // Bleu : même réponse que Bob → un demi-point quoi qu'il arrive
    await noter(pa, 4, "Le brise-glace", 2); await noter(pc, 4, "Le brise-glace", 3);       // Le brise-glace : 2,5 → 3
    await noter(pb, 2, "Bijoux", 3);                                   // Bijoux : Alice dit « Faux », il reste la note de Bob → 3
    await noter(pa, 3, "Bavard", 2);                                   // Bavard : (2 + 1) / 2 = 1,5 → 2
    await noter(pa, 4, "Bicyclette", 3); await noter(pb, 4, "Bicyclette", 2);   // Bicyclette : 2,5 → 3
    await pa.screenshot({ path: path.join(CAPT, "bac_4_vote_notes.png"), fullPage: true });
    await pa.click("#bac-pret"); await pb.click("#bac-pret");
    await pa.waitForFunction(() => /En attente de : Chloé/.test(document.querySelector("#ecran-bac").innerText));
    ok(true, "après « J'ai fini de noter » : on voit qui manque");
    await pc.click("#bac-pret");
    await Promise.all([pa, pb, pc].map(p => p.waitForSelector("#bac-detail", { timeout: 8000 })));

    console.log("6. Points et classement");
    const d3 = await db(), pts = Object.fromEntries(d3.bac_reponses.map(r => [d3.bac_membres.find(m => m.joueur === r.joueur).pseudo, r]));
    ok(JSON.stringify(pts.Alice.points) === "[0.5,3,2,2,0]" && pts.Alice.total === 7.5, "Alice : 0,5 (même réponse que Bob, malgré un « 3 ») + 3 (notes 3 et 2) + 2 (2 et 1) + 2 (3 et 1) + 0 (refusée) = 7,5");
    ok(JSON.stringify(pts.Bob.points) === "[0.5,0.5,0,0,3]" && pts.Bob.total === 4, "Bob : 0,5 + 0,5 (« Brest » = « brest ») + 0 (vide) + 0 (hors lettre) + 3 (notes 2 et 3) = 4");
    ok(JSON.stringify(pts["Chloé"].points) === "[1,0.5,3,2,3]" && pts["Chloé"].total === 9.5, "Chloé : 1 (seule à l'avoir, aucune note = moyen : plus que le demi-point de « Bleu ») + 0,5 + 3 (1 refus sur 2 ne suffit pas, et ne compte pas dans la moyenne) + 2 + 3 = 9,5");
    const tp = await texte(pa);
    ok(/Manche 1 · lettre B/.test(tp) && /Chloé\s*\+9,5 pts/.test(tp.replace(/\n/g, " ")) && /Alice \(toi\)\s*\+7,5 pts/.test(tp.replace(/\n/g, " ")), "résultats de la manche affichés, du premier au dernier");
    ok(/Classement général/.test(tp) && /1 manche gagnée/.test(tp) && await pa.locator("#nav-bas").isVisible(), "classement général, manches gagnées ; la barre du bas revient");
    // Personnages des joueurs (21/12/2026) : chaque ligne d'un classement montre le personnage du joueur, ou l'initiale de son pseudo s'il n'en a pas (visiteur).
    const lignesAv = await pa.$$eval("#ecran-bac .classement tr", trs => trs.map(t => ({ dessin: t.querySelectorAll(".nom-av .avatar-svg").length, initiale: t.querySelectorAll(".nom-av .av-initiale").length })));
    ok(lignesAv.length >= 4 && lignesAv.every(l => l.dessin + l.initiale === 1) && lignesAv.some(l => l.dessin === 1), "classements de la manche et général : un personnage (ou une initiale) devant chaque pseudo, " + lignesAv.length + " lignes");
    ok(await pa.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "les classements avec personnages ne débordent pas");
    await pa.click("#bac-detail summary");
    ok(/refusée \(2 refus\)/.test(await texte(pa)) && /Banane/.test(await texte(pa)) && /très bien/.test(await texte(pa)) && /moyen/.test(await texte(pa)) && /0,5 pt\b/.test(await texte(pa)) && !/0,5 pts/.test(await texte(pa)) && (await pa.locator(".bac-notes").count()) === 0 && /Bob/i.test(await pa.locator("#bac-detail").innerText()) && /Chloé/i.test(await pa.locator("#bac-detail").innerText()), "détail : toutes les réponses, avec leur mention et leurs points ; les noms sont révélés, plus de boutons de note");
    await pa.screenshot({ path: path.join(CAPT, "bac_5_resultats.png"), fullPage: true });
    ok(/Lancer la manche 2/.test(await texte(pa)) && /Alice.* lance la manche 2/s.test(await texte(pc)), "l'hôte peut lancer la manche 2, les autres attendent");

    console.log("7. Manche 2 : retardataire, temps écoulé, clôture par l'hôte");
    if (!(await pa.locator("#bac-reglages").evaluate(e => e.open))) await pa.click("#bac-reglages summary");
    ok(!(await pc.locator("#bac-reglages").evaluate(e => e.open)) && /Thèmes : Les classiques · 60 secondes/.test(await pc.locator("#bac-resume").innerText()), "après une manche, la liste des thèmes est repliée ; le résumé reste visible");
    await pa.click('#bac-choix-themes [data-theme=""]');
    await pa.waitForFunction(() => /tout mélangé \(42 thèmes\)/.test(document.querySelector("#bac-resume").innerText));
    ok(/tout mélangé \(42 thèmes\)/.test(await texte(pa)) && (await db()).bac_salons[0].themes.length === 0, "retour à « Tout mélanger »");
    await pa.click("#bac-lancer"); await pa.waitForSelector("#bac-compte");
    const m2 = (await db()).bac_manches[1];
    ok(m2.lettre !== "B" && m2.categories.every(c => !m1.categories.some(x => x.id === c.id)), `manche 2 : autre lettre (${m2.lettre}), 5 nouvelles catégories`);
    ok((await pa.locator(".roul-cases i.grise").count()) === 1 && (await pa.locator(".roul-cases i.grise").getAttribute("data-l")) === "B" && /déjà tombées dans ce salon/.test(await texte(pa)), "tirage de la manche 2 : la lettre B, déjà tombée, est barrée");
    await pa.waitForSelector(".roul-lettre.pose", { timeout: 8000 });
    ok((await pa.locator("#bac-roulette-lettre").innerText()).trim() === m2.lettre && (await pa.locator(".roul-cases i.tiree").getAttribute("data-l")) === m2.lettre, `la roulette s'arrête sur ${m2.lettre}`);
    const { page: pd } = await nouveau();
    await pd.goto(`${BASE}/?bac=${CODE}`); await pd.waitForSelector("#bac-form-rejoindre");
    await pd.fill("#bac-champ-pseudo", "Dan"); await pd.click("#bac-form-rejoindre button[type=submit]");
    await pd.waitForFunction(() => /tu joueras la suivante/.test(document.querySelector("#ecran-bac").innerText));
    ok(true, "arrivé pendant la manche : « tu joueras la suivante »");
    await Promise.all([pa, pb, pc].map(p => p.waitForSelector("#bac-r0", { timeout: 9000 })));
    const l2 = m2.lettre;
    await pa.fill("#bac-r0", l2 + "aaa"); await pb.fill("#bac-r0", "Kiwi"); await pa.waitForTimeout(1300);   // « Kiwi » : aucune manche ne se joue avec K
    await fetch(`${BASE}/__test/bac_fin?code=${CODE}&dans=600`);
    await pa.waitForSelector("#bac-clore", { timeout: 12000 });
    await Promise.all([pa, pc].map(p => p.waitForSelector("button.mot", { timeout: 8000 })));
    // Les joueurs décident : « Kiwi » (hors lettre) est accordé par les 2 autres joueurs, et compte avec la moyenne de leurs notes.
    await noter(pa, 0, "Kiwi", 2);
    await pb.waitForFunction(() => /1 accord sur 2/.test(document.querySelector("#ecran-bac").innerText));
    await noter(pc, 0, "Kiwi", 3);
    await pb.waitForFunction(() => /accordée par les joueurs/.test(document.querySelector("#ecran-bac").innerText) && /3 pts/.test(document.querySelector("#ecran-bac").innerText));
    ok(/accordée par les joueurs \(ne commence pas par/.test(await texte(pa)) && !(await pb.locator(".bac-vote").nth(0).locator("li.moi").evaluate(li => li.classList.contains("nul"))), "2 notes sur 2 : « Kiwi » est accordé, Bob le voit en direct avec 3 points (notes 2 et 3)");
    // Toucher le mot le compte faux, le retoucher annule.
    await noter(pc, 0, l2 + "aaa", 0);
    await pa.waitForFunction(() => /1 refus/.test(document.querySelector("#ecran-bac").innerText));
    ok(/touche le mot pour annuler/.test(await ligne(pc, 0, l2 + "aaa").innerText()) && (await db()).bac_votes.filter(v => v.manche === 2 && v.note === 0).length === 1, "Chloé touche le mot d'Alice : il est barré chez elle, 1 « Faux » enregistré, Alice voit « 1 refus »");
    await ligne(pc, 0, l2 + "aaa").locator("button.mot").click();
    await pc.waitForFunction(() => !document.querySelector("li.faux-moi") && document.querySelectorAll('.bac-notes button.on[data-note="1"]').length >= 1);
    await pa.waitForFunction(() => !/1 refus/.test(document.querySelector("#ecran-bac").innerText));
    ok((await db()).bac_votes.filter(v => v.manche === 2).map(v => v.note).sort().join() === "2,3", "elle retouche le mot : le « Faux » est retiré, il ne reste que les 2 notes de « Kiwi »");
    await pa.screenshot({ path: path.join(CAPT, "bac_4b_vote_accord.png"), fullPage: true });
    ok(await pa.locator("#bac-r0").count() === 0 && /Aaa/i.test(await texte(pa)), "temps écoulé : les copies sont ramassées telles quelles, le vote s'ouvre");
    // Le retardataire ne joue pas la manche : il n'a pas de chrono local et relit le salon toutes les secondes. Son écran
    // passe donc au vote jusqu'à une seconde après celui des joueurs : on attend ce passage au lieu de lire tout de suite.
    const vuParDan = await pd.waitForFunction(() => /On note les réponses/.test(document.querySelector("#ecran-bac").innerText), null, { timeout: 5000 }).then(() => true, () => false);
    ok(vuParDan && /Tu regardes cette manche/.test(await texte(pd)) && /aaa/i.test(await texte(pd)) && (await pd.locator(".bac-notes").count()) === 0, "le retardataire regarde les réponses sans noter (écran à jour en moins de 5 s)");
    await pa.click("#bac-clore"); ok(/Confirmer/.test(await pa.locator("#bac-clore").innerText()), "clôture par l'hôte : confirmation demandée");
    await pa.click("#bac-clore"); await pa.waitForSelector("#bac-lancer");
    const d4 = await db();
    ok(d4.bac_manches[1].close_le && /Lancer la manche 3/.test(await texte(pa)) && /4\/6 joueurs/.test(await texte(pa)), "manche 2 close, 4 joueurs pour la manche 3");
    const gen = (await rpc("b_etat", { p_code: CODE, p_joueur: "espion" })).general;
    ok(gen.slice(0, 3).map(x => `${x.pseudo} ${x.points} ${x.victoires}`).join(", ") === "Chloé 9.5 1, Alice 8.5 0, Bob 7 1" && gen.find(x => x.pseudo === "Dan").manches === 0, "classement général : Chloé 9,5 points, Alice 8,5 (7,5 + 1), Bob 7 (4 + 3 pour « Kiwi » accordé : il gagne la manche 2), Dan n'a pas encore joué");
    ok(!JSON.stringify(await rpc("b_etat", { p_code: CODE, p_joueur: "espion" })).includes(d4.bac_membres[0].joueur), "l'état du salon ne contient aucun identifiant d'appareil");

    console.log("8. Navigation");
    await pb.goBack(); await pb.waitForSelector("#bac-creer");
    ok(/Mes salons/.test(await texte(pb)) && /Les cousins/.test(await texte(pb)), "retour arrière depuis le salon : accueil du petit bac, salon mémorisé");
    await pb.click('[data-salon]'); await pb.waitForSelector("#bac-manche");
    ok(/Les cousins/.test(await texte(pb)), "« Mes salons » rouvre le salon sans redemander le pseudo");
    await pb.goBack(); await pb.waitForSelector("#bac-creer"); await pb.goBack(); await pb.waitForSelector("#jeu-bac-btn");
    ok(await pb.locator('#nav-bas [data-ecran="amis"][aria-current=page]').count() === 1 && /Les cousins/.test(await pb.locator("#amis-parties").innerText()) && /Petit bac/.test(await pb.locator("#amis-parties").innerText()), "second retour : onglet Amis, « Mes parties » rappelle le salon");

    console.log("9. Entraînement solo");
    await pb.click("#amis-bac-regles"); await pb.click("#bac-solo"); await pb.waitForSelector("#bac-roulette");
    ok((await pb.locator("#bac-r0").count()) === 0 && (await pb.locator(".roul-cases i.grise").count()) === 0 && (await pb.locator("#bac-choix-themes").count()) === 0 && await pb.locator("#nav-bas").isHidden(), "solo : la lettre est tirée à la roulette avant le chrono, sans thème à choisir");
    await pb.waitForSelector(".roul-lettre.pose"); const lr = (await pb.locator("#bac-roulette-lettre").innerText()).trim();
    await pb.waitForSelector("#bac-r0");
    const ls = (await pb.locator("#bac-lettre").innerText()).trim();
    ok(/^[A-Z]$/.test(ls) && ls === lr && /J'ai fini/.test(await pb.locator("#bac-stop").innerText()) && Number(await pb.locator("#bac-reste").innerText()) >= 58, "solo : la lettre de la roulette, 5 catégories, 60 secondes qui ne partent qu'après le tirage");
    await remplir(pb, [ls + "aa", ls + "bb", "", "zzz" + (ls === "Z" ? "" : ""), ls + "cc"]);
    await pb.click("#bac-stop"); await pb.waitForSelector("#bac-rejouer");
    ok(new RegExp(`${ls === "Z" ? 4 : 3}/5 avec la lettre ${ls}`).test(await texte(pb)) && /personne ne valide/.test(await texte(pb)), "solo : score = réponses qui commencent par la lettre, sans validation");
    await pb.screenshot({ path: path.join(CAPT, "bac_6_solo.png"), fullPage: true });
    const tirees = [ls];
    for (let i = 0; i < 3; i++) { // on rejoue : la lettre change à chaque partie, les précédentes sont barrées (même si la partie est abandonnée)
      if (i === 1) { await pb.goBack(); await pb.waitForSelector("#bac-solo"); await pb.click("#bac-solo"); } else await pb.click("#bac-rejouer");
      await pb.waitForSelector("#bac-roulette");
      const barrees = await pb.locator(".roul-cases i.grise").evaluateAll(xs => xs.map(x => x.dataset.l).join(""));
      await pb.waitForSelector(".roul-lettre.pose"); const l = (await pb.locator("#bac-roulette-lettre").innerText()).trim();
      ok(!tirees.includes(l) && barrees === tirees.slice().sort().join(""), `solo, partie ${i + 2} : lettres barrées ${barrees}, nouvelle lettre ${l}`);
      tirees.push(l);
      if (i === 0) continue; // partie abandonnée pendant le tirage : on revient à l'accueil du petit bac au tour suivant
      await pb.waitForSelector("#bac-r0"); await pb.click("#bac-stop"); await pb.waitForSelector("#bac-rejouer");
    }

    console.log("10. Mesures du test non contaminées");
    const d5 = await db();
    const mini = d5.evenements.filter(e => e.type === "minijeu" && e.donnees.jeu === "bac");
    ok(["ouverture", "salon_cree", "manche_lancee", "manche_jouee", "salon_rejoint", "solo_debut", "solo_fin"].every(a => mini.some(e => e.donnees.action === a)), "traces « minijeu » du bac : " + [...new Set(mini.map(e => e.donnees.action))].join(", "));
    ok(mini.every(e => [A, B].includes(e.participant_id)) && !JSON.stringify(mini).match(/Bleu|Banane|Brest|Bayonne|Alice|Bob/), "seuls les participants laissent des traces ; elles ne contiennent ni réponses ni pseudos");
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
    await pdm.click('#nav-bas [data-ecran="amis"]'); await pdm.click("#amis-bac-regles"); await pdm.click("#bac-solo"); await pdm.waitForSelector("#bac-r0");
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
