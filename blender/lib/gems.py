"""Brilliant-cut stones built from a girdle outline.

The faceting follows the round brilliant: an octagonal table, 8 stars, 8 bezels and the
upper halves on the crown; 8 mains and the lower halves on the pavilion; a faceted girdle
band between. For a round stone the outline is a circle; a pear uses a pear outline with
its point on a main, as a cutter would. Ideal proportions: table 57 %, crown 34.5 deg,
pavilion 40.75 deg, stars 50 %, lower halves 77 %, thin girdle.

Stones are built table-up (+Z) with the girdle centred on z = 0.
"""

import math

from mathutils import Vector

from .mesh import Part

PROPS = dict(table=0.57, crown=34.5, pavilion=40.75, girdle=0.025, star=0.5, lower=0.77)
DEG = math.pi / 180


def round_outline(radius, n):
    return [Vector((math.cos(math.tau * k / n) * radius, math.sin(math.tau * k / n) * radius, 0)) for k in range(n)]


def pear_outline(length, width, n, beta=24.0, pull=0.42):
    """Pear girdle, point towards -Y (down when the pendant hangs), sampled by arc length.

    Index 0 is the tip, so a main facet runs into the point, and the outline is
    counter-clockwise seen from +Z: tip -> right side -> round end -> left side.
    """
    r = width / 2
    cy = length / 2 - r
    tip = Vector((0, -length / 2, 0))
    b = math.radians(beta)

    def on_circle(a):
        return Vector((math.cos(a) * r, cy + math.sin(a) * r, 0))

    tp = on_circle(-b)  # right tangent point
    tang = Vector((math.sin(b), math.cos(b), 0))  # CCW circle tangent there
    ctrl = tp - tang * ((tp - tip).length * pull)
    right = [tip * (1 - t) ** 2 + ctrl * (2 * (1 - t) * t) + tp * (t * t) for t in (i / 60 for i in range(61))]
    arc = [on_circle(-b + (math.pi + 2 * b) * i / 200) for i in range(1, 200)]
    left = [Vector((-p.x, p.y, 0)) for p in reversed(right)][:-1]
    pts = right + arc + left
    # arc-length resample, closed, starting at the tip
    loop = pts + [pts[0]]
    seg = [(loop[i + 1] - loop[i]).length for i in range(len(loop) - 1)]
    total = sum(seg)
    out = []
    i, acc = 0, 0.0
    for k in range(n):
        d = total * k / n
        while i < len(seg) - 1 and acc + seg[i] < d:
            acc += seg[i]
            i += 1
        t = (d - acc) / seg[i] if seg[i] else 0
        out.append(loop[i].lerp(loop[i + 1], t))
    return out


def faceted(outline, size_ref, sub=1, props=PROPS, center=None):
    """Faceted stone over a girdle outline of 16*sub points (index 0 sits on a main)."""
    n = len(outline)
    assert n == 16 * sub, "outline must have 16*sub points"
    c = center if center is not None else sum(outline, Vector()) / n
    c = Vector((c.x, c.y, 0))
    g = props["girdle"] * size_ref / 2
    yT = g + (1 - props["table"]) * math.tan(props["crown"] * DEG) * size_ref
    yC = -g - math.tan(props["pavilion"] * DEG) * size_ref
    cos_half = math.cos(math.pi / 8)

    def radial(i, frac, z):
        p = outline[i % n]
        q = c + (p - c) * frac
        return Vector((q.x, q.y, z))

    V = []

    def add(p):
        V.append(p)
        return len(V) - 1

    T = [add(radial(2 * sub * k, props["table"], yT)) for k in range(8)]
    mr = props["table"] + props["star"] * (1 - props["table"])
    my = yT + props["star"] * (g - yT)
    S = [add(radial((2 * k + 1) * sub, mr / cos_half, my)) for k in range(8)]
    Gu = [add(Vector((p.x, p.y, g))) for p in outline]
    Gl = [add(Vector((p.x, p.y, -g))) for p in outline]
    lr = 1 - props["lower"]
    ly = -g + props["lower"] * (yC + g)
    L = [add(radial((2 * k + 1) * sub, lr / cos_half, ly)) for k in range(8)]
    C = add(Vector((c.x, c.y, yC)))

    F = []
    F.append(list(T))  # table (orientation fixed below)
    for k in range(8):
        k1, km = (k + 1) % 8, (k + 7) % 8
        F.append([T[k], T[k1], S[k]])
        F.append([T[k], S[km], Gu[2 * sub * k], S[k]])
        # upper halves: fan from the star tip over the girdle points it spans
        a0 = 2 * sub * k
        for j in range(a0, a0 + 2 * sub):
            F.append([S[k], Gu[j % n], Gu[(j + 1) % n]])
        F.append([Gl[2 * sub * k], L[km], C, L[k]])
        for j in range(a0, a0 + 2 * sub):
            F.append([L[k], Gl[(j + 1) % n], Gl[j % n]])
    for j in range(n):
        F.append([Gu[j], Gl[j], Gl[(j + 1) % n], Gu[(j + 1) % n]])

    # the star tips cover only the upper-half span between mains k and k+1, and the bezel
    # quad reaches the main girdle point; together they tile the crown.
    mid = Vector((c.x, c.y, (yT + yC) / 2))
    out = []
    for f in F:
        a, b, d = V[f[0]], V[f[1]], V[f[2]]
        nrm = (b - a).cross(d - a)
        cen = sum((V[i] for i in f), Vector()) / len(f)
        if nrm.dot(cen - mid) < 0:
            f = list(reversed(f))
        out.append(f)
    part = Part().add(V, out, smooth=False)
    return part, dict(crown=yT, culet=yC, girdle=g)


def brilliant(diameter, sub=2):
    r = diameter / 2
    return faceted(round_outline(r, 16 * sub), r, sub)


def pear(length, width, sub=4):
    outline = pear_outline(length, width, 16 * sub)
    # the table centre sits nearer the round end, like a real pear
    cy = length / 2 - width / 2
    center = Vector((0, cy - width * 0.18, 0))
    # proportions from the mean radius: from the half-width the pavilion is too shallow along
    # the length, light escapes through the back and the stone goes dark
    return faceted(outline, (length + width) / 4, sub, center=center)


def carat_to_mm(ct):
    """Round brilliant diameter from carat weight (ideal cut, 3.52 g/cm3)."""
    return 6.5 * (ct ** (1 / 3))
