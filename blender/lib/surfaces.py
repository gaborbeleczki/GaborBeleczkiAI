"""What each material is to the touch, for the browser.

The bake keeps colour and light. How a surface answers the eye (polish, sheen, grain you can feel)
depends on where you stand, so the browser adds it live. Every face carries the number of its
surface in the alpha of the `sway` colour; the table below travels in studio.json.
"""

from __future__ import annotations

import bpy

# name: roughness, reflectance at normal incidence, metal?, relief read from the albedo, relief
# read from a scan (0 none, 1 plaster, 2 linen, 3 wool), sheen of fine fibres
TABLE = [
    ('matte',   0.80, 0.035, 0, 0.0, 0, 0.00),
    ('paper',   0.88, 0.030, 0, 0.0, 0, 0.00),
    ('oak',     0.44, 0.045, 0, 0.8, 0, 0.00),
    ('floor',   0.36, 0.045, 0, 0.6, 0, 0.00),
    ('plaster', 0.94, 0.030, 0, 0.0, 1, 0.00),
    ('linen',   0.95, 0.028, 0, 0.3, 2, 0.10),
    ('wool',    1.00, 0.025, 0, 1.2, 3, 0.35),
    ('enamel',  0.28, 0.050, 0, 0.0, 0, 0.00),
    ('paint',   0.48, 0.045, 0, 0.0, 0, 0.00),
    ('ceramic', 0.24, 0.050, 0, 0.0, 0, 0.00),
    ('plastic', 0.44, 0.045, 0, 0.0, 0, 0.00),
    ('rubber',  0.72, 0.035, 0, 0.0, 0, 0.00),
    ('leather', 0.50, 0.042, 0, 0.5, 0, 0.05),
    ('leaf',    0.36, 0.045, 0, 0.5, 0, 0.00),
    ('brass',   0.27, 0.600, 1, 0.0, 0, 0.00),
    ('steel',   0.30, 0.560, 1, 0.0, 0, 0.00),
    ('zinc',    0.52, 0.500, 1, 0.0, 0, 0.00),
    ('black',   0.46, 0.045, 0, 0.0, 0, 0.00),
    ('glass',   0.07, 0.060, 0, 0.0, 0, 0.00),
    ('cord',    0.82, 0.035, 0, 1.0, 0, 0.12),
    ('stone',   0.85, 0.035, 0, 0.6, 0, 0.00),
    ('print',   0.55, 0.040, 0, 0.0, 0, 0.00),
    ('washi',   0.92, 0.030, 0, 0.0, 0, 0.05),
    ('terra',   0.78, 0.038, 0, 0.3, 0, 0.00),
    ('foam',    0.58, 0.042, 0, 0.0, 0, 0.00),
    ('satin',   0.50, 0.300, 0.6, 0.0, 0, 0.00),    # anodised aluminium: half mirror, half matt
]
INDEX = {row[0]: i for i, row in enumerate(TABLE)}

# material name (or the start of it) → surface; the first match wins
RULES = [
    ('oak_floor', 'floor'), ('oak', 'oak'),
    ('plaster', 'plaster'), ('ceiling', 'plaster'),
    ('trim', 'paint'), ('radiator', 'enamel'), ('valve_white', 'plastic'), ('white_enamel', 'enamel'), ('sage_enamel', 'enamel'),
    ('linen_curtain', 'linen'), ('washi_paper', 'washi'), ('washi_', 'print'),
    ('knit', 'wool'), ('throw', 'wool'), ('pouf', 'wool'), ('rug', 'wool'), ('wool', 'wool'), ('boucle', 'wool'), ('pad_wool', 'wool'), ('towel', 'wool'), ('grass_fluff', 'wool'), ('fabric_black', 'wool'), ('ball_felt', 'wool'),
    ('brass', 'brass'), ('chrome', 'steel'), ('aluminium', 'steel'), ('steel_wire', 'steel'), ('alu', 'steel'), ('spindle', 'steel'),
    ('zinc', 'zinc'), ('black_steel', 'black'), ('black_iron', 'black'), ('cast_iron', 'black'), ('cord_black', 'rubber'),
    ('ceramic', 'ceramic'), ('terracotta', 'terra'), ('smoked_glass', 'ceramic'), ('coffee', 'glass'), ('tablet_glass', 'glass'),
    ('leaf_pelargonium', 'washi'), ('leaf', 'leaf'), ('petiole', 'leaf'), ('sheath', 'leaf'), ('petal', 'washi'), ('stem_green', 'leaf'),
    ('soil', 'matte'), ('bark', 'cord'), ('twig', 'cord'), ('rope', 'cord'), ('paper_cord', 'cord'), ('cork', 'stone'), ('ledge', 'stone'),
    ('rubber', 'rubber'), ('fairy_wire', 'rubber'), ('wick', 'matte'), ('wax_pool', 'glass'), ('wax', 'plastic'), ('leather', 'leather'),
    ('plastic', 'plastic'), ('pad_', 'plastic'), ('tv_', 'plastic'), ('console', 'plastic'), ('case_', 'glass'), ('kb_alu', 'satin'), ('keycaps', 'plastic'), ('pen_black', 'plastic'), ('clip_black', 'black'),
    ('red_accent', 'plastic'), ('orange_accent', 'plastic'), ('clock_face', 'paint'), ('foam_roller', 'rubber'), ('roller_core', 'rubber'), ('tablet_shell', 'plastic'),
    ('pin_', 'plastic'), ('ball_white', 'leather'), ('ball_black', 'leather'), ('ball_seam', 'leather'), ('racket', 'plastic'), ('grip_tape', 'rubber'),
    ('bench_lid', 'print'), ('sleeve', 'print'), ('poster_art', 'print'), ('print_art', 'print'), ('case_insert', 'print'), ('ribbon', 'linen'),
    ('cover_', 'linen'), ('spine_', 'linen'), ('pages', 'paper'), ('dossier', 'paper'), ('q_', 'print'), ('game_', 'print'), ('mag_', 'print'), ('kb_band', 'rubber'), ('kb_foot', 'rubber'), ('glass', 'glass'),
    ('shoe_rubber', 'rubber'), ('shoe_foam', 'foam'), ('shoe_mesh', 'cord'), ('shoe_lace', 'cord'),
]


def surface_of(name: str) -> str:
    for start, surf in RULES:
        if name.startswith(start):
            return surf
    return 'matte'


def finalize(ob: bpy.types.Object) -> dict:
    """Write the surface of every face into the alpha of `sway`, and let metals take diffuse light
    while baking (a true metal has no diffuse colour and would bake black)."""
    me = ob.data
    ids, names = [], {}
    for slot in ob.material_slots:
        m = slot.material
        surf = surface_of(m.name.split('.')[0]) if m else 'matte'
        names.setdefault(surf, []).append(m.name if m else '-')
        ids.append(INDEX[surf])
        if m and m.node_tree:
            for n in m.node_tree.nodes:
                if n.type == 'BSDF_PRINCIPLED' and n.inputs['Metallic'].default_value > 0.01:
                    m = m.copy()
                    m.name = m.name.split('.')[0] + '_bake'
                    next(k for k in m.node_tree.nodes if k.type == 'BSDF_PRINCIPLED').inputs['Metallic'].default_value = 0.0
                    slot.material = m
                    break
    old = me.color_attributes['sway']
    point = [tuple(d.color) for d in old.data]
    corner = old.domain == 'CORNER'
    me.color_attributes.remove(old)
    new = me.color_attributes.new(name='sway', type='FLOAT_COLOR', domain='CORNER')
    buf = []
    for poly in me.polygons:
        a = (ids[poly.material_index] * 8 + 4) / 255.0 if ids else 0.0
        for li in poly.loop_indices:
            c = point[li] if corner else point[me.loops[li].vertex_index]
            buf.extend((c[0], c[1], c[2], a))
    new.data.foreach_set('color', buf)
    me.color_attributes.active_color = new
    return names
