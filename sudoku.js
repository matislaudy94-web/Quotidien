// Mini-jeu « Sudoku » : moteur (fabrication des grilles, sudoku du jour, 2 500 grilles numérotées, notes, erreurs, indice, série, records).
// 81 cases : chaque ligne, chaque colonne et chaque carré de 3 × 3 contient une fois chaque chiffre de 1 à 9.
// Une grille sort entièrement de sa graine (même graine, même grille, sur tous les téléphones). Elle n'a qu'une solution et
// se trouve toujours par la logique, sans avoir à deviner. Les graines des 2 500 grilles numérotées, rangées de la plus facile
// à la plus dure, sont dans sudoku_banque.js. Rien n'est envoyé au serveur, aucune XP.
// ATTENTION : changer « fabriquer », « niveauDe » ou NIVEAUX change toutes les grilles, celle du jour comprise. Il faut alors
// refaire la banque (node generer_sudoku.js) et savoir que les joueurs n'auront plus les mêmes grilles.
(function () {
  const DEPART = "2026-12-28";              // sudoku du jour n° 1
  const DELAI_LIBRE_MS = 24 * 3600 * 1000;  // une grille numérotée laissée en cours est gardée 24 heures
  // technique : la plus dure dont la grille a besoin (1 : une seule case ou un seul chiffre possible ; 2 : paires et alignements ;
  // 3 : paires cachées, trios et rectangles). donnes : nombre de chiffres de départ visé (une ou deux cases de plus quand la
  // grille ne peut pas en perdre davantage).
  const NIVEAUX = [
    { id: "debutant", nom: "Débutant", technique: 1, donnes: 46 },
    { id: "facile", nom: "Facile", technique: 1, donnes: 38 },
    { id: "moyen", nom: "Moyen", technique: 1, donnes: 30 },
    { id: "difficile", nom: "Difficile", technique: 2, donnes: 26 },
    { id: "expert", nom: "Expert", technique: 3, donnes: 26 },
  ];
  const niveau = (id) => NIVEAUX.find(n => n.id === id) || null;

  // ---------- La grille ----------
  const VOISINES = Array.from({ length: 81 }, (_, i) => { const l = Math.floor(i / 9), c = i % 9, s = new Set();
    for (let k = 0; k < 9; k++) { s.add(l * 9 + k); s.add(k * 9 + c); s.add((Math.floor(l / 3) * 3 + Math.floor(k / 3)) * 9 + Math.floor(c / 3) * 3 + k % 3); }
    s.delete(i); return [...s]; });
  // Les 27 groupes : 9 lignes, 9 colonnes, 9 carrés.
  const GROUPES = [];
  for (let a = 0; a < 9; a++) {
    GROUPES.push(Array.from({ length: 9 }, (_, k) => a * 9 + k), Array.from({ length: 9 }, (_, k) => k * 9 + a),
      Array.from({ length: 9 }, (_, k) => (Math.floor(a / 3) * 3 + Math.floor(k / 3)) * 9 + (a % 3) * 3 + k % 3));
  }
  // Ensembles de chiffres tenus dans un entier : le bit d vaut 1 si le chiffre d est possible.
  const nbBits = (n) => { let c = 0; while (n) { n &= n - 1; c++; } return c; };
  const seulBit = (n) => 31 - Math.clz32(n);
  const possibles = (g, i) => { let m = 1022; for (const v of VOISINES[i]) m &= ~(1 << g[v]); return m & 1022; };

  function aleatoire(graine) { // mulberry32 : même graine → même suite
    let a = graine >>> 0;
    return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  // Mélange de Fisher-Yates (jamais « sort » avec un tirage : son résultat change d'un navigateur à l'autre).
  function melanger(l, rnd) { for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)), x = l[i]; l[i] = l[j]; l[j] = x; } return l; }

  // Cherche les solutions d'une grille (81 nombres, 0 = vide), et s'arrête à « max ». { nb, solution }.
  function resoudre(grille, max, rnd) {
    const g = grille.slice(); let nb = 0, solution = null;
    (function chercher() {
      let ici = -1, masque = 0, mini = 10;
      for (let i = 0; i < 81 && mini > 1; i++) if (!g[i]) { const m = possibles(g, i), n = nbBits(m); if (n < mini) { mini = n; ici = i; masque = m; } }
      if (ici < 0) { nb++; solution = g.slice(); return; }
      const l = []; for (let d = 1; d < 10; d++) if (masque >> d & 1) l.push(d);
      if (rnd) melanger(l, rnd);
      for (const d of l) { g[ici] = d; chercher(); if (nb >= max) return; }
      g[ici] = 0;
    })();
    return { nb, solution };
  }

  // Retire des chiffres possibles (C) avec une technique du niveau demandé. true si quelque chose a été retiré.
  function eliminer(C, technique) {
    let avance = false; const oter = (i, m) => { if (C[i] & m) { C[i] &= ~m; avance = true; } };
    if (technique === 2) for (const u of GROUPES) {
      // Alignement : dans ce groupe, le chiffre ne va que dans des cases qui partagent aussi un autre groupe. Il n'est nulle part ailleurs dans celui-ci.
      for (let d = 1; d < 10; d++) { const l = u.filter(i => C[i] >> d & 1); if (l.length < 2 || l.length > 3) continue;
        for (const w of GROUPES) if (w !== u && l.every(i => w.includes(i))) for (const i of w) if (!l.includes(i)) oter(i, 1 << d); }
      // Paire : deux cases du groupe n'ont que les deux mêmes chiffres. Les autres cases ne peuvent pas les prendre.
      for (const a of u) if (nbBits(C[a]) === 2) for (const b of u) if (a < b && C[a] === C[b]) for (const i of u) if (i !== a && i !== b) oter(i, C[a]);
    }
    if (technique === 3) {
      for (const u of GROUPES) {
        // Paire cachée : deux chiffres ne vont que dans les deux mêmes cases du groupe. Ces cases ne prennent rien d'autre.
        const ou = []; for (let d = 1; d < 10; d++) { let m = 0; u.forEach((i, k) => { if (C[i] >> d & 1) m |= 1 << k; }); ou[d] = m; }
        for (let a = 1; a < 9; a++) if (nbBits(ou[a]) === 2) for (let b = a + 1; b < 10; b++) if (ou[a] === ou[b]) u.forEach((i, k) => { if (ou[a] >> k & 1) oter(i, 1022 & ~(1 << a | 1 << b)); });
        // Trio : trois cases du groupe se partagent trois chiffres. Les autres cases ne peuvent pas les prendre.
        const l = u.filter(i => C[i] && nbBits(C[i]) <= 3);
        for (let a = 0; a < l.length; a++) for (let b = a + 1; b < l.length; b++) for (let c = b + 1; c < l.length; c++) { const m = C[l[a]] | C[l[b]] | C[l[c]];
          if (nbBits(m) === 3) for (const i of u) if (i !== l[a] && i !== l[b] && i !== l[c]) oter(i, m); }
      }
      // Rectangle : dans deux lignes, le chiffre ne va que dans les deux mêmes colonnes. Il n'est nulle part ailleurs dans ces colonnes (et l'inverse).
      for (let d = 1; d < 10; d++) for (const col of [false, true]) { const at = (a, b) => col ? b * 9 + a : a * 9 + b, M = [];
        for (let a = 0; a < 9; a++) { M[a] = 0; for (let b = 0; b < 9; b++) if (C[at(a, b)] >> d & 1) M[a] |= 1 << b; }
        for (let a = 0; a < 8; a++) if (nbBits(M[a]) === 2) for (let b = a + 1; b < 9; b++) if (M[a] === M[b]) for (let x = 0; x < 9; x++) if (x !== a && x !== b) for (let y = 0; y < 9; y++) if (M[a] >> y & 1) oter(at(x, y), 1 << d); }
    }
    return avance;
  }
  // Résout comme un joueur, sans jamais deviner, avec les techniques jusqu'à « max ». Renvoie la plus dure qu'il a fallu, ou 4 (pas trouvée).
  function niveauDe(grille, max = 3) {
    const g = grille.slice(), C = g.map((v, i) => v ? 0 : possibles(g, i)); let pire = 1, reste = g.filter(v => !v).length;
    const poser = (i, d) => { g[i] = d; C[i] = 0; reste--; for (const v of VOISINES[i]) C[v] &= ~(1 << d); };
    for (;;) {
      let avance = false;
      for (let i = 0; i < 81; i++) if (!g[i] && nbBits(C[i]) === 1) { poser(i, seulBit(C[i])); avance = true; }
      for (const u of GROUPES) for (let d = 1; d < 10; d++) { let n = 0, ou = -1; for (const i of u) if (C[i] >> d & 1) { n++; ou = i; } if (n === 1) { poser(ou, d); avance = true; } }
      if (!reste) return pire;
      if (avance) continue;
      let t = 2; while (t <= max && !eliminer(C, t)) t++;
      if (t > max) return 4;
      if (t > pire) pire = t;
    }
  }

  // Fabrique la grille d'une graine : une grille pleine au hasard, dont on retire des chiffres deux par deux (symétrie autour
  // du centre) tant qu'il reste une seule solution, trouvable avec la technique du niveau.
  // essaisMax (generer_sudoku.js) : renvoie null si la grille ne sort pas en si peu d'essais.
  function fabriquer(graine, idNiveau, essaisMax) {
    const N = niveau(idNiveau) || NIVEAUX[0];
    for (let essai = 0; !essaisMax || essai < essaisMax; essai++) {
      const rnd = aleatoire((graine + Math.imul(essai, 0x9E3779B1)) >>> 0), solution = resoudre(new Array(81).fill(0), 1, rnd).solution, g = solution.slice();
      let nb = 81;
      for (const i of melanger(Array.from({ length: 41 }, (_, k) => k), rnd)) {
        if (nb <= N.donnes) break;
        const j = 80 - i; g[i] = 0; g[j] = 0;
        // Trouvable par la logique veut dire une seule solution : « niveauDe » suffit, sans compter les solutions.
        if (niveauDe(g, N.technique) > N.technique) { g[i] = solution[i]; g[j] = solution[j]; } else nb -= i === j ? 1 : 2;
      }
      if (nb <= N.donnes + 2 && niveauDe(g, N.technique) === N.technique) return { grille: g.join(""), solution: solution.join(""), donnes: nb, essais: essai + 1 };
    }
    return null;
  }

  // ---------- Le sudoku du jour ----------
  const jourUTC = (iso) => { const [a, m, j] = String(iso).split("-").map(Number); return Date.UTC(a, m - 1, j); };
  const veille = (iso) => new Date(jourUTC(iso) - 864e5).toISOString().slice(0, 10);
  // Le même pour tout le monde, d'après la date de Paris (AAAA-MM-JJ). Moyen, et difficile le dimanche.
  function duJour(iso) {
    const n = Math.round((jourUTC(iso) - jourUTC(DEPART)) / 864e5);
    return { iso, numero: n + 1, niveau: new Date(jourUTC(iso)).getUTCDay() === 0 ? "difficile" : "moyen", graine: (Math.imul(n + 100000, 0x5DEECE6D) ^ 0x2F6E2B1) >>> 0 };
  }

  // ---------- Les grilles numérotées ----------
  // sudoku_banque.js : pour chaque niveau, les graines (en base 36) de ses grilles, de la plus facile à la plus dure.
  const BANQUE = {}; NIVEAUX.forEach(({ id }) => { const t = (window.QUOTIDIEN_SUDOKU || {})[id]; BANQUE[id] = t ? t.split(" ").map(x => parseInt(x, 36)) : []; });
  const nbGrilles = (id) => BANQUE[id].length;
  const TOTAL = NIVEAUX.reduce((n, x) => n + nbGrilles(x.id), 0);
  // La grille n° « numero » (à partir de 1) d'un niveau.
  const libre = (id, numero) => ({ niveau: id, numero, graine: BANQUE[id][numero - 1] });

  // ---------- Une partie ----------
  // { type: "jour" | "libre", iso, numero, niveau, grille (chiffres de départ), cases (ce qui est écrit), notes (81 entiers),
  //   temps (ms jouées), indices, fautes (mauvais chiffres écrits), fini }. La solution n'est pas gardée avec la partie : elle se recalcule.
  function nouvellePartie(type, o) {
    const f = fabriquer(o.graine, o.niveau);
    return { type, iso: type === "jour" ? o.iso : null, numero: o.numero, niveau: o.niveau, grille: f.grille, cases: f.grille, notes: new Array(81).fill(0), temps: 0, indices: 0, fautes: 0, fini: false };
  }
  const solutions = {};
  const solution = (P) => solutions[P.grille] || (solutions[P.grille] = resoudre([...P.grille].map(Number), 1).solution.join(""));
  const donnee = (P, i) => P.grille[i] !== "0";
  // Cases qui restent à trouver : les vides, et celles qui portent un mauvais chiffre. Et, pour un chiffre, combien il en reste à placer.
  const vides = (P) => { const s = solution(P); return [...P.cases].filter((c, i) => c !== s[i]).length; };
  const reste = (P, d) => { const s = solution(P); return [...s].filter((c, i) => c === String(d) && P.cases[i] !== c).length; };
  const ecrire = (P, i, d) => { P.cases = P.cases.slice(0, i) + d + P.cases.slice(i + 1); };
  // Un mauvais chiffre se voit tout de suite ; un bon chiffre ne bouge plus (sauf « Annuler ») : on ne le perd pas d'un geste.
  const faux = (P, i) => P.cases[i] !== "0" && P.cases[i] !== solution(P)[i];
  const juste = (P, i) => P.cases[i] === solution(P)[i];
  // Le chiffre d est-il déjà dans la même ligne, la même colonne ou le même carré ?
  const enDouble = (P, i, d) => VOISINES[i].some(v => P.cases[v] === String(d));
  const reussie = (P) => P.cases === solution(P);
  // Écrit le chiffre d (0 : efface) dans la case i. Un mauvais chiffre écrit une seconde fois s'efface. Les notes d'un
  // bon chiffre disparaissent dans la ligne, la colonne et le carré. false si rien ne change (chiffre de départ ou déjà juste…).
  function poser(P, i, d) {
    if (P.fini || juste(P, i)) return false;
    if (d === 0) { if (P.cases[i] === "0" && !P.notes[i]) return false; if (P.cases[i] !== "0") ecrire(P, i, 0); else P.notes[i] = 0; return true; }
    if (P.cases[i] === String(d)) { ecrire(P, i, 0); return true; }
    ecrire(P, i, d); P.notes[i] = 0;
    if (juste(P, i)) for (const v of VOISINES[i]) P.notes[v] &= ~(1 << d); else P.fautes++;
    return true;
  }
  // Ajoute ou retire une note (petit chiffre au crayon) dans une case vide.
  function noter(P, i, d) { if (P.fini || donnee(P, i) || P.cases[i] !== "0") return false; P.notes[i] ^= 1 << d; return true; }
  // L'indice : le bon chiffre de la case choisie si elle est vide ou fausse ; sinon, de la case la plus facile à trouver.
  // Renvoie la case remplie, ou -1.
  function indice(P, choisie) {
    if (P.fini) return -1;
    const s = solution(P), juste = [...P.cases].map((c, i) => c === s[i] ? +c : 0); let ici = -1;
    if (choisie != null && choisie >= 0 && !juste[choisie]) ici = choisie;
    else { let mini = 10; for (let i = 0; i < 81; i++) if (!juste[i]) { const n = nbBits(possibles(juste, i)); if (n < mini) { mini = n; ici = i; } } }
    if (ici < 0) return -1;
    poser(P, ici, +s[ici]); P.indices++; return ici;
  }
  const sansAide = (P) => !P.indices;
  const pl = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;
  const texteAide = (P) => `${P.fautes ? pl(P.fautes, "erreur") : "sans erreur"}, ${P.indices ? pl(P.indices, "indice") : "sans indice"}`;
  // « 4 min 05 », « 48 s », « 1 h 02 min » ; et, pour le chrono, « 4:05 », « 1:02:09 ».
  const deux = (n) => String(n).padStart(2, "0");
  function duree(s) { s = Math.max(0, Math.round(s) || 0); return s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)} min ${deux(s % 60)}` : `${Math.floor(s / 3600)} h ${deux(Math.floor(s % 3600 / 60))} min`; }
  function chrono(ms) { const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h ? `${h}:${deux(m)}:${deux(s % 60)}` : `${m}:${deux(s % 60)}`; }
  // Résultat à partager : jamais un chiffre de la grille.
  function textePartage(P) {
    const n = niveau(P.niveau).nom.toLowerCase();
    return `QUOTIDIEN · ${P.type === "jour" ? `Sudoku du jour n° ${P.numero} (${n})` : `Sudoku ${n} n° ${P.numero}`} : ${duree(P.duree_s)} · ${texteAide(P)}`;
  }

  // ---------- Mémoire de l'appareil ----------
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  };
  const cle = (profil) => "quotidien_sudoku_" + profil;
  const objet = (o) => !!o && typeof o === "object" && !Array.isArray(o);
  // Une partie relue doit être jouable : bons formats, chiffres de départ en place, une seule solution.
  function partieValide(p, type) {
    if (!objet(p) || p.type !== type || !niveau(p.niveau) || !(p.numero > 0) || !/^[0-9]{81}$/.test(p.grille) || !/^[0-9]{81}$/.test(p.cases) || !Array.isArray(p.notes) || p.notes.length !== 81) return false;
    if (!p.notes.every(n => Number.isInteger(n) && n >= 0 && n <= 1022) || [...p.grille].some((c, i) => c !== "0" && c !== p.cases[i])) return false;
    if (solutions[p.grille]) return true;
    const r = resoudre([...p.grille].map(Number), 2); if (r.nb !== 1) return false;
    solutions[p.grille] = r.solution.join(""); return true;
  }
  const lirePartie = (p, type) => partieValide(p, type) ? Object.assign({}, p, { temps: Math.max(0, +p.temps || 0), indices: p.indices | 0, fautes: p.fautes | 0, fini: !!p.fini }) : null;
  function lire(profil) {
    let e = store.get(cle(profil)); if (!objet(e)) e = {}; // contenu inattendu : on repart de zéro
    const niveaux = {}; NIVEAUX.forEach(({ id }) => { const n = (objet(e.niveaux) && e.niveaux[id]) || {}; niveaux[id] = { finies: n.finies | 0, rang: Math.max(0, n.rang | 0), record: n.record > 0 ? n.record | 0 : null }; });
    const libres = {}; NIVEAUX.forEach(({ id }) => { const p = lirePartie(objet(e.libres) ? e.libres[id] : null, "libre"); if (p && p.niveau === id) libres[id] = p; });
    return { jour: lirePartie(e.jour, "jour"), libres, choix: niveau(e.choix) ? e.choix : "debutant", niveaux,
      jours: e.jours | 0, serie: e.serie | 0, record: e.record | 0, dernierJour: typeof e.dernierJour === "string" ? e.dernierJour : null, dernieres: Array.isArray(e.dernieres) ? e.dernieres.filter(objet) : [] };
  }
  const ecrireEtat = (profil, e) => store.set(cle(profil), e);
  // Le sudoku du jour gardé sur l'appareil (en cours ou fini) ; null s'il est d'un autre jour.
  function partieDuJour(profil, iso) { const p = lire(profil).jour; return p && p.iso === iso ? p : null; }
  // Les grilles numérotées laissées en cours depuis moins de 24 heures : une par niveau au plus.
  function enCours(profil) {
    const e = lire(profil), l = []; let vieux = false;
    NIVEAUX.forEach(({ id }) => { const p = e.libres[id]; if (!p) return; if (p.fini || !p.maj || Date.now() - p.maj > DELAI_LIBRE_MS) { delete e.libres[id]; vieux = true; } else l.push(p); });
    if (vieux) ecrireEtat(profil, e);
    return l;
  }
  function oublier(profil, id) { const e = lire(profil); if (e.libres[id]) { delete e.libres[id]; ecrireEtat(profil, e); } }
  // La grille à jouer dans un niveau : celle en cours, sinon la première pas encore finie (après la dernière, on repart du n° 1).
  const prochain = (e, id) => e.niveaux[id].rang % Math.max(1, nbGrilles(id)) + 1;
  function garder(profil, P) { const e = lire(profil); P.maj = Date.now(); if (P.type === "jour") e.jour = P; else e.libres[P.niveau] = P; ecrireEtat(profil, e); }
  function choisir(profil, id) { const e = lire(profil); if (niveau(id)) { e.choix = id; ecrireEtat(profil, e); } }
  // La série vue un jour donné : elle tient si le dernier sudoku du jour fini est celui du jour ou de la veille.
  const serieActuelle = (e, iso) => e.dernierJour && (e.dernierJour === iso || e.dernierJour === veille(iso)) ? e.serie : 0;
  // Fin d'une partie réussie : compteurs, série, record du niveau (grilles finies sans indice seulement). Comptée une seule fois.
  // Renvoie { etat, deja, nouveauRecord, ancien }.
  function terminer(profil, P) {
    const e = lire(profil);
    if (!P.fini && reussie(P)) { P.fini = true; P.duree_s = Math.max(1, Math.round(P.temps / 1000)); }
    if (!P.fini || P.compte || (P.type === "jour" && e.jour && e.jour.iso === P.iso && e.jour.compte)) return { etat: e, deja: P.fini, nouveauRecord: false, ancien: null };
    const n = e.niveaux[P.niveau], ancien = n.record; let nouveauRecord = false;
    n.finies++;
    if (sansAide(P)) { if (!ancien || P.duree_s < ancien) { n.record = P.duree_s; nouveauRecord = true; } }
    P.compte = true; P.maj = Date.now();
    if (P.type === "jour") {
      e.jours++; e.serie = e.dernierJour === veille(P.iso) ? e.serie + 1 : e.dernierJour === P.iso ? e.serie : 1;
      e.dernierJour = P.iso; e.record = Math.max(e.record, e.serie); e.jour = P;
    } else { delete e.libres[P.niveau]; if (P.numero === prochain(e, P.niveau)) n.rang++; }
    e.dernieres = [{ type: P.type, numero: P.numero, niveau: P.niveau, duree_s: P.duree_s, indices: P.indices, fautes: P.fautes, date: new Date().toISOString() }].concat(e.dernieres).slice(0, 10);
    ecrireEtat(profil, e);
    return { etat: e, deja: false, nouveauRecord, ancien };
  }

  window.QuotidienSudoku = { DEPART, DELAI_LIBRE_MS, NIVEAUX, BANQUE, TOTAL, nbGrilles, libre, eliminer, possibles, nbBits, VOISINES, GROUPES, niveau, aleatoire, resoudre, niveauDe, fabriquer, duJour, nouvellePartie, solution, donnee, vides, reste, faux, juste, enDouble, reussie, poser, noter, indice,
    sansAide, texteAide, duree, chrono, textePartage, lire, partieDuJour, enCours, oublier, prochain, garder, choisir, serieActuelle, terminer, veille };
})();
