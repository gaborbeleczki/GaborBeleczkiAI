## Motion matching: a few minutes of captured running, stopping, cutting, shuffling and walking. Several times a second
## everybody looks up the captured moment that best continues his pose *and* goes where he is about to go.
class_name Moves
extends RefCounted

const FPS: float = 30.0
const NB: int = 21
const D: int = 23
const FREE: int = 1
const LOW: int = 2
const IDLE: int = 4
const WAIT: int = 8
const KEEPER: int = 16
const BLOCK: int = 12
const GROUP: int = 8
## how much of each feature counts as "one off": feet, their speed, own speed, then place and facing 0.2, 0.4 and 0.7 s ahead
const UNIT: Array[float] = [0.2, 0.14, 0.2, 0.2, 0.14, 0.2, 4.2, 2.6, 4.2, 4.2, 2.6, 4.2, 0.85, 0.85, 0.24, 0.24, 0.5, 0.42, 0.42, 0.65, 0.8, 0.8, 0.8]
const AHEAD: Array[int] = [6, 12, 21]

class Take:
	var name: String
	var n: int
	var kind: int
	var q: Array[Quaternion] = []
	var r: PackedVector3Array = PackedVector3Array()
	var t: PackedVector3Array = PackedVector3Array()
	var c: PackedByteArray = PackedByteArray()
	var loop: bool = false
	var dx: float = 0.0
	var dz: float = 0.0
	func at(f: int) -> Vector3:
		if loop:
			var k: int = floori(float(f) / n)
			var g: Vector3 = t[f - k * n]
			return Vector3(g.x + k * dx, g.y + k * dz, g.z)
		if f >= 0 and f < n:
			return t[f]
		var e: int = 0 if f < 0 else n - 1
		var s: int = 1 if f < 0 else -1
		var g2: int = mini(4, n - 1)
		var u: float = float(f - e) / (s * g2)
		var d: Vector3 = t[e + s * g2] - t[e]
		return t[e] + Vector3(d.x * u, d.y * u, d.z * u * 0.5)

var n: int = 0
var q: Array[Quaternion] = []
var r := PackedVector3Array()
var v := PackedVector3Array() ## speed over the ground (left, forward), turning speed
var c := PackedByteArray()
var kind := PackedByteArray()
var next := PackedInt32Array()
var prev := PackedInt32Array()
var left := PackedInt32Array()
var ok := PackedByteArray()
var f := PackedFloat32Array()
var bend := PackedFloat32Array()
var w := PackedFloat32Array()
var lo := PackedFloat32Array()
var hi := PackedFloat32Array()
var glo := PackedFloat32Array()
var ghi := PackedFloat32Array()
var nb: int = 0
var ng: int = 0
var stand: Dictionary = {}
var rig: Rig

func _init(path: String, clips: Clips, rig_: Rig) -> void:
	rig = rig_
	var p: Dictionary = Clips.pack(path)
	var buf: PackedByteArray = p.buf
	var base: int = p.base
	var takes: Array[Take] = []
	for name in p.head:
		var h: Dictionary = p.head[name]
		var k := Take.new()
		k.name = name
		k.n = int(h.n)
		k.kind = LOW if h.get("kind") == "low" else FREE
		var raw := PackedFloat32Array()
		raw.resize(k.n * NB * 4)
		var o: int = base + int(h.q)
		for b in NB * 4:
			var a: int = 0
			for i in k.n:
				a += buf.decode_s16(o)
				o += 2
				raw[i * NB * 4 + b] = a
		k.q.resize(k.n * NB)
		for i in k.n * NB:
			k.q[i] = Quaternion(raw[i * 4], raw[i * 4 + 1], raw[i * 4 + 2], raw[i * 4 + 3]).normalized()
		k.r = buf.slice(base + int(h.r), base + int(h.r) + k.n * 12).to_vector3_array()
		k.t = buf.slice(base + int(h.t), base + int(h.t) + k.n * 12).to_vector3_array()
		k.c = buf.slice(base + int(h.c), base + int(h.c) + k.n)
		takes.append(k)
	for x in [["walk", 1], ["jog", 1], ["run", 1], ["sprint", 1], ["back", 2], ["sideL", 2], ["shuffL", 1]]:
		if clips.all.has(x[0]):
			takes.append(_cycle(clips.all[x[0]], x[1], FREE))
	for x in [["idle", IDLE], ["idle2", IDLE], ["wait", WAIT], ["gkready", KEEPER]]:
		if clips.all.has(x[0]):
			takes.append(_cycle(clips.all[x[0]], 1, x[1]))
	var both: Array[Take] = []
	for k in takes:
		both.append(k)
		both.append(_mirror(k))
		n += k.n * 2
	_build(both)

static func _mirror(k: Take) -> Take:
	var m := Take.new()
	m.name = k.name + "~"
	m.n = k.n
	m.kind = k.kind
	m.loop = k.loop
	m.dx = -k.dx
	m.dz = k.dz
	m.q.resize(k.n * NB)
	m.r.resize(k.n)
	m.t.resize(k.n)
	m.c.resize(k.n)
	for i in k.n:
		for b in NB:
			m.q[i * NB + b] = Clips.mirror_q(k.q[i * NB + Clips.MIRROR[b]])
		m.r[i] = Vector3(-k.r[i].x, k.r[i].y, k.r[i].z)
		m.t[i] = Vector3(-k.t[i].x, k.t[i].y, -k.t[i].z)
		m.c[i] = ((k.c[i] & 15) << 4) | (k.c[i] >> 4)
	return m

## a steady cycle from the clip library, resampled to whole library frames
func _cycle(cl: Clips.Clip, laps: int, kd: int) -> Take:
	var k := Take.new()
	k.name = cl.name
	k.n = maxi(2, roundi(cl.dur * laps * FPS))
	k.kind = kd
	k.loop = true
	var vx: float = sin(cl.dir) * cl.speed
	var vz: float = cos(cl.dir) * cl.speed
	var L: float = cl.dur * laps / k.n
	k.dx = vx * L * k.n
	k.dz = vz * L * k.n
	k.q.resize(k.n * NB)
	k.c.resize(k.n)
	k.c.fill(0 if cl.speed else 255)
	var pose: Array[Quaternion] = []
	pose.resize(NB)
	for i in k.n:
		k.r.append(_at(cl, float(i) / k.n * laps * cl.n, pose))
		for b in NB:
			k.q[i * NB + b] = pose[b]
		k.t.append(Vector3(vx * L * i, vz * L * i, 0.0))
	if cl.speed: # a foot carries while it is low and hardly moves over the ground, checked four times per frame
		var h: float = 0.004
		var low: Array[float] = [9.0, 9.0]
		var y: Array[float] = []
		var sp: Array[float] = []
		for i in k.n * 4:
			var x: float = float(i) / 4.0 / k.n * laps
			var r0: Vector3 = _at(cl, (x - h / cl.dur) * cl.n, pose)
			var A: PackedVector3Array = rig.positions(pose, 0, r0)
			r0 = _at(cl, (x + h / cl.dur) * cl.n, pose)
			var B: PackedVector3Array = rig.positions(pose, 0, r0)
			for s in 2:
				var b: int = Rig.R_TOE if s else Rig.L_TOE
				var d: Vector3 = (B[b] - A[b]) / (2.0 * h)
				y.append((A[b].y + B[b].y) * 0.5)
				sp.append(Vector2(d.x + vx, d.z + vz).length())
				low[s] = minf(low[s], y[-1])
		for i in k.n * 4:
			for s in 2:
				if y[i * 2 + s] - low[s] < 0.04 and sp[i * 2 + s] < maxf(0.6, 0.3 * cl.speed):
					k.c[i >> 2] |= 1 << ((i & 3) + s * 4)
	return k

static func _at(cl: Clips.Clip, x: float, out: Array[Quaternion]) -> Vector3:
	x = fposmod(x, cl.n)
	var a: int = int(x) % cl.n
	var b: int = (a + 1) % cl.n
	var u: float = x - floorf(x)
	for i in NB:
		out[i] = cl.q[a * NB + i].slerp(cl.q[b * NB + i], u)
	return cl.r[a].lerp(cl.r[b], u)

func _build(all: Array[Take]) -> void:
	q.resize(n * NB)
	r.resize(n)
	v.resize(n)
	c.resize(n)
	kind.resize(n)
	next.resize(n)
	prev.resize(n)
	left.resize(n)
	ok.resize(n)
	bend.resize(n)
	f.resize(n * D)
	var FL := PackedVector3Array()
	var FR := PackedVector3Array()
	FL.resize(n)
	FR.resize(n)
	var o: int = 0
	for t in all:
		for i in t.n * NB:
			q[o * NB + i] = t.q[i]
		for i in t.n:
			var k: int = o + i
			r[k] = t.r[i]
			c[k] = t.c[i]
			var P: PackedVector3Array = rig.positions(t.q, i * NB, t.r[i])
			FL[k] = P[Rig.L_TOE]
			FR[k] = P[Rig.R_TOE]
			if t.kind == FREE:
				bend[k] = clampf((0.96 - P[0].y / rig.joints[0].y) / 0.08, 0.0, 1.0) + clampf((P[Rig.HEAD].z - P[0].z - 0.12) / 0.15, 0.0, 1.0)
		for i in t.n:
			var k: int = o + i
			var here: Vector3 = t.at(i)
			var cs: float = cos(here.z)
			var sn: float = sin(here.z)
			var d: Vector3 = (t.at(i + 1) - t.at(i - 1)) * FPS * 0.5
			var lx: float = d.x * cs - d.y * sn
			var lz: float = d.x * sn + d.y * cs
			v[k] = Vector3(lx, lz, d.z)
			kind[k] = t.kind
			left[k] = 9999 if t.loop else t.n - 1 - i
			next[k] = k + 1 if i + 1 < t.n else (o if t.loop else -1)
			ok[k] = 1 if t.loop or t.n - 1 - i >= 9 else 0
			var g: int = o + ((i + 1) % t.n) if t.loop else mini(k + 1, o + t.n - 1)
			var h: int = o + ((i + t.n - 1) % t.n) if t.loop else maxi(k - 1, o)
			var u: float = FPS / (2 if t.loop else maxi(1, g - h))
			var e: int = k * D
			var vl: Vector3 = (FL[g] - FL[h]) * u + Vector3(lx + d.z * FL[k].z, 0.0, lz - d.z * FL[k].x)
			var vr: Vector3 = (FR[g] - FR[h]) * u + Vector3(lx + d.z * FR[k].z, 0.0, lz - d.z * FR[k].x)
			var row: Array[float] = [FL[k].x, FL[k].y, FL[k].z, FR[k].x, FR[k].y, FR[k].z, vl.x, vl.y, vl.z, vr.x, vr.y, vr.z, lx, lz]
			for s in AHEAD:
				var a: Vector3 = t.at(i + s) - here
				row.append(a.x * cs - a.y * sn)
				row.append(a.x * sn + a.y * cs)
				row.append(a.z)
			for j in D:
				f[e + j] = row[j]
		if t.kind >= IDLE:
			if not stand.has(t.kind):
				stand[t.kind] = []
			stand[t.kind].append([o, t.n])
		o += t.n
	for i in n:
		prev[i] = i
	for i in n:
		if next[i] >= 0:
			prev[next[i]] = i
	for j in D:
		w.append(0.5 / UNIT[j])
	# braking and starting bend the body, a stroll does not: only frames that were, are and stay slow pay for it
	for i in n:
		if bend[i] == 0.0:
			continue
		var a: int = i
		var b: int = i
		var slow: bool = Vector2(v[i].x, v[i].y).length() < 2.3
		for k in 12:
			if not slow:
				break
			a = prev[a]
			if next[b] >= 0:
				b = next[b]
			slow = Vector2(v[a].x, v[a].y).length() < 2.3 and Vector2(v[b].x, v[b].y).length() < 2.3
		bend[i] *= 0.3 if slow else 0.0
	for i in n:
		for j in D:
			f[i * D + j] *= w[j]
	# bounding boxes over runs of frames, and over runs of those, let the search skip most of the library
	nb = ceili(float(n) / BLOCK)
	ng = ceili(float(nb) / GROUP)
	lo.resize(nb * D)
	hi.resize(nb * D)
	glo.resize(ng * D)
	ghi.resize(ng * D)
	lo.fill(1e9)
	hi.fill(-1e9)
	glo.fill(1e9)
	ghi.fill(-1e9)
	for i in n:
		if not ok[i] or kind[i] > LOW:
			continue
		@warning_ignore("integer_division")
		var b: int = i / BLOCK
		@warning_ignore("integer_division")
		var g: int = b / GROUP
		for j in D:
			var x: float = f[i * D + j]
			lo[b * D + j] = minf(lo[b * D + j], x)
			hi[b * D + j] = maxf(hi[b * D + j], x)
			glo[g * D + j] = minf(glo[g * D + j], x)
			ghi[g * D + j] = maxf(ghi[g * D + j], x)

## cost of standing at frame i for the wanted features (already scaled)
func cost(i: int, want: PackedFloat32Array, low: float) -> float:
	var s: float = 0.0
	var o: int = i * D
	for j in D:
		var d: float = f[o + j] - want[j]
		s += d * d
	if kind[i] == LOW:
		return s + (0.0 if low > 0.0 else 0.7)
	return s + (low if low > 0.0 else bend[i])

## the order in which features are compared: the ones that rule a frame out soonest come first
const ORDER: Array[int] = [21, 20, 13, 12, 18, 17, 22, 8, 11, 2, 5, 15, 14, 19, 0, 3, 6, 9, 16, 1, 4, 7, 10]

## best frame for the wanted features; x = frame (or -1), y = its cost
func search(want: PackedFloat32Array, low: float, best: float) -> Vector2:
	var at: int = -1
	var F: PackedFloat32Array = f
	var LO: PackedFloat32Array = lo
	var HI: PackedFloat32Array = hi
	var W: PackedFloat32Array = want
	for g in ng:
		var s: float = 0.0
		var B: int = g * D
		for j in ORDER:
			var x: float = W[j]
			var d: float = maxf(glo[B + j] - x, x - ghi[B + j])
			if d > 0.0:
				s += d * d
				if s >= best:
					break
		if s >= best:
			continue
		for b in range(g * GROUP, mini(nb, (g + 1) * GROUP)):
			s = 0.0
			B = b * D
			for j in ORDER:
				var x: float = W[j]
				var d: float = maxf(LO[B + j] - x, x - HI[B + j])
				if d > 0.0:
					s += d * d
					if s >= best:
						break
			if s >= best:
				continue
			for i in range(b * BLOCK, mini(n, (b + 1) * BLOCK)):
				if not ok[i] or kind[i] > LOW:
					continue
				var e: float = (0.0 if low > 0.0 else 0.7) if kind[i] == LOW else (low if low > 0.0 else bend[i])
				var o: int = i * D
				for j in ORDER:
					var d: float = F[o + j] - W[j]
					e += d * d
					if e >= best:
						break
				if e < best:
					best = e
					at = i
	return Vector2(at, best)

## where a body with this velocity gets to when it wants another one: limited drive, stronger brakes; fills features 14..22
static func predict(vx: float, vz: float, ux: float, uz: float, rem: float, dh: float, w0: float, out: PackedFloat32Array) -> PackedFloat32Array:
	var x: float = 0.0
	var z: float = 0.0
	var h: float = 0.05
	var u: float = sqrt(ux * ux + uz * uz)
	if u == 0.0:
		u = 1.0
	var o: int = 14
	for i in range(1, 15):
		var cap: float = u if rem >= 90.0 else minf(u, sqrt(11.0 * maxf(0.0, rem - sqrt(x * x + z * z) - 0.1)) + 0.1)
		var ex: float = ux / u * cap - vx
		var ez: float = uz / u * cap - vz
		var e: float = sqrt(ex * ex + ez * ez)
		var sp: float = sqrt(vx * vx + vz * vz)
		var al: float = (ex * vx + ez * vz) / sp if sp > 0.3 else e
		var a: float = 11.0 if al < 0.0 else clampf(8.0 * (1.0 - sp / 9.5), 1.0, 8.0)
		var d: float = minf(1.0, a * h / (e if e > 0.0 else 1.0))
		vx += ex * d
		vz += ez * d
		x += vx * h
		z += vz * h
		if i == 4 or i == 8 or i == 14:
			var k: float = exp(-i * h / 0.16)
			out[o] = x
			out[o + 1] = z
			out[o + 2] = dh * (1.0 - k) + w0 * 0.05 * k
			o += 3
	return out
