# Outils communs des voitures du Studio 3D faites main (D-79) : matières, caisse fermée par sections,
# pavillon, passages de roue, roues animables, export et planche de contrôle.
# Repère Blender : avant vers -Y (devient +Z dans three.js), Z haut, mètres.
# Noms attendus par le Studio : matières « Body » (teinte de l'app), « BrakeDisc », « TailLight »,
# « HeadLight » ; nœuds Wheel_XX (braquage) > Spin_XX (rotation).
import math
import sys

import bmesh
import bpy
from mathutils import Vector


def args():
    """(sortie.glb, rendu.png | None) lus après « -- »."""
    a = sys.argv[sys.argv.index("--") + 1:]
    return a[0], (a[1] if len(a) > 1 else None)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def mat(name, rgb, rough=0.5, metal=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    return m


def materials():
    return dict(
        BODY=mat("Body", (1, 1, 1), 0.35),
        DARK=mat("Dark", (0.02, 0.02, 0.025), 0.6),
        CARBON=mat("Carbon", (0.035, 0.035, 0.04), 0.4, 0.2),
        GLASS=mat("Glass", (0.03, 0.04, 0.06), 0.08, 0.4),
        HEAD=mat("HeadLight", (0.85, 0.9, 1.0), 0.15, 0.3),
        TAIL=mat("TailLight", (0.35, 0.02, 0.02), 0.3),
        RIM=mat("Rim", (0.08, 0.08, 0.09), 0.35, 0.6),
        DISC=mat("BrakeDisc", (0.18, 0.18, 0.2), 0.4, 0.8),
    )


def lerp_table(tab, y):
    """Interpolation lissée dans une table [(y, valeur)] triée."""
    if y <= tab[0][0]:
        return tab[0][1]
    for (y0, v0), (y1, v1) in zip(tab, tab[1:]):
        if y <= y1:
            t = (y - y0) / (y1 - y0)
            t = t * t * (3 - 2 * t)
            return v0 + (v1 - v0) * t
    return tab[-1][1]


def bump(y, c, r):
    """Bosse en cosinus centrée en c, de demi-largeur r."""
    d = abs(y - c) / r
    return 0.5 * (1 + math.cos(math.pi * d)) if d < 1 else 0.0


def top_view_half(rows, front_px, rear_px, length, half_max, max_px):
    """Demi-largeurs relevées sur la vue de dessus du jeu : [(px, largeur px)] → [(y m, demi-largeur m)]."""
    k = length / (rear_px - front_px)
    return [(-length / 2 + (px - front_px) * k, w / max_px * half_max) for px, w in rows]


def loft(name, ys, prof, m, cap=True):
    """Caisse par sections : prof(y) donne le demi-profil (x, z) du bas au centre vers le haut au centre."""
    bm = bmesh.new()
    rings = []
    for y in ys:
        half = prof(y)
        pts = [(x, z) for x, z in half] + [(-x, z) for x, z in reversed(half[1:-1])]
        rings.append([bm.verts.new((x, y, z)) for x, z in pts])
    n = len(rings[0])
    for r0, r1 in zip(rings, rings[1:]):
        for k in range(n):
            bm.faces.new((r0[k], r0[(k + 1) % n], r1[(k + 1) % n], r1[k]))
    if cap:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    o.data.materials.append(m)
    bpy.context.collection.objects.link(o)
    return o


def apply_mods(o):
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    for md in list(o.modifiers):
        bpy.ops.object.modifier_apply(modifier=md.name)
    o.select_set(False)


def subsurf(o, lv=1):
    md = o.modifiers.new("ss", "SUBSURF")
    md.levels = md.render_levels = lv
    apply_mods(o)


def smooth(o, angle=40):
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(angle))
    o.select_set(False)


def prim(op, name, m, loc, scale=(1, 1, 1), rot=(0, 0, 0), bevel=0.0, **kw):
    op(location=loc, rotation=rot, **kw)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    o.data.materials.append(m)
    if bevel:
        bpy.ops.object.transform_apply(scale=True)
        md = o.modifiers.new("bv", "BEVEL")
        md.width = bevel
        md.segments = 4
        apply_mods(o)
        smooth(o, 35)
    return o


def box(name, m, loc, scale, rot=(0, 0, 0), bevel=0.0):
    return prim(bpy.ops.mesh.primitive_cube_add, name, m, loc, scale, rot, bevel)


def closed_body(M, top, bot, half, axles, length, n=64, shoulder=0.64):
    """Caisse de voiture fermée : dessus (capot, coffre), bas, demi-largeur hors tout, épaule relevée
    au-dessus des roues, bord du capot en retrait des ailes ; puis passages de roue ouverts."""
    wf, wr, wx, rad = axles

    def section(y):
        zt = lerp_table(top, y)
        zb = lerp_table(bot, y)
        fb = max(bump(y, wf, 0.75), bump(y, wr, 0.80))
        w = lerp_table(half, y)
        zs = min(shoulder + 0.12 * fb, zt - 0.06)
        wd = w - 0.10 - 0.10 * fb
        return [(0.0, zb), (w - 0.12, zb), (w - 0.03, zb + 0.10), (w, zb + 0.28), (w - 0.005, zs - 0.05),
                (w - 0.05, zs + 0.04), (wd, zt - 0.035 + 0.03 * fb), (wd * 0.55, zt + 0.005), (0.0, zt + 0.015)]

    ys = [-length / 2 + length * i / (n - 1) for i in range(n)]
    body = loft("Body", ys, section, M["BODY"])
    subsurf(body, 1)
    for y in (wf, wr):
        for sx in (-1, 1):
            bpy.ops.mesh.primitive_cylinder_add(vertices=40, radius=rad + 0.05, depth=0.62,
                                                location=(sx * 1.0, y, rad + 0.01), rotation=(0, math.radians(90), 0))
            cut = bpy.context.active_object
            md = body.modifiers.new("arch", "BOOLEAN")
            md.operation, md.object, md.solver = "DIFFERENCE", cut, "EXACT"
            apply_mods(body)
            bpy.data.objects.remove(cut)
    smooth(body)
    return body


def greenhouse(M, top, roof_line, y0, y1, wb, wr, roof_y=None):
    """Vitrage (sombre) posé sur la caisse, toit couleur caisse par-dessus.
    roof_line : [(y, z du toit)] ; wb / wr : demi-largeur au pied et au toit ; roof_y : (début, fin) du toit."""

    def ztop(y):
        return lerp_table(roof_line, y)

    def wbase(y):
        return wb - 0.03 * abs(y - 0.3)

    def wroof(y):
        return wr - 0.03 * abs(y - 0.3)

    def cabin(y):
        zb = lerp_table(top, y) - 0.04
        zr = max(ztop(y), zb + 0.02)
        return [(0.0, zb), (wbase(y), zb), (wbase(y) - 0.07, zb + (zr - zb) * 0.5), (wroof(y), zr - 0.05),
                (wroof(y) * 0.5, zr - 0.005), (0.0, zr)]

    glass = loft("Greenhouse", [y0 + (y1 - y0) * i / 27 for i in range(28)], cabin, M["GLASS"])
    subsurf(glass, 1)
    smooth(glass, 50)
    if roof_y:

        def roof(y):
            zr = ztop(y) + 0.012
            w = wroof(y) + 0.012
            return [(0.0, zr - 0.04), (w, zr - 0.06), (w * 0.5, zr - 0.002), (0.0, zr + 0.003)]

        r0, r1 = roof_y
        o = loft("Roof", [r0 + (r1 - r0) * i / 9 for i in range(10)], roof, M["BODY"])
        subsurf(o, 1)
        smooth(o, 50)


def empty(name, loc, parent=None):
    o = bpy.data.objects.new(name, None)
    o.location = loc
    bpy.context.collection.objects.link(o)
    if parent:
        o.parent = parent
    return o


def child(o, parent):
    o.parent = parent
    o.location = o.location - parent.matrix_world.translation
    return o


def wheels(M, axles, spokes=10, width=0.32, rim=0.25):
    """Roues animables : Wheel_XX (braquage) > Spin_XX (rotation) > pneu, jante, rayons ; disque au porte-moyeu."""
    wf, wr, wx, rad = axles
    for y, tag in ((wf, "F"), (wr, "R")):
        for sx, side in ((-1, "L"), (1, "R")):
            c = Vector((sx * wx, y, rad))
            hub = empty(f"Wheel_{tag}{side}", c)
            bpy.context.view_layer.update()
            spin = empty(f"Spin_{tag}{side}", (0, 0, 0), hub)
            bpy.context.view_layer.update()
            t = prim(bpy.ops.mesh.primitive_cylinder_add, "Tyre", M["DARK"], c, rot=(0, math.radians(90), 0),
                     vertices=36, radius=rad, depth=width)
            md = t.modifiers.new("bv", "BEVEL")
            md.width, md.segments = 0.04, 3
            apply_mods(t)
            smooth(t, 40)
            child(t, spin)
            child(prim(bpy.ops.mesh.primitive_cylinder_add, "Rim", M["RIM"], c + Vector((sx * 0.155, 0, 0)),
                       rot=(0, math.radians(90), 0), vertices=28, radius=rim, depth=0.015), spin)
            for k in range(spokes):
                a = 2 * math.pi * k / spokes
                child(box("Spoke", M["CARBON"], c + Vector((sx * 0.168, 0.12 * math.cos(a), 0.12 * math.sin(a))),
                          (0.008, 0.014, 0.12), rot=(a - math.pi / 2, 0, 0)), spin)
            child(prim(bpy.ops.mesh.primitive_cylinder_add, "BrakeDisc", M["DISC"], c + Vector((sx * 0.14, 0, 0)),
                       rot=(0, math.radians(90), 0), vertices=28, radius=0.19, depth=0.01), hub)


def export(out):
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in bpy.data.objects if o.type == "MESH")
    print("TRIS", tris)
    bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", export_apply=True, export_yup=True)
    print("OK", out)


def render(path):
    """Planche de contrôle : 3/4 avant, profil, face, 3/4 arrière (path_<vue>.png)."""
    scn = bpy.context.scene
    scn.render.engine = "BLENDER_EEVEE"
    scn.render.resolution_x, scn.render.resolution_y = 900, 560
    w = bpy.data.worlds.new("w")
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.55, 0.58, 0.62, 1)
    w.node_tree.nodes["Background"].inputs[1].default_value = 0.9
    scn.world = w
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 3.5
    sun.rotation_euler = (math.radians(40), math.radians(15), math.radians(30))
    scn.collection.objects.link(sun)
    bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, 0))
    bpy.context.active_object.data.materials.append(mat("Ground", (0.3, 0.3, 0.32), 0.9))
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.lens = 50
    scn.collection.objects.link(cam)
    scn.camera = cam
    views = {"q_av": (-6.0, -7.0, 2.4), "profil": (-10.5, 0.0, 1.0), "face": (0.0, -10.0, 1.1), "q_ar": (5.5, 7.0, 2.6)}
    for name, pos in views.items():
        cam.location = pos
        cam.rotation_euler = (Vector((0, 0, 0.6)) - Vector(pos)).to_track_quat("-Z", "Y").to_euler()
        scn.render.filepath = path.replace(".png", f"_{name}.png")
        bpy.ops.render.render(write_still=True)
    print("RENDER", path)
