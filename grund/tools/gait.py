"""Fast running. The recordings of athletes reach about 5.5 m/s; everything faster was run stiffly because the hall was short.
So the sprint is grown from the best recorded stride (102_10) after what is measured on footballers and sprinters: the stride gets
quicker, the knee comes up higher, the heel folds closer, the arms drive more, and the trunk leans with the acceleration."""
from bvhlib import *
HI = 120; X = np.array([1., 0, 0]); Y = np.array([0, 1., 0]); Z = np.array([0, 0, 1.])
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(x, float) - a) / (b - a), 0, 1))
def qpow(q, k): q = np.where(q[..., :1] < 0, -q, q); w = np.clip(q[..., :1], -1, 1); a = np.arccos(w); s = np.sin(a); ax = np.where(s > 1e-6, q[..., 1:] / np.maximum(s, 1e-6), 0); return np.concatenate([np.cos(a * k), ax * np.sin(a * k)], -1)
def calm(R, L, fps=HI, keep=.45):
    """a closed cycle without shaking markers: small bones smoothed, head and neck steady in the world the way runners keep them"""
    def soft(q, sec): n = max(1, int(3 * sec * fps)); k = np.exp(-.5 * (np.arange(-n, n + 1) / (sec * fps)) ** 2); k /= k.sum(); q = qcont(q[:, None])[:, 0]; flip = -1. if (q[0] * q[-1]).sum() < 0 else 1.; w = np.concatenate([np.concatenate([q * flip] * (n // len(q) + 1))[-n:], q, np.concatenate([q * flip] * (n // len(q) + 1))[:n]]); return qnorm(np.stack([np.convolve(w[:, j], k, 'valid') for j in range(4)], 1))
    ix, L = R.ix, L.copy()
    for part, sec in (('toe', .035), ('hand', .035), ('fore', .025), ('foot', .012)):
        for s in 'LR': i = ix[part + s]; L[:, i] = soft(L[:, i], sec)
    G, _ = R.fk(L, np.zeros((len(L), 3)))
    for b, kp in (('neck', .5 + .5 * keep), ('head', keep)): i = ix[b]; q = soft(G[:, i], .06); m = qnorm(qcont(q[:, None])[:, 0].mean(0)); G[:, i] = qmul(m[None], qpow(qmul(qinv(m)[None], q), kp))
    return qnorm(R.local(G))
def closed(R, takes, lo=.2, hi=.4, vmin=0., vmax=99., fps=HI):
    """gait cycle built from the best half-cycle and its mirror image: perfectly closed even from a very short capture.
    takes = [(name, L, r)]; gives rotations, hips around a steadily moving point, duration, speed; starts with the left foot furthest ahead"""
    ix, best = R.ix, (1e9,); mi = [ix[b[:-1] + ('R' if b[-1] == 'L' else 'L')] if b[:-1] in ('clav', 'arm', 'fore', 'hand', 'thigh', 'shin', 'foot', 'toe') else ix[b] for b in R.bones]
    for src, L, r in takes:
        v = np.gradient(r, axis=0) * fps; md = np.arctan2(v[:, 0], v[:, 2]).mean(); G, P = R.fk(L, r); rl = qrot(qaxis(Y, -np.full(len(L), md))[:, None], P - r[:, None]); rm = rl[:, mi] * np.array([-1, 1, 1]); vel, vm = np.gradient(rl, axis=0) * 24, np.gradient(rm, axis=0) * 24
        for i in range(2, len(L) - int(lo * fps) - 2):
            for T in range(int(lo * fps), int(hi * fps)):
                j = i + T
                if j >= len(L) - 2: break
                if not vmin < np.hypot(*(r[j] - r[i])[[0, 2]]) * fps / T < vmax: continue
                d = np.square(rl[j] - rm[i]).sum() + np.square(vel[j] - vm[i]).sum() * .3
                if d < best[0]: best = (d, src, i, j, md, L, r)
    e, src, i, j, md, L, r = best; T = j - i; disp = np.hypot(*(r[j] - r[i])[[0, 2]]); sp = disp / (T / fps); q = qaxis(Y, -np.full(T + 1, md)); L = L[i:j + 1].copy(); r = qrot(q, r[i:j + 1] - r[i] * [1, 0, 1]); L[:, 0] = qmul(q, L[:, 0])
    r = r - np.linspace(0, 1, T + 1)[:, None] * (r[-1] - r[0]) * np.array([1, 0, 1]); r[:, [0, 2]] -= r[:, [0, 2]].mean(0); r[:, 1] -= np.linspace(-.5, .5, T + 1) * (r[-1, 1] - r[0, 1]); M, rm = R.mirror(L, r)
    dq, dp, idq = qnorm(qmul(M[0], qinv(L[-1]))), qnorm(qmul(L[0], qinv(M[-1]))), np.zeros_like(L[0]); idq[..., 0] = 1
    H = np.stack([qmul(slerp(idq, dq, np.array(.5 * k / T)), qmul(slerp(idq, dp, np.array(.5 * (1 - k / T))), L[k])) for k in range(T + 1)]); Hm, _ = R.mirror(H, r); full = np.concatenate([H[:-1], Hm[:-1]]); fr = np.concatenate([r[:-1], rm[:-1]]); N = len(full); full = calm(R, full)
    _, P = R.fk(full, fr); a = int((P[:, ix['footL'], 2] - P[:, 0, 2]).argmax()); return dict(L=np.roll(full, -a, 0), r=np.roll(fr, -a, 0), dur=N / fps, speed=sp, src=src, err=e, stride=2 * disp)
class Stride:
    """the recorded stride as a function of phase, and how it changes with pace"""
    def __init__(s, R, cyc):
        s.R, s.c, ix = R, cyc, R.ix; s.N = N = len(cyc['L']); s.L = np.stack([qcont(cyc['L'][:, i][:, None])[:, 0] for i in range(cyc['L'].shape[1])], 1); G, P = R.fk(s.L, cyc['r']); s.leg = {}; d = lambda a, b: P[:, ix[b]] - P[:, ix[a]]
        for k in 'LR':
            th, sh = d('thigh' + k, 'shin' + k), d('shin' + k, 'foot' + k); a = np.degrees(np.arctan2(th[:, 2], -th[:, 1])); kn = a - np.degrees(np.arctan2(sh[:, 2], -sh[:, 1])); q = P[:, ix['toe' + k]] + [0, 0, 1] * np.arange(N)[:, None] / N * cyc['stride']; v = np.hypot(np.gradient(q[:, 0]), np.gradient(q[:, 2])) * N / cyc['dur']; v[[0, -1]] = v[[1, -2]]
            h = P[:, ix['toe' + k], 1]; on = (v < .5 * cyc['speed']) & (h < np.percentile(h, 8) + .05); s.leg[k] = dict(lift=int(a.argmax()) / N, flex=int(kn.argmax()) / N, on=on, th=a, kn=kn)
        k_ = np.array([.1, .2, .4, .2, .1]); s.soft = {k: np.convolve(np.pad(v['on'].astype(float), 2, 'wrap'), k_, 'valid') for k, v in s.leg.items()}
        m = s.L.mean(0); s.mean = m / np.linalg.norm(m, axis=-1, keepdims=True)
    def info(s): return {k: f"lift {v['th'].max():.0f} at {v['lift']:.2f}, back {v['th'].min():.0f}, knee {v['kn'].min():.0f}..{v['kn'].max():.0f} at {v['flex']:.2f}, contact {v['on'].mean():.2f}" for k, v in s.leg.items()}
    def pose(s, ph, v, acc):
        """ph, v, acc: phase, speed and acceleration, one per row"""
        R, ix, N = s.R, s.R.ix, s.N; x = (ph % 1) * N; a = x.astype(int) % N; b = (a + 1) % N; f = (x - x.astype(int))[:, None, None]; L = slerp(s.L[a], s.L[b], f); r = s.c['r'][a] * (1 - f[:, 0]) + s.c['r'][b] * f[:, 0]; g = smooth(5.4, 8.4, v); slow = np.clip((5.3 - v) / 1.6, 0, 1)
        for n in ('armL', 'armR', 'foreL', 'foreR'): i = ix[n]; L[:, i] = qmul(s.mean[i][None], qpow(qmul(qinv(s.mean[i])[None], L[:, i]), (1 + .16 * g - .12 * slow)[:, None]))
        G, _ = R.fk(L, r); bump = lambda c, w: np.exp(-.5 * (((ph - c + .5) % 1 - .5) / w) ** 2); rx = lambda deg: qaxis(X, np.radians(deg))
        lean = np.clip(acc, -5, 5); lean = np.where(lean > 0, 3. * lean, 2. * lean) - 4. - 2.5 * g; up = {'hips': .35, 'spine': .7, 'chest': 1., 'neck': .55, 'head': .1}
        for i, n in enumerate(R.bones):
            if n in up: G[:, i] = qmul(rx(lean * up[n]), G[:, i])
            elif n[:-1] in ('clav', 'arm', 'fore', 'hand'): G[:, i] = qmul(rx(lean), G[:, i])
        for k in 'LR':
            q = s.leg[k]; lift = (11 * g - 7 * slow) * bump(q['lift'], .10) - 1.1 * np.clip(acc, -4, 4); fold = (4 * g - 10 * slow) * bump(q['flex'], .08) + 5 * g * bump(q['lift'], .09)
            for n, d in (('thigh', -lift), ('shin', -lift + fold), ('foot', -lift + fold), ('toe', -lift + fold)): i = ix[n + k]; G[:, i] = qmul(rx(d), G[:, i])
        L = R.local(G); on = np.stack([s.leg[k]['on'][a] for k in 'LR'], 1); return L, r, on
def pinned(R, WL, wr, on, pad=9):
    """footprints: while `on` (left, right) a foot stays where it is in the middle of its contact, flat on the grass; WL, wr in the world at HI frames per second"""
    ix, J = R.ix, R.J; G, P = R.fk(WL, wr); n_ = len(WL); t = np.arange(n_)
    goal = {}
    for side, k in enumerate('LR'):  # the carrying foot stays where it landed, flat on the grass
        c = on[:, side]; i = 0; toe = P[:, ix['toe' + k]]; low = J[ix['toe' + k], 1]; W = np.zeros(len(t)); add = np.zeros((len(t), 3))
        while i < len(t):
            if not c[i]: i += 1; continue
            j = i
            while j < len(t) and c[j]: j += 1
            m = (i + j) // 2; n0, n1 = max(0, i - pad), min(len(t), j + pad); seg = np.arange(n0, n1); d = toe[m] * [1, 0, 1] + [0, low, 0] - toe[seg]; d[:, 1] = low - toe[seg, 1]; d = np.where((seg < i)[:, None], d[max(0, i - n0)], np.where((seg >= j)[:, None], d[min(len(d) - 1, j - 1 - n0)], d)); w_ = np.minimum(smooth(n0 - 1, i, seg), 1 - smooth(j - 1, n1, seg)); nw = w_ > W[seg]; add[seg[nw]] = d[nw]; W[seg[nw]] = w_[nw]; i = j
        goal[k] = P[:, ix['foot' + k]] + add * W[:, None]; goal[k + 'w'] = W
    drop = np.zeros(len(t))
    for k in 'LR':  # hips sink a little where a straight leg would not reach the ground
        l_ = .993 * (np.linalg.norm(J[ix['shin' + k]] - J[ix['thigh' + k]]) + np.linalg.norm(J[ix['foot' + k]] - J[ix['shin' + k]])); H = P[:, ix['thigh' + k]]; d = goal[k] - H; h = np.hypot(d[:, 0], d[:, 2]); drop = np.maximum(drop, (-d[:, 1] - np.sqrt(np.maximum(l_ ** 2 - h ** 2, .2))) * (goal[k + 'w'] > .5))
    w3 = np.hanning(17); w3 /= w3.sum(); mx = np.array([drop[max(0, i - 4):i + 5].max() for i in range(len(t))]); drop = np.convolve(np.pad(np.maximum(mx, 0), 8, 'edge'), w3, 'valid'); wr = wr - drop[:, None] * Y
    for k in 'LR':
        goal[k] = goal[k] - (drop * (1 - goal[k + 'w']))[:, None] * Y; ty = goal[k][:, 1] + P[:, ix['toe' + k], 1] - P[:, ix['foot' + k], 1] - J[ix['toe' + k], 1]; hy = goal[k][:, 1] - J[ix['foot' + k], 1]  # a swinging foot clears the grass
        need = np.maximum(.016 - ty, .004 - hy) * (1 - goal[k + 'w']); need = .5 * (need + np.sqrt(need ** 2 + 6e-5)) * (1 - goal[k + 'w']); goal[k] = goal[k] + need[:, None] * Y
        WL = R.reach(WL, wr, 'thigh' + k, 'shin' + k, 'foot' + k, goal[k], G[:, ix['foot' + k]])
    return qnorm(WL), wr
def level(R, L, r, fps=HI):
    """markers sit a little higher on one shoe than on the other: both feet get the same standing height, the hips come along"""
    ix, J = R.ix, R.J; G, P = R.fk(L, r); sp = np.hypot(np.gradient(r[:, 0]), np.gradient(r[:, 2])).mean() * fps; lows = {}
    for k in 'LR': t = P[:, ix['toe' + k]]; v = np.hypot(np.gradient(t[:, 0]), np.gradient(t[:, 2])) * fps; y = t[:, 1] - J[ix['toe' + k], 1]; on = (v < max(.35, .2 * sp)) & (y < np.percentile(y, 45)); lows[k] = float(np.median(y[on])) if on.sum() > 3 else float(np.percentile(y, 5))
    m = .5 * (lows['L'] + lows['R']); r = r - m * Y
    for k in 'LR': L = R.reach(L, r, 'thigh' + k, 'shin' + k, 'foot' + k, P[:, ix['foot' + k]] - lows[k] * Y, G[:, ix['foot' + k]])
    return qnorm(L), r
def grounded(R, c, fast=.42, high=.035, dirn=0.):
    """a closed walking or running cycle with clean footprints: right height above the grass, no sliding while a foot carries"""
    ix, J, N, sp = R.ix, R.J, len(c['L']), c['speed']; D = np.array([np.sin(dirn), 0, np.cos(dirn)]); L = np.concatenate([c['L']] * 3); z = np.arange(3 * N)[:, None] / N * c['dur'] * sp; r = np.concatenate([c['r']] * 3) + z * D; P = R.fk(L, r)[1]; on = []; hz = N / c['dur']; lows = []
    for k in 'LR': y = P[:, ix['toe' + k], 1]; v = np.hypot(np.gradient(P[:, ix['toe' + k], 0]), np.gradient(P[:, ix['toe' + k], 2])) * hz; still = (v < max(.5, fast * sp)) & (y < np.percentile(y, 30)); lows.append(np.percentile(y[still], 25) - J[ix['toe' + k], 1]); on.append((v, y))
    r = r - Y * np.mean(lows); marks = []
    for (v, y), lo, k in zip(on, lows, 'LR'):
        c_ = (v < max(.55, fast * sp)) & (y - lo - J[ix['toe' + k], 1] < high + .03 * (v < .35)); c_ = np.convolve(c_, np.ones(5) / 5, 'same') > .5; e = np.flatnonzero(np.diff(c_.astype(int)))
        for a, b in zip(e[:-1], e[1:]):  # no holes while the foot rolls, no grazing touches
            if not c_[a + 1] and b - a < .075 * hz: c_[a + 1:b + 1] = y[a + 1:b + 1].max() - lo - J[ix['toe' + k], 1] < high + .01
        e = np.flatnonzero(np.diff(c_.astype(int)))
        for a, b in zip(e[:-1], e[1:]):
            if c_[a + 1] and b - a < .04 * hz: c_[a + 1:b + 1] = False
        marks.append(c_)
    L2, r2 = pinned(R, L, r, np.stack(marks, 1)); s_ = slice(N, 2 * N); out = r2[s_] - z[s_] * D; return dict(c, L=L2[s_], r=out, on=np.stack(marks, 1)[s_])
def springy(R, L, r, v, least=19., s=7.):
    """runners never stretch a knee: sprinters land with 20 to 30 degrees and push off with about 25 left (155 on average, 141 to 168: Kinematics of Maximal Speed Sprinting, PMC7739839). The toes stay where they are, the heel comes up a little"""
    ix, J = R.ix, R.J; v = np.broadcast_to(np.asarray(v, float), len(L)); w = smooth(2.8, 4.4, v); b0 = 8 + (least - 8) * smooth(3.5, 6.2, v); turn = lambda a, b: (lambda a, b: qnorm(np.concatenate([1 + (a * b).sum(1, keepdims=True), np.cross(a, b)], 1)))(a / np.linalg.norm(a, axis=1, keepdims=True), b / np.linalg.norm(b, axis=1, keepdims=True))
    if w.max() <= 0: return L
    for k in 'LR':
        G, P = R.fk(L, r); h, n, a, t = (P[:, ix[b + k]] for b in ('thigh', 'shin', 'foot', 'toe')); l1, l2 = np.linalg.norm(J[ix['shin' + k]] - J[ix['thigh' + k]]), np.linalg.norm(J[ix['foot' + k]] - J[ix['shin' + k]]); D = np.linalg.norm(a - h, axis=1); b = np.degrees(np.arccos(np.clip((D ** 2 - l1 ** 2 - l2 ** 2) / (2 * l1 * l2), -1, 1)))
        c = b + (b0 + s * np.logaddexp(0, (b - b0) / s) - b) * w; D1 = np.sqrt(l1 ** 2 + l2 ** 2 + 2 * l1 * l2 * np.cos(np.radians(c))); T = h + (a - h) * (D1 / D)[:, None]; Q = qmul(turn(t - a, t - T), G[:, ix['foot' + k]]); L = R.reach(L, r, 'thigh' + k, 'shin' + k, 'foot' + k, T, Q); L[:, ix['toe' + k]] = qmul(qinv(Q), G[:, ix['toe' + k]])
    return qnorm(L)
def take(R, st, speed, turn=0., fps=HI, ph0=0., secs=None):
    """runs along a path: speed is a list of (second, metres per second); gives rotations facing ahead, hips from the ground track, track (x, z, yaw) and contacts"""
    t = np.arange(int((secs or speed[-1][0]) * fps)) / fps; v = np.interp(t, *zip(*speed)); k = np.hanning(31); k /= k.sum(); v = np.convolve(np.pad(v, 15, 'edge'), k, 'valid'); acc = np.gradient(v) * fps; w = np.full(len(t), float(turn)); yaw = np.cumsum(w) / fps
    S = st.c['stride'] * np.where(v < st.c['speed'], np.clip(v / st.c['speed'], .3, 1) ** .62, 1 + .057 * (v - st.c['speed'])) * (1 - .035 * np.clip(acc, 0, 4)); c0 = st.leg['L']['on'].mean(); share = np.clip(c0 * st.c['stride'] / S, .6 * c0, 1.25 * c0)
    ph = np.zeros(len(t)); x_ = ph0  # the ground contact covers the same distance at any pace, so a longer stride means a longer flight
    for i in range(len(t)):
        ph[i] = x_; o = (st.soft['L'][int(x_ % 1 * st.N)] + st.soft['R'][int(x_ % 1 * st.N)]); x_ += v[i] / S[i] / fps * (o * c0 / share[i] + (1 - o) * (.5 - c0) / (.5 - share[i]))
    L, r, on = st.pose(ph, v, acc); x = np.cumsum(np.sin(yaw) * v) / fps; z = np.cumsum(np.cos(yaw) * v) / fps; track = np.stack([x, z, yaw], 1); ix = R.ix; q = qaxis(Y, yaw)
    roll = np.clip(np.arctan(v * w / 9.81) * .8, -.45, .45); rq = qaxis(Z, -roll); L = L.copy(); L[:, 0] = qmul(rq, L[:, 0]); r = qrot(rq, r)  # into the curve, around the spot under the body
    wr = qrot(q, r) + np.stack([x, 0 * x, z], 1); WL = L.copy(); WL[:, 0] = qmul(q, L[:, 0]); G, P = R.fk(WL, wr); J = R.J
    WL, wr2 = pinned(R, WL, wr, on); r = r - (wr - wr2)
    L = WL; L[:, 0] = qmul(qinv(q), WL[:, 0]); return qnorm(L), r, track, on, v
WIDE = .028  # our players' hip joints are 5.6 cm further apart than those of the recorded people: as much to each side for their legs to hang the same way
def astride(R, L, r, wide=WIDE, out=0., sec=.1, fps=HI):
    """the same steps with the feet `wide` metres further out from the middle on each side and the boots turned `out` degrees outwards"""
    ix, n = R.ix, len(L); G, P = R.fk(L, r); h = np.unwrap(heading(G[:, 0])); k = int(3 * sec * fps); w = np.exp(-.5 * (np.arange(-k, k + 1) / (sec * fps)) ** 2); h = np.convolve(np.pad(h, k, 'edge'), w / w.sum(), 'valid'); side = np.stack([np.cos(h), 0 * h, -np.sin(h)], 1)
    for s, sg in (('L', 1.), ('R', -1.)): L = R.reach(L, r, 'thigh' + s, 'shin' + s, 'foot' + s, P[:, ix['foot' + s]] + sg * wide * side, qmul(qaxis(Y, np.full(n, sg * np.radians(out))), G[:, ix['foot' + s]]))
    return qnorm(L)
def tracks(R, c, apart=(.07, .13), out=(4., 11.)):
    """a closed cycle straight ahead whose feet neither cross nor walk a tightrope: distance between the ankles and direction of the boots while they carry, kept within what people do"""
    ix, P = R.ix, R.fk(c['L'], c['r'])[1]; x, a = {}, {}; rest = np.degrees(np.arctan2(*(R.J[ix['toeL']] - R.J[ix['footL']])[[0, 2]]))
    for s, sg in (('L', 1), ('R', -1)): t, f = P[:, ix['toe' + s]], P[:, ix['foot' + s]]; on = t[:, 1] < np.percentile(t[:, 1], 14) + .006; d = np.median(t[on] - f[on], 0); x[s] = np.median(f[on, 0]); a[s] = sg * np.degrees(np.arctan2(d[0], d[2])) - rest
    w, o = x['L'] - x['R'], (a['L'] + a['R']) / 2; w1, o1 = np.clip(w + 2 * WIDE, *apart), np.clip(o, *out); print(f"    {c['src']}: tracks {w*100:.0f} -> {w1*100:.0f} cm apart, boots {o:.0f} -> {o1:.0f} degrees out"); return dict(c, L=astride(R, c['L'], c['r'], (w1 - w) / 2, o1 - o, 1e-3))
def untip(R, L, r, drop=0., lean=0., toes=0.):
    """the same steps in an athletic stance: hips `drop` metres lower over the same footprints, trunk `lean` degrees further forward"""
    ix = R.ix; G, P = R.fk(L, r); ank = {k: P[:, ix['foot' + k]].copy() for k in 'LR'}; fq = {k: G[:, ix['foot' + k]].copy() for k in 'LR'}; h = heading(G[:, 0]); ax = np.stack([np.cos(h), 0 * h, -np.sin(h)], 1); share = {'hips': .35, 'spine': .7, 'chest': 1., 'neck': .5, 'head': 0.}
    for i, n in enumerate(R.bones):
        s = share.get(n, 1. if n[:-1] in ('clav', 'arm', 'fore', 'hand') else 0.)
        if s: a = np.radians(lean * s); G[:, i] = qmul(np.concatenate([np.full((len(h), 1), np.cos(a / 2)), np.sin(a / 2) * ax], 1), G[:, i])
    L, r = R.local(G), r - np.array([0, drop, 0])
    for k in 'LR': L = R.reach(L, r, 'thigh' + k, 'shin' + k, 'foot' + k, ank[k], fq[k])
    return qnorm(L), r
def slower(R, c, v):
    """a closed cycle at a lower pace: shorter, flatter steps in nearly the same rhythm, smaller arm swing"""
    k = v / c['speed']; a = k ** .92; L, r, ix, N = c['L'].copy(), c['r'].copy(), R.ix, len(c['L']); m = np.stack([qcont(L[:, i][:, None])[:, 0] for i in range(L.shape[1])], 1).mean(0); m /= np.linalg.norm(m, axis=-1, keepdims=True); G, P = R.fk(L, r); flat = np.array([1., 0, 0, 0]); T, Q = {}, {}
    for s in 'LR': an = P[:, ix['foot' + s]] - [0, 0, 1] * r; toe = P[:, ix['toe' + s], 1]; on = toe < np.percentile(toe, 25); zm = an[on, 2].mean(); y0 = R.J[ix['foot' + s], 1]; T[s] = np.stack([an[:, 0], y0 + (an[:, 1] - y0) * a ** .8, zm * a + (an[:, 2] - zm) * a + r[:, 2] * a], 1); Q[s] = qpow(G[:, ix['foot' + s]], a ** .5)
    for n in ('armL', 'armR', 'foreL', 'foreR', 'spine', 'chest'): i = ix[n]; L[:, i] = qmul(m[i][None], qpow(qmul(qinv(m[i])[None], L[:, i]), a ** .8))
    y = r[:, 1].mean(); r = np.stack([r[:, 0], y + (r[:, 1] - y) * a, r[:, 2] * a], 1)
    for s in 'LR': L = R.reach(L, r, 'thigh' + s, 'shin' + s, 'foot' + s, T[s], Q[s])
    return dict(c, L=qnorm(L), r=r, speed=v, dur=c['dur'] * a / k, stride=c['stride'] * a)
def turned(R, c, d, base=0., hips=.5, feet=.62, pace=1.):
    """the same steps in another direction: travel turns by d degrees (from `base`, both counted from straight ahead), the hips follow half of it, the chest stays on the play;
    `pace` shortens or stretches the steps along the way"""
    ix, n = R.ix, len(c['L']); L, r = c['L'].copy(), c['r'].copy(); a = np.radians(d); G, P = R.fk(L, r); yaw = lambda w: qaxis(Y, np.full(n, w * a)); D = np.array([np.sin(np.radians(base)), 0, np.cos(np.radians(base))]); k_ = pace ** .92
    share = {'hips': hips, 'spine': .55 * hips, 'chest': .12 * hips, 'neck': 0., 'head': 0.}; out = G.copy()
    for i, b in enumerate(R.bones): w = share.get(b, feet if b[:-1] in ('thigh', 'shin', 'foot', 'toe') else .12 * hips); out[:, i] = qmul(yaw(w), G[:, i])
    def along(x): s = (x @ D)[:, None] * D; return x - s + s * k_
    T = {}
    for s in 'LR': A = P[:, ix['foot' + s]]; m = A.mean(0) * [1, 0, 1]; h = np.array([0, 1, 0]) * A; p = along(A * [1, 0, 1] - m); y0 = R.J[ix['foot' + s], 1]; T[s] = qrot(yaw(hips), np.repeat(m[None], n, 0)) + qrot(yaw(1.), p) + np.array([0, 1, 0]) * (y0 + (h - y0) * k_ ** .8)
    y = r[:, 1].mean(); r2 = qrot(yaw(1.), along(r * [1, 0, 1])) + np.array([0, 1, 0]) * (y + (r - y) * k_); L = R.local(out)
    for s in 'LR': L = R.reach(L, r2, 'thigh' + s, 'shin' + s, 'foot' + s, T[s], out[:, ix['foot' + s]])
    return dict(c, L=qnorm(L), r=r2, speed=c['speed'] * pace, dur=c['dur'] * k_ / pace, stride=c['stride'] * k_, dirn=np.radians(base) + a)
def stanced(R, c, drop, lean, wide=0.):
    """a closed cycle in the low defending stance: hips `drop` lower, trunk `lean` degrees further forward, feet `wide` further apart"""
    L, r = untip(R, c['L'], c['r'], drop, lean); L = np.array(L)
    if wide:
        ix = R.ix; G, P = R.fk(L, r)
        for s, k in (('L', 1), ('R', -1)): L = R.reach(L, r, 'thigh' + s, 'shin' + s, 'foot' + s, P[:, ix['foot' + s]] + np.array([k * wide, 0, 0]), G[:, ix['foot' + s]])
    return dict(c, L=qnorm(L), r=r)
