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

console.log("4. Mémoire locale");
const vide = BAC.lire("p1");
ok(vide.salons.length === 0 && vide.themes.length === 0 && vide.duree === BAC.DUREE_DEFAUT && vide.solo.parties === 0 && vide.solo.meilleur === null, "état de départ : aucun salon, tous les thèmes, 90 secondes");
for (let i = 0; i < 10; i++) BAC.memoriserSalon("p1", { code: "CODE" + i, titre: "Salon " + i });
BAC.memoriserSalon("p1", { code: "CODE5", titre: "Salon cinq" });
const e1 = BAC.lire("p1");
ok(e1.salons.length === 8 && e1.salons[0].code === "CODE5" && e1.salons[0].titre === "Salon cinq" && e1.salons.filter(s => s.code === "CODE5").length === 1, "salons : le dernier ouvert en tête, 8 au plus, sans doublon");
BAC.oublierSalon("p1", "CODE5"); ok(!BAC.lire("p1").salons.some(s => s.code === "CODE5"), "un salon introuvable est oublié");
BAC.reglages("p1", { themes: ["cinema", "foot"], duree: 120 }); BAC.reglages("p1", { duree: 45 });
ok(JSON.stringify(BAC.lire("p1").themes) === '["cinema","foot"]' && BAC.lire("p1").duree === 120, "réglages de l'hôte gardés ; une durée inconnue est ignorée");
const s1 = BAC.enregistrerSolo("p1", { score: 3, lettre: "B", ids: ["film"] }), s2 = BAC.enregistrerSolo("p1", { score: 2, lettre: "C", ids: ["acteur"] });
ok(s1.record && !s2.record && BAC.lire("p1").solo.parties === 2 && BAC.lire("p1").solo.meilleur === 3 && BAC.lire("p1").solo.lettres === "BC", "solo : parties, meilleur score et lettres jouées");
ok(BAC.lire("p2").salons.length === 0 && BAC.lire("p2").solo.parties === 0, "un autre profil ne voit rien de tout cela");
memoire["quotidien_bac_p3"] = "{pas du json"; ok(BAC.lire("p3").duree === BAC.DUREE_DEFAUT, "contenu illisible : on repart de zéro");
memoire["quotidien_bac_p3"] = '[1,2]'; ok(BAC.lire("p3").salons.length === 0, "contenu inattendu : on repart de zéro");

console.log("5. Séparation avec le reste du jeu");
const code = fs.readFileSync(path.join(RACINE, "bac.js"), "utf8");
ok(!/QuotidienProgression|PROG\.|\bxp\b/i.test(code.replace(/\/\/.*$/gm, "")), "bac.js ne touche ni à l'XP ni à la progression");
ok(!("reponses" in source) && B.categories.every(c => Object.keys(c).every(k => ["id", "nom", "theme", "sauf"].includes(k))), "la banque ne contient aucune réponse : seulement des catégories");

console.log(echecs ? `${echecs} échec(s) sur ${total}` : `Petit bac (moteur) : ${total} vérifications, tout passe.`);
process.exit(echecs ? 1 : 0);
