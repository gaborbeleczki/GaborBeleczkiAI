## Follows one person of the match: remembers the last two simulation steps and turns any moment between them into a pose.
class_name Driver
extends RefCounted

class Snap:
	var x: float
	var y: float
	var z: float
	var h: float
	var sp: float
	var acc_f: float
	var acc_s: float
	var vx: float
	var vz: float
	var ux: float
	var uz: float
	var rem: float = 99.0
	var want: float
	var low: bool
	var clip: String = ""
	var t: float
	var upper: bool
	var hide: bool
	var ball_hands: bool
	var side: int = -1 ## striking foot, -1 none
	var w: float
	var reach: bool ## w belongs to the hands

const KEEP: int = 720 ## steps remembered for replays (12 seconds)
var a := Snap.new()
var b := Snap.new()
var ring: Array[Snap] = []
var at: int = -1
var limbs := PackedFloat32Array() ## arms, legs, trunk and head as capsules in the world, for the ball to bounce off
const CAPS: Array = [[3, 4, 0.10], [0, 3, 0.15], [6, 14, 0.08], [6, 7, 0.05], [14, 15, 0.05], [7, 8, 0.04], [15, 16, 0.04], [9, 10, 0.075], [17, 18, 0.075], [10, 11, 0.055], [18, 19, 0.055], [11, 12, 0.05], [19, 20, 0.05]]
var an: Animator
var clips: Dictionary
var pos := Vector3.ZERO
var h: float = 0.0
var _dive_side: Dictionary

func _init(an_: Animator, clips_: Clips) -> void:
	an = an_
	clips = clips_.all
	for c in ["divehigh", "divelow"]: # which way the captured dives go
		var k: Clips.Clip = clips[c]
		_dive_side[c] = signf(k.r[roundi(k.key / k.dur * (k.n - 1))].x)

func _clip(s: Snap, name: String, t: float, mirror: bool = false, upper: bool = false) -> void:
	s.clip = name + "~" if mirror else name
	s.t = maxf(0.0, t)
	s.upper = upper

func _key(c: String, act, k: float = 1.0) -> float:
	return clips[c].key + (act.t - act.hit) * k

## maps a simulation action to a recorded movement
func _action(p: SimP, m: SimMatch, s: Snap) -> void:
	s.clip = ""
	s.upper = false
	var act = p.act
	if act == null:
		if m.held == p:
			_clip(s, "gkhold", m.time, false, true)
		return
	var L: bool = act.get("foot") == "L"
	match act.k:
		"pass": _clip(s, "pass", _key("pass", act, 1.15), L)
		"cross": _clip(s, "cross", _key("cross", act), L)
		"drive", "volley": _clip(s, "drive", _key("drive", act), L)
		"shot":
			var c: String = "shot" if int(p.i) % 2 else "shot2"
			_clip(s, c, _key(c, act), L)
		"header":
			if (act.get("spec") and m.ball.py > 2.15) or act.y > 0.4:
				_clip(s, "leap", _key("leap", act, 1.1))
			else:
				_clip(s, "header", _key("header", act))
		"poke": _clip(s, "poke", _key("poke", act), L)
		"slide": _clip(s, "slide", act.t, L)
		"throwin": _clip(s, "throwin", _key("throwin", act))
		"dive", "gkup":
			var up: bool = act.k == "gkup"
			var lat: float = act.v if up else act.dx * cos(p.h) - act.dz * sin(p.h)
			var hi: bool = act.y > 0.85
			var c: String = "divehigh" if hi else "divelow"
			var k: float = clips[c].key
			var t: float = (1.25 if hi else 1.1) + act.t if up else act.t
			_clip(s, c, t / 0.34 * k if t < 0.34 else k + t - 0.34, (lat > 0.0) != (_dive_side[c] > 0.0))
		"gkcatch": _clip(s, "gkcatch", _key("gkcatch", act))
		"gkhold": _clip(s, "gkhold", act.t, false, true)
		"gkthrow": _clip(s, "gkthrow", _key("gkthrow", act), L)
		"fall", "getup":
			var c: String = "tumble" if act.get("clip") == "tumble" else "fallback"
			_clip(s, c, (act.t + (1.25 if act.k == "getup" else 0.0)) * (clips[c].dur / 2.15), int(p.i) % 2 == 1)
		"chest": _clip(s, "chest", _key("chest", act))
		"thigh": _clip(s, "thighup", _key("thighup", act), L)
		"despair": _clip(s, "despair", minf(act.t, clips.despair.dur - 0.01))
		"celebrate":
			var c = act.get("clip")
			if c == null:
				c = "armsup"
			if c == "kneeslide":
				if act.t < 1.35:
					_clip(s, "armsup", act.t, false, true)
				else:
					_clip(s, "kneeslide", act.t - 1.35)
			elif c == "plane":
				_clip(s, "plane", fmod(act.t, 4.4), false, true)
			else:
				_clip(s, c if clips.has(c) else "armsup", act.t, false, c == "armsup")
		"skill": _clip(s, "skill", act.t * 1.15, L)

func _next() -> Snap:
	at = (at + 1) % KEEP
	if ring.size() <= at:
		ring.append(Snap.new())
	a = b
	b = ring[at]
	return b

## show the moment `back` steps ago (replays); 0 returns to the present
func rewind(back: int) -> void:
	var n: int = ring.size()
	b = ring[posmod(at - back, n)]
	a = ring[posmod(at - back - 1, n)]

## somebody without a role in the simulation: referee, assistants, coaches
func capture_extra(e) -> void:
	var s: Snap = _next()
	var fx: float = sin(e.h)
	var fz: float = cos(e.h)
	s.x = e.x
	s.y = 0.0
	s.z = e.z
	s.h = e.h
	s.sp = sqrt(e.vx * e.vx + e.vz * e.vz)
	s.acc_f = e.ax * fx + e.az * fz
	s.acc_s = e.ax * fz - e.az * fx
	s.vx = e.vx
	s.vz = e.vz
	s.ux = e.ux
	s.uz = e.uz
	s.rem = e.rem
	s.want = e.want
	s.clip = e.clip
	s.t = e.t
	s.upper = e.upper
	s.side = -1
	s.w = 0.0

## called once after every simulation step
func capture(p: SimP, m: SimMatch, thrower) -> void:
	var s: Snap = _next()
	var B: SimBall = m.ball
	if p.jx != 0.0 or p.jz != 0.0:
		an.shove += Vector2(p.jx, p.jz)
		p.jx = 0.0
		p.jz = 0.0
	var act = p.act
	s.x = p.x
	s.y = p.y
	s.z = p.z
	s.h = p.h
	s.sp = sqrt(p.vx * p.vx + p.vz * p.vz)
	var fx: float = sin(p.h)
	var fz: float = cos(p.h)
	s.acc_f = p.ax * fx + p.az * fz
	s.acc_s = p.ax * fz - p.az * fx
	_action(p, m, s)
	s.side = -1
	s.w = 0.0
	s.reach = false
	s.ball_hands = m.held == p
	if thrower == p:
		s.ball_hands = true
		if act == null:
			_clip(s, "gkhold", m.time, false, true)
	s.hide = p.off
	var bx: float = B.px - p.x
	var bz: float = B.pz - p.z
	var d: float = sqrt(bx * bx + bz * bz)
	if act != null and act.get("spec") != null and act.k in ["pass", "shot", "drive", "cross", "volley"]:
		var x: float = (act.t - act.hit) / 0.075
		s.w = exp(-x * x) * (0.8 if act.t > act.hit else 1.0)
		s.side = 0 if act.get("foot") == "L" else 1
	elif act != null and act.k == "poke":
		var x: float = (act.t - act.hit) / 0.08
		s.w = exp(-x * x) * 0.8
		s.side = 0 if act.get("foot") == "L" else 1
	elif m.owner == p and act == null and B.py < 0.5 and d < 0.95:
		# standing over a resting ball the foot stays down
		s.w = 0.75 * smoothstep(0.12, 0.0, absf(p.nextTouch - 0.01)) * smoothstep(0.5, 1.3, maxf(s.sp, sqrt(B.vx * B.vx + B.vz * B.vz)))
		var lat: float = bx * fz - bz * fx
		s.side = 0 if lat > 0.03 else (1 if lat < -0.03 else (0 if p.def.foot == "L" else 1))
	if act != null and d < 2.3 and not s.ball_hands:
		if act.k == "dive":
			s.reach = true
			s.w = smoothstep(0.1, 0.3, act.t) * smoothstep(0.75, 0.5, act.t)
		elif act.k == "gkcatch":
			s.reach = true
			s.w = 0.9 * smoothstep(0.5, 0.2, act.t)
	var has: int = m.owner.team if m.owner else (m.held.team if m.held else -1)
	s.low = m.phase == "play" and ((m.held != p and d < 38.0) if p.gk else (p.face != null and has >= 0 and has != p.team and d < 8.0 and s.sp < 4.8))
	s.vx = p.vx
	s.vz = p.vz
	s.ux = p.ux
	s.uz = p.uz
	s.rem = p.rem
	s.want = p.want

## nobody runs fast with the hips square to the ball: they turn into the run, eyes and chest stay on the play
static func _hips(h_: float, vx: float, vz: float, low: bool) -> float:
	var d: float = wrapf(atan2(vx, vz) - h_, -PI, PI)
	return d * 0.88 * smoothstep(2.2 if low else 1.2, 3.8 if low else 2.6, sqrt(vx * vx + vz * vz)) * smoothstep(3.0, 2.5, absf(d))

## pose between the two remembered steps (k 0..1); safe to run for many people at the same time
func pose(k: float, ball: Vector3, dt: float) -> void:
	var A: Snap = a
	var B: Snap = b
	if B.hide:
		return
	var far: bool = absf(A.x - B.x) + absf(A.z - B.z) > 1.5
	var u: float = 1.0 if far else k
	var S: float = an.scale
	pos = Vector3(lerpf(A.x, B.x, u), lerpf(A.y, B.y, k), lerpf(A.z, B.z, u))
	var h0: float = A.h + wrapf(B.h - A.h, -PI, PI) * u
	var full: bool = B.clip != "" and not B.upper
	var hip: float = 0.0 if full else _hips(h0, B.vx, B.vz, B.low)
	if far:
		an.reset()
	h = an.turn_to(h0 + hip, dt, full)
	an.at_x = pos.x
	an.at_z = pos.z
	an.at_h = h
	an.speed = lerpf(A.sp, B.sp, u)
	an.acc_f = B.acc_f
	an.acc_s = B.acc_s
	an.plan_vx = lerpf(A.vx, B.vx, u)
	an.plan_vz = lerpf(A.vz, B.vz, u)
	an.plan_ux = B.ux
	an.plan_uz = B.uz
	an.plan_rem = B.rem
	an.plan_want = B.want + (_hips(B.want, B.ux, B.uz, B.low) if hip != 0.0 else 0.0)
	an.plan_low = B.low
	if B.clip != "":
		var c: Clips.Clip = clips[B.clip]
		an.act = c
		an.act_upper = B.upper
		an.act_t = lerpf(A.t, B.t, u) if A.clip == B.clip and B.t >= A.t else B.t
		if not c.loop:
			an.act_t = minf(an.act_t, c.dur - 0.001)
	else:
		an.act = null
		an.act_upper = false
	var cs: float = cos(h)
	var sn: float = sin(h)
	var dx: float = ball.x - pos.x
	var dz: float = ball.z - pos.z
	var l := Vector3((dx * cs - dz * sn) / S, (ball.y - pos.y) / S, (dx * sn + dz * cs) / S)
	an.look = Vector3(l.x, maxf(0.3, l.y), l.z)
	an.strike_w = 0.0
	an.hands_w = 0.0
	if B.w > 0.02:
		if B.reach:
			an.hands = Vector3(l.x, clampf(l.y, 0.12, 2.6), l.z - 0.05)
			an.hands_w = B.w * 0.85
		elif B.side >= 0 and l.x * l.x + l.z * l.z < 1.56:
			an.strike_side = B.side
			an.strike = Vector3(l.x + (0.03 if B.side == 0 else -0.03), clampf(l.y, 0.09, 1.1) + 0.01, l.z - 0.2)
			an.strike_w = B.w * 0.9
	an.update(dt)
	if limbs.is_empty():
		limbs.resize(CAPS.size() * 7)
	var i: int = 0
	for c in CAPS:
		for q in 2:
			var v: Vector3 = an.P[c[q]] * S
			limbs[i] = pos.x + v.x * cs + v.z * sn
			limbs[i + 1] = pos.y + v.y
			limbs[i + 2] = pos.z - v.x * sn + v.z * cs
			i += 3
		limbs[i] = c[2]
		i += 1
