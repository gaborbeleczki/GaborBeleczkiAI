## Everything drawn over a running match.
class_name Hud
extends Control

var m: SimMatch
var v: MatchView
var clubs: Array
var radar_on: bool = true
var live: bool = false
var hints: bool = false
var _ours: bool = false
var ctl: Controls
var score_t: float = 0.0
var _toasts: VBoxContainer
var _line: Label
var _line_box: PanelContainer
var _line_t: float = 0.0
var _banner: Control
var _ban: Dictionary = {}
var _ban_t: float = -1.0
var _rep: PanelContainer
var _was: String = ""
var _cols: Array ## club colours that can be seen on a dark panel

func _init(m_: SimMatch, v_: MatchView, clubs_: Array) -> void:
	m = m_
	v = v_
	clubs = clubs_
	_cols = Ui.bars(v.kits)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	set_anchors_preset(Control.PRESET_FULL_RECT)
	theme = Ui.theme()
	_toasts = Ui.col([], 8, BoxContainer.ALIGNMENT_BEGIN)
	_toasts.set_anchors_preset(Control.PRESET_TOP_WIDE)
	_toasts.offset_top = 34
	_toasts.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_toasts)
	_line = Ui.label("", 27, "archivo-500", Ui.INK, HORIZONTAL_ALIGNMENT_CENTER)
	_line_box = Ui.panel(_line, 14, Color(Ui.DARK, 0.82))
	_line_box.set_anchors_and_offsets_preset(Control.PRESET_CENTER_BOTTOM)
	_line_box.grow_horizontal = Control.GROW_DIRECTION_BOTH
	_line_box.grow_vertical = Control.GROW_DIRECTION_BEGIN
	_line_box.offset_bottom = -26
	_line_box.visible = false
	add_child(_line_box)
	_rep = Ui.panel(Ui.row([Ui.label(Txt.t("replay"), 34, "saira-800", Color("191c1e")), Ui.label(Txt.t("skip") + ": Enter / A", 20, "archivo-700", Color("191c1e"))], 18), 12, Ui.GOLD)
	_rep.set_anchors_and_offsets_preset(Control.PRESET_TOP_RIGHT)
	_rep.grow_horizontal = Control.GROW_DIRECTION_BEGIN
	_rep.offset_right = -40
	_rep.offset_top = 34
	_rep.visible = false
	add_child(_rep)

func toast(a: String, b: String = "", c: Color = Ui.INK, sec: float = 2.6) -> void:
	var l: Array = [Ui.label(a, 34, "saira-800", c, HORIZONTAL_ALIGNMENT_CENTER)]
	if b != "":
		l.append(Ui.label(b, 22, "archivo-500", Ui.INK, HORIZONTAL_ALIGNMENT_CENTER))
	var p: PanelContainer = Ui.panel(Ui.col(l, 0), 12, Color(Ui.DARK, 0.86))
	p.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	p.custom_minimum_size.x = 300
	p.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_toasts.add_child(p)
	if _toasts.get_child_count() > 3:
		_toasts.get_child(0).free()
	var tw: Tween = p.create_tween()
	p.modulate.a = 0.0
	tw.tween_property(p, "modulate:a", 1.0, 0.15)
	tw.tween_interval(sec)
	tw.tween_property(p, "modulate:a", 0.0, 0.35)
	tw.tween_callback(p.queue_free)

func say(s: String, pri: int) -> void:
	if pri == 0 and _line_t > 1.0:
		return
	_line.text = s
	_line_box.visible = true
	_line_box.reset_size()
	_line_t = 3.0 + s.length() * 0.035

func goal(team: int, a: String, b: String) -> void:
	_ban = { "c": v.kits[team].c1, "a": a, "b": b }
	_ban_t = 0.0

func goal_off() -> void:
	_ban_t = -1.0

func replay(on: bool) -> void:
	_rep.visible = on
	_rep.reset_size()

func _process(dt: float) -> void:
	if _line_t > 0.0:
		_line_t -= dt
		if _line_t <= 0.0:
			_line_box.visible = false
	if _ban_t >= 0.0:
		_ban_t += dt
	var s: String = "%d%d" % [m.score[0], m.score[1]]
	if s != _was:
		_was = s
		score_t = 1.0
	score_t = maxf(0.0, score_t - dt * 1.2)
	queue_redraw()

func _text(s: String, x: float, y: float, fs: int, f: String, c: Color, w: float = -1.0, al: int = HORIZONTAL_ALIGNMENT_LEFT) -> void:
	draw_string(Kit.font(f), Vector2(x, y), s, al as HorizontalAlignment, w, fs, c)

func clock_text() -> String:
	var end: float = m.half * 45.0 if m.half <= 2 else 90.0 + (m.half - 2) * 15.0
	var k: float = minf(m.clock, end)
	return "%d:%02d" % [int(k), int(fmod(k, 1.0) * 60.0)]

func _draw() -> void:
	if v.intro > 0.0:
		return
	_board()
	var cine: bool = v.rep != null or _ban_t >= 0.0 or v.close_t > 0.0 or m.phase == "full"
	if m.pens[0].size() or m.shoot:
		_pens()
	if _ban_t >= 0.0 and v.rep == null:
		_goal_banner()
	if cine:
		return
	if live and m.ctrl:
		_player(m.ctrl)
		if hints and m.pens[0].is_empty() and not m.shoot:
			_hints(m.ctrl)
	if radar_on:
		_radar()

func _board() -> void:
	var x: float = 40.0
	var y: float = 34.0
	draw_style_box(Ui.box(Color(Ui.DARK, 0.92), 0, 4), Rect2(x, y, 402, 58))
	for i in 2:
		var bx: float = x if i == 0 else x + 188.0
		draw_rect(Rect2(bx + (0.0 if i == 0 else 98.0), y, 10, 58), _cols[i])
		_text(m.cfg.teams[i].code, bx + (16.0 if i == 0 else 0.0), y + 42, 38, "saira-800", Ui.INK, 92, HORIZONTAL_ALIGNMENT_CENTER)
	draw_rect(Rect2(x + 108, y, 80, 58), Ui.GOLD.lerp(Color.WHITE, score_t))
	_text("%d–%d" % [m.score[0], m.score[1]], x + 108, y + 43, 40, "saira-800", Color("191c1e"), 80, HORIZONTAL_ALIGNMENT_CENTER)
	_text(clock_text(), x + 298, y + 41, 34, "saira-600", Ui.INK, 104, HORIZONTAL_ALIGNMENT_CENTER)
	var end: float = m.half * 45.0 if m.half <= 2 else 90.0 + (m.half - 2) * 15.0
	if m.clock > end - 0.5 and not m.shoot and m.phase != "full":
		draw_style_box(Ui.box(Color(Ui.DARK, 0.92), 0, 4), Rect2(x + 408, y, 62, 58))
		_text("+%d" % int(m.added), x + 408, y + 41, 34, "saira-800", Ui.GOLD, 62, HORIZONTAL_ALIGNMENT_CENTER)

func _pens() -> void:
	for i in 2:
		var y: float = 110.0 + i * 40.0
		var n: int = maxi(5, m.pens[i].size())
		draw_style_box(Ui.box(Color(Ui.DARK, 0.88), 0, 4), Rect2(40, y, 96 + n * 32, 36))
		_text(m.cfg.teams[i].code, 40, y + 27, 26, "saira-800", Ui.INK, 84, HORIZONTAL_ALIGNMENT_CENTER)
		for j in n:
			var p := Vector2(140 + j * 32, y + 18)
			if j >= m.pens[i].size():
				draw_arc(p, 9, 0, TAU, 24, Ui.DIM, 2.5, true)
			elif m.pens[i][j]:
				draw_circle(p, 10, Color("7fd069"))
			else:
				draw_line(p - Vector2(8, 8), p + Vector2(8, 8), Color("e2553a"), 5)
				draw_line(p - Vector2(8, -8), p + Vector2(8, -8), Color("e2553a"), 5)

func _goal_banner() -> void:
	var k: float = ease(clampf(_ban_t / 0.35, 0.0, 1.0), 0.3)
	var y: float = size.y - 270.0
	var ink: Color = Ui.on(_ban.c)
	draw_rect(Rect2(0, y, 560.0 * k, 130), Color(_ban.c))
	draw_rect(Rect2(560.0 * k, y, 700.0 * k, 130), Color(Ui.DARK, 0.94))
	if k > 0.9:
		_text(Txt.t("goal") + "!", 40, y + 99, 94, "saira-800", ink, 500, HORIZONTAL_ALIGNMENT_CENTER)
		_text(_ban.a, 600, y + 64, 50, "saira-800", Ui.INK, 640)
		_text(_ban.b, 600, y + 106, 28, "archivo-500", Ui.DIM, 640)

## the buttons that matter right now
## does this team have the ball? Between two touches and during a pass it still belongs to whoever had it
static func ours(g: SimMatch, team: int, was: bool) -> bool:
	if g.held:
		return g.held.team == team
	if g.owner:
		return g.owner.team == team
	return was

func _hints(c: SimP) -> void:
	_ours = ours(m, int(c.team), _ours)
	var pad: bool = ctl.pad
	var L: Array
	var r = m.restart
	if r and not r.kicked and r.taker == c: # corner, free kick, throw-in ...
		L = [["Space", "A", Txt.t("a_pass")], ["WASD", "L", Txt.L("Irány", "Aim")]]
		if r.type != "throw":
			L.insert(1, ["L", "X", Txt.L("Beadás", "Cross")] if r.type == "corner" else ["K", "B", Txt.L("Lövés", "Shoot")])
	elif r and r.team == c.team or not r and _ours:
		L = [["Space", "A", Txt.t("a_pass")], ["K", "B", Txt.L("Lövés", "Shoot")], ["I", "Y", Txt.t("a_through")], ["L", "X", Txt.L("Ívelés", "Lob")], ["Shift", "RT", Txt.t("a_sprint")]]
	else:
		L = [["Space", "A", Txt.L("Letámadás", "Press")], ["K", "B", Txt.t("a_tackle")], ["L", "X", Txt.t("a_slide")], ["Q", "LB", Txt.L("Váltás", "Switch")], ["Shift", "RT", Txt.t("a_sprint")]]
	var x: float = 40.0
	var y: float = size.y - 138.0
	var kf: Font = Kit.font("archivo-700")
	var tf: Font = Kit.font("archivo-500")
	for h in L:
		var k: String = h[1 if pad else 0]
		var kw: float = maxf(32.0, kf.get_string_size(k, HORIZONTAL_ALIGNMENT_LEFT, -1, 20).x + 18.0)
		draw_style_box(Ui.box(Color(Ui.INK, 0.92), 0, 5), Rect2(x, y, kw, 32))
		draw_string(kf, Vector2(x, y + 23), k, HORIZONTAL_ALIGNMENT_CENTER, kw, 20, Color("191c1e"))
		x += kw + 8.0
		var tw: float = tf.get_string_size(h[2], HORIZONTAL_ALIGNMENT_LEFT, -1, 21).x
		draw_string_outline(tf, Vector2(x, y + 23), h[2], HORIZONTAL_ALIGNMENT_LEFT, -1, 21, 8, Color(0.05, 0.06, 0.07, 0.85))
		draw_string(tf, Vector2(x, y + 23), h[2], HORIZONTAL_ALIGNMENT_LEFT, -1, 21, Ui.INK)
		x += tw + 24.0

func _player(c: SimP) -> void:
	var y: float = size.y - 92.0
	draw_style_box(Ui.box(Color(Ui.DARK, 0.86), 0, 4), Rect2(40, y, 330, 58))
	draw_rect(Rect2(40, y, 62, 58), Color(v.kits[c.team].c1))
	_text(str(int(c.def.num)), 40, y + 43, 40, "saira-800", Ui.on(v.kits[c.team].c1), 62, HORIZONTAL_ALIGNMENT_CENTER)
	_text(c.def.short, 116, y + 32, 27, "archivo-700", Ui.INK, 244)
	draw_rect(Rect2(116, y + 42, 236, 6), Color(1, 1, 1, 0.12))
	draw_rect(Rect2(116, y + 42, 236.0 * c.st, 6), Color("7fd069") if c.st > 0.5 else (Ui.GOLD if c.st > 0.25 else Color("e2553a")))
	var h: Vector3 = v.hum[int(c.i)].position + Vector3(0, c.def.height + 0.62, 0)
	if not v.cam.is_position_behind(h):
		var p: Vector2 = v.cam.unproject_position(h)
		var f: Font = Kit.font("archivo-700")
		draw_string_outline(f, p + Vector2(-150, -12), c.def.short, HORIZONTAL_ALIGNMENT_CENTER, 300, 22, 7, Color(0, 0, 0, 0.65))
		draw_string(f, p + Vector2(-150, -12), c.def.short, HORIZONTAL_ALIGNMENT_CENTER, 300, 22, Ui.INK)

func _radar() -> void:
	var W: float = 330.0
	var H: float = 214.0
	var o := Vector2(size.x - W - 40.0, size.y - H - 34.0)
	draw_style_box(Ui.box(Color(Ui.DARK, 0.66), 0, 4), Rect2(o, Vector2(W, H)))
	var sx: float = (W - 20.0) / (m.L2 * 2.0)
	var sz: float = (H - 20.0) / (m.W2 * 2.0)
	var at := func(x: float, z: float) -> Vector2: return o + Vector2(W / 2.0 + x * sx, H / 2.0 + z * sz)
	var c := Color(Ui.INK, 0.42)
	draw_rect(Rect2(o + Vector2(10, 10), Vector2(W - 20, H - 20)), c, false, 1.5)
	draw_line(o + Vector2(W / 2, 10), o + Vector2(W / 2, H - 10), c, 1.5)
	draw_arc(o + Vector2(W / 2, H / 2), 9.15 * sx, 0, TAU, 32, c, 1.5, true)
	for s in [0.0, 1.0]:
		draw_rect(Rect2(o + Vector2(10 + s * (W - 20 - 16.5 * sx), H / 2 - 20 * sz), Vector2(16.5 * sx, 40 * sz)), c, false, 1.5)
	for p: SimP in m.ps:
		if p.off:
			continue
		var k: Color = Color(v.kits[2 + p.team].c1) if p.gk else _cols[int(p.team)]
		var q: Vector2 = at.call(p.x, p.z)
		var me: bool = p == m.ctrl and live
		draw_circle(q, 8.5 if me else 6.5, Ui.GOLD if me else (Color(1, 1, 1, 0.9) if p.team == 0 else Color(0, 0, 0, 0.85)))
		draw_circle(q, 5.5 if me else 5.0, k)
	draw_circle(at.call(m.ball.px, m.ball.pz), 4.5, Color.BLACK)
	draw_circle(at.call(m.ball.px, m.ball.pz), 3.5, Color.WHITE)
