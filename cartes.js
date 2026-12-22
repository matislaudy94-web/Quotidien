// Mini-jeu « Dernière carte » : moteur (paquet, donne, règles, variantes, robots, mémoire locale). Aucune XP, aucun lien
// avec la grille du jour. Les mêmes règles sont écrites en SQL pour les salons en ligne (fonctions _dc_*, voir
// sql/2026-12-22_derniere_carte.sql) : toute modification doit être faite des deux côtés, puis vérifiée par
// node tests/test_cartes_sql.js (les deux moteurs rejouent les mêmes parties et doivent donner les mêmes états).
//
// Un jeu de défausse, de la famille du « huit américain » : on pose une carte de la même famille ou de la même valeur
// que celle du dessus ; le premier qui n'a plus de carte gagne la manche. Le paquet, les familles, les noms et les
// dessins des cartes sont ceux de Quotidien : rien n'est repris d'un jeu du commerce.
//
// Le paquet : 108 cartes, numérotées de 0 à 107.
// - 4 familles (0 Soleil, 1 Vague, 2 Trèfle, 3 Lune) de 25 cartes : un 0, deux fois les chiffres de 1 à 9,
//   2 « Blocage », 2 « Demi-tour », 2 « +2 ». La carte c d'une famille : c = 25 × famille + rang (rang 0 : le 0 ;
//   1 à 18 : les chiffres ; 19, 20 : Blocage ; 21, 22 : Demi-tour ; 23, 24 : +2).
// - 100 à 103 : « Joker » (on choisit la famille) ; 104 à 107 : « Joker +4 ».
// Valeur d'une carte : 0 à 9, puis 10 Blocage, 11 Demi-tour, 12 +2, 13 Joker, 14 Joker +4.
//
// Règles de base :
// - chacun reçoit 7 cartes (5 ou 9 au choix) ; la première carte retournée est toujours un chiffre ;
// - à son tour, on pose une carte de la famille demandée, ou de la même valeur que celle du dessus, ou un joker ;
// - sinon on pioche une carte : si elle se pose, on peut la jouer tout de suite, sinon le tour passe ;
// - Blocage : le suivant passe son tour. Demi-tour : le sens change (à 2 joueurs, il vaut un Blocage).
//   +2 : le suivant pioche 2 cartes et passe. Joker : on choisit la famille. Joker +4 : en plus, le suivant pioche 4
//   cartes et passe ;
// - avec une seule carte en main, il faut l'annoncer (« Dernière carte ! »), en posant l'avant-dernière ou juste après.
//   Tant qu'elle n'est pas annoncée et que personne n'a rejoué, n'importe quel autre joueur peut dire « Contre ! » :
//   l'étourdi pioche 2 cartes. Le premier des deux qui parle l'emporte ; dès que le joueur suivant joue, l'oubli est effacé ;
// - le premier qui n'a plus de carte gagne la manche (1 point). La partie se joue en 1, 3, 5 ou 10 manches gagnées.
// Variantes, choisies à la création de la partie (objet « regles ») :
// - cumul : un +2 se pose sur un +2, un +4 sur un +4 ; le premier qui ne peut pas renchérir pioche le total ;
// - pioche : on pioche jusqu'à tirer une carte qui se pose ;
// - sept : un 7 fait échanger sa main avec le joueur de son choix, un 0 fait passer toutes les mains au voisin ;
// - annonce : faux pour jouer sans l'annonce de la dernière carte (ni « Contre ! »).
//
// État d'une partie (le même objet côté navigateur et côté serveur) :
//   { nb, regles, mains: [[cartes de chaque joueur]], pioche: [cartes, la prochaine à la fin], defausse: [cartes, le
//     dessus à la fin], famille (demandée), sens (1 ou -1), tour, cumul (cartes à piocher en attente), piochee (carte
//     tirée à ce tour, qu'on peut encore poser ; sinon null), passes (tours de suite sans carte posée ni piochée),
//     oubli (le joueur qui a une seule carte et ne l'a pas annoncée, tant qu'on peut le contrer ; sinon null),
//     gagnant (de la manche, sinon null), champion (de la partie, sinon null), manche, premier (qui a commencé la
//     manche), scores (manches gagnées), points (valeur des cartes restées en main, cumulée : départage), graine
//     (pour remélanger la défausse quand la pioche est vide), n (nombre d'événements depuis le début) }
// Les mains des autres et la pioche ne sortent jamais du serveur : un téléphone ne reçoit que la « vue » de son siège.
(function () {
  const TOTAL = 108, B = 10, D = 11, P2 = 12, J = 13, P4 = 14;
  const FAMILLES = ["Soleil", "Vague", "Trèfle", "Lune"];
  const NOMS = { 10: "Blocage", 11: "Demi-tour", 12: "+2", 13: "Joker", 14: "Joker +4" };
  const MODULO = 2147483647, FACTEUR = 48271;

  const famille = (c) => c < 100 ? Math.floor(c / 25) : 4;
  const valeur = (c) => { if (c >= 104) return P4; if (c >= 100) return J; const k = c % 25; return k === 0 ? 0 : k <= 18 ? (k - 1) % 9 + 1 : k <= 20 ? B : k <= 22 ? D : P2; };
  const points = (c) => { const v = valeur(c); return v <= 9 ? v : v <= 12 ? 20 : 50; };
  const nomCarte = (c) => { const v = valeur(c); return v >= J ? NOMS[v] : (v <= 9 ? String(v) : NOMS[v]) + " de " + FAMILLES[famille(c)]; };

  function regles(o) {
    o = o || {};
    return { cumul: !!o.cumul, pioche: !!o.pioche, sept: !!o.sept, annonce: o.annonce !== false,
      main: [5, 7, 9].includes(o.main) ? o.main : 7, but: [1, 3, 5, 10].includes(o.but) ? o.but : 3 };
  }
  const copie = (e) => Object.assign({}, e, { regles: Object.assign({}, e.regles), mains: e.mains.map(m => m.slice()), pioche: e.pioche.slice(),
    defausse: e.defausse.slice(), scores: e.scores.slice(), points: e.points.slice() });
  const dessus = (e) => e.defausse[e.defausse.length - 1];
  const suivant = (e, j, pas) => ((j + e.sens * pas) % e.nb + e.nb) % e.nb;
  const pointsMain = (m) => m.reduce((t, c) => t + points(c), 0);

  // Mélange reproductible (le même en SQL) : sert à remettre la défausse en pioche. Renvoie la liste et la graine suivante.
  function melanger(liste, graine) {
    const a = liste.slice(); let g = graine;
    for (let i = a.length - 1; i > 0; i--) { g = (g * FACTEUR) % MODULO; const k = g % (i + 1); const t = a[i]; a[i] = a[k]; a[k] = t; }
    return { liste: a, graine: g };
  }
  // Mélange d'un paquet neuf, avec le hasard fourni (navigateur en solo ; le serveur a le sien).
  function paquetMele(rnd) {
    const r = rnd || Math.random, a = Array.from({ length: TOTAL }, (_, i) => i);
    for (let i = TOTAL - 1; i > 0; i--) { const k = Math.floor(r() * (i + 1)); const t = a[i]; a[i] = a[k]; a[k] = t; }
    return a;
  }
  // Une donne est « équilibrée » quand aucun joueur n'est nettement mieux servi qu'un autre : entre deux mains, l'écart
  // est d'une carte spéciale au plus (Blocage, Demi-tour, +2, jokers) et d'un joker au plus. Les cartes sont
  // distribuées une par une : la k-ième carte du paquet va au joueur k modulo nb.
  function equilibre(paquet, nb, main) {
    const sp = Array(nb).fill(0), jk = Array(nb).fill(0);
    for (let k = 0; k < nb * main; k++) { const v = valeur(paquet[k]); if (v >= B) sp[k % nb]++; if (v >= J) jk[k % nb]++; }
    return Math.max(...sp) - Math.min(...sp) <= 1 && Math.max(...jk) - Math.min(...jk) <= 1;
  }
  // Rééquilibre un paquet mélangé, sans toucher au hasard du reste : tant qu'une main a deux jokers de plus qu'une
  // autre, un de ses jokers est échangé contre un chiffre de la main la moins servie ; puis de même pour les cartes
  // spéciales (un Blocage, un Demi-tour ou un +2 contre un chiffre). À égalité, on part d'un siège tiré par le paquet
  // lui-même (sa dernière carte), pour qu'aucun siège ne soit favorisé. Le même calcul est fait en SQL (_dc_equilibrer).
  function equilibrer(paquet, nb, main) {
    const p = paquet.slice(), d = p[TOTAL - 1] % nb;
    for (let passe = 0; passe < 2; passe++) {
      const compte = (c) => passe === 0 ? valeur(c) >= J : valeur(c) >= B, donnee = (c) => passe === 0 ? valeur(c) >= J : valeur(c) >= B && valeur(c) < J;
      for (let tourne = 0; tourne < 200; tourne++) {
        const q = Array(nb).fill(0);
        for (let k = 0; k < nb * main; k++) if (compte(p[k])) q[k % nb]++;
        let haut = d, bas = d;
        for (let i = 1; i < nb; i++) { const k = (d + i) % nb; if (q[k] > q[haut]) haut = k; if (q[k] < q[bas]) bas = k; }
        if (q[haut] - q[bas] <= 1) break;
        let x = -1, y = -1, z = -1;   // x : la carte à donner ; y : un chiffre de la main la moins servie ; z : à défaut, une carte qui n'est pas un joker
        for (let k = 0; k < nb * main; k++) {
          if (k % nb === haut && x < 0 && donnee(p[k])) x = k;
          if (k % nb === bas && y < 0 && valeur(p[k]) <= 9) y = k;
          if (k % nb === bas && z < 0 && valeur(p[k]) < J) z = k;
        }
        if (y < 0) y = z;
        if (x < 0 || y < 0) break;
        const t = p[x]; p[x] = p[y]; p[y] = t;
      }
    }
    return p;
  }
  // Paquet mélangé puis rééquilibré : celui de toutes les donnes, contre les robots comme en salon.
  const paquetEquilibre = (rnd, nb, main) => equilibrer(paquetMele(rnd), nb, main);
  const tirerGraine = (rnd) => 1 + Math.floor((rnd || Math.random)() * (MODULO - 1));

  // Ce que tout le monde voit de la partie (ni les mains, ni la pioche). Chaque événement en emporte une copie
  // (« apres ») : un téléphone n'a qu'à l'afficher, sans refaire les règles.
  function publique(e) {
    return { nbs: e.mains.map(m => m.length), pioche: e.pioche.length, dessus: dessus(e), sous: e.defausse.length > 1 ? e.defausse[e.defausse.length - 2] : null,
      famille: e.famille, sens: e.sens, tour: e.tour, cumul: e.cumul, piochee: e.piochee != null, oubli: e.oubli == null ? null : e.oubli, gagnant: e.gagnant, champion: e.champion,
      manche: e.manche, premier: e.premier, scores: e.scores.slice(), points: e.points.slice() };
  }
  // Ce qu'un siège voit : la partie publique, sa main, et la carte qu'il vient de piocher s'il peut encore la poser.
  // moi : indice du siège, ou null pour un spectateur.
  function vue(e, moi) {
    return Object.assign(publique(e), { nb: e.nb, regles: Object.assign({}, e.regles), n: e.n, main: moi == null ? null : e.mains[moi].slice(),
      ma_piochee: moi != null && e.tour === moi ? e.piochee : null });
  }
  // Un événement tel qu'un siège le reçoit : « secret » (les mains qui ont changé) est réduit à la sienne.
  function vueEvt(evt, moi) {
    const s = {}; if (moi != null && evt.secret && evt.secret[moi]) s[moi] = evt.secret[moi];
    return Object.assign({}, evt, { secret: s });
  }
  // Termine un événement : numéro, vue publique, mains qui ont changé depuis « avant ».
  function clore(avant, e, evt) {
    e.n = avant.n + 1; evt.n = e.n; evt.apres = publique(e); evt.secret = {};
    e.mains.forEach((m, k) => { const a = avant.mains[k]; if (!a || a.length !== m.length || a.some((c, i) => c !== m[i])) evt.secret[k] = m.slice(); });
    return { etat: e, evt };
  }

  // Nouvelle manche. o : { nb, regles, paquet (108 cartes mélangées), premier, graine } et, pour une manche qui suit,
  // { manche, scores, points, n } de la précédente. La première carte de la défausse est le premier chiffre du talon.
  function donner(o) {
    const nb = Math.max(2, Math.min(6, o.nb | 0)), r = regles(o.regles), paquet = o.paquet;
    const mains = Array.from({ length: nb }, () => []);
    for (let k = 0; k < nb * r.main; k++) mains[k % nb].push(paquet[k]);
    const talon = paquet.slice(nb * r.main), i = talon.findIndex(c => valeur(c) <= 9), premiere = talon.splice(i, 1)[0];
    const e = { nb, regles: r, mains, pioche: talon, defausse: [premiere], famille: famille(premiere), sens: 1, tour: ((o.premier | 0) % nb + nb) % nb,
      cumul: 0, piochee: null, passes: 0, oubli: null, gagnant: null, champion: null, manche: o.manche || 1, premier: ((o.premier | 0) % nb + nb) % nb,
      scores: o.scores ? o.scores.slice() : Array(nb).fill(0), points: o.points ? o.points.slice() : Array(nb).fill(0), graine: o.graine, n: 0 };
    return clore({ n: o.n || 0, mains: [] }, e, { t: "donne", manche: e.manche, premier: e.premier });
  }
  // La manche suivante d'une partie : le joueur d'après commence, les scores continuent.
  const mancheSuivante = (e, paquet) => donner({ nb: e.nb, regles: e.regles, paquet, premier: (e.premier + 1) % e.nb, graine: e.graine,
    manche: e.manche + 1, scores: e.scores, points: e.points, n: e.n });

  // La carte c se pose-t-elle maintenant, pour le joueur du tour ?
  function jouable(e, c) {
    const v = valeur(c), vd = valeur(dessus(e));
    if (e.piochee != null && c !== e.piochee) return false;            // après avoir pioché : seulement la carte tirée
    if (e.cumul > 0) return e.regles.cumul && v === vd;                // des cartes à piocher en attente : on ne peut que renchérir
    if (v >= J) return true;
    return famille(c) === e.famille || (vd < J && v === vd);
  }
  const coups = (e) => e.gagnant != null ? [] : e.mains[e.tour].filter(c => jouable(e, c));
  // La même question posée par un téléphone, qui ne connaît que la vue de son siège (voir « vue ») : sa carte c se pose-t-elle ?
  const jouableVue = (v, c) => jouable({ piochee: v.ma_piochee, cumul: v.cumul, regles: v.regles, famille: v.famille, defausse: [v.dessus] }, c);
  const coupsVue = (v, moi) => v.gagnant != null || moi == null || v.tour !== moi || !v.main ? [] : v.main.filter(c => jouableVue(v, c));

  // Le joueur j pioche nb cartes (moins s'il n'en reste pas). La défausse, sauf son dessus, redevient la pioche quand
  // celle-ci est vide. Modifie e ; renvoie le nombre de cartes tirées.
  function tirer(e, j, nb) {
    let t = 0;
    for (; t < nb; t++) {
      if (!e.pioche.length && e.defausse.length > 1) { const m = melanger(e.defausse.slice(0, -1), e.graine); e.pioche = m.liste; e.graine = m.graine; e.defausse = e.defausse.slice(-1); }
      if (!e.pioche.length) break;
      e.mains[j].push(e.pioche.pop());
    }
    return t;
  }
  // Fin de manche : un point au gagnant, les cartes restées en main comptent contre leur joueur (départage).
  function finir(e, j, evt) {
    e.gagnant = j; e.scores[j]++; e.cumul = 0; e.piochee = null;
    e.mains.forEach((m, k) => { e.points[k] += pointsMain(m); });
    if (e.scores[j] >= e.regles.but) e.champion = j;
    evt.fin = true; evt.mains = e.mains.map(m => m.slice());
  }

  // Poser une carte. choix : la famille demandée (joker), ou le joueur avec qui échanger (7, variante « sept »).
  // annonce : « Dernière carte ! » dite en posant l'avant-dernière ; sans elle, le joueur peut être contré (voir contrer)
  // jusqu'au coup suivant. Renvoie {etat, evt}, ou null si le coup n'est pas permis.
  function jouer(etat, carte, choix, annonce) {
    if (etat.gagnant != null) return null;
    const j = etat.tour, v = valeur(carte);
    if (!etat.mains[j].includes(carte) || !jouable(etat, carte)) return null;
    const reste = etat.mains[j].length - 1, echange = etat.regles.sept && v === 7 && reste > 0, ronde = etat.regles.sept && v === 0 && reste > 0;
    if (v >= J && !(Number.isInteger(choix) && choix >= 0 && choix <= 3)) return null;
    if (echange && !(Number.isInteger(choix) && choix >= 0 && choix < etat.nb && choix !== j)) return null;
    const e = copie(etat), evt = { t: "pose", j, carte, effet: null, cible: null };
    e.mains[j].splice(e.mains[j].indexOf(carte), 1); e.defausse.push(carte);
    e.famille = v >= J ? choix : famille(carte); e.piochee = null; e.passes = 0; e.oubli = null;
    if (reste === 0) { finir(e, j, evt); return clore(etat, e, evt); }
    let pas = 1;
    if (v === B) { evt.effet = "blocage"; evt.cible = suivant(e, j, 1); pas = 2; }
    else if (v === D) { e.sens = -e.sens; evt.effet = "demi"; if (e.nb === 2) pas = 2; }
    else if (v === P2 || v === P4) {
      const q = v === P2 ? 2 : 4; evt.effet = v === P2 ? "plus2" : "plus4"; evt.cible = suivant(e, j, 1);
      if (e.regles.cumul) e.cumul += q; else { evt.tirees = tirer(e, evt.cible, q); pas = 2; }
    }
    else if (v === J) evt.effet = "joker";
    else if (echange) { evt.effet = "echange"; evt.cible = choix; const m = e.mains[j]; e.mains[j] = e.mains[choix]; e.mains[choix] = m; }
    else if (ronde) { evt.effet = "ronde"; const anciennes = e.mains.slice(); anciennes.forEach((m, k) => { e.mains[suivant(e, k, 1)] = m; }); }
    // Une seule carte en main après avoir posé : il fallait l'annoncer. (Pas après un échange : les mains ont changé de joueur.)
    if (reste === 1 && !echange && !ronde) { if (e.regles.annonce && !annonce) { evt.oubli = true; e.oubli = j; } else evt.derniere = true; }
    e.tour = suivant(e, j, pas);
    return clore(etat, e, evt);
  }

  // Piocher. S'il y a des cartes en attente (variante « cumul »), on les prend toutes et le tour passe. Sinon une carte
  // (ou, variante « pioche », jusqu'à une carte qui se pose) : si elle se pose, le joueur choisit de la jouer ou de la
  // garder (passer) ; sinon le tour passe. suite : "encaisse", "choix" ou "passe".
  function piocher(etat) {
    if (etat.gagnant != null || etat.piochee != null) return null;
    const e = copie(etat), j = e.tour, evt = { t: "pioche", j, tirees: 0, suite: "passe" };
    e.oubli = null;
    if (e.cumul > 0) { evt.tirees = tirer(e, j, e.cumul); evt.suite = "encaisse"; e.cumul = 0; e.passes = 0; e.tour = suivant(e, j, 1); return clore(etat, e, evt); }
    let bonne = null;
    do {
      if (!tirer(e, j, 1)) break;
      evt.tirees++;
      const c = e.mains[j][e.mains[j].length - 1];
      if (jouable(e, c)) bonne = c;
    } while (bonne == null && e.regles.pioche);
    e.passes = evt.tirees ? 0 : e.passes + 1;
    if (bonne != null) { e.piochee = bonne; evt.suite = "choix"; }
    else if (e.passes >= e.nb) {
      // Plus rien à piocher et personne ne pose : la manche va à la main la plus légère (points, puis nombre de cartes).
      let g = 0;
      for (let k = 1; k < e.nb; k++) { const a = pointsMain(e.mains[k]), b = pointsMain(e.mains[g]); if (a < b || (a === b && e.mains[k].length < e.mains[g].length)) g = k; }
      evt.bloque = true; finir(e, g, evt);
    }
    else e.tour = suivant(e, j, 1);
    return clore(etat, e, evt);
  }
  // Garder la carte qu'on vient de piocher : le tour passe.
  function passer(etat) {
    if (etat.gagnant != null || etat.piochee == null) return null;
    const e = copie(etat), j = e.tour;
    e.piochee = null; e.oubli = null; e.tour = suivant(e, j, 1);
    return clore(etat, e, { t: "passe", j });
  }
  // « Dernière carte ! » dite après coup par le joueur j, qui l'avait oubliée : plus personne ne peut le contrer.
  function annoncer(etat, j) {
    if (etat.gagnant != null || etat.oubli == null || etat.oubli !== j) return null;
    const e = copie(etat); e.oubli = null;
    return clore(etat, e, { t: "annonce", j });
  }
  // « Contre ! » dit par le joueur j : celui qui n'a pas annoncé sa dernière carte pioche 2 cartes. Le tour ne change pas.
  function contrer(etat, j) {
    if (etat.gagnant != null || etat.oubli == null || etat.oubli === j || !Number.isInteger(j) || j < 0 || j >= etat.nb) return null;
    const e = copie(etat), cible = e.oubli; e.oubli = null;
    return clore(etat, e, { t: "contre", j, cible, tirees: tirer(e, cible, 2) });
  }

  // ---------- Robot (et pilote automatique d'un joueur absent) ----------
  // Note d'une carte posable ; la meilleure est jouée, à égalité celle de plus petit numéro. Notes entières, pour que
  // le serveur (SQL) choisisse exactement la même carte.
  function noter(e, c) {
    const j = e.tour, v = valeur(c), main = e.mains[j], proche = e.mains[suivant(e, j, 1)].length <= 2;
    const memes = main.filter(x => x !== c && famille(x) === famille(c)).length;
    let s = v <= 9 ? 100 + v + 3 * memes : v <= P2 ? 130 + 3 * memes + (proche ? 200 : 0) : v === J ? 40 : 30 + (proche ? 400 : 0);
    if (e.regles.sept && main.length > 1) {
      if (v === 7) { let mini = 999; e.mains.forEach((m, k) => { if (k !== j && m.length < mini) mini = m.length; }); s += mini < main.length - 1 ? 250 : -90; }
      if (v === 0) s += e.mains[suivant(e, j, -1)].length < main.length - 1 ? 250 : -90;
    }
    return s;
  }
  // Un robot oublie d'annoncer sa dernière carte une fois sur huit (décidé par l'état, donc pareil des deux côtés).
  const robotAnnonce = (e) => (e.graine + 13 * e.n) % 8 !== 0;
  // Un robot dont le tour arrive contre trois fois sur quatre le joueur qui n'a pas annoncé (même principe).
  // (Division par 8 avant le reste : sans elle, ce tirage serait lié à celui de l'oubli, et un robot étourdi toujours contré.)
  const robotContre = (e) => Math.floor((e.graine + 7 * e.n) / 8) % 4 !== 0;
  // L'action du joueur du tour : {a: "jouer", carte, choix, annonce}, {a: "piocher"}, {a: "passer"} ou, pour un robot
  // qui en surprend un autre, {a: "contrer", j} (il jouera ensuite).
  // bot : vrai pour un robot ; faux quand le serveur joue pour un joueur absent (il annonce toujours, ne contre jamais).
  function choisir(e, bot) {
    if (e.gagnant != null) return null;
    if (bot && e.oubli != null && e.oubli !== e.tour && robotContre(e)) return { a: "contrer", j: e.tour };
    const j = e.tour, main = e.mains[j], possibles = coups(e);
    if (!possibles.length) return { a: e.piochee != null ? "passer" : "piocher" };
    let carte = null, note = -Infinity;
    possibles.slice().sort((a, b) => a - b).forEach(c => { const s = noter(e, c); if (s > note) { note = s; carte = c; } });
    const v = valeur(carte); let choix = null;
    if (v >= J) { // la famille dont il lui reste le plus de cartes
      let mieux = -1;
      for (let f = 0; f < 4; f++) { const q = main.filter(x => x !== carte && famille(x) === f).length; if (q > mieux) { mieux = q; choix = f; } }
    } else if (e.regles.sept && v === 7 && main.length > 1) { // la main la plus courte, en partant de son voisin
      let mini = 999;
      for (let pas = 1; pas < e.nb; pas++) { const k = suivant(e, j, pas); if (e.mains[k].length < mini) { mini = e.mains[k].length; choix = k; } }
    }
    return { a: "jouer", carte, choix, annonce: main.length === 2 ? (bot ? robotAnnonce(e) : true) : false };
  }
  // Applique une action (celle d'un robot, ou celle qu'un joueur demande) : renvoie {etat, evt} ou null.
  function agir(e, action) {
    if (!action) return null;
    return action.a === "jouer" ? jouer(e, action.carte, action.choix == null ? null : action.choix, !!action.annonce) : action.a === "piocher" ? piocher(e) : action.a === "passer" ? passer(e)
      : action.a === "annoncer" ? annoncer(e, action.j) : action.a === "contrer" ? contrer(e, action.j) : null;
  }

  // Classement de la partie : manches gagnées, puis le moins de points restés en main.
  function classement(e) {
    return e.scores.map((s, j) => ({ j, manches: s, points: e.points[j] })).sort((a, b) => (b.j === e.champion) - (a.j === e.champion) || b.manches - a.manches || a.points - b.points || a.j - b.j);
  }

  // Rythme de la partie à l'écran, en millisecondes. Le serveur laisse la même durée aux téléphones avant de faire jouer
  // un robot ou de lancer le chrono du joueur suivant (fonction SQL _dc_duree : mêmes nombres, égalité vérifiée par test).
  // oubli : le temps laissé, après une avant-dernière carte posée sans annonce, pour dire « Dernière carte ! » ou « Contre ! »
  // avant qu'un robot ne s'en mêle.
  const RYTHME = { donne: 1500, pose: 600, effet: 650, oubli: 2600, annonce: 700, contre: 1100, pioche: 380, carte: 130, passe: 350, fin: 900, souffle: 850, pause: 8000 };
  const dureeEvt = (v) => v.t === "donne" ? RYTHME.donne : v.t === "passe" ? RYTHME.passe : v.t === "annonce" ? RYTHME.annonce : v.t === "contre" ? RYTHME.contre
    : v.t === "pioche" ? RYTHME.pioche + RYTHME.carte * Math.min(v.tirees, 6) + (v.fin ? RYTHME.fin : 0)
    : RYTHME.pose + (v.effet ? RYTHME.effet : 0) + (v.oubli ? RYTHME.oubli : 0) + (v.fin ? RYTHME.fin : 0);
  const duree = (evts) => evts.reduce((t, v) => t + dureeEvt(v), 0);

  // ---------- Mémoire locale : salons rejoints, réglages, partie contre les robots en cours, compteurs ----------
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  };
  const cleStock = (profil) => "quotidien_cartes_" + profil;
  const entiers = (l, min, max) => Array.isArray(l) && l.every(x => Number.isInteger(x) && x >= min && x <= max);
  function etatValide(e) {
    if (!e || typeof e !== "object" || !Number.isInteger(e.nb) || e.nb < 2 || e.nb > 6 || !e.regles || typeof e.regles !== "object") return false;
    if (!Array.isArray(e.mains) || e.mains.length !== e.nb || !e.mains.every(m => entiers(m, 0, TOTAL - 1)) || !entiers(e.pioche, 0, TOTAL - 1) || !entiers(e.defausse, 0, TOTAL - 1) || !e.defausse.length) return false;
    const toutes = e.mains.reduce((t, m) => t.concat(m), []).concat(e.pioche, e.defausse);
    if (toutes.length !== TOTAL || new Set(toutes).size !== TOTAL) return false;
    return [0, 1, 2, 3].includes(e.famille) && (e.sens === 1 || e.sens === -1) && Number.isInteger(e.tour) && e.tour >= 0 && e.tour < e.nb
      && Number.isInteger(e.cumul) && e.cumul >= 0 && (e.piochee === null || e.mains[e.tour].includes(e.piochee)) && Number.isInteger(e.passes)
      && (e.oubli == null || (Number.isInteger(e.oubli) && e.oubli >= 0 && e.oubli < e.nb && e.mains[e.oubli].length === 1))
      && (e.gagnant === null || (Number.isInteger(e.gagnant) && e.gagnant >= 0 && e.gagnant < e.nb)) && (e.champion === null || e.champion === e.gagnant)
      && Number.isInteger(e.manche) && Number.isInteger(e.premier) && entiers(e.scores, 0, 99) && e.scores.length === e.nb && entiers(e.points, 0, 99999) && e.points.length === e.nb
      && Number.isInteger(e.graine) && e.graine > 0 && e.graine < MODULO && Number.isInteger(e.n);
  }
  const DELAI_ABANDON = 24 * 3600 * 1000;   // une partie laissée plus de 24 heures est abandonnée
  function lire(profil) {
    let e = store.get(cleStock(profil)); if (!e || typeof e !== "object" || Array.isArray(e)) e = {};
    const s = e.solo && typeof e.solo === "object" && etatValide(e.solo.etat) && Array.isArray(e.solo.sieges) && e.solo.sieges.length === e.solo.etat.nb
      && !(e.solo.maj && Date.now() - e.solo.maj > DELAI_ABANDON) ? e.solo : null;
    return { salons: Array.isArray(e.salons) ? e.salons.filter(x => x && typeof x.code === "string") : [],
      adversaires: [1, 2, 3, 4, 5].includes(e.adversaires) ? e.adversaires : 3, regles: regles(e.regles),
      parties: e.parties | 0, victoires: e.victoires | 0, manches: e.manches | 0, solo: s };
  }
  const ecrire = (profil, f) => { const e = lire(profil); f(e); store.set(cleStock(profil), e); return e; };
  const memoriserSalon = (profil, s) => ecrire(profil, e => { e.salons = [{ code: s.code, titre: s.titre || s.code }].concat(e.salons.filter(x => x.code !== s.code)).slice(0, 8); });
  const oublierSalon = (profil, code) => ecrire(profil, e => { e.salons = e.salons.filter(x => x.code !== code); });
  const reglages = (profil, r) => ecrire(profil, e => { if ([1, 2, 3, 4, 5].includes(r.adversaires)) e.adversaires = r.adversaires; if (r.regles) e.regles = regles(Object.assign({}, e.regles, r.regles)); });
  const garderSolo = (profil, solo) => ecrire(profil, e => { e.solo = solo ? Object.assign({}, solo, { maj: Date.now() }) : null; });
  const enregistrerPartie = (profil, gagnee, manches) => ecrire(profil, e => { e.parties++; if (gagnee) e.victoires++; e.manches += manches | 0; e.solo = null; });

  window.QuotidienCartes = { TOTAL, FAMILLES, NOMS, V: { B, D, P2, J, P4 }, RYTHME, famille, valeur, points, pointsMain, nomCarte, regles, melanger, paquetMele, equilibre, equilibrer, paquetEquilibre,
    tirerGraine, publique, vue, vueEvt, donner, mancheSuivante, jouable, coups, jouableVue, coupsVue, suivant, dessus, jouer, piocher, passer, annoncer, contrer, noter, robotAnnonce, robotContre, choisir, agir, classement, duree,
    etatValide, lire, memoriserSalon, oublierSalon, reglages, garderSolo, enregistrerPartie };
})();
