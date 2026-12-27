// Une banque de QUIZ ÉCLAIR pour les tests : huit thèmes de dix questions qu'on peut vérifier de tête, et cinq nombres.
// La vraie banque n'est pas dans ce dépôt (il est public).
const MOIS = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];
const RADIO = ["Alfa", "Bravo", "Charlie", "Delta", "Echo", "Foxtrot", "Golf", "Hotel", "India", "Juliett", "Kilo", "Lima", "Mike", "November", "Oscar", "Papa", "Quebec", "Romeo", "Sierra", "Tango"];
const LETTRES = ["Onze", "Douze", "Treize", "Quatorze", "Quinze", "Seize", "Dix-sept", "Vingt et un", "Trente-deux", "Quarante-trois"], CHIFFRES = [11, 12, 13, 14, 15, 16, 17, 21, 32, 43];
const ROMAINS = [["V", 5], ["X", 10], ["VI", 6], ["IX", 9], ["XII", 12], ["XIV", 14], ["XX", 20], ["XL", 40], ["XC", 90], ["CD", 400]];
const MOTS = ["Chat", "Lune", "Table", "Jardin", "Bateau", "Fromage", "Girafe", "Parapluie", "Dinosaure", "Bibliothèque"];
const nu = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(), autour = (l, i) => [1, 2, 3].map(k => l[(i + k) % l.length]);
const T = (famille, titre, ico, f) => ({ famille, titre, ico, questions: Array.from({ length: 10 }, (_, i) => { const [question, reponse, fausses, autres] = f(i); return { question, reponse, autres: autres || [], fausses, explication: `Explication de la question ${i + 1}.`, source: "Banque de test", lien: "https://example.org/" + (i + 1) }; }) });
exports.THEMES = [
  T("scolaire", "Les mois de l'année", "📅", i => [`Quel est le mois numéro ${i + 1} de l'année ?`, MOIS[i], autour(MOIS, i)]),
  T("scolaire", "La table de sept", "✖️", i => [`Combien font ${i + 1} × 7 ?`, String((i + 1) * 7), [1, 2, 3].map(k => String((i + 1) * 7 + k))]),
  T("loisir", "L'alphabet radio", "📻", i => [`Quel mot dit la lettre ${RADIO[i][0]} dans l'alphabet radio ?`, RADIO[i], autour(RADIO, i)]),
  T("loisir", "L'alphabet radio, la suite", "🎙️", i => [`Quel mot dit la lettre ${RADIO[i + 10][0]} dans l'alphabet radio ?`, RADIO[i + 10], autour(RADIO, i + 10)]),
  T("mature", "Les nombres en lettres", "✍️", i => [`Écris ${CHIFFRES[i]} en toutes lettres.`, LETTRES[i], autour(LETTRES, i)]),
  T("mature", "Les chiffres romains", "🏛️", i => [`Quel nombre s'écrit ${ROMAINS[i][0]} ?`, String(ROMAINS[i][1]), [1, 2, 3].map(k => String(ROMAINS[i][1] + k))]),
  T("improbable", "Les mots à l'envers", "🙃", i => [`Quel mot lit-on à l'envers dans « ${[...nu(MOTS[i])].reverse().join("")} » ?`, MOTS[i], autour(MOTS, i)]),
  T("improbable", "Les mots sans voyelles", "🤐", i => [`Quel mot se cache derrière « ${nu(MOTS[i]).replace(/[aeiouy]/g, "")} » ?`, MOTS[i], autour(MOTS, i)]),
];
exports.NOMBRES = [["scolaire", "Combien y a-t-il de minutes dans une journée ?", 1440, "minutes"], ["scolaire", "Combien y a-t-il de secondes dans une heure ?", 3600, "secondes"], ["loisir", "Combien y a-t-il de cases sur un échiquier ?", 64, "cases"],
  ["mature", "Combien y a-t-il d'heures dans une semaine ?", 168, "heures"], ["improbable", "Combien y a-t-il de jours dans dix années non bissextiles ?", 3650, "jours"]].map(([famille, question, valeur, unite]) => ({ famille, ico: "🎯", question, valeur, unite, explication: "Un simple calcul.", source: "Banque de test", lien: "" }));
// Réponses jugées : [texte, réponse, autres, fausses, juste ?]. Comparées sur le serveur (test_quiz_sql.js) et sur la base simulée (test_quiz.js).
exports.JUGER = [
  ["janvier", "Janvier", [], [], true], ["  C'est JANVIER ! ", "Janvier", [], [], true], ["janvié", "Janvier", [], [], true], ["janvir", "Janvier", [], [], true], ["fevrier", "Février", [], [], true], ["", "Janvier", [], [], false], ["le la les", "Janvier", [], [], false],
  ["mai", "Mars", [], ["Mai"], false], ["juin", "Juillet", [], ["Juin"], false], ["juillet", "Juillet", [], ["Juin"], true], ["Hugo", "Victor Hugo", ["Hugo"], ["Émile Zola"], true], ["hugo victor", "Victor Hugo", [], [], true], ["je dirais Victor Ugo", "Victor Hugo", [], [], true], ["Victor", "Victor Hugo", ["Hugo"], [], false],
  ["17", "17", [], ["18"], true], ["18", "17", [], ["18"], false], ["dix-sept", "17", ["Dix-sept"], [], true], ["117", "17", [], [], false], ["les koalas", "Koala", [], [], true], ["coala", "Koala", [], [], true], ["cobra", "Koala", [], [], false],
  ["un chat", "Chat", [], [], true], ["chut", "Chat", [], [], false], ["Tom Jerry", "Tom et Jerry", [], [], true], ["la tour eiffel", "Tour Eiffel", [], [], true], ["tour effeil", "Tour Eiffel", [], [], true], ["autriche", "Autriche", [], ["Australie"], true], ["australie", "Autriche", [], ["Australie"], false],
  ["mercure", "Mercure", [], ["Vénus"], true], ["parapluies", "Parapluie", [], [], true], ["hippopotamme", "Hippopotame", [], [], true], ["elephant d'afrique", "Éléphant", [], [], false], ["Louis 16", "Louis XVI", ["Louis 16"], ["Louis XV"], true], ["louis xv", "Louis XVI", ["Louis 16"], ["Louis XV"], false],
  ["bibliotheque", "Bibliothèque", [], [], true], ["bibliotéque", "Bibliothèque", [], [], true], ["discotheque", "Bibliothèque", [], [], false],
];
