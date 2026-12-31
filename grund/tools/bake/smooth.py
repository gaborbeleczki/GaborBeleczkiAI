"""Takes the grain out of path traced night light.

  python smooth.py <folder with the export json files> <public dir> <name> [name ...]

A path tracer finds small street lamps only by chance, so their light arrives on the ground as single bright dots. Where
each lamp stands and how strong it is, is known, so the shape of its pool of light is worked out exactly; the traced
picture only says how much of it really arrives (shadows, light from windows, light thrown back by the houses)."""
import sys, json, math, gzip, numpy as np
from PIL import Image
src, pub = sys.argv[1:3]
def gauss(a, s):
    """blur along both axes; a: h w or h w c"""
    n = int(math.ceil(s * 3)); k = np.exp(-.5 * (np.arange(-n, n + 1) / s) ** 2); k /= k.sum()
    for ax in (0, 1):
        p = [(0, 0)] * a.ndim; p[ax] = (n, n); b = np.pad(a, p); o = np.zeros_like(a)
        for i, w in enumerate(k): o += w * np.take(b, np.arange(i, i + a.shape[ax]), axis=ax)
        a = o
    return a
for name in sys.argv[3:]:
    H = json.load(open(f'{src}/{name}.json')); raw = gzip.decompress(open(f'{pub}/light/{name}.bin', 'rb').read()); n = int.from_bytes(raw[:4], 'little'); head = json.loads(raw[4:4 + n]); im = np.asarray(Image.open(f'{pub}/light/{name}.webp').convert('RGB'), np.float32) / 255; gm = im.astype(np.float64) ** 2.2 * head['k']; gh, gw = gm.shape[:2]
    x0, z0 = head['min'][0], head['min'][2]; X, Z = np.meshgrid(x0 + (np.arange(gw) + .5) * head['size'][0] / gw, z0 + (np.arange(gh) + .5) * head['size'][2] / gh); inside = np.zeros((gh, gw), bool)
    for h in H['houses']: c, s = math.cos(h[5]), math.sin(h[5]); inside |= (abs((X - h[0]) * c - (Z - h[1]) * s) < h[2]) & (abs((X - h[0]) * s + (Z - h[1]) * c) < h[3])
    # light of every lamp on open ground, in the units of the picture (light / pi); houses throw shadows, softened a little
    A = np.zeros((gh, gw, 3)); lamps = H['lamps'] if H['night'] else []
    for x, y, z, r, g, b, i in lamps:
        free = np.ones((gh, gw), bool)
        for h in H['houses']:
            c, s = math.cos(h[5]), math.sin(h[5]); u, v = (X - h[0]) * c - (Z - h[1]) * s, (X - h[0]) * s + (Z - h[1]) * c; lu, lv = (x - h[0]) * c - (z - h[1]) * s, (x - h[0]) * s + (z - h[1]) * c
            if abs(lu) < h[2] and abs(lv) < h[3]: continue
            a0, a1 = np.zeros((gh, gw)), np.ones((gh, gw))
            for p, l, e in ((u, lu, h[2]), (v, lv, h[3])): d = l - p; d = np.where(abs(d) < 1e-6, 1e-6, d); t, q = (-e - p) / d, (e - p) / d; a0 = np.maximum(a0, np.minimum(t, q)); a1 = np.minimum(a1, np.maximum(t, q))
            free &= ~((a0 < a1) & (y * a0 < h[4]))
        d2 = (X - x) ** 2 + (Z - z) ** 2 + y * y; A += (34 / math.pi * H['night'] * i * y / d2 ** 1.5 * gauss(free.astype(float), .8))[..., None] * np.array([r, g, b])
    # the traced picture says how much really arrives; its brightest dots were cut off, so near lamps it only counts as a share
    Y = np.array([.3, .5, .2]); W = (~inside).astype(float); al = A @ Y; far = (W > 0) & (al <= np.percentile(al[W > 0], 40)); c = np.median(gm[far], 0) + 1e-6; G = A + c; s = 5.0; w = np.maximum(gauss(W, s), 1e-3)[..., None]
    qc = (gauss(gm * W[..., None], s) / w) / np.maximum(gauss(G * W[..., None], s) / w, 1e-6); q = (gauss((gm @ Y) * W, s) / w[..., 0]) / np.maximum(gauss((G @ Y) * W, s) / w[..., 0], 1e-6); share = al / (al + c @ Y); near = (W > 0) & (share > .7); full = float(np.percentile(q[near], 75)) if near.any() else 1.
    q = q / (1 + share * (full - 1)); out = G * np.clip(q, .3, 1.7)[..., None] * np.clip(qc / np.maximum(qc @ Y, 1e-6)[..., None], .7, 1.4) ** .15
    if H['night'] < 1: # at dusk the sky gives most of the light: keep what is even, shadows included, and only spread the dots
        pad = np.pad(gm, ((2, 2), (2, 2), (0, 0)), 'edge'); med = np.median(np.stack([pad[i:i + gh, j:j + gw] for i in range(5) for j in range(5)]), 0); med = np.where(inside[..., None], 0, med); out = med + gauss(np.maximum(gm - med, 0) * W[..., None], 3.0) / np.maximum(gauss(W, 3.0), 1e-3)[..., None]
    out = np.where(inside[..., None], gm, out)
    # pixels inside houses take over what is next to them, so nothing dark creeps out at the walls
    ok = ~inside; a = out * ok[..., None]
    for _ in range(24):
        b = np.zeros_like(a); k = np.zeros(ok.shape)
        for ax in (0, 1):
            for d in (1, -1): r = np.roll(ok, d, ax); b += np.roll(a, d, ax) * r[..., None]; k += r
        new = ~ok & (k > 0); a[new] = b[new] / k[new][:, None]; ok |= new
        if ok.all(): break
    k0 = head['k']; k = float(max(np.percentile(a.max(-1), 99.8), 1e-3)); head['k'] = round(k, 5); hb = json.dumps(head).encode(); open(f'{pub}/light/{name}.bin', 'wb').write(gzip.compress(len(hb).to_bytes(4, 'little') + hb + raw[4 + n:], 9, mtime=0)); rng = np.random.default_rng(2)
    Image.fromarray(np.clip((a / k).clip(0, 1) ** (1 / 2.2) * 255 + rng.random(a.shape) - .5, 0, 255).astype(np.uint8)).save(f'{pub}/light/{name}.webp', quality=92, method=6); print(f'{name}: {len(lamps)} lamps, {full:.2f} of their light traced, background {c.mean():.3f}, mean {gm[W > 0].mean():.3f} -> {a[W > 0].mean():.3f}, k {k0:.2f} -> {k:.2f}')
