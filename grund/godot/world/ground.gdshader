// Asphalt, paving, cobbles, sand, grass, dirt, the waves of Copacabana ... chosen by the fourth byte of CUSTOM0.
shader_type spatial;
render_mode cull_back;
uniform sampler2D noise : filter_linear_mipmap_anisotropic, repeat_enable;
uniform float wet = 0.0;
uniform float snow = 0.0;
varying flat float kind;
varying vec3 base;
varying vec3 wp;
vec3 lin(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c)); }
void vertex() {
	base = lin(CUSTOM0.rgb);
	kind = floor(CUSTOM0.a * 255.0 / 8.0 + 0.5);
	wp = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}
void fragment() {
	vec2 p = wp.xz, bump = vec2(0.0);
	int k = int(kind + 0.5);
	float near = 1.0 - smoothstep(8.0, 45.0, length(wp - CAMERA_POSITION_WORLD)), rough = 0.9;
	vec4 n1 = texture(noise, p * 0.013), n2 = texture(noise, p * 0.11 + 0.3), n3 = texture(noise, p * 0.62), n4 = texture(noise, p * 1.9 + 0.17);
	vec3 col = base;
	if (k == 0) { // asphalt with cracks and mended patches
		float cr = smoothstep(0.945, 0.99, texture(noise, p * 0.045 + 0.03 * n2.rg).b);
		float patchy = step(0.66, texture(noise, floor(p / 3.7) / 256.0 * 7.0).a) * 0.12;
		float grit = texture(noise, p * 9.0).a;
		col *= 0.7 + 0.5 * n2.r + (0.35 * (n4.a - 0.5) + 0.3 * (grit - 0.5)) * near - patchy;
		col = mix(col, vec3(0.02), cr * 0.75);
		rough = 0.88 - 0.22 * n1.r;
		bump = (vec2(n4.g, n4.r) - 0.5) * 0.32 * near;
	} else if (k == 1) { // slabs
		vec2 c = p / 0.6;
		c.x += mod(floor(c.y), 2.0) * 0.5;
		vec2 f = abs(fract(c) - 0.5);
		float g = smoothstep(0.465, 0.49, max(f.x, f.y)), id = texture(noise, (floor(c) + 0.5) / 256.0).a;
		col *= (0.72 + 0.34 * id) * (0.78 + 0.4 * n2.r) * (1.0 + 0.16 * (texture(noise, p * 7.0).a - 0.5) * near);
		col = mix(col, col * 0.35, g * near);
		rough = 0.82;
		bump = (vec2(n4.g, n4.r) - 0.5) * 0.14 * near + vec2(id - 0.5, fract(id * 7.0) - 0.5) * 0.03 * near;
	} else if (k == 2 || k == 10) { // cobbles, bricks
		vec2 c = k == 2 ? p / 0.13 : p / vec2(0.22, 0.11);
		c.x += mod(floor(c.y), 2.0) * 0.5 + (k == 2 ? 0.25 * sin(floor(c.y) * 1.7) : 0.0);
		vec2 f = fract(c) - 0.5;
		float d = length(max(abs(f) - 0.26, 0.0)) * 3.2, id = texture(noise, (floor(c) + 0.5) / 256.0).a;
		col *= (0.55 + 0.7 * id) * (0.75 + 0.45 * n2.r);
		col = mix(col, vec3(0.05, 0.045, 0.04), smoothstep(0.45, 0.85, d) * mix(0.45, 0.9, near));
		bump = f * smoothstep(0.1, 0.6, length(f)) * (k == 2 ? 1.1 : 0.5) * near;
		rough = 0.68 + 0.2 * id;
	} else if (k == 3) { // sand
		col *= 0.82 + 0.3 * n2.r + 0.16 * (n4.a - 0.5) * near;
		bump = (vec2(texture(noise, p * 0.7).g, texture(noise, p * 0.7 + 0.2).g) - 0.5) * 0.95;
		rough = 0.97;
	} else if (k == 4) { // grass
		float t = 0.45 + (n1.r - 0.5) * 0.7 + (n2.g - 0.5) * 0.5 + ((n4.g - 0.5) * 1.1 + (n4.a - 0.5) * 0.5 + (texture(noise, p * 7.0).a - 0.5) * 0.4) * mix(0.35, 1.0, near);
		col *= mix(0.55, 1.55, t);
		col = mix(col, col * vec3(1.5, 1.25, 0.7), smoothstep(0.55, 0.8, n1.r) * 0.5);
		col = mix(col, vec3(0.12, 0.1, 0.05), smoothstep(0.62, 0.8, n2.r * 0.6 + n3.g * 0.45) * 0.5);
		bump = (vec2(n4.g, texture(noise, p * 1.9 + vec2(0.175, 0.21)).g) - 0.5) * 0.9 * near;
		rough = 0.96;
	} else if (k == 5) { // dirt
		col *= 0.78 + 0.4 * n2.r + (0.2 * (n4.a - 0.5) + 0.2 * (texture(noise, p * 8.0).a - 0.5)) * near;
		col = mix(col, vec3(0.07, 0.12, 0.03), smoothstep(0.64, 0.74, n1.r * 0.6 + n2.g * 0.5) * 0.55);
		bump = (vec2(n3.g, texture(noise, p * 0.9 + 0.2).g) - 0.5) * 0.6 * near;
		rough = 0.96;
	} else if (k == 6) { // the promenade of Copacabana
		float w = sin(p.y * 1.15 + 1.25 * sin(p.x * 0.92)), id = texture(noise, (floor(p / 0.055) + 0.5) / 256.0).a;
		col = mix(vec3(0.045), vec3(0.72, 0.70, 0.66), smoothstep(-0.06, 0.06, w)) * (0.75 + 0.4 * mix(0.5, id, near)) * (0.85 + 0.25 * n2.r);
		rough = 0.55;
	} else if (k == 7) { // painted surface
		col *= 0.84 + 0.26 * n2.g + 0.12 * (n4.a - 0.5) * near;
		rough = 0.66 + 0.2 * n2.r;
		bump = (vec2(n4.g, n4.r) - 0.5) * 0.1 * near;
	} else if (k == 8) { // the hexagons of Barcelona
		vec2 r = vec2(1.0, 1.732), h = r * 0.5, u = p / 0.34, a = mod(u, r) - h, b = mod(u - h, r) - h, g = dot(a, a) < dot(b, b) ? a : b, id = u - g, ag = abs(g);
		float d = max(dot(ag, normalize(r)), ag.x), v = texture(noise, (floor(id * 3.0) + 0.5) / 256.0).a;
		col *= (0.78 + 0.25 * v) * (0.8 + 0.35 * n2.r);
		col = mix(col, col * 0.45, smoothstep(0.455, 0.485, d) * near);
		rough = 0.75;
		bump = -g * 0.12 * near * step(0.3, length(g));
	}
	float puddle = wet * smoothstep(0.25, 0.6, n1.r + n2.r * 0.5);
	rough = mix(rough, 0.08 + 0.22 * n2.r, puddle);
	col *= mix(1.0, 0.62, wet);
	if (snow > 0.01) {
		float sn = smoothstep(0.2, 0.55, n2.r * 0.5 + n1.r * 0.35 + snow * 0.35) * (k == 0 ? 0.55 : 0.95);
		col = mix(col, vec3(0.78, 0.83, 0.9), sn);
		rough = mix(rough, 0.85, sn);
	}
	ALBEDO = col;
	ROUGHNESS = rough;
	SPECULAR = 0.3 + 0.25 * puddle;
	NORMAL = normalize((VIEW_MATRIX * vec4(bump.x * (1.0 - wet * 0.7), 1.0, bump.y * (1.0 - wet * 0.7), 0.0)).xyz);
}
