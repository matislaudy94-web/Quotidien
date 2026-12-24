// Compte : un nom d'utilisateur et un mot de passe pour retrouver son profil sur n'importe quel téléphone
// (base : sql/2026-12-25_comptes.sql). Le jeu continue d'écrire dans le navigateur, comme avant : ce fichier envoie une copie
// au serveur (quelques secondes après un changement, et quand la page se cache) et la reprend à l'ouverture.
// Deux téléphones en même temps : rien n'est écrasé, les deux versions sont réunies (voir « fusion »).
// Sans compte, ce fichier ne fait rien et n'appelle personne. Chargé avant demarrage.js.
(function () {
  "use strict";
  const API = window.QuotidienAPI, CLE = "quotidien_compte", BASE = "quotidien_compte_base", AVANT = "quotidien_compte_avant";
  // Ce qui reste propre à l'appareil : jamais envoyé, jamais remplacé.
  const LOCALES = /^quotidien_(compte|compte_.*|file|appareil|pid|notif_.*|son|essai|essai_notif|defi_encours|demo_.*|.*_demo)$/;
  const lireCle = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const ecrireCle = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
  const oter = (k) => { try { localStorage.removeItem(k); } catch (e) {} };
  const demo = new URLSearchParams(location.search).get("demo") === "1";
  let compte = demo ? null : lireCle(CLE), envoi = null, derniere = null, probleme = null;
  if (compte && (typeof compte.jeton !== "string" || typeof compte.joueur !== "string")) compte = null;

  function cles() { const l = []; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith("quotidien_") && !LOCALES.test(k)) l.push(k); } } catch (e) {} return l.sort(); }
  function ramasser() { const d = {}; cles().forEach(k => { const v = lireCle(k); if (v !== null) d[k] = v; }); return d; }
  function poser(d) { cles().forEach(k => { if (!(k in d)) oter(k); }); Object.keys(d).forEach(k => { if (k.startsWith("quotidien_") && !LOCALES.test(k)) ecrireCle(k, d[k]); }); }
  // Même contenu, quel que soit l'ordre des clés (la base ne garde pas l'ordre).
  const texte = (v) => JSON.stringify(v, (k, x) => x && typeof x === "object" && !Array.isArray(x) ? Object.keys(x).sort().reduce((o, c) => { o[c] = x[c]; return o; }, {}) : x);

  // Réunit la version d'ici et celle du serveur, à partir de la dernière version commune : ce qui n'a changé que d'un côté
  // est repris ; changé des deux côtés, le plus grand nombre gagne et les listes sont réunies (une grille terminée sur
  // chaque téléphone compte donc deux grilles, un record garde le meilleur).
  const objet = (v) => v && typeof v === "object" && !Array.isArray(v);
  const marque = (x) => objet(x) && (x.grille || x.code || x.id) ? [x.grille || x.code || x.id, x.mode || ""].join("|") : texte(x);
  function reunir(base, ici, la, cle) {
    if (texte(ici) === texte(la) || texte(la) === texte(base)) return ici;
    if (texte(ici) === texte(base)) return la;
    if (ici === undefined || la === undefined) return ici === undefined ? la : ici;
    // Une partie en cours ne se mélange pas : la partie terminée gagne, sinon celle de ce téléphone.
    if (/^quotidien_(etat|entr|encours)_/.test(cle || "") && !/^quotidien_entr_meta_/.test(cle)) return objet(la) && la.fin && !(objet(ici) && ici.fin) ? la : ici;
    if (typeof ici === "number" && typeof la === "number") return Math.max(ici, la);
    if (Array.isArray(ici) && Array.isArray(la)) { const vus = new Set(la.map(marque)); return la.concat(ici.filter(x => !vus.has(marque(x)))); }
    if (objet(ici) && objet(la)) return fusion(objet(base) ? base : {}, ici, la);
    return ici;
  }
  function fusion(base, ici, la) { const r = {}; new Set([...Object.keys(la), ...Object.keys(ici)]).forEach(k => { const v = reunir(base[k], ici[k], la[k], k); if (v !== undefined) r[k] = v; }); return r; }

  const garder = () => { if (compte) ecrireCle(CLE, compte); };
  const aJour = (donnees, rev) => { derniere = texte(donnees); ecrireCle(BASE, donnees); compte.rev = rev; compte.vu = Date.now(); probleme = null; garder(); };
  const perdue = () => { probleme = "session"; compte.expire = true; garder(); };
  const pidLocal = () => { const p = lireCle("quotidien_pid"); return typeof p === "string" ? p : null; };

  // Envoie ce qui a changé. Un seul envoi à la fois ; rend vrai si le serveur a la dernière version.
  function sauver() {
    if (!compte || compte.expire) return Promise.resolve(false);
    if (envoi) return envoi;
    const jeton = compte.jeton, tenir = () => compte && compte.jeton === jeton;
    envoi = (async () => {
      for (let essai = 0; essai < 4; essai++) {
        const d = ramasser(); if (texte(d) === derniere) return true;
        let r; try { r = await API.rpc("cp_sauver", { p_jeton: jeton, p_rev: compte.rev, p_donnees: d, p_participant: pidLocal() }); } catch (e) { if (tenir()) probleme = "reseau"; return false; }
        if (!tenir()) return false;
        if (r && r.ok) { aJour(d, r.rev); continue; }   // repasse : un changement a pu arriver pendant l'envoi
        if (r && r.raison === "conflit") { const n = fusion(lireCle(BASE) || {}, ramasser(), r.donnees || {}); poser(n); aJour(r.donnees || {}, r.rev); continue; }
        if (r && r.raison === "session") perdue(); else probleme = (r && r.raison) || "reseau";
        return false;
      }
      return texte(ramasser()) === derniere;
    })().finally(() => { envoi = null; });
    return envoi;
  }

  // À l'ouverture : reprend la version du serveur si elle est plus récente. index.html attend au plus 2,5 s.
  let pret = Promise.resolve();
  if (compte && !compte.expire) {
    derniere = texte(lireCle(BASE) || {});
    // Le compte décide du profil, même si l'adresse porte un ancien lien personnel.
    try { if (localStorage.getItem("quotidien_appareil") !== compte.joueur) localStorage.setItem("quotidien_appareil", compte.joueur); } catch (e) {}
    if (compte.participant) ecrireCle("quotidien_pid", compte.participant);
    const jeton = compte.jeton, lecture = API.rpc("cp_lire", { p_jeton: jeton, p_rev: compte.rev }).then(r => {
      if (!compte || compte.jeton !== jeton || envoi) return;
      if (r && r.ok) { if (r.participant && !compte.participant) compte.participant = r.participant; if (r.donnees) { const n = fusion(lireCle(BASE) || {}, ramasser(), r.donnees); poser(n); aJour(r.donnees, r.rev); } else { compte.vu = Date.now(); garder(); } }
      else if (r && r.raison === "session") perdue();
    }).catch(() => { probleme = "reseau"; });
    pret = Promise.race([lecture, new Promise(ok => setTimeout(ok, 2500))]);
  }
  setInterval(() => { if (compte && !document.hidden) sauver(); }, 8000);
  document.addEventListener("visibilitychange", () => { if (compte && document.hidden) sauver(); });
  window.addEventListener("pagehide", () => { if (compte) sauver(); });

  // Le compte s'ouvre sur ce téléphone. Le profil d'avant est mis de côté : il revient à la déconnexion.
  function ouvrir(r) {
    const d = r.donnees || {};
    if (!compte) ecrireCle(AVANT, { joueur: lireCle("quotidien_appareil") || localStorage.getItem("quotidien_appareil"), pid: pidLocal(), donnees: ramasser() });
    compte = { nom: r.nom, jeton: r.jeton, joueur: r.joueur, participant: r.participant || null, rev: r.rev };
    poser(d); aJour(d, r.rev);
    localStorage.setItem("quotidien_appareil", r.joueur); oter("quotidien_file"); oter("quotidien_defi_encours");
    if (r.participant) ecrireCle("quotidien_pid", r.participant); else oter("quotidien_pid");
  }
  const appel = async (nom, p) => { try { return (await API.rpc(nom, p)) || { ok: false, raison: "reseau" }; } catch (e) { return { ok: false, raison: "reseau" }; } };

  window.QuotidienCompte = {
    get pret() { return pret; },
    etat: () => compte ? { nom: compte.nom, participant: compte.participant, expire: !!compte.expire, vu: compte.vu || null, probleme, enAttente: texte(ramasser()) !== derniere } : null,
    pid: () => compte && !compte.expire ? compte.participant : null,
    sauver,
    async creer(nom, mdp) {
      const d = ramasser(), joueur = localStorage.getItem("quotidien_appareil"), participant = pidLocal();
      const r = await appel("cp_creer", { p_nom: nom, p_mdp: mdp, p_joueur: joueur, p_participant: participant, p_donnees: d });
      if (r.ok) { compte = { nom: r.nom, jeton: r.jeton, joueur, participant, rev: r.rev }; aJour(d, r.rev); }
      return r;
    },
    async connecter(nom, mdp) { const r = await appel("cp_connecter", { p_nom: nom, p_mdp: mdp }); if (r.ok) ouvrir(r); return r; },
    async secours(nom, code, mdp) { const r = await appel("cp_secours", { p_nom: nom, p_code: code, p_mdp: mdp }); if (r.ok) ouvrir(r); return r; },
    // Rend faux si la dernière version n'a pas pu être envoyée (sauf « forcer ») : rien n'est alors effacé.
    async deconnecter(forcer) {
      if (!forcer && !(await sauver())) return false;
      const jeton = compte.jeton, a = lireCle(AVANT); compte = null; derniere = null;
      [CLE, BASE, AVANT, "quotidien_pid", "quotidien_appareil", "quotidien_file", "quotidien_defi_encours"].forEach(oter);
      poser((a && a.donnees) || {}); if (a && a.joueur) localStorage.setItem("quotidien_appareil", a.joueur); if (a && a.pid) ecrireCle("quotidien_pid", a.pid);
      await appel("cp_deconnecter", { p_jeton: jeton }); return true;
    },
    // Efface le compte du serveur ; le profil reste sur ce téléphone, comme avant d'avoir un compte.
    async supprimer(mdp) { const r = await appel("cp_supprimer", { p_jeton: compte.jeton, p_mdp: mdp }); if (r.ok) { compte = null; derniere = null; [CLE, BASE, AVANT].forEach(oter); } return r; },
    _fusion: fusion,
  };
})();
