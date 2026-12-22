// Mini-jeu « Petits chevaux » : moteur (règles, plateau, robots, pseudos des robots, mémoire locale). Aucune XP, aucun
// lien avec la grille du jour. Les mêmes règles sont écrites en SQL pour les salons en ligne (fonctions _ch_*, voir
// sql/2026-12-21_amis_petits_chevaux.sql) : toute modification doit être faite des deux côtés, puis vérifiée par
// node tests/test_chevaux_sql.js (les deux moteurs rejouent les mêmes parties et doivent donner les mêmes états).
//
// Règles (course à 52 cases, comme le jeu de société) :
// - chaque joueur a 2 ou 4 chevaux, tous à l'écurie au départ ; il faut un 1 ou un 6 pour en sortir un ;
// - un 6 fait rejouer (pas un 1) ; trois 6 de suite : le tour passe sans bouger ;
// - arriver sur un cheval adverse le renvoie à son écurie (il lui faudra de nouveau un 1 ou un 6) et fait rejouer ;
// - les cases de départ et les cases étoilées protègent : pas de prise, plusieurs chevaux peuvent s'y tenir ;
// - après un tour complet, le cheval monte son couloir (5 cases) puis entre à la maison, avec le nombre exact ;
// - entrer à la maison fait rejouer ; le premier qui y a rentré tous ses chevaux gagne.
//
// État d'une partie (le même objet côté navigateur et côté serveur) :
//   { nb, places: [coin de chaque joueur, 0 à 3], pions: [[position de chaque cheval]], tour, de, six, gagnant, n }
//   position : -1 écurie, 0 à 50 piste (0 = case de départ du joueur), 51 à 55 couloir, 56 maison.
//   tour : indice du joueur qui doit jouer ; de : dé lancé en attente d'un choix (sinon null) ; six : 6 de suite ;
//   gagnant : indice du vainqueur (sinon null) ; n : nombre d'événements depuis le début.
(function () {
  const TOUR = 52, MAISON = 56, DERNIERE_PISTE = 50;
  const DEPARTS = [0, 13, 26, 39], SURES = [0, 8, 13, 21, 26, 34, 39, 47];
  const PLACES_PAR_NB = { 2: [0, 2], 3: [0, 1, 2], 4: [0, 1, 2, 3] };

  const copie = (e) => ({ nb: e.nb, places: e.places.slice(), pions: e.pions.map(p => p.slice()), tour: e.tour, de: e.de, six: e.six, gagnant: e.gagnant, n: e.n });
  const caseAbs = (place, pos) => (DEPARTS[place] + pos) % TOUR;
  const estSure = (abs) => SURES.includes(abs);

  function creer(o) {
    const nbJoueurs = Math.max(2, Math.min(4, (o && o.joueurs) | 0 || 2)), nb = o && o.nb === 4 ? 4 : 2;
    const places = PLACES_PAR_NB[nbJoueurs];
    return { nb, places: places.slice(), pions: places.map(() => Array(nb).fill(-1)), tour: Math.max(0, Math.min(nbJoueurs - 1, (o && o.premier) | 0)), de: null, six: 0, gagnant: null, n: 0 };
  }

  // Chevaux que le joueur du tour peut déplacer avec ce dé (indices, dans l'ordre).
  function coups(e, de) {
    const r = [];
    e.pions[e.tour].forEach((p, i) => { if (p === -1 ? de === 1 || de === 6 : p < MAISON && p + de <= MAISON) r.push(i); });
    return r;
  }
  const destination = (pos, de) => pos === -1 ? 0 : pos + de;

  // Lancer le dé (la valeur est fournie : hasard du navigateur en solo, du serveur en salon).
  // suite : "choix" (un cheval à choisir), "passe" (aucun coup possible) ou "trois_six" (tour perdu).
  function lancer(etat, valeur) {
    if (etat.gagnant != null || etat.de != null) return null;
    const e = copie(etat), j = e.tour, six = valeur === 6 ? e.six + 1 : 0;
    const evt = { t: "de", j, de: valeur, coups: [], suite: "choix" };
    const passer = () => { e.tour = (j + 1) % e.places.length; e.de = null; e.six = 0; };
    if (valeur === 6 && six >= 3) { evt.suite = "trois_six"; passer(); }
    else {
      const c = coups(e, valeur);
      if (!c.length) { evt.suite = "passe"; passer(); }
      else { e.de = valeur; e.six = six; evt.coups = c; }
    }
    e.n++; evt.n = e.n;
    return { etat: e, evt };
  }

  // Déplacer un cheval avec le dé en attente. Renvoie null si le coup n'est pas permis.
  function jouer(etat, pion) {
    if (etat.gagnant != null || etat.de == null || !coups(etat, etat.de).includes(pion)) return null;
    const e = copie(etat), j = e.tour, de = e.de, depuis = e.pions[j][pion], vers = destination(depuis, de), prises = [];
    if (vers <= DERNIERE_PISTE) {
      const a = caseAbs(e.places[j], vers);
      if (!estSure(a)) e.pions.forEach((liste, k) => { if (k === j) return;
        liste.forEach((p, q) => { if (p >= 0 && p <= DERNIERE_PISTE && caseAbs(e.places[k], p) === a) { prises.push([k, q]); liste[q] = -1; } }); });
    }
    e.pions[j][pion] = vers;
    const gagne = e.pions[j].every(p => p === MAISON), rejoue = !gagne && (de === 6 || prises.length > 0 || vers === MAISON);
    e.de = null;
    if (gagne) e.gagnant = j;
    else if (!rejoue) { e.tour = (j + 1) % e.places.length; e.six = 0; }
    e.n++;
    return { etat: e, evt: { t: "coup", j, de, pion, depuis, vers, prises, rejoue, gagne, n: e.n } };
  }

  // Un cheval du joueur j, à la position pos, peut-il être pris au prochain lancer d'un adversaire ?
  function menace(e, j, pos) {
    if (pos < 0 || pos > DERNIERE_PISTE) return false;
    const a = caseAbs(e.places[j], pos);
    if (estSure(a)) return false;
    return e.pions.some((liste, k) => k !== j && liste.some(p => { if (p < 0 || p > DERNIERE_PISTE) return false;
      const d = (a - caseAbs(e.places[k], p) + TOUR) % TOUR; return d >= 1 && d <= 6 && p + d <= DERNIERE_PISTE; }));
  }

  // Choix d'un robot (et du pilote automatique d'un joueur absent) : le coup qui a la meilleure note ; à égalité, le
  // cheval de plus petit indice. Notes entières, pour que le serveur (SQL) choisisse exactement le même coup.
  function noter(e, pion) {
    const j = e.tour, depuis = e.pions[j][pion], r = jouer(e, pion);
    if (!r) return null;
    const vers = r.evt.vers;
    let s = vers;
    if (vers === MAISON) s += 1000;
    if (r.evt.prises.length) s += 800 + r.evt.prises.reduce((t, [k, q]) => t + e.pions[k][q], 0);
    if (depuis === -1) s += 500;
    else if (depuis <= DERNIERE_PISTE && vers > DERNIERE_PISTE && vers < MAISON) s += 300;
    if (depuis !== -1 && vers <= DERNIERE_PISTE && estSure(caseAbs(e.places[j], vers))) s += 250;
    if (menace(r.etat, j, vers)) s -= 200;
    if (menace(e, j, depuis)) s += 200;
    return s;
  }
  function choisir(e) {
    if (e.de == null) return null;
    let meilleur = null, note = -Infinity;
    coups(e, e.de).forEach(i => { const s = noter(e, i); if (s > note) { note = s; meilleur = i; } });
    return meilleur;
  }

  // Classement : le vainqueur, puis le plus de chevaux rentrés, puis le plus de chemin parcouru.
  function classement(e) {
    return e.places.map((_, j) => ({ j, rentres: e.pions[j].filter(p => p === MAISON).length, chemin: e.pions[j].reduce((t, p) => t + p + 1, 0) }))
      .sort((a, b) => (b.j === e.gagnant) - (a.j === e.gagnant) || b.rentres - a.rentres || b.chemin - a.chemin || a.j - b.j);
  }
  // Rythme de la partie à l'écran, en millisecondes. Le serveur laisse la même durée aux téléphones avant de faire jouer
  // un robot ou de lancer le chrono du joueur suivant (fonction SQL _ch_duree : mêmes nombres, égalité vérifiée par test).
  const RYTHME = { de: 500, resultat: 370, passe: 800, trois_six: 1000, pas: 265, sortie: 500, prise: 950, maison: 750, souffle: 550 };
  const dureeEvt = (v) => v.t === "de" ? RYTHME.de + (v.suite === "choix" ? RYTHME.resultat : RYTHME[v.suite])
    : (v.depuis === -1 ? RYTHME.sortie : RYTHME.pas * (v.vers - v.depuis)) + (v.prises.length ? RYTHME.prise : v.vers === MAISON && !v.gagne ? RYTHME.maison : 0);
  const duree = (evts) => evts.reduce((t, v) => t + dureeEvt(v), 0);
  const tirerDe = (rnd) => 1 + Math.floor((rnd || Math.random)() * 6);

  // ---------- Plateau : grille de 15 × 15 cases (colonne, ligne), coin 0 en haut à gauche, sens des aiguilles ----------
  const PISTE = (function () {
    const c = [];
    for (let x = 1; x <= 5; x++) c.push([x, 6]);
    for (let y = 5; y >= 0; y--) c.push([6, y]);
    c.push([7, 0]);
    for (let y = 0; y <= 5; y++) c.push([8, y]);
    for (let x = 9; x <= 14; x++) c.push([x, 6]);
    c.push([14, 7]);
    for (let x = 14; x >= 9; x--) c.push([x, 8]);
    for (let y = 9; y <= 14; y++) c.push([8, y]);
    c.push([7, 14]);
    for (let y = 14; y >= 9; y--) c.push([6, y]);
    for (let x = 5; x >= 0; x--) c.push([x, 8]);
    c.push([0, 7], [0, 6]);
    return c;
  })();
  const COULOIRS = [[1, 2, 3, 4, 5].map(x => [x, 7]), [1, 2, 3, 4, 5].map(y => [7, y]), [13, 12, 11, 10, 9].map(x => [x, 7]), [13, 12, 11, 10, 9].map(y => [7, y])];
  const COINS = [[0, 0], [9, 0], [9, 9], [0, 9]];                         // coin haut-gauche de l'écurie de chaque place
  const BOXES = [[2, 2], [4, 2], [2, 4], [4, 4]];                         // centres des 4 boxes dans une écurie (en cases)
  const ARRIVEES = [[6.55, 7.5], [7.5, 6.55], [8.45, 7.5], [7.5, 8.45]];  // où se rangent les chevaux rentrés
  // Centre d'un cheval, en cases (0 à 15), avant rotation de la vue.
  function centre(place, pos, pion) {
    if (pos === -1) return [COINS[place][0] + BOXES[pion % 4][0], COINS[place][1] + BOXES[pion % 4][1]];
    if (pos >= MAISON) { const d = (pion - 1.5) * 0.3, [x, y] = ARRIVEES[place]; return place % 2 ? [x + d, y] : [x, y + d]; }
    const [x, y] = pos <= DERNIERE_PISTE ? PISTE[caseAbs(place, pos)] : COULOIRS[place][pos - DERNIERE_PISTE - 1];
    return [x + 0.5, y + 0.5];
  }
  // Rotation de la vue par quarts de tour (sens des aiguilles), pour que le joueur voie son écurie en bas à gauche.
  function tourner(x, y, quarts) { for (let k = ((quarts % 4) + 4) % 4; k > 0; k--) [x, y] = [15 - y, x]; return [x, y]; }
  const quartsPour = (place) => [3, 2, 1, 0][place];

  // ---------- Pseudos des robots : des milliers de combinaisons, 16 caractères au plus ----------
  const PRENOMS = ("Léa Tom Inès Hugo Lina Malo Jade Noé Sacha Zoé Enzo Lou Nina Théo Maya Axel Léon Rose Yanis Elsa Milo Anna Eden Paul Lola Naël Iris Adam Jules Mila "
    + "Noah Chloé Lucas Emma Nathan Manon Louis Camille Arthur Sarah Gabin Alice Raphaël Lucie Ethan Clara Tiago Julia Maël Agathe Robin Margot Liam Salomé Marius Romane "
    + "Victor Juliette Oscar Louise Simon Ambre Basile Capucine Samuel Apolline Côme Garance Ilyès Soline Kylian Maëlle Rayan Océane Mathis Elise Timéo Clémence Nolan Albane "
    + "Bastien Aurore Dorian Flavie Erwan Gaëlle Florian Hélène Gaspard Ilona Hadrien Jeanne Ismaël Karine Joris Laure Killian Marion Lilian Nadia Maxence Ophélie Nils Perrine "
    + "Octave Rachel Pablo Sonia Quentin Tiphaine Rémi Ursule Soan Valentine Titouan Wendy Ugo Yasmine Valentin Zélie William Amandine Xavier Bérénice Youssef Coralie").split(" ");
  const BETES = "Renard Loup Panda Tigre Lynx Hibou Koala Faucon Dauphin Bison Gecko Castor Poney Zèbre Lama Otarie Pingouin Hérisson Colibri Blaireau Furet Mouette Pivert Marmotte Tortue Requin Lapin Corbeau Girafe Jaguar".split(" ");
  const TITRES = "Petit Grand Super Mini Lucky Speedy Baby Doc Capitaine Miss Mister Papy Tata Tonton Chef Maître Roi Reine Baron Agent".split(" ");
  const sansAccent = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  function nomRobot(rnd, deja) {
    const r = rnd || Math.random, pris = new Set((deja || []).map(x => String(x).toLowerCase()));
    const un = (liste) => liste[Math.floor(r() * liste.length)], nombre = (max) => 1 + Math.floor(r() * max);
    for (let essai = 0; essai < 40; essai++) {
      const style = Math.floor(r() * 7), p = un(PRENOMS);
      let nom = style === 0 ? p
        : style === 1 ? p + nombre(99)
        : style === 2 ? sansAccent(p).toLowerCase() + "_" + String(nombre(95)).padStart(2, "0")
        : style === 3 ? un(TITRES) + un(BETES)
        : style === 4 ? un(BETES) + nombre(999)
        : style === 5 ? p + "." + String.fromCharCode(65 + Math.floor(r() * 26))
        : sansAccent(p).toLowerCase() + sansAccent(un(BETES)).toLowerCase();
      nom = nom.slice(0, 16);
      if (!pris.has(nom.toLowerCase())) return nom;
    }
    return "Joueur" + nombre(9999);
  }

  // ---------- Mémoire locale : salons rejoints, réglages, partie rapide en cours, compteurs ----------
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  };
  const cleStock = (profil) => "quotidien_chevaux_" + profil;
  function etatValide(e) {
    return !!e && typeof e === "object" && (e.nb === 2 || e.nb === 4) && Array.isArray(e.places) && e.places.length >= 2 && e.places.length <= 4
      && e.places.every(p => Number.isInteger(p) && p >= 0 && p <= 3) && new Set(e.places).size === e.places.length
      && Array.isArray(e.pions) && e.pions.length === e.places.length && e.pions.every(l => Array.isArray(l) && l.length === e.nb && l.every(p => Number.isInteger(p) && p >= -1 && p <= MAISON))
      && Number.isInteger(e.tour) && e.tour >= 0 && e.tour < e.places.length && (e.de === null || (Number.isInteger(e.de) && e.de >= 1 && e.de <= 6))
      && Number.isInteger(e.six) && (e.gagnant === null || Number.isInteger(e.gagnant)) && Number.isInteger(e.n);
  }
  const DELAI_ABANDON = 24 * 3600 * 1000;   // une partie rapide laissée plus de 24 heures est abandonnée
  function lire(profil) {
    let e = store.get(cleStock(profil)); if (!e || typeof e !== "object" || Array.isArray(e)) e = {}; // contenu inattendu : on repart de zéro
    const s = e.solo && typeof e.solo === "object" && etatValide(e.solo.etat) && Array.isArray(e.solo.sieges) && e.solo.sieges.length === e.solo.etat.places.length
      && !(e.solo.maj && Date.now() - e.solo.maj > DELAI_ABANDON) ? e.solo : null;
    return { salons: Array.isArray(e.salons) ? e.salons.filter(x => x && typeof x.code === "string") : [],
      adversaires: [1, 2, 3].includes(e.adversaires) ? e.adversaires : 3, nb: e.nb === 4 ? 4 : 2,
      parties: e.parties | 0, victoires: e.victoires | 0, solo: s };
  }
  const ecrire = (profil, f) => { const e = lire(profil); f(e); store.set(cleStock(profil), e); return e; };
  const memoriserSalon = (profil, s) => ecrire(profil, e => { e.salons = [{ code: s.code, titre: s.titre || s.code }].concat(e.salons.filter(x => x.code !== s.code)).slice(0, 8); });
  const oublierSalon = (profil, code) => ecrire(profil, e => { e.salons = e.salons.filter(x => x.code !== code); });
  const reglages = (profil, r) => ecrire(profil, e => { if ([1, 2, 3].includes(r.adversaires)) e.adversaires = r.adversaires; if (r.nb === 2 || r.nb === 4) e.nb = r.nb; });
  const garderSolo = (profil, solo) => ecrire(profil, e => { e.solo = solo ? Object.assign({}, solo, { maj: Date.now() }) : null; });
  const enregistrerPartie = (profil, gagnee) => ecrire(profil, e => { e.parties++; if (gagnee) e.victoires++; e.solo = null; });

  window.QuotidienChevaux = { TOUR, MAISON, DERNIERE_PISTE, DEPARTS, SURES, PLACES_PAR_NB, PISTE, COULOIRS, COINS, BOXES,
    RYTHME, duree, creer, coups, destination, lancer, jouer, menace, noter, choisir, classement, tirerDe, caseAbs, estSure, centre, tourner, quartsPour,
    nomRobot, etatValide, lire, memoriserSalon, oublierSalon, reglages, garderSolo, enregistrerPartie };
})();
