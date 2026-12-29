// Arrow that shows where a corner, free kick, penalty or throw-in will go.
shader_type spatial;
render_mode unshaded, depth_draw_never, depth_test_disabled, cull_disabled, shadows_disabled, fog_disabled;
uniform vec3 c = vec3(1.0, 0.77, 0.0);
varying vec2 v;
void vertex() { v = vec2(VERTEX.x * 4.0, VERTEX.z); }
void fragment() {
	float q = fract(v.y * 9.0 - TIME * 2.0 + abs(v.x) * 0.6);
	ALBEDO = c * 1.2;
	ALPHA = step(0.5, q) * (1.0 - v.y) * 0.85 * step(abs(v.x), 1.0);
}
