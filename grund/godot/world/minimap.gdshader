// The district from above in a round window, turned the way the camera looks.
shader_type canvas_item;
uniform sampler2D map : filter_linear, repeat_disable;
uniform vec2 at;
uniform vec2 k;
uniform float a;
void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	float l = length(p);
	float c = cos(a), s = sin(a), w = fwidth(l);
	vec2 u = at + vec2(p.x * c + p.y * s, -p.x * s + p.y * c) * k;
	vec3 col = vec3(0.137, 0.157, 0.173);
	if (u.x > 0.0 && u.y > 0.0 && u.x < 1.0 && u.y < 1.0) col = textureLod(map, u, 0.0).rgb;
	col = mix(col, vec3(0.945, 0.941, 0.918), smoothstep(0.955 - w, 0.955 + w, l));
	COLOR = vec4(col, (1.0 - smoothstep(1.0 - w, 1.0, l)) * 0.94);
}
