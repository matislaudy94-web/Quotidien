// Progression du joueur : XP, niveaux, objectifs, badges, statistiques.
// SEULE SOURCE DE VÉRITÉ : tout est recalculé à partir du « journal » (la liste des parties terminées),
// une entrée par grille (première partie terminée seulement). Rien n'est stocké en double, donc :
// - une grille rejouée ne rapporte rien ; - un rechargement ne crédite rien deux fois ;
// - les objectifs et badges se déduisent des parties, ils ne peuvent pas être « validés » deux fois.
// Les parties des autres jeux (28/12/2026) sont rangées à part, sous une autre clé (voir « Parties des autres jeux ») :
// elles rapportent de l'XP sans jamais entrer dans les statistiques des grilles.
// Stockage : localStorage du navigateur. Avec un compte (compte.js), une copie suit le joueur d'un appareil à l'autre.
(function () {
  "use strict";

  // ---------- Barème d'XP ----------
  const BAREME = {
    resolue: { facile: 50, intermediaire: 75, difficile: 100 }, // grille résolue (4 groupes trouvés)
    terminee: 15,                                               // partie terminée sans résoudre (4 erreurs)
    sansFaute: 25,                                              // bonus : résolue sans aucune erreur
    badge: 10,                                                  // chaque badge débloqué
    indice: 15,                                                 // retiré par indice utilisé (la partie rapporte au moins « terminee »)
    expression: 5,                                              // Expression mystère : chaque expression trouvée pour la PREMIÈRE fois
    // Les autres jeux, selon leur durée : partie finie, puis bonus (victoire ; sans adversaire : sans-faute, record, mot trouvé, sudoku fini).
    jeux: { court: { fini: 5, bonus: 5 }, moyen: { fini: 10, bonus: 10 }, long: { fini: 20, bonus: 10 } },
    ami: 5,                                                     // en plus, à chaque partie jouée avec un ami
    parJour: 3,                                                 // parties qui rapportent de l'XP, par jeu et par jour
  };
  // Durée de chaque jeu. Le mot mystère du jour et les mots libres comptent séparément : des mots libres joués le matin ne
  // privent jamais du mot du jour. Un jeu absent d'ici ne rapporte rien (Expression mystère a son propre barème).
  const DUREES = { puissance: "court", couleur: "court", intrus: "court", caches: "court", defi: "court", "mystere-libre": "court",
    mystere: "moyen", quiz: "moyen", lieux: "moyen", dames: "moyen", echecs: "moyen", navale: "moyen", yams: "moyen", sudoku: "moyen",
    crayon: "moyen", cartes: "moyen", poker: "moyen", bac: "moyen", chevaux: "long", szpaki: "long", bataille: "long", semblant: "long" };

  // ---------- Niveaux ----------
  const NIVEAUX = [
    { n: 1, nom: "Débutant", xp: 0, description: "Tu découvres le jeu : 16 mots, 4 groupes, 4 erreurs.", cible: "Chaque grille terminée te rapproche du niveau suivant." },
    { n: 2, nom: "Curieux", xp: 120, description: "Tu as pris le pli. Les expressions à trou ne te font plus peur.", cible: "Une grille résolue sans faute suffit souvent à y arriver." },
    { n: 3, nom: "Explorateur", xp: 350, description: "Tu repères les pièges : un mot qui semble aller dans deux groupes.", cible: "Environ cinq grilles résolues." },
    { n: 4, nom: "Stratège", xp: 700, description: "Tu gardes tes erreurs pour la fin et tu utilises les « presque ».", cible: "Une dizaine de grilles, dont des intermédiaires." },
    { n: 5, nom: "Maître des mots", xp: 1200, description: "Mots cachés, homophones, doubles sens : rien ne t'échappe.", cible: "Les grilles difficiles résolues sans faute font la différence." },
    { n: 6, nom: "Tacticien", xp: 1800, description: "Tu regardes un coup plus loin que les autres.", cible: "La grille et quelques parties suffisent pour avancer." },
    { n: 7, nom: "Virtuose", xp: 2500, description: "Les mots, les dés, les pions : tout te va.", cible: "Essaie un jeu que tu n'as jamais ouvert, il rapporte aussi." },
    { n: 8, nom: "Fine lame", xp: 3300, description: "Tu tranches vite, et souvent juste.", cible: "Une victoire rapporte plus qu'une partie simplement finie." },
    { n: 9, nom: "Champion", xp: 4200, description: "On commence à te craindre autour de la table.", cible: "Une partie avec un ami rapporte 5 XP de plus." },
    { n: 10, nom: "Expert", xp: 5200, description: "Dixième niveau sur vingt.", cible: "Varie les jeux : chacun compte trois parties par jour." },
    { n: 11, nom: "Prodige", xp: 6400, description: "Ce qui bloque les autres t'amuse.", cible: "Les jeux longs rapportent le plus par partie." },
    { n: 12, nom: "As des as", xp: 7800, description: "Tu as toujours une carte d'avance.", cible: "Les grilles sans faute restent le meilleur gain." },
    { n: 13, nom: "Grand maître", xp: 9400, description: "Tu connais les pièges, et tu les poses.", cible: "Un bon mélange : la grille, un jeu seul, un jeu entre amis." },
    { n: 14, nom: "Cerveau", xp: 11200, description: "Rien ne se perd, tout se déduit.", cible: "Les exercices d'entraînement comptent à la première réussite." },
    { n: 15, nom: "Génie", xp: 13200, description: "Tu trouves avant d'avoir fini de lire.", cible: "Les trois quarts des niveaux sont derrière toi." },
    { n: 16, nom: "Phénomène", xp: 15500, description: "On raconte tes parties.", cible: "Joue à ton rythme : aucun niveau ne se perd." },
    { n: 17, nom: "Titan", xp: 18000, description: "Il faut du monde pour te battre.", cible: "Encore trois niveaux avant le dernier." },
    { n: 18, nom: "Mythe", xp: 21000, description: "Certains doutent que tu existes.", cible: "Encore deux niveaux avant le dernier." },
    { n: 19, nom: "Légende", xp: 24500, description: "Ton nom reste dans les mémoires.", cible: "Le dernier niveau est à portée." },
    { n: 20, nom: "Immortel", xp: 28500, description: "Le dernier niveau : tu as tout gravi.", cible: "Il n'y a rien au-dessus. Joue pour le plaisir." },
  ];

  // ---------- Objectifs (XP, une seule fois chacun) ----------
  // progression(s) renvoie [actuel, cible]. Terminé dès que actuel >= cible.
  const OBJECTIFS = [
    { id: "premier_defi", titre: "Premier défi", description: "Terminer une grille.", xp: 30, progression: s => [s.terminees, 1] },
    { id: "esprit_logique", titre: "Esprit logique", description: "Résoudre une grille sans aucune erreur.", xp: 50, progression: s => [s.sansFaute, 1] },
    { id: "fin_limier", titre: "Fin limier", description: "Résoudre 3 grilles.", xp: 60, progression: s => [s.resolues, 3] },
    { id: "explorateur", titre: "Explorateur", description: "Terminer 5 grilles différentes.", xp: 80, progression: s => [s.terminees, 5] },
    { id: "trois_sans_faute", titre: "Trois sans-faute", description: "Résoudre 3 grilles sans erreur.", xp: 120, progression: s => [s.sansFaute, 3] },
    { id: "marathon", titre: "Marathon", description: "Terminer 15 grilles.", xp: 150, progression: s => [s.terminees, 15] },
    { id: "grand_chelem", titre: "Grand chelem", description: "Résoudre 25 grilles.", xp: 250, progression: s => [s.resolues, 25] },
    // Expression mystère (en dernier : l'accueil montre d'abord les objectifs des grilles)
    { id: "expr_premiere", titre: "Première expression mystère", description: "Terminer une partie d'Expression mystère.", xp: 20, progression: s => [s.expression.parties, 1] },
    { id: "expr_quatre", titre: "Fin connaisseur", description: "Obtenir au moins 4/5 à Expression mystère.", xp: 30, progression: s => [s.expression.auMoins4, 1] },
    { id: "expr_parfaite", titre: "Sans fausse note", description: "Réussir une partie parfaite (5/5) à Expression mystère.", xp: 40, progression: s => [s.expression.parfaites, 1] },
    { id: "expr_dix", titre: "Dix expressions", description: "Trouver 10 expressions différentes.", xp: 50, progression: s => [s.expression.trouvees, 10] },
    // Les autres jeux (28/12/2026). La grille ne compte pas comme un jeu différent ; Expression mystère, si.
    { id: "jeu_premier", titre: "Changement de décor", description: "Finir une partie d'un autre jeu que la grille.", xp: 30, progression: s => [s.jeux.differents, 1] },
    { id: "ami_premiere", titre: "À deux, c'est mieux", description: "Finir une partie avec un ami.", xp: 50, progression: s => [s.jeux.amis, 1] },
    { id: "jeux_cinq", titre: "Touche-à-tout", description: "Finir une partie de 5 jeux différents, sans compter la grille.", xp: 60, progression: s => [s.jeux.differents, 5] },
    { id: "jeux_dix", titre: "Le tour des jeux", description: "Finir une partie de 10 jeux différents, sans compter la grille.", xp: 120, progression: s => [s.jeux.differents, 10] },
    { id: "amis_dix", titre: "Bande à part", description: "Finir 10 parties avec des amis.", xp: 150, progression: s => [s.jeux.amis, 10] },
  ];

  // ---------- Badges (collection ; chaque badge rapporte BAREME.badge) ----------
  const BADGES = [
    { id: "premiere_grille", nom: "Première grille", description: "Terminer une première partie.", icone: "🎯", condition: s => s.terminees >= 1 },
    { id: "sans_faute", nom: "Sans-faute", description: "Résoudre une grille sans erreur.", icone: "💎", condition: s => s.sansFaute >= 1 },
    { id: "tete_froide", nom: "Tête froide", description: "Résoudre une grille après 3 erreurs.", icone: "🧊", condition: s => s.resoluesAvec3Erreurs >= 1 },
    { id: "eclair", nom: "Éclair", description: "Résoudre une grille en moins de 90 secondes.", icone: "⚡", condition: s => s.resoluesRapides >= 1 },
    { id: "costaud", nom: "Costaud", description: "Résoudre une grille de niveau difficile.", icone: "🧠", condition: s => s.resoluesDifficiles >= 1 },
    { id: "perseverant", nom: "Persévérant", description: "Terminer 10 grilles.", icone: "🔥", condition: s => s.terminees >= 10 },
    { id: "collectionneur", nom: "Collectionneur", description: "Résoudre 20 grilles.", icone: "🏆", condition: s => s.resolues >= 20 },
    { id: "maitre", nom: "Maître des mots", description: "Atteindre le niveau 5.", icone: "👑", condition: (s, niveauSansCeBadge) => niveauSansCeBadge >= 5 },
  ];

  // ---------- Stockage ----------
  // Repli en mémoire si le navigateur refuse le stockage : la progression vaut alors pour la durée de la page.
  const memoire = {};
  const store = {
    get(k) { if (k in memoire) return JSON.parse(memoire[k]); try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
    set(k, v) { const t = JSON.stringify(v); try { localStorage.setItem(k, t); delete memoire[k]; } catch (e) { memoire[k] = t; } },
    del(k) { delete memoire[k]; try { localStorage.removeItem(k); } catch (e) {} },
  };
  const cleJournal = (profil) => "quotidien_journal_" + profil;

  function lireJournal(profil) {
    const j = store.get(cleJournal(profil));
    return Array.isArray(j) ? j.filter(e => e && typeof e === "object" && e.grille) : [];
  }

  // ---------- Parties des autres jeux ----------
  // { jours: { "2026-12-28": { puissance: ["k3x9a:b", "ABC234-2:ba"] } }, suivis: ["puissance|ABC234-3"] }
  // Une partie = son identifiant, puis « b » (bonus), « a » (avec un ami) et « 0 » (au-delà de trois ce jour-là : aucune XP). C'est court exprès : le compte envoie tout le profil
  // au serveur, qui en refuse plus de 600 000 octets. Rangé par jour et par jeu, deux téléphones se réunissent sans doublon.
  // « suivis » : les parties entre amis ouvertes en cours de route (celles-là seulement rapporteront à la fin ; une partie finie
  // avant cette mise à jour, puis rouverte, ne rapporte donc rien). « x: » devant : partie finie, déjà réglée.
  const cleJeux = (profil) => "quotidien_xpjeux_" + profil, SUIVIS_MAX = 60;
  const objet = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  function lireJeux(profil) {
    const v = store.get(cleJeux(profil)), jours = {};
    if (objet(v) && objet(v.jours)) for (const j of Object.keys(v.jours)) { if (!objet(v.jours[j])) continue; jours[j] = {};
      for (const k of Object.keys(v.jours[j])) if (Array.isArray(v.jours[j][k])) jours[j][k] = v.jours[j][k].filter(x => typeof x === "string"); }
    return { jours, suivis: objet(v) && Array.isArray(v.suivis) ? v.suivis.filter(x => typeof x === "string") : [] };
  }
  const drapeaux = (x) => x.slice(x.lastIndexOf(":") + 1), idJeu = (x) => x.slice(0, x.lastIndexOf(":"));
  function xpJeu(jeu, x) {
    const d = BAREME.jeux[DUREES[jeu]], f = drapeaux(x); if (!d || f.includes("0")) return 0;
    return d.fini + (f.includes("b") ? d.bonus : 0) + (f.includes("a") ? BAREME.ami : 0);
  }
  // Par jeu et par jour, trois parties. Il n'y en a plus que si deux téléphones ont joué chacun de leur côté : les meilleures comptent.
  function bilanJeux(o) {
    const s = { xp: 0, differents: 0, amis: 0 }, vus = new Set();
    for (const j of Object.keys(o ? o.jours : {})) for (const k of Object.keys(o.jours[j])) {
      const l = o.jours[j][k]; if (!l.length) continue; vus.add(k.split("-")[0]); s.amis += l.filter(x => drapeaux(x).includes("a")).length;
      l.map(x => xpJeu(k, x)).sort((a, b) => b - a).slice(0, BAREME.parJour).forEach(x => { s.xp += x; });
    }
    s.differents = vus.size; return s;
  }

  // ---------- Calculs ----------
  function jourPrecedent(iso) {
    const [a, m, j] = iso.split("-").map(Number);
    return new Date(Date.UTC(a, m - 1, j - 1, 12)).toISOString().slice(0, 10);
  }

  function serie(journal, aujourdhui) {
    // Série = jours consécutifs (heure de Paris) avec au moins une grille terminée. Affichée seulement, jamais récompensée.
    const jours = [...new Set(journal.map(e => e.jour))].sort();
    if (!jours.length) return { actuelle: 0, record: 0 };
    let record = 1, courante = 1;
    for (let i = 1; i < jours.length; i++) {
      courante = jourPrecedent(jours[i]) === jours[i - 1] ? courante + 1 : 1;
      record = Math.max(record, courante);
    }
    const dernier = jours[jours.length - 1];
    const actuelle = (dernier === aujourdhui || dernier === jourPrecedent(aujourdhui)) ? courante : 0;
    return { actuelle, record };
  }

  // Une entrée sans champ « mode » date d'avant le mode entraînement : c'est une grille du jour (ou de démo).
  const estEntr = (e) => e.mode === "entrainement";
  // Le bonus « sans faute » exige : aucune erreur, aucun indice, et la première tentative (en entraînement,
  // une réussite après un échec ne compte pas comme sans faute : le joueur a déjà vu des combinaisons).
  const sansFauteOk = (e) => !estExpr(e) && e.gagne && e.erreurs === 0 && !(e.indices | 0) && (e.tentative | 0) <= 1;
  // Expression mystère : « expression » = une expression trouvée pour la première fois (XP), « expression-partie » = une
  // partie terminée (0 XP, sert seulement aux objectifs). Ces entrées ne comptent JAMAIS comme des grilles.
  const estExpr = (e) => e.mode === "expression" || e.mode === "expression-partie";

  // jeux : ce que rend lireJeux ; sans lui, seules les grilles et Expression mystère comptent.
  function calculer(journalComplet, aujourdhui, jeux) {
    const journal = journalComplet.filter(e => !estExpr(e)); // grilles (du jour, de démo, d'entraînement) seulement
    const parties = journalComplet.filter(e => e.mode === "expression-partie");
    const resolues = journal.filter(e => e.gagne);
    const jour = journal.filter(e => !estEntr(e)), entr = journal.filter(estEntr);
    const s = {
      terminees: journal.length,
      resolues: resolues.length,
      expression: { trouvees: journalComplet.filter(e => e.mode === "expression").length, parties: parties.length,
                    auMoins4: parties.filter(e => (e.score | 0) >= 4).length, parfaites: parties.filter(e => e.total && e.score === e.total).length,
                    meilleur: parties.length ? Math.max(...parties.map(e => e.score | 0)) : null },
      jeux: bilanJeux(jeux),
      groupes: journal.reduce((a, e) => a + (e.groupes || 0), 0),
      erreurs: journal.reduce((a, e) => a + (e.erreurs || 0), 0),
      sansFaute: resolues.filter(sansFauteOk).length,
      resoluesAvec3Erreurs: resolues.filter(e => e.erreurs === 3).length,
      resoluesRapides: resolues.filter(e => typeof e.duree_s === "number" && e.duree_s < 90).length,
      resoluesDifficiles: resolues.filter(e => e.niveau === "difficile").length,
      // Grilles du jour uniquement : l'entraînement n'enregistre que des réussites, il fausserait le taux.
      taux: jour.length ? jour.filter(e => e.gagne).length / jour.length : null, // résolues / terminées
      meilleure: null,
      serie: serie(jour, aujourdhui), // jours consécutifs avec une grille du jour terminée
      quotidien: { terminees: jour.length, resolues: jour.filter(e => e.gagne).length,
                   groupes: jour.reduce((a, e) => a + (e.groupes || 0), 0), erreurs: jour.reduce((a, e) => a + (e.erreurs || 0), 0) },
      entrainement: { resolus: entr.length, erreurs: entr.reduce((a, e) => a + (e.erreurs || 0), 0) },
    };
    const resoluesJour = jour.filter(e => e.gagne);
    if (resoluesJour.length) {
      s.meilleure = resoluesJour.slice().sort((a, b) => (a.erreurs - b.erreurs) || ((a.duree_s ?? 1e9) - (b.duree_s ?? 1e9)))[0];
    }
    // XP des parties
    let xpParties = 0;
    const detailParties = journalComplet.map(e => {
      if (estExpr(e)) { const xp = e.mode === "expression" ? BAREME.expression : 0; xpParties += xp; return { grille: e.grille, xp }; }
      let xp = e.gagne ? (BAREME.resolue[e.niveau] || BAREME.resolue.intermediaire) : BAREME.terminee;
      if (sansFauteOk(e)) xp += BAREME.sansFaute;
      xp = Math.max(BAREME.terminee, xp - BAREME.indice * (e.indices | 0));
      xpParties += xp;
      return { grille: e.grille, xp };
    });
    const xpJeux = s.jeux.xp;
    // Objectifs
    const objectifs = OBJECTIFS.map(o => {
      const [actuel, cible] = o.progression(s);
      const termine = actuel >= cible;
      return { id: o.id, titre: o.titre, description: o.description, xp: o.xp, actuel: Math.min(actuel, cible), cible, termine,
               etat: termine ? "termine" : actuel > 0 ? "en_cours" : "a_commencer" };
    });
    const xpObjectifs = objectifs.filter(o => o.termine).reduce((a, o) => a + o.xp, 0);
    // Badges (le badge « Maître » dépend du niveau calculé sans lui, pour éviter une boucle)
    const badgesSansMaitre = BADGES.filter(b => b.id !== "maitre").map(b => ({ b, obtenu: b.condition(s) }));
    const xpAvantMaitre = xpParties + xpJeux + xpObjectifs + badgesSansMaitre.filter(x => x.obtenu).length * BAREME.badge;
    const niveauSansMaitre = niveauPour(xpAvantMaitre).n;
    const badges = BADGES.map(b => {
      const obtenu = b.id === "maitre" ? b.condition(s, niveauSansMaitre) : b.condition(s);
      return { id: b.id, nom: b.nom, description: b.description, icone: b.icone, obtenu };
    });
    const xpBadges = badges.filter(b => b.obtenu).length * BAREME.badge;
    const xp = xpParties + xpJeux + xpObjectifs + xpBadges;
    const niveau = niveauPour(xp);
    const suivant = NIVEAUX.find(n => n.n === niveau.n + 1) || null;
    return {
      stats: s, xp, xpParties, xpJeux, xpObjectifs, xpBadges, detailParties,
      niveau, suivant,
      xpDansNiveau: xp - niveau.xp,
      xpPourSuivant: suivant ? suivant.xp - niveau.xp : 0,
      objectifs, badges,
      niveaux: NIVEAUX.map(n => ({ ...n, etat: n.n < niveau.n ? "termine" : n.n === niveau.n ? (suivant ? "en_cours" : "termine") : n.n === niveau.n + 1 ? "accessible" : "verrouille" })),
    };
  }

  function niveauPour(xp) {
    let niv = NIVEAUX[0];
    for (const n of NIVEAUX) if (xp >= n.xp) niv = n;
    return niv;
  }

  // Ce qu'une partie a fait gagner : la différence entre avant et après.
  const difference = (avant, apres) => ({
    xp: apres.xp - avant.xp,
    objectifs: apres.objectifs.filter(o => o.termine && !avant.objectifs.find(a => a.id === o.id).termine),
    badges: apres.badges.filter(b => b.obtenu && !avant.badges.find(a => a.id === b.id).obtenu),
    niveauAvant: avant.niveau, niveauApres: apres.niveau,
    montee: apres.niveau.n > avant.niveau.n,
  });

  // ---------- Enregistrer une partie terminée ----------
  // partie = { grille, niveau, jour, gagne, erreurs, groupes, duree_s, indices, mode?, tentative? }
  // mode = "entrainement" pour un exercice d'entraînement (identifiants e01…), absent pour une grille du jour.
  // En entraînement, l'appelant n'enregistre qu'une RÉUSSITE (jamais un échec ni un abandon).
  // Renvoie { deja, avant, apres, gains } ; deja = true si cette grille avait déjà été comptée (aucun changement).
  function enregistrerPartie(profil, partie, aujourdhui) {
    const journal = lireJournal(profil);
    const jeux = lireJeux(profil), avant = calculer(journal, aujourdhui, jeux);
    if (journal.some(e => e.grille === partie.grille)) return { deja: true, avant, apres: avant, gains: null };
    const entree = { grille: partie.grille, niveau: partie.niveau, jour: partie.jour, gagne: !!partie.gagne,
      erreurs: partie.erreurs | 0, groupes: partie.groupes | 0, duree_s: typeof partie.duree_s === "number" ? partie.duree_s : null, indices: partie.indices | 0, t: Date.now() };
    if (partie.mode === "entrainement") { entree.mode = "entrainement"; entree.tentative = Math.max(1, partie.tentative | 0); }
    journal.push(entree);
    store.set(cleJournal(profil), journal);
    const apres = calculer(journal, aujourdhui, jeux);
    const gains = Object.assign(difference(avant, apres), { xpPartie: apres.detailParties.find(d => d.grille === partie.grille).xp, sansFaute: sansFauteOk(entree) });
    return { deja: false, avant, apres, gains };
  }

  // ---------- Expression mystère : enregistrer une partie terminée ----------
  // trouvees = identifiants des expressions trouvées dans la partie ; seules celles jamais trouvées auparavant
  // créent une entrée (et donc de l'XP). Une entrée « expression-partie » par partie terminée sert aux objectifs.
  // Idempotent par partie : une même partie (même identifiant) n'est jamais enregistrée deux fois.
  function enregistrerExpression(profil, partie, aujourdhui) {
    const journal = lireJournal(profil);
    const jeux = lireJeux(profil), avant = calculer(journal, aujourdhui, jeux);
    const idPartie = "xp-" + partie.id;
    if (journal.some(e => e.grille === idPartie)) return { deja: true, avant, apres: avant, gains: null, nouvelles: [] };
    const dejaTrouvees = new Set(journal.filter(e => e.mode === "expression").map(e => e.grille));
    const nouvelles = [...new Set(partie.trouvees)].filter(id => !dejaTrouvees.has(id));
    const t = Date.now();
    nouvelles.forEach(id => journal.push({ grille: id, mode: "expression", jour: partie.jour, gagne: true, t }));
    journal.push({ grille: idPartie, mode: "expression-partie", jour: partie.jour, score: partie.score | 0, total: partie.total | 0, duree_s: partie.duree_s, t });
    store.set(cleJournal(profil), journal);
    // Pour les objectifs « jeux différents » : notée aussi parmi les autres jeux, où elle ne rapporte rien.
    ajouterJeu(jeux, partie.jour, "expression", String(partie.id), ""); store.set(cleJeux(profil), jeux);
    const apres = calculer(journal, aujourdhui, jeux);
    const gains = Object.assign(difference(avant, apres), { xpPartie: nouvelles.length * BAREME.expression, nouvelles: nouvelles.length });
    return { deja: false, avant, apres, gains, nouvelles };
  }

  // ---------- Les autres jeux : enregistrer une partie terminée ----------
  // Range la partie. Rend vrai si elle fait partie de celles qui rapportent ce jour-là. Au-delà, elle n'est gardée que si elle
  // sert encore à un objectif (parties entre amis).
  function ajouterJeu(o, jour, jeu, id, marques) {
    const l = ((o.jours[jour] = o.jours[jour] || {})[jeu] = o.jours[jour][jeu] || []), compte = l.length < BAREME.parJour;
    if (compte || (marques.includes("a") && bilanJeux(o).amis < 10)) l.push(id + ":" + marques + (compte ? "" : "0"));
    return compte;
  }
  // Une partie entre amis en cours est à l'écran : c'est elle qui rapportera quand elle finira, même si je ne suis pas là.
  function suivreJeu(profil, jeu, id) {
    const o = lireJeux(profil), cle = jeu + "|" + id; if (o.suivis.includes(cle) || o.suivis.includes("x:" + cle)) return;
    o.suivis = o.suivis.concat(cle).slice(-SUIVIS_MAX); store.set(cleJeux(profil), o);
  }
  // partie = { jeu, id, jour, bonus, ami, suivie, abandon }. suivie : ne compte que si suivreJeu l'a vue en cours. abandon : c'est
  // moi qui ai abandonné, rien n'est gagné. Rend { deja } si elle ne compte pas (déjà comptée, abandonnée, jamais suivie),
  // sinon { avant, apres, gains, limite } ; limite = trois parties de ce jeu avaient déjà rapporté ce jour-là.
  function enregistrerJeu(profil, partie, aujourdhui) {
    const o = lireJeux(profil), { jeu, jour } = partie, id = String(partie.id).replace(/[:|]/g, "");
    if (partie.suivie) {
      const cle = jeu + "|" + partie.id; if (!o.suivis.includes(cle) || o.suivis.includes("x:" + cle)) return { deja: true };
      o.suivis = o.suivis.filter(x => x !== cle).concat("x:" + cle).slice(-SUIVIS_MAX); store.set(cleJeux(profil), o);
    }
    if (partie.abandon || !DUREES[jeu] || Object.values(o.jours).some(j => (j[jeu] || []).some(x => idJeu(x) === id))) return { deja: true };
    const journal = lireJournal(profil), avant = calculer(journal, aujourdhui, o);
    const compte = ajouterJeu(o, jour, jeu, id, (partie.bonus ? "b" : "") + (partie.ami ? "a" : ""));
    store.set(cleJeux(profil), o);
    const apres = calculer(journal, aujourdhui, o);
    return { deja: false, avant, apres, limite: !compte, gains: Object.assign(difference(avant, apres), { xpPartie: apres.xpJeux - avant.xpJeux }) };
  }

  function reinitialiser(profil) { store.del(cleJournal(profil)); store.del(cleJeux(profil)); }

  window.QuotidienProgression = { BAREME, DUREES, NIVEAUX, OBJECTIFS, BADGES, lireJournal, lireJeux, calculer, enregistrerPartie, enregistrerExpression, enregistrerJeu, suivreJeu, reinitialiser };
})();
