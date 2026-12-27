// Mini-jeu « Bataille navale » : moteur (règles, placement, robot à trois niveaux, mémoire locale). Aucune XP, aucun lien
// avec la grille du jour. Les règles sont aussi écrites en SQL pour les parties entre amis (fonctions _bn_*, voir
// sql/2026-12-22_bataille_navale.sql et sql/2026-12-27_regles_navale_szpaki_bataille.sql) ; tests/test_navale_sql.js vérifie que les deux donnent les mêmes résultats.
//
// Règles classiques. Grille de 10 × 10 : colonnes A à J, lignes 1 à 10. Chaque joueur place cinq navires, à l'horizontale
// ou à la verticale : un porte-avions (5 cases), un croiseur (4), deux contre-torpilleurs (3 et 3) et un torpilleur (2).
// Deux navires ne se touchent jamais, même par un coin. Puis on tire case par case : « à l'eau », « touché », ou
// « touché-coulé » quand toutes les cases du navire sont touchées. Celui qui touche TIRE ENCORE ; à l'eau, la main passe
// (demande du fondateur, 27/12/2026). Le premier qui coule toute la flotte adverse gagne. Il n'y a pas de partie nulle.
//
// Une case est numérotée ligne * 10 + colonne (A1 = 0, J1 = 9, A10 = 90) et s'écrit en deux chiffres, colonne puis
// ligne (« 03 » = A4). Un navire s'écrit en trois caractères : la case de sa proue (la plus en haut à gauche) puis son
// sens, « h » ou « v ». Une flotte : les cinq navires à la suite, dans l'ordre de NAVIRES (15 caractères).
// Une partie est une suite de tirs (« tirs », deux chiffres par tir) et de « camps » : un chiffre par tir, 0 ou 1, le camp
// qui a tiré, puis un dernier, le camp qui doit tirer maintenant. Le camp 0 commence ; qui il est se décide ailleurs.
(function (G) {
  const COTE = 10, CASES = COTE * COTE, LETTRES = "ABCDEFGHIJ";
  const NAVIRES = [{ nom: "Porte-avions", t: 5 }, { nom: "Croiseur", t: 4 }, { nom: "Contre-torpilleur", t: 3 }, { nom: "Contre-torpilleur", t: 3 }, { nom: "Torpilleur", t: 2 }];
  const nomCase = (x) => LETTRES[x % COTE] + (Math.floor(x / COTE) + 1), codeCase = (x) => "" + (x % COTE) + Math.floor(x / COTE);
  // Pour chaque case : les cases qui la touchent (coins compris), et celles qui la touchent par un côté.
  const autour = (x, coins) => { const c = x % COTE, l = Math.floor(x / COTE), r = [];
    for (let dl = -1; dl <= 1; dl++) for (let dc = -1; dc <= 1; dc++) { if ((!dl && !dc) || (!coins && dl && dc)) continue; const c2 = c + dc, l2 = l + dl; if (c2 >= 0 && c2 < COTE && l2 >= 0 && l2 < COTE) r.push(l2 * COTE + c2); }
    return r; };
  const VOISINES = Array.from({ length: CASES }, (_, x) => autour(x, true)), COTES = Array.from({ length: CASES }, (_, x) => autour(x, false));

  // ---------- Flotte ----------
  // Les cases d'un navire de t cases, de la proue à la poupe ; null s'il est mal écrit ou sort de la grille.
  function casesNavire(pos, t) {
    if (typeof pos !== "string" || !/^[0-9][0-9][hv]$/.test(pos)) return null;
    const c = Number(pos[0]), l = Number(pos[1]), h = pos[2] === "h"; if ((h ? c : l) + t > COTE) return null;
    return Array.from({ length: t }, (_, k) => (l + (h ? 0 : k)) * COTE + c + (h ? k : 0));
  }
  // Une liste de cinq navires (null : pas encore posé). null si deux navires se chevauchent ou se touchent.
  // grille : pour chaque case, le numéro du navire qui l'occupe, ou -1.
  function lirePlacement(liste) {
    if (!Array.isArray(liste) || liste.length !== NAVIRES.length) return null;
    const grille = Array(CASES).fill(-1), navires = [];
    for (let i = 0; i < NAVIRES.length; i++) {
      if (liste[i] == null) { navires.push(null); continue; }
      const cases = casesNavire(liste[i], NAVIRES[i].t); if (!cases) return null;
      if (cases.some(x => grille[x] !== -1 || VOISINES[x].some(v => grille[v] !== -1))) return null;
      cases.forEach(x => { grille[x] = i; }); navires.push({ i, t: NAVIRES[i].t, pos: liste[i], cases });
    }
    return { grille, navires };
  }
  const decouper = (f) => typeof f === "string" && f.length === 3 * NAVIRES.length ? NAVIRES.map((_, i) => f.substr(3 * i, 3)) : null;
  // Une flotte complète (15 caractères) ; null si elle n'est pas valable.
  const lireFlotte = (f) => lirePlacement(decouper(f));
  // Une flotte tirée au hasard, toujours valable.
  function flotteAleatoire(rnd) {
    rnd = rnd || Math.random;
    for (;;) {
      const l = NAVIRES.map(() => null); let i = 0;
      for (; i < NAVIRES.length; i++) {
        let pose = false;
        for (let essai = 0; essai < 300 && !pose; essai++) {
          const h = rnd() < 0.5, t = NAVIRES[i].t, a = Math.floor(rnd() * (COTE - t + 1)), b = Math.floor(rnd() * COTE);
          l[i] = h ? "" + a + b + "h" : "" + b + a + "v"; pose = !!lirePlacement(l);
        }
        if (!pose) break;
      }
      if (i === NAVIRES.length) return l.join("");
    }
  }

  // ---------- Tirs ----------
  // Qui tire après un tir de ce camp, selon ce qu'il a donné : le même s'il a touché, l'autre s'il est à l'eau.
  const suivant = (camp, res) => res === "e" ? 1 - camp : camp;
  // Un tir chacun, à tour de rôle : la règle d'avant le 27/12/2026, pour les parties commencées sans « camps ».
  const alternance = (tirs) => "01".repeat(tirs.length / 4 + 1).slice(0, tirs.length / 2 + 1);
  // Le camp qui doit tirer.
  const auTour = (camps) => Number(camps[camps.length - 1]);
  // Les cases visées par un camp, dans l'ordre.
  function casesTirs(tirs, camps, camp) { const r = []; for (let k = 0; 2 * k < tirs.length; k++) if (Number(camps[k]) === camp) r.push(Number(tirs[2 * k]) + COTE * Number(tirs[2 * k + 1])); return r; }
  // Ce que donnent des tirs sur une flotte : res, une lettre par tir (e : à l'eau, t : touché, c : touché-coulé) ;
  // coules : les navires coulés, dans l'ordre ({ i, pos }) ; perdu : toute la flotte est coulée. null si un tir est impossible.
  function subir(flotte, cases) {
    const F = lireFlotte(flotte); if (!F || !Array.isArray(cases)) return null;
    const reste = F.navires.map(n => n.t), vus = new Set(), coules = []; let res = "";
    for (const x of cases) {
      if (!Number.isInteger(x) || x < 0 || x >= CASES || vus.has(x) || coules.length === NAVIRES.length) return null; vus.add(x);
      const i = F.grille[x]; if (i < 0) res += "e"; else if (--reste[i]) res += "t"; else { res += "c"; coules.push({ i, pos: F.navires[i].pos }); }
    }
    return { res, coules, perdu: coules.length === NAVIRES.length };
  }
  // Rejoue une partie entière : f0 et f1, les flottes des camps 0 et 1. null si elle est impossible (flotte non valable,
  // case visée deux fois par le même camp, tir après la fin, « camps » mal écrit). cases, res et coules : par camp, ce que SES tirs ont donné.
  function lire(f0, f1, tirs, camps) {
    if (typeof tirs !== "string" || !/^([0-9][0-9])*$/.test(tirs) || typeof camps !== "string" || !/^0[01]*$/.test(camps) || camps.length !== tirs.length / 2 + 1 || !lireFlotte(f0) || !lireFlotte(f1)) return null;
    const n = tirs.length / 2, cases = [casesTirs(tirs, camps, 0), casesTirs(tirs, camps, 1)], s = [subir(f1, cases[0]), subir(f0, cases[1])];
    if (!s[0] || !s[1]) return null;
    // Le tir qui coule le dernier navire est le dernier de la partie.
    const gagnant = s[0].perdu ? 0 : s[1].perdu ? 1 : null; if (gagnant !== null && Number(camps[n - 1]) !== gagnant) return null; if (s[0].perdu && s[1].perdu) return null;
    return { n, camp: auTour(camps), gagnant, cases, res: [s[0].res, s[1].res], coules: [s[0].coules, s[1].coules] };
  }
  // Ce qu'un tireur sait de la grille d'en face. etats, par case : 0 inconnue, 1 à l'eau, 2 touché, 3 coulé,
  // 4 eau certaine (case qui touche un navire coulé : deux navires ne se touchent jamais). restants : les tailles des
  // navires encore à flot.
  function connaissance(cases, res, coules) {
    const etats = Array(CASES).fill(0), pris = new Set();
    cases.forEach((x, k) => { etats[x] = res[k] === "e" ? 1 : 2; });
    (coules || []).forEach(n => { const cs = casesNavire(n.pos, NAVIRES[n.i].t) || []; pris.add(n.i); cs.forEach(x => { etats[x] = 3; }); });
    (coules || []).forEach(n => (casesNavire(n.pos, NAVIRES[n.i].t) || []).forEach(x => VOISINES[x].forEach(v => { if (!etats[v]) etats[v] = 4; })));
    return { etats, restants: NAVIRES.map((n, i) => i).filter(i => !pris.has(i)).map(i => NAVIRES[i].t) };
  }

  // ---------- Robot ----------
  // Il ne voit que ce qu'un joueur verrait (connaissance) : jamais la flotte d'en face.
  // facile : tire au hasard, et une fois sur deux oublie de poursuivre un navire touché. intermediaire : cherche au
  // hasard, achève toujours ce qu'il touche, ne tire jamais autour d'un navire coulé. expert : compte, pour chaque case,
  // de combien de façons un navire encore à flot peut s'y trouver, et vise la plus probable.
  const NIVEAUX = [{ id: "facile", nom: "Facile" }, { id: "intermediaire", nom: "Intermédiaire" }, { id: "expert", nom: "Expert" }];
  // Où poursuivre un navire touché : dans l'alignement de deux touches voisines, sinon autour d'une touche seule.
  function suites(e, libre) {
    const vus = new Set();
    for (let x = 0; x < CASES; x++) {
      if (e[x] !== 2 || vus.has(x)) continue;
      const g = [x]; vus.add(x); for (let k = 0; k < g.length; k++) COTES[g[k]].forEach(v => { if (e[v] === 2 && !vus.has(v)) { vus.add(v); g.push(v); } });
      let l;
      if (g.length === 1) l = COTES[x].filter(libre);
      else { g.sort((a, b) => a - b); const pas = g[1] - g[0], a = g[0] - pas, b = g[g.length - 1] + pas;
        l = [a, b].filter(v => v >= 0 && v < CASES && (pas === COTE || Math.floor(v / COTE) === Math.floor(x / COTE)) && libre(v)); }
      if (l.length) return l;
    }
    return [];
  }
  // Pour chaque case inconnue, le nombre de positions possibles d'un navire restant qui passent par elle. Avec des
  // touches en attente, seules comptent les positions qui les prolongent.
  function densite(k, chasse) {
    const e = k.etats, poids = Array(CASES).fill(0);
    for (const t of k.restants) for (const sens of "hv") for (let l = 0; l < COTE; l++) for (let c = 0; c < COTE; c++) {
      const cs = casesNavire("" + c + l + sens, t); if (!cs) continue;
      let touches = 0, possible = true;
      for (const x of cs) { if (e[x] === 2) touches++; else if (e[x] !== 0) { possible = false; break; } }
      if (!possible || touches === t || (!chasse && !touches)) continue;
      if (cs.some(x => VOISINES[x].some(v => e[v] === 2 && !cs.includes(v)))) continue;   // il longerait un autre navire
      const w = Math.pow(20, touches); cs.forEach(x => { if (e[x] === 0) poids[x] += w; });
    }
    return poids;
  }
  // La case que le robot vise. k : ce qu'il sait (connaissance). null s'il n'y a plus rien à viser.
  function choisir(k, niveau, o) {
    if (!k || !k.restants.length) return null;
    const rnd = (o && o.rnd) || Math.random, un = (l) => l[Math.floor(rnd() * l.length)], e = k.etats, toutes = e.map((_, x) => x);
    const jamais = toutes.filter(x => e[x] === 0 || e[x] === 4), inconnues = toutes.filter(x => e[x] === 0), touche = e.includes(2);
    if (!jamais.length) return null;
    if (niveau === "facile") {
      if (touche && rnd() < 0.5) { const s = suites(e, v => e[v] === 0 || e[v] === 4); if (s.length) return un(s); }
      return un(jamais);
    }
    if (niveau === "intermediaire") {
      const s = touche ? suites(e, v => e[v] === 0) : []; if (s.length) return un(s);
      return un(inconnues.length ? inconnues : jamais);
    }
    let p = densite(k, !touche), max = Math.max.apply(null, p);
    if (!max && touche) { p = densite(k, true); max = Math.max.apply(null, p); }
    if (!max) return un(inconnues.length ? inconnues : jamais);
    // En chasse, plusieurs cases se valent presque : il en change d'une partie à l'autre.
    return un(toutes.filter(x => p[x] >= max * (touche ? 1 : 0.92)));
  }

  // ---------- Mémoire locale : parties entre amis ouvertes sur cet appareil, partie seul en cours, bilans par niveau ----------
  const cle = (profil) => "quotidien_navale_" + profil;
  const DELAI_ABANDON = 24 * 3600 * 1000;   // une partie contre le robot laissée plus de 24 heures est abandonnée
  const estNiveau = (v) => NIVEAUX.some(x => x.id === v);
  function memoire(profil) {
    let e = null; try { e = JSON.parse(localStorage.getItem(cle(profil))); } catch (x) {}
    if (!e || typeof e !== "object" || Array.isArray(e)) e = {};
    const s = e.solo && typeof e.solo === "object" ? e.solo : null, bilans = {};
    // moi : mon camp, 0 si j'ai commencé. flotte : la mienne ; robot : celle du robot. Partie gardée sans « camps » : un tir chacun.
    if (s && typeof s.tirs === "string" && s.camps == null) s.camps = alternance(s.tirs);
    const etat = s && (s.moi === 0 || s.moi === 1) ? lire(s.moi ? s.robot : s.flotte, s.moi ? s.flotte : s.robot, s.tirs, s.camps) : null;
    NIVEAUX.forEach(({ id }) => { const b = (e.bilans && e.bilans[id]) || {}; bilans[id] = { parties: b.parties | 0, victoires: b.victoires | 0 }; });
    return { salons: Array.isArray(e.salons) ? e.salons.filter(x => x && typeof x.code === "string") : [], bilans,
      solo: etat && etat.gagnant === null && estNiveau(s.niveau) && !(s.maj && Date.now() - s.maj > DELAI_ABANDON) ? { flotte: s.flotte, robot: s.robot, tirs: s.tirs, camps: s.camps, niveau: s.niveau, moi: s.moi, maj: s.maj || Date.now() } : null };
  }
  const ecrire = (profil, f) => { const e = memoire(profil); f(e); try { localStorage.setItem(cle(profil), JSON.stringify(e)); } catch (x) {} return e; };
  const memoriserSalon = (profil, s) => ecrire(profil, e => { e.salons = [{ code: s.code, titre: s.titre || s.code }].concat(e.salons.filter(x => x.code !== s.code)).slice(0, 8); });
  const oublierSalon = (profil, code) => ecrire(profil, e => { e.salons = e.salons.filter(x => x.code !== code); });
  const garderSolo = (profil, solo) => ecrire(profil, e => { e.solo = solo ? Object.assign({}, solo, { maj: Date.now() }) : null; });
  // resultat : "gagne" ou "perdu".
  const enregistrerPartie = (profil, niveau, resultat) => ecrire(profil, e => { const b = e.bilans[niveau]; b.parties++; if (resultat === "gagne") b.victoires++; e.solo = null; });

  G.QuotidienNavale = { COTE, CASES, LETTRES, NAVIRES, NIVEAUX, VOISINES, nomCase, codeCase, casesNavire, lirePlacement, lireFlotte, flotteAleatoire, casesTirs, suivant, alternance, auTour, subir, lire, connaissance, choisir,
    memoire, memoriserSalon, oublierSalon, garderSolo, enregistrerPartie };
})(typeof window !== "undefined" ? window : self);
