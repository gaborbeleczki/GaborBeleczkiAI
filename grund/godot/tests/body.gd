extends SceneTree
## whole matches with (1) or without (0) the ball meeting real arms and legs: -s tests/body.gd -- <seed> <seconds to spend> <0|1> [half seconds]
func _init() -> void:
	var a := OS.get_cmdline_user_args()
	var on: bool = a[2] == "1"
	var db := GameDb.open()
	var lg: Array = db.clubs_of("GB1")
	var lib := HumanLib.new()
	lib.load_data()
	var end := Time.get_ticks_msec() + int(float(a[1]) * 1000.0)
	var s := int(a[0])
	while Time.get_ticks_msec() < end:
		var m := SimMatch.new(SimSetup.baseCfg(SimSetup.teamOf(db, lg[s % lg.size()]), SimSetup.teamOf(db, lg[(s * 7 + 3) % lg.size()]), s, float(a[3]) if a.size() > 3 else 150.0))
		var drv: Array[Driver] = []
		for p in m.ps:
			var l: Dictionary = Human.look_of(p.def)
			drv.append(Driver.new(Animator.new(lib.rig, lib.moves, lib.joints(lib.weights(l)), l.height / 1.82, int(l.seed)), lib.clips))
		var n: Dictionary = { "block": 0, "inter": 0, "touch": 0, "wall": 0, "post": 0, "bounce": 0 }
		var out := 0 ## steps in which nobody has the ball
		var play := 0
		var turn := 0 ## the ball goes to the other team
		var had := -1
		var i := 0
		while m.phase != "full" and i < 60000 and Time.get_ticks_msec() < end + 40000:
			m.step()
			i += 1
			for e in m.events:
				if n.has(e.t):
					n[e.t] += 1
			m.events.clear()
			if m.phase == "play":
				play += 1
				if m.owner:
					if had >= 0 and had != int(m.owner.team):
						turn += 1
					had = int(m.owner.team)
				else:
					out += 1
			else:
				had = -1
			if on:
				var b := Vector3(m.ball.px, m.ball.py, m.ball.pz)
				for k in drv.size():
					var p: SimP = m.ps[k]
					drv[k].capture(p, m, null)
					if absf(p.x - b.x) + absf(p.z - b.z) < 10.0 and not p.off:
						drv[k].pose(1.0, b, 1.0 / 60.0)
						p.limbs = drv[k].limbs
					else:
						p.limbs = null
		if m.phase != "full":
			break
		var t: Array = m.stat
		var sum := func(k: String) -> int: return int(t[0][k] + t[1][k])
		print("R goals %d shots %d onT %d xg %.2f pass %d ok %d tackles %d corners %d fouls %d saves %d block %d inter %d touch %d post %d free %.1f turn %d steps %d" % [m.score[0] + m.score[1], sum.call("shots"), sum.call("onT"), t[0].xg + t[1].xg, sum.call("pass"), sum.call("passOk"), sum.call("tackles"), sum.call("corners"), sum.call("fouls"), sum.call("saves"), n.block, n.inter, n.touch, n.post, 100.0 * out / play, turn, i])
		s += 10
	quit()
