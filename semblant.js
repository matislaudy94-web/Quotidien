// Moteur du jeu « Faux-semblant » : règles communes au téléphone et au serveur. Aucun affichage ici (voir jeux/semblant.js).
//
// Trois à dix joueurs. Les Initiés ont tous le même mot, le Décalé un mot proche, le Sans-Mot rien. On donne un indice
// chacun, on discute, on vote. C'est le serveur qui tire les mots et les rôles, compte les votes et les points
// (sql/2026-12-25_faux_semblant.sql) : un téléphone ne connaît que son propre mot, et rien d'autre ici ne le révèle.
// Ce fichier ne garde que ce que l'écran calcule aussi : la répartition des rôles et le contrôle d'un indice, prévenu
// avant l'envoi. Mêmes règles que _fx_repartition et _fx_refus, comparées par tests/test_semblant_sql.js.
// À charger après bac.js, qui fournit la lecture des mots (accents, majuscules, articles).
(function (G) {
  "use strict";
  const BAC = G.QuotidienBac;
  const MIN = 3, MAX = 10, MAX_INDICE = 30, MOTS_INDICE = 4, MAX_MESSAGE = 140, MANCHES = [1, 3, 5, 10];
  const INITIE = 0, DECALE = 1, SANSMOT = 2;
  const ROLES = [{ nom: "Initié", pluriel: "Initiés", points: 2 }, { nom: "Décalé", pluriel: "Décalés", points: 10 }, { nom: "Sans-Mot", pluriel: "Sans-Mot", points: 6 }];
  const NIVEAUX = [{ id: 0, nom: "Tous" }, { id: 1, nom: "Facile" }, { id: 2, nom: "Moyen" }, { id: 3, nom: "Corsé" }];
  // [Initiés, Décalés, Sans-Mot] conseillés, de 3 à 10 joueurs.
  const CONSEIL = { 3: [2, 1, 0], 4: [3, 1, 0], 5: [3, 1, 1], 6: [4, 1, 1], 7: [4, 2, 1], 8: [5, 2, 1], 9: [6, 2, 1], 10: [6, 3, 1] };

  // Au moins un infiltré (Décalé ou Sans-Mot), et toujours plus d'Initiés que d'infiltrés.
  const possible = (n, d, s) => Number.isInteger(d) && Number.isInteger(s) && d >= 0 && s >= 0 && d + s >= 1 && n - d - s > d + s;
  const repartition = (n, d, s) => possible(n, d, s) ? [n - d - s, d, s] : (CONSEIL[n] || CONSEIL[MIN]).slice();
  function repartitions(n) { const l = []; for (let s = 0; s < n; s++) for (let d = 0; d < n; d++) if (possible(n, d, s)) l.push([n - d - s, d, s]); return l; }

  // Un texte sans accents, majuscules ni pluriel, mot par mot ; sa clé, sans article ni espace.
  const tige = (t) => BAC.norme(t).split(" ").map(m => m.replace(/^(.{3,})[sx]$/, "$1")).join(" ");
  const cle = (t) => tige(BAC.sansArticle(BAC.norme(t))).replace(/ /g, "");
  // Dès 4 lettres, le mot est reconnu où qu'il soit ; plus court, seulement en mot entier (« riz » ne gêne pas « horizon »).
  function contient(t, mot) {
    const m = BAC.norme(mot); if (!m) return false;
    return (m.replace(/ /g, "").length >= 4 && BAC.norme(t).includes(m)) || (" " + tige(t) + " ").includes(" " + tige(mot) + " ") || cle(t) === cle(mot);
  }
  // Pourquoi un indice est refusé : "vide", "long", "mot" (il contient mon mot), "deja" (déjà donné) ; null s'il est bon.
  function refus(t, mot, deja) {
    if (!cle(t)) return "vide";
    if (t.length > MAX_INDICE || BAC.norme(t).split(" ").length > MOTS_INDICE) return "long";
    if (contient(t, mot || "")) return "mot";
    return (deja || []).some(d => cle(d) === cle(t)) ? "deja" : null;
  }

  // ---------- Mémoire locale : salons ouverts sur cet appareil. Jamais de mot ni de rôle. ----------
  const cleMem = (profil) => "quotidien_semblant_" + profil;
  function memoire(profil) {
    let e = null; try { e = JSON.parse(localStorage.getItem(cleMem(profil))); } catch (x) {}
    return { salons: e && Array.isArray(e.salons) ? e.salons.filter(x => x && typeof x.code === "string") : [] };
  }
  const ecrire = (profil, f) => { const e = memoire(profil); f(e); try { localStorage.setItem(cleMem(profil), JSON.stringify(e)); } catch (x) {} return e; };
  const memoriserSalon = (profil, s) => ecrire(profil, e => { e.salons = [{ code: s.code, titre: s.titre || s.code }].concat(e.salons.filter(x => x.code !== s.code)).slice(0, 8); });
  const oublierSalon = (profil, code) => ecrire(profil, e => { e.salons = e.salons.filter(x => x.code !== code); });

  G.QuotidienSemblant = { MIN, MAX, MAX_INDICE, MAX_MESSAGE, MANCHES, INITIE, DECALE, SANSMOT, ROLES, NIVEAUX, CONSEIL, possible, repartition, repartitions, tige, cle, contient, refus, memoire, memoriserSalon, oublierSalon };
})(typeof window !== "undefined" ? window : globalThis);
