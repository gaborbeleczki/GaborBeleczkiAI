# made by godot/tools/ts2gd.mjs from src/sim/match.ts -- change it there, then run the tool again
class_name SimMatch
extends RefCounted

var cfg
var rng: JSRng
var ball: SimBall = SimBall.new()
var ps: Array = []
var teams: Array = [[], []]
var slots: Array
var dir: Array = [1, -1]
var bounds
var phase: String = "dead"
var time: float = 0
var clock: float = 0
var half: float = 1
var added: float = 1
var score: Array = [0, 0]
var events: Array = []
var owner: SimP
var held: SimP
var heldT: float = 0
var recv: SimP
var last
var lastTouch: SimP
var restart
var stopT: float = 0
var pending
var hold: bool = false
var pred: PackedFloat32Array = JS.f32(int(NP * 3))
var predT: float = 0
var best: Array = [null, null]
var second: Array = [null, null]
var presser: Array = [null, null]
var offLine: Array = [0, 0]
var stat: Array = [tstat(), tstat()]
var keptStat: Array = []
var keptS: Array = []
var ctrl: SimP
var input_ = SimP.emptyInput()
var hs: SimHuman = SimHuman.new()
var scorers: Array = []
var subsUsed: Array = [0, 0]
var outList: Array = []
var intensity: float = 0
var kickoffTeam: int = 0
var pens: Array = [[], []]
var shoot
var scorer: SimP
var skill: Array
var tick: float = 0
var open: float = 1
var slow: Array = [1, 1]
var celebT: float = 0
var ending: bool = false
var subQ: Array = []
var L2: float:
	get:
		return float(cfg.pitch.L) / 2
var W2: float:
	get:
		return float(cfg.pitch.W) / 2
## open world: called when the ball strikes something
var solidHit
var targets: Array = []
var barrier
var probe: SimBall = SimBall.new()
var prevX: float = 0
var lagX: float = 0
var lagZ: float = 0
var winner: int:
	get:
		if score[0] != score[1]:
			return (0 if score[0] > score[1] else 1)
		var a: float = (pens[0].filter(JS.truthy)).size()
		var b: float = (pens[1].filter(JS.truthy)).size()
		return (-1 if a == b else (0 if a > b else 1))

func _init(cfg_) -> void:
	cfg = cfg_
	rng = JSRng.new(cfg_["seed"])
	if not cfg_.pitch.walls:
		open = clampf(pow(float(240) / cfg_.halfSec, 0.7), 0.42, 1.25)
	var pc = cfg_.pitch
	var _t2 = SimBall.SURFACES.get(cfg_.surface)
	ball.surface = (_t2 if _t2 != null else SimBall.SURFACES.grass)
	ball.put_wind(cfg_.wind)
	var goals: Array = ([-1, 1]).map((func(s: float): return { "x": float(s * pc.L) / 2, "halfW": pc.goalHalfW, "h": pc.goalH, "depth": pc.goalDepth }))
	bounds = ({ "goals": goals, "walls": { "x": float(pc.L) / 2, "z": float(pc.W) / 2, "h": 3.2 } } if pc.walls else { "goals": goals, "boards": { "x": (float(pc.L) / 2) + 5.2, "z": (float(pc.W) / 2) + 4.4, "h": 0.95 } })
	slots = [SimFormation.FORMATIONS[cfg_.teams[0].tac.formation], SimFormation.FORMATIONS[cfg_.teams[1].tac.formation]]
	var i = [0]
	for t: int in [0, 1]:
		var _t3 = cfg_.teams[t].xi
		for s2 in range(_t3.size()):
			var d = _t3[s2]
			var _t4 = i[0]
			i[0] += 1
			var p: SimP = SimP.new(_t4, t, tuned(d, t, s2), s2)
			if not cfg_.keepers:
				p.gk = false
			ps.append(p)
			teams[t].append(p)
	var hum: int = cfg_.human
	var _t5 = JS.at(([0.76, 0.9, 1, 1.06]), int(cfg_.difficulty))
	var D: float = (_t5 if _t5 != null else 1)
	var avg = func(t2: int):
		var x: Array = cfg_.teams[t2].xi
		return (x.reduce((func(q: float, p2): return q + p2.ovr), 0)) / (maxf(1, x.size()))
	var gap: float = clampf((avg.call(0) - avg.call(1)) * 0.0045, -0.09, 0.09)
	skill = [((D if hum == 1 else 1)) + gap, ((D if hum == 0 else 1)) - gap]
	if hum >= 0:
		var _t6 = JS.at(SLOW, int(cfg_.difficulty))
		var q2: float = (_t6 if _t6 != null else 1)
		slow = ([1.1, q2] if hum == 0 else [q2, 1.1])
	kickoffTeam = rng.int_(2)
	if hum >= 0:
		ctrl = teams[hum][int((teams[0].size()) - 1)]
	if cfg_.get("lockId") != null:
		var _t7 = JS.find(ps, (func(p3: SimP): return p3.def.id == cfg_.get("lockId")))
		ctrl = (_t7 if _t7 != null else ctrl)
	pending = { "type": "kickoff", "team": kickoffTeam, "x": 0, "z": 0 }
	stopT = 0.01
	if cfg_.get("solids") != null:
		bounds.solids = cfg_.get("solids")
	if cfg_.get("free"):
		bounds = { "goals": goals, "solids": cfg_.get("solids") }
		phase = "play"
		pending = null
	if cfg_.get("pensOnly"):
		pending = null
		startShootout()

## out-of-position players lose part of their game
func tuned(d, t: int, slot: float):
	var s = slots[t][int(slot)]
	var f: float = SimFormation.familiarity(d.pos, s.pos)
	var _t8 = cfg.teams[t].get("boost")
	var b: float = (_t8 if _t8 != null else 0)
	var _t9 = d.get("morale")
	var m: float = (1 + b) + ((((_t9 if _t9 != null else 0.5)) - 0.5) * 0.05)
	if f == 1 and absf(m - 1) < 0.0001:
		return d
	var a = JS.join(d.a)
	for k in a.keys():
		a[k] = clampf((a[k] * m) * ((1 if (["pac", "acc", "str", "sta"]).has(k) else 0.35 + (0.65 * f))), 5, 99)
	return JS.join(JS.join(d), { "a": a })

func ev(t: String, team: int, o = {}) -> void:
	events.append(JS.join({}, {"t": t, "team": team, "min": floorf(clock) + 1, "x": ball.px, "z": ball.pz}, o))

## progress towards the opponent goal, -L/2 .. L/2
func adv(team: float, x: float) -> float:
	return x * (dir[int(team)])

func gk(team: float) -> SimP:
	var _t10 = JS.find((teams[int(team)]), (func(p: SimP): return p.gk and (not p.off)))
	return (_t10 if _t10 != null else null)

func inBox(x: float, z: float, defTeam: float) -> bool:
	var k: float = cfg.pitch.box
	return (-adv(defTeam, x)) > (L2 - (16.5 * k)) and absf(z) < (20.16 * k)

func step(dt: float = float(1) / 60) -> void:
	if phase == "full":
		return
	time += dt
	tick += 1
	var ball_: SimBall = ball
	var live: bool = (phase == "play" or phase == "restart") or phase == "dead"
	if live and (not (shoot != null)):
		clock += (dt * 45) / cfg.halfSec
	if phase == "play":
		var _t11 = (owner.team if owner != null else null)
		var _t12 = (_t11 if _t11 != null else (held.team if held != null else null))
		var t = (_t12 if _t12 != null else (last.team if last != null else null))
		if t != null:
			stat[t].poss += dt
	if shoot != null:
		shootoutStep(dt)
	elif phase == "dead":
		stopT -= dt
		if stopT <= 0:
			setup()
	elif phase == "goal" or phase == "break":
		celebT += dt
		if not hold:
			stopT -= dt
		if stopT <= 0:
			if ending:
				finish()
			elif phase == "break":
				nextHalf()
			else:
				pending = { "type": "kickoff", "team": kickoffTeam, "x": 0, "z": 0 }
				setup()
	elif phase == "restart":
		restartStep(dt)
	var q: float = (1 - (exp((-dt) / SimAi.tune.lag)) if SimAi.tune.lag > 0 else 1)
	lagX = lerpf(lagX, ball_.px, q)
	lagZ = lerpf(lagZ, ball_.pz, q)
	predT -= 1
	if predT <= 0:
		predict()
	if fmod(tick, 6) == 0:
		assess()
	if cfg.human >= 0:
		SimHuman.humanControl(self, dt)
	for p: SimP in ps:
		if p.off:
			continue
		p.cool -= dt
		p.stun -= dt
		p.nextTouch -= dt
		p.hold = (p.hold + dt if owner == p or held == p else 0)
		if p.run != null:
			p.run.t -= dt
			if p.run.t <= 0:
				p.run = null
		if (p != ctrl or p.gk) or phase == "goal":
			p.think -= dt
			if p.think <= 0:
				p.think = 0.09 + (rng.next() * 0.05)
				SimAi.think(self, p)
		if p.gk:
			SimKeeper.keeperAct(self, p, dt)
		locomote(p, dt)
	separate()
	for p2: SimP in ps:
		if (not p2.off) and absf(p2.x) > (L2 - 0.6):
			nets(p2)
	actions(dt)
	if held:
		carry(held)
	elif phase != "restart" or restart.kicked:
		var sp: float = ball_.speed
		ball_.step(dt, (4 if sp > 12 else 2), bounds)
		var h = ball_.hit
		if h.kind:
			if h.kind == "bounce" and h.speed > 1.2:
				ev("bounce", 0, { "v": h.speed })
			elif h.kind == "post":
				var _t13 = (last.team if last != null else null)
				ev("post", (_t13 if _t13 != null else 0), { "v": h.speed, "p": (last.p if last != null else null), "own": h.bar })
			elif h.kind == "wall":
				ev("wall", 0, { "v": h.speed })
				if h.solid != null:
					if solidHit != null:
						solidHit.call(h.solid, h.speed)
			elif h.kind == "net":
				ev("net", 0, { "v": h.speed })
			if h.kind != "bounce":
				predT = 0
	if phase == "play" or (shoot != null and shoot.state == "fly"):
		contacts(dt)
		bodies(dt)
		if not (cfg.get("free")):
			rules()
	var near: float = maxf(adv(0, ball_.px), adv(1, ball_.px))
	intensity = lerpf(intensity, (1 if phase == "goal" else (clampf((near - 15) / 32, 0, 1)) * ((1 if owner or (last.kind if last != null else null) == "shot" else 0.7))), 0.01)
	if (not (shoot != null)) and (not (cfg.get("free"))):
		time45()
	if events.size() > 400:
		JS.splice(events, 0, 200)

func time45() -> void:
	var end: float = (half * 45 if half <= 2 else 90 + ((half - 2) * 15))
	if clock < (end + added) or phase != "play":
		return
	var near: bool = adv(0, ball.px) > (L2 - 28) or adv(1, ball.px) > (L2 - 28)
	if near and clock < ((end + added) + 2.5):
		return
	ev("whistle", 0, { "v": 2 })
	held = null
	owner = null
	var draw: bool = score[0] == score[1]
	if half == 1 or half == 3:
		ev("half", 0)
		phase = "break"
		stopT = 2.5
		celebT = 0
	elif (draw and half == 2) and cfg.get("extraTime"):
		ev("extra", 0)
		phase = "break"
		stopT = 2.5
	elif draw and cfg.get("penalties"):
		startShootout()
	else:
		finish()

func finish() -> void:
	phase = "full"
	ev("full", (0 if score[0] >= score[1] else 1))

func nextHalf() -> void:
	half += 1
	clock = (45 if half == 2 else 90 + ((half - 3) * 15))
	added = 1 + rng.int_(3)
	dir = [dir[1], dir[0]]
	kickoffTeam = (kickoffTeam if fmod(half, 2) else 1 - kickoffTeam)
	for p: SimP in ps:
		p.st = minf(1, p.st + 0.12)
	pending = { "type": "kickoff", "team": kickoffTeam, "x": 0, "z": 0 }
	setup()

func predict() -> void:
	predT = 6
	var b: SimBall = probe
	var a: PackedFloat32Array = pred
	b.copyFrom(ball)
	for i in range(0, ceili(NP)):
		a[int(i * 3)] = b.px
		a[int((i * 3) + 1)] = b.py
		a[int((i * 3) + 2)] = b.pz
		if not held:
			b.step(PDT, 3, (bounds if i < 24 else null))

## seconds to run to a point given the present velocity
func eta(p: SimP, x: float, z: float) -> float:
	var dx: float = x - p.x
	var dz: float = z - p.z
	var d: float = sqrt((dx * dx) + (dz * dz))
	if d < 0.35:
		return 0
	var va: float = ((p.vx * dx) + (p.vz * dz)) / d
	var v0: float = clampf(va, -2, p.vmax)
	var n: float = maxf(0, d - 0.45)
	return ((((n / p.vmax) + ((0.42 * (1 - (v0 / p.vmax))) * minf(1, n / 2.2))) + (maxf(0, -va) * 0.05)) + ((maxf(0, p.act.dur - p.act.t) * 0.8 if p.act != null and p.act.k != "pass" else 0))) + maxf(0, p.stun)

func assess() -> void:
	var a: PackedFloat32Array = pred
	var slow_: bool = (not held) and (not owner)
	for t: int in [0, 1]:
		var b: SimP = null
		var s: SimP = null
		for p: SimP in teams[t]:
			if p.off:
				p.it = 99
				continue
			p.it = 99
			var own: bool = (-adv(t, ball.px)) > (L2 - 24)
			var nearG: bool = adv(t, ball.px) > (L2 - 18)
			var hMax: float = (2.5 if p.gk and inBox(p.x, p.z, t) else (1.25 if (p.press > 2.6 and (not own)) and (not nearG) else 2.05 + (p.a("hea") * 0.25)))
			for i in range(0, ceili(NP)):
				var y: float = a[int((i * 3) + 1)]
				if y > hMax:
					continue
				var x: float = a[int(i * 3)]
				var z: float = a[int((i * 3) + 2)]
				if (not (cfg.get("free"))) and (absf(x) > (L2 + 0.4) or absf(z) > (W2 + 0.4)):
					break
				var T: float = i * PDT
				var e: float = eta(p, x, z) + ((0.18 if y > 1.1 else 0))
				if e <= (T + 0.04) or i == (NP - 1):
					p.it = maxf(T, e)
					p.ix = x
					p.iz = z
					p.iy = y
					break
			if p.it > 90:
				p.ix = a[int((NP - 1) * 3)]
				p.iz = a[int(((NP - 1) * 3) + 2)]
				p.it = 5 + eta(p, p.ix, p.iz)
			if p.gk and (not (inBox(p.ix, p.iz, t))):
				p.it += 0.8
			if ((((last.off.has(p) if last != null else null) and last.team == t) and phase == "play") and (not owner)) and recv != p:
				p.it += 4
			if (not b) or p.it < b.it:
				s = b
				b = p
			elif (not s) or p.it < s.it:
				s = p
		best[t] = b
		second[t] = s
		var xs: Array = JS.sort(((teams[t].filter((func(p2: SimP): return not p2.off))).map((func(p3: SimP): return -adv(t, p3.x)))), (func(q: float, r: float): return r - q))
		var _t14 = JS.at(xs, 1)
		offLine[t] = maxf((_t14 if _t14 != null else 0), 0)
	for p4: SimP in ps:
		var m: float = 99
		for o: SimP in teams[int(1 - p4.team)]:
			if not o.off:
				m = minf(m, JS.dist2(p4.x, p4.z, o.x, o.z))
		p4.press = m
	if phase == "play":
		var _t15 = (owner.team if owner != null else null)
		var _t16 = (_t15 if _t15 != null else (held.team if held != null else null))
		var h = (_t16 if _t16 != null else (last.team if last != null else null))
		if h != 0:
			SimAi.assign(self, 0)
		if h != 1:
			SimAi.assign(self, 1)

func locomote(p: SimP, dt: float) -> void:
	var ux: float
	var uz: float
	var a = p.act
	var sp: float = p.speed
	var has: bool = owner == p
	var cap: float = p.vmax * ((0.86 + (0.09 * p.a("dri")) if has else 1))
	if held == p:
		cap = 3
	p.st = maxf(0.05, p.st)
	if p.stun > 0:
		ux = p.vx * 0.4
		uz = p.vz * 0.4
	elif (a != null and a.k != "chest") and a.k != "thigh":
		if a.k == "dive":
			ux = (a.dx * a.v) * JS.smooth(0.95, 0.35, a.t)
			uz = (a.dz * a.v) * JS.smooth(0.95, 0.35, a.t)
			p.vx = ux
			p.vz = uz
		elif a.k == "slide":
			var v: float = a.v * JS.smooth(0.85, 0.2, a.t)
			var _t17 = a.dx * v
			p.vx = _t17
			ux = _t17
			var _t18 = a.dz * v
			p.vz = _t18
			uz = _t18
		elif a.k == "fall" or a.k == "getup":
			var f: float = (maxf(0, 1 - ((3.6 * dt) / maxf(sp, 0.1))) if a.get("clip") == "tumble" else 0.9)
			ux = p.vx * f
			uz = p.vz * f
		elif a.k == "celebrate":
			var v2: float = a.v * ((1 - JS.smooth(1.5, 2.6, a.t) if a.get("clip") == "kneeslide" else 1))
			ux = a.dx * v2
			uz = a.dz * v2
		elif a.k == "header":
			ux = p.vx
			uz = p.vz
		elif a.k == "poke" and a.v > 0:
			var f2: float = (0.3 if a.t < a.hit else 0.1)
			var v3: float = (a.v if a.t < a.hit else 0)
			var _t19 = lerpf(p.vx, a.dx * v3, f2)
			p.vx = _t19
			ux = _t19
			var _t20 = lerpf(p.vz, a.dz * v3, f2)
			p.vz = _t20
			uz = _t20
		elif a.t < a.hit:
			var v4: float = minf(sp, 4.6)
			ux = ((p.vx / sp) * v4 if sp > 0.2 else 0)
			uz = ((p.vz / sp) * v4 if sp > 0.2 else 0)
			if (not has) and phase == "play":
				var T: float = maxf(0.05, a.hit - a.t)
				ux = clampf((((ball.px + (ball.vx * T)) - (a.dx * 0.42)) - p.x) / T, -5, 5)
				uz = clampf((((ball.pz + (ball.vz * T)) - (a.dz * 0.42)) - p.z) / T, -5, 5)
		else:
			ux = p.vx * 0.85
			uz = p.vz * 0.85
	else:
		var _t21 = (round_(p) if absf(p.x) > L2 else [p.tx, p.tz])
		var tx: float = _t21[0]
		var tz: float = _t21[1]
		var dx: float = tx - p.x
		var dz: float = tz - p.z
		var d: float = sqrt((dx * dx) + (dz * dz))
		var v5: float = p.tv * cap
		if not p.manual:
			v5 = minf(v5, (sqrt((2 * 5.5) * maxf(0, d - 0.12))) + (d * 0.4))
		var bd: float = JS.dist2(p.x, p.z, ball.px, ball.pz)
		if d < ((clampf(0.4 + (bd * 0.045), 0.6, 2) if ((sp < 0.35 and (not p.manual)) and (not p.gk)) and bd > 6 else 0.18)):
			v5 = 0
		ux = ((dx / d) * v5 if d > 0.01 else 0)
		uz = ((dz / d) * v5 if d > 0.01 else 0)
	p.ux = ux
	p.uz = uz
	p.rem = (99 if a != null or p.manual else JS.dist2(p.tx, p.tz, p.x, p.z))
	var acc: float = p.a("acc")
	var grip: float = (0.92 if cfg.surface == "wet" else (0.85 if cfg.surface == "snow" else 1))
	var ex: float = ux - p.vx
	var ez: float = uz - p.vz
	var ox: float = p.vx
	var oz: float = p.vz
	if (not (a != null)) or (a.k != "dive" and a.k != "slide"):
		var lat: float = ((8.5 + (4.5 * acc)) * grip) * ((0.95 if has else 1))
		var br: float = 12.5 * grip
		if sp > 0.4:
			var nx: float = p.vx / sp
			var nz: float = p.vz / sp
			var al: float = (ex * nx) + (ez * nz)
			var sx: float = ex - (nx * al)
			var sz: float = ez - (nz * al)
			var s: float = sqrt((sx * sx) + (sz * sz))
			var af: float = (((6 + (5 * acc)) * (maxf(0, 1 - (sp / (p.vmax * 1.05))))) + 0.5) * grip
			al = clampf(al, (-br) * dt, af * dt)
			var ms: float = lat * dt
			if s > ms:
				sx *= ms / s
				sz *= ms / s
			p.vx += (nx * al) + sx
			p.vz += (nz * al) + sz
		else:
			var e: float = sqrt((ex * ex) + (ez * ez))
			var m: float = ((6 + (5 * acc)) * dt) * grip
			if e > m:
				ex *= m / e
				ez *= m / e
			p.vx += ex
			p.vz += ez
	p.ax = (p.vx - ox) / dt
	p.az = (p.vz - oz) / dt
	p.x += p.vx * dt
	p.z += p.vz * dt
	var s2: float = p.speed
	p.s.dist += s2 * dt
	var drain: float = ((dt * 45) / cfg.halfSec) / 90
	p.st -= ((drain * SimAi.tune.fat) * (0.16 + (0.5 * (pow(clampf((s2 - 4) / 4, 0, 1), 1.5))))) * (1.45 - p.a("sta"))
	if fmod(tick, 120) == p.i:
		p.tune()
	var want_: float
	if a != null and a.k == "dive":
		want_ = (p.face if p.face != null else p.h)
	elif JS.truthy((a != null and a.t < (a.hit + 0.12)) and (a.dx or a.dz)):
		want_ = atan2(a.dx, a.dz)
	elif s2 > ((0.5 if p.face == null else 4.4)):
		want_ = atan2(p.vx, p.vz)
	else:
		want_ = (p.face if p.face != null else p.h)
	p.want = want_
	var dh: float = JS.angDiff(p.h, want_)
	var rate: float = ((15 if a != null else (9 if s2 > 5 else 11))) * dt
	p.h += clampf(dh, -rate, rate)
	if p.h > PI:
		p.h -= 2 * PI
	elif p.h < (-PI):
		p.h += 2 * PI
	if cfg.get("solids") != null:
		cfg.get("solids").push.call(p, 0.34)
	if cfg.get("free"):
		return
	var m2: float = (-0.35 if cfg.pitch.walls else 3.6)
	p.x = clampf(p.x, (-L2) - m2, L2 + m2)
	p.z = clampf(p.z, (-W2) - m2, W2 + m2)

## goal frame and netting stop people: posts are solid, the net holds from inside and from outside
func nets(p: SimP) -> void:
	var g = cfg.pitch
	var _t22 = signf(p.x)
	var s: float = (_t22 if _t22 else 1)
	var w: float = g.goalHalfW
	var dx: float = (p.x * s) - L2
	var az: float = absf(p.z)
	if (dx < (-0.6) or dx > (g.goalDepth + 0.6)) or az > (w + 0.7):
		p.net = false
		return
	var _t23 = signf(p.z)
	var sz: float = (_t23 if _t23 else 1)
	var stop_ = func(nx: float, nz: float):
		var v: float = (p.vx * nx) + (p.vz * nz)
		if v < 0:
			p.vx -= v * nx
			p.vz -= v * nz
	if dx <= 0.12:
		p.net = az < w
	var ex: float = dx - 0.06
	var ez: float = (az - w) - 0.06
	var e: float = JS.hyp(ex, ez)
	if e < 0.3:
		var nx2: float = (ex / e if e > 0.0001 else -1)
		var nz2: float = (ez / e if e > 0.0001 else 0)
		dx += nx2 * (0.3 - e)
		az += nz2 * (0.3 - e)
		stop_.call(nx2 * s, nz2 * sz)
	elif dx > 0.12:
		if p.net:
			var back: float = (g.goalDepth * 0.5) + 0.12
			var side: float = w - 0.26
			if dx > back:
				dx = back
				stop_.call(-s, 0)
			if az > side:
				az = side
				stop_.call(0, -sz)
		else:
			var b: float = (g.goalDepth + 0.3) - dx
			var c: float = (w + 0.32) - az
			if b > 0 and c > 0:
				if b < c:
					dx += b
					stop_.call(s, 0)
				else:
					az += c
					stop_.call(0, sz)
	p.x = s * (L2 + dx)
	p.z = sz * az

## the way round the goal when it stands between a man and where he wants to be
func round_(p: SimP) -> Array:
	var g = cfg.pitch
	var _t24 = signf(p.x)
	var s: float = (_t24 if _t24 else 1)
	var w: float = g.goalHalfW
	var dx: float = (p.x * s) - L2
	var tx: float = (p.tx * s) - L2
	if (dx < 0.05 or absf(p.z) > (w + 0.6)) or p.manual:
		return [p.tx, p.tz]
	if p.net:
		if tx < dx or absf(p.tz) > w:
			return ([p.tx, p.tz] if (tx < (-0.4) and absf(p.z) < (w - 0.5)) and (absf(p.z + (((p.tz - p.z) * dx) / (dx - tx)))) < (w - 0.4) else [s * (L2 - 0.6), clampf(p.z, (-w) + 0.6, w - 0.6)])
		return [p.tx, p.tz]
	if dx > g.goalDepth and tx < g.goalDepth:
		var _t25 = (signf(p.tz - (p.z * 0.5)))
		return [p.x, ((_t25 if _t25 else 1)) * (w + 0.9)]
	return [p.tx, p.tz]

## does the ball run into this very body within the next `far` metres? [distance, normal x, y, z] of the first contact
func limbHit(p: SimP, far: float):
	var L = p.limbs
	var b: SimBall = ball
	if not (L != null):
		return null
	var rx: float = b.vx - p.vx
	var ry: float = b.vy
	var rz: float = b.vz - p.vz
	var rl: float = sqrt(((rx * rx) + (ry * ry)) + (rz * rz))
	if rl < 1:
		return null
	var ux: float = rx / rl
	var uy: float = ry / rl
	var uz: float = rz / rl
	var s: float = 0
	while s <= far:
		var x: float = b.px + (ux * s)
		var y: float = b.py + (uy * s)
		var z: float = b.pz + (uz * s)
		var best_: float = 0
		var nx: float = 0
		var ny: float = 0
		var nz: float = 0
		for i in range(0, L.size(), 7):
			var ax: float = L[i]
			var ay: float = L[int(i + 1)]
			var az: float = L[int(i + 2)]
			var ex: float = (L[int(i + 3)]) - ax
			var ey: float = (L[int(i + 4)]) - ay
			var ez: float = (L[int(i + 5)]) - az
			var t: float = clampf(((((x - ax) * ex) + ((y - ay) * ey)) + ((z - az) * ez)) / ((((ex * ex) + (ey * ey)) + (ez * ez)) + 0.000001), 0, 1)
			var dx: float = (x - ax) - (ex * t)
			var dy: float = (y - ay) - (ey * t)
			var dz: float = (z - az) - (ez * t)
			var d: float = sqrt(((dx * dx) + (dy * dy)) + (dz * dz))
			var pen: float = ((L[int(i + 6)]) + 0.11) - d
			if (pen > best_ and d > 0.0001) and (((dx * ux) + (dy * uy)) + (dz * uz)) < 0:
				best_ = pen
				nx = dx / d
				ny = dy / d
				nz = dz / d
		if best_ > 0:
			return [s, nx, ny, nz]
		s += 0.07
	return null

## the ball bounces off a shin, a back, a head: angle and pace follow from where it hits
func deflect(p: SimP, hit: Array, rs: float) -> void:
	var b: SimBall = ball
	var rx: float = b.vx - p.vx
	var ry: float = b.vy
	var rz: float = b.vz - p.vz
	var _t26 = (sqrt(((rx * rx) + (ry * ry)) + (rz * rz)))
	var rl: float = (_t26 if _t26 else 1)
	var s: float = hit[0]
	var nx: float = hit[1]
	var ny: float = hit[2]
	var nz: float = hit[3]
	var vn: float = ((rx * nx) + (ry * ny)) + (rz * nz)
	var e: float = (1.5 if b.py > 1.45 else 1.34)
	b.px += (rx / rl) * s
	b.py = maxf(0.11, b.py + ((ry / rl) * s))
	b.pz += (rz / rl) * s
	b.vx = p.vx + ((rx - ((nx * vn) * e)) * 0.72)
	b.vy = (ry - ((ny * vn) * e)) * 0.72
	b.vz = p.vz + ((rz - ((nz * vn) * e)) * 0.72)
	if b.py < 0.2 and b.vy < 0:
		b.vy *= -0.4
	p.jx += rx * 0.05
	p.jz += rz * 0.05
	p.cool = maxf(p.cool, 0.22)
	var foe: bool = last != null and last.team != p.team
	if (foe and last != null) and last.kind == "shot":
		ev("block", p.team, { "p": p, "v": rs })
	if last != null and foe:
		last.counted = true
		last.off.clear()
	lastTouch = p
	owner = null
	predT = 0
	ev("kick", p.team, { "v": rs * 0.5 })

## fast balls also hit those who are not looking: on the ground, turning away, or in the wrong place
func bodies(dt: float) -> void:
	var b: SimBall = ball
	if held or owner:
		return
	var sp: float = sqrt((b.vx * b.vx) + (b.vz * b.vz))
	if sp < 7:
		return
	for p: SimP in ps:
		if (((not (p.limbs != null)) or p.off) or p == lastTouch) or (last != null and last.p == p):
			continue
		if not ((p.cool > 0 or p.stun > 0) or p.act != null):
			continue
		if p.gk and inBox(p.x, p.z, p.team):
			continue
		if (p.act != null and p.act.get("spec") != null) and (not p.act.done):
			continue
		if JS.dist2(p.x, p.z, b.px, b.pz) > 2.2:
			continue
		var hit = limbHit(p, sp * dt)
		if hit != null:
			deflect(p, hit, sp)
			return

func separate() -> void:
	var ps_: Array = ps
	var n: float = ps_.size()
	for i in range(0, ceili(n)):
		var a: SimP = ps_[i]
		if a.off:
			continue
		for j in range(int(i + 1), ceili(n)):
			var b: SimP = ps_[j]
			if b.off:
				continue
			var dx: float = b.x - a.x
			var dz: float = b.z - a.z
			if absf(dx) > 0.8 or absf(dz) > 0.8:
				continue
			var d: float = sqrt((dx * dx) + (dz * dz))
			var r: float = (0.7 if a.team == b.team else 0.62)
			if d >= r or d < 0.0001:
				continue
			if (((a.act.k if a.act != null else null) == "fall" or (a.act.k if a.act != null else null) == "slide") or (b.act.k if b.act != null else null) == "fall") or (b.act.k if b.act != null else null) == "slide":
				continue
			var nx: float = dx / d
			var nz: float = dz / d
			var o: float = r - d
			var sa: float = a.a("str") + 0.5
			var sb: float = b.a("str") + 0.5
			var k: float = sb / (sa + sb)
			a.x -= (nx * o) * k
			a.z -= (nz * o) * k
			b.x += (nx * o) * (1 - k)
			b.z += (nz * o) * (1 - k)
			var rv: float = ((b.vx - a.vx) * nx) + ((b.vz - a.vz) * nz)
			if rv < 0:
				a.jx += (nx * rv) * k
				a.jz += (nz * rv) * k
				b.jx -= (nx * rv) * (1 - k)
				b.jz -= (nz * rv) * (1 - k)
				a.vx += ((nx * rv) * k) * 0.8
				a.vz += ((nz * rv) * k) * 0.8
				b.vx -= ((nx * rv) * (1 - k)) * 0.8
				b.vz -= ((nz * rv) * (1 - k)) * 0.8

## velocity the player wants to have, used to steer the dribble
func want(p: SimP) -> Array:
	if p.stick != null and owner != p:
		var v: float = (p.stick.v * p.vmax) * 0.92
		return [p.stick.x * v, p.stick.z * v]
	var dx: float = p.tx - p.x
	var dz: float = p.tz - p.z
	var d: float = sqrt((dx * dx) + (dz * dz))
	if d < 0.2:
		return [0, 0]
	var v2: float = (p.tv * p.vmax) * 0.92
	return [(dx / d) * v2, (dz / d) * v2]

func roll() -> void:
	var b: SimBall = ball
	b.wx = float(b.vz) / SimBall.R
	b.wz = float(-b.vx) / SimBall.R
	b.wy *= 0.3

func dribble(p: SimP) -> void:
	var b: SimBall = ball
	var a = p.act
	var fx: float = sin(p.h)
	var fz: float = cos(p.h)
	var dx: float = b.px - p.x
	var dz: float = b.pz - p.z
	var d: float = sqrt((dx * dx) + (dz * dz))
	if d > 3.4 or ((d > 1.9 and best[int(1 - p.team)]) and ((best[int(1 - p.team)]).it) < (p.it - 0.05)):
		owner = null
		return
	if (a != null and a.t < a.hit) and a.get("spec") != null:
		var T: float = maxf(0.04, a.hit - a.t)
		var tx: float = (p.x + (p.vx * T)) + (a.dx * 0.44)
		var tz: float = (p.z + (p.vz * T)) + (a.dz * 0.44)
		if d < 1.5 and b.py < 0.6:
			var vx: float = (tx - b.px) / T
			var vz: float = (tz - b.pz) / T
			var v: float = sqrt((vx * vx) + (vz * vz))
			var k: float = minf(1, float(8) / ((v if v else 1)))
			b.vx = lerpf(b.vx, vx * k, 0.5)
			b.vz = lerpf(b.vz, vz * k, 0.5)
			roll()
		return
	if (((a != null and (not (((a.k == "chest" or a.k == "thigh") or a.k == "poke") and a.t > (a.hit + 0.08)))) or p.stun > 0) or b.py > 0.55) or d > 1.18:
		return
	var _t27 = want(p)
	var ux: float = _t27[0]
	var uz: float = _t27[1]
	var us: float = sqrt((ux * ux) + (uz * uz))
	var bs: float = JS.hyp(b.vx, b.vz)
	var turn: float = (absf(JS.angDiff(atan2(b.vx, b.vz), atan2(ux, uz))) if us > 1 and bs > 1 else 0)
	var ahead: float = ((dx * p.vx) + (dz * p.vz)) / ((p.speed if p.speed else 1))
	if ((p.nextTouch > 0 and (not (turn > 0.4 and p.nextTouch < 0.24))) and (not ((us < 0.5 and bs > 1) and p.nextTouch < 0.2))) and (not ((us > 2 and ahead < 0.1) and p.nextTouch < 0.12)):
		return
	var dri: float = p.a("dri") * skill[p.team]
	var fast: int = (1 if p.sprint else 0)
	var close: bool = p.tv < 0.62
	var T2: float = (0.3 if us < 0.5 else (0.26 if close else (0.42 if fast else 0.33)))
	var lead: float = (0.42 if us < 0.5 else (0.42 if close else (0.8 - (0.2 * dri) if fast else 0.52)))
	var block: float = 0
	if us > 0.5:
		for o: SimP in teams[int(1 - p.team)]:
			if o.off:
				continue
			var qx: float = o.x - p.x
			var qz: float = o.z - p.z
			var al: float = ((qx * ux) + (qz * uz)) / us
			if (al > 0 and al < 2.1) and ((absf((qx * uz) - (qz * ux))) / us) < 0.7:
				block = maxf(block, 1 - (al / 2.1))
	var sp: float = p.speed
	var ac: float = p.a("acc")
	var hx: float = (p.vx / sp if sp > 0.4 else (ux / us if us > 0.5 else fx))
	var hz: float = (p.vz / sp if sp > 0.4 else (uz / us if us > 0.5 else fz))
	var qx2: float = ux - p.vx
	var qz2: float = uz - p.vz
	var al0: float = (qx2 * hx) + (qz2 * hz)
	var s0x: float = qx2 - (hx * al0)
	var s0z: float = qz2 - (hz * al0)
	var sl: float = JS.hyp(s0x, s0z)
	var al2: float = (clampf(al0, (-11) * T2, (((6 + (5 * ac)) * (maxf(0, 1 - (sp / (p.vmax * 1.05))))) + 0.5) * T2)) * (1 - (0.6 * block))
	var sk: float = minf(1, ((8 + (4 * ac)) * T2) / ((sl if sl else 1)))
	var ex: float = (p.vx + (hx * al2)) + (s0x * sk)
	var ez: float = (p.vz + (hz * al2)) + (s0z * sk)
	var es: float = JS.hyp(ex, ez)
	var wx: float = (fx if us < 0.5 else (ux / us) + ((ex / es if es > 0.5 else 0)))
	var wz: float = (fz if us < 0.5 else (uz / us) + ((ez / es if es > 0.5 else 0)))
	var _t28 = JS.hyp(wx, wz)
	var wl: float = (_t28 if _t28 else 1)
	var ld: float = (lead * (1 - (0.35 * block))) * (1 - (0.3 * clampf(turn / 2, 0, 1)))
	var pr: float = clampf(1 - ((p.press - 0.6) / 2), 0, 1)
	var e: float = (((1 - dri) * ((0.12 + (0.55 * pow(us / 9, 2))) + (0.35 * pr))) * ((1.2 if cfg.surface == "wet" else 1))) + 0.012
	var tx2: float = ((p.x + (((p.vx + ex) / 2) * T2)) + ((wx / wl) * ld)) + (((clampf(rng.gauss(), -2, 2)) * e) * SimAi.tune.de)
	var tz2: float = ((p.z + (((p.vz + ez) / 2) * T2)) + ((wz / wl) * ld)) + (((clampf(rng.gauss(), -2, 2)) * e) * SimAi.tune.de)
	var k2: float = (1 + (ball.surface.roll * 0.9)) / T2
	var bx: float = (tx2 - b.px) * k2
	var bz: float = (tz2 - b.pz) * k2
	var mx: float = (p.vx + ex) / 2
	var mz: float = (p.vz + ez) / 2
	var rl: float = JS.hyp(bx - mx, bz - mz)
	var cap: float = (((2.5 if fast else 2)) + ((1 - dri) * 1.2)) + ((0.5 if us < 0.5 else 0))
	if rl > cap:
		bx = mx + (((bx - mx) / rl) * cap)
		bz = mz + (((bz - mz) / rl) * cap)
	b.vx = bx
	b.vz = bz
	b.vy = 0
	roll()
	p.nextTouch = T2 * 0.86
	p.s.touches += 1
	lastTouch = p
	predT = 0
	ev("touch", p.team, { "v": JS.hyp(b.vx, b.vz) })

func carry(p: SimP) -> void:
	var b: SimBall = ball
	var a = p.act
	var f: float = 0.34
	if phase == "restart" and (restart.type if restart != null else null) == "throw":
		b.place(p.x + (sin(p.h) * 0.05), p.z + (cos(p.h) * 0.05), p.def.height + 0.3)
		return
	var x: float = p.x + (sin(p.h) * f)
	var z: float = p.z + (cos(p.h) * f)
	b.place(x, z, (maxf(SimBall.R, 1 - (a.t * 1.6)) if a != null and a.k == "dive" else 1.12))
	b.vx = p.vx
	b.vz = p.vz

## one against one: nobody to pass to, so the taker just starts
func soloStart(p: SimP) -> void:
	restart = null
	phase = "play"
	last = null
	take(p)
	assess()

func take(p: SimP, clean: bool = true) -> void:
	var L = last
	if (L != null and (not L.counted)) and ((((L.kind == "pass" or L.kind == "through") or L.kind == "lob") or L.kind == "cross") or L.kind == "throw"):
		L.counted = true
		if L.team == p.team and L.p != p:
			stat[p.team].passOk += 1
			L.p.s.passOk += 1
		elif L.team != p.team:
			p.s.inter += 1
			ev("inter", p.team, { "p": p, "p2": L.p })
	if (((L != null and L.team == p.team) and L.off.has(p)) and cfg.offside) and L.p != p:
		stat[p.team].offs += 1
		ev("offside", p.team, { "p": p })
		stop("freekick", 1 - p.team, p.x, p.z, 1.3)
		return
	if owner != p:
		p.hold = 0
		p.nextTouch = 0
		if (p.act.k if p.act != null else null) == "poke":
			p.act = null
	owner = p
	lastTouch = p
	recv = null
	p.run = null
	if (cfg.human == p.team and cfg.get("lockId") == null) and (not p.gk):
		ctrl = p

## first touch: cushion the ball in the direction of the next move, worse with pace, height, pressure
func control(p: SimP) -> void:
	var b: SimBall = ball
	var rvx: float = b.vx - p.vx
	var rvz: float = b.vz - p.vz
	var rs: float = sqrt(((rvx * rvx) + (rvz * rvz)) + ((b.vy * b.vy) * 0.5))
	var ctl: float = p.a("ctl") * skill[p.team]
	var foe = ((last.team != p.team) if last != null else false) and last.kind != "touch"
	var pr: float = clampf(1 - ((p.press - 0.5) / 1.8), 0, 1)
	var stray: bool = ((((not foe) and p.limbs != null) and rs > 16) and last != null) and last.kind == "shot"
	if ((foe or stray) and rs > 13) and b.py < 1.9:
		var hit = (limbHit(p, 0.95) if p.limbs != null else null)
		if (p.limbs != null and (not (hit != null))) and (stray or rng.chance(0.4)):
			p.cool = 0.1
			return
		if hit != null and (stray or rs > 17):
			deflect(p, hit, rs)
			return
		var lunge: bool = (p.act != null and p.act.k == "poke") and p.act.v > 0
		var ok: float = (0.06 if lunge or ((last != null and last.kind == "shot") and rs > 17) else clampf((0.25 + (ctl * 0.75)) - ((rs - 13) * 0.05), 0.04, 0.8))
		if not (rng.chance(ok)):
			var on: bool = rng.chance(0.45)
			var k: float = ((-0.35) - (rng.next() * 0.3) if on else 0.18 + (rng.next() * 0.25))
			var an: float = (((1 if rng.chance(0.5) else -1)) * (0.35 + (rng.next() * 0.75)) if on else (rng.next() - 0.5) * 2.4)
			var c: float = cos(an)
			var s: float = sin(an)
			var vx: float = (-b.vx) * k
			var vz: float = (-b.vz) * k
			b.vx = (vx * c) - (vz * s)
			b.vz = (vx * s) + (vz * c)
			b.vy = (absf(b.vy) * 0.3) + (rng.next() * 3)
			p.cool = 0.22
			lastTouch = p
			owner = null
			if (last.kind if last != null else null) == "shot":
				ev("block", p.team, { "p": p, "v": rs })
			if last != null:
				last.counted = true
				last.off.clear()
			predT = 0
			ev("kick", p.team, { "v": rs * 0.5 })
			return
	var st = p.stick
	take(p)
	if phase != "play" and (not (shoot != null)):
		return
	var hard: float = ((clampf((rs - 5) / 20, 0, 1.2)) + ((0.25 if b.py > 0.7 else 0))) + (pr * 0.3)
	var e: float = maxf(0, (hard * (1.28 - ctl)) * (0.6 + (0.6 * (absf(rng.gauss())))))
	var _t29 = ([((st.x * st.v) * p.vmax) * 0.92, ((st.z * st.v) * p.vmax) * 0.92] if st != null else want(p))
	var ux: float = _t29[0]
	var uz: float = _t29[1]
	var us: float = sqrt((ux * ux) + (uz * uz))
	if b.py > 0.75 and b.py < 1.6:
		if p.act == null:
			p.act = mk(p, ("chest" if b.py > 1.02 else "thigh"), 0.02, 0.34, 0, 0)
		if p.act.k == "chest" or p.act.k == "thigh":
			p.act.done = true
	var cx: float = (ux / us if us > 0.6 else sin(p.h))
	var cz: float = (uz / us if us > 0.6 else cos(p.h))
	if (not (st != null)) and ((not p.manual) or us < 0.6):
		var o: SimP = null
		var od: float = 3
		for q: SimP in teams[int(1 - p.team)]:
			var e2: float = JS.dist2(q.x, q.z, p.x, p.z)
			if (not q.off) and e2 < od:
				od = e2
				o = q
		if o:
			var wx: float = p.x - o.x
			var wz: float = p.z - o.z
			var w: float = 1.3 * (1 - (od / 3))
			cx += (wx / od) * w
			cz += (wz / od) * w
			var _t30 = JS.hyp(cx, cz)
			var l: float = (_t30 if _t30 else 1)
			cx = float(cx) / (l)
			cz = float(cz) / (l)
			if not p.manual:
				if (adv(p.team, p.x) < ((-L2) + 9) and absf(p.z) < 9) and (cx * dir[p.team]) < 0.2:
					cx = dir[p.team] * 0.5
					var _t31 = signf(p.z)
					cz = ((_t31 if _t31 else 1)) * 0.86
				p.tx = p.x + (cx * 6)
				p.tz = p.z + (cz * 6)
	var air: bool = b.py > 0.75
	if not p.manual:
		var q2: float = (1.3 if air else 6)
		p.tx = (p.x + (p.vx * ((0.35 if air else 0)))) + (cx * q2)
		p.tz = (p.z + (p.vz * ((0.35 if air else 0)))) + (cz * q2)
		p.tv = maxf(p.tv, 0.6)
	var an2: float = rng.next() * 6.28
	var push: float = (0.75 + (minf(us, p.speed + 1.5) * 0.12)) * ((0.5 if air else 1))
	var kp: float = (0.6 if air else 0.82)
	var ox: float = ((cx * push) + ((sin(an2) * e) * SimAi.tune.ft)) + ((rvx * e) * 0.2)
	var oz: float = ((cz * push) + ((cos(an2) * e) * SimAi.tune.ft)) + ((rvz * e) * 0.2)
	var ol: float = JS.hyp(ox, oz)
	var cap: float = 1.5 + (((1.1 - ctl) * 3.4) * minf(1, 0.4 + hard))
	if ol > cap:
		ox *= cap / ol
		oz *= cap / ol
	b.vx = (p.vx * kp) + ox
	b.vz = (p.vz * kp) + oz
	b.vy = (-0.9 if b.py > 0.4 else minf(1.2, e * 1.4))
	roll()
	p.nextTouch = 0.16
	p.s.touches += 1
	predT = 0
	ev("touch", p.team, { "v": rs })

func contacts(_dt: float) -> void:
	var b: SimBall = ball
	if held:
		return
	if owner:
		dribble(owner)
	var bp: SimP = null
	var bd: float = 9
	for p: SimP in ps:
		if ((p.off or p == owner) or p.cool > 0) or p.stun > 0:
			continue
		var y: float = b.py
		if y > 2.6:
			continue
		if p.act != null and ((((((p.act.k == "fall" or p.act.k == "getup") or p.act.k == "celebrate") or (p.act.get("spec") != null and (not p.act.done))) or p.act.k == "header") or (p.act.k == "poke" and p.act.v == 0)) or p.act.k == "slide"):
			continue
		var lunge = (p.act if p.act != null and p.act.k == "poke" else null)
		var hx: float = p.x + ((lunge.dx * 0.4 if lunge != null else sin(p.h) * 0.22))
		var hz: float = p.z + ((lunge.dz * 0.4 if lunge != null else cos(p.h) * 0.22))
		var d: float = JS.dist2(hx, hz, b.px, b.pz)
		if p.gk:
			if SimKeeper.keeperContact(self, p, d):
				return
			if inBox(p.x, p.z, p.team):
				continue
		var r: float = ((0.86 if y < 0.95 else (0.5 if y < 1.95 else 0)) if lunge != null else (0.66 if y < 0.75 else (0.42 if y < 1.5 else (0.3 if y < (p.def.height + 0.1) else 0))))
		if owner:
			r = (0.42 * SimAi.tune.nick if y < 0.6 else 0)
		if owner and owner.team == p.team:
			continue
		if owner and JS.dist2(owner.x, owner.z, b.px, b.pz) < SimAi.tune.shield:
			continue
		if ((((last != null and last.team == p.team) and last.off.has(p)) and cfg.offside) and d < (r + 1.2)) and best[p.team] != p:
			continue
		if d < r and d < bd:
			bd = d
			bp = p
	if bp:
		control(bp)

func mk(p: SimP, k: String, hit: float, dur: float, dx: float, dz: float, o = {}):
	return JS.join({}, {"k": k, "t": 0, "hit": hit, "dur": dur, "done": false, "foot": ("L" if p.def.foot == "L" else "R"), "dx": dx, "dz": dz, "y": 0, "v": 0}, o)

func kick(p: SimP, spec) -> void:
	if p.act != null and p.act.t < p.act.hit:
		return
	var b: SimBall = ball
	var dx: float = spec.x - b.px
	var dz: float = spec.z - b.pz
	var _t32 = (sqrt((dx * dx) + (dz * dz)))
	var d: float = (_t32 if _t32 else 1)
	var turn: float = absf(JS.angDiff(p.h, atan2(dx, dz)))
	var hi = b.py > 1.45 and spec.get("first")
	var k: String = ("throwin" if spec.kind == "throw" else ("header" if hi else (("volley" if b.py > 0.45 else ("shot" if spec.power > 0.55 else "drive")) if spec.kind == "shot" else ("cross" if (spec.kind == "lob" or spec.kind == "cross") or spec.kind == "clear" else "pass"))))
	var hit: float = (0.12 if k == "pass" else (0.52 if k == "throwin" else (0.2 if k == "header" else (0.2 if k == "cross" else 0.22))))
	if not (spec.get("first")):
		hit += turn * 0.05
	else:
		hit = minf(hit, 0.2)
	var side: float = JS.angDiff(p.h, atan2(b.px - p.x, b.pz - p.z))
	var pref: String = ("L" if p.def.foot == "L" else "R")
	var foot: String = (("L" if side > 0 else "R") if p.def.foot == "B" else (("L" if side > 0 else "R") if absf(side) > 0.75 and p.press < 1.6 else pref))
	p.act = mk(p, k, hit, (0.5 if k == "pass" else (1 if k == "throwin" else 0.72)), dx / d, dz / d, { "spec": spec, "foot": foot })
	if phase == "play" and (spec.kind == "shot" or spec.kind == "cross"):
		blockers(p, spec, hit)

## defenders close to the line of a shot or a cross throw a leg or their body in the way
func blockers(p: SimP, s, hit: float) -> void:
	var b: SimBall = ball
	var x0: float = b.px + (p.vx * hit)
	var z0: float = b.pz + (p.vz * hit)
	var tx: float = s.x - x0
	var tz: float = s.z - z0
	var _t33 = JS.hyp(tx, tz)
	var l: float = (_t33 if _t33 else 1)
	var ux: float = tx / l
	var uz: float = tz / l
	var vb: float = (14 + (12 * s.power) if s.kind == "shot" else 17)
	for q: SimP in teams[int(1 - p.team)]:
		if (((q.off or q.gk) or q.act != null) or q.stun > 0) or q.manual:
			continue
		var dx: float = q.x - x0
		var dz: float = q.z - z0
		var al: float = (dx * ux) + (dz * uz)
		if (al < 0.7 or al > 6) or al > l:
			continue
		var lx: float = dx - (ux * al)
		var lz: float = dz - (uz * al)
		var lat: float = JS.hyp(lx, lz)
		var T: float = hit + (al / vb)
		var reach: float = 0.55 + ((maxf(0, (T - 0.16) + (0.05 * q.a("mrk")))) * (3.4 + (1.6 * q.a("acc"))))
		if lat > (reach + 0.35):
			continue
		var vsH: float = (([0.4, 0.6, 0.8, 1])[int(cfg.difficulty)] if q.team != cfg.human and cfg.human >= 0 else 1)
		if not (rng.chance(((0.3 + (0.5 * q.a("tac"))) * SimAi.tune.lunge) * vsH)):
			continue
		var m: float = (lat if lat > 0.08 else 1)
		var ex: float = ((-lx) / m if lat > 0.08 else -uz)
		var ez: float = ((-lz) / m if lat > 0.08 else ux)
		q.act = mk(q, "poke", maxf(0.1, T), maxf(0.1, T) + 0.34, ex, ez, { "v": minf(4.6, maxf(0.2, (lat - 0.35) / T)), "foot": ("L" if ((cos(q.h) * ex) - (sin(q.h) * ez)) > 0 else "R") })

func actions(dt: float) -> void:
	for p: SimP in ps:
		var a = p.act
		if (not (a != null)) or p.off:
			continue
		a.t += dt
		if (a.k == "slide" and a.t > 0.08) and a.t < 0.6:
			slideHit(p, a)
		if (not a.done) and a.t >= a.hit:
			a.done = true
			if a.get("spec") != null:
				strike(p, a)
			elif a.k == "poke" and a.v == 0:
				poke(p, a)
		if a.t >= a.dur:
			p.act = null
			if a.k == "fall":
				p.act = mk(p, "getup", 0, 0.9, 0, 0, { "clip": a.get("clip") })
			elif a.k == "dive":
				p.act = mk(p, "gkup", 0, 0.55, 0, 0, { "y": a.y, "v": (a.dx * cos(p.h)) - (a.dz * sin(p.h)) })
			elif a.k == "slide":
				p.stun = 0.12

func strike(p: SimP, a) -> void:
	var b: SimBall = ball
	var s = a.get("spec")
	var d: float = JS.dist2(p.x, p.z, b.px, b.pz)
	var dead: bool = phase == "restart"
	if (not dead) and (held != p if held else d > ((1.25 if s.get("first") else 1.6)) or b.py > (p.def.height + 0.75)):
		p.cool = 0.15
		return
	if ((owner and owner != p) and (not dead)) and owner.team == p.team:
		return
	var press: float = clampf(1 - ((p.press - 0.5) / 2), 0, 1)
	var weak: float = (1.55 if p.def.foot != "B" and a.foot != p.def.foot else 1)
	var bodyT: float = absf(JS.angDiff(p.h, atan2(a.dx, a.dz)))
	var rush: float = ((((((1 + (press * 0.55)) * weak) * ((1.3 if s.get("first") else 1))) * (1 + (bodyT * 0.4))) * (1 + (clampf(p.speed - 4.5, 0, 5) * 0.06))) * ((0.72 if dead else 1))) / skill[p.team]
	var hum: float = (0.5 if cfg.get("free") else (0.85 if p.team == cfg.human and p == ctrl else 1))
	var g = func(): return (rng.gauss() * rush) * hum
	var from = { "x": b.px, "y": maxf(SimBall.R, b.py), "z": b.pz }
	var w = b.vec_wind()
	var sf = b.surface
	var x: float = s.x
	var z: float = s.z
	var head: bool = a.k == "header"
	held = null
	var L = null
	var off = {}
	if cfg.offside and (not (dead and restart.type != "freekick")):
		var line: float = maxf(offLine[int(1 - p.team)], adv(p.team, b.px))
		for q: SimP in teams[p.team]:
			if ((q != p and (not q.off)) and adv(p.team, q.x) > (line + 0.25)) and adv(p.team, q.x) > 0:
				JS.add(off, q)
	var xg: float = 0
	var prev: SimP = (last.p if (last != null and last.team == p.team) and last.p != p else null)
	if s.kind == "shot":
		xg = (0.77 if (restart.type if restart != null else null) == "penalty" and dead else SimAi.xgAt(self, p.team, b.px, b.pz, p) * ((0.6 if head else 1)))
		var fin: float = (p.a("hea") if head else (p.a("fin") * 0.75) + (p.a("pow") * 0.25))
		var D: float = JS.dist2(x, z, b.px, b.pz)
		var sg: float = (SimAi.tune.aim * (0.026 + (0.15 * pow(1 - fin, 1.15)))) * (1 + (clampf(s.power - 0.72, 0, 0.4) * 1.6))
		z += (g.call() * sg) * D
		var y: float = clampf(((s.y + ((absf(rng.gauss())) * 0)) + (((g.call() * sg) * D) * 0.72)) + ((clampf(s.power - 0.82, 0, 0.3) * D) * 0.16), 0.12, 9)
		var v: float = (9 + (8 * p.a("hea")) if head else ((15.5 + ((17 * p.a("pow")) * s.power)) + (3 * s.power)) * ((0.88 if weak > 1 else 1)))
		L = (dip(from, { "x": x, "y": y, "z": z }, s.get("over"), v, s.side * (18 + (34 * p.a("cur"))), sf, w) if s.get("over") != null else SimBall.solveKick(from, { "x": x, "y": y, "z": z }, { "speed": v, "side": s.side * (18 + (34 * p.a("cur"))), "top": (22 if s.get("low") else -6) }, sf, w))
		b.knuckle = (p.a("pow") if ((not (s.get("over") != null)) and s.power > 0.85) and absf(s.side) < 0.2 else 0)
		p.s.shots += 1
		p.s.xg += xg
		stat[p.team].shots += 1
		stat[p.team].xg += xg
		ev("shot", p.team, { "p": p, "v": v })
	else:
		var to: SimP = s.get("to")
		var firm: float = 1
		b.knuckle = 0
		var pas: float = (p.a("lng") if (s.kind == "cross" or s.kind == "lob") or s.kind == "clear" else (p.a("hea") * 0.8 if head else p.a("pas")))
		var sg2: float = (0.012 + (0.1 * pow(1 - pas, 1.35))) * SimAi.tune.err
		if to and (not (p == ctrl and s.kind == "throw")):
			for k in range(0, 2):
				var D2: float = JS.dist2(x, z, b.px, b.pz)
				var t: float = (0.75 + (D2 / 26) if s.kind == "lob" or s.kind == "cross" else SimBall.groundSpeed(D2, 6, sf).t)
				var lead: float = (1.15 if s.kind == "through" else 0.85)
				if s.kind != "cross":
					x = to.x + (clampf((to.vx * t) * lead, -11, 11))
					z = to.z + (clampf((to.vz * t) * lead, -9, 9))
					if s.kind == "through":
						x += dir[p.team] * (1 + (s.power * 3.5))
			x = clampf(x, (-L2) + 0.8, L2 - 0.8)
			z = clampf(z, (-W2) + 0.8, W2 - 0.8)
			if ((s.kind == "pass" or s.kind == "through") and (not head)) and (not (cfg.get("free"))):
				var w2 = SimAi.weigh(self, p, to, x, z, s.kind == "through")
				x = w2.x
				z = w2.z
				firm = w2.firm
		var D3: float = JS.dist2(x, z, b.px, b.pz)
		var an: float = g.call() * sg2
		var c: float = cos(an)
		var n: float = sin(an)
		var ddx: float = x - b.px
		var ddz: float = z - b.pz
		var wt: float = 1 + ((g.call() * sg2) * 1.6)
		x = b.px + (((ddx * c) - (ddz * n)) * wt)
		z = b.pz + (((ddx * n) + (ddz * c)) * wt)
		var side: float = s.side * (14 + (26 * p.a("cur")))
		if s.kind == "throw":
			L = SimBall.solveKick(JS.join(JS.join(from), { "y": 2.1 }), { "x": x, "y": 0.6, "z": z }, { "loft": 0.42 }, sf, w)
			b.py = 2.1
			b.pz = clampf(b.pz, (-W2) + 0.05, W2 - 0.05)
		elif head:
			L = SimBall.solveKick(from, { "x": x, "y": 0.4, "z": z }, { "loft": 0.3 }, sf, w)
		elif (s.kind == "lob" or s.kind == "cross") or s.kind == "clear":
			var loft: float = (0.72 if s.kind == "clear" else (clampf(0.62 - (D3 * 0.004), 0.34, 0.6) if s.kind == "cross" else clampf(0.95 - (D3 * 0.012), 0.44, 0.85)))
			L = SimBall.solveKick(from, { "x": x, "y": s.y, "z": z }, { "loft": loft, "side": side, "top": (-14 if s.kind == "cross" else -34) }, sf, w)
		else:
			var va: float = (4.2 * firm if s.kind == "through" else (clampf(((5.2 + SimAi.tune.pv) + (D3 * 0.11)) + (s.power * 2.6), 5, 12)) + ((firm - 1) * 11))
			var r = SimBall.groundSpeed(D3, va, sf)
			var v2: float = minf(r.v, 27)
			var _t34 = JS.hyp(x - b.px, z - b.pz)
			var dd: float = (_t34 if _t34 else 1)
			L = { "vx": ((x - b.px) / dd) * v2, "vy": 0.25 + (D3 * 0.012), "vz": ((z - b.pz) / dd) * v2, "wx": 0, "wy": (-side) * 0.4, "wz": 0, "t": r.t }
			L.wx = (float(L.vz) / SimBall.R) * 0.6
			L.wz = (float(-L.vx) / SimBall.R) * 0.6
		if s.kind != "clear":
			stat[p.team]["pass"] += 1
			p.s["pass"] += 1
		recv = (to if to != null else null)
		ev(("throw" if s.kind == "throw" else ("header" if head else "kick")), p.team, { "p": p, "v": JS.hyp3(L.vx, L.vy, L.vz) })
	b.vx = L.vx
	b.vy = L.vy
	b.vz = L.vz
	b.wx = L.wx
	b.wy = L.wy
	b.wz = L.wz
	if dead:
		restart.kicked = true
	last = { "p": p, "team": p.team, "kind": ("shot" if s.kind == "shot" else s.kind), "to": s.get("to"), "t": time, "x": from.x, "z": from.z, "xg": xg, "off": off, "counted": false, "prev": prev }
	lastTouch = p
	owner = null
	p.cool = 0.4
	p.s.touches += 1
	var _t35 = JS.hyp(b.vx, b.vz)
	var kv: float = (_t35 if _t35 else 1)
	for q2: SimP in teams[int(1 - p.team)]:
		if (q2.off or q2.gk) or ((q2.act != null and q2.act.k == "poke") and q2.act.v > 0):
			continue
		var qx: float = q2.x - b.px
		var qz: float = q2.z - b.pz
		var qd: float = JS.hyp(qx, qz)
		if qd > 1.9:
			continue
		var _t36 = (qd * kv)
		var c2: float = ((qx * b.vx) + (qz * b.vz)) / ((_t36 if _t36 else 1))
		if c2 < 0.86 or (not (rng.chance((((c2 - 0.86) * 5) * ((1.2 * SimAi.tune.block if s.kind == "shot" else 0.5 * SimAi.tune.cut))) + ((0.05 * SimAi.tune.block if s.kind == "shot" else 0.05 * SimAi.tune.cut))))):
			q2.cool = maxf(q2.cool, 0.16 + (1.2 / kv))
	if not dead:
		for q3: SimP in teams[int(1 - p.team)]:
			if not q3.gk:
				q3.think = maxf(q3.think, (((SimAi.tune.react * open) * slow[q3.team]) * (1.45 - q3.a("pos"))) * (0.7 + (rng.next() * 0.6)))
	predT = 0
	predict()
	assess()
	if dead and (not (shoot != null)):
		phase = "play"
		restart = null
		for q4: SimP in ps:
			q4.think = 0
	if s.kind == "shot" and onTarget():
		last.shotOn = true
		p.s.onT += 1
		stat[p.team].onT += 1

## would the ball, untouched, end up in the goal?
func onTarget() -> bool:
	var g = cfg.pitch
	var a: PackedFloat32Array = pred
	var _t37 = signf(ball.vx)
	var d: float = (_t37 if _t37 else 1)
	for i in range(1, ceili(NP)):
		var x0: float = a[int((i * 3) - 3)]
		var x1: float = a[int(i * 3)]
		if (x1 * d) >= L2 and (x0 * d) < L2:
			var t: float = (L2 - (x0 * d)) / ((x1 - x0) * d)
			var y: float = lerpf(a[int((i * 3) - 2)], a[int((i * 3) + 1)], t)
			var z: float = lerpf(a[int((i * 3) - 1)], a[int((i * 3) + 2)], t)
			return absf(z) < (g.goalHalfW + 0.05) and y < (g.goalH + 0.03)
	return false

func poke(p: SimP, a) -> void:
	var b: SimBall = ball
	var o: SimP = owner
	var fx: float = p.x + (a.dx * 0.55)
	var fz: float = p.z + (a.dz * 0.55)
	var d: float = JS.dist2(fx, fz, b.px, b.pz)
	p.cool = 0.12
	if (held or b.py > 0.7) or (o and o.team == p.team):
		return
	if d < 0.8 and o:
		var od: float = JS.dist2(o.x, o.z, b.px, b.pz)
		var behind: float = clampf((sin(o.h) * a.dx) + (cos(o.h) * a.dz), 0, 1)
		var sk: float = skill[p.team]
		var hum: float = (0.1 if p == ctrl else 0)
		var pr: float = clampf((((((SimAi.tune.poke + (0.95 * ((p.a("tac") * sk) - (o.a("dri") * skill[o.team])))) + ((od - 0.45) * 0.55)) - (behind * 0.3)) + ((p.a("str") - o.a("str")) * 0.2)) + hum) - ((0.35 if (o.act.k if o.act != null else null) == "skill" else 0)), 0.05, 0.92)
		if rng.chance(pr):
			p.s.tackles += 1
			stat[p.team].tackles += 1
			ev("tackle", p.team, { "p": p, "p2": o })
			if rng.chance(SimAi.tune.tw):
				b.vx = (p.vx * 0.5) + (a.dx * 1.8)
				b.vz = (p.vz * 0.5) + (a.dz * 1.8)
				if last != null:
					last.counted = true
				if last != null:
					last.off.clear()
				owner = null
				o.cool = 0.45
				o.stun = 0.22
				p.cool = 0
				take(p)
			else:
				var s: float = (rng.next() - 0.5) * 2
				b.vx = (a.dx * 5) + ((a.dz * s) * 4)
				b.vz = (a.dz * 5) - ((a.dx * s) * 4)
				owner = null
				o.cool = 0.3
				p.cool = 0.3
				lastTouch = p
				if last != null:
					last.counted = true
					last.off.clear()
			roll()
			predT = 0
			ev("kick", p.team, { "v": 6 })
			return
		if JS.dist2(p.x, p.z, o.x, o.z) < 1.35 and rng.chance(((((0.09 + (behind * 0.24)) + (p.a("agg") * 0.07)) * SimAi.tune.foul) * ((0.7 if p.team == cfg.human else 1))) * ((0.6 if inBox(o.x, o.z, p.team) else 1))):
			foul(p, o, 0.16 + (behind * 0.18))
			return
		p.stun = 0.34
		o.s.dribbles += 1
		return
	if d < 0.75 and (not o):
		b.vx = (a.dx * 4) + (p.vx * 0.4)
		b.vz = (a.dz * 4) + (p.vz * 0.4)
		lastTouch = p
		predT = 0
		p.cool = 0.1
		return
	p.stun = 0.2

func slideHit(p: SimP, a) -> void:
	if JS.truthy(a.done and a.y):
		return
	var b: SimBall = ball
	var fx: float = p.x + (a.dx * 0.75)
	var fz: float = p.z + (a.dz * 0.75)
	var o: SimP = (owner if owner and owner.team != p.team else null)
	if ((not held) and b.py < 0.6) and JS.dist2(fx, fz, b.px, b.pz) < 0.62:
		a.y = 1
		a.done = true
		var s: float = (rng.next() - 0.5) * 1.4
		b.vx = (a.dx * 8) + ((a.dz * s) * 5)
		b.vz = (a.dz * 8) - ((a.dx * s) * 5)
		b.vy = rng.next() * 1.6
		roll()
		if o:
			p.s.tackles += 1
			stat[p.team].tackles += 1
			ev("tackle", p.team, { "p": p, "p2": o })
			if rng.chance(0.5):
				o.act = mk(o, "fall", 0, 1.1, 0, 0)
			o.cool = 0.5
		owner = null
		lastTouch = p
		if last != null:
			last.counted = true
			last.off.clear()
		p.cool = 0.5
		predT = 0
		ev("kick", p.team, { "v": 9 })
		return
	if (o and (not a.y)) and (JS.dist2(p.x + (a.dx * 0.5), p.z + (a.dz * 0.5), o.x, o.z)) < 0.55:
		a.y = 1
		a.done = true
		var behind: float = clampf((sin(o.h) * a.dx) + (cos(o.h) * a.dz), 0, 1)
		if rng.chance(0.62 + (behind * 0.3)):
			foul(p, o, 0.38 + (behind * 0.35))
		else:
			o.stun = 0.3

func foul(p: SimP, o: SimP, card: float) -> void:
	o.act = mk(o, "fall", 0, 1.25, 0, 0, { "clip": ("tumble" if o.speed > 3 else "fallback") })
	p.stun = 0.5
	if (not cfg.fouls) or phase != "play":
		owner = null
		return
	p.s.fouls += 1
	stat[p.team].fouls += 1
	ev("foul", p.team, { "p": p, "p2": o })
	ev("whistle", p.team, { "v": 1 })
	var clear: bool = adv(o.team, o.x) > (L2 - 30) and (((teams[p.team].filter((func(q: SimP): return ((not q.off) and (not q.gk)) and adv(o.team, q.x) > adv(o.team, o.x)))).size()) == 0)
	if rng.chance(((card * 0.8) + ((0.3 if clear else 0))) * ((0.55 if p.yellow else 1))) or (p.s.fouls > 3 and (not p.yellow)):
		p.yellow += 1
		var red: bool = p.yellow > 1 or (clear and rng.chance(0.2))
		stat[p.team][("red" if red else "yellow")] += 1
		ev(("red" if red else "yellow"), p.team, { "p": p })
		if red:
			p.off = true
			if ctrl == p:
				ctrl = null
			if p.gk:
				var s: SimP = JS.find(teams[p.team], (func(q2: SimP): return (not q2.off) and (not q2.gk)))
				if s:
					s.gk = true
	var pen: bool = inBox(o.x, o.z, p.team)
	stop(("penalty" if pen else "freekick"), o.team, o.x, o.z, 1.7)

func rules() -> void:
	var b: SimBall = ball
	var L2_: float = L2
	var W2_: float = W2
	var g = cfg.pitch
	var x: float = b.px
	var ax: float = absf(x)
	if ax > (L2_ + SimBall.R):
		var inside: bool = absf(b.pz) < (g.goalHalfW + 0.02) and b.py < (g.goalH + 0.02)
		if inside and absf(prevX) <= ((L2_ + SimBall.R) + 0.8):
			goal((0 if (x * dir[0]) > 0 else 1))
			return
		if not g.walls:
			var def: int = (1 if (x * dir[0]) > 0 else 0)
			var _t38 = (lastTouch.team if lastTouch != null else null)
			var lt: int = (_t38 if _t38 != null else def)
			var _t39 = signf(b.pz)
			var s: float = (_t39 if _t39 else 1)
			if (last.kind if last != null else null) == "shot" and (not last.counted):
				last.counted = true
				ev("miss", last.team, { "p": last.p, "v": JS.hyp(maxf(0, absf(b.pz) - g.goalHalfW), maxf(0, b.py - g.goalH)) })
			if shoot != null:
				return
			if lt == def:
				(stat[int(1 - def)]).corners += 1
				ev("corner", 1 - def)
				stop("corner", 1 - def, signf(x) * (L2_ - 0.35), s * (W2_ - 0.35), 1.1)
			else:
				ev("goalkick", def)
				stop("goalkick", def, signf(x) * (L2_ - (5.5 * g.box)), (s * 6) * g.box, 1.1)
			return
	if ((not g.walls) and absf(b.pz) > (W2_ + SimBall.R)) and (not (shoot != null)):
		var _t40 = (lastTouch.team if lastTouch != null else null)
		var t: int = 1 - ((_t40 if _t40 != null else 0))
		if last != null:
			last.counted = true
		stop("throw", t, clampf(x, (-L2_) + 1, L2_ - 1), signf(b.pz) * W2_, 0.55)
	prevX = x
	if ((((g.walls and (not owner)) and (not held)) and b.speed < 0.15) and best[0].it > 2) and best[1].it > 2:
		stop("drop", rng.int_(2), 0, 0, 0.5)

func goal(team: int) -> void:
	if shoot != null:
		shootResult(true)
		return
	score[team] += 1
	var L = last
	var own: bool = (lastTouch != null and lastTouch.team != team) and (not (((L != null and L.team == team) and L.kind == "shot") and (time - L.t) < 2.5))
	var p: SimP = (lastTouch if own else (L.p if (L != null and L.team == team) and L.kind == "shot" else (lastTouch if lastTouch != null else teams[team][0])))
	var pen: bool = (not (not (L != null))) and L.xg == 0.77
	if not own:
		p.s.goals += 1
		if (L != null and (not (L.get("shotOn")))) and L.kind == "shot":
			p.s.onT += 1
			stat[team].onT += 1
		if (L.kind if L != null else null) != "shot":
			stat[team].shots += 1
			stat[team].onT += 1
			p.s.shots += 1
			p.s.onT += 1
		var as_: SimP = ((L.get("prev") if L != null else null) if (L.p if L != null else null) == p else (L.p if L != null else null))
		if ((as_ and as_ != p) and as_.team == team) and (not pen):
			as_.s.assists += 1
		ev("goal", team, { "p": p, "p2": (as_ if as_ and as_ != p else null), "v": ball.speed })
	else:
		ev("goal", team, { "p": p, "own": true, "v": ball.speed })
	scorers.append({ "team": team, "p": p, "min": minf(floorf(clock) + 1, (45 if half == 1 else (90 if half == 2 else 120))), "own": own, "pen": pen })
	scorer = (null if own else p)
	phase = "goal"
	stopT = 4.2
	celebT = 0
	owner = null
	kickoffTeam = 1 - team
	ev("whistle", team, { "v": 1 })
	var cx: float = dir[team] * (L2 - 3)
	var cz: float = (signf((p.z if p.z else 1))) * (W2 - 5)
	for q: SimP in ps:
		q.think = 0
		if (q.team == team and (not own)) and q == p:
			var _t41 = JS.dist2(q.x, q.z, cx, cz)
			var d: float = (_t41 if _t41 else 1)
			q.act = mk(q, "celebrate", 9, 9, (cx - q.x) / d, (cz - q.z) / d, { "v": 5.5, "clip": rng.pick(["plane", "kneeslide", "armsup", "plane"]) })
	if JS.truthy(cfg.get("firstTo") and score[team] >= cfg.get("firstTo")):
		ending = true

func stop(type: String, team: int, x: float, z: float, delay: float) -> void:
	if phase != "play":
		return
	phase = "dead"
	stopT = delay
	held = null
	owner = null
	recv = null
	var adv_: float = adv(team, x)
	var D: float = JS.hyp(L2 - adv_, z)
	pending = { "type": type, "team": team, "x": x, "z": z, "direct": ((type == "freekick" and D < 33) and D > 12) and absf(z) < 24 }
	if (((type == "corner" or type == "freekick") or type == "penalty") or type == "goalkick") or type == "throw":
		ev(("goalkick" if type == "goalkick" else ("throw" if type == "throw" else ("whistle" if type == "corner" else type))), team, { "v": 0.5 })
	if type == "throw":
		var t: SimP = JS.at((JS.sort((teams[team].filter((func(p: SimP): return (not p.off) and (not p.gk)))), (func(a: SimP, b: SimP): return JS.dist2(a.x, a.z, x, z) - JS.dist2(b.x, b.z, x, z)))), 0)
		pending.taker = t
		stopT = clampf(JS.dist2(t.x, t.z, x, z) / 7, 0.7, 2.4)

func taker(type: String, team: int, x: float, z: float) -> SimP:
	var on: Array = teams[team].filter((func(p: SimP): return not p.off))
	var out: Array = (on.filter((func(p3: SimP): return not p3.gk)) if (on.filter((func(p2: SimP): return not p2.gk))).size() else on)
	var by = func(f): return JS.at((JS.sort(out.duplicate(), (func(a: SimP, b: SimP): return f.call(b) - f.call(a)))), 0)
	if (((cfg.get("lockId") != null and (ctrl.team if ctrl != null else null) == team) and (not ctrl.off)) and ((type == "penalty" or type == "freekick") or type == "corner")) and ctrl.def.a.fin > 60:
		return ctrl
	if type == "goalkick":
		var _t42 = gk(team)
		return (_t42 if _t42 != null else out[0])
	if type == "penalty":
		return by.call((func(p4: SimP): return p4.def.a.fin + (p4.def.a.cur * 0.3)))
	if type == "corner":
		return by.call((func(p5: SimP): return (p5.def.a.lng + (p5.def.a.cur * 0.6)) - (p5.def.a.hea * 0.4)))
	if type == "freekick":
		return (by.call((func(p6: SimP): return (p6.def.a.cur + (p6.def.a["pow"] * 0.4)) + (p6.def.a.fin * 0.3))) if (pending.get("direct") if pending != null else null) else JS.at((JS.sort(out, (func(a2: SimP, b2: SimP): return JS.dist2(a2.x, a2.z, x, z) - JS.dist2(b2.x, b2.z, x, z)))), 0))
	if type == "kickoff":
		return out[int(out.size() - 1)]
	var _t43 = (pending.get("taker") if pending != null else null)
	return (_t43 if _t43 != null else JS.at((JS.sort(out, (func(a3: SimP, b3: SimP): return JS.dist2(a3.x, a3.z, x, z) - JS.dist2(b3.x, b3.z, x, z)))), 0))

func setup() -> void:
	var r = pending
	doSubs()
	phase = "restart"
	var tk: SimP = taker(r.type, r.team, r.x, r.z)
	var d: int = dir[r.team]
	var B: SimBall = ball
	var k: float = cfg.pitch.box
	recv = null
	held = null
	owner = null
	last = null
	scorer = null
	B.place(r.x, r.z)
	lagX = r.x
	lagZ = r.z
	prevX = r.x
	predT = 0
	predict()
	for p: SimP in ps:
		p.act = null
		p.stun = 0
		p.cool = 0
		p.run = null
		p.mark = null
		p.think = 0
		p.manual = false
	var put = func(p2: SimP, x: float, z: float, face = null):
		p2.x = clampf(x, (-L2) - 1, L2 + 1)
		p2.z = clampf(z, (-W2) - 1, W2 + 1)
		p2.vz = 0
		p2.vx = 0
		p2.tx = p2.x
		p2.tz = p2.z
		p2.h = (face if face != null else atan2(B.px - p2.x, B.pz - p2.z))
	var aim: float = atan2(d, 0)
	var wait: float = 1.1 + (rng.next() * 0.8)
	if r.type != "throw":
		for t: int in [0, 1]:
			for p3: SimP in teams[t]:
				if p3.off:
					continue
				var _t44 = anchor(p3, t == r.team, r.type == "kickoff")
				var x2: float = _t44[0]
				var z2: float = _t44[1]
				put.call(p3, x2, z2)
		if r.type == "kickoff":
			for p4: SimP in teams[int(1 - r.team)]:
				if (not p4.off) and JS.dist2(p4.x, p4.z, 0, 0) < (9.6 * k):
					var q: float = atan2(p4.z, (p4.x if p4.x else (-dir[p4.team])))
					put.call(p4, ((cos(q) * 9.8) * k) * ((-1 if (cos(q) * dir[p4.team]) > 0 else 1)), (sin(q) * 9.8) * k)
			put.call(tk, (-d) * 0.45, 0.1, atan2(d, 0))
			var m: SimP = JS.at(((teams[r.team].filter((func(p5: SimP): return ((not p5.off) and p5 != tk) and (not p5.gk)))).slice(-1)), 0)
			if m:
				put.call(m, ((-d) * 7) * k, 5 * k)
		if r.type == "corner":
			cornerPos(r, put)
		if r.type == "penalty":
			B.place(d * (L2 - (11 * k)), 0)
			for p6: SimP in ps:
				if p6.off or p6 == tk:
					continue
				if p6.gk and p6.team != r.team:
					put.call(p6, d * (L2 - 0.15), 0)
				elif not p6.gk:
					put.call(p6, d * (L2 - ((17.5 + ((fmod(p6.i, 3)) * 1.6)) * k)), (((fmod(p6.i * 7, 22)) - 11) * 1.25) * k)
			put.call(tk, d * (L2 - (13.6 * k)), -0.9, atan2(d, 0.35))
			wait = 1.6
		if r.type == "freekick":
			var gx: float = d * L2
			aim = atan2(gx - r.x, -r.z)
			if r.get("direct"):
				wall(r, put, tk)
			else:
				for p7: SimP in teams[int(1 - r.team)]:
					if ((not p7.off) and (not p7.gk)) and JS.dist2(p7.x, p7.z, r.x, r.z) < 9.15:
						var _t45 = (p7.x - r.x)
						var q2: float = atan2((((-dir[r.team]) * 0) + p7.z) - r.z, (_t45 if _t45 else d))
						put.call(p7, r.x + (cos(q2) * 9.3), r.z + (sin(q2) * 9.3))
			var back: float = (2.6 if r.get("direct") else 0.8)
			put.call(tk, (r.x - (sin(aim) * back)) + (((cos(aim) * ((-0.9 if tk.def.foot == "L" else 0.9))) * (-1) if r.get("direct") else 0)), (r.z - (cos(aim) * back)) + ((sin(aim) * ((-0.9 if tk.def.foot == "L" else 0.9)) if r.get("direct") else 0)), aim)
			wait = (2 if r.get("direct") else 0.9)
		if r.type == "goalkick":
			put.call(tk, r.x - (d * 1.6), r.z, atan2(d, 0))
			wait = 1.3
		ev("cut", r.team)
	else:
		var s: float = signf(r.z)
		if JS.dist2(tk.x, tk.z, r.x, r.z) > 2.5:
			ev("cut", r.team)
		put.call(tk, r.x, r.z + (s * 0.25), atan2(d * 0.4, -s))
		tk.z = r.z + (s * 0.25)
		held = tk
		aim = tk.h
		wait = 0.8 + (rng.next() * 0.6)
	restart = { "type": r.type, "team": r.team, "x": r.x, "z": r.z, "taker": tk, "t": 0, "wait": wait, "direct": not (not (r.get("direct"))), "aim": aim, "kicked": false }
	if cfg.human == r.team and cfg.get("lockId") == null:
		ctrl = tk
	elif cfg.human >= 0 and cfg.get("lockId") == null:
		ctrl = JS.at((JS.sort((teams[cfg.human].filter((func(p8: SimP): return (not p8.off) and (not p8.gk)))), (func(a: SimP, b: SimP): return JS.dist2(a.x, a.z, r.x, r.z) - JS.dist2(b.x, b.z, r.x, r.z)))), 0)
	hs.reset()
	assess()
	if r.type == "kickoff":
		ev("kickoff", r.team)
	if r.type == "penalty":
		ev("penalty", r.team, { "p": tk, "v": 1 })

func cornerPos(r, put) -> void:
	var k: float = cfg.pitch.box
	var d: int = dir[r.team]
	var gx: float = d * L2
	var s: float = signf(r.z)
	var att: Array = teams[r.team].filter((func(p: SimP): return (not p.off) and (not p.gk)))
	var tk: SimP = taker("corner", r.team, r.x, r.z)
	var spots: Array = [[5.5, 2.5], [7, -1.5], [9.5, 4.5], [10.5, -4.5], [6.5, -5.5], [15, 0.5], [19, 9], [21, -8], [38, 6], [41, -8]]
	var air: Array = JS.sort((att.filter((func(p2: SimP): return p2 != tk))), (func(a: SimP, b: SimP): return b.def.a.hea - a.def.a.hea))
	var _t46 = air
	for i in range(_t46.size()):
		var p3 = _t46[i]
		var _t47 = JS.at(spots, i)
		var q: Array = (_t47 if _t47 != null else [30, 0])
		put.call(p3, gx - ((d * q[0]) * k), (s * q[1]) * k)
	var def: Array = JS.sort(((teams[int(1 - r.team)]).filter((func(p4: SimP): return (not p4.off) and (not p4.gk)))), (func(a2: SimP, b2: SimP): return b2.def.a.hea - a2.def.a.hea))
	var _t48 = def
	for i2 in range(_t48.size()):
		var p5 = _t48[i2]
		if i2 < 6 and air[i2]:
			p5.mark = air[i2]
			put.call(p5, air[i2].x + ((d * 0.9) * k), air[i2].z + (s * 0.35))
		elif i2 == 6:
			put.call(p5, gx - (d * 0.6), s * (cfg.pitch.goalHalfW - 0.3))
		elif i2 == 7:
			put.call(p5, gx - ((d * 5.5) * k), (s * 6.5) * k)
		else:
			put.call(p5, gx - ((d * (18 + ((i2 - 8) * 9))) * k), ((s * (i2 - 9)) * 7) * k)
	var g: SimP = gk(1 - r.team)
	if g:
		put.call(g, gx - (d * 1.2), s * 0.2)
	put.call(tk, r.x + (d * 0.7), r.z + (s * 1.5), atan2(-d, (-s) * 4))

func wall(r, put, tk: SimP) -> void:
	var d: int = dir[r.team]
	var gx: float = d * L2
	var D: float = JS.hyp(gx - r.x, r.z)
	var n: int = (3 if D > 28 else (4 if D > 22 else 5))
	var near: float = ((signf((r.z if r.z else 1))) * cfg.pitch.goalHalfW) * 0.55
	var ux: float = gx - r.x
	var uz: float = near - r.z
	var l: float = JS.hyp(ux, uz)
	var wx: float = r.x + ((ux / l) * 9.15)
	var wz: float = r.z + ((uz / l) * 9.15)
	var def: Array = JS.sort(((teams[int(1 - r.team)]).filter((func(p: SimP): return (not p.off) and (not p.gk)))), (func(a: SimP, b: SimP): return b.def.height - a.def.height))
	var _t49 = def
	for i in range(_t49.size()):
		var p2 = _t49[i]
		if i < n:
			var o: float = (i - (float(n - 1) / 2)) * 0.62
			put.call(p2, wx - ((uz / l) * o), wz + ((ux / l) * o))
			p2.wall = true
		elif i < (n + 5):
			put.call(p2, gx - (d * (9 + (fmod(i * 3, 7)))), ((fmod(i * 5, 9)) - 4) * 2.6)
	var att: Array = JS.sort((teams[r.team].filter((func(p3: SimP): return ((not p3.off) and (not p3.gk)) and p3 != tk))), (func(a2: SimP, b2: SimP): return b2.def.a.hea - a2.def.a.hea))
	var _t50 = att.slice(0, 5)
	for i2 in range(_t50.size()):
		var p4 = _t50[i2]
		put.call(p4, gx - (d * (10.5 + (fmod(i2 * 3, 7)))), (((fmod(i2 * 5, 9)) - 4) * 2.9) + 1)
	var g: SimP = gk(1 - r.team)
	if g:
		put.call(g, gx - (d * 0.9), (-near) * 0.45)

func restartStep(dt: float) -> void:
	var r = restart
	r.t += dt
	var p: SimP = r.taker
	var hum: bool = ctrl == p and cfg.human == r.team
	if p.off:
		pending = JS.join(r)
		setup()
		return
	if r.type == "drop":
		phase = "play"
		restart = null
		return
	if p.act != null or (hum and r.t < 14):
		return
	if r.t > r.wait:
		p.think = 0
		SimAi.think(self, p)

## formation position in world space; `att` = own team has the ball
func anchor(p: SimP, att: bool, kick_: bool = false) -> Array:
	var t: int = p.team
	var d: int = dir[t]
	var tac = cfg.teams[t].tac
	var s = slots[t][int(minf(p.slot, (slots[t].size()) - 1))]
	var K: float = float(cfg.pitch.L) / 105
	var W: float = W2
	var ox: float = (ball.px if (att or kick_) or p.gk else lagX)
	var oz: float = (ball.pz if (att or kick_) or p.gk else lagZ)
	var bx: float = adv(t, ox) / K
	var bz: float = oz / W
	if p.gk:
		return [d * (((-L2) + (5 * K)) + ((maxf(0, bx + 10) * 0.16) * K)), clampf(ball.pz * 0.1, -3, 3)]
	if kick_:
		return [d * (minf(-1.2, ((-40) + (s.d * 37)) * K)), ((d * s.s) * W) * 0.72]
	var m: float = tac.mentality
	var line: float
	var len_: float
	var wid: float
	var shift: float
	if att:
		line = clampf(((SimAi.tune.al + ((bx + 52) * SimAi.tune["as"])) + (m * 2.5)) + (tac.line * 5), -40, 10)
		var top: float = (maxf((offLine[int(1 - t)]) / K, bx)) + 1
		len_ = clampf(top - line, 28, 52) + SimAi.tune.deep
		wid = SimAi.tune.aw + (tac.width * 0.24)
		shift = 0.12
		if (line + len_) > 47:
			len_ = 47 - line
	else:
		line = clampf(((((bx * 0.62) - 22) + SimAi.tune.line) + (tac.line * 12)) + (m * 1.5), -40, 9)
		len_ = (29 + (tac.press * 7)) + (SimAi.tune.dl * open)
		wid = 0.5 + (tac.width * 0.1)
		shift = 0.34
		line = minf(line, (bx - 3 if (bx - 3) > (-38) else -38))
	var x: float = line + (s.d * len_)
	var z: float = s.s * wid
	if (att and absf(s.s) > 0.7) and s.d < 0.2:
		x += 7 + (m * 3)
	if ((att and absf(s.s) > 0.6) and s.d > 0.6) and bx > 15:
		z *= (0.5 if absf(bz) > 0.45 and signf(bz) != signf(d * s.s) else 0.9)
	z = clampf((d * z) + (bz * shift), -0.95, 0.95)
	return [(d * clampf(x, -50, 47.5)) * K, z * W]

func doSubs() -> void:
	for q in subQ:
		var out: SimP = q.out
		var inn = q.inn
		var team: int = q.team
		if subsUsed[team] >= cfg.subs or out.off:
			continue
		subsUsed[team] += 1
		var old = out.def
		outList.append(old)
		out.hist = (((out.hist if out.hist != null else [])) + [{ "def": old, "s": out.s }])
		out.def = tuned(inn, team, out.slot)
		out.s = JS.join(JS.join(out.s), { "goals": 0, "assists": 0, "shots": 0, "onT": 0, "xg": 0, "pass": 0, "passOk": 0, "tackles": 0, "inter": 0, "saves": 0, "fouls": 0, "dist": 0, "touches": 0, "keyPass": 0, "dribbles": 0 })
		var _t51 = inn.get("fit")
		out.st = (_t51 if _t51 != null else 1)
		out.yellow = 0
		out.tune()
		cfg.teams[team].bench = cfg.teams[team].bench.filter((func(b): return b.id != inn.id))
		ev("sub", team, { "p": out, "x": old.id })
		(events[int(events.size() - 1)]).outName = old.short
	subQ = []

func setFormation(team: int, f: String) -> void:
	cfg.teams[team].tac.formation = f
	slots[team] = SimFormation.FORMATIONS[f]

func startShootout() -> void:
	phase = "shootout"
	ev("shootout", 0)
	shoot = { "turn": rng.int_(2), "t": 0, "state": "wait", "order": [0, 0] }
	dir = [1, 1]
	pens = [[], []]
	keptStat = [JS.join(stat[0]), JS.join(stat[1])]
	keptS = ps.map((func(p: SimP): return JS.join(p.s)))

## kicks of a shoot-out belong to nobody's match statistics
func uncount() -> void:
	stat = [JS.join(keptStat[0]), JS.join(keptStat[1])]
	for i in range(0, ps.size()):
		ps[i].s = JS.join(keptS[i])

func shootoutStep(dt: float) -> void:
	var s = shoot
	s.t += dt
	if s.state == "wait":
		if s.t < 1.5:
			return
		var t: int = s.turn
		var list: Array = JS.sort((teams[t].filter((func(p: SimP): return (not p.off) and (not p.gk)))), (func(a: SimP, b: SimP): return b.def.a.fin - a.def.a.fin))
		var _t52 = s.order[t]
		s.order[t] += 1
		var tk: SimP = list[int(fmod(_t52, list.size()))]
		var g: SimP = gk(1 - t)
		var k: float = cfg.pitch.box
		dir = ([1, -1] if t == 0 else [-1, 1])
		var d: int = dir[t]
		ball.place(d * (L2 - (11 * k)), 0)
		owner = null
		held = null
		last = null
		for p2: SimP in ps:
			p2.act = null
			p2.stun = 0
			p2.vz = 0
			p2.vx = 0
			if p2 == tk:
				p2.x = d * (L2 - (13.6 * k))
				p2.z = -0.9
				p2.h = atan2(d, 0.35)
			elif p2 == g:
				p2.x = d * (L2 - 0.15)
				p2.z = 0
			else:
				p2.x = (d * (-2)) + ((1 if p2.team else -1))
				p2.z = (p2.slot - 5) * 1.1
				if p2.gk:
					p2.x = d * (L2 - 8)
					p2.z = 26
			p2.tx = p2.x
			p2.tz = p2.z
		ev("cut", t)
		phase = "restart"
		restart = { "type": "penalty", "team": t, "x": ball.px, "z": 0, "taker": tk, "t": 0, "wait": 1.6, "direct": true, "aim": atan2(d, 0), "kicked": false }
		if cfg.human == t:
			ctrl = tk
		elif cfg.human >= 0:
			ctrl = (g if cfg.human == g.team else null)
		hs.reset()
		s.state = "aim"
		s.t = 0
		ev("penalty", t, { "p": tk })
		predict()
		assess()
		return
	if s.state == "aim":
		restartStep(dt)
		if (restart.kicked if restart != null else null):
			s.state = "fly"
			s.t = 0
			phase = "shootout"
			restart = null
		return
	if s.state == "fly":
		if ((held or s.t > 2.6) or (ball.speed < 1 and s.t > 0.7)) or (ball.vx * dir[s.turn]) < (-0.5):
			shootResult(false)

func shootResult(ok: bool) -> void:
	var s = shoot
	if s.state != "fly":
		return
	uncount()
	pens[s.turn].append(ok)
	var _t54 = null
	if ok:
		_t54 = (last.p if last != null else null)
	else:
		var _t53 = gk(1 - s.turn)
		_t54 = (_t53 if _t53 != null else null)
	ev(("goal" if ok else "save"), (s.turn if ok else 1 - s.turn), { "p": _t54, "v": 99 })
	var a: float = (pens[0].filter(JS.truthy)).size()
	var b: float = (pens[1].filter(JS.truthy)).size()
	var na: float = pens[0].size()
	var nb: float = pens[1].size()
	var la: float = maxf(0, 5 - na)
	var lb: float = maxf(0, 5 - nb)
	if (((na >= 5 and nb >= 5) and na == nb) and a != b) or ((na <= 5 and nb <= 5) and (a > (b + lb) or b > (a + la))):
		shoot = null
		finish()
		return
	s.turn = 1 - s.turn
	s.state = "wait"
	s.t = 0

## 1..10 match mark
func rating(p: SimP) -> float:
	var s = p.s
	var t: float = score[p.team]
	var c: float = score[int(1 - p.team)]
	var acc: float = (float(s.passOk) / s["pass"] if s["pass"] else 0.75)
	var back: bool = p.slot <= 4 or p.gk
	return clampf(((((((((((((6.2 + (s.goals * 1.05)) + (s.assists * 0.7)) + ((s.onT - s.goals) * 0.1)) + (s.tackles * 0.13)) + (s.inter * 0.07)) + (s.saves * 0.28)) + ((acc - 0.75) * 1.4)) + (minf(s["pass"], 30) * 0.012)) + ((0.3 if t > c else (-0.25 if t < c else 0)))) + (((0.5 if c == 0 else (-c) * 0.18) if back else 0))) - (s.fouls * 0.1)) - (p.yellow * 0.3)) - ((1.2 if p.off else 0)), 3, 10)

# ---- module

static func tstat():
	return { "shots": 0, "onT": 0, "xg": 0, "pass": 0, "passOk": 0, "poss": 0, "corners": 0, "fouls": 0, "offs": 0, "saves": 0, "tackles": 0, "yellow": 0, "red": 0 }
static var SLOW: Array = [1.6, 1.3, 1, 0.75]
const NP = 60
static var PDT: float = float(1) / 15

## The whole match: fixed 60 Hz physics, rules, both teams. No rendering in here, so it also runs headless.
## up and over: the fastest strike with topspin that still clears the wall and comes down on the target
static func dip(from, to, over, vmax: float, side: float, sf, w):
	var L = SimBall.solveKick(from, to, { "speed": 12, "side": side, "top": 46 }, sf, w)
	var dx: float = to.x - from.x
	var dz: float = to.z - from.z
	var _t1 = JS.hyp(dx, dz)
	var D: float = (_t1 if _t1 else 1)
	var t: SimBall = SimBall.new()
	t.surface = sf
	t.put_wind(w)
	var v: float = minf(vmax, 25)
	while v > 12:
		var q = SimBall.solveKick(from, to, { "speed": v, "side": side, "top": 46 }, sf, w)
		t.put_p(from)
		t.vx = q.vx
		t.vy = q.vy
		t.vz = q.vz
		t.wx = q.wx
		t.wy = q.wy
		t.wz = q.wz
		var y: float = 0
		for i in range(0, 90):
			t.step(float(1) / 60, 2)
			if ((((t.px - from.x) * dx) + ((t.pz - from.z) * dz)) / D) >= over.d:
				y = t.py
				break
		if y >= over.h:
			L = q
			break
		v -= 0.75
	return L
