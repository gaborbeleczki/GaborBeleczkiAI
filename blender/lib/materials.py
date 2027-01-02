"""Materials for the studio. Oak, plaster, linen and wool are photographs of the real thing
(lib/scans.py); ceramics, paper, metal and paint are procedural.

The bake keeps diffuse colour and light only, so these node trees mostly shape albedo and
micro-relief. What a surface mirrors is added live in the browser: `surface_id` says what each
material is there (polished, satin, cloth ...). Objects that move or shine on their own
(display, folios, record player, glass) get plain Principled values for the glTF exporter.
"""

from __future__ import annotations

import os

import bpy

_CACHE: dict[str, bpy.types.Material] = {}


def hex_rgb(h: str) -> tuple[float, float, float, float]:
    h = h.lstrip('#')
    srgb = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    lin = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb]
    return (*lin, 1.0)


def _new(name: str) -> tuple[bpy.types.Material, bpy.types.NodeTree, bpy.types.Node]:
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:  # Blender 5 always uses nodes
        pass
    nt = m.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    return m, nt, bsdf


def set_in(node: bpy.types.Node, names, value) -> None:
    if isinstance(names, str):
        names = (names,)
    for n in names:
        sock = node.inputs.get(n)
        if sock is not None:
            sock.default_value = value
            return


def _link(nt, a, b):
    nt.links.new(a, b)


def _coord(nt, kind: str = 'Object'):
    tc = nt.nodes.new('ShaderNodeTexCoord')
    return tc.outputs[kind]


def _mapping(nt, vec, scale=(1, 1, 1), rot=(0, 0, 0), loc=(0, 0, 0)):
    mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = scale
    mp.inputs['Rotation'].default_value = rot
    mp.inputs['Location'].default_value = loc
    _link(nt, vec, mp.inputs['Vector'])
    return mp.outputs['Vector']


def _noise(nt, vec, scale=5.0, detail=4.0, rough=0.55, distortion=0.0):
    n = nt.nodes.new('ShaderNodeTexNoise')
    n.inputs['Scale'].default_value = scale
    n.inputs['Detail'].default_value = detail
    n.inputs['Roughness'].default_value = rough
    if 'Distortion' in n.inputs:
        n.inputs['Distortion'].default_value = distortion
    _link(nt, vec, n.inputs['Vector'])
    return n


def _ramp(nt, fac, stops):
    r = nt.nodes.new('ShaderNodeValToRGB')
    els = r.color_ramp.elements
    els[0].position, els[0].color = stops[0][0], hex_rgb(stops[0][1])
    els[1].position, els[1].color = stops[-1][0], hex_rgb(stops[-1][1])
    for pos, col in stops[1:-1]:
        e = els.new(pos)
        e.color = hex_rgb(col)
    _link(nt, fac, r.inputs['Fac'])
    return r.outputs['Color']


def _mix(nt, a, b, fac, blend='MIX'):
    m = nt.nodes.new('ShaderNodeMix')
    m.data_type = 'RGBA'
    m.blend_type = blend
    if isinstance(fac, float):
        m.inputs['Factor'].default_value = fac
    else:
        _link(nt, fac, m.inputs['Factor'])
    a_sock = m.inputs[6]
    b_sock = m.inputs[7]
    if isinstance(a, tuple):
        a_sock.default_value = a
    else:
        _link(nt, a, a_sock)
    if isinstance(b, tuple):
        b_sock.default_value = b
    else:
        _link(nt, b, b_sock)
    return m.outputs[2]


def _bump(nt, height, strength=0.1, distance=0.01):
    bp = nt.nodes.new('ShaderNodeBump')
    bp.inputs['Strength'].default_value = strength
    bp.inputs['Distance'].default_value = distance
    _link(nt, height, bp.inputs['Height'])
    return bp.outputs['Normal']


class _E:
    """A number in a node tree, so formulas can be written as formulas."""

    def __init__(self, nt, v):
        self.nt, self.v = nt, v

    def _op(self, op, *args):
        n = self.nt.nodes.new('ShaderNodeMath')
        n.operation = op
        for i, a in enumerate((self, *args)):
            a = a.v if isinstance(a, _E) else a
            if isinstance(a, (int, float)):
                n.inputs[i].default_value = a
            else:
                _link(self.nt, a, n.inputs[i])
        return _E(self.nt, n.outputs[0])

    def __add__(self, o): return self._op('ADD', o)
    def __sub__(self, o): return self._op('SUBTRACT', o)
    def __mul__(self, o): return self._op('MULTIPLY', o)
    def __gt__(self, o): return self._op('GREATER_THAN', o)
    def abs(self): return self._op('ABSOLUTE')
    def floor(self): return self._op('FLOOR')
    def fract(self): return self._op('FRACT')
    def sin(self): return self._op('SINE')
    def max(self, o): return self._op('MAXIMUM', o)
    def min(self, o): return self._op('MINIMUM', o)
    def rand(self, salt): return ((self * 12.9898 + salt * 78.233).sin() * 43758.5453).fract()
    def pick(self, a, b): return self * a + (self * -1 + 1) * b          # self is 0 or 1


def _xyz(nt, vec):
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    _link(nt, vec, sep.inputs[0])
    return [_E(nt, sep.outputs[i]) for i in range(3)]


def _photo(nt, path, u, v, data=False):
    """A tiling picture at (u, v)."""
    c = nt.nodes.new('ShaderNodeCombineXYZ')
    _link(nt, u.v, c.inputs[0])
    _link(nt, v.v, c.inputs[1])
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = bpy.data.images.load(path, check_existing=True)
    t.extension = 'REPEAT'
    t.interpolation = 'Cubic'
    if data:
        t.image.colorspace_settings.name = 'Non-Color'
    _link(nt, c.outputs[0], t.inputs['Vector'])
    return t.outputs['Color']


LINEN_GREY = 0.397             # how bright the linen scan is on average, in linear light

# the plates of lib/scans.py, set by build_scene before any material is made
PLATES: dict[str, str] = {}


def scan(name: str) -> str:
    """Path of a scanned surface in blender/assets/scans."""
    return os.path.join(os.path.dirname(__file__), '..', 'assets', 'scans', f'{name}.webp')


def cached(fn):
    def wrap(*args, **kw):
        key = fn.__name__ + repr(args) + repr(sorted(kw.items()))
        if key not in _CACHE:
            _CACHE[key] = fn(*args, **kw)
        return _CACHE[key]
    wrap.__name__ = fn.__name__
    return wrap


# ---------------------------------------------------------------- surfaces

@cached
def plaster(color: str = '#ECE8E1', name: str = 'plaster') -> bpy.types.Material:
    """Lime plaster, brushed and painted: broad, faint clouds of tone. The fine relief is a scan
    that the browser tiles over the wall (the atlas is far too coarse for it)."""
    m, nt, b = _new(name)
    co = _coord(nt)
    clouds = _noise(nt, co, scale=1.7, detail=5.0, rough=0.58, distortion=0.6)
    brush = _noise(nt, _mapping(nt, co, scale=(1.0, 1.0, 0.45)), scale=9.0, detail=4.0, rough=0.6)
    lo, hi = hex_rgb(color), hex_rgb('#F3F0EA')
    dark = tuple(c * 0.955 for c in lo[:3]) + (1.0,)
    col = _mix(nt, dark, hi, _ramp(nt, clouds.outputs['Fac'], [(0.30, '#000000'), (0.72, '#FFFFFF')]))
    col = _mix(nt, col, lo, (_E(nt, brush.outputs['Fac']) * 0.5).v)
    _link(nt, col, b.inputs['Base Color'])
    set_in(b, 'Roughness', 0.92)
    return m


@cached
def paint(color: str, name: str = 'paint', rough: float = 0.55) -> bpy.types.Material:
    m, nt, b = _new(name)
    set_in(b, 'Base Color', hex_rgb(color))
    set_in(b, 'Roughness', rough)
    return m


@cached
def oak(name: str = 'oak', tone: str = 'light', axis: str = 'X', scale: float = 1.0) -> bpy.types.Material:
    """Scanned oak. `axis` is the way the grain runs in object space; 'UV' reads the ArtUV layer
    instead (u along the grain, in metres), for bent and turned parts (lib/pieces.py)."""
    m, nt, b = _new(name)
    boards = axis != 'UV' and name in ('oak_desk', 'oak_shelf', 'oak_sideboard', 'oak_bench', 'oak_stand')
    if axis == 'UV':
        uvn = nt.nodes.new('ShaderNodeUVMap')
        uvn.uv_map = ART_UV
        u, v, _ = _xyz(nt, uvn.outputs['UV'])
        end = None
    else:
        p = _xyz(nt, _coord(nt))
        n = [q.abs() for q in _xyz(nt, _coord(nt, 'Normal'))]
        k = 'XYZ'.index(axis)
        i, j = [q for q in range(3) if q != k]
        on_i = n[i] > n[j]                                   # which long side this is
        end = n[k] > n[i].max(n[j])                          # the sawn end
        across = on_i.pick(p[j] + 0.37, p[i])
        u = end.pick(p[i] * 0.12, p[k])
        v = end.pick(p[j], across)
    kind, tile = ('oak_board', 1.2) if boards else ('oak_rift', 1.0)      # metres of oak per plate
    u, v = u * (scale / tile), v * (scale / tile)
    col = _photo(nt, PLATES[kind], u, v)
    hgt = _photo(nt, PLATES[kind + '_h'], u, v, data=True)
    tint = {'light': None, 'warm': '#CDA67E', 'pale': '#F4E9DA', 'dark': '#8A6446'}[tone]
    if tint:
        col = _mix(nt, col, hex_rgb(tint), 1.0, 'MULTIPLY')
    if end is not None:
        col = _mix(nt, col, _mix(nt, col, hex_rgb('#B79D83'), 1.0, 'MULTIPLY'), end.v)
    _link(nt, col, b.inputs['Base Color'])
    set_in(b, 'Roughness', 0.5)
    _link(nt, _bump(nt, hgt, 0.35, 0.0006), b.inputs['Normal'])
    return m


@cached
def oak_floor() -> bpy.types.Material:
    """Herringbone parquet, composed stave by stave from the scan (lib/scans.py)."""
    from .room import X0, X1, Y0, Y1
    m, nt, b = _new('oak_floor')
    x, y, _ = _xyz(nt, _coord(nt))
    u, v = (x - X0) * (1 / (X1 - X0)), (y - Y0) * (1 / (Y1 - Y0))
    _link(nt, _photo(nt, PLATES['floor'], u, v), b.inputs['Base Color'])
    set_in(b, 'Roughness', 0.42)
    _link(nt, _bump(nt, _photo(nt, PLATES['floor_h'], u, v, data=True), 0.5, 0.0012), b.inputs['Normal'])
    return m


@cached
def wool(color: str, name: str = 'wool', scale: float = 240.0) -> bpy.types.Material:
    m, nt, b = _new(name)
    co = _coord(nt)
    weave = nt.nodes.new('ShaderNodeTexWave')
    weave.wave_type = 'BANDS'
    weave.inputs['Scale'].default_value = scale
    weave.inputs['Distortion'].default_value = 1.2
    _link(nt, co, weave.inputs['Vector'])
    fuzz = _noise(nt, co, scale=scale * 0.6, detail=3.0)
    slub = _noise(nt, co, scale=6.0, detail=2.0)
    col = _mix(nt, hex_rgb(color), hex_rgb('#000000'), weave.outputs['Fac'], 'MIX')
    col = _mix(nt, hex_rgb(color), col, 0.08)
    col = _mix(nt, col, hex_rgb('#FFFFFF'), slub.outputs['Fac'], 'SOFT_LIGHT')
    _link(nt, col, b.inputs['Base Color'])
    set_in(b, 'Roughness', 1.0)
    set_in(b, ('Sheen Weight', 'Sheen'), 0.6)
    _link(nt, _bump(nt, fuzz.outputs['Fac'], 0.18, 0.002), b.inputs['Normal'])
    return m


@cached
def throw_wool(length: float, name: str = 'throw_wool', color: str = '#F0E8DA', stripe: str = '#3B4A5C') -> bpy.types.Material:
    """Undyed wool, woven in herringbone (a scan), with two dark stripes before each hem. Reads
    ArtUV as metres: u across the cloth, v along it."""
    m, nt, b = _new(name)
    uvn = nt.nodes.new('ShaderNodeUVMap')
    uvn.uv_map = ART_UV
    u, v, _ = _xyz(nt, uvn.outputs['UV'])
    weave = _photo(nt, scan('wool'), u * (1 / 0.27), v * (1 / 0.276))
    bw = nt.nodes.new('ShaderNodeRGBToBW')
    _link(nt, weave, bw.inputs[0])
    grain = _ramp(nt, bw.outputs[0], [(0.36, '#8F857A'), (0.45, '#DDD6CB'), (0.53, '#FFFFFF')])
    hem = (v + (v * -1 + length).min(v) - v)                          # how far it is to the nearer end
    band = lambda lo, hi: (hem > lo) * ((hem > hi) * -1 + 1)
    dark = band(0.050, 0.066) + band(0.076, 0.082)
    base = _mix(nt, hex_rgb(color), hex_rgb(stripe), (dark * 0.92).v)
    _link(nt, _mix(nt, base, grain, 1.0, 'MULTIPLY'), b.inputs['Base Color'])
    set_in(b, 'Roughness', 1.0)
    set_in(b, ('Sheen Weight', 'Sheen'), 0.5)
    _link(nt, _bump(nt, bw.outputs[0], 0.4, 0.001), b.inputs['Normal'])
    return m


@cached
def rug() -> bpy.types.Material:
    """Off-white wool rug with a soft ribbed weave and a thin oat border."""
    m, nt, b = _new('rug')
    co = _coord(nt, 'UV')
    ribs = nt.nodes.new('ShaderNodeTexWave')
    ribs.wave_type = 'BANDS'
    ribs.bands_direction = 'X'
    ribs.inputs['Scale'].default_value = 110.0
    ribs.inputs['Distortion'].default_value = 0.6
    _link(nt, co, ribs.inputs['Vector'])
    fuzz = _noise(nt, _coord(nt), scale=180.0, detail=3.0)
    # border mask from UV distance to edge
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    _link(nt, co, sep.inputs[0])

    def edge(axis_out):
        a = nt.nodes.new('ShaderNodeMath')
        a.operation = 'PINGPONG'
        a.inputs[1].default_value = 0.5
        _link(nt, axis_out, a.inputs[0])
        c = nt.nodes.new('ShaderNodeMath')
        c.operation = 'LESS_THAN'
        c.inputs[1].default_value = 0.035
        _link(nt, a.outputs[0], c.inputs[0])
        return c.outputs[0]

    mx = nt.nodes.new('ShaderNodeMath')
    mx.operation = 'MAXIMUM'
    _link(nt, edge(sep.outputs[0]), mx.inputs[0])
    _link(nt, edge(sep.outputs[1]), mx.inputs[1])
    base = _mix(nt, hex_rgb('#EAE4D8'), hex_rgb('#D9CFBE'), ribs.outputs['Fac'], 'MIX')
    base = _mix(nt, base, hex_rgb('#B9A585'), mx.outputs[0])
    base = _mix(nt, base, hex_rgb('#FFFFFF'), fuzz.outputs['Fac'], 'SOFT_LIGHT')
    _link(nt, base, b.inputs['Base Color'])
    set_in(b, 'Roughness', 1.0)
    _link(nt, _bump(nt, ribs.outputs['Fac'], 0.3, 0.003), b.inputs['Normal'])
    return m


@cached
def ceramic(color: str, name: str = 'ceramic', rough: float = 0.35, speckle: bool = True) -> bpy.types.Material:
    m, nt, b = _new(name)
    if speckle:
        co = _coord(nt)
        sp = nt.nodes.new('ShaderNodeTexVoronoi')
        sp.inputs['Scale'].default_value = 140.0
        _link(nt, co, sp.inputs['Vector'])
        dots = nt.nodes.new('ShaderNodeMath')
        dots.operation = 'LESS_THAN'
        dots.inputs[1].default_value = 0.06
        _link(nt, sp.outputs['Distance'], dots.inputs[0])
        col = _mix(nt, hex_rgb(color), hex_rgb('#6B5E50'), dots.outputs[0])
        _link(nt, col, b.inputs['Base Color'])
    else:
        set_in(b, 'Base Color', hex_rgb(color))
    set_in(b, 'Roughness', rough)
    return m


@cached
def paper(color: str, name: str = 'paper') -> bpy.types.Material:
    m, nt, b = _new(name)
    co = _coord(nt)
    n = _noise(nt, co, scale=90.0, detail=2.0)
    col = _mix(nt, hex_rgb(color), hex_rgb('#FFFFFF'), n.outputs['Fac'], 'SOFT_LIGHT')
    _link(nt, col, b.inputs['Base Color'])
    set_in(b, 'Roughness', 0.8)
    return m


@cached
def bookcloth(color: str, name: str) -> bpy.types.Material:
    """Cloth over board: one colour in the weave of the linen scan, in metres (ArtUV)."""
    m, nt, b = _new(name)
    uvn = nt.nodes.new('ShaderNodeUVMap')
    uvn.uv_map = ART_UV
    u, v, _ = _xyz(nt, uvn.outputs['UV'])
    grey = nt.nodes.new('ShaderNodeRGBToBW')
    _link(nt, _photo(nt, scan('linen'), u * (1 / 0.40), v * (1 / 0.40)), grey.inputs[0])
    weave = _E(nt, grey.outputs[0]) * (0.8 / LINEN_GREY) + 0.2         # about 1: threads and gaps
    _link(nt, _mix(nt, hex_rgb(color), weave.v, 1.0, 'MULTIPLY'), b.inputs['Base Color'])
    set_in(b, 'Roughness', 0.95)
    return m


@cached
def page_edges(color: str = '#EFE8DA', name: str = 'pages') -> bpy.types.Material:
    """The cut edges of a block of leaves: fine, uneven lines along the boards (ArtUV: u across)."""
    m, nt, b = _new(name)
    uvn = nt.nodes.new('ShaderNodeUVMap')
    uvn.uv_map = ART_UV
    lines = _noise(nt, _mapping(nt, uvn.outputs['UV'], scale=(850.0, 9.0, 1.0)), scale=1.0, detail=2.0)
    _link(nt, _mix(nt, hex_rgb(color), hex_rgb('#B5A78F'), _ramp(nt, lines.outputs['Fac'], [(0.42, '#000000'), (0.80, '#FFFFFF')])), b.inputs['Base Color'])
    set_in(b, 'Roughness', 0.9)
    return m


@cached
def leaf(color: str = '#5F7D52', name: str = 'leaf') -> bpy.types.Material:
    m, nt, b = _new(name)
    co = _coord(nt)
    n = _noise(nt, co, scale=12.0, detail=3.0)
    col = _mix(nt, hex_rgb(color), hex_rgb('#7E9A63'), n.outputs['Fac'])
    _link(nt, col, b.inputs['Base Color'])
    set_in(b, 'Roughness', 0.55)
    set_in(b, ('Subsurface Weight', 'Subsurface'), 0.15)
    return m


@cached
def metal(color: str = '#C9CBCF', name: str = 'aluminium', rough: float = 0.32) -> bpy.types.Material:
    m, nt, b = _new(name)
    set_in(b, 'Base Color', hex_rgb(color))
    set_in(b, 'Metallic', 1.0)
    set_in(b, 'Roughness', rough)
    return m


@cached
def matte(color: str, name: str = 'matte', rough: float = 0.7) -> bpy.types.Material:
    m, nt, b = _new(name)
    set_in(b, 'Base Color', hex_rgb(color))
    set_in(b, 'Roughness', rough)
    return m


@cached
def finish(color: str, name: str, rough: float = 0.4) -> bpy.types.Material:
    """Paint, lacquer, metal, rubber: one colour. Metals too: the bake only needs to know how much
    light falls on them, and the browser adds what they mirror (see `surface_id`)."""
    m, nt, b = _new(name)
    co = _coord(nt)
    n = _noise(nt, co, scale=9.0, detail=4.0)
    c = hex_rgb(color)
    worn = tuple(min(1.0, q * 1.10 + .002) for q in c[:3]) + (1.0,)
    _link(nt, _mix(nt, c, worn, n.outputs['Fac']), b.inputs['Base Color'])
    set_in(b, 'Roughness', rough)
    return m


@cached
def live(color: str, name: str, rough: float = 0.4, metallic: float = 0.0) -> bpy.types.Material:
    """For the parts that move, which the browser lights itself: one plain colour, no nodes in
    front of it, because that is all a glTF file can carry."""
    m, nt, b = _new(name)
    set_in(b, 'Base Color', hex_rgb(color))
    set_in(b, 'Roughness', rough)
    set_in(b, 'Metallic', metallic)
    return m


@cached
def cord(color: str, name: str) -> bpy.types.Material:
    """Twisted paper cord or rope: lighter and darker strands, a little fuzz."""
    m, nt, b = _new(name)
    co = _coord(nt)
    strands = _noise(nt, co, scale=420.0, detail=2.0, rough=0.7)
    run = _noise(nt, co, scale=34.0, detail=3.0)
    col = _mix(nt, hex_rgb(color), hex_rgb('#8E7146'), strands.outputs['Fac'], 'SOFT_LIGHT')
    col = _mix(nt, col, _mix(nt, col, hex_rgb('#D9C3A0'), 1.0, 'MULTIPLY'), run.outputs['Fac'])
    _link(nt, col, b.inputs['Base Color'])
    set_in(b, 'Roughness', 0.85)
    _link(nt, _bump(nt, strands.outputs['Fac'], 0.3, 0.0008), b.inputs['Normal'])
    return m


@cached
def cord_seat(hw: float, hd: float, color: str = '#D2BA92') -> bpy.types.Material:
    """A hand-woven paper-cord seat: cords run along the front and back rails and along the side
    rails, and meet in four triangles. Reads ArtUV as metres from the middle of the seat."""
    m, nt, b = _new('paper_cord')
    uvn = nt.nodes.new('ShaderNodeUVMap')
    uvn.uv_map = ART_UV
    x, y, _ = _xyz(nt, uvn.outputs['UV'])
    side = (x.abs() * (1 / hw)) > (y.abs() * (1 / hd))              # the triangles at the sides
    pitch = 0.0036
    c = side.pick(x, y) * (1 / pitch)                               # counting cords
    i, f = c.floor(), c.fract()
    round_ = ((f * 2 - 1) * (f * 2 - 1)) * -1 + 1                   # the cord's round back
    along = side.pick(y, x)
    twist = ((along * 700 + f * 2.2).fract() * 2 - 1).abs()         # two plies, twisted
    h = round_ * 0.85 + twist * 0.15
    ramp = _ramp(nt, h.v, [(0.0, '#5E4726'), (0.30, '#B0966A'), (1.0, '#FFFFFF')])
    shade = i.rand(3)
    col = _mix(nt, hex_rgb(color), hex_rgb('#BFA378'), (shade * 0.8).v)
    col = _mix(nt, col, ramp, 1.0, 'MULTIPLY')
    _link(nt, col, b.inputs['Base Color'])
    set_in(b, 'Roughness', 0.8)
    _link(nt, _bump(nt, h.v, 0.6, 0.0016), b.inputs['Normal'])
    return m


@cached
def emission(color: str, strength: float, name: str = 'emit') -> bpy.types.Material:
    m, nt, b = _new(name)
    set_in(b, 'Base Color', hex_rgb('#000000'))
    set_in(b, ('Emission Color', 'Emission'), hex_rgb(color))
    set_in(b, 'Emission Strength', strength)
    return m


@cached
def lampshade(color: str = '#F3EEE4', name: str = 'shade', glow: float = 0.0) -> bpy.types.Material:
    """Linen/paper shade: diffuse outside with a little translucency so it glows."""
    m, nt, b = _new(name)
    co = _coord(nt)
    n = _noise(nt, co, scale=160.0, detail=2.0)
    col = _mix(nt, hex_rgb(color), hex_rgb('#FFFFFF'), n.outputs['Fac'], 'SOFT_LIGHT')
    _link(nt, col, b.inputs['Base Color'])
    set_in(b, 'Roughness', 0.9)
    set_in(b, ('Transmission Weight', 'Transmission'), 0.0)
    if glow > 0:
        set_in(b, ('Emission Color', 'Emission'), hex_rgb('#FFD9A8'))
        set_in(b, 'Emission Strength', glow)
    return m


@cached
def linen(color: str = '#EDE6D8', name: str = 'linen_curtain') -> bpy.types.Material:
    """Washed linen from a scan of the cloth: the weave in metres (ArtUV), a hem with its seam, and
    daylight coming through."""
    m, nt, b = _new(name)
    uvn = nt.nodes.new('ShaderNodeUVMap')
    uvn.uv_map = ART_UV
    u, v, _ = _xyz(nt, uvn.outputs['UV'])
    weave = _photo(nt, scan('linen'), u * (1 / 0.40), v * (1 / 0.40))
    slub = _noise(nt, _mapping(nt, uvn.outputs['UV'], scale=(70.0, 1.6, 1.0)), scale=1.0, detail=3.0)
    col = _mix(nt, hex_rgb(color), weave, 0.55, 'OVERLAY')
    col = _mix(nt, col, _mix(nt, col, hex_rgb('#C9BFAC'), 1.0, 'MULTIPLY'), (_E(nt, slub.outputs['Fac']) * 0.35).v)
    _link(nt, col, b.inputs['Base Color'])
    set_in(b, 'Roughness', 0.95)
    out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
    tr = nt.nodes.new('ShaderNodeBsdfTranslucent')
    _link(nt, _mix(nt, col, hex_rgb('#FFF4DE'), 1.0, 'MULTIPLY'), tr.inputs['Color'])
    mix = nt.nodes.new('ShaderNodeMixShader')
    mix.inputs[0].default_value = 0.42
    _link(nt, b.outputs[0], mix.inputs[1])
    _link(nt, tr.outputs[0], mix.inputs[2])
    _link(nt, mix.outputs[0], out.inputs['Surface'])
    return m


@cached
def glass(name: str = 'glass') -> bpy.types.Material:
    m, nt, b = _new(name)
    set_in(b, 'Base Color', hex_rgb('#FFFFFF'))
    set_in(b, 'Roughness', 0.02)
    set_in(b, ('Transmission Weight', 'Transmission'), 1.0)
    set_in(b, 'IOR', 1.45)
    return m


ART_UV = 'ArtUV'


def _art_uv(nt, tex):
    """Image lookups use a dedicated UV layer that survives merging and atlas unwrapping."""
    uvn = nt.nodes.new('ShaderNodeUVMap')
    uvn.uv_map = ART_UV
    _link(nt, uvn.outputs['UV'], tex.inputs['Vector'])


def image_emission(name: str, image_path: str, strength: float = 1.0) -> bpy.types.Material:
    """Emissive plane showing an image (used for the city backdrop and the framed print)."""
    m, nt, b = _new(name)
    img = bpy.data.images.load(image_path, check_existing=True)
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = img
    tex.extension = 'EXTEND'
    _art_uv(nt, tex)
    _link(nt, tex.outputs['Color'], b.inputs['Base Color'])
    set_in(b, 'Base Color', hex_rgb('#000000'))
    _link(nt, tex.outputs['Color'], b.inputs.get('Emission Color') or b.inputs.get('Emission'))
    set_in(b, 'Emission Strength', strength)
    set_in(b, 'Roughness', 1.0)
    return m


def image_diffuse(name: str, image_path: str, rough: float = 0.85) -> bpy.types.Material:
    m, nt, b = _new(name)
    img = bpy.data.images.load(image_path, check_existing=True)
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = img
    tex.extension = 'EXTEND'
    _art_uv(nt, tex)
    _link(nt, tex.outputs['Color'], b.inputs['Base Color'])
    set_in(b, 'Roughness', rough)
    return m


def image_tiled(name: str, image_path: str, rough: float = 0.95, tint: str | None = None, sheen: float = 0.4) -> bpy.types.Material:
    """A repeating photo texture (wool, boucle) read through the ArtUV layer; the UVs carry the
    tiling, so the same image can run at any scale. `tint` multiplies it towards another yarn."""
    m, nt, b = _new(name)
    img = bpy.data.images.load(image_path, check_existing=True)
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = img
    tex.extension = 'REPEAT'
    _art_uv(nt, tex)
    col = tex.outputs['Color']
    if tint:
        col = _mix(nt, col, hex_rgb(tint), 1.0, 'MULTIPLY')
    _link(nt, col, b.inputs['Base Color'])
    set_in(b, 'Roughness', rough)
    set_in(b, ('Sheen Weight', 'Sheen'), sheen)
    return m


@cached
def cork(name: str = 'cork') -> bpy.types.Material:
    """Pressed cork: pale granules with darker flecks between them."""
    m, nt, b = _new(name)
    co = _coord(nt)
    cells = nt.nodes.new('ShaderNodeTexVoronoi')
    cells.inputs['Scale'].default_value = 260.0
    _link(nt, co, cells.inputs['Vector'])
    flecks = _noise(nt, co, scale=70.0, detail=5.0, rough=0.7)
    col = _ramp(nt, cells.outputs['Distance'], [(0.0, '#8E6846'), (0.3, '#B98F63'), (1.0, '#CFA878')])
    col = _mix(nt, col, hex_rgb('#6F4E33'), flecks.outputs['Fac'], 'SOFT_LIGHT')
    _link(nt, col, b.inputs['Base Color'])
    set_in(b, 'Roughness', 0.95)
    _link(nt, _bump(nt, cells.outputs['Distance'], 0.2, 0.002), b.inputs['Normal'])
    return m
