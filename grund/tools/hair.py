"""Grows hairstyles from the scalp: every style is a set of thin textured cards (or braided tubes) combed over the head,
plus the strand atlas they use. usage: python hair.py <makehuman-data package dir> <cache.npz> <atlas.png>"""
from hbase import *
from PIL import ImageDraw
rng = np.random.default_rng(7); nz = lambda v: v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-9); UP = np.array([0, 1., 0])
C0 = np.array([0, hy['head'][1] + .085, hy['head'][2] - .015])            # middle of the skull
# ---- the head as a dense cloud of points with normals
hq = q[W[q].mean(1)[:, [BI['head'], BI['neck'], BI['chest']]].sum(1) > .3]; ht = np.concatenate([hq[:, [0, 1, 2]], hq[:, [0, 2, 3]]]); vn = np.zeros((NB, 3)); fn = np.cross(B[ht[:, 1]] - B[ht[:, 0]], B[ht[:, 2]] - B[ht[:, 0]])
for k in range(3): np.add.at(vn, ht[:, k], fn)
vn = nz(vn); ar = np.linalg.norm(fn, axis=1)
def scatter(n):
    i = rng.choice(len(ht), n, p=ar / ar.sum()); r = rng.random((n, 2)); s = r.sum(1) > 1; r[s] = 1 - r[s]; b = np.stack([1 - r.sum(1), r[:, 0], r[:, 1]], 1); return (B[ht[i]] * b[:, :, None]).sum(1), nz((vn[ht[i]] * b[:, :, None]).sum(1))
SP, SN = scatter(160000); STREE = cKDTree(SP)
def proxy_cloud(kind, name, n=120000):
    p = mh.proxy(kind, name); v = mh.fit(p, B / SC) * SC; al = np.asarray(Image.open(p['tex']).convert('RGBA'))[:, :, 3] / 255.; f = np.concatenate([p['q'][:, [0, 1, 2]], p['q'][:, [0, 2, 3]]]); u = np.concatenate([p['quv'][:, [0, 1, 2]], p['quv'][:, [0, 2, 3]]]); a = np.linalg.norm(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]), axis=1); i = rng.choice(len(f), n, p=a / a.sum()); r = rng.random((n, 2)); s = r.sum(1) > 1; r[s] = 1 - r[s]; b = np.stack([1 - r.sum(1), r[:, 0], r[:, 1]], 1); P = (v[f[i]] * b[:, :, None]).sum(1); t = (p['uv'][u[i]] * b[:, :, None]).sum(1)
    return P, al[((1 - t[:, 1]) * (al.shape[0] - 1)).astype(int) % al.shape[0], (t[:, 0] * (al.shape[1] - 1)).astype(int) % al.shape[1]]
def cover(P, clouds, rad):
    m = np.zeros(len(P))
    for c, a in clouds: d, i = cKDTree(c).query(P, 6); m = np.maximum(m, np.where(d < rad, a[i], 0).mean(1))
    return m
slick, short, full, mous = (proxy_cloud('hair', n) for n in ('short04', 'short01', 'Full_beard', 'Moustache'))
HS = SP + nz(UP - (SN @ np.array([0, 1., 0]))[:, None] * SN) * (.009 * smooth(SP[:, 2], C0[2] + .02, C0[2] + .06))[:, None]; sc_ = cover(HS, [slick], .013); mo_ = cover(SP, [mous], .012); SCALP = (sc_ > .35) & (SP[:, 1] > hy['head'][1] - .035); bd_ = cover(SP, [full, mous], .010); BEARD = (bd_ > .45) & (SP[:, 2] > C0[2]) & ~SCALP
print('scalp', SCALP.mean().round(3), 'top', SP[SCALP][:, 1].max().round(3), 'front', SP[SCALP][:, 2].max().round(3), 'low', SP[SCALP][:, 1].min().round(3), 'beard', BEARD.sum())
TOP, FRONT = SP[SCALP][:, 1].max(), SP[SCALP][:, 2].max(); EAR = hy['head'][1] + .055
def roots(mask, n):
    """evenly spread roots"""
    P = np.nonzero(mask)[0]; P = P[rng.permutation(len(P))][:24000]; r = math.sqrt(ar.sum() * mask.mean() / max(n, 1)) * .95
    for _ in range(12):
        t = cKDTree(SP[P]); keep = np.ones(len(P), bool)
        for i in range(len(P)):
            if keep[i]:
                for j in t.query_ball_point(SP[P[i]], r):
                    if j > i: keep[j] = False
        if keep.sum() >= n * .92: break
        r *= .9
    return P[keep][:int(n * 1.1)]
height = lambda P: smooth(P[:, 1], EAR + .012, EAR + .062)                    # 0 on the sides, 1 on top
tang = lambda d, n: nz(d - (d * n).sum(-1, keepdims=True) * n)
def grow(P, N, L, comb, K=4, lift=.4, follow=.6, grav=0., jit=.25, clear=.002, wave=0., hug=None):
    """P,N roots; comb(P,N) wished direction; returns (n,K+1,3) centre lines and surface normals"""
    n = len(P); L = np.broadcast_to(L, n)[:, None]; lift = np.broadcast_to(lift, n)[:, None]; J = rng.normal(0, 1, (n, 3)) * jit; d = nz(tang(comb(P, N) + J, N) + N * lift); X, M = [P - N * .003], [N]; ph = rng.random(n) * 6.28
    for k in range(K):
        x = X[-1] + d * L / K; _, i = STREE.query(x); s, sn = SP[i], SN[i]; h = ((x - s) * sn).sum(1); need = clear + .0025 * (k + 1) / K; x = x + sn * np.maximum(need - h, 0)[:, None]
        if hug is not None: x = x - sn * np.maximum(h - need - hug, 0)[:, None] * .85   # combed hair lies on the head
        X.append(x); nn = nz(sn * .6 + nz(x - C0) * .6); M.append(nn)
        w = tang(comb(x, nn) + J, nn); d = nz(d * (1 - follow * .5) + w * follow * .5 - UP * grav * .5 + (np.cross(nn, d) * np.sin(ph + k * 2.4)[:, None] * wave))
    return np.stack(X, 1), np.stack(M, 1)
def cards(X, M, w, tiles, twist=.5, tip=.7, wide=1.0, pick=None, ball=False):
    """flat strips along the centre lines -> pos, uv, idx, normal, tangent"""
    if pick is not None: X, M = X[pick], M[pick]; w = np.broadcast_to(w, len(pick) if np.ndim(w) == 0 else len(w)); w = w[pick] if len(w) != len(X) else w
    n, K = X.shape[0], X.shape[1] - 1; w = np.broadcast_to(w, n)[:, None] * wide; T = nz(np.gradient(X, axis=1)); S = nz(np.cross(T, M)); a = (rng.random((n, 1, 1)) - .5) * 2 * twist; S = nz(S * np.cos(a) + M * np.sin(a)); v = np.linspace(0, 1, K + 1)[None, :]; hw = w * (1 - (1 - tip) * v) * .5
    P = np.stack([X - S * hw[..., None], X + S * hw[..., None]], 2); nn = np.stack([nz(M - S * .20), nz(M + S * .20)], 2) if not ball else nz(nz(P - C0) + rng.normal(0, .22, (n, 1, 1, 3))); t = np.stack([T, T], 2) * rng.uniform(.62, 1, n)[:, None, None, None]; ti = np.asarray(tiles)[rng.integers(0, len(tiles), n)]; fl = rng.random(n) < .5
    u0, v0, tw, th = [np.array([TILE[x][k] for x in ti]) for k in range(4)]; ul = np.where(fl, u0 + tw - .004, u0 + .004)[:, None] * np.ones(K + 1); ur = np.where(fl, u0 + .004, u0 + tw - .004)[:, None] * np.ones(K + 1); vv = (v0 + th)[:, None] - v * (th - .004)[:, None] if np.ndim(th) else 0
    UV = np.stack([np.stack([ul, vv], -1), np.stack([ur, vv], -1)], 2); b = (np.arange(n) * (K + 1) * 2)[:, None, None] + (np.arange(K) * 2)[None, :, None]; I = np.concatenate([b + np.array([0, 1, 3]), b + np.array([0, 3, 2])], 2).reshape(-1, 3)
    return P.reshape(-1, 3), UV.reshape(-1, 2), I, nn.reshape(-1, 3), t.reshape(-1, 3)
def tube(line, nrm, r, sides, tile, rep=1.0):
    """swept tube along one polyline, r per point"""
    K = len(line) - 1; T = nz(np.gradient(line, axis=0)); S = nz(np.cross(T, nrm)); U = np.cross(S, T); a = np.linspace(0, 2 * np.pi, sides + 1); r = np.broadcast_to(r, K + 1); d = S[:, None] * np.cos(a)[None, :, None] + U[:, None] * np.sin(a)[None, :, None]; P = line[:, None] + d * r[:, None, None]; u0, v0, tw, th = TILE[tile]
    uv = np.stack([np.broadcast_to(u0 + .004 + (tw - .008) * a / (2 * np.pi), (K + 1, sides + 1)), np.broadcast_to((v0 + th - .004 - (th - .008) * np.linspace(0, 1, K + 1) * min(rep, 1))[:, None], (K + 1, sides + 1))], -1); b = (np.arange(K) * (sides + 1))[:, None] + np.arange(sides)[None]; b = b.reshape(-1); m = sides + 1; I = np.concatenate([np.stack([b, b + 1, b + m + 1], 1), np.stack([b, b + m + 1, b + m], 1)]); return P.reshape(-1, 3), uv.reshape(-1, 2), I, d.reshape(-1, 3), np.repeat(T, m, 0)
def join(L):
    o, out = 0, [[], [], [], [], []]
    for x in L:
        for k in range(5): out[k].append(x[k] + (o if k == 2 else 0))
        o += len(x[0])
    return [np.concatenate(x) for x in out]
# ---- strand atlas: 8 columns x 2 rows of clumps drawn hair by hair
S_ = 1024; tw_ = 1 / 8
TILE = {f's{i}': (i * tw_, .5, tw_, .5) for i in range(4)} | {f'w{i}': ((4 + i) * tw_, .5, tw_, .5) for i in range(2)} | {f'p{i}': ((6 + i) * tw_, .5, tw_, .5) for i in range(2)} | {f'c{i}': (i * tw_, 0, tw_, .5) for i in range(3)} | {'braid': (3 * tw_, 0, tw_, .5), 'dread': (4 * tw_, 0, tw_, .5), 'coil': (5 * tw_, .25, tw_ * 3, .25), 'lash': (5 * tw_, .125, tw_ * 3, .125)} | {f'q{i}': ((5 + i) * tw_, 0, tw_, .125) for i in range(3)}
def atlas(path):
    q_ = 3; W_ = S_ * q_; im = Image.new('LA', (W_, W_), (150, 0)); d = ImageDraw.Draw(im)
    def clump(tile, n, spread, tip, thin, curl=0., short=.25, base=0):
        u, v, w, h = TILE[tile]; x0, y0, ww, hh = u * W_, (1 - v - h) * W_, w * W_, h * W_; order = np.sort(rng.random(n)); locks = 5 if tile[0] in 'sp' else 0; LC = np.linspace(-.38, .38, 5) + rng.normal(0, .03, 5); LL = rng.permutation([.62, .8, .95, 1.1, 1.25]); LT = rng.permutation([.72, .84, .92, 1., 1.])
        for o in order:
            a = rng.normal(0, .5) * spread; a = np.clip(a, -.46, .46); b = a * tip + rng.normal(0, .05); L = 1 - rng.random() ** 2 * short; lk = 1.
            if locks: j_ = int(np.argmin(np.abs(LC - a))); k_ = .55; a = a * (1 - k_ * .5) + LC[j_] * k_ * .5; b = LC[j_] * (tip + .12) + (a - LC[j_]) * .45 + rng.normal(0, .02); lk = LL[j_]; L *= LT[j_]
            ph, fr = rng.random() * 6.28, rng.uniform(2.2, 3.6); t = np.linspace(0, L, 26); amp = curl * (.35 + .65 * np.minimum(t * 3, 1)); x = a + (b - a) * t ** 1.4 + amp * np.sin(ph + t * fr * 6.28) + (rng.normal(0, .02) * t * 6.28 ** .5); x = np.clip(x, -.485, .485); lum = (105 + 120 * o + rng.normal(0, 14)) * lk; px = x0 + (x + .5) * ww; py = y0 + t / 1.0 * hh * .985 + 2 * q_
            for k in range(len(t) - 1): f = t[k] / max(L, 1e-3); l = lum * (.62 + .38 * min(1, t[k] * 2.4)); wd = max(1, thin * q_ * (1 - .72 * f ** 2.2)); d.line([(px[k], py[k]), (px[k + 1], py[k + 1])], fill=(int(np.clip(l, 20, 255)), 255), width=int(round(wd)))
    for i in range(4): clump(f's{i}', 95, .62, .62, 3.4, short=.45)
    for i in range(2): clump(f'w{i}', 20, .70, .75, 2.2, short=.5)
    for i in range(2): clump(f'p{i}', 70, .66, .30, 3.6, short=.6)
    for i in range(3): clump(f'c{i}', 42, .55, .8, 3.6, curl=.15, short=.35)
    a = np.asarray(im).astype(np.float32).copy()
    def region(t): u, v, w, h = TILE[t]; return slice(int((1 - v - h) * W_), int((1 - v) * W_)), slice(int(u * W_), int((u + w) * W_))
    ys, xs = region('braid'); hh, ww = ys.stop - ys.start, xs.stop - xs.start; Y, X = np.mgrid[0:hh, 0:ww]; x, y = X / ww * 2, Y / hh * 26; k = np.abs((x % 1) - .5) * 2; ph = (y + k * .9 + np.floor(x) * .5) % 1; a[ys, xs, 0] = 60 + 165 * np.sin(ph * np.pi) ** .8 * (.75 + .25 * np.sin((x * 9 + y * 5) * 6.28)); a[ys, xs, 1] = 255
    ys, xs = region('dread'); hh, ww = ys.stop - ys.start, xs.stop - xs.start; nz_ = gaussian_filter(rng.normal(0, 1, (hh, ww)), (22, 3)); nz_ /= nz_.std(); n2 = gaussian_filter(rng.normal(0, 1, (hh, ww)), (4, 2)); n2 /= n2.std(); a[ys, xs, 0] = np.clip(92 + 30 * nz_ + 24 * n2, 18, 210); a[ys, xs, 1] = 255
    ys, xs = region('coil'); hh, ww = ys.stop - ys.start, xs.stop - xs.start; g = np.zeros((hh, ww), np.float32); co = Image.new('L', (ww, hh), 70); dc = ImageDraw.Draw(co)
    def coils(dr, w_, h_, n, inside=None, da=None):
        for i in range(n):   # tight little curls, bright ones on top
            x, y, r = rng.random() * w_, rng.random() * h_, rng.uniform(2.2, 4.6) * q_
            if inside is not None and rng.random() > inside(x / w_, y / h_): continue
            l = int(45 + 205 * (i / n) ** 1.3 * rng.uniform(.65, 1)); s0 = rng.random() * 360; e0 = s0 + rng.uniform(170, 330); bx = [x - r, y - r * .8, x + r, y + r * .8]; dr.arc(bx, s0, e0, fill=l, width=int(1.3 * q_))
            if da is not None: da.arc(bx, s0, e0, fill=255, width=int(1.7 * q_))
    coils(dc, ww, hh, 9000)
    for k_ in range(3):
        yy, xx = region(f'q{k_}'); w_, h_ = xx.stop - xx.start, yy.stop - yy.start; ca, cb = Image.new('L', (w_, h_), 60), Image.new('L', (w_, h_), 0); lob = [(rng.uniform(.3, .7), rng.uniform(.3, .7), rng.uniform(.16, .30)) for _ in range(5)]
        coils(ImageDraw.Draw(ca), w_, h_, 1500, lambda x, y: max(float(np.clip((r - math.hypot(x - cx, y - cy)) / .08 + .5, 0, 1)) for cx, cy, r in lob), ImageDraw.Draw(cb)); a[yy, xx, 0] = np.asarray(ca); a[yy, xx, 1] = np.asarray(cb)
    a[ys, xs, 0] = np.asarray(co); a[ys, xs, 1] = 255
    lp = mh.proxy('eyelashes', 'eyelashes02'); l = Image.open(lp['tex']).convert('RGBA'); ys, xs = region('lash'); la = np.asarray(l.resize((xs.stop - xs.start, ys.stop - ys.start), Image.LANCZOS), np.float32)[:, :, 3]; a[ys, xs, 0] = 40; a[ys, xs, 1] = np.clip(la * 1.6, 0, 255)
    # colour bleeds under the gaps so that small mip levels stay hair-coloured
    m = a[:, :, 1] > 128; f = np.where(m, a[:, :, 0], 0); wsum = gaussian_filter(m.astype(np.float32), 9 * q_) + 1e-3; f = np.where(m, a[:, :, 0], gaussian_filter(f, 9 * q_) / wsum); out = np.stack([f, f, f, a[:, :, 1]], -1); im = Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), 'RGBA')
    im.resize((S_, S_), Image.BOX).save(path, optimize=True)
QU = ['q0', 'q1', 'q2']; ST, WV, PT_, CU = ['s0', 's1', 's2', 's3'], ['w0', 'w1'], ['p0', 'p1'], ['c0', 'c1', 'c2']
sidecomb = lambda P: np.stack([np.zeros(len(P)), np.full(len(P), -1.), np.full(len(P), -.25)], 1)
def blend(P, N, topdir, sidedir=None): h = height(P)[:, None]; return topdir * h + (sidecomb(P) if sidedir is None else sidedir) * (1 - h)
x_ = lambda P: P[:, 0:1]; ones = lambda P, *v: np.broadcast_to(np.array(v, float), (len(P), 3))
crown = np.array([.012, TOP - .012, C0[2] - .055])
HP = height(SP); STY = {}
def style(name, sets):
    """sets: list of (X, M, width, tiles, opts); lod 1 keeps every third strip, wider"""
    a = join([cards(X, M, w, t, **o) for X, M, w, t, o in sets]); b = join([cards(X, M, w, t, **{**o, 'wide': 1.75, 'pick': np.arange(0, len(X), 3)}) for X, M, w, t, o in sets]); STY[name] = (a, b); print(f'{name:8s} {len(a[2]):5d} tris, far {len(b[2]):4d}', flush=True)
def sides(n, L, w=.015, low=.0): i = roots(SCALP & (HP < .9) & (HP >= low) & ~((SP[:, 2] > C0[2] + .045) & (np.abs(SP[:, 0]) < .058)), n); X, M = grow(SP[i], SN[i], L * (.75 + .5 * rng.random(len(i))), lambda P, N: sidecomb(P), K=2, lift=.10, follow=.9, jit=.16, clear=.0012, hug=.0015); return X, M, w, PT_, dict(twist=.25)
def tops(n): return roots(SCALP & (HP > .25), n)
def build():
    # short crop: textured, pushed forward from the crown
    def fw(P, N): r = P - crown; r[:, 1] *= .2; return blend(P, N, nz(r) * .8 + ones(P, 0, 0, .75))
    i = tops(700); h = height(SP[i]); X, M = grow(SP[i], SN[i], .018 + .020 * h * rng.uniform(.7, 1.25, len(i)), fw, K=3, lift=.55, follow=.55, jit=.42); style('crop', [sides(170, .015, .012, .22), (X, M, .012, ST + PT_, dict(twist=.7))])
    # quiff: front lifts and folds back
    def qf(P, N): f = smooth(P[:, 2], C0[2] - .01, FRONT - .02)[:, None]; return blend(P, N, ones(P, .12, .1, -1) * (1 - f) + ones(P, .14, 1.1, -.55) * f)
    i = tops(430); f = smooth(SP[i][:, 2], C0[2] - .02, FRONT - .015); X, M = grow(SP[i], SN[i], (.017 + .021 * f) * rng.uniform(.8, 1.2, len(i)), qf, K=4, lift=.35 + .7 * f, follow=.6, jit=.24); style('quiff', [sides(170, .015, .012, .22), (X, M, .0115, ST, dict(twist=.55))])
    # side parting
    x0 = .034
    def sp_(P, N): s = np.where(P[:, 0:1] > x0, 1., -1.); return blend(P, N, np.concatenate([s, np.full((len(P), 1), .05), np.full((len(P), 1), -.42)], 1), ones(P, 0, -1, -.55))
    i = np.concatenate([tops(420), roots(SCALP & (HP > .25) & (np.abs(SP[:, 0] - x0) < .010), 46)]); X, M = grow(SP[i], SN[i], .052 * rng.uniform(.75, 1.15, len(i)), sp_, K=4, lift=.30, follow=.85, jit=.12, hug=.010); style('part', [sides(460, .026, .013), (X, M, .0135, ST, dict(twist=.35)), (X[::9] + M[::9] * .002, M[::9], .014, WV, dict(twist=.8))])
    # slicked back
    bk = lambda P, N: blend(P, N, ones(P, 0, .02, -1) + np.concatenate([x_(P) * 2, 0 * x_(P), 0 * x_(P)], 1), ones(P, 0, -.45, -1)); i = roots(SCALP, 420); X, M = grow(SP[i], SN[i], .070 * rng.uniform(.8, 1.1, len(i)), bk, K=4, lift=.16, follow=.95, jit=.07, hug=.005); style('slick', [(X, M, .015, ST, dict(twist=.22))])
    # curtains: middle parting, over the ears
    def cu(P, N): s = np.where(P[:, 0:1] > 0, 1., -1.); return blend(P, N, np.concatenate([s, np.full((len(P), 1), -.1), np.full((len(P), 1), .12)], 1), ones(P, 0, -1, -.12))
    i = np.concatenate([roots(SCALP, 400), roots(SCALP & (HP > .25) & (np.abs(SP[:, 0]) < .010), 46)]); h = height(SP[i]); X, M = grow(SP[i], SN[i], (.045 + .050 * h) * rng.uniform(.8, 1.15, len(i)), cu, K=5, lift=.34, follow=.6, grav=.5, jit=.16, clear=.004, wave=.10, hug=.016); style('curtain', [(X, M, .016, ST, dict(twist=.5)), (X[::8] + M[::8] * .003, M[::8], .015, WV, dict(twist=1.))])
    # curly top with faded sides, and a fuller mop
    rd = lambda P, N: blend(P, N, ones(P, 0, .2, .1), ones(P, 0, -.6, 0)); i = tops(520); h = height(SP[i]); X, M = grow(SP[i], SN[i], .020 + .010 * h * rng.uniform(.7, 1.3, len(i)), rd, K=3, lift=.9, follow=.2, jit=1.1); style('curls', [(X, M, .030, QU, dict(twist=1.0, tip=1., ball=True))])
    i = roots(SCALP, 460); h = height(SP[i]); X, M = grow(SP[i], SN[i], (.026 + .026 * h) * rng.uniform(.7, 1.25, len(i)), rd, K=4, lift=.8, follow=.3, grav=.22, jit=1.0, clear=.004); style('mop', [(X, M, .036, QU, dict(twist=1.0, tip=1., ball=True))])
    # afro: a soft ball with fuzz at the edge
    hv = np.unique(hq[(cover(B[hq].mean(1), [slick], .016) > .3) & (B[hq].mean(1)[:, 1] > hy['head'][1] - .02)]); f = hq[np.isin(hq, hv).all(1)]; sv, sf, ids = sub(B, f); r = nz(sv - C0); e = smooth(cover(sv, [slick], .012), .25, .8); nn = nz(r * .7 + vn[ids] * .3); bump = gaussian_filter(rng.normal(0, 1, (40, 80)), 1.2, mode='wrap'); bump /= bump.std(); th, ph = ((np.arctan2(r[:, 0], r[:, 2]) / 6.283 + .5) * 79).astype(int), ((r[:, 1] * .5 + .5) * 39).astype(int)
    for nm, H_ in (('afro', .032), ('afrolow', .015)):
        P = sv + nn * (H_ * (.12 + .88 * e) * (1 + .10 * bump[ph, th]))[:, None]; u0, v0, tw, th_ = TILE['coil']; nq = len(sf); px = 17 / S_; o_ = np.stack([u0 + .004 + rng.random(nq) * (tw - px - .008), v0 + .004 + rng.random(nq) * (th_ - px - .008)], 1); uv = (o_[:, None] + np.array([[0, 0], [1, 0], [1, 1], [0, 1]]) * px).reshape(-1, 2); q4 = np.arange(nq)[:, None] * 4; I = np.concatenate([q4 + np.array([0, 1, 2]), q4 + np.array([0, 2, 3])]); fv = sf.reshape(-1); shell = (P[fv], uv, I, nz(nn[fv] + rng.normal(0, .20, (len(fv), 3))), nn[fv] * .8); i = roots(SCALP, 1000); X, M = grow(SP[i], SN[i], H_ * rng.uniform(1.02, 1.25, len(i)) + .003, lambda P, N: N * 0 + ones(P, 0, .1, 0), K=2, lift=3., follow=0, jit=.5); fz = cards(X[:, 1:] * 1., M[:, 1:], .027, QU, ball=True, twist=1.5, tip=1.2)
        lo = cards(X[:, 1:], M[:, 1:], .032, QU, ball=True, twist=1.5, tip=1.2, wide=1.6, pick=np.arange(0, len(X), 4)); STY[nm] = (join([shell, fz]), join([shell, lo])); print(nm, len(STY[nm][0][2]), len(STY[nm][1][2]))
    # long hair, bun
    i = np.concatenate([roots(SCALP, 420), roots(SCALP & (HP > .25) & (np.abs(SP[:, 0] - .008) < .010), 46)]); h = height(SP[i]); X, M = grow(SP[i], SN[i], (.20 + .09 * h) * rng.uniform(.85, 1.1, len(i)), lambda P, N: blend(P, N, np.concatenate([np.where(P[:, 0:1] > .008, 1., -1.), np.full((len(P), 1), -.1), np.full((len(P), 1), -.55)], 1), ones(P, 0, -1, -.5)), K=8, lift=.22, follow=.7, grav=.9, jit=.10, clear=.004, wave=.05, hug=.018); style('long', [(X, M, .019, ST, dict(twist=.4)), (X[::7] + M[::7] * .003, M[::7], .016, WV, dict(twist=.8))])
    kn = np.array([0, TOP - .042, C0[2] - .10]); j_ = STREE.query(kn)[1]; kn = SP[j_] * [0, 1, 1] + SN[j_] * .012; i = roots(SCALP, 420); tk = lambda P, N: kn - P; D_ = np.linalg.norm(SP[i] - kn, axis=1); X, M = grow(SP[i], SN[i], np.maximum(D_ * 1.12 - .012, .02), tk, K=6, lift=.06, follow=1.5, jit=.03, clear=.002, hug=.003); a = nz(rng.normal(0, 1, (110, 3))); b = nz(np.cross(a, rng.normal(0, 1, (110, 3)))); t = np.linspace(-1.1, 1.1, 5); R_ = .031 * rng.uniform(.88, 1.05, 110)
    BX = kn + SN[j_] * .012 + (a[:, None] * np.cos(t)[None, :, None] + b[:, None] * np.sin(t)[None, :, None]) * R_[:, None, None]; BM = nz(BX - (kn + SN[j_] * .012)); style('bun', [(X, M, .015, ST, dict(twist=.2)), (BX, BM, .020, ST, dict(twist=.3))])
    # cornrows and twists
    rows = []; rowsl = []
    for a in np.linspace(-1.18, 1.18, 11):
        L_ = []; pr = None
        for t in np.linspace(.0, 1, 44):  # great circles front to back
            e = .55 + t * 3.1; dr = np.array([math.sin(a), math.cos(a) * math.sin(e), math.cos(a) * math.cos(e)]); d2 = np.linalg.norm(np.cross(SP[SCALP] - C0, dr), axis=1) + 9 * (((SP[SCALP] - C0) @ dr) < 0); j = np.argmin(d2)
            if d2[j] < .006: L_.append(np.nonzero(SCALP)[0][j])
        if len(L_) < 8: continue
        p, n_ = SP[L_], SN[L_]
        for _ in range(3): p[1:-1] = p[1:-1] * .5 + (p[:-2] + p[2:]) * .25; n_ = nz(n_)
        e = p[-1]; tail = np.array([e + np.array([0, -.016 * k, -.004 - .002 * k]) for k in range(1, 5)]); p = np.concatenate([p + n_ * .003, tail + n_[-1] * .006]); n_ = np.concatenate([n_, np.tile(nz(n_[-1] + np.array([0, .2, -.6])), (4, 1))]); s = np.linspace(0, 1, len(p)); m = np.linspace(0, 1, 16); p = np.stack([np.interp(m, s, p[:, k]) for k in range(3)], 1); n_ = nz(np.stack([np.interp(m, s, n_[:, k]) for k in range(3)], 1)); rr = .0085 * np.minimum(1, m * 8 + .3) * np.where(m > .85, .75, 1); rows.append(tube(p, n_, rr, 6, 'braid')); rowsl.append(tube(p[::3], n_[::3], rr[::3] * 1.1, 3, 'braid'))
    STY['rows'] = (join(rows), join(rowsl)); print('rows', len(rows), len(STY['rows'][0][2]), len(STY['rows'][1][2]))
    i = roots(SCALP & (HP > .1), 84); X, M = grow(SP[i], SN[i], .072 * rng.uniform(.75, 1.2, len(i)), lambda P, N: blend(P, N, nz(np.stack([P[:, 0] * 1.0, 0 * P[:, 0], P[:, 2] - C0[2] + .02], 1)), ones(P, 0, -1, 0)), K=5, lift=1.0, follow=.35, grav=.75, jit=.35, clear=.006); tp = np.linspace(0, 1, 6); rr = .0062 * (1 - .45 * tp); STY['twists'] = (join([tube(X[k], M[k], rr, 5, 'dread') for k in range(len(X))]), join([tube(X[k][::2], M[k][::2], rr[::2] * 1.35, 3, 'dread') for k in range(0, len(X), 2)])); print('twists', len(STY['twists'][0][2]), len(STY['twists'][1][2]))
    lp = mh.proxy('eyelashes', 'eyelashes02'); v = mh.fit(lp, B / SC) * SC; u0, v0, tw, th = TILE['lash']; F = np.concatenate([lp['q'][:, [0, 1, 2]], lp['q'][:, [0, 2, 3]]]); FU = np.concatenate([lp['quv'][:, [0, 1, 2]], lp['quv'][:, [0, 2, 3]]]); uv = lp['uv'] * [tw, th] + [u0, v0]; key, inv = np.unique(np.stack([F.ravel(), FU.ravel()], 1), axis=0, return_inverse=True); P = v[key[:, 0]]; n_ = np.tile([0, .3, .95], (len(P), 1)); x = (P, uv[key[:, 1]], inv.reshape(-1, 3), n_, np.tile([0., 0, 1], (len(P), 1))); STY['lash'] = (x, x); print('lash', len(x[2]))
    np.savez(sys.argv[2], **{f'{n}|{l}|{k}': STY[n][l][j] for n in STY for l in (0, 1) for j, k in enumerate(('pos', 'uv', 'idx', 'nor', 'tan'))}, scalp_P=SP, scalp=sc_, beardm=bd_)
from multiprocessing import Process
pa = Process(target=atlas, args=(sys.argv[3],)); pa.start(); build(); pa.join()
