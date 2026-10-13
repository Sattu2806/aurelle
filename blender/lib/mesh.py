"""Mesh building blocks: a vertex/face accumulator and the sweeps every piece is made of.

Units are millimetres, Blender Z-up. The front of every piece faces -Y (towards the
default camera), which glTF's Y-up conversion turns into +Z for three.js.
"""

import math

import bmesh
import bpy
from mathutils import Matrix, Quaternion, Vector

TAU = math.tau


def v3(x, y=None, z=None):
    if y is None:
        return Vector(x)
    return Vector((x, y, z))


class Part:
    """Vertices and faces for one material. Faces carry their own smooth flag."""

    def face_toward(self, point):
        """Wind every face so its normal points at `point` (the inside of a room)."""
        point = Vector(point)
        for i, f in enumerate(self.f):
            a, b, c = self.v[f[0]], self.v[f[1]], self.v[f[2]]
            n = (b - a).cross(c - a)
            centre = sum((self.v[k] for k in f), Vector()) / len(f)
            if n.dot(point - centre) < 0:
                self.f[i] = list(reversed(f))
        return self

    def __init__(self):
        self.v = []
        self.f = []
        self.smooth = []

    def add(self, verts, faces, smooth=True, xf=None):
        o = len(self.v)
        for p in verts:
            p = Vector(p)
            self.v.append(xf @ p if xf is not None else p)
        for f in faces:
            self.f.append([i + o for i in f])
            self.smooth.append(smooth)
        return self

    def merge(self, other, xf=None):
        o = len(self.v)
        for p in other.v:
            self.v.append(xf @ p if xf is not None else p.copy())
        for f, s in zip(other.f, other.smooth):
            self.f.append([i + o for i in f])
            self.smooth.append(s)
        return self

    def transformed(self, xf):
        out = Part()
        out.merge(self, xf)
        return out

    def empty(self):
        return not self.f


def link(obj, parent=None):
    bpy.context.scene.collection.objects.link(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def to_object(name, part, material, parent=None, sharp=math.radians(32), recalc=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(p) for p in part.v], [], part.f)
    me.validate(clean_customdata=False)
    if recalc:
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me)
        bm.free()
    me.update()
    for poly, s in zip(me.polygons, part.smooth):
        poly.use_smooth = s
    if sharp is not None:
        me.set_sharp_from_angle(angle=sharp)
    if material is not None:
        me.materials.append(material)
    obj = bpy.data.objects.new(name, me)
    return link(obj, parent)


def empty(name, location, parent=None, **props):
    obj = bpy.data.objects.new(name, None)
    obj.empty_display_size = 1.0
    obj.location = Vector(location)
    for k, val in props.items():
        obj[k] = val
    return link(obj, parent)


# ---------------------------------------------------------------- paths & frames


def catmull(points, n, closed=False):
    """Centripetal-ish uniform Catmull-Rom through `points`, `n` samples per span."""
    pts = [Vector(p) for p in points]
    out = []
    m = len(pts)
    spans = m if closed else m - 1
    for i in range(spans):
        p0 = pts[(i - 1) % m] if closed else pts[max(i - 1, 0)]
        p1 = pts[i % m]
        p2 = pts[(i + 1) % m]
        p3 = pts[(i + 2) % m] if closed else pts[min(i + 2, m - 1)]
        for s in range(n):
            t = s / n
            t2, t3 = t * t, t * t * t
            out.append(
                0.5
                * (
                    (2 * p1)
                    + (-p0 + p2) * t
                    + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2
                    + (-p0 + 3 * p1 - 3 * p2 + p3) * t3
                )
            )
    if not closed:
        out.append(pts[-1].copy())
    return out


def resample(path, step, closed=False):
    """Even arc-length samples, `step` apart (the last spacing absorbs the remainder)."""
    pts = list(path) + ([path[0]] if closed else [])
    seg = [(pts[i + 1] - pts[i]).length for i in range(len(pts) - 1)]
    total = sum(seg)
    count = max(2, round(total / step))
    out = []
    for k in range(count + (0 if closed else 1)):
        d = total * k / count
        i = 0
        while i < len(seg) - 1 and d > seg[i]:
            d -= seg[i]
            i += 1
        t = d / seg[i] if seg[i] else 0
        out.append(pts[i].lerp(pts[i + 1], min(t, 1.0)))
    return out


def path_length(path, closed=False):
    pts = list(path) + ([path[0]] if closed else [])
    return sum((pts[i + 1] - pts[i]).length for i in range(len(pts) - 1))


def tangents(path, closed):
    n = len(path)
    out = []
    for i in range(n):
        if closed:
            a, b = path[(i - 1) % n], path[(i + 1) % n]
        else:
            a, b = path[max(i - 1, 0)], path[min(i + 1, n - 1)]
        out.append((b - a).normalized())
    return out


def transport_frames(path, closed=False, up=None):
    """Parallel-transport frames (T, N, B). With `up`, N is the component of `up` normal to T."""
    T = tangents(path, closed)
    if up is not None:
        N = []
        for i, t in enumerate(T):
            u = up(i, path[i]) if callable(up) else Vector(up)
            n = (u - t * u.dot(t))
            N.append(n.normalized())
        return T, N, [t.cross(n) for t, n in zip(T, N)]
    t0 = T[0]
    ref = Vector((0, 0, 1)) if abs(t0.z) < 0.9 else Vector((1, 0, 0))
    N = [(ref - t0 * ref.dot(t0)).normalized()]
    for i in range(1, len(T)):
        q = T[i - 1].rotation_difference(T[i])
        n = q @ N[-1]
        n = (n - T[i] * n.dot(T[i])).normalized()
        N.append(n)
    if closed and len(T) > 2:
        q = T[-1].rotation_difference(T[0])
        n_end = q @ N[-1]
        ang = math.atan2(T[0].dot(n_end.cross(N[0])), n_end.dot(N[0]))
        for i in range(len(N)):
            N[i] = Quaternion(T[i], ang * i / len(N)) @ N[i]
    return T, N, [t.cross(n) for t, n in zip(T, N)]


# ---------------------------------------------------------------- sweeps


def sweep(path, profile, closed_path=False, closed_profile=True, up=None, caps=True, smooth=True):
    """Sweep a 2D profile [(u, v)] along a 3D path. u runs along N, v along B.

    `profile` may be a function i -> [(u, v)] so the section can change along the path.
    """
    T, N, B = transport_frames(path, closed_path, up)
    part = Part()
    rings = []
    for i, p in enumerate(path):
        prof = profile(i) if callable(profile) else profile
        rings.append([p + N[i] * u + B[i] * w for u, w in prof])
    m = len(rings[0])
    verts = [q for r in rings for q in r]
    faces = []
    nrings = len(rings)
    spans = nrings if closed_path else nrings - 1
    pspans = m if closed_profile else m - 1
    for i in range(spans):
        a, b = i * m, ((i + 1) % nrings) * m
        for j in range(pspans):
            j1 = (j + 1) % m
            faces.append([a + j, a + j1, b + j1, b + j])
    part.add(verts, faces, smooth)
    if caps and not closed_path and closed_profile:
        cap_ring(part, list(range(0, m)), reverse=False, smooth=False)
        cap_ring(part, list(range((nrings - 1) * m, nrings * m)), reverse=True, smooth=False)
    return part


def cap_ring(part, idx, reverse=False, smooth=False):
    """Fan-cap a ring of vertex indices with a centre vertex."""
    c = sum((part.v[i] for i in idx), Vector()) / len(idx)
    ci = len(part.v)
    part.v.append(c)
    m = len(idx)
    for j in range(m):
        a, b = idx[j], idx[(j + 1) % m]
        part.f.append([ci, a, b] if reverse else [ci, b, a])
        part.smooth.append(smooth)


def circle2(r, n, start=0.0):
    return [(math.cos(start + TAU * k / n) * r, math.sin(start + TAU * k / n) * r) for k in range(n)]


def ellipse2(a, b, n):
    return [(math.cos(TAU * k / n) * a, math.sin(TAU * k / n) * b) for k in range(n)]


def rounded_rect2(w, h, r, n_corner=5):
    """Rounded rectangle section, w along u, h along v, counter-clockwise."""
    r = min(r, w / 2, h / 2)
    pts = []
    corners = [(w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)]
    for cx, cy, a0 in corners:
        for k in range(n_corner + 1):
            a = math.radians(a0 + 90 * k / n_corner)
            pts.append((cx + math.cos(a) * r, cy + math.sin(a) * r))
    return pts


def tube(path, radius, sides=12, closed=False, caps=True, smooth=True, up=None):
    """Circular tube along a path. `radius` may be a function i -> r."""
    prof = (lambda i: circle2(radius(i), sides)) if callable(radius) else circle2(radius, sides)
    return sweep(path, prof, closed_path=closed, closed_profile=True, up=up, caps=caps, smooth=smooth)


def lathe(profile, segs=64, smooth=True, close_top=False, close_bottom=False, closed=False):
    """Revolve [(r, z)] around Z. Points with r == 0 collapse to a single pole.

    `closed` joins the last profile point back to the first (a solid ring cross-section).
    """
    part = Part()
    rows = []
    for r, z in profile:
        if r <= 1e-9:
            part.v.append(Vector((0, 0, z)))
            rows.append([len(part.v) - 1] * segs)
        else:
            row = []
            for k in range(segs):
                a = TAU * k / segs
                part.v.append(Vector((math.cos(a) * r, math.sin(a) * r, z)))
                row.append(len(part.v) - 1)
            rows.append(row)
    nrow = len(rows)
    for i in range(nrow if closed else nrow - 1):
        i1 = (i + 1) % nrow
        for k in range(segs):
            k1 = (k + 1) % segs
            q = [rows[i][k], rows[i][k1], rows[i1][k1], rows[i1][k]]
            uq = []
            for x in q:
                if x not in uq:
                    uq.append(x)
            if len(uq) >= 3:
                part.f.append(uq)
                part.smooth.append(smooth)
    if close_bottom and profile[0][0] > 1e-9:
        cap_ring(part, rows[0], reverse=False)
    if close_top and profile[-1][0] > 1e-9:
        cap_ring(part, rows[-1], reverse=True)
    return part


def uv_sphere(r, rings=24, segs=48, center=(0, 0, 0), smooth=True):
    prof = [(math.sin(math.pi * i / rings) * r, -math.cos(math.pi * i / rings) * r) for i in range(rings + 1)]
    prof[0] = (0, -r)
    prof[-1] = (0, r)
    part = lathe(prof, segs, smooth)
    return part.transformed(Matrix.Translation(Vector(center)))


def box(w, d, h, center=(0, 0, 0)):
    x, y, z = w / 2, d / 2, h / 2
    vs = [(-x, -y, -z), (x, -y, -z), (x, y, -z), (-x, y, -z), (-x, -y, z), (x, -y, z), (x, y, z), (-x, y, z)]
    fs = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]
    part = Part().add(vs, fs, smooth=False)
    return part.transformed(Matrix.Translation(Vector(center)))


def frame_matrix(origin, x, y, z):
    """Matrix whose columns are the given axes, placed at origin."""
    m = Matrix((
        (x[0], y[0], z[0], origin[0]),
        (x[1], y[1], z[1], origin[1]),
        (x[2], y[2], z[2], origin[2]),
        (0, 0, 0, 1),
    ))
    return m


def look_frame(origin, forward, up=(0, 0, 1)):
    """Frame whose +Z points along `forward` (used to seat stones: table faces +Z)."""
    z = Vector(forward).normalized()
    u = Vector(up)
    if abs(u.dot(z)) > 0.99:
        u = Vector((1, 0, 0)) if abs(z.x) < 0.9 else Vector((0, 1, 0))
    x = u.cross(z).normalized()
    y = z.cross(x)
    return frame_matrix(Vector(origin), x, y, z)
