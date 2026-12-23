// Mini-jeu « Passe-couleur » : moteur (parcours, physique, contacts, mémoire locale). Aucune XP, aucun lien avec la
// grille du jour. Jeu d'adresse : une bille monte d'un bond à chaque toucher et retombe ; elle ne traverse que les
// parties d'obstacle de SA couleur. Une pastille lui donne une autre couleur. Toucher une autre couleur : retour au
// dernier palier franchi (le sol sous la bille), avec la couleur qu'elle avait en le franchissant.
//
// Tout est calculé ici, sans rien dessiner : la page affiche (index.html, section « Passe-couleur ») et les tests
// rejouent les mêmes pas (tests/test_couleur.js, avec un joueur automatique qui prouve que chaque parcours se termine).
// Un parcours est tiré d'une graine : même graine, même parcours, sur tous les téléphones (course entre amis, défi du jour).
// Unités : la piste fait 360 de large, la bille est au milieu (x = 0) et ne bouge que de bas en haut ; 10 unités = 1 mètre.
// Temps : 60 pas par seconde, comptés par « tic ». Les obstacles tournent ou défilent selon le temps écoulé.
//
// Obstacles (tous portent les quatre couleurs, la bille peut toujours passer en attendant son tour) :
//   anneau  « a » : quatre arcs d'un quart de tour, qui tournent. La bille le traverse en bas puis en haut.
//   barre   « b » : une bande de segments de couleur qui défile. Segments plus larges que la piste : un « feu » qui change.
//   moulin  « m » : quatre bras qui tournent autour d'un moyeu placé à côté de la piste et balaient le passage.
// Deux anneaux l'un dans l'autre tournent en sens contraires, l'ordre des couleurs de l'un étant l'inverse de celui de
// l'autre : sur le trajet de la bille ils montrent toujours la même couleur (vérifié par les tests).
(function (G) {
  "use strict";
  const DT = 1 / 60, LARGEUR = 360, RAYON = 11, GRAVITE = 1700, ELAN = 470, CHUTE_MAX = -820, GEL = 36;
  const TAU = Math.PI * 2, QUART = Math.PI / 2;
  const mod = (a, n) => ((a % n) + n) % n, mix = (a, b, d) => a + (b - a) * d;
  // Tirage reproductible (mulberry32).
  function alea(graine) { let a = graine >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  // ---------- Formats ----------
  // longueur : hauteur de la ligne d'arrivée ; d0, d1 : difficulté (0 à 1) en bas et en haut, atteinte à la hauteur
  // « rampe » (sinon à l'arrivée) ; temps : secondes accordées ; cible : secondes pour la deuxième étoile.
  // Les temps viennent du joueur automatique des tests (limite : environ trois fois son temps, cible : environ deux fois).
  const NIVEAUX = [
    { longueur: 1500, d0: 0, d1: .12, temps: 55, cible: 26 }, { longueur: 1830, d0: .06, d1: .20, temps: 60, cible: 31 },
    { longueur: 2160, d0: .12, d1: .28, temps: 65, cible: 34 }, { longueur: 2490, d0: .17, d1: .36, temps: 75, cible: 40 },
    { longueur: 2820, d0: .23, d1: .44, temps: 65, cible: 34 }, { longueur: 3150, d0: .29, d1: .52, temps: 95, cible: 51 },
    { longueur: 3480, d0: .35, d1: .60, temps: 90, cible: 47 }, { longueur: 3810, d0: .41, d1: .68, temps: 135, cible: 76 },
    { longueur: 4140, d0: .46, d1: .76, temps: 105, cible: 56 }, { longueur: 4470, d0: .52, d1: .84, temps: 115, cible: 62 },
    { longueur: 4800, d0: .58, d1: .92, temps: 125, cible: 68 }, { longueur: 5130, d0: .64, d1: 1, temps: 135, cible: 75 },
  ].map((n, i) => Object.assign(n, { id: i + 1, graine: 7001 + i * 97 }));
  // Formats d'une course entre amis (les mêmes nombres sont dans sql/2026-12-23_passe_couleur.sql, fonction _pc_format) et
  // défis express en solo. « Express » : pas d'arrivée à viser, le plus haut au bout du temps gagne.
  const FORMATS = {
    facile: { nom: "Course facile", longueur: 2000, d0: .05, d1: .3, temps: 120 },
    moyen: { nom: "Course moyenne", longueur: 2600, d0: .3, d1: .6, temps: 150 },
    difficile: { nom: "Course difficile", longueur: 3200, d0: .55, d1: .95, temps: 180 },
    express30: { nom: "Express 30 s", longueur: 9000, d0: .12, d1: .9, rampe: 3000, temps: 30, express: true },
    express60: { nom: "Express 60 s", longueur: 18000, d0: .12, d1: 1, rampe: 5000, temps: 60, express: true },
    survie: { nom: "Sans filet", longueur: 30000, d0: .08, d1: 1, rampe: 5000, temps: 0, express: true, survie: true },
  };
  Object.keys(FORMATS).forEach(id => { FORMATS[id].id = id; });
  const metres = (y) => Math.max(0, Math.floor(y / 10));
  // La graine du parcours du jour d'un défi express : la même pour tout le monde ce jour-là.
  function graineDuJour(jour, id) { let h = 2166136261; for (const c of String(jour) + "|" + id) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

  // ---------- Parcours ----------
  // Un groupe d'obstacles posé à partir de la hauteur « bas » ; d : difficulté. Il occupe la piste de bas à haut.
  function groupe(r, d, bas) {
    const sens = () => r() < .5 ? -1 : 1, c0 = () => Math.floor(r() * 4), types = [["anneau", 4], ["barre", 3], ["feu", d < .7 ? 1.5 : .5]];
    if (d >= .15) types.push(["moulin", 2]); if (d >= .3) types.push(["double", 2]); if (d >= .45) types.push(["deux", 2]);
    let t = r() * types.reduce((s, x) => s + x[1], 0), type = types[0][0];
    for (const x of types) { if (t < x[1]) { type = x[0]; break; } t -= x[1]; }
    const anneau = (R, w, ph, c, m) => ({ t: "a", cy: bas + R + 8, R, e: 16, w, ph, c0: c, m: !!m });
    const barre = (cy, L, v) => ({ t: "b", cy, e: 18, L, v, ph: r() * L * 4, c0: c0() });
    let parts;
    if (type === "anneau") { const R = Math.round(mix(104, 80, d) + r() * 8); parts = [anneau(R, sens() * mix(1.1, 2.3, d) * (.85 + .3 * r()), r() * TAU, c0())]; }
    else if (type === "deux") {   // deux anneaux l'un dans l'autre : voir en tête de fichier
      const w = sens() * mix(1, 1.8, d), ph = r() * TAU, c = c0(), dehors = anneau(114, w, ph, c), dedans = anneau(84, -w, Math.PI - ph, mod(c - 1, 4), true);
      dedans.cy = dehors.cy; parts = [dehors, dedans];
    }
    else if (type === "barre") parts = [barre(bas + 9, Math.round(mix(130, 84, d) * (.9 + .2 * r())), sens() * mix(80, 190, d))];
    else if (type === "feu") parts = [barre(bas + 9, 400, sens() * mix(330, 560, d))];
    else if (type === "double") { const L = Math.round(mix(125, 90, d)), s = sens(), v = mix(80, 170, d); parts = [barre(bas + 9, L, s * v), barre(bas + 159, L, -s * v)]; }
    else parts = [{ t: "m", cx: sens() * 62, cy: bas + 80, A: 100, e: 14, w: sens() * mix(1, 2, d), ph: r() * TAU, c0: c0() }];
    const haut = Math.max.apply(null, parts.map(o => o.t === "a" ? o.cy + o.R + 8 : o.t === "b" ? o.cy + 9 : o.cy + 80));
    return { type, bas, haut, parts };
  }
  // Le parcours d'une graine et d'un format : groupes d'obstacles, pastilles (« vers » : la couleur donnée), paliers
  // (tous les trois obstacles ; le premier est le sol du départ), couleur de départ et hauteur de l'arrivée.
  function parcours(graine, spec) {
    const r = alea(graine), groupes = [], changeurs = [], paliers = [{ y: 0 }], depart = Math.floor(r() * 4);
    let c = depart, bas = 220;
    for (;;) {
      const d = Math.min(1, mix(spec.d0, spec.d1, Math.min(1, bas / (spec.rampe || spec.longueur)))), g = groupe(r, d, bas);
      if (g.haut + 140 > spec.longueur) break;
      groupes.push(g);
      let suite = g.haut + 80;
      if (groupes.length % 3 === 0) { paliers.push({ y: g.haut + 60 }); suite = g.haut + 120; }
      if (r() < .75) { c = (c + 1 + Math.floor(r() * 3)) % 4; changeurs.push({ y: suite, vers: c }); }
      bas = suite + 80 + Math.round((1 - d) * 40);
    }
    return { graine, depart, groupes, changeurs, paliers, arrivee: spec.longueur };
  }

  // ---------- Contacts ----------
  // La couleur de l'arc d'un anneau à un angle donné, et celle d'une barre à une abscisse donnée, au temps t (secondes).
  const coulArc = (o, ang, t) => mod(o.c0 + (o.m ? -1 : 1) * Math.floor(mod(ang - o.ph - o.w * t, TAU) / QUART), 4);
  const coulBarre = (o, x, t) => mod(o.c0 + Math.floor((x - o.ph - o.v * t) / o.L), 4);
  // Les couleurs que la bille (au milieu de la piste, à la hauteur y) touche sur un obstacle : un bit par couleur, 0 si
  // elle ne le touche pas. La bille est comptée un peu plus petite qu'elle n'est dessinée : un frôlement ne coûte rien.
  function contact(o, y, t) {
    let m = 0;
    if (o.t === "a") {
      if (Math.abs(Math.abs(y - o.cy) - o.R) >= o.e / 2 + RAYON * .85) return 0;
      const ang = y >= o.cy ? QUART : 3 * QUART, da = RAYON * .5 / o.R; m = 1 << coulArc(o, ang - da, t) | 1 << coulArc(o, ang + da, t);
    } else if (o.t === "b") {
      if (Math.abs(y - o.cy) >= o.e / 2 + RAYON * .85) return 0;
      m = 1 << coulBarre(o, -RAYON * .5, t) | 1 << coulBarre(o, RAYON * .5, t);
    } else {
      const px = -o.cx, py = y - o.cy, lim = o.e / 2 + RAYON * .8;
      if (px * px + py * py > (o.A + lim) * (o.A + lim)) return 0;
      for (let k = 0; k < 4; k++) {
        const a = o.ph + o.w * t + k * QUART, ux = Math.cos(a), uy = Math.sin(a), s = Math.max(0, Math.min(o.A, px * ux + py * uy)), dx = px - s * ux, dy = py - s * uy;
        if (dx * dx + dy * dy < lim * lim) m |= 1 << mod(o.c0 + k, 4);
      }
    }
    return m;
  }

  // ---------- Partie ----------
  // sol : hauteur du dernier palier franchi ; pCouleur, pCh : couleur et pastilles prises en le franchissant ; haut : le
  // plus haut atteint ; gel : pas restants avant de repartir du palier après un choc.
  const nouvelEtat = (P) => ({ tic: 0, y: RAYON, vy: 0, couleur: P.depart, sol: 0, palier: 0, iCh: 0, ig: 0, haut: RAYON, chutes: 0, gel: 0, fini: false, pCouleur: P.depart, pCh: 0 });
  // Un pas de 1/60 s. saut : le joueur vient de toucher l'écran. Rend ce qui s'est passé : "saut", "couleur", "palier",
  // "choc", "retour" (la bille repart du palier), "arrivee", ou null.
  function pas(P, E, saut) {
    if (E.fini) return null;
    E.tic++;
    if (E.gel > 0) { if (--E.gel > 0) return null; E.y = E.sol + RAYON; E.vy = 0; E.couleur = E.pCouleur; E.iCh = E.pCh; return "retour"; }
    let ev = null;
    if (saut) { E.vy = ELAN; ev = "saut"; }
    if (E.vy > 0 || E.y > E.sol + RAYON) {
      E.vy = Math.max(CHUTE_MAX, E.vy - GRAVITE * DT); E.y += E.vy * DT;
      if (E.y <= E.sol + RAYON) { E.y = E.sol + RAYON; E.vy = 0; }
    }
    if (E.y > E.haut) E.haut = E.y;
    const ch = P.changeurs[E.iCh];
    if (ch && Math.abs(ch.y - E.y) < RAYON + 10) { E.couleur = ch.vers; E.iCh++; ev = "couleur"; }
    const pl = P.paliers[E.palier + 1];
    if (pl && E.y - RAYON >= pl.y) { E.palier++; E.sol = pl.y; E.pCouleur = E.couleur; E.pCh = E.iCh; ev = "palier"; }
    if (E.y >= P.arrivee) { E.fini = true; return "arrivee"; }
    const t = E.tic * DT, g = P.groupes; let i = E.ig;
    while (i > 0 && g[i - 1].haut >= E.y - RAYON) i--;
    while (i < g.length && g[i].haut < E.y - RAYON) i++;
    E.ig = i;
    for (; i < g.length && g[i].bas <= E.y + RAYON; i++)
      for (const o of g[i].parts) if (contact(o, E.y, t) & ~(1 << E.couleur)) { E.chutes++; E.gel = GEL; E.vy = 0; return "choc"; }
    return ev;
  }
  // Étoiles d'un niveau terminé : une pour l'arrivée, deux sous le temps cible, trois sous le temps cible sans aucun choc.
  const etoiles = (niveau, secondes, chutes) => secondes > niveau.cible ? 1 : chutes ? 2 : 3;

  // ---------- Mémoire de l'appareil ----------
  const cle = (profil) => "quotidien_couleur_" + (profil || "moi");
  function memoire(profil) {
    let e = null; try { e = JSON.parse(localStorage.getItem(cle(profil))); } catch (x) {}
    if (!e || typeof e !== "object") e = {};
    const niveaux = {}, defis = {};
    NIVEAUX.forEach(({ id }) => { const n = e.niveaux && e.niveaux[id]; if (n && n.etoiles > 0) niveaux[id] = { etoiles: Math.min(3, n.etoiles | 0), temps: Number(n.temps) || 0 }; });
    ["express30", "express60", "survie"].forEach(id => { const x = (e.defis && e.defis[id]) || {}; defis[id] = { record: x.record | 0, jour: typeof x.jour === "string" ? x.jour : "", duJour: x.duJour | 0, essais: x.essais | 0 }; });
    return { niveaux, defis, salons: (Array.isArray(e.salons) ? e.salons : []).filter(s => s && typeof s.code === "string").slice(0, 8) };
  }
  const ecrire = (profil, f) => { const e = memoire(profil); f(e); try { localStorage.setItem(cle(profil), JSON.stringify(e)); } catch (x) {} return e; };
  // Le niveau le plus haut ouvert : le premier pas encore terminé.
  const niveauOuvert = (e) => { let n = 1; while (n < NIVEAUX.length && e.niveaux[n]) n++; return n; };
  // Un niveau terminé : on garde le meilleur nombre d'étoiles et le meilleur temps. Rend { record } (meilleur temps battu).
  function noterNiveau(profil, id, nb, secondes) {
    let record = false;
    ecrire(profil, e => { const a = e.niveaux[id]; record = !a || secondes < a.temps; e.niveaux[id] = { etoiles: Math.max(nb, a ? a.etoiles : 0), temps: a && !record ? a.temps : Math.round(secondes * 10) / 10 }; });
    return { record };
  }
  // Un défi express terminé : meilleur score de toujours, et meilleur score du jour. Rend { record, recordDuJour }.
  function noterDefi(profil, id, score, jour) {
    const res = { record: false, recordDuJour: false };
    ecrire(profil, e => { const x = e.defis[id]; if (x.jour !== jour) { x.jour = jour; x.duJour = 0; x.essais = 0; } x.essais++; if (score > x.duJour) { x.duJour = score; res.recordDuJour = true; } if (score > x.record) { x.record = score; res.record = true; } });
    return res;
  }
  const memoriserSalon = (profil, s) => ecrire(profil, e => { e.salons = [{ code: s.code, titre: s.titre || s.code }].concat(e.salons.filter(x => x.code !== s.code)).slice(0, 8); });
  const oublierSalon = (profil, code) => ecrire(profil, e => { e.salons = e.salons.filter(x => x.code !== code); });

  G.QuotidienCouleur = { DT, LARGEUR, RAYON, ELAN, GEL, TAU, QUART, NIVEAUX, FORMATS, metres, graineDuJour, parcours, nouvelEtat, pas, contact, coulArc, coulBarre, etoiles,
    memoire, niveauOuvert, noterNiveau, noterDefi, memoriserSalon, oublierSalon };
})(typeof window !== "undefined" ? window : globalThis);
