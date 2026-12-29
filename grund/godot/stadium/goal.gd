## Posts, bar and a net whose knots hang on springs: it catches the ball, bulges around it and swings back.
class_name Goal
extends Node3D

class Sheet:
	var rest := PackedVector3Array()
	var d := PackedVector3Array()
	var v := PackedVector3Array()
	var pin := PackedByteArray()
	var w: int
	var awake: float = 0.0
	var mi := MeshInstance3D.new()
	var _mesh: ArrayMesh
	func _init(nu: int, nv: int, f: Callable, size: Vector2, sag: float, m: Material) -> void:
		w = nu + 1
		var k := MeshKit.new()
		for j in nv + 1:
			for i in nu + 1:
				var p: Vector3 = f.call(float(i) / nu, float(j) / nv)
				p.y -= sag * sin(PI * i / nu) * sin(PI * j / nv)
				rest.append(p)
				d.append(Vector3.ZERO)
				v.append(Vector3.ZERO)
				pin.append(1 if i == 0 or i == nu or j == 0 or j == nv else 0)
				k.uv.append(Vector2(size.x * i / nu, size.y * j / nv) * 4.2)
				k.nor.append(Vector3.UP)
				if i < nu and j < nv:
					var o: int = j * w + i
					k.idx.append_array([o, o + 1, o + w + 1, o, o + w + 1, o + w])
		k.pos = rest
		_mesh = k.mesh(m)
		mi.mesh = _mesh
		mi.custom_aabb = AABB(rest[0], Vector3.ZERO).expand(rest[rest.size() - 1]).expand(rest[w - 1]).expand(rest[rest.size() - w]).grow(2.5)
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	func push(b: Vector3, bv: Vector3, rad: float, k: float) -> void:
		for i in pin.size():
			if pin[i]:
				continue
			var q: float = (rest[i] + d[i]).distance_to(b)
			if q < rad:
				v[i] += bv * (pow(1.0 - q / rad, 1.5) * k)
				awake = 2.5
	func step(dt: float, b: Vector3) -> void:
		if awake <= 0.0:
			return
		awake -= dt
		var h: float = minf(dt, 0.025) * 0.5
		var fr: float = exp(-2.6 * h)
		for s in 2:
			for i in pin.size():
				if pin[i]:
					continue
				v[i] = (v[i] + (((d[i - 1] + d[i + 1] + d[i - w] + d[i + w]) * 0.25 - d[i]) * 620.0 - d[i] * 26.0) * h) * fr
			for i in pin.size():
				if pin[i]:
					continue
				var p: Vector3 = d[i] + v[i] * h
				# the cords lie on the ball, not inside it
				var o: Vector3 = rest[i] + p - b
				var l: float = o.length()
				if l < 0.15 and l > 0.001:
					p += o * (0.15 / l - 1.0)
				d[i] = p.limit_length(1.1)
		var a := PackedVector3Array()
		a.resize(pin.size())
		for i in pin.size():
			a[i] = rest[i] + d[i]
			a[i].y = maxf(a[i].y, 0.01)
		_mesh.surface_update_vertex_region(0, 0, a.to_byte_array())

var sheets: Array[Sheet] = []
var frame: MeshInstance3D
var x0: float
var s: float
var shake: float = 0.0
var t: float = 0.0

func _init(cfg: Dictionary, side: int) -> void:
	var w: float = cfg.goalHalfW
	var h: float = cfg.goalH
	var D: float = cfg.goalDepth
	var r: float = 0.06
	s = side
	x0 = side * cfg.L / 2.0
	var px: float = x0 + s * r
	var top: float = D * 0.45
	var k := MeshKit.new()
	for q in [-1.0, 1.0]:
		var z: float = q * (w + r)
		k.bar(Vector3(px, 0, z), Vector3(px, h + r * 2, z), r, 16)
		k.bar(Vector3(px, h, z), Vector3(x0 + s * top, h - 0.02, z), 0.025)
		k.bar(Vector3(x0 + s * top, h - 0.02, z), Vector3(x0 + s * D, 0.02, z), 0.025)
		k.bar(Vector3(px, 0.03, z), Vector3(x0 + s * D, 0.03, z), 0.025)
	k.bar(Vector3(px, h + r, -w - r * 2), Vector3(px, h + r, w + r * 2), r, 16)
	k.bar(Vector3(x0 + s * D, 0.03, -w - r), Vector3(x0 + s * D, 0.03, w + r), 0.025)
	k.bar(Vector3(x0 + s * top, h - 0.02, -w - r), Vector3(x0 + s * top, h - 0.02, w + r), 0.02)
	var m := StandardMaterial3D.new()
	m.albedo_color = Color("f5f6f4")
	m.roughness = 0.35
	m.cull_mode = BaseMaterial3D.CULL_DISABLED
	frame = k.node(m)
	add_child(frame)
	var nm := MeshKit.shader("res://stadium/net.gdshader")
	var l2: float = Vector2(D - top, h).length()
	sheets.append(Sheet.new(24, 13, func(u: float, v: float) -> Vector3:
		var q: float = v * (top + l2)
		var z: float = lerpf(-w, w, u)
		if q < top:
			return Vector3(x0 + s * (0.06 + q), h - 0.02 * (q / top), z)
		var e: float = (q - top) / l2
		return Vector3(x0 + s * lerpf(top + 0.06, D, e), h * (1.0 - e), z), Vector2(w * 2, top + l2), 0.06, nm))
	for z in [-w - 0.03, w + 0.03]:
		sheets.append(Sheet.new(8, 9, func(u: float, v: float) -> Vector3: return Vector3(x0 + s * (0.06 + u * (lerpf(top, D, 1.0 - v) - 0.06)), v * h, z), Vector2(D, h), 0.0, nm))
	for q in sheets:
		add_child(q.mi)

func update(dt: float, b: Vector3, v: Vector3) -> void:
	t += dt
	var dx: float = (b.x - x0) * s
	if dx > 0.2 and dx < 4.0 and v.length() > 0.8:
		for q in sheets:
			q.push(b, v, 0.62, clampf(dt * 11.0, 0.0, 0.6))
	for q in sheets:
		q.step(dt, b)
	shake = maxf(0.0, shake - dt * 2.4)
	frame.position.x = sin(t * 90.0) * shake * 0.02

func rattle(v: float) -> void:
	shake = clampf(v / 20.0, 0.2, 1.0)
	for q in sheets:
		q.push(Vector3(x0, 1.6, 0), Vector3(0, -1, 1), 6.0, 0.5)
