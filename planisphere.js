// Planisphère : une carte sans noms, dessinée sur un canvas, qu'on déplace, qu'on agrandit et sur laquelle on pose un point.
// Sert au jeu « Où ça ? ». Aucun service de carte : les fonds sont dans planispheres/ (Natural Earth, domaine public).
//   const c = QuotidienPlanisphere.creer(element, fond, { auChoix(point) });   point : { lon, lat }
// Gestes : un doigt déplace ; deux doigts agrandissent ; toucher pose le point ; toucher deux fois agrandit ; garder le
// doigt appuyé, ou tirer le point, ouvre une loupe au-dessus du doigt pour viser juste.
(function (G) {
  "use strict";
  const ALPHA = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_", VAL = {}; [...ALPHA].forEach((c, i) => { VAL[c] = i; });
  const COULEURS = { mer: "#79c4f7", terre: "#fff6e2", voisin: "#e6dcc3", cote: "#3c6f9f", frontiere: "#c2a876", eau: "#79c4f7", encre: "#22184f" };
  const ZOOM = { monde: 22, europe: 14, france: 10 }, TERRE_KM = 6371;
  const rad = Math.PI / 180, borner = (x, a, b) => Math.max(a, Math.min(b, x));
  // Distance à vol d'oiseau, en km. Même calcul que le serveur.
  function distance(a, b) { const p = a.lat * rad, q = b.lat * rad, h = Math.sin((q - p) / 2) ** 2 + Math.cos(p) * Math.cos(q) * Math.sin((b.lon - a.lon) * rad / 2) ** 2; return 2 * TERRE_KM * Math.asin(Math.min(1, Math.sqrt(h))); }

  // Un fond prêt à dessiner : un tracé et une boîte par morceau, pour ne dessiner que ce qui se voit.
  function preparer(f) {
    if (f.pret) return f.pret;
    const lire = (s, ferme) => {
      const p = new Path2D(); let i = 0, x = f.origine[0], y = f.origine[1], n = 0, b = [1e9, 1e9, -1e9, -1e9];
      const entier = () => { let v = 0, m = 1, c; do { c = VAL[s[i++]]; v += (c & 31) * m; m *= 32; } while (c & 32); return v % 2 ? -(v + 1) / 2 : v / 2; };
      while (i < s.length) { x += entier(); y += entier(); if (n++) p.lineTo(x, y); else p.moveTo(x, y); if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y; }
      if (ferme) p.closePath(); return { p, b };
    };
    const l = (k, ferme) => f[k].map(s => lire(s, ferme));
    return f.pret = { terre: l("terre", true), pays: l("pays", true), cote: l("cote_lignes"), frontieres: l("frontieres"), lacs: l("lacs", true), fleuves: l("fleuves") };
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

  function creer(boite, fond, options) {
    const o = options || {}, C = fond.cote, tr = preparer(fond), [x0, y0, x1, y1] = fond.cadre, calme = G.matchMedia && G.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const versX = (lon) => (lon + 180) / 360 * C, versY = (lat) => (0.5 - Math.log(Math.tan(Math.PI / 4 + borner(lat, -85, 85) * rad / 2)) / (2 * Math.PI)) * C;
    const versLon = (x) => x / C * 360 - 180, versLat = (y) => (2 * Math.atan(Math.exp((0.5 - y / C) * 2 * Math.PI)) - Math.PI / 2) / rad;
    const cv = document.createElement("canvas"), g = cv.getContext("2d"); cv.className = "pl-carte"; cv.style.cssText = "display:block;width:100%;height:100%;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;outline-offset:-3px"; cv.tabIndex = 0; cv.setAttribute("role", "application"); cv.setAttribute("aria-label", o.titre || "Carte : touche pour poser ton point");
    boite.appendChild(cv);
    let L = 0, H = 0, dpr = 1, vue = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: 0 }, zMin = 1, moi = null, voisins = [], bloque = false, loupe = null, reponse = null, demande = 0, elan = null, vol = null, fini = false;

    const limites = () => { zMin = Math.min(L / (x1 - x0), H / (y1 - y0)); };
    const cadrer = (v) => { v.z = borner(v.z, zMin, zMin * (ZOOM[fond.nom] || 12)); const l = L / v.z / 2, h = H / v.z / 2, m = (a, b, c, d) => b - a <= 2 * d ? (a + b) / 2 : borner(c, a + d, b - d); v.x = m(x0, x1, v.x, l); v.y = m(y0, y1, v.y, h); return v; };
    const ecran = (p) => [(p.x - vue.x) * vue.z + L / 2, (p.y - vue.y) * vue.z + H / 2], carte = (px, py) => ({ x: (px - L / 2) / vue.z + vue.x, y: (py - H / 2) / vue.z + vue.y });
    function mesurer() {
      const r = boite.getBoundingClientRect(), l = Math.round(r.width), h = Math.round(r.height); if (!l || !h || (l === L && h === H)) return; const plein = !L || vue.z <= zMin * 1.001; L = l; H = h; dpr = Math.min(3, G.devicePixelRatio || 1);
      cv.width = L * dpr; cv.height = H * dpr; limites(); if (plein) vue.z = zMin; cadrer(vue); dessiner();
    }
    const redessiner = () => { if (!demande && !fini) demande = requestAnimationFrame(() => { demande = 0; dessiner(); }); };

    // Le fond déjà dessiné est gardé, plus large que l'écran : pendant un geste, on ne fait que le déplacer ou l'étirer. Il
    // n'est redessiné, net, que si l'on sort de ses bords, si le zoom a trop changé, ou une fois le geste fini.
    const garde = { carte: { marge: 1.7 }, loupe: { marge: 2.6 } }; let repos = 0;
    function poserFond(nom, v, l, h) {
      const k = garde[nom], e = k.v ? v.z / k.v.z : 0, dedans = k.v && Math.abs(v.x - k.v.x) * k.v.z + l / e / 2 <= k.l / 2 + 1 && Math.abs(v.y - k.v.y) * k.v.z + h / e / 2 <= k.h / 2 + 1;
      if (!dedans || e > 1.9 || e < .55 || (k.net && e !== 1)) {
        k.l = Math.round(l * k.marge); k.h = Math.round(h * k.marge); k.v = { ...v }; if (!k.cv) { k.cv = document.createElement("canvas"); k.g = k.cv.getContext("2d"); }
        const a = Math.round(k.l * dpr), b = Math.round(k.h * dpr); if (k.cv.width !== a || k.cv.height !== b) { k.cv.width = a; k.cv.height = b; } k.g.setTransform(dpr, 0, 0, dpr, 0, 0); peindre(k.g, k.v, k.l, k.h);
      }
      k.net = false; const z = v.z / k.v.z; g.drawImage(k.cv, l / 2 - k.l * z / 2 + (k.v.x - v.x) * v.z, h / 2 - k.h * z / 2 + (k.v.y - v.y) * v.z, k.l * z, k.h * z);
      if (nom === "carte" && z !== 1) { clearTimeout(repos); repos = setTimeout(() => { k.net = true; redessiner(); }, 110); }
    }
    // Le fond, tel que vu depuis v, dans un cadre de l × h.
    function peindre(g, v, l, h) {
      const X = v.x - l / v.z / 2, Y = v.y - h / v.z / 2, B = [X, Y, X + l / v.z, Y + h / v.z], vu = (b) => b[2] >= B[0] && b[0] <= B[2] && b[3] >= B[1] && b[1] <= B[3], assez = 0.7 / v.z;
      g.fillStyle = COULEURS.mer; g.fillRect(0, 0, l, h); g.save(); g.scale(v.z, v.z); g.translate(-X, -Y); g.lineJoin = g.lineCap = "round";
      const gros = (b) => b[2] - b[0] > assez || b[3] - b[1] > assez, tous = (k, f) => { for (const m of tr[k]) if (vu(m.b) && gros(m.b)) f(m.p); };
      g.fillStyle = tr.pays.length ? COULEURS.voisin : COULEURS.terre; tous("terre", p => g.fill(p)); g.fillStyle = COULEURS.terre; tous("pays", p => g.fill(p)); g.fillStyle = COULEURS.eau; tous("lacs", p => g.fill(p));
      const zoom = borner(v.z / zMin, 1, 8), t = (n) => n / v.z;
      g.strokeStyle = COULEURS.eau; g.lineWidth = t(0.9 + zoom * 0.18); tous("fleuves", p => g.stroke(p));
      g.strokeStyle = COULEURS.frontiere; g.lineWidth = t(0.7 + zoom * 0.09); tous("frontieres", p => g.stroke(p));
      g.strokeStyle = COULEURS.cote; g.lineWidth = t(0.55 + zoom * 0.08); tous("cote", p => g.stroke(p)); g.restore();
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
      if (!L || fini) return; g.setTransform(dpr, 0, 0, dpr, 0, 0); poserFond("carte", vue, L, H);
      prises = [];
      if (reponse) {
        const v = reponse.vrai, [vx, vy] = ecran(v), t = reponse.t, F = v.forme;
        for (const p of [...reponse.joueurs, ...(F ? [] : [v])]) { const [a, b] = ecran(p); prises.push([a - 9, b - 28, a + 9, b]); }
        if (F) { const k = C / F.cote, a = borner(t * 2, 0, 1); g.save(); g.translate(L / 2 - vue.x * vue.z, H / 2 - vue.y * vue.z); g.scale(vue.z * k, vue.z * k); g.globalAlpha = a * .8; g.fillStyle = "#cdf564"; g.fill(F.p, "evenodd"); g.globalAlpha = a; g.lineWidth = 2.4 / vue.z / k; g.lineJoin = "round"; g.strokeStyle = COULEURS.encre; g.stroke(F.p); g.restore(); }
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
      if (moi && !reponse) { const [mx, my] = ecran(moi); epingle(mx, my, o.couleur || "#ffd23f", 12); }
      if (loupe && moi) dessinerLoupe();
    }
    const R_LOUPE = 62;
    function dessinerLoupe() {
      const r = R_LOUPE, lx = borner(loupe.x, r + 6, L - r - 6); let ly = loupe.y - r - 52; const cote = ly < r + 6; if (cote) ly = r + 6; const x = cote ? (loupe.x > L / 2 ? borner(loupe.x - r - 62, r + 6, L) : borner(loupe.x + r + 62, 0, L - r - 6)) : lx;
      const z = vue.z * 3; g.save(); g.shadowColor = "rgba(20, 12, 60, .45)"; g.shadowBlur = 14; g.shadowOffsetY = 4; g.fillStyle = "#fff"; g.beginPath(); g.arc(x, ly, r + 4, 0, 7); g.fill(); g.restore();
      g.save(); g.beginPath(); g.arc(x, ly, r, 0, 7); g.clip(); g.translate(x - r, ly - r); garde.loupe.net = garde.loupe.v && garde.loupe.v.z !== z; poserFond("loupe", { x: moi.x, y: moi.y, z }, 2 * r, 2 * r); g.restore();
      g.save(); g.strokeStyle = COULEURS.encre; g.lineWidth = 2; g.beginPath(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g.moveTo(x + a * 6, ly + b * 6); g.lineTo(x + a * 17, ly + b * 17); } g.stroke(); g.fillStyle = "#e5484d"; g.beginPath(); g.arc(x, ly, 3, 0, 7); g.fill(); g.restore();
    }

    // ---------- Mouvements ----------
    const arreter = () => { if (elan) cancelAnimationFrame(elan); if (vol) cancelAnimationFrame(vol); elan = vol = null; };
    function zoomer(k, px, py) { const a = carte(px, py); vue.z = borner(vue.z * k, zMin, zMin * (ZOOM[fond.nom] || 12)); const b = carte(px, py); vue.x += a.x - b.x; vue.y += a.y - b.y; cadrer(vue); redessiner(); }
    function voler(but, ms, suivre) {
      arreter(); cadrer(but); const d = { ...vue }, t0 = performance.now(); if (calme || !ms) { Object.assign(vue, but); if (suivre) suivre(1); redessiner(); return; }
      const pas = (t) => { const k = borner((t - t0) / ms, 0, 1), e = k < .5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2; vue.z = d.z * (but.z / d.z) ** e; vue.x = d.x + (but.x - d.x) * e; vue.y = d.y + (but.y - d.y) * e; if (suivre) suivre(k); dessiner(); vol = k < 1 && !fini ? requestAnimationFrame(pas) : null; }; vol = requestAnimationFrame(pas);
    }
    function poser(p, muet) { moi = { x: borner(p.x, 0, C), y: borner(p.y, versY(84), versY(-84)) }; redessiner(); if (o.auChoix && !muet) o.auChoix(point()); }
    const point = () => moi ? { lon: versLon(moi.x), lat: versLat(moi.y) } : null;

    const doigts = new Map(); let geste = null, minuterie = 0, dernier = null;
    const ici = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const pince = () => { const [a, b] = [...doigts.values()]; return { d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 }; };
    const viser = (x, y, dx, dy) => { geste = { type: "viser", dx: dx || 0, dy: dy || 0 }; loupe = { x, y }; poser(carte(x + geste.dx, y + geste.dy)); if (navigator.vibrate) try { navigator.vibrate(8); } catch (e) {} };
    cv.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" && e.button) return; const [x, y] = ici(e); arreter(); doigts.set(e.pointerId, [x, y]); try { cv.setPointerCapture(e.pointerId); } catch (z) {} clearTimeout(minuterie);
      if (doigts.size === 2) { loupe = null; geste = { type: "pince", ...pince() }; redessiner(); return; } if (doigts.size > 2) return;
      geste = { type: "debut", x, y, t: performance.now(), px: x, py: y, vx: 0, vy: 0 };
      if (bloque || reponse) return;
      if (moi) { const [mx, my] = ecran(moi); if (Math.hypot(x - mx, y - (my - 16)) < 27) { geste.tirer = [mx - x, my - y]; } }
      minuterie = setTimeout(() => { if (geste && geste.type === "debut") viser(x, y, ...(geste.tirer || [0, 0])); }, 280);
    });
    cv.addEventListener("pointermove", (e) => {
      if (!doigts.has(e.pointerId)) return; const [x, y] = ici(e); doigts.set(e.pointerId, [x, y]); if (!geste) return;
      if (geste.type === "pince") { if (doigts.size < 2) return; const p = pince(); vue.x -= (p.x - geste.x) / vue.z; vue.y -= (p.y - geste.y) / vue.z; zoomer(p.d / geste.d, p.x, p.y); Object.assign(geste, p); return; }
      if (geste.type === "debut" && Math.hypot(x - geste.x, y - geste.y) > (e.pointerType === "mouse" ? 4 : 9)) { clearTimeout(minuterie); if (geste.tirer) viser(x, y, ...geste.tirer); else geste.type = "glisser"; }
      if (geste.type === "viser") { loupe = { x, y }; poser(carte(x + geste.dx, y + geste.dy)); return; }
      if (geste.type === "glisser") { const t = performance.now(), dt = Math.max(1, t - geste.t), dx = x - geste.px, dy = y - geste.py; vue.x -= dx / vue.z; vue.y -= dy / vue.z; cadrer(vue); geste.vx = geste.vx * .6 + dx / dt * .4; geste.vy = geste.vy * .6 + dy / dt * .4; Object.assign(geste, { px: x, py: y, t }); redessiner(); }
    });
    const lever = (e, annule) => {
      if (!doigts.has(e.pointerId)) return; const [x, y] = doigts.get(e.pointerId); doigts.delete(e.pointerId); clearTimeout(minuterie); const a = geste;
      if (a && a.type === "pince") { const r = [...doigts.values()][0]; geste = r ? { type: "glisser", px: r[0], py: r[1], t: performance.now(), vx: 0, vy: 0 } : null; dernier = null; return; }
      geste = null; if (loupe) { loupe = null; redessiner(); } if (!a || annule) return;
      if (a.type === "debut") {
        const t = performance.now(); if (dernier && t - dernier.t < 320 && Math.hypot(x - dernier.x, y - dernier.y) < 32) { dernier = null; const p = carte(x, y), z = Math.min(vue.z * 2.4, zMin * (ZOOM[fond.nom] || 12)), k = 1 - vue.z / z; voler({ x: vue.x + (p.x - vue.x) * k, y: vue.y + (p.y - vue.y) * k, z }, 260); return; }
        dernier = { t, x, y }; if (!bloque && !reponse) poser(carte(x, y));
      } else if (a.type === "glisser" && !calme && performance.now() - a.t < 60 && Math.hypot(a.vx, a.vy) > .25) {
        let { vx, vy } = a, t0 = performance.now(); const pas = (t) => { const dt = Math.min(40, t - t0); t0 = t; vue.x -= vx * dt / vue.z; vue.y -= vy * dt / vue.z; cadrer(vue); const f = Math.exp(-dt / 170); vx *= f; vy *= f; dessiner(); elan = !fini && Math.hypot(vx, vy) > .02 ? requestAnimationFrame(pas) : null; }; elan = requestAnimationFrame(pas);
      }
    };
    cv.addEventListener("pointerup", (e) => lever(e, false)); cv.addEventListener("pointercancel", (e) => lever(e, true));
    cv.addEventListener("wheel", (e) => { e.preventDefault(); arreter(); const [x, y] = ici(e); zoomer(Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .0018)), x, y); }, { passive: false });
    for (const n of ["touchstart", "touchmove"]) cv.addEventListener(n, (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });   // la page ne défile ni ne grossit sous la carte
    cv.addEventListener("contextmenu", (e) => e.preventDefault());
    cv.addEventListener("keydown", (e) => {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (e.key === "+" || e.key === "=") zoomer(1.5, L / 2, H / 2); else if (e.key === "-") zoomer(1 / 1.5, L / 2, H / 2);
      else if (d && !bloque && !reponse) { const p = moi || { x: vue.x, y: vue.y }, n = (e.shiftKey ? 30 : 6) / vue.z; poser({ x: p.x + d[0] * n, y: p.y + d[1] * n }); } else return; e.preventDefault();
    });
    const obs = G.ResizeObserver ? new ResizeObserver(mesurer) : null; if (obs) obs.observe(boite); else G.addEventListener("resize", mesurer); mesurer();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(redessiner);

    return {
      canvas: cv, point, zoom: () => vue.z / zMin, bloquer: (b) => { bloque = !!b; if (b) { loupe = null; clearTimeout(minuterie); geste = geste && geste.type !== "pince" ? null : geste; redessiner(); } },
      poser: (p, muet) => poser({ x: versX(p.lon), y: versY(p.lat) }, muet),
      // Les points des équipiers, pendant qu'on cherche : [{ lon, lat, couleur, nom }].
      voisins: (l) => { voisins = (l || []).map(p => ({ ...p, x: versX(p.lon), y: versY(p.lat) })); redessiner(); }, versEcran: (p) => ecran({ x: versX(p.lon), y: versY(p.lat) }),
      agrandir: (k) => { const z = borner(vue.z * k, zMin, zMin * (ZOOM[fond.nom] || 12)), c = !reponse && moi && k > 1 ? moi : vue, f = 1 - vue.z / z; voler({ x: c === vue ? vue.x : vue.x + (c.x - vue.x) * f, y: c === vue ? vue.y : vue.y + (c.y - vue.y) * f, z }, 220); },
      entier: () => voler({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: zMin }, 300),
      effacer: () => { moi = reponse = loupe = null; voisins = []; bloque = false; voler({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: zMin }, 300); },
      // Le vrai lieu et le point de chacun : la carte se place toute seule pour tout montrer.
      montrer: (vrai, joueurs) => {
        const u = (p) => ({ ...p, x: versX(p.lon), y: versY(p.lat) }); mesurer(); reponse = { vrai: u(vrai), joueurs: (joueurs || []).map(u), t: 0 }; loupe = null; geste = null; clearTimeout(minuterie);
        const F = vrai.forme, k = F ? C / F.cote : 1; if (F) for (const j of reponse.joueurs) if (j.km) { let m = 1e18; for (const [px, py] of F.pts) { const x = px * k, y = py * k, e = Math.min(Math.abs(x - j.x), C - Math.abs(x - j.x)), d = e * e + (y - j.y) ** 2; if (d < m) { m = d; j.vers = { x, y }; } } }
        const coins = F ? [{ x: F.b[0] * k, y: F.b[1] * k }, { x: F.b[2] * k, y: F.b[3] * k }] : [];
        const l = [reponse.vrai, ...reponse.joueurs, ...coins], loin = reponse.joueurs.some(j => Math.abs(j.x - reponse.vrai.x) > C / 2), xs = l.map(p => p.x), ys = l.map(p => p.y), a = Math.min(...xs), b = Math.max(...xs), c = Math.min(...ys), d = Math.max(...ys);
        voler(loin ? { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: zMin } : (() => { const haut = 62, bas = 34, z = Math.min((L - 84) / Math.max(b - a, 1), (H - haut - bas) / Math.max(d - c, 1), zMin * (ZOOM[fond.nom] || 12) * .45); return { x: (a + b) / 2, y: (c + d) / 2 - (haut - bas) / 2 / Math.max(z, zMin), z }; })(), 900, (t) => { if (reponse) reponse.t = t; });
      },
      detruire: () => { fini = true; arreter(); clearTimeout(minuterie); clearTimeout(repos); for (const k of Object.values(garde)) if (k.cv) k.cv.width = k.cv.height = 0; if (obs) obs.disconnect(); else G.removeEventListener("resize", mesurer); cv.remove(); },
    };
  }
  G.QuotidienPlanisphere = { creer, distance, preparer, forme };
})(typeof window !== "undefined" ? window : globalThis);
