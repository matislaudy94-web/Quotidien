// Filtre des insultes de la discussion des salons, version JavaScript de la fonction SQL _tchat_masquer.
// Sert au serveur de test (tests/serveur_test.js) ; tests/test_chevaux_sql.js vérifie que les deux versions donnent
// exactement le même résultat. La liste des mots n'existe qu'à un endroit : elle est relue ici dans le fichier SQL.
const fs = require("fs"), path = require("path");
const SQL = fs.readFileSync(path.join(__dirname, "..", "sql", "2026-12-21_amis_petits_chevaux.sql"), "utf8");
const corps = SQL.slice(SQL.indexOf("function public._tchat_masquer"));
const chaine = (nom) => corps.match(new RegExp(nom + " constant text := '([^']*)';"))[1];
const liste = (nom) => corps.match(new RegExp(nom + " constant text\\[\\] := array\\[([^\\]]*)\\];"))[1].match(/'[^']*'/g).map(x => x.slice(1, -1));
const DE = Array.from(chaine("v_de")), VERS = Array.from(chaine("v_vers"));
const MOTS = new Set(liste("v_mots")), PAIRES = new Set(liste("v_paires"));
const reduire = (m) => m.replace(/(.)\1+/g, "$1");
const REDUITS = new Set([...MOTS].map(reduire));
const court = (m) => m.length > 2 && /[sx]$/.test(m) ? m.slice(0, -1) : m;

// Travaille caractère par caractère (et non par unité UTF-16), comme Postgres : un emoji compte pour un.
function masquer(texte) {
  const cars = Array.from(String(texte)), norm = cars.map(c => { const i = DE.indexOf(c); return i < 0 ? c : VERS[i]; });
  const etoiles = (deb, fin) => { for (let i = deb; i < fin; i++) cars[i] = "*"; };
  let avant = null, suite = null, i = 0;
  while (i < norm.length) {
    if (!/^[a-z]$/.test(norm[i])) { i++; continue; }
    let fin = i; while (fin < norm.length && /^[a-z]$/.test(norm[fin])) fin++;
    let mot = norm.slice(i, fin).join(""), pris = MOTS.has(mot) || MOTS.has(court(mot));
    if (!pris && /(.)\1\1/.test(mot)) { mot = reduire(mot); pris = REDUITS.has(mot) || REDUITS.has(court(mot)); }
    if (pris) etoiles(i, fin);
    if (avant && PAIRES.has(avant.mot + " " + mot)) { etoiles(avant.deb, avant.fin); etoiles(i, fin); }
    if (fin - i === 1) {   // lettres détachées, un seul signe entre deux
      if (suite && i === suite.fin + 1) suite.mot += mot; else suite = { mot, deb: i };
      suite.fin = fin;
      if (suite.mot.length > 2 && (MOTS.has(suite.mot) || MOTS.has(court(suite.mot)))) etoiles(suite.deb, suite.fin);
    } else suite = null;
    avant = { mot, deb: i, fin }; i = fin;
  }
  return cars.join("");
}
// Même nettoyage que c_dire : espaces et caractères de contrôle réduits à une espace, 140 caractères au plus.
const nettoyer = (texte) => Array.from(String(texte == null ? "" : texte).replace(/[\s\u0000-\u001f\u007f]+/g, " ").trim()).slice(0, 140).join("");

module.exports = { masquer, nettoyer, MOTS, PAIRES };
