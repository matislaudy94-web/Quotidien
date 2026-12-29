// Serveur de test LOCAL : sert les fichiers du prototype et simule la base (en mémoire).
// La logique de classement des visites reproduit celle des fonctions SQL (testées séparément sur la vraie base).
const http = require("http"), fs = require("fs"), path = require("path");
const RACINE = path.join(__dirname, "..");
const CODE = "code-test";
const db = { sessions: [], participants: [], rappels: [], evenements: [], salons: [], scores: [], groupes: [], membres: [], manches: [], resultats: [] };
// ---- Groupes du Défi (reproduit les fonctions SQL g_*) ----
const pseudoOk = (p) => String(p || "").trim().replace(/[<>"&]/g, "").slice(0, 16);
const t = (d) => new Date(d).getTime();
function statutManche(m) {
  const now = maintenant().getTime();
  if (m.close_le) return "terminee";
  if (now < t(m.demarre_le)) return "compte_a_rebours";
  const nMembres = db.membres.filter(x => x.groupe === m.groupe && t(x.rejoint_le) <= t(m.lancee_le)).length;
  const rs = db.resultats.filter(r => r.manche === m.id);
  const finis = rs.filter(r => r.termine_le).length, enCours = rs.filter(r => !r.termine_le && now - t(r.commence_le) < 16 * 60000).length;
  if (finis >= nMembres) return "terminee";
  if (enCours === 0 && now > t(m.demarre_le) + 16 * 60000) return "terminee";
  return "en_cours";
}
const cloturable = (m) => statutManche(m) === "en_cours" && db.resultats.some(r => r.manche === m.id && r.termine_le) && !db.resultats.some(r => r.manche === m.id && !r.termine_le && maintenant().getTime() - t(r.commence_le) < 16 * 60000);
const derniereManche = (code) => db.manches.filter(m => m.groupe === code).sort((a, b) => b.numero - a.numero)[0];
let decalageJours = 0; // pour simuler « le lendemain »
const maintenant = () => new Date(Date.now() + decalageJours * 86400000);
const jour = (d) => new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(new Date(d));
const nid = () => Math.random().toString(36).slice(2, 8).toUpperCase();
// ---- Petit bac (reproduit sql/2026-12-21_petit_bac.sql, fonction par fonction) ----
db.bac_salons = []; db.bac_membres = []; db.bac_manches = []; db.bac_reponses = []; db.bac_votes = [];
// Personnage des joueurs. _avatar_propre : seulement les 11 choix du catalogue, valeurs courtes en minuscules ; null si rien d'utilisable.
db.compteurs = { perso_avatar: 0 };
const AV_CLES = ["bouche", "chapeau", "cheveux", "coiffure", "costume", "espece", "fond", "lunettes", "tenue", "tuile", "yeux"];
function avatarPropre(p) {
  if (!p || typeof p !== "object" || Array.isArray(p) || JSON.stringify(p).length > 1000) return null;
  const r = {}; for (const k of AV_CLES) { const v = p[k]; if (v == null || typeof v === "object") continue; if (/^[a-z0-9_-]{1,24}$/.test(String(v))) r[k] = String(v); }
  return Object.keys(r).length ? r : null;
}
// /__test/base_sans_avatar?oui=1 : la base d'avant ce fichier SQL (pas de clé « avatar » dans les états, pas de fonction perso_avatar).
let baseSansAvatar = false;
let baseSansTemps = false;   // base d'avant le départage au temps : b_etat ne renvoie pas « temps »
const avecAvatar = (m, ligne) => baseSansAvatar ? m : Object.assign(m, { avatar: ligne.avatar || null });
const BAC_AVEC = "àâäáãåçéèêëíìîïñóòôöõúùûüýÿ", BAC_SANS = "aaaaaaceeeeiiiinooooouuuuyy";
function bacNorme(x) { let r = ""; for (const c of String(x == null ? "" : x).toLowerCase().replace(/œ/g, "oe").replace(/æ/g, "ae")) { const i = BAC_AVEC.indexOf(c); r += i < 0 ? c : BAC_SANS[i]; } return r.replace(/[^a-z0-9]+/g, " ").trim(); }
const bacSansArticle = (n) => n.replace(/^(?:le|la|les|l|un|une|des|du|de|d|the) /, "") || n;
const bacCle = (x) => bacSansArticle(bacNorme(x)).replace(/ /g, "");
const bacCommence = (x, l) => { const n = bacNorme(x), k = String(l || "").toLowerCase(); return !!n && !!k && bacCle(x).length >= 2 && (n[0] === k || bacSansArticle(n)[0] === k); };
// « Même mot » (fonction SQL _bac_meme) : la règle de bac.js elle-même ; tests/test_bac_sql.js vérifie que le SQL donne pareil.
const bacMeme = (() => { const window = {}; require("vm").runInNewContext(require("fs").readFileSync(require("path").join(__dirname, "..", "bac.js"), "utf8"), { window, localStorage: { getItem: () => null, setItem() {} } }); return window.QuotidienBac.meme; })();
const bacSalon = (code) => db.bac_salons.find(x => x.code === String(code == null ? "" : code).toUpperCase().trim());
// Qui tient le rôle de l'hôte (reproduit sql/2026-12-29_petit_bac_hote_absent.sql) : l'hôte s'il est là, sinon le premier arrivé des présents.
const bacHote = (s) => { const l = db.bac_membres.filter(x => x.salon === s.code && maintenant().getTime() - t(x.vu_le) < 12000).sort((a, b) => t(a.rejoint_le) - t(b.rejoint_le)); return l.length && !l.some(x => x.joueur === s.hote) ? l[0].joueur : s.hote; };
// Qui peut lancer aux petits chevaux, à la bataille et au tournoi d'échecs (reproduit sql/2026-12-29_lancer_sans_hote.sql).
const lanceur = (X, s) => { const l = db[X + "_membres"].filter(x => x.salon === s.code && maintenant().getTime() - t(x.vu_le) < 12000).sort((a, b) => X === "bt" ? a.siege - b.siege : t(a.rejoint_le) - t(b.rejoint_le) || (a.pseudo < b.pseudo ? -1 : 1)); return l.length && !l.some(x => x.joueur === s.hote) ? l[0].joueur : s.hote; };
const bacDerniere = (code) => db.bac_manches.filter(m => m.salon === code).sort((a, b) => b.numero - a.numero)[0];
function bacPhase(m) { const now = maintenant().getTime();
  if (m.close_le) return "terminee"; if (now < t(m.demarre_le)) return "compte_a_rebours"; if (now < t(m.fin_le)) return "jeu";
  if (now < t(m.fin_le) + 3000) return "collecte"; return "a_clore"; }
// Copies d'une manche : état et points de chaque réponse (fonction SQL _bac_copies). Points : 2 seul, 1 en double, 0 sinon.
function bacCopies(m) { const rs = db.bac_reponses.filter(r => r.manche === m.id), nb = m.categories.length, lignes = [];
  for (const r of rs) for (let i = 0; i < nb; i++) { const texte = String(r.reponses[i] == null ? "" : r.reponses[i]).trim();
    const auto = bacNorme(texte) === "" ? "vide" : bacCle(texte).length < 2 ? "court" : bacCommence(texte, m.lettre) ? "ok" : "lettre";
    const vs = db.bac_votes.filter(v => v.manche === m.id && v.cible === r.joueur && v.categorie === i), autres = rs.length - 1;
    const nbContre = vs.filter(v => v.note === 0).length, nbPour = vs.filter(v => v.note >= 1).length;
    // « pour » : les autres joueurs qui acceptent la réponse. Elle commence par la lettre : tous sauf ceux qui la contestent. Hors lettre : ceux qui l'accordent.
    const pour = auto === "ok" ? autres - nbContre : auto === "vide" ? 0 : nbPour;
    lignes.push({ joueur: r.joueur, cat: i, texte, auto, pour, refus: auto === "vide" ? 0 : Math.max(autres - pour, 0),
      refuse: auto === "ok" ? (autres - pour) * 2 > autres : auto === "vide" ? false : !(pour * 2 > autres) }); }
  for (const c of lignes) { const valide = c.auto !== "vide" && !c.refuse;
    const meme = lignes.some(d => d.cat === c.cat && d.joueur !== c.joueur && d.auto !== "vide" && !d.refuse && bacMeme(d.texte, c.texte, m.categories[c.cat].id));
    c.doublon = valide && meme; c.points = !valide ? 0 : meme ? 1 : 2; }
  return lignes; }
function bacTotaux(m) { const cs = bacCopies(m); // fonction SQL _bac_totaux
  for (const r of db.bac_reponses.filter(x => x.manche === m.id)) { const mes = cs.filter(c => c.joueur === r.joueur).sort((a, b) => a.cat - b.cat); r.points = mes.map(c => c.points); r.total = r.points.reduce((a, b) => a + b, 0); } }
function bacCloturer(m) { if (m.close_le) return; bacTotaux(m); m.close_le = maintenant().toISOString(); }
const bacJeton = (m, joueur, cat) => md5(`${m.id}:${joueur}:${cat}`).slice(0, 12); // fonction SQL _bac_jeton
// Nouvelle manche d'un salon, avec le tour de lettres (fonction SQL _bac_nouvelle_manche).
function bacNouvelleManche(code, cats, lettres, duree) { const toutes = db.bac_manches.filter(x => x.salon === code).sort((a, b) => a.numero - b.numero), m = toutes[toutes.length - 1];
  let tour = ""; for (const x of toutes) tour = tour.includes(x.lettre) ? x.lettre : tour + x.lettre;
  let neuves = lettres.split("").filter(l => !tour.includes(l)).join(""); if (!neuves) neuves = lettres.split("").filter(l => !m || l !== m.lettre).join(""); if (!neuves) neuves = lettres;
  const lettre = neuves[Math.floor(Math.random() * neuves.length)], now = maintenant().getTime(), numero = (m ? m.numero : 0) + 1;
  db.bac_manches.push({ id: db.bac_manches.length + 1, salon: code, numero, lettre, categories: cats, duree_s: duree, lancee_le: new Date(now + 1).toISOString(),
    demarre_le: new Date(now + 6000).toISOString(), fin_le: new Date(now + 6000 + duree * 1000).toISOString(), stop_par: null, close_le: null });
  return numero; }
const BAC_PAUSE = 30000; // délai avant le départ automatique de la manche suivante
// ---- Grille servie par le serveur (reproduit sql/2026-11-14_grille_serveur.sql, fonction par fonction) ----
db.grilles_serveur = []; db.parties = []; db.notif_abonnements = [];
const md5 = (s) => require("crypto").createHash("md5").update(s, "utf8").digest("hex");
const GS_DIFF = { facile: 0, intermediaire: 1, difficile: 2 };
const CLE_NOTIF_TEST = "BPnJFWIeYJRxcVXzHdm1f8mNwt2zUH1cSXEAcFBvQ7dRZ9mZrCqXvVlZP3gWMbKDcbXRXqtqmEpXkBFHmgo7Ho8"; // clé publique d'envoi factice (87 caractères)
let interrupteurs = {}; // interrupteurs de config.js imposés par un test (/__test/interrupteurs?chevaux=essai), sinon valeurs par défaut
let grilleServeur = process.env.GRILLE_SERVEUR === "1"; // interrupteur servi dans config.js (éteint par défaut)
const gsParticipant = (id) => db.participants.find(x => x.id === String(id || "").toUpperCase());
// Grille du jour d'un participant : grille forcée, sinon calendrier de sa session à la date du jour (heure de Paris).
function gsIdDuJour(p) { const s = db.sessions.find(x => x.id === p.session_id); return p.grille_forcee || (s && s.calendrier && s.calendrier[jour(maintenant())]) || null; }
// Grille en jeu : celle du jour ; ou celle que le client nomme, s'il y a déjà une partie non terminée dessus (partie à cheval sur minuit).
function gsIdEnJeu(p, demandee) { const j = gsIdDuJour(p); return demandee && demandee !== j && db.parties.some(x => x.participant_id === p.id && x.grille_id === demandee && !x.terminee) ? demandee : j; }
// Groupes tels qu'on peut les montrer : index dans la grille et couleur (rang par difficulté puis par index, comme couleurDe() du client).
function gsPublics(groupes) { const tri = groupes.map((g, i) => i).sort((a, b) => GS_DIFF[groupes[a].difficulte] - GS_DIFF[groupes[b].difficulte] || a - b);
  return groupes.map((g, i) => ({ index: i, couleur: tri.indexOf(i), categorie: g.categorie, difficulte: g.difficulte, mots: g.mots, explication: g.explication })); }
// Ordre des 16 mots : stable par participant et par grille (tri sur md5), jamais l'ordre des groupes.
function gsOrdre(pid, gid, groupes) { const naturel = groupes.flatMap(g => g.mots), k = (m) => md5(pid + ":" + gid + ":" + m);
  const o = naturel.slice().sort((a, b) => k(a) < k(b) ? -1 : k(a) > k(b) ? 1 : 0); if (o.join("|") === naturel.join("|")) o.push(o.shift()); return o; }
const gsTri = (mots) => mots.slice().sort((a, b) => Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"))); // ordre des octets, comme collate "C"
function gsPartie(p, gid, creer) { let x = db.parties.find(y => y.participant_id === p.id && y.grille_id === gid);
  if (!x && creer) { x = { participant_id: p.id, grille_id: gid, trouves: [], essais: [], erreurs: 0, indices: [], terminee: false, gagnee: false, debut: maintenant().toISOString(), fin: null }; db.parties.push(x); } return x; }
const gsNiveau = (v) => ["facile", "intermediaire", "difficile"].includes(v);
function gsValider(g) { // renvoie la raison du refus, ou null si la grille est bien formée
  if (!g || typeof g !== "object" || Array.isArray(g)) return "format";
  if (typeof g.id !== "string" || !/^[A-Za-z0-9_-]{1,10}$/.test(g.id)) return "id";
  if (!gsNiveau(g.niveau)) return "niveau";
  if (!Array.isArray(g.groupes) || g.groupes.length !== 4) return "groupes";
  for (const gr of g.groupes) { if (!gr || typeof gr !== "object" || typeof gr.categorie !== "string" || !gr.categorie.trim() || !gsNiveau(gr.difficulte)) return "groupe";
    if (!Array.isArray(gr.mots) || gr.mots.length !== 4 || gr.mots.some(m => typeof m !== "string" || !m.trim())) return "mots"; }
  if (new Set(g.groupes.flatMap(gr => gr.mots)).size !== 16) return "mots_distincts";
  return null; }
function admin(c) { if (c !== CODE) { const e = new Error("code administrateur invalide"); e.status = 401; throw e; } }
const F = {
  q_identifier({ p_id }) { const p = db.participants.find(x => x.id === String(p_id).toUpperCase()); if (!p) return { existe: false };
    const s = db.sessions.find(x => x.id === p.session_id); return { existe: true, id: p.id, session_id: s.id, calendrier: s.calendrier, grille_forcee: p.grille_forcee, session_active: s.active }; },
  q_rejoindre({ p_invite_par }) { const inv = p_invite_par && db.participants.find(x => x.id === p_invite_par.toUpperCase());
    const sid = inv ? inv.session_id : (db.sessions.filter(s => s.active).slice(-1)[0] || {}).id; if (!sid) return { ok: false };
    const p = { id: nid(), session_id: sid, groupe: inv ? "invite" : "organique", invite_par: inv ? inv.id : null, grille_forcee: null, lien_envoye_le: null, created_at: maintenant().toISOString() };
    db.participants.push(p); return { ok: true, id: p.id }; },
  // Un visiteur découvre les autres jeux (reproduit sql/2026-12-29_decouvrir.sql) : inscrit, puis ami avec qui a créé la partie.
  q_decouvrir({ p_joueur, p_jeu, p_code }) { const j = amJ(p_joueur), code = String(p_code || "").toUpperCase().trim(); if (j.length < 6) return { ok: false, raison: "joueur" };
    const T = { puissance: "p4", navale: "bn", dames: "dm", couleur: "pc", yams: "ym", szpaki: "sz", bataille: "bt", semblant: "fx", crayon: "cr", quiz: "qz", lieux: "ou", poker: "pk", echecs: "echecs", chevaux: "chevaux", cartes: "cartes", bac: "bac" }[p_jeu];
    const s = T ? db[T + "_salons"].find(x => x.code === code) : p_jeu === "defi" ? db.groupes.find(x => x.code === code) : null;
    const membre = s && (T ? db[T + "_membres"].some(m => m.salon === code && m.joueur === j) : db.membres.some(m => m.groupe === code && m.joueur === j));
    let hote = membre ? s.hote : p_jeu === "ami" ? (db.amis_profils.find(x => x.code === code) || {}).joueur : null; if (hote === j) hote = null;
    const visites = (x) => db.evenements.filter(e => e.type === "visite" && e.donnees.appareil === x), connu = visites(j).length > 0, inv = hote && visites(hote).slice(-1)[0];
    const r = F.q_rejoindre({ p_invite_par: inv ? inv.participant_id : null }); if (!r.ok) return r;
    db.participants.find(x => x.id === r.id).groupe = "invite";
    const o = hote && p_jeu !== "ami" && !connu && amProfil(j) && !amBloque(j, hote) && !amBloque(hote, j) && amProfil(hote);
    if (o) { const l = amLien(j, hote); if (l) l.etat = "ok"; else db.amis_liens.push({ id: ++amisSeq, a: hote, b: j, etat: "ok", cree_le: maintenant().toISOString() }); }
    return { ok: true, id: r.id, ami: o ? o.pseudo : null }; },
  q_visite({ p_id, p_visite, p_entree, p_token, p_grille, p_appareil }) { const p = db.participants.find(x => x.id === p_id); if (!p) return { ok: false };
    const now = maintenant(); const vis = db.evenements.filter(e => e.participant_id === p.id && e.type === "visite");
    const recent = (r) => now - new Date(r.created_at) < 86400000;
    const tokOk = p_token && db.rappels.some(r => r.token === p_token && r.participant_id === p.id && recent(r));
    const rapRecent = db.rappels.some(r => r.participant_id === p.id && recent(r));
    // Notification de la grille du jour (sql/2026-12-22_notifications.sql) : arrivée par la notification, ou notification envoyée dans les 24 heures.
    const notifRecente = db.evenements.some(e => e.participant_id === p.id && e.type === "notification" && e.donnees.action === "envoyee" && recent(e));
    const classe = !vis.length ? "premiere_visite" : vis.some(v => jour(v.created_at) === jour(now)) ? "revisite_meme_jour" : tokOk ? "retour_apres_rappel" : p_entree === "defi" ? "retour_defi" : rapRecent ? "retour_rappel_probable" : p_entree === "notification" || notifRecente ? "retour_notification" : "retour_spontane";
    db.evenements.push({ id: db.evenements.length + 1, participant_id: p.id, session_id: p.session_id, visite_id: p_visite, grille: p_grille, type: "visite", donnees: { entree: p_entree, classe, token: !!p_token, appareil: p_appareil || null }, created_at: now.toISOString() });
    return { ok: true, classe }; },
  // ---- Notification de la grille du jour (reproduit sql/2026-12-22_notifications.sql) ----
  q_notif_abonner({ p_id, p_abonnement, p_joueur, p_choix }) { const p = db.participants.find(x => x.id === String(p_id).toUpperCase()); if (!p) return { ok: false, raison: "inconnu" };
    const a = p_abonnement || {}, h = (/^https:\/\/([A-Za-z0-9.-]+)\//.exec(a.endpoint || "") || [])[1];
    if (!h || String(a.endpoint).length > 600 || !(h === "fcm.googleapis.com" || /\.push\.apple\.com$|\.push\.services\.mozilla\.com$|\.notify\.windows\.com$/.test(h))) return { ok: false, raison: "adresse" };
    if (!/^[A-Za-z0-9_-]{87}$/.test(a.p256dh || "") || !/^[A-Za-z0-9_-]{22}$/.test(a.auth || "")) return { ok: false, raison: "cles" };
    const avant = db.notif_abonnements.find(x => x.endpoint === a.endpoint && x.participant_id === p.id), deja = !!avant, c = p_choix || {};   // joueur et choix : sql/2026-12-28_notifications_amis.sql
    const joueur = amJ(p_joueur) || (avant && avant.joueur) || null, grille = typeof c.grille === "boolean" ? c.grille : avant ? avant.grille : true, parties = typeof c.parties === "boolean" ? c.parties : avant ? avant.parties : false;
    db.notif_abonnements = db.notif_abonnements.filter(x => x.endpoint !== a.endpoint).concat([{ endpoint: a.endpoint, participant_id: p.id, p256dh: a.p256dh, auth: a.auth, joueur, grille, parties, cree_le: avant ? avant.cree_le : maintenant().toISOString(), envoyee_le: avant ? avant.envoyee_le : null }]);
    const miens = db.notif_abonnements.filter(x => x.participant_id === p.id); if (miens.length > 5) { const trop = miens.slice(0, miens.length - 5); db.notif_abonnements = db.notif_abonnements.filter(x => !trop.includes(x)); }
    if (!deja || avant.grille !== grille || avant.parties !== parties) db.evenements.push({ id: db.evenements.length + 1, participant_id: p.id, session_id: p.session_id, visite_id: null, grille: null, type: "notification", donnees: { action: deja ? "choix" : "activee", grille, parties }, created_at: maintenant().toISOString() });
    return { ok: true }; },
  am_prevenables({ p_joueur, p_liens }) { const j = amJ(p_joueur); return db.amis_liens.filter(l => (p_liens || []).includes(l.id) && l.etat === "ok" && (l.a === j || l.b === j) && db.notif_abonnements.some(n => n.parties && n.joueur === (l.a === j ? l.b : l.a))).map(l => l.id); },
  // Essai (reproduit sql/2026-12-29_notification_essai.sql) : l'envoi lui-même est joué par le test, avec /__test/essai?etat=ok.
  q_notif_essai({ p_id, p_endpoint }) { const a = db.notif_abonnements.find(x => x.endpoint === p_endpoint && x.participant_id === String(p_id).toUpperCase()); if (!a) return { ok: false, raison: "inconnu" };
    const l = db.notif_essais = db.notif_essais || [], miens = l.filter(e => e.endpoint === p_endpoint), age = (e) => maintenant() - new Date(e.demande_le);
    if (miens.some(e => age(e) < 15000) || miens.filter(e => age(e) < 86400000).length >= 10) return { ok: false, raison: "trop" };
    l.push({ id: l.length + 1, participant_id: a.participant_id, endpoint: p_endpoint, demande_le: maintenant().toISOString(), resultat: null }); return { ok: true }; },
  q_notif_essai_etat({ p_id, p_endpoint }) { const e = (db.notif_essais || []).filter(x => x.endpoint === p_endpoint && x.participant_id === String(p_id).toUpperCase()).pop(); return e ? { ok: true, etat: e.resultat || "attente" } : { ok: false }; },
  q_notif_desabonner({ p_id, p_endpoint }) { const p = db.participants.find(x => x.id === String(p_id).toUpperCase()); if (!p) return { ok: false, raison: "inconnu" };
    const avant = db.notif_abonnements.length; db.notif_abonnements = db.notif_abonnements.filter(x => !(x.endpoint === p_endpoint && x.participant_id === p.id));
    if (db.notif_abonnements.length < avant) db.evenements.push({ id: db.evenements.length + 1, participant_id: p.id, session_id: p.session_id, visite_id: null, grille: null, type: "notification", donnees: { action: "desactivee" }, created_at: maintenant().toISOString() });
    return { ok: true }; },
  q_evenement({ p_id, p_visite, p_grille, p_type, p_donnees }) { const p = db.participants.find(x => x.id === p_id); if (!p) return false;
    if (!["debut","essai","fin","demande_suivante","partage","questionnaire","regles","recompense","indice","entrainement","defi","minijeu"].includes(p_type)) return false;
    // Comme la vraie base (sql/2026-12-21_evenement_sans_doublon.sql) : un événement renvoyé (même participant, même « u ») n'est pas réenregistré.
    const u = p_donnees && p_donnees.u; if (u != null && db.evenements.some(e => e.participant_id === p.id && e.donnees && e.donnees.u === u)) return true;
    db.evenements.push({ id: db.evenements.length + 1, participant_id: p.id, session_id: p.session_id, visite_id: p_visite, grille: p_grille, type: p_type, donnees: p_donnees || {}, created_at: maintenant().toISOString() }); return true; },
  q_grille({ p_id, p_grille }) { const p = gsParticipant(p_id); if (!p) return { ok: false };
    const id = gsIdEnJeu(p, p_grille), g = db.grilles_serveur.find(x => x.id === id); if (!g) return { ok: true, serveur: false, id };
    const x = gsPartie(p, id) || { trouves: [], essais: [], erreurs: 0, indices: [], terminee: false, gagnee: false }, pub = gsPublics(g.groupes);
    const r = { ok: true, serveur: true, id, mots: gsOrdre(p.id, id, g.groupes),
      partie: { trouves: x.trouves.map(i => pub[i]), erreurs: x.erreurs, essais: x.essais, terminee: x.terminee, gagnee: x.gagnee, indices: x.indices.map(i => ({ mots: i.mots })) } };
    if (x.terminee) { r.niveau = g.niveau; r.solution = pub; } // jamais de solution ni de niveau avant la fin ; à la fin, la solution part, réussie ou non (20/12/2026)
    return r; },
  q_essai({ p_id, p_mots, p_grille }) { const p = gsParticipant(p_id); if (!p) return { ok: false, raison: "inconnu" };
    const id = gsIdEnJeu(p, p_grille), g = db.grilles_serveur.find(x => x.id === id); if (!g) return { ok: false, raison: "grille" };
    const tous = g.groupes.flatMap(gr => gr.mots);
    if (!Array.isArray(p_mots) || p_mots.length !== 4 || new Set(p_mots).size !== 4 || p_mots.some(m => !tous.includes(m))) return { ok: false, raison: "mots" };
    const x = gsPartie(p, id, true); if (x.terminee) return { ok: false, raison: "terminee" };
    const tri = gsTri(p_mots); if (x.essais.some(e => e.mots.join("|") === tri.join("|"))) return { ok: true, deja: true }; // essai répété : ne coûte rien
    if (x.essais.length >= 60) return { ok: false, raison: "limite" };
    const compte = g.groupes.map((gr, i) => x.trouves.includes(i) ? 0 : gr.mots.filter(m => p_mots.includes(m)).length);
    if (compte.reduce((a, b) => a + b, 0) !== 4) return { ok: false, raison: "mots" }; // un mot appartient à un groupe déjà trouvé
    const max = Math.max(...compte), juste = max === 4, presque = max === 3, gi = compte.indexOf(4);
    x.essais.push({ mots: tri, juste, presque, bons: max });
    if (juste) { x.trouves.push(gi); if (x.trouves.length === 4) { x.terminee = true; x.gagnee = true; } }
    else { x.erreurs++; if (x.erreurs >= 4) x.terminee = true; }
    if (x.terminee) x.fin = maintenant().toISOString();
    const pub = gsPublics(g.groupes), r = { ok: true, juste, presque, bons: max, erreurs: x.erreurs, terminee: x.terminee, gagnee: x.gagnee };
    if (juste) r.groupe = pub[gi];
    if (x.terminee) { r.niveau = g.niveau; r.solution = pub; }
    return r; },
  q_indice({ p_id, p_grille }) { const p = gsParticipant(p_id); if (!p) return { ok: false };
    const id = gsIdEnJeu(p, p_grille), g = db.grilles_serveur.find(x => x.id === id); if (!g) return { ok: false };
    const x = gsPartie(p, id, true); if (x.terminee) return { ok: false };
    if (Math.min(2, 1 + (x.erreurs >= 2 ? 1 : 0)) - x.indices.length <= 0) return { ok: false }; // 1 indice par grille, un second après 2 erreurs
    const cand = g.groupes.map((gr, i) => i).filter(i => !x.trouves.includes(i) && !x.indices.some(n => n.groupe === i))
      .sort((a, b) => GS_DIFF[g.groupes[a].difficulte] - GS_DIFF[g.groupes[b].difficulte] || a - b); if (!cand.length) return { ok: false };
    const k = (m) => md5(p.id + ":" + id + ":indice:" + m);
    const mots = g.groupes[cand[0]].mots.slice().sort((a, b) => k(a) < k(b) ? -1 : k(a) > k(b) ? 1 : 0).slice(0, 2);
    x.indices.push({ groupe: cand[0], mots }); return { ok: true, mots }; },
  // ---- Défi express (reproduit les fonctions SQL d_*) ----
  d_creer_salon({ p_joueur, p_pseudo, p_graine }) { const pseudo = String(p_pseudo || "").trim().replace(/[<>"&]/g, "").slice(0, 16);
    if (String(p_joueur || "").length < 6 || !pseudo) return { ok: false, raison: "pseudo" };
    const code = nid(); const graine = String(p_graine || "").replace(/[^a-z0-9]/g, "") || Math.random().toString(36).slice(2, 12);
    db.salons.push({ code, graine: graine.slice(0, 20), createur: p_joueur, createur_pseudo: pseudo, max_joueurs: 6, expire_le: new Date(maintenant().getTime() + 7 * 86400000).toISOString() });
    return p_graine ? { ok: true, code, graine: graine.slice(0, 20) } : { ok: true, code }; },
  d_salon({ p_code, p_joueur }) { const s = db.salons.find(x => x.code === String(p_code).toUpperCase().trim()); if (!s) return { existe: false };
    const sc = db.scores.filter(x => x.salon === s.code); const moi = sc.find(x => x.joueur === p_joueur);
    return { existe: true, code: s.code, createur_pseudo: s.createur_pseudo, max_joueurs: s.max_joueurs, expire_le: s.expire_le, ouvert: new Date(s.expire_le) > maintenant(),
      moi: moi ? { pseudo: moi.pseudo, paliers: moi.paliers, temps_ms: moi.temps_ms } : null,
      joueurs: sc.map(x => ({ pseudo: x.pseudo, paliers: x.paliers, temps_ms: x.temps_ms, termine: x.paliers != null, moi: x.joueur === p_joueur })) }; },
  d_commencer({ p_code, p_joueur, p_pseudo }) { const s = db.salons.find(x => x.code === String(p_code).toUpperCase().trim()); if (!s) return { ok: false, raison: "inconnu" };
    if (new Date(s.expire_le) <= maintenant()) return { ok: false, raison: "ferme" };
    const pseudo = String(p_pseudo || "").trim().replace(/[<>"&]/g, "").slice(0, 16); if (String(p_joueur || "").length < 6 || !pseudo) return { ok: false, raison: "pseudo" };
    if (db.scores.some(x => x.salon === s.code && x.joueur === p_joueur)) return { ok: false, raison: "deja_joue" };
    if (db.scores.filter(x => x.salon === s.code).length >= s.max_joueurs) return { ok: false, raison: "complet" };
    db.scores.push({ salon: s.code, joueur: p_joueur, pseudo, paliers: null, temps_ms: null }); return { ok: true, graine: s.graine }; },
  d_score({ p_code, p_joueur, p_paliers, p_temps_ms }) {
    if (p_paliers == null || p_paliers < 0 || p_paliers > 30 || p_temps_ms == null || p_temps_ms < p_paliers * 500 || p_temps_ms > 900000) return { ok: false, raison: "invalide" };
    const x = db.scores.find(y => y.salon === String(p_code).toUpperCase().trim() && y.joueur === p_joueur && y.paliers == null); if (!x) return { ok: false };
    x.paliers = p_paliers; x.temps_ms = p_temps_ms; return { ok: true }; },
  // Personnage des joueurs (sql/2026-12-21_personnage_joueurs.sql) : recopié dans tous les salons et groupes du joueur.
  perso_avatar({ p_joueur, p_avatar }) {
    if (baseSansAvatar) { const e = new Error("Could not find the function public.perso_avatar(p_avatar, p_joueur) in the schema cache"); e.status = 404; throw e; }
    db.compteurs.perso_avatar++;
    const j = String(p_joueur || "").slice(0, 24), a = avatarPropre(p_avatar);
    if (j.length < 6) return { ok: false, raison: "joueur" }; if (!a) return { ok: false, raison: "avatar" };
    const texte = JSON.stringify(a), poser = (liste) => { let n = 0; liste.forEach(x => { if (String(x.joueur).slice(0, 24) === j && JSON.stringify(x.avatar || null) !== texte) { x.avatar = JSON.parse(texte); n++; } }); return n; };
    return { ok: true, salons: poser(db.bac_membres), groupes: poser(db.membres), chevaux: poser(db.chevaux_membres), amis: poser(db.amis_profils) }; },
  g_creer({ p_joueur, p_pseudo, p_nom }) { const ps = pseudoOk(p_pseudo); if (String(p_joueur || "").length < 6 || !ps) return { ok: false, raison: "pseudo" };
    const code = nid(); db.groupes.push({ code, nom: pseudoOk(p_nom) || "Groupe de " + ps, hote: p_joueur, max_membres: 6, expire_le: new Date(maintenant().getTime() + 30 * 86400000).toISOString() });
    db.membres.push({ groupe: code, joueur: p_joueur, pseudo: ps, rejoint_le: maintenant().toISOString(), vu_le: maintenant().toISOString() }); return { ok: true, code }; },
  g_rejoindre({ p_code, p_joueur, p_pseudo }) { const g = db.groupes.find(x => x.code === String(p_code).toUpperCase().trim()); if (!g) return { ok: false, raison: "inconnu" };
    const ps = pseudoOk(p_pseudo); if (String(p_joueur || "").length < 6 || !ps) return { ok: false, raison: "pseudo" };
    const deja = db.membres.find(x => x.groupe === g.code && x.joueur === p_joueur); if (deja) { deja.pseudo = ps; return { ok: true, deja: true }; }
    const ms = db.membres.filter(x => x.groupe === g.code); if (ms.length >= g.max_membres) return { ok: false, raison: "complet" };
    if (ms.some(x => x.pseudo.toLowerCase() === ps.toLowerCase())) return { ok: false, raison: "pseudo_pris" };
    db.membres.push({ groupe: g.code, joueur: p_joueur, pseudo: ps, rejoint_le: maintenant().toISOString(), vu_le: maintenant().toISOString() }); return { ok: true }; },
  g_etat({ p_code, p_joueur }) { const g = db.groupes.find(x => x.code === String(p_code).toUpperCase().trim()); if (!g) return { existe: false };
    const now = maintenant(); const moi = db.membres.find(x => x.groupe === g.code && x.joueur === p_joueur); if (moi) moi.vu_le = now.toISOString();
    const m = derniereManche(g.code); const ms = db.membres.filter(x => x.groupe === g.code);
    const general = ms.map(mb => { let points = 0, manches = 0, victoires = 0, paliers = 0;
      for (const mm of db.manches.filter(x => x.groupe === g.code && statutManche(x) === "terminee")) {
        const rs = db.resultats.filter(r => r.manche === mm.id && r.termine_le); const r = rs.find(x => x.joueur === mb.joueur); if (!r) continue;
        const rang = 1 + rs.filter(x => x.paliers > r.paliers || (x.paliers === r.paliers && x.temps_ms < r.temps_ms)).length;
        points += rs.length - rang + 1; manches++; if (rang === 1) victoires++; paliers += r.paliers; }
      return { pseudo: mb.pseudo, moi: mb.joueur === p_joueur, points, manches, victoires, paliers }; })
      .sort((a, b) => b.points - a.points || b.victoires - a.victoires || b.paliers - a.paliers || a.pseudo.localeCompare(b.pseudo));
    return { existe: true, code: g.code, nom: g.nom, ouvert: t(g.expire_le) > now.getTime(), max_membres: g.max_membres, maintenant: now.toISOString(), membre: !!moi, hote: g.hote === p_joueur,
      membres: ms.map(x => avecAvatar({ pseudo: x.pseudo, hote: x.joueur === g.hote, moi: x.joueur === p_joueur, en_ligne: now.getTime() - t(x.vu_le) < 12000 }, x)),
      manche: m ? { numero: m.numero, demarre_le: m.demarre_le, statut: statutManche(m), cloturable: cloturable(m), je_participe: !!moi && t(moi.rejoint_le) <= t(m.lancee_le),
        mon_resultat: (r => r ? { paliers: r.paliers, temps_ms: r.temps_ms, termine: !!r.termine_le } : null)(db.resultats.find(r => r.manche === m.id && r.joueur === p_joueur)),
        resultats: db.resultats.filter(r => r.manche === m.id).map(r => ({ pseudo: ms.find(x => x.joueur === r.joueur).pseudo, moi: r.joueur === p_joueur, paliers: r.paliers, temps_ms: r.temps_ms, termine: !!r.termine_le })) } : null,
      general, manches_jouees: db.manches.filter(x => x.groupe === g.code && statutManche(x) === "terminee").length }; },
  g_lancer({ p_code, p_joueur }) { const g = db.groupes.find(x => x.code === String(p_code).toUpperCase().trim()); if (!g) return { ok: false, raison: "inconnu" };
    if (g.hote !== p_joueur) return { ok: false, raison: "pas_hote" };
    if (db.membres.filter(x => x.groupe === g.code).length < 2) return { ok: false, raison: "seul" };
    const m = derniereManche(g.code); if (m && statutManche(m) !== "terminee") return { ok: false, raison: "en_cours" };
    const numero = (m ? m.numero : 0) + 1, now = maintenant().getTime();
    db.manches.push({ id: db.manches.length + 1, groupe: g.code, numero, graine: Math.random().toString(16).slice(2, 14), lancee_le: new Date(now + 1).toISOString(), demarre_le: new Date(now + 5000).toISOString(), close_le: null });
    return { ok: true, numero }; },
  g_commencer({ p_code, p_joueur }) { const g = db.groupes.find(x => x.code === String(p_code).toUpperCase().trim()); if (!g) return { ok: false, raison: "inconnu" };
    const moi = db.membres.find(x => x.groupe === g.code && x.joueur === p_joueur); if (!moi) return { ok: false, raison: "pas_membre" };
    const m = derniereManche(g.code); if (!m) return { ok: false, raison: "pas_de_manche" };
    if (t(moi.rejoint_le) > t(m.lancee_le)) return { ok: false, raison: "arrive_apres" };
    const st = statutManche(m); if (st === "terminee") return { ok: false, raison: "terminee" }; if (st === "compte_a_rebours") return { ok: false, raison: "pas_encore", demarre_le: m.demarre_le };
    if (db.resultats.some(r => r.manche === m.id && r.joueur === p_joueur)) return { ok: false, raison: "deja_joue" };
    db.resultats.push({ manche: m.id, joueur: p_joueur, paliers: null, temps_ms: null, commence_le: maintenant().toISOString(), termine_le: null }); return { ok: true, graine: m.graine, numero: m.numero }; },
  g_score({ p_code, p_joueur, p_numero, p_paliers, p_temps_ms }) {
    if (p_paliers == null || p_paliers < 0 || p_paliers > 30 || p_temps_ms == null || p_temps_ms < p_paliers * 500 || p_temps_ms > 900000) return { ok: false, raison: "invalide" };
    const m = db.manches.find(x => x.groupe === String(p_code).toUpperCase().trim() && x.numero === p_numero); if (!m) return { ok: false };
    const r = db.resultats.find(x => x.manche === m.id && x.joueur === p_joueur && x.paliers == null); if (!r) return { ok: false };
    r.paliers = p_paliers; r.temps_ms = p_temps_ms; r.termine_le = maintenant().toISOString(); return { ok: true }; },
  g_cloturer({ p_code, p_joueur }) { const g = db.groupes.find(x => x.code === String(p_code).toUpperCase().trim()); if (!g) return { ok: false, raison: "inconnu" };
    if (g.hote !== p_joueur) return { ok: false, raison: "pas_hote" }; const m = derniereManche(g.code);
    if (!m || !cloturable(m)) return { ok: false, raison: "rien_a_clore" }; m.close_le = maintenant().toISOString(); return { ok: true }; },
  b_creer({ p_joueur, p_pseudo, p_nom }) { const j = String(p_joueur || "").slice(0, 24), ps = pseudoOk(p_pseudo); if (j.length < 6 || !ps) return { ok: false, raison: "pseudo" };
    if (db.bac_salons.filter(x => x.hote === j && maintenant().getTime() - t(x.cree_le) < 86400000).length >= 20) return { ok: false, raison: "trop_de_salons" };
    const code = nid(), now = maintenant();
    db.bac_salons.push({ code, nom: (pseudoOk(p_nom) || "Salon de " + ps).slice(0, 24), hote: j, max_membres: 6, themes: [], duree_s: 90, nb_manches: 5, partie: null, cree_le: now.toISOString(), expire_le: new Date(now.getTime() + 30 * 86400000).toISOString() });
    db.bac_membres.push({ salon: code, joueur: j, pseudo: ps, rejoint_le: now.toISOString(), vu_le: now.toISOString(), pret: false }); return { ok: true, code }; },
  b_rejoindre({ p_code, p_joueur, p_pseudo }) { const s = bacSalon(p_code); if (!s) return { ok: false, raison: "inconnu" };
    if (t(s.expire_le) <= maintenant().getTime()) return { ok: false, raison: "ferme" };
    const j = String(p_joueur || "").slice(0, 24), ps = pseudoOk(p_pseudo); if (j.length < 6 || !ps) return { ok: false, raison: "pseudo" };
    const ms = db.bac_membres.filter(x => x.salon === s.code), deja = ms.find(x => x.joueur === j);
    if (deja) { if (!ms.some(x => x.joueur !== j && x.pseudo.toLowerCase() === ps.toLowerCase())) { deja.pseudo = ps; deja.vu_le = maintenant().toISOString(); } return { ok: true, deja: true }; }
    if (ms.length >= s.max_membres) return { ok: false, raison: "complet" };
    if (ms.some(x => x.pseudo.toLowerCase() === ps.toLowerCase())) return { ok: false, raison: "pseudo_pris" };
    db.bac_membres.push({ salon: s.code, joueur: j, pseudo: ps, rejoint_le: maintenant().toISOString(), vu_le: maintenant().toISOString(), pret: false }); return { ok: true }; },
  b_pret({ p_code, p_joueur, p_pret }) { const s = bacSalon(p_code), j = String(p_joueur || "").slice(0, 24), mb = s && db.bac_membres.find(x => x.salon === s.code && x.joueur === j);
    if (!mb) return { ok: false, raison: "pas_membre" }; mb.pret = !!p_pret; mb.vu_le = maintenant().toISOString(); return { ok: true, pret: !!p_pret }; },
  b_lancer({ p_code, p_joueur, p_categories, p_lettres, p_duree }) { const s = bacSalon(p_code); if (!s) return { ok: false, raison: "inconnu" };
    const j = String(p_joueur || "").slice(0, 24); if (s.hote !== j && bacHote(s) !== j) return { ok: false, raison: "pas_hote" };
    if (t(s.expire_le) <= maintenant().getTime()) return { ok: false, raison: "ferme" };
    if (db.bac_membres.filter(x => x.salon === s.code).length < 2) return { ok: false, raison: "seul" };
    const m = bacDerniere(s.code); if (m && bacPhase(m) === "a_clore") bacCloturer(m);
    if (m && bacPhase(m) !== "terminee") return { ok: false, raison: "en_cours" };
    // Partie en cours : la manche suivante part tout de suite, avec les colonnes de la partie.
    if (m && s.partie && m.numero >= s.partie.debut && m.numero < s.partie.debut + s.partie.nb - 1 && t(m.close_le) > maintenant().getTime() - 600000) return { ok: true, numero: bacNouvelleManche(s.code, s.partie.categories, s.partie.lettres, s.partie.duree), suite: true };
    if (!Array.isArray(p_categories) || p_categories.length < 3 || p_categories.length > 8) return { ok: false, raison: "categories" };
    const cats = p_categories.map(c => ({ id: String((c && c.id) || "").replace(/[^a-z0-9_]/g, "").slice(0, 24), nom: String((c && c.nom) || "").trim().replace(/[<>"&]/g, "").slice(0, 60) }));
    if (cats.some(c => c.nom.length < 3)) return { ok: false, raison: "categories" };
    const lettres = String(p_lettres || "").toUpperCase().replace(/[^A-Z]/g, ""); if (!lettres) return { ok: false, raison: "lettres" };
    const duree = [60, 90, 120].includes(p_duree) ? p_duree : s.duree_s;
    // Tout le monde doit être prêt : au moins un autre joueur en ligne, et tous les autres joueurs en ligne ont dit « Je suis prêt ».
    const enLigne = db.bac_membres.filter(x => x.salon === s.code && x.joueur !== j && maintenant().getTime() - t(x.vu_le) < 12000);
    if (!enLigne.length || enLigne.some(x => !x.pret)) return { ok: false, raison: "pas_prets" };
    db.bac_membres.filter(x => x.salon === s.code).forEach(x => { x.pret = false; });
    s.partie = { debut: (m ? m.numero : 0) + 1, nb: s.nb_manches, categories: cats, lettres, duree };
    return { ok: true, numero: bacNouvelleManche(s.code, cats, lettres, duree), manches: s.nb_manches }; },
  b_repondre({ p_code, p_joueur, p_numero, p_reponses, p_stop }) { const s = bacSalon(p_code), m = s && db.bac_manches.find(x => x.salon === s.code && x.numero === p_numero); if (!m) return { ok: false, raison: "inconnu" };
    const j = String(p_joueur || "").slice(0, 24), moi = db.bac_membres.find(x => x.salon === m.salon && x.joueur === j); if (!moi) return { ok: false, raison: "pas_membre" };
    if (t(moi.rejoint_le) > t(m.lancee_le)) return { ok: false, raison: "arrive_apres" };
    const ph = bacPhase(m); if (ph === "compte_a_rebours") return { ok: false, raison: "pas_encore" }; if (ph !== "jeu" && ph !== "collecte") return { ok: false, raison: "trop_tard" };
    const rep = m.categories.map((c, i) => String(Array.isArray(p_reponses) && p_reponses[i] != null ? p_reponses[i] : "").replace(/[\u0000-\u001f\u007f<>]/g, "").trim().slice(0, 40));
    const r = db.bac_reponses.find(x => x.manche === m.id && x.joueur === j);
    if (r) { if (JSON.stringify(r.reponses) !== JSON.stringify(rep)) r.maj_le = maintenant().toISOString(); r.reponses = rep; } else db.bac_reponses.push({ manche: m.id, joueur: j, reponses: rep, pret: false, points: null, total: null, maj_le: maintenant().toISOString() });
    let stop = false;
    if (p_stop && ph === "jeu" && !m.stop_par && rep.every(x => bacCommence(x, m.lettre))) { m.stop_par = j; m.fin_le = new Date(Math.min(t(m.fin_le), maintenant().getTime() + 3000)).toISOString(); stop = true; }
    return { ok: true, stop, fin_le: m.fin_le }; },
  b_voter({ p_code, p_joueur, p_numero, p_jeton, p_note }) { const s = bacSalon(p_code), m = s && db.bac_manches.find(x => x.salon === s.code && x.numero === p_numero); if (!m) return { ok: false, raison: "inconnu" };
    if (bacPhase(m) !== "terminee") return { ok: false, raison: "pas_encore" };
    if (t(m.close_le) < maintenant().getTime() - 600000 || db.bac_manches.some(x => x.salon === m.salon && x.numero > m.numero)) return { ok: false, raison: "trop_tard" };
    const j = String(p_joueur || "").slice(0, 24); if (!db.bac_reponses.some(r => r.manche === m.id && r.joueur === j)) return { ok: false, raison: "pas_joueur" };
    let mb = null, p_categorie = -1; // la réponse est désignée par son jeton
    for (const r of db.bac_reponses.filter(x => x.manche === m.id)) for (let c = 0; c < m.categories.length && !mb; c++) if (bacJeton(m, r.joueur, c) === String(p_jeton || "")) { mb = r; p_categorie = c; }
    if (!mb || mb.joueur === j) return { ok: false, raison: "cible" };
    const i = db.bac_votes.findIndex(v => v.manche === m.id && v.votant === j && v.cible === mb.joueur && v.categorie === p_categorie);
    if (!Number.isInteger(p_note) || p_note < 0 || p_note > 3) return { ok: false, raison: "note" };
    const note = Math.min(p_note, 1), depart = bacCommence(String(mb.reponses[p_categorie] == null ? "" : mb.reponses[p_categorie]), m.lettre) ? 1 : 0; // décision de départ : pas de ligne
    if (note === depart) { if (i >= 0) db.bac_votes.splice(i, 1); }
    else if (i >= 0) db.bac_votes[i].note = note; else db.bac_votes.push({ manche: m.id, votant: j, cible: mb.joueur, categorie: p_categorie, note });
    bacTotaux(m);
    return { ok: true, note }; },
  b_reglages({ p_code, p_joueur, p_theme, p_actif, p_duree, p_manches }) { const s = bacSalon(p_code); if (!s) return { ok: false, raison: "inconnu" };
    const j = String(p_joueur || "").slice(0, 24); if (!db.bac_membres.some(x => x.salon === s.code && x.joueur === j)) return { ok: false, raison: "pas_membre" };
    if (t(s.expire_le) <= maintenant().getTime()) return { ok: false, raison: "ferme" };
    let themes = s.themes.slice(), duree = s.duree_s, manches = s.nb_manches; const propre = (x) => String(x).replace(/[^a-z0-9_]/g, "").slice(0, 24);
    if (p_theme != null) {
      if (String(p_theme).trim() === "") themes = [];
      else if (String(p_theme).includes(",")) { themes = String(p_theme).split(",").map(propre).filter(Boolean).filter((x, i, l) => l.indexOf(x) === i); if (themes.length > 8) return { ok: false, raison: "trop_de_themes" }; }
      else { const th = propre(p_theme); if (!th) return { ok: false, raison: "theme" };
        themes = themes.filter(x => x !== th);
        if (p_actif == null || p_actif) { if (themes.length >= 8) return { ok: false, raison: "trop_de_themes" }; themes.push(th); } } }
    if (p_duree != null) { if (s.hote !== j && bacHote(s) !== j) return { ok: false, raison: "pas_hote" }; if (![60, 90, 120].includes(p_duree)) return { ok: false, raison: "duree" }; duree = p_duree; }
    if (p_manches != null) { if (s.hote !== j && bacHote(s) !== j) return { ok: false, raison: "pas_hote" }; if (![3, 5, 7, 10].includes(p_manches)) return { ok: false, raison: "manches" }; manches = p_manches; }
    s.themes = themes; s.duree_s = duree; s.nb_manches = manches; return { ok: true, reglages: { themes: themes.slice(), duree, manches } }; },
  b_etat({ p_code, p_joueur }) { const s = bacSalon(p_code); if (!s) return { existe: false };
    const now = maintenant(), j = String(p_joueur || "").slice(0, 24), ms = db.bac_membres.filter(x => x.salon === s.code).sort((a, b) => t(a.rejoint_le) - t(b.rejoint_le) || a.pseudo.localeCompare(b.pseudo));
    const moi = ms.find(x => x.joueur === j); if (moi) moi.vu_le = now.toISOString();
    const debut = s.partie ? s.partie.debut : 1, nb = s.partie ? s.partie.nb : 0;
    let m = bacDerniere(s.code), manche = null, ph = null, suiteFinale = false;
    if (m) { ph = bacPhase(m); if (ph === "a_clore") { bacCloturer(m); ph = "terminee"; }
      // La partie continue : la manche suivante part toute seule 30 secondes après les résultats, s'il y a 2 joueurs en ligne.
      let suite = ph === "terminee" && !!s.partie && m.numero >= debut && m.numero < debut + nb - 1 && t(m.close_le) > now.getTime() - 600000; // au bout de 10 minutes sans manche : partie abandonnée
      if (suite && moi && now.getTime() >= t(m.close_le) + BAC_PAUSE && ms.filter(x => now.getTime() - t(x.vu_le) < 12000).length >= 2) {
        bacNouvelleManche(s.code, s.partie.categories, s.partie.lettres, s.partie.duree); m = bacDerniere(s.code); ph = bacPhase(m); suite = false; }
      manche = { numero: m.numero, phase: ph, demarre_le: m.demarre_le, fin_le: m.fin_le, duree_s: m.duree_s, je_participe: !!moi && t(moi.rejoint_le) <= t(m.lancee_le), nb_categories: m.categories.length, lettre: m.lettre };
      if (ph !== "compte_a_rebours") { const mb = ms.find(x => x.joueur === m.stop_par), r = db.bac_reponses.find(x => x.manche === m.id && x.joueur === j);
        Object.assign(manche, { categories: m.categories, stop_par: mb ? mb.pseudo : null, mes_reponses: r ? r.reponses : null, copies_rendues: db.bac_reponses.filter(x => x.manche === m.id).length }); }
      if (ph === "terminee") { const cs = bacCopies(m);
        manche.copies = ms.filter(mb => db.bac_reponses.some(r => r.manche === m.id && r.joueur === mb.joueur)).map(mb => {
          const mes = cs.filter(c => c.joueur === mb.joueur).sort((a, b) => a.cat - b.cat);
          return { pseudo: mb.pseudo, moi: mb.joueur === j, total: mes.reduce((a, c) => a + c.points, 0),
            reponses: mes.map(c => ({ texte: c.texte, auto: c.auto, refus: c.refus, refuse: c.refuse, doublon: c.doublon, points: c.points, jeton: bacJeton(m, c.joueur, c.cat),
              touche: db.bac_votes.some(v => v.manche === m.id && v.votant === j && v.cible === c.joueur && v.categorie === c.cat) })) }; });
        manche.contestable = t(m.close_le) > now.getTime() - 600000 && db.bac_reponses.some(r => r.manche === m.id && r.joueur === j);
        manche.suite_le = suite ? new Date(t(m.close_le) + BAC_PAUSE).toISOString() : null; }
      suiteFinale = suite; }
    const closes = db.bac_manches.filter(x => x.salon === s.code && x.close_le && x.numero >= debut);
    // « temps » : secondes mises à écrire ses réponses, de l'apparition de la lettre à la dernière modification de la copie
    // (au plus la durée de la manche), toutes manches de la partie. À points égaux, le plus rapide passe devant.
    const general = ms.map(mb => { let points = 0, manches = 0, victoires = 0, temps = 0;
      for (const mm of closes) { const rs = db.bac_reponses.filter(r => r.manche === mm.id), r = rs.find(x => x.joueur === mb.joueur); if (!r || r.total == null) continue;
        points += r.total; manches++; if (r.total > 0 && r.total === Math.max(...rs.map(x => x.total || 0))) victoires++;
        temps += Math.max(0, Math.min(t(r.maj_le) - t(mm.demarre_le), t(mm.fin_le) - t(mm.demarre_le))) / 1000; }
      return Object.assign({ pseudo: mb.pseudo, moi: mb.joueur === j, points, manches, victoires }, baseSansTemps ? {} : { temps: Math.round(temps * 10) / 10 }); })
      .sort((a, b) => b.points - a.points || (baseSansTemps ? 0 : (a.manches === 0) - (b.manches === 0) || a.temps - b.temps) || b.victoires - a.victoires || a.pseudo.localeCompare(b.pseudo));
    return { existe: true, code: s.code, nom: s.nom, ouvert: t(s.expire_le) > now.getTime(), max_membres: s.max_membres, maintenant: now.toISOString(), membre: !!moi, hote: bacHote(s) === j,
      reglages: { themes: s.themes.slice(), duree: s.duree_s, manches: s.nb_manches },
      partie: !s.partie || !m || m.numero < debut ? null : { nb, manche: m.numero - debut + 1, finie: ph === "terminee" && !suiteFinale },
      membres: ms.map(x => avecAvatar({ pseudo: x.pseudo, hote: x.joueur === bacHote(s), moi: x.joueur === j, en_ligne: now.getTime() - t(x.vu_le) < 12000, pret: !!x.pret }, x)), manche,
      manches_jouees: closes.length, lettres_jouees: db.bac_manches.filter(x => x.salon === s.code).sort((a, b) => a.numero - b.numero).map(x => x.lettre).join(""), general }; },
  a_sessions({ code }) { admin(code); return db.sessions.slice().reverse(); },
  a_creer_session({ code, p_nom, p_calendrier }) { admin(code); db.sessions.forEach(s => s.active = false); const s = { id: "S" + nid(), nom: p_nom, calendrier: p_calendrier, active: true, created_at: new Date().toISOString() }; db.sessions.push(s); return { id: s.id }; },
  a_maj_session({ code, p_session, p_calendrier, p_active }) { admin(code); const s = db.sessions.find(x => x.id === p_session); if (p_calendrier) s.calendrier = p_calendrier; if (p_active) { db.sessions.forEach(x => x.active = false); s.active = true; } return null; },
  a_creer_participants({ code, p_session, n }) { admin(code); const res = []; for (let i = 0; i < n; i++) { const nb = db.participants.filter(p => p.session_id === p_session && ["R","S"].includes(p.groupe)).length;
    const p = { id: nid(), session_id: p_session, groupe: nb % 2 ? "S" : "R", invite_par: null, grille_forcee: null, lien_envoye_le: null, created_at: new Date().toISOString() }; db.participants.push(p); res.push({ id: p.id, groupe: p.groupe }); } return res; },
  a_lien_envoye({ code, p_id }) { admin(code); const p = db.participants.find(x => x.id === p_id); p.lien_envoye_le = p.lien_envoye_le || new Date().toISOString(); return null; },
  a_creer_rappel({ code, p_id, p_grille }) { admin(code); const t = Math.random().toString(16).slice(2, 14); db.rappels.push({ token: t, participant_id: p_id, grille: p_grille, created_at: maintenant().toISOString() }); return t; },
  a_forcer_grille({ code, p_id, p_grille }) { admin(code); db.participants.find(x => x.id === p_id).grille_forcee = p_grille || null; return null; },
  a_grilles_serveur({ code }) { admin(code); return db.grilles_serveur.slice().sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0).map(g => ({ id: g.id, niveau: g.niveau, groupes: g.groupes })); },
  a_charger_grilles({ code, p_grilles }) { admin(code); if (!Array.isArray(p_grilles)) return { ok: false, raison: "format" };
    const r = { ok: true, recues: p_grilles.length, creees: [], mises_a_jour: [], refusees: [] };
    for (const g of p_grilles) { const raison = gsValider(g); if (raison) { r.refusees.push({ id: g && !Array.isArray(g) && typeof g.id === "string" ? g.id : null, raison }); continue; }
      const propre = { id: g.id, niveau: g.niveau, groupes: g.groupes.map(gr => ({ categorie: gr.categorie, difficulte: gr.difficulte, mots: gr.mots, explication: typeof gr.explication === "string" ? gr.explication : "" })) };
      const i = db.grilles_serveur.findIndex(x => x.id === g.id); if (i >= 0) { db.grilles_serveur[i] = propre; r.mises_a_jour.push(g.id); } else { db.grilles_serveur.push(propre); r.creees.push(g.id); } }
    return r; },
  a_donnees({ code, p_session }) { admin(code); const P = db.participants.filter(p => p.session_id === p_session);
    return { participants: P, rappels: db.rappels.filter(r => P.some(p => p.id === r.participant_id)), evenements: db.evenements.filter(e => e.session_id === p_session) }; },
};
// ---- Amis et petits chevaux (reproduit sql/2026-12-21_amis_petits_chevaux.sql, fonction par fonction) ----
// Les règles du jeu viennent de chevaux.js, dont l'égalité avec les fonctions SQL _ch_* est vérifiée par test_chevaux_sql.js.
db.amis_profils = []; db.amis_liens = []; db.amis_invitations = []; db.chevaux_salons = []; db.chevaux_membres = []; db.chevaux_messages = []; db.amis_blocages = []; db.signalements = [];
const TCHAT = require("./tchat_filtre.js"); let seqMessage = 0;
const CH = (() => { const w = {}; require("vm").runInContext(fs.readFileSync(path.join(RACINE, "chevaux.js"), "utf8"), require("vm").createContext({ window: w, localStorage: { getItem: () => null, setItem() {} } })); return w.QuotidienChevaux; })();
let amisSeq = 0; const chDes = {}; // chDes[code] : dés imposés par un test (/__test/chevaux_des), consommés avant le hasard
const amJ = (j) => String(j == null ? "" : j).slice(0, 24);
const amProfil = (j) => db.amis_profils.find(x => x.joueur === j);
const amEnLigne = (o) => maintenant().getTime() - t(o.vu_le) < 35000 && (!o.parti_le || t(o.parti_le) < t(o.vu_le));
const amLien = (a, b) => db.amis_liens.find(l => (l.a === a && l.b === b) || (l.a === b && l.b === a));
const amBloque = (qui, cible) => db.amis_blocages.some(x => x.qui === qui && x.cible === cible);
// Comme _amis_cible : {lien}, {salon, pseudo} ou {salon, message} → le joueur visé, ou null.
function amCible(j, c) { c = c || {}; let o = null, salon = null, moi = null;
  if (typeof c.conversation === "number") return CONV.cible(j, c);
  if (typeof c.lien === "number") { const l = db.amis_liens.find(x => x.id === c.lien && (x.a === j || x.b === j)); o = l && amProfil(l.a === j ? l.b : l.a); moi = amProfil(j); }
  else if (c.jeu === "cartes") return CARTES.cible(j, c);
  else if (c.jeu === "echecs") return ECHECS.cible(j, c);
  else if (c.jeu === "semblant") return SEMBLANT.cible(j, c);
  else if (c.jeu === "crayon") return CRAYON.cible(j, c);
  else if (c.jeu === "quiz") return QUIZ.cible(j, c);
  else if (c.jeu === "lieux") return LIEUX.cible(j, c);
  else if (c.jeu === "poker") return POKER.cible(j, c);
  else { salon = String(c.salon || "").toUpperCase().trim(); moi = db.chevaux_membres.find(m => m.salon === salon && m.joueur === j); if (!moi) return null;
    o = typeof c.message === "number" ? db.chevaux_messages.find(x => x.salon === salon && x.id === c.message)
      : db.chevaux_membres.find(m => m.salon === salon && m.pseudo.toLowerCase() === String(c.pseudo || "").trim().toLowerCase()); }
  return !o || o.joueur === j ? null : { joueur: o.joueur, pseudo: o.pseudo, salon, mon_pseudo: moi ? moi.pseudo : "" }; }
function amBloquer(j, cible, pseudo) { const b = db.amis_blocages.find(x => x.qui === j && x.cible === cible); if (b) b.pseudo = pseudo; else db.amis_blocages.push({ id: ++amisSeq, qui: j, cible, pseudo, cree_le: maintenant().toISOString() });
  const paire = (x, y) => (x === j && y === cible) || (x === cible && y === j);
  db.amis_liens = db.amis_liens.filter(l => !paire(l.a, l.b)); db.amis_invitations = db.amis_invitations.filter(i => !paire(i.de, i.vers));
  PUISSANCE.bloquer(j, cible); NAVALE.bloquer(j, cible); DAMES.bloquer(j, cible); COULEUR.bloquer(j, cible); YAMS.bloquer(j, cible); SZPAKI.bloquer(j, cible); BATAILLE.bloquer(j, cible); SEMBLANT.bloquer(j, cible); CRAYON.bloquer(j, cible); QUIZ.bloquer(j, cible); LIEUX.bloquer(j, cible); POKER.bloquer(j, cible); CARTES.bloquer(j, cible); db.chevaux_membres = db.chevaux_membres.filter(m => !(m.joueur === cible && chSalon(m.salon).hote === j)); }
const chSalon = (code) => db.chevaux_salons.find(x => x.code === String(code == null ? "" : code).toUpperCase().trim());
const chEnCours = (s) => !!s.etat && s.etat.gagnant == null;
function chAgir(s, pion, auto) {
  if (!chEnCours(s)) return false;
  let e = s.etat, p = pion; const evts = [];
  if (e.de == null) {
    const file = chDes[s.code], r = CH.lancer(e, file && file.length ? file.shift() : 1 + Math.floor(Math.random() * 6));
    e = r.etat; evts.push(r.evt);
    p = auto && r.evt.suite === "choix" ? CH.choisir(e) : r.evt.coups.length === 1 ? r.evt.coups[0] : null;
  } else if (auto) p = CH.choisir(e);
  else if (p == null) return false;
  if (p != null) { const r = CH.jouer(e, p); if (!r) return false; e = r.etat; evts.push(r.evt); }
  const now = maintenant(), fin = now.getTime() + CH.duree(evts);
  s.etat = e; s.journal = s.journal.concat(evts).slice(-24); s.tour_le = new Date(fin).toISOString(); s.agir_le = new Date(fin + CH.RYTHME.souffle).toISOString(); s.finie_le = e.gagnant != null ? now.toISOString() : null;
  if (e.gagnant != null) { const g = s.sieges[e.gagnant].joueur;
    db.chevaux_membres.filter(m => m.salon === s.code && s.sieges.some(x => x.joueur === m.joueur)).forEach(m => { m.parties++; if (m.joueur === g) m.victoires++; m.auto = false; m.retards = 0; }); }
  return true;
}
function chAnnuler(s) { db.chevaux_membres.filter(m => m.salon === s.code).forEach(m => { m.auto = false; m.retards = 0; });
  s.etat = null; s.sieges = []; s.journal = []; s.finie_le = null; s.annulees = (s.annulees || 0) + 1; }
function chVue(s, j) {
  const now = maintenant().getTime(), ms = db.chevaux_membres.filter(m => m.salon === s.code).sort((a, b) => t(a.rejoint_le) - t(b.rejoint_le) || (a.pseudo < b.pseudo ? -1 : 1));
  const membre = (x) => ms.find(m => m.joueur === x);
  let partie = null;
  if (s.etat) { const i = s.sieges.findIndex(x => x.joueur === j);
    partie = { numero: s.partie, etat: s.etat, journal: s.journal, finie: !!s.finie_le, limite_le: new Date(t(s.tour_le) + 30000).toISOString(), mon_siege: i < 0 ? null : i,
      sieges: s.sieges.map(x => { const m = membre(x.joueur); return { place: x.place, pseudo: m ? m.pseudo : x.pseudo, bot: x.bot, moi: !x.bot && x.joueur === j, en_ligne: x.bot || (!!m && now - t(m.vu_le) < 12000), auto: (!!m && m.auto) || (!x.bot && !m),
        reaction: m && m.reaction_le && now - t(m.reaction_le) < 6000 && !amBloque(j, m.joueur) ? { e: m.reaction, t: t(m.reaction_le) } : null }; }) }; }
  return { existe: true, code: s.code, nom: s.nom, ouvert: t(s.expire_le) > now, max_membres: s.max_membres, maintenant: maintenant().toISOString(), membre: !!membre(j), hote: s.hote === j,
    tchat: membre(j) ? db.chevaux_messages.filter(x => x.salon === s.code && !amBloque(j, x.joueur)).reduce((m, x) => Math.max(m, x.id), 0) : 0,
    membres: ms.map(m => { const l = m.joueur !== j ? amLien(j, m.joueur) : null;
      return avecAvatar({ pseudo: m.pseudo, hote: m.joueur === s.hote, lance: m.joueur === lanceur("chevaux", s), moi: m.joueur === j, en_ligne: now - t(m.vu_le) < 12000, parties: m.parties, victoires: m.victoires, bloque: amBloque(j, m.joueur), lien: !l ? null : l.etat === "ok" ? "ami" : l.a === j ? "envoyee" : "recue" }, m); }),
    partie };
}
Object.assign(F, {
  am_profil({ p_joueur, p_pseudo }) { const j = amJ(p_joueur), ps = pseudoOk(p_pseudo); if (j.length < 6 || !ps) return { ok: false, raison: "pseudo" };
    const p = amProfil(j), now = maintenant().toISOString(); if (p) { p.pseudo = ps; p.vu_le = now; p.parti_le = null; return { ok: true, code: p.code, pseudo: ps }; }
    const code = nid(); db.amis_profils.push({ joueur: j, code, pseudo: ps, cree_le: now, vu_le: now, parti_le: null, activite: "" }); return { ok: true, code, pseudo: ps, nouveau: true }; },
  am_pouls({ p_joueur, p_activite, p_complet }) { const j = amJ(p_joueur), p = amProfil(j), act = String(p_activite || "").replace(/[^a-z]/g, "").slice(0, 12), now = maintenant();
    if (act === "absent") { if (p) p.parti_le = now.toISOString(); return { ok: !!p }; }
    if (!p) return { ok: false, raison: "profil" };
    p.vu_le = now.toISOString(); p.activite = act;
    const autre = (l) => amProfil(l.a === j ? l.b : l.a), miens = db.amis_liens.filter(l => l.a === j || l.b === j);
    let amis = null;
    if (p_complet) amis = miens.filter(l => l.a === j || l.etat === "ok").map(l => { const o = autre(l), en = l.etat === "ok" && amEnLigne(o);
      return avecAvatar({ lien: l.id, pseudo: o.pseudo, attente: l.etat === "attente", en_ligne: en, activite: en ? o.activite : "", vu_le: l.etat === "ok" ? o.vu_le : null }, l.etat === "ok" ? o : {}); })
      .sort((a, b) => (a.attente - b.attente) || (b.en_ligne - a.en_ligne) || a.pseudo.toLowerCase().localeCompare(b.pseudo.toLowerCase()) || a.lien - b.lien);
    return avecAvatar({ ok: true, ...(baseSansConversations ? {} : CONV.pouls(j, p_complet)), code: p.code, pseudo: p.pseudo, maintenant: now.toISOString(),
      invitations: db.amis_invitations.filter(i => i.vers === j && i.etat === "envoyee" && t(i.expire_le) > now.getTime()).sort((a, b) => t(b.cree_le) - t(a.cree_le) || b.id - a.id).map(i => ({ id: i.id, de: amProfil(i.de).pseudo, jeu: i.jeu, code: i.code })),
      demandes: miens.filter(l => l.b === j && l.etat === "attente").map(l => avecAvatar({ lien: l.id, pseudo: amProfil(l.a).pseudo }, amProfil(l.a))),
      en_ligne: miens.filter(l => l.etat === "ok" && amEnLigne(autre(l))).length, amis,
      bloques: p_complet ? db.amis_blocages.filter(x => x.qui === j).sort((a, b) => b.id - a.id).map(x => ({ id: x.id, pseudo: x.pseudo })) : null }, p); },
  am_ajouter({ p_joueur, p_code }) { const j = amJ(p_joueur); if (!amProfil(j)) return { ok: false, raison: "profil" };
    const o = db.amis_profils.find(x => x.code === String(p_code || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase()); if (!o) return { ok: false, raison: "inconnu" };
    if (o.joueur === j) return { ok: false, raison: "soi_meme" };
    if (amBloque(j, o.joueur)) return { ok: false, raison: "bloque" }; if (amBloque(o.joueur, j)) return { ok: false, raison: "refuse" };
    const l = amLien(j, o.joueur); if (l) { if (l.etat === "attente" && l.b === j) { l.etat = "ok"; return { ok: true, pseudo: o.pseudo, amis: true }; } return { ok: true, deja: true, pseudo: o.pseudo, amis: l.etat === "ok" }; }
    if (db.amis_liens.filter(x => x.a === j && x.etat === "attente").length >= 30) return { ok: false, raison: "trop" };
    if (db.amis_liens.filter(x => x.a === j || x.b === j).length >= 100) return { ok: false, raison: "trop" };
    db.amis_liens.push({ id: ++amisSeq, a: j, b: o.joueur, etat: "attente", cree_le: maintenant().toISOString() }); return { ok: true, pseudo: o.pseudo, amis: false }; },
  am_demander({ p_joueur, p_salon, p_pseudo }) { const j = amJ(p_joueur), code = String(p_salon || "").toUpperCase().trim(); if (!amProfil(j)) return { ok: false, raison: "profil" };
    let ms = db.chevaux_membres.filter(m => m.salon === code); if (!ms.some(m => m.joueur === j)) ms = CARTES.membres(code) || [];   // le salon est cherché aux petits chevaux, puis aux cartes
    if (!ms.some(m => m.joueur === j)) return { ok: false, raison: "pas_membre" };
    const c = ms.find(m => m.joueur !== j && m.pseudo.toLowerCase() === String(p_pseudo || "").trim().toLowerCase()); if (!c) return { ok: false, raison: "inconnu" };
    if (!amProfil(c.joueur)) return { ok: false, raison: "sans_profil" };
    if (amBloque(j, c.joueur)) return { ok: false, raison: "bloque" }; if (amBloque(c.joueur, j)) return { ok: false, raison: "refuse" };
    const l = amLien(j, c.joueur); if (l) { if (l.etat === "attente" && l.b === j) { l.etat = "ok"; return { ok: true, amis: true }; } return { ok: true, deja: true, amis: l.etat === "ok" }; }
    db.amis_liens.push({ id: ++amisSeq, a: j, b: c.joueur, etat: "attente", cree_le: maintenant().toISOString() }); return { ok: true, amis: false }; },
  am_repondre({ p_joueur, p_lien, p_accepter }) { const j = amJ(p_joueur), l = db.amis_liens.find(x => x.id === p_lien && x.b === j && x.etat === "attente"); if (!l) return { ok: false };
    if (p_accepter) l.etat = "ok"; else db.amis_liens.splice(db.amis_liens.indexOf(l), 1); return { ok: true }; },
  am_retirer({ p_joueur, p_lien }) { const j = amJ(p_joueur), l = db.amis_liens.find(x => x.id === p_lien && (x.a === j || x.b === j)); if (!l) return { ok: false };
    db.amis_liens.splice(db.amis_liens.indexOf(l), 1); db.amis_invitations = db.amis_invitations.filter(i => !((i.de === l.a && i.vers === l.b) || (i.de === l.b && i.vers === l.a))); return { ok: true }; },
  am_bloquer({ p_joueur, p_cible }) { const j = amJ(p_joueur), c = amCible(j, p_cible); if (!c) return { ok: false, raison: "inconnu" };
    if (db.amis_blocages.filter(x => x.qui === j).length >= 200) return { ok: false, raison: "trop" }; amBloquer(j, c.joueur, c.pseudo); return { ok: true, pseudo: c.pseudo }; },
  am_debloquer({ p_joueur, p_id }) { const n = db.amis_blocages.length; db.amis_blocages = db.amis_blocages.filter(x => !(x.id === p_id && x.qui === amJ(p_joueur))); return { ok: db.amis_blocages.length < n }; },
  am_signaler({ p_joueur, p_cible, p_motif, p_bloquer }) { const j = amJ(p_joueur), c = amCible(j, p_cible), now = maintenant(); if (!c) return { ok: false, raison: "inconnu" };
    if (!["insultes", "pseudo", "autre"].includes(p_motif)) return { ok: false, raison: "motif" };
    const recents = db.signalements.filter(x => x.de === j && now.getTime() - t(x.cree_le) < 86400000), deja = recents.some(x => x.cible === c.joueur);
    if (!deja) { if (recents.length >= 20) return { ok: false, raison: "trop" };
      db.signalements.push({ id: ++amisSeq, de: j, de_pseudo: c.mon_pseudo, cible: c.joueur, pseudo: c.pseudo, motif: p_motif, salon: c.salon, messages: typeof p_cible.conversation === "number" ? CONV.textes(j, p_cible, c.joueur) : c.jeu === "cartes" ? CARTES.textes(c.salon, c.joueur) : c.jeu === "echecs" ? ECHECS.textes(c.salon, c.joueur) : c.jeu === "semblant" ? SEMBLANT.textes(c.salon, c.joueur) : c.jeu === "crayon" ? CRAYON.textes(c.salon, c.joueur) : c.jeu === "quiz" ? QUIZ.textes(c.salon, c.joueur) : db.chevaux_messages.filter(x => x.salon === c.salon && x.joueur === c.joueur).slice(-10).map(x => x.texte), cree_le: now.toISOString(), traite_le: null }); }
    if (p_bloquer) amBloquer(j, c.joueur, c.pseudo); return { ok: true, pseudo: c.pseudo, deja }; },
  a_signalements({ code }) { admin(code); return db.signalements.slice().sort((a, b) => !!a.traite_le - !!b.traite_le || b.id - a.id).slice(0, 200).map(x => ({ id: x.id, le: x.cree_le, motif: x.motif, pseudo: x.pseudo,
    cible: require("crypto").createHash("md5").update(x.cible).digest("hex").slice(0, 6), de: x.de_pseudo, salon: x.salon, messages: x.messages, traite: !!x.traite_le, par: new Set(db.signalements.filter(y => y.cible === x.cible).map(y => y.de)).size })); },
  a_signalement_traite({ code, p_id, p_traite }) { admin(code); const x = db.signalements.find(y => y.id === p_id); if (x) x.traite_le = p_traite === false ? null : maintenant().toISOString(); return { ok: !!x }; },
  am_inviter({ p_joueur, p_liens, p_jeu, p_code }) { const j = amJ(p_joueur), code = String(p_code || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase(), now = maintenant(); if (!amProfil(j)) return { ok: false, raison: "profil" };
    const ouvert = (x) => !!x && t(x.expire_le) > now.getTime();
    const membre = p_jeu === "chevaux" ? ouvert(chSalon(code)) && db.chevaux_membres.some(m => m.salon === code && m.joueur === j)
      : p_jeu === "bac" ? ouvert(bacSalon(code)) && db.bac_membres.some(m => m.salon === code && m.joueur === j)
      : p_jeu === "defi" ? ouvert(db.groupes.find(g => g.code === code)) && db.membres.some(m => m.groupe === code && m.joueur === j)
      : p_jeu === "cartes" ? CARTES.ouvert(code, j)
      : p_jeu === "echecs" ? ECHECS.ouvert(code, j)
      : p_jeu === "navale" ? NAVALE.ouvert(code, j)
      : p_jeu === "dames" ? DAMES.ouvert(code, j)
      : p_jeu === "couleur" ? COULEUR.ouvert(code, j)
      : p_jeu === "yams" ? YAMS.ouvert(code, j)
      : p_jeu === "szpaki" ? SZPAKI.ouvert(code, j)
      : p_jeu === "bataille" ? BATAILLE.ouvert(code, j)
      : p_jeu === "semblant" ? SEMBLANT.ouvert(code, j)
      : p_jeu === "crayon" ? CRAYON.ouvert(code, j)
      : p_jeu === "quiz" ? QUIZ.ouvert(code, j)
      : p_jeu === "lieux" ? LIEUX.ouvert(code, j)
      : p_jeu === "poker" ? POKER.ouvert(code, j)
      : p_jeu === "puissance" && PUISSANCE.ouvert(code, j);
    if (!membre) return { ok: false, raison: "salon" };
    if (db.amis_invitations.filter(i => i.de === j && now.getTime() - t(i.cree_le) < 3600000).length >= 60) return { ok: false, raison: "trop" };
    let n = 0;
    for (const l of db.amis_liens.filter(x => (p_liens || []).includes(x.id) && x.etat === "ok" && (x.a === j || x.b === j)).slice(0, 10)) { const vers = l.a === j ? l.b : l.a;
      db.amis_invitations = db.amis_invitations.filter(i => !(i.de === j && i.vers === vers && i.jeu === p_jeu && i.code === code && i.etat === "envoyee"));
      db.amis_invitations.push({ id: ++amisSeq, de: j, vers, jeu: p_jeu, code, cree_le: now.toISOString(), expire_le: new Date(now.getTime() + 600000).toISOString(), etat: "envoyee" }); n++; }
    return { ok: true, envoyees: n }; },
  am_invitation({ p_joueur, p_id, p_accepter }) { const i = db.amis_invitations.find(x => x.id === p_id && x.vers === amJ(p_joueur) && x.etat === "envoyee"); if (!i) return { ok: false };
    i.etat = p_accepter ? "acceptee" : "refusee"; return { ok: true }; },
  c_creer({ p_joueur, p_pseudo, p_nom }) { const j = amJ(p_joueur), ps = pseudoOk(p_pseudo); if (j.length < 6 || !ps) return { ok: false, raison: "pseudo" };
    if (db.chevaux_salons.filter(x => x.hote === j && maintenant().getTime() - t(x.cree_le) < 86400000).length >= 40) return { ok: false, raison: "trop_de_salons" };
    const code = nid(), now = maintenant();
    db.chevaux_salons.push({ code, nom: (pseudoOk(p_nom) || "Salon de " + ps).slice(0, 24), hote: j, max_membres: 4, cree_le: now.toISOString(), expire_le: new Date(now.getTime() + 30 * 86400000).toISOString(),
      partie: 0, etat: null, sieges: null, journal: [], lancee_le: null, tour_le: null, agir_le: null, finie_le: null });
    db.chevaux_membres.push({ salon: code, joueur: j, pseudo: ps, rejoint_le: now.toISOString(), vu_le: now.toISOString(), parties: 0, victoires: 0, retards: 0, auto: false }); return { ok: true, code }; },
  c_rejoindre({ p_code, p_joueur, p_pseudo }) { const s = chSalon(p_code); if (!s) return { ok: false, raison: "inconnu" };
    if (t(s.expire_le) <= maintenant().getTime()) return { ok: false, raison: "ferme" };
    const j = amJ(p_joueur), ps = pseudoOk(p_pseudo); if (j.length < 6 || !ps) return { ok: false, raison: "pseudo" };
    const ms = db.chevaux_membres.filter(m => m.salon === s.code), deja = ms.find(m => m.joueur === j), now = maintenant().toISOString();
    if (deja) { deja.vu_le = now; return { ok: true, deja: true }; }
    if (amBloque(s.hote, j)) return { ok: false, raison: "refuse" };
    if (ms.length >= s.max_membres) return { ok: false, raison: "complet" };
    if (ms.some(m => m.pseudo.toLowerCase() === ps.toLowerCase())) return { ok: false, raison: "pseudo_pris" };
    db.chevaux_membres.push({ salon: s.code, joueur: j, pseudo: ps, rejoint_le: now, vu_le: now, parties: 0, victoires: 0, retards: 0, auto: false }); return { ok: true }; },
  c_lancer({ p_code, p_joueur, p_total, p_nb, p_bots }) { const s = chSalon(p_code), j = amJ(p_joueur); if (!s) return { ok: false, raison: "inconnu" };
    if (s.hote !== j && ((s.partie | 0) > 0 || lanceur("chevaux", s) !== j)) return { ok: false, raison: "pas_hote" };
    if (t(s.expire_le) <= maintenant().getTime()) return { ok: false, raison: "ferme" };
    if (chEnCours(s)) return { ok: false, raison: "en_cours" };
    const humains = db.chevaux_membres.filter(m => m.salon === s.code).sort((a, b) => t(a.rejoint_le) - t(b.rejoint_le) || (a.pseudo < b.pseudo ? -1 : 1)).slice(0, 4);
    const h = humains.length, total = Math.min(4, Math.max(2, h, p_total == null ? 2 : p_total)), nb = p_nb === 4 ? 4 : 2, places = CH.PLACES_PAR_NB[total], sieges = [];
    let k = 0, b = 0;
    for (let i = 0; i < total; i++) {
      if (k < h && i === Math.floor(k * total / h)) { sieges.push({ place: places[i], bot: false, pseudo: humains[k].pseudo, joueur: humains[k].joueur }); k++; continue; }
      let base = pseudoOk(Array.isArray(p_bots) ? p_bots[b] : ""); if (base.length < 2) base = "Robot " + (b + 1);
      let nom = base; while (sieges.concat(humains).some(x => x.pseudo.toLowerCase() === nom.toLowerCase())) nom = base.slice(0, 13) + (100 + Math.floor(Math.random() * 900));
      sieges.push({ place: places[i], bot: true, pseudo: nom }); b++;
    }
    const now = maintenant();
    Object.assign(s, { partie: s.partie + 1, sieges, journal: [], lancee_le: now.toISOString(), tour_le: now.toISOString(), agir_le: new Date(now.getTime() + 2500).toISOString(), finie_le: null,
      etat: { nb, places: places.slice(), pions: places.map(() => Array(nb).fill(-1)), tour: Math.floor(Math.random() * total), de: null, six: 0, gagnant: null, n: 0 } });
    db.chevaux_membres.filter(m => m.salon === s.code).forEach(m => { m.auto = false; m.retards = 0; });
    return { ok: true, numero: s.partie }; },
  c_de({ p_code, p_joueur }) { const s = chSalon(p_code), j = amJ(p_joueur); if (!s) return { ok: false, raison: "inconnu" };
    if (!chEnCours(s)) return { ok: false, raison: "pas_de_partie" };
    if (s.sieges[s.etat.tour].joueur !== j) return { ok: false, raison: "pas_ton_tour" };
    if (s.etat.de != null) return { ok: false, raison: "deja_lance" };
    chAgir(s, null, false); const m = db.chevaux_membres.find(x => x.salon === s.code && x.joueur === j); m.vu_le = maintenant().toISOString(); m.retards = 0; m.auto = false;
    return { ok: true, salon: chVue(s, j) }; },
  c_coup({ p_code, p_joueur, p_pion }) { const s = chSalon(p_code), j = amJ(p_joueur); if (!s) return { ok: false, raison: "inconnu" };
    if (!chEnCours(s)) return { ok: false, raison: "pas_de_partie" };
    if (s.sieges[s.etat.tour].joueur !== j) return { ok: false, raison: "pas_ton_tour" };
    if (s.etat.de == null) return { ok: false, raison: "pas_de_de" };
    if (p_pion == null || !chAgir(s, p_pion, false)) return { ok: false, raison: "coup" };
    const m = db.chevaux_membres.find(x => x.salon === s.code && x.joueur === j); m.vu_le = maintenant().toISOString(); m.retards = 0; m.auto = false;
    return { ok: true, salon: chVue(s, j) }; },
  c_quitter({ p_code, p_joueur }) { const s = chSalon(p_code), j = amJ(p_joueur); if (!s) return { ok: false, raison: "inconnu" };
    const m = db.chevaux_membres.find(x => x.salon === s.code && x.joueur === j);
    if (chEnCours(s) && s.sieges.some(x => x.joueur === j)) { if (m) m.auto = true; return { ok: true, auto: true }; }
    if (s.hote !== j && m) db.chevaux_membres.splice(db.chevaux_membres.indexOf(m), 1); return { ok: true }; },
  c_supprimer({ p_code, p_joueur }) { const s = chSalon(p_code); if (!s) return { ok: false, raison: "inconnu" };
    if (s.hote !== amJ(p_joueur)) return { ok: false, raison: "pas_hote" }; if (!chEnCours(s)) return { ok: false, raison: "pas_de_partie" }; chAnnuler(s); return { ok: true }; },
  c_reprendre({ p_code, p_joueur }) { const s = chSalon(p_code), m = s && db.chevaux_membres.find(x => x.salon === s.code && x.joueur === amJ(p_joueur)); if (!m) return { ok: false };
    m.auto = false; m.retards = 0; m.vu_le = maintenant().toISOString(); return { ok: true }; },
  c_reagir({ p_code, p_joueur, p_reaction }) { const s = chSalon(p_code), m = s && db.chevaux_membres.find(x => x.salon === s.code && x.joueur === amJ(p_joueur)), now = maintenant();
    if (!Number.isInteger(p_reaction) || p_reaction < 1 || p_reaction > 6) return { ok: false, raison: "inconnue" };
    if (!m || (m.reaction_le && now.getTime() - t(m.reaction_le) < 1000)) return { ok: false };
    m.reaction = p_reaction; m.reaction_le = now.toISOString(); return { ok: true }; },
  // Discussion du salon : mêmes règles que c_dire / c_messages (filtre des insultes : tests/tchat_filtre.js).
  c_dire({ p_code, p_joueur, p_texte }) { const s = chSalon(p_code), j = amJ(p_joueur), m = s && db.chevaux_membres.find(x => x.salon === s.code && x.joueur === j), now = maintenant();
    if (!m) return { ok: false, raison: "pas_membre" };
    const texte = TCHAT.nettoyer(p_texte); if (!texte) return { ok: false, raison: "vide" };
    const miens = db.chevaux_messages.filter(x => x.salon === s.code && x.joueur === j);
    if (miens.some(x => now.getTime() - t(x.cree_le) < 1000)) return { ok: false, raison: "trop_vite" };
    if (miens.filter(x => now.getTime() - t(x.cree_le) < 30000).length >= 10) return { ok: false, raison: "trop" };
    const id = ++seqMessage; db.chevaux_messages.push({ id, salon: s.code, joueur: j, pseudo: m.pseudo, texte: TCHAT.masquer(texte), cree_le: now.toISOString() });
    const gardes = db.chevaux_messages.filter(x => x.salon === s.code).slice(-60); db.chevaux_messages = db.chevaux_messages.filter(x => x.salon !== s.code || gardes.includes(x));
    return { ok: true, id }; },
  c_messages({ p_code, p_joueur, p_apres }) { const s = chSalon(p_code), j = amJ(p_joueur);
    if (!s || !db.chevaux_membres.some(x => x.salon === s.code && x.joueur === j)) return { ok: false, raison: "pas_membre" };
    return { ok: true, messages: db.chevaux_messages.filter(x => x.salon === s.code && x.id > (p_apres || 0) && !amBloque(j, x.joueur)).slice(-40).map(x => ({ id: x.id, pseudo: x.pseudo, moi: x.joueur === j, texte: x.texte, t: t(x.cree_le) })) }; },
  c_etat({ p_code, p_joueur }) { const s = chSalon(p_code), j = amJ(p_joueur); if (!s) return { existe: false };
    const now = maintenant().getTime(), moi = db.chevaux_membres.find(x => x.salon === s.code && x.joueur === j), vuAvant = (m) => m === moi ? now : t(m.vu_le);
    if (chEnCours(s) && t(s.tour_le) < now - 24 * 3600000) chAnnuler(s);   // aucun coup depuis 24 heures : partie abandonnée
    if (chEnCours(s) && now >= t(s.agir_le)) { const siege = s.sieges[s.etat.tour]; let du = false, retard = false, m = null;
      if (siege.bot) du = true;
      else { m = db.chevaux_membres.find(x => x.salon === s.code && x.joueur === siege.joueur);
        if (!m || m.auto) du = true; else if (now >= t(s.tour_le) + (now - vuAvant(m) > 12000 ? 8000 : 30000)) { du = true; retard = true; } }
      if (du) { chAgir(s, null, true); if (retard) { m.retards++; m.auto = m.retards >= 2; } } }
    if (moi) moi.vu_le = maintenant().toISOString();
    return chVue(s, j); },
});
// ---- Puissance 4 entre amis (sql/2026-12-22_puissance4.sql) ----
const PUISSANCE = require("./puissance_base.js")({ db, F, t, maintenant, amJ, amLien, amBloque, avecAvatar, nid, pseudoOk });
// ---- Bataille navale entre amis (sql/2026-12-22_bataille_navale.sql) ----
const NAVALE = require("./navale_base.js")({ db, F, t, maintenant, amJ, amLien, amBloque, avecAvatar, nid, pseudoOk });
// ---- Dames entre amis (sql/2026-12-23_dames.sql) ----
const DAMES = require("./dames_base.js")({ db, F, t, maintenant, amJ, amLien, amBloque, avecAvatar, nid, pseudoOk });
// ---- Passe-couleur entre amis (sql/2026-12-23_passe_couleur.sql) ----
const COULEUR = require("./couleur_base.js")({ db, F, t, maintenant, amJ, amLien, amBloque, avecAvatar, nid, pseudoOk });
// ---- Yams entre amis (sql/2026-12-23_yams.sql) ----
const YAMS = require("./yams_base.js")({ db, F, t, maintenant, amJ, amLien, amBloque, avecAvatar, nid, pseudoOk });
// ---- Szpaki entre amis (sql/2026-12-23_szpaki.sql) ----
const SZPAKI = require("./szpaki_base.js")({ db, F, t, maintenant, amJ, amLien, amBloque, avecAvatar, nid, pseudoOk });
// ---- Bataille entre amis (sql/2026-12-23_bataille.sql) ----
const BATAILLE = require("./bataille_base.js")({ lanceur, db, F, t, maintenant, amJ, amLien, amBloque, avecAvatar, nid, pseudoOk });
// ---- Faux-semblant entre amis (sql/2026-12-25_faux_semblant.sql) ----
const SEMBLANT = require("./semblant_base.js")({ db, F, t, maintenant, amJ, amLien, amBloque, avecAvatar, nid, pseudoOk, masquer: TCHAT.masquer });
// ---- Coup de crayon entre amis (sql/2026-12-26_coup_de_crayon.sql) ----
const CRAYON = require("./crayon_base.js")({ db, F, t, maintenant, amJ, amLien, amBloque, avecAvatar, nid, pseudoOk, masquer: TCHAT.masquer });
// ---- Quiz éclair (sql/2026-12-27_quiz_eclair.sql) ----
const QUIZ = require("./quiz_base.js")({ db, F, t, maintenant, amJ, amLien, amBloque, avecAvatar, nid, pseudoOk, masquer: TCHAT.masquer });
// ---- Où ça ? (sql/2026-12-28_ou_ca.sql) ----
const LIEUX = require("./lieux_base.js")({ db, F, t, maintenant, amJ, amLien, amBloque, avecAvatar, nid, pseudoOk });
// ---- Poker entre amis (sql/2026-12-27_poker.sql) ----
const POKER = require("./poker_base.js")({ db, F, t, maintenant, amJ, amLien, amBloque, avecAvatar, nid, pseudoOk });
// ---- « Ultimo » entre amis (sql/2026-12-22_derniere_carte.sql) ----
const CARTES = require("./cartes_base.js")({ db, F, t, maintenant, amJ, amLien, amBloque, avecAvatar, nid, pseudoOk, TCHAT });
// ---- Conversations entre amis (sql/2026-12-22_conversations.sql) ----
let baseSansConversations = false, baseSansDiscussion = false;
// ---- Échecs entre amis (sql/2026-12-22_echecs.sql) ----
const ECHECS = require("./echecs_base.js")({ lanceur, db, F, t, maintenant, amJ, amLien, amBloque, avecAvatar, nid, pseudoOk, TCHAT });
const CONV = require("./conversations_base.js")({ db, F, t, maintenant, amJ, amProfil, amEnLigne, amLien, amBloque, avecAvatar, TCHAT, PUISSANCE, ECHECS, NAVALE, DAMES, COULEUR, YAMS, SZPAKI, BATAILLE, SEMBLANT, CRAYON, QUIZ, LIEUX, POKER });
// ---- Revanche acceptée (sql/2026-12-24_revanche_acceptee.sql) : par-dessus les neuf jeux ----
require("./revanches_base.js")({ db, F, t, maintenant, amJ, amLien, SEMBLANT, CRAYON, QUIZ, LIEUX, POKER });
require("./comptes_base.js")({ db, F });
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json", ".woff2": "font/woff2", ".png": "image/png", ".webmanifest": "application/manifest+json" };
const serveur = http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname === "/__test/decaler") { decalageJours = Number(url.searchParams.get("jours")); res.end("ok"); return; }
  // Interrupteur « grille servie par le serveur » : /__test/config?grilleServeur=1 (ou variable GRILLE_SERVEUR=1 au lancement).
  if (url.pathname === "/__test/config") { grilleServeur = url.searchParams.get("grilleServeur") === "1"; res.end("ok"); return; }
  if (url.pathname === "/__test/bac_fin") { const m = bacDerniere(String(url.searchParams.get("code")).toUpperCase()); if (m) { m.fin_le = new Date(maintenant().getTime() + Number(url.searchParams.get("dans") || 0)).toISOString(); if (t(m.demarre_le) > t(m.fin_le)) m.demarre_le = m.fin_le; } res.end(m ? "ok" : "inconnu"); return; }
  if (url.pathname === "/__test/bac_lettre") { const m = bacDerniere(String(url.searchParams.get("code")).toUpperCase()); if (m) m.lettre = String(url.searchParams.get("lettre")).toUpperCase().slice(0, 1); res.end(m ? "ok" : "inconnu"); return; }
  // Avance le départ automatique de la manche suivante : il aura lieu dans « dans » millisecondes.
  if (url.pathname === "/__test/bac_suite") { const m = bacDerniere(String(url.searchParams.get("code")).toUpperCase()); if (m && m.close_le) m.close_le = new Date(maintenant().getTime() - BAC_PAUSE + Number(url.searchParams.get("dans") || 0)).toISOString(); res.end(m && m.close_le ? "ok" : "inconnu"); return; }
  // Tous les membres du salon passent « absents » (dernier passage il y a une minute).
  if (url.pathname === "/__test/bac_absent") { const code = String(url.searchParams.get("code")).toUpperCase(); db.bac_membres.filter(x => x.salon === code).forEach(x => { x.vu_le = new Date(maintenant().getTime() - 60000).toISOString(); }); res.end("ok"); return; }
  if (url.pathname === "/__test/base_sans_temps") { baseSansTemps = url.searchParams.get("oui") === "1"; res.end("ok"); return; }
  // Fixe le temps d'un joueur : « s » secondes à chaque manche close du salon (chaque manche est étirée à 2 minutes pour que ce temps tienne dedans).
  if (url.pathname === "/__test/bac_temps") { const code = String(url.searchParams.get("code")).toUpperCase(), mb = db.bac_membres.find(x => x.salon === code && x.pseudo === url.searchParams.get("pseudo"));
    if (mb) db.bac_manches.filter(x => x.salon === code && x.close_le).forEach(mm => { if (t(mm.fin_le) - t(mm.demarre_le) < 120000) mm.demarre_le = new Date(t(mm.fin_le) - 120000).toISOString();
      const r = db.bac_reponses.find(x => x.manche === mm.id && x.joueur === mb.joueur); if (r) r.maj_le = new Date(t(mm.demarre_le) + Number(url.searchParams.get("s")) * 1000).toISOString(); });
    res.end(mb ? "ok" : "inconnu"); return; }
  if (url.pathname === "/__test/base_sans_avatar") { baseSansAvatar = url.searchParams.get("oui") === "1"; res.end("ok"); return; }
  // Petits chevaux : dés imposés (/__test/chevaux_des?code=X&des=6,3,1), état imposé (corps JSON fusionné dans la partie), horloges avancées.
  if (url.pathname === "/__test/chevaux_des") { const c = String(url.searchParams.get("code")).toUpperCase(); chDes[c] = String(url.searchParams.get("des") || "").split(",").filter(Boolean).map(Number); res.end(chSalon(c) ? "ok" : "inconnu"); return; }
  if (url.pathname === "/__test/chevaux_etat") { let corps = ""; req.on("data", c => corps += c); req.on("end", () => { const sl = chSalon(url.searchParams.get("code")); if (sl && sl.etat) Object.assign(sl.etat, JSON.parse(corps || "{}")); res.end(sl && sl.etat ? "ok" : "inconnu"); }); return; }
  if (url.pathname === "/__test/chevaux_temps") { const sl = chSalon(url.searchParams.get("code")), ms = Number(url.searchParams.get("ms") || 0); if (sl && sl.tour_le) { sl.tour_le = new Date(t(sl.tour_le) - ms).toISOString(); sl.agir_le = new Date(t(sl.agir_le) - ms).toISOString(); } res.end(sl ? "ok" : "inconnu"); return; }
  // Puissance 4 : le chrono en cours avance de « ms » ; les deux joueurs passent absents.
  if (url.pathname === "/__test/p4_temps") { res.end(PUISSANCE.avancer(url.searchParams.get("code"), Number(url.searchParams.get("ms") || 0)) ? "ok" : "inconnu"); return; }
  // Échecs : chronos avancés, joueurs absents, couleurs du duel (blanc=0 : l'hôte) et ordre du tournoi imposés, partie mise dans une position (corps : les coups).
  if (url.pathname === "/__test/echecs_temps") { res.end(ECHECS.avancer(url.searchParams.get("code"), Number(url.searchParams.get("ms") || 0)) ? "ok" : "inconnu"); return; }
  if (url.pathname === "/__test/echecs_absents") { ECHECS.absents(url.searchParams.get("code")); res.end("ok"); return; }
  if (url.pathname === "/__test/echecs_imposer") { const o = {}; if (url.searchParams.get("blanc") != null) o.blancImpose = Number(url.searchParams.get("blanc")); if (url.searchParams.get("ordre") != null) o.ordreImpose = true; res.end(ECHECS.imposer(url.searchParams.get("code"), o) ? "ok" : "inconnu"); return; }
  if (url.pathname === "/__test/echecs_coups") { let corps = ""; req.on("data", c => corps += c); req.on("end", () => res.end(ECHECS.coups(Number(url.searchParams.get("partie")), corps.trim()) ? "ok" : "inconnu")); return; }
  if (url.pathname === "/__test/p4_absents") { PUISSANCE.absents(url.searchParams.get("code")); res.end("ok"); return; }
  if (url.pathname === "/__test/bn_temps") { res.end(NAVALE.avancer(url.searchParams.get("code"), Number(url.searchParams.get("ms") || 0)) ? "ok" : "inconnu"); return; }
  if (url.pathname === "/__test/bn_absents") { NAVALE.absents(url.searchParams.get("code")); res.end("ok"); return; }
  if (url.pathname === "/__test/dm_temps") { res.end(DAMES.avancer(url.searchParams.get("code"), Number(url.searchParams.get("ms") || 0)) ? "ok" : "inconnu"); return; }
  if (url.pathname === "/__test/dm_absents") { DAMES.absents(url.searchParams.get("code")); res.end("ok"); return; }
  if (url.pathname === "/__test/pc_temps") { res.end(COULEUR.avancer(url.searchParams.get("code"), Number(url.searchParams.get("ms") || 0)) ? "ok" : "inconnu"); return; }
  if (url.pathname === "/__test/pc_absents") { COULEUR.absents(url.searchParams.get("code")); res.end("ok"); return; }
  if (url.pathname === "/__test/pc_lire") { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(COULEUR.lire(url.searchParams.get("code")))); return; }
  // Yams : prochains lancers imposés (corps JSON : liste de cinq dés), heure limite du tour avancée, joueurs absents, grille d'un siège posée, siège qui commence, lecture de la table.
  if (url.pathname === "/__test/ym_des") { let corps = ""; req.on("data", c => corps += c); req.on("end", () => res.end(YAMS.des(url.searchParams.get("code"), JSON.parse(corps || "[]")) ? "ok" : "inconnu")); return; }
  if (url.pathname === "/__test/ym_grille") { let corps = ""; req.on("data", c => corps += c); req.on("end", () => res.end(YAMS.grille(url.searchParams.get("code"), Number(url.searchParams.get("siege")), JSON.parse(corps || "[]")) ? "ok" : "refus")); return; }
  if (url.pathname === "/__test/ym_temps") { res.end(YAMS.avancer(url.searchParams.get("code"), Number(url.searchParams.get("ms") || 0)) ? "ok" : "inconnu"); return; }
  if (url.pathname === "/__test/ym_absents") { YAMS.absents(url.searchParams.get("code"), url.searchParams.get("pseudo")); res.end("ok"); return; }
  if (url.pathname === "/__test/ym_premier") { res.end(YAMS.premier(url.searchParams.get("code"), Number(url.searchParams.get("siege"))) ? "ok" : "inconnu"); return; }
  if (url.pathname === "/__test/sz_paquets") { let corps = ""; req.on("data", c => corps += c); req.on("end", () => res.end(SZPAKI.paquets(url.searchParams.get("code"), JSON.parse(corps || "[]")) ? "ok" : "refus")); return; }
  if (url.pathname === "/__test/sz_scores") { let corps = ""; req.on("data", c => corps += c); req.on("end", () => res.end(SZPAKI.scores(url.searchParams.get("code"), JSON.parse(corps || "[]")) ? "ok" : "refus")); return; }
  if (url.pathname === "/__test/sz_temps") { res.end(SZPAKI.avancer(url.searchParams.get("code"), Number(url.searchParams.get("ms") || 0)) ? "ok" : "inconnu"); return; }
  if (url.pathname === "/__test/sz_absents") { SZPAKI.absents(url.searchParams.get("code"), url.searchParams.get("pseudo")); res.end("ok"); return; }
  if (url.pathname === "/__test/sz_premier") { res.end(SZPAKI.premier(url.searchParams.get("code"), Number(url.searchParams.get("siege"))) ? "ok" : "inconnu"); return; }
  if (url.pathname === "/__test/sz_lire") { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(SZPAKI.lire(url.searchParams.get("code")))); return; }
  if (url.pathname === "/__test/ym_lire") { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(YAMS.lire(url.searchParams.get("code")))); return; }
  // Bataille : paquet de la prochaine partie (corps JSON : les cartes dans l'ordre où elles sont données), tas posés (corps JSON : { tas, pot, lice, tours }), heure limite avancée, joueurs absents, lecture de la table.
  if (url.pathname === "/__test/bt_paquet") { let corps = ""; req.on("data", c => corps += c); req.on("end", () => res.end(BATAILLE.paquet(url.searchParams.get("code"), JSON.parse(corps || "[]")) ? "ok" : "refus")); return; }
  if (url.pathname === "/__test/bt_poser") { let corps = ""; req.on("data", c => corps += c); req.on("end", () => res.end(BATAILLE.poser(url.searchParams.get("code"), JSON.parse(corps || "{}")) ? "ok" : "refus")); return; }
  if (url.pathname === "/__test/bt_temps") { res.end(BATAILLE.avancer(url.searchParams.get("code"), Number(url.searchParams.get("ms") || 0)) ? "ok" : "inconnu"); return; }
  if (url.pathname === "/__test/bt_absents") { BATAILLE.absents(url.searchParams.get("code"), url.searchParams.get("pseudo")); res.end("ok"); return; }
  // Poker : horloges avancées, paquet choisi (?p=0,1,2…, vide : au hasard), places dans l'ordre, joueurs absents, lecture (cartes comprises).
  if (url.pathname.startsWith("/__test/pk_")) { const code = url.searchParams.get("code"), q = url.pathname.slice(11); if (q === "temps") POKER.avancer(code, Number(url.searchParams.get("ms") || 0)); if (q === "paquet") POKER.paquet(url.searchParams.get("p") ? url.searchParams.get("p").split(",").map(Number) : null); if (q === "ordre") POKER.ordre(url.searchParams.get("oui") !== "0"); if (q === "absents") POKER.absents(code, url.searchParams.get("pseudo"));
    if (q === "lire") { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(POKER.lire(code))); } else res.end("ok"); return; }
  // Où ça ? : lieux servis dans l'ordre ou retirés, chrono avancé, joueurs absents, lecture (position comprise).
  if (url.pathname.startsWith("/__test/ou_")) { const code = url.searchParams.get("code"), q = url.pathname.slice(11), oui = url.searchParams.get("oui") !== "0"; if (q === "ordre") LIEUX.ordre(oui); if (q === "pays") LIEUX.pays(oui); if (q === "vide") LIEUX.vider(oui); if (q === "temps") LIEUX.avancer(code, Number(url.searchParams.get("ms") || 0)); if (q === "absents") LIEUX.absents(code, url.searchParams.get("pseudo"));
    if (q === "lire") { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(LIEUX.lire(code))); } else res.end("ok"); return; }
  // Quiz éclair : banque servie dans l'ordre ou retirée, chrono avancé, joueurs absents, lecture (réponses comprises).
  if (url.pathname.startsWith("/__test/qz_")) { const code = url.searchParams.get("code"), q = url.pathname.slice(11), oui = url.searchParams.get("oui") !== "0"; if (q === "ordre") QUIZ.ordre(oui); if (q === "vide") QUIZ.vider(oui); if (q === "temps") QUIZ.avancer(code, Number(url.searchParams.get("ms") || 0)); if (q === "absents") QUIZ.absents(code, url.searchParams.get("pseudo"));
    if (q === "lire") { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(QUIZ.lire(code))); } else res.end("ok"); return; }
  // Coup de crayon : dessiner dans l'ordre des sièges, chrono avancé, joueurs absents, copie du dessin en panne, lecture (mot compris).
  if (url.pathname.startsWith("/__test/cr_")) { const code = url.searchParams.get("code"), q = url.pathname.slice(11); if (q === "ordre") CRAYON.ordre(code); if (q === "temps") CRAYON.avancer(code, Number(url.searchParams.get("ms") || 0)); if (q === "absents") CRAYON.absents(code, url.searchParams.get("pseudo")); if (q === "panne") CRAYON.panne(url.searchParams.get("oui") !== "0");
    if (q === "lire") { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(CRAYON.lire(code))); } else res.end("ok"); return; }
  // Faux-semblant : rôles imposés (?roles=0012, dans l'ordre des sièges), chrono avancé, joueurs absents, banque vide, lecture (secrets compris).
  if (url.pathname === "/__test/fx_roles") { res.end(SEMBLANT.imposer(url.searchParams.get("code"), url.searchParams.get("roles").split("").map(Number)) ? "ok" : "inconnu"); return; }
  if (url.pathname === "/__test/fx_temps") { res.end(SEMBLANT.avancer(url.searchParams.get("code"), Number(url.searchParams.get("ms") || 0)) ? "ok" : "inconnu"); return; }
  if (url.pathname === "/__test/fx_absents") { SEMBLANT.absents(url.searchParams.get("code"), url.searchParams.get("pseudo")); res.end("ok"); return; }
  if (url.pathname === "/__test/fx_banque") { SEMBLANT.banque(url.searchParams.get("oui") !== "0"); res.end("ok"); return; }
  if (url.pathname === "/__test/fx_lire") { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(SEMBLANT.lire(url.searchParams.get("code")))); return; }
  if (url.pathname === "/__test/bt_lire") { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(BATAILLE.lire(url.searchParams.get("code")))); return; }
  if (url.pathname === "/__test/dm_poser") { res.end(DAMES.poser(url.searchParams.get("code"), url.searchParams.get("coups") || "") ? "ok" : "refus"); return; }
  if (url.pathname === "/__test/bn_flottes") { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(NAVALE.flottes(url.searchParams.get("code")))); return; }
  // Ultimo : état imposé (corps JSON fusionné dans la manche en cours), horloges avancées, joueurs absents.
  if (url.pathname === "/__test/cartes_etat") { let corps = ""; req.on("data", c => corps += c); req.on("end", () => res.end(CARTES.etat(url.searchParams.get("code"), JSON.parse(corps || "{}")) ? "ok" : "inconnu")); return; }
  if (url.pathname === "/__test/cartes_temps") { res.end(CARTES.avancer(url.searchParams.get("code"), Number(url.searchParams.get("ms") || 0)) ? "ok" : "inconnu"); return; }
  if (url.pathname === "/__test/cartes_absents") { CARTES.absents(url.searchParams.get("code")); res.end("ok"); return; }
  if (url.pathname === "/__test/interrupteurs") { interrupteurs = {}; url.searchParams.forEach((v, k) => { if (/^[a-z]+$/.test(k) && /^[a-z]+$/.test(v)) interrupteurs[k] = v; }); res.end("ok"); return; }
  if (url.pathname === "/__test/amis_absent") { const p = db.amis_profils.find(x => x.pseudo === url.searchParams.get("pseudo")); if (p) p.vu_le = new Date(maintenant().getTime() - Number(url.searchParams.get("ms") || 60000)).toISOString(); res.end(p ? "ok" : "inconnu"); return; }
  // Base d'avant les conversations ; messages vieillis de « ms » (débit, dates).
  if (url.pathname === "/__test/base_sans_conversations") { baseSansConversations = url.searchParams.get("oui") === "1"; res.end("ok"); return; }
  // Base d'avant sql/2026-12-23_discussion_en_partie.sql : la fonction m_de_partie n'existe pas (404, comme le vrai serveur).
  if (url.pathname === "/__test/base_sans_discussion") { baseSansDiscussion = url.searchParams.get("oui") === "1"; res.end("ok"); return; }
  if (url.pathname === "/__test/conv_vieillir") { CONV.vieillir(Number(url.searchParams.get("ms") || 0)); res.end("ok"); return; }
  // Notification : simule un envoi du matin à un joueur (événement « envoyee », comme n_resultat).
  if (url.pathname === "/__test/essai") { const e = (db.notif_essais || []).slice(-1)[0], v = url.searchParams.get("etat"); if (e) { if (v === "effacer") db.notif_essais = []; else e.resultat = v; if (v === "morte") db.notif_abonnements = db.notif_abonnements.filter(a => a.endpoint !== e.endpoint); } res.end("ok"); return; }
  if (url.pathname === "/__test/notif_envoyee") { const p = db.participants.find(x => x.id === url.searchParams.get("id")); if (p) db.evenements.push({ id: db.evenements.length + 1, participant_id: p.id, session_id: p.session_id, visite_id: null, grille: null, type: "notification", donnees: { action: "envoyee" }, created_at: maintenant().toISOString() }); res.end(p ? "ok" : "inconnu"); return; }
  if (url.pathname === "/__test/db") { res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(db)); return; }
  if (url.pathname.startsWith("/rest/v1/rpc/")) {
    let corps = ""; req.on("data", c => corps += c); req.on("end", () => {
      const nom = url.pathname.split("/").pop();
      if (nom === "m_de_partie" && baseSansDiscussion) { res.statusCode = 404; res.end(JSON.stringify({ message: "Could not find the function public.m_de_partie" })); return; }
      try { const r = F[nom](JSON.parse(corps || "{}")); res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(r === undefined ? null : r)); }
      catch (e) { res.statusCode = e.status || 400; res.end(JSON.stringify({ message: e.message })); }
    }); return;
  }
  let fichier = url.pathname === "/" ? "/index.html" : url.pathname;
  if (fichier === "/config.js") { res.setHeader("Content-Type", types[".js"]); res.end(`window.QUOTIDIEN_CONFIG={supabaseUrl:"http://localhost:${PORT}",supabaseKey:"test"${grilleServeur ? ",grilleServeur:true" : ""}${Object.keys(interrupteurs).map(k => `,${k}:${JSON.stringify(interrupteurs[k])}`).join("")}${interrupteurs.notification ? `,notificationCle:${JSON.stringify(CLE_NOTIF_TEST)}` : ""}};`); return; }
  const chemin = path.join(RACINE, path.normalize(fichier));
  if (!chemin.startsWith(RACINE) || !fs.existsSync(chemin)) { res.statusCode = 404; res.end("404"); return; }
  res.setHeader("Content-Type", types[path.extname(chemin)] || "application/octet-stream"); res.end(fs.readFileSync(chemin));
});
const PORT = Number(process.env.PORT || 8765);
require("./direct_base.js")(serveur);
serveur.listen(PORT, () => console.log("serveur de test sur http://localhost:" + PORT));
module.exports = { CODE };
