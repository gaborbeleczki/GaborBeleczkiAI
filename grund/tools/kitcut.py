"""Cuts a football shirt and shorts from the body, drapes them with a cloth simulation (arms lowered, the way players
carry them), lays the panels out flat without stretching and bakes folds and shade into one shared map.
usage: python kitcut.py <makehuman-data package dir> <cache.npz>"""
from hbase import *
import time
import scipy.sparse as sp, scipy.sparse.linalg as spl
T0 = time.time(); log = lambda *a: print(f'{time.time() - T0:5.1f}s', *a, flush=True)
q = mh.q[(mh.q < NB).all(1)]; TRI = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]); bvh = BVHTree.FromPolygons(B[:NB].tolist(), TRI.tolist())   # the closed body, nothing hidden
QC, QW = B[q].mean(1), W[q].mean(1); wn = lambda *b: QW[:, [BI[x] for x in b]].sum(1)
arm_t = lambda P, s: ((P - hy[f'arm{s}']) @ (hy[f'fore{s}'] - hy[f'arm{s}'])) / np.sum((hy[f'fore{s}'] - hy[f'arm{s}']) ** 2)
CUFF = .74
# ---- skinning in and out of the draping pose
def pose_mats(deg):
    M = np.tile(np.eye(4), (len(BONES), 1, 1))
    for s, sg in (('L', -1), ('R', 1)):
        a = math.radians(deg) * sg; R = np.array([[math.cos(a), -math.sin(a), 0], [math.sin(a), math.cos(a), 0], [0, 0, 1]]); p = hy[f'arm{s}']; m = np.eye(4); m[:3, :3] = R; m[:3, 3] = p - R @ p
        for b in ('arm', 'fore', 'hand'): M[BI[b + s]] = m
    return M
def skin(v, w, M, inv=False):
    A = np.einsum('ij,jkl->ikl', w, M)
    if inv: A = np.linalg.inv(A)
    return np.einsum('ikl,il->ik', A[:, :3, :3], v) + A[:, :3, 3]
# ---- mesh helpers
def vnormals(v, f):
    n = np.zeros_like(v); fn = np.cross(v[f[:, 2]] - v[f[:, 0]], v[f[:, -1]] - v[f[:, 1]]) if f.shape[1] == 4 else np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for k in range(f.shape[1]): np.add.at(n, f[:, k], fn)
    return n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-12)
def edges(f): return np.concatenate([f[:, [k, (k + 1) % f.shape[1]]] for k in range(f.shape[1])])
def loops(f):
    e = np.sort(edges(f), 1); u, c = np.unique(e, axis=0, return_counts=True); adj = {}
    for a, b in u[c == 1]: adj.setdefault(int(a), []).append(int(b)); adj.setdefault(int(b), []).append(int(a))
    seen, out = set(), []
    for s0 in adj:
        if s0 in seen: continue
        L, a = [s0], s0; seen.add(s0)
        while True:
            nx = [b for b in adj[a] if b not in seen]
            if not nx: break
            a = nx[0]; seen.add(a); L.append(a)
        if len(L) > 6: out.append(np.array(L))
    return out
def lap(n, f):
    e = edges(f); e = np.unique(np.concatenate([e, e[:, ::-1]]), axis=0); A = sp.csr_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)); return sp.diags(1 / np.maximum(A.sum(1).A1 if hasattr(A.sum(1), 'A1') else np.asarray(A.sum(1)).ravel(), 1)) @ A
def relax_loops(v, f, it=30):
    """rounds off the staircase left by cutting along mesh faces, then lets the first rows follow"""
    v = v.copy(); L = loops(f)
    for l in L:
        p = v[l]
        for _ in range(it): p = p * .5 + (np.roll(p, 1, 0) + np.roll(p, -1, 0)) * .25
        v[l] = p
    A = lap(len(v), f); fixed = np.zeros(len(v), bool); fixed[np.concatenate(L)] = True; d = fixed.copy()
    for _ in range(3): d = d | (A @ d > 0)
    m = d & ~fixed
    for _ in range(12): v[m] = (v * .5 + (A @ v) * .5)[m]
    return v
def outside(v, d, tree=None):
    t = tree or bvh
    for i, x in enumerate(v):
        loc, nrm, _, _ = t.find_nearest(Vector(x)); k = (Vector(x) - loc).dot(nrm)
        if k < d[i]: v[i] = x + np.array(nrm) * (d[i] - k)
    return v
# ---- cutting
def cut_shirt():
    y, x, z = QC[:, 1], QC[:, 0], QC[:, 2]; r = np.hypot(x, z - hy['neck'][2] * .6); front = np.clip(z / .08, -1, 1)
    neck = (y > 1.505 - .035 * np.clip(front, 0, 1) + .012 * np.clip(-front, 0, 1)) & (r < .115) | (wn('neck', 'head') > .55)
    k = (y > .985) & ~neck & (wn('handL', 'handR', 'foreL', 'foreR') < .9)
    for s in 'LR': k &= ~((wn(f'arm{s}', f'fore{s}', f'hand{s}') > .5) & (arm_t(QC, s) > CUFF))
    v, f, _ = sub(B, q[k]); v = v.copy()
    # hem: extend the lowest border down over the hips
    bot = min(loops(f), key=lambda l: v[l][:, 1].mean() + 9 * (len(l) < 20)); P = v[bot]; o = np.argsort(np.arctan2(P[:, 0], P[:, 2])); L = bot[o]; body = B[:NB]; V, F = [v], [f]; prev = L; base = len(v); y0 = P[:, 1].mean(); rows = 6; HEM = .872
    th = np.arctan2(v[L][:, 0], v[L][:, 2] - .0)
    # orientation of the loop against neighbouring faces
    fs = {tuple(sorted((int(a), int(b)))): (int(a), int(b)) for a, b in edges(f)}
    for j in range(1, rows + 1):
        yy = y0 + (HEM - y0) * j / rows; near = body[np.abs(body[:, 1] - yy) < .02]; near = near[np.abs(near[:, 0]) < .24]; tn = np.arctan2(near[:, 0], near[:, 2]); rn = np.hypot(near[:, 0], near[:, 2]); r_ = np.array([rn[np.abs((tn - t + np.pi) % (2 * np.pi) - np.pi) < .22].max(initial=.12) for t in th])
        for _ in range(3): r_ = r_ * .5 + (np.roll(r_, 1) + np.roll(r_, -1)) * .25
        rt = np.hypot(v[L][:, 0], v[L][:, 2]); r_ = np.maximum(r_, rt * .97); row = np.stack([np.sin(th) * r_, np.full(len(th), yy), np.cos(th) * r_], 1); idx = np.arange(base, base + len(L)); base += len(L); V.append(row)
        for a in range(len(L)):
            b = (a + 1) % len(L); e = fs.get(tuple(sorted((int(L[a]), int(L[b]))))); F.append([[prev[b], prev[a], idx[a], idx[b]] if e is None or e == (int(L[a]), int(L[b])) else [prev[a], prev[b], idx[b], idx[a]]])
        prev = idx
    v, f = np.concatenate(V).astype(np.float64), np.concatenate([np.asarray(x) for x in F]); v = relax_loops(v, f); A = lap(len(v), f); bd = np.zeros(len(v), bool); bd[np.concatenate(loops(f))] = True
    for _ in range(14): v[~bd] = (v * .4 + (A @ v) * .6)[~bd]                # no navel, spine or nipples in the pattern
    n = vnormals(v, f); ax = np.abs(v[:, 0]); top = smooth(n[:, 1], .35, .8) * smooth(v[:, 1], 1.35, 1.43); sl = np.zeros(len(v))
    for s in 'LR': sl = np.maximum(sl, smooth(arm_t(v, s), .05, .5) * (v[:, 0] * (1 if s == 'L' else -1) > .17))
    grow = .007 + .015 * smooth(-v[:, 1], -1.36, -1.08) + .016 * sl; grow = grow * (1 - top * .72); v = outside(v, np.maximum(grow * .8, .003)); return v + n * (grow * .35)[:, None], f
def cut_shorts():
    k = (QC[:, 1] < 1.045) & (QC[:, 1] > leg_y(.72)) & (np.abs(QC[:, 0]) < .30) & (wn('handL', 'handR', 'foreL', 'foreR') < .2); v, f, _ = sub(B, q[k]); v = relax_loops(v.astype(np.float64), f); A = lap(len(v), f); bd = np.zeros(len(v), bool); bd[np.concatenate(loops(f))] = True
    for _ in range(18): v[~bd] = (v * .4 + (A @ v) * .6)[~bd]
    low = smooth(-v[:, 1], -.93, -leg_y(.72)); s = np.sign(v[:, 0]); lx, lz = hy['thighL'][0] + (hy['shinL'][0] - hy['thighL'][0]) * .5, hy['thighL'][2] * .5 + hy['shinL'][2] * .5
    dx, dz = v[:, 0] - s * lx, v[:, 2] - lz; out = np.where(dx * s > 0, 1.0, .55); v[:, 0] += dx * low * .40 * out; v[:, 2] += dz * low * .42
    n = vnormals(v, f); grow = .004 + .018 * smooth(-v[:, 1], -1.0, -.82); v = outside(v, grow); v[:, 0] = np.where((np.abs(v[:, 0]) < .012) & (v[:, 1] < .9), np.sign(v[:, 0] + 1e-9) * .012, v[:, 0]); return v, f
# ---- draping
def drape(v, f, levels, frames, pin, lower, w_of, name, quality=6, over=None):
    sc = bpy.context.scene; sc.gravity = (0, 0, -9.81); sc.frame_end = frames; sc.frame_set(1)
    bo = obj(B[:NB], q, name='c_' + name)
    if lower:
        bo.shape_key_add(name='Basis'); k = bo.shape_key_add(name='down'); P = to_b(skin(B[:NB].astype(np.float64), W[:NB] / W[:NB].sum(1, keepdims=True), pose_mats(lower))); k.data.foreach_set('co', P.astype(np.float32).ravel())
        k.value = 0; k.keyframe_insert('value', frame=2); k.value = 1; k.keyframe_insert('value', frame=int(frames * .5))
    bo.modifiers.new('c', 'COLLISION'); bo.collision.thickness_outer = .0035; bo.collision.cloth_friction = 6
    if over is not None:  # the shirt also lies on the shorts
        so = obj(*over, name='under'); so.modifiers.new('c', 'COLLISION'); so.collision.thickness_outer = .003; so.collision.cloth_friction = 6
    o = obj(v, f, name=name); m = o.modifiers.new('s', 'SUBSURF'); m.levels = m.render_levels = levels; bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.object.modifier_apply(modifier='s')
    hv, ht0, _ = evald(o); fq = np.array([list(p.vertices) for p in o.data.polygons]); hv = fr_b(np.array([x.co[:] for x in o.data.vertices])); pw = pin(hv); g = o.vertex_groups.new(name='pin')
    for i in np.nonzero(pw > 0)[0]: g.add([int(i)], float(pw[i]), 'REPLACE')
    m = o.modifiers.new('cl', 'CLOTH'); s = m.settings; s.quality = quality; s.mass = .16; s.tension_stiffness = 22; s.compression_stiffness = 9; s.shear_stiffness = 6; s.bending_stiffness = .5; s.vertex_group_mass = 'pin'; s.air_damping = 1.5
    c = m.collision_settings; c.collision_quality = 3; c.distance_min = .0035; c.use_self_collision = False; m.point_cache.frame_end = frames
    for fr in range(1, frames + 1): sc.frame_set(fr)
    r, _, _ = evald(o)
    for x in (o, bo) + ((so,) if over is not None else ()): bpy.data.objects.remove(x)
    log(name, 'draped', len(r), 'verts', 'moved', np.linalg.norm(r - hv, axis=1).mean().round(4)); return hv, r.astype(np.float64), fq
def weights_of(v, soft):
    ti, bw = bind(v); w = (W[ti] * bw[:, :, None]).sum(1); return w, ti, bw
def main():
    out = {}
    for name in ('shorts', 'shirt'):
        v, f = cut_shirt() if name == 'shirt' else cut_shorts(); log(name, 'cage', len(v), 'verts', len(f), 'quads', 'loops', [len(l) for l in loops(f)])
        w, ti, bw = weights_of(v, 0); w = w.astype(np.float64)
        if name == 'shirt':
            for s in 'LR': w[:, BI['hips']] += w[:, BI[f'thigh{s}']] + w[:, BI[f'shin{s}']]; w[:, BI[f'thigh{s}']] = w[:, BI[f'shin{s}']] = 0; w[:, BI[f'arm{s}']] += w[:, BI[f'fore{s}']] + w[:, BI[f'hand{s}']]; w[:, BI[f'fore{s}']] = w[:, BI[f'hand{s}']] = 0
            w[:, BI['chest']] += w[:, BI['neck']] + w[:, BI['head']]; w[:, BI['neck']] = w[:, BI['head']] = 0
        else:
            for s, sg in (('L', 1), ('R', -1)):
                w[:, BI[f'thigh{s}']] += w[:, BI[f'shin{s}']]; w[:, BI[f'shin{s}']] = 0; o = 'R' if s == 'L' else 'L'; m = (v[:, 0] * sg > 0) & (v[:, 1] < .90); w[m, BI[f'thigh{s}']] += w[m, BI[f'thigh{o}']]; w[m, BI[f'thigh{o}']] = 0
            w[:, BI['hips']] += w[:, BI['spine']] + w[:, BI['chest']]; w[:, BI['spine']] = w[:, BI['chest']] = 0
        for b in BONES:
            if b.startswith(('hand', 'foot', 'toe')): w[:, BI[b]] = 0
        A = lap(len(v), f)
        for _ in range(5 if name == 'shirt' else 3): w = w * .5 + (A @ w) * .5
        w /= w.sum(1, keepdims=True); low = 27 if name == 'shirt' else 0; lv = 2
        pin = (lambda p: np.clip((1.0 * ((np.hypot(p[:, 0], p[:, 2]) < .115) & (p[:, 1] > 1.44))), 0, 1)) if name == 'shirt' else (lambda p: 1.0 * (p[:, 1] > 1.015))
        hv, r, fq = drape(v, f, lv, 46 if name == 'shirt' else 30, pin, low, w, name, over=(out['shorts_hrest'], out['shorts_hf']) if name == 'shirt' else None)
        # weights of the fine mesh: follow the cage through the same subdivision (nearest cage corners)
        dd, ii = cKDTree(v).query(hv, 4); k = 1 / (dd + 1e-4) ** 2; k /= k.sum(1, keepdims=True); hw = (w[ii] * k[:, :, None]).sum(1); M = pose_mats(low); dc, ci = cKDTree(hv).query(v)
        # calm single-cell crumples, keep the folds
        HA = lap(len(r), fq); sl = np.max([smooth(arm_t(hv, s), -.05, .15) * (np.abs(hv[:, 0]) > .15) for s in 'LR'], 0) if name == 'shirt' else np.zeros(len(r)); hb = np.zeros(len(r), bool); hb[np.concatenate(loops(fq))] = True
        for i in range(16): k = (.5 * (sl if i > 3 else np.maximum(sl, .4)))[:, None]; r = np.where(hb[:, None], r, r * (1 - k) + (HA @ r) * k)
        if name == 'shirt':  # clean line over the shoulder
            k = (.5 * smooth(r[:, 1], 1.38, 1.46) * smooth(np.abs(r[:, 0]), .09, .13))[:, None]
            for _ in range(24): r = np.where(hb[:, None], r, r * (1 - k) + (HA @ r) * k)
        for l in loops(fq):
            for _ in range(10): r[l] = r[l] * .5 + (np.roll(r[l], 1, 0) + np.roll(r[l], -1, 0)) * .25
        if name == 'shirt': st = BVHTree.FromPolygons(out['shorts_hrest'].tolist(), [list(map(int, x)) for x in out['shorts_hf']]); m = r[:, 1] < 1.04; r[m] = outside(r[m], np.full(m.sum(), .004), st)
        r = outside(r, np.full(len(r), .0045), BVHTree.FromPolygons(skin(B[:NB].astype(np.float64), W[:NB] / W[:NB].sum(1, keepdims=True), M).tolist(), TRI.tolist())); log(name, 'cage match', dc.max().round(4))
        out.update({f'{name}_f': f, f'{name}_v0': v, f'{name}_w': w, f'{name}_hf': fq, f'{name}_hpose': r, f'{name}_hrest': skin(r, hw, M, True), f'{name}_ci': ci, f'{name}_hw': hw}); log(name, 'done')
    np.savez(sys.argv[2], **out)
main()
