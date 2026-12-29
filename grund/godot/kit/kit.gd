## Shirts, shorts, socks and boots of a team, painted on one sheet, plus every player's own name and number.
class_name Kit
extends RefCounted

const SPONSORS: Array = ["NIMBUS", "VOLTA", "ORBIS", "AERO9", "KOBALT", "MERIDIAN", "LUMEN", "TARN", "HALCYON", "FJORD", "PAPRIKA", "ZEPHYR", "ONDA", "KELVIN", "SOLARA", "BRIO"]
const BOOTS: Array = ["f5f5f5", "111111", "d7ff2f", "ff4b2e", "2ee6d6", "ffffff", "ff3d8b", "1f49ff", "ffd21f"]
## the flat sheet in 1/1024: x, y, w, h; cloth is laid out at 660 px per metre
const ATLAS: Dictionary = { "front": Rect2(0, 0, 402, 511), "back": Rect2(403, 0, 402, 511), "sleeveL": Rect2(808, 0, 216, 296), "sleeveR": Rect2(808, 297, 216, 296), "sfrontL": Rect2(286, 512, 284, 255), "sfrontR": Rect2(0, 512, 284, 255), "sbackL": Rect2(286, 768, 284, 255), "sbackR": Rect2(0, 768, 284, 255), "socks": Rect2(574, 516, 230, 174), "boots": Rect2(574, 694, 256, 174), "gloves": Rect2(834, 694, 186, 174) }
const PX: float = 660.0
const FX: float = 201.0
const BX: float = 604.0

static var _fonts: Dictionary = {}

static func font(name: String) -> Font:
	if not _fonts.has(name):
		var f := FontFile.new()
		var g := FontFile.new()
		var p: PackedStringArray = name.split("-")
		var tail: String = "-" + p[1] if p[0] == "saira" else ""
		f.data = FileAccess.get_file_as_bytes("res://art/%s-latin%s.woff2" % [p[0], tail])
		g.data = FileAccess.get_file_as_bytes("res://art/%s-latin-ext%s.woff2" % [p[0], tail])
		f.fallbacks = [g]
		if p[0] == "archivo":
			var v := FontVariation.new()
			v.base_font = f
			v.variation_opentype = { "wght": int(p[1]) }
			if p.size() > 2:
				v.variation_transform = Transform2D(Vector2(1, 0.21), Vector2(0, 1), Vector2.ZERO)
			_fonts[name] = v
		else:
			_fonts[name] = f
	return _fonts[name]

static func lum(h: String) -> float:
	return Color(h).srgb_to_linear().get_luminance()

static func contrast(a: String, b: String) -> float:
	var x: float = lum(a) + 0.05
	var y: float = lum(b) + 0.05
	return x / y if x > y else y / x

static func dist(a: String, b: String) -> float:
	var p := Color(a)
	var q := Color(b)
	var dr: float = (p.r8 - q.r8)
	var dg: float = (p.g8 - q.g8)
	var db: float = (p.b8 - q.b8)
	var m: float = (p.r8 + q.r8) / 512.0
	return sqrt((2.0 + m) * dr * dr + 4.0 * dg * dg + (3.0 - m) * db * db)

## dominant colour as seen from the stand
static func main_color(k: Dictionary) -> String:
	return Color(k.c1).lerp(Color(k.c2), 0.5).to_html(false) if k.pattern in "shlq" else k.c1

static func sponsor_of(club) -> String:
	return SPONSORS[JS.hash_(str(club)) % SPONSORS.size()]

static func spec(a: Array, away: bool = false) -> Dictionary:
	if away:
		return { "pattern": "p", "c1": a[5], "c2": a[6], "shorts": a[7], "socks": a[5] }
	return { "pattern": a[0], "c1": a[1], "c2": a[2], "shorts": a[3], "socks": a[4] }

## home and away shirts that cannot be confused
static func match_kits(home: Array, away: Array) -> Array:
	var H: Dictionary = spec(home)
	var sep := func(x: Dictionary, y: Dictionary) -> float:
		var b: float = 999.0
		if x.pattern in "shlq" or y.pattern in "shlq":
			b = minf(minf(dist(x.c1, y.c1), dist(x.c2, y.c1)), dist(x.c1, y.c2)) + 90.0
		return minf(dist(main_color(x), main_color(y)), b)
	var T: Array = [spec(away), spec(away, true), { "pattern": "p", "c1": "f4f4f4", "c2": "222222", "shorts": "f4f4f4", "socks": "f4f4f4" }, { "pattern": "p", "c1": "1a1a1f", "c2": "e8e8e8", "shorts": "1a1a1f", "socks": "1a1a1f" }, { "pattern": "p", "c1": "ffd21f", "c2": "1a1a1f", "shorts": "1a1a1f", "socks": "ffd21f" }]
	var best: Dictionary = T[0]
	var bd: float = -1.0
	for t in T:
		var d: float = sep.call(H, t)
		if d > 235.0:
			return [H, t]
		if d > bd:
			bd = d
			best = t
	return [H, best]

## a keeper's shirt far from both teams, the grass and the other keeper
static func keeper_kit(avoid: Array) -> Dictionary:
	var best: String = ""
	var bd: float = -1.0
	for o in ["f2e205", "ff7a1a", "35c8ff", "e8357f", "9b5cff", "22252b", "1fd18a", "cfd4da"]:
		var d: float = dist(o, "3c7a2c")
		for a in avoid:
			d = minf(d, dist(a, o))
		if d > bd:
			bd = d
			best = o
	return { "pattern": "p", "c1": best, "c2": "15171c" if lum(best) > 0.3 else "e8e8e8", "shorts": best, "socks": best }

## the captain's armband stands out from the sleeve
static func band(k: Dictionary) -> String:
	var s: String = k.c2 if k.pattern == "v" else k.c1
	var l: Array = ["ffd21f", "f4f4f4", "16181c"]
	l.sort_custom(func(a, b): return dist(a, s) > dist(b, s))
	return l[0]

static func _busy(k: Dictionary) -> bool:
	return k.pattern in "shqltcd"

static func ink_of(k: Dictionary) -> String:
	var best: String = ""
	var bv: float = -1.0
	for h: String in ["ffffff", "101010", k.c2, "f5d020"]:
		var v: float = minf(contrast(h, k.c1), 99.0 if k.pattern in "pv" else contrast(h, k.c2) * 1.6) * (1.25 if h == k.c2 else 1.0)
		if v > bv:
			bv = v
			best = h
	return best

static func _line(ink: String) -> Color:
	return Color(0, 0, 0, 0.8) if lum(ink) > 0.35 else Color(1, 1, 1, 0.9)

## one drawing surface with a scale: everything below is in sheet units
class Page:
	extends Control
	var paint: Callable
	var org: Vector2
	var res: float = 1.0
	func _draw() -> void:
		paint.call(self)
	func base() -> void:
		draw_set_transform(-org * res, 0.0, Vector2(res, res))
	func box(x: float, y: float, w: float, h: float, c: Color) -> void:
		draw_rect(Rect2(x, y, w, h), c)
	func poly(pts: PackedVector2Array, c: Color) -> void:
		draw_colored_polygon(pts, c)
	func word(s: String, x: float, y: float, h: float, max_w: float, f: Font, ink: String, stroke: float = 0.0) -> void:
		var fs: int = roundi(h * res)
		var w: float = f.get_string_size(s, HORIZONTAL_ALIGNMENT_LEFT, -1, fs).x / res
		var k: float = minf(1.0, max_w / w)
		draw_set_transform((Vector2(x, y) - org) * res, 0.0, Vector2(k, 1.0))
		var at := Vector2(-w * res / 2.0, h * res * 0.335)
		if stroke > 0.0:
			draw_string_outline(f, at, s, HORIZONTAL_ALIGNMENT_LEFT, -1, fs, roundi(stroke * res), Kit._line(ink))
		draw_string(f, at, s, HORIZONTAL_ALIGNMENT_LEFT, -1, fs, Color(ink))
		base()

static func _view(host: Node, size: int) -> SubViewport:
	var v := SubViewport.new()
	v.size = Vector2i(size, size)
	v.disable_3d = true
	v.msaa_2d = Viewport.MSAA_4X
	v.render_target_update_mode = SubViewport.UPDATE_ONCE
	host.add_child(v)
	return v

## strokes along the real edges of the cloth: collar, cuffs, hems and seams
static func _edge(c: Page, seams: Dictionary, panel: String, kind: String, w: float, col: Color, only: Callable = Callable()) -> void:
	for s: Array in seams.get(kind, []):
		if s[0] != panel or (only.is_valid() and not only.call(s)):
			continue
		var a := Vector2(s[1], s[2])
		var b := Vector2(s[3], s[4])
		c.draw_line(a, b, col, w * 2.0)
		if col.a > 0.99:
			c.draw_circle(a, w, col)
			c.draw_circle(b, w, col)

static func _curve(a: Vector2, m: Vector2, b: Vector2, out: PackedVector2Array) -> void:
	for i in range(1, 9):
		var t: float = i / 8.0
		out.append(a.lerp(m, t).lerp(m.lerp(b, t), t))

## the sheet a whole team shares
static func sheet(host: Node, seams: Dictionary, k: Dictionary, code: String, sponsor: String, size: int = 2048) -> SubViewport:
	var v: SubViewport = _view(host, size)
	var res: float = size / 1024.0
	var sd: int = JS.hash_(k.pattern + k.c1 + k.c2 + code)
	var bg := ColorRect.new()
	bg.color = Color(k.c1)
	bg.size = Vector2(size, size)
	v.add_child(bg)
	for p: String in ATLAS:
		var r: Rect2 = ATLAS[p]
		var g := Page.new()
		g.org = r.position
		g.res = res
		g.position = r.position * res
		g.size = r.size * res
		g.clip_contents = true
		g.paint = _panel.bind(p, r, seams, k, code, sponsor, sd)
		v.add_child(g)
	return v

static func _panel(c: Page, p: String, r: Rect2, seams: Dictionary, k: Dictionary, code: String, sponsor: String, sd: int) -> void:
	c.base()
	var A := Color(k.c1)
	var B := Color(k.c2)
	var ink: String = ink_of(k)
	var busy: bool = _busy(k)
	var trim := Color(k.c2 if contrast(k.c2, k.c1) > 1.25 else ink)
	var x0: float = r.position.x
	var y0: float = r.position.y
	var W: float = r.size.x
	var H: float = r.size.y
	match p:
		"front", "back":
			var x: float = FX if p == "front" else BX
			var sg: float = 1.0 if p == "front" else -1.0
			match k.pattern:
				"s":
					for i in range(-5, 6, 2):
						c.box(x + (i * 0.078 - 0.039) * PX, 0, 0.078 * PX, 512, B)
				"t":
					for i in range(-9, 10):
						c.box(x + i * 0.036 * PX - 1.3, 0, 2.6, 512, B)
				"h":
					for i in 5:
						c.box(x - 210, 124 + i * 104, 420, 52, B)
				"l": c.box(x if sg > 0 else x - 210, 0, 210, 512, B)
				"q":
					c.box(x if sg > 0 else x - 210, 0, 210, 293, B)
					c.box(x - 210 if sg > 0 else x, 293, 210, 230, B)
				"d": c.poly(PackedVector2Array([Vector2(x - sg * 150, 40), Vector2(x - sg * 66, 40), Vector2(x + sg * 176, 512), Vector2(x + sg * 72, 512)]), B)
				"c": c.box(x - 50, 0, 100, 512, B)
				"b": c.box(x - 210, 206, 420, 84, B)
			_tonal(c, k, sd, x)
			if sd % 3 == 0 and not busy:
				_edge(c, seams, p, "seam", 9, trim, func(s): return s[2] > 215)
			_edge(c, seams, p, "seam", 1.1, Color(0, 0, 0, 0.22))
			_edge(c, seams, p, "hem", 9, Color(0, 0, 0, 0.05))
			_edge(c, seams, p, "hem", 1.6, Color(0, 0, 0, 0.25))
			var w: float = 11.0 if p == "front" else 7.0
			_edge(c, seams, p, "collar", w + 1.5, Color(0, 0, 0, 0.18))
			_edge(c, seams, p, "collar", w, trim)
			if sd % 4 == 1:
				_edge(c, seams, p, "collar", 4, A)
			if p == "front":
				if sponsor != "":
					c.word(sponsor, FX, (1.632 - 1.262) * PX, 50, 176, font("archivo-800-i"), ink, 7.0 if busy else 0.0)
				if code != "":
					_crest(c, k, code, ink)
		"sleeveL", "sleeveR":
			if k.pattern == "v" or (k.pattern in "lq" and p == "sleeveL"):
				c.box(x0, y0, W, H, B)
			match k.pattern:
				"s":
					for i in [-2, 0, 2]:
						c.box(x0, y0 + H / 2 + i * 51 - 25, W, 51, B)
				"t":
					for i in range(-6, 7):
						c.box(x0, y0 + H / 2 + i * 24 - 1.3, W, 2.6, B)
				"h": c.box(x0 + 74, y0, 52, H, B)
			_edge(c, seams, p, "seam", 1.1, Color(0, 0, 0, 0.22))
			_edge(c, seams, p, "cuff", 13 if sd % 2 else 8, A if k.pattern == "v" else trim)
			if sd % 2:
				_edge(c, seams, p, "cuff", 4, A)
		"sfrontL", "sfrontR", "sbackL", "sbackR":
			c.box(x0, y0, W, H, Color(k.shorts))
			var tr: String = k.c1 if contrast(k.shorts, k.c1) > 1.35 else (k.c2 if contrast(k.shorts, k.c2) > 1.35 else ("222222" if lum(k.shorts) > 0.4 else "dddddd"))
			if sd % 4 != 2:
				_edge(c, seams, p, "seam", 8 if sd % 2 else 5, Color(tr), func(s): return s[1] > 480 if p == "sfrontL" else (s[1] < 90 if p == "sfrontR" else (s[1] < 376 if p == "sbackL" else s[1] > 194)))
			_edge(c, seams, p, "seam", 1.0, Color(0, 0, 0, 0.25))
			_edge(c, seams, p, "leg", 9, Color(0, 0, 0, 0.06))
			_edge(c, seams, p, "leg", 1.6, Color(0, 0, 0, 0.3))
		"socks":
			c.box(x0, y0, W, H, Color(k.socks))
			var so := Color(k.c1 if contrast(k.socks, k.c1) > 1.4 else (k.c2 if contrast(k.socks, k.c2) > 1.4 else ("333333" if lum(k.socks) > 0.4 else "e8e8e8")))
			for b in ([[0.0, 0.15]] if sd % 3 == 0 else ([[0.03, 0.045], [0.105, 0.03]] if sd % 3 == 1 else [[0.05, 0.03], [0.1, 0.03], [0.15, 0.03]])):
				c.box(x0, y0 + H * b[0], W, H * b[1], so)
			for i in range(0, int(W), 5):
				c.box(x0 + i, y0, 2, H, Color(0, 0, 0, 0.05))
		"boots": # a mask: red = main colour, green = second colour, blue = sole and laces
			c.box(x0, y0, W, H, Color(1, 0, 0))
			var g := PackedVector2Array([Vector2(x0 + W * 0.34, y0 + H * 0.84)])
			_curve(g[0], Vector2(x0 + W * 0.5, y0 + H * 0.76), Vector2(x0 + W * 0.66, y0 + H * 0.4), g)
			g.append(Vector2(x0 + W * 0.6, y0 + H * 0.4))
			_curve(g[g.size() - 1], Vector2(x0 + W * 0.47, y0 + H * 0.66), Vector2(x0 + W * 0.3, y0 + H * 0.7), g)
			c.poly(g, Color(0, 1, 0))
			c.box(x0, y0 + H * 0.3, W * 0.05, H * 0.4, Color(0, 1, 0))
			c.box(x0, y0, W * 0.4, H * 0.13, Color(0.48, 0, 0))
			for i in 5:
				c.box(x0 + W * (0.44 + i * 0.05), y0 + H * (0.05 + i * 0.05), 4, H * 0.16, Color(1, 1, 0))
			c.box(x0, y0 + H * 0.84, W, H * 0.035, Color(0, 1, 0))
			c.box(x0, y0 + H * 0.875, W, H * 0.125, Color(0, 0, 1))
		"gloves":
			c.box(x0, y0, W, H, Color("1b1b1b") if lum(k.c1) > 0.5 else Color("f2f2f2"))

## the woven-in tone-on-tone design of this club's shirt
static func _tonal(c: Page, k: Dictionary, sd: int, x: float) -> void:
	var kind: int = 5 if _busy(k) else sd % 6
	var dark: bool = lum(k.c1) > 0.5
	var col := Color(0, 0, 0, 0.05) if dark else Color(1, 1, 1, 0.07)
	match kind:
		0:
			for i in range(-14, 26):
				c.draw_polyline(PackedVector2Array([Vector2(x - 210, i * 26 + 60), Vector2(x, i * 26), Vector2(x + 210, i * 26 + 60)]), col, 7.0)
		1:
			for i in range(-20, 21):
				c.box(x + i * 11 - 1, 0, 2.4, 512, col)
		2:
			for i in 26:
				var q: float = 8.0 * (1.0 - i / 30.0)
				for j in 22:
					var o := Vector2(x - 205 + j * 19 + (i % 2) * 9.5, i * 19)
					c.poly(PackedVector2Array([o + Vector2(0, -q), o + Vector2(q, 0), o + Vector2(0, q), o + Vector2(-q, 0)]), col)
		3:
			for i in 18:
				c.box(x - 210, i * 28, 420, 5 + (i % 3) * 5, col)
		4:
			var e := Color(0, 0, 0, 0.10 if dark else 0.22)
			c.draw_polygon(PackedVector2Array([Vector2(x - 205, 60), Vector2(x + 205, 60), Vector2(x + 205, 512), Vector2(x - 205, 512)]), PackedColorArray([Color(0, 0, 0, 0), Color(0, 0, 0, 0), e, e]))

## an invented crest over the heart and the maker's mark opposite
static func _crest(c: Page, k: Dictionary, code: String, ink: String) -> void:
	var o := Vector2(FX + 62, (1.632 - 1.392) * PX)
	var w: float = 18.0
	var h: float = 23.0
	var p := PackedVector2Array([o + Vector2(-w, -h * 0.8)])
	_curve(p[0], o + Vector2(0, -h * 1.08), o + Vector2(w, -h * 0.8), p)
	p.append(o + Vector2(w, h * 0.1))
	_curve(p[p.size() - 1], o + Vector2(w * 0.9, h * 0.75), o + Vector2(0, h), p)
	_curve(p[p.size() - 1], o + Vector2(-w * 0.9, h * 0.75), o + Vector2(-w, h * 0.1), p)
	var base: String = ink if k.c2 == k.c1 else k.c2
	c.poly(p, Color(base))
	var bar := Rect2(o.x - 5, o.y - h * 1.1, 10, h * 2.2) if JS.hash_(code) % 2 else Rect2(o.x - w, o.y - h * 1.1, w * 2, h * 0.85)
	var q := PackedVector2Array([bar.position, Vector2(bar.end.x, bar.position.y), bar.end, Vector2(bar.position.x, bar.end.y)])
	for part in Geometry2D.intersect_polygons(p, q):
		c.poly(part, Color(k.c1))
	var mid := PackedVector2Array([o + Vector2(-w, -7), o + Vector2(w, -7), o + Vector2(w, 8), o + Vector2(-w, 8)])
	for part in Geometry2D.intersect_polygons(p, mid):
		c.poly(part, Color(base))
	p.append(p[0])
	c.draw_polyline(p, Color(ink), 2.2)
	c.word(code, o.x, o.y + 0.6, 13.5, 32, font("saira-800"), "ffffff" if contrast("ffffff", base) > contrast("101010", base) else "101010")
	var m := Vector2(FX - 62, o.y)
	c.draw_polyline(PackedVector2Array([m + Vector2(-11, 5), m + Vector2(-4, -8), m + Vector2(1, 5), m + Vector2(11, -10)]), Color(ink), 3.0)

## name and numbers of one player, on a transparent sheet
static func player_print(host: Node, k: Dictionary, number: int, name: String, front: bool, size: int = 512) -> SubViewport:
	var v: SubViewport = _view(host, size)
	v.transparent_bg = true
	var ink: String = ink_of(k)
	var clear := ColorRect.new() # colour under the clear parts, so edges do not go dark
	var m := ShaderMaterial.new()
	m.shader = Shader.new()
	m.shader.code = "shader_type canvas_item; render_mode blend_disabled, unshaded; uniform vec4 c : source_color; void fragment(){ COLOR = vec4(c.rgb, 0.0); }"
	m.set_shader_parameter("c", Color(ink))
	clear.material = m
	clear.size = Vector2(size, size)
	v.add_child(clear)
	var g := Page.new()
	g.res = size / 512.0
	g.size = Vector2(size, size)
	g.paint = func(c: Page) -> void:
		c.base()
		var w: float = 1.0 if _busy(k) else 0.55
		var sx: float = 334.0 / 198.0
		var n: String = str(number)
		var y := func(m_: float) -> float: return ((1.632 - m_) * PX - 88.0) * sx
		c.word(n, 167, y.call(1.195), 0.355 * PX * sx, 0.265 * PX * sx, font("saira-800"), ink, 11.0 * w)
		if front:
			c.word(n, 420, 94, 178, 130, font("saira-800"), ink, 9.0 * w)
		c.word(n, 420, 284, 176, 130, font("saira-800"), "101010" if lum(k.shorts) > 0.35 else "ffffff")
		c.word(name.to_upper(), 167, y.call(1.418), 0.086 * PX * sx, 0.285 * PX * sx, font("saira-800"), ink, 7.0 if _busy(k) else 0.0)
	v.add_child(g)
	return v

## waits until the pictures are drawn and turns them into textures
static func bake(views: Array) -> Array:
	if DisplayServer.get_name() == "headless": # automatic tests run without pictures
		return views.map(func(v: SubViewport) -> Texture2D:
			v.queue_free()
			return ImageTexture.create_from_image(Image.create(4, 4, false, Image.FORMAT_RGBA8)))
	await RenderingServer.frame_post_draw
	await RenderingServer.frame_post_draw
	var out: Array = []
	for v: SubViewport in views:
		var im: Image = v.get_texture().get_image()
		im.generate_mipmaps()
		out.append(ImageTexture.create_from_image(im))
		v.queue_free()
	return out
