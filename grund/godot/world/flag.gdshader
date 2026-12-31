// The red and green flag of the Pál Street boys.
shader_type spatial;
render_mode cull_disabled;
void vertex() {
	float x = VERTEX.x;
	VERTEX.y += -x * 0.12 + sin(x * 3.0 - TIME * 5.0) * 0.03;
	VERTEX.z = sin(x * 4.0 - TIME * 6.0) * 0.13 * x;
	NORMAL = normalize(vec3(-cos(x * 4.0 - TIME * 6.0) * 0.52 * x, 0.0, 1.0));
}
void fragment() {
	ALBEDO = UV.y < 0.5 ? vec3(0.45, 0.018, 0.024) : vec3(0.014, 0.147, 0.042);
	ROUGHNESS = 0.9;
	if (!FRONT_FACING) NORMAL = -NORMAL;
}
