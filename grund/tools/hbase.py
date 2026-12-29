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
hy = {b: JB[BI[b]] for b in BONES}
smooth = lambda x, a, b: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))
leg_y = lambda f: hy['thighL'][1] + (hy['shinL'][1] - hy['thighL'][1]) * f
def sub(v, f): u, i = np.unique(f, return_inverse=True); return v[u], i.reshape(f.shape), u
