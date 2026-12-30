extends SceneTree
## writes the licence texts of the engine and everything inside it: -s tools/licences.gd -- out.txt
func _init() -> void:
	var t: String = "GRUND is made with the Godot Engine (godotengine.org).\n\n" + Engine.get_license_text() + "\n\n"
	t += "The engine contains these parts:\n\n"
	for c: Dictionary in Engine.get_copyright_info():
		t += c.name + "\n"
		for p: Dictionary in c.parts:
			t += "  (c) " + "; ".join(p.copyright) + "\n  Licence: " + p.license + "\n"
	t += "\n\nLicence texts\n\n"
	var l: Dictionary = Engine.get_license_info()
	for k: String in l:
		t += "=== " + k + " ===\n\n" + l[k] + "\n\n"
	for f in ["archivo", "saira"]:
		t += "=== Font " + f.capitalize() + " ===\n\n" + FileAccess.get_file_as_string("res://art/%s-LICENSE.txt" % f) + "\n\n"
	var o: FileAccess = FileAccess.open(OS.get_cmdline_user_args()[0], FileAccess.WRITE)
	o.store_string(t)
	o.close()
	quit()
