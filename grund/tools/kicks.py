"""Kicks. Six recorded strikes of a real ball (CMU 10 and 11), turned so that the ball lies in the origin and leaves towards +z.
Seen from there every one of them shows the same thing: the hips pass half a metre beside the ball, because the player leans away
from it, the standing foot lands 0.12 s before the strike about 35 cm beside the ball, and the other arm flies out.
Inside-foot passes were not recorded: they are made from the calmest strike, more upright, with the thigh turned out and a short swing."""
from gait import *
from scipy.interpolate import PchipInterpolator
BALL = .11
def soft(q, sec, fps=HI):
    n = max(1, int(3 * sec * fps)); k = np.exp(-.5 * (np.arange(-n, n + 1) / (sec * fps)) ** 2); k /= k.sum(); q = qcont(q[:, None])[:, 0]; w = np.concatenate([np.repeat(q[:1], n, 0), q, np.repeat(q[-1:], n, 0)]); return qnorm(np.stack([np.convolve(w[:, j], k, 'valid') for j in range(4)], 1))
def settle(R, L):
    """no shaking markers on hands, toes and head"""
    L = L.copy()
    for part, sec in (('toe', .03), ('hand', .04), ('fore', .03), ('arm', .015)):
        for s in 'LR': L[:, R.ix[part + s]] = soft(L[:, R.ix[part + s]], sec)
    for b, sec in (('spine', .02), ('chest', .03), ('neck', .05), ('head', .05)): L[:, R.ix[b]] = soft(L[:, R.ix[b]], sec)
    return L
def steps(R, L, r, fast=1.1, high=.05, least=.07):
    """when each foot carries: slow over the ground and low"""
    P = R.fk(L, r)[1]; out = []
    for k in 'LR':
        t = P[:, R.ix['toe' + k]]; v = np.hypot(np.gradient(t[:, 0]), np.gradient(t[:, 2])) * HI; y = t[:, 1] - R.J[R.ix['toe' + k], 1]; on = (v < fast) & (y < high); on = np.convolve(on, np.ones(5) / 5, 'same') > .5; e = np.flatnonzero(np.diff(np.concatenate([[0], on.astype(int), [0]])))
        for a, b in zip(e[::2], e[1::2]):
            if b - a < least * HI: on[a:b] = False
        out.append(on)
    return np.stack(out, 1)
def strike(R, clip, src, t0=-.7, t1=1.):
    """one recorded kick with the right foot, 120 pictures per second, ball in the origin, hit at index `key`"""
    L, r = clip(src, HI); L, r = level(R, settle(R, L), r); _, P = R.fk(L, r); mid = (P[:, R.ix['footR']] + P[:, R.ix['toeR']]) / 2; V = np.gradient(mid, axis=0) * HI; m = int(np.linalg.norm(V, axis=1).argmax()); d = np.arctan2(V[m - 2:m + 3, 0].mean(), V[m - 2:m + 3, 2].mean())
    a, b = max(0, m + int(t0 * HI)), min(len(L), m + int(t1 * HI)); q = qaxis(Y, np.full(b - a, -d)); o = mid[m] * [1, 0, 1]; L = L[a:b].copy(); r = qrot(q, r[a:b] - o) - [0, 0, BALL + .035]; L[:, 0] = qmul(q, L[:, 0]); on = steps(R, L, r); on[m - a - int(.2 * HI):m - a + int(.16 * HI), 1] = False; L, r = pinned(R, L, r, on)
    return dict(L=L, r=r, on=on, key=m - a, src=src, v=float(np.linalg.norm(V[m])), calm=qnorm(np.stack([qcont(L[:24, i][:, None])[:, 0] for i in range(L.shape[1])], 1).mean(0)))
def upright(R, c, roll, foot='L', trunk=.3):
    """the same kick with less lean: around the standing foot the hips come closer to the ball, the trunk hardly tilts"""
    ix = R.ix; L, r = c['L'].copy(), c['r'].copy(); G, P = R.fk(L, r); n = len(L); p = P[c['key'], ix['toe' + foot]] * [1, 0, 1]; t = (np.arange(n) - c['key']) / HI; w = np.radians(roll) * smooth(-.45, -.12, t) * (1 - smooth(.1, .5, t)); r2 = qrot(qaxis(Z, w), r - p) + p; L[:, 0] = qmul(qaxis(Z, w * trunk), L[:, 0])
    for k in 'LR': L = R.reach(L, r2, 'thigh' + k, 'shin' + k, 'foot' + k, P[:, ix['foot' + k]], G[:, ix['foot' + k]])
    return dict(c, L=qnorm(L), r=r2)
def track(t, keys): return PchipInterpolator([k[0] for k in keys], np.array([k[1] for k in keys], float), extrapolate=True)(np.clip(t, keys[0][0], keys[-1][0]))
def inside(R, c, back=.36, up=.2, through=.46, high=.14, turn=72., knee=42., arms=.55, land=.36):
    """inside-foot pass: thigh turned out, toes outwards and up, short low swing. `back` and `up`: how far behind and above the ball the foot is drawn; `through`, `high`: how far it follows"""
    ix = R.ix; L, r = c['L'].copy(), c['r']; n = len(L); t = (np.arange(n) - c['key']) / HI; G, P = R.fk(L, r); an = P[:, ix['footR']]; y0 = R.J[ix['footR'], 1]; w = smooth(-.34, -.16, t) * (1 - smooth(land - .08, land + .1, t))
    z = track(t, [(-.34, -.62), (-.16, -back - .15), (-.05, -.33), (0, -.15), (.05, .07), (.14, through - .1), (.24, through), (land, through - .06), (.6, through - .06)]); y = track(t, [(-.34, y0 + .1), (-.17, y0 + up), (-.07, y0 + .07), (0, .105), (.06, .135), (.15, y0 + high), (.22, y0 + high * .85), (land, y0), (.6, y0)]); x = track(t, [(-.34, .0), (-.15, -.03), (0, .065), (.1, .1), (.22, .15), (land, .16), (.6, .16)])
    yaw = track(t, [(-.34, -12), (-.15, -48), (-.04, -turn), (.1, -turn), (.22, -turn * .7), (land, -22), (.6, -18)]); pitch = track(t, [(-.34, 30), (-.17, 42), (-.06, 6), (0, -6), (.14, -12), (.25, -4), (land, 0), (.6, 0)]); T = an * (1 - w[:, None]) + np.stack([x, y, z], 1) * w[:, None]; Q = slerp(G[:, ix['footR']], qmul(qaxis(Y, np.radians(yaw)), qaxis(X, np.radians(pitch))), w[:, None])
    k0 = P[:, ix['shinR']] - P[:, ix['thighR']]; a = np.radians(track(t, [(-.34, 8), (-.15, knee * .7), (0, knee), (.15, knee), (land, 14), (.6, 12)])); pole = np.stack([-np.sin(a), 0 * a, np.cos(a)], 1); pole = k0 / np.linalg.norm(k0, axis=1, keepdims=True) * (1 - w[:, None]) + pole * w[:, None]
    # the thigh really turns out: knee cap, shin and foot agree
    L = R.reach(L, r, 'thighR', 'shinR', 'footR', T, Q, pole); L = spun(R, L, r, 'R', pole, w); i = ix['toeR']; L[:, i] = slerp(L[:, i], np.array([1., 0, 0, 0]), w[:, None] * .8)
    for k in 'LR':
        for b in ('arm', 'fore'): i = ix[b + k]; L[:, i] = slerp(c['calm'][i][None], L[:, i], np.full((n, 1), arms))
    return dict(c, L=qnorm(L), r=r)
def spun(R, L, r, k, pole, w):
    """turns thigh and shin around their own length until the knee cap looks where the knee bends"""
    ix = R.ix; G, P = R.fk(L, r); G = G.copy()
    for a, b in (('thigh', 'shin'), ('shin', 'foot')):
        i = ix[a + k]; ax = P[:, ix[b + k]] - P[:, i]; ax = ax / np.linalg.norm(ax, axis=1, keepdims=True); f = qrot(G[:, i], np.repeat(Z[None], len(L), 0)); f = f - ax * (f * ax).sum(1, keepdims=True); g = pole - ax * (pole * ax).sum(1, keepdims=True); an = np.arctan2((np.cross(f, g) * ax).sum(1), (f * g).sum(1)) * w; q = np.concatenate([np.cos(an / 2)[:, None], np.sin(an / 2)[:, None] * ax], 1); G[:, i] = qmul(q, G[:, i])
    return R.local(G)
def cut(R, c, t0, t1, hz=60):
    """a piece of it at `hz` pictures per second, for the game"""
    k = c['key']; n = int(round((t1 - t0) * hz)) + 1; x = np.clip(k + (t0 + np.arange(n) / hz) * HI, 0, len(c['L']) - 1.001); a = x.astype(int); f = (x - a)[:, None]; L = slerp(c['L'][a], c['L'][a + 1], f[:, :, None]); r = c['r'][a] * (1 - f) + c['r'][a + 1] * f; on = np.stack([c['on'][np.clip((k + (t0 + (np.arange(n * 4) / 4) / hz) * HI).round().astype(int), 0, len(c['L']) - 1), s] for s in (0, 1)], 1); marks = [int(sum(int(on[f * 4 + j, s]) << (j + 4 * s) for j in range(4) for s in (0, 1))) for f in range(n)]
    return L, r, dict(loop=0, dur=(n - 1) / hz, key=-t0, ball=1, on=marks)
