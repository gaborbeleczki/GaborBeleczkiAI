// glow around the globe and the dashed flight path
shader_type spatial;
render_mode unshaded, cull_front, depth_draw_never, shadows_disabled;
varying vec3 n;
varying vec3 p;
void vertex() {
	n = normalize((MODELVIEW_MATRIX * vec4(NORMAL, 0.0)).xyz);
	p = normalize((MODELVIEW_MATRIX * vec4(VERTEX, 1.0)).xyz);
}
void fragment() {
	float a = pow(max(0.0, dot(normalize(n), normalize(p))), 2.6);
	ALBEDO = vec3(1.0, 0.55, 0.08);
	ALPHA = a * 0.5;
}
