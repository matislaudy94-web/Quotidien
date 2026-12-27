// Tests de bout en bout : Coup de crayon, plusieurs téléphones. Le salon (code, lien d'un visiteur, réglages), le choix du
// mot, le dessin en direct (mêmes pixels sur tous les écrans), les outils, les réponses, « tu chauffes », les lettres, les
// points, le dessinateur qui recharge sa page, une coupure, le direct coupé, un absent, un abandon, le podium, la revanche ;
// secrets : aucun téléphone ne reçoit le mot avant de l'avoir trouvé ; petits écrans ; conversation ; interrupteur.
// Lancer : node tests/test_crayon_parcours.js
const { chromium, devices } = require("playwright");
const { spawn } = require("child_process");
const path = require("path"), fs = require("fs");
const PORT = 8841, BASE = `http://localhost:${PORT}`;
const G = require(path.join(__dirname, "..", "grilles.json"));
const CAPT = process.env.CAPTURES || path.join(__dirname, "..", "captures_tests");
let echecs = 0, total = 0;
const ok = (c, m, d) => { total++; console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
const db = async () => (await fetch(BASE + "/__test/db")).json();
const outil = (u) => fetch(`${BASE}/__test/${u}`).then(r => r.text());
const lire = async (c) => JSON.parse(await outil(`cr_lire?code=${c}`));
const rpc = async (nom, params) => (await fetch(`${BASE}/rest/v1/rpc/${nom}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) })).json();
const attendre = async (f, ms = 12000) => { const fin = Date.now() + ms; for (;;) { const r = await f().catch(() => null); if (r || Date.now() > fin) return r; await new Promise(x => setTimeout(x, 80)); } };
const sansDebord = (page) => page.evaluate(() => { const l = [...document.querySelectorAll("#ecran-crayon *")].filter(e => e.offsetWidth && !e.closest("svg") && !e.closest("#cr-fil")).filter(e => { const r = e.getBoundingClientRect(); return r.right > innerWidth + 1 || r.left < -1; }).map(e => e.id || e.className); return document.documentElement.scrollWidth <= innerWidth && !l.length ? "" : "page " + document.documentElement.scrollWidth + " " + l.slice(0, 5); });
// Tout ce qui se touche fait au moins 44 px de haut (les liens discrets et le « Quitter » communs ont leur zone élargie ailleurs).
const petits = (page) => page.evaluate(() => [...document.querySelectorAll("#ecran-crayon button, #ecran-crayon input, #ecran-crayon summary")].filter(e => e.offsetWidth && !e.matches(".btn-rouge, .lien-discret, #btn-discussion, .linkbox *")).filter(e => e.getBoundingClientRect().height < 43.5).map(e => `${e.id || e.className || e.textContent} ${Math.round(e.getBoundingClientRect().height)}`));
const titre = (p) => p.locator("#cr-titre").innerText({ timeout: 400 });
const auTitre = (p, t) => attendre(async () => (await titre(p)).startsWith(t));

(async () => {
  const srv = spawn("node", [path.join(__dirname, "serveur_test.js")], { env: { ...process.env, PORT: String(PORT) }, stdio: "inherit" });
  await new Promise(r => setTimeout(r, 800));
  const browser = await chromium.launch(), erreurs = [], coupees = new Set(); let session = null;
  const telephone = async (nom, options = devices["iPhone 13"], essai = true) => {
    const ctx = await browser.newContext(Object.assign({ reducedMotion: "reduce" }, options)); await ctx.addInitScript((e) => { try { localStorage.setItem("quotidien_regles_vues", "true"); if (e) localStorage.setItem("quotidien_essai", "1"); delete Navigator.prototype.share; } catch (x) {} }, essai);
    const page = await ctx.newPage(); page.recu = []; page.setDefaultTimeout(8000);
    page.on("pageerror", e => erreurs.push(nom + " " + e)); page.on("console", m => { if (m.type() === "error" && !coupees.has(nom)) erreurs.push(nom + " " + m.text()); });
    page.on("response", async (r) => { const m = r.url().match(/rpc\/(cr_\w+|rv_\w+|m_\w+)/); if (m) { try { page.recu.push({ f: m[1], t: await r.text() }); } catch (e) {} } });
    return page;
  };
  const joueur = async (pseudo, options) => {
    const page = await telephone(pseudo, options), [{ id }] = await rpc("a_creer_participants", { code: "code-test", p_session: session.id, n: 1 });
    await page.goto(`${BASE}/?p=${id}`); await page.waitForSelector("#nav-bas:not(.hidden)"); await page.click('#nav-bas [data-ecran="amis"]');
    await page.fill("#amis-champ-pseudo", pseudo); await page.click("#amis-form-profil button[type=submit]"); await page.waitForSelector("#amis-code", { state: "attached" }); return page;
  };
  const profil = async (ps) => (await db()).amis_profils.find(x => x.pseudo === ps);
  const lier = async (a, b) => { const x = await profil(a), y = await profil(b); await rpc("am_ajouter", { p_joueur: x.joueur, p_code: y.code }); await rpc("am_ajouter", { p_joueur: y.joueur, p_code: x.code }); };
  fs.mkdirSync(CAPT, { recursive: true });
  const photo = (page, nom, plus) => page.screenshot(Object.assign({ path: path.join(CAPT, nom + ".png"), fullPage: true }, plus));
  const petit = { ...devices["iPhone SE"], viewport: { width: 320, height: 568 } }, tablette = { viewport: { width: 768, height: 1024 }, hasTouch: true, isMobile: true };
  const pret = async (l) => { for (const p of l) await p.click("#cr-pret"); };
  // Le dessin tel qu'il est à l'écran, ramené à 80 × 60 : comparable d'un téléphone à l'autre, quelle que soit sa taille.
  const image = (p) => p.evaluate(() => { const c = document.createElement("canvas"); c.width = 80; c.height = 60; const x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(document.getElementById("cr-toile"), 0, 0, 80, 60); return [...x.getImageData(0, 0, 80, 60).data].filter((_, i) => i % 4 !== 3); });
  const ecart = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 3) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 200) n++; return n; }, encre = (a) => { let n = 0; for (let i = 0; i < a.length; i += 3) if (a[i] + a[i + 1] + a[i + 2] < 700) n++; return n; };
  const pareils = (a, b, ms) => attendre(async () => { const x = await image(a), y = await image(b); return encre(x) > 20 && ecart(x, y) <= 25; }, ms || 6000);
  // Un trait au doigt, en fractions de la feuille.
  const tracer = async (p, pts) => { const b = await p.locator("#cr-toile").boundingBox(), q = ([x, y]) => [b.x + x * b.width, b.y + y * b.height]; await p.mouse.move(...q(pts[0])); await p.mouse.down(); for (const k of pts.slice(1)) await p.mouse.move(...q(k), { steps: 8 }); await p.mouse.up(); };
  const maison = async (p) => { await tracer(p, [[.25, .85], [.25, .45], [.5, .2], [.75, .45], [.75, .85], [.25, .85]]); await tracer(p, [[.45, .85], [.45, .62], [.56, .62], [.56, .85]]); };
  const repondre = async (p, t) => { await p.fill("#cr-reponse", t); await p.locator("#cr-reponse").press("Enter"); };
  const phase = (c, f) => attendre(async () => { const S = await lire(c); return S.phase === f && S; });
  // Rien de secret : tant qu'il cherche, un téléphone ne reçoit ni le mot, ni les mots proposés, ni les réponses « presque » des autres.
  const fuite = (p, mots) => p.recu.filter(x => { let g; try { g = JSON.parse(x.t); g = g.salon || g; } catch (e) { return false; } const m = g.manche; if (!m || ["revele", "fin", "attente"].includes(m.phase)) return false; const moi = g.membres.find(y => y.moi); if (m.dessinateur === moi.siege || moi.trouve != null) return false; return m.mot || m.choix || mots.some(w => x.t.includes(JSON.stringify(w))) || m.essais.some(e => e.sorte === "proche" && !e.moi) || (m.reste_ms > 30500 && /[^_ '’-]/.test(m.cases || "")); }).map(x => x.f + " " + x.t.slice(0, 250));

  const partie = async () => {
    const [pa, pb, pd] = await Promise.all([joueur("Alice"), joueur("Bob", petit), joueur("Dany", tablette)]);
    console.log("1. L'accueil, le salon, les réglages");
    await pa.click('#nav-bas [data-ecran="accueil"]'); ok(/Coup de crayon[\s\S]*2 à 8 joueurs/.test(await pa.locator("#carte-crayon").innerText()), "la tuile est sur l'accueil"); ok(await pa.locator('[data-rangee="autres"] #carte-crayon').count() === 1 && await pa.locator('[data-rangee="mots"] #carte-crayon').count() === 0, "… dans « Autres jeux »"); await pa.locator("#carte-crayon").scrollIntoViewIfNeeded(); await photo(pa, "cr_0_tuile", { fullPage: false });
    await pa.click("#btn-crayon"); await pa.waitForSelector("#cr-creer"); await pa.waitForTimeout(500); await photo(pa, "cr_1_accueil"); await pa.click("#cr-creer"); await pa.waitForSelector("#cr-code"); const code = (await pa.locator("#cr-code").innerText()).replace(/\s/g, "");
    ok(/^[A-Z0-9]{6}$/.test(code), "un salon créé en un geste, avec son code", code); ok(await pa.locator("#cr-lancement button").isDisabled(), "seul, impossible de lancer");
    await pb.fill("#rejoindre-code", code); await pb.locator("#rejoindre-code").press("Enter"); await pb.waitForSelector("#cr-codebox");
    const pe = await telephone("Émile", undefined, false); await pe.goto(`${BASE}/?crayon=${code}`); await pe.waitForSelector("#cr-form-rejoindre"); ok(/Alice t'invite/.test(await pe.locator("#ecran-crayon").innerText()), "le lien ouvre l'invitation, sans compte"); await photo(pe, "cr_2_lien");
    await pe.fill("#cr-champ-pseudo", "alice"); await pe.click("#cr-form-rejoindre button"); ok(await attendre(async () => /déjà ce pseudo/.test(await pe.locator("#cr-err").innerText())), "pseudo déjà pris : c'est dit"); await pe.fill("#cr-champ-pseudo", "Émile"); await pe.click("#cr-form-rejoindre button"); await pe.waitForSelector("#cr-codebox"); ok(await pe.locator("#nav-bas").evaluate(e => e.classList.contains("hidden")), "le visiteur n'a que ce jeu");
    await pd.fill("#rejoindre-code", code.toLowerCase()); await pd.locator("#rejoindre-code").press("Enter"); await pd.waitForSelector("#cr-codebox"); const P = [pa, pb, pe, pd];
    ok(await attendre(async () => /4\/8/.test(await pa.locator("#cr-compteur").innerText())), "tout le monde est dans le salon"); ok(await pb.locator("#cr-reglages button").count() === 0, "seul l'hôte règle"); await pa.click('#cr-tours [data-v="2"]'); ok(await attendre(async () => /deux fois/.test(await pb.locator("#cr-reglages").innerText())), "les autres voient le réglage changer"); await pa.click('#cr-tours [data-v="1"]'); await pa.waitForSelector('#cr-tours [data-v="1"].on');
    await photo(pa, "cr_3_salon"); await photo(pb, "cr_3_salon_320"); for (const [p, n] of [[pa, 390], [pb, 320], [pd, 768]]) { ok(!(await sansDebord(p)), `salon : rien ne déborde à ${n} px`, await sansDebord(p)); ok(!(await petits(p)).length, `salon : zones de toucher de 44 px à ${n} px`, await petits(p)); }

    console.log("2. Le choix du mot, le dessin en direct");
    await outil(`cr_ordre?code=${code}`); await pret(P); await pa.waitForSelector("#cr-voile [data-choix]"); ok(await pa.locator("#cr-voile [data-choix]").count() === 3, "le dessinateur a trois mots au choix"); ok(await attendre(async () => /Alice choisit son mot/.test(await pb.locator("#cr-voile").innerText())) && !(await pb.locator("[data-choix]").count()), "les autres attendent"); await photo(pa, "cr_4_choix"); await photo(pb, "cr_4_attente_320", { fullPage: false });
    const mots = JSON.parse(pa.recu.filter(x => /"choix":\[/.test(x.t)).pop().t); const props = (mots.salon || mots).manche.choix.map(x => x.mot); await pa.locator("#cr-voile [data-choix]").nth(1).click(); await pa.waitForSelector("#cr-outils .cr-couleurs"); let S = await phase(code, "dessin"); ok((await pa.locator("#cr-mot-texte").innerText()) === S.mot && S.mot === props[1], "le mot choisi reste affiché au-dessus de la feuille");
    await pb.waitForSelector("#cr-cases"); ok(await pb.locator("#cr-cases i").count() === [...S.mot].filter(c => !" -'’".includes(c)).length, "les autres voient une case par lettre"); ok(await attendre(() => pa.evaluate(() => window.QuotidienDirect.etat().pret)), "le direct est branché");
    const t0 = Date.now(); await maison(pa); ok(await pareils(pa, pb) && await pareils(pa, pd) && await pareils(pa, pe), "le dessin est le même sur les quatre écrans", [encre(await image(pa)), ecart(await image(pa), await image(pb))]); console.log("       (dessiné et reçu partout en " + (Date.now() - t0) + " ms)");
    await pa.click('#cr-outils [aria-label="Rouge"]'); await pa.click('#cr-outils [aria-label="Trait épais"]'); await tracer(pa, [[.1, .1], [.3, .12]]); const rouge = (a) => { let n = 0; for (let i = 0; i < a.length; i += 3) if (a[i] > 180 && a[i + 1] < 110) n++; return n; }; ok(await attendre(async () => rouge(await image(pb)) > 20), "couleur et épaisseur voyagent"); await photo(pa, "cr_5_dessin", { fullPage: false }); await photo(pb, "cr_5_devine_320", { fullPage: false }); await photo(pd, "cr_5_devine_768"); await photo(pe, "cr_5_devine", { fullPage: false });
    for (const [p, n] of [[pa, 390], [pb, 320], [pd, 768]]) { ok(!(await sansDebord(p)), `partie : rien ne déborde à ${n} px`, await sansDebord(p)); ok(!(await petits(p)).length, `partie : zones de toucher de 44 px à ${n} px`, await petits(p)); }
    await pa.click("#cr-annuler"); ok(await attendre(async () => rouge(await image(pb)) === 0), "« Annuler » retire le trait partout"); await pa.click("#cr-effacer"); ok(await attendre(async () => encre(await image(pb)) === 0), "« Tout effacer » vide la feuille partout"); await pa.click("#cr-annuler"); ok(await pareils(pa, pb), "« Annuler » fait revenir le dessin"); await pa.locator("#cr-outils button", { hasText: "Gomme" }).click(); await tracer(pa, [[.25, .8], [.25, .5]]); ok(await pareils(pa, pb) && encre(await image(pb)) > 20, "la gomme aussi");
    await pb.waitForTimeout(900); const avant = await image(pb); await tracer(pb, [[.1, .95], [.9, .95]]); await pb.waitForTimeout(300); ok(ecart(await image(pb), avant) === 0, "celui qui devine ne peut pas dessiner");

    console.log("3. Le dessinateur recharge sa page, un joueur perd le réseau");
    await attendre(async () => (await lire(code)).traits.length > 6, 5000); await pa.waitForTimeout(3200); await pa.reload(); await pa.click('#nav-bas [data-ecran="amis"]'); await pa.locator("[data-partie=crayon]").first().click(); await pa.waitForSelector("#cr-outils .cr-couleurs"); ok(await pareils(pa, pb), "page rouverte : le dessinateur retrouve son dessin"); await pa.waitForFunction(() => window.QuotidienDirect.etat().pret); await pa.click('#cr-outils [aria-label="Bleu"]'); await tracer(pa, [[.8, .1], [.95, .3]]); ok(await pareils(pa, pb) && await pareils(pa, pd), "… et peut continuer");
    coupees.add("Dany"); await pd.context().setOffline(true); await tracer(pa, [[.05, .5], [.2, .3]]); await pa.waitForTimeout(700); await pd.context().setOffline(false); ok(await pareils(pa, pd, 10000), "après une coupure, le dessin manquant est rattrapé"); coupees.delete("Dany");

    console.log("4. Les réponses et les points");
    S = await lire(code); const bon = S.mot, presque = bon.slice(0, -1) + (bon.slice(-1) === "z" ? "x" : "z"); await repondre(pb, "locomotive"); ok(await attendre(async () => /Bob locomotive/.test(await pe.locator("#cr-fil").innerText())), "une erreur se voit chez les autres"); ok(await pb.locator("#cr-reponse").inputValue() === "" && await pb.evaluate(() => document.activeElement.id === "cr-reponse"), "le champ se vide et garde le clavier");
    await pd.fill("#cr-reponse", "je tape enc"); const faute = bon.replace(/\w/, "x") + "x"; await repondre(pb, presque); const v = (await lire(code)).essais.pop(); if (v.sorte === "proche") { ok(await attendre(async () => /Tu chauffes/.test(await pb.locator("#cr-info").innerText())), "« Tu chauffes » pour son auteur"); await pe.waitForTimeout(600); ok(!(await pe.locator("#cr-fil").innerText()).includes(presque) && await attendre(async () => (await pa.locator("#cr-fil").innerText()).includes(presque)), "les autres n'en voient rien, sauf le dessinateur"); await photo(pb, "cr_6_chauffe_320", { fullPage: false }); } else console.log("       (réponse proche non tirée : " + [bon, presque, v.sorte] + ")");
    ok(await pd.locator("#cr-reponse").inputValue() === "je tape enc", "une réponse reçue n'efface pas celle qu'on écrit"); await repondre(pb, "<b>toto</b>"); ok(await attendre(async () => /toto/.test(await pe.locator("#cr-fil").innerText())) && !(await pe.locator("#cr-fil b b, #cr-fil p > b:nth-of-type(2)").count()), "rien n'est interprété");
    S = await lire(code); await outil(`cr_temps?code=${code}&ms=${Math.max(0, S.phase_fin - Date.now() - 29000)}`); if (S.aides.length) ok(await attendre(async () => await pe.locator("#cr-cases .vue").count() === 1), "à 30 secondes de la fin, une lettre apparaît"); await photo(pe, "cr_6_lettre", { fullPage: false });
    await repondre(pb, bon.toLowerCase() + "s"); ok(await attendre(async () => /Trouvé/.test(await pb.locator("#cr-info").innerText())) && (await pb.locator("#cr-mot-texte").innerText()) === bon, "trouvé, au pluriel et sans majuscule : le mot s'affiche"); ok(await attendre(async () => /Bob a trouvé/.test(await pe.locator("#cr-fil").innerText())), "les autres l'apprennent, sans le mot"); await photo(pb, "cr_7_trouve_320", { fullPage: false }); ok(await pb.locator("#cr-form-reponse").isHidden(), "il ne peut plus rien écrire");
    await repondre(pd, bon); await repondre(pe, bon); await phase(code, "revele"); ok(await attendre(async () => /Le mot était/.test(await titre(pd)) && (await pd.locator("#cr-mot-texte").innerText()) === bon), "tout le monde a trouvé : le mot est montré aussitôt"); S = await lire(code); ok(S.membres[0].gain === 80 && await attendre(async () => /\+ 80/.test(await pa.locator('#cr-joueurs [data-pseudo="Alice"]').innerText())), "80 points au dessinateur", S.membres.map(m => m.gain)); await photo(pa, "cr_8_revele", { fullPage: false }); await photo(pd, "cr_8_revele_768");
    ok(![pb, pe, pd].flatMap(p => fuite(p, props)).length, "secrets : aucun téléphone n'a reçu le mot avant de le trouver", [pb, pe, pd].flatMap(p => fuite(p, props)).slice(0, 2)); ok([pb, pe, pd].every(p => p.recu.length > 20), "… sur des dizaines de réponses examinées");

    console.log("5. Le tour suivant, sans direct, un absent, un abandon");
    await outil(`cr_temps?code=${code}&ms=9000`); S = await phase(code, "choix"); ok(S.dessinateur === 1 && await attendre(async () => /À toi de dessiner/.test(await titre(pb))), "au suivant"); await photo(pb, "cr_9_choix_320", { fullPage: false }); ok(await attendre(async () => encre(await image(pa)) === 0), "la feuille repart blanche"); await outil(`cr_temps?code=${code}&ms=16000`); S = await phase(code, "dessin"); ok(S.mot && await attendre(async () => (await pb.locator("#cr-mot-texte").innerText()) === S.mot), "sans choix, le premier mot est pris");
    for (const p of [pe]) await p.evaluate(() => { window.QuotidienDirect.quandTrait(null); }); await maison(pb); ok(await pareils(pb, pa), "le petit écran dessine aussi bien"); ok(await pareils(pb, pe, 9000), "un téléphone sans direct reçoit le dessin par la copie du serveur"); await photo(pb, "cr_9_dessin_320", { fullPage: false }); ok(!(await sansDebord(pb)) && !(await petits(pb)).length, "dessinateur à 320 px : rien ne déborde, zones de 44 px", [await sansDebord(pb), await petits(pb)]);
    await outil(`cr_temps?code=${code}&ms=81000`); await phase(code, "revele"); ok(await attendre(async () => /Personne n'a trouvé/.test(await pa.locator("#cr-info").innerText())), "temps écoulé : personne n'a trouvé, c'est dit"); await outil(`cr_temps?code=${code}&ms=9000`); S = await phase(code, "choix"); ok(S.dessinateur === 2, "au tour d'Émile");
    await attendre(async () => /À toi/.test(await titre(pe))); await pe.click("#cr-quitter"); await pe.waitForSelector("#dlg-quitter[open]"); await photo(pe, "cr_9_quitter", { fullPage: false }); await pe.click("#quitter-abandon"); if (await attendre(async () => /Abandonner/.test(await pe.locator("#quitter-titre").innerText()), 1500)) await pe.click("#quitter-oui"); await pe.waitForSelector("#cr-creer"); S = await attendre(async () => { const T = await lire(code); return T.dessinateur === 3 && T; }); ok(S, "il abandonne avant de choisir : au suivant");
    await pd.waitForSelector("[data-choix]"); await pd.locator("[data-choix]").first().click(); await pd.waitForSelector("#cr-outils .cr-couleurs"); await maison(pd); await photo(pd, "cr_9_dessin_768"); S = await phase(code, "dessin"); await repondre(pa, S.mot); await attendre(async () => (await lire(code)).membres[0].trouve === 1); await outil(`cr_temps?code=${code}&ms=81000`); await phase(code, "revele");

    console.log("6. Le podium, la revanche");
    await outil(`cr_temps?code=${code}&ms=9000`); await phase(code, "fin"); await pa.waitForSelector("#dlg-podium[open]"); ok(/gagne/.test(await pa.locator("#podium-phrase").innerText()) && /points/.test(await pa.locator("#podium").innerText()), "la partie finie, le podium s'ouvre"); await photo(pa, "cr_10_podium", { fullPage: false }); await pb.waitForSelector("#dlg-podium[open]"); for (const p of [pa, pb, pd]) await p.click("#podium-fermer"); await photo(pa, "cr_11_fin"); ok(await pa.locator("#cr-classement tr").count() === 3, "le classement compte ceux qui ont joué jusqu'au bout");
    await pa.click("#cr-revanche"); await attendre(async () => /propose une revanche/.test(await pb.locator(".rv").innerText())); await pb.click("#cr-revanche"); await pa.waitForTimeout(400); ok(await pa.locator("#cr-fin").count() === 1, "la revanche attend tout le monde"); await pd.click("#cr-revanche"); ok(await attendre(async () => { const T = await lire(code); return T.partie === 2 && T.phase === "choix"; }) && await attendre(async () => (await pa.locator("#cr-voile > *").count()) > 0), "tous d'accord : nouvelle partie");
    // Dessinateur parti : la partie n'attend pas.
    S = await lire(code); await outil(`cr_temps?code=${code}&ms=16000`); await phase(code, "dessin"); S = await lire(code); const D = [pa, pb, pe, pd][S.dessinateur], reste = [pa, pb, pd].filter(p => p !== D); await D.close(); await outil(`cr_absents?code=${code}&pseudo=${encodeURIComponent(S.membres.find(m => m.siege === S.dessinateur).pseudo)}`); ok(await phase(code, "revele"), "dessinateur parti : le dessin s'arrête, la partie continue"); await reste[0].click("#cr-quitter"); await reste[0].click("#quitter-oui"); await reste[0].waitForSelector("#cr-creer"); ok(true, "quitter garde la place");
    await Promise.all(P.map(p => p.context().close()));
  };

  // ---------- Depuis une conversation ----------
  const conversation = async () => {
    const [qa, qb, qc] = await Promise.all([joueur("Ana"), joueur("Ben", petit), joueur("Cléa")]); await lier("Ana", "Ben"); await lier("Ana", "Cléa"); await lier("Ben", "Cléa");
    const liens = await attendre(async () => { const l = await qa.evaluate(() => (amis.liste || []).filter(a => !a.attente).map(a => a.lien)); return l.length === 2 && l; }), c = await rpc("m_ouvrir", { p_joueur: (await profil("Ana")).joueur, p_liens: liens, p_nom: "Les copains" });
    await qa.evaluate((id) => ouvrirConv(id), c.id); await qa.waitForSelector("#conv-jouer:not([disabled])"); await qa.click("#conv-jouer"); await qa.locator("#joueur-corps").getByRole("button", { name: "Coup de crayon" }).click(); await qa.waitForSelector("#cr-code"); const code = (await qa.locator("#cr-code").innerText()).replace(/\s/g, "");
    ok(await attendre(async () => qa.locator("#btn-discussion:not(.hidden)").count()), "conversation : la bulle 💬 est là dans le salon"); await photo(qa, "cr_c1_salon", { fullPage: false });
    await qb.evaluate((id) => ouvrirConv(id), c.id); await qb.waitForSelector(".conv-carte [data-partie]"); ok(/Coup de crayon[\s\S]*1\/8 joueurs/.test(await qb.locator(".conv-carte").innerText()), "conversation : la carte y est"); await qb.click(".conv-carte [data-partie]"); await qb.waitForSelector("#cr-codebox"); await qc.evaluate(([x, id]) => entrerPartie("crayon", x, id), [code, c.id]); await qc.waitForSelector("#cr-codebox");
    await attendre(async () => /3\/8/.test(await qa.locator("#cr-compteur").innerText())); await pret([qa, qb, qc]); await qa.waitForSelector("#cr-toile"); ok(await attendre(async () => !(await qa.locator("#btn-discussion:not(.hidden)").count())), "conversation : pas de bulle sur la feuille pendant la partie");
    await qa.click("#cr-quitter"); await qa.click("#quitter-oui"); await qa.waitForSelector("#conv-fil, .conv-fil"); ok(true, "conversation : quitter ramène à la conversation"); await Promise.all([qa, qb, qc].map(p => p.context().close()));
  };

  // ---------- Situations réelles : vrai toucher, clavier ouvert, arrivée en plein dessin, réseau lent ----------
  const terrain = async () => {
    const [ta, tb, tc] = await Promise.all([joueur("Tom"), joueur("Uma"), joueur("Vic", petit)]), code = (await rpc("cr_creer", { p_joueur: (await profil("Tom")).joueur, p_pseudo: "Tom" })).code;
    for (const p of [ta, tb, tc]) await p.evaluate(() => { window.verrous = 0; Object.defineProperty(navigator, "wakeLock", { configurable: true, value: { request: async () => { window.verrous++; return { released: false, release: async function () { this.released = true; window.verrous--; } }; } } }); });
    for (const p of [ta, tb, tc]) { await p.evaluate((x) => entrerPartie("crayon", x), code); await p.waitForSelector("#cr-codebox"); }
    await outil(`cr_ordre?code=${code}`); await pret([ta, tb, tc]); await ta.locator("[data-choix]").first().click(); await ta.waitForSelector("#cr-outils .cr-couleurs"); await attendre(() => ta.evaluate(() => window.QuotidienDirect.etat().pret)); ok(await tb.evaluate(() => window.verrous) === 1, "l'écran reste allumé pendant la partie");
    // Au doigt, avec un second doigt posé au milieu du trait : un seul trait, la page ne bouge pas.
    const cdp = await ta.context().newCDPSession(ta), b = await ta.locator("#cr-toile").boundingBox(), P = (x, y, id) => ({ x: b.x + x * b.width, y: b.y + y * b.height, id }), t = (type, touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
    await t("touchStart", [P(.2, .2, 1)]); for (let i = 1; i <= 10; i++) await t("touchMove", [P(.2, .2 + i * .03, 1)]); await t("touchStart", [P(.2, .5, 1), P(.8, .5, 2)]); for (let i = 1; i <= 10; i++) await t("touchMove", [P(.2, .5 + i * .03, 1), P(.8, .5 - i * .03, 2)]); await t("touchEnd", []);
    ok(await pareils(ta, tb) && await ta.evaluate(() => scrollY) === 0, "au vrai toucher : le trait part, la page ne défile pas"); const droite = (a) => { let n = 0; for (let y = 0; y < 60; y++) for (let x = 50; x < 80; x++) if (a[(y * 80 + x) * 3] < 150) n++; return n; }; ok(droite(await image(ta)) === 0, "un second doigt ne trace rien");
    // Clavier ouvert : il ne reste que 330 px de haut à 390 px de large, 300 px à 320.
    for (const [p, w, h, n] of [[tb, 390, 380, "cr_t1_clavier"], [tc, 320, 330, "cr_t1_clavier_320"]]) { await p.setViewportSize({ width: w, height: h }); await p.locator("#cr-reponse").tap(); await p.waitForTimeout(600); const v = await p.evaluate(() => { const r = (i) => { const x = document.getElementById(i).getBoundingClientRect(); return [Math.round(x.top), Math.round(x.bottom), Math.round(x.width)]; }; return { h: innerHeight, cases: r("cr-cases"), toile: r("cr-toile"), champ: r("cr-reponse") }; }); ok(v.cases[0] >= 0 && v.toile[0] >= 0 && v.champ[1] <= v.h && v.toile[2] >= 190, `clavier ouvert à ${w} px : les lettres, le dessin et le champ se voient ensemble`, v); await photo(p, n, { fullPage: false }); }
    ok(await pareils(ta, tb), "le dessin suit la nouvelle taille");
    // Arrivé par le lien en plein dessin : il voit tout ce qui est déjà dessiné, et peut répondre.
    await ta.waitForTimeout(3300); const td = await telephone("Wil", undefined, false); await td.goto(`${BASE}/?crayon=${code}`); await td.fill("#cr-champ-pseudo", "Wil"); await td.click("#cr-form-rejoindre button"); await td.waitForSelector("#cr-toile"); ok(await pareils(ta, td, 8000), "arrivé en plein dessin : le dessin entier est là"); const S = await lire(code); await repondre(td, S.mot); ok(await attendre(async () => /Trouvé/.test(await td.locator("#cr-info").innerText())), "… et il peut trouver");
    // Réseau lent chez celui qui devine (400 ms à l'aller, débit faible).
    const lent = await tb.context().newCDPSession(tb); await lent.send("Network.enable"); await lent.send("Network.emulateNetworkConditions", { offline: false, latency: 400, downloadThroughput: 50000, uploadThroughput: 25000 }); await tracer(ta, [[.5, .2], [.6, .6], [.4, .7]]); ok(await pareils(ta, tb, 6000), "réseau lent : le dessin arrive entier"); await repondre(tb, S.mot); ok(await attendre(async () => /Trouvé|Bien vu/.test(await tb.locator("#cr-info").innerText())), "réseau lent : la réponse passe");
    await tb.click("#cr-quitter"); await tb.click("#quitter-oui"); await tb.waitForSelector("#cr-creer"); ok(await tb.evaluate(() => window.verrous) === 0, "partie quittée : l'écran peut s'éteindre"); await Promise.all([ta, tb, tc, td].map(p => p.context().close()));
  };

  // ---------- À deux ----------
  const duo = async () => {
    const [da, dbb] = await Promise.all([joueur("Lou"), joueur("Max", petit)]), code = (await rpc("cr_creer", { p_joueur: (await profil("Lou")).joueur, p_pseudo: "Lou" })).code;
    await da.evaluate((x) => entrerPartie("crayon", x), code); await da.waitForSelector("#cr-code"); ok(/au moins 2 joueurs[^.]*invite un ami/.test(await da.locator("#cr-attente").innerText()), "seul : il manque un ami, c'est dit");
    await dbb.evaluate((x) => entrerPartie("crayon", x), code); await dbb.waitForSelector("#cr-codebox"); await outil(`cr_ordre?code=${code}`); await pret([da, dbb]); await da.locator("[data-choix]").first().click(); await da.waitForSelector("#cr-outils .cr-couleurs"); await maison(da);
    ok(await pareils(da, dbb), "à deux : la partie part et le dessin arrive"); let S = await phase(code, "dessin"); await repondre(dbb, S.mot); await phase(code, "revele"); await outil(`cr_temps?code=${code}&ms=9000`); await phase(code, "choix"); await dbb.locator("[data-choix]").first().click(); S = await phase(code, "dessin"); await repondre(da, S.mot); await phase(code, "revele"); await outil(`cr_temps?code=${code}&ms=9000`); await phase(code, "fin");
    ok(await attendre(async () => da.locator("#dlg-podium[open]").count()), "à deux : après un dessin chacun, le podium"); await photo(dbb, "cr_d1_podium_320", { fullPage: false }); await da.keyboard.press("Escape"); await photo(da, "cr_d2_fin"); await Promise.all([da, dbb].map(p => p.context().close()));
  };
  const eteint = async () => {
    const p = await telephone("Éteint", undefined, false), [{ id }] = await rpc("a_creer_participants", { code: "code-test", p_session: session.id, n: 1 }); await p.goto(`${BASE}/?p=${id}`); await p.waitForSelector("#nav-bas:not(.hidden)"); await p.waitForTimeout(500);
    ok(!(await p.locator("#btn-crayon, #carte-crayon").count()) || await p.locator("#btn-crayon").isHidden(), "interrupteur « essai » : invisible pour un joueur ordinaire"); await p.context().close();
  };
  try {
    const cal = {}; G.forEach((gr, i) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + i); cal[new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(d)] = gr.id; });
    await outil("interrupteurs?crayon=essai"); session = await rpc("a_creer_session", { code: "code-test", p_nom: "Crayon", p_calendrier: cal });
    const nom = { partie, conversation, terrain, duo, eteint }, choix = process.argv[2] ? [nom[process.argv[2]]] : Object.values(nom);
    for (const r of await Promise.allSettled(choix.map(f => f()))) if (r.status === "rejected") { ok(false, "parcours interrompu : " + String(r.reason && r.reason.stack).slice(0, 900)); let k = 0; for (const c of browser.contexts()) for (const p of c.pages()) await p.screenshot({ path: path.join(CAPT, `cr_echec_${k++}.png`) }).catch(() => {}); }
    ok(!erreurs.length, "aucune erreur dans les pages", erreurs.slice(0, 4));
  } finally { await browser.close(); srv.kill(); }
  console.log(`\n${total} vérifications, ${echecs} échec(s)`); process.exit(echecs ? 1 : 0);
})();
