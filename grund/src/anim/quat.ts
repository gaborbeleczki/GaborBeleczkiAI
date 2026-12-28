/** flat-array quaternion helpers (x,y,z,w) – no allocation, used for every bone of every player each frame */
export type F = Float32Array;
export function qmul(o: F, oi: number, a: F, ai: number, b: F, bi: number) {
  const ax = a[ai], ay = a[ai + 1], az = a[ai + 2], aw = a[ai + 3], bx = b[bi], by = b[bi + 1], bz = b[bi + 2], bw = b[bi + 3];
  o[oi] = aw * bx + ax * bw + ay * bz - az * by; o[oi + 1] = aw * by - ax * bz + ay * bw + az * bx; o[oi + 2] = aw * bz + ax * by - ay * bx + az * bw; o[oi + 3] = aw * bw - ax * bx - ay * by - az * bz;
}
export function qaxis(o: F, oi: number, x: number, y: number, z: number, a: number) { const s = Math.sin(a / 2); o[oi] = x * s; o[oi + 1] = y * s; o[oi + 2] = z * s; o[oi + 3] = Math.cos(a / 2); }
export function qnorm(o: F, i: number) { const l = 1 / Math.sqrt(o[i] ** 2 + o[i + 1] ** 2 + o[i + 2] ** 2 + o[i + 3] ** 2 || 1); o[i] *= l; o[i + 1] *= l; o[i + 2] *= l; o[i + 3] *= l; }
export function rotv(o: F, oi: number, q: F, qi: number, x: number, y: number, z: number) {
  const qx = q[qi], qy = q[qi + 1], qz = q[qi + 2], qw = q[qi + 3], tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
  o[oi] = x + qw * tx + qy * tz - qz * ty; o[oi + 1] = y + qw * ty + qz * tx - qx * tz; o[oi + 2] = z + qw * tz + qx * ty - qy * tx;
}
/** o = nlerp(o, b, t) in place */
export function qblend(o: F, oi: number, b: F, bi: number, t: number) {
  const d = o[oi] * b[bi] + o[oi + 1] * b[bi + 1] + o[oi + 2] * b[bi + 2] + o[oi + 3] * b[bi + 3], s = d < 0 ? -t : t, u = 1 - t;
  o[oi] = o[oi] * u + b[bi] * s; o[oi + 1] = o[oi + 1] * u + b[bi + 1] * s; o[oi + 2] = o[oi + 2] * u + b[bi + 2] * s; o[oi + 3] = o[oi + 3] * u + b[bi + 3] * s; qnorm(o, oi);
}
/** shortest rotation taking unit vector a to unit vector b */
export function qbetween(o: F, oi: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
  const w = 1 + ax * bx + ay * by + az * bz; if (w < 1e-5) { o[oi] = 0; o[oi + 1] = 1; o[oi + 2] = 0; o[oi + 3] = 0; return; }
  o[oi] = ay * bz - az * by; o[oi + 1] = az * bx - ax * bz; o[oi + 2] = ax * by - ay * bx; o[oi + 3] = w; qnorm(o, oi);
}
