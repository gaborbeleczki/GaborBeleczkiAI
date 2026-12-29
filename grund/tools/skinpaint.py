"""Repaints the skins at high resolution: the head gets most of the sheet, the scalp loses its painted-on hair, pores and lip
lines are added, brows are transferred hair by hair, and folds and shade are baked into a detail map.
usage: python skinpaint.py <makehuman-data package dir> <hair cache.npz> <out dir>"""
from hbase import *
from scipy.ndimage import map_coordinates, zoom
OUT = Path(sys.argv[3]); N = 1536; rng = np.random.default_rng(5); K = dict(np.load(sys.argv[2]))
# ---- new sheet: (source x0, y0, x1, y1) -> scale, target x0, y0 ; y counted from the top
ISL = {'head': (.637, .165, 1.42, .482, .008), 'body': (.0, .0, .70, .006, .008), 'hand': (.355, .765, .98, .012, .622)}
EYES = [(.010, .872, .115), (.135, .872, .115), (.260, .872, .115)]
def uv_parts():
    """per quad: 0 head, 1 body, 2 hand, found by which faces hang together on the source sheet"""
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    a = qu.ravel(); b = np.roll(qu, 1, 1).ravel(); m = len(mh.uv); lab = connected_components(coo_matrix((np.ones(len(a)), (a, b)), (m, m)), False)[1][qu[:, 0]]; w = W[q].mean(1); out = np.ones(len(q), int); face = np.argmax(B[q].mean(1)[:, 2] * (w[:, BI['head']] > .9)); out[lab == lab[face]] = 0
    for l in np.unique(lab):
        if l != lab[face] and w[lab == l][:, [BI['handL'], BI['handR']]].sum(1).mean() > .5: out[lab == l] = 2
    return out
def remap(uv, isl):
    """uv (…,2) with v up -> new sheet"""
    out = np.empty_like(uv)
    for i, n in enumerate(ISL):
        x0, y0, k, tx, ty = ISL[n]; m = isl == i; out[m, 0] = (uv[m, 0] - x0) * k + tx; out[m, 1] = 1 - (((1 - uv[m, 1]) - y0) * k + ty)
    return out
def triangles():
    f, u = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]), np.concatenate([qu[:, [0, 1, 2]], qu[:, [0, 2, 3]]]); uv = mh.uv[u]; qi = uv_parts(); isl = np.concatenate([qi, qi]); return f, np.stack([remap(uv[:, k], isl) for k in range(3)], 1), isl
def raster(n, F, UV, vals, pad=.12):
    """interpolates per-corner values over the sheet"""
    out = np.full((n, n, vals.shape[-1]), np.nan, np.float32)
    for u3, a in zip(UV, vals):
        x, y = u3[:, 0] * n, (1 - u3[:, 1]) * n; de = (y[1] - y[2]) * (x[0] - x[2]) + (x[2] - x[1]) * (y[0] - y[2])
        if abs(de) < 1e-9: continue
        i0, i1, j0, j1 = int(max(0, x.min() - 1.5)), int(min(n - 1, x.max() + 1.5)), int(max(0, y.min() - 1.5)), int(min(n - 1, y.max() + 1.5))
        if i1 < i0 or j1 < j0: continue
        gx, gy = np.meshgrid(np.arange(i0, i1 + 1) + .5, np.arange(j0, j1 + 1) + .5); s = ((y[1] - y[2]) * (gx - x[2]) + (x[2] - x[1]) * (gy - y[2])) / de; t = ((y[2] - y[0]) * (gx - x[2]) + (x[0] - x[2]) * (gy - y[2])) / de; w = 1 - s - t; e = pad; core = (s >= 0) & (t >= 0) & (w >= 0); m = (s > -e) & (t > -e) & (w > -e); blk = out[j0:j1 + 1, i0:i1 + 1]; m = core | (m & np.isnan(blk[..., 0])); blk[m] = (s[..., None] * a[0] + t[..., None] * a[1] + w[..., None] * a[2])[m]
    return out
def fill(a, it=24):
    """bleeds colours over the island borders"""
    a = a.copy(); bad = np.isnan(a[..., 0])
    for r in (2, 4, 8, 16, 40):
        g = np.where(bad[..., None], 0, a); w = gaussian_filter((~bad).astype(np.float32), r); f = np.stack([gaussian_filter(g[..., k], r) for k in range(a.shape[-1])], -1) / np.maximum(w, 1e-6)[..., None]; m = bad & (w > .02); a[m] = f[m]; bad &= ~m
    a[bad] = np.nanmean(a.reshape(-1, a.shape[-1]), 0); return a
if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True); import time; T0 = time.time(); log = lambda *a: print(f'{time.time() - T0:5.1f}s', *a, flush=True)
    F, UV, isl = triangles(); hm = isl == 0; print('sheet', [(n, UV[isl == i].reshape(-1, 2).min(0).round(3).tolist(), UV[isl == i].reshape(-1, 2).max(0).round(3).tolist()) for i, n in enumerate(ISL)])
    # shade: how much sky each vertex sees
    n_ = np.zeros((NB, 3)); fn = np.cross(B[F[:, 1]] - B[F[:, 0]], B[F[:, 2]] - B[F[:, 0]])
    for k in range(3): np.add.at(n_, F[:, k], fn)
    n_ /= np.linalg.norm(n_, axis=1, keepdims=True) + 1e-9; dirs = rng.normal(0, 1, (40, 3)); dirs /= np.linalg.norm(dirs, axis=1, keepdims=True); used = np.unique(F); ao = np.ones(NB, np.float32)
    for i in used:
        d = dirs + n_[i] * 1.02; d /= np.linalg.norm(d, axis=1, keepdims=True); o = Vector(B[i] + n_[i] * .0015); ao[i] = np.mean([1 if (h := bvh.ray_cast(o, Vector(x), .25))[0] is None else min(1, h[3] / .25) ** .5 for x in d])
    log('shade', ao[used].min().round(2), ao[used].mean().round(2))
    P = raster(N, F[hm], UV[hm], B[F[hm]].astype(np.float32)); ok = ~np.isnan(P[..., 0]); PT = P[ok]; AO = fill(raster(N, F, UV, ao[F][..., None]))[..., 0]; log('positions', ok.mean().round(3))
    ST = cKDTree(K['scalp_P']); d, i = ST.query(PT, 12); g = np.exp(-(d / .006) ** 2) + 1e-9; soft = lambda v: (v[i] * g).sum(1) / g.sum(1)
    def put(v, blur=0): im = np.zeros((N, N), np.float32); im[ok] = v; return gaussian_filter(im, blur) if blur else im
    y0 = hy['head'][1]; low = smooth(PT[:, 1], y0 - .055, y0 - .02); from scipy.ndimage import grey_closing; scalp = gaussian_filter(grey_closing(put(smooth(soft(K['scalp']), .18, .62) * low, 2), 61) * ok, 11) / np.maximum(gaussian_filter(ok.astype(np.float32), 11), .15); beard = put(smooth(soft(K['beardm']), .18, .70) * (PT[:, 2] > hy['head'][2] - .02), 9)
    def brows(name):
        p = mh.proxy('eyebrows', name); v = mh.fit(p, B / SC) * SC; f, fu = np.concatenate([p['q'][:, [0, 1, 2]], p['q'][:, [0, 2, 3]]]), np.concatenate([p['quv'][:, [0, 1, 2]], p['quv'][:, [0, 2, 3]]]); t = BVHTree.FromPolygons(v.tolist(), f.tolist()); al = np.asarray(Image.open(p['tex']).convert('RGBA'), np.float32)[:, :, 3] / 255; im = np.zeros((N, N), np.float32); near = cKDTree(v).query(PT)[0] < .012; ys, xs = np.nonzero(ok)
        for y, x, pt in zip(ys[near], xs[near], PT[near]):
            loc, _, k, dist = t.find_nearest(Vector(pt))
            if dist > .006: continue
            a, b, c = v[f[k]]; v0, v1, v2 = b - a, c - a, np.array(loc) - a; d00, d01, d11, d20, d21 = v0 @ v0, v0 @ v1, v1 @ v1, v2 @ v0, v2 @ v1; de = d00 * d11 - d01 * d01 + 1e-20; s, r = (d11 * d20 - d01 * d21) / de, (d00 * d21 - d01 * d20) / de; u = p['uv'][fu[k]].T @ np.array([1 - s - r, s, r]); im[y, x] = al[int(np.clip((1 - u[1]) * al.shape[0], 0, al.shape[0] - 1)), int(np.clip(u[0] * al.shape[1], 0, al.shape[1] - 1))]
        from scipy.ndimage import maximum_filter; return np.clip(gaussian_filter(maximum_filter(im, 5), 1.5) * 1.05, 0, 1)
    b1, b2 = brows('eyebrow002'), brows('eyebrow010'); log('brows', b1.max().round(2), b2.max().round(2))
    save = lambda a, n, s: Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).resize((s, s), Image.LANCZOS).save(OUT / n, optimize=True)
    save(np.stack([scalp, beard, b1], -1), 'mask.png', 1024); save(np.stack([b2] * 3, -1), 'brow.png', 1024)
    # source texel for every new texel
    from scipy.ndimage import distance_transform_edt
    rid = raster(N, F, UV, np.repeat(isl[:, None, None], 3, 1).astype(np.float32)); near = rid[..., 0][tuple(distance_transform_edt(np.isnan(rid[..., 0]), return_distances=False, return_indices=True))].round().astype(int)
    yy, xx = np.mgrid[0:N, 0:N]; xx, yy = (xx + .5) / N, (yy + .5) / N; sx, sy = np.zeros((N, N)), np.zeros((N, N)); reg = np.full((N, N), -1)
    for i_, n in enumerate(('head', 'body', 'hand')):
        x0, y0_, k, tx, ty = ISL[n]; X, Y = (xx - tx) / k + x0, (yy - ty) / k + y0_; m = near == i_; sx[m], sy[m], reg[m] = X[m], Y[m], i_
    band = lambda a, b: (lambda x: x / x.std())(gaussian_filter(rng.normal(0, 1, (N, N)).astype(np.float32), a) - gaussian_filter(rng.normal(0, 1, (N, N)).astype(np.float32), b))
    pores, mott, big = band(1.0, 2.2), band(5, 14), band(22, 60)
    # height for the detail map: pores, forehead lines, lips
    H_ = np.zeros((N, N), np.float32); H_ += pores * .16; H_ += mott * .10; y3 = put(PT[:, 1]); z3 = put(PT[:, 2]); x3 = put(PT[:, 0]); src = np.asarray(Image.open(D / 'skins/young_caucasian_male/textures/young_lightskinned_male_diffuse.png').convert('RGB'), np.float32); samp = lambda im: np.stack([map_coordinates(im[..., k], [np.clip(sy, 0, 1) * im.shape[0] - .5, np.clip(sx, 0, 1) * im.shape[1] - .5], order=3, mode='nearest') for k in range(3)], -1)
    s0 = samp(src); red = (s0[..., 0] - s0[..., 1]) / (s0.sum(-1) + 1) ; lips = np.clip((red - np.median(red[ok]) - .075) / .05, 0, 1) * put((np.abs(PT[:, 0]) < .034) & (PT[:, 1] < y0 + .02) & (PT[:, 1] > y0 - .05) & (PT[:, 2] > .1)); lips = gaussian_filter(lips, 1.5); fore = put(smooth(PT[:, 1], y0 + .095, y0 + .112) * smooth(-PT[:, 1], -(y0 + .150), -(y0 + .132)) * smooth(PT[:, 2], .09, .12), 3)
    H_ += fore * .9 * np.cos((y3 + .0016 * np.sin(x3 * 90) + .0007 * big) * 6.283 / .0125) ** 9 * -1; H_ = H_ * (1 - lips) + lips * .55 * np.sin(x3 * 6.283 / .0021 + mott * .6); H_ = np.where(reg == 0, H_, pores * .10 + mott * .12)
    gy, gx = np.gradient(gaussian_filter(H_, .6)); det = np.stack([.5 - gx * .5, .5 + gy * .5, np.clip(AO, 0, 1)], -1); Image.fromarray((np.clip(det, 0, 1) * 255).astype(np.uint8)).save(OUT / 'skin_d.jpg', quality=84, subsampling=0); log('detail', 'lips', lips.mean().round(5), 'fore', fore.mean().round(4))
    eye = {k: D / f'proxies/eyes/Low-Poly/textures/{k}_eye.png' for k in ('brown', 'lightblue', 'brownlight')}
    bald = scalp > .02; face = ok & ~bald & (beard < .5) & (y3 > y0 - .02); hp = put(1.0 * np.ones(len(PT)))
    SK = {'light': 'young_caucasian_male/textures/young_lightskinned_male_diffuse.png', 'light2': 'middleage_caucasian_male/textures/middleage_lightskinned_male_diffuse.png', 'dark': 'young_african_male/textures/young_darkskinned_male_diffuse.png', 'dark2': 'middleage_african_male/textures/middleage_darkskinned_male_diffuse.png', 'asian': 'young_asian_male/textures/young_lightskinned_male_diffuse3.png'}
    fr = ok & (np.abs(x3) < .04) & (y3 > y0 + .084) & (y3 < y0 + .100) & (z3 > .11); up = gaussian_filter(put(np.maximum(smooth(PT[:, 1], y0 + .098, y0 + .108), smooth(-PT[:, 2], -.095, -.070) * smooth(PT[:, 1], y0 - .04, y0 - .01)) * (np.abs(PT[:, 0]) < .078 - .0 * PT[:, 1])), 3); wide = gaussian_filter(put(smooth(soft(K['scalp']), .02, .16) * smooth(PT[:, 1], y0 - .085, y0 - .05) * np.maximum(smooth(-PT[:, 2], -.115, -.085), smooth(PT[:, 1], y0 + .125, y0 + .150))), 5)
    for n, f in SK.items():
        a = samp(np.asarray(Image.open(D / 'skins' / f).convert('RGB'), np.float32)); base = np.median(a[fr], 0); lum = gaussian_filter(a.mean(-1), 2) / base.mean(); k = np.maximum(np.clip(wide, 0, 1), gaussian_filter(np.where(ok, up * smooth(-lum, -.93, -.78), 0), 7) * 1.25).clip(0, 1)[..., None]; a = a * (1 - k) + (base * .97) * k; L = a.mean(-1, keepdims=True); dark = n.startswith('dark')
        a = a * (1 + .022 * pores[..., None] + .008 * mott[..., None] + .008 * big[..., None]); a[..., 0] *= 1 + .012 * mott; 
        if not dark: fk = np.clip(band(1.6, 3) - 2.6, 0, 1.2)[..., None] * (.10 if n == 'light' else .16); a *= 1 - fk * np.array([.35, .6, .8])
        a = np.where((reg == 0)[..., None], a, a * (1 - .0)); im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
        for (ex, ey, es), c in zip(EYES, ('brown', 'lightblue', 'brownlight')): e = int(es * N); ey_ = np.asarray(Image.open(eye[c]).convert('RGB'), np.float32); iris = np.clip((ey_.max(-1) - ey_.min(-1)) / (ey_.max(-1) + 1) * 4 - .8, 0, 1)[..., None]; ey_ = ey_ * (1 - iris) + ey_ * ([.82, 1.25, 1.2] if c == 'brown' else [1, 1, 1]) * iris; im.paste(Image.fromarray(np.clip(ey_, 0, 255).astype(np.uint8)).resize((e, e), Image.LANCZOS), (int(ex * N), int(ey * N)))
        im.save(OUT / f'skin_{n}.jpg', quality=84); log(n, base.astype(int), (OUT / f'skin_{n}.jpg').stat().st_size // 1024, 'KB')
