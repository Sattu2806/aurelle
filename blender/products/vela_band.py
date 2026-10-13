"""Vela: a half-eternity band, eleven 0.05 ct brilliants in shared claws, 0.55 ct total.

Each stone sits in a drilled seat (a boolean cut through the band) so light can enter
from underneath, as in a real setting.
"""

import math

import bpy
from mathutils import Matrix, Vector

from lib.gems import brilliant
from lib.mesh import Part, look_frame, to_object, tube
from lib.parts import bead, ring_band

META = dict(slug="vela-band", variants=["yellow", "white", "rose"], default="yellow")

INNER_R = 8.4
WIDTH, THICK = 2.7, 1.9
STONE = 2.4
COUNT = 11
STEP = 15.0  # degrees between stones (2.7 mm centres at the top)


def build(ctx, pose=None):
    top = INNER_R + THICK
    band = ring_band(INNER_R, WIDTH, THICK)
    stone, h = brilliant(STONE, sub=2)
    stones = Part()
    metal = Part()
    cutters = Part()
    r_girdle = top + 0.05
    angles = [math.radians(STEP * (k - (COUNT - 1) / 2)) for k in range(COUNT)]
    for a in angles:
        out = Vector((math.sin(a), 0, math.cos(a)))
        c = out * r_girdle
        stones.merge(stone, look_frame(c, out, up=(0, 1, 0)))
        # a seat drilled radially through the band
        seat = [out * (INNER_R - 1.0), out * (top + 0.4)]
        cutters.merge(tube(seat, STONE * 0.36, sides=16, caps=True))
        cutters.merge(tube([out * (top - 0.95), out * (top + 0.6)], STONE * 0.5, sides=20, caps=True))
    # shared claws: one pair (front and back edge) between neighbours and at both ends
    claw_angles = [angles[0] - math.radians(STEP / 2)] + [(angles[i] + angles[i + 1]) / 2 for i in range(COUNT - 1)] + [angles[-1] + math.radians(STEP / 2)]
    for a in claw_angles:
        out = Vector((math.sin(a), 0, math.cos(a)))
        for side in (-1, 1):
            y = side * (STONE / 2 - 0.05)
            base = out * (top - 0.25) + Vector((0, y * 1.05, 0))
            tip = out * (top + h["crown"] * 0.55) + Vector((0, y * 0.78, 0))
            metal.merge(tube([base, base.lerp(tip, 0.5) + Vector((0, y * 0.12, 0)), tip], 0.34, sides=10))
            metal.merge(bead(tip, 0.36))
    band_obj = to_object("band", band, ctx.m("metal"), ctx.root)
    cut = to_object("seats", cutters, None, ctx.root, sharp=None)
    cut.hide_render = True
    cut.hide_viewport = True
    cut["cutter"] = True
    mod = band_obj.modifiers.new("seats", "BOOLEAN")
    mod.operation = "DIFFERENCE"
    mod.solver = "EXACT"
    mod.object = cut
    _apply(band_obj, mod)
    bpy.data.objects.remove(cut, do_unlink=True)
    to_object("claws", metal, ctx.m("metal"), ctx.root)
    to_object("stones", stones, ctx.m("diamond"), ctx.root, sharp=None)
    ctx.focus = {
        "home": dict(target=(0, 0, 1), dir=(0.5, -0.8, 0.3), dist=150),
        "stones": dict(target=(0, 0, top + 0.4), dir=(0.1, -0.5, 0.86), dist=22),
        "claws": dict(target=(2.2, -1.0, top), dir=(0.4, -0.7, 0.6), dist=14),
        "profile": dict(target=(0, 0, top - 0.6), dir=(1, -0.1, 0.2), dist=28),
        "band": dict(target=(0, 0, -INNER_R), dir=(0.3, -0.8, -0.5), dist=34),
    }


def _apply(obj, mod):
    bpy.context.view_layer.objects.active = obj
    with bpy.context.temp_override(object=obj, active_object=obj, selected_objects=[obj]):
        bpy.ops.object.modifier_apply(modifier=mod.name)


VIEWS = {
    "hero": dict(azimuth=34, elevation=14, ground=True, fill=0.66, exposure=0.75),
    "detail": dict(target=(0, 0, 10.6), azimuth=12, elevation=48, distance=48, ground=True, scale=24, exposure=0.75),
    "staged": dict(azimuth=26, elevation=16, fill=0.42, exposure=0.6, ground=True, props="travertine_steps", floor_below=40),
}
