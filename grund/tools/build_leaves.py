"""Makes the leaf cards of the game's trees with Blender: photo twigs (or modelled petals and fronds) arranged in depth, seen from the front.
  python tools/build_leaves.py <folder with twig photos> <public/tree> kind...
  kinds: ash oak pine cherry (2 x 2 clumps), frond (one palm leaf, stalk at the left), fan (fan palm leaf, stalk at the bottom)
Writes <kind>.webp (colour + cut-out) and <kind>_n.webp (normal x, normal y, light that gets in), plus half size versions in s/."""
import bpy, sys, os, math, numpy as np
from mathutils import Vector, Matrix, Euler
from PIL import Image
SRC, OUT, *KINDS = sys.argv[1:]; TMP = OUT.rstrip('/') + '_tmp'; os.makedirs(OUT + '/s', exist_ok=True); os.makedirs(TMP, exist_ok=True)


def fresh(w, h, cam):
    bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.device = 'CPU'; s.cycles.samples = 20; s.cycles.use_denoising = False; s.cycles.max_bounces = 0; s.cycles.transparent_max_bounces = 48; s.render.film_transparent = True; s.render.resolution_x = w; s.render.resolution_y = h; s.render.resolution_percentage = 100
    s.view_settings.view_transform = 'Raw'; s.render.image_settings.file_format = 'PNG'; s.render.image_settings.color_mode = 'RGBA'; s.render.image_settings.color_depth = '16'; c = bpy.data.cameras.new('c'); c.type = 'ORTHO'; c.ortho_scale = cam[2]; o = bpy.data.objects.new('c', c); o.location = (cam[0], cam[1], 6); s.collection.objects.link(o); s.camera = o; return s


def pic(name, arr):
    """array 0..1 with alpha as a Blender image, kept as numbers"""
    h, w = arr.shape[:2]; i = bpy.data.images.new(name, w, h, alpha=True, float_buffer=True); i.colorspace_settings.name = 'Non-Color'; i.pixels.foreach_set(arr[::-1].astype(np.float32).ravel()); i.pack(); return i


def material(name, img, bump, mode, vcol=False):
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; N, L = t.nodes, t.links; N.clear(); out = N.new('ShaderNodeOutputMaterial'); em = N.new('ShaderNodeEmission'); tr = N.new('ShaderNodeBsdfTransparent'); mx = N.new('ShaderNodeMixShader'); L.new(tr.outputs[0], mx.inputs[1]); L.new(em.outputs[0], mx.inputs[2]); L.new(mx.outputs[0], out.inputs[0]); mx.inputs[0].default_value = 1
    ti = None
    if img: ti = N.new('ShaderNodeTexImage'); ti.image = img; ti.interpolation = 'Cubic'; ti.extension = 'CLIP'; g = N.new('ShaderNodeMath'); g.operation = 'GREATER_THAN'; g.inputs[1].default_value = .5; L.new(ti.outputs[1], g.inputs[0]); L.new(g.outputs[0], mx.inputs[0])
    if mode == 'col':
        a = N.new('ShaderNodeAttribute'); a.attribute_name = 'tint'; mu = N.new('ShaderNodeMix'); mu.data_type = 'RGBA'; mu.blend_type = 'MULTIPLY'; mu.inputs[0].default_value = 1
        if ti: L.new(ti.outputs[0], mu.inputs[6])
        else: mu.inputs[6].default_value = (1, 1, 1, 1)
        L.new(a.outputs[0], mu.inputs[7]); L.new(mu.outputs[2], em.inputs[0])
    elif mode == 'nrm':
        ge = N.new('ShaderNodeNewGeometry'); v = N.new('ShaderNodeVectorMath'); v.operation = 'MULTIPLY_ADD'; v.inputs[1].default_value = (.5, .5, .5); v.inputs[2].default_value = (.5, .5, .5)
        if ti and bump: b = N.new('ShaderNodeBump'); b.inputs['Strength'].default_value = bump; b.inputs['Distance'].default_value = .01; bw = N.new('ShaderNodeRGBToBW'); L.new(ti.outputs[0], bw.inputs[0]); L.new(bw.outputs[0], b.inputs['Height']); L.new(b.outputs[0], v.inputs[0])
        else: L.new(ge.outputs['Normal'], v.inputs[0])
        L.new(v.outputs[0], em.inputs[0])
    else: a = N.new('ShaderNodeAmbientOcclusion'); a.samples = 6; a.inputs['Distance'].default_value = .35; L.new(a.outputs['AO'], em.inputs[0])
    return m


def mesh(name, V, F, UV, tint, mat):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in V], [], F); u = me.uv_layers.new(name='UV'); li = np.array([i for f in F for i in f]); u.data.foreach_set('uv', np.asarray(UV, np.float32)[li].ravel()); at = me.color_attributes.new('tint', 'FLOAT_COLOR', 'POINT'); c = np.ones((len(V), 4), np.float32); c[:, :3] = tint; at.data.foreach_set('color', c.ravel()); me.polygons.foreach_set('use_smooth', [True] * len(F)); me.materials.append(mat); me.update(); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o


def card(M, w, h, nx=5, ny=7, bend=(0, 0), root=(.5, 0)):
    """a bent sheet, stalk at root (0..1), growing along +y"""
    V, U, F = [], [], []
    for j in range(ny + 1):
        for i in range(nx + 1): u, v = i / nx, j / ny; x, y = (u - root[0]) * w, (v - root[1]) * h; V.append(M @ Vector((x, y, -bend[0] * (y / h) ** 2 * h - bend[1] * (2 * x / w) ** 2 * w))); U.append((u, v))
    for j in range(ny):
        for i in range(nx): a = j * (nx + 1) + i; F.append((a, a + 1, a + nx + 2, a + nx + 1))
    return V, U, F


def render(s, name, make, w, h, cells=1):
    """make(mode) builds the scene's materials; three passes"""
    P = {}
    for mode in ('col', 'nrm', 'ao'): make(mode); s.cycles.samples = 8 if mode != 'ao' else 5; s.render.filepath = f'{TMP}/{name}_{mode}.png'; bpy.ops.render.render(write_still=True); P[mode] = np.asarray(Image.open(s.render.filepath).convert('RGBA'), np.float32) / 255
    a = P['col'][..., 3]; un = lambda q: q[..., :3]; c = un(P['col']); n = un(P['nrm']); ao = un(P['ao'])[..., 0]; ok = a > .02
    # colour runs on under the cut-out so that nothing bleeds in from outside
    def spread(q, m):
        q = np.where(m[..., None], q, 0); w_ = m.astype(np.float32); lv = [(q * w_[..., None], w_)]
        while min(lv[-1][1].shape) > 2: x, y = lv[-1]; H, W = y.shape; H -= H % 2; W -= W % 2; lv.append((x[:H, :W].reshape(H // 2, 2, W // 2, 2, -1).sum((1, 3)), y[:H, :W].reshape(H // 2, 2, W // 2, 2).sum((1, 3))))
        o = lv[-1][0] / np.maximum(lv[-1][1], 1e-4)[..., None]
        for x, y in lv[-2::-1]: H, W = y.shape; up = np.repeat(np.repeat(o, 2, 0), 2, 1); up = np.pad(up, ((0, max(0, H - up.shape[0])), (0, max(0, W - up.shape[1])), (0, 0)), 'edge')[:H, :W]; k = np.clip(y, 0, 1)[..., None]; o = np.where(y[..., None] > 1e-3, x / np.maximum(y, 1e-4)[..., None], up) * np.where(k > 0, 1, 1)
        return o
    c = spread(c, ok); n = spread(n, ok); ao = spread(ao[..., None], ok)[..., 0]; lin = c[ok].mean(0); C = np.dstack([np.clip(c, 0, 1) ** (1 / 2.2), a]); D = np.dstack([n[..., 0], n[..., 1], ao]); I = lambda q: Image.fromarray((np.clip(q, 0, 1) * 255 + .5).astype(np.uint8))
    A, B = I(C), I(D); A.save(f'{OUT}/{name}.webp', quality=80, alpha_quality=88, method=5, exact=True); B.save(f'{OUT}/{name}_n.webp', quality=76, method=5); A.resize((w // 2, h // 2), Image.LANCZOS).save(f'{OUT}/s/{name}.webp', quality=80, alpha_quality=88, method=5, exact=True); B.resize((w // 2, h // 2), Image.LANCZOS).save(f'{OUT}/s/{name}_n.webp', quality=76, method=5)
    print(name, 'mean', lin.round(3), 'covered', round(float((a > .5).mean()), 2), os.path.getsize(f'{OUT}/{name}.webp') // 1024, '+', os.path.getsize(f'{OUT}/{name}_n.webp') // 1024, 'KB', flush=True)


rot = lambda x, y, z: Euler((x, y, z)).to_matrix().to_4x4()
def twigs(name, photo, n, size, r, gain=(1, 1, 1), stems=1):
    """four clumps of photo twigs, each about 1 x 1"""
    s = fresh(2048, 2048, (0, 0, 2.0)); im = np.asarray(Image.open(photo).convert('RGBA'), np.float32) / 255; im = im.copy(); im[..., :3] = im[..., :3] ** 2.2 * np.array(gain); q = pic(name, im); S = []
    for cx, cy in ((-.5, .5), (.5, .5), (-.5, -.5), (.5, -.5)):
        for i in range(n):
            t = (i + .3) / n; side = 1 if i % 2 else -1; a = side * (1.15 - .75 * t + r.normal(0, .12)) if i < n - 1 else r.normal(0, .1); z = r.uniform(-.16, .16); M = Matrix.Translation((cx + r.normal(0, .025), cy - .46 + .46 * t, z)) @ rot(0, 0, -a) @ rot(r.normal(0, .35) - .1, r.normal(0, .55), 0); k = size * r.uniform(.85, 1.1) * (1 - .22 * t); V, U, F = card(M, k, k, bend=(r.uniform(-.1, .28), r.uniform(-.12, .12))); S.append((V, F, U, np.clip(np.array([1, 1, 1]) * r.uniform(.72, 1.18) * np.array([r.uniform(.9, 1.12), 1, r.uniform(.85, 1.1)]), 0, 2) * (.72 + .55 * (z + .16) / .32)))
    obs = []
    def make(mode):
        m = material(name + mode, q, .55, mode)
        if not obs: obs.extend(mesh(f'{name}{i}', *x, m) for i, x in enumerate(S))
        for o in obs: o.data.materials[0] = m
    render(s, name, make, 2048, 2048)


def cherry(name, r):
    """umbels of five-petalled blossoms along thin twigs, a few young leaves"""
    s = fresh(2048, 2048, (0, 0, 2.0)); n = 96; y, x = np.mgrid[0:n, 0:n] / (n - 1); y = 1 - y; X = (x - .5) * 2; w = np.sin(np.clip(y, 0, 1) ** .72 * np.pi) ** .62 * .82; no = np.abs(X) * 1.5 + (1 - y) * 3.2 > .12; al = ((np.abs(X) < w) & (y > .01) & ((y < .93) | (np.abs(X) > (y - .93) * 2.2))) .astype(np.float32); v = np.abs(np.sin(X / np.maximum(w, .05) * 7)) ** 6 * .05; pk = np.clip(1 - y * 1.7, 0, 1)[..., None]; col = np.array([.93, .72, .78]) * (1 - pk) + np.array([.80, .28, .42]) * pk; col = col * (1 - v[..., None]); del no; img = pic('petal', np.dstack([col, al]))
    V, U, F, T = [], [], [], []; BV, BF, BT = [], [], []
    def add(M, w_, h_, tint, bend):
        a, b, f = card(M, w_, h_, 2, 3, bend); o = len(V); V.extend(a); U.extend(b); F.extend(tuple(i + o for i in q) for q in f); T.extend([tint] * len(a))
    def stick(a, b, ra, rb, tint):
        a, b = Vector(a), Vector(b); d = (b - a).normalized(); e = d.cross(Vector((0, 0, 1))).normalized(); u = d.cross(e); o = len(BV)
        for p, q in ((a, ra), (b, rb)): BV.extend(p + (e * math.cos(k * 1.2566) + u * math.sin(k * 1.2566)) * q for k in range(5))
        BF.extend((o + k, o + (k + 1) % 5, o + 5 + (k + 1) % 5, o + 5 + k) for k in range(5)); BT.extend([tint] * 10)
    for cx, cy in ((-.5, .5), (.5, .5), (-.5, -.5), (.5, -.5)):
        st = []; p = Vector((cx, cy - .47, 0)); d = Vector((0, 1, 0))
        for i in range(9): q = p + d * .1; stick(p, q, .009 - i * .0008, .0082 - i * .0008, (.09, .055, .045)); st.append((p.copy(), d.copy())); d = (d + Vector((r.normal(0, .12), .08, r.normal(0, .12)))).normalized(); p = q
        for i in range(19):
            b, d0 = st[1 + i % 8]; sd = 1 if i % 2 else -1; d = (d0 + Vector((sd * r.uniform(.7, 1.3), r.uniform(-.1, .4), r.normal(0, .5)))).normalized(); p = b.copy(); l = r.uniform(.22, .44) * (1 - .05 * (i % 8)); m = 6
            for j in range(m):
                q = p + d * l / m; stick(p, q, .005, .004, (.11, .06, .05)); d = (d + Vector((r.normal(0, .1), .06, r.normal(0, .1)))).normalized(); p = q
                if j < 1: continue
                for _ in range(r.integers(4, 7)):
                    ax = Vector((r.normal(), r.normal() + .1, r.normal() + .7)).normalized(); c = p + ax * r.uniform(.022, .05); base = ax.to_track_quat('Z', 'Y').to_matrix().to_4x4(); R = r.uniform(.027, .038); op = r.uniform(.15, .75); g = r.uniform(.86, 1.12); tn = (g, g * r.uniform(.9, 1.06), g * r.uniform(.94, 1.06)); ph = r.uniform(0, 6)
                    for k in range(5): add(Matrix.Translation(c) @ base @ rot(0, 0, ph + k * 1.2566) @ rot(op, 0, 0), R * .95, R, tn, (-.25, .2))
                    add(Matrix.Translation(c + ax * .006) @ base, .009, .009, (1, .55, .12), (0, 0))
    obs = []
    def make(mode):
        m, b = material('petal' + mode, img, 0, mode), material('twig' + mode, None, 0, mode)
        if not obs: obs.append(mesh('p', V, F, U, np.array(T, np.float32), m)); obs.append(mesh('b', BV, BF, [(0, 0)] * len(BV), np.array(BT, np.float32), b))
        obs[0].data.materials[0] = m; obs[1].data.materials[0] = b
    render(s, name, make, 2048, 2048)


def blades(name, w, h, cam, build, r):
    """leaves made of folded blades; build(blade) places them: base, direction, length, width, colour at base and tip, droop"""
    s = fresh(w, h, cam); V, F, T = [], [], []
    def blade(b, d, up, l, wd, c0, c1, droop, n=9, fold=.35, tip=.12):
        p, d, up = Vector(b), Vector(d).normalized(), Vector(up).normalized(); o = len(V); st = l / n
        for i in range(n + 1):
            t = i / n; sd = d.cross(up).normalized(); nu = sd.cross(d).normalized(); k = wd * (min(1, t * 7 + .35)) * (1 - max(0, (t - .55) / .45) ** 1.6 * (1 - tip)); V.extend([p - sd * k / 2 + nu * fold * k / 2, p, p + sd * k / 2 + nu * fold * k / 2]); c = [c0[q] + (c1[q] - c0[q]) * t for q in range(3)]; T.extend([c, [q * .72 for q in c], c]); d = (d + Vector((0, 0, -1)) * droop * st * 2 + Vector((r.normal(0, .012), r.normal(0, .012), 0))).normalized(); p = p + d * st
        for i in range(n): a = o + i * 3; F.extend([(a, a + 1, a + 4, a + 3), (a + 1, a + 2, a + 5, a + 4)])
    build(blade); obs = []
    def make(mode):
        m = material(name + mode, None, 0, mode)
        if not obs: obs.append(mesh('b', V, F, [(0, 0)] * len(V), np.array(T, np.float32), m))
        obs[0].data.materials[0] = m
    render(s, name, make, w, h)


def frond(blade, r):
    """2 long, 0.5 wide on the picture: x along the stalk"""
    blade((-1, 0, 0), (1, 0, 0), (0, 0, 1), 1.93, .024, (.20, .19, .07), (.13, .17, .04), 0, 24, .5, .2); n = 92
    for i in range(n):
        t = i / (n - 1); x = -.86 + 1.78 * t; L = .25 * (min(1, .42 + t * 3.2)) * (1 - max(0, (t - .6) / .4) ** 1.7 * .74)
        for sd in (-1, 1): a = 1.2 - .66 * t + r.normal(0, .075); g = r.uniform(.6, 1.35); y = r.uniform(.8, 1.3); dead = r.random() < .035; c0 = (.045 * g * y, .095 * g, .018 * g); c1 = (.10 * g * y, .15 * g, .03 * g) if not dead else (.24, .17, .07); blade((x + r.normal(0, .004), 0, .004), (math.cos(a), sd * math.sin(a), r.uniform(.05, .4)), (0, 0, 1), L * r.uniform(.86, 1.06), .0165, c0, c1, r.uniform(.6, 3.2), 8, .6, .05)


def fan(blade, r):
    blade((0, -1, 0), (0, 1, 0), (0, 0, 1), .82, .035, (.21, .20, .08), (.17, .20, .06), 0, 8, .4, .6); n = 40
    for i in range(n):
        a = (i / (n - 1) - .5) * 4.25; g = r.uniform(.68, 1.3); L = (.80 if abs(a) < 1.5 else .72) * r.uniform(.95, 1.03); blade((0, -.2, 0), (math.sin(a), math.cos(a), .06), (0, 0, 1), L * .52, .086, (.10 * g, .15 * g, .035 * g), (.075 * g, .135 * g, .028 * g), .12, 8, .8, .62)
        for q in (-1, 1): b = a + q * .018; blade((math.sin(a) * L * .47 + math.cos(a) * q * .013, -.2 + math.cos(a) * L * .47, .035), (math.sin(b), math.cos(b), 0), (0, 0, 1), L * r.uniform(.44, .60), .027, (.075 * g, .135 * g, .028 * g), (.17 * g, .17 * g, .05 * g), r.uniform(1, 5), 7, .4, .06)


for k in KINDS:
    r = np.random.default_rng(sum(map(ord, k)))
    if k == 'ash': twigs(k, SRC + '/ash_color.png', 9, .66, r, (.95, .95, .8))
    elif k == 'oak': twigs(k, SRC + '/oak_color.png', 9, .64, r, (.62, .66, .6))
    elif k == 'pine': twigs(k, SRC + '/pine_color.png', 8, .66, r, (.8, .82, .8))
    elif k == 'cherry': cherry(k, r)
    elif k == 'frond': blades(k, 2048, 512, (0, 0, 2.0), lambda b: frond(b, r), r)
    elif k == 'fan': blades(k, 1024, 1024, (0, -.18, 2.0), lambda b: fan(b, r), r)
import shutil; shutil.rmtree(TMP)
