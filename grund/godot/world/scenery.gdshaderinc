// One material for all untextured scenery: the fourth byte of CUSTOM0 says whether a corner is stone, brick, glass, tiles ...
render_mode cull_back, diffuse_burley;
uniform sampler2D noise : filter_linear_mipmap_anisotropic, repeat_enable;
global uniform float city_night;
#ifdef CUT
global uniform vec4 city_cut; // half length, half width, height, on
#endif
varying flat float kind;
varying vec3 base;
varying vec3 wp;
varying vec3 wn;
vec3 lin(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c)); }
void vertex() {
	vec3 c = CUSTOM0.rgb;
	base = lin(min(c.r, min(c.g, c.b)) > 0.985 ? COLOR.rgb : c);
	kind = floor(CUSTOM0.a * 255.0 / 8.0 + 0.5);
	wp = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	wn = normalize(mat3(MODEL_MATRIX) * NORMAL);
}
void fragment() {
#ifdef CUT
	if (city_cut.w > 0.5 && wp.y > city_cut.z && abs(wp.z - city_cut.y - 0.1) < 0.3 && abs(wp.x) < city_cut.x + 0.4) discard;
#endif
	vec3 an = abs(wn);
	vec2 q = an.y > 0.7 ? wp.xz : (an.x > an.z ? wp.zy : wp.xy);
	float n1 = texture(noise, q * 0.031).r, n2 = texture(noise, q * 0.23 + 0.3).g, n3 = texture(noise, q * 1.7).g;
	float near = 1.0 - smoothstep(20.0, 70.0, length(wp - CAMERA_POSITION_WORLD));
	float rough = 0.9, metal = 0.0;
	vec3 bump = vec3(0.0), glow = vec3(0.0), col = base * (0.74 + 0.36 * n1 + 0.24 * n2);
	int k = int(kind + 0.5);
	if (k == 0) {
		bump = vec3(n2 - 0.5, 0.0, n3 - 0.5) * 0.18 * near;
	} else if (k == 1) { // brick
		vec2 b = q / vec2(0.24, 0.078);
		b.x += mod(floor(b.y), 2.0) * 0.5;
		vec2 f = fract(b);
		float bf = 1.0 - smoothstep(0.22, 0.8, max(fwidth(b.x) * 0.6, fwidth(b.y)));
		float mo = mix(0.17, max(step(f.x, 0.05), step(f.y, 0.13)), bf);
		float id = mix(0.5, texture(noise, (floor(b) + 0.5) / 256.0).a, bf);
		col = mix(base * (0.62 + 0.7 * id), vec3(0.42, 0.38, 0.33), mo * mix(0.35, 1.0, near)) * (0.7 + 0.5 * n1);
		bump = vec3(0.0, mo * 0.25 * near, 0.0);
	} else if (k == 2) { // paint
		col = base * (0.9 + 0.14 * n1);
		rough = 0.38 + 0.2 * n2;
	} else if (k == 3 || k == 13) { // glass, tinted glass
		col = base;
		rough = 0.06;
		if (k == 3) {
			vec2 w = vec2(an.x > an.z ? wp.z : wp.x, wp.y) / vec2(2.3, 3.3), ci = floor(w), f = fract(w), h = texture(noise, (ci * vec2(1.0, 3.0) + 0.5) / 256.0).ab;
			float aw = 1.0 - smoothstep(0.3, 1.1, max(fwidth(w.x), fwidth(w.y)));
			float ms = step(0.1, f.x) * step(f.x, 0.9) * step(0.18, f.y) * step(f.y, 0.8), on = step(0.52, h.x);
			glow = mix(vec3(1.0, 0.68, 0.36), vec3(0.75, 0.85, 1.0), step(0.62, h.y)) * mix(0.12, on * ms * (0.12 + 0.5 * h.y), aw) * city_night * step(an.y, 0.5);
		}
	} else if (k == 4) { // lamp
		col = base;
		glow = base * (0.05 + 6.0 * city_night);
		rough = 0.4;
	} else if (k == 5) { // roof tiles
		vec2 t = UV / vec2(0.22, 0.30), f = fract(t);
		float id = texture(noise, (floor(t) + 0.5) / 256.0).a, cv = abs(f.x - 0.5) * 2.0;
		col = base * (0.62 + 0.62 * id) * (0.72 + 0.45 * n1) * mix(1.0, 0.55, smoothstep(0.7, 1.0, f.y) * near) * mix(1.0, 0.62, smoothstep(0.6, 1.0, cv) * near);
		bump = vec3((f.x - 0.5) * 0.7, 0.0, 0.0) * near;
		rough = 0.85;
	} else if (k == 6) { // wood
		float pl = UV.x / 0.14, id = texture(noise, vec2(floor(pl) + 0.5, 3.0) / 256.0).a, gr = texture(noise, vec2(UV.x * 3.1, UV.y * 0.21) + id).g;
		col = base * (0.6 + 0.3 * id + 0.5 * gr) * mix(1.0, 0.45, step(0.94, fract(pl)) * near);
		bump = vec3(gr - 0.5, 0.0, gr - 0.5) * 0.22 * near;
		rough = 0.72;
	} else if (k == 7) { // metal
		col = base * (0.85 + 0.2 * n2);
		rough = 0.34 + 0.25 * n1;
		metal = 0.8;
	} else if (k == 8) { // neon
		col = base * 0.3;
		glow = base * (1.2 + 3.2 * city_night);
		rough = 0.4;
	} else if (k == 9) { // striped cloth
		col = mix(vec3(0.86, 0.84, 0.78), base, step(0.5, fract(UV.x / 0.36))) * (0.85 + 0.2 * n2);
		rough = 0.95;
	} else if (k == 10) { // rock with grass on the ledges
		float r = texture(noise, wp.xz * 0.004 + wp.y * 0.003).b, g = texture(noise, wp.xz * 0.0011).r;
		float gn = smoothstep(0.55, 0.85, wn.y + (n1 - 0.5) * 0.4);
		col = mix(base * (0.55 + 0.7 * r), vec3(0.045, 0.085, 0.028) * (0.6 + 0.9 * g), gn);
		bump = vec3(r - 0.5, 0.0, g - 0.5) * 0.8;
		rough = 0.97;
	} else if (k == 11) { // plaster
		float cr = smoothstep(0.62, 0.7, n1 * 0.6 + n2 * 0.45);
		col = mix(base * (0.8 + 0.3 * n1 + 0.1 * n2), base * vec3(0.62, 0.55, 0.48), cr * 0.35);
		bump = vec3(n2 - 0.5, 0.0, n3 - 0.5) * 0.12 * near;
	} else { // hedge
		col = base * (0.35 + 0.54 * n3 + 0.5 * n2);
		bump = vec3(n3 - 0.5, n2 - 0.5, texture(noise, q * 1.3 + 0.4).g - 0.5) * 2.2;
		rough = 0.95;
	}
	ALBEDO = col;
	ROUGHNESS = rough;
	METALLIC = metal;
	SPECULAR = k == 3 || k == 13 ? 0.6 : 0.35;
	EMISSION = glow;
	NORMAL = normalize(NORMAL + (VIEW_MATRIX * vec4(bump, 0.0)).xyz);
}
