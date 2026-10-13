"""Build Aurelle's consultant with MPFB (MakeHuman, CC0 assets) and export her for the web.

    sh blender/consultant/build.sh            # GLB + a preview render
    sh blender/consultant/build.sh --preview  # preview render only

She is a Eurasian woman in her late twenties (young Eurasian skin texture),
a sleek dark ponytail and a double-breasted black trouser suit. The rig is MPFB's "default" rig (163 bones, with
face bones for blinking, gaze and smiling); her mouth has the 22 Microsoft viseme shape
keys for lip-sync. Everything is exported as one GLB with WebP textures.
"""

import importlib
import math
import os
import sys

import bpy
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT_GLB = os.path.join(ROOT, "public", "models", "consultant.glb")
OUT_PREVIEW = os.path.join(os.path.dirname(__file__), "..", ".mpfb", "consultant-preview.png")
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
PREVIEW_ONLY = "--preview" in argv
NO_RENDER = "--no-render" in argv

LOOK = dict(
    macro={"gender": 1.0, "age": 0.42, "muscle": 0.45, "weight": 0.42, "proportions": 0.85, "height": 0.62,
           "cupsize": 0.45, "firmness": 0.6, "race": {"asian": 0.5, "caucasian": 0.5, "african": 0.0}},
    skin="onlytheghosts_young_eurasian_female.mhmat",
    eyes="low-poly.mhclo",
    eyebrows="eyebrow010.mhclo",  # a soft, groomed arch with some fullness
    eyelashes="eyelashes02.mhclo",
    teeth="teeth_base.mhclo",
    tongue="tongue01.mhclo",
    hair="ponytail01.mhclo",
    clothes=["toigo_female_double-breasted_suit.mhclo", "toigo_ballet_flats.mhclo"],
)


def mpfb(path, name):
    for mod in list(sys.modules):
        if mod.endswith(path):
            return getattr(importlib.import_module(mod), name)
    raise ImportError(path)


HumanService = mpfb("mpfb.services.humanservice", "HumanService")
AssetService = mpfb("mpfb.services.assetservice", "AssetService")
FaceService = mpfb("mpfb.services.faceservice", "FaceService")
TargetService = mpfb("mpfb.services.targetservice", "TargetService")

# her face: an oval head, high cheekbones, lifted eyes, a fine nose, fuller lips, a soft jaw
FACE = {
    "head-oval": 0.7, "head-scale-horiz-decr": 0.12, "head-scale-vert-incr": 0.06,
    "chin-width-decr": 0.45, "chin-prominent-decr": 0.2, "chin-height-decr": 0.15, "chin-bones-decr": 0.3,
    "l-cheek-bones-incr": 0.35, "r-cheek-bones-incr": 0.35, "l-cheek-volume-decr": 0.2, "r-cheek-volume-decr": 0.2,
    "l-eye-scale-incr": 0.35, "r-eye-scale-incr": 0.35, "l-eye-corner2-up": 0.3, "r-eye-corner2-up": 0.3,
    "l-eye-height2-incr": 0.2, "r-eye-height2-incr": 0.2,
    "eyebrows-trans-up": 0.12, "eyebrows-angle-up": 0.3,
    "nose-scale-horiz-decr": 0.35, "nose-point-width-decr": 0.45, "nose-volume-decr": 0.25, "nose-scale-vert-decr": 0.1,
    "nose-nostrils-width-decr": 0.3,
    "mouth-upperlip-volume-incr": 0.45, "mouth-lowerlip-volume-incr": 0.5, "mouth-cupidsbow-incr": 0.4,
    "mouth-angles-up": 0.25, "mouth-scale-horiz-decr": 0.08,
}
ExportService = mpfb("mpfb.services.exportservice", "ExportService")
ObjectService = mpfb("mpfb.services.objectservice", "ObjectService")


def find(name, subdir):
    path = AssetService.find_asset_absolute_path(name, asset_subdir=subdir)
    if path is None:
        raise RuntimeError(f"{subdir}/{name} not found: are the asset packs unzipped into the MPFB user data?")
    return path


def build():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    basemesh = HumanService.create_human(macro_detail_dict=LOOK["macro"])
    TargetService.bulk_load_targets(basemesh, [{"target": k, "value": v} for k, v in FACE.items()])
    HumanService.set_character_skin(find(LOOK["skin"], "skins"), basemesh, skin_type="GAMEENGINE")
    HumanService.add_builtin_rig(basemesh, "default")
    for subdir, name, kind in (
        ("eyes", LOOK["eyes"], "Eyes"),
        ("eyebrows", LOOK["eyebrows"], "Eyebrows"),
        ("eyelashes", LOOK["eyelashes"], "Eyelashes"),
        ("teeth", LOOK["teeth"], "Teeth"),
        ("tongue", LOOK["tongue"], "Tongue"),
        ("hair", LOOK["hair"], "Hair"),
    ):
        HumanService.add_mhclo_asset(find(name, subdir), basemesh, asset_type=kind, material_type="GAMEENGINE")
    for name in LOOK["clothes"]:
        HumanService.add_mhclo_asset(find(name, "clothes"), basemesh, asset_type="Clothes", material_type="GAMEENGINE")
    # lip-sync: the Microsoft viseme set as shape keys, carried onto teeth and tongue
    FaceService.load_targets(basemesh, load_microsoft_visemes=True)
    FaceService.interpolate_targets(basemesh)
    recolour()
    return basemesh


def _pixels(img):
    import numpy as np
    a = np.empty(img.size[0] * img.size[1] * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(-1, 4)


def _store(img, a):
    img.pixels.foreach_set(a.ravel())
    img.update()
    img.pack()


def recolour():
    """House colours: a near-black suit with an ivory shirt and a champagne tie; espresso hair."""
    import numpy as np
    print("IMAGES", [(i.name, os.path.basename(i.filepath)) for i in bpy.data.images])
    for img in bpy.data.images:
        name = os.path.basename(img.filepath or img.name).lower()
        if name.startswith("db-suit-fem") and "norm" not in name and "spec" not in name:
            px = _pixels(img)
            rgb = px[:, :3]
            lum = rgb @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
            sat = rgb.max(1) - rgb.min(1)
            fabric = (lum < 0.62) & (sat < 0.22)
            accent = sat >= 0.22  # the floral tie and the buttons
            out = rgb.copy()
            out[fabric] = (lum[fabric, None] / 0.42) * np.array([0.055, 0.05, 0.048], dtype=np.float32)
            gold = np.array([0.80, 0.64, 0.38], dtype=np.float32)
            out[accent] = np.clip(lum[accent, None] * 1.6, 0.25, 1.0) * gold
            shirt = ~fabric & ~accent
            out[shirt] = rgb[shirt] * np.array([1.0, 0.985, 0.955], dtype=np.float32)
            px[:, :3] = out
            _store(img, px)
            print("RECOLOUR suit", img.name)
        elif name.startswith("hair_bun") or "bob" in name or "ponytail" in name:
            px = _pixels(img)
            px[:, :3] = px[:, :3] * np.array([0.42, 0.30, 0.24], dtype=np.float32)
            _store(img, px)
            print("RECOLOUR hair", img.name)


def export(basemesh):
    root = ExportService.create_character_copy(basemesh, name_suffix="_export")
    export_base = ObjectService.find_object_of_type_amongst_nearest_relatives(root, "Basemesh")
    ExportService.bake_modifiers_remove_helpers(export_base, bake_masks=True, bake_subdiv=False, remove_helpers=True, also_proxy=True)
    for child in [root, *ObjectService.get_list_of_children(root)]:
        if child.type == "MESH":
            keep_only_visemes(child)
    seat_brows(export_base, ObjectService.get_list_of_children(root))
    # web-sized textures
    for img in bpy.data.images:
        if img.size[0] > 2048 or img.size[1] > 2048:
            k = 2048 / max(img.size)
            img.scale(int(img.size[0] * k), int(img.size[1] * k))
    bpy.ops.object.select_all(action="DESELECT")
    root.select_set(True)
    for child in ObjectService.get_list_of_children(root):
        child.select_set(True)
    bpy.context.view_layer.objects.active = root
    os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB,
        export_format="GLB",
        use_selection=True,
        export_apply=False,
        export_yup=True,
        export_skins=True,
        export_morph=True,
        export_morph_normal=False,
        export_animations=False,
        export_image_format="WEBP",
        export_image_quality=82,
        export_materials="EXPORT",
    )
    print("GLB", OUT_GLB, os.path.getsize(OUT_GLB) // 1024, "KB")
    return root


VISEMES = set(FaceService.__module__ and mpfb("mpfb.services.faceservice", "MICROSOFT_VISEMES"))


def keep_only_visemes(obj):
    """Bake the body-shaping keys into the base shape; keep the visemes as offsets on top of it."""
    import numpy as np
    keys = obj.data.shape_keys
    if not keys:
        return
    n = len(obj.data.vertices)
    blocks = list(keys.key_blocks)
    basis = blocks[0]

    def co(block):
        a = np.empty(n * 3, dtype=np.float32)
        block.data.foreach_get("co", a)
        return a

    base0 = co(basis)
    for b in blocks:
        if b.name in VISEMES:
            b.value = 0.0
    shaped = np.zeros(n * 3, dtype=np.float32) + base0
    for b in blocks[1:]:
        if b.name not in VISEMES and not b.mute and b.value:
            shaped += (co(b) - base0) * b.value
    visemes = {b.name: co(b) - base0 for b in blocks[1:] if b.name in VISEMES and obj.name.split(".")[0] not in ("hair_bun_brown",)}
    obj.shape_key_clear()
    obj.data.vertices.foreach_set("co", shaped)
    if not visemes:
        return
    b0 = obj.shape_key_add(name="Basis", from_mix=False)
    for name in sorted(visemes):
        k = obj.shape_key_add(name=name, from_mix=False)
        k.data.foreach_set("co", shaped + visemes[name])
    print("SHAPEKEYS", obj.name, len(visemes))


BROW_CLEARANCE = 0.0005  # metres above the skin


def seat_brows(body, objects):
    """Lay the brow cards on the skin.

    MPFB fits the brows to the stock brow ridge; on this face a third of their vertices end up
    inside the skin (by up to 0.6 mm), so the low-poly head that the web draws hides patches of
    them. Each vertex moves along the nearest skin normal to sit just above the surface.
    """
    import bmesh
    from mathutils.bvhtree import BVHTree

    bm = bmesh.new()
    bm.from_mesh(body.data)
    bm.transform(body.matrix_world)
    bm.normal_update()
    tree = BVHTree.FromBMesh(bm)
    for o in objects:
        if o.type != "MESH" or "eyebrow" not in o.name.lower():
            continue
        mw = o.matrix_world
        inv = mw.inverted()
        moved = []
        for v in o.data.vertices:
            p = mw @ v.co
            loc, n, _, _ = tree.find_nearest(p)
            s = (p - loc).dot(n)
            v.co = inv @ (p + n * (BROW_CLEARANCE - s))
            moved.append(abs(BROW_CLEARANCE - s) * 1000)
        o.data.update()
        print(f"SEAT {o.name}: {len(moved)} verts, moved up to {max(moved):.2f} mm")
    bm.free()


def preview(basemesh):
    """A quick Cycles portrait to judge her look."""
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = d.type == "METAL"
    s.cycles.device = "GPU"
    s.cycles.samples = 64
    s.cycles.use_denoising = True
    s.render.resolution_x, s.render.resolution_y = 900, 1200
    s.view_settings.view_transform = "AgX"
    w = bpy.data.worlds.new("w")
    s.world = w
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs["Color"].default_value = (0.5, 0.47, 0.44, 1)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    s.collection.objects.link(cam)
    cam.data.lens = 70
    cam.location = Vector((0.25, -3.4, 1.35))
    d = Vector((0, 0, 1.15)) - cam.location
    cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
    s.camera = cam
    for loc, energy, size in (((-1.5, -2.2, 2.4), 260, 1.5), ((2.0, -1.5, 1.8), 90, 1.0), ((0.5, 2.0, 2.4), 160, 1.0)):
        L = bpy.data.lights.new("l", "AREA")
        L.energy, L.size = energy, size
        o = bpy.data.objects.new("l", L)
        s.collection.objects.link(o)
        o.location = Vector(loc)
        o.rotation_euler = (Vector((0, 0, 1.2)) - o.location).to_track_quat("-Z", "Y").to_euler()
    s.render.filepath = OUT_PREVIEW
    bpy.ops.render.render(write_still=True)
    # and a portrait
    cam.data.lens = 120
    cam.location = Vector((0.12, -1.6, 1.58))
    cam.rotation_euler = (Vector((0, 0, 1.55)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    s.render.filepath = OUT_PREVIEW.replace(".png", "-face.png")
    bpy.ops.render.render(write_still=True)
    print("PREVIEW", OUT_PREVIEW)


base = build()
print("BONES", len(base.parent.data.bones) if base.parent else 0)
print("SHAPEKEYS", [k.name for k in base.data.shape_keys.key_blocks][:30] if base.data.shape_keys else [])
print("OBJECTS", [(o.name, o.type) for o in bpy.data.objects])
if not NO_RENDER:
    preview(base)
if os.environ.get("AURELLE_DEBUG"):
    exec(open(os.environ["AURELLE_DEBUG"]).read())
if not PREVIEW_ONLY:
    export(base)
