## Bodies, faces, hair and clothes: mixes a person out of the shared model file human.bin.
class_name HumanLib
extends RefCounted

const ART: String = "res://human/data/"
## a hairstyle: strand part ("" = only painted), how dense the painted scalp under it is, how far the sides are faded
const HAIR: Dictionary = { "bald": ["", 0.1, 0.0], "buzz": ["", 0.78, 0.55], "crop": ["h_crop", 0.98, 0.35], "quiff": ["h_quiff", 0.98, 0.6], "part": ["h_part", 0.98, 0.0], "slick": ["h_slick", 0.98, 0.0], "curls": ["h_curls", 0.98, 0.75], "mop": ["h_mop", 0.95, 0.0], "afro": ["h_afro", 0.95, 0.0], "afrolow": ["h_afrolow", 0.95, 0.0], "rows": ["h_rows", 0.55, 0.1], "twists": ["h_twists", 0.98, 0.7], "bun": ["h_bun", 0.98, 0.0], "curtain": ["h_curtain", 0.95, 0.0], "long": ["h_long", 0.95, 0.0] }
const HAIR_COL: Dictionary = { "black": "0e0b0a", "brown": "412a1b", "blond": "b08a55", "ginger": "93461d", "grey": "86868a", "bleached": "d9c48f", "darkbrown": "22160f" }
const SKIN_BASE: Dictionary = { "skin_light": "ecb490", "skin_light2": "d8a582", "skin_dark": "583827", "skin_dark2": "663c27", "skin_asian": "d2a282" }
const TONES: Array = [[0.0, "e9bda4"], [0.2, "dcab8b"], [0.35, "c99673"], [0.5, "aa7a59"], [0.65, "865a41"], [0.8, "654332"], [1.0, "4a3126"]]

class Part:
	var n: int
	var t: int
	var pos := PackedVector3Array()
	var uv := PackedVector2Array()
	var idx := PackedInt32Array()
	var wid := PackedInt32Array() ## vertices that share a normal across texture seams
	var nor := PackedVector3Array()
	var tan := PackedVector3Array()
	var ci := PackedByteArray()
	var cw := PackedByteArray()
	var bones := PackedInt32Array()
	var weights := PackedFloat32Array()
	var mor: Dictionary = {} ## morph name -> [indices or empty, offsets]

## a mesh in the making
class Geo:
	var pos := PackedVector3Array()
	var nor := PackedVector3Array()
	var uv := PackedVector2Array()
	var tag := PackedVector2Array() ## x = which cloth, y = length of the strand tangent
	var tan := PackedFloat32Array()
	var bones := PackedInt32Array()
	var weights := PackedFloat32Array()
	var idx := PackedInt32Array()

	func add(o: Geo) -> Geo:
		var base: int = pos.size()
		pos.append_array(o.pos)
		nor.append_array(o.nor)
		uv.append_array(o.uv)
		tag.append_array(o.tag)
		tan.append_array(o.tan)
		bones.append_array(o.bones)
		weights.append_array(o.weights)
		for i in o.idx:
			idx.append(i + base)
		return self

	func surface(mesh: ArrayMesh, m: Material) -> void:
		var a: Array = []
		a.resize(Mesh.ARRAY_MAX)
		a[Mesh.ARRAY_VERTEX] = pos
		a[Mesh.ARRAY_NORMAL] = nor
		a[Mesh.ARRAY_TEX_UV] = uv
		a[Mesh.ARRAY_TEX_UV2] = tag
		if tan.size() == pos.size() * 4:
			a[Mesh.ARRAY_TANGENT] = tan
		a[Mesh.ARRAY_BONES] = bones
		a[Mesh.ARRAY_WEIGHTS] = weights
		a[Mesh.ARRAY_INDEX] = idx
		mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, a)
		if m:
			mesh.surface_set_material(mesh.get_surface_count() - 1, m)

	## drops triangles whose corners are all hidden (skin under a shirt)
	func cut(hidden: Callable) -> Geo:
		var h := PackedByteArray()
		for p in pos:
			h.append(1 if hidden.call(absf(p.x), p.y) else 0)
		var o := PackedInt32Array()
		for i in range(0, idx.size(), 3):
			if h[idx[i]] and h[idx[i + 1]] and h[idx[i + 2]]:
				continue
			o.append(idx[i])
			o.append(idx[i + 1])
			o.append(idx[i + 2])
		idx = o
		return self

	## moves the texture onto its place on the kit sheet: x, y (from the top), w, h in 1/1024
	func remap(r: Array) -> Geo:
		for i in uv.size():
			uv[i] = Vector2((r[0] + clampf(uv[i].x, 0.004, 0.996) * r[2]) / 1024.0, (r[1] + clampf(uv[i].y, 0.004, 0.996) * r[3]) / 1024.0)
		return self

	func mark(v: float) -> Geo:
		for i in tag.size():
			tag[i].x = v
		return self

var rig: Rig
var clips: Clips
var moves: Moves
var faces: int
var tex: Dictionary = {}
var seams: Dictionary
var grain: ImageTexture
var _head: Dictionary
var _base: int
var _buf: PackedByteArray
var _parts: Dictionary = {}
var _cage: Dictionary = {}

## heavy lifting without touching the scene: can run in a thread
func load_data() -> void:
	var p: Dictionary = Clips.pack(ART + "human.bin")
	_head = p.head
	_base = p.base
	_buf = p.buf
	faces = int(_head.faces)
	seams = _head.seams
	rig = Rig.new(_head)
	for d in _head.parts:
		_parts[d.name + str(int(d.lod))] = _read(d)
	for k in _head.cage:
		_cage[k] = _v3(_base + int(_head.cage[k]), int(_head.ncage), 1.0 / 20000.0)
	_buf = PackedByteArray()
	clips = Clips.new(ART + "anim.bin")
	clips.find_steps(rig)
	moves = Moves.new(ART + "moves.bin", clips, rig)
	for f in ["skin_light.jpg", "skin_light2.jpg", "skin_dark.jpg", "skin_dark2.jpg", "skin_asian.jpg", "skin_d.jpg", "cloth.jpg", "mask.png", "brow.png", "hair.png"]:
		tex[f.get_basename()] = picture(ART + f)
	grain = _make_grain()

## clothes for people off the pitch are only loaded when somebody wears them
func cloth_tex(name: String) -> ImageTexture:
	if not tex.has(name):
		tex[name] = picture(ART + name + ".jpg")
	return tex[name]

## one grey pixel for clothes without a pattern
func plain() -> ImageTexture:
	if not tex.has("plain"):
		var im := Image.create(1, 1, false, Image.FORMAT_RGB8)
		im.fill(Color8(212, 212, 212))
		tex["plain"] = ImageTexture.create_from_image(im)
	return tex["plain"]

static func picture(path: String) -> ImageTexture:
	var b: PackedByteArray = FileAccess.get_file_as_bytes(path)
	var im := Image.new()
	if path.ends_with(".jpg"):
		im.load_jpg_from_buffer(b)
	else:
		im.load_png_from_buffer(b)
	im.generate_mipmaps()
	return ImageTexture.create_from_image(im)

func _v3(o: int, n: int, k: float) -> PackedVector3Array:
	var r := PackedVector3Array()
	r.resize(n)
	for i in n:
		r[i] = Vector3(_buf.decode_s16(o), _buf.decode_s16(o + 2), _buf.decode_s16(o + 4)) * k
		o += 6
	return r

func _n3(o: int, n: int) -> PackedVector3Array:
	var r := PackedVector3Array()
	r.resize(n)
	for i in n:
		r[i] = Vector3(_buf.decode_s8(o), _buf.decode_s8(o + 1), _buf.decode_s8(o + 2)) / 127.0
		o += 3
	return r

func _read(d: Dictionary) -> Part:
	var p := Part.new()
	p.n = int(d.n)
	p.t = int(d.t)
	p.pos = _v3(_base + int(d.pos), p.n, 1.0 / 16000.0)
	var o: int = _base + int(d.uv)
	for i in p.n: # the picture's origin is at the top here
		p.uv.append(Vector2(_buf.decode_s16(o) / 32000.0, 1.0 - _buf.decode_s16(o + 2) / 32000.0))
		o += 4
	o = _base + int(d.idx)
	for i in p.t: # and front faces turn the other way
		p.idx.append(_buf.decode_u16(o))
		p.idx.append(_buf.decode_u16(o + 4))
		p.idx.append(_buf.decode_u16(o + 2))
		o += 6
	if d.has("nor"):
		p.nor = _n3(_base + int(d.nor), p.n)
		p.tan = _n3(_base + int(d.tan), p.n)
	else:
		o = _base + int(d.wid)
		for i in p.n:
			p.wid.append(_buf.decode_u16(o))
			o += 2
	if d.has("ci"):
		p.ci = _buf.slice(_base + int(d.ci), _base + int(d.ci) + p.n * 4)
		p.cw = _buf.slice(_base + int(d.cw), _base + int(d.cw) + p.n * 4)
	o = _base + int(d.si)
	var q: int = _base + int(d.sw)
	for i in p.n * 4:
		p.bones.append(_buf[o + i])
		p.weights.append(_buf[q + i] / 255.0)
	for k in d.mor:
		var m: Array = d.mor[k]
		if m.size() == 1:
			p.mor[k] = [PackedInt32Array(), _v3(_base + int(m[0]), p.n, 1.0 / 20000.0)]
		else:
			var ix := PackedInt32Array()
			o = _base + int(m[1])
			for i in int(m[2]):
				ix.append(_buf.decode_u16(o))
				o += 2
			p.mor[k] = [ix, _v3(_base + int(m[0]), int(m[2]), 1.0 / 20000.0)]
	return p

## look: { seed, height, skin (0 light .. 1 dark, below 0 = east-asian), hair, hairColor, beard, bulk, slim, heavy }
func weights(l: Dictionary) -> Dictionary:
	var r := JSRng.new(int(l.seed))
	var w: Dictionary = { "african": clampf((maxf(0.0, l.skin) - 0.35) * 1.7, 0.0, 1.0), "asian": 0.95 if l.skin < 0.0 else 0.0, "bulk": l.get("bulk", 0.0), "slim": l.get("slim", 0.0), "heavy": l.get("heavy", 0.0), "female": l.get("female", 0.0) }
	for i in faces:
		w["f" + str(i)] = clampf(r.gauss() * 0.34, -0.75, 0.75) * (0.5 if w.female else 1.0) * (0.42 if i < 4 else (0.6 if i > 17 and i < 23 else 1.0))
	return w

func joints(w: Dictionary) -> PackedVector3Array:
	var J: PackedVector3Array = rig.joints.duplicate()
	for k in _head.jmorph:
		var a: float = w.get(k, 0.0)
		if a != 0.0:
			for i in J.size():
				var d: Array = _head.jmorph[k][i]
				J[i] += Vector3(d[0], d[1], d[2]) * a
	return J

## one part of a body with this mix of features
func part(name: String, lod: int, w: Dictionary) -> Geo:
	var p: Part = _parts.get(name + str(lod))
	if p == null:
		p = _parts[name + "0"]
	var g := Geo.new()
	var pos: PackedVector3Array = p.pos.duplicate()
	for k in p.mor:
		var a: float = w.get(k, 0.0)
		if a == 0.0:
			continue
		var ix: PackedInt32Array = p.mor[k][0]
		var d: PackedVector3Array = p.mor[k][1]
		if ix.is_empty():
			for i in p.n:
				pos[i] += d[i] * a
		else:
			for i in ix.size():
				pos[ix[i]] += d[i] * a
	if p.ci.size(): # hair rides on a small cage of skull points
		var cage := PackedVector3Array()
		cage.resize(int(_head.ncage))
		for k in _cage:
			var a: float = w.get(k, 0.0)
			if a != 0.0:
				var d: PackedVector3Array = _cage[k]
				for i in cage.size():
					cage[i] += d[i] * a
		for i in p.n * 4:
			if p.cw[i]:
				@warning_ignore("integer_division")
				pos[i / 4] += cage[p.ci[i]] * (p.cw[i] / 255.0)
	g.pos = pos
	g.tag.resize(p.n)
	if p.nor.size():
		g.nor = p.nor.duplicate()
		for i in p.n:
			var t: Vector3 = p.tan[i]
			var s: float = t.length()
			g.tag[i].y = s
			t = t / s if s > 1e-4 else Vector3.UP
			g.tan.append_array([t.x, t.y, t.z, 1.0])
	else:
		var acc := PackedVector3Array()
		acc.resize(p.n)
		var wid: PackedInt32Array = p.wid
		var idx: PackedInt32Array = p.idx
		for i in range(0, idx.size(), 3):
			var a: int = idx[i]
			var b: int = idx[i + 1]
			var c: int = idx[i + 2]
			var f: Vector3 = (pos[c] - pos[a]).cross(pos[b] - pos[a])
			acc[wid[a]] += f
			acc[wid[b]] += f
			acc[wid[c]] += f
		for i in p.n:
			g.nor.append(acc[wid[i]].normalized())
	g.uv = p.uv.duplicate()
	g.idx = p.idx.duplicate()
	g.bones = p.bones.duplicate()
	g.weights = p.weights.duplicate()
	return g

## the broad style in the player data, narrowed down so that team-mates do not share one haircut
static func hair_style(l: Dictionary) -> String:
	var n: int = (int(l.seed) * 7919 + 13) % 97
	var dark: bool = l.skin > 0.55
	var a: Array
	match l.hair:
		"short": a = ["buzz", "curls", "buzz", "afrolow"] if dark else ["crop", "quiff", "crop", "part", "quiff"]
		"side": a = ["curls", "buzz"] if dark else ["part", "part", "quiff"]
		"curly": a = ["curls", "twists", "curls"] if dark else ["mop", "mop", "curls"]
		"afro": a = ["afrolow", "afrolow", "afro"]
		"braids": a = ["rows", "twists"]
		"long": a = ["long"] if l.get("female") else ["curtain", "long", "curtain"]
		_: a = [l.hair if HAIR.has(l.hair) else "crop"]
	return a[n % a.size()]

static func skin_tone(s: float) -> Color:
	if s < 0.0:
		return Color("d9ab88")
	var i: int = 0
	while i < TONES.size() - 2 and s > TONES[i + 1][0]:
		i += 1
	return Color(TONES[i][1]).lerp(Color(TONES[i + 1][1]), clampf((s - TONES[i][0]) / (TONES[i + 1][0] - TONES[i][0]), 0.0, 1.0))

## single hairs seen from above, tileable: stubble and shaved scalps
static func _make_grain() -> ImageTexture:
	var N: int = 256
	var r := JSRng.new(17)
	var a := PackedByteArray()
	a.resize(N * N)
	for i in 5200:
		var x: float = r.next() * N
		var y: float = r.next() * N
		var h: float = 0.55 + r.next() * 0.45
		var an: float = 1.2 + r.next() * 0.7
		for k in 4:
			var o: int = posmod(floori(y + sin(an) * k * 0.8), N) * N + posmod(floori(x + cos(an) * k * 0.8), N)
			a[o] = maxi(a[o], int(h * (1.0 - k * 0.12) * 255.0))
	var im := Image.create_from_data(N, N, false, Image.FORMAT_L8, a)
	im.generate_mipmaps()
	return ImageTexture.create_from_image(im)
