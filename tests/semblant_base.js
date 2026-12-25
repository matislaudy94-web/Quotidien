// Base simulée de FAUX-SEMBLANT entre amis : reproduit sql/2026-12-25_faux_semblant.sql pour tests/serveur_test.js.
// Les vraies fonctions SQL sont vérifiées à part, sur un Postgres en mémoire, par tests/test_semblant_sql.js.
// Les paires sont celles de tests/semblant_cas.json : la vraie banque n'est pas dans ce dépôt.
const fs = require("fs"), path = require("path"), vm = require("vm");
const lire = (f) => fs.readFileSync(path.join(__dirname, f), "utf8");
const W = {}; { const ctx = vm.createContext({ window: W, localStorage: { getItem: () => null, setItem() {} } }); vm.runInContext(lire("../bac.js"), ctx); vm.runInContext(lire("../semblant.js"), ctx); }
const M = W.QuotidienSemblant, BAC = W.QuotidienBac, PAIRES = JSON.parse(lire("semblant_cas.json")).paires;
module.exports = ({ db, F, t, maintenant, amJ, amLien, amBloque, avecAvatar, nid, pseudoOk, masquer }) => {
  db.fx_salons = []; db.fx_membres = [];
  let seq = 0, banque = true;
  const ici = () => maintenant().getTime(), iso = (ms) => new Date(ms == null ? ici() : ms).toISOString(), non = (raison, plus) => Object.assign({ ok: false, raison }, plus);
  const salon = (c) => db.fx_salons.find(x => x.code === String(c == null ? "" : c).toUpperCase().trim()), membres = (s) => db.fx_membres.filter(m => m.salon === s.code).sort((a, b) => a.siege - b.siege);
  const membre = (s, j) => s && db.fx_membres.find(m => m.salon === s.code && m.joueur === j), ouvert = (s) => t(s.expire_le) > ici(), enCours = (s) => !["attente", "fin"].includes(s.phase);
  const la = (m, s = 12) => ici() - t(m.vu_le) < s * 1000, vivants = (s) => membres(s).filter(m => m.joue && m.sorti === null), auHasard = (l) => l[Math.floor(Math.random() * l.length)], melange = (l) => l.map(x => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  const meneur = (s) => membres(s).sort((a, b) => la(b, 20) - la(a, 20) || (b.joueur === s.hote) - (a.joueur === s.hote) || a.siege - b.siege)[0].siege;
  const phase = (s, p, sec) => Object.assign(s, { phase: p, phase_le: ici(), pas: s.pas + 1, phase_fin: s.mode === "distance" && sec != null ? ici() + sec * 1000 : null });
  function parler(s, apres) { const k = s.ordre.findIndex((x, i) => i >= apres && vivants(s).some(m => m.siege === x)); s.courant = k < 0 ? null : s.ordre[k];
    if (k < 0) { membres(s).forEach(m => { m.pret = false; }); phase(s, "discussion", 90); } else phase(s, "indices", membres(s).find(m => m.siege === s.courant).auto ? 10 : 45); }
  function tour(s) { const nb = membres(s).filter(m => m.joue).length, cle = (m) => (m.rang - s.tour + 100 * nb) % nb; const ordre = vivants(s).sort((a, b) => cle(a) - cle(b)).map(m => m.siege);
    Object.assign(s, { tour: s.tour + 1, scrutin: 0, candidats: null, courant: null, devineur: null, ordre }); if (s.mode === "table") phase(s, "parole", null); else parler(s, 0); }
  function manche(s, presence) {
    let l = melange(membres(s).filter(m => la(m, presence))); if (l.length < 3) return false; const du = (v) => PAIRES.map((p, i) => i).filter(i => (!s.niveau || PAIRES[i][2] === s.niveau) && !v.includes(i));
    let c = du(s.vues); if (!c.length) { s.vues = s.vues.slice(-1); c = du(s.vues); } const i = auHasard(c), p = PAIRES[i], e = Math.random() < 0.5, r = M.repartition(l.length, s.decales, s.sansmots); s.vues.push(i);
    membres(s).forEach(m => Object.assign(m, { joue: false, sorti: null, sorti_par: null, vote: null, pret: false, auto: false, gain: 0, role: 0, rang: 0 }));
    const imp = s.imposes; if (imp) l = l.sort((a, b) => a.siege - b.siege); l.forEach((m, k) => Object.assign(m, { joue: true, jouees: m.jouees + 1, role: imp ? imp[k] | 0 : k < r[1] ? 1 : k < r[1] + r[2] ? 2 : 0 }));
    const o = imp ? l.slice() : melange(l); if (o[0].role === 2) { const k = o.findIndex(m => m.role !== 2);[o[0], o[k]] = [o[k], o[0]]; } o.forEach((m, k) => { m.rang = k; });
    Object.assign(s, { manche: s.manche + 1, tour: 0, ordre: [], courant: null, scrutin: 0, candidats: null, sans_sortie: 0, dernier: null, devineur: null, essai: null, issue: null, indices: [], mots: imp ? [p[0], p[1]] : e ? [p[1], p[0]] : [p[0], p[1]] });
    if (s.mode === "table") tour(s); else phase(s, "mots", 10); return true; }
  function partie(s) { if (!banque || membres(s).filter(m => la(m)).length < 3) return false; s.partie++; s.manche = 0; membres(s).forEach(m => { m.points = m.jouees = 0; }); return manche(s, 12); }
  function finir(s, complete) { if (complete) { const l = membres(s).filter(m => m.jouees), max = Math.max(...l.map(m => m.points)); l.forEach(m => { m.parties++; if (max > 0 && m.points === max) m.victoires++; }); s.finies++; } membres(s).forEach(m => { m.pret = false; }); phase(s, "fin", null); }
  function gagner(s, issue) { s.issue = issue; membres(s).filter(m => m.joue).forEach(m => { m.gain = m.sorti_par === "abandon" ? 0 : issue === "inities" ? (m.role ? 0 : 2) : issue === "sansmot" ? (m.siege === s.devineur ? 6 : 0) : m.sorti !== null || !m.role ? 0 : m.role === 1 ? 10 : 6; m.points += m.gain; });
    if (s.manche >= s.nb_manches) finir(s, true); else phase(s, "resultat", 25); }
  const verdict = (s) => { const v = vivants(s); return !v.some(m => m.role) ? "inities" : v.filter(m => !m.role).length <= 1 ? "infiltres" : null; };
  const suite = (s) => { const v = verdict(s); if (v) gagner(s, v); else phase(s, "sortie", 8); };
  function voter(s, scrutin, candidats) { membres(s).forEach(m => { m.vote = null; }); Object.assign(s, { scrutin, candidats, courant: null }); phase(s, "vote", 30); }
  function depouiller(s) {
    const v = vivants(s); v.forEach(m => { if (m.vote === null && !la(m)) m.auto = true; }); const votes = v.filter(m => m.vote !== null).map(m => ({ de: m.siege, pour: m.vote })), n = {}; votes.forEach(x => { n[x.pour] = (n[x.pour] || 0) + 1; });
    const max = Math.max(0, ...Object.values(n)); let ex = Object.keys(n).filter(k => n[k] === max).map(Number).sort((a, b) => a - b), sort = false; if (!ex.length) ex = s.candidats || v.map(m => m.siege);
    if (!max || ex.length > 1) { if (s.scrutin === 1) { s.dernier = { quoi: "egalite", votes, ex }; return voter(s, 2, ex); } if (!s.sans_sortie) { s.sans_sortie = 1; s.dernier = { quoi: "personne", votes, ex }; return phase(s, "sortie", 8); } sort = true; }
    const pris = auHasard(ex), m = membres(s).find(x => x.siege === pris); m.sorti = s.tour; m.sorti_par = sort ? "sort" : "vote"; s.sans_sortie = 0; s.devineur = m.role === 2 ? m.siege : null; s.dernier = { quoi: "sorti", siege: m.siege, role: m.role, sort, votes, ex };
    if (m.role === 2) phase(s, "devine", 30); else suite(s); }
  function avancer(s) {
    if (!s || !ouvert(s) || s.phase === "fin") return; if (s.phase === "attente") { const l = membres(s).filter(m => la(m)); if (l.length >= 3 && l.every(m => m.pret)) partie(s); return; }
    if (s.phase_le < ici() - 7200000 || (s.phase === "resultat" && s.phase_fin && s.phase_fin < ici() - 600000)) return finir(s, false); if (s.phase_fin === null || s.phase_fin > ici()) return;
    if (s.phase === "mots" || s.phase === "sortie") tour(s); else if (s.phase === "indices") { const m = membres(s).find(x => x.siege === s.courant); s.indices.push({ tour: s.tour, siege: s.courant, texte: null }); if (!la(m)) m.auto = true; parler(s, s.ordre.indexOf(s.courant) + 1); }
    else if (s.phase === "discussion") voter(s, 1, null); else if (s.phase === "vote") depouiller(s); else if (s.phase === "devine") suite(s); else if (s.phase === "resultat") manche(s, 30); }
  function prevenir(s, de) { membres(s).filter(m => m.joueur !== de && !la(m)).forEach(o => { const l = amLien(de, o.joueur); if (!l || l.etat !== "ok") return;
    db.amis_invitations = db.amis_invitations.filter(i => !(i.de === de && i.vers === o.joueur && i.jeu === "semblant" && i.code === s.code));
    db.amis_invitations.push({ id: 7e6 + ++seq, de, vers: o.joueur, jeu: "semblant", code: s.code, cree_le: iso(), expire_le: iso(ici() + 600000), etat: "envoyee" }); }); }
  function vue(s, j) { if (!s) return { existe: false }; const moi = membre(s, j), l = membres(s), clos = ["resultat", "fin"].includes(s.phase), men = meneur(s), rep = M.repartition(Math.max(3, l.length), s.decales, s.sansmots), joue = l.filter(m => m.joue);
    return JSON.parse(JSON.stringify({ existe: true, code: s.code, nom: s.nom, ouvert: ouvert(s), max_membres: 10, membre: !!moi, hote: s.hote === j, meneur: !!moi && moi.siege === men, en_cours: enCours(s),
      reglages: { mode: s.mode, niveau: s.niveau, manches: s.nb_manches, repartition: rep, choisie: s.decales !== null && rep[1] === s.decales && rep[2] === s.sansmots },
      membres: l.map(m => avecAvatar({ siege: m.siege, pseudo: m.pseudo, moi: m.joueur === j, hote: m.joueur === s.hote, en_ligne: la(m), meneur: m.siege === men, pret: m.pret, joue: m.joue, sorti: m.sorti, sorti_par: m.sorti_par, role: m.joue && (m.sorti !== null || (clos && s.issue)) ? m.role : null,
        a_vote: s.phase === "vote" && m.vote !== null, points: m.points, gain: clos ? m.gain : null, jouees: m.jouees, parties: m.parties, victoires: m.victoires }, db.amis_profils.find(x => x.joueur === m.joueur) || {})),
      partie: s.partie && moi ? { numero: s.partie, finie: s.phase === "fin" } : null,
      manche: !s.partie || !moi ? null : { numero: s.manche, nb: s.nb_manches, phase: s.phase, pas: s.pas, tour: s.tour, courant: s.courant, ordre: s.ordre, reste_ms: s.phase_fin === null ? null : Math.max(0, s.phase_fin - ici()), je_joue: moi.joue, sans_mot: moi.joue && moi.role === 2,
        mot: !moi.joue || moi.role === 2 ? null : s.mots[moi.role], repartition: [0, 1, 2].map(r => joue.filter(m => m.role === r).length), indices: s.indices, messages: s.messages.filter(x => x.manche === s.partie * 100 + s.manche && !amBloque(j, x.joueur)).map(x => ({ id: x.id, pseudo: x.pseudo, moi: x.joueur === j, texte: x.texte })),
        scrutin: s.scrutin, candidats: s.candidats, mon_vote: s.phase === "vote" ? moi.vote : null, devineur: s.devineur, dernier: s.dernier, issue: clos ? s.issue : null, essai: clos ? s.essai : null, mots: clos && s.issue ? s.mots : null } })); }
  const refuser = (s, j, pas, phases) => { const m = membre(s, j); if (!m) return "pas_membre"; if (!ouvert(s)) return "ferme"; avancer(s); m.vu_le = iso(); m.auto = false; return s.pas !== pas || !phases.includes(s.phase) ? "retard" : null; };
  const rep = (s, j, r) => ({ ok: !r, raison: r || null, salon: vue(s, j) }), neuf = (s, j, siege, pseudo) => db.fx_membres.push({ salon: s.code, joueur: j, siege, pseudo, vu_le: iso(), pret: false, joue: false, role: 0, rang: 0, sorti: null, sorti_par: null, vote: null, auto: false, points: 0, gain: 0, jouees: 0, parties: 0, victoires: 0 });
  Object.assign(F, {
    fx_creer({ p_joueur, p_pseudo, p_mode }) { const j = amJ(p_joueur), ps = pseudoOk(p_pseudo); if (j.length < 6 || !ps) return non("pseudo"); if (!["distance", "table"].includes(p_mode)) return non("mode");
      const s = { code: nid(), nom: "Salon de " + ps, hote: j, max_membres: 10, cree_le: iso(), expire_le: iso(ici() + 30 * 86400000), mode: p_mode, niveau: 0, nb_manches: 3, decales: null, sansmots: null, partie: 0, finies: 0, manche: 0, phase: "attente", phase_le: ici(), phase_fin: null, pas: 0, tour: 0, ordre: [], courant: null, scrutin: 0, candidats: null, sans_sortie: 0, dernier: null, devineur: null, essai: null, issue: null, mots: null, vues: [], indices: [], messages: [], imposes: null };
      db.fx_salons.push(s); neuf(s, j, 0, ps); return { ok: true, code: s.code }; },
    fx_rejoindre({ p_code, p_joueur, p_pseudo }) { const s = salon(p_code), j = amJ(p_joueur), ps = pseudoOk(p_pseudo); if (!s) return non("inconnu"); if (!ouvert(s)) return non("ferme"); if (j.length < 6 || !ps) return non("pseudo"); if (membre(s, j)) return { ok: true, deja: true };
      if (amBloque(s.hote, j) || amBloque(j, s.hote)) return non("refuse"); const l = membres(s); if (l.length >= 10) return non("complet"); if (l.some(m => m.pseudo.toLowerCase() === ps.toLowerCase())) return non("pseudo_pris");
      let k = 0; while (l.some(m => m.siege === k)) k++; neuf(s, j, k, ps); if (s.phase === "attente") prevenir(s, j); return { ok: true }; },
    fx_reglages({ p_code, p_joueur, p_reglages: r }) { const s = salon(p_code), j = amJ(p_joueur); if (!s) return non("inconnu"); if (s.hote !== j) return non("pas_hote"); if (!ouvert(s)) return non("ferme"); if (enCours(s)) return non("en_cours", { salon: vue(s, j) });
      if ("decales" in r) { if (r.decales !== null && !M.possible(Math.max(3, membres(s).length), r.decales, r.sansmots)) return non("repartition", { salon: vue(s, j) }); s.decales = r.decales; s.sansmots = r.decales === null ? null : r.sansmots; }
      if (r.mode) s.mode = r.mode; if (r.niveau != null) s.niveau = r.niveau; if (r.manches) s.nb_manches = r.manches; if (db.revanches) for (let i = db.revanches.length; i--;) if (db.revanches[i].jeu === "semblant" && db.revanches[i].code === s.code) db.revanches.splice(i, 1); return { ok: true, salon: vue(s, j) }; },
    fx_pret({ p_code, p_joueur, p_pret }) { const s = salon(p_code), j = amJ(p_joueur), m = membre(s, j); if (!m) return non("pas_membre"); if (!ouvert(s)) return non("ferme", { salon: vue(s, j) }); if (!banque) return non("banque", { salon: vue(s, j) });
      if (s.phase === "attente") { m.pret = !!p_pret; m.vu_le = iso(); avancer(s); if (s.partie) prevenir(s, j); } return { ok: true, salon: vue(s, j) }; },
    fx_indice({ p_code, p_joueur, p_pas, p_texte }) { const s = salon(p_code), j = amJ(p_joueur); let r = refuser(s, j, p_pas, ["indices"]); if (!r) { const m = membre(s, j), x = String(p_texte || "").replace(/[\s<>]+/g, " ").trim(); r = s.courant !== m.siege ? "pas_ton_tour" : M.refus(x, m.role === 2 ? null : s.mots[m.role], s.indices.map(i => i.texte).filter(Boolean));
      if (!r) { s.indices.push({ tour: s.tour, siege: m.siege, texte: masquer(x) }); parler(s, s.ordre.indexOf(m.siege) + 1); } } return rep(s, j, r); },
    fx_dire({ p_code, p_joueur, p_texte }) { const s = salon(p_code), j = amJ(p_joueur), m = membre(s, j); if (!m) return non("pas_membre"); const x = String(p_texte || "").replace(/\s+/g, " ").trim().slice(0, 140), miens = s.messages.filter(y => y.joueur === j);
      const r = !ouvert(s) ? "ferme" : !m.joue || m.sorti !== null ? "sorti" : s.mode !== "distance" || !["discussion", "vote"].includes(s.phase) ? "retard" : !x ? "vide" : miens.some(y => y.t > ici() - 1000) ? "trop_vite" : miens.filter(y => y.t > ici() - 30000).length >= 10 ? "trop" : null;
      if (!r) s.messages.push({ id: ++seq, joueur: j, pseudo: m.pseudo, texte: masquer(x), manche: s.partie * 100 + s.manche, t: ici() }); return rep(s, j, r); },
    fx_voter({ p_code, p_joueur, p_pas, p_cible }) { const s = salon(p_code), j = amJ(p_joueur); let r = refuser(s, j, p_pas, ["vote"]); if (!r) { const m = membre(s, j), v = vivants(s); r = !m.joue || m.sorti !== null ? "sorti" : p_cible === m.siege || !v.some(x => x.siege === p_cible) || (s.candidats && !s.candidats.includes(p_cible)) ? "cible" : null;
      if (!r) { m.vote = p_cible; if (!v.some(x => x.vote === null && !x.auto)) depouiller(s); } } return rep(s, j, r); },
    fx_deviner({ p_code, p_joueur, p_pas, p_texte }) { const s = salon(p_code), j = amJ(p_joueur); let r = refuser(s, j, p_pas, ["devine"]); if (!r) { const x = String(p_texte || "").replace(/[\s<>]+/g, " ").trim().slice(0, 40); r = s.devineur !== membre(s, j).siege ? "pas_ton_tour" : !BAC.norme(x) ? "vide" : null;
      if (!r) { s.essai = masquer(x); if (BAC.meme(x, s.mots[0], "")) gagner(s, "sansmot"); else suite(s); } } return rep(s, j, r); },
    fx_suite({ p_code, p_joueur, p_pas }) { const s = salon(p_code), j = amJ(p_joueur); let r = refuser(s, j, p_pas, ["discussion", "parole", "vote", "devine", "sortie", "resultat"]); if (!r) { const m = membre(s, j);
      if (s.phase === "discussion") { if (!m.joue || m.sorti !== null) r = "sorti"; else { m.pret = true; if (!vivants(s).some(x => !x.pret && la(x))) voter(s, 1, null); } } else if (m.siege !== meneur(s)) r = "pas_meneur"; else if (s.phase === "resultat") { if (!manche(s, 30)) r = "seul"; }
      else if (s.mode !== "table") r = "retard"; else if (s.phase === "parole") voter(s, 1, null); else if (s.phase === "vote") depouiller(s); else if (s.phase === "sortie") tour(s); else if (membres(s).some(x => x.siege === s.devineur && la(x))) r = "devine"; else suite(s); } return rep(s, j, r); },
    fx_abandonner({ p_code, p_joueur }) { const s = salon(p_code), j = amJ(p_joueur), m = membre(s, j); if (!m) return non("pas_membre"); avancer(s);
      if (ouvert(s) && !["attente", "resultat", "fin"].includes(s.phase) && m.joue && (m.sorti === null || (s.phase === "devine" && s.devineur === m.siege))) { if (m.sorti === null) m.sorti = Math.max(1, s.tour); m.sorti_par = "abandon";
        if (s.phase === "devine") { if (s.devineur === m.siege) suite(s); } else { s.dernier = { quoi: "abandon", siege: m.siege, role: m.role }; const v = verdict(s); if (v) gagner(s, v); else if (s.phase === "indices" && s.courant === m.siege) parler(s, s.ordre.indexOf(m.siege) + 1); else if (s.phase === "vote") voter(s, 1, null); } }
      return { ok: true, salon: vue(s, j) }; },
    fx_etat({ p_code, p_joueur }) { const s = salon(p_code), j = amJ(p_joueur), m = membre(s, j); if (m) { if (m.auto && s.phase === "indices" && s.courant === m.siege && s.phase_fin > ici()) s.phase_fin = ici() + 45000; m.vu_le = iso(); m.auto = false;
      db.amis_invitations.forEach(i => { if (i.vers === j && i.jeu === "semblant" && i.code === s.code && i.etat === "envoyee") i.etat = "acceptee"; }); } avancer(s); return vue(s, j); },
  });
  return {
    relancer: ({ p_code, p_partie }) => { const s = salon(p_code); if (!s || !ouvert(s)) return non("ferme"); return s.phase === "fin" && s.partie === p_partie && !partie(s) ? non("seul") : { ok: true }; },
    ouvert: (code, j) => { const s = salon(code); return !!s && ouvert(s) && !!membre(s, j); },
    plus: (code, j) => { const s = salon(code), m = membre(s, j); return { a_moi: !!m && ouvert(s) && ((s.phase === "indices" && s.courant === m.siege) || (s.phase === "devine" && s.devineur === m.siege) || (s.phase === "vote" && m.joue && m.sorti === null && m.vote === null)) }; },
    bilan: (code) => { const s = salon(code); if (!s) return null; return { n: s.finies, scores: db.fx_membres.filter(m => m.salon === s.code && m.parties > 0).map(m => ({ j: m.joueur, p: m.pseudo, v: m.victoires })).sort((a, b) => b.v - a.v || (a.p < b.p ? -1 : 1)) }; },
    cible: (j, c) => { const s = salon(c.salon), moi = membre(s, j); if (!moi) return null; const o = typeof c.message === "number" ? s.messages.find(x => x.id === c.message) : membres(s).find(m => m.pseudo.toLowerCase() === String(c.pseudo || "").trim().toLowerCase());
      return !o || o.joueur === j ? null : { joueur: o.joueur, pseudo: o.pseudo, salon: s.code, mon_pseudo: moi.pseudo, jeu: "semblant" }; },
    textes: (code, j) => salon(code).messages.filter(x => x.joueur === j).slice(-10).map(x => x.texte),
    bloquer: (a, b) => db.fx_salons.filter(s => ouvert(s) && [a, b].includes(s.hote) && membre(s, a) && membre(s, b)).forEach(s => { s.expire_le = iso(); }),
    // Outils des tests : rôles imposés (dans l'ordre des sièges ; l'ordre de parole le suit, premier mot = celui des Initiés) ;
    // chrono avancé de ms ; joueurs absents ; banque vide ; lecture du salon, secrets compris.
    imposer: (code, roles) => { const s = salon(code); if (!s) return false; s.imposes = roles; return true; },
    avancer: (code, ms) => { const s = salon(code); if (!s || s.phase_fin === null) return false; s.phase_fin -= ms; return true; },
    absents: (code, pseudo) => membres(salon(code)).filter(m => !pseudo || m.pseudo === pseudo).forEach(m => { m.vu_le = iso(ici() - 60000); }),
    banque: (oui) => { banque = oui; }, lire: (code) => { const s = salon(code); return s ? Object.assign({}, s, { membres: membres(s) }) : null; },
  };
};
