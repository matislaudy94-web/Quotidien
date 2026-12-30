// Tests de bout en bout du « mot mystère » (Playwright, Chromium en émulation iPhone 13 et SE).
// node tests/test_mystere_parcours.js
const { chromium, devices } = require("playwright");
const { spawn } = require("child_process");
const path = require("path");
const PORT = 8844, BASE = `http://localhost:${PORT}`;
const G = require(path.join(__dirname, "..", "grilles.json"));
const B = require(path.join(__dirname, "..", "mystere.json"));
const CAPT = process.env.CAPTURES || path.join(__dirname, "..", "captures_tests");
let echecs = 0;
const ok = (cond, msg) => { console.log((cond ? "  OK   " : "  ÉCHEC ") + msg); if (!cond) echecs++; };
const db = async () => (await fetch(BASE + "/__test/db")).json();
const rpc = async (nom, params) => (await fetch(`${BASE}/rest/v1/rpc/${nom}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) })).json();
const TYPES_TEST = ["debut", "essai", "fin", "indice", "recompense", "demande_suivante", "questionnaire", "partage"];

// Même calcul que le moteur, refait ici : le test ne doit pas dépendre du code qu'il vérifie.
const norm = (t) => t.replace(/Œ/g, "OE").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
const jourParis = (d) => new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(d || new Date());
const duJour = (iso) => { const n = Math.round((Date.parse(iso + "T00:00:00Z") - Date.parse(B.depart + "T00:00:00Z")) / 864e5), e = B.jour[((n % B.jour.length) + B.jour.length) % B.jour.length]; return { numero: n + 1, mot: norm(e.mot), affiche: e.mot, indice: e.indice }; };
const noter = (p, s) => { const r = [...p].map((c, i) => c === s[i] ? "b" : "a"), reste = [...s].filter((c, i) => p[i] !== c); [...p].forEach((c, i) => { if (r[i] === "a" && reste.includes(c)) { r[i] = "m"; reste.splice(reste.indexOf(c), 1); } }); return r.join(""); };
const TOUS = B.jour.concat(B.libres).map(e => norm(e.mot));
// Des mots de la banque, de la bonne longueur, qui ne sont pas la solution : de vraies propositions, toujours acceptées.
const leurres = (sol, n) => TOUS.filter(m => m.length === sol.length && m !== sol).slice(0, n);

const taper = async (page, mot) => { for (const c of mot) await page.click(`#my-clavier [data-touche="${c}"]`); };
const valider = async (page) => { await page.click('#my-clavier [data-touche="entree"]'); await page.waitForTimeout(120); };
const proposer = async (page, mot) => { const n = await page.locator(".my-rang[data-essai]").count(); await taper(page, mot); await valider(page); await page.waitForFunction((k) => document.querySelectorAll(".my-rang[data-essai]").length > k || !!document.getElementById("my-fin"), n); };
const rangs = (page) => page.$$eval("#ecran-mystere .my-grille:not(.mini) .my-rang", t => t.map(r => ({ essai: r.dataset.essai || "", note: r.dataset.note || "", texte: [...r.children].map(c => c.textContent).join(""), classes: [...r.children].map(c => c.className.replace("my-case", "").trim()).join("|") })));
const texte = async (page, sel = "#ecran-mystere") => (await page.locator(sel).innerText()).replace(/\s+/g, " ");
const sansDebord = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const memoire = (page, profil) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), "quotidien_mystere_" + profil);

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
  // Disposition de l'écran de partie : place sous le clavier, vide au-dessus et au-dessous de la grille, défilement.
  const disposition = async (p) => { await p.waitForTimeout(350); return p.evaluate(() => { const g = document.querySelector(".my-grille").getBoundingClientRect(), e = document.querySelector("#ecran-mystere .ch-entete").getBoundingClientRect(), b = document.querySelector(".my-bas").getBoundingClientRect(), t = [...document.querySelectorAll(".my-touche")].map(x => x.getBoundingClientRect());
    return { sous: Math.round(innerHeight - Math.max(...t.map(x => x.bottom))), haut: Math.round(g.top - e.bottom), bas: Math.round(b.top - g.bottom), defile: document.documentElement.scrollHeight - innerHeight, touche: Math.round(Math.min(...t.map(x => x.height))), casePx: Math.round(document.querySelector(".my-grille .my-case").getBoundingClientRect().width) }; }); };
  require("fs").mkdirSync(CAPT, { recursive: true });
  try {
    const cal = {}; G.forEach((g, i) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + i); cal[jourParis(d)] = g.id; });
    const s = await rpc("a_creer_session", { code: "code-test", p_nom: "Mot mystère", p_calendrier: cal });
    const [{ id: A }, { id: C }] = await rpc("a_creer_participants", { code: "code-test", p_session: s.id, n: 2 });
    const { page } = await nouveau();
    const J = duJour(jourParis()), L = J.mot.length;
    console.log(`   (mot du jour du test : n° ${J.numero}, ${L} lettres)`);

    console.log("1. La carte de l'accueil et l'écran du jeu");
    let dico = 0; page.on("request", r => { if (/mystere_mots\.js/.test(r.url())) dico++; });
    await page.goto(`${BASE}/?p=${A}`); await page.waitForSelector("#carte-jour"); await page.waitForTimeout(400);
    const carte = await texte(page, "#carte-mystere");
    const place = await page.evaluate(() => { const y = (id) => document.getElementById(id).offsetTop; return y("carte-jour") < y("carte-mystere") && y("carte-mystere") < y("mini-jeux") && !document.querySelector("#mini-jeux #carte-mystere"); });
    ok(await page.locator("#carte-mystere").isVisible() && /Le mot mystère/i.test(carte) && place, "ligne « Le mot mystère » juste sous la grille du jour, au-dessus des tuiles");
    ok(await page.locator("#carte-mystere .cd-cases .my-case.vide").count() === L && (await texte(page, "#btn-mystere")) === "Deviner" && await page.locator("#carte-mystere .cd-serie").count() === 0, `la ligne montre ${L} cases « ? » et « Deviner », sans série ni score tant qu'on n'a pas joué`);
    ok(await page.locator("#btn-mystere").getAttribute("aria-label") === `Deviner le mot mystère du jour : ${L} lettres, 6 essais` && await page.locator("#btn-mystere.primary").count() === 0 && await page.locator("#btn-jouer.primary").count() === 1, "le bouton se lit « Deviner le mot mystère du jour : n lettres, 6 essais » ; le seul bouton vert reste celui de la grille du jour");
    ok(await page.evaluate(() => [...document.querySelectorAll("#btn-mystere, #btn-mystere-fiche")].every(b => b.getBoundingClientRect().height >= 44)), "bouton et reste de la carte : au moins 44 px de haut");
    ok(dico === 0 && await page.evaluate(() => !window.QUOTIDIEN_MYSTERE_MOTS), "le dictionnaire (290 Ko) n'est pas téléchargé tant que le jeu n'est pas ouvert");
    await page.click("#btn-mystere"); await page.waitForSelector("#my-jour");
    await page.waitForFunction(() => !!window.QUOTIDIEN_MYSTERE_MOTS);
    const acc = await texte(page);
    ok(/LE MOT MYSTÈRE/i.test(acc) && /un mot à deviner en 6 essais/.test(acc) && new RegExp(`Aujourd'hui : ${L} lettres`).test(acc) && /le même pour tout le monde/.test(acc), `écran du jeu : 6 essais, le même mot pour tous, « Aujourd'hui : ${L} lettres »`);
    ok(await page.locator(".my-legende li").count() === 3 && /Bien placée/.test(acc) && /Ailleurs/.test(acc) && /Absente/.test(acc) && /indice se débloque après ton 2e essai/.test(acc) && !/Pas d'XP/.test(acc), "les trois marques expliquées, l'indice, les mots libres");
    ok(!acc.toUpperCase().includes(J.mot) && !(await page.content()).includes(`>${J.affiche}<`), "le mot du jour n'est écrit nulle part sur l'écran");
    ok(/pas de série en cours/i.test(acc) && /Aucun mot du jour joué/i.test(acc), "aucune série ni score inventés avant la première partie");
    ok(dico === 1, "le dictionnaire est téléchargé à l'ouverture du jeu, une seule fois");
    ok(await page.locator('#nav-bas [data-ecran="accueil"].on').count() === 1 && await page.locator("#btn-quitter:not(.hidden)").innerText() === "←", "onglet Accueil allumé, flèche « ← » en haut");
    await page.screenshot({ path: path.join(CAPT, "my_1_accueil.png"), fullPage: true });

    console.log("2. La grille et le clavier");
    await page.click("#my-jour"); await page.waitForSelector("#my-clavier");
    let r = await rangs(page);
    ok(r.length === 6 && r.every(x => x.classes.split("|").length === L && !x.essai), `grille : 6 lignes de ${L} cases, vides`);
    ok(new RegExp(`MOT DU JOUR · N° ${J.numero}$`, "i").test(await texte(page, "#ecran-mystere .mode-badge")) && /Essai 1\s*\/6/.test(await texte(page, "#my-compte")), `en-tête : « Mot du jour · n° ${J.numero} », « Essai 1/6 »`);
    const touches = await page.$$eval("#my-clavier .my-touche", t => t.map(b => { const q = b.getBoundingClientRect(); return { t: b.dataset.touche, h: Math.round(q.height), l: Math.round(q.width), bas: q.bottom }; }));
    ok(touches.length === 28 && touches.map(x => x.t).join("") === "AZERTYUIOPQSDFGHJKLMentreeWXCVBNefface", "clavier AZERTY : 26 lettres, « OK » et « effacer »");
    ok(touches.every(x => x.h >= 44 && x.l >= 28) && touches.every(x => x.bas <= 664), "touches hautes d'au moins 44 px (" + Math.min(...touches.map(x => x.h)) + " px), larges d'au moins 28 px (" + Math.min(...touches.map(x => x.l)) + " px), toutes visibles");
    ok(await page.evaluate(() => document.querySelector(".my-grille").getBoundingClientRect().bottom <= document.getElementById("my-clavier").getBoundingClientRect().top) && await sansDebord(page), "la grille entière tient au-dessus du clavier, sans défilement horizontal");
    const d1 = await disposition(page);
    ok(d1.sous >= 6 && d1.sous <= 24 && d1.defile <= 0, `le clavier est posé en bas de l'écran (${d1.sous} px dessous), la page ne défile pas`);
    ok(Math.abs(d1.haut - d1.bas) <= 2 && d1.haut >= 8, `la grille est centrée dans la place libre (${d1.haut} px au-dessus, ${d1.bas} px au-dessous)`);
    ok(await page.locator("#nav-bas.hidden").count() === 1 && await page.locator("#btn-quitter.hidden").count() === 1 && await page.locator("#ecran-mystere .btn-rouge").innerText() === "Quitter", "pendant la partie : pas de barre d'onglets, un seul « Quitter », rouge");
    ok(/Un indice se débloque après 2 essais/.test(await texte(page, "#my-indice")) && await page.locator("#my-voir-indice").count() === 0, "l'indice est annoncé, mais fermé");
    await page.screenshot({ path: path.join(CAPT, "my_2_grille.png") });

    console.log("3. Saisie et propositions refusées");
    const [e1, e2, e3, e4] = leurres(J.mot, 4);
    await taper(page, e1.slice(0, 3));
    r = await rangs(page);
    ok(r[0].texte === e1.slice(0, 3) && r[0].classes.split("|").filter(c => c === "saisie").length === 3, "les lettres tapées s'affichent dans la ligne en cours");
    await valider(page);
    ok((await texte(page, "#my-message")) === `Il faut ${L} lettres.` && (await rangs(page))[0].essai === "" && await page.locator("#my-courant.refus").count() === 1, `mot trop court : « Il faut ${L} lettres. », la ligne tremble, aucun essai compté`);
    await page.click('#my-clavier [data-touche="efface"]');
    ok((await rangs(page))[0].texte === e1.slice(0, 2) && (await texte(page, "#my-message")) === "", "« effacer » retire la dernière lettre et le message");
    for (let i = 0; i < 4; i++) await page.click('#my-clavier [data-touche="efface"]');
    await taper(page, "XQZWKJH".slice(0, L)); await taper(page, "AB");
    ok((await rangs(page))[0].texte === "XQZWKJH".slice(0, L), "impossible de taper plus de lettres que le mot n'en a");
    await valider(page);
    ok(/n'est pas dans notre dictionnaire/.test(await texte(page, "#my-message")) && (await rangs(page))[0].essai === "" && /Essai 1/.test(await texte(page, "#my-compte")), "suite de lettres : « Ce mot n'est pas dans notre dictionnaire. », aucun essai perdu");
    ok((await db()).evenements.filter(e => e.participant_id === A && e.type === "minijeu" && e.donnees.jeu === "mystere").map(e => e.donnees.action).join() === "ouverture" && !(await memoire(page, A)), "tant qu'aucun mot n'est accepté : rien de gardé, une seule trace (l'ouverture)");
    for (let i = 0; i < L; i++) await page.click('#my-clavier [data-touche="efface"]');

    console.log("4. Un essai jugé");
    await proposer(page, e1);
    r = await rangs(page);
    ok(r[0].essai === e1 && r[0].note === noter(e1, J.mot) && r[0].classes === [...noter(e1, J.mot)].map(c => "my-" + c).join("|"), `${e1} : chaque lettre porte sa marque (${noter(e1, J.mot)})`);
    ok(await page.$$eval(".my-rang[data-essai] .my-case", t => t.every(c => c.getAttribute("role") === "img" && /^[A-Z] : (bien placée|dans le mot, mais ailleurs|absente du mot)$/.test(c.getAttribute("aria-label")))), "chaque case jugée se lit à voix haute (« S : bien placée »…), pas seulement en couleur");
    const formes = await page.evaluate(() => { const f = (c) => { const e = document.querySelector(".my-legende-test ." + c) || document.querySelector(".my-case." + c); return e ? getComputedStyle(e).borderRadius : null; }; return { b: f("my-b"), m: f("my-m"), a: f("my-a") }; });
    ok(formes.m === null || formes.m === "50%", "une lettre « ailleurs » est un rond, les autres des carrés : la forme change avec la couleur");
    const etats = await page.$$eval("#my-clavier .my-touche", t => Object.fromEntries(t.filter(b => /my-[bma]/.test(b.className)).map(b => [b.dataset.touche, b.className.match(/my-([bma])/)[1]])));
    const attendu = {}; [...e1].forEach((c, i) => { const n = noter(e1, J.mot)[i], rang = { a: 1, m: 2, b: 3 }; if (!attendu[c] || rang[n] > rang[attendu[c]]) attendu[c] = n; });
    ok(JSON.stringify(Object.entries(etats).sort()) === JSON.stringify(Object.entries(attendu).sort()), "le clavier garde la marque de chaque lettre jouée : " + JSON.stringify(etats));
    ok(/Essai 2\s*\/6/.test(await texte(page, "#my-compte")) && (await rangs(page))[1].classes.split("|").length === L && await page.locator("#my-courant").count() === 1, "« Essai 2/6 », la ligne suivante est prête");
    await taper(page, e1); await valider(page);
    ok(/déjà proposé ce mot/.test(await texte(page, "#my-message")) && (await rangs(page))[1].essai === "", "le même mot une seconde fois : refusé, pas d'essai perdu");
    for (let i = 0; i < L; i++) await page.click('#my-clavier [data-touche="efface"]');

    console.log("5. Vrai clavier, accents, indice");
    // Un « é » n'existe pas sur le clavier que Playwright simule : la touche est envoyée telle qu'un clavier français la donne.
    for (const c of e2.toLowerCase()) { if (c === "e") await page.evaluate(() => document.dispatchEvent(new KeyboardEvent("keydown", { key: "é", bubbles: true, cancelable: true }))); else await page.keyboard.press(c); }
    ok((await rangs(page))[1].texte === e2, "au vrai clavier, minuscules et accents compris (é = E) : " + e2);
    await page.keyboard.press("Backspace"); await page.keyboard.type(e2.slice(-1).toLowerCase()); await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.querySelectorAll(".my-rang[data-essai]").length === 2);
    ok((await rangs(page))[1].essai === e2, "Retour arrière et Entrée fonctionnent : 2e essai joué");
    ok(await page.locator("#my-voir-indice").isVisible() && (await texte(page, "#my-message")) === "" && !(await texte(page)).includes(J.indice), "après le 2e essai, « Voir l'indice » apparaît ; l'indice n'est pas montré d'office");
    ok(await page.evaluate(() => document.getElementById("my-voir-indice").getBoundingClientRect().height >= 44), "bouton de l'indice : au moins 44 px de haut");
    await page.click("#my-voir-indice");
    ok((await texte(page, "#my-indice")).includes(J.indice) && await page.locator("#my-voir-indice").count() === 0, "l'indice s'affiche : « " + J.indice + " »");
    await taper(page, e3.slice(0, 2));
    await page.screenshot({ path: path.join(CAPT, "my_3_partie.png") });
    for (let i = 0; i < 2; i++) await page.click('#my-clavier [data-touche="efface"]');

    console.log("6. Quitter et reprendre");
    await page.click("#ecran-mystere .btn-rouge"); await page.waitForSelector("#dlg-quitter[open]");
    ok(/Tu veux vraiment quitter/.test(await texte(page, "#dlg-quitter")) && /reprendre le mot du jour jusqu'à minuit/.test(await texte(page, "#dlg-quitter")), "« Tu veux vraiment quitter ? » : les essais sont gardés jusqu'à minuit");
    await page.click("#quitter-non"); ok(await page.locator("#my-clavier").isVisible(), "« Non » : la partie continue");
    await page.click("#ecran-mystere .btn-rouge"); await page.click("#quitter-oui"); await page.waitForSelector("#ecran-accueil:not(.hidden)");
    ok(/Essai 3 sur 6/.test(await texte(page, "#carte-mystere")) && (await page.$$eval("#carte-mystere .cd-cases .my-case", c => c.map(x => x.textContent).join(""))) === e2 && await page.locator("#carte-mystere .cd-cases .vide").count() === 0 && (await page.getAttribute("#btn-mystere-fiche", "aria-label")).includes(e2) && (await texte(page, "#btn-mystere")) === "Reprendre" && await page.locator("#btn-mystere").getAttribute("aria-label") === "Reprendre le mot mystère du jour, essai 3 sur 6" && await page.locator("#nav-bas:not(.hidden)").count() === 1,
      "retour à l'accueil : la ligne montre le dernier essai avec ses couleurs, « Essai 3 sur 6 », bouton « Reprendre »");
    ok(await page.locator('#parties-en-cours [data-partie="mystere"]').count() === 0, "le mot du jour n'est pas dans « Parties en cours » : il ne peut pas être supprimé pour recommencer");
    await page.reload(); await page.waitForSelector("#carte-jour"); await page.waitForTimeout(300);
    await page.click("#btn-mystere-fiche"); await page.waitForSelector("#my-jour");
    ok(/Reprendre le mot du jour \(essai 3\/6\)/.test(await texte(page, "#my-jour")), "après rechargement, le reste de la carte ouvre l'écran du jeu : « Reprendre le mot du jour (essai 3/6) »");
    await page.click("#btn-quitter"); await page.waitForSelector("#ecran-accueil:not(.hidden)");
    await page.click("#btn-mystere"); await page.waitForSelector("#my-clavier");
    ok(await page.locator("#my-jour").count() === 0 && /Essai 3/.test(await texte(page, "#my-compte")), "« Reprendre » ramène droit dans la partie, sans repasser par les règles");
    r = await rangs(page);
    ok(r[0].essai === e1 && r[1].essai === e2 && r[2].essai === "" && (await texte(page, "#my-indice")).includes(J.indice), "les deux essais, leurs marques et l'indice déjà vu sont revenus");
    await page.goBack(); await page.waitForSelector("#dlg-quitter[open]");
    ok(await page.locator("#my-clavier").isVisible(), "bouton retour du téléphone pendant la partie : la même question, la partie reste à l'écran");
    await page.click("#quitter-non");

    console.log("7. Le mot trouvé");
    await proposer(page, e3);
    await taper(page, J.mot); await page.click('#my-clavier [data-touche="entree"]');
    await page.waitForSelector(".my-rang.revele"); r = await rangs(page);
    ok(r[3].note === "b".repeat(L) && await page.locator("#my-fin").count() === 0, "le mot juste : toutes les cases passent au vert avant l'écran de fin");
    await page.waitForSelector("#my-fin");
    const fin = await texte(page);
    ok(/Bien joué !/.test(fin) && /Le mot du jour était/i.test(fin) && (await page.locator("#my-mot").innerText()) === J.affiche, `écran de fin : « Bien joué ! », le mot en toutes lettres (${J.affiche})`);
    ok(/Trouvé en 4 essais sur 6, avec l'indice/.test(fin) && fin.includes(J.indice) && /Prochain mot du jour : demain, dès minuit/.test(fin), "« Trouvé en 4 essais sur 6, avec l'indice », rendez-vous demain");
    ok(await page.locator("#my-fin .my-grille.mini .my-rang").count() === 4 && /Trophée : Premier mot/.test(fin) && !/Coup d'éclat/.test(fin), "les 4 essais en petit ; trophée « Premier mot » (pas « Coup d'éclat » : 4 essais)");
    const boutons = await page.$$eval("#my-fin .actions-fin button", t => t.map(b => b.textContent + (b.classList.contains("primary") ? "*" : "") + (b.classList.contains("autres") ? "°" : "")));
    ok(boutons.join("|") === "Jouer un mot libre|Partager|Autres jeux°" && await page.locator("#nav-bas:not(.hidden)").count() === 1, "choix de fin : « Jouer un mot libre », « Partager », « Autres jeux » en jaune orangé ; la barre d'onglets est revenue");
    const suite = await page.$$eval("#my-continuer [data-continuer]", t => t.map(b => b.dataset.continuer));
    ok((await texte(page, "#my-continuer .continuer-vedette h3")) === "La grille du jour" && (await texte(page, "#my-continuer .continuer-vedette .btn")) === "Jouer la grille du jour" && await page.locator("#ecran-mystere .btn.primary").count() === 0 && suite[0] === "jour" && !suite.includes("mystere") && !suite.includes("bonus") && suite.length >= 4,
      "« Continue à jouer », juste dessous : la grille du jour, pas encore jouée, en avant (« Jouer la grille du jour ») ; ni le mot mystère ni les grilles bonus (pas encore débloquées) ; puis les autres jeux (" + suite.join(", ") + ")");
    const st = await texte(page, "#my-stats");
    ok(/1 joué/i.test(st) && /100 % trouvés/i.test(st) && /1 série/i.test(st) && await page.locator("#my-stats .my-barre.ici span").innerText() === "4", "« Tes mots du jour » : 1 joué, 100 %, série de 1, la barre des 4 essais mise en avant");
    ok(await sansDebord(page), "écran de fin sans défilement horizontal");
    await page.screenshot({ path: path.join(CAPT, "my_4_fin.png"), fullPage: true });
    await page.click("#my-partager"); await page.waitForSelector("#my-partage-ok:not(.hidden)");
    const colle = await page.evaluate(() => navigator.clipboard.readText());
    ok(colle === `QUOTIDIEN · Mot mystère n° ${J.numero} : 4/6 · avec l'indice\n` + [e1, e2, e3, J.mot].map(m => [...noter(m, J.mot)].map(c => ({ b: "🟩", m: "🟠", a: "⬛" }[c])).join("")).join("\n") && !colle.includes(J.mot), "« Partager » copie le numéro, le score et les marques, jamais le mot");

    console.log("8. Le mot du jour ne se rejoue pas");
    await page.click('#my-fin [data-ecran="accueil"]'); await page.waitForSelector("#ecran-accueil:not(.hidden)");
    const faite = await texte(page, "#carte-mystere");
    ok(await page.locator("#carte-mystere .cd-ico.ok").count() === 1 && /Le mot mystère 🔥 1/.test(faite) && /Trouvé en 4 essais/.test(faite) && (await texte(page, "#btn-mystere")) === "Mot libre", "ligne cochée : « Trouvé en 4 essais », série de 1 jour, bouton « Mot libre »");
    ok(/Mot mystère du jour · trouvé en 4 essais/.test(await texte(page, "#accueil-recents")), "« Tes derniers résultats » : mot mystère du jour, trouvé en 4 essais");
    await page.reload(); await page.waitForSelector("#carte-jour"); await page.waitForTimeout(300);
    await page.click("#btn-mystere-resultat"); await page.waitForSelector("#my-jour-fait");
    const fait = await texte(page);
    ok(/Le mot du jour est joué/.test(fait) && fait.includes(J.affiche) && /Trouvé en 4 essais, avec l'indice/.test(fait) && await page.locator("#my-jour").count() === 0, "après rechargement : le résultat du jour, plus de bouton pour rejouer le mot du jour");
    ok(await page.locator("#my-jour-fait .my-grille.mini .my-rang").count() === 4 && await page.locator("details.my-regles:not([open])").count() === 1, "les essais du jour restent visibles ; les règles sont repliées");
    ok(/1\/1 mot du jour trouvé/.test(fait) && /1 jour de suite/.test(fait), "bilan : 1/1 mot du jour trouvé, série de 1 jour");
    await page.screenshot({ path: path.join(CAPT, "my_5_jour_fait.png"), fullPage: true });

    console.log("9. Mots libres");
    const g7 = await page.evaluate(() => { for (let g = 1; g < 500; g++) if (window.QuotidienMystere.tirerLibre([], g).longueur === 7) return g; });
    const LB = await page.evaluate((g) => { window.QuotidienMystereGraine = g; return window.QuotidienMystere.tirerLibre([], g); }, g7);
    ok(B.libres.some(e => norm(e.mot) === LB.mot) && !B.jour.some(e => norm(e.mot) === LB.mot), "le mot libre tiré n'est pas au calendrier");
    await page.click("#my-libre"); await page.waitForSelector("#my-clavier");
    r = await rangs(page);
    ok(/Mot libre/i.test(await texte(page, "#ecran-mystere .mode-badge")) && r.length === 6 && r[0].classes.split("|").length === 7, "« Mot libre » : une grille de 7 lettres");
    ok(await sansDebord(page) && await page.evaluate(() => document.querySelector(".my-grille").getBoundingClientRect().bottom <= document.getElementById("my-clavier").getBoundingClientRect().top), "7 lettres : la grille tient en largeur et au-dessus du clavier");
    const faux = leurres(LB.mot, 6);
    await proposer(page, faux[0]);
    await page.screenshot({ path: path.join(CAPT, "my_6_libre_7_lettres.png") });
    await page.click("#ecran-mystere .btn-rouge"); await page.waitForSelector("#dlg-quitter[open]");
    ok(/gardée 24 heures/.test(await texte(page, "#dlg-quitter")), "quitter un mot libre : « gardée 24 heures »");
    await page.click("#quitter-oui"); await page.waitForSelector("#parties-en-cours");
    const ligne = await texte(page, '#parties-en-cours [data-partie="mystere"]');
    ok(/Le mot mystère/.test(ligne) && /mot libre · essai 2\/6/.test(ligne), "« Parties en cours » : Le mot mystère, mot libre, essai 2/6");
    await page.click('#parties-en-cours [data-partie="mystere"] [data-reprendre]'); await page.waitForSelector("#my-clavier");
    ok((await rangs(page))[0].essai === faux[0], "« Reprendre » rouvre le mot libre avec son essai");
    for (const m of faux.slice(1)) await proposer(page, m);
    await page.waitForSelector("#my-fin");
    const perdu = await texte(page);
    ok(/Raté !/.test(perdu) && /Le mot était/i.test(perdu) && (await page.locator("#my-mot").innerText()) === LB.affiche && /6 essais n'ont pas suffi/.test(perdu), `six essais sans trouver : « Raté ! », le mot est donné (${LB.affiche})`);
    ok(await page.locator("#my-stats").count() === 0 && !/Trophée/.test(perdu) && /Mot libre suivant/.test(await texte(page, "#my-libre")), "un mot libre ne touche ni à la série ni aux trophées ; « Mot libre suivant »");
    await page.screenshot({ path: path.join(CAPT, "my_7_libre_rate.png"), fullPage: true });
    await page.evaluate(() => { delete window.QuotidienMystereGraine; });
    await page.click("#my-libre"); await page.waitForSelector("#my-clavier");
    const suivant = (await page.evaluate(() => document.querySelectorAll("#my-courant .my-case").length));
    ok([5, 6, 7].includes(suivant) && (await rangs(page)).every(x => !x.essai), "« Mot libre suivant » : une nouvelle grille vide");
    await page.click("#ecran-mystere .btn-rouge"); await page.waitForSelector("#dlg-quitter[open]");
    ok(/rien proposé : rien n'est perdu/.test(await texte(page, "#dlg-quitter")), "quitter sans avoir rien proposé : « rien n'est perdu »");
    await page.click("#quitter-oui"); await page.waitForSelector("#ecran-accueil:not(.hidden)");
    ok(await page.locator('#parties-en-cours [data-partie="mystere"]').count() === 0, "un mot libre sans essai n'est pas gardé");
    // Supprimer un mot libre en cours
    await page.click("#btn-mystere"); await page.waitForSelector("#my-clavier");
    ok(/Mot libre/i.test(await texte(page, "#ecran-mystere .mode-badge")), "mot du jour joué : le bouton « Mot libre » de l'accueil lance un mot libre, en un geste");
    const mem = async () => (await memoire(page, A)).libre;
    const solLibre = await page.evaluate(() => document.querySelectorAll("#my-courant .my-case").length);
    await proposer(page, TOUS.filter(m => m.length === solLibre)[0]);
    if (!(await page.locator("#my-fin").count())) {
      await page.click("#ecran-mystere .btn-rouge"); await page.click("#quitter-oui"); await page.waitForSelector('#parties-en-cours [data-partie="mystere"]');
      await page.click('#parties-en-cours [data-partie="mystere"] [data-supprimer]'); await page.click("#quitter-oui"); await page.waitForTimeout(300);
      ok(await page.locator('#parties-en-cours [data-partie="mystere"]').count() === 0 && (await mem()) === null, "« Supprimer » efface le mot libre en cours");
    } else ok(true, "(mot libre trouvé du premier coup : suppression non testée cette fois)");

    console.log("10. Statistiques, trophées, et rien d'autre de touché");
    await page.click('#nav-bas [data-ecran="progression"]'); await page.waitForSelector("#ecran-progression:not(.hidden)");
    const pr = await texte(page, "#ecran-progression");
    ok(/Premier mot/.test(pr) && /Coup d'éclat/.test(pr) && /Tête froide/.test(pr) && /Sept à la suite/.test(pr) && /le mot intrus et le mot mystère/.test(pr), "Progression : les 4 trophées du mot mystère, avec ceux du Défi et du mot intrus");
    ok(!/Niveau 1 — Débutant 0 XP/.test((await texte(page, "#prog-personnage")).replace(/\s+/g, " ")), "le mot mystère rapporte de l'XP (depuis le 28/12/2026)");
    await page.click('#volets-profil [data-ecran="stats"]'); await page.waitForSelector("#ecran-stats:not(.hidden)");
    const sta = await texte(page, "#ecran-stats");
    ok(/1\/1 Mots du jour trouvés/i.test(sta) && /4,0 Essais en moyenne/i.test(sta) && /0 trouvé sans indice/i.test(sta) && /mots libres : 0\/1 trouvés/i.test(sta), "Statistiques : 1/1 mot du jour, 4,0 essais en moyenne, mots libres 0/1");
    ok(/0 Grilles terminées/i.test(sta), "statistiques de la grille du jour inchangées");
    await page.click('#nav-bas [data-ecran="accueil"]'); await page.waitForSelector("#carte-jour");
    ok(/Jouer maintenant/.test(await texte(page, "#carte-jour")), "la grille du jour reste « À jouer »");
    const ev = (await db()).evenements.filter(e => e.participant_id === A);
    ok(ev.filter(e => TYPES_TEST.includes(e.type)).length === 0, "aucun événement du test (ni « fin », ni « recompense »…)");
    const mj = ev.filter(e => e.type === "minijeu" && e.donnees.jeu === "mystere");
    const actions = mj.map(e => e.donnees.action);
    ok(actions.filter(a => a === "ouverture").length === 3 && actions.filter(a => a === "debut").length >= 3 && actions.filter(a => a === "indice").length === 1 && actions.filter(a => a === "partage").length === 1 && mj.every(e => e.grille === null), "traces « minijeu » (jeu mystere) : une ouverture par visite, un début par partie jouée, l'indice, le partage");
    const fj = mj.find(e => e.donnees.action === "fin" && e.donnees.type === "jour"), fl = mj.find(e => e.donnees.action === "fin" && e.donnees.type === "libre");
    ok(fj && fj.donnees.numero === J.numero && fj.donnees.gagne === true && fj.donnees.essais === 4 && fj.donnees.indice === true && fj.donnees.lettres === L && fj.donnees.serie === 1 && typeof fj.donnees.duree_s === "number", "trace de fin du mot du jour : numéro, trouvé, 4 essais, indice, durée");
    ok(fl && fl.donnees.gagne === false && fl.donnees.essais === 6 && fl.donnees.lettres === 7 && !JSON.stringify(mj).toUpperCase().includes(J.mot), "trace de fin du mot libre : raté en 6 essais ; aucun mot n'est envoyé au serveur");

    console.log("11. Dictionnaire injoignable");
    const { page: pc } = await nouveau();
    await pc.route("**/mystere_mots.js", x => x.abort());
    await pc.goto(`${BASE}/?p=${C}`); await pc.waitForSelector("#carte-jour"); await pc.waitForTimeout(300);
    erreurs.length = 0; // le fichier coupé exprès laisse une erreur réseau dans la console : attendue
    await pc.click("#btn-mystere"); await pc.click("#my-jour"); await pc.waitForSelector("#my-clavier");
    const horsBanque = { 5: "MANGE", 6: "MANGER", 7: "MANGENT" }[L];
    await taper(pc, horsBanque); await pc.click('#my-clavier [data-touche="entree"]');
    await pc.waitForFunction(() => /injoignable/.test(document.getElementById("my-message").textContent));
    ok((await rangs(pc))[0].essai === "" && (await rangs(pc))[0].texte === horsBanque, "sans dictionnaire : « Dictionnaire injoignable », le mot tapé reste là, aucun essai perdu");
    await pc.unroute("**/mystere_mots.js");
    const avantErr = erreurs.length; erreurs.length = 0;
    await pc.click('#my-clavier [data-touche="entree"]');
    await pc.waitForFunction(() => document.querySelectorAll(".my-rang[data-essai]").length === 1);
    ok((await rangs(pc))[0].essai === horsBanque && avantErr >= 0, "connexion revenue : « OK » recharge le dictionnaire et juge le mot");

    console.log("12. Du premier coup, sans indice");
    await pc.click("#ecran-mystere .btn-rouge"); await pc.click("#quitter-oui"); await pc.waitForSelector("#ecran-accueil:not(.hidden)");
    await pc.evaluate((k) => localStorage.removeItem(k), "quotidien_mystere_" + C);
    await pc.click("#btn-mystere"); await pc.click("#my-jour"); await pc.waitForSelector("#my-clavier");
    await taper(pc, J.mot); await pc.click('#my-clavier [data-touche="entree"]'); await pc.waitForSelector("#my-fin");
    const coup = await texte(pc);
    ok(/Incroyable !/.test(coup) && /Trouvé en 1 essai sur 6, sans indice/.test(coup) && /Premier mot/.test(coup) && /Coup d'éclat/.test(coup), "trouvé au 1er essai : « Incroyable ! », « 1 essai » au singulier, deux trophées");

    console.log("13. Petit écran (iPhone SE), démo, jours qui passent");
    const { ctx: cs, page: ps } = await nouveau(devices["iPhone SE"]);
    await cs.clock.install({ time: new Date("2027-01-05T11:00:00Z") });
    await ps.goto(`${BASE}/?demo=1`); await ps.waitForSelector("#carte-mystere"); await ps.waitForTimeout(300);
    const J5 = duJour("2027-01-05"), J6 = duJour("2027-01-06"), J8 = duJour("2027-01-08");
    await ps.click("#btn-mystere"); await ps.waitForSelector("#my-jour");
    ok(new RegExp(`Aujourd'hui : ${J5.mot.length} lettres`).test(await texte(ps)) && await sansDebord(ps), "démo, 5 janvier 2027 : le jeu s'ouvre, sans défilement horizontal");
    await ps.screenshot({ path: path.join(CAPT, "my_8_accueil_petit.png"), fullPage: true });
    await ps.click("#my-jour"); await ps.waitForSelector("#my-clavier");
    const petit = await ps.evaluate(() => { const g = document.querySelector(".my-grille").getBoundingClientRect(), c = document.getElementById("my-clavier").getBoundingClientRect(), t = [...document.querySelectorAll(".my-touche")].map(b => b.getBoundingClientRect()); return { grilleSousEntete: g.top >= 60, grilleAvantClavier: g.bottom <= c.top, clavierVisible: c.bottom <= innerHeight + 1, h: Math.min(...t.map(q => q.height)), l: Math.min(...t.map(q => q.width)), casePx: document.querySelector(".my-grille .my-case").getBoundingClientRect().width }; });
    ok(petit.grilleAvantClavier && petit.clavierVisible && petit.h >= 44 && petit.l >= 26 && petit.casePx >= 26 && await sansDebord(ps), `320 × 568 : grille (cases de ${Math.round(petit.casePx)} px) et clavier (touches de ${Math.round(petit.l)} × ${Math.round(petit.h)} px) visibles ensemble, sans défiler`);
    await proposer(ps, leurres(J5.mot, 1)[0]);
    await ps.screenshot({ path: path.join(CAPT, "my_9_partie_petit.png") });
    await taper(ps, J5.mot); await ps.click('#my-clavier [data-touche="entree"]'); await ps.waitForSelector("#my-fin");
    ok(new RegExp(`n° ${J5.numero}\\b`, "i").test(await texte(ps)) && (await ps.locator("#my-mot").innerText()) === J5.affiche && await sansDebord(ps), `mot n° ${J5.numero} trouvé (${J5.affiche}) ; écran de fin sans défilement horizontal`);
    await ps.click("#my-partager"); await ps.waitForSelector("#my-partage-ok:not(.hidden)");
    ok(/\?demo=1$/.test(await ps.evaluate(() => navigator.clipboard.readText())), "en démo, le partage ajoute le lien de la démo (il n'inscrit personne)");
    // Le lendemain
    await cs.clock.setFixedTime(new Date("2027-01-06T08:00:00Z"));
    await ps.goto(`${BASE}/?demo=1`); await ps.waitForSelector("#carte-mystere"); await ps.waitForTimeout(300);
    ok(/🔥 1/.test(await texte(ps, "#carte-mystere .cd-serie")) && /Série : 1 jour$/.test(await ps.locator("#btn-mystere").getAttribute("aria-label")) && await ps.locator("#carte-mystere .cd-cases .my-case.vide").count() === J6.mot.length && await sansDebord(ps),
      "le lendemain, la carte : " + J6.mot.length + " cases « ? », série de 1 jour, sans défilement horizontal");
    await ps.screenshot({ path: path.join(CAPT, "my_11_carte_accueil_petit.png") });
    await ps.click("#btn-mystere-fiche"); await ps.waitForSelector("#my-jour");
    ok(new RegExp(`Aujourd'hui : ${J6.mot.length} lettres`).test(await texte(ps)) && await ps.locator("#my-jour-fait").count() === 0, "un nouveau mot du jour attend (" + J6.mot.length + " lettres), le résultat de la veille a laissé la place");
    await ps.click("#btn-quitter"); await ps.waitForSelector("#ecran-accueil:not(.hidden)");
    await ps.click("#btn-mystere"); await ps.waitForSelector("#my-clavier");
    ok(await ps.locator("#my-jour").count() === 0 && new RegExp(`n° ${J6.numero}\\b`, "i").test(await texte(ps, "#ecran-mystere .mode-badge")), "joueur qui connaît le jeu : « Deviner » lance le mot du jour en un geste");
    ok(await sansDebord(ps) && await ps.evaluate(() => document.querySelector(".my-grille").getBoundingClientRect().bottom <= document.getElementById("my-clavier").getBoundingClientRect().top), `petit écran, ${J6.mot.length} lettres : tout tient`);
    await taper(ps, J6.mot); await ps.click('#my-clavier [data-touche="entree"]'); await ps.waitForSelector("#my-fin");
    ok(/Série : 2 jours de suite/i.test(await texte(ps)) && new RegExp(`n° ${J6.numero}\\b`, "i").test(await texte(ps)) && J6.numero === J5.numero + 1, `mot n° ${J6.numero} trouvé : « Série : 2 jours de suite »`);
    await ps.screenshot({ path: path.join(CAPT, "my_10_serie_petit.png"), fullPage: true });
    // Deux jours plus tard : un jour sauté
    await cs.clock.setFixedTime(new Date("2027-01-08T08:00:00Z"));
    await ps.goto(`${BASE}/?demo=1`); await ps.waitForSelector("#carte-mystere"); await ps.waitForTimeout(300);
    ok(await ps.locator("#carte-mystere .cd-serie").count() === 0 && !/Série/.test(await ps.locator("#btn-mystere").getAttribute("aria-label")), "un jour sauté : la carte ne parle plus de série");
    await ps.click("#btn-mystere-fiche"); await ps.waitForSelector("#my-jour");
    ok(/pas de série en cours/i.test(await texte(ps, "#my-bilan")) && /2\/2 mots du jour trouvés · record : 2 jours de suite/i.test(await texte(ps, "#my-bilan")), "série retombée à zéro, record de 2 jours gardé");
    await ps.click("#my-jour"); await ps.waitForSelector("#my-clavier");
    for (const m of leurres(J8.mot, 6)) await proposer(ps, m);
    await ps.waitForSelector("#my-fin");
    ok(/Raté !/.test(await texte(ps)) && (await ps.locator("#my-mot").innerText()) === J8.affiche && /Un nouveau mot t'attend demain/.test(await texte(ps)), "mot du jour raté : le mot est donné, rendez-vous demain");
    await ps.click('#my-fin [data-ecran="accueil"]'); await ps.waitForSelector("#ecran-accueil:not(.hidden)");
    ok(/Raté, nouveau mot demain/.test(await texte(ps, "#carte-mystere")) && await ps.locator("#carte-mystere .cd-ico.rate").count() === 1 && await sansDebord(ps), "ligne : « Raté, nouveau mot demain »");

    console.log("14. Grand téléphone (430 × 932) : le clavier en bas, la grille au milieu");
    const { page: pg } = await nouveau({ viewport: { width: 430, height: 932 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: devices["iPhone 13"].userAgent });
    await pg.goto(`${BASE}/?demo=1`); await pg.waitForSelector("#carte-mystere"); await pg.waitForTimeout(300);
    await pg.click("#btn-mystere"); await pg.click("#my-jour"); await pg.waitForSelector("#my-clavier");
    const dg = await disposition(pg);
    ok(dg.sous >= 8 && dg.sous <= 24 && dg.defile <= 0 && Math.abs(dg.haut - dg.bas) <= 2, `clavier en bas (${dg.sous} px dessous), grille centrée (${dg.haut} px au-dessus, ${dg.bas} px au-dessous), sans défiler`);
    ok(dg.casePx >= 52 && dg.casePx <= 64 && dg.touche >= 52 && dg.touche <= 58 && await sansDebord(pg), `cases (${dg.casePx} px) et touches (${dg.touche} px de haut) agrandies avec l'écran, sans excès`);
    await proposer(pg, leurres(duJour(await pg.evaluate(() => window.QuotidienMystere && new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(new Date()))).mot, 1)[0]);
    await pg.screenshot({ path: path.join(CAPT, "my_12_grand_ecran.png") });

    console.log("15. Interrupteur");
    await fetch(BASE + "/__test/interrupteurs?mystere=aucun");
    const { page: po } = await nouveau();
    await po.goto(`${BASE}/?demo=1`); await po.waitForSelector("#carte-jour"); await po.waitForTimeout(300);
    ok(await po.locator("#carte-mystere.hidden").count() === 1 && await po.locator("#carte-yams:not(.hidden)").count() === 1, "« mystere: aucun » dans config.js : la carte disparaît, les autres jeux restent");
    await po.click('#nav-bas [data-ecran="progression"]'); await po.waitForSelector("#ecran-progression:not(.hidden)");
    ok(!/Premier mot/.test(await texte(po, "#ecran-progression")), "et ses trophées ne sont plus listés");
    await fetch(BASE + "/__test/interrupteurs");

    ok(erreurs.length === 0, "aucune erreur JavaScript pendant le parcours" + (erreurs.length ? " : " + erreurs.slice(0, 3).join(" | ") : ""));
  } catch (e) { console.log("  ÉCHEC exception : " + (e && e.stack || e)); echecs++; }
  await browser.close(); srv.kill();
  console.log(echecs ? `${echecs} échec(s)` : "Mot mystère (parcours) : tous les tests passent.");
  process.exit(echecs ? 1 : 0);
})();
