"""Vérifie la banque du mini-jeu « Mots cachés » (caches.json) avec ses lexiques (caches_lexiques.json).

Le jeu : un mot est affiché, un mot plus court d'un thème annoncé (un animal, un pays…) s'y cache, lettre par lettre.
Règle des accents : ils ne comptent pas (É = E, Ç = C). Ni « œ » ni « æ », ni trait d'union, ni apostrophe.

Contrôles bloquants :
- version entière ; identifiants uniques « cNNN » ; thème connu, avec sa question et son nom ;
- le mot (5 à 12 lettres) et le mot caché (3 à 8 lettres, au moins 2 de moins que le mot) sont en MAJUSCULES ;
- le mot caché apparaît lettre par lettre dans le mot, UNE seule fois ;
- le mot caché figure dans le lexique de son thème, écrit de la même façon (accents compris) ;
- aucun AUTRE mot du lexique du thème n'apparaît dans le mot (même à l'intérieur du mot caché) : une seule réponse
  possible. Les lexiques sont larges exprès : ils contiennent tout ce qu'un joueur pourrait prendre pour une réponse ;
- le mot n'est pas lui-même dans le lexique du thème, ni un simple pluriel ou féminin du mot caché ;
- la difficulté annoncée est celle que donne la règle (fonction difficulte ci-dessous) ;
- aucun mot utilisé deux fois ; un même mot caché au plus 3 fois par thème ;
- aucun mot du calendrier du test (grilles.json) : le mini-jeu ne doit pas aider à résoudre une grille future ;
- note facultative : une phrase de 150 caractères au plus ;
- de quoi composer plusieurs séries (au moins 12 questions par difficulté) ; au moins 5 questions par thème ;
- mode « La grille » : chaque thème a sa liste « mots » (les mots à cacher dans un carré de lettres) : 18 mots au moins,
  de 3 à 8 lettres, en MAJUSCULES, sans doublon, tous présents dans le lexique du thème ; assez de mots de 4 à 7 lettres
  (12 au moins) pour que deux grilles de suite ne se ressemblent pas. Les grilles elles-mêmes sont fabriquées par
  caches.js au moment de jouer, et contrôlées là (voir tests/test_caches.js).
- mode « des indices » de la grille : chaque mot a son indice (champ « indices » du thème), de 40 caractères au plus,
  sans le mot lui-même et jamais deux fois le même dans un thème.
Contrôle facultatif : avec « --liste chemin/index.json » (la liste « an-array-of-french-words », voir
generer_mystere_mots.py), chaque mot et chaque mot caché doit exister dans cette liste (sauf les mots cachés des
thèmes marqués « noms_propres » : villes et pays).
Le contrôle automatique ne remplace pas la relecture humaine : le mot caché ne doit pas être de la même famille que le
mot qui le cache (CHAT dans CHATON), et doit être connu de tous ou expliqué par une note.

Usage : python3 verifier_caches.py [caches.json] [--liste chemin/index.json]"""
import json, sys, os, re, unicodedata
from collections import Counter

LETTRES = "A-ZÀÂÄÇÉÈÊËÎÏÔÖÙÛÜ"

def sans_accents(t):
    t = t.replace("œ", "oe").replace("Œ", "OE").replace("æ", "ae").replace("Æ", "AE")
    return "".join(c for c in unicodedata.normalize("NFD", t) if unicodedata.category(c) != "Mn").upper()

def difficulte(mot, cache):
    """Facile : un mot caché d'au moins 4 lettres, au début ou à la fin. Moyen : 3 lettres au début ou à la fin, ou un
    mot caché au milieu d'un mot de 7 lettres au plus. Difficile : caché au milieu d'un mot de 8 lettres ou plus."""
    m, c = sans_accents(mot), sans_accents(cache)
    i = m.find(c)
    bord = i == 0 or i + len(c) == len(m)
    if bord and len(c) >= 4: return "facile"
    if bord or len(m) <= 7: return "moyen"
    return "difficile"

def main():
    args = sys.argv[1:]
    liste = None
    if "--liste" in args:
        k = args.index("--liste"); liste = args[k + 1]; del args[k:k + 2]
    chemin = args[0] if args else "caches.json"
    racine = os.path.dirname(os.path.abspath(__file__))
    cal = json.load(open(os.path.join(racine, "grilles.json")))
    mots_cal = {sans_accents(w) for g in cal for x in g["groupes"] for w in x["mots"]}
    lex = json.load(open(os.path.join(racine, "caches_lexiques.json")))
    d = json.load(open(chemin))
    err = []
    if not isinstance(d.get("version"), int): err.append("version manquante")
    themes = {t.get("id"): t for t in d.get("themes", [])}
    for i, t in themes.items():
        for champ in ("nom", "question", "icone"):
            if not str(t.get(champ, "")).strip(): err.append(f"thème {i} : champ « {champ} » vide")
        if not str(t.get("question", "")).endswith(" ?"): err.append(f"thème {i} : la question doit finir par « ? »")
        if i not in lex: err.append(f"thème {i} : pas de lexique dans caches_lexiques.json")
    # Lexiques : formes écrites (avec accents) et formes sans accents, 3 lettres au moins.
    lex_n = {}
    for i, mots in lex.items():
        if i.startswith("_"): continue
        if i not in themes: err.append(f"lexique « {i} » sans thème dans la banque")
        lex_n[i] = {}
        for w in mots:
            n = sans_accents(w)
            if not re.fullmatch(r"[A-Z]{3,}", n): err.append(f"lexique {i} : « {w} » n'est pas un mot de 3 lettres ou plus, sans trait d'union")
            lex_n[i][n] = w.upper()
    dico = None
    if liste:
        dico = {sans_accents(m) for m in json.load(open(liste, encoding="utf-8"))}
    qs = d.get("questions", [])
    for k, n in Counter(q.get("id") for q in qs).items():
        if n > 1: err.append(f"identifiant en double : {k}")
    vus, par_cache = {}, Counter()
    for q in qs:
        i = q.get("id", "?")
        if not re.fullmatch(r"c\d{3}", str(i)): err.append(f"{i} : identifiant invalide")
        mot, cache, th = str(q.get("mot", "")), str(q.get("cache", "")), q.get("theme")
        if th not in themes or th not in lex_n: err.append(f"{i} : thème inconnu « {th} »"); continue
        for nom, w in (("mot", mot), ("mot caché", cache)):
            if not re.fullmatch(f"[{LETTRES}]+", w): err.append(f"{i} : {nom} « {w} » : MAJUSCULES sans œ, æ, trait d'union ni apostrophe attendues")
        m, c = sans_accents(mot), sans_accents(cache)
        if not (5 <= len(m) <= 12): err.append(f"{i} : {mot} fait {len(m)} lettres (5 à 12)")
        if not (3 <= len(c) <= 8): err.append(f"{i} : {cache} fait {len(c)} lettres (3 à 8)")
        if len(m) - len(c) < 2: err.append(f"{i} : {cache} est presque tout le mot {mot}")
        if m.count(c) != 1 or len(re.findall(f"(?={c})", m)) != 1: err.append(f"{i} : {cache} doit apparaître une seule fois dans {mot}")
        if lex_n[th].get(c) != cache: err.append(f"{i} : {cache} n'est pas dans le lexique « {th} » (ou pas écrit pareil)")
        autres = sorted(w for w in lex_n[th] if w != c and w in m)
        if autres: err.append(f"{i} : {mot} contient aussi {', '.join(autres)} (lexique « {th} ») : plusieurs réponses possibles")
        if m in lex_n[th]: err.append(f"{i} : {mot} est lui-même dans le lexique « {th} »")
        if m in (c + "S", c + "E", c + "ES", c + "X"): err.append(f"{i} : {mot} n'est qu'une forme de {cache}")
        if c in m and q.get("difficulte") != difficulte(mot, cache): err.append(f"{i} : difficulté « {q.get('difficulte')} » annoncée, « {difficulte(mot, cache)} » d'après la règle")
        if m in vus: err.append(f"{i} : {mot} déjà utilisé dans {vus[m]}")
        vus.setdefault(m, i)
        if m in mots_cal: err.append(f"{i} : {mot} est un mot du calendrier du test")
        par_cache[(th, c)] += 1
        note = q.get("note")
        if note is not None and (not isinstance(note, str) or not note.strip() or len(note) > 150 or not note.rstrip().endswith(".")):
            err.append(f"{i} : note invalide (une phrase de 150 caractères au plus, finie par un point)")
        if dico is not None:
            # Les villes et les pays (thèmes marqués « noms_propres ») ne sont pas dans une liste de noms communs.
            for w, n in ((mot, m),) + (() if themes[th].get("noms_propres") else ((cache, c),)):
                if n not in dico: err.append(f"{i} : {w} est absent de la liste de mots")
    for (th, c), n in par_cache.items():
        if n > 3: err.append(f"{c} est caché {n} fois dans le thème « {th} » (3 au plus)")
    nb = Counter(q.get("difficulte") for q in qs)
    for niv in ("facile", "moyen", "difficile"):
        if nb[niv] < 12: err.append(f"seulement {nb[niv]} questions de niveau {niv} (12 au moins)")
    # Mode « La grille » : la liste de mots de chaque thème.
    nb_grille = 0
    for i, t in themes.items():
        mots = t.get("mots")
        if not isinstance(mots, list) or len(mots) < 18: err.append(f"thème {i} : il faut une liste « mots » d'au moins 18 mots pour les grilles"); continue
        vus = set()
        for w in mots:
            n = sans_accents(str(w))
            if not re.fullmatch(f"[{LETTRES}]+", str(w)) or not re.fullmatch(r"[A-Z]{3,8}", n): err.append(f"thème {i}, grille : « {w} » doit faire 3 à 8 lettres, en majuscules, sans trait d'union"); continue
            if n in vus: err.append(f"thème {i}, grille : « {w} » en double")
            vus.add(n)
            if i in lex_n and lex_n[i].get(n) != str(w): err.append(f"thème {i}, grille : « {w} » n'est pas dans le lexique du thème (ou y est écrit autrement)")
        if sum(1 for n in vus if 4 <= len(n) <= 7) < 12: err.append(f"thème {i}, grille : moins de 12 mots de 4 à 7 lettres")
        nb_grille += len(vus)
        # Mode « des indices, sans la liste » : une phrase courte par mot, qui ne contient pas le mot.
        ind = t.get("indices")
        if not isinstance(ind, dict) or set(ind) != set(mots): err.append(f"thème {i}, grille : il faut un indice pour chaque mot, et pour eux seuls : {sorted(set(ind or {}) ^ set(mots))}"); continue
        for w, s in ind.items():
            if not isinstance(s, str) or not 5 <= len(s.strip()) <= 40: err.append(f"thème {i} : indice de {w} : 5 à 40 caractères"); continue
            if sans_accents(w) in re.findall("[A-Z]+", sans_accents(s)): err.append(f"thème {i} : l'indice de {w} donne le mot")
            if list(ind.values()).count(s) > 1: err.append(f"thème {i} : l'indice de {w} sert deux fois")
    par_theme = Counter(q.get("theme") for q in qs)
    for i in themes:
        if par_theme[i] < 5: err.append(f"thème {i} : seulement {par_theme[i]} questions (5 au moins)")
    print(f"{len(qs)} questions (version {d.get('version')}) : {dict(nb)}")
    print(f"Thèmes : {dict(par_theme)}")
    print(f"Grilles : {nb_grille} mots à cacher en {len(themes)} thèmes")
    print(f"Lexiques : {sum(len(v) for v in lex_n.values())} mots en {len(lex_n)} thèmes" + (f" ; liste de {len(dico)} mots consultée" if dico is not None else " ; existence des mots non contrôlée (pas de --liste)"))
    for x in err: print("ERREUR", x)
    print("OK" if not err else f"{len(err)} erreur(s)")
    sys.exit(0 if not err else 1)

if __name__ == "__main__":
    main()
