// Tests de bout en bout des PETITS CHEVAUX et des AMIS (Playwright, émulation iPhone) : partie rapide contre un robot
// (1 ou 6 pour sortir, choix du cheval, prise, reprise, victoire, sons), liste d'amis (demande par lien ou par code, acceptée
// ou refusée, en ligne / hors ligne), partie entre amis en un geste (invitation reçue où que soit l'ami), salon à
// 3 téléphones + 1 robot (dé tiré par le serveur, réactions, prise, victoire, pilote automatique), visiteur non
// participant, mesures du test non contaminées, petit bac et Défi entre amis, ami hors ligne, interrupteur « essai »,
// discussion du salon (messages, insultes masquées par le serveur, annonce sur le plateau).
// Lancer : node tests/test_chevaux_parcours.js
const { chromium, devices } = require("playwright");
const { spawn } = require("child_process");
const path = require("path");
const PORT = 8784, BASE = `http://localhost:${PORT}`;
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
// Toucher un de ses chevaux ; attendre que ce soit à moi de choisir.
const toucher = async (page, j, i) => { await page.waitForSelector(`#ch-p-${j}-${i}.jouable:not([disabled])`, { timeout: 15000 }); await page.locator(`#ch-p-${j}-${i}`).click({ force: true }); };
const capture = (page, nom) => page.screenshot({ path: path.join(CAPT, nom), fullPage: true });

// « Quitter » puis « Oui » : accueil (« Parties en cours »), puis la page des petits chevaux, qui propose de reprendre.
const quitterCh = async (p) => { await p.click("#ch-quitter"); await p.click("#quitter-oui"); await p.waitForSelector("#parties-en-cours"); await p.click("#btn-chevaux"); await p.waitForSelector("#ch-reprendre"); };
(async () => {
  const srv = spawn("node", [path.join(__dirname, "serveur_test.js")], { env: { ...process.env, PORT: String(PORT) }, stdio: "inherit" });
  await new Promise(r => setTimeout(r, 800));
  const browser = await chromium.launch();
  const erreurs = [];
  const nouveau = async () => {
    const ctx = await browser.newContext({ ...devices["iPhone 13"], permissions: ["clipboard-read", "clipboard-write"] });
    await ctx.addInitScript(() => { try { localStorage.setItem("quotidien_regles_vues", "true"); localStorage.setItem("quotidien_regles_vues_demo", "true"); delete Navigator.prototype.share; } catch (e) {}
      try { const AC = window.AudioContext || window.webkitAudioContext, creer = AC.prototype.createOscillator; window.__notes = 0; AC.prototype.createOscillator = function () { window.__notes++; return creer.apply(this, arguments); }; } catch (e) {} });
    const page = await ctx.newPage();
    page.on("pageerror", e => erreurs.push(String(e)));
    page.on("console", m => { if (m.type() === "error" && !/401/.test(m.text())) erreurs.push(m.text()); });
    return { ctx, page };
  };
  require("fs").mkdirSync(CAPT, { recursive: true });
  try {
    const cal = {}; G.forEach((g, i) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + i); cal[new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(d)] = g.id; });
    const s = await rpc("a_creer_session", { code: "code-test", p_nom: "Chevaux", p_calendrier: cal });
    const [{ id: A }, { id: B }, { id: C }] = await rpc("a_creer_participants", { code: "code-test", p_session: s.id, n: 3 });
    // Dés et premier joueur imposés dans la partie rapide (qui se joue entièrement dans le navigateur).
    const forcer = (page, des) => page.evaluate((d) => { const C = window.QuotidienChevaux; window.__des = d; if (!C.__creer) { C.__creer = C.creer; C.creer = (o) => C.__creer(Object.assign({}, o, { premier: 0 })); }
      C.tirerDe = () => window.__des.length ? window.__des.shift() : 1; }, des);
    const onglet = (page) => page.evaluate(() => { const b = document.querySelector("#nav-bas button.on"); return b && b.dataset.ecran; });
    const solo = (page, pid) => page.evaluate((p) => window.QuotidienChevaux.lire(p).solo, pid);

    console.log("1. Onglet Jeux et accueil des petits chevaux");
    const { page: pa } = await nouveau();
    await pa.goto(`${BASE}/?p=${A}`); await pa.waitForSelector("#nav-bas:not(.hidden)");
    await pa.click('#nav-bas [data-ecran="accueil"]'); await pa.waitForSelector("#btn-chevaux");
    const carte = await pa.locator("#carte-chevaux").innerText();
    ok(/Petits chevaux/.test(carte) && /Seul ou entre amis/.test(carte), "accueil : tuile « Petits chevaux » (seul ou entre amis)");
    await capture(pa, "chevaux_0_accueil_tuile.png");
    await pa.click("#btn-chevaux"); await pa.waitForSelector("#ch-solo");
    const acc = await texte(pa);
    ok(await onglet(pa) === "accueil" && !/Retour aux jeux/.test(acc) && await pa.locator("#btn-quitter").isVisible(), "ouverts par leur tuile, les petits chevaux restent dans l'onglet Accueil ; le retour est en haut");
    ok(/Il faut un 1 ou un 6 pour sortir/.test(acc) && /Seul le 6 fait rejouer/.test(acc) && /renvoie à son écurie/.test(acc) && /nombre exact/.test(acc) && /trois 6 de suite/i.test(acc), "règles affichées (1 ou 6 pour sortir, prise, nombre exact, trois 6)");
    ok(/des robots 🤖/.test(acc) || /robots/.test(acc), "les adversaires de la partie rapide sont annoncés comme des robots");
    await pa.waitForTimeout(300); await capture(pa, "chevaux_1_accueil.png");

    console.log("2. Partie rapide contre un robot");
    await pa.click("#ecran-chevaux details summary"); await pa.click('[data-reglage="adversaires"] button[data-v="1"]');
    ok(/1 adversaire, 2 chevaux/.test(await texte(pa)), "réglage : 1 adversaire, 2 chevaux chacun");
    await forcer(pa, [3, 6, 2, 6, 5, 1, 1, 2, 6]);
    await pa.click("#ch-solo"); await pa.waitForSelector("#ch-plateau");
    ok((await pa.locator(".ch-pion").count()) === 4 && (await pa.locator(".ch-joueur").count()) === 2 && /🤖/.test(await pa.locator(".ch-joueur").nth(1).innerText()), "plateau : 4 chevaux, 2 joueurs, l'adversaire est marqué 🤖");
    ok(await pa.locator("#nav-bas").isHidden(), "pendant la partie, la barre de navigation s'efface");
    await pa.waitForSelector("#ch-de.a-toi:not([disabled])");
    ok(/À toi/.test(await pa.locator("#ch-msg").innerText()), "à moi de jouer : le dé m'appelle");
    await capture(pa, "chevaux_2_debut.png");
    await lancer(pa);
    await attendre(pa, /aucun cheval ne peut bouger/);
    ok(true, "un 3 sans cheval sorti : le tour passe");
    // Le robot fait 6 (il sort un cheval), rejoue 2, puis c'est à moi : 6 (je choisis qui sort), puis 5.
    await pa.waitForSelector("#ch-de.a-toi:not([disabled])", { timeout: 15000 });
    let e1 = (await solo(pa, A)).etat;
    ok(e1.pions[1].includes(2) && e1.tour === 0, "le robot a fait 6 puis 2 : son cheval est sorti et a avancé de 2");
    await lancer(pa); await pa.waitForSelector(".ch-pion.jouable:not([disabled])", { timeout: 8000 });
    ok((await pa.locator(".ch-pion.jouable").count()) === 2 && (await pa.locator("#ch-choix button").count()) === 0 && /touche le cheval que tu veux sortir/.test(await pa.locator("#ch-msg").innerText()),
      "un 6 : mes deux chevaux peuvent sortir, rien n'est joué ni proposé à ma place, je touche celui que je veux");
    await toucher(pa, 0, 1); await attendre(pa, /Encore à toi/, "ecran-chevaux", 8000);
    e1 = (await solo(pa, A)).etat;
    ok(e1.pions[0].join() === "-1,0" && e1.tour === 0 && e1.six === 1, "le cheval que j'ai touché (le 2e) sort de l'écurie, et je rejoue");
    // 5 : un seul cheval peut bouger, il avance d'office. On relève ses cases pendant qu'il avance.
    await pa.evaluate(() => { const el = document.getElementById("ch-p-0-1"); window.__arrets = []; window.__traces = 0; let avant = el.style.left + el.style.top;
      window.__suivi = setInterval(() => { const c = el.style.left + el.style.top; window.__traces = Math.max(window.__traces, document.querySelectorAll(".ch-trace").length);
        if (c !== avant) { window.__arrets.push(performance.now()); avant = c; } }, 10); });
    await lancer(pa);
    await pa.waitForFunction(() => window.__arrets.length >= 5, null, { timeout: 8000 });
    const arrets = await pa.evaluate(() => window.__arrets.slice(0, 5)), ecarts = arrets.slice(1).map((t, i) => t - arrets[i]);
    ok(ecarts.length === 4 && ecarts.every(x => x > 230 && x < 900), `un 5, un seul cheval possible : il avance tout seul et s'arrête sur chacune des 5 cases (${ecarts.map(x => Math.round(x)).join(", ")} ms d'une case à l'autre)`);
    await capture(pa, "chevaux_13_mouvement.png");
    await pa.waitForFunction(() => !document.querySelector(".ch-trace"), null, { timeout: 8000 });
    ok((await pa.evaluate(() => { clearInterval(window.__suivi); return window.__traces; })) === 5, "il laisse sa trace sur les cases quittées, effacée à l'arrivée");
    // Le robot joue 1 : il a le choix entre sortir et avancer. Puis 1 pour moi : le second cheval peut sortir aussi.
    await pa.waitForFunction((p) => { const s = window.QuotidienChevaux.lire(p).solo; return s.etat.tour === 0 && s.etat.n > 8 && !document.querySelector("#ch-de").disabled; }, A, { timeout: 15000 });
    await lancer(pa);
    await pa.waitForFunction(() => document.querySelectorAll(".ch-pion.jouable:not([disabled])").length === 2, null, { timeout: 15000 });
    e1 = (await solo(pa, A)).etat;
    ok(e1.pions[0].join() === "-1,5" && e1.de === 1, "au tour suivant, un 1 : sortir un cheval ou avancer de 1, le jeu me laisse choisir");
    ok((await pa.locator("#ch-choix button").count()) === 0 && /Cheval 1 : sortir de l'écurie/.test(await pa.getAttribute("#ch-p-0-0", "aria-label")) && /Cheval 2 : avancer de 1/.test(await pa.getAttribute("#ch-p-0-1", "aria-label")), "pas de bouton de proposition ; un lecteur d'écran annonce ce que ferait chaque cheval");
    await capture(pa, "chevaux_3_choix.png");
    await pa.locator("#ch-p-0-0").focus(); await pa.keyboard.press("Enter");
    await pa.waitForFunction((p) => { const s = window.QuotidienChevaux.lire(p).solo; return s && s.etat.pions[0].join() === "0,5"; }, A);
    ok((await solo(pa, A)).etat.tour === 1, "le cheval choisi (au clavier) sort avec un 1 ; le 1 ne fait pas rejouer");

    console.log("3. Reprise, prise et victoire");
    // Quatre chevaux, un 3 : deux peuvent avancer, deux restent à l'écurie. Le toucher vaut pour le plus proche de mes chevaux.
    await quitterCh(pa);
    const avant4 = await solo(pa, A);
    await pa.evaluate((p) => { const C = window.QuotidienChevaux, s = C.lire(p).solo; Object.assign(s.etat, { nb: 4, pions: [[2, 20, -1, -1], [-1, -1, -1, -1]], tour: 0, de: 3, six: 0 }); C.garderSolo(p, s); }, A);
    await pa.click("#ch-reprendre"); await pa.waitForSelector(".ch-pion.jouable:not([disabled])");
    ok((await pa.locator(".ch-pion.jouable").count()) === 2, "4 chevaux, un 3 : les deux qui peuvent avancer sont entourés");
    const milieu = async (i) => { const b = await pa.locator(`#ch-p-0-${i}`).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
    await pa.mouse.click(...await milieu(2));
    ok(/il faut un 1 ou un 6 pour sortir ce cheval/.test(await pa.locator("#ch-msg").innerText()) && (await solo(pa, A)).etat.de === 3, "toucher un cheval qui ne peut pas bouger : on m'explique pourquoi, aucun autre n'avance");
    const [mx, my] = await milieu(0); await pa.mouse.click(mx + 14, my + 12);
    await pa.waitForFunction((p) => window.QuotidienChevaux.lire(p).solo.etat.pions[0][0] === 5, A);
    ok(true, "toucher juste à côté d'un cheval suffit");
    await quitterCh(pa);
    await pa.evaluate(([p, s]) => window.QuotidienChevaux.garderSolo(p, s), [A, avant4]);
    await pa.click("#ch-reprendre"); await pa.waitForSelector("#ch-plateau");
    await quitterCh(pa);
    ok(/Reprendre ma partie/.test(await texte(pa)), "partie quittée : elle est gardée, « Reprendre ma partie »");
    await pa.reload(); await pa.waitForSelector("#nav-bas:not(.hidden)");
    await pa.click('#nav-bas [data-ecran="accueil"]'); await pa.waitForSelector("#btn-chevaux");
    ok(/Partie en cours/.test(await pa.locator("#carte-chevaux").innerText()), "après rechargement, la tuile dit qu'une partie est en cours");
    // Position imposée : mon cheval à 2 cases d'un cheval du robot (hors case sûre).
    await pa.evaluate((p) => { const C = window.QuotidienChevaux, s = C.lire(p).solo; Object.assign(s.etat, { pions: [[27, 5], [3, -1]], tour: 0, de: null, six: 0 }); C.garderSolo(p, s); }, A);
    await pa.click("#btn-chevaux"); await pa.waitForSelector("#ch-reprendre"); await forcer(pa, [2, 1, 1, 1]);
    await pa.click("#ch-reprendre"); await pa.waitForSelector("#ch-de.a-toi:not([disabled])");
    await lancer(pa); await toucher(pa, 0, 0);
    await attendre(pa, /à l'écurie ! Tu rejoues/);
    e1 = (await solo(pa, A)).etat;
    ok(e1.pions[1][0] === -1 && e1.pions[0][0] === 29 && e1.tour === 0, "prise : le cheval du robot retourne à l'écurie, et je rejoue");
    await capture(pa, "chevaux_4_prise.png");
    await pa.evaluate(() => { window.__des = [2]; });
    await quitterCh(pa);
    await pa.evaluate((p) => { const C = window.QuotidienChevaux, s = C.lire(p).solo; Object.assign(s.etat, { pions: [[56, 54], [3, -1]], tour: 0, de: null, six: 0 }); C.garderSolo(p, s); }, A);
    await pa.click("#ch-reprendre"); await pa.waitForSelector("#ch-de.a-toi:not([disabled])");
    await lancer(pa); await pa.waitForSelector("#ch-rejouer", { timeout: 8000 });
    ok(/Victoire/.test(await texte(pa)) && /2\/2 à la maison/.test(await texte(pa)), "le dernier cheval rentre avec le nombre exact : victoire et classement");
    ok(await pa.locator("#ch-plateau").isHidden() && (await pa.locator(".ch-podium .marche").count()) === 2 && /2\/2/.test(await pa.locator("#ch-marche-1").innerText()) && (await pa.locator("#ch-general tr").count()) === 2 && /1 victoire sur 1 partie/.test(await texte(pa)),
      "page de fin à la place du plateau : podium, classement général, bilan des parties rapides");
    ok((await pa.locator("#ch-fin .actions-fin button").allInnerTexts()).map(t => t.trim()).join(" | ") === "Rejouer | Jouer avec des amis | Autres jeux", "fin de partie : rejouer, jouer avec des amis, ou les autres jeux");
    await pa.click("#ch-voir-plateau"); const revu = await pa.locator("#ch-plateau").isVisible(); await pa.click("#ch-voir-plateau");
    ok(revu && await pa.locator("#ch-plateau").isHidden(), "« Voir le plateau » : la position finale se montre et se cache");
    await pa.waitForTimeout(3000);
    ok(await pa.evaluate((p) => { const l = window.QuotidienChevaux.lire(p); return l.parties === 1 && l.victoires === 1 && !l.solo; }, A), "la partie est comptée (1 partie, 1 victoire), plus de partie à reprendre");
    await capture(pa, "chevaux_5_victoire.png");

    ok((await pa.evaluate(() => window.__notes)) > 10, "sons : le dé, les pas, la prise et la victoire ont joué des notes (fabriquées par le navigateur)");

    console.log("4. Amis : demande par lien, acceptée ou refusée, en ligne / hors ligne, code");
    await pa.click("#ch-vers-salon"); await pa.waitForSelector("#ch-solo");
    await pa.click('#ch-amis [data-ecran="amis"]'); await pa.waitForSelector("#amis-form-profil");
    await pa.fill("#amis-champ-pseudo", "Alice"); await pa.click("#amis-form-profil button[type=submit]"); await pa.waitForSelector("#amis-code");
    const CODE_A = (await pa.locator("#amis-code").innerText()).trim();
    ok(/^[A-Z0-9]{6}$/.test(CODE_A) && (await pa.inputValue("#ecran-amis .linkbox input")) === `${BASE}/?ami=${CODE_A}`, "profil créé : code d'ami à 6 caractères et lien ?ami=CODE");
    ok(/Pas encore d'ami/.test(await texte(pa, "ecran-amis")), "liste vide : on explique comment ajouter un ami");
    const { page: pb } = await nouveau();
    await pb.goto(`${BASE}/?p=${B}`); await pb.waitForSelector("#nav-bas:not(.hidden)");
    await pb.goto(`${BASE}/?ami=${CODE_A}`); await pb.waitForSelector("#amis-form-profil");
    ok(/envoyer ta demande d'ami/.test(await texte(pb, "ecran-amis")), "participant arrivé par un lien d'ami : il choisit d'abord son pseudo");
    await pb.fill("#amis-champ-pseudo", "Bob"); await pb.click("#amis-form-profil button[type=submit]");
    await attendre(pb, /en attente de sa réponse/, "ecran-amis");
    ok(/Pas encore d'ami/.test(await texte(pb, "ecran-amis")) && (await pb.locator(".amis-liste .pastille.on").count()) === 0 && (await db()).amis_liens[0].etat === "attente",
      "ouvrir le lien ne suffit pas : Bob a envoyé une demande, il ne voit pas encore Alice en ligne");
    await attendre(pa, /Bob\s*veut t'ajouter/, "ecran-amis", 9000);
    ok((await pa.locator("[data-jouer]").count()) === 0 && await pa.locator("#invitation").isHidden(), "Alice voit la demande de Bob sur l'écran des amis (pas de bandeau en double), Bob n'est pas encore son ami");
    await pa.click("[data-accepter]");
    await attendre(pa, /1 en ligne sur 1 ami/, "ecran-amis", 9000);
    ok((await pa.locator('[data-jouer]').count()) === 1, "Alice accepte : Bob est dans sa liste, en ligne, avec le bouton « Jouer »");
    await attendre(pb, /1 en ligne sur 1 ami/, "ecran-amis", 9000);
    ok((await pb.locator(".amis-liste .pastille.on").count()) === 1, "Bob l'apprend tout seul : Alice est dans ses amis, en ligne");
    await capture(pa, "amis_1_liste.png");
    // Demande d'un inconnu pendant qu'Alice est ailleurs dans l'appli : bandeau, refus.
    await pa.click('#nav-bas [data-ecran="accueil"]'); await pa.waitForSelector("#btn-chevaux");
    await rpc("am_profil", { p_joueur: "appareil-inconnu", p_pseudo: "Inconnu" });
    ok((await rpc("am_ajouter", { p_joueur: "appareil-inconnu", p_code: CODE_A })).amis === false, "un inconnu qui a récupéré le lien ne devient pas ami : sa demande attend");
    await pa.waitForSelector("#invitation:not(.hidden)", { timeout: 14000 });
    ok(/Inconnu veut t'ajouter en ami/.test(await pa.locator("#invitation").innerText()), "Alice, sur l'onglet Jeux, reçoit la demande en bandeau");
    await pa.click("#dem-non"); await pa.waitForSelector("#invitation", { state: "hidden" });
    await pa.waitForTimeout(400);
    ok(!(await db()).amis_liens.some(l => l.a === "appareil-inconnu"), "refus : la demande est supprimée, l'inconnu ne voit rien d'Alice");
    // Visiteur (ne participe pas au test) arrivé par le lien d'ami.
    const nbParticipants = (await db()).participants.length;
    const { page: pc } = await nouveau();
    await pc.goto(`${BASE}/?ami=${CODE_A}`); await pc.waitForSelector("#amis-form-profil");
    ok(await pc.locator("#nav-bas").isHidden() && /Petits chevaux et amis/.test(await pc.locator("footer").innerText()), "visiteur arrivé par un lien d'ami : pas de barre de navigation, bas de page dédié");
    await pc.fill("#amis-champ-pseudo", "Chloé"); await pc.click("#amis-form-profil button[type=submit]");
    await attendre(pc, /en attente de sa réponse/, "ecran-amis");
    ok((await db()).participants.length === nbParticipants, "le visiteur n'est pas inscrit au test");
    await pa.waitForSelector("#dem-oui", { timeout: 14000 });
    ok(/Chloé veut t'ajouter en ami/.test(await pa.locator("#invitation").innerText()), "la demande de Chloé arrive en bandeau");
    await pa.click("#dem-oui"); await pa.waitForSelector("#invitation", { state: "hidden" });
    await attendre(pc, /1 en ligne sur 1 ami/, "ecran-amis", 9000);
    await pa.click('#nav-bas [data-ecran="amis"]');
    await attendre(pa, /2 en ligne sur 2 amis/, "ecran-amis", 9000);
    ok((await pa.locator("#amis-tous").count()) === 1, "acceptée depuis le bandeau : 2 amis en ligne, bouton « Partie avec les 2 amis en ligne »");
    // Bob quitte la page : Alice le voit hors ligne.
    await pb.goto("about:blank");
    await attendre(pa, /hors ligne · vu à l'instant/, "ecran-amis", 12000);
    ok(/1 en ligne sur 2 amis/.test(await texte(pa, "ecran-amis")) && !!(await db()).amis_profils.find(x => x.pseudo === "Bob").parti_le, "Bob ferme Quotidien : il passe « hors ligne » chez Alice en quelques secondes");
    ok((await pa.locator(".amis-liste li", { hasText: "Bob" }).locator("[data-jouer]").innerText()) === "Inviter", "un ami hors ligne garde un bouton : « Inviter »");
    await capture(pa, "amis_2_hors_ligne.png");
    ok(await pa.locator("#amis-champ-code").isHidden(), "avec des amis, « Ajouter un ami » est replié");
    await pa.click("#amis-ajout summary"); await pa.waitForSelector("#amis-champ-code");
    await pa.fill("#amis-champ-code", "ZZZZZZ"); await pa.click("#amis-form-code button[type=submit]");
    await attendre(pa, /n'existe pas/, "ecran-amis");
    await pa.fill("#amis-champ-code", CODE_A); await pa.click("#amis-form-code button[type=submit]");
    await attendre(pa, /ton propre code/, "ecran-amis");
    ok(true, "demande par code : code inconnu et code personnel refusés avec un message clair");
    await pb.goto(`${BASE}/?p=${B}`); await pb.waitForSelector("#nav-bas:not(.hidden)");
    await attendre(pa, /2 en ligne sur 2 amis/, "ecran-amis", 12000);
    ok(true, "Bob revient : il repasse en ligne (sans rouvrir l'écran des amis)");

    console.log("5. Partie entre amis en un geste");
    await pa.click("#amis-tous"); await pa.waitForSelector(".amis-choix [data-jeu]");
    ok((await pa.locator(".amis-choix [data-jeu] h3").allInnerTexts()).join("|") === "Bataille|Coup de crayon|Défi express|Échecs|Faux-semblant|Où ça ?|Petit bac|Petits chevaux|Poker|Quiz éclair|Szpaki|Ultimo|Yams", "« Partie avec les 2 amis en ligne » : on choisit le jeu (petits chevaux, petit bac, Défi, Ultimo, échecs, yams, Szpaki, bataille : les jeux qui se jouent à trois)");
    await pa.click('.amis-choix [data-jeu="chevaux"]'); await pa.waitForSelector("#ch-lancer");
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

    console.log("5 bis. Discussion du salon : les joueurs s'écrivent, les insultes sont masquées");
    const liste = (page) => page.locator("#ch-tchat-liste").innerText();
    const voit = (page, re) => page.waitForFunction(([s2, f]) => new RegExp(s2, f).test(document.querySelector("#ch-tchat-liste").innerText), [re.source, re.flags], { timeout: 8000 });
    ok(/Discussion/.test(await texte(pa)) && /Aucun message/.test(await liste(pa)), "salle d'attente : une zone « Discussion », vide au départ");
    await pa.fill("#ch-tchat-champ", "  Salut,   prêts ? "); await pa.press("#ch-tchat-champ", "Enter");
    await voit(pa, /Alice \(toi\)\s+Salut, prêts \?/);
    ok((await pa.inputValue("#ch-tchat-champ")) === "", "Alice écrit : son message s'affiche chez elle, le champ se vide");
    await voit(pb, /Alice\s+Salut, prêts \?/);
    ok(!/toi/.test(await liste(pb)), "Bob le reçoit dans la salle d'attente, signé Alice");
    await pb.fill("#ch-tchat-champ", "Oui ! Tu vas perdre, espèce de CONNARD, p.u.t.a.i.n 😂"); await pb.press("#ch-tchat-champ", "Enter");
    await voit(pa, /Bob\s+Oui/);
    const recu = await pa.locator("#ch-tchat-liste p").last().innerText();
    ok(/espèce de \*{7}, \*{11} 😂/.test(recu) && /espèce de \*{7}/.test(await liste(pb)), "les insultes de Bob arrivent en étoiles, chez Alice comme chez lui : " + recu);
    ok(!/connard|p\.u\.t/i.test(JSON.stringify((await db()).chevaux_messages)) && (await db()).chevaux_messages.length === 2, "le serveur ne garde que la version masquée");
    ok(/Lu par les joueurs du salon/.test(await texte(pa)), "la zone rappelle qui lit les messages et que les insultes sont masquées");
    await capture(pa, "chevaux_11_discussion.png");
    const refus1 = await rpc("c_dire", { p_code: CODE, p_joueur: "appareil-inconnu", p_texte: "coucou" }), refus2 = await rpc("c_messages", { p_code: CODE, p_joueur: "appareil-inconnu", p_apres: 0 });
    ok(refus1.raison === "pas_membre" && refus2.raison === "pas_membre" && !refus2.messages, "hors du salon, on ne peut ni écrire ni lire la discussion");
    // Un joueur arrive pendant que Chloé écrit : la salle se redessine, pas son message en cours.
    await pc.fill("#ch-tchat-champ", "bonne chance");
    await rpc("c_rejoindre", { p_code: CODE, p_joueur: "appareil-dave-4444", p_pseudo: "Dave" });
    await pc.waitForFunction(() => /Dave/.test(document.querySelector("#ch-attente").innerText), null, { timeout: 8000 });
    ok(await pc.evaluate(() => document.activeElement.id === "ch-tchat-champ" && document.activeElement.value === "bonne chance"), "un 4e joueur arrive pendant que Chloé écrit : la liste se met à jour sans toucher à son message ni à son clavier");
    await rpc("c_quitter", { p_code: CODE, p_joueur: "appareil-dave-4444" });
    await pa.waitForFunction(() => !/Dave/.test(document.querySelector("#ch-attente").innerText) && /3 joueurs \+ 1 robot/.test(document.querySelector("#ch-attente").innerText), null, { timeout: 8000 });

    console.log("6. Partie en salon : le serveur tire le dé");
    await pa.click("#ch-lancer");
    await Promise.all([pa, pb, pc].map(p => p.waitForSelector("#ch-plateau", { timeout: 8000 })));
    ok((await pa.locator(".ch-joueur").count()) === 4 && /🤖/.test(await pa.locator(".ch-joueur").nth(3).innerText()), "la partie démarre chez les 3 joueurs ; le 4e siège est un robot marqué 🤖");
    // Tour et dés imposés : Alice 3 (passe), Bob 6 (sort) puis 2, Chloé 4 (passe), robot 5 (passe).
    // Le premier joueur est tiré au sort : si c'est le robot, il a pu jouer (2,5 s après le lancement) avant que le test
    // n'arrive ici. L'état imposé repart donc d'une partie vierge (écuries pleines, aucun dé en attente), il est posé
    // AVANT les dés (à Alice de jouer : plus personne ne lance le dé tout seul et n'en consomme un), et son compteur
    // n : 50 est au-delà de tout ce qui a pu être joué : les contrôles ne regardent que les coups numérotés après 50.
    await outil(`/__test/chevaux_etat?code=${CODE}`, { pions: [[-1, -1], [-1, -1], [-1, -1], [-1, -1]], tour: 0, de: null, six: 0, n: 50 });
    await outil(`/__test/chevaux_des?code=${CODE}&des=3,6,2,4,5`);
    await pa.waitForSelector("#ch-de.a-toi:not([disabled])", { timeout: 8000 });
    await pb.waitForFunction(() => /Alice va lancer le dé/.test(document.querySelector("#ch-msg").textContent), null, { timeout: 8000 }).catch(() => {});
    ok(/va lancer le dé/.test(await pb.locator("#ch-msg").innerText()) && await pb.locator("#ch-de").isDisabled(), "chez Bob : c'est à Alice, son dé est bloqué");
    // Discussion pendant la partie : elle suit sous le plateau ; un message reçu s'annonce en haut du plateau.
    ok((await pc.inputValue("#ch-tchat-champ")) === "bonne chance" && (await pa.locator("#ch-tchat-liste p").count()) === 2, "sur le plateau : la discussion suit (2 messages), le brouillon de Chloé aussi");
    await pc.press("#ch-tchat-champ", "Enter");
    await pa.waitForSelector("#ch-dit:not(.hidden)", { timeout: 6000 });
    ok(/Chloé\s+bonne chance/.test(await pa.locator("#ch-dit").innerText()) && (await pa.locator("#ch-tchat-liste p").count()) === 3 && (await pc.locator("#ch-dit.hidden").count()) === 1,
      "Chloé écrit pendant la partie : son message s'annonce en haut du plateau d'Alice (pas du sien) et rejoint la discussion");
    await capture(pa, "chevaux_12_message_plateau.png");
    const vite1 = await rpc("c_dire", { p_code: CODE, p_joueur: (await db()).chevaux_membres.find(x => x.salon === CODE && x.pseudo === "Bob").joueur, p_texte: "un" });
    const vite2 = await rpc("c_dire", { p_code: CODE, p_joueur: (await db()).chevaux_membres.find(x => x.salon === CODE && x.pseudo === "Bob").joueur, p_texte: "deux" });
    ok(vite1.ok === true && vite2.raison === "trop_vite", "deux messages dans la même seconde : le second est refusé");
    // Réactions : un emoji d'Alice s'affiche au-dessus de son nom chez elle tout de suite, chez Bob au signal suivant.
    ok((await pa.locator("[data-reaction]").count()) === 6, "sous le plateau : 6 réactions rapides");
    await pa.click('[data-reaction="2"]');
    ok((await pa.locator(".ch-joueur .ch-bulle").innerText()) === "👏" && await pa.locator('[data-reaction="1"]').isDisabled(), "Alice envoie 👏 : la bulle apparaît chez elle, les boutons se reposent une seconde");
    await pb.waitForSelector(".ch-joueur .ch-bulle", { timeout: 6000 });
    ok((await pb.locator(".ch-joueur").first().locator(".ch-bulle").innerText()) === "👏" && (await db()).chevaux_membres.find(x => x.salon === CODE && x.pseudo === "Alice").reaction === 2, "Bob voit 👏 au-dessus du nom d'Alice");
    await capture(pb, "chevaux_10_reaction.png");
    await pb.waitForSelector(".ch-bulle", { state: "detached", timeout: 9000 });
    ok((await rpc("c_reagir", { p_code: CODE, p_joueur: "appareil-inconnu", p_reaction: 3 })).ok === false && (await rpc("c_reagir", { p_code: CODE, p_joueur: "x", p_reaction: 9 })).ok === false, "la bulle s'efface ; une réaction venue d'ailleurs que du salon, ou inconnue, est refusée");
    // Le réglage « Bruitages » du bouton Son de l'en-tête (commun à tout le jeu) coupe aussi les sons des petits chevaux.
    await pa.click("#btn-son"); await pa.click('#dlg-son [data-son="bruitages"]'); await pa.click("#dlg-son [data-close]");
    ok((await pa.locator("#ch-son").count()) === 0 && (await pa.evaluate(() => window.QuotidienSon.reglages().bruitages)) === false && (await pa.evaluate(() => JSON.parse(localStorage.getItem("quotidien_son")).bruitages)) === false,
      "bouton Son de l'en-tête : bruitages coupés, choix gardé sur l'appareil (un seul réglage pour tout le jeu)");
    const notesCoupees = await pa.evaluate(() => window.__notes);
    await lancer(pa);
    await pb.waitForSelector("#ch-de.a-toi:not([disabled])", { timeout: 8000 });
    await lancer(pb); await toucher(pb, 1, 0);
    await pb.waitForSelector("#ch-de.a-toi:not([disabled])", { timeout: 8000 });
    ok((await pa.evaluate(() => window.__notes)) === notesCoupees && (await pb.evaluate(() => window.__notes)) > 0, "son coupé chez Alice : plus une note ; Bob, lui, entend les dés");
    await pa.click("#btn-son"); await pa.click('#dlg-son [data-son="bruitages"]'); await pa.click("#dlg-son [data-close]");
    let d = await db(), sl = d.chevaux_salons.find(x => x.code === CODE);
    ok(sl.etat.pions[1][0] === 0 && sl.etat.tour === 1 && sl.etat.six === 1, "Bob fait 6 : son cheval sort quand il le touche, il rejoue");
    await lancer(pb);
    await pc.waitForSelector("#ch-de.a-toi:not([disabled])", { timeout: 8000 });
    await capture(pc, "chevaux_7_partie_salon.png");
    await lancer(pc);
    // Le robot joue tout seul (serveur), puis c'est de nouveau à Alice.
    await pa.waitForSelector("#ch-de.a-toi:not([disabled])", { timeout: 15000 });
    d = await db(); sl = d.chevaux_salons.find(x => x.code === CODE);
    ok(sl.etat.tour === 0 && sl.etat.pions[1][0] === 2 && sl.journal.filter(e => e.j === 3 && e.n > 50).length === 1, "le robot a joué son tour sans intervention ; retour à Alice");
    ok((await pa.locator("#ch-dit.hidden").count()) === 1 && (await pa.locator("#ch-tchat-liste p").count()) === 4, "l'annonce du message s'est effacée du plateau ; la discussion garde tout (4 messages)");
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
      await outil(`/__test/chevaux_temps?code=${CODE}&ms=40000`);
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
    ok((await pb.locator(".ch-podium .marche").count()) === 3 && /Alice/.test(await pb.locator("#ch-marche-1").innerText()) && /Bob/.test(await pb.locator("#ch-marche-2").innerText()) && (await pb.locator("#ch-general tr").count()) === 4
      && /Alice\s*1 sur 1 partie/.test(await pb.locator("#ch-cumul").innerText()) && await pb.locator("#ch-plateau").isHidden() && await pb.locator("#ch-tchat").isVisible(),
      "page de fin chez Bob : podium à trois marches, classement général des 4 joueurs, victoires dans ce salon ; la discussion reste ouverte dessous");
    await pb.waitForTimeout(900); await capture(pb, "chevaux_9_fin_salon.png");
    await pa.click("#ch-vers-attente"); await pa.waitForSelector("#ch-lancer");
    ok(/Partie 1 : Alice gagne/.test(await texte(pa)) && /Proposer la partie 2/.test(await texte(pa)), "retour au salon : résultat de la partie 1, l'hôte peut lancer la partie 2");

    console.log("7. Visiteur par le lien du salon, liens inconnus, démo, mesures du test");
    const { page: pd } = await nouveau();
    await pd.goto(`${BASE}/?chevaux=${CODE}`); await pd.waitForSelector("#ch-form-rejoindre");
    ok(/tu joues seulement aux petits chevaux/.test(await texte(pd)) && await pd.locator("#nav-bas").isHidden() && /Salon de Alice/.test(await texte(pd)), "visiteur arrivé par le lien du salon : nom du salon, mention dédiée, pas de barre");
    await pd.fill("#ch-champ-pseudo", "Alice"); await pd.click("#ch-form-rejoindre button[type=submit]");
    await attendre(pd, /déjà pris/);
    await pd.fill("#ch-champ-pseudo", "Dédé"); await pd.click("#ch-form-rejoindre button[type=submit]");
    await attendre(pd, /chacun peut proposer la partie suivante/);
    ok((await db()).participants.length === nbParticipants && (await db()).chevaux_membres.filter(x => x.salon === CODE).length === 4, "il rejoint le salon (4/4) sans être inscrit au test");
    const { page: pe } = await nouveau();
    await pe.goto(`${BASE}/?chevaux=${CODE}`); await attendre(pe, /complet/);
    ok((await pe.locator("#ch-form-rejoindre").count()) === 0, "salon complet (4 joueurs) : pas de formulaire");
    await pe.goto(`${BASE}/?chevaux=ZZZZZZ`); await attendre(pe, /Salon introuvable/);
    await pe.click("#ch-retour"); await pe.waitForSelector("#ch-solo");
    ok(await pe.locator("#nav-bas").isHidden(), "lien inconnu : « Salon introuvable », puis accueil des petits chevaux (sans le reste du jeu)");
    // Bouton « retour » du téléphone pendant une partie de salon : on reste dans la partie.
    await pa.click("#ch-lancer"); for (const p of [pb, pc, pd]) await p.locator("#ch-revanche", { hasText: "Accepter" }).click(); await attendre(pb, /partie 2/i); await pa.waitForSelector("#ch-plateau");
    ok((await pb.locator(".ch-joueur").count()) === 4 && !/🤖/.test(await pb.locator(".ch-joueurs").innerText()), "partie 2 : 4 joueurs, plus de robot (Dédé a pris la place)");
    await pb.goBack(); await pb.waitForSelector("#dlg-quitter[open]");
    ok(/Êtes-vous sûr de quitter/.test(await pb.locator("#dlg-quitter").innerText()), "geste « retour » pendant une partie de salon : la question est posée");
    await pb.click("#quitter-non"); ok((await pb.locator("#ch-plateau").count()) === 1, "« Non » : la partie reste à l'écran");
    const ev = (await db()).evenements;
    const mini = ev.filter(e => e.type === "minijeu" && ["chevaux", "amis"].includes((e.donnees || {}).jeu));
    ok(mini.length > 0 && mini.every(e => [A, B].includes(e.participant_id)) && ev.filter(e => !["minijeu", "visite"].includes(e.type) && /chevaux|amis/.test(JSON.stringify(e.donnees || {}))).length === 0,
      "mesures : seulement des traces « minijeu » pour les participants, rien pour les visiteurs");
    ok(["solo_debut", "solo_fin", "salon_cree", "partie_lancee", "partie_finie"].every(a => mini.some(e => e.donnees.action === a)), "traces attendues : solo_debut, solo_fin, salon_cree, partie_lancee, partie_finie");
    const avant = ev.length;
    const { page: pdm } = await nouveau();
    await pdm.goto(`${BASE}/?demo=1`); await pdm.waitForSelector("#nav-bas:not(.hidden)");
    await pdm.click('#nav-bas [data-ecran="accueil"]'); await pdm.click("#btn-chevaux"); await pdm.click("#ch-solo"); await pdm.waitForSelector("#ch-plateau");
    ok((await pdm.locator(".ch-pion").count()) === 8 && (await db()).evenements.length === avant, "démo : la partie rapide se joue (4 joueurs par défaut), aucun événement envoyé");


    console.log("8. Petit bac et Défi entre amis, ami hors ligne");
    await pb.goto(`${BASE}/?p=${B}`); await pb.waitForSelector("#nav-bas:not(.hidden)");
    await pa.goto(`${BASE}/?p=${A}`); await pa.waitForSelector("#nav-bas:not(.hidden)");
    await pa.click('#nav-bas [data-ecran="amis"]');
    const ligne = (nom) => pa.locator("#ecran-amis .amis-liste li", { hasText: nom });
    await pa.waitForFunction(() => [...document.querySelectorAll("#ecran-amis .amis-liste li")].some(li => /Bob/.test(li.textContent) && li.querySelector(".pastille.on")), null, { timeout: 14000 });
    await ligne("Bob").locator("[data-jouer]").click(); await pa.waitForSelector(".amis-choix");
    ok(/À quoi jouer avec Bob/.test(await ligne("Bob").innerText()), "« Jouer » à côté de Bob : le choix du jeu s'ouvre sous son nom");
    await capture(pa, "amis_5_choix_jeu.png");
    await pa.click('.amis-choix [data-jeu="bac"]'); await pa.waitForSelector("#bac-code");
    const CODE_BAC = (await pa.locator("#bac-code").innerText()).replace(/\s+/g, ""); // le code est affiché lettre par lettre, dans des cases
    ok((await db()).amis_invitations.some(i => i.jeu === "bac" && i.code === CODE_BAC && i.etat === "envoyee"), "petit bac : le salon est créé et Bob est invité");
    await pb.waitForSelector("#inv-oui", { timeout: 14000 });
    ok(/Alice t'invite au petit bac/.test(await pb.locator("#invitation").innerText()), "Bob reçoit « Alice t'invite au petit bac »");
    await pb.click("#inv-oui"); await pb.waitForSelector("#bac-code", { timeout: 8000 });
    ok((await db()).bac_membres.filter(m => m.salon === CODE_BAC).length === 2 && (await pb.locator("#bac-form-rejoindre").count()) === 0, "Bob entre dans le salon de petit bac sans formulaire");
    await pa.waitForSelector("#bac-amis [data-inviter]", { timeout: 9000 });
    ok(/Amis en ligne/.test(await pa.locator("#bac-amis").innerText()), "salle d'attente du petit bac : la liste « Amis en ligne » permet d'inviter");
    await capture(pa, "amis_6_bac_amis_en_ligne.png");
    // Chloé ferme Quotidien : Alice l'invite quand même, par message.
    await pc.goto("about:blank");
    await pa.click('#bac-amis [data-ecran="amis"]');
    await pa.waitForFunction(() => [...document.querySelectorAll("#ecran-amis .amis-liste li")].some(li => /Chloé/.test(li.textContent) && /hors ligne/.test(li.textContent)), null, { timeout: 14000 });
    await ligne("Chloé").locator("[data-jouer]").click(); await pa.waitForSelector(".amis-choix");
    ok(/Chloé est hors ligne/.test(await ligne("Chloé").innerText()), "« Inviter » une amie hors ligne : on choisit le jeu, le message suivra");
    await pa.click('.amis-choix [data-jeu="defi"]'); await pa.waitForSelector("#g-code");
    const CODE_DEFI = (await pa.locator("#g-code").innerText()).trim();
    ok(/Chloé est hors ligne : envoie-lui l'invitation par message/.test(await pa.locator("#a-prevenir").innerText()) && (await db()).amis_invitations.some(i => i.jeu === "defi" && i.code === CODE_DEFI),
      "groupe du Défi créé : l'invitation l'attend 10 minutes, et un bouton propose de lui écrire");
    await capture(pa, "amis_4_hors_ligne_message.png");
    await pa.click("#a-prevenir-btn"); await pa.waitForSelector("#a-prevenir", { state: "detached" });
    ok((await pa.evaluate(() => navigator.clipboard.readText())).includes(`?groupe=${CODE_DEFI}`), "« Envoyer l'invitation » : le message avec le lien du groupe est prêt à coller");

    await outil("/__test/interrupteurs?tchat=aucun");
    await pa.goto(`${BASE}/?chevaux=${CODE}`); await pa.waitForSelector("#ch-plateau, #ch-attente");
    ok((await pa.locator("#ch-tchat").count()) === 0 && (await pa.locator("#ch-quitter, #ch-retour").count()) === 1, "interrupteur « tchat » sur « aucun » : le salon s'ouvre sans discussion");
    await outil("/__test/interrupteurs");
    await pa.goto(`${BASE}/?chevaux=${CODE}`); await pa.waitForSelector("#ch-tchat-liste p");
    ok((await pa.locator("#ch-tchat-liste p").count()) >= 4 && (await pa.locator("#ch-dit.hidden").count()) <= 1, "salon rouvert : la discussion revient avec ses messages, sans les annoncer une seconde fois");

    console.log("8 bis. Un seul onglet Amis : liste, code unique pour les trois jeux, mes parties");
    await pa.goto(`${BASE}/?p=${A}`); await pa.waitForSelector("#nav-bas:not(.hidden)");
    await pa.click('#nav-bas [data-ecran="amis"]'); await pa.waitForSelector("#amis-resume");
    const ordre = await pa.evaluate(() => ["amis-moi", "amis-zone", "amis-parties", "amis-creer-btn", "rejoindre-form", "amis-ajout"].map(i => document.getElementById(i)).map(e => e ? Math.round(e.getBoundingClientRect().top) : -1));
    ok(ordre.every((y, i) => y > 0 && (!i || y > ordre[i - 1])), "ordre : mon personnage, mes amis, mes parties, créer une partie, rejoindre, ajouter un ami (remise en ordre du 24/12/2026)");
    ok((await pa.locator("#amis-parties [data-partie=chevaux]").count()) >= 1 && (await pa.locator("#amis-parties [data-partie=bac]").count()) >= 1 && (await pa.locator("#amis-parties [data-partie=defi]").count()) >= 1, "« Mes parties » réunit les trois jeux");
    ok(/Un ami t'a donné un code \? Tape-le ici\./.test(await texte(pa, "ecran-amis")) && !/du puissance 4, d'Ultimo/.test(await texte(pa, "ecran-amis")), "« Rejoindre une partie » : une phrase, sans réciter la liste des jeux (elle s'allongeait à chaque jeu)");
    await pa.click("#amis-ajout summary"); await pa.waitForSelector("#amis-champ-code");
    const petits = await pa.$$eval("#ecran-amis button, #ecran-amis input, #ecran-amis summary", t => t.filter(b => b.checkVisibility() && b.getBoundingClientRect().height < 44).map(b => (b.id || b.textContent || b.tagName) + " " + b.getBoundingClientRect().height));
    if (petits.length) console.log("       trop petits : " + petits.join(" | "));
    await capture(pa, "amis_8_ajouter.png");
    await pa.click("#amis-ajout summary");
    ok(await pa.evaluate(() => document.documentElement.scrollWidth <= innerWidth) && !petits.length, "bloc « Ajouter un ami » ouvert : pas de défilement horizontal, zones tactiles d'au moins 44 px");
    await capture(pa, "amis_7_onglet.png");
    // Un code tapé n'est pas effacé quand la liste d'amis se redessine.
    await pa.fill("#rejoindre-code", "AB12"); await pa.locator("#rejoindre-code").blur();
    await pb.goto("about:blank"); await pa.waitForFunction(() => [...document.querySelectorAll("#amis-zone .amis-liste li")].some(li => /Bob/.test(li.textContent) && /hors ligne/.test(li.textContent)), null, { timeout: 15000 });
    ok(await pa.inputValue("#rejoindre-code") === "AB12", "Bob part : la liste se met à jour sans effacer le code en cours de saisie");
    await pa.click("#amis-creer-btn"); await pa.click("#jeu-chevaux-salon-btn"); await pa.waitForSelector("#ch-form-salon");
    ok(await onglet(pa) === "amis" && await pa.locator("#btn-quitter").isVisible(), "« Créer » un salon de petits chevaux depuis Amis : formulaire ouvert, onglet Amis allumé, retour en haut");
    await pa.fill("#ch-champ-nom", "Chez Alice"); await pa.click("#ch-form-salon button[type=submit]"); await pa.waitForSelector("#ch-code");
    const CODE_AMIS = (await pa.locator("#ch-code").innerText()).trim();
    await pb.goto(`${BASE}/?p=${B}`); await pb.waitForSelector("#nav-bas:not(.hidden)");
    await pb.click('#nav-bas [data-ecran="amis"]'); await pb.waitForSelector("#rejoindre-form");
    await pb.fill("#rejoindre-code", "ZZZZZZ"); await pb.click("#rejoindre-form button[type=submit]");
    await pb.waitForFunction(() => /introuvable.*Ajouter un ami/.test(document.getElementById("rejoindre-err").textContent));
    ok(true, "code inconnu des trois jeux : message clair, qui rappelle où va un code d'ami");
    await pb.fill("#rejoindre-code", CODE_AMIS.toLowerCase()); await pb.click("#rejoindre-form button[type=submit]"); await pb.waitForSelector("#ch-code");
    ok((await pb.locator("#ch-code").innerText()).trim() === CODE_AMIS && await onglet(pb) === "amis" && (await db()).chevaux_membres.filter(m => m.salon === CODE_AMIS).length === 2, "le même champ mène au salon de petits chevaux, dans l'onglet Amis");
    await pb.goBack(); await pb.waitForSelector("#ch-solo"); await pb.goBack(); await pb.waitForSelector("#ecran-amis:not(.hidden)");
    ok(true, "retours du téléphone : salon, accueil des petits chevaux, onglet Amis");
    await pb.click("#amis-modifier"); await pb.waitForSelector("#dlg-avatar[open]"); await pb.fill("#av-pseudo", "Bobby"); await pb.click("#av-enregistrer");
    await pa.click('#nav-bas [data-ecran="amis"]'); await attendre(pa, /Bobby/, "amis-zone", 9000);
    ok(true, "pseudo changé dans l'éditeur du personnage : les amis voient le nouveau");

    console.log("9. Interrupteur « essai » : visible seulement sur les appareils du testeur et de ses invités");
    await outil("/__test/interrupteurs?chevaux=essai&amis=essai");
    const { page: pf } = await nouveau();
    await pf.goto(`${BASE}/?p=${C}`); await pf.waitForSelector("#nav-bas:not(.hidden)");
    await pf.click('#nav-bas [data-ecran="accueil"]'); await pf.waitForSelector("#btn-defi");
    ok(await pf.locator("#carte-chevaux").isHidden() && !/chevaux/i.test(await pf.locator("#mini-jeux").innerText()), "interrupteurs sur « essai » : pas de tuile « Petits chevaux » sur l'accueil d'un joueur ordinaire");
    await pf.click('#nav-bas [data-ecran="amis"]'); await pf.waitForSelector("#rejoindre-form");
    ok((await pf.locator("#amis-zone").count()) === 0 && (await pf.locator("#jeu-chevaux-salon-btn").count()) === 0 && (await pf.locator("#jeu-bac-btn").count()) === 1 && !/chevaux/.test(await texte(pf, "ecran-amis")), "l'onglet Amis de ce joueur : rejoindre et créer (petit bac, Défi), sans liste d'amis ni petits chevaux");
    await pf.goto(`${BASE}/?p=${C}&essai=1`); await pf.waitForSelector("#nav-bas:not(.hidden)");
    await pf.click('#nav-bas [data-ecran="accueil"]'); await pf.waitForSelector("#btn-chevaux");
    await pf.click('#nav-bas [data-ecran="amis"]'); await pf.waitForSelector("#amis-zone");
    ok(await pf.locator("#jeu-chevaux-salon-btn").count() === 1, "adresse ouverte une fois avec ?essai=1 : la tuile et les amis apparaissent sur cet appareil");
    await pf.goto(`${BASE}/?p=${C}`); await pf.waitForSelector("#nav-bas:not(.hidden)");
    await pf.click('#nav-bas [data-ecran="accueil"]'); await pf.waitForSelector("#btn-defi");
    ok(await pf.locator("#carte-chevaux").isVisible(), "l'essai reste ouvert aux visites suivantes");
    const { page: pg } = await nouveau();
    await pg.goto(`${BASE}/?ami=${CODE_A}`); await pg.waitForSelector("#amis-form-profil");
    ok(await pg.evaluate(() => localStorage.getItem("quotidien_essai")) === "1", "un invité (lien d'ami ou de salon) entre dans l'essai lui aussi");
    await pf.goto(`${BASE}/?p=${C}&essai=non`); await pf.waitForSelector("#nav-bas:not(.hidden)");
    await pf.click('#nav-bas [data-ecran="accueil"]'); await pf.waitForSelector("#btn-defi");
    ok(await pf.locator("#carte-chevaux").isHidden(), "?essai=non referme l'essai sur l'appareil");
    await outil("/__test/interrupteurs");
    ok(erreurs.length === 0, "aucune erreur JavaScript " + erreurs.join(" | "));
  } catch (e) { console.error(e); if (erreurs.length) console.error("Erreurs JavaScript :", erreurs); if (process.env.DEBOGAGE) { const z = await db(); console.error(JSON.stringify(z.chevaux_membres), JSON.stringify(z.chevaux_salons.map(x => [x.etat, x.tour_le, x.agir_le]))); } if (process.env.DEBOGAGE) for (const c of browser.contexts()) for (const pg of c.pages()) console.error("--- " + pg.url() + "\n" + await pg.locator("main").innerText().catch(() => "")); echecs++; }
  finally {
    await browser.close(); srv.kill();
    console.log(echecs ? `${echecs} échec(s)` : "Petits chevaux et amis : tous les tests passent.");
    process.exit(echecs ? 1 : 0);
  }
})();
