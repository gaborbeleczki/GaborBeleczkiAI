// Shirt, shorts, socks, boots and gloves on one kit sheet, plus each player's own name and numbers; also plain clothes.
// UV2: which piece (0 shirt, 1 shorts, 2 socks, 3 boots, 4 gloves, 5 civil) and how loosely it hangs.
shader_type spatial;
render_mode cull_disabled;

uniform sampler2D map : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D folds : filter_linear_mipmap_anisotropic, hint_default_white;
uniform sampler2D print : source_color, filter_linear_mipmap_anisotropic, repeat_disable;
uniform bool has_print = false;
uniform bool civil = false;
uniform vec3 top = vec3(1.0);
uniform float split = 9.0;
uniform float leg = 1.0; // brightness of the trousers
uniform float rough = 0.78;
uniform vec3 boot = vec3(0.9);
uniform vec3 boot2 = vec3(0.01);
uniform vec4 band = vec4(0.0);
uniform float flutter = 0.0;
uniform float wet = 0.0;

void vertex() {
	if (UV2.x < 1.5) {
		float w = sin(UV.y * 48.0 + TIME * 19.0 + UV.x * 14.0) * 0.55 + sin(UV.x * 41.0 - TIME * 23.0 + UV.y * 26.0) * 0.45;
		VERTEX += NORMAL * w * flutter * UV2.y * 0.010;
	}
}
vec3 bump(vec3 n, vec3 p, vec2 uv, vec2 slope) {
	vec3 q0 = dFdx(p), q1 = dFdy(p);
	uv.y = 1.0 - uv.y;
	vec2 s0 = dFdx(uv), s1 = dFdy(uv);
	float hand = sign(dot(cross(q0, q1), n));
	vec3 a = cross(q1, n), b = cross(n, q0);
	vec3 t = (a * s0.x + b * s1.x) * hand, u = (a * s0.y + b * s1.y) * hand;
	float d = max(dot(t, t), dot(u, u));
	float k = d > 0.0 ? inversesqrt(d) : 0.0;
	return normalize(t * k * slope.x + u * k * slope.y + n * sqrt(max(0.05, 1.0 - dot(slope, slope))));
}
vec4 stamp(vec2 au, vec4 on, vec4 from, vec2 dx, vec2 dy) {
	vec2 p = (au - on.xy) / on.zw;
	if (p.x < 0.0 || p.y < 0.0 || p.x > 1.0 || p.y > 1.0) return vec4(0.0);
	vec4 r = from / 512.0;
	vec2 k = r.zw / on.zw * 1024.0;
	return textureGrad(print, r.xy + p * r.zw, dx * k, dy * k);
}
void fragment() {
	vec3 col = texture(map, UV).rgb;
	float tag = UV2.x;
	vec2 au = UV * 1024.0, dx = dFdx(UV), dy = dFdy(UV);
	if (civil) {
		col *= (1.0 - UV.y > 0.58 || UV.x > split) ? top : vec3(leg);
	} else if (tag > 2.5 && tag < 3.5) {
		vec3 k = col;
		col = boot * k.r + boot2 * k.g * (1.0 - k.r) + vec3(0.02) * k.b;
	} else if (tag < 1.5) {
		if (has_print) {
			vec4 d = stamp(au, vec4(505, 88, 198, 304), vec4(0, 0, 334, 512), dx, dy) + stamp(au, vec4(161, 224, 80, 90), vec4(340, 0, 160, 180), dx, dy) + stamp(au, vec4(432, 676, 50, 56), vec4(340, 190, 160, 180), dx, dy);
			col = mix(col, d.rgb, d.a);
		}
		if (tag < 0.5 && au.x > 850.0 && au.x < 888.0 && au.y < 297.0) col = mix(col, band.rgb, band.a);
	}
	vec3 dt = tag < 4.5 ? texture(folds, UV).rgb : vec3(0.5, 0.5, 1.0);
	vec3 n = normalize(NORMAL);
	vec3 m = bump(n, VERTEX, UV, (dt.rg * 2.0 - 1.0) * 1.25);
	if (tag < 2.5) { // the weave, only close up
		vec2 k = au * 2.2;
		float a = 0.13 * smoothstep(2.6, 0.5, length(fwidth(k)));
		m = normalize(m + a * vec3(sin(k.x) * cos(k.y), cos(k.x) * sin(k.y), 0.0));
	}
	NORMAL = m;
	ALBEDO = col * (FRONT_FACING ? 1.0 : 0.45) * (1.0 - 0.25 * wet);
	ROUGHNESS = clamp((tag > 2.5 && tag < 3.5 ? 0.36 : rough) - wet * 0.25, 0.1, 1.0);
	SPECULAR = 0.35;
	AO = FRONT_FACING ? dt.b : 0.35;
	AO_LIGHT_AFFECT = 0.55;
	if (tag < 2.5) { RIM = 0.22; RIM_TINT = 0.7; }
	BACKLIGHT = tag < 1.5 ? col * 0.10 : vec3(0.0);
}
