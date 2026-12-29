// Day, golden hour, dusk or night sky with drifting cloud fields.
shader_type sky;
uniform sampler2D noise : filter_linear_mipmap, repeat_enable;
uniform vec3 sun = vec3(0.4, 0.8, 0.4);
uniform float tod = 0.0;
uniform float cloud = 0.12;
uniform float seed = 0.0;
float fbm(vec2 p) { return textureLod(noise, p, 0.0).r * 0.55 + textureLod(noise, p * 2.7 + 0.31, 0.0).r * 0.3 + textureLod(noise, p * 7.1 + 0.7, 0.0).g * 0.15; }
void sky() {
	vec3 d = EYEDIR;
	float h = max(d.y, 0.0), mu = max(dot(d, sun), 0.0);
	vec3 z = tod < 0.5 ? vec3(0.13, 0.33, 0.80) : (tod < 1.5 ? vec3(0.13, 0.22, 0.46) : (tod < 2.5 ? vec3(0.03, 0.045, 0.13) : vec3(0.0035, 0.006, 0.017)));
	vec3 hz = tod < 0.5 ? vec3(0.70, 0.88, 1.10) : (tod < 1.5 ? vec3(1.0, 0.56, 0.27) : (tod < 2.5 ? vec3(0.52, 0.24, 0.2) : vec3(0.022, 0.026, 0.05)));
	vec3 c = mix(z, hz, pow(1.0 - h, tod < 0.5 ? 3.2 : (tod < 1.5 ? 3.8 : 4.6)));
	if (tod < 2.5 && tod > 0.5) c += vec3(1.0, 0.42, 0.16) * pow(mu, 5.0) * 0.55 * pow(1.0 - h, 2.0);
	if (tod < 1.5) c += vec3(1.0, 0.9, 0.72) * (pow(mu, 900.0) * (AT_CUBEMAP_PASS ? 1.0 : 26.0) + pow(mu, 60.0) * 0.35 + pow(mu, 8.0) * 0.1) * (1.0 - cloud * 0.9);
	if (tod > 2.5) {
		vec2 g = vec2(atan(d.z, d.x), asin(clamp(d.y, -1.0, 1.0)));
		c += step(0.993, textureLod(noise, g * 3.1, 0.0).a) * vec3(0.55, 0.6, 0.75) * h * (1.0 - cloud) * textureLod(noise, g * 1.3, 0.0).a;
	}
	if (d.y > 0.01) {
		vec2 q = d.xz / (d.y + 0.16) * 0.085 + seed;
		float n = fbm(q + 0.03 * fbm(q * 3.0)), cv = mix(0.60, 0.18, cloud), a = smoothstep(cv, cv + 0.26, n) * smoothstep(0.01, 0.14, d.y), sh = fbm(q + sun.xz * 0.018);
		vec3 lit = tod < 0.5 ? vec3(1.05) : (tod < 1.5 ? vec3(1.25, 0.78, 0.5) : (tod < 2.5 ? vec3(0.36, 0.24, 0.27) : vec3(0.035, 0.04, 0.055)));
		vec3 dk = tod < 0.5 ? vec3(0.52, 0.58, 0.68) : (tod < 1.5 ? vec3(0.4, 0.32, 0.38) : (tod < 2.5 ? vec3(0.09, 0.09, 0.15) : vec3(0.012, 0.015, 0.025)));
		vec3 cc = mix(lit, dk, clamp((n - cv) * 1.7 + (sh - n) * 1.8 + cloud * 0.35, 0.0, 1.0));
		if (tod < 1.5) cc += lit * pow(mu, 6.0) * 0.5 * (1.0 - cloud);
		c = mix(c, cc, a * mix(0.88, 1.0, cloud));
	}
	if (d.y < 0.0) c = mix(hz * mix(0.55, 0.22, min(1.0, -d.y * 3.0)), vec3(0.07, 0.10, 0.05) * (tod < 1.5 ? 1.0 : 0.12), smoothstep(0.0, -0.15, d.y));
	COLOR = c;
}
