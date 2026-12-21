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
