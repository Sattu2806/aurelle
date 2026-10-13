"""Aurora: a sunburst disc pendant in polished gold on a fine cable chain, 42 cm.

The disc is a polar height field: a domed centre, 24 rays that rise from it and taper
towards a beaded rim. It hangs from a soldered bail; the chain runs through the bail.
"""

import math

from mathutils import Matrix, Vector

from lib.mesh import TAU, Part, catmull, lathe, path_length, resample, to_object, tube
from lib.parts import cable_chain, jump_ring

META = dict(slug="aurora-necklace", variants=["yellow", "rose", "white"], default="yellow")

DISC_R = 9.0
RAYS = 24
CHAIN_MM = 420.0

# half the necklace, bail to the back of the neck (x >= 0); mirrored for the other side
HANG = [(0, -1.5, 0), (8, -2.5, 9), (22, -1.5, 30), (38, 5, 56), (50, 20, 78), (51, 43, 93), (38, 64, 102), (17, 77, 107)]
FLAT = [(0, 0, 0), (14, -1, 0.3), (36, 10, 0.3), (58, 38, 0.3), (66, 74, 0.3), (58, 110, 0.3), (36, 132, 0.3), (14, 141, 0.3)]


def sunburst(r=DISC_R, rings=46, segs=RAYS * 14):
    """Front relief z(r, theta) + a flat back, joined by a rounded rim."""
    def relief(rr, th):
        if rr < 2.6:
            return 1.05 * math.cos(rr / 2.6 * math.pi / 2) ** 0.8 + 0.7
        u = (rr - 2.6) / (r - 2.6 - 0.9)
        if u <= 1:
            ray = 0.5 + 0.5 * math.cos(th * RAYS)
            ray = ray ** 3
            return 0.7 + (0.42 * (1 - u) + 0.12) * ray - 0.12 * u
        return 0.5  # rim plateau, the bead is added separately

    part = Part()
    rows = []
    radii = [r * (i / rings) ** 1.0 for i in range(rings + 1)]
    for i, rr in enumerate(radii):
        if i == 0:
            part.v.append(Vector((0, 0, relief(0, 0))))
            rows.append([0] * segs)
            continue
        row = []
        for k in range(segs):
            th = TAU * k / segs
            part.v.append(Vector((math.cos(th) * rr, math.sin(th) * rr, relief(rr, th))))
            row.append(len(part.v) - 1)
        rows.append(row)
    for i in range(rings):
        for k in range(segs):
            k1 = (k + 1) % segs
            q = [rows[i][k], rows[i][k1], rows[i + 1][k1], rows[i + 1][k]]
            uq = []
            for x in q:
                if x not in uq:
                    uq.append(x)
            part.f.append(uq)
            part.smooth.append(True)
    # back: flat disc at z = 0, wall up to the front's outer row
    back_c = len(part.v)
    part.v.append(Vector((0, 0, 0)))
    back = []
    for k in range(segs):
        th = TAU * k / segs
        part.v.append(Vector((math.cos(th) * r, math.sin(th) * r, 0)))
        back.append(len(part.v) - 1)
    for k in range(segs):
        k1 = (k + 1) % segs
        part.f.append([back_c, back[k1], back[k]])
        part.smooth.append(False)
        part.f.append([back[k], back[k1], rows[-1][k1], rows[-1][k]])
        part.smooth.append(True)
    # the beaded rim: a polished half-round wire round the edge
    rim = [Vector((math.cos(TAU * k / 180) * (r - 0.35), math.sin(TAU * k / 180) * (r - 0.35), 0.45)) for k in range(180)]
    part.merge(tube(rim, 0.55, sides=14, closed=True))
    return part


def disc_frame():
    """Disc face towards -Y, centre below the bail."""
    return Matrix((
        (1, 0, 0, 0),
        (0, 0, -1, -0.9),
        (0, 1, 0, -DISC_R - 3.4),
        (0, 0, 0, 1),
    ))


def chain_path(pose):
    half = HANG if pose == "hanging" else FLAT
    if pose == "flat":
        pts = [Vector(p) for p in half] + [Vector((0, 145, 0.3))] + [Vector((-p[0], p[1], p[2])) for p in reversed(half[1:])]
    else:
        pts = [Vector(p) for p in half] + [Vector((0, 79, 108))] + [Vector((-p[0], p[1], p[2])) for p in reversed(half[1:])]
    dense = catmull(pts, 16, closed=True)
    k = CHAIN_MM / path_length(dense, closed=True)
    dense = [p * k for p in dense]
    return dense


def build(ctx, pose="hanging"):
    metal = Part()
    disc = sunburst()
    metal.merge(disc, disc_frame())
    # bail: a D loop in the YZ plane, the chain passes through it along X
    bail_path = []
    for k in range(40):
        a = TAU * k / 40
        bail_path.append(Vector((0, math.cos(a) * 1.7 - 0.8, math.sin(a) * 2.8 - 1.0)))
    metal.merge(tube(bail_path, 0.55, sides=12, closed=True))
    metal.merge(jump_ring(Vector((0, -0.9, -3.6)), Vector((1, 0, 0)), 1.0, 0.5))
    if pose == "flat":  # the pendant lies face up, its point towards the camera
        metal = metal.transformed(Matrix.Rotation(math.radians(-90), 4, "X"))
    # chain
    path = chain_path(pose)
    pts = resample(path, 1.45, closed=True)
    chain = cable_chain(pts + [pts[0]], 1.45, 0.36)
    # clasp: a spring ring and its jump ring at the back of the neck
    back = max(pts, key=lambda p: p.y if pose == "flat" else p.z)
    chain.merge(jump_ring(back + Vector((0, 0, -0.5)), Vector((1, 0, 0)), 2.6, 0.7, segs=40))
    metal.merge(chain)
    to_object("aurora", metal, ctx.m("metal"), ctx.root)
    c = -DISC_R - 3.4
    ctx.focus = {
        "home": dict(target=(0, -1.5, -3), dir=(0.22, -1, 0.12), dist=165),
        "pendant": dict(target=(0, -1.5, c), dir=(0.12, -1, 0.1), dist=48),
        "rays": dict(target=(-3.5, -2.0, c + 3.0), dir=(-0.35, -1, 0.35), dist=26),
        "bail": dict(target=(0, -1, -1.0), dir=(0.6, -1, 0.25), dist=22),
        "chain": dict(target=(30, 2, 45), dir=(0.5, -1, 0.1), dist=70),
        "clasp": dict(target=tuple(back), dir=(0.2, 1, 0.3), dist=40),
    }


VIEWS = {
    "hero": dict(target=(0, -2, 26), azimuth=10, elevation=6, distance=330, exposure=0.7, drop=1.2, scale=70),
    "detail": dict(target=(0, -1.5, -12.4), azimuth=16, elevation=10, distance=95, exposure=0.7, scale=24, drop=1.5),
    "staged": dict(pose="flat", target=(0, 30, 1), azimuth=0, elevation=66, distance=360, exposure=0.35,
                   props="velvet_tray", scale=80, floor_below=40, key=0.75),
}
