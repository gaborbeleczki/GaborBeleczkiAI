"""Hardcovers: cloth over two boards that stand proud of the pages, a joint beside each, a rounded
spine with the title stamped on it or on a paper label. The titles are Hungarian classics, printed
in `out/art` at six pixels a millimetre and baked with the rest.
"""

from __future__ import annotations

import math
import os

import bmesh
import numpy as np
from PIL import Image, ImageDraw, ImageFont

from . import materials as M
from .cards import font as sans
from .util import RNG, mesh_object, smooth_by_angle

COLORS = ['#D9CFBF', '#A9B8A4', '#8FA9C4', '#1D2D3D', '#C9A27C', '#E9E4DA', '#B5483A', '#6E7F8F', '#F2EFE9', '#3F4246', '#CFC4AE']

BOARD = 0.0028      # a board in its cloth
SQUARE = 0.0035     # how far the boards stand proud of the pages
JOINT = 0.0095      # from the edge of a board to the shoulder of the spine
EDGE = 0.0006       # worn edges

PX = 6000           # pixels per metre on a spine
ART = os.path.join(os.path.dirname(__file__), '..', 'out', 'art')
SERIF = '/usr/share/fonts/truetype/liberation/LiberationSerif-{}.ttf'

# in the order they are put down: two on the desk, eight on the lower shelf, a stack of three and
# nine on the upper one, two on the sideboard
TITLES = [
    ('Az ember tragédiája', 'Madách Imre'), ('Utas és holdvilág', 'Szerb Antal'),
    ('Egri csillagok', 'Gárdonyi Géza'), ('A Pál utcai fiúk', 'Molnár Ferenc'), ('Édes Anna', 'Kosztolányi Dezső'), ('Toldi', 'Arany János'),
    ('A kőszívű ember fiai', 'Jókai Mór'), ('János vitéz', 'Petőfi Sándor'), ('Csongor és Tünde', 'Vörösmarty Mihály'), ('Bánk bán', 'Katona József'),
    ('Szent Péter esernyője', 'Mikszáth Kálmán'), ('Kincskereső kisködmön', 'Móra Ferenc'), ('Légy jó mindhalálig', 'Móricz Zsigmond'),
    ('Pacsirta', 'Kosztolányi Dezső'), ('Az arany ember', 'Jókai Mór'), ('Tüskevár', 'Fekete István'), ('A falu jegyzője', 'Eötvös József'),
    ('Buda halála', 'Arany János'), ('A láthatatlan ember', 'Gárdonyi Géza'), ('Fekete gyémántok', 'Jókai Mór'), ('Aranysárkány', 'Kosztolányi Dezső'),
    ('Beszterce ostroma', 'Mikszáth Kálmán'), ('A Pendragon-legenda', 'Szerb Antal'), ('A helység kalapácsa', 'Petőfi Sándor'),
]
_laid = [0]


def _serif(size: int, weight: str) -> ImageFont.FreeTypeFont:
    p = SERIF.format(weight)
    return ImageFont.truetype(p, size) if os.path.exists(p) else sans(size, 'SemiBold')


def _fit(text, make, size, room):
    """The largest font up to `size` in which the text is no longer than `room`."""
    while make(size).getlength(text) > room and size > 8:
        size -= 1
    return make(size)


def _cloth(img: Image.Image, seed: int) -> Image.Image:
    """The weave of the scanned linen, laid over flat colour and print."""
    w, h = img.size
    scan = Image.open(M.scan('linen')).convert('L')
    k = PX * 0.40 / scan.width
    tile = np.asarray(scan.resize((round(scan.width * k), round(scan.height * k)), Image.BICUBIC), np.float32)
    y, x = np.indices((h, w))
    weave = tile[(y + 311 * seed) % tile.shape[0], (x + 173 * seed) % tile.shape[1]] / tile.mean()
    a = np.asarray(img, np.float32) * (1 + 0.55 * (weave - 1))[..., None]
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


def _spine(n: int, color: str, w: float, t: float, span: float) -> str:
    """Draw the spine of book `n`: lying, its head to the left, then turned upright."""
    title, author = TITLES[n % len(TITLES)]
    L, H = round(w * PX), round(span * PX)
    base = tuple(int(color[i:i + 2], 16) for i in (1, 3, 5))
    dark = sum(c * k for c, k in zip(base, (.299, .587, .114))) < 130
    foil = (222, 196, 146) if dark else (52, 48, 46)
    img = Image.new('RGB', (L, H), base)
    d = ImageDraw.Draw(img)
    mid = H / 2
    flat = (t - 0.006) * PX                          # the part that faces you
    style = n % 3
    if style == 1:                                   # a paper label near the head
        x0, x1, y = round(L * .10), round(L * .62), round(flat * .46)
        d.rounded_rectangle((x0, mid - y, x1, mid + y), 5, fill=(238, 230, 212))
        d.rectangle((x0 + 9, mid - y + 9, x1 - 9, mid + y - 9), outline=(120, 74, 52), width=3)
        room = x1 - x0 - 60
        if y > 62:
            d.text(((x0 + x1) / 2, mid - y * .24), title, (52, 42, 36), _fit(title, lambda s: _serif(s, 'Bold'), round(y * .82), room), 'mm')
            d.text(((x0 + x1) / 2, mid + y * .50), author, (120, 74, 52), _fit(author, lambda s: _serif(s, 'Regular'), round(y * .46), room), 'mm')
        else:
            d.text(((x0 + x1) / 2, mid), title, (52, 42, 36), _fit(title, lambda s: _serif(s, 'Bold'), round(y * 1.05), room), 'mm')
        d.rectangle((L * .93, 0, L * .93 + 5, H), fill=foil)
    elif style == 0:                                 # stamped, between double rules
        for q in (.050, .945):
            d.rectangle((L * q, 0, L * q + 7, H), fill=foil)
        for q in (.066, .932):
            d.rectangle((L * q, 0, L * q + 2, H), fill=foil)
        d.text((L * .39, mid), title, foil, _fit(title, lambda s: _serif(s, 'Bold'), round(flat * .56), L * .54), 'mm')
        d.text((L * .79, mid), author, foil, _fit(author, lambda s: _serif(s, 'Italic'), round(flat * .36), L * .22), 'mm')
    else:                                            # plain and modern
        f = _fit(author, lambda s: sans(s, 'Medium'), round(flat * .30), L * .24)
        d.text((L * .07, mid), author, foil, f, 'lm')
        x = L * .07 + f.getlength(author) + L * .05
        d.text((x, mid), title, foil, _fit(title, lambda s: sans(s, 'Bold'), round(flat * .44), L * .90 - x), 'lm')
    path = os.path.join(ART, f'spine_{n:02d}.png')
    _cloth(img, n + 1).rotate(-90, expand=True).save(path)
    return path


def _case(name, w, d, t, coll, mats):
    """Boards, joints and spine in one piece. The spine faces +x, the front board +y, the head of
    the book is +z; the origin is the middle."""
    h, hw, back = t / 2, w / 2, -d / 2
    sag = min(0.0052, 0.17 * t)
    s = d / 2 - sag
    top, under = h - 0.0003, h - BOARD
    r = (top * top + sag * sag) / (2 * sag)
    wide = math.asin(top / r)
    half = [((back, h - EDGE), (back, under)), ((back + EDGE, h), (back + EDGE, under)), ((s - JOINT, h), (s - JOINT, under)),
            ((s - JOINT * .64, h - .0015), (s - JOINT * .64, under)), ((s - JOINT * .34, h - .0015), (s - JOINT * .34, under)), ((s, top), (s - .001, under))]
    arc = []
    for i in range(1, 8):
        a = wide * (1 - i / 4)
        x, y = s + sag - r * (1 - math.cos(a)), r * math.sin(a)
        arc.append(((x, y), (x - .0016, y * under / top)))
    pairs = half + arc + [((ox, -oy), (ix, -iy)) for (ox, oy), (ix, iy) in reversed(half)]
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('ArtUV')
    along = [0.0]
    for (p, _), (q, _) in zip(pairs, pairs[1:]):
        along.append(along[-1] + math.dist(p, q))
    first, last = 2, len(pairs) - 3                       # the joints and the spine carry the print
    shift = .37 * _laid[0]                                # (another piece of the cloth for each)
    outer = []
    for (o, i) in pairs:
        k = EDGE / max(math.dist(o, i), 1e-6)
        tucked = (o[0] + (i[0] - o[0]) * k, o[1] + (i[1] - o[1]) * k)
        outer.append([bm.verts.new((*tucked, -hw)), bm.verts.new((*o, EDGE - hw)), bm.verts.new((*o, hw - EDGE)), bm.verts.new((*tucked, hw))])
    inner = [[bm.verts.new((*i, -hw)), bm.verts.new((*i, hw))] for _, i in pairs]

    def face(verts, where, printed):
        f = bm.faces.new(verts)
        f.material_index = int(printed)
        for lp, k in zip(f.loops, where):
            z = lp.vert.co.z
            lp[uv].uv = (1 - (along[k] - along[first]) / (along[last] - along[first]), (z + hw) / w) if printed else (along[k] + shift, z + shift)

    for k in range(len(pairs) - 1):
        printed = first <= k < last
        a, b = outer[k], outer[k + 1]
        for j in range(3):
            face((a[j], b[j], b[j + 1], a[j + 1]), (k, k + 1, k + 1, k), printed)
        face((inner[k][0], inner[k][1], inner[k + 1][1], inner[k + 1][0]), (k, k, k + 1, k + 1), False)
        face((a[0], inner[k][0], inner[k + 1][0], b[0]), (k, k, k + 1, k + 1), False)
        face((a[3], b[3], inner[k + 1][1], inner[k][1]), (k, k + 1, k + 1, k), False)
    for k in (0, len(pairs) - 1):
        face((*outer[k], inner[k][1], inner[k][0]), (k,) * 6, False)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = mesh_object(name, bm, coll)
    for m in mats:
        ob.data.materials.append(m)
    smooth_by_angle(ob, 28)
    return ob, along[last] - along[first]


def _pages(name, w, d, t, coll, mat):
    """The block between the boards, its fore-edge as hollow as the spine is round. Only the three
    cut edges: the boards hide the rest. ArtUV runs across the leaves."""
    h, hw = t / 2 - BOARD + .0002, w / 2 - SQUARE
    sag = min(0.0052, 0.17 * t)
    x0, x1 = SQUARE - d / 2, d / 2 - sag - .001
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('ArtUV')
    n = 6
    rows = []
    for i in range(n + 1):
        q = 2 * i / n - 1
        rows.append([bm.verts.new((x0 + .75 * sag * (1 - q * q), q * h, z)) for z in (-hw, hw)])
    far = [[bm.verts.new((x1, y, z)) for z in (-hw, hw)] for y in (h, -h)]
    faces = [bm.faces.new((a[0], a[1], b[1], b[0])) for a, b in zip(rows, rows[1:])]
    ends = [bm.faces.new([r[e] for r in rows] + [r[e] for r in far]) for e in (0, 1)]
    for f in faces + ends:
        for lp in f.loops:
            c = lp.vert.co
            lp[uv].uv = (c.y, c.z if f in faces else c.x)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = mesh_object(name, bm, coll, mat)
    # an open shell has no inside to measure from: the fore-edge looks away from the spine
    if ob.data.polygons[0].normal.x > 0:
        ob.data.flip_normals()
    smooth_by_angle(ob, 28)
    return ob


def book(name, w, d, t, loc, rot_z, color, coll, standing=True):
    """One hardcover, `w` tall, `d` deep and `t` thick: standing with its spine to +x, or lying on
    its back board with the spine to +x and the head to -y. `loc` is the middle of its footprint."""
    n = _laid[0]
    _laid[0] += 1
    cloth = M.bookcloth(color, f'cover_{color}')
    case, span = _case(name, w, d, t, coll, [cloth])
    case.data.materials.append(M.image_diffuse(f'spine_{n:02d}', _spine(n, color, w, t, span), 0.9))
    pages = _pages(name + '_p', w, d, t, coll, M.page_edges())
    for o in (case, pages):
        o.location = (loc[0], loc[1], loc[2] + (w if standing else t) / 2)
        o.rotation_euler = (0.0 if standing else math.pi / 2, 0.0, rot_z)
    return [case, pages]


def stack(name, loc, coll, n=3, rot=0.0):
    """Books lying on each other, each a little askew."""
    out = []
    z = loc[2]
    for i in range(n):
        t = RNG.uniform(0.022, 0.04)
        w = RNG.uniform(0.2, 0.25)
        d = RNG.uniform(0.15, 0.18)
        color = RNG.choice(COLORS)
        out += book(f'{name}_{i}', w, d, t, (loc[0] + RNG.uniform(-0.01, 0.01), loc[1] + RNG.uniform(-0.01, 0.01), z), rot + RNG.uniform(-0.15, 0.15), color, coll, standing=False)
        z += t
    return out
