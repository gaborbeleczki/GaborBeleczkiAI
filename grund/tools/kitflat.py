"""Lays the draped kit out flat (front, back, sleeves, shorts), and bakes the folds and the shade between them into one map.
usage: python kitflat.py <makehuman-data package dir> <kit cache.npz> <flat cache.npz> <cloth map.jpg>"""
from hbase import *
import time, scipy.sparse as sp, scipy.sparse.linalg as spl
from skinpaint import raster, fill
T0 = time.time(); log = lambda *a: print(f'{time.time() - T0:5.1f}s', *a, flush=True); K = dict(np.load(sys.argv[2])); S = 1024; PX = 660.  # pixels per metre
# island -> centre x, y0 (from the top) and which cloth height sits on y0
RECT = {'front': (0, 0, 402, 511), 'back': (403, 0, 402, 511), 'sleeveL': (808, 0, 216, 296), 'sleeveR': (808, 297, 216, 296), 'sfrontL': (286, 512, 284, 255), 'sfrontR': (0, 512, 284, 255), 'sbackL': (286, 768, 284, 255), 'sbackR': (0, 768, 284, 255)}
nrm = lambda v: v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-12)
def fnorm(v, f): return nrm(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]))
def split(T, X, val):
    """cuts triangles along the zero line of a per-vertex value, so that seams run straight; every per-vertex array in X grows with it"""
    val = np.where(np.abs(val) < .003, 0, val); new, ends, out = {}, [], []
    def mid(a, b):
        k = (min(a, b), max(a, b))
        if k not in new: new[k] = len(val) + len(ends); t = val[k[0]] / (val[k[0]] - val[k[1]]); ends.append((k[0], k[1], t))
        return new[k]
    for t in T.tolist():
        c = [val[t[i]] * val[t[(i + 1) % 3]] < 0 for i in range(3)]; n = sum(c)
        if n == 0: out.append(t)
        elif n == 1: i = c.index(True); a, b, d = t[i], t[(i + 1) % 3], t[(i + 2) % 3]; m = mid(a, b); out += [[a, m, d], [m, b, d]]
        else: i = c.index(False); a, b, d = t[i], t[(i + 1) % 3], t[(i + 2) % 3]; m, k = mid(b, d), mid(d, a); out += [[a, b, m], [a, m, k], [k, m, d]]
    e = np.array(ends).reshape(-1, 3); i, j, t = e[:, 0].astype(int), e[:, 1].astype(int), e[:, 2]
    return np.array(out), {k: np.concatenate([x, x[i] * (1 - t[:, None]) + x[j] * t[:, None]]) for k, x in X.items()}
def flatten(v, f, isl, name):
    """per island: corner ids, then a least-squares layout that follows the wished directions (across, up) on the cloth"""
    uv = np.zeros((len(f), 3, 2)); c = v[f].mean(1); n = fnorm(v, f)
    for i in np.unique(isl):
        m = np.nonzero(isl == i)[0]; F = f[m]; N = n[m]; C = c[m]; key = F.astype(np.int64).copy()
        if i in ('sleeveL', 'sleeveR'):
            s = i[-1]; a, b = hy[f'arm{s}'], hy[f'fore{s}']; d = nrm(b - a); up = np.tile(-d, (len(F), 1)); o = nrm(np.cross(d, [0, 0, 1.])) * (-1 if s == 'L' else 1); w = np.cross(d, o); r = C - a - ((C - a) @ d)[:, None] * d; ph = np.arctan2(r @ w, r @ o); near = np.abs(ph) > 1.7; side = np.where(ph > 0, 1, -1)
            vs = {}
            for k in np.nonzero(near)[0]:
                for x in F[k]: vs.setdefault(int(x), set()).add(int(side[k]))
            both = {x for x, z in vs.items() if len(z) == 2}
            for k in np.nonzero(near & (side > 0))[0]:
                for j in range(3):
                    if int(F[k, j]) in both: key[k, j] += len(v)
        else: sg = 1 if 'front' in i else -1; up = np.array([0, 1., 0]) - np.outer(np.clip(N[:, 1], 0, 1) * 1.1, [0, 0, 1.]) * sg
        up = nrm(up - (up * N).sum(1, keepdims=True) * N); ac = np.cross(up, N); ids, inv = np.unique(key, return_inverse=True); inv = inv.reshape(key.shape); R, Cc, D, bu, bv = [], [], [], [], []; row = 0
        for j in range(3):
            e = v[F[:, (j + 1) % 3]] - v[F[:, j]]; r = np.arange(len(F)) + row; g_ = np.where(np.linalg.norm(np.cross(v[F[:, 1]] - v[F[:, 0]], v[F[:, 2]] - v[F[:, 0]]), axis=1) > 1e-8, 1., .02); R += [r, r]; Cc += [inv[:, (j + 1) % 3], inv[:, j]]; D += [g_, -g_]; bu.append((e * ac).sum(1) * g_); bv.append((e * up).sum(1) * g_); row += len(F)
        A = sp.csr_matrix((np.concatenate(D), (np.concatenate(R), np.concatenate(Cc))), (row, len(ids))); AA = (A.T @ A + sp.eye(len(ids)) * 1e-9).tocsc(); lu = spl.splu(AA); U = np.stack([lu.solve(A.T @ np.concatenate(b)) for b in (bu, bv)], 1); base = v[ids % len(v)]
        if i in ('sleeveL', 'sleeveR'): a = hy[f'arm{i[-1]}']; top = np.abs(np.arctan2(np.einsum('ij,j->i', base - a, w), np.einsum('ij,j->i', base - a, o))) < .5; U[:, 0] -= U[top, 0].mean(); U[:, 1] -= U[:, 1].min()
        elif name == 'shorts': mid = (np.abs(base[:, 0]) < .012) & (base[:, 1] > .95); U[:, 0] -= U[mid, 0].mean(); U[:, 1] += (base[mid, 1] - U[mid, 1]).mean()
        else: mid = np.abs(base[:, 0]) < .03; U[:, 0] -= U[mid, 0].mean(); q0 = mid & (np.abs(base[:, 1] - (1.25 if name == 'shirt' else 1.0)) < .05); U[:, 1] += (base[q0, 1] - U[q0, 1]).mean()
        log(name, i, 'faces', len(F), 'u', U[:, 0].min().round(3), U[:, 0].max().round(3), 'v', U[:, 1].min().round(3), U[:, 1].max().round(3)); x0, y0, rw, rh = RECT[i]
        if i.startswith('sleeve'): X = x0 + 4 + U[:, 1] * PX; Y = y0 + rh / 2 + (U[:, 0] - (U[:, 0].min() + U[:, 0].max()) / 2) * PX * .89 * (1 if i == 'sleeveL' else -1)   # length runs along x: cuff at the left edge
        elif i in ('front', 'back'): X = x0 + rw / 2 + U[:, 0] * PX; Y = ((1.638 if i == 'back' else 1.632) - U[:, 1]) * PX
        else: X = np.where(np.isfinite(U[:, 0]), x0 + (56 if i in ('sfrontL', 'sbackR') else rw - 56) + U[:, 0] * PX, 0); Y = y0 + 1 + (1.015 - U[:, 1]) * PX
        print('   px', X.min().round(), X.max().round(), Y.min().round(), Y.max().round()); X, Y = np.clip(X, x0 + 1, x0 + rw - 1), np.clip(Y, y0 + 1, y0 + rh - 1); uv[m] = np.stack([X, Y], 1)[inv] / S
    uv[..., 1] = 1 - uv[..., 1]; return uv
def main():
    out, bake = {}, []; vn = lambda p, g: nrm(sum(np.stack([np.bincount(g[:, k], (np.cross(p[g[:, 1]] - p[g[:, 0]], p[g[:, 2]] - p[g[:, 0]]))[:, a], len(p)) for a in range(3)], 1) for k in range(3))); q2t = lambda f: np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]])
    for name in ('shirt', 'shorts'):
        ci = K[f'{name}_ci']; X = dict(v=K[f'{name}_v0'].astype(float), pose=K[f'{name}_hpose'][ci].astype(float), pos=K[f'{name}_hrest'][ci].astype(float), w=K[f'{name}_w'].astype(float)); T = q2t(K[f'{name}_f'].astype(int))
        arm = lambda v: np.abs(v[:, 0]) - (hy['armL'][0] - .002 - (v[:, 1] - 1.32) * .143); zc = lambda v: v[:, 2] - (hy['thighL'][2] + (hy['shinL'][2] - hy['thighL'][2]) * np.clip((hy['thighL'][1] - v[:, 1]) / (hy['thighL'][1] - hy['shinL'][1]), 0, 1))
        cuts = [arm, lambda v: np.where(arm(v) < .0031, v[:, 2] - .034, 1)] if name == 'shirt' else [zc, lambda v: v[:, 0]]
        for cut in cuts: T, X = split(T, X, cut(X['v']))
        T = T[(T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 2] != T[:, 0])]; v = X['v']
        A0 = sp.csr_matrix((np.ones(len(T) * 6), (np.concatenate([T[:, [0, 1, 2]].ravel(), T[:, [1, 2, 0]].ravel()]), np.concatenate([T[:, [1, 2, 0]].ravel(), T[:, [0, 1, 2]].ravel()]))), (len(v),) * 2); A0.data[:] = 1; A0 = sp.diags(1 / np.maximum(np.asarray(A0.sum(1)).ravel(), 1)) @ A0
        if name == 'shirt':  # the body mesh is crowded at the navel and the spine: spread those points out so no triangle collapses in the print
            q = ((1 - smooth(np.abs(v[:, 0]), .035, .075)) * smooth(v[:, 1], .98, 1.03) * (1 - smooth(v[:, 1], 1.17, 1.22)))[:, None] * .8
            for _ in range(30):
                for n_ in ('v', 'pose', 'pos'): X[n_] = X[n_] * (1 - q) + (A0 @ X[n_]) * q
            v = X['v']; q = (arm(v) > .0)[:, None] * .5
            for _ in range(5): X['w'] = X['w'] * (1 - q) + (A0 @ X['w']) * q   # the sleeve bends in one soft curve
        c = v[T].mean(1)
        if name == 'shirt': isl = np.where(arm(c) > 0, np.where(c[:, 0] > 0, 'sleeveL', 'sleeveR'), np.where(c[:, 2] < .034, 'back', 'front'))
        else: isl = np.char.add(np.where(zc(c) < 0, 'sback', 'sfront'), np.where(c[:, 0] > 0, 'L', 'R'))
        uv = flatten(v, T, isl, name); lo, ln = X['pose'], vn(X['pose'], T); P, hf = K[f'{name}_hpose'].astype(float), q2t(K[f'{name}_hf'].astype(int)); hn = vn(P, hf)
        e1, e2 = lo[T[:, 1]] - lo[T[:, 0]], lo[T[:, 2]] - lo[T[:, 0]]; d1, d2 = uv[:, 1] - uv[:, 0], uv[:, 2] - uv[:, 0]; de = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]; de = np.where(np.abs(de) < 1e-12, 1e-12, de); tn = nrm((e1 * d2[:, 1:2] - e2 * d1[:, 1:2]) / de[:, None]); bt = nrm((e2 * d1[:, 0:1] - e1 * d2[:, 0:1]) / de[:, None]); log('flipped', (de < 0).mean().round(3))
        low = raster(S, T, uv, np.concatenate([ln[T], np.repeat(tn[:, None], 3, 1), np.repeat(bt[:, None], 3, 1), lo[T]], -1).astype(np.float32), .4)
        world = BVHTree.FromPolygons(P.tolist(), hf.tolist()); rng = np.random.default_rng(1); dirs = nrm(rng.normal(0, 1, (22, 3))); ao = np.ones(len(P)); full = K['shirt_hpose'], q2t(K['shirt_hf'].astype(int)); wb = BVHTree.FromPolygons(full[0].tolist(), full[1].tolist()) if name == 'shorts' else world
        for i in range(len(P)): d = nrm(dirs + hn[i] * 1.02); o_ = Vector(P[i] + hn[i] * .003); ao[i] = np.mean([1 if (h := wb.ray_cast(o_, Vector(x), .16))[0] is None else (h[3] / .16) ** .6 for x in d])
        ok = ~np.isnan(low[..., 0]); pt = low[ok][:, 9:12]; hit = [world.find_nearest(Vector(x)) for x in pt.tolist()]; tri = hf[[h[2] for h in hit]]; q_ = np.array([h[0] for h in hit]); a, b, c_ = P[tri[:, 0]], P[tri[:, 1]], P[tri[:, 2]]; ar = lambda x, y, z: np.linalg.norm(np.cross(y - x, z - x), axis=1); bw = np.stack([ar(q_, b, c_), ar(a, q_, c_), ar(a, b, q_)], 1); bw /= bw.sum(1, keepdims=True) + 1e-12
        hi = np.full((S, S, 4), np.nan, np.float32); hi[ok] = np.concatenate([(hn[tri] * bw[:, :, None]).sum(1), (ao[tri] * bw).sum(1)[:, None]], 1); bake.append((low, hi)); log(name, 'baked', len(pt), 'ao', ao.min().round(2), ao.mean().round(2))
        pos = X['pos']
        if name == 'shirt':  # the simulated sleeve creeps up: let it end a hand above the elbow again
            cnt = {}
            for t3 in T.tolist():
                for e_ in range(3): x, y = sorted((t3[e_], t3[(e_ + 1) % 3])); cnt[(x, y)] = cnt.get((x, y), 0) + 1
            rim = np.zeros(len(pos), bool); rim[[x for e_, n_ in cnt.items() if n_ == 1 for x in e_]] = True
            for s_ in 'LR':
                a, b = hy[f'arm{s_}'], hy[f'fore{s_}']; sg = 1 if s_ == 'L' else -1; L_ = b - a; d_ = L_ / np.linalg.norm(L_); o1 = nrm(np.cross(d_, [0, 0, 1.])); o2 = np.cross(d_, o1); t = ((pos - a) @ L_) / (L_ @ L_); r_ = pos - a - np.outer(t, L_); ph = np.arctan2(r_ @ o2, r_ @ o1); m = (pos[:, 0] * sg > .16) & (arm(X['v']) > -.002); cu = m & rim & (arm(X['v']) > .03)
                od = np.argsort(ph[cu]); pc, tc = ph[cu][od], t[cu][od]; top = np.interp(ph, np.concatenate([pc - 6.2832, pc, pc + 6.2832]), np.tile(tc, 3)); pos = pos + ((smooth(t, .02, np.maximum(top, .1)) * (.72 - top)) * m)[:, None] * L_; log('sleeve end', tc.min().round(3), tc.max().round(3), cu.sum())
        A_ = sp.csr_matrix((np.ones(len(T) * 6), (np.concatenate([T[:, [0, 1, 2]].ravel(), T[:, [1, 2, 0]].ravel()]), np.concatenate([T[:, [1, 2, 0]].ravel(), T[:, [0, 1, 2]].ravel()]))), (len(pos),) * 2); A_ = sp.diags(1 / np.maximum(np.asarray(A_.sum(1)).ravel(), 1)) @ A_; soft_ = (.6 * smooth(X['v'][:, 1], .90, .96) * (1 - smooth(X['v'][:, 1], 1.42, 1.47)) if name == 'shirt' else .35 * np.ones(len(pos)))[:, None]; bd_ = np.zeros(len(pos), bool); ec = np.sort(np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]), 1); ue, uc = np.unique(ec, axis=0, return_counts=True); bd_[ue[uc == 1].ravel()] = True; soft_[bd_] = 0
        for _ in range(8): nn_ = vn(pos, T); pos = pos + nn_ * (((A_ @ pos) - pos) * nn_).sum(1, keepdims=True) * soft_   # along the normal only, so the print stays put
        need = np.full(len(pos), .006)
        if name == 'shirt': need = np.where((np.abs(pos[:, 0]) > .2) & (arm(X['v']) > 0), .014, np.where((pos[:, 1] > 1.44) & (np.abs(pos[:, 0]) < .16), .0085, need))
        for _ in range(2):
            mv = np.zeros_like(pos)
            for k_, x in enumerate(pos):
                loc, no, _i, _d = bvh.find_nearest(Vector(x)); g_ = (Vector(x) - loc).dot(no)
                if g_ < need[k_]: mv[k_] = np.array(no) * (need[k_] - g_)
            pos = pos + mv
        if name == 'shirt':  # near the elbow the longer sleeve moves with the arm under it
            ti_, bw_ = bind(pos); wb_ = (W[ti_] * bw_[:, :, None]).sum(1)
            for s_ in 'LR': a, b = hy[f'arm{s_}'], hy[f'fore{s_}']; t = ((pos - a) @ (b - a)) / ((b - a) @ (b - a)); g_ = (smooth(t, .22, .5) * (pos[:, 0] * (1 if s_ == 'L' else -1) > .2) * (arm(X['v']) > 0))[:, None]; X['w'] = X['w'] * (1 - g_) + wb_ * g_
        log('pushed out', (np.linalg.norm(mv, axis=1) > 1e-5).mean().round(3)); out.update({f'{name}_uv': uv, f'{name}_isl': isl, f'{name}_pos': pos, f'{name}_f': T, f'{name}_w': X['w']})
    im = np.zeros((S, S, 3), np.float32); im[...] = np.nan
    for low, hi in bake:
        ok = ~np.isnan(low[..., 0]) & ~np.isnan(hi[..., 0]); N, T, Bt = nrm(low[..., :3]), low[..., 3:6], low[..., 6:9]; T = nrm(T - (T * N).sum(-1, keepdims=True) * N); Bt = nrm(Bt - (Bt * N).sum(-1, keepdims=True) * N); H = nrm(hi[..., :3]); t = np.stack([(H * T).sum(-1), (H * Bt).sum(-1), hi[..., 3]], -1); im[ok] = t[ok]
    empty = np.isnan(im[..., 0]); im = fill(im); im[..., 0:2] = np.stack([gaussian_filter(im[..., k], .8) for k in (0, 1)], -1)
    from scipy.ndimage import median_filter; im[..., 2] = median_filter(im[..., 2], 9); sl_ = np.linalg.norm(im[..., :2], axis=-1, keepdims=True); im[..., :2] *= np.minimum(1, .42 / np.maximum(sl_, 1e-4))
    calm = smooth(gaussian_filter(im[..., 2], 3), .16, .42)[..., None]; im[..., :2] *= calm; im[..., 2] = np.clip(im[..., 2], .35, 1)
    # socks (574..804, 516..690) have ribs; boots and gloves stay flat
    im[513:, 572:806] = [0, 0, 1]; im[597:, 806:] = [0, 0, 1]; x = np.arange(230); im[516:690, 574:804, 0] = .35 * np.sin(x * 6.283 / 5)[None]
    print('fold strength', np.abs(im[~empty][:, :2]).mean().round(3)); Image.fromarray((np.clip(np.stack([im[..., 0] * .5 + .5, im[..., 1] * .5 + .5, im[..., 2]], -1), 0, 1) * 255).astype(np.uint8)).save(sys.argv[4], quality=92, subsampling=0); np.savez(sys.argv[3], **out); log('saved')
main()
