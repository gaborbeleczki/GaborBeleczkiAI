"""The console corner, under the poster on the side-quest wall, and a football by the bench.

A low oak stand against the wall with a small CRT television, a top-loading disc console, the
open case of a yellow disc, a wired controller and a few games on the shelf below. The console's
lid, its power light, the television's light and screen, and the disc itself move in the
browser (DYN); everything else bakes as its own group, 'arcade'.

The console and the television are this room's own design: no maker's shapes, badges or names.
Everything faces -x, into the room; seen from the room, left is +y.
"""

from __future__ import annotations

import math

import bmesh
import bpy
from mathutils import Matrix, Vector

from . import materials as M
from .furniture import tapered_leg
from .room import X1
from .util import add_bevel, box, cylinder, mesh_object, sphere, smooth, tag, tube_along

GROUP = 'arcade'
STAND = dict(back=X1 - 0.018, depth=0.4, y0=-0.99, y1=-0.05, top=0.44, t=0.026, legs=0.11)
# the television: front shell, the tube's housing behind it, a 4:3 screen left of centre
TV = dict(y=-0.64, front=1.40, w=0.42, h=0.36, d_front=0.16, d_back=0.12, feet=0.01)
SCREEN_W, SCREEN_H, SCREEN_DY, SCREEN_DZ, BULGE = 0.30, 0.225, 0.035, 0.025, 0.011
CONSOLE = dict(x=1.565, y=-0.25, w=0.26, d=0.2, h=0.058, lid_r=0.064, lid_x=1.578, lid_y=-0.272)
CASE = dict(x=1.375, y=-0.225, rot=math.radians(-5), w=0.125, d=0.142, t=0.0055)
DISC_R, DISC_HOLE, DISC_T = 0.06, 0.0075, 0.0012
BALL = dict(x=1.37, y=0.6, r=0.11)

PLASTIC = '#DCD6C8'     # warm grey, the colour old electronics turned
TRIM = '#2A2D31'


def _art_uv_planar(ob, axis_u, axis_v, lo, hi, layer='ArtUV'):
    """Map a mesh's vertices to 0..1 along two axes (for printed faces)."""
    me = ob.data
    uv = me.uv_layers.get(layer) or me.uv_layers.new(name=layer)
    for poly in me.polygons:
        for li in poly.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            uv.data[li].uv = ((co[axis_u] - lo[0]) / (hi[0] - lo[0]), (co[axis_v] - lo[1]) / (hi[1] - lo[1]))


# ---------------------------------------------------------------- the stand

def stand(coll, oak) -> list:
    s = STAND
    xc = s['back'] - s['depth'] / 2
    yc = (s['y0'] + s['y1']) / 2
    L = s['y1'] - s['y0']
    t, top, base = s['t'], s['top'], s['legs']
    inner_h = top - t - base
    parts = [box('st_top', (s['depth'], L, t), (xc, yc, top - t / 2), coll, oak, bevel=0.005)]
    parts.append(box('st_bottom', (s['depth'] - 0.01, L - 2 * t, t), (xc - 0.005, yc, base + t / 2), coll, oak, bevel=0.003))
    for i, y in enumerate((s['y0'] + t / 2, s['y1'] - t / 2)):
        parts.append(box(f'st_side_{i}', (s['depth'] - 0.004, t, inner_h), (xc - 0.002, y, base + inner_h / 2), coll, oak, bevel=0.003))
    parts.append(box('st_back', (0.012, L - 2 * t, inner_h), (s['back'] - 0.006, yc, base + t + (inner_h - t) / 2), coll, oak))
    parts.append(box('st_divider', (s['depth'] - 0.03, 0.02, inner_h - t), (xc - 0.015, -0.5, base + t + (inner_h - t) / 2), coll, oak, bevel=0.002))
    for sx in (-1, 1):
        for sy in (-1, 1):
            parts.append(tapered_leg(f'st_leg_{sx}_{sy}', (xc + sx * (s['depth'] / 2 - 0.05), yc + sy * (L / 2 - 0.06), base), 0.012, 0.019, base, coll, oak,
                                     tilt=(sx * 0.008, sy * 0.012)))
    # games on the shelf: cases standing, spines out, and a short stack
    spines = ['#1D2D3D', '#C8432B', '#F2C230', '#416180', '#A9B8A4', '#E9E4DA']
    y = -0.09
    for i, col in enumerate(spines[:5]):
        th = 0.014 if i % 2 else 0.011
        y -= th + 0.002
        parts.append(box(f'st_game_{i}', (0.135, th, 0.17), (xc - 0.04, y, base + t + 0.085), coll, M.paper(col, f'game_spine_{i}'), bevel=0.0015, segments=2))
    lean = box('st_game_lean', (0.135, 0.011, 0.17), (xc - 0.04, y - 0.05, base + t + 0.082), coll, M.paper('#E9E4DA', 'game_spine_5'), bevel=0.0015, segments=2)
    lean.rotation_euler.x = math.radians(-14)
    parts.append(lean)
    z = base + t
    for i, (col, w, d, th, rot) in enumerate((('#2A2D31', 0.19, 0.2, 0.012, 4.0), ('#E9E4DA', 0.21, 0.28, 0.006, -3.0), ('#C8432B', 0.2, 0.27, 0.006, 6.0))):
        parts.append(box(f'st_mag_{i}', (w, d, th), (xc - 0.05, -0.76, z + th / 2), coll, M.paper(col, f'mag_{i}'), bevel=0.001, segments=2, rot_z=math.radians(rot)))
        z += th
    return parts


# ---------------------------------------------------------------- the television

def _frustum(name, front_x, back_x, fw, fh, bw, bh, bz_off, yc, zc, coll, mat):
    """A box that narrows towards the back: the housing of a picture tube."""
    bm = bmesh.new()
    f = [bm.verts.new((front_x, yc + sy * fw / 2, zc + sz * fh / 2)) for sy, sz in ((1, -1), (-1, -1), (-1, 1), (1, 1))]
    b = [bm.verts.new((back_x, yc + sy * bw / 2, zc + bz_off + sz * bh / 2)) for sy, sz in ((1, -1), (-1, -1), (-1, 1), (1, 1))]
    bm.faces.new(f)
    bm.faces.new(list(reversed(b)))
    for i in range(4):
        j = (i + 1) % 4
        bm.faces.new((f[i], b[i], b[j], f[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = mesh_object(name, bm, coll, mat)
    add_bevel(ob, 0.018, 4)
    return ob


def screen_mesh(name, coll, mat, front_x, yc, zc):
    """A 4:3 picture tube face: a grid that bulges towards the viewer, UVs 0..1 as seen."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')
    nx, ny = 24, 18
    rows = []
    for j in range(ny + 1):
        row = []
        for i in range(nx + 1):
            u, v = i / nx, j / ny
            a, b = 2 * u - 1, 2 * v - 1
            bulge = BULGE * (1 - 0.5 * a * a - 0.5 * b * b)
            row.append(bm.verts.new((front_x - bulge, yc + SCREEN_W / 2 - u * SCREEN_W, zc - SCREEN_H / 2 + v * SCREEN_H)))
        rows.append(row)
    for j in range(ny):
        for i in range(nx):
            f = bm.faces.new((rows[j][i], rows[j][i + 1], rows[j + 1][i + 1], rows[j + 1][i]))
            for lp, co in zip(f.loops, ((i / nx, j / ny), ((i + 1) / nx, j / ny), ((i + 1) / nx, (j + 1) / ny), (i / nx, (j + 1) / ny))):
                lp[uv].uv = co
    ob = mesh_object(name, bm, coll, mat)
    smooth(ob)
    return ob


def television(coll, coll_dyn) -> dict:
    t = TV
    shell = M.matte(PLASTIC, 'tv_plastic', 0.48)
    dark = M.matte(TRIM, 'tv_trim', 0.4)
    z0 = STAND['top'] + t['feet']
    zc = z0 + t['h'] / 2
    x_front, x_mid, x_back = t['front'], t['front'] + t['d_front'], t['front'] + t['d_front'] + t['d_back']
    parts = [box('tv_front', (t['d_front'], t['w'], t['h']), ((x_front + x_mid) / 2, t['y'], zc), coll, shell, bevel=0.022, segments=4)]
    parts.append(_frustum('tv_back', x_mid - 0.01, x_back, t['w'] - 0.03, t['h'] - 0.03, 0.26, 0.22, 0.02, t['y'], zc, coll, shell))
    for sy in (-1, 1):
        for sx in (0, 1):
            parts.append(cylinder(f'tv_foot_{sx}_{sy}', 0.012, t['feet'], (x_front + 0.03 + sx * 0.1, t['y'] + sy * 0.16, STAND['top'] + t['feet'] / 2), coll, dark, segs=16))
    sy_c, sz_c = t['y'] + SCREEN_DY, zc + SCREEN_DZ
    # the dark surround the glass sits in
    parts.append(box('tv_bezel', (0.003, SCREEN_W + 0.03, SCREEN_H + 0.03), (x_front - 0.001, sy_c, sz_c), coll, dark, bevel=0.008, segments=3))
    # the speaker: a cloth panel in a thin frame right of the screen (towards -y)
    gy = t['y'] - t['w'] / 2 + 0.035
    parts.append(box('tv_grille_frame', (0.003, 0.058, 0.148), (x_front - 0.001, gy, sz_c + 0.02), coll, dark, bevel=0.004, segments=3))
    parts.append(box('tv_grille_cloth', (0.003, 0.05, 0.14), (x_front - 0.0022, gy, sz_c + 0.02), coll, M.wool('#55575C', 'tv_cloth', 900.0), bevel=0.003, segments=2))
    # two knobs under the speaker, channel and volume, with a pointer line
    for k, turn in enumerate((-35.0, 50.0)):
        ky, kz = gy + (k - 0.5) * 0.026, sz_c - 0.082
        knob = cylinder(f'tv_knob_{k}', 0.0105, 0.012, (0, 0, 0), coll, dark, segs=28, bevel=0.0025)
        knob.matrix_basis = Matrix.Translation(Vector((x_front - 0.006, ky, kz))) @ Matrix.Rotation(math.radians(90), 4, 'Y')
        parts.append(knob)
        ptr = box(f'tv_knob_ptr_{k}', (0.0012, 0.0016, 0.008), (0, 0, 0), coll, M.matte('#E9E4DA', 'tv_knob_mark', 0.5))
        ptr.matrix_basis = Matrix.Translation(Vector((x_front - 0.0122, ky, kz))) @ Matrix.Rotation(math.radians(turn), 4, 'X') @ Matrix.Translation(Vector((0, 0, 0.004)))
        parts.append(ptr)
    led = sphere('crt_led', 0.0032, (x_front - 0.002, gy, sz_c - 0.115), coll_dyn, M.emission('#FF4A3A', 1.5, 'crt_led_glow'), segs=12, rings=8)
    tag(led, dyn='crt_led')
    # rabbit ears
    top = z0 + t['h']
    ax, ay = x_mid + 0.03, t['y'] - 0.04
    chrome = M.metal('#C9CBCF', 'chrome', 0.18)
    parts.append(cylinder('tv_ear_base', 0.034, 0.012, (ax, ay, top + 0.006), coll, dark, segs=36, bevel=0.004))
    parts.append(sphere('tv_ear_dome', 0.026, (ax, ay, top + 0.012), coll, dark, segs=32, rings=16, scale=(1, 1, 0.62)))
    parts.append(sphere('tv_ear_knuckle', 0.0075, (ax, ay, top + 0.03), coll, chrome, segs=18, rings=10))
    for k, (dy, dz, lean) in enumerate(((0.16, 0.25, 0.05), (-0.13, 0.24, 0.07))):
        base = Vector((ax, ay, top + 0.03))
        tip = Vector((ax + lean, ay + dy, top + dz))
        # three telescoping sections, each a little thinner, with a collar where they meet
        for j, (r, f0, f1) in enumerate(((0.0032, 0.0, 0.36), (0.0025, 0.34, 0.7), (0.0019, 0.68, 1.0))):
            a, b = base.lerp(tip, f0), base.lerp(tip, f1)
            parts.append(tube_along(f'tv_ear_{k}_{j}', [tuple(a), tuple(b)], r, coll, chrome, segs=10))
            if j:
                parts.append(sphere(f'tv_ear_collar_{k}_{j}', r + 0.0011, tuple(a), coll, chrome, segs=12, rings=8))
        parts.append(sphere(f'tv_ear_tip_{k}', 0.005, tuple(tip), coll, chrome, segs=14, rings=8))
    # the glass: dark until the console wakes it (the browser paints it)
    glass = M.matte('#1B2221', 'crt_glass', 0.1)
    screen = screen_mesh('crt_screen', coll_dyn, glass, x_front - 0.004, sy_c, sz_c)
    tag(screen, dyn='crt', hit='crt', label='The television')
    for p in parts:
        tag(p, bake=GROUP)
    center = (x_front - 0.004 - BULGE, sy_c, sz_c)
    return {'parts': parts, 'screen': screen, 'center': center, 'top': (x_mid, t['y'], top)}


# ---------------------------------------------------------------- the console

def console(coll, coll_dyn) -> dict:
    c = CONSOLE
    body_mat = M.matte(PLASTIC, 'console_plastic', 0.42)
    dark = M.matte(TRIM, 'console_trim', 0.38)
    z0, h = STAND['top'], c['h']
    ztop = z0 + h
    parts = [box('cn_body', (c['d'], c['w'], h), (c['x'], c['y'], z0 + h / 2), coll, body_mat, bevel=0.012, segments=4)]
    # a navy band along the front, two controller ports in it
    xf = c['x'] - c['d'] / 2
    parts.append(box('cn_band', (0.004, c['w'] - 0.03, 0.016), (xf - 0.0005, c['y'], z0 + 0.022), coll, M.matte('#1D2D3D', 'console_band', 0.4), bevel=0.002, segments=2))
    for k, dy in enumerate((-0.085, -0.045)):
        parts.append(box(f'cn_port_{k}', (0.004, 0.026, 0.009), (xf - 0.002, c['y'] + dy, z0 + 0.022), coll, dark, bevel=0.0015, segments=2))
    # the disc well and its spindle, under the lid
    lx, ly = c['lid_x'], c['lid_y']
    parts.append(cylinder('cn_well', c['lid_r'] - 0.002, 0.0012, (lx, ly, ztop - 0.0004), coll, M.matte('#17181B', 'console_well', 0.5), segs=56))
    parts.append(cylinder('cn_spindle', 0.0072, 0.006, (lx, ly, ztop + 0.0025), coll, M.metal('#9EA2A8', 'spindle', 0.35), segs=20))
    parts.append(_ring('cn_lid_ring', c['lid_r'] + 0.0015, c['lid_r'] + 0.008, 0.004, (lx, ly, ztop), coll, dark))
    # buttons and the open switch, left of the lid (towards +y)
    parts.append(cylinder('cn_power', 0.011, 0.007, (c['x'] - 0.05, c['y'] + 0.1, ztop + 0.0035), coll, M.matte('#E0552F', 'console_power', 0.35), segs=28, bevel=0.002))
    parts.append(cylinder('cn_reset', 0.0085, 0.005, (c['x'] - 0.01, c['y'] + 0.1, ztop + 0.0025), coll, dark, segs=24, bevel=0.0015))
    parts.append(box('cn_open', (0.026, 0.013, 0.005), (c['x'] + 0.05, c['y'] + 0.1, ztop + 0.0025), coll, dark, bevel=0.002, segments=2))
    # the lid: smoked plastic, hinged at the back; the browser lifts it
    lid = cylinder('console_lid', c['lid_r'], 0.01, (lx, ly, ztop + 0.0055), coll_dyn, M.matte('#3A4048', 'console_lid', 0.16), segs=64, bevel=0.003)
    tag(lid, dyn='console_lid')
    led = box('console_led', (0.004, 0.009, 0.004), (xf - 0.0015, c['y'] + 0.1, z0 + 0.042), coll_dyn, M.emission('#38E07A', 0.0, 'console_led_glow'), bevel=0.0012, segments=2)
    tag(led, dyn='console_led')
    for p in parts:
        tag(p, bake=GROUP)
    hinge = (lx + c['lid_r'], ly, ztop + 0.0055)
    slot = (lx, ly, ztop + 0.0002 + DISC_T / 2)
    return {'parts': parts, 'lid': lid, 'led': led, 'hinge': hinge, 'slot': slot, 'top': (c['x'], c['y'], ztop)}


def _ring(name, r0, r1, h, loc, coll, mat, segs=64):
    bm = bmesh.new()
    rings = []
    for r, z in ((r0, 0.0), (r1, 0.0), (r1, h), (r0, h)):
        rings.append([bm.verts.new((r * math.cos(2 * math.pi * i / segs), r * math.sin(2 * math.pi * i / segs), z)) for i in range(segs)])
    for a in range(4):
        A, B = rings[a], rings[(a + 1) % 4]
        for i in range(segs):
            i2 = (i + 1) % segs
            bm.faces.new((A[i], A[i2], B[i2], B[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = mesh_object(name, bm, coll, mat)
    ob.location = loc
    smooth(ob)
    return ob


# ---------------------------------------------------------------- the disc, its case, the pad

def disc(coll_dyn, image) -> bpy.types.Object:
    """A yellow disc: an annulus with a printed face (ArtUV across the disc)."""
    bm = bmesh.new()
    segs = 64
    prof = [(DISC_HOLE, -DISC_T / 2), (DISC_R, -DISC_T / 2), (DISC_R, DISC_T / 2), (DISC_HOLE, DISC_T / 2)]
    rings = [[bm.verts.new((r * math.cos(2 * math.pi * i / segs), r * math.sin(2 * math.pi * i / segs), z)) for i in range(segs)] for r, z in prof]
    for a in range(4):
        A, B = rings[a], rings[(a + 1) % 4]
        for i in range(segs):
            i2 = (i + 1) % segs
            bm.faces.new((A[i], A[i2], B[i2], B[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mat = M.image_diffuse('disc_label', image, 0.45) if image else M.matte('#F2C230', 'disc_yellow', 0.45)
    ob = mesh_object('disc', bm, coll_dyn, mat)
    # the printed face (top) is read the right way up from the room: u along -y, v along -x
    _art_uv_planar(ob, 1, 0, (DISC_R, -DISC_R), (-DISC_R, DISC_R))
    smooth(ob)
    tag(ob, dyn='disc', hit='disc', label='A yellow disc')
    return ob


def disc_case(coll, cover_img) -> tuple[list, tuple]:
    """The disc's case lying open in front of the console: the tray with its hub on the left,
    the cover with its printed insert on the right."""
    c = CASE
    clear = M.matte('#D9DEE2', 'case_clear', 0.12)
    tray_mat = M.matte('#1F2124', 'case_tray', 0.35)
    parts = []
    rot = Matrix.Rotation(c['rot'], 4, 'Z')
    origin = Vector((c['x'], c['y'], STAND['top']))
    tray_c = Vector((0, c['w'] / 2 + 0.002, 0))
    cover_c = Vector((0, -c['w'] / 2 - 0.002, 0))
    tray = box('case_tray', (c['d'], c['w'], c['t']), tray_c + Vector((0, 0, c['t'] / 2)), coll, tray_mat, bevel=0.0015, segments=2)
    hub = cylinder('case_hub', 0.012, 0.004, tray_c + Vector((0, 0, c['t'] + 0.002)), coll, M.matte('#2B2E32', 'case_hub', 0.4), segs=24)
    cover = box('case_cover', (c['d'], c['w'], 0.0035), cover_c + Vector((0, 0, 0.00175)), coll, clear, bevel=0.0012, segments=2)
    parts += [tray, hub, cover]
    if cover_img:
        sheet = box('case_insert', (c['d'] - 0.01, c['w'] - 0.01, 0.0006), cover_c + Vector((0, 0, 0.0038)), coll, M.image_diffuse('case_insert', cover_img, 0.6))
        # the insert reads from the room: its top edge towards the wall (+x), left towards +y
        _art_uv_planar(sheet, 1, 0, ((c['w'] - 0.01) / 2, -(c['d'] - 0.01) / 2), (-(c['w'] - 0.01) / 2, (c['d'] - 0.01) / 2))
        parts.append(sheet)
    for p in parts:
        p.matrix_basis = Matrix.Translation(origin) @ rot @ p.matrix_basis
        tag(p, bake=GROUP)
    rest = origin + rot @ (tray_c + Vector((0, 0, c['t'] + 0.004 + DISC_T / 2 + 0.0001)))
    return parts, tuple(rest)


def controller(coll) -> list:
    """A wired pad lying in front of the television, its cable running to the console."""
    body = M.matte(PLASTIC, 'pad_plastic', 0.42)
    dark = M.matte(TRIM, 'pad_trim', 0.38)
    cx, cy, z = 1.338, -0.6, STAND['top']
    rot = math.radians(8)
    R = Matrix.Rotation(rot, 4, 'Z')
    parts = [box('pad_mid', (0.05, 0.1, 0.02), (0, 0, 0.012), coll, body, bevel=0.009, segments=4)]
    for k, sy in enumerate((-1, 1)):
        parts.append(sphere(f'pad_grip_{k}', 0.03, (-0.008, sy * 0.058, 0.014), coll, body, segs=28, rings=16, scale=(1.05, 1.0, 0.55)))
    # D-pad on the left grip (+y), four buttons on the right (-y), start and select between
    parts.append(box('pad_dx', (0.007, 0.022, 0.004), (-0.006, 0.058, 0.0295), coll, dark, bevel=0.0012, segments=2))
    parts.append(box('pad_dy', (0.022, 0.007, 0.004), (-0.006, 0.058, 0.0295), coll, dark, bevel=0.0012, segments=2))
    for k, (dx, dy, col) in enumerate(((0.009, 0.0, '#C8432B'), (-0.009, 0.0, '#F2C230'), (0.0, 0.009, '#416180'), (0.0, -0.009, '#A9B8A4'))):
        parts.append(cylinder(f'pad_btn_{k}', 0.0042, 0.004, (-0.006 + dx, -0.058 + dy, 0.0295), coll, M.matte(col, f'pad_btn_{k}', 0.3), segs=16))
    for k, dy in enumerate((0.012, -0.012)):
        parts.append(box(f'pad_pill_{k}', (0.006, 0.013, 0.003), (-0.004, dy, 0.0225), coll, dark, bevel=0.0012, segments=2))
    for p in parts:
        p.matrix_basis = Matrix.Translation((cx, cy, z)) @ R @ p.matrix_basis
    # the cable: from the pad's top edge, round in front of the television, into port 1
    start = Vector((cx, cy, z)) + R @ Vector((0.03, 0.0, 0.012))
    port = (CONSOLE['x'] - CONSOLE['d'] / 2 - 0.004, CONSOLE['y'] - 0.085, STAND['top'] + 0.022)
    pts = [tuple(start), (1.382, -0.56, z + 0.004), (1.386, -0.48, z + 0.003), (1.4, -0.425, z + 0.003), (1.43, -0.372, z + 0.006), (port[0] - 0.012, port[1] + 0.004, port[2] - 0.002), port]
    parts.append(tube_along('pad_cable', pts, 0.0021, coll, dark, segs=8))
    for p in parts:
        tag(p, bake=GROUP)
    return parts


# ---------------------------------------------------------------- the football

def football(coll, loc, r) -> bpy.types.Object:
    """A classic 32-panel ball: a truncated icosahedron with the seams inset, blown round."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1.0)
    if len(bm.verts) != 12:   # older/newer conventions for 'subdivisions'
        bm.free()
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=0, radius=1.0)
    bmesh.ops.bevel(bm, geom=list(bm.verts), offset=100.0 / 3.0, offset_type='PERCENT', affect='VERTICES', segments=1)
    for f in bm.faces:
        f.material_index = 1 if len(f.verts) == 5 else 0
    panels = list(bm.faces)
    res = bmesh.ops.inset_individual(bm, faces=panels, thickness=0.035, depth=0.0)
    seams = set(res.get('faces', [])) - set(panels)
    for f in bm.faces:
        if f in seams:
            f.material_index = 2
    bmesh.ops.triangulate(bm, faces=list(bm.faces))
    bmesh.ops.subdivide_edges(bm, edges=list(bm.edges), cuts=2, use_grid_fill=True)
    seam_verts = {v for f in bm.faces if f.material_index == 2 for v in f.verts}
    panel_verts = {v for f in bm.faces if f.material_index != 2 for v in f.verts}
    for v in bm.verts:
        groove = v in seam_verts and v not in panel_verts
        v.co = v.co.normalized() * (r * (0.986 if groove else 1.0))
    ob = mesh_object('football', bm, coll, M.matte('#F4F2EC', 'ball_white', 0.45))
    ob.data.materials.append(M.matte('#1E2024', 'ball_black', 0.45))
    ob.data.materials.append(M.matte('#B9B4AA', 'ball_seam', 0.7))
    ob.location = loc
    ob.rotation_euler = (math.radians(18), math.radians(-24), math.radians(33))
    smooth(ob)
    tag(ob, bake='quests')
    return ob


# ---------------------------------------------------------------- everything

def build(coll, coll_dyn, coll_quests, arts) -> dict:
    oak = M.oak('oak_stand', 'light', 'Y')
    parts = stand(coll, oak)
    for p in parts:
        tag(p, bake=GROUP)
    tv = television(coll, coll_dyn)
    cn = console(coll, coll_dyn)
    case_parts, rest = disc_case(coll, arts.get('disc_cover'))
    d = disc(coll_dyn, arts.get('disc_label'))
    d.location = rest
    d.rotation_euler.z = CASE['rot']
    pad = controller(coll)
    ball = football(coll_quests, (BALL['x'], BALL['y'], BALL['r']), BALL['r'])
    s = STAND
    return {
        'parts': parts + tv['parts'] + cn['parts'] + case_parts + pad + [ball],
        'screen': tv['screen'], 'screen_center': tv['center'], 'screen_size': (SCREEN_W, SCREEN_H),
        'lid_hinge': cn['hinge'], 'disc_slot': cn['slot'], 'disc_rest': rest, 'disc_r': DISC_R,
        'console_top': cn['top'], 'tv_top': tv['top'],
        'stand_center': (s['back'] - s['depth'] / 2, (s['y0'] + s['y1']) / 2, s['top']),
        'ball': (BALL['x'], BALL['y'], BALL['r']),
    }
