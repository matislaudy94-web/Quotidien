// Moteur du jeu « Coup de crayon » : le dessin partagé et ce que l'écran calcule. Aucun affichage du jeu ici (voir jeux/crayon.js).
//
// Deux à huit joueurs. Un joueur dessine un mot, les autres le devinent. Le serveur garde le mot, juge les réponses et
// compte les points (sql/2026-12-26_coup_de_crayon.sql) : ce fichier ne sait rien du mot.
//
// LE DESSIN est une suite numérotée d'opérations, la même pour tous les téléphones et pour le serveur :
//   ["t", couleur, épaisseur, [x, y, x, y…]]  un nouveau trait        ["s", [x, y…]]  la suite du trait en cours
//   ["a"]  annuler (le dernier trait, ou le dernier « tout effacer »)   ["v"]  tout effacer
// Les points sont des entiers sur une feuille de 800 × 600, quelle que soit la taille de l'écran.
// Le dessinateur envoie ses opérations deux fois par seconde par le direct, et en garde une copie sur le serveur toutes les
// 3 secondes. Le numéro dit à celui qui regarde s'il lui en manque : il les redemande alors au serveur.
(function (G) {
  "use strict";
  const MIN = 2, MAX = 8, MAX_ESSAI = 40, TOURS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], LARGEUR = 800, HAUTEUR = 600;
  const NIVEAUX = [{ id: 0, nom: "Tous" }, { id: 1, nom: "Facile" }, { id: 2, nom: "Moyen" }, { id: 3, nom: "Corsé" }];
  const COULEURS = [{ nom: "Noir", c: "#1c1a2e" }, { nom: "Gris", c: "#8a8796" }, { nom: "Marron", c: "#8a5228" }, { nom: "Rouge", c: "#e0342b" }, { nom: "Orange", c: "#ff9416" }, { nom: "Jaune", c: "#ffd21f" }, { nom: "Vert", c: "#2f9e4c" }, { nom: "Bleu", c: "#2f6fe4" }];
  const GOMME = 8, EPAISSEURS = [{ nom: "Fin", e: 6 }, { nom: "Moyen", e: 14 }, { nom: "Épais", e: 34 }];
  const ENVOI_MS = 500, COPIE_MS = 3000, POINTS_OP = 200, OPS_ENVOI = 100, OPS_MAX = 2000, FEUILLE = "#ffffff";

  // ---------- La feuille : les opérations appliquées dans l'ordre, sur un canvas ----------
  const entier = (x, max) => Number.isInteger(x) && x >= 0 && x <= max;
  const pointsOk = (p) => Array.isArray(p) && p.length >= 2 && p.length <= POINTS_OP * 2 && p.length % 2 === 0 && p.every((x, i) => entier(x, i % 2 ? HAUTEUR : LARGEUR));
  // Une opération reçue d'un autre téléphone est vérifiée avant d'être tracée ; mêmes règles que _cr_op_ok côté serveur.
  const opOk = (o) => Array.isArray(o) && ((o.length === 1 && (o[0] === "a" || o[0] === "v")) || (o.length === 2 && o[0] === "s" && pointsOk(o[1])) || (o.length === 4 && o[0] === "t" && entier(o[1], GOMME) && entier(o[2], EPAISSEURS.length - 1) && pointsOk(o[3])));
  function feuille(canvas) {
    const x = canvas.getContext("2d"); let l = [], ech = 1;   // l : les traits { c, e, p }, et null pour un « tout effacer »
    const blanc = () => { x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = FEUILLE; x.fillRect(0, 0, canvas.width, canvas.height); x.setTransform(ech, 0, 0, ech, 0, 0); x.lineCap = x.lineJoin = "round"; };
    // Trace un trait à partir de son point n° « de » : une courbe qui passe par le milieu de chaque segment, donc sans angles.
    function tracer(t, de) {
      const p = t.p, n = p.length / 2; x.strokeStyle = x.fillStyle = t.c === GOMME ? FEUILLE : COULEURS[t.c].c; x.lineWidth = EPAISSEURS[t.e].e;
      if (n === 1) { x.beginPath(); x.arc(p[0], p[1], x.lineWidth / 2, 0, 7); x.fill(); return; }
      const mx = (i) => (p[2 * i] + p[2 * i + 2]) / 2, my = (i) => (p[2 * i + 1] + p[2 * i + 3]) / 2; let i = Math.max(1, de);
      x.beginPath(); if (i === 1) { x.moveTo(p[0], p[1]); x.lineTo(mx(0), my(0)); i = 2; } else x.moveTo(mx(i - 2), my(i - 2));
      for (; i < n; i++) x.quadraticCurveTo(p[2 * i - 2], p[2 * i - 1], mx(i - 1), my(i - 1));
      x.lineTo(p[2 * n - 2], p[2 * n - 1]); x.stroke();
    }
    function tout() { blanc(); l.slice(l.lastIndexOf(null) + 1).forEach(t => tracer(t, 0)); }
    function appliquer(o) {
      if (o[0] === "t") { const t = { c: o[1], e: o[2], p: o[3].slice() }; l.push(t); tracer(t, 0); }
      else if (o[0] === "s") { const t = l[l.length - 1]; if (!t) return; const n = t.p.length / 2; t.p.push(...o[1]); tracer(t, n); }
      else if (o[0] === "a") { if (l.length) { l.pop(); tout(); } }
      else if (l.length && l[l.length - 1]) { l.push(null); tout(); }
      else if (!l.length) l.push(null);
    }
    // La taille réelle suit l'écran (net sur les écrans fins) ; le dessin est retracé.
    function cadrer(px) { const w = Math.max(1, Math.round(px)); if (canvas.width === w) return; canvas.width = w; canvas.height = Math.round(w * HAUTEUR / LARGEUR); ech = w / LARGEUR; tout(); }
    ech = canvas.width / LARGEUR; blanc();
    // Un trait tracé morceau par morceau a des raccords visibles : une fois fini, il est retracé d'un seul geste.
    let brut = false; const lisser = () => { if (brut) { brut = false; tout(); } };
    return { appliquer: (o) => { if (o[0] === "t") lisser(); else if (o[0] === "s") brut = true; appliquer(o); }, lisser, cadrer, vider: () => { l = []; blanc(); }, vide: () => !l.length || l[l.length - 1] === null, annulable: () => l.length > 0 };
  }

  // ---------- Celui qui dessine ----------
  // diffuser({ s, n, o }) : par le direct. copier(n, ops) : au serveur, rend le nombre d'opérations qu'il a (ou null).
  // « s » change à chaque ouverture de la page : après un rechargement, les autres savent qu'il faut repartir de la copie.
  function dessinateur(f, { diffuser, copier, copieMs }) {
    const ops = [], s = Math.random().toString(36).slice(2, 8); let enCours = null, attente = [], envoyes = 0, copies = 0, vol = false, derniereCopie = 0, minuterie = null, fini = false;
    const poser = (o) => { ops.push(o); };
    function verser() { if (!enCours || !attente.length) return; while (attente.length) { const p = attente.splice(0, POINTS_OP * 2); poser(enCours.neuf ? ["t", enCours.c, enCours.e, p] : ["s", p]); enCours.neuf = false; } }
    async function copie(force) {
      if (vol || copies >= ops.length || (!force && Date.now() - derniereCopie < copieMs())) return; vol = true; derniereCopie = Date.now();
      const n = await copier(copies, ops.slice(copies, copies + OPS_ENVOI)).catch(() => null); vol = false; if (n != null) copies = Math.max(copies, Math.min(n, ops.length));
      if (n != null && copies < ops.length && (force || fini)) return copie(true);
    }
    function battre() { verser(); if (envoyes < ops.length) { const o = ops.slice(envoyes, envoyes + OPS_ENVOI); diffuser({ s, n: envoyes, o }); envoyes += o.length; } copie(false); }
    minuterie = setInterval(battre, ENVOI_MS);
    return {
      // Reprise après un rechargement : le dessin vient du serveur, la suite reprend à son numéro.
      reprendre: (l) => { l.forEach(o => { ops.push(o); f.appliquer(o); }); envoyes = copies = ops.length; },
      debut: (x, y, c, e) => { if (fini || ops.length >= OPS_MAX - 50) return false; verser(); enCours = { c, e, neuf: true, x, y }; attente = [x, y]; f.appliquer(["t", c, e, [x, y]]); return true; },
      suite: (x, y) => { if (!enCours) return; const dx = x - enCours.x, dy = y - enCours.y; if (dx * dx + dy * dy < 9) return; enCours.x = x; enCours.y = y; attente.push(x, y); f.appliquer(["s", [x, y]]); },
      fin: () => { verser(); enCours = null; f.lisser(); },
      annuler: () => { if (fini || !f.annulable()) return; verser(); enCours = null; poser(["a"]); f.appliquer(["a"]); },
      vider: () => { if (fini || f.vide()) return; verser(); enCours = null; poser(["v"]); f.appliquer(["v"]); },
      garder: () => { battre(); return copie(true); },   // la page passe derrière : on n'attend pas la prochaine copie
      arreter: () => { if (fini) return; battre(); fini = true; enCours = null; clearInterval(minuterie); return copie(true); },
      nb: () => ops.length, copies: () => copies,
    };
  }

  // ---------- Celui qui regarde ----------
  // demander(n) : les opérations à partir du numéro n, lues sur le serveur (ou null). Le trait reçu par paquets est rejoué
  // au rythme de la main : le dessin avance sans à-coups entre deux paquets.
  function spectateur(f, { demander }) {
    let n = 0, source = null, avance = new Map(), file = [], points = 0, echeance = 0, avant = 0, image = null, vol = false, mort = false, relance = null, tentatives = 0;
    const taille = (o) => o[0] === "s" ? o[1].length / 2 : 1;
    const jouer = (o) => { if (o[0] === "t" && o[3].length > 2) { file.push(["t", o[1], o[2], o[3].slice(0, 2)], ["s", o[3].slice(2)]); points += o[3].length / 2; } else { file.push(o); points += taille(o); } };
    const toutJouer = () => { file.forEach(f.appliquer); file = []; points = 0; };
    function dessiner(t) {
      image = null; if (mort) return; const dt = Math.min(100, t - avant || 16); avant = t; let k = points > 1500 ? points : Math.ceil(points * dt / Math.max(dt, echeance - t));
      while (k > 0 && file.length) { const o = file[0], g = taille(o); if (o[0] === "s" && g > k) { f.appliquer(["s", o[1].slice(0, 2 * k)]); file[0] = ["s", o[1].slice(2 * k)]; points -= k; k = 0; } else { f.appliquer(o); file.shift(); points -= g; k -= g; } }
      if (file.length) image = requestAnimationFrame(dessiner);
    }
    function avancer() { let neuf = false; while (avance.has(n)) { jouer(avance.get(n)); avance.delete(n); n++; neuf = true; } if (!neuf) return; const t = performance.now(); echeance = t + ENVOI_MS * 1.1; if (document.hidden) toutJouer(); else if (!image) { avant = t; image = requestAnimationFrame(dessiner); } }
    const ranger = (de, l) => l.forEach((o, i) => { if (de + i >= n && opOk(o)) avance.set(de + i, o); });
    function vider() { n = 0; avance = new Map(); file = []; points = 0; f.vider(); }
    // Il manque un bout : la copie du serveur le comble. Elle a jusqu'à 3 secondes de retard : on redemande tant qu'il faut.
    async function combler() {
      if (vol || mort) return; vol = true; const m = source, l = await demander(n).catch(() => null); vol = false; if (mort) return; if (m !== source) return combler();
      if (l) { ranger(l.de, l.ops); avancer(); } if (avance.size && tentatives++ < 20) { clearTimeout(relance); relance = setTimeout(combler, 700); } else tentatives = 0;
    }
    return {
      recevoir: (m) => { if (mort || !m || !entier(m.n, OPS_MAX) || !Array.isArray(m.o) || m.o.length > OPS_ENVOI || typeof m.s !== "string") return; if (source !== null && m.s !== source) { source = m.s; vider(); } source = m.s; ranger(m.n, m.o); avancer(); if (avance.size) combler(); },
      // Le serveur annonce son nombre d'opérations. « fin » : le dessin est terminé, sa copie fait foi.
      serveur: (total, fin) => { if (mort) return; if (total > n) combler(); else if (fin && total < n) { vider(); if (total) combler(); } },
      nb: () => n, enRetard: () => points, arreter: () => { mort = true; clearTimeout(relance); if (image) cancelAnimationFrame(image); }, finir: toutJouer,
    };
  }

  // ---------- Mémoire locale : salons ouverts sur cet appareil. Jamais de mot. ----------
  const cleMem = (profil) => "quotidien_crayon_" + profil;
  function memoire(profil) { let e = null; try { e = JSON.parse(localStorage.getItem(cleMem(profil))); } catch (x) {} return { salons: e && Array.isArray(e.salons) ? e.salons.filter(x => x && typeof x.code === "string") : [] }; }
  const ecrire = (profil, f) => { const e = memoire(profil); f(e); try { localStorage.setItem(cleMem(profil), JSON.stringify(e)); } catch (x) {} return e; };
  const memoriserSalon = (profil, s) => ecrire(profil, e => { e.salons = [{ code: s.code, titre: s.titre || s.code }].concat(e.salons.filter(x => x.code !== s.code)).slice(0, 8); });
  const oublierSalon = (profil, code) => ecrire(profil, e => { e.salons = e.salons.filter(x => x.code !== code); });

  G.QuotidienCrayon = { MIN, MAX, MAX_ESSAI, TOURS, NIVEAUX, COULEURS, GOMME, EPAISSEURS, LARGEUR, HAUTEUR, ENVOI_MS, COPIE_MS, OPS_MAX, OPS_ENVOI, opOk, feuille, dessinateur, spectateur, memoire, memoriserSalon, oublierSalon };
})(typeof window !== "undefined" ? window : globalThis);
