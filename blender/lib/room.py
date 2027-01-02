"""Room shell: a herringbone oak floor, plaster walls, a casement window in a deep reveal, a cast-iron
radiator, linen curtains.

A small, focused study (metres, Z up): interior x in [-1.9, 1.7], y in [-1.05, 2.2],
z in [0, 2.75]. The window wall is at y = +2.2 and looks across the Danube.
"""

from __future__ import annotations

import math

import bmesh
import bpy
from mathutils import Vector

from . import materials as M
from .util import box, cylinder, mesh_object, revolve, smooth, smooth_by_angle, sphere, tag, tube_along

X0, X1 = -1.9, 1.7
Y0, Y1 = -1.05, 2.2
H = 2.75
WIN_X0, WIN_X1 = -1.2, 1.2
WIN_Z0, WIN_Z1 = 0.86, 2.42
REVEAL = 0.24  # wall depth at the window
GLASS_Y = Y1 + REVEAL - 0.05


def quad(bm, a, b, c, d):
    vs = [bm.verts.new(p) for p in (a, b, c, d)]
    return bm.faces.new(vs)


def build_shell(coll_floor, coll_walls) -> dict:
    out = {}
    # Floor
    bm = bmesh.new()
    quad(bm, (X0, Y0, 0), (X1, Y0, 0), (X1, Y1, 0), (X0, Y1, 0))
    # floor continues into the window reveal under the sill wall? no: wall starts at Y1
    out['floor'] = tag(mesh_object('floor', bm, coll_floor, M.oak_floor()), bake='floor')

    # Walls + ceiling (single-sided, facing inward), front wall split around the window.
    wall_mat = M.plaster()
    bm = bmesh.new()
    # left wall (x = X0), normal +x
    quad(bm, (X0, Y1, 0), (X0, Y0, 0), (X0, Y0, H), (X0, Y1, H))
    # right wall (x = X1), normal -x
    quad(bm, (X1, Y0, 0), (X1, Y1, 0), (X1, Y1, H), (X1, Y0, H))
    # back wall (y = Y0), normal +y
    quad(bm, (X0, Y0, 0), (X1, Y0, 0), (X1, Y0, H), (X0, Y0, H))
    # front wall (y = Y1), normal -y, four pieces around the opening
    quad(bm, (X1, Y1, 0), (X0, Y1, 0), (X0, Y1, WIN_Z0), (X1, Y1, WIN_Z0))  # below
    quad(bm, (X1, Y1, WIN_Z1), (X0, Y1, WIN_Z1), (X0, Y1, H), (X1, Y1, H))  # above
    quad(bm, (WIN_X0, Y1, WIN_Z0), (X0, Y1, WIN_Z0), (X0, Y1, WIN_Z1), (WIN_X0, Y1, WIN_Z1))  # left
    quad(bm, (X1, Y1, WIN_Z0), (WIN_X1, Y1, WIN_Z0), (WIN_X1, Y1, WIN_Z1), (X1, Y1, WIN_Z1))  # right
    # window reveal (top, left, right); the bottom is the sill
    yr = Y1 + REVEAL
    quad(bm, (WIN_X0, Y1, WIN_Z1), (WIN_X1, Y1, WIN_Z1), (WIN_X1, yr, WIN_Z1), (WIN_X0, yr, WIN_Z1))
    quad(bm, (WIN_X0, yr, WIN_Z0), (WIN_X0, Y1, WIN_Z0), (WIN_X0, Y1, WIN_Z1), (WIN_X0, yr, WIN_Z1))
    quad(bm, (WIN_X1, Y1, WIN_Z0), (WIN_X1, yr, WIN_Z0), (WIN_X1, yr, WIN_Z1), (WIN_X1, Y1, WIN_Z1))
    walls = mesh_object('walls', bm, coll_walls, wall_mat)
    bmesh_fix_normals(walls, inward=True)
    out['walls'] = tag(walls, bake='walls')

    # Ceiling (slightly warmer white)
    bm = bmesh.new()
    quad(bm, (X0, Y0, H), (X0, Y1, H), (X1, Y1, H), (X1, Y0, H))
    out['ceiling'] = tag(mesh_object('ceiling', bm, coll_walls, M.plaster('#F1EEE9', 'ceiling')), bake='walls')

    trim = M.paint('#F4F1EB', 'trim', 0.5)
    # Deep painted sill, protruding 6 cm into the room, half a millimetre proud of the wall's top
    # edge inside it (level with each other, the two fought over pixels: a row of dark dots).
    out['sill'] = tag(box('sill', (WIN_X1 - WIN_X0 + 0.1, REVEAL + 0.06, 0.035), (0, Y1 + REVEAL / 2 - 0.03, WIN_Z0 - 0.0170), coll_walls, trim, bevel=0.006), bake='walls')

    # A casement window near the outer face of the reveal: a slim fixed frame, and in every
    # opening a sash with a flat face, a chamfered glazing bead and a shadow gap around it.
    parts = [sweep_frame('win_frame', WIN_X0, WIN_X1, WIN_Z0, WIN_Z1, GLASS_Y, [(0.0, -0.05), (FRAME_W - 0.003, -0.05), (FRAME_W, -0.047), (FRAME_W, 0.035)], coll_walls, trim)]
    w = WIN_X1 - WIN_X0
    xs = [WIN_X0 + w * i / 3 for i in range(4)]
    zs = [WIN_Z0, TRANSOM_Z, WIN_Z1]
    m = MULLION / 2
    for i in (1, 2):
        parts.append(box(f'mullion_{i}', (MULLION, 0.08, WIN_Z1 - WIN_Z0), (xs[i], GLASS_Y - 0.004, (WIN_Z0 + WIN_Z1) / 2), coll_walls, trim, bevel=0.002, segments=2))
    parts.append(box('transom', (w, 0.088, MULLION + 0.006), (0, GLASS_Y - 0.008, TRANSOM_Z), coll_walls, trim, bevel=0.003, segments=2))
    g = 0.0015
    for i in range(3):
        for j in range(2):
            xa = xs[i] + (FRAME_W if i == 0 else m) + g
            xb = xs[i + 1] - (FRAME_W if i == 2 else m) - g
            za = zs[j] + (FRAME_W if j == 0 else m + 0.003) + g
            zb = zs[j + 1] - (FRAME_W if j == 1 else m + 0.003) - g
            prof = [(0.0, -0.02), (0.0, -0.0345), (0.0025, -0.037), (0.0155, -0.037), (0.0175, -0.0355), (0.0185, -0.031), (SASH_W - 0.0005, -0.0215), (SASH_W, -0.02), (SASH_W, 0.03)]
            parts.append(sweep_frame(f'sash_{i}_{j}', xa, xb, za, zb, GLASS_Y, prof, coll_walls, trim))
    # brass olive handles on the middle sash's neighbours, where old Budapest windows have them
    brass = M.finish('#B8955A', 'brass_window', 0.35)
    for i, x in enumerate(HANDLE_X):
        parts += olive_handle(f'handle_{i}', (x, GLASS_Y - 0.037, HANDLE_Z), coll_walls, brass)
    for p in parts:
        tag(p, bake='walls')
    out['frame_parts'] = parts

    # A moulded skirting board all the way round, mitred in the corners.
    sk = sweep_plan('skirting', X0, X1, Y0, Y1, [(0.0, SKIRT_H), (0.0045, SKIRT_H), (0.0070, SKIRT_H - 0.0025), (0.0078, SKIRT_H - 0.008), (0.0102, SKIRT_H - 0.0125), (0.0150, SKIRT_H - 0.0165), (0.0168, SKIRT_H - 0.022), (0.0168, 0.0)], coll_walls, trim)
    tag(sk, bake='walls')

    # Linen curtains on a black rod, drawn back to the sides.
    iron = M.finish('#2B2B2D', 'black_iron', 0.45)
    rod_y, rod_z = Y1 - 0.095, WIN_Z1 + 0.165
    hardware = [tube_along('curtain_rod', [(WIN_X0 - 0.46, rod_y, rod_z), (WIN_X1 + 0.46, rod_y, rod_z)], 0.0105, coll_walls, iron, segs=14)]
    for sx, x in ((-1, WIN_X0 - 0.46), (1, WIN_X1 + 0.46)):
        hardware.append(sphere(f'rod_end_{sx}', 0.019, (x, rod_y, rod_z), coll_walls, iron, segs=18, rings=12))
        hardware.append(tube_along(f'rod_bracket_{sx}', [(x - sx * 0.035, rod_y, rod_z - 0.008), (x - sx * 0.035, Y1, rod_z - 0.03)], 0.006, coll_walls, iron, segs=8))
    for side, (xa, xb) in enumerate(((WIN_X0 - 0.41, WIN_X0 + 0.055), (WIN_X1 - 0.055, WIN_X1 + 0.41))):
        cu, tops = curtain(f"curtain_{'lr'[side]}", xa, xb, coll_walls, seed=3 + side * 8)
        out.setdefault('curtains', []).append(cu)
        for k, x in enumerate(tops):
            hardware.append(_curtain_ring(f'ring_{side}_{k}', (x, rod_y, rod_z - 0.006), coll_walls, iron))
    for p in hardware:
        tag(p, bake='walls')
    return out


# ---------------------------------------------------------------- joinery

FRAME_W, MULLION, SASH_W = 0.022, 0.018, 0.026
TRANSOM_Z = WIN_Z1 - 0.42
SKIRT_H = 0.118
HANDLE_Z = WIN_Z0 + 0.59
HANDLE_X = (WIN_X0 + (WIN_X1 - WIN_X0) / 3 - 0.019, WIN_X1 - (WIN_X1 - WIN_X0) / 3 + 0.019)


def clear_panes() -> list:
    """The six panes of clear glass as (x0, z0, x1, z1), less what the curtains cover: where the
    sun gets in. The browser draws the beams in the air from these."""
    w = (WIN_X1 - WIN_X0) / 3
    m = MULLION / 2 + SASH_W
    cover = 0.055
    out = []
    for za, zb in ((WIN_Z0 + FRAME_W + SASH_W, TRANSOM_Z - m), (TRANSOM_Z + m, WIN_Z1 - FRAME_W - SASH_W)):
        for i in range(3):
            xa = WIN_X0 + w * i + (max(cover, FRAME_W + SASH_W) if i == 0 else m)
            xb = WIN_X0 + w * (i + 1) - (max(cover, FRAME_W + SASH_W) if i == 2 else m)
            out.append((xa, za, xb, zb))
    return out


def sweep_frame(name, xa, xb, za, zb, y, profile, coll, mat):
    """Run a profile of (inset, depth) points round a rectangle standing in the XZ plane."""
    bm = bmesh.new()
    rings = [[bm.verts.new(p) for p in ((xa + d, y + dy, za + d), (xb - d, y + dy, za + d), (xb - d, y + dy, zb - d), (xa + d, y + dy, zb - d))] for d, dy in profile]
    return _ring_skin(name, bm, rings, coll, mat)


def sweep_plan(name, xa, xb, ya, yb, profile, coll, mat):
    """Run a profile of (distance from the wall, height) points round a rectangular room."""
    bm = bmesh.new()
    rings = [[bm.verts.new(p) for p in ((xa + d, ya + d, z), (xb - d, ya + d, z), (xb - d, yb - d, z), (xa + d, yb - d, z))] for d, z in profile]
    return _ring_skin(name, bm, rings, coll, mat)


def _ring_skin(name, bm, rings, coll, mat):
    for a, b in zip(rings, rings[1:]):
        for i in range(4):
            j = (i + 1) % 4
            bm.faces.new((a[i], a[j], b[j], b[i]))
    ob = mesh_object(name, bm, coll, mat)
    # the first ring lies on the wall: everything must face away from it, into the room
    me = ob.data
    c = Vector((0, 0.6, 1.3))
    me.calc_loop_triangles()
    if sum((c - p.center).dot(p.normal) * p.area for p in me.polygons) < 0:
        me.flip_normals()
    smooth_by_angle(ob, 28)
    return ob


def olive_handle(name, pos, coll, mat) -> list:
    """A turned brass olive on a short neck and an oval rosette."""
    x, y, z = pos
    rose = revolve(f'{name}_rose', [(0.0, 0.0), (0.0125, 0.0), (0.0128, 0.0015), (0.0105, 0.004), (0.006, 0.0052), (0.0045, 0.008), (0.0042, 0.022)], coll, mat, segs=24, cap_bottom=False)
    rose.rotation_euler.x = math.radians(90)
    rose.location = (x, y, z)
    ol = revolve(f'{name}_olive', [(0.0, -0.027), (0.0055, -0.0255), (0.0085, -0.020), (0.0098, -0.010), (0.0088, -0.003), (0.0088, 0.003), (0.0098, 0.010), (0.0085, 0.020), (0.0055, 0.0255), (0.0, 0.027)], coll, mat, segs=22, cap_bottom=False)
    ol.rotation_euler = (0.0, math.radians(90), 0.0)
    ol.location = (x, y - 0.028, z)
    return [rose, ol]


def radiator(coll, x0=-0.80, x1=0.36, y=Y1 - 0.078, z0=0.085, h=0.55) -> list:
    """A cast-iron column radiator under the window, painted many times over."""
    paint = M.finish('#E9E5DB', 'radiator_enamel', 0.35)
    brass = M.finish('#B8955A', 'brass_window', 0.35)
    parts = []
    pitch = 0.058
    n = int(round((x1 - x0) / pitch))
    ry, rc = 0.040, 0.026
    # one section: a rounded loop, elliptical in section, front column and back column
    loop = []
    for cy, cz, a0 in ((-ry + rc, rc, 180), (ry - rc, rc, 270), (ry - rc, h - rc, 0), (-ry + rc, h - rc, 90)):
        for k in range(4):
            a = math.radians(a0 + 90 * k / 3)
            loop.append((cy + rc * math.cos(a), cz + rc * math.sin(a)))
    m = len(loop)
    for i in range(n):
        cx = x0 + pitch * (i + 0.5)
        bm = bmesh.new()
        rows = []
        for k in range(m):
            py, pz = loop[k]
            ty, tz = loop[(k + 1) % m][0] - loop[k - 1][0], loop[(k + 1) % m][1] - loop[k - 1][1]
            L = math.hypot(ty, tz)
            ny, nz = tz / L, -ty / L
            rows.append([bm.verts.new((cx + 0.0245 * math.cos(b), y + py + ny * 0.0145 * math.sin(b), z0 + pz + nz * 0.0145 * math.sin(b))) for b in [2 * math.pi * q / 10 for q in range(10)]])
        for k in range(m):
            a, b = rows[k], rows[(k + 1) % m]
            for q in range(10):
                r = (q + 1) % 10
                bm.faces.new((a[q], a[r], b[r], b[q]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        ob = mesh_object(f'rad_{i}', bm, coll, paint)
        smooth(ob)
        parts.append(ob)
    xa, xb = x0 + 0.012, x0 + pitch * n - 0.012
    for z in (z0 + 0.03, z0 + h - 0.03):                                # the hubs the sections share
        parts.append(tube_along(f'rad_hub_{z:.2f}', [(xa, y, z), (xb, y, z)], 0.021, coll, paint, segs=14))
    for x in (x0 + pitch * 0.5, xb - pitch * 0.3):
        for yy in (y - 0.022, y + 0.022):
            parts.append(cylinder(f'rad_foot_{x:.2f}_{yy:.2f}', 0.012, z0, (x, yy, z0 / 2), coll, paint, segs=12, r_top=0.009))
    # the valve: union nut, body, thermostat head; the pipe goes down into the floor
    vx, vz = xb + 0.012, z0 + 0.03
    parts.append(cylinder('rad_union', 0.0155, 0.022, (vx + 0.008, y, vz), coll, brass, segs=6))
    parts[-1].rotation_euler.y = math.radians(90)
    parts.append(tube_along('rad_valve', [(vx, y, vz), (vx + 0.045, y, vz)], 0.0095, coll, brass, segs=14))
    parts.append(tube_along('rad_pipe', [(vx + 0.045, y, vz + 0.006), (vx + 0.045, y, 0.0)], 0.0088, coll, paint, segs=12))
    parts.append(cylinder('rad_collar', 0.021, 0.006, (vx + 0.045, y, 0.003), coll, paint, segs=24))
    head = revolve('rad_head', [(0.0, 0.0), (0.012, 0.0), (0.0165, 0.006), (0.0185, 0.014), (0.0185, 0.046), (0.0165, 0.053), (0.0, 0.055)], coll, M.finish('#F2F0EA', 'valve_white', 0.4), segs=24)
    head.rotation_euler.x = math.radians(90)
    head.location = (vx + 0.045, y - 0.008, vz)
    parts.append(head)
    for p in parts:
        tag(p, bake='walls')
    return parts


# ---------------------------------------------------------------- linen

def _curtain_ring(name, loc, coll, mat):
    bm = bmesh.new()
    R, r, nu, nv = 0.0165, 0.0022, 14, 5
    vs = [[bm.verts.new((r * math.sin(2 * math.pi * j / nv), (R + r * math.cos(2 * math.pi * j / nv)) * math.cos(2 * math.pi * i / nu), (R + r * math.cos(2 * math.pi * j / nv)) * math.sin(2 * math.pi * i / nu))) for j in range(nv)] for i in range(nu)]
    for i in range(nu):
        for j in range(nv):
            bm.faces.new((vs[i][j], vs[(i + 1) % nu][j], vs[(i + 1) % nu][(j + 1) % nv], vs[i][(j + 1) % nv]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = mesh_object(name, bm, coll, mat)
    ob.location = loc
    smooth(ob)
    return ob


def curtain(name: str, xa: float, xb: float, coll, seed: int = 1):
    """A washed-linen curtain, pleated at the heading and falling into loose, uneven folds that
    just touch the floor. ArtUV is in metres of cloth, so the weave keeps its size in the folds.
    Returns the object and where the rings go."""
    import random
    rnd = random.Random(seed)
    folds = 8
    nx, nz = folds * 12, 22
    top, bottom = WIN_Z1 + 0.142, 0.004
    y0 = Y1 - 0.095
    # fold centres wander, and so do their depths; both fade to an even pleat at the heading
    width = [1 + rnd.uniform(-0.34, 0.34) for _ in range(folds)]
    total = sum(width)
    edges = [0.0]
    for w in width:
        edges.append(edges[-1] + w / total)
    depth = [rnd.uniform(0.72, 1.25) for _ in range(folds)]
    lean = [rnd.uniform(-0.016, 0.016) for _ in range(folds)]
    wob = [rnd.uniform(0, 6.28) for _ in range(folds)]
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('ArtUV')
    grid, coords = [], []
    for j in range(nz + 1):
        t = (j / nz)
        drop = 1 - t                                     # 0 at the heading, 1 at the hem
        z = top + (bottom - top) * drop
        row, run = [], []
        px = py = None
        acc = 0.0
        for i in range(nx + 1):
            s = i / nx
            f = min(int(s * folds), folds - 1)
            u = s * folds - f                            # within the fold
            even = s
            loose = edges[f] + (edges[f + 1] - edges[f]) * u
            k = min(1.0, drop * 2.2) ** 0.8
            x = xa + (xb - xa) * (even + (loose - even) * k)
            ph = 2 * math.pi * u
            amp = 0.020 + 0.030 * k * depth[f] * (0.75 + 0.35 * drop)
            # a soft S rather than a sine: linen stands in rounded pipes
            sway = math.sin(ph) + 0.16 * math.sin(2 * ph + wob[f]) * k
            yy = y0 + amp * sway + 0.006 * k * math.sin(drop * 5.0 + wob[f])
            x += (lean[f] * drop + 0.011 * math.sin(2 * ph) * k) * (1 if 0 < i < nx else 0.4)
            if drop > 0.93:                              # the hem breaks on the floor
                yy -= (drop - 0.93) * 0.30 * (0.5 + 0.5 * math.sin(wob[f] + ph))
            yy = min(yy, Y1 - 0.012)
            if px is not None:
                acc += math.hypot(x - px, yy - py)
            px, py = x, yy
            row.append(bm.verts.new((x, yy, z)))
            run.append((acc, top - z))
        grid.append(row)
        coords.append(run)
    for j in range(nz):
        for i in range(nx):
            q = ((j, i), (j, i + 1), (j + 1, i + 1), (j + 1, i))
            fc = bm.faces.new([grid[a][b] for a, b in q])
            for lp, (a, b) in zip(fc.loops, q):
                lp[uv].uv = coords[a][b]
    ob = mesh_object(name, bm, coll, M.linen())
    if sum(p.normal.y * p.area for p in ob.data.polygons) > 0:
        ob.data.flip_normals()                           # the room side is the front
    smooth(ob)
    rings = [xa + (xb - xa) * (i + 0.25) / folds for i in range(folds)]
    return tag(ob, bake='walls'), rings


def bmesh_fix_normals(ob, inward=True):
    """Make faces point into the room (towards the centre of the box)."""
    me = ob.data
    center = Vector(((X0 + X1) / 2, (Y0 + Y1) / 2, H / 2))
    bm = bmesh.new()
    bm.from_mesh(me)
    for f in bm.faces:
        to_c = center - f.calc_center_median()
        if (f.normal.dot(to_c) < 0) == inward:
            f.normal_flip()
    bm.to_mesh(me)
    bm.free()
