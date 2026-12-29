// Steel, concrete and house walls with procedural dirt; windows light up at night.
shader_type spatial;
render_mode cull_disabled;
uniform sampler2D noise : filter_linear_mipmap_anisotropic, repeat_enable;
uniform vec3 color = vec3(0.3);
uniform float rough = 0.8;
uniform float metal = 0.0;
uniform float dirt = 0.25;
uniform float windows = 0.0; // 0 none, 1 dark by day, 2 lit at night
uniform vec3 glow = vec3(0.0);
varying vec3 wp;
void vertex() { wp = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz; }
void fragment() {
	float n = texture(noise, vec2(wp.x + wp.z, wp.y) * 0.05).r * 0.6 + texture(noise, vec2(wp.x - wp.z, wp.y * 2.0) * 0.31).g * 0.4;
	vec3 c = color * (1.0 + (n - 0.5) * dirt * 2.0);
	EMISSION = glow;
	if (windows > 0.5) {
		vec2 w = vec2(wp.x + wp.z, wp.y) / vec2(2.6, 3.2), f = abs(fract(w) - 0.5);
		float win = step(f.x, 0.3) * step(f.y, 0.28) * step(abs(normalize(cross(dFdx(wp), dFdy(wp))).y), 0.5);
		float on = step(0.62, texture(noise, (floor(w) + 0.5) / 256.0).a);
		c = mix(c, vec3(0.05, 0.07, 0.1), win * 0.8);
		if (windows > 1.5) EMISSION = vec3(1.0, 0.72, 0.38) * win * on * 0.9;
	}
	ALBEDO = c;
	ROUGHNESS = rough;
	METALLIC = metal;
}
