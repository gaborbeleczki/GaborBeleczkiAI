"""Two lighting states that the browser cross-fades between. Both start from a photographed sky.

evening: dawn-blue sky outside, warm 2700 K lamps, the display glowing, two candles.
day:     sunset sky, a low sun through the window, lamps off.
"""

from __future__ import annotations

import math
import os

import bpy
from mathutils import Vector

from . import materials as M
from .room import GLASS_Y, WIN_X0, WIN_X1, WIN_Z0, WIN_Z1
from .util import kelvin

LIGHTS_COLL = 'LIGHTS'


def _coll():
    c = bpy.data.collections.get(LIGHTS_COLL)
    if c is None:
        c = bpy.data.collections.new(LIGHTS_COLL)
        bpy.context.scene.collection.children.link(c)
    return c


def clear_lights():
    c = bpy.data.collections.get(LIGHTS_COLL)
    if c:
        for ob in list(c.objects):
            bpy.data.objects.remove(ob, do_unlink=True)


def point(name, loc, watts, color, radius=0.05):
    ld = bpy.data.lights.new(name, 'POINT')
    ld.energy = watts
    ld.color = color
    ld.shadow_soft_size = radius
    ob = bpy.data.objects.new(name, ld)
    ob.location = loc
    _coll().objects.link(ob)
    return ob


def spot(name, loc, aim, watts, color, size_deg=95, blend=0.7, radius=0.03):
    ld = bpy.data.lights.new(name, 'SPOT')
    ld.energy = watts
    ld.color = color
    ld.spot_size = math.radians(size_deg)
    ld.spot_blend = blend
    ld.shadow_soft_size = radius
    ob = bpy.data.objects.new(name, ld)
    ob.location = loc
    direction = Vector(aim) - Vector(loc)
    ob.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
    _coll().objects.link(ob)
    return ob


def area(name, loc, size, watts, color, rot, portal=False):
    ld = bpy.data.lights.new(name, 'AREA')
    ld.shape = 'RECTANGLE'
    ld.size = size[0]
    ld.size_y = size[1]
    ld.energy = watts
    ld.color = color
    if portal:
        try:
            ld.cycles.is_portal = True
        except AttributeError:
            pass
    ob = bpy.data.objects.new(name, ld)
    ob.location = loc
    ob.rotation_euler = rot
    _coll().objects.link(ob)
    return ob


def sun(name, direction, strength, color, angle_deg=0.6):
    ld = bpy.data.lights.new(name, 'SUN')
    ld.energy = strength
    ld.color = color
    ld.angle = math.radians(angle_deg)
    ob = bpy.data.objects.new(name, ld)
    ob.rotation_euler = Vector(direction).to_track_quat('-Z', 'Y').to_euler()
    _coll().objects.link(ob)
    return ob


SUN_DIR = (0.42, -0.82, -0.38)      # the way the light travels
SUN_STRENGTH, SUN_COLOUR = 4.6, kelvin(5000)
HDRI = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'assets', 'hdri'))


def world_hdri(file, strength, yaw_deg, name, clamp=40.0, tint=(1.0, 1.0, 1.0)):
    """A photographed sky (Poly Haven, CC0) lights the room through the window. `yaw_deg` turns it
    so that the right part of it looks in; `clamp` keeps its own sun from making fireflies (the
    sunbeam is a light of its own, with a clean edge)."""
    w = bpy.data.worlds.get(name) or bpy.data.worlds.new(name)
    try:
        w.use_nodes = True
    except Exception:
        pass
    nt = w.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputWorld')
    bg = nt.nodes.new('ShaderNodeBackground')
    bg.inputs['Strength'].default_value = strength
    tc = nt.nodes.new('ShaderNodeTexCoord')
    mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Rotation'].default_value = (0.0, 0.0, math.radians(yaw_deg))
    env = nt.nodes.new('ShaderNodeTexEnvironment')
    env.image = bpy.data.images.load(os.path.join(HDRI, file), check_existing=True)
    nt.links.new(tc.outputs['Generated'], mp.inputs['Vector'])
    nt.links.new(mp.outputs['Vector'], env.inputs['Vector'])
    low = nt.nodes.new('ShaderNodeVectorMath')
    low.operation = 'MINIMUM'
    low.inputs[1].default_value = (clamp,) * 3
    mul = nt.nodes.new('ShaderNodeVectorMath')
    mul.operation = 'MULTIPLY'
    mul.inputs[1].default_value = tint
    nt.links.new(env.outputs['Color'], low.inputs[0])
    nt.links.new(low.outputs[0], mul.inputs[0])
    nt.links.new(mul.outputs[0], bg.inputs['Color'])
    nt.links.new(bg.outputs['Background'], out.inputs['Surface'])
    bpy.context.scene.world = w
    return w


def set_emission_strength(mat_name: str, value: float):
    m = bpy.data.materials.get(mat_name)
    if not m:
        return
    for n in m.node_tree.nodes:
        if n.type == 'BSDF_PRINCIPLED':
            M.set_in(n, 'Emission Strength', value)


def portal():
    w = WIN_X1 - WIN_X0
    h = WIN_Z1 - WIN_Z0
    return area('window_portal', (0, GLASS_Y + 0.02, (WIN_Z0 + WIN_Z1) / 2), (w, h), 0, (1, 1, 1), (math.radians(-90), 0, 0), portal=True)


def cozy(anchors: dict, on: bool):
    """Fairy lights, the little lamp on the sideboard and the picture light over the cork board:
    on in the evening, off by day."""
    if on:
        for k, p in anchors.items():
            if k.startswith('fairy_'):
                point(k, p, 1.3, kelvin(2400), 0.02)
        if 'mushroom' in anchors:
            point('mushroom', anchors['mushroom'], 7.0, kelvin(2600), 0.05)
        if 'paper_lantern' in anchors:
            point('paper_lantern', anchors['paper_lantern'], 13.0, kelvin(2650), 0.045)
        if 'lantern' in anchors:
            point('lantern', anchors['lantern'], 1.1, kelvin(1900), 0.008)
        if 'sconce' in anchors:
            spot('sconce', anchors['sconce'], anchors['sconce_aim'], 16.0, kelvin(2800), 125, 0.85, 0.04)
    set_emission_strength('bulb_fairy', 3.0 if on else 0.0)
    set_emission_strength('shade_glow', 2.0 if on else 0.0)
    set_emission_strength('strip_glow', 2.5 if on else 0.0)


def evening(anchors: dict):
    clear_lights()
    world_hdri('kiara_1_dawn_1k.hdr', 0.33, -30, 'sky_evening')
    warm = kelvin(2700)
    point('pendant', anchors['pendant'], 38, warm, 0.05)
    spot('desk_lamp', anchors['desk_lamp'], anchors['desk_lamp_aim'], 22, kelvin(2900), 100, 0.75, 0.03)
    point('candle', anchors['candle'], 1.4, kelvin(1900), 0.012)
    # soft cool fill so shadow sides read as blue-hour rather than black
    area('fill_window', (0, 2.0, 1.7), (2.3, 1.4), 15, (0.62, 0.72, 1.0), (math.radians(-90), 0, 0))
    portal()
    cozy(anchors, True)
    set_emission_strength('screen_glow', 2.2)
    set_emission_strength('pendant_inner', 1.5)
    set_emission_strength('bulb_warm', 4.0)
    set_emission_strength('city_evening', 1.0)


def sun_only(anchors: dict):
    """The day's sun and nothing else, for a map of where it falls. At this strength the light a
    matt white surface gives back is how squarely the sun meets it: 0 in the shade, 1 face on."""
    day(anchors)
    for ob in list(_coll().objects):
        if ob.data.type == 'SUN':
            ob.data.energy, ob.data.color = math.pi, (1.0, 1.0, 1.0)
        else:
            bpy.data.objects.remove(ob, do_unlink=True)
    bpy.context.scene.world = None
    for name in ('screen_glow', 'city_evening'):
        set_emission_strength(name, 0.0)


def day(anchors: dict):
    clear_lights()
    world_hdri('venice_sunset_1k.hdr', 3.3, -30, 'sky_day', clamp=30.0)
    # low sun through the window, travelling towards +x, -y and down. Two degrees across, like a
    # sun behind thin haze: shadows start sharp at the sash and soften on their way to the floor
    sun('sun', SUN_DIR, SUN_STRENGTH, SUN_COLOUR, 2.0)
    area('fill_window', (0, 2.0, 1.7), (2.3, 1.4), 30, (0.92, 0.96, 1.0), (math.radians(-90), 0, 0))
    portal()
    cozy(anchors, False)
    set_emission_strength('screen_glow', 1.6)
    set_emission_strength('pendant_inner', 0.0)
    set_emission_strength('bulb_warm', 0.0)
    set_emission_strength('city_evening', 1.0)
