// Real blades of grass in a patch that follows the camera; every blade finds its place from its number.
shader_type spatial;
render_mode cull_disabled, shadows_disabled;
uniform sampler2D noise : filter_linear_mipmap, repeat_enable;
uniform vec3 centre;
uniform float patch_size = 26.0;
uniform vec4 lim = vec4(52.5, 34.0, 6.0, 1.0); // half length, half width, margin, stripes
uniform float snow = 0.0;
uniform float wind = 1.0;
varying vec3 col;

vec4 rnd(int id) {
	uint n = uint(id) * 1664525u + 1013904223u;
	uvec4 v = uvec4(n, n ^ 0x9e3779b9u, n * 7u + 3u, n ^ (n >> 13u));
	v = v * 1664525u + 1013904223u; v.x += v.y * v.w; v.y += v.z * v.x; v.z += v.x * v.y; v.w += v.y * v.z; v ^= v >> 16u; v.x += v.y * v.w; v.y += v.z * v.x; v.z += v.x * v.y; v.w += v.y * v.z;
	return vec4(v & uvec4(0xffffffu)) / 16777215.0;
}
void vertex() {
	vec4 r = rnd(INSTANCE_ID);
	vec2 o = mod(r.xy * patch_size - centre.xz, patch_size) - patch_size * 0.5, wp = centre.xz + o;
	float fd = 1.0 - smoothstep(patch_size * 0.32, patch_size * 0.5, length(o));
	vec2 l = lim.xy + lim.z - 0.1;
	float inb = step(abs(wp.x), l.x) * step(abs(wp.y), l.y);
	float n = textureLod(noise, wp * 0.11 + 0.3, 0.0).g;
	float s = lim.w < 0.5 ? 0.5 : step(0.0, sin(wp.x / (lim.x / 10.0) * PI + 1.5708));
	inb *= step(0.06, fd);
	float h = (0.024 + 0.022 * r.w) * (0.7 + 0.6 * n) * fd * inb, y = VERTEX.y, a = r.z * TAU;
	float c = cos(a), sn = sin(a), bend = y * y, wv = sin(TIME * 2.3 + wp.x * 0.8 + wp.y * 1.3) * 0.004 * wind;
	vec3 v = vec3(VERTEX.x * c * (1.0 + (1.0 - fd) * 2.0), y * h, VERTEX.x * sn);
	v.xz *= inb;
	v.x += bend * ((s * 2.0 - 1.0) * 0.014 + wv + sn * 0.008) + wp.x;
	v.z += bend * c * 0.008 + wp.y;
	v.y += 0.001;
	VERTEX = v;
	NORMAL = vec3(0.0, 1.0, 0.0);
	col = mix(vec3(0.030, 0.092, 0.014), vec3(0.10, 0.235, 0.038), clamp(0.25 + y * 0.55 + (n - 0.5) * 0.4 + r.w * 0.25 + (s - 0.5) * 0.12, 0.0, 1.0));
}
void fragment() {
	// blades thinner than a pixel would otherwise overshoot to black or white
	ALBEDO = mix(clamp(col, vec3(0.030, 0.092, 0.014), vec3(0.10, 0.235, 0.038)), vec3(0.8, 0.85, 0.9), snow * 0.7);
	ROUGHNESS = 0.75;
	SPECULAR = 0.25;
	NORMAL = normalize((VIEW_MATRIX * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
}
