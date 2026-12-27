// Base simulée du POKER entre amis : reproduit sql/2026-12-27_poker.sql pour tests/serveur_test.js, avec le vrai moteur
// (poker.js), dont test_poker_sql.js vérifie qu'il fait exactement la même chose que le serveur.
const fs = require("fs"), path = require("path"), vm = require("vm");
const W = {}; { const ctx = vm.createContext({ window: W, localStorage: { getItem: () => null, setItem() {} } }); vm.runInContext(fs.readFileSync(path.join(__dirname, "../poker.js"), "utf8"), ctx); }
const P = W.QuotidienPoker, NOMS = ["Lola", "Hugo", "Stella", "Marius", "Nina", "Oscar", "Rita", "Félix", "Gina", "Victor", "Zoé", "Basile"];
module.exports = ({ db, F, t, maintenant, amJ, amLien, amBloque, avecAvatar, nid, pseudoOk }) => {
  db.pk_salons = []; db.pk_membres = [];
  let seq = 0, paquet = null, ordre = false;
  const ici = () => maintenant().getTime(), iso = (ms) => new Date(ms == null ? ici() : ms).toISOString(), non = (raison, plus) => Object.assign({ ok: false, raison }, plus), melange = (l) => l.map(x => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  const salon = (c) => db.pk_salons.find(x => x.code === String(c == null ? "" : c).toUpperCase().trim()), membres = (s) => db.pk_membres.filter(m => m.salon === s.code), membre = (s, j) => s && db.pk_membres.find(m => m.salon === s.code && m.joueur === j);
  const ouvert = (s) => t(s.expire_le) > ici(), la = (m) => ici() - t(m.vu_le) < 12000, assez = (s) => { const n = membres(s).filter(la).length; return n > 0 && n + s.robots >= 2; }, siege = (s, j) => s.sieges.findIndex(x => x.joueur === j), enCours = (s) => !!s.etat && s.etat.champion == null;
  const cartes = () => { const p = paquet || P.melanger(); return p.slice(); };
  function ranger(s, r) {
    let e = r.etat; const evts = r.evts.slice(); let k = 0;
    while (e.etape < 4 && k++ < 300) {
      const x = s.sieges[e.tour], m = !x.bot && membre(s, x.joueur); if (m && !m.auto) break;
      const g = x.bot ? P.decider(e, e.tour, s.force) : P.prudent(e, e.tour), v = P.agir(e, e.tour, g.a, g.m); v.evts[0].r = x.bot ? 500 + 9 * 50 : 300; e = v.etat; evts.push(...v.evts);
    }
    const ms = evts.reduce((a, y) => a + P.duree(y) + (y.r || 0), 0), fin = e.champion != null;
    s.etat = e; s.journal = s.journal.concat(evts).slice(-90); s.tour_le = ici() + ms; s.suite_le = e.etape === 4 && !fin ? ici() + ms + (e.dernier.seul ? 1500 : 5000) : null;
    if (fin) { s.finies++; s.sieges.forEach((x, i) => { const m = !x.bot && membre(s, x.joueur); if (m) { m.parties++; if (i === e.champion) m.victoires++; } }); membres(s).forEach(m => { m.pret = false; m.auto = false; }); }
  }
  function partie(s) {
    if (!assez(s)) return false; const h = membres(s).filter(la).map(m => ({ bot: false, pseudo: m.pseudo, joueur: m.joueur })), pris = membres(s).map(m => m.pseudo.toLowerCase()), b = NOMS.filter(n => !pris.includes(n.toLowerCase())).slice(0, s.robots).map(n => ({ bot: true, pseudo: n }));
    const l = h.concat(b).slice(0, 6); s.sieges = ordre ? l : melange(l); const n = s.etat ? s.etat.n : 0; s.partie++; s.journal = []; membres(s).forEach(m => { m.pret = false; m.auto = false; });
    const e = P.nouvelle({ nb: l.length, vitesse: s.vitesse, humains: s.sieges.map(x => !x.bot), graine: 1 + Math.floor(Math.random() * 2e9), donneur: ordre ? 0 : Math.floor(Math.random() * l.length) }); e.n = n; ranger(s, P.distribuer(e, cartes())); return true;
  }
  const du = (s) => !s.etat ? assez(s) && membres(s).filter(la).every(m => m.pret) : s.etat.champion != null ? false : s.etat.etape === 4 ? s.suite_le <= ici() : s.tour_le + 31000 <= ici();
  function avancer(s) {
    if (!s || !ouvert(s) || !du(s)) return; if (!s.etat) { partie(s); return; }
    if (s.etat.etape === 4) return ranger(s, P.distribuer(s.etat, cartes()));
    if (s.tour_le < ici() - 90000) { s.tour_le = ici(); return; }
    membre(s, s.sieges[s.etat.tour].joueur).auto = true; ranger(s, { etat: s.etat, evts: [] });
  }
  function prevenir(s, de) { membres(s).filter(m => m.joueur !== de && !la(m)).forEach(o => { const l = amLien(de, o.joueur); if (!l || l.etat !== "ok") return; db.amis_invitations = db.amis_invitations.filter(i => !(i.de === de && i.vers === o.joueur && i.jeu === "poker" && i.code === s.code));
    db.amis_invitations.push({ id: 8.5e6 + ++seq, de, vers: o.joueur, jeu: "poker", code: s.code, cree_le: iso(), expire_le: iso(ici() + 600000), etat: "envoyee" }); }); }
  const avatar = (o, j) => avecAvatar(o, db.amis_profils.find(x => x.joueur === j) || {});
  function vue(s, j, vu) {
    if (!s) return { existe: false }; const moi = membre(s, j), k = siege(s, j), e = s.etat;
    return JSON.parse(JSON.stringify({ existe: true, code: s.code, nom: s.nom, ouvert: ouvert(s), max_membres: 6, membre: !!moi, hote: s.hote === j, en_cours: enCours(s), reglages: { robots: s.robots, vitesse: s.vitesse, force: s.force },
      membres: membres(s).map(m => avatar({ pseudo: m.pseudo, moi: m.joueur === j, hote: m.joueur === s.hote, en_ligne: la(m), pret: m.pret, parties: m.parties, victoires: m.victoires }, m.joueur)),
      partie: !e || !moi ? null : { numero: s.partie, finie: e.champion != null, etat: P.vue(e, k), reste_ms: e.champion != null ? null : Math.max(0, (e.etape === 4 ? s.suite_le : s.tour_le + 30000) - ici()), journal: vu > 0 ? s.journal.filter(x => x.n > vu).map(x => P.vueEvt(x, k)) : [],
        sieges: s.sieges.map((x, i) => { const m = x.bot ? null : membre(s, x.joueur); return avatar({ pseudo: x.pseudo, bot: x.bot, moi: i === k, en_ligne: x.bot || (!!m && la(m)), auto: !!m && m.auto }, x.joueur); }) } }));
  }
  Object.assign(F, {
    pk_creer({ p_joueur, p_pseudo }) { const j = amJ(p_joueur), ps = pseudoOk(p_pseudo); if (j.length < 6 || !ps) return non("pseudo");
      const s = { code: nid(), nom: "Table de " + ps, hote: j, max_membres: 6, cree_le: iso(), expire_le: iso(ici() + 30 * 86400000), robots: 0, vitesse: "normale", force: 1, partie: 0, finies: 0, etat: null, sieges: [], journal: [], tour_le: null, suite_le: null }; db.pk_salons.push(s);
      db.pk_membres.push({ salon: s.code, joueur: j, pseudo: ps, vu_le: iso(), pret: false, auto: false, parties: 0, victoires: 0 }); return { ok: true, code: s.code }; },
    pk_rejoindre({ p_code, p_joueur, p_pseudo }) { const s = salon(p_code), j = amJ(p_joueur), ps = pseudoOk(p_pseudo); if (!s) return non("inconnu"); if (!ouvert(s)) return non("ferme"); if (j.length < 6 || !ps) return non("pseudo"); if (membre(s, j)) return { ok: true, deja: true };
      if (amBloque(s.hote, j) || amBloque(j, s.hote)) return non("refuse"); const l = membres(s); if (l.length >= 6) return non("complet"); if (l.some(m => m.pseudo.toLowerCase() === ps.toLowerCase())) return non("pseudo_pris");
      db.pk_membres.push({ salon: s.code, joueur: j, pseudo: ps, vu_le: iso(), pret: false, auto: false, parties: 0, victoires: 0 }); if (!s.etat) prevenir(s, j); return { ok: true }; },
    pk_reglages({ p_code, p_joueur, p_reglages: r }) { const s = salon(p_code), j = amJ(p_joueur); if (!s) return non("inconnu"); if (s.hote !== j) return non("pas_hote"); if (!ouvert(s)) return non("ferme"); if (enCours(s)) return non("en_cours", { salon: vue(s, j) });
      ["robots", "vitesse", "force"].forEach(k => { if (r[k] != null) s[k] = r[k]; }); if (db.revanches) for (let i = db.revanches.length; i--;) if (db.revanches[i].jeu === "poker" && db.revanches[i].code === s.code) db.revanches.splice(i, 1); return { ok: true, salon: vue(s, j) }; },
    pk_pret({ p_code, p_joueur, p_pret }) { const s = salon(p_code), j = amJ(p_joueur), m = membre(s, j); if (!m) return non("pas_membre"); if (!ouvert(s)) return non("ferme", { salon: vue(s, j) }); if (!s.etat) { m.pret = !!p_pret; m.vu_le = iso(); avancer(s); if (s.partie) prevenir(s, j); } return { ok: true, salon: vue(s, j) }; },
    pk_jouer({ p_code, p_joueur, p_n, p_action, p_montant }) { const s = salon(p_code), j = amJ(p_joueur), m = membre(s, j); if (!m) return non("pas_membre"); m.vu_le = iso(); let r = null;
      if (!ouvert(s)) r = "ferme"; else if (!s.etat) r = "retard"; else { avancer(s); const e = s.etat; if (e.n !== p_n || e.etape === 4) r = "retard"; else if (s.sieges[e.tour].joueur !== j) r = "pas_ton_tour"; else { const x = P.agir(e, e.tour, p_action, p_montant); if (!x) r = "mise"; else { m.auto = false; ranger(s, x); } } }
      return { ok: !r, raison: r, salon: vue(s, j, p_n) }; },
    pk_revenir({ p_code, p_joueur, p_vu }) { const s = salon(p_code), j = amJ(p_joueur), m = membre(s, j); if (!m) return non("pas_membre"); m.auto = false; m.vu_le = iso(); return { ok: true, salon: vue(s, j, p_vu) }; },
    pk_abandonner({ p_code, p_joueur, p_vu }) { const s = salon(p_code), j = amJ(p_joueur), m = membre(s, j); if (!m) return non("pas_membre"); const k = siege(s, j);
      if (k >= 0 && s.etat && ouvert(s)) { const x = P.quitter(s.etat, k), entre = s.etat.etape === 4; if (x) { if (entre && x.etat.champion == null) { s.etat = x.etat; s.journal.push(...x.evts); } else ranger(s, x); } } return { ok: true, salon: vue(s, j, p_vu) }; },
    pk_etat({ p_code, p_joueur, p_vu }) { const s = salon(p_code), j = amJ(p_joueur), m = membre(s, j); if (m) { m.vu_le = iso(); db.amis_invitations.forEach(i => { if (i.vers === j && i.jeu === "poker" && i.code === s.code && i.etat === "envoyee") i.etat = "acceptee"; }); } avancer(s); return vue(s, j, p_vu); },
  });
  return {
    relancer: ({ p_code, p_partie }) => { const s = salon(p_code); if (!s || !ouvert(s)) return non("ferme"); return s.partie === p_partie && !enCours(s) && !partie(s) ? non("seul") : { ok: true }; },
    min: (code) => { const s = salon(code); return s && s.robots > 0 ? 1 : 2; }, finie: (s) => !!s.etat && s.etat.champion != null,
    ouvert: (code, j) => { const s = salon(code); return !!s && ouvert(s) && !!membre(s, j); },
    plus: (code, j) => { const s = salon(code); return { a_moi: !!s && ouvert(s) && enCours(s) && s.etat.etape < 4 && s.sieges[s.etat.tour].joueur === j }; },
    bilan: (code) => { const s = salon(code); if (!s) return null; return { n: s.finies, scores: membres(s).filter(m => m.parties > 0).map(m => ({ j: m.joueur, p: m.pseudo, v: m.victoires })).sort((a, b) => b.v - a.v || (a.p < b.p ? -1 : 1)) }; },
    cible: (j, c) => { const s = salon(c.salon), moi = membre(s, j); if (!moi) return null; const o = membres(s).find(m => m.pseudo.toLowerCase() === String(c.pseudo || "").trim().toLowerCase()); return !o || o.joueur === j ? null : { joueur: o.joueur, pseudo: o.pseudo, salon: s.code, mon_pseudo: moi.pseudo, jeu: "poker" }; },
    bloquer: (a, b) => db.pk_salons.filter(s => ouvert(s) && [a, b].includes(s.hote) && membre(s, a) && membre(s, b)).forEach(s => { s.expire_le = iso(); }),
    // Outils des tests : horloges avancées, paquet choisi, places dans l'ordre d'arrivée, joueurs absents, lecture (cartes comprises).
    avancer: (code, ms) => { const s = salon(code); if (!s) return false; if (s.tour_le) s.tour_le -= ms; if (s.suite_le) s.suite_le -= ms; return true; }, paquet: (p) => { paquet = p; }, ordre: (oui) => { ordre = oui; },
    absents: (code, pseudo) => membres(salon(code)).filter(m => !pseudo || m.pseudo === pseudo).forEach(m => { m.vu_le = iso(ici() - 60000); }), lire: (code) => { const s = salon(code); return s ? Object.assign({}, s, { membres: membres(s) }) : null; },
  };
};
