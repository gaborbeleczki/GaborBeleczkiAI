## Obstacles of the open world: upright boxes (optionally turned) and cylinders, in buckets of 8 m,
## so that a ball in a big district only looks at its neighbours. Written by hand after src/sim/solids.ts.
class_name SolidSet
extends RefCounted

class Solid:
	var x: float
	var z: float
	var hx: float
	var hz: float
	var r: float ## 0 for a box
	var a: float
	var y0: float
	var y1: float
	var e: float = 0.55 ## bounciness
	var tag: String
	var off: bool = false
	var soft: bool = false ## people walk through
	var c: float = 1.0
	var n: float = 0.0
	func turn(a_: float) -> void:
		a = a_
		c = cos(a_)
		n = sin(a_)
	func inside(px: float, pz: float, m: float) -> bool:
		var dx: float = px - x
		var dz: float = pz - z
		if r > 0.0:
			return dx * dx + dz * dz < (r + m) * (r + m)
		return absf(dx * c - dz * n) < hx + m and absf(dx * n + dz * c) < hz + m

const S: float = 8.0
var all: Array[Solid] = []
var dyn: Array[Solid] = [] ## moving things: trams, buses, people
var _g: Dictionary = {}
const NONE: Array = []

static func box(x: float, z: float, w: float, d: float, h: float, tag: String = "", a: float = 0.0, e: float = 0.55) -> Solid:
	var s := Solid.new()
	s.x = x
	s.z = z
	s.hx = w / 2.0
	s.hz = d / 2.0
	s.y1 = h
	s.tag = tag
	s.e = e
	s.turn(a)
	return s

static func cyl(x: float, z: float, r: float, h: float, tag: String = "", e: float = 0.55) -> Solid:
	var s: Solid = box(x, z, r * 2.0, r * 2.0, h, tag, 0.0, e)
	s.r = r
	return s

func _cells(s: Solid) -> Array:
	var R: float = s.r if s.r > 0.0 else (Vector2(s.hx, s.hz).length() if s.a != 0.0 else 0.0)
	var rx: float = (R if R > 0.0 else s.hx) + 0.6
	var rz: float = (R if R > 0.0 else s.hz) + 0.6
	var out: Array = []
	for i in range(floori((s.x - rx) / S), floori((s.x + rx) / S) + 1):
		for j in range(floori((s.z - rz) / S), floori((s.z + rz) / S) + 1):
			out.append((i + 512) * 1024 + j + 512)
	return out

func add(s: Solid) -> Solid:
	all.append(s)
	for k in _cells(s):
		if _g.has(k):
			_g[k].append(s)
		else:
			_g[k] = [s]
	return s

func drop(l: Array) -> void:
	for s in l:
		s.off = true
		all.erase(s)
		dyn.erase(s)
		for k in _cells(s):
			if _g.has(k):
				_g[k].erase(s)

func near(x: float, z: float) -> Array:
	var l: Array = _g.get((floori(x / S) + 512) * 1024 + floori(z / S) + 512, NONE)
	return l + dyn if dyn.size() else l

## push a standing circle out of everything; p needs x, z, vx and vz; true if it touched something
func push(p, r: float, me: Solid = null) -> bool:
	var hit: bool = false
	for it in 2:
		for s: Solid in near(p.x, p.z):
			if s.off or s.soft or s == me or s.y0 > 1.5 or s.y1 < 0.3:
				continue
			var dx: float = p.x - s.x
			var dz: float = p.z - s.z
			var nx: float
			var nz: float
			var d: float
			if s.r > 0.0:
				var l: float = sqrt(dx * dx + dz * dz)
				if l >= s.r + r:
					continue
				nx = dx / l if l > 1e-4 else 1.0
				nz = dz / l if l > 1e-4 else 0.0
				d = s.r + r - l
			else:
				var lx: float = dx * s.c - dz * s.n
				var lz: float = dx * s.n + dz * s.c
				var ex: float = lx - clampf(lx, -s.hx, s.hx)
				var ez: float = lz - clampf(lz, -s.hz, s.hz)
				var l: float = sqrt(ex * ex + ez * ez)
				if l >= r:
					continue
				if l > 1e-5:
					ex /= l
					ez /= l
					d = r - l
				elif s.hx - absf(lx) < s.hz - absf(lz):
					d = s.hx - absf(lx) + r
					ex = 1.0 if lx >= 0.0 else -1.0
					ez = 0.0
				else:
					d = s.hz - absf(lz) + r
					ex = 0.0
					ez = 1.0 if lz >= 0.0 else -1.0
				nx = ex * s.c + ez * s.n
				nz = -ex * s.n + ez * s.c
			p.x += nx * d
			p.z += nz * d
			hit = true
			var v: float = p.vx * nx + p.vz * nz
			if v < 0.0:
				p.vx -= v * nx
				p.vz -= v * nz
	return hit

## distance along a ray until something solid, for the camera
func ray(o: Vector3, d: Vector3, far: float, r: float = 0.25) -> float:
	var t: float = 0.4
	while t < far:
		var q: Vector3 = o + d * t
		for s: Solid in near(q.x, q.z):
			if s.off or s.soft or q.y < s.y0 - r or q.y > s.y1 + r or (s.r > 0.0 and s.r < 0.45):
				continue
			if s.inside(q.x, q.z, r):
				return maxf(0.6, t - 0.4)
		t += 0.35
	return far

func free_(x: float, z: float, r: float) -> bool:
	for s: Solid in near(x, z):
		if not s.off and not s.soft and s.y0 < 1.5 and s.y1 > 0.3 and s.inside(x, z, r):
			return false
	return true
