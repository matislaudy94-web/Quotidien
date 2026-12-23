// Mini-jeu « Le mot mystère » : moteur (mot du jour, mots libres, jugement d'une proposition, série, trophées).
// Un mot de 5 à 7 lettres à deviner en 6 essais ; après chaque essai, chaque lettre est marquée : bien placée (« b »),
// dans le mot mais ailleurs (« m ») ou absente (« a »). Aucune XP, aucun lien avec la grille du jour.
// La banque (mystere.json → mystere_banque.js) est éditoriale et vérifiée par verifier_mystere.py ; le dictionnaire des
// propositions acceptées (mystere_mots.js) est chargé à part, à l'ouverture du jeu. Rien n'est envoyé au serveur.
(function () {
  const BANQUE = window.QUOTIDIEN_MYSTERE || { version: 0, depart: "2026-12-23", jour: [], libres: [], ajouts: [] };
  const ESSAIS = 6, LONGUEURS = [5, 6, 7];
  const ESSAIS_AVANT_INDICE = 2;            // l'indice se débloque après le 2e essai
  const DELAI_LIBRE_MS = 24 * 3600 * 1000;  // un mot libre laissé en cours est gardé 24 heures

  // Les accents ne comptent pas : É = E, Ç = C, Œ = OE. Tout ce qui n'est pas une lettre est retiré.
  function normaliser(t) {
    return String(t == null ? "" : t).replace(/[œŒ]/g, "oe").replace(/[æÆ]/g, "ae").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z]/g, "");
  }
  // Marque chaque lettre de la proposition. Lettres en double : les bien placées d'abord ; une lettre n'est marquée
  // « ailleurs » qu'autant de fois qu'il en reste à placer dans le mot (PAPA contre APPEL : m, m, b, a).
  function noter(prop, sol) {
    const n = sol.length, r = new Array(n).fill("a"), reste = {};
    for (let i = 0; i < n; i++) { if (prop[i] === sol[i]) r[i] = "b"; else reste[sol[i]] = (reste[sol[i]] || 0) + 1; }
    for (let i = 0; i < n; i++) { if (r[i] === "b") continue; const c = prop[i]; if (reste[c] > 0) { r[i] = "m"; reste[c]--; } }
    return r.join("");
  }
  // Ce que le clavier sait de chaque lettre après les essais : la meilleure marque obtenue (b > m > a).
  function clavier(essais, sol) {
    const e = {}, rang = { a: 1, m: 2, b: 3 };
    (essais || []).forEach(p => { const n = noter(p, sol); for (let i = 0; i < p.length; i++) if (!e[p[i]] || rang[n[i]] > rang[e[p[i]]]) e[p[i]] = n[i]; });
    return e;
  }

  const jourUTC = (iso) => { const [a, m, j] = String(iso).split("-").map(Number); return Date.UTC(a, m - 1, j); };
  const veille = (iso) => new Date(jourUTC(iso) - 864e5).toISOString().slice(0, 10);
  const entree = (e) => { const mot = normaliser(e.mot); return { mot, affiche: e.mot, indice: e.indice, longueur: mot.length }; };
  // Le mot d'un jour (AAAA-MM-JJ, heure de Paris) : le même pour tout le monde, dans l'ordre de la banque à partir de
  // « depart ». Arrivé au bout, le calendrier recommence ; le numéro, lui, continue de monter.
  function motDuJour(iso) {
    const N = BANQUE.jour.length; if (!N) return null;
    const n = Math.round((jourUTC(iso) - jourUTC(BANQUE.depart)) / 864e5), k = ((n % N) + N) % N;
    return Object.assign(entree(BANQUE.jour[k]), { numero: n + 1, rang: k, iso });
  }
  function aleatoire(graine) { // mulberry32 : même graine → même tirage (utile aux tests)
    let a = graine >>> 0;
    return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  // Un mot libre : jamais un mot du calendrier ; les mots jamais joués d'abord, puis le tour recommence.
  function tirerLibre(vus, graine) {
    const tous = BANQUE.libres.map(entree); if (!tous.length) return null;
    const rnd = aleatoire(graine == null ? (Math.random() * 2 ** 32) >>> 0 : graine), deja = new Set(vus || []);
    const neufs = tous.filter(x => !deja.has(x.mot)), pool = neufs.length ? neufs : tous;
    return pool[Math.floor(rnd() * pool.length)];
  }
  const motLibre = (mot) => { const e = BANQUE.libres.find(x => normaliser(x.mot) === mot); return e ? entree(e) : null; };

  // Propositions acceptées : le dictionnaire (mots triés, collés par longueur), les mots de la banque et ses « ajouts ».
  const CONNUS = new Set(BANQUE.jour.concat(BANQUE.libres).map(e => normaliser(e.mot)).concat((BANQUE.ajouts || []).map(normaliser)));
  const dictionnaire = (dico) => dico || window.QUOTIDIEN_MYSTERE_MOTS || null;
  const dicoPret = (dico) => { const d = dictionnaire(dico); return !!d && LONGUEURS.every(L => typeof d[L] === "string" && d[L].length >= L); };
  function estMot(mot, dico) {
    if (CONNUS.has(mot)) return true;
    const d = dictionnaire(dico), L = mot.length, s = d && d[L]; if (typeof s !== "string") return false;
    let a = 0, b = Math.floor(s.length / L) - 1;
    while (a <= b) { const m = (a + b) >> 1, w = s.substr(m * L, L); if (w === mot) return true; if (w < mot) a = m + 1; else b = m - 1; }
    return false;
  }

  // Une partie : { type: "jour" | "libre", iso, numero, mot, essais, indiceVu, debut, fini, gagne }.
  function nouvellePartie(type, m, iso) {
    return { type, iso: iso || null, numero: type === "jour" ? m.numero : null, mot: m.mot, essais: [], indiceVu: false, debut: Date.now(), fini: false, gagne: false };
  }
  // Les textes d'une partie (mot avec ses accents, indice) : relus dans la banque, jamais gardés avec la partie.
  function fiche(partie) {
    const m = partie.type === "jour" ? motDuJour(partie.iso) : motLibre(partie.mot);
    return m && m.mot === partie.mot ? m : { mot: partie.mot, affiche: partie.mot, indice: "", longueur: partie.mot.length };
  }
  const indiceOuvert = (partie) => partie.essais.length >= ESSAIS_AVANT_INDICE;
  // Juge une proposition. Refusée : { ok: false, raison } (court, long, inconnu, deja, fini, dico), rien ne change.
  // Acceptée : l'essai est ajouté à la partie ; { ok: true, mot, note, gagne, fini }.
  function proposer(partie, saisie, dico) {
    const mot = normaliser(saisie), L = partie.mot.length;
    if (partie.fini) return { ok: false, raison: "fini" };
    if (mot.length < L) return { ok: false, raison: "court" };
    if (mot.length > L) return { ok: false, raison: "long" };
    if (partie.essais.includes(mot)) return { ok: false, raison: "deja" };
    if (!CONNUS.has(mot) && !dicoPret(dico)) return { ok: false, raison: "dico" };
    if (!estMot(mot, dico)) return { ok: false, raison: "inconnu" };
    partie.essais.push(mot);
    const gagne = mot === partie.mot;
    if (gagne || partie.essais.length >= ESSAIS) { partie.fini = true; partie.gagne = gagne; partie.duree_s = Math.max(0, Math.round((Date.now() - partie.debut) / 1000)); }
    return { ok: true, mot, note: noter(mot, partie.mot), gagne, fini: partie.fini };
  }
  // Résultat à partager, sans le mot : une ligne par essai (🟩 bien placée, 🟠 ailleurs, ⬛ absente).
  const SIGNES = { b: "🟩", m: "🟠", a: "⬛" };
  function textePartage(partie) {
    const score = partie.gagne ? partie.essais.length + "/" + ESSAIS : "raté";
    const titre = partie.type === "jour" ? `QUOTIDIEN · Mot mystère n° ${partie.numero} : ${score}` : `QUOTIDIEN · Mot mystère (mot libre) : ${score}`;
    return titre + (partie.indiceVu ? " · avec l'indice" : " · sans indice") + "\n" + partie.essais.map(p => noter(p, partie.mot).split("").map(c => SIGNES[c]).join("")).join("\n");
  }

  const BADGES = [
    { id: "premier", nom: "Premier mot", icone: "🔤", description: "Trouver un mot du jour." },
    { id: "eclair", nom: "Coup d'éclat", icone: "⚡", description: "Trouver le mot du jour en 3 essais ou moins." },
    { id: "tete_froide", nom: "Tête froide", icone: "🧠", description: "Trouver 5 mots du jour sans regarder l'indice." },
    { id: "semaine", nom: "Sept à la suite", icone: "🔥", description: "Trouver le mot du jour 7 jours de suite." },
  ];
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  };
  const cle = (profil) => "quotidien_mystere_" + profil;
  const partieValide = (p, type) => !!p && typeof p === "object" && p.type === type && typeof p.mot === "string" && LONGUEURS.includes(p.mot.length)
    && Array.isArray(p.essais) && p.essais.length <= ESSAIS && p.essais.every(x => typeof x === "string" && x.length === p.mot.length);
  function lire(profil) {
    let e = store.get(cle(profil)); if (!e || typeof e !== "object" || Array.isArray(e)) e = {}; // contenu inattendu : on repart de zéro
    return { jour: partieValide(e.jour, "jour") && typeof e.jour.iso === "string" ? e.jour : null, libre: partieValide(e.libre, "libre") ? e.libre : null,
      joues: e.joues | 0, trouves: e.trouves | 0, serie: e.serie | 0, record: e.record | 0, dernierTrouve: typeof e.dernierTrouve === "string" ? e.dernierTrouve : null,
      repartition: Array.isArray(e.repartition) && e.repartition.length === ESSAIS ? e.repartition.map(x => x | 0) : new Array(ESSAIS).fill(0),
      sansIndice: e.sansIndice | 0, libresJoues: e.libresJoues | 0, libresTrouves: e.libresTrouves | 0, vus: Array.isArray(e.vus) ? e.vus.filter(x => typeof x === "string") : [],
      badges: e.badges && typeof e.badges === "object" ? e.badges : {}, dernieres: Array.isArray(e.dernieres) ? e.dernieres : [] };
  }
  // La partie du mot du jour gardée sur l'appareil (en cours ou finie) ; null si elle est d'un autre jour ou d'un autre mot.
  function partieDuJour(profil, iso) {
    const p = lire(profil).jour, m = motDuJour(iso);
    return p && m && p.iso === iso && p.mot === m.mot ? p : null;
  }
  // Le mot libre laissé en cours, s'il a moins de 24 heures.
  function libreEnCours(profil) {
    const e = lire(profil), p = e.libre; if (!p) return null;
    if (p.fini || !motLibre(p.mot) || !p.maj || Date.now() - p.maj > DELAI_LIBRE_MS) { e.libre = null; store.set(cle(profil), e); return null; }
    return p;
  }
  function oublierLibre(profil) { const e = lire(profil); if (e.libre) { e.libre = null; store.set(cle(profil), e); } }
  // Garde la partie en cours après chaque essai (et l'indice regardé).
  function garder(profil, partie) {
    const e = lire(profil); partie.maj = Date.now();
    if (partie.type === "jour") e.jour = partie; else e.libre = partie;
    store.set(cle(profil), e);
  }
  // La série en cours, vue un jour donné : elle tient si le dernier mot trouvé est celui du jour ou de la veille.
  const serieActuelle = (e, iso) => e.dernierTrouve && (e.dernierTrouve === iso || e.dernierTrouve === veille(iso)) ? e.serie : 0;
  // Fin d'une partie : compteurs, série, trophées. Une partie n'est comptée qu'une fois (marque « compte »).
  // Renvoie { badges, etat, serie, deja }.
  function terminer(profil, partie) {
    const e = lire(profil), date = new Date().toISOString(), gagnes = [];
    if (!partie.fini) return { badges: gagnes, etat: e, serie: e.serie, deja: false };
    if (partie.type === "jour") {
      if (e.jour && e.jour.iso === partie.iso && e.jour.compte) return { badges: gagnes, etat: e, serie: e.serie, deja: true };
      e.joues++;
      if (partie.gagne) {
        e.trouves++; e.repartition[partie.essais.length - 1]++;
        if (!partie.indiceVu) e.sansIndice++;
        e.serie = e.dernierTrouve === veille(partie.iso) ? e.serie + 1 : e.dernierTrouve === partie.iso ? e.serie : 1;
        e.dernierTrouve = partie.iso; e.record = Math.max(e.record, e.serie);
      } else if (e.dernierTrouve !== partie.iso) e.serie = 0;
      const gagner = (id) => { if (!e.badges[id]) { e.badges[id] = date; gagnes.push(BADGES.find(b => b.id === id)); } };
      if (partie.gagne) { gagner("premier"); if (partie.essais.length <= 3) gagner("eclair"); if (e.sansIndice >= 5) gagner("tete_froide"); if (e.serie >= 7) gagner("semaine"); }
      partie.compte = true; partie.maj = Date.now(); e.jour = partie;
    } else {
      if (partie.compte) return { badges: gagnes, etat: e, serie: e.serie, deja: true };
      partie.compte = true;
      e.libresJoues++; if (partie.gagne) e.libresTrouves++;
      e.vus = Array.from(new Set(e.vus.concat(partie.mot)));
      if (BANQUE.libres.every(x => e.vus.includes(normaliser(x.mot)))) e.vus = []; // tout a été joué : le tour recommence
      e.libre = null;
    }
    e.dernieres = [{ type: partie.type, numero: partie.numero, gagne: !!partie.gagne, essais: partie.essais.length, indice: !!partie.indiceVu, date }].concat(e.dernieres).slice(0, 10);
    store.set(cle(profil), e);
    return { badges: gagnes, etat: e, serie: e.serie, deja: false };
  }

  window.QuotidienMystere = { BANQUE, ESSAIS, LONGUEURS, ESSAIS_AVANT_INDICE, DELAI_LIBRE_MS, BADGES, normaliser, noter, clavier, motDuJour, tirerLibre, motLibre, aleatoire,
    dicoPret, estMot, nouvellePartie, fiche, indiceOuvert, proposer, textePartage, lire, partieDuJour, libreEnCours, oublierLibre, garder, serieActuelle, terminer, veille };
})();
