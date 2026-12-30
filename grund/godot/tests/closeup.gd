extends SceneTree
## how free is the view of the scorer? -- [matches]
func _init() -> void:
	_run.call_deferred()
func _run() -> void:
	var db := GameDb.open()
	var L: Array = db.clubs_of("GB1")
	var lib := HumanLib.new()
	lib.load_data()
	var n := 0
	var blocked := 0
	var goals := 0
	for q in 2:
		var sd := q + int((OS.get_cmdline_user_args() + PackedStringArray(["1"]))[0])
		var m := SimMatch.new(SimSetup.baseCfg(SimSetup.teamOf(db, L[1 + q]), SimSetup.teamOf(db, L[5 + q]), float(sd), 100.0))
		var v := MatchView.new(m, lib, {"kits": Kit.match_kits(L[1].kit, L[5].kit), "sponsors": ["", ""], "quality": 0, "tod": "day", "weather": "clear", "stadium": {"name": "", "capacity": 9000.0, "seed": 4, "c1": "ff0000", "c2": "ffffff", "L": 105.0, "W": 68.0, "fill": 0.1}})
		root.add_child(v)
		await v.build(func(_k: float) -> void: pass)
		var t := 0
		var who := -1
		for i in 14000:
			m.step()
			if m.phase == "break":
				m.stopT = 0.0
			for e in m.events:
				if e.t == "goal" and e.get("p"):
					who = int(e.p.i)
					t = 0
					goals += 1
			m.events.clear()
			v.capture()
			if m.phase != "goal" or who < 0:
				continue
			t += 1
			if t == 54:
				v.close_up(who, 2.9)
			if t < 54 or v.close_t <= 0.0:
				continue
			v.render(1.0, 1.0 / 60.0)
			n += 1
			var c := v.cam.position
			var g := v.hum[who].position + Vector3(0, 1.45, 0)
			var hit := false
			for k in v.hum.size():
				var h: Human = v.hum[k]
				if k == who or not h.visible:
					continue
				var a := Vector2(h.position.x - c.x, h.position.z - c.z)
				var d := Vector2(g.x - c.x, g.z - c.z)
				var f := a.dot(d.normalized())
				if f > 0.3 and f < d.length() - 0.5 and absf(a.cross(d.normalized())) / f < 0.25 / f + 0.12 / d.length():
					hit = true
			blocked += 1 if hit else 0
		v.queue_free()
		await process_frame
	print("goals ", goals, " pictures ", n, " scorer hidden in %.1f %%" % (100.0 * blocked / maxi(1, n)))
	quit()
