"""A compact aluminium keyboard with the Hungarian layout, and the trackpad beside it. The keys are
modelled one by one; their legends are one picture, laid over the whole board."""

from __future__ import annotations

import math
import os

import bmesh
from PIL import Image, ImageDraw, ImageFont

from . import materials as M
from .cards import font
from .util import mesh_object, smooth_by_angle

W, D, H = 0.28, 0.115, 0.007          # the plate
U, V = 0.01805, 0.0192                # one key and its gap, across and along
GAP = 0.0021
PX = 10000                            # pixels per metre of the legends
ART = os.path.join(os.path.dirname(__file__), '..', 'out', 'art', 'keycaps.png')

# every key with its width, in units of one key; each row is fifteen wide
ROWS = [
    [*'0123456789ÖÜÓ', ('⌫', 2)],
    [('⇥', 1.5), *'QWERTZUIOPŐÚ', ('enter', 1.5)],
    [('⇪', 1.75), *'ASDFGHJKLÉÁŰ', (None, 1.25)],
    [('⇧', 1.25), *'ÍYXCVBNM,.-', ('⇧', 2.75)],
    [('ctrl', 1.25), ('⌥', 1.25), ('⌘', 1.25), (' ', 6.25), ('⌘', 1.25), ('⌥', 1.25), ('fn', 1.25), ('ctrl', 1.25)],
]


def _around(corners, r: float, n: int = 2):
    """Points round a right-angled shape (corners anticlockwise), each with the way inwards. Outer
    corners are rounded by `r`."""
    out = []
    for k, (x, y) in enumerate(corners):
        (ax, ay), (bx, by) = corners[k - 1], corners[(k + 1) % len(corners)]
        la, lb = math.hypot(x - ax, y - ay), math.hypot(bx - x, by - y)
        d0, d1 = ((x - ax) / la, (y - ay) / la), ((bx - x) / lb, (by - y) / lb)
        n0, n1 = (-d0[1], d0[0]), (-d1[1], d1[0])
        if d0[0] * d1[1] - d0[1] * d1[0] < 0:
            out.append((x, y, n0[0] + n1[0], n0[1] + n1[1]))
            continue
        cx, cy = x + (n0[0] + n1[0]) * r, y + (n0[1] + n1[1]) * r
        for i in range(n + 1):
            a = math.pi / 2 * i / n
            ix, iy = n0[0] * math.cos(a) + n1[0] * math.sin(a), n0[1] * math.cos(a) + n1[1] * math.sin(a)
            out.append((cx - ix * r, cy - iy * r, ix, iy))
    return out


def _slab(bm, uv, corners, r, profile, n=2):
    """Stack rings of an outline: `profile` lists (inset, height) from the bottom up."""
    pts = _around(corners, r, n)
    rings = [[bm.verts.new((x + ix * d, y + iy * d, z)) for x, y, ix, iy in pts] for d, z in profile]
    faces = [bm.faces.new((a[i], a[(i + 1) % len(pts)], b[(i + 1) % len(pts)], b[i])) for a, b in zip(rings, rings[1:]) for i in range(len(pts))]
    faces.append(bm.faces.new(rings[-1]))
    for f in faces:
        for lp in f.loops:
            lp[uv].uv = (lp.vert.co.x / W + .5, lp.vert.co.y / D + .5)


def _box(x0, y0, x1, y1):
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]


def _layout():
    """(legend, corners) of every key, about the middle of the plate."""
    g, left, top = GAP / 2, -7.5 * U, 2.5 * V
    for r, row in enumerate(ROWS):
        at = 0.0
        y1, y0 = top - r * V - g, top - (r + 1) * V + g
        for key in row:
            legend, wide = key if isinstance(key, tuple) else (key, 1)
            x0, x1 = left + at * U + g, left + (at + wide) * U - g
            at += wide
            if legend is None:
                continue                                  # (the foot of Enter, drawn with its head)
            if legend == 'enter':
                foot = left + 13.75 * U + g
                yield '↵', [(foot, y0 - V), (x1, y0 - V), (x1, y1), (x0, y1), (x0, y0), (foot, y0)]
            else:
                yield legend, _box(x0, y0, x1, y1)


def _legends() -> str:
    img = Image.new('RGB', (round(W * PX), round(D * PX)), (244, 244, 245))
    d = ImageDraw.Draw(img)
    signs = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
    for legend, c in _layout():
        xs, ys = [p[0] for p in c], [p[1] for p in c]
        x, y = ((min(xs) + max(xs)) / 2 + W / 2) * PX, (D / 2 - (min(ys) + max(ys)) / 2) * PX
        if legend in ('ctrl', 'fn'):
            d.text((x, y), legend, (104, 107, 114), font(34, 'Medium'), 'mm')
        elif ord(legend[0]) > 0x2000:
            d.text((x, y), legend, (104, 107, 114), ImageFont.truetype(signs, 54) if os.path.exists(signs) else font(54, 'Medium'), 'mm')
        else:
            d.text((x, y), legend, (88, 91, 98), font(58, 'Medium'), 'mm')
    img.save(ART)
    return ART


def build(coll, at=(-0.02, -0.29), pad_at=(0.215, -0.29)) -> list:
    """Plate, keys and trackpad, lying on z = 0 before the display's own turn."""
    alu = M.matte('#DADBDE', 'kb_alu', 0.5)
    rim = [(0.0006, 0.0), (0.0, 0.0006), (0.0, H - 0.0014), (0.0004, H - 0.0004), (0.0014, H)]
    parts = []
    for name, corners, where, h in (('keyboard', _box(-W / 2, -D / 2, W / 2, D / 2), at, 0.0), ('trackpad', _box(-.065, -.0525, .065, .0525), pad_at, -0.001)):
        bm = bmesh.new()
        _slab(bm, bm.loops.layers.uv.new('ArtUV'), corners, 0.0085, [(d, max(z + h, 0.0)) for d, z in rim], n=6)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        ob = mesh_object(name, bm, coll, alu)
        ob.location = (*where, 0.0)
        parts.append(ob)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('ArtUV')
    for _, corners in _layout():
        _slab(bm, uv, corners, 0.0019, [(0.0, H - 0.0002), (0.0002, H + 0.0024), (0.0008, H + 0.003)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    keys = mesh_object('keys', bm, coll, M.image_diffuse('keycaps', _legends(), 0.6))
    keys.location = (*at, 0.0)
    parts.append(keys)
    for ob in parts:
        smooth_by_angle(ob, 50)
    return parts
