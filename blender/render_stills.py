"""Render stills of the studio with Cycles: previews, the hero images for the static page,
the social card, and reference frames for the WebGL pixel-diff check.

  python blender/render_stills.py --pose home --state evening --res 1600x900 --samples 192 --out renders/x.png
  python blender/render_stills.py --preset hero   (all hero/OG stills)
"""

from __future__ import annotations

import argparse
import json
import math
import os
import sys
import time

sys.path.insert(0, os.path.dirname(__file__))

import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402

from lib import lighting as L  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
OUT = os.path.join(ROOT, 'blender', 'out')


def load():
    bpy.ops.wm.open_mainfile(filepath=os.path.join(OUT, 'studio.blend'))
    with open(os.path.join(OUT, 'anchors.json')) as fh:
        return {k: tuple(v) for k, v in json.load(fh).items()}


def pose(name: str):
    e = bpy.data.objects[f'CAM_{name}']
    return Vector(e.location), Vector(e['target'])


def _fits() -> dict:
    """The framing of each pose, as the browser uses it (public/models/studio.json)."""
    try:
        with open(os.path.join(ROOT, 'public', 'models', 'studio.json')) as fh:
            return {k: tuple(v['fit']) for k, v in json.load(fh)['poses'].items()}
    except (OSError, KeyError, ValueError):
        return {}


FITS = _fits()


def camera(name: str, res: tuple[int, int], fit=None):
    pos, target = pose(name)
    fit = fit or FITS.get(name, (4, 2.25))
    d = (target - pos).length
    aspect = res[0] / res[1]
    half_h = max(fit[1] / 2, fit[0] / 2 / aspect)
    vfov = 2 * math.atan(half_h / d)
    cam = bpy.data.cameras.get('still_cam') or bpy.data.cameras.new('still_cam')
    cam.sensor_fit = 'VERTICAL'
    cam.angle_y = vfov
    cam.clip_start = 0.02
    cam.clip_end = 200
    ob = bpy.data.objects.get('still_cam') or bpy.data.objects.new('still_cam', cam)
    if ob.name not in bpy.context.scene.collection.objects:
        bpy.context.scene.collection.objects.link(ob)
    ob.location = pos
    ob.rotation_euler = (target - pos).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.camera = ob
    return math.degrees(vfov)


# how the browser hangs each photo behind the glass (WINDOW_VIEW in src/studio/core/window.ts):
# horizontal field of view, turn and tilt in degrees
HANG = {'evening': (92, 5.2, 4), 'day': (92, 4.6, -3)}


def city_backdrop(state: str, eye=(0.95, -0.8, 1.5), away=14.0):
    """Hang the Budapest photo behind the window as the browser does: a picture of a pinhole camera
    is right again when it stands square to that camera's axis, seen from the camera's place."""
    from mathutils import Matrix
    m = bpy.data.materials.get('city_evening')
    ob = bpy.data.objects.get('city_backdrop')
    path = os.path.join(ROOT, 'public', 'textures', f'window_{state}.webp')
    if not m or not ob or not os.path.exists(path):
        return
    img = None
    for n in m.node_tree.nodes:
        if n.type == 'TEX_IMAGE':
            img = n.image = bpy.data.images.load(path, check_existing=True)
    if img is None:
        return
    hfov, yaw, pitch = (math.radians(v) for v in HANG[state])
    c, s_ = math.cos(yaw), math.sin(yaw)
    cp, sp = math.cos(pitch), math.sin(pitch)
    # window space (x right, y up, z into the city) to the photo's camera
    turn = Matrix(((1, 0, 0), (0, cp, sp), (0, -sp, cp))) @ Matrix(((c, 0, s_), (0, 1, 0), (-s_, 0, c)))
    right, up, axis = (Vector((v[0], v[2], v[1])) for v in turn)      # rows of a rotation: its inverse
    w = away * math.tan(hfov / 2)
    h = w * img.size[1] / img.size[0]
    mid = Vector(eye) + axis * away
    me = ob.data
    ob.matrix_world = Matrix.Identity(4)
    uv = me.uv_layers[0].data
    poly = me.polygons[0]
    for li, (x, y) in zip(poly.loop_indices, ((0, 0), (1, 0), (1, 1), (0, 1))):
        me.vertices[me.loops[li].vertex_index].co = mid + right * (2 * x - 1) * w + up * (2 * y - 1) * h
        uv[li].uv = (x, y)
    me.update()


def hide_helpers():
    for ob in bpy.data.objects:
        if ob.get('invisible') or ob.name.startswith('hit_'):
            ob.hide_render = True


def render(path: str, pose_name: str, state: str, res, samples: int, anchors, exposure=0.0):
    sc = bpy.context.scene
    if state == 'evening':
        L.evening(anchors)
    else:
        L.day(anchors)
    city_backdrop(state, tuple(pose(pose_name)[0]))
    hide_helpers()
    vfov = camera(pose_name, res)
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.cycles.denoiser = 'OPENIMAGEDENOISE'
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGB'
    sc.render.image_settings.color_depth = '8'
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Base Contrast'
    sc.view_settings.exposure = exposure
    sc.render.filepath = path
    t = time.time()
    bpy.ops.render.render(write_still=True)
    print(f'[still] {pose_name}/{state} {res[0]}x{res[1]} {samples}spp vfov={vfov:.1f} -> {path} ({time.time() - t:.0f}s)')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--pose', default='home')
    ap.add_argument('--state', default='evening')
    ap.add_argument('--res', default='960x540')
    ap.add_argument('--samples', type=int, default=48)
    ap.add_argument('--exposure', type=float, default=0.0)
    ap.add_argument('--out', default=os.path.join(ROOT, 'renders', 'preview.png'))
    ap.add_argument('--preset', default='')
    args = ap.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:])
    anchors = load()
    os.makedirs(os.path.dirname(args.out), exist_ok=True)
    if args.preset == 'hero':
        for state in ('evening', 'day'):
            render(os.path.join(OUT, 'stills', f'hero_{state}.png'), 'home', state, (1600, 900), args.samples, anchors, args.exposure)
        return
    w, h = (int(x) for x in args.res.split('x'))
    render(args.out, args.pose, args.state, (w, h), args.samples, anchors, args.exposure)


if __name__ == '__main__':
    main()
