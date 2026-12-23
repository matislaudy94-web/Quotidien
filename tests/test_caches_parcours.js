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
    const [{ id: A }, { id: C }] = await rpc("a_creer_participants", { code: "code-test", p_session: s.id, n: 2 });
    const { ctx, page } = await nouveau();
    const evts = async (id = A) => (await db()).evenements.filter(e => e.participant_id === id && e.type === "minijeu" && e.donnees.jeu === "caches");

    console.log("1. La tuile de l'accueil et l'écran du jeu");
    await page.goto(`${BASE}/?p=${A}`); await page.waitForSelector("#carte-jour"); await page.waitForTimeout(400);
    ok(await page.locator("#carte-caches").isVisible() && /Mots cachés/.test(await texte(page, "#carte-caches")) && /6 mots à débusquer/.test(await texte(page, "#carte-caches")), "tuile « Mots cachés · 6 mots à débusquer », sans score tant qu'on n'a pas joué");
    ok(await page.locator("#btn-caches").getAttribute("aria-label") === "Mots cachés : 6 mots à débusquer", "la tuile se lit « Mots cachés : 6 mots à débusquer »");
    ok((await page.$$eval(".mini-rang.lanceur .mini-jeu:not(.hidden)", t => t.map(x => x.id))).pop() === "carte-caches", "c'est la dernière tuile de l'accueil");
    await page.screenshot({ path: path.join(CAPT, "mc_1_accueil.png"), fullPage: true });
    await page.click("#btn-caches"); await page.waitForSelector("#mc-go");
    let t = await texte(page);
    ok(/Débusque le mot caché/.test(t) && /Un seul essai par mot/.test(t) && /Les accents ne comptent pas : É = E, Ç = C/.test(t) && /Une série = 6 mots/.test(t) && /pas d'XP/.test(t), "règles : un seul essai, les accents ne comptent pas, 6 mots, pas d'XP");
    ok((await page.$$eval(".mc-mot.mc-ex .mc-l", x => x.map(b => b.textContent + (b.classList.contains("sel") ? "*" : "")).join(""))) === "C*H*A*T*AIGNE" && /Dans CHÂTAIGNE se cache un animal : le CHAT/.test(t), "un exemple montre le CHAT de CHÂTAIGNE, lettres relevées");
    ok(/pas encore de score/i.test(t) && new RegExp(`0 série jouée · ${B.questions.length} mots dans la banque`).test(t) && await page.locator("#mc-reprendre").count() === 0, "pas encore de score ; la taille de la banque est annoncée");
    ok(await page.locator("#btn-quitter").innerText() === "←" && await page.locator("#btn-quitter").isVisible() && await page.locator('#nav-bas [data-ecran="accueil"].on').count() === 1, "flèche « ← » en haut, onglet Accueil allumé");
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
    ok((await texte(page, "#mc-choix")) === `${norm(q.cache)} · ${norm(q.cache).length} lettres`, "à la souris aussi, bouton enfoncé, de droite à gauche");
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
    ok(/Œil perçant/.test(t) && /Sans filet/.test(t) && /Chasseur de mots/.test(t) && /Cinquante trouvés/.test(t) && /mot mystère et les mots cachés/.test(t), "Progression : les 4 trophées de Mots cachés sont listés (à gagner)");
    await page.click('#volets-profil [data-ecran="stats"]'); await page.waitForSelector("#ecran-stats:not(.hidden)");
    t = await texte(page, "#ecran-stats");
    ok(/Mots cachés/i.test(t) && /4\/6 Meilleur score/i.test(t) && /67 % Mots trouvés/i.test(t) && /1 série · 4\/6 mots · 1 indice/.test(t), "Statistiques : meilleur score 4/6, 67 % de mots trouvés, 1 série, 1 indice");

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
    ok(await po.locator("#carte-caches.hidden").count() === 1 && await po.locator("#carte-mystere:not(.hidden)").count() === 1, "« caches: aucun » dans config.js : la tuile disparaît, les autres jeux restent");
    await po.click('#nav-bas [data-ecran="progression"]'); await po.waitForSelector("#ecran-progression:not(.hidden)");
    ok(!/Œil perçant/.test(await texte(po, "#ecran-progression")), "et ses trophées ne sont plus listés");
    await fetch(BASE + "/__test/interrupteurs");

    ok(erreurs.length === 0, "aucune erreur JavaScript pendant le parcours" + (erreurs.length ? " : " + erreurs.slice(0, 3).join(" | ") : ""));
  } catch (e) { console.log("  ÉCHEC exception : " + (e && e.stack || e)); echecs++; }
  await browser.close(); srv.kill();
  console.log(echecs ? `${echecs} échec(s)` : "Mots cachés (parcours) : tous les tests passent.");
  process.exit(echecs ? 1 : 0);
})();
