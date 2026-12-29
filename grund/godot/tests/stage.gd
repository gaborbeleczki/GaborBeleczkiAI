extends SceneTree
## a small stage for looking at people: godot --path . -s tests/stage.gd -- <out.png> [seconds] [distance] [height] [turn]
func _init() -> void:
	_run.call_deferred()
func _run() -> void:
	var a := OS.get_cmdline_user_args()
	var t0 := Time.get_ticks_msec()
	var lib := HumanLib.new()
	lib.load_data()
	print("load ", Time.get_ticks_msec() - t0, " ms")
	var env := WorldEnvironment.new()
	env.environment = Environment.new()
	env.environment.background_mode = Environment.BG_SKY
	var sky := Sky.new()
	sky.sky_material = ProceduralSkyMaterial.new()
	env.environment.sky = sky
	env.environment.tonemap_mode = Environment.TONE_MAPPER_AGX
	root.add_child(env)
	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-42, 40, 0)
	sun.shadow_enabled = true
	sun.light_energy = 1.5
	sun.directional_shadow_max_distance = 20.0
	root.add_child(sun)
	var fl := MeshInstance3D.new()
	fl.mesh = PlaneMesh.new()
	fl.mesh.size = Vector2(30, 30)
	fl.mesh.material = StandardMaterial3D.new()
	fl.mesh.material.albedo_color = Color(0.20, 0.33, 0.12)
	root.add_child(fl)
	var db := GameDb.open()
	var code: int = int(a[5]) if a.size() > 5 else 0
	var club = db.clubs_of("GB1")[code]
	var team = SimSetup.teamOf(db, club)
	var kit: Dictionary = Kit.match_kits(club.kit, db.clubs_of("GB1")[(code + 3) % 20].kit)[0]
	var views: Array = [Kit.sheet(root, lib.seams, kit, club.code, Kit.sponsor_of(club.id))]
	for i in 4:
		var d = team.xi[1 + i * 2]
		views.append(Kit.player_print(root, kit, d.num, d.short, false))
	var tex: Array = await Kit.bake(views)
	tex[0].get_image().save_png(a[0].replace(".png", "_kit.png"))
	var ps: Array = []
	t0 = Time.get_ticks_msec()
	for i in 4:
		var d = team.xi[1 + i * 2]
		var h := Human.prepare(lib, Human.look_of(d), {"outfit": "kit", "map": tex[0], "print": tex[1 + i], "boots": Kit.BOOTS[i * 3 % 9], "band": Kit.band(kit) if i == 1 else null})
		h.position = Vector3((i - 1.5) * 0.95, 0, 0)
		root.add_child(h)
		ps.append(h)
	print("people ", (Time.get_ticks_msec() - t0) / 4.0, " ms each")
	var sec := float(a[1]) if a.size() > 1 else 1.0
	var n := int(sec * 60)
	var us := 0
	for f in n:
		for i in 4:
			var an: Animator = ps[i].an
			an.at_x = ps[i].position.x
			an.at_z = ps[i].position.z
			an.look = Vector3(0, 1.4, 5)
			var q := Time.get_ticks_usec()
			an.update(1.0 / 60.0)
			us += Time.get_ticks_usec() - q
	print("pose ", us / float(n * 4), " us")
	for h in ps:
		h.show_pose()
	var cam := Camera3D.new()
	root.add_child(cam)
	var dist := float(a[2]) if a.size() > 2 else 3.4
	var y := float(a[3]) if a.size() > 3 else 1.0
	var turn := float(a[4]) if a.size() > 4 else 0.0
	cam.look_at_from_position(Vector3(sin(turn) * dist, y + 0.25, cos(turn) * dist), Vector3(0, y, 0))
	cam.fov = 40
	cam.make_current()
	for i in 6:
		await process_frame
	await RenderingServer.frame_post_draw
	root.get_texture().get_image().save_png(a[0])
	quit()
