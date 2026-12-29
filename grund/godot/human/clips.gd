## Recorded movements from anim.bin: single actions (shots, dives, falls) and steady cycles.
class_name Clips
extends RefCounted

const NB: int = 21
const MIRROR: Array[int] = [0, 1, 2, 3, 4, 13, 14, 15, 16, 17, 18, 19, 20, 5, 6, 7, 8, 9, 10, 11, 12]

class Clip:
	var name: String
	var n: int
	var loop: bool
	var dur: float
	var speed: float
	var dir: float
	var key: float
	var q: Array[Quaternion] = []
	var r: PackedVector3Array = PackedVector3Array()
	var steps: PackedByteArray = PackedByteArray()

var all: Dictionary = {}

## the container format of the browser game: length, JSON head, then raw numbers
static func pack(path: String) -> Dictionary:
	var raw: PackedByteArray = FileAccess.get_file_as_bytes(path)
	if raw.size() > 2 and raw[0] == 0x1f and raw[1] == 0x8b:
		raw = raw.decompress_dynamic(-1, FileAccess.COMPRESSION_GZIP)
	var n: int = raw.decode_u32(0)
	return { "head": JSON.parse_string(raw.slice(4, 4 + n).get_string_from_utf8()), "base": 4 + n, "buf": raw }

## raw numbers as vectors, in a way every Godot since 4.4 knows
static func vec3s(b: PackedByteArray) -> PackedVector3Array:
	var head := PackedByteArray()
	head.resize(8)
	head.encode_u32(0, TYPE_PACKED_VECTOR3_ARRAY)
	@warning_ignore("integer_division")
	head.encode_u32(4, b.size() / 12)
	return bytes_to_var(head + b)

static func mirror_q(q: Quaternion) -> Quaternion:
	return Quaternion(q.x, -q.y, -q.z, q.w)

func _init(path: String) -> void:
	var p: Dictionary = pack(path)
	var buf: PackedByteArray = p.buf
	for k in p.head:
		var h: Dictionary = p.head[k]
		var c := Clip.new()
		c.name = k
		c.n = int(h.n)
		c.loop = true if h.get("loop") else false
		c.dur = h.dur
		c.speed = h.get("speed", 0.0) if h.get("speed") else 0.0
		c.dir = deg_to_rad(h.dir) if h.get("dir") else 0.0
		c.key = h.key if h.get("key") else 0.0
		var o: int = int(p.base) + int(h.q)
		c.q.resize(c.n * NB)
		for i in c.n * NB:
			c.q[i] = Quaternion(buf.decode_s16(o), buf.decode_s16(o + 2), buf.decode_s16(o + 4), buf.decode_s16(o + 6)).normalized()
			o += 8
		c.r = vec3s(buf.slice(int(p.base) + int(h.r), int(p.base) + int(h.r) + c.n * 12))
		all[k] = c
		var m := Clip.new()
		m.name = k + "~"
		m.n = c.n
		m.loop = c.loop
		m.dur = c.dur
		m.speed = c.speed
		m.dir = -c.dir
		m.key = c.key
		m.q.resize(c.n * NB)
		m.r.resize(c.n)
		for f in c.n:
			for b in NB:
				m.q[f * NB + b] = mirror_q(c.q[f * NB + MIRROR[b]])
			m.r[f] = Vector3(-c.r[f].x, c.r[f].y, c.r[f].z)
		all[k + "~"] = m

## which feet carry weight in an action: low and at rest over the ground (bit 0 left, bit 1 right)
func find_steps(rig: Rig) -> void:
	for k in all:
		var c: Clip = all[k]
		c.steps.resize(c.n)
		var toes: Array[PackedVector3Array] = [PackedVector3Array(), PackedVector3Array()]
		var low: float = 9.0
		for f in c.n:
			var P: PackedVector3Array = rig.positions(c.q, f * NB, c.r[f])
			toes[0].append(P[12])
			toes[1].append(P[20])
			low = minf(low, minf(P[12].y, P[20].y))
		for f in c.n:
			var a: int = maxi(0, f - 1)
			var b: int = mini(c.n - 1, f + 1)
			var dt: float = maxf(1e-4, (b - a) * c.dur / maxi(1, c.n - 1))
			for s in 2:
				var d: Vector3 = toes[s][b] - toes[s][a]
				if toes[s][f].y - low < 0.055 and Vector2(d.x, d.z).length() / dt < 1.0:
					c.steps[f] |= 1 << s
