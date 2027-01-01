"""Scanned surfaces for the room: photographs of real oak, plaster and cloth (Poly Haven, CC0,
blender/assets/scans), toned to one palette, given back the fine fibres a small scan has lost,
and laid out: staves for the parquet, boards for the furniture.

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


def fibres(n, seed, px_per_m):
    """What a close look at oak shows: short dark pores and fine fibres along x. Mean 0, about +-1."""
    rng = np.random.default_rng(seed)
    mm = px_per_m / 1000
    fine = unit(blur(rng.standard_normal((n, n)).astype(np.float32), 9 * mm, .16 * mm))
    long = unit(blur(rng.standard_normal((n, n)).astype(np.float32), 45 * mm, .45 * mm))
    pores = blur((rng.random((n, n)) < .0016).astype(np.float32), 1.6 * mm, .12 * mm)
    pores = np.clip(pores / (np.percentile(pores, 99.5) + 1e-6), 0, 1)
    where = blur(rng.standard_normal((n, n)).astype(np.float32), 90 * mm, 5 * mm)          # pores come in bands
    return fine * .45 + long * .55, pores * np.clip(.55 + unit(where) * .5, 0, 1)


def wood(name, turn, colour, contrast, size, metres, seed):
    """An oak plate: the photograph at `size` pixels for `metres`, with its fibres put back.
    Returns linear colour and a height map (0..1)."""
    a = tone(load(name, size, turn), colour, contrast)
    f, p = fibres(size, seed, size / metres)
    l = a.mean(-1)
    grain = unit(l - blur(l, 24, 24))
    a = a * (1 + .055 * f)[..., None] * (1 - .24 * p)[..., None]
    height = np.clip(.5 + .11 * grain + .06 * f - .38 * p, 0, 1)
    return a, height


def save(a, path, grey=False):
    a8 = np.round(np.clip(a if grey else srgb(a), 0, 1) * 255).astype(np.uint8)
    Image.fromarray(a8, 'L' if grey else 'RGB').save(path)
    return path


# ------------------------------------------------------------------ parquet

STAVE = (0.48, 0.08)        # metres; laid in herringbone at 45 degrees to the window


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


def parquet(path_colour, path_height, x0, x1, y0, y1, width=4096, seed=3):
    """The floor of the room as one picture: every stave its own piece of the scanned oak."""
    w = width
    h = round(width * (y1 - y0) / (x1 - x0))
    X, Y = np.meshgrid(x0 + (np.arange(w) + .5) / w * (x1 - x0), y1 - (np.arange(h) + .5) / h * (y1 - y0))
    flat, a, b, along, across = herringbone(X, Y)
    L, W = STAVE
    N = 2048
    plate, height = wood('oak_planks', False, '#B98F63', 1.15, N, 1.0, seed)
    rift, rh = wood('oak_veneer', True, '#B78E62', .9, N, 1.0, seed + 1)
    # a random number per stave and purpose
    key = (a * 73856093) ^ (b * 19349663) ^ (flat.astype(int) * 83492791)

    def rand(salt):
        q = (key ^ (salt * 2654435761)) & 0xffffffff
        q = (q ^ (q >> 15)) * 0x2c1b3c6d & 0xffffffff
        q = (q ^ (q >> 12)) * 0x297a2d39 & 0xffffffff
        return ((q ^ (q >> 15)) & 0xffff) / 65535.0

    flip = np.where(rand(1) < .5, -1, 1)
    # the scan's own boards are a good 9 cm wide: take each stave from the middle of one
    board = np.floor(rand(2) * 11)
    pv = (board + .5) / 11 + (across / W - .5) * flip * (W * .92)
    pu = rand(3) + along * flip * .98
    ix = np.mod((pu * N).astype(int), N)
    iy = np.mod((pv * N).astype(int), N)
    colour = plate[iy, ix]
    hmap = height[iy, ix]
    # one in three is rift sawn: straight grain from the other scan
    rv = rand(4) + across * flip
    jx, jy = np.mod(((rand(5) + along * flip) * N).astype(int), N), np.mod((rv * N).astype(int), N)
    pick = rand(6) < .36
    colour = np.where(pick[..., None], rift[jy, jx], colour)
    hmap = np.where(pick, rh[jy, jx], hmap)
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


def make_all(out):
    """Write the plates the materials read; returns their paths."""
    os.makedirs(out, exist_ok=True)
    p = lambda n: os.path.join(out, n + '.png')
    made = {}
    a, h = wood('oak_planks', False, '#C6A177', 1.0, 2048, 1.0, 11)          # solid boards, 9 cm wide
    made['oak_board'], made['oak_board_h'] = save(a, p('oak_board')), save(h, p('oak_board_h'), True)
    a, h = wood('oak_veneer', True, '#C7A379', .95, 2048, 1.0, 12)            # straight grain: legs, rails, edges
    made['oak_rift'], made['oak_rift_h'] = save(a, p('oak_rift')), save(h, p('oak_rift_h'), True)
    return made
