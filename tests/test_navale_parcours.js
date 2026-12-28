// Tests de bout en bout : la bataille navale. Seul contre le robot (placement de la flotte, viser puis tirer, touché-coulé,
// victoire, défaite, reprise) ; duel lancé depuis une conversation entre deux téléphones (flotte cachée, revanche, abandon,
// chrono, coupure de réseau, lien d'un visiteur, petit écran).
// Lancer : node tests/test_navale_parcours.js
const { chromium, devices } = require("playwright");
const { spawn } = require("child_process");
const fs = require("fs"), path = require("path"), vm = require("vm");
const PORT = 8847, BASE = `http://localhost:${PORT}`;
const G = require(path.join(__dirname, "..", "grilles.json"));
const BN = (() => { const w = {}; vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "navale.js"), "utf8"), vm.createContext({ window: w, localStorage: { getItem: () => null, setItem() {} } })); return w.QuotidienNavale; })();
const CAPT = process.env.CAPTURES || path.join(__dirname, "..", "captures_tests");
let echecs = 0;
const ok = (c, m, d) => { console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
const db = async () => (await fetch(BASE + "/__test/db")).json();
const outil = (u) => fetch(`${BASE}/__test/${u}`);
const rpc = async (nom, params) => (await fetch(`${BASE}/rest/v1/rpc/${nom}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) })).json();
const attendre = async (f, ms = 12000) => { const fin = Date.now() + ms; for (;;) { const r = await f().catch(() => null); if (r || Date.now() > fin) return r; await new Promise(x => setTimeout(x, 100)); } };
const sansDebord = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll("#ecran-navale *")].filter(e => e.offsetWidth && !e.closest("svg")).every(e => { const r = e.getBoundingClientRect(); return r.right <= innerWidth + 1 && r.left >= -1; }));
const bouton = (page, nom) => page.locator("#joueur-corps").getByRole("button", { name: nom });
const msg = (page) => page.locator("#bn-msg").innerText(), fin = (page) => page.locator("#bn-titre-fin").innerText({ timeout: 300 });
// Pendant le placement contre le robot, rien n'est encore en jeu : « Quitter » sort sans poser de question.
const quitter = async (page) => { await page.click("#bn-quitter"); if (await page.locator("#dlg-quitter").evaluate(d => d.open)) await page.click("#quitter-oui"); };
// Bruitages : combien de souffles (bruit filtré) et de notes le jeu a lancés depuis le début (voir effetBn).
const sons = (page) => page.evaluate(() => [window.__souffles, window.__notes]);
// Un toucher sur une case tire. Juste après l'échange des grilles, un toucher ne compte pas (voir brancherTirsBn).
const tirer = async (page, x) => { await page.waitForSelector("#bn-plateau.a-toi"); await page.waitForTimeout(300); await page.click(`#bn-cible [data-x="${x}"]`); };
// Laquelle des deux grilles est en grand ?
const enGrand = (page) => page.evaluate(() => document.getElementById("bn-cible").offsetWidth > document.getElementById("bn-moi").offsetWidth ? "adverse" : "moi");
// La flotte dessinée sur une grille, relue à l'écran (15 caractères, comme dans navale.js).
const flotteAffichee = (page, id) => page.evaluate((id) => [...document.querySelectorAll(`#${id}-navires .bn-navire`)].sort((a, b) => a.dataset.n - b.dataset.n).map(e => "" + Math.round(parseFloat(e.style.left) / 10) + Math.round(parseFloat(e.style.top) / 10) + e.dataset.s).join(""), id);
const casesDe = (flotte, pleines) => BN.lireFlotte(flotte).grille.map((i, x) => (i >= 0) === pleines ? x : -1).filter(x => x >= 0);
const pret = async (page) => { await page.waitForSelector("#bn-pose"); await page.click("#bn-pret"); };

(async () => {
  const srv = spawn("node", [path.join(__dirname, "serveur_test.js")], { env: { ...process.env, PORT: String(PORT) }, stdio: "inherit" });
  await new Promise(r => setTimeout(r, 800));
  const browser = await chromium.launch(), erreurs = []; let session = null, coupure = false;
  const telephone = async (nom, options = devices["iPhone 13"]) => {
    const ctx = await browser.newContext(options); await ctx.addInitScript(() => { try { localStorage.setItem("quotidien_regles_vues", "true"); delete Navigator.prototype.share; } catch (e) {}
      try { const P = (window.AudioContext || window.webkitAudioContext).prototype, s = P.createBufferSource, o = P.createOscillator; window.__souffles = 0; window.__notes = 0;
        P.createBufferSource = function () { window.__souffles++; return s.call(this); }; P.createOscillator = function () { window.__notes++; return o.call(this); }; } catch (e) {} });
    const page = await ctx.newPage(); page.on("pageerror", e => erreurs.push(nom + " " + e)); page.on("console", m => { if (m.type() === "error" && !coupure) erreurs.push(nom + " " + m.text()); }); return page;
  };
  const joueur = async (pseudo, avatar, options) => {
    const page = await telephone(pseudo, options), [{ id }] = await rpc("a_creer_participants", { code: "code-test", p_session: session.id, n: 1 });
    await page.goto(`${BASE}/?p=${id}`); await page.waitForSelector("#nav-bas:not(.hidden)"); await page.evaluate(([i, a]) => window.QuotidienAvatar.enregistrer(i, Object.assign({ choisi: true }, a)), [id, avatar]); await page.reload();
    await page.click('#nav-bas [data-ecran="amis"]'); await page.fill("#amis-champ-pseudo", pseudo); await page.click("#amis-form-profil button[type=submit]"); await page.waitForSelector("#amis-code", { state: "attached" }); return page;
  };
  const profil = async (ps) => (await db()).amis_profils.find(x => x.pseudo === ps), duel = async (c) => (await db()).bn_salons.find(x => x.code === c);
  const lier = async (a, b) => { const x = await profil(a), y = await profil(b); await rpc("am_ajouter", { p_joueur: x.joueur, p_code: y.code }); await rpc("am_ajouter", { p_joueur: y.joueur, p_code: x.code }); };
  const flottes = async (c) => (await outil(`bn_flottes?code=${c}`)).json();
  fs.mkdirSync(CAPT, { recursive: true });
  const photo = (page, nom, plus) => page.screenshot(Object.assign({ path: path.join(CAPT, nom + ".png") }, plus));
  try {
    const cal = {}; G.forEach((g, i) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + i); cal[new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(d)] = g.id; });
    session = await rpc("a_creer_session", { code: "code-test", p_nom: "Bataille navale", p_calendrier: cal });
    const [pa, pb] = await Promise.all([joueur("Alice", { espece: "chat", costume: "pirate" }), joueur("Bob", { espece: "renard", fond: "ciel" }, { ...devices["iPhone SE"], viewport: { width: 320, height: 568 } })]);
    await lier("Alice", "Bob");

    console.log("1. Placer sa flotte");
    await pa.click('#nav-bas [data-ecran="accueil"]'); await pa.click("#btn-navale"); await pa.waitForSelector(".p4-niveaux"); await pa.waitForTimeout(300); await photo(pa, "bn_1_accueil", { fullPage: true });
    ok(await pa.locator("[data-niveau]").count() === 3 && /Facile[\s\S]*Intermédiaire[\s\S]*Expert/.test(await pa.locator(".p4-niveaux").innerText()) && await sansDebord(pa), "de l'accueil, un geste : les trois niveaux");
    const regles = await pa.locator("#bn-regles").innerText();
    ok(/un porte-avions \(5 cases\), un croiseur \(4 cases\), deux contre-torpilleurs \(3 cases\), un torpilleur \(2 cases\)/.test(regles) && /ne se touchent jamais/.test(regles) && /touché-coulé/.test(regles) && await pa.locator(".bn-parade svg").count() === 5, "les règles classiques sont écrites, avec les cinq navires dessinés", regles);
    await pa.click('[data-niveau="facile"]'); await pa.waitForSelector("#bn-pose"); await pa.waitForTimeout(250); await photo(pa, "bn_2_placement", { fullPage: true });
    let f = await flotteAffichee(pa, "bn-pose");
    ok(!!BN.lireFlotte(f) && await pa.locator("#bn-pose .nav").count() === 17 && !await pa.locator("#nav-bas").isVisible() && await sansDebord(pa), "un geste de plus : une flotte valable est déjà posée (5 navires, 17 cases)", f);
    // Choisir le torpilleur, puis le déplacer : refusé contre un autre navire, accepté ailleurs (toucher une de ses propres cases le tournerait).
    const torpilleur = (fl) => BN.casesNavire(fl.substr(12, 3), 2), libre = (fl) => { for (let x = 0; x < 100; x++) { const p = "" + (x % 10) + Math.floor(x / 10) + fl[14], g = fl.slice(0, 12) + p; if (!torpilleur(fl).includes(x) && BN.casesNavire(p, 2) && BN.lireFlotte(g)) return { x, g }; } };
    await pa.click(`#bn-pose [data-x="${torpilleur(f)[0]}"]`); await pa.waitForTimeout(200); await photo(pa, "bn_3_choisi");
    ok(/Torpilleur \(2 cases\)/.test(await msg(pa)) && await pa.locator("#bn-pose-navires .choisi").count() === 1 && await pa.locator("#bn-pose .halo").count() > 0 && await pa.locator('#bn-navires [aria-pressed="true"]').innerText() === "Torpilleur · 2", "toucher un navire le choisit ; les cases interdites sont hachurées");
    await pa.locator("#bn-pose .halo").first().click();
    ok(/Trop près d'un autre navire/.test(await msg(pa)) && await flotteAffichee(pa, "bn-pose") === f, "posé contre un autre navire : refusé, rien ne bouge", await msg(pa));
    let cible = libre(f); await pa.click(`#bn-pose [data-x="${cible.x}"]`);
    ok(await flotteAffichee(pa, "bn-pose") === cible.g, "toucher une case libre l'y déplace", [f, await flotteAffichee(pa, "bn-pose"), cible.g]); f = cible.g;
    // Le tourner : un second toucher sur le navire choisi.
    await pa.click(`#bn-pose [data-x="${torpilleur(f)[0]}"]`); let g = await flotteAffichee(pa, "bn-pose");
    ok(!!BN.lireFlotte(g) && (g[14] !== f[14] || /Pas la place de le tourner/.test(await msg(pa))), "le toucher encore le tourne (ou dit qu'il n'y a pas la place)", [f, g]); f = g;
    // Le glisser.
    cible = libre(f); const centre = async (x) => { const r = await pa.locator(`#bn-pose [data-x="${x}"]`).boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
    const [x0, y0] = await centre(torpilleur(f)[0]), [x1, y1] = await centre(cible.x); await pa.mouse.move(x0, y0); await pa.mouse.down(); await pa.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 4 }); await pa.mouse.move(x1, y1, { steps: 4 }); await pa.mouse.up();
    ok(await flotteAffichee(pa, "bn-pose") === cible.g, "glisser un navire le déplace", [f, await flotteAffichee(pa, "bn-pose"), cible.g]); f = cible.g;
    await pa.click("#bn-melanger"); g = await flotteAffichee(pa, "bn-pose"); ok(g !== f && !!BN.lireFlotte(g) && await pa.locator("#bn-pivoter").isDisabled(), "« Mélanger » tire une autre flotte valable", g);
    await pa.click('#bn-navires [data-navire="0"]'); await pa.click("#bn-pivoter"); f = await flotteAffichee(pa, "bn-pose"); ok(!!BN.lireFlotte(f) && (f[2] !== g[2] || /Pas la place/.test(await msg(pa))), "« Tourner » tourne le navire choisi dans la liste");
    ok((await db()).bn_salons.length === 0, "tant qu'on place, rien n'est gardé ni envoyé");

    console.log("2. Seul contre le robot");
    await pa.click("#bn-pret"); await pa.waitForSelector("#bn-plateau.a-toi");
    const cle = await pa.evaluate(() => Object.keys(localStorage).find(k => k.startsWith("quotidien_navale_"))), solo = () => pa.evaluate((k) => JSON.parse(localStorage.getItem(k)).solo, cle);
    let s = await solo();
    ok(s.flotte === f && !!BN.lireFlotte(s.robot) && s.robot !== f && /Tu commences/.test(await msg(pa)) && await flotteAffichee(pa, "bn-moi") === f && await pa.locator("#bn-cible-navires .bn-navire").count() === 0, "« Flotte prête » : ma flotte en petit, la grille adverse vide, je commence", await msg(pa));
    const eau = casesDe(s.robot, false), navires = BN.lireFlotte(s.robot).navires;
    ok(await enGrand(pa) === "adverse" && await pa.locator("#bn-tirer").count() === 0, "la grille où je tire est en grand ; pas de bouton « Tirer »");
    // Le temps entre le doigt qui se lève et la case marquée, mesuré dans la page.
    const delai = await pa.evaluate((x) => { const b = document.querySelector(`#bn-cible [data-x="${x}"]`), t = performance.now(); b.click(); return b.classList.contains("eau") ? performance.now() - t : -1; }, eau[0]);
    ok(delai >= 0 && delai < 50 && (await solo()).tirs === BN.codeCase(eau[0]) && (await solo()).camps === "01", `un seul toucher tire, la case est marquée aussitôt (${Math.round(delai)} ms)`, delai);
    await pa.waitForFunction(() => document.getElementById("bn-moi").offsetWidth > document.getElementById("bn-cible").offsetWidth, null, { timeout: 3000 });
    ok(true, "à l'eau : pendant que le robot joue, ma flotte passe en grand"); await photo(pa, "bn_4_robot_joue");
    ok(await attendre(async () => /À toi !$/.test(await msg(pa))) && await enGrand(pa) === "moi", "le tir du robot tombe sur ma flotte en grand", await msg(pa));
    await pa.waitForSelector("#bn-plateau.a-toi"); ok(await enGrand(pa) === "adverse", "puis la flotte adverse revient en grand : à moi de tirer"); await pa.waitForTimeout(300);
    // Je regarde ma flotte : toucher la petite grille l'agrandit ; un toucher la remet, sans tirer.
    const avantVue = (await solo()).tirs; await pa.click("#bn-plateau-moi"); ok(await enGrand(pa) === "moi", "toucher « Ma flotte » l'agrandit"); await pa.waitForTimeout(300);
    await pa.click("#bn-plateau"); ok(await enGrand(pa) === "adverse" && (await solo()).tirs === avantVue, "toucher la petite grille adverse la remet en grand, sans tirer"); await pa.waitForTimeout(300);
    let b0 = await sons(pa); await pa.click(`#bn-cible [data-x="${eau[1]}"]`); let b1 = await sons(pa);
    ok(b1[0] - b0[0] === 2 && b1[1] - b0[1] === 1, "à l'eau : un « plouf » (une goutte, deux souffles d'éclaboussure)", [b0, b1]);
    ok(new RegExp(`^${BN.nomCase(eau[1])} : à l'eau\\. Le robot vise`).test(await msg(pa)) && await pa.locator(`#bn-cible [data-x="${eau[1]}"].eau`).count() === 1 && await pa.locator(`#bn-cible [data-x="${eau[2]}"]`).isDisabled(), "« à l'eau » ; pendant que le robot vise, je ne peux pas tirer", await msg(pa));
    ok(await attendre(async () => /^Le robot tire en [A-J]\d+ : à l'eau\. À toi !$|^Le robot touche .+, puis tire à l'eau en [A-J]\d+\. À toi !$/.test(await msg(pa))) && await pa.locator("#bn-moi .dernier").count() >= 1, "le robot répond, le jeu dit où et ce que ça donne", await msg(pa));
    // Le torpilleur adverse : touché, puis touché-coulé, à la suite.
    const t2 = navires[4].cases; await pa.waitForSelector("#bn-plateau.a-toi"); await pa.waitForTimeout(300); b0 = await sons(pa); await pa.click(`#bn-cible [data-x="${t2[0]}"]`); b1 = await sons(pa);
    ok(b1[0] - b0[0] === 1 && b1[1] - b0[1] === 2, "navire touché : un choc (un souffle, deux notes)", [b0, b1]);
    ok(new RegExp(`^${BN.nomCase(t2[0])} : touché ! Rejoue !`).test(await msg(pa)) && await pa.locator(`#bn-cible [data-x="${t2[0]}"].touche`).count() === 1, "« touché ! Rejoue ! »", await msg(pa));
    ok(await pa.locator("#bn-plateau.a-toi").count() === 1 && await enGrand(pa) === "adverse", "touché : je peux tirer encore, tout de suite");
    b0 = await sons(pa); await pa.click(`#bn-cible [data-x="${t2[1]}"]`); b1 = await sons(pa);
    ok(b1[0] - b0[0] === 2 && b1[1] - b0[1] === 2, "touché-coulé : une explosion (deux souffles, deux notes)", [b0, b1]);
    ok(new RegExp(`^${BN.nomCase(t2[1])} : touché-coulé ! Torpilleur \\(2 cases\\)\\.`).test(await msg(pa)) && await pa.locator("#bn-cible-navires .epave").count() === 1 && /Torpilleur · coulé/.test(await pa.locator("#bn-adv").innerText()) && /4 navires à couler/.test(await pa.locator("#bn-compte").innerText()), "« touché-coulé ! » : le navire apparaît, la liste est à jour", await msg(pa));
    const autour = [...new Set(t2.flatMap(x => BN.VOISINES[x]))].filter(x => !t2.includes(x));
    await pa.waitForSelector("#bn-plateau.a-toi"); await pa.waitForTimeout(200); await photo(pa, "bn_5_tirs", { fullPage: true });
    ok(await pa.locator("#bn-cible .eteinte").count() >= autour.filter(x => x !== eau[1]).length - 1 && await pa.locator(`#bn-cible [data-x="${autour.find(x => x !== eau[1])}"]`).isDisabled() && await sansDebord(pa), "autour du navire coulé, les cases s'éteignent : on ne peut plus y tirer");
    await pa.goBack(); ok(/Êtes-vous sûr de quitter/.test(await pa.locator("#quitter-titre").innerText()) && /24 heures/.test(await pa.locator("#quitter-texte").innerText()), "retour du téléphone : la même question que dans les autres jeux"); await pa.click("#quitter-non");
    const nTirs = (await solo()).tirs.length; await quitter(pa); await pa.waitForSelector("#parties-en-cours");
    ok(/Bataille navale[\s\S]*niveau facile/.test(await pa.locator('[data-partie="navale"]').innerText()) && /Partie en cours/.test(await pa.locator("#carte-navale").innerText()), "« Oui » : accueil, « Parties en cours », tuile « Partie en cours »");
    await pa.click('[data-partie="navale"] [data-reprendre]'); await pa.waitForSelector("#bn-plateau.a-toi"); ok((await solo()).tirs.length === nTirs && await pa.locator("#bn-cible-navires .epave").count() === 1 && await flotteAffichee(pa, "bn-moi") === f, "« Reprendre » : la partie est gardée, flottes et tirs");
    // Une partie presque gagnée, puis la victoire : il ne reste qu'une case à toucher.
    const reprendre = async (solo) => { await quitter(pa); await pa.evaluate(([k, s]) => { const e = JSON.parse(localStorage.getItem(k)); e.solo = s; localStorage.setItem(k, JSON.stringify(e)); }, [cle, solo]); await pa.reload(); await pa.click("#btn-navale"); await pa.click("#bn-reprendre"); };
    const R = BN.flotteAleatoire(), touches = casesDe(R, true), rates = casesDe(f, false), code = (l) => l.map(BN.codeCase);
    await reprendre({ flotte: f, robot: R, niveau: "facile", moi: 0, tirs: code(touches.slice(0, 16)).map((c, k) => c + BN.codeCase(rates[k])).join("") });   // sans « camps » : une partie d'avant la règle « qui touche rejoue »
    await tirer(pa, touches[16]); await attendre(() => fin(pa)); await pa.waitForTimeout(900); await photo(pa, "bn_6_victoire", { fullPage: true });
    const texteFin = await pa.locator("#bn-fin").innerText();
    ok(/Tu gagnes/.test(await fin(pa)) && /Flotte adverse coulée en 17 tirs/.test(texteFin) && /1 victoire sur 1/.test(texteFin) && await pa.locator("#bn-cible-navires .epave").count() === 5, "victoire : les cinq navires coulés, bilan du niveau à jour", texteFin);
    // Fin de partie, la même règle dans tous les jeux : rejouer, le niveau au-dessus, le menu du jeu, les autres jeux.
    const choixFin = (page) => page.locator("#bn-fin .actions-fin button").allInnerTexts().then(l => l.map(t => t.trim()).join(" | "));
    ok(await choixFin(pa) === "Passer au niveau intermédiaire | Rejouer | Niveaux et amis | Autres jeux" && await pa.locator("#bn-fin .btn.primary").innerText() === "Passer au niveau intermédiaire" && await sansDebord(pa), "fin gagnée : le niveau au-dessus en avant, puis rejouer, le menu du jeu et les autres jeux", await choixFin(pa));
    await pa.getByRole("button", { name: "Passer au niveau intermédiaire" }).click(); await pa.waitForSelector("#bn-pose"); ok(/intermédiaire/i.test(await pa.locator(".ch-entete").innerText()), "« Passer au niveau intermédiaire » enchaîne sur le placement");
    // La défaite : le robot (expert) n'a plus qu'une case à trouver, au milieu de mon porte-avions.
    const miens = BN.lireFlotte(f).navires, reste = miens[0].cases[2], subis = casesDe(f, true).filter(x => x !== reste), rob = casesDe(R, false);
    await reprendre({ flotte: f, robot: R, niveau: "expert", moi: 1, tirs: code(subis).map((c, k) => c + BN.codeCase(rob[k])).join("") });
    ok(await attendre(async () => /Le robot gagne/.test(await fin(pa))), "l'expert achève le navire qu'il a entamé"); await pa.waitForTimeout(600); await photo(pa, "bn_7_defaite", { fullPage: true });
    ok(/Ta flotte est coulée : il te restait 5 navires à couler/.test(await pa.locator("#bn-fin").innerText()) && await pa.locator("#bn-cible-navires .revele").count() === 5 && await pa.locator("#bn-moi-navires .epave").count() === 5, "défaite : la flotte du robot se montre en entier", await pa.locator("#bn-fin").innerText());
    ok(await choixFin(pa) === "Rejouer | Niveaux et amis | Autres jeux" && await pa.locator("#bn-fin .btn.primary").innerText() === "Rejouer", "fin perdue au plus haut niveau : rejouer, le menu du jeu, les autres jeux", await choixFin(pa));
    await pa.getByRole("button", { name: "Autres jeux" }).click(); await pa.waitForSelector("#ecran-accueil:not(.hidden)"); ok(await pa.locator("#carte-puissance").isVisible() && await pa.locator("#parties-en-cours").count() === 0, "« Autres jeux » ramène à l'accueil des jeux, sans partie en cours"); await pa.click("#btn-navale");
    ok(/1 victoire sur 1/.test(await pa.locator('[data-niveau="facile"]').innerText()) && /0 victoire sur 1/.test(await pa.locator('[data-niveau="expert"]').innerText()), "le bilan de chaque niveau est tenu");
    // Qui commence tourne d'une partie à l'autre, tous niveaux confondus : si j'ai commencé la dernière, c'est au robot.
    await pa.evaluate(() => { const k = Object.keys(localStorage).find(x => x.startsWith("quotidien_commence_")); localStorage.setItem(k, '{"navale":0}'); });
    await pa.click('[data-niveau="expert"]'); await pret(pa); ok(await attendre(async () => /^Le robot tire en/.test(await msg(pa))) && (await solo()).moi === 1, "une partie sur deux, le robot commence");
    await quitter(pa); await pa.waitForSelector("#ecran-accueil:not(.hidden)"); await pa.click('[data-partie="navale"] [data-supprimer]'); await pa.click("#quitter-oui"); ok(await pa.locator('[data-partie="navale"]').count() === 0, "« Supprimer » l'efface");
    await pa.evaluate(([k, fl, r]) => { const e = JSON.parse(localStorage.getItem(k)); e.solo = { flotte: fl, robot: r, tirs: "", niveau: "facile", moi: 0, maj: Date.now() - 25 * 3600000 }; localStorage.setItem(k, JSON.stringify(e)); }, [cle, f, R]); await pa.reload(); await pa.click("#btn-navale");
    await pa.waitForSelector("#ecran-navale [data-niveau]"); ok(await pa.locator("#bn-reprendre").count() === 0 && await pa.locator("[data-niveau]").count() === 3, "25 heures plus tard, la partie est abandonnée");
    ok((await db()).bn_salons.length === 0, "contre le robot, rien n'est envoyé au serveur");

    console.log("3. Un duel depuis la conversation");
    await pa.click('#nav-bas [data-ecran="amis"]'); await pa.locator("#amis-zone li", { hasText: "Bob" }).locator(".btn-ecrire").click(); await pa.waitForSelector("#conv-titre b"); await pa.waitForFunction(() => /Bob/.test(document.querySelector("#conv-titre").textContent));
    await pa.click("#conv-jouer"); await bouton(pa, /Bataille navale/).click(); await pa.waitForTimeout(250); await photo(pa, "bn_8_temps");
    ok(/Combien de temps/.test(await pa.locator("#joueur-titre").innerText()) && await pa.locator("#joueur-corps button").count() === 5, "« Jouer », « Bataille navale » : on choisit sans chrono, 3, 5 ou 10 minutes");
    await bouton(pa, /Sans chrono/).click(); await pa.waitForSelector("#bn-code"); const C = await pa.locator("#bn-code").innerText(); await photo(pa, "bn_9_attente");
    ok(!await pa.locator("#dlg-joueur").evaluate(d => d.open) && (await duel(C)).duree === 0, "le duel attend Bob");
    await pb.waitForSelector("#invitation:not(.hidden)"); ok(/Alice t'attend à la bataille navale/.test(await pb.locator("#invitation").innerText()), "Bob reçoit le bandeau « Alice t'attend à la bataille navale »", await pb.locator("#invitation").innerText());
    await pb.locator("#conv-liste [data-conv]").click(); await pb.waitForSelector(".conv-carte [data-partie]"); await photo(pb, "bn_10_carte");
    ok(/Bataille navale[\s\S]*en attente d'un adversaire · sans chrono/.test(await pb.locator(".conv-carte").innerText()), "et la carte dans la conversation", await pb.locator(".conv-carte").innerText());
    await pb.locator(".conv-carte [data-partie]").click(); await Promise.all([pa, pb].map(p => p.waitForSelector("#bn-pose")));
    ok(/place sa flotte/.test(await pa.locator("#bn-joueurs").innerText()) && await sansDebord(pb), "un toucher : chacun place sa flotte ; rien ne déborde à 320 px"); await photo(pb, "bn_11_placement_petit");
    const jA = (await profil("Alice")).joueur, jB = (await profil("Bob")).joueur, fA = await flotteAffichee(pa, "bn-pose");
    await pa.click("#bn-pret"); await pa.waitForSelector("#bn-cible");
    ok(/Ta flotte est en place\. Bob place encore la sienne/.test(await msg(pa)) && await pa.locator('#bn-cible [data-x="0"]').isDisabled() && (await flottes(C)).flottes[0] === fA, "Alice est prête : elle attend la flotte de Bob, sans pouvoir tirer", await msg(pa));
    ok(await attendre(async () => /flotte prête/.test(await pb.locator("#bn-joueurs .p0").innerText())), "Bob voit qu'Alice est prête");
    const fB = await flotteAffichee(pb, "bn-pose"); await pb.click("#bn-pret"); await Promise.all([pa, pb].map(p => p.waitForSelector("#bn-plateau")));
    const vueA = JSON.stringify(await rpc("bn_etat", { p_code: C, p_joueur: jA })), vueB = JSON.stringify(await rpc("bn_etat", { p_code: C, p_joueur: jB }));
    ok((await flottes(C)).flottes[1] === fB && !vueA.includes(fB) && !vueB.includes(fA) && vueA.includes(fA), "le serveur garde les deux flottes et ne montre à chacun que la sienne");
    const X = (await duel(C)).premier === 0 ? pa : pb, Y = X === pa ? pb : pa, nX = X === pa ? "Alice" : "Bob", nY = X === pa ? "Bob" : "Alice", fX = X === pa ? fA : fB, fY = X === pa ? fB : fA, jX = X === pa ? jA : jB, jY = X === pa ? jB : jA;
    ok(await attendre(async () => /Tu commences/.test(await msg(X)) && new RegExp(`À ${nX} de tirer`).test(await msg(Y))), "les deux flottes posées : la partie commence chez les deux", [await msg(X), await msg(Y)]);
    ok(await Y.locator('#bn-cible [data-x="0"]').isDisabled() && await sansDebord(pb), "pas mon tour : grille bloquée ; rien ne déborde à 320 px");
    const eauY = casesDe(fY, false), eauX = casesDe(fX, false), plY = casesDe(fY, true), plX = casesDe(fX, true), nomNavire = (fl, x) => BN.NAVIRES[BN.lireFlotte(fl).grille[x]].nom.toLowerCase();
    await tirer(X, eauY[0]);
    ok(await attendre(async () => new RegExp(`^${BN.nomCase(eauY[0])} : à l'eau\\.`).test(await msg(X)) && new RegExp(`^${nX} tire en ${BN.nomCase(eauY[0])} : à l'eau\\. À toi !`).test(await msg(Y))) && await Y.locator("#bn-moi .eau").count() === 1, "le tir arrive chez l'autre : « à l'eau »", [await msg(X), await msg(Y)]);
    await tirer(Y, plX[0]);
    ok(await attendre(async () => new RegExp(`^${BN.nomCase(plX[0])} : touché ! Rejoue !`).test(await msg(Y)) && new RegExp(`^${nY} tire en ${BN.nomCase(plX[0])} : ton ${nomNavire(fX, plX[0])} est touché\\. ${nY} rejoue…`).test(await msg(X))) && await X.locator("#bn-moi .touche").count() === 1, "« touché » : le tireur rejoue, et l'autre sait quel navire", [await msg(X), await msg(Y)]);
    await X.waitForTimeout(700); ok(await enGrand(X) === "moi" && await enGrand(Y) === "adverse", "pendant que l'autre joue, je vois ma flotte en grand"); ok(await X.evaluate(() => { const g = document.getElementById("bn-moi"), c = g.querySelector(".touche").getBoundingClientRect(); return document.getElementById("bn-moi-navires").offsetWidth > 0 && getComputedStyle(g.querySelector(".touche")).zIndex === "auto" && c.width > 20; }) && await X.evaluate(() => [...document.querySelectorAll("#ecran-navale .bn-titre")].every(t => t.scrollWidth <= t.clientWidth + 1)), "la croix passe par-dessus mon navire ; aucun titre de grille n'est coupé"); await photo(X, "bn_12_il_rejoue", { fullPage: true });
    await tirer(Y, eauX[0]);
    ok(await attendre(async () => new RegExp(`^${nY} touche une fois \\(${BN.nomCase(plX[0])}\\), puis tire à l'eau en ${BN.nomCase(eauX[0])}\\. À toi !`).test(await msg(X))) && await X.locator("#bn-moi .dernier").count() === 2, "sa série se lit d'un coup : les deux cases entourées, et la phrase", await msg(X));
    await X.waitForSelector("#bn-plateau.a-toi"); ok(await enGrand(X) === "adverse", "puis la grille où je tire revient en grand");
    await photo(pb, "bn_12_duel_petit", { fullPage: true }); await photo(pa, "bn_12_duel", { fullPage: true });
    // X part : il revient par la conversation, qui lui dit que c'est à lui.
    await X.click("#bn-quitter"); ok(/La partie t'attend/.test(await X.locator("#quitter-texte").innerText()), "sans chrono, la question le rassure"); await X.click("#quitter-oui"); await X.waitForSelector("#conv-fil");
    await X.waitForFunction(() => /à toi de jouer/.test((document.querySelector(".conv-carte") || {}).textContent)); ok(await X.locator(".conv-carte .btn.primary").innerText() === "Jouer", "« Quitter » ramène à la conversation, dont la carte dit « à toi de jouer »");
    await X.click("#conv-retour"); await X.click('#nav-bas [data-ecran="accueil"]');
    // Le gros de la partie passe par le serveur directement : X touche quinze fois de suite, tire à l'eau, puis Y aussi.
    let n = 3; const partie = (await duel(C)).partie, coup = async (j, x) => { const r = await rpc("bn_tirer", { p_code: C, p_joueur: j, p_partie: partie, p_n: n++, p_case: x }); if (!r.ok) throw new Error("tir refusé " + JSON.stringify(r).slice(0, 200)); };
    for (let k = 0; k < 15; k++) await coup(jX, plY[k]);
    await coup(jX, eauY[1]); await outil(`bn_absents?code=${C}`); await coup(jY, eauX[1]);
    await X.waitForSelector("#invitation:not(.hidden)"); ok(new RegExp(`${nY} t'attend`).test(await X.locator("#invitation").innerText()), "ailleurs dans Quotidien, le bandeau le prévient");
    await X.click("#inv-oui"); await X.waitForSelector("#bn-plateau.a-toi"); ok(await X.locator("#bn-cible .touche, #bn-cible .coule").count() === 15 && await X.locator("#bn-moi .eau").count() === 2, "« Rejoindre » rouvre la partie où elle en était");
    await tirer(X, plY[15]); await tirer(X, plY[16]);
    ok(await attendre(async () => /Tu gagnes/.test(await fin(X)) && new RegExp(`${nX} gagne`).test(await fin(Y))), "toute la flotte coulée : gagné d'un côté, perdu de l'autre"); await Y.waitForTimeout(900); await photo(Y, "bn_13_defaite", { fullPage: true });
    ok(/Toi 1 · /.test(await X.locator("#bn-fin").innerText()) && await X.locator("#bn-cible-navires .epave").count() === 5 && await Y.locator("#bn-cible-navires .revele").count() === 5 && await flotteAffichee(Y, "bn-cible") === fX, "le score du duel ; le perdant découvre la flotte qu'il cherchait", await X.locator("#bn-fin").innerText());
    await Promise.all([X.click("#bn-revanche"), Y.click("#bn-revanche").catch(() => {})]);
    ok(await attendre(async () => await X.locator("#bn-pose").count() === 1 && await Y.locator("#bn-pose").count() === 1 && /partie 2/i.test(await X.locator(".ch-entete").innerText())) && (await duel(C)).partie === 2 && (await flottes(C)).flottes.every(x => !x), "revanche demandée par les deux : une seule partie, chacun replace sa flotte");
    await pret(X); await pret(Y); ok(await attendre(async () => /Tu commences/.test(await msg(Y))), "à la revanche, c'est l'autre qui commence", await msg(Y));
    await Y.click("#bn-quitter"); ok(await Y.locator("#quitter-abandon").isVisible() && !await Y.locator("#bn-abandon").count(), "« Abandonner la partie » se trouve dans « Quitter », plus en bas de l'écran"); await Y.click("#quitter-abandon"); ok(new RegExp(`${nX} la gagne`).test(await Y.locator("#quitter-texte").innerText()), "abandonner demande confirmation"); await Y.click("#quitter-oui");
    ok(await attendre(async () => /Tu gagnes par abandon/.test(await fin(X)) && /gagne par abandon/.test(await fin(Y))), "abandon : l'autre gagne");
    await Y.click("#bn-accueil"); await Y.waitForSelector(".conv-palmares:not(.hidden)"); const pal = await Y.locator("#conv-palmares").innerText(); await photo(Y, "bn_14_bilan");
    ok(/2 parties/.test(pal) && new RegExp(`${nX} 2`).test(pal), "retour à la conversation : le total des parties y est", pal);

    console.log("4. Au chrono");
    await pa.goto(pa.url()); await pb.goto(pb.url()); await pa.click('#nav-bas [data-ecran="amis"]'); await pa.locator("#conv-liste [data-conv]").click(); await pa.waitForSelector("#conv-titre b"); await pa.waitForFunction(() => /Bob/.test(document.querySelector("#conv-titre").textContent));
    await pa.click("#conv-jouer"); await bouton(pa, /Bataille navale/).click(); await bouton(pa, /^⏱ 5 min/).click(); await pa.waitForSelector("#bn-code"); const T = await pa.locator("#bn-code").innerText();
    await pb.waitForSelector("#invitation:not(.hidden)"); await pb.click("#inv-oui"); await pret(pa); await pret(pb); await Promise.all([pa, pb].map(p => p.waitForSelector("#bn-plateau")));
    const U = (await duel(T)).premier === 0 ? pa : pb, V = U === pa ? pb : pa, heures = (p) => p.locator(".p4-horloge").allInnerTexts(), fl = (await flottes(T)).flottes, eU = casesDe(fl[U === pa ? 0 : 1], false), eV = casesDe(fl[U === pa ? 1 : 0], false);
    await U.waitForSelector("#bn-plateau.a-toi");
    ok((await heures(U)).join() === "5:00,5:00" && /chrono part après/.test(await msg(U)), "5:00 chacun, chrono arrêté jusqu'au premier tir de chacun", await heures(U));
    await tirer(U, eV[0]); await tirer(V, eU[0]); await U.waitForSelector("#bn-plateau.a-toi"); await U.waitForTimeout(2300); const h = await heures(U);
    ok(/^4:5[5-8]$/.test(h[0]) && h[1] === "5:00", "le temps de celui qui réfléchit descend, pas l'autre", h); await photo(U, "bn_15_chrono"); ok(await sansDebord(pb), "avec les chronos, rien ne déborde à 320 px");
    await tirer(U, eV[1]); await attendre(async () => /^4:5/.test((await heures(U))[0]) && /^4:59/.test((await heures(U))[1])); ok(/^4:5/.test((await heures(V))[1]), "son tir parti, c'est le chrono de l'autre qui tourne");
    await V.click("#bn-quitter"); ok(/chrono continue/.test(await V.locator("#quitter-texte").innerText()), "quitter une partie au chrono : la question prévient que le temps continue"); await outil(`bn_temps?code=${T}&ms=290000`);
    ok(await attendre(async () => /Tu gagnes au temps/.test(await fin(U)) && /gagne au temps/.test(await fin(V)), 15000), "à zéro : perdu au temps, des deux côtés"); ok(!await V.locator("#dlg-quitter").evaluate(d => d.open), "la question se ferme quand la partie finit");
    const sT = (await db()).bn_membres.filter(m => m.salon === T); ok(sT.every(m => m.parties === 1) && sT.reduce((k, m) => k + m.victoires, 0) === 1, "la partie n'est comptée qu'une fois");

    console.log("5. Réseau, liens, codes");
    await U.click("#bn-revanche"); await V.locator("#bn-revanche", { hasText: "Accepter" }).click(); await pret(U); await pret(V); await V.waitForSelector("#bn-plateau.a-toi"); const fl2 = (await flottes(T)).flottes, cibleV = casesDe(fl2[V === pa ? 1 : 0], false)[3];
    coupure = true; await V.context().setOffline(true); await V.waitForTimeout(300); await V.click(`#bn-cible [data-x="${cibleV}"]`);
    ok(new RegExp(`Tir en ${BN.nomCase(cibleV)}`).test(await msg(V)) && await V.locator("#bn-cible .route").count() === 1, "hors ligne : le tir part, la case l'attend");
    ok(await attendre(async () => /Tu commences/.test(await msg(V)) && await V.locator("#bn-cible .route").count() === 0) && (await duel(T)).tirs === "", "le tir n'est pas arrivé : rien n'est marqué, on peut retirer"); await V.context().setOffline(false);
    await tirer(V, cibleV); ok(await attendre(async () => (await duel(T)).tirs.length === 2 && await U.locator("#bn-moi .eau").count() === 1), "le réseau revient : le tir passe"); coupure = false;
    const pv = await telephone("Visiteur"); await pa.goto(pa.url()); await pa.click('#nav-bas [data-ecran="amis"]'); await pa.click("#amis-creer-btn"); await pa.click("#jeu-navale-duel-btn"); await bouton(pa, /3 min/).click(); await pa.waitForSelector("#bn-code"); const L = await pa.locator("#bn-code").innerText();
    ok(await pa.locator("#bn-amis").count() === 1 && await pa.locator("#ecran-navale .linkbox input").inputValue() === `${BASE}/?navale=${L}`, "depuis « Créer une partie » : un lien à envoyer, et les amis en ligne à inviter");
    await pv.goto(`${BASE}/?navale=${L}`); await pv.waitForSelector("#bn-champ-pseudo"); await photo(pv, "bn_16_visiteur"); ok(/Alice te défie/.test(await pv.locator("#ecran-navale").innerText()) && !await pv.locator("#nav-bas").isVisible(), "un visiteur ouvre le lien : le défi, rien d'autre");
    await pv.fill("#bn-champ-pseudo", "alice"); await pv.click("#bn-form-rejoindre button"); await attendre(async () => /déjà ce pseudo/.test(await pv.locator("#bn-err").innerText())); await pv.fill("#bn-champ-pseudo", "Zoé"); await pv.click("#bn-form-rejoindre button"); await pv.waitForSelector("#bn-pose");
    await pa.waitForSelector("#bn-pose"); ok(/Zoé/.test(await pa.locator("#bn-joueurs").innerText()) && !await pv.locator("#nav-bas").isVisible(), "pseudo déjà pris refusé, puis chacun place sa flotte");
    await pb.goto(pb.url()); await pb.click('#nav-bas [data-ecran="amis"]'); await pb.fill("#rejoindre-code", L); await pb.click("#rejoindre-form button[type=submit]"); ok(await attendre(async () => /déjà ses deux joueurs/.test(await pb.locator("#rejoindre-err").innerText())), "« Rejoindre une partie » connaît les codes de duel, et dit quand c'est complet");
    ok(/Bataille navale/.test(await pb.locator("#amis-parties").innerText()), "« Mes parties » liste les duels");
    const l = (await db()).evenements.filter(e => e.type === "minijeu" && e.donnees && e.donnees.jeu === "navale"), a = new Set(l.map(e => e.donnees.action));
    ok(["ouverture", "solo_debut", "solo_fin", "salon_cree", "salon_rejoint", "partie_finie"].every(x => a.has(x)), "traces « minijeu » envoyées", [...a]);
    ok(!erreurs.length, "aucune erreur JavaScript", erreurs.slice(0, 5));
  } catch (e) { console.error(e); echecs++; }
  await browser.close(); srv.kill(); console.log(echecs ? `\n${echecs} échec(s)` : "\nTous les tests passent"); process.exit(echecs ? 1 : 0);
})();
