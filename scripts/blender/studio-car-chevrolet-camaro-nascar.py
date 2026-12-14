# Chevrolet Camaro ZL1 NASCAR (Garage 56) faite main pour le Studio 3D (D-79) : forme seule, couleur unie.
# Cotes publiques de la voiture « Next Gen » : longueur ≈ 4,91 m, largeur ≈ 1,98 m, empattement 2,79 m,
# hauteur ≈ 1,30 m. Largeur relevée ligne par ligne sur la vue de dessus du jeu (UI.zip, 397_23_CCZL1).
# Usage : blender -b --factory-startup -P scripts/blender/studio-car-chevrolet-camaro-nascar.py -- <sortie.glb> [rendu.png]
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import studio_car_lib as L  # noqa: E402

out, png = L.args()
L.reset()
M = L.materials()
CARBON, DARK, BODY = M["CARBON"], M["DARK"], M["BODY"]

LENGTH = 4.91
AXLES = (-1.62, 1.17, 0.83, 0.345)
# Vue de dessus (px de l'image 400 × 1000, avant en haut) : nez à 112, poupe à 915, largeur max 334 px.
HALF = L.top_view_half(
    [(112, 150), (120, 184), (140, 248), (160, 310), (180, 316), (200, 325), (240, 333), (280, 330), (320, 315),
     (360, 306), (420, 307), (600, 307), (640, 319), (680, 333), (720, 334), (760, 324), (800, 332), (860, 337),
     (880, 269), (900, 211), (915, 170)],
    112, 915, LENGTH, 0.99, 334)
# Long capot plongeant, pavillon haut, poupe tronquée et haute.
TOP = [(-2.455, 0.50), (-2.40, 0.62), (-2.20, 0.70), (-1.60, 0.79), (-1.13, 0.87),
       (1.10, 0.97), (2.30, 0.99), (2.455, 0.93)]
BOT = [(-2.455, 0.16), (-2.35, 0.09), (2.30, 0.10), (2.455, 0.26)]

L.closed_body(M, TOP, BOT, HALF, AXLES, LENGTH, shoulder=0.66)
# Pare-brise de -1,13 à -0,42 m, toit jusqu'à 0,55 m, lunette longue jusqu'à 1,10 m (vue de dessus).
L.greenhouse(M, TOP, [(-1.13, 0.85), (-0.42, 1.27), (0.05, 1.29), (0.55, 1.26), (0.85, 1.12), (1.12, 0.96)],
             -1.13, 1.12, 0.84, 0.64, roof_y=(-0.38, 0.55))

# Capot : grand bossage central et deux ouïes de part et d'autre, vers l'avant.
L.box("HoodBulge", BODY, (0, -1.55, 0.80), (0.33, 0.62, 0.05), rot=(math.radians(3), 0, 0), bevel=0.04)
for sx in (-1, 1):
    L.box("HoodVent", CARBON, (sx * 0.42, -1.92, 0.765), (0.13, 0.16, 0.02), rot=(math.radians(6), 0, 0), bevel=0.02)
# Face avant : fine calandre haute entre les phares en fente, grande grille basse, lame avant et canards.
L.box("UpperGrille", DARK, (0, -2.445, 0.56), (0.42, 0.03, 0.035), bevel=0.012)
for sx in (-1, 1):
    L.box("HeadLight", M["HEAD"], (sx * 0.62, -2.37, 0.58), (0.2, 0.06, 0.03),
          rot=(math.radians(-10), 0, sx * math.radians(-24)), bevel=0.015)
    L.box("Canard", CARBON, (sx * 0.86, -2.30, 0.33), (0.1, 0.07, 0.008), rot=(0, sx * math.radians(-14), 0))
    L.box("Canard2", CARBON, (sx * 0.84, -2.27, 0.25), (0.09, 0.06, 0.008), rot=(0, sx * math.radians(-14), 0))
L.box("LowerGrille", DARK, (0, -2.47, 0.31), (0.44, 0.03, 0.11), bevel=0.03)
L.box("Splitter", CARBON, (0, -2.43, 0.07), (0.95, 0.2, 0.018), bevel=0.01)
# Bas de caisse, échappement latéral (côté gauche, devant la roue arrière), rétroviseurs.
for sx in (-1, 1):
    L.box("Skirt", CARBON, (sx * 0.95, -0.2, 0.13), (0.05, 1.0, 0.05), bevel=0.02)
    L.box("Mirror", CARBON, (sx * 0.98, -0.72, 1.0), (0.09, 0.06, 0.05), bevel=0.03)
    L.box("MirrorArm", CARBON, (sx * 0.88, -0.70, 0.97), (0.05, 0.015, 0.01))
L.prim(L.bpy.ops.mesh.primitive_cylinder_add, "Exhaust", CARBON, (-0.97, 0.45, 0.2),
       rot=(0, math.radians(90), 0), vertices=16, radius=0.045, depth=0.1)
# Poupe : becquet en lame sur toute la largeur, diffuseur, bandeau de feux (« TailLight »).
L.box("Spoiler", CARBON, (0, 2.40, 1.02), (0.86, 0.008, 0.07), rot=(math.radians(-25), 0, 0))
for sx in (-1, 1):
    L.box("SpoilerSide", CARBON, (sx * 0.865, 2.38, 1.00), (0.006, 0.06, 0.06))
L.box("Diffuser", CARBON, (0, 2.38, 0.17), (0.78, 0.12, 0.08), bevel=0.01)
for sx in (-1, 1):
    L.box("TailLight", M["TAIL"], (sx * 0.52, 2.445, 0.82), (0.3, 0.025, 0.03), bevel=0.01)

L.wheels(M, AXLES, spokes=12)
L.export(out)
if png:
    L.render(png)
