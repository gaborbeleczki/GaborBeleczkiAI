"""Atlas space goes where the visitor looks.

A texel on the underside of the sideboard is wasted; on the record player, seen from arm's
length, every one counts. Before packing, each UV island is scaled by how many screen pixels it
covers in the closest of the studio's views (1080 lines tall) from which it can be seen at all,
walked out with rays from every camera position and a few steps around it. Faces nobody sees keep
a small patch, enough for their light to be right.
"""

from __future__ import annotations

import hashlib
import math

import numpy as np
from bpy_extras import mesh_utils
from mathutils import Vector
from mathutils.bvhtree import BVHTree

LINES = 1080
LEAN = 0.14                    # how far the camera drifts with the pointer, in metres, roughly
HIDDEN = 0.16                  # of the group's usual density, for faces nobody sees
PLAIN = 0.62                   # one-coloured paint needs less than wood or print
SHARE = {                      # (by how a material's name starts)
    'plaster': 0.38,           # large even surfaces: their relief is a scan of its own
    'spine_': 1.6, 'keycaps': 1.6,      # small print
}
FILLED = 0.5                   # how full an atlas gets, roughly


def _world(ob):
    me = ob.data
    v = np.zeros(len(me.vertices) * 3)
    me.vertices.foreach_get('co', v)
    m = np.array(ob.matrix_world)
    return v.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]


def _tree(objects):
    verts, polys, at = [], [], 0
    for ob in objects:
        v = _world(ob)
        verts += v.tolist()
        polys += [tuple(i + at for i in p.vertices) for p in ob.data.polygons]
        at += len(v)
    return BVHTree.FromPolygons(verts, polys)


def density(objects, poses, others=()) -> dict[str, np.ndarray]:
    """Pixels per metre each polygon is shown at, at best; 0 where it is never seen."""
    tree = _tree([*objects, *others])
    eyes = []
    for p in poses.values():
        pos, target = Vector(p['pos']), Vector(p['target'])
        ahead = (target - pos)
        far = ahead.length
        ahead.normalize()
        side = ahead.cross(Vector((0, 0, 1))).normalized()
        up = side.cross(ahead)
        w, h = p['fit']
        per_m = LINES / h * far                                    # pixels per metre at one metre
        reach = math.cos(min(1.25, math.atan(max(w, h * 16 / 9) / 2 / far) * 1.25 + .12))
        for dx, dz in ((0, 0), (LEAN, 0), (-LEAN, 0), (0, LEAN), (0, -LEAN)):
            eyes.append((np.array(pos + side * dx + up * dz), np.array(ahead), per_m, reach))
    out = {}
    for ob in objects:
        me = ob.data
        n = len(me.polygons)
        v = _world(ob)
        mid, nrm = np.zeros(n * 3), np.zeros(n * 3)
        me.polygons.foreach_get('normal', nrm)
        nrm = nrm.reshape(-1, 3) @ np.array(ob.matrix_world)[:3, :3].T
        nrm /= np.linalg.norm(nrm, axis=1, keepdims=True) + 1e-12
        # the middle, and for larger faces a few points towards the corners
        probe, owner = [], []
        for i, p in enumerate(me.polygons):
            q = v[list(p.vertices)]
            c = q.mean(0)
            mid[i * 3:i * 3 + 3] = c
            probe.append(c)
            owner.append(i)
            if p.area > .004:
                probe += list(c + (q - c) * .8)
                owner += [i] * len(q)
        probe, owner = np.array(probe), np.array(owner)
        best = np.zeros(n)
        for eye, ahead, per_m, reach in eyes:
            d = eye - probe
            dist = np.linalg.norm(d, axis=1)
            u = d / dist[:, None]
            facing = (u * nrm[owner]).sum(1)
            val = per_m / dist * np.sqrt(np.clip(np.abs(facing), .12, 1))
            ask = (-(u @ ahead) > reach) & (facing > .02) & (val > best[owner] * 1.02)
            for i in np.nonzero(ask)[0]:
                o = owner[i]
                if val[i] <= best[o]:
                    continue
                p = probe[i] + nrm[o] * .0012 + u[i] * .0008
                if tree.ray_cast(Vector(p), Vector(u[i]), float(dist[i]) - .002)[0] is None:
                    best[o] = val[i]
        out[ob.name] = best
    return out


def _area(uv, start, count):
    total = 0.0
    for s, n in zip(start, count):
        q = uv[s:s + n]
        total += abs(np.dot(q[:, 0], np.roll(q[:, 1], -1)) - np.dot(q[:, 1], np.roll(q[:, 0], -1))) / 2
    return total


def _long_axis(q):
    """The direction an island is longest in: the angle whose box is the thinnest."""
    t = np.linspace(0, math.pi, 61)[:-1]
    across = np.ptp(q @ np.stack([-np.sin(t), np.cos(t)]), axis=0)
    return float(t[int(np.argmin(across))])


def canon(ob) -> tuple[str, np.ndarray]:
    """A signature of a mesh's shape, and its corners in an order that depends on the shape alone.

    A modifier may list the same faces in another order from one run to the next. With this order
    an unchanged group can keep the atlas it has all the same (and with it, its bake)."""
    me = ob.data
    v = np.zeros(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get('co', v)
    where, rank = np.unique(np.round(v.reshape(-1, 3) * 1e5).astype(np.int64), axis=0, return_inverse=True)
    vert = np.zeros(len(me.loops), np.int32)
    me.loops.foreach_get('vertex_index', vert)
    rank = rank.reshape(-1)[vert]
    start, count, mat = (np.zeros(len(me.polygons), np.int32) for _ in range(3))
    me.polygons.foreach_get('loop_start', start)
    me.polygons.foreach_get('loop_total', count)
    me.polygons.foreach_get('material_index', mat)
    # (`surfaces.finalize` gives metals a copy of their own, which changes nothing here)
    named = ','.join(x.name.split('.')[0].removesuffix('_bake') if x else '' for x in me.materials)
    h = hashlib.sha1(where.tobytes() + named.encode())
    corners = []
    for n in np.unique(count):
        faces = np.flatnonzero(count == n)
        c = start[faces][:, None] + np.arange(n)
        r = rank[c]
        # each face from its lowest corner (the lowest of all turns, where two corners coincide)
        first = r.argmin(1)
        for f in np.flatnonzero((r == r.min(1)[:, None]).sum(1) > 1):
            first[f] = min(range(n), key=lambda k: tuple(np.roll(r[f], -k)))
        turn = (first[:, None] + np.arange(n)) % n
        c, r = np.take_along_axis(c, turn, 1), np.take_along_axis(r, turn, 1)
        order = np.lexsort([*r.T[::-1], mat[faces]])
        h.update(r[order].tobytes() + mat[faces][order].tobytes())
        corners.append(c[order].reshape(-1))
    return h.hexdigest(), np.concatenate(corners)


def weigh(ob, per_face: np.ndarray, sheets=()):
    """Scale every island of BakeUV by what its faces need (they arrive at one scale)."""
    me = ob.data
    layer = me.uv_layers['BakeUV']
    me.uv_layers.active = layer
    uv = np.zeros(len(me.loops) * 2)
    layer.data.foreach_get('uv', uv)
    uv = uv.reshape(-1, 2)
    area = np.zeros(len(me.polygons))
    me.polygons.foreach_get('area', area)
    start = np.zeros(len(me.polygons), int)
    count = np.zeros(len(me.polygons), int)
    me.polygons.foreach_get('loop_start', start)
    me.polygons.foreach_get('loop_total', count)
    mat = np.zeros(len(me.polygons), int)
    me.polygons.foreach_get('material_index', mat)
    plain = np.array([not (m and any(n.type == 'TEX_IMAGE' and n.image for n in m.node_tree.nodes)) for m in me.materials] or [True])
    names = [m.name.split('.')[0] if m else '' for m in me.materials] or ['']
    seen = per_face > 0
    usual = np.average(per_face[seen], weights=area[seen]) if seen.any() else 1.0
    islands = mesh_utils.mesh_linked_uv_islands(me)
    pieces = []
    for isle in islands:
        f = np.array(isle)
        d, a = per_face[f], area[f] + 1e-12
        top = d.max()
        if top > 0:
            # what most of the seen part of the island is shown at
            s = d > 0
            order = np.argsort(d[s])
            w = np.cumsum(a[s][order]) / a[s].sum()
            need = d[s][order][min(np.searchsorted(w, .7), s.sum() - 1)]
            name = names[mat[f[0]]]
            need *= next((k for start, k in SHARE.items() if name.startswith(start)), PLAIN if plain[mat[f[0]]] else 1.0)
            need = max(need, usual * HIDDEN)
        else:
            need = usual * HIDDEN
        loops = np.concatenate([np.arange(start[i], start[i] + count[i]) for i in isle])
        c = uv[loops].mean(0)
        uv[loops] = c + (uv[loops] - c) * (need / usual)
        size = (need / usual) ** 2 * a.sum()
        pieces.append((loops, size))
    # one long rail must not hold all the others small: whatever would reach across the whole
    # atlas is squeezed along its length, where the grain runs and little changes
    unit = np.sqrt(sum(_area(uv, start[f], count[f]) for f in islands) / sum(s for _, s in pieces))
    limit = .9 * unit * math.sqrt(sum(s for _, s in pieces) / FILLED)
    for loops, _ in pieces:
        q = uv[loops]
        c = q.mean(0)
        if np.ptp(q, axis=0).max() * 1.5 < limit:
            continue
        ang = _long_axis(q - c)
        ax = np.array([math.cos(ang), math.sin(ang)])
        run = (q - c) @ ax
        if np.ptp(run) > limit:
            uv[loops] = q + np.outer(run * (limit / np.ptp(run) - 1), ax)
    layer.data.foreach_set('uv', uv.reshape(-1))
    me.update()
    return usual, len(islands), float(area[~seen].sum() / area.sum())
