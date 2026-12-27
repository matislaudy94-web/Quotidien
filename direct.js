// Le direct : prévient l'autre téléphone dès qu'un coup est joué, au lieu d'attendre qu'il redemande l'état de la partie.
// Passe par Supabase Realtime (un WebSocket vers la même adresse que la base), sans dépendance. Le message ne contient
// RIEN de la partie, seulement « ça a bougé » : chaque téléphone redemande ensuite l'état au serveur, qui reste seul juge.
// Sans direct (réseau qui le bloque, panne), rien ne casse : les écrans continuent d'interroger le serveur, un peu plus souvent.
// Ouvert seulement pendant qu'une partie entre amis est affichée.
// Une exception, le « trait » de Coup de crayon : le dessin lui-même voyage par ici, deux fois par seconde au plus (jamais le
// mot). Le serveur en garde une copie, qui comble ce qui se perd (voir crayon.js).
(function () {
  const cfg = window.QUOTIDIEN_CONFIG || {};
  const BATTEMENT_MS = 20000, ATTENTES = [1000, 2000, 5000, 15000, 30000];
  let ws = null, pret = false, sujet = null, recevoir = null, recevoirTrait = null, essais = 0, retour = null, battement = null, ref = 0, repondu = true, recus = 0, envoyes = 0;

  const adresse = () => String(cfg.supabaseUrl || "").replace(/^http/, "ws") + "/realtime/v1/websocket?apikey=" + encodeURIComponent(cfg.supabaseKey || "") + "&vsn=1.0.0";
  const possible = () => cfg.direct !== "aucun" && !!cfg.supabaseUrl && typeof WebSocket !== "undefined";
  function dire(topic, event, payload) {
    if (!ws || ws.readyState !== 1) return false;
    try { ref++; ws.send(JSON.stringify({ topic, event, payload, ref: String(ref), join_ref: "1" })); return true; } catch (e) { return false; }
  }
  function fermer() {
    clearTimeout(retour); clearInterval(battement); retour = battement = null; pret = false;
    const w = ws; ws = null; if (w) { w.onopen = w.onmessage = w.onclose = w.onerror = null; try { w.close(); } catch (e) {} }
  }
  function plusTard() { const d = ATTENTES[Math.min(essais++, ATTENTES.length - 1)]; clearTimeout(retour); retour = setTimeout(ouvrir, d); }
  function ouvrir() {
    if (!sujet || ws || !possible()) return;
    if (document.hidden || navigator.onLine === false) return;   // reprise au retour (voir plus bas)
    let w; try { w = ws = new WebSocket(adresse()); } catch (e) { ws = null; return plusTard(); }
    const mien = sujet;
    w.onopen = () => {
      repondu = true;
      dire(mien, "phx_join", { config: { broadcast: { ack: false, self: false }, presence: { enabled: false }, private: false } });
      battement = setInterval(() => { if (!repondu) { fermer(); return plusTard(); } repondu = false; dire("phoenix", "heartbeat", {}); }, BATTEMENT_MS);
    };
    w.onmessage = (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.topic === "phoenix") { repondu = true; return; }
      if (m.topic !== mien) return;
      if (m.event === "phx_reply" && m.payload && m.payload.status === "ok") { if (!pret) { pret = true; essais = 0; signaler("bouge"); } return; }   // reconnecté : on a pu manquer un coup
      if (m.event === "phx_reply" || m.event === "phx_error" || m.event === "phx_close") { fermer(); return plusTard(); }
      if (m.event === "broadcast" && m.payload && m.payload.event === "trait") { if (recevoirTrait) { try { recevoirTrait(m.payload.payload); } catch (e) {} } return; }
      if (m.event === "broadcast" && m.payload) { recus++; signaler(m.payload.event === "message" ? "message" : "bouge"); }
    };
    w.onclose = w.onerror = () => { if (ws !== w) return; fermer(); plusTard(); };
  }
  function signaler(quoi) { if (recevoir && !document.hidden) { try { recevoir(quoi); } catch (e) {} } }

  // nom : la partie affichée (« puissance:ABCDE ») ; f(quoi) : ce qu'il faut faire quand l'autre a bougé. null : on n'écoute plus rien.
  function suivre(nom, f) {
    recevoir = f || null; const s = nom ? "realtime:quotidien:" + nom : null;
    if (s === sujet) return; fermer(); sujet = s; essais = 0; if (sujet) ouvrir();
  }
  function prevenir(quoi) { if (pret && dire(sujet, "broadcast", { type: "broadcast", event: quoi || "bouge", payload: {} })) envoyes++; }

  const envoyerTrait = (d) => pret && dire(sujet, "broadcast", { type: "broadcast", event: "trait", payload: d });

  const reveil = () => { if (sujet && !ws && !document.hidden) { clearTimeout(retour); essais = 0; ouvrir(); } };
  document.addEventListener("visibilitychange", reveil); window.addEventListener("online", reveil);
  window.addEventListener("offline", () => { if (ws) fermer(); });

  // Toute action de jeu acceptée par le serveur prévient l'autre téléphone ; les simples lectures, non.
  const API = window.QuotidienAPI, brut = API && API.rpc; let apresAction = null;
  const JEU = /^(p4|bn|dm|ec|pc|ym|sz|bt|fx|cr|pk|c|dc|b|rv)_/, MUET = /_(etat|progres|messages|tchat|lire|creer|signaler|discussion|tracer|dessin)$/;
  if (brut) API.rpc = async (nom, params) => {
    const r = await brut(nom, params);
    if (r && sujet && (nom === "m_dire" || (JEU.test(nom) && !MUET.test(nom)))) { prevenir(nom === "m_dire" ? "message" : "bouge"); if (apresAction) setTimeout(() => { if (apresAction) apresAction(); }, 0); }
    return r;
  };
  window.QuotidienDirect = { suivre, prevenir, connecte: () => pret, quandAction: (f) => { apresAction = f; }, envoyerTrait, quandTrait: (f) => { recevoirTrait = f; }, etat: () => ({ sujet, pret, recus, envoyes }) };
})();
