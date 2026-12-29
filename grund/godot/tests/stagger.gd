extends SceneTree
## close-ups of the hardest bump of a match: -- out_prefix [seed]
func _init() -> void:
	_run.call_deferred()
func _run() -> void:
	var a := OS.get_cmdline_user_args()
	var sd := float(a[1]) if a.size() > 1 else 3.0
	var db := GameDb.open()
	var L: Array = db.clubs_of("GB1")
	var mk := func() -> SimMatch: return SimMatch.new(SimSetup.baseCfg(SimSetup.teamOf(db, L[0]), SimSetup.teamOf(db, L[11]), sd, 240.0))
	# first run: when does somebody get knocked hardest while on his feet?
	var m: SimMatch = mk.call()
	var best := 0.0
	var at := 0
	var who := 0
	for i in 5000:
		m.step()
		m.events.clear()
		for p: SimP in m.ps:
			var j := sqrt(p.jx * p.jx + p.jz * p.jz)
			if j > best and i > 200 and p.act == null and m.phase == "play":
				best = j
				at = i
				who = int(p.i)
			p.jx = 0.0
			p.jz = 0.0
	print("bump ", best, " m/s at step ", at, " player ", who)
	var lib := HumanLib.new()
	lib.load_data()
	m = mk.call()
	var v := MatchView.new(m, lib, {"kits": Kit.match_kits(L[0].kit, L[11].kit), "sponsors": ["", ""], "quality": 1, "tod": "day", "weather": "cloudy", "stadium": {"name": "", "capacity": 9000.0, "seed": 4, "c1": "ff0000", "c2": "ffffff", "L": 105.0, "W": 68.0, "fill": 0.1}})
	root.add_child(v)
	await v.build(func(_k: float) -> void: pass)
	RenderingServer.render_loop_enabled = false
	for i in at + 40:
		m.step()
		m.events.clear()
		if i > at - 120:
			v.capture()
			for p: SimP in m.ps: # same match as the first run, without limb contact
				p.limbs = null
			v.render(1.0, 1.0 / 60.0)
			for p: SimP in m.ps:
				p.limbs = null
			var d := i - at
			if d in [-4, 4, 10, 16, 24, 34]:
				var h: Human = v.hum[who]
				RenderingServer.render_loop_enabled = true
				v.cam.fov = 30.0
				v.cam.look_at_from_position(h.position + Vector3(2.6, 1.5, 4.6), h.position + Vector3(0, 0.95, 0))
				for k in 3:
					await process_frame
				await RenderingServer.frame_post_draw
				root.get_texture().get_image().save_png("%s_%02d.png" % [a[0], d + 4])
				RenderingServer.render_loop_enabled = false
	quit()
