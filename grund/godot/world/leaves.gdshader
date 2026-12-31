// Tree crowns made of painted leaf clusters that sway in the wind.
shader_type spatial;
render_mode cull_disabled;
uniform sampler2D map : source_color, filter_linear_mipmap_anisotropic, repeat_disable;
varying vec3 tint;
varying vec3 up;
vec3 lin(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c)); }
void vertex() {
	vec3 ip = MODEL_MATRIX[3].xyz;
	float hh = max(0.0, VERTEX.y - 2.0);
	VERTEX.x += hh * 0.012 * sin(TIME * 1.3 + ip.x + VERTEX.z * 0.7) + 0.02 * sin(TIME * 4.1 + VERTEX.x * 3.0 + VERTEX.y * 2.0);
	VERTEX.z += hh * 0.009 * cos(TIME * 1.1 + ip.z + VERTEX.x * 0.6);
	tint = lin(COLOR.rgb) * lin(CUSTOM0.rgb);
}
void fragment() {
	vec4 c = texture(map, UV);
	ALBEDO = c.rgb * tint;
	ALPHA = c.a * (1.0 + max(0.0, textureQueryLod(map, UV).x) * 0.25); // far crowns keep their fullness
	ALPHA_SCISSOR_THRESHOLD = 0.42;
	ALPHA_ANTIALIASING_EDGE = 0.3;
	NORMAL = normalize(FRONT_FACING ? NORMAL : -NORMAL); // the crown is shaded as one round volume
	ROUGHNESS = 0.8;
	SPECULAR = 0.2;
	BACKLIGHT = c.rgb * tint * vec3(0.6, 0.65, 0.25);
}
