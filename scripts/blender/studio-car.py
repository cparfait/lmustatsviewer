# Voitures génériques par classe (aucun modèle réel) pour le Studio 3D de la télémétrie.
# Silhouette et proportions de la classe (prototype Hypercar, LMP2, LMP3, GT fermée),
# jamais la forme d'une voiture de marque.
# Repère Blender : avant vers -Y (devient +Z dans three.js après export glTF), Z haut.
# Usage : blender -b --factory-startup -P scripts/blender/studio-car.py -- <sortie.glb> <hypercar|lmp2|lmp3|gt>
import bpy, bmesh, math, sys

args = sys.argv[sys.argv.index("--") + 1:]
out = args[0]
KIND = args[1] if len(args) > 1 else "hypercar"
bpy.ops.wm.read_factory_settings(use_empty=True)

def mat(name, rgb, rough=0.5, metal=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    return m

BODY = mat("Body", (1, 1, 1), 0.45)
DARK = mat("Dark", (0.02, 0.02, 0.025), 0.7)
GLASS = mat("Glass", (0.05, 0.07, 0.1), 0.15, 0.3)

def link(obj, m):
    obj.data.materials.append(m)
    bpy.context.collection.objects.link(obj)

# Sections de caisse par classe : (y, demi-largeur, bas, haut).
PROTO = [(-2.40, 0.70, 0.10, 0.22), (-2.15, 0.92, 0.08, 0.36), (-1.80, 1.00, 0.08, 0.64),
         (-1.40, 1.00, 0.08, 0.74), (-1.00, 0.97, 0.08, 0.64), (-0.55, 0.90, 0.08, 0.52),
         (0.20, 0.92, 0.08, 0.54), (0.80, 0.99, 0.08, 0.68), (1.30, 1.00, 0.08, 0.76),
         (1.80, 0.98, 0.08, 0.68), (2.20, 0.90, 0.10, 0.56), (2.40, 0.84, 0.14, 0.50)]
# LMP2 : nez plus pointu, pontons creusés entre les roues (taille de guêpe).
LMP2 = [(-2.32, 0.55, 0.10, 0.18), (-2.08, 0.82, 0.08, 0.30), (-1.72, 0.96, 0.08, 0.60),
        (-1.34, 0.97, 0.08, 0.70), (-0.95, 0.80, 0.08, 0.55), (-0.50, 0.70, 0.08, 0.47),
        (0.25, 0.76, 0.08, 0.49), (0.80, 0.94, 0.08, 0.66), (1.30, 0.96, 0.08, 0.72),
        (1.78, 0.93, 0.08, 0.62), (2.12, 0.84, 0.10, 0.50), (2.28, 0.78, 0.14, 0.44)]
# GT fermée : long capot, pavillon, poupe haute.
GT = [(-2.30, 0.80, 0.18, 0.42), (-2.10, 0.95, 0.12, 0.62), (-1.70, 1.02, 0.10, 0.72),
      (-1.20, 1.02, 0.10, 0.74), (-0.70, 0.98, 0.10, 0.80), (-0.30, 0.93, 0.10, 1.08),
      (0.20, 0.90, 0.10, 1.20), (0.70, 0.92, 0.10, 1.16), (1.20, 1.02, 0.10, 0.95),
      (1.70, 1.03, 0.10, 0.86), (2.10, 0.98, 0.12, 0.80), (2.30, 0.90, 0.18, 0.74)]

CFG = {
    # sections, échelle (long., larg.), roues (x, y avant, y arrière), aileron (y, z, demi-envergure), dérive, verrière
    "hypercar": dict(st=PROTO, sx=1.0, sy=1.0, wx=0.875, wf=-1.42, wr=1.36, wing=(2.25, 1.02, 0.98), fin=True,
                     canopy=((0, -0.2, 0.58), (0.42, 0.95, 0.3))),
    "lmp2": dict(st=LMP2, sx=0.97, sy=0.99, wx=0.85, wf=-1.38, wr=1.36, wing=(2.2, 1.06, 0.9), fin=True,
                 canopy=((0, -0.15, 0.56), (0.38, 0.9, 0.3))),
    "lmp3": dict(st=LMP2, sx=0.94, sy=0.96, wx=0.82, wf=-1.33, wr=1.30, wing=(2.1, 0.92, 0.8), fin=False,
                 canopy=((0, -0.12, 0.54), (0.37, 0.85, 0.28))),
    "gt": dict(st=GT, sx=1.0, sy=0.98, wx=0.90, wf=-1.40, wr=1.35, wing=(2.12, 1.22, 0.88), fin=False,
               canopy=((0, 0.08, 0.93), (0.78, 1.05, 0.31))),
}
C = CFG[KIND]

# Caisse : sections en super-ellipse le long de la voiture.
ST = [(y * C["sy"], w * C["sx"], z0, z1) for (y, w, z0, z1) in C["st"]]
SEG = 24
bm = bmesh.new()
rings = []
for y, w, z0, z1 in ST:
    mid, h = (z0 + z1) / 2, (z1 - z0) / 2
    ring = []
    for k in range(SEG):
        a = 2 * math.pi * k / SEG
        c, s = math.cos(a), math.sin(a)
        x = w * math.copysign(abs(c) ** 0.4, c)
        z = mid + h * math.copysign(abs(s) ** 0.6, s)
        ring.append(bm.verts.new((x, y, z)))
    rings.append(ring)
for r0, r1 in zip(rings, rings[1:]):
    for k in range(SEG):
        bm.faces.new((r0[k], r0[(k + 1) % SEG], r1[(k + 1) % SEG], r1[k]))
bm.faces.new(list(reversed(rings[0])))
bm.faces.new(rings[-1])
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
me = bpy.data.meshes.new("Body")
bm.to_mesh(me)
bm.free()
for p in me.polygons:
    p.use_smooth = True
body = bpy.data.objects.new("Body", me)
link(body, BODY)

def prim(op, name, m, loc, scale=(1, 1, 1), rot=(0, 0, 0), smooth=False, **kw):
    op(location=loc, rotation=rot, **kw)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    o.data.materials.append(m)
    if smooth:
        for p in o.data.polygons:
            p.use_smooth = True
    return o

# Bulle du cockpit, aileron de requin, aileron arrière et ses dérives, fond plat.
L = C["sy"]
(cl, cs) = C["canopy"]
prim(bpy.ops.mesh.primitive_uv_sphere_add, "Canopy", GLASS, cl, cs, segments=24, ring_count=12, smooth=True)
if C["fin"]:
    prim(bpy.ops.mesh.primitive_cube_add, "Fin", BODY, (0, 1.25 * L, 0.82), (0.03, 0.95 * L, 0.2))
wy, wz, ww = C["wing"]
prim(bpy.ops.mesh.primitive_cube_add, "Wing", DARK, (0, wy, wz), (ww, 0.2, 0.025), rot=(math.radians(-8), 0, 0))
for sx in (-1, 1):
    prim(bpy.ops.mesh.primitive_cube_add, "Endplate", DARK, (sx * (ww + 0.01), wy - 0.03, wz - 0.16), (0.015, 0.28, 0.22))
    # Pylônes : jusqu'à la caisse (plus hauts sur la GT, aileron au-dessus de la poupe).
    top = 0.6 if KIND != "gt" else 0.78
    prim(bpy.ops.mesh.primitive_cube_add, "Pylon", DARK, (sx * 0.3, wy - 0.05, (wz + top) / 2), (0.02, 0.08, (wz - top) / 2 + 0.02))
prim(bpy.ops.mesh.primitive_cube_add, "Floor", DARK, (0, 0, 0.06), (0.98 * C["sx"], 2.3 * L, 0.02))
prim(bpy.ops.mesh.primitive_cube_add, "Splitter", DARK, (0, -2.3 * L, 0.06), (0.85 * C["sx"], 0.18, 0.015))
prim(bpy.ops.mesh.primitive_cube_add, "Diffuser", DARK, (0, 2.38 * L, 0.16), (0.8 * C["sx"], 0.06, 0.08))

# Roues animables : Wheel_XX (braquage, axe vertical) > Spin_XX (rotation, axe X)
# > pneu, jante, rayons (la rotation se voit) ; disque de frein (« BrakeDisc »,
# rougeoie au freinage côté three.js) fixé au porte-moyeu, hors rotation.
RIM = mat("Rim", (0.35, 0.36, 0.38), 0.35, 0.6)
DISC = mat("BrakeDisc", (0.18, 0.18, 0.2), 0.4, 0.8)

def empty(name, loc, parent=None):
    o = bpy.data.objects.new(name, None)
    o.location = loc
    bpy.context.collection.objects.link(o)
    if parent:
        o.parent = parent
    return o

def child(o, parent):
    o.parent = parent
    o.location = (o.location[0] - parent.matrix_world.translation[0],
                  o.location[1] - parent.matrix_world.translation[1],
                  o.location[2] - parent.matrix_world.translation[2])
    return o

for y, tag in ((C["wf"], "F"), (C["wr"], "R")):
    for sx, side in ((-1, "L"), (1, "R")):
        c = (sx * C["wx"], y, 0.34)
        hub = empty(f"Wheel_{tag}{side}", c)
        bpy.context.view_layer.update()
        spin = empty(f"Spin_{tag}{side}", (0, 0, 0), hub)
        bpy.context.view_layer.update()
        rim_x = sx * 0.155
        child(prim(bpy.ops.mesh.primitive_cylinder_add, "Tyre", DARK, c, rot=(0, math.radians(90), 0),
                   vertices=28, radius=0.34, depth=0.3, smooth=True), spin)
        child(prim(bpy.ops.mesh.primitive_cylinder_add, "Rim", RIM, (c[0] + rim_x, y, 0.34), rot=(0, math.radians(90), 0),
                   vertices=20, radius=0.22, depth=0.012), spin)
        for k in range(5):
            a = 2 * math.pi * k / 5
            child(prim(bpy.ops.mesh.primitive_cube_add, "Spoke", DARK,
                       (c[0] + sx * 0.176, y + 0.11 * math.cos(a), 0.34 + 0.11 * math.sin(a)),
                       (0.01, 0.025, 0.11), rot=(a - math.pi / 2, 0, 0)), spin)
        child(prim(bpy.ops.mesh.primitive_cylinder_add, "BrakeDisc", DISC, (c[0] + sx * 0.166, y, 0.34),
                   rot=(0, math.radians(90), 0), vertices=24, radius=0.16, depth=0.008), hub)

# Feux : avant (blancs) et arrière (« TailLight », s'allument au freinage).
HEAD = mat("HeadLight", (0.9, 0.95, 1.0), 0.2)
TAIL = mat("TailLight", (0.35, 0.02, 0.02), 0.3)
for sx in (-1, 1):
    prim(bpy.ops.mesh.primitive_cube_add, "HeadLight", HEAD, (sx * 0.62 * C["sx"], -2.28 * L, 0.32 if KIND != "gt" else 0.5), (0.16, 0.04, 0.04))
prim(bpy.ops.mesh.primitive_cube_add, "TailLight", TAIL, (0, 2.42 * L, 0.42 if KIND != "gt" else 0.7), (0.7 * C["sx"], 0.015, 0.025))

bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", export_apply=True, export_yup=True)
print("OK", out)
