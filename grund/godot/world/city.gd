## A district of the world tour: loads what tools/pack_world.mjs has saved and keeps trams, lights and water going.
class_name City
extends Node3D

const DIR: String = "res://world/data/"
const CELL: float = 8.0
const WALK: String = ".,tcbm"

static var common: Dictionary = {}
static var _bin: PackedByteArray

class Mover:
	var o: MeshInstance3D
	var s: SolidSet.Solid
	var per: float
	var n: int
	var path: PackedFloat32Array

var J: Dictionary
var id: String
var map: Array
var cfg: Dictionary ## the pitch, as the simulation wants it
var solids := SolidSet.new()
var movers: Array[Mover] = []
var day: Daylight
var goals: Array = []
var time: float = 0.0
var q: int
var _gate: Node3D
var _side_ready: bool = false
var _side_on: bool = false
var _wheel: Node3D
var _train: Node3D
var _pool: Array[OmniLight3D] = []
var _glows: Array = []
var _gt: float = 0.0
var _mats: Dictionary = {}

# ---------------------------------------------------------------- data
static func file(name: String) -> Dictionary:
	return JSON.parse_string(FileAccess.get_file_as_string(DIR + name + ".json"))

static func bin(name: String) -> PackedByteArray:
	return FileAccess.get_file_as_bytes(DIR + name + ".bin").decompress_dynamic(-1, FileAccess.COMPRESSION_GZIP)

## what all cities share: list of cities, boots, shirts, teams, faces
static func shared() -> Dictionary:
	if common.is_empty():
		common = file("common")
		_bin = bin("common")
	return common

static func info(c: String) -> Dictionary:
	for x in shared().cities:
		if x.id == c:
			return x
	return {}

static func ls(a: Array) -> String:
	return a[0 if Txt.hu else 1]

static func mesh_of(b: PackedByteArray, g: Dictionary, m: Material) -> ArrayMesh:
	var a: Array = []
	a.resize(Mesh.ARRAY_MAX)
	var cut := func(k: String) -> PackedByteArray: return b.slice(int(g[k][0]), int(g[k][0]) + int(g[k][1]))
	a[Mesh.ARRAY_VERTEX] = _v3(cut.call("p"))
	a[Mesh.ARRAY_NORMAL] = _v3(cut.call("n"))
	a[Mesh.ARRAY_TEX_UV] = _v2(cut.call("u"))
	a[Mesh.ARRAY_CUSTOM0] = cut.call("c")
	a[Mesh.ARRAY_INDEX] = cut.call("i").to_int32_array()
	var r := ArrayMesh.new()
	r.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, a, [], {}, Mesh.ARRAY_CUSTOM_RGBA8_UNORM << Mesh.ARRAY_FORMAT_CUSTOM0_SHIFT)
	r.surface_set_material(0, m)
	return r

static func _v3(b: PackedByteArray) -> PackedVector3Array:
	return bytes_to_var(_head(TYPE_PACKED_VECTOR3_ARRAY, b, 12)) if b.size() else PackedVector3Array()

static func _v2(b: PackedByteArray) -> PackedVector2Array:
	return bytes_to_var(_head(TYPE_PACKED_VECTOR2_ARRAY, b, 8)) if b.size() else PackedVector2Array()

## the bytes are already in the right order: only the header of a stored variant is missing
static func _head(t: int, b: PackedByteArray, stride: int) -> PackedByteArray:
	var h := PackedByteArray()
	h.resize(8)
	h.encode_u32(0, t)
	h.encode_u32(4, b.size() / stride)
	h.append_array(b)
	return h

static func picture(name: String, half: bool = false) -> Texture2D:
	var im := Image.new()
	var b: PackedByteArray = FileAccess.get_file_as_bytes(DIR + name)
	if name.ends_with(".png"):
		im.load_png_from_buffer(b)
	else:
		im.load_webp_from_buffer(b)
	if half:
		im.resize(im.get_width() / 2, im.get_height() / 2, Image.INTERPOLATE_LANCZOS)
	im.generate_mipmaps()
	return ImageTexture.create_from_image(im)

# ---------------------------------------------------------------- building
## call from the main thread; tell gets 0..1
func build(name: String, quality: int, tell: Callable) -> void:
	id = name
	q = quality
	shared()
	var raw: Array = [null, null]
	await Jobs.each(func(i: int) -> void: raw[i] = file(name) if i == 0 else bin(name), 2)
	J = raw[0]
	var b: PackedByteArray = raw[1]
	tell.call(0.1)
	map = J.map
	var P: Dictionary = J.pitch
	cfg = { "L": P.L, "W": P.W, "goalHalfW": 1.5, "goalH": 2.0, "goalDepth": 1.0, "walls": true, "box": 0.36 }
	RenderingServer.global_shader_parameter_set("city_night", J.light.night)
	# pictures
	var names: Array = []
	for g in J.geo:
		if g.m == "fac":
			for k in ["fac", "dat", "nrm"]:
				names.append("%s_%s%d.webp" % [id, k, int(g.i)])
		elif g.get("tex") is String:
			names.append(g.tex)
	for g in J.inst:
		var f: String = "leaf_" + g.m.substr(4) + ".png"
		if g.m.begins_with("leaf") and not f in names:
			names.append(f)
	var tex: Dictionary = {}
	var got: Array = []
	got.resize(names.size())
	await Jobs.each(func(i: int) -> void: got[i] = picture(names[i], q == 0 and names[i].contains("_fac") or q < 2 and names[i].contains("_nrm")), names.size(), func(k: float) -> void: tell.call(0.1 + 0.35 * k))
	for i in names.size():
		tex[names[i]] = got[i]
	# materials first, then all shapes on every processor core
	var jobs: Array = []
	for g in J.geo:
		if g.m == "flag":
			_flag(g)
			continue
		var m: Material = _material(g, tex)
		for x in g.g:
			jobs.append([x, m, g, null])
	for g in J.inst:
		jobs.append([g.g, _material(g, tex), g, null])
	for g in J.move:
		jobs.append([g.g, _material({ "m": "scn" }, tex), g, null])
	for k in ["wheel", "train", "gate"]:
		if J.get(k):
			for x in (J[k].g if J[k].g is Array else [J[k].g]):
				jobs.append([x, _material({ "m": "scn" }, tex), { "part": k }, null])
	await Jobs.each(func(i: int) -> void: jobs[i][3] = mesh_of(b, jobs[i][0], jobs[i][1]), jobs.size(), func(k: float) -> void: tell.call(0.45 + 0.35 * k))
	for k in ["wheel", "train", "gate"]:
		if J.get(k):
			var n := Node3D.new()
			add_child(n)
			set("_" + k, n)
	for j in jobs:
		var g: Dictionary = j[2]
		if g.has("part"):
			_node(j[3], true, get("_" + g.part))
		elif g.has("path"):
			_mover(g, j[3], b)
		elif g.has("t"):
			_copies(g, j[3], b)
		else:
			_node(j[3], g.shadow, self)
	if _gate:
		_gate.position = _at(J.gate.at)
		gate(true)
	if _wheel:
		_wheel.position = _at(J.wheel.at)
	_water()
	_pitch()
	_obstacles(b)
	_light()
	for g in J.glows:
		_glows.append({ "at": Vector3(g[0], g[1], g[2]), "c": Color8(int(g[3]), int(g[4]), int(g[5])), "i": g[6], "d": g[7], "k": g[8] })
	if J.tod == "night" or J.tod == "dusk":
		for i in mini([4, 8, 14, 20][q], _glows.size()):
			var l := OmniLight3D.new()
			l.omni_attenuation = 1.3
			l.shadow_enabled = false
			l.light_specular = 0.6
			add_child(l)
			_pool.append(l)
	tell.call(0.9)

static func _at(a: Array) -> Vector3:
	return Vector3(a[0], a[1], a[2])

func _node(m: ArrayMesh, shadow: bool, to: Node3D) -> MeshInstance3D:
	var n := MeshInstance3D.new()
	n.mesh = m
	n.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON if shadow else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	to.add_child(n)
	return n

func _material(g: Dictionary, tex: Dictionary) -> Material:
	var k: String = g.m + str(g.get("i", "")) + str(g.get("tex", ""))
	if _mats.has(k):
		return _mats[k]
	var m: ShaderMaterial
	match g.m:
		"scn": m = MeshKit.shader("res://world/scenery.gdshader")
		"gnd": m = MeshKit.shader("res://world/ground.gdshader", { "wet": J.pitch.wet, "snow": J.pitch.snow })
		"fac":
			var p: String = "%s_%%s%d.webp" % [id, int(g.i)]
			m = MeshKit.shader("res://world/facade.gdshader", { "map": tex[p % "fac"], "dat": tex[p % "dat"], "nrm": tex[p % "nrm"], "lit": J.light.lit })
		"std": m = MeshKit.shader("res://world/sign.gdshader", { "map": tex[g.tex], "color": Color(g.col), "rough": g.rough, "light": g.light, "lift": 1.0 if g.lift else 0.0 })
		"link": m = MeshKit.shader("res://world/link.gdshader")
		_: m = MeshKit.shader("res://world/leaves.gdshader", { "map": tex["leaf_" + g.m.substr(4) + ".png"] })
	_mats[k] = m
	return m

func _copies(g: Dictionary, m: ArrayMesh, b: PackedByteArray) -> void:
	var T: PackedFloat32Array = b.slice(int(g.t[0]), int(g.t[0]) + int(g.t[1])).to_float32_array()
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.use_colors = true
	mm.mesh = m
	mm.instance_count = int(g.n)
	for i in int(g.n):
		var o: int = i * 12
		mm.set_instance_transform(i, Transform3D(Vector3(T[o], T[o + 4], T[o + 8]), Vector3(T[o + 1], T[o + 5], T[o + 9]), Vector3(T[o + 2], T[o + 6], T[o + 10]), Vector3(T[o + 3], T[o + 7], T[o + 11])))
		var c: int = int(g.col[0]) + i * 4
		mm.set_instance_color(i, Color8(b[c], b[c + 1], b[c + 2]))
	var n := MultiMeshInstance3D.new()
	n.multimesh = mm
	n.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON if g.shadow else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(n)

func _mover(g: Dictionary, m: ArrayMesh, b: PackedByteArray) -> void:
	var v := Mover.new()
	v.o = _node(m, true, self)
	v.s = SolidSet.box(0, 0, g.hx * 2.0, g.hz * 2.0, g.h, "mover", 0.0, 0.4)
	v.per = g.per
	v.n = int(g.n)
	v.path = b.slice(int(g.path[0]), int(g.path[0]) + int(g.path[1])).to_float32_array()
	solids.dyn.append(v.s)
	movers.append(v)

func _flag(g: Dictionary) -> void:
	var pm := PlaneMesh.new()
	pm.size = Vector2(1.5, 0.9)
	pm.orientation = PlaneMesh.FACE_Z
	pm.subdivide_width = 16
	pm.subdivide_depth = 6
	pm.center_offset = Vector3(0.75, 0, 0)
	pm.material = MeshKit.shader("res://world/flag.gdshader")
	var n := MeshInstance3D.new()
	n.mesh = pm
	n.position = _at(g.at)
	add_child(n)

func _water() -> void:
	if not J.water:
		return
	var pm := PlaneMesh.new()
	pm.size = Vector2(2400, 2400)
	pm.material = MeshKit.shader("res://world/water.gdshader", { "color": Color(J.water.col), "dull": J.water.dull })
	var n := MeshInstance3D.new()
	n.mesh = pm
	n.position.y = J.water.y
	n.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(n)

func _pitch() -> void:
	var P: Dictionary = J.pitch
	var pm := PlaneMesh.new()
	pm.size = Vector2(P.L + 2.4, P.W + 2.4)
	pm.material = MeshKit.shader("res://world/lot.gdshader", { "size": Vector2(P.L, P.W), "kind": int(P.kind), "wet": P.wet, "line_col": Color(P.lines), "tint": Color(P.tint) })
	var n := MeshInstance3D.new()
	n.mesh = pm
	n.position.y = 0.012
	n.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(n)
	for s in [-1.0, 1.0]:
		var g := Goal.new(cfg, s)
		add_child(g)
		goals.append(g)

func _obstacles(b: PackedByteArray) -> void:
	var F: PackedFloat32Array = b.slice(int(J.solids[0]), int(J.solids[0]) + int(J.solids[1])).to_float32_array()
	for o in range(0, F.size(), 11):
		var s := SolidSet.Solid.new()
		s.x = F[o]
		s.z = F[o + 1]
		s.hx = F[o + 2]
		s.hz = F[o + 3]
		s.r = F[o + 4]
		s.y0 = F[o + 6]
		s.y1 = F[o + 7]
		s.e = F[o + 8]
		s.soft = F[o + 9] > 0.5
		s.tag = J.tags[int(F[o + 10])] if F[o + 10] >= 0.0 else ""
		s.turn(F[o + 5])
		solids.add(s)

func _light() -> void:
	day = Daylight.new(J.tod, J.weather, q, fmod(J.seed * 0.137, 17.0), J.light)
	add_child(day)

func lighten(quality: int) -> void:
	q = quality
	day.lighten(q)

# ---------------------------------------------------------------- the map
func at(i: int, j: int) -> String:
	return map[j][i] if j >= 0 and j < map.size() and i >= 0 and i < map[j].length() else " "

func cx(i: int) -> float:
	return J.ox + (i + 0.5) * CELL

func cz(j: int) -> float:
	return J.oz + (j + 0.5) * CELL

func cell(x: float, z: float) -> Vector2i:
	return Vector2i(floori((x - J.ox) / CELL), floori((z - J.oz) / CELL))

## a random spot people can stand on
func spot(r: JSRng, road: bool = false) -> Vector2:
	for k in 400:
		var i: int = r.int_(int(J.nx))
		var j: int = r.int_(int(J.nz))
		var c: String = at(i, j)
		if not (c in WALK or (road and c == "=")):
			continue
		var p := Vector2(cx(i) + (r.next() - 0.5) * 4.0, cz(j) + (r.next() - 0.5) * 4.0)
		if solids.free_(p.x, p.y, 0.8):
			return p
	return Vector2(0, cfg.W / 2.0 + 6.0)

## a street match is watched over the near fence: `ready` prepares the material, `on` says whether the camera stands behind that fence
func open_side(ready_: bool, on: bool = false) -> void:
	if ready_ != _side_ready:
		_side_ready = ready_
		_mats["scn"].shader = load("res://world/scenery_cut.gdshader" if ready_ else "res://world/scenery.gdshader")
	if on != _side_on:
		_side_on = on
		RenderingServer.global_shader_parameter_set("city_cut", Vector4(cfg.L / 2.0, cfg.W / 2.0, 1.2, 1.0 if on else 0.0))

func gate(open: bool) -> void:
	if _gate:
		_gate.rotation.y = -1.9 if open else 0.0

## the surface under the ball
func surface(x: float, z: float) -> String:
	var c: Vector2i = cell(x, z)
	match at(c.x, c.y):
		"g", "T": return "grass"
		"s", "S": return "sand"
		"d": return "dirt"
		"p", "+": return J.pitch.surface
	return "concrete"

# ---------------------------------------------------------------- every frame
func update(dt: float, focus: Vector3, ball: Vector3, bv: Vector3) -> void:
	time += dt
	for m in movers:
		var u: float = fposmod(time, m.per) / m.per * m.n
		var i: int = int(u) % m.n
		var k: int = (i + 1) % m.n
		var p := Vector2(m.path[i * 3], m.path[i * 3 + 1])
		var r := Vector2(m.path[k * 3], m.path[k * 3 + 1])
		var a: float = m.path[i * 3 + 2]
		var w: float = u - int(u)
		if p.distance_to(r) < 12.0: # the line starts again on the other side
			p = p.lerp(r, w)
			a += wrapf(m.path[k * 3 + 2] - a, -PI, PI) * w
		m.o.position = Vector3(p.x, 0, p.y)
		m.o.rotation.y = a
		m.s.x = p.x
		m.s.z = p.y
		m.s.turn(a)
	if _wheel:
		_wheel.transform = Transform3D(Basis(Vector3.UP, J.wheel.a) * Basis(Vector3.RIGHT, time * 0.012), _at(J.wheel.at))
	if _train:
		var L: float = J.train.x1 - J.train.x0
		var x: float = J.train.x0 - 80.0 + fposmod(time * 21.0 + 120.0, L * 2.2)
		_train.position = Vector3(x, J.train.y, J.train.z)
		_train.visible = x < J.train.x1 + 90.0
	_gt -= dt
	if _pool.size() and _gt < 0.0:
		_gt = 0.1
		_shine(focus)
	for g in goals:
		g.update(dt, ball, bv)

## of all lamps only those around the player really light the street
func _shine(f: Vector3) -> void:
	for g in _glows:
		g.q = Vector2(g.at.x - f.x, g.at.z - f.z).length() * g.k
	_glows.sort_custom(func(a, b) -> bool: return a.q < b.q)
	var n: int = _pool.size()
	var R: float = _glows[n].q if _glows.size() > n else 60.0
	var k: float = 1.0 if J.tod == "night" else 0.55
	for i in n:
		var g: Dictionary = _glows[i]
		var l: OmniLight3D = _pool[i]
		l.position = g.at
		l.light_color = g.c
		l.omni_range = g.d
		l.light_energy = 9.0 * g.i * k * clampf((R - g.q) / (R * 0.4), 0.0, 1.0)
