// Rain streaks or snow flakes in a box that travels with the camera.
shader_type spatial;
render_mode unshaded, blend_mix, depth_draw_never, shadows_disabled, cull_disabled;
uniform float snow = 0.0;
uniform vec3 col = vec3(0.7, 0.76, 0.85);
varying float va;
float h(int i, float k) { return fract(sin(float(i) * 12.9898 + k * 78.233) * 43758.5453); }
void vertex() {
	vec3 S = vec3(46.0, 26.0, 46.0), r = vec3(h(INSTANCE_ID, 1.0), h(INSTANCE_ID, 2.0), h(INSTANCE_ID, 3.0));
	float w = h(INSTANCE_ID, 4.0), t = TIME;
	vec3 p = r * S;
	p.y -= t * (snow > 0.5 ? 1.5 + w : 19.0 + w * 6.0);
	p.x += snow > 0.5 ? sin(t * 0.8 + w * 20.0) * 0.9 + t * 0.5 : t * 2.4;
	p.z += snow > 0.5 ? cos(t * 0.7 + r.x * 20.0) * 0.7 : 0.0;
	vec3 q = CAMERA_POSITION_WORLD - S * 0.5 + mod(p - CAMERA_POSITION_WORLD + S * 0.5, S);
	q.y = max(q.y, -1.0);
	vec4 mv = VIEW_MATRIX * vec4(q, 1.0);
	float d = -mv.z;
	mv.xy += snow > 0.5 ? VERTEX.xy * (0.03 + 0.03 * w) * max(1.0, d * 0.06) : vec2(VERTEX.x * 0.012 * max(1.0, d * 0.09) + VERTEX.y * 0.05, VERTEX.y * 0.62);
	va = smoothstep(0.6, 3.0, d) * smoothstep(26.0, 12.0, d);
	POSITION = PROJECTION_MATRIX * mv;
}
void fragment() {
	ALBEDO = col;
	ALPHA = va * (snow > 0.5 ? smoothstep(0.5, 0.15, length(UV - 0.5)) * 0.85 : smoothstep(0.5, 0.1, abs(UV.x - 0.5)) * 0.28);
}
