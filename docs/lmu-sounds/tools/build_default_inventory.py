"""Génère l'inventaire de Default.mas (Core\\Sounds) depuis la table d'en-tête.

Entrée  : out/_default_list.txt  (sortie de mas-extract.ps1 -List -All -Mas ..\\Default.mas)
Sorties : ../DEFAULT-MAS-INVENTAIRE.md  et  ../DefaultMas.inventory.json

Le contenu audio n'est PAS déchiffrable (chiffrement par fichier LMU non résolu) : on ne
documente donc que ce que l'en-tête révèle — noms, tailles, offsets, familles.
"""
import collections
import io
import json
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))
DOC = os.path.abspath(os.path.join(HERE, ".."))
SRC = os.path.join(HERE, "out", "_default_list.txt")

rows = []
with io.open(SRC, encoding="utf-8") as f:
    for line in f:
        m = re.match(r"^(\S+)\s+flags=0x([0-9A-Fa-f]{4}) off=(\d+)\s+size=(\d+)\s+zsize=(\d+)\s", line)
        if m:
            rows.append({
                "file": m.group(1),
                "flags": int(m.group(2), 16),
                "offset": int(m.group(3)),
                "size": int(m.group(4)),
                "zsize": int(m.group(5)),
            })
rows.sort(key=lambda r: r["offset"])

GROUPS = [
    ("GT3_", "GT3 (banque GT3)", "sons de la classe GT3 : roulement, freins, ABS, dérapages, chocs, limiteur"),
    ("LMP_", "LMP (LMP2/LMP3)", "mêmes familles pour les prototypes LMP"),
    ("LMHD_", "LMHd (hypercar, transmission électrique)", "transmission/boîte hybride"),
    ("LMDH_", "LMDh", "châssis + pompe/shift"),
    ("LMH_", "LMH (hypercar)", "châssis, allumage"),
    ("H_", "h_* (jeu générique/ancien)", "set rF2 d'origine : châssis, moteur, chocs, vibreurs, TC…"),
    ("UI_", "UI (interface)", "clicks, hover, ambiances de menu"),
    ("DUMMY", "dummy", "sons muets de remplacement"),
]


def group_of(name):
    up = name.upper()
    for prefix, label, _ in GROUPS:
        if up.startswith(prefix):
            return label
    return "génériques"


def subfamily(name):
    """Famille lisible : retire le préfixe de classe, agrège les variantes numérotées/cibles."""
    up = name.upper()
    base = re.sub(r"^(GT3|LMP)_", "", up)
    base = re.sub(r"\.WAV$", "", base)
    m = re.match(r"^EXT_CRASH_\d+_(CAR|OBJECT|SPECIAL|WALL)$", base)
    if m:
        return "EXT_CRASH (5 intensités x 4 cibles)"
    m = re.match(r"^HIT\d+_(CAR|OBJECT|SPECIAL|WALL)$", base)
    if m:
        return "HIT (5 intensités x 4 cibles)"
    m = re.match(r"^ROADROLL_IN(_[FRL]{2})?$", base)
    if m:
        return "ROADROLL_IN (+ par roue)"
    base = re.sub(r"[0-9]+", "N", base)
    return base


counts = collections.Counter(group_of(r["file"]) for r in rows)
total_size = sum(r["size"] for r in rows)
total_zsize = sum(r["zsize"] for r in rows)
wavs = [r for r in rows if r["file"].lower().endswith(".wav")]
others = [r for r in rows if not r["file"].lower().endswith(".wav")]

json.dump(rows, io.open(os.path.join(DOC, "DefaultMas.inventory.json"), "w", encoding="utf-8"),
          ensure_ascii=False, indent=1)

L = []
L.append("# `Default.mas` — ce que contient la banque de sons par défaut (LMU v1.5)")
L.append("")
_mo = lambda n: ("%.1f" % (n / 1048576)).replace(".", ",").replace(",0", "") + " Mo"
L.append("`Core\\Sounds\\Default.mas` — composant Studio 397 « Default Sounds » v15, **157 886 135 o** "
         "(150,6 Mo). En-tête MAS lisible, **269 entrées** : **%d WAV** + `%s`. "
         "Décompressé : **%s** ; données stockées à partir de 0x7C + 68 876 = **69 000**."
         % (len(wavs), "`, `".join(o["file"] for o in others), _mo(total_size)))
L.append("")
L.append("> **Chiffrement** : `sans-chiffrement-fichier=False` — contrairement à `RaceDirector.mas`, le "
         "contenu audio est **chiffré par fichier** (variante LMU 2.9x, non publique). On connaît donc les "
         "**noms, tailles et offsets** (ci-dessous) mais **pas** l'audio : aucune donnée extraite, pas de "
         "durée ni de transcription possible. Ce n'est pas une archive de voix : ce sont les **sons de "
         "véhicule, d'environnement et d'interface** partagés par le jeu.")
L.append("")
L.append("## 1. Répartition par famille")
L.append("")
L.append("| famille | entrées | part | rôle |")
L.append("|---|---|---|---|")
for _, label, role in GROUPS + [("", "génériques", "événements communs : chocs, vibreurs, dérapages, pluie, turbo, siège, départ")]:
    n = counts.get(label, 0)
    if not n:
        continue
    L.append("| %s | %d | %.0f %% | %s |" % (label, n, 100.0 * n / len(rows), role))
L.append("")
L.append("## 2. Contenu par famille")
L.append("")

by_group = collections.OrderedDict((label, []) for _, label, _ in GROUPS)
by_group["génériques"] = []
for r in rows:
    by_group[group_of(r["file"])].append(r)

for label, items in by_group.items():
    if not items:
        continue
    L.append("### %s — %d fichiers (%s)" % (label, len(items), _mo(sum(i["size"] for i in items))))
    L.append("")
    if label.startswith(("GT3", "LMP")):
        sub = collections.Counter(subfamily(i["file"]) for i in items)
        L.append("Sous-familles : " + " · ".join("%s x%d" % (k, v) for k, v in sub.most_common(6)))
        L.append("")
    L.append("`" + "`, `".join(i["file"] for i in items) + "`")
    L.append("")

L.append("## 3. Inventaire complet (269 entrées, ordre du fichier)")
L.append("")
L.append("| # | nom | taille | compressé | offset |")
L.append("|---|---|---|---|---|")
for i, r in enumerate(rows, 1):
    L.append("| %d | `%s` | %d o | %d o | %d |" % (i, r["file"], r["size"], r["zsize"], r["offset"]))
L.append("")
L.append("## 4. Ce qu'il faut en retenir")
L.append("- C'est la **banque de sons par défaut** du moteur : les noms sont rangés par classe, et une voiture "
         "qui n'a pas son propre son dans son archive `car.mas` retombe sur ces entrées (`GT3_*`, `LMP_*`, `LMH*`) — déduction du nommage, les `.sfx` des voitures n'étant pas lisibles (archives chiffrées).")
L.append("- Les fichiers les plus lourds sont des **boucles d'ambiance UI** : "
         "`UI_AMBIENCE_SHOWROOM.WAV` (44,2 Mo) et `UI_AMBIENCE_START_SCREEN.WAV` (18,0 Mo) — à eux deux, "
         "40 % de l'archive décompressée.")
L.append("- `SampleEvents.json` (comme `Commentary.json` de `RaceDirector.mas`) décrit le branchement "
         "événement → fichiers, mais il est **dans la partie chiffrée** : illisible.")
L.append("- **Aucune voix** ici : les phrases du spotter/directeur sont dans `RaceDirector.mas` "
         "(non chiffré par fichier, déjà extrait) → voir `RACEDIRECTOR.md`.")
L.append("")
io.open(os.path.join(DOC, "DEFAULT-MAS-INVENTAIRE.md"), "w", encoding="utf-8").write("\n".join(L))
print("wrote DEFAULT-MAS-INVENTAIRE.md (269 entrées) + DefaultMas.inventory.json")
print("wav:", len(wavs), "autres:", [o["file"] for o in others])
print("total %s / stocke %s" % (_mo(total_size), _mo(total_zsize)))
