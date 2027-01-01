"""Puts the players together: skin, kit, boots, hairstyles and casual clothes, each with the shapes that make people differ, packed for the game.
order: hair.py -> skinpaint.py, kitcut.py -> kitflat.py, then this.
usage: python build_human.py <makehuman-data package dir> <hair cache.npz> <out dir> <flat kit cache.npz> <hair atlas.png>"""
from hbase import *
from skinpaint import uv_parts, remap, EYES, K as HK
import shutil
OUT = Path(sys.argv[3]); KF = dict(np.load(sys.argv[4]))
# ---- 1. skin that shows outside the clothes, on the repainted sheet
iq = uv_parts(); iu = np.zeros(len(mh.uv), int); iu[qu.ravel()] = np.repeat(iq, 4); uvq = remap(mh.uv.copy(), iu)
cent = B[q].mean(1); wq = W[q].mean(1)
arm_t = lambda s: ((cent - hy[f'arm{s}']) @ (hy[f'fore{s}'] - hy[f'arm{s}'])) / np.sum((hy[f'fore{s}'] - hy[f'arm{s}']) ** 2)
wn = lambda *b: wq[:, [BI[x] for x in b]].sum(1)
show = (wn('head', 'neck') > .02) | (cent[:, 1] > 1.40) & (np.abs(cent[:, 0]) < .15)
for s in 'LR': show |= ((wn(f'arm{s}', f'fore{s}', f'hand{s}') > .5) & (arm_t(s) > .30)); show |= (wn(f'thigh{s}', f'shin{s}') > .5) & (cent[:, 1] < leg_y(.55)) & (cent[:, 1] > hy['shinL'][1] - .13)
sq, su = q[show], qu[show]; sv, sf, su_ids = sub(B, sq); so = obj(sv, sf, uvq, su, 'skin'); g = so.vertex_groups.new(name='keep'); hw = W[su_ids]
for i, p in enumerate(sv):
    k = .35
    if hw[i, BI['head']] > .3 and p[2] > hy['head'][2] + .02: k = .02
    elif hw[i, BI['head']] > .3: k = .3
    elif hw[i, BI['handL']] + hw[i, BI['handR']] > .5: k = .45
    g.add([i], k, 'REPLACE')
# under the football shirt the skin sinks away behind a strip along the collar: shoulders that move cannot push it through the cloth
from mathutils.bvhtree import BVHTree
SV, SF = KF['shirt_pos'], KF['shirt_f'].astype(int); e_ = np.sort(np.concatenate([SF[:, [0, 1]], SF[:, [1, 2]], SF[:, [2, 0]]]), 1); ue, ne = np.unique(e_, axis=0, return_counts=True); rim = SV[ue[ne == 1]].mean(1); rim = cKDTree(rim[(np.abs(rim[:, 0]) < .2) & (rim[:, 1] > 1.3)]); cloth = BVHTree.FromPolygons(SV.tolist(), SF.tolist())
def tuck(P, idx):
    fn = np.cross(P[idx[:, 1]] - P[idx[:, 0]], P[idx[:, 2]] - P[idx[:, 0]]); vn = np.zeros_like(P); np.add.at(vn, idx.ravel(), np.repeat(fn, 3, 0)); vn /= np.linalg.norm(vn, axis=1, keepdims=True) + 1e-12; o = np.zeros_like(P)
    for i in np.nonzero((P[:, 1] > 1.28) & (np.abs(P[:, 0]) < .2))[0]:
        if cloth.ray_cast(P[i].tolist(), vn[i].tolist(), .05)[0] is not None: d = rim.query(P[i])[0]; o[i] = -vn[i] * (.006 * smooth(d, 0, .012) + .030 * smooth(d, .02, .05))
    return o
for lod, n in ((0, 8800), (1, 1500)): add_part('skin', lod, *decimate(so, n, 'keep', 1.6 if lod == 0 else 1.0), face=True); parts[-1]['mor']['tuck'] = tuck(parts[-1]['pos'], parts[-1]['idx'])
ep = mh.proxy('eyes', 'Low-Poly'); ev = mh.fit(ep, (B / SC).astype(np.float32)) * SC; eo = obj(ev, ep['q'], ep['uv'], ep['quv'], 'eyes'); v, t, uv = decimate(eo, 420)
kdj = lambda P, w: np.tile(np.eye(len(BONES), dtype=np.float32)[BI['head']], (len(P), 1))
add_part('eyes', 0, v, t, uv, weights=kdj, face=True)
add_part('eyes', 1, *decimate(obj(ev, ep['q'], ep['uv'], ep['quv'], 'eyes_far'), 60), weights=kdj, face=True)

# ---- 2. the draped kit
SEAM = {}
def from_(P, w, at, n=4): d, i = cKDTree(P).query(at, n); g_ = 1 / (d + 1e-4) ** 2; return (w[i] * g_[:, :, None]).sum(1) / g_.sum(1, keepdims=True)
hem = SV[ue[ne == 1]].mean(1); hem = cKDTree(hem[hem[:, 1] < .93])
for nm, n1 in (('shirt', 760), ('shorts', 300)):
    v, f, u, isl, w = KF[f'{nm}_pos'], KF[f'{nm}_f'].astype(int), KF[f'{nm}_uv'], KF[f'{nm}_isl'], KF[f'{nm}_w']
    if nm == 'shorts':  # under the shirt they bend with it: otherwise the waistband comes through at the belly of somebody who leans forward
        vn = v * [.8, 0, 1] - [0, 0, v[v[:, 1] > .95, 2].mean()]; vn /= np.linalg.norm(vn, axis=1, keepdims=True) + 1e-12  # straight out from the middle of the body
        gap = np.array([(lambda h: 9. if h is None else h - .02)(cloth.ray_cast((p - n * .02).tolist(), n.tolist(), .09)[3]) for p, n in zip(v, vn)])  # how far outside them the shirt lies
        k = (smooth(hem.query(v)[0], .05, .11) * (gap < 1))[:, None]; w = w * (1 - k) + from_(SV, KF['shirt_w'], v) * k; v = v - vn * k * np.maximum(.012, .012 - gap)[:, None]; print('shorts under the shirt', int((k > .5).sum()), 'of', len(v))
    near = cKDTree(v)
    def kw(P, _, w=w, near=near): d, i = near.query(P, 3); g_ = 1 / (d + 1e-5) ** 2; return (w[i] * g_[:, :, None]).sum(1) / g_.sum(1, keepdims=True)
    o = obj(v, f, u.reshape(-1, 2), np.arange(len(f) * 3), nm); add_part(nm, 0, *evald(o), weights=kw); add_part(nm, 1, *decimate(o, n1), weights=kw)
    ed = {}
    for k in range(len(f)):
        for j in range(3): a, b = f[k, j], f[k, (j + 1) % 3]; ed.setdefault((min(a, b), max(a, b)), []).append((k, j))
    for (a, b), l in ed.items():
        c = (v[a] + v[b]) / 2
        if len(l) == 1: kind = 'waist' if nm == 'shorts' and c[1] > .9 else 'leg' if nm == 'shorts' else 'collar' if abs(c[0]) < .2 and c[1] > 1.3 else 'cuff' if abs(c[0]) > .25 else 'hem' if c[1] < .93 else None
        elif isl[l[0][0]] != isl[l[1][0]]: kind = 'seam'
        else: continue
        if kind is None: continue
        for k, j in l: x = np.concatenate([u[k, j], u[k, (j + 1) % 3]]); x[[1, 3]] = 1 - x[[1, 3]]; SEAM.setdefault(kind, []).append([str(isl[k])] + (x * 1024).round(1).tolist())
print({k: len(v) for k, v in SEAM.items()})

# ---- 3. socks and boots
def region(maskf, inflate, name, tris, uvf, smooth_it=0, remesh=None, weights=None, post=None):
    m = maskf(cent, wq); v, f, ids = sub(B, q[m]); o = obj(v, f, name=name); me = o.data
    if remesh:
        r = o.modifiers.new('r', 'REMESH'); r.mode = 'VOXEL'; r.voxel_size = remesh
    if smooth_it: s = o.modifiers.new('s', 'SMOOTH'); s.iterations = smooth_it; s.factor = .5
    d = o.modifiers.new('d', 'DISPLACE'); d.strength = inflate; d.mid_level = 0
    v, t, _ = evald(o); v = post(v, t) if post else v; hi = obj(v, t, name=name + '_h')
    for lod, n in tris: vv, tt, _ = decimate(hi, n); add_part(name, lod, vv, tt, uvf(vv, tt), weights=weights)
def sock_uv(v, t):  # u = around, v = height
    p = v[t]; s = np.sign(p[:, :, 0].mean(1))[:, None]; cxx = np.where(s > 0, 1, -1) * abs(hy['shinL'][0] * .5 + hy['footL'][0] * .5); u = np.arctan2(p[:, :, 0] - cxx, p[:, :, 2] - .0) / (2 * np.pi) + .5
    um = u.max(1, keepdims=True) - u; u = np.where(um > .5, u + 1, u); return np.stack([u * .5, np.clip((p[:, :, 1] - .05) / .47, 0, 1)], -1).reshape(-1, 2)
def bulge(v, t):
    e = np.sort(np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), 1); ue, n_ = np.unique(e, axis=0, return_counts=True); rim = np.zeros(len(v), bool); rim[ue[n_ == 1].ravel()] = True; rim &= v[:, 1] > .4   # a straight, slightly elastic top
    v = v.copy(); v[rim, 1] = .487; ctr = np.where(v[:, 0:1] > 0, 1, -1) * np.array([[hy['shinL'][0], 0, 0]]) + [0, 0, hy['shinL'][2]]; o_ = (v - ctr) * [1, 0, 1]; v[rim] += (o_ / np.linalg.norm(o_, axis=1, keepdims=True))[rim] * .0025
    k = smooth(v[:, 1], .12, .2) * smooth(-v[:, 1], -.42, -.34) * np.clip((v[:, 2] - hy['shinL'][2] * .3) / .05, 0, 1); v[:, 2] += k * .008; return v
region(lambda c_, w: (w[:, [BI['shinL'], BI['shinR'], BI['footL'], BI['footR']]].sum(1) > .5) & (c_[:, 1] < hy['shinL'][1] - .055) & (c_[:, 1] > .06), .0045, 'socks', ((0, 800), (1, 220)), sock_uv, 2, post=bulge)
fz0, fz1 = B[:NB][B[:NB, 1] < .08][:, 2].min() - .012, B[:NB][B[:NB, 1] < .08][:, 2].max() + .012
def boot_mesh(lod):
    """lofted football boot around the measured foot: rounded toe box, waist, heel cup, collar and studs"""
    S, M = (15, 16) if lod == 0 else (8, 8); V, F, UV = [], [], []
    for sg in (1, -1):
        f = B[:NB]; w = wq if len(wq) == NB else None; m = (f[:, 1] < .12) & (f[:, 0] * sg > .05); p = f[m]
        heel, toe = p[p[:, 2] < p[:, 2].min() + .05].mean(0), p[p[:, 2] > p[:, 2].max() - .05].mean(0); a = toe - heel; a[1] = 0; a /= np.linalg.norm(a); b = np.array([a[2], 0, -a[0]]); al = (p - heel) @ a; l0, l1 = al.min() - .008, al.max() + .010; off = len(V)
        rings = []
        for i in range(S):
            t = i / (S - 1); tt = .5 - .5 * math.cos(math.pi * (t * .94 + .03)); s_ = l0 + (l1 - l0) * tt; near = np.abs(al - np.clip(s_, l0 + .018, l1 - .02)) < .013; q_ = (p - heel)[near]; lo = q_ @ b; low = q_[:, 1] + heel[1] < .06; lat = lo[low] if low.sum() > 4 else lo
            c, hw_ = (lat.max() + lat.min()) / 2, (lat.max() - lat.min()) / 2 + .0055; endk = min(1, math.sqrt(max(0, 1 - (max(0, abs(tt - .5) - .36) / .14) ** 2)) + (.18 if tt < .5 else .05)); hw_ *= endk
            top = np.interp(tt, [0, .06, .16, .30, .42, .60, .80, .93, 1], [.070, .098, .112, .112, .094, .072, .052, .042, .026]); sole = .013 + .010 * max(0, (tt - .82) / .18) ** 1.6 + .004 * math.exp(-((tt - .42) / .13) ** 2)
            ring = []
            for k in range(M):
                th = 2 * math.pi * k / M; cx, sy_ = math.cos(th), math.sin(th); x = np.sign(cx) * abs(cx) ** .72; y = np.sign(sy_) * abs(sy_) ** (.62 if sy_ < 0 else .95); ym = sole + (top - sole) * .34; yy = ym + (y * (top - ym) if y > 0 else y * (ym - sole)); taper = 1 - .30 * max(0, y) ** 1.5 * (1 if tt < .4 else .75) - (.05 if y < -.6 else 0)
                if tt < .38: taper *= 1 - .10 * max(0, y)
                P_ = heel + a * s_ + b * (c + x * hw_ * taper); ring.append([P_[0], yy, P_[2]])
            rings.append(ring)
        for i, r in enumerate(rings):
            for k, x in enumerate(r): V.append(x)
        for i in range(S - 1):
            for k in range(M):
                a0, a1, b0, b1 = off + i * M + k, off + i * M + (k + 1) % M, off + (i + 1) * M + k, off + (i + 1) * M + (k + 1) % M; F += [[a0, b0, b1], [a0, b1, a1]]
        for i, rev in ((0, False), (S - 1, True)):
            c = len(V); V.append(np.mean(rings[i], 0).tolist())
            for k in range(M): t3 = [off + i * M + k, off + i * M + (k + 1) % M, c]; F.append(t3[::-1] if rev else t3)
        if lod == 0:
            for t, o_ in ((.06, .35), (.06, -.35), (.17, .4), (.17, -.4), (.60, .45), (.60, -.45), (.74, .5), (.74, -.5), (.90, .25), (.90, -.25)):
                s_ = l0 + (l1 - l0) * t; near = np.abs(al - s_) < .02; lo = ((p - heel)[near]) @ b; c = (lo.max() + lo.min()) / 2 + o_ * (lo.max() - lo.min()) * .8; ctr = heel + a * s_ + b * c; o0 = len(V); y0 = .016 + .010 * max(0, (t - .82) / .18)
                for r_, y_ in ((.0065, y0), (.0042, .001)): V += [[ctr[0] + r_ * dx, y_, ctr[2] + r_ * dz] for dx, dz in ((1, 0), (0, 1), (-1, 0), (0, -1))]
                for k in range(4): a0, a1 = o0 + k, o0 + (k + 1) % 4; F += [[a0, a1, a1 + 4], [a0, a1 + 4, a0 + 4]]
                F += [[o0 + 4, o0 + 5, o0 + 6], [o0 + 4, o0 + 6, o0 + 7]]
    V, F = np.array(V, np.float32), np.array(F)
    # outward winding
    for sg in (1, -1):
        m = np.sign(V[F].mean(1)[:, 0]) == sg; c = V[F[m]].reshape(-1, 3).mean(0); vol = np.einsum('ij,ij->', V[F[m][:, 0]] - c, np.cross(V[F[m][:, 1]] - c, V[F[m][:, 2]] - c))
        if vol < 0: F[m] = F[m][:, ::-1]
    p = V[F]; n = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9; sole = (n[:, 1] < -.6) | (p[:, :, 1].max(1) < .02); z0, z1 = V[:, 2].min(), V[:, 2].max()
    uv = np.stack([np.clip((p[:, :, 2] - z0) / (z1 - z0), 0, 1), np.where(sole[:, None], .03, .13 + np.clip(p[:, :, 1] / .115, 0, 1) * .85)], -1).reshape(-1, 2); return V, F, uv
for lod in (0, 1): bv, bt, buv = boot_mesh(lod); add_part('boots', lod, bv, bt, buv)
region(lambda c_, w: w[:, [BI['handL'], BI['handR']]].sum(1) > .4, .005, 'gloves', ((0, 1000), (1, 260)), lambda v, t: np.zeros((len(t) * 3, 2), np.float32) + .5, 1)

# ---- 4. hair: cards follow a small cage of points on the skull, so every head shape keeps its hair
sp, sc_ = HK['scalp_P'], HK['scalp']; cand = sp[(sc_ > .15) | (sp[:, 1] > hy['head'][1] + .02) & (np.abs(sp[:, 0]) > .05)]; pick = [int(np.argmax(cand[:, 1]))]; dist = np.full(len(cand), 9.)
for _ in range(199): dist = np.minimum(dist, np.linalg.norm(cand - cand[pick[-1]], axis=1)); pick.append(int(np.argmax(dist)))
CAGE = cand[pick]; ti, bw = bind(CAGE); CMOR = {k: ((MB[k][ti] - B[ti]) * bw[:, :, None]).sum(1) for k in MB}; CMOR.update({f'f{k}': (FD[k][ti] * bw[:, :, None]).sum(1) for k in range(len(FD))}); ct = cKDTree(CAGE)
for key in HK:
    if not key.endswith('|pos'): continue
    n, lod, _ = key.split('|'); P, uv, idx, nor, tan = (HK[f'{n}|{lod}|{k}'] for k in ('pos', 'uv', 'idx', 'nor', 'tan')); lod = int(lod)
    if not len(idx): continue
    w = np.zeros((len(P), len(BONES)), np.float32); h_ = smooth(P[:, 1], hy['neck'][1] - .01, hy['neck'][1] + .11) if n in ('long',) else np.ones(len(P)); w[:, BI['head']] = h_; w[:, BI['neck']] = (1 - h_) * .5; w[:, BI['chest']] = (1 - h_) * .5; top = np.argsort(-w, 1)[:, :4]; tw = np.take_along_axis(w, top, 1); e = dict(name='h_' + n, lod=lod, pos=P, uv=uv, idx=idx, nor=nor, tan=tan, si=top, sw=tw / tw.sum(1, keepdims=True), mor={})
    if n == 'lash': ti, bw = bind(P); e['mor'] = {k: ((MB[k][ti] - B[ti]) * bw[:, :, None]).sum(1) for k in MB}; e['mor'].update({f'f{k}': (FD[k][ti] * bw[:, :, None]).sum(1) for k in range(len(FD))})
    else: d, i = ct.query(P, 4); g_ = 1 / (d + .004) ** 2; e['ci'], e['cw'] = i, g_ / g_.sum(1, keepdims=True)
    parts.append(e); print(f"{e['name']:10s} lod{lod} verts {len(P):5d} tris {len(idx):5d}")
shutil.copy(sys.argv[5], OUT / 'hair.png')

# ---- 5. casual clothes for the open world, staff and fans
CT = {}
for nm, src, n in (('c_tee', 'male_casualsuit04', 2600), ('c_white', 'male_casualsuit06', 2600), ('c_shirt', 'male_casualsuit03', 2800), ('c_jacket', 'male_casualsuit05', 3000), ('c_suit', 'male_elegantsuit01', 3000), ('c_fem1', 'female_casualsuit01', 2800), ('c_fem2', 'female_sportsuit01', 2600)):
    p = mh.proxy('clothes', src); fem = src.startswith('female'); base = MB['female'] if fem else B
    v = mh.fit(p, base / SC) * SC; good = [i for i, x in enumerate(p['q'].tolist()) if len(set(x)) == 4]
    if fem:  # express relative to the neutral body so that the female morph restores it
        v = mh.fit(p, B / SC) * SC
    o = obj(v, p['q'][good], p['uv'], p['quv'][good], nm); vv, tt, uv = decimate(o, n); add_part(nm, 0, vv, tt, uv); CT[nm] = p['tex']
p = mh.proxy('clothes', 'shoes05'); v = mh.fit(p, B / SC) * SC; good = [i for i, x in enumerate(p['q'].tolist()) if len(set(x)) == 4]; o = obj(v, p['q'][good], p['uv'], p['quv'][good], 'c_shoes'); add_part('c_shoes', 0, *decimate(o, 1000)); CT['c_shoes'] = p['tex']

load = Image.open
# prints on the chest make way for plain cloth from next to them: middle, half size, where the cloth comes from
PLAIN = dict(c_tee=[(571, 170, 66, 66, -388, 0)], c_white=[(252, 143, 52, 26, 0, 62), (548, 167, 92, 44, 0, 100), (763, 170, 12, 12, 0, 26)], c_fem1=[(809, 237, 80, 80, -165, 0)])
def plain(im, n):
    a = np.asarray(im).astype(float); yy, xx = np.mgrid[0:a.shape[0], 0:a.shape[1]]
    for cx, cy, hw, hh, dx, dy in PLAIN.get(n, []): k = (smooth(-np.abs(xx - cx), -hw, -hw + 6) * smooth(-np.abs(yy - cy), -hh, -hh + 6))[:, :, None]; a = a * (1 - k) + np.roll(a, (-dy, -dx), (0, 1)) * k
    return Image.fromarray(a.round().astype(np.uint8))
for n, p in CT.items(): plain(load(p).convert('RGB').resize((1024, 1024) if n != 'c_shoes' else (512, 512), Image.LANCZOS), n).save(OUT / f'{n}.jpg', quality=82)

# ---- pack
head, blob = dict(bones=BONES, parents=[-1 if PAR[b] is None else BI[PAR[b]] for b in BONES], height=float(H), drop=DROP, joints=JB.round(5).tolist(), jmorph={k: (JM[k] - JB).round(5).tolist() for k in JM}, faces=len(FACE), parts=[], seams=SEAM), bytearray()
def put(a):
    a = np.ascontiguousarray(a); 
    while len(blob) % 4: blob.append(0)
    o = len(blob); blob.extend(a.tobytes()); return o
head['cage'] = {k: put(np.round(v * 20000).astype(np.int16)) for k, v in CMOR.items() if np.abs(v).max() * 20000 > 2}; head['ncage'] = len(CAGE)
for p in parts:
    e = dict(name=p['name'], lod=p['lod'], n=len(p['pos']), t=len(p['idx']), pos=put(np.round(p['pos'] * 16000).astype(np.int16)), uv=put(np.round(p['uv'] * 32000).astype(np.int16)), idx=put(p['idx'].astype(np.uint16)), si=put(p['si'].astype(np.uint8)))
    sw = np.round(p['sw'] * 255).astype(int); sw[:, 0] += 255 - sw.sum(1); e['sw'] = put(sw.astype(np.uint8)); e['mor'] = {}
    if 'nor' in p: e['nor'] = put(np.round(p['nor'] * 127).astype(np.int8)); e['tan'] = put(np.round(p['tan'] * 127).astype(np.int8))
    else: e['wid'] = put(p['wid'].astype(np.uint16))
    if 'ci' in p: e['ci'] = put(p['ci'].astype(np.uint8)); e['cw'] = put(np.round(p['cw'] * 255).astype(np.uint8))
    for k, d in p['mor'].items():
        d = np.round(d * 20000); 
        if np.abs(d).max() < 2: continue
        nz = np.abs(d).max(1) > 1
        if nz.mean() < .6: i = np.nonzero(nz)[0]; e['mor'][k] = [put(d[i].astype(np.int16)), put(i.astype(np.uint16)), len(i)]
        else: e['mor'][k] = [put(d.astype(np.int16))]
    head['parts'].append(e)
hj = json.dumps(head, separators=(',', ':')).encode(); hj += b' ' * (-len(hj) % 4)
data = len(hj).to_bytes(4, 'little') + hj + bytes(blob); (OUT / 'human.bin').write_bytes(gzip.compress(data, 9)); print('human.bin', len(data) // 1024, 'KB raw', (OUT / 'human.bin').stat().st_size // 1024, 'KB gz')
