// Base simulée de la BATAILLE NAVALE entre amis : reproduit sql/2026-12-22_bataille_navale.sql et
// sql/2026-12-27_regles_navale_szpaki_bataille.sql (celui qui touche tire encore) pour tests/serveur_test.js.
// Les vraies fonctions SQL sont vérifiées à part, sur un Postgres en mémoire, par tests/test_navale_sql.js.
const fs = require("fs"), path = require("path"), vm = require("vm");
const N = (() => { const w = { document: {} }; vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "navale.js"), "utf8"), vm.createContext({ window: w, localStorage: { getItem: () => null, setItem() {} } })); return w.QuotidienNavale; })();
module.exports = ({ db, F, t, maintenant, amJ, amLien, amBloque, avecAvatar, nid, pseudoOk }) => {
  db.bn_salons = []; db.bn_membres = [];
  let seq = 0;
  const ici = () => maintenant().getTime(), iso = (ms) => new Date(ms == null ? ici() : ms).toISOString(), non = (raison, plus) => Object.assign({ ok: false, raison }, plus);
  const salon = (c) => db.bn_salons.find(x => x.code === String(c == null ? "" : c).toUpperCase().trim()), membres = (c) => db.bn_membres.filter(m => m.salon === c).sort((a, b) => a.siege - b.siege);
  const membre = (s, j) => s && db.bn_membres.find(m => m.salon === s.code && m.joueur === j), nb = (s) => s.tirs.length / 2, tour = (s) => (s.premier + N.auTour(s.camps)) % 2, ouvert = (s) => t(s.expire_le) > ici();
  const prolonger = (s) => { s.expire_le = iso(ici() + 30 * 86400000); }, neufs = (s) => [s.duree * 1000, s.duree * 1000], places = (s) => !!s.flottes[0] && !!s.flottes[1];
  const reste = (s, siege) => Math.max(0, Math.round(s.restes[siege] - (s.tour_depuis && siege === tour(s) ? ici() - t(s.tour_depuis) : 0)));
  function finir(s, gagnant, fin) { s.gagnant = gagnant; s.fin = fin; s.tour_depuis = null; membres(s.code).forEach(m => { m.parties++; if (m.siege === gagnant) m.victoires++; }); }
  function temps(s) { if (s && s.gagnant === null && s.tour_depuis && !reste(s, tour(s))) { const q = tour(s); s.restes[q] = 0; finir(s, 1 - q, "temps"); } }
  function prevenir(s, de) { const o = membres(s.code).find(m => m.joueur !== de); if (!o || ici() - t(o.vu_le) < 12000) return; const l = amLien(de, o.joueur); if (!l || l.etat !== "ok") return;
    db.amis_invitations = db.amis_invitations.filter(i => !(i.de === de && i.vers === o.joueur && i.jeu === "navale" && i.code === s.code));
    db.amis_invitations.push({ id: 3e6 + ++seq, de, vers: o.joueur, jeu: "navale", code: s.code, cree_le: iso(), expire_le: iso(ici() + (s.duree ? 600000 : 7 * 86400000)), etat: "envoyee" }); }
  function vue(s, j) { if (!s) return { existe: false }; const moi = membre(s, j); let partie = null;
    if (s.partie && moi) { const camp = (moi.siege + s.premier) % 2, autre = s.flottes[1 - moi.siege], mes = autre ? N.subir(autre, N.casesTirs(s.tirs, s.camps, camp)) : null;
      partie = { numero: s.partie, flotte: s.flottes[moi.siege], adverse_pret: !!autre, tirs: s.tirs, camps: s.camps, mon_camp: camp, res: mes ? mes.res : "", coules: mes ? mes.coules : [],
        gagnant: s.gagnant === null ? null : (s.gagnant + s.premier) % 2, fin: s.fin, flotte_adverse: s.gagnant === null ? null : autre, restes: s.duree ? [0, 1].map(c => reste(s, (c + s.premier) % 2)) : null, tourne: !!s.tour_depuis }; }
    return { existe: true, code: s.code, nom: s.nom, ouvert: ouvert(s), max_membres: 2, membre: !!moi, hote: s.hote === j, duree: s.duree,
      membres: membres(s.code).map(m => avecAvatar({ pseudo: m.pseudo, hote: m.siege === 0, moi: m.joueur === j, en_ligne: ici() - t(m.vu_le) < 12000, parties: m.parties, victoires: m.victoires }, db.amis_profils.find(x => x.joueur === m.joueur) || {})), partie }; }
  Object.assign(F, {
    bn_creer({ p_joueur, p_pseudo, p_duree }) { const j = amJ(p_joueur), ps = pseudoOk(p_pseudo); if (j.length < 6 || !ps) return non("pseudo"); if (![0, 180, 300, 600].includes(p_duree || 0)) return non("duree");
      const code = nid(); db.bn_salons.push({ code, nom: "Duel de " + ps, hote: j, cree_le: iso(), expire_le: iso(ici() + 30 * 86400000), max_membres: 2, partie: 0, flottes: [null, null], tirs: "", camps: "0", premier: 0, gagnant: null, fin: null, duree: p_duree || 0, restes: [0, 0], tour_depuis: null });
      db.bn_membres.push({ salon: code, joueur: j, siege: 0, pseudo: ps, vu_le: iso(), parties: 0, victoires: 0 }); return { ok: true, code }; },
    bn_rejoindre({ p_code, p_joueur, p_pseudo }) { const s = salon(p_code), j = amJ(p_joueur), ps = pseudoOk(p_pseudo); if (!s) return non("inconnu"); if (!ouvert(s)) return non("ferme"); if (j.length < 6 || !ps) return non("pseudo");
      if (membre(s, j)) return { ok: true, deja: true }; if (amBloque(s.hote, j) || amBloque(j, s.hote)) return non("refuse"); if (membres(s.code).length > 1) return non("complet"); if (membres(s.code).some(m => m.pseudo.toLowerCase() === ps.toLowerCase())) return non("pseudo_pris");
      db.bn_membres.push({ salon: s.code, joueur: j, siege: 1, pseudo: ps, vu_le: iso(), parties: 0, victoires: 0 }); Object.assign(s, { partie: 1, flottes: [null, null], tirs: "", camps: "0", restes: neufs(s), premier: Math.random() < .5 ? 0 : 1 }); prolonger(s); prevenir(s, j); return { ok: true }; },
    bn_placer({ p_code, p_joueur, p_partie, p_flotte }) { const s = salon(p_code), j = amJ(p_joueur), m = membre(s, j); if (!s) return non("inconnu"); if (!m) return non("pas_membre");
      const r = !ouvert(s) ? "ferme" : !s.partie || s.gagnant !== null ? "pas_de_partie" : p_partie !== s.partie ? "retard" : s.flottes[m.siege] ? "deja_placee" : !N.lireFlotte(p_flotte) ? "flotte" : null;
      if (r) return { ok: r === "deja_placee", raison: r, salon: vue(s, j) };
      s.flottes[m.siege] = p_flotte; prolonger(s); m.vu_le = iso(); prevenir(s, j); return { ok: true, salon: vue(s, j) }; },
    bn_tirer({ p_code, p_joueur, p_partie, p_n, p_case }) { const s = salon(p_code), j = amJ(p_joueur), m = membre(s, j); if (!s) return non("inconnu"); if (!m) return non("pas_membre"); temps(s);
      const camp = (m.siege + s.premier) % 2;
      const r = !ouvert(s) ? "ferme" : !s.partie || s.gagnant !== null ? "pas_de_partie" : p_partie !== s.partie || p_n !== nb(s) ? "retard" : !places(s) ? "placement" : tour(s) !== m.siege ? "pas_ton_tour"
        : !Number.isInteger(p_case) || p_case < 0 || p_case > 99 || N.casesTirs(s.tirs, s.camps, camp).includes(p_case) ? "case" : null;
      if (r) return non(r, { salon: vue(s, j) });
      if (s.tour_depuis) s.restes[m.siege] = Math.max(1, reste(s, m.siege)); s.tirs += N.codeCase(p_case); const mes = N.subir(s.flottes[1 - m.siege], N.casesTirs(s.tirs, s.camps, camp)); s.tour_depuis = s.duree && /0/.test(s.camps) && /1/.test(s.camps) ? iso() : null; s.camps += N.suivant(camp, mes.res.slice(-1)); prolonger(s); m.vu_le = iso();
      if (mes.perdu) finir(s, m.siege, null); prevenir(s, j); return { ok: true, salon: vue(s, j) }; },
    bn_rejouer({ p_code, p_joueur, p_partie }) { const s = salon(p_code), j = amJ(p_joueur); if (!membre(s, j)) return non("pas_membre"); if (!ouvert(s)) return non("ferme", { salon: vue(s, j) });
      if (s.gagnant !== null && s.partie === p_partie) { Object.assign(s, { partie: s.partie + 1, flottes: [null, null], tirs: "", camps: "0", premier: 1 - s.premier, gagnant: null, fin: null, restes: neufs(s), tour_depuis: null }); prolonger(s); prevenir(s, j); } return { ok: true, salon: vue(s, j) }; },
    bn_abandonner({ p_code, p_joueur, p_partie }) { const s = salon(p_code), j = amJ(p_joueur), m = membre(s, j); if (!s) return non("inconnu"); if (!m) return non("pas_membre"); temps(s);
      if (s.partie && s.partie === p_partie && s.gagnant === null && ouvert(s)) finir(s, 1 - m.siege, "abandon"); return { ok: true, salon: vue(s, j) }; },
    bn_etat({ p_code, p_joueur }) { const s = salon(p_code), j = amJ(p_joueur), m = membre(s, j);
      if (m) { m.vu_le = iso(); db.amis_invitations.forEach(i => { if (i.vers === j && i.jeu === "navale" && i.code === s.code && i.etat === "envoyee") i.etat = "acceptee"; }); } temps(s); return vue(s, j); },
  });
  return {
    ouvert: (code, j) => { const s = salon(code); return !!s && ouvert(s) && !!membre(s, j); },
    plus: (code, j) => { const s = salon(code), m = membre(s, j);
      return { a_moi: !!m && ouvert(s) && s.partie > 0 && s.gagnant === null && !(s.tour_depuis && !reste(s, tour(s))) && (!s.flottes[m.siege] || (places(s) && tour(s) === m.siege)), duree: s ? s.duree : 0 }; },
    bloquer: (a, b) => db.bn_salons.filter(s => ouvert(s) && membre(s, a) && membre(s, b)).forEach(s => { s.expire_le = iso(); }),
    // Outils des tests : le chrono en cours avance de ms ; les joueurs du duel passent « absents » ; la flotte d'un siège
    // (pour viser juste sans la deviner) ; la flotte de celui qui n'a pas encore placé est posée d'office.
    avancer: (code, ms) => { const s = salon(code); if (s && s.tour_depuis) s.tour_depuis = iso(t(s.tour_depuis) - ms); return !!s; }, absents: (code) => membres(code).forEach(m => { m.vu_le = iso(ici() - 60000); }),
    flottes: (code) => { const s = salon(code); return s ? { flottes: s.flottes, premier: s.premier, pseudos: membres(s.code).map(m => m.pseudo) } : null; },
  };
};
