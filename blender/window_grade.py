"""Colour for the window's two photographs. Every pixel of detail stays the photographer's own;
only colour changes, so nothing is invented.

  day      a mild autumn afternoon: a 3D colour table per depth band (blender/assets/grades/),
           learned once from a reference grade of the same photo and laid on at a good third of its
           strength. At full strength it was a filter: a brown river under a pink sky
  evening  blue hour: sodium yellow turned to warm lamp light, blue in the shadows, and a real dusk
           sky (an HDRI panorama, CC0) behind the skyline, mirrored faintly in the river
"""

from __future__ import annotations

import os

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
GRADES = os.path.join(HERE, 'assets', 'grades')
HDRI = os.path.join(HERE, 'assets', 'hdri')

M1 = np.array([[.4122214708, .5363325363, .0514459929], [.2119034982, .6806995451, .1073969566], [.0883024619, .2817188376, .6299787005]], np.float32)
M2 = np.array([[.2104542553, .7936177850, -.0040720468], [1.9779984951, -2.4285922050, .4505937099], [.0259040371, .7827717662, -.8086757660]], np.float32)
IM1, IM2 = np.linalg.inv(M1).astype(np.float32), np.linalg.inv(M2).astype(np.float32)


def lin(c):
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4).astype(np.float32)


def srgb(c):
    c = np.clip(c, 0, None)
    return np.where(c <= .0031308, c * 12.92, 1.055 * np.power(c, 1 / 2.4) - .055).astype(np.float32)


def oklab(linear):
    return np.cbrt(np.clip(linear @ M1.T, 0, None)) @ M2.T


def unlab(lab):
    return ((lab @ IM2.T) ** 3) @ IM1.T


def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def box(a, r):
    """Mean over a (2r+1) square, edges clamped (running sums, any radius costs the same)."""
    out = a.astype(np.float32)
    for axis in (0, 1):
        p = np.pad(out, [(r + 1, r) if i == axis else (0, 0) for i in range(out.ndim)], mode='edge')
        c = np.cumsum(p, axis=axis, dtype=np.float64)
        n = out.shape[axis]
        hi = np.take(c, np.arange(2 * r + 1, 2 * r + 1 + n), axis=axis)
        lo = np.take(c, np.arange(0, n), axis=axis)
        out = ((hi - lo) / (2 * r + 1)).astype(np.float32)
    return out


def soft(a, r):
    return box(box(a, r), r)


def resize(a, w, h, how=Image.BICUBIC):
    """A float image to another size, channel by channel."""
    if a.ndim == 2:
        return np.asarray(Image.fromarray(a.astype(np.float32), 'F').resize((w, h), how))
    return np.stack([resize(a[..., c], w, h, how) for c in range(a.shape[2])], -1)


def load_hdr(path):
    """A Radiance .hdr as linear float RGB."""
    with open(path, 'rb') as fh:
        raw = fh.read()
    end = raw.index(b'\n\n') + 2
    line = raw.index(b'\n', end)
    _, h, _, w = raw[end:line].split()
    h, w = int(h), int(w)
    data = np.frombuffer(raw, np.uint8, offset=line + 1)
    out = np.empty((h, w, 4), np.uint8)
    p = 0
    for y in range(h):
        if not (data[p] == 2 and data[p + 1] == 2):
            raise ValueError('only run-length encoded .hdr files are read here')
        p += 4
        for c in range(4):
            x = 0
            while x < w:
                n = int(data[p])
                if n > 128:
                    out[y, x:x + n - 128, c] = data[p + 1]
                    x += n - 128
                    p += 2
                else:
                    out[y, x:x + n, c] = data[p + 1:p + 1 + n]
                    x += n
                    p += 1 + n
    return out[..., :3].astype(np.float32) * np.ldexp(1.0, out[..., 3:].astype(int) - 136).astype(np.float32)


def sky_strip(name, w, h, hfov, el_top, el_bottom, az):
    """Part of a panorama as a flat picture: `hfov` degrees wide, from el_top down to el_bottom."""
    pano = load_hdr(os.path.join(HDRI, name))
    H, W = pano.shape[:2]
    x = np.linspace(-1, 1, w) * np.tan(np.radians(hfov / 2))
    u = ((np.arctan(x) + np.radians(az)) / (2 * np.pi) + .5) % 1 * W - .5
    v = (.5 - np.radians(np.linspace(el_top, el_bottom, h)) / np.pi) * H - .5
    i, j = np.floor(u).astype(int), np.floor(v).astype(int)
    fu, fv = (u - i)[None, :, None], (v - j)[:, None, None]
    at = lambda a, b: pano[np.clip(a, 0, H - 1)][:, b % W]
    return ((at(j, i) * (1 - fu) + at(j, i + 1) * fu) * (1 - fv) + (at(j + 1, i) * (1 - fu) + at(j + 1, i + 1) * fu) * fv).astype(np.float32)


# ---------------------------------------------------------------------------- day

WARM = .38          # how much of the autumn grade the day gets: 0 is the photograph as taken


def day(rgb, inv_depth):
    """rgb: the photograph (sRGB, 0..1); inv_depth: sqrt(10 m / depth), same size."""
    table = np.load(os.path.join(GRADES, 'day_autumn.npz'))
    cube, edges = table['cube'].astype(np.float32), table['edges']
    n, bands = cube.shape[1], cube.shape[0]
    out = np.empty_like(rgb)
    for y0 in range(0, rgb.shape[0], 128):
        c = rgb[y0:y0 + 128].reshape(-1, 3)
        d = inv_depth[y0:y0 + 128].reshape(-1)
        b = np.clip(np.searchsorted(edges, d, side='right') - 1, 0, bands - 2)
        bt = np.clip((d - edges[b]) / (edges[b + 1] - edges[b]), 0, 1)
        f = np.clip(c, 0, 1) * (n - 1)
        i = np.minimum(f.astype(int), n - 2)
        t = f - i
        acc = np.zeros_like(c)
        for bo in (0, 1):
            wb = bt if bo else 1 - bt
            for k in range(8):
                o = ((k >> 2) & 1, (k >> 1) & 1, k & 1)
                w = wb * (t[:, 0] if o[0] else 1 - t[:, 0]) * (t[:, 1] if o[1] else 1 - t[:, 1]) * (t[:, 2] if o[2] else 1 - t[:, 2])
                acc += w[:, None] * cube[b + bo, i[:, 0] + o[0], i[:, 1] + o[1], i[:, 2] + o[2]]
        out[y0:y0 + 128] = (c + acc).reshape(out[y0:y0 + 128].shape)
    lab = oklab(lin(np.clip(out, 0, 1)))
    # the table is smooth, which flattens contrast a little: give the photograph's own back
    l0 = oklab(lin(rgb))[..., 0]
    lab[..., 0] += .22 * (l0 - soft(l0, 12))
    lab[..., 0] = np.clip(lab[..., 0], 0, 1)
    near = ss(.14, .24, inv_depth)
    lab[..., 0] = lab[..., 0] + near * .10 * (lab[..., 0] - .52)
    lab[..., 1:] *= (1 + .10 * near)[..., None]
    taken = oklab(lin(rgb))
    return np.clip(srgb(unlab(taken + (lab - taken) * WARM)), 0, 1)


# ---------------------------------------------------------------------------- evening

def skyline(rgb, limit):
    """Sky above the roofs of a night photograph: smooth, and joined to the top edge."""
    h = int(rgb.shape[0] * limit)
    lum = rgb[:h] @ np.array([.2126, .7152, .0722], np.float32)
    l = soft(lum, 2)
    gx = np.abs(np.gradient(l, axis=1))
    gy = np.abs(np.gradient(l, axis=0))
    rough = np.sqrt(soft((lum - l) ** 2, 3))
    flat = (np.hypot(gx, gy) < .0018) & (rough < .012)
    sky = np.zeros_like(flat)
    sky[0] = flat[0]
    idx = np.arange(flat.shape[1])
    for y in range(1, h):
        f = flat[y]
        # every run of flat pixels that touches sky in the row above is sky too
        edge = np.flatnonzero(np.diff(np.concatenate(([0], f.astype(np.int8), [0]))))
        runs = np.zeros(f.size, int)
        runs[edge[0::2]] = 1
        label = np.cumsum(runs) * f
        hit = np.unique(label[f & sky[y - 1]])
        sky[y] = np.isin(label, hit[hit > 0])
    # below the first solid stretch of roofs there is no more sky
    solid = np.zeros(idx.size, int)
    done = np.zeros(idx.size, bool)
    for y in range(h):
        solid = np.where(sky[y], 0, solid + 1)
        done |= solid > 26
        sky[y] &= ~done
    m = sky.astype(np.float32)
    # whatever does not stand on the roofs (a crane's jib on its own, a speck) is not worth a cut-out
    stands = np.zeros_like(sky)
    stands[-1] = ~sky[-1]
    for y in range(h - 2, -1, -1):
        f = ~sky[y]
        edge = np.flatnonzero(np.diff(np.concatenate(([0], f.astype(np.int8), [0]))))
        runs = np.zeros(f.size, int)
        runs[edge[0::2]] = 1
        label = np.cumsum(runs) * f
        hit = np.unique(label[f & stands[y + 1]])
        stands[y] = np.isin(label, hit[hit > 0])
    out = np.zeros(rgb.shape[:2], np.float32)
    out[:h] = ~stands
    return out


def matte(l, known, reach=9):
    """How much of each pixel is sky. Certain where `known`; along its edge, by how far the tone
    is from the sky beside it: lit towers fade out slowly (their glow stays), dark roofs fast."""
    wide = soft(known, 22)
    tone = soft(l * known, 22) / np.maximum(wide, 1e-4)
    ring = np.clip(box(known, reach) * 6, 0, 1) * (1 - known)
    d = l - tone
    solid = np.where(d > 0, ss(.01, .26, d), ss(.006, .035, -d))
    return soft(np.maximum(known * (1 - ss(.10, .3, d)), ring * (1 - solid)), 1)


def evening(rgb, inv_depth, water, bridge, horizon, vspan, open_sky=(), hills=(), hfov=92.0):
    """rgb: the photograph (sRGB); water, bridge: where they are (0..1); horizon: its height from
    the top (0..1); vspan: the picture's height in tangent units as it hangs behind the glass;
    open_sky, hills: masks that settle what is sky where haze hides the edge."""
    H, W = rgb.shape[:2]
    base = lin(rgb)
    lab = oklab(base)
    l, a, b = lab[..., 0], lab[..., 1], lab[..., 2]
    C, hue = np.hypot(a, b), np.degrees(np.arctan2(b, a))
    # sodium yellow and green -> lamp orange
    t = ss(66, 92, hue) * (1 - ss(150, 175, hue))
    hue2 = np.radians(hue - t * np.clip(hue - 66, 0, 60) * .62)
    C2 = C * (1 - .22 * t)
    a2, b2 = C2 * np.cos(hue2), C2 * np.sin(hue2)
    # bluish bulbs and floodlights -> warm white
    cool = ss(.60, .82, l) * (1 - ss(.045, .10, b))
    a2, b2 = a2 + cool * .016, b2 + cool * .058
    # the bridge's own bulbs are warm white to the eye; the camera's white balance made them violet
    bulb = soft(bridge, 2) * ss(.42, .66, l) * (1 - ss(.0, .055, b))
    a2, b2 = a2 * (1 - bulb) + .012 * bulb, b2 * (1 - bulb) + (.050 + .03 * (1 - l)) * bulb
    # shadows lean to blue, just off black; the mid-tones get a little more light
    k = (1 - ss(.10, .46, l)) * (.75 + .45 * water)
    a2 = a2 * (1 - .45 * k) - .006 * k
    b2 = b2 * (1 - .55 * k) - .030 * k
    l2 = l + .030 * (1 - ss(.10, .46, l)) + .05 * ss(.2, .5, l) * (1 - ss(.72, .95, l))
    city = np.clip(unlab(np.stack([l2, a2, b2], -1)), 0, None)

    # the dusk sky: hills hide the panorama's own horizon, so start above them
    known = skyline(rgb, horizon + .14)
    for m in hills:
        known = known * (1 - m)
    for m in open_sky:
        known = np.maximum(known, m)
    m = matte(l, known)
    up = lambda y: np.degrees(np.arctan((horizon - y) * vspan))
    rows = int(H * (horizon + .14))
    strip = sky_strip('kiara_1_dawn_1k.hdr', 460, 90, hfov, 11.5 + up(0.0) * .9, 11.5, -20.0)
    strip = strip / np.percentile(strip.max(-1), 50)
    top = int(H * horizon)
    sky = np.zeros_like(city)
    sky[:top] = np.clip(resize(strip, W, top), 0, None)
    sky[top:rows] = sky[top - 1]
    sl = oklab(sky)
    # blue hour exposure: calm, lighter towards the roofs, the brightest cloud well under the lamps
    y = (np.arange(H) / H)[:, None]
    high = np.clip((horizon - y) / horizon, 0, 1)
    was = np.maximum(sl[..., 0], 1e-3)
    sl[..., 0] = .435 + .10 * np.tanh((was - 1.0) * 1.8) - .125 * ss(0.0, 1.0, high)
    sl[..., 1:] = sl[..., 1:] * (sl[..., 0] / was)[..., None] * .82
    sl[..., 1] -= .006
    sl[..., 2] -= .014 * high                                          # a clearer blue overhead
    haze = np.exp(-np.clip(horizon + .01 - y, 0, None) / .045)         # the last light, and the city's own glow
    sl[..., 0] += .060 * haze
    sl[..., 1] += .010 * haze
    sl[..., 2] += .030 * haze
    sky = np.clip(unlab(sl), 0, None)
    # swap the night sky for it: take the old one out of every pixel it shows in, put the new one in
    wide = soft(known, 22)[..., None]
    old = soft(city * known[..., None], 22) / np.maximum(wide, 1e-4)
    out = np.clip(city - old * m[..., None], 0, None) + sky * m[..., None]
    # distance: far roofs sink a little into the same air
    glow = sky[int(H * (horizon - .01))].mean(0)
    far = ((1 - ss(.034, .075, inv_depth)) * (1 - m) * (y > .1) * .34 * (1 - ss(.34, .6, l)))[..., None]
    out = out * (1 - far) + glow * far
    # the river mirrors the sky, more so the farther and the darker it is
    grazing = ss(1.0, .35, np.clip((np.arange(H) / H - horizon) / (1 - horizon), 0, 1))[:, None]
    tone = sky[int(H * horizon * .5)].mean(0)
    wave = np.clip(1 + (l - soft(l, 10)) * 6, .2, 1.8)
    out += (water * (1 - ss(.22, .5, l)) * (.14 + .26 * grazing) * wave)[..., None] * tone
    return np.clip(srgb(out), 0, 1)
