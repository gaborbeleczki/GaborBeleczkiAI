"""Fast running. The recordings of athletes reach about 5.5 m/s; everything faster was run stiffly because the hall was short.
So the sprint is grown from the best recorded stride (102_10) after what is measured on footballers and sprinters: the stride gets
quicker, the knee comes up higher, the heel folds closer, the arms drive more, and the trunk leans with the acceleration."""
from bvhlib import *
HI = 120; X = np.array([1., 0, 0]); Y = np.array([0, 1., 0]); Z = np.array([0, 0, 1.])
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(x, float) - a) / (b - a), 0, 1))
def qpow(q, k): q = np.where(q[..., :1] < 0, -q, q); w = np.clip(q[..., :1], -1, 1); a = np.arccos(w); s = np.sin(a); ax = np.where(s > 1e-6, q[..., 1:] / np.maximum(s, 1e-6), 0); return np.concatenate([np.cos(a * k), ax * np.sin(a * k)], -1)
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
    H = np.stack([qmul(slerp(idq, dq, np.array(.5 * k / T)), qmul(slerp(idq, dp, np.array(.5 * (1 - k / T))), L[k])) for k in range(T + 1)]); Hm, _ = R.mirror(H, r); full = np.concatenate([H[:-1], Hm[:-1]]); fr = np.concatenate([r[:-1], rm[:-1]]); N = len(full)
    _, P = R.fk(full, fr); a = int((P[:, ix['footL'], 2] - P[:, 0, 2]).argmax()); return dict(L=np.roll(full, -a, 0), r=np.roll(fr, -a, 0), dur=N / fps, speed=sp, src=src, err=e, stride=2 * disp)
class Stride:
    """the recorded stride as a function of phase, and how it changes with pace"""
    def __init__(s, R, cyc):
        s.R, s.c, ix = R, cyc, R.ix; s.N = N = len(cyc['L']); s.L = np.stack([qcont(cyc['L'][:, i][:, None])[:, 0] for i in range(cyc['L'].shape[1])], 1); G, P = R.fk(s.L, cyc['r']); s.leg = {}; d = lambda a, b: P[:, ix[b]] - P[:, ix[a]]
        for k in 'LR':
            th, sh = d('thigh' + k, 'shin' + k), d('shin' + k, 'foot' + k); a = np.degrees(np.arctan2(th[:, 2], -th[:, 1])); kn = a - np.degrees(np.arctan2(sh[:, 2], -sh[:, 1])); q = P[:, ix['toe' + k]] + [0, 0, 1] * np.arange(N)[:, None] / N * cyc['stride']; v = np.hypot(np.gradient(q[:, 0]), np.gradient(q[:, 2])) * N / cyc['dur']; v[[0, -1]] = v[[1, -2]]
            h = P[:, ix['toe' + k], 1]; on = (v < .36 * cyc['speed']) & (h < np.percentile(h, 8) + .045); s.leg[k] = dict(lift=int(a.argmax()) / N, flex=int(kn.argmax()) / N, on=on, th=a, kn=kn)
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
    goal = {}
    for side, k in enumerate('LR'):  # the carrying foot stays where it landed, flat on the grass
        c = on[:, side]; i = 0; toe = P[:, ix['toe' + k]]; low = J[ix['toe' + k], 1]; W = np.zeros(len(t)); add = np.zeros((len(t), 3))
        while i < len(t):
            if not c[i]: i += 1; continue
            j = i
            while j < len(t) and c[j]: j += 1
            m = (i + j) // 2; n0, n1 = max(0, i - 9), min(len(t), j + 9); seg = np.arange(n0, n1); d = toe[m] * [1, 0, 1] + [0, low, 0] - toe[seg]; d[:, 1] = low - toe[seg, 1]; d = np.where((seg < i)[:, None], d[max(0, i - n0)], np.where((seg >= j)[:, None], d[min(len(d) - 1, j - 1 - n0)], d)); w_ = np.minimum(smooth(n0 - 1, i, seg), 1 - smooth(j - 1, n1, seg)); nw = w_ > W[seg]; add[seg[nw]] = d[nw]; W[seg[nw]] = w_[nw]; i = j
        goal[k] = P[:, ix['foot' + k]] + add * W[:, None]; goal[k + 'w'] = W
    drop = np.zeros(len(t))
    for k in 'LR':  # hips sink a little where a straight leg would not reach the ground
        l_ = .993 * (np.linalg.norm(J[ix['shin' + k]] - J[ix['thigh' + k]]) + np.linalg.norm(J[ix['foot' + k]] - J[ix['shin' + k]])); H = P[:, ix['thigh' + k]]; d = goal[k] - H; h = np.hypot(d[:, 0], d[:, 2]); drop = np.maximum(drop, (-d[:, 1] - np.sqrt(np.maximum(l_ ** 2 - h ** 2, .2))) * (goal[k + 'w'] > .5))
    w3 = np.hanning(17); w3 /= w3.sum(); mx = np.array([drop[max(0, i - 4):i + 5].max() for i in range(len(t))]); drop = np.convolve(np.pad(np.maximum(mx, 0), 8, 'edge'), w3, 'valid'); r = r - drop[:, None] * Y; wr = wr - drop[:, None] * Y
    for k in 'LR': goal[k] = goal[k] - (drop * (1 - goal[k + 'w']))[:, None] * Y; WL = R.reach(WL, wr, 'thigh' + k, 'shin' + k, 'foot' + k, goal[k], G[:, ix['foot' + k]])
    L = WL; L[:, 0] = qmul(qinv(q), WL[:, 0]); return qnorm(L), r, track, on, v
