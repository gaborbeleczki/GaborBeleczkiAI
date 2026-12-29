## Small helpers that give the converted match code the exact meaning it has in the browser game.
class_name JS
extends RefCounted

static func v3(x: float = 0.0, y: float = 0.0, z: float = 0.0) -> Dictionary:
	return { "x": x, "y": y, "z": z }

static func smooth(a: float, b: float, x: float) -> float:
	var t: float = clampf((x - a) / (b - a), 0.0, 1.0)
	return t * t * (3.0 - 2.0 * t)

static func hyp(x: float, z: float) -> float:
	return sqrt(x * x + z * z)

static func hyp3(x: float, y: float, z: float) -> float:
	return sqrt(x * x + y * y + z * z)

static func dist2(ax: float, az: float, bx: float, bz: float) -> float:
	return sqrt((ax - bx) * (ax - bx) + (az - bz) * (az - bz))

## shortest signed angle from a to b
static func angDiff(a: float, b: float) -> float:
	var d: float = fmod(b - a, TAU)
	if d > PI:
		d -= TAU
	if d < -PI:
		d += TAU
	return d

static func damp(a: float, b: float, k: float, dt: float) -> float:
	return a + (b - a) * (1.0 - exp(-k * dt))

static func hash_(s: String) -> int:
	var h: int = 2166136261
	for i in s.length():
		h = ((h ^ s.unicode_at(i)) * 16777619) & 0xffffffff
	return h

static func nn(a, b):
	return a if a != null else b

static func oor(a, b):
	return a if a else b

static func truthy(a) -> bool:
	return true if a else false

static func at(a: Array, i: int):
	return a[i] if i >= 0 and i < a.size() else null

static func filled(n: int) -> Array:
	var a: Array = []
	a.resize(n)
	return a

static func f32(n: int) -> PackedFloat32Array:
	var a := PackedFloat32Array()
	a.resize(n)
	return a

static func fill(a, v):
	a.fill(v)
	return a

static func find(a: Array, f: Callable):
	for x in a:
		if f.call(x):
			return x
	return null

static func find_index(a: Array, f: Callable) -> int:
	for i in a.size():
		if f.call(a[i]):
			return i
	return -1

static func mapi(a: Array, f: Callable) -> Array:
	var r: Array = []
	for i in a.size():
		r.append(f.call(a[i], i))
	return r

static func filteri(a: Array, f: Callable) -> Array:
	var r: Array = []
	for i in a.size():
		if f.call(a[i], i):
			r.append(a[i])
	return r

static func flat(a: Array) -> Array:
	var r: Array = []
	for x in a:
		if x is Array:
			r.append_array(x)
		else:
			r.append(x)
	return r

## stable, in place, like in the browser (sort_custom is not stable)
static func sort(a: Array, f: Callable) -> Array:
	var n: int = a.size()
	if n > 24:
		var m: int = n >> 1
		var l: Array = sort(a.slice(0, m), f)
		var r: Array = sort(a.slice(m), f)
		var i: int = 0
		var j: int = 0
		for k in n:
			if j >= r.size() or (i < l.size() and f.call(l[i], r[j]) <= 0):
				a[k] = l[i]
				i += 1
			else:
				a[k] = r[j]
				j += 1
		return a
	for i in range(1, n):
		var x = a[i]
		var j: int = i - 1
		while j >= 0 and f.call(a[j], x) > 0:
			a[j + 1] = a[j]
			j -= 1
		a[j + 1] = x
	return a

static func splice(a: Array, from: int, n: int, item = null) -> Array:
	var cut: Array = a.slice(from, from + n)
	for k in cut.size():
		a.remove_at(from)
	if item != null:
		a.insert(from, item)
	return cut

static func reverse(a: Array) -> Array:
	a.reverse()
	return a

static func joins(a: Array, s: String) -> String:
	return s.join(PackedStringArray(a.map(func(x): return str(x))))

static func maxa(a: Array) -> float:
	var m: float = -INF
	for x in a:
		m = maxf(m, x)
	return m

static func mina(a: Array) -> float:
	var m: float = INF
	for x in a:
		m = minf(m, x)
	return m

## a new record with everything from the given ones, later ones win
static func join(a, b = null, c = null) -> Dictionary:
	var r: Dictionary = {}
	for d in [a, b, c]:
		if d is Dictionary:
			r.merge(d, true)
	return r

static func assign(t, s):
	if t is Dictionary:
		t.merge(s, true)
	else:
		for k in s:
			t.set(k, s[k])
	return t

static func entries(d) -> Array:
	var r: Array = []
	for k in d:
		r.append([k, d[k]])
	return r

static func set_of(a) -> Dictionary:
	var r: Dictionary = {}
	for x in a:
		r[x] = true
	return r

static func add(s: Dictionary, x) -> Dictionary:
	s[x] = true
	return s

static func put(m: Dictionary, k, v) -> Dictionary:
	m[k] = v
	return m
