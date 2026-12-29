extends SceneTree
## whole matches without a picture: godot --headless --path . -s tests/full.gd -- <seed> <count> [human]
## prints one line per match, so numbers can be compared with tests/full.ts of the browser engine
func _init() -> void:
	var a := OS.get_cmdline_user_args()
	var seed_ := int(a[0])
	var db := GameDb.open()
	var lg: Array = db.clubs_of("GB1")
	for n in int(a[1]):
		var s := seed_ + n
		var m := SimMatch.new(SimSetup.baseCfg(SimSetup.teamOf(db, lg[s % lg.size()]), SimSetup.teamOf(db, lg[(s * 7 + 3) % lg.size()]), s, float(a[3]) if a.size() > 3 else 150.0))
		if a.size() > 2:
			m.cfg.human = 0
			m.cfg.extraTime = true
			m.cfg.penalties = true
		var t0 := Time.get_ticks_usec()
		var i := 0
		var seen := {}
		while m.phase != "full" and i < 40000:
			if a.size() > 2:
				_press(m.input_, i)
			m.step()
			i += 1
			if m.restart:
				seen[m.restart.type] = true
			elif m.phase == "shootout":
				seen["shootout"] = true
		var st: Array = m.stat
		print("match ", s, " ", int(m.score[0]), "-", int(m.score[1]), " shots ", int(st[0].shots + st[1].shots), " pass ", int(st[0]["pass"] + st[1]["pass"]), " ok ", int(st[0].passOk + st[1].passOk), " fouls ", int(st[0].fouls + st[1].fouls), " corners ", int(st[0].corners + st[1].corners), " steps ", i, " us ", int((Time.get_ticks_usec() - t0) / float(i)), " ", " ".join(seen.keys()))
	quit()

func _press(I: Dictionary, i: int) -> void:
	var f := func(n: int, p: int, q: int) -> bool: return i % n >= p and i % n < q
	I.mx = cos(floorf(i / 40.0) * 0.7) * 0.9
	I.mz = sin(floorf(i / 40.0) * 0.7) * 0.9
	I.sprint = f.call(130, 40, 100)
	I.close = f.call(700, 0, 90)
	I["pass"] = f.call(97, 10, 22)
	I.shoot = f.call(331, 5, 40)
	I.lob = f.call(503, 100, 120)
	I.through = f.call(611, 300, 325)
	I.sw = f.call(443, 0, 5)
	I.skill = f.call(377, 200, 206)
