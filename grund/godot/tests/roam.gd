extends SceneTree
## the world tour without menus: godot --path . -s tests/roam.gd -- <id> <quality> <out dir>/ [quest]...
## walks about, talks to the first person, then does every quest by moving hero and ball where the task wants them
var R: Roam
var out: String
var keys: Dictionary = {}
var bad: int = 0
func _init() -> void:
	_run.call_deferred()
func key(k: Key, on: bool) -> void:
	if keys.get(k, false) == on:
		return
	keys[k] = on
	var e := InputEventKey.new()
	e.physical_keycode = k
	e.keycode = k
	e.pressed = on
	Input.parse_input_event(e)
func tap(k: Key) -> void:
	key(k, true)
	await frames(2)
	key(k, false)
	await frames(1)
func frames(n: int) -> void:
	for i in n:
		await process_frame
## frames nobody looks at are not drawn (needs --fixed-fps 60)
func draw(on: bool) -> void:
	RenderingServer.render_loop_enabled = on
	root.disable_3d = not on
func shot(name_: String) -> void:
	if out == "":
		return
	draw(true)
	await frames(3)
	await RenderingServer.frame_post_draw
	root.get_texture().get_image().save_png(out + R.city.id + "_" + name_ + ".png")
	draw(false)
func talk_through(first: String) -> void: # reads on and takes the first answer
	for i in 40:
		if R.talking.is_empty():
			return
		if i == 0 and first != "":
			await frames(25)
			await shot(first)
		await tap(KEY_E)
		await frames(2)
func put(x: float, z: float, h: float) -> void:
	R.hero.x = x
	R.hero.z = z
	R.hero.h = h
	R.hero.vx = 0.0
	R.hero.vz = 0.0
	R.recall()
	R.capture()
	R.capture()
	R.yaw = h
	R.cut()
func _run() -> void:
	var a := OS.get_cmdline_user_args()
	out = a[2] if a.size() > 2 and a[2] != "-" else ""
	var lib := HumanLib.new()
	var snd := Sound.new()
	root.add_child(snd)
	lib.load_data()
	snd.use(snd.make())
	var db := GameDb.open()
	var cfg := Settings.new()
	cfg.auto = false
	cfg.quality = int(a[1])
	Txt.hu = a[0] in ["bud", "nap", "rio", "tyo"]
	var T: Dictionary = Hero.fresh({ "name": "Bence", "look": { "skin": 0.12, "hair": "short", "hairColor": "brown", "beard": 0, "female": false }, "height": 1.8, "foot": "R", "pos": "ST", "num": 10 })
	R = Roam.new(T, lib, db, snd, cfg)
	R.quiet = true
	R.screen = func(_x) -> void: pass
	root.add_child(R)
	var t0: int = Time.get_ticks_msec()
	root.disable_3d = true # shirts are still painted while it loads
	await R.enter(a[0], func(_k: float) -> void: pass)
	print(a[0], " ready in ", Time.get_ticks_msec() - t0, " ms, people ", R.folk.list.size(), " stickers ", R._cards.size())
	draw(false)
	R.arrive()
	await frames(8)
	await shot("0")
	var x0: float = R.hero.x
	var z0: float = R.hero.z
	key(KEY_W, true)
	key(KEY_SHIFT, true)
	await frames(60)
	await shot("1")
	key(KEY_W, false)
	key(KEY_SHIFT, false)
	print("ran ", snappedf(Tasks.dist(x0, z0, R.hero.x, R.hero.z), 0.1), " m, ball ", snappedf(Tasks.dist(R.m.ball.px, R.m.ball.pz, R.hero.x, R.hero.z), 0.1), " m away")
	var only: Array = a.slice(3)
	for q in R.story.quests:
		if only.size() and not q.id in only:
			continue
		await _quest(q)
	print("money ", R.T.money, " fame ", R.T.fame, " level ", R.T.lvl, " problems ", bad)
	draw(true)
	root.disable_3d = true
	R.leave()
	R.queue_free()
	await frames(3)
	quit()
func _quest(q: Dictionary) -> void:
	var w: Walkers.Walker = R.npcs[q.by]
	for n in (q.need if q.get("need") else []):
		R.T.done[n] = 1
	R.T.done.erase(q.id)
	R.refresh()
	put(w.x + sin(w.h) * 1.7, w.z + cos(w.h) * 1.7, w.h + PI)
	await frames(8)
	if R.near != w:
		print(q.id, " NOT NEAR ", w.id, " but ", R.near.id if R.near else "-")
		bad += 1
	await tap(KEY_E)
	await frames(2)
	if R.talking.is_empty():
		print(q.id, " NO DIALOG")
		bad += 1
		return
	# the person offers the first open errand: make sure it is this one
	var want: String = City.ls(q.say[0])
	if R.talking.lines[0] != want:
		for o in R.story.quests:
			if o.by == q.by and o.id != q.id:
				R.T.done[o.id] = 1
		R.choose(0)
		while R.talking:
			R.choose(R.talking.ch.size() - 1 if R.talking.ch.size() else 0)
		await frames(3)
		await tap(KEY_E)
		await frames(2)
		if R.talking.is_empty() or R.talking.lines[0] != want:
			print(q.id, " WRONG OFFER")
			bad += 1
	await talk_through(q.id + "_talk")
	var n: int = 0
	var shown: bool = false
	var t0: int = Time.get_ticks_msec()
	while n < 9000 and (R.quest or R.play):
		if not R.play or R.play._ready_: # loading does not count
			n += 1
		if R.play:
			var p: Play = R.play
			if p._ready_:
				if not shown and n > 70:
					shown = true
					await shot(q.id)
				if n % 1500 == 0:
					print('   ', n, ' ', p.m.phase, ' clock ', snappedf(p.m.clock, 0.1), ' score ', p.m.score, ' ball ', Vector2(p.m.ball.px, p.m.ball.pz).snappedf(0.1), ' ending ', p.m.ending, ' paused ', p.paused, ' owner ', p.m.owner.def.short if p.m.owner else '-')
				if p.paused:
					await shot(q.id + "_end")
					await tap(KEY_ENTER)
				elif p.m.phase in ["goal", "dead"] and n % 50 == 0: # no waiting for the celebration
					if p.v.rep:
						p.v.stop_replay()
					p.m.stopT = minf(p.m.stopT, 0.1)
				elif p.m.phase == "restart" and n % 50 == 0:
					await tap(KEY_J)
				elif n > 200 and n % 60 == 0 and not p.m.ending and p.m.phase == "play": # somebody has to win
					p.m.ball.place(p.m.dir[0] * (p.m.L2 - 1.0), 0.0)
					p.m.ball.vx = p.m.dir[0] * 12.0
				elif p.m.shoot and p.m.shoot.state == "aim" and p.m.ctrl and not p.m.ctrl.gk and p.m.restart and p.m.restart.t > 0.3: # low, just inside the post
					var side: Key = KEY_D if randf() < 0.5 else KEY_A
					key(side, true)
					await frames(38)
					key(side, false)
					await tap(KEY_K)
		elif R.task:
			if not shown and n == 12:
				shown = true
				await shot(q.id)
			_solve()
		await process_frame
		if R.talking and not R.quest:
			break
	await frames(4)
	var ok: bool = true if R.T.done.get(q.id) else false
	if not ok:
		bad += 1
	print(q.id, " ", q.task.k, " ", "done" if ok else "FAILED " + str(R.talking.get("lines", "")), " after ", n, " frames, ", Time.get_ticks_msec() - t0, " ms")
	await shot(q.id + "_win")
	await talk_through("")
	await frames(10)
func _solve() -> void:
	var t: Tasks.Task = R.task
	var b: SimBall = R.m.ball
	if t.state != "run":
		return
	if t is Tasks.Run or t is Tasks.Find:
		var g = R.target()
		if g:
			R.hero.x = g.x
			R.hero.z = g.y
			b.place(g.x + 0.3, g.y)
	elif t is Tasks.Talk:
		var w: Walkers.Walker = R.npcs[t.to]
		if R.near != w:
			R.hero.x = w.x + sin(w.h) * 1.6
			R.hero.z = w.z + cos(w.h) * 1.6
		elif not R.busy:
			R.talk(w)
		elif R.talking:
			R.choose(0)
	elif t is Tasks.Hit:
		for x in t.L:
			if x.done == 0.0:
				var o := Vector3(sin(x.n.rotation.y), 0, cos(x.n.rotation.y))
				if R.m.tick as int % 30 == 0:
					b.place(x.at.x + o.x * 1.2, x.at.z + o.z * 1.2, x.at.y)
					b.vx = -o.x * 16.0
					b.vz = -o.z * 16.0
				break
	elif t is Tasks.Juggle:
		if absf(t.u - 1.0) * t.T < 0.05:
			t.press()
	elif t is Tasks.Shot:
		if t.armed:
			R.m.last = { "p": R.hero, "team": 0, "kind": "shot", "to": null, "t": R.m.time, "x": R.hero.x, "z": R.hero.z, "xg": 0.1, "off": {}, "counted": false, "prev": null }
			var tgt: Dictionary = R.m.targets[0]
			b.place(t.gx + 3.0, tgt.z * 0.9, 1.4 if t.bar else 1.0)
			b.vx = -14.0
			b.vy = (tgt.y - b.py) * 14.0 / 3.0 + 1.0 if t.bar else 0.6
			t.armed = false
			t.wait = 3.2
			t.used += 1
