// Joueur automatique de « Passe-couleur », pour les tests : il prouve qu'un parcours se termine, et mesure en combien de
// temps. Toutes les 5 images (1/12 s), il essaie « je touche » et « je ne touche pas » sur 7 décisions d'avance (0,6 s),
// écarte les suites qui finissent en choc et garde celle qui monte le plus haut. Il n'est pas dans le jeu : les tests de
// parcours le glissent dans la page (window.QuotidienCouleurPilote) pour jouer à la place des doigts.
const PAS = 5, PROFONDEUR = 7;
const copie = (e) => Object.assign({}, e);
// Depuis e, « saut » décide de l'image qui vient ; puis la meilleure hauteur atteignable en « reste » décisions de plus.
// -1 : tout finit en choc. Arriver vaut plus que tout.
function essai(PC, P, e, saut, reste) {
  const f = copie(e);
  for (let k = 0; k < PAS; k++) { const ev = PC.pas(P, f, saut && k === 0); if (ev === "choc") return -1; if (ev === "arrivee") return 1e9; }
  return reste ? Math.max(essai(PC, P, f, true, reste - 1), essai(PC, P, f, false, reste - 1)) : f.y;
}
// Faut-il toucher l'écran à cette image ? À égalité (l'arrivée est à portée des deux façons), il monte.
function decider(PC, P, E) {
  if (E.gel || E.fini || E.tic % PAS) return false;
  return essai(PC, P, E, true, PROFONDEUR - 1) >= essai(PC, P, E, false, PROFONDEUR - 1);
}
function jouer(PC, P, limiteSecondes) {
  const E = PC.nouvelEtat(P), max = Math.round(limiteSecondes * 60);
  while (!E.fini && E.tic < max) PC.pas(P, E, decider(PC, P, E));
  return { fini: E.fini, secondes: E.tic / 60, chutes: E.chutes, haut: E.haut };
}
module.exports = { jouer, decider };
