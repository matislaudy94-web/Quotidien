// Mini-jeu « Puissance 4 » : moteur (règles, robot à trois niveaux, mémoire locale). Aucune XP, aucun lien avec la grille
// du jour. Le fichier sert deux fois : chargé par la page, et relancé en tâche de fond (Worker) pour que la réflexion du
// robot ne fige pas l'écran. Les règles sont aussi écrites en SQL pour les parties entre amis (fonction _p4_issue, voir
// sql/2026-12-22_puissance4.sql) ; tests/test_puissance_sql.js vérifie que les deux donnent les mêmes résultats.
//
// Une partie est une suite de coups : une chaîne de chiffres de 0 à 6, une colonne par coup (« 3342 »). Les deux camps
// jouent à tour de rôle : camp 0 pour les coups pairs, camp 1 pour les impairs. « Qui est le camp 0 » se décide ailleurs.
// Une case est numérotée colonne * 6 + hauteur (hauteur 0 = en bas).
(function (G) {
  const COLS = 7, LIGNES = 6, CASES = COLS * LIGNES, CENTRE = [3, 2, 4, 1, 5, 0, 6];
  // Les 69 alignements de 4 cases, et pour chaque case la liste de ceux qui passent par elle.
  const ALIGNEMENTS = [];
  for (let c = 0; c < COLS; c++) for (let h = 0; h < LIGNES; h++) for (const [dc, dh] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
    const cf = c + 3 * dc, hf = h + 3 * dh; if (cf >= COLS || hf >= LIGNES || hf < 0) continue;
    ALIGNEMENTS.push([0, 1, 2, 3].map(k => (c + k * dc) * LIGNES + h + k * dh));
  }
  const PAR_CASE = Array.from({ length: CASES }, (_, x) => ALIGNEMENTS.map((_, i) => i).filter(i => ALIGNEMENTS[i].includes(x)));

  // Rejoue une suite de coups. null si elle est impossible (colonne pleine, coup après la fin, caractère inattendu).
  // cases : null, 0 ou 1 ; gagnant : 0, 1, "nul" ou null (partie en cours) ; ligne : les cases gagnantes.
  function lire(coups) {
    if (typeof coups !== "string" || !/^[0-6]{0,42}$/.test(coups)) return null;
    const cases = Array(CASES).fill(null), hauteurs = Array(COLS).fill(0); let gagnant = null, ligne = [], derniere = null;
    for (let n = 0; n < coups.length; n++) {
      const c = Number(coups[n]), camp = n % 2; if (gagnant !== null || hauteurs[c] >= LIGNES) return null;
      derniere = c * LIGNES + hauteurs[c]++; cases[derniere] = camp;
      const gagnes = PAR_CASE[derniere].filter(i => ALIGNEMENTS[i].every(x => cases[x] === camp));
      if (gagnes.length) { gagnant = camp; ligne = [...new Set(gagnes.flatMap(i => ALIGNEMENTS[i]))]; } else if (n === CASES - 1) gagnant = "nul";
    }
    return { cases, hauteurs, gagnant, ligne, derniere, camp: coups.length % 2, n: coups.length };
  }
  const jouable = (coups, c) => { const e = lire(coups); return !!e && e.gagnant === null && Number.isInteger(c) && c >= 0 && c < COLS && e.hauteurs[c] < LIGNES; };

  // ---------- Robot ----------
  // Recherche alpha-bêta. Pour chaque alignement, nb[camp][i] compte les jetons du camp ; la note d'une position compte les
  // alignements encore possibles (ceux où l'autre n'a rien), plus lourds quand ils sont avancés. Une victoire proche vaut
  // plus qu'une lointaine : le robot conclut au plus vite, et retarde une défaite certaine.
  const GAIN = 100000, POIDS = [0, 1, 5, 20, 0], TAILLE = 1 << 18;
  let zob = null, tCle = null, tProf = null, tNote = null, tType = null, tCoup = null;
  function preparer() {
    if (!zob) {
      let g = 20261222; const alea = () => { g ^= g << 13; g ^= g >>> 17; g ^= g << 5; return g | 0; };
      zob = Array.from({ length: 4 }, () => Int32Array.from({ length: CASES }, alea));
      tCle = new Int32Array(TAILLE); tProf = new Int8Array(TAILLE); tNote = new Int32Array(TAILLE); tType = new Uint8Array(TAILLE); tCoup = new Int8Array(TAILLE);
    }
    tType.fill(0);
  }
  function chercheur(coups) {
    preparer();
    const nb = [new Int8Array(69), new Int8Array(69)], haut = new Int8Array(COLS); let camp = 0, n = 0, note = 0, h1 = 0, h2 = 0, limite = Infinity, noeuds = 0;
    const valeur = (i) => nb[1][i] === 0 ? POIDS[nb[0][i]] : nb[0][i] === 0 ? -POIDS[nb[1][i]] : 0;   // du point de vue du camp 0
    function bouger(c, sens) {
      if (sens < 0) { haut[c]--; camp ^= 1; n--; }
      const x = c * LIGNES + haut[c], l = PAR_CASE[x], mien = nb[camp];
      for (let k = 0; k < l.length; k++) { const i = l[k]; note -= valeur(i); mien[i] += sens; note += valeur(i); }
      h1 ^= zob[camp][x]; h2 ^= zob[2 + camp][x];
      if (sens > 0) { haut[c]++; camp ^= 1; n++; }
    }
    const gagneEn = (x, qui) => { const l = PAR_CASE[x], m = nb[qui]; for (let k = 0; k < l.length; k++) if (m[l[k]] === 3) return true; return false; };
    for (const c of coups) bouger(Number(c), 1);
    // Colonnes à examiner : gagner tout de suite, sinon parer, sinon ne pas offrir la case du dessus. perdu : rien ne sauve.
    function utiles() {
      const l = []; let pare = -1, menaces = 0;
      for (const c of CENTRE) { if (haut[c] >= LIGNES) continue; const x = c * LIGNES + haut[c];
        if (gagneEn(x, camp)) return { gagne: c };
        if (gagneEn(x, camp ^ 1)) { pare = c; menaces++; } l.push(c); }
      if (menaces) return { l: [pare], perdu: menaces > 1 };
      const sures = l.filter(c => haut[c] + 1 >= LIGNES || !gagneEn(c * LIGNES + haut[c] + 1, camp ^ 1));
      return { l: sures.length ? sures : l, perdu: false };
    }
    function negamax(prof, a, b, ply) {
      if ((++noeuds & 1023) === 0 && Date.now() > limite) throw limite;
      if (n === CASES) return 0;
      const u = utiles(); if (u.gagne !== undefined) return GAIN - ply - 1; if (u.perdu) return ply + 2 - GAIN;
      if (prof <= 0) return camp === 0 ? note : -note;
      const k = h1 & (TAILLE - 1), cle = h2 ^ camp; let mieux = -1;
      // Les notes de victoire dépendent de la distance à la racine : on ne les reprend pas d'une autre branche.
      if (tType[k] && tCle[k] === cle) { mieux = tCoup[k]; const v = tNote[k];
        if (tProf[k] >= prof && Math.abs(v) < GAIN / 2 && (tType[k] === 1 || (tType[k] === 2 && v >= b) || (tType[k] === 3 && v <= a))) return v; }
      const l = u.l; if (mieux >= 0) { const i = l.indexOf(mieux); if (i > 0) { l.splice(i, 1); l.unshift(mieux); } }
      let max = -Infinity, garde = l[0], a0 = a;
      for (const c of l) { bouger(c, 1); const v = -negamax(prof - 1, -b, -a, ply + 1); bouger(c, -1);
        if (v > max) { max = v; garde = c; } if (v > a) a = v; if (a >= b) break; }
      tCle[k] = cle; tProf[k] = prof; tNote[k] = max; tCoup[k] = garde; tType[k] = max >= b ? 2 : max <= a0 ? 3 : 1;
      return max;
    }
    // Note de chaque colonne utile, à une profondeur donnée, la meilleure d'abord.
    function noter(prof, ordre, exact) {
      const r = []; let a = -Infinity;
      for (const c of ordre) { bouger(c, 1); const v = -negamax(prof - 1, -Infinity, exact ? Infinity : -a, 1); bouger(c, -1); r.push({ c, v }); if (v > a) a = v; }
      return r.sort((x, y) => y.v - x.v);
    }
    return { utiles, noter, libres: () => CENTRE.filter(c => haut[c] < LIGNES), reste: () => CASES - n, chrono: (ms) => { limite = Date.now() + ms; } };
  }

  // Les trois niveaux.
  // facile : gagne quand il peut, pare le plus souvent, avec une étourderie de temps en temps. intermediaire : gagne et pare toujours, voit quelques coups
  // devant, choisit parfois un coup un peu moins bon. expert : cherche aussi loin que son temps de réflexion le permet.
  const NIVEAUX = [{ id: "facile", nom: "Facile" }, { id: "intermediaire", nom: "Intermédiaire" }, { id: "expert", nom: "Expert" }];
  function choisir(coups, niveau, o) {
    const e = lire(coups); if (!e || e.gagnant !== null) return null;
    const rnd = (o && o.rnd) || Math.random, S = chercheur(coups), un = (l) => l[Math.floor(rnd() * l.length)], u = S.utiles();
    if (u.gagne !== undefined) return u.gagne;
    // Facile : une étourderie de temps en temps (menace oubliée, coup au hasard), sinon un coup correct sans calcul profond.
    if (niveau === "facile") {
      if (rnd() < (u.l.length === 1 ? 0.25 : 0.35)) return un(S.libres());
      if (u.l.length === 1) return u.l[0];
      const r = S.noter(2, u.l, true); return un(r.filter(x => x.v >= r[0].v - 10)).c;
    }
    if (u.l.length === 1) return u.l[0];
    // Intermédiaire : ne rate ni victoire ni menace directe, mais une fois sur trois il ne voit pas plus loin que le coup suivant.
    if (niveau === "intermediaire" && rnd() < 0.35) { const r = S.noter(2, u.l, true); return un(r.filter(x => x.v >= r[0].v - 12)).c; }
    if (niveau === "intermediaire") { const r = S.noter(4, u.l, true); return un(r.filter(x => x.v >= r[0].v - 6)).c; }
    let r = u.l.map(c => ({ c })); S.chrono((o && o.temps) || 900);
    try { for (let prof = 2; prof <= S.reste(); prof++) { r = S.noter(prof, r.map(x => x.c), false); if (Math.abs(r[0].v) > GAIN / 2) break; } }
    catch (x) { if (typeof x !== "number") throw x; /* temps écoulé : on garde la dernière recherche complète, « S » ne resservira pas */ }
    return r[0].c;
  }

  // Dans la tâche de fond : on reçoit une position, on renvoie une colonne.
  if (!G.document && typeof G.importScripts === "function") { G.onmessage = (ev) => G.postMessage({ id: ev.data.id, c: choisir(ev.data.coups, ev.data.niveau) }); return; }

  // ---------- Mémoire locale : parties entre amis ouvertes sur cet appareil, partie seul en cours, bilans par niveau ----------
  const cle = (profil) => "quotidien_puissance_" + profil;
  const DELAI_ABANDON = 24 * 3600 * 1000;   // une partie contre le robot laissée plus de 24 heures est abandonnée
  const estNiveau = (v) => NIVEAUX.some(x => x.id === v);
  function memoire(profil) {
    let e = null; try { e = JSON.parse(localStorage.getItem(cle(profil))); } catch (x) {}
    if (!e || typeof e !== "object" || Array.isArray(e)) e = {};
    const s = e.solo, etat = s && typeof s === "object" ? lire(s.coups) : null, bilans = {};
    NIVEAUX.forEach(({ id }) => { const b = (e.bilans && e.bilans[id]) || {}; bilans[id] = { parties: b.parties | 0, victoires: b.victoires | 0, nuls: b.nuls | 0 }; });
    return { salons: Array.isArray(e.salons) ? e.salons.filter(x => x && typeof x.code === "string") : [], bilans,
      // moi : mon camp, 0 si j'ai commencé.
      solo: etat && etat.gagnant === null && estNiveau(s.niveau) && (s.moi === 0 || s.moi === 1) && !(s.maj && Date.now() - s.maj > DELAI_ABANDON) ? { coups: s.coups, niveau: s.niveau, moi: s.moi, maj: s.maj || Date.now() } : null };
  }
  const ecrire = (profil, f) => { const e = memoire(profil); f(e); try { localStorage.setItem(cle(profil), JSON.stringify(e)); } catch (x) {} return e; };
  const memoriserSalon = (profil, s) => ecrire(profil, e => { e.salons = [{ code: s.code, titre: s.titre || s.code }].concat(e.salons.filter(x => x.code !== s.code)).slice(0, 8); });
  const oublierSalon = (profil, code) => ecrire(profil, e => { e.salons = e.salons.filter(x => x.code !== code); });
  const garderSolo = (profil, solo) => ecrire(profil, e => { e.solo = solo ? Object.assign({}, solo, { maj: Date.now() }) : null; });
  // resultat : "gagne", "perdu" ou "nul".
  const enregistrerPartie = (profil, niveau, resultat) => ecrire(profil, e => { const b = e.bilans[niveau]; b.parties++; if (resultat === "gagne") b.victoires++; if (resultat === "nul") b.nuls++; e.solo = null; });

  G.QuotidienPuissance = { COLS, LIGNES, CASES, NIVEAUX, lire, jouable, choisir, memoire, memoriserSalon, oublierSalon, garderSolo, enregistrerPartie };
})(typeof window !== "undefined" ? window : self);
