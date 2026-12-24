// Tests de bout en bout : le podium de fin de partie du petit bac (Playwright, Chromium en émulation iPhone 13 et
// iPhone SE). Six joueurs, une partie de 3 manches : le podium s'ouvre tout seul à la fin, avec le personnage de
// chacun (2e à gauche, 1er au centre, 3e à droite), les 4e, 5e et 6e en dessous, et le temps qui départage les égalités.
// Vérifie aussi : égalité parfaite, base qui ne renvoie pas encore « temps », le podium ne se rouvre pas tout seul.
// Lancer : node tests/test_bac_podium.js
const { chromium, devices } = require("playwright");
const { spawn } = require("child_process");
const path = require("path");
const PORT = 8796, BASE = `http://localhost:${PORT}`;
const G = require(path.join(__dirname, "..", "grilles.json"));
const CAPT = process.env.CAPTURES || path.join(__dirname, "..", "captures_tests");
let echecs = 0;
const ok = (c, m) => { console.log((c ? "  OK   " : "  ÉCHEC ") + m); if (!c) echecs++; };
const db = async () => (await fetch(BASE + "/__test/db")).json();
const rpc = async (nom, params) => (await fetch(`${BASE}/rest/v1/rpc/${nom}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) })).json();
const attendre = async (f, ms = 15000) => { const fin = Date.now() + ms; for (;;) { const r = await f(); if (r || Date.now() > fin) return r; await new Promise(x => setTimeout(x, 150)); } };
const sansId = (h) => String(h).replace(/qav\d+/g, "qav");
const dessinDe = async (page, a, taille) => sansId(await page.evaluate(([a, t]) => { const d = document.createElement("div"); d.innerHTML = window.QuotidienAvatar.svg(a, { taille: t }); return d.firstElementChild.outerHTML; }, [a, taille]));
// Ce que montre la fenêtre du podium : les marches (dans l'ordre du classement) et la liste du dessous.
const podium = (page) => page.evaluate(() => {
  const d = document.querySelector("#dlg-podium"); if (!d || !d.open) return null;
  const boite = (e) => { const r = e.getBoundingClientRect(); return { g: Math.round(r.left), d: Math.round(r.right), h: Math.round(r.top), b: Math.round(r.bottom), haut: Math.round(r.height) }; };
  const texte = (e, s) => { const x = e.querySelector(s); return x ? x.innerText.replace(/\s+/g, " ").trim() : null; };
  return { phrase: texte(d, "#podium-phrase"), note: texte(d, "#podium-note"),
    marches: [...d.querySelectorAll(".marche")].map(e => ({ pseudo: e.dataset.pseudo, rang: e.dataset.rang, moi: e.classList.contains("moi"), nom: texte(e, ".marche-nom"), pts: texte(e, ".marche-pts"), temps: texte(e, ".marche-temps"),
      numero: texte(e, ".marche-bloc").replace(/\s/g, ""), svg: (e.querySelector(".marche-av .avatar-svg") || {}).outerHTML || null, initiale: (e.querySelector(".av-initiale") || { dataset: {} }).dataset.i || null,
      av: boite(e.querySelector(".marche-av")), bloc: boite(e.querySelector(".marche-bloc")), nomDedans: e.querySelector(".marche-nom").getBoundingClientRect().right <= e.getBoundingClientRect().right + 1 })),
    suite: [...d.querySelectorAll(".podium-suite li")].map(e => ({ pseudo: e.dataset.pseudo, rang: texte(e, ".rang"), moi: e.classList.contains("moi"), nom: texte(e, ".nom"), pts: texte(e, ".pts"), temps: texte(e, ".temps"),
      svg: !!e.querySelector(".avatar-svg"), initiale: (e.querySelector(".av-initiale") || { dataset: {} }).dataset.i || null, haut: Math.round(e.getBoundingClientRect().height) })),
    large: document.documentElement.scrollWidth <= window.innerWidth, dedans: d.getBoundingClientRect().left >= 0 && d.getBoundingClientRect().right <= window.innerWidth && d.scrollWidth <= d.clientWidth + 1 };
});

(async () => {
  const srv = spawn("node", [path.join(__dirname, "serveur_test.js")], { env: { ...process.env, PORT: String(PORT) }, stdio: "inherit" });
  await new Promise(r => setTimeout(r, 800));
  const browser = await chromium.launch();
  const erreurs = [];
  const nouveau = async (device = devices["iPhone 13"]) => {
    const ctx = await browser.newContext({ ...device });
    await ctx.addInitScript(() => { try { localStorage.setItem("quotidien_regles_vues", "true"); localStorage.setItem("quotidien_regles_vues_demo", "true"); delete Navigator.prototype.share; } catch (e) {} });
    const page = await ctx.newPage();
    page.on("pageerror", e => erreurs.push(String(e)));
    page.on("console", m => { if (m.type() === "error") erreurs.push(m.text()); });
    return { ctx, page };
  };
  require("fs").mkdirSync(CAPT, { recursive: true });
  try {
    const cal = {}; G.forEach((g, i) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + i); cal[new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(d)] = g.id; });
    const s = await rpc("a_creer_session", { code: "code-test", p_nom: "Podium", p_calendrier: cal });
    const [{ id: A }] = await rpc("a_creer_participants", { code: "code-test", p_session: s.id, n: 1 });

    console.log("1. Un salon de 6 joueurs : Alice (hôte, sur son téléphone), Fred (invité, iPhone SE), quatre autres");
    const { page: pa } = await nouveau();
    await pa.goto(`${BASE}/?p=${A}`); await pa.waitForSelector("#nav-bas:not(.hidden)");
    const avA = await pa.evaluate((id) => window.QuotidienAvatar.enregistrer(id, { choisi: true, espece: "chat", costume: "pirate", chapeau: "tricorne" }), A);
    await pa.reload(); await pa.waitForSelector("#btn-profil .avatar-svg");
    await pa.click('#nav-bas [data-ecran="amis"]'); await pa.waitForSelector("#amis-creer-btn"); await pa.click("#amis-creer-btn"); await pa.click("#jeu-bac-btn"); await pa.waitForSelector("#bac-form-salon");
    await pa.fill("#bac-champ-pseudo", "Alice"); await pa.fill("#bac-champ-nom", "Les six"); await pa.click("#bac-form-salon button[type=submit]"); await pa.waitForSelector("#bac-code");
    const CODE = (await pa.locator("#bac-code").textContent()).trim();
    const AUTRES = { Bob: "joueur-podium-bob0", "Chloé": "joueur-podium-chlo", Dan: "joueur-podium-dan0", Eve: "joueur-podium-eve0" };
    const avBob = { espece: "renard", chapeau: "couronne", fond: "ciel" }, avEve = { espece: "robot", costume: "heros" };
    for (const [pseudo, j] of Object.entries(AUTRES)) await rpc("b_rejoindre", { p_code: CODE, p_joueur: j, p_pseudo: pseudo });
    await rpc("perso_avatar", { p_joueur: AUTRES.Bob, p_avatar: avBob }); await rpc("perso_avatar", { p_joueur: AUTRES.Eve, p_avatar: avEve });
    const { page: pf } = await nouveau(devices["iPhone SE"]);
    await pf.goto(`${BASE}/?bac=${CODE}`); await pf.waitForSelector("#bac-form-rejoindre");
    await pf.fill("#bac-champ-pseudo", "Fred"); await pf.click("#bac-form-rejoindre button[type=submit]"); await pf.waitForSelector("#bac-code");
    await pa.waitForFunction(() => document.querySelectorAll("#ecran-bac .joueurs .joueur").length === 6);
    ok(true, "6 joueurs dans le salon " + CODE);
    await pa.click('#bac-choix-manches [data-manches="3"]'); await pa.waitForFunction(() => /3 manches/.test(document.querySelector("#bac-resume").innerText));

    console.log("2. Trois manches : Alice et Bob 6 points par manche, Chloé 4, Dan et Eve 2, Fred rien");
    const NB = { Bob: 3, "Chloé": 2, Dan: 1, Eve: 1 };
    const etat = () => rpc("b_etat", { p_code: CODE, p_joueur: AUTRES.Bob });
    // Une partie ne démarre que lorsque tous les joueurs en ligne sont prêts (« Je suis prêt », b_pret).
    const tousPrets = async () => { for (const m of (await db()).bac_membres.filter(x => x.salon === CODE && x.pseudo !== "Alice")) await rpc("b_pret", { p_code: CODE, p_joueur: m.joueur, p_pret: true }); };
    await tousPrets();
    await pa.waitForFunction(() => /prêt ✓/.test(document.querySelector('.joueur[data-pseudo="Fred"]').innerText), null, { timeout: 8000 });
    ok(!/prêt/.test(await pa.locator('.joueur[data-pseudo="Alice"]').innerText()), "« prêt ✓ » sous le personnage des joueurs prêts, pas sous celui d'Alice");
    await pa.click("#bac-lancer");
    for (let n = 1; n <= 3; n++) {
      const e = await attendre(async () => { const x = await etat(); return x.manche && x.manche.numero === n && x.manche.phase === "jeu" ? x : null; }, 25000);
      if (!e) throw new Error("la manche " + n + " n'a pas démarré");
      const L = e.manche.lettre, nbCol = e.manche.nb_categories;
      for (const [pseudo, j] of Object.entries(AUTRES)) await rpc("b_repondre", { p_code: CODE, p_joueur: j, p_numero: n, p_reponses: Array.from({ length: nbCol }, (_, i) => i < NB[pseudo] ? `${L}${pseudo}${n}${i}` : ""), p_stop: false });
      await pa.waitForSelector("#bac-r0", { timeout: 12000 });
      for (let i = 0; i < 3; i++) await pa.fill("#bac-r" + i, `${L}alice${n}${i}`);
      await pa.waitForTimeout(1500);   // la copie d'Alice part toute seule
      await fetch(`${BASE}/__test/bac_fin?code=${CODE}&dans=600`);
      const fin = await attendre(async () => { const x = await etat(); return x.manche.numero === n && x.manche.phase === "terminee" ? x : null; }, 15000);
      if (!fin) throw new Error("la manche " + n + " n'a pas été close");
      if (n < 3) {
        ok(!(await podium(pa)) && !fin.partie.finie, `après la manche ${n}, pas de podium : la partie continue`);
        await fetch(`${BASE}/__test/bac_suite?code=${CODE}&dans=1200`);
      }
    }
    // Temps de chacun, par manche : Bob 15 s, Alice 20 s (même score : Bob passe devant) ; Eve 10 s, Dan 30 s (même score : Eve devant).
    for (const [pseudo, sec] of Object.entries({ Alice: 20, Bob: 15, "Chloé": 40, Dan: 30, Eve: 10, Fred: 5 })) await fetch(`${BASE}/__test/bac_temps?code=${CODE}&pseudo=${encodeURIComponent(pseudo)}&s=${sec}`);
    const g = (await etat()).general;
    ok(g.map(x => x.pseudo).join() === "Bob,Alice,Chloé,Eve,Dan,Fred" && g.map(x => x.points).join() === "18,18,12,6,6,0" && g.map(x => x.temps).join() === "45,60,120,30,90,15",
      "serveur : classement par points, puis par temps → " + g.map(x => `${x.pseudo} ${x.points} pts ${x.temps} s`).join(" · "));

    console.log("3. Le podium s'ouvre tout seul chez Alice (iPhone 13)");
    await pa.waitForSelector("#dlg-podium[open]", { timeout: 12000 });
    await attendre(async () => { const x = await podium(pa); return x && x.marches.length === 3 && x.marches[0].pseudo === "Bob" && x.marches[0].temps === "45 s" && x.suite.length === 3 && x.suite[0].pseudo === "Eve" ? x : null; });
    await pa.waitForTimeout(1300);   // les marches montent l'une après l'autre : on mesure une fois posées
    const p = await podium(pa);
    ok(!!p, "fenêtre « Partie terminée » ouverte sans rien toucher, par-dessus le salon");
    const [m1, m2, m3] = p.marches;
    ok(m1.pseudo === "Bob" && m2.pseudo === "Alice" && m3.pseudo === "Chloé" && [m1.numero, m2.numero, m3.numero].join() === "1er,2e,3e", "marches : 1er Bob, 2e Alice, 3e Chloé");
    ok(m2.av.d <= m1.av.g + 1 && m1.av.d <= m3.av.g + 1 && m1.bloc.haut > m2.bloc.haut && m2.bloc.haut > m3.bloc.haut && m1.av.h < m2.av.h && m2.av.h < m3.av.h && m1.bloc.b === m2.bloc.b && m2.bloc.b === m3.bloc.b,
      `forme de podium : 2e à gauche, 1er au centre et plus haut, 3e à droite (marches de ${m1.bloc.haut}, ${m2.bloc.haut} et ${m3.bloc.haut} px, posées sur la même ligne)`);
    ok(sansId(m1.svg) === await dessinDe(pa, avBob, 78) && sansId(m2.svg) === await dessinDe(pa, avA, 60) && m2.moi && m2.nom === "Alice (toi)", "le personnage de Bob (78 px) et celui d'Alice (60 px, « toi »)");
    ok(m3.svg === null && m3.initiale === "C", "Chloé n'a pas de personnage : l'initiale de son pseudo");
    ok(m1.pts === "18 pts" && m2.pts === "18 pts" && m3.pts === "12 pts", "les points sous chaque pseudo : 18, 18, 12");
    ok(m1.temps === "45 s" && m2.temps === "1 min 00" && m3.temps === null, "égalité à 18 points : le temps est affiché pour Bob (45 s) et Alice (1 min 00), pas pour Chloé");
    ok(/Bob gagne la partie au temps/.test(p.phrase) && /le plus rapide passe devant/.test(p.note), "« Bob gagne la partie au temps », et une phrase explique le départage");
    ok(p.suite.length === 3 && p.suite.map(x => `${x.rang} ${x.pseudo} ${x.pts}`).join(" | ") === "4 Eve 6 pts 30 s | 5 Dan 6 pts 1 min 30 | 6 Fred 0 pt",
      "en dessous : 4 Eve, 5 Dan (même score, départagés au temps), 6 Fred, chacun avec son rang et ses points → " + p.suite.map(x => `${x.rang} ${x.pseudo} ${x.pts}`).join(" | "));
    ok(p.suite[0].svg && !p.suite[1].svg && p.suite[1].initiale === "D" && p.suite.every(x => x.haut >= 44), "personnage d'Eve, initiale de Dan ; lignes d'au moins 44 px");
    ok(p.large && p.dedans && p.marches.every(x => x.nomDedans), "pas de débordement horizontal");
    ok(await pa.evaluate(() => { const d = document.getElementById("dlg-podium"), t = d.querySelector("h2").getBoundingClientRect(), r = d.getBoundingClientRect(); return t.top >= r.top + 8; }), "6 joueurs : la fenêtre s'ouvre en haut, titre entier visible");
    await pa.waitForTimeout(900); await pa.screenshot({ path: path.join(CAPT, "bac_8_podium_iphone13.png") });

    console.log("4. Chez Fred (iPhone SE, 6e, invité sans personnage)");
    await pf.waitForSelector("#dlg-podium[open]", { timeout: 12000 });
    const q = await attendre(async () => { const x = await podium(pf); return x && x.suite.length === 3 && x.marches[0].temps === "45 s" && x.suite[0].pseudo === "Eve" ? x : null; });
    ok(!!q && q.suite[2].pseudo === "Fred" && q.suite[2].moi && q.suite[2].nom === "Fred (toi)" && q.suite[2].initiale === "F", "Fred se voit 6e, « toi », avec son initiale");
    ok(q && q.marches.map(x => x.pseudo).join() === "Bob,Alice,Chloé" && sansId(q.marches[0].svg) === await dessinDe(pf, avBob, 78), "même podium, même personnage de Bob");
    ok(q && q.large && q.dedans && q.marches.every(x => x.nomDedans), "320 px de large : pas de débordement");
    const bouton = await pf.evaluate(() => { const b = document.querySelector("#podium-fermer"); b.scrollIntoView(); const r = b.getBoundingClientRect(); return { haut: r.height, visible: r.top >= 0 && r.bottom <= window.innerHeight }; });
    ok(bouton.visible && bouton.haut >= 44, "le bouton « Voir les réponses » est atteignable (au besoin en faisant défiler la fenêtre)");
    await pf.waitForTimeout(900); await pf.screenshot({ path: path.join(CAPT, "bac_8_podium_se.png") });

    console.log("5. Fermer, rouvrir ; il ne se rouvre pas tout seul");
    await pa.click("#podium-fermer"); await pa.waitForSelector("#dlg-podium:not([open])", { state: "attached" });
    ok(/Bob gagne la partie au temps : 18 pts comme Alice, en 45 s\./.test(await pa.locator("#bac-fin").innerText()), "sur l'écran du salon : « Bob gagne la partie au temps : 18 pts comme Alice, en 45 s. »");
    ok(await pa.locator("#bac-resultats").isVisible() && await pa.locator("#bac-classement").isVisible(), "derrière : les réponses de la dernière manche et le classement, comme avant");
    await pa.waitForTimeout(4000);
    ok(!(await podium(pa)), "une fois fermé, le podium ne revient pas à chaque actualisation");
    await pa.click("#bac-voir-podium");
    ok(((await podium(pa)) || { marches: [] }).marches.length === 3, "« Voir le podium » le rouvre");
    await pa.click("#podium-fermer");
    await pa.reload(); await pa.waitForSelector("#nav-bas:not(.hidden)");
    await pa.click('#nav-bas [data-ecran="amis"]'); await pa.waitForSelector("#amis-parties"); await pa.click(`#amis-parties [data-partie="bac"][data-code="${CODE}"]`);
    await pa.waitForSelector("#bac-fin", { timeout: 12000 }); await pa.waitForTimeout(1500);
    ok(!(await podium(pa)) && await pa.locator("#bac-voir-podium").count() === 1, "page rechargée, salon rouvert : pas de podium imposé une seconde fois, le bouton reste là");

    await pa.click("#bac-voir-podium"); await pa.waitForSelector("#dlg-podium[open]");
    await pa.goBack(); await pa.waitForSelector("#dlg-podium:not([open])", { state: "attached" });
    ok(await pa.locator("#bac-fin").isVisible(), "podium ouvert, « retour » du téléphone : il ferme la fenêtre, on reste dans le salon");

    console.log("6. À moins d'une seconde d'écart : temps au dixième ; égalité parfaite (mêmes points, même temps) : deux premiers");
    await fetch(`${BASE}/__test/bac_temps?code=${CODE}&pseudo=Alice&s=15.1`);
    await pa.click("#bac-voir-podium");
    const serre = await attendre(async () => { const x = await podium(pa); return x && x.marches[1].temps === "45,3 s" ? x : null; });
    ok(!!serre && serre.marches[0].pseudo === "Bob" && serre.marches[0].temps === "45,0 s" && serre.suite[0].temps === "30,0 s", "Bob 45,0 s, Alice 45,3 s : Bob reste devant, et les temps passent au dixième");
    await pa.click("#podium-fermer");
    await fetch(`${BASE}/__test/bac_temps?code=${CODE}&pseudo=Alice&s=15`);
    await pa.waitForFunction(() => /Égalité/.test(document.querySelector("#bac-fin").innerText), null, { timeout: 8000 });
    await pa.click("#bac-voir-podium");
    const eg = await podium(pa);
    ok(eg.marches[0].rang === "1" && eg.marches[1].rang === "1" && eg.marches[2].rang === "3" && eg.marches[0].numero === "1er" && eg.marches[1].numero === "1er" && eg.marches[2].numero === "3e",
      "Alice et Bob sont tous les deux 1ers, Chloé 3e");
    ok(/Égalité parfaite : (Alice et Bob|Bob et Alice)\./.test(eg.phrase), "« Égalité parfaite : Alice et Bob. »");
    await pa.screenshot({ path: path.join(CAPT, "bac_8_podium_egalite.png") });
    await pa.click("#podium-fermer");

    console.log("7. Base qui ne renvoie pas encore le temps (avant le fichier SQL) : podium sans temps");
    await fetch(BASE + "/__test/base_sans_temps?oui=1");
    await pa.click("#bac-voir-podium");
    const st = await attendre(async () => { const x = await podium(pa); return x && x.note === null ? x : null; }) || await podium(pa);   // ouvert, le podium suit l'état du salon
    ok(/Égalité : (Alice et Bob|Bob et Alice), 18 pts chacun\./.test(await pa.locator("#bac-fin").innerText()), "sur l'écran du salon : « Égalité : Alice et Bob, 18 pts chacun. », comme avant");
    ok(st.marches.length === 3 && st.marches.every(x => x.temps === null) && st.suite.every(x => x.temps === null) && st.note === null, "aucun temps affiché, aucune phrase sur le départage");
    ok(st.marches[0].rang === "1" && st.marches[1].rang === "1" && st.suite.map(x => x.rang).join() === "4,4,6", "à points égaux et manches gagnées égales : même rang, comme avant");
    await pa.click("#podium-fermer");
    await fetch(BASE + "/__test/base_sans_temps?oui=0");

    console.log("8. Nouvelle partie : le podium de la précédente ne revient pas");
    await pa.waitForFunction(() => { const b = document.querySelector("#bac-lancer"); return b && !b.disabled; }, null, { timeout: 8000 });
    await tousPrets(); await pa.click("#bac-lancer");
    await pf.waitForSelector("#bac-roulette", { timeout: 12000 });
    ok(!(await podium(pf)), "chez Fred, resté sur le podium : la fenêtre se ferme quand l'hôte relance une partie");

    ok(erreurs.length === 0, "aucune erreur JavaScript ni requête en échec " + erreurs.join(" | "));
  } catch (e) { console.log("  ÉCHEC scénario interrompu : " + (e && e.stack || e)); echecs++; }
  await browser.close(); srv.kill();
  console.log(echecs ? `\nPodium du petit bac : ${echecs} échec(s).` : "\nPodium du petit bac : tous les tests passent.");
  process.exit(echecs ? 1 : 0);
})();
