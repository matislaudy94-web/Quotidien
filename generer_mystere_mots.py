"""Régénère mystere_mots.js : le dictionnaire des propositions acceptées par « Le mot mystère » (mots de 5, 6 et 7 lettres).

Source : la liste « an-array-of-french-words » (version 2.0.0, licence MIT, environ 336 000 mots français, formes
conjuguées et pluriels compris). Elle n'est pas dans le dépôt : la télécharger, puis donner son chemin au script.

    npm pack an-array-of-french-words@2.0.0 && tar -xzf an-array-of-french-words-2.0.0.tgz
    python3 generer_mystere_mots.py package/index.json

Règles : accents retirés (É = E), œ = OE, æ = AE ; les mots qui gardent autre chose que les lettres A à Z (trait d'union,
apostrophe) sont écartés. Les mots sont rangés par longueur, triés, collés sans séparateur : le moteur (mystere.js) cherche
par dichotomie. Ce fichier ne change que si la liste source change : les mots de la banque (mystere.json) et ses « ajouts »
sont acceptés en plus par le moteur, sans régénérer le dictionnaire."""
import json, re, sys, unicodedata

LONGUEURS = (5, 6, 7)

def normaliser(m):
    m = m.replace("œ", "oe").replace("Œ", "OE").replace("æ", "ae").replace("Æ", "AE")
    return "".join(c for c in unicodedata.normalize("NFD", m) if unicodedata.category(c) != "Mn").upper()

def main():
    if len(sys.argv) != 2:
        print(__doc__); sys.exit(2)
    mots = json.load(open(sys.argv[1], encoding="utf-8"))
    par = {L: set() for L in LONGUEURS}
    for m in mots:
        n = normaliser(m)
        if len(n) in par and re.fullmatch(r"[A-Z]+", n): par[len(n)].add(n)
    with open("mystere_mots.js", "w", encoding="utf-8") as f:
        f.write(
            "// Fichier généré par : python3 generer_mystere_mots.py <liste source>. Ne pas modifier à la main.\n"
            "// Dictionnaire des propositions acceptées par « Le mot mystère » : mots de 5, 6 et 7 lettres, sans accents,\n"
            "// triés et collés sans séparateur (recherche par dichotomie dans mystere.js).\n"
            "// Tiré de la liste « an-array-of-french-words » 2.0.0 (https://github.com/words/an-array-of-french-words), licence MIT :\n"
            "//\n"
            "// (The MIT License)\n"
            "// Copyright (c) 2016 Zeke Sikelianos <zeke@sikelianos.com>\n"
            "//\n"
            "// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated\n"
            "// documentation files (the 'Software'), to deal in the Software without restriction, including without limitation\n"
            "// the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and\n"
            "// to permit persons to whom the Software is furnished to do so, subject to the following conditions:\n"
            "//\n"
            "// The above copyright notice and this permission notice shall be included in all copies or substantial portions\n"
            "// of the Software.\n"
            "//\n"
            "// THE SOFTWARE IS PROVIDED 'AS IS', WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO\n"
            "// THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE\n"
            "// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF\n"
            "// CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER\n"
            "// DEALINGS IN THE SOFTWARE.\n"
            "window.QUOTIDIEN_MYSTERE_MOTS = {\n")
        for L in LONGUEURS:
            f.write('  %d: "%s",\n' % (L, "".join(sorted(par[L]))))
        f.write("};\n")
    print("mystere_mots.js régénéré :", ", ".join("%d mots de %d lettres" % (len(par[L]), L) for L in LONGUEURS))

if __name__ == "__main__":
    main()
