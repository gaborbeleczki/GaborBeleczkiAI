## Time of day and weather: sky, sun or floodlights, fog, exposure and what falls from the sky.
class_name Daylight
extends Node3D

const TOD: Array = ["day", "golden", "dusk", "night"]
var flood: float
var crowd := Vector3.ONE
var soft: float = 0.5
var night: bool
var wet: float = 0.0
var snow: float = 0.0
var env: Environment
var suns: Array[DirectionalLight3D] = []
var _low: bool
var _az: float
var _el: float

## behind a high stand the sun would leave the whole pitch in the dark: raise it until the shadow ends on the near third
func lift(roof: float) -> void:
	if not _low:
		return
	_el = clampf(atan(roof / 34.0), _el, 1.0)
	var s := Vector3(cos(_el) * cos(_az), sin(_el), cos(_el) * sin(_az))
	suns[0].basis = Basis.looking_at(-s)
	env.sky.sky_material.set_shader_parameter("sun", s)

## lighter graphics in the middle of a match
## edges that get softer with distance take many random samples: grainy and slow with four floodlights
func _edge(quality: int) -> float:
	return soft if quality > 2 and not night else 0.0

func lighten(quality: int) -> void:
	env.glow_enabled = quality > 0
	env.ssao_enabled = quality > 1
	env.ssil_enabled = quality > 2
	for i in suns.size():
		suns[i].shadow_enabled = i < [1, 2, 4, 4][quality]
		suns[i].light_angular_distance = _edge(quality)

## city: light values of a district; without them this is a stadium with floodlights
func _init(tod: String, weather: String, quality: int, seed_: float = 0.0, city: Dictionary = {}) -> void:
	night = tod == "night" or tod == "dusk"
	var az: float = 0.9
	var el: float = { "day": 0.80, "golden": 0.34, "dusk": 0.12, "night": 0.95 }[tod]
	var sun := Vector3(cos(el) * cos(az), sin(el), cos(el) * sin(az))
	var street: bool = not city.is_empty()
	if street:
		sun = Vector3(city.sun[0], city.sun[1], city.sun[2])
		az = atan2(sun.z, sun.x)
		el = asin(sun.y)
	var L: Dictionary = {
		"day": { "c": Color(1, 0.955, 0.88), "i": 2.1, "amb": 0.6, "exp": 1.0, "fog": Color(0.62, 0.74, 0.88), "d": 0.00036, "crowd": Vector3(0.80, 0.80, 0.83), "flood": 0.0 },
		"golden": { "c": Color(1, 0.87, 0.71), "i": 2.5, "amb": 0.72, "exp": 1.0, "fog": Color(0.84, 0.7, 0.58), "d": 0.0005, "crowd": Vector3(0.74, 0.65, 0.57), "flood": 0.2 },
		"dusk": { "c": Color(1, 0.95, 0.88), "i": 1.25, "amb": 1.6, "exp": 1.0, "fog": Color(0.2, 0.2, 0.34), "d": 0.0007, "crowd": Vector3(0.36, 0.36, 0.47), "flood": 0.8 },
		"night": { "c": Color(0.97, 0.985, 1), "i": 1.45, "amb": 6.0, "exp": 1.0, "fog": Color(0.02, 0.028, 0.05), "d": 0.0007, "crowd": Vector3(0.34, 0.36, 0.41), "flood": 1.0 } }[tod]
	if street:
		L.fog = Color(city.fog[0], city.fog[1], city.fog[2])
		L.d = city.fogD * 0.4
		match tod:
			"day": L.merge({ "i": 1.5, "amb": 0.4 }, true)
			"golden": L.merge({ "i": 1.95, "amb": 0.58 }, true)
			"night": L.merge({ "c": Color(0.72, 0.8, 1), "i": 0.26, "amb": 5.5, "exp": 1.2 }, true)
			"dusk": L.merge({ "c": Color(1, 0.72, 0.6), "i": 0.5, "amb": 2.0, "exp": 1.15 }, true)
	var overcast: bool = weather != "clear" and not night
	if overcast:
		L.i *= 0.42 if weather == "cloudy" else 0.18
		L.amb *= 1.25
		L.c = L.c.lerp(Color.WHITE, 0.7)
		L.fog = L.fog.lerp(Color(0.62, 0.66, 0.7), 0.8)
		L.crowd *= 0.82
		L.exp *= 1.1
	if not street:
		L.d *= { "rain": 3.0, "fog": 9.0, "snow": 3.6 }.get(weather, 1.0)
	flood = L.flood
	crowd = L.crowd
	wet = 1.0 if weather == "rain" else 0.0
	snow = 0.55 if weather == "snow" else 0.0
	env = Environment.new()
	env.background_mode = Environment.BG_SKY
	var sky := Sky.new()
	sky.process_mode = Sky.PROCESS_MODE_QUALITY
	sky.radiance_size = Sky.RADIANCE_SIZE_128
	sky.sky_material = MeshKit.shader("res://stadium/sky.gdshader", { "sun": Vector3(0.7, 0.05, 0.7).normalized() if tod == "dusk" else sun, "tod": float(TOD.find(tod)), "cloud": 0.12 if weather == "clear" else (0.75 if weather == "cloudy" else 1.0), "seed": seed_ })
	env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.ambient_light_energy = L.amb
	env.tonemap_mode = Environment.TONE_MAPPER_AGX
	env.tonemap_exposure = L.exp
	env.fog_enabled = true
	env.fog_light_color = L.fog
	env.fog_light_energy = 1.0
	env.fog_density = L.d
	env.fog_sky_affect = 0.35 if weather == "fog" else 0.0
	env.glow_enabled = quality > 0
	env.glow_intensity = 0.5 if not night else 0.7
	env.glow_bloom = 0.02
	env.glow_hdr_threshold = 1.1
	env.adjustment_enabled = true
	env.adjustment_saturation = { "day": 1.12, "golden": 1.2 }.get(tod, 1.24)
	env.adjustment_contrast = 1.18
	if street:
		env.adjustment_saturation = { "day": 1.1, "golden": 1.06, "dusk": 0.98, "night": 1.1 }[tod]
		env.adjustment_contrast = { "day": 1.16, "golden": 1.14, "dusk": 1.08, "night": 1.04 }[tod]
	if quality > 1:
		env.ssao_enabled = true
		env.ssao_radius = 0.7
		env.ssao_intensity = 1.6
	if quality > 2:
		env.ssil_enabled = true
		env.ssil_intensity = 0.7
	var we := WorldEnvironment.new()
	we.environment = env
	add_child(we)
	# at night four banks of floodlights give every player four soft shadows
	var dirs: Array = [sun]
	if night and not street:
		dirs = [Vector3(0.62, 0.72, 0.46), Vector3(-0.58, 0.72, -0.44), Vector3(-0.60, 0.72, 0.47), Vector3(0.57, 0.72, -0.45)]
	for i in dirs.size():
		var l := DirectionalLight3D.new()
		l.light_color = L.c
		l.light_energy = L.i / dirs.size() * ([1.5, 1.1, 0.8, 0.6][i] if dirs.size() > 1 else 1.0)
		soft = 0.5 if not overcast else 3.0
		l.light_angular_distance = _edge(quality)
		l.shadow_enabled = i < [1, 2, 4, 4][quality]
		l.shadow_blur = 1.4 if night else 1.0
		l.shadow_opacity = 0.9 if not overcast else 0.6
		l.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_4_SPLITS if street or not night else DirectionalLight3D.SHADOW_PARALLEL_2_SPLITS
		l.directional_shadow_max_distance = 120.0 if street else (170.0 if not night else 110.0)
		l.directional_shadow_split_1 = 0.09 if street or not night else 0.4
		l.directional_shadow_split_2 = 0.22
		l.directional_shadow_split_3 = 0.45
		l.directional_shadow_blend_splits = true
		l.sky_mode = DirectionalLight3D.SKY_MODE_LIGHT_ONLY
		l.basis = Basis.looking_at(-dirs[i].normalized())
		if night and not street: # the stands stand below the lamps and must not darken the pitch
			l.shadow_caster_mask = 1
		add_child(l)
		suns.append(l)
	_low = tod == "golden" or tod == "day"
	_az = az
	_el = el
	if weather == "rain" or weather == "snow":
		var mm := MultiMesh.new()
		mm.transform_format = MultiMesh.TRANSFORM_3D
		mm.mesh = QuadMesh.new()
		mm.mesh.material = MeshKit.shader("res://stadium/fall.gdshader", { "snow": snow * 2.0, "col": Vector3(0.7, 0.76, 0.85) * (0.5 if night else 1.0) })
		mm.instance_count = 5000 if quality > 1 else 2500
		for i in mm.instance_count:
			mm.set_instance_transform(i, Transform3D.IDENTITY)
		mm.custom_aabb = AABB(Vector3(-900, -10, -900), Vector3(1800, 100, 1800))
		var f := MultiMeshInstance3D.new()
		f.multimesh = mm
		f.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		add_child(f)
