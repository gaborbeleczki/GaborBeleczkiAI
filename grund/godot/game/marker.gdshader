// Ring under the player you control (with the power of the shot around it), or a dashed ring under the receiver of a pass.
shader_type spatial;
render_mode unshaded, depth_draw_never, cull_disabled, shadows_disabled, fog_disabled;
uniform vec3 c = vec3(1.0, 0.77, 0.0);
uniform float power = 0.0;
uniform float dashed = 0.0;
varying vec2 v;
void vertex() { v = VERTEX.xz; }
void fragment() {
	float r = length(v), w = fwidth(r) + 0.01;
	float a = smoothstep(0.44 - w, 0.44, r) * smoothstep(0.53 + w, 0.53, r), an = atan(v.x, v.y) / 6.2832 + 0.5;
	if (dashed > 0.5) a *= step(0.5, fract(an * 8.0 + TIME * 0.4));
	float ch = smoothstep(0.56 - w, 0.56, r) * smoothstep(0.7 + w, 0.7, r) * step(an, power);
	a = max(max(a * 0.95, ch), smoothstep(0.5, 0.0, r) * 0.16);
	ALBEDO = mix(c, vec3(1.0, 0.16, 0.03), ch * smoothstep(0.6, 1.0, power)) * 1.2;
	ALPHA = a;
}
