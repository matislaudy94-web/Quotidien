// Fichier généré depuis bac.json par : python3 generer_grilles_js.py
// Banque du mini-jeu « Petit bac » (vérifiée par verifier_bac.py).
window.QUOTIDIEN_BAC = {
 "version": 1,
 "lettres": "ABCDEFGHIJLMNOPRSTV",
 "defaut": [
  "prenom",
  "animal",
  "metier",
  "pays",
  "ville"
 ],
 "vedettes": [
  "prenom",
  "animal",
  "metier",
  "pays",
  "ville",
  "capitale",
  "objet",
  "fruit_legume",
  "couleur",
  "vetement",
  "corps",
  "transport",
  "marque",
  "film",
  "serie",
  "chanteur",
  "chanson",
  "sport",
  "sportif",
  "plat",
  "boisson",
  "celebrite_fr",
  "qualite_defaut"
 ],
 "familles": [
  {
   "id": "debut",
   "nom": "Pour commencer"
  },
  {
   "id": "monde",
   "nom": "Monde & voyages"
  },
  {
   "id": "savoirs",
   "nom": "Savoirs"
  },
  {
   "id": "lettres",
   "nom": "Livres & stars"
  },
  {
   "id": "scene",
   "nom": "Musique & scène"
  },
  {
   "id": "ecrans",
   "nom": "Écrans"
  },
  {
   "id": "sport",
   "nom": "Sport & jeux"
  },
  {
   "id": "conso",
   "nom": "Marques & argent"
  },
  {
   "id": "table",
   "nom": "À table"
  },
  {
   "id": "nature",
   "nom": "Nature"
  },
  {
   "id": "vie",
   "nom": "Vie de tous les jours"
  }
 ],
 "themes": [
  {
   "id": "classique",
   "nom": "Les classiques",
   "icone": "🎒",
   "famille": "debut"
  },
  {
   "id": "mots",
   "nom": "Mots & langue française",
   "icone": "🔤",
   "famille": "debut"
  },
  {
   "id": "insolite",
   "nom": "Insolite",
   "icone": "🤪",
   "famille": "debut"
  },
  {
   "id": "choses",
   "nom": "Choses qui…",
   "icone": "🔴",
   "famille": "debut"
  },
  {
   "id": "geo_monde",
   "nom": "Tour du monde",
   "icone": "🌍",
   "famille": "monde"
  },
  {
   "id": "atlas",
   "nom": "Atlas",
   "icone": "🗺️",
   "famille": "monde"
  },
  {
   "id": "france",
   "nom": "La France",
   "icone": "🇫🇷",
   "famille": "monde"
  },
  {
   "id": "voyage",
   "nom": "Voyages & vacances",
   "icone": "✈️",
   "famille": "monde"
  },
  {
   "id": "histoire",
   "nom": "Histoire",
   "icone": "🏛️",
   "famille": "savoirs"
  },
  {
   "id": "mythes",
   "nom": "Mythes & légendes",
   "icone": "🐉",
   "famille": "savoirs"
  },
  {
   "id": "sciences",
   "nom": "Sciences",
   "icone": "🔬",
   "famille": "savoirs"
  },
  {
   "id": "sante",
   "nom": "Corps & santé",
   "icone": "🩺",
   "famille": "savoirs"
  },
  {
   "id": "culture",
   "nom": "Culture générale",
   "icone": "🧠",
   "famille": "savoirs"
  },
  {
   "id": "ecole",
   "nom": "École & études",
   "icone": "🎓",
   "famille": "savoirs"
  },
  {
   "id": "livres",
   "nom": "Livres & BD",
   "icone": "📚",
   "famille": "lettres"
  },
  {
   "id": "stars",
   "nom": "Stars & people",
   "icone": "⭐",
   "famille": "lettres"
  },
  {
   "id": "musique",
   "nom": "Musique",
   "icone": "🎵",
   "famille": "scene"
  },
  {
   "id": "arts",
   "nom": "Arts & spectacles",
   "icone": "🎭",
   "famille": "scene"
  },
  {
   "id": "cinema",
   "nom": "Cinéma",
   "icone": "🎬",
   "famille": "ecrans"
  },
  {
   "id": "series",
   "nom": "Séries & télé",
   "icone": "📺",
   "famille": "ecrans"
  },
  {
   "id": "animation",
   "nom": "Disney, mangas & dessins animés",
   "icone": "🏰",
   "famille": "ecrans"
  },
  {
   "id": "sagas",
   "nom": "Sagas & super-héros",
   "icone": "🦸",
   "famille": "ecrans"
  },
  {
   "id": "jeux_video",
   "nom": "Jeux vidéo",
   "icone": "🎮",
   "famille": "ecrans"
  },
  {
   "id": "internet",
   "nom": "Internet & réseaux",
   "icone": "📱",
   "famille": "ecrans"
  },
  {
   "id": "sport",
   "nom": "Sport",
   "icone": "🏅",
   "famille": "sport"
  },
  {
   "id": "foot",
   "nom": "Football",
   "icone": "⚽",
   "famille": "sport"
  },
  {
   "id": "jeux",
   "nom": "Jeux & loisirs",
   "icone": "🎲",
   "famille": "sport"
  },
  {
   "id": "marques",
   "nom": "Marques & shopping",
   "icone": "🛍️",
   "famille": "conso"
  },
  {
   "id": "argent",
   "nom": "Argent & travail",
   "icone": "💼",
   "famille": "conso"
  },
  {
   "id": "auto",
   "nom": "Auto, moto & transports",
   "icone": "🚗",
   "famille": "conso"
  },
  {
   "id": "mode",
   "nom": "Mode & beauté",
   "icone": "👗",
   "famille": "conso"
  },
  {
   "id": "cuisine",
   "nom": "En cuisine",
   "icone": "🍽️",
   "famille": "table"
  },
  {
   "id": "apero",
   "nom": "Apéro & gourmandises",
   "icone": "🥂",
   "famille": "table"
  },
  {
   "id": "resto",
   "nom": "Restos & fast-foods",
   "icone": "🍔",
   "famille": "table"
  },
  {
   "id": "animaux",
   "nom": "Animaux",
   "icone": "🐾",
   "famille": "nature"
  },
  {
   "id": "nature",
   "nom": "Nature",
   "icone": "🌿",
   "famille": "nature"
  },
  {
   "id": "maison",
   "nom": "À la maison",
   "icone": "🏠",
   "famille": "vie"
  },
  {
   "id": "bricolage",
   "nom": "Bricolage & jardin",
   "icone": "🔧",
   "famille": "vie"
  },
  {
   "id": "ville",
   "nom": "En ville",
   "icone": "🏙️",
   "famille": "vie"
  },
  {
   "id": "metiers",
   "nom": "Métiers",
   "icone": "👷",
   "famille": "vie"
  },
  {
   "id": "fetes",
   "nom": "Fêtes",
   "icone": "🎉",
   "famille": "vie"
  },
  {
   "id": "famille",
   "nom": "Famille & amour",
   "icone": "💝",
   "famille": "vie"
  }
 ],
 "categories": [
  {
   "id": "prenom",
   "nom": "Prénom",
   "theme": "classique"
  },
  {
   "id": "prenom_f",
   "nom": "Prénom féminin",
   "theme": "classique"
  },
  {
   "id": "prenom_m",
   "nom": "Prénom masculin",
   "theme": "classique"
  },
  {
   "id": "metier",
   "nom": "Métier",
   "theme": "classique"
  },
  {
   "id": "animal",
   "nom": "Animal",
   "theme": "classique"
  },
  {
   "id": "fruit_legume",
   "nom": "Fruit ou légume",
   "theme": "classique",
   "sauf": "IJV"
  },
  {
   "id": "pays",
   "nom": "Pays",
   "theme": "classique"
  },
  {
   "id": "ville",
   "nom": "Ville",
   "theme": "classique"
  },
  {
   "id": "capitale",
   "nom": "Capitale",
   "theme": "classique",
   "sauf": "EFGI"
  },
  {
   "id": "objet",
   "nom": "Objet",
   "theme": "classique"
  },
  {
   "id": "couleur",
   "nom": "Couleur ou nuance",
   "theme": "classique",
   "sauf": "DH"
  },
  {
   "id": "vetement",
   "nom": "Vêtement ou accessoire",
   "theme": "classique",
   "sauf": "HO"
  },
  {
   "id": "corps",
   "nom": "Partie du corps",
   "theme": "classique"
  },
  {
   "id": "transport",
   "nom": "Moyen de transport",
   "theme": "classique",
   "sauf": "DEGIJO"
  },
  {
   "id": "qualite_defaut",
   "nom": "Qualité ou défaut",
   "theme": "classique"
  },
  {
   "id": "verbe",
   "nom": "Verbe à l'infinitif",
   "theme": "mots"
  },
  {
   "id": "adjectif",
   "nom": "Adjectif",
   "theme": "mots"
  },
  {
   "id": "mot_4",
   "nom": "Mot de 4 lettres exactement",
   "theme": "mots"
  },
  {
   "id": "mot_long",
   "nom": "Mot de 10 lettres ou plus",
   "theme": "mots"
  },
  {
   "id": "mot_anglais",
   "nom": "Mot en anglais",
   "theme": "mots"
  },
  {
   "id": "mot_espagnol",
   "nom": "Mot en espagnol ou en italien",
   "theme": "mots",
   "sauf": "EIJR"
  },
  {
   "id": "mot_ette",
   "nom": "Mot qui finit par -ette",
   "theme": "mots",
   "sauf": "HI"
  },
  {
   "id": "mot_age",
   "nom": "Mot qui finit par -age",
   "theme": "mots"
  },
  {
   "id": "expression",
   "nom": "Expression ou proverbe (son premier mot compte)",
   "theme": "mots"
  },
  {
   "id": "mot_compose",
   "nom": "Mot composé (avec un trait d'union)",
   "theme": "mots",
   "sauf": "IJ"
  },
  {
   "id": "nombre",
   "nom": "Nombre écrit en lettres",
   "theme": "mots",
   "sauf": "ABEFGIJLPR"
  },
  {
   "id": "jour_mois",
   "nom": "Jour, mois ou saison",
   "theme": "mots",
   "sauf": "BCGIRT"
  },
  {
   "id": "excuse",
   "nom": "Excuse pour arriver en retard",
   "theme": "insolite"
  },
  {
   "id": "ile_deserte",
   "nom": "Chose à emporter sur une île déserte",
   "theme": "insolite"
  },
  {
   "id": "perdu",
   "nom": "Chose qu'on perd souvent",
   "theme": "insolite"
  },
  {
   "id": "sac_a_main",
   "nom": "Chose qu'on trouve dans un sac ou dans ses poches",
   "theme": "insolite"
  },
  {
   "id": "cachette",
   "nom": "Chose qu'on fait en cachette",
   "theme": "insolite"
  },
  {
   "id": "pas_preter",
   "nom": "Chose qu'on ne prête pas",
   "theme": "insolite"
  },
  {
   "id": "nom_animal",
   "nom": "Nom à donner à un chien ou à un chat",
   "theme": "insolite"
  },
  {
   "id": "phobie",
   "nom": "Chose qui fait peur",
   "theme": "insolite"
  },
  {
   "id": "canape",
   "nom": "Chose qu'on retrouve sous un canapé",
   "theme": "insolite"
  },
  {
   "id": "soiree",
   "nom": "Raison de quitter une soirée",
   "theme": "insolite"
  },
  {
   "id": "annees_90",
   "nom": "Objet ou mode des années 80, 90 ou 2000",
   "theme": "insolite",
   "sauf": "AEFHIJLOR"
  },
  {
   "id": "pluie",
   "nom": "Activité pour un dimanche de pluie",
   "theme": "insolite"
  },
  {
   "id": "rouge",
   "nom": "Chose qui est rouge",
   "theme": "choses"
  },
  {
   "id": "rond",
   "nom": "Chose qui est ronde",
   "theme": "choses"
  },
  {
   "id": "jaune",
   "nom": "Chose qui est jaune",
   "theme": "choses"
  },
  {
   "id": "bruit",
   "nom": "Chose qui fait du bruit",
   "theme": "choses"
  },
  {
   "id": "cher",
   "nom": "Chose qui coûte cher",
   "theme": "choses"
  },
  {
   "id": "sent_mauvais",
   "nom": "Chose qui sent mauvais",
   "theme": "choses"
  },
  {
   "id": "heureux",
   "nom": "Chose qui rend heureux",
   "theme": "choses"
  },
  {
   "id": "froid",
   "nom": "Chose qui est froide",
   "theme": "choses"
  },
  {
   "id": "doux",
   "nom": "Chose qui est douce ou molle",
   "theme": "choses"
  },
  {
   "id": "petit",
   "nom": "Chose plus petite qu'une main",
   "theme": "choses"
  },
  {
   "id": "roues",
   "nom": "Chose qui a des roues",
   "theme": "choses",
   "sauf": "EGHIJNO"
  },
  {
   "id": "sans_couverts",
   "nom": "Chose qui se mange sans couverts",
   "theme": "choses"
  },
  {
   "id": "ville_monde",
   "nom": "Ville du monde (hors de France)",
   "theme": "geo_monde"
  },
  {
   "id": "ville_europe",
   "nom": "Ville d'Europe (hors de France)",
   "theme": "geo_monde",
   "sauf": "J"
  },
  {
   "id": "ville_usa",
   "nom": "Ville des États-Unis",
   "theme": "geo_monde",
   "sauf": "EFGIJRTV"
  },
  {
   "id": "pays_europe",
   "nom": "Pays d'Europe",
   "theme": "geo_monde",
   "sauf": "DJNOV"
  },
  {
   "id": "pays_afrique",
   "nom": "Pays d'Afrique",
   "theme": "geo_monde",
   "sauf": "DFHIJOPV"
  },
  {
   "id": "pays_asie",
   "nom": "Pays d'Asie ou d'Océanie",
   "theme": "geo_monde",
   "sauf": "DEFGHR"
  },
  {
   "id": "langue",
   "nom": "Langue parlée dans le monde",
   "theme": "geo_monde",
   "sauf": "DJV"
  },
  {
   "id": "monument",
   "nom": "Monument ou lieu célèbre",
   "theme": "geo_monde",
   "sauf": "DFHIJR"
  },
  {
   "id": "drapeau_rouge",
   "nom": "Pays dont le drapeau contient du rouge",
   "theme": "geo_monde"
  },
  {
   "id": "fleuve",
   "nom": "Fleuve ou rivière",
   "theme": "atlas",
   "sauf": "BFJ"
  },
  {
   "id": "mer",
   "nom": "Mer, océan ou lac",
   "theme": "atlas",
   "sauf": "DEFGHJOSTV"
  },
  {
   "id": "montagne",
   "nom": "Montagne, sommet ou volcan",
   "theme": "atlas",
   "sauf": "DGILN"
  },
  {
   "id": "ile",
   "nom": "Île ou archipel",
   "theme": "atlas",
   "sauf": "DELV"
  },
  {
   "id": "pays_chaud",
   "nom": "Pays où il fait chaud",
   "theme": "atlas"
  },
  {
   "id": "paysage",
   "nom": "Paysage ou lieu naturel",
   "theme": "atlas",
   "sauf": "AEHN"
  },
  {
   "id": "ville_france",
   "nom": "Ville de France",
   "theme": "france"
  },
  {
   "id": "departement",
   "nom": "Département de France",
   "theme": "france",
   "sauf": "FJ"
  },
  {
   "id": "region",
   "nom": "Région ou ancienne province de France",
   "theme": "france",
   "sauf": "DEFJOSTV"
  },
  {
   "id": "specialite_reg",
   "nom": "Spécialité régionale française",
   "theme": "france",
   "sauf": "DEHIJLNOV"
  },
  {
   "id": "monument_fr",
   "nom": "Monument ou site touristique français",
   "theme": "france",
   "sauf": "EGHIJR"
  },
  {
   "id": "paris",
   "nom": "Station de métro, gare ou quartier de Paris",
   "theme": "france",
   "sauf": "EFIJ"
  },
  {
   "id": "typique_fr",
   "nom": "Chose typiquement française (vue par un touriste)",
   "theme": "france"
  },
  {
   "id": "ville_mer",
   "nom": "Ville de France au bord de la mer",
   "theme": "france",
   "sauf": "EGIJOPV"
  },
  {
   "id": "destination",
   "nom": "Destination de vacances",
   "theme": "voyage"
  },
  {
   "id": "valise",
   "nom": "Chose qu'on emporte en vacances",
   "theme": "voyage",
   "sauf": "FGHIJNOR"
  },
  {
   "id": "plage",
   "nom": "Mot en rapport avec la plage",
   "theme": "voyage",
   "sauf": "ADFHIJLNOR"
  },
  {
   "id": "compagnie",
   "nom": "Compagnie aérienne",
   "theme": "voyage",
   "sauf": "FGHJMNOP"
  },
  {
   "id": "faire_vacances",
   "nom": "Chose qu'on fait en vacances",
   "theme": "voyage"
  },
  {
   "id": "aeroport",
   "nom": "Chose qu'on trouve dans un aéroport ou une gare",
   "theme": "voyage",
   "sauf": "JO"
  },
  {
   "id": "souvenir",
   "nom": "Souvenir à rapporter de vacances",
   "theme": "voyage"
  },
  {
   "id": "ski",
   "nom": "Mot en rapport avec le ski ou la montagne",
   "theme": "voyage",
   "sauf": "EHIJO"
  },
  {
   "id": "perso_historique",
   "nom": "Personnage historique",
   "theme": "histoire"
  },
  {
   "id": "roi",
   "nom": "Roi, reine ou empereur",
   "theme": "histoire",
   "sauf": "OST"
  },
  {
   "id": "president",
   "nom": "Président ou chef d'État",
   "theme": "histoire",
   "sauf": "IV"
  },
  {
   "id": "evenement",
   "nom": "Événement ou période historique",
   "theme": "histoire",
   "sauf": "FHIJNOS"
  },
  {
   "id": "civilisation",
   "nom": "Civilisation ou peuple ancien",
   "theme": "histoire",
   "sauf": "DJL"
  },
  {
   "id": "arme",
   "nom": "Arme ou objet d'autrefois",
   "theme": "histoire",
   "sauf": "IJNOV"
  },
  {
   "id": "invention",
   "nom": "Invention ou découverte",
   "theme": "histoire",
   "sauf": "JN"
  },
  {
   "id": "femme_histoire",
   "nom": "Femme célèbre de l'histoire",
   "theme": "histoire",
   "sauf": "F"
  },
  {
   "id": "mythologie",
   "nom": "Dieu, héros ou créature de la mythologie",
   "theme": "mythes",
   "sauf": "FL"
  },
  {
   "id": "creature",
   "nom": "Créature fantastique ou monstre",
   "theme": "mythes",
   "sauf": "AIJR"
  },
  {
   "id": "conte",
   "nom": "Personnage de conte ou de légende",
   "theme": "mythes",
   "sauf": "DEFIJNOV"
  },
  {
   "id": "pouvoir",
   "nom": "Pouvoir magique ou super-pouvoir",
   "theme": "mythes",
   "sauf": "JN"
  },
  {
   "id": "sorcier",
   "nom": "Sorcier, magicien ou héros de fantasy",
   "theme": "mythes",
   "sauf": "EIJNO"
  },
  {
   "id": "science",
   "nom": "Science ou domaine d'études",
   "theme": "sciences",
   "sauf": "FJ"
  },
  {
   "id": "savant",
   "nom": "Scientifique, inventeur ou explorateur",
   "theme": "sciences",
   "sauf": "IJRS"
  },
  {
   "id": "matiere",
   "nom": "Matière, métal ou élément chimique",
   "theme": "sciences"
  },
  {
   "id": "espace",
   "nom": "Planète, étoile ou mot de l'espace",
   "theme": "sciences",
   "sauf": "BDHIR"
  },
  {
   "id": "unite",
   "nom": "Unité de mesure",
   "theme": "sciences",
   "sauf": "EFIR"
  },
  {
   "id": "maladie",
   "nom": "Maladie ou petit bobo",
   "theme": "sante",
   "sauf": "J"
  },
  {
   "id": "organe",
   "nom": "Os, muscle ou organe",
   "theme": "sante",
   "sauf": "GJN"
  },
  {
   "id": "pharmacie",
   "nom": "Médicament ou chose de la pharmacie",
   "theme": "sante",
   "sauf": "FHJNOR"
  },
  {
   "id": "bon_sante",
   "nom": "Habitude ou geste bon pour la santé",
   "theme": "sante"
  },
  {
   "id": "emotion",
   "nom": "Émotion ou sentiment",
   "theme": "sante"
  },
  {
   "id": "fait_mal",
   "nom": "Chose qui fait mal",
   "theme": "sante"
  },
  {
   "id": "politique",
   "nom": "Personnalité politique",
   "theme": "culture",
   "sauf": "EIN"
  },
  {
   "id": "sigle",
   "nom": "Sigle ou abréviation connue",
   "theme": "culture"
  },
  {
   "id": "justice",
   "nom": "Mot en rapport avec la justice ou la police",
   "theme": "culture",
   "sauf": "FHNOR"
  },
  {
   "id": "diplome",
   "nom": "Diplôme, examen ou matière scolaire",
   "theme": "culture",
   "sauf": "JNORV"
  },
  {
   "id": "fete",
   "nom": "Jour férié, fête ou tradition",
   "theme": "culture",
   "sauf": "BDGILOV"
  },
  {
   "id": "monnaie",
   "nom": "Monnaie d'un pays",
   "theme": "culture",
   "sauf": "AGHIJNOTV"
  },
  {
   "id": "ecole",
   "nom": "Mot en rapport avec l'école",
   "theme": "ecole",
   "sauf": "JO"
  },
  {
   "id": "cartable",
   "nom": "Chose qu'on trouve dans une trousse ou un cartable",
   "theme": "ecole",
   "sauf": "DHIJMNOV"
  },
  {
   "id": "maths",
   "nom": "Mot qu'on entend en cours de maths",
   "theme": "ecole",
   "sauf": "J"
  },
  {
   "id": "excuse_devoirs",
   "nom": "Excuse pour ne pas avoir fait ses devoirs",
   "theme": "ecole"
  },
  {
   "id": "interdit_classe",
   "nom": "Chose interdite en classe",
   "theme": "ecole",
   "sauf": "EHILNOV"
  },
  {
   "id": "grammaire",
   "nom": "Mot de grammaire ou de conjugaison",
   "theme": "ecole",
   "sauf": "BEHJLRT"
  },
  {
   "id": "ecrivain",
   "nom": "Écrivain ou poète",
   "theme": "livres",
   "sauf": "I"
  },
  {
   "id": "livre",
   "nom": "Titre de livre, de roman ou de BD",
   "theme": "livres"
  },
  {
   "id": "heros_roman",
   "nom": "Héros ou héroïne de roman",
   "theme": "livres",
   "sauf": "I"
  },
  {
   "id": "bd_titre",
   "nom": "BD ou manga (titre)",
   "theme": "livres",
   "sauf": "E"
  },
  {
   "id": "perso_bd_fb",
   "nom": "Personnage de BD (Astérix, Tintin, Lucky Luke…)",
   "theme": "livres",
   "sauf": "ENV"
  },
  {
   "id": "media",
   "nom": "Journal, magazine ou média",
   "theme": "livres",
   "sauf": "DI"
  },
  {
   "id": "genre",
   "nom": "Genre de livre ou de film",
   "theme": "livres",
   "sauf": "GIJLOV"
  },
  {
   "id": "penseur",
   "nom": "Poète, philosophe ou penseur",
   "theme": "livres",
   "sauf": "GIJOT"
  },
  {
   "id": "celebrite_fr",
   "nom": "Personnalité française célèbre",
   "theme": "stars"
  },
  {
   "id": "celebrite_monde",
   "nom": "Célébrité étrangère",
   "theme": "stars"
  },
  {
   "id": "royal",
   "nom": "Roi, reine, prince ou princesse d'aujourd'hui",
   "theme": "stars",
   "sauf": "BIJNORTV"
  },
  {
   "id": "humoriste",
   "nom": "Humoriste",
   "theme": "stars",
   "sauf": "HIOV"
  },
  {
   "id": "mononyme",
   "nom": "Célébrité connue par son seul prénom ou surnom",
   "theme": "stars",
   "sauf": "HIT"
  },
  {
   "id": "chanteur",
   "nom": "Chanteur, chanteuse ou groupe",
   "theme": "musique"
  },
  {
   "id": "chanson",
   "nom": "Titre de chanson",
   "theme": "musique"
  },
  {
   "id": "instrument",
   "nom": "Instrument de musique",
   "theme": "musique",
   "sauf": "EIJNR"
  },
  {
   "id": "style_musique",
   "nom": "Style de musique",
   "theme": "musique",
   "sauf": "AILN"
  },
  {
   "id": "chanteur_fr",
   "nom": "Chanteur ou chanteuse français",
   "theme": "musique"
  },
  {
   "id": "rappeur",
   "nom": "Rappeur ou groupe de rap",
   "theme": "musique"
  },
  {
   "id": "groupe",
   "nom": "Groupe de musique",
   "theme": "musique",
   "sauf": "H"
  },
  {
   "id": "mot_musique",
   "nom": "Mot en rapport avec la musique",
   "theme": "musique"
  },
  {
   "id": "chanteur_intl",
   "nom": "Star internationale de la chanson",
   "theme": "musique",
   "sauf": "INV"
  },
  {
   "id": "compositeur",
   "nom": "Compositeur de musique classique",
   "theme": "musique",
   "sauf": "AEFGIJNO"
  },
  {
   "id": "peintre",
   "nom": "Peintre, sculpteur ou artiste",
   "theme": "arts",
   "sauf": "AEFIJNO"
  },
  {
   "id": "salle",
   "nom": "Musée, théâtre ou salle de spectacle",
   "theme": "arts",
   "sauf": "DEFHIJNRV"
  },
  {
   "id": "piece",
   "nom": "Pièce de théâtre, opéra ou comédie musicale",
   "theme": "arts",
   "sauf": "IJV"
  },
  {
   "id": "danse",
   "nom": "Danse",
   "theme": "arts",
   "sauf": "AEGINO"
  },
  {
   "id": "metier_spectacle",
   "nom": "Métier du spectacle ou du cinéma",
   "theme": "arts",
   "sauf": "LN"
  },
  {
   "id": "materiel_artiste",
   "nom": "Matériel pour dessiner, peindre ou bricoler",
   "theme": "arts",
   "sauf": "DHIJNO"
  },
  {
   "id": "film",
   "nom": "Film (titre)",
   "theme": "cinema"
  },
  {
   "id": "acteur",
   "nom": "Acteur ou actrice",
   "theme": "cinema"
  },
  {
   "id": "realisateur",
   "nom": "Réalisateur ou réalisatrice",
   "theme": "cinema",
   "sauf": "EI"
  },
  {
   "id": "perso_film",
   "nom": "Personnage de film",
   "theme": "cinema"
  },
  {
   "id": "film_fr",
   "nom": "Film français (titre)",
   "theme": "cinema",
   "sauf": "E"
  },
  {
   "id": "film_action",
   "nom": "Film d'action, d'horreur ou de science-fiction",
   "theme": "cinema",
   "sauf": "NO"
  },
  {
   "id": "mot_cinema",
   "nom": "Mot en rapport avec le cinéma",
   "theme": "cinema",
   "sauf": "HIJLN"
  },
  {
   "id": "acteur_fr",
   "nom": "Acteur ou actrice français",
   "theme": "cinema",
   "sauf": "I"
  },
  {
   "id": "serie",
   "nom": "Série télé (titre)",
   "theme": "series",
   "sauf": "I"
  },
  {
   "id": "perso_serie",
   "nom": "Personnage de série",
   "theme": "series",
   "sauf": "GINOV"
  },
  {
   "id": "emission",
   "nom": "Émission de télé ou jeu télévisé",
   "theme": "series",
   "sauf": "H"
  },
  {
   "id": "presentateur",
   "nom": "Présentateur, animatrice ou journaliste télé",
   "theme": "series",
   "sauf": "IOV"
  },
  {
   "id": "telerealite",
   "nom": "Téléréalité ou télé-crochet",
   "theme": "series",
   "sauf": "EGHJOR"
  },
  {
   "id": "chaine",
   "nom": "Chaîne de télé, radio ou plateforme",
   "theme": "series",
   "sauf": "IJV"
  },
  {
   "id": "detective",
   "nom": "Détective, policier ou espion de fiction",
   "theme": "series",
   "sauf": "AEFGIORTV"
  },
  {
   "id": "animation",
   "nom": "Film d'animation (titre)",
   "theme": "animation",
   "sauf": "FGJO"
  },
  {
   "id": "perso_disney",
   "nom": "Personnage Disney ou Pixar",
   "theme": "animation",
   "sauf": "I"
  },
  {
   "id": "perso_manga",
   "nom": "Personnage de manga ou d'anime",
   "theme": "animation",
   "sauf": "FO"
  },
  {
   "id": "pokemon",
   "nom": "Pokémon",
   "theme": "animation",
   "sauf": "HIJNO"
  },
  {
   "id": "dessin_anime",
   "nom": "Dessin animé de ton enfance",
   "theme": "animation",
   "sauf": "EV"
  },
  {
   "id": "perso_hp",
   "nom": "Personnage de Harry Potter",
   "theme": "sagas",
   "sauf": "EIJO"
  },
  {
   "id": "perso_sw",
   "nom": "Personnage de Star Wars ou du Seigneur des anneaux",
   "theme": "sagas",
   "sauf": "INTV"
  },
  {
   "id": "super_heros",
   "nom": "Super-héros ou super-vilain",
   "theme": "sagas",
   "sauf": "ENO"
  },
  {
   "id": "saga",
   "nom": "Saga ou film à suites",
   "theme": "sagas",
   "sauf": "CDEGLNOV"
  },
  {
   "id": "mechant",
   "nom": "Méchant de film ou de série",
   "theme": "sagas",
   "sauf": "EINOR"
  },
  {
   "id": "jeu_video",
   "nom": "Jeu vidéo",
   "theme": "jeux_video",
   "sauf": "EIJOV"
  },
  {
   "id": "perso_jv",
   "nom": "Personnage de jeu vidéo",
   "theme": "jeux_video",
   "sauf": "FHIJNOV"
  },
  {
   "id": "console",
   "nom": "Console, marque ou accessoire de jeu vidéo",
   "theme": "jeux_video",
   "sauf": "BFHILORT"
  },
  {
   "id": "gamer",
   "nom": "Mot de gamer",
   "theme": "jeux_video"
  },
  {
   "id": "jeu_mobile",
   "nom": "Jeu sur téléphone",
   "theme": "jeux_video",
   "sauf": "EIJLNOV"
  },
  {
   "id": "appli",
   "nom": "Application, site web ou réseau social",
   "theme": "internet",
   "sauf": "EHJOR"
  },
  {
   "id": "influenceur",
   "nom": "Youtubeur, streamer ou influenceur",
   "theme": "internet",
   "sauf": "BFOV"
  },
  {
   "id": "mot_internet",
   "nom": "Mot d'internet ou du numérique",
   "theme": "internet",
   "sauf": "J"
  },
  {
   "id": "high_tech",
   "nom": "Marque ou objet high-tech",
   "theme": "internet",
   "sauf": "F"
  },
  {
   "id": "emoji",
   "nom": "Emoji (décris-le en un mot)",
   "theme": "internet",
   "sauf": "HIJNOV"
  },
  {
   "id": "sport",
   "nom": "Sport ou discipline",
   "theme": "sport",
   "sauf": "IO"
  },
  {
   "id": "sportif",
   "nom": "Sportif ou sportive célèbre",
   "theme": "sport",
   "sauf": "EO"
  },
  {
   "id": "club",
   "nom": "Club ou équipe de sport",
   "theme": "sport",
   "sauf": "DEFHIJ"
  },
  {
   "id": "equipement_sport",
   "nom": "Équipement ou objet de sport",
   "theme": "sport",
   "sauf": "ILNO"
  },
  {
   "id": "competition",
   "nom": "Compétition, tournoi ou trophée",
   "theme": "sport",
   "sauf": "HIP"
  },
  {
   "id": "mot_stade",
   "nom": "Mot qu'on entend dans un stade ou un gymnase",
   "theme": "sport",
   "sauf": "IN"
  },
  {
   "id": "salle_sport",
   "nom": "Exercice ou machine de la salle de sport",
   "theme": "sport",
   "sauf": "IJLMNO"
  },
  {
   "id": "autres_champions",
   "nom": "Joueur de tennis, de basket ou de rugby",
   "theme": "sport",
   "sauf": "EHIRV"
  },
  {
   "id": "sport_glisse",
   "nom": "Sport d'hiver, d'eau ou de glisse",
   "theme": "sport",
   "sauf": "DEFGIJMOT"
  },
  {
   "id": "footballeur",
   "nom": "Footballeur ou footballeuse",
   "theme": "foot"
  },
  {
   "id": "club_fr",
   "nom": "Club de foot français",
   "theme": "foot",
   "sauf": "DEFHIJOV"
  },
  {
   "id": "club_etranger",
   "nom": "Club de foot étranger",
   "theme": "foot",
   "sauf": "HO"
  },
  {
   "id": "pays_mondial",
   "nom": "Pays qui a joué une Coupe du monde de foot",
   "theme": "foot"
  },
  {
   "id": "entraineur",
   "nom": "Entraîneur ou sélectionneur",
   "theme": "foot",
   "sauf": "INORV"
  },
  {
   "id": "mot_foot",
   "nom": "Mot du foot",
   "theme": "foot",
   "sauf": "IO"
  },
  {
   "id": "jeu_societe",
   "nom": "Jeu de société ou de cartes",
   "theme": "jeux",
   "sauf": "AFGHINOV"
  },
  {
   "id": "loisir",
   "nom": "Loisir ou passe-temps",
   "theme": "jeux",
   "sauf": "HIO"
  },
  {
   "id": "jouet",
   "nom": "Jouet ou jeu d'enfant",
   "theme": "jeux",
   "sauf": "AGIJOS"
  },
  {
   "id": "collection",
   "nom": "Chose qu'on collectionne",
   "theme": "jeux",
   "sauf": "EHIJNO"
  },
  {
   "id": "mot_jeu",
   "nom": "Carte, pièce ou mot de jeu",
   "theme": "jeux",
   "sauf": "HILNO"
  },
  {
   "id": "attraction",
   "nom": "Manège, attraction ou parc de loisirs",
   "theme": "jeux",
   "sauf": "HIJLNORV"
  },
  {
   "id": "recre",
   "nom": "Jeu de cour de récré",
   "theme": "jeux",
   "sauf": "AFGHIJNORSV"
  },
  {
   "id": "marque",
   "nom": "Marque (n'importe laquelle)",
   "theme": "marques"
  },
  {
   "id": "marque_mode",
   "nom": "Marque de vêtements ou de chaussures",
   "theme": "marques",
   "sauf": "I"
  },
  {
   "id": "marque_alim",
   "nom": "Marque alimentaire ou de boisson",
   "theme": "marques",
   "sauf": "IJ"
  },
  {
   "id": "enseigne",
   "nom": "Magasin ou enseigne",
   "theme": "marques",
   "sauf": "EHORTV"
  },
  {
   "id": "supermarche",
   "nom": "Produit qu'on achète au supermarché",
   "theme": "marques"
  },
  {
   "id": "marque_sport",
   "nom": "Marque de sport",
   "theme": "marques",
   "sauf": "GI"
  },
  {
   "id": "banque",
   "nom": "Banque, assurance ou opérateur téléphonique",
   "theme": "argent",
   "sauf": "DEJTV"
  },
  {
   "id": "bureau",
   "nom": "Mot qu'on entend au bureau",
   "theme": "argent"
  },
  {
   "id": "mot_argent",
   "nom": "Mot en rapport avec l'argent",
   "theme": "argent",
   "sauf": "J"
  },
  {
   "id": "entreprise_fr",
   "nom": "Entreprise française connue",
   "theme": "argent",
   "sauf": "JN"
  },
  {
   "id": "trop_cher",
   "nom": "Chose qu'on achète trop cher",
   "theme": "argent"
  },
  {
   "id": "marque_auto",
   "nom": "Marque de voiture ou de moto",
   "theme": "auto",
   "sauf": "EGINO"
  },
  {
   "id": "voiture",
   "nom": "Chose qu'on trouve dans une voiture",
   "theme": "auto",
   "sauf": "DHIJNO"
  },
  {
   "id": "modele",
   "nom": "Modèle de voiture",
   "theme": "auto",
   "sauf": "BHINORV"
  },
  {
   "id": "code_route",
   "nom": "Panneau, règle ou mot du code de la route",
   "theme": "auto",
   "sauf": "BEHJNO"
  },
  {
   "id": "pilote",
   "nom": "Pilote, cycliste ou champion de course",
   "theme": "auto",
   "sauf": "DEIJNT"
  },
  {
   "id": "avion_train",
   "nom": "Mot en rapport avec l'avion, le train ou le bateau",
   "theme": "auto",
   "sauf": "FIJNO"
  },
  {
   "id": "bateau",
   "nom": "Type de bateau",
   "theme": "auto",
   "sauf": "ADEHIJLMNO"
  },
  {
   "id": "marque_luxe",
   "nom": "Marque de luxe, de parfum ou de beauté",
   "theme": "mode",
   "sauf": "I"
  },
  {
   "id": "accessoire",
   "nom": "Chaussure, sac ou accessoire",
   "theme": "mode",
   "sauf": "HIJORV"
  },
  {
   "id": "tissu",
   "nom": "Tissu ou matière",
   "theme": "mode",
   "sauf": "BEGHIOR"
  },
  {
   "id": "coiffure",
   "nom": "Coiffure ou style de cheveux",
   "theme": "mode",
   "sauf": "EGHIJNOSV"
  },
  {
   "id": "beaute",
   "nom": "Produit de beauté ou de maquillage",
   "theme": "mode",
   "sauf": "IJNO"
  },
  {
   "id": "bijou",
   "nom": "Bijou ou pierre précieuse",
   "theme": "mode",
   "sauf": "FHILNV"
  },
  {
   "id": "plat",
   "nom": "Plat ou spécialité",
   "theme": "cuisine",
   "sauf": "IJ"
  },
  {
   "id": "dessert",
   "nom": "Dessert, gâteau ou sucrerie",
   "theme": "cuisine",
   "sauf": "ADHIJLNOV"
  },
  {
   "id": "aliment",
   "nom": "Aliment du placard ou du frigo",
   "theme": "cuisine",
   "sauf": "I"
  },
  {
   "id": "ustensile",
   "nom": "Ustensile ou appareil de cuisine",
   "theme": "cuisine",
   "sauf": "DHIJNV"
  },
  {
   "id": "ingredient",
   "nom": "Ingrédient d'une pizza, d'un burger ou d'une salade",
   "theme": "cuisine",
   "sauf": "HI"
  },
  {
   "id": "epice",
   "nom": "Épice, herbe ou condiment",
   "theme": "cuisine",
   "sauf": "DFIJN"
  },
  {
   "id": "petit_dej",
   "nom": "Chose qu'on mange au petit-déjeuner",
   "theme": "cuisine",
   "sauf": "ADEHIRSV"
  },
  {
   "id": "boisson",
   "nom": "Boisson",
   "theme": "apero",
   "sauf": "ADFHN"
  },
  {
   "id": "cocktail",
   "nom": "Cocktail ou boisson de soirée",
   "theme": "apero",
   "sauf": "EFHIJNO"
  },
  {
   "id": "apero_grignote",
   "nom": "Chose qu'on grignote à l'apéro",
   "theme": "apero",
   "sauf": "DEIJLV"
  },
  {
   "id": "soda",
   "nom": "Soda, jus ou boisson sans alcool",
   "theme": "apero",
   "sauf": "AH"
  },
  {
   "id": "fromage",
   "nom": "Fromage",
   "theme": "apero",
   "sauf": "ADHIJLNOTV"
  },
  {
   "id": "marque_bonbon",
   "nom": "Marque de bonbons, de gâteaux ou de céréales",
   "theme": "apero",
   "sauf": "AEIJV"
  },
  {
   "id": "parfum_glace",
   "nom": "Parfum de glace ou de yaourt",
   "theme": "apero",
   "sauf": "DEGHIJL"
  },
  {
   "id": "fastfood_cmd",
   "nom": "Chose qu'on commande au fast-food",
   "theme": "resto",
   "sauf": "ADEIJLORV"
  },
  {
   "id": "restaurant",
   "nom": "Mot qu'on entend dans un restaurant",
   "theme": "resto",
   "sauf": "GHIJLNO"
  },
  {
   "id": "chaine_resto",
   "nom": "Chaîne de restaurants ou de fast-food",
   "theme": "resto",
   "sauf": "AEGIJNRV"
  },
  {
   "id": "plat_monde",
   "nom": "Plat venu d'un autre pays",
   "theme": "resto",
   "sauf": "ADIJOV"
  },
  {
   "id": "type_resto",
   "nom": "Type de restaurant ou de cuisine",
   "theme": "resto",
   "sauf": "ADEHNOR"
  },
  {
   "id": "oiseau",
   "nom": "Oiseau",
   "theme": "animaux",
   "sauf": "IJLNOS"
  },
  {
   "id": "animal_marin",
   "nom": "Poisson, crustacé ou animal marin",
   "theme": "animaux",
   "sauf": "FGIJNV"
  },
  {
   "id": "insecte",
   "nom": "Insecte ou petite bête",
   "theme": "animaux",
   "sauf": "DEHIJNORV"
  },
  {
   "id": "ferme",
   "nom": "Animal de la ferme ou de compagnie",
   "theme": "animaux",
   "sauf": "EGINRS"
  },
  {
   "id": "sauvage",
   "nom": "Animal sauvage d'Afrique ou de la jungle",
   "theme": "animaux",
   "sauf": "DFIMNV"
  },
  {
   "id": "race",
   "nom": "Race de chien ou de chat",
   "theme": "animaux",
   "sauf": "EFINOV"
  },
  {
   "id": "bebe_animal",
   "nom": "Bébé animal ou femelle d'un animal",
   "theme": "animaux",
   "sauf": "DEHINRS"
  },
  {
   "id": "peur",
   "nom": "Animal qu'on n'aimerait pas croiser",
   "theme": "animaux"
  },
  {
   "id": "fleur",
   "nom": "Fleur ou plante",
   "theme": "nature"
  },
  {
   "id": "arbre",
   "nom": "Arbre ou arbuste",
   "theme": "nature",
   "sauf": "DGIJRV"
  },
  {
   "id": "foret",
   "nom": "Chose qu'on voit en forêt ou à la campagne",
   "theme": "nature",
   "sauf": "DIJN"
  },
  {
   "id": "legume",
   "nom": "Légume",
   "theme": "nature",
   "sauf": "DGIJV"
  },
  {
   "id": "fruit",
   "nom": "Fruit",
   "theme": "nature",
   "sauf": "EHIJSTV"
  },
  {
   "id": "meteo",
   "nom": "Phénomène naturel ou météo",
   "theme": "nature",
   "sauf": "HJL"
  },
  {
   "id": "objet_maison",
   "nom": "Objet de la maison",
   "theme": "maison"
  },
  {
   "id": "salle_de_bain",
   "nom": "Chose qu'on trouve dans une salle de bain",
   "theme": "maison",
   "sauf": "AFHIJNOV"
  },
  {
   "id": "piece_maison",
   "nom": "Pièce ou endroit de la maison",
   "theme": "maison",
   "sauf": "AFHILMNOR"
  },
  {
   "id": "meuble",
   "nom": "Meuble ou objet de déco",
   "theme": "maison",
   "sauf": "DHIJNO"
  },
  {
   "id": "appareil",
   "nom": "Appareil électrique",
   "theme": "maison",
   "sauf": "DEHJN"
  },
  {
   "id": "corvee",
   "nom": "Tâche ménagère ou corvée",
   "theme": "maison",
   "sauf": "FGHIJMO"
  },
  {
   "id": "grenier",
   "nom": "Chose qu'on retrouve dans un grenier ou une cave",
   "theme": "maison"
  },
  {
   "id": "outil",
   "nom": "Outil de bricolage ou de jardin",
   "theme": "bricolage",
   "sauf": "ADFGHIJLNOV"
  },
  {
   "id": "jardin",
   "nom": "Chose qu'on trouve dans un jardin",
   "theme": "bricolage",
   "sauf": "DEIJNO"
  },
  {
   "id": "materiau",
   "nom": "Matériau de construction ou de bricolage",
   "theme": "bricolage",
   "sauf": "DHIJNOR"
  },
  {
   "id": "travaux",
   "nom": "Travaux à faire dans une maison",
   "theme": "bricolage",
   "sauf": "EFGHJLNOS"
  },
  {
   "id": "garage",
   "nom": "Chose qu'on trouve dans un garage",
   "theme": "bricolage"
  },
  {
   "id": "lieu_ville",
   "nom": "Lieu ou bâtiment d'une ville",
   "theme": "ville",
   "sauf": "DNV"
  },
  {
   "id": "commerce",
   "nom": "Commerce ou boutique (boulangerie, fleuriste…)",
   "theme": "ville",
   "sauf": "DHIJNRV"
  },
  {
   "id": "rue",
   "nom": "Chose qu'on voit dans la rue",
   "theme": "ville",
   "sauf": "DEGHJNO"
  },
  {
   "id": "queue",
   "nom": "Lieu où l'on fait la queue",
   "theme": "ville",
   "sauf": "EFHIJLNORV"
  },
  {
   "id": "sortie",
   "nom": "Lieu où l'on sort le soir",
   "theme": "ville",
   "sauf": "AEGHIJLMNV"
  },
  {
   "id": "uniforme",
   "nom": "Métier où l'on porte un uniforme",
   "theme": "metiers",
   "sauf": "BELNORT"
  },
  {
   "id": "metier_riche",
   "nom": "Métier qui paie bien",
   "theme": "metiers",
   "sauf": "EGHJLORV"
  },
  {
   "id": "artisan",
   "nom": "Métier manuel ou artisan",
   "theme": "metiers",
   "sauf": "ADHILNOR"
  },
  {
   "id": "grade",
   "nom": "Chef, grade ou titre",
   "theme": "metiers",
   "sauf": "FHIJNOT"
  },
  {
   "id": "cv",
   "nom": "Qualité à mettre sur un CV",
   "theme": "metiers",
   "sauf": "BGIJLN"
  },
  {
   "id": "lieu_travail",
   "nom": "Lieu de travail",
   "theme": "metiers",
   "sauf": "DIJNPV"
  },
  {
   "id": "metier_sante",
   "nom": "Métier de la santé",
   "theme": "metiers",
   "sauf": "EFHJLT"
  },
  {
   "id": "cadeau",
   "nom": "Idée de cadeau",
   "theme": "fetes"
  },
  {
   "id": "noel",
   "nom": "Mot en rapport avec Noël",
   "theme": "fetes",
   "sauf": "AIO"
  },
  {
   "id": "deguisement",
   "nom": "Déguisement",
   "theme": "fetes",
   "sauf": "EGHJLORT"
  },
  {
   "id": "mariage",
   "nom": "Mot en rapport avec le mariage",
   "theme": "fetes",
   "sauf": "HJNOS"
  },
  {
   "id": "anniversaire",
   "nom": "Chose qu'on trouve à une fête d'anniversaire",
   "theme": "fetes",
   "sauf": "EHJLNOR"
  },
  {
   "id": "faire_fete",
   "nom": "Chose qu'on fait pendant une fête",
   "theme": "fetes"
  },
  {
   "id": "surnom",
   "nom": "Surnom affectueux",
   "theme": "famille",
   "sauf": "EFGHIJNORSV"
  },
  {
   "id": "compliment",
   "nom": "Mot doux ou compliment",
   "theme": "famille",
   "sauf": "HLNOPV"
  },
  {
   "id": "dispute",
   "nom": "Raison de se disputer en couple ou en famille",
   "theme": "famille"
  },
  {
   "id": "bebe",
   "nom": "Chose qu'on trouve dans une chambre de bébé",
   "theme": "famille",
   "sauf": "AEFGIJNORS"
  },
  {
   "id": "membre_famille",
   "nom": "Membre de la famille (ou de la belle-famille)",
   "theme": "famille",
   "sauf": "ADHIJLRV"
  },
  {
   "id": "prenom_ancien",
   "nom": "Prénom de grand-père ou de grand-mère",
   "theme": "famille"
  }
 ]
};
