// The stadium behind the captains in the menu, far out of focus: stands, lamps, evening sky.
shader_type spatial;
render_mode unshaded, fog_disabled, shadows_disabled, cull_disabled;

float h(vec2 p) {
	p = fract(p * vec2(123.34, 456.21));
	p += dot(p, p + 45.32);
	return fract(p.x * p.y);
}

// round blurred spots of light, one per cell
vec3 spots(vec2 p, float soft, float share) {
	vec3 sum = vec3(0.0);
	vec2 c = floor(p);
	for (int y = -1; y <= 1; y++) {
		for (int x = -1; x <= 1; x++) {
			vec2 q = c + vec2(float(x), float(y));
			float r = h(q);
			if (r < share) {
				vec2 o = q + 0.5 + (vec2(h(q + 7.1), h(q + 3.7)) - 0.5) * 0.7;
				float d = length(p - o);
				float s = 0.34 + 0.3 * h(q + 1.9);
				vec3 k = mix(vec3(0.55, 0.75, 1.0), vec3(1.0, 0.8, 0.5), h(q + 5.3));
				sum += k * smoothstep(s, s - soft, d) * (0.4 + 0.6 * h(q + 9.2)) * (0.85 + 0.15 * sin(TIME * (0.6 + r) + r * 40.0));
			}
		}
	}
	return sum;
}

void fragment() {
	vec2 p = (UV - vec2(0.5, 1.0)) * vec2(46.0, -14.0); // metres, zero at the grass
	float a = abs(p.x);
	vec3 c = mix(vec3(0.020, 0.034, 0.046), vec3(0.004, 0.008, 0.014), smoothstep(3.0, 12.0, p.y));
	float top = 4.6 + 0.012 * p.x * p.x;
	float stand = smoothstep(top + 0.3, top - 0.3, p.y);
	c = mix(c, vec3(0.011, 0.018, 0.024), stand);
	c += spots(p * vec2(1.7, 2.0), 0.22, 0.75) * 0.020 * stand * smoothstep(0.7, 1.4, p.y);
	c += vec3(0.10, 0.13, 0.15) * smoothstep(0.28, 0.0, abs(p.y - top)) * 0.5; // edge of the roof
	c += vec3(0.05, 0.10, 0.06) * smoothstep(1.3, 0.0, p.y) * 0.6; // glow of the pitch on the boards
	for (int i = 0; i < 4; i++) { // banks of lamps
		vec2 l = vec2((float(i) - 1.5) * 9.0, top + 1.1);
		vec2 q = p - vec2(l.x, 5.9 + 0.012 * l.x * l.x);
		for (int k = 0; k < 5; k++) {
			float d = length(q - vec2((float(k) - 2.0) * 0.62, 0.0));
			c += vec3(0.80, 0.92, 1.0) * smoothstep(0.42, 0.24, d) * 0.55;
		}
		c += vec3(0.34, 0.45, 0.55) * exp(-dot(q * vec2(0.42, 0.62), q * vec2(0.42, 0.62))) * 0.30;
	}
	ALBEDO = c;
}
