extends SceneTree
## how close does the referee come to the ball and to the players?
func _init() -> void:
	_run.call_deferred()
func _run() -> void:
	var db := GameDb.open()
	var L: Array = db.clubs_of("GB1")
	var lib := HumanLib.new()
	lib.load_data()
	var m := SimMatch.new(SimSetup.baseCfg(SimSetup.teamOf(db, L[2]), SimSetup.teamOf(db, L[9]), 4.0, 120.0))
	var v := MatchView.new(m, lib, {"kits": Kit.match_kits(L[2].kit, L[9].kit), "sponsors": ["", ""], "quality": 0, "tod": "day", "weather": "clear", "stadium": {"name": "", "capacity": 9000.0, "seed": 4, "c1": "ff0000", "c2": "ffffff", "L": 105.0, "W": 68.0, "fill": 0.1}})
	root.add_child(v)
	await v.build(func(_k: float) -> void: pass)
	var near := 0
	var touch := 0
	var n := 0
	var sum := 0.0
	var fast := 0.0
	for i in 9000:
		m.step()
		m.events.clear()
		if m.phase == "break":
			m.stopT = 0.0
		v.capture()
		if m.phase != "play":
			continue
		n += 1
		var e = v._ex[0]
		var d := Vector2(e.x - m.ball.px, e.z - m.ball.pz).length()
		sum += d
		fast = maxf(fast, Vector2(e.vx, e.vz).length())
		near += 1 if d < 3.0 else 0
		touch += 1 if m.ps.any(func(p) -> bool: return not p.off and Vector2(e.x - p.x, e.z - p.z).length() < 0.6) else 0
	print("average distance to the ball %.1f m, closer than 3 m %.1f %%, touching a player %.1f %% of the time, top speed %.1f" % [sum / n, 100.0 * near / n, 100.0 * touch / n, fast])
	quit()
