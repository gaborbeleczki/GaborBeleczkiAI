## Shows a running match: players, officials, ball, nets, stadium, cameras and replays.
class_name MatchView
extends Node3D

const EXTRA: int = 5 ## referee, two assistants, two coaches
const BW: int = 9 ## numbers remembered of the ball per step

class Extra:
	var x: float
	var z: float
	var vx: float = 0.0
	var vz: float = 0.0
	var ax: float = 0.0
	var az: float = 0.0
	var ux: float = 0.0
	var uz: float = 0.0
	var rem: float = 0.0
	var h: float = 0.0
	var want: float = 0.0
	var clip: String = ""
	var gest: String = ""
	var upper: bool = false
	var up: bool = false
	var t: float = 0.0
	var dur: float = 0.0
	var goto: SimP = null

class Replay:
	var from: float
	var to: float
	var key: float
	var t: float = 0.0
	var speed: float = 0.62
	var angle: int = 0
	var angles: Array
	var end: int = 0
	var goal_x: float

signal replay_over

var m: SimMatch
var lib: HumanLib
var kits: Array ## home, away, keeper home, keeper away, referee
var day: Daylight
var arena: Arena ## null in the street
var city: City ## the district a street match is played in
var folk: Walkers
var goals: Array = []
var ground: Ground
var ball: BallView
var cam := Camera3D.new()
var hum: Array[Human] = []
var drv: Array[Driver] = []
var ids: Array[int] = []
var sheets: Array = []
var q: int
var o: Dictionary
var mode: String = "tele"
var yaw: float = PI ## where "up" on the stick points to
var time: float = 0.0
var rep: Replay = null
var intro: float = 0.0
var intro_len: float = 7.5
var close_t: float = 0.0
var hide_marks: bool = false
var _ex: Array[Extra] = []
var _br := PackedFloat32Array()
var _bat: int = 0
var _bn: int = 0
var _ba := PackedFloat32Array()
var _bb := PackedFloat32Array()
var _focus := Vector3.ZERO
var _cp := Vector3(0, 20, 70)
var _ct := Vector3.ZERO
var _cf: float = 30.0
var _snap: bool = true
var _shake: float = 0.0
var _close: int = -1
var _close_a: float = 0.0
var _dodge: float = 0.0
var _pro: float = 0.0
var _phase1: bool = false
var _ring: MeshInstance3D
var _ring2: MeshInstance3D
var _chev: MeshInstance3D
var _aim: MeshInstance3D
var _busy: Dictionary = {}
var _attr := CameraAttributesPractical.new()
var _cheer: int = 0

func _init(m_: SimMatch, lib_: HumanLib, o_: Dictionary) -> void:
	m = m_
	lib = lib_
	o = o_
	q = o.quality
	city = o.get("city")
	folk = o.get("folk")

## lighter graphics in the middle of a match
func lighten(quality: int) -> void:
	q = quality
	if city:
		city.lighten(q)
		city.open_side(true)
	else:
		day.lighten(q)
		ground.lighten(q)
	if q < 2:
		_attr.dof_blur_far_enabled = false

## builds everything; tell(0..1) drives the loading bar
func build(tell: Callable) -> void:
	add_child(cam)
	cam.far = 1500.0
	cam.attributes = _attr
	var T: Array = m.cfg.teams
	var c0: String = o.kits[0].c1
	var c1: String = o.kits[1].c1
	var k0: Dictionary = Kit.keeper_kit([c0, c1])
	var k1: Dictionary = Kit.keeper_kit([c0, c1, k0.c1])
	var rk: Dictionary = o.kits[0].duplicate()
	var refc: String = "17181c"
	for c in ["17181c", "e6ff2e", "2de0ff"]:
		if Kit.dist(c, c0) > 120.0 and Kit.dist(c, c1) > 120.0:
			refc = c
			break
	rk.merge({ "pattern": "p", "c1": refc, "c2": "9aa0aa", "shorts": "101114", "socks": "101114" }, true)
	kits = [o.kits[0], o.kits[1], k0, k1, rk]
	var big: int = 2048 if q > 0 else 1024
	var views: Array = []
	for i in 5:
		views.append(Kit.sheet(self, lib.seams, kits[i], T[i % 2].code if i < 4 else "", o.sponsors[i % 2] if i < 4 else "", big))
	for p in m.ps:
		views.append(Kit.player_print(self, _kit(p), p.def.num, p.def.short, not p.gk and o.sponsors[int(p.team)] == "", 512))
	tell.call(0.1)
	var tex: Array = await Kit.bake(views)
	sheets = tex.slice(0, 5)
	tell.call(0.2)
	var plan: int = -1
	if city:
		day = city.day
	else:
		day = Daylight.new(o.tod, o.weather, q, int(o.stadium.seed) % 17 * 0.137)
		arena = Arena.new()
		plan = Jobs.one(func() -> void: arena.plan(o.stadium, day, q))
	# people are put together on all processor cores
	for t in ["c_suit", "c_jacket", "c_shoes"]:
		lib.cloth_tex(t)
	var extra: int = 0 if city else EXTRA
	var n: int = m.ps.size() + extra
	hum.resize(n)
	var r := JSRng.new(int(o.stadium.seed) * 31 + 5)
	var jobs: Array = []
	for i in m.ps.size():
		jobs.append(_job(m.ps[i], tex[5 + i]))
	for e in extra:
		var coach: bool = e > 2
		var look: Dictionary = { "seed": int(o.stadium.seed) * 91 + e * 17, "height": 1.78 + r.next() * 0.08, "skin": r.next() * 0.35 + (0.45 if r.chance(0.25) else 0.0), "hair": r.pick(["short", "side", "buzz", "bald"]), "hairColor": r.pick(["grey", "black", "brown"]) if coach else r.pick(["black", "brown", "darkbrown"]), "beard": r.int_(3), "heavy": 0.5 if coach else 0.0 }
		var fit: String = ("c_jacket" if o.weather == "snow" or e == 4 else "c_suit") if coach else "kit"
		jobs.append([look, { "outfit": fit, "map": lib.tex[fit] if coach else sheets[4], "boots": "111111" }])
	await Jobs.each(func(i: int) -> void: hum[i] = Human.prepare(lib, jobs[i][0], jobs[i][1]), n, func(k: float) -> void: tell.call(0.2 + 0.35 * k))
	if city:
		goals = city.goals
	else:
		await Jobs.done(plan)
		tell.call(0.6)
		day.lift(arena.roof_h)
		add_child(day)
		var atlas: Texture2D = await Fans.atlas(self, lib, sheets[0], sheets[1], o.weather == "snow")
		tell.call(0.85)
		add_child(arena)
		await arena.build(atlas)
		var P: Dictionary = m.cfg.pitch
		ground = Ground.new(P, day, q, 2 if int(o.stadium.seed) % 7 == 0 else 1, Color(c0))
		add_child(ground)
		goals = ground.goals
	ball = BallView.new(3 if day.snow > 0.0 else int(o.stadium.seed) % 3)
	add_child(ball)
	for i in n:
		add_child(hum[i])
		drv.append(Driver.new(hum[i].an, lib.clips))
		_wet(hum[i])
	for p in m.ps:
		ids.append(int(p.def.id))
	var s: float = m.W2
	for e in extra:
		var x := Extra.new()
		x.x = [6.0, 20.0, -20.0, -10.0, 10.0][e]
		x.z = [8.0, s + 0.8, -s - 0.8, s + 2.6, s + 2.6][e]
		x.h = 0.0 if e == 0 or e == 2 else PI
		_ex.append(x)
	_marks()
	_br.resize(Driver.KEEP * BW)
	capture()
	capture()
	_pro = atan2(m.dir[int(m.cfg.human)], 0.0) if m.cfg.human >= 0 else PI / 2.0
	tell.call(0.95)

func _kit(p: SimP) -> Dictionary:
	return kits[2 + p.team] if p.gk else kits[p.team]

func _wet(h: Human) -> void:
	if day.wet > 0.0:
		h.skin.set_shader_parameter("wet", 1.0)
		h.cloth.set_shader_parameter("wet", 1.0)

func _job(p: SimP, prt: Texture2D) -> Array:
	var d = p.def
	var k: Dictionary = _kit(p)
	var id: String = str(int(d.id))
	var cold: bool = o.weather == "snow"
	var long: bool = p.gk or (JS.hash_("l" + id) % 3 > 0 if cold else JS.hash_("l" + id) % 9 == 0)
	var look: Dictionary = Human.look_of(d)
	if o.get("looks") and o.looks.has(int(d.id)): # somebody from the world tour
		look.merge(o.looks[int(d.id)], true)
	return [look, { "outfit": "keeper" if p.gk else "kit", "map": sheets[2 + p.team if p.gk else p.team], "print": prt, "boots": o.boots[int(d.id)] if o.get("boots") and o.boots.has(int(d.id)) else Kit.BOOTS[JS.hash_("b" + id) % Kit.BOOTS.size()], "band": Kit.band(k) if p.slot == _captain(p.team) and not city else null, "sleeve": Color(k.c1) if long else null }]

func _captain(team: int) -> int:
	var b: int = 0
	var bo: float = 0.0
	for p in m.teams[team]:
		if not p.gk and p.def.ovr > bo:
			bo = p.def.ovr
			b = p.slot
	return b

## a substitute takes over: new body, new number
func _swap(i: int) -> void:
	_busy[i] = true
	var p: SimP = m.ps[i]
	var tex: Array = await Kit.bake([Kit.player_print(self, _kit(p), p.def.num, p.def.short, not p.gk and o.sponsors[int(p.team)] == "", 512)])
	var j: Array = _job(p, tex[0])
	var h: Human = Human.prepare(lib, j[0], j[1])
	hum[i].queue_free()
	hum[i] = h
	add_child(h)
	_wet(h)
	drv[i].an = h.an
	ids[i] = int(p.def.id)
	_busy.erase(i)

func _marks() -> void:
	var pl := PlaneMesh.new()
	pl.size = Vector2(1.8, 1.8)
	var mk := func(dash: float, c: Color) -> MeshInstance3D:
		var n := MeshInstance3D.new()
		n.mesh = pl
		n.material_override = MeshKit.shader("res://game/marker.gdshader", { "dashed": dash, "c": MeshKit.lin(c) })
		n.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		n.visible = false
		add_child(n)
		return n
	_ring = mk.call(0.0, Color("ffc400"))
	_ring2 = mk.call(1.0, Color.WHITE)
	var k := MeshKit.new()
	k.quad(Vector3(0, 0, 0), Vector3(0.17, 0.16, 0), Vector3(0.17, 0.25, 0), Vector3(0, 0.1, 0))
	k.quad(Vector3(0, 0, 0), Vector3(0, 0.1, 0), Vector3(-0.17, 0.25, 0), Vector3(-0.17, 0.16, 0))
	var cm := StandardMaterial3D.new()
	cm.albedo_color = Color("ffc400")
	cm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	cm.cull_mode = BaseMaterial3D.CULL_DISABLED
	cm.no_depth_test = true
	cm.disable_fog = true
	cm.render_priority = 5
	_chev = k.node(cm, false)
	add_child(_chev)
	var a := MeshKit.new()
	a.quad(Vector3(-0.25, 0, 0), Vector3(-0.25, 0, 1), Vector3(0.25, 0, 1), Vector3(0.25, 0, 0))
	_aim = a.node(MeshKit.shader("res://game/aim.gdshader", { "c": MeshKit.lin(Color("ffc400")) }), false)
	add_child(_aim)

# ---------------------------------------------------------------- what the simulation says
func capture() -> void:
	var thr = null
	if m.phase == "restart" and m.restart and m.restart.type == "throw" and not m.restart.kicked:
		thr = m.restart.taker
	for i in m.ps.size():
		drv[i].capture(m.ps[i], m, thr)
	_officials(1.0 / 60.0)
	for i in _ex.size():
		drv[m.ps.size() + i].capture_extra(_ex[i])
	var b: SimBall = m.ball
	_ba = _bb
	_bb = PackedFloat32Array([b.px, b.py, b.pz, b.vx, b.vy, b.vz, b.wx, b.wy, b.wz])
	if _ba.is_empty():
		_ba = _bb
	_bat = (_bat + 1) % Driver.KEEP
	_bn = mini(_bn + 1, Driver.KEEP)
	for i in BW:
		_br[_bat * BW + i] = _bb[i]

func _ball_at(back: int) -> PackedFloat32Array:
	var i: int = posmod(_bat - back, Driver.KEEP) * BW
	return _br.slice(i, i + BW)

func _go(e: Extra, x: float, z: float, vmax: float, face: float, dt: float) -> void:
	var dx: float = x - e.x
	var dz: float = z - e.z
	var d: float = sqrt(dx * dx + dz * dz)
	var v: float = minf(vmax, d * 1.3) if d >= 0.5 else 0.0
	e.ux = dx / d * v if d > 0.0 else 0.0
	e.uz = dz / d * v if d > 0.0 else 0.0
	e.rem = d
	var k: float = 1.0 - exp(-3.4 * dt)
	e.ax = (e.ux - e.vx) * k / dt
	e.az = (e.uz - e.vz) * k / dt
	e.vx += e.ax * dt
	e.vz += e.az * dt
	e.x += e.vx * dt
	e.z += e.vz * dt
	e.want = atan2(e.vx, e.vz) if sqrt(e.vx * e.vx + e.vz * e.vz) > 2.4 else face
	e.h += clampf(wrapf(e.want - e.h, -PI, PI), -5.0 * dt, 5.0 * dt)

func _officials(dt: float) -> void:
	var b: SimBall = m.ball
	for i in _ex.size():
		var e: Extra = _ex[i]
		var face: float = atan2(b.px - e.x, b.pz - e.z)
		if i == 0:
			if e.goto and e.dur > 0.0:
				_go(e, e.goto.x + 1.4, e.goto.z + 0.6, 6.0, atan2(e.goto.x - e.x, e.goto.z - e.z), dt)
			else:
				_referee(e, b, face, dt)
		elif i < 3: # the assistants stay level with the last defender
			var s: int = 1 if i == 1 else -1
			var team: int = 1 if m.dir[0] == s else 0
			_go(e, clampf(s * maxf(0.0, maxf(m.adv(1 - team, b.px), minf(m.L2, m.offLine[team]))), -m.L2, m.L2), e.z, 7.0, PI if i == 1 else 0.0, dt)
		else:
			_go(e, (-10.0 if i == 3 else 10.0) + sin(m.time * 0.12 + i) * 2.5, m.W2 + 2.6, 1.4, face, dt)
		if e.dur > 0.0:
			e.t += dt
			e.dur -= dt
			if e.dur <= 0.0:
				e.gest = ""
				e.goto = null
		var wait: bool = e.goto != null and Vector2(e.goto.x - e.x, e.goto.z - e.z).length() > 3.2
		if wait:
			e.t = 0.0
		e.clip = "" if wait else e.gest
		e.upper = e.up

## the referee follows play from the side, but out of the way of the ball and the players
func _referee(e: Extra, b: SimBall, face: float, dt: float) -> void:
	var to := Vector2(clampf(b.px * 0.86, -m.L2 + 14.0, m.L2 - 14.0), clampf(b.pz * 0.62 - 9.0 * (1.0 if b.px > 0.0 else -1.0), -m.W2 + 8.0, m.W2 - 8.0))
	var me := Vector2(e.x, e.z)
	var soon := Vector2(b.px + b.vx * 0.5, b.pz + b.vz * 0.5) # where the ball will be in half a second
	var off: Vector2 = me - soon
	if off.length() < 8.0:
		var side: Vector2 = off.normalized() if off.length() > 0.5 else Vector2(0, -signf(b.pz) if b.pz != 0.0 else 1.0)
		to = soon + side * 10.0
		if absf(to.y) > m.W2 - 3.0: # no room on this side: along the line instead
			to = soon + Vector2(-signf(b.px) if b.px != 0.0 else 1.0, 0) * 10.0
	for p: SimP in m.ps:
		var d: Vector2 = me - Vector2(p.x + p.vx * 0.3, p.z + p.vz * 0.3)
		var l: float = d.length()
		if l < 2.6 and l > 0.01 and not p.off:
			to += d / l * (2.6 - l) * 4.0
			if l < 1.0: # nobody walks through anybody
				e.x += d.x / l * (1.0 - l) * minf(1.0, dt * 12.0)
				e.z += d.y / l * (1.0 - l) * minf(1.0, dt * 12.0)
	_go(e, to.x, to.y, 7.2, face, dt)

## gestures from the officials (0-2) and the benches (3, 4)
func gesture(who: int, clip: String, dur: float, upper: bool = true, to: SimP = null) -> void:
	if who >= _ex.size():
		return
	var e: Extra = _ex[who]
	e.gest = clip
	e.t = 0.0
	e.dur = dur
	e.up = upper
	e.goto = to

# ---------------------------------------------------------------- picture
func _pose(k: float, dt: float) -> void:
	if absf(_ba[0] - _bb[0]) + absf(_ba[2] - _bb[2]) > 4.0:
		k = 1.0
	var b := Vector3(lerpf(_ba[0], _bb[0], k), lerpf(_ba[1], _bb[1], k), lerpf(_ba[2], _bb[2], k))
	ball.spin(Vector3(_bb[6], _bb[7], _bb[8]), dt)
	var n: int = hum.size()
	var g: int = WorkerThreadPool.add_group_task(func(i: int) -> void: drv[i].pose(k, b, dt), n, -1, true)
	WorkerThreadPool.wait_for_group_task_completion(g)
	var hand := Vector3(0, -1, 0)
	var tn: float = tan(deg_to_rad(cam.fov) * 0.5) * 3.7
	var lod: float = [11.0, 20.0, 34.0, 60.0][q]
	for i in n:
		var h: Human = hum[i]
		var d: Driver = drv[i]
		h.visible = not d.b.hide
		if d.b.hide:
			continue
		h.position = d.pos
		h.rotation.y = d.h
		h.set_lod(1 if cam.position.distance_to(d.pos + Vector3.UP) * tn > lod else 0)
		h.show_pose()
		if i < m.ps.size() and rep == null:
			m.ps[i].limbs = d.limbs
		if d.b.ball_hands:
			var c: Vector3 = (d.an.P[8] + d.an.P[16]) * 0.5 * d.an.scale + Vector3(0, 0.02, 0.1)
			hand = h.transform * c
	ball.position = Vector3(hand.x, maxf(0.11, hand.y), hand.z) if hand.y > 0.0 else b
	_focus = ball.position
	if city:
		city.update(dt, _focus, b, Vector3(_bb[3], _bb[4], _bb[5]))
		return
	for x in goals:
		x.update(dt, b, Vector3(_bb[3], _bb[4], _bb[5]))

## alpha: how far between the last two simulation steps we are
func render(alpha: float, dt: float) -> void:
	time += dt
	if rep:
		var r: Replay = rep
		var sp: float = r.speed * (0.5 if absf(r.from - r.t * 60.0 - r.key - 22.0) < 40.0 and r.angle > 0 else 1.0)
		r.t += dt * sp
		var back: float = r.from - r.t * 60.0
		if back <= r.to:
			r.angle += 1
			if r.angle >= r.angles.size():
				stop_replay()
			else:
				r.t = 0.0
				r.speed = 0.5
				r.from = minf(r.from, roundf(r.key + 130.0))
				_snap = true
				back = r.from
		if rep:
			var f: int = floori(back)
			for d in drv:
				d.rewind(f)
			_ba = _ball_at(f + 1)
			_bb = _ball_at(f)
			_pose(1.0 - (back - f), dt * sp)
	else:
		for i in m.ps.size():
			if ids[i] != int(m.ps[i].def.id) and not _busy.has(i):
				_swap(i)
		_pose(alpha, dt)
	_camera(dt)
	_lens()
	_overlays()
	if city:
		if folk:
			if m.phase == "goal" and _cheer != m.score[0] + m.score[1]:
				folk.cheer()
			_cheer = m.score[0] + m.score[1]
			folk.update(dt, Vector3(0, 1.0, 0), PI, cam.position)
		return
	ground.follow(cam)
	var att: int = 0
	if m.owner:
		att = m.owner.team
	elif m.held:
		att = m.held.team
	elif m.last:
		att = m.last.team
	if m.phase == "goal":
		var st: int = m.scorers[-1].team if m.scorers.size() else 0
		arena.update(dt, 1.0 if st == 0 else 0.02, 1.0 if st == 1 else 0.02)
		arena.led.set_shader_parameter("flash", 1.0 if st == 0 and m.celebT < 6.0 else 0.0)
	else:
		arena.update(dt, 0.16 + m.intensity * (0.62 if att == 0 else 0.2), 0.16 + m.intensity * (0.62 if att == 1 else 0.2))
		arena.led.set_shader_parameter("flash", 0.0)

func _overlays() -> void:
	var c: SimP = m.ctrl
	var on: bool = rep == null and not hide_marks and c != null and m.cfg.human >= 0 and not c.off and not m.phase in ["goal", "break", "full"] and close_t <= 0.0 and intro <= 0.0
	_ring.visible = on
	_chev.visible = on
	_ring2.visible = false
	_aim.visible = false
	if not on:
		return
	var g: Vector3 = hum[int(c.i)].position
	_ring.position = Vector3(g.x, 0.06, g.z)
	_ring.material_override.set_shader_parameter("power", m.hs.charge if m.hs.btn else 0.0)
	var d: float = cam.position.distance_to(Vector3(g.x, 2.0, g.z))
	_chev.scale = Vector3.ONE * clampf(d * tan(deg_to_rad(cam.fov) * 0.5) * 0.085, 0.5, 2.2)
	_chev.position = Vector3(g.x, c.def.height + 0.28 + sin(time * 4.0) * 0.03, g.z)
	_chev.basis = cam.basis.scaled(_chev.scale)
	var tg: SimP = m.recv if m.recv and m.recv != c and m.recv.team == c.team else (m.hs.target if m.owner == c else null)
	if tg:
		var t: Vector3 = hum[int(tg.i)].position
		_ring2.visible = true
		_ring2.position = Vector3(t.x, 0.055, t.z)
	var r = m.restart
	if r and not r.kicked and r.taker == c and r.type != "kickoff":
		_aim.visible = true
		_aim.position = Vector3(r.x, 0.07, r.z)
		_aim.rotation = Vector3(0, r.aim, 0)
		_aim.scale = Vector3(1, 1, 9.0 if r.type in ["penalty", "throw"] else 14.0)

# ---------------------------------------------------------------- replays and cameras
## play back from `from` to `to` seconds ago; `key` tells when the decisive moment happened
func start_replay(from: float, to: float, key: float, goal_x: float) -> bool:
	var n: int = mini(_bn - 2, roundi(from * 60.0))
	if n < 60:
		return false
	rep = Replay.new()
	rep.from = n
	rep.to = maxf(1.0, roundf(to * 60.0))
	rep.key = key * 60.0
	rep.goal_x = goal_x
	rep.angles = [0, 1] if int(m.tick) % 2 else [2, 0]
	_snap = true
	return true

func stop_replay() -> void:
	if rep == null:
		return
	rep = null
	for d in drv:
		d.rewind(0)
	_ba = _ball_at(1)
	_bb = _ball_at(0)
	_snap = true
	replay_over.emit()

func close_up(i: int, sec: float) -> void:
	if rep:
		return
	_close = i
	close_t = sec
	_close_a = time * 1.7
	_dodge = 0.0
	_snap = true

## how much stands between the camera at angle h and the man in close-up
func _crowded(h: float, D: float) -> float:
	var g: Vector3 = hum[_close].position
	var to := Vector2(sin(h), cos(h))
	var sum: float = 0.0
	for i in hum.size():
		var p := Vector2(hum[i].position.x - g.x, hum[i].position.z - g.z)
		var far: float = p.dot(to)
		if i != _close and far > 0.35 and far < D + 1.5:
			sum += maxf(0.0, 1.0 - absf(p.cross(to)) / (0.75 + 0.1 * far)) * (1.0 + far * 0.5)
	return sum

## nobody stands in front of the lens
func _lens() -> void:
	if cam.position.y > 3.6:
		return
	for i in hum.size():
		if Vector2(hum[i].position.x - cam.position.x, hum[i].position.z - cam.position.z).length() < 1.9:
			hum[i].visible = false

func cut() -> void:
	_snap = true

func bump(v: float) -> void:
	_shake = maxf(_shake, v)

static func _damp(a: float, b: float, k: float, dt: float) -> float:
	return a + (b - a) * (1.0 - exp(-k * dt))

func _camera(dt: float) -> void:
	var sz: Vector2 = get_viewport().get_visible_rect().size
	var asp: float = sz.x / sz.y
	var W2: float = m.W2
	var L2: float = m.L2
	var k: float = clampf(L2 * 2.0 / 105.0, 0.36, 1.0)
	var wide: float = 1.75 if asp < 1.0 else (1.25 if asp < 1.4 else 1.0)
	var f: Vector3 = _focus
	var H: int = int(m.cfg.human)
	var rs = m.restart
	_attr.dof_blur_far_enabled = false
	if intro > 0.0:
		var t: float = 1.0 - intro / intro_len
		intro -= dt
		var first: bool = t < 0.55
		if _phase1 != first:
			_phase1 = first
			_snap = true
		if first:
			var a: float = lerpf(0.6, 1.9, t / 0.55)
			_view(Vector3(cos(a) * L2, lerpf(9.0, 5.0, t) if city else lerpf(30.0, 16.0, t), sin(a) * W2 * 1.25), Vector3.ZERO, 48.0, 30.0, 30.0, dt, PI)
		else:
			var x: float = lerpf(-14.0, 10.0, (t - 0.55) / 0.45) * k
			_view(Vector3(x, 1.7, 13.0 * k), Vector3(x * 0.4, 1.5, -4.0), 40.0, 30.0, 30.0, dt, PI)
		return
	if rep:
		var g: float = rep.goal_x
		var s: float = signf(g)
		match rep.angles[rep.angle]:
			0: _view(Vector3(g + s * 7.5, 4.2, clampf(f.z * 0.5, -7.0, 7.0) + 4.5), Vector3(f.x, f.y * 0.6 + 0.4, f.z), 38.0, 3.0, 9.0, dt, PI)
			1:
				_view(Vector3(clampf(f.x - s * 3.0, -L2, L2), 1.9, W2 + 3.5), Vector3(f.x, f.y * 0.5 + 0.8, f.z), clampf(900.0 / maxf(14.0, W2 + 3.0 - f.z), 16.0, 40.0), 2.4, 9.0, dt, PI)
				_blur(f, 10.0)
			_: _view(Vector3(f.x - s * 9.0, 3.4, f.z + 4.0), Vector3(f.x + s * 4.0, 0.9, f.z), 42.0, 3.5, 8.0, dt, PI)
		return
	if close_t > 0.0 and _close >= 0:
		close_t -= dt
		if close_t <= 0.0:
			_snap = true
		var g: Vector3 = hum[_close].position
		var party: bool = m.phase == "goal"
		var h: float = hum[_close].rotation.y + sin(_close_a) * 0.5 + (sin(time * 0.5) * 0.5 if party else 0.0)
		var D: float = 5.4 if party else 4.2
		if _snap: # start where the view is free
			var best: float = 1e9
			for off in [0.0, 0.5, -0.5, 1.0, -1.0, 1.5, -1.5, 2.0, -2.0]:
				var c: float = _crowded(h + off, D) + absf(off) * 0.25
				if c < best:
					best = c
					_dodge = off
		else: # and move aside when somebody runs into the picture
			var a: float = _crowded(h + _dodge - 0.12, D)
			var b: float = _crowded(h + _dodge + 0.12, D)
			_dodge += clampf(a - b, -1.0, 1.0) * dt * 1.3
		h += _dodge
		_view(Vector3(g.x + sin(h) * D, 1.55, g.z + cos(h) * D), Vector3(g.x, 1.2, g.z), 32.0 * sqrt(wide), 2.6, 14.0, dt, PI)
		_blur(g + Vector3.UP, 3.0)
		return
	if H >= 0 and rs and not rs.kicked and rs.team == H and rs.taker == m.ctrl and (rs.type == "penalty" or rs.type == "corner" or (rs.type == "freekick" and (rs.get("direct") or m.cfg.get("lockId") != null))):
		var cr: bool = rs.type == "corner"
		var hd: float = m.dir[H]
		var D: float = 9.0 if cr else (7.5 if rs.type == "penalty" else 6.2)
		var a: float = atan2(hd * (L2 - 9.0) - rs.x, -rs.z * 0.85) if cr else (atan2(hd, 0.0) if rs.type == "penalty" else float(rs.aim))
		var T: float = 22.0 if cr else 14.0
		_view(Vector3(rs.x - sin(a) * D, 6.5 if cr else 2.3, rs.z - cos(a) * D), Vector3(rs.x + sin(a) * T, 0.0 if cr else 1.1, rs.z + cos(a) * T), 42.0, 6.0, 7.0, dt, a)
		return
	if H >= 0 and m.shoot and mode != "tele":
		var d: float = m.dir[m.shoot.turn]
		_view(Vector3(d * (L2 - 19.0), 3.0, 0), Vector3(d * L2, 1.0, 0), 40.0, 3.2, 4.2, dt, atan2(d, 0.0))
		return
	if mode == "pro" and H >= 0 and m.ctrl:
		var g: Vector3 = hum[int(m.ctrl.i)].position
		var bd: float = Vector2(f.x - g.x, f.z - g.z).length()
		var at: float = atan2(m.dir[H] * L2 - g.x, -g.z * 0.6)
		var has: bool = m.owner == m.ctrl or m.held == m.ctrl
		var want: float = at
		if not has and bd > 1.5:
			want = at + clampf(wrapf(atan2(f.x - g.x, f.z - g.z) - at, -PI, PI), -2.6, 2.6) * smoothstep(1.5, 7.0, bd)
		_pro += wrapf(want - _pro, -PI, PI) * (1.0 - exp(-(1.5 if has else 2.2) * dt))
		var a: float = _pro
		_view(Vector3(g.x - sin(a) * 7.6, 3.5, g.z - cos(a) * 7.6), Vector3(g.x + sin(a) * 6.0, 0.7, g.z + cos(a) * 6.0), 46.0, 9.0, 10.0, dt, a)
		return
	if mode == "end" and H >= 0:
		var d: float = m.dir[H]
		_view(Vector3(clampf(f.x - d * 24.0 * k, -L2 - 14.0, L2 + 14.0), 15.0 * k + 2.0, f.z * 0.55), Vector3(f.x + d * 10.0 * k, 0, f.z * 0.7), 36.0 * wide, 3.4, 4.0, dt, atan2(d, 0.0))
		return
	var lead: float = clampf(m.ball.vx * 0.45, -7.0, 7.0) if m.phase == "play" else 0.0
	var X: float = clampf(f.x + lead + (m.dir[m.owner.team] * 2.5 if m.owner else 0.0), -L2 + 13.0 * k, L2 - 13.0 * k)
	var tz: float = clampf(f.z * 0.62, -W2 * 0.6, W2 * 0.5) + 1.0
	var pos := Vector3(X * 0.9, (15.0 * k + 3.0) * (1.45 if mode == "high" else 1.0), W2 + 14.0 * (k + 0.3)) if city else Vector3(X * 0.94, arena.cam_h * (1.45 if mode == "high" else 1.0), W2 + arena.cam_d)
	var fov: float = rad_to_deg(atan((13.2 * k + 1.2 if city else 12.0) / Vector2(pos.z - tz, pos.y).length()) * 2.0) * (wide * 0.92 if wide > 1.0 else 1.0)
	fov *= 1.0 + 0.1 * smoothstep(12.0, 30.0, Vector2(m.ball.vx, m.ball.vz).length())
	_view(pos, Vector3(X, 0, tz), fov, 2.9, 3.6, dt, PI)

func _blur(at: Vector3, soft: float) -> void:
	if q < 2:
		return
	_attr.dof_blur_far_enabled = true
	_attr.dof_blur_far_distance = cam.position.distance_to(at) + soft * 0.4
	_attr.dof_blur_far_transition = soft * 2.0
	_attr.dof_blur_amount = 0.06

func _view(p: Vector3, t: Vector3, fov: float, sm: float, st: float, dt: float, yaw_: float) -> void:
	if _snap:
		_cp = p
		_ct = t
		_cf = fov
		_snap = false
	else:
		_cp = _cp.lerp(p, 1.0 - exp(-sm * dt))
		_ct = _ct.lerp(t, 1.0 - exp(-st * dt))
		_cf = _damp(_cf, fov, 2.4, dt)
	_shake = maxf(0.0, _shake - dt * 1.6)
	var s: float = _shake * 0.08
	var w: float = time * 38.0
	cam.look_at_from_position(_cp + Vector3(sin(w) * s, sin(w * 1.3) * s, 0), _ct)
	cam.fov = clampf(_cf, 5.0, 120.0)
	cam.near = clampf(_cp.distance_to(_ct) * 0.02, 0.1, 1.0)
	if city:
		city.open_side(true, cam.position.z > city.cfg.W / 2.0 + 1.5 and cam.basis.z.z > 0.3)
	if arena:
		arena.room(27.0 if _cp.y > 9.0 and intro <= 0.0 else 3.0)
	yaw = yaw_
