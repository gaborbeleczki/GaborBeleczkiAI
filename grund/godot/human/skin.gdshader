// Skin with pores, lips, stubble, brows, a shaved or faded scalp, wet eyes and optional long sleeves painted on the arms.
// UV2: arm weight and height over the head joint; for eyes x is how far the surface looks up.
shader_type spatial;
render_mode cull_back;

uniform sampler2D map : source_color, filter_linear_mipmap_anisotropic;
uniform sampler2D detail : filter_linear_mipmap_anisotropic;
uniform sampler2D mask : filter_linear_mipmap_anisotropic;
uniform sampler2D brow : filter_linear_mipmap;
uniform sampler2D grain : filter_linear_mipmap, repeat_enable;
uniform vec3 tint = vec3(1.0);
uniform vec3 hair = vec3(0.01);
uniform vec4 amount = vec4(1.0, 0.5, 0.9, 0.0); // scalp, beard, brows, fade
uniform float brow_b = 0.0;
uniform bool sleeve_on = false;
uniform vec3 sleeve = vec3(1.0);
uniform float wet = 0.0;

vec3 bump(vec3 n, vec3 p, vec2 uv, vec2 slope) {
	vec3 q0 = dFdx(p), q1 = dFdy(p);
	uv.y = 1.0 - uv.y;
	vec2 s0 = dFdx(uv), s1 = dFdy(uv);
	float hand = sign(dot(cross(q0, q1), n));
	vec3 a = cross(q1, n), b = cross(n, q0);
	vec3 t = (a * s0.x + b * s1.x) * hand, u = (a * s0.y + b * s1.y) * hand;
	float d = max(dot(t, t), dot(u, u));
	float k = d > 0.0 ? inversesqrt(d) : 0.0;
	return normalize(t * k * slope.x + u * k * slope.y + n * sqrt(max(0.05, 1.0 - dot(slope, slope))));
}

void fragment() {
	vec2 v = vec2(UV.x, 1.0 - UV.y);
	float eye = step(v.x, 0.385) * step(v.y, 0.1315);
	vec3 base = texture(map, UV).rgb;
	vec3 mk = texture(mask, UV).rgb * (1.0 - eye);
	vec3 dt = texture(detail, UV).rgb;
	float gr = texture(grain, UV * 7.0).r;
	float far = smoothstep(0.25, 1.6, length(fwidth(UV * 7.0 * 256.0)) * 0.5);
	gr = mix(gr, 0.42, far);
	float cov = step(0.93, amount.x);
	float fade = mix(1.0, smoothstep(-0.004, 0.096, UV2.y), amount.w);
	float gs = mix(texture(grain, UV * 11.0).r, 0.42, smoothstep(0.2, 1.3, length(fwidth(UV * 11.0 * 256.0)) * 0.5));
	float sc = mix(smoothstep(0.16, 0.86, mk.r + (gs - 0.42) * 0.55 * smoothstep(1.0, 0.3, mk.r)) * (0.62 + 0.55 * gs), smoothstep(0.14, 0.52, mk.r + (gs - 0.42) * 0.4) * 1.02, cov) * amount.x * fade;
	float bm = smoothstep(0.04, 0.85, mk.g);
	float bd = mix(smoothstep(0.40, 0.95, bm + (min(gr * 1.5, 1.0) - 0.45) * 0.8), bm, far) * amount.y;
	float br = max(mk.b, brow_b * texture(brow, UV).r * (1.0 - eye));
	br = smoothstep(0.08, 0.85, br + (gr - 0.5) * 0.5 * step(0.03, br)) * amount.z;
	vec3 col = base * tint;
	vec3 hc = mix(hair, col * 0.3, 0.12 * (1.0 - cov * sc));
	float hv = clamp(max(max(sc, bd), br), 0.0, 0.97 + 0.03 * cov) * (1.0 - eye);
	col = mix(col, hc, hv) * (1.0 - 0.45 * sc * sc);
	col = mix(col, base * mix(0.26, 0.70, smoothstep(0.55, -0.10, UV2.x)), eye);
	float slv = sleeve_on ? smoothstep(0.45, 0.55, UV2.x) * (1.0 - eye) : 0.0;
	ALBEDO = mix(col, sleeve, slv);
	vec3 n = normalize(NORMAL);
	NORMAL = normalize(mix(bump(n, VERTEX, UV, (dt.rg * 2.0 - 1.0) * 0.9 * (1.0 - 0.85 * clamp(sc, 0.0, 1.0))), n, max(eye, slv)));
	ROUGHNESS = clamp(mix(mix(0.54 + 0.22 * max(sc, bd), 0.06, eye), 0.85, slv) - wet * 0.2 * (1.0 - eye), 0.04, 1.0);
	SPECULAR = mix(0.42, 0.5, eye);
	AO = mix(mix(dt.b, 1.0, 0.6 * clamp(sc, 0.0, 1.0)), 1.0, max(eye, slv));
	AO_LIGHT_AFFECT = 0.5;
	SSS_STRENGTH = 0.30 * (1.0 - eye) * (1.0 - slv) * (1.0 - clamp(sc, 0.0, 1.0) * 0.7);
}
