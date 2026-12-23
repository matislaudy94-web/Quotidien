// Mini-jeu « Yams » : moteur (règles, robot à trois niveaux, mémoire locale). Aucune XP, aucun lien avec la grille du
// jour. Le compte des points est aussi écrit en SQL pour les parties entre amis (fonctions _ym_points et _ym_total, voir
// sql/2026-12-23_yams.sql) ; tests/test_yams_sql.js vérifie que les deux donnent les mêmes résultats.
//
// Règles : cinq dés, treize tours chacun. À son tour on lance les cinq dés, puis on peut relancer deux fois ceux qu'on
// veut (trois lancers au plus). Ensuite on note le résultat dans UNE case encore vide de sa grille : les points de la
// case si les dés y correspondent, sinon zéro (on « barre » la case). Chaque case ne sert qu'une fois.
// Les six premières cases (As, Deux, Trois, Quatre, Cinq, Six) comptent la somme des dés de cette valeur ; si leur total
// atteint 63, on gagne un bonus de 35 points. Puis : Brelan (3 dés identiques) et Carré (4 identiques) valent le total
// des cinq dés ; Full (3 identiques + 2 autres identiques entre eux) 25 ; Petite suite (4 dés qui se suivent) 30 ; Grande
// suite (5 qui se suivent) 40 ; Yams (5 identiques) 50 ; Chance : le total des cinq dés, sans condition.
// Cinq dés identiques comptent comme un brelan et comme un carré, pas comme un full. Pas de prime pour un second yams.
// Quand toutes les grilles sont pleines, le plus grand total gagne.
//
// Une case : 0 à 12, dans l'ordre de CASES. Une grille : 13 nombres, -1 pour une case vide. Les dés : 5 nombres de 1 à 6.
(function (G) {
  const CASES = [
    { nom: "As", aide: "Somme des 1" }, { nom: "Deux", aide: "Somme des 2" }, { nom: "Trois", aide: "Somme des 3" },
    { nom: "Quatre", aide: "Somme des 4" }, { nom: "Cinq", aide: "Somme des 5" }, { nom: "Six", aide: "Somme des 6" },
    { nom: "Brelan", aide: "3 dés identiques : total des dés" }, { nom: "Carré", aide: "4 dés identiques : total des dés" },
    { nom: "Full", aide: "3 identiques + 2 identiques : 25" }, { nom: "Petite suite", aide: "4 dés qui se suivent : 30" },
    { nom: "Grande suite", aide: "5 dés qui se suivent : 40" }, { nom: "Yams", aide: "5 dés identiques : 50" }, { nom: "Chance", aide: "Total des dés" }];
  const NB = 13, HAUT = 6, SEUIL = 63, BONUS = 35, LANCERS = 3;
  const NIVEAUX = [{ id: "facile", nom: "Facile" }, { id: "moyen", nom: "Moyen" }, { id: "difficile", nom: "Difficile" }];

  // ---------- Points ----------
  // c : combien de dés de chaque valeur (c[1] à c[6]).
  const compte = (des) => { const c = [0, 0, 0, 0, 0, 0, 0]; for (const d of des) c[d]++; return c; };
  function pointsCompte(c, k) {
    if (k < HAUT) return (k + 1) * c[k + 1];
    let total = 0, maxi = 0, faces = 0;
    for (let v = 1; v <= 6; v++) { total += v * c[v]; if (c[v] > maxi) maxi = c[v]; if (c[v]) faces++; }
    switch (k) {
      case 6: return maxi >= 3 ? total : 0;
      case 7: return maxi >= 4 ? total : 0;
      case 8: return maxi === 3 && faces === 2 ? 25 : 0;
      case 9: return c[3] && c[4] && ((c[1] && c[2]) || (c[2] && c[5]) || (c[5] && c[6])) ? 30 : 0;
      case 10: return faces === 5 && !(c[1] && c[6]) ? 40 : 0;
      case 11: return maxi === 5 ? 50 : 0;
      default: return total;
    }
  }
  const desOk = (des) => Array.isArray(des) && des.length === 5 && des.every(d => Number.isInteger(d) && d >= 1 && d <= 6);
  // Points des cinq dés dans la case k (0 si les dés ne correspondent pas, ou si la demande n'a pas de sens).
  const points = (des, k) => desOk(des) && Number.isInteger(k) && k >= 0 && k < NB ? pointsCompte(compte(des), k) : 0;
  const vide = () => Array(NB).fill(-1);
  const sousTotal = (g) => { let s = 0; for (let k = 0; k < HAUT; k++) if (g[k] > 0) s += g[k]; return s; };
  const bonus = (g) => sousTotal(g) >= SEUIL ? BONUS : 0;
  const total = (g) => { let s = bonus(g); for (let k = 0; k < NB; k++) if (g[k] > 0) s += g[k]; return s; };
  const pleine = (g) => g.every(x => x >= 0);

  // ---------- Une partie sur cet appareil (contre le robot) ----------
  // { grilles, tour (le joueur qui joue), des ([] : pas encore lancés), lancers (faits dans ce tour) }
  const nouvelle = (nb, premier) => ({ grilles: Array.from({ length: nb }, vide), tour: premier || 0, des: [], lancers: 0 });
  const finie = (E) => E.grilles.every(pleine);
  // Lancer : au premier lancer du tour les cinq dés ; ensuite seulement ceux qu'on ne garde pas (garder : 5 vrai/faux).
  function lancer(E, garder, alea) {
    if (finie(E) || E.lancers >= LANCERS) return false;
    const un = () => 1 + Math.min(5, Math.floor((alea || Math.random)() * 6));
    E.des = E.lancers === 0 ? [un(), un(), un(), un(), un()] : E.des.map((d, i) => garder && garder[i] ? d : un());
    E.lancers++; return true;
  }
  // Noter les dés dans la case k de celui qui joue ; au suivant.
  function noter(E, k) {
    const g = E.grilles[E.tour];
    if (finie(E) || !E.lancers || !Number.isInteger(k) || k < 0 || k >= NB || g[k] >= 0) return false;
    g[k] = points(E.des, k); E.des = []; E.lancers = 0;
    for (let i = 1; i <= E.grilles.length; i++) { const j = (E.tour + i) % E.grilles.length; if (!pleine(E.grilles[j])) { E.tour = j; break; } }
    return true;
  }
  // Le joueur qui a le plus grand total ; -1 : égalité en tête.
  function gagnant(E) { const t = E.grilles.map(total), m = Math.max.apply(null, t), l = t.filter(x => x === m); return l.length > 1 ? -1 : t.indexOf(m); }

  // ---------- Robot ----------
  // Ce qu'une case rapporte en moyenne à un bon joueur sur une partie : sert au robot « difficile » à savoir ce qu'il
  // sacrifie en remplissant une case (noter 8 en Chance, c'est renoncer à une vingtaine de points).
  const ESPERE = [2.1, 5.3, 8.6, 12.2, 15.7, 19.2, 21.7, 13.1, 22.6, 29.5, 32.7, 16.9, 22.0];
  // RELANCES[n] : les résultats possibles de n dés (comptes par valeur) et leur probabilité.
  let RELANCES = null;
  const cle = (c) => c[1] + 6 * (c[2] + 6 * (c[3] + 6 * (c[4] + 6 * (c[5] + 6 * c[6]))));
  function preparer() {
    RELANCES = [];
    for (let n = 0; n <= 5; n++) {
      const m = new Map(), tot = Math.pow(6, n);
      for (let i = 0; i < tot; i++) { const c = [0, 0, 0, 0, 0, 0, 0]; let x = i; for (let d = 0; d < n; d++) { c[1 + x % 6]++; x = Math.floor(x / 6); } const k = cle(c), e = m.get(k); if (e) e.p += 1 / tot; else m.set(k, { c, p: 1 / tot }); }
      RELANCES.push(Array.from(m.values()));
    }
  }
  // Les façons de garder une partie des dés (comptes par valeur), « tout garder » exclu.
  function gardes(c) {
    const l = [], g = [0, 0, 0, 0, 0, 0, 0];
    (function f(v, n) { if (v > 6) { if (n < 5) l.push({ c: g.slice(), n }); return; } for (let k = 0; k <= c[v]; k++) { g[v] = k; f(v + 1, n + k); } g[v] = 0; })(1, 0);
    return l;
  }
  // Intérêt de noter « pts » dans la case k de la grille g, selon le niveau.
  function interet(g, k, pts, niveau) {
    if (niveau !== "difficile") return pts - (niveau === "moyen" ? ESPERE[k] * 0.01 : k * 0.001);   // au plus de points ; à égalité, la case qui coûte le moins
    const ouvertes = g.reduce((n, x) => n + (x < 0 ? 1 : 0), 0), poids = 0.5 + 0.5 * (ouvertes - 1) / (NB - 1);
    let v = pts - ESPERE[k] * poids;
    if (k < HAUT) {   // la course au bonus : trois dés de chaque valeur y mènent tout juste
      const st = sousTotal(g); let possible = st + pts;
      for (let j = 0; j < HAUT; j++) if (j !== k && g[j] < 0) possible += 5 * (j + 1);
      if (st < SEUIL && possible >= SEUIL) v += 1.5 * (pts - 3 * (k + 1)) + (st + pts >= SEUIL ? 12 : 0);
    }
    return v;
  }
  // Conseil pour la grille g, les dés et le nombre de lancers déjà faits : { noter: case } ou { garder: [5 vrai/faux] }.
  function conseil(g, des, lancers, niveau) {
    if (!desOk(des)) return null;
    const c = compte(des), libres = []; for (let k = 0; k < NB; k++) if (g[k] < 0) libres.push(k);
    if (!libres.length) return null;
    const meilleure = (cc) => { let bk = libres[0], bv = -1e9; for (const k of libres) { const v = interet(g, k, pointsCompte(cc, k), niveau); if (v > bv + 1e-9) { bv = v; bk = k; } } return { k: bk, v: bv }; };
    const ici = meilleure(c);
    if (lancers >= LANCERS) return { noter: ici.k };
    const masque = (gc) => { const r = gc.slice(); return des.map(d => r[d] > 0 ? (r[d]--, true) : false); };
    if (niveau === "facile") {
      // Ne relance qu'une fois : il garde la valeur la plus fréquente (la plus forte à égalité) et relance le reste, sauf
      // s'il tient déjà une belle case.
      if (lancers >= 2 || libres.some(k => k >= 8 && k <= 11 && pointsCompte(c, k) > 0)) return { noter: ici.k };
      let v = 1; for (let x = 2; x <= 6; x++) if (c[x] >= c[v]) v = x;
      if (c[v] === 5) return { noter: ici.k };
      return { garder: des.map(d => d === v) };
    }
    if (!RELANCES) preparer();
    const m0 = new Map(), m1 = new Map(), somme = (a, b) => [0, a[1] + b[1], a[2] + b[2], a[3] + b[3], a[4] + b[4], a[5] + b[5], a[6] + b[6]];
    const v0 = (cc) => { const k = cle(cc); let v = m0.get(k); if (v === undefined) { v = meilleure(cc).v; m0.set(k, v); } return v; };
    const esp = (gc, n, f) => { let s = 0; for (const r of RELANCES[5 - n]) s += r.p * f(somme(gc, r.c)); return s; };
    // v1 : ce que valent des dés quand il reste une relance.
    const v1 = (cc) => { const k = cle(cc); let v = m1.get(k); if (v === undefined) { v = v0(cc); for (const x of gardes(cc)) { const e = esp(x.c, x.n, v0); if (e > v) v = e; } m1.set(k, v); } return v; };
    // Le robot « moyen » ne voit qu'une relance d'avance ; le « difficile » compte les deux.
    const suite = niveau === "difficile" && lancers === 1 ? v1 : v0;
    let bv = ici.v, bg = null;
    for (const x of gardes(c)) { const e = esp(x.c, x.n, suite); if (e > bv + 1e-9) { bv = e; bg = x.c; } }
    return bg ? { garder: masque(bg) } : { noter: ici.k };
  }

  // ---------- Mémoire locale : tables entre amis ouvertes sur cet appareil, partie seul en cours, bilans par niveau ----------
  const cleMem = (profil) => "quotidien_yams_" + profil;
  const DELAI_ABANDON = 24 * 3600 * 1000;   // une partie contre le robot laissée plus de 24 heures est abandonnée
  const estNiveau = (v) => NIVEAUX.some(x => x.id === v);
  const grilleOk = (g) => Array.isArray(g) && g.length === NB && g.every(x => Number.isInteger(x) && x >= -1 && x <= 50);
  function memoire(profil) {
    let e = null; try { e = JSON.parse(localStorage.getItem(cleMem(profil))); } catch (x) {}
    if (!e || typeof e !== "object" || Array.isArray(e)) e = {};
    const s = e.solo, bilans = {};
    NIVEAUX.forEach(({ id }) => { const b = (e.bilans && e.bilans[id]) || {}; bilans[id] = { parties: b.parties | 0, victoires: b.victoires | 0, nuls: b.nuls | 0 }; });
    // Joueur 0 : moi ; joueur 1 : le robot.
    const ok = s && typeof s === "object" && estNiveau(s.niveau) && Array.isArray(s.grilles) && s.grilles.length === 2 && s.grilles.every(grilleOk) && !s.grilles.every(pleine)
      && (s.tour === 0 || s.tour === 1) && !pleine(s.grilles[s.tour]) && [0, 1, 2, 3].includes(s.lancers) && (s.lancers ? desOk(s.des) : Array.isArray(s.des) && !s.des.length) && !(s.maj && Date.now() - s.maj > DELAI_ABANDON);
    return { salons: Array.isArray(e.salons) ? e.salons.filter(x => x && typeof x.code === "string") : [], bilans, record: Math.max(0, e.record | 0),
      solo: ok ? { niveau: s.niveau, grilles: s.grilles.map(g => g.slice()), tour: s.tour, des: s.des.slice(), lancers: s.lancers, maj: s.maj || Date.now() } : null };
  }
  const ecrire = (profil, f) => { const e = memoire(profil); f(e); try { localStorage.setItem(cleMem(profil), JSON.stringify(e)); } catch (x) {} return e; };
  const memoriserSalon = (profil, s) => ecrire(profil, e => { e.salons = [{ code: s.code, titre: s.titre || s.code }].concat(e.salons.filter(x => x.code !== s.code)).slice(0, 8); });
  const oublierSalon = (profil, code) => ecrire(profil, e => { e.salons = e.salons.filter(x => x.code !== code); });
  const garderSolo = (profil, solo) => ecrire(profil, e => { e.solo = solo ? Object.assign({}, solo, { maj: Date.now() }) : null; });
  // resultat : "gagne", "perdu" ou "nul" ; score : mon total, gardé s'il bat mon record (une partie abandonnée ne le bat pas).
  const enregistrerPartie = (profil, niveau, resultat, score) => ecrire(profil, e => { const b = e.bilans[niveau]; b.parties++; if (resultat === "gagne") b.victoires++; if (resultat === "nul") b.nuls++; if (score > e.record) e.record = score; e.solo = null; });

  G.QuotidienYams = { CASES, NB, HAUT, SEUIL, BONUS, LANCERS, NIVEAUX, points, vide, sousTotal, bonus, total, pleine, nouvelle, finie, lancer, noter, gagnant, conseil,
    memoire, memoriserSalon, oublierSalon, garderSolo, enregistrerPartie };
})(typeof window !== "undefined" ? window : globalThis);
