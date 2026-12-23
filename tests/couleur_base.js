// Base simulée de PASSE-COULEUR entre amis : reproduit sql/2026-12-23_passe_couleur.sql pour tests/serveur_test.js.
// Les vraies fonctions SQL sont vérifiées à part, sur un Postgres en mémoire, par tests/test_couleur_sql.js.
module.exports = ({ db, F, t, maintenant, amJ, amLien, amBloque, avecAvatar, nid, pseudoOk }) => {
  db.pc_salons = []; db.pc_membres = [];
  let seq = 0;
  const FORMATS = { facile: [120, 2000], moyen: [150, 2600], difficile: [180, 3200], express30: [30, 9000], express60: [60, 18000] };
  const ici = () => maintenant().getTime(), iso = (ms) => new Date(ms == null ? ici() : ms).toISOString(), non = (raison, plus) => Object.assign({ ok: false, raison }, plus);
  const salon = (c) => db.pc_salons.find(x => x.code === String(c == null ? "" : c).toUpperCase().trim()), membres = (c) => db.pc_membres.filter(m => m.salon === c).sort((a, b) => a.siege - b.siege);
  const membre = (s, j) => s && db.pc_membres.find(m => m.salon === s.code && m.joueur === j), ouvert = (s) => t(s.expire_le) > ici();
  const prolonger = (s) => { s.expire_le = iso(ici() + 30 * 86400000); }, graine = () => 1 + Math.floor(Math.random() * 2147483646);
  function finir(s, gagnant, fin) { s.gagnant = gagnant; s.fin = fin; membres(s.code).forEach(m => { m.parties++; if (m.siege === gagnant) m.victoires++; m.pret = false; }); }
  function cloture(s) {
    if (!s || !s.manche || s.gagnant !== null || !s.depart_le) return; const [a, b] = membres(s.code);
    if (ici() < t(s.cloture_le) && (a.temps_ms === null || b.temps_ms === null)) return;
    if (a.temps_ms !== null || b.temps_ms !== null) finir(s, b.temps_ms === null ? 0 : a.temps_ms === null ? 1 : a.temps_ms < b.temps_ms ? 0 : b.temps_ms < a.temps_ms ? 1 : 2, "arrivee");
    else finir(s, a.hauteur > b.hauteur ? 0 : b.hauteur > a.hauteur ? 1 : 2, "temps");
  }
  function prevenir(s, de) { const o = membres(s.code).find(m => m.joueur !== de); if (!o || ici() - t(o.vu_le) < 12000) return; const l = amLien(de, o.joueur); if (!l || l.etat !== "ok") return;
    db.amis_invitations = db.amis_invitations.filter(i => !(i.de === de && i.vers === o.joueur && i.jeu === "couleur" && i.code === s.code));
    db.amis_invitations.push({ id: 5e6 + ++seq, de, vers: o.joueur, jeu: "couleur", code: s.code, cree_le: iso(), expire_le: iso(ici() + 600000), etat: "envoyee" }); }
  function vue(s, j) { if (!s) return { existe: false }; const moi = membre(s, j);
    return { existe: true, code: s.code, nom: s.nom, ouvert: ouvert(s), max_membres: 2, membre: !!moi, hote: s.hote === j, format: s.format, duree: FORMATS[s.format][0], arrivee: FORMATS[s.format][1],
      membres: membres(s.code).map(m => avecAvatar({ pseudo: m.pseudo, hote: m.siege === 0, moi: m.joueur === j, siege: m.siege, en_ligne: ici() - t(m.vu_le) < 12000, parties: m.parties, victoires: m.victoires, pret: m.pret, hauteur: m.hauteur, temps_ms: m.temps_ms, chutes: m.chutes }, db.amis_profils.find(x => x.joueur === m.joueur) || {})),
      manche: !s.manche || !moi ? null : { numero: s.manche, graine: s.graine, mon_siege: moi.siege, depart_ms: s.depart_le ? t(s.depart_le) - ici() : null, reste_ms: s.fin_le ? Math.max(0, t(s.fin_le) - ici()) : null, gagnant: s.gagnant, fin: s.fin } }; }
  function pret(s, j) {
    const m = membre(s, j), o = membres(s.code).find(x => x.joueur !== j); m.pret = true; m.vu_le = iso();
    if (o.pret && ici() - t(o.vu_le) < 12000) { const d = FORMATS[s.format][0] * 1000; s.depart_le = iso(ici() + 4000); s.fin_le = iso(ici() + 4000 + d); s.cloture_le = iso(ici() + 5500 + d); prolonger(s); }
    else { o.pret = false; prevenir(s, j); }
  }
  Object.assign(F, {
    pc_creer({ p_joueur, p_pseudo, p_format }) { const j = amJ(p_joueur), ps = pseudoOk(p_pseudo); if (j.length < 6 || !ps) return non("pseudo"); if (!FORMATS[p_format]) return non("format");
      const code = nid(); db.pc_salons.push({ code, nom: "Course de " + ps, hote: j, cree_le: iso(), expire_le: iso(ici() + 30 * 86400000), max_membres: 2, format: p_format, manche: 0, graine: 0, depart_le: null, fin_le: null, cloture_le: null, gagnant: null, fin: null });
      db.pc_membres.push({ salon: code, joueur: j, siege: 0, pseudo: ps, vu_le: iso(), parties: 0, victoires: 0, pret: false, hauteur: 0, temps_ms: null, chutes: 0 }); return { ok: true, code }; },
    pc_rejoindre({ p_code, p_joueur, p_pseudo }) { const s = salon(p_code), j = amJ(p_joueur), ps = pseudoOk(p_pseudo); if (!s) return non("inconnu"); if (!ouvert(s)) return non("ferme"); if (j.length < 6 || !ps) return non("pseudo");
      if (membre(s, j)) return { ok: true, deja: true }; if (amBloque(s.hote, j) || amBloque(j, s.hote)) return non("refuse"); if (membres(s.code).length > 1) return non("complet"); if (membres(s.code).some(m => m.pseudo.toLowerCase() === ps.toLowerCase())) return non("pseudo_pris");
      db.pc_membres.push({ salon: s.code, joueur: j, siege: 1, pseudo: ps, vu_le: iso(), parties: 0, victoires: 0, pret: false, hauteur: 0, temps_ms: null, chutes: 0 }); s.manche = 1; s.graine = graine(); prolonger(s); prevenir(s, j); return { ok: true }; },
    pc_pret({ p_code, p_joueur, p_manche }) { const s = salon(p_code), j = amJ(p_joueur); if (!membre(s, j)) return non("pas_membre"); if (!ouvert(s)) return non("ferme", { salon: vue(s, j) });
      if (s.manche > 0 && s.manche === p_manche && !s.depart_le && s.gagnant === null) pret(s, j); return { ok: true, salon: vue(s, j) }; },
    pc_progres({ p_code, p_joueur, p_manche, p_hauteur, p_chutes, p_temps_ms }) { const s = salon(p_code), j = amJ(p_joueur), m = membre(s, j); if (!s) return non("inconnu"); if (!m) return non("pas_membre"); m.vu_le = iso(); let raison = null;
      if (!s.manche || s.manche !== p_manche || s.gagnant !== null || !s.depart_le) raison = "pas_de_course"; else if (ici() < t(s.depart_le)) raison = "trop_tot"; else if (ici() >= t(s.cloture_le)) raison = "trop_tard";
      else { const [duree, arrivee] = FORMATS[s.format], ms = Math.round(Math.min(ici() - t(s.depart_le), duree * 1000)), h = Math.min(Math.max(p_hauteur | 0, 0), arrivee);
        if ((p_hauteur | 0) > 40 + 0.47 * ms) raison = "impossible";
        else { const neuf = m.temps_ms === null && h >= arrivee; m.hauteur = Math.max(m.hauteur, h); m.chutes = Math.max(m.chutes, Math.min(Math.max(p_chutes | 0, 0), 999));
          if (neuf) { m.temps_ms = Math.min(Math.max(p_temps_ms == null ? ms : p_temps_ms | 0, ms - 3000), ms); s.cloture_le = iso(Math.min(t(s.cloture_le), ici() + 2000)); } } }
      cloture(s); return { ok: !raison, raison, salon: vue(s, j) }; },
    pc_rejouer({ p_code, p_joueur, p_manche }) { const s = salon(p_code), j = amJ(p_joueur); cloture(s); if (!membre(s, j)) return non("pas_membre"); if (!ouvert(s)) return non("ferme", { salon: vue(s, j) });
      if (s.gagnant !== null && s.manche === p_manche) { Object.assign(s, { manche: s.manche + 1, graine: graine(), depart_le: null, fin_le: null, cloture_le: null, gagnant: null, fin: null }); prolonger(s);
        membres(s.code).forEach(m => Object.assign(m, { pret: m.joueur === j, hauteur: 0, temps_ms: null, chutes: 0 })); prevenir(s, j); }
      else if (s.gagnant === null && !s.depart_le && s.manche === p_manche + 1) pret(s, j);
      return { ok: true, salon: vue(s, j) }; },
    pc_abandonner({ p_code, p_joueur, p_manche }) { const s = salon(p_code), j = amJ(p_joueur), m = membre(s, j); cloture(s); if (!s) return non("inconnu"); if (!m) return non("pas_membre");
      if (s.manche && s.manche === p_manche && s.gagnant === null && s.depart_le && ouvert(s)) finir(s, 1 - m.siege, "abandon"); return { ok: true, salon: vue(s, j) }; },
    pc_etat({ p_code, p_joueur }) { const s = salon(p_code), j = amJ(p_joueur), m = membre(s, j);
      if (m) { m.vu_le = iso(); db.amis_invitations.forEach(i => { if (i.vers === j && i.jeu === "couleur" && i.code === s.code && i.etat === "envoyee") i.etat = "acceptee"; }); } cloture(s); return vue(s, j); },
  });
  return {
    ouvert: (code, j) => { const s = salon(code); return !!s && ouvert(s) && !!membre(s, j); },
    plus: (code, j) => { const s = salon(code), m = membre(s, j); return { a_moi: !!m && ouvert(s) && s.manche > 0 && s.gagnant === null && !s.depart_le && !m.pret, duree: s ? FORMATS[s.format][0] : 0, format: s ? s.format : null }; },
    bilan: (code) => { const s = salon(code); if (!s) return null; return { n: s.manche - (s.manche && s.gagnant === null ? 1 : 0), scores: db.pc_membres.filter(m => m.salon === s.code && m.parties > 0).map(m => ({ j: m.joueur, p: m.pseudo, v: m.victoires })).sort((a, b) => b.v - a.v || (a.p < b.p ? -1 : 1)) }; },
    bloquer: (a, b) => db.pc_salons.filter(s => ouvert(s) && membre(s, a) && membre(s, b)).forEach(s => { s.expire_le = iso(); }),
    // Outils des tests : le temps de la course avance de ms ; les joueurs passent « absents » ; lecture de la manche (graine, hauteurs).
    avancer: (code, ms) => { const s = salon(code); if (!s || !s.depart_le) return false; ["depart_le", "fin_le", "cloture_le"].forEach(k => { s[k] = iso(t(s[k]) - ms); }); return true; },
    absents: (code) => membres(String(code).toUpperCase()).forEach(m => { m.vu_le = iso(ici() - 60000); }),
    lire: (code) => { const s = salon(code); return s ? { manche: s.manche, graine: s.graine, format: s.format, gagnant: s.gagnant, fin: s.fin, lancee: !!s.depart_le, membres: membres(s.code).map(m => ({ pseudo: m.pseudo, pret: m.pret, hauteur: m.hauteur, temps_ms: m.temps_ms, parties: m.parties, victoires: m.victoires })) } : null; },
  };
};
