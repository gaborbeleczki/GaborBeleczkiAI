"""Running shoes after the ASICS Megablast, Ekiden colourway (Vital Green / Black).

The shape is a 3D Builds design (assets/pieces/shoe): one right shoe in eight parts, traced on
photographs of the real one from five sides. Here the parts get what is woven into, printed on and
moulded into them (lib/shoe_art.py); mirrored, it is the left shoe.

Millimetres in the design's own axes: x from the heel (-145) to the toe (145), z from the ground,
the outer side of the foot towards -y. In the room the shoe stands with the heel at the origin and
the toe along +x.
"""

from __future__ import annotations

import math
import os

import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

from . import materials as M
from . import pieces as PC
from . import shoe_art as ART

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
PLATES = os.path.join(ROOT, 'blender', 'out', 'art')
HALF = 0.145                    # heel to middle, in metres

# triangles each part keeps: what the closest view can still tell from the full design
KEEP = {'upper': 3600, 'midsole': 3200, 'laces': 2000, 'outsole': 1300, 'tongue': 1100, 'lining': 800, 'pull_tab': 420, 'insole': 300}
SMOOTH = {'laces': 50.0, 'outsole': 30.0, 'midsole': 34.0}


class Unroll:
    """One side of the upper laid flat: for a point on it, how far up the side and on over the
    foot it lies, in millimetres, equal to its height where the side is steep."""

    X = np.arange(-145.0, 145.1, 3.0)
    T = np.radians(np.arange(-69.0, 90.1, 3.0))

    def __init__(self, tree: BVHTree, sign: float, low, high):
        self.s = sign
        mid = np.array([(low(x) * .55 + high(x) * .45) for x in self.X])
        self.mid = mid
        r = np.full((len(self.X), len(self.T)), np.nan)
        for i, x in enumerate(self.X):
            for j, t in enumerate(self.T):
                d = Vector((0.0, sign * math.cos(t), math.sin(t)))
                at = Vector((x, 0.0, mid[i])) + d * 150.0
                hit, n, _, far = tree.ray_cast(at, -d, 149.0)
                if hit is not None and n.dot(d) > 0.02:
                    r[i, j] = 150.0 - far
        self.open = np.isnan(r)
        for row in r:                                            # past an edge, go on as before
            ok = np.nonzero(~np.isnan(row))[0]
            if len(ok):
                row[:] = np.interp(np.arange(len(row)), ok, row[ok])
        ok = np.nonzero(~np.isnan(r).any(1))[0]
        for j in range(r.shape[1]):
            r[:, j] = np.interp(np.arange(len(r)), ok, r[ok, j])
        k = np.array([.25, .5, .25])
        r = np.apply_along_axis(lambda c: np.convolve(np.pad(c, 1, mode='edge'), k, 'valid'), 0, r)
        self.r = r
        self.z = mid[:, None] + r * np.sin(self.T)
        step = np.hypot(np.diff(r, axis=1), (r[:, 1:] + r[:, :-1]) / 2 * np.diff(self.T))
        w = np.concatenate([np.zeros((len(r), 1)), np.cumsum(step, axis=1)], axis=1)
        a = np.argmin(np.abs(self.T))                            # straight out to the side
        self.w = w - w[:, a:a + 1] + mid[:, None]

    def _at(self, table, x, j):
        """Row between two slices, read at the fractional column j."""
        fx = np.clip((np.asarray(x, float) - self.X[0]) / (self.X[1] - self.X[0]), 0, len(self.X) - 1.001)
        i = fx.astype(int)
        u = fx - i
        j = np.clip(j, 0, len(self.T) - 1.001)
        k = j.astype(int)
        v = j - k
        return (table[i, k] * (1 - u) * (1 - v) + table[i + 1, k] * u * (1 - v) + table[i, k + 1] * (1 - u) * v + table[i + 1, k + 1] * u * v)

    def up(self, p: np.ndarray) -> np.ndarray:
        """w for points (n, 3) on this side."""
        mid = np.interp(p[:, 0], self.X, self.mid)
        t = np.arctan2(p[:, 2] - mid, np.maximum(self.s * p[:, 1], 1e-3))
        return self._at(self.w, p[:, 0], (t - self.T[0]) / (self.T[1] - self.T[0]))

    def lift(self, x: float, z: float) -> float:
        """w of the point seen at (x, z) from the side."""
        fx = min(max((x - self.X[0]) / (self.X[1] - self.X[0]), 0), len(self.X) - 1.001)
        i, u = int(fx), fx - int(fx)
        zs = self.z[i] * (1 - u) + self.z[i + 1] * u
        ws = self.w[i] * (1 - u) + self.w[i + 1] * u
        top = int(np.argmax(zs))
        return float(np.interp(z, zs[:top + 1], ws[:top + 1]) + (max(0.0, z - zs[top]) + min(0.0, z - zs[0])))

    def crest(self) -> list[tuple[float, float]]:
        """The middle of the foot, where the two sides meet: (x, w)."""
        return [(float(x), float(w)) for x, w in zip(self.X, self.w[:, -1])]

    def rim(self) -> list[tuple[float, float]]:
        """The edge of the opening: (x, w) from the heel to the tongue."""
        out = []
        for i, x in enumerate(self.X):
            if self.open[i, -1] and -128 <= x <= -22:
                last = np.nonzero(~self.open[i])[0]
                if len(last):
                    out.append((float(x), float(self.w[i, last[-1]])))
        return out


def _load() -> dict[str, tuple[np.ndarray, np.ndarray]]:
    """The parts as vertices (millimetres) and triangles."""
    out = {}
    for f in sorted(os.listdir(os.path.join(PC.DIR, 'shoe'))):
        if f.endswith('.stl'):
            v, tri = PC.read_stl(os.path.join(PC.DIR, 'shoe', f))
            out[f[:-4]] = (v * 1000.0, tri)
    return out


def _flat(v, tri, pick, box, xy):
    """Planar UVs onto a plate: `xy` the two axes, `box` what the plate shows."""
    p = v[tri[pick]][:, :, list(xy)]
    return np.stack([(p[..., 0] - box[0]) / (box[1] - box[0]), (p[..., 1] - box[2]) / (box[3] - box[2])], -1)


_shoe = {}


def _prepare():
    """Once for both shoes: read the design, unroll the upper, draw the plates."""
    if _shoe:
        return _shoe
    parts = _load()
    v, tri = parts['upper']
    tree = BVHTree.FromPolygons(v.tolist(), tri.tolist())
    xs = np.arange(-145.0, 145.1, 5.0)
    near = [v[np.abs(v[:, 0] - x) < 6] for x in xs]
    low = [float(np.percentile(n[:, 2], 2)) if len(n) else 50.0 for n in near]
    high = [float(n[:, 2].max()) if len(n) else 70.0 for n in near]
    lo, hi = (lambda x: float(np.interp(x, xs, low))), (lambda x: float(np.interp(x, xs, high)))
    sides = {'outer': Unroll(tree, -1.0, lo, hi), 'inner': Unroll(tree, 1.0, lo, hi)}
    os.makedirs(PLATES, exist_ok=True)
    plates = {}
    for s, u in sides.items():
        plates[f'upper_{s}'] = ART.upper(s, u.lift, u.rim(), u.crest(), os.path.join(PLATES, f'shoe_upper_{s}.png'))
    for left in (False, True):
        k = 'left' if left else 'right'
        plates[f'foam_outer_{k}'] = ART.foam('outer', os.path.join(PLATES, f'shoe_foam_outer_{k}.png'), left)
        plates[f'tongue_{k}'] = ART.tongue(os.path.join(PLATES, f'shoe_tongue_{k}.png'), left)
    plates['foam_inner'] = ART.foam('inner', os.path.join(PLATES, 'shoe_foam_inner.png'))
    plates['pull_tab'] = ART.tab(os.path.join(PLATES, 'shoe_tab.png'))
    plates['laces'] = ART.lace(os.path.join(PLATES, 'shoe_lace.png'))
    _shoe.update(parts=parts, sides=sides, plates=plates)
    return _shoe


def _material(key: str, plates: dict) -> bpy.types.Material:
    if key in ('upper_outer', 'upper_inner'):
        return M.image_diffuse(f'shoe_mesh_{key[6:]}', plates[key], 0.82)
    if key.startswith('foam_'):
        return M.image_diffuse(f'shoe_{key}', plates[key], 0.62)
    if key.startswith('tongue_'):
        return M.image_diffuse(f'shoe_mesh_{key}', plates[key], 0.85)
    if key in ('pull_tab', 'laces'):
        return M.image_diffuse({'pull_tab': 'shoe_mesh_tab', 'laces': 'shoe_lace_teal'}[key], plates[key], 0.85)
    return {
        'lining': lambda: M.matte('#35D877', 'shoe_lining', 0.95),
        'insole': lambda: M.matte('#17191A', 'shoe_lining_black', 0.95),
        'outsole': lambda: M.matte('#1D1F20', 'shoe_rubber_black', 0.8),
    }[key]()


def megablast(name: str, coll, mirror: bool = False) -> list:
    """One shoe, heel at the origin, toe along +x: the right one, or mirrored the left."""
    s = _prepare()
    side = 'left' if mirror else 'right'
    made = []
    for stem, (v, tri) in s['parts'].items():
        if len(tri) > KEEP[stem]:
            v, tri = PC.thin_out(v / 1000.0, tri, KEEP[stem] / len(tri))
            v = v * 1000.0
        mid = v[tri].mean(1)
        out = mid[:, 1] < 0
        uv = np.zeros((len(tri), 3, 2))
        slot = np.zeros(len(tri), int)
        if stem == 'upper':
            keys = ['upper_outer', 'upper_inner']
            slot = np.where(out, 0, 1)
            x0, x1, w0, w1 = ART.UPPER
            for k, sd in enumerate(('outer', 'inner')):
                f = slot == k
                p = v[tri[f]].reshape(-1, 3)
                w = s['sides'][sd].up(p)
                uv[f] = np.stack([(p[:, 0] - x0) / (x1 - x0), (w - w0) / (w1 - w0)], -1).reshape(-1, 3, 2)
        elif stem == 'midsole':
            keys = [f'foam_outer_{side}', 'foam_inner']
            slot = np.where(out, 0, 1)
            uv = _flat(v, tri, slice(None), ART.FOAM, (0, 2))
        elif stem == 'tongue':
            keys = [f'tongue_{side}']
            uv = _flat(v, tri, slice(None), ART.TONGUE, (0, 1))
        else:
            keys = [stem]
            if stem == 'pull_tab':
                uv = _flat(v, tri, slice(None), ART.TAB, (1, 2))
            elif stem == 'laces':
                uv = _flat(v, tri, slice(None), ART.LACE, (0, 1))
        me = bpy.data.meshes.new(f'{name}_{stem}')
        # the left shoe is the right one mirrored: turn the faces round with it
        q = v / 1000.0 * np.array([1, -1, 1]) if mirror else v / 1000.0
        t = tri[:, ::-1] if mirror else tri
        uv = uv[:, ::-1] if mirror else uv
        me.from_pydata(q.tolist(), [], t.tolist())
        me.uv_layers.new(name='ArtUV').data.foreach_set('uv', uv.reshape(-1))
        for key in keys:
            me.materials.append(_material(key, s['plates']))
        me.polygons.foreach_set('material_index', slot.astype(np.int32))
        me.shade_smooth()
        me.set_sharp_from_angle(angle=math.radians(SMOOTH.get(stem, 42.0)))
        me.transform(Matrix.Translation((HALF, 0, 0)))
        ob = bpy.data.objects.new(f'{name}_{stem}', me)
        coll.objects.link(ob)
        made.append(ob)
    return made
