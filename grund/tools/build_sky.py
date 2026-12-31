#!/usr/bin/env python3
"""Packs a 360 degree HDR photo of a sky for the game.

  build_sky.py <out dir> <skies.ts> <name> <photo.hdr> [--detail big.jpg] [--cut deg] [--ev stops] [--sat x] [--wide 4096] [--sunel deg] [--sunrgb r,g,b] [--hz "away;beside;towards"] [--raise deg]

Writes <name>.webp (colour, upper half plus a strip below the horizon), <name>_g.webp (brightness steps for the parts
an 8 bit picture cannot hold) and an entry in skies.ts with everything the renderer needs to know: where the sun is,
how much light it and the rest of the sky give, and the colour of the haze at the horizon. The sun itself is taken out
of the picture: the game puts it back as a real light with real shadows."""
import sys, os, json, argparse, numpy as np
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
LOW = 5.625  # degrees kept below the horizon


def rgbe(p):
    f = open(p, 'rb'); f.readline()
    while f.readline().strip() != b'': pass
    h = f.readline().split(); H, W = int(h[1]), int(h[3]); d = np.frombuffer(f.read(), np.uint8); o = np.zeros((H, W, 4), np.uint8); p = 0
    for y in range(H):
        if d[p] != 2 or d[p + 1] != 2: o[y:] = d[p:p + (H - y) * W * 4].reshape(H - y, W, 4); break
        p += 4
        for c in range(4):
            x = 0
            while x < W:
                n = int(d[p]); p += 1
                if n > 128: n -= 128; o[y, x:x + n, c] = d[p]; p += 1
                else: o[y, x:x + n, c] = d[p:p + n]; p += n
                x += n
    e = o[..., 3].astype(np.float32); return o[..., :3].astype(np.float32) * np.exp2(e - 136)[..., None] * (e > 0)[..., None]


def size(a, w, h, f=Image.BICUBIC): return np.stack([np.asarray(Image.fromarray(a[..., c].astype(np.float32), 'F').resize((w, h), f)) for c in range(a.shape[2])], -1)
def blur(a, s):
    """gaussian, wraps round horizontally"""
    r = int(s * 3) + 1; k = np.exp(-np.arange(-r, r + 1) ** 2 / (2 * s * s)); k /= k.sum(); q = np.pad(a, ((r, r), (0, 0), (0, 0)), 'edge'); q = sum(k[i] * q[i:i + a.shape[0]] for i in range(2 * r + 1)); return sum(k[i] * np.roll(q, i - r, 1) for i in range(2 * r + 1))


ap = argparse.ArgumentParser(); ap.add_argument('out'); ap.add_argument('meta'); ap.add_argument('name'); ap.add_argument('hdr'); ap.add_argument('--detail'); ap.add_argument('--sunrgb'); ap.add_argument('--hz'); ap.add_argument('--cut', type=float, default=4); ap.add_argument('--ev', type=float, default=0); ap.add_argument('--sat', type=float, default=1); ap.add_argument('--wide', type=int, default=4096); ap.add_argument('--sunel', type=float); ap.add_argument('--sunu', type=float); ap.add_argument('--raise', dest='lift', type=float, default=0); ap.add_argument('--nosun', action='store_true'); ap.add_argument('--patch', default='', help='things in the sky to paint over: "from,to,top degrees,shift;...", places as shares of the width with the sun at .5'); ap.add_argument('--mul', default='1,1,1'); ap.add_argument('--soft', action='store_true', help='no sharpening when enlarged: stars get no dark rings'); ap.add_argument('--pow', type=float, default=1, help='contrast of the sky'); ap.add_argument('--q', type=int, default=84); A = ap.parse_args()
a = rgbe(A.hdr); H, W = a.shape[:2]; LUM = np.array([.2126, .7152, .0722], np.float32)
el = (.5 - (np.arange(H) + .5) / H) * np.pi; az = (np.arange(W) + .5) / W * 2 * np.pi; dw = (np.cos(el) * (np.pi / H) * (2 * np.pi / W))[:, None]; D = np.stack([np.cos(el)[:, None] * np.cos(az)[None], np.repeat(np.sin(el)[:, None], W, 1), np.cos(el)[:, None] * np.sin(az)[None]], -1)
# ---- the sun: where it is and what it adds on top of the glow round it
L = a @ LUM; up = el > 0; y, x = np.unravel_index(np.argmax(np.where(up[:, None], L, 0)), L.shape); w = np.where((D @ D[y, x]) > np.cos(np.radians(1.2)), L, 0) * dw; s = (D * w[..., None]).sum((0, 1)); s /= np.linalg.norm(s)
if A.sunel is not None: e, u = np.radians(A.sunel), ((A.sunu if A.sunu is not None else (x + .5) / W) * 2 * np.pi); s = np.array([np.cos(e) * np.cos(u), np.sin(e), np.cos(e) * np.sin(u)])
ang = np.degrees(np.arccos(np.clip(D @ s, -1, 1))); sun = np.zeros(3); hot = float(np.percentile(L[up], 99.9))
if not A.nosun and L.max() > 60:
    prof = [np.median(a[(ang >= r) & (ang < r + .5)], axis=0) if ((ang >= r) & (ang < r + .5)).any() else None for r in np.arange(0, 14, .5)]; R = next(i for i, r in enumerate(np.arange(0, 14, .5)) if r >= 3 and prof[i] is not None and prof[i] @ LUM < 14 * np.median(L[up])); ring = np.array([p if p is not None else [0, 0, 0] for p in prof]); r0 = R * .5; m = ang < r0 + 5; q = ang[m]
    # a soft lid: nothing shines brighter than the glow a few degrees out
    lid = np.where(q < r0, 1.7 - .7 * q / r0, (1 + np.maximum(q - r0, 0) * .9) ** 2)[:, None] * ring[R]; new = a[m] * lid / (a[m] ** 3 + lid ** 3) ** (1 / 3); sun = ((a[m] - new) * np.repeat(dw, W, 1)[m][:, None]).sum(0); a[m] = new
# ---- more pixels from the big 8 bit photo: its detail, the HDR photo's light
Wd = A.wide; Hh = Wd // 2
if A.detail:
    b = Image.open(A.detail).convert('RGB').resize((Wd, Hh), Image.LANCZOS); b = (np.asarray(b, np.float32) / 255) ** 2.2 + .002; low = size(size(b, W, H, Image.BOX), Wd, Hh); a = np.clip(size(a, Wd, Hh), 0, None) * np.clip(b / np.maximum(low, .002), .4, 2.5)
else: a = np.clip(size(a, Wd, Hh, Image.BILINEAR if A.soft else Image.LANCZOS), 0, None)
if A.sat != 1: l = (a @ LUM)[..., None]; a = np.clip(l + (a - l) * A.sat, 0, None)
H, W = Hh, Wd; el = 90 - (np.arange(H) + .5) / H * 180
# ---- things that stand up into the sky are painted over: the light of both neighbours, with the clouds of another place
roll = int(round(((np.arctan2(s[2], s[0]) / (2 * np.pi)) % 1) * W)); hb = lambda q: blur(q, 24)
for q in [q for q in A.patch.split(';') if q]:
    u0, u1, top, sh = (float(v) for v in q.split(',')); n = int((u1 - u0) * W); x0 = int((u0 - .5) * W) + roll; e = max(8, n // 12); c = np.arange(x0 - e, x0 + n + e) % W; t = ((np.arange(len(c)) - e) / max(1, n - 1)).clip(0, 1)[None, :, None]; rows = np.where(el < top + 9)[0]
    side = lambda x: np.median(a[np.ix_(rows, np.arange(x - 3 * e, x) % W)], axis=1, keepdims=True); L0, L1 = side(x0), side(x0 + n + 3 * e); src = a[np.ix_(rows, (c + int(sh * W)) % W)]; soft = np.stack([np.asarray(Image.fromarray(src[..., k].astype(np.float32), 'F').resize((max(2, len(c) // 60), len(rows)), Image.BOX).resize((len(c), len(rows)), Image.BICUBIC)) for k in range(3)], -1)
    new = (L0 * (1 - t) + L1 * t) * np.clip(src / np.maximum(soft, 1e-5), .5, 2); over = (el[rows] > top + 3); fit = blur((a[np.ix_(rows[over], c)].mean(0, keepdims=True) / np.maximum(new[over].mean(0, keepdims=True), 1e-6)), max(4, len(c) // 24)); new = new * np.clip(fit, .3, 3)
    k = np.minimum(np.arange(len(c)), np.arange(len(c))[::-1]) / (2 * e); k = np.clip(k, 0, 1); k = (k * k * (3 - 2 * k))[None, :, None] * np.clip((top - el[rows]) / 3 + .5, 0, 1)[:, None, None]; a[np.ix_(rows, c)] = a[np.ix_(rows, c)] * (1 - k) + new * k
if A.pow != 1: l = np.maximum(a @ LUM, 1e-6); md = np.median(l[: H // 2]); a *= ((l / md) ** (A.pow - 1))[..., None]
# ---- things on the horizon make way for the air above them
cut = A.cut; i0 = int(np.argmin(abs(el - cut))); band = blur(a[i0 - int(4 * H / 180):i0][:, ::8], 10).mean(0, keepdims=True); band = blur(size(band, W, 1), 90)[0]; top = a[i0 - int(2 * H / 180)]
for i in range(H):
    if el[i] < cut + 2.5: k = np.clip((cut + 2.5 - el[i]) / 2.5, 0, 1); k = k * k * (3 - 2 * k); a[i] = a[i] * (1 - k) + band * k
if A.lift: src = np.clip(90 - (90 - el) * (90 / (90 - A.lift)) + 0, -80, 90)  # not used by default
# ---- light it gives, in the photo's own units, then everything scaled so that a sheet of white paper on the ground gets pi
u2 = np.sin(np.radians(el)); wgt = (np.clip(u2, 0, 1) * np.cos(np.radians(el)) * (np.pi / H) * (2 * np.pi / W))[:, None, None]; sky = (a * wgt).sum((0, 1)); se = np.arcsin(s[1]); total = (sky + sun * max(s[1], 0)) @ LUM; k = np.pi / total * 2 ** A.ev
if A.sunrgb: sun = np.array([float(q) for q in A.sunrgb.split(',')]); k = max(.3, np.pi - sun @ LUM * s[1]) / (sky @ LUM) * 2 ** A.ev; sun = sun / k  # veiled sun: its light is given
a *= k; sky *= k; sun = sun * k; mul = np.array([float(v) for v in A.mul.split(',')], np.float32); a *= mul; sky *= mul; sun = sun * mul
roll = int(round(((np.arctan2(s[2], s[0]) / (2 * np.pi)) % 1) * W)); a = np.roll(a, W // 2 - roll, 1)  # the sun ends up in the middle
h = a[int(np.argmin(abs(el - 3)))]; near = lambda c, r: h[np.arange(int((c - r) * W), int((c + r) * W)) % W].mean(0); hz = [near(0, .12), (near(.25, .06) + near(.75, .06)) / 2, near(.5, .03)]
if A.hz: hz = [np.array([float(v) for v in q.split(',')]) for q in A.hz.split(';')]  # photos without a real horizon
n = int(round(H * (90 + LOW) / 180)); a = a[:n]
# ---- 8 bit colour with a coarse map of brightness steps
m = np.maximum(1, a.max(-1) / .85); g = Image.fromarray((np.log2(m) / 6 * 255).astype(np.float32), 'F').resize((W // 8, n // 8), Image.BOX); g = np.asarray(g); R = range(-2, 3); from_ = np.maximum.reduce([np.roll(np.roll(np.pad(g, 2, 'edge'), i, 0), j, 1)[2:-2, 2:-2] for i in R for j in R]); from_ = blur(from_[..., None], 1.1)[..., 0]; g8 = np.clip(np.ceil(from_), 0, 255).astype(np.uint8);  # wide and soft, so that no edges of it show in the picture
G = np.asarray(Image.fromarray(g8).resize((W, n), Image.BILINEAR), np.float32) / 255 * 6
rng = np.random.default_rng(1); c8 = np.clip((a / np.exp2(G)[..., None]) ** (1 / 2.2) * 255 + rng.random(a.shape) - .5, 0, 255).astype(np.uint8); os.makedirs(A.out, exist_ok=True)
Image.fromarray(c8).save(f'{A.out}/{A.name}.webp', quality=A.q, method=6); Image.fromarray(g8).save(f'{A.out}/{A.name}_g.webp', lossless=True, method=6)
p = A.meta; J = json.loads(open(p).read().split('= ', 1)[1].rsplit(';', 1)[0]) if os.path.exists(p) else {}; r = lambda v: [round(float(q), 4) for q in v]; J[A.name] = {'el': round(float(np.degrees(se)), 2), 'sun': r(sun), 'sky': r(sky), 'hz': [r(q) for q in hz]}; open(p, 'w').write('// written by tools/build_sky.py: sun height in degrees, light of the sun and of the rest of the sky, haze away from, beside and towards the sun\nexport interface SkyMeta { el: number; sun: number[]; sky: number[]; hz: number[][] }\nexport const SKIES: Record<string, SkyMeta> = ' + json.dumps(J, sort_keys=True).replace('}, ', '},\n  ').replace('{"', '{ "', 1) + ';\n')
print(A.name, J[A.name], os.path.getsize(f'{A.out}/{A.name}.webp') // 1024, 'KB +', os.path.getsize(f'{A.out}/{A.name}_g.webp') // 1024)
