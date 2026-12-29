extends SceneTree
## a look at a stadium: godot --path . -s tests/place.gd -- out.png tod weather league club "x,y,z,tx,ty,tz,fov" quality
func _init() -> void:
	_run.call_deferred()
func _run() -> void:
	var a := OS.get_cmdline_user_args()
	RenderingServer.render_loop_enabled = true
	var t0 := Time.get_ticks_msec()
	var lib := HumanLib.new()
	lib.load_data()
	var db := GameDb.open()
	var club = db.clubs_of(a[3])[int(a[4])]
	var q := int(a[6]) if a.size() > 6 else 2
	var kits: Array = Kit.match_kits(club.kit, db.clubs_of(a[3])[int(a[4]) + 1].kit)
	var tex: Array = await Kit.bake([Kit.sheet(root, lib.seams, kits[0], club.code, "NIMBUS", 1024), Kit.sheet(root, lib.seams, kits[1], "AWY", "VOLTA", 1024)])
	print("kits ", Time.get_ticks_msec() - t0)
	var day := Daylight.new(a[1], a[2], q)
	root.add_child(day)
	var cfg := {"name": club.get("stadium", "x"), "capacity": club.get("cap", 30000), "seed": 5, "c1": club.kit[1], "c2": club.kit[2], "L": 105.0, "W": 68.0, "fill": 0.85}
	print(cfg)
	var ar := Arena.new()
	ar.plan(cfg, day, q)
	print("plan ", Time.get_ticks_msec() - t0)
	var at: Texture2D
	if a.size() > 7: # reuse an earlier crowd photo
		at = ImageTexture.create_from_image(Image.load_from_file(a[7]))
	else:
		at = await Fans.atlas(root, lib, tex[0], tex[1], false)
		at.get_image().save_png(a[0].replace(".png", "_fans.png"))
	print("atlas ", Time.get_ticks_msec() - t0)
	root.add_child(ar)
	await ar.build(at)
	var pitch := {"L": 105.0, "W": 68.0, "goalHalfW": 3.66, "goalH": 2.44, "goalDepth": 2.0, "walls": false, "box": 1.0}
	var gr := Ground.new(pitch, day, q, 1, Color(club.kit[1]))
	root.add_child(gr)
	var b := BallView.new(0)
	b.position = Vector3(0.3, 0.11, 0.2)
	root.add_child(b)
	print("built ", Time.get_ticks_msec() - t0)
	var cam := Camera3D.new()
	root.add_child(cam)
	cam.far = 1500
	cam.near = 0.1
	root.msaa_3d = Viewport.MSAA_4X
	root.positional_shadow_atlas_size = 2048
	RenderingServer.directional_shadow_atlas_set_size(4096, true)
	for l in day.suns:
		print("light ", l.shadow_enabled, " ", l.light_energy, " ", l.global_basis.z, " ", l.directional_shadow_max_distance)
	var i := 0
	var views := a[5].split(";")
	for v in views:
		var n := v.split_floats(",")
		if n.size() < 7:
			n = PackedFloat64Array([0, ar.cam_h, 34 + ar.cam_d, 0, 0, 2, 30])
		cam.look_at_from_position(Vector3(n[0], n[1], n[2]), Vector3(n[3], n[4], n[5]))
		cam.fov = n[6]
		gr.follow(cam)
		for k in 3:
			await process_frame
		var t1 := Time.get_ticks_msec()
		await RenderingServer.frame_post_draw
		root.get_texture().get_image().save_png(a[0] if i == 0 else a[0].replace(".png", "_%d.png" % i))
		print("shot ", i, " frame ", Time.get_ticks_msec() - t1)
		i += 1
	if OS.has_environment("VAR"):
		var l = day.suns[0]
		var k := 0
		var box := MeshInstance3D.new()
		box.mesh = BoxMesh.new()
		box.position = Vector3(44, 0.5, 8)
		root.add_child(box)
		var fl := StandardMaterial3D.new()
		for f in [func(): pass, func(): gr.get_child(0).mesh.material = fl, func(): ar.visible = false, func(): day.suns[0].directional_shadow_mode = 0, func(): cam.far = 300.0]:
			f.call()
			for z in 3:
				await process_frame
			await RenderingServer.frame_post_draw
			root.get_texture().get_image().save_png(a[0].replace(".png", "_v%d.png" % k))
			k += 1
	quit()
