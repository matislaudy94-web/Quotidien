// Tests de bout en bout de « Mots cachés » (Playwright, Chromium en émulation iPhone 13 et petit écran 320 × 568).
// node tests/test_caches_parcours.js
const { chromium, devices } = require("playwright");
const { spawn } = require("child_process");
const path = require("path");
const PORT = 8816, BASE = `http://localhost:${PORT}`;
const G = require(path.join(__dirname, "..", "grilles.json"));
const B = require(path.join(__dirname, "..", "caches.json"));
const CAPT = process.env.CAPTURES || path.join(__dirname, "..", "captures_tests");
let echecs = 0;
const ok = (cond, msg) => { console.log((cond ? "  OK   " : "  ÉCHEC ") + msg); if (!cond) echecs++; };
const db = async () => (await fetch(BASE + "/__test/db")).json();
const rpc = async (nom, params) => (await fetch(`${BASE}/rest/v1/rpc/${nom}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) })).json();

// Même calcul que le moteur, refait ici : le test ne doit pas dépendre du code qu'il vérifie.
const norm = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
const place = (q) => { const d = norm(q.mot).indexOf(norm(q.cache)); return { d, f: d + norm(q.cache).length - 1, n: norm(q.mot).length }; };
const jourParis = (d) => new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(d || new Date());
const texte = async (page, sel = "#ecran-caches") => (await page.locator(sel).innerText()).replace(/\s+/g, " ");
const sansDebord = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const enCours = (page, profil) => page.evaluate((k) => { const s = JSON.parse(localStorage.getItem(k)); return s && s.partie; }, "quotidien_encours_caches_" + profil);
const memoire = (page, profil) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), "quotidien_caches_" + profil);
// La question à l'écran, lue dans la partie gardée, et vérifiée contre la banque.
const question = async (page, profil) => { const P = await enCours(page, profil), q = B.questions.find(x => x.id === P.serie[P.i].id); return { ...q, ...place(q), rang: P.i + 1, theme: B.themes.find(t => t.id === q.theme) }; };
const lettre = (page, k) => page.click(`#mc-mot [data-k="${k}"]`);
const classes = (page) => page.$$eval("#mc-mot .mc-l", t => t.map(b => ["sel", "juste", "faux", "eteint"].find(c => b.classList.contains(c)) || "-").join(""));
const trouver = async (page, q) => { await lettre(page, q.d); await lettre(page, q.f); await page.click("#mc-valider"); await page.waitForSelector("#mc-suite"); };
// Une mauvaise sélection valable (3 lettres au moins, pas le mot entier) : la bonne, décalée ou raccourcie d'une lettre.
const rater = async (page, q) => { const [a, b] = q.f < q.n - 1 ? [q.d + 1, q.f + 1] : [q.d - 1, q.f - 1]; await lettre(page, a); await lettre(page, b); await page.click("#mc-valider"); await page.waitForSelector("#mc-suite"); return norm(q.mot).slice(a, b + 1); };
const suite = async (page) => { await page.click("#mc-suite"); await page.waitForTimeout(60); };
const centre = async (page, k) => { const r = await page.locator(`#mc-mot [data-k="${k}"]`).boundingBox(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };

(async () => {
  const srv = spawn("node", [path.join(__dirname, "serveur_test.js")], { env: { ...process.env, PORT: String(PORT) }, stdio: "inherit" });
  await new Promise(r => setTimeout(r, 800));
  const browser = await chromium.launch();
  const erreurs = [];
  const nouveau = async (device = devices["iPhone 13"], opts = {}) => {
    const ctx = await browser.newContext({ ...device, permissions: ["clipboard-read", "clipboard-write"], ...opts });
    await ctx.addInitScript(() => { try { localStorage.setItem("quotidien_regles_vues", "true"); localStorage.setItem("quotidien_regles_vues_demo", "true"); } catch (e) {} });
    const page = await ctx.newPage();
    page.on("pageerror", e => erreurs.push(String(e)));
    page.on("console", m => { if (m.type() === "error" && !/401/.test(m.text())) erreurs.push(m.text()); });
    return { ctx, page };
  };
  require("fs").mkdirSync(CAPT, { recursive: true });
  try {
    const cal = {}; G.forEach((g, i) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + i); cal[jourParis(d)] = g.id; });
    const s = await rpc("a_creer_session", { code: "code-test", p_nom: "Mots cachés", p_calendrier: cal });
    const [{ id: A }, { id: C }, { id: D }] = await rpc("a_creer_participants", { code: "code-test", p_session: s.id, n: 3 });
    const { ctx, page } = await nouveau();
    const evts = async (id = A) => (await db()).evenements.filter(e => e.participant_id === id && e.type === "minijeu" && e.donnees.jeu === "caches");

    console.log("1. La tuile de l'accueil et l'écran du jeu");
    await page.goto(`${BASE}/?p=${A}`); await page.waitForSelector("#carte-jour"); await page.waitForTimeout(400);
    ok(await page.locator("#carte-caches").isVisible() && /Mots cachés/.test(await texte(page, "#carte-caches")) && /6 mots à débusquer/.test(await texte(page, "#carte-caches")), "tuile « Mots cachés · 6 mots à débusquer », sans score tant qu'on n'a pas joué");
    ok(await page.locator("#btn-caches").getAttribute("aria-label") === "Mots cachés : 6 mots à débusquer", "la tuile se lit « Mots cachés : 6 mots à débusquer »");
    ok(await page.$$eval('[data-rangee="mots"] .mini-jeu', t => { const ids = t.map(x => x.id); return ids.indexOf("carte-caches") === ids.indexOf("carte-intrus") - 1 && ids.indexOf("carte-caches") >= 0; }), "sa tuile est dans la rangée « Jeux de mots », juste avant le mot intrus (ordre du 27/12/2026)");
    await page.screenshot({ path: path.join(CAPT, "mc_1_accueil.png"), fullPage: true });
    await page.click("#btn-caches"); await page.waitForSelector("#mc-go");
    let t = await texte(page);
    ok(/À quoi veux-tu jouer/i.test(t) && /Un seul essai par mot/.test(t) && /Les accents ne comptent pas : É = E, Ç = C/.test(t) && /Une série = 6 mots/.test(t) && !/pas d'XP/.test(t), "règles : un seul essai, les accents ne comptent pas, 6 mots");
    ok((await page.$$eval(".mc-mot.mc-ex .mc-l", x => x.map(b => b.textContent + (b.classList.contains("sel") ? "*" : "")).join(""))) === "C*H*A*T*AIGNE" && /Dans CHÂTAIGNE se cache un animal : le CHAT/.test(t), "un exemple montre le CHAT de CHÂTAIGNE, lettres relevées");
    ok(/pas encore de score/i.test(t) && new RegExp(`0 série jouée · ${B.questions.length} mots dans la banque`).test(t) && await page.locator("#mc-reprendre").count() === 0, "pas encore de score ; la taille de la banque est annoncée");
    ok(await page.locator("#btn-quitter").innerText() === "←" && await page.locator("#btn-quitter").isVisible() && await page.locator('#nav-bas [data-ecran="accueil"].on').count() === 1, "flèche « ← » en haut, onglet Accueil allumé");
    ok(await page.getAttribute("#mc-jeu-mot", "aria-pressed") === "true" && await page.getAttribute("#mc-jeu-grille", "aria-pressed") === "false" && await page.locator("#mg-go").count() === 0, "en haut, le choix du jeu : « Le mot dans le mot » (choisi au départ) ou « La grille »");
    ok(await sansDebord(page), "écran des règles sans défilement horizontal");
    await page.screenshot({ path: path.join(CAPT, "mc_2_regles.png"), fullPage: true });
    ok((await evts()).map(e => e.donnees.action).join() === "ouverture", "événement « ouverture » envoyé une fois");

    console.log("2. Le premier mot : choisir des lettres");
    await page.click("#mc-go"); await page.waitForSelector("#mc-mot");
    let q = await question(page, A), P = await enCours(page, A);
    ok(P.serie.length === 6 && P.serie.map(x => x.difficulte).join() === "facile,facile,moyen,moyen,difficile,difficile" && new Set(P.serie.map(x => x.theme)).size === 6, "série de 6 mots, du plus facile au plus difficile, six thèmes différents");
    ok(/Mot 1 \/ 6/.test(await texte(page, "#ecran-caches .palier")) && await page.locator("#ecran-caches .tag.facile").innerText() === "Facile" && (await texte(page, ".intrus-consigne")).includes(q.theme.question), `mot 1/6, « Facile », la question du thème (« ${q.theme.question} »)`);
    ok((await page.$$eval("#mc-mot .mc-l", x => x.map(b => b.textContent).join(""))) === norm(q.mot), "les lettres du mot hôte, sans accents, dans l'ordre");
    ok((await page.$$eval("#mc-mot .mc-l", x => new Set(x.map(b => Math.round(b.getBoundingClientRect().top))).size)) === 1 && await sansDebord(page), "toutes les lettres sur une seule ligne, sans débordement");
    ok(await page.locator("#mc-valider").isDisabled() && await page.locator("#mc-effacer").isDisabled() && /Touche la première lettre du mot caché, puis la dernière/.test(await texte(page, "#mc-choix")), "rien de choisi : « Valider » éteint, la consigne dit quoi faire");
    ok(await page.locator("#btn-quitter").isHidden() && await page.locator("#ecran-caches .btn-rouge").innerText() === "Quitter", "pendant la série : un seul bouton pour sortir, le « Quitter » rouge de la page");
    await page.screenshot({ path: path.join(CAPT, "mc_3_question.png"), fullPage: true });
    await lettre(page, q.d);
    ok((await classes(page)).replace(/-/g, "").length === 3 && /touche maintenant sa dernière lettre/.test(await texte(page, "#mc-choix")) && await page.locator("#mc-valider").isDisabled() && !(await page.locator("#mc-effacer").isDisabled()), "première lettre touchée : elle se relève, on attend la dernière, « Valider » reste éteint");
    await lettre(page, q.d);
    ok(!/sel/.test(await classes(page)) && /Touche la première lettre/.test(await texte(page, "#mc-choix")), "la retoucher l'efface");
    await lettre(page, q.d); await lettre(page, q.d + 1);
    ok(/trop court : au moins 3 lettres/.test(await texte(page, "#mc-choix")) && await page.locator("#mc-valider").isDisabled(), "deux lettres : « trop court », « Valider » éteint");
    await lettre(page, 0); await lettre(page, q.n - 1);
    ok(/C'est le mot entier : le mot caché est plus court/.test(await texte(page, "#mc-choix")) && await page.locator("#mc-valider").isDisabled(), "tout le mot : refusé avant de valider (aucun essai perdu)");
    await page.click("#mc-effacer");
    ok(!/sel/.test(await classes(page)) && await page.locator("#mc-effacer").isDisabled(), "« Effacer » vide la sélection");
    await lettre(page, q.f); await lettre(page, q.d);
    ok((await texte(page, "#mc-choix")) === `${norm(q.cache)} · ${norm(q.cache).length} lettres` && !(await page.locator("#mc-valider").isDisabled()), `de la dernière à la première lettre : la sélection se lit « ${norm(q.cache)} » dans le bon sens`);
    ok((await page.$$eval("#mc-mot .mc-l", x => x.map(b => b.getAttribute("aria-pressed") === "true" ? "1" : "0").join(""))) === [...Array(q.n)].map((_, k) => k >= q.d && k <= q.f ? "1" : "0").join(""), "les lettres choisies sont annoncées « enfoncées » aux lecteurs d'écran");
    await page.screenshot({ path: path.join(CAPT, "mc_4_selection.png"), fullPage: true });

    console.log("3. Valider : juste, faux, indice");
    await page.click("#mc-valider"); await page.waitForSelector("#mc-suite");
    t = await texte(page, "#mc-retour");
    ok(new RegExp(`Bien vu : ${q.cache} !`).test(t) && t.includes(q.mot) && /De la \d+r?e à la \d+e lettre\./.test(t) && !/Ta sélection/.test(t), "juste : « Bien vu », le mot hôte écrit avec ses accents et la place exacte du mot caché");
    ok((await page.locator("#mc-retour .mc-ecrit b").innerText()) === q.mot.slice(q.d, q.f + 1), "la partie cachée est surlignée dans le mot");
    ok((await classes(page)) === [...Array(q.n)].map((_, k) => k >= q.d && k <= q.f ? "juste" : "eteint").join("") && (await page.$$eval("#mc-mot .mc-l", x => x.every(b => b.disabled))), "les lettres du mot caché passent au vert, les autres s'éteignent, plus rien ne se touche");
    ok(await page.locator("#mc-valider").count() === 0 && await page.locator("#mc-indice").count() === 0 && (await page.locator("#ecran-caches .pastilles li").first().innerText()) === "✓", "plus de « Valider » ni d'indice ; la pastille 1 est cochée");
    await page.screenshot({ path: path.join(CAPT, "mc_5_juste.png"), fullPage: true });
    await suite(page);
    q = await question(page, A);
    ok(q.rang === 2 && /Mot 2 \/ 6/.test(await texte(page, "#ecran-caches .palier")), "« Mot suivant » : mot 2/6");
    const choix2 = await rater(page, q);
    t = await texte(page, "#mc-retour");
    ok(new RegExp(`Raté : c'était ${q.cache}\\.`).test(t) && t.includes(`Ta sélection : ${choix2}.`), `faux : « Raté : c'était ${q.cache} », et la sélection jouée (« ${choix2} ») est rappelée`);
    const cl2 = await classes(page);
    ok(cl2.includes("faux") && cl2.split("juste").length - 1 === q.f - q.d + 1 && (await page.locator("#ecran-caches .pastilles li").nth(1).innerText()) === "✗", "le mot caché est montré en vert, la lettre choisie à tort en rouge pointillé, pastille 2 barrée");
    await page.screenshot({ path: path.join(CAPT, "mc_6_faux.png"), fullPage: true });
    await suite(page);
    q = await question(page, A);
    ok(/Un indice : combien de lettres/.test(await texte(page, "#mc-indice")), "mot 3 : un indice est proposé");
    await page.click("#mc-indice-btn");
    ok(new RegExp(`Le mot caché fait ${q.f - q.d + 1} lettres\\.`).test(await texte(page, "#mc-indice")) && await page.locator("#mc-indice-btn").count() === 0, `l'indice donne le nombre de lettres (${q.f - q.d + 1}), une seule fois`);
    ok((await enCours(page, A)).indices[2] === true, "l'indice demandé est gardé avec la partie");
    await trouver(page, q); await suite(page);

    console.log("4. Glisser le doigt, quitter, reprendre");
    q = await question(page, A);
    const cdp = await ctx.newCDPSession(page), a = await centre(page, q.d), b = await centre(page, q.f), pt = (p) => [{ x: Math.round(p.x), y: Math.round(p.y) }];
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pt(a) });
    for (let k = 1; k <= 6; k++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pt({ x: a.x + (b.x - a.x) * k / 6, y: a.y }) });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForTimeout(80);
    ok((await texte(page, "#mc-choix")) === `${norm(q.cache)} · ${norm(q.cache).length} lettres` && !(await page.locator("#mc-valider").isDisabled()), "glisser le doigt de la première à la dernière lettre choisit tout le mot d'un geste");
    await lettre(page, q.d);
    ok((await classes(page)).replace(/-/g, "") === "sel", "après un glissé, un toucher recommence la sélection à cette lettre");
    await page.mouse.move(b.x, b.y); await page.mouse.down(); await page.mouse.move((a.x + b.x) / 2, a.y, { steps: 4 }); await page.mouse.move(a.x, a.y, { steps: 4 }); await page.mouse.up();
    ok((await texte(page, "#mc-choix")) === `${norm(q.cache)} · ${norm(q.cache).length} lettres`, "à la souris aussi, bouton enfoncé, de droite à gauche", [await texte(page, "#mc-choix"), await classes(page), q, a, b]);
    await page.click("#mc-valider"); await page.waitForSelector("#mc-suite");
    ok(/Bien vu/.test(await texte(page, "#mc-retour")), "la sélection glissée est validée : juste");
    await page.locator("#ecran-caches .btn-rouge").click(); await page.waitForSelector("#dlg-quitter[open]");
    ok(/24 heures/.test(await texte(page, "#dlg-quitter")), "« Quitter » en cours de série : on prévient que la partie est gardée 24 heures");
    await page.click("#quitter-oui"); await page.waitForSelector("#ecran-accueil:not(.hidden)");
    ok(/Série en cours/.test(await texte(page, "#carte-caches")), "tuile de l'accueil : « Série en cours »");
    ok(/Mots cachés/.test(await texte(page, '[data-partie="caches"]')) && /mot 5\/6/.test(await texte(page, '[data-partie="caches"]')), "« Parties en cours » : Mots cachés, mot 5/6");
    await page.reload(); await page.waitForSelector("#carte-jour"); await page.waitForTimeout(300);
    await page.click("#btn-caches"); await page.waitForSelector("#mc-reprendre");
    ok(/Reprendre ma série/.test(await texte(page)) && /Nouvelle série/.test(await texte(page)), "page rechargée : l'écran du jeu propose « Reprendre ma série » ou « Nouvelle série »");
    await page.click("#mc-reprendre"); await page.waitForSelector("#mc-mot");
    ok(/Mot 5 \/ 6/.test(await texte(page, "#ecran-caches .palier")) && (await page.$$eval("#ecran-caches .pastilles li", x => x.map(l => l.textContent).join(""))) === "✓✗✓✓56", "reprise au mot 5, les quatre premières réponses gardées");

    console.log("5. Fin de série");
    q = await question(page, A); await trouver(page, q); await suite(page);
    q = await question(page, A); await rater(page, q);
    ok((await page.locator("#mc-suite").innerText()) === "Voir mon résultat", "dernier mot : « Voir mon résultat »");
    await suite(page); await page.waitForSelector("#mc-rejouer");
    t = await texte(page);
    ok(/4\/6/.test(await page.locator("#ecran-caches .titre-victoire").innerText()) && /Pas mal !/.test(t) && /Nouveau record !/.test(t) && !/Trophée/.test(t), "résultat 4/6, nouveau record, pas de trophée");
    ok(await page.locator("#ecran-caches .expl-intrus").count() === 6 && await page.locator("#ecran-caches .expl-intrus.faux").count() === 2 && /Où ils se cachaient/.test(t) && /ta sélection : /.test(t) && (t.match(/💡/g) || []).length === 1, "« Où ils se cachaient » : les 6 mots, les 2 ratés avec la sélection jouée, l'indice signalé");
    const boutons = await page.$$eval("#ecran-caches .actions-fin button", x => x.map(bt => bt.textContent + (bt.classList.contains("primary") ? "*" : "") + (bt.classList.contains("autres") ? "°" : "")));
    ok(boutons.join("|") === "Rejouer (6 nouveaux mots)*|Partager mon score|Autres jeux°", "choix de fin : « Rejouer » en vert, « Partager mon score », « Autres jeux »");
    ok(await sansDebord(page), "écran de fin sans défilement horizontal");
    await page.screenshot({ path: path.join(CAPT, "mc_7_fin.png"), fullPage: true });
    await page.click("#mc-partager"); await page.waitForSelector("#mc-partage-ok:not(.hidden)");
    const colle = await page.evaluate(() => navigator.clipboard.readText());
    P = (await memoire(page, A));
    ok(colle === "QUOTIDIEN · Mots cachés : 4/6\n✅❌💡✅✅❌", "« Partager » copie le score et les pastilles (💡 pour le mot trouvé avec l'indice), jamais un mot");
    ok(P.series === 1 && P.meilleur === 4 && P.bonnes === 4 && P.repondues === 6 && P.indices === 1 && P.vues.length === 6 && (await enCours(page, A)) === null, "mémoire : 1 série, record 4, 4 mots sur 6, 1 indice, 6 questions vues ; plus de partie en cours");
    const ev = await evts();
    ok(ev.map(e => e.donnees.action).join() === "ouverture,debut,indice,ouverture,fin,partage" && ev.every(e => e.grille === null), "événements « minijeu » : ouverture, début, indice, réouverture après le rechargement, fin, partage, sans grille");
    const fin = ev.find(e => e.donnees.action === "fin").donnees;
    ok(fin.score === 4 && fin.total === 6 && fin.indices === 1 && fin.questions.map(x => x.juste ? 1 : 0).join("") === "101110" && fin.questions[2].indice === true && fin.duree_s >= 0, "l'événement de fin porte le score, les indices et le détail par question");

    console.log("6. Accueil, progression, statistiques");
    await page.click('#ecran-caches [data-ecran="accueil"]'); await page.waitForSelector("#ecran-accueil:not(.hidden)");
    ok(/Meilleur : 4\/6/.test(await texte(page, "#carte-caches")) && await page.locator('[data-partie="caches"]').count() === 0, "tuile : « Meilleur : 4/6 » ; plus rien dans « Parties en cours »");
    await page.click('#nav-bas [data-ecran="progression"]'); await page.waitForSelector("#ecran-progression:not(.hidden)");
    t = await texte(page, "#ecran-progression");
    ok(/Œil perçant/.test(t) && /Sans filet/.test(t) && /Chasseur de mots/.test(t) && /Cinquante trouvés/.test(t) && /Grille nettoyée/.test(t) && /Coup d'œil éclair/.test(t) && /ainsi que dans Mots cachés/.test(t), "Progression : les 6 trophées de Mots cachés sont listés (à gagner)");
    await page.click('#volets-profil [data-ecran="stats"]'); await page.waitForSelector("#ecran-stats:not(.hidden)");
    t = await texte(page, "#ecran-stats");
    ok(/Mots cachés/i.test(t) && /4\/6 Meilleur score/i.test(t) && /67 % Mots trouvés/i.test(t) && /1 série · 4\/6 mots · 1 indice/.test(t), "Statistiques : meilleur score 4/6, 67 % de mots trouvés, 1 série, 1 indice");
    ok(/0 Grilles finies aucune grille finie/i.test(t), "Statistiques : la case des grilles dit « aucune grille finie »");

    console.log("7. Série parfaite, sans indice");
    await page.click('#nav-bas [data-ecran="accueil"]'); await page.click("#btn-caches"); await page.click("#mc-go"); await page.waitForSelector("#mc-mot");
    const vues1 = P.vues; P = await enCours(page, A);
    ok(P.serie.every(x => !vues1.includes(x.id)), "nouvelle série : aucun mot déjà vu");
    for (let k = 0; k < 6; k++) { q = await question(page, A); await trouver(page, q); await suite(page); }
    await page.waitForSelector("#mc-rejouer"); t = await texte(page);
    ok(/6\/6/.test(await page.locator("#ecran-caches .titre-victoire").innerText()) && /Parfait, aucun mot ne t'a échappé/.test(t) && /Nouveau record/.test(t) && /Trophée : Œil perçant/.test(t) && /Trophée : Sans filet/.test(t), "6/6 sans indice : record et trophées « Œil perçant » et « Sans filet »");
    await page.screenshot({ path: path.join(CAPT, "mc_8_parfait.png"), fullPage: true });
    await page.click("#mc-rejouer"); await page.waitForSelector("#mc-mot");
    ok(/Mot 1 \/ 6/.test(await texte(page, "#ecran-caches .palier")) && (await evts()).filter(e => e.donnees.action === "debut").length === 3, "« Rejouer » relance une série (3e début enregistré)");

    console.log("8. Petit écran (320 × 568) et mots de 12 lettres");
    const { page: ps } = await nouveau({ viewport: { width: 320, height: 568 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: devices["iPhone 13"].userAgent });
    await ps.goto(`${BASE}/?p=${C}`); await ps.waitForSelector("#carte-jour"); await ps.waitForTimeout(300);
    // Une série fabriquée avec les mots les plus longs de la banque, posée comme une partie gardée : on la reprend.
    const longs = B.questions.slice().sort((x, y) => norm(y.mot).length - norm(x.mot).length).slice(0, 6);
    await ps.evaluate(([cle, qs]) => { localStorage.setItem(cle, JSON.stringify({ maj: Date.now(), partie: { serie: qs, i: 0, reponses: [], indices: [], debut: Date.now() } })); },
      ["quotidien_encours_caches_" + C, longs.map(x => { const p = place(x), th = B.themes.find(tt => tt.id === x.theme); return { id: x.id, theme: x.theme, themeNom: th.nom, icone: th.icone, question: th.question, mot: x.mot, cache: x.cache, difficulte: x.difficulte, note: x.note || "", lettres: norm(x.mot), debut: p.d, fin: p.f }; })]);
    await ps.reload(); await ps.waitForSelector("#carte-jour"); await ps.waitForTimeout(300);
    await ps.click('[data-partie="caches"] [data-reprendre]'); await ps.waitForSelector("#mc-mot");
    q = await question(ps, C);
    const geo = await ps.$$eval("#mc-mot .mc-l", x => { const r = x.map(bt => bt.getBoundingClientRect()); return { n: r.length, lignes: new Set(r.map(o => Math.round(o.top))).size, larg: Math.min(...r.map(o => o.width)), haut: Math.min(...r.map(o => o.height)), gauche: r[0].left, droite: r[r.length - 1].right }; });
    ok(geo.n === 12 && geo.lignes === 1 && geo.gauche >= 0 && geo.droite <= 320 && await sansDebord(ps), `12 lettres (${norm(q.mot)}) sur une seule ligne, dans l'écran de 320 px`);
    ok(geo.larg >= 20 && geo.haut >= 48, `cases de ${geo.larg.toFixed(1)} × ${geo.haut.toFixed(0)} px : étroites mais hautes de 48 px au moins`);
    ok(await ps.evaluate(() => document.getElementById("mc-valider").getBoundingClientRect().bottom <= window.innerHeight), "« Valider » visible sans faire défiler");
    await ps.screenshot({ path: path.join(CAPT, "mc_9_petit_ecran.png"), fullPage: true });
    await ps.locator(`#mc-mot [data-k="${q.d}"]`).tap(); await ps.locator(`#mc-mot [data-k="${q.f}"]`).tap();
    ok((await texte(ps, "#mc-choix")) === `${norm(q.cache)} · ${norm(q.cache).length} lettres`, "au doigt, les lettres étroites se touchent sans se tromper de case");
    await ps.click("#mc-valider"); await ps.waitForSelector("#mc-suite");
    ok(/Bien vu/.test(await texte(ps, "#mc-retour")) && await sansDebord(ps), "réponse juste, correction sans débordement");
    await ps.screenshot({ path: path.join(CAPT, "mc_10_petit_ecran_juste.png"), fullPage: true });
    // Un mot dont la partie cachée porte un accent : la règle est rappelée dans la correction.
    const accent = B.questions.find(x => x.mot.slice(place(x).d, place(x).f + 1) !== x.cache);
    if (accent) {
      await ps.evaluate(([cle, x]) => { const st = JSON.parse(localStorage.getItem(cle)); st.partie.serie[1] = x; st.maj = Date.now(); localStorage.setItem(cle, JSON.stringify(st)); },
        ["quotidien_encours_caches_" + C, (() => { const p = place(accent), th = B.themes.find(tt => tt.id === accent.theme); return { id: accent.id, theme: accent.theme, themeNom: th.nom, icone: th.icone, question: th.question, mot: accent.mot, cache: accent.cache, difficulte: accent.difficulte, note: accent.note || "", lettres: norm(accent.mot), debut: p.d, fin: p.f }; })()]);
      await ps.reload(); await ps.waitForSelector("#carte-jour"); await ps.waitForTimeout(300);
      await ps.click('[data-partie="caches"] [data-reprendre]'); await ps.waitForSelector("#mc-mot");
      q = await question(ps, C);
      ok(q.id === accent.id && (await ps.$$eval("#mc-mot .mc-l", x => x.map(bt => bt.textContent).join(""))) === norm(accent.mot), `mot à accent (${accent.mot} cache ${accent.cache}) : les cases sont sans accent`);
      await trouver(ps, q);
      ok(/Les accents ne comptent pas\./.test(await texte(ps, "#mc-retour")) && (await texte(ps, "#mc-retour")).includes(accent.mot), "la correction écrit le mot avec ses accents et rappelle qu'ils ne comptent pas");
    } else ok(false, "aucune question à accent dans la banque pour tester la règle");

    console.log("9. Démo et interrupteur");
    const { page: pd } = await nouveau();
    await pd.goto(`${BASE}/?demo=1`); await pd.waitForSelector("#carte-jour"); await pd.waitForTimeout(300);
    await pd.click("#btn-caches"); await pd.click("#mc-go"); await pd.waitForSelector("#mc-mot");
    q = await question(pd, "demo"); await trouver(pd, q);
    ok(/Bien vu/.test(await texte(pd, "#mc-retour")), "en démo, le jeu se joue de la même façon");
    const avant = (await db()).evenements.length;
    ok((await db()).evenements.filter(e => e.type === "minijeu" && e.donnees.jeu === "caches" && e.participant_id !== A && e.participant_id !== C).length === 0 && avant >= 0, "la démo n'envoie aucun événement");
    await fetch(BASE + "/__test/interrupteurs?caches=aucun");
    const { page: po } = await nouveau();
    await po.goto(`${BASE}/?demo=1`); await po.waitForSelector("#carte-jour"); await po.waitForTimeout(300);
    ok(await po.locator("#carte-caches").count() === 0 && await po.locator("#carte-intrus").count() === 1 && await po.locator("#carte-mystere:not(.hidden)").count() === 1, "« caches: aucun » dans config.js : la tuile disparaît, les autres jeux restent");
    await po.click('#nav-bas [data-ecran="progression"]'); await po.waitForSelector("#ecran-progression:not(.hidden)");
    ok(!/Œil perçant/.test(await texte(po, "#ecran-progression")), "et ses trophées ne sont plus listés");
    await fetch(BASE + "/__test/interrupteurs");

    console.log("10. La grille de lettres : commencer, entourer un mot");
    const { ctx: cg, page: pg } = await nouveau();
    const gardee = (pp, profil) => pp.evaluate((k) => { const st = JSON.parse(localStorage.getItem(k)); return st && st.partie; }, "quotidien_encours_cachesgrille_" + profil);
    const deb = (m) => m.l * 8 + m.c, bout = (m) => (m.l + m.dl * (m.lettres.length - 1)) * 8 + m.c + m.dc * (m.lettres.length - 1);
    const kase = (pp, k) => pp.click(`#mg-grille [data-k="${k}"]`);
    const lettresEcran = (pp) => pp.$$eval("#mg-grille .mg-c", x => x.map(b => b.textContent).join(""));
    const teintes = (pp, cl) => pp.$$eval("#mg-grille .mg-c", (x, c) => x.map((b, k) => b.classList.contains(c) ? k : -1).filter(k => k >= 0), cl);
    const liste = (pp) => pp.$$eval("#mg-liste li", x => x.map(l => (l.classList.contains("trouve") ? "+" : "-") + l.textContent.replace("✓", "").trim()));
    const milieu = async (pp, k) => { const o = await pp.locator(`#mg-grille [data-k="${k}"]`).boundingBox(); return { x: o.x + o.width / 2, y: o.y + o.height / 2 }; };
    const evg = async (id) => (await db()).evenements.filter(e => e.participant_id === id && e.type === "minijeu" && e.donnees.jeu === "caches" && /^grille_/.test(e.donnees.action));
    await pg.goto(`${BASE}/?p=${D}`); await pg.waitForSelector("#carte-jour"); await pg.waitForTimeout(400);
    await pg.click("#btn-caches"); await pg.click("#mc-jeu-grille"); await pg.waitForSelector("#mg-go");
    t = await texte(pg);
    ok(/Le mot dans le mot/i.test(t) && /La grille/i.test(t) && /6 mots d'un même thème/.test(t) && /jamais à l'envers/.test(t) && /Aucun essai n'est compté/.test(t) && /Aucune grille finie/.test(t), "« La grille » choisie, son panneau remplace l'autre : 6 mots d'un thème, jamais à l'envers, aucun essai compté");
    ok(/Jouer une grille/.test(await texte(pg, "#mg-go")) && await pg.locator("#mg-reprendre").count() === 0 && await sansDebord(pg), "bouton « Jouer une grille », pas encore de grille à reprendre");
    ok(await pg.locator("#mg-themes button").count() === B.themes.length + 1 && await pg.getAttribute('#mg-themes [data-theme=""]', "aria-pressed") === "true" && await pg.getAttribute('[data-indices="0"]', "aria-pressed") === "true" && await pg.locator("#mg-themes button, #mg-indices button").evaluateAll(l => l.every(b => b.getBoundingClientRect().height >= 44)), "avant de lancer : la liste des mots ou des indices seulement, et le thème (« Au hasard » au départ)");
    await pg.screenshot({ path: path.join(CAPT, "mc_11_deux_modes.png"), fullPage: true });
    await pg.click("#mg-go"); await pg.waitForSelector("#mg-grille");
    let PG = await gardee(pg, D), GR = PG.grille, L = await lettresEcran(pg);
    const th0 = B.themes.find(x => x.id === GR.theme);
    ok(L.length === 64 && /^[A-Z]{64}$/.test(L) && L === GR.lettres && await pg.locator("#mg-grille .mg-c").count() === 64, "une grille de 8 × 8 lettres sans accent s'affiche");
    ok(!!th0 && GR.mots.length === 6 && GR.mots.every(m => th0.mots.includes(m.mot)) && (await liste(pg)).join() === GR.mots.map(m => "-" + m.mot).join(), `la liste donne les 6 mots du thème « ${th0 && th0.nom} », avec leurs accents`);
    // Contrôle refait ici, sur les lettres affichées : chaque mot se lit bien à sa place.
    ok(GR.mots.every(m => Array.from({ length: m.lettres.length }, (_, k) => L[(m.l + m.dl * k) * 8 + m.c + m.dc * k]).join("") === norm(m.mot)), "chaque mot de la liste se lit bien dans les lettres affichées");
    ok(new RegExp(th0.nom + " 0 / 6", "i").test(await texte(pg, "#ecran-caches .palier")) && /la grille/i.test(await texte(pg, "#ecran-caches .mode-badge")), "en tête : le thème et le compteur « 0 / 6 »");
    let geoG = await pg.evaluate(() => { const c = [...document.querySelectorAll("#mg-grille .mg-c")].map(b => b.getBoundingClientRect()), g = document.getElementById("mg-grille").getBoundingClientRect(), li = document.getElementById("mg-liste").getBoundingClientRect(), nav = document.getElementById("nav-bas").getBoundingClientRect();
      return { larg: Math.min(...c.map(o => o.width)), haut: Math.min(...c.map(o => o.height)), gauche: g.left, droite: g.right, bas: g.bottom, hautListe: li.top, nav: nav.top || innerHeight, w: innerWidth }; });
    ok(geoG.larg >= 40 && geoG.haut >= 40 && geoG.gauche >= 0 && geoG.droite <= geoG.w && await sansDebord(pg), `cases de ${geoG.larg.toFixed(0)} × ${geoG.haut.toFixed(0)} px, grille dans l'écran`);
    ok(geoG.hautListe >= 0 && geoG.bas <= geoG.nav, "la liste des mots et la grille entière sont visibles ensemble, sans faire défiler");
    ok((await evg(D)).map(e => e.donnees.action).join() === "grille_debut" && (await evg(D))[0].donnees.theme === GR.theme, "événement « grille_debut » envoyé, avec le thème");
    await pg.screenshot({ path: path.join(CAPT, "mc_12_grille.png") });
    const [w0, w1, w2, w3, w4, w5] = GR.mots;
    await kase(pg, deb(w0));
    ok(JSON.stringify(await teintes(pg, "sel")) === JSON.stringify([deb(w0)]) && /Touche maintenant la dernière lettre/.test(await texte(pg, "#mg-choix")), "première lettre touchée : elle passe en jaune, le jeu demande la dernière");
    await kase(pg, bout(w0)); await pg.waitForTimeout(60);
    const cases0 = Array.from({ length: w0.lettres.length }, (_, k) => (w0.l + w0.dl * k) * 8 + w0.c + w0.dc * k).sort((x, y) => x - y);
    ok(JSON.stringify(await teintes(pg, "t0")) === JSON.stringify(cases0) && (await teintes(pg, "sel")).length === 0, "dernière lettre touchée : le mot est entouré tout de suite, sans bouton, et garde sa couleur");
    ok((await liste(pg))[0] === "+" + w0.mot && await pg.locator("#mg-liste li.trouve.t0").count() === 1 && /✓/.test(await pg.locator("#mg-liste li").first().innerText()) && /1 \/ 6/.test(await texte(pg, "#mg-compte")), "dans la liste, le mot est coché, barré et de la même couleur ; compteur « 1 / 6 »");
    ok(new RegExp(`✅ ${w0.mot} ! Encore 5 mots\\.`).test(await texte(pg, "#mg-choix")) && (await gardee(pg, D)).reponses.join() === "0", "message « Encore 5 mots » ; la partie est gardée à chaque mot trouvé");
    // Un trait droit qui n'est pas un mot : deux cases voisines (un mot fait 3 lettres au moins).
    const libre = [...Array(63).keys()].find(k => k % 8 < 7 && !cases0.includes(k) && !cases0.includes(k + 1));
    await kase(pg, libre); await kase(pg, libre + 1); await pg.waitForTimeout(40);
    ok(/Ce n'est pas un mot de la liste/.test(await texte(pg, "#mg-choix")) && /1 \/ 6/.test(await texte(pg, "#mg-compte")) && (await teintes(pg, "sel")).length === 0, "trait qui n'est pas un mot : refusé, rien n'est compté, la sélection s'efface");
    await kase(pg, 0); await kase(pg, 10);
    ok(JSON.stringify(await teintes(pg, "sel")) === "[10]", "deuxième case ni sur la ligne, ni sur la colonne, ni sur la diagonale : la sélection repart de cette case");
    await kase(pg, 10);
    ok((await teintes(pg, "sel")).length === 0, "retoucher la case de départ l'efface");
    await kase(pg, bout(w0)); await kase(pg, deb(w0)); await pg.waitForTimeout(40);
    ok(/Ce mot est déjà entouré/.test(await texte(pg, "#mg-choix")) && /1 \/ 6/.test(await texte(pg, "#mg-compte")), "un mot déjà entouré ne compte pas deux fois");

    console.log("11. La grille : glisser, quitter, reprendre, finir");
    const cdpG = await cg.newCDPSession(pg), ptG = (o) => [{ x: Math.round(o.x), y: Math.round(o.y) }];
    let pa = await milieu(pg, bout(w1)), pb = await milieu(pg, deb(w1));
    await cdpG.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: ptG(pa) });
    for (let k = 1; k <= 8; k++) await cdpG.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: ptG({ x: pa.x + (pb.x - pa.x) * k / 8, y: pa.y + (pb.y - pa.y) * k / 8 }) });
    await cdpG.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await pg.waitForTimeout(100);
    ok((await liste(pg))[1] === "+" + w1.mot && (await teintes(pg, "t1")).length >= w1.lettres.length - 1 && /2 \/ 6/.test(await texte(pg, "#mg-compte")), "glisser le doigt de la dernière à la première lettre entoure le mot d'un geste (le sens du geste ne compte pas)");
    pa = await milieu(pg, deb(w2)); pb = await milieu(pg, bout(w2));
    await pg.mouse.move(pa.x, pa.y); await pg.mouse.down(); await pg.mouse.move((pa.x + pb.x) / 2 + 5, (pa.y + pb.y) / 2 + 5, { steps: 5 }); await pg.mouse.move(pb.x, pb.y, { steps: 5 }); await pg.mouse.up();
    await pg.waitForTimeout(100);
    ok((await liste(pg))[2] === "+" + w2.mot && /3 \/ 6/.test(await texte(pg, "#mg-compte")), "à la souris aussi, bouton enfoncé, même si le trait tremble un peu");
    // La grille est tirée au hasard : on vise une case voisine du départ (deux cases ne font jamais un mot), jamais la case de départ elle-même.
    const d3 = deb(w3); pa = await milieu(pg, d3); pb = await milieu(pg, d3 % 8 < 7 ? d3 + 1 : d3 - 1);
    await pg.mouse.move(pa.x, pa.y); await pg.mouse.down(); await pg.mouse.move(pb.x, pb.y, { steps: 6 }); await pg.mouse.up(); await pg.waitForTimeout(100);
    ok(/3 \/ 6/.test(await texte(pg, "#mg-compte")) && (await teintes(pg, "sel")).length === 0, "un glissé qui n'entoure aucun mot ne compte rien et s'efface");
    await pg.screenshot({ path: path.join(CAPT, "mc_13_grille_trois_mots.png") });
    await pg.locator("#ecran-caches .btn-rouge").click(); await pg.waitForSelector("#dlg-quitter[open]");
    ok(/24 heures/.test(await texte(pg, "#dlg-quitter")), "« Quitter » en cours de grille : on prévient que la partie est gardée 24 heures");
    await pg.click("#quitter-oui"); await pg.waitForSelector("#ecran-accueil:not(.hidden)");
    ok(/Grille en cours/.test(await texte(pg, "#carte-caches")), "tuile de l'accueil : « Grille en cours »");
    ok(/Mots cachés · la grille/.test(await texte(pg, '[data-partie="cachesgrille"]')) && /3\/6 mots trouvés/.test(await texte(pg, '[data-partie="cachesgrille"]')), "« Parties en cours » : Mots cachés · la grille, 3/6 mots trouvés");
    await pg.reload(); await pg.waitForSelector("#carte-jour"); await pg.waitForTimeout(300);
    await pg.click("#btn-caches"); await pg.waitForSelector("#mg-reprendre");
    ok(/Reprendre ma grille/.test(await texte(pg)) && /Nouvelle grille/.test(await texte(pg)), "page rechargée : l'écran du jeu propose « Reprendre ma grille » ou « Nouvelle grille »");
    await pg.click("#mg-reprendre"); await pg.waitForSelector("#mg-grille");
    ok((await lettresEcran(pg)) === L && (await liste(pg)).map(x => x[0]).join("") === "+++---" && /3 \/ 6/.test(await texte(pg, "#mg-compte")) && (await teintes(pg, "trouve")).length > 0, "reprise : la même grille, les trois mots trouvés toujours entourés");
    for (const m of [w3, w4]) { await kase(pg, deb(m)); await kase(pg, bout(m)); }
    ok(/Encore 1 mot\./.test(await texte(pg, "#mg-choix")), "« Encore 1 mot. » avant le dernier");
    await kase(pg, bout(w5)); await kase(pg, deb(w5));
    await pg.waitForSelector("#mg-rejouer"); await pg.waitForTimeout(300);
    t = await texte(pg);
    ok(/Grille finie/i.test(t) && new RegExp(`${th0.nom} : 6 mots débusqués en (\\d+ min )?\\d+ s`, "i").test(t) && /Nouveau record/i.test(t), "fin : « Grille finie ! », le thème, le temps, « Nouveau record ! »");
    ok(/Trophée : Grille nettoyée/.test(t) && await pg.locator(".mg-grille.mini .mg-c.trouve").count() >= 20 && await sansDebord(pg), "trophée « Grille nettoyée » ; la grille est remontrée avec ses 6 mots en couleur");
    await pg.screenshot({ path: path.join(CAPT, "mc_14_grille_finie.png"), fullPage: true });
    let MG = await memoire(pg, D);
    ok(MG.grilles === 1 && MG.meilleurTemps >= 1 && MG.themesGrille.join() === GR.theme && MG.series === 0 && !!MG.badges.grille && (await gardee(pg, D)) === null, "mémoire : 1 grille, son temps en record, le thème retenu ; plus de partie gardée");
    let eg = await evg(D), finG = eg[1] && eg[1].donnees;
    ok(eg.map(e => e.donnees.action).join() === "grille_debut,grille_fin" && finG.theme === GR.theme && finG.mots === 6 && finG.duree_s >= 1, "événement « grille_fin » : thème, 6 mots, durée");
    ok(GR.mots.every(m => !JSON.stringify(eg).includes(m.lettres) && !JSON.stringify(eg).includes(m.mot)), "aucun mot ni aucune lettre de la grille n'est envoyé");
    await pg.click("#mg-partager"); await pg.waitForTimeout(250);
    const colleG = await pg.evaluate(() => navigator.clipboard.readText());
    ok(new RegExp(`^QUOTIDIEN · Mots cachés, la grille « ${th0.nom} » : 6 mots débusqués en `).test(colleG) && GR.mots.every(m => !colleG.includes(m.mot)), "partage : le thème et le temps, aucun mot");
    ok((await evg(D)).map(e => e.donnees.action).join() === "grille_debut,grille_fin,grille_partage", "événement « grille_partage » envoyé");
    await pg.click("#mg-rejouer"); await pg.waitForSelector("#mg-grille");
    const PG2 = await gardee(pg, D);
    ok(PG2.grille.theme !== GR.theme && PG2.grille.lettres !== L && /0 \/ 6/.test(await texte(pg, "#mg-compte")), "« Nouvelle grille » : un autre thème, d'autres lettres");
    await pg.locator("#ecran-caches .btn-rouge").click(); await pg.waitForSelector("#dlg-quitter[open]"); await pg.click("#quitter-oui"); await pg.waitForSelector("#ecran-accueil:not(.hidden)");
    ok(/grille finie en/i.test(await texte(pg, "#ecran-accueil")), "l'accueil rappelle la grille finie dans les derniers résultats");
    await pg.click('#nav-bas [data-ecran="progression"]'); await pg.waitForSelector("#ecran-progression:not(.hidden)");
    await pg.click('#volets-profil [data-ecran="stats"]'); await pg.waitForSelector("#ecran-stats:not(.hidden)");
    t = await texte(pg, "#ecran-stats");
    ok(/1 Grilles finies record : (\d+ min )?\d+ s/i.test(t), "Statistiques : 1 grille finie et son record, même sans série jouée");

    console.log("12. La grille sur petit écran (320 × 568)");
    const { page: pq } = await nouveau({ viewport: { width: 320, height: 568 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: devices["iPhone 13"].userAgent });
    await pq.goto(`${BASE}/?demo=1`); await pq.waitForSelector("#carte-jour"); await pq.waitForTimeout(300);
    await pq.click("#btn-caches"); await pq.click("#mc-jeu-grille"); ok(await sansDebord(pq), "les choix tiennent en largeur sur 320 px"); await pq.click("#mg-go"); await pq.waitForSelector("#mg-grille");
    geoG = await pq.evaluate(() => { const c = [...document.querySelectorAll("#mg-grille .mg-c")].map(b => b.getBoundingClientRect()), g = document.getElementById("mg-grille").getBoundingClientRect(), li = document.getElementById("mg-liste").getBoundingClientRect(), nav = document.getElementById("nav-bas").getBoundingClientRect();
      return { larg: Math.min(...c.map(o => o.width)), gauche: g.left, droite: g.right, bas: g.bottom, hautListe: li.top, nav: nav.top || innerHeight, w: innerWidth }; });
    ok(geoG.larg >= 30 && geoG.gauche >= 0 && geoG.droite <= 320 && await sansDebord(pq), `cases de ${geoG.larg.toFixed(1)} px de côté, grille dans l'écran de 320 px`);
    ok(geoG.hautListe >= 0 && geoG.bas <= geoG.nav, "la liste et la grille entière restent visibles ensemble, sans faire défiler");
    const PQ = await gardee(pq, "demo"), mq = PQ.grille.mots[0];
    await pq.locator(`#mg-grille [data-k="${deb(mq)}"]`).tap(); await pq.locator(`#mg-grille [data-k="${bout(mq)}"]`).tap(); await pq.waitForTimeout(60);
    ok((await liste(pq))[0] === "+" + mq.mot && await pq.evaluate(() => document.getElementById("mg-choix").getBoundingClientRect().bottom <= document.getElementById("nav-bas").getBoundingClientRect().top), "au doigt, les petites cases se touchent sans se tromper ; le message reste visible");
    await pq.screenshot({ path: path.join(CAPT, "mc_15_grille_petit_ecran.png") });
    await pq.click("#btn-regles"); await pq.waitForSelector("#dlg-regles-jeu[open]");
    ok(await pq.locator("#rj-titre").innerText() === "Mots cachés" && /jamais à l'envers/.test(await pq.locator("#rj-corps").innerText()), "pendant une grille, le « ? » de l'en-tête ouvre les règles de Mots cachés");
    await pq.click("#dlg-regles-jeu [data-close]"); await pq.waitForSelector("#dlg-regles-jeu:not([open])", { state: "attached" });
    ok((await liste(pq))[0] === "+" + mq.mot && await pq.locator("#mg-grille .mg-c").count() === 64 && await sansDebord(pq), "fenêtre fermée : la grille est toujours là, avec son mot entouré");
    ok((await db()).evenements.filter(e => e.type === "minijeu" && /^grille_/.test(e.donnees.action) && e.participant_id !== D).length === 0, "en démo, la grille n'envoie aucun événement");

    console.log("13. La grille sans la liste : un thème choisi, des indices");
    for (const [nom, options] of [["petit écran", { viewport: { width: 320, height: 568 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: devices["iPhone 13"].userAgent }], ["iPhone 13", devices["iPhone 13"]]]) {
      const { page: pi } = await nouveau(options), mots = (g) => g.mots.map(m => m.mot);
      await pi.goto(`${BASE}/?demo=1`); await pi.waitForSelector("#carte-jour"); await pi.waitForTimeout(300); await pi.click("#btn-caches"); await pi.click("#mc-jeu-grille");
      await pi.click('[data-indices="1"]'); await pi.click('[data-theme="animaux"]');
      ok(await pi.getAttribute('[data-indices="1"]', "aria-pressed") === "true" && await pi.getAttribute('[data-theme="animaux"]', "aria-pressed") === "true" && /Les mots ne sont pas donnés/.test(await texte(pi, "#mg-explique")), `${nom} : « Des indices seulement » et le thème Animaux sont choisis`);
      await pi.screenshot({ path: path.join(CAPT, `mc_16_choix_${options.viewport.width}.png`), fullPage: true });
      await pi.click("#mg-go"); await pi.waitForSelector("#mg-grille"); const I = await gardee(pi, "demo"), G = I.grille, th = B.themes.find(x => x.id === "animaux"), ecran = async () => (await pi.locator("#ecran-caches").innerText()) + (await pi.locator("#mg-liste").innerHTML());
      let tx = await ecran(); ok(G.theme === "animaux" && I.indices === true && mots(G).every(m => tx.includes(th.indices[m].replace("&", "&amp;")) && !new RegExp("(^|[^A-ZÀ-Ü])" + m + "([^A-ZÀ-Ü]|$)").test(tx)), `${nom} : six indices du thème choisi, et aucun des mots n'est écrit`);
      const m0 = G.mots[0]; ok(new RegExp(`\\(${m0.lettres.length}\\)`).test(await texte(pi, '#mg-liste [data-mot="0"]')), "chaque indice donne le nombre de lettres");
      const geo = await pi.evaluate(() => { const g = document.getElementById("mg-grille").getBoundingClientRect(), c = document.getElementById("mg-choix").getBoundingClientRect(), l = document.getElementById("mg-liste").getBoundingClientRect(), nav = document.getElementById("nav-bas").getBoundingClientRect(); return { l: l.top, g: g.bottom, c: c.bottom, nav: nav.top || innerHeight, page: document.documentElement.scrollHeight, h: innerHeight, coupe: [...document.querySelectorAll("#mg-liste button")].some(b => b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1) }; });
      ok(!geo.coupe && await sansDebord(pi) && geo.g <= geo.nav, `${nom} : les indices sont lisibles en entier, avec la grille entière, sans faire défiler`, geo); await pi.screenshot({ path: path.join(CAPT, `mc_17_indices_${options.viewport.width}.png`), fullPage: options.viewport.width < 350 });
      await pi.click('#mg-liste [data-mot="0"]'); ok(new RegExp(m0.lettres[0] + "·{" + (m0.lettres.length - 1) + "}").test(await texte(pi, '#mg-liste [data-mot="0"]')) && (await gardee(pi, "demo")).lettres.join() === "0", "un indice touché montre la première lettre, et c'est gardé");
      await kase(pi, deb(m0)); await kase(pi, bout(m0)); await pi.waitForTimeout(60); ok((await liste(pi))[0] === "+" + m0.mot, "le mot trouvé remplace son indice, coché");
      if (options.viewport.width < 350) { await pi.context().close(); continue; }
      await pi.screenshot({ path: path.join(CAPT, "mc_18_indices_un_mot.png") });
      await pi.reload(); await pi.waitForSelector("#carte-jour"); await pi.click("#btn-caches"); ok(await pi.getAttribute('[data-indices="1"]', "aria-pressed") === "true" && await pi.getAttribute('[data-theme="animaux"]', "aria-pressed") === "true", "page rechargée : mes choix sont retenus"); await pi.click("#mg-reprendre"); await pi.waitForSelector("#mg-grille");
      ok(await pi.locator("#mg-liste button").count() === 5 && (await liste(pi))[0] === "+" + m0.mot, "reprise : toujours les indices, un mot trouvé");
      for (const m of G.mots.slice(1)) { await kase(pi, deb(m)); await kase(pi, bout(m)); } await pi.waitForSelector("#mg-rejouer"); ok(/sans la liste/.test(await texte(pi)), "fin : le temps, « sans la liste »");
    }

    ok(erreurs.length === 0, "aucune erreur JavaScript pendant le parcours" + (erreurs.length ? " : " + erreurs.slice(0, 3).join(" | ") : ""));
  } catch (e) { console.log("  ÉCHEC exception : " + (e && e.stack || e)); echecs++; }
  await browser.close(); srv.kill();
  console.log(echecs ? `${echecs} échec(s)` : "Mots cachés (parcours) : tous les tests passent.");
  process.exit(echecs ? 1 : 0);
})();
