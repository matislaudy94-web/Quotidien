// Tests du moteur du PETIT BAC (bac.js + bac_banque.js), sans navigateur : lecture des réponses, tirage des manches,
// mémoire locale. Lancer : node tests/test_bac.js
const fs = require("fs"), path = require("path"), vm = require("vm");
const RACINE = path.join(__dirname, "..");
let echecs = 0, total = 0;
const ok = (c, m) => { total++; console.log((c ? "  OK   " : "  ÉCHEC ") + m); if (!c) echecs++; };

const memoire = {};
const window = { localStorage: null };
const localStorage = { getItem: k => (k in memoire ? memoire[k] : null), setItem: (k, v) => { memoire[k] = String(v); }, removeItem: k => { delete memoire[k]; } };
const ctx = vm.createContext({ window, localStorage, console });
vm.runInContext(fs.readFileSync(path.join(RACINE, "bac_banque.js"), "utf8"), ctx);
vm.runInContext(fs.readFileSync(path.join(RACINE, "bac.js"), "utf8"), ctx);
const BAC = window.QuotidienBac, B = BAC.BANQUE, CAS = require("./bac_cas.json");
const source = JSON.parse(fs.readFileSync(path.join(RACINE, "bac.json"), "utf8"));

console.log("1. Banque");
ok(JSON.stringify(B) === JSON.stringify(source), "bac_banque.js est à jour par rapport à bac.json (sinon : python3 generer_grilles_js.py)");
ok(B.themes.length >= 40 && B.categories.length >= 280, `${B.categories.length} catégories en ${B.themes.length} thèmes et ${B.familles.length} familles`);
ok(B.themes.every(t => B.familles.some(f => f.id === t.famille)) && B.familles.every(f => B.themes.some(t => t.famille === f.id)), "chaque thème a une famille, chaque famille a des thèmes");
ok(B.themes.every(t => B.categories.filter(c => c.theme === t.id).length >= BAC.NB_CATEGORIES), "chaque thème a au moins 5 catégories (une manche complète)");
ok(B.categories.every(c => BAC.lettresDe(c).length >= 8), "chaque catégorie garde au moins 8 lettres jouables");
ok(!/[KQUWXYZ]/.test(B.lettres) && B.lettres.length === 19, "lettres du jeu : 19, sans K, Q, U, W, X, Y, Z");

console.log("2. Lecture des réponses (mêmes cas que le SQL : tests/bac_cas.json)");
ok(CAS.norme.every(([t, r]) => BAC.norme(t) === r), `norme : ${CAS.norme.length} cas` + CAS.norme.filter(([t, r]) => BAC.norme(t) !== r).map(([t]) => ` [${t} → ${BAC.norme(t)}]`).join(""));
ok(CAS.cle.every(([t, r]) => BAC.cle(t) === r), `clé de comparaison : ${CAS.cle.length} cas` + CAS.cle.filter(([t, r]) => BAC.cle(t) !== r).map(([t]) => ` [${t} → ${BAC.cle(t)}]`).join(""));
ok(CAS.commence.every(([t, l, r]) => BAC.commence(t, l) === r), `première lettre : ${CAS.commence.length} cas` + CAS.commence.filter(([t, l, r]) => BAC.commence(t, l) !== r).map(([t, l]) => ` [${t}/${l}]`).join(""));
const fauxMeme = CAS.meme.filter(([a, b, c, r]) => BAC.meme(a, b, c) !== r || BAC.meme(b, a, c) !== r);
ok(!fauxMeme.length, `même mot ou deux mots différents : ${CAS.meme.length} cas, dans les deux sens` + fauxMeme.map(([a, b]) => ` [${a} / ${b}]`).join(""));
ok(BAC.cle("Le Havre") === BAC.cle("havre") && BAC.cle("Bébé") === BAC.cle("BEBE") && BAC.cle("Brest") !== BAC.cle("Bresse"), "deux écritures de la même réponse ont la même clé ; deux réponses différentes, non");

console.log("3. Tirage d'une manche");
// Générateur pseudo-aléatoire à graine : les tirages du test sont reproductibles.
const graine = (s) => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const parId = Object.fromEntries(B.categories.map(c => [c.id, c]));
function controle(themes, n, rnd) {
  let min = 99, pb = [];
  for (let i = 0; i < n; i++) {
    const t = BAC.tirerManche({ themes, rnd });
    const ids = t.categories.map(c => c.id);
    if (ids.length !== BAC.NB_CATEGORIES || new Set(ids).size !== ids.length) pb.push("catégories");
    if (themes.length && !ids.every(id => themes.includes(parId[id].theme))) pb.push("hors thème");
    if (!t.categories.every(c => parId[c.id] && parId[c.id].nom === c.nom)) pb.push("nom");
    const attendues = B.lettres.split("").filter(l => ids.every(id => !(parId[id].sauf || "").includes(l))).join("");
    if (t.lettres !== attendues) pb.push("lettres");
    const parTheme = {}; ids.forEach(id => { parTheme[parId[id].theme] = (parTheme[parId[id].theme] || 0) + 1; });
    if ((themes.length === 0 || themes.length >= 3) && Math.max(...Object.values(parTheme)) > 2) pb.push("plus de 2 par thème");
    min = Math.min(min, t.lettres.length);
  }
  return { min, pb: [...new Set(pb)] };
}
const rnd = graine(20261221);
let pire = 99, soucis = [];
for (const t of B.themes) { const r = controle([t.id], 2000, rnd); pire = Math.min(pire, r.min); if (r.pb.length || r.min < 3) soucis.push(`${t.id} (${r.min} lettres ${r.pb.join(",")})`); }
ok(!soucis.length, `chaque thème joué seul, 2 000 manches : 5 catégories distinctes du thème, au moins 3 lettres communes (pire cas : ${pire})` + soucis.join(" ; "));
const mix = controle([], 20000, rnd);
ok(!mix.pb.length && mix.min >= BAC.LETTRES_MIN, `tout mélangé, 20 000 manches : 5 catégories, 2 au plus par thème, au moins ${BAC.LETTRES_MIN} lettres communes (pire cas : ${mix.min})` + mix.pb.join(","));
const trio = controle(["cinema", "series", "marques"], 5000, rnd);
ok(!trio.pb.length && trio.min >= BAC.LETTRES_MIN, "trois thèmes choisis (cinéma, séries, marques) : mêmes règles" + trio.pb.join(","));
const vus = new Set(); for (let i = 0; i < 400; i++) BAC.tirerManche({ rnd }).categories.forEach(c => vus.add(c.id));
ok(vus.size >= B.categories.length * 0.98, `variété : ${vus.size}/${B.categories.length} catégories sorties en 400 manches`);
const cine = B.categories.filter(c => c.theme === "cinema").map(c => c.id);
const m1 = BAC.tirerManche({ themes: ["cinema"], deja: cine.slice(0, 3), rnd }).categories.map(c => c.id);
ok(m1.every(id => !cine.slice(0, 3).includes(id)), "les catégories déjà jouées dans le salon ne reviennent pas tant qu'il en reste de nouvelles");
const m2 = BAC.tirerManche({ themes: ["cinema"], deja: cine, rnd });
ok(m2.categories.length === 5, "quand tout a été joué, le tirage continue");
ok(BAC.tirerManche({ themes: ["inconnu"], rnd }).categories.length === 5, "thème inconnu : on tire dans toute la banque");
const lettres = new Set(); for (let i = 0; i < 300; i++) lettres.add(BAC.tirerLettre("ABC", "AB", rnd));
ok(lettres.size === 1 && lettres.has("C") && BAC.tirerLettre("AB", "AB", rnd) !== "" && BAC.tirerLettre("", "", rnd) === "", "solo : la lettre évite celles déjà jouées, puis reprend");
ok(BAC.tourDeLettres("") === "" && BAC.tourDeLettres("ABC") === "ABC" && BAC.tourDeLettres("ABCA") === "A" && BAC.tourDeLettres("ABCAB") === "AB" && BAC.tourDeLettres("ABB") === "B", "tour de lettres : il repart quand une lettre revient");
const apres = new Set(); for (let i = 0; i < 300; i++) apres.add(BAC.tirerLettre("ABC", "ABC", rnd));
ok(apres.size === 2 && !apres.has("C"), "toutes les lettres sont passées : un nouveau tour commence, sans reprendre la dernière");
const tourB = new Set(); for (let i = 0; i < 300; i++) tourB.add(BAC.tirerLettre("ABC", "ABCA", rnd));
ok(tourB.size === 2 && !tourB.has("A") && BAC.tirerLettre("A", "A", rnd) === "A", "dans le nouveau tour, la lettre déjà retombée est évitée ; une seule lettre possible : elle revient");
// Une longue suite de tirages : jamais deux fois la même lettre de suite, et chaque tour passe par toutes les lettres.
let suite = ""; for (let i = 0; i < 400; i++) suite += BAC.tirerLettre(B.lettres, BAC.tourDeLettres(suite), rnd);
let repetition = false; for (let i = 1; i < suite.length; i++) if (suite[i] === suite[i - 1]) repetition = true;
ok(!repetition && new Set(suite.slice(0, B.lettres.length)).size === B.lettres.length, `400 tirages : aucune lettre deux fois de suite, les ${B.lettres.length} premières toutes différentes`);

// Colonnes d'une partie à plusieurs : celles que les joueurs ont choisies, sinon les colonnes par défaut de la banque.
const noms = (l) => l.map(c => c.nom).join(", ");
ok(noms(BAC.colonnes([])) === "Prénom, Animal, Métier, Pays, Ville" && noms(BAC.colonnes(null)) === noms(BAC.colonnes(["inconnue"])) && BAC.lettresPour(BAC.colonnes([])) === B.lettres,
  "sans choix (ou avec des identifiants inconnus) : Prénom, Animal, Métier, Pays, Ville, jouables avec les 19 lettres");
ok(noms(BAC.colonnes(["capitale", "objet", "inconnue", "capitale", "pays"])) === "Capitale, Objet, Pays", "colonnes choisies : dans l'ordre du choix, sans doublon ni identifiant inconnu");
ok(BAC.colonnes(B.categories.map(c => c.id)).length === BAC.MAX_COLONNES && BAC.MAX_COLONNES === 8 && BAC.MIN_COLONNES === 3 && BAC.MANCHES.join() === "3,5,7,10" && BAC.MANCHES.includes(BAC.MANCHES_DEFAUT), "8 colonnes au plus, 3 au moins ; 3, 5, 7 ou 10 manches");
const cinq = BAC.colonnes(["ville", "couleur", "transport", "vetement", "qualite_defaut"]);
ok(BAC.lettresPour(cinq) === "ABCFLMNPRSTV" && BAC.lettresPour(cinq).split("").every(l => cinq.every(c => !(c.sauf || "").includes(l))), "lettres d'une partie : seulement celles qui conviennent à toutes les colonnes");
// Colonnes qui n'ont presque aucune lettre en commun : on accepte alors les lettres auxquelles il manque le moins de colonnes.
let moins = null; for (const a of B.categories) for (const b of B.categories) { if (a === b) continue; const n = B.lettres.split("").filter(l => !(a.sauf || "").includes(l) && !(b.sauf || "").includes(l)).length; if (!moins || n < moins.n) moins = { a, b, n }; }
const rares = BAC.lettresPour([moins.a, moins.b]);
ok(rares.length >= 4, `même pour les 2 colonnes les moins compatibles (« ${moins.a.nom} » et « ${moins.b.nom} », ${moins.n} lettres communes), il reste au moins 4 lettres à tirer (${rares})`);
ok(B.defaut.length === 5 && B.vedettes.length >= 20 && B.defaut.concat(B.vedettes).every(id => B.categories.some(c => c.id === id)) && ["ville", "pays", "capitale", "objet"].every(id => B.vedettes.includes(id)), "banque : colonnes par défaut et incontournables existent toutes (Ville, Pays, Capitale et Objet en font partie)");

console.log("4. Mémoire locale");
const vide = BAC.lire("p1");
ok(vide.salons.length === 0 && vide.solo.parties === 0 && vide.solo.meilleur === null && vide.solo.lettres === "", "état de départ : aucun salon, aucune partie solo");
for (let i = 0; i < 10; i++) BAC.memoriserSalon("p1", { code: "CODE" + i, titre: "Salon " + i });
BAC.memoriserSalon("p1", { code: "CODE5", titre: "Salon cinq" });
const e1 = BAC.lire("p1");
ok(e1.salons.length === 8 && e1.salons[0].code === "CODE5" && e1.salons[0].titre === "Salon cinq" && e1.salons.filter(s => s.code === "CODE5").length === 1, "salons : le dernier ouvert en tête, 8 au plus, sans doublon");
BAC.oublierSalon("p1", "CODE5"); ok(!BAC.lire("p1").salons.some(s => s.code === "CODE5"), "un salon introuvable est oublié");
BAC.noterLettreSolo("p1", "B"); const s1 = BAC.enregistrerSolo("p1", { score: 3, lettre: "B", ids: ["film"] });
BAC.noterLettreSolo("p1", "C"); const s2 = BAC.enregistrerSolo("p1", { score: 2, lettre: "C", ids: ["acteur"] });
ok(s1.record && !s2.record && BAC.lire("p1").solo.parties === 2 && BAC.lire("p1").solo.meilleur === 3 && BAC.lire("p1").solo.lettres === "BC", "solo : parties, meilleur score et lettres jouées");
ok(BAC.noterLettreSolo("p1", "D") === "BCD" && BAC.lire("p1").solo.parties === 2 && BAC.noterLettreSolo("p1", "B") === "B", "solo : la lettre est notée dès le tirage (partie abandonnée comprise) ; une lettre qui revient ouvre un nouveau tour");
ok(BAC.lire("p2").salons.length === 0 && BAC.lire("p2").solo.parties === 0, "un autre profil ne voit rien de tout cela");
memoire["quotidien_bac_p3"] = "{pas du json"; ok(BAC.lire("p3").salons.length === 0 && BAC.lire("p3").solo.lettres === "", "contenu illisible : on repart de zéro");
memoire["quotidien_bac_p3"] = '[1,2]'; ok(BAC.lire("p3").salons.length === 0, "contenu inattendu : on repart de zéro");

console.log("5. Séparation avec le reste du jeu");
const code = fs.readFileSync(path.join(RACINE, "bac.js"), "utf8");
ok(!/QuotidienProgression|PROG\.|\bxp\b/i.test(code.replace(/\/\/.*$/gm, "")), "bac.js ne touche ni à l'XP ni à la progression");
ok(!("reponses" in source) && B.categories.every(c => Object.keys(c).every(k => ["id", "nom", "theme", "sauf"].includes(k))), "la banque ne contient aucune réponse : seulement des catégories");

console.log(echecs ? `${echecs} échec(s) sur ${total}` : `Petit bac (moteur) : ${total} vérifications, tout passe.`);
process.exit(echecs ? 1 : 0);
