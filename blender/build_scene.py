"""Build the studio scene from code and save blender/out/studio.blend + public/models/studio.json.

Run with the bpy venv:  python blender/build_scene.py
"""

from __future__ import annotations

import json
import math
import os
import sys
import time

sys.path.insert(0, os.path.dirname(__file__))

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Vector  # noqa: E402

from lib import arcade as A, art, attention, cards, cozy as C, furniture as F, lighting as L, lookout as O, materials as M, plants as PL, props as P, room as R, scans, surfaces  # noqa: E402
from lib.util import apply_modifiers, blender_to_three, collection, empty, join, reset_scene, tag, write_sway  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
OUT = os.path.join(ROOT, 'blender', 'out')
PUBLIC = os.path.join(ROOT, 'public')
WINDOW_PLATE = os.path.join(ROOT, 'public', 'textures', 'window_evening.webp')

BAKE_GROUPS = ['floor', 'walls', 'furniture', 'props', 'quests', 'shoes', 'arcade', 'lookout']
# materials of draped cloth: their own UVs (ArtUV) are a clean unwrap, kept as the bake islands
SHEET_MATERIALS = {'throw_wool'}


def build():
    t0 = time.time()
    reset_scene()
    os.makedirs(OUT, exist_ok=True)
    arts = art.make_all(os.path.join(OUT, 'art'))
    # the printed CV on the desk is the original one-pager (scripts/cv-texture.mjs renders it)
    arts['cv'] = os.path.join(OUT, 'art', 'cv_page.png')
    arts['portrait'] = os.path.join(PUBLIC, 'img', 'intro-portrait.jpg')  # the legend's hero, not a photo
    for k in ('cv', 'portrait'):
        if not os.path.exists(arts[k]):
            del arts[k]
    # paper for the side-quest board, and the photographs and textures made for this room
    arts.update(cards.make_all(os.path.join(OUT, 'art')))
    # boards and a parquet floor cut from scans of real oak
    M.PLATES.update(scans.make_all(os.path.join(OUT, 'art')))
    M.PLATES.update(floor=os.path.join(OUT, 'art', 'floor.png'), floor_h=os.path.join(OUT, 'art', 'floor_h.png'))
    if not (os.path.exists(M.PLATES['floor']) and os.environ.get('KEEP_FLOOR')):
        scans.parquet(M.PLATES['floor'], M.PLATES['floor_h'], R.X0, R.X1, R.Y0, R.Y1)

    c_floor = collection('BAKE_floor')
    c_walls = collection('BAKE_walls')
    c_furn = collection('BAKE_furniture')
    c_props = collection('BAKE_props')
    c_quests = collection('BAKE_quests')
    c_shoes = collection('BAKE_shoes')
    c_arcade = collection('BAKE_arcade')
    c_look = collection('BAKE_lookout')
    c_dyn = collection('DYN')
    c_hit = collection('HIT')
    c_meta = collection('META')
    c_env = collection('ENV')

    # ---- geometry
    R.build_shell(c_floor, c_walls)
    R.radiator(c_walls)
    F.build_desk(c_furn)
    chair = F.build_desk_chair(c_furn)
    F.build_sideboard(c_furn)
    F.build_shelves(c_furn)
    F.build_rug(c_furn, image=arts.get('rug'))
    # a folded wool throw over the back of the chair
    throw = C.build_throw(c_furn, chair)
    pouf = C.build_pouf(c_furn, arts.get('knit'))
    pendant = F.build_pendant(c_furn, c_dyn)
    desk_lamp = F.build_desk_lamp(c_furn, c_dyn)

    display = P.build_display(c_dyn, c_props)
    desk = P.build_desk_things(c_props, c_dyn, arts)
    shelf = P.build_shelf_things(c_dyn, c_props)
    turntable = P.build_record_player(c_dyn, c_props)
    PL.rubber_plant(c_props)
    side = P.sideboard_things(c_props, arts)

    # ---- the warm layer and the side quests
    fairy = C.build_fairy_lights(c_props, c_dyn)
    lamp = C.build_mushroom_lamp(c_props, c_dyn, side['lamp_base'])
    drawing = (R.X0 + 0.0005, 1.17, 0.955)
    if 'crayon' in arts:
        C.taped('crayon', c_props, arts['crayon'], drawing, '+x', (0.297, 0.224))
    gear = C.build_running_gear(c_props, arts, c_shoes)
    medal = C.build_medal(c_props, c_dyn, arts)
    runlog_pos = (0.6, R.Y1 + 0.06, R.WIN_Z0)
    C.build_runlog(c_dyn, runlog_pos, math.radians(80))
    quests = C.build_quest_wall(c_quests, c_dyn, arts)
    basket = C.build_basket(c_props)
    paper = C.build_paper_lantern(c_quests)
    clock = C.build_clock(c_quests, c_dyn)
    # ---- the lookout: a balcony in flower; on the sill a lantern, a telescope, plants
    O.balcony(c_look)
    O.sill_plants(c_look)
    storm = O.lantern(c_look, c_dyn, (0.865, R.Y1 + 0.125, R.WIN_Z0), math.radians(-14))
    scope = O.telescope(c_look, (0.285, R.Y1 + 0.10, R.WIN_Z0), math.radians(-9))
    # under the poster: a retro console that plays the portfolio's platformer; a football by the bench
    arc = A.build(c_arcade, c_dyn, c_quests, arts)

    # ---- city backdrop: the Budapest photo on an emissive plane behind the window (stills only)
    city_img = WINDOW_PLATE
    if os.path.exists(city_img):
        mat = M.image_emission('city_evening', city_img, 1.0)
    else:
        mat = M.emission('#3A4A6A', 1.0, 'city_evening')
    import bmesh
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('ArtUV')
    bw, bh, by, bz = 26.0, 14.0, 9.5, 2.6
    vs = [bm.verts.new(p) for p in ((bw / 2, by, bz - bh / 2), (-bw / 2, by, bz - bh / 2), (-bw / 2, by, bz + bh / 2), (bw / 2, by, bz + bh / 2))]
    f = bm.faces.new(vs)
    for lp, co in zip(f.loops, ((1, 0), (0, 0), (0, 1), (1, 1))):
        lp[uv].uv = co
    from lib.util import mesh_object
    backdrop = mesh_object('city_backdrop', bm, c_env, mat)
    # seen by the camera (stills) but not part of the room's lighting: daylight comes from the sky
    backdrop.visible_shadow = False
    backdrop.visible_diffuse = False
    backdrop.visible_glossy = False
    backdrop.visible_transmission = False
    backdrop.visible_volume_scatter = False

    # ---- hit areas for the browser (invisible)
    P.hit_box('hit_window', (R.WIN_X1 - R.WIN_X0, 0.05, R.WIN_Z1 - R.WIN_Z0), (0, R.Y1 + 0.08, (R.WIN_Z0 + R.WIN_Z1) / 2), c_hit, 'window', 'Window · Budapest')
    P.hit_box('hit_desk_lamp', (0.26, 0.26, 0.5), (desk_lamp['light_pos'][0] - 0.08, desk_lamp['light_pos'][1] + 0.08, F.DESK['top'] + 0.25), c_hit, 'lights', 'Desk lamp')
    P.hit_box('hit_pendant', (0.46, 0.46, 0.26), (pendant['light_pos'][0], pendant['light_pos'][1], pendant['light_pos'][2] + 0.02), c_hit, 'lights', 'Pendant')
    P.hit_box('hit_chair', (0.62, 0.62, 0.86), (F.CHAIR['x'], F.CHAIR['y'], 0.43), c_hit, 'desk', 'Sit at the desk')
    tt = turntable['center']
    P.hit_box('hit_record', (0.38, 0.48, 0.16), (tt[0], tt[1], tt[2] + 0.08), c_hit, 'record', 'Record player')
    P.hit_box('hit_telescope', (0.16, 0.3, 0.3), (0.285, R.Y1 + 0.10, R.WIN_Z0 + 0.15), c_hit, 'telescope', 'Telescope')
    P.hit_box('hit_lantern', (0.15, 0.15, 0.27), (0.865, R.Y1 + 0.125, R.WIN_Z0 + 0.135), c_hit, 'lights', 'Storm lantern')
    P.hit_box('hit_paper_lantern', (0.4, 0.4, 0.34), paper['light_pos'], c_hit, 'lights', 'Paper lantern')
    P.hit_box('hit_basket', (0.34, 0.34, 0.36), (1.27, 1.83, 0.18), c_hit, 'basket', 'Recovery basket')
    P.hit_box('hit_clock', (0.05, 0.24, 0.24), (C.CLOCK[0] - 0.02, C.CLOCK[1], C.CLOCK[2]), c_hit, 'clock', 'Budapest time')
    P.hit_box('hit_print', (0.12, 0.42, 0.52), (F.SIDEBOARD['x0'] + 0.06, 0.38, F.SIDEBOARD['z1'] + 0.26), c_hit, 'print', 'Print · Duna')
    # the desk objects (generous boxes: they are small)
    top = F.DESK['top']
    a = desk['anchors']
    desk_hits = {
        'cards': ((0.15, 0.11, 0.06), (a['cards'][0], a['cards'][1], top + 0.02), 'Business cards'),
        'phone': ((0.11, 0.18, 0.04), (a['phone'][0], a['phone'][1], top + 0.012), 'Phone'),
        'about': ((0.17, 0.12, 0.22), (0.21, 2.03, top + 0.09), 'Portrait'),
        'cv': ((0.23, 0.31, 0.03), (a['cv'][0], a['cv'][1], top + 0.008), 'CV, printed'),
        'notebook': ((0.19, 0.24, 0.05), (a['notebook'][0], a['notebook'][1], top + 0.015), 'Notebook'),
        'globe': ((0.19, 0.19, 0.25), (a['globe'][0], a['globe'][1], top + 0.115), 'Armillary sphere'),
        'coffee': ((0.13, 0.11, 0.12), (a['coffee'][0] + 0.012, a['coffee'][1], top + 0.05), 'Coffee'),
        'music': ((0.3, 0.27, 0.14), (a['music'][0], a['music'][1] + 0.03, top + 0.07), 'Headphones'),
    }
    for key, (size, loc, label) in desk_hits.items():
        P.hit_box(f'hit_{key}', size, loc, c_hit, key, label)
    # the warm layer and the side quests
    P.hit_box('hit_throw', (0.40, 0.16, 0.42), throw['hang'], c_hit, 'throw', 'Throw', rot_z=F.CHAIR['rot'] - math.radians(16))
    P.hit_box('hit_pouf', (0.46, 0.46, 0.3), (pouf['top'][0], pouf['top'][1], 0.17), c_hit, 'pouf', 'Pouf')
    P.hit_box('hit_fairy', (R.WIN_X1 - R.WIN_X0 - 0.1, 0.08, 0.14), (0, R.Y1 + 0.03, R.WIN_Z1 - 0.07), c_hit, 'lights', 'Fairy lights')
    P.hit_box('hit_drawing', (0.03, 0.31, 0.24), (drawing[0] + 0.02, drawing[1], drawing[2]), c_hit, 'drawing', 'A drawing')
    P.hit_box('hit_shoes', (0.36, 0.3, 0.14), (gear['shoes'][0], gear['shoes'][1], 0.07), c_hit, 'shoes', 'Running shoes')
    if 'bib' in gear:
        P.hit_box('hit_bib', (0.26, 0.03, 0.2), (gear['bib'][0], gear['bib'][1] - 0.012, gear['bib'][2]), c_hit, 'bib', 'Race number')
    ma = medal['anchor']
    P.hit_box('hit_medal', (0.1, 0.05, 0.36), (ma[0], ma[1] - 0.01, ma[2] + 0.1), c_hit, 'medal', 'Finisher medal')
    P.hit_box('hit_runlog', (0.24, 0.18, 0.05), (runlog_pos[0], runlog_pos[1], runlog_pos[2] + 0.02), c_hit, 'runlog', 'Training log')
    qb = quests['board']
    P.hit_box('hit_board', (0.02, C.BOARD['w'] + 0.06, C.BOARD['h'] + 0.06), (qb[0], qb[1], qb[2]), c_hit, 'board', 'Side quests')
    quest_labels = {
        'banner': 'Side quests', 'dwarf': 'Wrocław city break', 'maths': 'Maths explainers', 'score': 'Card night scorekeeper', 'hub': 'Family Hub',
        'oven': 'Oven door repair', 'travel': 'Family flight planner', 'games': 'Learning games', 'snow': 'Ski trip planner',
        'matchday': 'Matchday Lab',
    }
    for key, card in quests['cards'].items():
        cp, (cw, ch) = card['pos'], card['size']
        P.hit_box(f'hit_q_{key}', (0.03, cw, ch), (cp[0] - 0.03, cp[1], cp[2]), c_hit, f'quest:{key}', quest_labels.get(key, key))
    qp = quests['poster']
    P.hit_box('hit_poster', (0.03, 0.7, 0.46), (qp[0] - 0.03, qp[1], qp[2]), c_hit, 'poster', 'Poster')
    kb = quests['kettlebell']
    P.hit_box('hit_kettlebell', (0.26, 0.26, 0.3), (kb[0], kb[1], 0.15), c_hit, 'kettlebell', 'Kettlebell')
    hb = quests['hub']
    P.hit_box('hit_hub', (0.08, 0.27, 0.2), (hb[0] + 0.02, hb[1], hb[2]), c_hit, 'hub', 'Family Hub tablet')
    pr = quests['padel']
    P.hit_box('hit_padel', (0.22, 0.4, 0.52), (pr[0] - 0.04, pr[1] - 0.04, 0.26), c_hit, 'padel', 'Padel racket')
    # the console corner: the console, the television, the disc's case; the ball
    ct = arc['console_top']
    P.hit_box('hit_console', (0.21, 0.27, 0.08), (ct[0], ct[1], ct[2] - 0.03), c_hit, 'console', 'Retro console')
    tvt = arc['tv_top']
    P.hit_box('hit_tv', (0.3, 0.44, 0.38), (tvt[0] - 0.02, tvt[1], tvt[2] - 0.18), c_hit, 'crt', 'The television')
    dr = arc['disc_rest']
    P.hit_box('hit_case', (0.16, 0.27, 0.03), (A.CASE['x'], A.CASE['y'], dr[2]), c_hit, 'disc', 'A yellow disc', rot_z=A.CASE['rot'])
    bl = arc['ball']
    P.hit_box('hit_ball', (0.25, 0.25, 0.24), (bl[0], bl[1], bl[2]), c_hit, 'ball', 'Football')

    # ---- camera poses (empties in Blender, JSON for the runtime)
    disp_center = Vector((P.DISPLAY_POS[0], P.DISPLAY_POS[1], F.DESK['top'] + 0.33))
    disp_normal = Vector((math.sin(P.DISPLAY_ROT), -math.cos(P.DISPLAY_ROT), 0))
    desk_cam = disp_center + disp_normal * 0.93 + Vector((0, 0, 0.035))
    folio_mid = Vector(shelf['mid']) + Vector((0, 0, 0.15))
    tt_c = Vector(turntable['center'])
    poses = {
        'home': {'pos': (0.95, -0.8, 1.5), 'target': (-0.42, 1.55, 1.0), 'fit': (3.2, 1.8)},
        'desk': {'pos': tuple(desk_cam), 'target': tuple(disp_center + Vector((0, 0, -0.005))), 'fit': (0.7, 0.45)},
        'shelf': {'pos': (-0.62, 0.86, 1.46), 'target': tuple(folio_mid), 'fit': (0.62, 0.42)},
        'record': {'pos': (-1.02, 0.82, 1.12), 'target': tuple(tt_c + Vector((0.0, 0.0, 0.07))), 'fit': (0.72, 0.44)},
        # standing at the right of the desk: the pendant stays out of the picture
        'window': {'pos': (0.5, 1.4, 1.5), 'target': (0.4, 2.6, 1.65), 'fit': (1.6, 1.05)},  # clear of the pendant, the lamp and the display (ray-cast search)
        # the desk top seen from the chair: phone, cards, CV, notebook, frame, sphere
        'objects': {'pos': (-0.08, 0.9, 1.42), 'target': (-0.06, 1.78, 0.76), 'fit': (1.62, 0.64)},
        # turn around: the side-quest wall, then the cork board up close
        'quests': {'pos': (-0.42, 0.28, 1.22), 'target': (R.X1, 0.36, 0.96), 'fit': (2.75, 2.2)},
        # the runner's corner: shoes under the window, the race number, the medal, the log on the sill
        'run': {'pos': (1.32, 0.86, 1.2), 'target': (0.72, R.Y1, 0.72), 'fit': (1.3, 1.62)},
        # crouching by the running shoes
        'shoes': {'pos': (1.0, 1.3, 0.4), 'target': (0.785, 1.965, 0.075), 'fit': (0.5, 0.31)},
        'board': {'pos': (0.42, C.BOARD['y'], C.BOARD['z']), 'target': (R.X1, C.BOARD['y'], C.BOARD['z']), 'fit': (1.36, 0.94)},
        # kneeling by the console corner: the stand from above, then the television's screen
        'console': {'pos': (0.64, -0.36, 1.02), 'target': (1.5, -0.48, 0.6), 'fit': (1.02, 0.68)},
        'crt': {'pos': (arc['screen_center'][0] - 0.46, arc['screen_center'][1], arc['screen_center'][2] + 0.045),
                'target': (arc['screen_center'][0], arc['screen_center'][1], arc['screen_center'][2] - 0.004), 'fit': (0.42, 0.31)},
    }
    for name, p in poses.items():
        empty(f'CAM_{name}', p['pos'], c_meta, target=list(p['target']))

    # ---- light anchors
    anchors = {
        'pendant': pendant['light_pos'],
        'desk_lamp': desk_lamp['light_pos'],
        'desk_lamp_aim': desk_lamp['aim'],
        'candle': side['flame'],
        'mushroom': lamp['light_pos'],
        'sconce': quests['light_pos'],
        'sconce_aim': quests['aim'],
        'paper_lantern': paper['light_pos'],
        'lantern': storm['flame'],
    }
    for i, pos in enumerate(fairy['lights']):
        anchors[f'fairy_{i}'] = pos
    # the glowing parts of the new lamps let their own light through
    for name in ('fairy_bulbs', 'ml_shade', 'ql_strip'):
        if name in bpy.data.objects:
            bpy.data.objects[name].visible_shadow = False

    # ---- per-vertex motion data (curtains breathe, leaves sway, the pendant swings)
    bpy.context.view_layer.update()
    pendant_top = R.H
    pendant_bottom = pendant['light_pos'][2] - 0.09
    for ob in [o for o in bpy.data.objects if o.get('sway')]:
        kind = ob['sway']
        ob = apply_modifiers(ob)
        if kind == 'curtain':
            top, bottom = float(ob['sway_top']), float(ob['sway_bottom'])
            write_sway(ob, kind, lambda c: (top - c.z) / (top - bottom), lambda c: c.x * 0.35)
        elif kind == 'leaf':
            base, height = float(ob['sway_base']), float(ob['sway_height'])
            write_sway(ob, kind, lambda c: (c.z - base) / height, lambda c: c.x * 3.1 + c.y * 1.7 + c.z * 2.3)
        elif kind == 'pendant':
            write_sway(ob, kind, lambda c: (pendant_top - c.z) / (pendant_top - pendant_bottom), lambda c: 0.0)

    # ---- finalize bake groups: apply modifiers, merge, unwrap into one atlas each
    bpy.context.view_layer.update()
    baked = {}
    for g in BAKE_GROUPS:
        coll = bpy.data.collections[f'BAKE_{g}']
        objs = [o for o in coll.all_objects if o.type in ('MESH', 'CURVE')]
        baked[g] = join(objs, f'bake_{g}', coll)
        tag(baked[g], bake=g)
        unwrap(baked[g])
    # the closer a visitor gets to a face, the more of the atlas it is given; a group that has not
    # changed since the last build keeps its atlas, and so its bake
    atlas_file = os.path.join(OUT, 'atlas.npz')
    last = dict(np.load(atlas_file)) if os.path.exists(atlas_file) and os.environ.get('REPACK') != '1' else {}
    canon = {g: attention.canon(m) for g, m in baked.items()}
    # (KEEP=walls,props: these were only nudged, by less than the bake can tell. Same corners in the
    # same order, so the atlas and the bake they have still fit)
    nudged = [g for g in os.environ.get('KEEP', '').split(',') if g in baked and len(last.get(f'{g}_uv', ())) == len(canon[g][1])]
    fresh = [g for g in baked if str(last.get(f'{g}_is', '')) != canon[g][0] and g not in nudged]
    close = attention.density([baked[g] for g in fresh], poses, [baked[g] for g in baked if g not in fresh])
    keep = {}
    for g, merged in baked.items():
        layer = merged.data.uv_layers['BakeUV'].data
        if g in fresh:
            usual, n, hidden = attention.weigh(merged, close[merged.name])
            pack(merged)
            layer = merged.data.uv_layers['BakeUV'].data
            uv = np.zeros(len(layer) * 2, np.float32)
            layer.foreach_get('uv', uv)
            print(f'[atlas] {g}: {n} islands, {hidden:.0%} of the surface out of sight, {usual:.0f} pixels a metre where it shows')
        else:
            uv = np.empty((len(layer), 2), np.float32)
            uv[canon[g][1]] = last[f'{g}_uv']
            layer.foreach_set('uv', uv.reshape(-1))
            print(f'[atlas] {g}:', 'nudged, atlas kept' if g in nudged else 'unchanged')
        keep[f'{g}_uv'], keep[f'{g}_is'] = uv.reshape(-1, 2)[canon[g][1]], np.array(canon[g][0])
        surf = surfaces.finalize(merged)
        print(f'[surfaces] {g}:', '; '.join(f"{k} = {', '.join(sorted(v))}" for k, v in surf.items()))
    np.savez_compressed(atlas_file, **keep)
    # tidy empties used as parents
    for ob in list(bpy.data.objects):
        if ob.type == 'EMPTY' and not ob.name.startswith('CAM_') and not ob.children:
            bpy.data.objects.remove(ob, do_unlink=True)
    # dynamic objects: apply modifiers so the export matches the bake
    for ob in list(c_dyn.all_objects):
        if ob.type in ('MESH', 'CURVE') and (ob.modifiers or ob.type == 'CURVE'):
            apply_modifiers(ob)

    L.evening(anchors)
    setup_render()

    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'studio.blend'), compress=True)

    # ---- runtime metadata (three.js coordinates)
    meta = {
        'version': 1,
        'generated': time.strftime('%Y-%m-%d'),
        'poses': {k: {'pos': blender_to_three(v['pos']), 'target': blender_to_three(v['target']), 'fit': list(v['fit'])} for k, v in poses.items()},
        'screen': {'size': [P.SCREEN_W, P.SCREEN_H], 'pixels': [1600, 1000]},
        'folios': [{'id': fid, 'object': f'folio_{i:02d}', 'color': col} for i, (fid, col) in enumerate(zip(P.FOLIO_IDS, P.FOLIO_COLORS))],
        'dossier': {k: v for k, v in P.DOSSIER.items()},
        'objects': {k: blender_to_three(v) for k, v in {
            **desk['anchors'],
            'runlog': (runlog_pos[0], runlog_pos[1], runlog_pos[2] + 0.03),
            'shoes': gear['shoes'], 'medal': medal['anchor'], 'drawing': drawing,
            'throw': throw['hang'], 'pouf': pouf['top'], 'lamp': lamp['top'],
            'board': quests['board'], 'poster': quests['poster'], 'kettlebell': quests['kettlebell'], 'padel': quests['padel'], 'bench': quests['bench'], 'hub': quests['hub'],
            'clock': clock['pos'], 'basket': basket['top'], 'lantern': storm['top'], 'garden': (-0.5, O.RAIL_Y, 1.12), **({'telescope': scope} if scope else {}),
            'console': arc['console_top'], 'crt': arc['tv_top'], 'disc': arc['disc_rest'], 'ball': (arc['ball'][0], arc['ball'][1], arc['ball'][2] * 2),
            **({'bib': gear['bib']} if 'bib' in gear else {}),
        }.items()},
        'quests': {k: blender_to_three(v['pos']) for k, v in quests['cards'].items()},
        'questSize': {k: list(v['size']) for k, v in quests['cards'].items()},
        'hubScreen': {'center': blender_to_three(quests['hub']), 'size': list(quests['hub_size'])},
        'runlog': {k: v for k, v in C.RUNLOG.items()},
        # the console: where the screen is, the lid's hinge (it lifts about Blender's +y), the disc's two places
        'arcade': {
            'screen': {'center': blender_to_three(arc['screen_center']), 'size': list(arc['screen_size'])},
            'lidHinge': blender_to_three(arc['lid_hinge']), 'lidAxis': blender_to_three((0.0, 1.0, 0.0)),
            'discRest': blender_to_three(arc['disc_rest']), 'discSlot': blender_to_three(arc['disc_slot']), 'discR': arc['disc_r'],
        },
        # books are read lying open here, on the desk in front of the keyboard
        'reading': {'spot': blender_to_three((F.DESK['x'], 1.56, F.DESK['top']))},
        'lights': {k: blender_to_three(v) for k, v in anchors.items() if not k.endswith('_aim')},
        'flame': blender_to_three(side['flame']),
        'flames': [blender_to_three(side['flame']), blender_to_three(storm['flame'])],
        'pendantPivot': blender_to_three((pendant['light_pos'][0], pendant['light_pos'][1], R.H)),
        'room': {'min': blender_to_three((R.X0, R.Y1, 0)), 'max': blender_to_three((R.X1, R.Y0, R.H))},
        # the arm rests pointing along +x (the room); degrees about the upright axis reach the grooves
        'tonearm': {'pivot': blender_to_three(turntable['pivot']), **turntable['angles']},
        'clock': blender_to_three(C.CLOCK),
        'surfaces': [list(r[1:]) for r in surfaces.TABLE],
        'floorSurface': surfaces.INDEX['floor'],
        # the sun: its direction and its light (as a matt white surface facing it would give it back);
        # for its beams in the air the window's plane, its clear panes and the desk top
        'sun': {
            'dir': blender_to_three(L.SUN_DIR),
            'light': [round(L.SUN_STRENGTH / math.pi * c, 4) for c in L.SUN_COLOUR],
            'plane': -R.GLASS_Y,
            'panes': [[round(v, 4) for v in p] for p in R.clear_panes()],
            'desk': {'y': F.DESK['top'], 'rect': [F.DESK['x'] - F.DESK['w'] / 2, -(F.DESK['y'] + F.DESK['d'] / 2), F.DESK['x'] + F.DESK['w'] / 2, -(F.DESK['y'] - F.DESK['d'] / 2)]},
        },
        'window': {
            'center': blender_to_three((0, R.GLASS_Y, (R.WIN_Z0 + R.WIN_Z1) / 2)),
            'size': [R.WIN_X1 - R.WIN_X0, R.WIN_Z1 - R.WIN_Z0],
        },
        'atlases': BAKE_GROUPS,
        'states': ['evening', 'day'],
    }
    # how bright each light map is, for the groups that keep the bake they have (bake.py adds the rest)
    scales = os.path.join(OUT, 'bake_meta.json')
    if os.path.exists(scales):
        with open(scales) as fh:
            meta['bake'] = {g: v for g, v in json.load(fh).items() if g in baked and g not in fresh}
    with open(os.path.join(PUBLIC, 'models', 'studio.json'), 'w') as fh:
        json.dump(meta, fh, indent=2)
    with open(os.path.join(OUT, 'anchors.json'), 'w') as fh:
        json.dump(anchors, fh, indent=2)
    print(f'[build] done in {time.time() - t0:.1f}s; objects={len(bpy.data.objects)}')


def unwrap(ob):
    """Smart-project a merged mesh into islands that are all at one scale."""
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    me = ob.data
    for layer in list(me.uv_layers):
        if layer.name != 'ArtUV':
            me.uv_layers.remove(layer)
    bake_uv = me.uv_layers.new(name='BakeUV')
    me.uv_layers.active = bake_uv
    bake_uv.active_render = True
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    # cloth keeps the unwrap it was woven with: one island per side instead of the dozens of
    # scraps a projection would cut a draped sheet into (they showed as blotches in the light)
    keep = {i for i, m in enumerate(me.materials) if m and m.name in SHEET_MATERIALS}
    if keep and 'ArtUV' in me.uv_layers:
        bpy.ops.object.mode_set(mode='OBJECT')
        art = me.uv_layers['ArtUV'].data
        bk = me.uv_layers['BakeUV'].data
        for poly in me.polygons:
            if poly.material_index not in keep:
                continue
            uvs = [art[li].uv.copy() for li in poly.loop_indices]
            area = sum(uvs[i].x * uvs[(i + 1) % len(uvs)].y - uvs[(i + 1) % len(uvs)].x * uvs[i].y for i in range(len(uvs))) / 2
            if abs(area) < 1e-9:
                continue  # the hem between the two sides stays where the projection put it
            shift = 20.0 if area > 0 else 40.0  # the upper side and the underside, well apart
            for li, uv in zip(poly.loop_indices, uvs):
                bk[li].uv = (uv.x + shift, uv.y + 20.0)
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode='OBJECT')
    ob.select_set(False)


def pack(ob):
    """Pack the islands into 0-1: four texels apart at 2048, one in the smallest previews."""
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    ob.data.uv_layers.active = ob.data.uv_layers['BakeUV']
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=True, margin_method='FRACTION', margin=0.002)
    bpy.ops.object.mode_set(mode='OBJECT')
    ob.select_set(False)


def setup_render():
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 256
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 8
    sc.cycles.diffuse_bounces = 5
    sc.cycles.glossy_bounces = 3
    sc.cycles.transmission_bounces = 4
    sc.cycles.caustics_reflective = False
    sc.cycles.caustics_refractive = False
    sc.cycles.sample_clamp_indirect = 8.0
    sc.view_settings.view_transform = 'AgX'
    try:
        sc.view_settings.look = 'AgX - Base Contrast'
    except TypeError:
        sc.view_settings.look = 'None'
    sc.view_settings.exposure = 0.0
    sc.render.resolution_x = 1600
    sc.render.resolution_y = 900
    sc.render.film_transparent = False


if __name__ == '__main__':
    build()
