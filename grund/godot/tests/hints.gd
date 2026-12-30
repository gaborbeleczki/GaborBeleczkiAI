extends SceneTree
## how often do the button hints change, and how often only for a moment? -- [seed]
func _init() -> void:
	var a: PackedStringArray = OS.get_cmdline_user_args()
	var db := GameDb.open()
	var L: Array = db.clubs_of("GB1")
	var m := SimMatch.new(SimSetup.baseCfg(SimSetup.teamOf(db, L[1]), SimSetup.teamOf(db, L[5]), float(a[0]) if a.size() else 1.0, 120.0))
	var on: Array = [false, false]
	var since: Array = [0, 0]
	var changes: Array = [0, 0]
	var short: Array = [0, 0]
	var n: int = 0
	for i in 40000:
		m.step()
		m.events.clear()
		if m.phase == "full":
			break
		if m.phase != "play":
			continue
		n += 1
		var now: Array = [m.owner != null and m.owner.team == 0, Hud.ours(m, 0, on[1])]
		for k in 2:
			since[k] += 1
			if now[k] != on[k]:
				changes[k] += 1
				short[k] += 1 if since[k] < 30 else 0
				since[k] = 0
				on[k] = now[k]
	print("minutes %.1f | before: %d changes, %d under half a second | now: %d changes, %d under half a second" % [n / 3600.0, changes[0], short[0], changes[1], short[1]])
	quit()
