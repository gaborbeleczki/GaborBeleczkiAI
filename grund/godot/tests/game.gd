extends SceneTree
## plays the real game with real key presses: --fixed-fps 60 -s tests/game.gd -- [half seconds] [key=value for Settings ...] [shots=prefix]
var main: Node
var held: Dictionary = {}
var fast: int = -1 ## 1 while playing: frames nobody looks at are not drawn (needs --fixed-fps)
func _init() -> void:
	_run.call_deferred()
func key(k: Key, on: bool) -> void:
	if held.get(k, false) == on:
		return
	held[k] = on
	var e := InputEventKey.new()
	e.physical_keycode = k
	e.keycode = k
	e.pressed = on
	Input.parse_input_event(e)
func tap(k: Key) -> void:
	key(k, true)
	await process_frame
	await process_frame
	key(k, false)
	await process_frame
## Godot draws anyway while the overlay changes, so that is hidden as well
func draw(on: bool) -> void:
	RenderingServer.render_loop_enabled = on
	root.disable_3d = not on
	if main.play and main.play.hud:
		main.play.hud.visible = on
func shot(name: String) -> void:
	draw(true)
	for i in 3:
		await process_frame
	await RenderingServer.frame_post_draw
	root.get_texture().get_image().save_png(name)
	print("picture ", name.get_file())
	draw(fast < 0)
func _run() -> void:
	var a := OS.get_cmdline_user_args()
	var half := float(a[0]) if a.size() else 30.0
	var opt: Dictionary = {}
	for i in range(1, a.size()):
		opt[a[i].get_slice("=", 0)] = a[i].get_slice("=", 1)
	var pre: String = opt.get("shots", "")
	seed(int(opt.get("seed", "1")))
	main = load("res://game/main.tscn").instantiate()
	root.add_child(main)
	for k in Settings.KEYS:
		if opt.has(k):
			main.cfg.set(k, opt[k].split(":") if ":" in opt[k] else (opt[k] if k in ["lang", "cam"] else int(opt[k])))
			if k in ["home", "away"]:
				main.cfg.set(k, [opt[k].get_slice(":", 0), int(opt[k].get_slice(":", 1))])
	main.cfg.apply(main)
	var t0 := Time.get_ticks_msec()
	while main.menu == null or main.menu._men[0] == null:
		await process_frame
	print("menu after ", Time.get_ticks_msec() - t0, " ms")
	var focus: Control = root.gui_get_focus_owner()
	print("focus: ", focus.text if focus is Button else focus)
	if pre != "":
		await shot(pre + "_menu.png")
		main.menu._settings()
		await process_frame
		await shot(pre + "_set.png")
		main.menu._show()
		await process_frame
		await process_frame
	t0 = Time.get_ticks_msec()
	main.menu.start.connect(func(o: Dictionary) -> void: o.cfg.halfSec = half, CONNECT_ONE_SHOT)
	# the connection above runs after main has been told, but before the match object is made
	await tap(KEY_ENTER)
	while main.play == null or not main.play._ready_:
		await process_frame
	print("match after ", Time.get_ticks_msec() - t0, " ms, half ", main.play.m.cfg.halfSec)
	var p: Play = main.play
	fast = 1
	draw(false)
	if pre != "":
		for i in 100:
			await process_frame
		await shot(pre + "_intro.png")
	await tap(KEY_SPACE)
	var n := 0
	var pics: Array = [] if pre == "" else [240, 700]
	var seen: Dictionary = {}
	var paused := 0
	var us := Time.get_ticks_usec()
	var last := ""
	var moves: Array = [KEY_W, KEY_A, KEY_S, KEY_D]
	var r := RandomNumberGenerator.new()
	r.seed = int(opt.get("seed", "1"))
	while is_instance_valid(p) and main.play == p and n < 60000:
		await process_frame
		n += 1
		if main.play != p or not is_instance_valid(p):
			break
		var m := p.m
		if last != m.phase:
			last = m.phase
			seen[last] = seen.get(last, 0) + 1
		if p.v.rep:
			seen["replay"] = seen.get("replay", 0) + 1
			if pre != "" and seen["replay"] in [70, 200, 330]:
				await shot(pre + "_replay%d.png" % seen["replay"])
		if p.v.close_t > 0.0 and p.v.rep == null:
			seen["close"] = seen.get("close", 0) + 1
			if pre != "" and seen["close"] == 60:
				await shot(pre + "_close.png")
		if m.phase == "goal" and p._goal and p._goal.t > 0.6 and not seen.has("banner"):
			seen["banner"] = 1
			if pre != "":
				await shot(pre + "_goal.png")
		if p.paused:
			paused += 1
			if m.phase == "break" and not seen.has("half panel"):
				seen["half panel"] = 1
				if pre != "":
					await shot(pre + "_half.png")
				p._tactics(p._half_time)
				await process_frame
				if pre != "":
					await shot(pre + "_tac.png")
				for k in [KEY_RIGHT, KEY_DOWN, KEY_RIGHT, KEY_DOWN, KEY_LEFT]:
					await tap(k)
				p._half_time()
				await process_frame
			if paused % 20 == 0:
				if m.phase == "full" and not seen.has("full panel"):
					seen["full panel"] = 1
					if pre != "":
						await shot(pre + "_full.png")
						p._ov.find_children("*", "Control", true, false).filter(func(c) -> bool: return c is Ui.Pick)[0].go(1)
						await process_frame
						await shot(pre + "_rate.png")
				for k in moves + [KEY_K, KEY_J, KEY_L, KEY_SHIFT, KEY_I]:
					key(k, false)
				await tap(KEY_ENTER)
			continue
		if n == 900:
			await tap(KEY_ESCAPE)
			print("pause works: ", p.paused)
			await process_frame
			if pre != "":
				await shot(pre + "_pause.png")
			await tap(KEY_ESCAPE)
			print("resume works: ", not p.paused)
		if n == int(opt.get("stop", "-1")):
			await shot(pre + "_stop.png")
			quit()
			return
		if n in pics:
			await shot(pre + "_play%d.png" % n)
		# a clumsy but busy human: run at the goal, pass, shoot, press
		if n % 12 == 0 and m.ctrl and m.cfg.human >= 0:
			var d: float = m.dir[int(m.cfg.human)]
			var c := m.ctrl
			var has: bool = m.owner == c
			var tx: float = d * m.L2 if has else m.ball.px
			var tz: float = 0.0 if has else m.ball.pz
			var dx: float = tx - c.x
			var dz: float = tz - c.z
			key(KEY_D, dx > 1.0)
			key(KEY_A, dx < -1.0)
			key(KEY_S, dz > 1.0)
			key(KEY_W, dz < -1.0)
			key(KEY_SHIFT, r.randf() < 0.5)
			var near: bool = has and absf(tx - c.x) < 24.0
			key(KEY_K, near and r.randf() < 0.7 or (not has and r.randf() < 0.15))
			key(KEY_J, not near and r.randf() < 0.35)
			key(KEY_I, has and not near and r.randf() < 0.12)
			key(KEY_L, has and r.randf() < 0.08)
	fast = -1
	draw(true)
	print("frames ", n, " us per frame ", (Time.get_ticks_usec() - us) / maxi(1, n), " phases ", seen)
	for i in 20:
		await process_frame
	print("back in menu: ", main.menu != null)
	quit()
