// Tests de l'XP des autres jeux et des 20 niveaux (28/12/2026) : le barème validé, trois parties par jeu et par jour, les amis,
// l'abandon, les objectifs, la réunion de deux téléphones ; puis, dans un navigateur, la ligne d'XP de chaque jeu joué seul.
// Lancer : node tests/test_xp_jeux.js
const { spawn } = require("child_process"), fs = require("fs"), path = require("path"), vm = require("vm");
const PORT = 8897, BASE = `http://localhost:${PORT}`, RACINE = path.join(__dirname, ".."), CAPT = process.env.CAPTURES || path.join(RACINE, "captures_tests"), LOCALE = { locale: "fr-FR", timezoneId: "Europe/Paris" };
let ko = 0, total = 0; const ok = (c, m, d) => { total++; console.log((c ? "  OK   " : "  ÉCHEC ") + m + (c || d === undefined ? "" : " → " + JSON.stringify(d))); if (!c) ko++; };

// ---------- Le calcul, sans navigateur ----------
const mem = {}, w = {}, ls = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
vm.runInNewContext(fs.readFileSync(path.join(RACINE, "progression.js"), "utf8"), { window: w, localStorage: ls, Date, Math, JSON });
const G = w.QuotidienProgression, J = "2026-12-28"; let n = 0;
const joue = (p, jeu, o) => G.enregistrerJeu(p, Object.assign({ jeu, id: "p" + ++n, jour: J }, o), J);
const etat = (p) => G.calculer(G.lireJournal(p), J, G.lireJeux(p));

console.log("1. Le barème");
const COURTS = ["puissance", "couleur", "intrus", "caches", "defi", "mystere-libre"], MOYENS = ["mystere", "quiz", "lieux", "dames", "echecs", "navale", "yams", "sudoku", "crayon", "cartes", "poker", "bac"], LONGS = ["chevaux", "szpaki", "bataille", "semblant"];
[[COURTS, 5, 10], [MOYENS, 10, 20], [LONGS, 20, 30]].forEach(([l, fini, gagne]) => {
  const r = l.map(j => [joue("b" + j, j, {}), joue("b" + j, j, { bonus: true }), joue("b" + j, j, { ami: true, bonus: true })].map(x => x.gains.xpPartie).join());
  ok(r.every(x => x === [fini, gagne, gagne + 5].join()), `${l.join(", ")} : ${fini} XP finie, ${gagne} avec le bonus, ${gagne + 5} avec un ami`, r); });
ok(joue("x", "inconnu", {}).deja && joue("x", "expression", {}).deja, "un jeu absent du barème ne rapporte rien");

console.log("2. Trois parties par jeu et par jour");
const quatre = [1, 2, 3, 4].map(() => joue("c", "dames", {}));
ok(quatre.map(r => r.gains.xpPartie).join() === "10,10,10,0" && quatre.map(r => r.limite).join() === "false,false,false,true", "la quatrième partie de dames du jour : 0 XP, et c'est dit");
ok(joue("c", "echecs", {}).gains.xpPartie === 10 && joue("c", "dames", { jour: "2026-12-29" }).gains.xpPartie === 10, "un autre jeu, ou le lendemain : l'XP revient");
["mystere-libre", "mystere-libre", "mystere-libre"].forEach(j => joue("m", j, {}));
ok(joue("m", "mystere", { bonus: true }).gains.xpPartie === 20 && etat("m").stats.jeux.differents === 1, "trois mots libres n'empêchent pas le mot du jour de compter ; pour les objectifs, c'est le même jeu");
ok(joue("c", "yams", { id: "K" }).gains.xpPartie === 10 && joue("c", "yams", { id: "K" }).deja && joue("c", "yams", { id: "K", jour: "2026-12-29" }).deja, "la même partie ne compte qu'une fois, même un autre jour");

console.log("3. Entre amis, abandon");
ok(joue("a", "puissance", { id: "ABC234-1", ami: true, suivie: true }).deja, "un duel jamais vu en cours (fini avant la mise à jour) ne rapporte rien");
G.suivreJeu("a", "puissance", "ABC234-2"); G.suivreJeu("a", "puissance", "ABC234-2");
const d1 = joue("a", "puissance", { id: "ABC234-2", ami: true, suivie: true, bonus: true });
ok(d1.gains.xpPartie === 15 && d1.gains.objectifs.map(o => o.id).join() === "jeu_premier,ami_premiere" && d1.gains.xp === 95, "un duel suivi, gagné : 5 + 5 + 5 XP, et les objectifs « un autre jeu » (30) et « avec un ami » (50)", d1.gains);
G.suivreJeu("a", "puissance", "ABC234-2"); ok(joue("a", "puissance", { id: "ABC234-2", ami: true, suivie: true }).deja, "rouvert, il ne compte pas deux fois");
G.suivreJeu("a", "dames", "Z-1"); const avantAb = etat("a").xp;
ok(joue("a", "dames", { id: "Z-1", ami: true, suivie: true, abandon: true }).deja && joue("a", "dames", { id: "Z-1", ami: true, suivie: true }).deja && etat("a").xp === avantAb, "la partie que j'abandonne : rien, même en la rouvrant");
for (let i = 0; i < 90; i++) G.suivreJeu("a", "yams", "S-" + i); ok(G.lireJeux("a").suivis.length === 60, "la liste des parties suivies s'arrête à 60");

console.log("4. Les cinq objectifs");
ok(G.OBJECTIFS.length === 16 && G.OBJECTIFS.slice(11).map(o => [o.id, o.xp].join()).join(" ") === "jeu_premier,30 ami_premiere,50 jeux_cinq,60 jeux_dix,120 amis_dix,150", "16 objectifs, les cinq nouveaux à 30, 50, 60, 120 et 150 XP");
const g10 = MOYENS.slice(0, 10).map(j => joue("o", j, {}).gains.objectifs.map(o => o.id).join());
ok(g10[0] === "jeu_premier" && g10[4] === "jeux_cinq" && g10[9] === "jeux_dix" && g10.filter(Boolean).length === 3, "au 1er, au 5e et au 10e jeu différent", g10);
let dix = []; for (let i = 0; i < 12; i++) dix.push(joue("z", "poker", { ami: true }));
ok(joue("t", "couleur", {}) && [1, 2, 3].map(() => joue("t", "couleur", { ami: true, bonus: true }).gains.xpPartie).join() === "15,15,0" && etat("t").xpJeux === 35, "les trois premières comptent : une quatrième, meilleure, n'en remplace aucune");
ok(dix[9].gains.objectifs.some(o => o.id === "amis_dix") && dix[9].gains.xpPartie === 0 && dix[9].gains.xp === 150 && dix.filter(r => r.gains.xpPartie).length === 3, "dix parties entre amis le même jour : l'objectif est réalisé, trois seulement rapportent l'XP de la partie");
ok(G.lireJeux("z").jours[J].poker.length === 10, "au-delà, rien n'est gardé : la mémoire reste petite");
const ex = G.enregistrerExpression("e", { id: "1", jour: J, trouvees: ["a", "b"], total: 5 }, J);
ok(ex.gains.xpPartie === 2 * G.BAREME.expression && ex.gains.objectifs.some(o => o.id === "jeu_premier") && ex.apres.xpJeux === 0, "Expression mystère garde son barème et compte comme un autre jeu", ex.gains);

console.log("5. Les 20 niveaux");
const SEUILS = [0, 120, 350, 700, 1200, 1800, 2500, 3300, 4200, 5200, 6400, 7800, 9400, 11200, 13200, 15500, 18000, 21000, 24500, 28500];
ok(G.NIVEAUX.map(x => x.xp).join() === SEUILS.join() && G.NIVEAUX.every((x, i) => x.n === i + 1 && x.nom && x.description && x.cible) && new Set(G.NIVEAUX.map(x => x.nom)).size === 20, "20 niveaux, de 0 à 28 500 XP, chacun son nom et son texte");
const vieux = []; for (let i = 1; i <= 14; i++) vieux.push({ grille: "x" + i, niveau: "difficile", jour: "2026-11-" + String(i).padStart(2, "0"), gagne: true, erreurs: 0, groupes: 4, duree_s: 200 });
const sans = G.calculer(vieux, J), avec = G.calculer(vieux, J, { jours: {}, suivis: [] });
ok(sans.xp === avec.xp && sans.xp === 2140 && sans.objectifs.slice(11).every(o => !o.termine), "un joueur d'avant garde exactement son XP, aucune partie d'un autre jeu n'est comptée d'avance", [sans.xp, avec.xp]);
ok(avec.stats.terminees === 14 && etat("c").stats.terminees === 0 && etat("c").stats.serie.record === 0, "les autres jeux n'entrent ni dans les grilles ni dans la série");

console.log("6. Deux téléphones, mémoire abîmée");
mem.quotidien_xpjeux_r = JSON.stringify({ jours: { [J]: { dames: ["a:", "b:b", "c:a", "d:b", "e:"] } }, suivis: [] });
ok(etat("r").xpJeux === 20 + 20 + 15, "réunis, ils ont cinq parties du même jeu : les trois meilleures comptent", etat("r").xpJeux);
mem.quotidien_xpjeux_k = JSON.stringify({ jours: { [J]: { dames: "x", yams: [3, null, "u:b"] }, z: 4 }, suivis: 7 }); mem.quotidien_xpjeux_l = "[1";
ok(etat("k").xpJeux === 20 && etat("l").xp === 0 && joue("l", "dames", {}).gains.xpPartie === 10, "mémoire abîmée : ce qui est lisible compte, le reste est ignoré");
G.reinitialiser("c"); ok(etat("c").xp === 0, "réinitialiser efface aussi les autres jeux");
const an = {}; for (let i = 0; i < 365; i++) { const d = an["2027-" + i] = {}; COURTS.concat(MOYENS, LONGS).slice(0, 8).forEach(j => { d[j] = ["mabcdef12:ba", "mabcdef34:b", "mabcdef56:"]; }); }
ok(JSON.stringify({ jours: an }).length < 200000, "un an à 24 parties par jour : moins de 200 000 octets (limite du profil : 600 000)", JSON.stringify({ jours: an }).length);

// ---------- À l'écran ----------
(async () => {
  let chromium; try { ({ chromium } = require("playwright")); } catch (e) { ({ chromium } = require("/opt/node22/lib/node_modules/playwright")); }
  if (!fs.existsSync(CAPT)) fs.mkdirSync(CAPT);
  const srv = spawn("node", [path.join(__dirname, "serveur_test.js")], { env: { ...process.env, PORT }, stdio: "ignore" }), nav = await chromium.launch();
  const erreurs = [], rpc = async (nom, corps) => (await fetch(BASE + "/rest/v1/rpc/" + nom, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) })).json();
  const ouvrir = async (chemin, avant, w) => { const c = await nav.newContext({ viewport: { width: w || 390, height: 844 }, hasTouch: true, ...LOCALE }); if (avant) await c.addInitScript(avant);
    const p = await c.newPage(); p.on("pageerror", e => erreurs.push(e.message)); p.on("dialog", d => d.accept()); await p.goto(BASE + chemin); await p.waitForTimeout(500); return p; };
  const gain = async (p, zone) => { await p.waitForSelector(`${zone} .gain-jeu`, { state: "visible", timeout: 12000 }); return (await p.locator(`${zone} .gain-jeu`).first().innerText()).replace(/\s+/g, " ").trim(); };
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(BASE + "/"); break; } catch (e) { await new Promise(r => setTimeout(r, 100)); } }
    const hier = new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(new Date(Date.now() - 86400000));
    const s = await rpc("a_creer_session", { code: "code-test", p_nom: "XP", p_calendrier: [{ jour: hier, grille: "g1" }] });
    const A = (await rpc("a_creer_participants", { code: "code-test", p_session: s.id, n: 1 }))[0].id;

    console.log("7. La ligne d'XP de chaque jeu, seul");
    const p = await ouvrir(`/?p=${A}`);
    const lancer = (jeu, f) => p.evaluate(async ([j, code]) => { await chargerJeu(j); afficherEcran(j); return (0, eval)(code)(); }, [jeu, f]);
    // Chaque jeu est lancé pour de vrai, puis conduit à sa fin par sa propre fonction de fin.
    const CAS = [
      ["puissance", "#ecran-puissance", `() => { lancerSoloP4("facile"); Object.assign(partieP4, { gagnant: partieP4.moi }); finP4(); }`, /^\+10 XP 🎯 Objectif réalisé : Changement de décor, \+30 XP$/],
      ["dames", "#ecran-dames", `() => { lancerSoloDm("facile"); finirSoloDm(1 - partieDm.moi, "prise"); rendreDm(); }`, /^\+10 XP$/],
      ["dames", "#ecran-dames", `() => { lancerSoloDm("facile"); finirSoloDm(partieDm.moi, "prise"); rendreDm(); }`, /^\+20 XP$/],
      ["echecs", "#ecran-echecs", `() => { lancerSoloEc(1, 0); finirSoloEc(2, "pat"); rendreEc(); }`, /^\+10 XP$/],
      ["yams", "#ecran-yams", `() => { lancerSoloYm("facile"); partieYm.gagnant = 0; partieYm.fin = "grille"; finYm(); }`, /^\+20 XP/]];
    for (const [jeu, zone, f, attendu] of CAS) { await lancer(jeu, f); const t = await gain(p, zone); ok(attendu.test(t), `${jeu} : ${t}`, t); }
    await lancer("dames", `() => { lancerSoloDm("facile"); finirSoloDm(1 - partieDm.moi, "abandon"); rendreDm(); }`); await p.waitForSelector("#dm-titre-fin");
    ok(await p.locator("#ecran-dames .gain-jeu").count() === 0, "abandonner : aucune ligne d'XP");
    await lancer("dames", `() => { lancerSoloDm("facile"); finirSoloDm(partieDm.moi, "prise"); rendreDm(); }`); await gain(p, "#ecran-dames");
    await lancer("dames", `() => { lancerSoloDm("facile"); finirSoloDm(partieDm.moi, "prise"); rendreDm(); rendreDm(); rendreDm(); }`);
    const plein = await gain(p, "#ecran-dames"); ok(plein === "Pas d'XP : déjà 3 parties de ce jeu comptées aujourd'hui.", "quatrième partie de dames : « " + plein + " »");
    await p.waitForTimeout(2600); await p.screenshot({ path: path.join(CAPT, "xp_1_limite.png") });
    const memo = await p.evaluate((a) => JSON.parse(localStorage.getItem("quotidien_xpjeux_" + a)), A), jr = Object.values(memo.jours)[0];
    ok(jr.dames.length === 3 && jr.puissance.length === 1 && !(await p.evaluate((a) => localStorage.getItem("quotidien_journal_" + a), A)), "rangé à part, le journal des grilles n'a pas bougé ; redessiner la fin ne recompte rien", jr);
    const etroit = await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth); ok(etroit, "rien ne déborde");

    console.log("8. L'onglet Progression");
    await p.evaluate(() => naviguer("progression")); await p.waitForSelector("#prog-niveaux");
    const xpAcc = await p.evaluate(() => progression().xp); ok(xpAcc === 10 + 10 + 20 + 20 + 10 + 20 + 30, "le total : 90 XP de parties et l'objectif de 30", xpAcc);
    ok(await p.locator("#ecran-progression .etape").count() === 5 && !(await p.locator("#tous-niveaux").evaluate(d => d.open)), "cinq niveaux en détail, la liste entière repliée");
    await p.click("#tous-niveaux > summary"); const liste = await p.$$eval("#tous-niveaux li", l => l.map(x => x.innerText.replace(/\s+/g, " ").trim()));
    ok(liste.length === 20 && /^2 Curieux ton niveau Casquette du curieux 120 XP$/.test(liste[1]) && /^20 Immortel Couronne de flammes 28 500 XP$/.test(liste[19]), "dépliée : les 20 niveaux, le mien marqué", [liste[1], liste[19]]);
    await p.locator("#tous-niveaux").scrollIntoViewIfNeeded(); await p.screenshot({ path: path.join(CAPT, "xp_2_niveaux.png") });
    await p.click("#prog-xp > summary"); const bareme = (await p.locator("#prog-xp").innerText()).replace(/\s+/g, " ");
    ok(/Courts/.test(bareme) && /5 XP \+5/.test(bareme) && /10 XP \+10/.test(bareme) && /20 XP \+10/.test(bareme) && /Avec un ami : \+5 XP/.test(bareme) && /Faux-semblant/.test(bareme), "le barème est écrit, avec tous les jeux ouverts", bareme.slice(0, 900));
    await p.setViewportSize({ width: 320, height: 568 }); await p.waitForTimeout(200);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "à 320 px, rien ne déborde");

    console.log("9. Niveau supérieur, dernier niveau, visiteur");
    const jours = {}; for (let i = 0; i < 24; i++) { const d = jours["2025-01-" + String(i + 1).padStart(2, "0")] = {}; ["dames", "echecs", "yams", "navale"].forEach(j => { d[j] = ["a:b", "b:b", "c:b"].map(x => i + j + x); }); }
    const h = await ouvrir(`/?p=${A}`, `localStorage.getItem("quotidien_xpjeux_${A}") || localStorage.setItem("quotidien_xpjeux_${A}", ${JSON.stringify(JSON.stringify({ jours, suivis: [] }))})`);
    const av = await h.evaluate(() => [progression().niveau.n, progression().niveau.nom, progression().xp]);
    ok(av[0] === 10 && av[2] === 24 * 240 + 30 + 10, "un profil fourni : niveau 10, Expert", av);
    const manque = await h.evaluate(() => PROG.NIVEAUX[10].xp - progression().xp); await h.evaluate((x) => { const c = "quotidien_xpjeux_" + profil(), o = JSON.parse(localStorage.getItem(c)); for (let i = 0; x > 20; i++, x -= 20) (o.jours["2025-02-" + String(1 + i).padStart(2, "0")] = {}).dames = ["n" + i + ":b"]; localStorage.setItem(c, JSON.stringify(o)); }, manque);
    await h.evaluate(async () => { await chargerJeu("dames"); afficherEcran("dames"); lancerSoloDm("facile"); finirSoloDm(partieDm.moi, "prise"); rendreDm(); });
    const monte = await gain(h, "#ecran-dames"); ok(/^\+20 XP ⭐ Niveau 11 : Prodige ! 🎁 Pour ton personnage : Lunettes étoiles$/.test(monte), "le passage de niveau est annoncé : " + monte); await h.locator("#ecran-dames .gain-jeu").scrollIntoViewIfNeeded(); await h.waitForTimeout(2600); await h.screenshot({ path: path.join(CAPT, "xp_3_niveau.png") });
    await h.evaluate(() => { const c = "quotidien_xpjeux_" + profil(), o = JSON.parse(localStorage.getItem(c)); for (let i = 0; i < 500; i++) (o.jours["2020-" + i] = {}).bataille = ["a:b", "b:b", "c:b"].map(x => i + x); localStorage.setItem(c, JSON.stringify(o)); naviguer("progression"); });
    await h.waitForSelector("#prog-niveaux"); ok(/Niveau 20/i.test(await h.locator("#prog-personnage").innerText()) && await h.locator("#ecran-progression .etape").count() === 5, "au dernier niveau, l'onglet s'affiche sans erreur : " + (await h.locator("#prog-personnage .sous").first().innerText()));
    await fetch(BASE + "/__test/interrupteurs?semblant=essai&poker=aucun"); const q = await ouvrir(`/?p=${A}`); await q.evaluate(() => naviguer("progression")); await q.waitForSelector("#prog-xp", { state: "attached" });
    const ferme = await q.locator("#prog-xp").evaluate(e => e.textContent); await fetch(BASE + "/__test/interrupteurs");
    ok(!/Faux-semblant|Poker/.test(ferme) && /Szpaki/.test(ferme), "un jeu fermé, ou encore à l'essai, n'est pas nommé dans le barème");
    const v = await ouvrir("/?p2=1&defi=ABC234"); // un lien d'invitation, sans participant
    ok(await v.evaluate(() => participant ? null : [xpSeul("dames", {}, true), Object.keys(localStorage).filter(k => /xpjeux/.test(k)).length].join("|")) === "|0", "un visiteur venu par un lien : rien n'est compté ni affiché");
    ok(!erreurs.length, "aucune erreur de page", erreurs);
  } catch (e) { ko++; console.log("  ÉCHEC " + e.stack); }
  await nav.close(); srv.kill(); console.log(ko ? `\n${ko} ÉCHEC(S) sur ${total}.` : `\nTout est bon : ${total} vérifications.`); process.exit(ko ? 1 : 0);
})();
