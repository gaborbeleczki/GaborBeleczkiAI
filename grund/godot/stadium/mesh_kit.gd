## Collects simple shapes into one mesh. Corner order is counter-clockwise seen from the lit side.
class_name MeshKit
extends RefCounted

var pos := PackedVector3Array()
var nor := PackedVector3Array()
var uv := PackedVector2Array()
var uv2 := PackedVector2Array()
var custom := PackedFloat32Array()
var idx := PackedInt32Array()

func quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3, ta := Vector2(0, 0), tb := Vector2(1, 0), tc := Vector2(1, 1), td := Vector2(0, 1)) -> void:
	var n: int = pos.size()
	var m: Vector3 = (b - a).cross(c - a)
	if m.length_squared() < 1e-12:
		m = (c - a).cross(d - a)
	m = m.normalized()
	pos.append_array([a, b, c, d])
	nor.append_array([m, m, m, m])
	uv.append_array([ta, tb, tc, td])
	idx.append_array([n, n + 2, n + 1, n, n + 3, n + 2])

func box(size: Vector3, at: Vector3, ry: float = 0.0) -> void:
	var b := Basis(Vector3.UP, ry)
	var h: Vector3 = size * 0.5
	for f in [[Vector3(1, 0, 0), Vector3(0, 0, -1), Vector3(0, 1, 0)], [Vector3(-1, 0, 0), Vector3(0, 0, 1), Vector3(0, 1, 0)], [Vector3(0, 1, 0), Vector3(1, 0, 0), Vector3(0, 0, -1)], [Vector3(0, -1, 0), Vector3(1, 0, 0), Vector3(0, 0, 1)], [Vector3(0, 0, 1), Vector3(1, 0, 0), Vector3(0, 1, 0)], [Vector3(0, 0, -1), Vector3(-1, 0, 0), Vector3(0, 1, 0)]]:
		var o: Vector3 = f[0] * h
		var u: Vector3 = f[1] * h
		var v: Vector3 = f[2] * h
		quad(at + b * (o - u - v), at + b * (o + u - v), at + b * (o + u + v), at + b * (o - u + v))

## a round bar from a to b
func bar(a: Vector3, b: Vector3, r: float, n: int = 6, r2: float = -1.0) -> void:
	var d: Vector3 = (b - a).normalized()
	var s: Vector3 = d.cross(Vector3.RIGHT if absf(d.x) < 0.8 else Vector3.UP).normalized()
	var t: Vector3 = d.cross(s)
	var q: float = r if r2 < 0.0 else r2
	var o: int = pos.size()
	for i in n + 1:
		var w: Vector3 = s * cos(TAU * i / n) + t * sin(TAU * i / n)
		pos.append_array([a + w * r, b + w * q])
		nor.append_array([w, w])
		uv.append_array([Vector2(float(i) / n, 0), Vector2(float(i) / n, 1)])
		if i < n:
			var k: int = o + i * 2
			idx.append_array([k, k + 1, k + 2, k + 2, k + 1, k + 3])

func mesh(m: Material) -> ArrayMesh:
	var a: Array = []
	a.resize(Mesh.ARRAY_MAX)
	a[Mesh.ARRAY_VERTEX] = pos
	a[Mesh.ARRAY_NORMAL] = nor
	a[Mesh.ARRAY_TEX_UV] = uv
	if uv2.size():
		a[Mesh.ARRAY_TEX_UV2] = uv2
	var f: int = 0
	if custom.size():
		a[Mesh.ARRAY_CUSTOM0] = custom
		f = Mesh.ARRAY_CUSTOM_RGBA_FLOAT << Mesh.ARRAY_FORMAT_CUSTOM0_SHIFT
	a[Mesh.ARRAY_INDEX] = idx
	var r := ArrayMesh.new()
	r.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, a, [], {}, f)
	r.surface_set_material(0, m)
	return r

func node(m: Material, shadow: bool = true) -> MeshInstance3D:
	var i := MeshInstance3D.new()
	i.mesh = mesh(m)
	i.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_DOUBLE_SIDED if shadow else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return i

static var _noise: ImageTexture
static func noise() -> ImageTexture:
	if _noise == null:
		var im := Image.new()
		im.load_png_from_buffer(FileAccess.get_file_as_bytes("res://art/noise.png"))
		im.generate_mipmaps()
		_noise = ImageTexture.create_from_image(im)
	return _noise

static func lin(c: Color) -> Vector3:
	c = c.srgb_to_linear()
	return Vector3(c.r, c.g, c.b)

static func shader(path: String, p: Dictionary = {}) -> ShaderMaterial:
	var m := ShaderMaterial.new()
	m.shader = load(path)
	m.set_shader_parameter("noise", noise())
	for k in p:
		m.set_shader_parameter(k, p[k])
	return m
