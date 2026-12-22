// Base simulée de « DERNIÈRE CARTE » entre amis : reproduit sql/2026-12-22_derniere_carte.sql pour tests/serveur_test.js.
// Les règles viennent de cartes.js (le même fichier que le navigateur) ; les vraies fonctions SQL sont vérifiées à part,
// sur un Postgres en mémoire, par tests/test_cartes_sql.js (qui compare aussi chaque coup du JS et du SQL).
const fs = require("fs"), path = require("path"), vm = require("vm");
const DC = (() => { const w = {}; vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "cartes.js"), "utf8"), vm.createContext({ window: w, localStorage: { getItem: () => null, setItem() {} } })); return w.QuotidienCartes; })();
module.exports = ({ db, F, t, maintenant, amJ, amLien, amBloque, avecAvatar, nid, pseudoOk, TCHAT }) => {
  db.cartes_salons = []; db.cartes_membres = []; db.cartes_messages = [];
  let seq = 0;
  const ici = () => maintenant().getTime(), iso = (ms) => new Date(ms == null ? ici() : ms).toISOString(), non = (raison, plus) => Object.assign({ ok: false, raison }, plus);
  const salon = (c) => db.cartes_salons.find(x => x.code === String(c == null ? "" : c).toUpperCase().trim());
  const membres = (c) => db.cartes_membres.filter(m => m.salon === c).sort((a, b) => t(a.rejoint_le) - t(b.rejoint_le) || (a.pseudo < b.pseudo ? -1 : 1));
  const membre = (s, j) => s && db.cartes_membres.find(m => m.salon === s.code && m.joueur === j), ouvert = (s) => t(s.expire_le) > ici();
  const enCours = (s) => !!s.etat && s.etat.champion == null;
  // Comme _dc_ranger : l'état, le journal (40 derniers événements), les horloges, puis les compteurs des membres.
  function ranger(s, e, evts) {
    const d = DC.duree(evts), fin = e.gagnant != null, finie = e.champion != null, now = ici();
    s.etat = e; s.journal = s.journal.concat(evts).slice(-40); s.tour_le = iso(now + d); s.agir_le = iso(now + d + DC.RYTHME.souffle);
    s.suite_le = fin && !finie ? iso(now + d + DC.RYTHME.pause) : null; s.finie_le = finie ? iso() : null;
    if (fin) { const g = membre(s, s.sieges[e.gagnant].joueur); if (g) g.manches++; }
    if (finie) { const c = s.sieges[e.champion].joueur; db.cartes_membres.filter(m => m.salon === s.code && s.sieges.some(x => x.joueur === m.joueur)).forEach(m => { m.parties++; if (m.joueur === c) m.victoires++; m.auto = false; m.retards = 0; }); }
  }
  function appliquer(s, action, auto) {
    if (!s.etat || s.etat.gagnant != null) return false;
    let e = s.etat; const bot = !!s.sieges[e.tour].bot, evts = [];
    let r = DC.agir(e, auto ? DC.choisir(e, bot) : action); if (!r) return false;
    e = r.etat; evts.push(r.evt);
    for (let k = 0; auto && k < 2 && (r.evt.t === "contre" || (r.evt.t === "pioche" && r.evt.suite === "choix")); k++) { r = DC.agir(e, DC.choisir(e, bot)); if (!r) break; e = r.etat; evts.push(r.evt); }
    ranger(s, e, evts); return true;
  }
  function mancheSuivante(s) { const e = s.etat; if (!e || e.gagnant == null || e.champion != null || !s.suite_le || ici() < t(s.suite_le)) return;
    const r = DC.mancheSuivante(e, DC.paquetEquilibre(Math.random, e.nb, e.regles.main)); ranger(s, r.etat, [r.evt]); }
  function annuler(s) { db.cartes_membres.filter(m => m.salon === s.code).forEach(m => { m.auto = false; m.retards = 0; });
    Object.assign(s, { etat: null, sieges: [], journal: [], finie_le: null, suite_le: null, annulees: s.annulees + 1 }); }
  function vue(s, j, vu) {
    const now = ici(), ms = membres(s.code); let partie = null;
    if (s.etat) { const i = s.sieges.findIndex(x => x.joueur === j), siege = i < 0 ? null : i;
      partie = { numero: s.partie, etat: DC.vue(s.etat, siege), finie: !!s.finie_le, journal: s.journal.filter(e => e.n > (vu || 0)).map(e => DC.vueEvt(e, siege)),
        limite_le: iso(t(s.tour_le) + 30000), suite_le: s.suite_le, mon_siege: siege,
        sieges: s.sieges.map(x => { const m = x.bot ? null : membre(s, x.joueur); return { pseudo: m ? m.pseudo : x.pseudo, bot: x.bot, moi: !x.bot && x.joueur === j, en_ligne: x.bot || (!!m && now - t(m.vu_le) < 12000), auto: (!!m && m.auto) || (!x.bot && !m),
          reaction: m && m.reaction_le && now - t(m.reaction_le) < 6000 && !amBloque(j, m.joueur) ? { e: m.reaction, t: t(m.reaction_le) } : null }; }) }; }
    return { existe: true, code: s.code, nom: s.nom, ouvert: ouvert(s), max_membres: s.max_membres, maintenant: iso(), membre: !!membre(s, j), hote: s.hote === j,
      tchat: membre(s, j) ? db.cartes_messages.filter(x => x.salon === s.code && !amBloque(j, x.joueur)).reduce((m, x) => Math.max(m, x.id), 0) : 0,
      membres: ms.map(m => { const l = m.joueur !== j ? amLien(j, m.joueur) : null;
        return avecAvatar({ pseudo: m.pseudo, hote: m.joueur === s.hote, moi: m.joueur === j, en_ligne: now - t(m.vu_le) < 12000, parties: m.parties, victoires: m.victoires, manches: m.manches, bloque: amBloque(j, m.joueur),
          lien: !l ? null : l.etat === "ok" ? "ami" : l.a === j ? "envoyee" : "recue" }, db.amis_profils.find(x => x.joueur === m.joueur) || {}); }),
      partie };
  }
  const nouveau = (s, j, ps) => db.cartes_membres.push({ salon: s.code, joueur: j, pseudo: ps, rejoint_le: iso(), vu_le: iso(), parties: 0, victoires: 0, manches: 0, retards: 0, auto: false });
  Object.assign(F, {
    dc_creer({ p_joueur, p_pseudo, p_nom }) { const j = amJ(p_joueur), ps = pseudoOk(p_pseudo); if (j.length < 6 || !ps) return non("pseudo");
      if (db.cartes_salons.filter(x => x.hote === j && ici() - t(x.cree_le) < 86400000).length >= 40) return non("trop_de_salons");
      const s = { code: nid(), nom: (pseudoOk(p_nom) || "Table de " + ps).slice(0, 24), hote: j, max_membres: 6, cree_le: iso(), expire_le: iso(ici() + 30 * 86400000), partie: 0, annulees: 0, etat: null, sieges: [], journal: [],
        lancee_le: null, tour_le: null, agir_le: null, suite_le: null, finie_le: null };
      db.cartes_salons.push(s); nouveau(s, j, ps); return { ok: true, code: s.code }; },
    dc_rejoindre({ p_code, p_joueur, p_pseudo }) { const s = salon(p_code); if (!s) return non("inconnu"); if (!ouvert(s)) return non("ferme");
      const j = amJ(p_joueur), ps = pseudoOk(p_pseudo); if (j.length < 6 || !ps) return non("pseudo");
      const ms = membres(s.code), deja = ms.find(m => m.joueur === j); if (deja) { deja.vu_le = iso(); return { ok: true, deja: true }; }
      if (amBloque(s.hote, j)) return non("refuse"); if (ms.length >= s.max_membres) return non("complet"); if (ms.some(m => m.pseudo.toLowerCase() === ps.toLowerCase())) return non("pseudo_pris");
      nouveau(s, j, ps); return { ok: true }; },
    dc_lancer({ p_code, p_joueur, p_total, p_regles, p_bots }) { const s = salon(p_code), j = amJ(p_joueur); if (!s) return non("inconnu");
      if (s.hote !== j) return non("pas_hote"); if (!ouvert(s)) return non("ferme"); if (enCours(s)) return non("en_cours");
      const humains = membres(s.code).slice(0, 6), h = humains.length, total = Math.min(6, Math.max(2, h, p_total == null ? 2 : p_total)), regles = DC.regles(p_regles), sieges = [];
      let k = 0, b = 0;
      for (let i = 0; i < total; i++) {
        if (k < h && i === Math.floor(k * total / h)) { sieges.push({ bot: false, pseudo: humains[k].pseudo, joueur: humains[k].joueur }); k++; continue; }
        let base = pseudoOk(Array.isArray(p_bots) ? p_bots[b] : ""); if (base.length < 2) base = "Robot " + (b + 1);
        let nom = base; while (sieges.concat(humains).some(x => x.pseudo.toLowerCase() === nom.toLowerCase())) nom = base.slice(0, 13) + (100 + Math.floor(Math.random() * 900));
        sieges.push({ bot: true, pseudo: nom }); b++;
      }
      const r = DC.donner({ nb: total, regles, paquet: DC.paquetEquilibre(Math.random, total, regles.main), premier: Math.floor(Math.random() * total), graine: DC.tirerGraine(Math.random) });
      Object.assign(s, { partie: s.partie + 1, sieges, journal: [], lancee_le: iso(), finie_le: null, suite_le: null });
      db.cartes_membres.filter(m => m.salon === s.code).forEach(m => { m.auto = false; m.retards = 0; });
      ranger(s, r.etat, [r.evt]); return { ok: true, numero: s.partie }; },
    dc_jouer({ p_code, p_joueur, p_n, p_action }) { const s = salon(p_code), j = amJ(p_joueur); if (!s) return non("inconnu");
      // Hors de son tour : « Dernière carte ! » dite après coup, ou « Contre ! ». Le siège est retrouvé ici, jamais lu dans la demande.
      const hors = !!p_action && ["annoncer", "contrer"].includes(p_action.a), siege = hors ? (s.sieges || []).findIndex(x => x.joueur === j) : -1;
      let raison = !s.etat || s.etat.gagnant != null ? "pas_de_partie" : (hors ? siege < 0 : s.sieges[s.etat.tour].joueur !== j) ? "pas_ton_tour" : p_n !== s.etat.n ? "retard" : null;
      if (!raison && !appliquer(s, hors ? { a: p_action.a, j: siege } : p_action, false)) raison = "coup";
      if (raison) return non(raison, { salon: vue(s, j, p_n) });
      const m = membre(s, j); m.vu_le = iso(); m.retards = 0; m.auto = false; return { ok: true, salon: vue(s, j, p_n) }; },
    dc_quitter({ p_code, p_joueur }) { const s = salon(p_code), j = amJ(p_joueur); if (!s) return non("inconnu"); const m = membre(s, j);
      if (enCours(s) && s.sieges.some(x => x.joueur === j)) { if (m) m.auto = true; return { ok: true, auto: true }; }
      if (s.hote !== j && m) db.cartes_membres.splice(db.cartes_membres.indexOf(m), 1); return { ok: true }; },
    dc_reprendre({ p_code, p_joueur }) { const m = membre(salon(p_code), amJ(p_joueur)); if (!m) return { ok: false }; m.auto = false; m.retards = 0; m.vu_le = iso(); return { ok: true }; },
    dc_supprimer({ p_code, p_joueur }) { const s = salon(p_code); if (!s) return non("inconnu"); if (s.hote !== amJ(p_joueur)) return non("pas_hote"); if (!enCours(s)) return non("pas_de_partie"); annuler(s); return { ok: true }; },
    dc_reagir({ p_code, p_joueur, p_reaction }) { const m = membre(salon(p_code), amJ(p_joueur));
      if (!Number.isInteger(p_reaction) || p_reaction < 1 || p_reaction > 6) return non("inconnue");
      if (!m || (m.reaction_le && ici() - t(m.reaction_le) < 1000)) return { ok: false };
      m.reaction = p_reaction; m.reaction_le = iso(); return { ok: true }; },
    dc_etat({ p_code, p_joueur, p_vu }) { const s = salon(p_code), j = amJ(p_joueur); if (!s) return { existe: false };
      if (enCours(s) && t(s.tour_le) < ici() - 24 * 3600000) annuler(s);   // aucun coup depuis 24 heures : partie abandonnée
      const moi = membre(s, j), now = ici();
      if (moi) { moi.vu_le = iso(); db.amis_invitations.forEach(i => { if (i.vers === j && i.jeu === "cartes" && i.code === s.code && i.etat === "envoyee") i.etat = "acceptee"; }); }
      if (s.etat && s.etat.gagnant != null) mancheSuivante(s);
      else if (s.etat && now >= t(s.agir_le)) { const siege = s.sieges[s.etat.tour]; let du = false, retard = false, m = null;
        if (siege.bot) du = true;
        else { m = membre(s, siege.joueur); if (!m || m.auto) du = true; else if (now >= t(s.tour_le) + (now - t(m.vu_le) > 12000 ? 8000 : 30000)) { du = true; retard = true; } }
        if (du) { appliquer(s, null, true); if (retard) { m.retards++; m.auto = m.retards >= 2; } } }
      return vue(s, j, p_vu); },
    // Discussion de la table : mêmes règles que dc_dire / dc_messages (filtre des insultes : tests/tchat_filtre.js).
    dc_dire({ p_code, p_joueur, p_texte }) { const s = salon(p_code), j = amJ(p_joueur), m = membre(s, j), now = ici(); if (!m) return non("pas_membre");
      const texte = TCHAT.nettoyer(p_texte); if (!texte) return non("vide");
      const miens = db.cartes_messages.filter(x => x.salon === s.code && x.joueur === j);
      if (miens.some(x => now - t(x.cree_le) < 1000)) return non("trop_vite"); if (miens.filter(x => now - t(x.cree_le) < 30000).length >= 10) return non("trop");
      const id = 5e6 + ++seq; db.cartes_messages.push({ id, salon: s.code, joueur: j, pseudo: m.pseudo, texte: TCHAT.masquer(texte), cree_le: iso() });
      const gardes = db.cartes_messages.filter(x => x.salon === s.code).slice(-60); db.cartes_messages = db.cartes_messages.filter(x => x.salon !== s.code || gardes.includes(x));
      return { ok: true, id }; },
    dc_messages({ p_code, p_joueur, p_apres }) { const s = salon(p_code), j = amJ(p_joueur); if (!membre(s, j)) return non("pas_membre");
      return { ok: true, messages: db.cartes_messages.filter(x => x.salon === s.code && x.id > (p_apres || 0) && !amBloque(j, x.joueur)).slice(-40).map(x => ({ id: x.id, pseudo: x.pseudo, moi: x.joueur === j, texte: x.texte, t: t(x.cree_le) })) }; },
  });
  return {
    ouvert: (code, j) => { const s = salon(code); return !!s && ouvert(s) && !!membre(s, j); },
    // L'hôte qui bloque un joueur le sort de ses tables (comme _amis_bloquer).
    bloquer: (qui, cible) => { db.cartes_membres = db.cartes_membres.filter(m => !(m.joueur === cible && salon(m.salon).hote === qui)); },
    // Comme _amis_cible avec jeu: "cartes" : {salon, pseudo} ou {salon, message} → le joueur visé.
    cible: (j, c) => { const s = salon(c.salon), moi = membre(s, j); if (!moi) return null;
      const o = typeof c.message === "number" ? db.cartes_messages.find(x => x.salon === s.code && x.id === c.message) : membres(s.code).find(m => m.pseudo.toLowerCase() === String(c.pseudo || "").trim().toLowerCase());
      return !o || o.joueur === j ? null : { joueur: o.joueur, pseudo: o.pseudo, salon: s.code, mon_pseudo: moi.pseudo, jeu: "cartes" }; },
    membres: (code) => { const s = salon(code); return s ? membres(s.code) : null; },
    textes: (code, joueur) => db.cartes_messages.filter(x => x.salon === code && x.joueur === joueur).slice(-10).map(x => x.texte),
    // Outils des tests : état imposé (fusionné dans la manche en cours, le chrono du tour repart), horloges avancées de ms, joueurs passés « absents ».
    etat: (code, o) => { const s = salon(code); if (s && s.etat) { Object.assign(s.etat, o); s.tour_le = iso(); s.agir_le = iso(ici() + DC.RYTHME.souffle); } return !!(s && s.etat); },
    avancer: (code, ms) => { const s = salon(code); if (s) ["tour_le", "agir_le", "suite_le"].forEach(k => { if (s[k]) s[k] = iso(t(s[k]) - ms); }); return !!s; },
    absents: (code) => membres(String(code).toUpperCase()).forEach(m => { m.vu_le = iso(ici() - 60000); }),
  };
};
