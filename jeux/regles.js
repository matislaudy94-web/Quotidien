// Règles détaillées de chaque jeu : ce que le joueur voit et touche. Chargé à la demande par index.html (« Jeux chargés à la demande »), dont il partage les noms.
"use strict";

  // ---------- Règles détaillées de chaque jeu (23/12/2026, retour du fondateur) ----------
  // « Expliquer les règles de tous les jeux, même pour les personnes qui ne connaissent pas. » L'accueil de chaque jeu
  // garde ses quelques lignes ; un bouton « Règles du jeu » y ouvre une fenêtre qui reprend tout depuis le début : le but,
  // le déroulement pas à pas, les points, comment on gagne, des astuces pour débuter. Le « ? » de l'en-tête ouvre la même
  // fenêtre pendant une partie. Les textes décrivent les règles réellement jouées ici (voir le README de chaque jeu) :
  // toute règle modifiée dans un jeu est à reporter dans ce bloc. Rien n'est enregistré (aucun événement).
  // Un bloc = [titre, lignes, numéroté ?]. Les chiffres qui existent ailleurs dans le code sont lus, pas recopiés.
  const rjEx = (t) => `<span class="rj-ex">Exemple : ${t}</span>`;
  const REGLES_JEUX = {
    defi: () => ({ ico: "⚡", nom: "Défi express",
      but: "Aller le plus loin possible, palier après palier, avant que le chrono tombe à zéro.",
      blocs: [
        ["Comment on joue", [
          `Des mots sont mélangés à l'écran. Ils appartiennent à <b>2, 3 ou 4 catégories</b>.${rjEx("POMME, POIRE, ROUGE, VERT : deux fruits et deux couleurs.")}`,
          "<b>Touche, l'un après l'autre, les mots d'une même catégorie.</b> Il n'y a rien à valider : dès que le groupe est complet, le jeu vérifie tout seul.",
          "Quand tous les groupes sont trouvés, le <b>palier</b> est réussi : de nouveaux mots arrivent."], true],
        ["Le chrono", [
          "Tu as <b>30 secondes pour toute la partie</b>, pas 30 secondes par palier.",
          "Chaque groupe trouvé te <b>rend 2 secondes</b>. Chaque erreur t'en <b>retire 2</b>.",
          "Le chrono ne s'arrête pas si tu quittes l'écran. À zéro, la partie est finie."]],
        ["Les paliers", [
          "Ils grandissent : 2 groupes de 2 mots au début, jusqu'à 4 groupes de 3 mots. Il y a 30 paliers.",
          "Ton score, c'est le <b>nombre de paliers réussis</b>. À égalité, le plus rapide passe devant.",
          "Les mots sont tirés au hasard : chaque partie est différente."]],
        ["Avec des amis", [
          "« Créer un groupe » donne un code à envoyer à tes amis (2 à 6 joueurs).",
          "À chaque manche, tout le monde joue <b>les mêmes mots, en même temps</b>. Le meilleur marque le plus de points."]],
        ["Astuces pour débuter", [
          "Commence par la catégorie que tu reconnais tout de suite : les mots qui restent forment les autres groupes.",
          "Ne touche pas au hasard : une erreur te coûte autant qu'un groupe te rapporte."]]] }),

    expression: () => ({ ico: "💬", nom: "Expression mystère",
      but: "Retrouver le mot qui manque dans des expressions françaises.",
      blocs: [
        ["Comment on joue", [
          "Une expression s'affiche avec un <b>trou</b>, par exemple « Avoir la tête dans les ______ ».",
          "Un <b>indice</b> t'explique ce que l'expression veut dire, et <b>4 mots</b> te sont proposés.",
          "Touche le mot qui te semble bon : il s'inscrit dans le trou. Tu peux <b>changer d'avis</b> autant que tu veux.",
          "Touche <b>Valider</b>. Le jeu te dit si c'est juste, te montre l'expression complète, son sens et un exemple."], true],
        ["Une partie", [
          `<b>${EX.TAILLE} expressions</b>, de plus en plus difficiles.`,
          "Pas de chrono : prends ton temps. Une partie dure 2 à 4 minutes.",
          "Une seule réponse par expression : une fois validée, on ne revient pas en arrière."]],
        ["Les points", [
          `Ton score est sur ${EX.TAILLE}, et ton meilleur score est gardé.`,
          `<b>+${PROG.BAREME.expression} XP</b> pour chaque expression trouvée pour la première fois. La retrouver plus tard ne rapporte plus d'XP.`]],
        ["Astuces pour débuter", [
          "Lis bien l'indice : il donne le sens de l'expression, pas le mot.",
          "Dis l'expression dans ta tête avec chaque proposition : la bonne « sonne » souvent juste."]]] }),

    intrus: () => ({ ico: "🔎", nom: "Le mot intrus",
      but: "Parmi quatre mots, trouver celui qui ne va pas avec les trois autres.",
      blocs: [
        ["Comment on joue", [
          `<b>4 mots</b> s'affichent. Trois ont un point commun, le quatrième est l'<b>intrus</b>.${rjEx("CHAT, CHIEN, LAPIN, TULIPE. L'intrus est TULIPE : ce n'est pas un animal.")}`,
          "<b>Touche l'intrus.</b> Attention, la réponse est prise tout de suite : il n'y a pas de deuxième essai.",
          "Le jeu te dit si c'est juste et t'explique le point commun des trois autres.",
          "Touche « Question suivante » quand tu es prêt."], true],
        ["Une série", [
          `<b>${IN.TAILLE_SERIE} questions</b>, de plus en plus difficiles.`,
          "Pas de chrono : tu as tout ton temps pour réfléchir."]],
        ["Les points", [
          `Un score sur ${IN.TAILLE_SERIE}, ton record, et des trophées à gagner (par exemple en réussissant un sans-faute).`,
          "Une série finie rapporte de l'XP, comme les autres jeux : le barème est dans l'onglet Progression."]],
        ["Astuces pour débuter", [
          "Cherche d'abord ce que <b>trois</b> mots ont en commun : l'intrus se montre tout seul.",
          "Lis la consigne au-dessus des mots. Le point commun n'est pas toujours le sens : c'est parfois la <b>forme</b> du mot (un mot caché dedans, les mêmes lettres dans un autre ordre…)."]]] }),

    bac: () => ({ ico: "🔤", nom: "Petit bac",
      but: "Trouver, pour chaque colonne, un mot qui commence par la lettre tirée au sort, et marquer plus de points que les autres.",
      blocs: [
        ["Avant de jouer", [
          "Le petit bac se joue <b>à plusieurs, de 2 à 6</b>, chacun sur son téléphone, dans la même pièce ou à distance.",
          "« Créer un salon » donne un <b>code</b> : envoie-le à tes amis, ils le tapent dans « J'ai un code ».",
          "Vous choisissez ensemble les <b>colonnes</b> (Prénom, Animal, Métier, Pays, Ville… de 3 à 8). L'hôte choisit le nombre de manches et leur durée.",
          "La partie démarre quand <b>tout le monde est prêt</b>."], true],
        ["Une manche", [
          "Une <b>lettre</b> est tirée au sort : elle s'affiche chez tout le monde en même temps.",
          `Écris dans chaque colonne <b>un mot qui commence par cette lettre</b>.${rjEx("lettre B. Prénom : Bruno. Animal : Baleine. Pays : Belgique.")}`,
          "Le premier qui a tout rempli peut dire <b>STOP</b> : il reste alors 3 secondes aux autres. Sinon, la manche s'arrête à la fin du chrono."], true],
        ["Les points", [
          "<b>2 points</b> si tu es le seul à avoir écrit ce mot.",
          "<b>1 point</b> si un autre joueur a écrit le même.",
          "<b>0 point</b> pour une case vide, une lettre toute seule, ou un mot qui ne commence pas par la lettre.",
          "Les points se comptent tout seuls. Une réponse te paraît fausse ? Aux résultats, <b>touche-la</b> : elle est annulée si plus de la moitié des autres joueurs la touchent aussi."]],
        ["Comment on gagne", [
          "On additionne les points de toutes les manches. À égalité, le plus rapide à écrire passe devant.",
          "Pas d'amis sous la main ? « S'entraîner seul » te fait jouer contre le chrono."]],
        ["Astuces pour débuter", [
          "Cherche des mots <b>originaux</b> : un mot que personne d'autre n'a trouvé vaut le double.",
          "Remplis d'abord les colonnes faciles, puis reviens sur les autres."]]] }),

    chevaux: () => ({ ico: "🐴", nom: "Petits chevaux",
      but: "Faire faire le tour du plateau à tous tes chevaux et les rentrer à la maison, au centre, avant les autres joueurs.",
      blocs: [
        ["Comment on joue", [
          "Chacun son tour, on <b>lance le dé</b> : touche-le.",
          "Tes chevaux attendent à l'<b>écurie</b>. Pour en sortir un, il faut faire <b>1 ou 6</b> : il se pose sur ta case de départ.",
          "Ensuite, un cheval <b>avance du nombre de cases</b> indiqué par le dé, dans le sens du parcours.",
          "Si plusieurs de tes chevaux peuvent bouger, <b>touche celui que tu veux</b>. S'il n'y en a qu'un, il avance tout seul. Si aucun ne peut bouger, c'est au joueur suivant."], true],
        ["Rejouer", [
          "Un <b>6</b> te fait rejouer. Mais trois 6 de suite, et tu passes ton tour.",
          "Tu rejoues aussi quand tu prends un cheval adverse, et quand un de tes chevaux arrive à la maison."]],
        ["Prendre un cheval", [
          "Si ton cheval s'arrête sur la case d'un cheval adverse, celui-ci <b>retourne à son écurie</b> : il lui faudra de nouveau un 1 ou un 6 pour sortir.",
          "Les cases de départ et les cases à <b>étoile</b> sont des abris : personne n'y est pris."]],
        ["Rentrer à la maison", [
          "Après un tour complet du plateau, ton cheval monte dans le <b>couloir de ta couleur</b>. Là, plus personne ne peut le prendre.",
          "Pour entrer à la maison, il faut faire le <b>nombre exact</b>."]],
        ["Comment on gagne", [
          "Le premier qui rentre <b>tous ses chevaux</b> a gagné (2 ou 4 chevaux chacun, selon la partie choisie)."]],
        ["Avec qui", [
          "« Partie rapide » : seul contre 1 à 3 robots.",
          "« Créer un salon » : de 2 à 4 joueurs, chacun sur son téléphone. Les places vides sont tenues par des robots."]],
        ["Astuces pour débuter", [
          "Sors plusieurs chevaux : tu auras plus de choix à chaque lancer.",
          "Un adversaire juste derrière toi ? Arrête-toi sur une case à étoile.",
          "Un cheval adverse à 6 cases ou moins devant le tien : tu as une chance de le prendre."]]] }),

    puissance: () => ({ ico: ICO_P4, nom: "Puissance 4",
      but: "Être le premier à aligner 4 jetons de ta couleur.",
      blocs: [
        ["Comment on joue", [
          "Le plateau est debout : <b>7 colonnes</b> et 6 rangées. Tu as une couleur, ton adversaire l'autre.",
          "Chacun son tour, on lâche <b>un jeton</b> dans une colonne : touche la colonne.",
          "Le jeton <b>tombe tout en bas</b>, ou se pose sur le dernier jeton de la colonne. On ne choisit pas la hauteur.",
          "Une colonne pleine ne reçoit plus de jeton."], true],
        ["Comment on gagne", [
          "Avec <b>4 jetons de ta couleur alignés</b>, sans trou entre eux : à l'horizontale, à la verticale ou en diagonale.",
          "Si le plateau est plein sans alignement, c'est un match nul."]],
        ["Avec qui", [
          "Contre le <b>robot</b>, à trois niveaux : facile, moyen, difficile. Vous commencez chacun une partie sur deux.",
          "Contre un <b>ami</b>, chacun sur son téléphone : sans chrono (vous jouez quand vous voulez), ou avec 1 à 10 minutes par joueur. Au chrono, celui qui n'a plus de temps a perdu."]],
        ["Astuces pour débuter", [
          "Joue plutôt <b>au centre</b> : les colonnes du milieu permettent plus d'alignements.",
          "Avant chaque coup, regarde si l'adversaire a déjà 3 jetons alignés : si oui, <b>bloque-le</b>.",
          "Essaie de créer <b>deux menaces à la fois</b> : il ne pourra en parer qu'une.",
          "Méfie-toi du jeton qui « fait la marche » : ne joue pas sous une case où l'adversaire gagnerait en posant le sien juste au-dessus."]]] }),

    cartes: () => ({ ico: ICO_ULTIMO, nom: "Ultimo",
      but: "Être le premier à poser toutes ses cartes.",
      blocs: [
        ["Comment on joue", [
          "Chacun reçoit <b>7 cartes</b> (5 ou 9 si on change le réglage). Une carte est retournée au milieu de la table.",
          "À ton tour, pose une carte de la <b>même famille</b> (Soleil, Vague, Trèfle ou Lune) ou de la <b>même valeur</b> que la carte du dessus : touche-la.",
          "Tu ne peux rien poser ? <b>Pioche</b> une carte. Si elle peut se poser, tu choisis de la jouer ou de la garder. Puis c'est au joueur suivant."], true],
        ["Les cartes spéciales", [
          "<b>Blocage</b> : le joueur suivant passe son tour.",
          "<b>Demi-tour</b> : le jeu change de sens. À deux joueurs, tu rejoues.",
          "<b>+2</b> : le joueur suivant pioche 2 cartes et passe son tour.",
          "<b>Joker</b> : il se pose sur n'importe quelle carte, et tu choisis la famille à suivre.",
          "<b>Joker +4</b> : pareil, et le joueur suivant pioche 4 cartes et passe son tour."]],
        ["« Ultimo ! » et « Contre ! »", [
          "Dès que tu as posé ton avant-dernière carte, il ne t'en reste <b>qu'une</b> : touche vite <b>« Dire « Ultimo ! » »</b>.",
          "Si un autre joueur dit <b>« Contre ! »</b> avant toi, tu pioches 2 cartes.",
          "Toi aussi, tu peux dire « Contre ! » à un joueur qui n'a pas encore parlé. Dès que le joueur suivant a joué, c'est trop tard."]],
        ["Comment on gagne", [
          "Le premier qui n'a plus de carte gagne la <b>manche</b>.",
          "Le premier à 3 manches gagne la <b>partie</b> (1, 3, 5 ou 10 manches, au choix)."]],
        ["Les variantes, au choix avant la partie", [
          "<b>Cumul</b> : sur un +2 on peut poser un +2 (sur un +4, un +4). Le suivant pioche le total.",
          "<b>Pioche jusqu'à pouvoir jouer</b>, au lieu d'une seule carte.",
          "<b>7 et 0</b> : un 7 échange ta main avec le joueur de ton choix ; un 0 fait tourner toutes les mains.",
          "<b>Sans annonce</b> : pas de « Ultimo ! » à dire."]],
        ["Avec qui", [
          "« Partie rapide » : contre 1 à 5 robots.",
          "« Créer une table » : de 2 à 6 joueurs, chacun sur son téléphone. Personne ne voit les cartes des autres."]],
        ["Astuces pour débuter", [
          "Garde tes <b>jokers</b> pour la fin : ils te sortent de n'importe quelle situation.",
          "Ton voisin n'a plus qu'une ou deux cartes ? Fais-le piocher (+2) ou passer son tour (Blocage)."]]] }),

    echecs: () => ({ ico: "♟️", nom: "Échecs",
      but: "Mettre le roi adverse « échec et mat » : il est attaqué et n'a plus aucun moyen de s'échapper.",
      blocs: [
        ["Le plateau", [
          "64 cases. Chaque joueur a <b>16 pièces</b> : 1 roi, 1 dame, 2 tours, 2 fous, 2 cavaliers et 8 pions.",
          "Les <b>blancs commencent</b>. Ensuite, chacun joue un coup à tour de rôle : on ne passe jamais son tour."]],
        ["Comment bouge chaque pièce", [
          "<b>Le roi</b> : une seule case, dans toutes les directions.",
          "<b>La dame</b> : autant de cases qu'elle veut, en ligne droite ou en diagonale. C'est la pièce la plus forte.",
          "<b>La tour</b> : autant de cases qu'elle veut, tout droit (vers l'avant, l'arrière ou les côtés).",
          "<b>Le fou</b> : autant de cases qu'il veut, en diagonale. Il reste toute la partie sur la même couleur de case.",
          "<b>Le cavalier</b> : en « L », deux cases dans un sens puis une sur le côté. C'est la seule pièce qui saute par-dessus les autres.",
          "<b>Le pion</b> : il avance d'une case, droit devant lui (de deux cases, s'il veut, à son tout premier coup). Il ne recule jamais, et il prend autrement qu'il n'avance : <b>en diagonale</b>, une case devant lui.",
          "Sauf le cavalier, aucune pièce ne passe par-dessus une autre."]],
        ["Prendre", [
          "Une pièce prend en <b>s'arrêtant sur la case</b> d'une pièce adverse : celle-ci quitte le plateau.",
          "Prendre n'est jamais obligatoire."]],
        ["Échec, mat et pat", [
          "<b>Échec</b> : ton roi est attaqué (sa case devient rouge). Tu dois le sauver tout de suite : déplacer le roi, prendre la pièce qui l'attaque, ou placer une pièce entre les deux.",
          "<b>Échec et mat</b> : le roi est en échec et rien ne peut le sauver. La partie est finie.",
          "Tu n'as jamais le droit de jouer un coup qui laisse ton propre roi en échec.",
          "<b>Pat</b> : le joueur qui doit jouer n'est pas en échec, mais n'a plus aucun coup permis. C'est une partie nulle."]],
        ["Trois coups spéciaux", [
          "<b>La promotion</b> : un pion qui arrive sur la dernière rangée devient la pièce que tu choisis (presque toujours une dame).",
          "<b>Le roque</b> : une fois par partie, pour mettre ton roi à l'abri. Le roi fait deux cases vers une tour, et la tour passe de l'autre côté de lui. Il faut que ni le roi ni cette tour n'aient déjà bougé, que les cases entre eux soient vides, et que le roi ne soit pas en échec ni ne traverse une case attaquée. Pour roquer : touche ton roi, puis la case située deux cases à côté.",
          "<b>La prise en passant</b> : si un pion adverse avance de deux cases et se retrouve juste à côté de ton pion, tu peux le prendre au coup suivant, comme s'il n'avait avancé que d'une case."]],
        ["Les parties nulles", [
          "Le pat, plus assez de pièces pour faire mat, la même position trois fois, ou 50 coups de suite sans prise ni coup de pion.",
          "Contre un ami, on peut aussi proposer la nulle : il accepte ou il refuse."]],
        ["Dans Quotidien", [
          "Touche une pièce, puis sa case d'arrivée (ou fais-la glisser).",
          "Avec « <b>Coups possibles</b> » allumé, toucher une pièce montre où elle peut aller : un point sur les cases libres, un anneau rouge autour des pièces qu'elle peut prendre. C'est le meilleur moyen d'apprendre.",
          `Seul : <b>${ECX.NB_ROBOTS} robots</b>, du n° 1 (le plus faible, parfait pour débuter) au n° ${ECX.NB_ROBOTS}.`,
          "Entre amis : un duel à deux, ou un mini-tournoi de 3 à 8 joueurs."]],
        ["Astuces pour débuter", [
          "La valeur des pièces : pion 1, cavalier 3, fou 3, tour 5, dame 9. Évite d'échanger une pièce forte contre une plus faible.",
          "Avant chaque coup, vérifie que la pièce que tu déplaces ne peut pas être prise.",
          "Au début : avance un pion du centre, sors tes cavaliers et tes fous, puis mets ton roi à l'abri avec le roque."]]] }),

    navale: () => ({ ico: "🚢", nom: "Bataille navale",
      but: "Couler tous les navires de l'adversaire avant qu'il ne coule les tiens.",
      blocs: [
        ["Placer sa flotte", [
          "Chacun a une <b>grille de 10 cases sur 10</b>, que l'autre ne voit pas.",
          "Tu y places <b>5 navires</b> : un porte-avions (5 cases), un croiseur (4 cases), deux contre-torpilleurs (3 cases chacun) et un torpilleur (2 cases).",
          "Un navire se pose à l'horizontale ou à la verticale, jamais en diagonale.",
          "Deux navires <b>ne se touchent jamais</b>, même par un coin.",
          "Ici, une flotte est déjà placée au hasard : tu peux jouer tout de suite, déplacer un navire (fais-le glisser, ou touche-le puis touche la case où le mettre ; touche-le encore pour le tourner) ou toucher « Mélanger ». Puis « Flotte prête »."], true],
        ["Tirer", [
          "Touche une case de la grille adverse : le tir part aussitôt.",
          "<b>Touché ? Tu tires encore</b>, autant de fois que tu touches. À l'eau, c'est au tour de l'autre.",
          "Quand l'autre tire, ta flotte passe en grand : tu vois où tombent ses tirs.",
          "<b>« À l'eau »</b> : il n'y a rien sur cette case.",
          "<b>« Touché »</b> : tu as atteint un morceau de navire.",
          "<b>« Touché-coulé »</b> : toutes les cases de ce navire sont touchées, il coule.",
          "Autour d'un navire coulé, les cases s'éteignent toutes seules : il ne peut rien y avoir."]],
        ["Comment on gagne", [
          "Le premier qui coule <b>les 5 navires</b> adverses a gagné. Il n'y a pas de match nul."]],
        ["Avec qui", [
          "Contre le <b>robot</b>, à trois niveaux. Il ne voit jamais ta flotte : il cherche comme toi.",
          "Contre un <b>ami</b>, chacun sur son téléphone, sans chrono ou avec 3 à 10 minutes par joueur."]],
        ["Astuces pour débuter", [
          "Après un « touché », tire sur les cases voisines (au-dessus, en dessous, à gauche, à droite) pour trouver le sens du navire.",
          "Pour chercher, tire <b>une case sur deux</b>, comme sur un damier : aucun navire ne peut se cacher entre tes tirs.",
          "Ne range pas toute ta flotte au même endroit."]]] }),

    dames: () => ({ ico: ICO_DAMES, nom: "Dames",
      but: "Prendre toutes les pièces de l'adversaire, ou le bloquer pour qu'il ne puisse plus jouer.",
      blocs: [
        ["Le damier", [
          "<b>10 cases sur 10</b>. On ne joue que sur les cases foncées.",
          "Chacun a <b>20 pions</b>. Les blancs commencent, puis on joue chacun son tour.",
          "Ton camp est toujours en bas de l'écran."]],
        ["Avancer", [
          "Un pion avance d'<b>une case en diagonale</b>, vers l'avant, sur une case libre. Il ne recule pas."]],
        ["Prendre", [
          "Une pièce adverse est juste à côté de ton pion, en diagonale, et la case derrière elle est libre ? Ton pion <b>saute par-dessus</b> : elle est prise.",
          "<b>Prendre est obligatoire.</b> Et pour prendre, un pion peut sauter en avant comme en arrière.",
          "Si, après une prise, ta pièce peut encore prendre, elle <b>continue dans le même coup</b> : c'est une rafle.",
          "S'il y a plusieurs prises possibles, tu dois choisir celle qui prend <b>le plus de pièces</b>."]],
        ["La dame", [
          "Un pion qui termine son coup sur la <b>dernière rangée</b>, tout en haut, devient une dame : elle porte une couronne.",
          "La dame glisse d'<b>autant de cases qu'elle veut</b> en diagonale, en avant comme en arrière, et elle prend de loin."]],
        ["Comment on gagne", [
          "Quand ton adversaire n'a <b>plus de pièce</b>, ou qu'il ne peut <b>plus bouger</b>.",
          "La partie est nulle si la même position revient trois fois, ou après 25 coups chacun sans prise ni coup de pion. Contre un ami, on peut aussi proposer la nulle."]],
        ["Dans Quotidien", [
          "Les pièces qui peuvent jouer sont <b>entourées de jaune</b>. Quand une prise est possible, ce sont les seules.",
          "Touche une pièce, puis la case où elle va. Pour une rafle, touche les cases l'une après l'autre.",
          "Contre le robot (trois niveaux), ou contre un ami, chacun sur son téléphone."]],
        ["Astuces pour débuter", [
          "Garde tes pions <b>groupés</b> : un pion isolé se fait prendre.",
          "Ne vide pas trop vite ta dernière rangée : elle empêche l'adversaire de faire une dame.",
          "Avant de jouer, vérifie que ton coup n'offre pas une prise… ou une rafle."]]] }),

    couleur: () => ({ ico: ICO_COULEUR, nom: "Passe-couleur",
      but: "Faire monter la bille jusqu'en haut du parcours, en ne traversant que sa couleur.",
      blocs: [
        ["Comment on joue", [
          "<b>Touche l'écran</b> : la bille fait un bond vers le haut. Si tu ne touches pas, elle retombe. À toi de doser.",
          "Sur sa route, des <b>obstacles à quatre couleurs</b> tournent ou défilent. La bille ne traverse que la partie <b>de sa couleur</b>.",
          "Attends que la bonne couleur soit devant la bille, puis passe.",
          "Une <b>pastille</b> (un losange) donne à la bille une autre couleur : regarde bien laquelle avant l'obstacle suivant.",
          "La bille touche une autre couleur ? Elle éclate et repart du dernier <b>palier</b> franchi (il y en a un tous les trois obstacles)."], true],
        ["Si tu distingues mal les couleurs", [
          "Chaque couleur a aussi son <b>signe</b> (●, ▬, ○ ou ••), dessiné sur la bille, sur les obstacles et sur les pastilles."]],
        ["Les façons de jouer", [
          `<b>Les ${PCX.NIVEAUX.length} niveaux</b> : arrive en haut avant la fin du chrono. Une étoile si tu arrives à temps, deux sous le temps cible, trois sous le temps cible et sans aucun choc. Un niveau réussi ouvre le suivant.`,
          "<b>Les défis express</b> : monte le plus haut possible en 30 ou 60 secondes. « Sans filet » : pas de chrono, mais un seul choc et c'est fini.",
          "<b>La course contre un ami</b> : le même parcours, en même temps, chacun sur son téléphone. Le premier arrivé gagne, ou le plus haut à la fin du temps."]],
        ["Astuces pour débuter", [
          "Rien ne presse : reste sous l'obstacle avec de <b>petits touchers réguliers</b>, et passe quand ta couleur arrive.",
          "Un seul toucher bien placé vaut mieux que plusieurs coups précipités."]]] }),

    yams: () => ({ ico: ICO_YAMS, nom: "Yams",
      but: "Faire le plus de points avec cinq dés, en remplissant les 13 cases de ta feuille.",
      blocs: [
        ["Un tour", [
          "Touche « <b>Lancer les dés</b> » : les cinq dés roulent.",
          "Touche les dés que tu veux <b>garder</b>, puis relance les autres. Tu as droit à <b>deux relances</b> (trois lancers en tout). Tu peux t'arrêter avant.",
          "Choisis une <b>case libre</b> de ta feuille pour y noter tes dés. Chaque case libre affiche ce que tes dés y vaudraient : touche-la, puis « Noter ».",
          "Chaque case ne sert <b>qu'une fois</b>. Si tes dés ne vont nulle part, il faut quand même en remplir une : elle vaut 0, elle est barrée."], true],
        ["Les six cases du haut", [
          `<b>As, Deux, Trois, Quatre, Cinq, Six</b> : on additionne seulement les dés de cette valeur.${rjEx("avec 4, 4, 4, 2 et 1, la case « Quatre » vaut 12.")}`,
          "<b>Bonus</b> : avec 63 points ou plus sur ces six cases, tu gagnes 35 points de plus. 63, c'est trois dés de chaque valeur."]],
        ["Les combinaisons", [
          "<b>Brelan</b> : 3 dés identiques. Il vaut le total des cinq dés.",
          "<b>Carré</b> : 4 dés identiques. Il vaut le total des cinq dés.",
          "<b>Full</b> : 3 dés identiques et 2 autres identiques (5, 5, 5, 2, 2). Il vaut 25.",
          "<b>Petite suite</b> : 4 dés qui se suivent (2, 3, 4, 5). Elle vaut 30.",
          "<b>Grande suite</b> : 5 dés qui se suivent (1 à 5, ou 2 à 6). Elle vaut 40.",
          "<b>Yams</b> : 5 dés identiques. Il vaut 50.",
          "<b>Chance</b> : n'importe quels dés. Elle vaut leur total."]],
        ["Comment on gagne", [
          "Après <b>13 tours</b>, toutes les cases sont remplies : le plus grand total gagne. À égalité, match nul."]],
        ["Avec qui", [
          "Contre le <b>robot</b>, à trois niveaux.",
          "Entre <b>amis</b>, à une table de 2 à 4 joueurs, chacun sur son téléphone. C'est le serveur qui lance les dés : personne ne peut tricher."]],
        ["Astuces pour débuter", [
          "Vise le <b>bonus</b> : essaie d'avoir trois dés de chaque valeur dans les cases du haut.",
          "Garde la <b>Chance</b> pour un tour raté.",
          "Quand rien ne va, barre une case qui rapporte peu (l'As) ou très difficile (le Yams)."]]] }),

    mystere: () => ({ ico: ICO_MYSTERE, nom: "Le mot mystère",
      but: `Deviner un mot français de 5, 6 ou 7 lettres en ${MY.ESSAIS} essais au plus.`,
      blocs: [
        ["Comment on joue", [
          "Le nombre de cases te donne la <b>longueur du mot</b> à trouver.",
          "Écris un mot de cette longueur avec le clavier, puis valide. Ce doit être un <b>vrai mot</b> français.",
          "Chaque lettre de ton essai reçoit une <b>marque</b>. Sers-toi de ces marques pour ton essai suivant.",
          `Tu as <b>${MY.ESSAIS} essais</b>. Si tu ne trouves pas, le mot t'est donné à la fin.`], true],
        ["Les trois marques", [
          `${htmlCaseMy("A", "b", "rj-case")} <b>Bien placée</b> (carré vert) : la lettre est dans le mot, à cette place.`,
          `${htmlCaseMy("B", "m", "rj-case")} <b>Ailleurs</b> (rond cerclé d'orange) : la lettre est dans le mot, mais à une autre place.`,
          `${htmlCaseMy("C", "a", "rj-case")} <b>Absente</b> (carré sombre) : la lettre n'est pas dans le mot.`,
          `Exemple : le mot à trouver est POIRE, et tu écris PRUNE.<span class="rj-cases">${[["P", "b"], ["R", "m"], ["U", "a"], ["N", "a"], ["E", "b"]].map(([c, m]) => htmlCaseMy(c, m)).join("")}</span><span class="rj-ex">P et E sont à leur place. R est dans le mot, mais pas en deuxième. U et N n'y sont pas.</span>`,
          "Le clavier garde la marque de chaque lettre déjà essayée.",
          "Une lettre peut figurer deux fois dans un mot. Elle n'est marquée qu'autant de fois qu'elle s'y trouve."]],
        ["Les accents", [
          "Ils ne comptent pas : É vaut E, Ç vaut C. Le mot est rendu avec ses accents à la fin."]],
        ["L'indice", [
          `Bloqué ? Après ton ${MY.ESSAIS_AVANT_INDICE}e essai, tu peux toucher « Voir l'indice » : une phrase sur le sens du mot.`,
          "Ce n'est pas obligatoire, et le résultat dit si tu t'en es servi."]],
        ["Mot du jour et mots libres", [
          "<b>Le mot du jour</b> est le même pour tout le monde. Il ne se joue qu'<b>une fois</b> ; un nouveau mot arrive chaque jour à minuit. Quitté en route, il se reprend jusqu'à minuit.",
          "<b>La série</b> compte les jours de suite où tu as trouvé le mot du jour.",
          "<b>Les mots libres</b> : autant que tu veux, pour t'entraîner. Ils ne comptent pas pour la série."]],
        ["Astuces pour débuter", [
          "Commence par un mot qui contient plusieurs voyelles et des lettres courantes (E, A, I, R, S, T, N).",
          "Ne rejoue pas une lettre marquée absente.",
          "Une lettre « ailleurs » ? Garde-la, mais essaie-la à une autre place."]]] }),
    sudoku: () => ({ ico: ICO_SUDOKU, nom: "Sudoku",
      but: "Remplir la grille pour que chaque ligne, chaque colonne et chaque carré contienne tous les chiffres de 1 à 9.",
      blocs: [
        ["Comment on joue", [
          "La grille a 81 cases, rangées en <b>9 carrés</b> de 3 cases sur 3. Quelques chiffres sont déjà là : ils ne bougent pas.",
          "<b>Touche une case</b> vide : sa ligne, sa colonne et son carré s'éclairent, et les chiffres pareils aussi.",
          "<b>Touche un chiffre</b> en bas pour l'écrire. Le petit nombre dit combien il en reste à placer.",
          "La grille est réussie quand les 81 cases sont justes."], true],
        ["La seule règle", [
          "Un chiffre ne va qu'<b>une fois</b> dans chaque ligne, une fois dans chaque colonne et une fois dans chaque carré.",
          `Il n'y a <b>qu'une seule solution</b>, et elle se trouve toujours en réfléchissant, sans deviner. ${rjEx("il manque un seul chiffre dans une ligne, et tu y vois tous les autres sauf le 4 : c'est un 4.")}`]],
        ["Les erreurs", [
          "Un mauvais chiffre devient tout de suite <b>rouge, avec une croix</b>. Écris-en un autre par-dessus, ou efface-le.",
          "On ne perd jamais : tu peux te tromper autant que tu veux. Un bon chiffre, lui, ne bouge plus."]],
        ["Les quatre boutons", [
          "<b>Annuler</b> : revient sur ton dernier coup.",
          "<b>Effacer</b> : vide la case choisie.",
          "<b>Notes</b> : écris en petit les chiffres possibles. Ils s'effacent tout seuls quand le bon chiffre est placé à côté.",
          "<b>Indice</b> : remplit la case choisie, ou la plus facile à trouver. La grille compte, mais pas ton <b>record de temps</b>."]],
        ["Quelle grille choisir", [
          `<b>${SKX.TOTAL.toLocaleString("fr-FR")} grilles</b>, de la plus facile à la plus dure, en cinq niveaux : débutant, facile, moyen, difficile et expert. Chaque grille finie ouvre la suivante.`,
          "<b>Le sudoku du jour</b> est le même pour tout le monde, jusqu'à minuit : moyen, et difficile le dimanche. La <b>série</b> compte les jours de suite où tu l'as réussi.",
          "Tu peux quitter et reprendre : le <b>chrono s'arrête</b> quand tu pars. Une grille est gardée 24 heures."]],
        ["Astuces pour débuter", [
          "Commence par la ligne, la colonne ou le carré le plus rempli.",
          "Prends un chiffre très présent et cherche où il manque : touche-le dans la grille pour voir tous les autres.",
          "Quand une case n'a que deux chiffres possibles, écris-les en notes."]]] }),
    caches: () => ({ ico: ICO_CACHES, nom: "Mots cachés",
      but: "Débusquer des mots cachés : un mot court dans un mot plus long, ou des mots dans une grille de lettres mélangées.",
      blocs: [
        ["Le mot dans le mot : comment on joue", [
          "Un mot s'affiche, et une question te dit quoi chercher : un animal, une couleur, une ville…",
          `Le mot cherché se lit <b>lettre par lettre, d'un seul tenant</b>, à l'intérieur du mot affiché. ${rjEx("dans CHÂTAIGNE se cache un animal, le CHAT. Dans VAGABOND se cache un pays, le GABON.")}`,
          "Touche sa <b>première lettre</b>, puis sa <b>dernière</b>. Ou glisse le doigt de l'une à l'autre. Ton choix s'écrit sous le mot.",
          `Touche « Valider ». Attention : tu n'as qu'<b>un seul essai</b> par mot. Le bouton reste éteint tant que tu as choisi moins de ${MC.MIN_LETTRES} lettres.`,
          "La correction te montre où le mot se cachait, que tu l'aies trouvé ou non."], true],
        ["Une série", [
          `<b>${MC.TAILLE_SERIE} mots</b>, de plus en plus difficiles : d'abord cachés au début ou à la fin du mot, puis en plein milieu.`,
          "Chaque mot de la série a un thème différent.",
          `Pas de chrono : un score sur ${MC.TAILLE_SERIE}, et ton record.`]],
        ["Les accents", [
          "Ils ne comptent pas : É vaut E, Ç vaut C. Les cases sont écrites sans accent ; la correction rend le mot avec ses accents."]],
        ["L'indice", [
          "Bloqué ? « Combien de lettres ? » te donne la longueur du mot caché. Un indice par mot, jamais obligatoire.",
          "Il ne retire rien à ton score. Il est seulement signalé par une ampoule (💡) dans ton résultat."]],
        ["La grille de lettres : l'autre façon de jouer", [
          `Un carré de lettres bien mélangées, où se cachent <b>${MC.MOTS_GRILLE} mots d'un même thème</b>. Tu choisis le thème, ou le hasard.`,
          "<b>La liste des mots</b> est écrite au-dessus de la grille. Ou plus corsé, <b>des indices seulement</b> : « Le roi de la savane », à toi de penser à LION. Le nombre de lettres est donné ; touche un indice pour voir la première lettre.",
          "Les mots se lisent de gauche à droite, de haut en bas ou en diagonale, <b>jamais à l'envers</b>. Deux mots peuvent se croiser.",
          "Pour entourer un mot : touche sa première lettre puis sa dernière, ou glisse le doigt dessus.",
          "Le mot trouvé prend une couleur et se coche dans la liste. Un trait qui n'est pas un mot s'efface, sans rien te coûter.",
          "Aucun essai n'est compté : seul ton <b>temps</b> est donné à la fin, avec ton record."], true],
        ["Astuces pour débuter", [
          "Lis le mot lentement, syllabe par syllabe : le mot caché s'entend souvent avant de se voir.",
          "Regarde d'abord le début et la fin du mot : c'est là que se cachent les plus faciles.",
          "Dans la grille, cherche une lettre rare du mot (K, Z, X, Q, Y), puis regarde autour d'elle."]]] }),
    szpaki: () => ({ ico: ICO_SZPAKI, nom: "Szpaki",
      but: `Ramasser des cartes en faisant 11, pour marquer des points manche après manche : le premier à ${SZX.CIBLE} points gagne.`,
      blocs: [
        ["Une manche", [
          "On joue avec un jeu de <b>52 cartes</b>, de 2 à 4 joueurs. Au début : <b>4 cartes au centre</b>, face visible, et <b>4 cartes par joueur</b>.",
          "Chacun son tour, on joue <b>une carte</b> de sa main : soit elle ramasse des cartes du centre, soit elle y reste.",
          "Quand tout le monde a joué ses 4 cartes, chacun en reçoit <b>4 nouvelles</b>. Rien n'est ajouté au centre.",
          "On continue jusqu'à la fin de la pioche. Le <b>dernier joueur à avoir fait une prise</b> ramasse alors ce qui reste au centre.",
          "Celui qui commence <b>change à chaque manche</b>."], true],
        ["Faire 11", [
          "L'<b>As vaut 1</b>, les cartes de 2 à 10 valent leur nombre.",
          `Ta carte ramasse une ou plusieurs cartes du centre si, avec elle, elles font <b>exactement 11</b>.${rjEx("un 6 prend un 5. Un 3 prend un 8, ou un 5 et un 3, ou un 2 et deux 3.")}`,
          "S'il y a <b>plusieurs façons</b> de faire 11, tu en choisis <b>une seule</b> : touche une étiquette, ou les cartes du centre une à une.",
          "Si rien ne fait 11, ta carte est <b>posée au centre</b>. Une carte qui peut prendre prend toujours.",
          "Dans l'appli : touche une carte de ta main. Ce qu'elle peut prendre s'allume, et le bouton dit ce qui va se passer."]],
        ["Les figures", [
          "<b>Valet</b> : il ramasse <b>toutes les cartes de l'As au 10</b> du centre, d'un coup. Mais s'il y a déjà un Valet au centre, il ne prend que le ou les Valets.",
          "<b>Dame</b> : elle prend <b>une seule</b> Dame du centre. S'il y en a deux, tu choisis laquelle.",
          "<b>Roi</b> : il prend <b>un seul</b> Roi du centre. S'il y en a deux, tu choisis lequel.",
          "Une figure qui n'a rien à prendre est posée. Les figures ne comptent jamais dans une somme de 11."]],
        ["Les points d'une manche", [
          "Le <b>plus de cartes</b> ramassées : 2 points.",
          "Le <b>plus de trèfles</b> : 1 point.",
          "Le <b>2 de pique</b> : 1 point. Le <b>10 de carreau</b> : 1 point. Ces deux cartes ont un liseré doré.",
          "Soit <b>5 points par manche</b>, jamais plus.",
          `<b>À égalité</b>, les premiers se partagent les points.${rjEx("26 cartes chacun à deux joueurs : 1 point chacun au lieu de 2. Autant de trèfles à deux : un demi-point chacun.")}`]],
        ["Comment on gagne", [
          `Les points s'ajoutent de manche en manche. Le premier qui atteint ou dépasse <b>${SZX.CIBLE} points</b> gagne la partie.`,
          `Avant de commencer, tu peux choisir un autre but : <b>${SZX.CIBLES.filter(c => c !== SZX.CIBLE).join(", ").replace(/, ([^,]*)$/, " ou $1")} points</b>. Le but de la partie en cours est écrit à côté de chaque score.`]],
        ["Avec qui", [
          "Contre <b>1 à 3 robots</b>, à trois niveaux. Ils ne voient jamais tes cartes. Ta partie est gardée 24 heures : tu peux la quitter et la reprendre.",
          "Entre <b>amis</b>, à une table de 2 à 4 joueurs, chacun sur son téléphone. C'est le serveur qui bat et donne les cartes : personne ne voit la main des autres.",
          "Entre amis, si tu ne joues pas à temps, le serveur joue une carte pour toi. Si tu abandonnes à trois ou quatre, la partie continue sans toi."]],
        ["Astuces pour débuter", [
          "Garde ton Valet pour un centre bien garni : il ramasse tout.",
          "Surveille le 2 de pique et le 10 de carreau : un point chacun, sans partage possible.",
          "Avant de poser une carte, regarde ce qu'elle laisse au joueur suivant : un 5 au centre attend un 6.",
          "En fin de manche, la dernière prise ramasse tout le centre : essaie de la faire."]]] }),
    bataille: () => ({ ico: ICO_BATAILLE, nom: "Bataille",
      but: "Ramasser toutes les cartes : le dernier joueur à en avoir gagne la partie.",
      blocs: [
        ["Le principe", [
          "On joue de 2 à 4 joueurs, avec un jeu de <b>52 cartes</b>, ou de <b>32 cartes</b> (du 7 à l'As) pour une partie plus courte.",
          "Toutes les cartes sont <b>distribuées face cachée</b>, une par une. Chacun garde son tas devant lui, sans le regarder.",
          "En même temps, chacun <b>retourne la carte du dessus</b> de son tas.",
          "La <b>plus forte</b> ramasse toutes les cartes posées. Elles vont <b>sous son tas</b>, sans être mélangées."], true],
        ["La force des cartes", [
          "De la plus forte à la plus faible : <b>As</b>, <b>Roi</b>, <b>Dame</b>, <b>Valet</b>, puis 10, 9, 8, 7, 6, 5, 4, 3 et 2.",
          `La <b>couleur ne compte pas</b> : un Roi de pique et un Roi de cœur sont égaux.${rjEx("un Valet bat un 10. Un As bat un Roi. Un 3 bat un 2.")}`]],
        ["Bataille !", [
          "Si les plus fortes cartes sont <b>égales</b>, il y a <b>bataille</b> entre les joueurs à égalité, et seulement eux.",
          "Chacun d'eux pose <b>une carte face cachée</b>, puis <b>en retourne une autre</b> par-dessus.",
          `La plus forte de ces nouvelles cartes <b>ramasse tout</b> : les cartes du pli, les cartes cachées et les cartes de la bataille.${rjEx("deux 9. Chacun pose une carte cachée, puis retourne : un Roi et un 4. Le Roi ramasse les 6 cartes.")}`,
          "Encore égalité ? <b>Nouvelle bataille</b> : une carte cachée, une carte retournée, et ainsi de suite.",
          "À trois ou quatre, la carte d'un joueur qui n'est pas dans la bataille reste en jeu : elle ira au gagnant de la bataille."]],
        ["Quand un joueur manque de cartes", [
          "Un joueur en bataille à qui il ne reste <b>qu'une carte</b> la retourne directement, sans carte cachée.",
          "S'il ne lui en reste <b>aucune</b>, il perd la bataille : les autres la finissent sans lui.",
          "Un joueur qui n'a <b>plus de cartes</b> est éliminé."]],
        ["Comment on gagne", [
          "Le <b>dernier joueur à avoir des cartes</b> gagne la partie : il les a toutes ramassées.",
          "Si tu n'as plus de cartes alors que des robots jouent encore, ils finissent la partie entre eux et tu vois le classement."]],
        ["Contre les robots", [
          "Contre <b>1 à 3 robots</b>. Ils n'ont pas de niveau : à la bataille, <b>personne ne choisit ses cartes</b>, c'est le hasard qui décide.",
          "Ta partie est gardée 24 heures : tu peux la quitter et la reprendre."]],
        ["Entre amis", [
          "Crée une <b>table de 2 à 4 joueurs</b> et envoie le lien ou le code, ou invite un ami depuis votre conversation. La partie commence quand la table est pleine ; l'hôte peut la lancer avant.",
          "Chacun touche <b>« Retourner »</b> : les cartes se retournent <b>quand tout le monde l'a fait</b>. Une coche montre qui a déjà retourné.",
          "Tu as <b>10 secondes</b>. Passé ce délai, le jeu <b>retourne tes cartes à ta place</b> pour ne pas bloquer les autres, jusqu'à ce que tu touches <b>« Reprendre la main »</b>.",
          "Si un joueur <b>abandonne</b>, ses cartes sont remises en jeu : le gagnant du pli suivant les ramasse. À deux, l'autre joueur gagne.",
          "À la fin, <b>« Rejouer »</b> relance une partie avec les mêmes joueurs dès que tout le monde l'a touché. La table <b>compte les victoires</b> de chacun.",
          "Tu peux avoir <b>plusieurs tables</b> en même temps : elles sont dans « Mes tables »."]],
        ["Dans l'appli", [
          "Touche <b>ton tas</b> ou le bouton <b>« Retourner ma carte »</b>. La plus forte carte est entourée de jaune.",
          "La barre du haut montre la part de cartes de chacun : la tienne est en jaune.",
          "<b>« Auto »</b> retourne les cartes à ta place ; <b>« Rapide »</b> (contre les robots seulement) fait de même, bien plus vite. <b>« À la main »</b> te rend la main.",
          "Avec 32 cartes, une partie dure le plus souvent de 2 à 5 minutes. Avec 52 cartes, elle est nettement plus longue."]]] }),
    crayon: () => ({ ico: "✏️", nom: "Coup de crayon",
      but: "Faire deviner ton mot en le dessinant, et trouver ceux des autres le plus vite possible.",
      blocs: [
        ["Le principe", [
          "On joue de <b>2 à 8 joueurs</b>, chacun sur son téléphone.",
          "Chacun dessine <b>à son tour</b>. Les autres voient le dessin <b>en direct</b> et tapent leurs réponses.",
          "L'hôte choisit le <b>nombre de manches</b>, de 1 à 10. Une manche : chacun dessine <b>une fois</b>. L'ordre est tiré au sort."], true],
        ["Quand tu dessines", [
          "Tu as <b>15 secondes</b> pour choisir <b>un mot parmi trois</b>. Sans choix de ta part, le premier est pris.",
          "Tu as ensuite <b>80 secondes</b> pour le dessiner au doigt : 8 couleurs, 3 épaisseurs, une gomme.",
          "<b>« Annuler »</b> retire ton dernier trait. Touché après <b>« Tout effacer »</b>, il fait revenir le dessin.",
          "Il est <b>interdit d'écrire</b> le mot, des lettres ou des chiffres. L'appli ne le vérifie pas : jouez le jeu."]],
        ["Quand tu devines", [
          "Le <b>nombre de lettres</b> est affiché. Une lettre apparaît à <b>30 secondes</b> de la fin, une deuxième à <b>15 secondes</b> si le mot est assez long.",
          "Tape <b>autant de réponses</b> que tu veux : une erreur ne coûte rien. Les autres voient tes erreurs.",
          "<b>« Tu chauffes »</b> : ta réponse est presque bonne. Toi seul le vois, avec ceux qui connaissent déjà le mot.",
          "Accents, majuscules et pluriels ne comptent pas."]],
        ["Les points", [
          `Trouver rapporte de <b>50 à 100 points</b> : plus tu es rapide, plus tu marques.${rjEx("trouvé tout de suite : 100 points. À mi-temps : 75 points.")}`,
          `Le dessinateur marque jusqu'à <b>80 points</b>, selon la part de joueurs qui trouvent.${rjEx("2 joueurs sur 4 ont trouvé : 40 points.")}`,
          "Le dessin s'arrête à la fin des 80 secondes, ou dès que tout le monde a trouvé.",
          "Quand chacun a dessiné, le total le plus haut gagne. En cas d'<b>égalité</b>, la victoire est partagée."]],
        ["Absents et abandons", [
          "Un joueur <b>absent</b> passe son tour de dessiner. S'il part en plein dessin, on passe au suivant après 20 secondes.",
          "Si tu <b>abandonnes</b>, tu regardes la fin de la partie. À moins de 2 joueurs, elle s'arrête, sans gagnant.",
          "On peut <b>arriver en cours de partie</b> : tu devines aussitôt et tu dessineras à ton tour.",
          "<b>« Rejouer »</b> : la partie suivante part dès que tous les joueurs présents l'ont touché."]]] }),
    quiz: () => ({ ico: "🧠", nom: "Quiz éclair",
      but: "Te noter au plus juste sur chaque thème, réussir ta question, et finir avec le plus de points.",
      blocs: [
        ["Le principe", [
          "Un <b>thème</b> s'affiche. <b>Avant de voir la question</b>, tu te donnes une note de <b>1 à 10</b>.",
          "Tu reçois alors la question de <b>ce niveau</b> : la 1 est à la portée de tous, la 10 est faite pour les passionnés.",
          `<b>De 1 à 5</b>, quatre réponses s'affichent : touche la bonne. <b>À partir de 6</b>, tu dois l'écrire.`,
          `Bonne réponse : tu marques <b>autant de points que ta note</b>. Mauvaise réponse : zéro, mais tu ne perds rien.${rjEx("tu te mets 7 et tu réponds juste : 7 points.")}`], true],
        ["Seul, chacun pour soi ou en équipes", [
          "<b>Seul</b> : le chrono ne tourne que pendant une question. Entre deux, tu prends ton temps, et tu reprends la partie quand tu veux.",
          "<b>Chacun pour soi</b> : de 2 à 12 joueurs, chacun sur son téléphone, sur le même thème.",
          "<b>En équipes</b> : de 2 à 4 équipes. Chacun propose, puis le <b>porte-parole</b> valide. Il change à chaque manche."]],
        ["Répondre", [
          "Tu as <b>20 secondes</b> pour te noter et <b>45 secondes</b> pour répondre (30 si personne n'a rien à écrire). En temps tranquille : 40, 75 et 50.",
          "Sans note de ta part, ce sera <b>5</b>. À la fin du temps, ce que tu as écrit part tout seul.",
          "Les accents, les majuscules et les petites fautes ne comptent pas.",
          `À plusieurs, <b>le plus rapide à trouver marque 1 point de plus</b>.${rjEx("vous vous mettez 4 tous les deux et vous trouvez : 5 points pour le plus rapide, 4 pour l'autre.")}`]],
        ["Les manches spéciales", [
          "Toutes les quatre manches, <b>« Au plus près »</b> : tout le monde cherche le même nombre. Le plus proche marque <b>5 points</b>, et <b>10</b> s'il tombe pile dessus. Seul, il faut être à moins de 20 %.",
          "De temps en temps, une <b>manche éclair</b> : <b>cinq drapeaux</b> ou <b>cinq capitales</b> à la suite, quatre réponses à chaque fois et 10 secondes. <b>1 point</b> par bonne réponse, <b>2 pour le plus rapide</b>. Seul : 2 points en moins de 3 secondes. En équipes, le premier qui touche répond pour tous.",
          "Tu peux aussi faire une partie avec <b>que des drapeaux</b> ou <b>que des capitales</b> : c'est dans les réglages.",
          "La <b>dernière manche compte double</b>."]],
        ["Une réponse comptée fausse à tort ?", [
          "Touche <b>« Ma réponse était bonne »</b>. Si plus de la moitié des autres joueurs l'acceptent, tu as tes points, et le point du plus rapide si c'était toi. Seul, on te croit sur parole.",
          "Après chaque question, la <b>source</b> est affichée. Si une question te paraît fausse ou mal posée, <b>signale-la</b>."]],
        ["Absents, retards et fin", [
          "Un joueur absent est attendu jusqu'à la fin du temps, jamais plus. On peut <b>arriver en cours de partie</b>, avec 0 point.",
          "Si tu <b>abandonnes</b>, tu regardes la fin. Quand il ne reste qu'un joueur ou qu'une équipe, la partie s'arrête, sans gagnant.",
          "Le total le plus haut gagne. En cas d'<b>égalité</b>, la victoire est partagée.",
          "<b>« Rejouer »</b> : la partie suivante part dès que tous les joueurs présents l'ont touché. Les thèmes déjà joués passent après les autres."]]] }),
    lieux: () => ({ ico: "📍", nom: "Où ça ?",
      but: "Placer chaque lieu au plus près sur une carte sans noms, et finir avec le plus de points.",
      blocs: [
        ["Le principe", [
          "Une <b>roulette</b> fait défiler les noms à toute vitesse, puis s'arrête sur une <b>ville</b>, un <b>monument</b> ou un <b>pays</b>.",
          "Tu as <b>20 secondes</b> pour le placer sur la carte (40 si vous l'avez choisi).",
          "Touche <b>« Valider »</b>. Si tu oublies, ton point part tout seul à la fin du temps. Sans point posé : zéro.",
          "La carte montre alors le <b>vrai lieu</b>, le point de chacun et sa distance."], true],
        ["Viser juste", [
          "<b>Touche</b> la carte pour poser ton point. Tu peux le changer tant que tu n'as pas validé.",
          "Garde le <b>doigt appuyé</b>, ou tire l'épingle : une <b>loupe</b> s'ouvre au-dessus de ton doigt.",
          "<b>Deux doigts</b>, deux touches rapides ou les boutons + et − pour zoomer. <b>Un doigt</b> pour déplacer la carte."]],
        ["Les points", [
          "De <b>0 à 100 points</b> par lieu, selon la distance seulement : <b>plus près donne toujours plus</b>.",
          `Pour marquer la moitié des points, il faut être à environ <b>1 390 km</b> sur la carte du monde, <b>350 km</b> en Europe et <b>140 km</b> en France.${rjEx("sur la carte de France, à 20 km du lieu : 90,5 points.")}`,
          "Un <b>pays</b> : 100 points <b>partout à l'intérieur</b>. Dehors, on mesure jusqu'à sa frontière.",
          "Le <b>dernier lieu compte double</b>.",
          "La vitesse ne rapporte rien. Elle départage seulement une <b>égalité</b> à la fin : le plus rapide en tout l'emporte."]],
        ["Cartes et difficulté", [
          "Trois cartes : <b>Monde</b>, <b>Europe</b> et <b>France</b>. Une partie dure <b>5, 10 ou 15 lieux</b>.",
          "<b>Facile</b> : les lieux que tout le monde connaît, et le pays est écrit. <b>Moyen</b> et <b>difficile</b> : des lieux moins connus, sans le pays."]],
        ["Seul, chacun pour soi ou en équipes", [
          "<b>Seul</b> : bats ton record. Il y en a un pour chaque carte, chaque difficulté et chaque longueur. Entre deux lieux, tu prends ton temps.",
          "<b>Chacun pour soi</b> : de 2 à 12 joueurs, chacun sur son téléphone, le même lieu pour tous.",
          "<b>En équipes</b> : de 2 à 4 équipes. Chacun pose son point, que ses équipiers voient, puis le <b>porte-parole</b> valide le sien. Il change à chaque lieu."]],
        ["Absents, retards et fin", [
          "Un joueur absent est attendu jusqu'à la fin du temps, jamais plus. On peut <b>arriver en cours de partie</b>, avec 0 point.",
          "Si tu <b>abandonnes</b>, tu regardes la fin. Quand il ne reste qu'un joueur ou qu'une équipe, la partie s'arrête, sans gagnant.",
          "<b>« Rejouer »</b> : la partie suivante part dès que tous les joueurs présents l'ont touché. Les lieux déjà joués passent après les autres."]]] }),
    poker: () => ({ ico: ICO_POKER, nom: "Poker",
      but: "Gagner tous les jetons de la table, avec la meilleure main… ou en faisant croire que tu l'as.",
      blocs: [
        ["Le principe", [
          "C'est le <b>Texas Hold'em</b>, de <b>1 à 6 joueurs</b> : seul contre des robots, ou entre amis, avec des robots pour compléter si vous voulez.",
          "Tout le monde commence avec <b>le même nombre de jetons</b>. Sans jetons, on est éliminé. Le <b>dernier qui en a</b> gagne.",
          "Les jetons sont <b>fictifs</b> : ils ne s'achètent pas et ne valent rien."], true],
        ["Une main", [
          "Deux joueurs posent une <b>mise obligatoire</b> : la petite et la grosse blinde. Elles tournent à chaque main, et <b>montent</b> au fil de la partie.",
          "Chacun reçoit <b>deux cartes cachées</b>, puis on mise.",
          "On retourne <b>trois cartes</b> au milieu (le flop), puis <b>une</b> (le tournant), puis <b>une</b> (la rivière). On mise après chaque étape.",
          `Ta main : les <b>cinq meilleures cartes</b> parmi tes deux et les cinq du milieu.${rjEx("tu as Roi et 9, il y a Roi, 9, 4, 2 et As au milieu : deux paires, rois et 9.")}`]],
        ["À ton tour", [
          "<b>Se coucher</b> : tu abandonnes la main et ce que tu y as mis.",
          "<b>Parole</b> : tu passes ton tour sans payer, quand personne n'a misé.",
          "<b>Suivre</b> : tu mets autant que la plus haute mise.",
          "<b>Miser ou relancer</b> : les autres doivent suivre ou se coucher. Une relance est au moins égale à la précédente.",
          `<b>Tapis</b> : tu mets tous tes jetons. Tu ne peux gagner que ce que tu as pu suivre ; le reste forme un <b>pot séparé</b>.${rjEx("tu fais tapis à 200, les autres montent à 500 : tu joues pour 200 par joueur.")}`]],
        ["Quelle main bat quelle main", [
          "De la plus forte à la plus faible : <b>quinte flush</b>, <b>carré</b>, <b>full</b>, <b>couleur</b>, <b>quinte</b>, <b>brelan</b>, <b>deux paires</b>, <b>paire</b>, <b>carte haute</b>.",
          "À égalité, les cartes les plus hautes départagent. Si tout est égal, le pot est <b>partagé</b>. Pique, cœur, carreau et trèfle se valent.",
          "Le bouton <b>« ? »</b> de la table montre un exemple de chaque main.",
          "Si tous les autres se couchent, tu gagnes <b>sans montrer tes cartes</b>."]],
        ["Entre amis", [
          "Crée une table, envoie le code ou le lien, puis touchez tous <b>« Je suis prêt »</b>. L'hôte choisit la durée et les robots.",
          "Tu as <b>30 secondes</b> par décision. Passé ce délai, tu fais parole ou tu te couches, et tu es <b>en pause</b> jusqu'à ce que tu touches « Je reprends ma place ».",
          "Arrivé en cours de partie, tu <b>regardes</b> et tu joues la suivante.",
          "Si tu <b>abandonnes</b>, tes jetons sortent du jeu.",
          "<b>« Rejouer »</b> : la partie suivante part dès que tous les joueurs présents l'ont touché."]]] }),
    semblant: () => ({ ico: "🎭", nom: "Faux-semblant",
      but: "Trouver qui n'a pas le même mot que les autres… ou ne pas se faire démasquer.",
      blocs: [
        ["Le principe", [
          "On joue de <b>3 à 10 joueurs</b>, chacun sur son téléphone. L'appli donne à chacun <b>un mot secret</b>.",
          "Presque tout le monde a <b>le même mot</b>. Un ou plusieurs <b>infiltrés</b> n'ont pas ce mot.",
          "À chaque tour : chacun donne <b>un indice</b>, on <b>discute</b>, puis on <b>vote</b>. Le joueur le plus désigné sort."], true],
        ["Les trois rôles", [
          "Les <b>Initiés</b> ont tous le même mot. Ils cherchent les infiltrés.",
          `Le <b>Décalé</b> a un mot <b>proche</b>, mais différent.${rjEx("les Initiés ont « Plage », le Décalé a « Piscine ».")}`,
          "Le <b>Sans-Mot</b> n'a rien. Il le sait, et fait semblant de connaître le mot.",
          "Si tu as un mot, l'appli <b>ne te dit pas</b> si tu es Initié ou Décalé : à toi de le deviner en écoutant les autres.",
          "À 3 ou 4 joueurs, il y a un Décalé et pas de Sans-Mot. Dès 5 joueurs, il y a aussi un Sans-Mot. L'hôte peut changer ces nombres : il y a toujours <b>plus d'Initiés que d'infiltrés</b>."]],
        ["Donner un indice", [
          `Un seul <b>mot</b> ou une <b>courte expression</b>, en rapport avec ton mot.${rjEx("pour « Plage » : « sable ». C'est clair pour les autres Initiés, mais le Décalé comprend aussi qu'il n'a pas le même mot. « Vacances » en dit moins.")}`,
          "Ton indice ne doit <b>pas contenir ton mot</b>, ni <b>répéter un indice déjà donné</b> : l'appli le refuse et tu en cherches un autre.",
          "Le Sans-Mot n'est <b>jamais le premier</b> à parler au premier tour."]],
        ["Discuter et voter", [
          "Compare les indices : lequel ne colle pas avec ton mot ?",
          "Le vote est <b>secret</b>, puis <b>tout se révèle d'un coup</b>. On ne peut pas voter contre soi.",
          "Le joueur le plus désigné <b>sort</b>. On montre son <b>rôle</b>, jamais son mot. Il regarde la suite sans pouvoir écrire.",
          "<b>Égalité</b> ? On revote entre les ex æquo. Encore égalité : personne ne sort. Après <b>deux tours de suite sans sortie</b>, un tirage au sort départage les ex æquo."]],
        ["La dernière chance du Sans-Mot", [
          "Un Sans-Mot éliminé par le vote a <b>un essai</b> pour trouver le mot des Initiés. S'il trouve, <b>il gagne la manche</b> aussitôt.",
          "Un pluriel ou une petite faute de frappe sont acceptés."]],
        ["Comment on gagne", [
          "Les <b>Initiés</b> gagnent quand <b>tous les infiltrés sont sortis</b>.",
          "Les <b>infiltrés encore en jeu</b> gagnent quand il ne reste <b>qu'un Initié</b>.",
          "Points de la manche gagnée : <b>2 points</b> pour chaque Initié, même éliminé ; <b>6 points</b> pour un Sans-Mot ; <b>10 points</b> pour un Décalé. Les perdants ne marquent rien.",
          "Une partie dure <b>1, 3, 5 ou 10 manches</b>. Le plus de points à la fin gagne."]],
        ["À distance ou autour de la table", [
          "<b>À distance</b> : tout s'écrit dans l'appli. Tu as <b>45 secondes</b> pour ton indice, <b>90 secondes</b> pour discuter, <b>30 secondes</b> pour voter et 30 secondes pour l'essai du Sans-Mot.",
          "<b>Autour de la table</b> : les indices et la discussion se font <b>à voix haute</b>, sans chrono. L'hôte ouvre le vote, et chacun vote sur son téléphone."]],
        ["Dans l'appli", [
          "Ton mot est <b>caché</b> : touche la carte pour le voir, touche encore pour le cacher. Il se recache tout seul.",
          "Crée un <b>salon</b> et envoie le lien ou le code, ou lance une partie depuis une conversation. Elle démarre quand les joueurs connectés sont prêts.",
          "Un joueur <b>absent</b> ne bloque personne : son tour passe à la fin du chrono. S'il <b>abandonne</b>, il sort de la manche, sans essai.",
          "Arrivé en cours de manche, tu <b>regardes</b> et tu joues la suivante.",
          "À la fin, <b>« Rejouer »</b> relance une partie dès que tous les présents l'ont touché."]]] })
  };
  // « grille » : les règles de la grille (grille du jour, grilles bonus, entraînement) ont déjà leur fenêtre en trois étapes.
  function ouvrirReglesJeu(id) {
    if (document.querySelector("dialog[open]")) return;
    if (id === "grille") { $("dlg-regles").showModal(); return; }
    if (!REGLES_JEUX[id]) return;
    const r = REGLES_JEUX[id]();
    $("rj-ico").innerHTML = r.ico; $("rj-titre").textContent = r.nom;
    $("rj-corps").innerHTML = `<p class="rj-but">🎯 ${r.but}</p>` + r.blocs.map(([titre, lignes, num]) => `<h3>${titre}</h3><${num ? "ol" : "ul"}>${lignes.map(l => `<li>${l}</li>`).join("")}</${num ? "ol" : "ul"}>`).join("");
    $("dlg-regles-jeu").showModal(); $("rj-corps").scrollTop = 0;
  }
