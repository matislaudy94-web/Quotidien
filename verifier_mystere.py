"""Vérifie la banque du mini-jeu « Le mot mystère » (mystere.json).

Contrôles bloquants :
- version entière ; « depart » est une date AAAA-MM-JJ ;
- chaque mot (du jour ou libre) : en MAJUSCULES, des lettres seulement, 5 à 7 lettres une fois les accents retirés
  (É = E, Œ = OE) ; aucun mot en double, ni dans une liste ni d'une liste à l'autre (un mot libre ne doit jamais
  dévoiler un mot du calendrier) ;
- chaque mot est connu du dictionnaire des propositions (mystere_mots.js) ou déclaré dans « ajouts » : une faute de
  frappe dans un mot à trouver le rendrait introuvable ;
- chaque indice : une phrase de 12 à 80 caractères, terminée par un point, qui ne contient ni le mot ni un mot de la
  même famille (mêmes 5 premières lettres) ;
- « ajouts » : MAJUSCULES sans accent, 5 à 7 lettres ;
- assez de mots : au moins 30 mots du jour et 20 mots libres, et les trois longueurs présentes au calendrier.
Avertissements (non bloquants) : ajout déjà présent dans le dictionnaire, deux mots du jour de suite qui commencent par
la même lettre.
Le contrôle automatique ne remplace pas la relecture humaine : un mot à trouver doit être courant, au singulier (ou à
l'infinitif), et son indice doit aider sans donner la réponse.

Usage : python3 verifier_mystere.py [fichier]   (par défaut mystere.json)"""
import datetime, json, os, re, sys, unicodedata
from collections import Counter

LONGUEURS = (5, 6, 7)

def normaliser(t):
    t = t.replace("œ", "oe").replace("Œ", "OE").replace("æ", "ae").replace("Æ", "AE")
    return "".join(c for c in unicodedata.normalize("NFD", t) if unicodedata.category(c) != "Mn").upper()

def lire_dictionnaire(racine):
    """Lit mystere_mots.js sans l'exécuter : { longueur: ensemble de mots }."""
    texte = open(os.path.join(racine, "mystere_mots.js"), encoding="utf-8").read()
    dico = {}
    for L, mots in re.findall(r'^\s*(\d): "([A-Z]*)",$', texte, re.M):
        L = int(L)
        if len(mots) % L: raise SystemExit(f"mystere_mots.js : la liste des mots de {L} lettres est abîmée")
        dico[L] = {mots[i:i + L] for i in range(0, len(mots), L)}
        if "".join(sorted(dico[L])) != mots: raise SystemExit(f"mystere_mots.js : les mots de {L} lettres ne sont pas triés (la recherche du moteur échouerait)")
    return dico

def main():
    chemin = sys.argv[1] if len(sys.argv) > 1 else "mystere.json"
    racine = os.path.dirname(os.path.abspath(__file__))
    dico = lire_dictionnaire(racine)
    d = json.load(open(chemin, encoding="utf-8"))
    err, avert = [], []
    if not isinstance(d.get("version"), int): err.append("version manquante")
    try: depart = datetime.date.fromisoformat(d.get("depart", ""))
    except ValueError: depart = None; err.append("« depart » n'est pas une date AAAA-MM-JJ")
    for L in LONGUEURS:
        if not dico.get(L): err.append(f"mystere_mots.js : aucun mot de {L} lettres")
    ajouts = d.get("ajouts", [])
    for a in ajouts:
        if not re.fullmatch(r"[A-Z]{5,7}", str(a)): err.append(f"ajout « {a} » : MAJUSCULES sans accent, 5 à 7 lettres")
        elif a in dico.get(len(a), ()): avert.append(f"ajout « {a} » déjà dans le dictionnaire")
    for a, n in Counter(ajouts).items():
        if n > 1: err.append(f"ajout en double : {a}")
    connus = set(ajouts)
    vus = {}
    for liste in ("jour", "libres"):
        for rang, e in enumerate(d.get(liste, []), 1):
            mot, indice = str(e.get("mot", "")), str(e.get("indice", ""))
            ou = f"{liste} n° {rang} ({mot})"
            n = normaliser(mot)
            if mot != mot.upper() or not re.fullmatch(r"[A-Z]+", n) or " " in mot: err.append(f"{ou} : MAJUSCULES et lettres seulement")
            if len(n) not in LONGUEURS: err.append(f"{ou} : {len(n)} lettres (5 à 7 attendues)")
            if n in vus: err.append(f"{ou} : déjà utilisé ({vus[n]})")
            vus.setdefault(n, ou)
            if n not in dico.get(len(n), ()) and n not in connus: err.append(f"{ou} : absent du dictionnaire et des ajouts (faute de frappe ?)")
            if not (12 <= len(indice) <= 80): err.append(f"{ou} : indice de {len(indice)} caractères (12 à 80)")
            if not indice.endswith("."): err.append(f"{ou} : l'indice doit finir par un point")
            ni = normaliser(indice)
            if n in re.sub(r"[^A-Z]", "", ni): err.append(f"{ou} : l'indice contient le mot")
            for w in re.findall(r"[A-Z]+", ni):
                if len(w) >= 5 and w[:5] == n[:5]: err.append(f"{ou} : l'indice contient « {w} », de la même famille")
    jour, libres = d.get("jour", []), d.get("libres", [])
    if len(jour) < 30: err.append(f"{len(jour)} mots du jour (au moins 30)")
    if len(libres) < 20: err.append(f"{len(libres)} mots libres (au moins 20)")
    lj = Counter(len(normaliser(e.get("mot", ""))) for e in jour)
    for L in LONGUEURS:
        if not lj[L]: err.append(f"aucun mot du jour de {L} lettres")
    for a, b in zip(jour, jour[1:]):
        if normaliser(a.get("mot", ""))[:1] == normaliser(b.get("mot", ""))[:1]: avert.append(f"{a.get('mot')} puis {b.get('mot')} : deux jours de suite la même initiale")
    ll = Counter(len(normaliser(e.get("mot", ""))) for e in libres)
    print(f"{len(jour)} mots du jour (version {d.get('version')}) : {dict(sorted(lj.items()))} ; {len(libres)} mots libres : {dict(sorted(ll.items()))} ; {len(ajouts)} ajouts")
    if depart and jour:
        fin = depart + datetime.timedelta(days=len(jour) - 1)
        print(f"Calendrier : du {depart.strftime('%d/%m/%Y')} au {fin.strftime('%d/%m/%Y')}, puis il recommence au premier mot.")
    for x in avert: print("AVERTISSEMENT", x)
    for x in err: print("ERREUR", x)
    if err: sys.exit(1)
    print("Banque du mot mystère : OK.")

if __name__ == "__main__":
    main()
