"""Builds the animation library from the CMU motion capture database (free to use, credit CMU) plus
IK-authored football actions that nobody captured (keeper dives, slide tackle, throw-in ...).
usage: python build_mocap.py <cmu-mocap/data> <human.bin> <out dir>"""
import sys, json, gzip; from pathlib import Path; sys.path.insert(0, str(Path(__file__).parent))
from bvhlib import *
D, R, OUT = Path(sys.argv[1]), Rig(sys.argv[2]), Path(sys.argv[3]); OUT.mkdir(parents=True, exist_ok=True); FPS = 30; ix = R.ix; J = R.J
def clip(n): return R.retarget(load(D / f'{int(n.split("_")[0]):03d}' / f'{n}.bvh'), FPS)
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
def store(name, L, r, **meta): worst.clear(); L = untwist(L); clips[name] = dict(L=qnorm(L), r=r, **meta); print('  twist', name, {k: int(v) for k, v in worst.items()})
def resample(L, r, t):
    a = np.clip(np.floor(t).astype(int), 0, len(L) - 1); b = np.minimum(a + 1, len(L) - 1); f = (t - a)[:, None]; return slerp(L[a], L[b], f[:, :, None]), r[a] * (1 - f) + r[b] * f

def loop(name, src, n=32, mirror=False, back=False, minT=.55, maxT=1.35, seg=None, yaw_free=True):
    """best cycle of a steady gait -> n frames, phase 0 = left foot furthest forward, .5 = right"""
    L, r = clip(src)
    if seg: L, r = L[seg[0]:seg[1]], r[seg[0]:seg[1]]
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
    store(name, Lo, ro, loop=1, dur=T / FPS, speed=disp / (T / FPS), dir=float(np.degrees(np.angle(np.exp(1j * (md - yaw.mean())))))); print(f'{name:10s} {src} err {e:.3f} dur {T/FPS:.2f}s speed {disp/(T/FPS):.2f} stride {disp:.2f} dir {clips[name]["dir"]:.0f}')
def symloop(name, srcs, n=24, lo=.2, hi=.34, dirn=0.):
    """gait cycle built from the best half-cycle and its mirror image: perfectly closed even from a very short capture"""
    fps, best = 120, (1e9,)
    for src in srcs:
        L, r = R.retarget(load(D / f'{int(src.split("_")[0]):03d}' / f'{src}.bvh'), fps); v = np.gradient(r, axis=0) * fps; h = np.unwrap(heading(L[:, 0])); md = np.arctan2(v[:, 0], v[:, 2]).mean(); G, P = R.fk(L, r)
        rl = qrot(qaxis([0, 1, 0], -np.full(len(L), md))[:, None], P - r[:, None]); mi = [ix[b[:-1] + ('R' if b[-1] == 'L' else 'L')] if b[-1] in 'LR' else ix[b] for b in R.bones]; rm = rl[:, mi] * np.array([-1, 1, 1]); vel, vm = np.gradient(rl, axis=0) * 24, np.gradient(rm, axis=0) * 24
        for i in range(2, len(L) - int(lo * fps) - 2):
            for T in range(int(lo * fps), int(hi * fps)):
                j = i + T
                if j >= len(L) - 2: break
                if np.hypot(*(r[j] - r[i])[[0, 2]]) * fps / T < 6.8: continue
                d = np.square(rl[j] - rm[i]).sum() + np.square(vel[j] - vm[i]).sum() * .3
                if d < best[0]: best = (d, src, i, j, md)
    e, src, i, j, md = best; L, r = R.retarget(load(D / f'{int(src.split("_")[0]):03d}' / f'{src}.bvh'), fps); T = j - i; disp = np.hypot(*(r[j] - r[i])[[0, 2]]); sp = disp / (T / fps)
    L, r = unyaw(L[i:j + 1], r[i:j + 1].copy(), md, 0 * r[0]); r -= np.linspace(0, 1, T + 1)[:, None] * (r[-1] - r[0]) * np.array([1, 0, 1]); r[:, [0, 2]] -= r[:, [0, 2]].mean(0); r[:, 1] -= np.linspace(-.5, .5, T + 1) * (r[-1, 1] - r[0, 1])
    M, rm = R.mirror(L, r); dq = qnorm(qmul(M[0], qinv(L[-1]))); idq = np.zeros_like(dq); idq[..., 0] = 1
    dq2 = qnorm(qmul(L[0], qinv(M[-1]))); H = [qmul(slerp(idq, dq, np.array(.5 * k / T)), qmul(slerp(idq, qnorm(qmul(L[0], qinv(M[-1]))), np.array(.5 * (1 - k / T))), L[k])) for k in range(T + 1)]
    H = np.stack(H); Hm, _ = R.mirror(H, r); full = np.concatenate([H[:-1], Hm[:-1]]); fr = np.concatenate([r[:-1], rm[:-1]]); N = len(full); _, P = R.fk(full, fr); a = int((P[:, ix['footL'], 2] - P[:, 0, 2]).argmax())
    tt = (a + np.arange(n) / n * N) % N; Lo, ro = resample(np.concatenate([full, full[:1]]), np.concatenate([fr, fr[:1]]), tt); store(name, Lo, ro, loop=1, dur=N / fps, speed=sp, dir=0.); print(f'{name:10s} {src} sym err {e:.3f} dur {N/fps:.2f}s speed {sp:.2f} stride {disp*2:.2f}')
loop('walk', '35_01', minT=.9, maxT=1.3); loop('jog', '16_35'); loop('run', '16_45', minT=.5); symloop('sprint', ['143_01', '141_01', '141_02'])
loop('back', '141_31', minT=.5, maxT=1.1, seg=(25, 95)); loop('sideL', '102_27', minT=.4, maxT=1.0); loop('shuffL', '143_40', minT=.5, maxT=1.3)
def still(name, src, a, b, blend=12, **k):
    L, r = clip(src); b = min(b, len(L) - 1); L, r = L[a:b + 1], r[a:b + 1].copy(); L, r = unyaw(L, r, heading(L[:, 0]).mean(), np.array([r[:, 0].mean(), 0, r[:, 2].mean()])); n = len(L) - blend
    w = np.linspace(0, 1, blend); L[:blend] = np.stack([slerp(L[n + i], L[i], np.array(w[i])) for i in range(blend)]); r[:blend] = r[n:n + blend] * (1 - w[:, None]) + r[:blend] * w[:, None]; store(name, L[:n], r[:n], loop=1, dur=n / FPS, speed=0, dir=0, **k); print(name, src, f'{n/FPS:.1f}s')
still('idle', '139_02', 10, 190); still('wait', '141_20', 40, 150); still('talk', '139_25', 20, 150); still('stretch', '141_13', 5, 88); still('wave', '141_16', 5, 70); still('dance', '143_34', 20, 180); still('dance2', '143_35', 30, 200)
def action(name, src, a, b, key=None, mirror=False, yaw_at=None, inplace=False, foot=None):
    L, r = clip(src); L, r = (R.mirror(L, r) if mirror else (L, r)); b = min(b, len(L) - 1); k = key if key is not None else a; y = heading(L[max(a, k - 10):k + 1, 0]) if yaw_at is None else heading(L[yaw_at:yaw_at + 1, 0]); yaw = np.angle(np.exp(1j * y).mean())
    o = np.array([r[k, 0], 0, r[k, 2]]); L, r = unyaw(L[a:b + 1], r[a:b + 1], yaw, o)
    if inplace: r[:, [0, 2]] *= 0
    G, P = R.fk(L, r); meta = dict(loop=0, dur=(b - a) / FPS, key=(k - a) / FPS)
    if foot: f = (P[k - a, ix['foot' + foot]] + P[k - a, ix['toe' + foot]]) / 2; meta['at'] = f.round(3).tolist()
    store(name, L, r, **meta); print(name, src, {k: v for k, v in meta.items()})
action('shot', '11_01', 88, 122, 101, foot='R'); action('shot2', '10_06', 90, 122, 102, foot='R'); action('drive', '10_02', 75, 106, 87, foot='R'); action('pass', '10_04', 78, 104, 88, foot='R'); action('cross', '10_05', 63, 96, 75, foot='R')
action('jump', '118_10', 38, 78, 56); action('leap', '118_20', 50, 100, 70); action('plane', '143_36', 15, 150); action('getup', '140_08', 30, 190); action('getup2', '140_01', 30, 170); action('fall', '90_18', 8, 60)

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
    T = [k[0] for k in keys]; S = [solve(k[1]) for k in keys]; n = int(round(T[-1] * FPS)) + 1; L, r = [], []; Q = np.stack([s[0] for s in S]); Q = np.stack([qcont(Q[:, i][:, None])[:, 0] for i in range(Q.shape[1])], 1)
    for f in range(n):
        t = f / FPS; i = min(max(0, np.searchsorted(T, t, 'right') - 1), len(T) - 2); u = np.clip((t - T[i]) / (T[i + 1] - T[i]), 0, 1); e = u * u * (3 - 2 * u); L.append(slerp(Q[i], Q[i + 1], np.array(e))); r.append(S[i][1] * (1 - e) + S[i + 1][1] * e)
    store(name, np.stack(L), np.stack(r), loop=loop, dur=T[-1], speed=0, dir=0, **meta); print(name, 'authored', T[-1])
hip0 = J[0]; fl0, fr0 = J[ix['footL']], J[ix['footR']]; hy = hip0[1]; fy = fl0[1]
ready = dict(hip=(0, hy - .17, -.03), hrot=(18, 0, 0), srot=(16, 0, 0), head=(-28, 0, 0), handL=(.36, .92, .36), handR=(-.36, .92, .36), footL=(.26, fy, 0), footR=(-.26, fy, 0), frL=(0, 18, 0), frR=(0, -18, 0), wrL=(-25, 0, 0), wrR=(-25, 0, 0))
def mix(a, **k): d = dict(a); d.update(k); return d
author('gkready', [(0, ready), (.5, mix(ready, hip=(.03, hy - .185, -.03), handL=(.38, .90, .36))), (1.0, mix(ready, hip=(-.02, hy - .165, -.02))), (1.5, ready)], loop=1)
# dive to the keeper's left (+x): body turns horizontal, both hands lead. root x is added by the simulation
load_ = mix(ready, hip=(.12, hy - .30, 0), hrot=(16, 0, -16), handL=(.5, .75, .3), handR=(-.1, .75, .4), footL=(.34, fy, .0), footR=(-.3, fy, 0))
dv = lambda h, hz: dict(hip=(.35, h, 0), hrot=(4, 0, -hz), srot=(0, 0, -10), head=(0, 0, 18), handL=(.35 + 1.08 * np.sin(np.radians(hz + 14)), h + .98 * np.cos(np.radians(hz + 14)) + .02, .14), handR=(.35 + 1.05 * np.sin(np.radians(hz + 6)), h + 1.0 * np.cos(np.radians(hz + 6)) + .16, .16), elbL=(0, -.3, -1), elbR=(0, 1, -.5), footL=(-.42, h - .22 + .1, -.08), footR=(-.50, h + .12, -.05), knL=(.2, -.6, 1), knR=(.3, .3, 1))
author('divehigh', [(0, ready), (.12, load_), (.40, dv(1.12, 66)), (.62, dv(.78, 88)), (.86, dv(.26, 96)), (1.25, dv(.2, 94)), (1.6, mix(dv(.2, 92), handL=(.85, .15, .4), handR=(.8, .4, .45)))], key=.42)
author('divelow', [(0, ready), (.12, load_), (.34, dv(.42, 86)), (.52, dv(.20, 94)), (.95, dv(.18, 93)), (1.35, mix(dv(.18, 90), handL=(.85, .12, .4), handR=(.8, .36, .45)))], key=.36)
author('gkcatch', [(0, ready), (.14, mix(ready, hip=(0, hy - .1, 0), srot=(6, 0, 0), handL=(.12, 1.25, .5), handR=(-.12, 1.25, .5), elbL=(.8, -.6, 0), elbR=(-.8, -.6, 0))), (.4, mix(ready, hip=(0, hy - .12, 0), srot=(20, 0, 0), handL=(.12, 1.05, .28), handR=(-.12, 1.08, .28), elbL=(.8, -.6, 0), elbR=(-.8, -.6, 0))), (.8, mix(ready, hip=(0, hy - .06, 0), hrot=(4, 0, 0), srot=(10, 0, 0), head=(-6, 0, 0), handL=(.12, 1.1, .27), handR=(-.12, 1.13, .27), elbL=(.8, -.6, 0), elbR=(-.8, -.6, 0)))], key=.14)
hold = mix(ready, hip=(0, hy - .03, 0), hrot=(0, 0, 0), srot=(4, 0, 0), head=(0, 0, 0), handL=(.13, 1.12, .28), handR=(-.13, 1.14, .28), elbL=(.8, -.6, 0), elbR=(-.8, -.6, 0), footL=(.13, fy, .02), footR=(-.13, fy, -.02), frL=(0, 6, 0), frR=(0, -6, 0)); author('gkhold', [(0, hold), (1, mix(hold, hip=(0, hy - .04, 0))), (2, hold)], loop=1)
author('gkup', [(0, mix(ready, hip=(0, hy - .22, 0))), (.18, mix(ready, hip=(0, hy + .25, .05), hrot=(-4, 0, 0), srot=(-6, 0, 0), head=(-15, 0, 0), handL=(.13, 2.35, .2), handR=(-.13, 2.35, .2), elbL=(.8, 0, .3), elbR=(-.8, 0, .3), footL=(.14, .3, -.05), footR=(-.12, .42, .2), frL=None, frR=None)), (.42, mix(ready, hip=(0, hy + .2, .1), handL=(.13, 1.7, .4), handR=(-.13, 1.7, .4), footL=(.14, .28, 0), footR=(-.12, .34, .2), frL=None, frR=None)), (.7, mix(ready, handL=(.12, 1.05, .28), handR=(-.12, 1.08, .28)))], key=.2)
author('gkthrow', [(0, hold), (.3, mix(hold, hrot=(0, -35, 0), srot=(-8, -30, 0), handR=(-.55, 1.65, -.45), handL=(.35, 1.45, .45), footL=(.12, fy, .35), footR=(-.14, fy, -.25), elbR=(-1, -.2, -.2))), (.48, mix(hold, hrot=(6, 20, 0), srot=(16, 25, 0), handR=(-.2, 1.85, .55), handL=(.35, 1.0, 0), footL=(.12, fy, .35), footR=(-.14, fy + .08, -.25), elbR=(-1, 0, 0))), (.75, mix(hold, hrot=(8, 25, 0), srot=(22, 25, 0), handR=(.1, 1.0, .55), handL=(.35, .95, -.2), footL=(.12, fy, .35), footR=(-.14, fy + .1, -.1))), (1.1, hold)], key=.47)
up = mix(ready, hip=(0, hy - .02, 0), hrot=(0, 0, 0), srot=(0, 0, 0), head=(0, 0, 0), footL=(.12, fy, .1), footR=(-.12, fy, -.12), frL=(0, 5, 0), frR=(0, -5, 0))
author('throwin', [(0, mix(up, handL=(.11, 1.25, .33), handR=(-.11, 1.25, .33), elbL=(1, -.3, 0), elbR=(-1, -.3, 0))), (.35, mix(up, srot=(-16, 0, 0), handL=(.12, 1.86, -.22), handR=(-.12, 1.86, -.22), elbL=(1, .5, .6), elbR=(-1, .5, .6))), (.52, mix(up, hip=(0, hy, .06), srot=(10, 0, 0), handL=(.12, 2.06, .33), handR=(-.12, 2.06, .33), elbL=(1, 0, .3), elbR=(-1, 0, .3), footR=(-.12, fy + .03, -.12))), (.75, mix(up, hip=(0, hy - .02, .1), srot=(26, 0, 0), handL=(.2, 1.35, .62), handR=(-.2, 1.35, .62), elbL=(1, -.3, 0), elbR=(-1, -.3, 0))), (1.1, up)], key=.52)
sl = dict(hip=(0, .30, 0), hrot=(-52, 18, 14), srot=(26, 0, 0), head=(22, 0, 0), handL=(.55, .55, -.25), handR=(-.42, .07, -.45), elbL=(1, 0, -.6), elbR=(-1, .2, -.5), footR=(-.05, .12, .92), footL=(.22, .10, .22), knL=(.9, .5, .4), knR=(0, 1, .2))
author('slide', [(0, mix(up, hip=(0, hy - .12, 0), hrot=(8, 0, 0), footL=(.1, fy, -.35), footR=(-.12, fy + .1, .35))), (.16, mix(sl, hip=(0, .55, 0), hrot=(-32, 12, 8), footR=(-.05, .2, .72))), (.3, sl), (.85, mix(sl, hip=(0, .27, 0))), (1.15, mix(up, hip=(0, .52, .1), hrot=(12, 0, 0), srot=(18, 0, 0), handR=(-.35, .5, .3), footL=(.16, fy, -.1), footR=(-.14, fy, .38))), (1.45, up)], key=.3)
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
