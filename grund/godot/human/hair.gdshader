// Strands: soft-edged cards lit along their length, with the two highlights real hair has.
shader_type spatial;
render_mode cull_disabled, depth_draw_opaque;

uniform sampler2D map : source_color, filter_linear_mipmap_anisotropic;
uniform vec3 tint = vec3(0.01);
varying vec3 v_t;
varying vec2 v_k;
varying float v_l;

void vertex() {
	v_t = (MODELVIEW_MATRIX * vec4(TANGENT, 0.0)).xyz;
	v_k = UV2;
}
void fragment() {
	vec4 hs = texture(map, UV);
	vec2 dx = dFdx(UV) * 1024.0, dy = dFdy(UV) * 1024.0;
	float lv = max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy))));
	hs.a *= 1.0 + lv * 0.30;
	if (v_k.x > 0.5) hs.a *= 0.62;
	v_l = hs.r;
	ALBEDO = v_k.x > 0.5 ? vec3(0.012) : tint * (0.45 + 0.80 * hs.r) * (0.35 + 0.85 * v_k.y);
	ALPHA = min(hs.a, 1.0);
	ALPHA_SCISSOR_THRESHOLD = 0.4;
	ALPHA_ANTIALIASING_EDGE = 0.25;
	ALPHA_TEXTURE_COORDINATE = UV * 1024.0;
	NORMAL = normalize(NORMAL) * (FRONT_FACING ? 1.0 : -1.0);
	ROUGHNESS = 0.72;
	SPECULAR = 0.2;
	AO = 0.55 + 0.45 * v_k.y;
}
void light() {
	float nl = dot(NORMAL, LIGHT);
	DIFFUSE_LIGHT += LIGHT_COLOR * ATTENUATION * clamp(nl * 0.75 + 0.25, 0.0, 1.0) / PI;
	if (v_k.x < 0.5) {
		vec3 h = normalize(LIGHT + VIEW), t = normalize(v_t);
		float sh = (v_l - 0.6) * 0.35;
		float a = dot(normalize(t + NORMAL * (sh - 0.06)), h), b = dot(normalize(t + NORMAL * (sh + 0.12)), h);
		SPECULAR_LIGHT += LIGHT_COLOR * ATTENUATION * smoothstep(-0.1, 0.5, nl) * (vec3(0.030) * pow(max(0.0, 1.0 - a * a), 70.0) + (ALBEDO * 0.55 + 0.004) * pow(max(0.0, 1.0 - b * b), 18.0)) * v_l * 0.7;
	}
}
