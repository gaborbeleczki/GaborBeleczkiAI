"""Turns photo scanned materials (all CC0, see CREDITS.md) into the compact set the game loads.

  python build_mats.py <folder with the unpacked packages> <public dir> <mat list ts> [names...]

Per material two pictures: <name>.webp = colour divided by its mean (so a wall can take any paint), <name>_d.webp = four grey
quarters: relief x, relief y, roughness, height. Also half size versions for phones in mat/s. Cobbles and roof tiles are built
here from shapes plus the surface of scanned rock and plaster."""
import sys, os, numpy as np
from PIL import Image
SRC, PUB, TS = sys.argv[1:4]; ONLY = set(sys.argv[4:]); N = 1024
PH, AC, PM = SRC + '/x3/package/Textures/PolyHaven/', SRC + '/x3/package/Textures/ambientCG/', SRC + '/x4/package/asset/'
lin = lambda a: np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4); srgb = lambda a: np.where(a <= .0031308, a * 12.92, 1.055 * np.maximum(a, 0) ** (1 / 2.4) - .055)
def im(p, m='RGB', n=N): return np.asarray(Image.open(p).convert(m).resize((n, n), Image.LANCZOS), np.float32) / 255
def chan(p, c, n=N): i = Image.open(p); i = i if i.mode in ('RGB', 'RGBA') else i.convert('RGBA'); return np.asarray(i.getchannel(c).resize((n, n), Image.LANCZOS), np.float32) / 255
fr = lambda n: np.meshgrid(np.fft.fftfreq(n) * n, np.fft.rfftfreq(n) * n, indexing='ij')
def slopes(nm):
    """picture of a normal map -> height slopes per pixel, x to the right, y downwards; finds out by itself which way green points"""
    v = nm * 2 - 1; z = np.maximum(v[..., 2], .15); gx, gy = -v[..., 0] / z, v[..., 1] / z; ky, kx = fr(len(nm)); A, B = np.fft.rfft2(gx), np.fft.rfft2(gy); w = 1 / (1 + (kx ** 2 + ky ** 2) / 60 ** 2); r = [np.sum(np.abs((A * ky - s * B * kx) * w) ** 2) for s in (1, -1)]
    if r[1] < r[0]: gy = -gy
    return gx, gy, min(r) / max(r)
def integrate(gx, gy):
    n = len(gx); ky, kx = fr(n); d = (kx ** 2 + ky ** 2); d[0, 0] = 1; h = np.fft.irfft2((np.fft.rfft2(gx) * kx + np.fft.rfft2(gy) * ky) / (1j * d) * n / (2 * np.pi), (n, n)); return h
def blur(a, s):
    n = a.shape[0]; ky, kx = fr(n); g = np.exp(-2 * (np.pi * s / n) ** 2 * (kx ** 2 + ky ** 2)); f = lambda q: np.fft.irfft2(np.fft.rfft2(q) * g, (n, n)); return f(a) if a.ndim == 2 else np.stack([f(a[..., i]) for i in range(a.shape[2])], -1)
def norm01(h, lo=1, hi=99): a, b = np.percentile(h, [lo, hi]); return np.clip((h - a) / max(b - a, 1e-6), 0, 1)
def noise(n, f, seed, octs=5, g=.55):
    """tiling noise, mean 0, spread about 1"""
    r = np.random.default_rng(seed); ky, kx = fr(n); k = np.sqrt(kx ** 2 + ky ** 2); out = np.zeros((n, n)); a = 1
    for o in range(octs): c = f * 2 ** o; s = np.fft.irfft2(np.fft.rfft2(r.standard_normal((n, n))) * np.exp(-((k - c) / (c * .45)) ** 2), (n, n)); out += a * s / s.std(); a *= g
    return out / out.std()
def flat(c, s, k=1.):
    """takes slow brightness drift out of a photo, so it repeats without a pattern"""
    m = c.reshape(-1, 3).mean(0); return c * (m / np.maximum(blur(c, s), m * .2)) ** k

L = {}
def save(name, c, gx, gy, ro, h, tile, cut=.35, q=80, qd=74):
    """c linear colour, slopes in height pixels per pixel, tile = edge length in metres"""
    m = c.reshape(-1, 3).mean(0); C = np.clip(srgb(np.clip(c / m * cut, 0, 1)) * 255 + .5, 0, 255).astype(np.uint8); l = np.sqrt(gx ** 2 + gy ** 2 + 1); D = np.zeros((2 * N, 2 * N), np.float32); D[:N, :N] = -gx / l * .5 + .5; D[:N, N:] = gy / l * .5 + .5; D[N:, :N] = ro; D[N:, N:] = h
    for d, s in (('', 1), ('s/', 2)):
        os.makedirs(f'{PUB}/mat/{d}', exist_ok=True); ci = Image.fromarray(C); di = Image.fromarray(np.clip(D * 255 + .5, 0, 255).astype(np.uint8))
        if s == 2:
            ci = ci.resize((N // 2, N // 2), Image.BOX); di = Image.new('L', (N, N)); full = np.clip(D * 255 + .5, 0, 255).astype(np.uint8)
            for i in range(2):
                for j in range(2): di.paste(Image.fromarray(full[i * N:(i + 1) * N, j * N:(j + 1) * N]).resize((N // 2, N // 2), Image.BOX), (j * N // 2, i * N // 2))
        ci.save(f'{PUB}/mat/{d}{name}.webp', quality=q, method=6); di.convert('RGB').save(f'{PUB}/mat/{d}{name}_d.webp', quality=qd, method=6)
    L[name] = (tile, [float(x) for x in m], float(ro.mean())); print(f"{name:9s} mean {np.round(m, 3)} rough {ro.mean():.2f} slope {np.sqrt((gx**2+gy**2).mean()):.2f}  {os.path.getsize(f'{PUB}/mat/{name}.webp')//1024}+{os.path.getsize(f'{PUB}/mat/{name}_d.webp')//1024} KB, small {os.path.getsize(f'{PUB}/mat/s/{name}.webp')//1024}+{os.path.getsize(f'{PUB}/mat/s/{name}_d.webp')//1024} KB", flush=True)
def scan(name, col, nor, tile, rough=None, ao=None, height=None, even=0, evk=1., bump=1., ro=None, aok=.7, mul=None, **k):
    c = lin(im(col)); gx, gy, res = slopes(im(nor)); h = height if height is not None else integrate(gx, gy)
    if ao is not None: c = c * (ao[..., None] if ao.ndim == 2 else ao) ** aok
    if even: c = flat(c, even, evk)
    r = rough if rough is not None else np.full((N, N), .85)
    if ro: r = np.clip(r * ro[1] + ro[0], .05, 1)
    save(name, c if mul is None else c * mul, gx * bump, gy * bump, r, norm01(h), tile, **k)
ph = lambda n: (PH + f'{n}/{n}_diff_1k.jpg', PH + f'{n}/{n}_nor_gl_1k.jpg'); ac = lambda n: (AC + f'{n}/{n}_1K-JPG_Color.jpg', AC + f'{n}/{n}_1K-JPG_NormalGL.jpg'); pm = lambda n: (PM + f'{n}_2k_jpg/{n}_diff_2k.jpg', PM + f'{n}_2k_jpg/{n}_nor_2k.jpg')
sm = lambda p: 1 - chan(p, 'A')
def mask(n): p = PH + f'{n}/{n}_mask_1k.png'; return dict(rough=1 - chan(p, 'A'), ao=chan(p, 'G'), height=chan(p, 'B'))
def pha(n): return dict(rough=sm(PH + f'{n}/{n}_MetallicSmoothness.png'), ao=im(PH + f'{n}/{n}_ao_1k.jpg', 'L'))
def aca(n, ao=True): return dict(rough=sm(AC + f'{n}/{n}_MetallicSmoothness.png'), **(dict(ao=im(AC + f'{n}/{n}_1K-JPG_AmbientOcclusion.jpg', 'L')) if ao else {}))
def pma(n): return dict(rough=im(PM + f'{n}_2k_jpg/{n}_rough_2k.jpg', 'L'), ao=im(next(q for q in (PM + f'{n}_2k_jpg/{n}_{x}_2k.jpg' for x in ('ao', 'AO')) if os.path.exists(q)), 'L'))

def stones(rows, wide, seed, wob=.012, p=5., gap=.055, n=2 * N):
    """rows of set stones on a tiling square: returns id, place inside the stone (-1..1), closeness to the edge"""
    r = np.random.default_rng(seed); y, x = np.mgrid[0:n, 0:n] / n; w1, w2 = noise(n, 3, seed + 1, 3), noise(n, 3, seed + 2, 3); y2 = (y + wob * w1) % 1 * rows; j = np.floor(y2).astype(int) % rows; v = (y2 % 1) * 2 - 1; idx = np.zeros((n, n), int); u = np.zeros((n, n)); c0 = 0
    for q in range(rows):
        k = max(3, int(round(rows * wide * (1 + .1 * r.standard_normal())))); e = np.cumsum(np.clip(1 + .17 * r.standard_normal(k), .62, 1.5)); e = e / e[-1]; off = r.random(); m = j == q; xx = (x[m] + wob * .6 * w2[m] + off) % 1; i = np.searchsorted(e, xx, side='right').clip(0, k - 1); lo = np.where(i > 0, e[i - 1], 0); u[m] = (xx - lo) / (e[i] - lo) * 2 - 1; idx[m] = c0 + i; c0 += k
    return idx, u, v, c0
def down(a): return a.reshape((N, 2, N, 2) + a.shape[2:]).mean((1, 3))
def slope_of(h, px):
    """h in metres, px metres per pixel"""
    return (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * px), (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / (2 * px)
def big(p, m='RGB'): return im(p, m, 2 * N)
def cobble():
    n = 2 * N; T = 2.4; idx, u, v, k = stones(20, 1.0, 5, wob=.004); r = np.random.default_rng(9); q = noise(n, 26, 3, 4); a = np.abs(u) ** 5 + np.abs(v) ** 5; d = a ** .2 + .035 * q; rock = lin(big(PM + 'rock_05_2k_jpg/rock_05_diff_2k.jpg')); rock = rock / rock.mean((0, 1)); rg = rock.mean(-1); gx, gy, _ = slopes(big(PM + 'rock_05_2k_jpg/rock_05_nor_2k.jpg')); rh = integrate(gx, gy); rh -= blur(rh, 30)
    top = 1 - np.clip((d - .60) / .36, 0, 1) ** 2.2; tilt = (r.standard_normal(k)[idx] * u + r.standard_normal(k)[idx] * v) * .0016 + r.standard_normal(k)[idx] * .0016; h = np.where(d < .97, top * .016 + tilt * top, 0) + rh / max(rh.std(), 1e-6) * .00055 + noise(n, 90, 4, 3) * .0003 * (d > .9); m = np.clip((.955 - d) / .05, 0, 1)
    pal = np.array([[.150, .152, .158], [.118, .120, .128], [.185, .176, .165], [.135, .128, .120], [.170, .172, .176]]); base = pal[r.integers(0, len(pal), k)] * (1 + .16 * r.standard_normal((k, 1))); soil = np.array([.060, .050, .038]) * (1 + .35 * noise(n, 60, 6, 3))[..., None].clip(.3, 2); moss = np.clip(noise(n, 5, 8, 4) - .9, 0, 1)[..., None]; soil = soil * (1 - moss) + np.array([.045, .062, .018]) * moss
    c = base[idx] * (1 + .8 * (rock - 1)) * (.62 + .38 * top[..., None]); c = c * m[..., None] + soil * (1 - m[..., None]); gx, gy = slope_of(blur(h, .8), T / n); ro = (.62 + .22 * (1 - top) + .10 * (rg - 1)) * m + .97 * (1 - m); save('cobble', down(c), down(gx) * .9, down(gy) * .9, np.clip(down(ro), .2, 1), norm01(down(h), .5, 99.8), T)
def clay(kind):
    """roof coverings, seen square on: rows run across, upper row lies on the lower one"""
    n = 2 * N; r = np.random.default_rng({'tile': 1, 'barrel': 2, 'slate': 3}[kind]); y, x = np.mgrid[0:n, 0:n] / n; pl = lin(big(AC + 'PaintedPlaster004/PaintedPlaster004_1K-JPG_Color.jpg')).mean(-1); pl = pl / pl.mean(); gr = noise(n, 5, 11, 5); fine = noise(n, 70, 12, 4); T, rows, cols = {'tile': (2.4, 16, 14), 'barrel': (2.6, 8, 12), 'slate': (2.4, 12, 8)}[kind]; yy = y * rows; j = np.floor(yy).astype(int); f = yy % 1  # f = 0 upper edge (covered), 1 lower free edge
    if kind == 'barrel':
        xx = x * cols; i = np.floor(xx).astype(int); t = (xx % 1) * 2 - 1; idx = (j * cols + i); k = rows * cols; dx = r.standard_normal(k)[idx] * .035; t = np.clip(t + dx, -1.2, 1.2); R = .62; cover = np.abs(t) < R; hc = np.sqrt(np.maximum(1 - (t / R) ** 2, 0)); tt = (1 - np.abs(t)) / (1 - R * .8); hp = -.45 * np.sqrt(np.maximum(1 - np.clip(tt, 0, 1) ** 2 * 0 - (1 - np.clip(tt, 0, 1)) ** 2, 0)); h = np.where(cover, hc * .075, hp * .06) + f * .022 + r.standard_normal(k)[idx] * .002; edge = np.clip(1 - np.abs(t) / R, 0, 1) ** .5; sh = np.where(cover, .55 + .45 * edge, .42 + .12 * tt); lip = np.clip((f - .955) / .045, 0, 1)
        pal = np.array([[.40, .165, .085], [.46, .215, .115], [.33, .135, .075], [.52, .29, .175], [.38, .20, .125]])
    else:
        o = (j % 2) * .5; xx = (x * cols + o) % cols; i = np.floor(xx).astype(int); u = (xx % 1) * 2 - 1; idx = j * cols + i; k = rows * cols; cut = r.standard_normal(k)[idx] * (.012 if kind == 'tile' else .03)
        rnd = (1 - np.sqrt(np.maximum(1 - (np.abs(u) * .96) ** 2, 0))) * .34 if kind == 'tile' else 0 * u; low = f > 1 - rnd - .02 + cut; jj = (j + 1) % rows; o2 = (jj % 2) * .5; x2 = (x * cols + o2) % cols; i2 = np.floor(x2).astype(int); u2 = (x2 % 1) * 2 - 1; idx = np.where(low, jj * cols + i2, idx); uu = np.where(low, u2, u); F = np.where(low, 0, f); h = F * (.014 if kind == 'tile' else .008) + r.standard_normal(k)[idx] * .0012 + (r.standard_normal(k)[idx] * uu) * .0010; side = np.clip((1 - np.abs(uu)) / .045, 0, 1); h -= (1 - side) * .007; near = np.where(low, np.clip(1 - (f - (1 - rnd - .02 + cut)) * rows * 0 - 0, 0, 1), 0); sh = (.55 + .45 * side) * np.where(low, .55, 1); lip = np.zeros_like(f)
        pal = np.array([[.36, .125, .070], [.42, .165, .090], [.30, .105, .062], [.45, .21, .13], [.26, .11, .075]]) if kind == 'tile' else np.array([[.105, .112, .125], [.082, .088, .100], [.130, .134, .142], [.112, .108, .108], [.092, .102, .112]])
    c = pal[r.integers(0, len(pal), k)][idx] * (1 + .13 * r.standard_normal(k)[idx])[..., None] * (.55 + .45 * pl[..., None]) * (1 + .05 * fine)[..., None] * sh[..., None]; li = np.clip(gr * .6 + noise(n, 22, 14, 4) * .5 - 1.15, 0, 1)[..., None] * .55; c = c * (1 - li) + np.array([.20, .20, .165]) * li; so = np.clip(noise(n, 3, 15, 4) * .5, 0, 1)[..., None] * .35; c *= 1 - so * (.6 if kind != 'slate' else .3); h = h + blur(fine, .8) * .0005; gx, gy = slope_of(blur(h, 1.1), T / n)
    lim = 2.2; gx, gy = np.clip(gx, -lim, lim), np.clip(gy, -lim, lim); ro = (.80 if kind != 'slate' else .55) + .1 * li[..., 0] + .04 * fine; save(kind, down(c), down(gx), down(gy), np.clip(down(ro), .3, 1), norm01(down(h), .5, 99.8), T)
def brick(name, src, tile, ao):
    """height of the bricks is rebuilt as stone = 1, joint = 0, so the game can paint the stones and leave the mortar"""
    c0, n0 = ac(src); c = lin(im(c0)); gx, gy, _ = slopes(im(n0)); h = integrate(gx, gy); h = h - blur(h, 60); s = np.sqrt((gx ** 2 + gy ** 2)); H = norm01(h, 6, 94); m = np.clip((blur(H, 1.2) - .38) / .22, 0, 1); A = aca(src, ao); a = A.get('ao'); c = c * (a[..., None] ** .6 if a is not None else 1); i = np.where(m > .6, np.arange(N * N).reshape(N, N) + 1, 0)
    for _ in range(420): i = np.maximum.reduce([i, np.roll(i, 1, 0), np.roll(i, -1, 0), np.roll(i, 1, 1), np.roll(i, -1, 1)]) * (m > .6)
    u, i = np.unique(i, return_inverse=True); i = i.reshape(N, N); r = np.random.default_rng(4); v = np.clip(1 + .17 * r.standard_normal(len(u)), .62, 1.4); v[r.random(len(u)) < .07] *= .62; v[0] = 1; w = .05 * r.standard_normal(len(u)); w[0] = 0; c = flat(c, 90, .8) * (v[i] * m + 1 - m)[..., None] * np.stack([1 + w[i], 1 + 0 * w[i], 1 - w[i]], -1)  # every brick has its own shade
    save(name, c, gx, gy, A['rough'], .15 + .85 * m * (.75 + .25 * H), tile)
JOBS = {
 'asphalt': lambda: scan('asphalt', *ph('clean_asphalt'), 2.6, **pha('clean_asphalt'), even=60, bump=1.5, ro=(.08, .9)),
 'paving': lambda: scan('paving', *ph('concrete_pavement_02'), 2.1, **pha('concrete_pavement_02'), even=200, evk=.6, qd=62),
 'slabs': lambda: scan('slabs', *ph('large_floor_tiles_02'), 1.8, **pha('large_floor_tiles_02'), even=200, evk=.5),
 'cobble': cobble,
 'sand': lambda: scan('sand', *ph('coast_sand_01'), 2.4, **mask('coast_sand_01'), even=70),
 'grass': lambda: scan('grass', *ph('leafy_grass'), 1.9, **mask('leafy_grass'), even=90, qd=52),
 'trail': lambda: scan('trail', *ph('rocky_trail'), 2.4, **mask('rocky_trail'), even=110, qd=60),
 'soil': lambda: scan('soil', *pm('forrest_ground_03'), 2.6, **pma('forrest_ground_03'), even=70, bump=1.3, qd=50),
 'plaster': lambda: scan('plaster', *ph('plaster_grey_04'), 3.0, **pha('plaster_grey_04'), even=230, evk=.75, bump=1.35),
 'oldpaint': lambda: scan('oldpaint', *ac('PaintedPlaster004'), 2.2, **aca('PaintedPlaster004', False), even=90, bump=1.6),
 'adobe': lambda: scan('adobe', *pm('sandstone_cracks'), 2.4, **pma('sandstone_cracks'), even=120),
 'concrete': lambda: scan('concrete', *ac('Concrete034'), 2.6, **aca('Concrete034', False), even=160, bump=1.3),
 'panels': lambda: scan('panels', *ac('Concrete008'), 3.4, **aca('Concrete008'), even=200, evk=.5),
 'brick': lambda: brick('brick', 'Bricks060', 1.55, True),
 'brick2': lambda: brick('brick2', 'Bricks051', 1.5, False),
 'wood': lambda: scan('wood', *ac('PaintedWood009C'), 1.5, **aca('PaintedWood009C'), even=200, evk=.4, bump=1.5),
 'rock': lambda: scan('rock', *ph('rock_face_03'), 3.2, **mask('rock_face_03'), even=140),
 'bark': lambda: scan('bark', *pm('bark_brown_02'), 1.6, **pma('bark_brown_02'), even=160, evk=.6),
 'tile': lambda: clay('tile'), 'barrel': lambda: clay('barrel'), 'slate': lambda: clay('slate'),
}
if __name__ == '__main__':
    from multiprocessing import Pool
    todo = [k for k in JOBS if not ONLY or k in ONLY]
    def run(k): JOBS[k](); return k, L[k]
    import multiprocessing as mp; mp.set_start_method('fork', force=True)
    with Pool(min(4, len(todo))) as p: res = dict(p.imap_unordered(run, todo))
    old = {}
    if ONLY and os.path.exists(TS):
        import re; old = {m[0]: m[1] for m in re.findall(r"^  (\w+): (\{.*\}),$", open(TS).read(), re.M)}
    rows = {**old, **{k: '{ t: %g, c: [%s], r: %.2f }' % (v[0], ', '.join('%.3f' % q for q in v[1]), v[2]) for k, v in res.items()}}
    open(TS, 'w').write("// made by tools/build_mats.py: edge length in metres, mean colour (linear), mean roughness\nexport const MATS = {\n" + ''.join(f"  {k}: {rows[k]},\n" for k in JOBS if k in rows) + "} as const;\nexport type Mat = keyof typeof MATS;\n")
