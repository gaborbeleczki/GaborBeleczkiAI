"""Pieces modelled in 3D Builds (claude.ai), brought into the room.

Each piece is a folder in blender/assets/pieces: one STL per part, in millimetres, in the piece's
own axes (Z up, front towards -Y), and a piece.json that names the material of every part, what
turns about which axis, and where things attach. This module welds and smooths the parts, gives
wood its grain along every leg and rail, and hands back ordinary Blender objects.
"""

from __future__ import annotations

import json
import math
import os

import bpy
import numpy as np
from mathutils import Matrix, Vector

from . import materials as M
from .util import tag

DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'assets', 'pieces'))

# parts whose grain follows a bend: everything above this height runs round the piece's axis
RING = {('armchair', 'frame'): 0.69}


def material(key: str) -> bpy.types.Material:
    """The shop list of finishes the pieces are made in."""
    k = {
        'oak': lambda: M.oak('oak_piece', 'light', 'UV'),
        'oak_dark': lambda: M.oak('oak_piece_dark', 'dark', 'UV'),
        'paper_cord': lambda: M.cord('#CDB48C', 'paper_cord'),
        'rope': lambda: M.cord('#CBB590', 'rope'),
        'brass': lambda: M.finish('#C79A4B', 'brass', 0.28),
        'black_steel': lambda: M.finish('#232427', 'black_steel', 0.42),
        'aluminium': lambda: M.finish('#C4C7CB', 'aluminium_part', 0.3),
        'chrome': lambda: M.finish('#D5D8DC', 'chrome', 0.08),
        'zinc': lambda: M.finish('#8F979C', 'zinc', 0.45),
        'white_enamel': lambda: M.finish('#F1EEE7', 'white_enamel', 0.25),
        'sage_enamel': lambda: M.finish('#8FA08C', 'sage_enamel', 0.25),
        'washi_paper': lambda: M.lampshade('#F6EFDF', 'washi_paper'),
        'glass': lambda: M.glass('glass'),
        'rubber': lambda: M.finish('#1F2022', 'rubber', 0.8),
        'leather_tan': lambda: M.finish('#A8703F', 'leather_tan', 0.5),
        'fabric_black': lambda: M.wool('#26272A', 'fabric_black', 420.0),
        'plastic_warm_grey': lambda: M.finish('#CFC8BA', 'plastic_warm', 0.45),
        'plastic_dark': lambda: M.finish('#2C2D30', 'plastic_dark', 0.5),
        'wax': lambda: M.finish('#F1E7D2', 'wax', 0.55),
        'vinyl': lambda: M.finish('#101113', 'vinyl', 0.22),
        'clock_face': lambda: M.finish('#F4F0E6', 'clock_face', 0.6),
        'red_accent': lambda: M.finish('#C8442F', 'red_accent', 0.4),
        'orange_accent': lambda: M.finish('#D9772B', 'orange_accent', 0.4),
    }
    return k[key]()


def read_stl(path: str) -> tuple[np.ndarray, np.ndarray]:
    """Binary STL as welded vertices (metres) and triangles."""
    raw = open(path, 'rb').read()
    n = int(np.frombuffer(raw, '<u4', 1, 80)[0])
    rec = np.frombuffer(raw, np.dtype([('n', '<f4', 3), ('v', '<f4', (3, 3)), ('a', '<u2')]), n, 84)
    v = rec['v'].reshape(-1, 3).astype(np.float64)
    key = np.round(v / 0.002).astype(np.int64)                     # two microns
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    tri = inv.reshape(-1, 3)
    good = (tri[:, 0] != tri[:, 1]) & (tri[:, 1] != tri[:, 2]) & (tri[:, 0] != tri[:, 2])
    return v[first] / 1000.0, tri[good]


def grain(v: np.ndarray, tri: np.ndarray, ring: float | None = None, seed: int = 1) -> np.ndarray:
    """UVs in metres, u along the grain: for every face, look at the wood within a few centimetres
    and run the grain along the way it is longest. Returns (faces, 3, 2)."""
    a, b, c = v[tri[:, 0]], v[tri[:, 1]], v[tri[:, 2]]
    nrm = np.cross(b - a, c - a)
    area = np.linalg.norm(nrm, axis=1) + 1e-12
    nrm = nrm / area[:, None]
    mid = (a + b + c) / 3
    rng = np.random.default_rng(seed)
    pick = rng.choice(len(tri), 6000, p=area / area.sum())
    r1, r2 = np.sqrt(rng.random(6000))[:, None], rng.random(6000)[:, None]
    pts = a[pick] * (1 - r1) + b[pick] * r1 * (1 - r2) + c[pick] * r1 * r2
    axis = np.zeros(len(tri), int)
    for s in range(0, len(tri), 2000):
        m = mid[s:s + 2000]
        d = np.linalg.norm(m[:, None] - pts[None], axis=2)
        w = np.exp(-(d / 0.045) ** 2)
        w /= w.sum(1, keepdims=True) + 1e-9
        mean = w @ pts
        var = w @ (pts ** 2) - mean ** 2
        axis[s:s + 2000] = np.argmax(var, axis=1)                  # members run nearly along an axis
    p = v[tri]                                                     # faces, 3, xyz
    uv = np.zeros((len(tri), 3, 2))
    for k in range(3):
        i, j = [q for q in range(3) if q != k]
        f = axis == k
        side = np.abs(nrm[:, i]) > np.abs(nrm[:, j])
        end = np.abs(nrm[:, k]) > 0.92
        uv[f, :, 0] = p[f][:, :, k]
        uv[f, :, 1] = np.where(side[f][:, None], p[f][:, :, j] + .37, p[f][:, :, i])
        e = f & end
        uv[e, :, 0], uv[e, :, 1] = p[e][:, :, i] * .12, p[e][:, :, j]
        # every member is a stick of its own
        uv[f, :, 1] += (np.sign(mid[f][:, (k + 1) % 3]) * .113 + k * .271)[:, None]
    if ring is not None:
        f = mid[:, 2] > ring
        cen = np.array([0.0, p[f][:, :, 1].min() * .5 + p[f][:, :, 1].max() * .5 - .05])
        th = np.arctan2(p[f][:, :, 0] - cen[0], p[f][:, :, 1] - cen[1])
        th = np.where(th - th[:, :1] > math.pi, th - 2 * math.pi, np.where(th - th[:, :1] < -math.pi, th + 2 * math.pi, th))
        rad = np.hypot(p[f][:, :, 0] - cen[0], p[f][:, :, 1] - cen[1])
        uv[f, :, 0] = th * .27
        uv[f, :, 1] = np.where(np.abs(nrm[f, 2])[:, None] > .6, rad, p[f][:, :, 2]) + .55
    return uv


def part(piece: str, file: str, key: str, coll, angle: float = 32.0) -> bpy.types.Object:
    v, tri = read_stl(os.path.join(DIR, piece, file))
    stem = os.path.splitext(file)[0]
    me = bpy.data.meshes.new(f'{piece}_{stem}')
    me.from_pydata(v.tolist(), [], tri.tolist())
    uv = me.uv_layers.new(name='ArtUV')
    if key.startswith('oak'):
        uv.data.foreach_set('uv', grain(v, tri, RING.get((piece, stem))).reshape(-1))
    elif key == 'paper_cord':
        # a woven seat: UVs are metres from its middle, and the weave is drawn by the material
        lo, hi = v.min(0), v.max(0)
        cx, cy = (lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2
        uv.data.foreach_set('uv', (v[tri][:, :, :2] - np.array([cx, cy])).reshape(-1))
    me.shade_smooth()
    me.set_sharp_from_angle(angle=math.radians(angle))
    if key == 'paper_cord':
        me.materials.append(M.cord_seat(round(float(hi[0] - lo[0]) / 2, 4), round(float(hi[1] - lo[1]) / 2, 4)))
    else:
        me.materials.append(material(key))
    ob = bpy.data.objects.new(f'{piece}_{stem}', me)
    coll.objects.link(ob)
    return ob


def place(piece: str, loc, rot_z: float, coll, moving=None, keys: dict | None = None, skip=(), scale: float = 1.0):
    """Stand a piece in the room. Parts that move go to `moving` (a collection) as objects with
    their origin on the pivot; the rest to `coll`. Returns {part name: object}, its piece.json,
    and a function from the piece's millimetres to the room."""
    spec = json.load(open(os.path.join(DIR, piece, 'piece.json')))
    turn = Matrix.Translation(Vector(loc)) @ Matrix.Rotation(rot_z, 4, 'Z') @ Matrix.Scale(scale, 4)
    out = {}
    for p in spec['parts']:
        stem = os.path.splitext(p['file'])[0]
        if stem in skip:
            continue
        key = (keys or {}).get(stem, p['material'])
        mv = p.get('moving')
        ob = part(piece, p['file'], key, moving if (mv and moving) else coll)
        if mv and moving:
            # the node sits on the pivot, unrotated, so the browser turns it about plain axes
            pivot = Vector(mv['pivot']) / 1000.0
            ob.data.transform(Matrix.Rotation(rot_z, 4, 'Z') @ Matrix.Scale(scale, 4) @ Matrix.Translation(-pivot))
            ob.location = turn @ pivot
        else:
            ob.data.transform(turn)
        out[stem] = ob
    at = lambda q: tuple(turn @ (Vector(q) / 1000.0))
    return out, spec, at


def bake_into(objs, group: str):
    for o in objs:
        tag(o, bake=group)
