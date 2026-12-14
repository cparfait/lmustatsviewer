# BMW M4 GT3 faite main pour le Studio 3D (D-79) : forme seule, couleur unie, aucun logo.
# Cotes publiques : longueur 5,02 m, largeur 2,04 m, empattement 2,92 m. Largeur relevée ligne par ligne
# sur la vue de dessus du jeu (UI.zip, topDownRotated), volumes d'après sa vue de trois quarts.
# Usage : blender -b --factory-startup -P scripts/blender/studio-car-bmw-m4-gt3.py -- <sortie.glb> [rendu.png]
import math
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import studio_car_lib as L  # noqa: E402

out, png = L.args()
L.reset()
M = L.materials()
CARBON, DARK, BODY = M["CARBON"], M["DARK"], M["BODY"]

LENGTH = 5.02
AXLES = (-1.47, 1.47, 0.86, 0.355)          # essieu avant, arrière (y), demi-voie, rayon de roue
TOP = [(-2.51, 0.58), (-2.45, 0.70), (-2.25, 0.76), (-1.70, 0.80), (-0.95, 0.87),
       (1.30, 0.95), (2.05, 0.98), (2.38, 0.96), (2.51, 0.82)]
BOT = [(-2.51, 0.20), (-2.40, 0.11), (2.30, 0.11), (2.51, 0.30)]
# Nez arrondi, ailes avant, taille de guêpe aux portes, ailes arrière (vue de dessus du jeu).
HALF = [(-2.51, 0.30), (-2.434, 0.38), (-2.307, 0.706), (-2.18, 0.879), (-2.05, 0.971), (-1.925, 1.003),
        (-1.67, 1.017), (-1.036, 1.006), (-0.78, 0.913), (-0.27, 0.905), (0.74, 0.905), (0.87, 0.942),
        (1.125, 0.988), (1.506, 1.02), (1.89, 0.997), (2.14, 0.936), (2.395, 0.856), (2.51, 0.80)]

L.closed_body(M, TOP, BOT, HALF, AXLES, LENGTH)
# Pare-brise long et couché, toit de -0,25 à 0,80 m, lunette en pente douce.
L.greenhouse(M, TOP, [(-0.98, 0.85), (-0.25, 1.20), (0.25, 1.225), (0.80, 1.19), (1.15, 1.08), (1.45, 0.94)],
             -0.98, 1.45, 0.84, 0.60, roof_y=(-0.20, 0.75))

# Calandre : les deux grands haricots verticaux, cadre couleur caisse, fond sombre.
for sx in (-1, 1):
    L.box("KidneyFrame", BODY, (sx * 0.2, -2.475, 0.42), (0.175, 0.05, 0.25), bevel=0.07)
    L.box("Kidney", CARBON, (sx * 0.2, -2.51, 0.415), (0.145, 0.03, 0.22), bevel=0.06)
    for k in range(3):
        L.box("Slat", DARK, (sx * 0.2, -2.535, 0.29 + 0.12 * k), (0.13, 0.008, 0.008))
# Phares en fente aux coins, prises d'air dessous ; ouïes de capot et d'aile.
for sx in (-1, 1):
    L.box("HeadLight", M["HEAD"], (sx * 0.64, -2.36, 0.62), (0.2, 0.07, 0.035),
          rot=(math.radians(-14), 0, sx * math.radians(-28)), bevel=0.02)
    L.box("Intake", DARK, (sx * 0.62, -2.43, 0.30), (0.15, 0.06, 0.07), rot=(0, 0, sx * math.radians(-22)), bevel=0.03)
    L.box("HoodVent", CARBON, (sx * 0.36, -1.55, 0.835), (0.2, 0.32, 0.02),
          rot=(math.radians(5), 0, sx * math.radians(6)), bevel=0.04)
    L.box("FenderVent", CARBON, (sx * 0.985, -0.86, 0.58), (0.03, 0.14, 0.11), bevel=0.02)
# Lame avant, bas de caisse, canards, diffuseur, rétroviseurs.
L.box("Splitter", CARBON, (0, -2.42, 0.075), (0.98, 0.2, 0.018), bevel=0.01)
for sx in (-1, 1):
    L.box("Skirt", CARBON, (sx * 0.985, 0.0, 0.14), (0.05, 0.98, 0.05), bevel=0.02)
    L.box("Canard", CARBON, (sx * 0.9, -2.3, 0.42), (0.1, 0.07, 0.008), rot=(0, sx * math.radians(-12), 0))
    L.box("Mirror", CARBON, (sx * 0.95, -0.45, 0.98), (0.09, 0.06, 0.05), bevel=0.03)
    L.box("MirrorArm", CARBON, (sx * 0.86, -0.43, 0.95), (0.05, 0.015, 0.01))
L.box("Diffuser", CARBON, (0, 2.42, 0.19), (0.78, 0.12, 0.09), bevel=0.01)
for k in range(5):
    L.box("Fence", CARBON, (-0.6 + 0.3 * k, 2.47, 0.19), (0.008, 0.08, 0.08))

# Aileron « col de cygne » : fixé par le dessus, au-dessus du coffre.
WY, WZ, WW = 2.48, 1.24, 0.95
L.box("Wing", CARBON, (0, WY, WZ), (WW, 0.17, 0.022), rot=(math.radians(-9), 0, 0), bevel=0.015)
L.box("Gurney", CARBON, (0, WY + 0.17, WZ + 0.04), (WW, 0.008, 0.025))
for sx in (-1, 1):
    L.box("Endplate", CARBON, (sx * (WW + 0.008), WY, WZ - 0.03), (0.008, 0.24, 0.14), bevel=0.01)
    cu = bpy.data.curves.new("neck", "CURVE")
    cu.dimensions = "3D"
    sp = cu.splines.new("BEZIER")
    sp.bezier_points.add(2)
    pts = [((sx * 0.40, 2.05, 0.97), (0, -0.05, -0.02), (0, 0.10, 0.06)),
           ((sx * 0.40, 2.22, 1.27), (0, -0.04, -0.10), (0, 0.06, 0.08)),
           ((sx * 0.40, WY - 0.02, WZ + 0.035), (0, -0.10, 0.04), (0, 0.04, -0.02))]
    for bp, (co, hl, hr) in zip(sp.bezier_points, pts):
        bp.co = co
        bp.handle_left_type = bp.handle_right_type = "FREE"
        bp.handle_left = Vector(co) + Vector(hl)
        bp.handle_right = Vector(co) + Vector(hr)
    cu.extrude = 0.05
    cu.bevel_depth = 0.008
    neck = bpy.data.objects.new("SwanNeck", cu)
    bpy.context.collection.objects.link(neck)
    neck.data.materials.append(CARBON)
    bpy.context.view_layer.objects.active = neck
    neck.select_set(True)
    bpy.ops.object.convert(target="MESH")
    neck.select_set(False)
# Feux arrière en L (« TailLight », s'allument au freinage).
for sx in (-1, 1):
    L.box("TailLight", M["TAIL"], (sx * 0.66, 2.47, 0.80), (0.2, 0.03, 0.035), rot=(0, 0, sx * math.radians(14)), bevel=0.012)

L.wheels(M, AXLES)
L.export(out)
if png:
    L.render(png)
