"""Physically based clear sky as an HDR panorama: python clear_sky.py out.hdr <sun height deg> [haze 0..10] [ozone] [width]"""
import sys, math, bpy
out, el = sys.argv[1], float(sys.argv[2]); haze = float(sys.argv[3]) if len(sys.argv) > 3 else 1; oz = float(sys.argv[4]) if len(sys.argv) > 4 else 1; W = int(sys.argv[5]) if len(sys.argv) > 5 else 2048
bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.samples = 16; s.cycles.use_denoising = False; s.cycles.use_adaptive_sampling = False; w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; n = w.node_tree; bg = next(q for q in n.nodes if q.type == 'BACKGROUND'); t = n.nodes.new('ShaderNodeTexSky'); types = [i.identifier for i in t.bl_rna.properties['sky_type'].enum_items]; t.sky_type = 'MULTIPLE_SCATTERING' if 'MULTIPLE_SCATTERING' in types else types[-1]; t.sun_disc = True; t.sun_elevation = math.radians(el); t.sun_rotation = math.radians(90); t.sun_size = math.radians(.545)
for k, v in (('air_density', 1), ('dust_density', haze), ('aerosol_density', haze), ('ozone_density', oz), ('altitude', 100)):
    if hasattr(t, k): setattr(t, k, v)
n.links.new(t.outputs[0], bg.inputs[0]); bg.inputs[1].default_value = 1
c = bpy.data.cameras.new('c'); o = bpy.data.objects.new('c', c); s.collection.objects.link(o); s.camera = o; o.rotation_euler = (math.pi / 2, 0, 0); c.type = 'PANO'
(c if hasattr(c, 'panorama_type') else c.cycles).panorama_type = 'EQUIRECTANGULAR'
r = s.render; r.resolution_x = W; r.resolution_y = W // 2; r.filepath = out; r.image_settings.file_format = 'HDR'; s.view_settings.view_transform = 'Raw' if 'Raw' in [i.name for i in s.view_settings.bl_rna.properties['view_transform'].enum_items] else 'Standard'; bpy.ops.render.render(write_still=True); print('types', types, t.sky_type)
