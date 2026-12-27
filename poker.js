// Mini-jeu « Poker » (Texas Hold'em sans limite) : moteur (règles, robots, mémoire locale). Aucune XP, aucun argent : les
// jetons sont fictifs, ne s'achètent pas, ne se gagnent pas et disparaissent avec la partie.
//
// De 2 à 6 joueurs autour de la table ; les places libres peuvent être tenues par des robots. Tout le monde reçoit le même
// tas de jetons ; un joueur sans jetons est éliminé ; le dernier qui en a gagne la partie. Les mises obligatoires (les
// « blindes ») montent toutes les quelques mains, pour que la partie finisse.
//
// Une main : deux mises obligatoires (petite et grosse blinde) à gauche du donneur, deux cartes cachées par joueur, un tour
// de mises ; trois cartes au milieu (le flop), un tour ; une quatrième (le tournant), un tour ; une cinquième (la rivière),
// un dernier tour ; puis l'abattage : la meilleure main de cinq cartes parmi sept gagne. À deux, le donneur a la petite
// blinde : il parle en premier avant le flop, en dernier ensuite.
//
// POINTS PRÉCISÉS ICI (ceux que les règles laissent au choix de la table) :
//  1. Une relance doit être au moins égale à la précédente. Un tapis plus petit reste permis, mais ne rouvre pas le droit de
//     relancer à ceux qui ont déjà parlé, sauf s'ils font face à une relance entière au total.
//  2. Tapis inégaux : pots séparés ; chacun ne peut gagner que ce qu'il a pu suivre. Une mise que personne ne suit est rendue.
//  3. À l'abattage, toutes les mains encore en jeu sont montrées. Quand plus personne ne peut miser, elles le sont tout de
//     suite, et le reste des cartes tombe.
//  4. Tout se compte par 10. Un pot qui ne se partage pas juste : les jetons de trop vont au premier gagnant à gauche du donneur.
//  5. Deux joueurs éliminés à la même main : le mieux classé est celui qui avait le plus de jetons au début de la main.
//  6. Il ne reste que des robots : la partie s'arrête, classés par nombre de jetons.
//
// Une carte : un nombre de 0 à 51, comme dans szpaki.js et bataille.js. Couleur = partie entière de carte / 13 (0 pique,
// 1 cœur, 2 carreau, 3 trèfle) ; carte % 13 + 1 : 1 As … 11 Valet, 12 Dame, 13 Roi. L'As compte 14, ou 1 dans A-2-3-4-5.
// Mêmes règles, mêmes robots, sur le serveur : sql/2026-12-27_poker.sql (comparés par tests/test_poker_sql.js).
(function (G) {
  const MIN_JOUEURS = 2, MAX_JOUEURS = 6, PAS = 10;
  const VITESSES = [{ id: "rapide", nom: "Rapide", jetons: 1000, mains: 4, detail: "environ 10 minutes" }, { id: "normale", nom: "Normale", jetons: 2000, mains: 6, detail: "environ 20 minutes" }, { id: "longue", nom: "Longue", jetons: 5000, mains: 10, detail: "une vraie soirée" }];
  const BLINDES = [[10, 20], [20, 40], [30, 60], [50, 100], [80, 160], [120, 240], [200, 400], [300, 600], [500, 1000], [800, 1600], [1200, 2400], [2000, 4000]];
  const NIVEAUX = [{ id: 0, nom: "Débutant", detail: "suit trop, bluffe peu" }, { id: 1, nom: "Habitué", detail: "joue correctement" }, { id: 2, nom: "Requin", detail: "calcule et bluffe" }];
  const COULEURS = ["pique", "cœur", "carreau", "trèfle"], VALEURS = ["", "As", "2", "3", "4", "5", "6", "7", "8", "9", "10", "Valet", "Dame", "Roi"];
  const couleur = (c) => Math.floor(c / 13), valeur = (c) => c % 13 + 1, force = (c) => c % 13 === 0 ? 14 : c % 13 + 1;
  const nomCarte = (c) => `${VALEURS[valeur(c)]} de ${COULEURS[couleur(c)]}`;
  const estCarte = (c) => Number.isInteger(c) && c >= 0 && c < 52, entier = (x, a, b) => Number.isInteger(x) && x >= a && x <= b;
  const vitesse = (id) => VITESSES.find(v => v.id === id) || VITESSES[1];
  const clone = (e) => JSON.parse(JSON.stringify(e));
  function melanger(alea) {
    const p = Array.from({ length: 52 }, (_, i) => i), rnd = alea || Math.random;
    for (let i = 51; i > 0; i--) { const k = Math.min(i, Math.floor(rnd() * (i + 1))), x = p[i]; p[i] = p[k]; p[k] = x; }
    return p;
  }

  // ---------- La valeur d'une main ----------
  // Un seul nombre : la catégorie, puis jusqu'à cinq hauteurs qui départagent. Plus grand = meilleure main ; égal = partage.
  // Catégories : 0 carte haute, 1 paire, 2 deux paires, 3 brelan, 4 quinte, 5 couleur, 6 full, 7 carré, 8 quinte flush.
  const suiteHaute = (a) => { for (let h = 14; h >= 5; h--) { let k = 0; while (k < 5 && a[h - k === 1 ? 14 : h - k]) k++; if (k === 5) return h; } return 0; };
  function score(l) {
    const nb = Array(15).fill(0), cs = [0, 0, 0, 0]; l.forEach(c => { nb[force(c)]++; cs[couleur(c)]++; });
    const coder = (cat, h) => { let s = cat; for (let i = 0; i < 5; i++) s = s * 16 + (h[i] || 0); return s; };
    const hauts = (n, sauf) => { const r = []; for (let v = 14; v >= 2 && r.length < n; v--) if (nb[v] && !sauf.includes(v)) r.push(v); return r; };
    const f = cs.findIndex(x => x >= 5); let fl = null;
    if (f >= 0) { fl = Array(15).fill(0); l.forEach(c => { if (couleur(c) === f) fl[force(c)] = 1; }); const h = suiteHaute(fl); if (h) return coder(8, [h]); }
    const parNb = (n) => { const r = []; for (let v = 14; v >= 2; v--) if (nb[v] >= n) r.push(v); return r; };
    const q = parNb(4), t = parNb(3), p = parNb(2);
    if (q.length) return coder(7, [q[0]].concat(hauts(1, [q[0]])));
    if (t.length) { const p2 = p.filter(v => v !== t[0]); if (p2.length) return coder(6, [t[0], p2[0]]); }
    if (fl) { const r = []; for (let v = 14; v >= 2 && r.length < 5; v--) if (fl[v]) r.push(v); return coder(5, r); }
    const s = suiteHaute(nb); if (s) return coder(4, [s]);
    if (t.length) return coder(3, [t[0]].concat(hauts(2, [t[0]])));
    if (p.length >= 2) return coder(2, [p[0], p[1]].concat(hauts(1, [p[0], p[1]])));
    if (p.length) return coder(1, [p[0]].concat(hauts(3, [p[0]])));
    return coder(0, hauts(5, []));
  }
  const categorie = (s) => Math.floor(s / 1048576), hauteur = (s, i) => Math.floor(s / Math.pow(16, 4 - i)) % 16;
  // « Paire de rois », « Full aux as par les 9 »…
  const PLURIEL = { 14: "as", 13: "rois", 12: "dames", 11: "valets" }, SEUL = { 14: "as", 13: "roi", 12: "dame", 11: "valet" };
  const pl = (v) => PLURIEL[v] || String(v), un = (v) => SEUL[v] || String(v), de = (v) => (v === 14 ? "d'" : "de ") + pl(v), aux = (v) => (v === 14 ? "aux as" : "aux " + pl(v));
  function nomMain(s) {
    const c = categorie(s), a = hauteur(s, 0), b = hauteur(s, 1);
    return c === 8 ? (a === 14 ? "Quinte flush royale" : `Quinte flush ${a === 12 ? "à la" : "au"} ${un(a)}`) : c === 7 ? `Carré ${de(a)}` : c === 6 ? `Full ${aux(a)} par les ${pl(b)}` : c === 5 ? `Couleur ${a === 14 ? "à l'as" : a === 12 ? "à la dame" : "au " + un(a)}`
      : c === 4 ? `Quinte ${a === 14 ? "à l'as" : a === 12 ? "à la dame" : "au " + un(a)}` : c === 3 ? `Brelan ${de(a)}` : c === 2 ? `Deux paires, ${pl(a)} et ${pl(b)}` : c === 1 ? `Paire ${de(a)}` : `Carte haute : ${un(a)}`;
  }
  // Les cinq cartes qui font la main (pour les mettre en lumière). Moins de cinq cartes connues : celles qui comptent déjà.
  function meilleures(l) {
    if (l.length < 5) return l.slice();
    const s = score(l); let r = null;
    const essai = (d, x) => { if (r) return; if (x.length === 5) { if (score(x) === s) r = x.slice(); return; } for (let i = d; i < l.length; i++) essai(i + 1, x.concat(l[i])); };
    essai(0, []); return r;
  }

  // ---------- Une partie ----------
  // E : { nb, vitesse, humains[], graine, n (numéro du dernier évènement), main (numéro de la main), donneur, niveau, petite,
  // grosse, etape (0 avant le flop, 1 flop, 2 tournant, 3 rivière, 4 main finie), jetons[], cartes[], reserve (les cartes à
  // venir du milieu), tableau[], mises[] (ce tour), engage[] (cette main), couche[], agi[], tour (-1 : personne), haute (mise à
  // suivre), relance (la plus petite relance permise), relances, montrees[] (sièges dont on voit les cartes), quitte[],
  // places[] (0 : encore là), dernier (ce qui vient d'être gagné), champion }.
  const table = (nb, v) => Array.from({ length: nb }, () => v);
  function nouvelle(o) {
    const nb = entier(o.nb, MIN_JOUEURS, MAX_JOUEURS) ? o.nb : 2, v = vitesse(o.vitesse);
    return { nb, vitesse: v.id, humains: o.humains.slice(), graine: o.graine, n: 0, main: 0, donneur: o.donneur, niveau: 0, petite: 0, grosse: 0, etape: 4, jetons: table(nb, v.jetons), cartes: table(nb, null), reserve: [], tableau: [],
      mises: table(nb, 0), engage: table(nb, 0), couche: table(nb, true), agi: table(nb, false), tour: -1, haute: 0, relance: 0, relances: 0, montrees: [], quitte: table(nb, false), places: table(nb, 0), dernier: null, champion: null };
  }
  const enVie = (e, j) => e.jetons[j] > 0 && !e.quitte[j], sieges = (e) => Array.from({ length: e.nb }, (_, j) => j);
  // Le premier siège qui convient, en tournant depuis « depart » (compris).
  const tourner = (e, depart, f) => { for (let k = 0; k < e.nb; k++) { const j = (depart + k) % e.nb; if (f(j)) return j; } return -1; };
  const pot = (e) => e.engage.reduce((a, b) => a + b, 0);
  const noter = (e, evts, evt) => { e.n++; evts.push(Object.assign(evt, { n: e.n })); };
  const payer = (e, j, m) => { const x = Math.min(m, e.jetons[j]); e.jetons[j] -= x; e.mises[j] += x; e.engage[j] += x; return x; };
  // Distribue la main suivante. p : un paquet mélangé de 52 cartes.
  function distribuer(E, p) {
    if (E.etape !== 4 || E.champion != null) return null;
    const e = clone(E), evts = [], l = sieges(e).filter(j => enVie(e, j)), avant = e.niveau; if (l.length < 2) return null;
    e.main++; e.niveau = Math.min(BLINDES.length - 1, Math.floor((e.main - 1) / vitesse(e.vitesse).mains)); [e.petite, e.grosse] = BLINDES[e.niveau];
    e.donneur = tourner(e, e.main === 1 ? e.donneur : e.donneur + 1, j => enVie(e, j));
    const ordre = l.map((_, k) => 0); let d = e.donneur; for (let k = 0; k < l.length; k++) { d = tourner(e, d + 1, j => enVie(e, j)); ordre[k] = d; }
    e.cartes = table(e.nb, null); e.couche = sieges(e).map(j => !l.includes(j)); ordre.forEach((j, k) => { e.cartes[j] = [p[k], p[k + l.length]]; });
    e.reserve = p.slice(2 * l.length, 2 * l.length + 5); e.tableau = []; e.montrees = []; e.dernier = null;
    e.mises = table(e.nb, 0); e.engage = table(e.nb, 0); e.agi = table(e.nb, false); e.etape = 0; e.relances = 0;
    const pb = l.length === 2 ? e.donneur : ordre[0], gb = l.length === 2 ? ordre[0] : ordre[1], mp = payer(e, pb, e.petite), mg = payer(e, gb, e.grosse);
    e.haute = e.grosse; e.relance = e.grosse;
    noter(e, evts, { t: "donne", main: e.main, donneur: e.donneur, petite: e.petite, grosse: e.grosse, monte: e.niveau > avant, blindes: [[pb, mp], [gb, mg]], mains: clone(e.cartes) });
    suite(e, evts, gb + 1);
    return { etat: e, evts };
  }
  const peutParler = (e, j) => !e.couche[j] && e.jetons[j] > 0;
  // À qui de parler ? Sinon le tour de mises est fini : cartes suivantes, ou fin de la main.
  function suite(e, evts, depart) {
    const la = sieges(e).filter(j => !e.couche[j]);
    if (la.length === 1) return conclure(e, evts);
    const actifs = la.filter(j => peutParler(e, j));
    if (actifs.length === 1) { const j = actifs[0]; if (e.mises[j] >= Math.max(...la.filter(x => x !== j).map(x => e.mises[x]))) return fermer(e, evts, true); }
    const j = tourner(e, depart, x => peutParler(e, x) && (!e.agi[x] || e.mises[x] < e.haute));
    if (j >= 0) { e.tour = j; return; }
    fermer(e, evts, actifs.length < 2);
  }
  function rue(e, evts) {
    const neuves = e.reserve.splice(0, e.etape === 0 ? 3 : 1); e.etape++; e.tableau.push(...neuves);
    e.mises = table(e.nb, 0); e.agi = table(e.nb, false); e.haute = 0; e.relance = e.grosse; e.relances = 0;
    noter(e, evts, { t: "rue", etape: e.etape, cartes: neuves, pot: pot(e) });
  }
  function fermer(e, evts, sansMise) {
    if (sansMise || e.etape === 3) {
      rendre(e, evts); montrer(e, evts); while (e.etape < 3) rue(e, evts);
      return conclure(e, evts);
    }
    rue(e, evts); suite(e, evts, e.donneur + 1);
  }
  // Ce que personne n'a suivi revient à son joueur.
  function rendre(e, evts) {
    let j = -1; sieges(e).forEach(x => { if (!e.couche[x] && (j < 0 || e.engage[x] > e.engage[j])) j = x; });
    const m = e.engage[j] - Math.max(...sieges(e).filter(x => x !== j).map(x => e.engage[x]));
    if (m > 0) { e.engage[j] -= m; e.mises[j] = Math.max(0, e.mises[j] - m); e.jetons[j] += m; noter(e, evts, { t: "rendu", j, m }); }
  }
  function montrer(e, evts) {
    if (e.montrees.length) return; e.montrees = sieges(e).filter(j => !e.couche[j]);
    noter(e, evts, { t: "abattage", mains: sieges(e).map(j => e.montrees.includes(j) ? e.cartes[j].slice() : null) });
  }
  // Les pots : [{ m, qui (ceux qui peuvent le gagner) }], du principal au dernier.
  function pots(e) {
    const la = sieges(e).filter(j => !e.couche[j]), niv = [...new Set(la.map(j => e.engage[j]))].sort((a, b) => a - b), r = []; let bas = 0;
    niv.forEach((h, k) => { const m = e.engage.reduce((s, x) => s + (k === niv.length - 1 ? Math.max(0, x - bas) : Math.min(x, h) - Math.min(x, bas)), 0); if (m > 0) r.push({ m, qui: la.filter(j => e.engage[j] >= h) }); bas = h; });
    return r;
  }
  function conclure(e, evts) {
    if (!e.montrees.length) rendre(e, evts);
    const seul = e.montrees.length === 0, points = sieges(e).map(j => seul || e.couche[j] ? null : score(e.cartes[j].concat(e.tableau))), l = [];
    pots(e).forEach(p => {
      const max = seul ? 0 : Math.max(...p.qui.map(j => points[j])), g = []; let d = e.donneur;
      for (let k = 0; k < e.nb; k++) { d = (d + 1) % e.nb; if (p.qui.includes(d) && (seul || points[d] === max)) g.push(d); }
      const part = Math.floor(p.m / g.length / PAS) * PAS; let reste = p.m - part * g.length;
      const parts = g.map(j => { const x = part + Math.min(PAS, reste); reste -= x - part; e.jetons[j] += x; return x; });
      l.push({ m: p.m, g, parts });
    });
    e.etape = 4; e.tour = -1; e.dernier = { pots: l, points, seul };
    noter(e, evts, { t: "gain", pots: l, points, seul });
    sortir(e, evts);
  }
  // Ceux qui n'ont plus de jetons sont classés ; puis, s'il ne reste qu'un joueur (ou que des robots), la partie est finie.
  function sortir(e, evts) {
    const la = sieges(e).filter(j => enVie(e, j)), out = sieges(e).filter(j => !enVie(e, j) && !e.places[j]);
    out.map(j => [j, la.length + 1 + out.filter(x => e.engage[x] > e.engage[j]).length]).forEach(([j, p]) => { e.places[j] = p; noter(e, evts, { t: "sortie", j, place: p }); });
    if (la.length > 1 && la.some(j => e.humains[j])) return;
    const fin = la.slice().sort((a, b) => e.jetons[b] - e.jetons[a] || a - b); fin.forEach((j, k) => { e.places[j] = k + 1; });
    e.champion = fin.length ? fin[0] : e.places.indexOf(Math.min(...e.places)); e.places[e.champion] = 1;
    noter(e, evts, { t: "fin", champion: e.champion, places: e.places.slice() });
  }

  // ---------- Parler ----------
  const aSuivre = (e, j) => Math.min(e.jetons[j], Math.max(0, e.haute - e.mises[j]));
  // Ce que le joueur j peut faire : { suivre (jetons à mettre, 0 : parole), relance ({ min, max } : total de sa mise ce tour, ou null) }.
  function choix(e, j) {
    if (e.etape === 4 || e.tour !== j) return null;
    const max = e.mises[j] + e.jetons[j], manque = e.haute - e.mises[j];
    const ok = e.jetons[j] > manque && (!e.agi[j] || manque >= e.relance) && sieges(e).some(x => x !== j && peutParler(e, x));
    return { suivre: aSuivre(e, j), relance: ok ? { min: Math.min(max, e.haute + e.relance), max } : null };
  }
  // a : « coucher », « parole », « suivre » ou « relancer » (m : le total de sa mise pour ce tour). Rend { etat, evts }, ou
  // null si ce n'est pas permis.
  function agir(E, j, a, m) {
    const c = choix(E, j); if (!c) return null;
    if (a === "parole" ? c.suivre > 0 : a === "suivre" ? !c.suivre : a === "relancer" ? !c.relance || !entier(m, c.relance.min, c.relance.max) || (m !== c.relance.max && m % PAS !== 0) : a !== "coucher") return null;
    const e = clone(E), evts = []; let mis = 0, quoi = a;
    if (a === "coucher") e.couche[j] = true;
    else if (a === "suivre") mis = payer(e, j, c.suivre);
    else if (a === "relancer") {
      if (e.haute === 0) quoi = "miser";
      mis = payer(e, j, m - e.mises[j]); if (m - e.haute >= e.relance) e.relance = m - e.haute; e.haute = m; e.relances++;
    }
    e.agi[j] = true;
    noter(e, evts, { t: "mise", j, a: quoi, m: mis, total: e.mises[j], tapis: a !== "coucher" && e.jetons[j] === 0 });
    suite(e, evts, j + 1);
    return { etat: e, evts };
  }
  // Le joueur j quitte la table pour de bon : il se couche, ses jetons sortent du jeu, ce qu'il a misé reste au pot.
  function quitter(E, j) {
    if (E.champion != null || !entier(j, 0, E.nb - 1) || E.quitte[j] || E.places[j]) return null;
    const e = clone(E), evts = [], dedans = e.etape < 4 && !e.couche[j]; e.quitte[j] = true; e.jetons[j] = 0; e.couche[j] = true;
    noter(e, evts, { t: "quitte", j });
    if (e.etape === 4) sortir(e, evts); else if (dedans) suite(e, evts, e.tour);
    return { etat: e, evts };
  }

  // ---------- Ce qu'un joueur a le droit de voir ----------
  // siege : -1 (ou null) pour un spectateur. Les cartes des autres, celles à venir et la graine n'y sont jamais.
  function vue(E, siege) {
    const e = clone(E); delete e.reserve; delete e.graine;
    e.cartes = e.cartes.map((c, j) => j === siege || e.montrees.includes(j) ? c : null); e.moi = siege == null ? -1 : siege; return e;
  }
  const vueEvt = (evt, siege) => evt.t !== "donne" ? evt : Object.assign({}, evt, { mains: evt.mains.map((c, j) => j === siege ? c : c ? 0 : null) });   // 0 : des cartes, cachées

  // ---------- Les robots ----------
  // Un robot ne connaît que ses cartes et celles du milieu. Tout est en nombres entiers et sans hasard caché (un tirage tiré de
  // la graine de la partie), pour que le serveur prenne exactement les mêmes décisions.
  const de100 = (e, k) => { let x = (e.graine + 7919 * e.n + 104729 * k) % 2147483647; x = x * 48271 % 2147483647; x = x * 48271 % 2147483647; return x % 100; };
  // Force de la main de 0 à 100 : à peu près la chance de battre une main prise au hasard, cartes à venir comprises.
  function jauge(e, j) {
    const m = e.cartes[j], a = Math.max(force(m[0]), force(m[1])), b = Math.min(force(m[0]), force(m[1])), memeC = couleur(m[0]) === couleur(m[1]);
    if (!e.tableau.length) return a === b ? 50 + Math.floor((a - 2) * 35 / 12) : 22 + 2 * a + b + (memeC ? 3 : 0) + (a - b === 1 ? 2 : a - b === 2 ? 1 : 0);
    const T = e.tableau, s = score(m.concat(T)), cat = categorie(s), st = score(T), ct = categorie(st), h1 = hauteur(s, 0), h2 = hauteur(s, 1), ft = T.map(force), haut = Math.max(...ft);
    let f;
    if (s === st && T.length === 5) f = 18;                                   // ma main n'ajoute rien au milieu
    else if (cat >= 6) f = 97;
    else if (cat === 5) { const fc = [0, 1, 2, 3].find(k => T.concat(m).filter(c => couleur(c) === k).length >= 5), miens = m.filter(c => couleur(c) === fc).map(force), mx = miens.length ? Math.max(...miens) : 0; f = T.filter(c => couleur(c) === fc).length >= 4 ? 60 + 2 * mx : 90; }
    else if (cat === 4) f = 87;
    else if (cat === 3) f = ct === 3 ? 34 + a : 84;
    else if (cat === 2) f = ct === 2 ? 28 + a : ct === 1 ? (h1 === haut || a === b && a > haut ? 66 : 56) : 78;
    else if (cat === 1) f = ct === 1 ? 20 + a : a === b ? (a > haut ? 74 : a > ft.slice().sort((x, y) => y - x)[1] ? 56 : 48) : h1 === haut ? 60 + Math.floor((a === h1 ? b : a) / 2) : h1 > Math.min(...ft) ? 52 : 46;
    else f = 10 + a;
    if (T.length < 5 && cat < 4) {
      // Tirages : couleur, quinte par les deux bouts, quinte par le ventre.
      const deux = T.length === 3 ? 2 : 1, toutes = m.concat(T); let bonus = 0;
      if ([0, 1, 2, 3].some(k => toutes.filter(c => couleur(c) === k).length === 4 && m.some(c => couleur(c) === k))) bonus += 8 * deux;
      const pres = Array(15).fill(0); toutes.forEach(c => { pres[force(c)] = 1; }); let sorties = 0;
      for (let v = 2; v <= 14; v++) if (!pres[v]) { pres[v] = 1; if (suiteHaute(pres)) sorties++; pres[v] = 0; }
      bonus += sorties >= 2 ? 6 * deux : sorties === 1 ? 3 * deux : 0; f = Math.min(92, f + bonus);
    }
    if (cat < 5) { const mc = Math.max(...[0, 1, 2, 3].map(k => T.filter(c => couleur(c) === k).length)); if (mc >= 4) f -= 20; else if (mc === 3) f -= 6; }
    return Math.max(2, f);
  }
  // Ce que fait le robot j : { a, m }. niv : 0 débutant, 1 habitué, 2 requin.
  function decider(e, j, niv) {
    const c = choix(e, j); if (!c) return null;
    const contre = sieges(e).filter(x => x !== j && !e.couche[x]).length, f = jauge(e, j), P = pot(e), r = de100(e, 1), r2 = de100(e, 2), bruit = [16, 7, 3][niv];
    let p = f; for (let k = 1; k < contre; k++) p = Math.floor(p * (f + 150) / 250);
    p = Math.max(1, Math.min(99, p + Math.floor(r2 * (2 * bruit + 1) / 100) - bruit));
    const tapis = e.mises[j] + e.jetons[j], court = tapis <= 8 * e.grosse && e.etape === 0;
    const relancer = (part) => {   // part : la mise, en pourcentage du pot
      let m = Math.max(c.relance.min, Math.floor((e.haute + Math.floor((P + c.suivre) * part / 100)) / PAS) * PAS);
      if (m * 5 >= tapis * 3) m = c.relance.max; return { a: "relancer", m: Math.min(m, c.relance.max) };
    };
    const rel = !!c.relance && e.relances < (e.etape === 0 ? 3 : 2) + (p >= 85 ? 2 : 0);
    if (!c.suivre) {
      const seuil = [70, 62, 58][niv];
      if (rel && p >= seuil && r < [55, 72, 82][niv]) return relancer(p >= 80 ? 70 : 50);
      if (rel && e.etape > 0 && p < 45 && r < [2, 7, 13][niv] && contre <= 2) return relancer(55);   // un bluff
      return { a: "parole", m: 0 };
    }
    const cote = Math.floor(100 * c.suivre / (P + c.suivre));
    if (court) { if (c.relance && p >= 54) return { a: "relancer", m: c.relance.max }; if (p >= Math.max(46, cote + 4)) return { a: "suivre", m: 0 }; return { a: "coucher", m: 0 }; }
    // Une grosse mise annonce une grosse main : plus elle pèse sur mes jetons, plus il me faut de force pour la suivre.
    const poids = Math.floor(100 * c.suivre / (c.suivre + e.jetons[j] + 1)), besoin = cote + [2, 6, 7][niv] + (poids >= 60 ? [8, 18, 22][niv] : poids >= 25 ? [4, 10, 12][niv] : poids >= 10 ? [0, 4, 5][niv] : 0) + (e.relances >= 2 ? [0, 4, 6][niv] : 0);
    if (rel && p >= [80, 73, 70][niv] && r < [45, 65, 75][niv]) return relancer(p >= 85 ? 85 : 65);
    if (rel && niv === 2 && e.etape > 0 && e.relances < 2 && contre === 1 && p < besoin && poids < 15 && r < 7) return relancer(75);   // un bluff de requin
    return { a: p >= besoin ? "suivre" : "coucher", m: 0 };
  }
  // Un joueur absent : il fait parole quand c'est gratuit, sinon il se couche.
  const prudent = (e, j) => { const c = choix(e, j); return c && { a: c.suivre ? "coucher" : "parole", m: 0 }; };

  // Temps que met l'écran à montrer un évènement, en millisecondes (les mêmes nombres sur le serveur : _pk_duree).
  const RYTHME = { donne: 1500, coucher: 450, parole: 450, mise: 650, tapis: 1500, rue: 1150, rendu: 500, abattage: 1100, gain: 1900, sortie: 700, quitte: 700, fin: 600 };
  const duree = (x) => x.t === "mise" ? (x.tapis ? RYTHME.tapis : RYTHME[x.a] || RYTHME.mise) : RYTHME[x.t];

  // ---------- Mémoire locale : partie seul en cours, réglages, bilan, tables d'amis ----------
  const cleMem = (profil) => "quotidien_poker_" + profil, DELAI_ABANDON = 24 * 3600 * 1000;
  function etatOk(e) {
    try {
      if (!e || typeof e !== "object" || !entier(e.nb, MIN_JOUEURS, MAX_JOUEURS) || !VITESSES.some(v => v.id === e.vitesse) || e.champion != null || !entier(e.graine, 1, 2147483646) || !entier(e.main, 1, 100000) || !entier(e.etape, 0, 4) || !entier(e.donneur, 0, e.nb - 1)) return false;
      if (![e.jetons, e.mises, e.engage].every(l => Array.isArray(l) && l.length === e.nb && l.every(x => entier(x, 0, 1e6))) || ![e.humains, e.couche, e.agi, e.quitte].every(l => Array.isArray(l) && l.length === e.nb && l.every(x => typeof x === "boolean"))) return false;
      if (!Array.isArray(e.places) || e.places.length !== e.nb || !Array.isArray(e.cartes) || e.cartes.length !== e.nb || !Array.isArray(e.reserve) || !Array.isArray(e.tableau) || !Array.isArray(e.montrees)) return false;
      const l = e.tableau.concat(e.reserve, ...e.cartes.filter(Boolean)); if (!l.every(estCarte) || new Set(l).size !== l.length || e.tableau.length + e.reserve.length !== 5) return false;
      const dehors = e.quitte.some(Boolean); if (!dehors && e.jetons.reduce((a, b) => a + b, 0) + (e.etape < 4 ? pot(e) : 0) !== e.nb * vitesse(e.vitesse).jetons) return false;
      if (e.etape < 4 ? !entier(e.tour, 0, e.nb - 1) || !peutParler(e, e.tour) : e.tour !== -1) return false;
      return e.cartes.every((c, j) => c ? c.length === 2 : e.couche[j]) && entier(e.n, 1, 1e7);
    } catch (x) { return false; }
  }
  const nomOk = (x) => typeof x === "string" && x.length > 0 && x.length <= 24;
  function memoire(profil) {
    let e = null; try { e = JSON.parse(localStorage.getItem(cleMem(profil))); } catch (x) {}
    if (!e || typeof e !== "object" || Array.isArray(e)) e = {};
    const s = e.solo, r = e.reglages || {}, b = e.bilan || {};
    const ok = s && typeof s === "object" && etatOk(s.E) && !s.E.places[0] && Array.isArray(s.noms) && s.noms.length === s.E.nb && s.noms.every(nomOk) && entier(s.force, 0, 2) && !(s.maj && Date.now() - s.maj > DELAI_ABANDON);
    return { salons: (Array.isArray(e.salons) ? e.salons : []).filter(x => x && typeof x.code === "string" && typeof x.titre === "string").slice(0, 8),
      bilan: { parties: b.parties | 0, victoires: b.victoires | 0, podiums: b.podiums | 0, mains: b.mains | 0, pot: b.pot | 0, main: entier(b.main, 0, 9437184) ? b.main : 0 },
      reglages: { adversaires: entier(r.adversaires, 1, MAX_JOUEURS - 1) ? r.adversaires : 5, vitesse: vitesse(r.vitesse).id, force: entier(r.force, 0, 2) ? r.force : 1 },
      solo: ok ? { noms: s.noms.slice(), E: clone(s.E), force: s.force, maj: s.maj || Date.now() } : null };
  }
  const ecrire = (profil, f) => { const e = memoire(profil); f(e); try { localStorage.setItem(cleMem(profil), JSON.stringify(e)); } catch (x) {} return e; };
  const memoriserSalon = (profil, s) => ecrire(profil, e => { e.salons = [{ code: s.code, titre: s.titre || s.code }].concat(e.salons.filter(x => x.code !== s.code)).slice(0, 8); });
  const oublierSalon = (profil, code) => ecrire(profil, e => { e.salons = e.salons.filter(x => x.code !== code); });
  const garderSolo = (profil, solo) => ecrire(profil, e => { e.solo = solo ? Object.assign({}, solo, { maj: Date.now() }) : null; });
  const reglerSolo = (profil, r) => ecrire(profil, e => { if (entier(r.adversaires, 1, MAX_JOUEURS - 1)) e.reglages.adversaires = r.adversaires; if (VITESSES.some(v => v.id === r.vitesse)) e.reglages.vitesse = r.vitesse; if (entier(r.force, 0, 2)) e.reglages.force = r.force; });
  // Une main que j'ai gagnée (m : ce que j'ai ramassé ; s : sa valeur, null si personne n'a vu mes cartes) ; une partie finie.
  const noterMain = (profil, m, s) => ecrire(profil, e => { e.bilan.mains++; if (m > e.bilan.pot) e.bilan.pot = m; if (s && s > e.bilan.main) e.bilan.main = s; });
  const enregistrerPartie = (profil, p) => ecrire(profil, e => { e.bilan.parties++; if (p.place === 1) e.bilan.victoires++; if (p.place <= 3 && p.nb > 3) e.bilan.podiums++; e.solo = null; });

  G.QuotidienPoker = { MIN_JOUEURS, MAX_JOUEURS, PAS, VITESSES, BLINDES, NIVEAUX, COULEURS, VALEURS, RYTHME, couleur, valeur, force, nomCarte, vitesse, melanger, score, categorie, nomMain, meilleures,
    nouvelle, distribuer, choix, agir, quitter, pots, pot, enVie, vue, vueEvt, jauge, decider, prudent, duree, etatOk,
    memoire, memoriserSalon, oublierSalon, garderSolo, reglerSolo, noterMain, enregistrerPartie };
})(typeof window !== "undefined" ? window : globalThis);
