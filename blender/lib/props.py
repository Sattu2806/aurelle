"""Set dressing for the staged photographs (render only, never exported)."""

import math

import bpy
from mathutils import Vector

from . import materials as M
from .mesh import Part, box, lathe, to_object, tube

VELVET = (0.14, 0.105, 0.09)  # mink
VELVET_DARK = (0.035, 0.03, 0.032)  # midnight


def _soft(obj, levels=3):
    mod = obj.modifiers.new("soft", "SUBSURF")
    mod.levels = levels
    mod.render_levels = levels
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


def rounded_box(name, w, d, h, center, mat, bevel=0.18):
    """A box with bevelled, subdivided edges: a pillow-ish tray or a honed stone block."""
    o = to_object(name, box(w, d, h, center), mat, sharp=None)
    b = o.modifiers.new("bevel", "BEVEL")
    b.width = min(w, d, h) * bevel
    b.segments = 4
    b.limit_method = "NONE"
    for p in o.data.polygons:
        p.use_smooth = True
    return o


def rest_z(ctx, lo):
    """Where the set's surface sits: under the piece, or where its posts pierce the velvet."""
    rest = getattr(ctx, "rest", None)
    return lo.z if rest is None else rest - ctx.center.z


def velvet_tray(ctx, lo, hi, color=VELVET):
    size = hi - lo
    w, d = size.x * 1.9 + 40, size.y * 1.6 + 40
    c = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, rest_z(ctx, lo) - 9))
    o = rounded_box("tray", w, d, 18, c, M.velvet("velvet", color), bevel=0.45)
    _soft(o, 2)


def velvet_dark(ctx, lo, hi):
    velvet_tray(ctx, lo, hi, VELVET_DARK)


def travertine_steps(ctx, lo, hi):
    """Two honed blocks, the piece standing on the higher one."""
    size = hi - lo
    s = max(size.x, size.y, size.z)
    stone = M.stone()
    top = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z - s * 0.3))
    rounded_box("block_a", s * 2.2, s * 1.6, s * 0.6, top, stone, bevel=0.03)
    rounded_box("block_b", s * 2.0, s * 1.8, s * 0.35, top + Vector((s * 1.5, s * 0.6, -s * 0.12)), stone, bevel=0.04)


def travertine_slab(ctx, lo, hi):
    size = hi - lo
    s = max(size.x, size.y)
    c = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z - s * 0.09))
    rounded_box("slab", s * 2.4, s * 2.0, s * 0.18, c, M.stone(), bevel=0.06)


def velvet_bar(ctx, lo, hi, radius=None, axis_len=None):
    """A bracelet bar: a velvet cylinder along X, the bracelet wrapped round it."""
    size = hi - lo
    bar = getattr(ctx, "bar", None)
    r = radius or (bar["radius"] if bar else size.z * 0.5 - 3.2)
    length = axis_len or max(size.x * 3.2, r * 3.2)  # a bar, not a disc: the wrapped bracelet is only a link deep
    c = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, (lo.z + hi.z) / 2))
    prof = [(0, -length / 2), (r * 0.9, -length / 2), (r, -length / 2 + r * 0.15), (r, length / 2 - r * 0.15), (r * 0.9, length / 2), (0, length / 2)]
    part = lathe(prof, 96)
    from mathutils import Matrix
    m = Matrix.Translation(c) @ Matrix.Rotation(math.radians(90), 4, "Y")
    o = to_object("bar", part.transformed(m), M.velvet("velvet", VELVET), sharp=None)
    # the bar's stand: a travertine plinth underneath
    rounded_box("plinth", length * 0.5, r * 2.4, r * 0.9, c + Vector((0, 0, -r - r * 0.45)), M.stone(), bevel=0.06)
    return o


def watch_pillow(ctx, lo, hi):
    """A velvet cushion that fills the strap's loop."""
    size = hi - lo
    c = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, (lo.z + hi.z) / 2))
    inner = getattr(ctx, "pillow", None)
    if inner:
        c = Vector(inner["center"]) - ctx.center
        w, d, h = inner["size"]
    else:
        w, d, h = size.x * 1.7, size.y * 0.7, size.z * 0.6
    o = rounded_box("pillow", w, d, h, c, M.velvet("velvet", VELVET), bevel=0.42)
    _soft(o, 2)
    # sitting on a low travertine block
    rounded_box("pillow_base", w * 1.5, d * 1.6, 8, c + Vector((0, 0, -h / 2 - 4)), M.stone(), bevel=0.1)


PROPS = {
    "velvet_tray": velvet_tray,
    "velvet_dark": velvet_dark,
    "travertine_steps": travertine_steps,
    "travertine_slab": travertine_slab,
    "velvet_bar": velvet_bar,
    "watch_pillow": watch_pillow,
}
