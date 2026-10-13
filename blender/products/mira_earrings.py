"""Mira: Akoya pearl drops (8 mm) hung from bezel-set 0.10 ct brilliants. Sold as a pair."""

import math

from mathutils import Matrix, Vector

from lib.gems import brilliant, carat_to_mm
from lib.mesh import Part, lathe, to_object, uv_sphere
from lib.parts import collet, jump_ring, post

META = dict(slug="mira-earrings", variants=["yellow", "white", "rose"], default="yellow")

PEARL_R = 4.0
D = carat_to_mm(0.10)
GAP = 15.0  # between the pair


def front(x=0.0, yaw=0.0):
    """Earring frame (face +Z, up +Y) -> world (face -Y, up +Z), at x, turned by yaw."""
    base = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
    return Matrix.Translation((x, 0, 0)) @ Matrix.Rotation(math.radians(yaw), 4, "Z") @ base


def one():
    metal, stones, pearls = Part(), Part(), Part()
    stone, h = brilliant(D, sub=2)
    stones.merge(stone)
    metal.merge(collet(D / 2, h["crown"], -h["culet"], wall=0.34))
    metal.merge(post(Vector((0, 0, -h["culet"] * 0.6)), (0, 0, -1), length=10.5, radius=0.42))
    # loop under the collet (edge-on from the front) and the pearl's bail through it
    lo = -(D / 2 + 0.34)
    metal.merge(jump_ring(Vector((0, lo - 0.75, -0.5)), Vector((1, 0, 0)), 0.75, 0.42))
    metal.merge(jump_ring(Vector((0, lo - 1.75, -0.5)), Vector((0, 0, 1)), 0.75, 0.42))
    cy = lo - 2.55 - PEARL_R + 0.25
    # bell cap on the pearl
    cap = lathe([(0.0, 0.0), (0.55, 0.0), (1.05, -0.35), (1.65, -0.95), (1.9, -1.4), (1.7, -1.5), (1.2, -1.15), (0.0, -0.75)], 48, closed=False)
    cap = cap.transformed(Matrix.Translation((0, cy + PEARL_R + 0.15, -0.5)) @ Matrix.Rotation(math.radians(-90), 4, "X"))
    metal.merge(cap)
    pearls.merge(uv_sphere(PEARL_R, 32, 64, center=(0, cy, -0.5)))
    return metal, stones, pearls, cy


def build(ctx, pose="default"):
    metal, stones, pearls = Part(), Part(), Part()
    m, s, p, cy = one()
    for x, yaw in ((-GAP / 2, 8), (GAP / 2, -8)):
        xf = front(x, yaw)
        if pose == "flat":  # lying face up on the tray, posts through the velvet
            xf = Matrix.Rotation(math.radians(-90), 4, "X") @ xf
        metal.merge(m, xf)
        stones.merge(s, xf)
        pearls.merge(p, xf)
    to_object("mira", metal, ctx.m("metal"), ctx.root)
    to_object("mira_stones", stones, ctx.m("diamond"), ctx.root, sharp=None)
    to_object("mira_pearls", pearls, ctx.m("pearl"), ctx.root, sharp=None)
    ctx.rest = -1.2 if pose == "flat" else None
    x = -GAP / 2
    ctx.focus = {
        "home": dict(target=(0, 0, -4), dir=(0.15, -1, 0.12), dist=165),
        "pearl": dict(target=(x, -0.5, cy), dir=(0.15, -1, 0.15), dist=30),
        "diamond": dict(target=(x, -0.8, 0), dir=(0.1, -1, 0.3), dist=16),
        "pair": dict(target=(0, 0, cy / 2), dir=(0.15, -1, 0.12), dist=70),
        "post": dict(target=(x, 5, 0), dir=(1, 0.2, 0.2), dist=34),
    }


VIEWS = {
    "hero": dict(azimuth=12, elevation=6, fill=0.62, exposure=0.7, drop=1.2),
    "detail": dict(target=(-7.5, -0.6, -4.0), azimuth=14, elevation=8, distance=70, exposure=0.7, scale=20, drop=1.5),
    "staged": dict(pose="flat", azimuth=0, elevation=50, fill=0.5, exposure=0.4, props="velvet_tray", floor_below=30, key=0.8),
}
