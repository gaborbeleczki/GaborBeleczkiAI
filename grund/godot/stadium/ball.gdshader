// 32 panels with stitched seams.
shader_type spatial;
uniform vec4 faces[32];
uniform vec3 a = vec3(0.96);
uniform vec3 b = vec3(0.01);
uniform vec3 c = vec3(0.01);
varying vec3 o;
void vertex() { o = VERTEX; }
void fragment() {
	vec3 p = normalize(o);
	float b1 = -9.0, b2 = -9.0;
	int id = 0;
	for (int i = 0; i < 32; i++) {
		float d = dot(p, faces[i].xyz) * faces[i].w;
		if (d > b1) { b2 = b1; b1 = d; id = i; } else if (d > b2) b2 = d;
	}
	float w = fwidth(b1 - b2), seam = smoothstep(0.022 + w, 0.0, b1 - b2);
	vec3 col = id < 12 ? b : a;
	if (id >= 12 && fract(float(id) * 0.37) < 0.36) col = mix(a, c, smoothstep(0.10, 0.075, b1 - b2) * 0.95);
	ALBEDO = mix(col, col * 0.32, seam * 0.8);
	NORMAL = normalize(NORMAL - seam * 0.15 * VIEW);
	ROUGHNESS = 0.42;
	CLEARCOAT = 0.35;
	CLEARCOAT_ROUGHNESS = 0.4;
}
