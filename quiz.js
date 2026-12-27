// Quiz éclair : ce que l'accueil et l'écran du jeu ont besoin de savoir avant même de l'ouvrir. Règles chiffrées, familles
// de thèmes, équipes, bilan de fin de partie, et mémoire locale. Aucune question ici : elles viennent du serveur, une par
// une (sql/2026-12-27_quiz_eclair.sql), et la réponse seulement une fois la manche finie.
(function (G) {
  "use strict";
  const MIN = 2, MAX = 12, MANCHES = [7, 12, 18], MAX_REPONSE = 60;
  const FAMILLES = [
    { id: "scolaire", nom: "Scolaire", ico: "🎒", aide: "ce qu'on apprend en classe" },
    { id: "loisir", nom: "Loisirs", ico: "🎬", aide: "sport, écrans, musique, cuisine" },
    { id: "mature", nom: "Mature", ico: "🍷", aide: "la vie d'adulte" },
    { id: "improbable", nom: "Improbable", ico: "🦥", aide: "ce que personne ne révise" },
  ];
  const EQUIPES = [{ nom: "Citrons", ico: "🍋" }, { nom: "Fraises", ico: "🍓" }, { nom: "Kiwis", ico: "🥝" }, { nom: "Myrtilles", ico: "🫐" }];
  const famille = (id) => FAMILLES.find(x => x.id === id) || { id, nom: "", ico: "❓", aide: "" };
  // Ce que vaut une bonne réponse. Même calcul que _qz_corriger : la moitié avec l'aide, arrondie au-dessus ; double à la dernière manche.
  const vaut = (note, aide, double) => (aide ? Math.ceil(note / 2) : note) * (double ? 2 : 1);

  // ---------- Bilan d'une partie ----------
  // histo : une ligne par manche jouée { m, g: "theme" | "nombre", t, i, f, n: note, j: juste, a: aide, p: points }.
  function bilan(histo) {
    const l = (histo || []).filter(x => x.g === "theme" && x.n), justes = l.filter(x => x.j), somme = (a) => a.reduce((s, x) => s + x, 0);
    const b = { nb: l.length, justes: justes.length, moyenne: l.length ? somme(l.map(x => x.n)) / l.length : 0, coup: justes.reduce((m, x) => !m || x.n > m.n ? x : m, null), profil: null };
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
    const l = camps.map(c => ({ camp: c.camp, b: bilan(c.histo) })).filter(x => x.b.nb >= 3), r = [];
    const seul = (f, titre, ico, dire) => { const t = l.map(x => ({ x, v: f(x) })).filter(y => y.v != null).sort((a, b) => b.v - a.v); if (t.length > 1 && t[0].v > t[1].v) r.push({ camp: t[0].x.camp, titre, ico, detail: dire(t[0].x.b) }); };
    const dix = (n) => String(Math.round(n * 10) / 10).replace(".", ",");
    seul(x => x.b.moyenne, "Le plus culotté", "🔥", b => `note moyenne : ${dix(b.moyenne)}`);
    seul(x => x.b.justes ? x.b.justes / x.b.nb : null, "Le plus fiable", "🎯", b => `${b.justes} sur ${b.nb}`);
    seul(x => x.b.coup ? x.b.coup.n : null, "Le plus beau coup", "💥", b => `un ${b.coup.n} réussi : ${b.coup.t}`);
    return r;
  }

  // ---------- Mémoire locale : salons, partie seul en cours, réglages et records de cet appareil ----------
  const cleMem = (profil) => "quotidien_quiz_" + profil, code = (x) => x && typeof x.code === "string";
  const familles = (l) => { const f = Array.isArray(l) ? FAMILLES.map(x => x.id).filter(x => l.includes(x)) : []; return f.length ? f : FAMILLES.map(x => x.id); };
  function memoire(profil) {
    let e = null; try { e = JSON.parse(localStorage.getItem(cleMem(profil))); } catch (x) {}
    e = e && typeof e === "object" ? e : {}; const s = e.seul || {}, records = {};
    MANCHES.forEach(n => { const v = e.records && e.records[n]; if (Number.isInteger(v) && v > 0) records[n] = v; const c = e.records && e.records[n + "c"]; if (Number.isInteger(c) && c > 0) records[n + "c"] = c; });   // « 7c » : record sur 7 manches avec les 4 choix
    return { salons: Array.isArray(e.salons) ? e.salons.filter(code) : [], solo: code(e.solo) ? e.solo : null, parties: Number.isInteger(e.parties) ? e.parties : 0, records, seul: { manches: MANCHES.includes(s.manches) ? s.manches : MANCHES[0], familles: familles(s.familles), calme: !!s.calme, choix: !!s.choix } };
  }
  const ecrire = (profil, f) => { const e = memoire(profil); f(e); try { localStorage.setItem(cleMem(profil), JSON.stringify(e)); } catch (x) {} return e; };
  const memoriserSalon = (profil, s) => ecrire(profil, e => { e.salons = [{ code: s.code, titre: s.titre || s.code }].concat(e.salons.filter(x => x.code !== s.code)).slice(0, 8); });
  const memoriserSolo = (profil, s) => ecrire(profil, e => { e.solo = s; });
  const oublierSalon = (profil, c) => ecrire(profil, e => { e.salons = e.salons.filter(x => x.code !== c); if (e.solo && e.solo.code === c) e.solo = null; });
  const cleRecord = (manches, choix) => manches + (choix ? "c" : "");
  const reglerSeul = (profil, r) => ecrire(profil, e => { Object.assign(e.seul, r); });
  // Fin d'une partie seul : vrai si le record de cette longueur est battu.
  function noterSolo(profil, manches, points) { let neuf = false; ecrire(profil, e => { e.parties++; if (points > (e.records[manches] || 0)) { neuf = !!e.records[manches]; e.records[manches] = points; } }); return neuf; }

  G.QuotidienQuiz = { MIN, MAX, MANCHES, MAX_REPONSE, FAMILLES, EQUIPES, famille, vaut, bilan, distinctions, memoire, memoriserSalon, memoriserSolo, oublierSalon, reglerSeul, cleRecord, noterSolo };
})(typeof window !== "undefined" ? window : globalThis);
