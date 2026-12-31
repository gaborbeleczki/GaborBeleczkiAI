// Chain-link fence, drawn as thin wires that fade evenly with distance.
shader_type spatial;
render_mode cull_disabled, depth_draw_never;
global uniform vec4 city_cut; // half length, half width, height, on
varying vec3 wp;
void vertex() { wp = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz; }
void fragment() {
	vec2 q = vec2(wp.x + wp.z, wp.y) / 0.085, d = vec2(q.x + q.y, q.x - q.y);
	vec2 a = fwidth(d) + 0.0001, e = abs(fract(d) - 0.5), w = vec2(0.055);
	vec2 l = clamp((w + a * 0.5 - (0.5 - e)) / a, 0.0, 1.0) * min(vec2(1.0), 2.0 * w / a + 0.35);
	l = mix(l, 2.0 * w, smoothstep(0.35, 0.9, a));
	ALBEDO = vec3(0.30, 0.33, 0.35);
	METALLIC = 0.4;
	ROUGHNESS = 0.5;
	ALPHA = clamp(1.0 - (1.0 - l.x) * (1.0 - l.y), 0.0, 1.0) * 0.9;
	if (city_cut.w > 0.5 && wp.y > city_cut.z && abs(wp.z - city_cut.y - 0.1) < 0.3) ALPHA = 0.0;
	if (!FRONT_FACING) NORMAL = -NORMAL;
}
