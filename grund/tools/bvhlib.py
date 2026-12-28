"""BVH parsing and retargeting onto the game rig (rest pose = identity rotations, metres, +y up, facing +z)."""
import numpy as np, re, json, gzip
def qmul(a, b):
    w1, x1, y1, z1 = np.moveaxis(a, -1, 0); w2, x2, y2, z2 = np.moveaxis(b, -1, 0)
    return np.stack([w1*w2-x1*x2-y1*y2-z1*z2, w1*x2+x1*w2+y1*z2-z1*y2, w1*y2-x1*z2+y1*w2+z1*x2, w1*z2+x1*y2-y1*x2+z1*w2], -1)
def qinv(q): return q * np.array([1, -1, -1, -1.])
def qrot(q, v): u = q[..., 1:]; t = 2 * np.cross(u, v); return v + q[..., :1] * t + np.cross(u, t)
def qaxis(ax, a): ax = np.asarray(ax, float); ax = ax / np.linalg.norm(ax); a = np.asarray(a, float); return np.concatenate([np.cos(a / 2)[..., None], np.sin(a / 2)[..., None] * ax], -1)
def qbetween(a, b):
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b); c = np.cross(a, b); w = 1 + a @ b
    q = np.array([w, *c]) if w > 1e-6 else np.array([0, 1, 0, 0.]); return q / np.linalg.norm(q)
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
    def retarget(self, m, fps=30):
        ix = {n: i for i, n in enumerate(m['names'])}; step = m['fps'] / fps; T = len(m['G']) - 1; fr = np.arange(0, T - 1, step); a = fr.astype(int) + 1; b = np.minimum(a + 1, T); f = (fr - fr.astype(int))[:, None, None]
        Gs = slerp(m['G'][a], m['G'][b], f); Ps = m['P'][a] * (1 - f) + m['P'][b] * f; R0, P0 = m['G'][0], m['P'][0]; J = self.J; G = np.zeros((len(fr), len(self.bones), 4))
        ch = {'arm':'fore', 'fore':'hand', 'thigh':'shin', 'shin':'foot'}
        for i, n in enumerate(self.bones):
            s = ix[MAP[n]]; dq = qmul(Gs[:, s], qinv(R0[s])[None]); A = np.array([1, 0, 0, 0.])
            if n[:-1] in ch: c = ch[n[:-1]] + n[-1]; A = qbetween(J[self.ix[c]] - J[i], P0[ix[MAP[c]]] - P0[s])
            elif n[:-1] == 'hand': A = qbetween(J[i] - J[self.ix['fore' + n[-1]]], P0[s] - P0[ix[MAP['fore' + n[-1]]]])
            G[:, i] = qmul(dq, A[None])
        leg = lambda P, h, k, a_: np.linalg.norm(P[h] - P[k]) + np.linalg.norm(P[k] - P[a_])
        sc = leg(J, self.ix['thighL'], self.ix['shinL'], self.ix['footL']) / leg(P0, ix['LeftUpLeg'], ix['LeftLeg'], ix['LeftFoot'])
        L = self.local(G); hipc = (Ps[:, ix['LeftUpLeg']] + Ps[:, ix['RightUpLeg']]) / 2 * sc; hj = (J[self.ix['thighL']] + J[self.ix['thighR']]) / 2 - J[0]; root = hipc - qrot(G[:, 0], hj[None])
        L = np.stack([qcont(L[:, i][:, None])[:, 0] for i in range(L.shape[1])], 1); G, P = self.fk(L, root); root[:, 1] -= np.percentile(np.minimum(P[:, self.ix['toeL'], 1] - J[self.ix['toeL'], 1], P[:, self.ix['toeR'], 1] - J[self.ix['toeR'], 1]), 4)
        return L, root
    def mirror(self, L, root):
        L = L.copy(); M = L.copy()
        for i, b in enumerate(self.bones):
            o = self.ix[b[:-1] + ('R' if b[-1] == 'L' else 'L')] if b[:-1] in ('clav', 'arm', 'fore', 'hand', 'thigh', 'shin', 'foot', 'toe') else i; M[:, i] = L[:, o] * np.array([1, 1, -1, -1.])
        return M, root * np.array([-1, 1, 1.])
def heading(L0): f = qrot(L0, np.array([0, 0, 1.])[None]); return np.arctan2(f[:, 0], f[:, 2])
