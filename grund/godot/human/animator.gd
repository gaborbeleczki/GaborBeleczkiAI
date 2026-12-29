## Turns velocity, facing and actions of one person into a full skeleton pose: motion matching for the legs, recorded actions
## on top, planted feet, eyes on the ball, the striking foot led to the ball. Each person has his own, so many can run in parallel.
class_name Animator
extends RefCounted

const NB: int = 21
const LOOSE: Dictionary = { "slide": 1, "divehigh": 1, "divelow": 1, "tumble": 1, "fallback": 1, "kneeslide": 1, "leap": 1, "jump": 1, "header": 1 }
const LEG: Array = [[9, 10, 11, 12], [17, 18, 19, 20]]
const ARM: Array = [[5, 6, 7, 8], [13, 14, 15, 16]]

class Foot:
	var on: bool = false
	var wait: bool = false
	var x: float = 0.0
	var z: float = 0.0
	var yaw: float = 0.0
	var ox: float = 0.0
	var oz: float = 0.0
	var oy: float = 0.0
	var vx: float = 0.0
	var vz: float = 0.0
	var step: float = 0.0
	var fx: float = 0.0
	var fz: float = 0.0
	var dur: float = 0.2
	var rest: float = 0.0
	var tw: float = 0.0

# ---- what the match asks for, written before update()
var at_x: float = 0.0
var at_z: float = 0.0
var at_h: float = 0.0
var speed: float = 0.0
var acc_f: float = 0.0
var acc_s: float = 0.0
var plan_vx: float = 0.0
var plan_vz: float = 0.0
var plan_ux: float = 0.0
var plan_uz: float = 0.0
var plan_rem: float = 99.0
var plan_want: float = 0.0
var plan_low: bool = false
var stance: int = Moves.IDLE
var act: Clips.Clip = null
var act_t: float = 0.0
var act_upper: bool = false
var look := Vector3(0, 1.6, 9)
## goal of the striking foot in model space, weight 0 = none
var strike_side: int = 0
var strike := Vector3.ZERO
var strike_w: float = 0.0
var hands := Vector3.ZERO
var hands_w: float = 0.0
## a push from another body (world x, z); the upper body gives way and springs back
var shove := Vector2.ZERO
# ---- result
var mats: Array[Transform3D] = []
var P := PackedVector3Array()
var G: Array[Quaternion] = []

var rig: Rig
var moves: Moves
var joints: PackedVector3Array
var off := PackedVector3Array() ## bone offsets from the parent, for this very body
var scale: float = 1.0
var hv: float = 0.0
var q: Array[Quaternion] = []
var root := Vector3.ZERO
var _fresh: bool = true
var _pos: float = 0.0
var _timer: float = 0.0
var _still: float = 9.0
var _rate: float = 1.0
var _standing: int = 0
var _warp: float = 0.0
var _want := PackedFloat32Array()
var _wish: Array[float] = [0.0, 0.0, 0.0, 0.0, 0.0, 0.0]
var _toe: Array[Vector3] = [Vector3.ZERO, Vector3.ZERO, Vector3.ZERO, Vector3.ZERO]
var _hw: float = 0.0
var _act_w: float = 0.0
var _last: Clips.Clip = null
var _last_upper: bool = false
var _yaw: float = 0.0
var _pitch: float = 0.0
var _lean_f: float = 0.0
var _lean_s: float = 0.0
var _sway := Vector2.ZERO
var _sway_v := Vector2.ZERO
var _q1: Array[Quaternion] = []
var _q2: Array[Quaternion] = []
var _r1 := Vector3.ZERO
var _r2 := Vector3.ZERO
var _dt1: float = 1.0 / 60.0
var _age: int = 0
var _live: bool = false
var _hl: float = 0.1
var _ox := PackedVector3Array()
var _ov := PackedVector3Array()
var _feet: Array[Foot] = [Foot.new(), Foot.new()]
var _drop: float = 0.0
var _lx: float = 0.0
var _lz: float = 0.0
var _rng := RandomNumberGenerator.new()

func _init(rig_: Rig, moves_: Moves, joints_: PackedVector3Array, scale_: float, seed_: int) -> void:
	rig = rig_
	moves = moves_
	joints = joints_
	scale = scale_
	_rng.seed = seed_
	for i in NB:
		q.append(Quaternion.IDENTITY)
		_q1.append(Quaternion.IDENTITY)
		_q2.append(Quaternion.IDENTITY)
		G.append(Quaternion.IDENTITY)
		mats.append(Transform3D.IDENTITY)
		off.append(joints[i] - joints[rig.parents[i]] if i else Vector3.ZERO)
	P.resize(NB)
	_ox.resize(NB + 1)
	_ov.resize(NB + 1)
	_want.resize(Moves.D)
	_timer = _rng.randf() * 0.1

static func ang(a: float, b: float) -> float:
	return wrapf(b - a, -PI, PI)

static func damp(a: float, b: float, k: float, dt: float) -> float:
	return a + (b - a) * (1.0 - exp(-k * dt))

## forget the past (after a cut or a substitution)
func reset() -> void:
	_fresh = true

## heading the body really shows: people cannot spin on the spot like a compass needle
func turn_to(h: float, dt: float, quick: bool) -> float:
	if _fresh or absf(ang(hv, h)) > 2.9:
		hv = h
		_hw = 0.0
		return h
	var y: float = 1.3863 / (0.045 if quick else 0.085)
	var x: float = ang(h, hv)
	var j: float = _hw + x * y
	var e: float = exp(-y * dt)
	hv = wrapf(h + e * (x + j * dt), -PI, PI)
	_hw = e * (_hw - j * y * dt)
	return hv

## picks the library moment that continues this pose towards where the player is going; true when it jumped
func _match(dt: float, busy: bool) -> bool:
	var M: Moves = moves
	var cs: float = cos(at_h)
	var sn: float = sin(at_h)
	var S: float = scale
	var w: Array[float] = _wish
	# players change their mind ten times a second; legs do not
	var ka: float = 1.0 if _fresh else 1.0 - exp(-dt / 0.05)
	var kb: float = 1.0 if _fresh else 1.0 - exp(-dt / 0.09)
	w[0] += (plan_vx - w[0]) * ka
	w[1] += (plan_vz - w[1]) * ka
	w[2] += (plan_ux - w[2]) * kb
	w[3] += (plan_uz - w[3]) * kb
	w[4] = plan_want if _fresh else w[4] + ang(w[4], plan_want) * kb
	w[5] += (minf(plan_rem, 30.0) - w[5]) * kb
	var c1: float = minf(1.0, 7.7 * S / maxf(1.0, sqrt(w[0] * w[0] + w[1] * w[1]))) / S
	var c2: float = minf(1.0, 7.7 * S / maxf(1.0, sqrt(w[2] * w[2] + w[3] * w[3]))) / S
	var vx: float = (w[0] * cs - w[1] * sn) * c1
	var vz: float = (w[0] * sn + w[1] * cs) * c1
	var ux: float = (w[2] * cs - w[3] * sn) * c2
	var uz: float = (w[2] * sn + w[3] * cs) * c2
	var sp: float = sqrt(vx * vx + vz * vz)
	var us: float = 0.0 if w[5] < 0.2 else sqrt(ux * ux + uz * uz)
	_still = _still + dt if sp < 0.22 and us < 0.2 else 0.0
	var i: int = int(_pos)
	var jumped: bool = false
	var mv: Vector3 = M.v[i]
	if _still > 0.0 and (_fresh or _still > 0.3 or sqrt(mv.x * mv.x + mv.y * mv.y) < 0.12 or (_standing and _standing != stance)):
		if _standing != stance: # stand still in the pose whose feet are closest to where they are
			var best: float = 1e9
			var to: int = 0
			for s in M.stand[stance]:
				for k in range(0, s[1], 3):
					var o: int = (s[0] + k) * Moves.D
					var e: float = (M.f[o] / M.w[0] - _toe[0].x) ** 2 + (M.f[o + 2] / M.w[2] - _toe[0].z) ** 2 + (M.f[o + 3] / M.w[3] - _toe[1].x) ** 2 + (M.f[o + 5] / M.w[5] - _toe[1].z) ** 2 + _rng.randf() * 0.004
					if e < best:
						best = e
						to = s[0] + k
			_pos = to + _rng.randf() * 0.9
			_standing = stance
			jumped = true
		_rate = 1.0
		_warp = damp(_warp, 0.0, 8.0, dt)
	else:
		_timer -= dt
		if _timer <= 0.0 or M.left[i] < 5 or _standing > 0 or busy:
			_timer = 0.1 + _rng.randf() * 0.03
			var Q: PackedFloat32Array = _want
			var W: PackedFloat32Array = M.w
			var cut: bool = _standing > 0 or busy or _fresh
			if cut:
				for k in 4:
					Q[k * 3] = _toe[k].x * W[k * 3]
					Q[k * 3 + 1] = _toe[k].y * W[k * 3 + 1]
					Q[k * 3 + 2] = _toe[k].z * W[k * 3 + 2]
			else:
				var o: int = i * Moves.D
				for j in 12:
					Q[j] = M.f[o + j]
			Q[12] = vx
			Q[13] = vz
			Q = Moves.predict(vx, vz, ux, uz, 99.0 if plan_rem > 90.0 else w[5] / S, ang(at_h, w[4]), _hw, Q)
			for j in range(12, Moves.D):
				Q[j] *= W[j]
			_want = Q
			var low: float = 0.7 if plan_low else 0.0
			var cur: float = 1e9 if cut or not M.ok[i] else M.cost(i, Q, low)
			var r: Vector2 = M.search(Q, low, cur * 0.82 - 0.03 if cur < 1e9 else 1e9)
			if r.x >= 0.0 and (cur == 1e9 or absf(r.x - i) > 3.0):
				_pos = r.x
				jumped = true
				_standing = 0
		mv = M.v[int(_pos)]
		var dv: float = sqrt(mv.x * mv.x + mv.y * mv.y)
		_rate = damp(_rate, clampf(sqrt(w[0] * w[0] + w[1] * w[1]) / S / dv, 0.72, 1.3) if dv > 0.4 and sp > 0.3 else 1.0, 1000.0 if jumped else 14.0, dt)
		_warp = damp(_warp, clampf(ang(atan2(mv.x, mv.y), atan2(vx, vz)), -0.7, 0.7) if dv > 0.7 and sp > 0.6 else 0.0, 12.0, dt)
	if not jumped:
		_pos = _ahead(_pos, dt * Moves.FPS * _rate)
	return jumped

func _ahead(p: float, d: float) -> float:
	var i: int = int(p)
	var t: float = p - i + d
	while t >= 1.0:
		var n: int = moves.next[i]
		if n < 0:
			return i + 0.999
		i = n
		t -= 1.0
	return i + t

## the movement on its own plus the action on top, `d` seconds from now, before anything is smoothed
func _compose(d: float) -> void:
	var full: bool = act != null and not act_upper
	if not full:
		var M: Moves = moves
		var p: float = _ahead(_pos, d * Moves.FPS * _rate) if d > 0.0 else _pos
		var i: int = int(p)
		var t: float = p - i
		var b: int = M.next[i] if M.next[i] >= 0 else i
		var c: int = M.next[b] if M.next[b] >= 0 else b
		var a: int = M.prev[i]
		var A: int = a * NB
		var I: int = i * NB
		var B: int = b * NB
		var C: int = c * NB
		var mq: Array[Quaternion] = M.q
		for k in NB:
			q[k] = mq[I + k].spherical_cubic_interpolate(mq[B + k], mq[A + k], mq[C + k], t)
		root = M.r[i].cubic_interpolate(M.r[b], M.r[a], M.r[c], t)
	if act == null:
		return
	var cl: Clips.Clip = act
	var n: int = cl.n
	var x: float = (act_t + d) / cl.dur
	var fr: float = fposmod(x, 1.0) * n if cl.loop else clampf(x, 0.0, 1.0) * (n - 1)
	var f0: int = int(fr) % n
	var f1: int = (f0 + 1) % n if cl.loop else mini(f0 + 1, n - 1)
	var u: float = fr - floorf(fr)
	var o0: int = f0 * NB
	var o1: int = f1 * NB
	var cq: Array[Quaternion] = cl.q
	if act_upper:
		q[1] = q[1].slerp(cq[o0 + 1].slerp(cq[o1 + 1], u), 0.6)
		for k in [2, 3, 4, 5, 6, 7, 8, 13, 14, 15, 16]:
			q[k] = cq[o0 + k].slerp(cq[o1 + k], u)
	else:
		for k in NB:
			q[k] = cq[o0 + k].slerp(cq[o1 + k], u)
		root = cl.r[f0].lerp(cl.r[f1], u)
		if not cl.loop:
			root.x = 0.0
			root.z = 0.0

static func _log(a: Quaternion, b: Quaternion) -> Vector3:
	var d: Quaternion = a * b.inverse()
	if d.w < 0.0:
		d = -d
	var v := Vector3(d.x, d.y, d.z)
	var s: float = v.length()
	return v * (2.0 if s < 1e-5 else 2.0 * atan2(s, d.w) / s)

## carry pose and momentum of the old movement into the new one
func _hand_over(hl: float, dt: float) -> void:
	var q0: Array[Quaternion] = q.duplicate()
	var r0: Vector3 = root
	var e: float = 1.0 / 60.0
	_compose(e)
	var k: float = 1.0 / maxf(1e-3, _dt1)
	for i in NB:
		var vo: Vector3 = (_log(_q1[i], _q2[i]) * k).clampf(-14.0, 14.0)
		_ox[i] = _log(_q1[i], q0[i]) + vo * dt
		_ov[i] = (vo - _log(q[i], q0[i]) / e).clampf(-14.0, 14.0)
	var v: Vector3 = ((_r1 - _r2) * k).clampf(-2.0, 2.0)
	_ox[NB] = _r1 + v * dt - r0
	_ov[NB] = (v - (root - r0) / e).clampf(-2.0, 2.0)
	if _ox[NB].length() > 0.9:
		_ox[NB] = Vector3.ZERO
		_ov[NB] = Vector3.ZERO
	q = q0
	root = r0
	_hl = hl
	_live = true

func _settle(dt: float) -> void:
	if not _live:
		return
	var y: float = 1.3863 / _hl
	var e: float = exp(-y * dt)
	var big: float = 0.0
	for i in NB + 1:
		var x: Vector3 = _ox[i]
		var v: Vector3 = _ov[i]
		var j: Vector3 = v + x * y
		x = (x + j * dt) * e
		_ox[i] = x
		_ov[i] = (v - j * (y * dt)) * e
		var a: float = x.length()
		big = maxf(big, a)
		if i < NB and a > 1e-4:
			q[i] = Quaternion(x / a, a) * q[i]
	root += _ox[NB]
	if big < 1e-3:
		_live = false

func _fk(from: int, to: int) -> void:
	var par: PackedInt32Array = rig.parents
	if from == 0:
		G[0] = q[0]
		P[0] = Vector3(root.x, root.y + joints[0].y - rig.joints[0].y, root.z)
		from = 1
	for i in range(from, to):
		var p: int = par[i]
		var g: Quaternion = G[p]
		G[i] = g * q[i]
		P[i] = P[p] + g * off[i]

## apply a model-space rotation to bone b (children follow)
func _pre(b: int, r: Quaternion) -> void:
	q[b] = (G[rig.parents[b]].inverse() * r * G[b]).normalized()

func update(dt: float) -> void:
	var full: bool = act != null and not act_upper
	if absf(at_x - _lx) + absf(at_z - _lz) > 1.5:
		_fresh = true
	var jump: float = 0.0
	if full:
		_standing = 0
		_still = 0.0
	elif _match(dt, _last != null and not _last_upper):
		jump = 0.15 if _standing else 0.1
	if act != _last or act_upper != _last_upper:
		jump = 0.055 if full else 0.09
		_last = act
		_last_upper = act_upper
	_act_w = damp(_act_w, 1.0 if full else 0.0, 16.0, dt)
	_compose(0.0)
	if jump > 0.0 and not _fresh and _age > 1:
		_hand_over(jump, dt)
	if _fresh:
		_live = false
	_settle(dt)
	_age = 1 if _fresh else _age + 1
	var t: Array[Quaternion] = _q2
	_q2 = _q1
	_q1 = t
	for i in NB:
		_q1[i] = q[i]
	_r2 = _r1
	_r1 = root
	_dt1 = dt
	var twist: bool = not full and absf(_warp) > 0.01
	if twist: # hips turn into the running direction, the chest stays on the ball
		var r := Quaternion(Vector3.UP, _warp)
		q[0] = r * q[0]
		root = r * root
	# lean into turns and accelerations; captured movement already does most of it
	var w: float = 1.0 - _act_w
	_lean_s = damp(_lean_s, clampf(acc_s * 0.019, -0.34, 0.34) * w, 9.0, dt)
	_lean_f = damp(_lean_f, clampf(acc_f * 0.012, -0.2, 0.18) * w, 8.0, dt)
	if absf(_lean_s) + absf(_lean_f) > 0.004:
		q[0] = Quaternion(Vector3.BACK, -_lean_s) * Quaternion(Vector3.RIGHT, _lean_f) * q[0]
	_fk(0, NB)
	if twist:
		var r := Quaternion(Vector3.UP, -_warp * 0.5)
		_pre(1, r)
		_fk(1, 3)
		_pre(2, r)
		_fk(2, 9)
	_give(dt, w)
	_head(dt)
	_shoulders()
	_plant(dt, not full)
	_ik()
	_measure(dt)
	_finish()
	_fresh = false
	_lx = at_x
	_lz = at_z

func _give(dt: float, w: float) -> void:
	if shove != Vector2.ZERO:
		var c: float = cos(at_h)
		var s: float = sin(at_h)
		_sway_v += (Vector2(shove.x * c - shove.y * s, shove.x * s + shove.y * c) * 1.5).limit_length(3.4)
		shove = Vector2.ZERO
	var h: float = minf(dt, 0.033)
	_sway_v += (-_sway * 95.0 - _sway_v * 11.0) * h
	_sway += _sway_v * h
	var l: float = _sway.length()
	if l < 0.004:
		return
	var ax := Vector3(_sway.y / l, 0.0, -_sway.x / l)
	var g: float = minf(l, 0.42) * w
	_pre(1, Quaternion(ax, g * 0.55))
	_fk(1, 3)
	_pre(2, Quaternion(ax, g * 0.45))
	_fk(2, 9)

func _head(dt: float) -> void: # eyes on the ball
	var k: float = 1.0 - _act_w * 0.6
	var d: Vector3 = look - P[4]
	d.y -= 0.08
	var c: Vector3 = G[2] * Vector3.BACK
	var ty: float = ang(atan2(c.x, c.z), atan2(d.x, d.z))
	if absf(ty) > 2.3:
		ty = 0.0
	ty = clampf(ty, -1.25, 1.25) * k
	var h: Vector3 = G[4] * Vector3.BACK
	# the clip already nods the head: aim from there
	var nod: float = clampf(-atan2(h.y, sqrt(h.x * h.x + h.z * h.z)), -1.1, 0.6)
	var tp: float = clampf(clampf(-atan2(d.y, sqrt(d.x * d.x + d.z * d.z)), -0.5, 0.62) - nod * 0.95, -0.75, 0.62 + maxf(0.0, -nod) * 0.9) * k
	_yaw = damp(_yaw, ty, 7.0, dt)
	_pitch = damp(_pitch, tp, 7.0, dt)
	if absf(_yaw) + absf(_pitch) >= 0.01:
		var ax := Vector3(cos(_yaw * 0.8), 0.0, -sin(_yaw * 0.8))
		_pre(2, Quaternion(Vector3.UP, _yaw * 0.18) * Quaternion(ax, _pitch * 0.18))
		_pre(3, Quaternion(Vector3.UP, _yaw * 0.38) * Quaternion(ax, _pitch * 0.38))
		_pre(4, Quaternion(Vector3.UP, _yaw * 0.44) * Quaternion(ax, _pitch * 0.44))
	_fk(2, 9)
	_fk(13, 17)

## hanging arms let the collarbones drop, raised arms lift them; the arms themselves keep pointing where they did
func _shoulders() -> void:
	var up: Vector3 = G[2] * Vector3.UP
	var fw: Vector3 = G[2] * Vector3.BACK
	for s in 2:
		var b: Array = ARM[s]
		var r: float = 0.23 * smoothstep(0.35, 0.95, -(P[b[2]] - P[b[1]]).normalized().dot(up)) * (1.0 if s else -1.0)
		if absf(r) < 0.004:
			continue
		var ga: Quaternion = G[b[1]]
		_pre(b[0], Quaternion(fw, r))
		_fk(b[0], b[0] + 1)
		q[b[1]] = (G[b[0]].inverse() * ga).normalized()
		_fk(b[1], b[3] + 1)

## feet as they are right now, for the next look-up
func _measure(dt: float) -> void:
	var k: float = 1.0 / maxf(1e-3, dt)
	var c: float = cos(at_h)
	var s: float = sin(at_h)
	var vx: float = (plan_vx * c - plan_vz * s) / scale
	var vz: float = (plan_vx * s + plan_vz * c) / scale
	for f in 2:
		var p: Vector3 = P[LEG[f][3]]
		var v: Vector3 = ((p - _toe[f]) * k).clampf(-14.0, 14.0) + Vector3(vx + _hw * p.z, 0.0, vz - _hw * p.x)
		_toe[2 + f] = _toe[2 + f] * 0.4 + v * 0.6
		_toe[f] = p

## a foot that carries weight stays on its blade of grass; the body travels over it, and it steps when it is left behind
func _plant(dt: float, lib: bool) -> void:
	var S: float = scale
	var cs: float = cos(at_h)
	var sn: float = sin(at_h)
	var rest: float = joints[12].y
	var sp: float = speed
	var full: bool = not lib
	var loose: bool = full and LOOSE.has(act.name.trim_suffix("~"))
	var bits: int = 0
	if lib:
		var i: int = int(_pos)
		var k: int = int((_pos - i) * 4.0)
		var c: int = moves.c[i]
		bits = ((c >> k) & 1) | (((c >> (4 + k)) & 1) << 1)
	elif not loose:
		bits = act.steps[roundi(clampf(fmod(act_t / act.dur, 1.0) if act.loop else act_t / act.dur, 0.0, 1.0) * (act.n - 1))] if act.steps.size() else 0
	var need: float = 0.0
	var goal: Array[Vector3] = [Vector3.ZERO, Vector3.ZERO]
	var wt: Array[bool] = [false, false]
	var idt: float = 1.0 / maxf(dt, 1e-3)
	for f in 2:
		var F0: Foot = _feet[f]
		var b: Array = LEG[f]
		var T: Vector3 = P[b[3]]
		var wx: float = at_x + (T.x * cs + T.z * sn) * S
		var wz: float = at_z + (-T.x * sn + T.z * cs) * S
		var hit: bool = strike_w > 0.05 and strike_side == f
		var rvx: float = clampf((wx - F0.fx) * idt, -12.0, 12.0)
		var rvz: float = clampf((wz - F0.fz) * idt, -12.0, 12.0)
		var con: bool = not loose and not hit and (bits & (1 << f)) != 0 and T.y - rest < (0.075 if lib else 0.1)
		F0.fx = wx
		F0.fz = wz
		if _fresh:
			F0.on = con
			F0.wait = false
			F0.step = 0.0
			F0.ox = 0.0
			F0.oz = 0.0
			F0.oy = 0.0
			F0.vx = 0.0
			F0.vz = 0.0
			F0.x = wx
			F0.z = wz
			F0.yaw = at_h
		if not con:
			F0.wait = false
		var gx: float = wx
		var gz: float = wz
		var gy: float = maxf(0.0, T.y - rest)
		var lock: bool = false
		if F0.step > 0.0:
			F0.step += dt / F0.dur
			var s: float = minf(1.0, F0.step)
			var e: float = s * s * (3.0 - 2.0 * s)
			var ld: float = minf(0.13, 0.085 / maxf(sp, 0.1)) if sp > 0.15 else 0.0 # land a little ahead: the body is still on its way
			var ex: float = wx + plan_vx * ld
			var ez: float = wz + plan_vz * ld
			gx = F0.x + (ex - F0.x) * e
			gz = F0.z + (ez - F0.z) * e
			gy = maxf(gy, pow(maxf(0.0, sin(PI * s)), 1.5) * 0.05)
			if F0.step >= 1.0:
				F0.step = 0.0
				F0.ox = 0.0
				F0.oz = 0.0
				F0.vx = 0.0
				F0.vz = 0.0
				F0.on = con
				F0.x = ex
				F0.z = ez
				F0.yaw = at_h
				if not con:
					F0.ox = ex - wx
					F0.oz = ez - wz
		else:
			if F0.on:
				var d: float = sqrt((wx - F0.x) * (wx - F0.x) + (wz - F0.z) * (wz - F0.z))
				var go: bool = not con
				if con and sp < 1.3:
					F0.rest = F0.rest + dt if sp < 0.15 else 0.0
					if (d > (0.055 if F0.rest > 0.45 else 0.13) or absf(ang(F0.yaw, at_h)) > 0.6) and not (_feet[1 - f].step > 0.0):
						F0.step = 1e-3
						F0.dur = clampf(0.4 - sp * 0.14, 0.2, 0.36)
						F0.on = false
						F0.rest = 0.0
				elif con and d > 0.42 * S:
					go = true
					F0.wait = true
				if go:
					F0.on = false
					F0.ox = F0.x - wx
					F0.oz = F0.z - wz
					F0.vx = -rvx
					F0.vz = -rvz
			elif con and not F0.wait:
				F0.on = true
				F0.x = wx + F0.ox
				F0.z = wz + F0.oz
				F0.yaw = at_h
				F0.ox = 0.0
				F0.oz = 0.0
				F0.vx = 0.0
				F0.vz = 0.0
			if F0.on:
				gx = F0.x
				gz = F0.z
				gy = minf(gy, 0.004)
				lock = true
			elif F0.step > 0.0:
				gx = F0.x
				gz = F0.z
			else:
				var y: float = 26.0
				var e: float = exp(-y * dt)
				var jx: float = F0.vx + F0.ox * y
				var jz: float = F0.vz + F0.oz * y
				F0.ox = e * (F0.ox + jx * dt)
				F0.vx = e * (F0.vx - jx * y * dt)
				F0.oz = e * (F0.oz + jz * dt)
				F0.vz = e * (F0.vz - jz * y * dt)
				gx += F0.ox
				gz += F0.oz
		# height never jumps either, and a foot swinging through clears the grass
		var up: float = maxf(0.0, T.y - rest)
		var dy: float = gy - up
		if lock:
			F0.oy = damp(F0.oy, dy, 30.0, dt)
		elif F0.step > 0.0:
			F0.oy = dy
		else:
			F0.oy = damp(F0.oy, 0.0 if loose else maxf(0.0, 0.075 * smoothstep(0.9, 1.6, sqrt(rvx * rvx + rvz * rvz) / maxf(sp, 1.0)) * smoothstep(1.5, 4.0, sp) - up), 18.0, dt)
		var ty: float = maxf(rest, maxf(rest, T.y) + F0.oy)
		var mx: float = ((gx - at_x) * cs - (gz - at_z) * sn) / S
		var mz: float = ((gx - at_x) * sn + (gz - at_z) * cs) / S
		F0.tw = damp(F0.tw, clampf(ang(at_h, F0.yaw), -0.6, 0.6) if lock else 0.0, 25.0, dt)
		var A: Vector3 = P[b[2]]
		var rx: float = A.x - T.x
		var rz: float = A.z - T.z
		var c: float = cos(F0.tw)
		var n: float = sin(F0.tw)
		goal[f] = Vector3(mx + rx * c + rz * n, maxf(A.y - T.y + ty, joints[b[2]].y * 0.86), mz - rx * n + rz * c)
		wt[f] = not loose and goal[f].distance_squared_to(A) > 1e-8
		if wt[f] and lock:
			var hp: Vector3 = P[b[0]]
			var len: float = (off[b[1]].length() + off[b[2]].length()) * 0.995
			var dx: float = goal[f].x - hp.x
			var dz: float = goal[f].z - hp.z
			var r: float = len * len - dx * dx - dz * dz
			need = maxf(need, hp.y - goal[f].y - (sqrt(r) if r > 0.0 else 0.0))
	_drop = damp(_drop, clampf(need, 0.0, 0.13), 16.0 if need > _drop else 8.0, dt)
	if _drop > 0.001:
		root.y -= _drop
		for i in NB:
			P[i].y -= _drop
	for f in 2:
		if not wt[f] and (_drop < 0.001 or loose):
			continue
		var b: Array = LEG[f]
		if absf(_feet[f].tw) > 0.01:
			_pre(b[2], Quaternion(Vector3.UP, _feet[f].tw))
			_fk(b[2], b[3] + 1)
		_limb(b[0], b[1], b[2], b[3] + 1, goal[f], 1.0, true)

static func _between(a: Vector3, b: Vector3) -> Quaternion:
	var w: float = 1.0 + a.dot(b)
	if w < 1e-5:
		return Quaternion(Vector3.UP, PI)
	var c: Vector3 = a.cross(b)
	return Quaternion(c.x, c.y, c.z, w).normalized()

## two-bone IK: bring `end` to the goal with weight w, keeping the current bend plane and the direction of foot or hand
func _limb(up: int, lo: int, end: int, to: int, goal: Vector3, w: float, soft: bool) -> void:
	var a0: Vector3 = P[up]
	var k0: Vector3 = P[lo]
	var e0: Vector3 = P[end]
	var t: Vector3 = e0.lerp(goal, w)
	var a: float = (k0 - a0).length()
	var b: float = (e0 - k0).length()
	var fl: float = a + b - 0.002
	var s0: float = minf(fl - 1e-3, maxf(fl * 0.955, (e0 - a0).length()))
	var u: Vector3 = t - a0
	var d0: float = u.length()
	var d: float = s0 + (fl - s0) * (1.0 - exp(-(d0 - s0) / (fl - s0))) if d0 > s0 and soft else clampf(d0, absf(a - b) + 0.03, fl)
	u = u / d0 if d0 > 1e-6 else Vector3.DOWN
	var p: Vector3 = k0 - a0
	p -= u * p.dot(u)
	p = p.normalized() if p.length_squared() > 1e-6 else Vector3.BACK
	var ca: float = (a * a + d * d - b * b) / (2.0 * a * d)
	var sa: float = sqrt(maxf(0.0, 1.0 - ca * ca))
	var foot: Quaternion = G[end]
	_pre(up, _between((k0 - a0) / a, u * ca + p * sa))
	_fk(up, end + 1)
	_pre(lo, _between((P[end] - P[lo]).normalized(), (a0 + u * d - P[lo]).normalized()))
	_fk(lo, lo + 1)
	q[end] = (G[lo].inverse() * foot).normalized()
	_fk(end, to)

func _ik() -> void:
	if strike_w > 0.01:
		var b: Array = LEG[strike_side]
		_limb(b[0], b[1], b[2], b[3] + 1, Vector3(strike.x, maxf(0.06, strike.y), strike.z), strike_w, false)
	if hands_w > 0.01:
		_limb(6, 7, 8, 9, hands + Vector3(0.11, 0, 0), hands_w, false)
		_limb(14, 15, 16, 17, hands - Vector3(0.11, 0, 0), hands_w, false)
	# never sink into the turf
	var low: float = 0.0
	for b in LEG:
		low = minf(low, minf(P[b[2]].y - joints[11].y * 0.9, P[b[3]].y - joints[12].y))
	if low < 0.0:
		for i in NB:
			P[i].y -= low

func _finish() -> void: # skin matrices: scale * (R, P - R*J)
	for i in NB:
		var b := Basis(G[i])
		mats[i] = Transform3D(b * scale, (P[i] - b * joints[i]) * scale)
