// Planisphère : une carte sans noms, dessinée sur un canvas, qu'on déplace, qu'on agrandit et sur laquelle on pose un point.
// Sert au jeu « Où ça ? ». Aucun service de carte : les fonds sont dans planispheres/ (Natural Earth, domaine public).
//   const c = QuotidienPlanisphere.creer(element, fond, { auChoix(point) });   point : { lon, lat }
// Gestes : un doigt déplace ; deux doigts agrandissent ; toucher pose le point ; toucher deux fois agrandit ; garder le
// doigt appuyé, ou tirer le point, ouvre une loupe au-dessus du doigt pour viser juste. Zoomer ne change jamais le point posé.
(function (G) {
  "use strict";
  const ADRESSE = typeof document !== "undefined" && document.currentScript ? document.currentScript.src : "";
  const ALPHA = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_", VAL = {}; [...ALPHA].forEach((c, i) => { VAL[c] = i; });
  // La mer s'éclaircit vers la côte ; la terre est une pièce découpée, avec son liseré et sa tranche. Les pays ont cinq couleurs douces.
  const COULEURS = { mer: "#55b3ec", large: "#6cc1f2", bord: "#8fd3f8", grille: "rgba(255, 255, 255, .17)", tranche: "#2a69a8", lisere: "#fffaf0", terre: "#fff3d6", voisin: "#d9d3ea", frontiere: "#ffffff", limite: "rgba(74, 52, 120, .5)", eau: "#6cc1f2", fleuve: "#58afe6", encre: "#22184f" };
  const TEINTES = ["#ffe39a", "#ffc3a0", "#f7b7cb", "#cdbdf3", "#fff1d2"];
  const ZOOM = { monde: 22, europe: 14, france: 10 }, PAS = { monde: 30, europe: 10, france: 5 }, TERRE_KM = 6371;
  const rad = Math.PI / 180, borner = (x, a, b) => Math.max(a, Math.min(b, x));
  // Distance à vol d'oiseau, en km. Même calcul que le serveur.
  function distance(a, b) { const p = a.lat * rad, q = b.lat * rad, h = Math.sin((q - p) / 2) ** 2 + Math.cos(p) * Math.cos(q) * Math.sin((b.lon - a.lon) * rad / 2) ** 2; return 2 * TERRE_KM * Math.asin(Math.min(1, Math.sqrt(h))); }

  // Un fond prêt à dessiner : les points et la boîte de chaque morceau, pour ne dessiner que ce qui se voit, et pas plus fin que l'écran.
  function preparer(f) {
    if (f.pret) return f.pret;
    const lire = (s, ferme, teinte) => {
      const pts = []; let i = 0, x = f.origine[0], y = f.origine[1]; const b = [1e9, 1e9, -1e9, -1e9];
      const entier = () => { let v = 0, m = 1, c; do { c = VAL[s[i++]]; v += (c & 31) * m; m *= 32; } while (c & 32); return v % 2 ? -(v + 1) / 2 : v / 2; };
      while (i < s.length) { x += entier(); y += entier(); pts.push(x, y); if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y; }
      return { pts, b, ferme, teinte, traces: {} };
    };
    const l = (k, ferme, t) => f[k].map((s, i) => lire(s, ferme, t && t[i] !== "-" ? Number(t[i]) : -1));
    const q = { terre: l("terre", true, f.teintes), pays: l("pays", true, f.teintes_pays), cote: l("cote_lignes"), frontieres: l("frontieres"), lacs: l("lacs", true), fleuves: l("fleuves") };
    for (const k of ["terre", "cote"]) for (let i = 1; i <= (f.ilots || 0); i++) q[k][q[k].length - i].ilot = true;   // une île isolée se voit toujours, même minuscule
    return f.pret = q;
  }
  // Le tracé d'un morceau, sans les points plus serrés que « ecart » (arrondi à une puissance de deux, pour en garder peu).
  function trace(m, ecart) {
    const e = ecart < 2 || m.ilot ? 0 : 2 ** Math.floor(Math.log2(ecart)); if (m.traces[e]) return m.traces[e];
    const p = new Path2D(), q = m.pts, n = q.length; let x = q[0], y = q[1], c = 1; p.moveTo(x, y);
    for (let i = 2; i < n; i += 2) { const a = q[i] - x, b = q[i + 1] - y; if (a * a + b * b < e * e && i < n - 2) continue; x = q[i]; y = q[i + 1]; p.lineTo(x, y); c++; } if (m.ferme) p.closePath();
    return m.traces[e] = { p, n: c };
  }

  // La forme d'un pays (planispheres/pays.json) : un tracé, sa boîte et ses points, en unités de ce fichier.
  function forme(f, code) {
    const p = new Path2D(), pts = [], morceaux = [];
    for (const s of f.formes[code] || []) { let i = 0, x = 0, y = 0, n = 0, aire = 0; const c = [1e9, 1e9, -1e9, -1e9], entier = () => { let v = 0, m = 1, k; do { k = VAL[s[i++]]; v += (k & 31) * m; m *= 32; } while (k & 32); return v % 2 ? -(v + 1) / 2 : v / 2; };
      while (i < s.length) { const ax = x, ay = y; x += entier(); y += entier(); if (n++) { p.lineTo(x, y); aire += ax * y - x * ay; } else p.moveTo(x, y); pts.push([x, y]); if (x < c[0]) c[0] = x; if (y < c[1]) c[1] = y; if (x > c[2]) c[2] = x; if (y > c[3]) c[3] = y; } p.closePath();
      const [dx, dy] = pts[pts.length - n]; morceaux.push([Math.abs(aire + x * dy - dx * y), c]); }
    if (!pts.length) return null;
    // b : la boîte des grands morceaux seulement (les deux îles de la Nouvelle-Zélande, mais pas la Guyane pour la France).
    const seuil = .15 * Math.max(...morceaux.map(m => m[0])), grands = morceaux.filter(m => m[0] >= seuil).map(m => m[1]), b = [0, 1, 2, 3].map(k => (k < 2 ? Math.min : Math.max)(...grands.map(c => c[k])));
    return { p, pts, b, cote: f.cote };
  }

  const hauteur = (lat, C) => (0.5 - Math.log(Math.tan(Math.PI / 4 + borner(lat, -85, 85) * rad / 2)) / (2 * Math.PI)) * C;
  // Le fond, tel que vu depuis v, dans un cadre de l × h, un morceau après l'autre.
  function* peindre(g, fond, zMin, v, l, h) {
    const tr = preparer(fond), C = fond.cote;
    const X = v.x - l / v.z / 2, Y = v.y - h / v.z / 2, B = [X, Y, X + l / v.z, Y + h / v.z], t = (n) => n / v.z, zoom = borner(v.z / zMin, 1, 8), M = t(12), vu = (b) => b[2] >= B[0] - M && b[0] <= B[2] + M && b[3] >= B[1] - M && b[1] <= B[3] + M;
    const visibles = (k, taille) => tr[k].filter(m => vu(m.b) && (m.ilot || m.b[2] - m.b[0] > t(taille) || m.b[3] - m.b[1] > t(taille))), terre = visibles("terre", .7), cote = visibles("cote", .7);
    g.save(); g.fillStyle = COULEURS.mer; g.fillRect(0, 0, l, h); g.scale(v.z, v.z); g.translate(-X, -Y); g.lineJoin = g.lineCap = "round"; yield 1;
    const trait = function* (morceaux, couleur, largeur, finesse) { g.strokeStyle = couleur; g.lineWidth = t(largeur); for (const m of morceaux) { const q = trace(m, t(finesse)); g.stroke(q.p); yield q.n * (largeur > 5 ? 3 : 1); } }, plein = function* (morceaux, couleur) { for (const m of morceaux) { const c = typeof couleur === "string" ? couleur : couleur(m); if (!c) continue; g.fillStyle = c; const q = trace(m, t(.4)); g.fill(q.p); yield q.n; } };
    // Les hauts-fonds, puis les méridiens et les parallèles, sous la terre.
    const large = 9 + zoom * 1.6; yield* trait(cote, COULEURS.large, large * 2, 3); yield* trait(cote, COULEURS.bord, large * .9, 1.6);
    { const pas = PAS[fond.nom] || 30; g.strokeStyle = COULEURS.grille; g.lineWidth = t(1); g.beginPath(); for (let a = -180; a <= 180; a += pas) { const x = (a + 180) / 360 * C; if (x > B[0] && x < B[2]) { g.moveTo(x, B[1]); g.lineTo(x, B[3]); } } for (let a = -90 + pas; a < 85; a += pas) { const y = hauteur(a, C); if (y > B[1] && y < B[3]) { g.moveTo(B[0], y); g.lineTo(B[2], y); } } g.stroke(); yield 1; }
    const ep = 1.6 + zoom * .35, lis = 1.5 + zoom * .22; g.translate(0, t(ep)); yield* plein(terre, COULEURS.tranche); yield* trait(cote, COULEURS.tranche, lis, .5); g.translate(0, -t(ep)); yield* trait(cote, COULEURS.lisere, lis, .5);
    const france = fond.nom === "france"; yield* plein(terre, m => france ? COULEURS.voisin : TEINTES[m.teinte] || COULEURS.terre); yield* plein(visibles("pays", .7), m => france ? COULEURS.terre : TEINTES[m.teinte]);
    yield* plein(visibles("lacs", 1), COULEURS.eau); yield* trait(visibles("fleuves", 1), COULEURS.fleuve, .9 + zoom * .18, .5);
    const front = visibles("frontieres", .7); yield* trait(front, COULEURS.frontiere, 1.5 + zoom * .16, .5); yield* trait(front, COULEURS.limite, .5 + zoom * .06, .5); g.restore();
  }

  function creer(boite, fond, options) {
    const o = options || {}, C = fond.cote, [x0, y0, x1, y1] = fond.cadre, calme = G.matchMedia && G.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const versX = (lon) => (lon + 180) / 360 * C, versY = (lat) => hauteur(lat, C);
    const versLon = (x) => x / C * 360 - 180, versLat = (y) => (2 * Math.atan(Math.exp((0.5 - y / C) * 2 * Math.PI)) - Math.PI / 2) / rad;
    const cv = document.createElement("canvas"), g = cv.getContext("2d"); cv.className = "pl-carte"; cv.style.cssText = "display:block;width:100%;height:100%;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;outline-offset:-3px"; cv.tabIndex = 0; cv.setAttribute("role", "application"); cv.setAttribute("aria-label", o.titre || "Carte : touche pour poser ton point");
    boite.appendChild(cv);
    let L = 0, H = 0, dpr = 1, vue = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: 0 }, zMin = 1, moi = null, voisins = [], bloque = false, loupe = null, reponse = null, demande = 0, elan = null, vol = null, cible = null, fini = false;

    const limites = () => { zMin = Math.min(L / (x1 - x0), H / (y1 - y0)); }, zMax = () => zMin * (ZOOM[fond.nom] || 12);
    const tenir = (v) => { const l = L / v.z / 2, h = H / v.z / 2, m = (a, b, c, d) => b - a <= 2 * d ? (a + b) / 2 : borner(c, a + d, b - d); v.x = m(x0, x1, v.x, l); v.y = m(y0, y1, v.y, h); return v; }, cadrer = (v) => { v.z = borner(v.z, zMin, zMax()); return tenir(v); };
    // La vue au zoom z qui laisse sous (px, py) le lieu p de la carte.
    const autour = (z, px, py, p) => ({ z, x: p.x - (px - L / 2) / z, y: p.y - (py - H / 2) / z });
    const ecran = (p) => [(p.x - vue.x) * vue.z + L / 2, (p.y - vue.y) * vue.z + H / 2], carte = (px, py) => ({ x: (px - L / 2) / vue.z + vue.x, y: (py - H / 2) / vue.z + vue.y });
    function mesurer() {
      const r = boite.getBoundingClientRect(), l = Math.round(r.width), h = Math.round(r.height); if (!l || !h || (l === L && h === H)) return; const plein = !L || vue.z <= zMin * 1.001; if (L) vue.y += (h - H) / 2 / vue.z; L = l; H = h; dpr = Math.min(3, G.devicePixelRatio || 1);
      cv.width = Math.round(L * dpr); cv.height = Math.round(H * dpr); limites(); if (plein) vue.z = zMin; cadrer(vue); arreter(); if (!detail.a) { lancer(detail, vue, L, H); detail.b.nette = true; avancer(detail, 1e9, 1e9); } dessiner();
    }
    const redessiner = () => { if (!demande && !fini) demande = requestAnimationFrame(() => { demande = 0; dessiner(); }); };

    // Le fond n'est jamais dessiné pendant qu'on attend l'image. Trois couches sont gardées : l'ensemble de la carte, un peu flou de
    // près ; la vue, nette et plus large que l'écran ; la loupe. Un geste ne fait que les déplacer et les étirer. Quand la vue
    // a trop changé, une autre est préparée ailleurs, puis prend la place de l'ancienne : par un ouvrier (ce même fichier, dans un
    // Worker), qui ne retarde pas le doigt ; ou, sur un téléphone trop ancien, ici, un peu à chaque image et une fois la carte posée.
    const couche = (marge) => ({ marge, a: null, b: null, suite: null }), ensemble = couche(1), detail = couche(1.6), fine = couche(1.8); let vueAvant = "", tBouge = 0, repos = 0;
    function lancer(k, v, l, h, d) {
      d = d || dpr; const m = k.b || (k.b = { cv: document.createElement("canvas") }); m.v = { x: v.x, y: v.y, z: v.z }; m.l = l + 2 * Math.ceil(l * (k.marge - 1) / 2); m.h = h + 2 * Math.ceil(h * (k.marge - 1) / 2);
      const a = Math.round(m.l * d), b = Math.round(m.h * d); if (m.cv.width !== a || m.cv.height !== b) { m.cv.width = a; m.cv.height = b; } m.g = m.g || m.cv.getContext("2d", { alpha: false }); m.g.setTransform(a / m.l, 0, 0, b / m.h, 0, 0); k.suite = peindre(m.g, fond, zMin, m.v, m.l, m.h);
    }
    let ouvrier = null;
    const sansOuvrier = () => { if (!ouvrier) return; clearTimeout(ouvrier.garde); ouvrier.terminate(); ouvrier = null; for (const k of [ensemble, detail, fine]) if (k.suite === "ailleurs") k.suite = null; redessiner(); };
    if (G.Worker && G.OffscreenCanvas && ADRESSE && !o.sansOuvrier) try {
      ouvrier = new Worker(ADRESSE); ouvrier.onerror = ouvrier.onmessageerror = sansOuvrier; ouvrier.postMessage({ fond: { ...fond, pret: null } });
      ouvrier.onmessage = (e) => { const d = e.data; if (!d.img) return sansOuvrier(); if (fini) return d.img.close(); clearTimeout(ouvrier.garde); const k = [ensemble, detail, fine][d.k]; const m = k.b || { cv: document.createElement("canvas") }, I = d.img; if (m.cv.width !== I.width || m.cv.height !== I.height) { m.cv.width = I.width; m.cv.height = I.height; } m.g = m.g || m.cv.getContext("2d", { alpha: false }); m.g.setTransform(1, 0, 0, 1, 0, 0); m.g.drawImage(I, 0, 0); I.close();   // recopiée une fois : l'image venue de l'ouvrier est lente à redessiner
        k.b = k.a; k.a = Object.assign(m, { v: d.v, l: d.l, h: d.h, nette: d.nette }); k.suite = null; redessiner(); };
    } catch (e) { ouvrier = null; }
    function preparerCouche(k, v, l, h, d, nette) {
      if (!ouvrier) { lancer(k, v, l, h, d); k.b.nette = nette; return; }
      k.suite = "ailleurs"; ouvrier.postMessage({ k: [ensemble, detail, fine].indexOf(k), v: { x: v.x, y: v.y, z: v.z }, l: l + 2 * Math.ceil(l * (k.marge - 1) / 2), h: h + 2 * Math.ceil(h * (k.marge - 1) / 2), d: d || dpr, zMin, nette }); clearTimeout(ouvrier.garde); ouvrier.garde = setTimeout(sansOuvrier, 6000);
    }
    // Avance le dessin caché pendant « ms » au plus, ou « points » points. Rend vrai quand il est fini et montré.
    function avancer(k, ms, points) {
      const fin = performance.now() + ms; let n = 0, t = 0;
      for (;;) { const r = k.suite.next(); if (r.done) { const m = k.a; k.a = k.b; k.b = m; k.suite = null; return true; } n += r.value; t += r.value; if (n > points) return false; if (t > 500) { t = 0; if (performance.now() > fin) return false; } }
    }
    const couvre = (m, v, l, h, plus) => { const e = v.z / m.v.z; return Math.abs(v.x - m.v.x) * m.v.z + l * plus / e / 2 <= m.l / 2 + 1 && Math.abs(v.y - m.v.y) * m.v.z + h * plus / e / 2 <= m.h / 2 + 1; };
    function coller(m, v, l, h) {
      const z = v.z / m.v.z; let X = l / 2 - m.l * z / 2 + (m.v.x - v.x) * v.z, Y = h / 2 - m.h * z / 2 + (m.v.y - v.y) * v.z; if (z === 1) { X = Math.round(X * dpr) / dpr; Y = Math.round(Y * dpr) / dpr; }
      const a = Math.max(0, -X), b = Math.max(0, -Y), c = Math.min(m.l * z, l - X), d = Math.min(m.h * z, h - Y), s = m.cv.width / m.l / z, t = m.cv.height / m.h / z; if (c - a > .01 && d - b > .01) g.drawImage(m.cv, a * s, b * t, (c - a) * s, (d - b) * t, X + a, Y + b, c - a, d - b);
    }
    function poserFond(v, l, h, couches) { g.fillStyle = COULEURS.mer; g.fillRect(0, 0, l, h); for (const k of couches) if (k.a) coller(k.a, v, l, h); }
    // Prépare la suite, juste après avoir montré l'image.
    function entretenir() {
      const t = performance.now(), cle = vue.x + " " + vue.y + " " + vue.z, bouge = cle !== vueAvant; if (bouge) { vueAvant = cle; tBouge = t; } const calmee = t - tBouge > 90, ms = calmee ? 11 : 4, points = calmee ? 40000 : 9000;
      const vl = loupe && moi ? { x: moi.x, y: moi.y, z: vue.z * 3 } : null, D = 2 * R_LOUPE;
      if (vl && !fine.suite && (!fine.a || fine.a.v.z !== vl.z || !couvre(fine.a, vl, D, D, 1.15))) preparerCouche(fine, vl, D, D, dpr, true);
      // En mouvement, une version légère suffit à l'œil ; la version nette attend que la carte se pose.
      if (detail.suite && !calmee && !ouvrier) detail.suite = null;
      if (!detail.suite) { const m = detail.a, e = vue.z / m.v.z, sort = !couvre(m, vue, L, H, 1.08); if (calmee ? e !== 1 || sort || !m.nette : ouvrier && (e > 1.5 || e < .6 || sort)) preparerCouche(detail, vue, L, H, calmee ? dpr : Math.min(dpr, 1.5), calmee); else if (e !== 1 || !m.nette || sort) { clearTimeout(repos); repos = setTimeout(redessiner, 100); } }
      if (!ensemble.a && !ensemble.suite && calmee) { const l = Math.max((x1 - x0) * 1.1, L / zMin * 1.2), h = Math.max((y1 - y0) * 1.1, H / zMin * 1.2), z = zMin * Math.min(2, Math.sqrt(4.5e6 / (l * h * zMin * zMin * dpr * dpr))); preparerCouche(ensemble, { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z }, Math.round(l * z), Math.round(h * z), dpr, true); }
      const k = [fine, detail, ensemble].find(k => k.suite && k.suite !== "ailleurs"); if (k) { avancer(k, ms, points); redessiner(); } else if (!ensemble.a) { clearTimeout(repos); repos = setTimeout(redessiner, 100); }
    }
    // Une épingle : sa pointe est exactement sur le lieu.
    function epingle(x, y, couleur, taille) {
      const r = taille || 11; g.save(); g.translate(x, y); g.fillStyle = "rgba(34, 24, 79, .28)"; g.beginPath(); g.ellipse(0, 1, r * .5, r * .22, 0, 0, 7); g.fill();
      g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-r * .35, -r * .9, -r, -r * 1.15, -r, -r * 1.95); g.arc(0, -r * 1.95, r, Math.PI, 0); g.bezierCurveTo(r, -r * 1.15, r * .35, -r * .9, 0, 0); g.closePath();
      g.fillStyle = couleur; g.fill(); g.lineWidth = 2.2; g.strokeStyle = COULEURS.encre; g.stroke(); g.beginPath(); g.arc(0, -r * 1.95, r * .36, 0, 7); g.fillStyle = "#fff"; g.fill(); g.lineWidth = 1.6; g.stroke(); g.restore();
    }
    let prises = [];   // les étiquettes et les épingles déjà placées
    function etiquette(t, x, y, gras) {
      g.save(); g.font = `${gras ? 700 : 800} ${gras ? 15 : 12.5}px ${gras ? "Fredoka" : "Nunito"}, system-ui, sans-serif`; const l = g.measureText(t).width, h = gras ? 18 : 15;
      // La première place libre : au-dessus de l'épingle, puis à droite, à gauche, en dessous. Aucune : pas d'étiquette (la couleur suffit).
      const place = (a, c) => { const X = borner(a, l / 2 + 8, L - l / 2 - 8), Y = borner(c, 14, H - 12); return [X - l / 2 - 2, Y - h / 2, X + l / 2 + 2, Y + h / 2, X, Y]; }, libre = (q) => !prises.some(k => q[0] < k[2] && q[2] > k[0] && q[1] < k[3] && q[3] > k[1]);
      const q = (gras ? [place(x, y), place(x, y - 54)] : [place(x, y), place(x + l / 2 + 15, y + 20), place(x - l / 2 - 15, y + 20), place(x, y + 52)]).find(libre); if (!q) { g.restore(); return; } prises.push(q); [x, y] = [q[4], q[5]];
      g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round"; g.lineWidth = 4.5; g.strokeStyle = "#fff"; g.strokeText(t, x, y); g.fillStyle = COULEURS.encre; g.fillText(t, x, y); g.restore();
    }
    function dessiner() {
      if (!L || fini) return; if (demande) { cancelAnimationFrame(demande); demande = 0; } const maintenant = performance.now(); g.setTransform(dpr, 0, 0, dpr, 0, 0); poserFond(vue, L, H, [ensemble, detail]);
      if (reponse && reponse.t < 1) { reponse.t = calme ? 1 : borner((maintenant - reponse.t0) / 900, 0, 1); redessiner(); } prises = [];
      if (reponse) {
        const v = reponse.vrai, [vx, vy] = ecran(v), t = reponse.t, F = v.forme;
        for (const p of [...reponse.joueurs, ...(F ? [] : [v])]) { const [a, b] = ecran(p); prises.push([a - 9, b - 28, a + 9, b]); }
        if (F) { const k = C / F.cote, a = borner(t * 2, 0, 1); g.save(); g.translate(L / 2 - vue.x * vue.z, H / 2 - vue.y * vue.z); g.scale(vue.z * k, vue.z * k); g.globalAlpha = a; g.fillStyle = "#cdf564"; g.fill(F.p, "evenodd"); g.lineWidth = 2.4 / vue.z / k; g.lineJoin = "round"; g.strokeStyle = COULEURS.encre; g.stroke(F.p); g.restore(); }
        for (const j of reponse.joueurs) {
          if (F && !j.km) continue; const v = j.vers || reponse.vrai;   // dans le pays : rien à relier ; dehors : le bord le plus proche
          // Le plus court chemin peut passer par le bord de la carte : le trait sort d'un côté et revient de l'autre.
          const saut = Math.abs(j.x - v.x) > C / 2 ? (j.x > v.x ? C : -C) : 0; g.save(); g.setLineDash([7, 6]); g.lineWidth = 2.6; g.strokeStyle = COULEURS.encre; g.globalAlpha = .75;
          for (const d of saut ? [0, -saut] : [0]) { const [ax, ay] = ecran({ x: j.x + d, y: j.y }), [bx, by] = ecran({ x: v.x + saut + d, y: v.y }); g.beginPath(); g.moveTo(ax, ay); g.lineTo(ax + (bx - ax) * t, ay + (by - ay) * t); g.stroke(); } g.restore();
        }
        for (const j of reponse.joueurs) { const [jx, jy] = ecran(j); epingle(jx, jy, j.couleur || "#ffd23f", 10); }
        if (F) { const k = C / F.cote * vue.z, petit = (F.b[2] - F.b[0]) * k < 96 || (F.b[3] - F.b[1]) * k < 40;   // un petit pays garde son nom dessous, pour rester visible
          if (t > .3 && v.nom) etiquette(v.nom, vx, petit ? H / 2 + (F.b[3] * C / F.cote - vue.y) * vue.z + 16 : vy, true); }
        else if (t > .55) { const k = (t - .55) / .45; g.save(); g.globalAlpha = k * .35; g.fillStyle = "#cdf564"; g.beginPath(); g.arc(vx, vy, 20 * k + 6, 0, 7); g.fill(); g.restore(); epingle(vx, vy, "#cdf564", 7 + 6 * k); if (v.nom) etiquette(v.nom, vx, vy + 17, true); }
        for (const j of [...reponse.joueurs].reverse()) if (j.nom) { const [jx, jy] = ecran(j); etiquette(j.nom, jx, jy - 40); }
      } else { for (const j of voisins) { const [jx, jy] = ecran(j); g.save(); g.globalAlpha = .85; epingle(jx, jy, j.couleur || "#fff", 8); g.restore(); if (j.nom) etiquette(j.nom, jx, jy - 33); } }
      if (moi && !reponse) { const [mx, my] = ecran(moi); const k = calme || loupe ? 1 : borner((maintenant - chute) / 170, 0, 1); epingle(mx, my - 20 * (1 - k * k), o.couleur || "#ffd23f", 12); if (k < 1) redessiner(); }   // l'épingle tombe sur la carte
      if (loupe && moi) dessinerLoupe(); entretenir();
    }
    const R_LOUPE = 62;
    function dessinerLoupe() {
      const r = R_LOUPE, lx = borner(loupe.x, r + 6, L - r - 6); let ly = loupe.y - r - 52; const cote = ly < r + 6; if (cote) ly = r + 6; const x = cote ? (loupe.x > L / 2 ? borner(loupe.x - r - 62, r + 6, L) : borner(loupe.x + r + 62, 0, L - r - 6)) : lx;
      const z = vue.z * 3; g.save(); g.shadowColor = "rgba(20, 12, 60, .45)"; g.shadowBlur = 14; g.shadowOffsetY = 4; g.fillStyle = "#fff"; g.beginPath(); g.arc(x, ly, r + 4, 0, 7); g.fill(); g.restore();
      g.save(); g.beginPath(); g.arc(x, ly, r, 0, 7); g.clip(); g.translate(x - r, ly - r); poserFond({ x: moi.x, y: moi.y, z }, 2 * r, 2 * r, fine.a && Math.abs(fine.a.v.z / z - 1) < .5 ? [ensemble, detail, fine] : [ensemble, detail]); g.restore();
      g.save(); g.strokeStyle = COULEURS.encre; g.lineWidth = 2; g.beginPath(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g.moveTo(x + a * 6, ly + b * 6); g.lineTo(x + a * 17, ly + b * 17); } g.stroke(); g.fillStyle = "#e5484d"; g.beginPath(); g.arc(x, ly, 3, 0, 7); g.fill(); g.restore();
    }

    // ---------- Mouvements ----------
    function arreter() { if (elan) cancelAnimationFrame(elan); if (vol) cancelAnimationFrame(vol); elan = vol = cible = null; }
    function zoomer(k, px, py) { const z = borner(vue.z * k, zMin, zMax()); Object.assign(vue, autour(z, px, py, carte(px, py))); tenir(vue); redessiner(); }
    // Le trajet suit l'échelle : ce qui est au centre du zoom reste immobile à l'écran du début à la fin.
    function voler(but, ms, sortie) {
      arreter(); cadrer(but); const d = { ...vue }, t0 = performance.now(); if (calme || !ms) { Object.assign(vue, but); redessiner(); return; } cible = but;
      const pas = (t) => { const k = borner((t - t0) / ms, 0, 1), e = sortie ? 1 - (1 - k) ** 3 : k < .5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2; vue.z = d.z * (but.z / d.z) ** e; const f = Math.abs(but.z / d.z - 1) > .001 ? (1 / vue.z - 1 / d.z) / (1 / but.z - 1 / d.z) : e; vue.x = d.x + (but.x - d.x) * f; vue.y = d.y + (but.y - d.y) * f; if (k >= 1) { Object.assign(vue, but); cible = null; } vol = k < 1 && !fini ? requestAnimationFrame(pas) : null; dessiner(); }; vol = requestAnimationFrame(pas);
    }
    let chute = -1e9;
    function poser(p, muet) { moi = p && { x: borner(p.x, 0, C), y: borner(p.y, versY(84), versY(-84)) }; redessiner(); if (o.auChoix && !muet) o.auChoix(point()); }
    const point = () => moi ? { lon: versLon(moi.x), lat: versLat(moi.y) } : null;

    // doigts : ceux qui touchent la carte, dans l'ordre. geste : ce qu'ils font. À chaque doigt posé ou levé, le geste repart de
    // là où en sont les doigts : la carte ne saute pas.
    const ecoutes = [], ecouter = (el, n, f, q) => { el.addEventListener(n, f, q); ecoutes.push(() => el.removeEventListener(n, f, q)); };
    const doigts = new Map(), zone = o.zone || cv; let geste = null, minuterie = 0, dernier = null;
    const ici = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }, quand = (e) => e.timeStamp || performance.now();
    const pince = () => { const [a, b] = [...doigts.values()]; return { d: Math.max(36, Math.hypot(a[0] - b[0], a[1] - b[1])), x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 }; };
    const pincer = () => { arreter(); const p = pince(); geste = { type: "pince", d: p.d, z: vue.z, lieu: carte(p.x, p.y), traces: [] }; };
    const glisser = (id, x, y) => { geste = { type: "glisser", id, px: x, py: y, traces: [] }; };
    // Au-delà des limites, le zoom résiste comme un élastique, puis revient quand on lâche.
    const elastique = (z) => { const a = zMin, b = zMax(); return z < a ? a * Math.max(.85, (z / a) ** .3) : z > b ? b * Math.min(1.3, (z / b) ** .3) : z; };
    // La vitesse, sur les derniers instants du geste seulement.
    const noter = (t, ...v) => { const l = geste.traces; l.push([t, ...v]); while (l.length > 2 && t - l[0][0] > 90) l.shift(); }, vitesse = (l, t) => { const a = l[0], b = l[l.length - 1]; return !a || t - b[0] > 50 || b[0] - a[0] < 12 ? null : b.slice(1).map((v, i) => (v - a[i + 1]) / (b[0] - a[0])); };
    const viser = (x, y, dx, dy) => { geste = { type: "viser", id: geste.id, dx: dx || 0, dy: dy || 0, avant: moi, x, y, t: performance.now() }; loupe = { x, y }; poser(carte(x + geste.dx, y + geste.dy)); if (navigator.vibrate) try { navigator.vibrate(8); } catch (e) {} };
    ecouter(zone, "pointerdown", (e) => {
      if (e.pointerType === "mouse" && e.button) return; if (e.isPrimary) { doigts.clear(); geste = null; }   // un doigt dont on n'a jamais su qu'il était levé
      if (e.target !== cv && !(doigts.size && e.target.closest("button"))) return;   // le deuxième doigt peut tomber sur un bouton
      const [x, y] = ici(e); doigts.set(e.pointerId, [x, y]); try { zone.setPointerCapture(e.pointerId); } catch (z) {} clearTimeout(minuterie); if (o.auGeste && doigts.size === 2) o.auGeste();
      if (doigts.size === 2) {   // on voulait zoomer, pas poser : le point que le premier doigt vient de poser est repris
        const a = geste; loupe = null; dernier = null; if (a && a.type === "viser" && performance.now() - a.t < 700 && Math.hypot(...a.dernier || [0, 0]) < 24) poser(a.avant); pincer(); redessiner(); return;
      }
      if (doigts.size > 2) return; const roulait = !!(vol || elan); arreter(); geste = { type: "debut", id: e.pointerId, x, y, roulait };
      if (bloque || reponse) return;
      if (moi) { const [mx, my] = ecran(moi); if (Math.hypot(x - mx, y - (my - 16)) < 27) geste.tirer = [mx - x, my - y]; }
      minuterie = setTimeout(() => { if (geste && geste.type === "debut" && !bloque && !reponse) viser(x, y, ...(geste.tirer || [0, 0])); }, 280);
    });
    ecouter(zone, "pointermove", (e) => {
      if (!doigts.has(e.pointerId)) return; const [x, y] = ici(e); doigts.set(e.pointerId, [x, y]); if (!geste) return;
      if (geste.type === "pince") { if (doigts.size < 2) return; const p = pince(); Object.assign(vue, autour(elastique(geste.z * p.d / geste.d), p.x, p.y, geste.lieu)); tenir(vue); noter(quand(e), Math.log(p.d)); geste.x = p.x; geste.y = p.y; redessiner(); return; }
      if (geste.id !== e.pointerId) return;
      if (geste.type === "debut" && Math.hypot(x - geste.x, y - geste.y) > (e.pointerType === "mouse" ? 4 : 9)) { clearTimeout(minuterie); if (geste.tirer) viser(x, y, ...geste.tirer); else { const k = 9 / Math.hypot(x - geste.x, y - geste.y); glisser(e.pointerId, geste.x + (x - geste.x) * Math.min(1, k), geste.y + (y - geste.y) * Math.min(1, k)); if (o.auGeste) o.auGeste(); } }
      if (geste.type === "reste" && Math.hypot(x - geste.x, y - geste.y) > 10) { arreter(); glisser(e.pointerId, x, y); }
      if (geste.type === "viser") { geste.dernier = [x - geste.x, y - geste.y]; loupe = { x, y }; poser(carte(x + geste.dx, y + geste.dy)); return; }
      if (geste.type === "glisser") { vue.x -= (x - geste.px) / vue.z; vue.y -= (y - geste.py) / vue.z; tenir(vue); noter(quand(e), x, y); geste.px = x; geste.py = y; redessiner(); }
    });
    // Fin du zoom à deux doigts : retour dans les limites, ou un peu d'élan.
    const finPince = (a) => { if (a.x === undefined) return; const p = carte(a.x, a.y), z = borner(vue.z, zMin, zMax()); if (z !== vue.z) return voler(autour(z, a.x, a.y, p), 240, true); const v = a.v; if (v && !calme && Math.abs(v[0]) > .0012) voler(autour(borner(vue.z * Math.exp(borner(v[0], -.006, .006) * 90), zMin, zMax()), a.x, a.y, p), 270, true); };
    const lever = (e, annule) => {
      if (!doigts.has(e.pointerId)) return; const [x, y] = doigts.get(e.pointerId), t = quand(e); doigts.delete(e.pointerId); const a = geste;
      if (a && a.type === "pince") {
        if (doigts.size > 1) return pincer(); a.v = vitesse(a.traces, t); const r = [...doigts][0];
        if (r) { geste = { type: "reste", id: r[0], x: r[1][0], y: r[1][1], t, pince: a }; if (vue.z !== borner(vue.z, zMin, zMax())) finPince(a); } else { geste = null; if (!annule) finPince(a); else cadrer(vue); redessiner(); } return;
      }
      if (a && a.id !== e.pointerId) return; geste = null; clearTimeout(minuterie); if (loupe) { loupe = null; redessiner(); } if (!a || annule) return;
      if (a.type === "reste") { if (t - a.t < 130 && !vol) finPince(a.pince); }
      else if (a.type === "debut") {
        const n = performance.now(); if (dernier && n - dernier.t < 320 && Math.hypot(x - dernier.x, y - dernier.y) < 32) { const d = dernier; dernier = null; if ("avant" in d && !bloque && !reponse) poser(d.avant); voler(autour(Math.min(vue.z * 2.4, zMax()), x, y, carte(x, y)), 280); return; }   // deux touches : zoomer, sans changer le point
        dernier = { t: n, x, y }; if (a.roulait) return;   // toucher une carte qui bouge l'arrête, sans rien poser
        if (!bloque && !reponse) { dernier.avant = moi; chute = n; poser(carte(x, y)); }
      } else if (a.type === "glisser" && !calme) {
        const v = vitesse(a.traces, t); if (!v) return; let n = Math.hypot(...v); if (n < .15) return; const f = Math.min(1, 3.2 / n); let vx = v[0] * f, vy = v[1] * f, t0 = performance.now();
        const pas = (t) => { const dt = borner(t - t0, 0, 40); t0 = t; const bx = vue.x - vx * dt / vue.z, by = vue.y - vy * dt / vue.z; vue.x = bx; vue.y = by; tenir(vue); if (Math.abs(vue.x - bx) * vue.z > .01) vx = 0; if (Math.abs(vue.y - by) * vue.z > .01) vy = 0; const q = Math.exp(-dt / 230); vx *= q; vy *= q; elan = !fini && Math.hypot(vx, vy) > .015 ? requestAnimationFrame(pas) : null; dessiner(); }; elan = requestAnimationFrame(pas);
      }
    };
    ecouter(zone, "pointerup", (e) => lever(e, false)); ecouter(zone, "pointercancel", (e) => lever(e, true));
    // Plus aucun doigt sur l'écran : ne garder aucun doigt fantôme (appel, notification, retour à l'accueil).
    const oublier = () => { if (!doigts.size) return; doigts.clear(); clearTimeout(minuterie); geste = null; loupe = null; cadrer(vue); redessiner(); }, finTouche = (e) => { if (!e.touches.length) setTimeout(() => { if (!e.touches.length) oublier(); }); };
    ecouter(zone, "touchend", finTouche); ecouter(zone, "touchcancel", finTouche); ecouter(G, "blur", oublier);
    ecouter(zone, "wheel", (e) => { if (e.target !== cv) return; e.preventDefault(); arreter(); const [x, y] = ici(e); zoomer(Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .0018)), x, y); }, { passive: false });
    // La page ne défile ni ne grossit, même si un des deux doigts est à côté de la carte (Safari : gesturestart).
    const sansPage = (e) => { if (e.cancelable && (e.target === cv || doigts.size)) e.preventDefault(); }, sansZoom = (e) => e.preventDefault();
    for (const n of ["touchstart", "touchmove"]) ecouter(zone, n, sansPage, { passive: false }); for (const n of ["gesturestart", "gesturechange"]) ecouter(document, n, sansZoom, { passive: false });
    cv.addEventListener("contextmenu", (e) => e.preventDefault());
    cv.addEventListener("keydown", (e) => {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (e.key === "+" || e.key === "=") zoomer(1.5, L / 2, H / 2); else if (e.key === "-") zoomer(1 / 1.5, L / 2, H / 2);
      else if (d && !bloque && !reponse) { const p = moi || { x: vue.x, y: vue.y }, n = (e.shiftKey ? 30 : 6) / vue.z; poser({ x: p.x + d[0] * n, y: p.y + d[1] * n }); } else return; e.preventDefault();
    });
    const obs = G.ResizeObserver ? new ResizeObserver(mesurer) : null; if (obs) obs.observe(boite); else G.addEventListener("resize", mesurer); mesurer();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(redessiner);

    return {
      canvas: cv, point, zoom: () => vue.z / zMin, // Bloquer ne retient que le point : la carte se déplace et s'agrandit toujours, même au milieu d'un geste.
      bloquer: (b) => { bloque = !!b; if (b) { clearTimeout(minuterie); if (geste && geste.type === "viser") geste = null; if (loupe) { loupe = null; redessiner(); } } },
      poser: (p, muet) => poser({ x: versX(p.lon), y: versY(p.lat) }, muet),
      // Les points des équipiers, pendant qu'on cherche : [{ lon, lat, couleur, nom }].
      voisins: (l) => { voisins = (l || []).map(p => ({ ...p, x: versX(p.lon), y: versY(p.lat) })); redessiner(); }, versEcran: (p) => ecran({ x: versX(p.lon), y: versY(p.lat) }),
      // Deux appuis rapides s'ajoutent : on repart de là où la carte allait.
      agrandir: (k) => { const v = cible || { ...vue }, z = borner(v.z * k, zMin, zMax()), c = !reponse && moi && k > 1 ? moi : v, f = 1 - v.z / z; voler({ x: v.x + (c.x - v.x) * f, y: v.y + (c.y - v.y) * f, z }, 240, !!cible); },
      entier: () => voler({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: zMin }, 300),
      effacer: () => { moi = reponse = loupe = geste = null; clearTimeout(minuterie); voisins = []; bloque = false; voler({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: zMin }, 300); },
      // Le vrai lieu et le point de chacun : la carte se place toute seule pour tout montrer.
      montrer: (vrai, joueurs) => {
        const u = (p) => ({ ...p, x: versX(p.lon), y: versY(p.lat) }); mesurer(); reponse = { vrai: u(vrai), joueurs: (joueurs || []).map(u), t: 0, t0: performance.now() }; loupe = null; geste = null; clearTimeout(minuterie);
        const F = vrai.forme, k = F ? C / F.cote : 1; if (F) for (const j of reponse.joueurs) if (j.km) { let m = 1e18; for (const [px, py] of F.pts) { const x = px * k, y = py * k, e = Math.min(Math.abs(x - j.x), C - Math.abs(x - j.x)), d = e * e + (y - j.y) ** 2; if (d < m) { m = d; j.vers = { x, y }; } } }
        const coins = F ? [{ x: F.b[0] * k, y: F.b[1] * k }, { x: F.b[2] * k, y: F.b[3] * k }] : [];
        const l = [reponse.vrai, ...reponse.joueurs, ...coins], loin = reponse.joueurs.some(j => Math.abs(j.x - reponse.vrai.x) > C / 2), xs = l.map(p => p.x), ys = l.map(p => p.y), a = Math.min(...xs), b = Math.max(...xs), c = Math.min(...ys), d = Math.max(...ys);
        voler(loin ? { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: zMin } : (() => { const haut = 62, bas = 34, z = Math.min((L - 84) / Math.max(b - a, 1), (H - haut - bas) / Math.max(d - c, 1), zMax() * .45); return { x: (a + b) / 2, y: (c + d) / 2 - (haut - bas) / 2 / Math.max(z, zMin), z }; })(), 900);
      },
      detruire: () => { fini = true; if (ouvrier) { clearTimeout(ouvrier.garde); ouvrier.terminate(); } arreter(); clearTimeout(minuterie); clearTimeout(repos); for (const f of ecoutes) f(); for (const k of [ensemble, detail, fine]) { k.suite = null; for (const m of [k.a, k.b]) if (m) m.cv.width = m.cv.height = 0; } if (obs) obs.disconnect(); else G.removeEventListener("resize", mesurer); cv.remove(); },
    };
  }
  // Dans l'ouvrier : dessiner le fond demandé, et rendre l'image.
  if (typeof document === "undefined" && typeof G.importScripts === "function") {
    let fond = null; G.onmessage = (e) => {
      const m = e.data; if (m.fond) { fond = m.fond; return; }
      try { const cv = new OffscreenCanvas(Math.round(m.l * m.d), Math.round(m.h * m.d)), g = cv.getContext("2d", { alpha: false }); g.setTransform(cv.width / m.l, 0, 0, cv.height / m.h, 0, 0); for (const _ of peindre(g, fond, m.zMin, m.v, m.l, m.h)); const img = cv.transferToImageBitmap(); G.postMessage({ k: m.k, v: m.v, l: m.l, h: m.h, nette: m.nette, img }, [img]); } catch (z) { G.postMessage({}); }
    };
  }
  G.QuotidienPlanisphere = { creer, distance, preparer, forme };
})(typeof window !== "undefined" ? window : globalThis);
