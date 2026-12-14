#!/usr/bin/env python3
"""Logos de marques du jeu → public/logos/game/ (D-75 : rendus du jeu livrés).

Le jeu range ses logos dans `Bin/UI.zip` (`start/images/manufacturer/`) :
une version claire (pour fond sombre) et, pour certaines marques, une version
« Dark » (pour fond clair). On prend les WebP 128 px (même format carré pour
toutes les marques, quelques Ko chacun ; le SVG Porsche pèse 840 Ko).

Sorties :
  public/logos/game/<slug>.webp         version pour fond sombre
  public/logos/game/<slug>-light.webp   version pour fond clair, si le jeu l'a
  public/logos/game/index.json          { slug: { light: bool, mono: bool } }
    mono = logo tout blanc sans version claire : l'app l'inverse en thème clair.

Le slug est celui de `public/data/cars.json` → `brands` (nom du PNG sans extension).

Usage : python scripts/extract-game-logos.py [chemin/vers/UI.zip]
"""
import json
import os
import re
import sys
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "public", "logos", "game")
DEFAULT_ZIP = r"D:\SteamLibrary\steamapps\common\Le Mans Ultimate\Bin\UI.zip"

# Nom de marque dans le jeu → slug de l'app.
BRANDS = {
    "ADESS": "adess",
    "Alpine": "alpine",
    "Aston Martin": "astonmartin",
    "BMW": "bmw",
    "Cadillac": "cadillac",
    "Chevrolet": "chevrolet",
    "Corvette": "corvette",
    "Duqueine": "duqueine",
    "Ferrari": "ferrari",
    "Ford": "ford",
    "Genesis": "genesis",
    "Ginetta": "ginetta",
    "Glickenhaus": "glickenhaus",
    "Isotta Fraschini": "isottafraschini",
    "Lamborghini": "lamborghini",
    "Lexus": "lexus",
    "Ligier": "ligier",
    "McLaren": "mclaren",
    "Mercedes-AMG": "mercedes",
    "Oreca": "oreca",
    "Peugeot": "peugeot",
    "Porsche": "porsche",
    "Toyota": "toyota",
    "Vanwall": "vanwall",
}

BASE = "start/images/manufacturer/"


def is_white_only(svg: str) -> bool:
    """Toutes les couleurs du SVG sont du blanc (logo monochrome clair)."""
    colors = set(re.findall(r'(?:fill|stroke|stop-color)="([^"]+)"', svg))
    colors |= set(re.findall(r"(?:fill|stroke|stop-color):\s*([^;\"']+)", svg))
    colors = {c.strip().lower() for c in colors} - {"none", "transparent"}
    return bool(colors) and colors <= {"white", "#fff", "#ffffff", "#ffffffff"}


def main() -> None:
    src = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_ZIP
    z = zipfile.ZipFile(src)
    names = set(z.namelist())
    os.makedirs(OUT, exist_ok=True)
    index = {}
    for brand, slug in BRANDS.items():
        webp = f"{BASE}webp/128/Brand={brand}.webp"
        if webp not in names:
            print(f"absent du jeu : {brand}")
            continue
        with open(os.path.join(OUT, f"{slug}.webp"), "wb") as f:
            f.write(z.read(webp))
        dark = f"{BASE}webp/128/Brand={brand} Dark.webp"
        light = dark in names
        if light:
            with open(os.path.join(OUT, f"{slug}-light.webp"), "wb") as f:
                f.write(z.read(dark))
        svg_name = f"{BASE}Brand={brand}.svg"
        mono = (not light) and svg_name in names and is_white_only(z.read(svg_name).decode("utf-8", "replace"))
        index[slug] = {"light": light, "mono": mono}
    with open(os.path.join(OUT, "index.json"), "w", encoding="utf-8") as f:
        json.dump(index, f, indent=2, sort_keys=True)
        f.write("\n")
    print(f"{len(index)} logos -> {OUT}")


if __name__ == "__main__":
    main()
