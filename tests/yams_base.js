// Base simulée du YAMS entre amis : reproduit sql/2026-12-23_yams.sql pour tests/serveur_test.js.
// Les vraies fonctions SQL sont vérifiées à part, sur un Postgres en mémoire, par tests/test_yams_sql.js.
const fs = require("fs"), path = require("path"), vm = require("vm");
const YM = (() => { const w = {}; vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "yams.js"), "utf8"), vm.createContext({ window: w, localStorage: { getItem: () => null, setItem() {} } })); return w.QuotidienYams; })();
module.exports = ({ db, F, t, maintenant, amJ, amLien, amBloque, avecAvatar, nid, pseudoOk }) => {
  db.ym_salons = []; db.ym_membres = [];
  let seq = 0;
  const ici = () => maintenant().getTime(), iso = (ms) => new Date(ms == null ? ici() : ms).toISOString(), non = (raison, plus) => Object.assign({ ok: false, raison }, plus);
  const salon = (c) => db.ym_salons.find(x => x.code === String(c == null ? "" : c).toUpperCase().trim()), membres = (c) => db.ym_membres.filter(m => m.salon === c).sort((a, b) => a.siege - b.siege);
  const membre = (s, j) => s && db.ym_membres.find(m => m.salon === s.code && m.joueur === j), ouvert = (s) => t(s.expire_le) > ici(), enCours = (s) => s.partie > 0 && s.gagnant === null;
  const prolonger = (s) => { s.expire_le = iso(ici() + 30 * 86400000); }, auHasard = (l) => l[Math.floor(Math.random() * l.length)];
  // Les dés : ceux qu'un test a imposés (les dés gardés restent quand même à leur place), sinon tirés au sort.
  const tirer = (s, garder) => { const imp = s.imposes && s.imposes.shift(); return [0, 1, 2, 3, 4].map(i => s.des.length === 5 && garder[i] === "1" ? s.des[i] : imp ? imp[i] : 1 + Math.floor(Math.random() * 6)); };
  function debut(s, premier) { membres(s.code).forEach(m => Object.assign(m, { grille: YM.vide(), joue: true, abandon: false, auto: false }));
    Object.assign(s, { partie: s.partie + 1, premier, tour: premier, des: [], lancers: 0, coup: 0, gagnant: null, fin: null, tour_fin: iso(ici() + s.delai * 1000) }); prolonger(s); }
  function finir(s, fin) { const l = membres(s.code).filter(m => m.joue && !m.abandon), max = Math.max(...l.map(m => YM.total(m.grille))), g = l.filter(m => YM.total(m.grille) === max);
    Object.assign(s, { gagnant: g.length === 1 ? g[0].siege : -1, fin, tour: null, des: [], lancers: 0, tour_fin: null });
    membres(s.code).filter(m => m.joue).forEach(m => { m.parties++; if (g.length === 1 && m.siege === g[0].siege) m.victoires++; }); }
  function suivant(s) { const l = membres(s.code).filter(m => m.joue && !m.abandon); if (l.length < 2) return finir(s, "abandon");
    const n = l.filter(m => m.grille.includes(-1)).sort((a, b) => (a.siege - s.tour + 3) % 4 - (b.siege - s.tour + 3) % 4)[0]; if (!n) return finir(s, "grille");
    Object.assign(s, { tour: n.siege, des: [], lancers: 0, tour_fin: iso(ici() + (n.auto ? 5000 : s.delai * 1000)) }); }
  function temps(s) { if (!s || !enCours(s) || t(s.tour_fin) > ici() || !ouvert(s)) return; const m = membres(s.code).find(x => x.siege === s.tour), des = s.lancers ? s.des : tirer(s, "");
    let k = -1; for (let i = 0; i < 13; i++) if (m.grille[i] < 0 && (k < 0 || YM.points(des, i) > YM.points(des, k))) k = i;
    m.grille[k] = YM.points(des, k); m.auto = true; s.coup++; suivant(s); }
  function prevenir(s, de, tous) { membres(s.code).filter(m => m.joueur !== de && ici() - t(m.vu_le) >= 12000 && (tous || m.siege === s.tour)).forEach(o => { const l = amLien(de, o.joueur); if (!l || l.etat !== "ok") return;
    db.amis_invitations = db.amis_invitations.filter(i => !(i.de === de && i.vers === o.joueur && i.jeu === "yams" && i.code === s.code));
    db.amis_invitations.push({ id: 6e6 + ++seq, de, vers: o.joueur, jeu: "yams", code: s.code, cree_le: iso(), expire_le: iso(ici() + (s.delai > 3600 ? 7 * 86400000 : 600000)), etat: "envoyee" }); }); }
  function vue(s, j) { if (!s) return { existe: false }; const moi = membre(s, j);
    return { existe: true, code: s.code, nom: s.nom, ouvert: ouvert(s), max_membres: s.max_membres, membre: !!moi, hote: s.hote === j, delai: s.delai, en_cours: enCours(s),
      membres: membres(s.code).map(m => avecAvatar({ pseudo: m.pseudo, hote: m.siege === 0, moi: m.joueur === j, siege: m.siege, en_ligne: ici() - t(m.vu_le) < 12000, parties: m.parties, victoires: m.victoires, joue: m.joue, abandon: m.abandon, auto: m.auto,
        grille: moi ? m.grille.slice() : null, total: moi ? YM.total(m.grille) : null }, db.amis_profils.find(x => x.joueur === m.joueur) || {})),
      partie: !s.partie || !moi ? null : { numero: s.partie, coup: s.coup, mon_siege: moi.siege, tour: s.tour, des: s.des.slice(), lancers: s.lancers, gagnant: s.gagnant, fin: s.fin, reste_ms: s.gagnant === null ? Math.max(0, t(s.tour_fin) - ici()) : null } }; }
  // Refus communs à un lancer et à une case notée.
  const refus = (s, m, p_partie, p_coup) => !ouvert(s) ? "ferme" : !enCours(s) ? "pas_de_partie" : p_partie !== s.partie || p_coup !== s.coup ? "retard" : s.tour !== m.siege ? "pas_ton_tour" : null;
  Object.assign(F, {
    ym_creer({ p_joueur, p_pseudo, p_delai, p_places }) { const j = amJ(p_joueur), ps = pseudoOk(p_pseudo); if (j.length < 6 || !ps) return non("pseudo"); if (![259200, 60, 30].includes(p_delai)) return non("delai"); if (![2, 3, 4].includes(p_places)) return non("places");
      const code = nid(); db.ym_salons.push({ code, nom: "Table de " + ps, hote: j, cree_le: iso(), expire_le: iso(ici() + 30 * 86400000), max_membres: p_places, delai: p_delai, partie: 0, premier: 0, tour: null, des: [], lancers: 0, coup: 0, tour_fin: null, gagnant: null, fin: null, imposes: [] });
      db.ym_membres.push({ salon: code, joueur: j, siege: 0, pseudo: ps, vu_le: iso(), parties: 0, victoires: 0, grille: YM.vide(), joue: false, abandon: false, auto: false }); return { ok: true, code }; },
    ym_rejoindre({ p_code, p_joueur, p_pseudo }) { const s = salon(p_code), j = amJ(p_joueur), ps = pseudoOk(p_pseudo); if (!s) return non("inconnu"); if (!ouvert(s)) return non("ferme"); if (j.length < 6 || !ps) return non("pseudo");
      if (membre(s, j)) return { ok: true, deja: true }; if (amBloque(s.hote, j) || amBloque(j, s.hote)) return non("refuse"); const l = membres(s.code); if (l.length >= s.max_membres) return non("complet"); if (enCours(s)) return non("en_cours");
      if (l.some(m => m.pseudo.toLowerCase() === ps.toLowerCase())) return non("pseudo_pris");
      db.ym_membres.push({ salon: s.code, joueur: j, siege: [0, 1, 2, 3].find(k => !l.some(m => m.siege === k)), pseudo: ps, vu_le: iso(), parties: 0, victoires: 0, grille: YM.vide(), joue: false, abandon: false, auto: false }); prolonger(s);
      if (!s.partie && membres(s.code).length >= s.max_membres) debut(s, s.premierImpose != null ? s.premierImpose : auHasard(membres(s.code)).siege); prevenir(s, j, true); return { ok: true }; },
    ym_demarrer({ p_code, p_joueur, p_partie }) { const s = salon(p_code), j = amJ(p_joueur); temps(s); if (!membre(s, j)) return non("pas_membre"); if (!ouvert(s)) return non("ferme", { salon: vue(s, j) });
      if (s.partie === (p_partie || 0) && (!s.partie || s.gagnant !== null)) { const l = membres(s.code); if (l.length < 2) return non("seul", { salon: vue(s, j) }); if (!s.partie && s.hote !== j) return non("hote", { salon: vue(s, j) });
        debut(s, !s.partie ? (s.premierImpose != null ? s.premierImpose : auHasard(l).siege) : l.slice().sort((a, b) => (a.siege - s.premier + 3) % 4 - (b.siege - s.premier + 3) % 4)[0].siege); prevenir(s, j, true); }
      return { ok: true, salon: vue(s, j) }; },
    ym_lancer({ p_code, p_joueur, p_partie, p_coup, p_garder }) { const s = salon(p_code), j = amJ(p_joueur); temps(s); if (!s) return non("inconnu"); const m = membre(s, j); if (!m) return non("pas_membre");
      const r = refus(s, m, p_partie, p_coup) || (s.lancers >= 3 ? "lancers" : s.lancers > 0 && !/^[01]{5}$/.test(p_garder || "") ? "garder" : null); if (r) return non(r, { salon: vue(s, j) });
      s.des = tirer(s, p_garder || ""); s.lancers++; s.coup++; prolonger(s); m.vu_le = iso(); m.auto = false; return { ok: true, salon: vue(s, j) }; },
    ym_noter({ p_code, p_joueur, p_partie, p_coup, p_case }) { const s = salon(p_code), j = amJ(p_joueur); temps(s); if (!s) return non("inconnu"); const m = membre(s, j); if (!m) return non("pas_membre");
      const r = refus(s, m, p_partie, p_coup) || (!s.lancers ? "pas_lance" : !Number.isInteger(p_case) || p_case < 0 || p_case > 12 || m.grille[p_case] >= 0 ? "case" : null); if (r) return non(r, { salon: vue(s, j) });
      m.grille[p_case] = YM.points(s.des, p_case); m.vu_le = iso(); m.auto = false; s.coup++; prolonger(s); suivant(s); prevenir(s, j, false); return { ok: true, salon: vue(s, j) }; },
    ym_abandonner({ p_code, p_joueur, p_partie }) { const s = salon(p_code), j = amJ(p_joueur); temps(s); if (!s) return non("inconnu"); const m = membre(s, j); if (!m) return non("pas_membre");
      if (enCours(s) && s.partie === p_partie && ouvert(s) && m.joue && !m.abandon) { m.abandon = true; if (s.tour === m.siege || membres(s.code).filter(x => x.joue && !x.abandon).length < 2) { suivant(s); prevenir(s, j, false); } }
      return { ok: true, salon: vue(s, j) }; },
    ym_etat({ p_code, p_joueur }) { const s = salon(p_code), j = amJ(p_joueur), m = membre(s, j);
      if (m) { const auto = m.auto; m.vu_le = iso(); m.auto = false; db.amis_invitations.forEach(i => { if (i.vers === j && i.jeu === "yams" && i.code === s.code && i.etat === "envoyee") i.etat = "acceptee"; });
        if (auto && enCours(s) && s.tour === m.siege) s.tour_fin = iso(ici() + s.delai * 1000); }
      temps(s); return vue(s, j); },
  });
  return {
    ouvert: (code, j) => { const s = salon(code); return !!s && ouvert(s) && !!membre(s, j); },
    plus: (code, j) => { const s = salon(code), m = membre(s, j); return { a_moi: !!m && ouvert(s) && enCours(s) && s.tour === m.siege, duree: s ? s.delai : 0 }; },
    bilan: (code) => { const s = salon(code); if (!s) return null; return { n: s.partie - (enCours(s) ? 1 : 0), scores: db.ym_membres.filter(m => m.salon === s.code && m.parties > 0).map(m => ({ j: m.joueur, p: m.pseudo, v: m.victoires })).sort((a, b) => b.v - a.v || (a.p < b.p ? -1 : 1)) }; },
    bloquer: (a, b) => db.ym_salons.filter(s => ouvert(s) && [a, b].includes(s.hote) && membre(s, a) && membre(s, b)).forEach(s => { s.expire_le = iso(); }),
    // Outils des tests : les prochains lancers de la table sont imposés (liste de cinq dés) ; l'heure limite du tour
    // avance de ms ; les joueurs passent « absents » ; la grille d'un siège est posée ; le siège qui commencera ; lecture.
    des: (code, lancers) => { const s = salon(code); if (!s) return false; s.imposes = lancers; return true; },
    avancer: (code, ms) => { const s = salon(code); if (!s || !s.tour_fin) return false; s.tour_fin = iso(t(s.tour_fin) - ms); return true; },
    absents: (code, pseudo) => membres(String(code).toUpperCase()).filter(m => !pseudo || m.pseudo === pseudo).forEach(m => { m.vu_le = iso(ici() - 60000); }),
    grille: (code, siege, grille) => { const s = salon(code), m = s && membres(s.code).find(x => x.siege === siege); if (!m || grille.length !== 13) return false; m.grille = grille; return true; },
    premier: (code, siege) => { const s = salon(code); if (!s) return false; s.premierImpose = siege; if (enCours(s) && !s.coup) s.tour = s.premier = siege; return true; },
    lire: (code) => { const s = salon(code); return s ? { partie: s.partie, tour: s.tour, des: s.des, lancers: s.lancers, coup: s.coup, gagnant: s.gagnant, fin: s.fin, delai: s.delai, places: s.max_membres,
      membres: membres(s.code).map(m => ({ pseudo: m.pseudo, siege: m.siege, grille: m.grille, total: YM.total(m.grille), joue: m.joue, abandon: m.abandon, auto: m.auto, parties: m.parties, victoires: m.victoires })) } : null; },
  };
};
