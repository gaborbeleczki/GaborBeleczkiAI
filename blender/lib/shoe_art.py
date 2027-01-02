"""What is woven into, printed on and moulded into the running shoe (lib/shoes.py): the knit's
flowing threads, the side stripes, the two-tone foam and the lettering.

Everything is drawn here, from measurements taken off photographs of the real shoe (the stripes'
outlines are in assets/shoe/marks.json); no photograph ends up on the model. Millimetres in the
model's own axes: x from the heel (-145) to the toe (145), z from the ground, and for the upper
`w`, the way up the side and on over the top of the foot (lib/shoes.unroll).
"""

from __future__ import annotations

import json
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

from .scans import blur, save

MARKS = os.path.join(os.path.dirname(__file__), '..', 'assets', 'shoe', 'marks.json')
S = 7                                            # pixels per millimetre
UPPER = (-145, 145, 30, 190)                     # x0, x1, w0, w1
FOAM = (-145, 145, 0, 70)                        # x0, x1, z0, z1
TONGUE = (-65, 55, -30, 30)                      # x0, x1, y0, y1
TAB = (-16, 16, 46, 136)                         # y0, y1, z0, z1, seen from behind
LACE = (-50, 90, -50, 50)                        # x0, x1, y0, y1

VITAL, PALE, TEAL, GREY = '#4ADB86', '#B2E8BF', '#74D8B0', '#4B5150'
LIME, DEEP, BLACK = '#A0E86C', '#3DC75F', '#171B19'


def _lin(h):
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)], np.float32)
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4).astype(np.float32)


def _grid(box):
    x0, x1, y0, y1 = box
    return np.meshgrid(x0 + (np.arange((x1 - x0) * S) + .5) / S, y1 - (np.arange((y1 - y0) * S) + .5) / S)


def _step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return (t * t * (3 - 2 * t)).astype(np.float32)


def _mix(a, colour, k):
    return a + (_lin(colour) - a) * np.clip(k, 0, 1)[..., None]


def _field(X, Y, anchors):
    """Colours that run into one another: (x, y, colour, reach)."""
    den = np.full(X.shape, 2e-3, np.float32)
    num = den[..., None] * _lin(VITAL)
    for x, y, colour, r in anchors:
        k = np.exp(-((X - x) ** 2 + ((Y - y) * 1.3) ** 2) / (2 * r * r)).astype(np.float32)
        num += k[..., None] * _lin(colour)
        den += k
    return num / den[..., None]


def _noise(shape, mm, seed):
    """Smooth noise, mean 0, about +-1, with lumps of `mm`."""
    a = blur(np.random.default_rng(seed).standard_normal(shape).astype(np.float32), mm * S / 2, mm * S / 2)
    return a / a.std()


def _cells(a, b, seed):
    """One random number per stitch: cells of a by b."""
    i, j = np.floor(a).astype(np.int64), np.floor(b).astype(np.int64)
    q = ((i * 73856093) ^ (j * 19349663) ^ (seed * 83492791)) & 0xffffffff
    q = ((q ^ (q >> 15)) * 0x2c1b3c6d) & 0xffffffff
    return (((q ^ (q >> 12)) & 0xffff) / 65535).astype(np.float32)


def _shape(box, polys, lift=None, soft=0.0):
    """Fill polygons [(hole, [(x, y)…])]; `lift` carries a point of the side view onto the plate."""
    x0, x1, y0, y1 = box
    im = Image.new('L', ((x1 - x0) * S * 2, (y1 - y0) * S * 2), 0)
    d = ImageDraw.Draw(im)
    for hole, pts in polys:
        pts = np.asarray(pts, float)
        fine = []
        for p, q in zip(pts, np.roll(pts, -1, axis=0)):
            n = max(1, int(np.hypot(*(q - p)) / 1.5))
            fine += [p + (q - p) * k / n for k in range(n)]
        if lift:
            fine = [(x, lift(x, z)) for x, z in fine]
        d.polygon([((x - x0) * S * 2, (y1 - y) * S * 2) for x, y in fine], fill=0 if hole else 255)
    im = im.resize((im.width // 2, im.height // 2), Image.LANCZOS)
    if soft:
        im = im.filter(ImageFilter.GaussianBlur(soft * S))
    return np.asarray(im, np.float32) / 255


def upper(side: str, lift, collar, crest, path: str) -> str:
    """One half of the knit, `side` 'outer' or 'inner'. `collar`: the edge of the opening, as
    (x, w) points from the heel to the tongue; `crest`: the middle of the foot, where the other
    half takes over, as (x, w)."""
    X, W = _grid(UPPER)
    outer = side == 'outer'
    if outer:
        base = [(-135, 70, '#9BE08C', 22), (-118, 95, '#8FE09A', 20), (-75, 62, '#5FDD88', 24), (-60, 88, VITAL, 22), (-20, 60, '#6EDD98', 24),
                (-10, 100, VITAL, 26), (30, 62, '#86DFA6', 24), (45, 95, '#4FDC8C', 24), (75, 58, '#7ADDA0', 22), (85, 90, '#52DA8A', 24),
                (125, 62, VITAL, 22), (115, 105, '#4CDA88', 24), (20, 130, VITAL, 30)]
        phi = np.sqrt(.33 * (X - 150) ** 2 + (W + 60) ** 2)
        pitch, along = 3.4, X + .3 * W
        plain = [(-60, 150), (-31, 109), (-23.5, 103), (6, 98), (12, 91), (30, 89), (43, 82), (55, 82), (66, 86), (80, 150)]
    else:
        base = [(-135, 70, '#A4DF98', 24), (-112, 92, '#93E09A', 20), (-75, 65, '#67DD8E', 24), (-50, 92, VITAL, 24), (-15, 62, '#62DB94', 24),
                (-10, 100, '#46DB84', 24), (30, 62, '#8FDDAE', 22), (45, 92, '#73DC9E', 22), (75, 60, '#A3DCB8', 24), (80, 92, '#9ADBB2', 24),
                (125, 62, '#A3D9B8', 24), (115, 105, '#8FDAAC', 24), (20, 130, VITAL, 30)]
        phi = (W + 1.35 * X - .0045 * np.maximum(X - 30, 0) ** 2) / 1.68
        pitch, along = 2.9, X - .7 * W
        plain = [(-60, 150), (-34, 113), (-22.6, 106), (-5.6, 104), (3, 101.5), (15, 93), (29, 85.5), (42, 84.6), (51, 80.8), (62.5, 80.8), (74, 150)]
    a = _field(X, W, base)
    # over the toe the two halves are woven into one another, stitch by stitch
    mx, mw = np.array(crest).T
    off = np.interp(X, mx, mw) - W                                # from the middle of the foot, in mm
    swap = .5 * _step(19, -1, off + 3.5 * _noise(X.shape, 7, 13)) * _step(52, 66, X)
    a = _mix(a, '#9CDDB6' if outer else '#52DA8A', .35 * swap)
    a = _mix(a, '#A3DCB8' if outer else VITAL, .9 * (_cells(phi / .8, along / 5.0, 23) < swap))
    # the threads: pale ones over a slightly deeper ground, breaking up where the pattern changes
    d = np.abs(np.mod(phi / pitch, 1) - .5) * pitch
    thread = _step(.62, .30, d)
    wide = _noise(X.shape, 26, 4 if outer else 9)
    px, pz = np.array(plain).T
    stay = _step(-1.5, 1.5, W - np.interp(X, px, [lift(x, z) for x, z in plain], left=400, right=400))
    there = _step(-1.2, .3, wide + .5) * (1 - .9 * stay)
    if outer:
        there = there * (1 - .75 * _step(86, 118, X))              # the toe is plain, close-woven
    gaps = (_cells(phi / pitch, along / 6.5 + .37 * np.floor(phi / pitch), 5) < .05 + .55 * _step(.3, 1.5, -wide)).astype(np.float32)
    fleck = _cells(phi / .9, along / 2.4, 17)                     # the knit's own irregular stitches
    a = _mix(a, PALE, .30 * _step(.72, .95, fleck) * (1 - stay))
    a = _mix(a, PALE, .74 * thread * there * (1 - gaps))
    a = _mix(a, TEAL, .34 * _step(.62, 1.3, d) * there)
    a = _mix(a, VITAL, .55 * stay)
    # the darker bands between the threads, where the foot bends
    zones = ([[(30.4, 77.4), (49.3, 78.3), (109.8, 77.4), (102.3, 73.6), (77.7, 60.3), (49.3, 50.9), (30.4, 46.2)],
              [(-35.8, 83), (-30.1, 88.7), (-7.4, 90.2), (-11.3, 84.9), (-22.6, 81.2)]] if outer else
             [[(89, 75.1), (72, 78), (37.9, 77), (30.4, 63.8), (30.4, 53.3), (45.5, 60), (62.5, 60.9), (79.6, 68.5)],
              [(-9.4, 92.1), (-26.4, 94), (-37.7, 82.7), (-37.7, 77.9), (-13.1, 82.7)]])
    dark = _shape(UPPER, [(False, z) for z in zones], lift, soft=1.0)
    ragged = _cells(phi / pitch, along / 5.0, 11)
    a = _mix(a, GREY, .9 * _step(.45, .62, d) * _step(.25, .55, dark * (.72 + .56 * ragged)))
    # the plain, padded edge of the opening, and the seam below it
    cx, cw = np.array(collar).T
    edge = np.interp(X, cx, cw, left=400, right=400)
    a = _mix(a, VITAL, _step(edge - 6.6, edge - 5.6, W))
    seam = np.exp(-((W - edge + 6.2) / .22) ** 2) * (np.mod(X, 2.3) < 1.5)
    a = _mix(a, '#1F9A58', .8 * seam.astype(np.float32))
    # a spare lace hole above the last eyelet
    hx, hz = (-28, 107.5) if outer else (-27, 109.3)
    slot = [(hx - 2.6, hz + 2.2), (hx - 1.6, hz + 2.9), (hx + 2.6, hz - 1.6), (hx + 1.7, hz - 2.4)]
    a = _mix(a, '#0E3B22', _shape(UPPER, [(False, slot)], lift))
    # the stripes, printed over everything; a little of the weave shows through
    marks = [(p['hole'], p['pts']) for p in json.load(open(MARKS))['stripes']]
    a = _mix(a, BLACK, _shape(UPPER, marks, lift) * (.985 - .012 * thread))
    a = a * (1 + .035 * _noise(X.shape, .5, 21))[..., None]
    return save(a, path)


def _letters(box, text, size_mm, at, font, turn=0, wide=None):
    """Lettering as a mask; `at` is the middle of the words, in the box's millimetres, `wide`
    their measured width."""
    x0, x1, y0, y1 = box
    f = ImageFont.truetype(font, round(size_mm * S * 4))
    l, t, r, b = f.getbbox(text)
    im = Image.new('L', (r - l, b - t), 0)
    ImageDraw.Draw(im).text((-l, -t), text, font=f, fill=255)
    if wide:
        im = im.resize((round(wide * S * 4), im.height), Image.LANCZOS)
    edge = Image.new('L', (im.width + 16, im.height + 16), 0)
    edge.paste(im, (8, 8))
    im = edge.rotate(turn, expand=True, resample=Image.BICUBIC) if turn else edge
    im = im.resize((max(1, im.width // 4), max(1, im.height // 4)), Image.LANCZOS)
    page = Image.new('L', ((x1 - x0) * S, (y1 - y0) * S), 0)
    page.paste(im, (round((at[0] - x0) * S - im.width / 2), round((y1 - at[1]) * S - im.height / 2)))
    return np.asarray(page, np.float32) / 255


def foam(side: str, path: str, left: bool = False) -> str:
    """The midsole seen from the side: lime, with the deep green hollow and the foam's name on
    the outer one. `left`: for the mirrored shoe, so that its words still read the right way."""
    X, Z = _grid(FOAM)
    a = np.broadcast_to(_lin(LIME), X.shape + (3,)).astype(np.float32).copy()
    a = _mix(a, '#BDF58E', .30 * _step(30, 60, Z))
    if side == 'outer':
        hollow = _shape(FOAM, [(False, [(-108, 44.5), (-78, 41.5), (-7.5, 34.8), (68, 26.3), (20, 18.5), (-30, 6.2), (-74, 6), (-84, 22)])], soft=.5)
        a = _mix(a, DEEP, hollow * _step(-112, -52, X) * (.72 + .28 * _step(8, 30, Z)))
        # the fine moulded ribs
        ribs = np.abs(np.mod(Z / 1.15, 1) - .5) * 2
        a = a * (1 - .07 * _step(.55, 1, ribs) * hollow * _step(-20, -50, X))[..., None]
        bold = '/usr/share/fonts/opentype/inter/InterDisplay-BoldItalic.otf'
        words = _letters(FOAM, 'FF', 12.4, (25.6, 12.9), bold, 8, 13.6)
        words = np.maximum(words, _letters(FOAM, 'Turbo', 12.4, (49.0, 16.0), bold, 8, 25.0))
        words = np.maximum(words, _letters(FOAM, '2', 7.4, (65.6, 22.4), bold, 8, 4.0))
        if left:
            # mirrored with the shoe: turn the words round about their own middle
            c = round((43 - FOAM[0]) * S)
            k = min(c, words.shape[1] - c)
            part = words[:, c - k:c + k].copy()
            words[:, c - k:c + k] = part[:, ::-1]
        a = _mix(a, BLACK, words)
    heel = np.abs(np.mod(Z / 1.3, 1) - .5) * 2
    a = a * (1 - .06 * _step(.55, 1, heel) * _step(-118, -132, X) * _step(48, 42, Z))[..., None]
    return save(a, path)


def tongue(path: str, left: bool = False) -> str:
    """The tongue from above, with the shoe's name running down it."""
    X, Y = _grid(TONGUE)
    a = np.broadcast_to(_lin('#4FE08C'), X.shape + (3,)).astype(np.float32).copy()
    a = a * (1 + .02 * _noise(X.shape, .8, 31))[..., None]
    words = _letters(TONGUE, 'MEGABLAST', 7.4, (12.0, -2.8), '/usr/share/fonts/opentype/inter/Inter-SemiBold.otf', 180)
    words = np.maximum(words, _letters(TONGUE, 'asics', 6.4, (-29.0, -2.8), '/usr/share/fonts/opentype/inter/InterDisplay-BoldItalic.otf', 180))
    if left:
        words = words[::-1]
    for i, x in enumerate((1.5, 9.0, 15.5, 23.0, 30.0, 37.0)):       # small vents between the laces
        for s in (-1, 1):
            d = np.hypot((X - x - .8 * s) / 1.5, (Y - s * (15.4 + 1.9 * (i % 2))) / .75)
            a = _mix(a, '#0D2A1A', _step(1.15, .85, d))
    return save(_mix(a, BLACK, words), path)


def lace(path: str) -> str:
    """Flat braid, from above: two rows of plaits leaning against each other, and a pale fleck
    where a light yarn comes up."""
    X, Y = _grid(LACE)
    a = np.broadcast_to(_lin('#33CB95'), X.shape + (3,)).astype(np.float32).copy()
    u, v = X * .96 + Y * .28, Y * .96 - X * .28
    plait = np.abs(np.mod((v + .55 * np.abs(np.mod(u / 2.6, 1) - .5) * 2.6) / 1.15, 1) - .5) * 2
    a = a * (1 - .30 * _step(.55, 1, plait))[..., None]
    a = _mix(a, '#8BEBC4', .34 * (_cells(u / .5, v / .6, 41) < .16))
    return save(a * (1 + .05 * _noise(X.shape, .6, 43))[..., None], path)


def tab(path: str) -> str:
    """The pull tab from behind: a darker band down its middle that breaks up into dashes, and a
    seam along either edge."""
    Y, Z = _grid(TAB)
    a = np.broadcast_to(_lin('#3CD27F'), Y.shape + (3,)).astype(np.float32).copy()
    band = _step(3.5, 3.1, np.abs(Y - .4)) * _step(84, 86, Z)
    lean = np.mod((Z + 1.1 * Y) / 4.6, 1)
    dashes = _step(3.5, 3.1, np.abs(Y - .4)) * ((lean < .5) & (Z > 60) & (Z <= 85)).astype(np.float32) * _step(58, 66, Z)
    a = _mix(a, '#4F7D67', .85 * np.maximum(band, dashes) * (.86 + .14 * (np.mod(Y / .55, 1) < .5)))
    seam = np.exp(-((np.abs(Y) - 9.2) / .25) ** 2) * (np.mod(Z, 2.6) < 1.7)
    return save(_mix(a, '#1F9A58', .8 * seam.astype(np.float32)), path)
