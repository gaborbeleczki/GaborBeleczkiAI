shader_type spatial;
render_mode unshaded, shadows_disabled;
void fragment() {
	if (fract(UV.x * 26.0 - TIME * 1.2) > 0.6) discard;
	ALBEDO = vec3(1.0, 0.55, 0.0);
	EMISSION = vec3(0.6, 0.3, 0.0);
}
