"""Path traces the light of a finished city with Blender's Cycles and packs it for the game.

  python light.py <export prefix> <public dir> <skies.ts> [samples] [grid step m]

Reads what export.cjs wrote. Writes public/light/<name>.bin (a grid of light probes: how much light arrives from which
side, everything except the direct sun, which the game draws itself) and <name>.webp (light on the ground, 0.5 m per
pixel). Every lamp, window and neon sign takes part, and light bounces up to five times between the houses."""
import sys, os, json, math, gzip, time, numpy as np, bpy
from PIL import Image
pre, pub, skies = sys.argv[1:4]; SPP = int(sys.argv[4]) if len(sys.argv) > 4 else 96; STEP = float(sys.argv[5]) if len(sys.argv) > 5 else 3.0; name = os.path.basename(pre); T0 = time.time()
H = json.load(open(pre + '.json')); f = lambda k: np.fromfile(f'{pre}.{k}', np.float32); P = f('P').reshape(-1, 3); A = f('A').reshape(-1, 4); E = f('E').reshape(-1, 3); n = len(A)
yup = lambda a: np.stack([a[..., 0], -a[..., 2], a[..., 1]], -1)

# ---- the sky photo as the game uses it, turned to where the sun is; below the horizon the colour of the land
b = np.asarray(Image.open(f"{pub}/sky/{H['sky']}.webp").convert('RGB').resize((2048, 544), Image.BOX), np.float32) / 255; g = np.asarray(Image.open(f"{pub}/sky/{H['sky']}_g.webp").convert('L').resize((2048, 544), Image.BILINEAR), np.float32) / 255
sky = b ** 2.2 * np.exp2(g * 6)[..., None] * H['level']; env = np.zeros((1024, 2048, 3), np.float32); env[:] = np.array(H['ground'], np.float32); env[:512] = sky[:512]; env = np.roll(env, int(round(H['az'] / (2 * np.pi) * 2048)), 1)
def hdr(p, a):
    m = a.max(-1); e = np.where(m > 1e-9, np.ceil(np.log2(np.maximum(m, 1e-9))), -128); o = np.zeros(a.shape[:2] + (4,), np.uint8); o[..., :3] = np.clip(a / np.exp2(e)[..., None] * 256, 0, 255); o[..., 3] = np.where(m > 1e-9, e + 128, 0); open(p, 'wb').write(b'#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y %d +X %d\n' % a.shape[:2] + o.tobytes())
hdr(pre + '_env.hdr', env)

# ---- the scene
bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene; S.render.engine = 'CYCLES'; C = S.cycles; C.samples = SPP; C.use_adaptive_sampling = False; C.use_denoising = False; C.max_bounces = 6; C.diffuse_bounces = 5; C.glossy_bounces = 0; C.transparent_max_bounces = 12; C.sample_clamp_indirect = 8; C.caustics_reflective = C.caustics_refractive = False; S.render.bake.margin = 0
def mesh(nm, co, tri, uv=None):
    m = bpy.data.meshes.new(nm); m.vertices.add(len(co)); m.vertices.foreach_set('co', co.astype(np.float32).ravel()); m.loops.add(tri.size); m.loops.foreach_set('vertex_index', tri.astype(np.int32).ravel()); m.polygons.add(len(tri)); m.polygons.foreach_set('loop_start', np.arange(0, tri.size, 3, dtype=np.int32))
    try: m.polygons.foreach_set('loop_total', np.full(len(tri), 3, np.int32))
    except Exception: pass
    if uv is not None: l = m.uv_layers.new(name='uv'); l.uv.foreach_set('vector', uv.astype(np.float32).ravel())
    m.update(calc_edges=True); o = bpy.data.objects.new(nm, m); S.collection.objects.link(o); return o
big = 1500.; yb = H['water'] - .02 if H['hasWater'] else -.3; col = np.array([.018, .035, .045] if H['hasWater'] else [.2, .19, .17]); q = np.array([[-big, yb, big], [big, yb, big], [big, yb, -big], [-big, yb, big], [big, yb, -big], [-big, yb, -big]]); P = np.concatenate([P, q]); A = np.concatenate([A, np.tile(np.append(col, 0), (2, 1))]); E = np.concatenate([E, np.zeros((2, 3))]); n += 2
city = mesh('city', yup(P), np.arange(n * 3).reshape(-1, 3)); me = city.data
for k, v in (('col', np.concatenate([A[:, :3], np.ones((n, 1))], 1)), ('glow', np.concatenate([E, np.ones((n, 1))], 1))): a = me.attributes.new(k, 'FLOAT_COLOR', 'FACE'); a.data.foreach_set('color', v.astype(np.float32).ravel())
a = me.attributes.new('leaf', 'FLOAT', 'FACE'); a.data.foreach_set('value', A[:, 3].astype(np.float32))
def nodes(nm): m = bpy.data.materials.new(nm); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); return m, t, lambda k, **kw: (lambda x: [setattr(x, a, b) for a, b in kw.items()] and x or x)(t.nodes.new(k))
m, t, N = nodes('city'); at = lambda k: (lambda x: (setattr(x, 'attribute_name', k), x)[1])(N('ShaderNodeAttribute')); df = N('ShaderNodeBsdfDiffuse'); em = N('ShaderNodeEmission'); ad = N('ShaderNodeAddShader'); tr = N('ShaderNodeBsdfTransparent'); mx = N('ShaderNodeMixShader'); mu = N('ShaderNodeMath', operation='MULTIPLY'); mu.inputs[1].default_value = .45; out = N('ShaderNodeOutputMaterial'); L = t.links.new
L(at('col').outputs['Color'], df.inputs[0]); L(at('glow').outputs['Color'], em.inputs[0]); L(df.outputs[0], ad.inputs[0]); L(em.outputs[0], ad.inputs[1]); L(at('leaf').outputs['Fac'], mu.inputs[0]); L(mu.outputs[0], mx.inputs[0]); L(ad.outputs[0], mx.inputs[1]); L(tr.outputs[0], mx.inputs[2]); L(mx.outputs[0], out.inputs[0]); me.materials.append(m)
W = bpy.data.worlds.new('w'); S.world = W; W.use_nodes = True; wt = W.node_tree; bg = next(x for x in wt.nodes if x.type == 'BACKGROUND'); et = wt.nodes.new('ShaderNodeTexEnvironment'); et.image = bpy.data.images.load(pre + '_env.hdr'); et.image.colorspace_settings.name = next(c for c in ('Linear Rec.709', 'Linear', 'Non-Color') if c in [i.name for i in et.image.colorspace_settings.bl_rna.properties['name'].enum_items]); wt.links.new(et.outputs[0], bg.inputs[0]); W.cycles.sampling_method = 'AUTOMATIC'
sl = bpy.data.lights.new('sun', 'SUN'); I = max(H['sunRGB']); sl.energy = I; sl.color = [c / I for c in H['sunRGB']]; sl.angle = .012; so = bpy.data.objects.new('sun', sl); S.collection.objects.link(so); from mathutils import Vector; so.rotation_euler = Vector(yup(np.array(H['sun']))).to_track_quat('Z', 'Y').to_euler()
lamps = []
if H['night']:
    for x, y, z, r, g_, b_, i in H['lamps']: l = bpy.data.lights.new('l', 'POINT'); mxc = max(r, g_, b_, 1e-3); l.energy = 4 * math.pi * 34 * i * H['night'] * mxc; l.color = (r / mxc, g_ / mxc, b_ / mxc); l.shadow_soft_size = .15; o = bpy.data.objects.new('l', l); o.location = (x, -z, y); S.collection.objects.link(o); lamps.append(o)

# ---- probes: one tiny white triangle per pixel, looking to one side
x0, x1, z0, z1 = H['x0'] - 9, H['x1'] + 9, H['z0'] - 9, H['z1'] + 9; top = max([h[4] for h in H['houses']] + [12]) + 5; nx = int(round((x1 - x0) / STEP)) + 1; nz = int(round((z1 - z0) / STEP)) + 1; ny = 9; xs = np.linspace(x0, x1, nx); zs = np.linspace(z0, z1, nz); ys = top * (np.arange(ny) / (ny - 1)) ** 1.7
G = np.stack(np.meshgrid(zs, np.maximum(ys, .12), xs, indexing='ij'), -1)[..., ::-1].reshape(-1, 3); D = np.array([[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], float)
gw, gh = int(round((x1 - x0) * 2)), int(round((z1 - z0) * 2)); GX, GZ = np.meshgrid(x0 + (np.arange(gw) + .5) / 2, z0 + (np.arange(gh) + .5) / 2)
def sheet(pos, nor, e=.02):
    """triangles round pos facing nor, texel i of a picture belongs to triangle i"""
    k = len(pos); w = int(math.ceil(math.sqrt(k))); h = int(math.ceil(k / w)); up = np.where(abs(nor[:, 1:2]) > .9, [[1., 0, 0]], [[0, 1., 0]]); u = np.cross(up, nor); u /= np.linalg.norm(u, axis=1, keepdims=True); v = np.cross(nor, u); V = np.stack([pos - u * e - v * e, pos + u * e - v * e, pos + v * e], 1).reshape(-1, 3); i = np.arange(k); X, Y = i % w, i // w
    uv = np.stack([np.stack([(X + .1) / w, (Y + .1) / h], -1), np.stack([(X + .9) / w, (Y + .1) / h], -1), np.stack([(X + .5) / w, (Y + .95) / h], -1)], 1); return V, uv, w, h
def bake(pos, nor, what):
    V, uv, w, h = sheet(pos, nor); o = mesh(what, yup(V), np.arange(len(V)).reshape(-1, 3), uv.reshape(-1, 2)); im = bpy.data.images.new(what, w, h, float_buffer=True, alpha=False); mt, tt, NN = nodes(what); d = NN('ShaderNodeBsdfDiffuse'); d.inputs[0].default_value = (1, 1, 1, 1); it = NN('ShaderNodeTexImage'); it.image = im; tt.nodes.active = it; ou = NN('ShaderNodeOutputMaterial'); tt.links.new(d.outputs[0], ou.inputs[0]); o.data.materials.append(mt)
    for k in ('diffuse', 'glossy', 'shadow', 'transmission', 'volume_scatter'): setattr(o, 'visible_' + k, False)
    bpy.ops.object.select_all(action='DESELECT') if bpy.ops.object.select_all.poll() else None; o.select_set(True); bpy.context.view_layer.objects.active = o; tot = np.zeros((len(pos), 3))
    for sun in (False, True):
        so.hide_render = not sun; bg.inputs[1].default_value = 0 if sun else 1; em.inputs[1].default_value = 0 if sun else 1
        for l in lamps: l.hide_render = sun
        bpy.ops.object.bake(type='DIFFUSE', pass_filter={'INDIRECT'} if sun else {'DIRECT', 'INDIRECT'}, margin=0, use_clear=True); px = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(px); tot += px.reshape(-1, 4)[:len(pos), :3]
    bpy.data.objects.remove(o); return tot
v6 = bake(np.repeat(G, 6, 0), np.tile(D, (len(G), 1)), 'probes').reshape(nz, ny, nx, 6, 3); t1 = time.time(); C.samples = max(32, SPP * 2 // 3)
gp = np.stack([GX, np.full_like(GX, .05), GZ], -1).reshape(-1, 3); gm = bake(gp, np.tile([[0, 1., 0]], (len(gp), 1)), 'ground').reshape(gh, gw, 3); t2 = time.time()

# ---- probes and pixels inside houses take over what their free neighbours see
def inside(x, y, z, grow=0.): m = np.zeros(x.shape, bool); \
    [np.logical_or(m, (abs((x - h[0]) * math.cos(h[5]) - (z - h[1]) * math.sin(h[5])) < h[2] + grow) & (abs((x - h[0]) * math.sin(h[5]) + (z - h[1]) * math.cos(h[5])) < h[3] + grow) & (y < h[4]), out=m) for h in H['houses']]; return m
def fill(a, bad, dims, rounds):
    a = a.copy(); ok = ~bad; a[bad] = 0
    for _ in range(rounds):
        s = np.zeros_like(a); c = np.zeros(ok.shape)
        for d in dims:
            for k in (1, -1): r = np.roll(ok, k, d).copy(); idx = [slice(None)] * ok.ndim; idx[d] = 0 if k == 1 else -1; r[tuple(idx)] = False; s += np.roll(a, k, d) * r[(...,) + (None,) * (a.ndim - ok.ndim)]; c += r
        new = ~ok & (c > 0); a[new] = s[new] / c[new][(...,) + (None,) * (a.ndim - ok.ndim)]; ok |= new
        if ok.all(): break
    return a
Z, Y, X = np.meshgrid(zs, ys, xs, indexing='ij'); v6 = fill(v6, inside(X, Y, Z, .05), (0, 2), 12); gm = fill(gm, inside(GX, np.zeros_like(GX), GZ), (0, 1), 40)
R0 = v6.mean(3); R1 = np.stack([(v6[..., 0, :] - v6[..., 1, :]), (v6[..., 2, :] - v6[..., 3, :]), (v6[..., 4, :] - v6[..., 5, :])], -2) / 4  # z y x axis rgb
lum = np.maximum(R0 @ [.3, .5, .2], 1e-6); c = np.clip(np.sqrt(R0 / lum[..., None] / 4) * 255 + .5, 0, 255).astype(np.uint8); d = np.clip(np.round(R1 / np.maximum(R0[..., None, :], 1e-6) * 127), -127, 127).astype(np.int8); hf = lum.astype(np.float16).view(np.uint16)
planes = [(hf & 255).astype(np.uint8), (hf >> 8).astype(np.uint8)] + [c[..., i] for i in range(3)] + [d[..., i, j].view(np.uint8) for i in range(3) for j in range(3)]; raw = b''.join(np.diff(p.reshape(-1), prepend=p.reshape(-1)[:1] * 0).astype(np.uint8).tobytes() for p in planes)
k = float(max(np.percentile(gm.max(-1), 99.7), 1e-3)); head = json.dumps({'n': [nx, ny, nz], 'min': [x0, 0, z0], 'size': [x1 - x0, top, z1 - z0], 'pow': 1.7, 'k': round(k, 5), 'tod': H['tod'], 'sky': H['sky']}).encode(); os.makedirs(pub + '/light', exist_ok=True)
open(f'{pub}/light/{name}.bin', 'wb').write(gzip.compress(len(head).to_bytes(4, 'little') + head + raw, 9, mtime=0)); rng = np.random.default_rng(2); im = np.clip((gm / k).clip(0, 1) ** (1 / 2.2) * 255 + rng.random(gm.shape) - .5, 0, 255).astype(np.uint8); Image.fromarray(im).save(f'{pub}/light/{name}.webp', quality=92, method=6)
print(f"BAKED {name}: probes {nx}x{ny}x{nz} in {t1 - T0:.0f}s, ground {gw}x{gh} in {t2 - t1:.0f}s, mean up light {R0.mean():.3f}, ground {gm.mean():.3f} max {k:.2f}, {os.path.getsize(f'{pub}/light/{name}.bin') // 1024} + {os.path.getsize(f'{pub}/light/{name}.webp') // 1024} KB")
