// Pillar of light that marks a place to go.
shader_type spatial;
render_mode unshaded, blend_mix, depth_draw_never, cull_disabled, shadows_disabled;
uniform vec3 color : source_color = vec3(1.0, 0.77, 0.0);
void fragment() {
	float y = 1.0 - UV.y;
	ALBEDO = color * 1.5;
	ALPHA = pow(1.0 - y, 2.2) * 0.62 + 0.25 * step(fract(y * 3.0 - TIME * 0.8), 0.07) * (1.0 - y);
}
