"""Solène: a 1.00 ct round brilliant in a six-claw crown on a tapered, comfort-fit band."""

import math

from lib.gems import brilliant, carat_to_mm
from lib.mesh import to_object
from lib.parts import crown_setting, ring_band

META = dict(slug="solene-ring", variants=["platinum", "yellow", "rose"], default="platinum")

INNER_R = 8.4  # 16.8 mm: a size 6 / UK M
WIDTH, THICK = 2.1, 1.75


def taper(t):
    k = (1 - math.cos(t)) / 2  # 0 at the top, 1 underneath
    return 0.76 + 0.24 * k, 1.14 - 0.14 * k


TOP = INNER_R + THICK * 1.14
D = carat_to_mm(1.0)
R = D / 2


def build(ctx):
    stone, h = brilliant(D, sub=4)
    zg = TOP - h["culet"] + 0.85
    band = ring_band(INNER_R, WIDTH, THICK, taper=taper)
    head = crown_setting(R, h["crown"], -h["culet"], claws=6, claw_r=0.36,
                         base_z=TOP - zg - 0.25, base_r=1.25, phase=0.0)
    from mathutils import Matrix
    lift = Matrix.Translation((0, 0, zg))
    metal = band.merge(head, lift)
    to_object("band", metal, ctx.m("metal"), ctx.root)
    to_object("stone", stone.transformed(lift), ctx.m("diamond"), ctx.root, sharp=None)
    ctx.focus = {
        "home": dict(target=(0, 0, 3), dir=(0.55, -0.8, 0.25), dist=150),
        "stone": dict(target=(0, 0, zg + 0.6), dir=(0.05, -0.55, 0.85), dist=24),
        "claws": dict(target=(1.6, -2.6, zg), dir=(0.45, -0.85, 0.3), dist=17),
        "profile": dict(target=(0, 0, zg - 1.8), dir=(1, -0.05, 0.08), dist=30),
        "band": dict(target=(0, 0, -INNER_R), dir=(0.35, -0.75, -0.5), dist=34),
    }
    ctx.zg = zg


VIEWS = {
    "hero": dict(azimuth=38, elevation=12, ground=True, fill=0.68, exposure=0.75),
    "detail": dict(target=(0, 0, 14.4), azimuth=20, elevation=40, distance=42, ground=True, scale=26, exposure=0.75),
    "staged": dict(azimuth=-28, elevation=14, fill=0.4, exposure=0.6, ground=True, props="travertine_steps", floor_below=40),
}
