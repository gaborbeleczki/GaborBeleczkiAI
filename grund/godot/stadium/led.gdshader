// Advertising boards: a text strip that scrolls on every few seconds, built from single lamps close up.
shader_type spatial;
render_mode unshaded, cull_disabled;
uniform sampler2D strip : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform float gain = 1.2;
uniform float flash = 0.0;
void fragment() {
	float p = floor(TIME / 7.0), f = fract(TIME / 7.0), sl = smoothstep(0.0, 0.07, f);
	vec2 q = vec2(UV.x / 36.0, UV.y - (1.0 - sl));
	float sh = p + floor(q.y);
	q.x += sh * 0.3333;
	vec3 c = textureGrad(strip, vec2(q.x, fract(q.y)), vec2(dFdx(UV.x) / 36.0, dFdx(UV.y)), vec2(dFdy(UV.x) / 36.0, dFdy(UV.y))).rgb;
	if (flash > 0.01) c = mix(c, vec3(step(0.5, fract(UV.x * 0.25 - TIME * 2.0))), flash * 0.75);
	vec2 g = abs(fract(UV * 26.0) - 0.5);
	c *= mix(1.0, smoothstep(0.5, 0.3, max(g.x, g.y)) * 1.35, smoothstep(0.6, 0.2, fwidth(UV.x) * 26.0));
	ALBEDO = c * gain;
}
