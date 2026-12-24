// Appels du démarrage lancés dès l'ouverture de la page (mesuré le 21/12/2026 : avant, la page téléchargeait d'abord
// tous ses fichiers, environ 570 Ko, puis appelait la base deux fois de suite ; les deux attentes s'additionnaient).
// Ce fichier est chargé juste après config.js et api.js, avant les gros fichiers : q_identifier et q_grille partent
// ensemble pendant que le reste se télécharge. index.html (_demarrer) reprend ces réponses au lieu de refaire les appels,
// seulement si l'identifiant est le même ; sinon, et dans tous les autres cas (démo, première visite sans identifiant,
// visiteur du Défi ou du petit bac, lien inconnu), il fait ses appels comme avant.
// Les deux fonctions appelées n'écrivent rien dans la base (la visite, elle, reste envoyée par index.html).
(function () {
  try {
    const api = window.QuotidienAPI, cfg = window.QUOTIDIEN_CONFIG;
    if (!api || !cfg) return;
    const q = new URLSearchParams(location.search);
    if (q.get("demo") === "1") return;
    // Même lecture que index.html : lien personnel ?p=… nettoyé, sinon l'identifiant gardé par ce navigateur.
    // Un compte connecté (compte.js) l'emporte sur l'adresse.
    let pid = (window.QuotidienCompte && window.QuotidienCompte.pid()) || (q.get("p") || "").toUpperCase().replace(/[^A-Z0-9]/g, "") || null;
    if (!pid) { try { pid = JSON.parse(localStorage.getItem("quotidien_pid")); } catch (e) { pid = null; } }
    if (typeof pid !== "string" || !pid) return;
    // Une erreur n'est pas traitée ici : index.html la reçoit en attendant la promesse, comme pour un appel normal.
    const appel = (nom, corps) => { const p = api.rpc(nom, corps); p.catch(() => {}); return p; };
    window.QuotidienDemarrage = {
      pid,
      identifier: appel("q_identifier", { p_id: pid }),
      grille: cfg.grilleServeur ? appel("q_grille", { p_id: pid }) : null,
    };
  } catch (e) { /* en cas de souci, index.html fait ses appels lui-même */ }
})();
