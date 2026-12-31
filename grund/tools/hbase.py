"""Shared body data for the character builders: base mesh, rig, morphs, binding and small Blender helpers.
first argument of every builder: the makehuman-data package dir"""
import sys, json, gzip, math
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import bpy, bmesh, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter
from scipy import sparse
from PIL import Image, ImageFilter
from mhlib import MH, athlete

mh = MH(sys.argv[1]); D = mh.d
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
# how far every finger joint is bent towards the palm (degrees, first to last joint, all measured from the flat hand) and how far the finger points sideways towards the thumb.
# rest: a hand hanging at the side; fist: loosely closed, as when running; open: spread to stop a ball
HAND = {
 'rest': {1: ((38, 44), (32, 26), (36, 12)), 2: ((26, 7), (56, 7), (70, 6)), 3: ((32, 1), (65, 1), (81, 1)), 4: ((37, -4), (71, -3), (88, -3)), 5: ((40, -9), (70, -7), (87, -6))},
 'fist': {1: ((50, 34), (52, 6), (62, -26)), 2: ((58, 4), (122, 3), (156, 2)), 3: ((63, 0), (130, 0), (164, 0)), 4: ((66, -3), (133, -3), (166, -3)), 5: ((68, -6), (130, -6), (162, -6))},
 'open': {1: ((26, 66), (18, 58), (16, 52)), 2: ((6, 15), (13, 15), (18, 14)), 3: ((8, 3), (17, 3), (22, 3)), 4: ((8, -7), (17, -7), (22, -7)), 5: ((8, -19), (18, -18), (22, -18))}}
def towards(a, b):
    """the smallest turn that takes direction a to direction b"""
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b); c = np.cross(a, b); s = np.linalg.norm(c); return np.eye(3) if s < 1e-6 else rot(c, math.atan2(s, a @ b))
def curl(v, shape='rest'):
    """puts the fingers of both hands into one of the shapes above, joint by joint from the knuckle outwards"""
    v = v.copy(); o = v.copy(); jt = lambda n, e='head': np.asarray(mh.joint(o, f'{n}____{e}')); nz = lambda a: a / np.linalg.norm(a)
    for s in 'LR':
        w0 = jt(f'wrist.{s}'); d = nz(jt(f'finger3-1.{s}') - w0); side = jt(f'finger2-1.{s}') - jt(f'finger5-1.{s}'); side = nz(side - d * (side @ d)); palm = np.cross(d, side); palm *= np.sign((jt(f'finger1-3.{s}', 'tail') - w0) @ palm)
        for f, tg in HAND[shape].items():
            at = jt(f'finger{f}-1.{s}')
            for q, (al, be) in enumerate(tg, 1):
                j0 = jt(f'finger{f}-{q}.{s}'); j1 = jt(f'finger{f}-{q + 1}.{s}') if q < 3 else jt(f'finger{f}-3.{s}', 'tail'); al, be = math.radians(al), math.radians(be)
                R = towards(j1 - j0, math.cos(al) * (math.cos(be) * d + math.sin(be) * side) + math.sin(al) * palm); w = Wfing[:, [i for i, n in enumerate(raw) if n == f'finger{f}-{q}.{s}']].sum(1, keepdims=True); v += ((o - j0) @ R.T + at - o) * w; at = at + R @ (j1 - j0)
    return v

FACE = [  # paired targets (+ / -) giving every player his own face
 ('head/head-square',), ('head/head-oval',), ('head/head-triangular',), ('head/head-scale-horiz-more', 'head/head-scale-horiz-less'), ('chin/chin-width-max', 'chin/chin-width-min'), ('chin/chin-prominent-more', 'chin/chin-prominent-less'), ('chin/chin-height-max', 'chin/chin-height-min'),
 ('nose/nose-scale-horiz-incr', 'nose/nose-scale-horiz-decr'), ('nose/nose-scale-depth-incr', 'nose/nose-scale-depth-decr'), ('nose/nose-hump-morehump', 'nose/nose-hump-lesshump'), ('nose/nose-point-up', 'nose/nose-point-down'), ('mouth/mouth-scale-horiz-incr', 'mouth/mouth-scale-horiz-decr'),
 ('eyes/*-eye-size-big', 'eyes/*-eye-size-small'), ('eyes/*-eye-move-out', 'eyes/*-eye-move-in'), ('cheek/*-cheek-bones-out', 'cheek/*-cheek-bones-in'), ('cheek/*-cheek-volume-inflate', 'cheek/*-cheek-volume-deflate'), ('ears/*-ear-wing-out', 'ears/*-ear-wing-in'), ('forehead/forehead-nubian-more', 'forehead/forehead-nubian-less'),
 ('head/head-round',), ('head/head-rectangular',), ('head/head-age-more',), ('head/head-scale-vert-more', 'head/head-scale-vert-less'), ('head/head-fat', 'head/head-skinny'), ('eyebrows/eyebrows-angle-up', 'eyebrows/eyebrows-angle-down'), ('eyebrows/eyebrows-trans-vert-more', 'eyebrows/eyebrows-trans-vert-less'), ('eyes/*-eye-corner2-up', 'eyes/*-eye-corner2-down'),
 ('nose/nose-width2-max', 'nose/nose-width2-min'), ('nose/nose-point-width-more', 'nose/nose-point-width-less'), ('nose/nose-scale-vert-incr', 'nose/nose-scale-vert-decr'), ('mouth/mouth-upperlip-height-max', 'mouth/mouth-upperlip-height-min'), ('mouth/mouth-lowerlip-height-max', 'mouth/mouth-lowerlip-height-min'), ('mouth/mouth-trans-up', 'mouth/mouth-trans-down'), ('mouth/mouth-laugh-lines-in', 'mouth/mouth-laugh-lines-out'),
 ('chin/chin-jaw-drop-more', 'chin/chin-jaw-drop-less'), ('chin/chin-bones-out', 'chin/chin-bones-in'), ('ears/*-ear-size-big', 'ears/*-ear-size-small'), ('cheek/*-cheek-inner-inflate', 'cheek/*-cheek-inner-deflate'), ('neck/neck-scale-horiz-more', 'neck/neck-scale-horiz-less')]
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
def pose(mix, extra=None, shape='rest'):
    v = mh.body(mix)
    if extra is not None: v = v + extra
    v = curl(v, shape); feet = v[:NB, 1].min(); v = v - [0, feet, 0]; return v * SC
B = pose(BASE); H = B[:NB, 1].max(); print('base height', H)
MB = {k: pose(m) for k, m in MORPH.items()}
def joints(v): return np.array([v[mh.joints[J[b]]].mean(0) for b in BONES], np.float32)
JB = joints(B); JM = {k: joints(v) for k, v in MB.items()}
FD = [face_delta(k) * SC for k in range(len(FACE))]; GRIP = {'fist': pose(BASE, shape='fist') - B, 'open': pose(BASE, shape='open') - B}
INDEX = Wfing[:, [i for i, n in enumerate(raw) if n.startswith('finger2-')]].sum(1)  # so that the first finger can point while the others close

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

# ---- hanging arms. Moving bones alone turns the shoulder into a ball, so every part with sleeves or arms carries a second, corrected shape for arms that hang down
DROP = .10  # how far the collarbones sink with hanging arms (radians); the game reads it from the file
def hang_mats(up=6., fore=14.):
    """bone matrices with the upper arms `up` degrees away from the body and the forearms a little forward"""
    M = np.tile(np.eye(4), (len(BONES), 1, 1)); j = lambda b: JB[BI[b]].astype(float)
    for s, sg in (('L', 1), ('R', -1)):
        c0, a0, e0, h0 = j('clav' + s), j('arm' + s), j('fore' + s), j('hand' + s); Rc = rot(np.array([0, 0, 1.]), -sg * DROP); a1 = c0 + Rc @ (a0 - c0); u, f = math.radians(up), math.radians(fore)
        Ra = towards(e0 - a0, np.array([sg * math.sin(u), -math.cos(u), -.04])); e1 = a1 + Ra @ (e0 - a0); Rf = towards(h0 - e0, np.array([sg * .03, -math.cos(f), math.sin(f)]))
        for b, R, p0, p1 in (('clav', Rc, c0, c0), ('arm', Ra, a0, a1), ('fore', Rf, e0, e1), ('hand', Rf, e0, e1)): m = np.eye(4); m[:3, :3] = R; m[:3, 3] = p1 - R @ p0; M[BI[b + s]] = m
    return M
def hang_shape(P, T, wid, w, sig=.055):
    """delta mush: blur the shape at rest and in the new pose, put the detail back where the blurred surface went; returned as an offset at rest"""
    ids, inv = np.unique(wid, return_inverse=True); n = len(ids); cnt = np.bincount(inv, minlength=n)[:, None]; av = lambda x: np.stack([np.bincount(inv, x[:, k], n) for k in range(x.shape[1])], 1) / cnt; p = av(P.astype(float)); ww = av(w.astype(float)); t = inv[T]
    e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]); e = np.unique(np.concatenate([e, e[:, ::-1]]), axis=0); e = e[e[:, 0] != e[:, 1]]; ln = np.linalg.norm(p[e[:, 0]] - p[e[:, 1]], axis=1); g = 1 / np.maximum(ln, .004); A = sparse.csr_matrix((g, (e[:, 0], e[:, 1])), (n, n)); A = sparse.diags(1 / np.maximum(np.asarray(A.sum(1)).ravel(), 1e-9)) @ A; it = int(np.clip(2 * (sig / (.7 * np.median(ln))) ** 2, 8, 160))
    M = np.einsum('ij,jkl->ikl', ww, hang_mats()); posed = np.einsum('ikl,il->ik', M[:, :3, :3], p) + M[:, :3, 3]; a, b = p.copy(), posed.copy()
    for _ in range(it): a = a * .5 + (A @ a) * .5; b = b * .5 + (A @ b) * .5
    C = np.zeros((n, 3, 3)); np.add.at(C, e[:, 0], np.einsum('ij,ik->ijk', b[e[:, 1]] - b[e[:, 0]], a[e[:, 1]] - a[e[:, 0]])); U, _, V = np.linalg.svd(C); d = np.sign(np.linalg.det(U @ V)); U[:, :, 2] *= d[:, None]; R = U @ V; goal = b + np.einsum('ijk,ik->ij', R, p - a)
    ax = np.abs(p[:, 0]); arm = np.zeros(n)
    for s in 'LR': q0, q1 = JB[BI['arm' + s]], JB[BI['fore' + s]]; arm = np.maximum(arm, np.where(p[:, 0] * (1 if s == 'L' else -1) > 0, ((p - q0) @ (q1 - q0)) / ((q1 - q0) @ (q1 - q0)), 0))
    k = (1 - smooth(arm, .62, .92)) * smooth(p[:, 1], JB[BI['chest']][1] - .12, JB[BI['chest']][1] + .02) * (1 - smooth(p[:, 1], JB[BI['neck']][1] + .00, JB[BI['neck']][1] + .05) * (1 - smooth(ax, .07, .12))); back = np.einsum('ikl,il->ik', np.linalg.inv(M[:, :3, :3]), goal - posed) * k[:, None]
    return back[inv].astype(np.float32)

parts = []
def add_part(name, lod, v, t, uv, weights=None, face=False, fix=None):
    p, u, idx, wid = weld(v, t, uv); ti, bw = bind(p)
    w = (W[ti] * bw[:, :, None]).sum(1) if weights is None else weights(p, (W[ti] * bw[:, :, None]).sum(1))
    if fix: p = fix(p)
    top = np.argsort(-w, 1)[:, :4]; tw = np.take_along_axis(w, top, 1); tw /= tw.sum(1, keepdims=True)
    mor = {k: ((MB[k][ti] - B[ti]) * bw[:, :, None]).sum(1) for k in MB}
    if face: mor.update({f'f{k}': (FD[k][ti] * bw[:, :, None]).sum(1) for k in range(len(FD))})
    if name in ('skin', 'shirt') or name.startswith('c_') and name != 'c_shoes': mor['down'] = (DOWN[ti] * bw[:, :, None]).sum(1)
    if name in ('skin', 'gloves') and lod == 0: mor.update({k: (d[ti] * bw[:, :, None]).sum(1) for k, d in GRIP.items()}); mor['index'] = np.repeat((INDEX[ti] * bw).sum(1, keepdims=True), 3, 1) * .05
    parts.append(dict(name=name, lod=lod, pos=p, uv=u, idx=idx, wid=np.unique(wid, return_inverse=True)[1], si=top, sw=tw, mor=mor)); print(f'{name:10s} lod{lod} verts {len(p):5d} tris {len(idx):5d}')

bpy.ops.wm.read_factory_settings(use_empty=True)
hy = {b: JB[BI[b]] for b in BONES}
smooth = lambda x, a, b: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))
DOWN = np.zeros((mh.n, 3), np.float32); DOWN[:NB] = hang_shape(B[:NB], TRI, np.arange(NB), W[:NB] / np.maximum(W[:NB].sum(1, keepdims=True), 1e-6))  # clothes take it over from the skin under them
leg_y = lambda f: hy['thighL'][1] + (hy['shinL'][1] - hy['thighL'][1]) * f
def sub(v, f): u, i = np.unique(f, return_inverse=True); return v[u], i.reshape(f.shape), u
