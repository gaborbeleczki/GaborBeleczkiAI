## Building blocks for all screens: one look, usable with mouse, keyboard and gamepad.
class_name Ui
extends RefCounted

const INK := Color("f1f0ea")
const DIM := Color("a9b0b2")
const DARK := Color("1b2023")
const PANEL := Color("23282c")
const GOLD := Color("ffc400")

static var _theme: Theme

static func box(c: Color, pad: float = 0.0, r: int = 4, border: Color = Color.TRANSPARENT, bw: int = 0) -> StyleBoxFlat:
	var s := StyleBoxFlat.new()
	s.bg_color = c
	s.set_corner_radius_all(r)
	s.set_content_margin_all(pad)
	if bw:
		s.border_color = border
		s.set_border_width_all(bw)
	return s

static func theme() -> Theme:
	if _theme:
		return _theme
	var t := Theme.new()
	t.default_font = Kit.font("archivo-500")
	t.default_font_size = 26
	t.set_color("font_color", "Label", INK)
	var b: StyleBoxFlat = box(Color("343b40"), 12)
	b.content_margin_left = 30
	b.content_margin_right = 30
	var h: StyleBoxFlat = b.duplicate()
	h.bg_color = Color("434c52")
	var f: StyleBoxFlat = box(Color.TRANSPARENT, 0, 6, GOLD, 4)
	f.expand_margin_left = 4
	f.expand_margin_right = 4
	f.expand_margin_top = 4
	f.expand_margin_bottom = 4
	f.draw_center = false
	for c in ["Button", "CheckButton"]:
		t.set_stylebox("normal", c, b)
		t.set_stylebox("hover", c, h)
		t.set_stylebox("pressed", c, h)
		t.set_stylebox("focus", c, f)
		t.set_stylebox("disabled", c, b)
		for k in ["font_color", "font_hover_color", "font_focus_color", "font_pressed_color", "font_hover_pressed_color"]:
			t.set_color(k, c, INK)
		t.set_font("font", c, Kit.font("archivo-700"))
	t.set_color("font_disabled_color", "Button", Color(DIM, 0.6))
	t.set_stylebox("normal", "LineEdit", box(Color("343b40"), 12))
	t.set_stylebox("focus", "LineEdit", f)
	t.set_font("font", "LineEdit", Kit.font("archivo-700"))
	t.set_color("font_color", "LineEdit", INK)
	t.set_color("caret_color", "LineEdit", GOLD)
	for k in ["scroll", "scroll_focus"]:
		t.set_stylebox(k, "VScrollBar", box(Color(1, 1, 1, 0.06), 4))
	for k in ["grabber", "grabber_highlight", "grabber_pressed"]:
		t.set_stylebox(k, "VScrollBar", box(Color(1, 1, 1, 0.3), 4))
	t.set_stylebox("focus", "ScrollContainer", StyleBoxEmpty.new())
	_theme = t
	return t

static func label(s: String, size: int = 26, font: String = "", c: Color = INK, al: int = HORIZONTAL_ALIGNMENT_LEFT) -> Label:
	var l := Label.new()
	l.text = s
	l.horizontal_alignment = al as HorizontalAlignment
	l.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	l.add_theme_font_size_override("font_size", size)
	if font != "":
		l.add_theme_font_override("font", Kit.font(font))
	l.add_theme_color_override("font_color", c)
	l.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return l

static func button(s: String, f: Callable, main: bool = false) -> Button:
	var b := Button.new()
	b.text = s
	b.pressed.connect(f)
	b.custom_minimum_size.y = 58
	if main:
		for k in ["normal", "hover", "pressed"]:
			var x: StyleBoxFlat = theme().get_stylebox(k, "Button").duplicate()
			x.bg_color = GOLD if k == "normal" else Color("ffd84d")
			b.add_theme_stylebox_override(k, x)
		for k in ["font_color", "font_hover_color", "font_focus_color", "font_pressed_color", "font_hover_pressed_color"]:
			b.add_theme_color_override(k, Color("191c1e"))
		b.add_theme_stylebox_override("focus", box(Color.TRANSPARENT, 0, 6, INK, 4))
	return b

static func row(kids: Array, gap: int = 12, al: int = BoxContainer.ALIGNMENT_BEGIN) -> HBoxContainer:
	var b := HBoxContainer.new()
	b.add_theme_constant_override("separation", gap)
	b.alignment = al as BoxContainer.AlignmentMode
	for k in kids:
		if k:
			b.add_child(k)
	return b

static func col(kids: Array, gap: int = 10, al: int = BoxContainer.ALIGNMENT_BEGIN) -> VBoxContainer:
	var b := VBoxContainer.new()
	b.add_theme_constant_override("separation", gap)
	b.alignment = al as BoxContainer.AlignmentMode
	for k in kids:
		if k:
			b.add_child(k)
	return b

static func panel(kid: Control, pad: float = 32.0, c: Color = Color(PANEL, 0.96)) -> PanelContainer:
	var p := PanelContainer.new()
	p.add_theme_stylebox_override("panel", box(c, pad, 6))
	p.add_child(kid)
	return p

## a short message that goes away by itself
static func toast(to: Control, a: String, b: String = "", c: Color = INK, sec: float = 2.6) -> void:
	var l: Array = [label(a, 34, "saira-800", c, HORIZONTAL_ALIGNMENT_CENTER)]
	if b != "":
		l.append(label(b, 22 if b.length() < 60 else 25, "archivo-500", INK, HORIZONTAL_ALIGNMENT_CENTER))
		if b.length() > 60:
			l[1].autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
			l[1].custom_minimum_size.x = 820
	var p: PanelContainer = panel(col(l, 0), 12, Color(DARK, 0.86))
	p.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	p.custom_minimum_size.x = 300
	p.mouse_filter = Control.MOUSE_FILTER_IGNORE
	to.add_child(p)
	if to.get_child_count() > 3:
		to.get_child(0).free()
	var tw: Tween = p.create_tween()
	p.modulate.a = 0.0
	tw.tween_property(p, "modulate:a", 1.0, 0.15)
	tw.tween_interval(sec)
	tw.tween_property(p, "modulate:a", 0.0, 0.35)
	tw.tween_callback(p.queue_free)

static func wide(c: Control, w: float = 0.0) -> Control:
	c.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	if w > 0.0:
		c.custom_minimum_size.x = w
	return c

static func gap(h: float) -> Control:
	var c := Control.new()
	c.custom_minimum_size = Vector2(h, h)
	return c

static func clear(n: Node) -> void:
	for c in n.get_children():
		n.remove_child(c)
		c.queue_free()

static func hex(s: String) -> Color:
	return Color(s)

## readable text colour on a club colour
static func on(c: String) -> Color:
	return Color.WHITE if Kit.contrast(c, "ffffff") > 2.6 else Color("14181b")

## club colours as two bars that can be told apart on the dark panel
static func bars(kits: Array) -> Array:
	var ok := func(c: String) -> bool: return Kit.contrast(c, "23282c") > 1.6
	var a: String = "f1f0ea"
	for c in [kits[0].c1, kits[0].c2]:
		if ok.call(c):
			a = c
			break
	var b: String = "d4543a"
	for c in [kits[1].c1, kits[1].c2, "f1f0ea"]:
		if ok.call(c) and Kit.dist(c, a) > 130.0:
			b = c
			break
	return [Color(a), Color(b)]

## a setting with arrows: left and right change it, the mouse clicks the arrows
class Pick:
	extends Control
	signal changed(i: int)
	var items: Array
	var i: int
	var title: String
	func _init(title_: String, items_: Array, i_: int, w: float = 0.0) -> void:
		title = title_
		items = items_
		i = i_
		focus_mode = Control.FOCUS_ALL
		custom_minimum_size = Vector2(w, 84 if title != "" else 58)
		size_flags_horizontal = Control.SIZE_EXPAND_FILL
		focus_entered.connect(queue_redraw)
		focus_exited.connect(queue_redraw)
	func set_items(a: Array, k: int) -> void:
		items = a
		i = clampi(k, 0, a.size() - 1)
		queue_redraw()
	func go(d: int) -> void:
		if items.size() < 2:
			return
		i = posmod(i + d, items.size())
		queue_redraw()
		changed.emit(i)
	func _gui_input(e: InputEvent) -> void:
		if e.is_action_pressed("ui_left", true):
			go(-1)
			accept_event()
		elif e.is_action_pressed("ui_right", true) or e.is_action_pressed("ui_accept"):
			go(1)
			accept_event()
		elif e is InputEventMouseButton and e.pressed:
			if e.button_index == MOUSE_BUTTON_LEFT:
				go(-1 if e.position.x < size.x * 0.35 else 1)
				grab_focus()
				accept_event()
	func _draw() -> void:
		var y: float = size.y - 58.0
		if title != "":
			draw_string(Kit.font("archivo-500"), Vector2(2, 19), title, HORIZONTAL_ALIGNMENT_LEFT, size.x, 20, Ui.DIM)
		var r := Rect2(0, y, size.x, 58)
		draw_style_box(Ui.box(Color("343b40"), 0, 4, Ui.GOLD if has_focus() else Color("343b40"), 4), r)
		var c: Color = Ui.GOLD if has_focus() else Ui.DIM
		var m: float = y + 29.0
		draw_colored_polygon(PackedVector2Array([Vector2(18, m), Vector2(31, m - 10), Vector2(31, m + 10)]), c)
		draw_colored_polygon(PackedVector2Array([Vector2(size.x - 18, m), Vector2(size.x - 31, m + 10), Vector2(size.x - 31, m - 10)]), c)
		var f: Font = Kit.font("archivo-700")
		var s: String = str(items[i]) if items.size() else ""
		var fs: int = 25
		var w: float = f.get_string_size(s, HORIZONTAL_ALIGNMENT_LEFT, -1, fs).x
		if w > size.x - 90.0:
			fs = int(fs * (size.x - 90.0) / w)
		draw_string(f, Vector2(42, m + fs * 0.35), s, HORIZONTAL_ALIGNMENT_CENTER, size.x - 84.0, fs, Ui.INK)

## a value to slide: left and right, or drag with the mouse
class Slide:
	extends Control
	signal changed(v: float)
	var title: Callable ## makes the text above from the value
	var lo: float
	var hi: float
	var step: float
	var v: float
	var tint: Array ## colours along the rail
	func _init(title_: Callable, v_: float, lo_: float, hi_: float, step_: float, tint_: Array = []) -> void:
		title = title_
		v = v_
		lo = lo_
		hi = hi_
		step = step_
		tint = tint_
		focus_mode = Control.FOCUS_ALL
		custom_minimum_size = Vector2(0, 84)
		size_flags_horizontal = Control.SIZE_EXPAND_FILL
		focus_entered.connect(queue_redraw)
		focus_exited.connect(queue_redraw)
	func put(x: float) -> void:
		x = clampf(snappedf(x, step), lo, hi)
		if x != v:
			v = x
			queue_redraw()
			changed.emit(v)
	func _gui_input(e: InputEvent) -> void:
		if e.is_action_pressed("ui_left", true):
			put(v - step)
			accept_event()
		elif e.is_action_pressed("ui_right", true):
			put(v + step)
			accept_event()
		elif (e is InputEventMouseButton and e.pressed and e.button_index == MOUSE_BUTTON_LEFT) or (e is InputEventMouseMotion and e.button_mask & MOUSE_BUTTON_MASK_LEFT):
			grab_focus()
			put(lerpf(lo, hi, (e.position.x - 22.0) / (size.x - 44.0)))
			accept_event()
	func _draw() -> void:
		draw_string(Kit.font("archivo-500"), Vector2(2, 19), title.call(v), HORIZONTAL_ALIGNMENT_LEFT, size.x, 20, Ui.DIM)
		draw_style_box(Ui.box(Color("343b40"), 0, 4, Ui.GOLD if has_focus() else Color("343b40"), 4), Rect2(0, 26, size.x, 58))
		var w: float = size.x - 44.0
		var x: float = 22.0 + w * (v - lo) / (hi - lo)
		if tint:
			for i in tint.size() - 1:
				var a: float = 22.0 + w * i / (tint.size() - 1.0)
				var b: float = 22.0 + w * (i + 1) / (tint.size() - 1.0)
				draw_polygon(PackedVector2Array([Vector2(a, 45), Vector2(b, 45), Vector2(b, 65), Vector2(a, 65)]), PackedColorArray([Color(tint[i]), Color(tint[i + 1]), Color(tint[i + 1]), Color(tint[i])]))
		else:
			draw_rect(Rect2(22, 51, w, 8), Color(1, 1, 1, 0.15))
			draw_rect(Rect2(22, 51, x - 22.0, 8), Ui.GOLD)
		draw_circle(Vector2(x, 55), 15, Color("191c1e"))
		draw_circle(Vector2(x, 55), 12, Ui.INK)

## a filled bar, 0 to 1
class Meter:
	extends Control
	var v: float
	func _init(v_: float) -> void:
		v = v_
		custom_minimum_size.y = 10
		size_flags_horizontal = Control.SIZE_EXPAND_FILL
		size_flags_vertical = Control.SIZE_SHRINK_CENTER
		mouse_filter = Control.MOUSE_FILTER_IGNORE
	func _draw() -> void:
		draw_rect(Rect2(Vector2.ZERO, size), Color(1, 1, 1, 0.13))
		draw_rect(Rect2(0, 0, size.x * v, size.y), Ui.GOLD)

## an invented crest in the club's colours (real badges are trademarks)
class Crest:
	extends Control
	var kit: Array
	var code: String
	var n: int
	func _init(club: Dictionary, s: float = 64.0) -> void:
		set_club(club)
		custom_minimum_size = Vector2(s, s)
		size_flags_vertical = Control.SIZE_SHRINK_CENTER
		size_flags_horizontal = Control.SIZE_SHRINK_CENTER
		mouse_filter = Control.MOUSE_FILTER_IGNORE
	func set_club(c: Dictionary) -> void:
		kit = c.kit
		code = c.code
		n = JS.hash_(c.name + "crest")
		queue_redraw()
	func _shape() -> PackedVector2Array:
		var p := PackedVector2Array()
		match n % 4:
			0:
				p = [Vector2(32, 3), Vector2(58, 10), Vector2(58, 34)]
				Kit._curve(Vector2(58, 34), Vector2(57, 50), Vector2(32, 62), p)
				Kit._curve(Vector2(32, 62), Vector2(7, 50), Vector2(6, 34), p)
				p.append(Vector2(6, 10))
			1:
				for i in 40:
					p.append(Vector2(32, 32) + Vector2.from_angle(i * TAU / 40.0) * 28.0)
			2:
				p = [Vector2(8, 6), Vector2(56, 6), Vector2(56, 34)]
				Kit._curve(Vector2(56, 34), Vector2(55, 50), Vector2(32, 60), p)
				Kit._curve(Vector2(32, 60), Vector2(9, 50), Vector2(8, 34), p)
			_: p = [Vector2(32, 2), Vector2(60, 18), Vector2(60, 44), Vector2(32, 62), Vector2(4, 44), Vector2(4, 18)]
		return p
	func _draw() -> void:
		var k: float = minf(size.x, size.y) / 64.0
		draw_set_transform((size - Vector2(64, 64) * k) / 2.0, 0.0, Vector2(k, k))
		var s: PackedVector2Array = _shape()
		var a := Color(kit[1])
		var b := Color(kit[2])
		draw_colored_polygon(s, a)
		var v: int = (n >> 3) % 5
		var f: Array = [[[32, 0, 64, 0, 64, 64, 32, 64]], [[0, 40, 64, 14, 64, 28, 0, 54]], [[8, 0, 17, 0, 17, 64, 8, 64], [27, 0, 37, 0, 37, 64, 27, 64], [47, 0, 56, 0, 56, 64, 47, 64]], [[0, 34, 64, 34, 64, 64, 0, 64]], [[32, 34, 60, 56, 60, 70, 32, 47, 4, 70, 4, 56]]][v]
		if v == 0 or v == 2:
			f = f.duplicate()
		for q: Array in f:
			_clip(q, s, b)
		if v == 0 or v == 2:
			_clip([0, 21, 64, 21, 64, 41, 0, 41], s, a)
		s.append(s[0])
		draw_polyline(s, Color("cfd3d2") if Kit.contrast(kit[1], "23282c") < 1.6 else Color(0, 0, 0, 0.45), 2.4, true)
		var ink: Color = Color.WHITE if Kit.contrast(kit[1], "ffffff") > Kit.contrast(kit[1], "111111") else Color("111111")
		var ft: Font = Kit.font("saira-800")
		var fs: int = 15 if code.length() > 3 else 19
		var y: float = [37, 32, 37, 27, 29][v]
		draw_string_outline(ft, Vector2(0, y), code, HORIZONTAL_ALIGNMENT_CENTER, 64, fs, 3, Color(0, 0, 0, 0.55) if ink == Color.WHITE else Color(1, 1, 1, 0.6))
		draw_string(ft, Vector2(0, y), code, HORIZONTAL_ALIGNMENT_CENTER, 64, fs, ink)
	func _clip(q: Array, s: PackedVector2Array, c: Color) -> void:
		var p := PackedVector2Array()
		for i in range(0, q.size(), 2):
			p.append(Vector2(q[i], q[i + 1]))
		for r in Geometry2D.intersect_polygons(p, s):
			if r.size() > 2:
				draw_colored_polygon(r, c)

## statistics as opposing bars
class Versus:
	extends Control
	var rows: Array ## [name, home, away, text home, text away]
	var ca: Color
	var cb: Color
	func _init(rows_: Array, c: Array) -> void:
		rows = rows_
		ca = c[0]
		cb = c[1]
		custom_minimum_size = Vector2(760, rows.size() * 44)
		size_flags_horizontal = Control.SIZE_EXPAND_FILL
	func _draw() -> void:
		var f: Font = Kit.font("archivo-700")
		var w: float = size.x
		for i in rows.size():
			var r: Array = rows[i]
			var y: float = i * 44.0
			draw_string(f, Vector2(0, y + 24), r[3], HORIZONTAL_ALIGNMENT_LEFT, 140, 24, Ui.INK)
			draw_string(f, Vector2(w - 140, y + 24), r[4], HORIZONTAL_ALIGNMENT_RIGHT, 140, 24, Ui.INK)
			draw_string(Kit.font("archivo-500"), Vector2(140, y + 23), r[0], HORIZONTAL_ALIGNMENT_CENTER, w - 280, 21, Ui.DIM)
			var s: float = r[1] + r[2]
			if s > 0.0:
				var k: float = r[1] / s
				draw_rect(Rect2(0, y + 33, maxf(0.0, (w - 4) * k), 5), ca)
				draw_rect(Rect2((w - 4) * k + 4, y + 33, (w - 4) * (1.0 - k), 5), cb)
			else:
				draw_rect(Rect2(0, y + 33, w, 5), Color(1, 1, 1, 0.08))
