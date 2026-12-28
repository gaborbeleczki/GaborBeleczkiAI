"""Builds the game character: decimated skin, simulated kit, boots, hair, casual clothes, morphs, rig.
usage: python build_human.py <makehuman-data package dir> <out dir> [preview.png]"""
import sys, json, gzip, math
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import bpy, bmesh, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter
from PIL import Image, ImageFilter
from mhlib import MH, athlete

mh = MH(sys.argv[1]); OUT = Path(sys.argv[2]); OUT.mkdir(parents=True, exist_ok=True); D = mh.d
NB = 13380
BONES = ['hips','spine','chest','neck','head'] + [f'{b}{s}' for s in 'LR' for b in ('clav','arm','fore','hand','thigh','shin','foot','toe')]
PAR = {'hips':None,'spine':'hips','chest':'spine','neck':'chest','head':'neck'}
for s in 'LR': PAR.update({f'clav{s}':'chest',f'arm{s}':f'clav{s}',f'fore{s}':f'arm{s}',f'hand{s}':f'fore{s}',f'thigh{s}':'hips',f'shin{s}':f'thigh{s}',f'foot{s}':f'shin{s}',f'toe{s}':f'foot{s}'})
BI = {b: i for i, b in enumerate(BONES)}
J = {'hips':'spine05____head','spine':'spine04____head','chest':'spine02____head','neck':'neck01____head','head':'head____head'}
for s in 'LR': J.update({f'clav{s}':f'clavicle.{s}____head',f'arm{s}':f'upperarm01.{s}____head',f'fore{s}':f'lowerarm01.{s}____head',f'hand{s}':f'wrist.{s}____head',f'thigh{s}':f'upperleg01.{s}____head',f'shin{s}':f'lowerleg01.{s}____head',f'foot{s}':f'foot.{s}____head',f'toe{s}':f'toe1-1.{s}____head'})

# ---- skin weights on the 21 game bones
raw = [b['name'].replace('____head', '') for b in mh.bone_raw]; par = [b['parent'] for b in mh.bone_raw]
def game_bone(n):
    s = n[-1] if n[-2:] in ('.L', '.R') else ''
    b = n[:-2] if s else n
    if b.startswith(('finger', 'metacarpal', 'wrist')): return 'hand' + s
    if b.startswith('lowerarm'): return 'fore' + s
    if b.startswith('upperarm'): return 'arm' + s
    if b.startswith(('clavicle', 'shoulder')): return 'clav' + s
    if b.startswith('toe'): return 'toe' + s
    if b.startswith('foot'): return 'foot' + s
    if b.startswith('lowerleg'): return 'shin' + s
    if b.startswith('upperleg'): return 'thigh' + s
    if b in ('root', 'spine05') or b.startswith('pelvis'): return 'hips'
    if b in ('spine04', 'spine03'): return 'spine'
    if b.startswith(('spine', 'breast')): return 'chest'
    if b.startswith('neck'): return 'neck'
    return 'head'
gb = np.array([BI[game_bone(n)] for n in raw])
W = np.zeros((mh.n, len(BONES)), np.float32)
for k in range(4): np.add.at(W, (np.arange(mh.n), gb[mh.si[:, k]]), mh.sw[:, k])
W /= np.maximum(W.sum(1, keepdims=True), 1e-6)
Wfing = np.zeros((mh.n, len(raw)), np.float32)
for k in range(4): np.add.at(Wfing, (np.arange(mh.n), mh.si[:, k]), mh.sw[:, k])

def rot(axis, a):
    x, y, z = axis / np.linalg.norm(axis); c, s, t = math.cos(a), math.sin(a), 1 - math.cos(a)
    return np.array([[t*x*x+c, t*x*y-s*z, t*x*z+s*y], [t*x*y+s*z, t*y*y+c, t*y*z-s*x], [t*x*z-s*y, t*y*z+s*x, t*z*z+c]])
def curl(v):
    """relax the fingers: MakeHuman's rest hand is splayed"""
    v = v.copy(); name2 = {n: i for i, n in enumerate(raw)}
    for s in 'LR':
        sg = 1 if s == 'L' else -1
        palm = mh.joint(v, f'finger3-1.{s}____head') - mh.joint(v, f'wrist.{s}____head'); side = mh.joint(v, f'finger2-1.{s}____head') - mh.joint(v, f'finger5-1.{s}____head')
        axis = side / np.linalg.norm(side)
        for f in range(2, 6):
            for seg, ang in ((1, .32 + f * .05), (2, .55), (3, .35)):
                j = mh.joint(v, f'finger{f}-{seg}.{s}____head'); idx = [name2[f'finger{f}-{q}.{s}'] for q in range(seg, 4)]
                w = Wfing[:, idx].sum(1, keepdims=True); R = rot(axis, -ang * sg * (-1 if s == 'R' else 1))
                v = v + ((v - j) @ R.T + j - v) * w
                for q in range(seg, 4):  # move joint helper cubes too
                    for e in ('head', 'tail'):
                        ii = mh.joints[f'finger{f}-{q}.{s}____{e}']; 
                        if W[ii].sum() < 1e-3 or True: pass
    return v

FACE = [  # paired targets (+ / -) giving every player his own face
 ('head/head-square',), ('head/head-oval',), ('head/head-triangular',), ('head/head-scale-horiz-more', 'head/head-scale-horiz-less'), ('chin/chin-width-max', 'chin/chin-width-min'), ('chin/chin-prominent-more', 'chin/chin-prominent-less'), ('chin/chin-height-max', 'chin/chin-height-min'),
 ('nose/nose-scale-horiz-incr', 'nose/nose-scale-horiz-decr'), ('nose/nose-scale-depth-incr', 'nose/nose-scale-depth-decr'), ('nose/nose-hump-morehump', 'nose/nose-hump-lesshump'), ('nose/nose-point-up', 'nose/nose-point-down'), ('mouth/mouth-scale-horiz-incr', 'mouth/mouth-scale-horiz-decr'),
 ('eyes/*-eye-size-big', 'eyes/*-eye-size-small'), ('eyes/*-eye-move-out', 'eyes/*-eye-move-in'), ('cheek/*-cheek-bones-out', 'cheek/*-cheek-bones-in'), ('cheek/*-cheek-volume-inflate', 'cheek/*-cheek-volume-deflate'), ('ears/*-ear-wing-out', 'ears/*-ear-wing-in'), ('forehead/forehead-nubian-more', 'forehead/forehead-nubian-less')]
def face_delta(k):
    out = []
    for n in FACE[k]:
        d = np.zeros((mh.n, 3), np.float32)
        for s in (('l', 'r') if '*' in n else ('',)): d += mh.target(n.replace('*', s))
        out.append(d)
    return out[0] if len(out) == 1 else (out[0] - out[1]) * .5

BASE = athlete()
MORPH = {'african': athlete((0, 1, 0)), 'asian': athlete((0, 0, 1)), 'bulk': athlete(muscle=.95, weight=.72), 'slim': athlete(muscle=.5, weight=.22), 'female': athlete(sex='female', muscle=.62, weight=.45), 'heavy': athlete(muscle=.35, weight=.95)}
SC = .1  # decimetres to metres
def pose(mix, extra=None):
    v = mh.body(mix)
    if extra is not None: v = v + extra
    v = curl(v); feet = v[:NB, 1].min(); v = v - [0, feet, 0]; return v * SC
B = pose(BASE); H = B[:NB, 1].max(); print('base height', H)
MB = {k: pose(m) for k, m in MORPH.items()}
def joints(v): return np.array([v[mh.joints[J[b]]].mean(0) for b in BONES], np.float32)
JB = joints(B); JM = {k: joints(v) for k, v in MB.items()}
FD = [face_delta(k) * SC for k in range(len(FACE))]

# ---- body triangles (no inner mouth / eye sockets / genital helpers)
q = mh.q[(mh.q < NB).all(1)]; qu = mh.quv[(mh.q < NB).all(1)]; c = mh.uv[qu].mean(1); cx, cy = c[:, 0] * 1024, (1 - c[:, 1]) * 1024
inner = ((cx < 160) & (cy > 365) & (cy < 475)) | ((cx > 770) & (cx < 955) & (cy > 878)) | ((cx > 255) & (cx < 450) & (cy > 650) & (cy < 855) & (np.abs(cx - 350) < 100))
ctr = B[q].mean(1); inner &= (ctr[:, 1] > 1.45) | (np.abs(ctr[:, 0]) < .045); print('hidden faces', inner.sum(), 'legs kept'); q, qu = q[~inner], qu[~inner]
TRI = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]); bvh = BVHTree.FromPolygons(B[:NB].tolist(), TRI.tolist())
def bind(P):
    """closest body triangle + barycentric weights for every point"""
    ti = np.zeros((len(P), 3), int); bw = np.zeros((len(P), 3), np.float32)
    for i, p in enumerate(P):
        loc, _, t, _ = bvh.find_nearest(Vector(p)); a, b_, c_ = B[TRI[t]]; l = np.array(loc)
        v0, v1, v2 = b_ - a, c_ - a, l - a; d00, d01, d11, d20, d21 = v0 @ v0, v0 @ v1, v1 @ v1, v2 @ v0, v2 @ v1; de = d00 * d11 - d01 * d01 + 1e-20
        v = (d11 * d20 - d01 * d21) / de; w = (d00 * d21 - d01 * d20) / de; ti[i] = TRI[t]; bw[i] = np.clip([1 - v - w, v, w], 0, 1)
    return ti, bw / bw.sum(1, keepdims=True)

# ---- blender helpers (game space x,y,z  -> blender x,-z,y)
def to_b(v): return np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1)
def fr_b(v): return np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1)
def obj(v, f, uv=None, fuv=None, name='o'):
    me = bpy.data.meshes.new(name); me.from_pydata(to_b(v).tolist(), [], [list(map(int, x)) for x in f]); me.update()
    if uv is not None:
        l = me.uv_layers.new(name='UV').data; l.foreach_set('uv', uv[np.asarray(fuv).reshape(-1)].astype(np.float32).ravel())
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o
def evald(o):
    dg = bpy.context.evaluated_depsgraph_get(); e = o.evaluated_get(dg); me = e.to_mesh(); me.calc_loop_triangles()
    v = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', v); t = np.empty(len(me.loop_triangles) * 3, int); me.loop_triangles.foreach_get('vertices', t)
    lt = np.empty(len(me.loop_triangles) * 3, int); me.loop_triangles.foreach_get('loops', lt); uv = None
    if me.uv_layers: uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)[lt]
    e.to_mesh_clear(); return fr_b(v.reshape(-1, 3)), t.reshape(-1, 3), uv
def weld(v, t, uv):
    """per-corner uv -> unique vertices. returns pos, uv, idx, weld-id (for smooth normals)"""
    if uv is None: uv = np.zeros((len(t) * 3, 2), np.float32)
    key = np.concatenate([t.reshape(-1, 1), np.round(uv * 8192).astype(int)], 1); u, inv = np.unique(key, axis=0, return_inverse=True)
    return v[u[:, 0]], u[:, 1:].astype(np.float32) / 8192, inv.reshape(-1, 3), u[:, 0]
def decimate(o, tris, vg=None, factor=1.0):
    me = o.data; n = sum(len(p.vertices) - 2 for p in me.polygons); m = o.modifiers.new('d', 'DECIMATE'); m.ratio = min(1, tris / n); m.use_collapse_triangulate = True
    if vg: m.vertex_group = vg; m.vertex_group_factor = factor
    r = evald(o); o.modifiers.remove(m); return r

parts = []
def add_part(name, lod, v, t, uv, weights=None, face=False, fix=None):
    p, u, idx, wid = weld(v, t, uv); ti, bw = bind(p)
    w = (W[ti] * bw[:, :, None]).sum(1) if weights is None else weights(p, (W[ti] * bw[:, :, None]).sum(1))
    if fix: p = fix(p)
    top = np.argsort(-w, 1)[:, :4]; tw = np.take_along_axis(w, top, 1); tw /= tw.sum(1, keepdims=True)
    mor = {k: ((MB[k][ti] - B[ti]) * bw[:, :, None]).sum(1) for k in MB}
    if face: mor.update({f'f{k}': (FD[k][ti] * bw[:, :, None]).sum(1) for k in range(len(FD))})
    parts.append(dict(name=name, lod=lod, pos=p, uv=u, idx=idx, wid=np.unique(wid, return_inverse=True)[1], si=top, sw=tw, mor=mor)); print(f'{name:10s} lod{lod} verts {len(p):5d} tris {len(idx):5d}')

bpy.ops.wm.read_factory_settings(use_empty=True)
uvq = mh.uv.copy()
# ---- 1. skin that shows outside the kit
hy = {b: JB[BI[b]] for b in BONES}
cent = B[q].mean(1); wq = W[q].mean(1)
arm_t = lambda s: ((cent - hy[f'arm{s}']) @ (hy[f'fore{s}'] - hy[f'arm{s}'])) / np.sum((hy[f'fore{s}'] - hy[f'arm{s}']) ** 2)
leg_y = lambda f: hy['thighL'][1] + (hy['shinL'][1] - hy['thighL'][1]) * f
wn = lambda *b: wq[:, [BI[x] for x in b]].sum(1)
show = (wn('head', 'neck') > .02) | (cent[:, 1] > hy['neck'][1] - .05) & (np.abs(cent[:, 0]) < .13)
for s in 'LR': show |= ((wn(f'arm{s}', f'fore{s}', f'hand{s}') > .5) & (arm_t(s) > .30)); show |= (wn(f'thigh{s}', f'shin{s}') > .5) & (cent[:, 1] < leg_y(.55)) & (cent[:, 1] > hy['shinL'][1] - .13)
bare = show.copy()
sq, su = q[show], qu[show]
def sub(v, f): u, i = np.unique(f, return_inverse=True); return v[u], i.reshape(f.shape), u
sv, sf, su_ids = sub(B, sq); so = obj(sv, sf, uvq, su, 'skin')
g = so.vertex_groups.new(name='keep'); hw = W[su_ids]; 
nose = np.array([0, hy['head'][1] + .06, .1])
for i, p in enumerate(sv):
    k = .35
    if hw[i, BI['head']] > .3 and p[2] > hy['head'][2] + .02: k = .02
    elif hw[i, BI['head']] > .3: k = .3
    elif hw[i, BI['handL']] + hw[i, BI['handR']] > .5: k = .45
    g.add([i], k, 'REPLACE')
for lod, n in ((0, 7200), (1, 1500)): add_part('skin', lod, *decimate(so, n, 'keep', 1.6 if lod == 0 else 1.0), face=True)
# ---- eyes share the skin atlas: brown iris at (820,10) 170px, light iris at (0,570) 140px
ep = mh.proxy('eyes', 'Low-Poly'); ev = mh.fit(ep, (B / SC).astype(np.float32)) * SC
eo = obj(ev, ep['q'], ep['uv'], ep['quv'], 'eyes'); v, t, uv = decimate(eo, 260)
kdj = lambda P, w: np.tile(np.eye(len(BONES), dtype=np.float32)[BI['head']], (len(P), 1))
add_part('eyes', 0, v, t, uv, weights=kdj, face=True)

# ---- 2. shirt and shorts: start from fitted garments, loosen, simulate
sc = bpy.context.scene; sc.gravity = (0, 0, -9.81)
body_o = obj(B[:NB], q, name='collider'); cm = body_o.modifiers.new('c', 'COLLISION'); body_o.collision.thickness_outer = .004; body_o.collision.cloth_friction = 4
def garment(proxy, keep, inflate, uvfun, tris, name, pin, weights, stretch=None, subdiv=1, frames=32, shrink=0.0):
    p = mh.proxy('clothes', proxy); v = mh.fit(p, B / SC) * SC; f = p['q']
    f = f[keep(v[f].mean(1), W[bind(v)[0][:, 0]][f].mean(1))]; v, f, _ = sub(v, f)
    n = np.zeros_like(v)
    for a, b, c_, d in f:
        nn = np.cross(v[c_] - v[a], v[d] - v[b]); n[[a, b, c_, d]] += nn
    n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9
    if stretch: v = stretch(v)
    v = v + n * inflate(v)[:, None]
    o = obj(v, f, name=name); bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.0008); bm.to_mesh(o.data); bm.free()
    if subdiv: m = o.modifiers.new('s', 'SUBSURF'); m.levels = subdiv; m.subdivision_type = 'CATMULL_CLARK'; bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.object.modifier_apply(modifier='s')
    vv = fr_b(np.array([x.co[:] for x in o.data.vertices])); pg = o.vertex_groups.new(name='pin'); pw = pin(vv)
    for i, k in enumerate(pw):
        if k > 0: pg.add([i], float(k), 'REPLACE')
    m = o.modifiers.new('cl', 'CLOTH'); s = m.settings; s.quality = 8; s.mass = .18; s.tension_stiffness = 18; s.compression_stiffness = 12; s.shear_stiffness = 6; s.bending_stiffness = .35; s.vertex_group_mass = 'pin'; s.air_damping = 2; s.shrink_min = shrink
    m.collision_settings.collision_quality = 3; m.collision_settings.distance_min = .004; m.collision_settings.use_self_collision = False; m.point_cache.frame_end = frames
    for fr in range(1, frames + 1): sc.frame_set(fr)
    v, t, _ = evald(o); o.hide_viewport = True
    # push out anything that ended up inside the body
    for i, x in enumerate(v):
        loc, nrm, _, dist = bvh.find_nearest(Vector(x)); dv = (Vector(x) - loc).dot(nrm)
        if dv < .006: v[i] = np.array(loc + nrm * .006)
    hi = obj(v, t, name=name + '_hi')
    for lod, n in tris: 
        vv, tt, _ = decimate(hi, n); vv = hems(vv, tt, name); fc, uv = uvfun(vv, tt); add_part(name, lod, vv, tt, uv, weights=weights)
    return hi
def hems(v, t, name):
    """decimation leaves ragged edges: fit every open border to a smooth low-order curve"""
    from collections import Counter
    e = Counter(tuple(sorted((int(a), int(b)))) for x in t for a, b in ((x[0], x[1]), (x[1], x[2]), (x[2], x[0]))); adj = {}
    for (a, b), c in e.items():
        if c == 1: adj.setdefault(a, []).append(b); adj.setdefault(b, []).append(a)
    seen, v = set(), v.copy()
    for s0 in list(adj):
        if s0 in seen: continue
        st, comp = [s0], []; seen.add(s0)
        while st:
            a = st.pop(); comp.append(a)
            for b in adj[a]:
                if b not in seen: seen.add(b); st.append(b)
        if len(comp) < 8: continue
        c = np.array(comp); P = v[c]; ctr = P.mean(0); _, _, vt = np.linalg.svd(P - ctr); ax = np.eye(3)[1] if (name == 'shorts' or P[:, 1].max() < 1.05 or np.abs(ctr[0]) < .1) else vt[2]; u = np.cross(ax, [0.3, .1, 1]); u /= np.linalg.norm(u); w = np.cross(ax, u); th = np.arctan2((P - ctr) @ w, (P - ctr) @ u); r = np.hypot((P - ctr) @ w, (P - ctr) @ u); h = (P - ctr) @ ax
        def fit(y, K, lam=1e-3): A = np.stack([np.ones_like(th)] + [g(k * th) for k in range(1, K + 1) for g in (np.sin, np.cos)], 1); return A @ np.linalg.solve(A.T @ A + lam * np.eye(A.shape[1]) * len(th), A.T @ y)
        neck = name == 'shirt' and P[:, 1].min() > 1.3 and np.abs(ctr[0]) < .1; K = 4 if neck else 2; h2, r2 = fit(h, K), fit(r, 5)
        v[c] = ctr + ax * h2[:, None] + u * (np.cos(th) * (r * .4 + r2 * .6))[:, None] + w * (np.sin(th) * (r * .4 + r2 * .6))[:, None]
    if name == 'shorts':  # tuck the waistband under the shirt
        for i in range(len(v)):
            if v[i, 1] > .90: loc, nrm, _, _ = bvh.find_nearest(Vector(v[i])); k = min(1, (v[i, 1] - .90) / .05); v[i] = v[i] * (1 - k) + np.array(loc + nrm * .0025) * k
    return v
def front_back_uv(box):
    """front half -> u 0..0.5, back half -> 0.5..1 ; sleeves handled by x range"""
    (x0, x1, y0, y1) = box
    def f(v, t):
        n = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]); back = n[:, 2] < 0
        u = (v[t][:, :, 0] - x0) / (x1 - x0); w = (v[t][:, :, 1] - y0) / (y1 - y0); u = np.clip(u, .002, .998)
        u = np.where(back[:, None], 1 - u * .5, u * .5); return None, np.stack([u, np.clip(w, .002, .998)], -1).reshape(-1, 2)
    return f
smooth = lambda x, a, b: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))
waist, neck_y = hy['hips'][1], hy['neck'][1]
def shirt_keep(c, w): return (c[:, 1] > hy['thighL'][1] - .02) & (w[:, [BI['thighL'], BI['thighR']]].sum(1) < .75) & ~shirt_is_jeans(c)
def shirt_is_jeans(c): return np.zeros(len(c), bool)
def shirt_stretch(v):
    v = v.copy(); low = smooth(-v[:, 1], -(waist + .02), -(hy['thighL'][1] - .03)); v[:, 1] -= low * .05
    for s in 'LR':  # lengthen the sleeve a touch
        a, b = hy[f'arm{s}'], hy[f'fore{s}']; d = b - a; tt = ((v - a) @ d) / (d @ d); m = (tt > .1) & (np.abs(v[:, 0]) > .17); v[m] += d * (np.clip(tt[m] - .1, 0, 1) * .28)[:, None]
    return v
def shirt_weights(p, w):
    w = w.copy()
    for s in 'LR': w[:, BI['hips']] += w[:, BI[f'thigh{s}']]; w[:, BI[f'thigh{s}']] = 0; w[:, BI[f'arm{s}']] += w[:, BI[f'fore{s}']]; w[:, BI[f'fore{s}']] = 0
    w[:, BI['chest']] += w[:, BI['neck']] + w[:, BI['head']]; w[:, BI['neck']] = w[:, BI['head']] = 0
    k = cKDTree(p); _, nn = k.query(p, 14); w = w[nn].mean(1)          # soft weights -> cloth-like bending
    return w / w.sum(1, keepdims=True)
sh = mh.proxy('clothes', 'male_casualsuit06')
# the T-shirt and the jeans are separate islands: find the island that reaches the neck
import collections
def islands(f, n):
    p = list(range(n))
    def fd(a):
        while p[a] != a: p[a] = p[p[a]]; a = p[a]
        return a
    for x in f:
        for y in x[1:]: p[fd(int(y))] = fd(int(x[0]))
    return np.array([fd(i) for i in range(n)])
def split(proxy):
    p = mh.proxy('clothes', proxy); v = mh.fit(p, B / SC) * SC; isl = islands(p['q'], len(v)); top = {i for i in np.unique(isl) if v[isl == i, 1].max() > hy['chest'][1] + .05}
    return p, v, isl, top
_, vs, isl, top = split('male_casualsuit06'); tree = cKDTree(vs); is_top = np.isin(isl, list(top)); print('shirt verts', is_top.sum(), 'islands', len(np.unique(isl)))
def shirt_is_jeans(c): _, i = cKDTree(vs[sh['q']].mean(1)).query(c); return ~is_top[sh['q'][i][:, 0]]
sleeve_x = .52
shirt_box = (-.56, .56, .70, 1.56)
garment('male_casualsuit06', shirt_keep, lambda v: .010 + .022 * smooth(-v[:, 1], -(neck_y - .12), -(waist + .1)) + .016 * smooth(np.abs(v[:, 0]), .2, .4), front_back_uv(shirt_box), ((0, 2600), (1, 600)), 'shirt',
        lambda v: np.where((v[:, 1] > neck_y - .045) & (np.abs(v[:, 0]) < .17), 1.0, 0), shirt_weights, shirt_stretch)
def shorts_keep(c, w): return ~shirt_keep_jeans(c) & (c[:, 1] > leg_y(.66)) & (c[:, 1] < waist + .06)
def shirt_keep_jeans(c): return ~shirt_is_jeans(c)
def shorts_stretch(v):
    v = v.copy(); s = np.sign(v[:, 0]); k = smooth(-v[:, 1], -hy['thighL'][1], -leg_y(.7)); v[:, 0] += (v[:, 0] - s * hy['thighL'][0]) * k * .30; v[:, 2] += (v[:, 2] - hy['thighL'][2]) * k * .26; return v
def shorts_weights(p, w):
    w = w.copy()
    for s, sg in (('L', 1), ('R', -1)):
        w[:, BI[f'thigh{s}']] += w[:, BI[f'shin{s}']]; w[:, BI[f'shin{s}']] = 0
        o = 'R' if s == 'L' else 'L'; m = (p[:, 0] * sg > 0) & (p[:, 1] < hy['thighL'][1] - .1); w[m, BI[f'thigh{s}']] += w[m, BI[f'thigh{o}']]; w[m, BI[f'thigh{o}']] = 0
    w[:, BI['hips']] += w[:, BI['spine']] + w[:, BI['chest']]; w[:, BI['spine']] = w[:, BI['chest']] = 0
    k = cKDTree(p); _, nn = k.query(p, 8); w = w[nn].mean(1); return w / w.sum(1, keepdims=True)
shorts_box = (-.34, .34, .38, 1.10)
garment('male_casualsuit06', shorts_keep, lambda v: .006 + .016 * smooth(-v[:, 1], -hy['thighL'][1] - .02, -leg_y(.6)), front_back_uv(shorts_box), ((0, 1500), (1, 360)), 'shorts',
        lambda v: np.where(v[:, 1] > waist + .005, 1.0, 0), shorts_weights, shorts_stretch)
body_o.hide_viewport = True

# ---- 3. socks and boots
def region(maskf, inflate, name, tris, uvf, smooth_it=0, remesh=None, weights=None, post=None):
    m = maskf(cent, wq); v, f, ids = sub(B, q[m]); o = obj(v, f, name=name); me = o.data
    if remesh:
        r = o.modifiers.new('r', 'REMESH'); r.mode = 'VOXEL'; r.voxel_size = remesh
    if smooth_it: s = o.modifiers.new('s', 'SMOOTH'); s.iterations = smooth_it; s.factor = .5
    d = o.modifiers.new('d', 'DISPLACE'); d.strength = inflate; d.mid_level = 0
    v, t, _ = evald(o); v = post(v) if post else v; hi = obj(v, t, name=name + '_h')
    for lod, n in tris: vv, tt, _ = decimate(hi, n); add_part(name, lod, vv, tt, uvf(vv, tt), weights=weights)
def sock_uv(v, t):  # u = around, v = height
    p = v[t]; s = np.sign(p[:, :, 0].mean(1))[:, None]; cxx = np.where(s > 0, 1, -1) * abs(hy['shinL'][0] * .5 + hy['footL'][0] * .5); u = np.arctan2(p[:, :, 0] - cxx, p[:, :, 2] - .0) / (2 * np.pi) + .5
    um = u.max(1, keepdims=True) - u; u = np.where(um > .5, u + 1, u); return np.stack([u * .5, np.clip((p[:, :, 1] - .05) / .47, 0, 1)], -1).reshape(-1, 2)
def bulge(v):
    k = smooth(v[:, 1], .12, .2) * smooth(-v[:, 1], -.42, -.34) * np.clip((v[:, 2] - hy['shinL'][2] * .3) / .05, 0, 1); v = v.copy(); v[:, 2] += k * .008; return v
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

# ---- 4. hair
def hair_uv_part(kind, pname, name, tris0, scale=None, cut=None):
    p = mh.proxy(kind, pname); v = mh.fit(p, B / SC) * SC; f, fu = p['q'], p['quv']
    if cut is not None: k = cut(v[f].mean(1)); f, fu = f[k], fu[k]
    if scale is not None: c0 = np.array([0, hy['head'][1] + .09, hy['head'][2] + .02]); v = (v - c0) * scale + c0
    tri = [list(x) for x in f]; good = [i for i, x in enumerate(tri) if len(set(x)) == 4]; f, fu = f[good], fu[good]
    o = obj(v, f, p['uv'], fu, name); vv, tt, uv = decimate(o, tris0); add_part(name, 0, vv, tt, uv, weights=kdj, face=True); return p['tex']
HT = {}
HT['h_short'] = hair_uv_part('hair', 'short01', 'h_short', 1500)
HT['h_side'] = hair_uv_part('hair', 'short02', 'h_side', 1400)
HT['h_slick'] = hair_uv_part('hair', 'short04', 'h_slick', 900)
HT['h_afro'] = hair_uv_part('hair', 'afro01', 'h_afro', 1100)
HT['h_curly'] = hair_uv_part('hair', 'afro01', 'h_curly', 900, np.array([.90, .87, .90]))
HT['h_pony'] = hair_uv_part('hair', 'ponytail01', 'h_pony', 1700)
HT['h_bob'] = hair_uv_part('hair', 'long01', 'h_long', 1500, cut=lambda c_: c_[:, 1] > hy['neck'][1] - .01)

# ---- 5. casual clothes for the open world, staff and fans
CT = {}
for nm, src, n in (('c_tee', 'male_casualsuit04', 2600), ('c_white', 'male_casualsuit06', 2600), ('c_shirt', 'male_casualsuit03', 2800), ('c_jacket', 'male_casualsuit05', 3000), ('c_suit', 'male_elegantsuit01', 3000), ('c_fem1', 'female_casualsuit01', 2800), ('c_fem2', 'female_sportsuit01', 2600)):
    p = mh.proxy('clothes', src); fem = src.startswith('female'); base = MB['female'] if fem else B
    v = mh.fit(p, base / SC) * SC; good = [i for i, x in enumerate(p['q'].tolist()) if len(set(x)) == 4]
    if fem:  # express relative to the neutral body so that the female morph restores it
        v = mh.fit(p, B / SC) * SC
    o = obj(v, p['q'][good], p['uv'], p['quv'][good], nm); vv, tt, uv = decimate(o, n); add_part(nm, 0, vv, tt, uv); CT[nm] = p['tex']
p = mh.proxy('clothes', 'shoes05'); v = mh.fit(p, B / SC) * SC; good = [i for i, x in enumerate(p['q'].tolist()) if len(set(x)) == 4]; o = obj(v, p['q'][good], p['uv'], p['quv'][good], 'c_shoes'); add_part('c_shoes', 0, *decimate(o, 1000)); CT['c_shoes'] = p['tex']

# ---- textures: skin atlases with both irises, and a mask (scalp, beard, brows)
def load(p): return Image.open(p)
eye = {k: next((D / 'proxies/eyes/Low-Poly/textures').glob(f'{k}*eye*.png'), None) or next((D / 'proxies/eyes/Low-Poly/textures').glob(f'*{k}*.png')) for k in ('brown', 'lightblue')}
SK = {'light': 'young_caucasian_male/textures/young_lightskinned_male_diffuse.png', 'dark': 'young_african_male/textures/young_darkskinned_male_diffuse.png', 'asian': 'young_asian_male/textures/young_lightskinned_male_diffuse3.png'}
rng = np.random.default_rng(3)
def samples(p, fitv, n=150000):
    """dense samples of an alpha-mapped proxy: position + alpha"""
    al = np.asarray(load(p['tex']).convert('RGBA'))[:, :, 3] / 255.; f = p['q'][:, [0, 1, 2]]; f2 = p['q'][:, [0, 2, 3]]; F_ = np.concatenate([f, f2]); U_ = np.concatenate([p['quv'][:, [0, 1, 2]], p['quv'][:, [0, 2, 3]]])
    a = np.linalg.norm(np.cross(fitv[F_[:, 1]] - fitv[F_[:, 0]], fitv[F_[:, 2]] - fitv[F_[:, 0]]), axis=1); i = rng.choice(len(F_), n, p=a / a.sum()); r = rng.random((n, 2)); s = r.sum(1) > 1; r[s] = 1 - r[s]; b = np.stack([1 - r.sum(1), r[:, 0], r[:, 1]], 1)
    P = (fitv[F_[i]] * b[:, :, None]).sum(1); uv = (p['uv'][U_[i]] * b[:, :, None]).sum(1); return P, al[((1 - uv[:, 1]) * (al.shape[0] - 1)).astype(int) % al.shape[0], (uv[:, 0] * (al.shape[1] - 1)).astype(int) % al.shape[1]]
N = 1024
# texel -> 3D position on the head
posmap = np.full((N, N, 3), np.nan, np.float32)
T3 = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]); U3 = np.concatenate([qu[:, [0, 1, 2]], qu[:, [0, 2, 3]]]); hd = W[T3].mean(1)[:, [BI['head'], BI['neck']]].sum(1) > .3
for t3, u3 in zip(T3[hd], U3[hd]):
    p2 = np.stack([mh.uv[u3][:, 0] * N, (1 - mh.uv[u3][:, 1]) * N], 1); lo, hi_ = np.floor(p2.min(0)).astype(int) - 1, np.ceil(p2.max(0)).astype(int) + 1
    X, Y = np.meshgrid(np.arange(lo[0], hi_[0] + 1), np.arange(lo[1], hi_[1] + 1)); d = np.array([[p2[1, 0] - p2[0, 0], p2[2, 0] - p2[0, 0]], [p2[1, 1] - p2[0, 1], p2[2, 1] - p2[0, 1]]]); de = np.linalg.det(d)
    if abs(de) < 1e-9: continue
    s = np.linalg.inv(d) @ np.stack([X.ravel() + .5 - p2[0, 0], Y.ravel() + .5 - p2[0, 1]]); m = (s[0] > -.08) & (s[1] > -.08) & (s.sum(0) < 1.08); P = B[t3[0]] + s[0][m, None] * (B[t3[1]] - B[t3[0]]) + s[1][m, None] * (B[t3[2]] - B[t3[0]])
    xx, yy = np.clip(X.ravel()[m], 0, N - 1), np.clip(Y.ravel()[m], 0, N - 1); posmap[yy, xx] = P
ok = ~np.isnan(posmap[:, :, 0]); PT = posmap[ok]
def project(kind, name, rad, blur, k=6):
    p = mh.proxy(kind, name); P, a = samples(p, mh.fit(p, B / SC) * SC); dd, ii = cKDTree(P).query(PT, k); v = np.where(dd < rad, a[ii], 0).mean(1); im = np.zeros((N, N), np.float32); im[ok] = v
    return np.asarray(Image.fromarray((np.clip(im, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(blur)), np.float32) / 255
scalp = np.maximum(project('hair', 'short04', .02, 5), project('hair', 'short01', .014, 5)); beard = np.maximum(project('hair', 'Full_beard', .012, 4), project('hair', 'Moustache', .012, 3)); brow = np.clip(project('eyebrows', 'eyebrow002', .016, 1.0, 2) * 1.4, 0, 1)
print('mask cover', scalp.mean(), beard.mean(), brow.mean())
Image.fromarray((np.stack([scalp, beard, brow], -1) * 255).astype(np.uint8)).resize((768, 768), Image.LANCZOS).save(OUT / 'mask.png', optimize=True)
for k, f in SK.items():
    im = load(D / 'skins' / f).convert('RGB').resize((N, N), Image.LANCZOS)
    a = np.asarray(im, np.float32); noise = rng.normal(0, 1, (N, N)); noise = gaussian_filter(noise, .8); a = np.clip(a * (1 + noise[:, :, None] * .035), 0, 255); im = Image.fromarray(a.astype(np.uint8))
    im.paste(load(eye['brown']).convert('RGB').resize((170, 170), Image.LANCZOS), (845, 5)); im.paste(load(eye['lightblue']).convert('RGB').resize((130, 130), Image.LANCZOS), (2, 600)); im.save(OUT / f'skin_{k}.jpg', quality=88)
def tint_hair(p, out, size):
    im = load(p).convert('RGBA').resize(size, Image.LANCZOS); a = np.asarray(im, np.float32); l = a[:, :, :3].mean(2); m = a[:, :, 3] > 40; l = l / max(np.percentile(l[m], 90), 1) * 210
    # opaque texels carry colour everywhere so mip-maps do not get dark fringes
    g = np.where(m, l, l[m].mean()); Image.fromarray(np.stack([np.clip(g, 0, 255)] * 3 + [a[:, :, 3]], -1).astype(np.uint8)).save(out, optimize=True)
for n, s in (('h_short', 512), ('h_side', 512), ('h_slick', 512), ('h_afro', 512), ('h_pony', 512), ('h_bob', 512)): tint_hair(HT[n], OUT / f'{n}.png', (s, s))
for n, p in CT.items(): load(p).convert('RGB').resize((1024, 1024) if n != 'c_shoes' else (512, 512), Image.LANCZOS).save(OUT / f'{n}.jpg', quality=82)

# ---- pack
head, blob = dict(bones=BONES, parents=[-1 if PAR[b] is None else BI[PAR[b]] for b in BONES], height=float(H), joints=JB.round(5).tolist(), jmorph={k: (JM[k] - JB).round(5).tolist() for k in JM}, faces=len(FACE), parts=[], boxes=dict(shirt=shirt_box, shorts=shorts_box)), bytearray()
def put(a):
    a = np.ascontiguousarray(a); 
    while len(blob) % 4: blob.append(0)
    o = len(blob); blob.extend(a.tobytes()); return o
for p in parts:
    e = dict(name=p['name'], lod=p['lod'], n=len(p['pos']), t=len(p['idx']), pos=put(p['pos'].astype(np.float32)), uv=put(p['uv'].astype(np.float32)), idx=put(p['idx'].astype(np.uint16)), wid=put(p['wid'].astype(np.uint16)), si=put(p['si'].astype(np.uint8)))
    sw = np.round(p['sw'] * 255).astype(int); sw[:, 0] += 255 - sw.sum(1); e['sw'] = put(sw.astype(np.uint8)); e['mor'] = {}
    for k, d in p['mor'].items():
        d = np.round(d * 20000); 
        if np.abs(d).max() < 2: continue
        nz = np.abs(d).max(1) > 1
        if nz.mean() < .6: i = np.nonzero(nz)[0]; e['mor'][k] = [put(d[i].astype(np.int16)), put(i.astype(np.uint16)), len(i)]
        else: e['mor'][k] = [put(d.astype(np.int16))]
    head['parts'].append(e)
hj = json.dumps(head, separators=(',', ':')).encode(); hj += b' ' * (-len(hj) % 4)
data = len(hj).to_bytes(4, 'little') + hj + bytes(blob); (OUT / 'human.bin').write_bytes(gzip.compress(data, 9)); print('human.bin', len(data) // 1024, 'KB raw', (OUT / 'human.bin').stat().st_size // 1024, 'KB gz')
if len(sys.argv) > 3: np.savez(sys.argv[3], **{f"{p['name']}_{p['lod']}_{k}": p[k] for p in parts for k in ('pos', 'uv', 'idx')})
