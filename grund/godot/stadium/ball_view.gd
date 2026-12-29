## The match ball: 32 stitched panels that turn exactly as the physics spins them.
class_name BallView
extends MeshInstance3D

const STYLES: Array = [["fbfbf8", "16181d", "16181d"], ["fbfbfb", "1f4bff", "ff5a2a"], ["f4ff52", "101418", "ff2d6b"], ["ff7a1a", "14161a", "ffffff"]]

func _init(style: int = 0) -> void:
	var f: float = (1.0 + sqrt(5.0)) / 2.0
	var V: Array[Vector3] = []
	for a in [-1.0, 1.0]:
		for b in [-f, f]:
			V.append_array([Vector3(0, a, b), Vector3(a, b, 0), Vector3(b, 0, a)])
	var out: Array = []
	for v in V:
		var n: Vector3 = v.normalized()
		out.append(Vector4(n.x, n.y, n.z, 1.0 / 0.9393))
	for i in 12:
		for j in range(i + 1, 12):
			for k in range(j + 1, 12):
				if V[i].distance_to(V[j]) < 2.1 and V[j].distance_to(V[k]) < 2.1 and V[i].distance_to(V[k]) < 2.1:
					var n: Vector3 = (V[i] + V[j] + V[k]).normalized()
					out.append(Vector4(n.x, n.y, n.z, 1.0 / 0.9149))
	var c: Array = STYLES[style]
	var sm := SphereMesh.new()
	sm.radius = 0.11
	sm.height = 0.22
	sm.radial_segments = 48
	sm.rings = 24
	mesh = sm
	material_override = MeshKit.shader("res://stadium/ball.gdshader", { "faces": out, "a": MeshKit.lin(Color(c[0])), "b": MeshKit.lin(Color(c[1])), "c": MeshKit.lin(Color(c[2])) })

func spin(w: Vector3, dt: float) -> void:
	var s: float = w.length()
	if s > 0.01:
		basis = (Basis(w / s, s * dt) * basis).orthonormalized()
