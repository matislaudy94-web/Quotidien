// Tests de bout en bout : le personnage, le pseudo et la présence de chaque joueur vus par les autres, dans un salon du
// petit bac et dans un groupe du Défi (Playwright, Chromium en émulation iPhone 13 et iPhone SE, deux à six joueurs).
// Vérifie aussi : le nettoyage côté base, une valeur inattendue venue de la base, une base sans la colonne « avatar »
// (avant sql/2026-12-21_personnage_joueurs.sql), un invité non participant, l'interrupteur avatar: "aucun".
// Lancer : node tests/test_personnages_joueurs.js
const { chromium, devices } = require("playwright");
const { spawn } = require("child_process");
const path = require("path");
const PORT = 8795, BASE = `http://localhost:${PORT}`;
const G = require(path.join(__dirname, "..", "grilles.json"));
const CAPT = process.env.CAPTURES || path.join(__dirname, "..", "captures_tests");
let echecs = 0;
const ok = (c, m) => { console.log((c ? "  OK   " : "  ÉCHEC ") + m); if (!c) echecs++; };
const db = async () => (await fetch(BASE + "/__test/db")).json();
const rpc = async (nom, params) => (await fetch(`${BASE}/rest/v1/rpc/${nom}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) })).json();
const PARTIES = ["espece", "tuile", "coiffure", "cheveux", "yeux", "bouche", "lunettes", "chapeau", "costume", "tenue", "fond"];
const choix = (a) => a ? PARTIES.map(p => a[p]).join(",") : null;
const sansId = (h) => String(h).replace(/qav\d+/g, "qav");
// Le dessin attendu d'un personnage (calculé dans la page avec avatar.js), sans les identifiants internes du SVG.
// (passé par le navigateur, qui réécrit les balises à sa façon : on compare deux SVG lus de la même manière.)
const dessinDe = async (page, a, taille) => sansId(await page.evaluate(([a, t]) => { const d = document.createElement("div"); d.innerHTML = window.QuotidienAvatar.svg(a, { taille: t }); return d.firstElementChild.outerHTML; }, [a, taille]));
// Ce que la page montre pour un joueur de la liste affichée (un écran caché peut garder une ancienne liste) : { dessin, initiale, nom, info, absent }.
const tuile = (page, pseudo) => page.evaluate((ps) => {
  const li = [...document.querySelectorAll(".joueurs .joueur")].find(x => x.dataset.pseudo === ps && x.offsetParent !== null); if (!li) return null;
  const svg = li.querySelector(".joueur-av .avatar-svg"), ini = li.querySelector(".av-initiale");
  return { dessin: svg ? svg.outerHTML : null, initiale: ini ? ini.dataset.i : null, nom: li.querySelector(".joueur-nom").textContent, info: li.querySelector(".joueur-info").innerText.replace(/\s+/g, " ").trim(), absent: li.classList.contains("absent") };
}, pseudo);
const attendre = async (f, ms = 8000) => { const fin = Date.now() + ms; for (;;) { const r = await f(); if (r || Date.now() > fin) return r; await new Promise(x => setTimeout(x, 150)); } };
const sansDebord = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

(async () => {
  const srv = spawn("node", [path.join(__dirname, "serveur_test.js")], { env: { ...process.env, PORT: String(PORT) }, stdio: "inherit" });
  await new Promise(r => setTimeout(r, 800));
  const browser = await chromium.launch();
  const erreurs = [];
  const nouveau = async (device = devices["iPhone 13"]) => {
    const ctx = await browser.newContext({ ...device, permissions: ["clipboard-read", "clipboard-write"] });
    await ctx.addInitScript(() => { try { localStorage.setItem("quotidien_regles_vues", "true"); localStorage.setItem("quotidien_regles_vues_demo", "true"); delete Navigator.prototype.share; } catch (e) {} });
    const page = await ctx.newPage();
    page.on("pageerror", e => erreurs.push(String(e)));
    page.on("console", m => { if (m.type() === "error") erreurs.push(m.text()); });
    return { ctx, page };
  };
  // Donne au participant un personnage précis (enregistré comme le ferait l'éditeur), puis recharge la page.
  const habiller = async (page, id, a) => {
    await page.goto(`${BASE}/?p=${id}`); await page.waitForSelector("#nav-bas:not(.hidden)");
    const r = await page.evaluate(([id, a]) => window.QuotidienAvatar.enregistrer(id, Object.assign({ choisi: true }, a)), [id, a]);
    await page.reload(); await page.waitForSelector("#btn-profil .avatar-svg");
    return r;
  };
  require("fs").mkdirSync(CAPT, { recursive: true });
  try {
    const cal = {}; G.forEach((g, i) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + i); cal[new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(d)] = g.id; });
    const s = await rpc("a_creer_session", { code: "code-test", p_nom: "Personnages", p_calendrier: cal });
    const [{ id: A }, { id: B }, { id: C }] = await rpc("a_creer_participants", { code: "code-test", p_session: s.id, n: 3 });

    console.log("1. Alice crée un salon : son personnage part dans la base, elle se voit « Connecté »");
    const { page: pa } = await nouveau();
    const avA = await habiller(pa, A, { espece: "chat", coiffure: "boucles", cheveux: "roux", yeux: "rieurs", bouche: "rire", costume: "pirate", chapeau: "tricorne", lunettes: "cache" });
    ok(avA.espece === "chat" && avA.costume === "pirate" && avA.chapeau === "tricorne", "personnage d'Alice : chat pirate (" + choix(avA) + ")");
    const d0 = await db();
    ok(d0.compteurs.perso_avatar === 0, "hors d'un salon, rien n'est envoyé (aucun appel à perso_avatar)");
    await pa.click('#nav-bas [data-ecran="amis"]'); await pa.waitForSelector("#amis-moi");
    ok(/personnage et ton pseudo/.test(await pa.locator("#amis-moi").innerText()), "onglet Amis : « Les autres joueurs verront ton personnage et ton pseudo »");
    await pa.click("#amis-creer-btn"); await pa.click("#jeu-bac-btn"); await pa.waitForSelector("#bac-form-salon");
    await pa.fill("#bac-champ-pseudo", "Alice"); await pa.fill("#bac-champ-nom", "Les cousins"); await pa.click("#bac-form-salon button[type=submit]"); await pa.waitForSelector("#bac-code");
    const CODE = (await pa.locator("#bac-code").textContent()).trim();
    await pa.waitForSelector(".joueurs .joueur");
    const tA = await tuile(pa, "Alice");
    ok(tA && sansId(tA.dessin) === await dessinDe(pa, avA, 56), "Alice voit son personnage dans la liste des joueurs (56 px)");
    ok(tA.nom === "Alice" && /^Connecté hôte · toi$/.test(tA.info) && !tA.absent, "sous le personnage : pseudo, « Connecté », « hôte · toi » → " + tA.info);
    const mA = await attendre(async () => { const d = await db(); const m = d.bac_membres.find(x => x.salon === CODE && x.pseudo === "Alice"); return m && m.avatar ? m : null; });
    ok(mA && choix(mA.avatar) === choix(avA), "la base a reçu les 11 choix du personnage d'Alice");
    ok(mA && Object.keys(mA.avatar).length === 11 && !("choisi" in mA.avatar) && !("v" in mA.avatar), "et rien d'autre (11 clés, pas de pseudo ni de réglage interne)");
    await pa.waitForTimeout(6000); // deux actualisations du salon plus tard
    ok((await db()).compteurs.perso_avatar === 1, "un seul envoi : le personnage n'est pas renvoyé à chaque actualisation");

    console.log("2. Bob rejoint avec le code : chacun voit le personnage, le pseudo et la présence de l'autre");
    const { page: pb } = await nouveau();
    const avB = await habiller(pb, B, { espece: "humain", tuile: "caramel", coiffure: "longs", cheveux: "bleu", yeux: "grands", costume: "heros", fond: "ciel" });
    await pb.click('#nav-bas [data-ecran="amis"]'); await pb.waitForSelector("#rejoindre-form");
    await pb.fill("#rejoindre-code", CODE); await pb.click("#rejoindre-form button[type=submit]"); await pb.fill("#rejoindre-pseudo", "Bob"); await pb.click("#rejoindre-form button[type=submit]"); await pb.waitForSelector("#bac-code");
    const attenduB = await dessinDe(pa, avB, 56), attenduA = await dessinDe(pb, avA, 56);
    const tB = await attendre(async () => { const t = await tuile(pa, "Bob"); return t && t.dessin && sansId(t.dessin) === attenduB ? t : null; });
    ok(!!tB, "Alice voit le personnage de Bob (" + choix(avB) + ")");
    ok(tB && tB.nom === "Bob" && tB.info === "Connecté" && !tB.absent, "avec son pseudo et « Connecté »");
    const tAb = await attendre(async () => { const t = await tuile(pb, "Alice"); return t && t.dessin && sansId(t.dessin) === attenduA ? t : null; });
    ok(!!tAb && tAb.info === "Connecté hôte", "Bob voit le personnage d'Alice, « Connecté », « hôte »");
    const tBb = await tuile(pb, "Bob");
    ok(tBb && sansId(tBb.dessin) === await dessinDe(pb, avB, 56) && tBb.info === "Connecté toi", "Bob se voit lui-même, « Connecté », « toi »");
    ok(attenduA !== attenduB, "les deux personnages sont bien différents");
    ok(await pa.locator("#ecran-bac .joueurs .joueur").count() === 2 && await pa.locator("#ecran-bac .joueur-etat").count() === 2, "deux joueurs, une pastille de présence chacun");
    const vert = await pa.evaluate(() => getComputedStyle(document.querySelector(".joueur:not(.absent) .joueur-etat")).backgroundColor);
    ok(vert === "rgb(54, 199, 106)", "pastille verte pour un joueur connecté");
    const etatB = await rpc("b_etat", { p_code: CODE, p_joueur: "quelquun-dautre" });
    ok(!JSON.stringify(etatB).includes((await db()).bac_membres[0].joueur), "l'identifiant des joueurs n'est toujours pas renvoyé aux autres");
    ok(await pa.evaluate(() => { const j = document.querySelector("#ecran-bac .joueurs").getBoundingClientRect(), m = document.querySelector("#bac-manche").getBoundingClientRect(); return j.bottom <= m.top && j.bottom < window.innerHeight; }), "dans le salon, les joueurs sont en haut de l'écran, avant le lancement de la manche");
    await pa.screenshot({ path: path.join(CAPT, "personnages_salon_iphone13.png") });

    console.log("3. Présence : Bob quitte le salon, Alice le voit « Absent » ; il revient, « Connecté »");
    await pb.click('#nav-bas [data-ecran="accueil"]'); await pb.waitForSelector("#ecran-accueil:not(.hidden)");
    const absent = await attendre(async () => { const t = await tuile(pa, "Bob"); return t && t.absent ? t : null; }, 20000);
    ok(!!absent && absent.info === "Absent", "après une douzaine de secondes, Bob est « Absent »");
    const gris = await pa.evaluate(() => { const li = document.querySelector(".joueur.absent"); return li ? { pastille: getComputedStyle(li.querySelector(".joueur-etat")).backgroundColor, opacite: getComputedStyle(li.querySelector(".joueur-av > :first-child")).opacity } : null; });
    ok(gris && gris.pastille === "rgb(179, 170, 201)" && Number(gris.opacite) < 0.6, "pastille grise et personnage estompé (pas seulement une couleur : le mot « Absent » est écrit)");
    ok(absent && sansId(absent.dessin) === attenduB, "son personnage reste affiché");
    await pa.screenshot({ path: path.join(CAPT, "personnages_absent_iphone13.png") });
    await pb.click('#nav-bas [data-ecran="amis"]'); await pb.waitForSelector("#amis-parties"); await pb.click(`#amis-parties [data-partie="bac"][data-code="${CODE}"]`); await pb.waitForSelector("#bac-code");
    const revenu = await attendre(async () => { const t = await tuile(pa, "Bob"); return t && !t.absent ? t : null; });
    ok(!!revenu && revenu.info === "Connecté", "Bob rouvre le salon : « Connecté » de nouveau");

    console.log("4. Bob change de personnage dans l'éditeur : Alice voit le nouveau");
    const envoisAvant = (await db()).compteurs.perso_avatar;
    await pb.click("#btn-profil"); await pb.waitForSelector("#btn-avatar-prog"); await pb.click("#btn-avatar-prog"); await pb.waitForSelector("#dlg-avatar[open]");
    await pb.click('.av-opt[data-partie="espece"][data-id="renard"]'); await pb.click("#av-enregistrer"); await pb.waitForSelector("#dlg-avatar:not([open])", { state: "attached" });
    const avB2 = Object.assign({}, avB, { espece: "renard" });
    await pb.click('#nav-bas [data-ecran="amis"]'); await pb.waitForSelector("#amis-parties"); await pb.click(`#amis-parties [data-partie="bac"][data-code="${CODE}"]`); await pb.waitForSelector("#bac-code");
    const attenduB2 = await dessinDe(pa, avB2, 56);
    ok(attenduB2 !== attenduB && !!await attendre(async () => { const t = await tuile(pa, "Bob"); return t && t.dessin && sansId(t.dessin) === attenduB2; }), "Alice voit Bob en renard, sans rien faire");
    const d4 = await db();
    ok(d4.bac_membres.find(x => x.pseudo === "Bob").avatar.espece === "renard" && d4.compteurs.perso_avatar === envoisAvant + 1, "un envoi de plus, pas davantage");

    console.log("5. Groupe du Défi : mêmes personnages, même présence");
    await pa.click('#nav-bas [data-ecran="amis"]'); await pa.waitForSelector("#amis-creer-btn");
    await pa.click("#amis-creer-btn"); await pa.click("#jeu-defi-groupe-btn"); await pa.waitForSelector("#form-groupe");
    await pa.fill("#champ-nom", "Les rapides"); await pa.click("#form-groupe button[type=submit]"); await pa.waitForSelector("#g-code");
    const CODEG = (await pa.locator("#g-code").innerText()).trim();
    await pb.click('#nav-bas [data-ecran="amis"]'); await pb.waitForSelector("#rejoindre-form");
    await pb.fill("#rejoindre-code", CODEG); await pb.click("#rejoindre-form button[type=submit]"); await pb.waitForSelector("#g-code");
    const gB = await attendre(async () => { const t = await tuile(pa, "Bob"); return t && t.dessin && sansId(t.dessin) === attenduB2 ? t : null; });
    ok(!!gB && gB.info === "Connecté", "groupe : Alice voit Bob (renard), « Connecté »");
    const gA = await attendre(async () => { const t = await tuile(pb, "Alice"); return t && t.dessin && sansId(t.dessin) === attenduA ? t : null; });
    ok(!!gA && gA.info === "Connecté hôte", "groupe : Bob voit Alice (chat pirate), « Connecté », « hôte »");
    const d5 = await db();
    ok(d5.membres.filter(x => x.groupe === CODEG).every(x => x.avatar && Object.keys(x.avatar).length === 11), "la base garde le personnage des deux membres du groupe");
    ok(/« Connecté » : dans le groupe en ce moment/.test(await pa.locator("#ecran-defi").innerText()), "une phrase dit ce que veut dire « Connecté » : dans le groupe en ce moment");
    await pa.screenshot({ path: path.join(CAPT, "personnages_groupe_iphone13.png") });

    console.log("6. Invitation : avant de rejoindre, on voit déjà qui est dans le salon");
    const { page: pc } = await nouveau();
    const avC = await habiller(pc, C, { espece: "robot", fond: "menthe" });
    await pc.goto(`${BASE}/?p=${C}&bac=${CODE}`); await pc.waitForSelector("#bac-form-rejoindre");
    const invit = await attendre(async () => { const t = await tuile(pc, "Alice"); return t && t.dessin ? t : null; });
    ok(!!invit && sansId(invit.dessin) === await dessinDe(pc, avA, 56) && await pc.locator("#ecran-bac .joueurs .joueur").count() === 2, "« Déjà dans le salon » : Alice et Bob avec leur personnage");
    ok((await db()).bac_membres.filter(x => x.salon === CODE).length === 2, "regarder l'invitation n'inscrit pas dans le salon");

    console.log("7. Un invité non participant (sans personnage) : il voit les autres, on voit son initiale");
    const { page: pv } = await nouveau();
    await pv.goto(`${BASE}/?bac=${CODE}`); await pv.waitForSelector("#bac-form-rejoindre");
    const envois7 = (await db()).compteurs.perso_avatar;
    await pv.fill("#bac-form-rejoindre input", "Zoé"); await pv.click("#bac-form-rejoindre button[type=submit]"); await pv.waitForSelector("#bac-code");
    const vA = await attendre(async () => { const t = await tuile(pv, "Alice"); return t && t.dessin ? t : null; });
    ok(!!vA && sansId(vA.dessin) === await dessinDe(pv, avA, 56), "l'invitée voit le personnage d'Alice");
    const tZ = await attendre(async () => tuile(pc, "Zoé"));
    ok(tZ && tZ.dessin === null && tZ.initiale === "Z" && tZ.info === "Connecté", "les autres voient l'invitée avec l'initiale « Z » sur une pastille, « Connecté »");
    await pv.waitForTimeout(3000);
    ok((await db()).compteurs.perso_avatar === envois7, "l'invitée n'envoie aucun personnage");

    console.log("8. Nettoyage côté base : seuls les choix du catalogue sont gardés");
    const idB = (await db()).bac_membres.find(x => x.pseudo === "Bob").joueur;
    const r1 = await rpc("perso_avatar", { p_joueur: idB, p_avatar: { espece: "chat", tuile: "<img src=x onerror=alert(1)>", fond: "A B", pseudo: "Texte libre", coiffure: { x: 1 }, yeux: "x".repeat(25), bouche: null } });
    const stocke = (await db()).bac_membres.find(x => x.pseudo === "Bob").avatar;
    ok(r1.ok && JSON.stringify(stocke) === '{"espece":"chat"}', "balise, majuscules, texte libre, objet, valeur trop longue : écartés ; reste " + JSON.stringify(stocke));
    const refus = [await rpc("perso_avatar", { p_joueur: idB, p_avatar: ["chat"] }), await rpc("perso_avatar", { p_joueur: idB, p_avatar: "chat" }), await rpc("perso_avatar", { p_joueur: idB, p_avatar: { x: "y" } }), await rpc("perso_avatar", { p_joueur: idB, p_avatar: { espece: "chat", x: "a".repeat(2000) } })];
    ok(refus.every(r => r.ok === false && r.raison === "avatar"), "liste, texte, aucune clé connue, description trop longue : refusés");
    ok((await rpc("perso_avatar", { p_joueur: "abc", p_avatar: { espece: "chat" } })).raison === "joueur" && (await rpc("perso_avatar", { p_joueur: "inconnu-123456", p_avatar: { espece: "chat" } })).salons === 0, "identifiant trop court refusé ; identifiant inconnu : aucune ligne touchée");
    // Bob a toujours le groupe ouvert et la base n'a plus son vrai personnage. Son navigateur ne renvoie pas le même
    // personnage au même groupe avant une minute (garde-fou contre un envoi en boucle) ; il le remet à la prochaine ouverture.
    const envois8 = (await db()).compteurs.perso_avatar;
    await pb.waitForTimeout(6000);
    ok((await db()).compteurs.perso_avatar === envois8, "pas d'envoi en boucle : le même personnage n'est pas renvoyé au même groupe dans la minute");
    await pb.goto(`${BASE}/?p=${B}&groupe=${CODEG}`); await pb.waitForSelector("#g-code");
    const remis = await attendre(async () => { const m = (await db()).membres.find(x => x.groupe === CODEG && x.pseudo === "Bob"); return m && m.avatar && m.avatar.espece === "renard"; }, 10000);
    ok(!!remis, "à la prochaine ouverture du groupe, le navigateur de Bob remet son vrai personnage dans la base");

    console.log("9. Valeur inattendue venue de la base : rien d'autre qu'un personnage du catalogue n'est dessiné");
    await pa.route("**/rest/v1/rpc/b_etat", async route => {
      const rep = await route.fetch(); const j = await rep.json();
      (j.membres || []).forEach(m => { if (m.pseudo === "Bob") m.avatar = { espece: "\"><img src=x onerror=\"window.__piege=1\">", tuile: 42, fond: "</svg><script>window.__piege=1</script>", coiffure: ["x"] }; if (m.pseudo === "Zoé") m.avatar = "<b>texte</b>"; });
      await route.fulfill({ response: rep, json: j });
    });
    await pa.click('#nav-bas [data-ecran="amis"]'); await pa.waitForSelector("#amis-parties"); await pa.click(`#amis-parties [data-partie="bac"][data-code="${CODE}"]`); await pa.waitForSelector("#ecran-bac .joueurs .joueur");
    const t9 = await tuile(pa, "Bob"), defaut = await dessinDe(pa, {}, 56);
    ok(t9 && sansId(t9.dessin) === defaut, "choix inconnus → personnage par défaut du catalogue");
    ok(await pa.locator("#ecran-bac img, #ecran-bac script").count() === 0 && !await pa.evaluate(() => window.__piege), "aucune balise injectée, aucun code exécuté");
    ok((await tuile(pa, "Zoé")).initiale === "Z", "un personnage qui n'est pas un objet → initiale du pseudo");
    await pa.unroute("**/rest/v1/rpc/b_etat");

    console.log("10. iPhone SE, salon complet (6 joueurs, pseudos de 16 caractères)");
    const s6 = await rpc("b_creer", { p_joueur: "joueur-se-000001", p_pseudo: "Maximilien-Alexa", p_nom: "Grand salon" });
    await rpc("perso_avatar", { p_joueur: "joueur-se-000001", p_avatar: { espece: "ours", costume: "magicien" } });
    for (let i = 2; i <= 6; i++) { const j = "joueur-se-00000" + i; await rpc("b_rejoindre", { p_code: s6.code, p_joueur: j, p_pseudo: ["", "", "Élisabeth-Marie1", "WWWWWWWWWWWWWWWW", "Léo", "Anne-Charlotte12", "Ça"][i] }); if (i % 2) await rpc("perso_avatar", { p_joueur: j, p_avatar: { espece: ["chat", "robot", "renard"][i % 3], chapeau: "tricorne" } }); }
    const { page: ps } = await nouveau(devices["iPhone SE"]);
    await ps.goto(`${BASE}/?p=${C}&bac=${s6.code}`); await ps.waitForSelector(".joueurs .joueur");
    ok(await ps.locator("#ecran-bac .joueurs .joueur").count() === 6 && await sansDebord(ps), "6 joueurs affichés, pas de débordement horizontal (320 px)");
    // Les cases arrivent en s'agrandissant (jusqu'à 104 %) : on mesure une fois l'animation finie.
    await ps.waitForFunction(() => [...document.querySelectorAll(".joueurs .joueur")].every(x => x.getAnimations().every(n => n.playState === "finished")));
    const g6 = await ps.evaluate(() => { const li = [...document.querySelectorAll(".joueurs .joueur")], ul = document.querySelector(".joueurs").getBoundingClientRect();
      return { hauts: li.map(x => x.getBoundingClientRect().top), lignes: new Set(li.map(x => Math.round(x.getBoundingClientRect().top))).size, dedans: li.every(x => { const r = x.getBoundingClientRect(), n = x.querySelector(".joueur-nom").getBoundingClientRect(); return r.left >= ul.left - 1 && r.right <= ul.right + 1 && n.left >= r.left - 1 && n.right <= r.right + 1; }) }; });
    if (g6.lignes !== 2 || !g6.dedans) console.log("       mesuré : " + JSON.stringify(g6));
    ok(g6.lignes === 2 && g6.dedans, "deux rangées de trois, chaque pseudo reste dans sa case (coupé par « … » s'il est trop long)");
    ok(await ps.locator("#ecran-bac .joueurs .avatar-svg").count() === 3 && await ps.locator("#ecran-bac .joueurs .av-initiale").count() === 3, "3 personnages et 3 initiales (joueurs sans personnage)");
    await ps.waitForTimeout(700); await ps.screenshot({ path: path.join(CAPT, "personnages_salon_complet_se.png") });

    console.log("11. Base sans la colonne « avatar » (avant le fichier SQL) : le jeu marche comme avant");
    await fetch(BASE + "/__test/base_sans_avatar?oui=1");
    const envois11 = (await db()).compteurs.perso_avatar;
    await pc.goto(`${BASE}/?p=${C}&bac=${CODE}`); await pc.waitForSelector("#bac-form-rejoindre");
    await pc.fill("#bac-form-rejoindre input", "Chloé"); await pc.click("#bac-form-rejoindre button[type=submit]"); await pc.waitForSelector("#bac-code");
    await pc.waitForTimeout(6000);
    const tC = await tuile(pc, "Chloé"), tAc = await tuile(pc, "Alice");
    ok(tC && sansId(tC.dessin) === await dessinDe(pc, avC, 56) && tC.info === "Connecté toi", "Chloé rejoint le salon et se voit avec son personnage");
    ok(tAc && tAc.dessin === null && tAc.initiale === "A", "les autres joueurs : initiale du pseudo, en attendant");
    ok((await db()).compteurs.perso_avatar === envois11, "aucun appel à perso_avatar tant que la base n'a pas la colonne");
    await fetch(BASE + "/__test/base_sans_avatar?oui=0");
    const apres = await attendre(async () => { const m = (await db()).bac_membres.find(x => x.salon === CODE && x.pseudo === "Chloé"); return m && m.avatar && m.avatar.espece === "robot"; }, 10000);
    ok(!!apres, "dès que la base a la colonne, le personnage de Chloé part tout seul");

    console.log("12. Interrupteur avatar: \"aucun\" : pas de personnage, initiales pour tout le monde, rien d'envoyé");
    const off = await nouveau();
    await off.page.route("**/config.js", r => r.fulfill({ contentType: "application/javascript", body: `window.QUOTIDIEN_CONFIG={supabaseUrl:"${BASE}",supabaseKey:"test",avatar:"aucun"};` }));
    const envois12 = (await db()).compteurs.perso_avatar;
    await off.page.goto(`${BASE}/?p=${C}&bac=${CODE}`); await off.page.waitForSelector(".joueurs .joueur");
    await off.page.waitForTimeout(3000);
    ok(await off.page.locator("#ecran-bac .joueurs .avatar-svg").count() === 0 && await off.page.locator("#ecran-bac .joueurs .av-initiale").count() === await off.page.locator("#ecran-bac .joueurs .joueur").count(), "liste des joueurs : initiales seulement, présence toujours affichée");
    ok((await db()).compteurs.perso_avatar === envois12, "aucun personnage envoyé");

    ok(erreurs.length === 0, "aucune erreur JavaScript ni requête en échec " + erreurs.join(" | "));
  } catch (e) { console.log("  ÉCHEC scénario interrompu : " + (e && e.stack || e)); echecs++; }
  await browser.close(); srv.kill();
  console.log(echecs ? `\nPersonnages des joueurs : ${echecs} échec(s).` : "\nPersonnages des joueurs : tous les tests passent.");
  process.exit(echecs ? 1 : 0);
})();
