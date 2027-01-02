"""Take the last speckle out of narrow faces.

OpenImageDenoise cleans a light map as a picture. A wall comes out smooth, but the bar of a window,
the rounded edge of a television or the column of a radiator is a ribbon only a few texels wide
between unrelated neighbours, and there it has nothing to go by: the path tracer's noise stays and
looks like mottled paint. So the ribbons are averaged where they belong, on the surface itself:
over points that are close in the room and face the same way, whichever islands they lie in. The
circle grows from about a centimetre to a hand's width only for as long as the average stays the
same within its noise, so shadows and the edge of the sun keep their place. Faces shut away in a
joint are black and take no part.
"""

from __future__ import annotations

import numpy as np

from . import fill

CELLS = (0.012, 0.024, 0.048, 0.096, 0.19)     # metres
BINS = 8                                       # directions: an octahedral map of 8 x 8
NARROW, WIDE = 5, 12                           # texels from the middle to the edge: all ours, all theirs
SHUT = 0.02                                    # of the usual brightness: nothing looks at this face
FEW = 8                                        # an average of fewer texels says nothing about its own noise


def half_width(good: np.ndarray, upto: int = WIDE) -> np.ndarray:
    """How wide the island is around each texel: the biggest square that fits in and covers it."""
    def step(m, op):
        for ax in (0, 1):
            m = op(op(m, np.roll(m, 1, ax)), np.roll(m, -1, ax))
        return m

    out = good.astype(np.uint8)
    inner = good.copy()
    for k in range(1, upto + 1):
        inner = step(inner, np.logical_and)
        if k % 2 and k != upto:
            continue
        whole = inner
        for _ in range(k):
            whole = step(whole, np.logical_or)
        out[whole & good] = k
    return out


def _octahedron(n: np.ndarray) -> np.ndarray:
    """Directions on a square, 0..1 (neighbours on the sphere are neighbours on it, but for its rim)."""
    n = n / (np.abs(n).sum(1, keepdims=True) + 1e-12)
    fold = (1 - np.abs(n[:, [1, 0]])) * np.where(n[:, :2] >= 0, 1, -1)
    return np.where(n[:, 2:] >= 0, n[:, :2], fold) * .5 + .5


def _cells(p: np.ndarray, size: float, shift: np.ndarray):
    """The eight corners of each point's cell, as running numbers, and the point's share in each."""
    q = p / size + shift
    lo = np.floor(q).astype(np.int64)
    f = (q - lo).astype(np.float32)
    lo -= lo.min(0)
    dim = lo.max(0) + 2
    base = (lo[:, 0] * dim[1] + lo[:, 1]) * dim[2] + lo[:, 2]
    uniq, inv = np.unique(base, return_inverse=True)
    step = np.array([(a * dim[1] + b) * dim[2] + c for a in (0, 1) for b in (0, 1) for c in (0, 1)])
    corner, table = np.unique((uniq[:, None] + step).ravel(), return_inverse=True)
    table = table.reshape(-1, 8).astype(np.int32)
    share = np.stack([(f[:, 0] if a else 1 - f[:, 0]) * (f[:, 1] if b else 1 - f[:, 1]) * (f[:, 2] if c else 1 - f[:, 2])
                      for a in (0, 1) for b in (0, 1) for c in (0, 1)], 1)
    return table[inv], share, len(corner)


class Ribbons:
    """The narrow parts of a baked object's atlas, and averages over them."""

    def __init__(self, f: fill.Faces, hit: np.ndarray):
        self.good, self.wide = hit >= 0, half_width(hit >= 0)
        t = np.clip((self.wide.astype(np.float32) - NARROW) / (WIDE - NARROW), 0, 1)
        self.ours = np.where(hit >= 0, 1 - t * t * (3 - 2 * t), 0)
        self.rows, self.cols = np.nonzero(self.ours > 0)
        res, parts = hit.shape[0], []
        for s in range(0, len(self.rows), 400_000):
            r, c = self.rows[s:s + 400_000], self.cols[s:s + 400_000]
            tri = hit[r, c]
            bar, _ = fill._nearest(f.uv[tri] * res, c[:, None], (res - 1 - r)[:, None])
            bar = bar[:, 0][:, :, None]
            parts.append(((bar * f.p[tri]).sum(1), (bar * f.cn[tri]).sum(1)))
        self.p = np.concatenate([a for a, _ in parts]) if parts else np.zeros((0, 3))
        n = np.concatenate([b for _, b in parts]) if parts else np.zeros((0, 3))
        # directions: four neighbouring bins of the octahedral map
        o = np.clip(_octahedron(n) * BINS - .5, 0, BINS - 1.001)
        lo = o.astype(np.int64)
        g = (o - lo).astype(np.float32)
        self.bins = np.stack([(lo[:, 0] + a) * BINS + lo[:, 1] + b for a in (0, 1) for b in (0, 1)], 1).astype(np.int32)
        self.face = np.stack([(g[:, 0] if a else 1 - g[:, 0]) * (g[:, 1] if b else 1 - g[:, 1]) for a in (0, 1) for b in (0, 1)], 1)

    def average(self, maps: list[np.ndarray], seen: np.ndarray, clean: list[np.ndarray]) -> list[np.ndarray]:
        """Each light map's ribbons, calmed. The maps share the geometry, so they go together.
        clean: the same maps after the denoiser, to tell a real step in the light from noise."""
        val = [m[self.rows, self.cols].astype(np.float32) for m in maps]
        low = [m[self.rows, self.cols].mean(1).astype(np.float32) for m in clean]
        est, err, keep, was = ([None] * len(maps) for _ in range(4))
        seen = seen.astype(np.float32)
        rng = np.random.default_rng(7)
        for size in CELLS:
            at, share, cells = _cells(self.p, size, rng.random(3))
            # where every texel counts: 8 corners x 4 directions
            slot = [(at[:, i] * (BINS * BINS) + self.bins[:, j], share[:, i] * self.face[:, j]) for i in range(8) for j in range(4)]
            total = cells * BINS * BINS

            def spread(x):
                acc = np.zeros(total)
                for k, w in slot:
                    acc += np.bincount(k, w * x, total)
                return acc

            def collect(acc):
                out = np.zeros(len(self.rows), np.float32)
                for k, w in slot:
                    out += acc[k] * w
                return out

            mass = spread(seen)
            here = collect(mass)                    # texels that count, weighted
            own = sum((w * w for _, w in slot))
            # how many independent texels stand behind the average
            many = np.maximum(here / np.maximum(own, 1e-6) * .6, 1)
            for m, v in enumerate(val):
                mean = np.stack([collect(spread(v[:, c] * seen)) for c in range(3)], 1) / np.maximum(here, 1e-9)[:, None]
                lum = v.mean(1)
                var = collect(spread(lum * lum * seen)) / np.maximum(here, 1e-9) - mean.mean(1) ** 2
                se = np.where(many < FEW, 1e3, np.sqrt(np.maximum(var, 0) / many) + 1e-5)
                plain = collect(spread(low[m] * seen)) / np.maximum(here, 1e-9)
                if est[m] is None:
                    est[m], err[m], keep[m], was[m] = mean, se, np.ones(len(lum), np.float32), plain
                    continue
                # go on to the bigger circle for as long as it says the same
                off = np.abs(mean.mean(1) - est[m].mean(1)) / (err[m] * 2.2 + .012 * est[m].mean(1) + 1e-6)     # (pitch black: 0 by 0)
                # ... and not where the light really steps: next to a joint that lets daylight in, the
                # spread is so wide that anything would pass, here and there, and the edge came out dashed
                step = np.abs(plain - was[m]) / (was[m] + 1e-6)
                keep[m] = keep[m] * np.clip(1.6 - off, 0, 1) * np.clip((.3 - step) / .15, 0, 1)
                was[m] += (plain - was[m]) * keep[m]
                est[m] += (mean - est[m]) * keep[m][:, None]
                err[m] = err[m] * (1 - keep[m]) + se * keep[m]
        return est

    def calm(self, raw: list[np.ndarray], den: list[np.ndarray]) -> list[np.ndarray]:
        """raw: as traced, den: after the denoiser. What is narrow comes from the surface average."""
        raw, den = (fill.rims(self.good, self.wide, m) for m in (raw, den))
        if not len(self.rows):
            return den
        lum = [d[self.rows, self.cols].mean(1) for d in den]
        seen = np.max([b > SHUT * np.median(b[b > 1e-4]) if (b > 1e-4).any() else b > 1 for b in lum], 0)
        w = (self.ours[self.rows, self.cols] * seen)[:, None].astype(np.float32)
        out = []
        for d, a in zip(den, self.average(raw, seen, den)):
            d = d.copy()
            d[self.rows, self.cols] = d[self.rows, self.cols] * (1 - w) + a * w
            out.append(d)
        return out
