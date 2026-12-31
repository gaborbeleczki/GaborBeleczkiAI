// Murals, shop signs and screens.
shader_type spatial;
render_mode cull_back;
uniform sampler2D map : source_color, filter_linear_mipmap_anisotropic, repeat_disable;
uniform vec3 color : source_color = vec3(1.0);
uniform float rough = 0.9;
uniform float light = 0.0;
uniform float lift = 0.0; // signs lie on a wall: pull them a little towards the viewer
void vertex() {
	vec4 v = MODELVIEW_MATRIX * vec4(VERTEX, 1.0);
	v.xyz *= 1.0 - lift * 0.0015;
	POSITION = PROJECTION_MATRIX * v;
}
void fragment() {
	vec3 t = texture(map, UV).rgb;
	ALBEDO = t * color;
	EMISSION = t * light;
	ROUGHNESS = rough;
	SPECULAR = 0.3;
}
