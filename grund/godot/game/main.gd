## Start of the game: loads the data, then switches between menu and match.
extends Node

var lib := HumanLib.new()
var db: GameDb
var cfg: Settings
var snd := Sound.new()
var menu: Menu
var play: Play
var tour: WorldTour
var robot: Robot
var _speed: Label
var _ui := CanvasLayer.new()
var _load: Control
var _bar: ColorRect
var _kind: String = "s"

func _ready() -> void:
	get_window().title = "GRUND"
	cfg = Settings.open()
	cfg.apply(self)
	get_window().size_changed.connect(func() -> void: cfg.picture(self))
	_ui.layer = 10
	add_child(_ui)
	add_child(snd)
	_loading(null)
	await get_tree().process_frame
	var out: Dictionary = {}
	var jobs: Array = [Jobs.one(func() -> void: out.snd = snd.make()), Jobs.one(func() -> void: out.db = GameDb.open()), Jobs.one(func() -> void: lib.load_data())]
	for i in jobs.size():
		await Jobs.done(jobs[i])
		_tell((i + 1) / 3.0)
	db = out.db
	snd.use(out.snd)
	_menu()
	if "test" in OS.get_cmdline_user_args():
		robot = Robot.new()
		robot.main = self
		add_child(robot)
		robot.tour(OS.get_cmdline_user_args())

func _exit_tree() -> void:
	Jobs.finish()

func _tell(k: float) -> void:
	if _load:
		_bar.size.x = 760.0 * k

## o: a match, { city = id }, or nothing for the plain title
func _loading(o) -> void:
	if _load:
		_load.queue_free()
	_load = ColorRect.new()
	_load.color = Color("14181b")
	_load.theme = Ui.theme()
	_load.set_anchors_preset(Control.PRESET_FULL_RECT)
	var kids: Array = []
	if o and o.has("city") and o.city is String:
		var c: Dictionary = City.info(o.city)
		kids.append(Ui.label(City.ls(c.country), 30, "archivo-500", Ui.DIM, HORIZONTAL_ALIGNMENT_CENTER))
		kids.append(Ui.label(City.ls(c.name), 150, "saira-800", Ui.GOLD, HORIZONTAL_ALIGNMENT_CENTER))
		kids.append(Ui.label(City.ls(c.intro), 30, "archivo-500", Ui.INK, HORIZONTAL_ALIGNMENT_CENTER))
	elif o:
		var side := func(i: int) -> Control: return Ui.wide(Ui.col([Ui.Crest.new(o.clubs[i], 170), Ui.label(o.cfg.teams[i].name, 48, "saira-800", Ui.INK, HORIZONTAL_ALIGNMENT_CENTER)], 14), 420)
		kids.append(Ui.row([side.call(0), Ui.label("–", 90, "saira-800", Ui.GOLD), side.call(1)], 30, BoxContainer.ALIGNMENT_CENTER))
		kids.append(Ui.label("%s · %s" % [o.stadium.name, Txt.t(o.tod) + ", " + Txt.t(o.weather).to_lower()], 26, "archivo-500", Ui.DIM, HORIZONTAL_ALIGNMENT_CENTER))
	else:
		kids.append(Ui.label("GRUND", 150, "saira-800", Ui.GOLD, HORIZONTAL_ALIGNMENT_CENTER))
	var rail := ColorRect.new()
	rail.color = Color("2c3338")
	rail.custom_minimum_size = Vector2(760, 8)
	rail.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	_bar = ColorRect.new()
	_bar.color = Ui.GOLD
	_bar.size = Vector2(0, 8)
	rail.add_child(_bar)
	kids.append(rail)
	_kind = "s" if not o else ("m" if not o.has("city") else ("w" if o.city is String else "k"))
	if cfg.cold(_kind):
		var why: String = Txt.L("Első indítás: a játék a gépedhez készíti elő a grafikát.\nEz egyszer eltarthat egy percig, utána gyors.", "First start: the game is preparing the graphics for your computer.\nThis can take a minute, but only once.")
		if _kind == "w":
			why = Txt.L("Első világjárás: a játék a gépedhez készíti elő a városokat.\nEz egyszer eltarthat egy-két percig, utána pár másodperc.", "First world tour: the game is preparing the cities for your computer.\nThis can take a minute or two, but only once.")
		kids.append(Ui.label(why, 25, "archivo-700", Ui.INK, HORIZONTAL_ALIGNMENT_CENTER))
	kids.append(Ui.label(Txt.tip() if o and o.has("cfg") else Txt.t("loading"), 25, "archivo-500", Ui.INK, HORIZONTAL_ALIGNMENT_CENTER))
	var c := CenterContainer.new()
	c.set_anchors_preset(Control.PRESET_FULL_RECT)
	c.add_child(Ui.col(kids, 34))
	_load.add_child(c)
	_ui.add_child(_load)

func _loaded() -> void:
	if _load:
		var l: Control = _load
		_load = null
		var tw: Tween = create_tween()
		tw.tween_property(l, "modulate:a", 0.0, 0.4)
		tw.tween_callback(l.queue_free)

## the world tour asks for the loading screen itself: a dictionary shows it, a number moves the bar, null hides it
func _screen(x) -> void:
	if x is Dictionary:
		_loading(x)
	elif x == null:
		_loaded()
		if tour and (tour.roam or tour.play):
			cfg.warmed(_kind)
	else:
		_tell(x)

func _world() -> void:
	_loading({ "city": Hero.load_().get("city", "bud") })
	if menu:
		menu.queue_free()
		menu = null
	await get_tree().process_frame
	tour = WorldTour.new(lib, db, snd, cfg)
	tour.screen = _screen
	tour.quiet = robot != null
	tour.back.connect(func() -> void:
		tour.queue_free()
		tour = null
		_menu())
	add_child(tour)
	tour.start()

func _menu() -> void:
	menu = Menu.new(db, lib, cfg, snd)
	menu.start.connect(_match)
	menu.tour.connect(_world)
	add_child(menu)
	_loaded()
	cfg.warmed("s")

func _match(o: Dictionary) -> void:
	_loading(o)
	if menu:
		menu.queue_free()
		menu = null
	await get_tree().process_frame
	await get_tree().process_frame
	await get_tree().process_frame
	play = Play.new(lib, snd, o, cfg)
	play.quiet = robot != null
	play.done.connect(func(r: Dictionary) -> void:
		var old: Play = play
		play = null
		old.queue_free()
		if r.get("again"):
			o.cfg.seed = float(randi() % 100000)
			for i in 2: # fresh legs
				o.cfg.teams[i] = SimSetup.teamOf(db, o.clubs[i]).merged({ "name": o.cfg.teams[i].name }, true)
			_match(o)
		else:
			_menu())
	add_child(play)
	await play.start(_tell)
	cfg.warmed("m")
	_loaded()

func _process(_dt: float) -> void:
	if _speed:
		_speed.text = "%d FPS · %s · %s %s" % [roundi(Engine.get_frames_per_second()), RenderingServer.get_video_adapter_name(), Txt.t(["q_low", "q_medium", "q_high", "q_ultra"][cfg.quality]), "%d%%" % roundi(get_window().scaling_3d_scale * 100.0)]

func _input(e: InputEvent) -> void:
	if e is InputEventKey and e.pressed and not e.echo and e.physical_keycode == KEY_F3: # how fast is it running?
		if _speed:
			_speed.queue_free()
			_speed = null
		else:
			_speed = Ui.label("", 20, "archivo-700")
			_speed.position = Vector2(40, 96)
			_ui.add_child(_speed)
	if e is InputEventKey and e.pressed and not e.echo and (e.physical_keycode == KEY_F11 or (e.physical_keycode == KEY_ENTER and e.alt_pressed) or (e.keycode == KEY_F and e.meta_pressed)):
		cfg.full = not cfg.full
		cfg.apply(self)
		cfg.save()
		get_viewport().set_input_as_handled()
