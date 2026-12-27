// Quiz éclair : ce que l'accueil et l'écran du jeu ont besoin de savoir avant même de l'ouvrir. Règles chiffrées, familles
// de thèmes, équipes, bilan de fin de partie, et mémoire locale. Aucune question ici : elles viennent du serveur, une par
// une (sql/2026-12-27_quiz_eclair.sql), et la réponse seulement une fois la manche finie.
(function (G) {
  "use strict";
  const MIN = 2, MAX = 12, MANCHES = [7, 12, 18], MAX_REPONSE = 60;
  const FAMILLES = [
    { id: "scolaire", nom: "Histoire et géo", ico: "🎒", aide: "histoire, géographie, langue française" },
    { id: "science", nom: "Sciences et éco", ico: "🔬", aide: "sciences, maths, économie" },
    { id: "culture", nom: "Culture", ico: "🎬", aide: "cinéma, séries, musique, art, livres" },
    { id: "actu", nom: "Actu", ico: "📰", aide: "ce qui s'est passé ces dernières années" },
    { id: "loisir", nom: "Loisirs", ico: "⚽", aide: "sport, jeux, cuisine, voyages" },
    { id: "mature", nom: "Mature", ico: "🍷", aide: "la vie d'adulte" },
    { id: "improbable", nom: "Improbable", ico: "🦥", aide: "ce que personne ne révise" },
  ];
  const EQUIPES = [{ nom: "Citrons", ico: "🍋" }, { nom: "Fraises", ico: "🍓" }, { nom: "Kiwis", ico: "🥝" }, { nom: "Myrtilles", ico: "🫐" }];
  // Au programme : tout mélangé, ou seulement des manches éclair (cinq drapeaux ou cinq capitales à la suite).
  const JEUX = [{ id: "tout", nom: "Tout mélangé", ico: "🧠" }, { id: "drapeaux", nom: "Que des drapeaux", ico: "🚩" }, { id: "capitales", nom: "Que des capitales", ico: "🏛️" }];
  const famille = (id) => FAMILLES.find(x => x.id === id) || (id === "eclair" ? { id, nom: "Manche éclair", ico: "⚡", aide: "" } : null) || { id, nom: "", ico: "❓", aide: "" };
  // Jusqu'à cette note, quatre réponses au choix ; au-dessus, il faut l'écrire (le serveur décide, _qz_vue).
  const CHOIX_MAX = 5;
  // Ce que vaut une bonne réponse, sans le point du plus rapide. Même calcul que _qz_points : double à la dernière manche.
  const vaut = (note, double) => note * (double ? 2 : 1);

  // ---------- Bilan d'une partie ----------
  // histo : une ligne par manche jouée { m, g: "theme" | "nombre" | "eclair", t, i, f, n: note, j: juste, v: le plus rapide, p: points,
  // b: bonnes réponses sur cinq (éclair) }.
  function bilan(histo) {
    const l = (histo || []).filter(x => x.g === "theme" && x.n), justes = l.filter(x => x.j), somme = (a) => a.reduce((s, x) => s + x, 0);
    const b = { nb: l.length, justes: justes.length, moyenne: l.length ? somme(l.map(x => x.n)) / l.length : 0, coup: justes.reduce((m, x) => !m || x.n > m.n ? x : m, null), profil: null }, e = (histo || []).filter(x => x.g === "eclair"); b.eclairs = e.length * 5; b.vus = somme(e.map(x => x.b | 0));
    if (l.length >= 4) {
      const r = b.justes / b.nb;
      b.profil = r >= 0.75 && b.moyenne <= 5 ? { ico: "🐢", nom: "Prudent", texte: "Tu réussis presque tout : tu peux viser plus haut." }
        : r >= 0.6 && b.moyenne > 5 ? { ico: "🎯", nom: "Lucide", texte: "Tu te notes haut et tu assumes." }
        : r < 0.4 && b.moyenne >= 6 ? { ico: "🚀", nom: "Téméraire", texte: "Tu vises haut, parfois un peu trop." }
        : r < 0.4 ? { ico: "🌱", nom: "En rodage", texte: "Les thèmes n'étaient pas pour toi cette fois." }
        : { ico: "⚖️", nom: "Équilibré", texte: "Tes notes collent à peu près à ce que tu sais." };
    }
    return b;
  }
  // Les distinctions d'une partie à plusieurs : une par titre, jamais à égalité, jamais sans raison.
  function distinctions(camps) {
    const l = camps.map(c => ({ camp: c.camp, b: bilan(c.histo) })), r = [];
    const seul = (f, titre, ico, dire, assez = x => x.b.nb >= 3) => { const t = l.filter(assez).map(x => ({ x, v: f(x) })).filter(y => y.v != null).sort((a, b) => b.v - a.v); if (t.length > 1 && t[0].v > t[1].v) r.push({ camp: t[0].x.camp, titre, ico, detail: dire(t[0].x.b) }); };
    const dix = (n) => String(Math.round(n * 10) / 10).replace(".", ",");
    seul(x => x.b.moyenne, "Le plus culotté", "🔥", b => `note moyenne : ${dix(b.moyenne)}`);
    seul(x => x.b.justes ? x.b.justes / x.b.nb : null, "Le plus fiable", "🎯", b => `${b.justes} sur ${b.nb}`);
    seul(x => x.b.coup ? x.b.coup.n : null, "Le plus beau coup", "💥", b => `un ${b.coup.n} réussi : ${b.coup.t}`);
    seul(x => x.b.vus || null, "Le globe-trotteur", "🌍", b => `${b.vus} bonnes réponses en manche éclair`, x => x.b.eclairs >= 5);
    return r;
  }

  // ---------- Mémoire locale : salons, partie seul en cours, réglages et records de cet appareil ----------
  const cleMem = (profil) => "quotidien_quiz_" + profil, code = (x) => x && typeof x.code === "string";
  const familles = (l) => { const f = Array.isArray(l) ? FAMILLES.map(x => x.id).filter(x => l.includes(x)) : []; return f.length ? f : FAMILLES.map(x => x.id); };
  function memoire(profil) {
    let e = null; try { e = JSON.parse(localStorage.getItem(cleMem(profil))); } catch (x) {}
    e = e && typeof e === "object" ? e : {}; const s = e.seul || {}, records = {};
    MANCHES.forEach(n => ["", "d", "k"].forEach(x => { const v = e.records && e.records[n + x]; if (Number.isInteger(v) && v > 0) records[n + x] = v; }));   // « 7d » : record sur 7 séries, que des drapeaux ; « 7k » : que des capitales
    return { salons: Array.isArray(e.salons) ? e.salons.filter(code) : [], solo: code(e.solo) ? e.solo : null, parties: Number.isInteger(e.parties) ? e.parties : 0, records, seul: { manches: MANCHES.includes(s.manches) ? s.manches : MANCHES[0], jeu: JEUX.some(x => x.id === s.jeu) ? s.jeu : "tout", familles: familles(s.familles), calme: !!s.calme } };
  }
  const ecrire = (profil, f) => { const e = memoire(profil); f(e); try { localStorage.setItem(cleMem(profil), JSON.stringify(e)); } catch (x) {} return e; };
  const memoriserSalon = (profil, s) => ecrire(profil, e => { e.salons = [{ code: s.code, titre: s.titre || s.code }].concat(e.salons.filter(x => x.code !== s.code)).slice(0, 8); });
  const memoriserSolo = (profil, s) => ecrire(profil, e => { e.solo = s; });
  const oublierSalon = (profil, c) => ecrire(profil, e => { e.salons = e.salons.filter(x => x.code !== c); if (e.solo && e.solo.code === c) e.solo = null; });
  const cleRecord = (manches, jeu) => manches + (jeu === "drapeaux" ? "d" : jeu === "capitales" ? "k" : "");
  const reglerSeul = (profil, r) => ecrire(profil, e => { Object.assign(e.seul, r); });
  // Fin d'une partie seul : vrai si le record de cette longueur est battu.
  function noterSolo(profil, manches, points) { let neuf = false; ecrire(profil, e => { e.parties++; if (points > (e.records[manches] || 0)) { neuf = !!e.records[manches]; e.records[manches] = points; } }); return neuf; }

  G.QuotidienQuiz = { MIN, MAX, MANCHES, MAX_REPONSE, FAMILLES, JEUX, EQUIPES, CHOIX_MAX, famille, vaut, bilan, distinctions, memoire, memoriserSalon, memoriserSolo, oublierSalon, reglerSeul, cleRecord, noterSolo };
})(typeof window !== "undefined" ? window : globalThis);
