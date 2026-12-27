// Mini-jeu « Mots cachés » : moteur de ses deux modes. « Le mot dans le mot » (tirage d'une série, jugement d'une sélection) et
// « La grille » (un carré de lettres mélangées où se cachent 6 mots d'un thème). Records, trophées. Aucune XP, aucun lien avec la grille du jour.
// La banque (caches.json → caches_banque.js) est éditoriale et vérifiée par verifier_caches.py : rien n'est généré à la volée.
// Règle des accents : ils ne comptent pas (É = E, Ç = C). Les lettres sont montrées sans accent ; le mot caché se lit lettre par lettre, d'un seul tenant.
(function () {
  const BANQUE = window.QUOTIDIEN_CACHES || { version: 0, themes: [], questions: [] };
  const TAILLE_SERIE = 6;
  const MIN_LETTRES = 3; // aucun mot caché ne fait moins de 3 lettres (vérifié par verifier_caches.py)
  // Composition d'une série : 2 faciles, 2 moyennes, 2 difficiles, dans cet ordre (la difficulté monte).
  const COMPOSITION = ["facile", "facile", "moyen", "moyen", "difficile", "difficile"];
  const THEMES = {}; (BANQUE.themes || []).forEach(t => { THEMES[t.id] = t; });

  const sansAccents = (t) => String(t).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
  // Place du mot caché dans le mot hôte : { debut, fin } (indices des lettres, fin comprise), ou null.
  function position(q) {
    const m = sansAccents(q.mot), c = sansAccents(q.cache), i = m.indexOf(c);
    return i < 0 ? null : { debut: i, fin: i + c.length - 1 };
  }
  // Le mot hôte coupé en trois, avec ses accents : ce qui précède, la partie cachée, ce qui suit.
  function decouper(q) {
    const p = position(q); if (!p) return { avant: q.mot, dedans: "", apres: "" };
    return { avant: q.mot.slice(0, p.debut), dedans: q.mot.slice(p.debut, p.fin + 1), apres: q.mot.slice(p.fin + 1) };
  }
  // Juge une sélection (deux lettres touchées, dans n'importe quel ordre) : juste seulement si c'est exactement la place du mot caché.
  function juger(q, a, b) {
    const p = position(q), d = Math.min(a, b), f = Math.max(a, b);
    return { juste: !!p && d === p.debut && f === p.fin, debut: d, fin: f, choix: sansAccents(q.mot).slice(d, f + 1) };
  }

  function aleatoire(graine) { // mulberry32 : même graine → même série (utile aux tests)
    let a = graine >>> 0;
    return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  // Tire une série : les questions jamais vues d'abord ; dans une même série, autant que possible, ni deux fois le même thème ni deux fois le même mot caché.
  function tirerSerie(vues, graine) {
    const rnd = aleatoire(graine == null ? (Math.random() * 2 ** 32) >>> 0 : graine);
    const dejaVues = new Set(vues || []), prises = new Set(), themes = new Set(), caches = new Set();
    const serie = [];
    for (const niv of COMPOSITION) {
      const du = BANQUE.questions.filter(q => q.difficulte === niv && !prises.has(q.id) && !caches.has(sansAccents(q.cache)) && THEMES[q.theme] && position(q));
      const neuves = du.filter(q => !dejaVues.has(q.id));
      const base = neuves.length ? neuves : du;
      const varie = base.filter(q => !themes.has(q.theme));
      const pool = varie.length ? varie : base;
      if (!pool.length) continue;
      const q = pool[Math.floor(rnd() * pool.length)], t = THEMES[q.theme], p = position(q);
      prises.add(q.id); themes.add(q.theme); caches.add(sansAccents(q.cache));
      serie.push({ id: q.id, theme: q.theme, themeNom: t.nom, icone: t.icone, question: t.question, mot: q.mot, cache: q.cache,
        difficulte: q.difficulte, note: q.note || "", lettres: sansAccents(q.mot), debut: p.debut, fin: p.fin });
    }
    return serie;
  }

  // ---------- Mode « La grille » ----------
  // Un carré de 8 × 8 lettres. Six mots d'un même thème y sont posés, dans quatre sens de lecture : → ↓ ↘ ↗ (jamais à l'envers).
  // Les cases libres reçoivent des lettres tirées selon leur fréquence en français. Rien n'est stocké : la grille se fabrique
  // au moment de jouer, à partir d'une graine (même graine → même grille), puis elle est contrôlée avant d'être rendue :
  // chaque mot à trouver s'y lit une seule fois (dans les huit directions), aucun autre mot du thème ne s'y lit (sauf
  // à l'intérieur d'un mot à trouver : OURS dans SOURIS), et le remplissage n'a formé aucun mot grossier.
  const COTE = 8, MOTS_GRILLE = 6;
  const SENS = [[0, 1], [1, 0], [1, 1], [-1, 1]];
  const HUIT = SENS.concat(SENS.map(([a, b]) => [-a, -b]));
  const URNE = "EEEEEEEEEEEEEEEAAAAAAAAIIIIIIISSSSSSSNNNNNNNRRRRRRRTTTTTTTOOOOOLLLLLUUUUUUDDDDCCCMMMPPPGGBBVVHHFFQYXJKWZ";
  const INTERDITS = ["CUL", "CON", "PUTE", "BITE", "NIQUE", "MERDE", "SALOP", "PEDE", "ENCUL", "CHIE", "PISSE", "ZOB", "NAZI", "VIOL", "SEXE", "ANUS", "PENIS", "VAGIN", "NEGRE", "PINE", "COUILLE", "FION", "GOUINE", "BAISE", "SUCE"];
  const melanger = (liste, rnd) => { const t = liste.slice(); for (let i = t.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [t[i], t[j]] = [t[j], t[i]]; } return t; };
  const envers = (w) => w.split("").reverse().join("");
  // Combien de fois « w » se lit dans la grille « g » (64 lettres), toutes directions confondues. Un palindrome (KAYAK) compte deux fois par place.
  function compter(g, w) {
    let n = 0;
    for (let l = 0; l < COTE; l++) for (let c = 0; c < COTE; c++) for (const [dl, dc] of HUIT) {
      let k = 0;
      for (; k < w.length; k++) { const y = l + dl * k, x = c + dc * k; if (y < 0 || x < 0 || y >= COTE || x >= COTE || g[y * COTE + x] !== w[k]) break; }
      if (k === w.length) n++;
    }
    return n;
  }
  const motsDeGrille = (t) => (t && Array.isArray(t.mots) ? t.mots : []).map(m => ({ mot: m, lettres: sansAccents(m) })).filter(m => /^[A-Z]{3,8}$/.test(m.lettres));
  const THEMES_GRILLE = (BANQUE.themes || []).filter(t => motsDeGrille(t).length >= 12);
  // Six mots du thème : un seul mot de 3 lettres et un seul de 8 au plus, et aucun qui se lise dans un autre (POIRE dans POIREAU), à l'endroit ou à l'envers.
  function choisirMots(theme, rnd) {
    const pris = [];
    for (const m of melanger(motsDeGrille(theme), rnd)) {
      if (pris.length === MOTS_GRILLE) break;
      const n = m.lettres.length;
      if ((n === 3 || n === 8) && pris.some(p => p.lettres.length === n)) continue;
      if (pris.some(p => [m.lettres, envers(m.lettres)].some(w => p.lettres.includes(w) || w.includes(p.lettres)))) continue;
      pris.push(m);
    }
    return pris;
  }
  // Pose les mots, les plus longs d'abord ; deux mots peuvent se croiser sur une lettre commune. Les sens tournent pour qu'ils soient variés.
  function poser(mots, rnd) {
    const g = new Array(COTE * COTE).fill(""), places = [], sens = melanger(SENS, rnd);
    const ordre = mots.slice().sort((a, b) => b.lettres.length - a.lettres.length);
    for (let i = 0; i < ordre.length; i++) {
      const w = ordre[i].lettres; let fait = false;
      for (let essai = 0; essai < 300 && !fait; essai++) {
        const [dl, dc] = essai < 80 ? sens[i % 4] : SENS[Math.floor(rnd() * 4)];
        const l = Math.floor(rnd() * COTE), c = Math.floor(rnd() * COTE), yf = l + dl * (w.length - 1), xf = c + dc * (w.length - 1);
        if (yf < 0 || yf >= COTE || xf < 0 || xf >= COTE) continue;
        let libre = true;
        for (let k = 0; k < w.length && libre; k++) { const v = g[(l + dl * k) * COTE + c + dc * k]; if (v && v !== w[k]) libre = false; }
        if (!libre) continue;
        for (let k = 0; k < w.length; k++) g[(l + dl * k) * COTE + c + dc * k] = w[k];
        places.push({ mot: ordre[i].mot, lettres: w, l, c, dl, dc }); fait = true;
      }
      if (!fait) return null;
    }
    return { g, places };
  }
  // Combien de fois « w » se lit à l'intérieur des mots posés eux-mêmes (OURS dans SOURIS), à l'endroit ou à l'envers : ces lectures-là sont permises.
  const fois = (c, w) => { let n = 0, i = -1; while ((i = c.indexOf(w, i + 1)) >= 0) n++; return n; };
  const dedans = (places, w) => places.reduce((n, p) => n + fois(p.lettres, w) + fois(p.lettres, envers(w)), 0);
  function grilleValable(g, base, places, autres) {
    if (places.some(p => compter(g, p.lettres) !== (p.lettres === envers(p.lettres) ? 2 : 1))) return false;
    if (autres.some(w => compter(g, w) !== dedans(places, w))) return false;
    return INTERDITS.every(w => compter(g, w) === compter(base, w));
  }
  // Fabrique la grille d'un thème. Renvoie { theme, themeNom, icone, cote, lettres (64), mots: [{ mot, lettres, l, c, dl, dc }] }, ou null si le thème n'a pas assez de mots.
  function creerGrille(themeId, graine) {
    const theme = THEMES_GRILLE.find(t => t.id === themeId); if (!theme) return null;
    const rnd = aleatoire(graine == null ? (Math.random() * 2 ** 32) >>> 0 : graine);
    for (let tour = 0; tour < 200; tour++) {
      const mots = choisirMots(theme, rnd); if (mots.length < MOTS_GRILLE) continue;
      const pose = poser(mots, rnd); if (!pose) continue;
      const choisis = new Set(mots.map(m => m.lettres)), autres = motsDeGrille(theme).map(m => m.lettres).filter(w => !choisis.has(w));
      for (let r = 0; r < 30; r++) {
        const g = pose.g.map(v => v || URNE[Math.floor(rnd() * URNE.length)]);
        if (!grilleValable(g, pose.g, pose.places, autres)) continue;
        return { theme: theme.id, themeNom: theme.nom, icone: theme.icone, cote: COTE, lettres: g.join(""),
          mots: pose.places.slice().sort((a, b) => a.lettres < b.lettres ? -1 : 1) };
      }
    }
    return null;
  }
  // L'indice d'un mot de la grille (« Le roi de la savane » pour LION), pour jouer sans la liste des mots.
  const indiceGrille = (themeId, mot) => { const t = THEMES[themeId]; return (t && t.indices && t.indices[mot]) || ""; };
  // Le thème de la prochaine grille : un thème pas encore joué tant qu'il en reste.
  function choisirTheme(dejaJoues, graine) {
    const rnd = aleatoire(graine == null ? (Math.random() * 2 ** 32) >>> 0 : graine), vus = new Set(dejaJoues || []);
    const neufs = THEMES_GRILLE.filter(t => !vus.has(t.id)), pool = neufs.length ? neufs : THEMES_GRILLE;
    return pool.length ? pool[Math.floor(rnd() * pool.length)].id : null;
  }
  // Les cases d'un trait tiré de la case a à la case b (numéros de 0 à 63), s'il est droit : ligne, colonne ou diagonale. Sinon null.
  function chemin(a, b) {
    const la = Math.floor(a / COTE), ca = a % COTE, dl = Math.floor(b / COTE) - la, dc = b % COTE - ca;
    if (dl !== 0 && dc !== 0 && Math.abs(dl) !== Math.abs(dc)) return null;
    const n = Math.max(Math.abs(dl), Math.abs(dc)), sl = Math.sign(dl), sc = Math.sign(dc);
    return Array.from({ length: n + 1 }, (_, k) => (la + sl * k) * COTE + ca + sc * k);
  }
  // Pendant un glissé : la case d'arrivée ramenée sur la droite la plus proche du doigt (ligne, colonne ou diagonale partant de a).
  function aimanter(a, b) {
    if (a === b || chemin(a, b)) return b;
    const la = Math.floor(a / COTE), ca = a % COTE, dl = Math.floor(b / COTE) - la, dc = b % COTE - ca;
    let mieux = null, score = -Infinity;
    for (const [sl, sc] of HUIT) { const v = (dl * sl + dc * sc) / Math.hypot(sl, sc); if (v > score) { score = v; mieux = [sl, sc]; } }
    let n = Math.max(1, Math.round((dl * mieux[0] + dc * mieux[1]) / (mieux[0] * mieux[0] + mieux[1] * mieux[1]))); // longueur : le doigt projeté sur cette droite
    while (n > 0 && (la + mieux[0] * n < 0 || la + mieux[0] * n >= COTE || ca + mieux[1] * n < 0 || ca + mieux[1] * n >= COTE)) n--;
    return (la + mieux[0] * n) * COTE + ca + mieux[1] * n;
  }
  const casesDuMot = (m) => Array.from({ length: m.lettres.length }, (_, k) => (m.l + m.dl * k) * COTE + m.c + m.dc * k);
  // Juge un trait de a à b : { aligne, cases, mot } où mot est le rang du mot entouré dans grille.mots (-1 si ce n'en est pas un). Le sens du geste ne compte pas.
  function jugerGrille(grille, a, b) {
    const ch = chemin(a, b); if (!ch) return { aligne: false, cases: [a], mot: -1 };
    const mot = grille.mots.findIndex(m => { const cs = casesDuMot(m), d = cs[0], f = cs[cs.length - 1]; return (d === a && f === b) || (d === b && f === a); });
    return { aligne: true, cases: ch, mot };
  }
  // « 48 s », « 1 min 12 s », « 2 min »
  const duree = (s) => { s = Math.max(0, Math.round(s)); const m = Math.floor(s / 60), r = s % 60; return m ? `${m} min${r ? ` ${r} s` : ""}` : `${r} s`; };

  const BADGES = [
    { id: "oeil", nom: "Œil perçant", icone: "🔍", description: "Faire 6/6 dans une série." },
    { id: "sans_filet", nom: "Sans filet", icone: "🎯", description: "Faire 6/6 sans demander un seul indice." },
    { id: "trois_parfaites", nom: "Chasseur de mots", icone: "🏹", description: "Faire 6/6 dans trois séries." },
    { id: "cinquante", nom: "Cinquante trouvés", icone: "🧺", description: "Trouver 50 mots cachés." },
    { id: "grille", nom: "Grille nettoyée", icone: "🧹", description: "Finir une grille de lettres." },
    { id: "eclair", nom: "Coup d'œil éclair", icone: "⏱️", description: "Finir une grille de lettres en moins d'une minute." },
  ];
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  };
  const cle = (profil) => "quotidien_caches_" + profil;
  function lire(profil) {
    let e = store.get(cle(profil)); if (!e || typeof e !== "object" || Array.isArray(e)) e = {}; // contenu inattendu : on repart de zéro
    if (!e.badges || typeof e.badges !== "object" || Array.isArray(e.badges)) e.badges = {};
    return { series: e.series | 0, meilleur: e.meilleur == null ? null : e.meilleur | 0, parfaites: e.parfaites | 0,
      bonnes: e.bonnes | 0, repondues: e.repondues | 0, indices: e.indices | 0, vues: Array.isArray(e.vues) ? e.vues : [], badges: e.badges,
      dernieres: Array.isArray(e.dernieres) ? e.dernieres : [],
      grilles: e.grilles | 0, meilleurTemps: e.meilleurTemps > 0 ? Math.round(e.meilleurTemps) : null, themesGrille: Array.isArray(e.themesGrille) ? e.themesGrille : [] };
  }
  // partie = { score, total, ids, indices } ; renvoie { nouveauRecord, badges, etat }
  function enregistrerSerie(profil, partie) {
    const e = lire(profil), date = new Date().toISOString(), indices = partie.indices | 0;
    e.series++; e.bonnes += partie.score; e.repondues += partie.total; e.indices += indices;
    const nouveauRecord = e.meilleur == null || partie.score > e.meilleur;
    if (nouveauRecord) e.meilleur = partie.score;
    const parfaite = partie.score === partie.total && partie.total === TAILLE_SERIE;
    if (parfaite) e.parfaites++;
    e.vues = Array.from(new Set(e.vues.concat(partie.ids)));
    // Quand toutes les questions d'un niveau ont été vues, le tour de ce niveau recommence (elles peuvent revenir).
    for (const niv of new Set(COMPOSITION)) {
      const ids = BANQUE.questions.filter(q => q.difficulte === niv).map(q => q.id);
      if (ids.length && ids.every(id => e.vues.includes(id))) e.vues = e.vues.filter(id => !ids.includes(id));
    }
    e.dernieres = [{ score: partie.score, total: partie.total, indices, date }].concat(e.dernieres).slice(0, 10);
    const gagnes = [];
    const gagner = (id) => { if (!e.badges[id]) { e.badges[id] = date; gagnes.push(BADGES.find(b => b.id === id)); } };
    if (parfaite) gagner("oeil");
    if (parfaite && !indices) gagner("sans_filet");
    if (e.parfaites >= 3) gagner("trois_parfaites");
    if (e.bonnes >= 50) gagner("cinquante");
    store.set(cle(profil), e);
    return { nouveauRecord, badges: gagnes, etat: e };
  }

  // Une grille finie. partie = { theme, duree_s } ; renvoie { nouveauRecord, badges, etat }. Le record est le temps le plus court.
  function enregistrerGrille(profil, partie) {
    const e = lire(profil), date = new Date().toISOString(), t = Math.max(1, Math.round(partie.duree_s));
    e.grilles++;
    const nouveauRecord = e.meilleurTemps == null || t < e.meilleurTemps;
    if (nouveauRecord) e.meilleurTemps = t;
    e.themesGrille = Array.from(new Set(e.themesGrille.concat([partie.theme])));
    if (THEMES_GRILLE.every(th => e.themesGrille.includes(th.id))) e.themesGrille = []; // tous les thèmes joués : le tour recommence
    e.dernieres = [{ grille: true, theme: partie.theme, duree_s: t, date }].concat(e.dernieres).slice(0, 10);
    const gagnes = [];
    const gagner = (id) => { if (!e.badges[id]) { e.badges[id] = date; gagnes.push(BADGES.find(b => b.id === id)); } };
    gagner("grille");
    if (t < 60) gagner("eclair");
    store.set(cle(profil), e);
    return { nouveauRecord, badges: gagnes, etat: e };
  }
  const textePartageGrille = (themeNom, nb, duree_s, indices) => `QUOTIDIEN · Mots cachés, la grille « ${themeNom} »${indices ? ", avec les indices seulement" : ""} : ${nb} mots débusqués en ${duree(duree_s)}`;

  // Texte à partager : le score et une ligne de pastilles (✅ trouvé, 💡 trouvé avec l'indice, ❌ raté). Aucun mot n'y figure.
  function textePartage(reponses, total) {
    const score = reponses.filter(r => r && r.juste).length;
    return `QUOTIDIEN · Mots cachés : ${score}/${total}\n${reponses.map(r => !r || !r.juste ? "❌" : r.indice ? "💡" : "✅").join("")}`;
  }

  window.QuotidienCaches = { BANQUE, THEMES, TAILLE_SERIE, MIN_LETTRES, COMPOSITION, BADGES, sansAccents, position, decouper, juger, tirerSerie, lire, enregistrerSerie, textePartage, aleatoire,
    COTE, MOTS_GRILLE, SENS, THEMES_GRILLE, INTERDITS, compter, motsDeGrille, creerGrille, indiceGrille, choisirTheme, chemin, aimanter, casesDuMot, jugerGrille, enregistrerGrille, textePartageGrille, duree };
})();
