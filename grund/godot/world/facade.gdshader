// House fronts: painted atlas with relief; every window decides for itself whether somebody is at home.
shader_type spatial;
render_mode cull_back;
uniform sampler2D noise : filter_linear_mipmap, repeat_enable;
uniform sampler2D map : source_color, filter_linear_mipmap_anisotropic, repeat_disable;
uniform sampler2D dat : filter_linear_mipmap, repeat_disable; // tint, roughness, light
uniform sampler2D nrm : filter_linear_mipmap_anisotropic, repeat_disable; // relief x, y, shade in corners
global uniform float city_night;
uniform float lit = 0.55;
varying flat float seed;
varying vec3 tint;
varying vec3 wp;
varying vec3 wn;
vec3 lin(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c)); }
void vertex() {
	tint = lin(CUSTOM0.rgb);
	seed = CUSTOM0.a;
	wp = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	wn = NORMAL;
}
void fragment() {
	vec3 tx = texture(map, UV).rgb, d = texture(dat, UV).rgb, r = texture(nrm, UV).rgb;
	vec2 q = vec2(wp.x + wp.z, wp.y);
	float gr = texture(noise, q * 0.021).r * 0.6 + texture(noise, q * vec2(0.13, 0.018)).g * 0.4;
	vec3 col = mix(tx, tx * tint, d.r) * mix(1.0, 0.62 + 0.7 * gr, 0.55);
	col *= mix(0.72, 1.0, smoothstep(0.0, 1.6, wp.y));
	vec2 b = r.xy * 2.0 - 1.0;
	vec3 t = normalize(cross(vec3(0.0, 1.0, 0.0), wn));
	NORMAL = normalize((VIEW_MATRIX * vec4(t * b.x + vec3(0.0, b.y, 0.0) + wn * sqrt(max(0.05, 1.0 - dot(b, b))), 0.0)).xyz);
	AO = mix(0.3, 1.0, r.b);
	AO_LIGHT_AFFECT = 0.6;
	float hs = fract(seed * 7.13), on = step(hs, lit);
	vec3 lc = fract(seed * 11.3) > 0.93 ? vec3(0.45, 0.6, 1.0) : mix(vec3(1.0, 0.62, 0.28), vec3(0.95, 0.86, 0.7), fract(seed * 3.7));
	EMISSION = lc * d.b * on * city_night * (0.35 + 0.65 * fract(seed * 5.1)) * (0.55 + 0.45 * tx.g + 0.35 * fract(q.y * 0.3)) * 1.4;
	ALBEDO = col;
	ROUGHNESS = d.g;
	SPECULAR = mix(0.3, 0.7, step(d.g, 0.25));
}
