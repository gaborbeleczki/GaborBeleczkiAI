// The playing surface: crisp markings worked out per pixel, mowing stripes that change with the viewing direction, worn goal mouths, snow and rain.
shader_type spatial;
uniform sampler2D noise : filter_linear_mipmap_anisotropic, repeat_enable;
uniform vec2 size = vec2(105.0, 68.0);
uniform float box = 1.0;
uniform float lw = 0.06;
uniform float small = 0.0;
uniform float stripes = 1.0; // 0 none, 1 bands, 2 check, 3 circles
uniform float wet = 0.0;
uniform float snow = 0.0;
uniform vec3 line_col = vec3(0.9);
varying vec3 wp;

void vertex() { wp = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz; }

float ln(float d, float w) { float a = max(fwidth(d), 0.004); return 1.0 - smoothstep(w - a, w + a, abs(d)); }
float marks(vec2 p) {
	vec2 h = size * 0.5, a = abs(p);
	float k = box, w = lw, m = 0.0, ins = step(a.x, h.x + w) * step(a.y, h.y + w);
	m = max(m, ln(a.x - h.x, w) * step(a.y, h.y + w));
	m = max(m, ln(a.y - h.y, w) * step(a.x, h.x + w));
	m = max(m, ln(p.x, w) * step(a.y, h.y));
	float r = length(p);
	m = max(m, ln(r - 9.15 * k, w));
	m = max(m, 1.0 - smoothstep(0.13, 0.16, r));
	vec2 q = vec2(h.x - a.x, a.y);
	if (small < 0.5) {
		m = max(m, ln(q.x - 16.5 * k, w) * step(q.y, 20.16 * k + w) * step(0.0, q.x));
		m = max(m, ln(q.y - 20.16 * k, w) * step(q.x, 16.5 * k + w) * step(0.0, q.x));
		m = max(m, ln(q.x - 5.5 * k, w) * step(q.y, 9.16 * k + w));
		m = max(m, ln(q.y - 9.16 * k, w) * step(q.x, 5.5 * k + w) * step(0.0, q.x));
		float s = length(q - vec2(11.0 * k, 0.0));
		m = max(m, 1.0 - smoothstep(0.11, 0.14, s));
		m = max(m, ln(s - 9.15 * k, w) * step(16.5 * k, q.x));
		m = max(m, ln(length(vec2(q.x, h.y - a.y)) - 1.0, w));
	} else {
		m = max(m, ln(length(vec2(q.x, max(q.y - 1.5, 0.0))) - min(6.0, h.x * 0.42), w) * step(0.0, q.x));
	}
	return m * ins;
}

void fragment() {
	vec2 p = wp.xz;
	vec3 V = normalize(CAMERA_POSITION_WORLD - wp);
	float dist = length(wp - CAMERA_POSITION_WORLD), near = 1.0 - smoothstep(6.0, 38.0, dist);
	vec4 n1 = texture(noise, p * 0.013), n2 = texture(noise, p * 0.11 + 0.3), n3 = texture(noise, p * 0.9), n4 = texture(noise, p * 4.3 + 0.17);
	float line = marks(p);
	float bw = size.x / 20.0;
	float sx = smoothstep(-0.08, 0.08, sin(p.x / bw * PI + 1.5708)), sz = smoothstep(-0.08, 0.08, sin(p.y / (size.y / 12.0) * PI));
	float s = stripes > 2.5 ? smoothstep(-0.1, 0.1, sin(length(p) / bw * PI)) : (stripes > 1.5 ? abs(sx - sz) : (stripes > 0.5 ? sx : 0.5));
	float dir = s * 2.0 - 1.0;
	float lean = stripes < 0.5 ? 0.0 : dir * (V.x * 0.55 + V.z * 0.5) * (1.0 - V.y * 0.35) * (stripes > 1.5 ? 0.6 : 1.0);
	float blades = n4.g * 0.55 + n3.a * 0.2 + texture(noise, p * 11.0).a * 0.45;
	float t = 0.46 + (n1.r - 0.5) * 0.34 + (n2.g - 0.5) * 0.30 + lean * 0.42 + dir * 0.09 + (blades - 0.6) * 0.55 * near;
	vec3 col = mix(vec3(0.036, 0.098, 0.018), vec3(0.106, 0.215, 0.044), clamp(t, 0.0, 1.0));
	col *= 1.0 + (n2.r - 0.5) * 0.18;
	vec2 q = vec2(size.x * 0.5 - abs(p.x), abs(p.y));
	float worn = (smoothstep(6.5 * box, 1.0, length(q * vec2(1.0, 0.62))) * 0.8 + smoothstep(2.2, 0.3, length(q - vec2(11.0 * box, 0.0))) * 0.5 + smoothstep(5.0, 0.5, length(p)) * 0.22) * smoothstep(0.42, 0.74, n2.r * 0.6 + n3.g * 0.45);
	col = mix(col, vec3(0.115, 0.098, 0.044), clamp(worn, 0.0, 0.6));
	vec2 bump = (vec2(n4.g, texture(noise, p * 4.3 + vec2(0.17, 0.21)).g) - 0.5) * 0.85 * near;
	float rough = mix(0.95, 0.5, wet * (0.5 + 0.5 * n2.r));
	col *= mix(1.0, 0.72, wet);
	if (snow > 0.01) {
		float sn = smoothstep(0.30, 0.62, n2.r * 0.55 + n1.r * 0.35 + snow * 0.35);
		col = mix(col, vec3(0.80, 0.85, 0.92), sn * snow * 0.92);
	}
	col = mix(col, line_col * 0.86, line * (0.86 + 0.14 * n4.g));
	ALBEDO = col;
	ROUGHNESS = mix(rough, 0.8, line * 0.6);
	SPECULAR = 0.28 + 0.3 * wet;
	NORMAL = normalize((VIEW_MATRIX * vec4(normalize(vec3(bump.x, 1.0, bump.y)), 0.0)).xyz);
}
