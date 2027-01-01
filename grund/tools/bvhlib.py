"""BVH parsing and retargeting onto the game rig (rest pose = identity rotations, metres, +y up, facing +z)."""
import numpy as np, re, json, gzip; from pathlib import Path
def qmul(a, b):
    w1, x1, y1, z1 = np.moveaxis(a, -1, 0); w2, x2, y2, z2 = np.moveaxis(b, -1, 0)
    return np.stack([w1*w2-x1*x2-y1*y2-z1*z2, w1*x2+x1*w2+y1*z2-z1*y2, w1*y2-x1*z2+y1*w2+z1*x2, w1*z2+x1*y2-y1*x2+z1*w2], -1)
def qinv(q): return q * np.array([1, -1, -1, -1.])
def qrot(q, v): u = q[..., 1:]; t = 2 * np.cross(u, v); return v + q[..., :1] * t + np.cross(u, t)
def qaxis(ax, a): ax = np.asarray(ax, float); ax = ax / np.linalg.norm(ax); a = np.asarray(a, float); return np.concatenate([np.cos(a / 2)[..., None], np.sin(a / 2)[..., None] * ax], -1)
def qbetween(a, b):
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b); c = np.cross(a, b); w = 1 + a @ b
    q = np.array([w, *c]) if w > 1e-6 else np.array([0, 1, 0, 0.]); return q / np.linalg.norm(q)
def quat(M):
    """rotation matrix to quaternion"""
    t = np.trace(M)
    if t > 0: s = np.sqrt(t + 1) * 2; q = [s / 4, (M[2, 1] - M[1, 2]) / s, (M[0, 2] - M[2, 0]) / s, (M[1, 0] - M[0, 1]) / s]
    else: i = int(np.argmax(np.diag(M))); j, k = (i + 1) % 3, (i + 2) % 3; s = np.sqrt(max(1e-9, M[i, i] - M[j, j] - M[k, k] + 1)) * 2; q = [0] * 4; q[0] = (M[k, j] - M[j, k]) / s; q[i + 1] = s / 4; q[j + 1] = (M[j, i] + M[i, j]) / s; q[k + 1] = (M[k, i] + M[i, k]) / s
    q = np.array(q); return q / np.linalg.norm(q)
def qnorm(q): return q / np.linalg.norm(q, axis=-1, keepdims=True)
def qcont(q):  # sign continuity along axis 0
    q = q.copy()
    for i in range(1, len(q)): s = (q[i] * q[i-1]).sum(-1) < 0; q[i][s] *= -1
    return q
def slerp(a, b, t):
    d = (a * b).sum(-1, keepdims=True); b = np.where(d < 0, -b, b); return qnorm(a * (1 - t) + b * t)
def load(path):
    s = open(path, errors='ignore').read(); h, m = s.split('MOTION'); names, par, off, st, ch = [], [], [], [], []
    for ln in h.splitlines():
        t = ln.split()
        if not t: continue
        if t[0] in ('ROOT', 'JOINT'): names.append(t[1]); par.append(st[-1] if st else -1); cur = len(names) - 1; end = False
        elif t[0] == 'End': end = True; cur = -9
        elif t[0] == '{': st.append(cur)
        elif t[0] == '}': st.pop()
        elif t[0] == 'OFFSET' and cur >= 0: off.append(list(map(float, t[1:4])))
    ls = m.strip().splitlines(); D = np.array([list(map(float, l.split())) for l in ls[2:] if l.strip()]); ft = float(ls[1].split()[-1])
    e = np.radians(D[:, 3:].reshape(len(D), -1, 3)); Q = qmul(qmul(qaxis([0, 0, 1], e[:, :, 0]), qaxis([0, 1, 0], e[:, :, 1])), qaxis([1, 0, 0], e[:, :, 2]))
    off = np.array(off); G = np.zeros_like(Q); P = np.zeros(Q.shape[:2] + (3,))
    for i, p in enumerate(par):
        if p < 0: G[:, i] = Q[:, i]; P[:, i] = D[:, :3]
        else: G[:, i] = qmul(G[:, p], Q[:, i]); P[:, i] = P[:, p] + qrot(G[:, p], off[i][None])
    return dict(names=names, G=G, P=P, fps=1 / ft)
MAP = {'hips':'Hips','spine':'LowerBack','chest':'Spine1','neck':'Neck','head':'Head'}
for s, n in (('L', 'Left'), ('R', 'Right')): MAP.update({f'clav{s}':f'{n}Shoulder',f'arm{s}':f'{n}Arm',f'fore{s}':f'{n}ForeArm',f'hand{s}':f'{n}Hand',f'thigh{s}':f'{n}UpLeg',f'shin{s}':f'{n}Leg',f'foot{s}':f'{n}Foot',f'toe{s}':f'{n}ToeBase'})
PERF = json.load(open(Path(__file__).with_name('performers.json')))
def frames(ax, fw, ax0, fw0):
    """rotations taking the rest frame (ax0 along the bone, fw0 to the front) to the frames (ax, fw), one per row"""
    def fr(a, f): a = a / np.linalg.norm(a, axis=-1, keepdims=True); f = f - a * (f * a).sum(-1, keepdims=True); f = f / np.linalg.norm(f, axis=-1, keepdims=True); return np.stack([a, f, np.cross(a, f)], -1)
    M = fr(ax, fw) @ fr(np.asarray(ax0, float), np.asarray(fw0, float)).T; return np.stack([quat(x) for x in M])
class Rig:
    def __init__(self, path):
        d = gzip.decompress(open(path, 'rb').read()); n = int.from_bytes(d[:4], 'little'); h = json.loads(d[4:4+n]); self.bones = h['bones']; self.par = h['parents']; self.J = np.array(h['joints']); self.ix = {b: i for i, b in enumerate(self.bones)}
    def fk(self, L, root):  # local quats (T,B,4), root pos (T,3) -> global q, joint positions
        G = np.zeros_like(L); P = np.zeros(L.shape[:-1] + (3,))
        for i, p in enumerate(self.par):
            if p < 0: G[:, i] = L[:, i]; P[:, i] = root
            else: G[:, i] = qmul(G[:, p], L[:, i]); P[:, i] = P[:, p] + qrot(G[:, p], (self.J[i] - self.J[p])[None])
        return G, P
    def local(self, G):
        L = G.copy()
        for i, p in enumerate(self.par):
            if p >= 0: L[:, i] = qmul(qinv(G[:, p]), G[:, i])
        return qnorm(L)
    # the recordings' T pose: elbows bend about an axis turned 30 degrees away from the vertical, palms face the floor (thumbs forward).
    # the player's rest pose: elbows bent 46 degrees, thumbs in the direction of the bend
    HINGE = {'L': np.array([-.12, -.86, .5]), 'R': np.array([-.12, .86, -.5])}; THUMB = {'L': np.array([-.474, .538, .697]), 'R': np.array([.474, .538, .697])}
    def aligned(self, ix, P0):
        """rotation that brings every limb bone from the player's rest pose into the recording's T pose, joints bending the right way"""
        J, I, out = self.J, self.ix, {}
        def frame(ax, side): ax = ax / np.linalg.norm(ax); side = side - ax * (side @ ax); side = side / np.linalg.norm(side); return np.stack([ax, side, np.cross(ax, side)], 1)
        for s in 'LR':
            up, fo = J[I['fore' + s]] - J[I['arm' + s]], J[I['hand' + s]] - J[I['fore' + s]]; h = np.cross(up, fo); p = lambda b: P0[ix[MAP[b + s]]]; ut, ft = p('fore') - p('arm'), p('hand') - p('fore')
            for b, r0, t0 in (('arm', frame(up, h), frame(ut, self.HINGE[s])), ('fore', frame(fo, h), frame(ft, self.HINGE[s])), ('hand', frame(fo, self.THUMB[s]), frame(ft, np.array([0, 0, 1.])))): out[b + s] = quat(t0 @ r0.T)
            for b, c in (('thigh', 'shin'), ('shin', 'foot')): out[b + s] = qbetween(J[I[c + s]] - J[I[b + s]], p(c) - p(b))
        return out
    def retarget(self, m, fps=30, cal=None):
        """cal: how this performer's recordings describe an upright stance (see performers.json): the pitch of each bone in degrees and how far
        the hip joints were guessed too far forward (dz) and too low (dy); all of it is taken out again. toes: how far the boots are turned outwards to point the way most people's do"""
        ix = {n: i for i, n in enumerate(m['names'])}; step = m['fps'] / fps; T = len(m['G']) - 1; fr = np.arange(0, T - 1, step); a = fr.astype(int) + 1; b = np.minimum(a + 1, T); f = (fr - fr.astype(int))[:, None, None]
        Gs = slerp(m['G'][a], m['G'][b], f); Ps = m['P'][a] * (1 - f) + m['P'][b] * f; R0, P0 = m['G'][0], m['P'][0]; J = self.J; I = self.ix; G = np.zeros((len(fr), len(self.bones), 4)); A = self.aligned(ix, P0); c = dict(PERF['*'], **(cal or {})); X = np.array([1., 0, 0])
        turn = lambda n, k=0: (lambda q: qmul(q, qaxis(X, np.radians(-k))[None]) if k else q)(qmul(Gs[:, ix[n]], qinv(R0[ix[n]])[None]))
        hips, low, chest, head = turn('Hips', c['hips']), turn('LowerBack', c['spine']), turn('Spine1', c['chest']), turn('Head', c['head'])
        G[:, I['hips']] = hips; G[:, I['spine']] = slerp(low, chest, np.array(.4)); G[:, I['chest']] = chest; G[:, I['neck']] = slerp(chest, head, np.array(.5)); G[:, I['head']] = head
        for s in 'LR':
            for b_ in ('clav', 'arm', 'fore', 'hand', 'foot', 'toe'):
                n = b_ + s; q = turn(MAP[n], c['foot'] if b_ in ('foot', 'toe') else 0); G[:, I[n]] = qmul(q, A[n][None]) if n in A else q
                if b_ in ('foot', 'toe') and c.get('toes'): G[:, I[n]] = qmul(qaxis([0, 1, 0], np.radians(c['toes'] if s == 'L' else -c['toes']))[None], G[:, I[n]])  # shoes were fitted pointing too far inwards or outwards
            # recorded in tight suits: arms that brushed past a slim body get room for loose clothes, hanging ones more than raised ones; forearms that crossed in front of the belly turn outwards
            sg = 1 if s == 'L' else -1; u = qrot(G[:, I['arm' + s]], (J[I['fore' + s]] - J[I['arm' + s]])[None]); u = u / np.linalg.norm(u, axis=1, keepdims=True); hang = np.clip(-qrot(qinv(chest), u)[:, 1] / .8, 0, 1); hang = hang * hang * (3 - 2 * hang)
            q = qmul(qmul(chest, qaxis([0, 0, 1], sg * np.radians(c.get('out', 0)) * hang)), qinv(chest)); v = qrot(q, u); t_ = sg * np.radians(c.get('turn', 0)) * hang; q2 = np.concatenate([np.cos(t_ / 2)[:, None], np.sin(t_ / 2)[:, None] * -v], 1)
            for b_ in ('arm', 'fore', 'hand'): G[:, I[b_ + s]] = qmul(q2, qmul(q, G[:, I[b_ + s]]))
            if c.get('open'):  # elbows folded tighter than joggers hold them
                f = lambda n, k: (lambda v: v / np.linalg.norm(v, axis=1, keepdims=True))(qrot(G[:, I[n + s]], (J[I[k + s]] - J[I[n + s]])[None])); u, v = f('arm', 'fore'), f('fore', 'hand'); h = np.cross(u, v); h = h / np.maximum(np.linalg.norm(h, axis=1, keepdims=True), 1e-6); be = np.degrees(np.arccos(np.clip((u * v).sum(1), -1, 1))); t_ = -np.radians(c['open']) * np.clip((be - 30) / 50, 0, 1); q = np.concatenate([np.cos(t_ / 2)[:, None], np.sin(t_ / 2)[:, None] * h], 1)
                for b_ in ('fore', 'hand'): G[:, I[b_ + s]] = qmul(q, G[:, I[b_ + s]])
            ax = J[I['hand' + s]] - J[I['fore' + s]]; ax = ax / np.linalg.norm(ax); q = qmul(qinv(G[:, I['fore' + s]]), G[:, I['hand' + s]]); q = np.where(q[:, :1] < 0, -q, q); tw = 2 * np.arctan2(q[:, 1:] @ ax, q[:, 0]); G[:, I['fore' + s]] = qmul(G[:, I['fore' + s]], qaxis(ax, tw * .45))  # the forearm turns along its length: it carries part of what the wrist does
        ln = lambda P, h, k: np.linalg.norm(P[h] - P[k]); sc = (ln(J, I['thighL'], I['shinL']) + ln(J, I['shinL'], I['footL'])) / (ln(P0, ix['LeftUpLeg'], ix['LeftLeg']) + ln(P0, ix['LeftLeg'], ix['LeftFoot'])); Ps = Ps * sc
        hipc = (Ps[:, ix['LeftUpLeg']] + Ps[:, ix['RightUpLeg']]) / 2 + qrot(hips, np.array([0, c['dy'], c['dz']])[None]); hj = (J[I['thighL']] + J[I['thighR']]) / 2 - J[0]; root = hipc - qrot(hips, hj[None]); fl = []
        for s, S in (('L', 'Left'), ('R', 'Right')):  # soles on the ground: height of the ankle while the foot carries
            t = Ps[:, ix[S + 'ToeBase']]; an = Ps[:, ix[S + 'Foot'], 1]; v = np.linalg.norm(np.gradient(t, axis=0), axis=1) * fps; k = v <= max(.25, np.percentile(v, 25)); k &= an < np.percentile(an[k], 60) + .02; fl.append(J[I['foot' + s], 1] - np.percentile(an[k], 30))
        up = np.array([0, np.mean(fl), 0]); root = root + up; z = np.array([0, 0, 1.])
        for s, S in (('L', 'Left'), ('R', 'Right')):  # legs reach from the corrected hips to the recorded ankles, knees bending the way they did
            th, sh, ft = J[I['thigh' + s]], J[I['shin' + s]], J[I['foot' + s]]; H = root + qrot(hips, (th - J[0])[None]); W = Ps[:, ix[S + 'Foot']] + up; d = W - H; D_ = np.linalg.norm(d, axis=1, keepdims=True); l1, l2 = np.linalg.norm(sh - th), np.linalg.norm(ft - sh); D1 = np.clip(D_, abs(l1 - l2) + .02, (l1 + l2) * .9985); e = d / D_
            fw = qrot(qmul(turn(MAP['thigh' + s]), A['thigh' + s][None]), z[None]); fw = fw - e * (fw * e).sum(1, keepdims=True); fw /= np.linalg.norm(fw, axis=1, keepdims=True); ca = (l1 * l1 + D1 * D1 - l2 * l2) / (2 * l1 * D1); K = H + e * l1 * ca + fw * l1 * np.sqrt(np.maximum(0, 1 - ca * ca)); N = H + e * D1
            for n, u, w, r in (('thigh', K - H, fw, sh - th), ('shin', N - K, fw, ft - sh)): G[:, I[n + s]] = frames(u, w, r, z)
        L = self.local(G); L = np.stack([qcont(L[:, i][:, None])[:, 0] for i in range(L.shape[1])], 1); L = self.mended(L, fps); G, P = self.fk(L, root); root[:, 1] -= np.percentile(np.minimum(P[:, I['toeL'], 1] - J[I['toeL'], 1], P[:, I['toeR'], 1] - J[I['toeR'], 1]), 4)
        return L, root
    def true(self, L, sides='LR'):
        """a knee is a hinge: the thigh turns along its length until the shin folds straight back from it. Hip, knee, ankle and boot stay where they are"""
        L = L.copy(); J, I = self.J, self.ix; X = np.array([1., 0, 0]); un = lambda v: v / np.linalg.norm(v)
        for s in sides:
            i, j, k = (I[b + s] for b in ('thigh', 'shin', 'foot')); r1, r2 = un(J[j] - J[i]), un(J[k] - J[j]); q = L[:, j]; u = qrot(q, r2[None]); c = u @ r1; p = u - c[:, None] * r1; l = np.linalg.norm(p, axis=1); m = X - r1 * (X @ r1); ml = np.linalg.norm(m); m = m / ml; n = np.cross(r1, m)
            want = -np.arccos(np.clip((r2[0] - c * (X @ r1)) / (np.maximum(l, 1e-6) * ml), -1, 1)); phi = (np.arctan2(p @ n, p @ m) - want + np.pi) % (2 * np.pi) - np.pi; w = np.clip((np.arctan2(l, c) - .1) / .3, 0, 1); w = w * w * (3 - 2 * w) * (np.abs(phi) < 1.9); a = phi * w / 2
            tw = np.concatenate([np.cos(a)[:, None], np.sin(a)[:, None] * r1], 1); v = qrot(qinv(tw), u); t = np.arctan2(r2[1] * v[:, 2] - r2[2] * v[:, 1], r2[1] * v[:, 1] + r2[2] * v[:, 2]) / 2; h = np.stack([np.cos(t), np.sin(t), 0 * t, 0 * t], 1); g = qrot(h, r2[None]); new = qmul(qnorm(np.concatenate([1 + (g * v).sum(1, keepdims=True), np.cross(g, v)], 1)), h)
            L[:, k] = qmul(qinv(qmul(tw, new)), qmul(q, L[:, k])); L[:, i] = qmul(L[:, i], tw); L[:, j] = new
        return qnorm(L)
    def hinged(self, L):
        """toes only bend up and a little down: they neither twist nor point sideways"""
        L = self.true(L)
        for s in 'LR': q = L[:, self.ix['toe' + s]]; a = 2 * np.arctan2(q[:, 1], q[:, 0]); a = np.clip((a + np.pi) % (2 * np.pi) - np.pi, -1.05, .35) / 2; L[:, self.ix['toe' + s]] = np.stack([np.cos(a), np.sin(a), 0 * a, 0 * a], 1)
        return L
    def mended(self, L, fps):
        """in some takes the markers of heel and toe changed places while the leg swung through: for a few frames the boot points backwards. No ankle turns further than about 65 degrees from a right angle: such frames follow from the good ones around them"""
        L = self.hinged(L)
        for b_, far, fast in (('foot', 1.15, 99), ('arm', 9, 28), ('fore', 9, 32)):
            for s in 'LR':
                q = L[:, self.ix[b_ + s]]; n = len(q); step = 2 * np.arccos(np.clip(np.abs((q[1:] * q[:-1]).sum(1)), 0, 1)) * fps > fast  # and no arm turns half around within a frame
                bad = 2 * np.arccos(np.clip(np.abs(q[:, 0]), 0, 1)) > far; bad[1:] |= step; bad[:-1] |= step
                if not bad.any() or bad.all(): continue
                w = max(1, int(round(.035 * fps))); bad = np.convolve(bad, np.ones(2 * w + 1), 'same') > .5; ok = np.where(~bad)[0]
                if not len(ok): continue
                for t in np.where(bad)[0]:
                    k = np.searchsorted(ok, t); a = ok[max(0, k - 1)]; b = ok[min(len(ok) - 1, k)]; u = 0 if b <= a else np.clip((t - a) / (b - a), 0, 1); L[t, self.ix[b_ + s]] = slerp(q[a], q[b], np.array(u * u * (3 - 2 * u)))
        return L
    def reach(self, L, root, up, lo, end, T, Q=None, pole=None):
        """bends one limb so that its end (ankle, wrist) gets to T (n,3) turned like Q (n,4); knee or elbow towards pole, or the way it pointed before: a knee goes along when its foot is moved"""
        J, I = self.J, self.ix; G, P = self.fk(L, root); i, j, k = I[up], I[lo], I[end]; A = P[:, i]; l1, l2 = np.linalg.norm(J[j] - J[i]), np.linalg.norm(J[k] - J[j]); d = np.asarray(T, float) - A; D_ = np.linalg.norm(d, axis=1, keepdims=True); D1 = np.clip(D_, abs(l1 - l2) + .02, (l1 + l2) * .9985); e = d / D_
        leg = up.startswith('thigh'); w = (P[:, j] - A if pole is None else np.broadcast_to(np.asarray(pole, float), d.shape))
        if leg and pole is None:  # seen from the old line between hip and ankle, and turned with it; never to the back
            o = P[:, k] - A; o = o / np.linalg.norm(o, axis=1, keepdims=True); w = w - o * (w * o).sum(1, keepdims=True); f = qrot(G[:, i], np.array([[0, 0, 1.]])); f = f - o * (f * o).sum(1, keepdims=True); f = f / np.maximum(np.linalg.norm(f, axis=1, keepdims=True), 1e-6); c = (w * f).sum(1, keepdims=True); w = w + f * (np.sqrt(c * c + .0036) - c) / 2; w = qrot(qnorm(np.concatenate([1 + (o * e).sum(1, keepdims=True), np.cross(o, e)], 1)), w)
        w = w - e * (w * e).sum(1, keepdims=True); w = w / np.maximum(np.linalg.norm(w, axis=1, keepdims=True), 1e-6); ca = (l1 * l1 + D1 * D1 - l2 * l2) / (2 * l1 * D1); K = A + e * l1 * ca + w * l1 * np.sqrt(np.maximum(0, 1 - ca * ca)); N = A + e * D1
        # turn both bones the short way: no twist is added
        def turn(a, b): a = a / np.linalg.norm(a, axis=1, keepdims=True); b = b / np.linalg.norm(b, axis=1, keepdims=True); return qnorm(np.concatenate([1 + (a * b).sum(1, keepdims=True), np.cross(a, b)], 1))
        q1 = turn(P[:, j] - A, K - A); G2 = G.copy(); G2[:, i] = qmul(q1, G[:, i]); f1 = qrot(q1, P[:, k] - P[:, j]); q2 = turn(f1, N - K); G2[:, j] = qmul(q2, qmul(q1, G[:, j])); G2[:, k] = G[:, k] if Q is None else Q
        L = L.copy(); pr = self.par; L[:, i] = qmul(qinv(G[:, pr[i]]), G2[:, i]); L[:, j] = qmul(qinv(G2[:, i]), G2[:, j]); L[:, k] = qmul(qinv(G2[:, j]), G2[:, k]); L = qnorm(L); return self.true(L, up[-1]) if leg else L
    def mirror(self, L, root):
        L = L.copy(); M = L.copy()
        for i, b in enumerate(self.bones):
            o = self.ix[b[:-1] + ('R' if b[-1] == 'L' else 'L')] if b[:-1] in ('clav', 'arm', 'fore', 'hand', 'thigh', 'shin', 'foot', 'toe') else i; M[:, i] = L[:, o] * np.array([1, 1, -1, -1.])
        return M, root * np.array([-1, 1, 1.])
def heading(L0): f = qrot(L0, np.array([0, 0, 1.])[None]); return np.arctan2(f[:, 0], f[:, 2])
