// Où ça ? : ce que l'accueil et l'écran du jeu ont besoin de savoir avant même de l'ouvrir. Réglages possibles, équipes,
// bilan de fin de partie, et mémoire locale. Aucun lieu ici : ils viennent du serveur, un par un (sql/2026-12-28_ou_ca.sql),
// et leur position seulement une fois le temps fini. La carte elle-même est dans planisphere.js.
(function (G) {
  "use strict";
  const MIN = 2, MAX = 12, LIEUX = [5, 10, 15];
  const CARTES = [{ id: "monde", nom: "Monde", ico: "🌍", sur: "la carte du monde" }, { id: "europe", nom: "Europe", ico: "🏰", sur: "la carte d'Europe" }, { id: "france", nom: "France", ico: "🥖", sur: "la carte de France" }];
  const NIVEAUX = [{ id: "facile", nom: "Facile" }, { id: "moyen", nom: "Moyen" }, { id: "difficile", nom: "Difficile" }];
  const EQUIPES = [{ nom: "Citrons", ico: "🍋" }, { nom: "Fraises", ico: "🍓" }, { nom: "Kiwis", ico: "🥝" }, { nom: "Myrtilles", ico: "🫐" }];
  // Une couleur d'épingle par camp : la mienne est toujours jaune.
  const MOI = "#ffd23f", COULEURS = ["#ff7d7d", "#7db4ff", "#c79bff", "#ffa552", "#5fd3bc", "#ff9ed2", "#b0793f", "#8fa3b8", "#4f6df5", "#e5484d", "#2f9e6e", "#7a5cc9"];
  const carte = (id) => CARTES.find(x => x.id === id) || CARTES[0], niveau = (id) => NIVEAUX.find(x => x.id === id) || NIVEAUX[0];
  // Le plus de points possible : 100 par lieu, le double au dernier. Seule la distance compte (calculée par le serveur, _ou_points).
  const maximum = (lieux) => (lieux + 1) * 100;
  // « 87,4 » et « 1 240 km ». Sous 10 km, une décimale ; un nombre qui tombe rond n'en a pas.
  const nombre = (n, d) => { const [a, b] = (Math.round(Number(n) * 10 ** (d || 0)) / 10 ** (d || 0)).toString().split("."); return a.replace(/\B(?=(\d{3})+(?!\d))/g, "\u202f") + (b ? "," + b : ""); };
  const points = (n) => `${nombre(n, 1)} point${Number(n) >= 2 ? "s" : ""}`;
  const km = (n) => n == null ? "" : `${nombre(n, n < 10 ? 1 : 0)} km`;

  // La roulette : des noms qui défilent avant chaque lieu, villes et pays mélangés. Rien que du décor : celui sur lequel elle
  // s'arrête vient du serveur, et aucun de ces noms ne dit s'il est dans le jeu.
  const L = (t) => t.split(","), PAYS = L("Japon,Brésil,Canada,Mexique,Inde,Égypte,Australie,Maroc,Argentine,Chine,Kenya,Pérou,Thaïlande,Norvège,Cuba,Vietnam,Chili,Sénégal,Islande,Madagascar,Indonésie,Nouvelle-Zélande,Turquie,Mongolie,Colombie,Tanzanie,Philippines,Népal,Jordanie,Finlande");
  const LEURRES = {
    monde: PAYS.concat(L("New York,Tokyo,Rio de Janeiro,Le Caire,Sydney,Bangkok,Marrakech,Pékin,Séoul,Lima,Québec,Honolulu,Mumbai,Nairobi,Dubaï,Las Vegas,Shanghai,Bali,La Havane,Dakar,Miami,Santiago,Istanbul,Singapour,Vancouver,Katmandou,Tombouctou,Papeete,San Francisco,Hanoï")),
    europe: L("Italie,Espagne,Portugal,Grèce,Suède,Norvège,Islande,Pologne,Irlande,Croatie,Finlande,Autriche,Belgique,Hongrie,Roumanie,Suisse,Danemark,Écosse,Malte,Slovénie,Rome,Madrid,Lisbonne,Berlin,Londres,Vienne,Athènes,Prague,Budapest,Dublin,Oslo,Venise,Séville,Naples,Porto,Cracovie,Amsterdam,Bruxelles,Copenhague,Helsinki,Barcelone,Munich,Milan,Zurich,Édimbourg,Reykjavik,Bucarest,Sofia,Riga,Tallinn"),
    france: L("Paris,Lyon,Marseille,Bordeaux,Lille,Nantes,Strasbourg,Nice,Toulouse,Brest,Rennes,Grenoble,Dijon,Biarritz,Annecy,La Rochelle,Avignon,Reims,Metz,Limoges,Tours,Colmar,Calais,Saint-Malo,Ajaccio,Perpignan,Le Mans,Rouen,Amiens,Chamonix,Lourdes,Cannes,Nîmes,Deauville,Poitiers,Troyes,Vannes,Orléans,Pau,Besançon,Bayonne,Quimper,Arles,Béziers,Lorient,Angers,Caen,Chartres,Mulhouse,Nancy"),
  };
  // Les noms d'un tour de roulette, le vrai lieu en dernier (et nulle part ailleurs).
  function tirage(carte, nom, n) { let l = []; while (l.length < n) { const t = LEURRES[carte].filter(x => x !== nom).map(x => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]); if (t[0] === l[l.length - 1]) t.push(t.shift()); l = l.concat(t); } return l.slice(0, n).concat(nom); }

  // ---------- Bilan d'une partie ----------
  // histo : une ligne par lieu joué { m, n: nom, o: pays ou région, km (null : pas de réponse), p: points, ms }.
  function bilan(histo, lieux) {
    const l = (histo || []).filter(x => x.km != null), t = [...l].sort((a, b) => a.km - b.km), ms = l.reduce((s, x) => s + (x.ms | 0), 0);
    const b = { nb: (histo || []).length, places: l.length, pres: t[0] || null, loin: t[t.length - 1] || null, vite: l.length ? ms / l.length : null, profil: null };
    // Le dernier lieu compte double : on le ramène à 100 pour la moyenne.
    if (b.nb >= 5) { const m = (histo || []).reduce((s, x) => s + Number(x.p) / (x.m === lieux ? 2 : 1), 0) / b.nb;
      b.profil = m >= 85 ? { ico: "🛰️", nom: "GPS vivant", texte: "On pourrait te lâcher n'importe où." }
        : m >= 65 ? { ico: "🧭", nom: "Bonne boussole", texte: "Tu sais où tu vas, à quelques détours près." }
        : m >= 45 ? { ico: "🧳", nom: "Voyageur", texte: "Les grandes lignes y sont, les détails viendront." }
        : m >= 25 ? { ico: "🗺️", nom: "Explorateur", texte: "Tu tentes, et parfois ça passe." }
        : { ico: "🐧", nom: "Un peu à l'ouest", texte: "Ou au nord. Ou au sud." }; }
    return b;
  }
  // Les distinctions d'une partie à plusieurs : une par titre, jamais à égalité, jamais sans raison.
  function distinctions(camps, lieux) {
    const l = camps.map(c => ({ camp: c.camp, b: bilan(c.histo, lieux) })).filter(x => x.b.places), r = [];
    const seul = (f, titre, ico, dire) => { const t = l.map(x => ({ x, v: f(x.b) })).filter(y => y.v != null).sort((a, b) => a.v - b.v); if (t.length > 1 && t[0].v < t[1].v) r.push({ camp: t[0].x.camp, titre, ico, detail: dire(t[0].x.b) }); };
    seul(b => b.pres.km, "Dans le mille", "🎯", b => `à ${km(b.pres.km)} : ${b.pres.n}`);
    seul(b => -b.loin.km, "Le grand voyageur", "✈️", b => `à ${km(b.loin.km)} : ${b.loin.n}`);
    seul(b => b.places === b.nb && b.nb >= 3 ? b.vite : null, "Sans hésiter", "⚡", b => `${nombre(b.vite / 1000, 1)} s par lieu`);
    return r;
  }

  // ---------- Mémoire locale : salons, partie seul en cours, réglages et records de cet appareil ----------
  const cleMem = (profil) => "quotidien_lieux_" + profil, code = (x) => x && typeof x.code === "string", dans = (l, v, d) => l.includes(v) ? v : d;
  const cleRecord = (r) => [r.carte, r.niveau, r.lieux].join("-"), CLES = CARTES.flatMap(c => NIVEAUX.flatMap(n => LIEUX.map(l => cleRecord({ carte: c.id, niveau: n.id, lieux: l }))));
  function memoire(profil) {
    let e = null; try { e = JSON.parse(localStorage.getItem(cleMem(profil))); } catch (x) {}
    e = e && typeof e === "object" ? e : {}; const s = e.seul || {}, records = {};
    CLES.forEach(k => { const v = e.records && e.records[k]; if (typeof v === "number" && v > 0 && v <= maximum(Number(k.split("-")[2]))) records[k] = v; });
    return { salons: Array.isArray(e.salons) ? e.salons.filter(code) : [], solo: code(e.solo) ? e.solo : null, parties: Number.isInteger(e.parties) ? e.parties : 0, records,
      seul: { carte: dans(CARTES.map(x => x.id), s.carte, "monde"), niveau: dans(NIVEAUX.map(x => x.id), s.niveau, "facile"), lieux: dans(LIEUX, s.lieux, LIEUX[0]), calme: !!s.calme } };
  }
  const ecrire = (profil, f) => { const e = memoire(profil); f(e); try { localStorage.setItem(cleMem(profil), JSON.stringify(e)); } catch (x) {} return e; };
  const memoriserSalon = (profil, s) => ecrire(profil, e => { e.salons = [{ code: s.code, titre: s.titre || s.code }].concat(e.salons.filter(x => x.code !== s.code)).slice(0, 8); });
  const memoriserSolo = (profil, s) => ecrire(profil, e => { e.solo = s; });
  const oublierSalon = (profil, c) => ecrire(profil, e => { e.salons = e.salons.filter(x => x.code !== c); if (e.solo && e.solo.code === c) e.solo = null; });
  const reglerSeul = (profil, r) => ecrire(profil, e => { Object.assign(e.seul, r); });
  // Fin d'une partie seul : vrai si le record de ces réglages est battu.
  function noterSolo(profil, cle, pts) { let neuf = false; ecrire(profil, e => { e.parties++; if (pts > (e.records[cle] || 0)) { neuf = !!e.records[cle]; e.records[cle] = Number(pts); } }); return neuf; }
  // Le meilleur record, en part du maximum : pour l'accueil. { cle, points, sur } ou null.
  const meilleur = (e) => Object.entries(e.records).map(([k, v]) => ({ cle: k, points: v, sur: maximum(Number(k.split("-")[2])) })).sort((a, b) => b.points / b.sur - a.points / a.sur)[0] || null;

  G.QuotidienLieux = { MIN, MAX, LIEUX, CARTES, NIVEAUX, EQUIPES, MOI, COULEURS, carte, niveau, maximum, nombre, points, km, bilan, distinctions, memoire, memoriserSalon, memoriserSolo, oublierSalon, reglerSeul, cleRecord, noterSolo, meilleur, tirage };
})(typeof window !== "undefined" ? window : globalThis);
