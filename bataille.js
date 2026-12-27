// Mini-jeu « Bataille » (le jeu de cartes) : moteur (règles, fin de partie, mémoire locale). Aucune XP, aucun lien avec
// la grille du jour. Le moteur ne connaît pas l'écran : index.html lui demande de retourner les cartes (« retourner »),
// et dessine ce qu'il répond. Personne ne choisit rien dans ce jeu : c'est du hasard pur, les robots n'ont donc pas de niveau.
//
// Règles (celles de la bataille classique, appliquées le 23/12/2026) : de 2 à 4 joueurs, un paquet de 52 cartes, ou de
// 32 cartes (du 7 à l'As) pour une partie plus courte. Toutes les cartes sont distribuées, face cachée, une par une.
// En même temps, chacun retourne la carte du dessus de son tas : la plus forte ramasse toutes les cartes posées et les
// glisse sous son tas. Ordre des cartes : As (la plus forte), Roi, Dame, Valet, 10, 9 … 2. La couleur ne compte pas.
// Égalité entre les plus fortes : « bataille ! ». Les joueurs à égalité (eux seulement) posent une carte face cachée,
// puis en retournent une autre : la plus forte ramasse tout, cartes cachées comprises. Nouvelle égalité : on recommence.
// Un joueur qui n'a plus de cartes est éliminé ; le dernier qui en a gagne la partie.
//
// CINQ POINTS QUE LA TRADITION NE FIXE PAS, validés par le fondateur le 23/12/2026 (le premier changé à sa demande le
// 27/12/2026, voir README) : ils ne se modifient pas sans son accord.
//  1. Dans quel ordre les cartes gagnées retournent sous le tas : JAMAIS mélangées. Celles du gagnant passent d'abord,
//     puis les autres, dans l'ordre où elles ont été posées ; un retournement sur trois, c'est l'inverse : celles des
//     autres d'abord (« ramasser »). Rangées toujours de la même façon, certaines parties tournent en rond sans finir.
//  2. Un joueur en bataille à qui il ne reste qu'une carte la retourne directement (sans carte cachée). S'il ne lui en
//     reste aucune, il perd la bataille : les autres la finissent sans lui.
//  3. Tous les joueurs en bataille sont à court de cartes en même temps : ils sont éliminés, les cartes posées restent
//     en jeu et vont au gagnant du pli suivant. S'il ne reste alors qu'un joueur, il gagne ; s'il n'en reste aucun
//     (possible à 2 joueurs seulement, et presque impossible), la partie est nulle.
//  4. Les cartes qui ne se partagent pas (1 carte à 3 joueurs avec 52 cartes, 2 cartes avec 32) : les dernières du
//     paquet sont écartées, face cachée, pour toute la partie.
//  5. Une partie qui dépasserait LIMITE retournements s'arrête : celui qui a le plus de cartes gagne (égalité : nulle).
//     Jamais approché : aucune des 72 000 parties simulées le 27/12/2026 n'a dépassé 6 000 retournements.
//
// Une carte : un nombre de 0 à 51. Couleur = partie entière de carte / 13 (0 pique, 1 cœur, 2 carreau, 3 trèfle) ;
// valeur = carte % 13 + 1 (1 : As … 10, 11 : Valet, 12 : Dame, 13 : Roi). Les mêmes nombres que dans szpaki.js.
(function (G) {
  const MIN_JOUEURS = 2, MAX_JOUEURS = 4, AS = 14, LIMITE = 20000;
  const COULEURS = ["pique", "cœur", "carreau", "trèfle"], VALEURS = ["", "As", "2", "3", "4", "5", "6", "7", "8", "9", "10", "Valet", "Dame", "Roi"];
  // Les deux jeux de cartes : le classique, et le jeu de 32 (du 7 à l'As) pour une partie plus courte.
  const JEUX = [{ id: 32, nom: "32 cartes", detail: "du 7 à l'As : partie rapide" }, { id: 52, nom: "52 cartes", detail: "le jeu entier : partie longue" }];

  const estCarte = (c) => Number.isInteger(c) && c >= 0 && c < 52;
  const couleur = (c) => Math.floor(c / 13), valeur = (c) => c % 13 + 1;
  // La force d'une carte : l'As bat tout (14), puis Roi (13), Dame (12), Valet (11), 10 … 2.
  const force = (c) => valeur(c) === 1 ? AS : valeur(c);
  const nomCarte = (c) => `${VALEURS[valeur(c)]} de ${COULEURS[couleur(c)]}`;
  const carte = (v, coul) => coul * 13 + v - 1;
  const estJeu = (x) => JEUX.some(j => j.id === x);
  const entier = (x, min, max) => Number.isInteger(x) && x >= min && x <= max;

  // ---------- Paquet ----------
  const paquet = (jeu) => Array.from({ length: 52 }, (_, i) => i).filter(c => jeu !== 32 || force(c) >= 7);
  function melanger(l, alea) {
    const p = l.slice(), rnd = alea || Math.random;
    for (let i = p.length - 1; i > 0; i--) { const k = Math.min(i, Math.floor(rnd() * (i + 1))), x = p[i]; p[i] = p[k]; p[k] = x; }
    return p;
  }
  // Les cartes gagnées, dans l'ordre où elles passent sous le tas, sans rien mélanger. pot : les cartes posées, dans
  // l'ordre ; siennes : celles que le gagnant a posées à ce retournement ; tours : le numéro du retournement (à partir de 1).
  // La même que « _bt_ramasser » sur le serveur (comparées par tests/test_bataille_sql.js).
  function ramasser(pot, siennes, tours) {
    const a = pot.filter(c => siennes.includes(c)), b = pot.filter(c => !siennes.includes(c));
    return tours % 3 ? a.concat(b) : b.concat(a);
  }
  // Un paquet complet du jeu demandé : chaque carte une fois, aucune autre.
  const paquetOk = (p, jeu) => { const t = paquet(jeu); return Array.isArray(p) && p.length === t.length && p.every(estCarte) && new Set(p).size === t.length && p.every(c => jeu !== 32 || force(c) >= 7); };

  // ---------- Une partie ----------
  // E : { nb, jeu (32 ou 52), tas (les cartes de chaque joueur, celle du dessus en premier), pot (les cartes posées, qui
  // attendent leur gagnant), lice (les joueurs en bataille, null hors bataille), ecart (les cartes écartées à la
  // distribution), elimines (dans l'ordre où ils sont sortis), phase ("jeu" ou "fin"), gagnant, nul, limite, tours
  // (retournements), plis (plis ramassés), batailles, serie (batailles enchaînées en cours), plusLongue (la plus longue série) }.
  // o : { nb (2 à 4), jeu (32 ou 52), alea, paquet (pour les tests : les cartes dans l'ordre où elles seront données,
  // une par une, en commençant par le joueur 0) }.
  function nouvelle(o) {
    o = o || {};
    const nb = entier(o.nb, MIN_JOUEURS, MAX_JOUEURS) ? o.nb : MIN_JOUEURS, jeu = estJeu(o.jeu) ? o.jeu : 52;
    const p = paquetOk(o.paquet, jeu) ? o.paquet.slice() : melanger(paquet(jeu), o.alea || Math.random), part = Math.floor(p.length / nb);
    const tas = Array.from({ length: nb }, () => []);
    for (let i = 0; i < part * nb; i++) tas[i % nb].push(p[i]);
    return { nb, jeu, tas, pot: [], lice: null, ecart: p.slice(part * nb), elimines: [], phase: "jeu", gagnant: null, nul: false, limite: false, tours: 0, plis: 0, batailles: 0, serie: 0, plusLongue: 0 };
  }
  // Ceux qui sont encore dans la partie.
  const enJeu = (E) => { const l = []; for (let j = 0; j < E.nb; j++) if (!E.elimines.includes(j)) l.push(j); return l; };
  // Le classement à la fin : le gagnant, puis les éliminés du dernier sorti au premier sorti. Avant la fin : ceux qui
  // jouent encore, du plus gros tas au plus petit, puis les éliminés.
  function classement(E) {
    const vivants = enJeu(E).sort((a, b) => (b === E.gagnant) - (a === E.gagnant) || E.tas[b].length - E.tas[a].length || a - b);
    return vivants.concat(E.elimines.slice().reverse());
  }
  // Un retournement : chaque joueur concerné retourne sa carte (en bataille : une carte cachée d'abord, s'il lui en reste
  // deux). Rend ce qui s'est passé : { bataille (ce retournement départage une bataille), joue ([{ j, cachee, carte }]),
  // forfaits (joueurs en bataille sans carte), fortes (ceux qui ont la plus forte carte), egalite (bataille déclarée :
  // le prochain retournement la départage), gagnant (celui qui ramasse, null sinon), butin (les cartes ramassées),
  // reste (cartes laissées en jeu faute de gagnant), elimines (sortis à ce retournement), fin, gagnantPartie, nul, limite } ;
  // ou null si la partie est finie (rien n'a alors changé).
  function retourner(E) {
    if (!E || E.phase !== "jeu") return null;
    const enBataille = !!E.lice;
    const evt = { bataille: enBataille, joue: [], forfaits: [], fortes: [], egalite: false, gagnant: null, butin: [], reste: 0, elimines: [], fin: false, gagnantPartie: null, nul: false, limite: false };
    let joueurs = enBataille ? E.lice.slice() : enJeu(E);
    if (enBataille) { evt.forfaits = joueurs.filter(j => !E.tas[j].length); joueurs = joueurs.filter(j => E.tas[j].length); }
    E.tours++;
    if (enBataille && joueurs.length <= 1) {
      // Bataille finie faute de cartes : le seul qui peut continuer ramasse ; s'il n'y a plus personne, les cartes restent en jeu.
      E.lice = null;
      if (joueurs.length) evt.gagnant = joueurs[0]; else evt.reste = E.pot.length;
    } else {
      joueurs.forEach(j => {
        const t = E.tas[j], cachee = enBataille && t.length >= 2 ? t.shift() : null, c = t.shift();
        if (cachee != null) E.pot.push(cachee);
        E.pot.push(c); evt.joue.push({ j, cachee, carte: c });
      });
      const max = Math.max.apply(null, evt.joue.map(x => force(x.carte)));
      evt.fortes = evt.joue.filter(x => force(x.carte) === max).map(x => x.j);
      if (evt.fortes.length === 1) { evt.gagnant = evt.fortes[0]; E.lice = null; }
      else { evt.egalite = true; E.lice = evt.fortes.slice(); E.batailles++; E.serie++; if (E.serie > E.plusLongue) E.plusLongue = E.serie; }
    }
    if (evt.gagnant != null) { evt.butin = E.pot.slice(); const lui = evt.joue.find(x => x.j === evt.gagnant); E.tas[evt.gagnant].push(...ramasser(E.pot, lui ? [lui.cachee, lui.carte] : [], E.tours)); E.pot = []; E.plis++; }
    if (!E.lice) E.serie = 0;
    // Plus de cartes, et plus rien à attendre d'une bataille : éliminé.
    for (let j = 0; j < E.nb; j++) if (!E.tas[j].length && !E.elimines.includes(j) && !(E.lice && E.lice.includes(j))) { E.elimines.push(j); evt.elimines.push(j); }
    const restants = enJeu(E);
    if (restants.length <= 1) {
      E.phase = "fin"; E.lice = null;
      if (restants.length) { E.gagnant = restants[0]; E.tas[E.gagnant].push(...E.pot); E.pot = []; } else E.nul = true;
    } else if (E.tours >= LIMITE) {
      // Garde-fou : la partie s'arrête, le plus gros tas gagne.
      const m = Math.max.apply(null, restants.map(j => E.tas[j].length)), premiers = restants.filter(j => E.tas[j].length === m);
      E.phase = "fin"; E.limite = true; E.lice = null; if (premiers.length === 1) E.gagnant = premiers[0]; else E.nul = true;
    }
    if (E.phase === "fin") { evt.fin = true; evt.gagnantPartie = E.gagnant; evt.nul = E.nul; evt.limite = E.limite; }
    return evt;
  }
  // Un joueur quitte la partie en cours (table entre amis) : il est hors jeu, ses cartes sont remises en jeu et iront
  // au gagnant du prochain pli. S'il était en bataille, elle continue sans lui. S'il ne reste qu'un joueur, il gagne et
  // ramasse tout. Rend { abandon (le joueur), cartes (celles qu'il remet en jeu), elimines, fin, gagnantPartie, nul },
  // ou null si ce joueur ne jouait plus (rien n'a alors changé).
  function abandonner(E, j) {
    if (!E || E.phase !== "jeu" || !entier(j, 0, E.nb - 1) || E.elimines.includes(j)) return null;
    const evt = { abandon: j, cartes: E.tas[j].length, elimines: [j], fin: false, gagnantPartie: null, nul: false };
    E.pot.push(...E.tas[j]); E.tas[j] = []; E.elimines.push(j);
    if (E.lice) { E.lice = E.lice.filter(x => x !== j); if (!E.lice.length) { E.lice = null; E.serie = 0; } }
    const restants = enJeu(E);
    if (restants.length <= 1) {
      E.phase = "fin"; E.lice = null; E.serie = 0;
      if (restants.length) { E.gagnant = restants[0]; E.tas[E.gagnant].push(...E.pot); E.pot = []; } else E.nul = true;
      evt.fin = true; evt.gagnantPartie = E.gagnant; evt.nul = E.nul;
    }
    return evt;
  }
  // Joue la partie jusqu'au bout, sans rien montrer (quand le joueur de l'appareil est éliminé, les robots finissent entre eux).
  function finir(E) { let n = 0; while (E && E.phase === "jeu" && n++ <= LIMITE) retourner(E); return E; }

  // ---------- Mémoire locale : partie en cours, réglages, bilans par jeu de cartes, records, historique ----------
  const cleMem = (profil) => "quotidien_bataille_" + profil;
  const DELAI_ABANDON = 24 * 3600 * 1000, HISTORIQUE = 20;
  // Un état de partie relu de l'appareil : rien n'est repris s'il manque une carte ou si une valeur n'a pas de sens.
  function etatOk(E) {
    if (!E || typeof E !== "object" || !entier(E.nb, MIN_JOUEURS, MAX_JOUEURS) || !estJeu(E.jeu) || E.phase !== "jeu" || E.gagnant != null || E.nul || E.limite) return false;
    if (!Array.isArray(E.tas) || E.tas.length !== E.nb || !E.tas.every(Array.isArray) || !Array.isArray(E.pot) || !Array.isArray(E.ecart) || !Array.isArray(E.elimines)) return false;
    if (!paquetOk(E.pot.concat(E.ecart, ...E.tas), E.jeu) || E.ecart.length !== paquet(E.jeu).length % E.nb) return false;
    if (!E.elimines.every(j => entier(j, 0, E.nb - 1) && !E.tas[j].length) || new Set(E.elimines).size !== E.elimines.length || E.nb - E.elimines.length < 2) return false;
    if (E.lice != null && (!Array.isArray(E.lice) || E.lice.length < 2 || new Set(E.lice).size !== E.lice.length || !E.lice.every(j => entier(j, 0, E.nb - 1) && !E.elimines.includes(j)) || !E.pot.length)) return false;
    // Hors bataille, un joueur sans carte est déjà éliminé.
    if (E.tas.some((t, j) => !t.length && !E.elimines.includes(j) && !(E.lice && E.lice.includes(j)))) return false;
    return entier(E.tours, 0, LIMITE - 1) && entier(E.plis, 0, LIMITE) && entier(E.batailles, 0, LIMITE) && entier(E.serie, 0, 60) && entier(E.plusLongue, 0, 60) && (E.lice ? E.serie > 0 : E.serie === 0);
  }
  const nomOk = (x) => typeof x === "string" && x.length > 0 && x.length <= 24;
  function memoire(profil) {
    let e = null; try { e = JSON.parse(localStorage.getItem(cleMem(profil))); } catch (x) {}
    if (!e || typeof e !== "object" || Array.isArray(e)) e = {};
    const s = e.solo, bilans = {}, r = e.reglages || {}, rec = e.records || {};
    JEUX.forEach(({ id }) => { const b = (e.bilans && e.bilans[id]) || {}; bilans[id] = { parties: b.parties | 0, victoires: b.victoires | 0 }; });
    const ok = s && typeof s === "object" && etatOk(s.E) && !s.E.elimines.includes(0) && Array.isArray(s.noms) && s.noms.length === s.E.nb && s.noms.every(nomOk) && !(s.maj && Date.now() - s.maj > DELAI_ABANDON);
    const historique = (Array.isArray(e.historique) ? e.historique : []).filter(h => h && typeof h === "object" && estJeu(h.jeu) && Array.isArray(h.noms) && h.noms.every(nomOk) && Array.isArray(h.rangs) && h.rangs.length === h.noms.length && h.rangs.every(x => entier(x, 0, h.noms.length - 1))).slice(0, HISTORIQUE);
    return { salons: (Array.isArray(e.salons) ? e.salons : []).filter(x => x && typeof x.code === "string" && typeof x.titre === "string").slice(0, 8), bilans, historique, records: { serie: entier(rec.serie, 0, 60) ? rec.serie : 0, courte: entier(rec.courte, 1, LIMITE) ? rec.courte : 0, longue: entier(rec.longue, 1, LIMITE) ? rec.longue : 0 },
      reglages: { adversaires: entier(r.adversaires, 1, MAX_JOUEURS - 1) ? r.adversaires : 1, jeu: estJeu(r.jeu) ? r.jeu : 32 },
      solo: ok ? { noms: s.noms.slice(), E: JSON.parse(JSON.stringify(s.E)), maj: s.maj || Date.now() } : null };
  }
  const ecrire = (profil, f) => { const e = memoire(profil); f(e); try { localStorage.setItem(cleMem(profil), JSON.stringify(e)); } catch (x) {} return e; };
  // Les tables entre amis où l'on s'est assis (la plus récente d'abord) : leur code et un titre, rien d'autre.
  const memoriserSalon = (profil, s) => ecrire(profil, e => { e.salons = [{ code: s.code, titre: s.titre || s.code }].concat(e.salons.filter(x => x.code !== s.code)).slice(0, 8); });
  const oublierSalon = (profil, code) => ecrire(profil, e => { e.salons = e.salons.filter(x => x.code !== code); });
  const garderSolo = (profil, solo) => ecrire(profil, e => { e.solo = solo ? Object.assign({}, solo, { maj: Date.now() }) : null; });
  const reglerSolo = (profil, r) => ecrire(profil, e => { if (entier(r.adversaires, 1, MAX_JOUEURS - 1)) e.reglages.adversaires = r.adversaires; if (estJeu(r.jeu)) e.reglages.jeu = r.jeu; });
  // Une partie finie (ou abandonnée) : le joueur 0 est celui de l'appareil. p : { jeu, noms, rangs (le classement : les
  // joueurs du premier au dernier), gagnant (null après un abandon ou une partie nulle), tours, batailles, serie (la
  // plus longue série de batailles enchaînées), abandon, nul }.
  const enregistrerPartie = (profil, p) => ecrire(profil, e => {
    const b = e.bilans[p.jeu]; if (!b) return;
    const gagne = p.gagnant === 0 && !p.abandon;
    b.parties++; if (gagne) b.victoires++;
    if (!p.abandon) {
      if ((p.serie | 0) > e.records.serie) e.records.serie = p.serie | 0;
      if (p.tours > 0 && (!e.records.longue || p.tours > e.records.longue)) e.records.longue = p.tours;
      if (gagne && p.tours > 0 && (!e.records.courte || p.tours < e.records.courte)) e.records.courte = p.tours;
    }
    e.historique = [{ t: Date.now(), jeu: p.jeu, noms: p.noms.slice(), rangs: p.rangs.slice(), gagnant: p.gagnant == null ? -1 : p.gagnant, tours: p.tours | 0, batailles: p.batailles | 0, abandon: !!p.abandon, nul: !!p.nul }].concat(e.historique).slice(0, HISTORIQUE);
    e.solo = null;
  });

  G.QuotidienBataille = { MIN_JOUEURS, MAX_JOUEURS, AS, LIMITE, COULEURS, VALEURS, JEUX,
    couleur, valeur, force, nomCarte, carte, paquet, melanger, ramasser, paquetOk, nouvelle, enJeu, classement, retourner, abandonner, finir, etatOk,
    memoire, memoriserSalon, oublierSalon, garderSolo, reglerSolo, enregistrerPartie };
})(typeof window !== "undefined" ? window : globalThis);
