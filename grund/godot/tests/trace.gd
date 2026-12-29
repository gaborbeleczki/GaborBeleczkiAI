## Plays a match without graphics and prints where everybody is: godot --headless --path godot -s tests/trace.gd -- <seed> <steps> <every>
extends SceneTree

func _init() -> void:
	var a := OS.get_cmdline_user_args()
	var db := GameDb.open()
	var lg: Array = db.clubs_of("GB1")
	var cfg: Dictionary = SimSetup.baseCfg(SimSetup.teamOf(db, lg[0]), SimSetup.teamOf(db, lg[7]), int(a[0]), 300)
	var m := SimMatch.new(cfg)
	var t0: int = Time.get_ticks_usec()
	var n: int = int(a[1])
	for i in n:
		m.step()
		if (i + 1) % int(a[2]) == 0:
			var s: String = "%d ball %.5f %.5f %.5f |" % [i + 1, m.ball.px, m.ball.py, m.ball.pz]
			for p in [m.ps[0], m.ps[5], m.ps[9], m.ps[14], m.ps[20]]:
				s += " %.5f,%.5f" % [p.x, p.z]
			print(s, " | ", m.phase, " ", int(m.owner.i) if m.owner else -1, " ", m.score.map(func(x): return int(x)))
	print("us per step ", (Time.get_ticks_usec() - t0) / n)
	quit()
