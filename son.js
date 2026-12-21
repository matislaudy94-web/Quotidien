// Son : musique d'ambiance et bruitages (depuis le 21/12/2026).
// - Deux musiques en boucle : « calme » (menus, grille, mini-jeux) et « express » (partie de Défi express).
//   Fichiers sons/ambiance.mp3 et sons/express.mp3, téléchargés seulement si la musique est activée, après le
//   premier toucher (les navigateurs interdisent tout son avant) ; « express » seulement à l'approche d'un Défi.
// - Bruitages fabriqués par le navigateur (aucun fichier) : tic-tac des dernières secondes, fin du temps,
//   bonne et mauvaise réponse, palier, décompte de départ.
// - Deux réglages gardés sur l'appareil (quotidien_son) : musique, bruitages. Rien n'est envoyé à la base.
// Tout passe par l'API Web Audio : sur iPhone, le son suit donc le bouton silencieux du téléphone.
// Aucune erreur ne remonte : sans son possible (vieux navigateur, fichier absent, hors ligne), le jeu continue.
(function () {
  "use strict";
  const CLE = "quotidien_son";
  // debut / fin : bornes de la boucle dans le fichier (secondes) ; fondu : durée du raccord entre la fin et le
  // début ; depart : point de la première lecture ; volume : niveau de la piste ; entree : durée d'apparition.
  const PISTES = {
    calme: { src: "sons/ambiance.mp3", debut: 3, fin: 44, fondu: 3, depart: 0, volume: 0.7, entree: 1.6 },
    // 20 mesures à 150 à la noire (32,004 s), calées sur les temps forts : la boucle ne casse pas le rythme.
    express: { src: "sons/express.mp3", debut: 0.6, fin: 32.604, fondu: 0.04, depart: 0.58, volume: 0.5, entree: 0.06 },
  };
  const VOLUME_BRUITAGES = 0.9;
  const ACCELERATION = 1.08; // musique express un peu plus rapide (et plus aiguë) dans les dernières secondes

  // ---------- Réglages ----------
  let memoire = null;
  function lireReglages() {
    let r = memoire;
    if (!r) { try { r = JSON.parse(localStorage.getItem(CLE)); } catch (e) { r = null; } }
    const economie = !!(navigator.connection && navigator.connection.saveData); // « économiseur de données » : pas de musique d'office
    return { musique: r && typeof r.musique === "boolean" ? r.musique : !economie, bruitages: r && typeof r.bruitages === "boolean" ? r.bruitages : true };
  }
  let reglages = lireReglages();
  function sauverReglages() { memoire = { musique: reglages.musique, bruitages: reglages.bruitages }; try { localStorage.setItem(CLE, JSON.stringify(memoire)); memoire = null; } catch (e) { /* gardé en mémoire */ } }

  // ---------- Contexte audio ----------
  const AC = window.AudioContext || window.webkitAudioContext;
  let ctx = null, busMusique = null, busBruitages = null;
  let mode = "calme", urgent = false;
  const pistes = {};
  Object.keys(PISTES).forEach(n => { pistes[n] = { tampon: null, chargement: null, echec: 0, source: null, gain: null, t0: 0, decalage: 0, position: null }; });
  const journal = []; // derniers bruitages demandés (lu par les tests automatiques)

  function creerContexte() {
    if (ctx || !AC) return;
    try {
      // « ambient » : le son se mélange à celui des autres applis (il ne coupe pas la musique du joueur) et respecte
      // le bouton silencieux de l'iPhone.
      try { if (navigator.audioSession) navigator.audioSession.type = "ambient"; } catch (e) {}
      ctx = new AC({ latencyHint: "interactive" });
      busMusique = ctx.createGain(); busMusique.connect(ctx.destination);
      busBruitages = ctx.createGain(); busBruitages.gain.value = VOLUME_BRUITAGES; busBruitages.connect(ctx.destination);
      ctx.addEventListener("statechange", () => { if (ctx.state === "running") appliquer(); });
    } catch (e) { ctx = null; }
  }
  // À appeler pendant un geste du joueur (toucher, clic, touche) : c'est la seule façon d'obtenir le droit de jouer du son.
  function debloquer() {
    if (!reglages.musique && !reglages.bruitages) return;
    creerContexte(); if (!ctx) return;
    if (ctx.state !== "running" && !document.hidden) { try { const p = ctx.resume(); if (p && p.then) p.then(appliquer, () => {}); } catch (e) {} }
    appliquer();
  }
  ["pointerup", "touchend", "click", "keydown"].forEach(t => document.addEventListener(t, debloquer, { capture: true, passive: true }));
  // Page en arrière-plan : tout se tait (le chrono du Défi, lui, continue : voir index.html).
  document.addEventListener("visibilitychange", () => {
    if (!ctx) return;
    try { if (document.hidden) ctx.suspend(); else if (reglages.musique || reglages.bruitages) { const p = ctx.resume(); if (p && p.then) p.then(appliquer, () => {}); } } catch (e) {}
  });

  // ---------- Musique ----------
  // Raccord de boucle fait une fois pour toutes dans le tampon : les dernières secondes de la boucle sont fondues
  // avec ce qui précède son début. À la fin, la lecture saute au début sans coupure ni trou (le format MP3 ajoute
  // quelques millisecondes de silence en tête de fichier : avec ce raccord, elles ne s'entendent pas).
  function raccorder(tampon, p) {
    const sr = tampon.sampleRate, a = Math.round(p.debut * sr), b = Math.min(Math.round(p.fin * sr), tampon.length);
    const n = Math.min(Math.round(p.fondu * sr), a, b - a);
    for (let c = 0; c < tampon.numberOfChannels; c++) {
      const d = tampon.getChannelData(c);
      for (let i = 0; i < n; i++) { const x = (i + 0.5) / n * Math.PI / 2; d[b - n + i] = d[b - n + i] * Math.cos(x) + d[a - n + i] * Math.sin(x); }
    }
    return { debut: a / sr, fin: b / sr };
  }
  function charger(nom) {
    const P = pistes[nom];
    if (P.tampon) return Promise.resolve(P.tampon);
    if (P.chargement) return P.chargement;
    if (!ctx || Date.now() - P.echec < 15000) return Promise.reject(new Error("indisponible"));
    P.chargement = fetch(PISTES[nom].src).then(r => { if (!r.ok) throw new Error("http " + r.status); return r.arrayBuffer(); })
      .then(octets => new Promise((ok, ko) => { const p = ctx.decodeAudioData(octets, ok, ko); if (p && p.catch) p.catch(ko); }))
      .then(tampon => { P.boucle = raccorder(tampon, PISTES[nom]); P.tampon = tampon; P.chargement = null; return tampon; })
      .catch(e => { P.chargement = null; P.echec = Date.now(); throw e; });
    return P.chargement;
  }
  function positionDe(nom) { // où en est la lecture dans le fichier (pour reprendre la musique calme là où elle s'était arrêtée)
    const P = pistes[nom]; if (!P.source) return P.position;
    let pos = P.decalage + (ctx.currentTime - P.t0);
    const a = P.boucle.debut, b = P.boucle.fin;
    if (pos >= b) pos = a + (pos - a) % (b - a);
    return pos;
  }
  function couper(nom, duree) {
    const P = pistes[nom]; if (!P.source) return;
    const t = ctx.currentTime, d = duree == null ? 0.35 : duree, g = P.gain.gain;
    P.position = nom === "calme" ? positionDe(nom) : null;
    try {
      if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(t); else { const v = g.value; g.cancelScheduledValues(t); g.setValueAtTime(v, t); }
      g.linearRampToValueAtTime(0, t + d); P.source.stop(t + d + 0.05);
    } catch (e) { try { P.source.stop(); } catch (e2) {} }
    P.source = null; P.gain = null;
  }
  function lancer(nom) {
    const P = pistes[nom], C = PISTES[nom]; if (P.source || !P.tampon) return;
    const t = ctx.currentTime, src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = P.tampon; src.loop = true; src.loopStart = P.boucle.debut; src.loopEnd = P.boucle.fin;
    src.playbackRate.value = nom === "express" && urgent ? ACCELERATION : 1;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(C.volume, t + C.entree);
    src.connect(g); g.connect(busMusique);
    const decalage = P.position != null && P.position < P.boucle.fin ? P.position : C.depart;
    src.start(t, decalage);
    P.source = src; P.gain = g; P.t0 = t; P.decalage = decalage;
  }
  // Met la musique en accord avec les réglages et l'écran : une seule piste à la fois.
  function appliquer() {
    if (!ctx) return;
    const voulue = reglages.musique ? mode : null;
    if (voulue && !pistes[voulue].tampon) charger(voulue).then(appliquer, () => {});
    // La piste « express » n'est pas encore arrivée : la musique calme continue en attendant.
    const jouee = !voulue ? null : pistes[voulue].tampon ? voulue : (voulue === "express" && pistes.calme.source ? "calme" : null);
    Object.keys(pistes).forEach(n => { if (n !== jouee) couper(n); });
    if (jouee && ctx.state === "running") lancer(jouee);
  }
  function ambiance(m) { mode = m === "express" ? "express" : m === "calme" ? "calme" : null; if (mode !== "express") urgent = false; appliquer(); }
  function preparer(nom) { if (ctx && reglages.musique && PISTES[nom]) charger(nom).catch(() => {}); }
  function urgence(oui) {
    oui = !!oui; if (oui === urgent) return; urgent = oui;
    const P = pistes.express; if (!ctx || !P.source) return;
    try { P.source.playbackRate.setTargetAtTime(urgent ? ACCELERATION : 1, ctx.currentTime, 0.25); } catch (e) {}
  }

  // ---------- Bruitages ----------
  // Une note : oscillateur avec une attaque franche et une extinction progressive.
  function note(type, freq, quand, duree, volume, versFreq) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, quand);
    if (versFreq) o.frequency.exponentialRampToValueAtTime(versFreq, quand + duree);
    g.gain.setValueAtTime(0.0001, quand); g.gain.exponentialRampToValueAtTime(volume, quand + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, quand + duree);
    o.connect(g); g.connect(busBruitages); o.start(quand); o.stop(quand + duree + 0.03);
  }
  // Un son grave et rêche (mauvaise réponse, fin du temps) : onde carrée adoucie par un filtre.
  function ronfle(freq, quand, duree, volume, versFreq) {
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = "sawtooth"; o2.type = "square"; o.frequency.setValueAtTime(freq, quand); o2.frequency.setValueAtTime(freq * 0.943, quand);
    if (versFreq) { o.frequency.exponentialRampToValueAtTime(versFreq, quand + duree); o2.frequency.exponentialRampToValueAtTime(versFreq * 0.943, quand + duree); }
    f.type = "lowpass"; f.frequency.value = 1100;
    g.gain.setValueAtTime(0.0001, quand); g.gain.exponentialRampToValueAtTime(volume, quand + 0.012); g.gain.setValueAtTime(volume, quand + duree * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, quand + duree);
    o.connect(f); o2.connect(f); f.connect(g); g.connect(busBruitages); o.start(quand); o2.start(quand); o.stop(quand + duree + 0.03); o2.stop(quand + duree + 0.03);
  }
  const tac = (quand, aigu, volume) => { note("sine", aigu ? 1250 : 940, quand, 0.07, volume); note("triangle", aigu ? 2500 : 1880, quand, 0.025, volume * 0.5); };
  const BRUITAGES = {
    // Tic-tac des dernières secondes ; n = secondes restantes. Plus il reste peu de temps, plus ça bat vite et fort.
    tic(t, n) {
      if (n <= 1) [0, 0.25, 0.5, 0.75].forEach((d, i) => tac(t + d, true, i % 2 ? 0.3 : 0.4));
      else if (n <= 3) { tac(t, true, 0.38); tac(t + 0.5, true, 0.27); }
      else if (n <= 5) { tac(t, n % 2 === 0, 0.32); tac(t + 0.5, n % 2 !== 0, 0.15); }
      else tac(t, n % 2 === 0, 0.26);
    },
    fin(t) { ronfle(196, t, 0.28, 0.17); ronfle(147, t + 0.3, 0.6, 0.19, 98); },
    bon(t) { note("triangle", 659, t, 0.16, 0.2); note("triangle", 988, t + 0.08, 0.26, 0.22); },
    faux(t) { ronfle(185, t, 0.2, 0.13, 140); },
    palier(t) { [523, 659, 784, 1047].forEach((f, i) => note("triangle", f, t + i * 0.07, i === 3 ? 0.4 : 0.16, 0.2)); },
    victoire(t) { [523, 659, 784, 1047, 1319].forEach((f, i) => note("triangle", f, t + i * 0.1, i === 4 ? 0.7 : 0.2, 0.2)); note("sine", 2637, t + 0.4, 0.6, 0.06); },
    defaite(t) { [392, 330, 262].forEach((f, i) => note("triangle", f, t + i * 0.22, i === 2 ? 0.6 : 0.26, 0.2)); },
    compte(t) { note("sine", 660, t, 0.14, 0.26); },   // 5, 4, 3, 2, 1
    depart(t) { note("sine", 1320, t, 0.4, 0.28); },   // partez !
    stop(t) { [0, 0.13, 0.26].forEach(d => note("square", 1568, t + d, 0.09, 0.12)); }, // petit bac : quelqu'un a dit STOP
  };
  function jouer(nom, valeur) {
    journal.push({ nom, valeur: valeur == null ? null : valeur, joue: false }); if (journal.length > 60) journal.shift();
    if (!reglages.bruitages || !BRUITAGES[nom] || !ctx || ctx.state !== "running" || document.hidden) return;
    try { BRUITAGES[nom](ctx.currentTime + 0.01, valeur); journal[journal.length - 1].joue = true; } catch (e) {}
  }

  function regler(nom, valeur) {
    if (nom !== "musique" && nom !== "bruitages") return;
    reglages[nom] = !!valeur; sauverReglages();
    if (reglages[nom]) debloquer(); else appliquer();
  }

  window.QuotidienSon = {
    reglages: () => ({ musique: reglages.musique, bruitages: reglages.bruitages }),
    regler, ambiance, preparer, urgence, jouer, debloquer,
    // Lecture pour les tests automatiques.
    etat: () => ({ contexte: ctx ? ctx.state : null, mode, urgent, musique: Object.keys(pistes).find(n => pistes[n].source) || null,
      chargees: Object.keys(pistes).filter(n => pistes[n].tampon), vitesse: pistes.express.source ? pistes.express.source.playbackRate.value : null, bruitages: journal.slice() }),
  };
})();
