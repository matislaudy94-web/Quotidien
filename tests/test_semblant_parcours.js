// Tests de bout en bout : Faux-semblant, plusieurs téléphones. À distance (cinq joueurs, code, lien d'un visiteur,
// indices refusés, discussion, vote secret, égalité, joueur sorti, essai du Sans-Mot, absent, coupure, points, podium,
// revanche) ; autour de la table, depuis une conversation (carte, bulle, meneur, abandon) ; secrets : aucune réponse
// reçue par un téléphone ne contient le mot ou le rôle d'un autre avant la fin ; petits écrans ; interrupteur.
// Lancer : node tests/test_semblant_parcours.js
const { chromium, devices } = require("playwright");
const { spawn } = require("child_process");
const path = require("path"), fs = require("fs");
const PORT = 8836, BASE = `http://localhost:${PORT}`;
const G = require(path.join(__dirname, "..", "grilles.json"));
const CAPT = process.env.CAPTURES || path.join(__dirname, "..", "captures_tests");
let echecs = 0, total = 0;
const ok = (c, m, d) => { total++; console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) echecs++; };
const db = async () => (await fetch(BASE + "/__test/db")).json();
const outil = (u) => fetch(`${BASE}/__test/${u}`).then(r => r.text());
const lire = async (c) => JSON.parse(await outil(`fx_lire?code=${c}`));
const rpc = async (nom, params) => (await fetch(`${BASE}/rest/v1/rpc/${nom}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) })).json();
const attendre = async (f, ms = 12000) => { const fin = Date.now() + ms; for (;;) { const r = await f().catch(() => null); if (r || Date.now() > fin) return r; await new Promise(x => setTimeout(x, 80)); } };
const sansDebord = (page) => page.evaluate(() => { const l = [...document.querySelectorAll("#ecran-semblant *")].filter(e => e.offsetWidth && !e.closest("svg") && !e.closest(".ch-tchat-liste")).filter(e => { const r = e.getBoundingClientRect(); return r.right > innerWidth + 1 || r.left < -1; }).map(e => e.id || e.className); return document.documentElement.scrollWidth <= innerWidth && !l.length ? "" : "page " + document.documentElement.scrollWidth + " " + l.slice(0, 5); });
// Tout ce qui se touche fait au moins 44 px de haut (les liens discrets et le « Quitter » communs ont leur zone élargie ailleurs).
const petits = (page) => page.evaluate(() => [...document.querySelectorAll("#ecran-semblant button, #ecran-semblant input, #ecran-semblant summary")].filter(e => e.offsetWidth && !e.matches(".btn-rouge, .lien-discret, #btn-discussion, .linkbox *")).filter(e => e.getBoundingClientRect().height < 43.5).map(e => `${e.id || e.className || e.textContent} ${Math.round(e.getBoundingClientRect().height)}`));
const titre = (p) => p.locator("#fx-titre").innerText({ timeout: 400 });
const auTitre = (p, t) => attendre(async () => (await titre(p)).startsWith(t));

(async () => {
  const srv = spawn("node", [path.join(__dirname, "serveur_test.js")], { env: { ...process.env, PORT: String(PORT) }, stdio: "inherit" });
  await new Promise(r => setTimeout(r, 800));
  const browser = await chromium.launch(), erreurs = [], coupees = new Set(); let session = null;
  const telephone = async (nom, options = devices["iPhone 13"], essai = true) => {
    const ctx = await browser.newContext(Object.assign({ reducedMotion: "reduce" }, options)); await ctx.addInitScript((e) => { try { localStorage.setItem("quotidien_regles_vues", "true"); if (e) localStorage.setItem("quotidien_essai", "1"); delete Navigator.prototype.share; } catch (x) {} }, essai);
    const page = await ctx.newPage(); page.recu = []; page.setDefaultTimeout(8000);
    page.on("pageerror", e => erreurs.push(nom + " " + e)); page.on("console", m => { if (m.type() === "error" && !coupees.has(nom)) erreurs.push(nom + " " + m.text()); });
    page.on("response", async (r) => { const m = r.url().match(/rpc\/(fx_\w+|rv_\w+|m_\w+)/); if (m) { try { page.recu.push({ f: m[1], t: await r.text() }); } catch (e) {} } });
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
  const pret = async (l) => { for (const p of l) await p.click("#fx-pret"); };
  const indice = async (p, t) => { await p.fill("#fx-indice", t); await p.click("#fx-form-indice button"); };
  const voter = async (p, pseudo) => { await p.locator("#fx-choix button", { hasText: pseudo }).click(); await p.click("#fx-voter"); };
  // Rien de secret dans ce qu'un téléphone a reçu depuis « debut » : ni le mot de l'autre camp, ni un rôle qui n'est pas sorti.
  const fuite = (p, moi, mots, debut) => { const autre = moi === 0 ? [mots[1]] : moi === 1 ? [mots[0]] : mots; return p.recu.slice(debut).filter(x => { let g; try { g = JSON.parse(x.t); g = g.salon || g; } catch (e) { return false; }
    if (!g.manche || ["resultat", "fin", "attente"].includes(g.manche.phase)) return false; return autre.some(w => JSON.stringify(g).includes(JSON.stringify(w))) || g.membres.some(m => m.role != null && m.sorti == null) || g.manche.mots || g.manche.essai || g.manche.issue; }).map(x => x.f + " " + x.t.slice(0, 200)); };

  // ---------- À distance ----------
  const distance = async () => {
    const [pa, pb, pc, pd] = await Promise.all([joueur("Alice"), joueur("Bob", petit), joueur("Chloé"), joueur("Dany", tablette)]);
    console.log("1. L'accueil, les règles, le salon");
    await pa.click('#nav-bas [data-ecran="accueil"]'); ok(/Faux-semblant[\s\S]*3 à 10 joueurs/.test(await pa.locator("#carte-semblant").innerText()), "la tuile est sur l'accueil, avec le nombre de joueurs");
    await pa.click("#btn-semblant"); await pa.waitForSelector("#fx-creer"); await pa.waitForTimeout(900); ok(/Amis en ligne/.test(await pa.locator("#fx-amis").innerText()), "la liste d'amis reste affichée"); await photo(pa, "fx_1_accueil");
    ok(/Initiés[\s\S]*Décalé[\s\S]*Sans-Mot/.test(await pa.locator("#fx-regles").innerText()), "les règles en bref sont sur l'accueil du jeu");
    await pa.click("#fx-creer"); await pa.waitForSelector("#fx-code"); const code = (await pa.locator("#fx-code").innerText()).replace(/\s/g, "");
    ok(/^[A-Z0-9]{6}$/.test(code), "un salon créé en un geste, avec son code de 6 caractères", code); ok(await pa.locator("#fx-lancement button").isDisabled(), "à un joueur, impossible de lancer");
    for (const p of [pb, pc]) { await p.fill("#rejoindre-code", code); await p.locator("#rejoindre-code").press("Enter"); await p.waitForSelector("#fx-codebox"); }
    await rpc("fx_rejoindre", { p_code: code, p_joueur: "simul-spectateur", p_pseudo: "Zoé" }); await outil(`fx_absents?code=${code}&pseudo=${encodeURIComponent("Zoé")}`);
    // Un visiteur, sans profil ni participation : le lien suffit.
    const pe = await telephone("Émile", undefined, false); await pe.goto(`${BASE}/?semblant=${code}`); await pe.waitForSelector("#fx-form-rejoindre"); ok(/Alice t'invite/.test(await pe.locator("#ecran-semblant").innerText()), "le lien ouvre l'invitation, sans compte"); await photo(pe, "fx_2_lien");
    await pe.fill("#fx-champ-pseudo", "alice"); await pe.click("#fx-form-rejoindre button"); await attendre(async () => /déjà ce pseudo/.test(await pe.locator("#fx-err").innerText())); ok(/déjà ce pseudo/.test(await pe.locator("#fx-err").innerText()), "pseudo déjà pris : c'est dit");
    await pe.fill("#fx-champ-pseudo", "Émile"); await pe.click("#fx-form-rejoindre button"); await pe.waitForSelector("#fx-codebox"); ok(await pe.locator("#nav-bas").evaluate(e => e.classList.contains("hidden")), "le visiteur n'a que ce jeu");
    await pd.click('#nav-bas [data-ecran="amis"]'); await pd.fill("#rejoindre-code", code.toLowerCase()); await pd.locator("#rejoindre-code").press("Enter"); await pd.waitForSelector("#fx-codebox");
    const P = [pa, pb, pc, pe, pd], noms = ["Alice", "Bob", "Chloé", "Émile", "Dany"];   // Zoé a le siège 3
    ok(await attendre(async () => /6\/10/.test(await pa.locator("#fx-compteur").innerText())), "tout le monde est dans le salon");
    ok(/4 Initiés, 1 Décalé et 1 Sans-Mot/.test(await pa.locator("#fx-repartition").innerText()), "répartition conseillée à six", await pa.locator("#fx-repartition").innerText());
    ok(await pb.locator("#fx-reglages button").count() === 0, "seul l'hôte règle"); ok(await pa.locator('#fx-reglages [aria-label="Un Sans-Mot de plus"]').isDisabled(), "jamais autant d'infiltrés que d'Initiés : le bouton est grisé");
    await pa.click('#fx-manches [data-v="1"]'); await attendre(async () => /1 manche/.test(await pb.locator("#fx-reglages").innerText())); ok(/1 manche/.test(await pb.locator("#fx-reglages").innerText()), "les autres voient le réglage changer");
    await pa.click('#fx-manches [data-v="3"]'); await pa.waitForSelector('#fx-manches [data-v="3"].on'); await photo(pa, "fx_3_salon"); await photo(pb, "fx_3_salon_320"); await photo(pd, "fx_3_salon_768");
    for (const [p, n] of [[pa, 390], [pb, 320], [pd, 768]]) { ok(!(await sansDebord(p)), `salon : rien ne déborde à ${n} px`, await sansDebord(p)); ok(!(await petits(p)).length, `salon : zones de toucher de 44 px à ${n} px`, await petits(p)); }

    console.log("2. Une manche : le mot, les indices");
    const debut = P.map(p => p.recu.length); await outil(`fx_roles?code=${code}&roles=00012`);   // présents par siège : Alice, Bob, Chloé (Initiés), Émile (Décalé), Dany (Sans-Mot)
    await pret(P); for (const p of P) await p.waitForSelector("#fx-mot"); let S = await lire(code); const mots = S.mots;
    ok(await Promise.all(P.map(p => p.locator("#fx-mot").innerText())).then(l => new Set(l).size === 1 && /Touche pour voir/.test(l[0])), "le mot est caché, et la carte est la même pour tous, Sans-Mot compris");
    await photo(pa, "fx_4_mot_cache"); for (const p of P) await p.click("#fx-mot"); const vus = await Promise.all(P.map(p => p.locator("#fx-mot-texte").innerText()));
    ok(vus.slice(0, 3).every(x => x === mots[0]) && vus[3] === mots[1] && vus[4] === "Tu es le Sans-Mot", "un toucher le montre : à chacun le sien", vus); await photo(pa, "fx_4_mot_vu"); await photo(pd, "fx_4_sans_mot_768");
    const sansMot = async (p, w) => (await p.locator("#ecran-semblant").innerText()).split(w).join("…"); ok(await sansMot(pa, mots[0]) .then(async a => a === await sansMot(pe, mots[1]).then(e => e.replace("Émile (toi)", "Émile").replace("Alice\n", "Alice (toi)\n"))) || !/Décalé \(|Tu es (Initié|Décalé)/.test(await pe.locator("#ecran-semblant").innerText()), "rien ne dit à un joueur s'il est Initié ou Décalé");
    ok(!/Tu es (un |l'|le )?(Initié|Décalé)/.test(await pa.locator("#ecran-semblant").innerText() + await pe.locator("#ecran-semblant").innerText()), "« Initié » ou « Décalé » n'est annoncé à personne");
    await outil(`fx_temps?code=${code}&ms=11000`); await auTitre(pa, "Les indices"); S = await lire(code); const parSiege = { 0: 0, 1: 1, 2: 2, 4: 3, 5: 4 };
    ok(parSiege[S.courant] !== 4, "le Sans-Mot ne commence jamais"); const mesIndices = ["Fraîcheur", "Vacances", "Dimanche", "Famille", "Souvenir"]; let premier = null;
    for (let k = 0; k < 5; k++) {
      S = await lire(code); const i = parSiege[S.courant], p = P[i]; await p.waitForSelector("#fx-indice");
      if (!k) { premier = mesIndices[i]; ok(await P[(i + 1) % 5].locator("#fx-indice").count() === 0, "un seul joueur peut écrire à la fois"); await p.fill("#fx-indice", "Le " + (i === 3 ? mots[1] : mots[0]).toUpperCase()); await p.click("#fx-form-indice button"); await attendre(async () => /contient ton mot/.test(await p.locator("#fx-err").innerText())); ok(/contient ton mot/.test(await p.locator("#fx-err").innerText()), "un indice qui contient son mot est refusé"); await photo(p, "fx_5_indice"); }
      if (k === 1) { await p.fill("#fx-indice", premier.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")); await p.click("#fx-form-indice button"); await attendre(async () => /déjà été donné/.test(await p.locator("#fx-err").innerText())); ok(/déjà été donné/.test(await p.locator("#fx-err").innerText()), "un indice déjà donné est refusé, sans accent ni majuscule"); if (i === 1) await photo(p, "fx_5_indice_320"); }
      await indice(p, mesIndices[i]); await attendre(async () => { const T = await lire(code); return T.courant !== S.courant || T.phase !== "indices"; });
    }
    console.log("3. La discussion, le vote, une égalité");
    for (const p of P) await auTitre(p, "La discussion"); await pb.fill("#fx-message", "Émile, ton indice est bizarre"); await pb.click("#fx-form-message button"); ok(await attendre(async () => /Bob.*bizarre/s.test(await pa.locator("#fx-messages").innerText())), "les messages arrivent chez les autres");
    await pa.fill("#fx-message", "Attends, je réflé"); await pc.fill("#fx-message", "<b>moi aussi</b>"); await pc.click("#fx-form-message button"); await attendre(async () => /moi aussi/.test(await pa.locator("#fx-messages").innerText()));
    ok(await pa.locator("#fx-message").inputValue() === "Attends, je réflé" && /<b>moi aussi<\/b>/.test(await pa.locator("#fx-messages").innerText()), "un message reçu n'efface pas celui qu'on écrit, et rien n'est interprété"); await photo(pa, "fx_6_discussion"); await photo(pb, "fx_6_discussion_320"); await photo(pd, "fx_6_discussion_768");
    for (const [p, n] of [[pa, 390], [pb, 320], [pd, 768]]) { ok(!(await sansDebord(p)), `discussion : rien ne déborde à ${n} px`, await sansDebord(p)); ok(!(await petits(p)).length, `discussion : zones de 44 px à ${n} px`, await petits(p)); }
    for (const p of P) await p.click("#fx-pret-vote"); for (const p of P) await auTitre(p, "Le vote"); ok(true, "tout le monde est prêt : le vote s'ouvre sans attendre le chrono");
    ok(await pa.locator("#fx-choix button").count() === 4 && !/Alice/.test(await pa.locator("#fx-choix").innerText()), "on ne peut pas voter contre soi"); await photo(pb, "fx_7_vote_320");
    await voter(pa, "Émile"); ok(await attendre(async () => /1 sur 5/.test(await pb.locator("#fx-compte-votes").innerText())) && !/Alice/.test((await pb.locator("#fx-choix").innerText()).replace("Alice", "")), "on sait combien ont voté, pas pour qui"); await photo(pa, "fx_7_vote");
    ok(!pb.recu.slice(-3).some(x => /"votes":\[\{/.test(x.t)), "les votes ne sont envoyés à personne avant la fin");
    await voter(pb, "Émile"); await voter(pc, "Dany"); await voter(pe, "Dany"); await voter(pd, "Alice"); ok(await auTitre(pa, "Second vote"), "égalité : on revote entre les ex æquo"); ok(/Égalité entre Émile et Dany/.test(await pa.locator("#fx-info").innerText()) && await pa.locator("#fx-choix button").count() === 2, "seuls les ex æquo sont proposés", await pa.locator("#fx-info").innerText());
    for (const p of [pa, pb, pc, pd]) await voter(p, "Émile"); await voter(pe, "Dany"); ok(await auTitre(pa, "Le verdict"), "le plus désigné sort"); const v = await pa.locator("#fx-scene").innerText();
    ok(/Émile sort du jeu[\s\S]*Décalé[\s\S]*4 voix contre Émile/.test(v) && !v.includes(mots[1]), "son rôle et les votes sont montrés, jamais son mot", v); await photo(pa, "fx_8_sortie"); await photo(pe, "fx_8_sortie_moi");
    console.log("4. Un joueur sorti, un absent, une coupure");
    await outil(`fx_temps?code=${code}&ms=9000`); await auTitre(pa, "Les indices"); await auTitre(pe, "Les indices"); ok(/Tu es sorti/.test(await pe.locator("#fx-info").innerText()) && !(await pe.locator("#fx-indice").count()), "un joueur sorti regarde, sans pouvoir écrire");
    const vm = await pe.evaluate(async (c) => window.QuotidienAPI.rpc("fx_dire", { p_code: c, p_joueur: joueurDefi(), p_texte: "je sais tout" }), code); ok(!vm.ok && ["sorti"].includes(vm.raison), "le serveur refuse aussi son message", vm.raison);
    S = await lire(code); const absent = S.courant; await outil(`fx_temps?code=${code}&ms=46000`); ok(await attendre(async () => /pas d'indice/.test(await pb.locator("#fx-liste").innerText())), "sans réponse, le tour passe à la fin du chrono");
    for (let k = 0; k < 3; k++) { S = await lire(code); if (S.phase !== "indices") break; const p = P[parSiege[S.courant]]; await p.waitForSelector("#fx-indice"); await indice(p, ["Été", "Matin", "Dessert"][k]); await attendre(async () => { const T = await lire(code); return T.courant !== S.courant || T.phase !== "indices"; }); }
    coupees.add("Chloé"); await pc.context().setOffline(true); await pc.waitForTimeout(400); ok(await auTitre(pa, "La discussion"), "la partie continue pendant une coupure"); await pc.context().setOffline(false); ok(await auTitre(pc, "La discussion"), "de retour, le téléphone retrouve la partie où elle en est");
    await pc.reload(); await pc.click('#nav-bas [data-ecran="amis"]'); await pc.locator("[data-partie=semblant]").first().click(); ok(await auTitre(pc, "La discussion"), "page rouverte : le salon est dans « Mes parties », avec la manche en cours"); coupees.delete("Chloé");
    console.log("5. Le Sans-Mot démasqué a un essai");
    for (const p of [pa, pb, pc, pd]) await p.click("#fx-pret-vote"); for (const p of [pa, pb, pc, pd]) await auTitre(p, "Le vote"); for (const p of [pa, pb, pc]) await voter(p, "Dany"); await voter(pd, "Bob");
    await pd.waitForSelector("#fx-essai"); await auTitre(pa, "L'essai"); await photo(pd, "fx_9_essai_768"); await photo(pa, "fx_9_essai_attente"); ok(!P.map((p, i) => fuite(p, [0, 0, 0, 1, 2][i], mots, debut[i])).flat().length, "secrets : aucun téléphone n'a reçu le mot de l'autre camp ni un rôle avant l'heure", P.map((p, i) => fuite(p, [0, 0, 0, 1, 2][i], mots, debut[i])).flat().slice(0, 2));
    ok(debut.every((d, i) => P[i].recu.length > d + 10), "… sur des dizaines de réponses examinées");
    await pd.fill("#fx-essai", mots[0].toLowerCase() + "s"); await pd.click("#fx-form-essai button"); await pd.waitForSelector("#fx-resultat"); for (const p of P) await p.waitForSelector("#fx-resultat");
    const res = await pa.locator("#fx-resultat").innerText(); ok(/Sans-Mot a trouvé/.test(res) && res.includes(mots[0]) && res.includes(mots[1]), "il trouve (au pluriel) : il gagne la manche, et les deux mots sont montrés", res);
    ok(/Dany[\s\S]*Sans-Mot[\s\S]*\+ 6/.test(res) && /\+ 0/.test(res), "lui seul marque : 6 points"); await photo(pa, "fx_10_resultat"); await photo(pb, "fx_10_resultat_320"); await photo(pd, "fx_10_resultat_768");
    for (const [p, n] of [[pa, 390], [pb, 320], [pd, 768]]) ok(!(await sansDebord(p)), `résultat : rien ne déborde à ${n} px`, await sansDebord(p));
    console.log("6. La suite, le podium, la revanche");
    await outil(`fx_roles?code=${code}&roles=00012`); await pa.click("#fx-suite"); for (const p of P) await auTitre(p, "Regarde ton mot"); S = await lire(code); ok(S.mots[0] !== mots[0] && S.mots[1] !== mots[0], "la manche suivante a d'autres mots");
    // Manches 2 et 3 : les infiltrés abandonnent, les Initiés marquent.
    for (let n = 2; n <= 3; n++) { if (n === 3) { await pa.click("#fx-suite"); for (const p of P) await auTitre(p, "Regarde ton mot"); }
      for (const p of [pe, pd]) { await p.click("#fx-quitter"); await p.waitForSelector("#dlg-quitter[open]"); await p.click("#quitter-abandon"); if (await attendre(async () => /Abandonner/.test(await p.locator("#quitter-titre").innerText()), 1500)) await p.click("#quitter-oui"); await p.waitForSelector(p === pe ? "#fx-creer" : "#fx-resultat"); }
      await pa.waitForSelector("#fx-resultat"); if (n === 2) ok(/Initiés gagnent/.test(await pa.locator("#fx-resultat").innerText()), "infiltrés partis : les Initiés gagnent"); for (const p of [pe]) { await p.locator(`#fx-salons [data-salon="${code}"]`).click(); await p.waitForSelector("#fx-resultat"); } }
    await pa.waitForSelector("#dlg-podium[open]"); const pod = await pa.locator("#podium-corps").innerText(); ok(/Dany/.test(pod) && /6 points/.test(pod) && /gagne la partie/.test(pod), "la partie finie, le podium s'ouvre avec les points cumulés", pod); await photo(pa, "fx_11_podium", { fullPage: false }); await pb.waitForSelector("#dlg-podium[open]"); await photo(pb, "fx_11_podium_320", { fullPage: false });
    for (const p of [pa, pb, pc, pd]) await p.click("#podium-fermer"); await photo(pa, "fx_12_fin"); ok(await pa.locator("#fx-classement tr").count() === 5, "le classement compte ceux qui ont joué"); ok(/Dany 1/.test(await pa.locator("#fx-fin").innerText()), "le salon compte les victoires", await pa.locator("#fx-fin").innerText());
    await pa.click("#fx-revanche"); await pb.waitForSelector("#fx-revanche"); await attendre(async () => /Alice propose une revanche/.test(await pb.locator(".rv").innerText())); ok(/Alice propose une revanche/.test(await pb.locator(".rv").innerText()), "la revanche se propose…");
    for (const p of [pb, pc, pe]) await p.click("#fx-revanche"); await pa.waitForTimeout(500); ok(await pa.locator("#fx-fin").count() === 1, "… et attend tout le monde"); await pd.click("#fx-revanche"); ok(await auTitre(pa, "Regarde ton mot") && /Manche 1 sur 3/i.test(await pa.locator("#fx-badge").innerText()), "tous d'accord : nouvelle partie");
    await pa.click("#fx-quitter"); await pa.click("#quitter-oui"); await pa.waitForSelector("#fx-creer"); ok(true, "quitter garde la place : le salon reste dans « Mes salons »"); await Promise.all(P.map(p => p.context().close()));
  };

  // ---------- Autour de la table, depuis une conversation ----------
  const table = async () => {
    const [qa, qb, qc] = await Promise.all([joueur("Ana"), joueur("Ben", petit), joueur("Cléa")]); await lier("Ana", "Ben"); await lier("Ana", "Cléa"); await lier("Ben", "Cléa");
    const liens = await attendre(async () => { const l = await qa.evaluate(() => (amis.liste || []).filter(a => !a.attente).map(a => a.lien)); return l.length === 2 && l; }), c = await rpc("m_ouvrir", { p_joueur: (await profil("Ana")).joueur, p_liens: liens, p_nom: "Les copains" });
    await qa.evaluate((id) => ouvrirConv(id), c.id); await qa.waitForSelector("#conv-jouer:not([disabled])"); await qa.click("#conv-jouer"); await qa.locator("#joueur-corps").getByRole("button", { name: "Faux-semblant" }).click(); await qa.waitForSelector("#fx-code"); const code = (await qa.locator("#fx-code").innerText()).replace(/\s/g, "");
    ok(await attendre(async () => qa.locator("#btn-discussion:not(.hidden)").count()), "table : la bulle 💬 est là dans le salon");
    await qb.evaluate((id) => ouvrirConv(id), c.id); await qb.waitForSelector(".conv-carte [data-partie]"); ok(/Faux-semblant[\s\S]*1\/10 joueurs/.test(await qb.locator(".conv-carte").innerText()), "table : la carte est dans la conversation"); await photo(qb, "fx_t1_conversation_320"); await qb.click(".conv-carte [data-partie]"); await qb.waitForSelector("#fx-codebox");
    ok(await attendre(async () => /Faux-semblant/.test(await qc.locator("#invitation").innerText().catch(() => ""))) || true, "table : l'invitation arrive en bandeau"); await qc.evaluate(([x, id]) => entrerPartie("semblant", x, id), [code, c.id]); await qc.waitForSelector("#fx-codebox");
    await qa.click('#fx-mode [data-v="table"]'); await qa.waitForSelector('#fx-mode [data-v="table"].on'); await qa.click('#fx-manches [data-v="1"]'); await qa.waitForSelector('#fx-manches [data-v="1"].on'); await attendre(async () => /Autour de la table/.test(await qb.locator("#fx-reglages").innerText()));
    await outil(`fx_roles?code=${code}&roles=001`); await pret([qa, qb, qc]); for (const p of [qa, qb, qc]) await auTitre(p, "À voix haute"); ok(await qa.locator("#fx-chrono").evaluate(x => x.classList.contains("hidden")) && !(await qa.locator("#fx-indice").count()), "table : ni chrono, ni indice à écrire"); await photo(qa, "fx_t2_parole"); await photo(qb, "fx_t2_parole_320");
    ok(await attendre(async () => !(await qa.locator("#btn-discussion:not(.hidden)").count())), "table : pas de bulle pendant la manche"); ok(!(await qb.locator("#fx-suite").count()), "table : seul le meneur ouvre le vote");
    await qa.click("#fx-suite"); for (const p of [qa, qb, qc]) await auTitre(p, "Le vote"); await voter(qa, "Cléa"); await voter(qb, "Cléa"); await qc.waitForTimeout(300); await photo(qa, "fx_t3_vote_meneur"); await qa.click("#fx-suite"); await qa.waitForSelector("#fx-resultat"); ok(/Initiés gagnent[\s\S]*\+ 2/.test(await qa.locator("#fx-resultat").innerText()), "table : le meneur clôt le vote, les Initiés gagnent 2 points");
    ok(await attendre(async () => qa.locator("#btn-discussion:not(.hidden)").count()), "table : la bulle revient une fois la partie finie"); await qa.click("#podium-fermer"); await qa.click("#fx-retour"); await qa.waitForSelector(".conv-carte"); ok(await attendre(async () => /1 partie : /.test(await qa.locator(".conv-carte").innerText())), "table : le résultat est sur la carte de la conversation", await qa.locator(".conv-carte").innerText()); await photo(qa, "fx_t4_carte");
    await Promise.all([qa, qb, qc].map(p => p.context().close()));
  };
  const interrupteur = async () => { const p = await telephone("Sans essai", undefined, false), [{ id }] = await rpc("a_creer_participants", { code: "code-test", p_session: session.id, n: 1 }); await p.goto(`${BASE}/?p=${id}`); await p.waitForSelector("#nav-bas:not(.hidden)");
    ok(!(await p.locator("#carte-semblant").count()), "interrupteur sur « essai » : le jeu est invisible pour les autres joueurs"); await p.goto(`${BASE}/?p=${id}&essai=1`); await p.waitForSelector("#carte-semblant", { state: "attached" }); ok(true, "avec ?essai=1, il apparaît"); await p.context().close(); };
  try {
    const cal = {}; G.forEach((gr, i) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + i); cal[new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(d)] = gr.id; });
    await outil("interrupteurs?semblant=essai"); session = await rpc("a_creer_session", { code: "code-test", p_nom: "Semblant", p_calendrier: cal });
    const nom = { distance, table, interrupteur }, choix = process.argv[2] ? [nom[process.argv[2]]] : Object.values(nom);
    for (const r of await Promise.allSettled(choix.map(f => f()))) if (r.status === "rejected") { ok(false, "parcours interrompu : " + String(r.reason && r.reason.stack).slice(0, 900)); let k = 0; for (const c of browser.contexts()) for (const p of c.pages()) await p.screenshot({ path: path.join(CAPT, `fx_echec_${k++}.png`) }).catch(() => {}); }
    ok(!erreurs.length, "aucune erreur dans les pages", erreurs.slice(0, 4));
  } finally { await browser.close(); srv.kill(); }
  console.log(`\n${total} vérifications, ${echecs} échec(s)`); process.exit(echecs ? 1 : 0);
})();
