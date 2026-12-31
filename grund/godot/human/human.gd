## One person: skinned body, kit, hair and the skeleton the animator writes into.
class_name Human
extends Node3D

const ATLAS: Dictionary = { "socks": [574, 516, 230, 174], "boots": [574, 694, 256, 174], "gloves": [834, 694, 186, 174] }
static var _skin_sh: Shader = preload("res://human/skin.gdshader")
static var _cloth_sh: Shader = preload("res://human/cloth.gdshader")
static var _hair_sh: Shader = preload("res://human/hair.gdshader")

var look: Dictionary
var an: Animator
var skin: ShaderMaterial
var cloth: ShaderMaterial
var hair: ShaderMaterial
var near: Array[MeshInstance3D] = []
var far: Array[MeshInstance3D] = []
var _skel: RID
var _geo: Dictionary = {}
var lod: int = 0

## body and face of a player, always the same for the same person; strong ones look strong
static func look_of(d: Dictionary) -> Dictionary:
	var r := JSRng.new(int(d.id) * 7 + 13)
	var s: float = d.a.str / 100.0
	var bulk: float = clampf((s - 0.45) * 1.1 + r.gauss() * 0.12, 0.0, 0.8)
	return { "seed": int(d.id), "height": d.height, "skin": d.look.skin, "hair": d.look.hair, "hairColor": d.look.hairColor, "beard": d.look.beard, "bulk": bulk, "slim": clampf((0.62 - s) * 1.2 + r.gauss() * 0.1, 0.0, 0.75), "heavy": 0.0 }

## work that may run in a thread: mixes the body and fills the meshes
static func prepare(lib: HumanLib, l: Dictionary, o: Dictionary = {}) -> Human:
	var h := Human.new()
	h.look = l
	var w: Dictionary = lib.weights(l)
	var J: PackedVector3Array = lib.joints(w)
	h.an = Animator.new(lib.rig, lib.moves, J, l.height / (1.72 if l.get("female") else 1.82), int(l.seed))
	h._materials(lib, l, o)
	var outfit: String = o.get("outfit", "kit")
	for d in ([0, 1] if o.get("lods", true) else [1]):
		var m := ArrayMesh.new()
		h._skin_geo(lib, w, J, d, outfit in ["kit", "keeper"], outfit == "kit").surface(m, h.skin)
		if outfit in ["kit", "keeper"]:
			h._kit_geo(lib, w, J, d, outfit == "keeper").surface(m, h.cloth)
		else:
			var c: HumanLib.Geo = lib.part(outfit, 0, w).mark(5.0)
			if outfit == "c_fem2": # jeans from the scan, but a plain shirt on top
				c.cut(func(_x: float, y: float) -> bool: return y > 0.97)
				var t: HumanLib.Geo = lib.part("shirt", 0, w).mark(0.0)
				for i in t.pos.size():
					t.pos[i] += t.nor[i] * 0.008
				var tm: ShaderMaterial = h._plain(lib.plain(), 0.85)
				tm.set_shader_parameter("folds", lib.tex.cloth)
				tm.set_shader_parameter("civil", true)
				tm.set_shader_parameter("top", _lin(o.get("top", Color("d8d4c8"))))
				tm.set_shader_parameter("split", -1.0)
				t.surface(m, tm)
			c.surface(m, h.cloth)
			var sh: HumanLib.Geo = lib.part("c_shoes", 0, w).mark(5.0)
			if l.get("female"):
				sh.cut(func(_x: float, y: float) -> bool: return y > 0.1)
			sh.surface(m, h._plain(lib.tex.c_shoes, 0.6))
		var st: String = HumanLib.HAIR[HumanLib.hair_style(l)][0]
		var hg: HumanLib.Geo = null
		if st != "":
			hg = lib.part(st, d, w)
		if d == 0:
			var lash: HumanLib.Geo = lib.part("h_lash", 0, w).mark(1.0)
			hg = hg.add(lash) if hg else lash
		if hg:
			hg.surface(m, h.hair)
		h._geo[d] = m
	return h

## the same person again, sharing meshes but with a pose of their own
static func twin(o: Human, lib: HumanLib) -> Human:
	var h := Human.new()
	h.look = o.look
	h.an = Animator.new(lib.rig, lib.moves, o.an.joints, o.an.scale, int(o.look.seed) + 1)
	h.skin = o.skin
	h.cloth = o.cloth
	h.hair = o.hair
	h._geo = o._geo
	return h

func _skin_geo(lib: HumanLib, w: Dictionary, J: PackedVector3Array, d: int, kit: bool, covered: bool) -> HumanLib.Geo:
	var g: HumanLib.Geo = lib.part("skin", d, w)
	var ax: float = J[6].x
	var ay: float = J[6].y
	var ux: float = J[7].x - ax
	var uy: float = J[7].y - ay
	var uu: float = ux * ux + uy * uy
	var neck: float = J[3].y
	var low: float = neck - 0.13
	var hip: float = J[9].y
	var knee: float = J[10].y
	# a little slimmer under the clothes, and the head keeps its height for the hairline
	for i in g.pos.size():
		var p: Vector3 = g.pos[i]
		var arm: float = 0.0
		for q in 4:
			var b: int = g.bones[i * 4 + q]
			if b == 6 or b == 7 or b == 14 or b == 15:
				arm += g.weights[i * 4 + q]
		g.tag[i] = Vector2(arm, p.y - J[4].y)
		var x: float = absf(p.x)
		var t: float = ((x - ax) * ux + (p.y - ay) * uy) / uu
		var leg: float = (p.y - knee) / (hip - knee)
		var s: float = 0.0
		if x > ax - 0.016:
			s = 0.014 * smoothstep(0.80, 0.68, t) if covered else 0.0
		elif leg > 1.02:
			s = 0.010 * smoothstep(neck - 0.04, neck - 0.12, p.y)
		elif covered:
			s = 0.007 * smoothstep(0.37, 0.5, leg) + 0.009 * smoothstep(-0.055, -0.10, leg) + 0.022 * smoothstep(-0.085, -0.115, leg)
		if skin.get_shader_parameter("sleeve_on"):
			s -= 0.0045 * smoothstep(0.4, 0.6, arm)
		g.pos[i] = p - g.nor[i] * s
	if kit: # under the shirt there is no need for skin: up to just inside the cuffs and below the collar; nor inside the socks
		var sock: float = knee - 0.115 * (hip - knee)
		g.cut(func(x: float, y: float) -> bool: return y < sock or (y > low - 0.24 and x > ax - 0.066 and ((x - ax) * ux + (y - ay) * uy) / uu < 0.65) or (x < ax - 0.046 and y > low - 0.24 and y < low))
	else:
		g.cut(func(x: float, y: float) -> bool: return y < 0.88 and x < 0.4)
	var blue: bool = look.skin >= 0.0 and look.skin < 0.3 and look.hairColor != "black" and int(look.seed) % 3 != 0
	var light: bool = look.skin >= 0.0 and look.skin < 0.45 and int(look.seed) % 7 < 3
	var e: HumanLib.Geo = lib.part("eyes", d, w).remap([138.2 if blue else (266.2 if light else 10.2), 892.9, 117.8, 117.8])
	for i in e.tag.size():
		e.tag[i] = Vector2(e.nor[i].y, 0.0)
	return g.add(e)

func _kit_geo(lib: HumanLib, w: Dictionary, J: PackedVector3Array, d: int, gloves: bool) -> HumanLib.Geo:
	var dy: float = J[9].y - 0.99
	var g: HumanLib.Geo = lib.part("shirt", d, w).mark(0.0)
	for i in g.pos.size():
		var p: Vector3 = g.pos[i]
		g.tag[i].y = smoothstep(1.32, 0.92, p.y - dy)
		# cloth lies closer on the shoulder once the arms hang down
		var c := Vector3(J[6].x + 0.03, J[6].y - 0.005, J[6].z)
		g.pos[i] = p - g.nor[i] * 0.017 * smoothstep(0.135, 0.05, Vector3(absf(p.x), p.y, p.z).distance_to(c))
	var s: HumanLib.Geo = lib.part("shorts", d, w).mark(1.0)
	for i in s.pos.size():
		var y: float = s.pos[i].y - dy
		s.tag[i].y = smoothstep(0.95, 0.6, y)
		s.pos[i] -= s.nor[i] * 0.015 * smoothstep(0.85, 0.92, y)
	g.add(s)
	g.add(lib.part("socks", d, w).remap(ATLAS.socks).mark(2.0))
	g.add(lib.part("boots", d, w).remap(ATLAS.boots).mark(3.0))
	if gloves:
		g.add(lib.part("gloves", d, w).remap(ATLAS.gloves).mark(4.0))
	return g

static func _lin(c: Color) -> Vector3:
	c = c.srgb_to_linear()
	return Vector3(c.r, c.g, c.b)

func _materials(lib: HumanLib, l: Dictionary, o: Dictionary) -> void:
	var sd: int = int(l.seed)
	var alt: bool = sd % 5 < 2
	var key: String = "skin_asian" if l.skin < 0.0 else (("skin_dark2" if alt else "skin_dark") if l.skin > 0.55 else ("skin_light2" if alt and not l.get("female") else "skin_light"))
	var st: Array = HumanLib.HAIR[HumanLib.hair_style(l)]
	var hc: Vector3 = _lin(Color(HumanLib.HAIR_COL.get(l.hairColor, "0e0b0a")))
	var bw: float = (sd * 31) % 10 / 10.0
	var v: float = (JS.hash_("t" + str(sd)) % 100) / 100.0 - 0.5
	skin = ShaderMaterial.new()
	skin.shader = _skin_sh
	skin.set_shader_parameter("map", lib.tex[key])
	skin.set_shader_parameter("detail", lib.tex.skin_d)
	skin.set_shader_parameter("mask", lib.tex.mask)
	skin.set_shader_parameter("brow", lib.tex.brow)
	skin.set_shader_parameter("grain", lib.grain)
	skin.set_shader_parameter("tint", _lin(HumanLib.skin_tone(l.skin)) / _lin(Color(HumanLib.SKIN_BASE[key])) * Vector3(1.0 + v * 0.10, 1.0 + v * 0.04, 1.0 - v * 0.02))
	skin.set_shader_parameter("hair", hc)
	skin.set_shader_parameter("amount", Vector4(st[1], 0.0 if l.get("female") else [0.1, 0.55, 1.0][clampi(int(l.beard), 0, 2)], 0.62 if l.get("female") else 0.8 + bw * 0.3, st[2]))
	skin.set_shader_parameter("brow_b", 1.0 if bw > 0.5 else 0.0)
	skin.set_shader_parameter("sleeve_on", o.get("sleeve") != null)
	if o.get("sleeve") != null:
		skin.set_shader_parameter("sleeve", _lin(o.sleeve))
	hair = ShaderMaterial.new()
	hair.shader = _hair_sh
	hair.set_shader_parameter("map", lib.tex.hair)
	hair.set_shader_parameter("tint", hc * (1.0 + ((sd % 17) - 8) * 0.02))
	cloth = _plain(o.get("map"), 0.78 if not o.has("top") else 0.85)
	cloth.set_shader_parameter("folds", lib.tex.cloth)
	if o.get("print"):
		cloth.set_shader_parameter("print", o.print)
		cloth.set_shader_parameter("has_print", true)
	var bc := Color(o.get("boots", "f5f5f5"))
	cloth.set_shader_parameter("boot", _lin(bc))
	cloth.set_shader_parameter("boot2", _lin(Color("141414") if bc.srgb_to_linear().get_luminance() > 0.3 else Color("f2f2f2")))
	if o.get("band"):
		var b: Vector3 = _lin(Color(o.band))
		cloth.set_shader_parameter("band", Vector4(b.x, b.y, b.z, 1.0))
	if o.has("top"):
		cloth.set_shader_parameter("civil", true)
		cloth.set_shader_parameter("top", _lin(o.top))
		cloth.set_shader_parameter("split", o.get("split", 9.0))
		cloth.set_shader_parameter("leg", o.get("leg", 1.0))

static func _plain(map: Texture2D, rough: float) -> ShaderMaterial:
	var m := ShaderMaterial.new()
	m.shader = _cloth_sh
	m.set_shader_parameter("map", map)
	m.set_shader_parameter("rough", rough)
	return m

func _ready() -> void:
	_skel = RenderingServer.skeleton_create()
	RenderingServer.skeleton_allocate_data(_skel, Rig.NB)
	for i in Rig.NB:
		RenderingServer.skeleton_bone_set_transform(_skel, i, Transform3D.IDENTITY)
	for d in _geo:
		var mi := MeshInstance3D.new()
		mi.mesh = _geo[d]
		mi.custom_aabb = AABB(Vector3(-1.4, -0.4, -1.4), Vector3(2.8, 3.0, 2.8))
		mi.gi_mode = GeometryInstance3D.GI_MODE_DYNAMIC
		add_child(mi)
		RenderingServer.instance_attach_skeleton(mi.get_instance(), _skel)
		(far if d else near).append(mi)
	if near.size() and far.size():
		for m in far: # the simple body throws the shadow for both
			var s := MeshInstance3D.new()
			s.mesh = m.mesh
			s.custom_aabb = m.custom_aabb
			s.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_SHADOWS_ONLY
			add_child(s)
			RenderingServer.instance_attach_skeleton(s.get_instance(), _skel)
			m.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		for m in near:
			m.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	set_lod(0 if near.size() else 1)

func _notification(what: int) -> void:
	if what == NOTIFICATION_PREDELETE and _skel.is_valid():
		RenderingServer.free_rid(_skel)

func set_lod(n: int) -> void:
	lod = n
	for m in near:
		m.visible = n == 0
	for m in far:
		m.visible = n != 0 or near.is_empty()

## hand the finished pose to the graphics card
func show_pose() -> void:
	for i in Rig.NB:
		RenderingServer.skeleton_bone_set_transform(_skel, i, an.mats[i])

func bone(b: int) -> Vector3:
	return transform * (an.P[b] * an.scale)
