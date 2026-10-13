"""Jeweller's parts: claws, collets, galleries, shanks, links, bails, posts."""

import math

from mathutils import Matrix, Vector

from .mesh import (
    TAU,
    Part,
    circle2,
    ellipse2,
    lathe,
    look_frame,
    sweep,
    transport_frames,
    tube,
    uv_sphere,
)


def bezier(p0, p1, p2, n=10):
    p0, p1, p2 = Vector(p0), Vector(p1), Vector(p2)
    return [p0 * (1 - t) ** 2 + p1 * (2 * (1 - t) * t) + p2 * (t * t) for t in (i / n for i in range(n + 1))]


def claw(base, ctrl, tip, r0, r1, sides=10, steps=12):
    """A tapered claw along a quadratic curve with a domed (beaded) tip."""
    path = bezier(base, ctrl, tip, steps)
    n = len(path) - 1
    part = tube(path, lambda i: r0 + (r1 - r0) * (i / n), sides=sides, caps=True)
    part.merge(uv_sphere(r1 * 1.08, 8, 12, center=tip))
    return part


def crown_setting(stone_r, crown_h, pavilion_d, claws=6, claw_r=None, base_z=None, base_r=None, phase=0.0, rails=2):
    """A claw head for a round stone seated table-up at the origin (girdle on z = 0)."""
    claw_r = claw_r or max(0.28, stone_r * 0.11)
    base_z = base_z if base_z is not None else -pavilion_d - 0.6
    base_r = base_r if base_r is not None else stone_r * 0.42
    part = Part()
    for k in range(claws):
        a = phase + TAU * k / claws
        d = Vector((math.cos(a), math.sin(a), 0))
        girdle = d * (stone_r + claw_r * 0.55)
        base = d * base_r + Vector((0, 0, base_z))
        ctrl = d * (stone_r + claw_r * 0.9) + Vector((0, 0, -pavilion_d * 0.35))
        tip = d * (stone_r * 0.84) + Vector((0, 0, crown_h * 0.42))
        path_lo = bezier(base, ctrl, girdle, 10)
        path_hi = bezier(girdle, girdle + Vector((0, 0, crown_h * 0.32)) + d * (claw_r * 0.2), tip, 6)
        path = path_lo + path_hi[1:]
        n = len(path) - 1
        part.merge(tube(path, lambda i: claw_r * (1.15 - 0.3 * (i / n)), sides=10, caps=True))
        part.merge(uv_sphere(claw_r * 0.92, 8, 12, center=tip))
    # gallery rails tie the claws together under the stone
    for j in range(rails):
        t = 0.38 + 0.36 * j
        z = -pavilion_d * t
        r = stone_r * (1 - t * 0.62) + claw_r * 0.6
        ring = [Vector((math.cos(a) * r, math.sin(a) * r, z)) for a in (TAU * i / 72 for i in range(72))]
        part.merge(tube(ring, claw_r * 0.62, sides=8, closed=True))
    return part


def collet(stone_r, crown_h, pavilion_d, wall=0.32, lip=0.12, segs=64, depth=None):
    """An open-backed bezel cup; the lip rolls just over the girdle."""
    depth = depth if depth is not None else pavilion_d * 0.8
    r_in = stone_r - 0.02
    r_out = stone_r + wall
    top = crown_h * 0.22
    prof = [
        (r_in * 0.62, -depth),
        (r_out * 0.86, -depth),
        (r_out, -depth * 0.35),
        (r_out, top * 0.6),
        (r_out - wall * 0.35, top),
        (r_in - lip, top * 0.96),
        (r_in - lip * 0.3, top * 0.55),
        (r_in, 0.0),
        (r_in * 0.8, -depth * 0.55),
    ]
    return lathe(prof, segs, closed=True)


def oval_link(length, width, wire, segs=14, sides=6):
    """Oval link of outer size length x width, long axis along X, lying in the XY plane."""
    a = (length - wire) / 2
    b = (width - wire) / 2
    path = [Vector((math.cos(TAU * k / segs) * a, math.sin(TAU * k / segs) * b, 0)) for k in range(segs)]
    return tube(path, wire / 2, sides=sides, closed=True)


def cable_chain(path, pitch, wire, width_ratio=0.62, segs=12, sides=6, twist_start=0.0):
    """Interlocking oval links along `path` (already resampled at `pitch`), alternating 90 deg."""
    T, N, B = transport_frames(path, closed=False)
    inner = pitch + wire  # inner length so neighbours interlock
    length = inner + 2 * wire
    width = inner * width_ratio + 2 * wire
    link = oval_link(length, width, wire, segs, sides)
    part = Part()
    for i in range(len(path) - 1):
        c = (path[i] + path[i + 1]) / 2
        t = (path[i + 1] - path[i]).normalized()
        n = N[i] - t * N[i].dot(t)
        n.normalize()
        ang = twist_start + (math.pi / 2) * (i % 2)
        n2 = n * math.cos(ang) + t.cross(n) * math.sin(ang)
        b = t.cross(n2)
        m = Matrix((
            (t.x, b.x, n2.x, c.x),
            (t.y, b.y, n2.y, c.y),
            (t.z, b.z, n2.z, c.z),
            (0, 0, 0, 1),
        ))
        part.merge(link, m)
    return part


def jump_ring(center, normal, radius, wire, segs=24, sides=8):
    m = look_frame(center, normal)
    ring = [Vector((math.cos(TAU * k / segs) * radius, math.sin(TAU * k / segs) * radius, 0)) for k in range(segs)]
    return tube(ring, wire / 2, sides=sides, closed=True).transformed(m)


def ring_band(inner_r, width, thickness, segs=160, taper=None, profile_pts=20, comfort=0.18):
    """A ring shank in the XZ plane (finger axis along Y), top of the ring at +Z.

    `taper(angle)` -> (width_scale, thickness_scale), angle 0 at the top.
    Profile: domed outside, gently convex comfort-fit inside.
    """
    def section(w, th):
        pts = []
        h = profile_pts
        # outer dome from one edge to the other (u = radial, v = width)
        for k in range(h + 1):
            s = -1 + 2 * k / h  # -1..1 across the width
            u = th / 2 - (th * 0.35) * (s * s) ** 1.6
            pts.append((u, s * w / 2))
        # inner comfort-fit back across
        for k in range(1, h):
            s = 1 - 2 * k / h
            u = -th / 2 + comfort * th * (1 - s * s) * 0.5
            pts.append((u, s * w / 2 * 0.96))
        return pts  # counter-clockwise in (u, v): outward normals

    r_mid = inner_r + thickness / 2
    path = []
    sections = []
    for k in range(segs):
        t = TAU * k / segs  # 0 at top
        path.append(Vector((math.sin(t) * r_mid, 0, math.cos(t) * r_mid)))
        ws, ts = taper(t) if taper else (1.0, 1.0)
        th = thickness * ts
        sec = section(width * ws, th)
        # keep the inner surface round: shift the section so its inner edge sits on inner_r
        shift = (inner_r + th / 2) - r_mid
        sections.append([(u + shift, v) for u, v in sec])
    return sweep(path, lambda i: sections[i], closed_path=True, closed_profile=True,
                 up=lambda i, p: Vector((p.x, 0, p.z)).normalized())


def post(base, direction, length=10.0, radius=0.42):
    d = Vector(direction).normalized()
    path = [Vector(base) + d * (length * i / 6) for i in range(7)]
    part = tube(path, radius, sides=10, caps=True)
    # a groove-free push back: a small scroll disc two thirds along
    m = look_frame(Vector(base) + d * (length * 0.8), d)
    back = lathe([(0.0, -0.7), (1.7, -0.6), (2.05, -0.15), (1.85, 0.2), (0.9, 0.42), (0.6, 0.75), (0.0, 0.75)], 40)
    part.merge(back.transformed(m))
    return part


def bead(center, r):
    return uv_sphere(r, 8, 12, center=center)


def seat_stones(stones, frames):
    """Place a stone Part at each 4x4 frame (stone table along the frame's +Z)."""
    out = Part()
    for m in frames:
        out.merge(stones, m)
    return out


def ellipse_path(a, b, n, z=0.0):
    return [Vector((math.cos(TAU * k / n) * a, math.sin(TAU * k / n) * b, z)) for k in range(n)]
