// Base simulée de la REVANCHE ACCEPTÉE : reproduit sql/2026-12-24_revanche_acceptee.sql (et ce qu'y ajoute Faux-semblant) pour tests/serveur_test.js, par-dessus
// les bases simulées des neuf jeux (à charger après elles). Les vraies fonctions sont vérifiées par tests/test_revanche_sql.js.
module.exports = ({ db, F, t, maintenant, amJ, amLien, SEMBLANT, CRAYON, QUIZ, LIEUX, POKER }) => {
  const RV = db.revanches = [], ici = () => maintenant().getTime();
  const JEUX = {
    puissance: { p: "p4", lancer: "p4_rejouer" }, navale: { p: "bn", lancer: "bn_rejouer" }, dames: { p: "dm", lancer: "dm_rejouer" }, echecs: { p: "echecs", rpc: "ec", lancer: "ec_rejouer" },
    yams: { p: "ym", lancer: "ym_demarrer" }, szpaki: { p: "sz", lancer: "sz_demarrer" }, bataille: { p: "bt", lancer: "bt_demarrer" }, semblant: { p: "fx", min: 3 }, crayon: { p: "cr", min: 2 }, quiz: { p: "qz" }, lieux: { p: "ou" }, poker: { p: "pk" }, chevaux: { p: "chevaux", rpc: "c", lancer: "c_lancer" }, cartes: { p: "cartes", rpc: "dc", lancer: "dc_lancer" } };
  const code = (c) => String(c == null ? "" : c).toUpperCase().trim();
  function salon(jeu, c) {
    const J = JEUX[jeu]; if (!J) return null; const s = db[J.p + "_salons"].find(x => x.code === code(c)); if (!s) return null;
    let partie = s.partie, finie = s.partie > 0 && s.gagnant != null, params = null;
    if (jeu === "echecs") { if (s.genre !== "duel") return null; const g = db.echecs_parties.filter(x => x.salon === s.code && !x.tournoi).sort((a, b) => b.ronde - a.ronde)[0]; if (!g) return null; partie = g.id; finie = g.gagnant != null; }
    if (jeu === "semblant" || jeu === "crayon" || jeu === "quiz" || jeu === "lieux") finie = s.phase === "fin"; if (jeu === "poker") finie = POKER.finie(s);
    if (jeu === "chevaux" || jeu === "cartes") { finie = !!s.etat && s.etat[jeu === "chevaux" ? "gagnant" : "champion"] != null;
      if (s.etat) params = { total: s.sieges.length, nb: s.etat.nb, regles: s.etat.regles, bots: s.sieges.filter(x => x.bot).map(x => x.pseudo) }; }
    return { code: s.code, min: jeu === "poker" ? POKER.min(s.code) : (jeu === "quiz" || jeu === "lieux") && s.solo ? 1 : J.min || 2, partie, finie, hote: s.hote, params, membres: db[J.p + "_membres"].filter(m => m.salon === s.code).map(m => ({ j: m.joueur, pseudo: m.pseudo, ici: ici() - t(m.vu_le) < 12000 })).sort((a, b) => a.pseudo < b.pseudo ? -1 : 1) };
  }
  const pret = (s, a) => s.membres.length > 0 && s.membres.filter(m => a.includes(m.j)).length >= Math.min(s.min, s.membres.length) && !s.membres.some(m => m.ici && !a.includes(m.j));
  function vue(jeu, c, j) {
    const rv = RV.find(x => x.jeu === jeu && x.code === code(c)); if (!rv) return null;
    const s = salon(jeu, c); if (!s || !s.finie || s.partie !== rv.partie || !s.membres.some(m => m.j === j)) return null;
    const nom = (x) => { const m = s.membres.find(y => y.j === x); return m && m.pseudo; }, sans = s.membres.filter(m => !rv.accords.includes(m.j));
    return { moi: rv.accords.includes(j), qui: rv.accords.map(nom).filter(Boolean), attend: sans.filter(m => m.ici).map(m => m.pseudo), absents: sans.filter(m => !m.ici).map(m => m.pseudo), refus: nom(rv.refus) || null, refus_moi: rv.refus === j, prete: pret(s, rv.accords) };
  }
  const relancer = {};
  // Toute vue de salon qui sort (x_etat, ou la clé « salon » d'une réponse) porte la clé « revanche ».
  for (const [jeu, J] of Object.entries(JEUX)) {
    relancer[jeu] = J.lancer ? F[J.lancer] : (jeu === "poker" ? POKER : jeu === "crayon" ? CRAYON : jeu === "quiz" ? QUIZ : jeu === "lieux" ? LIEUX : SEMBLANT).relancer; const pre = (J.rpc || J.p) + "_";
    for (const nom of Object.keys(F).filter(n => n.startsWith(pre) && n !== J.lancer)) { const f = F[nom];
      F[nom] = (a) => { const r = f(a), v = r && r.existe ? r : r && r.salon && r.salon.existe ? r.salon : null; if (v) v.revanche = vue(jeu, v.code, amJ(a.p_joueur)); return r; }; }
  }
  const etat = (jeu, c, j) => ["chevaux", "cartes"].includes(jeu) ? null : F[(JEUX[jeu].rpc || JEUX[jeu].p) + "_etat"]({ p_code: c, p_joueur: j, p_vu: 0, p_partie: null });
  function prevenir(jeu, s, j) { if (jeu === "chevaux" || jeu === "cartes") return; s.membres.forEach(m => { const l = m.j !== j && !m.ici && amLien(j, m.j); if (!l || l.etat !== "ok") return;
    db.amis_invitations = db.amis_invitations.filter(i => !(i.de === j && i.vers === m.j && i.jeu === jeu && i.code === s.code));
    db.amis_invitations.push({ id: 9e6 + db.amis_invitations.length, de: j, vers: m.j, jeu, code: s.code, cree_le: new Date(ici()).toISOString(), expire_le: new Date(ici() + 600000).toISOString(), etat: "envoyee" }); }); }
  F.rv_repondre = ({ p_jeu, p_code, p_joueur, p_partie, p_oui, p_params }) => {
    const c = code(p_code), j = amJ(p_joueur), s = salon(p_jeu, c); if (!s || !s.membres.some(m => m.j === j)) return { ok: false, raison: "pas_membre" };
    if (!s.finie || s.partie !== p_partie) return { ok: true, lancee: false, salon: etat(p_jeu, c, j) };
    let rv = RV.find(x => x.jeu === p_jeu && x.code === c); if (!rv) RV.push(rv = { jeu: p_jeu, code: c }); if (rv.partie !== p_partie) Object.assign(rv, { partie: p_partie, accords: [], refus: null, params: null });
    const neuf = !rv.accords.length;
    if (!p_oui) { if (rv.accords.includes(j)) rv.accords = rv.accords.filter(x => x !== j); else { rv.accords = []; rv.refus = j; } }
    else { if (!rv.accords.includes(j)) rv.accords.push(j); rv.refus = null;
      if (j === s.hote && p_params) { const cle = (p) => JSON.stringify([p.total, p.nb, p.regles]); if (rv.params && cle(rv.params) !== cle(p_params)) rv.accords = [j]; rv.params = p_params; } }
    if (p_oui && pret(s, rv.accords)) { const p = rv.params || s.params || {}, tables = ["chevaux", "cartes"].includes(p_jeu);
      const r = relancer[p_jeu]({ p_code: c, p_joueur: tables ? s.hote : j, p_partie, p_total: p.total, p_nb: p.nb, p_regles: p.regles, p_bots: p.bots });
      if (r.ok) RV.splice(RV.indexOf(rv), 1); return Object.assign({}, r, { lancee: !!r.ok, salon: etat(p_jeu, c, j) }); }
    if (p_oui && neuf) prevenir(p_jeu, s, j);
    return { ok: true, lancee: false, salon: etat(p_jeu, c, j) };
  };
  for (const [jeu, J] of Object.entries(JEUX).filter(x => x[1].lancer)) F[J.lancer] = (a) => { const s = salon(jeu, a.p_code);
    if (["chevaux", "cartes"].includes(jeu)) return s && s.finie && s.hote === amJ(a.p_joueur) ? F.rv_repondre({ p_jeu: jeu, p_code: a.p_code, p_joueur: a.p_joueur, p_partie: s.partie, p_oui: true, p_params: { total: a.p_total, nb: a.p_nb, regles: a.p_regles, bots: a.p_bots } }) : relancer[jeu](a);
    return a.p_partie > 0 ? F.rv_repondre({ p_jeu: jeu, p_code: a.p_code, p_joueur: a.p_joueur, p_partie: a.p_partie, p_oui: true }) : relancer[jeu](a); };
};
