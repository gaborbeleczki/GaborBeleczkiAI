"""Builds the game's cars from drawings: outline from the side, from the front and from above are fused into one smooth body,
then windows, lamps, gaps, grilles and plates are drawn on it by where they are in space and baked into pictures of the four views.
  python tools/build_cars.py <public/car> type...      types: hatch sedan van mini cab decker bus tram mid
Writes <type>.bin (near and far mesh) and <type>.webp (colour of what is not paint), _d (relief x, relief y, roughness: above half = metal), _m (how much paint, head lamp, tail lamp), smaller in s/."""
import bpy, sys, os, json, math, gzip, numpy as np
from PIL import Image, ImageDraw, ImageFont
OUT, *TYPES = sys.argv[1:]; os.makedirs(OUT + '/s', exist_ok=True)
def spline(P, n=14, closed=True):
    P = np.array(P, float); m = len(P); o = []
    for i in range(m if closed else m - 1):
        a, b, c, d = (P[(i + k) % m] if closed else P[min(m - 1, max(0, i + k))] for k in (-1, 0, 1, 2))
        t0, t1, t2 = (max(1e-4, np.linalg.norm(q - p) ** .5) for p, q in ((a, b), (b, c), (c, d)))
        m1 = ((b - a) / t0 - (c - a) / (t0 + t1) + (c - b) / t1) * t1; m2 = ((c - b) / t1 - (d - b) / (t1 + t2) + (d - c) / t2) * t1
        for t in np.arange(n) / n: o.append((2 * t ** 3 - 3 * t * t + 1) * b + (t ** 3 - 2 * t * t + t) * m1 + (3 * t * t - 2 * t ** 3) * c + (t ** 3 - t * t) * m2)
    if not closed: o.append(P[-1])
    return np.array(o)
def sdpoly(P, u, v):
    """signed distance to a closed polygon, negative inside"""
    P = np.asarray(P, float); d = np.full(u.shape, 1e9); s = np.zeros(u.shape, bool)
    for i in range(len(P)):
        a, b = P[i - 1], P[i]; e = b - a; w0, w1 = u - a[0], v - a[1]; h = np.clip((w0 * e[0] + w1 * e[1]) / max(e @ e, 1e-12), 0, 1); d = np.minimum(d, (w0 - e[0] * h) ** 2 + (w1 - e[1] * h) ** 2); c = (a[1] > v) != (b[1] > v); s ^= c & (u < (b[0] - a[0]) * (v - a[1]) / np.where(b[1] == a[1], 1e-9, b[1] - a[1]) + a[0])
    return np.where(s, -1, 1) * np.sqrt(d)
def sdline(P, u, v):
    P = np.asarray(P, float); d = np.full(u.shape, 1e9)
    for a, b in zip(P[:-1], P[1:]): e = b - a; w0, w1 = u - a[0], v - a[1]; h = np.clip((w0 * e[0] + w1 * e[1]) / max(e @ e, 1e-12), 0, 1); d = np.minimum(d, (w0 - e[0] * h) ** 2 + (w1 - e[1] * h) ** 2)
    return np.sqrt(d)
smax = lambda a, b, k: np.maximum(a, b) + np.maximum(k - np.abs(a - b), 0) ** 2 / (4 * k)
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
box = lambda u, v, cx, cy, hw, hh, r=0.: np.hypot(np.maximum(np.abs(u - cx) - hw + r, 0), np.maximum(np.abs(v - cy) - hh + r, 0)) + np.minimum(np.maximum(np.abs(u - cx) - hw + r, np.abs(v - cy) - hh + r), 0) - r

CARS = {
 'hatch': dict(W=1.79, R=.318, ax=(1.33, -1.29), crown=.05, bowF=.2, bowR=.1, side=[(-2.0, .27), (-2.08, .40), (-2.105, .60), (-2.07, .80), (-2.03, .99), (-1.89, 1.20), (-1.71, 1.365), (-1.46, 1.43), (-.7, 1.467), (-.1, 1.458), (.30, 1.405), (.72, 1.215), (1.10, 1.005), (1.24, .955), (1.60, .90), (1.92, .805), (2.09, .70), (2.155, .56), (2.15, .38), (2.04, .235), (1.5, .20), (0, .20), (-1.5, .22)],
   hw=[(.18, .79), (.28, .85), (.45, .882), (.62, .893), (.78, .893), (.83, .884), (.93, .868), (.985, .842), (1.1, .782), (1.25, .706), (1.36, .63), (1.44, .53), (1.5, .4)], plan=[(-2.12, .50), (-2.09, .66), (-2.0, .785), (-1.8, .86), (-1.4, .892), (0, .895), (1.2, .895), (1.6, .872), (1.85, .815), (2.02, .72), (2.12, .58), (2.17, .4)],
   dlo=[(.96, 1.012), (.40, 1.312), (.15, 1.352), (-.6, 1.368), (-1.05, 1.35), (-1.24, 1.27), (-1.37, 1.10), (-1.34, 1.035)], pillars=[(-.235, .045), (-1.10, .02)], doors=[[(1.03, .985), (1.02, .78), (.985, .46), (.90, .325), (-.235, .325), (-.235, 1.03)], [(-1.13, 1.04), (-1.12, .92), (-.985, .73), (-.905, .52), (-.87, .37), (-.82, .325), (-.235, .325)]], handles=[(-.125, .905), (-1.02, .925)], shield=[(.76, 1.0), (.57, 1.365)], rearwin=[(.60, 1.055), (.50, 1.35)], belt=1.0, lamp=(.665, .785, .47, 1.72), tail=(.82, .985, .46, -1.84), grille=(.40, .675, .755), intake=(.62, .30, .47), plate=(.53, .70), cowl=1.10, hood=(.70, .80), roofx=(.28, -1.42)),
 'sedan': dict(W=1.80, R=.322, ax=(1.40, -1.38), crown=.05, bowF=.2, bowR=.12, side=[(-2.18, .28), (-2.29, .42), (-2.315, .62), (-2.30, .84), (-2.24, .985), (-1.95, 1.035), (-1.66, 1.055), (-1.30, 1.255), (-.95, 1.395), (-.5, 1.452), (0, 1.455), (.36, 1.40), (.80, 1.19), (1.16, 1.0), (1.32, .952), (1.75, .89), (2.08, .80), (2.24, .69), (2.30, .55), (2.29, .38), (2.17, .235), (1.6, .20), (0, .20), (-1.6, .22)],
   hw=[(.18, .79), (.28, .85), (.45, .886), (.62, .898), (.78, .898), (.83, .888), (.95, .872), (1.0, .846), (1.12, .782), (1.25, .706), (1.36, .628), (1.44, .53), (1.5, .4)], plan=[(-2.33, .52), (-2.29, .68), (-2.18, .80), (-1.95, .865), (-1.5, .895), (0, .90), (1.3, .90), (1.7, .875), (1.97, .815), (2.15, .72), (2.26, .58), (2.32, .4)],
   dlo=[(1.02, 1.015), (.46, 1.305), (.2, 1.348), (-.45, 1.362), (-.93, 1.31), (-1.28, 1.15), (-1.46, 1.05)], pillars=[(-.14, .045), (-1.02, .022)], doors=[[(1.09, .99), (1.08, .78), (1.04, .46), (.95, .325), (-.14, .325), (-.14, 1.03)], [(-1.10, 1.03), (-1.13, .88), (-1.04, .72), (-.985, .52), (-.955, .37), (-.90, .325), (-.14, .325)]], handles=[(-.03, .905), (-.98, .92)], shield=[(.77, 1.01), (.57, 1.36)], rearwin=[(.66, 1.085), (.54, 1.33)], belt=1.01, lamp=(.665, .775, .48, 1.86), tail=(.80, .965, .42, -2.08), grille=(.46, .655, .76), intake=(.60, .30, .45), plate=(.51, .72), cowl=1.16, hood=(.70, .80), roofx=(.34, -.92), boot=(-1.70, -2.2)),
 'van': dict(W=1.98, R=.345, ax=(1.62, -1.62), crown=.045, bowF=.16, bowR=.03, side=[(-2.52, .34), (-2.60, .46), (-2.62, .8), (-2.61, 1.6), (-2.57, 2.2), (-2.42, 2.335), (-1.5, 2.365), (0, 2.37), (.72, 2.345), (1.08, 2.22), (1.52, 1.70), (1.86, 1.29), (2.02, 1.18), (2.32, 1.06), (2.52, .90), (2.60, .70), (2.60, .45), (2.48, .28), (1.9, .25), (0, .27), (-1.7, .30)],
   hw=[(.24, .88), (.36, .95), (.55, .985), (.9, .99), (1.2, .985), (1.5, .968), (1.9, .932), (2.15, .895), (2.28, .82), (2.37, .66), (2.45, .4)], plan=[(-2.64, .80), (-2.60, .91), (-2.45, .97), (-2, .988), (0, .99), (1.4, .99), (1.9, .965), (2.25, .89), (2.45, .78), (2.57, .60), (2.63, .4)],
   dlo=[(1.62, 1.285), (1.22, 1.80), (1.08, 1.90), (.68, 1.90), (.62, 1.80), (.62, 1.27)], pillars=[], doors=[[(1.77, 1.24), (1.76, .80), (1.72, .56), (1.62, .42), (.54, .42), (.54, 2.10), (1.02, 2.10), (1.28, 1.86)], [(.46, .42), (.46, 2.14), (-.95, 2.14), (-.95, .42), (.46, .42)], [(-.95, 1.22), (-2.3, 1.22)]], handles=[(.64, 1.14), (.36, 1.14)], shield=[(.82, 1.28), (.70, 2.06)], rearwin=None, belt=1.25, lamp=(.80, 1.0, .56, 2.05), tail=(.85, 1.32, .82, -2.5), grille=(.50, .76, .98), intake=(.70, .36, .60), plate=(.62, .62), cowl=1.95, hood=(.72, .95), roofx=(.9, -2.4), rear2=True),
 'mini': dict(W=1.34, R=.268, ax=(.95, -.90), crown=.06, bowF=.2, bowR=.17, side=[(-1.36, .27), (-1.44, .40), (-1.475, .56), (-1.42, .74), (-1.27, .90), (-1.12, 1.03), (-.90, 1.21), (-.62, 1.302), (-.25, 1.33), (.12, 1.312), (.36, 1.23), (.56, 1.02), (.70, .885), (.86, .84), (1.14, .775), (1.35, .665), (1.455, .52), (1.45, .38), (1.36, .255), (1.0, .215), (0, .20), (-1.0, .22)],
   hw=[(.18, .54), (.28, .60), (.42, .645), (.58, .665), (.72, .66), (.82, .64), (.88, .612), (1.0, .575), (1.13, .525), (1.23, .46), (1.30, .37), (1.36, .25)], plan=[(-1.49, .30), (-1.45, .43), (-1.33, .545), (-1.1, .625), (-.7, .662), (0, .67), (.7, .665), (1.05, .625), (1.27, .54), (1.40, .43), (1.47, .29)],
   dlo=[(.54, .905), (.335, 1.155), (.15, 1.215), (-.35, 1.225), (-.72, 1.17), (-.92, 1.01), (-.98, .915)], pillars=[(-.30, .035)], doors=[[(.60, .885), (.60, .5), (.52, .30), (-.24, .30), (-.36, .5), (-.32, .89)]], handles=[(-.20, .80)], shield=[(.52, .895), (.42, 1.22)], rearwin=[(.40, .985), (.31, 1.185)], belt=.90, lamp='round', tail=(.52, .68, .47, -1.22), grille=None, intake=None, plate=(.36, .60), cowl=.70, hood=(.50, .72), roofx=(.2, -.75), chrome=True),
 'cab': dict(W=1.78, R=.33, ax=(1.42, -1.44), crown=.05, bowF=.14, bowR=.1, side=[(-2.12, .30), (-2.23, .44), (-2.25, .66), (-2.22, .92), (-2.15, 1.12), (-2.02, 1.42), (-1.84, 1.68), (-1.55, 1.775), (-.8, 1.825), (0, 1.825), (.42, 1.775), (.68, 1.60), (.95, 1.27), (1.10, 1.135), (1.30, 1.09), (1.75, 1.03), (2.06, .945), (2.22, .82), (2.285, .62), (2.28, .42), (2.16, .27), (1.6, .23), (0, .22), (-1.6, .25)],
   hw=[(.2, .78), (.3, .835), (.5, .872), (.7, .885), (.9, .884), (1.02, .872), (1.12, .845), (1.3, .795), (1.5, .738), (1.68, .66), (1.78, .56), (1.86, .4)], plan=[(-2.26, .52), (-2.22, .67), (-2.1, .79), (-1.85, .86), (-1.4, .885), (0, .89), (1.2, .89), (1.65, .865), (1.95, .80), (2.13, .70), (2.24, .56), (2.3, .4)],
   dlo=[(.90, 1.145), (.56, 1.575), (.36, 1.655), (-.5, 1.69), (-1.35, 1.675), (-1.72, 1.54), (-1.86, 1.23), (-1.80, 1.155)], pillars=[(-.12, .045), (-1.16, .045)], doors=[[(1.0, 1.12), (1.0, .8), (.97, .5), (.90, .345), (-.12, .345), (-.12, 1.15)], [(-1.16, 1.15), (-1.12, .95), (-1.02, .76), (-.99, .5), (-.95, .345), (-.12, .345)]], handles=[(.0, 1.03), (-.24, 1.03)], shield=[(.74, 1.15), (.60, 1.69)], rearwin=[(.55, 1.20), (.48, 1.62)], belt=1.13, lamp='cab', tail=(.86, 1.12, .60, -2.0), grille=(.27, .64, .96), intake=None, plate=(.46, .74), cowl=1.10, hood=(.66, .93), roofx=(.36, -1.65), chrome=True, sign=True),
 # ---- buses and trams: bands of windows (y0, y1, x0, x1), doors (from, to), windscreens and the blind with the route (half width, y0, y1)
 'decker': dict(coach=1, W=2.52, R=.48, ax=(3.55, -2.75), crown=.03, bowF=.16, bowR=.06, side=[(-5.52, .34), (-5.58, .55), (-5.6, 1.2), (-5.58, 2.4), (-5.5, 3.8), (-5.36, 4.25), (-5.0, 4.385), (-3, 4.4), (3, 4.4), (4.6, 4.38), (5.1, 4.24), (5.33, 3.8), (5.46, 2.8), (5.55, 1.7), (5.6, 1.0), (5.58, .5), (5.45, .33), (3, .3), (0, .3), (-3, .3)],
   hw=[(.26, 1.19), (.42, 1.245), (.9, 1.26), (2.0, 1.26), (3.0, 1.255), (3.8, 1.23), (4.12, 1.16), (4.3, 1.02), (4.4, .8), (4.46, .5)], plan=[(-5.64, .86), (-5.58, 1.06), (-5.4, 1.21), (-5, 1.26), (0, 1.262), (4.9, 1.26), (5.25, 1.19), (5.46, 1.03), (5.58, .8), (5.64, .5)],
   bands=[(1.44, 2.24, -5.15, 4.0, 1.22), (2.98, 3.78, -5.2, 4.85, 1.22)], doors=[(4.05, 5.0), (-.95, .35)], screens=[(1.03, 1.18, 2.30), (1.05, 2.98, 3.84)], blind=(.80, 2.48, 2.80), text='15  TRAFALGAR SQ', back=[(.86, 3.0, 3.75)], belt=1.3, lamp=(.62, .78, .74), tail=(.95, 1.45, 1.0), plate=(.46, .62), line=[2.62], num='LTZ 1926'),
 'bus': dict(coach=1, W=2.5, R=.48, ax=(3.05, -2.75), crown=.03, bowF=.14, bowR=.05, side=[(-5.86, .36), (-5.92, .55), (-5.95, 1.2), (-5.9, 2.3), (-5.78, 2.82), (-5.5, 2.97), (-3, 3.02), (3, 3.02), (5.1, 2.99), (5.52, 2.86), (5.7, 2.4), (5.84, 1.6), (5.92, 1.0), (5.92, .5), (5.8, .33), (3, .3), (0, .3), (-3, .3)],
   hw=[(.26, 1.18), (.42, 1.235), (.9, 1.25), (1.6, 1.25), (2.3, 1.225), (2.7, 1.15), (2.9, 1.0), (3.02, .75), (3.08, .4)], plan=[(-5.98, .86), (-5.92, 1.06), (-5.72, 1.2), (-5.3, 1.25), (0, 1.252), (5.1, 1.25), (5.5, 1.18), (5.75, 1.02), (5.9, .78), (5.97, .5)],
   bands=[(1.18, 2.28, -5.45, 4.5, 1.42)], doors=[(4.45, 5.4), (-.55, .75), (-4.9, -4.0)], screens=[(1.06, 1.0, 2.34)], blind=(.82, 2.44, 2.72), text='59  PL ESPANYA', back=[(.88, 1.5, 2.35)], belt=1.02, lamp=(.60, .76, .76), tail=(.8, 1.3, 1.0), plate=(.44, .60), line=[.98], num='1899 BCN'),
 'tram': dict(coach=1, rail=1, W=2.4, R=.36, ax=(), crown=.03, bowF=.32, bowR=0., side=[(-4.4, .30), (-4.44, .4), (-4.45, 1.2), (-4.45, 2.6), (-4.42, 2.95), (-4.2, 3.12), (-3, 3.18), (2.6, 3.18), (3.4, 3.10), (3.86, 2.86), (4.10, 2.35), (4.32, 1.4), (4.42, .95), (4.42, .5), (4.3, .28), (2, .22), (-2, .22)],
   hw=[(.2, 1.12), (.4, 1.18), (.9, 1.2), (1.6, 1.2), (2.4, 1.17), (2.8, 1.08), (3.02, .92), (3.14, .7), (3.2, .4)], plan=[(-4.5, 1.13), (-4.4, 1.18), (-4.1, 1.2), (0, 1.2), (3.0, 1.2), (3.6, 1.13), (4.05, .96), (4.3, .74), (4.44, .5)],
   bands=[(1.32, 2.36, -4.2, 3.0, 1.48)], doors=[(1.55, 2.85), (-2.9, -1.6)], screens=[(.86, 1.26, 2.44)], blind=(.62, 2.56, 2.80), text='2  JÁSZAI MARI T.', back=[], belt=1.24, lamp=(.70, .84, .62), tail=(.70, .84, .84), plate=None, line=[1.24, 2.46]),
 'mid': dict(coach=1, rail=1, W=2.4, R=.36, ax=(), crown=.03, bowF=0., bowR=0., side=[(-4.4, .30), (-4.44, .4), (-4.45, 1.2), (-4.45, 2.6), (-4.42, 2.95), (-4.2, 3.12), (-3, 3.18), (3, 3.18), (4.2, 3.12), (4.42, 2.95), (4.45, 2.6), (4.45, 1.2), (4.44, .4), (4.4, .30), (2, .22), (-2, .22)],
   hw=[(.2, 1.12), (.4, 1.18), (.9, 1.2), (1.6, 1.2), (2.4, 1.17), (2.8, 1.08), (3.02, .92), (3.14, .7), (3.2, .4)], plan=[(-4.5, 1.13), (-4.4, 1.18), (-4.1, 1.2), (0, 1.2), (4.1, 1.2), (4.4, 1.18), (4.5, 1.13)],
   bands=[(1.32, 2.36, -4.2, 4.2, 1.48)], doors=[(1.6, 2.9), (-2.9, -1.6)], screens=[], blind=None, back=[], belt=1.24, lamp=None, tail=None, plate=None, line=[1.24, 2.46]),
}
def coach(B, x, y, z, n, name):
    c = B.c; a = np.abs(z); sh = x.shape; C = np.ones(sh + (3,)) * .8; pa = np.ones(sh); ro = np.full(sh, .2); me = np.zeros(sh); hd = np.zeros(sh); tl = np.zeros(sh); H = np.zeros(sh); nx, ny, nz = np.moveaxis(n, -1, 0); wide = np.minimum(np.interp(y, B.hy, B.hv), np.interp(x, B.px, B.pv)); fl = a > wide - .09; N_ = (x > B.x1 - 1.5) & ~fl; T_ = (x < B.x0 + 1.0) & ~fl; on = lambda d, m: np.where(m, d, 1.)
    def put(m, col, r, metal=0., head=0., tail=0.):
        C[m] = col; pa[m] = 0; ro[m] = r; me[m] = metal; hd[m] = head; tl[m] = tail
    blk = (.012, .012, .013)
    def gap(d, w=.006): m = d < w; put(m, (.004, .004, .004), .8); H[:] = np.minimum(H, -.005 * (1 - ss(w * .5, w * 2, d)))
    def glass(d, lo, hi, seal=.035, fr=0.):
        put(d < 0, blk, .5); g = d < -seal; H[:] -= .004 * (1 - ss(-seal, -seal + .01, d)) * (d < seal); put(g, (.012, .014, .015), .04); t = np.clip((y - lo) / (hi - lo), 0, 1); hd[g] = (.035 + .06 * t[g]) * (1 - fr); u = x if not fr else z; s = np.abs(((u + 7) % .81) - .405) < .21; m = g & (y < lo + .30 * (hi - lo) + .03 * np.cos(((u + 7) % .81 - .405) * 9)) & s; C[m] = (.035, .03, .032); hd[m] = .012; return g
    put(y < (.44 if not c.get('rail') else .34), (.02, .02, .021), .7)
    for l in c['line']: gap(on(np.abs(y - l) / np.sqrt(np.maximum(1 - ny ** 2, .03)), (x > B.x0 + .05)), .005)
    for y0, y1, x0, x1, st in c['bands']:
        d = box(x, y, (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2, .10); k = np.abs(((x - x0) % st) - st / 2) - st / 2 + .055; glass(on(np.maximum(d, k), fl), y0, y1, .03); m = on(np.maximum(d, np.abs(y - y1 + .26)), fl) < .010; put(m, blk, .5)
    for x0, x1 in c['doors']:
        yt = c['bands'][0][1] + .06; d = on(box(x, y, (x0 + x1) / 2, (.40 + yt) / 2, (x1 - x0) / 2, (yt - .40) / 2, .06), fl); put(d < .02, (.03, .03, .032), .5); n_ = 2; w = (x1 - x0) / n_
        for i in range(n_): glass(on(box(x, y, x0 + w * (i + .5), (.52 + yt) / 2, w / 2 - .05, (yt - .52) / 2 - .05, .05), fl), .5, yt, .02); m = on(box(x, y, x0 + w * (i + .5) + (.18 if i == 0 else -.18), 1.25, .013, .42, .01), fl) < 0; put(m, (.62, .5, .06), .25)
        gap(np.abs(d - .02), .006); gap(on(np.abs(x - (x0 + x1) / 2), fl & (d < 0)), .008)
    for hw_, y0, y1 in c['screens']:
        d = on(box(z, y, 0, (y0 + y1) / 2, hw_, (y1 - y0) / 2, .14), N_); g = glass(d, y0, y1, .04, .75); m = on(np.minimum(sdline([(-.85 * hw_, y0 + .05), (-.1, y0 + .12)], z, y), sdline([(.05, y0 + .05), (.8 * hw_, y0 + .12)], z, y)), N_) < .012
        if y0 < 2: put(m, blk, .5); H[m] += .01
    for hw_, y0, y1 in c['back']: glass(on(box(z, y, 0, (y0 + y1) / 2, hw_, (y1 - y0) / 2, .1), T_), y0, y1, .035, .5)
    if c['blind']:
        hw_, y0, y1 = c['blind']; d = on(box(z, y, 0, (y0 + y1) / 2, hw_, (y1 - y0) / 2, .04), N_); put(d < 0, (.008, .008, .008), .08); wm = word(c['text'], 640, 110, 84); W2 = hw_ * .94; h2 = W2 * 110 / 640; u = (-z / W2 * .5 + .5) * 640; v = (.5 - (y - (y0 + y1) / 2) / (2 * h2)) * 110; ok = N_ & (d < -.01) & (u > 0) & (u < 639) & (v > 0) & (v < 109); t = np.zeros(sh); t[ok] = wm[v[ok].astype(int), u[ok].astype(int)]; C[ok] = np.array([.95, .62, .12]) * t[ok][:, None] + .008; hd[ok] = t[ok] * .30
    if c['lamp']:
        y0, y1, zc = c['lamp']; d = on(box(a, y, zc, (y0 + y1) / 2, .17, (y1 - y0) / 2, .05), N_); put(d < .012, blk, .4); m = d < -.006; put(m, (.5, .52, .54), .08, 1); hd[m] = .55; q = np.hypot((a - zc - .06), y - (y0 + y1) / 2) < .055; hd[m & q] = 1; k = on(box(a, y, zc + .235, (y0 + y1) / 2, .035, (y1 - y0) / 2, .02), N_) < 0; put(k, (.6, .25, .03), .15)
    if c['tail']: y0, y1, zc = c['tail']; d = on(box(a, y, zc, (y0 + y1) / 2, .075, (y1 - y0) / 2, .03), T_); put(d < .012, blk, .4); m = d < 0; put(m, (.24, .008, .008), .08, 0, 0, 1); m = m & (np.abs(y - (y0 + y1) / 2) < (y1 - y0) * .14); put(m, (.55, .24, .04), .1)
    if name == 'bus' or name == 'decker': d = on(box(z, y, 0, .95 if name == 'bus' else 1.35, .72, .28 if name == 'bus' else .5, .05), T_); gap(np.abs(d)); m = (d < -.05) & (np.abs(y % .06 - .03) < .011); put(m, blk, .6); H[:] -= .006 * m
    if c['plate']:
        for end, py, s_ in ((N_, c['plate'][0], -1), (T_, c['plate'][1], 1)): pl = on(box(z, y, 0, py, .26, .056, .012), end); put(pl < 0, blk, .4); m = pl < -.005; put(m, (.82, .82, .80), .35); wm = word(c['num']); u = (s_ * z / .22 * .5 + .5) * 512; v = (.5 - (y - py) / (.22 * .36)) * 96; ok = m & (u > 0) & (u < 511) & (v > 0) & (v < 95); t = np.zeros(sh); t[ok] = wm[v[ok].astype(int), u[ok].astype(int)]; C[ok] = C[ok] * (1 - t[ok])[:, None] + .02 * t[ok][:, None]
    if c.get('rail'): m = ((x < B.x0 + .10) | ((x > B.x1 - .10) & (name == 'mid'))) & (y > .5) & (a < 1.12); put(m, (.02, .02, .021), .8)
    rf = (ny > .9) & (y > B.y1 - .3); put(rf & (a < .72) & (np.abs(x) < B.x1 - .9), (.33, .34, .35), .5); gap(on(np.abs(((x + 20) % 1.9) - .95), rf & (a < .72) & (np.abs(x) < B.x1 - .9)), .006)
    for q in c['ax']: r = np.hypot(x - q, y - c['R']); put((r < c['R'] + .07) & (a < wide - .05), (.006, .006, .006), .95); put(r < c['R'] + .05, (.006, .006, .006), .95)
    return C, pa, ro, me, hd, tl, H

class Body:
    def __init__(s, c):
        s.c = c; P = spline(c['side']); s.x0, s.x1 = P[:, 0].min(), P[:, 0].max(); s.y1 = P[:, 1].max(); s.H = .006; X = np.arange(s.x0 - .3, s.x1 + .3, s.H); Y = np.arange(-.1, s.y1 + .35, s.H); s.ox, s.oy = X[0], Y[0]; s.T = sdpoly(P, *np.meshgrid(X, Y)); h = np.array(sorted(c['hw'])); p = np.array(sorted(c['plan'])); s.hy = np.linspace(h[0, 0], h[-1, 0], 400); q = spline(h, 20, False); s.hv = np.interp(s.hy, q[:, 0], q[:, 1]); s.px = np.linspace(p[0, 0], p[-1, 0], 800); q = spline(p, 20, False); s.pv = np.interp(s.px, q[:, 0], q[:, 1])
    def S(s, x, y):
        T = s.T; a = np.clip((x - s.ox) / s.H, 0, T.shape[1] - 1.001); b = np.clip((y - s.oy) / s.H, 0, T.shape[0] - 1.001); i, j = a.astype(int), b.astype(int); a, b = a - i, b - j; return (T[j, i] * (1 - a) + T[j, i + 1] * a) * (1 - b) + (T[j + 1, i] * (1 - a) + T[j + 1, i + 1] * a) * b
    def d(s, x, y, z):
        c = s.c; a = np.sqrt(z * z + 1e-6); k = (a / (c['W'] / 2)) ** 2; f = ss(-.5, .5, x); ends = np.minimum(1, np.abs(x) / 1.0); d1 = s.S(x + (f * c['bowF'] - (1 - f) * c['bowR']) * k * ends, y + c['crown'] * k * ss(.55, .95, y / s.y1 * 1.4)); R = c['R']; fl = 0
        for q in c['ax']: r = np.hypot(x - q, y - R); fl = fl + .016 * np.exp(-((r - R - .075) / .045) ** 2) * (y > R * .4)
        d2 = (a - np.interp(y, s.hy, s.hv) - fl) * .96; d3 = (a - np.interp(x, s.px, s.pv)) * .82; o = smax(d1, smax(d2, d3, .09), .075)
        for q in c['ax']: o = smax(o, -np.maximum(np.hypot(x - q, y - R) - R - .045, c['W'] / 2 - .30 - a), .016)
        return o
    def n(s, p, e=.004):
        x, y, z = p.T; g = np.stack([s.d(x + e, y, z) - s.d(x - e, y, z), s.d(x, y + e, z) - s.d(x, y - e, z), s.d(x, y, z + e) - s.d(x, y, z - e)], 1) / (2 * e); return g
    def snap(s, p, it=5):
        for _ in range(it): g = s.n(p); p = p - g * (s.d(*p.T) / np.maximum((g * g).sum(1), .2))[:, None]
        return p
def nets(B, h):
    """naive surface nets on a grid, all quads"""
    c = B.c; X = np.arange(B.x0 - 2 * h, B.x1 + 3 * h, h); Y = np.arange(.1, B.y1 + 3 * h, h); Z = np.arange(-np.ceil((c['W'] / 2 + .05) / h) - 1, np.ceil((c['W'] / 2 + .05) / h) + 2) * h + h / 2; D = B.d(*np.meshgrid(X, Y, Z, indexing='ij')); S = D < 0; I = np.zeros(tuple(k - 1 for k in S.shape)); P = np.zeros(I.shape + (3,)); cs = [(i, j, k) for i in (0, 1) for j in (0, 1) for k in (0, 1)]; at = lambda A, q: A[q[0]:A.shape[0] - 1 + q[0], q[1]:A.shape[1] - 1 + q[1], q[2]:A.shape[2] - 1 + q[2]]
    for a in cs:
        for ax in range(3):
            if a[ax]: continue
            b = list(a); b[ax] = 1; da, db = at(D, a), at(D, b); m = (da < 0) != (db < 0); t = np.where(m, da / np.where(da == db, 1, da - db), 0); I += m
            for k in range(3): P[..., k] += np.where(m, a[k] + (t if k == ax else 0), 0)
    on = I > 0; ids = np.full(I.shape, -1); ids[on] = np.arange(on.sum()); g = np.stack(np.nonzero(on), 1); V = (g + P[on] / I[on][:, None]) * h + np.array([X[0], Y[0], Z[0]]); F = []
    for ax in range(3):
        u, v = (ax + 1) % 3, (ax + 2) % 3; sl = [slice(None)] * 3; sl[ax] = slice(0, -1); a = S[tuple(sl)]; sl[ax] = slice(1, None); b = S[tuple(sl)]; q = np.stack(np.nonzero(a != b), 1); q = q[(q[:, u] > 0) & (q[:, v] > 0) & (q[:, u] < S.shape[u] - 1) & (q[:, v] < S.shape[v] - 1)]; w = a[tuple(q.T)]; e = lambda du, dv: (lambda r: ids[tuple(r.T)])(q - np.eye(3, dtype=int)[u] * du - np.eye(3, dtype=int)[v] * dv); f = np.stack([e(1, 1), e(0, 1), e(0, 0), e(1, 0)], 1); f[~w] = f[~w][:, ::-1]; F.append(f)
    return V, np.concatenate(F)
def decimate(V, F, target):
    bpy.ops.wm.read_factory_settings(use_empty=True); m = bpy.data.meshes.new('b'); m.from_pydata(V.tolist(), [], F.tolist()); o = bpy.data.objects.new('b', m); bpy.context.scene.collection.objects.link(o); d = o.modifiers.new('d', 'DECIMATE'); d.ratio = target / (len(F) * 2); d.use_symmetry = True; d.symmetry_axis = 'Z'; d.use_collapse_triangulate = True; e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); e.calc_loop_triangles(); v = np.empty(len(e.vertices) * 3); e.vertices.foreach_get('co', v); t = np.empty(len(e.loop_triangles) * 3, np.int32); e.loop_triangles.foreach_get('vertices', t); return v.reshape(-1, 3), t.reshape(-1, 3)

# ---- the four views and where they lie on the picture (1024 x 1024)
def views(B, px=1024):
    c = B.c; L = B.x1 - B.x0 + .06; k = (px - 8) / L; w = c['W'] + .1; h = B.y1 + .02 - .1; k = min(k, (px - 34) / (2 * h + w / 2 + .02), (px - 16 - 60) / (2 * w)); Sx = B.x0 - .03; H = int(math.ceil(h * k)); v = {}
    v['side'] = (4, 4, int(L * k), H); v['front'] = (4, H + 10, int(w * k), H); v['rear'] = (4 + int(w * k) + 6, H + 10, int(w * k), H); v['top'] = (4, 2 * H + 16, int(L * k), int(w / 2 * k) + 8); return v, k, Sx
def uv_of(view, p, v, k, Sx, B, px=1024):
    x, y, z = p.T; ox, oy, w, h = v[view]; top = .1 + (B.y1 + .02 - .1); hw = B.c['W'] / 2 + .05
    if view == 'side': a, b = (x - Sx) * k, (top - y) * k
    elif view == 'top': a, b = (x - Sx) * k, np.abs(z) * k + 8
    elif view == 'front': a, b = (z + hw) * k, (top - y) * k
    else: a, b = (hw - z) * k, (top - y) * k
    return np.stack([(ox + a) / px, 1 - (oy + b) / px], 1)

FONT = next((f for f in ('/usr/share/fonts/truetype/dejavu/DejaVuSansCondensed-Bold.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf') if os.path.exists(f)), None)
def word(t, w=512, h=96, s=88):
    i = Image.new('L', (w, h), 0); d = ImageDraw.Draw(i)
    while True:
        f = ImageFont.truetype(FONT, s) if FONT else ImageFont.load_default(s); b = d.textbbox((0, 0), t, font=f)
        if b[2] - b[0] < w * .97 or s < 12: break
        s -= 3
    d.text(((w - b[2] + b[0]) / 2 - b[0], (h - b[3] + b[1]) / 2 - b[1]), t, 255, font=f); return np.asarray(i) / 255
def paint(B, x, y, z, n, name):
    """what is on the skin at these points: colour, paint, roughness, metal, head lamp, tail lamp, relief in metres. Everything depends on the place in space only, so the four pictures agree where they meet"""
    if B.c.get('coach'): return coach(B, x, y, z, n, name)
    c = B.c; a = np.abs(z); sh = x.shape; C = np.ones(sh + (3,)) * .8; paint_ = np.ones(sh); ro = np.full(sh, .16); me = np.zeros(sh); hd = np.zeros(sh); tl = np.zeros(sh); H = np.zeros(sh); f = c['W'] / 1.79; nx, ny, nz = np.moveaxis(n, -1, 0)
    def put(m, col, r, metal=0., head=0., tail=0.):
        C[m] = col; paint_[m] = 0; ro[m] = r; me[m] = metal; hd[m] = head; tl[m] = tail
    blk = (.012, .012, .013); gl = (.010, .012, .013); chrome = lambda m: put(m, (.75, .75, .76), .12, 1); on = lambda d, m: np.where(m, d, 1.)
    level = lambda d, k: np.abs(d) / np.sqrt(np.maximum(1 - (nx, ny, nz)[k] ** 2, .03))  # distance along the skin to where one coordinate has a value
    def gap(d, w=.0042): m = d < w; put(m, (.004, .004, .004), .8); H[:] = np.minimum(H, -.004 * (1 - ss(w * .5, w * 2.2, d)))
    def glass(d, seal=.018): put(d < 0, blk, .45); H[:] -= .0025 * (1 - ss(-seal, -seal + .006, d)) * (d < seal); g = d < -seal; put(g, gl, .035); return g
    put(y < .235 + .05 * c['R'], (.018, .018, .019), .75)
    # ---- flanks: where the skin is close to the widest line
    (zb, yb), (zt, yt) = c['shield']; zf = np.interp(y, [yb, yt], [zb, zt]) + .018; rw = c['rearwin'] or [(.86, 1.28), (.80, 2.06)]; zr = np.interp(y, [rw[0][1], rw[1][1]], [rw[0][0], rw[1][0]]) + .03; wide = np.minimum(np.interp(y, B.hy, B.hv), np.interp(x, B.px, B.pv)); up = y > c['belt'] - .02
    fl = np.where(up, a > np.where(x > 0, np.minimum(zf, wide - .02), np.minimum(zr, wide - .02)), a > wide - .11); P = spline(c['dlo'], 8) if name == 'mini' else np.array(c['dlo']); d0 = sdpoly(P, x, y) - (0 if name == 'mini' else .012); d = d0
    for q, w in c['pillars']: d = np.maximum(d, w - np.abs(x - q - (0 if name == 'mini' else (y - c['belt']) * -.02)))
    d = on(d, fl); g = glass(d); seat = np.minimum(*(box(x, y, q, c['belt'] + .10, .085, .10, .05) for q in ((.05, -.85) if name != 'mini' else (-.12, -.7)))) if name != 'van' else box(x, y, .82, c['belt'] + .18, .10, .16, .05); put(g & (seat < 0), (.035, .034, .033), .035); put(g & (y < c['belt'] + .035), (.02, .02, .02), .035)
    if c.get('chrome'): chrome(np.abs(on(d0, fl)) < .007)
    for l in c['doors']: gap(on(sdline(l, x, y) + np.where((d < 0) & (d0 < -.02), .05, 0), fl))
    for hx, hy in c['handles']:
        e = on(box(x, y, hx, hy, .085, .014, .013), fl); r = on(box(x, y, hx, hy - .004, .062, .026, .024), fl); m = r < 0; ro[m] = .3; paint_[m] = .55; H[:] -= .006 * (1 - ss(-.012, .002, r)); H[:] += .014 * (1 - ss(-.006, .002, e)); m = e < 0; paint_[m] = 1; ro[m] = .16
        if c.get('chrome'): chrome(m)
    if name != 'mini': gap(on(np.abs(box(x, y, c['ax'][1] + (-.10 if name != 'van' else 1.9), c['belt'] - .14, .075, .075, .02)), fl), .0028); cr = c['belt'] - .175 + .03 * x / 2; H[:] += .005 * np.exp(-((y - cr) / .02) ** 2) * (np.abs(x) < 1.95) * fl
    if name in ('hatch', 'van', 'sedan'): put(fl & (y < (.305 if name != 'van' else .44)) & (np.abs(x - sum(c['ax']) / 2) < (c['ax'][0] - c['ax'][1]) / 2 - c['R'] - .05), (.02, .02, .021), .7)
    if name == 'van': m = fl & (np.abs(y - .70) < .055) & ((np.abs(x - .1) < 1.05) | ((x > -2.45) & (x < -2.05))); put(m, (.022, .022, .023), .65); H[:] += .012 * m
    if name == 'mini': chrome(fl & (np.abs(y - .40) < .009))
    put(fl & (box(x, y, c['ax'][0] - .38 if name != 'van' else 1.9, c['belt'] - .22, .035, .012, .01) < 0), (.55, .20, .02), .2)
    # ---- bonnet, windscreen
    F, R = x > .2, x < -.2; hz, hy = c['hood']; front = x > c['cowl'] - .05
    gap(on(level(x + .10 * (a / .8) ** 2 - c['cowl'] - .03, 0), F & (a < hz) & ~fl)); gap(on(level(a - hz + .03 * (x - c['cowl']), 2), front & (y > hy))); gap(on(level(y - hy + .02 * (a / hz) ** 2, 1), front & (a < hz) & (x > c['ax'][0])))
    W_ = [(-zb, yb), (zb, yb), (zb - (zb - zt) * .5 + .012, (yb + yt) / 2), (zt, yt), (-zt, yt), (-zb + (zb - zt) * .5 - .012, (yb + yt) / 2)]; d = on(sdpoly(W_, z, y + c['crown'] * (a / (c['W'] / 2)) ** 2 * .9), F & ~fl); g = glass(d, .022)
    if c.get('chrome'): chrome(np.abs(d) < .006)
    put(g & (y < yb + .07 + .02 * np.cos(z * 5)), (.022, .022, .022), .04); put(g & (np.abs(np.hypot(z - .36 * f, (y - yb - .05) * 1.2) - .15) < .012), (.03, .03, .03), .04)
    for q in (-.30, .30): put(g & (box(z, y, q * f, yb + (yt - yb) * .62, .10, .075, .04) < 0), (.036, .035, .034), .04)
    for s0 in ((-.05, .52), (-.62, -.05)): wd = on(sdline([(s0[0] * f, yb + .012), ((s0[1] - .02) * f, yb + .05)], z, y), F & ~fl); put(wd < .008, (.008, .008, .008), .5); H[:] += .01 * (1 - ss(.004, .012, wd))
    # ---- nose
    N_ = x > c['ax'][0] + .1
    if c['grille']:
        gz, g0, g1 = c['grille']; cab = name == 'cab'; d = on(box(z, y, 0, (g0 + g1) / 2, gz, (g1 - g0) / 2, .03 if not cab else .05), N_); put(d < 0, (.014, .014, .015), .45); H[:] -= .008 * (1 - ss(-.012, .0, d)); m = (d < -.012) & (np.abs((z if cab else y) % .026 - .013) < .0045); put(m, (.55, .55, .56) if cab else (.10, .10, .105), .2 if cab else .3, 1 if cab else 0); H[:] += .006 * m; chrome(np.abs(d) < (.012 if cab else .005)); q = on(np.hypot(z, (y - (g0 + g1) / 2)), N_); chrome(q < .048); put(q < .037, (.03, .04, .07), .15); chrome(np.abs(q - .02) < .005)
    if c['intake']:
        gz, g0, g1 = c['intake']; d = on(sdpoly([(-gz, g1), (-gz * .92, g0), (gz * .92, g0), (gz, g1)], z, y) - .015, N_); put(d < 0, (.010, .010, .011), .6); H[:] -= .01 * (1 - ss(-.014, .0, d)); m = (d < -.014) & ((np.abs(y % .03 - .015) < .004) | (np.abs(z % .04 - .02) < .003)); put(m, (.03, .03, .032), .5); H[:] += .006 * m; q = on(np.hypot(a - gz - .10, y - (g0 + g1) / 2), N_); put(q < .043, (.02, .02, .02), .5); put(q < .032, (.5, .52, .54), .08, 1); H[:] -= .006 * (1 - ss(.034, .044, q))
    if name != 'mini': gap(on(level(y - (c['R'] * 1.95 if name != 'cab' else .60) + .02 * a, 1), N_ & (a > .58) & (y > .3)), .003)
    if name == 'mini': chrome(N_ & (np.abs(y - .47) < .012) & (a < .30)); put(N_ & (np.hypot(z, y - .56) < .045), (.6, .05, .05), .15); chrome(N_ & (np.abs(y - .345) < .035) & (a < .56))
    if c['lamp'] in ('round', 'cab'):
        cz, cy, r = (.44, .60, .088) if c['lamp'] == 'round' else (.60, .80, .105); q = on(np.hypot(a - cz, y - cy), N_); chrome(q < r + .016); H[:] += .012 * (1 - ss(r, r + .02, q)); g = q < r; put(g, (.42, .43, .44), .06, 0, 1); C[g & (np.abs(np.sin(a * 190)) < .25)] = .26; hd[g] = np.clip(1.25 - q[g] / r, .15, 1); q = on(np.hypot(a - cz + (0 if name == 'mini' else -.16), y - cy + (.15 if name == 'mini' else 0)), N_); put(q < .034, (.62, .26, .03), .15)
    else:
        y0, y1, z0, xl = c['lamp']; t = np.clip((a - z0) / .36, 0, 1); lo, hi = y0 + .035 * t, y1 + .045 * t; e = on(np.maximum(np.maximum(lo - y, y - hi), np.maximum(z0 + (hi - y) * .5 - a, xl + .05 - x + (y - lo) * .5)), F); put(e < .004, (.004, .004, .004), .7); m = e < -.003; put(m, (.055, .058, .06), .05); H[:] += .004 * (1 - ss(-.004, .004, e))
        for cz, r in ((z0 + .13, .048), (z0 + .255, .042)): q = np.hypot(a - cz, y - (lo + hi) / 2); k = m & (q < r); put(k, (.62, .64, .66), .08, 1); hd[k] = 1; k = m & (q < r * .55); put(k, (.12, .13, .14), .04); hd[k] = 1; chrome(m & (np.abs(q - r) < .004))
        k = m & (np.abs(y - lo - .012) < .006); put(k, (.85, .87, .9), .1); hd[k] = .8
    # ---- tail
    T_ = x < c['ax'][1] - .1; y0, y1, z0, xl = c['tail']; e = on(np.maximum(np.maximum(y0 - y, y - y1), np.maximum(z0 - a + (y1 - y) * .15, x - xl - (y - y0) * .15)), R); put(e < .004, (.004, .004, .004), .6); m = e < -.004; put(m, (.24, .008, .008), .07, 0, 0, 1); H[:] += .004 * (1 - ss(-.004, .004, e)); w = m & (np.abs(y - (y0 + (y1 - y0) * .30)) < (y1 - y0) * .13) & (a > z0 + .04); put(w, (.45, .43, .42), .07); C[m & ~w & (np.abs(np.sin((y - y0) * 170)) < .3)] = (.12, .004, .004)
    if c['rearwin']:
        (zb, yb), (zt, yt) = c['rearwin']; d = on(sdpoly([(-zb, yb), (zb, yb), (zt, yt), (-zt, yt)], z, y) - .02, R & ~fl); g = glass(d, .02); C[g & (np.abs(y % .032 - .016) < .0012)] = .05
        if c.get('chrome'): chrome(np.abs(d) < .006)
        if not c.get('boot') and name != 'mini': gap(on(np.abs(sdpoly([(-zb - .06, yb + .1), (-zb - .10, .82), (-.60, .60), (.60, .60), (zb + .10, .82), (zb + .06, yb + .1), (zt + .05, yt + .03), (-zt - .05, yt + .03)], z, y)), T_ & (y < yb + .02)))
        if name == 'hatch': wd = on(sdline([(.0, yb + .012), (.34, yb + .05)], z, y), R & ~fl); put(wd < .008, (.008, .008, .008), .5); H[:] += .01 * (1 - ss(.004, .012, wd))
    if c.get('boot'): b0 = c['boot'][0]; gap(on(level(x - b0 - .08 * (1 - (a / .8) ** 2), 0), (x < b0 + .1) & (a < .74) & (y > .9))); gap(on(level(a - .74, 2), (x < b0) & (y > .62))); gap(on(level(y - .60, 1), T_ & (a < .74)))
    if c.get('rear2'):
        gap(on(level(z, 2), T_ & (y > .55) & (y < 2.2))); gap(on(np.abs(box(z, y, 0, 1.35, .80, .82, .05)), T_ & (a < .84)))
        for q in (-.42, .42): glass(on(box(z, y, q, 1.72, .30, .27, .05), T_), .02)
        put(T_ & (box(z, y, .09, 1.14, .07, .02, .01) < 0), (.02, .02, .02), .5)
    if name in ('hatch', 'sedan', 'van'): put(T_ & (np.abs(y - .345) < .05) & (a < wide - .04), (.02, .02, .021), .65)
    if name == 'mini': chrome(T_ & (np.abs(y - .36) < .035) & (a < .56)); put(T_ & (np.abs(y % .035 - .017) < .007) & (y > .72) & (y < .88) & (a < .30), (.01, .01, .01), .6)
    if name in ('hatch', 'sedan'): chrome(T_ & (np.hypot(z, y - (c['belt'] - .10)) < .04))
    # ---- number plates; read from left to right on both ends
    for end, py, s in ((N_, c['plate'][0], -1), (T_, c['plate'][1], 1)):
        pw, ph = (.26, .056) if name != 'mini' else (.2, .045); pl = on(box(z, y, 0, py, pw, ph, .012), end); put(pl < 0, (.02, .02, .02), .4); m = pl < -.005; put(m, (.82, .82, .80), .35); wm = word({'hatch': 'GRD-926', 'sedan': 'FCI-011', 'van': 'LAB-433', 'mini': 'NA 1926', 'cab': 'GR66 LDN'}[name]); W2 = .19 if name != 'mini' else .16; u = (s * z / W2 * .5 + .5) * wm.shape[1]; v = (.5 - (y - py) / (W2 * .36)) * wm.shape[0]; ok = m & (u > 0) & (u < wm.shape[1] - 1) & (v > 0) & (v < wm.shape[0] - 1); t = np.zeros(sh); t[ok] = wm[v[ok].astype(int), u[ok].astype(int)]; C[ok] = C[ok] * (1 - t[ok])[:, None] + .02 * t[ok][:, None]
        if name in ('hatch', 'sedan', 'van'): put(m & (s * z < -.222), (.02, .06, .38), .35)
        H[:] += .004 * (1 - ss(-.004, .002, pl))
    # ---- roof
    x0, x1 = c['roofx']; m = (y > B.y1 - .22) & ~fl & (x < x0) & (x > x1)
    if name in ('hatch', 'sedan'): gap(on(np.abs(a - .50), m), .003)
    if name == 'van':
        for q in np.arange(-.75, .8, .25): H[:] += .008 * np.where(m, 1 - ss(.03, .05, np.abs(z - q)), 0)
    # wheel housings and everything deep inside are black
    for q in c['ax']: r = np.hypot(x - q, y - c['R']); put((r < c['R'] + .052) & (a < wide - .05), (.006, .006, .006), .95); put(r < c['R'] + .036, (.006, .006, .006), .95)
    return C, paint_, ro, me, hd, tl, H

def lathe(pr, seg, at, sgn):
    V, N, I = [], [], []; pr = np.array(pr, float); t = np.gradient(pr, axis=0); nr = np.stack([t[:, 1], -t[:, 0]], 1); nr /= np.linalg.norm(nr, axis=1, keepdims=True) + 1e-9
    for j in range(seg + 1): a = j / seg * 2 * math.pi; ca, sa = math.cos(a), math.sin(a); [(V.append((at[0] + ca * r, at[1] + sa * r, at[2] + sgn * w)), N.append((ca * q[0], sa * q[0], sgn * q[1]))) for (r, w), q in zip(pr, nr)]
    m = len(pr)
    for j in range(seg):
        for i in range(m - 1): a, b, c, d = j * m + i, j * m + i + 1, (j + 1) * m + i + 1, (j + 1) * m + i; I += [(a, b, c), (a, c, d)]
    return np.array(V), np.array(N), np.array(I)
def fixwind(V, N, I): f = np.cross(V[I[:, 1]] - V[I[:, 0]], V[I[:, 2]] - V[I[:, 0]]); b = (f * N[I].mean(1)).sum(1) < 0; I = I.copy(); I[b] = I[b][:, ::-1]; return I
def wheels(c, name, far):
    """tyre, rim with spokes, hub; returns V N I and which patch of the picture each vertex shows (0 rubber, 1 rim, 2 black)"""
    R = c['R']; w = .14 if c.get('coach') else .095 if name != 'mini' else .066; out = c['W'] / 2 - .012; r = R * (.70 if name in ('hatch', 'sedan') else .62); P = []
    for q in c['ax']:
        for s in (1, -1):
            at = (q, R - .004, s * (out - w)); seg = 10 if far else 22; P.append((*lathe([(r - .01, -w), (R - .02, -w), (R, -w + .03), (R, w - .03), (R - .018, w - .004), (r + .012, w), (r - .004, w - .012)] if not far else [(R, -w), (R, w - .02), (r, w)], seg, at, s), 0)); P.append((*lathe([(r + .004, w - .006), (r - .012, w - .012), (r - .02, w - .05)] if not far else [(r, w), (.001, w - .015)], seg, at, s), 1))
            if far: continue
            P.append((*lathe([(r - .01, w - .07), (.001, w - .07)], seg, at, s), 2)); P.append((*lathe([(R * .16, w - .075), (R * .155, w - .02), (R * .12, w - .008), (.001, w - .004)], 12, at, s), 1))
            if name in ('van', 'mini', 'cab') or c.get('coach'): P.append((*lathe([(r - .012, w - .045), (r * .72, w - .03), (r * .45, w - .042), (R * .14, w - .02)], seg, at, s), 1)); continue
            k = 5 if name == 'hatch' else 7
            for i in range(k):
                for off in ((-.10, .10) if name == 'hatch' else (0,)):
                    a = i / k * 2 * math.pi + .3; r0, r1, h0, h1 = R * .12, r - .008, .020 if name == 'hatch' else .026, .016 if name == 'hatch' else .034; V, N, I = [], [], []; e = np.array([math.cos(a), math.sin(a)]); a1 = a + off * 1.7; e1 = np.array([math.cos(a1), math.sin(a1)]); t = np.array([-e[1], e[0]])
                    for (c0, hh, zz) in ((e * r0, h0, w - .014), (e1 * r1, h1, w - .02)):
                        for sg, dz, nn in ((-1, -.028, (-.9, .2)), (-1, 0, (-.45, .9)), (1, 0, (.45, .9)), (1, -.028, (.9, .2))): g = c0 + t * sg * hh; V.append((at[0] + g[0], at[1] + g[1], at[2] + s * (zz + dz))); N.append((t[0] * nn[0], t[1] * nn[0], s * nn[1]))
                    for j in range(3): I += [(j, j + 1, j + 5), (j, j + 5, j + 4)]
                    P.append((np.array(V), np.array(N), np.array(I), 1))
    return P
def blob(at, hx, hy, hz, far, sgn):
    """rounded box for mirrors"""
    m = 4 if far else 8; V, N, I = [], [], []
    for j in range(m + 1):
        for i in range(m * 2 + 1): a, b = i / (m * 2) * 2 * math.pi, (j / m - .5) * math.pi; p = np.array([math.cos(b) * math.cos(a), math.sin(b), math.cos(b) * math.sin(a)]); q = np.sign(p) * np.abs(p) ** .55; V.append((at[0] + q[0] * hx, at[1] + q[1] * hy, at[2] + q[2] * hz)); n = p / np.array([hx, hy, hz]); N.append(n / np.linalg.norm(n))
    for j in range(m):
        for i in range(m * 2): a = j * (m * 2 + 1) + i; b = a + m * 2 + 1; I += [(a, a + 1, b + 1), (a, b + 1, b)]
    return np.array(V), np.array(N), np.array(I)

def build(name):
    c = CARS[name]; B = Body(c); PX = 1024; v, k, Sx = views(B, PX); V, F = nets(B, .06 if c.get('coach') else .03); LOD = []; PATCH = [(PX - 14, PX - 14), (PX - 34, PX - 14), (PX - 54, PX - 14), (PX - 14, PX - 40), (PX - 40, PX - 40)]  # rubber rim black paint sign
    for far, target in ((False, 4600), (True, 900)):
        q, t = decimate(V, F, target); q = B.snap(q, 4); g = B.n(q); nn = g / np.linalg.norm(g, axis=1, keepdims=True); fn = np.cross(q[t[:, 1]] - q[t[:, 0]], q[t[:, 2]] - q[t[:, 0]]); ar = np.linalg.norm(fn, axis=1); keep = ar > 1e-8; t = t[keep]; fn = fn[keep] / ar[keep][:, None]; fl = (fn * nn[t].mean(1)).sum(1) < 0; t[fl] = t[fl][:, ::-1]; fn[fl] *= -1; ce = q[t].mean(1); low = (fn[:, 1] < -.75) & (ce[:, 1] < c['R'] + .02); t, fn, ce = t[~low], fn[~low], ce[~low]
        fn2 = nn[t].mean(1); fn2 /= np.linalg.norm(fn2, axis=1, keepdims=True); az = np.abs(fn2[:, 2]); vw = np.where(az > .60, 0, np.where(fn2[:, 1] > (.52 if name != 'van' and not c.get('coach') else .8), 3, np.where(fn2[:, 0] > 0, 1, 2))); vw = np.where((vw == 3) & (ce[:, 1] < .55 * c['belt']), np.where(ce[:, 0] > 0, 1, 2), vw); P, N, U, I = [], [], [], []; base = 0
        for i, nm in enumerate(('side', 'front', 'rear', 'top')):
            f = t[vw == i]
            if not len(f): continue
            u, inv = np.unique(f, return_inverse=True); P.append(q[u]); N.append(nn[u]); U.append(uv_of(nm, q[u], v, k, Sx, B, PX)); I.append(inv.reshape(-1, 3) + base); base += len(u)
        add = lambda V_, N_, I_, p: (P.append(V_), N.append(N_), U.append(np.tile([(PATCH[p][0] + .5) / PX, 1 - (PATCH[p][1] + .5) / PX], (len(V_), 1))), I.append(fixwind(V_, N_, I_) + base))
        for V_, N_, I_, p in wheels(c, name, far): add(V_, N_, I_, p); base += len(V_)
        mx = {'hatch': (.80, 1.045), 'sedan': (.86, 1.055), 'van': (1.60, 1.46), 'mini': (.52, .955), 'cab': (.80, 1.20)}.get(name)
        for s in (1, -1) if mx else (): big = name == 'van'; hw = float(np.interp(mx[1], B.hy, B.hv)); V_, N_, I_ = blob((mx[0], mx[1], s * (hw + (.15 if name != 'mini' else .10))), .045 if not big else .06, .062 if not big else .15, (.10 if name != 'mini' else .05) if not big else .09, far, s); add(V_, N_, I_, 3 if name != 'mini' else 1); base += len(V_)
        if name == 'cab': V_, N_, I_ = blob((.30, B.y1 + .015, 0), .07, .065, .20, far, 1); add(V_, N_, I_, 4); base += len(V_)
        LOD.append([np.concatenate(z) for z in (P, N, U, I)]); print(name, 'far' if far else 'near', len(LOD[-1][3]), 'triangles', flush=True)
    # ---- pictures
    A = {q: np.zeros((PX * 2, PX * 2, 3), np.float32) for q in 'cdm'}; A['c'][:] = 0; A['d'][:] = (.5, .5, .08); A['m'][:] = (1, 0, 0)
    for nm, (ox, oy, w, h) in v.items():
        X, Y = np.meshgrid((np.arange(w) + .5) / k, (np.arange(h) + .5) / k); top = .1 + (B.y1 + .02 - .1); hw = c['W'] / 2 + .05; o, dr = {'side': ((X + Sx, top - Y, np.full_like(X, hw + .05)), (0, 0, -1)), 'top': ((X + Sx, np.full_like(X, B.y1 + .1), np.abs(Y - 8 / k)), (0, -1, 0)), 'front': ((np.full_like(X, B.x1 + .1), top - Y, X - hw), (-1, 0, 0)), 'rear': ((np.full_like(X, B.x0 - .1), top - Y, hw - X), (1, 0, 0))}[nm]; dist = np.zeros_like(X); hit = np.zeros(X.shape, bool); lim = {'side': c['W'] / 2, 'top': 1.6, 'front': B.x1, 'rear': -B.x0}[nm]
        for _ in range(70): p = [o[i] + dr[i] * dist for i in range(3)]; d = B.d(*p); hit |= d < .0015; dist = np.where(hit | (dist > lim), dist, dist + np.clip(d * .75, .001, .2))
        # fill what the rays missed with the nearest depth, then refine to twice the size
        ok = hit.copy(); q = np.where(ok, dist, 0)
        for _ in range(28):
            if ok.all(): break
            s_, n_ = np.zeros_like(q), np.zeros_like(q)
            for ax in (0, 1):
                for r in (1, -1): m = np.roll(ok, r, ax); s_ += np.roll(q, r, ax) * m; n_ += m
            new = ~ok & (n_ > 0); q[new] = s_[new] / n_[new]; ok |= new
        q = np.where(ok, q, lim); big = np.asarray(Image.fromarray(q.astype(np.float32)).resize((w * 2, h * 2), Image.BILINEAR), float); X, Y = np.meshgrid((np.arange(w * 2) + .5) / k / 2, (np.arange(h * 2) + .5) / k / 2); o = {'side': (X + Sx, top - Y, hw + .05 - big), 'top': (X + Sx, B.y1 + .1 - big, np.abs(Y - 8 / k)), 'front': (B.x1 + .1 - big, top - Y, X - hw), 'rear': (B.x0 - .1 + big, top - Y, hw - X)}[nm]
        du, dv = (np.stack([np.gradient(q, axis=ax) for q in o], -1) for ax in (1, 0)); nn = np.cross(du, dv); nn /= np.linalg.norm(nn, axis=-1, keepdims=True) + 1e-12; C, pa, ro, me, hd, tl, H = paint(B, *o, nn, name); C = C * (1 - pa)[..., None]; gy, gx = np.gradient(H, 1 / k / 2); s = slice(oy * 2, oy * 2 + h * 2), slice(ox * 2, ox * 2 + w * 2); A['c'][s] = C; A['d'][s] = np.dstack([.5 - np.clip(gx, -1, 1) * .5, .5 + np.clip(gy, -1, 1) * .5, np.where(me > .5, .5 + ro * .5, ro * .5)]); A['m'][s] = np.dstack([pa, hd, tl])
    for (px, py), col, r, m in zip(PATCH, ((.012, .012, .012), (.50, .51, .53), (.006, .006, .006), (.8, .8, .8), (1., .72, .25)), (.44, .62, .47, .08, .2), ((0, 0, 0), (0, 0, 0), (0, 0, 0), (1, 0, 0), (0, 1, 0))): s = slice((py - 9) * 2, (py + 10) * 2), slice((px - 9) * 2, (px + 10) * 2); A['c'][s] = np.array(col) * (1 - m[0]); A['d'][s] = (.5, .5, r); A['m'][s] = m
    for q, suf in (('c', ''), ('d', '_d'), ('m', '_m')): i = A[q].reshape(PX, 2, PX, 2, 3).mean((1, 3)); i = np.clip(i, 0, 1) ** (1 / 2.2) if q == 'c' else np.clip(i, 0, 1); i = Image.fromarray((i * 255 + .5).astype(np.uint8)); i.save(f'{OUT}/{name}{suf}.webp', quality={'c': 84, 'd': 86, 'm': 80}[q], method=6); i.resize((512, 512), Image.LANCZOS).save(f'{OUT}/s/{name}{suf}.webp', quality=84, method=6)
    raw = b''; Q = float(int(32000 / max(np.abs(L[0]).max() for L in LOD))); head = {'q': Q, 'lod': [], 'size': [round(float(B.x1 - B.x0), 3), round(float(B.y1), 3), c['W']], 'ax': c['ax'], 'R': c['R'], 'mid': round(float(B.x1 + B.x0) / 2, 3), 'lamp': [round(float(B.x1), 3), round((c['lamp'][0] + c['lamp'][1]) / 2, 3) if isinstance(c['lamp'], tuple) else .7] if c['lamp'] else None}
    for P, N, U, I in LOD: raw += np.round(P * Q).astype('<i2').tobytes() + np.zeros((len(P) % 2) * 3, '<i2').tobytes() + np.round(np.c_[N, np.zeros(len(N))] * 127).astype(np.int8).tobytes() + np.round(np.clip(U, 0, 1) * 65535).astype('<u2').tobytes() + I.astype('<u2').tobytes() + np.zeros((len(I) % 2) * 3, '<u2').tobytes(); head['lod'].append([len(P), len(I)])
    h = json.dumps(head).encode(); h += b' ' * (-len(h) % 4); open(f'{OUT}/{name}.bin', 'wb').write(gzip.compress(len(h).to_bytes(4, 'little') + h + raw, 9, mtime=0)); print(name, os.path.getsize(f'{OUT}/{name}.bin') // 1024, 'KB mesh', sum(os.path.getsize(f'{OUT}/{name}{s}.webp') for s in ('', '_d', '_m')) // 1024, 'KB pictures', flush=True)
for t in TYPES: build(t)
