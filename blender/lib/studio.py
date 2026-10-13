"""The photo studio: a porcelain sweep, softboxes, black flags for the stones, a long lens."""

import math
import os

import bpy
from mathutils import Vector

from . import materials as M
from .mesh import Part, link, to_object

BACKDROP = (0.86, 0.81, 0.75)  # porcelain sweep, linear


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.unit_settings.system = "METRIC"
    s.unit_settings.scale_length = 0.001  # 1 unit = 1 mm
    return s


def configure(samples=128, res=(1200, 1500), preview=False):
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = d.type == "METAL"
    s.cycles.device = "GPU"
    s.cycles.samples = samples
    s.cycles.use_adaptive_sampling = True
    s.cycles.adaptive_threshold = 0.02 if preview else 0.006
    s.cycles.use_denoising = True
    s.cycles.max_bounces = 24
    s.cycles.diffuse_bounces = 3
    s.cycles.glossy_bounces = 12
    s.cycles.transmission_bounces = 18
    s.cycles.transparent_max_bounces = 16
    s.cycles.caustics_reflective = False
    s.cycles.caustics_refractive = False
    s.cycles.blur_glossy = 0.2
    s.cycles.sample_clamp_indirect = 12.0
    s.render.resolution_x, s.render.resolution_y = res
    s.render.resolution_percentage = 50 if preview else 100
    s.render.film_transparent = False
    s.view_settings.view_transform = "Khronos PBR Neutral"
    s.view_settings.look = "None"
    s.view_settings.exposure = 0.0
    s.render.image_settings.file_format = "WEBP"
    s.render.image_settings.quality = 90
    s.render.image_settings.color_mode = "RGB"
    return s


def world(strength=1.0, color=(0.28, 0.265, 0.25)):
    w = bpy.data.worlds.new("studio")
    bpy.context.scene.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (*color, 1)
    bg.inputs["Strength"].default_value = strength
    return w


def area(name, loc, target, size, energy, shape="RECTANGLE", size_y=None, color=(1, 0.98, 0.95), spread=180):
    d = bpy.data.lights.new(name, "AREA")
    d.shape = shape
    d.size = size
    if size_y is not None:
        d.size_y = size_y
    d.energy = energy
    d.color = color
    d.spread = math.radians(spread)
    o = bpy.data.objects.new(name, d)
    o.location = Vector(loc)
    aim(o, Vector(target))
    return link(o)


def aim(obj, target):
    d = (Vector(target) - obj.location).normalized()
    obj.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()


def card(name, loc, target, w, h, mat):
    """A flat panel facing `target` (black flags, white bounce cards, visible softbox faces)."""
    part = Part().add([(-w / 2, -h / 2, 0), (w / 2, -h / 2, 0), (w / 2, h / 2, 0), (-w / 2, h / 2, 0)], [[0, 1, 2, 3]], smooth=False)
    o = to_object(name, part, mat, sharp=None)
    o.location = Vector(loc)
    aim(o, target)
    o.rotation_euler.rotate_axis("X", math.radians(180))  # face the target
    return o


def sweep_backdrop(width, depth, height, radius, color=BACKDROP, z=0.0):
    """Floor that curves up into a back wall: the seamless paper sweep."""
    pts = []
    n_curve = 24
    # profile in (y, z): front edge -> floor -> curve -> wall top
    pts.append((-depth, z))
    pts.append((depth * 0.5 - radius, z))
    for i in range(1, n_curve + 1):
        a = -math.pi / 2 + (math.pi / 2) * i / n_curve
        pts.append((depth * 0.5 - radius + math.cos(a) * radius, z + radius + math.sin(a) * radius))
    pts.append((depth * 0.5, z + height))
    verts = []
    faces = []
    nx = 2
    for i, (y, zz) in enumerate(pts):
        verts.append((-width / 2, y, zz))
        verts.append((width / 2, y, zz))
    for i in range(len(pts) - 1):
        a = i * nx
        faces.append([a, a + 1, a + 3, a + 2])
    part = Part().add(verts, faces, smooth=True)
    mat = M.diffuse("backdrop", color, 0.75)
    o = to_object("backdrop", part, mat, sharp=None)
    return o


def bounds(objs):
    lo = Vector((1e9, 1e9, 1e9))
    hi = Vector((-1e9, -1e9, -1e9))
    for o in objs:
        if o.type != "MESH":
            continue
        for c in o.bound_box:
            w = o.matrix_world @ Vector(c)
            lo = Vector(map(min, lo, w))
            hi = Vector(map(max, hi, w))
    return lo, hi


def camera(target, azimuth, elevation, distance, lens=100, name="cam", shift=(0, 0)):
    cam = bpy.data.cameras.new(name)
    cam.lens = lens
    cam.sensor_width = 36
    cam.clip_start = 0.5
    cam.clip_end = 20000
    cam.shift_x, cam.shift_y = shift
    o = bpy.data.objects.new(name, cam)
    t = Vector(target)
    az, el = math.radians(azimuth), math.radians(elevation)
    # azimuth 0 = in front (-Y), positive turns towards +X
    off = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el))) * distance
    o.location = t + off
    aim(o, t)
    link(o)
    bpy.context.scene.camera = o
    return o


def frame_distance(radius, lens=100, aspect=0.8, fill=0.62):
    """Distance at which a sphere of `radius` fills `fill` of the short side of a portrait frame."""
    sensor_w = 36.0
    half_fov_w = math.atan(sensor_w / 2 / lens)
    return radius / (math.tan(half_fov_w) * fill)


def studio_lights(center, scale, key=1.0, azimuth=0.0, wall_k=0.0):
    """Two tall strips, a big overhead box, a rim; black flags low left/right for contrast in the stones.

    Offsets are (right, towards-camera, up), so the whole rig turns with the camera.
    """
    c = Vector(center)
    s = scale
    az = math.radians(azimuth)
    right = Vector((math.cos(az), math.sin(az), 0))
    toward = Vector((math.sin(az), -math.cos(az), 0))
    up = Vector((0, 0, 1))

    def at(x, y, z):
        return c + right * (x * s) + toward * (y * s) + up * (z * s)

    e = key * s * s * 14.0  # watts: irradiance ~ P / d^2 and every distance here is a multiple of s
    area("key_top", at(0, 0.6, 2.2), c, s * 2.2, e * 1.6, size_y=s * 1.4)
    area("strip_l", at(-2.0, 1.2, 0.7), c, s * 0.45, e * 0.9, size_y=s * 2.4)
    area("strip_r", at(2.0, 0.9, 0.9), c, s * 0.45, e * 0.75, size_y=s * 2.4)
    area("rim", at(0.4, -2.2, 1.6), c, s * 1.2, e * 0.8, size_y=s * 0.5)
    wall = area("wall", at(0, -0.6, 1.8), at(0, -4.0, 0.4), s * 3.5, e * wall_k, size_y=s * 2.0)
    wall.visible_glossy = False  # lifts the sweep behind the piece, invisible in the metal
    wall.visible_transmission = False
    fill = area("fill", at(0, 3.0, 0.2), c, s * 2.4, e * 0.18, size_y=s * 1.0)
    fill.visible_glossy = False  # lights the scene without mirroring into the stones
    fill.visible_transmission = False
    # softbox faces: seen only in reflections and through the stones, never by the camera or the sweep
    glow = M.emission("softbox", 6.0, (1.0, 0.985, 0.96))
    # broken into strips with dark gaps, so the facets light up in a mosaic instead of one flat patch
    boxes = [(f"box_top{i}", at(-0.9 + 0.6 * i, 0.3, 2.0), 0.32, 1.8) for i in range(4)]
    boxes += [(f"box_l{i}", at(-1.8, 1.1 - 0.6 * i, 0.8), 0.45, 2.4) for i in range(2)]
    boxes += [(f"box_r{i}", at(1.8, 1.0 - 0.6 * i, 1.0), 0.45, 2.4) for i in range(2)]
    boxes += [("box_back", at(0.2, -1.0, 2.2), 1.4, 0.3)]
    for name, pos, w, h in boxes:
        o = card(name, pos, c, s * w, s * h, glow)
        o.visible_camera = False
        o.visible_diffuse = False
        o.visible_shadow = False
    black = M.diffuse("flag_black", (0.004, 0.004, 0.004), 0.9)
    card("flag_l", at(-1.3, 1.6, -0.1), c, s * 1.0, s * 1.6, black)
    card("flag_r", at(1.4, 1.5, 0.1), c, s * 1.0, s * 1.6, black)
    card("flag_top", at(0, -0.4, 2.6), c, s * 0.5, s * 0.5, black)


def camera_mask(cam, target, size):
    """The black card round the lens: what a stone sees of the photographer, and why its arrows read dark."""
    black = M.diffuse("flag_black", (0.004, 0.004, 0.004), 0.9)
    d = (cam.location - Vector(target)).normalized()
    o = card("lens_card", cam.location + d * size * 0.15, target, size, size, black)
    o.visible_camera = False
    return o


def render(path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    s = bpy.context.scene
    s.render.filepath = path
    bpy.ops.render.render(write_still=True)
    return path
