## Plays whole matches by itself with real key presses and writes down how the computer coped.
## GRUND.exe -- test            four different matches, then a report in user://test
## GRUND.exe -- test sec=20 ... the same with other half lengths or settings
class_name Robot
extends Node

const TOUR: Array = [
	{ "home": "UNG1:1", "away": "UNG1:6", "tod": "3", "weather": "0", "side": "0", "lang": "hu", "cam": "tele" },
	{ "home": "GB1:11", "away": "ES1:14", "tod": "0", "weather": "2", "side": "1", "lang": "en", "cam": "pro" },
	{ "home": "nat:0", "away": "nat:3", "tod": "1", "weather": "3", "side": "0", "lang": "hu", "cam": "high", "ko": "2" },
	{ "home": "IT1:9", "away": "L1:5", "tod": "2", "weather": "4", "side": "2", "lang": "en", "cam": "end" }]

var main: Node
var fast: bool = false ## pictures nobody looks at are not drawn (needs --fixed-fps)
var pre: String = "" ## where pictures go, empty for none
var held: Dictionary = {}
var _playing: bool = false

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
	await get_tree().process_frame
	await get_tree().process_frame
	key(k, false)
	await get_tree().process_frame

## Godot draws anyway while the overlay changes, so that is hidden as well
func draw(on: bool) -> void:
	if fast:
		RenderingServer.render_loop_enabled = on
		get_tree().root.disable_3d = not on
		if main.play and main.play.hud:
			main.play.hud.visible = on

func shot(name_: String) -> void:
	if pre == "":
		return
	draw(true)
	for i in 3 if fast else 1:
		await get_tree().process_frame
	await RenderingServer.frame_post_draw
	get_tree().root.get_texture().get_image().save_png(pre + name_ + ".png")
	draw(not _playing)

## opt: values for Settings as text, sec, seed, stop, half pictures; comes back with what was measured
func play(opt: Dictionary) -> Dictionary:
	var res: Dictionary = { "opt": opt }
	seed(int(opt.get("seed", "1")))
	var cfg: Settings = main.cfg
	for k in Settings.KEYS:
		if opt.has(k):
			cfg.set(k, [opt[k].get_slice(":", 0), int(opt[k].get_slice(":", 1))] if k in ["home", "away"] else (opt[k] if k in ["lang", "cam"] else (opt[k] == "1" if cfg.get(k) is bool else int(opt[k]))))
	cfg.pick()
	cfg.apply(main)
	var t0: int = Time.get_ticks_msec()
	while main.menu == null:
		await get_tree().process_frame
	main.menu._show()
	while main.menu._dirty > 0.0 or main.menu._busy or main.menu._men[0] == null:
		await get_tree().process_frame
	res.menu_ms = Time.get_ticks_msec() - t0
	await shot("menu")
	if opt.has("sheets"):
		main.menu._settings()
		await get_tree().process_frame
		await shot("settings")
		main.menu._show()
		await get_tree().process_frame
		await get_tree().process_frame
	t0 = Time.get_ticks_msec()
	main.menu.start.connect(func(o: Dictionary) -> void: o.cfg.halfSec = float(opt.get("sec", "30")), CONNECT_ONE_SHOT)
	await tap(KEY_ENTER)
	while main.play == null or not main.play._ready_:
		await get_tree().process_frame
	res.load_ms = Time.get_ticks_msec() - t0
	var p: Play = main.play
	res.teams = "%s - %s" % [p.m.cfg.teams[0].name, p.m.cfg.teams[1].name]
	res.level = [cfg.level_, cfg.quality, snappedf(get_window().scaling_3d_scale, 0.01)]
	_playing = true
	draw(false)
	for i in (100 if fast else 150):
		await get_tree().process_frame
	await shot("intro")
	var needs: float = p.tuner.needs
	await tap(KEY_SPACE)
	var seen: Dictionary = {}
	var ms := PackedFloat32Array()
	var n: int = 0
	var skip: int = 30
	var paused: int = 0
	var last: String = ""
	var was: int = Time.get_ticks_usec()
	var from: int = was
	var r := RandomNumberGenerator.new()
	r.seed = int(opt.get("seed", "1"))
	var closest: float = 9.0
	while is_instance_valid(p) and main.play == p and n < 90000:
		await get_tree().process_frame
		n += 1
		if main.play != p or not is_instance_valid(p):
			break
		var now: int = Time.get_ticks_usec()
		skip -= 1
		if skip < 0 and not p.paused:
			ms.append((now - was) / 1000.0)
		was = now
		var m: SimMatch = p.m
		if last != m.phase:
			last = m.phase
			seen[last] = seen.get(last, 0) + 1
		if p.v.rep:
			seen["replay"] = seen.get("replay", 0) + 1
			if seen["replay"] in [70, 200]:
				await shot("replay%d" % seen["replay"])
				skip = 5
		if p.v.close_t > 0.0 and p.v.rep == null:
			seen["close"] = seen.get("close", 0) + 1
			if seen["close"] in [20, 60, 110, 160]:
				await shot("close%d" % seen["close"])
				skip = 5
		if m.phase == "goal" and p._goal and p._goal.t > 0.6 and not seen.has("banner"):
			seen["banner"] = 1
			await shot("goal")
			skip = 5
		if p.paused:
			paused += 1
			skip = 10
			if m.phase == "break" and not seen.has("half panel"):
				seen["half panel"] = 1
				await shot("half")
				p._tactics(p._half_time)
				await get_tree().process_frame
				await shot("tactics")
				for k in [KEY_RIGHT, KEY_DOWN, KEY_RIGHT, KEY_DOWN, KEY_LEFT]:
					await tap(k)
				p._half_time()
				await get_tree().process_frame
			if paused % 20 == 0:
				if m.phase == "full" and not seen.has("full panel"):
					seen["full panel"] = 1
					res.score = m.score.duplicate()
					res.stats = m.stat.map(func(s) -> Dictionary: return { "shots": int(s.shots), "passes": int(s["pass"]), "ok": int(s.passOk), "tackles": int(s.tackles) })
					await shot("full")
				for k in [KEY_W, KEY_A, KEY_S, KEY_D, KEY_K, KEY_J, KEY_L, KEY_SHIFT, KEY_I]:
					key(k, false)
				await tap(KEY_ENTER)
			continue
		if n == 900:
			await tap(KEY_ESCAPE)
			seen["pause"] = int(p.paused)
			await get_tree().process_frame
			await shot("pause")
			await tap(KEY_ESCAPE)
			seen["resume"] = int(not p.paused)
			skip = 5
		if n == int(opt.get("stop", "-1")):
			await shot("stop")
			break
		if n in [240, 700]:
			await shot("play%d" % n)
			skip = 5
		if n % 12 == 0 and m.ctrl and m.cfg.human >= 0:
			_think(m, r)
	_playing = false
	draw(true)
	for k in held:
		key(k, false)
	res.frames = n
	res.sec = (Time.get_ticks_usec() - from) / 1e6
	res.seen = seen
	res.needs_ms = snappedf(needs, 0.1)
	res.level_after = [cfg.level_, cfg.quality, snappedf(get_window().scaling_3d_scale, 0.01)]
	if ms.size() > 20:
		ms.sort()
		var sum: float = 0.0
		for x in ms:
			sum += x
		res.fps = snappedf(1000.0 * ms.size() / sum, 0.1)
		res.fps_low = snappedf(1000.0 / ms[int(ms.size() * 0.99)], 0.1)
		res.longest_ms = snappedf(ms[-1], 0.1)
	for i in 20:
		await get_tree().process_frame
	res.back = main.menu != null
	return res

## a clumsy but busy human: run at the goal, pass, shoot, press
func _think(m: SimMatch, r: RandomNumberGenerator) -> void:
	var d: float = m.dir[int(m.cfg.human)]
	var c: SimP = m.ctrl
	var has: bool = m.owner == c
	var tx: float = d * m.L2 if has else m.ball.px
	var tz: float = 0.0 if has else m.ball.pz
	var dx: float = tx - c.x
	var dz: float = tz - c.z
	var fx: float = sin(main.play.v.yaw) # the keys follow the camera
	var fz: float = cos(main.play.v.yaw)
	var sx: float = -fz * dx + fx * dz
	var sy: float = fx * dx + fz * dz
	key(KEY_D, sx > 1.0)
	key(KEY_A, sx < -1.0)
	key(KEY_W, sy > 1.0)
	key(KEY_S, sy < -1.0)
	key(KEY_SHIFT, r.randf() < 0.5)
	var near: bool = has and absf(tx - c.x) < 24.0
	key(KEY_K, near and r.randf() < 0.7 or (not has and r.randf() < 0.15))
	key(KEY_J, not near and r.randf() < 0.35)
	key(KEY_I, has and not near and r.randf() < 0.12)
	key(KEY_L, has and r.randf() < 0.08)

## how long does one picture take with each kind of graphics? The same match, no waiting for the screen
## -- test bench [q=123] [sec=2.5]
func bench(more: Dictionary, dir: String) -> Array:
	var out: Array = []
	var w: Window = get_window()
	var rid: RID = w.get_viewport_rid()
	var hz: DisplayServer.VSyncMode = DisplayServer.window_get_vsync_mode()
	DisplayServer.window_set_vsync_mode(DisplayServer.VSYNC_DISABLED)
	for q in [1, 2, 3, 0]:
		if not str(q) in more.get("q", "0123"):
			continue
		var cfg: Settings = main.cfg
		cfg.auto = false
		cfg.quality = q
		cfg.scale = 0
		cfg.cam = "tele"
		cfg.apply(main)
		while main.menu == null or main.menu._busy or main.menu._men[0] == null:
			await get_tree().process_frame
		main.menu.start.connect(func(o: Dictionary) -> void:
			o.cfg.halfSec = 300.0
			o.cfg.human = -1, CONNECT_ONE_SHOT)
		await tap(KEY_ENTER)
		while main.play == null or not main.play._ready_:
			await get_tree().process_frame
		var p: Play = main.play
		p.v.intro = 0.0
		await get_tree().create_timer(3.0).timeout
		RenderingServer.viewport_set_measure_render_time(rid, true)
		for h in [0, 1440, 1260, 1080, 830]:
			for kind in (["plain"] if h == 0 or Settings.plain else ["plain", "fsr"]):
				cfg.picture(main)
				cfg.upscale(w, 1.0 if h == 0 else minf(1.0, float(h) / w.size.y))
				if kind == "plain":
					w.scaling_3d_mode = Viewport.SCALING_3D_MODE_BILINEAR
				await get_tree().create_timer(0.8).timeout
				var n: int = 0
				var gpu: float = 0.0
				var cpu: float = 0.0
				var t0: int = Time.get_ticks_usec()
				while Time.get_ticks_usec() - t0 < float(more.get("sec", "2.5")) * 1e6:
					await get_tree().process_frame
					n += 1
					gpu += RenderingServer.viewport_get_measured_render_time_gpu(rid)
					cpu += RenderingServer.viewport_get_measured_render_time_cpu(rid) + RenderingServer.get_frame_setup_time_cpu()
				var r: Dictionary = { "q": q, "h": h, "kind": kind, "mode": w.scaling_3d_mode, "ms": snappedf((Time.get_ticks_usec() - t0) / 1000.0 / n, 0.01), "gpu": snappedf(gpu / n, 0.01), "cpu": snappedf(cpu / n, 0.01), "script": snappedf(Performance.get_monitor(Performance.TIME_PROCESS) * 1000.0, 0.01) }
				out.append(r)
				print("TEST ", JSON.stringify(r))
				if q == 2 and more.get("pics") != "0":
					await RenderingServer.frame_post_draw
					w.get_texture().get_image().save_jpg(dir + "bench_%d_%s.jpg" % [h, kind], 0.92)
		p.done.emit({})
		await get_tree().process_frame
	DisplayServer.window_set_vsync_mode(hz)
	return out

## several matches in a row with a report at the end; the player's own settings come back afterwards
func tour(args: PackedStringArray) -> void:
	var dir: String = "user://test/"
	DirAccess.make_dir_recursive_absolute(dir)
	var more: Dictionary = {}
	for a in args:
		if "=" in a:
			more[a.get_slice("=", 0)] = a.get_slice("=", 1)
	var own: Dictionary = {}
	for k in Settings.KEYS:
		own[k] = main.cfg.get(k)
	fast = more.has("fast")
	if more.has("plain"):
		Settings.plain = more.plain == "1"
	var info: Dictionary = { "system": OS.get_name() + " " + OS.get_version(), "cpu": OS.get_processor_name(), "threads": OS.get_processor_count(), "gpu": RenderingServer.get_video_adapter_name(), "driver": OS.get_video_adapter_driver_info(), "api": RenderingServer.get_video_adapter_api_version(), "method": RenderingServer.get_current_rendering_method(), "screen": DisplayServer.screen_get_size(), "hz": DisplayServer.screen_get_refresh_rate(), "window": get_window().size, "start_ms": Time.get_ticks_msec(), "pads": Input.get_connected_joypads().map(Input.get_joy_name) }
	print("TEST ", JSON.stringify(info))
	var out: Array = [info]
	var only: String = more.get("only", "")
	if "bench" in args:
		out.append_array(await bench(more, dir))
		only = "-"
	for i in TOUR.size():
		if only != "" and not str(i) in only:
			continue
		var opt: Dictionary = { "sec": "30", "seed": str(i + 3) }
		opt.merge(TOUR[i], true)
		opt.merge(more, true)
		if i == 0:
			opt.sheets = "1"
		pre = "" if more.get("pics") == "0" else dir + "%d_" % i
		var res: Dictionary = await play(opt)
		out.append(res)
		print("TEST ", JSON.stringify(res))
		var f: FileAccess = FileAccess.open(dir + "report.json", FileAccess.WRITE)
		f.store_string(JSON.stringify(out, "  "))
		f.close()
	own.erase("warm")
	if own.auto and not more.has("auto"): # what was learned about this computer stays
		own.erase("level_")
		own.erase("cap")
		own.erase("quality")
	for k in own:
		main.cfg.set(k, own[k])
	main.cfg.save()
	print("TEST done")
	get_tree().quit()
