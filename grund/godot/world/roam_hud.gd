## Everything drawn over the free roam: progress, the job in hand, map, signpost, conversations.
class_name RoamHud
extends Control

const VIEW: float = 71.0 ## metres from the middle of the map to its rim
const D: float = 270.0
var R: Roam
var _toasts: VBoxContainer
var _track: VBoxContainer
var _count: Label
var _clock: Label
var _dlg: PanelContainer
var _map: ColorRect
var _over := Control.new()
var _prompt: String = ""

func _init(r: Roam) -> void:
	R = r
	theme = Ui.theme()
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	set_anchors_preset(Control.PRESET_FULL_RECT)
	_toasts = Ui.col([], 8)
	_toasts.set_anchors_preset(Control.PRESET_TOP_WIDE)
	_toasts.offset_top = 34
	_toasts.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_toasts)
	_track = Ui.col([], 0)
	var p: PanelContainer = Ui.panel(_track, 16, Color(Ui.DARK, 0.86))
	p.position = Vector2(40, 142)
	p.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(p)
	_map = ColorRect.new()
	_map.material = ShaderMaterial.new()
	_map.material.shader = load("res://world/minimap.gdshader")
	_map.set_anchors_and_offsets_preset(Control.PRESET_TOP_RIGHT)
	_map.offset_left = -40 - D
	_map.offset_right = -40
	_map.offset_top = 34
	_map.offset_bottom = 34 + D
	_map.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_map)
	_over.set_anchors_preset(Control.PRESET_FULL_RECT)
	_over.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_over.draw.connect(_paint)
	add_child(_over)

## draws the plan of the district once
func plan() -> void:
	var c: City = R.city
	var s: int = 8
	var im := Image.create(int(c.J.nx) * s, int(c.J.nz) * s, false, Image.FORMAT_RGB8)
	for j in int(c.J.nz):
		for i in int(c.J.nx):
			var ch: String = c.at(i, j)
			var f: String = "3c454b"
			if ch == "=": f = "59636a"
			elif ch == "w": f = "2f5f78"
			elif ch in "gT": f = "48663b"
			elif ch in "sS": f = "b99c6b"
			elif ch >= "1" and ch <= "9": f = "171b1e"
			elif ch in "p+": f = "8a6a45"
			im.fill_rect(Rect2i(i * s, j * s, s, s), Color(f))
	var x: int = roundi((-c.cfg.L / 2.0 - c.J.ox) * s / City.CELL)
	var y: int = roundi((-c.cfg.W / 2.0 - c.J.oz) * s / City.CELL)
	var w: int = roundi(c.cfg.L * s / City.CELL)
	var h: int = roundi(c.cfg.W * s / City.CELL)
	im.fill_rect(Rect2i(x - 1, y - 1, w + 2, h + 2), Color("ffc400"))
	im.fill_rect(Rect2i(x + 1, y + 1, w - 2, h - 2), Color("8a6a45"))
	_map.material.set_shader_parameter("map", ImageTexture.create_from_image(im))
	_map.material.set_shader_parameter("k", Vector2(VIEW / (c.J.nx * City.CELL), VIEW / (c.J.nz * City.CELL)))

func toast(a: String, b: String = "", sec: float = 3.0, c: Color = Ui.INK) -> void:
	Ui.toast(_toasts, a, b, c, sec)

## the box on the left: what to do next
func track() -> void:
	Ui.clear(_track)
	_count = null
	_clock = null
	var line := func(s: String, size_: int, font: String, c: Color) -> Label:
		var l: Label = Ui.label(s, size_, font, c)
		l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		l.custom_minimum_size.x = 380
		_track.add_child(l)
		return l
	var T: Dictionary = R.T
	if R.task:
		line.call(City.ls(R.quest.name), 21, "archivo-500", Ui.DIM)
		line.call(R.task.title, 27, "archivo-700", Ui.INK)
		_count = Ui.label(R.task.count, 25, "archivo-700", Ui.GOLD)
		_clock = Ui.label("", 40, "saira-800", Ui.INK)
		_track.add_child(Ui.row([_count, Ui.wide(Ui.gap(1)), _clock], 12))
	else:
		var q: Dictionary = R.next_quest()
		if q:
			line.call(Txt.L("Következő", "Next up"), 21, "archivo-500", Ui.DIM)
			line.call(R.npcs[q.by].name, 30, "archivo-700", Ui.GOLD)
			line.call(City.ls(q.name), 24, "archivo-500", Ui.INK)
		else:
			var left: int = 5 - Hero.bits(int(T.stickers.get(T.city, 0)))
			line.call(Txt.L("Ez a város a tiéd", "This city is yours"), 21, "archivo-500", Ui.DIM)
			line.call(Txt.L("Utazz tovább", "Travel on"), 30, "archivo-700", Ui.GOLD)
			line.call(Txt.L("Esc: menü, Utazás", "Esc: menu, Travel") if not R.ctl.pad else Txt.L("Start: menü, Utazás", "Start: menu, Travel"), 24, "archivo-500", Ui.INK)
			line.call((Txt.L("%d matrica még rejtve", "%d stickers still hidden") if left != 1 else Txt.L("%d matrica még rejtve", "%d sticker still hidden")) % left if left else Txt.L("Minden matrica megvan", "All stickers found"), 21, "archivo-500", Ui.DIM)
	_track.get_parent().reset_size()

func reward(name_: String, xp: int, money: int, fame: int, up: int, extra: String) -> void:
	var l: Array = [Ui.label(Txt.L("Teljesítve", "Done"), 24, "archivo-500", Ui.DIM, HORIZONTAL_ALIGNMENT_CENTER), Ui.label(name_, 46, "saira-800", Ui.GOLD, HORIZONTAL_ALIGNMENT_CENTER)]
	var r: Array = [Ui.label("+%d XP" % xp, 32, "archivo-700")]
	if money:
		r.append(Ui.label("+" + Hero.cash(money), 32, "archivo-700"))
	r.append(Ui.label("+%d %s" % [fame, Txt.L("hírnév", "fame")], 32, "archivo-700"))
	l.append(Ui.row(r, 34, BoxContainer.ALIGNMENT_CENTER))
	if up:
		l.append(Ui.label(Txt.L("%d. szint! %d fejlesztési pont vár a menüben", "Level %d! %d skill points wait in the menu") % [int(R.T.lvl), up * 4], 25, "archivo-700", Color("7fd069"), HORIZONTAL_ALIGNMENT_CENTER))
	if extra != "":
		l.append(Ui.label(extra, 25, "archivo-700", Color("7fd069"), HORIZONTAL_ALIGNMENT_CENTER))
	var p: PanelContainer = Ui.panel(Ui.col(l, 8), 30, Color(Ui.DARK, 0.92))
	p.set_anchors_and_offsets_preset(Control.PRESET_CENTER_TOP)
	p.grow_horizontal = Control.GROW_DIRECTION_BOTH
	p.offset_top = 210
	p.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(p)
	var tw: Tween = p.create_tween()
	p.modulate.a = 0.0
	tw.tween_property(p, "modulate:a", 1.0, 0.2)
	tw.tween_interval(5.0)
	tw.tween_property(p, "modulate:a", 0.0, 0.5)
	tw.tween_callback(p.queue_free)

## d: name, lines, i, ch, sel; empty closes it
func talk(d: Dictionary) -> void:
	if _dlg:
		_dlg.queue_free()
		_dlg = null
	if d.is_empty():
		return
	var text: Label = Ui.label(d.lines[d.i], 32, "archivo-500")
	text.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	text.custom_minimum_size = Vector2(1100, 86)
	text.vertical_alignment = VERTICAL_ALIGNMENT_TOP
	var foot: Array = []
	var last: bool = d.i == d.lines.size() - 1
	var L: Array = d.ch if last and d.ch.size() else [Txt.L("Tovább", "Next")]
	for i in L.size():
		var b: Button = Ui.button(L[i], func() -> void: R.choose(i), i == d.sel)
		b.focus_mode = Control.FOCUS_NONE
		foot.append(b)
	var key: Label = Ui.label(("A" if R.ctl.pad else "E") + ("   ← →" if L.size() > 1 else ""), 22, "archivo-700", Ui.DIM)
	_dlg = Ui.panel(Ui.col([Ui.label(d.name, 36, "saira-800", Ui.GOLD), text, Ui.row([Ui.wide(Ui.gap(1)), key] + foot, 14)], 10), 30, Color(Ui.DARK, 0.94))
	_dlg.set_anchors_and_offsets_preset(Control.PRESET_CENTER_BOTTOM)
	_dlg.grow_horizontal = Control.GROW_DIRECTION_BOTH
	_dlg.grow_vertical = Control.GROW_DIRECTION_BEGIN
	_dlg.offset_bottom = -48
	add_child(_dlg)

static func clock(s: float) -> String:
	return "%d:%02d.%d" % [int(s / 60.0), int(fmod(s, 60.0)), int(fmod(s, 1.0) * 10.0)]

func _process(_dt: float) -> void:
	if not is_visible_in_tree() or R.hum == null:
		return
	if R.task and _count:
		_count.text = R.task.count
		_clock.text = clock(R.task.left) if R.task.left >= 0.0 else ""
		_clock.add_theme_color_override("font_color", Color("ff6a4d") if R.task.left < 10.0 else Ui.INK)
	var c: City = R.city
	_map.material.set_shader_parameter("at", Vector2((R.hero.x - c.J.ox) / (c.J.nx * City.CELL), (R.hero.z - c.J.oz) / (c.J.nz * City.CELL)))
	_map.material.set_shader_parameter("a", PI + R.yaw)
	_track.get_parent().visible = R.talking.is_empty()
	_over.queue_redraw()

func _str(s: String, x: float, y: float, fs: int, f: String, c: Color, w: float = -1.0, al: int = HORIZONTAL_ALIGNMENT_LEFT) -> void:
	_over.draw_string(Kit.font(f), Vector2(x, y), s, al as HorizontalAlignment, w, fs, c)

func _paint() -> void:
	if R.hum == null:
		return
	var T: Dictionary = R.T
	# progress
	_over.draw_style_box(Ui.box(Color(Ui.DARK, 0.9), 0, 4), Rect2(40, 34, 412, 92))
	_over.draw_style_box(Ui.box(Ui.GOLD, 0, 4), Rect2(40, 34, 84, 92))
	_str(str(int(T.lvl)), 40, 100, 62, "saira-800", Color("191c1e"), 84, HORIZONTAL_ALIGNMENT_CENTER)
	_over.draw_rect(Rect2(144, 56, 288, 8), Color(1, 1, 1, 0.13))
	_over.draw_rect(Rect2(144, 56, 288.0 * clampf(T.xp / Hero.need(T.lvl), 0.0, 1.0), 8), Ui.GOLD)
	_str(Hero.cash(T.money), 144, 106, 30, "archivo-700", Ui.INK)
	_str("%s %d" % [Txt.L("hírnév", "fame"), int(T.fame)], 252, 106, 28, "archivo-500", Ui.INK, 180, HORIZONTAL_ALIGNMENT_RIGHT)
	_dots()
	if R.talking:
		return
	var J: Tasks.Juggle = R.task if R.juggling else null
	if J:
		_juggle(J)
	else:
		_sign()
	if R.near and not R.busy:
		_ask(Txt.L("Beszélgetés: ", "Talk to ") + R.near.name)
	var ch: float = R.m.hs.charge if R.m.hs.btn else 0.0
	if ch > 0.0:
		var o := Vector2(size.x / 2.0 - 130.0, size.y - 74.0)
		_over.draw_style_box(Ui.box(Color(Ui.DARK, 0.85), 0, 4), Rect2(o, Vector2(260, 18)))
		_over.draw_rect(Rect2(o + Vector2(4, 4), Vector2(252.0 * ch, 10)), Ui.GOLD.lerp(Color("e2553a"), smoothstep(0.6, 1.0, ch)))
	if R.set_.hints:
		var L: Array = [["Space", "A", Txt.L("Rúgd!", "Kick!")]] if J else [["E", "A", Txt.L("Beszéd", "Talk")], ["Space", "A", Txt.t("a_pass")], ["K", "B", Txt.L("Lövés", "Shoot")], ["Shift", "RT", Txt.t("a_sprint")], ["O", "RB", Txt.t("a_skill")], ["Q", "LB", Txt.L("Labda vissza", "Ball back")]]
		L.append(["Esc", "Start", Txt.L("Menü", "Menu")])
		Hud.keys(_over, L, R.ctl.pad, size.y - 70.0)

func _ask(s: String) -> void:
	var f: Font = Kit.font("archivo-700")
	var w: float = f.get_string_size(s, HORIZONTAL_ALIGNMENT_LEFT, -1, 28).x
	var o := Vector2(size.x / 2.0 - (w + 92.0) / 2.0, size.y - 170.0)
	_over.draw_style_box(Ui.box(Color(Ui.DARK, 0.9), 0, 5), Rect2(o, Vector2(w + 92.0, 60)))
	_over.draw_style_box(Ui.box(Ui.GOLD, 0, 5), Rect2(o + Vector2(12, 11), Vector2(38, 38)))
	_over.draw_string(f, o + Vector2(12, 40), "A" if R.ctl.pad else "E", HORIZONTAL_ALIGNMENT_CENTER, 38, 26, Color("191c1e"))
	_over.draw_string(f, o + Vector2(66, 40), s, HORIZONTAL_ALIGNMENT_LEFT, -1, 28, Ui.INK)

## the ring closes: strike when both circles meet
func _juggle(J: Tasks.Juggle) -> void:
	if not _count:
		return
	for i in 3:
		var p := Vector2(_track.get_global_rect().end.x - 90.0 + i * 34.0, _count.get_global_rect().get_center().y)
		if i < J.lives:
			_over.draw_circle(p, 11, Ui.GOLD)
		else:
			_over.draw_arc(p, 10, 0, TAU, 24, Ui.DIM, 3, true)
	if not J.go:
		return
	var h: SimP = R.hero
	var at := Vector3(h.x + sin(h.h) * 0.42, 0.4, h.z + cos(h.h) * 0.42)
	if R.cam.is_position_behind(at):
		return
	var q: Vector2 = R.cam.unproject_position(at)
	var hit: bool = absf(J.u - 1.0) * J.T < 0.12
	_over.draw_arc(q, 46, 0, TAU, 48, Color("7fd069") if hit else Ui.INK, 7, true)
	_over.draw_arc(q, 46.0 * (1.0 + maxf(0.0, 1.0 - J.u) * 2.4), 0, TAU, 64, Ui.GOLD, 5, true)

## signpost to the next thing: over the place, or at the edge of the picture
func _sign() -> void:
	var t = R.target()
	if t == null:
		return
	var d: float = Vector2(t.x - R.hero.x, t.y - R.hero.z).length()
	if d < 5.0:
		return
	var at := Vector3(t.x, 1.9, t.y)
	var l: Vector3 = R.cam.global_transform.affine_inverse() * at
	var front: bool = l.z < -0.3
	var p := Vector2(l.x, -l.y)
	if front:
		p = R.cam.unproject_position(at) - size / 2.0
	else:
		p = Vector2(l.x, absf(l.z) * 0.4).normalized() * size.x
	var m: Vector2 = size / 2.0 - Vector2(90, 190)
	var k: float = maxf(absf(p.x) / m.x, absf(p.y) / m.y)
	var off: bool = k > 1.0 or not front
	if off:
		p /= maxf(k, 0.001)
	var c: Vector2 = size / 2.0 + p
	var a: float = p.angle() if off else PI / 2.0
	var tri := PackedVector2Array()
	for q in [Vector2(24, 0), Vector2(-10, 17), Vector2(-4, 0), Vector2(-10, -17)]:
		tri.append(c + q.rotated(a))
	_over.draw_colored_polygon(tri, Ui.GOLD)
	tri.append(tri[0])
	_over.draw_polyline(tri, Color("14181b"), 3, true)
	var f: Font = Kit.font("saira-800")
	var s: String = "%d m" % roundi(d)
	var o: Vector2 = c + Vector2(-60, -30 if not off or p.y > -m.y * 0.8 else 52)
	_over.draw_string_outline(f, o, s, HORIZONTAL_ALIGNMENT_CENTER, 120, 28, 9, Color(0.05, 0.06, 0.07, 0.85))
	_over.draw_string(f, o, s, HORIZONTAL_ALIGNMENT_CENTER, 120, 28, Ui.INK)

func _dots() -> void:
	var o := Vector2(size.x - 40.0 - D / 2.0, 34.0 + D / 2.0)
	var a: float = PI + R.yaw
	var S: float = D / 2.0 / VIEW
	var lim: float = D / 2.0 - 16.0
	var dot := func(x: float, z: float, r: float, c: Color, hold: bool) -> void:
		var p: Vector2 = Vector2(x - R.hero.x, z - R.hero.z).rotated(a) * S
		if p.length() > lim:
			if not hold:
				return
			p = p.normalized() * lim
		_over.draw_circle(o + p, r + 2.0, Color("14181b"))
		_over.draw_circle(o + p, r, c)
	for m in R.city.movers:
		dot.call(m.s.x, m.s.z, 4.5, Color("e9e6df"), false)
	dot.call(R.m.ball.px, R.m.ball.pz, 4.0, Color.WHITE, false)
	if R.task:
		for q in R.task.marks:
			dot.call(q.x, q.y, 7.0, Ui.GOLD, true)
	else:
		for id in R.marks:
			var k: int = R.marks[id].get_meta("on", 0)
			if k:
				dot.call(R.npcs[id].x, R.npcs[id].z, 7.0 if k == 2 else 5.0, Ui.GOLD if k == 2 else Color("a9b1b4"), k == 2)
	var tri := PackedVector2Array()
	for q in [Vector2(0, -13), Vector2(9, 10), Vector2(0, 5), Vector2(-9, 10)]:
		tri.append(o + q.rotated(a - R.hero.h + PI))
	_over.draw_colored_polygon(tri, Ui.INK)
	tri.append(tri[0])
	_over.draw_polyline(tri, Color("14181b"), 2, true)
