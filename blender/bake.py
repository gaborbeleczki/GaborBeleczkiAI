"""Bake the studio into texture atlases with Cycles.

For each bake group (floor, walls, furniture, props, quests, shoes, arcade, lookout):
  albedo  DIFFUSE colour only, up to 4096², a few samples for anti-aliasing (no noise to remove)
  light   DIFFUSE direct + indirect, per lighting state, denoised with OpenImageDenoise. The path
          tracer's own soft shadows and occlusion; walls and floor get more samples, because on a
          plain surface every blotch shows
What the denoiser cannot clean, the narrow faces, lib/calm.py averages on the surface itself; edges
thinner than a texel, which a bake misses, get their light and colour from lib/fill.py.
The browser multiplies them back together (albedo × light), so day and evening share one
albedo atlas and the lighting can cross-fade. Light maps are stored as sRGB(L / Lmax).

  python blender/bake.py                 # everything
  BAKE_GROUPS=floor BAKE_STATES=evening BAKE_SAMPLES=64 python blender/bake.py
  SKIP_LIGHT=1 BAKE_GROUPS=quests python blender/bake.py   # only the colour: a card was redrawn
  FINISH_ONLY=1 python blender/bake.py   # clean the last bake's light maps again, trace nothing
"""

from __future__ import annotations

import fcntl
import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(__file__))

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from PIL import Image  # noqa: E402

from lib import calm, fill, lighting as L  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
OUT = os.path.join(ROOT, 'blender', 'out')
BAKE_DIR = os.path.join(OUT, 'bake')
TEX_DIR = os.path.join(ROOT, 'public', 'textures')

GROUPS = os.environ.get('BAKE_GROUPS', 'floor,walls,furniture,props,quests,shoes,arcade,lookout').split(',')
STATES = os.environ.get('BAKE_STATES', 'evening,day').split(',')
LIGHT_SAMPLES = int(os.environ.get('BAKE_SAMPLES', '80'))
EXTRA = {'floor': 1.5, 'walls': 1.5}    # times the samples
# albedo carries the wood grain, fabric weave and print detail; light is smooth and denoised
ALBEDO_RES = {'floor': 4096, 'walls': 2048, 'furniture': 4096, 'props': 4096, 'quests': 2048, 'shoes': 2048, 'arcade': 2048, 'lookout': 2048}
# the map of where the sun falls: its edges are soft (and out on the balcony hardly anything shines)
SUN_RES, SUN_SAMPLES = {'lookout': 512}, 32
LIGHT_RES = {'floor': 2048, 'walls': 2048, 'furniture': 2048, 'props': 2048, 'quests': 1024, 'shoes': 1024, 'arcade': 1024, 'lookout': 1024}
LIGHT_QUALITY = 92
# how bright a light map may get, and how bright round a candle's flame: wax and cup are lit far
# beyond white there, and the flame was lost in front of them
HOT, BY_FLAME = 6.0, 2.4
if os.environ.get('ALBEDO_RES'):
    ALBEDO_RES = {g: int(os.environ['ALBEDO_RES']) for g in ALBEDO_RES}
if os.environ.get('LIGHT_RES'):
    LIGHT_RES = {g: int(os.environ['LIGHT_RES']) for g in LIGHT_RES}
FINISH_ONLY = os.environ.get('FINISH_ONLY') == '1'
SKIP_ALBEDO = FINISH_ONLY or os.environ.get('SKIP_ALBEDO') == '1'
SKIP_LIGHT = os.environ.get('SKIP_LIGHT') == '1'
SKIP_SUN = FINISH_ONLY or os.environ.get('SKIP_SUN') == '1'


def load():
    bpy.ops.wm.open_mainfile(filepath=os.path.join(OUT, 'studio.blend'))
    with open(os.path.join(OUT, 'anchors.json')) as fh:
        return {k: tuple(v) for k, v in json.load(fh).items()}


MOVABLE = {'phone', 'phone_part', 'notebook', 'notebook_part', 'card', 'cv', 'runlog', 'runlog_part', 'disc'}
# clear glass: with caustics off it would stop the light like a wall (the browser draws the panes)
CLEAR = {'glass'}


def scene_setup(samples: int):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = False
    sc.cycles.max_bounces = 8
    sc.cycles.diffuse_bounces = 5
    sc.cycles.glossy_bounces = 2
    sc.cycles.transmission_bounces = 4
    sc.cycles.sample_clamp_indirect = 6.0
    sc.cycles.caustics_reflective = False
    sc.cycles.caustics_refractive = False
    bk = sc.render.bake
    bk.target = 'IMAGE_TEXTURES'
    bk.use_clear = True
    bk.margin_type = 'EXTEND'
    for ob in bpy.data.objects:
        if ob.get('invisible') or ob.name.startswith('hit_'):
            ob.hide_render = True
        # things the visitor picks up leave no baked shadow behind: the browser draws a soft
        # live shadow under them while they rest
        if ob.get('dyn') in MOVABLE | CLEAR:
            ob.hide_render = True


def target_image(name: str, res: int) -> bpy.types.Image:
    img = bpy.data.images.get(name)
    if img is not None:
        bpy.data.images.remove(img)
    img = bpy.data.images.new(name, res, res, alpha=False, float_buffer=True)
    img.colorspace_settings.name = 'Linear Rec.709'
    return img


def assign_target(ob: bpy.types.Object, img: bpy.types.Image):
    """Make `img` the active (unconnected) image node in every material of the object."""
    for slot in ob.material_slots:
        m = slot.material
        if m is None:
            continue
        nt = m.node_tree
        node = nt.nodes.get('__bake_target')
        if node is None:
            node = nt.nodes.new('ShaderNodeTexImage')
            node.name = '__bake_target'
            uvn = nt.nodes.new('ShaderNodeUVMap')
            uvn.name = '__bake_uv'
            uvn.uv_map = 'BakeUV'
            nt.links.new(uvn.outputs['UV'], node.inputs['Vector'])
        node.image = img
        for n in nt.nodes:
            n.select = False
        node.select = True
        nt.nodes.active = node


def bake(ob, kind: str, img: bpy.types.Image, margin: int):
    sc = bpy.context.scene
    bpy.ops.object.select_all(action='DESELECT')
    ob.hide_render = False
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    assign_target(ob, img)
    bk = sc.render.bake
    bk.margin = margin
    if kind == 'albedo':
        bk.use_pass_direct = False
        bk.use_pass_indirect = False
        bk.use_pass_color = True
    else:
        bk.use_pass_direct = True
        bk.use_pass_indirect = kind == 'light'
        bk.use_pass_color = False
    t = time.time()
    passes = {'albedo': {'COLOR'}, 'light': {'DIRECT', 'INDIRECT'}, 'sun': {'DIRECT'}}[kind]
    bpy.ops.object.bake(type='DIFFUSE', pass_filter=passes, margin=margin, use_clear=True)
    print(f'[bake] {ob.name} {kind} {img.size[0]}px {sc.cycles.samples}spp in {time.time() - t:.0f}s', flush=True)


def pixels(img) -> np.ndarray:
    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    return px.reshape(h, w, 4)[::-1, :, :3].copy()  # top row first


def denoise(img: bpy.types.Image) -> np.ndarray:
    """Run the image through the compositor's OpenImageDenoise node (CPU)."""
    sc = bpy.context.scene
    w, h = img.size
    ng = bpy.data.node_groups.new('bake_denoise', 'CompositorNodeTree')
    if not ng.interface.items_tree:
        ng.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
    src = ng.nodes.new('CompositorNodeImage')
    src.image = img
    dn = ng.nodes.new('CompositorNodeDenoise')
    try:
        dn.inputs['HDR'].default_value = True
    except Exception:
        pass
    out = ng.nodes.new('NodeGroupOutput')
    ng.links.new(src.outputs['Image'], dn.inputs['Image'])
    ng.links.new(dn.outputs['Image'], out.inputs[0])
    prev = sc.compositing_node_group
    sc.compositing_node_group = ng
    sc.render.use_compositing = True
    sc.render.compositor_device = 'CPU'
    sc.render.resolution_x, sc.render.resolution_y = w, h
    sc.render.resolution_percentage = 100
    old_samples = sc.cycles.samples
    sc.cycles.samples = 1
    hidden = []
    for ob in bpy.data.objects:
        if not ob.hide_render:
            ob.hide_render = True
            hidden.append(ob)
    sc.render.image_settings.file_format = 'OPEN_EXR'
    sc.render.image_settings.color_depth = '32'
    path = os.path.join(BAKE_DIR, '_denoise.exr')
    sc.render.filepath = path
    if sc.camera is None:
        cam = bpy.data.objects.new('_dn_cam', bpy.data.cameras.new('_dn_cam'))
        sc.collection.objects.link(cam)
        sc.camera = cam
    bpy.ops.render.render(write_still=True)
    for ob in hidden:
        ob.hide_render = False
    sc.cycles.samples = old_samples
    sc.compositing_node_group = prev
    bpy.data.node_groups.remove(ng)
    res = bpy.data.images.load(path)
    arr = pixels(res)
    bpy.data.images.remove(res)
    return arr


def srgb_encode(lin: np.ndarray) -> np.ndarray:
    lin = np.clip(lin, 0.0, 1.0)
    return np.where(lin <= 0.0031308, lin * 12.92, 1.055 * np.power(lin, 1 / 2.4) - 0.055)


def coverage_mask(arr: np.ndarray) -> np.ndarray:
    return arr.max(axis=2) > 1e-6


def cap(light: np.ndarray, top) -> np.ndarray:
    """Light above `top` loses brightness as a whole, so that it keeps its colour."""
    return light / np.maximum((light / top).max(axis=-1, keepdims=True), 1.0)


def save_webp(arr01: np.ndarray, path: str, quality: int = 90, lossless: bool = False):
    im = Image.fromarray(np.round(np.clip(arr01, 0, 1) * 255).astype(np.uint8))
    im.save(path, 'WEBP', quality=quality, method=6, lossless=lossless)
    im.save(os.path.join(BAKE_DIR, os.path.basename(path).replace('.webp', '.png')))  # for QA, not shipped


def bake_sun(g: str, ob, faces, anchors) -> bool:
    """Where the day's sun falls on a group, and how squarely: one grey map. The browser adds the
    sun's shine on varnish, paint and metal there. A light map cannot hold that: it moves with the
    visitor. Returns whether any sun reaches the group."""
    t = time.time()
    scene_setup(SUN_SAMPLES)
    L.sun_only(anchors)
    res = SUN_RES.get(g, 1024)
    img = target_image(f'{g}_sun', res)
    bake(ob, 'sun', img, margin=res // 128)
    path = os.path.join(TEX_DIR, f'{g}_sun.webp')
    if (pixels(img).max(axis=2) > 0.05).mean() < 0.005:
        if os.path.exists(path):
            os.remove(path)
        return False
    full = fill.complete(faces, denoise(img), colour=False).max(axis=2)
    Image.fromarray(np.round(np.clip((full - 0.01) / 0.99, 0, 1) * 255).astype(np.uint8), 'L').save(path, 'WEBP', quality=72, method=6)
    print(f'[bake] {ob.name} sun in {time.time() - t:.0f}s, {os.path.getsize(path) // 1024} KB', flush=True)
    return True


def merge_json(path: str, change):
    """Change a file that several bakes running side by side may all write to."""
    with open(os.path.join(OUT, 'json.lock'), 'w') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        data = json.load(open(path)) if os.path.exists(path) else {}
        change(data)
        with open(path, 'w') as fh:
            json.dump(data, fh, indent=2)


def main():
    os.makedirs(BAKE_DIR, exist_ok=True)
    os.makedirs(TEX_DIR, exist_ok=True)
    anchors = load()
    meta_path = os.path.join(OUT, 'bake_meta.json')
    meta = json.load(open(meta_path)) if os.path.exists(meta_path) else {}
    t_all = time.time()
    for g in GROUPS:
        ob = bpy.data.objects[f'bake_{g}']
        faces = fill.Faces(ob)
        if not SKIP_ALBEDO:
            scene_setup(12)
            L.evening(anchors)
            img = target_image(f'{g}_albedo', ALBEDO_RES[g])
            bake(ob, 'albedo', img, margin=ALBEDO_RES[g] // 128)
            alb = fill.complete(faces, pixels(img), colour=True)
            # (photographed grain all over makes the floor a big file: at 80 it looks the same, for 40% less)
            save_webp(srgb_encode(alb), os.path.join(TEX_DIR, f'{g}_albedo.webp'), quality=80 if g == 'floor' else 88)
        if not SKIP_SUN:
            lit_by_sun = bake_sun(g, ob, faces, anchors)
            merge_json(meta_path, lambda m: m.setdefault(g, {}).update(sun=lit_by_sun))
        if SKIP_LIGHT:
            continue
        raws, dens = [], []
        for state in STATES:
            kept = os.path.join(BAKE_DIR, f'{g}_light_{state}')
            if FINISH_ONLY:
                raws.append(np.load(f'{kept}_raw.npy').astype(np.float32))
                dens.append(np.load(f'{kept}_den.npy').astype(np.float32))
                continue
            scene_setup(round(LIGHT_SAMPLES * EXTRA.get(g, 1)))
            (L.evening if state == 'evening' else L.day)(anchors)
            img = target_image(f'{g}_light_{state}', LIGHT_RES[g])
            bake(ob, 'light', img, margin=LIGHT_RES[g] // 128)
            raws.append(pixels(img))
            np.save(f'{kept}_raw.npy', raws[-1].astype(np.float16))
            dens.append(denoise(img))
            np.save(f'{kept}_den.npy', dens[-1].astype(np.float16))
        t = time.time()
        hit = fill.cover(faces, LIGHT_RES[g])
        ribbons = calm.Ribbons(faces, hit)
        lit = np.zeros(len(faces.p) + 1, bool)     # (the last one: no face)
        for flame in ('candle', 'lantern'):
            lit[:-1] |= np.linalg.norm(faces.p.mean(axis=1) - anchors[flame], axis=1) < 0.08
        for state, raw, den in zip(STATES, raws, ribbons.calm(raws, dens)):
            mask = coverage_mask(raw)
            if lit.any():
                spot = lit[hit]
                den[spot] = cap(den[spot], BY_FLAME)
            full = fill.complete(faces, den, colour=False)
            # headroom for most of the surface; hot spots right next to bulbs go over it. They lose
            # brightness as a whole: cut channel by channel, candlelight turned green
            vals = den[mask] if mask.any() else np.ones((1, 3))
            vals = cap(vals, np.clip(np.percentile(vals.max(axis=1), 99.0), 0.2, HOT))
            # each colour fills the file's range by itself. On one scale the little blue there is in
            # lamplight sat in the darkest tones, and compression turned plaster pink and olive
            scale = np.maximum(np.percentile(vals, 99.8, axis=0), 0.05)
            save_webp(srgb_encode(cap(full, scale) / scale), os.path.join(TEX_DIR, f'{g}_light_{state}.webp'), quality=LIGHT_QUALITY)
            meta.setdefault(g, {})[state] = {'scale': [round(float(x), 4) for x in scale]}
        print(f'[bake] {ob.name} light cleaned in {time.time() - t:.0f}s', flush=True)
        merge_json(meta_path, lambda m: m.setdefault(g, {}).update(meta[g]))
    # the light scales belong in the runtime metadata: every group's, since a scene build starts it afresh
    scales = json.load(open(meta_path))
    merge_json(os.path.join(ROOT, 'public', 'models', 'studio.json'),
               lambda m: m.setdefault('bake', {}).update({g: v for g, v in scales.items() if bpy.data.objects.get(f'bake_{g}')}))
    print(f'[bake] all done in {time.time() - t_all:.0f}s', flush=True)


if __name__ == '__main__':
    main()
