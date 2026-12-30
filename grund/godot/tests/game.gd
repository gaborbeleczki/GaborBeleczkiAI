extends SceneTree
## plays the real game with real key presses: --fixed-fps 60 -s tests/game.gd -- [half seconds] [key=value for Settings ...] [shots=prefix] [stop=N]
func _init() -> void:
	_run.call_deferred()
func _run() -> void:
	var a := OS.get_cmdline_user_args()
	var opt: Dictionary = { "sec": a[0] if a.size() else "30", "auto": "0", "full": "0" }
	for i in range(1, a.size()):
		opt[a[i].get_slice("=", 0)] = a[i].get_slice("=", 1)
	var main: Node = load("res://game/main.tscn").instantiate()
	root.add_child(main)
	var r := Robot.new()
	r.main = main
	main.robot = r
	main.add_child(r)
	r.fast = true
	r.pre = opt.shots + "_" if opt.has("shots") else ""
	var res: Dictionary = await r.play(opt)
	print("frames ", res.frames, " us per frame ", int(res.sec * 1e6 / maxi(1, res.frames)), " phases ", res.seen)
	print("back in menu: ", res.back)
	quit()
