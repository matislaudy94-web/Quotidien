// Mini-jeu « Szpaki » (le jeu du 11) : moteur (règles, décompte, robots à trois niveaux, mémoire locale). Aucune XP,
// aucun lien avec la grille du jour. Le moteur ne connaît pas l'écran : index.html lui demande les prises possibles,
// lui envoie le coup choisi, et dessine ce qu'il répond. Aucun coup interdit ne passe (« jouer » le refuse).
//
// Règles (données par le fondateur le 23/12/2026) : de 2 à 4 joueurs, un paquet de 52 cartes. Au début d'une manche,
// 4 cartes face visible au centre et 4 cartes à chaque joueur. À son tour, on joue UNE carte de sa main :
//  - une carte de l'As (1) au 10 prend une ou plusieurs cartes du centre (As à 10) qui font exactement 11 avec elle ;
//    s'il y a plusieurs façons de faire 11, le joueur en choisit une seule ;
//  - un Valet prend toutes les cartes de l'As au 10 du centre ; s'il y a déjà un Valet au centre, il ne prend que le
//    ou les Valets ;
//  - une Dame prend une seule Dame, un Roi un seul Roi (s'il y en a deux au centre, le joueur choisit) : deux cartes
//    dans le tas, jamais trois (demande du fondateur, 27/12/2026) ;
//  - une carte qui ne prend rien reste au centre, face visible.
// Quand tout le monde a joué ses 4 cartes, on redonne 4 cartes à chacun (rien de plus au centre), jusqu'à la fin de la
// pioche. À la fin de la manche, le dernier joueur à avoir fait une prise ramasse ce qui reste au centre (sans bonus).
// Décompte : le plus de cartes 2 points, le plus de trèfles 1 point, le 2 de pique 1 point, le 10 de carreau 1 point :
// 5 points par manche, jamais plus. À égalité, les points se partagent à parts égales entre les premiers (précision du
// fondateur le 23/12/2026) : deux joueurs à égalité de cartes marquent 1 point chacun, à égalité de trèfles un demi-point
// chacun. Un score peut donc compter des demis (et des tiers, quand trois joueurs sont à égalité) : il est tenu en
// sixièmes de point exacts. Le premier à 21 points gagne. Le premier joueur change à chaque manche (jamais à une
// nouvelle distribution de 4 cartes).
//
// TROIS POINTS QUE LES RÈGLES NE FIXENT PAS, réglés ici de façon provisoire et signalés au fondateur (voir README) :
//  1. Une carte qui peut prendre prend toujours (on ne peut pas la poser en renonçant à la prise).
//  2. Personne n'a fait de prise de toute la manche : les cartes du centre ne vont à personne, et personne ne marque
//     les points « le plus de cartes » et « le plus de trèfles » avec zéro carte.
//  3. Plusieurs joueurs au but (21 points, ou le nombre choisi) ou plus au même décompte : le plus haut score gagne ; à égalité en tête, on joue une
//     manche de plus.
//
// Une carte : un nombre de 0 à 51. Couleur = partie entière de carte / 13 (0 pique, 1 cœur, 2 carreau, 3 trèfle) ;
// valeur = carte % 13 + 1 (1 : As … 10, 11 : Valet, 12 : Dame, 13 : Roi).
(function (G) {
  const CIBLE = 21, ONZE = 11, MAIN = 4, NB_CARTES = 52, MIN_JOUEURS = 2, MAX_JOUEURS = 4;
  // Le nombre de points à atteindre se choisit avant la partie (demande du fondateur, 23/12/2026) : 21 est le jeu de
  // base, 11 et 15 font des parties courtes, 25 une partie longue. Une partie gardée sans ce choix se joue en 21.
  const CIBLES = [11, 15, 21, 25], estCible = (x) => CIBLES.includes(x), cibleDe = (E) => E && estCible(E.cible) ? E.cible : CIBLE;
  const VALET = 11, DAME = 12, ROI = 13, TREFLE = 3, DEUX_PIQUE = 1, DIX_CARREAU = 35;
  const COULEURS = ["pique", "cœur", "carreau", "trèfle"], VALEURS = ["", "As", "2", "3", "4", "5", "6", "7", "8", "9", "10", "Valet", "Dame", "Roi"];
  const NIVEAUX = [{ id: "facile", nom: "Facile" }, { id: "moyen", nom: "Moyen" }, { id: "difficile", nom: "Difficile" }];

  const estCarte = (c) => Number.isInteger(c) && c >= 0 && c < NB_CARTES;
  const couleur = (c) => Math.floor(c / 13), valeur = (c) => c % 13 + 1;
  const estFigure = (c) => valeur(c) > 10;
  const nomCarte = (c) => `${VALEURS[valeur(c)]} de ${COULEURS[couleur(c)]}`;
  const carte = (v, coul) => coul * 13 + v - 1;
  const tri = (l) => l.slice().sort((a, b) => a - b);
  const cle = (l) => Array.isArray(l) ? tri(l).join(",") : "?";

  // ---------- Paquet ----------
  const paquet = () => Array.from({ length: NB_CARTES }, (_, i) => i);
  function melanger(l, alea) {
    const p = l.slice(), rnd = alea || Math.random;
    for (let i = p.length - 1; i > 0; i--) { const k = Math.min(i, Math.floor(rnd() * (i + 1))), x = p[i]; p[i] = p[k]; p[k] = x; }
    return p;
  }
  const paquetOk = (p) => Array.isArray(p) && p.length === NB_CARTES && p.every(estCarte) && new Set(p).size === NB_CARTES;

  // ---------- Prises possibles ----------
  // Ce qu'une carte jouée peut prendre au centre : la liste des prises permises (chacune : des cartes du centre, triées).
  // Liste vide : la carte ne prend rien, elle sera posée. Une figure n'a jamais qu'une prise ; une carte de l'As au 10
  // en a autant qu'il y a de façons de faire 11.
  function options(centre, c) {
    if (!estCarte(c) || !Array.isArray(centre)) return [];
    const v = valeur(c);
    if (v === VALET) {
      const valets = centre.filter(x => valeur(x) === VALET); if (valets.length) return [tri(valets)];
      const nombres = centre.filter(x => valeur(x) <= 10); return nombres.length ? [tri(nombres)] : [];
    }
    if (v === DAME || v === ROI) return tri(centre.filter(x => valeur(x) === v)).map(x => [x]);   // une seule carte par prise
    const nombres = centre.filter(x => valeur(x) <= 10).sort((a, b) => valeur(b) - valeur(a) || a - b), l = [], choisi = [];
    (function chercher(i, reste) {
      if (reste === 0) { l.push(tri(choisi)); return; }
      for (let k = i; k < nombres.length; k++) { const w = valeur(nombres[k]); if (w > reste) continue; choisi.push(nombres[k]); chercher(k + 1, reste - w); choisi.pop(); }
    })(0, ONZE - v);
    return l.sort((a, b) => a.length - b.length || cle(a).localeCompare(cle(b)));
  }
  // Le genre d'un coup, pour l'écran : "onze", "valet" (il ramasse les cartes de l'As au 10), "valets", "dames", "rois", ou "pose".
  function genre(c, prise) {
    if (!prise || !prise.length) return "pose";
    const v = valeur(c);
    return v === VALET ? (valeur(prise[0]) === VALET ? "valets" : "valet") : v === DAME ? "dames" : v === ROI ? "rois" : "onze";
  }

  // ---------- Décompte d'une manche ----------
  // prises : les cartes ramassées par chaque joueur. Le plus de cartes : 2 points ; le plus de trèfles : 1 point (à
  // égalité, chacun des premiers les marque) ; 2 de pique : 1 point ; 10 de carreau : 1 point.
  // Un nombre de points, ramené au sixième de point le plus proche : deux scores égaux sont alors exactement le même
  // nombre (pas d'écart d'arrondi entre 1/3 + 1/3 + 1/3 et 1), et « 21 ou plus » se décide sans erreur.
  const PTS_CARTES = 2, PTS_TREFLES = 1, sixieme = (x) => Math.round(x * 6) / 6;
  const estScore = (x, max) => typeof x === "number" && x >= 0 && x <= max && Math.abs(x * 6 - Math.round(x * 6)) < 1e-9;
  function decompte(prises) {
    const cartes = prises.map(p => p.length), trefles = prises.map(p => p.filter(c => couleur(c) === TREFLE).length);
    const maxC = Math.max.apply(null, cartes), maxT = Math.max.apply(null, trefles);
    const plusCartes = cartes.map(n => maxC > 0 && n === maxC), plusTrefles = trefles.map(n => maxT > 0 && n === maxT);
    const deux = prises.findIndex(p => p.includes(DEUX_PIQUE)), dix = prises.findIndex(p => p.includes(DIX_CARREAU));
    // À égalité, les points se partagent : 2 points entre les premiers aux cartes, 1 point entre les premiers aux trèfles.
    const nC = plusCartes.filter(Boolean).length, nT = plusTrefles.filter(Boolean).length;
    const ptsCartes = plusCartes.map(x => x ? sixieme(PTS_CARTES / nC) : 0), ptsTrefles = plusTrefles.map(x => x ? sixieme(PTS_TREFLES / nT) : 0);
    const points = prises.map((p, j) => sixieme(ptsCartes[j] + ptsTrefles[j] + (deux === j ? 1 : 0) + (dix === j ? 1 : 0)));
    return { cartes, trefles, plusCartes, plusTrefles, ptsCartes, ptsTrefles, deux, dix, points };
  }
  // Le gagnant d'après les scores : celui qui a atteint le but (21 si rien n'est dit) ; s'ils sont plusieurs, le plus
  // haut ; null tant que personne n'y est, ou à égalité en tête (une manche de plus).
  function vainqueur(scores, cible) {
    const m = Math.max.apply(null, scores); if (m < (estCible(cible) ? cible : CIBLE)) return null;
    const l = scores.map((s, j) => s === m ? j : -1).filter(j => j >= 0);
    return l.length === 1 ? l[0] : null;
  }

  // ---------- Une partie ----------
  // E : { nb, scores, manche, premier0 (qui commence la manche 1), tour, pioche, centre, mains, prises, dernier (le
  // dernier joueur à avoir fait une prise dans la manche, null si personne), donne (numéro de la distribution dans la
  // manche), phase ("jeu", "decompte" : manche finie, la suivante attend ; "fin" : partie finie), decompte, gagnant, coups }.
  const premierDe = (E) => (E.premier0 + E.manche - 1) % E.nb;
  function distribuer(E) {
    const p = premierDe(E);
    for (let i = 0; i < E.nb; i++) { const j = (p + i) % E.nb; E.mains[j] = tri(E.pioche.splice(0, MAIN)); }
    E.donne++;
  }
  function ouvrirManche(E, p) {
    E.manche++; E.pioche = p.slice(); E.centre = E.pioche.splice(0, MAIN);
    E.mains = Array.from({ length: E.nb }, () => []); E.prises = Array.from({ length: E.nb }, () => []);
    E.dernier = null; E.donne = 0; E.decompte = null; E.phase = "jeu";
    distribuer(E); E.tour = premierDe(E);
  }
  // o : { nb (2 à 4), cible (11, 15, 21 ou 25 points ; 21 sinon), premier (qui commence la première manche ; tiré au sort sinon), alea, paquet (pour les tests : les
  // 52 cartes dans l'ordre où elles seront données, centre d'abord, puis 4 cartes à chaque joueur en partant du premier) }.
  function nouvelle(o) {
    o = o || {};
    const nb = Number.isInteger(o.nb) && o.nb >= MIN_JOUEURS && o.nb <= MAX_JOUEURS ? o.nb : MIN_JOUEURS, rnd = o.alea || Math.random;
    const premier = Number.isInteger(o.premier) && o.premier >= 0 && o.premier < nb ? o.premier : Math.min(nb - 1, Math.floor(rnd() * nb));
    const E = { nb, cible: estCible(o.cible) ? o.cible : CIBLE, scores: Array(nb).fill(0), manche: 0, premier0: premier, tour: premier, pioche: [], centre: [], mains: [], prises: [], dernier: null, donne: 0, phase: "jeu", decompte: null, gagnant: null, coups: 0 };
    ouvrirManche(E, paquetOk(o.paquet) ? o.paquet : melanger(paquet(), rnd));
    return E;
  }
  // Les coups permis de celui qui joue : [{ carte, prise }] (prise vide : la carte est posée).
  function coups(E) {
    if (!E || E.phase !== "jeu") return [];
    const l = [];
    E.mains[E.tour].forEach(c => { const o = options(E.centre, c); if (o.length) o.forEach(p => l.push({ carte: c, prise: p })); else l.push({ carte: c, prise: [] }); });
    return l;
  }
  // Celui dont c'est le tour joue « c ». prise : les cartes du centre qu'il ramasse ; elle doit être l'une des prises
  // permises (options). Peut être omise quand la carte ne prend rien, ou n'a qu'une prise possible.
  // Rend ce qui s'est passé : { j, carte, prise, genre, suite (null, "donne" : nouvelle distribution, "manche" : la
  // manche est finie), ramasse ({ j, cartes } : le reste du centre, j null si personne n'a fait de prise), decompte,
  // scores, gagnant } ; ou null si le coup est refusé (rien n'a alors changé).
  function jouer(E, c, prise) {
    if (!E || E.phase !== "jeu" || !estCarte(c)) return null;
    const j = E.tour, main = E.mains[j], i = main.indexOf(c); if (i < 0) return null;
    const o = options(E.centre, c); let pr = [];
    if (o.length) { pr = prise == null ? (o.length === 1 ? o[0] : null) : o.find(x => cle(x) === cle(prise)); if (!pr) return null; }
    else if (prise != null && (!Array.isArray(prise) || prise.length)) return null;
    main.splice(i, 1);
    if (pr.length) { E.centre = E.centre.filter(x => !pr.includes(x)); E.prises[j].push(c, ...pr); E.dernier = j; } else E.centre.push(c);
    E.coups++; E.tour = (j + 1) % E.nb;
    const evt = { j, carte: c, prise: pr.slice(), genre: genre(c, pr), suite: null, ramasse: null, decompte: null, scores: null, gagnant: null };
    if (E.mains.every(m => !m.length)) {
      if (E.pioche.length) { distribuer(E); evt.suite = "donne"; }
      else {
        // Fin de la manche : le dernier à avoir fait une prise ramasse le centre, puis on compte.
        if (E.centre.length) { evt.ramasse = { j: E.dernier, cartes: E.centre.slice() }; if (E.dernier != null) { E.prises[E.dernier].push(...E.centre); E.centre = []; } }
        const d = decompte(E.prises), avant = E.scores.slice();
        E.scores = E.scores.map((s, k) => sixieme(s + d.points[k]));
        E.decompte = Object.assign(d, { avant, apres: E.scores.slice(), manche: E.manche, ramasse: evt.ramasse });
        E.gagnant = vainqueur(E.scores, cibleDe(E)); E.phase = E.gagnant != null ? "fin" : "decompte";
        evt.suite = "manche"; evt.decompte = E.decompte; evt.scores = E.scores.slice(); evt.gagnant = E.gagnant;
      }
    }
    return evt;
  }
  // Après le décompte : on mélange et on donne la manche suivante. Le premier joueur passe au suivant.
  function mancheSuivante(E, alea, p) {
    if (!E || E.phase !== "decompte") return false;
    ouvrirManche(E, paquetOk(p) ? p : melanger(paquet(), alea || Math.random));
    return true;
  }

  // ---------- Ce qu'un joueur a le droit de savoir ----------
  // Sa main, le centre, le nombre de cartes des autres et de la pioche, et les cartes ramassées (tout le monde les a
  // vues passer). Jamais la main des autres, ni l'ordre de la pioche : les robots ne reçoivent que cela.
  function vue(E, j) {
    return { nb: E.nb, moi: j, main: E.mains[j].slice(), tailles: E.mains.map(m => m.length), centre: E.centre.slice(), prises: E.prises.map(p => p.slice()),
      scores: E.scores.slice(), cible: cibleDe(E), pioche: E.pioche.length, tour: E.tour, dernier: E.dernier, manche: E.manche, phase: E.phase };
  }

  // ---------- Robots ----------
  const combin = (n, k) => { if (k < 0 || k > n) return 0; let r = 1; for (let i = 1; i <= k; i++) r = r * (n - k + i) / i; return r; };
  // Ce que vaut un lot de cartes ramassées, avec les poids w : { carte, trefle, special }.
  const valeurLot = (l, w) => l.reduce((s, c) => s + w.carte + (couleur(c) === TREFLE ? w.trefle : 0) + (c === DEUX_PIQUE || c === DIX_CARREAU ? w.special : 0), 0);
  // Les poids du robot « difficile » : une carte compte moins quand le point des cartes (ou des trèfles) est déjà joué.
  function poids(V) {
    const moi = V.moi, nC = V.prises.map(p => p.length), nT = V.prises.map(p => p.filter(c => couleur(c) === TREFLE).length);
    const resteC = NB_CARTES - nC.reduce((a, b) => a + b, 0), resteT = 13 - nT.reduce((a, b) => a + b, 0);
    const autresC = Math.max.apply(null, nC.filter((_, j) => j !== moi)), autresT = Math.max.apply(null, nT.filter((_, j) => j !== moi));
    const joue = (mien, autre, reste) => Math.abs(mien - autre) > reste;
    // Près du but (le mien ou celui d'un autre), les deux cartes à 1 point pèsent plus lourd : elles sont sûres.
    const presse = Math.max.apply(null, V.scores) >= (estCible(V.cible) ? V.cible : CIBLE) - 5 ? 1.3 : 1;
    return { carte: joue(nC[moi], autresC, resteC) ? 0.25 : 1, trefle: joue(nT[moi], autresT, resteT) ? 0.2 : 2, special: 13 * presse };
  }
  // Ce que le joueur suivant peut espérer ramasser sur ce centre, d'après les cartes que le robot n'a pas vues
  // (ni dans sa main, ni au centre, ni dans les cartes ramassées) et le nombre de cartes que le suivant tient.
  function menace(centre, inconnues, tenues, w) {
    if (!tenues || !inconnues.length || !centre.length) return 0;
    const parValeur = {}; inconnues.forEach(c => { (parValeur[valeur(c)] = parValeur[valeur(c)] || []).push(c); });
    const l = [];
    Object.keys(parValeur).forEach(v => {
      const cs = parValeur[v]; let best = 0;
      cs.forEach(c => { options(centre, c).forEach(o => { const x = valeurLot(o, w) + valeurLot([c], w); if (x > best) best = x; }); });
      if (best > 0) l.push({ v: best, p: 1 - combin(inconnues.length - cs.length, tenues) / (combin(inconnues.length, tenues) || 1) });
    });
    l.sort((a, b) => b.v - a.v);
    let attendu = 0, libre = 1;
    l.forEach(x => { attendu += libre * x.p * x.v; libre *= 1 - x.p; });
    return attendu;
  }
  // Le coup conseillé à celui qui voit V (voir « vue ») : { carte, prise }. Facile : un coup permis au hasard. Moyen : la
  // prise qui rapporte le plus tout de suite, sinon la carte la moins précieuse. Difficile : il pèse aussi ce qu'il
  // laisse au suivant, garde son Valet pour un centre garni, suit le compte des cartes et des trèfles, et vise la
  // dernière prise de la manche.
  function conseil(V, niveau, alea) {
    const rnd = alea || Math.random, l = [];
    V.main.forEach(c => { const o = options(V.centre, c); if (o.length) o.forEach(p => l.push({ carte: c, prise: p })); else l.push({ carte: c, prise: [] }); });
    if (!l.length) return null;
    if (niveau === "facile") return l[Math.min(l.length - 1, Math.floor(rnd() * l.length))];
    const difficile = niveau === "difficile", w = difficile ? poids(V) : { carte: 1, trefle: 1, special: 6 };
    let inconnues = [], tenues = 0, toursRestants = 0;
    if (difficile) {
      const vues = new Set(V.main.concat(V.centre)); V.prises.forEach(p => p.forEach(c => vues.add(c)));
      inconnues = paquet().filter(c => !vues.has(c));
      const suivant = (V.moi + 1) % V.nb; tenues = V.tailles[suivant] || (V.pioche ? MAIN : 0);
      toursRestants = V.tailles.reduce((a, b) => a + b, 0) - 1;
    }
    let meilleur = null, mv = -1e9;
    l.forEach(m => {
      const reste = m.prise.length ? V.centre.filter(c => !m.prise.includes(c)) : V.centre.concat([m.carte]);
      let s = m.prise.length ? valeurLot(m.prise, w) + valeurLot([m.carte], w) : -0.5 * valeurLot([m.carte], w);
      if (difficile) {
        s = m.prise.length ? valeurLot(m.prise, w) + valeurLot([m.carte], w) : 0;
        s -= 0.9 * menace(reste, inconnues, tenues, w);
        // Un Valet qui ramasse peu vaut mieux en main, tant qu'il reste d'autres cartes à jouer.
        if (valeur(m.carte) === VALET && m.prise.length && valeur(m.prise[0]) !== VALET && V.main.length > 1) s -= Math.max(0, 3.5 - m.prise.length);
        // Dernière distribution : la dernière prise ramasse aussi le reste du centre.
        if (!V.pioche && m.prise.length) s += valeurLot(reste, w) * Math.pow(0.55, toursRestants);
      }
      s += rnd() * 0.01;   // à égalité, au hasard
      if (s > mv) { mv = s; meilleur = m; }
    });
    return meilleur;
  }

  // ---------- Mémoire locale : partie en cours, réglages, bilans par niveau, historique ----------
  const cleMem = (profil) => "quotidien_szpaki_" + profil;
  const DELAI_ABANDON = 24 * 3600 * 1000, HISTORIQUE = 20;
  const estNiveau = (v) => NIVEAUX.some(x => x.id === v);
  const entier = (x, min, max) => Number.isInteger(x) && x >= min && x <= max;
  // Un état de partie relu de l'appareil : rien n'est repris s'il manque une carte ou si une valeur n'a pas de sens.
  function etatOk(E) {
    if (!E || typeof E !== "object" || !entier(E.nb, MIN_JOUEURS, MAX_JOUEURS) || (E.phase !== "jeu" && E.phase !== "decompte") || E.gagnant != null || (E.cible != null && !estCible(E.cible))) return false;
    const listes = (l) => Array.isArray(l) && l.length === E.nb && l.every(Array.isArray);
    if (!listes(E.mains) || !listes(E.prises) || !Array.isArray(E.pioche) || !Array.isArray(E.centre) || !Array.isArray(E.scores) || E.scores.length !== E.nb) return false;
    if (!E.scores.every(s => estScore(s, 200)) || !entier(E.manche, 1, 500) || !entier(E.premier0, 0, E.nb - 1) || !entier(E.tour, 0, E.nb - 1) || !entier(E.donne, 1, 13) || !entier(E.coups, 0, 100000)) return false;
    if (E.dernier != null && !entier(E.dernier, 0, E.nb - 1)) return false;
    const toutes = E.pioche.concat(E.centre, ...E.mains, ...E.prises);
    if (!paquetOk(toutes) || E.mains.some(m => m.length > MAIN) || E.pioche.length % (MAIN * E.nb)) return false;
    if (E.phase === "jeu") { if (!E.mains[E.tour].length) return false; }
    else if (E.pioche.length || E.mains.some(m => m.length) || !E.decompte || !Array.isArray(E.decompte.points) || E.decompte.points.length !== E.nb || vainqueur(E.scores, cibleDe(E)) != null) return false;
    return true;
  }
  const nomOk = (x) => typeof x === "string" && x.length > 0 && x.length <= 24;
  function memoire(profil) {
    let e = null; try { e = JSON.parse(localStorage.getItem(cleMem(profil))); } catch (x) {}
    if (!e || typeof e !== "object" || Array.isArray(e)) e = {};
    const s = e.solo, bilans = {}, r = e.reglages || {};
    NIVEAUX.forEach(({ id }) => { const b = (e.bilans && e.bilans[id]) || {}; bilans[id] = { parties: b.parties | 0, victoires: b.victoires | 0 }; });
    const ok = s && typeof s === "object" && estNiveau(s.niveau) && etatOk(s.E) && Array.isArray(s.noms) && s.noms.length === s.E.nb && s.noms.every(nomOk) && !(s.maj && Date.now() - s.maj > DELAI_ABANDON);
    const historique = (Array.isArray(e.historique) ? e.historique : []).filter(h => h && typeof h === "object" && estNiveau(h.niveau) && Array.isArray(h.scores) && Array.isArray(h.noms) && h.noms.length === h.scores.length && h.noms.every(nomOk) && h.scores.every(x => estScore(x, 200))).slice(0, HISTORIQUE);
    // « salons » : les dernières tables entre amis rejointes sur cet appareil (code et titre), pour les rouvrir.
    return { salons: Array.isArray(e.salons) ? e.salons.filter(x => x && typeof x.code === "string").slice(0, 8) : [], bilans, historique, reglages: { adversaires: entier(r.adversaires, 1, MAX_JOUEURS - 1) ? r.adversaires : 1, niveau: estNiveau(r.niveau) ? r.niveau : "moyen", cible: estCible(r.cible) ? r.cible : CIBLE },
      solo: ok ? { niveau: s.niveau, noms: s.noms.slice(), E: JSON.parse(JSON.stringify(s.E)), maj: s.maj || Date.now() } : null };
  }
  const ecrire = (profil, f) => { const e = memoire(profil); f(e); try { localStorage.setItem(cleMem(profil), JSON.stringify(e)); } catch (x) {} return e; };
  const garderSolo = (profil, solo) => ecrire(profil, e => { e.solo = solo ? Object.assign({}, solo, { maj: Date.now() }) : null; });
  const reglerSolo = (profil, r) => ecrire(profil, e => { if (entier(r.adversaires, 1, MAX_JOUEURS - 1)) e.reglages.adversaires = r.adversaires; if (estNiveau(r.niveau)) e.reglages.niveau = r.niveau; if (estCible(r.cible)) e.reglages.cible = r.cible; });
  const memoriserSalon = (profil, t) => ecrire(profil, e => { e.salons = [{ code: t.code, titre: t.titre || t.code }].concat(e.salons.filter(x => x.code !== t.code)).slice(0, 8); });
  const oublierSalon = (profil, code) => ecrire(profil, e => { e.salons = e.salons.filter(x => x.code !== code); });
  // Une partie finie (ou abandonnée) : le joueur 0 est celui de l'appareil. p : { niveau, noms, scores, gagnant (rang du
  // gagnant, null après un abandon), manches, abandon, cible (le nombre de points de la partie) }.
  const enregistrerPartie = (profil, p) => ecrire(profil, e => {
    const b = e.bilans[p.niveau]; if (!b) return;
    b.parties++; if (p.gagnant === 0 && !p.abandon) b.victoires++;
    e.historique = [{ t: Date.now(), niveau: p.niveau, noms: p.noms.slice(), scores: p.scores.slice(), gagnant: p.gagnant == null ? -1 : p.gagnant, manches: p.manches | 0, abandon: !!p.abandon, cible: estCible(p.cible) ? p.cible : CIBLE }].concat(e.historique).slice(0, HISTORIQUE);
    e.solo = null;
  });

  G.QuotidienSzpaki = { CIBLE, CIBLES, cibleDe, ONZE, MAIN, NB_CARTES, MIN_JOUEURS, MAX_JOUEURS, VALET, DAME, ROI, TREFLE, DEUX_PIQUE, DIX_CARREAU, COULEURS, VALEURS, NIVEAUX,
    couleur, valeur, estFigure, nomCarte, carte, paquet, melanger, options, genre, decompte, vainqueur, premierDe, nouvelle, coups, jouer, mancheSuivante, vue, conseil, etatOk,
    memoire, garderSolo, reglerSolo, enregistrerPartie, memoriserSalon, oublierSalon };
})(typeof window !== "undefined" ? window : globalThis);
