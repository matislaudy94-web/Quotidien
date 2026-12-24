// Base simulée des COMPTES : reproduit sql/2026-12-25_comptes.sql pour tests/serveur_test.js. Les vraies fonctions (empreintes,
// blocage après dix essais) sont vérifiées par tests/test_comptes_sql.js ; ici les secrets restent en clair, en mémoire.
module.exports = ({ db, F }) => {
  const C = db.comptes = [], S = db.comptes_sessions = [], copie = (x) => JSON.parse(JSON.stringify(x)); let n = 0;
  const hasard = (l, a) => Array.from({ length: l }, () => a[Math.floor(Math.random() * a.length)]).join(""), code = () => hasard(12, "ABCDEFGHJKMNPQRSTUVWXYZ23456789");
  const session = (c) => { const j = hasard(64, "0123456789abcdef"); S.push({ jeton: j, compte: c.id }); return j; }, non = (raison) => ({ ok: false, raison });
  const de = (j) => { const s = S.find(x => x.jeton === j); return s && C.find(c => c.id === s.compte); }, par = (nom) => C.find(c => c.cle === String(nom || "").trim().toLowerCase());
  const vue = (c) => copie({ nom: c.nom, joueur: c.joueur, participant: c.participant, rev: c.rev, donnees: c.donnees });
  F.cp_creer = (a) => { const nom = String(a.p_nom || "").trim(); if (!/^[\p{L}\p{N}_.-]{3,16}$/u.test(nom)) return non("nom"); if (String(a.p_mdp || "").length < 6) return non("mdp"); if (!/^[a-zA-Z0-9]{4,40}$/.test(a.p_joueur || "")) return non("appareil");
    if (par(nom)) return non("pris"); if (C.some(c => c.joueur === a.p_joueur)) return non("deja");
    const c = { id: ++n, nom, cle: nom.toLowerCase(), mdp: a.p_mdp, secours: code(), joueur: a.p_joueur, participant: a.p_participant || null, donnees: copie(a.p_donnees || {}), rev: 1 }; C.push(c); return { ok: true, jeton: session(c), nom, rev: 1, secours: c.secours }; };
  F.cp_connecter = (a) => { const c = par(a.p_nom); return c && c.mdp === a.p_mdp ? { ok: true, jeton: session(c), ...vue(c) } : non("identifiants"); };
  F.cp_secours = (a) => { if (String(a.p_mdp || "").length < 6) return non("mdp"); const c = par(a.p_nom); if (!c || c.secours !== String(a.p_code || "").toUpperCase().replace(/[^A-Z0-9]/g, "")) return non("identifiants");
    c.mdp = a.p_mdp; c.secours = code(); for (let i = S.length; i--;) if (S[i].compte === c.id) S.splice(i, 1); return { ok: true, jeton: session(c), secours: c.secours, ...vue(c) }; };
  F.cp_lire = (a) => { const c = de(a.p_jeton); if (!c) return non("session"); const v = vue(c); if (v.rev === a.p_rev) delete v.donnees; return { ok: true, ...v }; };
  F.cp_sauver = (a) => { const c = de(a.p_jeton); if (!c) return non("session"); if (c.rev !== a.p_rev) return { ok: false, raison: "conflit", ...vue(c) }; c.donnees = copie(a.p_donnees); c.rev++; c.participant = c.participant || a.p_participant || null; return { ok: true, rev: c.rev }; };
  const fermer = (j) => { const i = S.findIndex(x => x.jeton === j); if (i >= 0) S.splice(i, 1); };
  F.cp_deconnecter = (a) => { fermer(a.p_jeton); return { ok: true }; };
  F.cp_supprimer = (a) => { const c = de(a.p_jeton); if (!c) return non("session"); if (c.mdp !== a.p_mdp) return non("identifiants"); C.splice(C.indexOf(c), 1); for (let i = S.length; i--;) if (S[i].compte === c.id) S.splice(i, 1); return { ok: true }; };
};
