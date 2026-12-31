extends SceneTree
## the menus of the world tour, one picture each: godot --path . --fixed-fps 60 -s tests/tour.gd -- <hu|en> <out dir>/ [part]...
## parts: new menu shop globe travel club pro cup end
var W: WorldTour
var out: String
var bad: int = 0
var busy_: bool = false
func _init() -> void:
	_run.call_deferred()
func frames(n: int) -> void:
	for i in n:
		await process_frame
## nothing is drawn in between (needs --fixed-fps); a changing overlay is drawn anyway, so the 3D picture is off as well
func draw(on: bool) -> void:
	RenderingServer.render_loop_enabled = on
	root.disable_3d = not on or W.globe != null
func shot(name_: String, wait: int = 12) -> void:
	await frames(wait)
	draw(true)
	await frames(4)
	await RenderingServer.frame_post_draw
	root.get_texture().get_image().save_png(out + "t_" + name_ + ".png")
	draw(false)
func memory(what: String) -> void:
	var m := func(k: int) -> int: return int(Performance.get_monitor(k) / 1048576.0)
	print("mem  %-22s scripts %d MB, textures %d MB, meshes %d MB, all graphics %d MB, objects %d, nodes %d" % [what, m.call(Performance.MEMORY_STATIC), m.call(Performance.RENDER_TEXTURE_MEM_USED), m.call(Performance.RENDER_BUFFER_MEM_USED), m.call(Performance.RENDER_VIDEO_MEM_USED), Performance.get_monitor(Performance.OBJECT_COUNT), Performance.get_monitor(Performance.OBJECT_NODE_COUNT)])
func say(ok: bool, what: String) -> void:
	print("ok   " if ok else "BAD  ", what)
	if not ok:
		bad += 1
func press(text: String, where: Node = null) -> bool:
	for b in (where if where else W._ui).find_children("*", "Button", true, false):
		if b.text.begins_with(text) and b.is_visible_in_tree() and not b.disabled:
			b.pressed.emit()
			return true
	print("no button ", text)
	return false
func loaded() -> void:
	await frames(5)
	draw(true) # shirts are painted while it loads
	while busy_:
		root.disable_3d = true
		await process_frame
	draw(false)
	await frames(5)
func _run() -> void:
	var a := OS.get_cmdline_user_args()
	Txt.hu = a[0] == "hu"
	out = a[1]
	var parts: Array = a.slice(2)
	var all: bool = parts.is_empty()
	var lib := HumanLib.new()
	var snd := Sound.new()
	root.add_child(snd)
	lib.load_data()
	snd.use(snd.make())
	var cfg := Settings.new()
	cfg.auto = false
	cfg.quality = 1
	cfg.half = 0
	cfg.lang = a[0]
	cfg.full = false
	for k in "smwk":
		cfg.warmed(k)
	W = WorldTour.new(lib, GameDb.open(), snd, cfg)
	W.quiet = true
	W.screen = func(x) -> void: busy_ = x is Dictionary or (busy_ and x != null)
	W.back.connect(func() -> void: print("back to the main menu"))
	root.add_child(W)
	var had: String = FileAccess.get_file_as_string(Hero.FILE) if FileAccess.file_exists(Hero.FILE) else ""
	if FileAccess.file_exists(Hero.FILE):
		DirAccess.remove_absolute(Hero.FILE)
	W.start()
	await loaded()
	if all or "new" in parts:
		say(W._kind == "create", "creation opens for a new footballer")
		await shot("new", 40)
		W.T.look.merge({ "female": true, "hair": "braids", "skin": 0.7, "hairColor": "black" }, true)
		W.T.height = 1.7
		W.T.name = "Zsófi"
		W._later()
		W._form()
		await frames(60)
		await shot("new2")
	memory("Budapest")
	press("Irány a grund" if Txt.hu else "To the lot")
	await frames(80)
	say(W.roam.talking.size() > 0, "Uncle Pali says hello")
	for i in 5:
		if W.roam.talking:
			W.roam.choose(0)
			await frames(2)
	var T: Dictionary = W.T
	T.merge({ "money": 640, "fame": 60, "xp": 40, "lvl": 5, "pts": 9, "own": ["old", "zephyr"], "shirts": ["grund", "red"], "stickers": { "bud": 13, "nap": 31 } }, true)
	T.st.merge({ "goals": 23, "games": 9, "wins": 6, "km": 14.23, "jug": 57 }, true)
	if all or "menu" in parts:
		W.roam.menu_wanted.emit("hero")
		await shot("hero", 40)
		var was: float = T.a.fin
		press("+")
		await frames(5)
		say(T.a.fin == was + 2.0 and T.pts == 8, "a skill point went into finishing")
		for t in ["kit", "club", "album", "set"]:
			W.menu(t)
			await shot(t, 8)
		W._body.get_parent().get_parent().scroll_vertical = 5000
		await shot("set2", 5)
		var c: String = WorldTour.code(T)
		var d: Dictionary = WorldTour.decode(c)
		say(d.size() > 0 and d.name == T.name and int(d.a.fin) == int(T.a.fin) and d.st.goals == 23.0, "save code survives copy and paste")
		say(WorldTour.decode("hello").is_empty() and WorldTour.decode(c.substr(0, c.length() - 60)).is_empty(), "broken codes are refused")
		W._shut()
	if all or "shop" in parts:
		W.roam.menu_wanted.emit("shop")
		await shot("shop", 30)
		var money: float = T.money
		press(Hero.cash(City.shared().boots[2].price))
		await frames(5)
		say(T.money < money and T.own.size() == 3, "bought boots, %s left" % Hero.cash(T.money))
		W._shut()
	if all or "globe" in parts or "travel" in parts:
		W.travel()
		await shot("globe", 90)
		if all or "travel" in parts:
			press("Jegyet" if Txt.hu else "Buy")
			await frames(80)
			await shot("fly", 0)
			await frames(90)
			await loaded()
			say(T.city != "bud" and W.roam.city.id == T.city, "travelled to " + T.city)
			await shot("there", 20)
			memory(T.city)
		else:
			W._home()
			await frames(10)
			W._shut()
	if all or "club" in parts or "pro" in parts or "cup" in parts:
		T.done.bud7 = 1
		W.menu("club")
		await shot("offers", 20)
		press("Aláírom" if Txt.hu else "Sign")
		await shot("signed", 40)
		say(T.pro != null and T.shirt == "club", "signed for " + W._club(T.pro.club).name)
	if all or "pro" in parts:
		await _game("Irány a stadion" if Txt.hu else "To the stadium", "pro")
		say(T.pro.res.size() == 1, "first match counted: " + str(T.pro.res))
		await shot("after", 20)
	if "cup" in parts:
		T.fame = 250
		T.pro.season = 2
		for k in T.a:
			T.a[k] = 88
		T.seen.cup = 2
		W.menu("club")
		await shot("final", 5)
		await _game("Döntő" if Txt.hu else "Final", "cup", true)
		await frames(120)
		say(T.champion == true and T.city == "bud", "world champion, home again")
		await shot("home")
		for i in 6:
			if W.roam.talking:
				W.roam.choose(0)
				await frames(2)
		await shot("end")
		press("Még egy" if Txt.hu else "One more")
	if "hops" in parts: # does everything get tidied away?
		for id in ["mar", "bud", "rio", "bud"]:
			W.enter(id)
			await loaded()
			memory(id)
	print("problems ", bad)
	draw(true)
	root.disable_3d = true
	W.quit(true)
	await frames(8)
	if had != "":
		var f := FileAccess.open(Hero.FILE, FileAccess.WRITE)
		f.store_string(had)
	W.queue_free()
	await frames(3)
	quit()
func _game(button: String, name_: String, win: bool = false) -> void:
	press(button)
	draw(true)
	while W.play == null or not W.play._ready_:
		root.disable_3d = true
		await process_frame
	await loaded()
	var p: Play = W.play
	var me = p.m.ps.filter(func(q) -> bool: return int(q.def.id) == 1)
	say(me.size() == 1 and p.m.ctrl == me[0], "the hero is on the pitch and under control: %s as %s" % [me[0].def.name, me[0].def.pos])
	memory("stadium")
	p.v.intro = 0.0
	await frames(200)
	await shot(name_)
	p.m.clock = 44.0
	var n: int = 0
	var half: int = 1
	while W.play == p and n < 20000:
		n += 1
		if p.m.half != half and p.m.phase == "play": # the second half is over soon as well
			half = p.m.half
			p.m.clock = maxf(p.m.clock, half * 45.0 - 1.0 if half < 3 else 0.0)
		if p.m.phase in ["goal", "dead"] and n % 30 == 0:
			if p.v.rep:
				p.v.stop_replay()
			p.m.stopT = minf(p.m.stopT, 0.1)
		if p.paused and n % 6 == 0:
			var e := InputEventKey.new()
			e.physical_keycode = KEY_ENTER
			e.keycode = KEY_ENTER
			e.pressed = true
			Input.parse_input_event(e)
			await process_frame
			e = e.duplicate()
			e.pressed = false
			Input.parse_input_event(e)
			if not is_instance_valid(p):
				break
		elif win and p.m.phase == "play" and n % 60 == 0 and p.m.score[0] <= p.m.score[1]:
			p.m.ball.place(p.m.dir[0] * (p.m.L2 - 0.8), 0.0)
			p.m.ball.vx = p.m.dir[0] * 14.0
		await process_frame
		if not is_instance_valid(p):
			break
	await loaded()
