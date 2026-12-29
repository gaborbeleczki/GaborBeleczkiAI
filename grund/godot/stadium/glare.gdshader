// The soft star around every floodlight lamp.
shader_type spatial;
render_mode unshaded, blend_add, depth_draw_never, shadows_disabled, fog_disabled, cull_disabled;
uniform float gain = 2.0;
void vertex() { MODELVIEW_MATRIX = VIEW_MATRIX * mat4(INV_VIEW_MATRIX[0], INV_VIEW_MATRIX[1], INV_VIEW_MATRIX[2], MODEL_MATRIX[3]); }
void fragment() {
	float r = length(UV - 0.5) * 2.0;
	ALBEDO = mix(vec3(0.75, 0.85, 1.0), vec3(1.0), smoothstep(0.35, 0.0, r)) * gain;
	ALPHA = (smoothstep(0.24, 0.0, r) + 0.16 * pow(max(0.0, 1.0 - r), 2.5));
}
