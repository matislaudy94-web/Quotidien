// Mini-jeu « Sudoku » : moteur (fabrication des grilles, sudoku du jour, grilles libres, notes, erreurs, indice, série, records).
// 81 cases : chaque ligne, chaque colonne et chaque carré de 3 × 3 contient une fois chaque chiffre de 1 à 9.
// Aucune banque : une grille sort entièrement de sa graine (même graine, même grille, sur tous les téléphones). Elle n'a
// qu'une solution et se trouve toujours par la logique, sans avoir à deviner. Rien n'est envoyé au serveur, aucune XP.
// ATTENTION : changer « fabriquer », « niveauDe » ou NIVEAUX change les grilles du jour. À ne faire qu'avec un nouveau « DEPART »
// ou en le sachant : deux téléphones sur deux versions du site n'auraient pas la même grille ce jour-là.
(function () {
  const DEPART = "2026-12-28";              // sudoku du jour n° 1
  const DELAI_LIBRE_MS = 24 * 3600 * 1000;  // une grille libre laissée en cours est gardée 24 heures
  // technique : la plus dure dont la grille a besoin (1 : une seule case ou un seul chiffre possible ; 2 : paires et alignements).
  // donnes : nombre de chiffres de départ visé (une ou deux cases de plus quand la grille ne peut pas en perdre davantage).
  const NIVEAUX = [
    { id: "facile", nom: "Facile", technique: 1, donnes: 38, detail: "Pour commencer" },
    { id: "moyen", nom: "Moyen", technique: 1, donnes: 30, detail: "Plus de recherche" },
    { id: "difficile", nom: "Difficile", technique: 2, donnes: 26, detail: "Notes conseillées" },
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

  // Résout comme un joueur, sans jamais deviner. Renvoie la technique la plus dure qu'il a fallu : 1, 2, ou 3 (hors de portée).
  function niveauDe(grille) {
    const g = grille.slice(), C = g.map((v, i) => v ? 0 : possibles(g, i)); let max = 1, reste = g.filter(v => !v).length;
    const poser = (i, d) => { g[i] = d; C[i] = 0; reste--; for (const v of VOISINES[i]) C[v] &= ~(1 << d); };
    for (;;) {
      let avance = false;
      for (let i = 0; i < 81; i++) if (!g[i] && nbBits(C[i]) === 1) { poser(i, seulBit(C[i])); avance = true; }
      for (const u of GROUPES) for (let d = 1; d < 10; d++) { let n = 0, ou = -1; for (const i of u) if (C[i] >> d & 1) { n++; ou = i; } if (n === 1) { poser(ou, d); avance = true; } }
      if (!reste) return max;
      if (avance) continue;
      for (const u of GROUPES) {
        // Alignement : dans ce groupe, le chiffre ne va que dans des cases qui partagent aussi un autre groupe. Il n'est nulle part ailleurs dans celui-ci.
        for (let d = 1; d < 10; d++) { const l = u.filter(i => C[i] >> d & 1); if (l.length < 2 || l.length > 3) continue;
          for (const w of GROUPES) if (w !== u && l.every(i => w.includes(i))) for (const i of w) if (!l.includes(i) && C[i] >> d & 1) { C[i] &= ~(1 << d); avance = true; } }
        // Paire : deux cases du groupe n'ont que les deux mêmes chiffres. Les autres cases ne peuvent pas les prendre.
        for (const a of u) if (nbBits(C[a]) === 2) for (const b of u) if (a < b && C[a] === C[b]) for (const i of u) if (i !== a && i !== b && C[i] & C[a]) { C[i] &= ~C[a]; avance = true; }
      }
      if (!avance) return 3;
      max = 2;
    }
  }

  // Fabrique la grille d'une graine : une grille pleine au hasard, dont on retire des chiffres deux par deux (symétrie autour
  // du centre) tant qu'il reste une seule solution, trouvable avec la technique du niveau.
  function fabriquer(graine, idNiveau) {
    const N = niveau(idNiveau) || NIVEAUX[0];
    for (let essai = 0; ; essai++) {
      const rnd = aleatoire((graine + Math.imul(essai, 0x9E3779B1)) >>> 0), solution = resoudre(new Array(81).fill(0), 1, rnd).solution, g = solution.slice();
      let nb = 81;
      for (const i of melanger(Array.from({ length: 41 }, (_, k) => k), rnd)) {
        if (nb <= N.donnes) break;
        const j = 80 - i; g[i] = 0; g[j] = 0;
        // Trouvable par la logique veut dire une seule solution : « niveauDe » suffit, sans compter les solutions.
        if (niveauDe(g) > N.technique) { g[i] = solution[i]; g[j] = solution[j]; } else nb -= i === j ? 1 : 2;
      }
      if (nb <= N.donnes + 2 && niveauDe(g) === N.technique) return { grille: g.join(""), solution: solution.join(""), donnes: nb, essais: essai + 1 };
    }
  }

  // ---------- Le sudoku du jour ----------
  const jourUTC = (iso) => { const [a, m, j] = String(iso).split("-").map(Number); return Date.UTC(a, m - 1, j); };
  const veille = (iso) => new Date(jourUTC(iso) - 864e5).toISOString().slice(0, 10);
  // Le même pour tout le monde, d'après la date de Paris (AAAA-MM-JJ). Moyen, et difficile le dimanche.
  function duJour(iso) {
    const n = Math.round((jourUTC(iso) - jourUTC(DEPART)) / 864e5);
    return { iso, numero: n + 1, niveau: new Date(jourUTC(iso)).getUTCDay() === 0 ? "difficile" : "moyen", graine: (Math.imul(n + 100000, 0x5DEECE6D) ^ 0x2F6E2B1) >>> 0 };
  }

  // ---------- Une partie ----------
  // { type: "jour" | "libre", iso, numero, niveau, grille (chiffres de départ), cases (ce qui est écrit), notes (81 entiers),
  //   temps (ms jouées), indices, verifs, fini }. La solution n'est pas gardée avec la partie : elle se recalcule.
  function nouvellePartie(type, o) {
    const f = fabriquer(o.graine, o.niveau);
    return { type, iso: type === "jour" ? o.iso : null, numero: type === "jour" ? o.numero : null, niveau: o.niveau, grille: f.grille, cases: f.grille, notes: new Array(81).fill(0), temps: 0, indices: 0, verifs: 0, fini: false };
  }
  const solutions = {};
  const solution = (P) => solutions[P.grille] || (solutions[P.grille] = resoudre([...P.grille].map(Number), 1).solution.join(""));
  const donnee = (P, i) => P.grille[i] !== "0";
  const vides = (P) => [...P.cases].filter(c => c === "0").length;
  const ecrire = (P, i, d) => { P.cases = P.cases.slice(0, i) + d + P.cases.slice(i + 1); };
  // Cases dont le chiffre est déjà dans la même ligne, la même colonne ou le même carré : une erreur que chacun peut voir.
  function conflits(P) {
    const r = new Set();
    for (let i = 0; i < 81; i++) if (P.cases[i] !== "0") for (const v of VOISINES[i]) if (P.cases[v] === P.cases[i]) { r.add(i); break; }
    return r;
  }
  // Cases dont le chiffre n'est pas celui de la solution (bouton « Vérifier »).
  const erreurs = (P) => { const s = solution(P), r = []; for (let i = 0; i < 81; i++) if (P.cases[i] !== "0" && P.cases[i] !== s[i]) r.push(i); return r; };
  const reussie = (P) => P.cases === solution(P);
  // Écrit le chiffre d (0 : efface) dans la case i. Le même chiffre une seconde fois l'efface. Les notes de ce chiffre
  // disparaissent dans la ligne, la colonne et le carré. false si rien ne change (chiffre de départ, partie finie…).
  function poser(P, i, d) {
    if (P.fini || donnee(P, i)) return false;
    if (d === 0) { if (P.cases[i] === "0" && !P.notes[i]) return false; if (P.cases[i] !== "0") ecrire(P, i, 0); else P.notes[i] = 0; return true; }
    if (P.cases[i] === String(d)) { ecrire(P, i, 0); return true; }
    ecrire(P, i, d); P.notes[i] = 0; for (const v of VOISINES[i]) P.notes[v] &= ~(1 << d);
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
    if (P.cases[ici] !== "0") ecrire(P, ici, 0);
    poser(P, ici, +s[ici]); P.indices++; return ici;
  }
  const sansAide = (P) => !P.indices && !P.verifs;
  const pl = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;
  const texteAide = (P) => sansAide(P) ? "sans aide" : [P.indices ? pl(P.indices, "indice") : "", P.verifs ? pl(P.verifs, "vérification") : ""].filter(Boolean).join(", ");
  // « 4 min 05 », « 48 s », « 1 h 02 min » ; et, pour le chrono, « 4:05 », « 1:02:09 ».
  const deux = (n) => String(n).padStart(2, "0");
  function duree(s) { s = Math.max(0, Math.round(s)); return s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)} min ${deux(s % 60)}` : `${Math.floor(s / 3600)} h ${deux(Math.floor(s % 3600 / 60))} min`; }
  function chrono(ms) { const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h ? `${h}:${deux(m)}:${deux(s % 60)}` : `${m}:${deux(s % 60)}`; }
  // Résultat à partager : jamais un chiffre de la grille.
  function textePartage(P) {
    const n = niveau(P.niveau).nom.toLowerCase();
    return `QUOTIDIEN · ${P.type === "jour" ? `Sudoku du jour n° ${P.numero} (${n})` : `Sudoku ${n}`} : ${duree(P.duree_s)} · ${texteAide(P)}`;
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
    if (!objet(p) || p.type !== type || !niveau(p.niveau) || !/^[0-9]{81}$/.test(p.grille) || !/^[0-9]{81}$/.test(p.cases) || !Array.isArray(p.notes) || p.notes.length !== 81) return false;
    if (!p.notes.every(n => Number.isInteger(n) && n >= 0 && n <= 1022) || [...p.grille].some((c, i) => c !== "0" && c !== p.cases[i])) return false;
    if (solutions[p.grille]) return true;
    const r = resoudre([...p.grille].map(Number), 2); if (r.nb !== 1) return false;
    solutions[p.grille] = r.solution.join(""); return true;
  }
  const lirePartie = (p, type) => partieValide(p, type) ? Object.assign({}, p, { temps: Math.max(0, +p.temps || 0), indices: p.indices | 0, verifs: p.verifs | 0, fini: !!p.fini }) : null;
  function lire(profil) {
    let e = store.get(cle(profil)); if (!objet(e)) e = {}; // contenu inattendu : on repart de zéro
    const niveaux = {}; NIVEAUX.forEach(({ id }) => { const n = (objet(e.niveaux) && e.niveaux[id]) || {}; niveaux[id] = { finies: n.finies | 0, sansAide: n.sansAide | 0, record: n.record > 0 ? n.record | 0 : null }; });
    return { jour: lirePartie(e.jour, "jour"), libre: lirePartie(e.libre, "libre"), choix: niveau(e.choix) ? e.choix : "facile", niveaux,
      jours: e.jours | 0, serie: e.serie | 0, record: e.record | 0, dernierJour: typeof e.dernierJour === "string" ? e.dernierJour : null, dernieres: Array.isArray(e.dernieres) ? e.dernieres.filter(objet) : [] };
  }
  const ecrireEtat = (profil, e) => store.set(cle(profil), e);
  // Le sudoku du jour gardé sur l'appareil (en cours ou fini) ; null s'il est d'un autre jour.
  function partieDuJour(profil, iso) { const p = lire(profil).jour; return p && p.iso === iso ? p : null; }
  // La grille libre laissée en cours, si elle a moins de 24 heures.
  function libreEnCours(profil) {
    const e = lire(profil), p = e.libre; if (!p) return null;
    if (p.fini || !p.maj || Date.now() - p.maj > DELAI_LIBRE_MS) { e.libre = null; ecrireEtat(profil, e); return null; }
    return p;
  }
  function oublierLibre(profil) { const e = lire(profil); if (e.libre) { e.libre = null; ecrireEtat(profil, e); } }
  function garder(profil, P) { const e = lire(profil); P.maj = Date.now(); if (P.type === "jour") e.jour = P; else e.libre = P; ecrireEtat(profil, e); }
  function choisir(profil, id) { const e = lire(profil); if (niveau(id)) { e.choix = id; ecrireEtat(profil, e); } }
  // La série vue un jour donné : elle tient si le dernier sudoku du jour fini est celui du jour ou de la veille.
  const serieActuelle = (e, iso) => e.dernierJour && (e.dernierJour === iso || e.dernierJour === veille(iso)) ? e.serie : 0;
  // Fin d'une partie réussie : compteurs, série, record du niveau (grilles finies sans aide seulement). Comptée une seule fois.
  // Renvoie { etat, deja, nouveauRecord, ancien }.
  function terminer(profil, P) {
    const e = lire(profil);
    if (!P.fini && reussie(P)) { P.fini = true; P.duree_s = Math.max(1, Math.round(P.temps / 1000)); }
    if (!P.fini || P.compte || (P.type === "jour" && e.jour && e.jour.iso === P.iso && e.jour.compte)) return { etat: e, deja: P.fini, nouveauRecord: false, ancien: null };
    const n = e.niveaux[P.niveau], ancien = n.record; let nouveauRecord = false;
    n.finies++;
    if (sansAide(P)) { n.sansAide++; if (!ancien || P.duree_s < ancien) { n.record = P.duree_s; nouveauRecord = true; } }
    P.compte = true; P.maj = Date.now();
    if (P.type === "jour") {
      e.jours++; e.serie = e.dernierJour === veille(P.iso) ? e.serie + 1 : e.dernierJour === P.iso ? e.serie : 1;
      e.dernierJour = P.iso; e.record = Math.max(e.record, e.serie); e.jour = P;
    } else e.libre = null;
    e.dernieres = [{ type: P.type, numero: P.numero, niveau: P.niveau, duree_s: P.duree_s, indices: P.indices, verifs: P.verifs, date: new Date().toISOString() }].concat(e.dernieres).slice(0, 10);
    ecrireEtat(profil, e);
    return { etat: e, deja: false, nouveauRecord, ancien };
  }

  window.QuotidienSudoku = { DEPART, DELAI_LIBRE_MS, NIVEAUX, VOISINES, GROUPES, niveau, aleatoire, resoudre, niveauDe, fabriquer, duJour, nouvellePartie, solution, donnee, vides, conflits, erreurs, reussie, poser, noter, indice,
    sansAide, texteAide, duree, chrono, textePartage, lire, partieDuJour, libreEnCours, oublierLibre, garder, choisir, serieActuelle, terminer, veille };
})();
