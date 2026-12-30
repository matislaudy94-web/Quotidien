// « Jouer avec un ami », en haut de l'accueil : du premier toucher au lien envoyé, puis à l'ami qui rejoint.
// node tests/test_jouer_ami.js   (CAPTURES=dossier pour garder des images)
const { chromium, devices } = require("playwright");
const { spawn } = require("child_process");
const path = require("path");
const PORT = 8898, BASE = `http://localhost:${PORT}`;
const G = require(path.join(__dirname, "..", "grilles.json"));
let echecs = 0;
const ok = (cond, msg, vu) => { console.log((cond ? "  OK   " : "  ÉCHEC ") + msg + (cond || vu === undefined ? "" : " → " + JSON.stringify(vu))); if (!cond) echecs++; };
const rpc = async (nom, params) => (await fetch(`${BASE}/rest/v1/rpc/${nom}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) })).json();

// Trois lignes utiles, le code, puis le lien seul sur la dernière ligne.
const bonMessage = (t, pseudo) => { const l = t.split("\n"), der = l[l.length - 1], code = (der.match(/^https?:\/\/\S+\?\w+=(\w{6})$/) || [])[1]; return !!code && l.length === 5 && l[0].includes(` ${pseudo} `) && /[!?]$/.test(l[0]) && l[1].length > 10 && l[2] === "" && l[3].includes(`(code ${code})`) && t.length < 330 && !/undefined|null|NaN|\?\s*!/.test(t); };
const messages = {};

(async () => {
  const srv = spawn("node", [path.join(__dirname, "serveur_test.js")], { env: { ...process.env, PORT: String(PORT) }, stdio: "inherit" });
  await new Promise(r => setTimeout(r, 900));
  const browser = await chromium.launch(), erreurs = [];
  const nouveau = async (larg = 390, haut = 664) => {
    const page = await (await browser.newContext({ ...devices["iPhone 13"], viewport: { width: larg, height: haut }, deviceScaleFactor: process.env.CAPTURES ? 2 : 1 })).newPage();
    page.setDefaultTimeout(10000); page.on("pageerror", e => erreurs.push(String(e)));
    await page.addInitScript(() => { localStorage.setItem("quotidien_regles_vues", "true"); navigator.share = async d => { window.__partage = d.text; }; });
    return page;
  };
  const capture = async (page, nom) => { if (process.env.CAPTURES) { await page.waitForTimeout(400); await page.screenshot({ path: path.join(process.env.CAPTURES, nom + ".png") }); } };
  // Certains jeux demandent encore quelque chose (temps, places…) : on prend le choix proposé d'office.
  const finirChoix = async (page) => {
    for (let i = 0; i < 4; i++) {
      await page.waitForFunction(() => document.querySelector("#a-prevenir-btn") || document.querySelector("#dlg-joueur[open] .btn.primary:not(:disabled)"));
      if (await page.locator("#a-prevenir-btn").count()) return;
      await page.locator("#dlg-joueur .btn.primary:not(:disabled)").first().click(); await page.waitForTimeout(250);
    }
  };
  try {
    const cal = {}; G.forEach((g, i) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + i); cal[new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(d)] = g.id; });
    const s = await rpc("a_creer_session", { code: "code-test", p_nom: "Ami", p_calendrier: cal });
    const liens = (await rpc("a_creer_participants", { code: "code-test", p_session: s.id, n: 8 })).map(x => `${BASE}/?p=${x.id}`);

    console.log("1. L'accueil");
    for (const [larg, haut, k] of [[390, 664, 0], [320, 568, 1]]) {
      const page = await nouveau(larg, haut); await page.goto(liens[k]); await page.waitForSelector("#btn-ami"); await page.evaluate(() => document.fonts.ready);
      const m = await page.evaluate(() => { const r = i => document.getElementById(i).getBoundingClientRect(); return { jouer: r("btn-jouer").bottom, jour: r("carte-jour").bottom, haut: r("btn-ami").top, bas: r("btn-ami").bottom, h: r("btn-ami").height, mot: r("carte-mystere").top, nav: r("nav-bas").top, large: document.documentElement.scrollWidth }; });
      ok(m.haut >= m.jour && m.haut >= m.mot && m.h >= 44 && m.large <= larg && m.jouer <= m.nav && m.haut < m.nav, `${larg} × ${haut} : « Inviter un ami » suit les défis du jour, se voit sans défiler, et « Jouer maintenant » reste visible`, m);
      if (larg === 390) ok(m.bas <= m.nav, "390 px : l'invitation est entière au-dessus de la barre du bas", m);
      await capture(page, `accueil_${larg}`); await page.context().close();
    }

    console.log("2. Un nouveau joueur, sans pseudo : trois touchers et le lien part");
    const a = await nouveau(); await a.goto(liens[2]); await a.click("#btn-ami"); await a.waitForSelector("#dlg-joueur[open] [data-jeu]");
    const jeux = await a.$$eval("#joueur-corps [data-jeu]", l => l.map(x => x.dataset.jeu));
    ok(jeux.length === 17 && new Set(jeux).size === 17, `les ${jeux.length} jeux à plusieurs sont proposés`, jeux);
    await capture(a, "choix_jeu"); await a.click('#joueur-corps [data-jeu="puissance"]'); await a.waitForSelector("#ami-pseudo"); await capture(a, "pseudo");
    await a.fill("#ami-pseudo", "  "); await a.click("#ami-form [type=submit]"); ok(/Choisis un pseudo/.test(await a.locator("#joueur-err").innerText()), "pseudo vide : refusé");
    await a.fill("#ami-pseudo", "Nina"); await a.click("#ami-form [type=submit]"); await finirChoix(a); await capture(a, "attente");
    ok(await a.locator("#dlg-joueur[open]").count() === 0 && await a.evaluate(() => { const b = document.querySelector("#a-prevenir-btn").getBoundingClientRect(); return b.bottom <= document.querySelector("#nav-bas").getBoundingClientRect().top; }), "la partie est créée : « Envoyer le lien » se voit sans défiler");
    await a.click("#a-prevenir-btn"); const texte = await a.evaluate(() => window.__partage), lien = (texte.match(/https?:\S+/) || [])[0];
    ok(/puissance=/.test(lien) && bonMessage(texte, "Nina"), "le message : qui invite et à quoi, une phrase, le code, puis le lien seul à la fin", texte); messages.puissance = texte;
    await a.waitForSelector("#a-prevenir", { state: "detached" }); ok(true, "une fois le lien envoyé, le rappel disparaît");

    console.log("3. L'ami ouvre le lien, sans rien d'installé, et la partie démarre");
    const b = await nouveau(); await b.goto(lien); await b.fill("#p4-champ-pseudo", "Sacha"); await b.click("#p4-form-rejoindre [type=submit]");
    await Promise.all([a, b].map(p => p.waitForFunction(() => /Nina/.test(document.querySelector("#ecran-puissance").innerText) && /Sacha/.test(document.querySelector("#ecran-puissance").innerText) && !document.querySelector("#p4-form-rejoindre"), null, { timeout: 20000 })));
    ok(true, "les deux joueurs sont dans le même duel");

    console.log("4. Chaque jeu va jusqu'au lien à envoyer");
    // Chaque message nomme son jeu et ne montre jamais un trou (« undefined »).
    const NOMS = { puissance: /puissance 4/, chevaux: /petits chevaux/, bac: /petit bac/, defi: /Défi express/, cartes: /Ultimo/, echecs: /échecs/, navale: /bataille navale/, dames: /dames/, couleur: /Passe-couleur/, yams: /yams/, szpaki: /Szpaki/, bataille: /bataille/, semblant: /Faux-semblant/, crayon: /Coup de crayon/, quiz: /Quiz éclair/, lieux: /Où ça/, poker: /poker/ };
    const file = jeux.filter(j => j !== "puissance"), rates = [];
    await Promise.all([3, 4, 5].map(async k => {
      const p = await nouveau(k === 3 ? 320 : 390); await p.goto(liens[k]); await p.waitForSelector("#btn-ami"); await p.evaluate(() => localStorage.setItem("quotidien_pseudo", JSON.stringify("Lou")));
      while (file.length) {
        const j = file.shift();
        try {
          await p.goto(liens[k]); await p.click("#btn-ami"); await p.click(`#joueur-corps [data-jeu="${j}"]`); await finirChoix(p);
          const r = await p.evaluate(() => { const x = document.querySelector("#a-prevenir-btn").getBoundingClientRect(); return { vu: x.top >= 0 && x.bottom <= innerHeight, large: document.documentElement.scrollWidth <= innerWidth, ferme: !document.querySelector("#dlg-joueur[open]") }; });
          await p.click("#a-prevenir-btn"); await p.waitForFunction(() => /https?:\/\/\S+\?\w+=\w{6}/.test(window.__partage || ""));
          messages[j] = await p.evaluate(() => { const t = window.__partage; window.__partage = ""; return t; });
          if (!r.vu || !r.large || !r.ferme || !bonMessage(messages[j], "Lou") || !NOMS[j].test(messages[j])) rates.push([j, r, messages[j]]);
        } catch (e) { rates.push([j, String(e).slice(0, 160)]); }
      }
      await p.context().close();
    }));
    ok(!rates.length, "les 16 autres jeux : partie créée, bouton visible sans défiler, message au nom du jeu, lien partagé", rates);
    if (process.env.CAPTURES) require("fs").writeFileSync(path.join(process.env.CAPTURES, "messages.json"), JSON.stringify(messages, null, 1));
    const page = await (await fetch(BASE + "/?puissance=ABCDEF")).text(), meta = (n) => (page.match(new RegExp(`<meta (?:property|name)="${n}" content="([^"]*)"`)) || [])[1], im = meta("og:image") || "";
    const jpg = await fetch(im.replace(/^.*\/Quotidien/, BASE)), octets = Buffer.from(await jpg.arrayBuffer());
    ok(/Quotidien/.test(meta("og:title")) && /rien à installer/.test(meta("og:description")) && /^https:/.test(im) && jpg.status === 200 && octets[0] === 0xff && octets.length < 300000, "le lien a un aperçu : titre, phrase et image de moins de 300 ko", [meta("og:title"), im, jpg.status, octets.length]);
    ok(!/<meta[^>]*og:url/.test(page), "pas de « og:url » : l'aperçu garde l'adresse reçue, donc le code de la partie");

    console.log("5. Avec des amis");
    const c = await nouveau(), d = await nouveau(), entrer = async (p, l, nom) => { await p.goto(l); await p.waitForSelector("#btn-ami"); await p.evaluate(n => localStorage.setItem("quotidien_pseudo", JSON.stringify(n)), nom); await p.goto(l); await p.click('#nav-bas [data-ecran="amis"]'); await p.click("#amis-form-profil [type=submit]"); await p.waitForSelector("#amis-form-profil", { state: "detached" }); };
    await entrer(c, liens[6], "Alix"); await entrer(d, liens[7], "Charlie");
    const code = await c.evaluate(() => JSON.parse(localStorage.getItem("quotidien_amis") || "{}").code) || await c.evaluate(() => { for (const k of Object.keys(localStorage)) { try { const v = JSON.parse(localStorage.getItem(k)); if (v && v.code && v.pseudo) return v.code; } catch (e) {} } });
    await d.goto(`${liens[7]}`); await d.waitForSelector("#btn-ami"); await d.evaluate(x => ajouterAmi(x), code);
    await c.waitForSelector("[data-accepter]", { timeout: 15000 }); await c.click("[data-accepter]"); await c.waitForSelector("[data-jouer]", { timeout: 15000 });
    await c.click('#nav-bas [data-ecran="accueil"]'); await c.waitForFunction(() => /Charlie est en ligne/.test(document.querySelector("#carte-ami").innerText), null, { timeout: 15000 });
    ok(true, "l'accueil dit qui est en ligne"); await capture(c, "accueil_en_ligne");
    await c.click("#btn-ami"); ok(/Avec qui/.test(await c.locator("#joueur-titre").innerText()) && await c.locator("[data-ami]").count() === 1, "avec des amis, on choisit d'abord avec qui"); await capture(c, "avec_qui");
    await c.click("[data-ami]"); await c.click('#joueur-corps [data-jeu="chevaux"]');
    await c.waitForFunction(() => !document.querySelector("#dlg-joueur[open]") && !document.querySelector("#ecran-chevaux").classList.contains("hidden"));
    await d.waitForFunction(() => /Alix/.test(document.body.innerText) && /Petits chevaux/i.test(document.body.innerText) && /Rejoindre|Jouer/.test(document.body.innerText), null, { timeout: 15000 });
    ok(await c.locator("#a-prevenir").count() === 0, "l'ami en ligne est invité, sans lien à envoyer");

    const e = await nouveau(); await entrer(e, liens[2], "Zoé"); await e.locator("#amis-partager").evaluate(b => b.click()); await e.waitForFunction(() => window.__partage); const ta = await e.evaluate(() => window.__partage);
    ok(/^👋 Zoé veut jouer avec toi sur Quotidien !\n.+ et 13 autres jeux\.\n\nTouche le lien pour devenir amis, rien à installer :\nhttps?:\/\/\S+\?ami=\w+$/.test(ta), "l'invitation à devenir amis, avec son lien à la fin", ta); await e.context().close();

    console.log("6. « J'ai un code »");
    await c.goto(liens[6]); await c.click("#btn-ami"); await c.click("#ami-code"); await c.waitForSelector("#rejoindre-code:focus");
    ok(await c.locator("#dlg-joueur[open]").count() === 0, "la fenêtre se ferme, le champ du code est prêt dans l'onglet Amis");
    ok(!erreurs.length, "aucune erreur de page", erreurs);
  } catch (e) { console.error(e); echecs++; } finally { await browser.close(); srv.kill(); }
  console.log(echecs ? `\n${echecs} ÉCHEC(S)` : "\nTout est bon.");
  process.exit(echecs ? 1 : 0);
})();
