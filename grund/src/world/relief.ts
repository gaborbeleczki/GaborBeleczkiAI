import { hash } from '../core/math.ts';
import { Geo, K, rgb } from './mesh.ts';
type V = [number, number, number];
const h2 = (i: number, j: number) => { const h = Math.imul(i * 374761393 + j * 668265263, 1274126177); return (((h ^ (h >>> 13)) >>> 0) % 10007) / 10007; };
/** value noise, used only to shape hills */
export function vn(x: number, y: number) { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return (h2(i, j) * (1 - u) + h2(i + 1, j) * u) * (1 - v) + (h2(i, j + 1) * (1 - u) + h2(i + 1, j + 1) * u) * v; }
export const fbm = (x: number, y: number) => vn(x, y) * 0.55 + vn(x * 2.1 + 5, y * 2.1) * 0.28 + vn(x * 4.3, y * 4.3 + 9) * 0.17;
/** a colour between two others, 0 = first */
export function blend(a: string, b: string, t: number) { const p = parseInt(a.slice(1), 16), q = parseInt(b.slice(1), 16), k = Math.min(1, Math.max(0, t)), c = (s: number) => Math.round(((p >> s) & 255) * (1 - k) + ((q >> s) & 255) * k); return '#' + ((c(16) << 16) | (c(8) << 8) | c(0)).toString(16).padStart(6, '0'); }
/** smooth-shaded hill on a polar grid; height and colour come from callbacks */
export function relief(g: Geo, cx: number, cz: number, R: number, H: (x: number, z: number) => number, col: (y: number, slope: number, x: number, z: number) => [string, number], rings = 26, seg = 72) {
  const y = (x: number, z: number) => H(x, z), e = R / rings / 2, id: number[][] = []; for (let r = 0; r <= rings; r++) { id.push([]); for (let s = 0; s <= seg; s++) { const a = (s / seg) * Math.PI * 2, q = R * (r / rings) ** 1.15, x = Math.cos(a) * q, z = Math.sin(a) * q, Y = y(x, z), nx = y(x - e, z) - y(x + e, z), nz = y(x, z - e) - y(x, z + e), l = Math.hypot(nx, 2 * e, nz), sl = 1 - (2 * e) / l; const [c, k] = col(Y, sl, x, z); id[r].push(g.v(cx + x, Y, cz + z, nx / l, (2 * e) / l, nz / l, x, z, rgb(c), k)); } }
  for (let r = 0; r < rings; r++) for (let s = 0; s < seg; s++) g.ix.push(id[r][s], id[r][s + 1], id[r + 1][s], id[r][s + 1], id[r + 1][s + 1], id[r + 1][s]);
}
/** washing on a line between two walls: sheets, towels, shirts and trousers */
export function laundry(g: Geo, a: V, b: V, seed: number) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = 16, at = (t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(Math.PI * t) * 0.4, a[2] + (b[2] - a[2]) * t]; for (let i = 0; i < n; i++) g.bar(at(i / n), at((i + 1) / n), 0.009, '#d8d4c8', K.paint, 3);
  const cl = ['#e9e7df', '#ded8c8', '#7a9fbe', '#b8503a', '#d6b04a', '#3d5a80', '#e6e4dc', '#8fae95', '#c98f8a', '#2c3440', '#a9b4ba']; let d = 0.35 + h2(seed, 1) * 0.4, i = 0;
  while (d < L - 0.9) { const q = h2(seed, i * 3 + 2), k = h2(seed + 5, i), c = rgb(cl[Math.floor(h2(seed + 7, i) * cl.length)]), ph = q * 9, P = (x: number, y = 0): V => { const v = at((d + x) / L); return [v[0], v[1] - y, v[2]]; }; let w = 0.5; i++;
    if (k < 0.26) { w = 1.25 + q * 0.5; g.hang(P(0), P(w), 1.05 + q * 0.5, rgb(q > 0.5 ? '#e9e7df' : cl[Math.floor(q * 20) % cl.length]), { cols: 9, rows: 4, fold: 0.045, ph }); }
    else if (k < 0.5) { w = 0.46 + q * 0.2; g.hang(P(0), P(w), 0.7 + q * 0.3, c, { cols: 4, rows: 3, fold: 0.025, ph }); }
    else if (k < 0.82) { /* a shirt by its hem */ w = 0.56; g.hang(P(0.02), P(0.54), 0.66, c, { cols: 5, rows: 4, fold: 0.03, ph }); for (const s of [0, 1]) g.hang(P(s ? 0.53 : -0.13, 0.4), P(s ? 0.69 : 0.03, 0.4 + (s ? 0.04 : -0.04)), 0.2, c, { cols: 2, rows: 1, fold: 0.02, top: 0.6, ph }); }
    else { w = 0.44; g.hang(P(0), P(0.42), 0.24, c, { cols: 3, rows: 1, fold: 0.02, ph, wind: 0.4 }); for (const s of [0, 1]) g.hang(P(s * 0.22, 0.23), P(s * 0.22 + 0.19, 0.23), 0.66, c, { cols: 2, rows: 3, fold: 0.025, top: 0.4, ph: ph + s }); }
    for (const x of [0.04, w - 0.04]) { const p = P(x); g.box(p[0], p[1] - 0.045, p[2], 0.016, 0.075, 0.022, '#b08a5a', K.wood, { bottom: true }); } d += w + 0.12 + q * 0.35; if (h2(seed + 9, i) < 0.12) d += 0.7; }
}
/** string of little flags or bulbs */
export function bunting(g: Geo, a: V, b: V, cols: string[], o: { sag?: number; bulbs?: boolean; step?: number } = {}) { const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(4, Math.round(L / (o.step ?? 0.42))), sag = o.sag ?? L * 0.06; const at = (t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(Math.PI * t) * sag, a[2] + (b[2] - a[2]) * t]; for (let i = 0; i < n; i++) { const p = at(i / n), q = at((i + 1) / n), c = cols[i % cols.length]; g.bar(p, q, 0.008, '#3a3d3f', K.paint, 3); if (o.bulbs) g.lathe(p[0], p[1] - 0.13, p[2], [[0.01, 0], [0.06, 0.05], [0.03, 0.12]], 6, c, K.lamp); else { const e = 0.14, C = rgb(c), p1: V = [p[0] + (q[0] - p[0]) * e, p[1], p[2] + (q[2] - p[2]) * e], q1: V = [q[0] - (q[0] - p[0]) * e, q[1], q[2] - (q[2] - p[2]) * e], m: V = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2 - 0.34, (p[2] + q[2]) / 2]; for (const [x, z] of [[p1, q1], [q1, p1]]) { const o0 = g.p.length / 3; g.tri(x, m, z, C, K.cloth); g.s[o0 + 1] = K.cloth + 0.4; } } } }
void hash;
