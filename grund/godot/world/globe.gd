## The world to choose the next city from: a chalk-and-asphalt globe, and a football that flies there.
class_name Globe
extends Control

signal picked(c: Dictionary)

var cities: Array
var from: Dictionary
var sel: Dictionary
var shift: float = -0.13 ## the globe stands beside the card
var _open: Callable
var _v := SubViewport.new()
var _cam := Camera3D.new()
var _ball := MeshInstance3D.new()
var _arc: MeshInstance3D = null
var _path := PackedVector3Array()
var _pins: Array = []
var _lat: float
var _lon: float
var _tla: float
var _tlo: float
var _dist: float = 5.2
var _fly: float = -1.0
var _drag: bool = false
signal _landed()

static func on(lat: float, lon: float, r: float = 1.0) -> Vector3:
	var a: float = deg_to_rad(lat)
	var b: float = deg_to_rad(lon)
	return Vector3(cos(a) * sin(b), sin(a), cos(a) * cos(b)) * r

func _init(cities_: Array, from_: Dictionary, open: Callable) -> void:
	cities = cities_
	from = from_
	sel = from_
	_open = open
	set_anchors_preset(Control.PRESET_FULL_RECT)
	var box := SubViewportContainer.new()
	box.stretch = true
	box.set_anchors_preset(Control.PRESET_FULL_RECT)
	box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(box)
	_v.own_world_3d = true
	_v.msaa_3d = Viewport.MSAA_4X
	box.add_child(_v)
	var we := WorldEnvironment.new()
	var e := Environment.new()
	e.background_mode = Environment.BG_COLOR
	e.background_color = Color("14181b")
	e.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	e.ambient_light_color = Color("aab8c4")
	e.ambient_light_energy = 0.45
	e.glow_enabled = true
	we.environment = e
	_v.add_child(we)
	_v.add_child(_cam)
	_cam.fov = 32.0
	var sun := DirectionalLight3D.new()
	sun.light_color = Color("fff1d8")
	sun.light_energy = 1.5
	sun.basis = Basis.looking_at(Vector3(3, -2.6, -8))
	_cam.add_child(sun)
	var world := MeshInstance3D.new()
	world.mesh = _sphere()
	var m := StandardMaterial3D.new()
	m.albedo_texture = City.picture("globe.webp")
	m.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
	m.roughness = 0.85
	world.material_override = m
	_v.add_child(world)
	var halo := MeshInstance3D.new()
	halo.mesh = SphereMesh.new()
	halo.mesh.radius = 1.13
	halo.mesh.height = 2.26
	halo.material_override = MeshKit.shader("res://world/globe.gdshader")
	_v.add_child(halo)
	# stars
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.mesh = QuadMesh.new()
	mm.mesh.size = Vector2(0.03, 0.03)
	var sm := StandardMaterial3D.new()
	sm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	sm.albedo_color = Color("8d979c")
	mm.mesh.material = sm
	mm.instance_count = 900
	var r := RandomNumberGenerator.new()
	r.seed = 7
	for i in 900:
		var d := Vector3(r.randfn(), r.randfn(), r.randfn()).normalized()
		mm.set_instance_transform(i, Transform3D(Basis.looking_at(d, Vector3.UP if absf(d.y) < 0.95 else Vector3.RIGHT), d * 18.0))
	var st := MultiMeshInstance3D.new()
	st.multimesh = mm
	_v.add_child(st)
	_ball.mesh = SphereMesh.new()
	_ball.mesh.radius = 0.035
	_ball.mesh.height = 0.07
	var bm := StandardMaterial3D.new()
	bm.emission_enabled = true
	bm.emission = Color.WHITE
	bm.emission_energy_multiplier = 0.4
	_ball.material_override = bm
	_ball.visible = false
	_v.add_child(_ball)
	for c in cities:
		var p := Pin.new(City.ls(c.name), open.call(c))
		p.pressed.connect(func() -> void:
			if _fly < 0.0:
				picked.emit(c))
		_pins.append(p)
		add_child(p)
	_tla = from.lat - 8.0
	_tlo = from.lon
	_lat = _tla
	_lon = _tlo - 40.0

## seen from outside, longitude grows to the right
static func _sphere() -> ArrayMesh:
	var s := SurfaceTool.new()
	s.begin(Mesh.PRIMITIVE_TRIANGLES)
	var A: int = 96
	var B: int = 48
	for j in B + 1:
		for i in A + 1:
			var p: Vector3 = on(90.0 - j * 180.0 / B, i * 360.0 / A - 180.0)
			s.set_normal(p)
			s.set_uv(Vector2(float(i) / A, float(j) / B))
			s.add_vertex(p)
	for j in B:
		for i in A:
			var a: int = j * (A + 1) + i
			for k in [a, a + 1, a + A + 2, a, a + A + 2, a + A + 1]:
				s.add_index(k)
	return s.commit()

func select(c: Dictionary) -> void:
	sel = c
	var d: float = wrapf(c.lon - from.lon, -180.0, 180.0)
	_tla = clampf((c.lat + from.lat) / 2.0 - 6.0, -40.0, 48.0)
	_tlo = from.lon + d * 0.6
	_tlo += roundf((_lon - _tlo) / 360.0) * 360.0
	if _arc:
		_arc.queue_free()
		_arc = null
	_path = []
	if c.id == from.id:
		return
	var a: Vector3 = on(from.lat, from.lon)
	var b: Vector3 = on(c.lat, c.lon)
	var lift: float = 0.06 + a.angle_to(b) * 0.2
	for i in 91:
		_path.append(a.slerp(b, i / 90.0) * (1.004 + sin(PI * i / 90.0) * lift))
	var s := SurfaceTool.new()
	s.begin(Mesh.PRIMITIVE_TRIANGLES)
	for i in 91:
		var t: Vector3 = (_path[mini(90, i + 1)] - _path[maxi(0, i - 1)]).normalized()
		var u: Vector3 = _path[i].normalized()
		var w: Vector3 = t.cross(u).normalized()
		for k in 7:
			var g: float = k * TAU / 6.0
			s.set_uv(Vector2(i / 90.0, k / 6.0))
			s.add_vertex(_path[i] + (u * sin(g) + w * cos(g)) * 0.0055)
	for i in 90:
		for k in 6:
			var q: int = i * 7 + k
			for n in [q, q + 7, q + 1, q + 1, q + 7, q + 8]:
				s.add_index(n)
	_arc = MeshInstance3D.new()
	_arc.mesh = s.commit()
	_arc.material_override = MeshKit.shader("res://world/route.gdshader")
	_arc.material_override.set("render_priority", 1)
	_v.add_child(_arc)

func flight() -> void:
	if _path.is_empty():
		return
	_fly = 0.0
	_ball.visible = true
	await _landed

func _at(u: float) -> Vector3:
	var x: float = u * 90.0
	var i: int = mini(89, int(x))
	return _path[i].lerp(_path[i + 1], x - i)

func _process(dt: float) -> void:
	var dist: float = 4.1
	if _fly >= 0.0:
		_fly = minf(1.0, _fly + dt / 2.6)
		var u: float = smoothstep(0.0, 1.0, _fly)
		var p: Vector3 = _at(u)
		_ball.position = p
		_tla = rad_to_deg(asin(clampf(p.y / p.length(), -1.0, 1.0))) - 5.0
		var lo: float = rad_to_deg(atan2(p.x, p.z))
		_tlo = lo + roundf((_lon - lo) / 360.0) * 360.0
		dist = 4.1 - sin(PI * u) * 0.6 - u * 1.3
		if _fly >= 1.0:
			_fly = -1.0
			_landed.emit()
	_lat = MatchView._damp(_lat, _tla, 4.5, dt)
	_lon = MatchView._damp(_lon, _tlo, 4.5, dt)
	_dist = MatchView._damp(_dist, dist, 3.0, dt)
	var d: Vector3 = on(_lat, _lon, _dist)
	_cam.look_at_from_position(d, Vector3.ZERO)
	_cam.h_offset = shift * 2.0 * _dist * tan(deg_to_rad(16.0)) * size.x / maxf(size.y, 1.0)
	var px: Vector2 = size / Vector2(_v.size)
	var eye: Vector3 = _cam.global_transform * Vector3(_cam.h_offset, 0, 0)
	for i in _pins.size():
		var c: Dictionary = cities[i]
		var v: Vector3 = on(c.lat, c.lon, 1.012)
		var p: Pin = _pins[i]
		p.visible = v.normalized().dot((eye - v).normalized()) > 0.12 and _fly < 0.0
		p.at = _cam.unproject_position(v) * px
		p.on = c.id == sel.id
	for p: Pin in _pins: # names of neighbours go to the other side
		p.left = _pins.any(func(o: Pin) -> bool: return o != p and o.visible and o.at.x > p.at.x and o.at.x - p.at.x < 170.0 and absf(o.at.y - p.at.y) < 34.0)
		p.place()

func _gui_input(e: InputEvent) -> void:
	if e is InputEventMouseButton and e.button_index == MOUSE_BUTTON_LEFT:
		_drag = e.pressed
	elif e is InputEventMouseMotion and _drag and _fly < 0.0:
		_tlo -= e.relative.x * 0.16
		_tla = clampf(_tla + e.relative.y * 0.13, -70.0, 75.0)

class Pin:
	extends BaseButton
	var text: String
	var ok: bool
	var at := Vector2.ZERO
	var on: bool = false
	var left: bool = false
	func _init(t: String, ok_: bool) -> void:
		text = t
		ok = ok_
		focus_mode = Control.FOCUS_NONE
		mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
		size = Vector2(44.0 + Kit.font("archivo-700").get_string_size(t, HORIZONTAL_ALIGNMENT_LEFT, -1, 25).x, 40)
	func place() -> void:
		position = at - Vector2(size.x - 20.0 if left else 20.0, 20)
		queue_redraw()
	func _draw() -> void:
		var c := Vector2(size.x - 20.0 if left else 20.0, 20)
		var k: Color = (Ui.GOLD if ok else Color("8d979c"))
		if on:
			draw_arc(c, 16, 0, TAU, 40, Ui.INK, 4, true)
		draw_circle(c, 11, Color("14181b"))
		draw_circle(c, 8, k)
		var f: Font = Kit.font("archivo-700")
		var p := Vector2(0 if left else 42, 29)
		draw_string_outline(f, p, text, HORIZONTAL_ALIGNMENT_LEFT, -1, 25, 9, Color("14181b"))
		draw_string(f, p, text, HORIZONTAL_ALIGNMENT_LEFT, -1, 25, Ui.INK if ok else Ui.DIM)
