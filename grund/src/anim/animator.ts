import { angDiff, clamp, damp, smooth } from '../core/math.ts';
import type { Clip, ClipSet } from './clips.ts';
import { qaxis, qbetween, qblend, qmul, qnorm, rotv, type F } from './quat.ts';

export interface RigDef { bones: string[]; parents: number[]; joints: Float32Array }
export interface MoveState { speed: number; dir: number; turn: number; accF: number; accS: number; idle?: string }
export interface ActionState { clip: string; t: number; mirror?: boolean; upper?: boolean; rate?: number; out?: number; rootXZ?: boolean }

const NB = 21, HIPS = 0, SPINE = 1, CHEST = 2, NECK = 3, HEAD = 4;
export const L = { clav: 5, arm: 6, fore: 7, hand: 8, thigh: 9, shin: 10, foot: 11, toe: 12 }, Rr = { clav: 13, arm: 14, fore: 15, hand: 16, thigh: 17, shin: 18, foot: 19, toe: 20 };
export const MIRROR = [0, 1, 2, 3, 4, 13, 14, 15, 16, 17, 18, 19, 20, 5, 6, 7, 8, 9, 10, 11, 12];
const tq = new Float32Array(16), tv = new Float32Array(12), acc = new Float32Array(NB * 4), pose2 = new Float32Array(NB * 4), root2 = new Float32Array(3);

/** Turns the simulation's velocity, facing and actions into a full skeleton pose. */
const AHEAD = { x: 0, y: 1.6, z: 9 };
export class Animator {
  rig: RigDef; clips: ClipSet; joints: Float32Array;
  q = new Float32Array(NB * 4); root = new Float32Array(3); G = new Float32Array(NB * 4); P = new Float32Array(NB * 3);
  mats = new Float32Array(NB * 16); phase = Math.random(); idleT = Math.random() * 5; scale = 1;
  private actW = 0; private lastAct = ''; private frozen = new Float32Array(NB * 4); private frozenR = new Float32Array(3); private inert = 0; private yaw = 0; private pitch = 0; private leanF = 0; private leanS = 0;
  look: { x: number; y: number; z: number } | null = null; /** foot (or hand) goal in model space for the strike */
  strike: { bone: 'L' | 'R'; x: number; y: number; z: number; w: number } | null = null;
  hands: { x: number; y: number; z: number; w: number } | null = null;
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
  update(dt: number, m: MoveState, act: ActionState | null) {
    const C = this.clips; this.idleT += dt; acc.fill(0); this.wsum = 0; this.rsum.fill(0);
    // ---- locomotion: speed blend along each direction, all cycles share one phase
    const sp = m.speed / this.scale, fwd = Math.cos(m.dir), side = Math.sin(m.dir); // dir>0: moving to the player's left (+x)
    const mv = smooth(0.12, 0.75, sp); const idle = C[m.idle ?? 'idle'] ?? C.idle;
    if (mv < 1) this.add(idle, this.idleT / idle.dur, 1 - mv);
    if (mv > 0) {
      let wf = Math.max(0, fwd), wb = Math.max(0, -fwd), ws = Math.abs(side); const s = wf + wb + ws; wf = wf ** 1.3; ws = ws ** 1.3 * (sp > 4.6 ? 0.35 : 1); wb = wb ** 1.3; const n = wf + wb + ws || s;
      const g: [Clip, number][] = []; let stride = 0;
      const seq = [C.walk, C.jog, C.run, C.sprint]; let i = 0; while (i < 2 && sp > seq[i + 1].speed) i++; const a = seq[i], b = seq[i + 1], t = clamp((sp - a.speed) / (b.speed - a.speed), 0, 1);
      g.push([a, (wf / n) * (1 - t)], [b, (wf / n) * t]); const sf = a.stride * (1 - t) + b.stride * t, slow = sp < a.speed ? 0.45 + 0.55 * (sp / a.speed) : 1; stride += (wf / n) * sf * slow;
      if (wb > 0) { g.push([C.back, wb / n]); stride += (wb / n) * clamp(0.8 + sp * 0.25, 0.8, 1.7); }
      if (ws > 0) { const c = side > 0 ? 'sideL' : 'sideL~', d = side > 0 ? 'shuffL' : 'shuffL~', k = smooth(1, 2.6, sp); g.push([C[c], (ws / n) * k], [C[d], (ws / n) * (1 - k)]); stride += (ws / n) * clamp(0.75 + sp * 0.24, 0.8, 1.6); }
      this.phase = (this.phase + (sp * dt) / Math.max(0.4, stride)) % 1;
      for (const [c, w] of g) this.add(c, c.name.endsWith('~') ? this.phase + 0.5 : this.phase, w * mv);
    }
    for (let i = 0; i < NB; i++) { qnorm(acc, i * 4); } this.q.set(acc); for (let i = 0; i < 3; i++) this.root[i] = this.rsum[i] / this.wsum; this.root[0] *= 0.6; this.root[2] *= 0.6;
    // ---- lean into turns and accelerations
    this.leanS = damp(this.leanS, clamp(m.accS * 0.035, -0.42, 0.42), 9, dt); this.leanF = damp(this.leanF, clamp(m.accF * 0.022, -0.22, 0.2), 8, dt);
    // ---- action overlay with inertial hand-over between consecutive actions
    if (act) {
      const id = act.clip + (act.mirror ? '~' : ''), c = C[id]; if (id !== this.lastAct) { if (this.actW > 0.05) { this.frozen.set(this.last); this.frozenR.set(this.lastR); this.inert = 1; } this.lastAct = id; }
      const k = act.t / c.dur; this.sample(c, c.loop ? act.t / c.dur : k, pose2, root2); const out = act.out ?? 0.22, w = c.loop ? smooth(0, 0.2, act.t) : Math.min(smooth(0, 0.11, act.t), 1 - smooth(c.dur - out, c.dur, act.t)); this.actW = w;
      for (let b = 0; b < NB; b++) { const lower = b === HIPS || (b >= L.thigh && b <= L.toe) || b >= Rr.thigh; if (act.upper && lower) continue; qblend(this.q, b * 4, pose2, b * 4, act.upper && b === SPINE ? w * 0.6 : w); }
      if (!act.upper) { this.root[1] = this.root[1] * (1 - w) + root2[1] * w; const xz = act.rootXZ ? 1 : 0; this.root[0] = this.root[0] * (1 - w) + root2[0] * w * xz; this.root[2] = this.root[2] * (1 - w) + root2[2] * w * xz; }
      this.leanF *= 1 - w; this.leanS *= 1 - w;
    } else { if (this.actW > 0.08) { this.frozen.set(this.last); this.frozenR.set(this.lastR); this.inert = 1; } this.actW = 0; this.lastAct = ''; }
    if (this.inert > 0) { this.inert = Math.max(0, this.inert - dt / 0.16); const w = this.inert * this.inert; for (let b = 0; b < NB; b++) qblend(this.q, b * 4, this.frozen, b * 4, w); for (let i = 0; i < 3; i++) this.root[i] = this.root[i] * (1 - w) + this.frozenR[i] * w; }
    this.last.set(this.q); this.lastR.set(this.root);
    if (Math.abs(this.leanS) + Math.abs(this.leanF) > 0.004) { qaxis(tq, 0, 0, 0, 1, -this.leanS); qaxis(tq, 4, 1, 0, 0, this.leanF); qmul(tq, 8, tq, 0, tq, 4); qmul(tq, 0, tq, 8, this.q, 0); this.q.set(tq.subarray(0, 4), 0); }
    this.fk(); this.head(dt); this.shoulders(); this.ik(); this.finish();
  }
  private last = new Float32Array(NB * 4); private lastR = new Float32Array(3);
  private fk(from = 0) {
    const J = this.joints, par = this.rig.parents;
    for (let i = from; i < NB; i++) {
      const p = par[i]; if (p < 0) { this.G.set(this.q.subarray(0, 4), 0); this.P[0] = this.root[0]; this.P[1] = this.root[1] + (J[1] - this.rig.joints[1]); this.P[2] = this.root[2]; continue; }
      qmul(this.G, i * 4, this.G, p * 4, this.q, i * 4); rotv(tv, 0, this.G, p * 4, J[i * 3] - J[p * 3], J[i * 3 + 1] - J[p * 3 + 1], J[i * 3 + 2] - J[p * 3 + 2]); this.P[i * 3] = this.P[p * 3] + tv[0]; this.P[i * 3 + 1] = this.P[p * 3 + 1] + tv[1]; this.P[i * 3 + 2] = this.P[p * 3 + 2] + tv[2];
    }
  }
  private head(dt: number) { // eyes on the ball
    let ty = 0, tp = 0; const l = this.look ?? AHEAD, k = 1 - this.actW * 0.6;
    if (l) { const hx = l.x - this.P[HEAD * 3], hy = l.y - this.P[HEAD * 3 + 1] - 0.08, hz = l.z - this.P[HEAD * 3 + 2]; rotv(tv, 0, this.G, CHEST * 4, 0, 0, 1); const cy = Math.atan2(tv[0], tv[2]); ty = angDiff(cy, Math.atan2(hx, hz)); if (Math.abs(ty) > 2.3) ty = 0; ty = clamp(ty, -1.25, 1.25) * k; rotv(tv, 0, this.G, HEAD * 4, 0, 0, 1); /* the clip already nods the head: aim from there */ const nod = clamp(-Math.atan2(tv[1], Math.hypot(tv[0], tv[2])), -0.6, 0.6); tp = clamp(clamp(-Math.atan2(hy, Math.hypot(hx, hz)), -0.5, 0.62) - nod * 0.9, -0.75, 0.62) * k; }
    this.yaw = damp(this.yaw, ty, 7, dt); this.pitch = damp(this.pitch, tp, 7, dt); if (Math.abs(this.yaw) + Math.abs(this.pitch) < 0.01) return;
    const parts: [number, number][] = [[CHEST, 0.18], [NECK, 0.38], [HEAD, 0.44]];
    for (const [b, w] of parts) { qaxis(tq, 0, 0, 1, 0, this.yaw * w); qaxis(tq, 4, Math.cos(this.yaw * 0.8), 0, -Math.sin(this.yaw * 0.8), this.pitch * w); qmul(tq, 8, tq, 0, tq, 4); this.preRotate(b, tq, 8); }
    this.fk();
  }
  /** hanging arms let the collarbones drop, raised arms lift them; the arms themselves keep pointing where they did */
  private shoulders() {
    const P = this.P; rotv(tv, 0, this.G, CHEST * 4, 0, 1, 0); const ux = tv[0], uy = tv[1], uz = tv[2]; rotv(tv, 0, this.G, CHEST * 4, 0, 0, 1); const fx = tv[0], fy = tv[1], fz = tv[2];
    for (const b of [L, Rr]) { const a = b.arm * 3, e = b.fore * 3, dx = P[e] - P[a], dy = P[e + 1] - P[a + 1], dz = P[e + 2] - P[a + 2], down = -(dx * ux + dy * uy + dz * uz) / (Math.hypot(dx, dy, dz) || 1), r = 0.23 * smooth(0.35, 0.95, down) * (b === L ? -1 : 1); if (Math.abs(r) < 0.004) continue; qaxis(tq, 0, fx, fy, fz, r); this.preRotate(b.clav, tq, 0); this.fk(b.clav); qaxis(tq, 0, fx, fy, fz, -r); this.preRotate(b.arm, tq, 0); this.fk(b.arm); }
  }
  /** apply a model-space rotation to bone b (children follow) */
  private preRotate(b: number, r: F, ri: number) {
    const p = this.rig.parents[b]; qmul(tq, 12, r, ri, this.G, b * 4); const g = this.G, i = p * 4; tv[8] = -g[i]; tv[9] = -g[i + 1]; tv[10] = -g[i + 2]; tv[11] = g[i + 3]; const t = tq.slice(12, 16); qmul(this.q, b * 4, tv, 8, t as F, 0); qnorm(this.q, b * 4);
  }
  /** two-bone IK: bring `end` to (x,y,z) with weight w, keeping the current bend plane */
  limb(up: number, lo: number, end: number, x: number, y: number, z: number, w: number) {
    const P = this.P, ax = P[up * 3], ay = P[up * 3 + 1], az = P[up * 3 + 2], ex = P[end * 3], ey = P[end * 3 + 1], ez = P[end * 3 + 2], tx = ex + (x - ex) * w, ty = ey + (y - ey) * w, tz = ez + (z - ez) * w;
    const kx = P[lo * 3], ky = P[lo * 3 + 1], kz = P[lo * 3 + 2], a = Math.hypot(kx - ax, ky - ay, kz - az), b = Math.hypot(ex - kx, ey - ky, ez - kz), d = clamp(Math.hypot(tx - ax, ty - ay, tz - az), Math.abs(a - b) + 0.03, a + b - 0.003);
    let ux = tx - ax, uy = ty - ay, uz = tz - az; const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul; let px = kx - ax, py = ky - ay, pz = kz - az; const dt = px * ux + py * uy + pz * uz; px -= ux * dt; py -= uy * dt; pz -= uz * dt; let pl = Math.hypot(px, py, pz); if (pl < 1e-3) { px = 0; py = 0; pz = 1; pl = 1; } px /= pl; py /= pl; pz /= pl;
    const ca = (a * a + d * d - b * b) / (2 * a * d), sa = Math.sqrt(Math.max(0, 1 - ca * ca)), nx = ax + (ux * ca + px * sa) * a, ny = ay + (uy * ca + py * sa) * a, nz = az + (uz * ca + pz * sa) * a, fx = ax + ux * d, fy = ay + uy * d, fz = az + uz * d;
    const foot = this.G.slice(end * 4, end * 4 + 4) as F;
    qbetween(tq, 0, (kx - ax) / a, (ky - ay) / a, (kz - az) / a, (nx - ax) / a, (ny - ay) / a, (nz - az) / a); this.preRotate(up, tq, 0); this.fk(up);
    const k2x = P[lo * 3], k2y = P[lo * 3 + 1], k2z = P[lo * 3 + 2], e2x = P[end * 3] - k2x, e2y = P[end * 3 + 1] - k2y, e2z = P[end * 3 + 2] - k2z, el = Math.hypot(e2x, e2y, e2z), gx = fx - k2x, gy = fy - k2y, gz = fz - k2z, gl = Math.hypot(gx, gy, gz);
    qbetween(tq, 0, e2x / el, e2y / el, e2z / el, gx / gl, gy / gl, gz / gl); this.preRotate(lo, tq, 0); this.fk(lo);
    // keep the foot or hand orientation
    const g = this.G, i = lo * 4; tv[8] = -g[i]; tv[9] = -g[i + 1]; tv[10] = -g[i + 2]; tv[11] = g[i + 3]; qmul(this.q, end * 4, tv, 8, foot, 0); qnorm(this.q, end * 4); this.fk(end);
  }
  private ik() {
    const P = this.P, s = this.strike; if (s && s.w > 0.01) { const b = s.bone === 'L' ? L : Rr; this.limb(b.thigh, b.shin, b.foot, s.x, Math.max(0.06, s.y), s.z, s.w); }
    const h = this.hands; if (h && h.w > 0.01) { this.limb(L.arm, L.fore, L.hand, h.x + 0.11, h.y, h.z, h.w); this.limb(Rr.arm, Rr.fore, Rr.hand, h.x - 0.11, h.y, h.z, h.w); }
    // never sink into the turf
    const ankle = this.joints[L.foot * 3 + 1], toe = this.joints[L.toe * 3 + 1]; let low = 1; for (const b of [L, Rr]) low = Math.min(low, P[b.foot * 3 + 1] - ankle * 0.9, P[b.toe * 3 + 1] - toe); if (low < 0) for (let i = 0; i < NB; i++) P[i * 3 + 1] -= low;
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
