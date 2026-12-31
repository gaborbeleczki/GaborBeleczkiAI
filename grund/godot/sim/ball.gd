## Football flight and turf physics (SI units, x = length, y = up, z = width). Same model as src/sim/ball.ts, laid out for speed:
## the solver flies thousands of short steps for every shot.
## Constants follow wind-tunnel work on modern match balls (Asai et al. 2007, Goff & Carre 2009): drag drops sharply around
## 12-16 m/s, lift grows with the spin parameter r*w/v.
class_name SimBall
extends RefCounted

const R: float = 0.11
const MASS: float = 0.43
const G: float = 9.81
const K: float = 0.5 * 1.2 * (PI * R * R) / MASS
static var SURFACES: Dictionary = {
	"grass": { "restitution": 0.62, "friction": 0.5, "roll": 0.075 }, "wet": { "restitution": 0.56, "friction": 0.3, "roll": 0.058 }, "snow": { "restitution": 0.42, "friction": 0.42, "roll": 0.105 },
	"sand": { "restitution": 0.24, "friction": 0.7, "roll": 0.17 }, "concrete": { "restitution": 0.74, "friction": 0.55, "roll": 0.022 }, "dirt": { "restitution": 0.6, "friction": 0.55, "roll": 0.045 } }

var px: float = 0.0
var py: float = R
var pz: float = 0.0
var vx: float = 0.0
var vy: float = 0.0
var vz: float = 0.0
var wx: float = 0.0
var wy: float = 0.0
var wz: float = 0.0
var windx: float = 0.0
var windy: float = 0.0
var windz: float = 0.0
var inNet: float = 0.0
var knuckle: float = 0.0
var hit: Dictionary = { "kind": "", "speed": 0.0, "solid": null, "bar": false }
var surface: Dictionary = SURFACES.grass:
	set(v):
		surface = v
		_rest = v.restitution
		_fric = v.friction
		_roll = v.roll
var _rest: float = 0.62
var _fric: float = 0.5
var _roll: float = 0.075
var _t: float = 0.0
var _was: bool = false
var speed: float:
	get:
		return sqrt(vx * vx + vy * vy + vz * vz)

func vec_p() -> Dictionary: return { "x": px, "y": py, "z": pz }
func vec_v() -> Dictionary: return { "x": vx, "y": vy, "z": vz }
func vec_w() -> Dictionary: return { "x": wx, "y": wy, "z": wz }
func vec_wind() -> Dictionary: return { "x": windx, "y": windy, "z": windz }
func put_p(q) -> void:
	px = q.x
	py = q.y
	pz = q.z
func put_v(q) -> void:
	vx = q.x
	vy = q.y
	vz = q.z
func put_w(q) -> void:
	wx = q.x
	wy = q.y
	wz = q.z
func put_wind(q) -> void:
	windx = q.x
	windy = q.y
	windz = q.z

func place(x: float, z: float, y: float = R) -> void:
	px = x
	py = y
	pz = z
	vx = 0.0
	vy = 0.0
	vz = 0.0
	wx = 0.0
	wy = 0.0
	wz = 0.0
	inNet = 0.0
	knuckle = 0.0

func copyFrom(b: SimBall) -> void:
	px = b.px
	py = b.py
	pz = b.pz
	vx = b.vx
	vy = b.vy
	vz = b.vz
	wx = b.wx
	wy = b.wy
	wz = b.wz
	windx = b.windx
	windy = b.windy
	windz = b.windz
	if not is_same(surface, b.surface):
		surface = b.surface

func step(dt: float, sub: int, bounds = null) -> void:
	hit.kind = ""
	hit.solid = null
	hit.bar = false
	var h: float = dt / sub
	for i in sub:
		_sub(h)
		if bounds != null:
			_collide(bounds, h)

func _sub(h: float) -> void:
	_t += h
	var grounded: bool = py <= R + 0.004 and absf(vy) < 0.35
	# aerodynamics relative to the wind
	var ax: float = vx - windx
	var az: float = vz - windz
	var s: float = sqrt(ax * ax + vy * vy + az * az)
	if s > 0.05:
		var ay: float = vy
		var kd: float = K * (0.19 + 0.26 / (1.0 + exp((s - 13.5) / 1.6))) * s * h
		vx -= ax * kd
		vy -= ay * kd
		vz -= az * kd
		var ws: float = sqrt(wx * wx + wy * wy + wz * wz)
		if ws > 0.5 and not grounded: # Magnus: F = 1/2 rho A Cl v^2 (w x v)/|w x v|
			var cx: float = wy * az - wz * ay
			var cy: float = wz * ax - wx * az
			var cz: float = wx * ay - wy * ax
			var cl: float = sqrt(cx * cx + cy * cy + cz * cz)
			if cl > 1e-6:
				var f: float = K * 0.36 * (1.0 - exp(-3.4 * ((R * ws) / s))) * s * s * h / cl
				vx += cx * f
				vy += cy * f
				vz += cz * f
		if knuckle > 0.0 and s > 14.0 and ws < 8.0: # almost no spin at high speed: seam-driven knuckling
			var k: float = knuckle * h * minf(1.0, (s - 14.0) / 8.0)
			vz += sin(_t * 9.1 + 1.3) * k * 7.0
			vy += sin(_t * 7.3) * k * 4.0
	var sd: float = exp(-(1.5 if grounded else 0.12) * h)
	wx *= sd
	wy *= sd
	wz *= sd
	if grounded:
		py = R
		vy = 0.0
		var gs: float = sqrt(vx * vx + vz * vz)
		# slip at the contact point, converts to rolling
		var sx: float = vx + wz * R
		var sz: float = vz - wx * R
		var sl: float = sqrt(sx * sx + sz * sz)
		if sl > 0.12:
			var f: float = minf(_fric * G * h, sl * 0.2857)
			var ux: float = sx / sl
			var uz: float = sz / sl
			vx -= ux * f
			vz -= uz * f
			wz -= (ux * f * 2.5) / R
			wx += (uz * f * 2.5) / R
		else:
			wz = -vx / R
			wx = vz / R
		if gs > 0.0:
			var k: float = (gs - minf(gs, _roll * G * (1.0 + gs * 0.02) * h)) / gs
			vx *= k
			vz *= k
		if gs < 0.05:
			vx = 0.0
			vz = 0.0
			wx = 0.0
			wz = 0.0
	else:
		vy -= G * h
	px += vx * h
	py += vy * h
	pz += vz * h
	if py < R and vy < 0.0:
		var vn: float = -vy
		py = R
		var e: float = 0.0 if vn < 0.55 else _rest * (1.0 - clampf((vn - 4.0) * 0.012, 0.0, 0.16))
		# sliding or gripping contact (Garwin) with a thin-shell inertia of 2/3 m r^2
		var sx: float = vx + wz * R
		var sz: float = vz - wx * R
		var sl: float = sqrt(sx * sx + sz * sz)
		if sl > 1e-4:
			var j: float = minf(_fric * (1.0 + e) * vn, sl * 0.4)
			var ux: float = sx / sl
			var uz: float = sz / sl
			vx -= ux * j
			vz -= uz * j
			wz -= (ux * j * 1.5) / R
			wx += (uz * j * 1.5) / R
		vy = vn * e
		if vn > 0.9:
			_note("bounce", vn)

func _note(kind: String, sp: float) -> void:
	if hit.kind == "" or hit.kind == "bounce":
		hit.kind = kind
		hit.speed = sp

## reflect from a surface with outward normal n and penetration d; returns the impact speed
func bounceOff(nx: float, ny: float, nz: float, d: float, e: float) -> float:
	px += nx * d
	py += ny * d
	pz += nz * d
	var vn: float = vx * nx + vy * ny + vz * nz
	if vn < 0.0:
		var k: float = (1.0 + e) * vn
		vx -= nx * k
		vy -= ny * k
		vz -= nz * k
		return -vn
	return 0.0

func _soft(h: float, pen: float, nx: float, ny: float, nz: float) -> void:
	if pen <= 0.0:
		return
	var vn: float = vx * nx + vy * ny + vz * nz
	if inNet == 0.0:
		_note("net", speed)
	inNet = 1.0
	var a: float = (minf(pen, 0.8) * 45.0 - minf(vn, 0.0) * 30.0) * h
	var k: float = exp(-7.0 * h)
	vx = vx * k + nx * a
	vy = vy * k + ny * a
	vz = vz * k + nz * a

func _collide(b: Dictionary, h: float) -> void:
	for g in b.goals:
		var gx: float = g.x
		var s: float = signf(gx)
		var dx: float = (px - gx) * s
		if dx < -0.6:
			continue
		var depth: float = g.depth
		var hw: float = g.halfW
		var gh: float = g.h
		if dx > depth + 1.0 or absf(pz) > hw + 1.0 or py > gh + 1.0:
			continue
		var rr: float = R + 0.06
		for side in [-1.0, 1.0]: # posts
			var ex: float = px - (gx + s * 0.06)
			var ez: float = pz - side * (hw + 0.06)
			var d: float = sqrt(ex * ex + ez * ez)
			if d < rr and py < gh + 0.06 and d > 1e-5:
				var vn: float = bounceOff(ex / d, 0.0, ez / d, rr - d, 0.62)
				if vn > 0.8:
					_note("post", vn)
		var bx: float = px - (gx + s * 0.06)
		var by: float = py - (gh + 0.06)
		var bd: float = sqrt(bx * bx + by * by)
		if bd < rr and absf(pz) < hw + 0.06 and bd > 1e-5:
			var vn: float = bounceOff(bx / bd, by / bd, 0.0, rr - bd, 0.62)
			if vn > 0.8:
				_note("post", vn)
				hit.bar = true
		# the net: a soft box behind the line that swallows energy from either side
		var top: float = gh - maxf(0.0, dx - 0.9) * 0.55
		if dx > 0.1 and dx < depth + 0.25 and absf(pz) < hw + 0.2 and py < top + 0.2:
			var dir: float = 1.0 if _was else -1.0 # decided by the side the ball came from
			_soft(h, (dx - (depth - 0.35)) * dir, -s * dir, 0.0, 0.0)
			_soft(h, (absf(pz) - (hw - 0.12)) * dir, 0.0, 0.0, -signf(pz) * dir)
			if _was:
				_soft(h, py - (top - 0.12), 0.0, -1.0, 0.0)
		_was = (_was or (dx < 0.45 and absf(pz) < hw and py < gh)) if dx > 0.05 and dx < depth + 0.6 and absf(pz) < hw + 0.4 and py < gh + 0.4 else false
	var set_ = b.get("solids")
	if set_ != null:
		_obstacles(set_)
	var walled: bool = b.get("walls") != null
	var wl = b.walls if walled else b.get("boards")
	if wl != null and py < wl.h:
		var e: float = 0.6 if walled else 0.35
		if absf(pz) > wl.z - R and absf(pz) < wl.z + 0.5:
			var vn: float = bounceOff(0.0, 0.0, -signf(pz), absf(pz) - (wl.z - R), e)
			if vn > 1.0:
				_note("wall", vn)
		if absf(px) > wl.x - R and absf(px) < wl.x + 0.5 and not _in_goal(b.goals):
			var vn: float = bounceOff(-signf(px), 0.0, 0.0, absf(px) - (wl.x - R), e)
			if vn > 1.0:
				_note("wall", vn)

func _obstacles(set_: SolidSet) -> void:
	for q: SolidSet.Solid in set_.near(px, pz):
		if q.off or py > q.y1 + R or py < q.y0 - R:
			continue
		var dx: float = px - q.x
		var dz: float = pz - q.z
		var n := Vector3.ZERO
		var d: float
		if q.r > 0.0:
			var l: float = sqrt(dx * dx + dz * dz)
			d = q.r + R - l
			if d <= 0.0:
				continue
			n = Vector3(dx / l, 0, dz / l) if l > 1e-5 else Vector3.RIGHT
		else:
			var lx: float = dx * q.c - dz * q.n
			var lz: float = dx * q.n + dz * q.c
			var ex: float = q.hx + R - absf(lx)
			var ez: float = q.hz + R - absf(lz)
			if ex <= 0.0 or ez <= 0.0:
				continue
			if ex < ez:
				var s: float = 1.0 if lx >= 0.0 else -1.0
				n = Vector3(s * q.c, 0, -s * q.n)
				d = ex
			else:
				var s: float = 1.0 if lz >= 0.0 else -1.0
				n = Vector3(s * q.n, 0, s * q.c)
				d = ez
		var top: float = q.y1 + R - py
		var bot: float = py - (q.y0 - R)
		if top < d and top < 0.3 and vy <= 0.0: # it lands on top of it
			n = Vector3.UP
			d = top
		elif bot < d and q.y0 > R * 2.0 and bot < 0.3 and vy > 0.0:
			n = Vector3.DOWN
			d = bot
		var vn: float = bounceOff(n.x, n.y, n.z, d, q.e)
		if vn > 0.6:
			_note("wall", vn)
			hit.solid = q

func _in_goal(goals: Array) -> bool:
	for g in goals:
		if absf(pz) < g.halfW + 0.12 and py < g.h + 0.12 and signf(g.x) == signf(px):
			return true
	return false

# ---------- kick solvers: find the launch that reaches a target in the real flight model
static var _probe: SimBall = SimBall.new()

static func dragCoef(v: float) -> float:
	return 0.19 + 0.26 / (1.0 + exp((v - 13.5) / 1.6))

static func liftCoef(s: float) -> float:
	return 0.36 * (1.0 - exp(-3.4 * s))

## ground pass: launch speed needed to roll `d` metres and arrive at `va` m/s, with travel time
static func groundSpeed(d: float, va: float, s: Dictionary) -> Dictionary:
	var v: float = va
	var x: float = 0.0
	var t: float = 0.0
	var h: float = 1.0 / 60.0
	var rg: float = s.roll * G
	while x < d and t < 6.0: # integrate backwards in time from the arrival speed
		v += (rg * (1.0 + v * 0.02) + K * (0.19 + 0.26 / (1.0 + exp((v - 13.5) / 1.6))) * v * v) * h
		x += v * h
		t += h
	return { "v": v * 1.02, "t": t }

static func _launch(b: SimBall, from: Dictionary, l: Dictionary, surf: Dictionary, wind_: Dictionary) -> void:
	b.place(from.x, from.z, from.y)
	b.vx = l.vx
	b.vy = l.vy
	b.vz = l.vz
	b.wx = l.wx
	b.wy = l.wy
	b.wz = l.wz
	b.surface = surf
	b.windx = wind_.x
	b.windz = wind_.z

## simulate a launch; calls back every 1/60 s until it returns true
static func fly(from: Dictionary, l: Dictionary, surf: Dictionary, wind_: Dictionary, cb: Callable, longest: float = 5.0) -> void:
	_launch(_probe, from, l, surf, wind_)
	var t: float = 0.0
	while t < longest:
		_probe.step(1.0 / 60.0, 2)
		if cb.call(_probe, t + 1.0 / 60.0):
			return
		t += 1.0 / 60.0

## Lofted or driven kick through a target point. `speed` fixes the pace, or leave it out with `loft` (radians) to fix the angle.
## spin: side = curl (+ bends to the kicker's right), top = topspin(+)/backspin(-), in rad/s.
static func solveKick(from: Dictionary, to: Dictionary, o: Dictionary, surf: Dictionary, wind_: Dictionary) -> Dictionary:
	var ddx: float = to.x - from.x
	var ddz: float = to.z - from.z
	var d: float = sqrt(ddx * ddx + ddz * ddz)
	if d == 0.0:
		d = 0.01
	var az0: float = atan2(ddz, ddx)
	var az: float = az0
	var loft = o.get("loft")
	var fixed: bool = true if o.get("speed") else false
	var el: float = loft if loft != null else 0.15
	var v: float = o.speed if fixed else sqrt((G * d) / maxf(0.2, sin(2.0 * (loft if loft != null else 0.6)))) * 1.12
	var side: float = JS.nn(o.get("side"), 0.0)
	var top: float = JS.nn(o.get("top"), 0.0)
	var l: Dictionary = {}
	var ux: float = cos(az0)
	var uz: float = sin(az0)
	var fx0: float = from.x
	var fz0: float = from.z
	var b: SimBall = _probe
	var h: float = 1.0 / 120.0
	for i in 9:
		var c: float = cos(el)
		var dx: float = cos(az)
		var dz: float = sin(az)
		l = { "vx": v * c * dx, "vy": v * sin(el), "vz": v * c * dz, "wx": dz * top, "wy": -side, "wz": -dx * top, "t": 0.0 }
		var hy: float = 0.0
		var hoff: float = 0.0
		var ht: float = 0.0
		var reach: float = 0.0
		_launch(b, from, l, surf, wind_)
		var t: float = 0.0
		while t < 5.0:
			b.hit.kind = ""
			b._sub(h)
			b._sub(h)
			t += 1.0 / 60.0
			var fx: float = b.px - fx0
			var fz: float = b.pz - fz0
			reach = fx * ux + fz * uz
			ht = t
			if reach > d:
				hy = b.py
				hoff = -fx * uz + fz * ux
				break
			if t > 0.1 and b.py < 0.2 and b.hit.kind == "bounce":
				hy = -(d - reach) * 0.6
				hoff = -fx * uz + fz * ux
				break
		l.t = ht
		var ey: float = to.y - hy
		if absf(ey) < 0.05 and absf(hoff) < 0.05:
			break
		az -= atan2(hoff, maxf(reach, 1.0)) * 0.95
		if fixed:
			el = clampf(el + atan2(ey, d) * 0.85, -0.05, 1.25)
		else:
			v = clampf(v * (1.0 + clampf(ey / d, -0.3, 0.3) * 0.75), 3.0, 40.0)
	return l
