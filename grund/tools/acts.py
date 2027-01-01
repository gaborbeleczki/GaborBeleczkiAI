"""Football actions nobody recorded: header, chest, first touch, tackle, throw-in, keeper ... Each one is a handful of key moments laid
over a recorded stance, so it grows out of a natural posture and ends in one. What is not mentioned stays as recorded. Feet are placed on the
grass and stay there, flight follows gravity, and arms and head come a moment after the trunk, as they do in a real body.

Lengths in metres for the 1.82 m rig, angles in degrees, +z forward, +x to the player's left. Channels of a key:
  hip (x, y, z) moves the hips; turn (pitch, yaw, roll) turns them, trunk (flexion, twist, side) bends spine and chest on top of that;
  head (pitch, yaw, roll) against the recorded level gaze: pitch + looks down, yaw + to the left;
  aL, aR = (upper arm), (forearm): directions (outwards, up, forward) seen from the chest; hL, hR = (x, y, z) wrist position instead;
  gL, gR = (fingers), (thumb): where the hand points in space;
  fL, fR = (x, y, z, yaw, pitch[, roll]) ankle position above the grass and how the foot is turned, pitch + = heel up;
  lL, lR = (thigh), (shin), pitch: leg directions (outwards, up, forward) seen from the hips, for feet in the air; kL, kR = where the knee points"""
from gait import *
from kicks import settle, steps, soft
from scipy.interpolate import PchipInterpolator
def E(x=0., y=0., z=0.): x, y, z = np.radians([x, y, z]); return qmul(qmul(qaxis([0, 1, 0], y), qaxis([1, 0, 0], x)), qaxis([0, 0, 1], z))
def unit(v): v = np.asarray(v, float); return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
def frame(a, b): a = unit(a); b = unit(b - a * (a * b).sum(-1, keepdims=True)); return np.stack([a, b, np.cross(a, b)], -1)
def quats(M):
    """rotation matrices (n, 3, 3) to quaternions"""
    return np.stack([quat(m) for m in M])
SG = {'L': 1., 'R': -1.}
def curve(K, t):
    """smooth curve through (time, value) points that never overshoots them"""
    K = sorted(K, key=lambda k: k[0]); T = np.array([k[0] for k in K], float); V = np.array([np.atleast_1d(k[1]) for k in K], float)
    return np.repeat(V[:1], len(t), 0) if len(K) == 1 else PchipInterpolator(T, V)(np.clip(t, T[0], T[-1]))
def act(R, base, keys, dur, air=(), lag=1., start=(), rest=('fL', 'fR'), feet=None, fast=1.1, travel=None):
    """base: recorded loop (L, r, pictures per second); keys: [(time, {channel: value})]; air: [(take-off, landing)];
    start: channels whose first key already holds at 0; rest: channels that keep their last value instead of returning to the stance;
    feet: 'not' + side: when a foot does not carry whatever it looks like, 'on' + side: when it does; travel: how far the match moves him meanwhile, [(time, z)]"""
    ix, J = R.ix, R.J; n = int(round(dur * HI)) + 1; t = np.arange(n) / HI; L0, r0, f0 = base; x = np.clip(t * f0, 0, len(L0) - 1.001); a = x.astype(int); f = (x - a)[:, None]; L = slerp(L0[a], L0[a + 1], f[:, :, None]); r = r0[a] * (1 - f) + r0[a + 1] * f; G0, P0 = R.fk(L, r)
    def pts(c, conv=lambda v: v): return [(k, conv(v[c])) for k, v in keys if c in v]
    def level_(c, dim):  # an offset that starts and ends at nothing
        p = pts(c); z = np.zeros(dim)
        if not p: return np.zeros((n, dim))
        return curve(([] if c in start or p[0][0] <= 0 else [(0., z)]) + p + ([] if c in rest or p[-1][0] >= dur else [(dur, z)]), t)
    def weight(c, ts):
        if not ts: return np.zeros(n)
        return curve(([] if c in start or ts[0] <= 0 else [(0., 0.)]) + [(k, 1.) for k in ts] + ([] if c in rest or ts[-1] >= dur else [(dur, 0.)]), t)[:, 0]
    def only(*cs):  # 1 at the moments that name one of these channels, 0 at all others
        p = [(k, float(any(c in v for c in cs))) for k, v in keys]; return curve(([] if p[0][0] <= 0 else [(0., 0.)]) + p + ([(dur, 0.)] if p[-1][0] < dur else []), t)[:, 0]
    late = lambda A, s: A[np.clip(np.arange(n) - int(round(s * lag * HI)), 0, n - 1)]
    r = r + level_('hip', 3); q = level_('turn', 3); hips = qmul(np.stack([E(*v) for v in q]), L[:, 0])
    for a0, a1 in air:  # flight is a parabola between take-off and landing
        i, j = int(round(a0 * HI)), int(round(a1 * HI)); u = (np.arange(i, j + 1) - i) / HI; T = (j - i) / HI; y0, y1 = r[i, 1], r[j, 1]; r[i:j + 1, 1] = y0 + ((y1 - y0) / T + 4.905 * T) * u - 4.905 * u * u
    L[:, 0] = hips; b = level_('trunk', 3); half = lambda A: np.stack([E(*(v / 2)) for v in A]); L[:, ix['spine']] = qmul(half(b), L[:, ix['spine']]); L[:, ix['chest']] = qmul(half(late(b, .012)), L[:, ix['chest']])
    G, P = R.fk(L, r); h = np.stack([E(*v) for v in late(level_('head', 3), .01)]); yaw = np.stack([E(0, v, 0) for v in q[:, 1] * .6]); H = qmul(qmul(yaw, h), G0[:, ix['head']]); par = R.par
    chest = G[:, ix['chest']]; neck = slerp(qmul(chest, L[:, ix['neck']]), H, np.array(.5)); L[:, ix['neck']] = qmul(qinv(chest), neck); L[:, ix['head']] = qmul(qinv(neck), H)
    # ---- arms: directions from the chest, or the wrist somewhere in space
    for s in 'LR':
        sg = np.array([SG[s], 1, 1]); K = [(k, v['a' + s]) for k, v in keys if 'a' + s in v]
        if K:
            w = late(weight('a' + s, [k for k, _ in K]), .02)[:, None]; u = unit(late(curve([(k, unit(v[0]) * sg) for k, v in K], t), .02)); d = unit(late(curve([(k, unit(v[1]) * sg) for k, v in K], t), .045)); G, P = R.fk(L, r); C = G[:, ix['chest']]; u, d = qrot(C, u), qrot(C, d)
            bend = d - u * (d * u).sum(-1, keepdims=True); ln = np.linalg.norm(bend, axis=-1, keepdims=True); fall = qrot(C, np.repeat(np.array([[.25 * sg[0], -.35, -1.]]), n, 0)); pole = -bend + fall * .12 * np.clip(1 - ln / .5, 0, 1)  # a straight arm keeps its elbow behind it
            back = np.array([0, 0, -1.])
            for b_, c_, D_ in (('arm', 'fore', u), ('fore', 'hand', d)): i = ix[b_ + s]; M = frame(D_, pole) @ frame(J[ix[c_ + s]] - J[i], back).T; g = quats(M); loc = qmul(qinv(R.fk(L, r)[0][:, par[i]]), g); L[:, i] = slerp(L[:, i], loc, w)
            i = ix['hand' + s]; L[:, i] = slerp(L[:, i], np.repeat(np.array([[1., 0, 0, 0]]), n, 0), w * .7)
        K = [(k, v['h' + s]) for k, v in keys if 'h' + s in v]
        if K:
            w = only('h' + s)[:, None]; P = R.fk(L, r)[1]; T = P[:, ix['hand' + s]] * (1 - w) + curve([(k, v[:3]) for k, v in K], t) * w; pole = [(k, v['e' + s]) for k, v in keys if 'e' + s in v]; was = P[:, ix['fore' + s]] - P[:, ix['arm' + s]]; L = R.reach(L, r, 'arm' + s, 'fore' + s, 'hand' + s, T, None, None if not pole else unit(was) * (1 - w) + unit(curve(pole, t)) * w)
        K = [(k, v['g' + s]) for k, v in keys if 'g' + s in v]
        if K:
            w = only('g' + s)[:, None]; i = ix['hand' + s]; sg = np.array([SG[s], 1, 1]); M = frame(curve([(k, unit(v[0]) * sg) for k, v in K], t), curve([(k, unit(v[1]) * sg) for k, v in K], t)) @ frame(J[i] - J[ix['fore' + s]], R.THUMB[s]).T; L[:, i] = slerp(L[:, i], qmul(qinv(R.fk(L, r)[0][:, par[i]]), quats(M)), w)
        K = [(k, E(*v['w' + s])) for k, v in keys if 'w' + s in v]
        if K: w = only('w' + s)[:, None]; i = ix['hand' + s]; L[:, i] = slerp(L[:, i], qmul(L[:, i], qnorm(curve(K, t))), w)
    # ---- legs: every foot has a place on the grass or in the air
    G, P = R.fk(L, r); air_on = np.zeros(n, bool)
    for a0, a1 in air: air_on[int(a0 * HI) + 1:int(a1 * HI)] = True
    for s in 'LR':
        sg = np.array([SG[s], 1, 1]); i, j, k_ = (ix[b_ + s] for b_ in ('thigh', 'shin', 'foot')); l1, l2 = np.linalg.norm(J[j] - J[i]), np.linalg.norm(J[k_] - J[j]); pos, rot, knee = [], [], []
        for k, v in keys:
            m = min(n - 1, int(round(k * HI)))
            if 'f' + s in v: p = v['f' + s]; pos.append((k, np.array([p[0], J[k_, 1] + p[1], p[2]]))); rot.append((k, E(p[4] if len(p) > 4 else 0, p[3] if len(p) > 3 else 0, p[5] if len(p) > 5 else 0)))
            if 'l' + s in v:
                th, sh, pt = v['l' + s]; g = G[m, 0]; th, sh = qrot(g, unit(th) * sg), qrot(g, unit(sh) * sg); pos.append((k, P[m, i] + th * l1 + sh * l2)); e = th - sh * (th @ sh); e = unit(e if np.linalg.norm(e) > .05 else qrot(g, Z)); knee.append((k, e)); M = np.stack([np.cross(-sh, e), -sh, e], 1); rot.append((k, qmul(quat(M), E(pt, 0, 0))))
            if 'q' + s in v:  # a knee on the grass: where it is, where the shin points from there, how far the foot is stretched
                kn, sh, pt = v['q' + s]; sh = unit(sh); th = unit(np.array(kn, float) - P[m, i]); pos.append((k, P[m, i] + th * l1 + sh * l2)); e = th - sh * (th @ sh); e = unit(e if np.linalg.norm(e) > .05 else Y); knee.append((k, e)); M = np.stack([np.cross(-sh, e), -sh, e], 1); rot.append((k, qmul(quat(M), E(pt, 0, 0))))
            if 'k' + s in v: knee.append((k, unit(v['k' + s])))
        b_pos, b_rot = P0[:, k_], G0[:, k_]
        if not pos: T, Q = b_pos, b_rot; w = None
        else:
            w = weight('f' + s, [k for k, _ in pos])[:, None]; qs = qcont(np.stack([k[1] for k in rot])[:, None])[:, 0]; T = b_pos * (1 - w) + curve(pos, t) * w; Q = slerp(b_rot, qnorm(curve([(k[0], q_) for k, q_ in zip(rot, qs)], t)), w)
        was = unit(P[:, j] - P[:, i]) - unit(P[:, k_] - P[:, i]) * (unit(P[:, j] - P[:, i]) * unit(P[:, k_] - P[:, i])).sum(-1, keepdims=True); toward = unit(was + qrot(Q, np.repeat(Z[None], n, 0)) * .15)
        if knee: w = only('k' + s, 'l' + s, 'q' + s)[:, None]; toward = unit(toward * (1 - w) + curve(knee, t) * w)
        # toes do not go through the grass
        toe = T + qrot(Q, np.repeat((J[ix['toe' + s]] - J[k_])[None], n, 0)); T = T + np.stack([0 * t, np.maximum(0, J[ix['toe' + s], 1] - .004 - toe[:, 1]), 0 * t], 1); L = R.reach(L, r, 'thigh' + s, 'shin' + s, 'foot' + s, T, Q, toward); L = faced(R, L, r, s, toward)
        # on tiptoe the toes stay flat
        up = qrot(R.fk(L, r)[0][:, k_], np.repeat(Z[None], n, 0)); pitch = np.arcsin(np.clip(-up[:, 1], -1, 1)); low = R.fk(L, r)[1][:, ix['toe' + s], 1] < J[ix['toe' + s], 1] + .03; L[:, ix['toe' + s]] = qaxis(X, -np.clip(pitch, 0, .9) * np.convolve(low, np.ones(7) / 7, 'same'))
    L, r = above(R, *above(R, *above(R, L, r))); L = qnorm(np.stack([qcont(L[:, i][:, None])[:, 0] for i in range(L.shape[1])], 1)); on = steps(R, L, r, fast)
    if feet is not None:
        for c, s in enumerate('LR'):
            for a0, a1 in feet.get('not' + s, ()): on[int(a0 * HI):int(a1 * HI) + 1, c] = False
            for a0, a1 in feet.get('on' + s, ()): on[int(a0 * HI):int(a1 * HI) + 1, c] = True
    on[air_on] = False
    if travel: r = r - curve([(k, (0, 0, z)) for k, z in travel], t)
    return dict(L=L, r=r, on=on, key=0)
def above(R, L, r):
    """knees and elbows never sink into the grass: they swing around the line from hip to ankle (shoulder to wrist) until they lie on it; where that is not enough the whole body comes up"""
    ix = R.ix; lift = np.zeros(len(L))
    for a, b, c, low in [(x + s, y + s, z + s, h) for s in 'LR' for x, y, z, h in (('thigh', 'shin', 'foot', .058), ('arm', 'fore', 'hand', .05))]:
        G, P = R.fk(L, r); H, K, A = (P[:, ix[j]] for j in (a, b, c)); ax = unit(A - H); C = H + ax * ((K - H) * ax).sum(1, keepdims=True); e = K - C; rad = np.linalg.norm(e, axis=1); u = unit(e); v = np.cross(ax, u); m = rad * np.hypot(u[:, 1], v[:, 1]); psi = np.arctan2(v[:, 1], u[:, 1]); need = (low - C[:, 1]) / np.maximum(m, 1e-6)
        if (K[:, 1] >= low).all(): continue
        beta = np.arccos(np.clip(need, -1, 1)); phi = np.clip(0, psi - beta, psi + beta); phi = np.where(K[:, 1] < low, phi, 0.); lift = np.maximum(lift, np.where(K[:, 1] < low, np.maximum(0, low - C[:, 1] - m), 0))
        k = np.ones(9) / 9; phi = np.convolve(np.pad(phi, 4, mode='edge'), k, 'valid'); pole = u * np.cos(phi)[:, None] + v * np.sin(phi)[:, None]; L = R.reach(L, r, a, b, c, A, G[:, ix[c]], pole)
        if a.startswith('thigh'): L = faced(R, L, r, a[-1], pole)
    if lift.max() > .002: k = np.hanning(37); k /= k.sum(); r = r + np.stack([0 * lift, np.convolve(np.pad(np.maximum.reduce([np.roll(np.pad(lift, 9), d)[9:-9] for d in range(-9, 10)]), 18), k, 'valid'), 0 * lift], 1)
    return L, r
def faced(R, L, r, k, pole):
    """thigh and shin turn around their own length until the knee cap looks where the knee bends"""
    ix = R.ix; G, P = R.fk(L, r); G = G.copy()
    for a, b in (('thigh', 'shin'), ('shin', 'foot')):
        i = ix[a + k]; ax = unit(P[:, ix[b + k]] - P[:, i]); f = qrot(G[:, i], np.repeat(Z[None], len(L), 0)); f = f - ax * (f * ax).sum(1, keepdims=True); g = pole - ax * (pole * ax).sum(1, keepdims=True); an = np.arctan2((np.cross(f, g) * ax).sum(1), (f * g).sum(1)) * .85; q = np.concatenate([np.cos(an / 2)[:, None], np.sin(an / 2)[:, None] * ax], 1); G[:, i] = qmul(q, G[:, i])
    return R.local(G)
# ------------------------------------------------------------------ the actions
S_ = lambda a, b: dict(aL=(a, b), aR=(a, b))  # both arms alike
G_ = lambda a, b: dict(gL=(a, b), gR=(a, b))
def header():
    """from a stand: bow drawn with the hips ahead, the trunk snaps forward, the elbows drive back; chin on the chest, eyes on the ball"""
    return [(.09, dict(hip=(0, -.06, -.06), trunk=(-3, 0, 0), head=(-8, 0, 0), fL=(.16, .07, .13, 6, 0), **S_((.56, -.66, .50), (-.16, .12, .98)))),
            (.17, dict(fL=(.15, 0, .30, 6, 0), fR=(-.17, .0, -.05, -14, 6))),
            (.25, dict(hip=(0, -.08, .07), turn=(-10, 0, 0), trunk=(-25, 0, 0), head=(-2, 0, 0), fR=(-.17, .02, -.08, -16, 22), kL=(.12, 0, 1), **S_((.80, -.34, .50), (-.34, .22, .92)))),
            (.36, dict(hip=(0, -.03, .13), turn=(6, 0, 0), trunk=(10, 0, 0), head=(4, 0, 0), fR=(-.17, .06, -.08, -16, 38), **S_((.80, -.48, -.26), (-.02, .06, 1)))),
            (.47, dict(hip=(0, -.06, .11), turn=(13, 0, 0), trunk=(25, 0, 0), head=(17, 0, 0), fR=(-.17, .06, -.08, -16, 40), **S_((.56, -.66, -.5), (.1, -.5, .86)))),
            (.66, dict(hip=(0, -.05, .09), turn=(6, 0, 0), trunk=(11, 0, 0), head=(6, 0, 0), fL=(.15, 0, .30, 6, 0), fR=(-.17, .02, -.06, -14, 20))), (.9, dict(hip=(0, 0, .1), fR=(-.18, 0, -.05, -12, 0)))]
def leap(one=False):
    """jumping header; `one`: off the left foot with the right knee driving up, as out of a run"""
    k = [(.15, dict(hip=(0, -.21, -.03), turn=(24, 0, 0), trunk=(12, 0, 0), head=(-20, 0, 0), **S_((.34, -.5, -.8), (.08, -.75, .1)))),
         (.33, dict(hip=(0, .14, .04), turn=(2, 0, 0), trunk=(-2, 0, 0), head=(-22, 0, 0), fL=(.14, .10, .02, 4, 50), fR=(-.16, .10, .04, -4, 50), **S_((.42, .0, .9), (-.1, .78, .55)))),
         (.47, dict(turn=(-11, 0, 0), trunk=(-25, 0, 0), head=(-12, 0, 0), lL=((.1, -.97, -.12), (.0, -.5, -.87), 40), lR=((.1, -.97, -.06), (.0, -.42, -.9), 40), **S_((.86, .12, .3), (-.25, .55, .7)))),
         (.59, dict(turn=(8, 0, 0), trunk=(14, 0, 0), head=(2, 0, 0), lL=((.13, -.95, .2), (.0, -.86, -.5), 34), lR=((.13, -.92, .32), (.0, -.9, -.42), 34), **S_((.84, -.3, -.3), (.08, -.1, .98)))),
         (.70, dict(turn=(15, 0, 0), trunk=(24, 0, 0), head=(12, 0, 0), lL=((.14, -.93, .32), (.0, -.98, -.12), 26), lR=((.14, -.9, .42), (.0, -.99, -.1), 26), **S_((.72, -.55, -.38), (.2, -.5, .8)))),
         (.86, dict(hip=(0, .05, .05), turn=(10, 0, 0), trunk=(12, 0, 0), head=(4, 0, 0), fL=(.17, .05, .12, 8, 24), fR=(-.19, .05, .16, -8, 24))),
         (1.0, dict(hip=(0, -.20, .08), turn=(22, 0, 0), trunk=(12, 0, 0), head=(-4, 0, 0), fL=(.17, 0, .12, 8, 0), fR=(-.19, 0, .16, -8, 0), **S_((.72, -.55, .1), (.18, -.25, .9)))), (1.28, dict(hip=(0, -.02, .12)))]
    if one:
        k[1][1].update(fL=(.1, .11, -.02, 2, 54), lR=((.06, -.35, .93), (.0, -.97, -.2), 20), aL=((.45, .1, .88), (-.1, .8, .5)), aR=((.6, -.45, -.5), (.1, -.2, .95))); k[1][1].pop('fR'); k[2][1].update(lL=((.06, -.97, -.24), (.0, -.8, -.6), 46), lR=((.1, -.32, .94), (.0, -.93, -.36), 24)); k[3][1].update(lL=((.08, -.99, -.06), (.0, -.86, -.5), 42), lR=((.14, -.6, .78), (.0, -.95, -.28), 24)); k[4][1].update(lR=((.14, -.82, .55), (.0, -.99, -.1), 20))
    return k
def flick():
    """a flick-on: he lets the ball come over him, rises onto his toes and helps it on with the top of the forehead; the eyes follow it over his head"""
    return [(.10, dict(hip=(0, -.10, -.04), turn=(8, 0, 0), trunk=(6, 0, 0), head=(-26, 0, 0), fL=(.17, 0, .14, 8, 0), fR=(-.17, 0, -.06, -12, 4), **S_((.56, -.70, .44), (-.10, .10, .98)))),
            (.24, dict(hip=(0, -.09, -.02), turn=(4, 0, 0), trunk=(0, 0, 0), head=(-34, 0, 0), **S_((.74, -.58, .34), (-.16, .18, .96)))),
            (.36, dict(hip=(0, .035, .02), turn=(-4, 0, 0), trunk=(-9, 0, 0), head=(-31, 0, 0), fL=(.16, .03, .13, 8, 22), fR=(-.17, .05, -.05, -12, 32), **S_((.86, -.42, .26), (-.12, .22, .96)))),
            (.46, dict(hip=(0, .03, .02), turn=(-6, 0, 0), trunk=(-15, 0, 0), head=(-44, 0, 0), fL=(.16, .03, .13, 8, 20), fR=(-.17, .04, -.05, -12, 30), **S_((.84, -.50, .18), (-.06, .0, 1)))),
            (.64, dict(hip=(0, -.05, .0), turn=(2, 0, 0), trunk=(-3, 0, 0), head=(-22, 0, 0), fL=(.16, 0, .14, 8, 0), fR=(-.17, 0, -.05, -12, 6))), (.9, dict(hip=(0, 0, .02), fR=(-.18, 0, -.05, -12, 0)))]
def leapflick():
    """the same out of a jump"""
    k = leap(); k[1][1].update(trunk=(-4, 0, 0), head=(-26, 0, 0)); k[2][1].update(turn=(-4, 0, 0), trunk=(-8, 0, 0), head=(-34, 0, 0)); k[3][1].update(turn=(-6, 0, 0), trunk=(-14, 0, 0), head=(-32, 0, 0), lL=((.12, -.97, .05), (.0, -.72, -.7), 40), lR=((.13, -.95, .18), (.0, -.78, -.62), 40), **S_((.90, -.22, .22), (-.14, .25, .95)))
    k[4][1].update(turn=(-4, 0, 0), trunk=(-16, 0, 0), head=(-42, 0, 0), lL=((.13, -.96, .18), (.0, -.94, -.3), 30), lR=((.14, -.93, .28), (.0, -.95, -.25), 30), **S_((.86, -.42, .18), (-.05, -.05, 1))); k[5][1].update(turn=(4, 0, 0), trunk=(-4, 0, 0), head=(-24, 0, 0)); return k
def chest():
    """arms wide, chest offered to the ball with the hips ahead, then everything gives way and the eyes follow the ball down"""
    return [(.16, dict(hip=(0, -.05, .0), trunk=(-10, 0, 0), head=(-10, 0, 0), fL=(.17, 0, .2, 8, 0), fR=(-.19, 0, -.1, -14, 0), **S_((.86, -.5, -.02), (.26, .2, .94)))),
            (.30, dict(hip=(0, -.09, .10), turn=(-12, 0, 0), trunk=(-20, 0, 0), head=(6, 0, 0), fR=(-.19, .01, -.1, -14, 14), **S_((.94, -.24, -.24), (.42, .5, .76)))),
            (.43, dict(hip=(0, -.14, .02), turn=(2, 0, 0), trunk=(4, 0, 0), head=(20, 0, 0), fR=(-.19, 0, -.1, -14, 4), **S_((.84, -.52, -.14), (.2, .08, .97)))),
            (.62, dict(hip=(0, -.07, .03), turn=(6, 0, 0), trunk=(10, 0, 0), head=(22, 0, 0))), (.9, dict(fL=(.17, 0, .2, 8, 0), fR=(-.19, 0, -.1, -14, 0)))]
def thighup():
    """right thigh up to meet the ball, then it drops away with it"""
    return [(.13, dict(hip=(.06, -.02, 0), turn=(0, -4, 0), trunk=(2, 0, 0), head=(8, 0, 0), lR=((.12, -.62, .78), (.02, -.93, -.36), 22), **S_((.72, -.62, .2), (.12, -.2, .95)))),
            (.26, dict(hip=(.08, -.01, -.02), turn=(-7, -5, 0), trunk=(6, 0, 0), head=(20, 0, 0), lR=((.14, -.06, .99), (.0, -1, .02), 16), aL=((.84, -.4, .28), (.12, .1, .95)), aR=((.86, -.42, -.12), (.2, -.05, .95)))),
            (.37, dict(hip=(.07, -.04, 0), turn=(0, -4, 0), trunk=(8, 0, 0), head=(24, 0, 0), lR=((.14, -.42, .9), (.0, -.99, -.1), 14))),
            (.55, dict(hip=(.02, -.03, .05), fR=(-.19, 0, .2, -14, 0))), (.8, dict(hip=(0, 0, .08), fL=(.2, 0, .02, 8, 0), fR=(-.19, 0, .2, -14, 0)))]
def trap():
    """first touch with the inside of the right foot: knee out, sole low over the grass, the foot gives way with the ball"""
    return [(.13, dict(hip=(.07, -.05, 0), turn=(3, -8, 0), trunk=(6, 4, 0), head=(12, 0, 0), fR=(-.11, .07, .22, -52, -8), kR=(-.55, 0, .8), aL=((.72, -.6, .3), (.05, -.15, .96)), aR=((.72, -.6, -.22), (.2, -.35, .9)))),
            (.26, dict(hip=(.08, -.07, -.02), turn=(4, -14, 0), trunk=(9, 8, 0), head=(18, 0, 0), fR=(-.03, .055, .36, -78, -8), kR=(-.8, 0, .6), aL=((.8, -.5, .34), (.05, .05, .98)), aR=((.78, -.52, -.3), (.25, -.25, .92)))),
            (.37, dict(hip=(.06, -.09, -.01), turn=(5, -12, 0), trunk=(10, 6, 0), head=(22, 0, 0), fR=(-.06, .05, .2, -74, -4), kR=(-.8, 0, .6))),
            (.52, dict(hip=(.0, -.05, .02), turn=(4, -4, 0), fR=(-.2, 0, .12, -28, 0), kR=(-.3, 0, .95))), (.7, dict(fL=(.2, 0, .02, 8, 0), fR=(-.2, 0, .12, -22, 0)))]
def poke():
    """standing tackle: a long low step, foot turned across the ball, weight behind it"""
    return [(.09, dict(hip=(.03, -.12, .04), turn=(10, 4, 0), trunk=(8, 0, 0), head=(6, 0, 0), fR=(-.12, .09, .36, -14, 4), fL=(.18, 0, 0, 22, 0))),
            (.20, dict(hip=(.0, -.23, .24), turn=(9, 20, 0), trunk=(12, -12, 0), head=(14, 0, 0), fR=(-.05, .05, .88, -42, -14), fL=(.18, .05, -.04, 32, 34), aL=((.74, -.34, .58), (-.1, .0, .99)), aR=((.72, -.5, -.48), (.42, -.45, .6)))),
            (.32, dict(hip=(.0, -.21, .30), turn=(12, 16, 0), trunk=(12, -10, 0), head=(16, 0, 0), fR=(-.07, .0, .84, -30, 0), fL=(.18, .07, -.04, 32, 42))),
            (.55, dict(hip=(.0, -.08, .46), turn=(6, 6, 0), trunk=(8, 0, 0), fL=(.17, .05, .34, 14, 12), fR=(-.09, 0, .84, -24, 0))), (.72, dict(hip=(0, -.02, .5), fL=(.17, 0, .5, 10, 0), fR=(-.1, 0, .84, -20, 0)))]
def block():
    """in the way of a shot: a long low step to his left, foot turned to the ball, hands behind the back where nothing can hit them"""
    back = S_((.40, -.78, -.48), (-.84, -.44, -.14))
    return [(.10, dict(hip=(.05, -.12, .01), turn=(6, 0, 4), trunk=(8, 0, -4), head=(4, 0, 0), fL=(.44, .10, .10, 30, 0), fR=(-.20, 0, 0, -20, 4), **back)),
            (.22, dict(hip=(.15, -.27, .02), turn=(4, 0, 9), trunk=(7, 0, -11), head=(8, 0, 4), fL=(.80, .045, .16, 62, -8), kL=(.45, .25, .85), fR=(-.24, .02, -.02, -28, 20), kR=(-.25, 0, .95), **back)),
            (.38, dict(hip=(.19, -.25, .02), turn=(7, 0, 7), trunk=(11, 0, -7), head=(8, 0, 2), fL=(.80, 0, .16, 50, 0), fR=(-.22, .05, -.02, -26, 34), **back)),
            (.60, dict(hip=(.26, -.10, .02), turn=(5, 0, 0), trunk=(7, 0, 0), fL=(.76, 0, .14, 34, 0), fR=(.02, .07, .0, -12, 24))), (.78, dict(hip=(.32, -.02, .02), fL=(.52, 0, .06, 12, 0), fR=(.10, 0, .0, -10, 0)))]
def slide():
    """sliding tackle: down on the left hip with that leg folded under, right leg stretched low to the ball, left hand on the grass; then he stands up over the front foot"""
    low, prop = dict(fR=(-.11, .05, .84, -12, -36), kR=(.1, 1, .25), fL=(-.2, .03, .2, 75, 62), kL=(1, .06, .4)), dict(hL=(.43, .07, -.40), eL=(.55, .25, -.8), gL=((.45, -.12, -.88), (-.6, .1, -.5)))
    return [(.10, dict(hip=(0, -.32, -.05), turn=(-14, 8, -6), trunk=(12, 0, 0), head=(6, 0, 0), fR=(-.07, .11, .6, -6, -16), fL=(.08, .05, .0, 36, 46), kL=(.75, 0, .65), aL=((.8, -.45, -.2), (.35, -.4, .8)), aR=((.82, .0, .35), (.35, .3, .88)))),
            (.22, dict(hip=(0, -.735, -.06), turn=(-32, 14, -12), trunk=(18, -4, 4), head=(10, 0, 4), aR=((.86, .18, .3), (.4, .55, .72)), **low, **prop)),
            (.52, dict(hip=(0, -.745, -.06), turn=(-42, 16, -16), trunk=(24, -4, 7), head=(12, 0, 6), aR=((.88, .28, .2), (.45, .6, .65)), **low, **prop)),
            (.82, dict(hip=(.02, -.57, .08), turn=(-4, 12, -8), trunk=(20, 0, 0), head=(0, 0, 0), fR=(-.11, 0, .62, -8, 0), kR=(0, .5, .85), fL=(.0, .03, -.04, 30, 66), kL=(.5, -.35, .8), aR=((.6, -.4, .68), (0, .05, .99)), hL=(.42, .14, -.2), eL=(.6, .2, -.8))),
            (1.04, dict(hip=(.0, -.25, .36), turn=(26, 4, 0), trunk=(14, 0, 0), head=(-8, 0, 0), fR=(-.12, 0, .62, -8, 0), fL=(.13, .13, .0, 8, 56), kL=(.1, -.1, 1), aL=((.5, -.55, .66), (0, -.1, .99)), aR=((.6, -.7, -.3), (.15, -.5, .85)))),
            (1.26, dict(hip=(.0, -.05, .64), turn=(10, 0, 0), fL=(.16, 0, .88, 4, 0), fR=(-.12, .06, .62, -8, 30))), (1.45, dict(hip=(0, -.03, .72), fL=(.16, 0, .88, 4, 0), fR=(-.16, 0, .72, -8, 0)))]
HAND = ((.34, .86, .42), (-.42, .55, -.72))  # ball held over the head, elbows bent and pointing forward
def throwhold(): return [(0., dict(hip=(0, -.01, .05), turn=(-3, 0, 0), trunk=(-7, 0, 0), head=(-2, 0, 0), fL=(.13, 0, .2, 6, 0), fR=(-.15, 0, -.16, -12, 14), **S_(*HAND))), (2., dict(hip=(0, -.02, .06), turn=(-3, 0, 0), trunk=(-9, 0, 0), head=(-2, 0, 0), fL=(.13, 0, .2, 6, 0), fR=(-.15, 0, -.16, -12, 14), **S_((.34, .84, .46), (-.42, .48, -.77))))]
def throwin():
    """both feet down, the ball behind the head, the body a drawn bow; hips, trunk and arms follow one another, the back foot drags"""
    return [(0., throwhold()[0][1]),
            (.27, dict(hip=(0, -.08, .12), turn=(-11, 0, 0), trunk=(-25, 0, 0), head=(2, 0, 0), fL=(.13, 0, .2, 6, 0), fR=(-.15, .03, -.16, -12, 30), **S_((.36, .8, .5), (-.4, -.3, -.87)))),
            (.43, dict(hip=(0, -.05, .24), turn=(0, 0, 0), trunk=(-10, 0, 0), head=(2, 0, 0), fR=(-.15, .07, -.13, -12, 50), **S_((.32, .9, .34), (-.38, .4, -.84)))),
            (.51, dict(hip=(0, -.02, .29), turn=(6, 0, 0), trunk=(3, 0, 0), head=(4, 0, 0), fR=(-.15, .08, -.10, -12, 55), **S_((.28, .95, .28), (-.3, .94, .14)))),
            (.58, dict(hip=(0, -.03, .32), turn=(11, 0, 0), trunk=(15, 0, 0), head=(5, 0, 0), fR=(-.15, .08, -.06, -12, 56), **S_((.28, .78, .58), (-.26, .7, .66)))),
            (.70, dict(hip=(0, -.06, .34), turn=(17, 0, 0), trunk=(27, 0, 0), head=(8, 0, 0), fR=(-.15, .08, .0, -12, 56), **S_((.3, .18, .94), (-.12, -.1, .99)))),
            (.86, dict(hip=(0, -.08, .34), turn=(14, 0, 0), trunk=(18, 0, 0), head=(2, 0, 0), fR=(-.16, .06, .16, -12, 42), **S_((.32, -.68, .66), (.0, -.62, .78)))), (1.2, dict(hip=(0, 0, .33), fL=(.13, 0, .2, 6, 0), fR=(-.17, 0, .3, -10, 0)))]
HUG = ((.42, -.8, .42), (-.72, .12, .68))  # ball against the chest, forearms around it
def gkhold(): return [(0., dict(hip=(0, -.01, 0), turn=(-2, 0, 0), trunk=(-2, 0, 0), **S_(*HUG))), (2., dict(hip=(0, -.015, 0), turn=(-2, 0, 0), trunk=(-1, 0, 0), **S_((.42, -.81, .4), (-.72, .1, .69))))]
def gkcatch():
    """shot at the body: hands out behind the ball, then it is pulled into the chest and the trunk closes over it"""
    return [(.14, dict(hip=(0, -.06, .03), turn=(2, 0, 0), trunk=(2, 0, 0), head=(8, 0, 0), **S_((.34, -.42, .84), (-.18, .36, .92)), **G_((-.1, .75, .65), (-.95, .1, .25)))),
            (.30, dict(hip=(0, -.12, -.03), turn=(10, 0, 0), trunk=(20, 0, 0), head=(22, 0, 0), **S_((.44, -.74, .5), (-.74, .05, .66)))),
            (.52, dict(hip=(0, -.05, 0), turn=(4, 0, 0), trunk=(10, 0, 0), head=(8, 0, 0), **S_(*HUG))), (.9, dict(hip=(0, .05, 0), turn=(-4, 0, 0), trunk=(-2, 0, 0), **S_(*HUG)))]
def gkscoop():
    """ball along the ground: down behind it with one knee across, fingers on the grass, rolled up into the arms"""
    return [(.12, dict(hip=(0, -.22, .04), turn=(26, 0, 0), trunk=(18, 0, 0), head=(4, 0, 0), fR=(-.16, 0, -.18, -20, 30), **S_((.2, -.8, .55), (-.1, -.85, .5)))),
            (.26, dict(hip=(0, -.48, .02), turn=(40, 0, 0), trunk=(30, 0, 0), head=(-6, 0, 0), fL=(.17, 0, .16, 14, 0), fR=(-.16, .07, -.38, -24, 54), kR=(.35, 0, .94), hL=(.09, .15, .46), hR=(-.09, .15, .46), eL=(.6, .2, -.6), eR=(-.6, .2, -.6))),
            (.46, dict(hip=(0, -.44, .04), turn=(34, 0, 0), trunk=(30, 0, 0), head=(4, 0, 0), fR=(-.16, .07, -.38, -24, 54), kR=(.35, 0, .94), hL=(.1, .52, .44), hR=(-.1, .5, .44), eL=(.7, -.2, -.6), eR=(-.7, -.2, -.6))),
            (.68, dict(hip=(0, -.24, .12), turn=(20, 0, 0), trunk=(18, 0, 0), head=(2, 0, 0), fR=(-.17, .1, -.1, -12, 40), **S_(*HUG))), (.95, dict(hip=(0, .04, .14), turn=(-4, 0, 0), trunk=(-2, 0, 0), fL=(.17, 0, .16, 8, 0), fR=(-.18, 0, .12, -10, 0), **S_(*HUG)))]
def gkhigh():
    """cross or high ball: off the left foot, right knee up for protection, both hands over the head"""
    return [(.13, dict(hip=(0, -.18, .0), turn=(16, 0, 0), trunk=(8, 0, 0), head=(-26, 0, 0), **S_((.4, -.5, -.6), (.1, -.5, .6)))),
            (.30, dict(hip=(0, .14, .05), turn=(0, 0, 0), trunk=(-6, 0, 0), head=(-34, 0, 0), fL=(.1, .11, .0, 4, 54), lR=((.08, -.3, .95), (.0, -.98, -.15), 20), **S_((.3, .72, .62), (-.12, .9, .4)))),
            (.48, dict(turn=(-4, 0, 0), trunk=(-10, 0, 0), head=(-34, 0, 0), lL=((.06, -.99, -.08), (.0, -.9, -.42), 44), lR=((.1, -.2, .98), (.0, -.97, -.24), 22), **S_((.26, .93, .24), (-.16, .95, .24)), **G_((-.05, .97, .2), (-.97, .0, .2)))),
            (.64, dict(turn=(6, 0, 0), trunk=(8, 0, 0), head=(-6, 0, 0), lL=((.08, -.98, .1), (.0, -.96, -.28), 30), lR=((.12, -.7, .7), (.0, -.99, -.1), 20), **S_((.4, .0, .9), (-.5, .5, .7)))),
            (.76, dict(hip=(0, .04, .06), fL=(.15, .05, .1, 6, 24), fR=(-.17, .06, .24, -6, 20))),
            (.92, dict(hip=(0, -.16, .09), turn=(16, 0, 0), trunk=(18, 0, 0), head=(6, 0, 0), fL=(.15, 0, .1, 6, 0), fR=(-.17, 0, .24, -8, 0), **S_(*HUG))), (1.2, dict(hip=(0, .04, .14), turn=(-4, 0, 0), trunk=(-2, 0, 0), **S_(*HUG)))]
def gkthrow():
    """long throw: side-on, the straight arm swings over the top while the left foot lands in front"""
    return [(0., dict(hip=(0, -.01, 0), turn=(-2, 0, 0), trunk=(-2, 0, 0), **S_(*HUG))),
            (.20, dict(hip=(0, -.05, -.07), turn=(-2, -48, 0), trunk=(-4, -14, 6), head=(0, 20, 0), fL=(.1, .12, .28, 10, 10), fR=(-.16, 0, -.1, -62, 0), aL=((.6, -.05, .8), (.1, .1, .99)), aR=((.72, -.58, -.36), (.45, -.62, -.62)))),
            (.36, dict(hip=(0, -.10, .2), turn=(0, -44, 4), trunk=(-10, -22, -4), head=(0, 26, 0), fL=(.12, 0, .68, 4, 0), fR=(-.16, 0, -.1, -62, 8), aL=((.55, .22, .8), (.1, .3, .95)), aR=((.72, .1, -.68), (.5, .2, -.84)))),
            (.49, dict(hip=(0, -.09, .36), turn=(8, -4, 0), trunk=(4, 10, -12), head=(0, 4, 0), fL=(.12, 0, .68, 4, 0), fR=(-.15, .07, -.06, -38, 44), aL=((.6, -.66, .1), (-.1, -.1, .98)), aR=((.38, .86, .22), (.12, .96, .24)))),
            (.62, dict(hip=(0, -.10, .42), turn=(18, 18, 0), trunk=(22, 16, 0), head=(-4, -16, 0), fR=(-.15, .09, .02, -28, 56), aL=((.56, -.7, -.44), (.1, -.5, .8)), aR=((.0, .05, 1), (-.4, -.35, .84)))),
            (.84, dict(hip=(0, -.06, .48), turn=(10, 10, 0), trunk=(12, 8, 0), fR=(-.16, .07, .42, -16, 22), aR=((.3, -.72, .62), (-.3, -.5, .8)))), (1.15, dict(hip=(0, 0, .56), fL=(.12, 0, .68, 4, 0), fR=(-.18, 0, .6, -12, 0)))]
def gkroll():
    """short ball out: a long low step, the arm swings past the knee like a bowler's and lets the ball go on the grass"""
    return [(0., dict(hip=(0, -.01, 0), turn=(-2, 0, 0), trunk=(-2, 0, 0), **S_(*HUG))),
            (.19, dict(hip=(0, -.08, .04), turn=(6, -24, 0), trunk=(10, -10, 0), head=(4, 10, 0), fL=(.1, .10, .30, 6, -4), fR=(-.16, 0, .0, -20, 0), aL=((.46, -.52, .74), (-.15, .15, .98)), aR=((.34, -.80, -.52), (.14, -.74, -.66)))),
            (.42, dict(hip=(0, -.33, .36), turn=(24, -4, 0), trunk=(26, 4, 0), head=(-24, 0, 0), fL=(.12, 0, .72, 4, 0), fR=(-.17, .09, -.20, -14, 52), aL=((.74, -.52, .42), (.3, -.3, .9)), hR=(-.16, .33, .78), eR=(-.5, -.2, -.8))),
            (.60, dict(hip=(0, -.30, .44), turn=(20, 4, 0), trunk=(20, 8, 0), head=(-20, -6, 0), fL=(.12, 0, .72, 4, 0), fR=(-.17, .09, -.14, -14, 54), aL=((.72, -.6, .3), (.3, -.4, .87)), aR=((.14, .0, .99), (-.14, .28, .95)))),
            (.80, dict(hip=(0, -.12, .52), turn=(8, 2, 0), trunk=(10, 2, 0), fR=(-.16, .08, .36, -12, 26), aR=((.3, -.7, .64), (-.1, -.4, .9)))), (1.05, dict(hip=(0, 0, .60), fL=(.12, 0, .72, 4, 0), fR=(-.18, 0, .58, -12, 0)))]
def puntrun(t):
    """how far the match carries a keeper during his drop kick: two steps, then he rolls out (the same curve as in match.ts)"""
    u = np.arange(0, t + 1e-9, .002); sm = lambda a, b, x: (lambda q: q * q * (3 - 2 * q))(np.clip((x - a) / (b - a), 0, 1)); return float((1.8 * sm(.05, .2, u) * (1 - .62 * sm(.6, .76, u)) * sm(1.3, .95, u)).sum() * .002)
def punt():
    """drop kick: two steps, the ball falls from stretched arms, the leg swings through it and on up to the chest"""
    z = puntrun; A, B, C, D, F_, H_, I_ = (z(t) for t in (.18, .34, .48, .64, .78, .98, 1.14)); end = z(1.35)
    return [(0., dict(hip=(0, -.01, 0), turn=(-2, 0, 0), trunk=(-2, 0, 0), **S_(*HUG))),
            (.18, dict(hip=(0, -.05, A), turn=(4, 6, 0), trunk=(6, 0, 0), head=(16, 0, 0), fL=(.11, 0, .02, 4, 18), fR=(-.13, .05, A + .26, -4, 0), hL=(.10, 1.10, A + .46), hR=(-.10, 1.10, A + .46), eL=(.6, -.5, -.4), eR=(-.6, -.5, -.4))),
            (.34, dict(hip=(0, -.06, B), turn=(0, -8, 0), trunk=(8, 4, 0), head=(20, 0, 0), fL=(.11, .10, B + .22, 4, -4), fR=(-.14, 0, A + .28, -8, 12), hL=(.12, 1.04, B + .54), hR=(-.12, 1.04, B + .54), eL=(.6, -.5, -.4), eR=(-.6, -.5, -.4))),
            (.48, dict(hip=(0, -.10, C), turn=(-8, -24, 0), trunk=(2, 16, 4), head=(20, 8, 0), fL=(.12, 0, C + .34, 6, 0), lR=((-.10, -.84, -.53), (-.04, -.24, -.97), 38), aL=((.80, -.12, .55), (.5, .05, .86)), aR=((.66, -.70, -.22), (.30, -.72, .6)))),
            (.64, dict(hip=(0, -.07, D), turn=(-12, 4, 0), trunk=(2, -8, 4), head=(22, -4, 0), fL=(.12, 0, C + .34, 6, 0), lR=((.04, -.60, .80), (.02, -.66, .75), 46), aL=((.74, .02, .68), (.12, .2, .97)), aR=((.68, -.64, -.38), (.42, -.86, -.1)))),
            (.78, dict(hip=(0, .0, F_), turn=(-18, 14, 0), trunk=(16, -18, 0), head=(4, -6, 0), fL=(.12, .05, C + .36, 4, 36), lR=((.12, .06, .99), (.1, .0, .99), 48), aL=((.42, -.1, .9), (-.35, .12, .93)), aR=((.72, -.48, -.52), (.5, -.68, -.52)))),
            (.98, dict(hip=(0, -.05, H_), turn=(-2, 8, 0), trunk=(12, -8, 0), head=(0, 0, 0), fL=(.12, .04, C + .37, 4, 30), fR=(-.11, .26, H_ + .46, -4, -8), aL=((.56, -.7, .44), (.1, -.35, .93)), aR=((.6, -.78, .1), (.2, -.5, .84)))),
            (1.14, dict(hip=(0, -.09, I_), turn=(6, 0, 0), trunk=(10, 0, 0), fL=(.12, .08, C + .42, 4, 42), fR=(-.13, 0, I_ + .26, -6, 0))), (1.35, dict(hip=(0, -.01, end), fL=(.13, 0, end + .02, 8, 0), fR=(-.15, 0, I_ + .26, -8, 0)))]
def dive(kind):
    """to his left. A short step towards the ball, the near leg pushes off while the far knee swings through, body and arms make one long line to the
    ball; he lands on the side of hip and ribs with the ball in front of him, pulls it in, and comes up over the lower knee and the far foot.
    Seen from the point the match moves, so the foot that pushes stays behind"""
    HIGH, MID, LOW = (kind == k for k in ('high', 'mid', 'low')); up, side, e = (.20, .20, .84 if HIGH else .68)[0], None, (.84 if HIGH else .68 if MID else .36)
    lie = dict(turn=(0, 8, -84), trunk=(8, 0, 9), head=(6, 0, 12)); k = [(.07, dict(hip=(-.05, -.07 if not LOW else -.16, .03), turn=(8, 6, -10), trunk=(8, 0, -4), fL=(.20, 0, .12, 26, 4), fR=(-.46, 0, .1, -6, 16), aL=((.7, -.3, .65), (.0, .5, .87)), aR=((.5, -.35, .8), (-.3, .5, .8))))]
    if LOW:
        k += [(.20, dict(hip=(-.06, -.36, .05), turn=(8, 8, -46), trunk=(10, 0, -8), head=(4, 0, 14), fL=(-.14, .05, .1, 30, 40), kL=(.5, 0, .85), fR=(-.72, .06, .1, -4, 46), aL=((.45, .3, .84), (.25, .5, .83)), aR=((.05, .45, .89), (-.3, .6, .74)))),
              (.34, dict(hip=(0, -.60, .03), turn=(2, 8, -76), trunk=(6, 0, -2), head=(-4, 0, 20), lL=((.0, -.9, .42), (.0, -.86, -.5), 30), lR=((.08, -.66, .74), (.0, -.8, -.6), 26), aL=((.12, .93, .34), (-.02, .96, .28)), aR=((.0, .93, .37), (-.2, .95, .24)))),
              (.44, dict(hip=(0, -.635, .0), **lie, lL=((.0, -.84, .54), (.0, -.86, -.5), 30), lR=((-.08, -.6, .8), (.0, -.78, -.62), 20), aL=((.1, .9, .42), (-.1, .9, .42)), aR=((.02, .86, .5), (-.3, .88, .36))))]
    else:
        y0, mid, r0, r1 = (.02, .2, -40, -58) if HIGH else (-.06, .1, -46, -78)
        k += [(.20, dict(hip=(-.10, y0, .04), turn=(4, 10, r0), trunk=(0, 0, -6), head=(-4, 0, 16), fL=(-.20, .05, .12, 30, 50), kL=(.3, 0, .95), lR=((.1, -.35, .93), (.0, -.86, -.5), 26), aL=((.62, .55, .56), (.3, .85, .42)), aR=((.1, .6, .79), (-.25, .85, .46)))),
              (.34, dict(hip=(.0, mid, .03), turn=(-2, 8, r1), trunk=(-7, 0, -5), head=(-6, 0, 22), lL=((.04, -.97, -.24), (.0, -.9, -.44), 46), lR=((.1, -.62, .78), (.0, -.84, -.54), 34), aL=((.18, .97, .18), (.02, .99, .14)), aR=((.0, .97, .25), (-.2, .96, .2)))),
              (e - .1, dict(turn=(0, 8, -80), trunk=(0, 0, 2), head=(0, 0, 18), lL=((.04, -.96, .28), (.0, -.9, -.44), 36), lR=((.04, -.78, .62), (.0, -.86, -.5), 30), aL=((.16, .93, .33), (-.04, .95, .3)), aR=((.0, .9, .43), (-.25, .92, .3)))),
              (e, dict(hip=(0, -.635, .0), **lie, lL=((.0, -.88, .48), (.0, -.86, -.5), 30), lR=((-.06, -.66, .75), (.0, -.8, -.6), 22), aL=((.1, .9, .42), (-.1, .9, .42)), aR=((.02, .86, .5), (-.3, .88, .36))))]
    d = 1.1 if LOW else 1.25; g = max(e + .22, d - .18)
    k += [(g, dict(hip=(0, -.63, .0), turn=(0, 10, -80), trunk=(22, 0, 9), head=(14, 0, 8), lL=((.0, -.6, .8), (.0, -.76, -.65), 20), lR=((-.1, -.4, .92), (.0, -.86, -.5), 10), aL=((.3, .25, .92), (-.55, .2, .8)), aR=((.3, .0, .95), (-.75, .1, .65)))),
          (d + .12, dict(hip=(-.02, -.56, .05), turn=(14, 16, -48), trunk=(24, 0, 14), head=(4, 0, 10), qL=((-.24, .07, .36), (-.55, .03, -.83), 50), fR=(-.30, 0, .42, -6, 0), kR=(-.35, .5, .8), hL=(.42, .07, .24), eL=(.7, .3, -.5), aR=((.5, -.55, .66), (-.35, -.1, .93)))),
          (d + .24, dict(hip=(-.02, -.46, .07), turn=(24, 12, -26), trunk=(22, 0, 7), head=(-2, 0, 5), qL=((-.12, .065, .30), (-.20, .04, -.98), 40), fR=(-.30, 0, .39, -7, 0), kR=(-.28, .45, .85), hL=(.40, .08, .28), eL=(.7, .2, -.6), aR=((.5, -.62, .6), (-.2, -.15, .95)))),
          (d + .34, dict(hip=(-.02, -.36, .1), turn=(32, 8, -10), trunk=(20, 0, 2), head=(-8, 0, 0), qL=((-.02, .07, .27), (.12, .22, -.97), 5), fR=(-.30, 0, .36, -8, 0), kR=(-.2, .4, .9), aL=((.5, -.7, .5), (-.05, -.5, .86)), aR=((.5, -.7, .5), (-.05, -.2, .98)))),
          (d + .55, dict(hip=(0, -.06, .06), turn=(6, 0, 0), trunk=(4, 0, 0), head=(-4, 0, 0), fL=(.24, 0, .1, 12, 0), fR=(-.29, 0, .18, -12, 0)))]
    return k
OPEN, FIST = ((.90, .42, .1), (.62, .77, .14)), ((.72, -.56, .4), (-.12, .92, .37))
def kneeslide():
    """down on both knees at full speed, arms wide, head back; fists, arms up again, then he gets up"""
    kn = dict(fL=(.17, .0, -.30, 8, 160), fR=(-.17, .0, -.30, -8, 160), kL=(.16, -.3, .94), kR=(-.16, -.3, .94))
    return [(.14, dict(hip=(0, -.30, -.02), turn=(-6, 0, 0), trunk=(-4, 0, 0), fL=(.15, .06, -.28, 6, 80), fR=(-.15, .06, -.22, -6, 70), kL=(.1, 0, 1), kR=(-.1, 0, 1), **S_((.86, -.3, .1), (.45, .5, .74)))),
            (.30, dict(hip=(0, -.57, -.12), turn=(-20, 0, 0), trunk=(-12, 0, 0), head=(-4, 0, 0), **kn, **S_((.94, .2, .1), (.7, .68, .2)))),
            (.95, dict(hip=(0, -.59, -.14), turn=(-26, 0, 0), trunk=(-16, 0, 0), head=(-12, 0, 0), **kn, **S_(*OPEN))),
            (1.45, dict(hip=(0, -.56, -.10), turn=(-8, 0, 0), trunk=(8, 0, 0), head=(6, 0, 0), **S_(*FIST))), (1.62, dict(hip=(0, -.55, -.09), turn=(-4, 0, 0), trunk=(14, 0, 0), **S_((.7, -.66, .26), (-.1, .84, .53)))),
            (2.1, dict(hip=(0, -.5, -.04), turn=(-10, 0, 0), trunk=(-10, 0, 0), head=(-14, 0, 0), **kn, **S_((.66, .74, .1), (.3, .95, .05)))),
            (2.55, dict(hip=(.03, -.42, .02), turn=(12, 0, 0), trunk=(12, 0, 0), head=(-6, 0, 0), fL=(.17, 0, .34, 6, 0), kL=(.15, .5, .85), fR=(-.15, .03, -.28, -8, 70), **S_((.5, -.75, .43), (-.1, -.3, .95)))),
            (3.0, dict(hip=(0, -.04, .22), turn=(8, 0, 0), fL=(.17, 0, .34, 6, 0), fR=(-.16, .05, -.05, -8, 40))), (3.3, dict(hip=(0, 0, .24), fR=(-.17, 0, .2, -8, 0)))]
def armsup(): return [(0., S_((.60, .78, .16), (.30, .95, .1))), (.24, S_((.62, .74, .24), (.22, .96, .16))), (.5, S_((.56, .82, .1), (.34, .94, .04))), (1., S_((.60, .78, .16), (.30, .95, .1)))]
def despair():
    """a chance gone: hands on the head, he looks up, folds forward, lets the arms drop"""
    top = S_((.64, .72, .26), (-.86, .40, -.30)); return [(.34, dict(trunk=(-6, 0, 0), head=(-12, 0, 0), **top)), (.9, dict(hip=(0, -.01, .02), turn=(-2, 0, 0), trunk=(-8, 0, 0), head=(-18, 0, 0), **top)), (1.5, dict(hip=(0, -.05, -.05), turn=(12, 0, 0), trunk=(20, 0, 0), head=(20, 0, 0), **S_((.66, .68, .32), (-.86, .42, -.28)))),
            (2.1, dict(hip=(0, -.03, -.02), turn=(6, 0, 0), trunk=(14, 0, 0), head=(22, 0, 0), **S_((.6, -.5, .62), (-.3, .6, .74)))), (2.8, dict())]
def clap():
    """applause in front of the chest, fingers up"""
    shut, wide = dict(hL=(.062, 1.22, .29), hR=(-.058, 1.20, .29)), dict(hL=(.19, 1.20, .26), hR=(-.17, 1.17, .27)); e = dict(eL=(.75, -.6, -.3), eR=(-.75, -.6, -.3)); g, h = G_((-.16, .72, .67), (-.2, .66, -.72)), G_((-.05, .72, .69), (-.1, .68, -.72))
    return [(0., dict(trunk=(3, 0, 0), **shut, **e, **g)), (.19, dict(trunk=(2, 0, 0), **wide, **e, **h)), (.38, dict(trunk=(3, 0, 0), **shut, **e, **g))]
def card():
    """referee: hand to the pocket, arm straight up, look at the player"""
    return [(.28, dict(hR=(-.08, 1.27, .17), eR=(-.8, -.55, -.1), head=(8, 0, 0))), (.55, dict(turn=(-1, 0, 0), trunk=(-3, 0, 2), hR=(-.24, 2.02, .1), eR=(-.8, 0, -.5), gR=((.05, 1, .1), (-.5, 0, .85)), head=(0, 0, 0))), (1.4, dict(turn=(-1, 0, 0), trunk=(-3, 0, 2), hR=(-.24, 2.03, .09), eR=(-.8, 0, -.5), gR=((.05, 1, .1), (-.5, 0, .85)))), (1.8, dict())]
def flagup():
    """assistant referee: the flag goes up at the side of the body, arm straight, eyes on the field"""
    top = dict(turn=(-1, 0, 0), trunk=(-2, 0, 2), aR=((.14, .99, .05), (.03, 1, .02)), gR=((.03, 1, .03), (-.5, 0, .85)), head=(0, 0, 0)); return [(.2, dict(aR=((.93, .1, .36), (.5, .76, .42)), gR=((.5, .76, .42), (-.5, .2, .8)))), (.42, top), (2.05, top), (2.3, dict(aR=((.9, .0, .4), (.6, .5, .6)))), (2.65, dict())]
def point(): return [(.3, dict(turn=(0, 0, 0), trunk=(0, 10, 0), aR=((.3, .02, .95), (.06, .04, 1)), gR=((.1, .03, 1), (-.9, .4, 0)))), (1.25, dict(trunk=(0, 11, 0), aR=((.3, .05, .95), (.06, .07, 1)), gR=((.1, .06, 1), (-.9, .4, 0)))), (1.65, dict())]
def skill():
    """step-over with the right foot: it circles the ball from the inside, the shoulder drops with it, then the other foot takes the ball away"""
    return [(.09, dict(hip=(.04, -.07, .01), turn=(7, 10, 4), trunk=(7, 6, -4), head=(8, 0, 0), fR=(.0, .15, .30, -4, 4), fL=(.19, 0, -.02, 6, 0), aL=((.74, -.6, -.3), (.2, -.3, .93)), aR=((.6, -.62, .5), (-.15, .0, .98)))),
            (.2, dict(hip=(-.03, -.11, .03), turn=(8, -10, -8), trunk=(9, -8, -8), head=(10, 0, 6), fR=(-.32, .12, .48, -26, -4), fL=(.19, 0, -.02, 8, 10), aL=((.86, -.34, .36), (.1, .1, .98)), aR=((.82, -.55, -.15), (.3, -.2, .93)))),
            (.3, dict(hip=(-.14, -.13, .07), turn=(8, -8, -6), trunk=(9, -4, -4), fR=(-.42, 0, .24, -18, 0), fL=(.19, .02, -.02, 10, 24))),
            (.42, dict(hip=(-.06, -.08, .12), turn=(8, 8, 4), trunk=(8, 6, 4), fL=(.14, .08, .34, 6, 0), fR=(-.42, 0, .24, -18, 4), aR=((.74, -.55, .38), (0, .0, .99)), aL=((.72, -.62, -.3), (.2, -.3, .93)))), (.56, dict(hip=(0, -.02, .2), fL=(.17, 0, .36, 6, 0), fR=(-.3, .05, .2, -14, 20)))]
def juggle():
    """keeps the ball up with both insteps, one kick every 0.55 s: short flick from the knee, toes level, arms out, eyes on the ball"""
    def one(t, k):
        s = SG[k]; o = 'R' if k == 'L' else 'L'; lift = dict(hip=(-s * .07, -.03, -.01), turn=(-3, 0, 0), trunk=(8, 0, s * 4), head=(26, 0, 0), **{'f' + k: (s * .12, .30, .40, s * 4, 2), 'k' + k: (s * .15, .2, 1), 'f' + o: (-s * .13, 0, .0, -s * 8, 0)})
        return [(t, lift), (t + .11, {**lift, 'f' + k: (s * .12, .24, .38, s * 4, 4)}), (t + .30, dict(hip=(0, -.05, 0), turn=(2, 0, 0), trunk=(9, 0, 0), head=(24, 0, 0), **{'f' + k: (s * .15, 0, .02, s * 8, 0)}))]
    arms = S_((.8, -.56, .2), (.25, -.1, .96)); k = one(.16, 'R') + one(.71, 'L'); return [(0., dict(hip=(0, -.04, 0), trunk=(8, 0, 0), head=(24, 0, 0), fL=(.14, 0, .01, 8, 0), fR=(-.13, .06, .1, -6, 18), **arms))] + k + [(1.1, dict(hip=(0, -.04, 0), trunk=(8, 0, 0), head=(24, 0, 0), fL=(.14, 0, .01, 8, 0), fR=(-.13, .06, .1, -6, 18), **arms))]
FLY = dict(high=(.84, 1.8), mid=(.68, 1.8), low=(.36, 1.65))
ACTS = dict(header=(header, 'alert', .9, dict(key=.36)), leap=(leap, 'alert', 1.28, dict(key=.59, air=[(.33, .86)])), leap2=(lambda: leap(True), 'alert', 1.28, dict(key=.59, air=[(.33, .86)])), flick=(flick, 'alert', .9, dict(key=.36)), leapflick=(leapflick, 'alert', 1.28, dict(key=.59, air=[(.33, .86)])), chest=(chest, 'alert', .9, dict(key=.3)), thighup=(thighup, 'alert', .8, dict(key=.26)), trap=(trap, 'alert', .7, dict(key=.26)),
            poke=(poke, 'alert', .72, dict(key=.2, travel=[(0, 0), (.06, 0), (.6, .34)])), block=(block, 'alert', .78, dict(key=.22, feet=dict(onR=[(0, .3)]))), slide=(slide, 'alert', 1.45, dict(key=.22, travel=[(0, 0), (.78, 0), (1.42, .68)], feet=dict(notL=[(0, .98)], notR=[(0, .76)]))),
            throwhold=(throwhold, 'alert', 4., dict(key=0., loop=1)), throwin=(throwin, 'alert', 1.2, dict(key=.51, travel=[(0, 0), (.36, 0), (1.1, .3)])), gkhold=(gkhold, 'idle', 4., dict(key=0., loop=1)), gkcatch=(gkcatch, 'gkalert', .9, dict(key=.14)), gkscoop=(gkscoop, 'gkalert', .95, dict(key=.26)), gkhigh=(gkhigh, 'gkalert', 1.2, dict(key=.48, air=[(.3, .76)])), gkthrow=(gkthrow, 'idle', 1.15, dict(key=.49, travel=[(0, 0), (.2, 0), (1.1, .5)])), gkroll=(gkroll, 'idle', 1.05, dict(key=.42, travel=[(0, 0), (.15, 0), (1., .54)])), punt=(punt, 'idle', 1.35, dict(key=.64, travel=[(k / 40, puntrun(k / 40)) for k in range(55)])),
            **{'dive' + k: (lambda k=k: dive(k), 'gkready', d, dict(key=.34, air=[] if k == 'low' else [(.2, e)], feet=dict(notL=[(0, d - .1)], notR=[(0, d - .3)], onL=[(0, .19)], onR=[(0, .07)]))) for k, (e, d) in FLY.items()},
            kneeslide=(kneeslide, 'alert', 3.3, dict(key=0., feet=dict(notL=[(0, 2.4)], notR=[(0, 2.9)]))), armsup=(armsup, 'idle', 1., dict(key=0., loop=1)), despair=(despair, 'idle', 2.8, dict(key=0.)), clap=(clap, 'idle', .38, dict(key=0., loop=1)), card=(card, 'idle', 1.8, dict(key=0.)), flagup=(flagup, 'idle', 2.65, dict(key=0.)), point=(point, 'idle', 1.65, dict(key=0.)), skill=(skill, 'alert', .56, dict(key=.2, travel=[(0, 0), (.1, 0), (.56, .16)])), juggle=(juggle, 'idle', 1.1, dict(key=.16, loop=1)))
KEEP = dict(header=('fL', 'fR', 'hip'), leap=('fL', 'fR', 'hip'), leap2=('fL', 'fR', 'hip'), flick=('fL', 'fR', 'hip'), leapflick=('fL', 'fR', 'hip'), chest=('fL', 'fR'), thighup=('fL', 'fR', 'hip'), trap=('fL', 'fR'), poke=('fL', 'fR', 'hip'), block=('fL', 'fR', 'hip'), slide=('fL', 'fR', 'hip'), throwin=('fL', 'fR', 'hip'), gkthrow=('fL', 'fR', 'hip'), punt=('fL', 'fR', 'hip'), gkroll=('fL', 'fR', 'hip'), kneeslide=('fL', 'fR', 'hip'), skill=('fL', 'fR', 'hip'), divehigh=('fL', 'fR'), divemid=('fL', 'fR'), divelow=('fL', 'fR'))
ALL = ('hip', 'turn', 'trunk', 'head', 'aL', 'aR', 'fL', 'fR')
TOUCH = ('header', 'leap', 'leap2', 'flick', 'leapflick', 'chest', 'thighup', 'trap', 'poke', 'block', 'throwin', 'gkthrow', 'gkroll', 'punt', 'gkcatch', 'gkscoop', 'gkhigh')
def touch(R, name, L, r):
    """centre of the ball at the moment it meets forehead, chest, thigh, foot or hands"""
    ix = R.ix; G, P = (a[0] for a in R.fk(L, r)); at = lambda b, v: P[ix[b]] + qrot(G[ix[b]], np.array(v, float))
    if name in ('header', 'leap', 'leap2'): return at('head', (0, .092, .222))
    if name in ('flick', 'leapflick'): return at('head', (0, .255, .165))
    if name == 'chest': return at('chest', (0, .145, .285))
    if name == 'thighup': return P[ix['thighR']] * .38 + P[ix['shinR']] * .62 + qrot(G[ix['thighR']], np.array([0, 0, .185]))
    if name == 'trap': return (P[ix['footR']] + P[ix['toeR']]) / 2 * [1, 0, 1] + [0, .11, 0] + qrot(G[ix['footR']], np.array([.145, 0, 0])) * [1, 0, 1]
    if name == 'poke': return P[ix['toeR']] * [1, 0, 1] + [0, .11, 0] + unit(qrot(G[ix['footR']], np.array([.5, 0, 1])) * [1, 0, 1]) * .14
    if name == 'block': return P[ix['toeL']] * [1, 0, 1] * .6 + P[ix['footL']] * [1, 0, 1] * .4 + [-.02, .11, .15]
    if name == 'punt': return (P[ix['footR']] + P[ix['toeR']]) / 2 + qrot(G[ix['footR']], unit(np.array([.0, .8, .6]))) * .135
    if name in ('gkthrow', 'gkroll'): return P[ix['handR']] + qrot(G[ix['foreR']], unit(R.J[ix['handR']] - R.J[ix['foreR']])) * .1
    return (P[ix['handL']] + P[ix['handR']]) / 2 + qrot(G[ix['foreL']], unit(R.J[ix['handL']] - R.J[ix['foreL']])) * .08
def make(R, name, stance, hz=60):
    """one of the actions above as a clip: local rotations, hips, details; `stance(name)` gives a recorded loop"""
    from kicks import cut
    fn, base, dur, m = ACTS[name]; m = dict(m); air, key, loop, feet, travel = m.pop('air', ()), m['key'], m.get('loop', 0), m.pop('feet', None), m.pop('travel', None); k = fn(); end = ALL if k[-1][0] >= dur and name.startswith('gk') else KEEP.get(name, ())
    if loop: end = ALL + ('hL', 'hR', 'eL', 'eR', 'kL', 'kR'); k = [*k, (dur, k[0][1])] if k[-1][0] < dur else k
    c = act(R, stance(base), k, dur, air, start=end if k[0][0] == 0 else (), rest=end, feet=feet, travel=travel); c['key'] = int(round(key * HI)); L, r, o = cut(R, c, -key, dur - key, 30 if loop and dur > 2 else hz); o.pop('ball'); o.update(loop=loop, dur=dur, key=key, xz=1)
    if name in TOUCH: k_ = int(round(key / dur * (len(L) - 1))); o['at'] = [round(float(v), 4) for v in touch(R, name, L[k_:k_ + 1], r[k_:k_ + 1])]
    if loop: w = np.clip((np.arange(len(L)) / (len(L) - 1) - .6) / .4, 0, 1); w = w * w * (3 - 2 * w); L = slerp(L, np.repeat(L[:1], len(L), 0), w[:, None, None]); r = r * (1 - w[:, None]) + r[:1] * w[:, None]; o['speed'] = o['dir'] = 0
    return L, r, o
