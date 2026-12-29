// Tests de bout en bout : Passe-couleur. Seul (niveaux, étoiles, choc et retour au palier, chrono, défis express, sans
// filet) ; course lancée depuis une conversation entre deux téléphones (prêts, compte à rebours, arrivée, revanche,
// abandon), course express jugée à la hauteur, lien d'un visiteur, petit écran.
// La bille est jouée par le joueur automatique des tests (tests/couleur_robot.js), glissé dans la page : il décide image
// par image, donc la partie ne dépend pas du rythme d'affichage. En solo, le temps de la partie passe 4 fois plus vite.
// Lancer : node tests/test_couleur_parcours.js
const { chromium, devices } = require("playwright");
const { spawn } = require("child_process");
const fs = require("fs"), path = require("path"), vm = require("vm");
const PORT = 8810, BASE = `http://localhost:${PORT}`;
const G = require(path.join(__dirname, "..", "grilles.json"));
const CAPT = process.env.CAPTURES || path.join(__dirname, "..", "captures_tests");
const PC = (() => { const w = {}; vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "couleur.js"), "utf8"), vm.createContext({ window: w, localStorage: { getItem: () => null, setItem() {} } })); return w.QuotidienCouleur; })();
const ROBOT = fs.readFileSync(path.join(__dirname, "couleur_robot.js"), "utf8");
// Les pilotes : « robot » joue bien ; « fonceur » touche à chaque image (il finit par heurter une autre couleur) ; « immobile » ne touche jamais ; « aucun » : pas de pilote, seuls les touchers du test comptent.
const PILOTES = `(() => { const module = { exports: {} }; ${ROBOT}; const robot = module.exports.decider, P = { robot, fonceur: () => true, immobile: () => false };
  window.piloter = (nom, vitesse) => { if (!P[nom]) { delete window.QuotidienCouleurPilote; return; } const f = (...a) => P[nom](...a); f.vitesse = vitesse || 1; window.QuotidienCouleurPilote = f; }; })();`;
let echecs = 0;
const ok = (c, m, d) => { console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
const db = async () => (await fetch(BASE + "/__test/db")).json();
const outil = (u) => fetch(`${BASE}/__test/${u}`);
const rpc = async (nom, params) => (await fetch(`${BASE}/rest/v1/rpc/${nom}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) })).json();
const attendre = async (f, ms = 12000) => { const fin = Date.now() + ms; for (;;) { const r = await f().catch(() => null); if (r || Date.now() > fin) return r; await new Promise(x => setTimeout(x, 100)); } };
const sansDebord = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll("#ecran-couleur *")].filter(e => e.offsetWidth && !e.closest(".pc-jauge")).every(e => { const r = e.getBoundingClientRect(); return r.right <= innerWidth + 1 && r.left >= -1; }));
const bouton = (page, nom) => page.locator("#joueur-corps").getByRole("button", { name: nom });
const texte = (page, sel) => page.locator(sel).innerText({ timeout: 500 }).then(t => t.replace(/\s+/g, " ").trim());
const fin = (page) => texte(page, "#pc-titre-fin"), annonce = (page) => texte(page, "#pc-annonce"), metres = async (page) => parseInt(await texte(page, "#pc-haut"), 10);
const piloter = (page, nom, vitesse) => page.evaluate(([n, v]) => window.piloter(n, v), [nom, vitesse || 1]);
const choixFin = (page) => page.locator("#pc-fin .actions-fin button").allInnerTexts().then(l => l.join(" | "));
// Ce que fait le « fonceur » sur un parcours : à quelle hauteur il heurte son premier obstacle (calculé avec le moteur).
function premierChoc(P) { const E = PC.nouvelEtat(P); for (let i = 0; i < 3000; i++) { const y = E.y; if (PC.pas(P, E, true) === "choc") return { metres: PC.metres(E.haut), y, palier: E.palier }; } return null; }

(async () => {
  const srv = spawn("node", [path.join(__dirname, "serveur_test.js")], { env: { ...process.env, PORT: String(PORT) }, stdio: "inherit" });
  await new Promise(r => setTimeout(r, 800));
  const browser = await chromium.launch(), erreurs = []; let session = null;
  const telephone = async (nom, options = devices["iPhone 13"]) => {
    const ctx = await browser.newContext(options); await ctx.addInitScript(() => { try { localStorage.setItem("quotidien_regles_vues", "true"); delete Navigator.prototype.share; } catch (e) {} }); await ctx.addInitScript(PILOTES);
    const page = await ctx.newPage(); page.on("pageerror", e => erreurs.push(nom + " " + e)); page.on("console", m => { if (m.type() === "error") erreurs.push(nom + " " + m.text()); }); return page;
  };
  const joueur = async (pseudo, avatar, options) => {
    const page = await telephone(pseudo, options), [{ id }] = await rpc("a_creer_participants", { code: "code-test", p_session: session.id, n: 1 });
    await page.goto(`${BASE}/?p=${id}`); await page.waitForSelector("#nav-bas:not(.hidden)"); await page.evaluate(([i, a]) => window.QuotidienAvatar.enregistrer(i, Object.assign({ choisi: true }, a)), [id, avatar]); await page.reload();
    await page.click('#nav-bas [data-ecran="amis"]'); await page.fill("#amis-champ-pseudo", pseudo); await page.click("#amis-form-profil button[type=submit]"); await page.waitForSelector("#amis-code", { state: "attached" }); return page;
  };
  const profil = async (ps) => (await db()).amis_profils.find(x => x.pseudo === ps), course = async (c) => (await (await outil(`pc_lire?code=${c}`)).json());
  const lier = async (a, b) => { const x = await profil(a), y = await profil(b); await rpc("am_ajouter", { p_joueur: x.joueur, p_code: y.code }); await rpc("am_ajouter", { p_joueur: y.joueur, p_code: x.code }); };
  fs.mkdirSync(CAPT, { recursive: true });
  const photo = (page, nom, plus) => page.screenshot(Object.assign({ path: path.join(CAPT, nom + ".png") }, plus));
  try {
    const cal = {}; G.forEach((gr, i) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + i); cal[new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(d)] = gr.id; });
    session = await rpc("a_creer_session", { code: "code-test", p_nom: "Passe-couleur", p_calendrier: cal });
    const [pa, pb] = await Promise.all([joueur("Alice", { espece: "chat", costume: "pirate" }), joueur("Bob", { espece: "renard", fond: "ciel" }, { ...devices["iPhone SE"], viewport: { width: 320, height: 568 } })]);
    await lier("Alice", "Bob");

    console.log("1. Les niveaux");
    await pa.click('#nav-bas [data-ecran="accueil"]'); ok(/Passe-couleur[\s\S]*Niveau 1 sur 12/.test(await pa.locator("#carte-couleur").innerText()), "l'accueil a sa tuile « Passe-couleur »", await pa.locator("#carte-couleur").innerText());
    await pa.click("#btn-couleur"); await pa.waitForSelector(".pc-niveaux"); await pa.waitForTimeout(300); await photo(pa, "pc_1_accueil", { fullPage: true });
    ok(await pa.locator("[data-niveau]").count() === 12 && await pa.locator("[data-niveau]:not(:disabled)").count() === 1 && await pa.locator("[data-defi]").count() === 3 && /règles en bref/.test(await pa.locator("#ecran-couleur").innerText()) && await sansDebord(pa), "de l'accueil, un geste : 12 niveaux (le premier seul est ouvert), trois défis express, les règles en bref");
    await pa.click('[data-niveau="1"]'); await pa.waitForSelector("#pc-toile");
    ok(/Touche pour partir/.test(await annonce(pa)) && await texte(pa, "#pc-chrono") === "0:55" && !await pa.locator("#nav-bas").isVisible() && await sansDebord(pa), "un geste de plus : le niveau 1 est prêt, le chrono (55 s) ne part qu'au premier toucher", await texte(pa, "#pc-chrono"));
    await pa.waitForTimeout(700); ok(await texte(pa, "#pc-chrono") === "0:55" && await metres(pa) <= 2, "tant que je ne touche pas, rien ne bouge"); await photo(pa, "pc_2_depart");
    await pa.locator("#pc-piste").click(); await pa.waitForTimeout(1300); const h1 = await metres(pa); ok(!(await annonce(pa)) && h1 >= 2 && h1 < 12, "je touche : la bille bondit (quelques mètres)", h1);
    ok(await attendre(async () => await texte(pa, "#pc-chrono") !== "0:55", 4000) && await metres(pa) === h1, "sans toucher, elle retombe : la hauteur atteinte ne bouge plus ; le chrono tourne", [h1, await metres(pa)]);
    await pa.goBack(); ok(/Êtes-vous sûr de quitter/.test(await pa.locator("#quitter-titre").innerText()) && /ne se garde pas/.test(await pa.locator("#quitter-texte").innerText()), "retour du téléphone : la même question que dans les autres jeux, qui prévient que la partie sera perdue"); await pa.click("#quitter-non");
    // Le fonceur touche à chaque image : il heurte une autre couleur, et repart du sol.
    const N1 = PC.parcours(PC.NIVEAUX[0].graine, PC.NIVEAUX[0]), choc = premierChoc(N1);
    await piloter(pa, "fonceur"); ok(await attendre(async () => /Retour au départ/.test(await annonce(pa)), 8000), "toucher une autre couleur : la bille éclate, « Retour au départ »", await annonce(pa).catch(() => ""));
    await piloter(pa, "aucun"); ok(await metres(pa) > h1 && await metres(pa) <= choc.metres + 1, "elle s'est arrêtée au premier obstacle (au plus " + choc.metres + " m)", await metres(pa)); await photo(pa, "pc_3_choc");
    await pa.click("#pc-quitter"); await pa.click("#quitter-oui"); await pa.waitForSelector(".pc-niveaux"); ok(await pa.locator("[data-niveau]:not(:disabled)").count() === 1, "« Quitter », « Oui » : retour aux niveaux, rien n'est gagné");
    // Une vraie partie, jouée par le robot, 4 fois plus vite.
    // Le palier du niveau 1 est 12 m avant l'arrivée : à cette vitesse, son annonce ne reste que 90 ms. La page note donc chaque
    // annonce à l'instant où elle s'affiche ; la lire de temps en temps la manquait une fois sur sept environ (29/12/2026).
    await pa.click('[data-niveau="1"]'); await pa.evaluate(() => { const a = document.getElementById("pc-annonce"); window.__annonces = []; new MutationObserver(() => { if (a.classList.contains("on")) window.__annonces.push(a.textContent); }).observe(a, { childList: true, attributes: true }); });
    await piloter(pa, "robot", 4); await pa.locator("#pc-piste").click();
    ok(await attendre(() => pa.evaluate(() => window.__annonces.some(t => /^Palier 1 ✓$/.test(t))), 15000), "un palier franchi s'annonce", await pa.evaluate(() => window.__annonces));
    ok(await attendre(async () => /Niveau 1 réussi/.test(await fin(pa)), 30000), "en haut : « Niveau 1 réussi ! »", await texte(pa, "#pc-fin").catch(() => ""));
    await pa.waitForTimeout(900); await photo(pa, "pc_4_reussi", { fullPage: true });
    ok(await pa.locator("#pc-fin .pc-etoiles i.on").count() === 3 && /aucun choc · record/.test(await texte(pa, "#pc-fin")) && await choixFin(pa) === "Niveau 2 | Rejouer | Niveaux et défis | Autres jeux", "sans choc et sous le temps cible : trois étoiles ; le niveau 2 est proposé en premier", [await texte(pa, "#pc-fin"), await choixFin(pa)]);
    await pa.click("#pc-accueil"); await pa.waitForSelector(".pc-niveaux");
    ok(await pa.locator("[data-niveau]:not(:disabled)").count() === 2 && await pa.locator('[data-niveau="1"] .pc-etoiles i.on').count() === 3 && /3 ★ sur 36/.test(await texte(pa, ".pc-total")), "le niveau 2 s'ouvre ; mes étoiles sont comptées");
    // Un niveau fini avec un choc : deux étoiles. Le fonceur d'abord (un choc), puis le robot.
    await pa.click('[data-niveau="1"]'); await piloter(pa, "fonceur", 4); await pa.locator("#pc-piste").click(); await attendre(async () => /Retour au départ/.test(await annonce(pa)), 8000); await piloter(pa, "robot", 4);
    ok(await attendre(async () => /Niveau 1 réussi/.test(await fin(pa)), 30000) && await pa.locator("#pc-fin .pc-etoiles i.on").count() === 2 && /1 choc/.test(await texte(pa, "#pc-fin")) && !/record/.test(await texte(pa, "#pc-fin")), "avec un choc : deux étoiles, et pas de record", await texte(pa, "#pc-fin").catch(() => ""));
    await pa.click("#pc-accueil"); ok(await pa.locator('[data-niveau="1"] .pc-etoiles i.on').count() === 3, "le meilleur résultat reste");
    // Le chrono : personne ne joue, le temps du niveau s'écoule.
    await pa.click('[data-niveau="2"]'); await piloter(pa, "immobile", 12); await pa.locator("#pc-piste").click();
    ok(await attendre(async () => /Temps écoulé/.test(await fin(pa)), 15000) && /Tu étais à \d+ m sur 183/.test(await texte(pa, "#pc-fin")) && await choixFin(pa) === "Rejouer | Niveaux et défis | Autres jeux", "le chrono à zéro : « Temps écoulé », le niveau n'est pas gagné", [await texte(pa, "#pc-fin").catch(() => ""), await choixFin(pa)]);
    await pa.click("#pc-accueil"); ok(await pa.locator("[data-niveau]:not(:disabled)").count() === 2, "le niveau 3 reste fermé");
    await pa.click('#nav-bas [data-ecran="accueil"]'); ok(/Niveau 2 sur 12/.test(await pa.locator("#carte-couleur").innerText()), "la tuile de l'accueil suit : « Niveau 2 sur 12 »");

    console.log("2. Les défis express");
    await pa.click("#btn-couleur"); await pa.click('[data-defi="express30"]'); await pa.waitForSelector("#pc-toile");
    ok(await attendre(async () => await texte(pa, "#pc-chrono") === "0:30", 900) && /Express 30 s/i.test(await texte(pa, ".mode-badge.couleur")) && /Le plus haut possible en 30 secondes/.test(await texte(pa, "#pc-sous")), "« 30 secondes » : un chrono de 30 s, monter le plus haut possible");
    await piloter(pa, "robot", 4); await pa.locator("#pc-piste").click();
    ok(await attendre(async () => /⚡ \d+ m/.test(await fin(pa)), 20000) && /Nouveau record/.test(await texte(pa, "#pc-fin")), "au bout des 30 secondes : ma hauteur, « Nouveau record ! »", await texte(pa, "#pc-fin").catch(() => ""));
    const record = parseInt((await fin(pa)).replace(/\D+/, ""), 10); await pa.waitForTimeout(700); await photo(pa, "pc_5_express", { fullPage: true });
    ok(record > 150 && await choixFin(pa) === "Rejouer | Niveaux et défis | Autres jeux", "le robot dépasse 150 m en 30 secondes", record);
    await pa.click("[data-rejouer]"); await piloter(pa, "immobile", 12); await pa.locator("#pc-piste").click();
    ok(await attendre(async () => /⚡ \d+ m/.test(await fin(pa)), 10000) && new RegExp(`Ton record : ${record} m · aujourd'hui : ${record} m`).test(await texte(pa, "#pc-fin")), "rejouer sans faire mieux : le record et le meilleur du jour restent", await texte(pa, "#pc-fin").catch(() => ""));
    await pa.click("#pc-accueil"); ok(new RegExp(`record ${record} m · aujourd'hui ${record} m`).test(await texte(pa, '[data-defi="express30"]')), "l'accueil du jeu affiche mon record");
    await pa.click('[data-defi="survie"]'); await pa.waitForSelector("#pc-toile"); ok(await texte(pa, "#pc-chrono") === "" && /Un seul choc/.test(await texte(pa, "#pc-sous")), "« Sans filet » : pas de chrono");
    await piloter(pa, "fonceur", 2); await pa.locator("#pc-piste").click();
    ok(await attendre(async () => /🎯 \d+ m/.test(await fin(pa)), 10000) && /Sans filet/.test(await texte(pa, "#pc-fin")), "un seul choc et c'est fini : ma hauteur est gardée", await texte(pa, "#pc-fin").catch(() => "")); await pa.waitForTimeout(600); await photo(pa, "pc_6_sans_filet");
    ok((await db()).pc_salons.length === 0, "seul, rien n'est envoyé au serveur"); await pa.click("#pc-accueil");

    console.log("3. Une course depuis la conversation");
    await piloter(pa, "robot"); await piloter(pb, "aucun");
    await pa.click('#nav-bas [data-ecran="amis"]'); await pa.locator("#amis-zone li", { hasText: "Bob" }).locator(".btn-ecrire").click(); await pa.waitForSelector("#conv-titre b"); await pa.waitForFunction(() => /Bob/.test(document.querySelector("#conv-titre").textContent));
    await pa.click("#conv-jouer"); await bouton(pa, /Passe-couleur/).click(); await pa.waitForTimeout(250); await photo(pa, "pc_7_format");
    ok(/Quelle course/.test(await pa.locator("#joueur-titre").innerText()) && await pa.locator("#joueur-corps button").count() === 6 && /Course facile · premier arrivé[\s\S]*Express 60 s · le plus haut gagne/.test(await pa.locator("#joueur-corps").innerText()), "« Jouer », « Passe-couleur » : trois courses (facile, moyenne, difficile) et deux défis express", await pa.locator("#joueur-corps").innerText());
    await bouton(pa, /Course facile/).click(); await pa.waitForSelector("#pc-code"); const C = await pa.locator("#pc-code").innerText(); await photo(pa, "pc_8_attente");
    ok(!await pa.locator("#dlg-joueur").evaluate(d => d.open) && (await course(C)).format === "facile" && /En attente de ton adversaire/.test(await texte(pa, "#ecran-couleur")), "la course attend Bob");
    await pb.waitForSelector("#invitation:not(.hidden)"); ok(/Alice t'attend à Passe-couleur/.test(await pb.locator("#invitation").innerText()), "Bob reçoit le bandeau « Alice t'attend à Passe-couleur »", await pb.locator("#invitation").innerText());
    await pb.locator("#conv-liste [data-conv]").click(); await pb.waitForSelector(".conv-carte [data-partie]"); await photo(pb, "pc_9_carte");
    ok(/Passe-couleur[\s\S]*une course · en attente d'un adversaire · course facile/.test(await pb.locator(".conv-carte").innerText()), "et la carte dans la conversation", await pb.locator(".conv-carte").innerText());
    await pb.locator(".conv-carte [data-partie]").click(); await Promise.all([pa, pb].map(p => p.waitForSelector("#pc-pret")));
    ok(/Course contre Bob/.test(await texte(pa, "#ecran-couleur")) && /Course contre Alice/.test(await texte(pb, "#ecran-couleur")) && /4 secondes après/.test(await texte(pb, "#pc-etat-pret")) && (await course(C)).lancee === false && await sansDebord(pb), "un toucher : les deux sont sur la ligne de départ, rien ne part encore ; rien ne déborde à 320 px");
    await pb.waitForTimeout(300); await photo(pb, "pc_10_depart_petit");
    await pa.click("#pc-pret"); ok(await attendre(async () => /Prêt ✓/.test(await texte(pa, "#pc-pret")) && /En attente de Bob/.test(await texte(pa, "#pc-etat-pret")) && /Alice t'attend sur la ligne de départ/.test(await texte(pb, "#pc-etat-pret"))) && (await course(C)).lancee === false, "Alice est prête : Bob le voit, la course attend son accord");
    await pb.click("#pc-pret"); await Promise.all([pa, pb].map(p => p.waitForSelector("#pc-toile")));
    ok(await attendre(async () => /Départ dans [1-4]/.test(await annonce(pa)) && /Départ dans [1-4]/.test(await annonce(pb))) && (await course(C)).lancee && await metres(pa) <= 1, "Bob est prêt : compte à rebours chez les deux, personne ne peut partir avant", [await annonce(pa).catch(() => ""), await annonce(pb).catch(() => "")]);
    await photo(pa, "pc_11_decompte");
    await pa.locator("#pc-piste").click(); await pa.waitForTimeout(200); ok(await metres(pa) <= 1, "toucher pendant le compte à rebours ne fait rien");
    ok(await attendre(async () => await metres(pa) > 20, 12000) && /^[12]:\d\d$/.test(await texte(pa, "#pc-chrono")), "« Partez ! » : la bille d'Alice monte, le chrono de la course tourne", [await metres(pa), await texte(pa, "#pc-chrono")]);
    await pb.locator("#pc-piste").click(); await pb.locator("#pc-piste").click(); 
    ok(await attendre(async () => /Alice : \d+ m/.test(await texte(pb, "#pc-sous")) && parseInt((await texte(pb, "#pc-sous")).replace(/\D+/, ""), 10) > 20, 8000) && await pb.locator("#pc-j-autre:not(.hidden)").count() === 1 && await sansDebord(pb), "Bob suit Alice en direct : sa hauteur sous la piste, son pion sur la jauge", await texte(pb, "#pc-sous").catch(() => ""));
    await photo(pb, "pc_12_course_petit"); await photo(pa, "pc_12_course");
    await pb.click("#pc-quitter"); ok(/abandonner la course/.test(await pb.locator("#quitter-texte").innerText()), "quitter en pleine course : la question prévient que c'est un abandon"); await pb.click("#quitter-non");
    ok(await attendre(async () => /Tu gagnes/.test(await fin(pa)) && /Alice gagne/.test(await fin(pb)), 60000), "Alice arrive en haut : gagné d'un côté, perdu de l'autre", [await fin(pa).catch(() => ""), await fin(pb).catch(() => "")]);
    await pb.waitForTimeout(900); await photo(pb, "pc_13_defaite", { fullPage: true }); await photo(pa, "pc_13_victoire", { fullPage: true });
    const c1 = await course(C); ok(c1.gagnant === 0 && c1.fin === "arrivee" && c1.membres[0].temps_ms > 8000 && c1.membres[0].hauteur === 2000 && c1.membres[1].temps_ms === null && c1.membres[0].victoires === 1 && c1.membres[1].parties === 1, "le serveur a jugé : Alice arrivée, son temps gardé, une victoire pour elle", c1);
    ok(/Toi \d+,\d s · Bob \d+ m/.test(await texte(pa, "#pc-fin")) && /Toi 1 · Bob 0/.test(await texte(pa, "#pc-fin")) && await choixFin(pb) === "Rejouer | Retour à la conversation | Autres jeux" && await choixFin(pa) === "Rejouer | Retour à la conversation | Autres jeux", "le temps de l'une, la hauteur de l'autre, le score ; revanche, retour à la conversation, autres jeux", [await texte(pa, "#pc-fin"), await choixFin(pa), await choixFin(pb)]);
    // Revanche : Bob la demande, Alice l'accepte ; Alice abandonne en route.
    await pb.click("#pc-revanche"); ok(await attendre(async () => /Revanche : Course contre Bob/.test(await texte(pa, "#ecran-couleur")) && /Bob veut rejouer/.test(await texte(pa, "#pc-etat-pret")) && /✓ Rejouer\s*1\/2/.test(await texte(pb, "#pc-pret")) && /^Rejouer\s*1\/2$/.test(await texte(pa, "#pc-pret"))) && (await course(C)).manche === 2 && (await course(C)).graine !== c1.graine, "« Revanche » : un nouveau parcours, Bob est déjà prêt, Alice est appelée sur la ligne de départ");
    await pa.click("#pc-pret"); ok(await attendre(async () => /Départ dans|Partez/.test(await annonce(pa)) && /Départ dans|Partez/.test(await annonce(pb))), "Alice accepte : le compte à rebours repart");
    await attendre(async () => await metres(pa) > 5, 12000); await pa.goBack(); ok(/abandonner la course/.test(await pa.locator("#quitter-texte").innerText()), "(retour du téléphone en course : la même question)"); await pa.click("#quitter-oui");
    ok(await attendre(async () => /Tu gagnes par abandon/.test(await fin(pb))) && (await course(C)).fin === "abandon" && (await course(C)).gagnant === 1, "Alice abandonne : Bob gagne par abandon", await fin(pb).catch(() => ""));
    await pa.waitForSelector("#conv-fil"); ok(await attendre(async () => /Passe-couleur[\s\S]*Tu proposes une course · course ouverte · course facile[\s\S]*2 courses : toi 1 · Bob 1/.test(await pa.locator(".conv-carte").innerText())), "Alice est revenue à la conversation, où la carte donne le score", await pa.locator(".conv-carte").innerText());
    await pb.click("#pc-revanche"); ok(await attendre(async () => /on t'attend au départ/.test(await pa.locator(".conv-carte").innerText())) && await pa.locator(".conv-carte .btn.primary").innerText() === "Jouer", "Bob redemande une revanche : la carte d'Alice dit « on t'attend au départ »", await pa.locator(".conv-carte").innerText());

    console.log("4. Un défi express à deux, jugé à la hauteur");
    const A = await profil("Alice"), B = await profil("Bob"), { code: X } = await rpc("pc_creer", { p_joueur: A.joueur, p_pseudo: "Alice", p_format: "express30" }); await rpc("pc_rejoindre", { p_code: X, p_joueur: B.joueur, p_pseudo: "Bob" });
    await Promise.all([pa, pb].map(p => p.goto(`${BASE}/?couleur=${X}`))); await Promise.all([pa, pb].map(p => p.waitForSelector("#pc-pret")));
    ok(/Défi express, le plus haut en 30 secondes/.test(await texte(pa, "#ecran-couleur")), "par son lien, la course s'ouvre sur la ligne de départ", await texte(pa, ".sous-ecran"));
    await piloter(pa, "robot"); await piloter(pb, "aucun"); await pa.click("#pc-pret"); await pb.click("#pc-pret"); await Promise.all([pa, pb].map(p => p.waitForSelector("#pc-toile")));
    ok(await attendre(async () => await metres(pa) > 30, 15000) && /^0:\d\d$/.test(await texte(pa, "#pc-chrono")), "la course express part : 30 secondes au chrono");
    await pb.locator("#pc-piste").click(); await pb.waitForTimeout(1200); ok((await outil(`pc_temps?code=${X}&ms=24000`)).ok, "(le test avance l'horloge de la course de 24 secondes)");
    ok(await attendre(async () => /Tu gagnes/.test(await fin(pa)) && /Alice gagne/.test(await fin(pb)), 15000) && (await course(X)).fin === "temps" && (await course(X)).gagnant === 0, "le chrono à zéro : la plus haute gagne, jugée par le serveur", [await fin(pa).catch(() => ""), await course(X)]);
    ok(/Toi \d+ m · Bob \d+ m/.test(await texte(pa, "#pc-fin")), "les deux hauteurs sont données", await texte(pa, "#pc-fin"));
    await pa.waitForTimeout(700); await photo(pa, "pc_14_express_duel", { fullPage: true });

    console.log("5. Un visiteur, par le lien");
    const { code: V } = await rpc("pc_creer", { p_joueur: A.joueur, p_pseudo: "Alice", p_format: "moyen" });
    const pv = await telephone("Visiteur"); await pv.goto(`${BASE}/?couleur=${V}`); await pv.waitForSelector("#pc-form-rejoindre");
    ok(/Alice te défie/.test(await texte(pv, "#ecran-couleur")) && /course moyenne, premier arrivé \(2 min 30 au plus\)/.test(await texte(pv, "#ecran-couleur")) && /tu joues sans t'inscrire/.test(await texte(pv, "#ecran-couleur")) && !await pv.locator("#nav-bas").isVisible(), "un visiteur sans compte ouvre le lien : « Alice te défie », le format, et rien d'autre du site", await texte(pv, "#ecran-couleur"));
    await pv.fill("#pc-champ-pseudo", "Chloé"); await pv.click("#pc-form-rejoindre button"); await pv.waitForSelector("#pc-pret"); await photo(pv, "pc_15_visiteur");
    ok(/Course contre Alice/.test(await texte(pv, "#ecran-couleur")) && (await course(V)).membres.length === 2, "un pseudo, « Jouer » : la voilà sur la ligne de départ");
    await pv.click("#pc-pret"); ok(await attendre(async () => /Alice n'est pas là : il est prévenu|En attente d'Alice|En attente de Alice/.test(await texte(pv, "#pc-etat-pret"))), "prête avant Alice : elle attend", await texte(pv, "#pc-etat-pret"));
    const pw = await telephone("Autre"); await pw.goto(`${BASE}/?couleur=${V}`); ok(await attendre(async () => /a déjà ses deux joueurs/.test(await texte(pw, "#ecran-couleur"))), "un troisième arrive par le lien : la course est complète");
    await pw.goto(`${BASE}/?couleur=ZZZZZZ`); ok(await attendre(async () => /Course introuvable/.test(await texte(pw, "#ecran-couleur"))), "un code inconnu : « Course introuvable »");
    // Seul avec le lien du jeu, le visiteur peut aussi jouer les niveaux.
    await pw.click("#pc-retour"); await pw.waitForSelector(".pc-niveaux"); ok(await pw.locator("[data-niveau]").count() === 12 && await pw.locator("#nav-bas").isVisible() === false, "« Retour à Passe-couleur » : le visiteur a les niveaux et les défis, sans le reste du site");

    console.log("6. Créer par un code, sans liste d'amis");
    const pc = await telephone("Dan"); await pc.goto(`${BASE}/?demo=1`); await pc.waitForSelector("#btn-couleur"); await pc.click("#btn-couleur"); await pc.click("#pc-creer"); await pc.waitForSelector("#pc-form-duel");
    await pc.click('#pc-formats [data-v="express60"]'); await pc.fill("#pc-champ-pseudo", "Dan"); await pc.click("#pc-form-duel button[type=submit]"); await pc.waitForSelector("#pc-code"); const K = await pc.locator("#pc-code").innerText();
    ok((await course(K)).format === "express60" && new RegExp(`\\?couleur=${K}`).test(await pc.locator(".linkbox input").inputValue()) && /défi express, le plus haut en 60 secondes/.test(await texte(pc, "#ecran-couleur")), "sans profil d'ami : un formulaire (format, pseudo), puis le code et le lien à envoyer", await texte(pc, "#ecran-couleur"));
    await photo(pc, "pc_16_code");
    const pe = await telephone("Eve"); await pe.goto(`${BASE}/?demo=1`); await pe.waitForSelector("#btn-couleur"); await pe.click("#btn-couleur"); await pe.click("#pc-rejoindre"); await pe.fill("#pc-champ-code", K.toLowerCase()); await pe.fill("#pc-champ-pseudo", "Dan"); await pe.click("#pc-form-duel button[type=submit]");
    ok(await attendre(async () => /déjà ce pseudo/.test(await texte(pe, "#pc-err"))), "« J'ai un code » : le même pseudo que l'adversaire est refusé", await texte(pe, "#pc-err").catch(() => ""));
    await pe.fill("#pc-champ-pseudo", "Eve"); await pe.click("#pc-form-duel button[type=submit]"); await pe.waitForSelector("#pc-pret"); ok(await attendre(async () => /Course contre Eve/.test(await texte(pc, "#ecran-couleur"))), "avec un autre pseudo, elle entre : les deux sont sur la ligne de départ");
    await pe.click("#pc-retour"); await pe.waitForSelector(".pc-niveaux"); ok(/Mes courses[\s\S]*Contre Dan/.test(await texte(pe, "#ecran-couleur")), "« Mes courses » garde la course pour y revenir");

    ok(erreurs.length === 0, "aucune erreur JavaScript", erreurs.slice(0, 5));
  } catch (e) { echecs++; console.log("  ÉCHEC (arrêt) " + (e.stack || e).toString().slice(0, 900)); if (erreurs.length) console.log("  erreurs JS : " + erreurs.slice(0, 5).join(" | ")); }
  await browser.close(); srv.kill();
  console.log(echecs ? `\n${echecs} échec(s)` : "\nTout est OK");
  process.exit(echecs ? 1 : 0);
})();
