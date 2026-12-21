"""Vérifie la banque du mini-jeu « Petit bac » (bac.json).

Contrôles bloquants :
- version entière ; lettres du jeu : majuscules sans accent, distinctes, au moins 12 ;
- familles (rubriques d'affichage des thèmes) : identifiant unique et nom ;
- thèmes : identifiant unique, nom, icône et famille existante ; au moins 5 catégories par thème (une manche en compte 5) ;
- catégories : identifiant unique (minuscules, chiffres, « _ », 24 caractères au plus), nom unique de 3 à 60 caractères,
  thème existant ; « sauf » = lettres du jeu, distinctes, où la catégorie n'a pas assez de réponses connues ;
  il doit rester au moins 8 lettres jouables par catégorie ;
- « vedettes » (colonnes proposées en premier dans un salon) et « defaut » (colonnes jouées si le salon n'a rien choisi) :
  catégories existantes, distinctes ; les colonnes par défaut gardent au moins 12 lettres communes ;
- tirage : pour chaque thème seul et pour le mélange, 2 000 manches tirées par le moteur (bac.js, via Node) doivent toutes
  avoir 5 catégories distinctes et au moins 3 lettres communes ; ce contrôle est fait par tests/test_bac.js.
Le contrôle automatique ne remplace pas la relecture : « sauf » est un jugement éditorial (au moins deux ou trois réponses
connues de tous pour chaque lettre gardée). En cas de doute, retirer la lettre.

Usage : python3 verifier_bac.py [fichier]   (par défaut bac.json)"""
import json, re, sys
from collections import Counter

def main():
    chemin = sys.argv[1] if len(sys.argv) > 1 else "bac.json"
    d = json.load(open(chemin, encoding="utf-8"))
    err = []
    if not isinstance(d.get("version"), int): err.append("version manquante")
    lettres = d.get("lettres", "")
    if not re.fullmatch(r"[A-Z]{12,26}", lettres) or len(set(lettres)) != len(lettres): err.append("lettres : majuscules distinctes, 12 au moins")
    themes = d.get("themes", [])
    for k, n in Counter(t.get("id") for t in themes).items():
        if n > 1: err.append(f"thème en double : {k}")
    for t in themes:
        if not re.fullmatch(r"[a-z0-9_]{2,24}", t.get("id", "")) or not t.get("nom") or not t.get("icone"): err.append(f"thème incomplet : {t}")
    familles = d.get("familles", [])
    ids_f = [f.get("id") for f in familles]
    if not familles or len(set(ids_f)) != len(ids_f) or any(not f.get("id") or not f.get("nom") for f in familles): err.append("familles : identifiant unique et nom")
    for t in themes:
        if t.get("famille") not in ids_f: err.append(f"thème {t.get('id')} : famille inconnue ({t.get('famille')})")
    for f in ids_f:
        if not any(t.get("famille") == f for t in themes): err.append(f"famille sans thème : {f}")
    ids_t = {t.get("id") for t in themes}
    cats = d.get("categories", [])
    for k, n in Counter(c.get("id") for c in cats).items():
        if n > 1: err.append(f"catégorie en double : {k}")
    for k, n in Counter(c.get("nom", "").lower() for c in cats).items():
        if n > 1: err.append(f"nom de catégorie en double : {k}")
    for c in cats:
        i = c.get("id", "?")
        if not re.fullmatch(r"[a-z0-9_]{2,24}", i): err.append(f"{i} : identifiant invalide")
        if not 3 <= len(c.get("nom", "")) <= 60 or re.search(r'[<>&"]', c.get("nom", "")): err.append(f"{i} : nom de 3 à 60 caractères, sans < > & \"")
        if c.get("theme") not in ids_t: err.append(f"{i} : thème inconnu ({c.get('theme')})")
        sauf = c.get("sauf", "")
        if len(set(sauf)) != len(sauf) or any(x not in lettres for x in sauf): err.append(f"{i} : « sauf » doit contenir des lettres du jeu, distinctes")
        if len(lettres) - len(sauf) < 8: err.append(f"{i} : moins de 8 lettres jouables")
    for t in themes:
        n = sum(1 for c in cats if c.get("theme") == t.get("id"))
        if n < 5: err.append(f"thème {t.get('id')} : {n} catégories (5 au moins)")
    # Colonnes proposées en premier (« vedettes ») et colonnes jouées quand le salon n'a rien choisi (« defaut »).
    ids_c = {c.get("id") for c in cats}
    for cle, mini, maxi in (("vedettes", 8, 30), ("defaut", 3, 8)):
        liste = d.get(cle, [])
        if not isinstance(liste, list) or not mini <= len(liste) <= maxi or len(set(liste)) != len(liste): err.append(f"{cle} : de {mini} à {maxi} identifiants distincts")
        for i in liste:
            if i not in ids_c: err.append(f"{cle} : catégorie inconnue ({i})")
    communes = [l for l in lettres if all(l not in c.get("sauf", "") for c in cats if c.get("id") in d.get("defaut", []))]
    if len(communes) < 12: err.append(f"defaut : {len(communes)} lettres communes seulement (12 au moins)")
    if err:
        print("ERREURS :"); [print(" -", e) for e in err]; sys.exit(1)
    print(f"OK : {len(cats)} catégories en {len(themes)} thèmes et {len(familles)} familles, lettres {lettres}")
    for f in familles:
        print(f"  {f['nom']} : " + ", ".join(f"{t['icone']} {t['nom']} ({sum(1 for c in cats if c['theme'] == t['id'])})" for t in themes if t["famille"] == f["id"]))

if __name__ == "__main__":
    main()
