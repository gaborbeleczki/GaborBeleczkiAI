## Choose two clubs and the evening; both captains are already standing on the pitch in the right shirts.
class_name Menu
extends Node3D

signal start(o: Dictionary)
signal tour()

const HALVES: Array = [2, 3, 4, 5, 8, 10]
const TOD: Array = ["day", "golden", "dusk", "night"]
const WEATHER: Array = ["clear", "cloudy", "rain", "snow", "fog"]

var db: GameDb
var lib: HumanLib
var set_: Settings
var snd: Sound
var _ui := CanvasLayer.new()
var _root: Control
var _sides: Array = [{}, {}]
var _men: Array = [null, null]
var _dirty: float = 0.0
var _busy: bool = false
var _go: bool = false
var _t: float = 0.0
var _cam := Camera3D.new()

func _init(db_: GameDb, lib_: HumanLib, s: Settings, snd_: Sound) -> void:
	db = db_
	lib = lib_
	set_ = s
	snd = snd_

func _ready() -> void:
	var we := WorldEnvironment.new()
	var e := Environment.new()
	e.background_mode = Environment.BG_COLOR
	e.background_color = Color("0c1012")
	e.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	e.ambient_light_color = Color("9fb4c8")
	e.ambient_light_energy = 0.55
	e.tonemap_mode = Environment.TONE_MAPPER_AGX
	e.adjustment_enabled = true
	e.adjustment_contrast = 1.15
	e.adjustment_saturation = 1.2
	e.fog_enabled = true
	e.fog_mode = Environment.FOG_MODE_DEPTH
	e.fog_light_color = Color(0.041, 0.078, 0.060).linear_to_srgb() # as the foot of the backdrop
	e.fog_depth_begin = 5.0
	e.fog_depth_end = 17.0
	e.fog_density = 1.0
	e.ssao_enabled = set_.quality > 1
	we.environment = e
	add_child(we)
	for l in [[Vector3(2.2, 3.0, 4.0), 1.45, Color("fff3e2"), true], [Vector3(-4.0, 3.4, -3.0), 1.5, Color("bcd4ff"), false], [Vector3(4.0, 3.0, -3.4), 1.1, Color("ffe0b8"), false]]:
		var d := DirectionalLight3D.new()
		d.basis = Basis.looking_at(-l[0].normalized())
		d.light_energy = l[1]
		d.light_color = l[2]
		d.shadow_enabled = l[3]
		d.light_angular_distance = 1.5
		d.directional_shadow_max_distance = 14.0
		add_child(d)
	var g := MeshInstance3D.new()
	g.mesh = PlaneMesh.new()
	g.mesh.size = Vector2(60, 40)
	g.mesh.material = MeshKit.shader("res://stadium/pitch.gdshader", { "size": Vector2(105, 68), "line_col": MeshKit.lin(Color("f3f5f0")) })
	add_child(g)
	var back := MeshInstance3D.new()
	back.mesh = QuadMesh.new()
	back.mesh.size = Vector2(46, 14)
	back.mesh.material = MeshKit.shader("res://game/backdrop.gdshader")
	back.position = Vector3(0, 7, -17)
	back.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(back)
	_cam.fov = 30
	add_child(_cam)
	_ui.layer = 1
	add_child(_ui)
	_show()

func _league(i: int) -> Array:
	return db.nations if i == db.leagues.size() else db.clubs_of(db.leagues[i].id)

func _name(c: Dictionary) -> String:
	return title(c)

func _lists() -> Array:
	return db.leagues.map(func(l) -> String: return l.name) + [Txt.t("nations")]

func _league_of(id: String) -> int:
	for i in db.leagues.size():
		if db.leagues[i].id == id:
			return i
	return db.leagues.size()

func _show() -> void:
	if _root:
		_root.queue_free()
	_root = Control.new()
	_root.theme = Ui.theme()
	_root.set_anchors_preset(Control.PRESET_FULL_RECT)
	_ui.add_child(_root)
	var top: Control = Ui.row([Ui.col([Ui.label("GRUND", 92, "saira-800", Ui.GOLD), Ui.label(Txt.t("tagline"), 25, "archivo-500")], -14), Ui.wide(Ui.gap(1)), Ui.button("English" if Txt.hu else "Magyar", func() -> void:
		set_.lang = "en" if Txt.hu else "hu"
		set_.apply(self)
		set_.save()
		_show()), Ui.button(Txt.t("settings"), _settings), Ui.button(Txt.t("controls"), func() -> void: _sheet(Txt.t("controls"), Play.help())), Ui.button(Txt.L("Kilépés", "Quit"), func() -> void: get_tree().quit())], 14)
	for b in top.get_children():
		b.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
	top.set_anchors_and_offsets_preset(Control.PRESET_TOP_WIDE)
	top.offset_left = 56
	top.offset_right = -56
	top.offset_top = 30
	_root.add_child(top)
	for i in 2:
		_side(i)
	# the evening
	var opt := func(k: String, key: String, items: Array) -> Ui.Pick:
		var p := Ui.Pick.new(k, items, set_.get(key), 200)
		p.changed.connect(func(n: int) -> void:
			set_.set(key, n)
			snd.hit("move"))
		return p
	var who: Ui.Pick = opt.call(Txt.t("you_play"), "side", [Txt.t("home"), Txt.t("away"), Txt.t("watch")])
	var row1: Control = Ui.row([who, opt.call(Txt.t("difficulty"), "level", ["d0", "d1", "d2", "d3"].map(Txt.t)), opt.call(Txt.t("length"), "half", HALVES.map(func(h: int) -> String: return "%d %s" % [h, Txt.t("minutes")])), opt.call(Txt.t("tod"), "tod", TOD.map(Txt.t)), opt.call(Txt.t("weather"), "weather", WEATHER.map(Txt.t)), opt.call(Txt.t("ko_rule"), "ko", ["ko_draw", "ko_et", "ko_pens"].map(Txt.t))], 14)
	var go: Button = Ui.button(Txt.t("start"), _start, true)
	go.add_theme_font_size_override("font_size", 34)
	go.custom_minimum_size = Vector2(420, 76)
	var far: Button = Ui.button(Txt.L("Világjárás", "World tour"), func() -> void:
		if not _go:
			_go = true
			set_.save()
			snd.hit("click")
			tour.emit())
	far.add_theme_font_size_override("font_size", 34)
	far.custom_minimum_size = Vector2(420, 76)
	far.name = "Tour"
	var low: Control = Ui.panel(Ui.col([row1, Ui.row([far, go], 18, BoxContainer.ALIGNMENT_CENTER)], 22), 26, Color(Ui.PANEL, 0.9))
	low.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_WIDE)
	low.grow_vertical = Control.GROW_DIRECTION_BEGIN
	low.offset_left = 56
	low.offset_right = -56
	low.offset_bottom = -40
	_root.add_child(low)
	# left and right change a setting, so down and up walk along the row
	chain(row1.get_children() + [go])
	go.grab_focus.call_deferred()
	_dirty = 0.01

func _side(i: int) -> void:
	var s: Dictionary = {}
	_sides[i] = s
	var at: Array = set_.home if i == 0 else set_.away
	s.lg = _league_of(at[0])
	var L: Array = _league(s.lg)
	s.n = clampi(at[1], 0, L.size() - 1)
	var lp := Ui.Pick.new(Txt.t("home") if i == 0 else Txt.t("away"), _lists(), s.lg, 440)
	var cp := Ui.Pick.new("", L.map(_name), s.n, 440)
	s.info = VBoxContainer.new()
	s.info.add_theme_constant_override("separation", 4)
	lp.changed.connect(func(k: int) -> void:
		s.lg = k
		s.n = 0
		cp.set_items(_league(k).map(_name), 0)
		_changed(i))
	cp.changed.connect(func(k: int) -> void:
		s.n = k
		_changed(i))
	var rnd: Button = Ui.button(Txt.t("random"), func() -> void:
		s.lg = randi() % (db.leagues.size() + 1)
		s.n = randi() % _league(s.lg).size()
		lp.set_items(_lists(), s.lg)
		cp.set_items(_league(s.lg).map(_name), s.n)
		_changed(i))
	var p: Control = Ui.panel(Ui.col([lp, cp, s.info, rnd], 12), 26, Color(Ui.PANEL, 0.9))
	p.set_anchors_and_offsets_preset(Control.PRESET_TOP_LEFT if i == 0 else Control.PRESET_TOP_RIGHT)
	if i:
		p.grow_horizontal = Control.GROW_DIRECTION_BEGIN
	p.offset_left = 56 if i == 0 else 0
	p.offset_right = 0 if i == 0 else -56
	p.offset_top = 190
	_root.add_child(p)
	_info(i)

func _changed(i: int) -> void:
	snd.hit("move")
	var s: Dictionary = _sides[i]
	var v: Array = [db.leagues[s.lg].id if s.lg < db.leagues.size() else "nat", s.n]
	if i == 0:
		set_.home = v
	else:
		set_.away = v
	_info(i)
	_dirty = 0.22

func _club(i: int) -> Dictionary:
	return _league(_sides[i].lg)[_sides[i].n]

func _info(i: int) -> void:
	var c: Dictionary = _club(i)
	var team = SimSetup.teamOf(db, c)
	_sides[i].team = team
	var line := func(ps: Array) -> String:
		var a: Array = team.xi.filter(func(p) -> bool: return p.pos in ps).map(func(p) -> float: return p.ovr)
		var sum: float = 0.0
		for x in a:
			sum += x
		return str(roundi(sum / a.size())) if a.size() else "–"
	var b: VBoxContainer = _sides[i].info
	Ui.clear(b)
	var nums: Array = []
	for q in [["att", ["ST", "LW", "RW", "AM"]], ["mid", ["CM", "DM", "AM", "LM", "RM"]], ["def", ["CB", "LB", "RB", "GK"]]]:
		nums.append(Ui.wide(Ui.col([Ui.label(line.call(q[1]), 46, "saira-800", Ui.GOLD, HORIZONTAL_ALIGNMENT_CENTER), Ui.label(Txt.t(q[0]), 19, "archivo-500", Ui.DIM, HORIZONTAL_ALIGNMENT_CENTER)], -6)))
	b.add_child(Ui.row([Ui.Crest.new(c, 84), Ui.col([Ui.label(_name(c), 34, "saira-800"), Ui.label(c.get("st", Txt.L("Nemzeti Aréna", "National Arena")), 20, "archivo-500", Ui.DIM), Ui.label(Txt.t("formation") + " " + team.tac.formation, 20, "archivo-500", Ui.DIM)], -2)], 18))
	b.add_child(Ui.row(nums, 8))

## the best outfield player of each side poses in the middle
func _dress() -> void:
	_busy = true
	var K: Array = Kit.match_kits(_club(0).kit, _club(1).kit)
	var want: Array = []
	var views: Array = []
	for i in 2:
		var c: Dictionary = _club(i)
		var best = null
		for p in _sides[i].team.xi:
			if p.pos != "GK" and (best == null or p.ovr > best.ovr):
				best = p
		want.append(best)
		views.append(Kit.sheet(self, lib.seams, K[i], c.code, "" if c.has("iso") else Kit.sponsor_of(c.id), 2048 if set_.quality > 0 else 1024))
		views.append(Kit.player_print(self, K[i], best.num, best.short, c.has("iso"), 512))
	var tex: Array = await Kit.bake(views)
	var out: Array = [null, null]
	var L: HumanLib = lib # the menu may be gone before this is finished
	await Jobs.each(func(i: int) -> void: out[i] = Human.prepare(L, Human.look_of(want[i]), { "outfit": "kit", "map": tex[i * 2], "print": tex[i * 2 + 1], "boots": Kit.BOOTS[JS.hash_("b" + str(int(want[i].id))) % Kit.BOOTS.size()], "band": Kit.band(K[i]), "lods": true }), 2)
	for i in 2:
		if _men[i]:
			_men[i].queue_free()
		var h: Human = out[i]
		h.position = Vector3(-0.62 if i == 0 else 0.62, 0, 0)
		h.rotation.y = 0.28 if i == 0 else -0.28
		add_child(h)
		_men[i] = h
	_busy = false

func _process(dt: float) -> void:
	_t += dt
	_cam.look_at_from_position(Vector3(sin(_t * 0.17) * 0.5, 1.15, 5.7), Vector3(0, 0.66, 0))
	if _dirty > 0.0 and not _busy:
		_dirty -= dt
		if _dirty <= 0.0:
			_dirty = 0.0
			_dress()
	for h in _men:
		if h:
			var a: Animator = h.an
			a.at_x = h.position.x
			a.at_z = h.position.z
			a.at_h = h.rotation.y
			a.look = Vector3(sin(_t * 0.3 + h.position.x) * 1.5 - h.rotation.y * 5.0, 1.45, 5)
			a.update(minf(dt, 0.05))
			h.show_pose()

func _sheet(title: String, body: Control) -> void:
	var o := Control.new()
	o.set_anchors_preset(Control.PRESET_FULL_RECT)
	var dim := ColorRect.new()
	dim.color = Color(0, 0, 0, 0.6)
	dim.set_anchors_preset(Control.PRESET_FULL_RECT)
	o.add_child(dim)
	var c := CenterContainer.new()
	c.set_anchors_preset(Control.PRESET_FULL_RECT)
	o.add_child(c)
	var b: Button = Ui.button(Txt.t("back"), func() -> void:
		set_.save()
		_show(), true)
	b.size_flags_horizontal = Control.SIZE_SHRINK_END
	c.add_child(Ui.panel(Ui.col([Ui.label(title, 48, "saira-800"), body, b], 24), 44))
	_root.add_child(o)
	for k in _root.get_children(): # what lies behind cannot be reached
		if k != o:
			k.process_mode = Node.PROCESS_MODE_DISABLED
			_freeze(k)
	b.grab_focus.call_deferred()

func _freeze(n: Node) -> void:
	if n is Control:
		n.focus_mode = Control.FOCUS_NONE
	for c in n.get_children():
		_freeze(c)

## all settings as two columns; "after" is told about every change
static func options(set_: Settings, snd: Sound, after: Callable, w: float = 420.0) -> Array:
	var onoff: Array = [Txt.t("off"), Txt.t("on")]
	var mk := func(k: String, items: Array, i: int, f: Callable) -> Ui.Pick:
		var p := Ui.Pick.new(k, items, i, w)
		p.changed.connect(func(n: int) -> void:
			f.call(n)
			after.call()
			snd.hit("move"))
		return p
	var cams: Array = ["tele", "high", "end", "pro"]
	var both: Array = []
	both.append(mk.call(Txt.t("quality"), [Txt.L("Automatikus", "Automatic")] + ["q_low", "q_medium", "q_high", "q_ultra"].map(Txt.t), 0 if set_.auto else set_.quality + 1, func(n: int) -> void:
		set_.auto = n == 0
		if set_.auto:
			set_.cap = Settings.AUTO.size() - 1
			set_.pick()
			both[1].set_items(both[1].items, 0)
		else:
			set_.quality = n - 1
			both[1].set_items(both[1].items, set_.scale + 1)))
	both.append(mk.call(Txt.L("Felbontás", "Resolution"), [Txt.L("Automatikus", "Automatic"), "100%", "77%", "59%"], 0 if set_.auto else set_.scale + 1, func(n: int) -> void:
		set_.auto = n == 0
		if set_.auto:
			set_.cap = Settings.AUTO.size() - 1
			set_.pick()
		else:
			set_.scale = n - 1
		both[0].set_items(both[0].items, 0 if set_.auto else set_.quality + 1)))
	var a: Control = Ui.col([both[0], both[1],
		mk.call(Txt.t("fullscreen"), onoff, int(set_.full), func(n: int) -> void: set_.full = n == 1),
		mk.call(Txt.t("vol"), range(11).map(func(n: int) -> String: return "%d%%" % (n * 10)), roundi(set_.vol * 10.0), func(n: int) -> void: set_.vol = n / 10.0)], 14)
	var b: Control = Ui.col([mk.call(Txt.t("camera"), cams.map(func(c: String) -> String: return Txt.t("cam_" + c)), cams.find(set_.cam), func(n: int) -> void: set_.cam = cams[n]),
		mk.call(Txt.t("radar"), onoff, int(set_.radar), func(n: int) -> void: set_.radar = n == 1),
		mk.call(Txt.L("Gombok a képernyőn", "Buttons on screen"), onoff, int(set_.hints), func(n: int) -> void: set_.hints = n == 1),
		mk.call(Txt.t("commentary"), onoff, int(set_.text), func(n: int) -> void: set_.text = n == 1)], 14)
	return [a, b]

func _settings() -> void:
	var c: Array = options(set_, snd, func() -> void: set_.apply(self))
	_sheet(Txt.t("settings"), Ui.row(c, 40))
	# down and up walk through the left column, then the right one
	chain(c[0].get_children() + c[1].get_children())

## down and up walk along the list
static func chain(l: Array) -> void:
	for i in l.size() - 1:
		l[i].focus_neighbor_bottom = l[i].get_path_to(l[i + 1])
		l[i + 1].focus_neighbor_top = l[i + 1].get_path_to(l[i])

func _start() -> void:
	if _go:
		return
	_go = true
	while _busy:
		await get_tree().process_frame
	set_.save()
	snd.hit("click")
	var A: Dictionary = _club(0)
	var B: Dictionary = _club(1)
	var o: Dictionary = event(db, set_, A, B, TOD[set_.tod], WEATHER[set_.weather], randi() % 100000)
	o.cfg.human = -1 if set_.side == 2 else set_.side
	if set_.ko:
		o.cfg.penalties = true
		o.cfg.extraTime = set_.ko == 1
	start.emit(o)

static func title(c: Dictionary) -> String:
	return c.hu if Txt.hu and c.has("hu") else c.name

## everything a match in A's stadium needs to know
static func event(db_: GameDb, s: Settings, A: Dictionary, B: Dictionary, tod: String, w: String, seed_: int) -> Dictionary:
	var cfg = SimSetup.baseCfg(SimSetup.teamOf(db_, A), SimSetup.teamOf(db_, B), seed_, HALVES[s.half] * 60.0)
	cfg.teams[0].name = title(A)
	cfg.teams[1].name = title(B)
	cfg.difficulty = s.level
	cfg.surface = "wet" if w == "rain" else ("snow" if w == "snow" else "grass")
	cfg.wind = JS.v3(randf_range(-2.5, 2.5), 0.0, randf_range(-2.5, 2.5))
	return { "cfg": cfg, "clubs": [A, B], "kits": Kit.match_kits(A.kit, B.kit), "sponsors": [A, B].map(func(c: Dictionary) -> String: return "" if c.has("iso") else Kit.sponsor_of(c.id)), "stadium": { "name": A.get("st", Txt.L("Nemzeti Aréna", "National Arena")), "capacity": float(A.get("cap", 58000)), "seed": int(A.id), "c1": A.kit[1], "c2": A.kit[2], "L": 105.0, "W": 68.0, "fill": 0.93 }, "tod": tod, "weather": w, "quality": s.quality, "cam": s.cam, "radar": s.radar, "text": s.text }
