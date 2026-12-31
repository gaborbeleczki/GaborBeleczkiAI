extends SceneTree
## can everything in the menu, the settings and the match panels be reached with arrow keys or a gamepad?
func _init() -> void:
	_run.call_deferred()
func _name(c: Control) -> String:
	if c is Button:
		return c.text
	return "%s [%s]" % [c.title, c.items[c.i]] if c is Ui.Pick else str(c)
func _walk(what: String) -> void:
	for i in 4:
		await process_frame
	var start := root.gui_get_focus_owner()
	if start == null:
		print(what, ": NO FOCUS")
		return
	var seen: Dictionary = { start: true }
	var q: Array = [start]
	while q.size():
		var c: Control = q.pop_front()
		for s in [SIDE_LEFT, SIDE_TOP, SIDE_RIGHT, SIDE_BOTTOM]:
			if c is Ui.Pick and s in [SIDE_LEFT, SIDE_RIGHT]:
				continue # left and right change the value
			var n := c.find_valid_focus_neighbor(s)
			if n and not seen.has(n):
				seen[n] = true
				q.append(n)
	var all: Array = root.find_children("*", "Control", true, false).filter(func(c) -> bool: return c.focus_mode == Control.FOCUS_ALL and c.is_visible_in_tree())
	var miss: Array = all.filter(func(c) -> bool: return not seen.has(c)).map(_name)
	print(what, ": starts at ", _name(start), ", reaches ", seen.size(), " of ", all.size(), ("" if miss.is_empty() else "  MISSING " + str(miss)))
## -- tour: the same for the sheets of the world tour
func _tour(main: Node) -> void:
	Hero.FILE = "user://focus_tour.json"
	if FileAccess.file_exists(Hero.FILE):
		DirAccess.remove_absolute(Hero.FILE)
	main.menu.tour.emit()
	while main.tour == null or main.tour._kind != "create" or main._load != null:
		await process_frame
	var W: WorldTour = main.tour
	await _walk("new footballer")
	W._shut()
	for i in 200:
		await process_frame
		if W.roam.talking:
			W.roam.choose(0)
	W.T.merge({ "money": 900, "fame": 150, "pts": 4, "lvl": 6 }, true)
	W.T.done.bud7 = 1
	for t in ["hero", "kit", "club", "album", "set"]:
		W.menu(t)
		await _walk("tour " + t)
	W.menu("shop")
	await _walk("tour shop")
	W.menu("club")
	for b in W.find_children("*", "Button", true, false):
		if b.text == Txt.L("Aláírom", "Sign"):
			b.pressed.emit()
			break
	await process_frame
	await _walk("tour club signed")
	W._shut()
	W.travel()
	await _walk("globe")
	W._home()
	W.quit(true)
	while main.menu == null:
		await process_frame
	await _walk("menu again")
	quit()
func _run() -> void:
	var main: Node = load("res://game/main.tscn").instantiate()
	root.add_child(main)
	while main.menu == null:
		await process_frame
	await _walk("menu")
	if "tour" in OS.get_cmdline_user_args():
		await _tour(main)
		return
	main.menu._settings()
	await _walk("settings")
	main.menu._show()
	await process_frame
	main.cfg.side = 0
	main.menu._start()
	while main.play == null or not main.play._ready_:
		await process_frame
	var p: Play = main.play
	p.v.intro = 0.0
	for i in 5:
		await process_frame
	p.pause()
	await _walk("pause")
	p._tactics(p.pause)
	await _walk("tactics")
	var press := func(text: String) -> void:
		for b in p._ov.find_children("*", "Button", true, false):
			if b.text == text:
				b.pressed.emit()
				return
		print("NO BUTTON ", text)
	press.call(Txt.t("sub"))
	await process_frame
	print("substitutions waiting: ", p.m.subQ.size(), " ", p.m.subQ[0].out.def.short if p.m.subQ.size() else "", " > ", p.m.subQ[0].inn.short if p.m.subQ.size() else "")
	p._half_time()
	await _walk("half time")
	p._full_time()
	await _walk("full time")
	press.call(Txt.L("Visszavágó", "Rematch"))
	while main.play == null or main.play == p or not main.play._ready_:
		await process_frame
	print("rematch ready, seed ", main.play.m.cfg.seed, ", everybody fresh: ", main.play.m.ps.all(func(q) -> bool: return q.st > 0.9))
	var out := Sound.new()
	var w: Dictionary = out.make()
	for k: String in w:
		w[k].save_to_wav("user://snd_%s.wav" % k)
	out.free()
	quit()
