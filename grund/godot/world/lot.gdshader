// Street pitches: painted court, asphalt, sand, dirt or tiles with chalk lines.
shader_type spatial;
uniform sampler2D noise : filter_linear_mipmap_anisotropic, repeat_enable;
uniform vec2 size = vec2(28.0, 16.0);
uniform int kind = 4; // 1 court, 2 asphalt, 3 sand, 4 dirt, 6 tiles
uniform float wet = 0.0;
uniform vec3 line_col : source_color = vec3(0.9);
uniform vec3 tint : source_color = vec3(1.0);
varying vec3 wp;
const float BOX = 0.36;
const float LW = 0.045;
void vertex() { wp = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz; }
float ln(float d) { float a = max(fwidth(d), 0.004); return 1.0 - smoothstep(LW - a, LW + a, abs(d)); }
float marks(vec2 p) {
	vec2 h = size * 0.5, a = abs(p), q = vec2(h.x - a.x, a.y);
	float m = max(ln(a.x - h.x) * step(a.y, h.y + LW), ln(a.y - h.y) * step(a.x, h.x + LW)), r = length(p);
	m = max(m, max(ln(p.x) * step(a.y, h.y), ln(r - 9.15 * BOX)));
	m = max(m, 1.0 - smoothstep(0.13, 0.16, r));
	m = max(m, ln(length(vec2(q.x, max(q.y - 1.5, 0.0))) - min(6.0, h.x * 0.42)) * step(0.0, q.x));
	return m * step(a.x, h.x + LW) * step(a.y, h.y + LW);
}
void fragment() {
	vec2 p = wp.xz, bump = vec2(0.0);
	float near = 1.0 - smoothstep(6.0, 38.0, length(wp - CAMERA_POSITION_WORLD)), rough, chalk = 0.78;
	vec4 n1 = texture(noise, p * 0.013), n2 = texture(noise, p * 0.11 + 0.3), n3 = texture(noise, p * 0.9), n4 = texture(noise, p * 4.3 + 0.17);
	vec3 col;
	if (kind == 1) {
		col = vec3(0.075, 0.17, 0.32) * tint;
		vec2 h = size * 0.5;
		if (abs(p.x) > h.x || abs(p.y) > h.y) col = vec3(0.32, 0.09, 0.06);
		col *= 0.82 + 0.3 * n2.g + 0.12 * (n4.a - 0.5) * near;
		rough = 0.62 + 0.2 * n2.r - 0.45 * wet * smoothstep(0.3, 0.7, n1.r * 0.7 + n2.r * 0.5);
		bump = (vec2(n4.g, n4.r) - 0.5) * 0.12 * near;
	} else if (kind == 2) {
		float cr = smoothstep(0.93, 0.985, texture(noise, p * 0.06 + 0.02 * n2.rg).b);
		col = vec3(0.088, 0.09, 0.095) * tint * (0.72 + 0.42 * n2.r + 0.3 * (n4.a - 0.5) * near);
		col = mix(col, vec3(0.022), cr * 0.8);
		rough = 0.86 - 0.25 * wet;
		bump = (vec2(n4.g, n4.r) - 0.5) * 0.35 * near;
	} else if (kind == 3) {
		col = mix(vec3(0.50, 0.36, 0.20), vec3(0.66, 0.52, 0.33), n2.r * 0.6 + n1.r * 0.4) * tint * (0.9 + 0.16 * (n4.a - 0.5) * near);
		bump = (vec2(texture(noise, p * 0.7).g, texture(noise, p * 0.7 + 0.2).g) - 0.5) + (vec2(n3.g, n3.r) - 0.5) * 0.4 * near;
		rough = 0.97;
		chalk = 0.95; // tapes, not chalk
	} else if (kind == 4) {
		col = mix(vec3(0.24, 0.115, 0.05), vec3(0.40, 0.22, 0.115), n2.r * 0.5 + n1.r * 0.5) * tint * (0.88 + (0.2 * (n4.a - 0.5) + 0.16 * (texture(noise, p * 9.0).a - 0.5)) * near);
		float gr = smoothstep(0.62, 0.72, n1.r * 0.6 + n2.g * 0.5) * step(1.0, max(abs(p.x) - size.x * 0.36, abs(p.y) - size.y * 0.36) + 1.5);
		col = mix(col, vec3(0.07, 0.13, 0.03), gr * 0.7);
		bump = (vec2(n3.g, texture(noise, p * 0.9 + 0.2).g) - 0.5) * 0.6 * near;
		rough = 0.96;
		chalk = 0.62;
	} else {
		vec2 c = p / 1.6, f = abs(fract(c) - 0.5);
		float gj = smoothstep(0.46, 0.49, max(f.x, f.y)), ch = texture(noise, (floor(c) + 0.5) / 256.0).a;
		col = mix(vec3(0.36, 0.30, 0.24), vec3(0.52, 0.46, 0.38), ch) * tint * (0.85 + 0.25 * n2.r);
		col = mix(col, vec3(0.12, 0.1, 0.09), gj * 0.8);
		rough = 0.72;
		bump = (vec2(n4.g, n4.r) - 0.5) * 0.15 * near;
	}
	float m = marks(p) * (chalk * smoothstep(0.12, 0.5, n2.g) + 0.12);
	ALBEDO = mix(col * mix(1.0, 0.7, wet), line_col * 0.86, m);
	ROUGHNESS = mix(rough, 0.8, m * 0.6);
	SPECULAR = 0.3 + 0.2 * wet;
	NORMAL = normalize((VIEW_MATRIX * vec4(normalize(vec3(bump.x, 1.0, bump.y)), 0.0)).xyz);
}
