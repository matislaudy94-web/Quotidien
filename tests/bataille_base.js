// Base simulée de la BATAILLE entre amis : reproduit sql/2026-12-23_bataille.sql pour tests/serveur_test.js.
// Les vraies fonctions SQL sont vérifiées à part, sur un Postgres en mémoire, par tests/test_bataille_sql.js (qui
// compare chaque retournement du serveur à celui de bataille.js : c'est ce moteur qui tient ici les cartes).
const fs = require("fs"), path = require("path"), vm = require("vm");
const BT = (() => { const w = {}; vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "bataille.js"), "utf8"), vm.createContext({ window: w, localStorage: { getItem: () => null, setItem() {} } })); return w.QuotidienBataille; })();
module.exports = ({ lanceur, db, F, t, maintenant, amJ, amLien, amBloque, avecAvatar, nid, pseudoOk }) => {
  db.bt_salons = []; db.bt_membres = [];
  let seq = 0;
  const ici = () => maintenant().getTime(), iso = (ms) => new Date(ms == null ? ici() : ms).toISOString(), non = (raison, plus) => Object.assign({ ok: false, raison }, plus);
  const salon = (c) => db.bt_salons.find(x => x.code === String(c == null ? "" : c).toUpperCase().trim()), membres = (c) => db.bt_membres.filter(m => m.salon === c).sort((a, b) => a.siege - b.siege);
  const membre = (s, j) => s && db.bt_membres.find(m => m.salon === s.code && m.joueur === j), ouvert = (s) => t(s.expire_le) > ici(), enCours = (s) => s.partie > 0 && s.gagnant === null;
  const prolonger = (s) => { s.expire_le = iso(ici() + 30 * 86400000); };
  // Le moteur numérote les joueurs de 0 à n-1, dans l'ordre des sièges de ceux qui étaient à la table au début de la partie.
  const siege = (s, j) => j == null ? null : s.sieges[j], rang = (s, sg) => s.sieges.indexOf(sg), sieges = (s, l) => (l || []).map(j => s.sieges[j]);
  // Les sièges attendus pour le prochain retournement.
  const attendus = (s) => { const E = s.E; if (!E || E.phase !== "jeu") return []; return sieges(s, (E.lice || BT.enJeu(E)).filter(j => E.tas[j].length)); };
  function attendre(s) { const att = attendus(s), l = membres(s.code); l.forEach(m => { m.pret = false; });
    s.tour_fin = iso(ici() + (l.some(m => !m.auto && att.includes(m.siege)) ? 10000 : 1500)); }
  function debut(s) { const l = membres(s.code); s.sieges = l.map(m => m.siege);
    s.E = BT.nouvelle({ nb: l.length, jeu: s.jeu, paquet: s.paquetImpose || undefined }); s.paquetImpose = null;
    l.forEach(m => Object.assign(m, { joue: true, abandon: false, pret: false, auto: false }));
    Object.assign(s, { partie: s.partie + 1, coup: 0, dernier: null, gagnant: null, fin: null }); prolonger(s); attendre(s); }
  // La partie vient-elle de finir ? Les compteurs de la table sont alors mis à jour.
  function finir(s, fin) { const E = s.E; if (E.phase !== "fin") return false;
    Object.assign(s, { gagnant: E.nul ? -1 : siege(s, E.gagnant), fin: E.limite ? "limite" : E.nul ? "nul" : fin, tour_fin: null });
    membres(s.code).filter(m => m.joue).forEach(m => { m.parties++; m.pret = false; if (m.siege === s.gagnant) m.victoires++; }); return true; }
  function pli(s) { const evt = BT.retourner(s.E); if (!evt) return; s.coup++; prolonger(s); const fin = finir(s, "cartes");
    s.dernier = { coup: s.coup, bataille: evt.bataille, joue: evt.joue.map(x => ({ j: siege(s, x.j), cachee: x.cachee != null, carte: x.carte })), forfaits: sieges(s, evt.forfaits), fortes: sieges(s, evt.fortes), egalite: evt.egalite,
      gagnant: siege(s, evt.gagnant), butin: evt.butin.length, reste: evt.reste, elimines: sieges(s, evt.elimines), fin };
    if (!fin) attendre(s); }
  function avancer(s) { if (!s || !enCours(s) || !ouvert(s)) return; const att = attendus(s), requis = membres(s.code).filter(m => att.includes(m.siege) && !m.auto);
    if (requis.length && requis.every(m => m.pret)) pli(s);
    else if (t(s.tour_fin) <= ici()) { requis.filter(m => !m.pret).forEach(m => { m.auto = true; }); pli(s); } }
  function prevenir(s, de) { membres(s.code).filter(m => m.joueur !== de && ici() - t(m.vu_le) >= 12000).forEach(o => { const l = amLien(de, o.joueur); if (!l || l.etat !== "ok") return;
    db.amis_invitations = db.amis_invitations.filter(i => !(i.de === de && i.vers === o.joueur && i.jeu === "bataille" && i.code === s.code));
    db.amis_invitations.push({ id: 7e6 + ++seq, de, vers: o.joueur, jeu: "bataille", code: s.code, cree_le: iso(), expire_le: iso(ici() + 600000), etat: "envoyee" }); }); }
  function vue(s, j) { if (!s) return { existe: false }; const moi = membre(s, j), E = s.E;
    return { existe: true, code: s.code, nom: s.nom, ouvert: ouvert(s), max_membres: s.max_membres, membre: !!moi, hote: s.hote === j, jeu: s.jeu, en_cours: enCours(s),
      membres: membres(s.code).map(m => avecAvatar({ pseudo: m.pseudo, hote: m.siege === 0, lance: m.joueur === lanceur("bt", s), moi: m.joueur === j, siege: m.siege, en_ligne: ici() - t(m.vu_le) < 12000, parties: m.parties, victoires: m.victoires, joue: m.joue, abandon: m.abandon, auto: m.auto, pret: m.pret,
        cartes: !moi ? null : E && rang(s, m.siege) >= 0 ? E.tas[rang(s, m.siege)].length : 0 }, db.amis_profils.find(x => x.joueur === m.joueur) || {})),
      partie: !s.partie || !moi ? null : { numero: s.partie, coup: s.coup, tours: E.tours, batailles: E.batailles, mon_siege: moi.siege, pot: E.pot.length, lice: sieges(s, E.lice), sortis: sieges(s, E.elimines), ecart: E.ecart.length,
        gagnant: s.gagnant, fin: s.fin, dernier: s.dernier, reste_ms: s.gagnant === null ? Math.max(0, t(s.tour_fin) - ici()) : null } }; }
  Object.assign(F, {
    bt_creer({ p_joueur, p_pseudo, p_jeu, p_places }) { const j = amJ(p_joueur), ps = pseudoOk(p_pseudo); if (j.length < 6 || !ps) return non("pseudo"); if (![32, 52].includes(p_jeu)) return non("jeu"); if (![2, 3, 4].includes(p_places)) return non("places");
      const code = nid(); db.bt_salons.push({ code, nom: "Table de " + ps, hote: j, cree_le: iso(), expire_le: iso(ici() + 30 * 86400000), max_membres: p_places, jeu: p_jeu, partie: 0, coup: 0, E: null, sieges: [], dernier: null, tour_fin: null, gagnant: null, fin: null, paquetImpose: null });
      db.bt_membres.push({ salon: code, joueur: j, siege: 0, pseudo: ps, vu_le: iso(), parties: 0, victoires: 0, joue: false, abandon: false, pret: false, auto: false }); return { ok: true, code }; },
    bt_rejoindre({ p_code, p_joueur, p_pseudo }) { const s = salon(p_code), j = amJ(p_joueur), ps = pseudoOk(p_pseudo); if (!s) return non("inconnu"); if (!ouvert(s)) return non("ferme"); if (j.length < 6 || !ps) return non("pseudo");
      if (membre(s, j)) return { ok: true, deja: true }; if (amBloque(s.hote, j) || amBloque(j, s.hote)) return non("refuse"); const l = membres(s.code); if (l.length >= s.max_membres) return non("complet"); if (enCours(s)) return non("en_cours");
      if (l.some(m => m.pseudo.toLowerCase() === ps.toLowerCase())) return non("pseudo_pris");
      db.bt_membres.push({ salon: s.code, joueur: j, siege: [0, 1, 2, 3].find(k => !l.some(m => m.siege === k)), pseudo: ps, vu_le: iso(), parties: 0, victoires: 0, joue: false, abandon: false, pret: false, auto: false }); prolonger(s);
      if (!s.partie && membres(s.code).length >= s.max_membres) debut(s); prevenir(s, j); return { ok: true }; },
    bt_demarrer({ p_code, p_joueur, p_partie }) { const s = salon(p_code), j = amJ(p_joueur), m = membre(s, j); if (!m) return non("pas_membre"); if (!ouvert(s)) return non("ferme", { salon: vue(s, j) });
      if (s.partie === (p_partie || 0) && (!s.partie || s.gagnant !== null)) { if (membres(s.code).length < 2) return non("seul", { salon: vue(s, j) }); if (!s.partie && s.hote !== j && lanceur("bt", s) !== j) return non("hote", { salon: vue(s, j) });
        debut(s); m.vu_le = iso(); prevenir(s, j); }
      return { ok: true, salon: vue(s, j) }; },
    bt_retourner({ p_code, p_joueur, p_partie, p_coup }) { const s = salon(p_code), j = amJ(p_joueur); if (!s) return non("inconnu"); const m = membre(s, j); if (!m) return non("pas_membre");
      const etaitAuto = m.auto; m.vu_le = iso(); m.auto = false; if (etaitAuto && enCours(s) && attendus(s).includes(m.siege)) s.tour_fin = iso(ici() + 10000);
      const r = !ouvert(s) ? "ferme" : !enCours(s) ? "pas_de_partie" : p_partie !== s.partie || p_coup !== s.coup ? "retard" : !attendus(s).includes(m.siege) ? "pas_toi" : null;
      if (!r) m.pret = true; avancer(s);
      return r ? non(r, { salon: vue(s, j) }) : { ok: true, salon: vue(s, j) }; },
    bt_abandonner({ p_code, p_joueur, p_partie }) { const s = salon(p_code), j = amJ(p_joueur); if (!s) return non("inconnu"); const m = membre(s, j); if (!m) return non("pas_membre");
      if (enCours(s) && s.partie === p_partie && ouvert(s) && m.joue) { const evt = BT.abandonner(s.E, rang(s, m.siege));
        if (evt) { Object.assign(m, { abandon: true, pret: false, vu_le: iso() }); s.coup++; const fin = finir(s, "abandon"); s.dernier = { coup: s.coup, abandon: m.siege, cartes: evt.cartes, elimines: [m.siege], fin }; if (!fin) attendre(s); } }
      return { ok: true, salon: vue(s, j) }; },
    bt_etat({ p_code, p_joueur }) { const s = salon(p_code), j = amJ(p_joueur), m = membre(s, j);
      if (m) { m.vu_le = iso(); db.amis_invitations.forEach(i => { if (i.vers === j && i.jeu === "bataille" && i.code === s.code && i.etat === "envoyee") i.etat = "acceptee"; }); }
      avancer(s); return vue(s, j); },
  });
  return {
    ouvert: (code, j) => { const s = salon(code); return !!s && ouvert(s) && !!membre(s, j); },
    plus: (code, j) => { const s = salon(code), m = membre(s, j); return { a_moi: !!m && ouvert(s) && enCours(s) && !m.pret && attendus(s).includes(m.siege), duree: 10 }; },
    bilan: (code) => { const s = salon(code); if (!s) return null; return { n: s.partie - (enCours(s) ? 1 : 0), scores: db.bt_membres.filter(m => m.salon === s.code && m.parties > 0).map(m => ({ j: m.joueur, p: m.pseudo, v: m.victoires })).sort((a, b) => b.v - a.v || (a.p < b.p ? -1 : 1)) }; },
    bloquer: (a, b) => db.bt_salons.filter(s => ouvert(s) && [a, b].includes(s.hote) && membre(s, a) && membre(s, b)).forEach(s => { s.expire_le = iso(); }),
    // Outils des tests : le paquet de la prochaine partie (les cartes dans l'ordre où elles seront données, siège 0
    // d'abord ; si la partie vient de commencer sans retournement, elle est redistribuée avec) ; les tas de la partie
    // en cours posés tels quels ({ tas, pot, lice, tours }) ; l'heure limite avancée de ms ; joueurs « absents » ; lecture.
    paquet: (code, cartes) => { const s = salon(code); if (!s || !BT.paquetOk(cartes, s.jeu)) return false; if (enCours(s) && !s.coup) { s.E = BT.nouvelle({ nb: s.sieges.length, jeu: s.jeu, paquet: cartes }); attendre(s); } else s.paquetImpose = cartes; return true; },
    poser: (code, o) => { const s = salon(code); if (!s || !enCours(s) || !o || !Array.isArray(o.tas) || o.tas.length !== s.sieges.length) return false;
      s.E.tas = o.tas.map(x => x.slice()); s.E.pot = (o.pot || []).slice(); s.E.lice = o.lice && o.lice.length ? o.lice.map(sg => rang(s, sg)) : null; if (o.tours != null) s.E.tours = o.tours; attendre(s); return true; },
    avancer: (code, ms) => { const s = salon(code); if (!s || !s.tour_fin) return false; s.tour_fin = iso(t(s.tour_fin) - ms); return true; },
    absents: (code, pseudo) => membres(String(code).toUpperCase()).filter(m => !pseudo || m.pseudo === pseudo).forEach(m => { m.vu_le = iso(ici() - 60000); }),
    lire: (code) => { const s = salon(code), E = s && s.E; return s ? { partie: s.partie, coup: s.coup, jeu: s.jeu, places: s.max_membres, gagnant: s.gagnant, fin: s.fin, dernier: s.dernier, pot: E ? E.pot.slice() : [], lice: E ? sieges(s, E.lice) : [], sortis: E ? sieges(s, E.elimines) : [],
      tours: E ? E.tours : 0, attendus: attendus(s), membres: membres(s.code).map(m => ({ pseudo: m.pseudo, siege: m.siege, tas: E && rang(s, m.siege) >= 0 ? E.tas[rang(s, m.siege)].slice() : [], joue: m.joue, abandon: m.abandon, auto: m.auto, pret: m.pret, parties: m.parties, victoires: m.victoires })) } : null; },
  };
};
