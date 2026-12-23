// Mini-jeu « Dames » : moteur (règles, robot à trois niveaux, mémoire locale). Aucune XP, aucun lien avec la grille du
// jour. Le fichier sert deux fois : chargé par la page, et relancé en tâche de fond (Worker) pour que la réflexion du
// robot ne fige pas l'écran. Les règles sont aussi écrites en SQL pour les parties entre amis (fonctions _dm_coups et
// _dm_lire, voir sql/2026-12-23_dames.sql) ; tests/test_dames_sql.js vérifie que les deux donnent les mêmes résultats.
//
// Règles : le jeu de dames joué en France (dames internationales). Damier de 10 × 10, on joue sur les 50 cases foncées,
// 20 pions chacun, les blancs commencent. Un pion avance d'une case en diagonale ; il prend en sautant, vers l'avant
// comme vers l'arrière. Arrivé sur la dernière rangée À LA FIN de son coup, il devient dame. La dame se déplace d'autant
// de cases qu'elle veut en diagonale et prend à distance. PRENDRE EST OBLIGATOIRE, et il faut prendre le plus de pièces
// possible (une dame compte pour une pièce). Pendant une rafle, les pièces prises restent sur le damier jusqu'à la fin
// du coup : on ne saute pas deux fois la même, et elles gênent le passage. Qui n'a plus de pièce, ou plus de coup, perd.
// Parties nulles : la même position trois fois (même joueur au trait) ; 25 coups de chaque joueur sans prise ni coup de
// pion ; une dame seule contre trois pièces dont une dame, 16 coups chacun ; contre deux pièces ou une seule, dont une
// dame, 5 coups chacun.
//
// Une case : 0 à 49, le numéro officiel moins 1 (la case 1 est en haut à gauche, côté noir). Une pièce : 0 (vide),
// 1 pion blanc, 2 dame blanche, 3 pion noir, 4 dame noire. Camp 0 : les blancs (coups pairs en comptant depuis 0).
// Un coup : les cases où la pièce se pose, deux chiffres chacune, départ compris (« 3228 », rafle « 28190817 »).
// Une partie : ses coups séparés par un espace. « Qui a les blancs » se décide ailleurs.
(function (G) {
  const N = 50, COTE = 10, DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  const LIG = (x) => Math.floor(x / 5), COL = (x) => 2 * (x % 5) + (LIG(x) % 2 ? 0 : 1);
  // VOIS[x * 4 + d] : la case voisine de x dans la direction d, -1 hors du damier.
  const VOIS = new Int8Array(N * 4);
  for (let x = 0; x < N; x++) DIRS.forEach(([dl, dc], d) => { const l = LIG(x) + dl, c = COL(x) + dc; VOIS[x * 4 + d] = l < 0 || l >= COTE || c < 0 || c >= COTE ? -1 : l * 5 + (c >> 1); });
  const campDe = (p) => p <= 2 ? 0 : 1, estDame = (p) => p === 2 || p === 4;
  const depart = () => { const t = new Int8Array(N); for (let x = 0; x < 20; x++) { t[x] = 3; t[49 - x] = 1; } return t; };
  const LETTRES = ".bBnN", texte = (t) => { let s = ""; for (let x = 0; x < N; x++) s += LETTRES[t[x]]; return s; };
  const deux = (x) => (x < 9 ? "0" : "") + (x + 1), codeCoup = (m) => m.chemin.map(deux).join("");

  // ---------- Coups permis ----------
  // Tous les coups du camp : les rafles les plus longues s'il y a une prise, sinon les déplacements.
  // Un coup : { chemin: [départ, …cases où la pièce se pose], pris: [cases des pièces prises] }.
  // unique (robot) : deux rafles qui partent et arrivent aux mêmes cases en prenant les mêmes pièces n'en font qu'une.
  const marque = new Uint8Array(N);
  function generer(t, camp, unique) {
    const prises = [], pris = [], chemin = []; let max = 0;
    function suite(x, dame) {
      let trouve = false;
      for (let d = 0; d < 4; d++) {
        let y = VOIS[x * 4 + d];
        if (dame) while (y >= 0 && t[y] === 0) y = VOIS[y * 4 + d];
        if (y < 0 || t[y] === 0 || campDe(t[y]) === camp || marque[y]) continue;
        let z = VOIS[y * 4 + d];
        while (z >= 0 && t[z] === 0) {
          trouve = true; marque[y] = 1; pris.push(y); chemin.push(z); suite(z, dame); chemin.pop(); pris.pop(); marque[y] = 0;
          if (!dame) break; z = VOIS[z * 4 + d];
        }
      }
      if (!trouve && pris.length >= max && pris.length) { if (pris.length > max) { max = pris.length; prises.length = 0; } prises.push({ chemin: chemin.slice(), pris: pris.slice() }); }
    }
    for (let x = 0; x < N; x++) { const p = t[x]; if (!p || campDe(p) !== camp) continue; t[x] = 0; chemin.length = 0; chemin.push(x); suite(x, estDame(p)); t[x] = p; }
    if (prises.length) {
      if (!unique || prises.length === 1) return prises;
      const vus = new Set(); return prises.filter(m => { const k = m.chemin[0] + ">" + m.chemin[m.chemin.length - 1] + ":" + m.pris.slice().sort((a, b) => a - b).join(); return !vus.has(k) && !!vus.add(k); });
    }
    const l = [];
    for (let x = 0; x < N; x++) { const p = t[x]; if (!p || campDe(p) !== camp) continue;
      if (estDame(p)) { for (let d = 0; d < 4; d++) for (let y = VOIS[x * 4 + d]; y >= 0 && t[y] === 0; y = VOIS[y * 4 + d]) l.push({ chemin: [x, y], pris: [] }); }
      else for (let d = camp ? 2 : 0; d < (camp ? 4 : 2); d++) { const y = VOIS[x * 4 + d]; if (y >= 0 && t[y] === 0) l.push({ chemin: [x, y], pris: [] }); } }
    return l;
  }
  // Joue un coup sur le damier. Renvoie de quoi le défaire (pour la recherche du robot).
  function poser(t, m) {
    const de = m.chemin[0], a = m.chemin[m.chemin.length - 1], p = t[de], otees = m.pris.map(y => t[y]);
    t[de] = 0; for (const y of m.pris) t[y] = 0; t[a] = p === 1 && a < 5 ? 2 : p === 3 && a >= 45 ? 4 : p;
    return { p, otees };
  }
  function defaire(t, m, u) { t[m.chemin[m.chemin.length - 1]] = 0; m.pris.forEach((y, i) => { t[y] = u.otees[i]; }); t[m.chemin[0]] = u.p; }
  // Fin de partie à peu de pièces : une dame seule contre 3 pièces dont une dame (16), contre 2 ou 1 dont une dame (5).
  function finale(t) {
    const nb = [0, 0], dames = [0, 0]; for (let x = 0; x < N; x++) { const p = t[x]; if (p) { nb[campDe(p)]++; if (estDame(p)) dames[campDe(p)]++; } }
    for (let c = 0; c < 2; c++) if (nb[c] === 1 && dames[c] === 1 && dames[1 - c] >= 1 && nb[1 - c] <= 3) return nb[1 - c] === 3 ? 16 : 5;
    return 0;
  }

  // ---------- Lecture d'une partie ----------
  // Rejoue une suite de coups. null si elle est impossible (coup interdit, coup après la fin, écriture inattendue).
  // cases : les 50 cases ; camp : qui doit jouer ; gagnant : 0, 1, "nul" ou null (partie en cours) ; fin : "prise" (plus
  // de pièce), "bloque" (plus de coup), "repetition", "25coups", "16coups", "5coups" ; coups : les coups permis ;
  // dernier : le dernier coup joué ; liste : les coups en notation (« 32-28 », « 28×19 ») ; nb : pièces de chaque camp.
  // depuis (facultatif, pour les tests et d'éventuels problèmes) : la position de départ, 50 lettres (« . b B n N »)
  // puis le camp qui doit jouer (0 ou 1) ; sans lui, le départ habituel.
  let interne = null; const vues = new Map();
  function neuve(depuis) {
    const t = depuis ? Int8Array.from(depuis.slice(0, N), c => LETTRES.indexOf(c)) : depart(), camp = depuis ? Number(depuis[N]) : 0;
    const S = { depuis: depuis || "", coups: "", t, camp, n: 0, calme: 0, hist: new Map([[texte(t) + camp, 1]]), cfg: finale(t), cfgN: 0, gagnant: null, fin: null, liste: [], dernier: null, permis: generer(t, camp) };
    if (!S.permis.length) { S.gagnant = camp ^ 1; S.fin = t.some(p => p && campDe(p) === camp) ? "bloque" : "prise"; }
    return S;
  }
  function avancer(S, code) {
    if (S.gagnant !== null) return false;
    const m = S.permis.find(x => x.code === code || (x.code === undefined && (x.code = codeCoup(x)) === code)); if (!m) return false;
    const pion = !estDame(S.t[m.chemin[0]]), a = m.chemin[m.chemin.length - 1]; poser(S.t, m);
    S.dernier = { chemin: m.chemin, pris: m.pris, promu: pion && estDame(S.t[a]), camp: S.camp }; S.liste.push(deux(m.chemin[0]).replace(/^0/, "") + (m.pris.length ? "×" : "-") + deux(a).replace(/^0/, ""));
    S.coups += (S.coups ? " " : "") + code; S.n++; S.camp ^= 1;
    if (pion || m.pris.length) { S.calme = 0; S.hist.clear(); } else S.calme++;
    const cle = texte(S.t) + S.camp, vu = (S.hist.get(cle) || 0) + 1; S.hist.set(cle, vu);
    const f = finale(S.t); if (f !== S.cfg) { S.cfg = f; S.cfgN = 0; } else S.cfgN++;
    S.permis = generer(S.t, S.camp);
    if (!S.permis.length) { S.gagnant = S.camp ^ 1; S.fin = S.t.some(p => p && campDe(p) === S.camp) ? "bloque" : "prise"; }
    else if (vu >= 3) { S.gagnant = "nul"; S.fin = "repetition"; }
    else if (S.calme >= 50) { S.gagnant = "nul"; S.fin = "25coups"; }
    else if (S.cfg === 16 && S.cfgN >= 32) { S.gagnant = "nul"; S.fin = "16coups"; }
    else if (S.cfg === 5 && S.cfgN >= 10) { S.gagnant = "nul"; S.fin = "5coups"; }
    return true;
  }
  function lire(coups, depuis) {
    if (typeof coups !== "string" || !/^(\d{4,40}( \d{4,40})*)?$/.test(coups) || (depuis != null && !/^[.bBnN]{50}[01]$/.test(depuis))) return null;
    const cleVue = depuis ? depuis + coups : coups;
    if (vues.has(cleVue)) return vues.get(cleVue);
    let S = interne;
    if (!S || S.depuis !== (depuis || "") || !(coups === S.coups || (coups.startsWith(S.coups) && (S.coups === "" || coups[S.coups.length] === " ")))) S = neuve(depuis);
    interne = null;   // un coup interdit laisserait une partie à moitié rejouée
    let ok = true; for (const c of coups.slice(S.coups.length).split(" ")) if (c && !avancer(S, c)) { ok = false; break; }
    let e = null;
    if (ok) { interne = S; const nb = [0, 0], dames = [0, 0]; S.t.forEach(p => { if (p) { nb[campDe(p)]++; if (estDame(p)) dames[campDe(p)]++; } });
      e = { cases: Array.from(S.t), camp: S.camp, n: S.n, gagnant: S.gagnant, fin: S.fin, dernier: S.dernier, liste: S.liste.slice(), nb, dames,
        coups: S.gagnant !== null ? [] : S.permis.map(m => ({ code: m.code || (m.code = codeCoup(m)), chemin: m.chemin, pris: m.pris })) }; }
    if (vues.size > 40) vues.clear(); vues.set(cleVue, e);
    return e;
  }
  const jouable = (coups, code) => { const e = lire(coups); return !!e && e.coups.some(m => m.code === code); };

  // ---------- Robot ----------
  // Recherche alpha-bêta. La note d'une position compte les pièces (pion 100, dame 300), l'avancée des pions, la garde
  // de la rangée du fond et la tenue du centre. Une prise étant obligatoire, la recherche ne s'arrête jamais au milieu
  // d'un échange. Une victoire proche vaut plus qu'une lointaine : le robot conclut au plus vite.
  const GAIN = 100000, TAILLE = 1 << 17;
  const CENTRE = Int8Array.from({ length: N }, (_, x) => { const c = COL(x); return c >= 2 && c <= 7 ? 2 : 0; });
  let zob = null, tCle = null, tProf = null, tNote = null, tType = null, tCoup = null;
  function preparer() {
    if (!zob) {
      let g = 20261223; const alea = () => { g ^= g << 13; g ^= g >>> 17; g ^= g << 5; return g | 0; };
      zob = [0, 1].map(() => Array.from({ length: 5 }, () => Int32Array.from({ length: N }, alea)));
      tCle = new Int32Array(TAILLE); tProf = new Int8Array(TAILLE); tNote = new Int32Array(TAILLE); tType = new Uint8Array(TAILLE); tCoup = new Int32Array(TAILLE);
    }
    tType.fill(0);
  }
  // Du point de vue des blancs.
  function noter(t) {
    let n = 0, blancs = 0, noirs = 0;
    for (let x = 0; x < N; x++) { const p = t[x]; if (!p) continue; const l = (x / 5) | 0;
      if (p === 1) { blancs++; n += 100 + (9 - l) * 3 + CENTRE[x] + (l === 9 ? 7 : 0); }
      else if (p === 3) { noirs++; n -= 100 + l * 3 + CENTRE[x] + (l === 0 ? 7 : 0); }
      else if (p === 2) { blancs++; n += 300; } else { noirs++; n -= 300; } }
    // Qui mène a intérêt à échanger : l'avance pèse plus quand il reste peu de pièces.
    return n + Math.trunc(n * 4 / (blancs + noirs + 4));
  }
  function chercheur(t, camp) {
    preparer(); let limite = Infinity, noeuds = 0;
    const hacher = () => { let h1 = camp ? 0x5bd1e995 : 0, h2 = camp ? 0x1b873593 : 0; for (let x = 0; x < N; x++) if (t[x]) { h1 ^= zob[0][t[x]][x]; h2 ^= zob[1][t[x]][x]; } return [h1, h2]; };
    const num = (m) => m.chemin[0] * 64 * 64 + m.chemin[m.chemin.length - 1] * 64 + m.chemin.length;
    function negamax(prof, a, b, ply) {
      if ((++noeuds & 511) === 0 && Date.now() > limite) throw limite;
      const l = generer(t, camp, true); if (!l.length) return ply - GAIN;
      // Au bout de la profondeur : on ne s'arrête que sur une position sans prise à faire.
      if (prof <= 0 && (!l[0].pris.length || prof < -8)) return camp ? -noter(t) : noter(t);
      const [h1, h2] = hacher(), k = h1 & (TAILLE - 1); let mieux = 0;
      if (tType[k] && tCle[k] === h2) { mieux = tCoup[k]; const v = tNote[k];
        if (tProf[k] >= prof && Math.abs(v) < GAIN / 2 && (tType[k] === 1 || (tType[k] === 2 && v >= b) || (tType[k] === 3 && v <= a))) return v; }
      if (mieux) { const i = l.findIndex(m => num(m) === mieux); if (i > 0) { const m = l[i]; l.splice(i, 1); l.unshift(m); } }
      let max = -Infinity, garde = l[0], a0 = a;
      for (const m of l) { const u = poser(t, m); camp ^= 1; let v; try { v = -negamax(prof - 1, -b, -a, ply + 1); } finally { camp ^= 1; defaire(t, m, u); }
        if (v > max) { max = v; garde = m; } if (v > a) a = v; if (a >= b) break; }
      if (prof > 0) { tCle[k] = h2; tProf[k] = prof; tNote[k] = max; tCoup[k] = num(garde); tType[k] = max >= b ? 2 : max <= a0 ? 3 : 1; }
      return max;
    }
    // Note de chaque coup, à une profondeur donnée, le meilleur d'abord. exact : vraie note de chacun (pour choisir
    // parmi les coups proches du meilleur) ; sinon seul le meilleur est sûr.
    function noterCoups(prof, ordre, exact) {
      const r = []; let a = -Infinity;
      for (const m of ordre) { const u = poser(t, m); camp ^= 1; let v; try { v = -negamax(prof - 1, -Infinity, exact ? Infinity : -a, 1); } finally { camp ^= 1; defaire(t, m, u); } r.push({ m, v }); if (v > a) a = v; }
      return r.sort((x, y) => y.v - x.v);
    }
    return { noterCoups, chrono: (ms) => { limite = Date.now() + ms; } };
  }

  // Les trois niveaux. facile : joue au hasard un coup sur trois, sinon ne voit pas plus loin que la réponse.
  // intermediaire : voit quelques coups devant, parfois moins. expert : cherche aussi loin que son temps le permet.
  const NIVEAUX = [{ id: "facile", nom: "Facile" }, { id: "intermediaire", nom: "Intermédiaire" }, { id: "expert", nom: "Expert" }];
  function choisir(coups, niveau, o) {
    const e = lire(coups); if (!e || e.gagnant !== null) return null;
    const rnd = (o && o.rnd) || Math.random, un = (l) => l[Math.floor(rnd() * l.length)], t = Int8Array.from(e.cases);
    const l = generer(t, e.camp, true).map(m => ({ code: codeCoup(m), chemin: m.chemin, pris: m.pris }));
    if (l.length === 1) return l[0].code;
    const S = chercheur(t, e.camp), parmi = (r, marge) => un(r.filter(x => x.v >= r[0].v - marge)).m.code;
    if (niveau === "facile") return rnd() < 0.34 ? un(l).code : parmi(S.noterCoups(2, l, true), 30);
    if (niveau === "intermediaire") return rnd() < 0.3 ? parmi(S.noterCoups(2, l, true), 12) : parmi(S.noterCoups(4, l, true), 6);
    let r = l.map(m => ({ m })); S.chrono((o && o.temps) || 900);
    try { for (let prof = 2; prof <= 40; prof++) { r = S.noterCoups(prof, r.map(x => x.m), false); if (Math.abs(r[0].v) > GAIN / 2) break; } }
    catch (x) { if (typeof x !== "number") throw x; /* temps écoulé : on garde la dernière recherche complète */ }
    return r[0].m.code;
  }

  // Dans la tâche de fond : on reçoit une partie, on renvoie un coup.
  if (!G.document && typeof G.importScripts === "function") { G.onmessage = (ev) => G.postMessage({ id: ev.data.id, c: choisir(ev.data.coups, ev.data.niveau) }); return; }

  // ---------- Mémoire locale : parties entre amis ouvertes sur cet appareil, partie seul en cours, bilans par niveau ----------
  const cle = (profil) => "quotidien_dames_" + profil;
  const DELAI_ABANDON = 24 * 3600 * 1000;   // une partie contre le robot laissée plus de 24 heures est abandonnée
  const estNiveau = (v) => NIVEAUX.some(x => x.id === v);
  function memoire(profil) {
    let e = null; try { e = JSON.parse(localStorage.getItem(cle(profil))); } catch (x) {}
    if (!e || typeof e !== "object" || Array.isArray(e)) e = {};
    const s = e.solo, etat = s && typeof s === "object" ? lire(s.coups) : null, bilans = {};
    NIVEAUX.forEach(({ id }) => { const b = (e.bilans && e.bilans[id]) || {}; bilans[id] = { parties: b.parties | 0, victoires: b.victoires | 0, nuls: b.nuls | 0 }; });
    return { salons: Array.isArray(e.salons) ? e.salons.filter(x => x && typeof x.code === "string") : [], bilans,
      // moi : mon camp, 0 si j'ai les blancs.
      solo: etat && etat.gagnant === null && estNiveau(s.niveau) && (s.moi === 0 || s.moi === 1) && !(s.maj && Date.now() - s.maj > DELAI_ABANDON) ? { coups: s.coups, niveau: s.niveau, moi: s.moi, maj: s.maj || Date.now() } : null };
  }
  const ecrire = (profil, f) => { const e = memoire(profil); f(e); try { localStorage.setItem(cle(profil), JSON.stringify(e)); } catch (x) {} return e; };
  const memoriserSalon = (profil, s) => ecrire(profil, e => { e.salons = [{ code: s.code, titre: s.titre || s.code }].concat(e.salons.filter(x => x.code !== s.code)).slice(0, 8); });
  const oublierSalon = (profil, code) => ecrire(profil, e => { e.salons = e.salons.filter(x => x.code !== code); });
  const garderSolo = (profil, solo) => ecrire(profil, e => { e.solo = solo ? Object.assign({}, solo, { maj: Date.now() }) : null; });
  // resultat : "gagne", "perdu" ou "nul".
  const enregistrerPartie = (profil, niveau, resultat) => ecrire(profil, e => { const b = e.bilans[niveau]; b.parties++; if (resultat === "gagne") b.victoires++; if (resultat === "nul") b.nuls++; e.solo = null; });

  G.QuotidienDames = { N, COTE, NIVEAUX, LIG, COL, campDe, estDame, texte, lire, jouable, choisir, memoire, memoriserSalon, oublierSalon, garderSolo, enregistrerPartie,
    // Pour les tests : coups permis d'une position écrite en 50 lettres (« . b B n N »), et nombre de parties
    // possibles en « prof » coups depuis une position (comparé aux valeurs connues du jeu de dames international).
    coupsDe: (pos, camp) => generer(Int8Array.from(pos, c => LETTRES.indexOf(c)), camp).map(codeCoup).sort(),
    compter: function compter(prof, pos, camp) { const t = pos ? Int8Array.from(pos, c => LETTRES.indexOf(c)) : depart(); let c = camp | 0;
      const f = (p) => { const l = generer(t, c); if (p <= 1) return l.length; let n = 0; for (const m of l) { const u = poser(t, m); c ^= 1; n += f(p - 1); c ^= 1; defaire(t, m, u); } return n; }; return f(prof); } };
})(typeof window !== "undefined" ? window : self);
