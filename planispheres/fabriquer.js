// Fabrique les trois fonds de carte de « Où ça ? » (monde.json, europe.json, france.json) et la forme des pays (pays.json) à partir de Natural Earth
// (domaine public, https://www.naturalearthdata.com), pris dans les paquets npm world-atlas (ISC) et sane-topojson (MIT).
// Prérequis, hors du dépôt : npm i world-atlas sane-topojson topojson-client topojson-simplify
// puis : NODE_PATH=<dossier>/node_modules node planispheres/fabriquer.js
//
// Projection de Mercator, dans un carré de COTE unités pour le globe entier : x = (lon + 180) / 360 × COTE. Chaque fichier
// garde des morceaux { terre (surfaces), pays, cote_lignes, frontieres, lacs, fleuves } : une chaîne par ligne, écarts entiers en base 64.
// Une couleur par pays, jamais la même que son voisin : « teintes » donne un chiffre par morceau de terre (« - » si plusieurs pays se
// le partagent : ils sont alors dans « pays », du plus grand au plus petit), puis « teintes_pays ». Sur la carte de France, « pays » est la France seule.
const fs = require("fs"), path = require("path"), T = require("topojson-client"), { presimplify, simplify } = require("topojson-simplify");
const lireBrut = (f) => JSON.parse(fs.readFileSync(require.resolve(f), "utf8"));
// Natural Earth range la Crimée en Russie ; ici elle est ukrainienne, comme pour la France et l'ONU.
const lire = (f) => {
  const t = lireBrut(f), o = t.objects.countries; if (!f.startsWith("world-atlas")) return t; const [ru, ua] = ["643", "804"].map(id => o.geometries.find(g => g.id === id)), formes = T.feature(t, ru).geometry.coordinates;
  const i = formes.findIndex(p => p[0].every(([x, y]) => x > 32 && x < 37 && y > 44 && y < 46.6)); if (i < 0) throw new Error("Crimée introuvable"); if (ua.type === "Polygon") { ua.type = "MultiPolygon"; ua.arcs = [ua.arcs]; } ua.arcs.push(...ru.arcs.splice(i, 1)); return t;
};
const CARTES = {
  // cadre : ce que l'on voit en entier. fond : ce qui est dessiné autour. pas : unités par degré ; min : surface d'un détail gardé.
  monde: { cadre: [-180, -57, 180, 80], fond: [-180, -60, 180, 84], source: "50m", cote: 32768, min: 40, ile: 24, ilot: 1, seul: 120, fleuves: 0 },
  europe: { cadre: [-25, 34, 45, 71.5], fond: [-60, 18, 90, 80], source: "10m", cote: 131072, min: 150, ile: 700, ilot: 60, seul: 40, fleuves: 60 },
  france: { cadre: [-5.6, 41.2, 9.8, 51.3], fond: [-22, 30, 27, 60], source: "10m", cote: 524288, min: 900, ile: 9000, ilot: 1200, seul: 60, fleuves: 200 },
};
const rad = Math.PI / 180, ALPHA = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const projeter = (cote) => ([lon, lat]) => [(lon + 180) / 360 * cote, (0.5 - Math.log(Math.tan(Math.PI / 4 + Math.max(-85, Math.min(85, lat)) * rad / 2)) / (2 * Math.PI)) * cote];
// Entiers relatifs en base 64, cinq bits à la fois.
const entier = (n) => { let v = n < 0 ? -n * 2 - 1 : n * 2, s = ""; do { const c = v % 32; v = Math.floor(v / 32); s += ALPHA[c + (v ? 32 : 0)]; } while (v); return s; };
const coder = (l, ox, oy) => { let x = ox, y = oy, s = "", n = 0; for (const p of l) { const a = Math.round(p[0]), b = Math.round(p[1]); if (n && a === x && b === y) continue; s += entier(a - x) + entier(b - y); x = a; y = b; n++; } return n > 1 ? s : null; };
const aire = (r) => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
// Une surface coupée au rectangle (Sutherland-Hodgman), une ligne coupée en morceaux (Liang-Barsky).
function couperSurface(r, [x0, y0, x1, y1]) {
  for (const [dans, croiser] of [[p => p[0] >= x0, (a, b) => [x0, a[1] + (b[1] - a[1]) * (x0 - a[0]) / (b[0] - a[0])]], [p => p[0] <= x1, (a, b) => [x1, a[1] + (b[1] - a[1]) * (x1 - a[0]) / (b[0] - a[0])]],
    [p => p[1] >= y0, (a, b) => [a[0] + (b[0] - a[0]) * (y0 - a[1]) / (b[1] - a[1]), y0]], [p => p[1] <= y1, (a, b) => [a[0] + (b[0] - a[0]) * (y1 - a[1]) / (b[1] - a[1]), y1]]]) {
    const s = []; r.forEach((b, i) => { const a = r[(i + r.length - 1) % r.length]; if (dans(b)) { if (!dans(a)) s.push(croiser(a, b)); s.push(b); } else if (dans(a)) s.push(croiser(a, b)); }); r = s; if (!r.length) break;
  }
  return r;
}
function couperLigne(l, [x0, y0, x1, y1]) {
  const s = []; let c = null;
  for (let i = 1; i < l.length; i++) {
    const [ax, ay] = l[i - 1], [bx, by] = l[i], dx = bx - ax, dy = by - ay; let a = 0, b = 1, vu = true;
    for (const [p, q] of [[-dx, ax - x0], [dx, x1 - ax], [-dy, ay - y0], [dy, y1 - ay]]) { if (!p) { if (q < 0) vu = false; } else { const t = q / p; if (p < 0) a = Math.max(a, t); else b = Math.min(b, t); } }
    if (!vu || a > b) { c = null; continue; } if (!c || a > 0) s.push(c = [[ax + a * dx, ay + a * dy]]); c.push([ax + b * dx, ay + b * dy]); if (b < 1) c = null;
  }
  return s;
}
// La Russie et les îles Fidji passent le méridien 180 : le tracé est déroulé, puis pris trois fois (décalé d'un tour à
// gauche et à droite) avant d'être coupé au cadre. L'Antarctique, qui fait le tour du pôle, n'est pas dessiné.
const derouler = (l, C) => { let d = 0; return l.map((p, i) => { if (i) { const e = p[0] - l[i - 1][0]; if (e > C / 2) d -= C; else if (e < -C / 2) d += C; } return [p[0] + d, p[1]]; }); };
const tours = (l, C) => { const u = derouler(l, C), a = Math.min(...u.map(p => p[0])), b = Math.max(...u.map(p => p[0])); return [-C, 0, C].filter(d => b + d > 0 && a + d < C).map(d => u.map(p => [p[0] + d, p[1]])); };
// Une topologie remise en coordonnées simples, projetée et allégée : les frontières communes restent communes.
function preparer(topo, P, min) {
  const t = JSON.parse(JSON.stringify(topo)), tr = t.transform; delete t.bbox;
  t.arcs = t.arcs.map(a => { let x = 0, y = 0; return a.map(p => { if (tr) { x += p[0]; y += p[1]; return P([x * tr.scale[0] + tr.translate[0], y * tr.scale[1] + tr.translate[1]]); } return P(p); }); }); delete t.transform;
  return min ? simplify(presimplify(t), min) : t;
}
// Le bord de la carte (méridien 180, pôle) n'est pas une côte.
const bord = (l, cote) => { const s = []; let c = null; for (let i = 1; i < l.length; i++) { const a = l[i - 1], b = l[i], m = [a, b].every(p => p[0] < 2 || p[0] > cote - 2) || [a, b].every(p => p[1] > cote * .98); if (m) { c = null; continue; } if (!c) s.push(c = [a]); c.push(b); } return s; };
// Cinq couleurs suffisent : les pays qui ont le plus de voisins choisissent d'abord, et la couleur la moins servie passe devant.
const cle = (g) => g.id || g.properties.name, TEINTES = {};
{ const V = {}; for (const e of ["50m", "10m"]) { const g = lire(`world-atlas/countries-${e}.json`).objects.countries.geometries; T.neighbors(g).forEach((l, i) => { const v = V[cle(g[i])] = V[cle(g[i])] || new Set(); l.forEach(j => cle(g[j]) !== cle(g[i]) && v.add(cle(g[j]))); }); }
  const n = [0, 0, 0, 0, 0], ordre = Object.keys(V).sort((a, b) => V[b].size - V[a].size || (a < b ? -1 : 1));
  while (ordre.length) { const pris = (k) => new Set([...V[k]].map(v => TEINTES[v]).filter(x => x !== undefined)); ordre.sort((a, b) => pris(b).size - pris(a).size); const k = ordre.shift(), non = pris(k), c = [0, 1, 2, 3, 4].filter(x => !non.has(x)).sort((a, b) => n[a] - n[b])[0]; if (c === undefined) throw new Error("couleurs : " + k); TEINTES[k] = c; n[c]++; }
  for (const k in V) for (const v of V[k]) if (TEINTES[k] === TEINTES[v]) throw new Error("même couleur : " + k + " et " + v); }
const FORMES = {}, UNITE = CARTES.europe.cote;   // numéro ISO du pays : sa forme, en unités de la carte d'Europe
for (const [nom, R] of Object.entries(CARTES)) {
  const P = projeter(R.cote), boite = (b) => { const [x0, y1] = P([b[0], b[1]]), [x1, y0] = P([b[2], b[3]]); return [x0, y0, x1, y1]; }, F = boite(R.fond), C = boite(R.cadre).map(Math.round);
  const topo = preparer(lire(`world-atlas/countries-${R.source}.json`), P, R.min), pays = topo.objects.countries, C1 = R.cote, ox = Math.round(F[0]), oy = Math.round(F[1]), c = (l) => l.map(x => coder(x, ox, oy)).filter(Boolean);
  pays.geometries = pays.geometries.filter(g => g.id !== "010");
  const surfaces = (l) => T.feature(topo, T.mergeArcs(topo, l)).geometry.coordinates.flat().flatMap(r => tours(r, C1)).map(r => couperSurface(r.slice(0, -1), F)).filter(r => r.length > 2 && aire(r) >= R.ile), rings = surfaces(pays.geometries);
  // Quand il faut trouver un pays, sa forme est celle qu'on voit sur la carte : fine en Europe, plus simple ailleurs.
  if (nom !== "france") for (const g of pays.geometries) { if (!g.id) continue; const l = T.feature(topo, g).geometry, r = (l.type === "Polygon" ? [l.coordinates] : l.coordinates).flat().flatMap(x => tours(x, C1)).map(x => couperSurface(x.slice(0, -1), nom === "monde" ? F : [0, 0, C1, C1])).filter(x => x.length > 2 && aire(x) >= R.ile);
    const [ex, ey] = [P([-25, 0])[0], P([45, 0])[0]], dedans = r.flat().filter(p => p[0] > ex && p[0] < ey && p[1] > C[1] - 1 && p[1] < C[3] + 1).length > r.flat().length * .6; if (r.length && (nom === "monde" || dedans)) FORMES[g.id] = r.map(x => coder(x.map(p => [p[0] * UNITE / C1, p[1] * UNITE / C1]), 0, 0)).filter(Boolean); }
  const grandes = new Set(rings.flatMap(r => r.map(p => p[0].toFixed(1) + "," + p[1].toFixed(1))));
  const lignes = (f) => T.mesh(topo, pays, f).coordinates.flatMap(l => tours(l, C1)).flatMap(l => bord(l, C1)).flatMap(l => couperLigne(l, F));
  // Les petites îles isolées (à plus de « seul » unités de toute terre dessinée, d'une surface d'au moins « ilot ») sont dessinées aussi,
  // et toujours visibles : on doit pouvoir trouver les Bermudes, l'île d'Yeu ou Stromboli. Leur forme n'est pas allégée.
  const ilots = [], entier = preparer(lire(`world-atlas/countries-${R.source}.json`), P, 0), bas = (r) => [0, 1].flatMap(k => [Math.min(...r.map(p => p[k])), Math.max(...r.map(p => p[k]))]), loin = (a, r) => r.every((p, i) => { const q = r[(i + 1) % r.length], dx = q[0] - p[0], dy = q[1] - p[1], u = Math.max(0, Math.min(1, ((a[0] - p[0]) * dx + (a[1] - p[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(p[0] + u * dx - a[0], p[1] + u * dy - a[1]) > R.seul; }), dedans = (a, r) => r.reduce((d, p, i) => { const q = r[(i + r.length - 1) % r.length]; return (p[1] > a[1]) !== (q[1] > a[1]) && a[0] < (q[0] - p[0]) * (a[1] - p[1]) / (q[1] - p[1]) + p[0] ? !d : d; }, false);
  { const l = entier.objects.countries.geometries.filter(g => g.id !== "010").flatMap(g => { const f = T.feature(entier, g).geometry; return (f.type === "Polygon" ? [f.coordinates] : f.coordinates).map(q => q[0]).flatMap(x => tours(x, C1)).map(x => couperSurface(x.slice(0, -1), F)).filter(x => x.length > 2 && aire(x) >= R.ilot).map(r => ({ r, g })); }).sort((a, b) => aire(b.r) - aire(a.r)), gardes = rings.map(r => ({ r, b: bas(r) }));
    for (const x of l) { const b = bas(x.r), a = [(b[0] + b[1]) / 2, (b[2] + b[3]) / 2]; if (gardes.every(k => k.b[0] > a[0] + R.seul || k.b[1] < a[0] - R.seul || k.b[2] > a[1] + R.seul || k.b[3] < a[1] - R.seul || (loin(a, k.r) && !dedans(a, k.r)))) { ilots.push(x); gardes.push({ r: x.r, b }); } } }
  const sortie = { nom, cote: R.cote, origine: [ox, oy], cadre: C, fond: F.map(Math.round), terre: c(rings), pays: nom === "france" ? c(surfaces(pays.geometries.filter(g => g.id === "250"))) : [], cote_lignes: c(lignes((a, b) => a === b).filter(l => l.some(p => grandes.has(p[0].toFixed(1) + "," + p[1].toFixed(1))))), frontieres: c(lignes((a, b) => a !== b)) };
  if (nom !== "france") {
    const dehors = (g) => { const l = T.feature(topo, g).geometry; return (l.type === "Polygon" ? [l.coordinates] : l.coordinates).map(q => q[0]).flatMap(x => tours(x, C1)).map(x => couperSurface(x.slice(0, -1), F)).filter(x => x.length > 2 && aire(x) >= R.ile); };
    const seuls = new Map(), l = pays.geometries.flatMap(g => dehors(g).map(r => ({ r, t: TEINTES[cle(g)], a: aire(r), s: coder(r, ox, oy) }))).filter(x => x.s).sort((a, b) => b.a - a.a); const point = (r) => r.map(p => p[0].toFixed(1) + "," + p[1].toFixed(1)).sort().join(";"); for (const x of l) seuls.set(point(x.r), x);
    const terres = rings.map(r => [r, coder(r, ox, oy)]).filter(x => x[1]); sortie.teintes = terres.map(([r]) => { const x = seuls.get(point(r)); if (!x) return "-"; x.seul = true; return x.t; }).join("");
    const reste = l.filter(x => !x.seul); sortie.pays = reste.map(x => x.s); sortie.teintes_pays = reste.map(x => x.t).join("");
  }
  // Les lacs et les fleuves : les grands repères.
  const eau = preparer(lire("sane-topojson/dist/world_50m.json"), P, R.min / 3);
  sortie.lacs = c(T.feature(eau, eau.objects.lakes).features.flatMap(f => f.geometry ? (f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates).map(p => p[0]) : []).map(r => couperSurface(r.slice(0, -1), F)).filter(r => r.length > 2 && aire(r) >= R.ile * 8));
  sortie.fleuves = R.fleuves ? c(T.feature(eau, eau.objects.rivers).features.flatMap(f => f.geometry ? (f.geometry.type === "LineString" ? [f.geometry.coordinates] : f.geometry.coordinates) : []).flatMap(l => couperLigne(l, F))) : [];
  // En dernier dans « terre » et « cote_lignes », pour que le téléphone sache lesquelles montrer même toutes petites.
  { const l = ilots.map(x => ({ ...x, s: coder(x.r, ox, oy) })).filter(x => x.s); sortie.ilots = l.length; sortie.terre.push(...l.map(x => x.s)); sortie.cote_lignes.push(...l.map(x => coder([...x.r, x.r[0]], ox, oy))); if (nom === "france") sortie.pays.push(...l.filter(x => x.g.id === "250").map(x => x.s)); else sortie.teintes += l.map(x => TEINTES[cle(x.g)]).join(""); }
  const f = path.join(__dirname, nom + ".json"); fs.writeFileSync(f, JSON.stringify(sortie)); console.log(nom, (fs.statSync(f).size / 1024).toFixed(0) + " ko", Object.fromEntries(["terre", "pays", "cote_lignes", "frontieres", "lacs", "fleuves"].map(k => [k, sortie[k].length])), sortie.ilots + " îlots : " + ilots.map(x => x.g.properties.name).join(", ").slice(0, 900));
}
{ const f = path.join(__dirname, "pays.json"); fs.writeFileSync(f, JSON.stringify({ cote: UNITE, formes: FORMES })); console.log("pays", (fs.statSync(f).size / 1024).toFixed(0) + " ko", Object.keys(FORMES).length); }
