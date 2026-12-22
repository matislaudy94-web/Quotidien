// Base simulée du PUISSANCE 4 entre amis : reproduit sql/2026-12-22_puissance4.sql pour tests/serveur_test.js.
// Les vraies fonctions SQL sont vérifiées à part, sur un Postgres en mémoire, par tests/test_puissance_sql.js.
const fs = require("fs"), path = require("path"), vm = require("vm");
const P4 = (() => { const w = { document: {} }; vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "puissance4.js"), "utf8"), vm.createContext({ window: w, localStorage: { getItem: () => null, setItem() {} } })); return w.QuotidienPuissance; })();
module.exports = ({ db, F, t, maintenant, amJ, amLien, amBloque, avecAvatar, nid, pseudoOk }) => {
  db.p4_salons = []; db.p4_membres = [];
  let seq = 0;
  const ici = () => maintenant().getTime(), iso = (ms) => new Date(ms == null ? ici() : ms).toISOString(), non = (raison, plus) => Object.assign({ ok: false, raison }, plus);
  const salon = (c) => db.p4_salons.find(x => x.code === String(c == null ? "" : c).toUpperCase().trim()), membres = (c) => db.p4_membres.filter(m => m.salon === c).sort((a, b) => a.siege - b.siege);
  const membre = (s, j) => s && db.p4_membres.find(m => m.salon === s.code && m.joueur === j), tour = (s) => (s.premier + s.coups.length) % 2, ouvert = (s) => t(s.expire_le) > ici();
  const prolonger = (s) => { s.expire_le = iso(ici() + 30 * 86400000); }, neufs = (s) => [s.duree * 1000, s.duree * 1000];
  const reste = (s, siege) => Math.max(0, Math.round(s.restes[siege] - (s.tour_depuis && siege === tour(s) ? ici() - t(s.tour_depuis) : 0)));
  function finir(s, gagnant, fin) { s.gagnant = gagnant; s.fin = fin; s.tour_depuis = null; membres(s.code).forEach(m => { m.parties++; if (m.siege === gagnant) m.victoires++; }); }
  function temps(s) { if (s && s.gagnant === null && s.tour_depuis && !reste(s, tour(s))) { const q = tour(s); s.restes[q] = 0; finir(s, 1 - q, "temps"); } }
  function prevenir(s, de) { const o = membres(s.code).find(m => m.joueur !== de); if (!o || ici() - t(o.vu_le) < 12000) return; const l = amLien(de, o.joueur); if (!l || l.etat !== "ok") return;
    db.amis_invitations = db.amis_invitations.filter(i => !(i.de === de && i.vers === o.joueur && i.jeu === "puissance" && i.code === s.code));
    db.amis_invitations.push({ id: 2e6 + ++seq, de, vers: o.joueur, jeu: "puissance", code: s.code, cree_le: iso(), expire_le: iso(ici() + (s.duree ? 600000 : 7 * 86400000)), etat: "envoyee" }); }
  function vue(s, j) { if (!s) return { existe: false }; const moi = membre(s, j);
    return { existe: true, code: s.code, nom: s.nom, ouvert: ouvert(s), max_membres: 2, membre: !!moi, hote: s.hote === j, duree: s.duree,
      membres: membres(s.code).map(m => avecAvatar({ pseudo: m.pseudo, hote: m.siege === 0, moi: m.joueur === j, en_ligne: ici() - t(m.vu_le) < 12000, parties: m.parties, victoires: m.victoires }, db.amis_profils.find(x => x.joueur === m.joueur) || {})),
      partie: !s.partie || !moi ? null : { numero: s.partie, coups: s.coups, mon_camp: (moi.siege + s.premier) % 2, gagnant: s.gagnant === null ? null : s.gagnant === 2 ? 2 : (s.gagnant + s.premier) % 2, fin: s.fin,
        restes: s.duree ? [0, 1].map(c => reste(s, (c + s.premier) % 2)) : null, tourne: !!s.tour_depuis } }; }
  Object.assign(F, {
    p4_creer({ p_joueur, p_pseudo, p_duree }) { const j = amJ(p_joueur), ps = pseudoOk(p_pseudo); if (j.length < 6 || !ps) return non("pseudo"); if (![0, 60, 180, 300, 600].includes(p_duree || 0)) return non("duree");
      const code = nid(); db.p4_salons.push({ code, nom: "Duel de " + ps, hote: j, cree_le: iso(), expire_le: iso(ici() + 30 * 86400000), max_membres: 2, partie: 0, coups: "", premier: 0, gagnant: null, fin: null, duree: p_duree || 0, restes: [0, 0], tour_depuis: null });
      db.p4_membres.push({ salon: code, joueur: j, siege: 0, pseudo: ps, vu_le: iso(), parties: 0, victoires: 0 }); return { ok: true, code }; },
    p4_rejoindre({ p_code, p_joueur, p_pseudo }) { const s = salon(p_code), j = amJ(p_joueur), ps = pseudoOk(p_pseudo); if (!s) return non("inconnu"); if (!ouvert(s)) return non("ferme"); if (j.length < 6 || !ps) return non("pseudo");
      if (membre(s, j)) return { ok: true, deja: true }; if (amBloque(s.hote, j) || amBloque(j, s.hote)) return non("refuse"); if (membres(s.code).length > 1) return non("complet"); if (membres(s.code).some(m => m.pseudo.toLowerCase() === ps.toLowerCase())) return non("pseudo_pris");
      db.p4_membres.push({ salon: s.code, joueur: j, siege: 1, pseudo: ps, vu_le: iso(), parties: 0, victoires: 0 }); s.partie = 1; s.restes = neufs(s); s.premier = Math.random() < .5 ? 0 : 1; prolonger(s); prevenir(s, j); return { ok: true }; },
    p4_jouer({ p_code, p_joueur, p_partie, p_n, p_colonne }) { const s = salon(p_code), j = amJ(p_joueur), m = membre(s, j); if (!s) return non("inconnu"); if (!m) return non("pas_membre"); temps(s);
      const r = !ouvert(s) ? "ferme" : !s.partie || s.gagnant !== null ? "pas_de_partie" : p_partie !== s.partie || p_n !== s.coups.length ? "retard" : tour(s) !== m.siege ? "pas_ton_tour" : !P4.jouable(s.coups, p_colonne) ? "colonne" : null;
      if (r) return non(r, { salon: vue(s, j) });
      if (s.tour_depuis) s.restes[m.siege] = Math.max(1, reste(s, m.siege)); s.coups += p_colonne; s.tour_depuis = s.duree && s.coups.length >= 2 ? iso() : null; prolonger(s); m.vu_le = iso();
      const g = P4.lire(s.coups).gagnant; if (g !== null) finir(s, g === "nul" ? 2 : m.siege, null); prevenir(s, j); return { ok: true, salon: vue(s, j) }; },
    p4_rejouer({ p_code, p_joueur, p_partie }) { const s = salon(p_code), j = amJ(p_joueur); if (!membre(s, j)) return non("pas_membre"); if (!ouvert(s)) return non("ferme", { salon: vue(s, j) });
      if (s.gagnant !== null && s.partie === p_partie) { Object.assign(s, { partie: s.partie + 1, coups: "", premier: 1 - s.premier, gagnant: null, fin: null, restes: neufs(s), tour_depuis: null }); prolonger(s); prevenir(s, j); } return { ok: true, salon: vue(s, j) }; },
    p4_abandonner({ p_code, p_joueur, p_partie }) { const s = salon(p_code), j = amJ(p_joueur), m = membre(s, j); if (!s) return non("inconnu"); if (!m) return non("pas_membre"); temps(s);
      if (s.partie && s.partie === p_partie && s.gagnant === null && ouvert(s)) finir(s, 1 - m.siege, "abandon"); return { ok: true, salon: vue(s, j) }; },
    p4_etat({ p_code, p_joueur }) { const s = salon(p_code), j = amJ(p_joueur), m = membre(s, j);
      if (m) { m.vu_le = iso(); db.amis_invitations.forEach(i => { if (i.vers === j && i.jeu === "puissance" && i.code === s.code && i.etat === "envoyee") i.etat = "acceptee"; }); } temps(s); return vue(s, j); },
  });
  return {
    ouvert: (code, j) => { const s = salon(code); return !!s && ouvert(s) && !!membre(s, j); },
    plus: (code, j) => { const s = salon(code), m = membre(s, j); return { a_moi: !!m && ouvert(s) && s.partie > 0 && s.gagnant === null && tour(s) === m.siege && !(s.tour_depuis && !reste(s, m.siege)), duree: s ? s.duree : 0 }; },
    bloquer: (a, b) => db.p4_salons.filter(s => ouvert(s) && membre(s, a) && membre(s, b)).forEach(s => { s.expire_le = iso(); }),
    // Outils des tests : le chrono en cours avance de ms ; les joueurs du duel passent « absents ».
    avancer: (code, ms) => { const s = salon(code); if (s && s.tour_depuis) s.tour_depuis = iso(t(s.tour_depuis) - ms); return !!s; }, absents: (code) => membres(code).forEach(m => { m.vu_le = iso(ici() - 60000); }),
  };
};
