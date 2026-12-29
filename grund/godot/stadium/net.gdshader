shader_type spatial;
render_mode cull_disabled;
uniform vec3 color = vec3(0.86);
void fragment() {
	vec2 g = abs(fract(UV * 2.0) - 0.5), w = fwidth(UV * 2.0);
	float d = max(smoothstep(0.5 - 0.055 - w.x, 0.5 - 0.02, g.x), smoothstep(0.5 - 0.055 - w.y, 0.5 - 0.02, g.y));
	float far = smoothstep(0.25, 0.9, max(w.x, w.y));
	ALBEDO = color;
	ALPHA = mix(d * 0.95, 0.24, far);
	ROUGHNESS = 0.9;
}
