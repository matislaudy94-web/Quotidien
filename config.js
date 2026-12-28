// Configuration du prototype Quotidien.
// La clé ci-dessous est une clé PUBLIQUE Supabase (prévue pour être dans le navigateur).
// Elle ne donne accès à aucune table : seules les fonctions q_* (joueurs) et a_* (admin, protégées par un code) sont appelables.
window.QUOTIDIEN_CONFIG = {
  supabaseUrl: "https://xxadgyslanxfzzszsbab.supabase.co",
  supabaseKey: "sb_publishable_ANnBVBUMDUfcZrmmfEVtbw_B6Zo-8Jh",
  // Mode entraînement : "tous" (participants et démo), "demo" (démo seulement, le test reste limité à la grille du jour),
  // ou "aucun". Changer cette valeur change le produit testé : le noter dans le journal du README.
  entrainement: "tous",
  // Grilles bonus (3 par jour, après la grille du jour, participants seulement) : "tous" ou "aucun". Même remarque.
  bonus: "tous",
  // Notification de la grille du jour (un message chaque matin sur l'appareil du joueur qui l'a demandé, s'il a une
  // grille et n'est pas encore venu) : "tous", "essai" ou "aucun". Le bouton « Activer la notification » remplace alors
  // « Oui, je veux jouer la prochaine » dans « Rendez-vous demain », sur les appareils qui le permettent. Il faut que
  // sql/2026-12-22_notifications.sql soit appliqué et que la fonction « notif-quotidien » soit en ligne AVANT d'ouvrir.
  // Une notification est un rappel : elle change le produit testé et la lecture des retours (voir README).
  // 22/12/2026 : base et fonction en service ; "essai" = bouton visible sur les seuls appareils passés par ?essai=1.
  // « notificationCle » : clé publique d'envoi, donnée par la base une fois la fonction lancée
  // (select valeur from notif_reglages where cle = 'vapid_publique'). Vide : aucun bouton, quel que soit l'interrupteur.
  notification: "essai",
  notificationCle: "BEw3uWIQLFgIvvyoBtdiVCPcK-RxbXv_BUjIWCfRqsneLfUzCZCfObuG0gAb9HZnUVPdZ8JZoR3AKYbJqoqiU4s",
  // Défi express (jeu chronométré, groupes entre amis) : "tous", "demo" ou "aucun". Même remarque.
  defi: "tous",
  // Mini-jeu « Le mot intrus » : "tous", "demo" ou "aucun". Hors mesures du test (événements « minijeu » séparés).
  intrus: "tous",
  // Mini-jeu « Expression mystère » : "tous", "demo" ou "aucun". Hors mesures du test (événements « minijeu »).
  // Il rapporte de l'XP (+5 par expression trouvée la 1re fois), sans toucher aux statistiques de la grille du jour.
  expression: "tous",
  // Mini-jeu « Petit bac » (salons de 2 à 6 joueurs, chacun sur son téléphone) : "tous", "demo" ou "aucun".
  // Hors mesures du test (événements « minijeu »), aucune XP. Changer cette valeur change le produit testé : le noter
  // dans le journal du README. Le lien d'un salon (?bac=CODE) reste jouable par un visiteur qui ne participe pas au test.
  bac: "tous",
  // Mini-jeu « Petits chevaux » (partie rapide contre des robots, salons de 1 à 4 joueurs complétés par des robots) :
  // "tous", "essai", "demo" ou "aucun". Les salons et leurs parties vivent dans les fonctions c_* de la base (voir README).
  // Le lien d'un salon (?chevaux=CODE) reste jouable par un visiteur qui ne participe pas au test.
  // Ouvert à tout le monde le 22/12/2026. "essai" (valeur d'avant l'ouverture) : la carte n'apparaît que sur les appareils qui ont ouvert une
  // fois l'adresse du jeu avec ?essai=1, ou reçu un lien de salon ou un lien d'ami.
  chevaux: "tous",
  // Mini-jeu « Puissance 4 » (seul contre un robot à trois niveaux, ou duel contre un ami, avec ou sans chrono) : "tous",
  // "essai", "demo" ou "aucun". Les duels vivent dans les fonctions p4_* : sql/2026-12-22_puissance4.sql doit être appliqué
  // AVANT de publier. Contre le robot, rien ne passe par le serveur. Le lien d'un duel (?puissance=CODE) reste jouable par
  // un visiteur qui ne participe pas au test.
  puissance: "tous",
  // Mini-jeu « Ultimo » (jeu de cartes à défausser : partie rapide contre 1 à 5 robots, tables de 1 à 6 joueurs
  // complétées par des robots, règles au choix) : "tous", "essai", "demo" ou "aucun". Les tables vivent dans les fonctions
  // dc_* : sql/2026-12-22_derniere_carte.sql (appliqué à la base le 22/12/2026, « Contre ! » compris) ; sans lui, seule la partie rapide marche.
  // Le lien d'une table (?cartes=CODE) reste jouable par un visiteur qui ne participe pas au test.
  cartes: "tous",
  // Mini-jeu « Échecs » (seul contre 250 robots du plus faible au plus fort, duel contre un ami ou mini-tournoi de 3 à
  // 8 joueurs, sans chrono ou de 1 à 20 minutes par joueur, discussion dans le salon) : "tous", "essai", "demo" ou "aucun".
  // Les salons vivent dans les fonctions ec_* : sql/2026-12-22_echecs.sql doit être appliqué AVANT de publier ; sans lui,
  // seules les parties contre les robots marchent. Le lien d'un salon (?echecs=CODE) reste jouable par un visiteur qui ne
  // participe pas au test.
  echecs: "tous",
  // Mini-jeu « Bataille navale » (règles classiques : cinq navires sur une grille de 10 × 10, un tir chacun son tour ;
  // seul contre un robot à trois niveaux, ou en duel avec un ami, avec ou sans chrono). Mêmes valeurs : "tous", "essai",
  // "demo" ou "aucun". Les duels vivent dans les fonctions bn_* : sql/2026-12-22_bataille_navale.sql (appliqué à la base le
  // 22/12/2026). Contre le robot, rien ne passe par le serveur. Le lien d'un duel (?navale=CODE) reste jouable par
  // un visiteur qui ne participe pas au test.
  navale: "tous",
  // Mini-jeu « Dames » (le jeu de dames joué en France : 100 cases, prise obligatoire, dames qui prennent de loin ; seul
  // contre un robot à trois niveaux, ou en duel avec un ami, avec ou sans chrono). Mêmes valeurs : "tous", "essai", "demo"
  // ou "aucun". Les duels vivent dans les fonctions dm_* : sql/2026-12-23_dames.sql doit être appliqué AVANT de publier ;
  // sans lui, seules les parties contre le robot marchent. Le lien d'un duel (?dames=CODE) reste jouable par un visiteur
  // qui ne participe pas au test.
  dames: "tous",
  // Mini-jeu « Passe-couleur » (jeu d'adresse : une bille bondit à chaque toucher et ne traverse que les obstacles de sa
  // couleur ; 12 niveaux au chrono, trois défis express, ou une course à deux en direct avec un ami). Mêmes valeurs :
  // "tous", "essai", "demo" ou "aucun". Les courses entre amis vivent dans les fonctions pc_* : sql/2026-12-23_passe_couleur.sql
  // doit être appliqué AVANT de publier ; sans lui, seuls les niveaux et les défis en solo marchent. Le lien d'une course
  // (?couleur=CODE) reste jouable par un visiteur qui ne participe pas au test.
  couleur: "tous",
  // Mini-jeu « Yams » (cinq dés, trois lancers, treize cases : contre un robot à trois niveaux, ou à une table de 2 à 4
  // amis où le serveur lance les dés). Mêmes valeurs : "tous", "essai", "demo" ou "aucun". Les tables entre amis vivent
  // dans les fonctions ym_* : sql/2026-12-23_yams.sql doit être appliqué avant. Fermé, le lien d'une table
  // (?yams=CODE) reste jouable par un visiteur qui ne participe pas au test.
  yams: "tous",
  // Mini-jeu « Le mot mystère » (un mot de 5 à 7 lettres à deviner en 6 essais : le mot du jour, le même pour tout le
  // monde, puis des mots libres). Mêmes valeurs : "tous", "essai", "demo" ou "aucun". Rien ne passe par le serveur : tout
  // reste dans le navigateur. Hors mesures du test (événements « minijeu »), aucune XP. C'est un rendez-vous quotidien de
  // plus : changer cette valeur change le produit testé, le noter dans le journal du README.
  mystere: "tous",
  // Sudoku (une grille du jour, la même pour tout le monde, et 2 500 grilles de la plus facile à la plus dure). Mêmes valeurs : "tous",
  // "essai" (seulement les appareils qui ont ouvert le site une fois avec ?essai=1), "demo" ou "aucun". Rien ne passe par le
  // serveur : tout reste dans le navigateur. Hors mesures du test (événements « minijeu »), aucune XP.
  sudoku: "essai",
  // Mini-jeu « Mots cachés » (un mot court caché dans un mot plus long : un animal, une couleur, une ville… ; 6 mots par
  // série, un seul essai par mot). Mêmes valeurs : "tous", "essai", "demo" ou "aucun". Rien ne passe par le serveur : tout
  // reste dans le navigateur. Hors mesures du test (événements « minijeu »), aucune XP.
  caches: "tous",
  // Mini-jeu « Szpaki » (le jeu du 11 : on joue une carte qui fait 11 avec des cartes du centre pour les ramasser,
  // premier à 21 points ; contre 1 à 3 robots à trois niveaux). Mêmes valeurs : "tous", "essai", "demo" ou "aucun".
  // Tout se joue sur l'appareil : rien n'est envoyé au serveur, aucun fichier SQL. Pas de partie entre amis pour l'instant.
  szpaki: "tous",
  // Mini-jeu « Bataille » (le jeu de cartes : chacun retourne une carte, la plus forte ramasse tout ; à égalité, bataille ;
  // contre 1 à 3 robots, avec 32 ou 52 cartes). Mêmes valeurs : "tous", "essai", "demo" ou "aucun". Tout se joue sur
  // l'appareil : rien n'est envoyé au serveur, aucun fichier SQL. Pas de partie entre amis pour l'instant.
  bataille: "tous",
  // Jeu « Faux-semblant » (entre amis seulement, de 3 à 10 joueurs : tous ont le même mot, sauf les infiltrés ; un indice
  // chacun, une discussion, un vote). Mêmes valeurs : "tous", "essai", "demo" ou "aucun". La base doit avoir reçu
  // sql/2026-12-25_faux_semblant.sql, puis la banque de mots (dépôt privé quotidien-contenu, dossier faux_semblant).
  semblant: "essai",
  // Jeu « Coup de crayon » (entre amis seulement, de 2 à 8 joueurs : l'un dessine un mot au doigt, les autres le devinent en
  // direct). Mêmes valeurs : "tous", "essai", "demo" ou "aucun". La base doit avoir reçu sql/2026-12-26_coup_de_crayon.sql,
  // puis la banque de mots (dépôt privé quotidien-contenu, dossier coup_de_crayon).
  crayon: "tous",
  // Jeu « Quiz éclair » (seul, de 2 à 12 joueurs, ou en équipes : une note de 1 à 10 sur un thème, puis la question de ce
  // niveau). Mêmes valeurs : "tous", "essai", "demo" ou "aucun". La base doit avoir reçu sql/2026-12-27_quiz_eclair.sql, puis
  // la banque de questions (dépôt privé quotidien-contenu, dossier quiz_eclair) : sans elle, aucune partie ne part.
  quiz: "tous",
  // Jeu « Où ça ? » (seul, de 2 à 12 joueurs, ou en équipes : placer une ville ou un monument sur une carte sans noms). Mêmes
  // valeurs : "tous", "essai", "demo" ou "aucun". La base doit avoir reçu sql/2026-12-28_ou_ca.sql, puis la liste des lieux
  // (dépôt privé quotidien-contenu, dossier ou_ca) : sans elle, aucune partie ne part.
  lieux: "tous",
  // Jeu « Poker » (Texas Hold'em en jetons fictifs, de 1 à 6 joueurs : contre des robots, ou à une table entre amis). Mêmes
  // valeurs : "tous", "essai", "demo" ou "aucun". Pour les tables entre amis, la base doit avoir reçu sql/2026-12-27_poker.sql.
  poker: "tous",
  // Liste d'amis (qui est en ligne, demandes, invitations en un geste) : "tous", "essai", "demo" ou "aucun". Sur "aucun",
  // plus aucun signe de vie n'est envoyé et la liste disparaît de l'onglet Amis ; les jeux continuent de marcher par lien et
  // par code. À garder sur la même valeur que « chevaux ».
  amis: "tous",
  // Comptes (nom d'utilisateur et mot de passe, pour retrouver son profil partout) : "tous", "essai" ou "aucun".
  // La base doit avoir reçu sql/2026-12-25_comptes.sql avant. Sur "aucun", plus de panneau ; un compte déjà ouvert continue.
  comptes: "tous",
  // Direct entre deux téléphones (direct.js) : "aucun" le coupe, les parties restent alors lues à intervalle régulier.
  direct: "tous",
  // Site gardé sur le téléphone, pour s'ouvrir aussitôt (sw.js) : "tous" ou "aucun". Sur "aucun", ce qui était gardé est effacé
  // à la visite suivante et tout repasse par le réseau.
  memoire: "tous",
  // Discussion dans les salons de petits chevaux (les joueurs du salon s'écrivent ; le serveur remplace les insultes par
  // des étoiles) : "tous" = partout où les petits chevaux sont visibles, "aucun" = pas de discussion.
  tchat: "tous",
  // Conversations entre amis (onglet Amis : messages gardés, à deux ou en groupe, parties lancées dedans) : "tous", "essai",
  // "demo" ou "aucun". Demande la liste d'amis et sql/2026-12-22_conversations.sql ; sans ce fichier, elles restent cachées.
  conversations: "tous",
  // Personnage du joueur (avatar en haut à droite dès la première visite, modifiable dans la progression, un objet
  // gagné à chaque niveau) : "tous", "demo" ou "aucun". Rien n'est envoyé au serveur, aucune XP. Changer cette valeur
  // change le produit testé : le noter dans le journal du README.
  avatar: "tous",
  // Grille servie par le serveur : false = la grille du jour vient de grilles.js, comme depuis le début (solutions lisibles
  // dans le navigateur). true = le jeu demande la grille du jour au serveur (fonction q_grille) ; si elle est dans la table
  // grilles_serveur, seuls ses 16 mots sont envoyés et chaque essai est jugé par le serveur (q_essai, q_indice) : la
  // solution n'arrive qu'après une réussite. Une grille absente de cette table reste jouée en local.
  // Allumé le 16/11/2026 : le SQL est appliqué ; les grilles du dépôt de contenu sont servies depuis grilles_serveur.
  // Retour arrière : remettre false et publier (les grilles du serveur ne sont alors plus jouables).
  grilleServeur: true,
};
