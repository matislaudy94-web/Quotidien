// Mini-jeu « Échecs » : moteur (règles complètes, 250 robots du plus faible au plus fort, mémoire locale). Aucune XP,
// aucun lien avec la grille du jour. Le fichier sert deux fois : chargé par la page, et relancé en tâche de fond (Worker)
// pour que la réflexion du robot ne fige pas l'écran. Les règles sont aussi écrites en SQL pour les parties entre amis
// (fonctions _ec_*, voir sql/2026-12-22_echecs.sql) ; tests/test_echecs_sql.js vérifie que les deux donnent les mêmes
// coups permis et les mêmes fins de partie, et tests/test_echecs.js compare le moteur aux comptes de référence (perft).
//
// Une partie est une suite de coups séparés par des espaces : case de départ, case d'arrivée, et la pièce choisie pour
// une promotion (« e2e4 e7e5 g1f3 », « a7a8q »). Le roque s'écrit par le déplacement du roi (« e1g1 »). Les blancs
// (camp 0) jouent les coups pairs en comptant depuis 0, les noirs (camp 1) les impairs. « Qui a les blancs » se décide
// ailleurs. Une case est numérotée de 0 (a8) à 63 (h1), rangée par rangée, comme on lit le plateau côté blancs.
// Fins de partie : mat, pat, matériel insuffisant, 50 coups sans prise ni coup de pion, même position trois fois
// (ces deux dernières sont prononcées toutes seules, sans attendre qu'un joueur les réclame).
(function (G) {
  "use strict";
  const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6;
  const LETTRES = " PNBRQK  pnbrqk", DEPART = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
  const nomCase = (x) => "abcdefgh"[x & 7] + (8 - (x >> 3));
  const numCase = (s) => (s.charCodeAt(0) - 97) + 8 * (56 - s.charCodeAt(1));

  // ---------- Tables ----------
  // Pour chaque case : les 8 rayons (4 droits puis 4 diagonaux), les sauts du cavalier, les pas du roi.
  const DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]], RAYONS = [], SAUTS = [], PAS = [];
  for (let x = 0; x < 64; x++) {
    const r = x >> 3, c = x & 7, dans = (a, b) => a >= 0 && a < 8 && b >= 0 && b < 8;
    RAYONS.push(DIRS.map(([dr, dc]) => { const l = []; for (let a = r + dr, b = c + dc; dans(a, b); a += dr, b += dc) l.push(a * 8 + b); return l; }));
    SAUTS.push([[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]].filter(([dr, dc]) => dans(r + dr, c + dc)).map(([dr, dc]) => (r + dr) * 8 + c + dc));
    PAS.push(DIRS.filter(([dr, dc]) => dans(r + dr, c + dc)).map(([dr, dc]) => (r + dr) * 8 + c + dc));
  }
  // Droits de roque gardés après un coup qui part de la case ou y arrive (1 : petit roque blanc, 2 : grand, 4 et 8 : noirs).
  const DROITS = new Int8Array(64).fill(15); DROITS[60] = 12; DROITS[63] = 14; DROITS[56] = 13; DROITS[4] = 3; DROITS[7] = 11; DROITS[0] = 7;

  // Valeur des pièces et de leur place (vues côté blancs, a8 en premier) : milieu de partie, puis finale pour le pion et le roi.
  const VAL = [0, 100, 320, 330, 500, 900, 0];
  const PLACES = [null,
    [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5, 0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
    [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30, -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
    [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10, -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
    [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
    [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5, 0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
    [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20]];
  const PION_FINALE = [0, 0, 0, 0, 0, 0, 0, 0, 90, 90, 90, 90, 90, 90, 90, 90, 55, 55, 55, 55, 55, 55, 55, 55, 30, 30, 30, 30, 30, 30, 30, 30, 15, 15, 15, 15, 15, 15, 15, 15, 5, 5, 5, 5, 5, 5, 5, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const ROI_FINALE = [-50, -40, -30, -20, -20, -30, -40, -50, -30, -20, -10, 0, 0, -10, -20, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -30, 0, 0, 0, 0, -30, -30, -50, -30, -30, -30, -30, -30, -30, -50];
  // MG[pièce][case] et EG[pièce][case] : positif pour les blancs, négatif pour les noirs. POIDS : ce que la pièce pèse dans
  // l'avancement de la partie (24 au départ, 0 quand il ne reste que rois et pions).
  const MG = [], EG = [], POIDS = new Int8Array(16), Z1 = [], Z2 = [];
  let graine = 20261222; const alea = () => { graine ^= graine << 13; graine ^= graine >>> 17; graine ^= graine << 5; return graine | 0; };
  for (let p = 0; p < 16; p++) {
    const t = p & 7, noir = p >> 3, m = new Int16Array(64), e = new Int16Array(64);
    if (t >= P && t <= K) for (let x = 0; x < 64; x++) { const y = noir ? x ^ 56 : x, s = noir ? -1 : 1;
      m[x] = s * (VAL[t] + PLACES[t][y]); e[x] = s * (VAL[t] + (t === P ? PION_FINALE[y] : t === K ? ROI_FINALE[y] : PLACES[t][y])); }
    MG.push(m); EG.push(e); POIDS[p] = [0, 0, 1, 1, 2, 4, 0, 0][t];
    Z1.push(Int32Array.from({ length: 64 }, alea)); Z2.push(Int32Array.from({ length: 64 }, alea));
  }
  const ZR1 = Int32Array.from({ length: 16 }, alea), ZR2 = Int32Array.from({ length: 16 }, alea), ZE1 = Int32Array.from({ length: 65 }, alea), ZE2 = Int32Array.from({ length: 65 }, alea), ZT1 = alea(), ZT2 = alea();
  const CENTRE = Int8Array.from({ length: 64 }, (_, x) => { const r = x >> 3, c = x & 7; return Math.max(3 - r, r - 4) + Math.max(3 - c, c - 4); });   // 0 au centre, 6 dans un coin

  // ---------- Position ----------
  // Un coup est un entier : départ, arrivée << 6, promotion << 12 (2 cavalier … 5 dame), genre << 15
  // (1 prise en passant, 2 roque, 3 pion avancé de deux cases).
  function Pos(fen) {
    this.b = new Int8Array(64); this.nb = new Int8Array(16); this.roi = [0, 0]; this.pile = new Int32Array(6 * 2048); this.sp = 0;
    this.h1 = 0; this.h2 = 0; this.mg = 0; this.eg = 0; this.phase = 0;
    const f = (fen || DEPART).split(" "); let x = 0;
    for (const ch of f[0]) { if (ch === "/") continue; if (ch >= "1" && ch <= "8") { x += Number(ch); continue; } const p = LETTRES.indexOf(ch); this.poser(x, p); if ((p & 7) === K) this.roi[p >> 3] = x; x++; }
    this.trait = f[1] === "b" ? 1 : 0; this.roq = (/K/.test(f[2]) ? 1 : 0) | (/Q/.test(f[2]) ? 2 : 0) | (/k/.test(f[2]) ? 4 : 0) | (/q/.test(f[2]) ? 8 : 0);
    this.ep = f[3] && f[3] !== "-" ? numCase(f[3]) : -1; this.demi = Number(f[4]) || 0; this.num = Number(f[5]) || 1;
    this.h1 ^= ZR1[this.roq] ^ ZE1[this.ep + 1] ^ (this.trait ? ZT1 : 0); this.h2 ^= ZR2[this.roq] ^ ZE2[this.ep + 1] ^ (this.trait ? ZT2 : 0);
  }
  Pos.prototype.poser = function (x, p) { this.b[x] = p; this.nb[p]++; this.h1 ^= Z1[p][x]; this.h2 ^= Z2[p][x]; this.mg += MG[p][x]; this.eg += EG[p][x]; this.phase += POIDS[p]; };
  Pos.prototype.oter = function (x) { const p = this.b[x]; this.b[x] = 0; this.nb[p]--; this.h1 ^= Z1[p][x]; this.h2 ^= Z2[p][x]; this.mg -= MG[p][x]; this.eg -= EG[p][x]; this.phase -= POIDS[p]; };
  Pos.prototype.empiler = function (pris) {
    if (this.sp + 6 > this.pile.length) { const p = new Int32Array(this.pile.length * 2); p.set(this.pile); this.pile = p; }
    const s = this.pile, i = this.sp; s[i] = pris; s[i + 1] = this.roq; s[i + 2] = this.ep; s[i + 3] = this.demi; s[i + 4] = this.h1; s[i + 5] = this.h2; this.sp = i + 6;
  };
  Pos.prototype.jouer = function (m) {
    const b = this.b, de = m & 63, a = (m >>> 6) & 63, promo = (m >>> 12) & 7, genre = (m >>> 15) & 3, p = b[de], camp = this.trait, pris = b[a];
    this.empiler(pris);
    this.h1 ^= ZR1[this.roq] ^ ZE1[this.ep + 1]; this.h2 ^= ZR2[this.roq] ^ ZE2[this.ep + 1];
    if (pris) this.oter(a);
    this.oter(de); this.poser(a, promo ? (camp << 3) | promo : p);
    this.ep = -1;
    if (genre === 1) this.oter(a + (camp ? -8 : 8));
    else if (genre === 2) { if (a > de) { const t = b[de + 3]; this.oter(de + 3); this.poser(de + 1, t); } else { const t = b[de - 4]; this.oter(de - 4); this.poser(de - 1, t); } }
    // La prise en passant n'est notée que si un pion adverse est à côté : sinon deux positions identiques différeraient.
    else if (genre === 3) { const e = ((camp ^ 1) << 3) | P; if (((a & 7) > 0 && b[a - 1] === e) || ((a & 7) < 7 && b[a + 1] === e)) this.ep = (de + a) >> 1; }
    this.roq &= DROITS[de] & DROITS[a];
    if ((p & 7) === K) this.roi[camp] = a;
    this.demi = (p & 7) === P || pris ? 0 : this.demi + 1;
    if (camp) this.num++;
    this.trait = camp ^ 1;
    this.h1 ^= ZR1[this.roq] ^ ZE1[this.ep + 1] ^ ZT1; this.h2 ^= ZR2[this.roq] ^ ZE2[this.ep + 1] ^ ZT2;
  };
  Pos.prototype.annuler = function (m) {
    const b = this.b, de = m & 63, a = (m >>> 6) & 63, promo = (m >>> 12) & 7, genre = (m >>> 15) & 3, camp = this.trait ^ 1, s = this.pile, i = this.sp - 6, pris = s[i];
    this.sp = i; this.trait = camp; if (camp) this.num--;
    const pa = b[a]; this.oter(a); this.poser(de, promo ? (camp << 3) | P : pa);
    if (pris) this.poser(a, pris);
    if (genre === 1) this.poser(a + (camp ? -8 : 8), ((camp ^ 1) << 3) | P);
    else if (genre === 2) { if (a > de) { const t = b[de + 1]; this.oter(de + 1); this.poser(de + 3, t); } else { const t = b[de - 1]; this.oter(de - 1); this.poser(de - 4, t); } }
    this.roq = s[i + 1]; this.ep = s[i + 2]; this.demi = s[i + 3]; this.h1 = s[i + 4]; this.h2 = s[i + 5];
    if ((b[de] & 7) === K) this.roi[camp] = de;
  };
  // Passer son tour (seulement pendant la réflexion du robot, pour élaguer).
  Pos.prototype.passer = function () { this.empiler(0); this.h1 ^= ZE1[this.ep + 1] ^ ZE1[0] ^ ZT1; this.h2 ^= ZE2[this.ep + 1] ^ ZE2[0] ^ ZT2; this.ep = -1; this.demi = 0; this.trait ^= 1; };
  Pos.prototype.depasser = function () { const s = this.pile, i = this.sp - 6; this.sp = i; this.trait ^= 1; this.ep = s[i + 2]; this.demi = s[i + 3]; this.h1 = s[i + 4]; this.h2 = s[i + 5]; };
  // La case x est-elle attaquée par le camp « par » ?
  Pos.prototype.attaquee = function (x, par) {
    const b = this.b, c = x & 7, pion = (par << 3) | P, cav = (par << 3) | N, roi = (par << 3) | K;
    if (par === 0) { if ((c > 0 && x + 7 < 64 && b[x + 7] === pion) || (c < 7 && x + 9 < 64 && b[x + 9] === pion)) return true; }
    else if ((c < 7 && x - 7 >= 0 && b[x - 7] === pion) || (c > 0 && x - 9 >= 0 && b[x - 9] === pion)) return true;
    let l = SAUTS[x]; for (let i = 0; i < l.length; i++) if (b[l[i]] === cav) return true;
    l = PAS[x]; for (let i = 0; i < l.length; i++) if (b[l[i]] === roi) return true;
    const ry = RAYONS[x];
    for (let d = 0; d < 8; d++) { const r = ry[d];
      for (let i = 0; i < r.length; i++) { const p = b[r[i]]; if (!p) continue; if (p >> 3 === par) { const t = p & 7; if (t === Q || t === (d < 4 ? R : B)) return true; } break; } }
    return false;
  };
  Pos.prototype.enEchec = function () { return this.attaquee(this.roi[this.trait], this.trait ^ 1); };
  // Les coups possibles sans regarder si le roi reste en échec (prises : seulement les prises et les promotions en dame).
  Pos.prototype.gen = function (prises) {
    const b = this.b, camp = this.trait, l = [];
    for (let x = 0; x < 64; x++) {
      const p = b[x]; if (!p || p >> 3 !== camp) continue; const t = p & 7;
      if (t === P) {
        const c = x & 7, av = camp ? x + 8 : x - 8, fin = camp ? 7 : 0, debut = camp ? 1 : 6;
        if (!b[av]) {
          if (av >> 3 === fin) { l.push(x | av << 6 | Q << 12); if (!prises) l.push(x | av << 6 | R << 12, x | av << 6 | B << 12, x | av << 6 | N << 12); }
          else if (!prises) { l.push(x | av << 6); if (x >> 3 === debut && !b[av + av - x]) l.push(x | (av + av - x) << 6 | 3 << 15); }
        }
        for (let k = 0; k < 2; k++) {
          if (k ? c === 7 : c === 0) continue; const a = av + (k ? 1 : -1), q = b[a];
          if (q && q >> 3 !== camp) { if (a >> 3 === fin) { l.push(x | a << 6 | Q << 12); if (!prises) l.push(x | a << 6 | R << 12, x | a << 6 | B << 12, x | a << 6 | N << 12); } else l.push(x | a << 6); }
          else if (a === this.ep) l.push(x | a << 6 | 1 << 15);
        }
      } else if (t === N || t === K) {
        const s = t === N ? SAUTS[x] : PAS[x];
        for (let i = 0; i < s.length; i++) { const a = s[i], q = b[a]; if (q ? q >> 3 !== camp : !prises) l.push(x | a << 6); }
        if (t === K && !prises && this.roq) {
          const adv = camp ^ 1, r0 = camp ? 4 : 60;
          if (x === r0 && this.roq & (camp ? 4 : 1) && !b[r0 + 1] && !b[r0 + 2] && !this.attaquee(r0, adv) && !this.attaquee(r0 + 1, adv) && !this.attaquee(r0 + 2, adv)) l.push(x | (r0 + 2) << 6 | 2 << 15);
          if (x === r0 && this.roq & (camp ? 8 : 2) && !b[r0 - 1] && !b[r0 - 2] && !b[r0 - 3] && !this.attaquee(r0, adv) && !this.attaquee(r0 - 1, adv) && !this.attaquee(r0 - 2, adv)) l.push(x | (r0 - 2) << 6 | 2 << 15);
        }
      } else {
        const ry = RAYONS[x];
        for (let d = t === B ? 4 : 0, f = t === R ? 4 : 8; d < f; d++) { const r = ry[d];
          for (let i = 0; i < r.length; i++) { const a = r[i], q = b[a]; if (!q) { if (!prises) l.push(x | a << 6); continue; } if (q >> 3 !== camp) l.push(x | a << 6); break; } }
      }
    }
    return l;
  };
  Pos.prototype.legaux = function () {
    const camp = this.trait, l = this.gen(false), r = [];
    for (let i = 0; i < l.length; i++) { this.jouer(l[i]); if (!this.attaquee(this.roi[camp], camp ^ 1)) r.push(l[i]); this.annuler(l[i]); }
    return r;
  };
  Pos.prototype.fen = function (court) {
    let s = "";
    for (let r = 0; r < 8; r++) { let vide = 0; for (let c = 0; c < 8; c++) { const p = this.b[r * 8 + c]; if (!p) { vide++; continue; } if (vide) { s += vide; vide = 0; } s += LETTRES[p]; } if (vide) s += vide; if (r < 7) s += "/"; }
    s += (this.trait ? " b " : " w ") + ((this.roq & 1 ? "K" : "") + (this.roq & 2 ? "Q" : "") + (this.roq & 4 ? "k" : "") + (this.roq & 8 ? "q" : "") || "-") + " " + (this.ep < 0 ? "-" : nomCase(this.ep));
    return court ? s : s + " " + this.demi + " " + this.num;
  };
  // Plus personne ne peut mater : roi seul contre roi seul, contre roi et une pièce mineure, ou fous tous sur la même couleur.
  Pos.prototype.materielInsuffisant = function () {
    const n = this.nb; if (n[P] || n[P | 8] || n[R] || n[R | 8] || n[Q] || n[Q | 8]) return false;
    const cav = n[N] + n[N | 8], fous = n[B] + n[B | 8]; if (cav + fous <= 1) return true; if (cav) return false;
    let clairs = 0; for (let x = 0; x < 64; x++) if ((this.b[x] & 7) === B && ((x >> 3) + x) % 2 === 0) clairs++;
    return clairs === 0 || clairs === fous;
  };
  const uci = (m) => nomCase(m & 63) + nomCase((m >>> 6) & 63) + ((m >>> 12) & 7 ? "  nbrq"[(m >>> 12) & 7] : "");
  function perft(pos, prof) { if (!prof) return 1; const l = pos.legaux(); if (prof === 1) return l.length; let n = 0; for (const m of l) { pos.jouer(m); n += perft(pos, prof - 1); pos.annuler(m); } return n; }

  // ---------- Lecture d'une partie ----------
  // Notation française d'un coup (R roi, D dame, T tour, F fou, C cavalier), sans le signe d'échec.
  const PIECE_FR = " PCFTDR";
  function notation(pos, m, legaux) {
    const de = m & 63, a = (m >>> 6) & 63, promo = (m >>> 12) & 7, genre = (m >>> 15) & 3, t = pos.b[de] & 7, prise = pos.b[a] || genre === 1;
    if (genre === 2) return a > de ? "O-O" : "O-O-O";
    if (t === P) return (prise ? "abcdefgh"[de & 7] + "x" : "") + nomCase(a) + (promo ? "=" + PIECE_FR[promo] : "");
    const memes = legaux.filter(x => x !== m && ((x >>> 6) & 63) === a && pos.b[x & 63] === pos.b[de]);
    const lever = !memes.length ? "" : !memes.some(x => (x & 7) === (de & 7)) ? "abcdefgh"[de & 7] : !memes.some(x => (x & 63) >> 3 === de >> 3) ? String(8 - (de >> 3)) : nomCase(de);
    return PIECE_FR[t] + lever + (prise ? "x" : "") + nomCase(a);
  }
  // Rejoue une suite de coups. null si elle est impossible (coup interdit, coup après la fin, écriture inattendue).
  // cases : la lettre de chaque pièce (majuscule = blancs, « P N B R Q K ») ou null ; trait : 0 blancs, 1 noirs ;
  // fin : null, "mat", "pat", "materiel", "cinquante" ou "repetition" ; gagnant : 0, 1, "nul" ou null (partie en cours) ;
  // coups : les coups permis { de, a, promo, uci, prise } ; san : la notation de chaque coup joué ; prises : les pièces
  // prises par les blancs, puis par les noirs ; roi : la case du roi en échec, sinon -1.
  let memo = [];
  function lire(coups) {
    if (typeof coups !== "string" || coups.length > 7000 || !/^([a-h][1-8][a-h][1-8][nbrq]?( [a-h][1-8][a-h][1-8][nbrq]?)*)?$/.test(coups)) return null;
    const vu = memo.find(x => x.coups === coups); if (vu) return vu.etat;
    const pos = new Pos(), liste = coups ? coups.split(" ") : [], cles = {}, san = [], prises = [[], []]; let fin = null, leg = pos.legaux(), dernier = null, echec = false;
    cles[pos.fen(true)] = 1;
    for (const u of liste) {
      if (fin) return null;
      const m = leg.find(x => uci(x) === u); if (m === undefined) return null;
      const s = notation(pos, m, leg), camp = pos.trait, pris = ((m >>> 15) & 3) === 1 ? P : pos.b[(m >>> 6) & 63] & 7;
      if (pris) prises[camp].push(LETTRES[pris | (camp ? 0 : 8)]);
      pos.jouer(m); leg = pos.legaux(); echec = pos.enEchec(); dernier = { de: m & 63, a: (m >>> 6) & 63 };
      const cle = pos.fen(true); cles[cle] = (cles[cle] || 0) + 1;
      fin = !leg.length ? (echec ? "mat" : "pat") : pos.materielInsuffisant() ? "materiel" : pos.demi >= 100 ? "cinquante" : cles[cle] >= 3 ? "repetition" : null;
      san.push(s + (fin === "mat" ? "#" : echec ? "+" : ""));
    }
    const etat = { fen: pos.fen(), cases: Array.from(pos.b, p => p ? LETTRES[p] : null), trait: pos.trait, n: liste.length, echec, roi: echec ? pos.roi[pos.trait] : -1, fin,
      gagnant: fin === null ? null : fin === "mat" ? pos.trait ^ 1 : "nul", dernier, san, prises,
      coups: fin ? [] : leg.map(m => ({ de: m & 63, a: (m >>> 6) & 63, promo: (m >>> 12) & 7 ? "  nbrq"[(m >>> 12) & 7] : "", uci: uci(m), prise: !!pos.b[(m >>> 6) & 63] || ((m >>> 15) & 3) === 1 })) };
    memo = [{ coups, etat }].concat(memo).slice(0, 6);
    return etat;
  }
  const jouable = (coups, u) => { const e = lire(coups); return !!e && e.coups.some(c => c.uci === u); };
  // Celui qui n'a plus que son roi ne peut pas gagner au temps : la partie est alors nulle.
  const roiSeul = (coups, camp) => { const e = lire(coups); return !!e && !e.cases.some(p => p && p !== (camp ? "k" : "K") && (p === p.toLowerCase()) === !!camp); };
  // Valeur des pièces prises, pour afficher l'avantage matériel (pion 1, cavalier et fou 3, tour 5, dame 9).
  const POINTS = { p: 1, n: 3, b: 3, r: 5, q: 9 };
  const avantage = (e) => { let v = 0; for (const p of e.cases) if (p && POINTS[p.toLowerCase()]) v += (p === p.toLowerCase() ? -1 : 1) * POINTS[p.toLowerCase()]; return v; };

  // ---------- Robot ----------
  // Recherche alpha-bêta avec table de positions, recherche des prises en bout de ligne et coups triés. La note d'une
  // position : le matériel et la place des pièces, entre milieu de partie et finale ; quand un camp n'a plus que son roi
  // ou presque, pousser ce roi vers le bord et rapprocher le sien. Un mat proche vaut plus qu'un mat lointain.
  const MAT = 30000, INFINI = 32000, TAILLE = 1 << 18, STOP = { stop: true };
  let tCle = null, tCoup = null, tNote = null, tProf = null, tType = null;
  function chercheur(pos, calme) {
    if (!tCle) { tCle = new Int32Array(TAILLE); tCoup = new Int32Array(TAILLE); tNote = new Int16Array(TAILLE); tProf = new Int8Array(TAILLE); tType = new Uint8Array(TAILLE); }
    tType.fill(0);
    const tueurs = new Int32Array(128), histoire = new Int32Array(2 * 4096); let noeuds = 0, limite = Infinity;
    function evalue() {
      const ph = pos.phase > 24 ? 24 : pos.phase, n = pos.nb; let v = ((pos.mg * ph + pos.eg * (24 - ph)) / 24) | 0;
      if (n[B] > 1) v += 30; if (n[B | 8] > 1) v -= 30;
      if (ph <= 8) {   // finale : le camp qui a nettement plus de matériel chasse le roi adverse vers le bord
        const mat = 100 * (n[P] - n[P | 8]) + 320 * (n[N] - n[N | 8]) + 330 * (n[B] - n[B | 8]) + 500 * (n[R] - n[R | 8]) + 900 * (n[Q] - n[Q | 8]);
        if (mat > 350 || mat < -350) { const fort = mat > 0 ? 0 : 1, a = pos.roi[fort], b = pos.roi[fort ^ 1], d = Math.abs((a >> 3) - (b >> 3)) + Math.abs((a & 7) - (b & 7));
          v += (fort ? -1 : 1) * (10 * CENTRE[b] + 4 * (14 - d)); }
      }
      return (pos.trait ? -v : v) + 10;
    }
    const repetee = () => { const s = pos.pile; for (let j = 2, i = pos.sp - 12; j <= pos.demi && i >= 0; j += 2, i -= 12) if (s[i + 4] === pos.h1 && s[i + 5] === pos.h2) return true; return false; };
    // Tri : le coup de la table, les prises (la plus grosse pièce par la plus petite), les coups qui ont déjà coupé, puis l'habitude.
    function trier(l, premier, ply) {
      const b = pos.b, n = l.length, notes = new Int32Array(n), base = pos.trait * 4096, t1 = tueurs[ply * 2], t2 = tueurs[ply * 2 + 1];
      for (let i = 0; i < n; i++) { const m = l[i], pris = b[(m >>> 6) & 63] & 7;
        notes[i] = m === premier ? 1e9 : pris || ((m >>> 15) & 3) === 1 ? 1e6 + 16 * VAL[pris || P] - VAL[b[m & 63] & 7] : (m >>> 12) & 7 ? 9e5 : m === t1 ? 8e5 : m === t2 ? 7e5 : histoire[base + (m & 4095)]; }
      return notes;
    }
    const suivant = (l, notes, i) => { let k = i; for (let j = i + 1; j < l.length; j++) if (notes[j] > notes[k]) k = j; if (k !== i) { const m = l[i]; l[i] = l[k]; l[k] = m; const v = notes[i]; notes[i] = notes[k]; notes[k] = v; } return l[i]; };
    function prises(a, b, ply) {
      if ((++noeuds & 2047) === 0 && Date.now() > limite) throw STOP;
      const camp = pos.trait, assis = evalue(); if (assis >= b || ply > 60) return assis; if (assis > a) a = assis;
      const l = pos.gen(true), notes = trier(l, 0, 0);
      for (let i = 0; i < l.length; i++) { const m = suivant(l, notes, i);
        pos.jouer(m); if (pos.attaquee(pos.roi[camp], camp ^ 1)) { pos.annuler(m); continue; }
        const v = -prises(-b, -a, ply + 1); pos.annuler(m);
        if (v >= b) return v; if (v > a) a = v; }
      return a;
    }
    function negamax(prof, a, b, ply, nul) {
      if ((++noeuds & 2047) === 0 && Date.now() > limite) throw STOP;
      if (pos.demi >= 100 || repetee() || pos.materielInsuffisant()) return 0;
      const camp = pos.trait, echec = pos.attaquee(pos.roi[camp], camp ^ 1); if (echec && ply < 60) prof++;
      if (prof <= 0) return calme ? prises(a, b, ply) : evalue();
      const k = pos.h1 & (TAILLE - 1); let premier = 0;
      if (tType[k] && tCle[k] === pos.h2) { premier = tCoup[k]; let v = tNote[k]; if (v > MAT - 500) v -= ply; else if (v < 500 - MAT) v += ply;
        if (tProf[k] >= prof && (tType[k] === 1 || (tType[k] === 2 && v >= b) || (tType[k] === 3 && v <= a))) return v; }
      const n = pos.nb, pieces = camp ? n[N | 8] + n[B | 8] + n[R | 8] + n[Q | 8] : n[N] + n[B] + n[R] + n[Q];
      if (nul && calme && !echec && prof >= 3 && pieces && b < MAT - 500 && evalue() >= b) { pos.passer(); const v = -negamax(prof - 3, -b, 1 - b, ply + 1, false); pos.depasser(); if (v >= b) return b; }
      const l = pos.gen(false), notes = trier(l, premier, ply < 64 ? ply : 63); let permis = 0, max = -INFINI, garde = 0; const a0 = a;
      for (let i = 0; i < l.length; i++) { const m = suivant(l, notes, i), tranquille = notes[i] < 9e5;
        pos.jouer(m); if (pos.attaquee(pos.roi[camp], camp ^ 1)) { pos.annuler(m); continue; }
        permis++; let v;
        if (permis === 1) v = -negamax(prof - 1, -b, -a, ply + 1, true);
        else { const moins = calme && permis > 4 && prof >= 3 && tranquille && !echec ? 1 : 0;
          v = -negamax(prof - 1 - moins, -a - 1, -a, ply + 1, true);
          if (v > a && (moins || v < b)) v = -negamax(prof - 1, -b, -a, ply + 1, true); }
        pos.annuler(m);
        if (v > max) { max = v; garde = m; if (v > a) { a = v; if (a >= b) { if (tranquille && ply < 64) { if (tueurs[ply * 2] !== m) { tueurs[ply * 2 + 1] = tueurs[ply * 2]; tueurs[ply * 2] = m; } histoire[camp * 4096 + (m & 4095)] += prof * prof; } break; } } }
      }
      if (!permis) return echec ? ply - MAT : 0;
      tCle[k] = pos.h2; tCoup[k] = garde; tProf[k] = prof; tType[k] = max >= b ? 2 : max <= a0 ? 3 : 1; tNote[k] = max > MAT - 500 ? max + ply : max < 500 - MAT ? max - ply : max;
      return max;
    }
    // Note de chaque coup à une profondeur donnée, le meilleur d'abord. Les notes sont exactes pour les coups à moins de
    // « marge » du meilleur ; les autres sont seulement connus comme moins bons (exact : false).
    function noter(prof, ordre, marge) {
      const r = []; let mieux = -INFINI;
      for (const m of ordre) { const a = Math.max(-INFINI, mieux - marge); pos.jouer(m); const v = -negamax(prof - 1, -INFINI, -a, 1, true); pos.annuler(m); r.push({ m, v, exact: v > a }); if (v > mieux) mieux = v; }
      return r.sort((x, y) => y.v - x.v);
    }
    return { noter, chrono: (ms) => { limite = Date.now() + ms; }, noeuds: () => noeuds };
  }

  // Les 250 niveaux. Du plus faible au plus fort, quatre réglages bougent ensemble, sans jamais reculer :
  // hasard : chance de jouer un coup pris au hasard (55 % au niveau 1, plus rien dès le niveau 112) ;
  // bruit : erreur de jugement, en centièmes de pion, ajoutée à la note de chaque coup (346 au niveau 1, 0 au niveau 200) ;
  // prof : nombre de demi-coups calculés (1 jusqu'au niveau 40, 5 au niveau 200 ; 2,4 = 3 quatre fois sur dix, sinon 2) ;
  // calme : dès le niveau 60, le robot regarde les prises jusqu'au bout au lieu de s'arrêter au milieu d'un échange ;
  // temps : au-delà du niveau 200, il calcule aussi loin que son temps le permet (0,3 s au niveau 201, 2,5 s au niveau 250),
  // et jamais moins loin qu'au niveau 200.
  const NB_ROBOTS = 250;
  function reglages(niveau) {
    const n = Math.min(NB_ROBOTS, Math.max(1, Math.round(Number(niveau)) || 1));
    return { n, hasard: n >= 112 ? 0 : 0.55 * Math.pow(1 - (n - 1) / 111, 2), bruit: n >= 200 ? 0 : 350 * Math.pow(1 - n / 200, 2),
      prof: n <= 40 ? 1 : n >= 200 ? 5 : 1 + 4 * (n - 40) / 160, calme: n >= 60, temps: n <= 200 ? 0 : 250 + (n - 200) * 45 };
  }
  function rejouer(coups) { const pos = new Pos(); if (coups) for (const u of coups.split(" ")) { const m = pos.legaux().find(x => uci(x) === u); if (m === undefined) return null; pos.jouer(m); } return pos; }
  // Le coup du robot (« e2e4 »), null si la partie est finie. o.rnd : hasard de remplacement (tests) ; o.temps : temps
  // de réflexion imposé, en millisecondes.
  function choisir(coups, niveau, o) {
    const e = lire(coups); if (!e || e.fin) return null;
    const rnd = (o && o.rnd) || Math.random, g = reglages(niveau), pos = rejouer(coups), l = pos.legaux();
    if (l.length === 1) return uci(l[0]);
    if (rnd() < g.hasard) return uci(l[Math.floor(rnd() * l.length)]);
    const S = chercheur(pos, g.calme), gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
    // Dans l'ouverture, les robots sans erreur de jugement choisissent parmi les coups presque aussi bons : pas deux parties pareilles.
    const marge = g.bruit ? Math.ceil(3 * g.bruit) + 1 : e.n < 12 ? 14 : 0, prof = Math.floor(g.prof) + (rnd() < g.prof - Math.floor(g.prof) ? 1 : 0);
    let r = l.map(m => ({ m, v: 0, exact: true })), finie = 0;
    S.chrono(o && o.temps ? o.temps : 4000);
    try {
      if (!g.temps && !(o && o.temps)) { for (let p = 1; p <= prof; p++) { r = S.noter(p, r.map(x => x.m), p === prof ? marge : 0); finie = p; if (Math.abs(r[0].v) > MAT - 500) break; } }
      else { const t0 = Date.now(), t = (o && o.temps) || g.temps, mini = o && o.temps ? 1 : 5;   // jamais moins loin qu'au niveau 200, même sur un appareil lent
        for (let p = 1; p <= 40; p++) { r = S.noter(p, r.map(x => x.m), marge); finie = p; const passe = Date.now() - t0;
          if (Math.abs(r[0].v) > MAT - 500 || (p >= mini && passe > t * 0.55)) break; if (p >= mini) S.chrono(t - passe); } }
    } catch (x) { if (x !== STOP) throw x; /* temps écoulé : on garde la dernière recherche complète, « S » ne resservira pas */ }
    if (!finie) return uci(l[Math.floor(rnd() * l.length)]);
    const bons = r.filter(x => x.exact && x.v >= r[0].v - marge);
    if (!g.bruit) return uci(bons[Math.floor(rnd() * bons.length)].m);
    let mieux = null, note = -Infinity; for (const x of bons) { const v = x.v + g.bruit * gauss(); if (v > note) { note = v; mieux = x; } }
    return uci(mieux.m);
  }

  // Dans la tâche de fond : on reçoit une partie et un niveau, on renvoie un coup.
  if (!G.document && typeof G.importScripts === "function") { G.onmessage = (ev) => G.postMessage({ id: ev.data.id, coup: choisir(ev.data.coups, ev.data.niveau) }); return; }

  // ---------- Les 250 robots ----------
  // Dix ligues de 25. Le numéro d'un robot est son niveau (1 à 250). Ce sont des programmes : ils sont toujours annoncés
  // comme tels à l'écran (🤖), et leurs prénoms sont inventés pour la liste.
  const LIGUES = [
    { nom: "Pion", ico: "♟", texte: "Ils découvrent le jeu et laissent souvent leurs pièces en prise." },
    { nom: "Cavalier", ico: "♞", texte: "Ils prennent ce qui traîne, mais ne voient pas plus loin que le coup suivant." },
    { nom: "Fou", ico: "♝", texte: "Ils commencent à calculer, avec encore de grosses étourderies." },
    { nom: "Tour", ico: "♜", texte: "Ils ne donnent plus leurs pièces pour rien." },
    { nom: "Dame", ico: "♛", texte: "Ils voient les petites combinaisons et punissent les oublis." },
    { nom: "Roi", ico: "♚", texte: "Des joueurs de club : solides, et rarement distraits." },
    { nom: "Maître", ico: "🎖️", texte: "Ils calculent plusieurs coups devant et se trompent peu." },
    { nom: "Grand maître", ico: "🏅", texte: "Presque plus d'erreurs : il faut les battre sur le plan de jeu." },
    { nom: "Champion", ico: "🏆", texte: "Ils calculent loin, sans une faute de calcul." },
    { nom: "Légende", ico: "👑", texte: "Les plus forts : ils prennent tout leur temps pour chercher le meilleur coup." }];
  const PRENOMS = ("Lulu Tom Zoé Max Nina Léo Mia Sam Lola Tim Jade Noé Lina Hugo Emma Paul Rose Théo Inès Malo Anna Enzo Lou Axel Maya "
    + "Jules Clara Nolan Sarah Ethan Chloé Liam Manon Yanis Léa Rayan Camille Mathis Julia Noah Alice Louis Eva Adam Lucie Gabin Nora Oscar Margot Eliott "
    + "Arthur Romane Victor Agathe Simon Louise Basile Capucine Martin Juliette Gaspard Apolline Antoine Mathilde Clément Élise Valentin Jeanne Maxime Pauline Baptiste Amandine Quentin Océane Florian "
    + "Karim Yasmine Mehdi Leïla Sofiane Aïcha Bilal Samia Idriss Nadia Malik Farah Ismaël Salma Younes Amira Nassim Lila Rachid Kenza Tarek Soraya Walid Dounia Hakim "
    + "Diego Carmen Pablo Lucia Mateo Elena Rafael Sofia Marco Giulia Luca Chiara Matteo Bianca Dario Paola Enrique Marisol Tiago Luisa Nuno Catarina Emilio Rosa Bruno "
    + "Oliver Emily Harry Grace Jack Ruby Henry Ella George Ivy Alfie Poppy Charlie Daisy Freddie Molly Archie Holly Edward Hazel William Flora James Olive Felix "
    + "Kenji Sakura Hiro Yuki Takeshi Aiko Ren Hana Daichi Mei Jin Suki Akira Emi Kaito Nao Haru Rin Sora Yuna Riku Miko Taro Kimi Shin "
    + "Ivan Olga Dmitri Natasha Sergei Irina Viktor Tatiana Boris Katia Nikolai Svetlana Pavel Anya Mikhail Vera Andrei Larissa Igor Galina Yuri Polina Oleg Daria Vadim "
    + "Amadou Fatou Kofi Aminata Moussa Awa Sékou Mariam Ibrahima Khadija Ousmane Adama Mamadou Binta Cheikh Ndeye Issa Rokia Bakary Assa Demba Coumba Modibo Fanta Samba "
    + "Athéna Odin Merlin Circé Thor Freya Ulysse Pénélope Hercule Artémis Apollon Héra Zeus Gaïa Orion Cassiopée Atlas Séléné Titan Aurore Phénix Sibylle Sphinx Oracle Minerve").split(" ");
  const ROBOTS = PRENOMS.map((nom, i) => ({ n: i + 1, nom, ligue: Math.floor(i / 25) }));
  const robot = (n) => ROBOTS[Math.min(NB_ROBOTS, Math.max(1, Math.round(Number(n)) || 1)) - 1];

  // ---------- Mémoire locale : parties entre amis ouvertes sur cet appareil, partie seul en cours, bilan contre chaque robot ----------
  const cle = (profil) => "quotidien_echecs_" + profil;
  const DELAI_ABANDON = 24 * 3600 * 1000;   // une partie contre un robot laissée plus de 24 heures est abandonnée
  function memoire(profil) {
    let e = null; try { e = JSON.parse(localStorage.getItem(cle(profil))); } catch (x) {}
    if (!e || typeof e !== "object" || Array.isArray(e)) e = {};
    const s = e.solo, etat = s && typeof s === "object" ? lire(s.coups) : null, bots = {};
    // bots[niveau] = [victoires, nulles, défaites]
    if (e.bots && typeof e.bots === "object") for (const k of Object.keys(e.bots)) { const n = Number(k), b = e.bots[k]; if (Number.isInteger(n) && n >= 1 && n <= NB_ROBOTS && Array.isArray(b)) bots[n] = [b[0] | 0, b[1] | 0, b[2] | 0]; }
    const battus = Object.keys(bots).map(Number).filter(n => bots[n][0] > 0);
    return { salons: Array.isArray(e.salons) ? e.salons.filter(x => x && typeof x.code === "string") : [], bots, battus: battus.length, record: battus.length ? Math.max(...battus) : 0,
      // aide : montrer les cases où la pièce choisie peut aller (réglage du joueur, allumé au départ) ; moi : mon camp, 0 si j'ai les blancs.
      aide: e.aide !== false,
      solo: etat && !etat.fin && Number.isInteger(s.niveau) && s.niveau >= 1 && s.niveau <= NB_ROBOTS && (s.moi === 0 || s.moi === 1) && !(s.maj && Date.now() - s.maj > DELAI_ABANDON) ? { coups: s.coups, niveau: s.niveau, moi: s.moi, maj: s.maj || Date.now() } : null };
  }
  const ecrire = (profil, f) => { const e = memoire(profil); f(e); try { localStorage.setItem(cle(profil), JSON.stringify({ salons: e.salons, bots: e.bots, aide: e.aide, solo: e.solo })); } catch (x) {} return memoire(profil); };
  const memoriserSalon = (profil, s) => ecrire(profil, e => { e.salons = [{ code: s.code, titre: s.titre || s.code, tournoi: !!s.tournoi }].concat(e.salons.filter(x => x.code !== s.code)).slice(0, 8); });
  const oublierSalon = (profil, code) => ecrire(profil, e => { e.salons = e.salons.filter(x => x.code !== code); });
  const garderSolo = (profil, solo) => ecrire(profil, e => { e.solo = solo ? Object.assign({}, solo, { maj: Date.now() }) : null; });
  const reglerAide = (profil, oui) => ecrire(profil, e => { e.aide = !!oui; });
  // resultat : "gagne", "perdu" ou "nul".
  const enregistrerPartie = (profil, niveau, resultat) => ecrire(profil, e => { const b = e.bots[niveau] || (e.bots[niveau] = [0, 0, 0]); b[resultat === "gagne" ? 0 : resultat === "nul" ? 1 : 2]++; e.solo = null; });
  // Le prochain robot à défier : le premier jamais battu au-dessus du plus fort déjà battu.
  const prochain = (m) => { for (let n = Math.min(NB_ROBOTS, m.record + 1); n <= NB_ROBOTS; n++) if (!(m.bots[n] && m.bots[n][0])) return n; for (let n = 1; n <= NB_ROBOTS; n++) if (!(m.bots[n] && m.bots[n][0])) return n; return NB_ROBOTS; };

  G.QuotidienEchecs = { DEPART, NB_ROBOTS, LIGUES, ROBOTS, robot, nomCase, numCase, lire, jouable, roiSeul, avantage, choisir, reglages, memoire, memoriserSalon, oublierSalon, garderSolo, reglerAide, enregistrerPartie, prochain,
    // Pour les tests : compter les positions atteintes en « prof » demi-coups, et les coups permis d'une position écrite en FEN.
    perft: (fen, prof) => perft(new Pos(fen), prof), coupsFen: (fen) => new Pos(fen).legaux().map(uci),
    issueFen: (fen) => { const p = new Pos(fen), l = p.legaux(); return !l.length ? (p.enEchec() ? "mat" : "pat") : p.materielInsuffisant() ? "materiel" : p.demi >= 100 ? "cinquante" : null; },
    apresFen: (fen, u) => { const p = new Pos(fen), m = p.legaux().find(x => uci(x) === u); if (m === undefined) return null; p.jouer(m); return p.fen(); } };
})(typeof window !== "undefined" ? window : self);
