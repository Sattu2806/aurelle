"""The Aurelle salon: an Art Deco jewellery room, modelled and light-baked for the web.

    blender -b --factory-startup --python-exit-code 1 -P blender/salon/build_salon.py -- [--preview] [--no-bake]

Matte surfaces (plaster, fluted panels, marble, velvet, walnut, lacquer) carry their lighting
baked in Cycles: soft bounce light, spotlight pools, the glow of the cove. Brass, glass and
the chandelier stay live in the browser so they reflect and sparkle as the camera moves.

Units are metres, Blender Z-up; the room faces -Y (the entrance), the counter is at +Y.
Exported to public/models/salon.glb with baked WebP textures; nodes named `anchor_*` mark
where the browser places the vitrine pieces, the consultant and the camera stops.
"""

import math
import os
import sys

import bpy
import bmesh
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
from lib.mesh import TAU, Part, box, catmull, lathe, sweep, to_object, tube  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(ROOT, "public", "models", "salon.glb")
BAKE_DIR = os.path.join(HERE, ".bake")
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
PREVIEW = "--preview" in argv
NO_BAKE = "--no-bake" in argv

bpy.ops.wm.read_factory_settings(use_empty=True)

W, D0, D1, H = 5.5, -5.0, 6.0, 4.2  # half width, front, back, height
DOOR = 1.15

# ------------------------------------------------------------------ materials


def mat(name, color, rough=0.8, metal=0.0, emit=None, emit_strength=0.0, kind="bake"):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = (*color, 1)
    p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metal
    if emit:
        p.inputs["Emission Color"].default_value = (*emit, 1)
        p.inputs["Emission Strength"].default_value = emit_strength
    m["kind"] = kind  # bake | brass | glass | glow
    return m


def marble(name, base, vein, scale=1.6, rough=0.18):
    m = mat(name, base, rough)
    nt = m.node_tree
    p = nt.nodes["Principled BSDF"]
    tc = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = scale
    noise.inputs["Detail"].default_value = 12
    noise.inputs["Distortion"].default_value = 2.4
    wave = nt.nodes.new("ShaderNodeTexWave")
    wave.inputs["Scale"].default_value = scale * 0.6
    wave.inputs["Distortion"].default_value = 9
    wave.inputs["Detail"].default_value = 8
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])
    nt.links.new(noise.outputs["Color"], wave.inputs["Vector"])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (*vein, 1)
    ramp.color_ramp.elements[1].position = 0.06
    ramp.color_ramp.elements[1].color = (*base, 1)
    nt.links.new(wave.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], p.inputs["Base Color"])
    return m


def velvet(name, color):
    m = mat(name, color, 0.95)
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Sheen Weight"].default_value = 1.0
    p.inputs["Sheen Tint"].default_value = (1.0, 0.95, 0.85, 1)
    return m


def checker_floor(name):
    m = marble(name, (0.80, 0.75, 0.68), (0.5, 0.46, 0.42), 1.1, 0.15)
    nt = m.node_tree
    p = nt.nodes["Principled BSDF"]
    cream = p.inputs["Base Color"].links[0].from_node  # the cream marble ramp
    tc = nt.nodes.new("ShaderNodeTexCoord")
    rot = nt.nodes.new("ShaderNodeMapping")
    rot.inputs["Rotation"].default_value = (0, 0, math.radians(45))
    rot.inputs["Scale"].default_value = (1.25, 1.25, 1.25)
    chk = nt.nodes.new("ShaderNodeTexChecker")
    chk.inputs["Scale"].default_value = 1.0
    chk.inputs["Color1"].default_value = (1, 1, 1, 1)
    chk.inputs["Color2"].default_value = (0, 0, 0, 1)
    nt.links.new(tc.outputs["Object"], rot.inputs["Vector"])
    nt.links.new(rot.outputs["Vector"], chk.inputs["Vector"])
    dark = nt.nodes.new("ShaderNodeMixRGB")
    dark.blend_type = "MULTIPLY"
    dark.inputs["Fac"].default_value = 1.0
    dark.inputs["Color2"].default_value = (0.05, 0.11, 0.09, 1)
    nt.links.new(cream.outputs["Color"], dark.inputs["Color1"])
    mix = nt.nodes.new("ShaderNodeMixRGB")
    nt.links.new(chk.outputs["Fac"], mix.inputs["Fac"])
    nt.links.new(dark.outputs["Color"], mix.inputs["Color1"])
    nt.links.new(cream.outputs["Color"], mix.inputs["Color2"])
    nt.links.new(mix.outputs["Color"], p.inputs["Base Color"])
    return m


IVORY = mat("plaster_ivory", (0.78, 0.71, 0.61), 0.85)
PANEL = mat("panel_ivory", (0.74, 0.66, 0.55), 0.7)
LACQUER = mat("lacquer_green", (0.03, 0.09, 0.07), 0.25)
WALNUT = mat("walnut", (0.13, 0.065, 0.035), 0.45)
FLOOR = checker_floor("marble_floor")
NERO = marble("marble_nero", (0.03, 0.027, 0.026), (0.16, 0.15, 0.14), 4.5, 0.12)
VELVET = velvet("velvet_green", (0.025, 0.11, 0.08))
CUSHION = velvet("velvet_ivory", (0.55, 0.48, 0.4))
RUG = mat("rug", (0.35, 0.27, 0.2), 0.95)
CEIL = mat("ceiling", (0.82, 0.76, 0.67), 0.9)
BRASS = mat("brass", (0.86, 0.66, 0.36), 0.22, 1.0, kind="brass")
GLASS = mat("glass", (0.98, 0.98, 0.98), 0.0, kind="glass")
GLOW = mat("glow_warm", (1, 0.85, 0.62), 0.5, emit=(1.0, 0.78, 0.5), emit_strength=8, kind="glow")
COVE = mat("cove_light", (1, 0.85, 0.65), 0.5, emit=(1.0, 0.8, 0.55), emit_strength=4, kind="glow")
LETTERS = mat("glow_letters", (1, 0.82, 0.5), 0.4, emit=(1.0, 0.74, 0.42), emit_strength=2.5, kind="glow")
FROSTED = mat("sconce_glass", (1, 0.95, 0.88), 0.6, emit=(1.0, 0.82, 0.6), emit_strength=3.5, kind="glow")

# ------------------------------------------------------------------ helpers

GROUPS = {}  # bake group -> list of objects


ROOM_CENTRE = (0, 0.5, 2.0)
SHELL = {"floor", "back", "sides", "front", "ceiling"}


def add(name, part, material, group):
    if group in SHELL:  # open sheets: face them into the room
        part.face_toward(ROOM_CENTRE)
    o = to_object(name, part, material, sharp=math.radians(35), recalc=group not in SHELL)
    GROUPS.setdefault(group, []).append(o)
    return o


def quad(a, b, c, d):
    return Part().add([a, b, c, d], [[0, 1, 2, 3]], smooth=False)


def grid(x0, x1, y0, y1, z, nx=8, ny=8):
    p = Part()
    vs, fs = [], []
    for j in range(ny + 1):
        for i in range(nx + 1):
            vs.append((x0 + (x1 - x0) * i / nx, y0 + (y1 - y0) * j / ny, z))
    for j in range(ny):
        for i in range(nx):
            a = j * (nx + 1) + i
            fs.append([a, a + 1, a + nx + 2, a + nx + 1])
    return p.add(vs, fs, smooth=False)


def fluted_sheet(x0, x1, y, z0, z1, pitch=0.15, depth=0.055, facing=-1, segs_per=8):
    """A wall of vertical flutes facing -Y (facing=-1) or +Y."""
    n = max(2, round((x1 - x0) / pitch * segs_per))
    vs, fs = [], []
    for i in range(n + 1):
        x = x0 + (x1 - x0) * i / n
        ph = (x - x0) / pitch * TAU
        off = depth * (0.5 + 0.5 * math.cos(ph)) ** 0.6
        yy = y + facing * off
        vs.append((x, yy, z0))
        vs.append((x, yy, z1))
    for i in range(n):
        a = 2 * i
        fs.append([a, a + 2, a + 3, a + 1])
    return Part().add(vs, fs, smooth=True)


def arch_path(cx, width, spring, top, plane_y, samples=48, axis="x"):
    """An arch outline (two jambs and a semicircle) in a vertical wall plane."""
    r = width / 2
    pts = [Vector((cx - r, plane_y, 0.02)), Vector((cx - r, plane_y, spring))]
    for i in range(1, samples):
        a = math.pi - math.pi * i / samples
        pts.append(Vector((cx + math.cos(a) * r, plane_y, spring + math.sin(a) * (top - spring))))
    pts += [Vector((cx + r, plane_y, spring)), Vector((cx + r, plane_y, 0.02))]
    if axis == "y":  # in a side wall: (x, y) -> (plane_y, cx)
        pts = [Vector((p.y, p.x, p.z)) for p in pts]
    return pts


def arch_panel(cx, width, spring, top, plane_y, axis="x", inset=0.0):
    """The filled arch shape (for lacquer insets), as a fan of triangles."""
    outline = arch_path(cx, width - inset * 2, spring - inset * 0.3, top - inset, plane_y, 48, axis)
    p = Part()
    c = sum(outline, Vector()) / len(outline)
    vs = [c] + outline
    n = len(outline)
    fs = [[0, i, i % n + 1] for i in range(1, n + 1)]  # the last one closes along the sill
    return p.add(vs, fs, smooth=False)


def lettering(text, size, at):
    """Brass letters standing on a wall facing -Y (Blender's bundled sans, extruded)."""
    cu = bpy.data.curves.new("txt", "FONT")
    cu.body = text
    cu.size = size
    cu.space_character = 1.5
    cu.align_x = "CENTER"
    cu.align_y = "CENTER"
    cu.extrude = 0.012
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
    # text lies in XY facing +Z: stand it up facing -Y
    stand = Matrix.Translation(at) @ Matrix.Rotation(math.radians(90), 4, "X")
    return part.transformed(stand)


# ------------------------------------------------------------------ the room


def build_room():
    # floor with a border band
    add("floor", grid(-W, W, D0, D1, 0, 24, 24), FLOOR, "floor")
    add("ceiling", grid(-W, W, D0, D1, H, 12, 12).transformed(Matrix.Rotation(math.pi, 4, "X") @ Matrix.Translation((0, 0, 0))).transformed(Matrix.Translation((0, D0 + D1, 2 * H))), CEIL, "ceiling")
    # back wall: fluted panels either side of the alcove
    add("back_l", fluted_sheet(-W, -1.6, D1, 0.18, H - 0.32), PANEL, "back")
    add("back_r", fluted_sheet(1.6, W, D1, 0.18, H - 0.32), PANEL, "back")
    add("back_top", quad((-1.6, D1, 3.55), (1.6, D1, 3.55), (1.6, D1, H), (-1.6, D1, H)), IVORY, "back")
    # plaster behind the alcove: fills the spandrels either side of the arch
    add("back_mid", quad((-1.6, D1 + 0.02, 0), (1.6, D1 + 0.02, 0), (1.6, D1 + 0.02, 3.56), (-1.6, D1 + 0.02, 3.56)), IVORY, "back")
    # the alcove behind the counter: lacquer inset in a brass arch, the maison's name
    add("alcove", arch_panel(0, 3.1, 2.15, 3.5, D1 - 0.005), LACQUER, "back")
    brass = Part()
    brass.merge(tube(arch_path(0, 3.18, 2.15, 3.56, D1 - 0.02), 0.035, sides=10))
    add("letters", lettering("AURELLE", 0.2, (0, D1 - 0.03, 2.95)), LETTERS, "live")
    glow = tube(arch_path(0, 2.95, 2.1, 3.42, D1 - 0.03), 0.012, sides=6)
    add("alcove_glow", glow, COVE, "live")
    # side walls: plaster with eight arches for the vitrines
    for sx in (-1, 1):
        xw = sx * W
        wall = quad((xw, D0, 0), (xw, D1, 0), (xw, D1, H), (xw, D0, H)) if sx > 0 else quad((xw, D1, 0), (xw, D0, 0), (xw, D0, H), (xw, D1, H))
        add(f"side_{sx}", wall, IVORY, "sides")
        for y in VITRINE_Y:
            add(f"arch_{sx}_{y}", arch_panel(y, 1.3, 2.1, 2.95, xw - sx * 0.005, axis="y"), LACQUER, "sides")
            brass.merge(tube(arch_path(y, 1.38, 2.1, 3.0, xw - sx * 0.02, axis="y"), 0.03, sides=10))
        # sconces between the arches
        for y in SCONCE_Y:
            plate = box(0.04, 0.16, 0.42, center=(xw - sx * 0.02, y, 2.2))
            brass.merge(plate)
            shade = lathe([(0.0, -0.17), (0.07, -0.16), (0.09, 0.0), (0.07, 0.16), (0.0, 0.17)], 24)
            add(f"sconce_{sx}_{y}", shade.transformed(Matrix.Translation((xw - sx * 0.09, y, 2.22))), FROSTED, "live")
    # front wall with the door opening
    front = Part()
    front.merge(quad((-W, D0, 0), (-DOOR - 0.12, D0, 0), (-DOOR - 0.12, D0, H), (-W, D0, H)))
    front.merge(quad((DOOR + 0.12, D0, 0), (W, D0, 0), (W, D0, H), (DOOR + 0.12, D0, H)))
    front.merge(quad((-DOOR - 0.12, D0, 3.05), (DOOR + 0.12, D0, 3.05), (DOOR + 0.12, D0, H), (-DOOR - 0.12, D0, H)))
    add("front", front.transformed(Matrix.Rotation(0, 4, "Z")), IVORY, "front")
    frame = [Vector((-DOOR - 0.06, D0 + 0.02, 0)), Vector((-DOOR - 0.06, D0 + 0.02, 3.0)), Vector((DOOR + 0.06, D0 + 0.02, 3.0)), Vector((DOOR + 0.06, D0 + 0.02, 0))]
    brass.merge(tube(catmull(frame, 1), 0.05, sides=4))
    # mouldings: skirting and cornice round the room
    loop = [Vector((-W + 0.01, D0 + 0.01, 0)), Vector((W - 0.01, D0 + 0.01, 0)), Vector((W - 0.01, D1 - 0.01, 0)), Vector((-W + 0.01, D1 - 0.01, 0))]
    loop = [loop[i].lerp(loop[(i + 1) % 4], k / 40) for i in range(4) for k in range(40)]
    skirt = [(0.0, 0.0), (0.0, 0.16), (0.012, 0.17), (0.02, 0.16), (0.03, 0.0)]
    cornice = [(0.0, 0.0), (0.06, 0.03), (0.09, 0.09), (0.15, 0.14), (0.18, 0.22), (0.0, 0.24)]
    # profiles are (depth into the room, height); the loop runs anticlockwise, so inward is -B
    add("skirting", sweep(loop, [(z, -d) for d, z in skirt], closed_path=True, up=(0, 0, 1)), WALNUT, "trim")
    add("cornice", sweep([p + Vector((0, 0, H - 0.24)) for p in loop], [(z, -d) for d, z in cornice], closed_path=True, up=(0, 0, 1)), IVORY, "trim")
    # ceiling: a coffered grid round a domed centre with a glowing cove
    beams = Part()
    for x in (-3.3, -1.1, 1.1, 3.3):
        beams.merge(box(0.16, D1 - D0, 0.2, center=(x, (D0 + D1) / 2, H - 0.1)))
    for y in (-2.6, -0.2, 2.2, 4.4):
        beams.merge(box(2 * W, 0.16, 0.2, center=(0, y, H - 0.1)))
    add("coffers", beams, CEIL, "ceiling")
    cove = lathe([(1.25, H - 0.21), (1.32, H - 0.21), (1.32, H - 0.19), (1.25, H - 0.19)], 64, closed=True)
    add("cove", cove.transformed(Matrix.Translation((0, 0.6, 0))), COVE, "live")
    return brass


VITRINE_Y = (-2.7, -0.5, 1.7, 3.9)
SCONCE_Y = (-1.6, 0.6, 2.8)
PEDESTAL_X = 4.55


def build_furniture(brass):
    anchors = {}
    # vitrines: fluted walnut columns, ivory velvet cushion, a glass case with a brass sill
    col = Part()
    glass = Part()
    cushions = Part()
    flutes = [((0.2 + 0.012 * math.cos(16 * a)) * math.cos(a), (0.2 + 0.012 * math.cos(16 * a)) * math.sin(a)) for a in (TAU * k / 96 for k in range(96))]
    for sx in (-1, 1):
        for i, y in enumerate(VITRINE_Y):
            x = sx * PEDESTAL_X
            c = Vector((x, y, 0))
            col.merge(sweep([c + Vector((0, 0, 0.12)), c + Vector((0, 0, 0.92))], flutes, up=(1, 0, 0)))
            col.merge(lathe([(0, 0), (0.29, 0), (0.29, 0.06), (0.25, 0.08), (0.25, 0.12), (0, 0.12)], 48).transformed(Matrix.Translation(c)))
            col.merge(lathe([(0, 0.92), (0.24, 0.92), (0.29, 0.96), (0.29, 1.0), (0, 1.0)], 48).transformed(Matrix.Translation(c)))
            cushions.merge(box(0.3, 0.3, 0.04, center=(x, y, 1.02)))
            glass.merge(box(0.44, 0.44, 0.46, center=(x, y, 1.23)))
            brass.merge(box(0.46, 0.46, 0.02, center=(x, y, 1.005)))
            brass.merge(box(0.46, 0.46, 0.012, center=(x, y, 1.462)))
            anchors[f"vitrine_{'l' if sx < 0 else 'r'}{i}"] = Vector((x, y, 1.08))
    add("pedestals", col, WALNUT, "pedestals")
    add("cushions", cushions, CUSHION, "pedestals")
    add("vitrine_glass", glass, GLASS, "live")
    # the counter: black marble on a fluted walnut front, brass at the edges, a glass case on top
    cy = 3.25
    base = Part()
    base.merge(fluted_sheet(-1.4, 1.4, cy - 0.33, 0.06, 0.9, pitch=0.08, depth=0.025))
    base.merge(box(2.8, 0.62, 0.9, center=(0, cy, 0.48)))
    add("counter_base", base, WALNUT, "counter")
    add("counter_top", box(3.0, 0.78, 0.06, center=(0, cy, 0.96)), NERO, "counter")
    brass.merge(box(3.02, 0.8, 0.018, center=(0, cy, 0.925)))
    brass.merge(box(2.84, 0.02, 0.03, center=(0, cy - 0.33, 0.07)))
    glass.merge(box(0.5, 0.36, 0.26, center=(0.75, cy, 1.12)))
    anchors["counter_case"] = Vector((0.75, cy, 1.0))
    anchors["consultant"] = Vector((0, cy + 0.72, 0))
    # seating by the window side: two velvet chairs, a round table, a rug
    seat = Part()
    for sx in (-1, 1):
        cx, cyy = 2.25 + sx * 0.75, -2.85
        seat.merge(box(0.72, 0.72, 0.42, center=(cx, cyy, 0.25)))
        seat.merge(box(0.72, 0.16, 0.5, center=(cx, cyy + 0.32, 0.68)))
        for ax in (-1, 1):
            seat.merge(box(0.12, 0.66, 0.22, center=(cx + ax * 0.36, cyy, 0.52)))
    chairs = add("chairs", seat, VELVET, "furniture")
    sub = chairs.modifiers.new("soft", "SUBSURF")
    sub.levels = sub.render_levels = 2
    bev = chairs.modifiers.new("bev", "BEVEL")
    bev.width, bev.segments = 0.05, 3
    chairs.modifiers.move(1, 0)
    add("rug", lathe([(0, 0.004), (1.7, 0.004), (1.72, 0.0), (0, 0.0)], 96).transformed(Matrix.Translation((2.25, -2.6, 0))), RUG, "furniture")
    add("table_top", lathe([(0, 0.5), (0.36, 0.5), (0.37, 0.52), (0.36, 0.54), (0, 0.54)], 64).transformed(Matrix.Translation((2.25, -2.55, 0))), NERO, "furniture")
    brass.merge(lathe([(0, 0), (0.18, 0), (0.18, 0.02), (0.03, 0.04), (0.025, 0.5), (0, 0.5)], 32).transformed(Matrix.Translation((2.25, -2.55, 0))))
    # chandelier: three brass rings of glowing globes
    globes = Part()
    for r, z, n in ((0.55, 3.25, 10), (0.38, 3.05, 8), (0.2, 2.86, 6)):
        ring = [Vector((math.cos(TAU * k / 64) * r, 0.6 + math.sin(TAU * k / 64) * r, z)) for k in range(64)]
        brass.merge(tube(ring, 0.012, sides=8, closed=True))
        for k in range(n):
            a = TAU * k / n
            from lib.mesh import uv_sphere
            globes.merge(uv_sphere(0.045, 10, 16, center=(math.cos(a) * r, 0.6 + math.sin(a) * r, z + 0.05)))
    brass.merge(tube([Vector((0, 0.6, H - 0.2)), Vector((0, 0.6, 2.8))], 0.012, sides=8))
    add("chandelier_globes", globes, GLOW, "live")
    add("brass", brass, BRASS, "live")
    # door leaves (live glass in brass frames, animated open in the browser)
    for sx in (-1, 1):
        leaf = Part()
        leaf.merge(box(DOOR - 0.04, 0.04, 2.92, center=(sx * (DOOR / 2), D0, 1.48)))
        o = add(f"door_{'l' if sx < 0 else 'r'}", leaf, GLASS, "live")
        # hinge at the outer edge: origin there, so the browser can swing it
        hinge = Vector((sx * DOOR, D0, 0))
        o.data.transform(Matrix.Translation(-hinge))
        o.location = hinge
    anchors["door"] = Vector((0, D0, 0))
    return anchors


def build_lights():
    """Bake lights. Warm interior, a cool spill of daylight through the door."""
    def light(name, kind, loc, energy, color=(1, 0.86, 0.68), size=0.1, spot=None, rot=None):
        d = bpy.data.lights.new(name, kind)
        d.energy = energy
        d.color = color
        if kind in ("POINT", "SPOT"):
            d.shadow_soft_size = size
        if kind == "AREA":
            d.size = size
        if spot:
            d.spot_size, d.spot_blend = spot
        o = bpy.data.objects.new(name, d)
        bpy.context.scene.collection.objects.link(o)
        o.location = Vector(loc)
        if rot is not None:
            o.rotation_euler = rot
        return o

    for sx in (-1, 1):
        for y in VITRINE_Y:
            light(f"vit_{sx}_{y}", "SPOT", (sx * (PEDESTAL_X - 0.35), y, 3.6), 420, spot=(math.radians(26), 0.3), size=0.05,
                  rot=(Vector((sx * PEDESTAL_X, y, 1.1)) - Vector((sx * (PEDESTAL_X - 0.35), y, 3.6))).to_track_quat("-Z", "Y").to_euler())
    light("counter_spot", "SPOT", (0, 2.2, 3.9), 500, spot=(math.radians(50), 0.6), size=0.15,
          rot=(Vector((0, 3.4, 0.9)) - Vector((0, 2.2, 3.9))).to_track_quat("-Z", "Y").to_euler())
    for k in range(10):
        a = TAU * k / 10
        light(f"chand_{k}", "POINT", (math.cos(a) * 0.55, 0.6 + math.sin(a) * 0.55, 3.3), 35, size=0.05)
    light("chand_c", "POINT", (0, 0.6, 2.95), 120, size=0.2)
    light("alcove_glow", "AREA", (0, D1 - 0.35, 0.3), 140, size=2.4, rot=(math.radians(-60), 0, 0))
    # grazing light from under the cornice: it is what makes the flutes read
    for x in (-3.5, 3.5):
        g = light(f"graze_{x}", "AREA", (x, D1 - 0.18, H - 0.35), 380, size=3.6, rot=(math.radians(8), 0, 0))
        g.data.shape = "RECTANGLE"
        g.data.size_y = 0.12
    for sx in (-1, 1):
        g = light(f"graze_side_{sx}", "AREA", (sx * (W - 0.18), 0.5, H - 0.35), 520, size=0.12, rot=(0, math.radians(-8 * sx), 0))
        g.data.shape = "RECTANGLE"
        g.data.size_y = 10.0
    light("daylight", "AREA", (0, D0 - 1.5, 2.2), 900, color=(0.85, 0.9, 1.0), size=2.4, rot=(math.radians(80), 0, 0))
    light("fill", "AREA", (0, 0, H - 0.3), 150, size=6.0)
    w = bpy.data.worlds.new("salon")
    bpy.context.scene.world = w
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs["Color"].default_value = (0.02, 0.018, 0.016, 1)


# ------------------------------------------------------------------ bake


def setup_cycles(samples):
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = d.type == "METAL"
    s.cycles.device = "GPU"
    s.cycles.samples = samples
    s.cycles.max_bounces = 6
    s.cycles.diffuse_bounces = 4
    s.cycles.caustics_reflective = False
    s.cycles.caustics_refractive = False


def bake_group(name, objs, res, samples):
    """Join a group into one mesh, unwrap it, bake diffuse light x colour into one texture."""
    import numpy as np
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
    # apply modifiers so the bake sees the final surface
    for o in objs:
        bpy.context.view_layer.objects.active = o
        for m in list(o.modifiers):
            with bpy.context.temp_override(object=o, active_object=o):
                bpy.ops.object.modifier_apply(modifier=m.name)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        with bpy.context.temp_override(active_object=objs[0], selected_editable_objects=objs, selected_objects=objs):
            bpy.ops.object.join()
    obj = objs[0]
    obj.name = f"baked_{name}"
    obj.data.uv_layers.new(name="bake")
    obj.data.uv_layers.active_index = len(obj.data.uv_layers) - 1
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.006, area_weight=0.0)
    bpy.ops.object.mode_set(mode="OBJECT")
    img = bpy.data.images.new(f"bake_{name}", res, res, float_buffer=True)
    for m in obj.data.materials:
        nt = m.node_tree
        node = nt.nodes.new("ShaderNodeTexImage")
        node.image = img
        nt.nodes.active = node
    s = bpy.context.scene
    cached = os.path.join(BAKE_DIR, f"{name}.keep.png")
    if os.path.exists(cached) and not PREVIEW:
        # the unwrap is deterministic, so an earlier final bake still fits
        out = bpy.data.images.load(cached)
        print("CACHED", name)
    else:
        s.cycles.samples = samples
        s.render.bake.use_pass_direct = True
        s.render.bake.use_pass_indirect = True
        s.render.bake.use_pass_color = True
        s.render.bake.margin = 8
        bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT", "COLOR"}, use_clear=True)
        if not PREVIEW:
            denoise(img)
        # tone-map the radiance into a display texture (soft shoulder, warm grade)
        px = np.empty(res * res * 4, dtype=np.float32)
        img.pixels.foreach_get(px)
        px = px.reshape(-1, 4)
        rgb = px[:, :3] * EXPOSURE
        rgb = rgb * (1 + rgb / 9.0) / (1 + rgb)
        rgb = np.clip(rgb, 0, 1) ** (1 / 2.2)
        px[:, :3] = rgb
        out = bpy.data.images.new(f"baked_{name}", res, res)
        out.pixels.foreach_set(px.ravel())
        out.file_format = "PNG"
        os.makedirs(BAKE_DIR, exist_ok=True)
        out.filepath_raw = os.path.join(BAKE_DIR, f"{name}.keep.png" if not PREVIEW else f"{name}.png")
        out.save()
    # the exported surface is unlit: one emission-only material showing the bake
    m = bpy.data.materials.new(f"baked_{name}")
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    o_node = nt.nodes.new("ShaderNodeOutputMaterial")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = out
    uv = nt.nodes.new("ShaderNodeUVMap")
    uv.uv_map = "bake"
    nt.links.new(uv.outputs["UV"], tex.inputs["Vector"])
    em = nt.nodes.new("ShaderNodeEmission")
    nt.links.new(tex.outputs["Color"], em.inputs["Color"])
    nt.links.new(em.outputs["Emission"], o_node.inputs["Surface"])
    obj.data.materials.clear()
    obj.data.materials.append(m)
    m["kind"] = "baked"
    # drop the original UVs: only the bake layout is needed
    while len(obj.data.uv_layers) > 1:
        obj.data.uv_layers.remove(obj.data.uv_layers[0])
    print("BAKED", name, res, "px")
    return obj


EXPOSURE = 1.25


def denoise(img):
    """Cycles cannot denoise a bake, but the compositor's Denoise node (OIDN) can clean the texture."""
    import tempfile
    scene = bpy.context.scene
    path = os.path.join(tempfile.gettempdir(), f"aurelle_{img.name}.exr")
    img.filepath_raw = path
    img.file_format = "OPEN_EXR"
    img.save()
    comp = bpy.data.scenes.new("denoise")
    comp.render.resolution_x, comp.render.resolution_y = img.size
    comp.render.resolution_percentage = 100
    comp.render.image_settings.file_format = "OPEN_EXR"
    comp.render.image_settings.color_depth = "32"
    tree = bpy.data.node_groups.new("denoise", "CompositorNodeTree")
    comp.compositing_node_group = tree
    src = tree.nodes.new("CompositorNodeImage")
    src.image = bpy.data.images.load(path)
    dn = tree.nodes.new("CompositorNodeDenoise")
    out = tree.nodes.new("NodeGroupOutput")
    tree.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
    tree.links.new(src.outputs["Image"], dn.inputs["Image"])
    tree.links.new(dn.outputs["Image"], out.inputs[0])
    cam = bpy.data.objects.new("dn_cam", bpy.data.cameras.new("dn_cam"))
    comp.collection.objects.link(cam)
    comp.camera = cam
    target = path.replace(".exr", "_dn.exr")
    comp.render.filepath = target
    with bpy.context.temp_override(scene=comp):
        bpy.ops.render.render(write_still=True, scene=comp.name)
    clean = bpy.data.images.load(target)
    a = [0.0] * (img.size[0] * img.size[1] * 4)
    clean.pixels.foreach_get(a)
    img.pixels.foreach_set(a)
    bpy.data.scenes.remove(comp)
    print("DENOISED", img.name)


def main():
    brass = build_room()
    anchors = build_furniture(brass)
    build_lights()
    for k, p in anchors.items():
        e = bpy.data.objects.new(f"anchor_{k}", None)
        e.location = p
        bpy.context.scene.collection.objects.link(e)
    # camera stops (position + look-at pairs)
    stops = {
        "outside": ((0, D0 - 3.2, 1.62), (0, 3.6, 1.45)),
        "greet": ((0.25, 0.4, 1.6), (0, 3.95, 1.5)),
        "wide": ((0, -3.6, 1.75), (0, 3.0, 1.3)),
    }
    for k, (pos, look) in stops.items():
        for tag, p in (("cam", pos), ("look", look)):
            e = bpy.data.objects.new(f"{tag}_{k}", None)
            e.location = Vector(p)
            bpy.context.scene.collection.objects.link(e)
    print("GROUPS", {k: len(v) for k, v in GROUPS.items()})
    if not NO_BAKE:
        setup_cycles(32 if PREVIEW else 128)
        res = {"floor": 2048, "back": 2048, "sides": 2048, "front": 1024, "ceiling": 1024, "trim": 1024, "pedestals": 1024, "counter": 1024, "furniture": 1024}
        for name, objs in list(GROUPS.items()):
            if name == "live":
                continue
            r = res.get(name, 1024) // (4 if PREVIEW else 1)
            bake_group(name, objs, r, 32 if PREVIEW else 128)
    # lights are baked in; the browser brings its own
    for o in list(bpy.data.objects):
        if o.type == "LIGHT":
            bpy.data.objects.remove(o, do_unlink=True)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=OUT,
        export_format="GLB",
        export_apply=True,
        export_yup=True,
        export_extras=True,
        export_lights=False,
        export_cameras=False,
        export_image_format="WEBP",
        export_image_quality=86,
    )
    print("GLB", OUT, os.path.getsize(OUT) // 1024, "KB")


main()
