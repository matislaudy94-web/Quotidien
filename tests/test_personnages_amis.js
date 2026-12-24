// Tests de bout en bout : le personnage des joueurs dans la liste d'amis et dans les petits chevaux (salle d'attente,
// invitation, bandeau des joueurs pendant la partie, podium, classements), avec quatre téléphones simulés.
// Vérifie aussi : une base sans la colonne « avatar », un visiteur invité, un petit écran (iPhone SE).
// Lancer : node tests/test_personnages_amis.js
const { chromium, devices } = require("playwright");
const { spawn } = require("child_process");
const path = require("path");
const PORT = 8797, BASE = `http://localhost:${PORT}`;
const G = require(path.join(__dirname, "..", "grilles.json"));
const CAPT = process.env.CAPTURES || path.join(__dirname, "..", "captures_tests");
let echecs = 0;
const ok = (c, m) => { console.log((c ? "  OK   " : "  ÉCHEC ") + m); if (!c) echecs++; };
const db = async () => (await fetch(BASE + "/__test/db")).json();
const rpc = async (nom, params) => (await fetch(`${BASE}/rest/v1/rpc/${nom}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) })).json();
const sansId = (h) => String(h).replace(/qav\d+/g, "qav");
// Dessin attendu d'un personnage, relu par le navigateur comme le dessin affiché.
const attendu = async (page, a, taille) => sansId(await page.evaluate(([a, t]) => { const d = document.createElement("div"); d.innerHTML = window.QuotidienAvatar.svg(a, { taille: t }); return d.firstElementChild.outerHTML; }, [a, taille]));
// Ligne d'une liste (amis, joueurs du salon) : { dessin, initiale, enLigne }.
const ligne = (page, zone, pseudo) => page.evaluate(([z, ps]) => { const li = [...document.querySelectorAll(z + " .amis-liste li")].find(x => x.querySelector(".nom b") && x.querySelector(".nom b").textContent.startsWith(ps)); if (!li) return null;
  const s = li.querySelector(".amis-av .avatar-svg"), i = li.querySelector(".amis-av .av-initiale"), p = li.querySelector(".pastille"); return { dessin: s && s.outerHTML, initiale: i && i.dataset.i, enLigne: p ? p.classList.contains("on") : null }; }, [zone, pseudo]);
const attendre = async (f, ms = 12000) => { const fin = Date.now() + ms; for (;;) { const r = await f(); if (r || Date.now() > fin) return r; await new Promise(x => setTimeout(x, 150)); } };
const sansDebord = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

(async () => {
  const srv = spawn("node", [path.join(__dirname, "serveur_test.js")], { env: { ...process.env, PORT: String(PORT) }, stdio: "inherit" });
  await new Promise(r => setTimeout(r, 800));
  const browser = await chromium.launch(), erreurs = [];
  const nouveau = async (options = devices["iPhone 13"]) => {
    const ctx = await browser.newContext(options);
    await ctx.addInitScript(() => { try { localStorage.setItem("quotidien_regles_vues", "true"); delete Navigator.prototype.share; } catch (e) {} });
    const page = await ctx.newPage();
    page.on("pageerror", e => erreurs.push(String(e))); page.on("console", m => { if (m.type() === "error") erreurs.push(m.text()); });
    return page;
  };
  let session = null;
  // Un participant avec un personnage précis, et sa liste d'amis activée.
  const joueur = async (pseudo, avatar, options) => {
    const [{ id: participant }] = await rpc("a_creer_participants", { code: "code-test", p_session: session.id, n: 1 }), page = await nouveau(options);
    await page.goto(`${BASE}/?p=${participant}`); await page.waitForSelector("#nav-bas:not(.hidden)");
    await page.evaluate(([id, a]) => window.QuotidienAvatar.enregistrer(id, Object.assign({ choisi: true }, a)), [participant, avatar]);
    await page.reload(); await page.click('#nav-bas [data-ecran="amis"]'); await page.fill("#amis-champ-pseudo", pseudo); await page.click("#amis-form-profil button[type=submit]"); await page.waitForSelector("#amis-code", { state: "attached" });
    return page;
  };
  require("fs").mkdirSync(CAPT, { recursive: true });
  try {
    const cal = {}; G.forEach((g, i) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + i); cal[new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(d)] = g.id; });
    session = await rpc("a_creer_session", { code: "code-test", p_nom: "Personnages", p_calendrier: cal });
    const AV = { Alice: { espece: "chat", costume: "pirate", chapeau: "tricorne" }, Bob: { espece: "renard", chapeau: "couronne", fond: "ciel" } };
    const profil = async (ps) => (await db()).amis_profils.find(x => x.pseudo === ps);

    console.log("1. Liste d'amis");
    const [pa, pb] = await Promise.all([joueur("Alice", AV.Alice), joueur("Bob", AV.Bob)]);
    ok(await attendre(async () => (await profil("Alice")).avatar && (await profil("Bob")).avatar) && (await profil("Alice")).avatar.costume === "pirate" && Object.keys((await profil("Bob")).avatar).length === 11, "liste d'amis activée : les 11 choix du personnage arrivent dans la fiche d'ami");
    const envois = (await db()).compteurs.perso_avatar; await pa.waitForTimeout(5000);
    ok((await db()).compteurs.perso_avatar === envois, "le personnage n'est pas renvoyé à chaque signe de vie");
    const aA = await profil("Alice"), aB = await profil("Bob");
    await pb.evaluate(() => { document.getElementById("amis-ajout").open = true; }); await pb.fill("#amis-champ-code", aA.code); await pb.click("#amis-form-code button[type=submit]");
    await pa.waitForSelector("[data-accepter]", { timeout: 12000 });
    ok(sansId((await ligne(pa, "#ecran-amis", "Bob")).dessin) === await attendu(pa, aB.avatar, 40) && (await ligne(pa, "#ecran-amis", "Bob")).enLigne === null, "demande reçue : le personnage de Bob, sans pastille de présence");
    const vueB = await rpc("am_pouls", { p_joueur: aB.joueur, p_activite: "amis", p_complet: true });
    ok(vueB.amis[0].attente && vueB.amis[0].avatar === null, "tant qu'Alice n'a pas accepté, Bob ne reçoit pas son personnage");
    await pa.click("[data-accepter]");
    const lA = await attendre(async () => { const l = await ligne(pa, "#ecran-amis", "Bob"); return l && l.enLigne ? l : null; }), lB = await attendre(async () => { const l = await ligne(pb, "#ecran-amis", "Alice"); return l && l.enLigne ? l : null; });
    ok(lA && lB && sansId(lA.dessin) === await attendu(pa, aB.avatar, 40) && sansId(lB.dessin) === await attendu(pb, aA.avatar, 40), "amis : chacun voit le personnage exact de l'autre et sa pastille « en ligne »");
    await pa.screenshot({ path: path.join(CAPT, "persos_1_amis.png"), fullPage: true });
    await rpc("am_pouls", { p_joueur: aB.joueur, p_activite: "absent", p_complet: false }); await pb.goto("about:blank");
    ok(await attendre(async () => (await ligne(pa, "#ecran-amis", "Bob")).enLigne === false) && await pa.evaluate(() => Number(getComputedStyle(document.querySelector("#ecran-amis li.hors .amis-av > :first-child")).opacity) < 0.6), "Bob s'en va : pastille grise et personnage estompé");

    console.log("2. Petits chevaux : invitation et salle d'attente");
    await pa.click("#amis-creer-btn"); await pa.click("#jeu-chevaux-salon-btn"); await pa.click("#ch-creer"); await pa.fill("#ch-champ-pseudo", "Alice"); await pa.click("#ch-form-salon button[type=submit]"); await pa.waitForSelector("#ch-lancer");
    const CODE = (await pa.locator("#ch-code").innerText()).trim();
    ok(!!await attendre(async () => ((await db()).chevaux_membres.find(x => x.pseudo === "Alice") || {}).avatar), "salon créé : le personnage d'Alice y arrive");
    await pb.goto(`${BASE}/?chevaux=${CODE}`); await pb.waitForSelector("#ch-form-rejoindre");
    ok(sansId(await pb.evaluate(() => document.querySelector("#ecran-chevaux .joueurs .avatar-svg").outerHTML)) === await attendu(pb, aA.avatar, 56) && /1\/4 joueurs/.test(await pb.locator("#ecran-chevaux").innerText()), "invitation : Bob voit le personnage d'Alice avant d'entrer");
    await pb.screenshot({ path: path.join(CAPT, "persos_2_invitation.png"), fullPage: true });
    await pb.fill("#ch-champ-pseudo", "Bob"); await pb.click("#ch-form-rejoindre button"); await pb.waitForSelector("#ch-attente");
    // Zoé, visiteuse invitée par le lien : pas de personnage, l'initiale de son pseudo.
    const pz = await nouveau(devices["iPhone SE"]); await pz.goto(`${BASE}/?chevaux=${CODE}`); await pz.fill("#ch-champ-pseudo", "Zoé"); await pz.click("#ch-form-rejoindre button"); await pz.waitForSelector("#ch-attente");
    const zB = await attendre(async () => { const l = await ligne(pa, "#ch-attente", "Bob"); return l && l.dessin && (await ligne(pa, "#ch-attente", "Zoé")) ? l : null; });
    ok(zB && zB.enLigne && sansId(zB.dessin) === await attendu(pa, aB.avatar, 40) && (await ligne(pa, "#ch-attente", "Zoé")).initiale === "Z", "salle d'attente : personnage de Bob, initiale « Z » pour l'invitée");
    ok(sansId((await ligne(pz, "#ch-attente", "Alice")).dessin) === await attendu(pz, aA.avatar, 40) && await sansDebord(pz) && await sansDebord(pa), "l'invitée voit les personnages des autres ; rien ne dépasse (320 et 390 px)");
    await pa.screenshot({ path: path.join(CAPT, "persos_3_attente.png"), fullPage: true });

    console.log("3. Pendant la partie : 3 joueurs et 1 robot");
    await pa.click('[data-reglage="total"] [data-v="4"]'); await pa.click("#ch-lancer");
    for (const p of [pa, pb, pz]) await p.waitForSelector("#ch-plateau");
    const barre = (page) => page.evaluate(() => [...document.querySelectorAll(".ch-joueur")].map(c => { const r = c.getBoundingClientRect(), b = c.querySelector("b").getBoundingClientRect(), s = c.querySelector(".avatar-svg"), i = c.querySelector(".av-initiale");
      return { nom: c.querySelector("b").textContent, dessin: s && s.outerHTML, initiale: i && i.dataset.i, robot: !!c.querySelector(".ch-robot"), dedans: b.left >= r.left - 1 && b.right <= r.right + 1 }; }));
    const bB = await barre(pz);
    ok(bB.length === 4 && sansId(bB[0].dessin) === await attendu(pz, aA.avatar, 30) && sansId(bB[1].dessin) === await attendu(pz, aB.avatar, 30) && bB[2].initiale === "Z" && bB[3].robot && !bB[3].dessin, "au-dessus du plateau : les personnages d'Alice et Bob, « Z », et le robot 🤖");
    for (const [p, nom] of [[pz, "iPhone SE"], [pa, "iPhone 13"]]) { await p.waitForTimeout(400);
      const m = await p.evaluate(() => ({ bas: document.getElementById("ch-de").getBoundingClientRect().bottom + scrollY, h: innerHeight, dedans: [...document.querySelectorAll(".ch-joueur")].every(c => { const r = c.getBoundingClientRect(), b = c.querySelector("b").getBoundingClientRect(); return b.left >= r.left - 1 && b.right <= r.right + 1; }) }));
      ok(m.dedans && m.bas <= m.h && await sansDebord(p), `${nom} : pseudos dans leurs cases, le dé reste visible sans défiler (bas du dé ${Math.round(m.bas)} px sur ${m.h})`); }
    await pa.screenshot({ path: path.join(CAPT, "persos_4_partie.png") }); await pz.screenshot({ path: path.join(CAPT, "persos_4_partie_se.png") });

    console.log("4. Fin de partie : podium et classements");
    // Alice n'a plus qu'un 2 à faire (dé et position imposés).
    await fetch(`${BASE}/__test/chevaux_des?code=${CODE}&des=2`);
    await fetch(`${BASE}/__test/chevaux_etat?code=${CODE}`, { method: "POST", body: JSON.stringify({ pions: [[56, 54], [30, -1], [12, -1], [-1, -1]], tour: 0, de: null, six: 0, n: 400 }) });
    await pa.waitForFunction(() => /^À toi|Encore à toi/.test(document.querySelector("#ch-msg").textContent) && !document.querySelector("#ch-de").disabled, null, { timeout: 9000 });
    await pa.waitForTimeout(1200); await pa.locator("#ch-de").click({ force: true });   // le dé pulse en permanence quand c'est à moi
    await pb.waitForSelector(".ch-podium", { timeout: 15000 });
    const pod = await pb.evaluate(() => ({ marches: [...document.querySelectorAll(".ch-podium .marche")].map(m => { const s = m.querySelector(".jeton .avatar-svg"), i = m.querySelector(".jeton .av-initiale"); return { nom: m.querySelector("b").textContent, dessin: s && s.outerHTML, initiale: i && i.dataset.i, rond: (() => { const r = m.querySelector(".jeton").getBoundingClientRect(); return Math.abs(r.width - r.height) < 1; })() }; }),
      general: [...document.querySelectorAll("#ch-general tr")].map(t => ({ texte: t.innerText, perso: !!t.querySelector(".avatar-svg, .av-initiale") })) }));
    const de = async (m) => m.nom.startsWith("Alice") ? sansId(m.dessin) === await attendu(pb, aA.avatar, m === pod.marches[0] ? 56 : 40) : m.nom.startsWith("Bob") ? sansId(m.dessin) === await attendu(pb, aB.avatar, m === pod.marches[0] ? 56 : 40) : m.nom.startsWith("Zoé") ? m.initiale === "Z" : /🤖/.test(m.nom) && !m.dessin && !m.initiale;
    ok(pod.marches.length === 3 && pod.marches.every(m => m.rond) && (await Promise.all(pod.marches.map(de))).every(Boolean), "podium : chaque joueur sur sa marche avec son personnage (" + pod.marches.map(m => m.nom).join(", ") + ")");
    ok(pod.general.length === 4 && pod.general.every(t => /🤖/.test(t.texte) !== t.perso), "classement général : un personnage devant chaque joueur, pas devant le robot");
    await pb.screenshot({ path: path.join(CAPT, "persos_5_podium.png"), fullPage: true });

    console.log("5. Partie rapide contre des robots");
    const ps = await joueur("Solo", { espece: "ours", costume: "heros" });
    await ps.click('#nav-bas [data-ecran="accueil"]'); await ps.click("#btn-chevaux"); await ps.click("#ch-solo"); await ps.waitForSelector("#ch-plateau");
    const solo = await barre(ps); ok(!!solo[0].dessin && solo.slice(1).every(x => x.robot && !x.dessin) && solo.every(x => x.dedans), "mon personnage face aux robots");

    console.log("6. Base sans la colonne « avatar » : tout marche comme avant, avec les initiales");
    await fetch(`${BASE}/__test/base_sans_avatar?oui=1`);
    const envois6 = (await db()).compteurs.perso_avatar, p6 = await joueur("Nina", { espece: "robot" });
    await rpc("am_ajouter", { p_joueur: (await profil("Nina")).joueur, p_code: aA.code }); await pa.goto(BASE + "/?ami=" + (await profil("Nina")).code);
    const nina = await attendre(async () => { const l = await ligne(pa, "#ecran-amis", "Nina"); return l && l.initiale ? l : null; });
    ok(nina && nina.initiale === "N" && (await db()).compteurs.perso_avatar === envois6, "initiale « N », aucun appel à perso_avatar"); await p6.close();

    ok(erreurs.length === 0, "aucune erreur JavaScript ni requête en échec " + erreurs.join(" | "));
  } catch (e) { console.log("  ÉCHEC scénario interrompu : " + (e && e.stack || e) + (erreurs.length ? "\n" + erreurs.join("\n") : "")); echecs++; }
  await browser.close(); srv.kill();
  console.log(echecs ? `\nPersonnages dans les amis et les petits chevaux : ${echecs} échec(s).` : "\nPersonnages dans les amis et les petits chevaux : tous les tests passent.");
  process.exit(echecs ? 1 : 0);
})();
