## Pitch, blades of grass near the camera, corner flags and both goals.
class_name Ground
extends Node3D

var goals: Array[Goal] = []
var blades: ShaderMaterial
var pitch: ShaderMaterial
var _field: MultiMeshInstance3D

func lighten(quality: int) -> void:
	if _field:
		_field.visible = quality > 0
		_field.multimesh.visible_instance_count = mini(_field.multimesh.instance_count, [0, 60000, 130000, 240000][quality])

func _init(cfg: Dictionary, day: Daylight, quality: int, stripes: int, accent: Color) -> void:
	var m := MeshInstance3D.new()
	m.mesh = PlaneMesh.new()
	m.mesh.size = Vector2(cfg.L + 16.0, cfg.W + 14.0)
	pitch = MeshKit.shader("res://stadium/pitch.gdshader", { "size": Vector2(cfg.L, cfg.W), "box": cfg.box, "stripes": float(stripes), "wet": day.wet, "snow": day.snow, "line_col": MeshKit.lin(Color("e8622a") if day.snow > 0.0 else Color("f3f5f0")) })
	m.mesh.material = pitch
	m.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(m)
	if quality > 0:
		var k := MeshKit.new()
		k.pos = PackedVector3Array([Vector3(-0.006, 0, 0), Vector3(0.006, 0, 0), Vector3(-0.0035, 0.55, 0), Vector3(0.0035, 0.55, 0), Vector3(0, 1, 0)])
		for i in 5:
			k.nor.append(Vector3.UP)
			k.uv.append(Vector2.ZERO)
		k.idx = PackedInt32Array([0, 1, 2, 2, 1, 3, 2, 3, 4])
		blades = MeshKit.shader("res://stadium/blades.gdshader", { "lim": Vector4(cfg.L / 2.0, cfg.W / 2.0, 6.0, float(stripes > 0)), "snow": day.snow })
		var mm := MultiMesh.new()
		mm.transform_format = MultiMesh.TRANSFORM_3D
		mm.mesh = k.mesh(blades)
		mm.instance_count = [0, 60000, 130000, 240000][quality]
		mm.custom_aabb = AABB(Vector3(-80, -1, -60), Vector3(160, 3, 120))
		var b := PackedFloat32Array() # every blade works out its own place, so all start the same
		b.resize(12 * 1000)
		for i in 1000:
			b[i * 12] = 1.0
			b[i * 12 + 5] = 1.0
			b[i * 12 + 10] = 1.0
		var all := PackedFloat32Array()
		@warning_ignore("integer_division")
		for i in mm.instance_count / 1000:
			all.append_array(b)
		mm.buffer = all
		_field = MultiMeshInstance3D.new()
		_field.multimesh = mm
		_field.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		add_child(_field)
	for s in [-1, 1]:
		var g := Goal.new(cfg, s)
		goals.append(g)
		add_child(g)
	if not cfg.get("walls"):
		var pole := MeshKit.new()
		var cloth := MeshKit.new()
		for sx in [-1.0, 1.0]:
			for sz in [-1.0, 1.0]:
				var p := Vector3(sx * cfg.L / 2.0, 0, sz * cfg.W / 2.0)
				pole.bar(p, p + Vector3(0, 1.5, 0), 0.02, 8)
				var d := Vector3(0.36, -0.02, 0.22)
				cloth.quad(p + Vector3(0, 1.18, 0), p + Vector3(0, 1.18, 0) + d, p + Vector3(0, 1.48, 0) + d, p + Vector3(0, 1.48, 0))
		var pm := StandardMaterial3D.new()
		pm.albedo_color = Color("f2f2ee")
		add_child(pole.node(pm))
		var fm := StandardMaterial3D.new()
		fm.albedo_color = accent
		fm.cull_mode = BaseMaterial3D.CULL_DISABLED
		add_child(cloth.node(fm))

## the patch of real blades follows the camera and is only drawn when it is close to the ground
func follow(cam: Camera3D) -> void:
	if not _field:
		return
	var p: Vector3 = cam.global_position
	var f: Vector3 = -cam.global_basis.z
	_field.visible = p.y < 7.0 and cam.fov > 12.0
	var c: Vector3 = p + Vector3(f.x, 0, f.z).normalized() * 9.0
	blades.set_shader_parameter("centre", c)
