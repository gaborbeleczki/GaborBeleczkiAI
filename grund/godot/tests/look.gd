extends SceneTree
## pictures from a running match: -- out.png "sec[:mode][:close player]" ... key=value (tod, w, lg, a, b, q, human, seed)
func _init() -> void:
	_run.call_deferred()
func _run() -> void:
	var opt := {"tod": "day", "w": "clear", "lg": "GB1", "a": "0", "b": "1", "q": "2", "human": "0", "seed": "3", "half": "240"}
	var shots: Array = []
	var a := OS.get_cmdline_user_args()
	for i in range(1, a.size()):
		if "=" in a[i]:
			opt[a[i].get_slice("=", 0)] = a[i].get_slice("=", 1)
		else:
			shots.append(a[i])
	var t0 := Time.get_ticks_msec()
	var lib := HumanLib.new()
	lib.load_data()
	var db := GameDb.open()
	var L: Array = db.clubs_of(opt.lg)
	var A = L[int(opt.a)]
	var B = L[int(opt.b)]
	var cfg = SimSetup.baseCfg(SimSetup.teamOf(db, A), SimSetup.teamOf(db, B), float(opt.seed), float(opt.half))
	cfg.human = int(opt.human)
	if opt.w == "rain" or opt.w == "snow":
		cfg.surface = "wet" if opt.w == "rain" else "snow"
	var m := SimMatch.new(cfg)
	var kits := Kit.match_kits(A.kit, B.kit)
	var v := MatchView.new(m, lib, {"kits": kits, "sponsors": [Kit.sponsor_of(A.id), Kit.sponsor_of(B.id)], "quality": int(opt.q), "tod": opt.tod, "weather": opt.w, "stadium": {"name": A.st, "capacity": A.cap, "seed": A.id, "c1": A.kit[1], "c2": A.kit[2], "L": 105.0, "W": 68.0, "fill": 0.93}})
	root.add_child(v)
	root.msaa_3d = Viewport.MSAA_4X if int(opt.q) > 1 else Viewport.MSAA_2X
	RenderingServer.directional_shadow_atlas_set_size(4096, true)
	print("start ", Time.get_ticks_msec() - t0)
	await v.build(func(_f: float) -> void: pass)
	print("built ", Time.get_ticks_msec() - t0)
	if OS.has_environment("BENCH"): # where the time of one frame goes
		var u := [0, 0, 0, 0, 0, 0, 0]
		for i in 900:
			var t := [Time.get_ticks_usec()]
			m.step()
			m.events.clear()
			t.append(Time.get_ticks_usec())
			v.capture()
			t.append(Time.get_ticks_usec())
			var b := v.ball.position
			var g := WorkerThreadPool.add_group_task(func(j: int) -> void: v.drv[j].pose(1.0, b, 1.0 / 60.0), v.hum.size(), -1, true)
			WorkerThreadPool.wait_for_group_task_completion(g)
			t.append(Time.get_ticks_usec())
			for h in v.hum:
				h.show_pose()
			t.append(Time.get_ticks_usec())
			for x in v.ground.goals:
				x.update(1.0 / 60.0, b, Vector3(m.ball.vx, m.ball.vy, m.ball.vz))
			t.append(Time.get_ticks_usec())
			v._camera(1.0 / 60.0)
			v._overlays()
			t.append(Time.get_ticks_usec())
			for k in 6:
				u[k] += t[k + 1] - t[k]
		print("us per step: sim ", u[0] / 900, " capture ", u[1] / 900, " pose ", u[2] / 900, " show ", u[3] / 900, " goals ", u[4] / 900, " camera ", u[5] / 900)
		quit()
		return
	var n := 0
	var steps := 0
	var us := 0
	var up := 0
	for s: String in shots:
		var p := s.split(":")
		var goal := int(float(p[0]) * 60.0)
		while steps < goal:
			m.step()
			m.events.clear()
			v.capture()
			steps += 1
			if goal - steps < 90: # only the last moments need finished poses
				var q := Time.get_ticks_usec()
				v.render(1.0, 1.0 / 60.0)
				us += Time.get_ticks_usec() - q
				up += 1
		v.mode = p[1] if p.size() > 1 and p[1] != "" else "tele"
		if p.size() > 2:
			v.close_up(m.owner.i if p[2] == "o" and m.owner else int(p[2]), 5.0)
		else:
			v.close_t = 0.0
		v.cut()
		for i in 3:
			v.render(1.0, 0.0001)
			await process_frame
		var q2 := Time.get_ticks_msec()
		await RenderingServer.frame_post_draw
		root.get_texture().get_image().save_png(a[0] if n == 0 else a[0].replace(".png", "_%d.png" % n))
		print("shot ", n, " ", m.phase, " owner ", m.owner.def.short if m.owner else "-", " frame ms ", Time.get_ticks_msec() - q2, " draws ", RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_DRAW_CALLS_IN_FRAME), " tris ", RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_PRIMITIVES_IN_FRAME))
		n += 1
	if opt.has("vary"):
		var e: Environment = v.day.env
		var L0: DirectionalLight3D = v.day.suns[0]
		var i0 := L0.light_energy
		var f0 := e.fog_density
		var sets: Array = [
			func(): e.tonemap_mode = 3; e.tonemap_exposure *= 0.72; e.fog_density = f0 * 0.4,
			func(): e.ambient_light_energy *= 0.6; L0.light_energy = i0 * 1.35,
			func(): e.tonemap_mode = 4; e.tonemap_exposure = 1.0; e.adjustment_contrast = 1.2; e.adjustment_saturation = 1.3,
			func(): e.tonemap_mode = 2; e.tonemap_exposure = 0.8; e.adjustment_contrast = 1.05; e.adjustment_saturation = 1.1]
		for k in sets.size():
			sets[k].call()
			for c in 2:
				v.close_t = 0.0
				if c:
					v.close_up(4, 5.0)
				v.cut()
				for i in 3:
					v.render(1.0, 0.0001)
					await process_frame
				await RenderingServer.frame_post_draw
				root.get_texture().get_image().save_png(a[0].replace(".png", "_v%d%d.png" % [k, c]))
	print("view us per step ", us / maxi(1, up))
	quit()
