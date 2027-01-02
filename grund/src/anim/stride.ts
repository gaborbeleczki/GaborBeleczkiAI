import { clamp } from '../core/math.ts';
import { AHEAD_T, FEATURES, FPS, type Moves } from './moves.ts';

/** One stride that never ends. Walking, jogging and sprinting are recorded cycles laid side by side by speed, every one starting when the left
 *  boot lands, with the right one landing half-way. Whoever runs where he faces slides along them: he speeds up, slows down and bends his run
 *  without ever breaking his rhythm. Starts, stops, sharp turns and steps to the side stay with the captured pieces. */
export interface Gait { v: number; /** first frame, frames per stride, frames until the left and the right boot land */ o: number; lap: number; l: number; r: number; /** share of the stride each boot carries */ dl: number; dr: number; /** metres per stride */ len: number; /** its kind in the library */ tag: number }
export interface Gaits { walks: Gait[]; /** slow, several ways to jog, fast */ slow: Gait[]; jogs: Gait[]; fast: Gait[] }

export function gaitsOf(m: Moves): Gaits {
  const get = (name: string): Gait[] => { const o = m.loops[name]; if (o === undefined) return []; let n = 1, v = 0; while (m.next[o + n - 1] === o + n) n++; for (let i = o; i < o + n; i++) v += m.v[i * 3 + 1] / n;
    const on = (q: number, s: number) => (m.c[o + (((q >> 2) % n) + n) % n] >> (s * 4 + (((q % 4) + 4) % 4))) & 1, land: number[][] = [[], []], sum = [0, 0]; for (let s = 0; s < 2; s++) for (let q = 0; q < 4 * n; q++) { sum[s] += on(q, s); if (on(q, s) && !on(q - 1, s)) land[s].push(q / 4); }
    const laps = land[0].length, lap = n / laps, l = land[0][0], r = land[1].map((x) => (x < l ? x + n : x)).sort((a, b) => a - b)[0]; if (!laps || land[1].length !== laps) return []; return [{ v, o, lap, l, r, dl: sum[0] / 4 / n, dr: sum[1] / 4 / n, len: (v * lap) / FPS, tag: m.tag[o] }]; };
  return { walks: ['walk', 'walk2', 'walk3', 'walk4'].flatMap(get), slow: ['trot', 'trot2', 'jog'].flatMap(get), jogs: ['jog2', 'jog3', 'jog4', 'jog5', 'jog6'].flatMap(get), fast: ['pace1', 'pace2', 'pace3', 'pace4', 'pace5', 'pace6', 'pace7'].flatMap(get) };
}
/** the frame of a cycle at this point of the stride (0 the left boot lands, .5 the right one) */
export function frameOf(g: Gait, ph: number) { const x = ph < 0.5 ? g.l + (g.r - g.l) * ph * 2 : g.r + (g.l + g.lap - g.r) * (ph * 2 - 1); return g.o + ((x % g.lap) + g.lap) % g.lap; }
export function phaseOf(g: Gait, frame: number) { let x = frame - g.o; while (x < g.l) x += g.lap; while (x >= g.l + g.lap) x -= g.lap; return x < g.r ? ((x - g.l) / (g.r - g.l)) * 0.5 : 0.5 + ((x - g.r) / (g.l + g.lap - g.r)) * 0.5; }

const P = new Float32Array(9);
/** how badly a steady stride fits where he is about to go (the wanted features, scaled): it gains and loses speed and turns only as fast as legs in rhythm can, and faces where it runs */
export function detour(m: Moves, q: Float32Array, vx: number, vz: number, ux: number, uz: number, rem: number): number {
  let x = 0, z = 0, k = 0, ox = 0, oz = 0, s = 0; const h = 0.05, u = Math.hypot(ux, uz); for (let i = 1; i <= 14; i++) {
    const cap = rem < 90 ? Math.min(u, Math.sqrt(11 * Math.max(0, rem - Math.hypot(x, z) - 0.1)) + 0.1) : u, t = Math.max(0.6, cap) / (u || 1), sp = Math.hypot(vx, vz) || 1, nx = vx / sp, nz = vz / sp, gx = u > 0.1 ? ux * t : nx * 0.6, gz = u > 0.1 ? uz * t : nz * 0.6, al = clamp((gx - vx) * nx + (gz - vz) * nz, -4.5 * h, 4.2 * h); let la = (gx - vx) * nz - (gz - vz) * nx; la = clamp(la, -6.5 * h, 6.5 * h); vx += nx * al + nz * la; vz += nz * al - nx * la; x += vx * h; z += vz * h;
    if (k < 3 && i * h >= AHEAD_T[k] - 1e-6) { P[k * 3] = x; P[k * 3 + 1] = z; P[k * 3 + 2] = Math.atan2(x - ox, z - oz); ox = x; oz = z; k++; } }
  for (let j = 0; j < 9; j++) { const w = m.w[14 + j], d = P[j] * w - q[14 + j], e = j % 3 === 2 ? Math.max(0, Math.abs(d) - 0.35 * w) : d; s += e * e; } return s;
}
/** the point of the stride whose feet are closest to where they are now and move like them: [point, how far off] */
export function catchUp(m: Moves, g: Gait, q: Float32Array, beat?: (i: number) => number): [number, number] { let best = 1e9, at = 0; for (let f = 0; f < Math.round(g.lap); f++) { const o = (g.o + f) * FEATURES; let s = 0; for (let j = 0; j < 12; j++) { const d = m.f[o + j] - q[j]; s += d * d; } if (s < best && beat) s += beat(g.o + f); if (s < best) { best = s; at = f; } } return [phaseOf(g, g.o + at), best]; }
