import { angDiff, clamp, hyp, lerp, smooth } from '../core/math.ts';
import { slowing } from './ball.ts';
import type { Match } from './match.ts';
import { tune } from './ai.ts';
import { spot, type Act, type P } from './types.ts';

// Running with the ball. Every touch belongs to a step: the legs tell when each boot swings through next, and the ball is played so that it
// is in front of that boot then. Both are found by looking ahead along the way he will really run.

/** legs by running speed (m/s), as in the recordings: seconds from one step to the next, and how far ahead of the hips a boot meets the middle of the ball */
const PACE = [0.8, 0.68, 1.5, 0.5, 2, 0.417, 2.7, 0.367, 3.5, 0.385, 4.5, 0.333, 5.5, 0.3, 6.5, 0.27, 7.6, 0.233, 9.3, 0.21], REACH = [0.8, 0.57, 2, 0.54, 2.7, 0.59, 3.5, 0.72, 4.5, 0.75, 5.5, 0.7, 9.3, 0.73];
/** how fast a boot swings forward past the hips just before it meets the ball (m/s) */ const swing = (v: number) => clamp(2.5 + 1.2 * v, 3, 9);
/** how closely the visible body follows its heading, as in Animator.turnTo */ const TURN = 16.3;
const knot = (k: number[], x: number) => { if (x <= k[0]) return k[1]; for (let i = 2; i < k.length; i += 2) if (x < k[i]) return lerp(k[i - 1], k[i + 1], (x - k[i - 2]) / (k[i] - k[i - 2])); return k[k.length - 1]; };
/** how far (m) a foot goes out of its way for the ball without looking odd, when he changes his plan, and when a step has to be squeezed in */ const GIVE = 0.14, HOLD = 0.25, RUSH = 0.6;
const size = (p: P) => p.def.height / 1.82;

/** the heading his body shows follows `h` like a soft spring */
export function follow(p: P, dt: number) {
  if (p.hv > 4 || Math.abs(angDiff(p.hv, p.h)) > 2.9) { p.hv = p.h; p.hw = 0; return; }
  const x = angDiff(p.h, p.hv), j = p.hw + x * TURN, e = Math.exp(-TURN * dt); p.hv = angDiff(0, p.h + e * (x + j * dt)); p.hw = e * (p.hw - j * TURN * dt);
}

// ------------------------------------------------------------------ looking ahead
const DT = 1 / 30, MAX = 40, W = 6, way = new Float32Array((MAX + 1) * W), at = new Float32Array(W); let far = 0;
/** how he runs if he goes for the velocity (ux, uz) from now on: place, velocity, the heading his body shows, strides done. The same limits as in Match.locomote() */
function foresee(m: Match, p: P, ux: number, uz: number, T: number, bend = 0, block = 0) {
  const acc = p.a('acc'), g = m.cfg.surface === 'wet' ? 0.92 : m.cfg.surface === 'snow' ? 0.85 : 1, lat = (8.5 + 4.5 * acc) * g * 0.95 * DT, br = 12.5 * g * DT, dr = (6 + 5 * acc) * g * (1 - 0.6 * block), us = hyp(ux, uz), n = Math.min(MAX, Math.ceil(T / DT) + 1) || 1, E = Math.exp(-TURN * DT);
  let x = p.x, z = p.z, vx = p.vx, vz = p.vz, h = p.h, hv = p.hv > 4 ? p.h : p.hv, hw = p.hw, c = 0, w = Math.atan2(ux, uz); far = n;
  for (let i = 0; ; i++) {
    const k = i * W; way[k] = x; way[k + 1] = z; way[k + 2] = vx; way[k + 3] = vz; way[k + 4] = hv; way[k + 5] = c; if (i === n) break;
    if (bend && us > 1) { w += clamp(bend, -2.5, 2.5) * DT; ux = Math.sin(w) * us; uz = Math.cos(w) * us; }
    const sp = hyp(vx, vz); let ex = ux - vx, ez = uz - vz;
    if (sp > 0.4) { const nx = vx / sp, nz = vz / sp; let al = ex * nx + ez * nz, sx = ex - nx * al, sz = ez - nz * al; const s = hyp(sx, sz); al = clamp(al, -br, (dr * Math.max(0, 1 - sp / (p.vmax * 1.05)) + 0.5 * g) * DT); if (s > lat) { sx *= lat / s; sz *= lat / s; } vx += nx * al + sx; vz += nz * al + sz; }
    else { const e = hyp(ex, ez), q = dr * DT; if (e > q) { ex *= q / e; ez *= q / e; } vx += ex; vz += ez; }
    x += vx * DT; z += vz * DT; const s2 = hyp(vx, vz); c += DT / (2 * knot(PACE, s2)); if (s2 > (p.face === null ? 0.5 : 4.4)) { const r = (s2 > 5 ? 9 : 11) * DT; h += clamp(angDiff(h, Math.atan2(vx, vz)), -r, r); }
    const q = angDiff(h, hv), j = hw + q * TURN; hv = h + E * (q + j * DT); hw = E * (hw - j * TURN * DT);
  }
}
/** where and how he is `t` seconds from now, into `at` */
function then(t: number) { const x = clamp(t / DT, 0, far), i = Math.min(far - 1, Math.floor(x)), u = x - i, k = i * W; for (let j = 0; j < W; j++) at[j] = way[k + j] + (way[k + W + j] - way[k + j]) * u; at[4] = way[k + 4] + angDiff(way[k + 4], way[k + W + 4]) * u; return at; }
/** how far the ball rolls in `t` seconds, as a multiple of its velocity */
const rolls = (m: Match, t: number) => { const b = m.ball, v = hyp(b.v.x, b.v.z); if (v < 0.01) return 0; const d = slowing(v, b.surface), q = Math.min(t, v / d); return q - (d * q * q) / (2 * v); };
/** how far ahead of his hips foot `f` meets the ball at speed `v` */
const reach = (p: P, f: number, v: number) => p.step[f * 3 + 1] + (knot(REACH, v) - knot(REACH, p.speed)) * size(p);
/** by how much (m) the ball will be out of place for foot `f` in `t` seconds, if he runs as foreseen */
function off(m: Match, p: P, f: number, t: number) {
  const b = m.ball, k = rolls(m, t); then(t); const X = b.p.x + b.v.x * k - at[0], Z = b.p.z + b.v.z * k - at[1], s = Math.sin(at[4]), c = Math.cos(at[4]), q = X * s + Z * c, l = X * c - Z * s, r = reach(p, f, hyp(at[2], at[3]));
  return Math.max(0, q - r - 0.03) + Math.max(0, r - 0.22 - q) + Math.max(0, Math.abs(l - p.step[f * 3 + 2]) - 0.1);
}
/** seconds from one step to the next. Without a picture his feet follow a clock */
function stride(p: P): number {
  const s = p.step, pace = knot(PACE, p.speed); if (p.seen < 0.15 && s[0] < 5 && s[3] < 5) return pace;
  const r = knot(REACH, p.speed) * size(p), f = p.def.foot === 'L' ? 0 : 3; if (!(s[f] < 5)) s[f] = 0.6 * pace; while (s[f] < -0.01) s[f] += 2 * pace;
  s[3 - f] = s[f] > pace ? s[f] - pace : s[f] + pace; for (const i of [0, 3]) { s[i + 1] = r; s[i + 2] = i ? -0.08 : 0.08; } return pace;
}
/** calls `each` with every moment at which foot `f` swings through, as far as he has looked ahead */
function swings(p: P, f: number, pace: number, each: (t: number) => void) {
  let e = p.step[f * 3]; while (e < -0.03) e += 2 * Math.max(pace, 0.1); each(Math.max(0, e)); let c = then(e)[5] + 1; for (let i = Math.max(1, Math.floor(e / DT)); i <= far; i++) { const a = way[(i - 1) * W + 5], b = way[i * W + 5]; if (b >= c && a < c) { each((i - 1 + (c - a) / (b - a)) * DT); c++; } }
}

// ------------------------------------------------------------------ the man
/** along the line instead of over it: the closer the ball is to the edge of the pitch, the less he runs towards it. A person with the stick is only helped when running nearly along it */
function mind(m: Match, p: P, ux: number, uz: number): [number, number] {
  const v = hyp(ux, uz), g = m.cfg.pitch; if (v < 0.5 || m.cfg.free || g.walls) return [ux, uz];
  const room = (x: number, half: number, u: number) => Math.sqrt(7 * Math.max(0, half - 1 - Math.abs(x) * (x * u > 0 ? 1 : -1))), cz = room(p.z, m.W2, uz), cx = Math.abs(p.z) < g.goalHalfW + 1 ? 99 : room(p.x, m.L2, ux);
  if (Math.abs(uz) > cz && (!p.manual || Math.abs(uz) < 0.6 * v)) { uz = Math.sign(uz) * cz; ux = (Math.abs(ux) > 0.15 * v ? Math.sign(ux) : m.dir[p.team]) * Math.min(Math.sqrt(Math.max(0, v * v - uz * uz)), p.manual ? 99 : Math.max(Math.abs(ux), 0.6 * v)); }
  if (Math.abs(ux) > cx && (!p.manual || Math.abs(ux) < 0.6 * v)) { ux = Math.sign(ux) * cx; uz = (Math.abs(uz) > 0.15 * v ? Math.sign(uz) : -Math.sign(p.z)) * Math.min(Math.sqrt(Math.max(0, v * v - ux * ux)), p.manual ? 99 : Math.max(Math.abs(uz), 0.6 * v)); }
  return [ux, uz];
}
/** nobody turns or stops without his ball: until the boot has played it he only changes as much as still lets him reach it, and if it gets away he runs to where it will be */
export function withBall(m: Match, p: P, ux: number, uz: number): [number, number] {
  [ux, uz] = mind(m, p, ux, uz); const b = m.ball, v = hyp(ux, uz), sp = p.speed; if (b.p.y > 0.5 || (v < 1 && sp < 1) || p.nextTouch > 50) return [ux, uz];
  const T = clamp(p.nextTouch, 0.03, 1.2), ang = v > 1 ? Math.atan2(ux, uz) : Math.atan2(p.vx, p.vz); let rest = 1e9, bx = ux, bz = uz;
  // as he wishes, or only part of it, or round the ball; the first that leaves it in front of his boot will do
  for (let k = 0; k < 7; k++) {
    let wx: number, wz: number; if (k < 5) { const q = 1 - k * 0.25; wx = p.vx + (ux - p.vx) * q; wz = p.vz + (uz - p.vz) * q; if (k > 0) { /* bending his run costs no speed */ const l = hyp(wx, wz), to = lerp(sp, v, q); if (l > 0.5) { wx *= to / l; wz *= to / l; } } } else { const g = ang + (k === 5 ? 0.3 : -0.3); wx = Math.sin(g) * Math.max(v, 1); wz = Math.cos(g) * Math.max(v, 1); }
    foresee(m, p, wx, wz, T, k ? 0 : p.bend); const o = off(m, p, p.tf, T) + k * 0.004; if (o < rest - 1e-4) { rest = o; bx = wx; bz = wz; } if (o < GIVE) break;
  }
  if (rest < GIVE + 0.04) return [bx, bz]; // it has run away from him: after it, as fast as he has to
  const V = Math.min(p.vmax, Math.max(v, hyp(b.v.x, b.v.z) + 1.5)); let t = T; for (let k = 0; k < 4; k++) { const q = rolls(m, t); t = clamp((hyp(b.p.x + b.v.x * q - p.x, b.p.z + b.v.z * q - p.z) - 0.5) / V, 0.05, 1.2); }
  const q = rolls(m, t), gx = b.p.x + b.v.x * q - p.x, gz = b.p.z + b.v.z * q - p.z, g = hyp(gx, gz) || 1, w = smooth(GIVE + 0.04, 0.4, rest); return [lerp(bx, (gx / g) * V, w), lerp(bz, (gz / g) * V, w)];
}

/** he runs onto the ball he is about to kick, so that boot and ball come together */
export function onto(m: Match, p: P, a: Act, ux: number, uz: number): [number, number] {
  const T = a.hit - a.t; if (T < 0.04) return [ux, uz]; const b = m.ball, [ox, oz] = spot(a.k, a.foot, a.dx, a.dz), r = rolls(m, T), x = (b.p.x + b.v.x * r - ox - p.x) / T, z = (b.p.z + b.v.z * r - oz - p.z) / T, v = hyp(x, z), c = Math.min(v, Math.max(p.speed + 1.5, 3.5)) / (v || 1); return [x * c, z * c];
}

/** which step plays the ball next, given how he runs and how it rolls */
function choose(m: Match, p: P, pace: number, hurry: number) {
  let best = 1e9, F = p.tf, T = p.nextTouch, R = false, miss = 9; const was = T, wf = p.tf, now = p.since < 0.2 ? p.lf : -1;
  for (let f = 0; f < 2; f++) swings(p, f, pace, (t) => { if (f === now && t < 0.2) return; const o = off(m, p, f, t), c = Math.min(o, GIVE) + 4 * Math.max(0, o - GIVE) + hurry * t - (f === wf && Math.abs(t - was) < 0.08 ? 0.06 : 0); if (c < best) { best = c; F = f; T = t; R = false; miss = o; } });
  // none of his steps fits: a quick one in between, or one that waits for the ball
  if (miss > RUSH || (p.seen > 0.05 && p.speed < 1)) for (let f = 0; f < 2; f++) for (let t = 0.12; t < 0.75; t += 0.04) { const o = off(m, p, f, t), c = Math.min(o, GIVE) + 4 * Math.max(0, o - GIVE) + Math.max(0.3, hurry) * t + 0.25; if (c < best) { best = c; F = f; T = t; R = true; } }
  p.tf = F; p.nextTouch = T; p.rush = R; return best;
}

/** after a first touch: which step takes it on */
export function settle(m: Match, p: P) { const pace = stride(p); p.nextTouch = 0.2; p.aim = p.way; foresee(m, p, p.ux, p.uz, 1.1, p.bend); choose(m, p, pace, 0.6); p.nextTouch = Math.max(0.1, p.nextTouch); p.due = p.nextTouch; }

// ------------------------------------------------------------------ the ball
export function dribble(m: Match, p: P) {
  const b = m.ball, a = p.act, s = p.step, dx = b.p.x - p.x, dz = b.p.z - p.z, d = hyp(dx, dz), foe = m.best[1 - p.team];
  if (d > 3.4 || (d > 1.9 && foe && foe.it < p.it - 0.05)) { m.owner = null; return; }
  if (a && a.t < a.hit && a.spec) { // settle the ball into the striking spot
    const T = Math.max(0.04, a.hit - a.t), [ox, oz] = spot(a.k, a.foot, a.dx, a.dz), tx = p.x + p.vx * T + ox, tz = p.z + p.vz * T + oz; if (d < 1.5 && b.p.y < 0.6) { const vx = (tx - b.p.x) / T, vz = (tz - b.p.z) / T, k = Math.min(1, 8 / (hyp(vx, vz) || 1)); b.v.x = lerp(b.v.x, vx * k, 0.5); b.v.z = lerp(b.v.z, vz * k, 0.5); m.roll(); } return;
  }
  const [ux, uz] = mind(m, p, ...m.want(p)), us = hyp(ux, uz), bs = hyp(b.v.x, b.v.z), sp = p.speed; { const w = us > 1 ? Math.atan2(ux, uz) : p.way, q = angDiff(p.way, w); p.bend += ((Math.abs(q) < 0.08 ? q * 60 : 0) - p.bend) * 0.12; p.way = w; p.aim += clamp(p.bend, -2.5, 2.5) / 60; /* a steady bend is part of the plan */ }
  if ((a && !((a.k === 'chest' || a.k === 'thigh' || a.k === 'poke') && a.t > a.hit + 0.08)) || p.stun > 0 || b.p.y > 0.55 || d > 1.5) { p.due = Math.max(0.12, p.nextTouch); return; }
  const go = us > 0.5, S = size(p), pace = stride(p), hv = p.hv > 4 ? p.h : p.hv, sn = Math.sin(hv), cs = Math.cos(hv), q0 = dx * sn + dz * cs, l0 = dx * cs - dz * sn;
  if (p.nextTouch > 50) { /* it lies still beside his foot */ if (!go && bs < 0.5 && d < 1.1) { p.due = p.nextTouch = 99; return; } p.nextTouch = 0.2; p.rush = true; p.aim = p.way + 9; }

  // until the boot is there: does the plan still fit?
  const changed = go ? Math.abs(angDiff(p.aim, p.way)) > 0.12 : bs > 0.6 && !p.rush, astray = go ? bs > 1 && Math.abs(angDiff(Math.atan2(b.v.x, b.v.z), p.way)) > 0.35 : bs > 0.6;
  if (p.nextTouch > 0.05) {
    foresee(m, p, p.ux, p.uz, 1.1, p.bend);
    if (!p.rush) { let n = p.nextTouch, e = 1e9; swings(p, p.tf, pace, (t) => { if (Math.abs(t - p.nextTouch) < e) { e = Math.abs(t - p.nextTouch); n = t; } }); if (e < 0.6 * pace) p.nextTouch = n; } // the touch stays with its step when the legs change their rhythm
    if (changed || off(m, p, p.tf, p.nextTouch) > HOLD) { choose(m, p, pace, astray || changed ? 1 : 0.25); p.aim = p.way; }
  }
  p.due = p.nextTouch; if (!p.rush && go) { foresee(m, p, p.ux, p.uz, 0.1, p.bend); const t = Math.max(0, p.nextTouch), k = rolls(m, t); then(t); const X = b.p.x + b.v.x * k - at[0], Z = b.p.z + b.v.z * k - at[1]; p.due -= clamp((reach(p, p.tf, sp) - (X * Math.sin(at[4]) + Z * Math.cos(at[4]))) / swing(sp), 0, 0.05); } // closer than planned: the boot is there a moment earlier
  if (p.due > 0.009) return;

  // now. Out of reach: with a later step
  const r0 = reach(p, p.tf, sp); if (go && (q0 > r0 + 0.27 || Math.abs(l0) > 0.5 || (q0 < -0.1 && Math.abs(l0) < 0.3))) { foresee(m, p, p.ux, p.uz, 1.1, p.bend); p.nextTouch = 0.3; choose(m, p, pace, 0.6); p.nextTouch = Math.max(0.05, p.nextTouch); p.due = p.nextTouch; return; }
  if (!go && sp < 0.6 && q0 > 0.2 && q0 < 0.85 && Math.abs(l0) < 0.5) { p.lf = p.tf; p.since = bs > 0.4 ? 0 : 9; b.v.x = b.v.z = 0; m.roll(); p.nextTouch = p.due = 99; p.rush = false; m.lastTouch = p; return; }
  const dri = p.a('dri') * m.skill[p.team], fast = p.sprint ? 1 : 0, close = p.tv < 0.62, pr = clamp(1 - (p.press - 0.6) / 2, 0, 1); let block = 0; if (go) for (const o of m.teams[1 - p.team]) { if (o.off) continue; const qx = o.x - p.x, qz = o.z - p.z, al = (qx * ux + qz * uz) / us; if (al > 0 && al < 2.1 && Math.abs(qx * uz - qz * ux) / us < 0.7) block = Math.max(block, 1 - al / 2.1); }
  const e = ((1 - dri) * (0.12 + 0.55 * (us / 9) ** 2 + 0.35 * pr) * (m.cfg.surface === 'wet' ? 1.2 : 1) + 0.012) * tune.de, ex = clamp(m.rng.gauss(), -2, 2) * e, ez = clamp(m.rng.gauss(), -2, 2) * e, own = p.def.foot === 'L' ? 0 : 1;
  let T: number, tx: number, tz: number, f = p.tf;
  if (!go) { /* he stops: it comes to rest beside his foot */ T = Math.max(0.16, sp / 11.5); foresee(m, p, 0, 0, T); then(T); const sd = 0.25 * (Math.abs(l0) > 0.08 ? Math.sign(l0) : own ? -1 : 1) * S; tx = at[0] + sn * 0.45 * S + cs * sd; tz = at[1] + cs * 0.45 * S - sn * sd; }
  else {
    // the step that plays it next, and where the ball has to be then
    const turn = Math.abs(angDiff(sp > 0.5 ? Math.atan2(p.vx, p.vz) : hv, p.way)), w = turn > 0.35 ? 0.24 : (close ? 0.3 : fast ? 0.5 : 0.6) * (1 - 0.4 * pr); let c0 = 1e9; T = 0.4; tx = tz = 0; foresee(m, p, ux, uz, 1.3, p.bend, block);
    for (let k = 0; k < 2; k++) swings(p, k, pace, (t) => {
      if (t < 0.16 || (k === p.tf && t < 0.3)) return; then(t); const v = hyp(at[2], at[3]), ld = reach(p, k, v) * (1 - 0.35 * block), sd = s[k * 3 + 2], n = Math.sin(at[4]), c = Math.cos(at[4]), X = at[0] + n * ld + c * sd, Z = at[1] + c * ld - n * sd;
      // on the way there: how far it gets from him, and whether he runs over it
      let gone = 0, over = 0; for (let u = 0.25; u < 0.9; u += 0.25) { then(t * u); const gx = b.p.x + (X - b.p.x) * u - at[0], gz = b.p.z + (Z - b.p.z) * u - at[1], g = hyp(gx, gz); gone = Math.max(gone, g - 1.1); over = Math.max(over, 0.35 - g); }
      const face = Math.abs(angDiff(at[4], p.way)) /* still turning by then */, cost = Math.abs(t - w) + (k === own ? 0 : 0.04) + Math.max(0, gone) * 0.8 + Math.max(0, over) * 0.5 + (turn > 1.2 ? 0.25 * Math.max(0, face - 0.6) : 0); if (cost < c0) { c0 = cost; T = t; f = k; tx = X; tz = Z; }
    });
    if (c0 > 1e8) { then(T); tx = at[0] + Math.sin(at[4]) * r0; tz = at[1] + Math.cos(at[4]) * r0; }
  }
  tx += ex; tz += ez; if (!m.cfg.free && !m.cfg.pitch.walls) { /* not over the line, unless a person insists on it */ const X = m.L2 - 0.3, Z = m.W2 - 0.3; if (Math.abs(p.z) < m.W2 && (!p.manual || Math.abs(uz) < 0.7 * us)) tz = clamp(tz, -Z, Z); if (Math.abs(p.x) < m.L2 && Math.abs(tz) > m.cfg.pitch.goalHalfW + 0.2 && (!p.manual || Math.abs(ux) < 0.7 * us)) tx = clamp(tx, -X, X); }
  const bx = tx - b.p.x, bz = tz - b.p.z, D = hyp(bx, bz) || 1e-3, v = D / T, k = (v + 0.5 * T * slowing(v, b.surface)) / D;
  b.v.x = bx * k; b.v.z = bz * k; b.v.y = 0; m.roll(); p.lf = p.tf; p.since = 0; p.nextTouch = T; p.tf = f; p.rush = !go; p.aim = p.way; p.s.touches++; m.lastTouch = p; m.stale(); m.ev('touch', p.team, { v: hyp(b.v.x, b.v.z) });
}
