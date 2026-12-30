## A stadium built for one club: stands sized to the real capacity, roof, floodlights, boards, crowd and the town outside.
class_name Arena
extends Node3D

const RUN: float = 0.84
const ADS: Array = ["GRUND", "NIMBUS AIR", "KOVÁTS & FIAI", "VOLTA MOTORS", "TISZA COLA", "ORBITAL", "PULI SPORT", "LUMEN BANK", "PAPRIKA+", "HALÁSZ TELEKOM", "MERIDIAN", "FOCI A VILÁGÉRT"]

class Smp: ## a point on the inner edge of the bowl
	var p: Vector2
	var n: Vector2
	var s: float
	var side: int ## 0 far, 1 right end, 2 near, 3 left end
	var cor: bool
class Tier:
	var d: float
	var y: float
	var rows: int
	var rise: float
	var curve: float
	func h(i: float) -> float:
		return y + i * rise + i * i * curve * 0.5

var crowd: ShaderMaterial
var led: ShaderMaterial
var flags: ShaderMaterial
var roof_h: float = 0.0
var cam_d: float
var _room: float = 0.0
var _pit: Array = [] ## the benches stand between the high cameras and the touchline
var cam_h: float
var small: bool
var _ex: float = 0.2
var _ex2: float = 0.1
var _nodes: Array = []
var _strip: Array
var _accent: String

static func _tier(d: float, y: float, rows: int, rise: float, curve: float) -> Tier:
	var t := Tier.new()
	t.d = d
	t.y = y
	t.rows = rows
	t.rise = rise
	t.curve = curve
	return t

static func perimeter(hx: float, hz: float, r: float) -> Array[Smp]:
	var o: Array[Smp] = []
	var add := func(p: Vector2, n: Vector2, side: int, cor: bool) -> void:
		var q := Smp.new()
		q.p = p
		q.n = n
		q.side = side
		q.cor = cor
		o.append(q)
	var line := func(a: Vector2, b: Vector2, n: Vector2, side: int) -> void:
		var k: int = ceili(a.distance_to(b) / 7.0)
		for i in k:
			add.call(a.lerp(b, float(i) / k), n, side, false)
	var arc := func(c: Vector2, a0: float, side: int) -> void:
		for i in 9:
			var a: float = a0 + i / 9.0 * PI / 2.0
			add.call(c + Vector2(cos(a), sin(a)) * r, Vector2(cos(a), sin(a)), side, true)
	line.call(Vector2(-hx + r, -hz), Vector2(hx - r, -hz), Vector2(0, -1), 0)
	arc.call(Vector2(hx - r, -hz + r), -PI / 2.0, 0)
	line.call(Vector2(hx, -hz + r), Vector2(hx, hz - r), Vector2(1, 0), 1)
	arc.call(Vector2(hx - r, hz - r), 0.0, 1)
	line.call(Vector2(hx - r, hz), Vector2(-hx + r, hz), Vector2(0, 1), 2)
	arc.call(Vector2(-hx + r, hz - r), PI / 2.0, 2)
	line.call(Vector2(-hx, hz - r), Vector2(-hx, -hz + r), Vector2(-1, 0), 3)
	arc.call(Vector2(-hx + r, -hz + r), PI, 3)
	var e := Smp.new()
	e.p = o[0].p
	e.n = o[0].n
	e.side = o[0].side
	e.cor = o[0].cor
	o.append(e)
	for i in range(1, o.size()):
		o[i].s = o[i - 1].s + o[i].p.distance_to(o[i - 1].p)
	return o

static func _at(p: Smp, d: float, y: float) -> Vector3:
	return Vector3(p.p.x + p.n.x * d, y, p.p.y + p.n.y * d)

## pulls a profile (offset outwards, height) along the bowl
static func sweep(k: MeshKit, P: Array[Smp], prof: Array, keep: Callable, v0: float = 0.0, vs: float = 1.0) -> void:
	for i in P.size() - 1:
		var a: Smp = P[i]
		var b: Smp = P[i + 1]
		if not keep.call(a, b):
			continue
		var cor: bool = a.cor or b.cor
		for j in prof.size() - 1:
			var A: Vector2 = prof[j]
			var B: Vector2 = prof[j + 1]
			var f0: float = 1.0 + A.x * 0.03 if cor else 1.0
			var f1: float = 1.0 + B.x * 0.03 if cor else 1.0
			k.quad(_at(a, A.x, A.y), _at(b, A.x, A.y), _at(b, B.x, B.y), _at(a, B.x, B.y), Vector2(a.s * f0, v0 + j * vs), Vector2(b.s * f0, v0 + j * vs), Vector2(b.s * f1, v0 + (j + 1) * vs), Vector2(a.s * f1, v0 + (j + 1) * vs))

## geometry only: may run in a thread. cfg: name, capacity, seed, c1, c2, L, W, fill
func plan(cfg: Dictionary, day: Daylight, quality: int) -> void:
	var r := JSRng.new(JS.hash_(cfg.name) ^ int(cfg.seed))
	var cap: float = cfg.capacity
	small = cap < 13000
	var bowl: bool = cap >= 30000 or (cap > 20000 and r.chance(0.55))
	var night: bool = day.flood > 0.5
	_accent = cfg.c1
	var hx: float = cfg.L / 2.0 + (7.5 if small else 9.2)
	var hz: float = cfg.W / 2.0 + (6.5 if small else 8.0)
	var P: Array[Smp] = perimeter(hx, hz, 3.0 if small else (13.0 if bowl else 4.0))
	var per: float = P[P.size() - 1].s
	# how many rows the real capacity needs
	var sf: float = 1.0 if bowl else 0.8
	var rows: int = 6
	while rows < 100 and (per + rows * 2.4) * sf * rows * 1.72 < cap:
		rows += 1
	var T: Array[Tier] = []
	if rows <= 26:
		T.append(_tier(0, 1.1, rows, 0.4, 0.004))
	elif rows <= 62:
		var a: int = roundi(rows * 0.5)
		T.append(_tier(0, 1.1, a, 0.36, 0.003))
		T.append(_tier(a * RUN - 3.5, 1.1 + a * 0.36 + a * a * 0.0015 + 3.6, rows - a, 0.54, 0.002))
	else:
		var a: int = roundi(rows * 0.36)
		var b: int = roundi(rows * 0.2)
		var y1: float = 1.1 + a * 0.36 + a * a * 0.0015 + 3.4
		T.append(_tier(0, 1.1, a, 0.36, 0.003))
		T.append(_tier(a * RUN - 3, y1, b, 0.5, 0.002))
		T.append(_tier(a * RUN - 3 + b * RUN - 3, y1 + b * 0.5 + 3.8, rows - a - b, 0.62, 0.001))
	var rows_at := func(side: int, ti: int, n: int) -> int:
		if small:
			return n if side == 2 else ((0 if cap < 4500 else roundi(n * 0.75)) if side == 0 else (0 if cap < 7000 else roundi(n * 0.55)))
		return n if bowl else (0 if ti == T.size() - 1 and T.size() > 1 and side % 2 == 1 and cap < 26000 else n)
	var B: Dictionary = {}
	for k in ["seat", "conc", "dark", "steel", "roof", "glass", "crowd", "led", "lamp", "pit", "pseat"]:
		B[k] = MeshKit.new()
	var maxr: float = 0.0
	for t in T:
		maxr += t.rows
	var top_y: float = 0.0
	var top_d: float = 0.0
	var first_top: float = 0.0
	var base: int = 0
	for ti in T.size():
		var t: Tier = T[ti]
		for side in 4:
			var n: int = rows_at.call(side, ti, t.rows)
			if n == 0:
				continue
			var keep := func(a: Smp, b: Smp) -> bool: return a.side == side and (bowl or (not a.cor and not b.cor))
			var prof: Array = [Vector2(t.d, t.y)]
			for i in n:
				prof.append(Vector2(t.d + (i + 1) * RUN, t.h(i)))
				prof.append(Vector2(t.d + (i + 1) * RUN, t.h(i + 1)))
			sweep(B.seat, P, prof, keep, base + 0.5, 0.5)
			var lip: float = t.y - (1.3 if ti else 1.1)
			sweep(B.conc, P, [Vector2(t.d - 0.12, lip), Vector2(t.d - 0.12, t.y + 0.75), Vector2(t.d + 0.02, t.y + 0.75), Vector2(t.d + 0.02, t.y)], keep)
			var yt: float = t.h(n)
			var dt: float = t.d + n * RUN
			if ti < T.size() - 1:
				sweep(B.dark, P, [Vector2(dt, yt - 0.3), Vector2(dt, yt + 3.8)], keep)
			sweep(B.conc, P, [Vector2(t.d, t.y - (1.3 if ti else 0.2)), Vector2(dt + 0.4, yt - 1.1)], keep)
			if ti == T.size() - 1 or not bowl:
				sweep(B.dark, P, [Vector2(dt, yt - 0.4), Vector2(dt, yt + 1.4), Vector2(dt + 0.3, yt + 1.4), Vector2(dt + 0.3, 0)], keep)
			top_y = maxf(top_y, yt)
			top_d = maxf(top_d, dt)
			if ti == 0:
				first_top = dt
			for i in n: # rows of people
				var y: float = t.h(i)
				var d: float = t.d + i * RUN + 0.42
				for a in P.size() - 1:
					var p: Smp = P[a]
					var q: Smp = P[a + 1]
					if not keep.call(p, q):
						continue
					var f: float = 1.0 + d * 0.03 if p.cor or q.cor else 1.0
					B.crowd.quad(_at(p, d, y), _at(q, d, y), _at(q, d, y + 1.86), _at(p, d, y + 1.86), Vector2(p.s * f, 0), Vector2(q.s * f, 0), Vector2(q.s * f, 1), Vector2(p.s * f, 1))
					var guest: bool = side == 1 and p.p.y < -4 and ti == 0
					var e: float = 3.0 if guest else (2.0 if side == 3 else 1.0)
					for z in 4:
						B.crowd.custom.append_array([float(base + i), e, (base + i) / maxr, float(side)])
		base += t.rows
	# roof
	var lamps: Array[Vector3] = []
	var covered: bool = not small or cap > 3000
	var rh: float = top_y + (4.2 if small else 7.5) if covered else 0.0
	var inner: float = first_top * 0.15 if small else (clampf(top_d * 0.16, 3, 9) if bowl else first_top * 0.25)
	var out: float = top_d + 2.5
	var tilt: float = -0.8 if small else r.pick([2.2, 3.5, -1.2])
	if covered:
		var last: int = T.size() - 1
		var rk := func(a: Smp, b: Smp) -> bool: return (a.side == 2 and not a.cor and not b.cor) if small else (true if bowl else (not a.cor and not b.cor and rows_at.call(a.side, last, 1) > 0))
		var mid: float = lerpf(inner, out, 0.55)
		sweep(B.roof, P, [Vector2(inner, rh + tilt), Vector2(mid, rh + tilt * 0.4 + 0.9), Vector2(out, rh - 1.5)], rk)
		sweep(B.dark, P, [Vector2(inner, rh + tilt - 0.15), Vector2(inner, rh + tilt - 1.25)], rk)
		sweep(B.steel, P, [Vector2(inner - 0.05, rh + tilt + 0.1), Vector2(inner - 0.05, rh + tilt - 0.35)], rk)
		sweep(B.dark, P, [Vector2(inner, rh + tilt - 1.25), Vector2(out, rh - 2.1)], rk)
		if not small:
			sweep(B.glass, P, [Vector2(out, rh - 1.5), Vector2(out + 0.4, rh * 0.45), Vector2(out - 0.4, 0)], rk)
		var ls: float = -99.0
		var li: int = 0
		for i in P.size() - 1:
			var p: Smp = P[i]
			if not rk.call(p, P[i + 1]):
				continue
			if p.s - ls >= 13.0:
				ls = p.s
				var knee: Vector3 = _at(p, mid, rh + tilt * 0.4 - 2.6)
				B.steel.bar(_at(p, inner, rh + tilt - 1.1), knee, 0.13, 5)
				B.steel.bar(knee, _at(p, out, rh - 2.2), 0.13, 5)
				B.steel.bar(knee, _at(p, mid, rh + tilt * 0.4 + 0.8), 0.1, 5)
				B.steel.bar(_at(p, out, 0), _at(p, out, rh - 1.5), 0.28, 7)
			if p.side % 2 == 0:
				if li % 2 == 0:
					lamps.append(_at(p, inner + 0.3, rh + tilt - 0.9))
				li += 1
	if small or (not bowl and cap < 24000): # floodlight pylons on smaller grounds
		lamps.clear()
		var H: float = 24.0 if small else 36.0
		for c in [Vector2(1, 1), Vector2(1, -1), Vector2(-1, 1), Vector2(-1, -1)]:
			var o := Vector3(c.x * (hx + 5), 0, c.y * (hz + 5))
			for f in [Vector2(-0.6, -0.6), Vector2(0.6, -0.6), Vector2(0.6, 0.6), Vector2(-0.6, 0.6)]:
				B.steel.bar(o + Vector3(f.x * 1.6, 0, f.y * 1.6), o + Vector3(f.x * 0.6, H, f.y * 0.6), 0.1, 5)
			for k in range(1, 8):
				var y: float = H * k / 8.0
				var w: float = lerpf(0.96, 0.36, k / 8.0)
				B.steel.bar(o + Vector3(-w, y - H / 8, -w), o + Vector3(w, y, -w), 0.05, 4)
				B.steel.bar(o + Vector3(w, y - H / 8, w), o + Vector3(-w, y, w), 0.05, 4)
				B.steel.bar(o + Vector3(-w, y, -w), o + Vector3(-w, y - H / 8, w), 0.05, 4)
			var ry: float = atan2(-c.x, -c.y)
			B.dark.box(Vector3(4.6, 3.2, 0.4), o + Vector3(0, H + 1.2, 0), ry)
			for i in 4:
				for j in 3:
					var ox: float = (i - 1.5) * 1.1
					lamps.append(o + Vector3(cos(ry) * ox + sin(ry) * 0.3, H + 0.2 + j, -sin(ry) * ox + cos(ry) * 0.3))
	for s in [-1.0, 1.0]: # dugouts
		var z: float = cfg.W / 2.0 + 4.6
		var x: float = s * 14.0
		B.pit.box(Vector3(9, 0.12, 1.9), Vector3(x, 2.15, z + 0.5))
		B.pit.box(Vector3(9, 2.1, 0.1), Vector3(x, 1.1, z + 1.4))
		B.pit.box(Vector3(0.1, 2.1, 1.8), Vector3(x - 4.5, 1.1, z + 0.5))
		B.pit.box(Vector3(0.1, 2.1, 1.8), Vector3(x + 4.5, 1.1, z + 0.5))
		for i in 9:
			B.pseat.box(Vector3(0.5, 0.5, 0.5), Vector3(x - 4 + i, 0.45, z + 1))
	# boards round the pitch and a ribbon between the tiers
	var bx: float = cfg.L / 2.0 + 5.2
	var bz: float = cfg.W / 2.0 + 4.4
	var board := func(a: Vector2, b: Vector2) -> void:
		var l: float = a.distance_to(b)
		B.led.quad(Vector3(a.x, 0.02, a.y), Vector3(b.x, 0.02, b.y), Vector3(b.x, 0.97, b.y), Vector3(a.x, 0.97, a.y), Vector2(0, 1), Vector2(l, 1), Vector2(l, 0), Vector2(0, 0))
	board.call(Vector2(-bx, -bz), Vector2(bx, -bz))
	B.dark.box(Vector3(bx * 2, 1, 0.12), Vector3(0, 0.5, -bz - 0.1))
	if not small:
		board.call(Vector2(bx, -bz), Vector2(bx, bz))
		board.call(Vector2(-bx, bz), Vector2(-bx, -bz))
		B.dark.box(Vector3(0.12, 1, bz * 2), Vector3(bx + 0.1, 0.5, 0))
		B.dark.box(Vector3(0.12, 1, bz * 2), Vector3(-bx - 0.1, 0.5, 0))
		if T.size() > 1:
			var t: Tier = T[1]
			sweep(B.led, P, [Vector2(t.d - 0.18, t.y + 0.1), Vector2(t.d - 0.18, t.y - 0.85)], func(a: Smp, _b: Smp) -> bool: return bowl or not a.cor)
	# materials and nodes
	var solid := func(c: Color, rough: float, metal: float, dirt: float, more: Dictionary = {}) -> ShaderMaterial:
		var p: Dictionary = { "color": MeshKit.lin(c), "rough": rough, "metal": metal, "dirt": dirt }
		p.merge(more)
		return MeshKit.shader("res://stadium/solid.gdshader", p)
	var c1: Vector3 = MeshKit.lin(Color(cfg.c1))
	var c2: Vector3 = MeshKit.lin(Color(cfg.c2))
	var M: Dictionary = { "seat": MeshKit.shader("res://stadium/seat.gdshader", { "c1": c1, "c2": c2, "pattern": float(int(cfg.seed) % 4) }), "conc": solid.call(Color("8d9096"), 0.9, 0.0, 0.35), "dark": solid.call(Color("2a2d33"), 0.7, 0.1, 0.2), "steel": solid.call(Color("c9ced6"), 0.42, 0.6, 0.12), "roof": solid.call(Color(r.pick(["dfe3e8", "bfc6cf", "3a3f48", "e8e6df"])), 0.55, 0.25, 0.18), "glass": solid.call(Color("20303c"), 0.12, 0.7, 0.0, { "glow": Vector3(0.30, 0.22, 0.13) if night else Vector3.ZERO }) }
	M.pit = M.dark
	M.pseat = M.seat
	for k in M:
		if B[k].pos.size():
			var part: Node3D = B[k].node(M[k])
			_keep(part)
			if k in ["pit", "pseat"]:
				_pit.append(part)
	var shuffled: Array = r.shuffle(ADS.duplicate())
	_strip = shuffled.slice(0, 9)
	led = MeshKit.shader("res://stadium/led.gdshader", { "gain": 1.1 if night else 0.9 })
	_keep(B.led.node(led, false))
	if B.crowd.pos.size():
		crowd = MeshKit.shader("res://stadium/crowd.gdshader", { "fill": cfg.fill, "seed": float(int(cfg.seed) % 97), "flash": 1.0 if night else 0.25, "top_shade": 0.45 if covered and not night else 0.2, "light": day.crowd })
		_keep(B.crowd.node(crowd, false))
	if lamps.size() and day.flood > 0.1:
		var q := QuadMesh.new()
		q.size = Vector2.ONE * (3.6 if small else 4.6)
		q.material = MeshKit.shader("res://stadium/glare.gdshader", { "gain": 2.2 * day.flood })
		_keep(_many(q, lamps.map(func(p: Vector3) -> Transform3D: return Transform3D(Basis.IDENTITY, p))))
	if cap > 5000 and cfg.fill > 0.4 and rows_at.call(3, 0, 1) > 0: # big flags in the home end
		var n: int = roundi(clampf(cap / 2600.0, 6, 26))
		var pl := PlaneMesh.new()
		pl.orientation = PlaneMesh.FACE_Z
		pl.size = Vector2(2.6, 1.6)
		pl.center_offset = Vector3(1.3, 0, 0)
		pl.subdivide_width = 9
		pl.subdivide_depth = 4
		flags = MeshKit.shader("res://stadium/flag.gdshader", { "c1": c1, "c2": c2, "light": day.crowd })
		pl.material = flags
		var at: Array = []
		var cu: Array = []
		var rr: int = rows_at.call(3, 0, T[0].rows)
		for i in n:
			var home: bool = i < n * 0.8
			var row: int = 2 + int(r.int_(maxi(1, rr - 4)))
			at.append(Transform3D(Basis.IDENTITY, Vector3((-1.0 if home else 1.0) * (hx + row * RUN), T[0].h(row) + 2.3, (r.next() - 0.5) * hz * 1.5 if home else -hz * (0.25 + r.next() * 0.55))))
			cu.append(Color(r.next(), (0.0 if i % 3 else 1.0) if home else 2.0, 0))
		_keep(_many(pl, at, cu))
	_outside(r, maxf(hx, hz) + top_d + 26.0, cap, night, solid)
	roof_h = rh + tilt if covered and not small else 0.0
	cam_d = 6.5 + inner - 0.4 if small and covered else (22.0 if small else 25.0)
	cam_h = maxf(11.5, rh + tilt + 1.3) if small and covered else (15.0 if small else 17.0)

func _keep(n: Node3D) -> void:
	if n is VisualInstance3D:
		n.layers = 2 # floodlights ignore this layer when they throw shadows
	_nodes.append(n)

static func _many(m: Mesh, at: Array, custom: Array = []) -> MultiMeshInstance3D:
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.use_custom_data = custom.size() > 0
	mm.mesh = m
	mm.instance_count = at.size()
	for i in at.size():
		mm.set_instance_transform(i, at[i])
		if custom.size():
			mm.set_instance_custom_data(i, custom[i])
	var n := MultiMeshInstance3D.new()
	n.multimesh = mm
	n.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return n

## fields, houses and trees behind the stands
func _outside(r: JSRng, R0: float, cap: float, night: bool, solid: Callable) -> void:
	var g := MeshInstance3D.new()
	g.mesh = PlaneMesh.new()
	g.mesh.size = Vector2(1800, 1800)
	g.mesh.material = solid.call(Color("4a5a3a"), 1.0, 0.0, 0.5)
	g.position.y = -0.06
	g.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_keep(g)
	var h := MeshKit.new()
	for i in 90:
		var a: float = r.next() * TAU
		var d: float = R0 + 60.0 + r.next() * 330.0
		var H: float = (7.0 if small else 12.0) + pow(r.next(), 3) * (70.0 if cap > 45000 else 22.0)
		h.box(Vector3(12 + r.next() * 18, H, 12 + r.next() * 18), Vector3(cos(a) * d * 1.1, H / 2, sin(a) * d), r.next() * 1.5)
	_keep(h.node(solid.call(Color("9a9790"), 0.85, 0.0, 0.3, { "windows": 2.0 if night else 1.0 }), false))
	var crown := MeshKit.new()
	for i in 70:
		var dir := Vector3(r.gauss(), r.gauss() * 0.8, r.gauss()).normalized()
		var c: Vector3 = Vector3(0, 5.2, 0) + dir * Vector3(2.3, 2.0, 2.3) * (0.55 + r.next() * 0.45)
		var u: Vector3 = Vector3(r.gauss(), r.gauss(), r.gauss()).normalized()
		var v: Vector3 = u.cross(dir).normalized() * (1.0 + r.next() * 0.5)
		u = v.cross(dir).normalized() * v.length()
		var k: int = crown.pos.size()
		crown.quad(c - u - v, c + u - v, c + u + v, c - u + v)
		for q in 4:
			crown.nor[k + q] = (dir + Vector3(0, 0.35, 0)).normalized()
			crown.uv2.append(Vector2((dir.y + 1.0) * 0.5, r.next()) if q == 0 else crown.uv2[k])
	var trunk := MeshKit.new()
	trunk.bar(Vector3(0, -0.1, 0), Vector3(0.1, 4.6, 0), 0.22, 8, 0.10)
	for i in 5:
		var a: float = i * 1.26
		trunk.bar(Vector3(0.05, 2.6 + i * 0.3, 0), Vector3(cos(a) * 1.4, 4.6 + i * 0.25, sin(a) * 1.4), 0.09, 5, 0.03)
	var at: Array = []
	var cu: Array = []
	for i in (170 if small else 60):
		var a: float = r.next() * TAU
		var d: float = R0 + r.next() * 150.0
		var k: float = (6.0 + r.next() * 8.0) / 7.4
		at.append(Transform3D(Basis(Vector3.UP, i * 1.7).scaled(Vector3(k, k * (0.9 + (i % 5) * 0.06), k)), Vector3(cos(a) * d * 1.15, -0.06, sin(a) * d)))
		cu.append(Color((i % 7) * 0.08 - 0.2, 0, 0))
	_keep(_many(crown.mesh(MeshKit.shader("res://stadium/leaf.gdshader")), at, cu))
	_keep(_many(trunk.mesh(solid.call(Color("5a4636"), 1.0, 0.0, 0.4)), at))

## puts the finished parts on stage
func build(atlas: Texture2D) -> void:
	for n in _nodes:
		add_child(n)
	_nodes.clear()
	if crowd:
		crowd.set_shader_parameter("atlas", atlas)
	await set_led(_strip)

func set_led(texts: Array) -> void:
	var v: SubViewport = Kit._view(self, 1024)
	v.size = Vector2i(4096, 128)
	var bg: Array = [_accent, "0b1020", "f4f4f0", "101418", "d8ff3e", "0c3b2e", "1b1fd0", "e6372a"]
	var w: float = 4096.0 / texts.size()
	var g := Kit.Page.new()
	g.size = Vector2(4096, 128)
	g.paint = func(c: Kit.Page) -> void:
		for i in texts.size():
			var b: String = bg[i % bg.size()]
			c.box(i * w, 0, w, 128, Color(b))
			c.word(texts[i], i * w + w / 2.0, 64, 92, w * 0.86, Kit.font("archivo-800"), "0a0c10" if Color(b).get_luminance() > 0.55 else "ffffff")
	v.add_child(g)
	led.set_shader_parameter("strip", (await Kit.bake([v]))[0])

## metres in front of the camera without spectators
func room(d: float) -> void:
	for n in _pit:
		n.visible = d < 10.0
	if crowd and d != _room:
		_room = d
		crowd.set_shader_parameter("room", d)

## how loud the fans are, 0..1 for the home side and the visitors
func update(dt: float, a: float, b: float) -> void:
	_ex += (a - _ex) * minf(1.0, dt * 2.2)
	_ex2 += (b - _ex2) * minf(1.0, dt * 2.2)
	if crowd:
		crowd.set_shader_parameter("ex", _ex)
		crowd.set_shader_parameter("ex2", _ex2)
	if flags:
		flags.set_shader_parameter("ex", _ex)
