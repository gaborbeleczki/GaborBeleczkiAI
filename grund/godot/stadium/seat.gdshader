// Rows of seats in the club's colours with gangways between the blocks.
shader_type spatial;
render_mode cull_disabled;
uniform sampler2D noise : filter_linear_mipmap_anisotropic, repeat_enable;
uniform vec3 c1;
uniform vec3 c2;
uniform float pattern = 0.0;
varying vec2 q;
void vertex() { q = UV; }
void fragment() {
	float rw = floor(q.y), fy = fract(q.y), sx = q.x / 0.56, sid = floor(sx), fx = fract(sx), ais = mod(q.x, 15.4);
	vec3 con = vec3(0.30, 0.30, 0.31) * (0.8 + 0.4 * texture(noise, q * 0.05).r);
	float seat = smoothstep(0.06, 0.14, fx) * smoothstep(0.94, 0.86, fx) * smoothstep(0.12, 0.2, fy) * smoothstep(0.98, 0.85, fy);
	seat = mix(seat, 0.62, smoothstep(0.25, 1.2, fwidth(sx)));
	float blk = floor(q.x / 15.4);
	vec3 sc = pattern < 0.5 ? c1 : (pattern < 1.5 ? mix(c1, c2, step(0.5, fract(rw / 14.0))) : (pattern < 2.5 ? mix(c1, c2, step(0.86, texture(noise, vec2(sid, rw) / 256.0).a)) : mix(c1, c2, mod(blk, 2.0) * step(6.0, rw))));
	ALBEDO = ais < 1.15 ? con * (0.75 + 0.35 * step(0.5, fract(q.y * 2.0))) : mix(con * 0.55, sc * 0.75 + 0.015, seat);
	ROUGHNESS = 0.7;
}
