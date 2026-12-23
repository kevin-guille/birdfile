# -*- coding: utf-8 -*-
"""Extrait la table des tailles de bagues du CRBPO vers bagues.json.

    python generer_bagues.py chemin/referentiel_taille_bague.xlsx

Le classeur est celui du CRBPO. Il n'est pas dans le dépôt. Besoin d'openpyxl.
"""

import json
import re
import sys
from pathlib import Path

from openpyxl import load_workbook

HERE = Path(__file__).resolve().parent
SOURCE = "CRBPO, table de référence des tailles de bagues"
MATIERES = {"ALU": "alu", "ACI": "acier"}

# Une bague du classeur : 03.0/05.5 Alu-1N:S, avec -v à la fin pour un verrou.
MODELE = re.compile(r"^([\d.]+)/([\d.]+) (Alu|Aci)-1\w:([A-Z0-9]+)(-v)?$")

ORTHOGRAPHE = [("speciale", "spéciale"), ("averées", "avérées"), ("10x6,5", "10 x 6,5")]


def lignes(feuille):
    rangs = feuille.iter_rows(values_only=True)
    titres = next(rangs)
    for rang in rangs:
        yield dict(zip(titres, rang))


def nombre(valeur):
    valeur = float(valeur)
    return int(valeur) if valeur.is_integer() else valeur


def lire_type(texte, connus):
    trouve = MODELE.match(texte)
    if not trouve:
        raise SystemExit(f"Type de bague illisible : {texte}")
    diametre, hauteur, matiere, serie, verrou = trouve.groups()
    fiche = connus.get(texte)
    # Le préfixe gravé n'est pas toujours la lettre du type : F de 7 mm de haut est FX.
    item = {
        "p": str(fiche["Préfixe"]) if fiche else serie,
        "d": nombre(diametre),
        "h": nombre(hauteur),
        "m": MATIERES[matiere.upper()],
    }
    special = (fiche or {}).get("Spéciale") or ("à verrou" if verrou else "")
    if special:
        item["s"] = special.strip()
    return item


def note(texte, special):
    texte = " ".join((texte or "").split())
    for faux, juste in ORTHOGRAPHE:
        texte = texte.replace(faux, juste)
    if texte.startswith("A "):
        texte = "À " + texte[2:]
    # Le type dit déjà à recouvrement ou triangulaire.
    if special and texte == f"bague spéciale {special}":
        return ""
    return texte[:1].upper() + texte[1:]


def version(feuille):
    for rang in feuille.iter_rows(values_only=True):
        if rang[0] and str(rang[0]).startswith("Version"):
            return f"{str(rang[0]).lower()}, {rang[1]:%d/%m/%Y}"
    raise SystemExit("Version du classeur introuvable")


def main():
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    classeur = load_workbook(sys.argv[1], data_only=True, read_only=True)
    connus = {r["Type de bagues"]: r for r in lignes(classeur["Caractéristique types de bagues"])}
    types = []

    def indice(texte):
        item = lire_type(texte, connus)
        if item not in types:
            types.append(item)
        return types.index(item)

    especes = {}
    for rang in lignes(classeur["Référenciel tailles de bague"]):
        if not rang["code"]:
            continue
        item = {}
        if rang["categorie"]:
            item["k"] = rang["categorie"]
        if rang["recommandation"]:
            item["t"] = indice(rang["recommandation"])
            if rang["position"]:
                item["o"] = rang["position"]
        autres = []
        for texte in (rang["alternative"] or "").split("|"):
            if texte.strip():
                bague, position = texte.strip().rsplit(" ", 1)
                autres.append([indice(bague), position])
        if autres:
            item["a"] = autres
        remarque = note(rang["commentaire"], types[item["t"]].get("s") if "t" in item else "")
        if remarque:
            item["n"] = remarque
        liste = especes.setdefault(rang["code"], [])
        if item not in liste:
            liste.append(item)

    sortie = {
        "source": f"{SOURCE}, {version(classeur.worksheets[0])}",
        "types": types,
        "especes": dict(sorted(especes.items())),
    }
    destination = HERE / "bagues.json"
    destination.write_text(json.dumps(sortie, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{len(especes)} codes, {len(types)} types -> {destination.name} ({destination.stat().st_size} octets)")


if __name__ == "__main__":
    main()
