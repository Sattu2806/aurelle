"""Soleil: an oval bangle with 64 hand-cut gadroons, the Aurora sunburst unrolled round the wrist."""

import math

from mathutils import Vector

from lib.mesh import TAU, sweep, to_object

META = dict(slug="soleil-bangle", variants=["yellow", "rose", "white"], default="yellow")

A, B = 31.0, 26.5  # inner oval (mm)
WIDTH, THICK = 7.2, 3.1
FLUTES = 64
AMP = 0.42


def build(ctx, pose=None):
    n = FLUTES * 10
    path, normals, sections = [], [], []
    prof_n = 28
    for k in range(n):
        t = TAU * k / n
        p = Vector((math.sin(t) * A, 0, math.cos(t) * B))
        nrm = Vector((math.sin(t) / A, 0, math.cos(t) / B)).normalized()
        path.append(p)
        normals.append(nrm)
        flute = 0.5 + 0.5 * math.cos(t * FLUTES)
        flute = flute ** 1.4
        sec = []
        # outer: a dome across the width carrying the gadroons, which die out at the edges
        for j in range(prof_n + 1):
            s = -1 + 2 * j / prof_n
            edge = max(0.0, 1 - s * s) ** 0.6
            u = THICK * (0.62 + 0.38 * edge) + AMP * flute * edge
            sec.append((u, s * WIDTH / 2))
        # inner: comfort-fit
        for j in range(1, prof_n):
            s = 1 - 2 * j / prof_n
            sec.append((0.18 * (1 - s * s), s * WIDTH / 2 * 0.97))
        sections.append(sec)
    part = sweep(path, lambda i: sections[i], closed_path=True, closed_profile=True, up=lambda i, p: normals[i])
    to_object("soleil", part, ctx.m("metal"), ctx.root, sharp=math.radians(60))
    ctx.focus = {
        "home": dict(target=(0, 0, 0), dir=(0.5, -0.85, 0.2), dist=420),
        "gadroons": dict(target=(A * 0.2, -WIDTH / 2, B + THICK), dir=(0.2, -0.6, 0.75), dist=34),
        "profile": dict(target=(A + THICK, 0, 0), dir=(1, -0.3, 0.1), dist=46),
        "inside": dict(target=(0, 0, -B), dir=(0.1, -0.9, 0.45), dist=60),
        "bangle": dict(target=(0, 0, 0), dir=(0.45, -0.85, 0.2), dist=170),
    }


VIEWS = {
    "hero": dict(azimuth=32, elevation=10, ground=True, fill=0.7, exposure=0.75),
    "detail": dict(target=(6, -3.6, 28.5), azimuth=18, elevation=32, distance=78, ground=True, scale=30, exposure=0.75),
    "staged": dict(azimuth=-24, elevation=12, fill=0.5, exposure=0.6, ground=True, props="travertine_steps", floor_below=40),
}
