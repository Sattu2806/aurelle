"""Heure 34: an automatic dress watch. 34 mm gold case, mother-of-pearl dial, four diamond
markers, dauphine hands, sapphire crystal, bordeaux alligator strap, pin buckle.

Built in a dial frame (dial +Z, 12 o'clock +Y, crown at 3 o'clock +X), then turned to face
the camera (-Y) with 12 o'clock up.
"""

import math
import os

import bpy
from mathutils import Matrix, Vector

from lib.gems import brilliant
from lib.mesh import TAU, Part, box, catmull, lathe, rounded_rect2, sweep, to_object, tube, uv_sphere
from lib.parts import collet

META = dict(slug="heure-watch", variants=["yellow", "rose", "white"], default="yellow")

TO_WORLD = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
DIAL_Z = 1.5
MARK_R = 11.4


def case():
    prof = [(0, -4.75), (6, -4.7), (12.5, -4.5), (14.8, -4.0), (16.4, -3.0), (17.0, -1.8), (17.15, 0.0), (17.0, 1.3),
            (16.6, 2.1), (15.9, 2.75), (15.1, 3.0), (14.7, 2.95), (14.55, 2.6), (14.55, 1.25), (0, 1.25)]
    return lathe(prof, 128)


def chapter_ring():
    return lathe([(14.3, DIAL_Z), (14.55, DIAL_Z), (14.55, 2.45), (13.7, DIAL_Z + 0.06)], 128, closed=True)


def dial():
    return lathe([(0, 1.25), (14.4, 1.25), (14.4, DIAL_Z), (0, DIAL_Z)], 128)


def crystal():
    return lathe([(0, 2.62), (14.6, 2.5), (14.6, 3.0), (7.0, 3.3), (0, 3.4)], 128)


def dauphine(length, width, ridge, tail=1.6):
    A, C = Vector((0, -tail, 0)), Vector((0, length, 0))
    Bl, Br = Vector((-width / 2, length * 0.2, 0)), Vector((width / 2, length * 0.2, 0))
    At, Ct = Vector((0, -tail, ridge)), Vector((0, length, ridge * 0.35))
    v = [A, Bl, C, Br, At, Ct]
    f = [[0, 3, 2, 1], [4, 1, 5], [0, 1, 4], [1, 2, 5], [4, 5, 3], [0, 4, 3], [3, 5, 2]]
    part = Part().add(v, f, smooth=False)
    part.merge(lathe([(0, 0), (0.95, 0), (0.95, ridge * 0.9), (0, ridge * 0.9)], 32).transformed(Matrix.Identity(4)))
    return part


def hand_at(part, angle_deg, z):
    return part.transformed(Matrix.Translation((0, 0, z)) @ Matrix.Rotation(math.radians(-angle_deg), 4, "Z"))


def text_part(body, size, spacing=1.0, depth=0.04):
    """Raised lettering: a font object turned into mesh."""
    cu = bpy.data.curves.new("txt", "FONT")
    cu.body = body
    cu.size = size
    cu.space_character = spacing
    cu.align_x = "CENTER"
    cu.align_y = "CENTER"
    cu.extrude = depth
    path = os.path.join(bpy.utils.resource_path("LOCAL"), "datafiles", "fonts", "Inter.woff2")
    try:
        cu.font = bpy.data.fonts.load(path, check_existing=True)
    except Exception:
        pass
    ob = bpy.data.objects.new("txt", cu)
    bpy.context.scene.collection.objects.link(ob)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    part = Part().add([v.co.copy() for v in me.vertices], [list(p.vertices) for p in me.polygons], smooth=False)
    bpy.data.objects.remove(ob, do_unlink=True)
    bpy.data.meshes.remove(me)
    return part


def strap_path():
    half = [(0, 20.0, -2.5), (0, 24.6, -5.6), (0, 27.6, -12.0), (0, 28.2, -21.0), (0, 24.8, -31.0), (0, 15.8, -37.6)]
    pts = [Vector(p) for p in half] + [Vector((0, 0, -40.2))] + [Vector((0, -p[1], p[2])) for p in reversed(half)]
    return catmull(pts, 10, closed=False)


def strap():
    path = strap_path()
    n = len(path)
    centre = Vector((0, 0, -20.5))

    def section(i):
        t = abs(i / (n - 1) - 0.5) * 2  # 1 at the lugs, 0 at the buckle
        w = 13.6 + 2.4 * t
        th = 2.5 + 0.8 * t
        return rounded_rect2(th, w, 0.9, 4)

    part = sweep(path, section, closed_path=False, up=lambda i, p: (p - centre))
    # stitching: short dashes along both edges of the outer face
    stitches = Part()
    from lib.mesh import transport_frames
    T, N, B = transport_frames(path, False, up=lambda i, p: (p - centre))
    dense = path
    acc = 0.0
    nxt = 1.2
    for i in range(1, n):
        acc += (dense[i] - dense[i - 1]).length
        if acc < nxt or abs(i / (n - 1) - 0.5) < 0.08:
            continue
        nxt = acc + 1.5
        t = abs(i / (n - 1) - 0.5) * 2
        w = 13.6 + 2.4 * t
        th = 2.5 + 0.8 * t
        for side in (-1, 1):
            p = dense[i] + N[i] * (th / 2 + 0.02) + B[i] * (side * (w / 2 - 0.85))
            m = Matrix((
                (T[i].x, B[i].x, N[i].x, p.x),
                (T[i].y, B[i].y, N[i].y, p.y),
                (T[i].z, B[i].z, N[i].z, p.z),
                (0, 0, 0, 1),
            ))
            stitches.merge(box(0.85, 0.32, 0.18), m)
    return part, stitches


def buckle():
    part = Part()
    z = -40.2 - 1.6
    frame = []
    for k in range(48):
        a = TAU * k / 48
        # rounded rectangle path (superellipse) lying on the strap's outer face
        c, s = math.cos(a), math.sin(a)
        x = 9.4 * math.copysign(abs(c) ** 0.4, c)
        y = 4.6 * math.copysign(abs(s) ** 0.4, s)
        frame.append(Vector((x, y, z)))
    part.merge(tube(frame, 0.75, sides=10, closed=True))
    part.merge(tube([Vector((0, -4.6, z + 0.3)), Vector((0, 3.0, z - 0.1)), Vector((0, 5.6, z - 0.6))], 0.42, sides=8))
    return part


def build(ctx, pose="default"):
    metal, satin, mop, stones, glass, leather, thread = (Part() for _ in range(7))
    metal.merge(case())
    satin.merge(chapter_ring())
    mop.merge(dial())
    glass.merge(crystal())
    # hour markers: polished batons, diamonds at 12, 3, 6, 9
    baton = box(0.72, 2.5, 0.36, center=(0, 0, 0.18))
    dia, h = brilliant(1.45, sub=1)
    cup = collet(0.725, h["crown"], -h["culet"], wall=0.22, segs=32, depth=0.5)
    for hour in range(12):
        a = math.radians(-hour * 30)
        rot = Matrix.Rotation(a, 4, "Z")
        if hour % 3 == 0:
            m = rot @ Matrix.Translation((0, MARK_R, DIAL_Z + 0.45))
            stones.merge(dia, m)
            metal.merge(cup, m)
        else:
            metal.merge(baton, rot @ Matrix.Translation((0, MARK_R, DIAL_Z)))
    # lettering
    metal.merge(text_part("AURELLE", 1.05, 1.35), Matrix.Translation((0, 6.8, DIAL_Z + 0.01)))
    metal.merge(text_part("AUTOMATIQUE", 0.5, 1.4, 0.03), Matrix.Translation((0, -6.6, DIAL_Z + 0.01)))
    metal.merge(text_part("PARIS · MUMBAI", 0.42, 1.3, 0.03), Matrix.Translation((0, -7.6, DIAL_Z + 0.01)))
    # hands at ten past ten
    metal.merge(hand_at(dauphine(7.4, 1.3, 0.3), (10 + 9 / 60) * 30, 1.95))
    metal.merge(hand_at(dauphine(11.4, 1.05, 0.28), 9.5 * 6, 2.22))
    sec = box(0.14, 15.6, 0.08, center=(0, 4.4, 0.04))
    sec.merge(uv_sphere(0.55, 8, 16, center=(0, -2.6, 0.04)))
    metal.merge(hand_at(sec, 212, 2.52))
    metal.merge(lathe([(0, 1.9), (0.62, 1.9), (0.62, 2.68), (0, 2.68)], 32))
    # crown: fluted, with a stem into the case band
    fl = [((1.9 + 0.11 * math.cos(20 * a)) * math.cos(a), (1.9 + 0.11 * math.cos(20 * a)) * math.sin(a)) for a in (TAU * k / 120 for k in range(120))]
    crown_path = [Vector((17.0 + 0.4 * i, 0, -0.9)) for i in range(7)]
    metal.merge(sweep(crown_path, fl, up=(0, 0, 1)))
    metal.merge(tube([Vector((16.4, 0, -0.9)), Vector((17.2, 0, -0.9))], 0.85, sides=16))
    metal.merge(uv_sphere(1.15, 12, 24, center=(19.45, 0, -0.9)))
    # lugs
    for sx in (-1, 1):
        for sy in (-1, 1):
            x = sx * 9.2
            pts = [Vector((x, sy * 13.6, -0.3)), Vector((x, sy * 17.6, -0.7)), Vector((x, sy * 20.2, -1.6)), Vector((x, sy * 21.6, -3.0))]
            metal.merge(sweep(catmull(pts, 6), rounded_rect2(2.7, 2.3, 0.85, 4), up=(0, 0, 1)))
    s, st = strap()
    leather.merge(s)
    thread.merge(st)
    metal.merge(buckle())
    for part, mat, name, sharp in (
        (metal, "metal", "case", math.radians(40)),
        (satin, "metal_satin", "chapter", math.radians(40)),
        (mop, "mop", "dial", math.radians(40)),
        (stones, "diamond", "markers", None),
        (glass, "crystal", "crystal", math.radians(40)),
        (leather, "leather", "strap", math.radians(50)),
        (thread, "stitch", "stitching", None),
    ):
        if mat not in ctx.mats:
            from lib import materials as M
            ctx.mats[mat] = M.diffuse(mat, (0.82, 0.76, 0.66), 0.7)
        to_object(name, part.transformed(TO_WORLD), ctx.m(mat), ctx.root, sharp=sharp)
    ctx.pillow = dict(center=(0, 21, 0), size=(74, 33, 52))
    ctx.focus = {
        "home": dict(target=(1.5, -1.5, 1), dir=(0.35, -1, 0.15), dist=300),
        "dial": dict(target=(0, -1.5, 0), dir=(0.1, -1, 0.15), dist=72),
        "markers": dict(target=(0, -1.9, MARK_R), dir=(0.05, -1, 0.3), dist=24),
        "hands": dict(target=(0, -2.4, 0), dir=(0.2, -1, 0.1), dist=36),
        "crown": dict(target=(18.6, 0.9, 0), dir=(1, -0.6, 0.2), dist=30),
        "lugs": dict(target=(9.2, 1.0, 18.0), dir=(0.6, -0.7, 0.4), dist=30),
        "strap": dict(target=(0, 15, 27), dir=(0.5, -0.5, 0.7), dist=64),
        "caseback": dict(target=(0, 4.8, 0), dir=(0.1, 1, 0.15), dist=72),
    }


VIEWS = {
    "hero": dict(target=(1.5, -1.5, 1.0), azimuth=22, elevation=8, distance=215, exposure=0.6, drop=1.2, scale=60),
    "detail": dict(target=(0, -1.5, 2.0), azimuth=14, elevation=16, distance=95, exposure=0.7, scale=40, drop=1.4),
    "staged": dict(target=(0, 4, -6), azimuth=-18, elevation=10, distance=330, exposure=0.5, props="watch_pillow", floor_below=50, scale=80),
}
