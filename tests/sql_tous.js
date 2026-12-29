// Les fichiers SQL des amis et de leurs jeux, dans l'ordre où la base en ligne les a reçus. Un test qui veut la base telle
// qu'elle est aujourd'hui (règles et vues redéfinies par les derniers fichiers) les joue tous :
//   for (const f of require("./sql_tous.js").FICHIERS) await db.exec(lire(f));
// Un nouveau fichier SQL qui touche à ces jeux s'ajoute à la fin.
exports.FICHIERS = ["2026-12-21_petit_bac.sql", "2026-12-22_petit_bac_reponses_proches.sql", "2026-12-21_amis_petits_chevaux.sql", "2026-12-22_conversations.sql", "2026-12-22_parties_abandonnees.sql",
  "2026-12-22_puissance4.sql", "2026-12-22_derniere_carte.sql", "2026-12-22_echecs.sql", "2026-12-22_bataille_navale.sql", "2026-12-23_dames.sql", "2026-12-23_passe_couleur.sql", "2026-12-23_yams.sql",
  "2026-12-23_szpaki.sql", "2026-12-23_bataille.sql", "2026-12-24_revanche_acceptee.sql", "2026-12-25_faux_semblant.sql", "2026-12-26_coup_de_crayon.sql", "2026-12-27_regles_navale_szpaki_bataille.sql",
  "2026-12-27_poker.sql", "2026-12-27_premier_joueur.sql", "2026-12-27_quiz_eclair.sql", "2026-12-28_ou_ca.sql", "2026-12-28_crayon_manches.sql", "2026-12-29_retour_en_partie.sql",
  "2026-12-29_lancer_sans_hote.sql"];
