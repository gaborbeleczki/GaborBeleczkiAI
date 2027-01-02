"""Scanned surfaces for the room: photographs of real oak, plaster and cloth (Poly Haven, CC0,
blender/assets/scans), toned to one palette and laid out at their true size: staves for the
parquet, each cut from a single scanned board, and boards for the furniture.

Everything here is numpy and Pillow; the plates it writes go to blender/out/art.
"""

from __future__ import annotations

import os

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, '..', 'assets', 'scans')


def lin(c):
    c = np.asarray(c, np.float32)
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


def srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055)


def rgb(h):
    h = h.lstrip('#')
    return lin(np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)], np.float32))


def load(name, size=None, turn=False):
    """A scan in linear light, tiling, optionally resampled and turned by 90 degrees."""
    for ext in ('webp', 'jpg', 'png'):
        p = os.path.join(SRC, f'{name}.{ext}')
        if os.path.exists(p):
            break
    im = Image.open(p).convert('RGB')
    if turn:
        im = im.transpose(Image.ROTATE_90)
    if size and im.size != (size, size):
        # pad by wrapping, so the seam stays invisible after resampling
        a = np.asarray(im)
        k = 16
        a = np.pad(a, ((k, k), (k, k), (0, 0)), mode='wrap')
        sx, sy = size / im.width, size / im.height
        big = Image.fromarray(a).resize((round(a.shape[1] * sx), round(a.shape[0] * sy)), Image.LANCZOS)
        x0, y0 = round(k * sx), round(k * sy)
        im = big.crop((x0, y0, x0 + size, y0 + size))
    return lin(np.asarray(im, np.float32) / 255)


def blur(a, sx, sy):
    """Gaussian blur of a tiling picture by FFT, sigma in pixels along x and y."""
    h, w = a.shape[:2]
    fx = np.exp(-2 * (np.pi * np.fft.rfftfreq(w) * sx) ** 2)
    fy = np.exp(-2 * (np.pi * np.fft.fftfreq(h) * sy) ** 2)
    f = (fy[:, None] * fx[None]).astype(np.float32)
    if a.ndim == 2:
        return np.fft.irfft2(np.fft.rfft2(a) * f, s=(h, w)).astype(np.float32)
    return np.stack([blur(a[..., c], sx, sy) for c in range(a.shape[2])], -1)


def unit(a):
    return (a - a.mean()) / (a.std() + 1e-6)


def tone(a, colour, contrast=1.0, hue=.6):
    """Move a scan to a colour: its own light and dark kept (times `contrast`), and part of its hue."""
    target = rgb(colour)
    l = a @ np.array([.2126, .7152, .0722], np.float32)
    m = a.reshape(-1, 3).mean(0)
    chroma = (a / np.maximum(l, 1e-4)[..., None]) / (m / l.mean())     # 1 = the scan's average hue
    shade = np.exp(contrast * (np.log(np.maximum(l, 1e-4)) - np.log(np.maximum(l, 1e-4)).mean()))
    return target * shade[..., None] * chroma ** hue


# the real width of each scan, in metres: one tile of it covers this much oak
TILE = {'oak_planks': 1.2, 'oak_straight': 1.0, 'oak_veneer': 0.5}


def wood(name, turn, colour, contrast, px_per_m):
    """An oak plate, one tile of the scan at `px_per_m`. Returns linear colour and a height map
    (0..1) with the pores as fine grooves."""
    n = round(TILE[name] * px_per_m)
    a = tone(load(name, n, turn), colour, contrast)
    l = np.log(np.maximum(a @ np.array([.2126, .7152, .0722], np.float32), 1e-4))
    mm = px_per_m / 1000
    near = blur(l, 1.6 * mm, 1.6 * mm)
    pores = np.clip((near - l) / (2.5 * np.std(near - l) + 1e-6), 0, 1)
    grain = unit(near - blur(near, 14 * mm, 14 * mm))
    return a, np.clip(.62 + .09 * grain - .42 * pores, 0, 1)


def sample(a, u, v):
    """Bilinear look-up in a tiling plate, u and v in tiles."""
    h, w = a.shape[:2]
    x, y = u * w - .5, v * h - .5
    x0, y0 = np.floor(x).astype(np.int32), np.floor(y).astype(np.int32)
    fx, fy = (x - x0).astype(np.float32), (y - y0).astype(np.float32)
    if a.ndim == 3:
        fx, fy = fx[..., None], fy[..., None]
    x0, y0, x1, y1 = x0 % w, y0 % h, (x0 + 1) % w, (y0 + 1) % h
    return (a[y0, x0] * (1 - fx) + a[y0, x1] * fx) * (1 - fy) + (a[y1, x0] * (1 - fx) + a[y1, x1] * fx) * fy


def save(a, path, grey=False):
    a8 = np.round(np.clip(a if grey else srgb(a), 0, 1) * 255).astype(np.uint8)
    Image.fromarray(a8, 'L' if grey else 'RGB').save(path)
    return path


# ------------------------------------------------------------------ parquet

STAVE = (0.48, 0.08)        # metres; laid in herringbone at 45 degrees to the window
# where one board of the plank scan meets the next, as a share of the tile's height
JOINTS = [0.0833, 0.1587, 0.2332, 0.3086, 0.3870, 0.4653, 0.5503, 0.6301, 0.6982, 0.7683, 0.8452, 0.9329, 0.9983]


def herringbone(x, y, stave=STAVE):
    """For points on the floor: which stave, and where on it (along, across; metres). The pattern:
    staves of n widths by one, each row of steps shifted by a width, alternating across and along."""
    L, W = stave
    n = round(L / W)
    c = np.sqrt(.5)
    u, v = (x + y) * c, (y - x) * c                 # turn by 45 degrees: zigzags run towards the window
    i, j = np.floor(u / W).astype(int), np.floor(v / W).astype(int)
    k = np.mod(i - j, 2 * n)                        # 0..n-1: in a stave along u, n..2n-1: along v
    flat = k < n
    s = np.where(flat, k, 2 * n - 1 - k)            # which cell of the stave this is
    along = np.where(flat, s * W + (u - i * W), s * W + (v - j * W))
    across = np.where(flat, v - j * W, u - i * W)
    a = np.where(flat, i - s, i)
    b = np.where(flat, j, j - s)
    return flat, a, b, along, across


def parquet(path_colour, path_height, x0, x1, y0, y1, width=4096):
    """The floor of the room as one picture: every stave its own piece of the scanned oak."""
    w = width
    h = round(width * (y1 - y0) / (x1 - x0))
    X, Y = np.meshgrid(x0 + (np.arange(w) + .5) / w * (x1 - x0), y1 - (np.arange(h) + .5) / h * (y1 - y0))
    flat, a, b, along, across = herringbone(X, Y)
    L, W = STAVE
    px = width / (x1 - x0) * 1.2                     # a little finer than the picture of the floor
    plate, height = wood('oak_planks', False, '#B98F63', 1.1, px)
    rift, rh = wood('oak_veneer', True, '#B78E62', .95, px)
    # a random number per stave and purpose
    key = (a * 73856093) ^ (b * 19349663) ^ (flat.astype(int) * 83492791)

    def rand(salt):
        q = (key ^ (salt * 2654435761)) & 0xffffffff
        q = (q ^ (q >> 15)) * 0x2c1b3c6d & 0xffffffff
        q = (q ^ (q >> 12)) * 0x297a2d39 & 0xffffffff
        return ((q ^ (q >> 15)) & 0xffff) / 65535.0

    flip = np.where(rand(1) < .5, -1, 1)
    # every stave comes out of the middle of one scanned board, never across a joint
    tile = TILE['oak_planks']
    edges = np.array(JOINTS + [JOINTS[0] + 1])
    mid = (edges[1:] + edges[:-1]) / 2
    board = np.minimum((rand(2) * len(mid)).astype(int), len(mid) - 1)
    pv = mid[board] + (across / W - .5) * flip * (W * .92) / tile
    pu = rand(3) + along * flip / tile
    colour = sample(plate, pu, pv)
    hmap = sample(height, pu, pv)
    # one in three is rift sawn: straight grain from the other scan
    tile = TILE['oak_veneer']
    ru, rv = rand(5) + along * flip / tile, rand(4) + across * flip / tile
    pick = rand(6) < .34
    colour = np.where(pick[..., None], sample(rift, ru, rv), colour)
    hmap = np.where(pick, sample(rh, ru, rv), hmap)
    # boards differ: lighter, darker, a little redder or greyer
    shade = np.exp((rand(7) - .5) * .42)
    warm = (rand(8) - .5) * .12
    colour = colour * shade[..., None] * np.stack([1 + warm, np.ones_like(warm), 1 - warm], -1)
    # edges: a fine bevel, a dark joint
    edge = np.minimum(np.minimum(along, L - along), np.minimum(across, W - across))
    joint = 1 - np.clip((edge - .0003) / .0007, 0, 1)
    bevel = 1 - np.clip(edge / .0022, 0, 1)
    colour = colour * (1 - .72 * joint)[..., None] * (1 - .10 * bevel)[..., None]
    tilt = (rand(9) - .5) * across / W * .10 + (rand(10) - .5) * .06
    hmap = np.clip(hmap * .22 + .62 + tilt - .45 * bevel ** 2 - .15 * joint, 0, 1)
    save(colour, path_colour)
    save(hmap, path_height, grey=True)


def boards(a, h):
    """Glue up furniture boards from the calm ones of the scan: no big knots, no sapwood. Each
    comes back a second time, turned round and shifted, so the top never looks like a wallpaper."""
    n = a.shape[0]
    edges = [round(j * n) for j in JOINTS + [JOINTS[0] + 1]]
    strips, y = [], 0
    for k, (i, shift, turn) in enumerate(((3, 0, 0), (10, .31, 0), (7, .62, 0), (4, .15, 0), (11, .8, 0), (8, .45, 0),
                                          (3, .55, 1), (7, .2, 1), (10, .72, 1), (8, .9, 1), (4, .38, 1), (11, .05, 1), (5, .5, 0), (3, .33, 0))):
        rows = np.arange(edges[i], edges[i + 1]) % n
        pick = [np.roll(q[rows], round(shift * n), axis=1) for q in (a, h)]
        pick = [q[::-1, ::-1] if turn else q for q in pick]
        pick[0] = pick[0] * (1 + (.06 if k % 3 == 1 else -.04 if k % 3 == 2 else 0))
        strips.append(pick)
    a2, h2 = (np.concatenate([q[c] for q in strips])[:n] for c in (0, 1))
    return a2, h2


def make_all(out):
    """Write the plates the materials read; returns their paths."""
    os.makedirs(out, exist_ok=True)
    p = lambda n: os.path.join(out, n + '.png')
    made = {}
    a, h = boards(*wood('oak_planks', False, '#C6A177', .95, 2000))  # solid boards, 8 to 10 cm wide
    made['oak_board'], made['oak_board_h'] = save(a, p('oak_board')), save(h, p('oak_board_h'), True)
    a, h = wood('oak_straight', False, '#C7A379', .85, 2000)           # straight grain: legs, rails, edges
    made['oak_rift'], made['oak_rift_h'] = save(a, p('oak_rift')), save(h, p('oak_rift_h'), True)
    return made
