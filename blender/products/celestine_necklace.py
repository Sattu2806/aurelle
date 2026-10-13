"""Célestine: a 0.70 ct pear diamond in a halo of 22 micro-pavé brilliants, on a fine cable chain.

The pear is held by a V claw at the point and three claws round the shoulder; the halo
frame follows the pear's outline 0.75 mm out, its stones seated in drilled seats with a
bead between each pair.
"""

import math

from mathutils import Matrix, Vector

from lib.gems import brilliant, pear, pear_outline
from lib.mesh import TAU, Part, resample, to_object, tube
from lib.parts import bead, cable_chain, claw, jump_ring
from products.aurora_necklace import chain_path

META = dict(slug="celestine-necklace", variants=["white", "yellow", "rose"], default="white")

PEAR_L, PEAR_W = 7.8, 5.2
HALO_GAP = 0.78
MICRO = 1.15


def face_front(center):
    """Local stone frame (table +Z, point -Y) -> world (table towards -Y, point down)."""
    return Matrix((
        (1, 0, 0, center[0]),
        (0, 0, -1, center[1]),
        (0, 1, 0, center[2]),
        (0, 0, 0, 1),
    ))


def offset_outline(outline, d):
    n = len(outline)
    out = []
    for i in range(n):
        a, b = outline[(i - 1) % n], outline[(i + 1) % n]
        t = (b - a).normalized()
        nrm = Vector((t.y, -t.x, 0))  # outline is CCW: right-hand normal points outwards
        out.append(outline[i] + nrm * d)
    return out


def head(pose="hanging"):
    """The pear, its claws, the halo: all in the stone's local frame."""
    metal, stones = Part(), Part()
    p, h = pear(PEAR_L, PEAR_W, sub=4)
    stones.merge(p)
    outline = pear_outline(PEAR_L, PEAR_W, 64)
    # V claw over the point, three round claws on the shoulders
    tip = outline[0]
    metal.merge(claw(tip + Vector((0, -0.5, -1.6)), tip + Vector((0, -0.65, 0.0)), tip + Vector((0, 0.35, h["crown"] * 0.45)), 0.42, 0.34))
    for i in (22, 32, 42):
        q = outline[i]
        d = (q - Vector((0, q.y * 0.2, 0))).normalized() * 0.32
        metal.merge(claw(q + d * 0.8 + Vector((0, 0, -1.4)), q + d * 1.3, q - d * 0.9 + Vector((0, 0, h["crown"] * 0.45)), 0.3, 0.26))
    # the halo
    ring = offset_outline(outline, HALO_GAP + MICRO / 2)
    ring_r = resample(ring + [ring[0]], 0.05, closed=False)
    count = 22
    seats = resample(ring + [ring[0]], 1.0, closed=False)
    # even placement along the halo by arc length
    total = sum((ring[(i + 1) % 64] - ring[i]).length for i in range(64))
    pts = []
    step = total / count
    acc, i = 0.0, 0
    loop = ring + [ring[0]]
    seg = [(loop[k + 1] - loop[k]).length for k in range(64)]
    for k in range(count):
        d = step * (k + 0.5)
        while i < 63 and acc + seg[i] < d:
            acc += seg[i]
            i += 1
        t = (d - acc) / seg[i]
        pts.append(loop[i].lerp(loop[i + 1], t))
    micro, mh = brilliant(MICRO, sub=1)
    z_seat = -0.15
    for q in pts:
        stones.merge(micro, Matrix.Translation((q.x, q.y, z_seat)))
    for k in range(count):
        a, b = pts[k], pts[(k + 1) % count]
        mid = (a + b) / 2
        metal.merge(bead(Vector((mid.x, mid.y, z_seat + mh["crown"] * 0.55)), 0.2))
    # halo frame under the micro stones: a rounded band following the halo
    frame = [Vector((q.x, q.y, z_seat - 0.55)) for q in resample(ring + [ring[0]], 0.35)[:-1]]
    sec = [(0.42 * math.cos(a), 0.62 * math.sin(a)) for a in (TAU * j / 12 for j in range(12))]
    from lib.mesh import sweep
    metal.merge(sweep(frame, sec, closed_path=True, up=(0, 0, 1)))
    # a gallery wire under the centre stone, tying claws to the frame
    inner = [Vector((q.x * 0.72, q.y * 0.72 + 0.4, -1.3)) for q in resample(outline + [outline[0]], 0.4)[:-1]]
    metal.merge(tube(inner, 0.22, sides=8, closed=True))
    del ring_r, seats
    return metal, stones, h


def build(ctx, pose="hanging"):
    metal, stones, h = head()
    top = PEAR_L / 2 + HALO_GAP + MICRO  # top of the halo in the stone frame
    center = Vector((0, -1.1, -top - 3.1))
    m = face_front(center)
    metal = metal.transformed(m)
    stones = stones.transformed(m)
    # bail: a slim loop in the YZ plane, soldered to the halo's top
    bail = [Vector((0, math.cos(a) * 1.5 - 0.9, math.sin(a) * 2.6 - 1.0)) for a in (TAU * k / 40 for k in range(40))]
    metal.merge(tube(bail, 0.48, sides=12, closed=True))
    metal.merge(jump_ring(Vector((0, -1.0, -3.5)), Vector((1, 0, 0)), 0.9, 0.45))
    if pose == "flat":
        r = Matrix.Rotation(math.radians(-90), 4, "X")
        metal = metal.transformed(r)
        stones = stones.transformed(r)
    path = chain_path(pose)
    pts = resample(path, 1.25, closed=True)
    chain = cable_chain(pts + [pts[0]], 1.25, 0.32)
    back = max(pts, key=lambda p: p.y if pose == "flat" else p.z)
    chain.merge(jump_ring(back + Vector((0, 0, -0.5)), Vector((1, 0, 0)), 2.4, 0.6, segs=40))
    metal.merge(chain)
    to_object("celestine", metal, ctx.m("metal"), ctx.root)
    to_object("celestine_stones", stones, ctx.m("diamond"), ctx.root, sharp=None)
    c = center.z
    ctx.focus = {
        "home": dict(target=(0, -1.5, -3), dir=(0.22, -1, 0.12), dist=165),
        "pendant": dict(target=(0, -1.5, c), dir=(0.12, -1, 0.1), dist=44),
        "diamond": dict(target=(0, -2.5, c - 0.5), dir=(-0.2, -1, 0.35), dist=24),
        "halo": dict(target=(2.6, -2.2, c + 2.4), dir=(0.45, -1, 0.3), dist=18),
        "bail": dict(target=(0, -1, -1.0), dir=(0.6, -1, 0.25), dist=20),
        "chain": dict(target=(30, 2, 45), dir=(0.5, -1, 0.1), dist=70),
        "clasp": dict(target=tuple(back), dir=(0.2, 1, 0.3), dist=40),
    }


VIEWS = {
    "hero": dict(target=(0, -2, 26), azimuth=10, elevation=6, distance=330, exposure=0.7, drop=1.2, scale=70),
    "detail": dict(target=(0, -1.5, -11.0), azimuth=14, elevation=12, distance=80, exposure=0.7, scale=22, drop=1.5),
    "staged": dict(pose="flat", target=(0, 30, 1), azimuth=0, elevation=52, distance=360, exposure=0.35,
                   props="velvet_dark", scale=80, floor_below=40, key=0.8),
}
