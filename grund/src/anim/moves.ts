import { clamp } from '../core/math.ts';
import { parsePack, type Clip, type ClipSet } from './clips.ts';

/** Motion matching. The library holds a few minutes of captured running, stopping, cutting, shuffling and walking; several
 *  times a second everybody looks up the captured moment that best continues his pose *and* goes where he is about to go. */
export const FPS = 30, NB = 21, AHEAD_T = [0.2, 0.4, 0.7];
/** kinds of frame: free movement, the crouched defending stance, standing still */
export const FREE = 1, LOW = 2, STAND = 4;
/** ways of standing; each has several recordings, named like the way itself plus a number */
export const STANCES = ['idle', 'hips', 'knees', 'alert', 'ready', 'gkready', 'gkalert', 'folded'] as const; export type Stance = (typeof STANCES)[number];
export const stanceName = (clip: string) => clip.replace(/\d*~?$/, '');
const D = 23, LFOOT = 12, RFOOT = 20, HEADB = 4, BLOCK = 16;
/** how much of each feature counts as "one off": metres, metres per second, radians (feet, feet speed, own speed, then place and facing 0.2, 0.4 and 0.7 s ahead) */
export const UNIT = [0.12, 0.085, 0.12, 0.12, 0.085, 0.12, 2.1, 1.3, 2.1, 2.1, 1.3, 2.1, 0.53, 0.53, 0.24, 0.24, 0.5, 0.42, 0.42, 0.65, 0.8, 0.8, 0.8];
export interface Moves { n: number; /** local rotations, NB*4 per frame */ q: Float32Array; /** hips relative to the ground track */ r: Float32Array; /** velocity over the ground (left, forward) and turning speed */ v: Float32Array; c: Uint8Array; kind: Uint8Array; /** 0 passing movement, 1 crouched, from 2 on the steady cycles, in the order of `tags` */ tag: Uint8Array; tags: string[]; next: Int32Array; prev: Int32Array; /** frames left in the take */ left: Int32Array; f: Float32Array; ok: Uint8Array; lo: Float32Array; hi: Float32Array; w: Float32Array; /** price of a hunched frame in calm walking */ bend: Float32Array; /** when and where each boot next swings up to a ball rolling in front: frames until then, metres from the hips to the middle of the ball, metres to the left (left foot, right foot) */ meet: Float32Array; /** front end of each boot seen from the hips, metres (left, right) */ tip: Float32Array; /** first frame, length and number of each recording of a way of standing */ stand: Record<string, [number, number, number][]>; /** frames before the standing ones: the part that is searched */ free: number; loops: Record<string, number> }

interface Take { n: number; kind: number; q: Float32Array; r: Float32Array; t: Float32Array; c: Uint8Array; loop?: { dx: number; dz: number } ; name: string }
const mirrorTake = (k: Take, map: number[]): Take => { const q = new Float32Array(k.q.length), r = k.r.slice(), t = k.t.slice(), c = k.c.map((b) => ((b & 15) << 4) | (b >> 4)); for (let f = 0; f < k.n; f++) { for (let b = 0; b < NB; b++) { const s = (f * NB + map[b]) * 4, d = (f * NB + b) * 4; q[d] = k.q[s]; q[d + 1] = -k.q[s + 1]; q[d + 2] = -k.q[s + 2]; q[d + 3] = k.q[s + 3]; } r[f * 3] *= -1; t[f * 3] *= -1; t[f * 3 + 2] *= -1; } return { ...k, q, r, t, c, loop: k.loop && { dx: -k.loop.dx, dz: k.loop.dz }, name: k.name + '~' }; };

/** a steady cycle from the clip library, resampled to whole library frames */
function cycle(c: Clip, laps: number, kind: number, J: Float32Array, par: number[]): Take {
  const at = (x: number, q: Float32Array, qo: number, r: Float32Array, ro: number) => { x = ((x % c.n) + c.n) % c.n; const a = Math.floor(x) % c.n, b = (a + 1) % c.n, u = x - Math.floor(x); for (let i = 0; i < NB * 4; i += 4) { const A = a * NB * 4 + i, B = b * NB * 4 + i, d = c.q[A] * c.q[B] + c.q[A + 1] * c.q[B + 1] + c.q[A + 2] * c.q[B + 2] + c.q[A + 3] * c.q[B + 3], s = d < 0 ? -u : u; for (let j = 0; j < 4; j++) q[qo + i + j] = c.q[A + j] * (1 - u) + c.q[B + j] * s; } for (let j = 0; j < 3; j++) r[ro + j] = c.r[a * 3 + j] * (1 - u) + c.r[b * 3 + j] * u; };
  const n = Math.max(2, Math.round(c.dur * laps * FPS)), q = new Float32Array(n * NB * 4), r = new Float32Array(n * 3), t = new Float32Array(n * 3), dx = Math.sin(c.dir) * c.speed, dz = Math.cos(c.dir) * c.speed, L = (c.dur * laps) / n;
  const bits = new Uint8Array(n).fill(c.speed ? 0 : 255), q1 = new Float32Array(NB * 4), r1 = new Float32Array(3), P = [0, 1].map(() => new Float32Array(NB * 3)), G = new Float32Array(NB * 4), low = [9, 9], h = 0.004;
  for (let f = 0; f < n; f++) { at((f / n) * laps * c.n, q, f * NB * 4, r, f * 3); t[f * 3] = dx * L * f; t[f * 3 + 1] = dz * L * f; }
  if (c.on) { bits.fill(0); for (let f = 0; f < n * 4; f++) { const x = ((f / 4 / n) * laps * c.n) % c.n, a = Math.floor(x), b = c.on[a] >> Math.floor((x - a) * 4); if (b & 1) bits[f >> 2] |= 1 << (f & 3); if (b & 16) bits[f >> 2] |= 16 << (f & 3); } }
  // without contact marks: a foot carries while it is low and hardly moves over the ground, checked four times per frame
  else if (c.speed) for (const pass of [0, 1]) for (let f = 0; f < n * 4; f++) { for (const e of [0, 1]) { at(((f / 4 / n) * laps + ((e ? h : -h) / c.dur)) * c.n, q1, 0, r1, 0); joints(q1, 0, r1, 0, J, par, P[e], G); } [LFOOT, RFOOT].forEach((b, k) => { const y = (P[0][b * 3 + 1] + P[1][b * 3 + 1]) / 2; if (!pass) { low[k] = Math.min(low[k], y); return; } const v = Math.hypot((P[1][b * 3] - P[0][b * 3]) / h / 2 + dx, (P[1][b * 3 + 2] - P[0][b * 3 + 2]) / h / 2 + dz); if (y - low[k] < 0.04 && v < Math.max(0.6, 0.3 * c.speed)) bits[f >> 2] |= 1 << ((f & 3) + k * 4); }); }
  return { n, kind, q, r, t, c: bits, loop: { dx: dx * L * n, dz: dz * L * n }, name: c.name };
}

/** forward kinematics of one frame, positions only */
export function joints(q: Float32Array, qi: number, root: ArrayLike<number>, ri: number, J: Float32Array, par: number[], P: Float32Array, G: Float32Array) {
  for (let i = 0; i < NB; i++) { const p = par[i], a = qi + i * 4, o = i * 4; let x = q[a], y = q[a + 1], z = q[a + 2], w = q[a + 3]; const l = 1 / Math.sqrt(x * x + y * y + z * z + w * w || 1); x *= l; y *= l; z *= l; w *= l; if (p < 0) { G[o] = x; G[o + 1] = y; G[o + 2] = z; G[o + 3] = w; for (let j = 0; j < 3; j++) P[j] = root[ri + j]; continue; } const g = p * 4, X = G[g], Y = G[g + 1], Z = G[g + 2], V = G[g + 3]; G[o] = V * x + X * w + Y * z - Z * y; G[o + 1] = V * y - X * z + Y * w + Z * x; G[o + 2] = V * z + X * y - Y * x + Z * w; G[o + 3] = V * w - X * x - Y * y - Z * z; const vx = J[i * 3] - J[p * 3], vy = J[i * 3 + 1] - J[p * 3 + 1], vz = J[i * 3 + 2] - J[p * 3 + 2], tx = 2 * (Y * vz - Z * vy), ty = 2 * (Z * vx - X * vz), tz = 2 * (X * vy - Y * vx); P[i * 3] = P[p * 3] + vx + V * tx + Y * tz - Z * ty; P[i * 3 + 1] = P[p * 3 + 1] + vy + V * ty + Z * tx - X * tz; P[i * 3 + 2] = P[p * 3 + 2] + vz + V * tz + X * ty - Y * tx; }
}

/** the front end of a boot, seen from the ankle: toe joint times this; BOOT + ball = how close its middle gets to the middle of a ball */
export const TIP = 1.35, BOOT = 0.045, BALL = 0.11;
/** a boot that plays the ball comes in no higher than this; it meets it PUSH metres before the swing ends, so that it still pushes */
export const LOWTIP = 0.13, PUSH = 0.045;
/** finds, for every swing of every foot, the moment shortly before it lands when it meets a ball on the ground as far out as it can */
function meetings(m: Moves, tip: Float32Array, o: number, n: number, loop: boolean) {
  const at = (f: number) => (loop ? ((f % n) + n) % n : f), c = (f: number, s: number) => { const i = (o + at(f)) * 6 + s * 3; return tip[i + 1] < 0.32 ? tip[i + 2] + BOOT + BALL : -9; }, on = (f: number, s: number, k: number) => (m.c[o + at(f)] >> (s * 4 + k)) & 1;
  for (let s = 0; s < 2; s++) { let from = loop ? -2 * n : 0; for (let f = loop ? -n : 1; f < (loop ? 2 * n : n); f++) for (let k = 0; k < 4; k++) { // the foot lands here
    if (!on(f, s, k) || (k ? on(f, s, k - 1) : on(f - 1, s, 3))) continue; let b = f, best = -9; for (let g = f; g > f - 8 && (loop || g >= 0); g--) { const v = c(g, s); if (v > best) { best = v; b = g; } } if (best < 0.2 || b < from + 3) continue;
    let e = b; best -= PUSH; while ((loop || e > 0) && e > b - 5 && c(e - 1, s) > best) e--; /* the frame after it gets there, and the part of a frame before */ if (loop || e > 0) { const l = c(e - 1, s), r = c(e, s); if (l > -1 && l < best && r > l) e -= clamp((r - best) / (r - l), 0, 1); }
    const x = tip[(o + at(b)) * 6 + s * 3]; for (let g = Math.max(from + 1, loop ? b - 2 * n : 0); g <= e; g++) { if (loop && (g < 0 || g >= n)) continue; const i = (o + g) * 6 + s * 3; m.meet[i] = e - g; m.meet[i + 1] = best; m.meet[i + 2] = x; } from = Math.floor(e);
  } }
}

export function buildMoves(buf: ArrayBuffer, clips: ClipSet, J: Float32Array, par: number[], map: number[]): Moves {
  const { head, base } = parsePack(buf), takes: Take[] = [];
  for (const name in head) { const h = head[name], n = h.n as number, d = new Int16Array(buf, base + h.q, n * NB * 4), q = new Float32Array(n * NB * 4); for (let b = 0; b < NB * 4; b++) { let a = 0; for (let f = 0; f < n; f++) { a += d[b * n + f]; q[f * NB * 4 + b] = a / 16383; } } takes.push({ n, kind: h.kind === 'low' ? LOW : FREE, q, r: new Float32Array(buf.slice(base + h.r, base + h.r + n * 12)), t: new Float32Array(buf.slice(base + h.t, base + h.t + n * 12)), c: new Uint8Array(buf.slice(base + h.c, base + h.c + n)), name }); }
  for (const c in clips) if (clips[c].loop && clips[c].speed > 0.3 && !c.endsWith('~') && c !== 'sprint') takes.push(cycle(clips[c], clips[c].dur > 0.9 ? 1 : clips[c].dur > 0.6 ? 2 : 3, c.startsWith('low') || c === 'sideL' ? LOW : FREE, J, par));
  for (const c in clips) if (!c.endsWith('~') && (STANCES as readonly string[]).includes(stanceName(c))) takes.push(cycle(clips[c], 1, STAND, J, par));
  const all = takes.flatMap((t) => [t, mirrorTake(t, map)]), n = all.reduce((s, t) => s + t.n, 0);
  const m: Moves = { n, q: new Float32Array(n * NB * 4), r: new Float32Array(n * 3), v: new Float32Array(n * 3), c: new Uint8Array(n), kind: new Uint8Array(n), tag: new Uint8Array(n), tags: ['', 'low'], next: new Int32Array(n), prev: new Int32Array(n), left: new Int32Array(n), f: new Float32Array(n * D), ok: new Uint8Array(n), lo: new Float32Array(0), hi: new Float32Array(0), w: new Float32Array(D), bend: new Float32Array(n), meet: new Float32Array(n * 6).fill(99), tip: new Float32Array(n * 6), stand: {}, free: 0, loops: {} };
  const P = new Float32Array(NB * 3), G = new Float32Array(NB * 4), feet = new Float32Array(n * 6), tip = m.tip; let o = 0;
  for (const t of all) {
    m.q.set(t.q, o * NB * 4); m.r.set(t.r, o * 3); m.c.set(t.c, o); const L = t.loop, wrap = (f: number): [number, number, number] => { if (L) { const k = Math.floor(f / t.n), g = f - k * t.n; return [t.t[g * 3] + k * L.dx, t.t[g * 3 + 1] + k * L.dz, t.t[g * 3 + 2]]; } if (f < t.n && f >= 0) return [t.t[f * 3], t.t[f * 3 + 1], t.t[f * 3 + 2]]; const e = f < 0 ? 0 : t.n - 1, s = f < 0 ? 1 : -1, g = Math.min(4, t.n - 1), k = (f - e) / (s * g); return [0, 1, 2].map((j) => t.t[e * 3 + j] + (t.t[(e + s * g) * 3 + j] - t.t[e * 3 + j]) * k * (j === 2 ? 0.5 : 1)) as [number, number, number]; };
    for (let f = 0; f < t.n; f++) { joints(t.q, f * NB * 4, t.r, f * 3, J, par, P, G); for (let j = 0; j < 3; j++) { feet[(o + f) * 6 + j] = P[LFOOT * 3 + j]; feet[(o + f) * 6 + 3 + j] = P[RFOOT * 3 + j]; for (const [s, b] of [[0, LFOOT], [3, RFOOT]]) tip[(o + f) * 6 + s + j] = P[b * 3 - 3 + j] + (P[b * 3 + j] - P[b * 3 - 3 + j]) * TIP - (j === 1 ? 0.01 : 0); } if (t.kind === FREE) m.bend[o + f] = clamp((0.96 - P[1] / J[1]) / 0.08, 0, 1) + clamp((P[HEADB * 3 + 2] - P[2] - 0.12) / 0.15, 0, 1); }
    for (let f = 0; f < t.n; f++) {
      const i = o + f, y = t.t[f * 3 + 2], cs = Math.cos(y), sn = Math.sin(y), a = wrap(f - 1), b = wrap(f + 1), at = wrap(f), vx = ((b[0] - a[0]) * FPS) / 2, vz = ((b[1] - a[1]) * FPS) / 2, lx = vx * cs - vz * sn, lz = vx * sn + vz * cs, w = ((b[2] - a[2]) * FPS) / 2; m.v[i * 3] = lx; m.v[i * 3 + 1] = lz; m.v[i * 3 + 2] = w; m.kind[i] = t.kind; m.left[i] = L ? 9999 : t.n - 1 - f; m.next[i] = f + 1 < t.n ? i + 1 : L ? o : -1; m.ok[i] = L || t.n - 1 - f >= 9 ? 1 : 0;
      const F = m.f, d = i * D, g = L ? o + ((f + 1) % t.n) : Math.min(i + 1, o + t.n - 1), h = L ? o + ((f + t.n - 1) % t.n) : Math.max(i - 1, o), dt = L ? 2 : Math.max(1, g - h); F.set(feet.subarray(i * 6, i * 6 + 6), d); for (let k = 0; k < 2; k++) { const px = feet[i * 6 + k * 3], pz = feet[i * 6 + k * 3 + 2]; F[d + 6 + k * 3] = ((feet[g * 6 + k * 3] - feet[h * 6 + k * 3]) * FPS) / dt + lx + w * pz; F[d + 7 + k * 3] = ((feet[g * 6 + k * 3 + 1] - feet[h * 6 + k * 3 + 1]) * FPS) / dt; F[d + 8 + k * 3] = ((feet[g * 6 + k * 3 + 2] - feet[h * 6 + k * 3 + 2]) * FPS) / dt + lz - w * px; }
      F[d + 12] = lx; F[d + 13] = lz; AHEAD_T.forEach((s, k) => { const e = wrap(f + Math.round(s * FPS)), ex = e[0] - at[0], ez = e[1] - at[1], ty = e[2] - y; F[d + 14 + k * 3] = ex * cs - ez * sn; F[d + 15 + k * 3] = ex * sn + ez * cs; F[d + 16 + k * 3] = ty; });
    }
    { let g = t.kind === LOW ? 1 : 0; if (L && t.kind === FREE) { const nm = t.name.replace('~', ''); g = m.tags.indexOf(nm); if (g < 0) g = m.tags.push(nm) - 1; } m.tag.fill(g, o, o + t.n); } if (t.kind === STAND) { const s = (m.stand[stanceName(t.name)] ??= []); s.push([o, t.n, s.length]); m.free ||= o; } m.loops[t.name] = o; if (t.kind !== STAND) meetings(m, tip, o, t.n, !!L); o += t.n;
  }
  for (let i = 0; i < n; i++) m.prev[i] = i; for (let i = 0; i < n; i++) if (m.next[i] >= 0) m.prev[m.next[i]] = i;
  for (let j = 0; j < D; j++) m.w[j] = 0.5 / UNIT[j];
  // braking and starting bend the body, a stroll does not: only frames that were, are and stay slow pay for it
  { const slow = new Uint8Array(n); for (let i = 0; i < n; i++) slow[i] = Math.hypot(m.v[i * 3], m.v[i * 3 + 1]) < 2.3 ? 1 : 0; for (let i = 0; i < n; i++) { if (!m.bend[i]) continue; let a = i, b = i, ok = slow[i]; for (let k = 0; k < 12 && ok; k++) { a = m.prev[a]; if (m.next[b] >= 0) b = m.next[b]; ok = slow[a] & slow[b]; } m.bend[i] *= ok ? 0.3 : 0; } }
  for (let i = 0; i < n; i++) for (let j = 0; j < D; j++) m.f[i * D + j] *= m.w[j];
  // bounding boxes over runs of frames let the search skip most of the library
  const nb = Math.ceil(n / BLOCK); m.lo = new Float32Array(nb * D).fill(1e9); m.hi = new Float32Array(nb * D).fill(-1e9); for (let i = 0; i < n; i++) { const b = ((i / BLOCK) | 0) * D; for (let j = 0; j < D; j++) { const x = m.f[i * D + j]; if (x < m.lo[b + j]) m.lo[b + j] = x; if (x > m.hi[b + j]) m.hi[b + j] = x; } }
  return m;
}

export const FEATURES = D;
/** cost of standing at frame i for the wanted features (already scaled); `pay` is what each tag costs this player right now */
export function costOf(m: Moves, i: number, q: Float32Array, pay: Float32Array) { let s = 0; const f = m.f, o = i * D; for (let j = 0; j < D; j++) { const d = f[o + j] - q[j]; s += d * d; } return s + pay[m.tag[i]] + m.bend[i]; }
const ones = Array.from({ length: 16 }, (_, i) => (i & 1) + ((i >> 1) & 1) + ((i >> 2) & 1) + (i >> 3)), DOWN = [0, 0, 0.1, 0.25, 0.25, 0.25, 0.15];
/** how badly the steps from frame i fit a ball struck `n` frames later: the standing foot has just landed beside it and carries on, the other one is in the air */
export function offBeat(m: Moves, i: number, n: number, left: boolean) { let j = i, bad = 0; for (let k = -n; k <= 3; k++) { if (k >= -3) { const c = m.c[j], on = left ? c & 15 : c >> 4, off = left ? c >> 4 : c & 15; bad += (1 - ones[on] / 4) * DOWN[k + 3] + (ones[off] / 4) * 0.2; } else if (k === -5) bad += (ones[left ? m.c[j] & 15 : m.c[j] >> 4] / 4) * 0.35; if (k < 3) { const q = m.next[j]; if (q < 0) return 2; j = q; } } return bad; }
/** best frame for the wanted features; `beat` adds a price to a frame that is good enough so far */
export function search(m: Moves, q: Float32Array, pay: Float32Array, best: number, at: number, beat?: (i: number) => number): [number, number] {
  const { f, lo, hi, ok, tag, bend, free: n } = m;
  for (let b = 0, i0 = 0; i0 < n; b++, i0 += BLOCK) {
    let s = 0; const B = b * D; for (let j = D - 1; j >= 0 && s < best; j--) { const x = q[j], l = lo[B + j], h = hi[B + j]; if (x < l) s += (l - x) * (l - x); else if (x > h) s += (x - h) * (x - h); } if (s >= best) continue;
    const e = Math.min(n, i0 + BLOCK); for (let i = i0; i < e; i++) { if (!ok[i]) continue; let c = pay[tag[i]] + bend[i]; const o = i * D; for (let j = D - 1; j >= 0 && c < best; j--) { const d = f[o + j] - q[j]; c += d * d; } if (c < best && beat) c += beat(i); if (c < best) { best = c; at = i; } }
  } return [at, best];
}
/** where a body with this velocity gets to when it wants another one: limited drive, stronger brakes, limited grip sideways */
export function predict(vx: number, vz: number, ux: number, uz: number, rem: number, turn: (t: number) => number, out: Float32Array) { let x = 0, z = 0, t = 0, k = 0; const h = 0.05, u = Math.hypot(ux, uz) || 1; for (let i = 1; i <= 14; i++) { const cap = rem < 90 ? Math.min(u, Math.sqrt(11 * Math.max(0, rem - Math.hypot(x, z) - 0.1)) + 0.1) : u; const ex = (ux / u) * cap - vx, ez = (uz / u) * cap - vz, e = Math.hypot(ex, ez), sp = Math.hypot(vx, vz), al = sp > 0.3 ? (ex * vx + ez * vz) / sp : e, a = al < 0 ? 11 : clamp(8 * (1 - sp / 9.5), 1, 8), d = Math.min(1, (a * h) / (e || 1)); vx += ex * d; vz += ez * d; x += vx * h; z += vz * h; t += h; if (k < 3 && t >= AHEAD_T[k] - 1e-6) { out[14 + k * 3] = x; out[15 + k * 3] = z; out[16 + k * 3] = turn(t); k++; } } }
