"""Régénère grilles.js (calendrier) et entrainement.js (mode entraînement) à partir des fichiers JSON.
À lancer après toute modification de grilles.json ou entrainement.json (après verifier_grilles.py)."""
import json, os
g = json.load(open("grilles.json"))
open("grilles.js", "w").write(
    "// Fichier généré depuis grilles.json par : python3 generer_grilles_js.py\n"
    "// Ne pas modifier à la main : modifier grilles.json, puis relancer le script.\n"
    "window.QUOTIDIEN_GRILLES = " + json.dumps(g, ensure_ascii=False, indent=1) + ";\n")
print("grilles.js régénéré :", len(g), "grilles")
if os.path.exists("entrainement.json"):
    e = json.load(open("entrainement.json"))
    open("entrainement.js", "w").write(
        "// Fichier généré depuis entrainement.json par : python3 generer_grilles_js.py\n"
        "// Banque d'entraînement, DISTINCTE du calendrier : aucun mot en commun (vérifié par verifier_grilles.py).\n"
        "window.QUOTIDIEN_ENTRAINEMENT = " + json.dumps(e, ensure_ascii=False, indent=1) + ";\n")
    print("entrainement.js régénéré :", len(e["grilles"]), "exercices,", len(e["chapitres"]), "chapitres")
if os.path.exists("defi.json"):
    d = json.load(open("defi.json"))
    open("defi_banque.js", "w").write(
        "// Fichier généré depuis defi.json par : python3 generer_grilles_js.py\n"
        "// Banque du Défi express : catégories, familles et incompatibilités (vérifiées par verifier_defi.py).\n"
        "window.QUOTIDIEN_DEFI = " + json.dumps(d, ensure_ascii=False, indent=1) + ";\n")
    print("defi_banque.js régénéré :", len(d["categories"]), "catégories,", sum(len(c["mots"]) for c in d["categories"]), "mots")
# Versions de rechange des grilles de démo (variantes.json) : vide si le fichier n'existe pas encore.
v = json.load(open("variantes.json")) if os.path.exists("variantes.json") else {}
open("variantes.js", "w").write(
    "// Fichier généré depuis variantes.json par : python3 generer_grilles_js.py\n"
    "// Versions de rechange des grilles de démo (2 par grille), vérifiées par verifier_variantes.py.\n"
    "window.QUOTIDIEN_VARIANTES = " + json.dumps(v, ensure_ascii=False, indent=1) + ";\n")
print("variantes.js régénéré :", sum(len(x) for x in v.values()), "versions de rechange")
# Mini-jeu « Le mot intrus » (intrus.json) : banque éditoriale vérifiée par verifier_intrus.py.
it = json.load(open("intrus.json")) if os.path.exists("intrus.json") else {"version": 0, "questions": []}
open("intrus_banque.js", "w").write(
    "// Fichier généré depuis intrus.json par : python3 generer_grilles_js.py\n"
    "// Banque du mini-jeu « Le mot intrus » (vérifiée par verifier_intrus.py, relue avant publication).\n"
    "window.QUOTIDIEN_INTRUS = " + json.dumps(it, ensure_ascii=False, indent=1) + ";\n")
print("intrus_banque.js régénéré :", len(it["questions"]), "questions (version", str(it.get("version")) + ")")
# Mini-jeu « Expression mystère » (expressions.json) : banque éditoriale vérifiée par verifier_expressions.py.
ex = json.load(open("expressions.json")) if os.path.exists("expressions.json") else {"version": 0, "expressions": []}
open("expressions_banque.js", "w").write(
    "// Fichier généré depuis expressions.json par : python3 generer_grilles_js.py\n"
    "// Banque du mini-jeu « Expression mystère » (vérifiée par verifier_expressions.py, relue avant publication).\n"
    "window.QUOTIDIEN_EXPRESSIONS = " + json.dumps(ex, ensure_ascii=False, indent=1) + ";\n")
print("expressions_banque.js régénéré :", len(ex["expressions"]), "expressions (version", str(ex.get("version")) + ")")
# Mini-jeu « Petit bac » (bac.json) : thèmes et catégories, vérifiés par verifier_bac.py. Aucune réponse n'est stockée :
# ce sont les joueurs qui valident les réponses entre eux.
bc = json.load(open("bac.json")) if os.path.exists("bac.json") else {"version": 0, "lettres": "", "themes": [], "categories": []}
open("bac_banque.js", "w").write(
    "// Fichier généré depuis bac.json par : python3 generer_grilles_js.py\n"
    "// Banque du mini-jeu « Petit bac » (vérifiée par verifier_bac.py).\n"
    "window.QUOTIDIEN_BAC = " + json.dumps(bc, ensure_ascii=False, indent=1) + ";\n")
print("bac_banque.js régénéré :", len(bc["categories"]), "catégories en", len(bc["themes"]), "thèmes (version", str(bc.get("version")) + ")")
# Mini-jeu « Le mot mystère » (mystere.json) : mots du jour, mots libres et leurs indices, vérifiés par verifier_mystere.py.
# Le dictionnaire des propositions acceptées (mystere_mots.js) est à part : voir generer_mystere_mots.py.
my = json.load(open("mystere.json")) if os.path.exists("mystere.json") else {"version": 0, "depart": "2026-12-23", "jour": [], "libres": [], "ajouts": []}
my.pop("_note", None)
open("mystere_banque.js", "w").write(
    "// Fichier généré depuis mystere.json par : python3 generer_grilles_js.py\n"
    "// Banque du mini-jeu « Le mot mystère » (vérifiée par verifier_mystere.py, relue avant publication).\n"
    "window.QUOTIDIEN_MYSTERE = " + json.dumps(my, ensure_ascii=False, indent=1) + ";\n")
print("mystere_banque.js régénéré :", len(my["jour"]), "mots du jour,", len(my["libres"]), "mots libres (version", str(my.get("version")) + ")")
# Mini-jeu « Mots cachés » (caches.json) : thèmes et questions (un mot court caché dans un mot long), vérifiés par
# verifier_caches.py. Les lexiques de contrôle (caches_lexiques.json) ne servent qu'au vérificateur : le jeu ne les charge pas.
mc = json.load(open("caches.json")) if os.path.exists("caches.json") else {"version": 0, "themes": [], "questions": []}
mc.pop("_note", None)
open("caches_banque.js", "w").write(
    "// Fichier généré depuis caches.json par : python3 generer_grilles_js.py\n"
    "// Banque du mini-jeu « Mots cachés » (vérifiée par verifier_caches.py, relue avant publication).\n"
    "window.QUOTIDIEN_CACHES = " + json.dumps(mc, ensure_ascii=False, indent=1) + ";\n")
print("caches_banque.js régénéré :", len(mc["questions"]), "questions en", len(mc["themes"]), "thèmes (version", str(mc.get("version")) + ")")
