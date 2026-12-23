// Base simulée de SZPAKI entre amis : reproduit sql/2026-12-23_szpaki.sql pour tests/serveur_test.js.
// Les vraies fonctions SQL sont vérifiées à part, sur un Postgres en mémoire, par tests/test_szpaki_sql.js.
// Ici les règles sont celles de szpaki.js (le fichier SQL lui est comparé coup par coup) ; les scores sortent en
// sixièmes de point, comme du vrai serveur.
const fs = require("fs"), path = require("path"), vm = require("vm");
const SZ = (() => { const w = {}; vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "szpaki.js"), "utf8"), vm.createContext({ window: w, localStorage: { getItem: () => null, setItem() {} } })); return w.QuotidienSzpaki; })();
module.exports = ({ db, F, t, maintenant, amJ, amLien, amBloque, avecAvatar, nid, pseudoOk }) => {
  db.sz_salons = []; db.sz_membres = [];
  let seq = 0;
  const ici = () => maintenant().getTime(), iso = (ms) => new Date(ms == null ? ici() : ms).toISOString(), non = (raison, plus) => Object.assign({ ok: false, raison }, plus);
  const salon = (c) => db.sz_salons.find(x => x.code === String(c == null ? "" : c).toUpperCase().trim()), membres = (c) => db.sz_membres.filter(m => m.salon === c).sort((a, b) => a.siege - b.siege);
  const membre = (s, j) => s && db.sz_membres.find(m => m.salon === s.code && m.joueur === j), ouvert = (s) => t(s.expire_le) > ici(), enCours = (s) => s.partie > 0 && s.gagnant === null;
  const prolonger = (s) => { s.expire_le = iso(ici() + 30 * 86400000); }, auHasard = (l) => l[Math.floor(Math.random() * l.length)];
  const six = (x) => Math.round(x * 6), tri = (l) => l.slice().sort((a, b) => a - b), phase = (s) => s.partie ? s.E.phase : null;
  // Le paquet de la prochaine manche : celui qu'un test a imposé, sinon mélangé.
  const paquet = (s) => (s.paquets && s.paquets.shift()) || null;
  const joueurs = (s) => membres(s.code).filter(m => m.joue);
  // Au joueur suivant (les cartes d'un joueur parti sont jouées tout de suite par le serveur).
  function avancer(s) {
    while (s.partie && s.E.phase === "jeu") { const m = joueurs(s).find(x => x.siege === s.E.tour);
      if (m.abandon) { auto(s); continue; }
      s.tour_fin = iso(ici() + (m.auto ? 5000 : s.delai * 1000)); return; }
  }
  function debut(s, premier) {
    const l = membres(s.code); l.forEach(m => Object.assign(m, { joue: true, abandon: false, auto: false }));
    Object.assign(s, { partie: s.partie + 1, gagnant: null, fin: null, decompte: null, journal: [], coup: 1, E: SZ.nouvelle({ nb: l.length, cible: s.cible, premier, paquet: paquet(s) }) });
    prolonger(s); avancer(s);
  }
  function manche(s) { SZ.mancheSuivante(s.E, Math.random, paquet(s)); s.coup++; s.journal = []; }
  // Une carte jouée (déjà vérifiée par le moteur, qui refuse le reste). Fin de manche : le décompte, et le vainqueur
  // parmi ceux qui n'ont pas abandonné.
  function poser(s, carte, prise) {
    const E = s.E, evt = SZ.jouer(E, carte, prise); if (!evt) return null;
    s.coup++; s.journal = s.journal.slice(-11).concat([{ n: s.coup, j: evt.j, c: evt.carte, p: tri(evt.prise), s: evt.suite, r: evt.ramasse }]);
    if (evt.suite === "manche") {
      const D = E.decompte;
      s.decompte = { manche: D.manche, cartes: D.cartes, trefles: D.trefles, plusCartes: D.plusCartes, plusTrefles: D.plusTrefles, ptsCartes: D.ptsCartes.map(six), ptsTrefles: D.ptsTrefles.map(six), deux: D.deux, dix: D.dix,
        points: D.points.map(six), avant: D.avant.map(six), apres: D.apres.map(six), ramasse: D.ramasse };
      const l = joueurs(s).filter(m => !m.abandon), max = Math.max(...l.map(m => E.scores[m.siege])), g = l.filter(m => E.scores[m.siege] === max);
      if (max >= s.cible && g.length === 1) { E.phase = "fin"; E.gagnant = g[0].siege; Object.assign(s, { gagnant: g[0].siege, fin: "score", tour_fin: null }); joueurs(s).forEach(m => { m.parties++; if (m.siege === s.gagnant) m.victoires++; }); }
      else { E.phase = "decompte"; E.gagnant = null; s.tour_fin = iso(ici() + s.delai * 1000); }
    }
    return evt;
  }
  // Le serveur joue pour celui dont c'est le tour : la carte qui ramasse le plus (à égalité la plus petite), sinon il pose sa plus petite carte.
  function auto(s) {
    const E = s.E, l = []; E.mains[E.tour].forEach(c => SZ.options(E.centre, c).forEach(o => l.push({ c, o })));
    const cmp = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; };
    l.sort((a, b) => b.o.length - a.o.length || a.c - b.c || cmp(a.o, b.o));
    if (l.length) return poser(s, l[0].c, l[0].o);
    return poser(s, E.mains[E.tour].slice().sort((a, b) => a % 13 - b % 13 || a - b)[0], []);
  }
  function finirAbandon(s) { const g = joueurs(s).find(m => !m.abandon); s.E.phase = "fin"; s.E.gagnant = g ? g.siege : 0; Object.assign(s, { gagnant: s.E.gagnant, fin: "abandon", tour_fin: null }); joueurs(s).forEach(m => { m.parties++; if (m.siege === s.gagnant) m.victoires++; }); }
  function temps(s) {
    if (!s || !enCours(s) || !s.tour_fin || t(s.tour_fin) > ici() || !ouvert(s)) return;
    if (s.E.phase === "decompte") manche(s); else { joueurs(s).find(m => m.siege === s.E.tour).auto = true; auto(s); }
    avancer(s);
  }
  function prevenir(s, de, tous) { membres(s.code).filter(m => m.joueur !== de && !m.abandon && ici() - t(m.vu_le) >= 12000 && (tous || (phase(s) === "jeu" && m.siege === s.E.tour))).forEach(o => { const l = amLien(de, o.joueur); if (!l || l.etat !== "ok") return;
    db.amis_invitations = db.amis_invitations.filter(i => !(i.de === de && i.vers === o.joueur && i.jeu === "szpaki" && i.code === s.code));
    db.amis_invitations.push({ id: 7e6 + ++seq, de, vers: o.joueur, jeu: "szpaki", code: s.code, cree_le: iso(), expire_le: iso(ici() + (s.delai > 3600 ? 7 * 86400000 : 600000)), etat: "envoyee" }); }); }
  function vue(s, j) { if (!s) return { existe: false }; const moi = membre(s, j), E = s.E, enJeu = (m) => !!E && m.joue;
    return { existe: true, code: s.code, nom: s.nom, ouvert: ouvert(s), max_membres: s.max_membres, membre: !!moi, hote: s.hote === j, delai: s.delai, cible: s.cible, en_cours: enCours(s),
      membres: membres(s.code).map(m => avecAvatar(Object.assign({ pseudo: m.pseudo, hote: m.siege === 0, moi: m.joueur === j, siege: m.siege, en_ligne: ici() - t(m.vu_le) < 12000, parties: m.parties, victoires: m.victoires, joue: m.joue, abandon: m.abandon, auto: m.auto },
        moi ? { score: enJeu(m) ? six(E.scores[m.siege]) : 0, cartes: enJeu(m) ? E.mains[m.siege].length : 0, prises: enJeu(m) ? E.prises[m.siege].length : 0, trefles: enJeu(m) ? E.prises[m.siege].filter(c => SZ.couleur(c) === SZ.TREFLE).length : 0,
          deux: enJeu(m) && E.prises[m.siege].includes(SZ.DEUX_PIQUE), dix: enJeu(m) && E.prises[m.siege].includes(SZ.DIX_CARREAU) } : {}), db.amis_profils.find(x => x.joueur === m.joueur) || {})),
      partie: !s.partie || !moi ? null : { numero: s.partie, coup: s.coup, manche: E.manche, phase: E.phase, nb: E.nb, premier0: E.premier0, mon_siege: moi.siege, tour: E.phase === "jeu" ? E.tour : null, centre: E.centre.slice(), pioche: E.pioche.length,
        dernier: E.dernier, main: moi.joue ? E.mains[moi.siege].slice() : [], journal: JSON.parse(JSON.stringify(s.journal)), decompte: s.decompte && JSON.parse(JSON.stringify(s.decompte)), gagnant: s.gagnant, fin: s.fin,
        reste_ms: s.gagnant === null && s.tour_fin ? Math.max(0, t(s.tour_fin) - ici()) : null } }; }
  Object.assign(F, {
    sz_creer({ p_joueur, p_pseudo, p_delai, p_places, p_cible }) { const j = amJ(p_joueur), ps = pseudoOk(p_pseudo); if (j.length < 6 || !ps) return non("pseudo"); if (![259200, 60, 30].includes(p_delai)) return non("delai"); if (![2, 3, 4].includes(p_places)) return non("places");
      if (![11, 15, 21, 25].includes(p_cible)) return non("cible");
      const code = nid(); db.sz_salons.push({ code, nom: "Table de " + ps, hote: j, cree_le: iso(), expire_le: iso(ici() + 30 * 86400000), max_membres: p_places, delai: p_delai, cible: p_cible, partie: 0, E: null, coup: 0, journal: [], decompte: null, tour_fin: null, gagnant: null, fin: null, paquets: [] });
      db.sz_membres.push({ salon: code, joueur: j, siege: 0, pseudo: ps, vu_le: iso(), parties: 0, victoires: 0, joue: false, abandon: false, auto: false }); return { ok: true, code }; },
    sz_rejoindre({ p_code, p_joueur, p_pseudo }) { const s = salon(p_code), j = amJ(p_joueur), ps = pseudoOk(p_pseudo); if (!s) return non("inconnu"); if (!ouvert(s)) return non("ferme"); if (j.length < 6 || !ps) return non("pseudo");
      if (membre(s, j)) return { ok: true, deja: true }; if (amBloque(s.hote, j) || amBloque(j, s.hote)) return non("refuse"); const l = membres(s.code); if (l.length >= s.max_membres) return non("complet"); if (enCours(s)) return non("en_cours");
      if (l.some(m => m.pseudo.toLowerCase() === ps.toLowerCase())) return non("pseudo_pris");
      db.sz_membres.push({ salon: s.code, joueur: j, siege: [0, 1, 2, 3].find(k => !l.some(m => m.siege === k)), pseudo: ps, vu_le: iso(), parties: 0, victoires: 0, joue: false, abandon: false, auto: false }); prolonger(s);
      if (!s.partie && membres(s.code).length >= s.max_membres) debut(s, s.premierImpose != null ? s.premierImpose : auHasard(membres(s.code)).siege); prevenir(s, j, true); return { ok: true }; },
    sz_demarrer({ p_code, p_joueur, p_partie }) { const s = salon(p_code), j = amJ(p_joueur); temps(s); if (!membre(s, j)) return non("pas_membre"); if (!ouvert(s)) return non("ferme", { salon: vue(s, j) });
      if (s.partie === (p_partie || 0) && (!s.partie || s.gagnant !== null)) { const l = membres(s.code); if (l.length < 2) return non("seul", { salon: vue(s, j) }); if (!s.partie && s.hote !== j) return non("hote", { salon: vue(s, j) });
        debut(s, !s.partie ? (s.premierImpose != null ? s.premierImpose : auHasard(l).siege) : (s.E.premier0 + 1) % l.length); prevenir(s, j, true); }
      return { ok: true, salon: vue(s, j) }; },
    sz_jouer({ p_code, p_joueur, p_partie, p_coup, p_carte, p_prise }) { const s = salon(p_code), j = amJ(p_joueur); temps(s); if (!s) return non("inconnu"); const m = membre(s, j); if (!m) return non("pas_membre");
      const E = s.E, prise = Array.isArray(p_prise) ? tri(p_prise) : [];
      const r = !ouvert(s) ? "ferme" : !s.partie || E.phase !== "jeu" ? "pas_de_partie" : p_partie !== s.partie || p_coup !== s.coup ? "retard" : !m.joue || m.abandon || E.tour !== m.siege ? "pas_ton_tour"
        : !Number.isInteger(p_carte) || !E.mains[m.siege].includes(p_carte) ? "carte" : !prise.length && SZ.options(E.centre, p_carte).length ? "prise_obligatoire" : prise.length && !SZ.options(E.centre, p_carte).some(o => o.join() === prise.join()) ? "prise" : null;
      if (r) return non(r, { salon: vue(s, j) });
      poser(s, p_carte, prise); m.vu_le = iso(); m.auto = false; prolonger(s); avancer(s); prevenir(s, j, false); return { ok: true, salon: vue(s, j) }; },
    sz_suite({ p_code, p_joueur, p_partie, p_manche }) { const s = salon(p_code), j = amJ(p_joueur); temps(s); if (!s) return non("inconnu"); const m = membre(s, j); if (!m) return non("pas_membre");
      if (s.partie && s.partie === p_partie && s.E.phase === "decompte" && s.E.manche === p_manche && ouvert(s) && m.joue && !m.abandon) { manche(s); m.vu_le = iso(); m.auto = false; prolonger(s); avancer(s); prevenir(s, j, false); }
      return { ok: true, salon: vue(s, j) }; },
    sz_abandonner({ p_code, p_joueur, p_partie }) { const s = salon(p_code), j = amJ(p_joueur); temps(s); if (!s) return non("inconnu"); const m = membre(s, j); if (!m) return non("pas_membre");
      if (enCours(s) && s.partie === p_partie && ouvert(s) && m.joue && !m.abandon) { m.abandon = true;
        if (joueurs(s).filter(x => !x.abandon).length < 2) finirAbandon(s); else if (s.E.phase === "jeu" && s.E.tour === m.siege) { avancer(s); prevenir(s, j, false); } }
      return { ok: true, salon: vue(s, j) }; },
    sz_etat({ p_code, p_joueur }) { const s = salon(p_code), j = amJ(p_joueur), m = membre(s, j);
      if (m) { const auto = m.auto; m.vu_le = iso(); m.auto = false; db.amis_invitations.forEach(i => { if (i.vers === j && i.jeu === "szpaki" && i.code === s.code && i.etat === "envoyee") i.etat = "acceptee"; });
        if (auto && enCours(s) && s.E.phase === "jeu" && s.E.tour === m.siege) s.tour_fin = iso(ici() + s.delai * 1000); }
      temps(s); return vue(s, j); },
  });
  return {
    ouvert: (code, j) => { const s = salon(code); return !!s && ouvert(s) && !!membre(s, j); },
    plus: (code, j) => { const s = salon(code), m = membre(s, j); return { a_moi: !!m && ouvert(s) && enCours(s) && s.E.phase === "jeu" && m.joue && !m.abandon && s.E.tour === m.siege, duree: s ? s.delai : 0 }; },
    bilan: (code) => { const s = salon(code); if (!s) return null; return { n: s.partie - (enCours(s) ? 1 : 0), scores: db.sz_membres.filter(m => m.salon === s.code && m.parties > 0).map(m => ({ j: m.joueur, p: m.pseudo, v: m.victoires })).sort((a, b) => b.v - a.v || (a.p < b.p ? -1 : 1)) }; },
    bloquer: (a, b) => db.sz_salons.filter(s => ouvert(s) && [a, b].includes(s.hote) && membre(s, a) && membre(s, b)).forEach(s => { s.expire_le = iso(); }),
    // Outils des tests : les paquets des prochaines manches (52 cartes, dans l'ordre où elles seront données) ; l'heure
    // limite avance de ms ; les joueurs passent « absents » ; le siège qui commencera ; les scores (en points) ; lecture
    // de tout, mains comprises (ce qu'aucun téléphone ne reçoit).
    paquets: (code, l) => { const s = salon(code); if (!s || !Array.isArray(l) || !l.every(p => Array.isArray(p) && p.length === 52 && new Set(p).size === 52)) return false; s.paquets = l; return true; },
    avancer: (code, ms) => { const s = salon(code); if (!s || !s.tour_fin) return false; s.tour_fin = iso(t(s.tour_fin) - ms); return true; },
    absents: (code, pseudo) => membres(String(code).toUpperCase()).filter(m => !pseudo || m.pseudo === pseudo).forEach(m => { m.vu_le = iso(ici() - 60000); }),
    premier: (code, siege) => { const s = salon(code); if (!s) return false; s.premierImpose = siege; return true; },
    scores: (code, l) => { const s = salon(code); if (!s || !s.E || l.length !== s.E.nb) return false; s.E.scores = l.slice(); return true; },
    lire: (code) => { const s = salon(code), E = s && s.E; return s ? { partie: s.partie, coup: s.coup, gagnant: s.gagnant, fin: s.fin, delai: s.delai, cible: s.cible, places: s.max_membres, phase: phase(s), manche: E ? E.manche : 0, tour: E && E.phase === "jeu" ? E.tour : null,
      centre: E ? E.centre : [], pioche: E ? E.pioche : [], mains: E ? E.mains : [], prises: E ? E.prises : [], scores: E ? E.scores : [], premier0: E ? E.premier0 : null, decompte: s.decompte, journal: s.journal,
      membres: membres(s.code).map(m => ({ pseudo: m.pseudo, siege: m.siege, joue: m.joue, abandon: m.abandon, auto: m.auto, parties: m.parties, victoires: m.victoires })) } : null; },
  };
};
