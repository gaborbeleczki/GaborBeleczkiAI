extends SceneTree
## leaves the game at an awkward moment: -s tests/quit.gd -- [frames after the menu starts / m<frames after the match starts loading>]
func _init() -> void:
	_run.call_deferred()
func _run() -> void:
	var a := OS.get_cmdline_user_args()[0]
	var main: Node = load("res://game/main.tscn").instantiate()
	root.add_child(main)
	while main.menu == null:
		await process_frame
	if a.begins_with("m"):
		main.menu._start()
		while main.play == null:
			await process_frame
	for i in int(a.trim_prefix("m")):
		await process_frame
	print("quit now")
	quit()
