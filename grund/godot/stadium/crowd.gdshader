// Spectators: photographed once from the real people models, then drawn as rows of cut-outs that wave, clap and jump.
shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled;
uniform sampler2D atlas : source_color, filter_linear_mipmap, repeat_disable;
uniform float ex = 0.2; // how excited the home fans are
uniform float ex2 = 0.1; // and the visitors
uniform float fill = 0.8;
uniform float seed = 0.0;
uniform float flash = 0.0;
uniform float top_shade = 0.3;
uniform vec3 light = vec3(0.8);
uniform float room = 3.0; // metres in front of the camera without people, so nobody blocks the view
varying vec4 cr; // row, end of the ground, height 0..1, side
float h1(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void vertex() { cr = CUSTOM0; }
void fragment() {
	float x = UV.x / 0.56, id = floor(x), row = cr.x;
	vec2 k = vec2(id + seed, row * 7.0 + cr.y * 113.0);
	float a = h1(k), b = h1(k + 17.3), c = h1(k + 5.1);
	if (mod(UV.x, 15.4) < 1.15 || a > fill) discard;
	if (-VERTEX.z < room + 2.0) { // whole people, judged by where they stand
		vec3 px = dFdx(VERTEX), py = dFdy(VERTEX);
		vec2 ux = dFdx(UV), uy = dFdy(UV);
		vec3 along = (px * uy.y - py * ux.y) / (ux.x * uy.y - uy.x * ux.y);
		if (length(VERTEX + along * ((id + 0.5) * 0.56 - UV.x)) < room) discard;
	}
	float away = cr.y > 2.5 ? 1.0 : 0.0, e = mix(ex, ex2, away), want = e * 1.25 - c * 0.55, ph = b * 6.28;
	float who = away > 0.5 ? (b < 0.75 ? 8.0 + floor(c * 2.0) : 10.0 + floor(c * 6.0)) : (cr.y > 1.5 ? (b < 0.92 ? floor(c * 8.0) : 10.0 + floor(c * 6.0)) : (b < 0.36 ? floor(c * 8.0) : 10.0 + floor(c * 6.0)));
	float r = want > 0.52 ? 4.0 + step(0.5, fract(TIME * mix(1.6, 2.7, e) + ph)) : (want > 0.18 ? 2.0 + step(0.5, fract(TIME * (2.4 + c) + ph)) : step(0.5, fract(TIME * 0.09 + b * 3.0)));
	float jump = want > 0.5 ? abs(sin(TIME * (6.5 + c * 2.0) + ph)) * 0.2 * clamp(want * 1.4 - 0.4, 0.0, 1.0) : 0.0;
	vec2 q = vec2(fract(x) + (b - 0.5) * 0.22 + sin(TIME * 0.8 + ph) * 0.03, UV.y * 1.03 - jump);
	if (q.x < 0.02 || q.x > 0.98 || q.y < 0.0 || q.y > 0.995) discard;
	if (a * 7.0 < 3.5) q.x = 1.0 - q.x;
	q.x = 0.5 + (q.x - 0.5) * 0.62;
	vec2 g = vec2(0.56, 1.0) * vec2(16.0, 6.0);
	vec4 t = textureGrad(atlas, vec2((who + q.x) / 16.0, (r + 1.0 - q.y) / 6.0), dFdx(UV) / g * 0.62, dFdy(UV) / g * 0.62);
	if (t.a < 0.42) discard;
	vec3 col = t.rgb / max(t.a, 0.5) * (0.72 + 0.5 * b);
	if (who > 9.5) col *= mix(vec3(1.0), vec3(h1(k + 3.0), h1(k + 4.0), h1(k + 6.0)) * 1.4, 0.45);
	col *= mix(0.32, 1.0, smoothstep(-0.1, 0.75, q.y)) * mix(1.0, 1.0 - top_shade, cr.z);
	float fl = step(0.99965, h1(k + floor(TIME * 9.0 + a * 9.0))) * flash * smoothstep(0.5, 0.7, q.y) * step(length(q - vec2(0.5, 0.72)), 0.12);
	ALBEDO = col * light + vec3(6.0, 6.4, 7.0) * fl;
}
