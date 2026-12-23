// Mini-jeu « Mots cachés » : moteur (tirage d'une série, jugement d'une sélection, records, trophées). Aucune XP, aucun lien avec la grille du jour.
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

  const BADGES = [
    { id: "oeil", nom: "Œil perçant", icone: "🔍", description: "Faire 6/6 dans une série." },
    { id: "sans_filet", nom: "Sans filet", icone: "🎯", description: "Faire 6/6 sans demander un seul indice." },
    { id: "trois_parfaites", nom: "Chasseur de mots", icone: "🏹", description: "Faire 6/6 dans trois séries." },
    { id: "cinquante", nom: "Cinquante trouvés", icone: "🧺", description: "Trouver 50 mots cachés." },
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
      dernieres: Array.isArray(e.dernieres) ? e.dernieres : [] };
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

  // Texte à partager : le score et une ligne de pastilles (✅ trouvé, 💡 trouvé avec l'indice, ❌ raté). Aucun mot n'y figure.
  function textePartage(reponses, total) {
    const score = reponses.filter(r => r && r.juste).length;
    return `QUOTIDIEN · Mots cachés : ${score}/${total}\n${reponses.map(r => !r || !r.juste ? "❌" : r.indice ? "💡" : "✅").join("")}`;
  }

  window.QuotidienCaches = { BANQUE, THEMES, TAILLE_SERIE, MIN_LETTRES, COMPOSITION, BADGES, sansAccents, position, decouper, juger, tirerSerie, lire, enregistrerSerie, textePartage, aleatoire };
})();
