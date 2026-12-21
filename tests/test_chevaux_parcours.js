// Tests de bout en bout des PETITS CHEVAUX et des AMIS (Playwright, émulation iPhone) : partie rapide contre un robot
// (6 pour sortir, choix du cheval, prise, reprise, victoire), liste d'amis (lien, code, en ligne / hors ligne), partie
// entre amis en un geste (invitation reçue où que soit l'ami), salon à 3 téléphones + 1 robot (dé tiré par le serveur,
// prise, victoire, pilote automatique), visiteur non participant, mesures du test non contaminées.
// Lancer : node tests/test_chevaux_parcours.js
const { chromium, devices } = require("playwright");
const { spawn } = require("child_process");
const path = require("path");
const PORT = 8781, BASE = `http://localhost:${PORT}`;
const G = require(path.join(__dirname, "..", "grilles.json"));
const CAPT = process.env.CAPTURES || path.join(__dirname, "..", "captures_tests");
let echecs = 0;
const ok = (c, m) => { console.log((c ? "  OK   " : "  ÉCHEC ") + m); if (!c) echecs++; };
const db = async () => (await fetch(BASE + "/__test/db")).json();
const rpc = async (nom, params) => (await fetch(`${BASE}/rest/v1/rpc/${nom}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) })).json();
const outil = async (chemin, corps) => (await fetch(BASE + chemin, corps ? { method: "POST", body: JSON.stringify(corps) } : {})).text();
const texte = (page, id = "ecran-chevaux") => page.locator("#" + id).innerText();
const attendre = (page, re, id = "ecran-chevaux", timeout = 8000) => page.waitForFunction(([i, s, f]) => new RegExp(s, f).test(document.getElementById(i).innerText), [id, re.source, re.flags], { timeout });
// Le dé « qui appelle » est animé : le clic se fait sans attendre qu'il soit immobile.
const lancer = (page) => page.locator("#ch-de").click({ force: true });
const capture = (page, nom) => page.screenshot({ path: path.join(CAPT, nom), fullPage: true });

(async () => {
  const srv = spawn("node", [path.join(__dirname, "serveur_test.js")], { env: { ...process.env, PORT: String(PORT) }, stdio: "inherit" });
  await new Promise(r => setTimeout(r, 800));
  const browser = await chromium.launch();
  const erreurs = [];
  const nouveau = async () => {
    const ctx = await browser.newContext({ ...devices["iPhone 13"], permissions: ["clipboard-read", "clipboard-write"] });
    await ctx.addInitScript(() => { try { localStorage.setItem("quotidien_regles_vues", "true"); localStorage.setItem("quotidien_regles_vues_demo", "true"); delete Navigator.prototype.share; } catch (e) {} });
    const page = await ctx.newPage();
    page.on("pageerror", e => erreurs.push(String(e)));
    page.on("console", m => { if (m.type() === "error" && !/401/.test(m.text())) erreurs.push(m.text()); });
    return { ctx, page };
  };
  require("fs").mkdirSync(CAPT, { recursive: true });
  try {
    const cal = {}; G.forEach((g, i) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + i); cal[new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(d)] = g.id; });
    const s = await rpc("a_creer_session", { code: "code-test", p_nom: "Chevaux", p_calendrier: cal });
    const [{ id: A }, { id: B }] = await rpc("a_creer_participants", { code: "code-test", p_session: s.id, n: 2 });
    // Dés et premier joueur imposés dans la partie rapide (qui se joue entièrement dans le navigateur).
    const forcer = (page, des) => page.evaluate((d) => { const C = window.QuotidienChevaux; window.__des = d; if (!C.__creer) { C.__creer = C.creer; C.creer = (o) => C.__creer(Object.assign({}, o, { premier: 0 })); }
      C.tirerDe = () => window.__des.length ? window.__des.shift() : 1; }, des);
    const solo = (page, pid) => page.evaluate((p) => window.QuotidienChevaux.lire(p).solo, pid);

    console.log("1. Onglet Jeux et accueil des petits chevaux");
    const { page: pa } = await nouveau();
    await pa.goto(`${BASE}/?p=${A}`); await pa.waitForSelector("#nav-bas:not(.hidden)");
    await pa.click('#nav-bas [data-ecran="jeux"]'); await pa.waitForSelector("#jeu-chevaux-btn");
    const carte = await pa.locator("#jeu-chevaux").innerText();
    ok(/Petits chevaux/.test(carte) && /Fais un 6 pour sortir/.test(carte) && /de 2 à 4 entre amis/.test(carte), "onglet Jeux : carte « Petits chevaux » dans « Entre amis »");
    ok(/Retrouve tes amis/.test(await pa.locator(".bande-amis").innerText()), "onglet Jeux : bande « amis » avec l'accès à la liste");
    await capture(pa, "chevaux_0_onglet_jeux.png");
    await pa.click("#jeu-chevaux-btn"); await pa.waitForSelector("#ch-solo");
    const acc = await texte(pa);
    ok(/Il faut un 6 pour sortir/.test(acc) && /renvoie à son écurie/.test(acc) && /nombre exact/.test(acc) && /trois 6 de suite/i.test(acc), "règles affichées (6 pour sortir, prise, nombre exact, trois 6)");
    ok(/des robots 🤖/.test(acc) || /robots/.test(acc), "les adversaires de la partie rapide sont annoncés comme des robots");
    await pa.waitForTimeout(300); await capture(pa, "chevaux_1_accueil.png");

    console.log("2. Partie rapide contre un robot");
    await pa.click("#ecran-chevaux details summary"); await pa.click('[data-reglage="adversaires"] button[data-v="1"]');
    ok(/1 adversaire, 2 chevaux/.test(await texte(pa)), "réglage : 1 adversaire, 2 chevaux chacun");
    await forcer(pa, [3, 6, 2, 6, 5, 1, 6]);
    await pa.click("#ch-solo"); await pa.waitForSelector("#ch-plateau");
    ok((await pa.locator(".ch-pion").count()) === 4 && (await pa.locator(".ch-joueur").count()) === 2 && /🤖/.test(await pa.locator(".ch-joueur").nth(1).innerText()), "plateau : 4 chevaux, 2 joueurs, l'adversaire est marqué 🤖");
    ok(await pa.locator("#nav-bas").isHidden(), "pendant la partie, la barre de navigation s'efface");
    await pa.waitForSelector("#ch-de.a-toi:not([disabled])");
    ok(/À toi/.test(await pa.locator("#ch-msg").innerText()), "à moi de jouer : le dé m'appelle");
    await capture(pa, "chevaux_2_debut.png");
    await lancer(pa);
    await attendre(pa, /aucun cheval ne peut bouger/);
    ok(true, "un 3 sans cheval sorti : le tour passe");
    // Le robot fait 6 (il sort un cheval), rejoue 2, puis c'est à moi : 6 (un seul coup possible : sortie), puis 5.
    await pa.waitForSelector("#ch-de.a-toi:not([disabled])", { timeout: 15000 });
    let e1 = (await solo(pa, A)).etat;
    ok(e1.pions[1].includes(2) && e1.tour === 0, "le robot a fait 6 puis 2 : son cheval est sorti et a avancé de 2");
    await lancer(pa); await attendre(pa, /Encore à toi/, "ecran-chevaux", 8000);
    e1 = (await solo(pa, A)).etat;
    ok(e1.pions[0][0] === 0 && e1.tour === 0 && e1.six === 1, "j'ai fait 6 : mon cheval sort de l'écurie, et je rejoue");
    await lancer(pa); // 5 : un seul cheval peut bouger, il avance d'office ; le robot joue 1, puis c'est de nouveau à moi
    await pa.waitForFunction((p) => { const s = window.QuotidienChevaux.lire(p).solo; return s.etat.tour === 0 && s.etat.pions[1].includes(3) && !document.querySelector("#ch-de").disabled; }, A, { timeout: 15000 });
    await lancer(pa);
    await pa.waitForFunction(() => document.querySelectorAll("#ch-choix [data-pion]").length === 2, null, { timeout: 15000 });
    e1 = (await solo(pa, A)).etat;
    ok(e1.pions[0][0] === 5 && e1.de === 6, "5 puis, au tour suivant, un 6 : deux coups possibles, le jeu me laisse choisir");
    const choix = await pa.locator("#ch-choix").innerText();
    ok(/Sortir un cheval/.test(choix) && /Avancer de 6/.test(choix) && (await pa.locator(".ch-pion.jouable").count()) === 2, "choix proposé en boutons et sur les chevaux (sortir un cheval, ou avancer de 6)");
    await capture(pa, "chevaux_3_choix.png");
    await pa.click('#ch-choix [data-pion="1"]');
    await pa.waitForFunction((p) => { const s = window.QuotidienChevaux.lire(p).solo; return s && s.etat.pions[0][1] === 0; }, A);
    ok(true, "le cheval choisi sort de l'écurie");

    console.log("3. Reprise, prise et victoire");
    await pa.click("#ch-quitter"); await pa.waitForSelector("#ch-reprendre");
    ok(/Reprendre ma partie/.test(await texte(pa)), "partie quittée : elle est gardée, « Reprendre ma partie »");
    await pa.reload(); await pa.waitForSelector("#nav-bas:not(.hidden)");
    await pa.click('#nav-bas [data-ecran="jeux"]'); await pa.waitForSelector("#jeu-chevaux-btn");
    ok(/reprends-la/.test(await pa.locator("#jeu-chevaux").innerText()), "après rechargement, la carte propose de reprendre la partie");
    // Position imposée : mon cheval à 2 cases d'un cheval du robot (hors case sûre).
    await pa.evaluate((p) => { const C = window.QuotidienChevaux, s = C.lire(p).solo; Object.assign(s.etat, { pions: [[27, 5], [3, -1]], tour: 0, de: null, six: 0 }); C.garderSolo(p, s); }, A);
    await pa.click("#jeu-chevaux-btn"); await pa.waitForSelector("#ch-reprendre"); await forcer(pa, [2, 1, 1, 1]);
    await pa.click("#ch-reprendre"); await pa.waitForSelector("#ch-de.a-toi:not([disabled])");
    await lancer(pa); await pa.waitForSelector('#ch-choix [data-pion]');
    ok(/prendre/.test(await pa.locator("#ch-choix").innerText()), "le bouton annonce la prise possible");
    await pa.click('#ch-choix [data-pion="0"]');
    await attendre(pa, /à l'écurie ! Tu rejoues/);
    e1 = (await solo(pa, A)).etat;
    ok(e1.pions[1][0] === -1 && e1.pions[0][0] === 29 && e1.tour === 0, "prise : le cheval du robot retourne à l'écurie, et je rejoue");
    await capture(pa, "chevaux_4_prise.png");
    await pa.evaluate(() => { window.__des = [2]; });
    await pa.click("#ch-quitter"); await pa.waitForSelector("#ch-reprendre");
    await pa.evaluate((p) => { const C = window.QuotidienChevaux, s = C.lire(p).solo; Object.assign(s.etat, { pions: [[56, 54], [3, -1]], tour: 0, de: null, six: 0 }); C.garderSolo(p, s); }, A);
    await pa.click("#ch-reprendre"); await pa.waitForSelector("#ch-de.a-toi:not([disabled])");
    await lancer(pa); await pa.waitForSelector("#ch-rejouer", { timeout: 8000 });
    ok(/Victoire/.test(await texte(pa)) && /2\/2 à la maison/.test(await texte(pa)), "le dernier cheval rentre avec le nombre exact : victoire et classement");
    ok(await pa.evaluate((p) => { const l = window.QuotidienChevaux.lire(p); return l.parties === 1 && l.victoires === 1 && !l.solo; }, A), "la partie est comptée (1 partie, 1 victoire), plus de partie à reprendre");
    await capture(pa, "chevaux_5_victoire.png");

    console.log("4. Amis : lien d'ami, en ligne / hors ligne, ajout par code");
    await pa.click("#ch-vers-salon"); await pa.waitForSelector("#ch-solo");
    await pa.click('#ch-amis [data-ecran="amis"]'); await pa.waitForSelector("#amis-form-profil");
    await pa.fill("#amis-champ-pseudo", "Alice"); await pa.click("#amis-form-profil button[type=submit]"); await pa.waitForSelector("#amis-code");
    const CODE_A = (await pa.locator("#amis-code").innerText()).trim();
    ok(/^[A-Z0-9]{6}$/.test(CODE_A) && (await pa.inputValue("#ecran-amis .linkbox input")) === `${BASE}/?ami=${CODE_A}`, "profil créé : code d'ami à 6 caractères et lien ?ami=CODE");
    ok(/Pas encore d'ami/.test(await texte(pa, "ecran-amis")), "liste vide : on explique comment ajouter un ami");
    const { page: pb } = await nouveau();
    await pb.goto(`${BASE}/?p=${B}`); await pb.waitForSelector("#nav-bas:not(.hidden)");
    await pb.goto(`${BASE}/?ami=${CODE_A}`); await pb.waitForSelector("#amis-form-profil");
    ok(/accepter l'invitation de ton ami/.test(await texte(pb, "ecran-amis")), "participant arrivé par un lien d'ami : il choisit d'abord son pseudo");
    await pb.fill("#amis-champ-pseudo", "Bob"); await pb.click("#amis-form-profil button[type=submit]");
    await attendre(pb, /Alice/, "ecran-amis");
    ok(/1 en ligne sur 1 ami/.test(await texte(pb, "ecran-amis")) && (await pb.locator(".amis-liste .pastille.on").count()) === 1, "Bob : Alice est dans ses amis, en ligne");
    await attendre(pa, /Bob/, "ecran-amis", 9000);
    ok(/1 en ligne sur 1 ami/.test(await texte(pa, "ecran-amis")) && (await pa.locator('[data-jouer]').count()) === 1, "Alice : Bob est apparu tout seul dans sa liste, en ligne, avec le bouton « Jouer »");
    await capture(pa, "amis_1_liste.png");
    // Visiteur (ne participe pas au test) arrivé par le lien d'ami.
    const nbParticipants = (await db()).participants.length;
    const { page: pc } = await nouveau();
    await pc.goto(`${BASE}/?ami=${CODE_A}`); await pc.waitForSelector("#amis-form-profil");
    ok(await pc.locator("#nav-bas").isHidden() && /Petits chevaux et amis/.test(await pc.locator("footer").innerText()), "visiteur arrivé par un lien d'ami : pas de barre de navigation, bas de page dédié");
    await pc.fill("#amis-champ-pseudo", "Chloé"); await pc.click("#amis-form-profil button[type=submit]");
    await attendre(pc, /Alice/, "ecran-amis");
    ok((await db()).participants.length === nbParticipants, "le visiteur n'est pas inscrit au test");
    await attendre(pa, /2 en ligne sur 2 amis/, "ecran-amis", 9000);
    ok((await pa.locator("#amis-tous").count()) === 1, "Alice : 2 amis en ligne, bouton « Partie avec les 2 amis en ligne »");
    // Bob quitte la page : Alice le voit hors ligne.
    await pb.goto("about:blank");
    await attendre(pa, /hors ligne · vu à l'instant/, "ecran-amis", 12000);
    ok(/1 en ligne sur 2 amis/.test(await texte(pa, "ecran-amis")) && !!(await db()).amis_profils.find(x => x.pseudo === "Bob").parti_le, "Bob ferme Quotidien : il passe « hors ligne » chez Alice en quelques secondes");
    await capture(pa, "amis_2_hors_ligne.png");
    await pa.fill("#amis-champ-code", "ZZZZZZ"); await pa.click("#amis-form-code button[type=submit]");
    await attendre(pa, /n'existe pas/, "ecran-amis");
    await pa.fill("#amis-champ-code", CODE_A); await pa.click("#amis-form-code button[type=submit]");
    await attendre(pa, /ton propre code/, "ecran-amis");
    ok(true, "ajout par code : code inconnu et code personnel refusés avec un message clair");
    await pb.goto(`${BASE}/?p=${B}`); await pb.waitForSelector("#nav-bas:not(.hidden)");
    await attendre(pa, /2 en ligne sur 2 amis/, "ecran-amis", 12000);
    ok(true, "Bob revient : il repasse en ligne (sans rouvrir l'écran des amis)");

    console.log("5. Partie entre amis en un geste");
    await pa.click("#amis-tous"); await pa.waitForSelector("#ch-lancer");
    const CODE = (await pa.locator("#ch-code").innerText()).trim();
    ok(/tu es l'hôte/i.test(await texte(pa)) && /Salon de Alice/.test(await texte(pa)) && (await pa.inputValue("#ecran-chevaux .linkbox input")) === `${BASE}/?chevaux=${CODE}`, "salon créé d'un geste : Alice est l'hôte, lien ?chevaux=CODE");
    ok((await db()).amis_invitations.filter(i => i.code === CODE && i.etat === "envoyee").length === 2, "les 2 amis en ligne sont invités");
    await pb.waitForSelector("#invitation:not(.hidden)", { timeout: 14000 });
    ok(/Alice t'invite aux petits chevaux/.test(await pb.locator("#invitation").innerText()), "Bob, resté sur l'accueil, reçoit l'invitation en bandeau");
    await capture(pb, "amis_3_invitation.png");
    await pb.click("#inv-oui"); await attendre(pb, /lance la partie/);
    ok(/Alice/.test(await texte(pb)) && await pb.locator("#invitation").isHidden(), "Bob rejoint le salon sans formulaire (pseudo de son profil)");
    await pc.waitForSelector("#invitation:not(.hidden)", { timeout: 14000 });
    await pc.click("#inv-oui"); await attendre(pc, /lance la partie/);
    ok(/tu joues seulement aux petits chevaux/.test(await texte(pc)), "le visiteur rejoint aussi, avec sa mention dédiée");
    await attendre(pa, /3\/4 joueurs/);
    ok((await pa.locator("#ecran-chevaux .amis-liste .tag").count()) >= 2 && /Ami ✓/.test(await texte(pa)), "salle d'attente : les joueurs, leur présence, « Ami ✓ »");
    // Bob et Chloé ne sont pas amis : demande depuis le salon, acceptée depuis le salon.
    await pb.waitForSelector('[data-ami="Chloé"]'); await pb.click('[data-ami="Chloé"]');
    await attendre(pb, /Demande envoyée/);
    await pc.waitForFunction(() => { const b = document.querySelector('[data-ami="Bob"]'); return b && /Accepter en ami/.test(b.textContent); }, null, { timeout: 8000 });
    ok(true, "Chloé voit la demande de Bob dans le salon");
    await pc.click('[data-ami="Bob"]');
    await pc.waitForFunction(() => document.querySelectorAll("#ecran-chevaux .amis-liste .tag").length === 2, null, { timeout: 8000 });
    ok((await db()).amis_liens.filter(l => l.etat === "ok").length === 3, "demande acceptée : Bob et Chloé sont amis");
    await pa.click('[data-reglage="total"] button[data-v="4"]');
    ok(/3 joueurs \+ 1 robot/.test(await texte(pa)), "l'hôte complète la table : 3 joueurs + 1 robot");
    await capture(pa, "chevaux_6_salon.png");

    console.log("6. Partie en salon : le serveur tire le dé");
    await pa.click("#ch-lancer");
    await Promise.all([pa, pb, pc].map(p => p.waitForSelector("#ch-plateau", { timeout: 8000 })));
    ok((await pa.locator(".ch-joueur").count()) === 4 && /🤖/.test(await pa.locator(".ch-joueur").nth(3).innerText()), "la partie démarre chez les 3 joueurs ; le 4e siège est un robot marqué 🤖");
    // Tour et dés imposés : Alice 3 (passe), Bob 6 (sort) puis 2, Chloé 4 (passe), robot 5 (passe).
    await outil(`/__test/chevaux_des?code=${CODE}&des=3,6,2,4,5`);
    await outil(`/__test/chevaux_etat?code=${CODE}`, { tour: 0, n: 1 });
    await pa.waitForSelector("#ch-de.a-toi:not([disabled])", { timeout: 8000 });
    ok(/va lancer le dé/.test(await pb.locator("#ch-msg").innerText()) && await pb.locator("#ch-de").isDisabled(), "chez Bob : c'est à Alice, son dé est bloqué");
    await lancer(pa);
    await pb.waitForSelector("#ch-de.a-toi:not([disabled])", { timeout: 8000 });
    await lancer(pb);
    await pb.waitForSelector("#ch-de.a-toi:not([disabled])", { timeout: 8000 });
    let d = await db(), sl = d.chevaux_salons.find(x => x.code === CODE);
    ok(sl.etat.pions[1][0] === 0 && sl.etat.tour === 1 && sl.etat.six === 1, "Bob fait 6 : son cheval sort (coup unique joué d'office), il rejoue");
    await lancer(pb);
    await pc.waitForSelector("#ch-de.a-toi:not([disabled])", { timeout: 8000 });
    await capture(pc, "chevaux_7_partie_salon.png");
    await lancer(pc);
    // Le robot joue tout seul (serveur), puis c'est de nouveau à Alice.
    await pa.waitForSelector("#ch-de.a-toi:not([disabled])", { timeout: 15000 });
    d = await db(); sl = d.chevaux_salons.find(x => x.code === CODE);
    ok(sl.etat.tour === 0 && sl.etat.pions[1][0] === 2 && sl.journal.filter(e => e.j === 3).length === 1, "le robot a joué son tour sans intervention ; retour à Alice");
    // Prise : Alice à 2 cases d'un cheval de Bob.
    await outil(`/__test/chevaux_des?code=${CODE}&des=2,1,1,1,1,1,1,1`);
    await outil(`/__test/chevaux_etat?code=${CODE}`, { pions: [[9, -1], [50, -1], [-1, -1], [-1, -1]], tour: 0, de: null, six: 0, n: 100 });
    await pa.waitForFunction(() => /^À toi|Encore à toi/.test(document.querySelector("#ch-msg").textContent) && !document.querySelector("#ch-de").disabled, null, { timeout: 8000 });
    await pa.waitForTimeout(1200); // les trois téléphones se calent sur la position imposée
    await lancer(pa);
    await attendre(pb, /Alice renvoie toi à l'écurie/, "ecran-chevaux", 8000);
    d = await db(); sl = d.chevaux_salons.find(x => x.code === CODE);
    ok(sl.etat.pions[1][0] === -1 && sl.etat.pions[0][0] === 11 && sl.etat.tour === 0, "prise en salon : le cheval de Bob retourne à l'écurie, Alice rejoue ; Bob le voit");
    await capture(pb, "chevaux_8_prise_salon.png");
    // Pilote automatique : Chloé laisse passer deux fois son tour.
    for (let k = 0; k < 2; k++) {
      await outil(`/__test/chevaux_etat?code=${CODE}`, { tour: 2, de: null, six: 0, n: 200 + k * 50 });
      await outil(`/__test/chevaux_temps?code=${CODE}&ms=31000`);
      for (let i = 0; i < 40; i++) { const m = (await db()).chevaux_membres.find(x => x.salon === CODE && x.pseudo === "Chloé"); if (m.retards > k || m.auto) break; await pa.waitForTimeout(250); }
    }
    await attendre(pc, /Pilote automatique/, "ecran-chevaux", 8000);
    ok((await db()).chevaux_membres.find(x => x.pseudo === "Chloé" && x.salon === CODE).auto === true, "deux tours laissés passer : Chloé passe en pilote automatique (un robot joue pour elle)");
    await pc.click("#ch-main");
    await pc.waitForFunction(() => !document.querySelector("#ch-main"), null, { timeout: 8000 });
    ok((await db()).chevaux_membres.find(x => x.pseudo === "Chloé" && x.salon === CODE).auto === false, "« Reprendre la main » : Chloé rejoue elle-même");
    // Victoire d'Alice.
    await outil(`/__test/chevaux_des?code=${CODE}&des=2`);
    await outil(`/__test/chevaux_etat?code=${CODE}`, { pions: [[56, 54], [3, -1], [-1, -1], [-1, -1]], tour: 0, de: null, six: 0, n: 400 });
    await pa.waitForFunction(() => /^À toi|Encore à toi/.test(document.querySelector("#ch-msg").textContent) && !document.querySelector("#ch-de").disabled, null, { timeout: 8000 });
    await pa.waitForTimeout(1200);
    await lancer(pa);
    await Promise.all([pa, pb, pc].map(p => p.waitForSelector("#ch-vers-attente", { timeout: 9000 })));
    ok(/Victoire/.test(await texte(pa)) && /Alice gagne la partie/.test(await texte(pb)), "Alice rentre son dernier cheval : victoire annoncée chez tous");
    d = await db();
    ok(d.chevaux_membres.find(x => x.pseudo === "Alice" && x.salon === CODE).victoires === 1 && d.chevaux_membres.filter(x => x.salon === CODE).every(x => x.parties === 1), "le salon compte la partie et la victoire");
    await capture(pb, "chevaux_9_fin_salon.png");
    await pa.click("#ch-vers-attente"); await pa.waitForSelector("#ch-lancer");
    ok(/Partie 1 : Alice gagne/.test(await texte(pa)) && /Lancer la partie 2/.test(await texte(pa)), "retour au salon : résultat de la partie 1, l'hôte peut lancer la partie 2");

    console.log("7. Visiteur par le lien du salon, liens inconnus, démo, mesures du test");
    const { page: pd } = await nouveau();
    await pd.goto(`${BASE}/?chevaux=${CODE}`); await pd.waitForSelector("#ch-form-rejoindre");
    ok(/tu joues seulement aux petits chevaux/.test(await texte(pd)) && await pd.locator("#nav-bas").isHidden() && /Salon de Alice/.test(await texte(pd)), "visiteur arrivé par le lien du salon : nom du salon, mention dédiée, pas de barre");
    await pd.fill("#ch-champ-pseudo", "Alice"); await pd.click("#ch-form-rejoindre button[type=submit]");
    await attendre(pd, /déjà pris/);
    await pd.fill("#ch-champ-pseudo", "Dédé"); await pd.click("#ch-form-rejoindre button[type=submit]");
    await attendre(pd, /lance la partie/);
    ok((await db()).participants.length === nbParticipants && (await db()).chevaux_membres.filter(x => x.salon === CODE).length === 4, "il rejoint le salon (4/4) sans être inscrit au test");
    const { page: pe } = await nouveau();
    await pe.goto(`${BASE}/?chevaux=${CODE}`); await attendre(pe, /complet/);
    ok((await pe.locator("#ch-form-rejoindre").count()) === 0, "salon complet (4 joueurs) : pas de formulaire");
    await pe.goto(`${BASE}/?chevaux=ZZZZZZ`); await attendre(pe, /Salon introuvable/);
    await pe.click("#ch-retour"); await pe.waitForSelector("#ch-solo");
    ok(await pe.locator("#nav-bas").isHidden(), "lien inconnu : « Salon introuvable », puis accueil des petits chevaux (sans le reste du jeu)");
    // Bouton « retour » du téléphone pendant une partie de salon : on reste dans la partie.
    await pa.click("#ch-lancer"); await attendre(pb, /partie 2/i); await pa.waitForSelector("#ch-plateau");
    ok((await pb.locator(".ch-joueur").count()) === 4 && !/🤖/.test(await pb.locator(".ch-joueurs").innerText()), "partie 2 : 4 joueurs, plus de robot (Dédé a pris la place)");
    await pb.goBack(); await pb.waitForTimeout(400);
    ok((await pb.locator("#ch-plateau").count()) === 1, "geste « retour » pendant une partie de salon : la partie reste à l'écran");
    const ev = (await db()).evenements;
    const mini = ev.filter(e => e.type === "minijeu" && ["chevaux", "amis"].includes((e.donnees || {}).jeu));
    ok(mini.length > 0 && mini.every(e => [A, B].includes(e.participant_id)) && ev.filter(e => !["minijeu", "visite"].includes(e.type) && /chevaux|amis/.test(JSON.stringify(e.donnees || {}))).length === 0,
      "mesures : seulement des traces « minijeu » pour les participants, rien pour les visiteurs");
    ok(["solo_debut", "solo_fin", "salon_cree", "partie_lancee", "partie_finie"].every(a => mini.some(e => e.donnees.action === a)), "traces attendues : solo_debut, solo_fin, salon_cree, partie_lancee, partie_finie");
    const avant = ev.length;
    const { page: pdm } = await nouveau();
    await pdm.goto(`${BASE}/?demo=1`); await pdm.waitForSelector("#nav-bas:not(.hidden)");
    await pdm.click('#nav-bas [data-ecran="jeux"]'); await pdm.click("#jeu-chevaux-btn"); await pdm.click("#ch-solo"); await pdm.waitForSelector("#ch-plateau");
    ok((await pdm.locator(".ch-pion").count()) === 8 && (await db()).evenements.length === avant, "démo : la partie rapide se joue (4 joueurs par défaut), aucun événement envoyé");

    ok(erreurs.length === 0, "aucune erreur JavaScript " + erreurs.join(" | "));
  } catch (e) { console.error(e); if (erreurs.length) console.error("Erreurs JavaScript :", erreurs); if (process.env.DEBOGAGE) { const z = await db(); console.error(JSON.stringify(z.chevaux_membres), JSON.stringify(z.chevaux_salons.map(x => [x.etat, x.tour_le, x.agir_le]))); } if (process.env.DEBOGAGE) for (const c of browser.contexts()) for (const pg of c.pages()) console.error("--- " + pg.url() + "\n" + await pg.locator("main").innerText().catch(() => "")); echecs++; }
  finally {
    await browser.close(); srv.kill();
    console.log(echecs ? `${echecs} échec(s)` : "Petits chevaux et amis : tous les tests passent.");
    process.exit(echecs ? 1 : 0);
  }
})();
