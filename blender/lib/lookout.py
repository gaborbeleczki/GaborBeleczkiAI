"""The lookout: a shallow French balcony outside the window, in the quiet Budapest manner. Black
ironwork with an oak handrail, zinc boxes of red pelargoniums on the room side, and a stone ledge.
Inside, on the sill, a storm lantern and a small telescope pointed at the city.

The rail, the boxes, the lantern and the telescope were modelled in 3D Builds (lib/pieces.py).
"""

from __future__ import annotations

import math
import os

from . import materials as M, pieces as PC, plants as PL
from .room import REVEAL, WIN_X0, WIN_X1, WIN_Z0, Y1
from .util import box, sphere, tag

GROUP = 'lookout'
RAIL_Y = Y1 + 0.58
RAIL_TOP = 1.0
BOXES = (-0.72, 0.98)          # where the two flower boxes hang: the middle stays open to the river


def balcony(coll) -> list:
    parts = []
    rail, _, _ = PC.place('balcony_rail', (0.0, RAIL_Y, RAIL_TOP - 1.0), 0.0, coll)
    parts += rail.values()
    for i, x in enumerate(BOXES):
        trough, spec, at = PC.place('planter', (x, RAIL_Y - 0.127, RAIL_TOP - 0.185), 0.0, coll)
        parts += trough.values()
        parts.append(box(f'soil_{i}', (0.744, 0.148, 0.004), at((0, 0, 143)), coll, M.cord('#3B2D23', 'soil')))
        parts += PL.pelargoniums(f'pel_{i}', coll, lambda x, y, z, at=at: at((x * 1000, y * 1000, 145 + z * 1000)), seed=5 + 6 * i)
    # the stone ledge under the window, outside
    parts.append(box('ledge', (WIN_X1 - WIN_X0 + 0.16, 0.13, 0.05), (0, Y1 + REVEAL + 0.065, WIN_Z0 - 0.055), coll, M.matte('#CFC7B6', 'ledge_stone', 0.9), bevel=0.008))
    for p in parts:
        tag(p, bake=GROUP)
    return parts


def lantern(coll, coll_dyn, loc, rot=0.0) -> dict:
    """The storm lantern: iron and candle are baked, the panes are glass in the browser."""
    parts, spec, at = PC.place('storm_lantern', loc, rot, coll, skip=('panes', 'door_glass'))
    for p in parts.values():
        tag(p, bake=GROUP)
    glass = []
    for stem in ('panes', 'door_glass'):
        g = PC.part('storm_lantern', f'{stem}.stl', 'glass', coll_dyn)
        from mathutils import Matrix, Vector
        g.data.transform(Matrix.Translation(Vector(loc)) @ Matrix.Rotation(rot, 4, 'Z'))
        tag(g, dyn='glass')
        glass.append(g)
    a = spec['anchors']['wick_tip']
    return {'parts': list(parts.values()), 'glass': glass, 'flame': at((a[0], a[1], a[2] + 9)), 'top': at((0, 0, 250))}


def telescope(coll, loc, rot=0.0):
    """The telescope on the sill, if its piece is there."""
    if not os.path.isdir(os.path.join(PC.DIR, 'telescope')):
        return None
    parts, _, at = PC.place('telescope', loc, rot, coll)
    for p in parts.values():
        tag(p, bake=GROUP)
    return at((0, 0, 200))


def sill_plants(coll, pot_x=1.07, vase_x=-0.93) -> list:
    from .util import revolve
    y, z = Y1 + 0.115, WIN_Z0
    parts = [revolve('sill_pot', [(0.0, 0.0), (0.044, 0.0), (0.047, 0.003), (0.058, 0.082), (0.0625, 0.083), (0.0635, 0.086), (0.0635, 0.102), (0.0615, 0.104), (0.0575, 0.103), (0.055, 0.088), (0.0, 0.086)],
                     coll, M.ceramic('#C4775A', 'terracotta', 0.75, speckle=True), loc=(pot_x, y, z), segs=48),
             revolve('sill_saucer', [(0.0, 0.0), (0.056, 0.0), (0.068, 0.010), (0.066, 0.011), (0.055, 0.004), (0.0, 0.004)], coll, M.ceramic('#C4775A', 'terracotta', 0.75, speckle=True), loc=(pot_x, y, z), segs=48)]
    parts[0].location.z = z + 0.004
    parts.append(box('sill_soil', (0.08, 0.08, 0.003), (pot_x, y, z + 0.092), coll, M.cord('#3B2D23', 'soil')))
    parts += PL.coin_plant('sill_pilea', (pot_x, y, z + 0.09), coll, size=0.98)
    parts.append(revolve('sill_vase', [(0.0, 0.0), (0.030, 0.0), (0.0335, 0.003), (0.046, 0.045), (0.0475, 0.062), (0.043, 0.088), (0.026, 0.128), (0.0155, 0.160), (0.0135, 0.186), (0.0165, 0.206), (0.0150, 0.207), (0.0115, 0.188), (0.0, 0.180)],
                         coll, M.ceramic('#22364B', 'ceramic_navy', 0.2, speckle=False), loc=(vase_x, y, z), segs=48))
    parts += PL.eucalyptus('sill_euc', (vase_x, y, z + 0.185), coll, height=0.33, stems=4)
    for p in parts:
        tag(p, bake=GROUP)
    return parts
