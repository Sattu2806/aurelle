"""Build one piece: model it, export the GLB for the web viewer, render its photographs.

    blender -b --factory-startup --python-exit-code 1 -P blender/build.py -- <slug> [options]

    --glb                      write public/models/<slug>.glb
    --render hero,detail,staged
    --variants yellow,rose     metals for the hero (default: all the piece offers)
    --samples 160 --preview    preview = half resolution, fewer samples

Every product module in products/ exposes META, build(ctx) and VIEWS.
"""

import argparse
import importlib
import math
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402

from lib import materials as M  # noqa: E402
from lib import studio  # noqa: E402
from lib.mesh import empty  # noqa: E402
from lib.props import PROPS  # noqa: E402

ROOT = os.path.dirname(HERE)
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
ap = argparse.ArgumentParser()
ap.add_argument("slug")
ap.add_argument("--glb", action="store_true")
ap.add_argument("--render", default="")
ap.add_argument("--variants", default="")
ap.add_argument("--samples", type=int, default=160)
ap.add_argument("--preview", action="store_true")
ap.add_argument("--out", default=os.path.join(ROOT, "public"))
ap.add_argument("--suffix", default="")
args = ap.parse_args(argv)

module = importlib.import_module("products." + args.slug.replace("-", "_"))
META = module.META


class Ctx:
    def __init__(self):
        self.root = empty("root", (0, 0, 0))
        self.mats = {
            "metal": M.metal("metal", META["default"]),
            "metal_satin": M.metal("metal_satin", META["default"], roughness=0.32),
            "diamond": M.diamond(),
            "pearl": M.pearl(),
            "mop": M.mop(),
            "crystal": M.crystal(),
            "leather": M.leather(),
            "enamel": M.enamel(),
        }
        self.focus = {}

    def m(self, name):
        return self.mats[name]


def piece_objects(ctx):
    return [o for o in ctx.root.children_recursive if o.type == "MESH"]


def place_focus(ctx, center):
    """focus_<id> = where the camera looks, cam_<id> = where it stands (both in the piece's frame)."""
    for key, f in ctx.focus.items():
        t = Vector(f["target"])
        d = Vector(f["dir"]).normalized() * f["dist"]
        empty(f"focus_{key}", t, ctx.root)
        empty(f"cam_{key}", t + d, ctx.root)


def export_glb(ctx, center, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    root = ctx.root
    root.scale = (0.1, 0.1, 0.1)  # mm -> cm: one viewer unit is a centimetre
    root.location = -center * 0.1
    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action="DESELECT")
    root.select_set(True)
    for o in root.children_recursive:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_extras=True,
        export_materials="EXPORT",
        export_cameras=False,
        export_lights=False,
        export_animations=False,
        export_texcoords=False,
    )
    root.scale = (1, 1, 1)
    root.location = -center
    bpy.context.view_layer.update()
    print("GLB", path, os.path.getsize(path) // 1024, "KB")


def pose(ctx, name):
    """Rebuild the piece in another pose (laid flat, wrapped round a bar) for a staged shot."""
    if getattr(ctx, "pose", "default") == name:
        return
    for o in list(ctx.root.children_recursive):
        bpy.data.objects.remove(o, do_unlink=True)
    ctx.root.location = (0, 0, 0)
    if name == "default":
        module.build(ctx)
    else:
        module.build(ctx, pose=name)
    bpy.context.view_layer.update()
    lo, hi = studio.bounds(piece_objects(ctx))
    ctx.center = (lo + hi) / 2
    ctx.root.location = -ctx.center
    bpy.context.view_layer.update()
    ctx.pose = name


def render_view(ctx, name, view, variants):
    # each view builds its own set; the piece stays
    for o in list(bpy.data.objects):
        if o.get("set"):
            bpy.data.objects.remove(o, do_unlink=True)
    pose(ctx, view.get("pose", "default"))
    before = set(bpy.data.objects)
    lo, hi = studio.bounds(piece_objects(ctx))
    center = (lo + hi) / 2
    radius = (hi - lo).length / 2
    target = Vector(view["target"]) - ctx.center if "target" in view else center
    scale = view.get("scale", radius * 2.2)
    studio.world(view.get("world", 1.0))
    floor_z = lo.z if view.get("ground") else lo.z - radius * view.get("drop", 3.0)
    if "props" in view:
        floor_z = lo.z - view.get("floor_below", radius * 0.6)  # under the set, not through it
    sweep = studio.sweep_backdrop(scale * 30, scale * 8, scale * 12, scale * 2.5, z=floor_z,
                                  color=view.get("backdrop", studio.BACKDROP))
    sweep.rotation_euler.z = math.radians(view.get("azimuth", 0))
    if "props" in view:
        PROPS[view["props"]](ctx, lo, hi)
    studio.studio_lights(target if "target" in view else center, view.get("light_scale", scale), view.get("key", 1.0),
                        view.get("azimuth", 0), view.get("wall", 0.0 if view.get("ground") else 5.0))
    dist = view.get("distance") or studio.frame_distance(radius, view.get("lens", 100), fill=view.get("fill", 0.62))
    studio.camera(target, view.get("azimuth", 0), view.get("elevation", 18), dist, view.get("lens", 100),
                  shift=view.get("shift", (0, 0)))
    studio.camera_mask(bpy.context.scene.camera, target, view.get("mask", scale * 1.1))
    if "dof" in view:
        cam = bpy.context.scene.camera.data
        cam.dof.use_dof = True
        cam.dof.focus_distance = dist
        cam.dof.aperture_fstop = view["dof"]
    for o in set(bpy.data.objects) - before:
        o["set"] = True
    s = bpy.context.scene
    s.view_settings.exposure = view.get("exposure", 0.0)
    out = []
    for v in variants:
        M.set_metal(ctx.mats["metal"], v)
        M.set_metal(ctx.mats["metal_satin"], v)
        fname = f"{name}-{v}{args.suffix}.webp" if name == "hero" else f"{name}{args.suffix}.webp"
        path = os.path.join(args.out, "images", "products", META["slug"], fname)
        t0 = time.time()
        studio.render(path)
        print("RENDER", path, f"{time.time() - t0:.1f}s")
        out.append(path)
    M.set_metal(ctx.mats["metal"], META["default"])
    M.set_metal(ctx.mats["metal_satin"], META["default"])
    return out


def main():
    studio.reset()
    ctx = Ctx()
    module.build(ctx)
    bpy.context.view_layer.update()
    lo, hi = studio.bounds(piece_objects(ctx))
    center = (lo + hi) / 2
    # centre the piece on the world origin; focus points are authored in the build frame
    place_focus(ctx, center)
    ctx.center = center
    ctx.root.location = -center
    bpy.context.view_layer.update()
    print("SIZE mm", tuple(round(x, 2) for x in (hi - lo)))
    if args.glb:
        export_glb(ctx, center, os.path.join(args.out, "models", f"{META['slug']}.glb"))
    views = [v for v in args.render.split(",") if v]
    if views:
        studio.configure(args.samples if not args.preview else min(args.samples, 48), preview=args.preview)
        for name in views:
            view = module.VIEWS[name]
            variants = [x for x in args.variants.split(",") if x] or (META["variants"] if name == "hero" else [META["default"]])
            if name != "hero":
                variants = variants[:1]
            render_view(ctx, name, view, variants)


main()
if os.environ.get("AURELLE_DEBUG"):
    exec(open(os.environ["AURELLE_DEBUG"]).read())
