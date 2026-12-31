// River, harbour and sea.
shader_type spatial;
uniform sampler2D noise : filter_linear_mipmap_anisotropic, repeat_enable;
uniform vec3 color : source_color = vec3(0.1, 0.2, 0.2);
uniform float dull = 0.0;
varying vec3 wp;
void vertex() { wp = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz; }
float h(vec2 p) { return texture(noise, p).r; }
void fragment() {
	vec2 p = wp.xz, u = vec2(0.02, 0.0), v = vec2(0.012, 0.0);
	float t = TIME, d = length(wp - CAMERA_POSITION_WORLD);
	vec2 a1 = p * vec2(0.011, 0.017) + t * vec2(0.004, 0.002), a2 = p * vec2(0.017, 0.012) - t * vec2(0.003, -0.004), b1 = p * 0.07 + t * vec2(0.013, 0.009), b2 = p * 0.09 - t * vec2(0.011, 0.015);
	vec2 a = vec2(h(a1) - h(a1 + 0.02), h(a2) - h(a2 + 0.02)), b = vec2(h(b1) - h(b1 + 0.012), h(b2) - h(b2 + 0.012));
	vec2 g = (a * 0.9 + b * 1.3) / (1.0 + d * 0.012);
	NORMAL = normalize((VIEW_MATRIX * vec4(g.x, 1.0, g.y, 0.0)).xyz);
	float fr = pow(1.0 - clamp(dot(NORMAL, VIEW), 0.0, 1.0), 4.0);
	ALBEDO = color * 0.7;
	EMISSION = color * 0.12 * (1.0 - fr);
	ROUGHNESS = mix(0.07, 0.22, dull);
	SPECULAR = 0.55;
}
