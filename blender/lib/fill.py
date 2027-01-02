"""Give every face its light and colour, also the ones a bake misses.

Cycles bakes the texels whose middle lies inside a face. A chamfer, the edge of a board or the
crease of a curtain is often narrower than one texel, so it gets nothing and shows as a black
line in the browser. Here every such strip takes what the nearest surface that faces the same way
has (the same material, for colour), and whatever is left between the islands is filled in softly,
so that the smaller mip levels do not pull black into the edges either.
"""

from __future__ import annotations

import numpy as np
from mathutils import kdtree


class Faces:
    """The triangles of a baked object: where they are in the room and in the atlas."""

    def __init__(self, ob):
        me = ob.data
        me.calc_loop_triangles()
        n = len(me.loop_triangles)

        def read(what, kind, k=1):
            a = np.zeros(n * k, dtype=kind)
            me.loop_triangles.foreach_get(what, a)
            return a.reshape(-1, k) if k > 1 else a

        v = np.zeros(len(me.vertices) * 3)
        me.vertices.foreach_get('co', v)
        m = np.array(ob.matrix_world)
        v = v.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]
        uv = np.zeros(len(me.loops) * 2)
        me.uv_layers['BakeUV'].data.foreach_get('uv', uv)
        self.p = v[read('vertices', np.int64, 3)]
        self.uv = uv.reshape(-1, 2)[read('loops', np.int64, 3)]
        nrm = np.cross(self.p[:, 1] - self.p[:, 0], self.p[:, 2] - self.p[:, 0])
        self.n = nrm / (np.linalg.norm(nrm, axis=1, keepdims=True) + 1e-12)
        self.mat = read('material_index', np.int64)
        # directions as they are shaded: smooth across a rounding
        cn = np.zeros(len(me.loops) * 3)
        me.corner_normals.foreach_get('vector', cn)
        cn = cn.reshape(-1, 3) @ np.linalg.inv(m[:3, :3])
        self.cn = (cn / (np.linalg.norm(cn, axis=1, keepdims=True) + 1e-12))[read('loops', np.int64, 3)]


def _edges(t):
    """Signed doubled areas of a point against the three edges, as linear functions (a, b, c)."""
    a, b, c = t[:, 0], t[:, 1], t[:, 2]
    out = []
    for p, q in ((b, c), (c, a), (a, b)):
        out.append(np.stack([p[:, 1] - q[:, 1], q[:, 0] - p[:, 0], p[:, 0] * q[:, 1] - q[:, 0] * p[:, 1]], 1))
    return np.stack(out, 1)


def _boxes(t, grow, res):
    """Triangles in batches of like size: (indices, x0, y0, width, height)."""
    lo = np.clip(np.floor(t.min(1) - .5 - grow).astype(int), 0, res - 1)
    hi = np.clip(np.ceil(t.max(1) - .5 + grow).astype(int), 0, res - 1)
    size = hi - lo + 1
    cls = np.ceil(np.log2(np.maximum(size, 1))).astype(int)
    for key in np.unique(cls, axis=0):
        idx = np.nonzero((cls == key).all(1))[0]
        w, h = 2 ** key
        step = max(1, int(3_000_000 // (w * h)))
        for s in range(0, len(idx), step):
            i = idx[s:s + step]
            yield i, lo[i, 0], lo[i, 1], int(w), int(h)


def cover(f: Faces, res: int) -> np.ndarray:
    """Which triangle each texel's middle lies in (row 0 at the top), -1 for none."""
    t = f.uv * res
    e = _edges(t)
    area = e.sum(1)[:, 2]
    hit = np.full((res, res), -1, np.int32)
    for i, x0, y0, w, h in _boxes(t, 0, res):
        gx, gy = np.meshgrid(np.arange(w), np.arange(h))
        X, Y = x0[:, None] + gx.ravel(), y0[:, None] + gy.ravel()
        s = np.sign(area[i])[:, None]
        ok = (X < res) & (Y < res) & (s != 0)
        for k in range(3):
            ok &= (e[i, k, 0][:, None] * (X + .5) + e[i, k, 1][:, None] * (Y + .5) + e[i, k, 2][:, None]) * s >= -1e-7
        r, c = np.nonzero(ok)
        hit[res - 1 - Y[r, c], X[r, c]] = i[r]
    return hit


def _nearest(t, X, Y):
    """Closest point of triangle t (3, 2) per row to (X, Y): its barycentrics and the distance."""
    q = np.stack([X + .5, Y + .5], -1)                                    # n, m, 2
    best, bar = np.full(X.shape, 1e9), np.zeros(X.shape + (3,))
    a, b, c = (t[:, k][:, None] for k in range(3))
    den = (b[..., 0] - a[..., 0]) * (c[..., 1] - a[..., 1]) - (b[..., 1] - a[..., 1]) * (c[..., 0] - a[..., 0])
    den = np.where(np.abs(den) < 1e-12, 1e-12, den)
    w1 = ((q[..., 0] - a[..., 0]) * (c[..., 1] - a[..., 1]) - (q[..., 1] - a[..., 1]) * (c[..., 0] - a[..., 0])) / den
    w2 = ((b[..., 0] - a[..., 0]) * (q[..., 1] - a[..., 1]) - (b[..., 1] - a[..., 1]) * (q[..., 0] - a[..., 0])) / den
    inside = (w1 >= 0) & (w2 >= 0) & (w1 + w2 <= 1)
    for k, (p, r) in enumerate(((a, b), (b, c), (c, a))):
        d = r - p
        u = np.clip(((q - p) * d).sum(-1) / np.maximum((d * d).sum(-1), 1e-12), 0, 1)
        dist = np.linalg.norm(q - p - u[..., None] * d, axis=-1)
        take = dist < best
        best = np.where(take, dist, best)
        w = np.zeros(X.shape + (3,))
        w[..., k], w[..., (k + 1) % 3] = 1 - u, u
        bar = np.where(take[..., None], w, bar)
    full = np.stack([1 - w1 - w2, w1, w2], -1)
    return np.where(inside[..., None], full, bar), np.where(inside, 0, best)


def missed(f: Faces, hit: np.ndarray):
    """Texels that some face reads from but that no face's middle covers: (row, column, triangle,
    point in the room), the nearest face winning."""
    res = hit.shape[0]
    t = f.uv * res
    rows, cols, tris, pts, dst = [], [], [], [], []
    # only faces that are thin, or reach past their own texels
    long = np.linalg.norm(t - np.roll(t, 1, 1), axis=2).max(1)
    thick = np.abs(_edges(t).sum(1)[:, 2]) / np.maximum(long, 1e-9)
    todo = np.nonzero(thick < 3.0)[0]
    for j, x0, y0, w, h in _boxes(t[todo], 1, res):
        i = todo[j]
        gx, gy = np.meshgrid(np.arange(w), np.arange(h))
        X, Y = x0[:, None] + gx.ravel(), y0[:, None] + gy.ravel()
        ok = (X < res) & (Y < res)
        ok &= hit[res - 1 - np.minimum(Y, res - 1), np.minimum(X, res - 1)] < 0
        keep = ok.any(1)
        if not keep.any():
            continue
        i, X, Y, ok = i[keep], X[keep], Y[keep], ok[keep]
        bar, d = _nearest(t[i], X, Y)
        r, c = np.nonzero(ok & (d < 1.25))
        rows.append(res - 1 - Y[r, c])
        cols.append(X[r, c])
        tris.append(i[r])
        pts.append((bar[r, c][:, :, None] * f.p[i[r]]).sum(1))
        dst.append(d[r, c])
    if not rows:
        return np.zeros(0, int), np.zeros(0, int), np.zeros(0, int), np.zeros((0, 3))
    rows, cols, tris, pts, dst = (np.concatenate(a) for a in (rows, cols, tris, pts, dst))
    order = np.lexsort((dst, cols, rows))
    first = np.r_[True, (np.diff(rows[order]) != 0) | (np.diff(cols[order]) != 0)]
    k = order[first]
    return rows[k], cols[k], tris[k], pts[k]


def _places(f: Faces, hit, rows, cols):
    """Where the middles of these texels are in the room."""
    res = hit.shape[0]
    tri = hit[rows, cols]
    bar, _ = _nearest(f.uv[tri] * res, cols[:, None], (res - 1 - rows)[:, None])
    return (bar[:, 0][:, :, None] * f.p[tri]).sum(1), tri


def strips(f: Faces, hit: np.ndarray, img: np.ndarray, colour: bool, seed: int = 1) -> tuple[np.ndarray, np.ndarray]:
    """Fill what the bake missed from the nearest surfaces. Returns the image and what is now good."""
    img = img.copy()
    good = hit >= 0
    rows, cols, tri, pts = missed(f, hit)
    if not len(rows):
        return img, good
    # the neighbours to ask: every texel near a strip would do, a random share is as good
    r, c = np.nonzero(good)
    rng = np.random.default_rng(seed)
    if len(r) > 700_000:
        k = rng.choice(len(r), 700_000, replace=False)
        r, c = r[k], c[k]
    at, src = _places(f, hit, r, c)
    val = img[r, c]
    tree = kdtree.KDTree(len(at))
    for i, p in enumerate(at):
        tree.insert(p, i)
    tree.balance()
    # one question per strip and centimetre, shared by the texels around it
    key = np.c_[tri, np.round(pts / .006).astype(np.int64)]
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    ans = np.zeros((len(first), 3), np.float32)
    for q, k in enumerate(first):
        near = tree.find_n(pts[k], 24)
        idx = np.fromiter((a[1] for a in near), np.int64, len(near))
        d = np.fromiter((a[2] for a in near), np.float64, len(near))
        if colour:
            same = f.mat[src[idx]] == f.mat[tri[k]]
            w = np.exp(-(d / (d[same].min() * 1.5 + 1e-4)) ** 2) * same if same.any() else (d == d.min()).astype(float)
        else:
            face = f.n[src[idx]] @ f.n[tri[k]]
            w = np.exp(-(d / (d.min() * 2 + .004)) ** 2) * np.maximum(face, 0) ** 2
            lum = val[idx].max(1)
            w = w * (lum > .12 * lum[w > 1e-6].max() if (w > 1e-6).any() else 1)     # not the hidden side of a joint
            if w.sum() < 1e-9:
                w = (d == d.min()).astype(float)
        ans[q] = (w[:, None] * val[idx]).sum(0) / w.sum()
    img[rows, cols] = ans[inv]
    good[rows, cols] = True
    return img, good


def rest(img: np.ndarray, good: np.ndarray) -> np.ndarray:
    """Fill the gaps between the islands from ever coarser averages of what is there."""
    levels = [(img * good[..., None], good.astype(np.float32))]
    while levels[-1][1].shape[0] > 1:
        a, w = levels[-1]
        h = a.shape[0] // 2
        w2 = w.reshape(h, 2, h, 2).sum((1, 3))
        a2 = a.reshape(h, 2, h, 2, 3).sum((1, 3)) / np.maximum(w2, 1e-6)[..., None]
        w2 = np.minimum(w2, 1)
        levels.append((a2 * w2[..., None], w2))
    low = levels[-1][0] / np.maximum(levels[-1][1], 1e-6)[..., None]
    for a, w in reversed(levels[:-1]):
        up = low.repeat(2, 0).repeat(2, 1)
        low = a + up * (1 - w)[..., None]
    return low.astype(np.float32)


def grow(img: np.ndarray, good: np.ndarray, steps: int) -> tuple[np.ndarray, np.ndarray]:
    """Carry the islands' edges outwards a few texels."""
    img, good = img.copy(), good.copy()
    for _ in range(steps):
        num, den = np.zeros_like(img), np.zeros(good.shape, np.float32)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            g = np.roll(good, (dy, dx), (0, 1))
            num += np.roll(img, (dy, dx), (0, 1)) * g[..., None]
            den += g
        new = ~good & (den > 0)
        img[new] = num[new] / den[new][:, None]
        good |= new
    return img, good


def rims(good: np.ndarray, wide: np.ndarray, maps: list[np.ndarray]) -> list[np.ndarray]:
    """An island's outermost texels reach over its edge, and Cycles gathers part of their light out
    there: behind the fold of a curtain, inside a wall. That drew broken lines along the edges. They
    take the light of the texels just inside instead, wherever the island is wide enough to have any."""
    around = [(dy, dx) for dy in (-1, 0, 1) for dx in (-1, 0, 1) if dy or dx]
    inner = good.copy()
    for s in around:
        inner &= np.roll(good, s, (0, 1))
    r, c = np.nonzero(good & ~inner & (wide >= 2))
    h, w = good.shape
    ask = [((r + dy) % h, (c + dx) % w) for dy, dx in around]
    share = [inner[q].astype(np.float32) for q in ask]
    n = np.sum(share, 0)
    out = []
    for m in maps:
        m = m.copy()
        new = sum(m[q] * k[:, None] for q, k in zip(ask, share))
        m[r[n > 0], c[n > 0]] = new[n > 0] / n[n > 0][:, None]
        out.append(m)
    return out


def complete(f: Faces, img: np.ndarray, colour: bool, steps: int = 4) -> np.ndarray:
    """All of it: the thin strips, the margins, the gaps."""
    hit = cover(f, img.shape[0])
    a, good = strips(f, hit, img, colour)
    a, good = grow(a, good, steps)
    return rest(a, good)
