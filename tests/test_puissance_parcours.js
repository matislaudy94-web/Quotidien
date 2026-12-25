// Tests de bout en bout : le puissance 4. Seul contre les trois niveaux, reprise ; duel lancé depuis une conversation entre
// deux téléphones, revanche, abandon, chrono, coupure de réseau, lien d'un visiteur, petit écran.
// Lancer : node tests/test_puissance_parcours.js
const { chromium, devices } = require("playwright");
const { spawn } = require("child_process");
const path = require("path");
const PORT = 8801, BASE = `http://localhost:${PORT}`;
const G = require(path.join(__dirname, "..", "grilles.json"));
const CAPT = process.env.CAPTURES || path.join(__dirname, "..", "captures_tests");
let echecs = 0;
const ok = (c, m, d) => { console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
const db = async () => (await fetch(BASE + "/__test/db")).json();
const outil = (u) => fetch(`${BASE}/__test/${u}`);
const rpc = async (nom, params) => (await fetch(`${BASE}/rest/v1/rpc/${nom}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) })).json();
const attendre = async (f, ms = 12000) => { const fin = Date.now() + ms; for (;;) { const r = await f().catch(() => null); if (r || Date.now() > fin) return r; await new Promise(x => setTimeout(x, 100)); } };
const sansDebord = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll("#ecran-puissance *")].filter(e => e.offsetWidth && !e.closest("svg") && !e.closest(".p4-grille")).every(e => { const r = e.getBoundingClientRect(); return r.right <= innerWidth + 1 && r.left >= -1; }));
const bouton = (page, nom) => page.locator("#joueur-corps").getByRole("button", { name: nom });
const msg = (page) => page.locator("#p4-msg").innerText(), fin = (page) => page.locator("#p4-titre-fin").innerText({ timeout: 300 }), jetons = (page) => page.locator(".p4-jeton").count();
const quitter = async (page) => { await page.click("#p4-quitter"); await page.click("#quitter-oui"); };
const jouer = async (page, c) => { await page.waitForSelector("#p4-plateau.a-toi"); await page.locator(`[data-col="${c}"]`).click(); };

(async () => {
  const srv = spawn("node", [path.join(__dirname, "serveur_test.js")], { env: { ...process.env, PORT: String(PORT) }, stdio: "inherit" });
  await new Promise(r => setTimeout(r, 800));
  const browser = await chromium.launch(), erreurs = []; let session = null, coupure = false;
  const telephone = async (nom, options = devices["iPhone 13"]) => {
    const ctx = await browser.newContext(options); await ctx.addInitScript(() => { try { localStorage.setItem("quotidien_regles_vues", "true"); delete Navigator.prototype.share; } catch (e) {} });
    const page = await ctx.newPage(); page.on("pageerror", e => erreurs.push(nom + " " + e)); page.on("console", m => { if (m.type() === "error" && !coupure) erreurs.push(nom + " " + m.text()); }); return page;
  };
  const joueur = async (pseudo, avatar, options) => {
    const page = await telephone(pseudo, options), [{ id }] = await rpc("a_creer_participants", { code: "code-test", p_session: session.id, n: 1 });
    await page.goto(`${BASE}/?p=${id}`); await page.waitForSelector("#nav-bas:not(.hidden)"); await page.evaluate(([i, a]) => window.QuotidienAvatar.enregistrer(i, Object.assign({ choisi: true }, a)), [id, avatar]); await page.reload();
    await page.click('#nav-bas [data-ecran="amis"]'); await page.fill("#amis-champ-pseudo", pseudo); await page.click("#amis-form-profil button[type=submit]"); await page.waitForSelector("#amis-code", { state: "attached" }); return page;
  };
  const profil = async (ps) => (await db()).amis_profils.find(x => x.pseudo === ps), duel = async (c) => (await db()).p4_salons.find(x => x.code === c);
  const lier = async (a, b) => { const x = await profil(a), y = await profil(b); await rpc("am_ajouter", { p_joueur: x.joueur, p_code: y.code }); await rpc("am_ajouter", { p_joueur: y.joueur, p_code: x.code }); };
  require("fs").mkdirSync(CAPT, { recursive: true });
  const photo = (page, nom, plus) => page.screenshot(Object.assign({ path: path.join(CAPT, nom + ".png") }, plus));
  try {
    const cal = {}; G.forEach((g, i) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + i); cal[new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(d)] = g.id; });
    session = await rpc("a_creer_session", { code: "code-test", p_nom: "Puissance 4", p_calendrier: cal });
    const [pa, pb] = await Promise.all([joueur("Alice", { espece: "chat", costume: "pirate" }), joueur("Bob", { espece: "renard", fond: "ciel" }, { ...devices["iPhone SE"], viewport: { width: 320, height: 568 } })]);
    await lier("Alice", "Bob");

    console.log("1. Seul contre le robot");
    await pa.click('#nav-bas [data-ecran="accueil"]'); await pa.click("#btn-puissance"); await pa.waitForSelector(".p4-niveaux"); await pa.waitForTimeout(300); await photo(pa, "p4_1_accueil", { fullPage: true });
    ok(await pa.locator("[data-niveau]").count() === 3 && /Facile[\s\S]*Intermédiaire[\s\S]*Expert/.test(await pa.locator(".p4-niveaux").innerText()) && await sansDebord(pa), "de l'accueil, un geste : les trois niveaux");
    await pa.click('[data-niveau="facile"]'); await pa.waitForSelector("#p4-plateau.a-toi");
    ok(/Tu commences/.test(await msg(pa)) && await jetons(pa) === 0 && !await pa.locator("#nav-bas").isVisible() && await sansDebord(pa), "un geste de plus : la partie est lancée, je commence", await msg(pa));
    await jouer(pa, 3); ok(/réfléchit/.test(await msg(pa)) && await pa.locator('[data-col="0"]').isDisabled(), "mon jeton tombe, le robot réfléchit, je ne peux pas jouer à sa place");
    ok(await attendre(async () => await jetons(pa) === 2) && /Le robot a joué en colonne \d\. À toi/.test(await msg(pa)), "le robot répond, et le jeu dit où", await msg(pa)); await photo(pa, "p4_2_solo");
    await pa.goBack(); ok(/Êtes-vous sûr de quitter/.test(await pa.locator("#quitter-titre").innerText()) && /24 heures/.test(await pa.locator("#quitter-texte").innerText()), "retour du téléphone : la même question que dans les autres jeux"); await pa.click("#quitter-non"); ok(await jetons(pa) === 2, "« Non » : la partie continue");
    await quitter(pa); await pa.waitForSelector("#parties-en-cours"); ok(/Puissance 4[\s\S]*niveau facile/.test(await pa.locator('[data-partie="puissance"]').innerText()), "« Oui » : accueil, « Parties en cours »");
    await pa.click('[data-partie="puissance"] [data-reprendre]'); ok(await jetons(pa) === 2 && await pa.locator("#p4-plateau.a-toi").count() === 1, "« Reprendre » : la partie est gardée");
    // Une partie presque gagnée, puis la victoire.
    const cle = await pa.evaluate(() => Object.keys(localStorage).find(k => k.startsWith("quotidien_puissance_")));
    const reprendre = async (solo) => { await quitter(pa); await pa.evaluate(([k, s]) => { const e = JSON.parse(localStorage.getItem(k)); e.solo = s; localStorage.setItem(k, JSON.stringify(e)); }, [cle, solo]); await pa.reload(); await pa.click("#btn-puissance"); await pa.click("#p4-reprendre"); };
    await reprendre({ coups: "303130", niveau: "facile", moi: 0 }); await jouer(pa, 3); await attendre(() => fin(pa)); await pa.waitForTimeout(900); await photo(pa, "p4_3_victoire");
    ok(/Tu gagnes/.test(await fin(pa)) && await pa.locator(".p4-jeton.gagne").count() === 4 && /1 victoire sur 1/.test(await pa.locator("#p4-fin").innerText()), "victoire : les quatre jetons en avant, bilan du niveau à jour", await pa.locator("#p4-fin").innerText());
    // Fin de partie, la même règle dans tous les jeux : rejouer, le niveau au-dessus, le menu du jeu, les autres jeux.
    const choixFin = (page) => page.locator("#p4-fin .actions-fin button").allInnerTexts().then(l => l.map(t => t.trim()).join(" | "));
    ok(await choixFin(pa) === "Passer au niveau intermédiaire | Rejouer | Niveaux et amis | Autres jeux" && await pa.locator("#p4-fin .btn.primary").innerText() === "Passer au niveau intermédiaire", "fin gagnée : le niveau au-dessus en avant, puis rejouer, le menu du jeu et les autres jeux", await choixFin(pa));
    await pa.getByRole("button", { name: "Passer au niveau intermédiaire" }).click(); ok(await attendre(async () => await jetons(pa) === 0) && /intermédiaire/i.test(await pa.locator(".ch-entete").innerText()), "« Passer au niveau intermédiaire » enchaîne");
    await reprendre({ coups: "030304", niveau: "intermediaire", moi: 1 }); // au robot : colonne 0 gagne tout de suite
    ok(await attendre(async () => /Le robot gagne/.test(await fin(pa))), "le niveau intermédiaire ne rate pas une victoire");
    ok(await choixFin(pa) === "Rejouer | Essayer le niveau expert | Niveaux et amis | Autres jeux" && await pa.locator("#p4-fin .btn.primary").innerText() === "Rejouer", "fin perdue : rejouer en avant, le niveau au-dessus reste proposé", await choixFin(pa));
    await pa.getByRole("button", { name: "Autres jeux" }).click(); await pa.waitForSelector("#ecran-accueil:not(.hidden)"); ok(await pa.locator("#carte-navale").isVisible() && await pa.locator("#parties-en-cours").count() === 0, "« Autres jeux » ramène à l'accueil des jeux, sans partie en cours"); await pa.click("#btn-puissance");
    const t0 = Date.now(); await pa.click('[data-niveau="expert"]'); await jouer(pa, 3); await attendre(async () => await jetons(pa) === 2); await attendre(async () => /À toi/.test(await msg(pa)));
    ok(await jetons(pa) === 2 && Date.now() - t0 < 6000, "l'expert répond en moins de 6 secondes, sans figer la page"); await quitter(pa); await pa.waitForSelector("#ecran-accueil:not(.hidden)"); ok(/Partie en cours/.test(await pa.locator("#carte-puissance").innerText()) && /niveau expert/.test(await pa.locator('[data-partie="puissance"]').innerText()), "l'accueil propose de reprendre (tuile « Partie en cours », « Parties en cours »)");
    await pa.click('[data-partie="puissance"] [data-supprimer]'); await pa.click("#quitter-oui"); ok(await pa.locator('[data-partie="puissance"]').count() === 0, "« Supprimer » l'efface");
    await pa.evaluate((k) => { const e = JSON.parse(localStorage.getItem(k)); e.solo = { coups: "33", niveau: "facile", moi: 0, maj: Date.now() - 25 * 3600000 }; localStorage.setItem(k, JSON.stringify(e)); }, cle); await pa.reload(); await pa.click("#btn-puissance"); await pa.waitForSelector("#ecran-puissance [data-niveau]"); ok(await pa.locator("#p4-reprendre").count() === 0 && await pa.locator("[data-niveau]").count() === 3, "25 heures plus tard, la partie est abandonnée");
    ok((await db()).p4_salons.length === 0, "contre le robot, rien n'est envoyé au serveur");

    console.log("2. Un duel depuis la conversation");
    await pa.click('#nav-bas [data-ecran="amis"]'); await pa.locator("#amis-zone li", { hasText: "Bob" }).locator(".btn-ecrire").click(); await pa.waitForSelector("#conv-titre b"); await pa.waitForFunction(() => /Bob/.test(document.querySelector("#conv-titre").textContent));
    await pa.click("#conv-jouer"); await bouton(pa, /Puissance 4/).click(); await pa.waitForTimeout(250); await photo(pa, "p4_4_temps");
    ok(/Combien de temps/.test(await pa.locator("#joueur-titre").innerText()) && await pa.locator("#joueur-corps button").count() === 6, "« Jouer », « Puissance 4 » : on choisit sans chrono, 1, 3, 5 ou 10 minutes");
    await bouton(pa, /Sans chrono/).click(); await pa.waitForSelector("#p4-code"); const C = await pa.locator("#p4-code").innerText(); await photo(pa, "p4_5_attente");
    ok(!await pa.locator("#dlg-joueur").evaluate(d => d.open) && (await duel(C)).duree === 0, "le duel attend Bob");
    await pb.waitForSelector("#invitation:not(.hidden)"); ok(/Alice t'attend au puissance 4/.test(await pb.locator("#invitation").innerText()), "Bob reçoit le bandeau « Alice t'attend au puissance 4 »");
    await pb.locator("#conv-liste [data-conv]").click(); await pb.waitForSelector(".conv-carte [data-partie]"); await photo(pb, "p4_6_carte");
    ok(/Puissance 4[\s\S]*en attente d'un adversaire · sans chrono/.test(await pb.locator(".conv-carte").innerText()), "et la carte dans la conversation", await pb.locator(".conv-carte").innerText());
    await pb.locator(".conv-carte [data-partie]").click(); await Promise.all([pa, pb].map(p => p.waitForSelector("#p4-plateau")));
    const X = (await duel(C)).premier === 0 ? pa : pb, Y = X === pa ? pb : pa, nX = X === pa ? "Alice" : "Bob", nY = X === pa ? "Bob" : "Alice";
    ok(await attendre(async () => /Tu commences/.test(await msg(X)) && new RegExp(`À ${nX} de jouer`).test(await msg(Y))), "un toucher : la partie commence chez les deux");
    ok(await Y.locator('[data-col="3"]').isDisabled() && await sansDebord(pb), "pas mon tour : colonnes bloquées ; rien ne déborde à 320 px");
    await jouer(X, 3); ok(await attendre(async () => await jetons(Y) === 1 && /a joué en colonne 4. À toi/.test(await msg(Y))), "le coup arrive chez l'autre");
    ok(await X.locator(".p4-jeton").getAttribute("class").then(c => c.match(/c[01]/)[0]) === await Y.locator(".p4-jeton").getAttribute("class").then(c => c.match(/c[01]/)[0]), "même couleur sur les deux téléphones");
    await jouer(Y, 0); await jouer(X, 3); await attendre(async () => await jetons(Y) === 3); await photo(pb, "p4_7_duel_petit"); await photo(pa, "p4_7_duel");
    // X part : il revient par la conversation, qui lui dit que c'est à lui.
    await X.click("#p4-quitter"); ok(/La partie t'attend/.test(await X.locator("#quitter-texte").innerText()), "sans chrono, la question le rassure"); await X.click("#quitter-oui"); await X.waitForSelector("#conv-fil"); ok(true, "« Quitter » ramène à la conversation");
    await outil(`p4_absents?code=${C}`); await jouer(Y, 0); await X.waitForFunction(() => /à toi de jouer/.test(document.querySelector(".conv-carte").textContent)); await photo(X, "p4_8_a_toi");
    ok(await X.locator(".conv-carte .btn.primary").innerText() === "Jouer" && !await X.locator("#invitation").isVisible(), "la carte dit « à toi de jouer »");
    await X.click("#conv-retour"); await X.click('#nav-bas [data-ecran="accueil"]'); await X.waitForSelector("#invitation:not(.hidden)"); ok(new RegExp(`${nY} t'attend`).test(await X.locator("#invitation").innerText()), "ailleurs dans Quotidien, le bandeau le prévient");
    await X.click("#inv-oui"); await X.waitForSelector("#p4-plateau.a-toi"); ok(await jetons(X) === 4, "« Rejoindre » rouvre la partie où elle en était");
    await jouer(X, 3); await jouer(Y, 0); await jouer(X, 3);
    ok(await attendre(async () => /Tu gagnes/.test(await fin(X)) && new RegExp(`${nX} gagne`).test(await fin(Y))), "quatre alignés : gagné d'un côté, perdu de l'autre"); await Y.waitForTimeout(900); await photo(Y, "p4_9_defaite");
    ok(/Toi 1 · /.test(await X.locator("#p4-fin").innerText()), "le score du duel", await X.locator("#p4-fin").innerText());
    await Promise.all([X.click("#p4-revanche"), Y.click("#p4-revanche").catch(() => {})]);
    ok(await attendre(async () => /Tu commences/.test(await msg(Y)) && /partie 2/i.test(await X.locator(".ch-entete").innerText())) && (await duel(C)).partie === 2, "revanche demandée par les deux : une seule partie, l'autre commence");
    await jouer(Y, 2); await Y.click("#p4-quitter"); ok(await Y.locator("#quitter-abandon").isVisible() && !await Y.locator("#p4-abandon").count(), "« Abandonner la partie » se trouve dans « Quitter », plus en bas de l'écran"); await Y.click("#quitter-abandon"); ok(new RegExp(`${nX} la gagne`).test(await Y.locator("#quitter-texte").innerText()), "abandonner demande confirmation"); await Y.click("#quitter-oui");
    ok(await attendre(async () => /Tu gagnes par abandon/.test(await fin(X)) && /gagne par abandon/.test(await fin(Y))), "abandon : l'autre gagne");
    await Y.click("#p4-accueil"); await Y.waitForSelector(".conv-palmares:not(.hidden)"); const pal = await Y.locator("#conv-palmares").innerText(); await photo(Y, "p4_10_bilan");
    ok(/2 parties/.test(pal) && new RegExp(`${nX} 2`).test(pal), "retour à la conversation : le total des parties y est", pal);

    console.log("3. Au chrono");
    await pa.goto(pa.url()); await pb.goto(pb.url()); await pa.click('#nav-bas [data-ecran="amis"]'); await pa.locator("#conv-liste [data-conv]").click(); await pa.waitForSelector("#conv-titre b"); await pa.waitForFunction(() => /Bob/.test(document.querySelector("#conv-titre").textContent));
    await pa.click("#conv-jouer"); await bouton(pa, /Puissance 4/).click(); await bouton(pa, /^⏱ 5 min/).click(); await pa.waitForSelector("#p4-code"); const T = await pa.locator("#p4-code").innerText();
    await pb.waitForSelector("#invitation:not(.hidden)"); await pb.click("#inv-oui"); await Promise.all([pa, pb].map(p => p.waitForSelector("#p4-plateau")));
    const U = (await duel(T)).premier === 0 ? pa : pb, V = U === pa ? pb : pa, heures = (p) => p.locator(".p4-horloge").allInnerTexts();
    ok((await heures(U)).join() === "5:00,5:00" && /chrono part après/.test(await msg(U)), "5:00 chacun, chrono arrêté jusqu'au premier coup de chacun", await heures(U));
    await jouer(U, 3); await jouer(V, 3); await U.waitForSelector("#p4-plateau.a-toi"); await U.waitForTimeout(2300); const h = await heures(U);
    ok(/^4:5[5-8]$/.test(h[0]) && h[1] === "5:00", "le temps de celui qui réfléchit descend, pas l'autre", h); await photo(U, "p4_11_chrono"); ok(await sansDebord(pb), "avec les chronos, rien ne déborde à 320 px");
    await jouer(U, 2); await attendre(async () => /^4:5/.test((await heures(U))[0]) && /^4:59/.test((await heures(U))[1])); ok(/^4:5/.test((await heures(V))[1]), "son coup joué, c'est le chrono de l'autre qui tourne");
    await V.click("#p4-quitter"); ok(/chrono continue/.test(await V.locator("#quitter-texte").innerText()), "quitter une partie au chrono : la question prévient que le temps continue"); await outil(`p4_temps?code=${T}&ms=290000`);
    await attendre(async () => await V.locator(".p4-horloge.urgent").count() === 1); await photo(V, "p4_12_urgent");
    ok(await attendre(async () => /Tu gagnes au temps/.test(await fin(U)) && /gagne au temps/.test(await fin(V)), 15000), "à zéro : perdu au temps, des deux côtés"); ok(!await V.locator("#dlg-quitter").evaluate(d => d.open), "la question se ferme quand la partie finit");
    const sT = (await db()).p4_membres.filter(m => m.salon === T); ok(sT.every(m => m.parties === 1) && sT.reduce((n, m) => n + m.victoires, 0) === 1, "la partie n'est comptée qu'une fois");

    console.log("4. Réseau, liens, codes");
    await U.click("#p4-revanche"); await V.locator("#p4-revanche", { hasText: "Accepter" }).click(); await V.waitForSelector("#p4-plateau.a-toi"); coupure = true; await V.context().setOffline(true); await V.locator('[data-col="5"]').click(); ok(await jetons(V) === 1, "hors ligne : le jeton tombe");
    ok(await attendre(async () => await jetons(V) === 0 && /À toi|Tu commences/.test(await msg(V))), "le coup n'est pas parti : il est repris, on peut rejouer"); await V.context().setOffline(false); await jouer(V, 5); ok(await attendre(async () => await jetons(U) === 1), "le réseau revient : le coup passe"); coupure = false;
    const pv = await telephone("Visiteur"); await pa.goto(pa.url()); await pa.click('#nav-bas [data-ecran="amis"]'); await pa.click("#amis-creer-btn"); await pa.click("#jeu-puissance-duel-btn"); await bouton(pa, /3 min/).click(); await pa.waitForSelector("#p4-code"); const L = await pa.locator("#p4-code").innerText();
    ok(await pa.locator("#p4-amis").count() === 1 && await pa.locator("#ecran-puissance .linkbox input").inputValue() === `${BASE}/?puissance=${L}`, "depuis « Créer une partie » : un lien à envoyer, et les amis en ligne à inviter");
    await pv.goto(`${BASE}/?puissance=${L}`); await pv.waitForSelector("#p4-champ-pseudo"); await photo(pv, "p4_13_visiteur"); ok(/Alice te défie/.test(await pv.locator("#ecran-puissance").innerText()) && !await pv.locator("#nav-bas").isVisible(), "un visiteur ouvre le lien : le défi, rien d'autre");
    await pv.fill("#p4-champ-pseudo", "alice"); await pv.click("#p4-form-rejoindre button"); await attendre(async () => /déjà ce pseudo/.test(await pv.locator("#p4-err").innerText())); await pv.fill("#p4-champ-pseudo", "Zoé"); await pv.click("#p4-form-rejoindre button"); await pv.waitForSelector("#p4-plateau");
    await pa.waitForSelector("#p4-plateau"); ok(/Zoé/.test(await pa.locator("#p4-joueurs").innerText()), "pseudo déjà pris refusé, puis la partie commence");
    await pb.goto(pb.url()); await pb.click('#nav-bas [data-ecran="amis"]'); await pb.fill("#rejoindre-code", L); await pb.click("#rejoindre-form button[type=submit]"); ok(await attendre(async () => /déjà ses deux joueurs/.test(await pb.locator("#rejoindre-err").innerText())), "« Rejoindre une partie » connaît les codes de duel, et dit quand c'est complet");
    ok(/Puissance 4/.test(await pb.locator("#amis-parties").innerText()), "« Mes parties » liste les duels");
    const l = (await db()).evenements.filter(e => e.type === "minijeu" && e.donnees && e.donnees.jeu === "puissance"), a = new Set(l.map(e => e.donnees.action));
    ok(["ouverture", "solo_debut", "solo_fin", "salon_cree", "salon_rejoint", "partie_finie"].every(x => a.has(x)), "traces « minijeu » envoyées", [...a]);
    ok(!erreurs.length, "aucune erreur JavaScript", erreurs.slice(0, 5));
  } catch (e) { console.error(e); echecs++; }
  await browser.close(); srv.kill(); console.log(echecs ? `\n${echecs} échec(s)` : "\nTous les tests passent"); process.exit(echecs ? 1 : 0);
})();
