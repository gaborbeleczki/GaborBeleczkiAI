## What people in the cities ask for: runs, targets, free kicks, searches, errands and keepy-uppies.
class_name Tasks
extends RefCounted

class Task:
	extends RefCounted
	var state: String = "run"
	var left: float = -1.0
	var g := Node3D.new()
	var marks: Array[Vector2] = []
	var title: String = ""
	var count: String = ""
	var why: String = ""
	var R: Roam
	var _sol: Array = []

	func _init(r: Roam) -> void:
		R = r
		R.city.add_child(g)

	func solid(s: SolidSet.Solid) -> SolidSet.Solid:
		R.city.solids.add(s)
		_sol.append(s)
		return s

	func update(dt: float) -> void:
		if left >= 0.0 and state == "run":
			var a: int = ceili(left)
			left -= dt
			if left < 5.0 and ceili(left) != a:
				R.snd.hit("click")
			if left <= 0.0:
				left = 0.0
				fail(Txt.L("Letelt az idő.", "Time is up."))

	func fail(w: String = "") -> void:
		if state == "run":
			state = "fail"
			why = w

	func ok() -> void:
		if state == "run":
			state = "ok"

	func hit(_s: SolidSet.Solid, _v: float) -> void:
		pass

	func event(_e: Dictionary) -> void:
		pass

	func end() -> void:
		g.queue_free()
		R.city.solids.drop(_sol)
		R.m.targets = []
		R.m.barrier = null

## pillar of light marking a place to go
static func beacon(r: float = 1.4, h: float = 2.6, col: Color = Color("ffc400")) -> Node3D:
	var k := MeshKit.new()
	for i in 36:
		var a: float = TAU * i / 36.0
		var b: float = TAU * (i + 1) / 36.0
		k.quad(Vector3(sin(a) * r, 0, cos(a) * r), Vector3(sin(b) * r, 0, cos(b) * r), Vector3(sin(b) * r, h, cos(b) * r), Vector3(sin(a) * r, h, cos(a) * r), Vector2(0, 1), Vector2(1, 1), Vector2(1, 0), Vector2(0, 0))
	var n := Node3D.new()
	n.add_child(k.node(MeshKit.shader("res://world/beacon.gdshader", { "color": col }), false))
	var q := MeshKit.new()
	for i in 48:
		var a := Vector3(sin(TAU * i / 48.0), 0, cos(TAU * i / 48.0))
		var b := Vector3(sin(TAU * (i + 1) / 48.0), 0, cos(TAU * (i + 1) / 48.0))
		q.quad(a * (r - 0.1), a * r, b * r, b * (r - 0.1))
	var f := StandardMaterial3D.new()
	f.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	f.albedo_color = Color(col, 0.95)
	f.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	f.cull_mode = BaseMaterial3D.CULL_DISABLED
	var ring: MeshInstance3D = q.node(f, false)
	ring.position.y = 0.035
	n.add_child(ring)
	return n

static func paint(c: Color, rough: float = 0.6) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = c
	m.roughness = rough
	return m

static func thing(mesh: Mesh, m: Material, at: Vector3) -> MeshInstance3D:
	var n := MeshInstance3D.new()
	n.mesh = mesh
	n.material_override = m
	n.position = at
	return n

static func dist(ax: float, az: float, bx: float, bz: float) -> float:
	return sqrt((ax - bx) * (ax - bx) + (az - bz) * (az - bz))

static func make(r: Roam, d: Dictionary) -> Task:
	match d.k:
		"run": return Run.new(r, d)
		"hit": return Hit.new(r, d)
		"bar", "fk": return Shot.new(r, d)
		"jug": return Juggle.new(r, d)
		"find": return Find.new(r, d)
		_: return Talk.new(r, d)

## dribble through gates against the clock
class Run:
	extends Task
	var i: int = 0
	var pts: Array
	var b: Node3D
	var b2: Node3D

	func _init(r: Roam, d: Dictionary) -> void:
		super(r)
		pts = d.pts
		left = d.time
		title = Txt.L("Vezesd végig a labdát a kapukon", "Dribble through every gate")
		b = Tasks.beacon(1.7, 3.0)
		b2 = Tasks.beacon(1.2, 1.2, Color("f1f0ea"))
		g.add_child(b)
		g.add_child(b2)
		if d.get("cones") != false:
			var cone: ArrayMesh = City.mesh_of(City._bin, City.shared().cone, MeshKit.shader("res://world/scenery.gdshader"))
			for n in pts.size():
				var p: Array = pts[n]
				var q: Array = pts[n + 1] if n + 1 < pts.size() else (pts[n - 1] if n > 0 else p)
				var a: float = atan2(q[0] - p[0], q[1] - p[1]) + PI / 2.0
				for s in [-1.0, 1.0]:
					var at := Vector3(p[0] + sin(a) * 1.75 * s, 0.01, p[1] + cos(a) * 1.75 * s)
					g.add_child(Tasks.thing(cone, null, at))
					solid(SolidSet.cyl(at.x, at.z, 0.15, 0.5, "cone", 0.3))
		show()

	func show() -> void:
		count = "%d/%d" % [i, pts.size()]
		marks = []
		if i < pts.size():
			b.position = Vector3(pts[i][0], 0, pts[i][1])
			marks = [Vector2(pts[i][0], pts[i][1])]
		b2.visible = i + 1 < pts.size()
		if b2.visible:
			b2.position = Vector3(pts[i + 1][0], 0, pts[i + 1][1])

	func update(dt: float) -> void:
		super(dt)
		if state != "run" or i >= pts.size():
			return
		var p: Array = pts[i]
		if Tasks.dist(R.m.ball.px, R.m.ball.pz, p[0], p[1]) < 1.75 and Tasks.dist(R.hero.x, R.hero.z, p[0], p[1]) < 4.5:
			i += 1
			R.snd.hit("pick")
			show()
			if i >= pts.size():
				ok()

## hit painted boards with the ball
class Hit:
	extends Task
	class Board:
		var n: Node3D
		var s: SolidSet.Solid
		var at: Vector3
		var done: float = 0.0
	var L: Array[Board] = []

	func _init(r: Roam, d: Dictionary) -> void:
		super(r)
		left = d.time
		title = Txt.L("Találd el az összes céltáblát", "Hit every target board")
		for q in d.boards:
			var b := Board.new()
			b.at = Vector3(q[0], q[1], q[2])
			b.n = Node3D.new()
			b.n.position = b.at
			b.n.rotation.y = q[3]
			var z: float = 0.0
			for c in [[1.0, "23282c"], [0.94, "f1f0ea"], [0.73, "d4543a"], [0.52, "f1f0ea"], [0.32, "d4543a"], [0.13, "ffc400"]]:
				var m := CylinderMesh.new()
				m.top_radius = q[4] * c[0]
				m.bottom_radius = q[4] * c[0]
				m.height = 0.08 + z
				m.radial_segments = 40
				m.rings = 0
				var x: MeshInstance3D = Tasks.thing(m, Tasks.paint(Color(c[1])), Vector3.ZERO)
				x.rotation.x = PI / 2.0
				b.n.add_child(x)
				z += 0.008
			g.add_child(b.n)
			b.s = SolidSet.box(q[0], q[2], q[4] * 2.0, 0.14, 1.0, "target", q[3], 0.35)
			b.s.y0 = q[1] - q[4]
			b.s.y1 = q[1] + q[4]
			b.s.soft = q[1] - q[4] > 1.6
			solid(b.s)
			L.append(b)
		sync()

	func sync() -> void:
		var o: Array[Board] = L.filter(func(b: Board) -> bool: return b.done == 0.0)
		R.m.targets = o.map(func(b: Board) -> Dictionary: return { "x": b.at.x, "y": b.at.y, "z": b.at.z })
		marks = []
		for b in o:
			marks.append(Vector2(b.at.x, b.at.z))
		count = "%d/%d" % [L.size() - o.size(), L.size()]

	func hit(s: SolidSet.Solid, _v: float) -> void:
		for b in L:
			if b.s != s or b.done > 0.0:
				continue
			var c: SimBall = R.m.ball
			if Vector2(c.py - b.at.y, Tasks.dist(c.px, c.pz, b.at.x, b.at.z)).length() > (s.y1 - s.y0) / 2.0 + 0.2:
				return
			b.done = 0.001
			s.off = true
			R.snd.hit("post", 0.7)
			R.snd.hit("pick")
			sync()
			if L.all(func(q: Board) -> bool: return q.done > 0.0):
				ok()

	func update(dt: float) -> void:
		super(dt)
		for b in L:
			if b.done > 0.0:
				b.done += dt
				b.n.rotation.x = minf(1.4, b.done * 5.0)
				b.n.position.y = b.at.y - maxf(0.0, b.done - 0.2) ** 2 * 9.0
				b.n.visible = b.n.position.y > -1.0

## strikes from a chalk line: the crossbar, or a free kick over a wall
class Shot:
	extends Task
	var tries: int
	var need: int
	var got: int = 0
	var used: int = 0
	var x: float
	var bar: bool
	var gx: float
	var wait: float = 0.0
	var armed: bool = true
	var in_net: bool = false

	func _init(r: Roam, d: Dictionary) -> void:
		super(r)
		bar = d.k == "bar"
		tries = int(d.tries)
		need = int(d.n)
		var p: Dictionary = R.city.cfg
		gx = -p.L / 2.0
		x = gx + minf(d.dist, p.L - 2.0)
		title = Txt.L("Találd el a keresztlécet a vonal mögül", "Hit the crossbar from behind the line") if bar else Txt.L("Szabadrúgásgól a sorfal fölött", "Score a free kick over the wall")
		var ln := PlaneMesh.new()
		ln.size = Vector2(0.12, p.W - 1.0)
		var lm: StandardMaterial3D = Tasks.paint(Color("ffc400"))
		lm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		var li: MeshInstance3D = Tasks.thing(ln, lm, Vector3(x, 0.03, 0))
		li.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		g.add_child(li)
		if bar:
			R.m.targets = [{ "x": gx, "y": p.goalH + 0.04, "z": 0.0, "pull": 0.62 }]
		else:
			var wx: float = gx + maxf(4.2, d.dist - 6.2)
			var body := CapsuleMesh.new()
			body.radius = 0.24
			body.height = 1.63
			var head := SphereMesh.new()
			head.radius = 0.13
			head.height = 0.26
			var red: StandardMaterial3D = Tasks.paint(Color("d4543a"), 0.5)
			for i in int(d.wall):
				var z: float = (i - (d.wall - 1.0) / 2.0) * 0.62
				g.add_child(Tasks.thing(body, red, Vector3(wx, 0.86, z)))
				g.add_child(Tasks.thing(head, red, Vector3(wx, 1.72, z)))
				solid(SolidSet.box(wx, z, 0.5, 0.6, 1.8, "dummy", 0.0, 0.25))
			R.m.barrier = { "x": wx, "h": 2.05 }
			R.m.targets = [{ "x": gx, "y": p.goalH - 0.45, "z": p.goalHalfW - 0.4 }, { "x": gx, "y": p.goalH - 0.45, "z": -p.goalHalfW + 0.4 }]
		marks = [Vector2(gx, 0)]
		reset()
		sync()

	func sync() -> void:
		count = "%d/%d · %s: %d/%d" % [got, need, Txt.L("lövés", "shots"), used, tries]

	func reset() -> void:
		var h: SimP = R.hero
		R.m.ball.place(x + 0.5, 0.0)
		h.x = x + 1.9
		h.z = 0.4
		h.vx = 0.0
		h.vz = 0.0
		h.h = -PI / 2.0
		h.act = null
		R.m.owner = null
		R.m.last = null
		R.yaw = -PI / 2.0
		R.pitch = 0.12
		armed = true
		in_net = false
		wait = 0.0
		R.cut()

	func event(e: Dictionary) -> void:
		if e.t == "post" and bar and e.get("own") and not armed and wait > 0.0 and not in_net:
			in_net = true
			score()

	func score() -> void:
		got += 1
		R.snd.hit("pick")
		R.folk.cheer()
		sync()
		if got >= need:
			ok()

	func update(dt: float) -> void:
		super(dt)
		if state != "run":
			return
		var b: SimBall = R.m.ball
		if armed:
			var l = R.m.last
			if l and l.kind == "shot" and b.speed > 7.0:
				armed = false
				wait = 3.2
				used += 1
				if b.px < x - 0.6:
					used -= 1
					R.hud.toast(Txt.L("A vonal mögül lőj!", "Shoot from behind the line!"))
					reset()
				sync()
			elif b.px < x - 1.4 or Tasks.dist(b.px, b.pz, R.hero.x, R.hero.z) > 9.0:
				reset()
			return
		wait -= dt
		var c: Dictionary = R.city.cfg
		if not bar and not in_net and b.px < gx - 0.05 and absf(b.pz) < c.goalHalfW and b.py < c.goalH:
			in_net = true
			R.snd.hit("net")
			score()
		if state == "run" and wait <= 0.0:
			if used >= tries and got < need:
				fail(Txt.L("Elfogytak a lövések.", "No shots left."))
			else:
				reset()

## find things lying around
class Find:
	extends Task
	var it: Array = []

	func _init(r: Roam, d: Dictionary) -> void:
		super(r)
		left = d.get("time", -1.0)
		title = City.ls(d.what)
		for p in d.items:
			var n := Node3D.new()
			n.position = Vector3(p[0], 0, p[1])
			n.add_child(_mesh(d.get("as", "")))
			n.add_child(Tasks.beacon(0.5, 1.5))
			g.add_child(n)
			it.append({ "p": Vector2(p[0], p[1]), "n": n, "got": false })
		sync()

	func _mesh(k: String) -> MeshInstance3D:
		if k == "cloth":
			var q := MeshKit.new()
			var at := func(i: int, j: int) -> Vector3:
				var a: float = (i / 12.0 - 0.5) * 0.9
				var b: float = (j / 10.0 - 0.5) * 0.7
				return Vector3(a, 0.10 + 0.05 * sin(a * 13.0 + 1.0) * cos(b * 11.0) + 0.04 * sin(b * 19.0), b)
			for i in 12:
				for j in 10:
					q.quad(at.call(i, j), at.call(i, j + 1), at.call(i + 1, j + 1), at.call(i + 1, j))
			var m: StandardMaterial3D = Tasks.paint(Color(["f1f0ea", "7fb0d8", "d4543a", "f0c94a"][randi() % 4]), 0.95)
			m.cull_mode = BaseMaterial3D.CULL_DISABLED
			return q.node(m)
		if k == "lamp":
			var c := CylinderMesh.new()
			c.top_radius = 0.15
			c.bottom_radius = 0.15
			c.height = 0.34
			var m: StandardMaterial3D = Tasks.paint(Color("ffd9a0"))
			m.emission_enabled = true
			m.emission = Color("ff9a3c")
			m.emission_energy_multiplier = 1.6
			return Tasks.thing(c, m, Vector3(0, 0.19, 0))
		var s := SphereMesh.new()
		s.radius = 0.13 if k == "coco" else (0.075 if k == "orange" else 0.11)
		s.height = s.radius * 2.0
		return Tasks.thing(s, Tasks.paint(Color("f08a1c" if k == "orange" else ("6b8f3a" if k == "coco" else "f1f0ea"))), Vector3(0, s.radius + 0.012, 0))

	func sync() -> void:
		var n: int = 0
		marks = []
		for q in it:
			if q.got:
				n += 1
			else:
				marks.append(q.p)
		count = "%d/%d" % [n, it.size()]
		if n == it.size():
			ok()

	func update(dt: float) -> void:
		super(dt)
		for q in it:
			if not q.got and Tasks.dist(R.hero.x, R.hero.z, q.p.x, q.p.y) < 1.15:
				q.got = true
				q.n.visible = false
				R.snd.hit("pick")
				sync()

## walk over and tell somebody something
class Talk:
	extends Task
	var to: String
	var lines: Array

	func _init(r: Roam, d: Dictionary) -> void:
		super(r)
		to = d.to
		lines = d.lines
		var a: Walkers.Walker = R.npcs[to]
		title = Txt.L("Keresd meg: ", "Find ") + a.name
		marks = [Vector2(a.x, a.z)]
		var b: Node3D = Tasks.beacon(1.2, 2.8)
		b.position = Vector3(a.x, 0, a.z)
		g.add_child(b)

## keepy-uppy: strike when the ring closes
class Juggle:
	extends Task
	var n: int = 0
	var need: int
	var u: float = 0.0
	var T: float = 1.05
	var h: float = 1.15
	var go: bool = true
	var foot: float = 1.0
	var lives: int = 3
	var lock: float = 0.0
	var drop_t: float = 0.0
	var side: float = 0.0

	func _init(r: Roam, d: Dictionary) -> void:
		super(r)
		need = int(d.n)
		title = Txt.L("Dekázz! Akkor nyomd meg a passzt, amikor a gyűrű összeér.", "Keepy-uppies! Press pass when the ring closes.")
		count = "0/%d" % need
		R.hero.vx = 0.0
		R.hero.vz = 0.0
		R.hero.h = R.open_view([0.5, 0.0, 1.0, -0.5, 1.6, -1.0, 2.2, -1.6, 2.9, -2.2]) - 0.5 # the camera stands half to the side
		R.juggling = true

	func press() -> void:
		if not go or lock > 0.0:
			return
		var late: float = (u - 1.0) * T
		var win: float = 0.14 - minf(0.045, n * 0.0018)
		if absf(late) < win:
			n += 1
			count = "%d/%d" % [n, need]
			R.snd.hit("touch")
			if n % 10 == 0:
				R.folk.cheer(0.6)
			var q: float = 1.0 - absf(late) / win
			T = clampf(1.05 - n * 0.012 + (randf() - 0.5) * 0.12, 0.66, 1.1)
			h = 0.45 + T * T * 0.9
			u = 0.0
			foot = -foot
			side = (randf() - 0.5) * 0.16 * (1.4 - q)
			R.T.st.jug = maxf(R.T.st.jug, n)
			if n >= need:
				ok()
		elif late < -0.16: # far too early: does not count again at once
			lock = 0.18

	func update(dt: float) -> void:
		super(dt)
		if state != "run":
			return
		lock -= dt
		var p: SimP = R.hero
		var b: SimBall = R.m.ball
		p.vx = 0.0
		p.vz = 0.0
		p.ux = 0.0
		p.uz = 0.0
		var fx: float = sin(p.h)
		var fz: float = cos(p.h)
		if not go:
			drop_t -= dt
			b.py = maxf(0.11, b.py - dt * 3.5)
			b.px += fx * dt * 1.4
			b.pz += fz * dt * 1.4
			if p.act:
				p.act.t += dt
				if p.act.t > p.act.dur:
					p.act = null
			if drop_t <= 0.0:
				lives -= 1
				if lives <= 0:
					fail(Txt.L("Háromszor leesett.", "You dropped it three times."))
					return
				go = true
				u = 0.0
				T = 1.05
				h = 1.15
				n = maxi(0, n - 5)
				count = "%d/%d" % [n, need]
			return
		u += dt / T
		var w: float = minf(1.25, u)
		var s: float = foot * 0.12 + side * w
		b.px = p.x + fx * 0.42 + fz * s
		b.pz = p.z + fz * 0.42 - fx * s
		b.py = 0.36 + 4.0 * h * w * (1.0 - w)
		b.vx = 0.0
		b.vy = 0.0
		b.vz = 0.0
		b.wx = 3.0
		if not p.act and u > 1.0 - 0.2 / T:
			p.act = R.m.mk(p, "thigh", 0.2, 0.46, 0.0, 0.0)
			p.act.foot = "L" if foot > 0.0 else "R"
			p.act.done = true
		if p.act:
			p.act.t += dt
			if p.act.t > p.act.dur:
				p.act = null
		if u > 1.14:
			go = false
			drop_t = 1.0
			R.snd.hit("bounce", 0.4)

	func end() -> void:
		R.juggling = false
		R.hero.act = null
		super()
