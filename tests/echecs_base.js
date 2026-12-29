// Base simulée des ÉCHECS entre amis : reproduit sql/2026-12-22_echecs.sql pour tests/serveur_test.js.
// Les vraies fonctions SQL sont vérifiées à part, sur un Postgres en mémoire, par tests/test_echecs_sql.js.
const fs = require("fs"), path = require("path"), vm = require("vm");
const E = (() => { const w = { document: {} }; vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "echecs.js"), "utf8"), vm.createContext({ window: w, localStorage: { getItem: () => null, setItem() {} } })); return w.QuotidienEchecs; })();
module.exports = ({ lanceur, db, F, t, maintenant, amJ, amLien, amBloque, avecAvatar, nid, pseudoOk, TCHAT }) => {
  db.echecs_salons = []; db.echecs_membres = []; db.echecs_parties = []; db.echecs_messages = [];
  let seq = 0, seqPartie = 0;
  const ici = () => maintenant().getTime(), iso = (ms) => new Date(ms == null ? ici() : ms).toISOString(), non = (raison, plus) => Object.assign({ ok: false, raison }, plus);
  const salon = (c) => db.echecs_salons.find(x => x.code === String(c == null ? "" : c).toUpperCase().trim());
  const membres = (c) => db.echecs_membres.filter(m => m.salon === c), membre = (s, j) => s && db.echecs_membres.find(m => m.salon === s.code && m.joueur === j);
  const parties = (s, tous) => db.echecs_parties.filter(g => g.salon === s.code && (tous || g.tournoi === s.tournoi)).sort((a, b) => a.ronde - b.ronde || a.id - b.id);
  const nb = (g) => g.coups ? g.coups.split(" ").length : 0, camp = (g, j) => g.blanc === j ? 0 : g.noir === j ? 1 : null;
  // Un duel entre deux joueurs dont l'un a bloqué l'autre est fermé (fonction SQL _ec_ouvert).
  const ouvert = (s) => t(s.expire_le) > ici() && !(s.genre === "duel" && membres(s.code).some(a => membres(s.code).some(b => a !== b && amBloque(a.joueur, b.joueur))));
  const ecoule = (depuis) => Math.max(0, ici() - t(depuis));
  const reste = (g, c) => Math.max(0, g.restes[c] - (g.tour_depuis && nb(g) % 2 === c ? ecoule(g.tour_depuis) : 0));
  const pseudoDe = (s, j) => { const m = membre(s, j); return m ? m.pseudo : null; };
  // Classement (fonction SQL _ec_classement) : points, départage (points des adversaires battus, la moitié pour une nulle), victoires.
  function classement(s, tournoi, j) {
    if (!tournoi) return [];
    const g = db.echecs_parties.filter(x => x.salon === s.code && x.tournoi === tournoi && [0, 1, 2].includes(x.gagnant)), r = [];
    g.forEach(x => { r.push({ j: x.blanc, adv: x.noir, s: x.gagnant === 0 ? 2 : x.gagnant === 2 ? 1 : 0 }); r.push({ j: x.noir, adv: x.blanc, s: x.gagnant === 1 ? 2 : x.gagnant === 2 ? 1 : 0 }); });
    const pts = membres(s.code).filter(m => m.tournoi === tournoi).map(m => { const l = r.filter(x => x.j === m.joueur);
      return { j: m.joueur, pseudo: m.pseudo, forfait: !!m.forfait, p: l.reduce((a, x) => a + x.s, 0), joues: l.length, v: l.filter(x => x.s === 2).length, n: l.filter(x => x.s === 1).length, d: l.filter(x => x.s === 0).length }; });
    pts.forEach(x => { x.sb = r.filter(y => y.j === x.j).reduce((a, y) => a + y.s * ((pts.find(o => o.j === y.adv) || { p: 0 }).p), 0); });
    const avant = (a, b) => b.p - a.p || b.sb - a.sb || b.v - a.v;
    pts.forEach(x => { x.rang = 1 + pts.filter(o => avant(o, x) < 0).length; });
    return pts.sort((a, b) => a.rang - b.rang || (a.pseudo < b.pseudo ? -1 : 1)).map(c => avecAvatar({ pseudo: c.pseudo, moi: c.j === j, rang: c.rang, points: c.p / 2, depart: c.sb / 4, joues: c.joues, v: c.v, n: c.n, d: c.d, forfait: c.forfait }, db.amis_profils.find(x => x.joueur === c.j) || {}));
  }
  function vuePartie(g, j) { const s = salon(g.salon), futur = g.tour_depuis && t(g.tour_depuis) > ici();
    return { id: g.id, tournoi: g.tournoi, ronde: g.ronde, coups: g.coups, blanc: pseudoDe(s, g.blanc), noir: pseudoDe(s, g.noir), mon_camp: camp(g, j), gagnant: g.gagnant, fin: g.fin, ouverte: g.ronde <= s.ronde, nulle: g.nulle_par,
      restes: s.duree ? [reste(g, 0), reste(g, 1)] : null, tourne: !!g.tour_depuis && !futur, depart_dans: futur ? t(g.tour_depuis) - ici() : null }; }
  function vue(s, j, idPartie) {
    if (!s) return { existe: false };
    const estMembre = !!membre(s, j); let p = null, T = null;
    if (estMembre) {
      const l = parties(s); p = l.find(g => g.id === idPartie) || (idPartie == null && s.genre === "duel" ? l[l.length - 1] : null) || null;
      if (s.genre === "tournoi" && s.tournoi > 0) T = { numero: s.tournoi, ronde: s.ronde, rondes: s.rondes, fini: !!s.fini_le, classement: classement(s, s.tournoi, j),
        parties: l.map(g => ({ id: g.id, ronde: g.ronde, blanc: pseudoDe(s, g.blanc), noir: pseudoDe(s, g.noir), gagnant: g.gagnant, fin: g.fin, n: nb(g), ouverte: g.ronde <= s.ronde, mienne: camp(g, j) !== null,
          a_moi: g.gagnant === null && g.ronde <= s.ronde && j === (nb(g) % 2 ? g.noir : g.blanc) })) };
    }
    return { existe: true, code: s.code, nom: s.nom, genre: s.genre, ouvert: ouvert(s), max_membres: s.max_membres, duree: s.duree, membre: estMembre, hote: s.hote === j,
      tchat: estMembre ? Math.max(0, ...db.echecs_messages.filter(x => x.salon === s.code && !amBloque(j, x.joueur)).map(x => x.id)) : 0,
      membres: membres(s.code).slice().sort((a, b) => t(a.rejoint_le) - t(b.rejoint_le) || a.ordre - b.ordre).map(m => avecAvatar({ pseudo: m.pseudo, hote: m.joueur === s.hote, lance: m.joueur === lanceur("echecs", s), moi: m.joueur === j, en_ligne: ici() - t(m.vu_le) < 12000,
        parties: m.parties, victoires: m.victoires, nulles: m.nulles, titres: m.titres, bloque: amBloque(j, m.joueur) }, db.amis_profils.find(x => x.joueur === m.joueur) || {})),
      tournoi: T, partie: p ? vuePartie(p, j) : null };
  }
  function prevenir(s, de, vers) { const o = membre(s, vers); if (!o || vers === de || ici() - t(o.vu_le) < 12000) return; const l = amLien(de, vers); if (!l || l.etat !== "ok") return;
    db.amis_invitations = db.amis_invitations.filter(i => !(i.de === de && i.vers === vers && i.jeu === "echecs" && i.code === s.code));
    db.amis_invitations.push({ id: 3e6 + ++seq, de, vers, jeu: "echecs", code: s.code, cree_le: iso(), expire_le: iso(ici() + (s.duree ? 600000 : 7 * 86400000)), etat: "envoyee" }); }
  // Ronde suivante quand tout est fini, fin du tournoi après la dernière (fonction SQL _ec_ronde).
  function ronde(s) {
    if (s.genre !== "tournoi" || !s.tournoi || s.fini_le) return;
    for (;;) {
      if (parties(s).some(g => g.ronde <= s.ronde && g.gagnant === null)) return;
      if (s.ronde >= s.rondes) { s.fini_le = iso(); const c = classement(s, s.tournoi, null); membres(s.code).forEach(m => { if (c.some(x => x.pseudo === m.pseudo && x.rang === 1 && x.points > 0)) m.titres++; }); return; }
      s.ronde++;
      parties(s).filter(g => g.ronde === s.ronde && g.gagnant === null).forEach(g => { if (s.duree) g.tour_depuis = iso(ici() + 10000); prevenir(s, g.noir, g.blanc); prevenir(s, g.blanc, g.noir); });
    }
  }
  function finir(g, gagnant, fin) { if (g.gagnant !== null) return; Object.assign(g, { gagnant, fin, tour_depuis: null, nulle_par: null, fin_le: iso() }); const s = salon(g.salon);
    if (gagnant <= 2) [g.blanc, g.noir].forEach((j, c) => { const m = membre(s, j); if (!m) return; m.parties++; if (gagnant === 2) m.nulles++; if (gagnant === c) m.victoires++; });
    if (g.tournoi > 0) ronde(s); }
  // Les chronos à zéro (fonction SQL _ec_temps) : celui qui devait jouer perd, sauf si l'autre n'a plus que son roi.
  function temps(s) { if (!s) return; db.echecs_parties.filter(g => g.salon === s.code && g.gagnant === null && g.tour_depuis && t(g.tour_depuis) + g.restes[nb(g) % 2] <= ici()).forEach(g => {
    const c = nb(g) % 2; g.restes[c] = 0; finir(g, E.roiSeul(g.coups, 1 - c) ? 2 : 1 - c, "temps"); }); }
  const nouvellePartie = (s, tournoi, r, blanc, noir) => db.echecs_parties.push({ id: ++seqPartie, salon: s.code, tournoi, ronde: r, blanc, noir, coups: "", gagnant: null, fin: null, restes: [s.duree * 1000, s.duree * 1000], tour_depuis: null, nulle_par: null, nulle_n: [-2, -2], fin_le: null });
  function partieDuel(s, blanc) { const noir = membres(s.code).find(m => m.joueur !== blanc).joueur; s.ronde++; nouvellePartie(s, 0, s.ronde, blanc, noir); s.expire_le = iso(ici() + 30 * 86400000); }
  Object.assign(F, {
    ec_creer({ p_joueur, p_pseudo, p_duree, p_genre }) { const j = amJ(p_joueur), ps = pseudoOk(p_pseudo), genre = p_genre || "duel"; if (j.length < 6 || !ps) return non("pseudo");
      if (![0, 60, 180, 300, 600, 900, 1200].includes(p_duree || 0)) return non("duree"); if (!["duel", "tournoi"].includes(genre)) return non("genre");
      const code = nid(); db.echecs_salons.push({ code, nom: (genre === "duel" ? "Duel de " : "Tournoi de ") + ps, hote: j, genre, max_membres: genre === "duel" ? 2 : 8, duree: p_duree || 0, tournoi: 0, ronde: 0, rondes: 0, fini_le: null, cree_le: iso(), expire_le: iso(ici() + 30 * 86400000) });
      db.echecs_membres.push({ salon: code, joueur: j, pseudo: ps, rejoint_le: iso(), ordre: ++seq, vu_le: iso(), parties: 0, victoires: 0, nulles: 0, titres: 0, tournoi: 0, forfait: false }); return { ok: true, code }; },
    ec_rejoindre({ p_code, p_joueur, p_pseudo }) { const s = salon(p_code), j = amJ(p_joueur), ps = pseudoOk(p_pseudo); if (!s) return non("inconnu"); if (t(s.expire_le) <= ici()) return non("ferme"); if (j.length < 6 || !ps) return non("pseudo");
      const deja = membre(s, j); if (deja) { deja.vu_le = iso(); return { ok: true, deja: true, genre: s.genre }; }
      if (amBloque(s.hote, j) || (s.genre === "duel" && amBloque(j, s.hote))) return non("refuse"); if (membres(s.code).length >= s.max_membres) return non("complet");
      if (membres(s.code).some(m => m.pseudo.toLowerCase() === ps.toLowerCase())) return non("pseudo_pris");
      db.echecs_membres.push({ salon: s.code, joueur: j, pseudo: ps, rejoint_le: iso(), ordre: ++seq, vu_le: iso(), parties: 0, victoires: 0, nulles: 0, titres: 0, tournoi: 0, forfait: false }); s.expire_le = iso(ici() + 30 * 86400000);
      if (s.genre === "duel") { partieDuel(s, s.blancImpose != null ? [s.hote, j][s.blancImpose] : Math.random() < .5 ? s.hote : j); prevenir(s, j, s.hote); }
      return { ok: true, genre: s.genre }; },
    ec_lancer({ p_code, p_joueur }) { const s = salon(p_code), j = amJ(p_joueur); temps(s); if (!s) return non("inconnu"); if (s.hote !== j && lanceur("echecs", s) !== j) return non("pas_hote"); if (s.genre !== "tournoi") return non("genre"); if (!ouvert(s)) return non("ferme");
      if (s.tournoi > 0 && !s.fini_le) return non("en_cours");
      // Ordre des joueurs : tiré au sort ; un test peut l'imposer (/__test/echecs_ordre), dans l'ordre d'arrivée.
      const l = membres(s.code).slice().sort((a, b) => a.ordre - b.ordre).map(m => m.joueur); if (!s.ordreImpose) l.sort(() => Math.random() - .5);
      const n = l.length; if (n < 3) return non("pas_assez"); const m = n + n % 2;
      Object.assign(s, { tournoi: s.tournoi + 1, ronde: 0, rondes: m - 1, fini_le: null, expire_le: iso(ici() + 30 * 86400000) }); membres(s.code).forEach(x => { x.tournoi = s.tournoi; x.forfait = false; });
      for (let r = 0; r <= m - 2; r++) for (let k = 0; k <= m / 2 - 1; k++) { let a, b, blancA;
        if (k === 0) { a = r; b = m - 1; blancA = r % 2 === 0; } else { a = (r + k) % (m - 1); b = (r - k + m - 1) % (m - 1); blancA = k % 2 === 1; }
        if (a >= n || b >= n) continue; nouvellePartie(s, s.tournoi, r + 1, l[blancA ? a : b], l[blancA ? b : a]); }
      if (!s.duree) s.ronde = m - 1; ronde(s); return { ok: true, salon: vue(s, j, null) }; },
    ec_jouer({ p_code, p_joueur, p_partie, p_n, p_coup }) { const s = salon(p_code), j = amJ(p_joueur); temps(s); if (!s) return non("inconnu"); if (!membre(s, j)) return non("pas_membre");
      const g = db.echecs_parties.find(x => x.id === p_partie && x.salon === s.code), c = g ? camp(g, j) : null;
      const r = !ouvert(s) ? "ferme" : !g || g.gagnant !== null || g.ronde > s.ronde ? "pas_de_partie" : c === null ? "pas_ta_partie" : p_n !== nb(g) ? "retard" : nb(g) % 2 !== c ? "pas_ton_tour"
        : !/^[a-h][1-8][a-h][1-8][nbrq]?$/.test(p_coup || "") || !E.jouable(g.coups, p_coup) ? "coup" : null;
      if (r) return non(r, { salon: vue(s, j, p_partie) });
      if (g.tour_depuis) g.restes[c] = Math.max(1, g.restes[c] - ecoule(g.tour_depuis));
      g.coups = g.coups ? g.coups + " " + p_coup : p_coup; g.nulle_par = null; g.tour_depuis = s.duree && (g.tournoi > 0 || nb(g) >= 2) ? iso() : null; s.expire_le = iso(ici() + 30 * 86400000); membre(s, j).vu_le = iso();
      const e = E.lire(g.coups); if (e.fin) finir(g, e.fin === "mat" ? c : 2, e.fin);
      prevenir(s, j, c ? g.blanc : g.noir); return { ok: true, salon: vue(s, j, p_partie) }; },
    ec_nulle({ p_code, p_joueur, p_partie, p_action }) { const s = salon(p_code), j = amJ(p_joueur); temps(s); if (!s) return non("inconnu");
      const g = db.echecs_parties.find(x => x.id === p_partie && x.salon === s.code), c = g ? camp(g, j) : null; if (c === null) return non("pas_ta_partie");
      if (g.gagnant !== null || g.ronde > s.ronde || !ouvert(s)) return non("pas_de_partie", { salon: vue(s, j, p_partie) });
      if (p_action === "accepter" || (p_action === "proposer" && g.nulle_par === 1 - c)) { if (g.nulle_par === 1 - c) finir(g, 2, "accord"); }
      else if (p_action === "refuser") g.nulle_par = null;
      else if (p_action === "proposer") { if (g.nulle_par === null && nb(g) - g.nulle_n[c] < 2) return non("trop_tot", { salon: vue(s, j, p_partie) });
        if (g.nulle_par === null) { g.nulle_par = c; g.nulle_n[c] = nb(g); prevenir(s, j, c ? g.blanc : g.noir); } }
      else return non("action");
      return { ok: true, salon: vue(s, j, p_partie) }; },
    ec_abandonner({ p_code, p_joueur, p_partie }) { const s = salon(p_code), j = amJ(p_joueur); temps(s); if (!s) return non("inconnu");
      const g = db.echecs_parties.find(x => x.id === p_partie && x.salon === s.code), c = g ? camp(g, j) : null; if (c === null) return non("pas_ta_partie");
      if (g.gagnant === null && g.ronde <= s.ronde && ouvert(s)) finir(g, 1 - c, "abandon"); return { ok: true, salon: vue(s, j, p_partie) }; },
    ec_rejouer({ p_code, p_joueur, p_partie }) { const s = salon(p_code), j = amJ(p_joueur); if (!membre(s, j)) return non("pas_membre"); if (s.genre !== "duel") return non("genre"); if (!ouvert(s)) return non("ferme", { salon: vue(s, j, null) });
      const g = db.echecs_parties.find(x => x.salon === s.code && x.tournoi === 0 && x.ronde === s.ronde);
      if (g && g.gagnant !== null && g.id === p_partie) { partieDuel(s, g.noir); prevenir(s, j, g.blanc === j ? g.noir : g.blanc); } return { ok: true, salon: vue(s, j, null) }; },
    ec_quitter({ p_code, p_joueur }) { const s = salon(p_code), j = amJ(p_joueur); temps(s); if (!s) return non("inconnu"); if (s.genre !== "tournoi") return non("genre"); const m = membre(s, j);
      if (s.tournoi > 0 && !s.fini_le && m && m.tournoi === s.tournoi) { m.forfait = true; parties(s).filter(g => g.gagnant === null && camp(g, j) !== null).forEach(g => finir(g, g.blanc === j ? 1 : 0, "forfait")); ronde(s); return { ok: true, forfait: true }; }
      if (s.hote !== j && m) db.echecs_membres.splice(db.echecs_membres.indexOf(m), 1); return { ok: true }; },
    ec_clore({ p_code, p_joueur }) { const s = salon(p_code), j = amJ(p_joueur); temps(s); if (!s) return non("inconnu"); if (s.hote !== j) return non("pas_hote"); if (s.genre !== "tournoi" || !s.tournoi || s.fini_le) return non("pas_de_tournoi");
      parties(s).filter(g => g.gagnant === null).forEach(g => Object.assign(g, { gagnant: 3, fin: "annulee", tour_depuis: null, nulle_par: null, fin_le: iso() })); ronde(s); return { ok: true, salon: vue(s, j, null) }; },
    ec_etat({ p_code, p_joueur, p_partie }) { const s = salon(p_code), j = amJ(p_joueur), m = membre(s, j);
      if (m) { m.vu_le = iso(); db.amis_invitations.forEach(i => { if (i.vers === j && i.jeu === "echecs" && i.code === s.code && i.etat === "envoyee") i.etat = "acceptee"; }); } temps(s); return vue(s, j, p_partie == null ? null : p_partie); },
    ec_dire({ p_code, p_joueur, p_texte }) { const s = salon(p_code), j = amJ(p_joueur), m = membre(s, j); if (!m) return non("pas_membre");
      const texte = TCHAT.nettoyer(p_texte); if (!texte) return non("vide"); const miens = db.echecs_messages.filter(x => x.salon === s.code && x.joueur === j);
      if (miens.some(x => ici() - t(x.cree_le) < 1000)) return non("trop_vite"); if (miens.filter(x => ici() - t(x.cree_le) < 30000).length >= 10) return non("trop");
      const id = 7e6 + ++seq; db.echecs_messages.push({ id, salon: s.code, joueur: j, pseudo: m.pseudo, texte: TCHAT.masquer(texte), cree_le: iso() }); return { ok: true, id }; },
    ec_messages({ p_code, p_joueur, p_apres }) { const s = salon(p_code), j = amJ(p_joueur); if (!membre(s, j)) return non("pas_membre");
      return { ok: true, messages: db.echecs_messages.filter(x => x.salon === s.code && x.id > (p_apres || 0) && !amBloque(j, x.joueur)).slice(-40).map(x => ({ id: x.id, pseudo: x.pseudo, moi: x.joueur === j, texte: x.texte, t: t(x.cree_le) })) }; },
  });
  return {
    ouvert: (code, j) => { const s = salon(code); return !!s && t(s.expire_le) > ici() && !!membre(s, j); },
    // Ce que la carte d'une conversation ajoute pour les échecs (fonction SQL _conv_salon).
    plus: (code, j) => { const s = salon(code); if (!s) return {};
      return { ouvert: ouvert(s), a_moi: ouvert(s) && parties(s).some(g => g.gagnant === null && g.ronde <= s.ronde && j === (nb(g) % 2 ? g.noir : g.blanc) && !(g.tour_depuis && t(g.tour_depuis) + g.restes[nb(g) % 2] <= ici())), duree: s.duree, tournoi: s.genre === "tournoi" }; },
    bilan: (code) => { const s = salon(code); if (!s) return null;
      return { n: db.echecs_parties.filter(g => g.salon === s.code && [0, 1, 2].includes(g.gagnant)).length, scores: membres(s.code).filter(m => m.parties > 0).map(m => ({ j: m.joueur, p: m.pseudo, v: m.victoires })).sort((a, b) => b.v - a.v || (a.p < b.p ? -1 : 1)) }; },
    // Comme _amis_cible avec jeu: "echecs" : {salon, pseudo} ou {salon, message} → le joueur visé.
    cible: (j, c) => { const s = salon(c.salon), moi = membre(s, j); if (!moi) return null;
      const o = typeof c.message === "number" ? db.echecs_messages.find(x => x.salon === s.code && x.id === c.message) : membres(s.code).find(m => m.pseudo.toLowerCase() === String(c.pseudo || "").trim().toLowerCase());
      return !o || o.joueur === j ? null : { joueur: o.joueur, pseudo: o.pseudo, salon: s.code, mon_pseudo: moi.pseudo, jeu: "echecs" }; },
    textes: (code, joueur) => db.echecs_messages.filter(x => x.salon === code && x.joueur === joueur).slice(-10).map(x => x.texte),
    // Outils des tests : chronos avancés de ms (le départ d'une ronde aussi), joueurs « absents », couleurs et ordre imposés, coups joués d'office.
    avancer: (code, ms) => { const s = salon(code); if (s) db.echecs_parties.filter(g => g.salon === s.code && g.tour_depuis).forEach(g => { g.tour_depuis = iso(t(g.tour_depuis) - ms); }); return !!s; },
    absents: (code) => membres(String(code).toUpperCase()).forEach(m => { m.vu_le = iso(ici() - 60000); }),
    imposer: (code, o) => { const s = salon(code); if (s) Object.assign(s, o); return !!s; },
    coups: (id, coups) => { const g = db.echecs_parties.find(x => x.id === id); if (g && E.lire(coups)) g.coups = coups; return !!g; },
  };
};
