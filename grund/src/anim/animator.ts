import { angDiff, clamp, damp, smooth } from '../core/math.ts';
import type { Clip, ClipSet } from './clips.ts';
import { catchUp, detour, frameOf, gaitsOf, type Gait, type Gaits } from './stride.ts';
import { BALL, BOOT, costOf, FEATURES, FPS, joints, LOWTIP, offBeat, predict, search, TIP, type Moves  } from './moves.ts';
import { qaxis, qbetween, qblend, qmul, qnorm, rotv, type F } from './quat.ts';

export interface RigDef { bones: string[]; parents: number[]; joints: Float32Array; /** how far hanging arms let the collarbones sink, radians */ drop?: number }
/** outline of the clothes in the rest pose, the way the left arm passes it (the right one sees the mirror image): how far they reach in DIRS directions (the first to the front, turning to the left) at evenly spaced heights. The trunk is seen from a point SIDE metres beyond its middle, the thigh from the middle of the body, so the way out is always past the outside */
export interface Girth { y: number; n: number; r: Float32Array; /** middle of the trunk, front to back */ z: Float32Array; ty: number; tn: number; leg: Float32Array; /** TIPS points on the skin of the left hand, then of the right one, seen from the wrist: hanging relaxed, and how far they move when it closes and when it spreads */ hand: Float32Array }
export const DIRS = 16, RING = 0.04, TIPS = 10, SIDE = 0.05;
export interface MoveState { speed: number; dir: number; turn: number; accF: number; accS: number; idle?: string; /** place in the world, for feet that stay where they are put */ at?: { x: number; z: number; h: number }; /** velocity now, velocity wanted, distance left, facing wanted: feeds motion matching */ plan?: { vx: number; vz: number; ux: number; uz: number; rem: number; want: number; low: boolean } }
/** a kick. Its recording is laid out around the ball: struck at (x, y, z), sent off along `dir`, with the hips (ox, oz) away from it. `run`: on the run only one leg and the upper body kick, the other leg runs on */
export interface KickState { x: number; y: number; z: number; dir: number; ox: number; oz: number; run: boolean }
/** the ball as it is met: where its centre is, seen from the player's place in the world, and the direction he faces for it */
export interface MeetState { x: number; y: number; z: number; dir: number }
export interface ActionState { kick?: KickState; /** header, chest, first touch, tackle: the body goes to where the ball will be */ meet?: MeetState; /** laid over running legs */ over?: boolean; clip: string; t: number; mirror?: boolean; upper?: boolean; rate?: number; out?: number; rootXZ?: boolean }

const NB = 21, HIPS = 0, SPINE = 1, CHEST = 2, NECK = 3, HEAD = 4;
export const L = { clav: 5, arm: 6, fore: 7, hand: 8, thigh: 9, shin: 10, foot: 11, toe: 12 }, Rr = { clav: 13, arm: 14, fore: 15, hand: 16, thigh: 17, shin: 18, foot: 19, toe: 20 };
export const MIRROR = [0, 1, 2, 3, 4, 13, 14, 15, 16, 17, 18, 19, 20, 5, 6, 7, 8, 9, 10, 11, 12];
const clipP = new Float32Array(NB * 3), clipG = new Float32Array(NB * 4), kq = new Float32Array(24);
const tq = new Float32Array(16), tv = new Float32Array(16), was = new Float32Array(8), acc = new Float32Array(NB * 4), pose2 = new Float32Array(NB * 4), root2 = new Float32Array(3), gq = new Float32Array(NB * 4), gs = new Float32Array(NB * 4), gr = new Float32Array(3), lq = new Float32Array(4);

/** room between cloth and the line through elbow, middle of the forearm and wrist, metres: arms may press loose cloth in a little. Room between cloth and skin of the hand; how far a hand turns at the wrist before the arm gives way */
const ROOM = [0.036, 0.033, 0.022], SKIN = 0.002, WRIST = 0.35, /** how fast an arm that gave way comes back, per second */ SLIDE = 16;
const tp = new Float32Array(9), pt = new Float32Array(3), fr = new Float32Array(60);
const saveQ = new Float32Array(NB * 4), full = (a: ActionState | null) => !!a && !a.upper && !a.kick?.run && !a.over, seg = (J: Float32Array, a: number, b: number) => Math.hypot(J[a * 3] - J[b * 3], J[a * 3 + 1] - J[b * 3 + 1], J[a * 3 + 2] - J[b * 3 + 2]);
/** actions in which the feet are not on the ground, or slide over it */
const LOOSE = new Set(['slide', 'divehigh', 'divemid', 'divelow', 'tumble', 'fallback', 'kneeslide', 'jump']);
/** actions in which a foot goes to the ball (left in the clip: -1), and height of the hips when the feet leave the ground */
const FOOT: Record<string, number> = { trap: 1, poke: 1, block: -1 }, AIR: Record<string, number> = { leap: 0.98, leap2: 0.98, leapflick: 0.98, gkhigh: 0.98 };
/** actions laid over running legs: seconds from the touch when they take over (a..b) and let go (c..d), share of the hips, of trunk and arms, and whether the leg takes part */
const LAY: Record<string, { a: number; b: number; c: number; d: number; hip: number; up: number; leg: boolean }> = {
  header: { a: -0.34, b: -0.14, c: 0.14, d: 0.44, hip: 0.35, up: 1, leg: false }, flick: { a: -0.34, b: -0.14, c: 0.14, d: 0.44, hip: 0.35, up: 1, leg: false }, chest: { a: -0.26, b: -0.06, c: 0.12, d: 0.42, hip: 0.35, up: 1, leg: false },
  thighup: { a: -0.22, b: -0.07, c: 0.05, d: 0.25, hip: 0.4, up: 0.8, leg: true }, trap: { a: -0.2, b: -0.05, c: 0.04, d: 0.2, hip: 0.35, up: 0.5, leg: true },
  poke: { a: -0.2, b: -0.05, c: 0.07, d: 0.3, hip: 0.5, up: 0.75, leg: true }, skill: { a: -0.18, b: -0.06, c: 0.06, d: 0.28, hip: 0.4, up: 0.8, leg: true } };
/** postures rather than actions: arms move there without haste */
const HINGES: [number, number, number, number][] = [[L.thigh, L.shin, L.foot, 0], [Rr.thigh, Rr.shin, Rr.foot, 0], [L.arm, L.fore, L.hand, 1], [Rr.arm, Rr.fore, Rr.hand, 1]];
const SOFT = new Set(['hips+', 'hips2+', 'hips3+', 'folded+']);
/** open (below 0) or closed hands during an action */
const PALM: Record<string, number> = { divehigh: -1, divemid: -1, divelow: -1, gkscoop: -0.9, gkhigh: -1, throwhold: -0.6, block: 0.3, leap2: 0.45, gkcatch: -0.9, gkhold: -0.55, gkthrow: -0.4, throwin: -0.6, tumble: -0.5, fallback: -0.6, slide: -0.45, plane: -0.7, armsup: -0.5, kneeslide: 0.9, clap: -0.35, wave: -0.6, point: 0.75, card: 0.6, despair: -0.2, header: 0.5, leap: 0.45 };
/** which feet carry weight in an action, read from the recording: low and at rest over the ground (bit 0 left, bit 1 right) */
const steps = new WeakMap<Clip, Uint8Array>();
function stepsOf(c: Clip, J: Float32Array, par: number[]): Uint8Array {
  let s = steps.get(c); if (s) return s; s = new Uint8Array(c.n); const P = new Float32Array(NB * 3), G = new Float32Array(NB * 4), T = new Float32Array(c.n * 6); let low = 9; for (let f = 0; f < c.n; f++) { joints(c.q, f * NB * 4, c.r, f * 3, J, par, P, G); for (let k = 0; k < 2; k++) for (let j = 0; j < 3; j++) T[f * 6 + k * 3 + j] = P[(k ? Rr.toe : L.toe) * 3 + j]; low = Math.min(low, P[L.toe * 3 + 1], P[Rr.toe * 3 + 1]); }
  for (let f = 0; f < c.n; f++) { const a = Math.max(0, f - 1) * 6, b = Math.min(c.n - 1, f + 1) * 6, dt = (((b - a) / 6) * c.dur) / Math.max(1, c.n - 1); for (let k = 0; k < 2; k++) { const o = k * 3; if (T[f * 6 + o + 1] - low < 0.055 && Math.hypot(T[b + o] - T[a + o], T[b + o + 2] - T[a + o + 2]) / dt < 1) s[f] |= 1 << k; } } steps.set(c, s); return s;
}
/** rotation vector that takes b to a: log(a * inverse(b)) */
function logDiff(o: F, oi: number, a: F, ai: number, b: F, bi: number) { const ax = a[ai], ay = a[ai + 1], az = a[ai + 2], aw = a[ai + 3], bx = -b[bi], by = -b[bi + 1], bz = -b[bi + 2], bw = b[bi + 3]; let x = aw * bx + ax * bw + ay * bz - az * by, y = aw * by - ax * bz + ay * bw + az * bx, z = aw * bz + ax * by - ay * bx + az * bw, w = aw * bw - ax * bx - ay * by - az * bz; if (w < 0) { x = -x; y = -y; z = -z; w = -w; } const s = Math.hypot(x, y, z), k = s < 1e-5 ? 2 : (2 * Math.atan2(s, w)) / s; o[oi] = x * k; o[oi + 1] = y * k; o[oi + 2] = z * k; }

/** figures that were set by eye next to photographs */
/** height a swinging foot keeps above the grass at any pace, and how briskly it gets there */
const CLEAR = 0.03, RISE = 75;
export const BODY = { /** share of the collarbone drop the body was built with */ drop: 1 };
/** Turns the simulation's velocity, facing and actions into a full skeleton pose. */
const AHEAD = { x: 0, y: 1.6, z: 9 };
export class Animator {
  rig: RigDef; clips: ClipSet; joints: Float32Array;
  q = new Float32Array(NB * 4); root = new Float32Array(3); G = new Float32Array(NB * 4); P = new Float32Array(NB * 3);
  mats = new Float32Array(NB * 16); phase = Math.random(); idleT = Math.random() * 5; scale = 1;
  /** movement library; without it the simple cycles are blended */ moves: Moves | null = null;
  private actW = 0; private lastAct = ''; private yaw = 0; private pitch = 0; private vyaw = 0; private vpitch = 0; private leanF = 0; private leanS = 0;
  // motion matching: library position, time to the next look-up, seconds spent still
  private pos = 0; private timer = 0; private still = 9; private fresh = true; private rate = 1; private standing = ''; private take = -1; private stay = 0; private habit = Math.random() * 97; private warp = 0; private want = new Float32Array(FEATURES); private wish = [0, 0, 0, 0, 0, 0]; private toes = new Float32Array(12);
  // what is left of the previous movement after a switch: rotation and speed per bone, fading like a spring
  private ox = new Float32Array(NB * 3 + 3); private ov = new Float32Array(NB * 3 + 3); private hl = 0; private out1 = new Float32Array(NB * 4 + 3); private out2 = new Float32Array(NB * 4 + 3); private age = 0;
  // planted feet (left, right): world spot, leftover offset, step progress
  private foot = [0, 1].map(() => ({ on: false, wait: false, x: 0, z: 0, yaw: 0, ox: 0, oz: 0, oy: 0, vx: 0, vz: 0, vy: 0, step: 0, fx: 0, fz: 0, dur: 0.2, rest: 0 })); private drop = 0; private lastAt = { x: 0, z: 0, h: 0 }; private hv = 0; private hw = 0;
  /** left and right hand: 1 loosely closed, 0 hanging relaxed, -1 spread; then how far each first finger points */ grip = new Float32Array(4); /** how far the left and right arm hang, for the shape of the shoulder */ down = [0, 0];
  /** how hard somebody breathes: 0 rested, 1 out of breath */ effort = 0; private air = Math.random() * 6;
  look: { x: number; y: number; z: number } | null = null;
  /** the ball at his feet: which foot plays it next (0 left, 1 right) or played it last, seconds until then (below 0) or since then (above 0), where its middle is at that moment, seen from where his hips are then, how much of it to show, and whether the legs have to put in a quick step for it */
  tap: { f: number; t: number; x: number; y: number; z: number; w: number; rush?: boolean } | null = null; /** a ball on the ground close to him, model space: boots stay out of it */ dodge: { x: number; y: number; z: number } | null = null; private hurried = false; private pace = 0; private tapO = new Float32Array(6); private tapD = new Float32Array(3);
  hands: { x: number; y: number; z: number; w: number } | null = null; /** clothes that arms must not sink into, and whether anybody is near enough to see it */ girth: Girth | null = null; near = true;
  constructor(rig: RigDef, clips: ClipSet, joints = rig.joints) { this.rig = rig; this.clips = clips; this.joints = joints; for (let i = 0; i < NB; i++) this.q[i * 4 + 3] = 1; this.idleT = Math.random() * 5; }

  private sample(c: Clip, phase: number, out: F, oroot: F) { // phase 0..1 for loops, 0..1 clamped for actions
    const n = c.n, f = c.loop ? (((phase % 1) + 1) % 1) * n : clamp(phase, 0, 1) * (n - 1); const a = Math.floor(f) % n, b = c.loop ? (a + 1) % n : Math.min(a + 1, n - 1), t = f - Math.floor(f), A = a * NB * 4, B = b * NB * 4;
    for (let i = 0; i < NB * 4; i += 4) {
      const q = c.q, d = q[A + i] * q[B + i] + q[A + i + 1] * q[B + i + 1] + q[A + i + 2] * q[B + i + 2] + q[A + i + 3] * q[B + i + 3], s = d < 0 ? -t : t, u = 1 - t;
      out[i] = q[A + i] * u + q[B + i] * s; out[i + 1] = q[A + i + 1] * u + q[B + i + 1] * s; out[i + 2] = q[A + i + 2] * u + q[B + i + 2] * s; out[i + 3] = q[A + i + 3] * u + q[B + i + 3] * s;
    }
    for (let i = 0; i < 3; i++) oroot[i] = c.r[a * 3 + i] * (1 - t) + c.r[b * 3 + i] * t;
  }
  private wsum = 0; private rsum = new Float32Array(3);
  private add(c: Clip, phase: number, w: number) {
    if (w < 0.004) return; this.sample(c, phase, pose2, root2);
    for (let i = 0; i < NB * 4; i += 4) { const d = acc[i] * pose2[i] + acc[i + 1] * pose2[i + 1] + acc[i + 2] * pose2[i + 2] + acc[i + 3] * pose2[i + 3], s = d < 0 ? -w : w; acc[i] += pose2[i] * s; acc[i + 1] += pose2[i + 1] * s; acc[i + 2] += pose2[i + 2] * s; acc[i + 3] += pose2[i + 3] * s; }
    for (let i = 0; i < 3; i++) this.rsum[i] += root2[i] * w; this.wsum += w;
  }
  /** heading the body really shows: people cannot spin on the spot like a compass needle */
  turnTo(h: number, dt: number, quick: boolean, half = quick ? 0.045 : 0.085) { if (this.fresh || (Math.abs(angDiff(this.hv, h)) > 2.9 && half < 0.09)) { this.hv = h; this.hw = 0; return h; } const y = (0.6931 * 2) / half, x = angDiff(h, this.hv), j = this.hw + x * y, e = Math.exp(-y * dt); this.hv = h + e * (x + j * dt); this.hw = e * (this.hw - j * y * dt); if (this.hv > Math.PI) this.hv -= 2 * Math.PI; else if (this.hv < -Math.PI) this.hv += 2 * Math.PI; return this.hv; }
  /** forget the past (after a cut or a substitution) */
  reset() { this.fresh = true; }
  /** how fast he is turning right now, radians per second */ get spin() { return this.hw; }

  /** what every kind of movement costs this player: his favourite walk and jog are free */
  private pay: Float32Array | null = null; private liking: Float32Array | null = null;
  private tastes(low: boolean, slow: boolean) {
    const M = this.moves!; if (!this.pay || this.pay.length !== M.tags.length) { this.pay = new Float32Array(M.tags.length); this.liking = new Float32Array(M.tags.length); for (const g of ['walk', 'jog']) { const all = M.tags.map((t, i) => [t, i] as const).filter(([t]) => t.startsWith(g)), fav = Math.floor((((Math.sin(this.habit * (g === 'jog' ? 3.1 : 1.7)) * 1e4) % 1) + 1) % 1 * all.length); all.forEach(([, i], k) => { this.liking![i] = k === fav ? 0 : 0.12; }); } }
    const p = this.pay, l = this.liking!; for (let i = 0; i < p.length; i++) p[i] = (low ? 0.7 : 0) + l[i]; p[1] = low ? 0 : slow ? 0.7 : 0.35; return p;
  }
  /** locomotion without the library: speed blend along each direction, all cycles share one phase */
  private cycles(dt: number, m: MoveState) {
    const C = this.clips; acc.fill(0); this.wsum = 0; this.rsum.fill(0); const sp = m.speed / this.scale, fwd = Math.cos(m.dir), side = Math.sin(m.dir); // dir>0: moving to the player's left (+x)
    const mv = smooth(0.12, 0.75, sp); const idle = C[m.idle ?? 'idle'] ?? C.idle;
    if (mv < 1) this.add(idle, this.idleT / idle.dur, 1 - mv);
    if (mv > 0) {
      let wf = Math.max(0, fwd), wb = Math.max(0, -fwd), ws = Math.abs(side); const s = wf + wb + ws; wf = wf ** 1.3; ws = ws ** 1.3 * (sp > 4.6 ? 0.35 : 1); wb = wb ** 1.3; const n = wf + wb + ws || s;
      const g: [Clip, number][] = []; let stride = 0;
      const seq = [C.walk, C.jog, C.run, C.sprint]; let i = 0; while (i < 2 && sp > seq[i + 1].speed) i++; const a = seq[i], b = seq[i + 1], t = clamp((sp - a.speed) / (b.speed - a.speed), 0, 1);
      g.push([a, (wf / n) * (1 - t)], [b, (wf / n) * t]); const sf = a.stride * (1 - t) + b.stride * t, slow = sp < a.speed ? 0.45 + 0.55 * (sp / a.speed) : 1; stride += (wf / n) * sf * slow;
      if (wb > 0) { g.push([C.back, wb / n]); stride += (wb / n) * clamp(0.8 + sp * 0.25, 0.8, 1.7); }
      if (ws > 0) { const l = side > 0 === C.sideL.dir > 0 ? '' : '~', d = side > 0 === C.shuffL.dir > 0 ? '' : '~', k = smooth(1, 2.6, sp); g.push([C['sideL' + l], (ws / n) * k], [C['shuffL' + d], (ws / n) * (1 - k)]); stride += (ws / n) * clamp(0.75 + sp * 0.24, 0.8, 1.6); }
      this.phase = (this.phase + (sp * dt) / Math.max(0.4, stride)) % 1;
      for (const [c, w] of g) this.add(c, c.name.endsWith('~') ? this.phase + 0.5 : this.phase, w * mv);
    }
    for (let i = 0; i < NB; i++) qnorm(acc, i * 4); this.q.set(acc); for (let i = 0; i < 3; i++) this.root[i] = this.rsum[i] / this.wsum; this.root[0] *= 0.6; this.root[2] *= 0.6;
  }

  /** picks the library moment that continues this pose towards where the player is going; true when it jumped */
  private match(dt: number, m: MoveState, busy: boolean, kick: ActionState | null): boolean {
    const M = this.moves!, p = m.plan!, h = m.at!.h, S = this.scale, cs = Math.cos(h), sn = Math.sin(h), Q = this.want; const lx = (x: number, z: number) => (x * cs - z * sn) / S, lz = (x: number, z: number) => (x * sn + z * cs) / S;
    /* players change their mind ten times a second; legs do not */ const w = this.wish, ka = this.fresh ? 1 : 1 - Math.exp(-dt / 0.05), kb = this.fresh ? 1 : 1 - Math.exp(-dt / 0.09); w[0] += (p.vx - w[0]) * ka; w[1] += (p.vz - w[1]) * ka; w[2] += (p.ux - w[2]) * kb; w[3] += (p.uz - w[3]) * kb; w[4] = this.fresh ? p.want : w[4] + angDiff(w[4], p.want) * kb; w[5] += (Math.min(p.rem, 30) - w[5]) * kb; if (this.fresh) w[5] = Math.min(p.rem, 30); const top = 9.1, cut = Math.min(1, (top * S) / Math.max(1, Math.hypot(w[0], w[1]))), cuU = Math.min(1, (top * S) / Math.max(1, Math.hypot(w[2], w[3])));
    const vx = lx(w[0], w[1]) * cut, vz = lz(w[0], w[1]) * cut, ux = lx(w[2], w[3]) * cuU, uz = lz(w[2], w[3]) * cuU, sp = Math.hypot(vx, vz), us = w[5] < 0.2 ? 0 : Math.hypot(ux, uz); this.still = sp < 0.22 && us < 0.2 ? this.still + dt : 0; let i = Math.floor(this.pos), jumped = false;
    const db = Math.hypot(M.v[i * 3], M.v[i * 3 + 1]), kind = M.stand[m.idle ?? 'idle'] ? (m.idle ?? 'idle') : 'idle';
    if (this.still > 0 && (this.fresh || this.still > 0.3 || db < 0.12 || (this.standing && this.standing !== kind))) {
      if (this.standing !== kind || (this.stay -= dt) < 0) { // stand still in the pose whose feet are closest to where they are; everybody has favourites, and shifts his weight now and then
        let best = 1e9, at = 0, tk = 0; const T = this.toes, L_ = M.stand[kind], again = this.standing === kind && L_.length > 2; for (const [o, n, v] of L_) { if (again && v === this.take) continue; const like = ((Math.sin(this.habit + v * 12.9898) * 43758.5453) % 1 + 1) % 1, own = (this.fresh || again ? 0.25 : 0.035) * like + Math.random() * (again ? 0.12 : 0.01); for (let k = 0; k < n; k += 5) { const f = (o + k) * FEATURES, g = this.over(f); let s = own; if (!this.fresh) for (const j of [0, 2, 3, 5]) if (!this.sT || +(j > 2) !== this.sF) s += (M.f[f + j] / M.w[j] + g[j % 3 ? 1 : 0] - T[j]) ** 2; s += Math.random() * 0.004; if (s < best) { best = s; at = o + k; tk = v; } } } { const g = this.over(at * FEATURES); this.sx = this.fresh ? 0 : g[0]; this.sz = this.fresh ? 0 : g[1]; } this.pos = at + Math.random() * 0.9; this.ease = this.standing ? 0.3 : 0.16; this.standing = kind; this.cyc = false; this.take = tk; this.stay = 7 + Math.random() * 13; jumped = true; }
      this.rate = 1; this.warp = damp(this.warp, 0, 8, dt);
    } else {
      this.timer -= dt; const end = (!this.cyc && M.left[i] < 5) || !!this.standing, due = kick ? this.clips[kick.clip].key - kick.t : 9, start = !!kick && !this.kicking; this.kicking = !!kick; if (kick && !start && due > -0.14) this.timer = 0.03; /* his last steps before the strike are settled */ const tp = this.tap, hurry = !kick && !!tp && tp.t < -0.03 && tp.t > -0.45 /* the step that plays the ball is settled early on, within what legs can still adjust */, slack = tp ? 0.07 + 0.22 * Math.max(0, -tp.t - 0.1) : 1, quick = hurry && !!tp!.rush && !this.hurried; this.hurried = hurry && !!tp!.rush; if (this.timer <= 0 || end || busy || start || quick) {
        this.timer = 0.1 + Math.random() * 0.03; for (let j = 0; j < 12; j++) Q[j] = this.toes[j] * M.w[j]; Q[12] = vx; Q[13] = vz; const dh = angDiff(h, w[4]), w0 = this.hw, face = (t: number) => { const e = Math.exp(-t / 0.16); return dh * (1 - e) + w0 * 0.05 * e; }; predict(vx, vz, ux, uz, p.rem > 90 ? 99 : w[5] / S, face, Q); for (let j = 12; j < FEATURES; j++) Q[j] *= M.w[j];
        const pay = this.tastes(!!p.low, Math.abs(vx) < 1.4), n = Math.round(Math.max(0, due) * FPS), beat = kick && due > -0.05 ? (j: number) => 5 * offBeat(M, j, n, !kick.mirror) : hurry ? (j: number) => { const e = (M.meet[j * 6 + tp!.f * 3] / FPS + tp!.t) / slack; return Math.min(3, 0.8 * e * e); } : undefined, road = sp > 0.75 && Math.abs(Math.atan2(vx, vz)) < 0.9 ? detour(M, Q, vx, vz, ux, uz, p.rem > 90 ? 99 : w[5] / S) + (p.low ? 0.8 : 0) + (us < 0.5 ? 0.6 : 0) : 1e9, none = this.standing || busy || this.fresh; if (road < 1e8) for (const g of this.own().all) pay[g.tag] = 9; /* the steady cycles themselves belong to the stride */ const cur = none ? 1e9 : this.cyc ? road + (beat ? beat(i) : 0) : !M.ok[i] ? 1e9 : costOf(M, i, Q, pay) + (beat ? beat(i) : 0); let [at, c] = search(M, Q, pay, cur >= 1e8 ? 1e9 : this.cyc ? cur * 0.6 - 0.35 : cur * 0.6 - 0.15, -1, beat);
        if (road < 1e8 && (!this.cyc || none)) { /* does a steady stride do it? */ const g = this.gaitFor(sp), [u, e] = catchUp(M, g, Q, beat), s = road + e - 0.2; if (s < (at >= 0 ? c + 0.1 : 1e9) && s < cur * 0.9) { this.cyc = true; this.ph = u; this.gv = Math.hypot(w[0], w[1]) / S; this.walking = this.gv < 1.9; this.wk = +this.walking; jumped = true; this.standing = ''; this.cost = s; at = -1; } }
        if (at >= 0 && (cur === 1e9 || this.cyc || Math.abs(at - i) > 3)) { this.pos = at; this.cyc = false; jumped = true; this.standing = ''; this.cost = c; } else if (!jumped) this.cost = cur;
      }
      if (this.cyc) { this.flow(jumped ? 0 : dt, Math.hypot(w[0], w[1]) / S, hurry ? tp! : null); this.warp = damp(this.warp, sp > 0.6 ? clamp(Math.atan2(vx, vz), -0.7, 0.7) : 0, 12, dt); return jumped; }
      const j = Math.floor(this.pos), dv = Math.hypot(M.v[j * 3], M.v[j * 3 + 1]); this.rate = damp(this.rate, dv > 0.4 && sp > 0.3 ? clamp(Math.hypot(w[0], w[1]) / S / dv, 0.72, 1.3) : 1, jumped ? 1e3 : 14, dt);
      const off = dv > 0.7 && sp > 0.6 ? clamp(angDiff(Math.atan2(M.v[j * 3], M.v[j * 3 + 1]), Math.atan2(vx, vz)), -0.7, 0.7) : 0; this.warp = damp(this.warp, off, 12, dt);
    }
    if (!jumped) this.pos = this.ahead(this.pos, dt * FPS * this.rate); return jumped;
  }
  private kicking = false;
  /** a steady stride instead of a captured piece: the point of the stride (0 the left boot lands), its speed, strides per second, which cycles make it up */
  private cyc = false; private ph = 0; private gv = 0; private hop = 1; private walking = false; private wk = 0; private mix: [Gait, number][] = []; private mine: { walk: Gait; runs: Gait[]; all: Gait[] } | null = null; private duty = [0.3, 0.3];
  private own() { if (this.mine) return this.mine; const M = this.moves! as Moves & { gaits?: Gaits }, G = (M.gaits ??= gaitsOf(M)), u = (n: number) => ((Math.sin(this.habit * n) * 43758.5453) % 1 + 1) % 1, jog = G.jogs[Math.floor(u(3.1) * G.jogs.length)]; return (this.mine = { walk: G.walks[Math.floor(u(5.7) * G.walks.length)], runs: [...G.slow, jog, ...G.fast], all: [...G.walks, ...G.slow, ...G.jogs, ...G.fast] }); }
  private gaitFor(v: number) { const m = this.own(); if (v < 1.9) return m.walk; let b = m.runs[0]; for (const g of m.runs) if (Math.abs(g.v - v) < Math.abs(b.v - v)) b = g; return b; }
  /** one moment further in the stride at this speed; a boot that is about to play the ball comes a little sooner or later */
  private flow(dt: number, v: number, tp: { t: number; f: number } | null) {
    const M = this.moves!, { walk, runs } = this.own(), X = this.mix; this.gv = damp(this.gv, v, 14, dt); v = Math.max(0.5, this.gv); if (this.walking ? v > 2.05 : v < 1.7) this.walking = !this.walking; this.wk = clamp(this.wk + (this.walking ? dt : -dt) / 0.28, 0, 1); const s = smooth(0, 1, this.wk);
    let k = 1; while (k < runs.length - 1 && runs[k].v < v) k++; const a = runs[k - 1], b = runs[k], t = clamp((v - a.v) / (b.v - a.v), 0, 1); X.length = 0; if (s > 0.001) X.push([walk, s]); if (s < 0.999) { if (t < 0.999) X.push([a, (1 - s) * (1 - t)]); if (t > 0.001) X.push([b, (1 - s) * t]); }
    let len = 0, top = X[0]; this.duty[0] = this.duty[1] = 0; for (const e of X) { const g = e[0]; len += e[1] * g.len * (g === walk || v < runs[0].v ? Math.sqrt(v / g.v) : 1); this.duty[0] += g.dl * e[1]; this.duty[1] += g.dr * e[1]; if (e[1] > top[1]) top = e; }
    this.hop = v / len; this.rate = (this.hop * top[0].lap) / FPS; if (tp) { const u = M.meet[Math.floor(frameOf(top[0], this.ph)) * 6 + tp.f * 3] / (FPS * this.rate), q = -tp.t; if (Math.abs(u - q) < 0.16 && u > 0) { const f = clamp(u / Math.max(0.03, q), 0.76, 1.3); this.hop *= f; this.rate *= f; } }
    this.ph = (this.ph + this.hop * dt) % 1; this.pos = frameOf(top[0], this.ph);
  }
  private strideAt(ph: number, out: F, oroot: F) { ph %= 1; const X = this.mix; if (X.length === 1) { this.library(frameOf(X[0][0], ph), out, oroot); return; } let r0 = 0, r1 = 0, r2 = 0; for (let n = 0; n < X.length; n++) { const [g, w] = X[n]; this.library(frameOf(g, ph), gq, gr); r0 += gr[0] * w; r1 += gr[1] * w; r2 += gr[2] * w; for (let i = 0; i < NB * 4; i += 4) { if (!n) { for (let j = 0; j < 4; j++) gs[i + j] = gq[i + j] * w; continue; } const s = gs[i] * gq[i] + gs[i + 1] * gq[i + 1] + gs[i + 2] * gq[i + 2] + gs[i + 3] * gq[i + 3] < 0 ? -w : w; for (let j = 0; j < 4; j++) gs[i + j] += gq[i + j] * s; } } out.set(gs); for (let i = 0; i < NB; i++) qnorm(out, i * 4); oroot[0] = r0; oroot[1] = r1; oroot[2] = r2; }
  /** a sole on the resting ball (which foot, and the ball in model space): the weight goes over the other leg first */ sole: { f: number; x: number; y: number; z: number } | null = null; private sT = 0; private sF = 0; private sB = [0, 0, 0]; private sW = 0; private shX = 0; private shZ = 0;
  private overBall(dt: number, at: { x: number; z: number }, cs: number, sn: number, calm: boolean) {
    const u = this.sole, up = !!u && !this.fresh && (!this.sT || this.sF === u.f); this.sT = clamp(this.sT + (up ? dt / 0.85 : calm ? -dt / 0.75 : -dt / 0.2), 0, 1); if (up) { this.sF = u!.f; this.sB[0] = u!.x; this.sB[1] = u!.y; this.sB[2] = u!.z; } this.shX = this.shZ = 0; this.sW = damp(this.sW, smooth(0, 0.6, this.sT), calm ? 60 : 11, dt); const w = this.sW; if (w < 0.002) { this.sW = 0; return; }
    const o = this.foot[1 - this.sF], S = this.scale, x = ((o.x - at.x) * cs - (o.z - at.z) * sn) / S, z = ((o.x - at.x) * sn + (o.z - at.z) * cs) / S; this.shX = clamp(x - (this.sF ? 0.05 : -0.05) - this.P[0], -0.13, 0.13) * w; this.shZ = clamp(z - 0.15 - this.P[2], -0.1, 0.1) * w; const k = this.sF ? L : Rr, P = this.P, h = k.thigh * 3, a = k.foot * 3, X = P[h] - P[a], Z = P[h + 2] - P[a + 2], Y = P[h + 1] - P[a + 1];
    this.root[0] += this.shX; this.root[2] += this.shZ; /* the leg he stands on stays as long as it was */ this.root[1] += clamp(Math.sqrt(Math.max(0.01, X * X + Y * Y + Z * Z - (X + this.shX) ** 2 - (Z + this.shZ) ** 2)) - Y, -0.03, 0.03); this.fk();
  }
  /** the ankle of that foot: forefoot on top of the ball, toes a little up, reached from above */
  private onTop(goal: F) {
    const t = this.sT, K = this.sF ? Rr : L, P = this.P, J = this.joints, B = this.sB, h = K.thigh * 3, g = clamp(Math.atan2(B[0] - P[h], B[2] - P[h + 2]), -0.6, 0.6), p = 0.3, c = Math.cos(p), s = Math.sin(p), dx = Math.sin(g), dz = Math.cos(g), a = K.foot * 3, b = K.toe * 3, n = BALL / this.scale + J[a + 1], l = Math.hypot(J[b] - J[a], J[b + 2] - J[a + 2]) - 0.01, u = smooth(0.2, 0.97, t), v = smooth(0.06, 0.8, t) ** 2 /* a straight leg starts to fold gently */, i = this.sF * 3;
    goal[i] += (B[0] - dx * (n * s + l * c) - goal[i]) * u; goal[i + 2] += (B[2] - dz * (n * s + l * c) - goal[i + 2]) * u; goal[i + 1] += (B[1] + n * c - l * s - goal[i + 1]) * v + 0.05 * Math.sin(Math.PI * smooth(0.25, 1, t)) ** 2;
    const G = this.G, f = K.foot * 4, r = Math.atan2(J[b] - J[a], J[b + 2] - J[a + 2]); qaxis(tq, 0, 0, 1, 0, g); qaxis(tq, 4, 1, 0, 0, -p); qmul(tq, 8, tq, 0, tq, 4); qaxis(tq, 0, 0, 1, 0, -r); qmul(tq, 4, tq, 8, tq, 0); for (let k = 0; k < 4; k++) tq[8 + k] = G[f + k]; qblend(tq, 8, tq, 4, v); tq[0] = -G[f]; tq[1] = -G[f + 1]; tq[2] = -G[f + 2]; tq[3] = G[f + 3]; qmul(tq, 4, tq, 8, tq, 0); qnorm(tq, 4); this.preRotate(K.foot, tq, 4); this.fk(K.foot);
  }
  /** whoever takes up another stance does it over his own feet: where the body of that pose has to be (metres, to the left and ahead) so that its feet are where his are now */ private sx = 0; private sz = 0; private ov2 = [0, 0];
  private over(f: number) { const M = this.moves!, T = this.toes, o = this.ov2, l = this.sT && !this.sF ? 0 : this.sT ? 1 : 0.5 /* the foot on the ball does not count */, r = 1 - l, x = T[0] * l + T[3] * r - (M.f[f] / M.w[0]) * l - (M.f[f + 3] / M.w[3]) * r, z = T[2] * l + T[5] * r - (M.f[f + 2] / M.w[2]) * l - (M.f[f + 5] / M.w[5]) * r, d = Math.hypot(x, z), k = d > 0.16 ? 0.16 / d : 1; o[0] = x * k; o[1] = z * k; return o; }
  /** how badly the chosen moment fits (for tuning) */ cost = 0; /** half-life of the change into the way of standing */ private ease = 0.16;
  private ahead(p: number, d: number) { const M = this.moves!; let i = Math.floor(p), t = p - i + d; while (t >= 1) { const n = M.next[i]; if (n < 0) return i + 0.999; i = n; t--; } return i + t; }
  /** library pose between frames, on a smooth curve through four of them */
  private library(p: number, out: F, oroot: F) {
    const M = this.moves!, i = Math.floor(p), t = p - i, b = M.next[i] < 0 ? i : M.next[i], c = M.next[b] < 0 ? b : M.next[b], a = M.prev[i], q = M.q, A = a * NB * 4, I = i * NB * 4, B = b * NB * 4, Cc = c * NB * 4, t2 = t * t, t3 = t2 * t, w0 = 0.5 * (-t + 2 * t2 - t3), w1 = 0.5 * (2 - 5 * t2 + 3 * t3), w2 = 0.5 * (t + 4 * t2 - 3 * t3), w3 = 0.5 * (-t2 + t3);
    for (let k = 0; k < NB * 4; k += 4) { const x = q[I + k], y = q[I + k + 1], z = q[I + k + 2], w = q[I + k + 3]; const s0 = x * q[A + k] + y * q[A + k + 1] + z * q[A + k + 2] + w * q[A + k + 3] < 0 ? -w0 : w0, s2 = x * q[B + k] + y * q[B + k + 1] + z * q[B + k + 2] + w * q[B + k + 3] < 0 ? -w2 : w2, s3 = x * q[Cc + k] + y * q[Cc + k + 1] + z * q[Cc + k + 2] + w * q[Cc + k + 3] < 0 ? -w3 : w3; for (let j = 0; j < 4; j++) out[k + j] = q[A + k + j] * s0 + q[I + k + j] * w1 + q[B + k + j] * s2 + q[Cc + k + j] * s3; qnorm(out, k); }
    for (let j = 0; j < 3; j++) oroot[j] = M.r[a * 3 + j] * w0 + M.r[i * 3 + j] * w1 + M.r[b * 3 + j] * w2 + M.r[c * 3 + j] * w3;
  }
  /** the movement on its own plus the action on top, `d` seconds from now, before anything is smoothed */
  private compose(act: ActionState | null, d: number, lib: boolean) {
    if (lib) { if (this.cyc) this.strideAt(this.ph + this.hop * d, this.q, this.root); else this.library(d ? this.ahead(this.pos, d * FPS * this.rate) : this.pos, this.q, this.root); if (this.standing) { this.root[0] += this.sx; this.root[2] += this.sz; } } else if (d) return;
    if (!act) return; const c = this.clips[act.clip + (act.mirror ? '~' : '')], t = act.t + d; this.sample(c, c.loop ? t / c.dur : t / c.dur, pose2, root2); if (act.kick) { this.strikeOf(act.kick, c, t - c.key); return; } if (act.meet || act.over) { this.meetOf(act, c, t - c.key); return; }
    for (let b = 0; b < NB; b++) { const lower = b === HIPS || (b >= L.thigh && b <= L.toe) || b >= Rr.thigh; if (act.upper && lower) continue; if (act.upper && b === SPINE) qblend(this.q, b * 4, pose2, b * 4, 0.6); else for (let j = 0; j < 4; j++) this.q[b * 4 + j] = pose2[b * 4 + j]; qnorm(this.q, b * 4); }
    if (!act.upper) { const xz = act.rootXZ || c.loop || c.xz ? 1 : 0; this.root[1] = root2[1]; this.root[0] = root2[0] * xz; this.root[2] = root2[2] * xz; }
  }

  /** lays the sampled kick `tau` seconds from the strike over the body: all of it from a stand or a slow run-up, else the kicking leg, the trunk and the arms */
  private strikeOf(k: KickState, c: Clip, tau: number) {
    const q = this.q, y = angDiff(this.face, k.dir), right = !c.name.endsWith('~'), K = right ? Rr : L, O = right ? L : Rr, f0 = Math.round((c.key / c.dur) * (c.n - 1)) * 3, S = this.scale, cf = Math.cos(this.face), sf = Math.sin(this.face), cy = Math.cos(y), sy = Math.sin(y);
    qaxis(kq, 0, 0, 1, 0, y); qmul(kq, 4, kq, 0, pose2, 0); // hips of the recording, seen from this player
    // the hips of the recording lean away from the ball: how far they are from where the simulation has them
    const hx = (k.ox * cf - k.oz * sf) / S + c.r[f0] * cy + c.r[f0 + 2] * sy, hz = (k.ox * sf + k.oz * cf) / S - c.r[f0] * sy + c.r[f0 + 2] * cy, we = smooth(-0.3, 0, tau) * (1 - smooth(0.1, 0.5, tau)), hl = Math.hypot(hx, hz), cut = hl > 0.3 ? 0.3 / hl : 1;
    if (!k.run) {
      for (let i = 0; i < NB * 4; i++) q[i] = pose2[i]; for (let b = 0; b < NB; b++) qnorm(q, b * 4); { /* he may not have turned all the way yet: the leg still swings straight at the target */ const u = smooth(-0.2, -0.06, tau) * (1 - smooth(0.1, 0.3, tau)); kq[12] = -q[0]; kq[13] = -q[1]; kq[14] = -q[2]; kq[15] = q[3]; qmul(kq, 16, kq, 12, kq, 4); qmul(kq, 20, kq, 16, q, K.thigh * 4); qnorm(kq, 20); qblend(q, K.thigh * 4, kq, 20, u); } this.root[0] = hx * cut * we; this.root[2] = hz * cut * we; this.root[1] = root2[1]; return;
    }
    const w = smooth(-0.25, -0.1, tau) * (1 - smooth(0.14, 0.34, tau)); if (w < 1e-3) return; this.root[0] += hx * cut * we * 0.8; this.root[2] += hz * cut * we * 0.8; this.root[1] += (root2[1] - this.root[1]) * w * 0.55;
    for (let j = 0; j < 4; j++) kq[8 + j] = q[j]; /* hips of the run */ qblend(q, 0, kq, 4, smooth(-0.26, 0, tau) * (1 - smooth(0.08, 0.34, tau)) * 0.45); kq[12] = -q[0]; kq[13] = -q[1]; kq[14] = -q[2]; kq[15] = q[3]; qmul(kq, 16, kq, 12, kq, 8); // what the legs need to stay as they are in the world
    qmul(kq, 20, kq, 16, q, O.thigh * 4); q.set(kq.subarray(20, 24), O.thigh * 4); qmul(kq, 20, kq, 16, q, K.thigh * 4); q.set(kq.subarray(20, 24), K.thigh * 4); qmul(kq, 16, kq, 12, kq, 4); qmul(kq, 20, kq, 16, pose2, K.thigh * 4); qnorm(kq, 20); qblend(q, K.thigh * 4, kq, 20, w);
    for (const b of [K.shin, K.foot, K.toe]) qblend(q, b * 4, pose2, b * 4, w); for (const b of [SPINE, CHEST]) qblend(q, b * 4, pose2, b * 4, w * 0.8); for (const s of [L, Rr]) for (const b of [s.clav, s.arm, s.fore, s.hand]) qblend(q, b * 4, pose2, b * 4, w * 0.75); qblend(q, NECK * 4, pose2, NECK * 4, w * 0.5); qblend(q, HEAD * 4, pose2, HEAD * 4, w * 0.5);
  }
  /** an action that meets the ball `tau` seconds from now: hips, trunk and leap are set so that forehead, chest, thigh or hands arrive where it will be. On the run the legs run on below */
  private meetOf(act: ActionState, c: Clip, tau: number) {
    const q = this.q, S = this.scale, b = act.meet, f0 = Math.round((c.key / c.dur) * (c.n - 1)) * 3, we = smooth(-0.34, 0, tau) * (1 - smooth(0.06, 0.44, tau)), cf = Math.cos(this.face), sf = Math.sin(this.face), y = b && act.over ? clamp(angDiff(this.face, b.dir), -0.8, 0.8) : 0, cy = Math.cos(y), sy = Math.sin(y), up = AIR[act.clip];
    let ky = c.r[f0 + 1], ry = root2[1], dx = 0, dy = 0, dz = 0;
    if (b && c.at) {
      const x = (b.x * cf - b.z * sf) / S, z = (b.x * sf + b.z * cf) / S, h = b.y / S, arm = c.at[1] - ky; // how far above the hips he meets it
      if (up) { const k = clamp((h - arm - up) / (ky - up), 0.1, 1.9); if (ry > up) ry = up + (ry - up) * k; ky = up + (ky - up) * k; }
      dx = clamp(x - c.at[0] * cy - c.at[2] * sy, -0.28, 0.28) * we; dz = clamp(z + c.at[0] * sy - c.at[2] * cy, -0.28, 0.28) * we; if (!FOOT[act.clip] && act.clip !== 'thighup') dy = clamp(h - arm - ky, -0.22, up ? 0.06 : 0.03) * we;
    }
    if (!act.over) { for (let i = 0; i < NB * 4; i++) q[i] = pose2[i]; for (let i = 0; i < NB; i++) qnorm(q, i * 4); this.root[0] = root2[0] + dx; this.root[1] = ry + dy; this.root[2] = root2[2] + dz; return; }
    const l = LAY[act.clip]; if (!l) return; const w = smooth(l.a, l.b, tau) * (1 - smooth(l.c, l.d, tau)), K = act.mirror ? L : Rr; if (w < 1e-3) return;
    this.root[0] += clamp(root2[0] * cy + root2[2] * sy + dx - this.root[0], -0.28, 0.28) * w; this.root[2] += clamp(root2[2] * cy - root2[0] * sy + dz - this.root[2], -0.28, 0.28) * w; this.root[1] += (ry + dy - this.root[1]) * w * 0.75;
    qaxis(kq, 0, 0, 1, 0, y); qmul(kq, 4, kq, 0, pose2, 0); for (let j = 0; j < 4; j++) kq[8 + j] = q[j]; qblend(q, 0, kq, 4, w * l.hip); kq[12] = -q[0]; kq[13] = -q[1]; kq[14] = -q[2]; kq[15] = q[3]; // hips of the action, hips of the run, and back from the mixture
    qmul(kq, 16, kq, 12, kq, 8); for (const s of [L, Rr]) { qmul(kq, 20, kq, 16, q, s.thigh * 4); q.set(kq.subarray(20, 24), s.thigh * 4); } qmul(kq, 16, kq, 12, kq, 4);
    const put = (bone: number, k: number) => { qmul(kq, 20, kq, 16, pose2, bone * 4); qnorm(kq, 20); qblend(q, bone * 4, kq, 20, k); }; put(SPINE, w * l.up); if (l.leg) { put(K.thigh, w); for (const i of [K.shin, K.foot, K.toe]) qblend(q, i * 4, pose2, i * 4, w); }
    for (const i of [CHEST, NECK, HEAD, L.clav, L.arm, L.fore, L.hand, Rr.clav, Rr.arm, Rr.fore, Rr.hand]) qblend(q, i * 4, pose2, i * 4, w * l.up);
  }
  /** the last of it: the foot itself goes to the ball */
  private touchBall(act: ActionState) {
    const s = FOOT[act.clip], b = act.meet; if (!s || !b) return; const c = this.clips[act.clip + (act.mirror ? '~' : '')], tau = act.t - c.key, w = smooth(-0.13, -0.02, tau) * (1 - smooth(0.04, 0.17, tau)); if (w < 0.01 || !c.at) return;
    const S = this.scale, cf = Math.cos(this.face), sf = Math.sin(this.face), y = act.over ? clamp(angDiff(this.face, b.dir), -0.8, 0.8) : 0, cy = Math.cos(y), sy = Math.sin(y), K = s > 0 === !!act.mirror ? L : Rr, a = K.foot * 3, x = (b.x * cf - b.z * sf) / S, z = (b.x * sf + b.z * cf) / S; if (Math.hypot(x, z) > 1.9) return;
    this.sample(c, act.t / c.dur, pose2, root2); joints(pose2, 0, root2, 0, this.joints, this.rig.parents, clipP, clipG); const ex = clipP[a] - c.at[0], ez = clipP[a + 2] - c.at[2]; this.limb(K.thigh, K.shin, K.foot, x + ex * cy + ez * sy, Math.max(0.07, clipP[a + 1] + clamp(b.y / S - c.at[1], 0, 0.6)), z - ex * sy + ez * cy, w, true);
  }
  /** centre of a ball held in both hands, or in one (1 left, 2 right): in model space, metres of the rig */
  palms(one: number, o: F) { const P = this.P, J = this.joints; o[0] = o[1] = o[2] = 0; let n = 0; for (const s of [L, Rr]) { if (one && (one === 1) !== (s === L)) continue; const h = s.hand * 3, f = s.fore * 3, l = Math.hypot(J[h] - J[f], J[h + 1] - J[f + 1], J[h + 2] - J[f + 2]); rotv(tv, 0, this.G, s.hand * 4, (J[h] - J[f]) / l, (J[h + 1] - J[f + 1]) / l, (J[h + 2] - J[f + 2]) / l); for (let j = 0; j < 3; j++) o[j] += P[h + j] + tv[j] * 0.1; n++; } for (let j = 0; j < 3; j++) o[j] /= n; return o; }
  private face = 0;
  /** something in the right hand: the fingers stay closed around it */
  tool = 0; rightArm(o: { hand: number; fore: number }) { o.hand = Rr.hand; o.fore = Rr.fore; }
  /** the kicking foot goes through the ball, wherever it really is */
  private swing(act: ActionState, m: MoveState) {
    const k = act.kick!, c = this.clips[act.clip + (act.mirror ? '~' : '')], tau = act.t - c.key, w = smooth(-0.11, -0.02, tau) * (1 - smooth(0.02, 0.13, tau)); if (w < 0.01) return; const S = this.scale, at = m.at!, cs = Math.cos(at.h), sn = Math.sin(at.h), y = angDiff(at.h, k.dir), cy = Math.cos(y), sy = Math.sin(y), K = act.mirror ? L : Rr, a = K.foot * 3;
    this.sample(c, act.t / c.dur, pose2, root2); joints(pose2, 0, root2, 0, this.joints, this.rig.parents, clipP, clipG); const bx = ((k.x - at.x) * cs - (k.z - at.z) * sn) / S, bz = ((k.x - at.x) * sn + (k.z - at.z) * cs) / S; if (Math.hypot(bx, bz) > 1.3) return;
    this.limb(K.thigh, K.shin, K.foot, bx + clipP[a] * cy + clipP[a + 2] * sy, Math.max(0.07, clipP[a + 1] + clamp(k.y / S - 0.11, 0, 0.9)), bz - clipP[a] * sy + clipP[a + 2] * cy, w);
  }

  update(dt: number, m: MoveState, act: ActionState | null) {
    const lib = !!(this.moves && m.plan && m.at); if (act?.kick) { this.face = m.at ? m.at.h : 0; if (!lib) act.kick.run = false; } else if (act && (act.meet || act.over)) { this.face = m.at ? m.at.h : 0; if (!lib || !LAY[act.clip]) act.over = false; } const onRun = !!act?.kick?.run || !!act?.over, id = act ? act.clip + (act.mirror ? '~' : '') + (act.upper ? '+' : onRun ? '^' : '') : ''; this.idleT += dt; const full = !!act && !act.upper && !onRun; if (m.at && Math.abs(m.at.x - this.lastAt.x) + Math.abs(m.at.z - this.lastAt.z) > 1.5) this.fresh = true;
    let jump = 0; if (lib) { if (full) { this.standing = ''; this.still = 0; this.cyc = false; } else if (this.match(dt, m, this.lastAct !== '' && !/[+^]$/.test(this.lastAct), onRun && (act!.kick || LAY[act!.clip].leg) ? act : null)) jump = this.standing ? this.ease : onRun ? 0.07 : 0.1; } else this.cycles(dt, m);
    if (lib !== this.lastLib) { this.lastLib = lib; this.standing = ''; jump = 0.12; } if (id !== this.lastAct) { jump = full ? (act!.meet ? 0.08 : act!.kick ? 0.065 : 0.055) : onRun ? 0.06 : SOFT.has(id) || SOFT.has(this.lastAct) ? 0.24 : 0.09; this.lastAct = id; } this.actW = damp(this.actW, full ? 1 : 0, 16, dt);
    this.compose(act, 0, lib); const over = !!jump && !this.fresh && this.age > 1; if (over) this.handOver(jump, dt, act, lib); this.settle(over ? 0 : dt); /* it already stands for this very moment */ this.age = this.fresh ? 1 : this.age + 1;
    const s = this.out2; this.out2 = this.out1; this.out1 = s; s.set(this.q); s[NB * 4] = this.root[0]; s[NB * 4 + 1] = this.root[1]; s[NB * 4 + 2] = this.root[2]; this.dt1 = dt;
    // ---- hips turn into the running direction, chest stays on the ball
    if (lib && !full && Math.abs(this.warp) > 0.01) { qaxis(tq, 0, 0, 1, 0, this.warp); qmul(tq, 8, tq, 0, this.q, 0); this.q.set(tq.subarray(8, 12), 0); const x = this.root[0], z = this.root[2], c = Math.cos(this.warp), n = Math.sin(this.warp); this.root[0] = x * c + z * n; this.root[2] = -x * n + z * c; }
    // ---- lean into turns and accelerations; captured movement already does most of it
    const k = lib ? (this.cyc ? 1.5 : 0.55) : 1, w = 1 - this.actW; this.leanS = damp(this.leanS, clamp(m.accS * 0.035 * k, -0.4, 0.4) * w, this.cyc ? 5 : 9, dt); this.leanF = damp(this.leanF, clamp(m.accF * 0.022 * k, -0.2, 0.24) * w, this.cyc ? 5 : 8, dt);
    const tip = Math.abs(this.leanS) + Math.abs(this.leanF) > 0.004, ry = this.hipY = this.root[1]; this.liftF[0] = this.liftF[1] = 0; if (tip) { qaxis(tq, 0, 0, 0, 1, -this.leanS); qaxis(tq, 4, 1, 0, 0, this.leanF); qmul(tq, 8, tq, 0, tq, 4); lq[0] = -tq[8]; lq[1] = -tq[9]; lq[2] = -tq[10]; lq[3] = tq[11]; qmul(tq, 0, tq, 8, this.q, 0); this.q.set(tq.subarray(0, 4), 0); this.root[1] *= Math.cos(this.leanS) * Math.cos(this.leanF); }
    this.fk(); if (tip) for (let f = 0; f < 2; f++) { /* the body leans, but the boots stay as far off the grass as they were, soles down */ const P = this.P, b = f ? Rr : L, a = b.foot * 3; rotv(tv, 0, lq, 0, P[a] - P[0], P[a + 1] - P[1], P[a + 2] - P[2]); this.liftF[f] = ry + tv[1] - P[a + 1]; this.preRotate(b.foot, lq, 0); this.fk(b.foot, b.foot + 2); }
    if (lib && !full && Math.abs(this.warp) > 0.01) { for (const b of [SPINE, CHEST]) { qaxis(tq, 0, 0, 1, 0, -this.warp * 0.5); this.preRotate(b, tq, 0); this.fk(b); } }
    this.joints_(); this.breathe(dt); this.head(dt); this.shoulders(); this.fingers(dt, m, act); if (m.at) this.plant(dt, m, act, lib && !full); else this.legs(null); if (act?.kick && m.at) this.swing(act, m); else if (act?.meet) this.touchBall(act); this.ik(); if (this.girth && this.near) this.clear(this.girth, dt); else this.asideOn = false; this.measure(dt, m); this.finish(); this.fresh = false; if (m.at) { this.lastAt.x = m.at.x; this.lastAt.z = m.at.z; this.lastAt.h = m.at.h; }
  }
  private liftF = [0, 0]; private dt1 = 1 / 60; private lastLib = false;
  /** carry pose and momentum of the old movement into the new one */
  private handOver(hl: number, dt: number, act: ActionState | null, lib: boolean) {
    const a = this.out1, b = this.out2, x = this.ox, v = this.ov, q0 = saveQ, e = 1 / 60; q0.set(this.q); const r0 = [this.root[0], this.root[1], this.root[2]]; this.compose(act, e, lib); const still = !lib && !act;
    for (let i = 0; i < NB; i++) { const o = i * 4, k = i * 3; logDiff(tv, 0, a, o, b, o); const l = 1 / Math.max(1e-3, this.dt1); const vx = tv[0] * l, vy = tv[1] * l, vz = tv[2] * l; logDiff(tv, 0, a, o, q0, o); logDiff(tv, 3, this.q, o, q0, o); const s = still ? 0 : 1 / e; for (let j = 0; j < 3; j++) { const vo = j === 0 ? vx : j === 1 ? vy : vz; x[k + j] = tv[j] + clamp(vo, -14, 14) * dt; v[k + j] = clamp(vo - tv[3 + j] * s, -14, 14); } }
    for (let j = 0; j < 3; j++) { const vo = clamp((a[NB * 4 + j] - b[NB * 4 + j]) / Math.max(1e-3, this.dt1), -2, 2); x[NB * 3 + j] = a[NB * 4 + j] + vo * dt - r0[j]; v[NB * 3 + j] = clamp(vo - (still ? 0 : (this.root[j] - r0[j]) / e), -2, 2); if (Math.abs(x[NB * 3 + j]) > 0.9) x[NB * 3 + j] = v[NB * 3 + j] = 0; } this.q.set(q0); this.root.set(r0); this.hl = hl; this.live = true;
  }
  private live = false;
  private settle(dt: number) {
    if (!this.live) return; const x = this.ox, v = this.ov, y = (0.6931 * 2) / this.hl, e = Math.exp(-y * dt); let big = 0; for (let i = 0; i < NB * 3 + 3; i++) { const j = v[i] + x[i] * y; x[i] = e * (x[i] + j * dt); v[i] = e * (v[i] - j * y * dt); big = Math.max(big, Math.abs(x[i])); } if (big < 1e-3) { this.live = false; return; }
    for (let i = 0; i < NB; i++) { const k = i * 3, a = Math.hypot(x[k], x[k + 1], x[k + 2]); if (a < 1e-4) continue; qaxis(tq, 0, x[k] / a, x[k + 1] / a, x[k + 2] / a, a); qmul(tq, 4, tq, 0, this.q, i * 4); this.q.set(tq.subarray(4, 8), i * 4); } for (let j = 0; j < 3; j++) this.root[j] += x[NB * 3 + j];
  }
  /** feet as they are right now, for the next look-up */
  private measure(dt: number, m: MoveState) {
    const T = this.toes, P = this.P, k = 1 / Math.max(1e-3, dt), S = this.scale; let vx = 0, vz = 0, w = 0; if (m.at && m.plan) { const c = Math.cos(m.at.h), s = Math.sin(m.at.h); vx = (m.plan.vx * c - m.plan.vz * s) / S; vz = (m.plan.vx * s + m.plan.vz * c) / S; w = this.hw; }
    for (let f = 0; f < 2; f++) { const b = (f ? Rr.toe : L.toe) * 3, o = f * 3; for (let j = 0; j < 3; j++) { const vel = clamp((P[b + j] - T[o + j]) * k, -14, 14) + (j === 0 ? vx + w * P[b + 2] : j === 2 ? vz - w * P[b] : 0); T[6 + o + j] = T[6 + o + j] * 0.4 + vel * 0.6; T[o + j] = P[b + j]; } }
  }

  /** a foot that carries weight stays on its blade of grass; the body travels over it, and it steps when it is left behind */
  private plant(dt: number, m: MoveState, act: ActionState | null, lib: boolean) {
    const P = this.P, J = this.joints, at = m.at!, S = this.scale, cs = Math.cos(at.h), sn = Math.sin(at.h), rest = J[L.toe * 3 + 1], sp = m.speed, loose = !!act && !act.upper && LOOSE.has(act.clip); let bits = 0; if (lib && !loose && this.cyc) bits = +(this.ph < this.duty[0]) | (+((this.ph + 0.5) % 1 < this.duty[1]) << 1); else if (lib && !loose) { const i = Math.floor(this.pos), k = Math.floor((this.pos - i) * 4), c = this.moves!.c[i]; bits = ((c >> k) & 1) | (((c >> (4 + k)) & 1) << 1); }
    const own = full(act) && !loose ? this.clips[act!.clip + (act!.mirror ? '~' : '')] : null; if (own) { const x = clamp(own.loop ? (act!.t / own.dur) % 1 : act!.t / own.dur, 0, 1) * (own.n - 1); if (own.on) { const i = Math.floor(x), c = own.on[i] >> Math.floor((x - i) * 4); bits = (c & 1) | ((c >> 3) & 2); } else bits = stepsOf(own, this.rig.joints, this.rig.parents)[Math.round(x)]; }
    const kick = act?.kick, leg = kick || (act?.over && LAY[act.clip].leg), tau = leg ? act!.t - this.clips[act!.clip].key : 9, kf = leg ? (act!.mirror ? 0 : 1) : -1;
    const goal = this.goalF, wt = this.wF; let need = 0; this.pace = sp; this.reachy = 1 - 0.0075 * smooth(3.5, 6, sp); this.overBall(dt, at, cs, sn, !act && sp < 0.12 && !(m.plan && Math.hypot(m.plan.ux, m.plan.uz) > 0.3 && m.plan.rem > 0.2)); const held = this.sT > 0; this.aside(dt, lib && !loose && !act);
    for (let f = 0; f < 2; f++) {
      const F0 = this.foot[f], b = f ? Rr : L, t = b.toe * 3, X = P[t] + this.tapO[f * 3] - this.shX, dY = this.tapO[f * 3 + 1] + this.liftF[f], Y = Math.max(rest, P[t + 1] + dY), Z = P[t + 2] + this.tapO[f * 3 + 2] - this.shZ; let wx = at.x + (X * cs + Z * sn) * S, wz = at.z + (-X * sn + Z * cs) * S; if (kick?.run && f !== kf && tau > -0.3 && tau < 0.3) { /* the standing foot lands beside the ball, between it and the hips */ const u = (f ? -0.35 : 0.35) * S, dx = Math.sin(kick.dir), dz = Math.cos(kick.dir), ex = kick.x + dz * u + dx * 0.04 - wx, ez = kick.z - dx * u + dz * 0.04 - wz, e = Math.hypot(ex, ez), k = 0.6 * smooth(-0.3, -0.12, tau) * (1 - smooth(0.05, 0.3, tau)) * Math.min(1, 0.22 / Math.max(e, 0.01)); if (e < 1.1) { wx += ex * k; wz += ez * k; } } const hit = (this.tap && this.tap.f === f && this.tap.w > 0.05 && this.tap.t > -0.12 && this.tap.t < 0.02) || (kf === f && tau > -0.16 && tau < (kick && !kick.run ? 0.16 : kick ? 0.3 : LAY[act!.clip].d)); const rvx = clamp((wx - F0.fx) / Math.max(dt, 1e-3), -12, 12), rvz = clamp((wz - F0.fz) / Math.max(dt, 1e-3), -12, 12), let_go = () => { /* seen from the frame before: the boot starts from rest where it stood */ F0.on = false; F0.ox = F0.x - wx + rvx * dt; F0.oz = F0.z - wz + rvz * dt; F0.vx = -rvx; F0.vz = -rvz; }; let con = false; if (loose || hit) con = false; else if (kf >= 0 && f !== kf && tau > -0.09 && tau < 0.12) con = Y - rest < 0.3; else if (lib) con = (!!(bits & (1 << f)) && Y - rest < 0.12) || (this.cyc && Y - rest < 0.012 && (this.ph + f * 0.5) % 1 > 0.93) /* it is down a moment early */; else if (own) con = !!(bits & (1 << f)) && Y - rest < 0.1; else { const v = Math.hypot(rvx, rvz); con = Y - rest < 0.045 && v < Math.max(0.8, full(act) ? 1.7 : 0.45 * sp); }
      F0.fx = wx; F0.fz = wz; if (this.fresh) { F0.on = con; F0.wait = false; F0.step = 0; F0.ox = F0.oz = F0.oy = F0.vx = F0.vz = F0.vy = 0; F0.x = wx; F0.z = wz; F0.yaw = at.h; }
      if (held) { con = true; F0.step = 0; if (f === this.sF && this.sT > 0.97) { F0.x = wx; F0.z = wz; F0.yaw = at.h; } } /* on one leg nobody shifts his feet */ if (!con) F0.wait = false; let gx = wx, gz = wz, gy = Math.max(0, Y - rest), lock = 0;
      if (F0.step > 0) { F0.step += dt / F0.dur; const s = Math.min(1, F0.step), e = s * s * (3 - 2 * s); const ld = Math.min(0.13, 0.085 / Math.max(sp, 0.1)) * (m.plan && sp > 0.15 ? 1 : 0), ex = wx + (m.plan?.vx ?? 0) * ld, ez = wz + (m.plan?.vz ?? 0) * ld; /* land a little ahead: the body is still on its way */ gx = F0.x + (ex - F0.x) * e; gz = F0.z + (ez - F0.z) * e; gy = Math.max(gy, Math.sin(Math.PI * s) ** 1.5 * 0.05); if (F0.step >= 1) { F0.step = 0; F0.ox = F0.oz = F0.vx = F0.vz = 0; F0.on = con; F0.x = ex; F0.z = ez; F0.yaw = at.h; if (!con) { F0.ox = ex - wx; F0.oz = ez - wz; } } }
      else {
        if (F0.on) { const d = Math.hypot(wx - F0.x, wz - F0.z), tw = Math.abs(angDiff(F0.yaw, at.h)); if (!con) let_go(); else if (held) F0.rest = 0; else if (sp < 1.3 && !kick && !this.cyc ? (d > ((F0.rest = sp < 0.15 ? F0.rest + dt : 0) > 0.45 ? 0.055 : 0.13) || tw > 0.6) && !(this.foot[1 - f].step > 0) : d > 0.42 * S) { if (sp < 1.3 && !kick && !this.cyc) { F0.step = 1e-3; F0.dur = clamp(0.4 - sp * 0.14, 0.2, 0.36); F0.on = false; F0.rest = 0; } else { let_go(); F0.wait = true; } } }
        else if (con && !F0.wait) { F0.on = true; F0.x = wx + F0.ox; F0.z = wz + F0.oz; F0.yaw = at.h; F0.ox = F0.oz = F0.vx = F0.vz = 0; }
        if (F0.on) { gx = F0.x; gz = F0.z; gy = Math.min(gy, 0.004); lock = 1; } else if (F0.step) { gx = F0.x; gz = F0.z; } else { const y = 26, e = Math.exp(-y * dt), jx = F0.vx + F0.ox * y, jz = F0.vz + F0.oz * y; F0.ox = e * (F0.ox + jx * dt); F0.vx = e * (F0.vx - jx * y * dt); F0.oz = e * (F0.oz + jz * dt); F0.vz = e * (F0.vz - jz * y * dt); gx += F0.ox; gz += F0.oz; }
      }
      // height never jumps either
      const dy = gy - Math.max(0, Y - rest); const over = Math.hypot(rvx, rvz), want = lock ? dy : loose ? 0 : Math.max(0, Math.max(0.075 * smooth(0.9, 1.6, over / Math.max(sp, 1)) * smooth(1.5, 4, sp), CLEAR * smooth(0.5, 1.6, over)) - Math.max(0, Y - rest)); /* a foot swinging through clears the grass, whatever it is blended with */ if (F0.step) { F0.oy = dy; F0.vy = 0; } else { const y = lock ? 62 : want > F0.oy ? RISE : 36, e = Math.exp(-y * dt), x = F0.oy - want, j = F0.vy + x * y; F0.oy = want + e * (x + j * dt); F0.vy = e * (F0.vy - j * y * dt); } const ty = Math.max(rest, Math.max(rest, Y) + F0.oy), mx = ((gx - at.x) * cs - (gz - at.z) * sn) / S, mz = ((gx - at.x) * sn + (gz - at.z) * cs) / S; const a = b.foot * 3; let tw = lock ? clamp(angDiff(at.h, F0.yaw), -0.6, 0.6) : 0; F0.dur ||= 0.2; this.twF[f] = tw = damp(this.twF[f], tw, 25, dt); const rx = P[a] - P[t], rz = P[a + 2] - P[t + 2], c = Math.cos(tw), n = Math.sin(tw);
      goal[f * 3] = mx + rx * c + rz * n; goal[f * 3 + 1] = Math.max(P[a + 1] - P[t + 1] + ty, J[b.foot * 3 + 1] * 0.86); goal[f * 3 + 2] = mz - rx * n + rz * c; const mv = Math.hypot(goal[f * 3] - P[a], goal[f * 3 + 1] - P[a + 1], goal[f * 3 + 2] - P[a + 2]); wt[f] = loose || mv < 1e-4 ? 0 : 1;
      if (wt[f] && lock) { const h = b.thigh * 3, dx = goal[f * 3] - P[h], dz = goal[f * 3 + 2] - P[h + 2], len = (seg(J, b.thigh, b.shin) + seg(J, b.shin, b.foot)) * Math.min(0.995, this.reachy), r = len * len - dx * dx - dz * dz; need = Math.max(need, P[h + 1] - goal[f * 3 + 1] - (r > 0 ? Math.sqrt(r) : 0)); }
    }
    this.drop = damp(this.drop, clamp(need, 0, 0.13), need > this.drop ? 16 : 8, dt); if (this.drop > 0.001) { this.root[1] -= this.drop; this.fk(); }
    if (this.sT && !loose) { this.onTop(goal); wt[0] = wt[1] = 1; }
    this.legs(loose ? null : goal);
  }
  /** seconds until each boot (left, then right) plays a ball in front of him, and where that ball is: metres ahead of his hips and to his left. False while his legs cannot tell */
  reach(o: Float32Array, lag = 0): boolean { const M = this.moves; if (!M || !this.lastLib || this.standing) return false; const i = Math.floor(this.pos) * 6, u = this.pos - Math.floor(this.pos), k = 1 / (FPS * this.rate), S = this.scale; if (M.meet[i] > 90 || M.meet[i + 3] > 90) return false; for (const s of [0, 3]) { o[s] = (M.meet[i + s] - u) * k - lag; o[s + 1] = (M.meet[i + s + 1] - this.hipY * Math.sin(this.leanF)) * S; o[s + 2] = (M.meet[i + s + 2] - this.hipY * Math.sin(this.leanS)) * S; } return true; }
  /** where the front of this boot is going to be `sec` seconds from now, seen from where he is: metres to his left, up, ahead */
  private tipAt(sec: number, f: number) {
    const M = this.moves!, T = M.tip, o = this.tipO; o[0] = o[1] = o[2] = 0; const add = (p: number, w: number) => { const i = Math.floor(p), u = p - i, a = i * 6 + f * 3, b = (M.next[i] < 0 ? i : M.next[i]) * 6 + f * 3; for (let j = 0; j < 3; j++) o[j] += (T[a + j] + (T[b + j] - T[a + j]) * u) * w; };
    if (this.cyc) for (const [g, w] of this.mix) add(frameOf(g, (this.ph + this.hop * sec) % 1), w); else add(this.ahead(this.pos, sec * FPS * this.rate), 1);
    const c = Math.cos(this.warp), s = Math.sin(this.warp), X = o[0] * c + o[2] * s, Z = -o[0] * s + o[2] * c, h = o[1] - this.hipY, y = h * Math.cos(this.leanF) - Z * Math.sin(this.leanF); o[0] = X * Math.cos(this.leanS) + y * Math.sin(this.leanS); o[2] = h * Math.sin(this.leanF) + Z * Math.cos(this.leanF); return o;
  }
  private tipO = [0, 0, 0]; private hipY = 0.95;
  /** the recorded swing ends a few centimetres beside the ball: how far the foot has to go out of its way, growing during the swing and gone again before the next step */
  private aside(dt: number, lib: boolean) {
    const b = this.tap, O = this.tapO, D = this.tapD; for (let f = 0; f < 2; f++) {
      let w = 0; if (b && lib && b.f === f) {
        if (b.t <= 0) { const q = this.tipAt(-b.t, f), Y = q[1], y = Math.min(Y, LOWTIP), ex = q[0] - b.x, ez = q[2] - b.z;
          const r = Math.sqrt(Math.max(0, (BOOT + BALL) ** 2 - (y - b.y) ** 2)), ux = ex, uz = Math.min(ez, -0.6 * Math.abs(ex) - 0.03), l = Math.hypot(ux, uz) || 1, dx = (ux / l) * r - ex, dz = (uz / l) * r - ez, m = Math.min(1, (0.3 - 0.08 * smooth(2.5, 5, this.pace)) / (Math.hypot(dx, dz) || 1)); D[0] = dx * m; D[1] = y - Y; D[2] = dz * m; }
        w = b.w * (b.t < 0 ? smooth(-0.17, 0, b.t) : 1 - smooth(0.02, 0.14, b.t)); }
      let gx = D[0] * w, gy = D[1] * w, gz = D[2] * w; const q = this.dodge, K = f ? Rr : L; if (q && lib) { // the nearest point of the boot, heel to tip, and how far that is from the ball
        const P = this.P, a = K.foot * 3, t = K.toe * 3, ux = P[t] - P[a], uy = P[t + 1] - P[a + 1], uz = P[t + 2] - P[a + 2], hx = P[a] + gx - q.x, hz = P[a + 2] + gz - q.z, k = clamp(-(hx * ux + hz * uz) / (ux * ux + uz * uz + 1e-6), -0.33, TIP), dx = hx + ux * k, dz = hz + uz * k, y = P[a + 1] + gy + uy * k - 0.02 - q.y, r = y > 0 ? Math.sqrt(Math.max(0, (BOOT + BALL) ** 2 - y * y)) : BOOT + BALL, d = Math.hypot(dx, dz);
        if (d < r) { const sx = dx + (f ? -0.05 : 0.05), sz = dz - 0.025, l = Math.hypot(sx, sz) || 1; gx += (sx / l) * (r - d); gz += (sz / l) * (r - d); }
      }
      const m = 4 * dt; for (let j = 0; j < 3; j++) { const o = f * 3 + j, g = j === 0 ? gx : j === 1 ? gy : gz; O[o] = this.fresh ? g : O[o] + clamp(g - O[o], -m, m); }
    }
  }
  /** both legs go to where their ankles have to be, or stay there (null). A leg that is stretched stays stretched instead of folding back: the boot reaches out by the millimetres that are missing */
  private legs(goal: F | null) {
    const P = this.P; for (let f = 0; f < 2; f++) { const b = f ? Rr : L, e = b.foot * 3, h = b.thigh * 3; let x = P[e], y = P[e + 1], z = P[e + 2]; if (goal) { if (Math.abs(this.twF[f]) > 0.01) { qaxis(tq, 0, 0, 1, 0, this.twF[f]); this.preRotate(b.foot, tq, 0); this.fk(b.foot, b.foot + 2); } x = goal[f * 3]; y = goal[f * 3 + 1]; z = goal[f * 3 + 2]; } if (this.back[f]) { const dx = x - P[h], dy = y - P[h + 1], dz = z - P[h + 2], k = this.long[f] / (Math.hypot(dx, dy, dz) || 1); x += dx * k; y += dy * k; z += dz * k; } this.leg(f, x, y, z, 1, true); }
  }
  private goalF = new Float32Array(6); private wF = [0, 0]; private twF = [0, 0];
  private fk(from = 0, to = NB) {
    const J = this.joints, par = this.rig.parents;
    for (let i = from; i < to; i++) {
      const p = par[i]; if (p < 0) { this.G.set(this.q.subarray(0, 4), 0); this.P[0] = this.root[0]; this.P[1] = this.root[1] + (J[1] - this.rig.joints[1]); this.P[2] = this.root[2]; continue; }
      qmul(this.G, i * 4, this.G, p * 4, this.q, i * 4); rotv(tv, 0, this.G, p * 4, J[i * 3] - J[p * 3], J[i * 3 + 1] - J[p * 3 + 1], J[i * 3 + 2] - J[p * 3 + 2]); this.P[i * 3] = this.P[p * 3] + tv[0]; this.P[i * 3 + 1] = this.P[p * 3 + 1] + tv[1]; this.P[i * 3 + 2] = this.P[p * 3 + 2] + tv[2];
    }
  }
  private head(dt: number) { // eyes on the ball
    let ty = 0, tp = 0; const l = this.look ?? AHEAD, k = 1 - this.actW * 0.6;
    if (l) { const hx = l.x - this.P[HEAD * 3], hy = l.y - this.P[HEAD * 3 + 1] - 0.08, hz = l.z - this.P[HEAD * 3 + 2]; rotv(tv, 0, this.G, CHEST * 4, 0, 0, 1); const cy = Math.atan2(tv[0], tv[2]); ty = angDiff(cy, Math.atan2(hx, hz)); if (Math.abs(ty) > 2.3) ty = 0; ty = clamp(ty, -1.25, 1.25) * k; rotv(tv, 0, this.G, HEAD * 4, 0, 0, 1); /* the clip already nods the head: aim from there */ const nod = clamp(-Math.atan2(tv[1], Math.hypot(tv[0], tv[2])), -1.1, 0.6); tp = clamp(clamp(-Math.atan2(hy, Math.hypot(hx, hz)), -0.5, 0.62) - nod * 0.95, -0.75, 0.62 + Math.max(0, -nod) * 0.9) * k; }
    /* a head starts and stops turning gently */ { const y = 13, e = Math.exp(-y * dt), a = this.yaw - ty, b = this.pitch - tp, j = this.vyaw + a * y, k = this.vpitch + b * y; if (this.fresh) { this.yaw = ty; this.pitch = tp; this.vyaw = this.vpitch = 0; } else { this.yaw = ty + e * (a + j * dt); this.vyaw = clamp(e * (this.vyaw - j * y * dt), -7, 7); this.pitch = tp + e * (b + k * dt); this.vpitch = e * (this.vpitch - k * y * dt); } } if (Math.abs(this.yaw) + Math.abs(this.pitch) < 0.01) return;
    const parts: [number, number][] = [[CHEST, 0.18], [NECK, 0.38], [HEAD, 0.44]];
    for (const [b, w] of parts) { qaxis(tq, 0, 0, 1, 0, this.yaw * w); qaxis(tq, 4, Math.cos(this.yaw * 0.8), 0, -Math.sin(this.yaw * 0.8), this.pitch * w); qmul(tq, 8, tq, 0, tq, 4); this.preRotate(b, tq, 8); }
    this.fk();
  }
  /** the chest opens and the shoulders rise with every breath: hardly to be seen at rest, heavy after a sprint */
  private lift = 0; private breathe(dt: number) { const e = this.effort, k = 1 - this.actW; this.air = (this.air + dt * (1.5 + 3.1 * e)) % (2 * Math.PI); const s = Math.sin(this.air + 0.4 * Math.sin(this.air)), a = (0.007 + 0.03 * e) * k; this.lift = (0.006 + 0.045 * e) * k * (s + 0.4); qaxis(tq, 0, 1, 0, 0, -a * s); this.preRotate(CHEST, tq, 0); this.fk(CHEST); }
  /** hands hang loose, close while running, open to catch the ball or to break a fall */
  private fingers(dt: number, m: MoveState, act: ActionState | null) {
    const g = this.grip, own = Math.sin(this.habit) * 0.5 + 0.5, c = act ? act.clip : '', still = m.speed < 1.2, gk = !!m.idle?.startsWith('gk'); let h = 0.05 + 0.22 * own + 0.42 * smooth(2, 6.5, m.speed), p = 0; if (gk) h = still ? -0.35 : Math.min(h, 0.1); else if (still && (m.idle === 'alert' || m.idle === 'ready')) h = 0.12 * own; else if (still && m.idle === 'knees') h = -0.15;
    if (c in PALM) h = PALM[c]; if (c === 'armsup' && own > 0.4) h = 1; if (c === 'point') p = 1; if (this.hands && this.hands.w > 0.05) h = -0.9; const k = 1 - Math.exp(-dt * (h < -0.3 ? 16 : 7)); g[0] += (h - g[0]) * k; g[1] += (Math.max(h, this.tool) - g[1]) * k; g[2] += ((act?.mirror ? p : 0) - g[2]) * k; g[3] += ((act?.mirror ? 0 : p) - g[3]) * k;
  }
  /** hanging arms let the collarbones drop, raised arms lift them; the arms themselves keep pointing where they did */
  private shoulders() {
    const P = this.P; rotv(tv, 0, this.G, CHEST * 4, 0, 1, 0); const ux = tv[0], uy = tv[1], uz = tv[2]; rotv(tv, 0, this.G, CHEST * 4, 0, 0, 1); const fx = tv[0], fy = tv[1], fz = tv[2];
    for (const b of [L, Rr]) { const a = b.arm * 3, e = b.fore * 3, dx = P[e] - P[a], dy = P[e + 1] - P[a + 1], dz = P[e + 2] - P[a + 2], down = -(dx * ux + dy * uy + dz * uz) / (Math.hypot(dx, dy, dz) || 1), k = smooth(0.35, 0.95, down), r = (BODY.drop * (this.rig.drop ?? 0.1) * k - this.lift) * (b === L ? -1 : 1); this.down[b === L ? 0 : 1] = k; if (Math.abs(r) < 0.004) continue; qaxis(tq, 0, fx, fy, fz, r); this.preRotate(b.clav, tq, 0); this.fk(b.clav); qaxis(tq, 0, fx, fy, fz, -r); this.preRotate(b.arm, tq, 0); this.fk(b.arm); }
  }
  /** apply a model-space rotation to bone b (children follow) */
  private preRotate(b: number, r: F, ri: number) {
    const p = this.rig.parents[b]; qmul(tq, 12, r, ri, this.G, b * 4); const g = this.G, i = p * 4; tv[8] = -g[i]; tv[9] = -g[i + 1]; tv[10] = -g[i + 2]; tv[11] = g[i + 3]; const t = tq.slice(12, 16); qmul(this.q, b * 4, tv, 8, t as F, 0); qnorm(this.q, b * 4);
  }
  /** two-bone IK: bring `end` to (x,y,z) with weight w, keeping the current bend plane */
  /** which way a limb folds in its rest pose, seen from its upper bone: knees forward, elbows as they are built */ private fold: Record<number, number[]> = {};
  private bends(up: number, lo: number, end: number) { let r = this.fold[up]; if (r) return r; const J = this.joints, v = (a: number, b: number) => [0, 1, 2].map((k) => J[b * 3 + k] - J[a * 3 + k]), k = v(up, lo), e = v(up, end), l = Math.hypot(...e), d = (k[0] * e[0] + k[1] * e[1] + k[2] * e[2]) / (l * l); r = up === L.thigh || up === Rr.thigh ? [0, 0, 1] : k.map((x, i) => x - e[i] * d); const n = Math.hypot(...r) || 1; return (this.fold[up] = r.map((x) => x / n)); }
  /** knees and elbows never fold backwards, whatever two movements add up to while they blend. Elbows are bent back here; a leg keeps its foot where it is (`plant`) and only its knee moves over, unless nothing holds the foot */
  private joints_() { this.unfold(2); this.unfold(3); this.back[0] = this.unfold(0, true); this.back[1] = this.unfold(1, true); }
  private unfold(i: number, look = false): boolean {
    const P = this.P, [up, lo, end, side] = HINGES[i]; let h = this.axle[up]; if (!h) { const J = this.joints, v = (a: number, b: number) => [0, 1, 2].map((k) => J[b * 3 + k] - J[a * 3 + k]), t = v(up, lo), s = v(lo, end); h = side < 1 ? [1, 0, 0] : [t[1] * s[2] - t[2] * s[1], t[2] * s[0] - t[0] * s[2], t[0] * s[1] - t[1] * s[0]]; const n = Math.hypot(...h) || 1; h = this.axle[up] = h.map((x) => x / n); }
    const a = up * 3, b = lo * 3, c = end * 3, tx = P[b] - P[a], ty = P[b + 1] - P[a + 1], tz = P[b + 2] - P[a + 2], sx = P[c] - P[b], sy = P[c + 1] - P[b + 1], sz = P[c + 2] - P[b + 2], cx = ty * sz - tz * sy, cy = tz * sx - tx * sz, cz = tx * sy - ty * sx, dot = tx * sx + ty * sy + tz * sz; rotv(tv, 12, this.G, up * 4, h[0], h[1], h[2]); const X = tv[12], Y = tv[13], Z = tv[14], flex = Math.atan2(cx * X + cy * Y + cz * Z, dot);
    if (flex >= 0.1) return false; const want = 0.04 + 0.06 * Math.exp((flex - 0.1) / 0.06); if (!look) { qaxis(tq, 0, X, Y, Z, want - flex); this.preRotate(lo, tq, 0); this.fk(lo); } else { const u = tx * tx + ty * ty + tz * tz, v = sx * sx + sy * sy + sz * sz; this.long[i] = Math.sqrt(u + v + 2 * Math.sqrt(u * v) * Math.cos(want)) - Math.hypot(P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]); } return true;
  }
  private axle: Record<number, number[]> = {}; private back = [false, false]; /** how much longer a leg is when it is stretched, not folded back */ private long = [0, 0];
  limb(up: number, lo: number, end: number, x: number, y: number, z: number, w: number, soft = false) {
    if (up === L.thigh || up === Rr.thigh) return this.leg(up === L.thigh ? 0 : 1, x, y, z, w, soft);
    const P = this.P, ax = P[up * 3], ay = P[up * 3 + 1], az = P[up * 3 + 2], ex = P[end * 3], ey = P[end * 3 + 1], ez = P[end * 3 + 2], tx = ex + (x - ex) * w, ty = ey + (y - ey) * w, tz = ez + (z - ez) * w;
    const kx = P[lo * 3], ky = P[lo * 3 + 1], kz = P[lo * 3 + 2], a = Math.hypot(kx - ax, ky - ay, kz - az), b = Math.hypot(ex - kx, ey - ky, ez - kz), full_ = a + b - 0.002, s0 = Math.min(full_ - 1e-3, Math.max(full_ * 0.955, Math.hypot(ex - ax, ey - ay, ez - az))), d0 = Math.hypot(tx - ax, ty - ay, tz - az), d = d0 > s0 && soft ? s0 + (full_ - s0) * (1 - Math.exp(-(d0 - s0) / (full_ - s0))) : clamp(d0, Math.abs(a - b) + 0.03, full_);
    let ux = tx - ax, uy = ty - ay, uz = tz - az; const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul; /* knee and elbow keep the way they bend: seen from the old line between the ends and turned with it, never sideways because a foot is held elsewhere. A straight limb, or one that two movements fold backwards while they blend, bends the way bodies do */
    let px = kx - ax, py = ky - ay, pz = kz - az, ox = ex - ax, oy = ey - ay, oz = ez - az; const ol = Math.hypot(ox, oy, oz) || 1; ox /= ol; oy /= ol; oz /= ol; let dt = px * ox + py * oy + pz * oz; px -= ox * dt; py -= oy * dt; pz -= oz * dt; { const r = this.bends(up, lo, end); rotv(tv, 12, this.G, up * 4, r[0], r[1], r[2]); dt = tv[12] * ox + tv[13] * oy + tv[14] * oz; let rx = tv[12] - ox * dt, ry = tv[13] - oy * dt, rz = tv[14] - oz * dt; const rl = Math.hypot(rx, ry, rz) || 1; rx /= rl; ry /= rl; rz /= rl; const c = px * rx + py * ry + pz * rz, k = (Math.sqrt(c * c + 0.0036) - c) / 2; px += k * rx; py += k * ry; pz += k * rz; }
    qbetween(tq, 0, ox, oy, oz, ux, uy, uz); rotv(tv, 12, tq, 0, px, py, pz); px = tv[12]; py = tv[13]; pz = tv[14]; dt = px * ux + py * uy + pz * uz; px -= ux * dt; py -= uy * dt; pz -= uz * dt; let pl = Math.hypot(px, py, pz); if (pl < 1e-3) { px = 0; py = 0; pz = 1; pl = 1; } px /= pl; py /= pl; pz /= pl;
    const ca = (a * a + d * d - b * b) / (2 * a * d), sa = Math.sqrt(Math.max(0, 1 - ca * ca)), nx = ax + (ux * ca + px * sa) * a, ny = ay + (uy * ca + py * sa) * a, nz = az + (uz * ca + pz * sa) * a, fx = ax + ux * d, fy = ay + uy * d, fz = az + uz * d;
    const foot = this.G.slice(end * 4, end * 4 + 4) as F;
    qbetween(tq, 0, (kx - ax) / a, (ky - ay) / a, (kz - az) / a, (nx - ax) / a, (ny - ay) / a, (nz - az) / a); this.preRotate(up, tq, 0); this.fk(up);
    const k2x = P[lo * 3], k2y = P[lo * 3 + 1], k2z = P[lo * 3 + 2], e2x = P[end * 3] - k2x, e2y = P[end * 3 + 1] - k2y, e2z = P[end * 3 + 2] - k2z, el = Math.hypot(e2x, e2y, e2z), gx = fx - k2x, gy = fy - k2y, gz = fz - k2z, gl = Math.hypot(gx, gy, gz);
    qbetween(tq, 0, e2x / el, e2y / el, e2z / el, gx / gl, gy / gl, gz / gl); this.preRotate(lo, tq, 0); this.fk(lo);
    // keep the foot or hand orientation
    const g = this.G, i = lo * 4; tv[8] = -g[i]; tv[9] = -g[i + 1]; tv[10] = -g[i + 2]; tv[11] = g[i + 3]; qmul(this.q, end * 4, tv, 8, foot, 0); qnorm(this.q, end * 4); this.fk(end);
  }
  /** a leg is thigh, hinge and shin, as in every recording (bvhlib.py): the knee folds until hip and ankle are as far apart as they have to be, then the whole leg turns the short way until the ankle is at (x, y, z). So no knee ever bends sideways or backwards, and the thigh always faces the way its knee does. The boot keeps its direction */
  private built: Record<number, number[]> = {}; /** how far a leg stretches, as a share of its length: whoever runs fast keeps about 14 degrees in the knee */ private reachy = 1;
  private leg(f: number, x: number, y: number, z: number, w = 1, soft = false) {
    const K = f ? Rr : L, h = K.thigh, P = this.P, q = this.q, H = h * 3, E = K.foot * 3; let R = this.built[h]; if (!R) { const J = this.joints, v = (a: number, b: number) => [0, 1, 2].map((k) => J[b * 3 + k] - J[a * 3 + k]), a = v(h, K.shin), b = v(K.shin, K.foot), B = a[1] * b[1] + a[2] * b[2], C = a[2] * b[1] - a[1] * b[2], l = Math.hypot(...a), m = Math.hypot(...b); R = this.built[h] = [...a, ...b, l * l + m * m, a[0] * b[0], Math.hypot(B, C), Math.atan2(C, B), Math.abs(l - m) + 0.03]; }
    const [ax, ay, az, bx, by, bz, S, A, D, t0, least] = R, most = (Math.sqrt(S + 2 * (A + D)) - 0.0005) * (soft ? this.reachy : 1), rx = P[E] - P[H], ry = P[E + 1] - P[H + 1], rz = P[E + 2] - P[H + 2], s0 = Math.min(most - 1e-3, Math.max(most * 0.955, Math.hypot(rx, ry, rz) + (this.back[f] ? this.long[f] : 0))); let dx = rx + (x - P[E]) * w, dy = ry + (y - P[E + 1]) * w, dz = rz + (z - P[E + 2]) * w; const d0 = Math.hypot(dx, dy, dz) || 1; dx /= d0; dy /= d0; dz /= d0;
    const d = d0 > s0 && soft ? s0 + (most - s0) * (1 - Math.exp(-(d0 - s0) / (most - s0))) : clamp(d0, least, most), fold = t0 + Math.acos(clamp(((d * d - S) / 2 - A) / D, -1, 1)), g = this.G.slice(K.foot * 4, K.foot * 4 + 4) as F;
    qaxis(tq, 0, 1, 0, 0, fold); rotv(tv, 12, tq, 0, bx, by, bz); rotv(tv, 12, this.G, h * 4, (ax + tv[12]) / d, (ay + tv[13]) / d, (az + tv[14]) / d); qbetween(tq, 4, tv[12], tv[13], tv[14], dx, dy, dz); this.preRotate(h, tq, 4); for (let i = 0; i < 4; i++) q[K.shin * 4 + i] = tq[i]; this.fk(h, h + 2); { const G = this.G, i = K.shin * 4; tv[8] = -G[i]; tv[9] = -G[i + 1]; tv[10] = -G[i + 2]; tv[11] = G[i + 3]; } qmul(q, K.foot * 4, tv, 8, g, 0); qnorm(q, K.foot * 4); this.fk(K.foot, h + 4);
  }
  private ik() {
    const P = this.P;
    const h = this.hands; if (h && h.w > 0.01) { this.limb(L.arm, L.fore, L.hand, h.x + 0.11, h.y, h.z, h.w); this.limb(Rr.arm, Rr.fore, Rr.hand, h.x - 0.11, h.y, h.z, h.w); }
    // never sink into the turf
    const ankle = this.joints[L.foot * 3 + 1], toe = this.joints[L.toe * 3 + 1]; let low = 1; for (const b of [L, Rr]) low = Math.min(low, P[b.foot * 3 + 1] - ankle * 0.9, P[b.toe * 3 + 1] - toe); if (low < 0) for (let i = 0; i < NB; i++) P[i * 3 + 1] -= low;
  }
  /** from model space into the rest pose, for hips, loins, chest and both thighs: where a point would be if the body stood at rest */
  private frame(b: number, o: number) { const G = this.G, P = this.P, J = this.joints, i = b * 4, x = G[i], y = G[i + 1], z = G[i + 2], w = G[i + 3], k = b * 3, M = fr; M[o] = 1 - 2 * (y * y + z * z); M[o + 1] = 2 * (x * y + z * w); M[o + 2] = 2 * (x * z - y * w); M[o + 3] = 2 * (x * y - z * w); M[o + 4] = 1 - 2 * (x * x + z * z); M[o + 5] = 2 * (y * z + x * w); M[o + 6] = 2 * (x * z + y * w); M[o + 7] = 2 * (y * z - x * w); M[o + 8] = 1 - 2 * (x * x + y * y); for (let r = 0; r < 3; r++) M[o + 9 + r] = J[k + r] - M[o + r * 3] * P[k] - M[o + r * 3 + 1] * P[k + 1] - M[o + r * 3 + 2] * P[k + 2]; }
  /** how far a point (model space) has to move to lie `room` outside the clothes, and in which direction (tp); starts softly just before they touch */
  private into(g: Girth, x: number, y: number, z: number, room: number, left: boolean): number {
    const J = this.joints, M = fr, soft = 0.012; let best = 0;
    const look = (T: Float32Array, o: number, h: number, n: number, dx: number, dz: number, d: number) => { const k = Math.min(n - 1, h | 0), l = Math.min(n - 1, k + 1), u = h - k, a = ((Math.atan2(dx, dz) / (2 * Math.PI)) * DIRS + DIRS) % DIRS, i = a | 0, j = (i + 1) % DIRS, v = a - i, K = o + k * DIRS, N = o + l * DIRS, e = (T[K + i] * (1 - v) + T[K + j] * v) * (1 - u) + (T[N + i] * (1 - v) + T[N + j] * v) * u + room - d; return e <= -soft ? 0 : e < soft ? ((e + soft) * (e + soft)) / (4 * soft) : e; };
    // the trunk, seen from hips, loins and chest
    const sg = left ? 1 : -1, ys = M[15] * x + M[16] * y + M[17] * z + M[22], yh = J[L.thigh * 3 + 1]; if (ys > g.y - 0.08 && ys < g.y + g.n * RING + 0.05) {
      const c = smooth(yh + 0.14, yh + 0.26, ys), h = 1 - smooth(yh - 0.02, yh + 0.1, ys), m = 1 - c - h; let X = 0, Y = 0, Z = 0; for (let k = 0; k < 3; k++) { const f = k === 0 ? h : k === 1 ? m : c, o = k * 12; if (f <= 0) continue; X += f * (M[o] * x + M[o + 1] * y + M[o + 2] * z + M[o + 9]); Y += f * (M[o + 3] * x + M[o + 4] * y + M[o + 5] * z + M[o + 10]); Z += f * (M[o + 6] * x + M[o + 7] * y + M[o + 8] * z + M[o + 11]); }
      const f = (Y - g.y) / RING; if (f > -1 && f < g.n && X * X + Z * Z < 0.09) { const q = clamp(f, 0, g.n - 1), k = Math.min(g.n - 1, q | 0), zc = g.z[k] + (g.z[Math.min(g.n - 1, k + 1)] - g.z[k]) * (q - k); let dx = X * sg + SIDE, dz = Z - zc; const d = Math.hypot(dx, dz) || 1e-3, e = look(g.r, 0, q, g.n, dx, dz, d) * (f < 0 ? 1 + f : f > g.n - 1 ? g.n - f : 1); if (e > 0) { dx *= sg / d; dz /= d; best = e; for (let j = 0; j < 3; j++) tp[6 + j] = h * (M[j] * dx + M[6 + j] * dz) + m * (M[12 + j] * dx + M[18 + j] * dz) + c * (M[24 + j] * dx + M[30 + j] * dz); const l = Math.hypot(tp[6], tp[7], tp[8]); for (let j = 6; j < 9; j++) tp[j] /= l; } }
    }
    for (let s = 0; s < 2; s++) { // and the thighs
      const o = 36 + s * 12, Y = M[o + 3] * x + M[o + 4] * y + M[o + 5] * z + M[o + 10], v = (g.ty - Y) / RING; if (v < -0.5 || v > g.tn) continue; const sd = s ? -1 : 1, t = (s ? Rr.thigh : L.thigh) * 3, k = (s ? Rr.shin : L.shin) * 3, u = (J[t + 1] - Y) / (J[t + 1] - J[k + 1]), dx = (M[o] * x + M[o + 1] * y + M[o + 2] * z + M[o + 9]) * sd, dz = M[o + 6] * x + M[o + 7] * y + M[o + 8] * z + M[o + 11] - (J[t + 2] + (J[k + 2] - J[t + 2]) * u), d = Math.hypot(dx, dz) || 1e-3; if (dx < 0 || d > 0.34) continue;
      const e = look(g.leg, 0, clamp(v, 0, g.tn - 1), g.tn, dx, dz, d) * (v < 0 ? 1 + 2 * v : v > g.tn - 1 ? g.tn - v : 1); if (e > best) { best = e; for (let j = 0; j < 3; j++) tp[6 + j] = (M[o + j] * dx * sd + M[o + 6 + j] * dz) / d; }
    }
    return best;
  }
  /** how each upper arm and each hand gave way a moment ago, as turns: it starts from there, so a hand slides around the body and never jumps from its front to its side */
  private asideQ = new Float32Array(16); private asideOn = false;
  /** arms lie against the clothes and never sink in: a bent arm turns its forearm aside, a hand turns at the wrist, and the whole arm gives way at the shoulder */
  private clear(g: Girth, dt: number) {
    rotv(tv, 0, this.G, CHEST * 4, 0, 1, 0); const w = smooth(0.25, 0.6, tv[1]), P = this.P, A = this.asideQ, still = Math.exp(-dt * SLIDE); if (!this.asideOn || this.fresh) { A.fill(0); A[3] = A[7] = A[11] = A[15] = 1; this.asideOn = true; } this.frame(HIPS, 0); this.frame(SPINE, 12); this.frame(CHEST, 24); this.frame(L.thigh, 36); this.frame(Rr.thigh, 48);
    for (const b of [L, Rr]) {
      const left = b === L, o0 = left ? 0 : 8; for (let i = 0; i < 4; i++) { was[i] = this.G[b.arm * 4 + i]; was[4 + i] = this.q[b.hand * 4 + i]; } if (A[o0 + 3] < 0.999999 || A[o0 + 7] < 0.999999) { for (let o = o0; o < o0 + 8; o += 4) { for (let i = 0; i < 3; i++) A[o + i] *= still; A[o + 3] = 1 - still + A[o + 3] * still; qnorm(A, o); } qmul(this.q, b.hand * 4, A, o0 + 4, was, 4); this.preRotate(b.arm, A, o0); this.fk(b.arm, b.hand + 1); }
      const a = b.arm * 3, e = b.fore * 3, h = b.hand * 3, shut = this.grip[left ? 0 : 1], fist = Math.max(shut, 0), open = Math.max(-shut, 0), H0 = left ? 0 : TIPS * 9; let bent = 0, moved = false;
      const away = (d: number) => { moved = true; /* the arm swings at the shoulder until the point has moved by d */ const x = pt[0] - P[a], y = pt[1] - P[a + 1], z = pt[2] - P[a + 2], l = Math.hypot(x, y, z), nx = x + tp[6] * d, ny = y + tp[7] * d, nz = z + tp[8] * d, n = Math.hypot(nx, ny, nz); qbetween(tq, 0, x / l, y / l, z / l, nx / n, ny / n, nz / n); this.preRotate(b.arm, tq, 0); this.fk(b.arm, b.hand + 1); };
      const line = (k: number) => { const u = k / 2; for (let j = 0; j < 3; j++) pt[j] = P[e + j] + (P[h + j] - P[e + j]) * u; return this.into(g, pt[0], pt[1], pt[2], ROOM[k], left) * w; };
      const skin = (k: number) => { const H = g.hand, o = H0 + k * 9; rotv(pt, 0, this.G, b.hand * 4, H[o] + H[o + 3] * fist + H[o + 6] * open, H[o + 1] + H[o + 4] * fist + H[o + 7] * open, H[o + 2] + H[o + 5] * fist + H[o + 8] * open); for (let j = 0; j < 3; j++) pt[j] += P[h + j]; return this.into(g, pt[0], pt[1], pt[2], SKIN, left) * w; };
      for (let pass = 0; w > 0.01 && pass < 2 && (!pass || moved); pass++) {
        for (let k = 0; k < 3; k++) {
          let d = line(k); if (d < 2e-4) continue;
          if (k) { // turn about the length of the upper arm
            const ux = P[e] - P[a], uy = P[e + 1] - P[a + 1], uz = P[e + 2] - P[a + 2], ul = Math.hypot(ux, uy, uz), x = pt[0] - P[e], y = pt[1] - P[e + 1], z = pt[2] - P[e + 2], tx = (uy * z - uz * y) / ul, ty = (uz * x - ux * z) / ul, tz = (ux * y - uy * x) / ul, r2 = tx * tx + ty * ty + tz * tz, share = smooth(0.05, 0.14, Math.sqrt(r2));
            if (share > 0) { const o = clamp(((tp[6] * tx + tp[7] * ty + tp[8] * tz) * d) / r2, -0.3, 0.3) * share; if (Math.abs(o) > 1e-3) { qaxis(tq, 0, ux / ul, uy / ul, uz / ul, o); this.preRotate(b.arm, tq, 0); this.fk(b.arm, b.hand + 1); d = line(k); if (d < 2e-4) continue; } }
          }
          away(d);
        }
        for (let j = 0; j < 3; j++) pt[j] = P[h + j] + (P[h + j] - P[e + j]) * 0.36; if (this.into(g, pt[0], pt[1], pt[2], 0.12, left) > 0) for (let n = 0; n < 3; n++) { // the deepest point of the hand leads
          let d = 0, k = 0; for (let i = 0; i < TIPS; i++) { const x = skin(i); if (x > d) { d = x; k = i; } } if (d < 5e-4) break; d = skin(k);
          const x = pt[0] - P[h], y = pt[1] - P[h + 1], z = pt[2] - P[h + 2], ax = y * tp[8] - z * tp[7], ay = z * tp[6] - x * tp[8], az = x * tp[7] - y * tp[6], al = Math.hypot(ax, ay, az), o = Math.min(WRIST - bent, (al * d * 0.6) / (x * x + y * y + z * z + 1e-4)); if (o > 2e-3 && al > 1e-3) { bent += o; qaxis(tq, 0, ax / al, ay / al, az / al, o); this.preRotate(b.hand, tq, 0); this.fk(b.hand, b.hand + 1); d = skin(k); } if (d > 2e-4) away(d);
        }
      }
      for (let k = 0; k < 8; k += 4) { for (let i = 0; i < 3; i++) tv[8 + i] = -was[k + i]; tv[11] = was[k + 3]; qmul(A, o0 + k, k ? this.q : this.G, (k ? b.hand : b.arm) * 4, tv, 8); if (A[o0 + k + 3] < 0) for (let i = 0; i < 4; i++) A[o0 + k + i] = -A[o0 + k + i]; qnorm(A, o0 + k); }
    }
  }
  private finish() { // column-major 4x4: scale * (R, P - R*J)
    const { G, P, joints: J, mats: M, scale: s } = this;
    for (let i = 0; i < NB; i++) {
      const x = G[i * 4], y = G[i * 4 + 1], z = G[i * 4 + 2], w = G[i * 4 + 3], o = i * 16; const m00 = 1 - 2 * (y * y + z * z), m01 = 2 * (x * y - z * w), m02 = 2 * (x * z + y * w), m10 = 2 * (x * y + z * w), m11 = 1 - 2 * (x * x + z * z), m12 = 2 * (y * z - x * w), m20 = 2 * (x * z - y * w), m21 = 2 * (y * z + x * w), m22 = 1 - 2 * (x * x + y * y), jx = J[i * 3], jy = J[i * 3 + 1], jz = J[i * 3 + 2];
      M[o] = m00 * s; M[o + 1] = m10 * s; M[o + 2] = m20 * s; M[o + 3] = 0; M[o + 4] = m01 * s; M[o + 5] = m11 * s; M[o + 6] = m21 * s; M[o + 7] = 0; M[o + 8] = m02 * s; M[o + 9] = m12 * s; M[o + 10] = m22 * s; M[o + 11] = 0;
      M[o + 12] = (P[i * 3] - (m00 * jx + m01 * jy + m02 * jz)) * s; M[o + 13] = (P[i * 3 + 1] - (m10 * jx + m11 * jy + m12 * jz)) * s; M[o + 14] = (P[i * 3 + 2] - (m20 * jx + m21 * jy + m22 * jz)) * s; M[o + 15] = 1;
    }
  }
}
