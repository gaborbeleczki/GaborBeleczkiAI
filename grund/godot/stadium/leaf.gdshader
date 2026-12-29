// Tree crowns: clusters of leaves cut out of noise.
shader_type spatial;
render_mode cull_disabled;
uniform sampler2D noise : filter_linear_mipmap, repeat_enable;
varying float v;
void vertex() { v = UV2.x + INSTANCE_CUSTOM.x; }
void fragment() {
	float n = texture(noise, UV * 0.11 + UV2).g * 0.75 + texture(noise, UV * 0.05 + UV2.yx).r * 0.4;
	float r = length(UV - 0.5) * 2.0;
	ALPHA = step(0.62, n + 0.42 * (1.0 - r));
	ALPHA_SCISSOR_THRESHOLD = 0.5;
	ALBEDO = mix(vec3(0.028, 0.062, 0.016), vec3(0.085, 0.135, 0.032), clamp(v * 0.5 + n * 0.4, 0.0, 1.0));
	NORMAL = normalize(NORMAL) * (FRONT_FACING ? 1.0 : -1.0);
	ROUGHNESS = 0.9;
	SPECULAR = 0.15;
	BACKLIGHT = vec3(0.03, 0.06, 0.01);
}
