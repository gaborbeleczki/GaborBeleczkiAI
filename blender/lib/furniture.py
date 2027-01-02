"""Furniture: oak desk, a paper-cord armchair, a fluted credenza, floating shelves, a wool rug, the
pendant and the desk lamp. Original, generic Nordic shapes.
"""

from __future__ import annotations

import math

import bmesh
import bpy
from mathutils import Matrix, Vector

from . import materials as M
from .room import H, X0
from .util import RNG, add_bevel, box, cylinder, mesh_object, revolve, smooth, sphere, tag, tube_along

DESK = dict(x=-0.1, y=1.75, w=1.5, d=0.7, top=0.75)
SIDEBOARD = dict(x0=X0 + 0.012, depth=0.42, y0=0.12, y1=1.47, z0=0.14, z1=0.64)
SHELF_Z = (1.22, 1.6)
SHELF = dict(depth=0.25, y0=0.16, y1=1.43, t=0.034)
CHAIR = dict(x=0.0, y=1.02, rot=math.radians(160))


def tapered_leg(name, top, bottom_r, top_r, height, coll, mat, tilt=(0.0, 0.0)):
    """A round tapered leg hanging from `top` (x, y, z). tilt = (dx, dy) splay at the foot."""
    prof = [(bottom_r, 0.0), (bottom_r * 1.02, 0.004), (top_r, height)]
    ob = revolve(name, prof, coll, mat, segs=20, cap_bottom=True, cap_top=True)
    ob.location = (top[0] + tilt[0], top[1] + tilt[1], top[2] - height)
    # tilt the leg so its top meets `top`
    dx, dy = -tilt[0], -tilt[1]
    ob.rotation_euler = (math.atan2(dy, height) * -1, math.atan2(dx, height), 0)
    return ob


def group_parent(name, loc, rot_z, coll):
    e = bpy.data.objects.new(name, None)
    e.location = loc
    e.rotation_euler.z = rot_z
    coll.objects.link(e)
    return e


def parent_all(objs, parent):
    for o in objs:
        o.parent = parent


# ------------------------------------------------------------------ desk

def build_desk(coll) -> list:
    d = DESK
    oak = M.oak('oak_desk', 'light', 'X')
    upright = M.oak('oak_upright', 'light', 'Z')
    across = M.oak('oak_across', 'light', 'Y')
    parts = []
    top = box('desk_top', (d['w'], d['d'], 0.03), (d['x'], d['y'], d['top'] - 0.015), coll, oak, bevel=0.006, segments=4)
    parts.append(top)
    # slim apron with a centred drawer
    apron_z = d['top'] - 0.03 - 0.035
    parts.append(box('desk_apron_b', (d['w'] - 0.16, 0.018, 0.07), (d['x'], d['y'] + d['d'] / 2 - 0.06, apron_z), coll, oak, bevel=0.003))
    parts.append(box('desk_apron_l', (0.018, d['d'] - 0.14, 0.07), (d['x'] - d['w'] / 2 + 0.08, d['y'], apron_z), coll, across, bevel=0.003))
    parts.append(box('desk_apron_r', (0.018, d['d'] - 0.14, 0.07), (d['x'] + d['w'] / 2 - 0.08, d['y'], apron_z), coll, across, bevel=0.003))
    parts.append(box('desk_drawer', (0.62, d['d'] - 0.16, 0.07), (d['x'] - 0.12, d['y'], apron_z), coll, oak, bevel=0.004))
    parts.append(box('desk_drawer_pull', (0.16, 0.012, 0.012), (d['x'] - 0.12, d['y'] - d['d'] / 2 + 0.072, apron_z - 0.01), coll, M.oak('oak_dark', 'warm', 'X'), bevel=0.005))
    for sx in (-1, 1):
        for sy in (-1, 1):
            tx = d['x'] + sx * (d['w'] / 2 - 0.085)
            ty = d['y'] + sy * (d['d'] / 2 - 0.075)
            parts.append(tapered_leg(f'desk_leg_{sx}_{sy}', (tx, ty, d['top'] - 0.03), 0.015, 0.022, d['top'] - 0.03, coll, upright, tilt=(sx * 0.025, sy * 0.02)))
    for p in parts:
        tag(p, bake='furniture')
    return parts


# ------------------------------------------------------------------ the armchair

def build_desk_chair(coll) -> dict:
    """An oak armchair with a bent back rail and a seat of woven paper cord (modelled in 3D
    Builds), turned out from the desk as if just left. Returns its parts and the top of its back."""
    from . import pieces as PC
    c = CHAIR
    parts, _, at = PC.place('armchair', (c['x'], c['y'], 0.0), c['rot'], coll)
    for p in parts.values():
        tag(p, bake='furniture')
    return {'parts': parts, 'at': at}


# ------------------------------------------------------------------ storage

def build_sideboard(coll) -> list:
    s = SIDEBOARD
    oak = M.oak('oak_sideboard', 'light', 'Y')
    upright = M.oak('oak_upright', 'light', 'Z')
    parts = []
    x0, x1 = s['x0'], s['x0'] + s['depth']
    cx = (x0 + x1) / 2
    cy = (s['y0'] + s['y1']) / 2
    L = s['y1'] - s['y0']
    hb = s['z1'] - s['z0']
    parts.append(box('sb_top', (s['depth'] + 0.01, L + 0.02, 0.024), (cx + 0.005, cy, s['z1'] - 0.012), coll, oak, bevel=0.005))
    parts.append(box('sb_body', (s['depth'] - 0.03, L, hb - 0.024), (cx - 0.015, cy, s['z0'] + (hb - 0.024) / 2), coll, oak, bevel=0.003))
    # fluted doors on the +x face
    doors = 4
    dw = L / doors
    flutes = 12
    fw = (dw - 0.012) / flutes
    for di in range(doors):
        y_start = s['y0'] + di * dw + 0.006
        for fi in range(flutes):
            y = y_start + fw * (fi + 0.5)
            fl = box(f'sb_flute_{di}_{fi}', (0.018, fw * 0.92, hb - 0.05), (x1 - 0.009, y, s['z0'] + 0.012 + (hb - 0.05) / 2), coll, upright, bevel=fw * 0.42, segments=2)
            parts.append(fl)
    # four short tapered legs
    for yy in (s['y0'] + 0.08, s['y1'] - 0.08):
        for xx in (x0 + 0.06, x1 - 0.06):
            parts.append(tapered_leg(f'sb_leg_{yy:.2f}_{xx:.2f}', (xx, yy, s['z0']), 0.013, 0.02, s['z0'], coll, upright))
    for p in parts:
        tag(p, bake='furniture')
    return parts


def build_shelves(coll) -> list:
    sh = SHELF
    oak = M.oak('oak_shelf', 'light', 'Y')
    parts = []
    for i, z in enumerate(SHELF_Z):
        parts.append(box(f'shelf_{i}', (sh['depth'], sh['y1'] - sh['y0'], sh['t']), (X0 + sh['depth'] / 2, (sh['y0'] + sh['y1']) / 2, z - sh['t'] / 2), coll, oak, bevel=0.004))
    for p in parts:
        tag(p, bake='furniture')
    return parts


def build_rug(coll, center=(-0.05, 1.05), size=(2.1, 1.5), image=None) -> list:
    """The rug under the desk and chair: a photographed wool rug (cream, with a charcoal lattice)
    on a thick pile that lies a little unevenly, with a knotted fringe at both ends."""
    import random
    rnd = random.Random(4)
    nx, ny, pile = 40, 28, 0.016
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('ArtUV')

    def height(u, v):
        e = min(u, 1 - u, v * size[1] / size[0], (1 - v) * size[1] / size[0]) * size[0]   # metres from the edge
        edge = min(1.0, max(0.0, e / 0.018)) ** 0.5
        roll = 0.0022 * math.sin(u * 9.1 + 1.3) * math.sin(v * 6.3 + 0.4) + 0.0016 * math.sin(u * 23 + v * 17)
        return (pile + roll) * (0.35 + 0.65 * edge)

    top = []
    for j in range(ny + 1):
        row = []
        for i in range(nx + 1):
            u, v = i / nx, j / ny
            # tighter spacing towards the edge, so the pile can roll over it
            u = 0.5 + 0.5 * math.copysign(abs(2 * u - 1) ** 0.72, 2 * u - 1)
            v = 0.5 + 0.5 * math.copysign(abs(2 * v - 1) ** 0.72, 2 * v - 1)
            wander = 0.003 * math.sin(v * 21 + u * 3) * (1 if i in (0, nx) else 0), 0.003 * math.sin(u * 17) * (1 if j in (0, ny) else 0)
            row.append((bm.verts.new(((u - 0.5) * size[0] + wander[0], (v - 0.5) * size[1] + wander[1], height(u, v))), (u, v)))
        top.append(row)
    for j in range(ny):
        for i in range(nx):
            q = (top[j][i], top[j][i + 1], top[j + 1][i + 1], top[j + 1][i])
            f = bm.faces.new([a for a, _ in q])
            for lp, (_, c) in zip(f.loops, q):
                lp[uv].uv = c
    rim = [top[0][i] for i in range(nx + 1)] + [top[j][nx] for j in range(1, ny + 1)] + [top[ny][i] for i in range(nx - 1, -1, -1)] + [top[j][0] for j in range(ny - 1, 0, -1)]
    low = [bm.verts.new((a.co.x * 1.0015, a.co.y * 1.0015, 0.0)) for a, _ in rim]
    for k in range(len(rim)):
        k2 = (k + 1) % len(rim)
        f = bm.faces.new((low[k], low[k2], rim[k2][0], rim[k][0]))
        for lp, c in zip(f.loops, (rim[k][1], rim[k2][1], rim[k2][1], rim[k][1])):
            lp[uv].uv = c
    ob = mesh_object('rug', bm, coll, M.image_diffuse('rug_photo', image, 0.97) if image else M.rug())
    ob.location = (center[0], center[1], 0.0)
    smooth(ob)
    # the fringe: bundles of warp, knotted at the edge, each falling its own way
    bm = bmesh.new()
    for side in (-1, 1):
        n = 46
        for k in range(n):
            y = (k + 0.5) / n * size[1] - size[1] / 2
            x = side * size[0] / 2
            L, drift = rnd.uniform(0.045, 0.062), rnd.uniform(-0.016, 0.016)
            bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.0052, matrix=Matrix.Translation((x + side * 0.004, y, 0.0056)))
            for q in range(3):
                off, end = (q - 1) * 0.0034, (q - 1) * rnd.uniform(0.003, 0.008)
                pts = [(x + side * 0.006, y + off, 0.0055, 0.0027), (x + side * (0.006 + L * 0.55), y + off + drift * 0.4 + end * 0.5, 0.0034, 0.0030), (x + side * (0.006 + L * rnd.uniform(0.9, 1.05)), y + off + drift + end, 0.0014, 0.0012)]
                prev = None
                for px, py, pz, r in pts:
                    ring = [bm.verts.new((px, py + r * math.cos(a), max(0.0004, pz + r * math.sin(a)))) for a in (0.0, 1.571, 3.142, 4.712)]
                    if prev:
                        for i in range(4):
                            bm.faces.new((prev[i], prev[(i + 1) % 4], ring[(i + 1) % 4], ring[i]))
                    prev = ring
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    fringe = mesh_object('rug_fringe', bm, coll, M.cord('#E4DAC6', 'rug_fringe'))
    fringe.location = ob.location
    smooth(fringe)
    return [tag(ob, bake='furniture'), tag(fringe, bake='furniture')]


# ------------------------------------------------------------------ lamps

def build_pendant(coll, coll_dyn, loc=(-0.12, 1.66), bottom=1.88) -> dict:
    """A tiered enamel pendant on a brass stem (3D Builds), its opal glass alight in the evening."""
    from . import pieces as PC
    parts, _, at = PC.place('pendant', (loc[0], loc[1], bottom), 0.0, coll, skip=('diffuser',))
    top = bottom + 0.248
    cord = tube_along('pendant_cord', [(loc[0], loc[1], top), (loc[0], loc[1], H - 0.02)], 0.0032, coll, M.finish('#1E1E20', 'cord_black', 0.6))
    rose = revolve('pendant_rose', [(0.0, -0.034), (0.006, -0.034), (0.008, -0.026), (0.03, -0.022), (0.052, -0.012), (0.055, 0.0)], coll, M.finish('#F1EEE7', 'white_enamel', 0.25), loc=(loc[0], loc[1], H), segs=40, cap_bottom=False)
    disc = PC.part('pendant', 'diffuser.stl', 'glass', coll_dyn)
    disc.name = 'pendant_diffuser'
    disc.data.materials.clear()
    disc.data.materials.append(M.emission('#FFE2BC', 1.5, 'pendant_inner'))
    disc.location = (loc[0], loc[1], bottom)
    tag(disc, dyn='emitter', glow='#FFE2BC', strength=1.5)
    group = [*parts.values(), cord, rose]
    for p in group:
        tag(p, bake='furniture')
    for p in (*parts.values(), cord):
        tag(p, sway='pendant')
    return {'parts': group, 'light_pos': (loc[0], loc[1], bottom + 0.09)}


def build_desk_lamp(coll, coll_dyn, base=(-0.77, 2.0), yaw=math.radians(-80)) -> dict:
    """A sprung, two-armed work lamp in white enamel and brass (3D Builds). It stands at the back
    left corner, turned to the front left of the desk, so its head stays clear of the display."""
    from . import pieces as PC
    top = DESK['top']
    parts, _, at = PC.place('desk_lamp', (base[0], base[1], top), yaw, coll, skip=('bulb',))
    bulb = PC.part('desk_lamp', 'bulb.stl', 'glass', coll_dyn)
    bulb.name = 'dl_bulb'
    bulb.data.materials.clear()
    bulb.data.materials.append(M.emission('#FFE6C4', 4.0, 'bulb_warm'))
    bulb.matrix_basis = Matrix.Translation((base[0], base[1], top)) @ Matrix.Rotation(yaw, 4, 'Z')
    tag(bulb, dyn='emitter', glow='#FFE6C4', strength=4.0)
    for p in parts.values():
        tag(p, bake='furniture')
    # the light leaves from just below the bulb, along the shade's axis
    return {'parts': list(parts.values()), 'light_pos': at((300, 0, 372)), 'aim': at((410, 0, 0))}
