"""Builds the animation library from the CMU motion capture database (free to use, credit CMU) plus
IK-authored football actions that nobody captured (keeper dives, slide tackle, throw-in ...).
usage: python build_mocap.py <cmu-mocap/data> <human.bin> <out dir>"""
import sys, json, gzip; from pathlib import Path; sys.path.insert(0, str(Path(__file__).parent))
from bvhlib import *; from scipy.interpolate import PchipInterpolator
D, R, OUT = Path(sys.argv[1]), Rig(sys.argv[2]), Path(sys.argv[3]); OUT.mkdir(parents=True, exist_ok=True); FPS = 30; ix = R.ix; J = R.J
def clip(n, fps=FPS): k = n.split('_')[0]; return R.retarget(load(D / f'{int(k):03d}' / f'{n}.bvh'), fps, PERF.get(k, PERF['*']))
def unyaw(L, r, yaw, o):  # remove a heading (scalar or per-frame) and an origin
    q = qaxis([0, 1, 0], -np.broadcast_to(yaw, (len(L),))); L = L.copy(); L[:, 0] = qmul(q, L[:, 0]); return L, qrot(q, r - o)
clips = {}
def untwist(L):
    """knees and elbows are hinges: hand any twist beyond a few degrees on to the foot or hand"""
    L = qnorm(L).copy()
    for s in 'LR':
        for a, b, lim in ((f'thigh{s}', f'shin{s}', 40), (f'shin{s}', f'foot{s}', 12), (f'arm{s}', f'fore{s}', 60), (f'fore{s}', f'hand{s}', 45)):
            i, j = ix[a], ix[b]; ax = J[j] - J[i]; ax = ax / np.linalg.norm(ax); q = L[:, i]; q = np.where(q[:, :1] < 0, -q, q); d = q[:, 1:] @ ax; ang = 2 * np.arctan2(d, q[:, 0]); ang = np.angle(np.exp(1j * ang)); keep = np.clip(ang, -np.radians(lim), np.radians(lim)); worst[a] = max(worst.get(a, 0), np.degrees(np.abs(ang)).max())
            rest = qaxis(ax, keep - ang); L[:, i] = qmul(q, rest); L[:, j] = qmul(qinv(rest), L[:, j])
    return L
worst = {}
from gait import closed, Stride, take as grow, slower, untip, level, turned, stanced, grounded as prints
def store(name, L, r, **meta): worst.clear(); L = untwist(L); clips[name] = dict(L=qnorm(L), r=r, **meta); print('  twist', name, {k: int(v) for k, v in worst.items()})
def resample(L, r, t):
    a = np.clip(np.floor(t).astype(int), 0, len(L) - 1); b = np.minimum(a + 1, len(L) - 1); f = (t - a)[:, None]; return slerp(L[a], L[b], f[:, :, None]), r[a] * (1 - f) + r[b] * f

def loop(name, src, n=32, mirror=False, back=False, minT=.55, maxT=1.35, seg=None, yaw_free=True, tip=None, grip=None):
    """best cycle of a steady gait -> n frames, phase 0 = left foot furthest forward, .5 = right"""
    L, r = clip(src)
    if seg: L, r = L[seg[0]:seg[1]], r[seg[0]:seg[1]]
    if tip: L, r = untip(R, L, r, *tip)
    if mirror: L, r = R.mirror(L, r)
    v = np.gradient(r, axis=0) * FPS; G, P = R.fk(L, r); rel = P - r[:, None]; h = np.unwrap(heading(L[:, 0])); hq = qaxis([0, 1, 0], -h); rl = qrot(hq[:, None], rel); vel = np.gradient(rl, axis=0) * 8
    best = (1e9, 0, 0)
    for i in range(1, len(L) - int(minT * FPS) - 1):
        for T in range(int(minT * FPS), int(maxT * FPS) + 1):
            j = i + T
            if j >= len(L) - 1: break
            if np.hypot(*(r[j] - r[i])[[0, 2]]) / (T / FPS) < .75 * np.percentile(np.hypot(v[:, 0], v[:, 2]), 75): continue
            d = np.square(rl[i] - rl[j]).sum() + np.square(vel[i] - vel[j]).sum() * .4
            w = 1 + .1 * abs(np.hypot(*(r[j] - r[i])[[0, 2]]) / (T / FPS) - np.median(np.hypot(v[:, 0], v[:, 2])))
            if d * w < best[0]: best = (d * w, i, j)
    e, i, j = best; md = np.arctan2(r[j, 0] - r[i, 0], r[j, 2] - r[i, 2]); disp = np.hypot(*(r[j] - r[i])[[0, 2]]); T = j - i
    L, r = L[i:j + 1], r[i:j + 1].copy(); yaw = np.linspace(h[i], h[i] + np.angle(np.exp(1j * (h[j] - h[i]))), T + 1) if not yaw_free else np.full(T + 1, np.angle(np.exp(1j * h[i:j]).mean()))
    t = np.linspace(0, 1, T + 1)[:, None]; r = r - t * (r[-1] - r[0]) * np.array([1, 1, 1]); r[:, [0, 2]] -= r[:-1, [0, 2]].mean(0)
    L, r = unyaw(L, r, yaw, 0 * r[0])
    # close the seam by spreading the end/start difference over the cycle
    dq = qnorm(qmul(L[0], qinv(L[-1]))); idq = np.zeros_like(dq); idq[..., 0] = 1; L = np.stack([qmul(slerp(idq, dq, np.array(k / T)), L[k]) for k in range(T + 1)])
    _, P = R.fk(L[:-1], r[:-1]); sm = lambda x: np.convolve(np.concatenate([x[-3:], x, x[:3]]), np.ones(3) / 3, 'same')[3:-3]
    m = np.array([np.sin(md - yaw.mean()), 0, np.cos(md - yaw.mean())]); fl, fr = sm((P[:, ix['footL']] - P[:, 0]) @ m), sm((P[:, ix['footR']] - P[:, 0]) @ m); a, b = int(fl.argmax()), int(fr.argmax()); half = (b - a) % T; half = half if .3 < half / T < .7 else T / 2
    ph = np.arange(n) / n; tt = np.where(ph < .5, a + ph * 2 * half, a + half + (ph - .5) * 2 * (T - half)) % T; Lo, ro = resample(L, r, tt)
    dr = float(np.angle(np.exp(1j * (md - yaw.mean())))); N = int(round(T / FPS * 120)); Lh, rh = resample(np.concatenate([Lo, Lo[:1]]), np.concatenate([ro, ro[:1]]), np.arange(N) / N * n); c = prints(R, dict(L=Lh, r=rh, dur=T / FPS, speed=disp / (T / FPS), stride=disp, src=src, err=e, dirn=dr), dirn=dr, **(grip or {})); GAIT[name] = c; Lo, ro = resample(np.concatenate([c['L'], c['L'][:1]]), np.concatenate([c['r'], c['r'][:1]]), np.arange(n) / n * N)
    store(name, Lo, ro, loop=1, dur=T / FPS, speed=disp / (T / FPS), dir=float(np.degrees(dr)), on=marks(c['on'], n)); print(f'{name:10s} {src} err {e:.3f} dur {T/FPS:.2f}s speed {disp/(T/FPS):.2f} stride {disp:.2f} dir {clips[name]["dir"]:.0f}')
def symloop(name, srcs, n=24, lo=.2, hi=.34, dirn=0.):
    """gait cycle built from the best half-cycle and its mirror image: perfectly closed even from a very short capture"""
    fps, best = 120, (1e9,)
    for src in srcs:
        L, r = clip(src, fps); v = np.gradient(r, axis=0) * fps; h = np.unwrap(heading(L[:, 0])); md = np.arctan2(v[:, 0], v[:, 2]).mean(); G, P = R.fk(L, r)
        rl = qrot(qaxis([0, 1, 0], -np.full(len(L), md))[:, None], P - r[:, None]); mi = [ix[b[:-1] + ('R' if b[-1] == 'L' else 'L')] if b[-1] in 'LR' else ix[b] for b in R.bones]; rm = rl[:, mi] * np.array([-1, 1, 1]); vel, vm = np.gradient(rl, axis=0) * 24, np.gradient(rm, axis=0) * 24
        for i in range(2, len(L) - int(lo * fps) - 2):
            for T in range(int(lo * fps), int(hi * fps)):
                j = i + T
                if j >= len(L) - 2: break
                if np.hypot(*(r[j] - r[i])[[0, 2]]) * fps / T < 6.8: continue
                d = np.square(rl[j] - rm[i]).sum() + np.square(vel[j] - vm[i]).sum() * .3
                if d < best[0]: best = (d, src, i, j, md)
    e, src, i, j, md = best; L, r = clip(src, fps); T = j - i; disp = np.hypot(*(r[j] - r[i])[[0, 2]]); sp = disp / (T / fps)
    L, r = unyaw(L[i:j + 1], r[i:j + 1].copy(), md, 0 * r[0]); r -= np.linspace(0, 1, T + 1)[:, None] * (r[-1] - r[0]) * np.array([1, 0, 1]); r[:, [0, 2]] -= r[:, [0, 2]].mean(0); r[:, 1] -= np.linspace(-.5, .5, T + 1) * (r[-1, 1] - r[0, 1])
    M, rm = R.mirror(L, r); dq = qnorm(qmul(M[0], qinv(L[-1]))); idq = np.zeros_like(dq); idq[..., 0] = 1
    dq2 = qnorm(qmul(L[0], qinv(M[-1]))); H = [qmul(slerp(idq, dq, np.array(.5 * k / T)), qmul(slerp(idq, qnorm(qmul(L[0], qinv(M[-1]))), np.array(.5 * (1 - k / T))), L[k])) for k in range(T + 1)]
    H = np.stack(H); Hm, _ = R.mirror(H, r); full = np.concatenate([H[:-1], Hm[:-1]]); fr = np.concatenate([r[:-1], rm[:-1]]); N = len(full); _, P = R.fk(full, fr); a = int((P[:, ix['footL'], 2] - P[:, 0, 2]).argmax())
    tt = (a + np.arange(n) / n * N) % N; Lo, ro = resample(np.concatenate([full, full[:1]]), np.concatenate([fr, fr[:1]]), tt); store(name, Lo, ro, loop=1, dur=N / fps, speed=sp, dir=0.); print(f'{name:10s} {src} sym err {e:.3f} dur {N/fps:.2f}s speed {sp:.2f} stride {disp*2:.2f}')

GAIT = {}
def marks(on, n):
    """which foot carries, four times per frame: left in the low bits, right in the high ones"""
    N = len(on); return [int(sum(int(on[int((f + j / 4) / n * N) % N, s]) << (j + 4 * s) for j in range(4) for s in (0, 1))) for f in range(n)]
def steady(name, c, n=None):
    dr = c.get('dirn', 0.); c = prints(R, c, fast=.42 if c['speed'] < 2.2 else .6, dirn=dr)
    n = n or max(12, int(round(c['dur'] * FPS / 2)) * 2); N = len(c['L']); tt = np.arange(n) / n * N; Lo, ro = resample(np.concatenate([c['L'], c['L'][:1]]), np.concatenate([c['r'], c['r'][:1]]), tt); store(name, Lo, ro, loop=1, dur=c['dur'], speed=c['speed'], dir=float(np.degrees(dr)), on=marks(c['on'], n)); print(f"{name:7s} {c['src']} err {c['err']:.3f} dur {c['dur']:.2f} speed {c['speed']:.2f} steps/min {120 / c['dur']:.0f}")
def best(src, t0, t1, lo, hi, vmin=0.): L, r = clip(src, 120); return closed(R, [(src, *level(R, L[int(t0 * 120):int(t1 * 120)], r[int(t0 * 120):int(t1 * 120)]))], lo, hi, vmin)
# people walk and jog in their own way: several of each, every player has his favourites
steady('walk', best('104_25', 16.2, 17.75, .42, .68)); steady('walk2', best('09_12', 0, 1.4, .42, .66)); steady('walk3', best('142_08', 3.3, 5.4, .42, .68)); steady('walk4', best('137_26', 2.7, 5.4, .42, .68))
slow_ = best('16_36', 0, 1.6, .28, .48); steady('trot', slower(R, slow_, 1.95)); steady('trot2', slower(R, slow_, 2.4)); steady('jog', slow_); steady('jog2', best('104_10', 0, 1.3, .28, .45)); steady('jog3', best('104_04', 0, 1.7, .28, .45)); steady('jog4', best('09_01', 0, 1.25, .28, .42)); steady('jog5', best('09_11', 0, 1.3, .28, .42)); steady('run', best('104_37', 0, 1.2, .28, .42))
def paces():
    """steady running from a brisk 5.3 m/s to a full sprint, grown from the best recorded stride"""
    L, r = R.retarget(load(D / '102' / '102_10.bvh'), 120, PERF['102']); st = Stride(R, closed(R, [('102_10', L[:114], r[:114])], .25, .42, 4.6)); k = 0
    for v in (4.7, 5.3, 6., 6.8, 7.6, 8.4, 9.2):
        L, r, tr, on, _ = grow(R, st, [(0, v), (2.2, v)]); P = R.fk(L, r)[1]; x = P[:, ix['footL'], 2] - P[:, 0, 2]; pk = [i for i in range(40, len(x) - 2) if x[i] == x[max(0, i - 25):i + 26].max()]; a, b = pk[0], pk[1]; n = max(12, int(round((b - a) / 120 * 30)) * 2); tt = a + np.arange(n) / n * (b - a); Lo, ro = resample(L, r, tt)
        k += 1; store(f'pace{k}', Lo, ro, loop=1, dur=(b - a) / 120, speed=v, dir=0., on=marks(on[a:b], n)); print(f'pace{k} speed {v} dur {(b-a)/120:.3f}s')
        if v == 7.6: store('sprint', Lo, ro, loop=1, dur=(b - a) / 120, speed=v, dir=0.)
paces()
loop('back', '141_31', minT=.5, maxT=1.1, seg=(25, 95), tip=(.045, 9)); loop('sideL', '102_27', minT=.4, maxT=1.0); loop('shuffL', '143_40', minT=.5, maxT=1.3, tip=(.06, 7))
# every direction at a trot, upright and in the defending stance: grown from the recorded forward, sideways and backward steps
T_, B_, S_, H_, W_ = slower(R, slow_, 2.4), GAIT['back'], GAIT['sideL'], GAIT['shuffL'], best('09_12', 0, 1.4, .42, .66)
for d in (28, 55): steady(f'trot{d}', turned(R, T_, d)); steady(f'step{d}', turned(R, W_, d))
steady('jog24', turned(R, best('104_10', 0, 1.3, .28, .45), 24))
bd, sd, hd = (float(np.degrees(q['dirn'])) for q in (B_, S_, H_))
steady('back16', turned(R, B_, 180 - bd, bd, pace=.62)); steady('back26', turned(R, B_, 180 - bd, bd))
for d in (150, 122): steady(f'back{d}', turned(R, B_, (d if bd > 0 else -d) - bd, bd, pace=.85))
for d, k in ((-78, .72), (-100, .72)): steady(f'low{-d}', turned(R, S_, d - sd, sd, pace=k))
for d in (82, 104): steady(f'trot{d}', turned(R, T_, d, hips=.72, feet=.78))
J_ = stanced(R, T_, .075, 13, .03); K_ = stanced(R, B_, .05, 8, .04); H2 = stanced(R, H_, .05, 8, .03)
for d in (0, 30, 58): steady(f'low{d}', turned(R, J_, d, hips=.7, feet=.75))
steady('low180', turned(R, K_, 180 - bd, bd, pace=.9)); steady('low180b', turned(R, K_, 180 - bd, bd, pace=.6))
for d in (152, 125): steady(f'low{d}', turned(R, K_, (d if bd > 0 else -d) - bd, bd, hips=.7, feet=.75, pace=.85))
for d, k in ((-90, 1.), (-90, .6), (-70, 1.), (-112, 1.)): steady(f"low{-d}{'b' if k < 1 else ''}", turned(R, H2, d - hd, hd, pace=k))
# ---- ways of standing, from recordings of people who just stood there
def gauss(x, sg):
    n = int(3 * sg) + 1; k = np.exp(-.5 * (np.arange(-n, n + 1) / sg) ** 2); k /= k.sum(); p = np.pad(x, [(n, n)] + [(0, 0)] * (x.ndim - 1), 'edge'); return np.stack([np.convolve(c, k, 'valid') for c in p.reshape(len(p), -1).T], 1).reshape(x.shape)
def smoothq(L, sg): return qnorm(np.stack([gauss(qcont(L[:, i][:, None])[:, 0], sg) for i in range(L.shape[1])], 1))
def pitch(q): u = qrot(q, np.array([0, 1., 0])[None]); return np.arctan2(u[:, 2], u[:, 1])
def level(L, r, keep=.25, back=38):
    """the game aims the head, so it starts out level and straight above the chest, with a little of the life it had; nobody bends the neck further back than `back` degrees"""
    G, _ = R.fk(L, r); c, h = G[:, ix['chest']], G[:, ix['head']]; yc = heading(c); flat = qaxis([0, 1, 0], yc); rel = qcont(qmul(qinv(flat), h)[:, None])[:, 0]; m = np.median(rel, 0); m /= np.linalg.norm(m); life = np.stack([slerp(np.array([1., 0, 0, 0]), qmul(x, qinv(m)), np.array(keep)) for x in rel]); tip = np.maximum(0, np.degrees(pitch(c)) - back)
    want = qmul(qmul(flat, life), qaxis([1, 0, 0], np.radians(tip))); G = G.copy(); G[:, ix['head']] = want; G[:, ix['neck']] = slerp(c, want, np.array(.5)); return R.local(G)
def grounded(L, r, width=None):
    """both soles rest on the grass for the whole clip, where they were on average (or `width` metres apart)"""
    G, P = R.fk(L, r); n = len(L); T = {s_: P[:, ix['foot' + s_]].mean(0) for s_ in 'LR'}
    if width: add = (width - abs(T['L'][0] - T['R'][0])) / 2; T['L'][0] += add; T['R'][0] -= add
    for s_ in 'LR':
        t = T[s_]; t[1] = J[ix['foot' + s_], 1]; y = np.angle(np.exp(1j * heading(G[:, ix['foot' + s_]])).mean()); Q = np.broadcast_to(qaxis([0, 1, 0], y), (n, 4)); L = R.reach(L, r, 'thigh' + s_, 'shin' + s_, 'foot' + s_, np.broadcast_to(t, (n, 3)), Q); L[:, ix['toe' + s_]] = [1, 0, 0, 0]
    return L
SLOW = 10  # standing people move slowly: a few frames per second are enough
def piece(src, t0, t1, mirror=False, lean=0):
    """seconds t0 to t1 of a recording, facing forward, hips over the origin, both feet planted, head level"""
    L, r = clip(src); i, j = int(t0 * FPS), min(len(L), int(t1 * FPS)); L, r = smoothq(L[i:j], 2.5), gauss(r[i:j], 2.5)
    if mirror: L, r = R.mirror(L, r)
    G, P = R.fk(L, r); y = np.angle((np.exp(1j * heading(G[:, 0])) + np.exp(1j * heading(G[:, ix['chest']]))).mean()); mv = [np.ptp(P[:, ix['foot' + s_]], axis=0)[[0, 2]].max() for s_ in 'LR']; L, r = unyaw(L, r, y, np.array([r[:, 0].mean(), 0, r[:, 2].mean()]))
    if lean: q = qaxis([1, 0, 0], np.radians(lean)); L[:, 0] = qmul(q[None], L[:, 0])
    L = level(grounded(L, r), r); print(f'  {src} {t0}-{t1}: feet moved {mv[0]:.2f} {mv[1]:.2f}'); return L, r
def sway(name, L, r, slow=1.3, **k):
    """there and back again, coming to rest at both ends: closes any calm piece"""
    T = len(L) / FPS * 2 * slow; n = int(T * SLOW); t = (1 - np.cos(np.arange(n) / n * 2 * np.pi)) / 2 * (len(L) - 1); Lo, ro = resample(L, r, t); store(name, grounded(Lo, ro), ro, loop=1, dur=n / SLOW, speed=0, dir=0, **k); G, P = R.fk(Lo, ro); f = lambda b: np.degrees(pitch(G[:, ix[b]])).mean(); w = P[:, ix['footL']].mean(0) - P[:, ix['footR']].mean(0)
    print(f'{name:10s} {n / SLOW:.1f}s lean hips {f("hips"):.0f} chest {f("chest"):.0f}  feet apart {w[0]:.2f} ahead {w[2]:+.2f}  hips {ro[:, 1].mean() / J[0][1]:.2f}  hands', P[:, ix['handL']].mean(0).round(2), P[:, ix['handR']].mean(0).round(2)); return Lo, ro
def between(A, B, w):
    """a stance part of the way from A to B (each a loop); runs as long as A"""
    (La, ra), (Lb, rb) = A, B; n = len(La); Lb, rb = resample(np.concatenate([Lb, Lb[:1]]), np.concatenate([rb, rb[:1]]), np.arange(n) / n * len(Lb)); return slerp(La, Lb, np.array(w)), ra * (1 - w) + rb * w
# relaxed: weight over both feet or on one leg, arms hanging
rel = [sway('idle' + (str(i_ + 1) if i_ else ''), *piece(*a_, lean=l_), slow=1.3 if a_[2] - a_[1] > 3.2 else 1.8) for i_, (a_, l_) in enumerate([(('82_08', .2, 8.5), 2), (('142_03', 2.5, 8.8), 0), (('18_08', 2.3, 9), 0), (('76_09', 4.3, 7.9), 0), (('76_09', 10.6, 13.1), 0), (('104_43', 0, 2.9), 0), (('137_41', 19.4, 23.9), -2)])]
# play has stopped: hands on the hips, or on the knees to catch a breath
for i_, (a_, l_) in enumerate([(('137_37', 32.9, 35), 0), (('137_41', 34.2, 36.7), 2), (('137_37', 1.8, 3.4), 0), (('137_28', 18.6, 20.7), 0), (('114_03', 11.9, 14.6), 0), (('40_10', 39.1, 43.3), 3), (('40_10', 46.9, 49.7), 2)]): sway('hips' + (str(i_ + 1) if i_ else ''), *piece(*a_, lean=l_), slow=1.3 if a_[2] - a_[1] > 3.2 else 2.)
def handq(s_, fd, pn):
    """turn of a hand whose fingers point along fd and whose palm looks along pn"""
    fo = J[ix['hand' + s_]] - J[ix['fore' + s_]]; fo = fo / np.linalg.norm(fo); p0 = np.cross(fo, R.THUMB[s_]) * (1 if s_ == 'L' else -1); return frames(np.array([fd], float), np.array([pn], float), fo, p0)[0]
def hands(L, r, T, pole, fd=None, pn=None):
    """both wrists to the same place for the whole clip; given for the left hand (+x), mirrored for the right"""
    n = len(L); T = np.asarray(T, float); T = np.broadcast_to(T, (n, 3)) if T.ndim == 1 else T
    for s_, sg in (('L', 1), ('R', -1)): m = np.array([sg, 1, 1.]); Q = None if fd is None else np.broadcast_to(handq(s_, np.array(fd) * m, np.array(pn) * m), (n, 4)); L = R.reach(L, r, 'arm' + s_, 'fore' + s_, 'hand' + s_, T * m, Q, np.array(pole, float) * m)
    return L
L_, r_ = piece('137_01', 10.3, 11.7); r_[:, 1] -= .02; L_ = level(grounded(L_, r_, .44), r_); P_ = R.fk(L_, r_)[1]; kn = (P_[:, ix['shinL']] * [1, 1, 1] + P_[:, ix['shinR']] * [-1, 1, 1]) / 2; sway('knees', hands(L_, r_, kn.mean(0) + [.045, .125, .035], (.8, .2, -.5), (-.14, -.86, .48), (-.30, -.40, -.86)), r_, slow=2.)
for k_ in (1, 6):  # arms folded: coaches, people who watch
    L_, r_ = rel[k_]; n_ = len(L_); breath = np.sin(np.arange(n_) / n_ * 4 * np.pi)[:, None] * [0, .004, .006]; fold = lambda L, s_, T, fd, pn: R.reach(L, r_, 'arm' + s_, 'fore' + s_, 'hand' + s_, np.array(T) + breath, np.broadcast_to(handq(s_, fd, pn), (n_, 4)), np.array([.75 if s_ == 'L' else -.75, -.7, -.05]))
    store('folded' + ('' if k_ == 1 else '2'), fold(fold(L_, 'R', (.105, 1.20, .185), (.93, .10, -.30), (-.25, .0, -.97)), 'L', (-.115, 1.255, .225), (-.93, .22, -.28), (.25, -.05, -.97)), r_, loop=1, dur=n_ / SLOW, speed=0, dir=0)
set_ = sway('ready', *piece('140_06', 2.9, 5.0), slow=1.6)
L_, r_ = piece('140_06', 2.9, 5.0); L_ = grounded(L_, r_, .50); w_ = np.sin(np.arange(len(L_)) / len(L_) * np.pi)[:, None]; gks = sway('gkready', hands(L_, r_, np.array([.335, .93, .40]) + w_ * [.02, .03, -.02], (.75, -.55, -.5), (.28, .22, .93), (-.45, -.10, .55)), r_, slow=1.6)
L_, r_ = between(rel[1], gks, .5); L_ = grounded(L_, r_); store('gkalert', level(L_, r_), r_, loop=1, dur=len(L_) / SLOW, speed=0, dir=0)
for i_, (a_, w_) in enumerate([(rel[1], .5), (rel[5], .42), (rel[3], .55)]): L_, r_ = between(a_, set_, w_); L_ = grounded(L_, r_); store('alert' + (str(i_ + 1) if i_ else ''), level(L_, r_), r_, loop=1, dur=len(L_) / SLOW, speed=0, dir=0)
def still(name, src, a, b, blend=12, keep=1., **k):
    L, r = clip(src); b = min(b, len(L) - 1); L, r = L[a:b + 1], r[a:b + 1].copy(); L, r = unyaw(L, r, heading(L[:, 0]).mean(), np.array([r[:, 0].mean(), 0, r[:, 2].mean()])); n = len(L) - blend
    w = np.linspace(0, 1, blend); L[:blend] = np.stack([slerp(L[n + i], L[i], np.array(w[i])) for i in range(blend)]); r[:blend] = r[n:n + blend] * (1 - w[:, None]) + r[:blend] * w[:, None]; store(name, L[:n], r[:n], loop=1, dur=n / FPS, speed=0, dir=0, **k); print(name, src, f'{n/FPS:.1f}s')
still('talk', '139_25', 20, 150); still('stretch', '141_13', 5, 88); still('wave', '141_16', 5, 70); still('dance', '143_34', 20, 180); still('dance2', '143_35', 30, 200)
def action(name, src, a, b, key=None, mirror=False, yaw_at=None, inplace=False, foot=None):
    L, r = clip(src); L, r = (R.mirror(L, r) if mirror else (L, r)); b = min(b, len(L) - 1); k = key if key is not None else a; y = heading(L[max(a, k - 10):k + 1, 0]) if yaw_at is None else heading(L[yaw_at:yaw_at + 1, 0]); yaw = np.angle(np.exp(1j * y).mean())
    o = np.array([r[k, 0], 0, r[k, 2]]); L, r = unyaw(L[a:b + 1], r[a:b + 1], yaw, o)
    if inplace: r[:, [0, 2]] *= 0
    G, P = R.fk(L, r); meta = dict(loop=0, dur=(b - a) / FPS, key=(k - a) / FPS)
    if foot: f = (P[k - a, ix['foot' + foot]] + P[k - a, ix['toe' + foot]]) / 2; meta['at'] = f.round(3).tolist()
    store(name, L, r, **meta); print(name, src, {k: v for k, v in meta.items()})
import kicks
def kick(name, src, t0=-.55, t1=.75, make=lambda c: c):
    c = make(kicks.strike(R, clip, src)); L, r, m = kicks.cut(R, c, t0, t1); store(name, L, r, **m); print(name, src, 'hips at the strike', c['r'][c['key']].round(2), 'foot', round(c['v'], 1), 'm/s')
kick('shot', '11_01'); kick('shot2', '10_06'); kick('shot3', '10_03'); kick('drive', '10_02'); kick('cross', '10_05'); kick('chip', '10_01')
kick('pass', '10_01', -.45, .6, lambda c: kicks.inside(R, kicks.upright(R, c, 15))); kick('pass2', '10_02', -.45, .6, lambda c: kicks.inside(R, kicks.upright(R, c, 13), back=.5, up=.28, through=.62, high=.27, arms=.8))
action('jump', '118_10', 38, 78, 56); action('leap', '118_20', 50, 100, 70); action('plane', '143_36', 15, 150); 
def tumble(name, parts, blend=6):
    """a fall and the way back up as one piece; parts lie in the same position where they meet and are turned to line up there"""
    A = None
    for src, a, b in parts:
        L, r = clip(src); L, r = L[a:b + 1], r[a:b + 1].copy(); axis = lambda L_, r_, k: (lambda P: np.arctan2(*(P[0, ix['head']] - P[0, 0])[[0, 2]]))(R.fk(L_[k:k + 1], r_[k:k + 1])[1])
        if A is None: L, r = unyaw(L, r, heading(L[:4, 0]).mean(), np.array([r[0, 0], 0, r[0, 2]])); A = [L, r]; continue
        yaw = axis(L, r, blend // 2) - axis(A[0], A[1], len(A[0]) - 1 - blend // 2); L, r = unyaw(L, r, yaw, np.zeros(3)); r[:, [0, 2]] += A[1][-1, [0, 2]] - r[blend - 1, [0, 2]]
        w = np.linspace(0, 1, blend + 2)[1:-1]; w = w * w * (3 - 2 * w); M = np.stack([slerp(A[0][len(A[0]) - blend + i], L[i], np.array(w[i])) for i in range(blend)]); m = A[1][-blend:] * (1 - w[:, None]) + r[:blend] * w[:, None]; A = [np.concatenate([A[0][:-blend], M, L[blend:]]), np.concatenate([A[1][:-blend], m, r[blend:]])]
    L, r = A; e = heading(L[-4:, 0]).mean(); lie = np.clip((np.arange(len(L)) / len(L) - .35) / .5, 0, 1); q = qaxis([0, 1, 0], -e * lie * lie * (3 - 2 * lie)); L[:, 0] = qmul(q, L[:, 0])
    P = R.fk(L, r)[1]; thick = dict(hips=.11, spine=.11, chest=.12, head=.02, thigh=.09, shin=.06, foot=.05, arm=.07, fore=.04, hand=.03); up = np.max([t - P[:, ix[b_], 1] for k_, t in thick.items() for b_ in R.bones if b_.rstrip('LR') == k_], axis=0); low = np.clip((.62 - r[:, 1]) / .2, 0, 1); up = np.where(up > 0, up, up * low); up = np.array([max(up[max(0, i - 2):i + 3].max(), 0) if up[max(0, i - 2):i + 3].max() > 0 else up[i] for i in range(len(up))]); r[:, 1] += np.convolve(np.pad(up, 2, 'edge'), np.ones(5) / 5, 'valid')  # nobody sinks into the grass or floats over it
    store(name, L, r, loop=0, dur=(len(L) - 1) / FPS, key=0.); print(name, f'{(len(L)-1)/FPS:.2f}s, turned back {np.degrees(e):.0f} deg, hips', r[::6, 1].round(2))
tumble('tumble', [('128_09', 9, 41), ('128_10', 36, 78)]); tumble('fallback', [('90_18', 20, 42), ('128_10', 36, 78)])

# ---- authored actions: key poses solved with two-bone IK
def ident(): L = np.zeros((len(R.bones), 4)); L[:, 0] = 1; return L
def eul(x=0, y=0, z=0): x, y, z = np.radians([x, y, z]); return qmul(qmul(qaxis([0, 1, 0], y), qaxis([1, 0, 0], x)), qaxis([0, 0, 1], z))
def solve(p):
    """p: hip=(x,y,z), hrot, srot (spine+chest), head, handL/R, footL/R targets in clip space, pole hints"""
    G = np.zeros((len(R.bones), 4)); G[:, 0] = 1; P = np.zeros((len(R.bones), 3)); par = R.par
    hr = eul(*p.get('hrot', (0, 0, 0))); P[0] = p['hip']; G[0] = hr; s = qmul(hr, slerp(np.array([1, 0, 0, 0.]), eul(*p.get('srot', (0, 0, 0))), np.array(.5))); c = qmul(hr, eul(*p.get('srot', (0, 0, 0))))
    def put(b, g): i = ix[b]; pr = par[i]; P[i] = P[pr] + qrot(G[pr], J[i] - J[pr]); G[i] = g
    put('spine', s); put('chest', c); put('neck', qmul(c, eul(*np.array(p.get('head', (0, 0, 0))) * .5))); put('head', qmul(c, eul(*p.get('head', (0, 0, 0)))))
    def limb(up, lo, end, target, pole, base):
        i, j, k = ix[up], ix[lo], ix[end]; pr = par[i]; P[i] = P[pr] + qrot(G[pr], J[i] - J[pr]); a, b = np.linalg.norm(J[j] - J[i]), np.linalg.norm(J[k] - J[j]); d = np.array(target, float) - P[i]; D_ = np.clip(np.linalg.norm(d), abs(a - b) + .02, a + b - .004); u = d / (np.linalg.norm(d) + 1e-9)
        pl = np.array(pole, float); pl = pl - u * (pl @ u); pl /= np.linalg.norm(pl) + 1e-9; ca = (a * a + D_ * D_ - b * b) / (2 * a * D_); kn = P[i] + u * a * ca + pl * a * np.sqrt(max(0, 1 - ca * ca)); en = P[i] + u * D_
        def frame(y, z): y = y / np.linalg.norm(y); z = z - y * (z @ y); z /= np.linalg.norm(z); return np.stack([np.cross(y, z), y, z], 1)
        def orient(bone, chd, dirw, hint_rest):  # rotate rest bone direction to dirw keeping the bend plane
            rd = J[ix[chd]] - J[ix[bone]]; A = frame(rd, np.array(hint_rest, float)); Bm = frame(dirw, pl); M = Bm @ A.T; return mat2q(M)
        G[i] = orient(up, lo, kn - P[i], base); P[j] = kn; G[j] = orient(lo, end, en - kn, base); P[k] = en
    for s_ in 'LR':
        sg = 1 if s_ == 'L' else -1; put('clav' + s_, qmul(c, eul(*p.get('clav' + s_, (0, 0, 0)))))
        limb('arm' + s_, 'fore' + s_, 'hand' + s_, p.get('hand' + s_, P[0] + qrot(hr, np.array([sg * .35, .1, .15]))), p.get('elb' + s_, qrot(c, np.array([sg * .5, -.4, -.8]))), (0, 0, -1)); G[ix['hand' + s_]] = qmul(G[ix['fore' + s_]], eul(*p.get('wr' + s_, (0, 0, 0))))
        limb('thigh' + s_, 'shin' + s_, 'foot' + s_, p['foot' + s_], p.get('kn' + s_, qrot(hr, np.array([sg * .25, 0, 1]))), (0, 0, 1)); fr = p.get('fr' + s_); G[ix['foot' + s_]] = eul(*fr) if fr is not None else qmul(G[ix['shin' + s_]], eul(*p.get('ank' + s_, (0, 0, 0)))); put('toe' + s_, G[ix['foot' + s_]])
    return R.local(G[None])[0], np.array(p['hip'], float)
def mat2q(M):
    t = np.trace(M)
    if t > 0: s = np.sqrt(t + 1) * 2; q = [s / 4, (M[2, 1] - M[1, 2]) / s, (M[0, 2] - M[2, 0]) / s, (M[1, 0] - M[0, 1]) / s]
    else:
        i = int(np.argmax(np.diag(M))); j, k = (i + 1) % 3, (i + 2) % 3; s = np.sqrt(max(1e-9, M[i, i] - M[j, j] - M[k, k] + 1)) * 2; q = [0] * 4; q[0] = (M[k, j] - M[j, k]) / s; q[i + 1] = s / 4; q[j + 1] = (M[j, i] + M[i, j]) / s; q[k + 1] = (M[k, i] + M[i, k]) / s
    return np.array(q) / np.linalg.norm(q)
def author(name, keys, loop=0, **meta):
    T = [k[0] for k in keys]; S = [solve(k[1]) for k in keys]; n = int(round(T[-1] * FPS)) + 1; Q = np.stack([s[0] for s in S]); Q = np.stack([qcont(Q[:, i][:, None])[:, 0] for i in range(Q.shape[1])], 1)
    # one smooth curve through all key poses: the body only comes to rest where it turns around
    X = np.concatenate([Q.reshape(len(T), -1), np.stack([s[1] for s in S])], 1); K = np.array(T, float)
    if loop: K, X = np.concatenate([K[:-1] - K[-1], K, K[1:] + K[-1]]), np.concatenate([X[:-1], X, X[1:]])
    Y = PchipInterpolator(K, X)(np.arange(n) / FPS); L = qnorm(Y[:, :-3].reshape(n, -1, 4)); r = Y[:, -3:]
    store(name, L, r, loop=loop, dur=T[-1], speed=0, dir=0, **meta); print(name, 'authored', T[-1])
hip0 = J[0]; fl0, fr0 = J[ix['footL']], J[ix['footR']]; hy = hip0[1]; fy = fl0[1]
ready = dict(hip=(0, hy - .17, -.03), hrot=(18, 0, 0), srot=(16, 0, 0), head=(-28, 0, 0), handL=(.36, .92, .36), handR=(-.36, .92, .36), footL=(.26, fy, 0), footR=(-.26, fy, 0), frL=(0, 18, 0), frR=(0, -18, 0), wrL=(-25, 0, 0), wrR=(-25, 0, 0))
def mix(a, **k): d = dict(a); d.update(k); return d
# dive to the keeper's left (+x): body turns horizontal, both hands lead. root x is added by the simulation
load_ = mix(ready, hip=(.12, hy - .30, 0), hrot=(16, 0, -16), handL=(.5, .75, .3), handR=(-.1, .75, .4), footL=(.34, fy, .0), footR=(-.3, fy, 0))
dv = lambda h, hz: dict(hip=(.35, h, 0), hrot=(4, 0, -hz), srot=(0, 0, -10), head=(0, 0, 18), handL=(.35 + 1.08 * np.sin(np.radians(hz + 14)), h + .98 * np.cos(np.radians(hz + 14)) + .02, .14), handR=(.35 + 1.05 * np.sin(np.radians(hz + 6)), h + 1.0 * np.cos(np.radians(hz + 6)) + .16, .16), elbL=(0, -.3, -1), elbR=(0, 1, -.5), footL=(-.42, max(h - .12, .1), -.10), footR=(-.26, h + .04, .10), knL=(.2, -.3, 1), knR=(.5, .4, 1))
lie = mix(dv(.18, 93), head=(-6, 0, 10), handL=(1.14, .07, .3), handR=(1.0, .2, .36), footL=(-.44, .1, -.14), footR=(-.36, .2, .14), knL=(.2, .1, 1), knR=(.4, .5, 1))
curl = mix(lie, hip=(.33, .19, 0), hrot=(8, 0, -84), srot=(16, 0, -4), handL=(.86, .08, .36), handR=(.74, .26, .42), footL=(-.26, .1, -.1), footR=(-.2, .22, .26))
prop = dict(hip=(.22, .36, -.05), hrot=(20, 0, -50), srot=(12, 0, -6), head=(-20, 0, 22), handL=(.74, .07, .22), handR=(.36, .3, .46), elbL=(.4, .2, -1), elbR=(-.4, .4, -1), footL=(-.24, .11, -.16), footR=(-.3, .1, .2), knL=(.7, -.2, 1), knR=(-.1, .7, 1))
knee = mix(ready, hip=(.08, .56, -.06), hrot=(32, 0, -12), srot=(16, 0, -2), head=(-34, 0, 6), handL=(.42, .34, .42), handR=(-.24, .62, .46), footL=(.16, fy + .03, -.24), footR=(-.24, fy, .1), frL=(25, 12, 0))
# after the save the keeper lands, slides, props up and is back on both feet: one piece, played in real time
author('divehigh', [(0, ready), (.12, load_), (.26, dv(.98, 48)), (.42, dv(1.12, 70)), (.60, dv(.74, 88)), (.76, dv(.24, 96)), (.92, lie), (1.16, curl), (1.42, prop), (1.66, knee), (1.88, ready)], key=.42)
author('divelow', [(0, ready), (.12, load_), (.36, dv(.42, 84)), (.50, dv(.20, 94)), (.68, lie), (.94, curl), (1.20, prop), (1.45, knee), (1.67, ready)], key=.36)
author('gkcatch', [(0, ready), (.14, mix(ready, hip=(0, hy - .1, 0), srot=(6, 0, 0), handL=(.12, 1.25, .5), handR=(-.12, 1.25, .5), elbL=(.8, -.6, 0), elbR=(-.8, -.6, 0))), (.4, mix(ready, hip=(0, hy - .12, 0), srot=(20, 0, 0), handL=(.12, 1.05, .28), handR=(-.12, 1.08, .28), elbL=(.8, -.6, 0), elbR=(-.8, -.6, 0))), (.8, mix(ready, hip=(0, hy - .06, 0), hrot=(4, 0, 0), srot=(10, 0, 0), head=(-6, 0, 0), handL=(.12, 1.1, .27), handR=(-.12, 1.13, .27), elbL=(.8, -.6, 0), elbR=(-.8, -.6, 0)))], key=.14)
hold = mix(ready, hip=(0, hy - .03, 0), hrot=(0, 0, 0), srot=(4, 0, 0), head=(0, 0, 0), handL=(.13, 1.12, .28), handR=(-.13, 1.14, .28), elbL=(.8, -.6, 0), elbR=(-.8, -.6, 0), footL=(.13, fy, .02), footR=(-.13, fy, -.02), frL=(0, 6, 0), frR=(0, -6, 0)); author('gkhold', [(0, hold), (1, mix(hold, hip=(0, hy - .04, 0))), (2, hold)], loop=1)
author('gkthrow', [(0, hold), (.3, mix(hold, hrot=(0, -35, 0), srot=(-8, -30, 0), handR=(-.55, 1.65, -.45), handL=(.35, 1.45, .45), footL=(.12, fy, .35), footR=(-.14, fy, -.25), elbR=(-1, -.2, -.2))), (.48, mix(hold, hrot=(6, 20, 0), srot=(16, 25, 0), handR=(-.2, 1.85, .55), handL=(.35, 1.0, 0), footL=(.12, fy, .35), footR=(-.14, fy + .08, -.25), elbR=(-1, 0, 0))), (.75, mix(hold, hrot=(8, 25, 0), srot=(22, 25, 0), handR=(.1, 1.0, .55), handL=(.35, .95, -.2), footL=(.12, fy, .35), footR=(-.14, fy + .1, -.1))), (1.1, hold)], key=.47)
up = mix(ready, hip=(0, hy - .02, 0), hrot=(0, 0, 0), srot=(0, 0, 0), head=(0, 0, 0), footL=(.12, fy, .1), footR=(-.12, fy, -.12), frL=(0, 5, 0), frR=(0, -5, 0))
author('throwin', [(0, mix(up, handL=(.11, 1.25, .33), handR=(-.11, 1.25, .33), elbL=(1, -.3, 0), elbR=(-1, -.3, 0))), (.35, mix(up, srot=(-16, 0, 0), handL=(.12, 1.86, -.22), handR=(-.12, 1.86, -.22), elbL=(1, .5, .6), elbR=(-1, .5, .6))), (.52, mix(up, hip=(0, hy, .06), srot=(10, 0, 0), handL=(.12, 2.06, .33), handR=(-.12, 2.06, .33), elbL=(1, 0, .3), elbR=(-1, 0, .3), footR=(-.12, fy + .03, -.12))), (.75, mix(up, hip=(0, hy - .02, .1), srot=(26, 0, 0), handL=(.2, 1.35, .62), handR=(-.2, 1.35, .62), elbL=(1, -.3, 0), elbR=(-1, -.3, 0))), (1.1, up)], key=.52)
sl = dict(hip=(0, .27, 0), hrot=(-48, 22, 16), srot=(30, -6, 0), head=(18, -10, 0), handL=(.62, .62, -.1), handR=(-.46, .07, -.42), elbL=(1, .2, -.6), elbR=(-1, .2, -.5), footR=(-.05, .11, .90), footL=(.12, .10, .30), knL=(1, .15, .5), knR=(0, 1, .2))
author('slide', [(0, mix(up, hip=(0, hy - .10, 0), hrot=(8, 0, 0), footL=(.1, fy, -.35), footR=(-.12, fy + .1, .35))), (.13, mix(sl, hip=(0, .60, -.06), hrot=(-24, 12, 8), srot=(22, 0, 0), handL=(.6, .95, -.1), handR=(-.6, .75, -.35), footR=(-.06, .22, .66), footL=(.12, .12, -.02), knL=(.6, .1, 1))), (.27, sl), (.62, mix(sl, hip=(0, .25, .02), hrot=(-54, 24, 18), handL=(.6, .5, -.2))), (.88, mix(sl, hip=(0, .30, 0), hrot=(-30, 18, 12), handL=(.5, .55, .1))), (1.10, mix(up, hip=(0, .50, .16), hrot=(16, 6, 4), srot=(20, 0, 0), head=(-16, 0, 0), handR=(-.42, .42, .12), handL=(.42, .75, .3), footL=(.15, .12, -.22), frL=(50, 5, 0), footR=(-.13, fy, .40), knL=(.2, -.6, 1))), (1.30, mix(up, hip=(0, .82, .08), hrot=(16, 0, 0), srot=(12, 0, 0), footL=(.14, fy + .05, -.3), footR=(-.12, fy, .3))), (1.45, up)], key=.27)
# step-over: the right foot circles the ball while the shoulders sell the wrong way, then a push off the outside foot
author('skill', [(0, mix(up, hip=(0, hy - .06, 0), hrot=(8, 0, 0), srot=(8, 0, 0), footR=(-.08, .18, .30), footL=(.12, fy, -.05), frR=(10, 0, 0))), (.10, mix(up, hip=(-.05, hy - .12, .02), hrot=(8, 10, 5), srot=(12, 14, 12), handL=(.62, 1.12, .2), handR=(-.42, .92, .1), footR=(-.02, .24, .56), footL=(.13, fy, -.1), frR=(-6, 16, 0))), (.20, mix(up, hip=(-.10, hy - .15, .02), hrot=(8, -6, 6), srot=(12, -10, 14), handL=(.6, 1.2, .1), handR=(-.6, .85, .2), footR=(-.40, .17, .46), footL=(.13, fy, -.16), frR=(0, -14, 0))), (.30, mix(up, hip=(-.02, hy - .13, .03), hrot=(12, -4, -4), srot=(10, -4, -8), handL=(.45, .95, .3), handR=(-.6, 1.0, -.1), footR=(-.36, fy, .12), footL=(.14, .16, .08))), (.44, mix(up, hip=(0, hy - .06, .02), hrot=(10, 0, 0)))], key=.2)
author('poke', [(0, mix(up, hip=(0, hy - .08, 0), hrot=(8, 0, 0))), (.14, mix(up, hip=(.0, hy - .16, .16), hrot=(-4, 14, 0), srot=(14, 0, 0), handL=(.5, 1.05, .3), handR=(-.5, 1.1, -.25), footL=(.13, fy, -.12), footR=(-.05, .13, .78), frR=(-18, -20, 0))), (.26, mix(up, hip=(0, hy - .14, .16), srot=(14, 0, 0), footR=(-.06, .1, .66), footL=(.13, fy, -.1))), (.5, up)], key=.14)
author('header', [(0, mix(up, hip=(0, hy - .16, 0), srot=(10, 0, 0), handL=(.4, .95, -.2), handR=(-.4, .95, -.2))), (.2, mix(up, hip=(0, hy + .08, 0), srot=(-20, 0, 0), head=(-14, 0, 0), handL=(.55, 1.3, .2), handR=(-.55, 1.3, .2), footL=(.12, .32, -.25), footR=(-.12, .4, -.3), frL=None, frR=None)), (.32, mix(up, hip=(0, hy + .1, 0), srot=(24, 0, 0), head=(16, 0, 0), handL=(.5, 1.1, -.2), handR=(-.5, 1.1, -.2), footL=(.12, .32, .08), footR=(-.12, .36, .02), frL=None, frR=None)), (.55, mix(up, hip=(0, hy - .12, 0), srot=(12, 0, 0))), (.75, up)], key=.29)
author('chest', [(0, up), (.14, mix(up, hip=(0, hy - .08, .05), hrot=(-10, 0, 0), srot=(-20, 0, 0), head=(26, 0, 0), handL=(.6, 1.2, .05), handR=(-.6, 1.2, .05))), (.4, mix(up, hip=(0, hy - .1, 0), srot=(12, 0, 0), head=(10, 0, 0))), (.6, up)], key=.14)
author('thighup', [(0, up), (.14, mix(up, hrot=(-4, 0, 0), footR=(-.12, .52, .3), frR=None, handL=(.5, 1.1, .2), handR=(-.5, 1.1, 0))), (.36, up)], key=.14)
author('juggle', [(0, up), (.16, mix(up, hrot=(-5, 0, 0), srot=(8, 0, 0), head=(18, 0, 0), footR=(-.08, .34, .42), frR=(-8, 0, 0), handL=(.5, 1.05, .15), handR=(-.5, 1.05, .05))), (.42, mix(up, srot=(6, 0, 0), head=(14, 0, 0)))], key=.16)
cel = mix(up, handL=(.55, 1.95, .12), handR=(-.55, 1.95, .12), elbL=(1, 0, 0), elbR=(-1, 0, 0), srot=(-10, 0, 0), head=(-14, 0, 0)); author('armsup', [(0, cel), (.35, mix(cel, handL=(.5, 2.02, .2), handR=(-.5, 2.02, .2))), (.7, cel)], loop=1)
author('kneeslide', [(0, up), (.22, mix(up, hip=(0, .56, 0), hrot=(-14, 0, 0), srot=(-10, 0, 0), handL=(.6, 1.2, 0), handR=(-.6, 1.2, 0), footL=(.16, .10, -.42), footR=(-.16, .10, -.42), knL=(.1, -.3, 1), knR=(-.1, -.3, 1), frL=None, frR=None)), (.5, mix(up, hip=(0, .52, 0), hrot=(-20, 0, 0), srot=(-16, 0, 0), head=(-16, 0, 0), handL=(.72, 1.35, .05), handR=(-.72, 1.35, .05), footL=(.16, .10, -.42), footR=(-.16, .10, -.42), knL=(.1, -.3, 1), knR=(-.1, -.3, 1), frL=None, frR=None)), (2.0, mix(up, hip=(0, .52, 0), hrot=(-18, 0, 0), srot=(-18, 0, 0), head=(-18, 0, 0), handL=(.7, 1.4, .05), handR=(-.7, 1.4, .05), footL=(.16, .10, -.42), footR=(-.16, .10, -.42), knL=(.1, -.3, 1), knR=(-.1, -.3, 1), frL=None, frR=None)), (2.5, up)])
author('despair', [(0, up), (.4, mix(up, srot=(14, 0, 0), head=(16, 0, 0), handL=(.12, 1.72, .1), handR=(-.12, 1.72, .1), elbL=(1, .1, .5), elbR=(-1, .1, .5))), (1.6, mix(up, srot=(18, 0, 0), head=(20, 0, 0), handL=(.12, 1.68, .13), handR=(-.12, 1.68, .13), elbL=(1, .1, .5), elbR=(-1, .1, .5))), (2.1, up)])
author('clap', [(0, mix(up, handL=(.05, 1.45, .38), handR=(-.05, 1.45, .38), elbL=(1, -.6, 0), elbR=(-1, -.6, 0))), (.16, mix(up, handL=(.2, 1.42, .36), handR=(-.2, 1.42, .36), elbL=(1, -.6, 0), elbR=(-1, -.6, 0))), (.32, mix(up, handL=(.05, 1.45, .38), handR=(-.05, 1.45, .38), elbL=(1, -.6, 0), elbR=(-1, -.6, 0)))], loop=1)
author('card', [(0, up), (.4, mix(up, handR=(-.22, 2.0, .25), elbR=(-1, 0, .2))), (1.3, mix(up, handR=(-.22, 2.02, .25), elbR=(-1, 0, .2))), (1.7, up)])
author('point', [(0, up), (.3, mix(up, handR=(-.45, 1.45, .62), elbR=(-1, -.4, 0), srot=(0, 12, 0))), (1.2, mix(up, handR=(-.45, 1.47, .62), elbR=(-1, -.4, 0), srot=(0, 12, 0))), (1.6, up)])

# ---- pack: int16 quaternions + float32 roots
head, blob = {}, bytearray()
for k, c in clips.items():
    n = len(c['L']); q = np.stack([qcont(c['L'][:, i][:, None])[:, 0] for i in range(c['L'].shape[1])], 1); q = q[..., [1, 2, 3, 0]]
    while len(blob) % 4: blob.append(0)
    o = len(blob); blob += np.round(q * 32767).astype(np.int16).tobytes()
    while len(blob) % 4: blob.append(0)
    o2 = len(blob); blob += c['r'].astype(np.float32).tobytes(); head[k] = dict(n=n, q=o, r=o2, **{a: b for a, b in c.items() if a not in 'Lr'})
hj = json.dumps(head, separators=(',', ':')).encode(); hj += b' ' * (-len(hj) % 4); data = len(hj).to_bytes(4, 'little') + hj + bytes(blob); (OUT / 'anim.bin').write_bytes(gzip.compress(data, 9)); print('anim.bin', (OUT / 'anim.bin').stat().st_size // 1024, 'KB')
