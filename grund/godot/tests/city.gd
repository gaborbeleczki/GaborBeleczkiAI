extends SceneTree
## pictures of a district: godot --path . -s tests/city.gd -- <id> <quality> <out.png> [x y z tx ty tz fov]...
func _init() -> void:
	_run.call_deferred()
func _run() -> void:
	var a := OS.get_cmdline_user_args()
	var t0 := Time.get_ticks_msec()
	var c := City.new()
	root.add_child(c)
	await c.build(a[0], int(a[1]), func(_k: float) -> void: pass)
	print(a[0], " built in ", Time.get_ticks_msec() - t0, " ms, obstacles ", c.solids.all.size(), " lights ", c._pool.size())
	var cam := Camera3D.new()
	cam.far = 1500.0
	cam.near = 0.1
	root.add_child(cam)
	cam.make_current()
	var shots: Array = [[10, 2.2, 22, 4, 1.6, 0, 60], [-10, 1.7, 14, -40, 6, -30, 60], [0, 30, 60, 0, 0, 0, 50]]
	if a.size() > 3:
		shots = []
		for i in range(3, a.size() - 6, 7):
			shots.append(range(7).map(func(k: int) -> float: return float(a[i + k])))
	for i in shots.size():
		var s: Array = shots[i]
		cam.look_at_from_position(Vector3(s[0], s[1], s[2]), Vector3(s[3], s[4], s[5]))
		cam.fov = s[6]
		for f in 6:
			c._gt = 0.0
			c.update(0.1, cam.position, Vector3(0, 0.11, 0), Vector3.ZERO)
			await process_frame
		RenderingServer.force_draw()
		root.get_texture().get_image().save_png(a[2].replace(".png", "_%d.png" % i))
	print("draws ", Performance.get_monitor(Performance.RENDER_TOTAL_DRAW_CALLS_IN_FRAME), " tris ", Performance.get_monitor(Performance.RENDER_TOTAL_PRIMITIVES_IN_FRAME), " vram MB ", Performance.get_monitor(Performance.RENDER_TEXTURE_MEM_USED) / 1048576.0)
	quit()
