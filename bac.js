// Mini-jeu « Petit bac » : moteur (lecture d'une réponse, tirage d'une manche, mémoire locale). Aucune XP, aucun lien
// avec la grille du jour. La banque (bac.json → bac_banque.js) ne contient que des catégories : il n'y a pas de liste de
// bonnes réponses : les points sont automatiques (2 seul, 1 en double) et les joueurs peuvent contester une réponse. Les points sont calculés par le serveur
// (fonctions b_*, voir README) ; ce fichier applique les mêmes règles de lecture pour l'aide à la saisie et le solo.
(function () {
  const BANQUE = window.QUOTIDIEN_BAC || { version: 0, lettres: "", themes: [], categories: [] };
  const NB_CATEGORIES = 5, DUREES = [60, 90, 120], DUREE_DEFAUT = 90, MAX_REPONSE = 40, LETTRES_MIN = 4;
  // À plusieurs : de 3 à 8 colonnes choisies par les joueurs, les mêmes à chaque manche ; 3, 5, 7 ou 10 manches par partie.
  const MIN_COLONNES = 3, MAX_COLONNES = 8, MANCHES = [3, 5, 7, 10], MANCHES_DEFAUT = 5;

  // Lecture d'une réponse : minuscules, sans accents, tout signe remplacé par une espace. Même table que le serveur
  // (fonction SQL _bac_norme) : toute modification doit être faite des deux côtés.
  const AVEC = "àâäáãåçéèêëíìîïñóòôöõúùûüýÿ", SANS = "aaaaaaceeeeiiiinooooouuuuyy";
  function norme(t) {
    let s = String(t == null ? "" : t).toLowerCase().replace(/œ/g, "oe").replace(/æ/g, "ae"), r = "";
    for (const c of s) { const i = AVEC.indexOf(c); r += i < 0 ? c : SANS[i]; }
    return r.replace(/[^a-z0-9]+/g, " ").trim();
  }
  // Un article en tête ne compte pas : « Le Havre » vaut pour H (et aussi pour L).
  const ARTICLE = /^(?:le|la|les|l|un|une|des|du|de|d|the) /;
  function sansArticle(n) { const s = n.replace(ARTICLE, ""); return s || n; }
  // Clé de comparaison : deux réponses de même clé sont « la même réponse » (1 point chacune au lieu de 2).
  function cle(t) { return sansArticle(norme(t)).replace(/ /g, ""); }
  // Une lettre seule n'est pas un mot : il faut au moins 2 caractères (article non compté) pour qu'une réponse compte.
  function commence(t, lettre) {
    const n = norme(t), l = String(lettre || "").toLowerCase();
    return !!n && !!l && cle(t).length >= 2 && (n[0] === l || sansArticle(n)[0] === l);
  }

  function melanger(liste, rnd) { const t = liste.slice(); for (let i = t.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [t[i], t[j]] = [t[j], t[i]]; } return t; }
  const lettresDe = (c) => BANQUE.lettres.split("").filter(l => !(c.sauf || "").includes(l));

  // Tire les 5 catégories d'une manche parmi les thèmes choisis, et la liste des lettres jouables avec ces 5 catégories
  // (le serveur choisit la lettre dans cette liste, en évitant celles déjà jouées dans le salon).
  // Règles : catégories pas encore jouées d'abord ; au plus 2 par thème quand 3 thèmes ou plus sont en jeu ;
  // au moins 4 lettres communes (sinon on retire, 60 tentatives, et on garde le tirage qui en laisse le plus).
  function tirerManche(opts) {
    const o = opts || {}, rnd = o.rnd || Math.random;
    const connus = BANQUE.themes.map(t => t.id);
    let themes = (o.themes || []).filter(t => connus.includes(t)); if (!themes.length) themes = connus;
    let pool = BANQUE.categories.filter(c => themes.includes(c.theme));
    if (pool.length < NB_CATEGORIES) pool = BANQUE.categories.slice();
    const deja = new Set(o.deja || []);
    const maxParTheme = new Set(pool.map(c => c.theme)).size >= 3 ? 2 : NB_CATEGORIES;
    let meilleur = null;
    for (let essai = 0; essai < 60; essai++) {
      const ordre = melanger(pool.filter(c => !deja.has(c.id)), rnd).concat(melanger(pool.filter(c => deja.has(c.id)), rnd));
      const choisies = [], parTheme = {};
      for (const c of ordre) { if (choisies.length >= NB_CATEGORIES) break; if ((parTheme[c.theme] | 0) >= maxParTheme) continue; choisies.push(c); parTheme[c.theme] = (parTheme[c.theme] | 0) + 1; }
      for (const c of ordre) { if (choisies.length >= NB_CATEGORIES) break; if (!choisies.includes(c)) choisies.push(c); }
      const lettres = BANQUE.lettres.split("").filter(l => choisies.every(c => !(c.sauf || "").includes(l)));
      if (!meilleur || lettres.length > meilleur.lettres.length) meilleur = { choisies, lettres };
      if (lettres.length >= LETTRES_MIN) break;
    }
    return { categories: meilleur.choisies.map(c => ({ id: c.id, nom: c.nom })), lettres: meilleur.lettres.join("") };
  }
  // Colonnes d'une partie à plusieurs : celles que les joueurs ont cochées (identifiants de catégories, dans l'ordre où
  // elles ont été cochées, 8 au plus) ; si rien de valable n'est coché, les colonnes par défaut de la banque.
  function colonnes(ids) {
    const trouver = (liste) => (liste || []).map(id => BANQUE.categories.find(c => c.id === id)).filter(Boolean).filter((c, i, t) => t.indexOf(c) === i).slice(0, MAX_COLONNES);
    const choisies = trouver(ids);
    return choisies.length ? choisies : trouver(BANQUE.defaut);
  }
  // Lettres jouables avec ces colonnes : celles qu'aucune colonne n'écarte (« sauf »). S'il en reste moins de 4, on ajoute
  // les lettres écartées par le moins de colonnes, pour que la partie ait toujours de quoi tourner.
  function lettresPour(cats) {
    const tout = BANQUE.lettres.split(""), manque = (l) => cats.filter(c => (c.sauf || "").includes(l)).length;
    let ok = tout.filter(l => manque(l) === 0);
    for (let n = 1; ok.length < LETTRES_MIN && n <= cats.length; n++) ok = tout.filter(l => manque(l) <= n);
    return ok.join("");
  }
  // Tour de lettres : les lettres tombées depuis la dernière fois qu'une lettre est revenue. Une lettre ne revient que
  // lorsque toutes les lettres possibles sont passées ; à ce moment un nouveau tour commence avec elle.
  // Même règle dans b_lancer (SQL) pour les salons.
  function tourDeLettres(jouees) {
    let tour = "";
    for (const l of String(jouees || "")) tour = tour.includes(l) ? l : tour + l;
    return tour;
  }
  // Solo : la lettre est tirée ici (pas de serveur), hors du tour en cours tant qu'il reste une lettre possible ;
  // sinon un nouveau tour commence, sans reprendre la lettre de la partie précédente.
  function tirerLettre(lettres, jouees, rnd) {
    const toutes = String(lettres || "").split(""), tour = tourDeLettres(jouees), derniere = String(jouees || "").slice(-1);
    let pool = toutes.filter(l => !tour.includes(l));
    if (!pool.length) pool = toutes.filter(l => l !== derniere);
    if (!pool.length) pool = toutes;
    return pool.length ? pool[Math.floor((rnd || Math.random)() * pool.length)] : "";
  }

  // ---------- Mémoire locale : salons rejoints, réglages de l'hôte, entraînement solo ----------
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  };
  const cleStock = (profil) => "quotidien_bac_" + profil;
  function lire(profil) {
    let e = store.get(cleStock(profil)); if (!e || typeof e !== "object" || Array.isArray(e)) e = {}; // contenu inattendu : on repart de zéro
    const solo = e.solo && typeof e.solo === "object" ? e.solo : {};
    return { salons: Array.isArray(e.salons) ? e.salons.filter(s => s && typeof s.code === "string") : [],
      solo: { parties: solo.parties | 0, meilleur: solo.meilleur == null ? null : solo.meilleur | 0, lettres: typeof solo.lettres === "string" ? solo.lettres : "", deja: Array.isArray(solo.deja) ? solo.deja : [] } };
  }
  function memoriserSalon(profil, s) {
    const e = lire(profil);
    e.salons = [{ code: s.code, titre: s.titre || s.code }].concat(e.salons.filter(x => x.code !== s.code)).slice(0, 8);
    store.set(cleStock(profil), e);
  }
  function oublierSalon(profil, code) { const e = lire(profil); e.salons = e.salons.filter(x => x.code !== code); store.set(cleStock(profil), e); }
  // Solo : la lettre est notée dès le tirage, pour qu'une partie abandonnée ne la fasse pas retomber.
  function noterLettreSolo(profil, lettre) { const e = lire(profil); e.solo.lettres = tourDeLettres(e.solo.lettres + String(lettre || "")); store.set(cleStock(profil), e); return e.solo.lettres; }
  // partie solo = { score (réponses qui commencent par la lettre), lettre, ids }
  function enregistrerSolo(profil, partie) {
    const e = lire(profil);
    e.solo.parties++;
    const record = e.solo.meilleur == null || partie.score > e.solo.meilleur; if (record) e.solo.meilleur = partie.score;
    e.solo.deja = e.solo.deja.concat(partie.ids || []).slice(-40);
    store.set(cleStock(profil), e);
    return { record, etat: e };
  }

  window.QuotidienBac = { BANQUE, NB_CATEGORIES, DUREES, DUREE_DEFAUT, MAX_REPONSE, LETTRES_MIN, MIN_COLONNES, MAX_COLONNES, MANCHES, MANCHES_DEFAUT,
    norme, cle, commence, lettresDe, tirerManche, tirerLettre, tourDeLettres, colonnes, lettresPour,
    lire, memoriserSalon, oublierSalon, noterLettreSolo, enregistrerSolo };
})();
