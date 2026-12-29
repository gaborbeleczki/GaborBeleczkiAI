// Big flags waved in the home end.
shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled;
uniform vec3 c1;
uniform vec3 c2;
uniform vec3 light = vec3(0.8);
uniform float ex = 0.0;
varying float shade;
varying float kind;
void vertex() {
	float ph = INSTANCE_CUSTOM.x * 6.28, x = VERTEX.x, a = sin(TIME * (1.6 + ex * 1.6) + ph) * 0.9, w = sin(x * 2.6 - TIME * 8.0 + ph) * 0.16 * x, c = cos(a), s = sin(a);
	kind = INSTANCE_CUSTOM.y;
	shade = 0.8 + w * 0.9;
	float y = VERTEX.y + w * 0.4 + 0.8;
	VERTEX = vec3(w, (x * s + y * c) * 0.8, x * c - y * s);
}
void fragment() {
	vec3 c = kind < 0.5 ? mix(c2, c1, step(0.5, UV.y)) : (kind < 1.5 ? mix(c2, c1, step(abs(UV.x - 0.5) * 0.6 + abs(UV.y - 0.5), 0.32)) : mix(vec3(0.9), vec3(0.12), step(0.5, UV.x)));
	ALBEDO = c * light * shade;
}
