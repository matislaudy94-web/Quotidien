// Le personnage du joueur (avatar) : un petit bonhomme à tête de tuile, dessiné ici en SVG (aucune image, aucune
// dépendance). Humain, animal ou créature, avec sa peau, ses cheveux, son visage, son déguisement et ses objets. Il est
// choisi à la première visite, affiché sur l'accueil et dans la progression, et il gagne un objet à chaque niveau
// (2 à 5). Tout reste sur l'appareil : rien n'est envoyé au serveur, aucune XP, aucune mesure.
// Stockage : quotidien_avatar_<profil> = { v, espece, tuile, coiffure, cheveux, yeux, bouche, lunettes, chapeau,
// costume, tenue, fond, choisi }.
(function () {
  "use strict";

  const ENCRE = "#22184f";

  // ---------- Catalogue ----------
  // Chaque partie a une liste d'options ; la première est la valeur par défaut. « niveau » = niveau du joueur à partir
  // duquel l'option est proposée (objets gagnés avec la progression). Une option sans « niveau » est libre dès le départ.
  const CATALOGUE = {
    espece: { nom: "Humain, animal ou créature", options: [
      { id: "humain", nom: "Humain" }, { id: "chat", nom: "Chat" }, { id: "chien", nom: "Chien" }, { id: "lapin", nom: "Lapin" },
      { id: "ours", nom: "Ours" }, { id: "renard", nom: "Renard" }, { id: "souris", nom: "Souris" }, { id: "cochon", nom: "Cochon" },
      { id: "grenouille", nom: "Grenouille" }, { id: "licorne", nom: "Licorne" }, { id: "dragon", nom: "Dragon" }, { id: "monstre", nom: "Monstre" },
      { id: "extraterrestre", nom: "Extraterrestre" }, { id: "robot", nom: "Robot" } ] },
    // Peau : d'abord les teintes naturelles, puis les couleurs des tuiles du jeu (pour un chat bleu ou un monstre vert).
    tuile: { nom: "Couleur de la peau", options: [
      { id: "creme", nom: "Crème", c: "#fff8ea", e: "#dccaa6" }, { id: "clair", nom: "Clair", c: "#ffe0c4", e: "#dcae8c" },
      { id: "beige", nom: "Beige", c: "#f3c79e", e: "#c9976b" }, { id: "dore", nom: "Doré", c: "#dfa673", e: "#b27a49" },
      { id: "caramel", nom: "Caramel", c: "#c4875a", e: "#955f38" }, { id: "brun", nom: "Brun", c: "#a06a45", e: "#74472a" },
      { id: "ebene", nom: "Ébène", c: "#7d5239", e: "#553422" },
      { id: "jaune", nom: "Jaune", c: "#ffd23f", e: "#c99a00" },
      { id: "vert", nom: "Vert", c: "#6fd96b", e: "#2f9a35" }, { id: "bleu", nom: "Bleu", c: "#5cb6f7", e: "#2273b8" },
      { id: "violet", nom: "Violet", c: "#d08af5", e: "#8d45b8" }, { id: "orange", nom: "Orange", c: "#ffab5e", e: "#c9741f" },
      { id: "rose", nom: "Rose", c: "#ff9dbb", e: "#c9577f" }, { id: "gris", nom: "Gris", c: "#c3c8d6", e: "#8c94a8" } ] },
    coiffure: { nom: "Coiffure", options: [
      { id: "aucune", nom: "Sans cheveux" }, { id: "court", nom: "Courts" }, { id: "meche", nom: "Mèche" }, { id: "houppette", nom: "Houppette" },
      { id: "boucles", nom: "Bouclés" }, { id: "piques", nom: "En pétard" }, { id: "carre", nom: "Carré" }, { id: "longs", nom: "Longs" },
      { id: "chignon", nom: "Chignon" }, { id: "couettes", nom: "Couettes" }, { id: "crete", nom: "Crête" } ] },
    cheveux: { nom: "Couleur des cheveux", options: [
      { id: "noir", nom: "Noir", c: "#2b2140" }, { id: "brun", nom: "Brun", c: "#6b4226" }, { id: "chatain", nom: "Châtain", c: "#a5673f" },
      { id: "blond", nom: "Blond", c: "#f0b93a" }, { id: "roux", nom: "Roux", c: "#e2622b" }, { id: "gris", nom: "Gris", c: "#b9b4c7" },
      { id: "bleu", nom: "Bleu", c: "#3d7dd8" }, { id: "rose", nom: "Rose", c: "#ef5da8" }, { id: "vert", nom: "Vert", c: "#2f9a35" } ] },
    yeux: { nom: "Yeux", options: [
      { id: "ronds", nom: "Ronds" }, { id: "grands", nom: "Grands" }, { id: "rieurs", nom: "Rieurs" }, { id: "clin", nom: "Clin d'œil" },
      { id: "doux", nom: "Doux" }, { id: "malins", nom: "Malins" } ] },
    bouche: { nom: "Bouche", options: [
      { id: "sourire", nom: "Sourire" }, { id: "rire", nom: "Rire" }, { id: "dents", nom: "Grand sourire" }, { id: "petite", nom: "Oh !" },
      { id: "moue", nom: "Moue" }, { id: "langue", nom: "Langue tirée" } ] },
    lunettes: { nom: "Sur le visage", options: [
      { id: "aucune", nom: "Rien" }, { id: "rondes", nom: "Lunettes rondes" }, { id: "carrees", nom: "Lunettes carrées" }, { id: "soleil", nom: "Lunettes de soleil" },
      { id: "masque", nom: "Masque de héros" }, { id: "cache", nom: "Cache-œil de pirate" }, { id: "moustache", nom: "Moustache" },
      { id: "monocle", nom: "Monocle du stratège", niveau: 4 },
      { id: "etoiles", nom: "Lunettes étoiles", niveau: 11 }, { id: "inventeur", nom: "Lunettes d'inventeur", niveau: 14 } ] },
    chapeau: { nom: "Sur la tête", options: [
      { id: "aucun", nom: "Rien" }, { id: "noeud", nom: "Nœud" }, { id: "bandeau", nom: "Bandeau" }, { id: "bonnet", nom: "Bonnet" },
      { id: "diademe", nom: "Diadème de princesse" }, { id: "tricorne", nom: "Chapeau de pirate" }, { id: "pointu", nom: "Chapeau de magicien" },
      { id: "bulle", nom: "Casque d'astronaute" },
      { id: "casquette", nom: "Casquette du curieux", niveau: 2 }, { id: "explorateur", nom: "Chapeau d'explorateur", niveau: 3 },
      { id: "couronne", nom: "Couronne du maître des mots", niveau: 5 },
      { id: "casque_audio", nom: "Casque du virtuose", niveau: 7 }, { id: "laurier", nom: "Laurier du champion", niveau: 9 },
      { id: "haut_de_forme", nom: "Haut-de-forme", niveau: 10 }, { id: "tour", nom: "Tour d'échecs", niveau: 13 },
      { id: "ampoule", nom: "Ampoule à idées", niveau: 15 }, { id: "casque_aile", nom: "Casque ailé", niveau: 18 },
      { id: "flammes", nom: "Couronne de flammes", niveau: 20 } ] },
    costume: { nom: "Tenue", options: [
      { id: "tshirt", nom: "T-shirt" }, { id: "heros", nom: "Super-héros" }, { id: "princesse", nom: "Robe de princesse" }, { id: "pirate", nom: "Pirate" },
      { id: "chevalier", nom: "Armure de chevalier" }, { id: "magicien", nom: "Robe de magicien" }, { id: "astronaute", nom: "Combinaison d'astronaute" },
      { id: "costume", nom: "Costume-cravate" }, { id: "sport", nom: "Maillot de sport" },
      { id: "officier", nom: "Veste d'officier", niveau: 6 }, { id: "kimono", nom: "Kimono et sabre", niveau: 8 },
      { id: "quatre_as", nom: "Veste aux quatre as", niveau: 12 }, { id: "titan", nom: "Armure du titan", niveau: 17 },
      { id: "cape_royale", nom: "Cape de légende", niveau: 19 } ] },
    tenue: { nom: "Couleur de la tenue", options: [
      { id: "violet", nom: "Violet", c: "#7a5cf0", e: "#5237c2" }, { id: "vert", nom: "Vert", c: "#36c76a", e: "#1f8a47" },
      { id: "rouge", nom: "Rouge", c: "#ff5d6c", e: "#c43645" }, { id: "jaune", nom: "Jaune", c: "#ffd23f", e: "#c99a00" },
      { id: "bleu", nom: "Bleu", c: "#5cb6f7", e: "#2273b8" }, { id: "blanc", nom: "Blanc", c: "#f4f0ff", e: "#b4a9df" },
      { id: "nuit", nom: "Bleu nuit", c: "#3a2f8f", e: "#22184f" } ] },
    fond: { nom: "Couleur du fond", options: [
      { id: "lavande", nom: "Lavande", c: "#b9a8ff" }, { id: "menthe", nom: "Menthe", c: "#a8ecc0" }, { id: "ciel", nom: "Ciel", c: "#a9d8ff" },
      { id: "soleil", nom: "Soleil", c: "#ffe38a" }, { id: "peche", nom: "Pêche", c: "#ffc49b" }, { id: "rose", nom: "Rose", c: "#ffb3cd" },
      { id: "nuit", nom: "Nuit", c: "#4a3bb0" }, { id: "galaxie", nom: "Galaxie", c: "#2a1a6e", apercu: "radial-gradient(circle at 68% 30%, #fff 6%, transparent 9%), radial-gradient(circle at 26% 66%, #ffb547 12%, transparent 15%), linear-gradient(135deg, #2a1a6e 30%, #b85cd0 50%, #2a1a6e 70%)", niveau: 16 } ] },
  };
  const PARTIES = Object.keys(CATALOGUE);
  // Déguisements complets : un toucher habille le personnage de la tête aux épaules (chaque pièce reste modifiable).
  const DEGUISEMENTS = [
    { id: "heros", nom: "Super-héros", parties: { costume: "heros", lunettes: "masque", chapeau: "aucun" } },
    { id: "princesse", nom: "Princesse", parties: { costume: "princesse", chapeau: "diademe", lunettes: "aucune" } },
    { id: "pirate", nom: "Pirate", parties: { costume: "pirate", chapeau: "tricorne", lunettes: "cache" } },
    { id: "magicien", nom: "Magicien", parties: { costume: "magicien", chapeau: "pointu", lunettes: "aucune" } },
    { id: "astronaute", nom: "Astronaute", parties: { costume: "astronaute", chapeau: "bulle", lunettes: "aucune" } },
    { id: "chevalier", nom: "Chevalier", parties: { costume: "chevalier", chapeau: "aucun", lunettes: "aucune" } },
  ];
  const option = (partie, id) => CATALOGUE[partie].options.find(o => o.id === id) || null;
  const debloquee = (o, niveau) => !o.niveau || (niveau | 0) >= o.niveau;

  // Objets gagnés en atteignant un niveau : [{ partie, id, nom, niveau }].
  function objetsDuNiveau(n) {
    const r = [];
    PARTIES.forEach(p => CATALOGUE[p].options.forEach(o => { if (o.niveau === n) r.push({ partie: p, id: o.id, nom: o.nom, niveau: n }); }));
    return r;
  }
  function prochainObjet(niveau) {
    let m = null;
    PARTIES.forEach(p => CATALOGUE[p].options.forEach(o => { if (o.niveau && o.niveau > (niveau | 0) && (!m || o.niveau < m.niveau)) m = { partie: p, id: o.id, nom: o.nom, niveau: o.niveau }; }));
    return m;
  }

  // ---------- Normalisation ----------
  // Rend un personnage complet et valide à partir de n'importe quoi (stockage abîmé, ancienne version, option
  // inconnue). Un objet de niveau que le joueur n'a pas (ou plus : progression de démo remise à zéro) n'est pas porté.
  function normaliser(a, niveau) {
    const src = a && typeof a === "object" ? a : {}, r = { v: 1 };
    PARTIES.forEach(p => {
      const o = typeof src[p] === "string" ? option(p, src[p]) : null;
      r[p] = o && (niveau == null || debloquee(o, niveau)) ? o.id : CATALOGUE[p].options[0].id;
    });
    r.choisi = !!src.choisi;
    return r;
  }

  // ---------- Hasard ----------
  // Générateur reproductible (même graine → même personnage) : sert au personnage proposé à la première visite.
  function generateur(graine) {
    let h = 2166136261 >>> 0; const t = String(graine);
    for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return function () { h += 0x6D2B79F5; let x = h; x = Math.imul(x ^ (x >>> 15), x | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
  }
  // Tire un personnage parmi les options que le joueur possède.
  function auHasard(niveau, alea) {
    const rnd = typeof alea === "function" ? alea : Math.random, r = { v: 1 };
    PARTIES.forEach(p => {
      const dispo = CATALOGUE[p].options.filter(o => debloquee(o, niveau));
      // Lunettes, chapeau et déguisement restent rares (1 fois sur 3 environ) ; un personnage sur deux est un humain.
      const part = { lunettes: 0.34, chapeau: 0.34, costume: 0.34, espece: 0.5 }[p];
      r[p] = (part && rnd() > part ? dispo[0] : dispo[Math.floor(rnd() * dispo.length)]).id;
    });
    if (r.coiffure === "aucune" && rnd() < 0.7) r.coiffure = "court"; // la plupart des personnages tirés ont des cheveux
    r.choisi = false;
    return r;
  }
  const parDefaut = (graine) => auHasard(1, generateur("quotidien-" + graine));

  // ---------- Stockage ----------
  const memoire = {};
  const store = {
    get(k) { if (k in memoire) return JSON.parse(memoire[k]); try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
    set(k, v) { const t = JSON.stringify(v); try { localStorage.setItem(k, t); delete memoire[k]; } catch (e) { memoire[k] = t; } },
    del(k) { delete memoire[k]; try { localStorage.removeItem(k); } catch (e) {} },
  };
  const cle = (profil) => "quotidien_avatar_" + profil;
  // Personnage du joueur : celui qu'il a enregistré, sinon celui qui lui est proposé (toujours le même pour ce profil).
  function lire(profil, niveau) {
    const s = store.get(cle(profil));
    return normaliser(s && typeof s === "object" ? s : parDefaut(profil), niveau);
  }
  // Le stockage garde aussi les objets de niveau choisis : un objet perdu (démo remise à zéro) revient avec le niveau.
  function enregistrer(profil, a) { const r = normaliser(a); store.set(cle(profil), r); return r; }
  const estChoisi = (profil) => { const s = store.get(cle(profil)); return !!(s && typeof s === "object" && s.choisi); };
  function reinitialiser(profil) { store.del(cle(profil)); }

  // ---------- Dessin ----------
  // Toile de 120 × 120. Tête = tuile de 60 × 54 (comme un mot du plateau, avec son épaisseur), posée sur les épaules.
  const P = (d, f, plus) => `<path d="${d}" fill="${f}"${plus || ""}/>`;
  const CALOTTE = "M27 46V40Q27 22 45 22H75Q93 22 93 40V46Q88 37 76 36H44Q32 37 27 46Z";
  const COIFFURE_DERRIERE = {
    longs: "M23 42Q23 17 46 17H74Q97 17 97 42V94Q97 102 89 102H31Q23 102 23 94Z",
    carre: "M24 40Q24 18 46 18H74Q96 18 96 40V70Q96 77 89 77H31Q24 77 24 70Z",
  };
  const COIFFURE_DEVANT = {
    court: (c) => P(CALOTTE, c),
    meche: (c) => P("M27 48V40Q27 21 45 21H75Q93 21 93 40V48Q91 41 84 37Q66 47 42 38Q32 40 27 48Z", c),
    houppette: (c) => P("M49 28Q44 12 57 8Q54 15 63 12Q60 18 69 17Q66 23 71 28Z", c),
    boucles: (c) => [[33, 31, 8], [44, 24, 9], [56, 20, 9.5], [68, 21, 9.5], [79, 25, 9], [88, 33, 8], [29, 42, 6.5], [91, 43, 6.5]]
      .map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`).join(""),
    piques: (c) => P("M27 45L23 30L34 33L36 17L47 27L54 11L62 26L72 13L76 29L88 21L86 35L97 33L93 45Q88 37 76 36H44Q32 37 27 45Z", c, ` stroke="${c}" stroke-width="2" stroke-linejoin="round"`),
    carre: (c) => P("M28 44V40Q28 23 45 23H75Q92 23 92 40V44Z", c),
    longs: (c) => P(CALOTTE, c),
    chignon: (c) => `<circle cx="60" cy="15" r="9.5" fill="${c}"/>` + P(CALOTTE, c),
    couettes: (c) => `<circle cx="20" cy="37" r="9.5" fill="${c}"/><circle cx="100" cy="37" r="9.5" fill="${c}"/>` + P(CALOTTE, c)
      + `<circle cx="28" cy="37" r="3" fill="#ff5d8f"/><circle cx="92" cy="37" r="3" fill="#ff5d8f"/>`,
    crete: (c) => P("M42 29L46 10L53 21L60 6L67 21L74 10L78 29Z", c, ` stroke="${c}" stroke-width="3" stroke-linejoin="round"`),
  };
  // Espèces : oreilles, cornes ou antennes derrière la tête (à la couleur de la peau), museau et détails sur la tuile.
  const miroir = (x) => `<g transform="translate(120 0) scale(-1 1)">${x}</g>`;
  const deux = (x) => x + miroir(x);
  const ROSE = "#ff8fb1", NOIR = "#2b2140";
  const truffe = (c) => `<ellipse cx="60" cy="60" rx="4.2" ry="3" fill="${c}"/>`;
  const moustaches = () => deux(`<path d="M41 59L29 56M41 62.5L29 64.5" fill="none" stroke="${ENCRE}" stroke-opacity=".55" stroke-width="1.5" stroke-linecap="round"/>`);
  const ESPECE_DERRIERE = {
    chat: (t) => deux(P("M31 36L33 7L56 27Z", t.c, ` stroke="${t.c}" stroke-width="3" stroke-linejoin="round"`) + P("M37 27L37.5 15L48 25Z", ROSE)),
    lapin: (t) => deux(`<g transform="rotate(-9 44 28)"><ellipse cx="44" cy="16" rx="8" ry="14.5" fill="${t.c}"/><ellipse cx="44" cy="17" rx="3.6" ry="10" fill="${ROSE}"/></g>`),
    ours: (t) => deux(`<circle cx="37" cy="28" r="10.5" fill="${t.c}"/><circle cx="37" cy="28" r="5.2" fill="${t.e}"/>`),
    renard: (t) => deux(P("M30 38L31 6L57 28Z", t.c, ` stroke="${t.c}" stroke-width="3" stroke-linejoin="round"`) + P("M36 28L36.5 15L49 26Z", "#fff") + P("M31 6L30.6 15L36 11Z", NOIR, ` stroke="${NOIR}" stroke-width="2.4" stroke-linejoin="round"`)),
    souris: (t) => deux(`<circle cx="34" cy="25" r="13.5" fill="${t.c}"/><circle cx="34" cy="25" r="8" fill="${ROSE}"/>`),
    cochon: (t) => deux(P("M32 34L33 14L52 27Z", t.c, ` stroke="${t.c}" stroke-width="4" stroke-linejoin="round"`) + P("M37 27L37.5 20L45 26Z", t.e)),
    grenouille: (t) => deux(`<circle cx="43" cy="26" r="10.5" fill="${t.c}"/><circle cx="43" cy="24.5" r="6" fill="#fff"/><circle cx="43.6" cy="25" r="3" fill="${ENCRE}"/>`),
    licorne: (t) => deux(P("M33 34L35 13L51 27Z", t.c, ` stroke="${t.c}" stroke-width="3" stroke-linejoin="round"`))
      + P("M53.5 28L60 3L66.5 28Z", "#ffd23f", ` stroke="#c99a00" stroke-width="1.6" stroke-linejoin="round"`) + `<path d="M56 21L63.4 17M57.6 14.5L62 12" fill="none" stroke="#c99a00" stroke-width="1.6" stroke-linecap="round"/>`,
    dragon: (t) => deux(P("M38 29Q31 17 39 7Q41 18 50 26Z", "#ffe38a", ` stroke="#c99a00" stroke-width="1.4" stroke-linejoin="round"`) + P("M31 42L17 37L24 49L15 54L31 62Z", t.e, ` stroke="${t.e}" stroke-width="2" stroke-linejoin="round"`)),
    monstre: () => deux(P("M36 30Q27 20 34 6Q39 19 51 26Z", "#fff8ea", ` stroke="#dccaa6" stroke-width="1.6" stroke-linejoin="round"`)),
    extraterrestre: (t) => deux(`<path d="M46 28Q43 18 38 12" fill="none" stroke="${t.e}" stroke-width="3.2" stroke-linecap="round"/><circle cx="37.5" cy="11" r="5" fill="#ffd23f"/>`),
    robot: (t) => `<path d="M60 27V13" fill="none" stroke="${t.e}" stroke-width="3.4" stroke-linecap="round"/><circle cx="60" cy="11" r="5" fill="#ff5d6c"/>` + deux(`<rect x="23" y="45" width="9" height="16" rx="3" fill="${t.e}"/>`),
  };
  const ESPECE_DEVANT = {
    chat: () => P("M56.4 58H63.6L60 62.4Z", ROSE, ` stroke="${ROSE}" stroke-width="1.6" stroke-linejoin="round"`) + moustaches(),
    chien: (t) => deux(`<ellipse cx="29" cy="45" rx="8.5" ry="18" fill="${t.e}" transform="rotate(8 29 45)"/>`) + truffe(NOIR),
    lapin: () => truffe(ROSE) + moustaches(),
    ours: () => `<ellipse cx="60" cy="66" rx="14" ry="11" fill="#fff" fill-opacity=".45"/>` + truffe(NOIR),
    renard: () => deux(P("M30 62Q30 80 45 80H52Q40 74 30 62Z", "#fff", ` fill-opacity=".8"`)) + truffe(NOIR),
    souris: () => truffe(ROSE) + moustaches(),
    cochon: (t) => `<ellipse cx="60" cy="59.5" rx="8.6" ry="5.4" fill="${t.e}"/><circle cx="57" cy="59.5" r="1.5" fill="${ENCRE}"/><circle cx="63" cy="59.5" r="1.5" fill="${ENCRE}"/>`,
    dragon: (t) => `<circle cx="57" cy="60" r="1.4" fill="${ENCRE}"/><circle cx="63" cy="60" r="1.4" fill="${ENCRE}"/>` + deux(`<circle cx="36" cy="36" r="2.6" fill="${t.e}"/><circle cx="42" cy="32" r="1.8" fill="${t.e}"/>`),
    monstre: (t) => `<circle cx="38" cy="36" r="3.2" fill="${t.e}"/><circle cx="45" cy="31.5" r="2" fill="${t.e}"/><circle cx="83" cy="39" r="2.6" fill="${t.e}"/><circle cx="80" cy="72" r="2.4" fill="${t.e}"/>`,
    robot: (t) => `<rect x="35" y="31" width="50" height="44" rx="10" fill="none" stroke="${t.e}" stroke-width="2"/>` + deux(`<circle cx="36" cy="32" r="1.8" fill="${t.e}"/>`),
  };
  // Costumes : ce qui dépasse derrière les épaules (cape), puis le buste. « t » = couleur de tenue choisie { c, e }.
  const BUSTE = "M20 124C20 100 37 87 60 87C83 87 100 100 100 124Z";
  const col = (t) => P("M48 88Q60 100 72 88Q60 93 48 88Z", t.e);
  const etoile = (x, y, r, c) => P(`M${x} ${y - r}L${x + r * 0.3} ${y - r * 0.3}L${x + r} ${y}L${x + r * 0.3} ${y + r * 0.3}L${x} ${y + r}L${x - r * 0.3} ${y + r * 0.3}L${x - r} ${y}L${x - r * 0.3} ${y - r * 0.3}Z`, c);
  // Fonds dessinés (les autres sont une couleur unie).
  const FOND = {
    galaxie: () => `<ellipse cx="60" cy="58" rx="78" ry="26" fill="#7a3fd0" fill-opacity=".6" transform="rotate(-32 60 58)"/><ellipse cx="60" cy="58" rx="70" ry="12" fill="#ff8fd0" fill-opacity=".5" transform="rotate(-32 60 58)"/>`
      + `<circle cx="19" cy="42" r="8" fill="#ffb547"/><ellipse cx="19" cy="42" rx="14" ry="3.4" fill="none" stroke="#ffe38a" stroke-width="2" transform="rotate(-18 19 42)"/><circle cx="103" cy="84" r="5" fill="#5cb6f7"/>`
      + etoile(97, 30, 6, "#fff") + etoile(35, 17, 4.6, "#ffe38a") + etoile(110, 56, 3.6, "#fff") + etoile(12, 72, 4, "#fff") + [[52, 7], [80, 13], [24, 26], [107, 44], [8, 56], [17, 90], [88, 20]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.3" fill="#fff"/>`).join(""),
  };
  const COSTUME_DERRIERE = {
    kimono: () => `<g transform="rotate(38 88 82)"><rect x="85" y="42" width="6" height="30" rx="2.5" fill="#2b2140"/><path d="M85 48L91 52M85 54L91 58M85 60L91 64" stroke="#ffd23f" stroke-width="1.6"/><rect x="80" y="70" width="16" height="4.5" rx="2.2" fill="#ffd23f" stroke="#c99a00" stroke-width="1"/><rect x="85.5" y="74" width="5" height="50" fill="#c43645"/></g>`,
    titan: () => deux(P("M22 100L8 78L30 88Z", "#ffb547", ` stroke="#b85a05" stroke-width="1.6" stroke-linejoin="round"`) + P("M34 92L25 73L43 86Z", "#ffb547", ` stroke="#b85a05" stroke-width="1.6" stroke-linejoin="round"`)),
    cape_royale: () => P("M7 124C7 94 28 78 60 78C92 78 113 94 113 124Z", "#8f1f3f"),
    heros: (t) => P("M11 124C11 95 33 83 60 83C87 83 109 95 109 124Z", t.c === "#ff5d6c" ? "#3a2f8f" : "#ff5d6c"),
  };
  const COSTUME = {
    tshirt: (t) => P(BUSTE, t.c) + col(t),
    heros: (t) => P(BUSTE, t.c) + col(t) + P("M63 96L53 108H59.5L56 117L67 104.5H60.5Z", t.c === "#ffd23f" ? "#fff" : "#ffd23f", ` stroke="${t.e}" stroke-width="1" stroke-linejoin="round"`),
    princesse: (t) => P(BUSTE, t.c) + deux(`<circle cx="29" cy="105" r="11.5" fill="${t.c}"/><circle cx="29" cy="105" r="11.5" fill="#fff" fill-opacity=".35"/>`)
      + P("M45 89Q60 105 75 89Q60 96 45 89Z", "#fff") + `<circle cx="60" cy="101.5" r="3.4" fill="#ffd23f" stroke="#c99a00" stroke-width="1.2"/>`,
    pirate: (t, clip) => P(BUSTE, "#fff8ea") + `<g clip-path="url(#${clip})">` + [93, 101, 109, 117].map(y => `<rect x="14" y="${y}" width="92" height="4" fill="#ff5d6c"/>`).join("") + `</g>`
      + deux(P("M20 124C20 100 35 89 47 87.6L41 124Z", "#5a3a22")) + P("M48 88Q60 99 72 88Q60 92 48 88Z", "#c43645"),
    chevalier: (t) => P(BUSTE, "#c3c8d6") + P("M40 89.5Q60 103 80 89.5L76 99Q60 110 44 99Z", "#8c94a8") + deux(`<circle cx="30" cy="106" r="10" fill="#aab1c2"/>`)
      + P("M54 105H66V112Q66 118 60 120Q54 118 54 112Z", t.c, ` stroke="${t.e}" stroke-width="1.4" stroke-linejoin="round"`),
    magicien: (t) => P(BUSTE, t.c) + P("M46 88L60 108L74 88Q60 93 46 88Z", t.e) + etoile(36, 108, 4.4, "#ffe38a") + etoile(82, 104, 3.4, "#ffe38a") + etoile(74, 116, 2.6, "#ffe38a"),
    astronaute: () => P(BUSTE, "#f4f0ff") + `<ellipse cx="60" cy="90" rx="24" ry="6.5" fill="#b4a9df"/><rect x="50" y="101" width="20" height="11" rx="2.5" fill="#5cb6f7"/><circle cx="55" cy="106.5" r="1.8" fill="#ff5d6c"/><circle cx="60" cy="106.5" r="1.8" fill="#ffd23f"/><circle cx="65" cy="106.5" r="1.8" fill="#36c76a"/>`
      + deux(`<rect x="24" y="103" width="9" height="4" rx="2" fill="#ff5d6c"/>`),
    officier: (t) => P(BUSTE, t.c) + P("M47 87.6Q60 96 73 87.6L72 95Q60 101 48 95Z", t.e) + P("M44 97H76L70 124H50Z", t.e)
      + [103, 111, 119].map(y => `<path d="M51 ${y}H69" stroke="#ffd23f" stroke-width="2.2" stroke-linecap="round"/><circle cx="50" cy="${y}" r="2.2" fill="#ffd23f"/><circle cx="70" cy="${y}" r="2.2" fill="#ffd23f"/>`).join("")
      + deux(`<ellipse cx="31" cy="98" rx="10" ry="4.6" fill="#ffd23f" stroke="#c99a00" stroke-width="1.2" transform="rotate(-26 31 98)"/><path d="M23 103V109M27 103V110M31 102V109" stroke="#ffd23f" stroke-width="2.2" stroke-linecap="round"/>`),
    kimono: (t) => P(BUSTE, t.c) + P("M44 88L66 124H54L37 91Z", "#fff") + P("M76 88L50 124H63L83 91Z", "#fff") + P("M50 88L60 104L70 88Q60 93 50 88Z", t.e)
      + `<rect x="28" y="112" width="64" height="12" fill="${NOIR}"/><rect x="53" y="110" width="14" height="14" rx="2" fill="#c43645"/>`,
    quatre_as: () => P(BUSTE, "#1f6b45") + P("M47 88L60 110L73 88Q60 93 47 88Z", "#fff") + P("M60 97L51.5 92V102Z", "#c43645") + P("M60 97L68.5 92V102Z", "#c43645") + `<circle cx="60" cy="97" r="2.4" fill="#8f1f3f"/>`
      + deux(`<path d="M46.5 88.500L55 124" stroke="#ffd23f" stroke-width="2.2"/>`)
      + P("M29 98C25.5 94.5 21.5 98.5 24 102L29 107L34 102C36.5 98.5 32.5 94.5 29 98Z", "#ff5d6c") + P("M91 94.500L96 101L91 107.500L86 101Z", "#ff5d6c")
      + P("M42 102L47 108Q46.5 111 43.2 109.600L44.2 113H39.800L40.8 109.600Q37.5 111 37 108Z", "#fff") + `<circle cx="78" cy="104.5" r="2.6" fill="#fff"/><circle cx="75" cy="108.5" r="2.6" fill="#fff"/><circle cx="81" cy="108.5" r="2.6" fill="#fff"/>` + P("M78 107L80 113H76Z", "#fff"),
    titan: (t) => P(BUSTE, "#4b4568") + P("M42 89Q60 102 78 89L74 100Q60 109 46 100Z", "#2f2a49") + deux(P("M18 112Q16 93 36 90Q43 97 38 110Z", "#6a6390", ` stroke="#2f2a49" stroke-width="1.6"`))
      + `<path d="M30 97L27 103L31 106M92 98L89 104L93 108M46 112L51 117L49 123M74 111L70 116L73 123" fill="none" stroke="#ff8a1f" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="60" cy="112" r="7" fill="#ffd23f" stroke="#ff8a1f" stroke-width="3"/><circle cx="58" cy="110" r="2" fill="#fff"/>`,
    cape_royale: () => P(BUSTE, "#c43645") + P("M51 96H69V124H51Z", "#fff8ea") + `<path d="M60 102V122" stroke="#ffd23f" stroke-width="3" stroke-dasharray="3.5 4"/>`
      + P("M18 111Q24 86 60 83Q96 86 102 111Q90 100 60 101Q30 100 18 111Z", "#fff", ` stroke="#d9d2ee" stroke-width="1.4" stroke-linejoin="round"`)
      + [[29, 99], [39, 93], [48, 97], [72, 97], [81, 93], [91, 99]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="1.5" ry="3" fill="${NOIR}"/>`).join("") + `<circle cx="60" cy="100" r="5.6" fill="#ffd23f" stroke="#c99a00" stroke-width="1.6"/><circle cx="60" cy="100" r="2.4" fill="#5cb6f7"/>`,
    costume: (t) => P(BUSTE, "#2b2140") + P("M47 88L60 107L73 88Q60 93 47 88Z", "#fff") + P("M57.6 92H62.4L64 107L60 112L56 107Z", t.c === "#3a2f8f" ? "#ff5d6c" : t.c)
      + deux(`<path d="M47 88L53 104L45 100Z" fill="#453a66"/>`),
    sport: (t, clip) => P(BUSTE, t.c) + `<g clip-path="url(#${clip})">` + [29, 43, 73, 87].map(x => `<rect x="${x}" y="84" width="5" height="40" fill="#fff" fill-opacity=".75"/>`).join("") + `</g>` + P("M47 88Q60 101 73 88Q60 94 47 88Z", "#fff"),
  };
  const trait = (d, l) => `<path d="${d}" fill="none" stroke="${ENCRE}" stroke-width="${l || 3.2}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const oeilRond = (x) => `<circle cx="${x}" cy="52" r="4.6" fill="${ENCRE}"/><circle cx="${x + 1.5}" cy="50.3" r="1.5" fill="#fff"/>`;
  const YEUX = {
    ronds: () => oeilRond(48) + oeilRond(72),
    grands: () => [48, 72].map(x => `<ellipse cx="${x}" cy="52" rx="6.4" ry="7.4" fill="#fff" stroke="${ENCRE}" stroke-width="1.6"/><circle cx="${x + 0.8}" cy="53" r="3.6" fill="${ENCRE}"/><circle cx="${x + 2}" cy="51.4" r="1.3" fill="#fff"/>`).join(""),
    rieurs: () => trait("M43 54Q48 47 53 54") + trait("M67 54Q72 47 77 54"),
    clin: () => oeilRond(48) + trait("M67 53Q72 48 77 53"),
    doux: () => trait("M43 51Q48 57 53 51") + trait("M67 51Q72 57 77 51"),
    malins: () => oeilRond(48) + oeilRond(72) + trait("M42 44L53 46", 2.8) + trait("M78 44L67 46", 2.8),
  };
  const BOUCHE = {
    sourire: () => trait("M51 65Q60 74 69 65"),
    rire: () => P("M50 64H70Q70 76 60 76Q50 76 50 64Z", "#7a1f3d", ` stroke="${ENCRE}" stroke-width="2" stroke-linejoin="round"`) + P("M54 72Q60 68 66 72Q64 75 60 75Q56 75 54 72Z", "#ff7b9c"),
    dents: () => P("M49 64H71Q71 75 60 75Q49 75 49 64Z", "#fff", ` stroke="${ENCRE}" stroke-width="2.4" stroke-linejoin="round"`),
    petite: () => `<ellipse cx="60" cy="68" rx="3.4" ry="4" fill="${ENCRE}"/>`,
    moue: () => trait("M52 69Q60 65 68 69"),
    langue: () => trait("M51 65Q60 73 69 65") + P("M57 69.5H65V73Q65 77 61 77Q57 77 57 73Z", "#ff7b9c", ` stroke="${ENCRE}" stroke-width="1.6" stroke-linejoin="round"`),
  };
  // Sous les yeux (le masque laisse voir les yeux), puis par-dessus (lunettes, cache-œil, moustache).
  const SOUS_YEUX = {
    masque: () => P("M31 46Q60 39 89 46V57Q74 64 60 57Q46 64 31 57Z", "#e23b4e") + P("M31 53.5V57Q46 64 60 57Q74 64 89 57V53.5Q74 60.5 60 53.5Q46 60.5 31 53.5Z", "#b02537"),
  };
  const ETOILE5 = (x, y, r, q) => "M" + Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + i * Math.PI / 5, d = i % 2 ? q : r; return (x + d * Math.cos(a)).toFixed(1) + " " + (y + d * Math.sin(a)).toFixed(1); }).join("L") + "Z";
  const LUNETTES = {
    aucune: () => "", masque: () => "",
    cache: () => `<path d="M30.5 39L89.5 60" fill="none" stroke="${NOIR}" stroke-width="2.4" stroke-linecap="round"/>` + P("M62.5 45.5H81.5Q82.5 60.5 72 61.5Q61.5 60.5 62.5 45.5Z", NOIR),
    moustache: () => P("M60 62Q54 56.5 45 60.5Q49 67.5 60 64Q71 67.5 75 60.5Q66 56.5 60 62Z", NOIR),
    rondes: () => [48, 72].map(x => `<circle cx="${x}" cy="52" r="9.2" fill="rgba(255,255,255,.3)" stroke="${ENCRE}" stroke-width="2.8"/>`).join("") + trait("M57.2 52H62.8", 2.8) + trait("M38.8 52H31", 2.8) + trait("M81.2 52H89", 2.8),
    carrees: () => [38.5, 62.5].map(x => `<rect x="${x}" y="43.5" width="19" height="16" rx="4.5" fill="rgba(255,255,255,.3)" stroke="${ENCRE}" stroke-width="2.8"/>`).join("") + trait("M57.5 51H62.5", 2.8) + trait("M38.5 50H31", 2.8) + trait("M81.5 50H89", 2.8),
    soleil: () => P("M37 46H58Q59 60 48 60Q37 60 37 46Z", ENCRE) + P("M62 46H83Q83 60 72 60Q61 60 62 46Z", ENCRE) + trait("M57 48H63", 3) + trait("M37 47H31", 2.8) + trait("M83 47H89", 2.8)
      + `<path d="M41 49.5H47" stroke="#fff" stroke-opacity=".55" stroke-width="2" stroke-linecap="round"/><path d="M66 49.5H72" stroke="#fff" stroke-opacity=".55" stroke-width="2" stroke-linecap="round"/>`,
    etoiles: () => [47, 73].map(x => P(ETOILE5(x, 52, 13.5, 6.6), "#ff5da8", ` stroke="#ffd23f" stroke-width="2.6" stroke-linejoin="round"`) + `<path d="M${x - 4} 48.500L${x - 1} 46" stroke="#fff" stroke-opacity=".85" stroke-width="2" stroke-linecap="round"/>`).join("") + `<path d="M58 51H62" stroke="#ffd23f" stroke-width="3"/>`,
    inventeur: () => `<rect x="29" y="47" width="62" height="8" fill="#5a3a22"/>` + [47, 73].map(x => `<circle cx="${x}" cy="51" r="12" fill="#c4875a" stroke="#74472a" stroke-width="2"/><circle cx="${x}" cy="51" r="8" fill="#8fe3f0" stroke="#74472a" stroke-width="1.6"/><path d="M${x - 5} 50Q${x - 4} 46 ${x} 45" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/><circle cx="${x + 1}" cy="52.5" r="2.8" fill="${ENCRE}"/>`).join("") + `<rect x="57" y="48" width="6" height="5" rx="2" fill="#ffd23f"/>`,
    monocle: () => `<circle cx="72" cy="52" r="10" fill="rgba(255,255,255,.32)" stroke="#e0a800" stroke-width="3"/><path d="M80.5 57.5Q90 68 85 84" fill="none" stroke="#e0a800" stroke-width="1.8" stroke-linecap="round"/>`,
  };
  const CHAPEAU = {
    aucun: () => "",
    noeud: () => P("M77 22L64 14V30Z", "#ff5d8f") + P("M77 22L90 14V30Z", "#ff5d8f") + `<circle cx="77" cy="22" r="4.6" fill="#d93a70"/>`,
    bandeau: () => `<rect x="27" y="30" width="66" height="8.5" rx="4" fill="#36c76a"/>` + P("M91 32L101 26V37Z", "#36c76a") + P("M91 36L100 44L94 46Z", "#1f8a47"),
    bonnet: () => P("M27 37Q27 11 60 11Q93 11 93 37Z", "#ff5d6c") + `<rect x="24" y="30" width="72" height="12" rx="6" fill="#fff"/><circle cx="60" cy="11" r="6" fill="#fff"/>`,
    diademe: () => P("M41 34L44 21L52 29.5L60 15L68 29.5L76 21L79 34Z", "#f4f0ff", ` stroke="#b4a9df" stroke-width="2" stroke-linejoin="round"`) + `<circle cx="60" cy="27.5" r="3.4" fill="#ff5d8f"/><circle cx="46.5" cy="30" r="1.7" fill="#5cb6f7"/><circle cx="73.5" cy="30" r="1.7" fill="#5cb6f7"/>`,
    tricorne: () => P("M19 38Q22 17 60 13Q98 17 101 38Q80 28 60 31Q40 28 19 38Z", NOIR) + `<path d="M21.5 35.5Q40 25.5 60 28.5Q80 25.5 98.5 35.5" fill="none" stroke="#ffd23f" stroke-width="2" stroke-linecap="round"/><circle cx="60" cy="20.5" r="4.2" fill="#fff8ea"/><circle cx="58.4" cy="20" r="1" fill="${NOIR}"/><circle cx="61.6" cy="20" r="1" fill="${NOIR}"/>`,
    pointu: () => P("M36 35Q52 22 66 4Q74 22 84 35Z", "#5237c2") + `<ellipse cx="60" cy="35" rx="41" ry="7.5" fill="#3a2f8f"/>` + P("M38.5 33.5Q60 39 81.5 33.5L79.5 29.5Q60 34 40.5 29.5Z", "#ffd23f") + etoile(62, 19, 4.2, "#ffe38a") + etoile(52, 27, 2.2, "#ffe38a"),
    bulle: () => `<circle cx="60" cy="52" r="41" fill="#fff" fill-opacity=".16" stroke="#f4f0ff" stroke-width="3.4"/><path d="M33 34Q41 21 55 17" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="3.4" stroke-linecap="round"/>`,
    casquette: () => P("M28 37Q28 13 60 13Q92 13 92 37Z", "#ffd23f") + P("M58 29H98Q107 30 106 35Q93 40 58 38Z", "#c99a00") + `<circle cx="60" cy="13" r="3.2" fill="#c99a00"/>`,
    explorateur: () => `<ellipse cx="60" cy="35" rx="45" ry="8.5" fill="#b98f55"/>` + P("M35 35Q35 8 60 8Q85 8 85 35Z", "#dcb97f") + P("M35.4 29H84.6L85 35H35Z", "#7a5230"),
    casque_audio: () => `<path d="M27 52V44Q27 15 60 15Q93 15 93 44V52" fill="none" stroke="${NOIR}" stroke-width="7" stroke-linecap="round"/><path d="M31 34Q37 18 57 16.5" fill="none" stroke="#fff" stroke-opacity=".4" stroke-width="2" stroke-linecap="round"/>`
      + deux(`<rect x="17" y="42" width="15" height="25" rx="7" fill="#ff5d8f"/><rect x="27" y="43" width="7" height="23" rx="3.5" fill="${NOIR}"/>`),
    laurier: () => deux([[31, 44, -78], [30, 35, -58], [34, 27, -36], [41, 20.5, -18], [50, 17, 4]].map(([x, y, a]) => `<g transform="rotate(${a} ${x} ${y})"><ellipse cx="${x}" cy="${y - 3.5}" rx="8" ry="3.7" fill="#ffd23f" stroke="#c99a00" stroke-width="1.3"/><ellipse cx="${x + 1}" cy="${y + 4}" rx="7" ry="3.3" fill="#f0b90b" stroke="#c99a00" stroke-width="1.3"/></g>`).join("")) + `<circle cx="60" cy="18" r="4.2" fill="#ff5d6c" stroke="#c43645" stroke-width="1.4"/>`,
    haut_de_forme: () => P("M39 34L36 9Q60 4 84 9L81 34Z", NOIR) + P("M38.3 27L37.6 21Q60 25 82.4 21L81.7 27Q60 31 38.3 27Z", "#c43645") + `<ellipse cx="60" cy="34" rx="36" ry="6" fill="#453a66"/><path d="M42 13L43.5 19" stroke="#fff" stroke-opacity=".35" stroke-width="3" stroke-linecap="round"/>`,
    tour: () => P("M39 23V12H47V16.500H56V12H64V16.500H73V12H81V23L78 27V33H42V27Z", "#f4f0ff", ` stroke="#8d82c4" stroke-width="2" stroke-linejoin="round"`) + `<path d="M40 23H80" stroke="#8d82c4" stroke-width="2"/><rect x="33" y="31" width="54" height="8" rx="3.5" fill="#d8d0f5" stroke="#8d82c4" stroke-width="2"/><rect x="57" y="25" width="6" height="6.5" rx="3" fill="#8d82c4"/>`,
    ampoule: () => `<path d="M34 15L28 12M34 24L27 26M86 15L92 12M86 24L93 26" stroke="#ffd23f" stroke-width="3" stroke-linecap="round"/><circle cx="60" cy="20.5" r="12.8" fill="#ffe98f" stroke="#c99a00" stroke-width="1.8"/><path d="M53 20L57 24L60 18L63 24L67 20" fill="none" stroke="#ff8a1f" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M50 15Q52 10 57 9" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/><rect x="51" y="30" width="18" height="8" rx="2.5" fill="#8c94a8"/><path d="M51 34H69" stroke="#5f667a" stroke-width="1.6"/>`,
    casque_aile: () => P("M31 39Q30 13 60 13Q90 13 89 39Q60 30 31 39Z", "#ffd23f", ` stroke="#c99a00" stroke-width="1.8" stroke-linejoin="round"`) + P("M56 13.5H64V33L60 45L56 33Z", "#f0b90b", ` stroke="#c99a00" stroke-width="1.6" stroke-linejoin="round"`) + `<circle cx="60" cy="25" r="3.6" fill="#5cb6f7" stroke="#2273b8" stroke-width="1.2"/>`
      + deux(P("M39 44Q22 46 15 33Q21 34 24 32Q19 29 19 23Q25 26 29 25Q26 21 27 17Q40 24 43 38Z", "#fff", ` stroke="#9d92cc" stroke-width="1.8" stroke-linejoin="round"`) + `<path d="M24 32Q30 36 38 37M29 25Q33 30 39 32" fill="none" stroke="#9d92cc" stroke-width="1.6" stroke-linecap="round"/><circle cx="39" cy="40" r="3" fill="#c99a00"/>`),
    flammes: () => P("M31 38Q22 27 29 16Q34 19 36 24Q37 14 46 9Q47 16 51 20Q53 12 60 6.500Q67 12 69 20Q73 16 74 9Q83 14 84 24Q86 19 91 16Q98 27 89 38Z", "#ff5d2e") + P("M36 38Q31 29 35 22Q39 25 41 29Q43 19 49 16Q50 22 54 25Q55 16 60 12Q65 16 66 25Q70 22 71 16Q77 19 79 29Q81 25 85 22Q89 29 84 38Z", "#ffb02e") + P("M46 38Q44 32 48 28Q51 30 53 33Q55 26 60 22Q65 26 67 33Q69 30 72 28Q76 32 74 38Z", "#fff3a8")
      + `<rect x="29" y="32" width="62" height="8.5" rx="3" fill="#ffd23f" stroke="#c99a00" stroke-width="1.8"/>` + [42, 60, 78].map((x, i) => P(`M${x} 33L${x + 3.4} 36.300L${x} 39.600L${x - 3.4} 36.300Z`, ["#5cb6f7", "#ff5d8f", "#36c76a"][i])).join(""),
    couronne: () => P("M34 37L29 13L45 25L60 8L75 25L91 13L86 37Z", "#ffd23f", ` stroke="#c99a00" stroke-width="2.4" stroke-linejoin="round"`)
      + `<rect x="33" y="31" width="54" height="8" rx="2.5" fill="#f0b90b" stroke="#c99a00" stroke-width="1.6"/><circle cx="60" cy="35" r="2.8" fill="#ff5d6c"/><circle cx="45" cy="35" r="2.4" fill="#5cb6f7"/><circle cx="75" cy="35" r="2.4" fill="#36c76a"/>`,
  };

  let compteur = 0;
  // svg(personnage, { taille, niveau, titre }) → texte SVG. « niveau » retire les objets que le joueur n'a pas.
  function svg(a, opts) {
    const o = opts || {}, p = normaliser(a, o.niveau == null ? null : o.niveau);
    const taille = o.taille || 96, id = "qav" + (++compteur);
    const tuile = option("tuile", p.tuile), cheveux = option("cheveux", p.cheveux).c, tenue = option("tenue", p.tenue), fond = option("fond", p.fond).c;
    const derriere = COIFFURE_DERRIERE[p.coiffure], devant = COIFFURE_DEVANT[p.coiffure];
    const cape = COSTUME_DERRIERE[p.costume], oreilles = ESPECE_DERRIERE[p.espece], museau = ESPECE_DEVANT[p.espece], sousYeux = SOUS_YEUX[p.lunettes];
    const titre = o.titre ? ` role="img" aria-label="${String(o.titre).replace(/[&<>"]/g, "")}"` : ` aria-hidden="true"`;
    return `<svg class="avatar-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="${taille}" height="${taille}"${titre} focusable="false">`
      + `<defs><clipPath id="${id}"><circle cx="60" cy="60" r="60"/></clipPath><clipPath id="${id}b"><path d="${BUSTE}"/></clipPath></defs><g clip-path="url(#${id})">`
      + `<rect width="120" height="120" fill="${fond}"/><circle cx="96" cy="20" r="34" fill="#fff" fill-opacity="${FOND[p.fond] ? 0 : .22}"/>` + (FOND[p.fond] ? FOND[p.fond]() : "")
      + `<g transform="translate(60 68) scale(1.08) translate(-60 -68)">`
      + (cape ? cape(tenue) : "")
      + (derriere ? P(derriere, cheveux) : "") // cheveux longs : derrière les épaules
      + COSTUME[p.costume](tenue, id + "b")
      + (oreilles ? oreilles(tuile) : "")
      + `<rect x="30" y="31" width="60" height="54" rx="15" fill="${tuile.e}"/><rect x="30" y="26" width="60" height="54" rx="15" fill="${tuile.c}"/>`
      + `<circle cx="39" cy="62" r="4.6" fill="#ff5d8f" fill-opacity=".38"/><circle cx="81" cy="62" r="4.6" fill="#ff5d8f" fill-opacity=".38"/>`
      + (museau ? museau(tuile) : "") + (sousYeux ? sousYeux() : "")
      + YEUX[p.yeux]() + BOUCHE[p.bouche]()
      + (devant ? devant(cheveux) : "")
      + LUNETTES[p.lunettes]() + CHAPEAU[p.chapeau]()
      + `</g></g></svg>`;
  }

  window.QuotidienAvatar = { CATALOGUE, PARTIES, DEGUISEMENTS, option, debloquee, objetsDuNiveau, prochainObjet, normaliser, auHasard, parDefaut, lire, enregistrer, estChoisi, reinitialiser, svg };
})();
