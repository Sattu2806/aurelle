"""Stella: 0.25 ct brilliants in four-claw martini baskets, 0.50 ct the pair."""

import math

from mathutils import Matrix, Vector

from lib.gems import brilliant, carat_to_mm
from lib.mesh import Part, to_object
from lib.parts import crown_setting, post
from products.mira_earrings import front

META = dict(slug="stella-studs", variants=["white", "yellow", "rose"], default="white")

D = carat_to_mm(0.25)
GAP = 13.0


def one():
    metal, stones = Part(), Part()
    stone, h = brilliant(D, sub=2)
    stones.merge(stone)
    metal.merge(crown_setting(D / 2, h["crown"], -h["culet"], claws=4, claw_r=0.36, phase=math.radians(45),
                              base_z=h["culet"] - 0.7, base_r=0.95, rails=2))
    metal.merge(post(Vector((0, 0, h["culet"] - 0.6)), (0, 0, -1), length=10.5, radius=0.42))
    return metal, stones


def build(ctx, pose="default"):
    metal, stones = Part(), Part()
    m, s = one()
    for x, yaw in ((-GAP / 2, 10), (GAP / 2, -10)):
        xf = front(x, yaw)
        if pose == "flat":
            xf = Matrix.Rotation(math.radians(-90), 4, "X") @ xf
        metal.merge(m, xf)
        stones.merge(s, xf)
    to_object("stella", metal, ctx.m("metal"), ctx.root)
    to_object("stella_stones", stones, ctx.m("diamond"), ctx.root, sharp=None)
    ctx.rest = -2.8 if pose == "flat" else None
    x = -GAP / 2
    ctx.focus = {
        "home": dict(target=(0, 0, 0), dir=(0.2, -1, 0.25), dist=150),
        "diamond": dict(target=(x, -0.6, 0), dir=(0.12, -1, 0.3), dist=18),
        "claws": dict(target=(x + 1.4, -0.6, 1.4), dir=(0.5, -1, 0.5), dist=12),
        "pair": dict(target=(0, 0, 0), dir=(0.15, -1, 0.2), dist=52),
        "basket": dict(target=(x, 2.0, 0), dir=(1, -0.1, 0.25), dist=22),
    }


VIEWS = {
    "hero": dict(azimuth=14, elevation=12, fill=0.56, exposure=0.7, drop=1.2),
    "detail": dict(target=(-6.5, -0.6, 0.0), azimuth=16, elevation=18, distance=46, exposure=0.7, scale=16, drop=1.5),
    "staged": dict(pose="flat", azimuth=0, elevation=50, fill=0.45, exposure=0.4, props="velvet_dark", floor_below=30, key=0.8),
}
