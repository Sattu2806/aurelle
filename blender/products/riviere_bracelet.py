"""Rivière: a tennis bracelet, 40 brilliants (3.00 ct) in four-claw box links, tongue clasp.

Lying flat, stones up, as it rests on a table. The staged shot wraps it round a velvet bar.
"""

import math

from mathutils import Matrix, Vector

from lib.gems import brilliant
from lib.mesh import Part, box, lathe, to_object, tube
from lib.parts import bead

META = dict(slug="riviere-bracelet", variants=["white", "yellow", "rose"], default="white")

COUNT = 40
STONE = 2.75
A, B = 31.0, 26.0  # the oval it lies in (mm)
BOX = 3.35
DEPTH = 1.75


def link_parts():
    metal, stones = Part(), Part()
    stone, h = brilliant(STONE, sub=2)
    stones.merge(stone)
    # square cup: a four-sided lathe, flats facing along and across the bracelet
    half = BOX / 2 / math.cos(math.pi / 4)
    cup = lathe([(half * 0.72, -DEPTH), (half * 0.86, -DEPTH), (half, -0.25), (half, 0.12), (half * 0.88, 0.16),
                 (half * 0.84, -0.1), (half * 0.62, -DEPTH + 0.15)], 4, smooth=False, closed=True)
    metal.merge(cup.transformed(Matrix.Rotation(math.radians(45), 4, "Z")))
    # four claws at the corners, leaning in over the girdle
    for k in range(4):
        a = math.radians(45 + 90 * k)
        d = Vector((math.cos(a), math.sin(a), 0))
        base = d * (BOX * 0.6) + Vector((0, 0, -0.1))
        tip = d * (STONE * 0.47) + Vector((0, 0, h["crown"] * 0.5))
        metal.merge(tube([base, base.lerp(tip, 0.5) + d * 0.1 + Vector((0, 0, 0.1)), tip], 0.3, sides=8))
        metal.merge(bead(tip, 0.32))
    # hinge knuckle under the cup, reaching to the next link
    metal.merge(tube([Vector((0, -0.9, -DEPTH + 0.35)), Vector((0, 0.9, -DEPTH + 0.35))], 0.45, sides=10).transformed(
        Matrix.Translation((BOX / 2 + 0.25, 0, 0))))
    return metal, stones


def clasp_parts():
    metal = Part()
    metal.merge(box(6.8, BOX, DEPTH + 0.5, center=(0, 0, -DEPTH / 2 + 0.2)))
    # the push lever's seam and the figure-eight safety on the side
    metal.merge(tube([Vector((-3.4, 0, 0.47)), Vector((3.4, 0, 0.47))], 0.12, sides=6))
    eight = [Vector((math.sin(t) * 1.2, -BOX / 2 - 0.2, math.sin(t) * math.cos(t) * 1.4 - 0.6)) for t in (math.tau * k / 40 for k in range(40))]
    metal.merge(tube(eight, 0.18, sides=6, closed=True))
    return metal


def frames(pose):
    """One frame per link: x along the bracelet, z the way the stone faces."""
    out = []
    if pose == "wrapped":
        r = (2 * math.pi * math.sqrt((A * A + B * B) / 2)) / (2 * math.pi)
        for k in range(COUNT):
            t = math.tau * k / COUNT
            p = Vector((0, math.sin(t) * r, math.cos(t) * r))
            n = Vector((0, math.sin(t), math.cos(t)))
            tan = Vector((0, math.cos(t), -math.sin(t)))
            out.append((p, tan, n))
        return out, r
    # lying: even arc length round the oval
    dense = [Vector((math.cos(math.tau * i / 720) * A, math.sin(math.tau * i / 720) * B, 0)) for i in range(720)]
    seg = [(dense[(i + 1) % 720] - dense[i]).length for i in range(720)]
    total = sum(seg)
    acc, i = 0.0, 0
    for k in range(COUNT):
        d = total * k / COUNT
        while acc + seg[i] < d:
            acc += seg[i]
            i += 1
        p = dense[i].lerp(dense[(i + 1) % 720], (d - acc) / seg[i])
        tan = (dense[(i + 1) % 720] - dense[i]).normalized()
        out.append((p, tan, Vector((0, 0, 1))))
    return out, None


def build(ctx, pose="default"):
    link_m, link_s = link_parts()
    clasp = clasp_parts()
    metal, stones = Part(), Part()
    fr, r = frames(pose)
    # the clasp replaces the link at the back of the oval (k = COUNT/4 is at +Y)
    clasp_k = COUNT // 4
    for k, (p, tan, nrm) in enumerate(fr):
        y = nrm.cross(tan)
        m = Matrix((
            (tan.x, y.x, nrm.x, p.x),
            (tan.y, y.y, nrm.y, p.y),
            (tan.z, y.z, nrm.z, p.z),
            (0, 0, 0, 1),
        ))
        if k == clasp_k:
            metal.merge(clasp, m)
            continue
        metal.merge(link_m, m)
        stones.merge(link_s, m)
    if pose == "default":
        tilt = Matrix.Rotation(math.radians(-12), 4, "X")  # the back lifts a little, as it falls on a table
        metal, stones = metal.transformed(tilt), stones.transformed(tilt)
    to_object("riviere", metal, ctx.m("metal"), ctx.root)
    to_object("riviere_stones", stones, ctx.m("diamond"), ctx.root, sharp=None)
    if r:
        ctx.bar = dict(radius=r - DEPTH - 0.2)
    ctx.focus = {
        "home": dict(target=(0, 0, 0), dir=(0, -0.8, 0.6), dist=420),
        "stones": dict(target=(0, -B, 0.4), dir=(0.1, -0.7, 0.7), dist=30),
        "links": dict(target=(8, -B + 0.6, 0.2), dir=(0.3, -0.5, 0.8), dist=18),
        "clasp": dict(target=(0, B, 0), dir=(0.1, 0.6, 0.8), dist=30),
        "bracelet": dict(target=(0, 0, 0), dir=(0, -0.75, 0.66), dist=150),
    }


VIEWS = {
    "hero": dict(target=(0, -9, 0), azimuth=0, elevation=30, distance=210, ground=True, exposure=0.75, scale=60),
    "detail": dict(target=(0, -26, 0.5), azimuth=8, elevation=40, distance=80, ground=True, scale=26, exposure=0.75),
    "staged": dict(pose="wrapped", azimuth=24, elevation=16, fill=0.62, exposure=0.55, props="velvet_bar", floor_below=60),
}
