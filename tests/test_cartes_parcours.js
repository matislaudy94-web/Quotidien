// Tests de bout en bout de ULTIMO (Playwright, émulation iPhone) : carte du jeu dans les onglets, règles et
// variantes au choix, partie rapide contre des robots (cartes posables, joker, pioche, annonce, oubli, cumul, 7 qui
// échange, manches, podium, reprise), table entre amis à 3 téléphones + 1 robot (mains cachées, discussion, réactions,
// chrono, pilote automatique, quitter et revenir, manche suivante, podium), demande d'ami, invitation, signalement,
// blocage, visiteur non participant, mesures du test non contaminées.
// Lancer : node tests/test_cartes_parcours.js
const { chromium, devices } = require("playwright");
const { spawn } = require("child_process");
const fs = require("fs"), path = require("path"), vm = require("vm");
const PORT = 8787, BASE = `http://localhost:${PORT}`;
const G = require(path.join(__dirname, "..", "grilles.json"));
const CAPT = process.env.CAPTURES || path.join(__dirname, "..", "captures_tests");
const K = (() => { const w = {}; vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "cartes.js"), "utf8"), vm.createContext({ window: w, localStorage: { getItem: () => null, setItem() {} } })); return w.QuotidienCartes; })();
let echecs = 0;
const ok = (c, m) => { console.log((c ? "  OK   " : "  ÉCHEC ") + m); if (!c) echecs++; };
const db = async () => (await fetch(BASE + "/__test/db")).json();
const rpc = async (nom, params) => (await fetch(`${BASE}/rest/v1/rpc/${nom}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) })).json();
const outil = async (chemin, corps) => (await fetch(BASE + chemin, corps ? { method: "POST", body: JSON.stringify(corps) } : {})).text();
const texte = (page, id = "ecran-cartes") => page.locator("#" + id).innerText();
const attendre = (page, re, id = "ecran-cartes", timeout = 12000) => page.waitForFunction(([i, s, f]) => new RegExp(s, f).test(document.getElementById(i).innerText), [id, re.source, re.flags], { timeout });
const capture = (page, nom) => page.screenshot({ path: path.join(CAPT, nom), fullPage: true });
// Cartes : c(famille, rang). Familles 0 Soleil, 1 Vague, 2 Trèfle, 3 Lune ; rang 0 = le 0, 1 à 9 = les chiffres, 23 = +2.
const c = (f, rang) => 25 * f + rang, S = 0, V = 1, T = 2, L = 3;
// Un état complet : les mains et le dessus donnés, le reste du paquet en pioche (prochaines : les cartes « ensuite »).
function etat(mains, dessus, plus, ensuite) {
  const prises = new Set(mains.flat().concat([dessus], ensuite || [])), pioche = []; for (let x = K.TOTAL - 1; x >= 0; x--) if (!prises.has(x)) pioche.push(x);
  return Object.assign({ nb: mains.length, regles: K.regles(), mains, pioche: pioche.concat((ensuite || []).slice().reverse()), defausse: [dessus], famille: K.famille(dessus), sens: 1, tour: 0, cumul: 0, piochee: null, passes: 0,
    gagnant: null, champion: null, manche: 1, premier: 0, scores: mains.map(() => 0), points: mains.map(() => 0), graine: 4242, n: 1 }, plus || {});
}
const monTour = (page) => page.waitForSelector("#dc-main.choix", { timeout: 20000 });
const poser = (page, carte) => page.locator(`#dc-main [data-c="${carte}"]`).click();
const main = (page) => page.evaluate(() => [...document.querySelectorAll("#dc-main [data-c]")].map(b => Number(b.dataset.c)));
// Attendre qu'un téléphone affiche bien cette main (après une position imposée au serveur).
const aLaMain = (page, cartes) => page.waitForFunction((att) => { const m = [...document.querySelectorAll("#dc-main [data-c]")].map(b => Number(b.dataset.c)).sort((a, b) => a - b); return m.join() === att; }, cartes.slice().sort((a, b) => a - b).join(), { timeout: 12000 });
const jouables = (page) => page.evaluate(() => [...document.querySelectorAll("#dc-main .jouable")].map(b => Number(b.dataset.c)).sort((a, b) => a - b));

// Fin de manche : la suite s'affiche sur le tapis, en entier dans l'écran.
const auMilieuDuTapis = (page) => page.evaluate(() => { const z = document.getElementById("dc-suite-zone").getBoundingClientRect(), t = document.getElementById("dc-table").getBoundingClientRect(); return z.width > 0 && z.top >= Math.max(0, t.top) && z.bottom <= Math.min(innerHeight, t.bottom) && z.left >= t.left && z.right <= t.right && Math.abs((z.top + z.bottom) - (t.top + t.bottom)) < 24; });

(async () => {
  const srv = spawn("node", [path.join(__dirname, "serveur_test.js")], { env: { ...process.env, PORT: String(PORT) }, stdio: "inherit" });
  await new Promise(r => setTimeout(r, 800));
  const browser = await chromium.launch();
  const erreurs = [];
  const nouveau = async (ecran) => {
    const ctx = await browser.newContext({ ...devices["iPhone 13"], ...(ecran ? { viewport: ecran } : {}), permissions: ["clipboard-read", "clipboard-write"] });
    await ctx.addInitScript(() => { try { localStorage.setItem("quotidien_regles_vues", "true"); localStorage.setItem("quotidien_regles_vues_demo", "true"); delete Navigator.prototype.share; } catch (e) {} });
    const page = await ctx.newPage();
    page.on("pageerror", e => erreurs.push(String(e)));
    page.on("console", m => { if (m.type() === "error" && !/401/.test(m.text())) erreurs.push(m.text()); });
    return { ctx, page };
  };
  fs.mkdirSync(CAPT, { recursive: true });
  try {
    const cal = {}; G.forEach((g, i) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + i); cal[new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(d)] = g.id; });
    const s = await rpc("a_creer_session", { code: "code-test", p_nom: "Cartes", p_calendrier: cal });
    const [{ id: A }, { id: B }, { id: C }] = await rpc("a_creer_participants", { code: "code-test", p_session: s.id, n: 3 });
    const onglet = (page) => page.evaluate(() => { const b = document.querySelector("#nav-bas button.on"); return b && b.dataset.ecran; });
    const memoire = (page, pid) => page.evaluate((p) => window.QuotidienCartes.lire(p), pid);
    // Partie rapide : une position imposée est écrite comme « partie en cours », puis reprise depuis la page du jeu.
    const SIEGES2 = [{ pseudo: "Alice", bot: false, moi: true }, { pseudo: "Robo", bot: true, moi: false }];
    const reprendre = async (page, e, sieges) => {
      await page.goto(`${BASE}/?p=${A}`); await page.waitForSelector("#nav-bas:not(.hidden)");
      await page.evaluate(([p, solo]) => window.QuotidienCartes.garderSolo(p, solo), [A, { etat: e, sieges: sieges || SIEGES2, coups: 0 }]);
      await page.click("#btn-cartes"); await page.click("#dc-reprendre"); await page.waitForSelector("#dc-table .dc-siege");
    };

    console.log("1. Accueil et page du jeu");
    const { page: pa } = await nouveau();
    await pa.goto(`${BASE}/?p=${A}`); await pa.waitForSelector("#nav-bas:not(.hidden)");
    ok(/Ultimo/.test(await pa.locator("#carte-cartes").innerText()) && /Seul ou jusqu'à 6/.test(await pa.locator("#carte-cartes").innerText()), "accueil : tuile « Ultimo »");
    ok((await pa.$$eval("#nav-bas button:not(.hidden)", b => b.map(x => x.dataset.ecran))).join() === "accueil,amis,progression" && !/uno/i.test(await pa.locator("body").innerText()), "trois onglets, le jeu se lance depuis l'accueil ; le nom d'un jeu du commerce n'apparaît nulle part");
    await pa.click("#btn-cartes"); await pa.waitForSelector("#dc-solo");
    let acc = await texte(pa);
    ok(await onglet(pa) === "accueil" && await pa.locator("#btn-quitter").isVisible() && !/Retour aux jeux|Retour à « Entre amis »/.test(acc), "ouvert par sa tuile, le jeu reste dans l'onglet Accueil ; un seul retour, la flèche du haut");
    ok(/1 à 5 robots/.test(acc) && /jusqu'à 6 joueurs/.test(acc), "la page du jeu présente la partie rapide et la table entre amis");
    ok(/même famille/.test(acc) && /Soleil, Vague, Trèfle, Lune/.test(acc) && /Pioche/.test(acc) && /« Ultimo ! »/.test(acc) && /« Contre ! »/.test(acc) && /piocher 2 cartes/.test(acc) && /Le premier à 3 manches gagne la partie/.test(acc), "règles principales affichées");
    await pa.click("#ecran-cartes details summary");
    acc = await texte(pa);
    ok(/Blocage : le joueur suivant passe son tour/.test(acc) && /Demi-tour : le sens du jeu change/.test(acc) && /\+2 : le joueur suivant pioche 2 cartes/.test(acc) && /Joker \+4 : tu choisis la famille, et le suivant pioche 4 cartes/.test(acc) && (await pa.locator(".dc-legende .dc-carte svg").count()) === 5, "cartes spéciales expliquées, chacune avec son dessin");
    await pa.click("#dc-reglages summary");
    ok((await pa.locator("#dc-reglages [data-variante]").count()) === 4 && (await pa.locator('[data-reglage="adversaires"] button').count()) === 5 && (await pa.locator('[data-reglage="but"] button').allInnerTexts()).join() === "1,3,5,10" && (await pa.locator('[data-reglage="main"] button').allInnerTexts()).join() === "5,7,9",
      "règles au choix : 1 à 5 adversaires, 1, 3, 5 ou 10 manches, 5, 7 ou 9 cartes, 4 variantes");
    await pa.click('[data-reglage="adversaires"] button[data-v="5"]'); await pa.click('[data-reglage="but"] button[data-v="5"]'); await pa.click('[data-variante="cumul"]'); await pa.click('[data-variante="sept"]');
    let mem = await memoire(pa, A);
    ok(mem.adversaires === 5 && mem.regles.but === 5 && mem.regles.cumul && mem.regles.sept && mem.regles.annonce && /5 adversaires, 5 manches à gagner/.test(await texte(pa)) && /Le premier à 5 manches gagne la partie/.test(await texte(pa)) && await pa.locator("#dc-reglages").evaluate(d => d.open),
      "mes choix sont gardés, le résumé et la règle affichée suivent, le panneau reste ouvert");
    await pa.waitForTimeout(400); await capture(pa, "cartes_1_accueil_regles.png");

    console.log("2. Partie rapide : la table à 6");
    await pa.click("#dc-solo"); await pa.waitForSelector("#dc-table .dc-siege");
    await pa.waitForFunction(() => document.querySelectorAll("#dc-main [data-c]").length === 7, null, { timeout: 8000 });
    mem = await memoire(pa, A);
    ok((await pa.locator(".dc-siege").count()) === 6 && (await pa.locator(".dc-siege.moi").count()) === 1 && mem.solo.etat.nb === 6 && mem.solo.sieges.filter(x => x.bot).length === 5 && mem.solo.etat.regles.cumul && mem.solo.etat.regles.but === 5, "6 sièges autour de la table (moi + 5 robots), avec les règles choisies");
    ok(await pa.locator("#nav-bas").isHidden() && K.equilibre(mem.solo.etat.mains.flat().length === 42 ? (() => { const p = []; for (let k = 0; k < 42; k++) p.push(mem.solo.etat.mains[k % 6][Math.floor(k / 6)]); return p.concat(Array(66).fill(0)); })() : [], 6, 7) || mem.solo.etat.n > 1,
      "pendant la partie la barre de navigation s'efface ; la donne est équilibrée");
    ok(/Manche 1/.test(await pa.locator("#dc-score").innerText()) && /premier à 5 manches/.test(await pa.locator("#dc-score").innerText()) && (await pa.locator("#dc-defausse .dc-carte").count()) >= 1 && /Pioche : \d+ cartes/.test(await pa.getAttribute("#dc-pioche", "aria-label")) && (await pa.locator("#dc-centre-vide, .dc-centre b, .dc-famille").count()) === 0, "au centre : la pioche et la défausse, sans rien d'écrit dessous ; en haut : la manche et l'objectif");
    await pa.waitForTimeout(600); await capture(pa, "cartes_2_table_6_joueurs.png");
    // Quitter : la partie est gardée, et se reprend depuis « Parties en cours ».
    await pa.click("#dc-quitter"); await pa.click("#quitter-oui"); await pa.waitForSelector("#parties-en-cours");
    ok(/Ultimo/.test(await pa.locator("#parties-en-cours").innerText()) && /contre 5 robots/.test(await pa.locator("#parties-en-cours").innerText()), "quitter : la partie attend dans « Parties en cours »");
    await pa.click('#parties-en-cours [data-partie="cartes"] [data-reprendre]'); await pa.waitForSelector("#dc-table .dc-siege");
    ok((await pa.locator(".dc-siege").count()) === 6 && (await main(pa)).length >= 1, "elle se reprend où elle en était");

    console.log("3. Partie rapide : poser, joker, oubli de l'annonce");
    await reprendre(pa, etat([[c(V, 5), c(V, 6), c(T, 9), 100], [c(L, 1), c(L, 2), c(L, 3), c(L, 4)]], c(V, 3)));
    await monTour(pa);
    ok((await jouables(pa)).join() === [c(V, 5), c(V, 6), 100].join() && /À toi : pose une carte Vague, un 3 ou un joker/.test(await pa.locator("#dc-msg").innerText()), "à moi : les cartes qui se posent sont relevées (même famille, joker), le message dit quoi poser");
    ok((await pa.locator(".dc-demande").count()) === 0 && /Carte du dessus : 3 de Vague\. Famille demandée : Vague/.test(await pa.getAttribute("#dc-defausse", "aria-label")) && /5 de Vague : poser cette carte/.test(await pa.getAttribute(`#dc-main [data-c="${c(V, 5)}"]`, "aria-label")) && /ne se pose pas/.test(await pa.getAttribute(`#dc-main [data-c="${c(T, 9)}"]`, "aria-label")), "la carte du dessus dit la famille (pas de médaille) ; un lecteur d'écran annonce le dessus, la famille et ce que fait chaque carte");
    await capture(pa, "cartes_3_mon_tour.png");
    await poser(pa, c(T, 9));
    ok(/Cette carte ne se pose pas : il faut une carte Vague, un 3 ou un joker/.test(await pa.locator("#dc-msg").innerText()) && (await main(pa)).length === 4, "une carte qui ne se pose pas : rien n'est joué, le jeu explique pourquoi");
    await poser(pa, c(V, 5)); await attendre(pa, /Robo pioche 1 carte et passe son tour/);
    await monTour(pa);
    ok((await main(pa)).length === 3 && /4|5/.test(await pa.locator("#dc-siege-1 .dc-info b").innerText()) && (await memoire(pa, A)).solo.etat.mains[1].length === 5, "je pose le 5 ; le robot, qui n'a rien à poser, pioche une carte et passe");
    await poser(pa, 100); await pa.waitForSelector("#dc-choix [data-famille]");
    ok((await pa.locator("#dc-choix [data-famille]").count()) === 4 && /Vague\s*1 carte en main/.test(await pa.locator('[data-famille="1"]').innerText()) && /Lune\s*aucune en main/.test(await pa.locator('[data-famille="3"]').innerText()) && (await main(pa)).length === 3, "joker : rien n'est posé avant d'avoir choisi une des 4 familles (avec ce que j'ai en main)");
    await capture(pa, "cartes_4_joker_famille.png");
    await pa.click("#dc-annuler"); ok((await pa.locator("#dc-choix [data-famille]").count()) === 0 && (await main(pa)).length === 3, "« Annuler » : je garde mon joker");
    await poser(pa, 100); await pa.click('#dc-choix [data-famille="2"]');
    await attendre(pa, /Joker : tu demandes Trèfle/); await monTour(pa);
    ok((await pa.locator("#dc-defausse .dc-demande svg").count()) === 1 && /Famille demandée : Trèfle/.test(await pa.getAttribute("#dc-defausse", "aria-label")) && /Trèfle/.test(await pa.locator("#dc-msg").innerText()) && (await jouables(pa)).join() === String(c(T, 9)), "je demande Trèfle : une médaille Trèfle sur le joker, la phrase le dit, seul mon Trèfle se pose");
    ok(/Annoncer « Ultimo ! »/.test(await pa.locator("#dc-annonce").innerText()) && await pa.getAttribute("#dc-annonce", "aria-pressed") === "false", "deux cartes en main : le bouton d'annonce apparaît");
    // Posée sans annoncer : pas de pénalité d'office. Je peux encore le dire, tant que personne ne m'a contrée.
    await poser(pa, c(T, 9)); await pa.waitForSelector("#dc-tard");
    ok(/Dire « Ultimo ! »/.test(await pa.locator("#dc-tard").innerText()) && /Tu n'as pas annoncé ta dernière carte : dis « Ultimo ! »/.test(await pa.locator("#dc-msg").innerText()) && (await main(pa)).length === 1 && (await memoire(pa, A)).solo.etat.oubli === 0,
      "posée sans annoncer : aucune carte de pénalité, un bouton rouge me laisse le dire avant d'être contrée");
    await pa.click("#dc-tard"); await pa.waitForSelector("#dc-effet.bravo:not(.hidden)");
    ok(/Ultimo !/.test(await pa.locator("#dc-effet").innerText()) && (await pa.locator("#dc-tard").count()) === 0 && (await memoire(pa, A)).solo.etat.oubli === null, "dite après coup, à temps : je suis à l'abri");
    await monTour(pa);
    ok((await main(pa)).length === 1, "aucune pénalité : il me reste une carte");
    ok(/Aucune de tes cartes ne se pose : pioche/.test(await pa.locator("#dc-msg").innerText()) && await pa.locator("#dc-pioche.a-toi").count() === 1 && /Piocher une carte/.test(await pa.locator("#dc-btn-piocher").innerText()), "rien à poser : la pioche m'appelle");

    console.log("3 bis. Partie rapide : « Contre ! »");
    // Le robot me contre. (Événement 2, graine 10 : ⌊(10 + 14) / 8⌋ = 3, il contre ; voir robotContre dans cartes.js.)
    await reprendre(pa, etat([[c(V, 5), c(V, 6)], [c(L, 1), c(L, 2), c(L, 3)]], c(V, 3), { graine: 10 }));
    await monTour(pa); await poser(pa, c(V, 5)); await pa.waitForSelector("#dc-tard");
    await attendre(pa, /Robo te contre : dernière carte pas annoncée\. Tu pioches 2 cartes/, "ecran-cartes", 9000);
    await monTour(pa);
    ok((await main(pa)).length === 3 && (await pa.locator("#dc-tard").count()) === 0 && (await memoire(pa, A)).solo.etat.oubli === null, "je n'annonce pas et je tarde : le robot dit « Contre ! », je pioche 2 cartes");
    // Le robot oublie d'annoncer (événement 2, graine 6 : (6 + 26) % 8 = 0, voir robotAnnonce) : à moi de le contrer.
    await reprendre(pa, etat([[c(V, 5), c(V, 6), c(S, 1)], [c(V, 1), c(L, 2)]], c(V, 3), { graine: 6 }));
    await monTour(pa); await poser(pa, c(V, 5)); await pa.waitForSelector("#dc-contre");
    ok(/Contre ! Robo n'a pas annoncé/.test(await pa.locator("#dc-contre").innerText()) && /Pas annoncée !/.test(await pa.locator("#dc-siege-1 .dc-flag").innerText()) && (await pa.locator("#dc-effet.bravo:not(.hidden)").count()) === 0 && (await memoire(pa, A)).solo.etat.mains[1].length === 1,
      "le robot pose son avant-dernière carte sans rien dire : un bouton « Contre ! » apparaît, son siège montre « Pas annoncée ! »");
    await capture(pa, "cartes_15_contre.png");
    await pa.click("#dc-contre", { force: true }); await attendre(pa, /Contre ! Robo pioche 2 cartes/); await monTour(pa);
    ok((await memoire(pa, A)).solo.etat.mains[1].length === 3 && (await pa.locator("#dc-contre").count()) === 0 && /3/.test(await pa.locator("#dc-siege-1 .dc-info b").innerText()) && (await memoire(pa, A)).solo.etat.tour === 0,
      "« Contre ! » : le robot pioche 2 cartes, et c'est toujours à moi de jouer");
    // Trop tard : si je joue sans le contrer, l'oubli est effacé.
    await reprendre(pa, etat([[c(V, 5), c(V, 6), c(V, 7), c(S, 1)], [c(V, 1), c(L, 2)]], c(V, 3), { graine: 6 }));
    await monTour(pa); await poser(pa, c(V, 5)); await pa.waitForSelector("#dc-contre"); await monTour(pa); await poser(pa, c(V, 6));
    await pa.waitForFunction(() => !document.querySelector("#dc-contre"), null, { timeout: 5000 });
    ok((await memoire(pa, A)).solo.etat.oubli === null && (await memoire(pa, A)).solo.etat.mains[1].length <= 2, "si je rejoue sans le contrer, c'est trop tard : il garde sa carte");

    console.log("4. Partie rapide : piocher, jouer ou garder la carte tirée");
    await reprendre(pa, etat([[c(T, 9), c(T, 8)], [c(L, 1), c(L, 2)]], c(V, 3), null, [c(V, 7)]));
    await monTour(pa); await pa.click("#dc-pioche", { force: true });   // la pioche « qui appelle » est animée
    await pa.waitForSelector("#dc-jouer-tiree");
    ok(/Tu as pioché le 7 de Vague : elle se pose/.test(await pa.locator("#dc-msg").innerText()) && (await jouables(pa)).join() === String(c(V, 7)) && (await main(pa)).length === 3 && await pa.locator("#dc-pioche").isDisabled(), "la carte piochée se pose : « Jouer » ou « Garder », et je ne peux pas repiocher");
    await capture(pa, "cartes_5_carte_piochee.png");
    await pa.click("#dc-garder"); await attendre(pa, /Robo pioche 1 carte/); await monTour(pa);
    ok((await main(pa)).length === 3 && (await jouables(pa)).join() === String(c(V, 7)), "je la garde : le tour passe, et je pourrai la poser plus tard");

    console.log("5. Partie rapide : annonce, manche gagnée, manche suivante");
    await reprendre(pa, etat([[c(V, 5), c(V, 6)], [c(L, 1), c(L, 2), c(L, 3)]], c(V, 3)));
    await monTour(pa); await pa.click("#dc-annonce");
    ok(await pa.getAttribute("#dc-annonce", "aria-pressed") === "true" && /annoncé ✓/.test(await pa.locator("#dc-annonce").innerText()), "j'annonce « Ultimo ! » avant de poser");
    await poser(pa, c(V, 5)); await pa.waitForSelector("#dc-effet.bravo:not(.hidden)");
    ok(/Ultimo !/.test(await pa.locator("#dc-effet").innerText()), "l'annonce s'affiche sur le tapis");
    await monTour(pa);
    ok((await main(pa)).length === 1 && (await pa.locator("#dc-annonce").count()) === 0, "aucune pénalité : il me reste une carte");
    await poser(pa, c(V, 6)); await pa.waitForSelector("#dc-suite");
    let bilan = await pa.locator("#dc-bilan").innerText();
    ok(/Manche 1 pour toi/.test(bilan) && /Robo 🤖/.test(bilan) && (await pa.locator("#dc-bilan .dc-reste .dc-carte").count()) === 4 && /Manche 2/.test(await pa.locator("#dc-suite").innerText()), "manche gagnée : le bilan montre les cartes restées à l'adversaire et propose la manche 2");
    mem = await memoire(pa, A);
    ok(mem.solo.etat.gagnant === 0 && mem.solo.etat.scores.join() === "1,0" && mem.solo.etat.points[1] === 1 + 2 + 3 && mem.solo.etat.champion === null, "1 manche pour moi ; les cartes restées comptent contre le robot (départage)");
    ok(await auMilieuDuTapis(pa), "le bouton de la manche suivante est au milieu du tapis, visible sans défiler");
    await pa.waitForTimeout(500); await capture(pa, "cartes_6_fin_de_manche.png");
    await pa.click("#dc-suite"); await pa.waitForFunction(() => document.querySelectorAll("#dc-main [data-c]").length === 7 && !document.querySelector("#dc-suite"), null, { timeout: 8000 });
    mem = await memoire(pa, A);
    ok(/Manche 2/.test(await pa.locator("#dc-score").innerText()) && mem.solo.etat.manche === 2 && mem.solo.etat.premier === 1 && mem.solo.etat.scores.join() === "1,0" && /★1/.test(await pa.locator(".dc-siege.moi").innerText()), "manche 2 : nouvelle donne de 7 cartes, l'autre joueur commence, mon étoile est gardée");

    console.log("6. Partie rapide : variantes (cumul, 7 qui échange)");
    await reprendre(pa, etat([[c(T, 23), c(V, 5), c(V, 6)], [c(L, 1), c(L, 2), c(L, 3)]], c(V, 23), { regles: K.regles({ cumul: true }), cumul: 2 }));
    await monTour(pa);
    ok((await jouables(pa)).join() === String(c(T, 23)) && /\+2 en attente : pose un \+2 pour renchérir, ou pioche les 2 cartes/.test(await pa.locator("#dc-msg").innerText()) && /Piocher les 2 cartes/.test(await pa.locator("#dc-btn-piocher").innerText()) && /\+2/.test(await pa.locator(".dc-plus").innerText()), "cumul : un +2 m'attend, seul un +2 se pose, sinon je pioche les 2 cartes");
    await poser(pa, c(V, 5)); ok(/Seul un \+2 se pose maintenant/.test(await pa.locator("#dc-msg").innerText()), "une carte de la famille ne suffit pas");
    await poser(pa, c(T, 23)); await attendre(pa, /\+4 en attente pour Robo/); await attendre(pa, /Robo pioche 4 cartes et passe son tour/); await monTour(pa);
    ok((await memoire(pa, A)).solo.etat.mains[1].length === 7 && (await pa.locator(".dc-plus").count()) === 0, "je renchéris : le robot, sans +2, pioche les 4 cartes");
    const S3 = [SIEGES2[0], { pseudo: "Robo", bot: true, moi: false }, { pseudo: "Zed", bot: true, moi: false }];
    await reprendre(pa, etat([[c(V, 7), c(S, 1), c(S, 2)], [c(L, 1)], [c(T, 1), c(T, 2), c(T, 3), c(T, 4)]], c(V, 3), { regles: K.regles({ sept: true }) }), S3);
    await monTour(pa); await poser(pa, c(V, 7)); await pa.waitForSelector("#dc-choix [data-cible]");
    ok((await pa.locator("#dc-choix [data-cible]").count()) === 2 && /Robo 🤖 · 1 carte/.test(await pa.locator('#dc-choix [data-cible="1"]').innerText()), "7 (variante) : je choisis avec qui échanger ma main");
    await pa.click('#dc-choix [data-cible="1"]'); await attendre(pa, /Tu échanges ta main avec Robo/);
    await pa.waitForFunction(() => document.querySelectorAll("#dc-main [data-c]").length === 1, null, { timeout: 8000 });
    ok((await main(pa)).join() === String(c(L, 1)), "j'ai maintenant sa main (une seule carte), il a la mienne");

    console.log("7. Partie rapide : partie gagnée, podium");
    await reprendre(pa, etat([[c(V, 5)], [c(L, 1), c(L, 2)]], c(V, 3), { scores: [2, 1], manche: 4 }));
    await monTour(pa); await poser(pa, c(V, 5)); await pa.waitForSelector("#dc-fin .ch-podium", { timeout: 8000 });
    const fin = await pa.locator("#dc-fin").innerText();
    ok(/Victoire/.test(fin) && /3 manches/.test(fin) && /Robo 🤖/.test(fin) && /Classement de la partie/.test(fin) && /1 victoire sur 1 partie/.test(fin), "3 manches gagnées : page de fin avec podium et classement");
    mem = await memoire(pa, A);
    ok(mem.parties === 1 && mem.victoires === 1 && mem.manches === 3 && mem.solo === null && await pa.locator("#nav-bas").isVisible(), "compteurs à jour, plus de partie en cours, la navigation revient");
    ok((await pa.locator("#dc-fin .actions-fin button").allInnerTexts()).map(t => t.trim()).join(" | ") === "Rejouer | Jouer avec des amis | Autres jeux", "fin de partie : rejouer, jouer avec des amis, ou les autres jeux");
    await pa.waitForTimeout(400); await capture(pa, "cartes_7_podium.png");
    await pa.click("#dc-rejouer"); await pa.waitForSelector("#dc-table .dc-siege");
    ok((await memoire(pa, A)).solo.etat.manche === 1, "« Rejouer » relance une partie avec les mêmes règles");

    console.log("7 bis. Petits écrans : toute la partie tient à l'écran, jusqu'au bouton « Piocher »");
    // iPhone SE : 320 × 568 (premier modèle) et 375 × 548 (modèles récents dans Safari, barres affichées). Main de 12 cartes, table à 6.
    for (const ecran of [{ width: 320, height: 568 }, { width: 375, height: 548 }]) {
      const { ctx: cs, page: ps } = await nouveau(ecran);
      const main12 = [c(V, 5), c(V, 6), c(S, 1), c(T, 23), c(L, 19), 100, c(S, 9), c(V, 2), c(T, 4), c(L, 7), c(S, 12), c(V, 20)];
      await reprendre(ps, etat([main12].concat([0, 1, 2, 3, 4].map(i => [c(L, 1) + i, c(T, 6) + i, c(S, 3) + i])), c(V, 3)),
        ["Alice", "Robo", "Bip", "Zed", "Kiki", "Nono"].map((pseudo, i) => ({ pseudo, bot: i > 0, moi: i === 0 })));
      await monTour(ps); await ps.waitForSelector("#dc-choix .btn"); await ps.waitForTimeout(400);
      const m = await ps.evaluate(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(), b = r("#dc-choix .btn"), q = r("#dc-quitter"), t = r("#dc-table"), h = r("#dc-main");
        return { haut: innerHeight, bouton: [Math.round(b.top), Math.round(b.bottom)], hBouton: Math.round(b.height), quitter: Math.round(q.top), table: Math.round(t.height), main: Math.round(h.bottom), large: document.documentElement.scrollWidth > innerWidth }; });
      ok(m.bouton[1] <= m.haut && m.quitter >= 0 && m.bouton[0] >= m.main && m.hBouton >= 44 && !m.large,
        `écran de ${ecran.width} × ${ecran.height} : « Quitter », la table (${m.table} px), la main et « Piocher une carte » (${m.bouton[0]} à ${m.bouton[1]} px, 44 px de haut au moins) sont à l'écran, sans défiler ni se chevaucher`);
      if (ecran.width === 320) await ps.screenshot({ path: path.join(CAPT, "cartes_14_petit_ecran.png") });
      await cs.close();
    }

    console.log("8. Table entre amis : créer, rejoindre par lien et par code");
    await pa.goto(`${BASE}/?p=${A}`); await pa.waitForSelector("#nav-bas:not(.hidden)");
    await pa.click('#nav-bas [data-ecran="amis"]'); await pa.waitForSelector("#amis-creer-btn"); await pa.click("#amis-creer-btn"); // « Créer une partie » déplie le choix du jeu (24/12/2026)
    ok(/Ultimo\s*2 à 6 joueurs/.test(await pa.locator("#jeu-cartes-table-btn").locator("..").innerText()) && /Un ami t'a donné un code \? Tape-le ici/.test(await pa.locator("#rejoindre-form").locator("..").innerText()), "onglet Amis : ligne « Ultimo » dans « Créer une partie », et un champ de code (une phrase, sans réciter la liste des jeux depuis le 24/12/2026)");
    await pa.locator("#jeu-cartes-table-btn").click(); await pa.fill("#dc-champ-nom", "Les cousins"); await pa.fill("#dc-champ-pseudo", "Alice"); await pa.click("#dc-form-salon button[type=submit]");
    await pa.waitForSelector("#dc-lancer");
    const code = (await pa.locator("#dc-code").innerText()).trim();
    ok(/^[A-Z0-9]{6}$/.test(code) && await onglet(pa) === "amis" && /tu es l'hôte/i.test(await texte(pa)) && /Les cousins/.test(await texte(pa)) && (await pa.inputValue('.linkbox input')).endsWith("?cartes=" + code), "table créée : code, lien d'invitation, je suis l'hôte (onglet Amis)");
    const { page: pb } = await nouveau(), { page: pc } = await nouveau();
    await pb.goto(`${BASE}/?p=${B}&cartes=${code}`); await pb.waitForSelector("#dc-form-rejoindre");
    ok(/Les cousins/.test(await texte(pb)) && /1\/6 joueurs/.test(await texte(pb)), "par le lien : on voit la table avant d'y entrer");
    await pb.fill("#dc-champ-pseudo", "Bob"); await pb.click("#dc-form-rejoindre button[type=submit]"); await attendre(pb, /Alice choisit les règles et lance la partie/);
    await pc.goto(`${BASE}/?p=${C}`); await pc.waitForSelector("#nav-bas:not(.hidden)"); await pc.click('#nav-bas [data-ecran="amis"]');
    await pc.fill("#rejoindre-code", code); await pc.click("#rejoindre-form button[type=submit]"); await pc.fill("#rejoindre-pseudo", "Carl"); await pc.click("#rejoindre-form button[type=submit]"); await attendre(pc, /Alice choisit les règles/);
    await attendre(pa, /3\/6 joueurs/);
    ok(/Bob/.test(await texte(pa)) && /Carl/.test(await texte(pa)), "l'hôte voit arriver les deux joueurs (un par lien, un par code)");
    await pa.click('[data-reglage="total"] button[data-v="4"]');
    ok(/3 joueurs \+ 1 robot/.test(await pa.locator("#dc-compo").innerText()), "l'hôte complète la table avec un robot");
    await pa.locator('#dc-regles-hote [data-reglage="but"] button[data-v="3"]').click(); 
    if (await pa.locator('#dc-regles-hote [data-variante="sept"]').getAttribute("aria-pressed") === "true") await pa.locator('#dc-regles-hote [data-variante="sept"]').click();
    ok(await pa.locator('#dc-regles-hote [data-variante="cumul"]').getAttribute("aria-pressed") === "true" && await pa.locator('#dc-regles-hote [data-variante="sept"]').getAttribute("aria-pressed") === "false", "l'hôte choisit les règles de la table (ici : cumul, sans le 7 qui échange)");
    await pa.waitForTimeout(300); await capture(pa, "cartes_8_salle_attente.png");
    // Demande d'ami depuis la table.
    await pa.click('[data-ami="Bob"]'); await pb.waitForFunction(() => { const b = document.querySelector('[data-ami="Alice"]'); return b && /Accepter en ami/.test(b.textContent); }, null, { timeout: 8000 });
    ok(/Accepter en ami/.test(await pb.locator('[data-ami="Alice"]').innerText()), "« + Ami » à la table : Bob reçoit la demande d'Alice");
    await pb.click('[data-ami="Alice"]'); await attendre(pa, /Ami ✓/);
    let base = await db();
    ok(base.amis_liens.length === 1 && base.amis_liens[0].etat === "ok", "acceptée : ils sont amis");

    console.log("9. Table entre amis : la partie");
    await pa.click("#dc-lancer");
    for (const p of [pa, pb, pc]) await p.waitForSelector("#dc-table .dc-siege", { timeout: 10000 });
    base = await db(); let sl = base.cartes_salons.find(x => x.code === code);
    ok(sl.sieges.map(x => x.pseudo).slice(0, 3).join() === "Alice,Bob,Carl" && sl.sieges[3].bot && sl.etat.regles.cumul && !sl.etat.regles.sept && sl.etat.mains.every(m => m.length === 7), "lancée : 3 joueurs et 1 robot, 7 cartes chacun, règles de l'hôte");
    ok((await pb.locator(".dc-siege").count()) === 4 && /Toi/.test(await pb.locator(".dc-siege.moi").innerText()) && /partie 1/i.test(await texte(pb)) && await pb.locator("#nav-bas").isHidden(), "chaque téléphone voit la table de sa place");
    const imposer = async (o) => { const n = (await db()).cartes_salons.find(x => x.code === code).etat.n; await outil("/__test/cartes_etat?code=" + code, Object.assign({}, o, { n: n + 60 })); };
    const jA = sl.sieges[0].joueur, jB = sl.sieges[1].joueur, jC = sl.sieges[2].joueur, R = sl.etat.regles;
    await imposer(etat([[c(V, 5), c(V, 6), c(S, 1)], [c(L, 1), c(L, 2), c(V, 9)], [c(T, 1), c(T, 2), c(T, 3)], [c(S, 8), c(S, 9), c(L, 8)]], c(V, 3), { regles: R }));
    await aLaMain(pa, [c(V, 5), c(V, 6), c(S, 1)]); await aLaMain(pb, [c(L, 1), c(L, 2), c(V, 9)]); await aLaMain(pc, [c(T, 1), c(T, 2), c(T, 3)]);
    await monTour(pa); await attendre(pb, /C'est à Alice de jouer/); await pa.waitForSelector("#dc-temps:not(.hidden)", { timeout: 5000 });
    ok((await main(pb)).sort((x, y) => x - y).join() === [c(V, 9), c(L, 1), c(L, 2)].join() && (await jouables(pb)).length === 0, "Bob voit sa main ; rien n'est relevé tant que ce n'est pas son tour");
    const vueB = await rpc("dc_etat", { p_code: code, p_joueur: jB, p_vu: 0 }), brut = JSON.stringify(vueB);
    ok(!("mains" in vueB.partie.etat) && !("graine" in vueB.partie.etat) && Array.isArray(vueB.partie.etat.main) && vueB.partie.etat.nbs.join() === "3,3,3,3" && typeof vueB.partie.etat.pioche === "number" && vueB.partie.journal.every(e => Object.keys(e.secret).every(k => k === "1")) && !brut.includes(jA),
      "le serveur n'envoie à Bob que sa main : ni celles des autres, ni la pioche, ni l'identifiant des joueurs");
    ok(await pa.locator("#dc-temps").isVisible() && await pb.locator("#dc-temps").isHidden(), "le chrono de 30 secondes s'affiche chez le joueur du tour seulement");
    await poser(pb, c(V, 9)); ok(/Pas encore : c'est à Alice de jouer/.test(await pb.locator("#dc-msg").innerText()), "Bob touche une carte hors de son tour : rien n'est joué");
    await capture(pa, "cartes_9_table_amis.png");
    await poser(pa, c(V, 5)); await attendre(pb, /Alice pose le 5 de Vague/);
    await monTour(pb); ok((await jouables(pb)).join() === String(c(V, 9)), "Alice pose : Bob voit le coup, puis c'est son tour");
    await poser(pb, c(V, 9)); await monTour(pc);
    ok((await jouables(pc)).length === 0 && await pc.locator("#dc-pioche.a-toi").count() === 1, "Carl n'a rien à poser : la pioche l'appelle");
    await pc.click("#dc-pioche", { force: true });
    // Le robot pose son 9 de Soleil, puis c'est à Alice (famille Soleil).
    await attendre(pa, /pose le 9 de Soleil/, "ecran-cartes", 15000); await monTour(pa);
    ok((await jouables(pa)).join() === String(c(S, 1)) && /Famille demandée : Soleil/.test(await pa.getAttribute("#dc-defausse", "aria-label")), "le robot joue à son tour (même valeur), la famille demandée change pour tout le monde");

    console.log("9 bis. Table entre amis : dernière carte pas annoncée, « Contre ! »");
    const oubliA = async () => {
      await imposer(etat([[c(V, 5), c(V, 6)], [c(L, 1), c(L, 2), c(V, 9)], [c(T, 1), c(T, 2), c(T, 3)], [c(S, 8), c(S, 9), c(L, 8)]], c(V, 3), { regles: R }));
      await aLaMain(pa, [c(V, 5), c(V, 6)]); await aLaMain(pb, [c(L, 1), c(L, 2), c(V, 9)]); await aLaMain(pc, [c(T, 1), c(T, 2), c(T, 3)]); await monTour(pa);
      await poser(pa, c(V, 5)); await pa.waitForSelector("#dc-tard", { timeout: 8000 }); await pb.waitForSelector("#dc-contre", { timeout: 8000 }); await pc.waitForSelector("#dc-contre", { timeout: 8000 });
    };
    await oubliA();
    ok(/Dire « Ultimo ! »/.test(await pa.locator("#dc-tard").innerText()) && /Contre ! Alice n'a pas annoncé/.test(await pc.locator("#dc-contre").innerText()) && /Contre ! Alice/.test(await pb.locator("#dc-contre").innerText())
      && /Pas annoncée !/.test(await pb.locator("#dc-siege-0 .dc-flag").innerText()) && (await pa.locator("#dc-contre").count()) === 0 && (await db()).cartes_salons.find(x => x.code === code).etat.oubli === 0,
      "Alice pose son avant-dernière carte sans annoncer : elle peut encore le dire, Bob (dont c'est le tour) et Carl peuvent la contrer");
    await pc.click("#dc-contre", { force: true });   // le bouton pulse : pas d'attente de stabilité
    await attendre(pa, /Carl te contre : dernière carte pas annoncée\. Tu pioches 2 cartes/, "ecran-cartes", 8000); await attendre(pb, /Carl contre Alice : 2 cartes de pénalité/, "ecran-cartes", 8000);
    await monTour(pb); base = await db(); let sc = base.cartes_salons.find(x => x.code === code).etat;
    ok(sc.mains[0].length === 3 && sc.oubli === null && sc.tour === 1 && (await main(pa)).length === 3 && (await pb.locator("#dc-contre").count()) === 0 && (await pa.locator("#dc-tard").count()) === 0,
      "Carl dit « Contre ! » hors de son tour : Alice pioche 2 cartes chez tout le monde, c'est toujours à Bob de jouer");
    await oubliA(); await pa.click("#dc-tard");
    await attendre(pb, /Alice annonce sa dernière carte, juste à temps/, "ecran-cartes", 8000); await pc.waitForFunction(() => !document.querySelector("#dc-contre"), null, { timeout: 8000 });
    sc = (await db()).cartes_salons.find(x => x.code === code).etat;
    ok(sc.mains[0].length === 1 && sc.oubli === null && sc.tour === 1 && (await pb.locator("#dc-contre").count()) === 0 && /Ultimo !/.test(await pb.locator("#dc-siege-0 .dc-flag").innerText()),
      "Alice le dit la première : plus personne ne peut la contrer");

    console.log("10. Table entre amis : discussion et réactions");
    await pa.fill("#dc-tchat-champ", "Bien joué les amis"); await pa.click("#dc-tchat-form button");
    await pb.waitForFunction(() => /Bien joué les amis/.test(document.getElementById("dc-tchat-liste").innerText), null, { timeout: 8000 });
    ok(/Alice/.test(await pb.locator("#dc-dit").innerText()) && /Bien joué les amis/.test(await pb.locator("#dc-dit").innerText()) && /Alice \(toi\)/.test(await pa.locator("#dc-tchat-liste").innerText()), "un message écrit pendant la partie arrive chez les autres, et s'annonce sur le tapis");
    await pb.click('#dc-reactions [data-reaction="2"]');
    await pa.waitForSelector("#dc-siege-1 .ch-bulle", { timeout: 8000 });
    ok((await pb.locator("#dc-siege-1 .ch-bulle").count()) === 1, "une réaction s'affiche au-dessus du siège de son auteur, chez lui et chez les autres");
    base = await db();
    ok(base.cartes_messages.length === 1 && base.cartes_messages[0].salon === code && base.chevaux_messages.length === 0, "la discussion de la table est gardée à part de celle des petits chevaux");

    console.log("11. Table entre amis : joueur en retard, pilote automatique, quitter et revenir");
    await imposer(etat([[c(V, 5), c(V, 6), c(S, 1), c(S, 2)], [c(L, 1), c(L, 2), c(V, 9), c(L, 3)], [c(T, 1), c(T, 2), c(T, 3)], [c(S, 8), c(S, 9), c(L, 8)]], c(V, 3), { regles: R }));
    await aLaMain(pa, [c(V, 5), c(V, 6), c(S, 1), c(S, 2)]); await aLaMain(pb, [c(L, 1), c(L, 2), c(V, 9), c(L, 3)]); await monTour(pa);
    await outil(`/__test/cartes_temps?code=${code}&ms=31000`);
    await attendre(pb, /Alice pose le/, "ecran-cartes", 8000);
    base = await db();
    ok(base.cartes_membres.find(m => m.joueur === jA).retards === 1 && !base.cartes_membres.find(m => m.joueur === jA).auto, "30 secondes sans jouer : le serveur joue pour Alice (1er retard)");
    await imposer(etat([[c(V, 6), c(S, 1), c(S, 2)], [c(L, 1), c(L, 2), c(V, 9), c(L, 3)], [c(T, 1), c(T, 2), c(T, 3)], [c(S, 8), c(S, 9), c(L, 8)]], c(V, 3), { regles: R }));
    await aLaMain(pa, [c(V, 6), c(S, 1), c(S, 2)]); await aLaMain(pb, [c(L, 1), c(L, 2), c(V, 9), c(L, 3)]); await monTour(pa);
    await outil(`/__test/cartes_temps?code=${code}&ms=31000`);
    await pa.waitForSelector("#dc-reprendre-main", { timeout: 10000 });
    ok(/Pilote automatique/.test(await pa.locator("#dc-msg").innerText()) && /auto/.test(await pb.locator("#dc-siege-0").innerText()), "2e retard : pilote automatique, annoncé à Alice et visible des autres");
    await pa.click("#dc-reprendre-main");
    await pa.waitForFunction(() => !document.querySelector("#dc-reprendre-main"), null, { timeout: 8000 });
    ok(!(await db()).cartes_membres.find(m => m.joueur === jA).auto, "« Reprendre la main » : Alice rejoue elle-même");
    await pb.click("#dc-quitter"); ok(/Un robot jouera à ta place/.test(await pb.locator("#dlg-confirmer, dialog[open]").first().innerText()), "quitter une partie entre amis : on prévient qu'un robot prendra la place");
    await pb.click("#quitter-oui"); await pb.waitForSelector("#dc-revoir");
    ok(/Une partie est en cours/.test(await texte(pb)) && /Reprendre la partie/.test(await pb.locator("#dc-revoir").innerText()) && (await db()).cartes_membres.find(m => m.joueur === jB).auto, "Bob retrouve la page de la table ; un robot joue pour lui");
    await pb.click("#dc-revoir"); await pb.waitForSelector("#dc-table .dc-siege");
    await pb.waitForTimeout(1200);
    ok(!(await db()).cartes_membres.find(m => m.joueur === jB).auto, "« Reprendre la partie » lui rend la main");

    console.log("12. Table entre amis : fin de manche, manche suivante, fin de partie");
    await imposer(etat([[c(V, 5)], [c(L, 1), c(L, 2)], [c(T, 1), c(T, 2), 100], [c(S, 8), c(S, 9)]], c(V, 3), { regles: R }));
    await aLaMain(pa, [c(V, 5)]); await aLaMain(pb, [c(L, 1), c(L, 2)]); await monTour(pa); await poser(pa, c(V, 5));
    await pa.waitForSelector("#dc-bilan .dc-bilan"); await pb.waitForSelector("#dc-bilan .dc-bilan");
    ok(/Manche 1 pour toi/.test(await pa.locator("#dc-bilan").innerText()) && /Manche 1 : Alice gagne/.test(await pb.locator("#dc-bilan").innerText()) && (await pb.locator("#dc-bilan .dc-reste .dc-carte").count()) === 7, "fin de manche chez tous : le gagnant, et les cartes restées en main de chacun");
    await pa.waitForFunction(() => /Manche 2 dans \d+ s/.test(document.getElementById("dc-suite-txt").textContent), null, { timeout: 5000 });
    for (let k = 0; k < 20 && !(await auMilieuDuTapis(pa) && await auMilieuDuTapis(pb)); k++) await pa.waitForTimeout(100);
    ok(await auMilieuDuTapis(pa) && await auMilieuDuTapis(pb) && /Alice gagne la manche 1/.test(await pb.locator("#dc-suite-zone").innerText()), "le gagnant et le décompte sont au milieu du tapis, visibles sans défiler, chez tous", await pb.locator("#dc-suite-zone").innerText());
    ok((await pa.locator("#dc-suite").count()) === 0, "la manche suivante part toute seule (compte à rebours), sans bouton");
    await pb.waitForTimeout(300); await capture(pb, "cartes_10_fin_manche_amis.png");
    await outil(`/__test/cartes_temps?code=${code}&ms=12000`);
    for (const p of [pa, pb, pc]) await p.waitForFunction(() => document.querySelectorAll("#dc-main [data-c]").length === 7 && !document.querySelector("#dc-bilan .dc-bilan") && !document.getElementById("dc-suite-zone").offsetWidth, null, { timeout: 12000 });
    sl = (await db()).cartes_salons.find(x => x.code === code);
    ok(sl.etat.manche === 2 && sl.etat.scores.join() === "1,0,0,0" && sl.etat.premier === 1 && /Manche 2/.test(await pc.locator("#dc-score").innerText()) && /★1/.test(await pc.locator("#dc-siege-0").innerText()), "manche 2 distribuée par le serveur : le joueur suivant commence, l'étoile d'Alice est affichée");
    await imposer(etat([[c(V, 5)], [c(L, 1), c(L, 2)], [c(T, 1), c(T, 2)], [c(S, 8), c(S, 9)]], c(V, 3), { regles: R, scores: [2, 0, 1, 0], manche: 4, premier: 0 }));
    await aLaMain(pa, [c(V, 5)]); await aLaMain(pb, [c(L, 1), c(L, 2)]); await aLaMain(pc, [c(T, 1), c(T, 2)]); await monTour(pa); await poser(pa, c(V, 5));
    for (const p of [pa, pb, pc]) await p.waitForSelector("#dc-fin .ch-podium", { timeout: 12000 });
    const finA = await pa.locator("#dc-fin").innerText(), finB = await pb.locator("#dc-fin").innerText();
    ok(/Victoire/.test(finA) && /Alice gagne la partie/.test(finB) && /Victoires à cette table/.test(finB) && /Revanche[\s\S]*Changer les réglages/.test(finA) && /Revanche[\s\S]*Retour à la table/.test(finB), "fin de partie : podium chez tous, victoires de la table, l'hôte peut relancer");
    base = await db();
    ok(base.cartes_membres.filter(m => m.salon === code).every(m => m.parties === 1) && base.cartes_membres.find(m => m.joueur === jA).victoires === 1 && base.cartes_membres.find(m => m.joueur === jB).victoires === 0, "compteurs de la table : 1 partie chacun, 1 victoire pour Alice");
    await pb.waitForTimeout(400); await capture(pb, "cartes_11_podium_amis.png");
    await pa.click("#dc-vers-attente"); await pa.waitForSelector("#dc-lancer");
    ok(/Partie 1 : Alice gagne/.test(await texte(pa)) && /Proposer la partie 2/.test(await pa.locator("#dc-lancer").innerText()), "retour à la table : le résultat de la partie 1, et la partie 2 à lancer");

    console.log("13. Invitation, signalement, blocage, visiteur, mesures");
    const lien = base.amis_liens[0].id;
    const inv = await rpc("am_inviter", { p_joueur: jA, p_liens: [lien], p_jeu: "cartes", p_code: code });
    ok(inv.ok && inv.envoyees === 1 && (await db()).amis_invitations.some(i => i.jeu === "cartes" && i.code === code && i.vers === jB), "un ami s'invite à une table en un geste (invitation « cartes »)");
    const sig = await rpc("am_signaler", { p_joueur: jC, p_cible: { salon: code, pseudo: "Alice", jeu: "cartes" }, p_motif: "insultes", p_bloquer: false });
    base = await db();
    ok(sig.ok && base.signalements.length === 1 && base.signalements[0].salon === code && base.signalements[0].messages.join() === "Bien joué les amis", "signaler un joueur de la table : le signalement emporte ses derniers messages");
    ok((await pc.locator("#dc-signaler").count()) === 1, "le lien « Signaler ou bloquer un joueur » est sur l'écran de la table");
    const blo = await rpc("am_bloquer", { p_joueur: jA, p_cible: { salon: code, pseudo: "Carl", jeu: "cartes" } });
    base = await db();
    ok(blo.ok && !base.cartes_membres.some(m => m.salon === code && m.joueur === jC) && (await rpc("dc_rejoindre", { p_code: code, p_joueur: jC, p_pseudo: "Carl" })).raison === "refuse", "l'hôte bloque un joueur : il sort de la table et n'y rentre plus");
    const { page: pv } = await nouveau();
    await pv.goto(`${BASE}/?cartes=${code}`); await pv.waitForSelector("#dc-form-rejoindre");
    const vis = await pv.locator("body").innerText();
    ok(/Les cousins/.test(vis) && /Ici, tu joues seulement à Ultimo/.test(vis) && await pv.locator("#nav-bas").isHidden() && /Ultimo et amis/.test(await pv.locator("footer").innerText()), "visiteur venu par un lien, sans participer au test : il ne voit que ce jeu");
    await pv.fill("#dc-champ-pseudo", "Dana"); await pv.click("#dc-form-rejoindre button[type=submit]"); await attendre(pv, /Alice peut changer les règles/);
    ok((await db()).cartes_membres.some(m => m.salon === code && m.pseudo === "Dana"), "il rejoint la table avec un pseudo");
    const ev = (await db()).evenements, mini = ev.filter(e => e.type === "minijeu" && (e.donnees || {}).jeu === "cartes"), actions = new Set(mini.map(e => e.donnees.action));
    ok(["ouverture", "solo_debut", "solo_manche", "solo_fin", "salon_cree", "salon_rejoint", "partie_lancee", "manche_finie", "partie_finie"].every(a => actions.has(a)) && mini.every(e => [A, B, C].includes(e.participant_id))
      && ev.filter(e => !["minijeu", "visite"].includes(e.type) && /cartes/.test(JSON.stringify(e.donnees || {}))).length === 0, "mesures : seulement des traces « minijeu » pour les participants, rien pour le visiteur, rien dans les mesures du test");
    ok(erreurs.length === 0, "aucune erreur dans les consoles" + (erreurs.length ? " : " + erreurs.slice(0, 3).join(" | ") : ""));
  } catch (e) { console.log("  ÉCHEC (exception) " + e.message.split("\n").slice(0, 6).join(" / ")); echecs++; if (erreurs.length) console.log("  consoles :", erreurs.slice(0, 5)); }
  await browser.close(); srv.kill();
  console.log(echecs ? `\n${echecs} échec(s)` : "\nTout est bon");
  process.exit(echecs ? 1 : 0);
})();
