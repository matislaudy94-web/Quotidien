// Base simulée des CONVERSATIONS : reproduit sql/2026-12-22_conversations.sql pour tests/serveur_test.js.
// Les vraies fonctions SQL sont vérifiées à part, sur un Postgres en mémoire, par tests/test_conversations_sql.js.
module.exports = ({ db, F, t, maintenant, amJ, amProfil, amEnLigne, amLien, amBloque, avecAvatar, TCHAT, PUISSANCE, ECHECS, NAVALE, DAMES, COULEUR, YAMS, SZPAKI, BATAILLE, SEMBLANT, CRAYON, QUIZ, LIEUX, POKER }) => {
  db.conv_fils = []; db.conv_membres = []; db.conv_messages = [];
  let seq = 0;
  const iso = () => maintenant().toISOString(), age = (x) => maintenant().getTime() - t(x.cree_le);
  const non = (raison) => ({ ok: false, raison });
  const amis = (a, b) => { const l = amLien(a, b); return !!l && l.etat === "ok"; };
  const membres = (c) => db.conv_membres.filter(m => m.conversation === c), moi = (c, j) => db.conv_membres.find(m => m.conversation === c && m.joueur === j);
  const fil = (c) => db.conv_fils.find(f => f.id === c), messages = (c) => db.conv_messages.filter(m => m.conversation === c);
  const ouverte = (f, j) => !f.duo || membres(f.id).some(m => m.joueur !== j && amis(j, m.joueur));
  const nettoyer = (x, max) => Array.from(String(x == null ? "" : x).replace(/[\s\u0000-\u001f\u007f]+/g, " ").trim()).slice(0, max).join("");
  const ajouter = (c, j, genre, plus) => { const m = Object.assign({ id: ++seq, conversation: c, joueur: j, pseudo: amProfil(j).pseudo, genre, texte: "", jeu: null, code: null, bilan: null, cree_le: iso() }, plus); db.conv_messages.push(m); return m.id; };
  const cibles = (j, liens) => [...new Set(db.amis_liens.filter(l => (liens || []).includes(l.id) && l.etat === "ok" && (l.a === j || l.b === j)).map(l => l.a === j ? l.b : l.a))];
  const TABLES = { chevaux: () => [db.chevaux_salons, db.chevaux_membres, "salon"], bac: () => [db.bac_salons, db.bac_membres, "salon"], defi: () => [db.groupes, db.membres, "groupe"], puissance: () => [db.p4_salons, db.p4_membres, "salon"], navale: () => [db.bn_salons, db.bn_membres, "salon"], dames: () => [db.dm_salons, db.dm_membres, "salon"], couleur: () => [db.pc_salons, db.pc_membres, "salon"], yams: () => [db.ym_salons, db.ym_membres, "salon"], szpaki: () => [db.sz_salons, db.sz_membres, "salon"], bataille: () => [db.bt_salons, db.bt_membres, "salon"], semblant: () => [db.fx_salons, db.fx_membres, "salon"], crayon: () => [db.cr_salons, db.cr_membres, "salon"], quiz: () => [db.qz_salons, db.qz_membres, "salon"], lieux: () => [db.ou_salons, db.ou_membres, "salon"], poker: () => [db.pk_salons, db.pk_membres, "salon"], cartes: () => [db.cartes_salons, db.cartes_membres, "salon"], echecs: () => [db.echecs_salons, db.echecs_membres, "salon"] };
  const salon = (jeu, code, j) => { const [ss, ms, cle] = TABLES[jeu] ? TABLES[jeu]() : [[], [], "salon"], s = ss.find(x => x.code === code); if (!s) return { ouvert: false, max: 0, nb: 0, membre: false };
    const l = ms.filter(m => m[cle] === code); return Object.assign({ ouvert: t(s.expire_le) > maintenant().getTime(), max: s.max_membres, nb: l.length, membre: l.some(m => m.joueur === j) }, jeu === "puissance" ? PUISSANCE.plus(code, j) : jeu === "echecs" ? ECHECS.plus(code, j) : jeu === "navale" ? NAVALE.plus(code, j) : jeu === "dames" ? DAMES.plus(code, j) : jeu === "couleur" ? COULEUR.plus(code, j) : jeu === "yams" ? YAMS.plus(code, j) : jeu === "szpaki" ? SZPAKI.plus(code, j) : jeu === "bataille" ? BATAILLE.plus(code, j) : jeu === "semblant" ? SEMBLANT.plus(code, j) : jeu === "crayon" ? CRAYON.plus(code, j) : jeu === "quiz" || jeu === "lieux" ? { a_moi: false } : jeu === "poker" ? POKER.plus(code, j) : {}); };
  function bilan(jeu, code) {
    const tri = (l) => l.sort((a, b) => b.v - a.v || (a.p < b.p ? -1 : 1));
    if (jeu === "chevaux") { const s = db.chevaux_salons.find(x => x.code === code); if (!s) return null;
      return { n: s.partie - (s.annulees || 0) - (s.etat && !s.finie_le ? 1 : 0), scores: tri(db.chevaux_membres.filter(m => m.salon === code && m.parties > 0).map(m => ({ j: m.joueur, p: m.pseudo, v: m.victoires }))) }; }
    if (jeu === "cartes") { const s = db.cartes_salons.find(x => x.code === code); if (!s) return null;
      return { n: Math.max(0, s.partie - s.annulees - (s.etat && !s.finie_le ? 1 : 0)), scores: tri(db.cartes_membres.filter(m => m.salon === code && m.parties > 0).map(m => ({ j: m.joueur, p: m.pseudo, v: m.victoires }))) }; }
    if (jeu === "bac") { if (!db.bac_salons.some(x => x.code === code)) return null; const ms = db.bac_manches.filter(m => m.salon === code && m.close_le), v = {};
      ms.forEach(m => { const r = db.bac_reponses.filter(x => x.manche === m.id), max = Math.max(...r.map(x => x.total || 0)); r.forEach(x => { v[x.joueur] = (v[x.joueur] || 0) + (x.total > 0 && x.total === max ? 1 : 0); }); });
      return { n: ms.length, scores: tri(db.bac_membres.filter(m => m.salon === code && m.joueur in v).map(m => ({ j: m.joueur, p: m.pseudo, v: v[m.joueur] }))) }; }
    if (jeu === "echecs") return ECHECS.bilan(code);
    if (jeu === "couleur") return COULEUR.bilan(code);
    if (jeu === "yams") return YAMS.bilan(code);
    if (jeu === "szpaki") return SZPAKI.bilan(code);
    if (jeu === "bataille") return BATAILLE.bilan(code);
    if (jeu === "semblant") return SEMBLANT.bilan(code);
    if (jeu === "crayon") return CRAYON.bilan(code);
    if (jeu === "quiz") return QUIZ.bilan(code); if (jeu === "lieux") return LIEUX.bilan(code);
    if (jeu === "poker") return POKER.bilan(code);
    if (jeu === "dames") { const s = db.dm_salons.find(x => x.code === code); if (!s) return null;
      return { n: s.partie - (s.partie && s.gagnant === null ? 1 : 0), scores: tri(db.dm_membres.filter(m => m.salon === code && m.parties > 0).map(m => ({ j: m.joueur, p: m.pseudo, v: m.victoires }))) }; }
    if (jeu === "navale") { const s = db.bn_salons.find(x => x.code === code); if (!s) return null;
      return { n: s.partie - (s.partie && s.gagnant === null ? 1 : 0), scores: tri(db.bn_membres.filter(m => m.salon === code && m.parties > 0).map(m => ({ j: m.joueur, p: m.pseudo, v: m.victoires }))) }; }
    if (jeu === "puissance") { const s = db.p4_salons.find(x => x.code === code); if (!s) return null;
      return { n: s.partie - (s.partie && s.gagnant === null ? 1 : 0), scores: tri(db.p4_membres.filter(m => m.salon === code && m.parties > 0).map(m => ({ j: m.joueur, p: m.pseudo, v: m.victoires }))) }; }
    if (!db.groupes.some(x => x.code === code)) return null; const g = F.g_etat({ p_code: code, p_joueur: "" });
    return { n: g.manches_jouees, scores: tri(g.general.filter(x => x.manches).map(x => ({ j: db.membres.find(m => m.groupe === code && m.pseudo === x.pseudo).joueur, p: x.pseudo, v: x.victoires }))) };
  }
  const majBilans = (c, nb) => messages(c).filter(m => m.genre === "partie" && age(m) < 38 * 86400000).slice(-nb).forEach(m => { const b = bilan(m.jeu, m.code); if (!b) return;
    m.bilan = { n: b.n, scores: b.scores.concat(((m.bilan || {}).scores || []).filter(v => !b.scores.some(w => w.j === v.j))) }; });
  const publicBilan = (b, j) => b && { n: b.n, scores: b.scores.slice().sort((x, y) => y.v - x.v || (x.p < y.p ? -1 : 1)).map(x => ({ pseudo: x.p, moi: x.j === j, v: x.v })) };
  const vueMembres = (c, j) => membres(c).sort((a, b) => t(a.ajoute_le) - t(b.ajoute_le) || a.id - b.id).map(m => { const p = amProfil(m.joueur);
    return avecAvatar({ id: m.id, pseudo: p.pseudo, moi: m.joueur === j, lien: amis(j, m.joueur) ? amLien(j, m.joueur).id : null, en_ligne: amis(j, m.joueur) ? amEnLigne(p) : null, bloque: amBloque(j, m.joueur) }, p); });
  const nonLus = (m, j) => messages(m.conversation).filter(x => x.id > Math.max(m.lu, m.depuis) && x.joueur !== j && x.genre !== "info" && !amBloque(j, x.joueur)).length;
  const visibles = (m, j) => messages(m.conversation).filter(x => x.id > m.depuis && (x.genre === "info" || !amBloque(j, x.joueur)));
  const bloques = (l) => db.amis_blocages.some(b => l.includes(b.qui) && l.includes(b.cible));
  function joindre(c, js) {
    const deja = membres(c).map(m => m.joueur); if (new Set(deja.concat(js)).size > 8) return "complet";
    if (db.amis_blocages.some(b => (js.includes(b.qui) && (js.includes(b.cible) || deja.includes(b.cible))) || (js.includes(b.cible) && deja.includes(b.qui)))) return "refuse";
    const max = Math.max(0, ...messages(c).map(m => m.id)); js.filter(x => !deja.includes(x)).forEach(x => db.conv_membres.push({ id: ++seq, conversation: c, joueur: x, depuis: max, lu: max, ajoute_le: iso() })); return "ok";
  }
  function creerGroupe(j, autres, nom) {
    if (autres.length > 7) return non("complet"); if (db.conv_fils.filter(f => f.cree_par === j && !f.duo && age(f) < 86400000).length >= 20) return non("trop"); if (bloques(autres.concat(j))) return non("refuse");
    const id = ++seq; db.conv_fils.push({ id, duo: null, nom: TCHAT.masquer(nettoyer(nom, 24)), cree_par: j, cree_le: iso() }); joindre(id, autres.concat(j)); ajouter(id, j, "info", { texte: "a créé la conversation" }); return { ok: true, id };
  }
  Object.assign(F, {
    m_ouvrir({ p_joueur, p_liens, p_nom }) { const j = amJ(p_joueur), c = cibles(j, p_liens); if (!c.length || c.length !== new Set(p_liens).size) return non("plus_amis"); if (c.length > 1) return creerGroupe(j, c, p_nom);
      const duo = [j, c[0]].sort().join("|"); let f = db.conv_fils.find(x => x.duo === duo); if (!f) { f = { id: ++seq, duo, nom: "", cree_par: j, cree_le: iso() }; db.conv_fils.push(f); }
      [j, c[0]].forEach(x => { if (!moi(f.id, x)) db.conv_membres.push({ id: ++seq, conversation: f.id, joueur: x, depuis: 0, lu: 0, ajoute_le: iso() }); }); return { ok: true, id: f.id }; },
    m_ajouter({ p_joueur, p_conv, p_liens }) { const j = amJ(p_joueur), f = fil(p_conv); let c = cibles(j, p_liens); if (!f || !moi(p_conv, j)) return non("pas_membre");
      if (f.duo) { if (!ouverte(f, j)) return non("plus_amis"); c = [...new Set(c.concat(membres(f.id).map(m => m.joueur).filter(x => x !== j)))]; return c.length < 2 ? non("deja") : creerGroupe(j, c, ""); }
      c = c.filter(x => !moi(f.id, x)); if (!c.length) return non("deja"); const e = joindre(f.id, c); if (e !== "ok") return non(e);
      ajouter(f.id, j, "info", { texte: "a ajouté " + c.map(x => amProfil(x).pseudo).sort().join(", ") }); return { ok: true, id: f.id }; },
    m_quitter({ p_joueur, p_conv }) { const j = amJ(p_joueur), f = fil(p_conv), m = moi(p_conv, j); if (!f || !m) return non("pas_membre");
      if (f.duo) { m.depuis = m.lu = Math.max(0, ...messages(f.id).map(x => x.id)); return { ok: true }; }
      ajouter(f.id, j, "info", { texte: "a quitté la conversation" }); db.conv_membres.splice(db.conv_membres.indexOf(m), 1);
      if (!membres(f.id).length) { db.conv_fils.splice(db.conv_fils.indexOf(f), 1); db.conv_messages = db.conv_messages.filter(x => x.conversation !== f.id); } return { ok: true }; },
    m_dire({ p_joueur, p_conv, p_texte }) { const j = amJ(p_joueur), f = fil(p_conv); if (!f || !moi(p_conv, j)) return non("pas_membre"); if (!ouverte(f, j)) return non("plus_amis");
      const texte = nettoyer(p_texte, 300); if (!texte) return non("vide"); const miens = db.conv_messages.filter(x => x.joueur === j && x.genre === "texte");
      if (miens.some(x => age(x) < 1000)) return non("trop_vite"); if (miens.filter(x => age(x) < 30000).length >= 10) return non("trop"); return { ok: true, id: ajouter(f.id, j, "texte", { texte: TCHAT.masquer(texte) }) }; },
    m_partie({ p_joueur, p_conv, p_jeu, p_code }) { const j = amJ(p_joueur), f = fil(p_conv), code = String(p_code || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase(); if (!f || !moi(p_conv, j)) return non("pas_membre"); if (!ouverte(f, j)) return non("plus_amis");
      const s = salon(p_jeu, code, j); if (!s.ouvert || !s.membre) return non("salon"); if (db.amis_invitations.filter(i => i.de === j && age(i) < 3600000).length >= 60) return non("trop");
      const deja = messages(f.id).find(x => x.genre === "partie" && x.jeu === p_jeu && x.code === code), id = deja ? deja.id : ajouter(f.id, j, "partie", { jeu: p_jeu, code }), vers = membres(f.id).map(m => m.joueur).filter(x => x !== j);
      db.amis_invitations = db.amis_invitations.filter(i => !(i.de === j && vers.includes(i.vers) && i.jeu === p_jeu && i.code === code && i.etat === "envoyee"));
      const inv = vers.filter(x => !amBloque(x, j) && !amBloque(j, x)); inv.forEach(x => db.amis_invitations.push({ id: 1e6 + ++seq, de: j, vers: x, jeu: p_jeu, code, cree_le: iso(), expire_le: new Date(maintenant().getTime() + 600000).toISOString(), etat: "envoyee" }));
      return { ok: true, id, envoyees: inv.length }; },
    // sql/2026-12-23_discussion_en_partie.sql : la conversation où la carte de ce salon est posée et dont je suis membre.
    m_de_partie({ p_joueur, p_jeu, p_code }) { const j = amJ(p_joueur), code = String(p_code || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
      const x = db.conv_messages.filter(m => m.genre === "partie" && m.jeu === p_jeu && m.code === code && moi(m.conversation, j)).pop(); return { ok: true, id: x ? x.conversation : null }; },
    m_messages({ p_joueur, p_conv, p_apres, p_avant }) { const j = amJ(p_joueur), f = fil(p_conv), m = moi(p_conv, j); if (!f || !m) return non("pas_membre");
      const tous = messages(f.id), max = Math.max(0, ...tous.map(x => x.id)); if (p_avant == null) { majBilans(f.id, p_apres == null ? 40 : 3); m.lu = Math.max(m.lu, max); }
      const msg = visibles(m, j).filter(x => x.id > (p_apres || 0) && (p_avant == null || x.id < p_avant)).slice(-40).map(x => { const p = amProfil(x.joueur), o = moi(f.id, x.joueur);
        return { id: x.id, genre: x.genre, moi: x.joueur === j, pseudo: p ? p.pseudo : x.pseudo, membre: o ? o.id : null, texte: x.texte, jeu: x.jeu, code: x.code, t: t(x.cree_le), salon: x.genre === "partie" ? salon(x.jeu, x.code, j) : null, bilan: publicBilan(x.bilan, j) }; });
      if (p_avant != null) return { ok: true, messages: msg };
      const cartes = tous.filter(x => x.genre === "partie" && x.id > m.depuis);
      const palmares = ["bac", "bataille", "chevaux", "couleur", "crayon", "dames", "defi", "echecs", "lieux", "puissance", "navale", "poker", "quiz", "semblant", "szpaki", "yams"].map(jeu => { const l = cartes.filter(x => x.jeu === jeu && x.bilan), s = {}; l.forEach(x => x.bilan.scores.forEach(y => { s[y.j] = { pseudo: y.p, moi: y.j === j, v: (s[y.j] ? s[y.j].v : 0) + y.v }; }));
        return { jeu, n: l.reduce((a, x) => a + x.bilan.n, 0), scores: Object.values(s).sort((a, b) => b.v - a.v || (a.pseudo < b.pseudo ? -1 : 1)) }; }).filter(x => x.n > 0);
      return { ok: true, id: f.id, duo: !!f.duo, nom: f.nom, ouverte: ouverte(f, j), max: 8, dernier: max, membres: vueMembres(f.id, j), messages: msg,
        parties: cartes.slice(-3).reverse().map(x => ({ id: x.id, salon: salon(x.jeu, x.code, j), bilan: publicBilan(x.bilan, j) })), palmares }; },
  });
  return {
    // Les deux clés ajoutées à am_pouls.
    pouls: (j, complet) => ({ non_lus: Math.min(99, db.conv_membres.filter(m => m.joueur === j).reduce((n, m) => n + nonLus(m, j), 0)),
      conversations: !complet ? null : db.conv_membres.filter(m => m.joueur === j).map(m => { const f = fil(m.conversation), x = visibles(m, j).pop(); return { f, m, x }; })
        .filter(({ f, x }) => !f.duo || (x && !membres(f.id).some(o => amBloque(j, o.joueur)))).sort((a, b) => (b.x ? b.x.id : 0) - (a.x ? a.x.id : 0) || b.f.id - a.f.id).slice(0, 50)
        .map(({ f, m, x }) => ({ id: f.id, duo: !!f.duo, nom: f.nom, membres: vueMembres(f.id, j), non_lus: nonLus(m, j), dernier: x ? { pseudo: x.pseudo, moi: x.joueur === j, genre: x.genre, texte: x.texte.slice(0, 80), jeu: x.jeu, t: t(x.cree_le) } : null })) }),
    // Le joueur visé par { conversation, message } ou { conversation, membre }.
    cible: (j, c) => { const m = moi(c.conversation, j); if (!m) return null; const o = typeof c.message === "number" ? messages(c.conversation).find(x => x.id === c.message) : membres(c.conversation).find(x => x.id === c.membre);
      return !o || o.joueur === j ? null : { joueur: o.joueur, pseudo: o.pseudo || amProfil(o.joueur).pseudo, salon: null, mon_pseudo: amProfil(j).pseudo }; },
    textes: (j, c, joueur) => { const m = moi(c.conversation, j); return messages(c.conversation).filter(x => x.id > m.depuis && x.joueur === joueur && x.genre === "texte").slice(-10).map(x => x.texte); },
    vieillir: (ms) => db.conv_messages.forEach(x => { x.cree_le = new Date(t(x.cree_le) - ms).toISOString(); }),
  };
};
