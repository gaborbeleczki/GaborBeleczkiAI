"""Plants, leaf by leaf: a rubber plant in the corner, a coin plant and eucalyptus on the sill,
and pelargoniums in the balcony boxes.

A leaf is a small grid that bends along its length, folds along its midrib and ripples at the
edge; its veins are drawn by the material from the leaf's own UVs (u along, v across, and a whole
number added to u so every leaf can have a tone of its own).
"""

from __future__ import annotations

import math
import random

import bmesh
import bpy
from mathutils import Matrix, Quaternion, Vector

from . import materials as M
from .util import mesh_object, revolve, smooth, tag, tube_along

RND = random.Random(21)


class Foliage:
    """Collects leaves into one mesh. (`rnd`: chance of its own, so that changing this plant leaves
    the ones built after it, and their bakes, as they were.)"""

    def __init__(self, rnd=RND):
        self.rnd = rnd
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new('ArtUV')
        self.n = 0

    def leaf(self, base, d, up, length, width, segs=8, half=2, droop=0.5, fold=0.25, ripple=0.0, belly=0.85, blunt=0.8):
        """Grow a leaf from `base` along `d`. droop: how far it turns down (radians) over its
        length; fold: how steeply the halves rise from the midrib; belly < 1 puts the widest
        part nearer the stalk; blunt < 1 makes a fuller outline."""
        d = Vector(d).normalized()
        side = d.cross(Vector(up))
        if side.length < 1e-3:
            side = d.cross(Vector((1, 0, 0)))
        side.normalize()
        p = Vector(base)
        phase = self.rnd.uniform(0, 6.28)
        k = self.n * 2 + 1
        rows, uvs = [], []
        for i in range(segs + 1):
            t = i / segs
            turn = Quaternion(side, -droop * t * t)
            dn = turn @ d
            nrm = side.cross(dn).normalized()
            w = width / 2 * max(0.0, math.sin(math.pi * t ** belly)) ** blunt
            row, ruv = [], []
            for j in range(-half, half + 1):
                v = j / half
                if (i == 0 or i == segs) and j != 0:
                    row.append(None)
                    ruv.append(None)
                    continue
                lift = fold * w * abs(v) ** 1.4 + ripple * width * math.sin(t * 17 + phase + v) * abs(v) ** 2
                row.append(self.bm.verts.new(p + side * (w * v) + nrm * lift))
                ruv.append((k + t * .98 + .01, .5 + v * .48))
            rows.append(row)
            uvs.append(ruv)
            p = p + dn * (length / segs)
        for i in range(segs):
            for j in range(2 * half):
                a = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
                q = []
                for (r, c) in a:
                    if rows[r][c] is None:
                        c = half
                    if (r, c) not in q:
                        q.append((r, c))
                if len(q) < 3:
                    continue
                f = self.bm.faces.new([rows[r][c] for r, c in q])
                for lp, (r, c) in zip(f.loops, q):
                    lp[self.uv].uv = uvs[r][c]
        self.n += 1

    def disc(self, centre, nrm, r, spokes=9, cup=0.25, scallop=0.0, lobes=5, pleat=0.0):
        """A round leaf held at its middle (coin plant, pelargonium). `scallop`: how deep the edge is
        cut into lobes; `pleat`: how much it folds between them."""
        n = Vector(nrm).normalized()
        x = n.orthogonal().normalized()
        y = n.cross(x)
        c = Vector(centre)
        a0 = self.rnd.uniform(0, 6.28)
        k = self.n * 2 + 1
        mid = self.bm.verts.new(c)
        rim = []
        for i in range(spokes):
            a = a0 + 2 * math.pi * i / spokes
            lobe = math.cos(a * lobes)
            rr = r * (1 + scallop * lobe) * self.rnd.uniform(.95, 1.04)
            rim.append((self.bm.verts.new(c + (x * math.cos(a) + y * math.sin(a)) * rr + n * (r * (cup * (1 + .5 * math.sin(a * 2 + a0)) + pleat * lobe))),
                        (k + .5 + .46 * math.cos(a), .5 + .46 * math.sin(a))))
        for i in range(spokes):
            (va, ua), (vb, ub) = rim[i], rim[(i + 1) % spokes]
            f = self.bm.faces.new((mid, va, vb))
            for lp, u in zip(f.loops, ((k + .5, .5), ua, ub)):
                lp[self.uv].uv = u
        self.n += 1

    def done(self, name, coll, mat):
        ob = mesh_object(name, self.bm, coll, mat)
        smooth(ob)
        return ob


@M.cached
def leaf_material(name: str, dark: str, light: str, vein: str, veins: float = 15.0, slant: float = 0.5, rough: float = 0.4, zone: bool = False) -> bpy.types.Material:
    """Leaf green with a pale midrib and side veins; `zone` draws the dark ring of a pelargonium."""
    m, nt, b = M._new(name)
    uvn = nt.nodes.new('ShaderNodeUVMap')
    uvn.uv_map = M.ART_UV
    u, v, _ = M._xyz(nt, uvn.outputs['UV'])
    k, t = (u * .5).floor(), (u * .5).fract() * 2 - 1
    a = ((v - .5) * 2).abs()
    noise = M._noise(nt, M._coord(nt), scale=26.0, detail=3.0)
    own = k.rand(1)
    tone = M._mix(nt, M.hex_rgb(dark), M.hex_rgb(light), (own * .55 + M._E(nt, noise.outputs['Fac']) * .45).v)
    if zone:
        du, dv = t - .5, v - .5
        r = (du * du + dv * dv)._op('SQRT') * 2
        ring = ((r - .58).abs() * -7 + 1).max(0)
        tone = M._mix(nt, tone, M.hex_rgb('#3E4A2C'), (ring * .55).v)
        lines = (((dv._op('ARCTAN2', du)) * 1.114).fract() * 2 - 1).abs()
        rib = ((lines - .9) * 10).max(0) * r
    else:
        mid = (a * -26 + 1).max(0)
        s = (((t - a * slant * .28) * veins).fract() * 2 - 1).abs()
        rib = mid.max(((s - .86) * 7).max(0) * .42 * (a * -1 + 1.05))
    col = M._mix(nt, tone, M.hex_rgb(vein), rib.min(1).v)
    M._link(nt, col, b.inputs['Base Color'])
    M.set_in(b, 'Roughness', rough)
    through(nt, b, col, .3)
    return m


def petal_material(name: str, dark: str, light: str) -> bpy.types.Material:
    """Petals: every floret its own red, deeper at the throat, with fine veins running outwards.
    Light passes them almost freely, so a head of flowers glows instead of shading itself black."""
    m, nt, b = M._new(name)
    uvn = nt.nodes.new('ShaderNodeUVMap')
    uvn.uv_map = M.ART_UV
    u, v, _ = M._xyz(nt, uvn.outputs['UV'])
    k, t = (u * .5).floor(), (u * .5).fract() * 2 - 1
    du, dv = t - .5, v - .5
    r = (du * du + dv * dv)._op('SQRT') * 2.2
    veins = ((dv._op('ARCTAN2', du) * 5.6).fract() * 2 - 1).abs()
    tone = M._mix(nt, M.hex_rgb(dark), M.hex_rgb(light), (k.rand(1) * .6 + r * .4).v)
    tone = M._mix(nt, tone, M.hex_rgb('#7E0F12'), ((r * -3.2 + 1).max(0) * .8 + veins * r * .16).min(1).v)
    M._link(nt, tone, b.inputs['Base Color'])
    M.set_in(b, 'Roughness', .8)
    through(nt, b, tone, .45)
    out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
    lit = out.inputs['Surface'].links[0].from_socket
    clear, path, mix = nt.nodes.new('ShaderNodeBsdfTransparent'), nt.nodes.new('ShaderNodeLightPath'), nt.nodes.new('ShaderNodeMixShader')
    shade = nt.nodes.new('ShaderNodeMath')
    shade.operation = 'MULTIPLY'
    shade.inputs[1].default_value = .8
    nt.links.new(path.outputs['Is Shadow Ray'], shade.inputs[0])
    nt.links.new(shade.outputs[0], mix.inputs[0])
    nt.links.new(lit, mix.inputs[1])
    nt.links.new(clear.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs['Surface'])
    return m


def through(nt, bsdf, colour, amount):
    """Let light from behind shine through thin things: leaves, paper, sheer cloth."""
    out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
    tr = nt.nodes.new('ShaderNodeBsdfTranslucent')
    if isinstance(colour, tuple):
        tr.inputs['Color'].default_value = colour
    else:
        nt.links.new(colour, tr.inputs['Color'])
    mix = nt.nodes.new('ShaderNodeMixShader')
    mix.inputs[0].default_value = amount
    nt.links.new(bsdf.outputs[0], mix.inputs[1])
    nt.links.new(tr.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs['Surface'])


def bark(name='bark', color='#7A6552'):
    return M.cord(color, name)


def rubber_plant(coll, loc=(-1.55, 1.84)) -> list:
    """A rubber plant (Ficus elastica) in a pale fluted pot: three stems, leaves set in a spiral,
    upright and folded at the top, heavy and hanging lower down, a red sheath on every tip."""
    parts = [revolve('big_pot', [(0.0, 0.0), (0.155, 0.0), (0.168, 0.012), (0.196, 0.20), (0.208, 0.335), (0.212, 0.345), (0.212, 0.362), (0.204, 0.368), (0.19, 0.362), (0.187, 0.325), (0.0, 0.325)],
                     coll, M.ceramic('#E4DED3', 'ceramic_pale', 0.55), loc=(loc[0], loc[1], 0), segs=64, cap_bottom=True)]
    soil = revolve('big_soil', [(0.0, 0.338), (0.08, 0.336), (0.15, 0.331), (0.19, 0.326)], coll, M.cord('#3B2D23', 'soil'), loc=(loc[0], loc[1], 0), segs=28, cap_bottom=False)
    parts.append(soil)
    fol = Foliage()
    stalk, tips = M.leaf('#7C8A4E', 'petiole'), M.finish('#8C3B2C', 'sheath', 0.5)
    stems = [
        [(0.01, 0.0, .32), (0.025, 0.012, .80), (0.045, -0.015, 1.30), (0.055, 0.0, 1.78)],
        [(-0.03, 0.02, .32), (-0.055, 0.045, .72), (-0.115, 0.06, 1.12), (-0.165, 0.05, 1.46)],
        [(0.035, -0.02, .32), (0.06, -0.045, .64), (0.13, -0.075, .95), (0.195, -0.10, 1.20)],
    ]
    for si, st in enumerate(stems):
        pts = [Vector((loc[0] + x, loc[1] + y, z)) for x, y, z in st]
        parts.append(tube_along(f'big_stem_{si}', [tuple(p) for p in pts], 0.0115 - si * 0.0015, coll, bark(), segs=10))
        n = (25, 20, 16)[si]
        for k in range(n):
            t = .16 + .84 * (k / (n - 1)) ** .9
            seg = min(int(t * 3), 2)
            p = pts[seg].lerp(pts[seg + 1], t * 3 - seg)
            a = k * 2.39996 + si * 1.3
            lean = math.radians(18 + 62 * (1 - t) ** .6 + RND.uniform(-7, 9))      # from upright
            out = Vector((math.cos(a) * math.sin(lean), math.sin(a) * math.sin(lean), math.cos(lean)))
            L = RND.uniform(.225, .30) * (1 - .38 * max(0.0, t - .8) / .2)
            q = p + out * .035
            parts.append(tube_along(f'petiole_{si}_{k}', [tuple(p), tuple(q + out * .006)], .0026, coll, stalk, segs=5))
            fol.leaf(q, out, (0, 0, 1), L, L * RND.uniform(.50, .58), segs=8, half=2, droop=RND.uniform(.5, .95) + .35 * (1 - t), fold=.22, ripple=.010, belly=.92, blunt=.74)
        top = pts[-1]
        parts.append(tube_along(f'sheath_{si}', [tuple(top), tuple(top + Vector((.004, 0, .05)))], .0042, coll, tips, segs=7))
    leaves = fol.done('big_leaves', coll, leaf_material('leaf_ficus', '#26402A', '#46653A', '#93A566', 22.0, .35, .3))
    tag(leaves, sway='leaf', sway_base=0.55, sway_height=1.45)
    parts.append(leaves)
    for p in parts:
        tag(p, bake='props')
    return parts


def coin_plant(name, loc, coll, size=1.0, leaves=19) -> list:
    """Pilea peperomioides: round leaves on thin stalks, like a handful of lollipops."""
    o = Vector(loc)
    fol, parts = Foliage(), []
    stalk = M.leaf('#8A9A5B', 'petiole')
    for i in range(leaves):
        a = i * 2.39996
        lean = math.radians(12 + 62 * ((i + .5) / leaves) ** .7)
        L = RND.uniform(.085, .125) * size * (1 - .15 * math.cos(lean))
        d = Vector((math.cos(a) * math.sin(lean), math.sin(a) * math.sin(lean), math.cos(lean)))
        bend = o + d * L * .55 + Vector((0, 0, .018 * size))
        tip = o + d * L
        parts.append(tube_along(f'{name}_st{i}', [tuple(o), tuple(bend), tuple(tip)], .0012 * size, coll, stalk, segs=5))
        nrm = (d * .55 + Vector((0, 0, .8))).normalized()
        fol.disc(tip, nrm, RND.uniform(.019, .031) * size, spokes=11, cup=.10)
    ob = fol.done(name, coll, leaf_material('leaf_pilea', '#4A6A3A', '#6F8F4E', '#B9C98A', 7.0, .3, .35))
    tag(ob, sway='leaf', sway_base=float(o.z), sway_height=.16 * size)
    return [ob] + parts


def eucalyptus(name, base, coll, height=.34, stems=4) -> list:
    """Silver-dollar eucalyptus: pairs of round grey-green leaves up thin, arching stems."""
    o = Vector(base)
    fol, parts = Foliage(), []
    twig = M.cord('#8D7A62', 'twig')
    for s in range(stems):
        a = s * 2 * math.pi / stems + .6
        lean = RND.uniform(.16, .42)
        pts = []
        for i in range(6):
            t = i / 5
            r = lean * height * t ** 1.5
            pts.append(o + Vector((math.cos(a) * r, math.sin(a) * r, height * RND.uniform(.97, 1.03) * t * (1 - .16 * lean * t))))
        parts.append(tube_along(f'{name}_tw{s}', [tuple(p) for p in pts], .0013, coll, twig, segs=5))
        for k in range(8):
            t = .32 + .68 * k / 7
            seg = min(int(t * 5), 4)
            p = pts[seg].lerp(pts[seg + 1], t * 5 - seg)
            dirv = (pts[seg + 1] - pts[seg]).normalized()
            for q in (0, 1):
                b = k * 1.5708 + q * math.pi + s
                x = dirv.orthogonal().normalized()
                out = Quaternion(dirv, b) @ x
                r = (.021 - .010 * t) * RND.uniform(.9, 1.1)
                fol.disc(p + out * r * 1.05, (out * -.25 + dirv * .9 + Vector((0, 0, .15))).normalized(), r, spokes=8, cup=.16)
    ob = fol.done(name, coll, leaf_material('leaf_eucalyptus', '#7F9486', '#A3B3A0', '#C9D2BE', 9.0, .3, .55))
    return [ob] + parts


def pelargoniums(name, coll, at, size=(.74, .15), leaves=150, heads=11, seed=5) -> list:
    """A balcony box in flower. `at(x, y, z)` takes metres in the box (z from the soil) to the room.
    Proportions and colours are read off a photograph of red pelargoniums in a half barrel: a head
    is a dense dome a little more than two leaves wide (here 7 to 10 cm), its florets broad,
    rounded and pure red."""
    rnd = random.Random(seed)
    fol, parts = Foliage(rnd), []
    up = (Vector(at(0, 0, 1)) - Vector(at(0, 0, 0))).normalized()
    for i in range(leaves):
        x = (((i * .618034) % 1) - .5) * size[0]
        y = (((i * .754878) % 1) - .5) * size[1] * 1.15
        z = rnd.uniform(.02, .115) * (1 - .5 * (2 * y / size[1]) ** 2 * .5)
        out = Vector(at(x, y * 1.3, z)) - Vector(at(x * .96, 0, z))
        fol.disc(at(x, y * 1.25, z), (up * 1.0 + out * rnd.uniform(4, 11) + Vector((rnd.uniform(-.35, .35), rnd.uniform(-.35, .35), 0))).normalized(),
                 rnd.uniform(.019, .036) * (1.08 - .9 * max(0.0, z - .06)), spokes=21, cup=.20, scallop=.05, lobes=7, pleat=.03)
    green = fol.done(f'{name}_leaves', coll, leaf_material('leaf_pelargonium', '#42602A', '#65843C', '#7B9650', zone=True, rough=.6))
    stalk = M.leaf('#7F9650', 'petiole')
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('ArtUV')
    n = 0
    for h in range(heads):
        x = ((h + .5) / heads - .5) * size[0] * .96 + rnd.uniform(-.02, .02)
        y = (.16 + rnd.uniform(0, .34)) * (1 if h % 2 else -1) * size[1]      # to and fro, so they stand clear of each other
        z = rnd.uniform(.130, .205)
        c = Vector(at(x, y * 1.1, z))
        parts.append(tube_along(f'{name}_fs{h}', [at(x * .97, y * .6, .02), tuple(c)], .0016, coll, stalk, segs=5))
        # an umbel: a dome of florets, each of five round petals facing outwards, just overlapping.
        # No two heads are alike: they lean, they are flatter or rounder, and florets stand out
        R = rnd.uniform(.030, .041)
        flat = rnd.uniform(.70, .88)
        lean = (up + Vector((rnd.uniform(-.35, .35), rnd.uniform(-.35, .35), 0))).normalized()
        to = Vector((0, 0, 1)).rotation_difference(lean)
        m = 20
        for k in range(m):
            q = 1 - 1.42 * (k + .5) / m
            r = math.sqrt(max(0.0, 1 - q * q))
            a = k * 2.39996 + h
            d = to @ Vector((r * math.cos(a), r * math.sin(a), q))
            o = c + to @ Vector((r * math.cos(a), r * math.sin(a), q * flat)) * R * rnd.uniform(.80, 1.04)
            x1 = Quaternion(d, rnd.uniform(0, 6.28)) @ d.orthogonal().normalized()
            d = (d + x1 * rnd.uniform(-.34, .34)).normalized()
            x1 = (x1 - d * x1.dot(d)).normalized()
            y1 = d.cross(x1)
            s = R * rnd.uniform(.52, .63)
            # petals one by one: a notch, a shoulder, the rounded tip, a shoulder; each turned up at the tip
            mid = bm.verts.new(o - d * s * .16)
            ring = []
            for i in range(20):
                b = 2 * math.pi * i / 20
                wide, rise = ((.60, -.08), (.97, .03), (1.0, .14), (.97, .06))[i % 4]
                curl = 1 + .5 * math.sin(i // 4 * 2.4 + h + k)
                ring.append((bm.verts.new(o + (x1 * math.cos(b) + y1 * math.sin(b)) * s * wide + d * s * rise * curl), .5 + .45 * wide * math.cos(b), .5 + .45 * wide * math.sin(b)))
            for i in range(20):
                (va, ua, wa), (vb, ub, wb) = ring[i], ring[(i + 1) % 20]
                f = bm.faces.new((mid, va, vb))
                for lp, (uu, vv) in zip(f.loops, ((.5, .5), (ua, wa), (ub, wb))):
                    lp[uv].uv = (uu + n * 2 + 1, vv)
            n += 1
    petals = mesh_object(f'{name}_flowers', bm, coll, petal_material('petal_red', '#9A0818', '#CB1028'))
    smooth(petals)
    return [green, petals] + parts
