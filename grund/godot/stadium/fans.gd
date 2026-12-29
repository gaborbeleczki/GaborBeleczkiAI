## Photographs of 16 different spectators in 6 poses, taken from the same people models the players use.
class_name Fans
extends RefCounted

const CW: int = 128
const CH: int = 256

static func atlas(host: Node, lib: HumanLib, home: Texture2D, away: Texture2D, cold: bool) -> ImageTexture:
	var v := SubViewport.new()
	v.size = Vector2i(16 * CW, 6 * CH)
	v.own_world_3d = true
	v.transparent_bg = true
	v.msaa_3d = Viewport.MSAA_4X
	v.render_target_update_mode = SubViewport.UPDATE_ONCE
	var we := WorldEnvironment.new()
	we.environment = Environment.new()
	we.environment.background_mode = Environment.BG_CLEAR_COLOR
	we.environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	we.environment.ambient_light_color = Color(0.92, 0.94, 0.97)
	we.environment.ambient_light_energy = 0.62
	v.add_child(we)
	var d := DirectionalLight3D.new()
	d.basis = Basis.looking_at(-Vector3(1.5, 4, 3).normalized())
	d.light_energy = 0.8
	v.add_child(d)
	var cam := Camera3D.new()
	cam.projection = Camera3D.PROJECTION_ORTHOGONAL
	cam.size = 6 * 2.08
	cam.position = Vector3(16 * 0.52, 6 * 1.04, 20)
	v.add_child(cam)
	var r := JSRng.new(91)
	var jobs: Array = []
	for c in 16: # 0-7 home shirts, 8-9 away shirts, the rest in their own clothes
		var fem: bool = r.chance(0.34)
		var kit: bool = c < 10
		var sk: float = r.next()
		var hair: String = r.pick(["long", "bun", "long"]) if fem and not kit else r.pick(["short", "side", "curly", "buzz", "short", "bald", "afro"])
		var look: Dictionary = { "seed": c * 131 + 7, "height": 1.68 if fem else 1.8, "skin": sk * 0.4 if sk < 0.62 else (0.4 + (sk - 0.62) * 2.0 if sk < 0.86 else -0.3), "hair": hair, "hairColor": r.pick(["black", "darkbrown", "brown", "blond", "grey", "ginger"]), "beard": 0 if fem else r.int_(3), "heavy": r.next() * 0.9, "female": 1.0 if fem and not kit else 0.0 }
		var o: Dictionary = { "outfit": "kit", "map": home if c < 8 else away, "lods": false }
		if not kit:
			o.outfit = r.pick(["c_jacket", "c_jacket", "c_shirt"]) if cold else (r.pick(["c_fem1", "c_fem2"]) if fem else r.pick(["c_tee", "c_white", "c_shirt", "c_jacket"]))
			o.map = lib.cloth_tex(o.outfit)
			lib.cloth_tex("c_shoes")
		jobs.append([look, o, (r.next() - 0.5) * 0.7])
	var made: Array = []
	made.resize(16)
	var g: int = WorkerThreadPool.add_group_task(func(i: int) -> void: made[i] = Human.prepare(lib, jobs[i][0], jobs[i][1]), 16)
	while not WorkerThreadPool.is_group_task_completed(g):
		await host.get_tree().process_frame
	WorkerThreadPool.wait_for_group_task_completion(g)
	var poses: Array = ["wait", "wait", "clap", "clap", "armsup", "armsup"]
	var tm: Array = [0.3, 2.1, 0.02, 0.17, 0.35, 0.8]
	host.add_child(v)
	for c in 16:
		for k in 6:
			var h: Human = made[c] if k == 0 else Human.twin(made[c], lib)
			h.position = Vector3((c + 0.5) * 1.04, (5 - k) * 2.08 + 0.02, 0)
			h.rotation.y = jobs[c][2]
			v.add_child(h)
			var cl: Clips.Clip = lib.clips.all[poses[k]]
			h.an.act = cl
			h.an.act_upper = false
			h.an.act_t = fmod(tm[k] + (c * 0.31 if k < 2 else 0.0), cl.dur)
			h.an.look = Vector3(0, 1.3, 6)
			for i in 12:
				h.an.update(0.05)
			h.show_pose()
	return (await Kit.bake([v]))[0]
