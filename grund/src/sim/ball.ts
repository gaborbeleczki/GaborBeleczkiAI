import { clamp, type V3, v3 } from '../core/math.ts';
import type { Solid, SolidSet } from './solids.ts';

/**
 * Football flight and turf physics (SI units, x = length, y = up, z = width).
 * Constants follow wind-tunnel work on modern match balls (Asai et al. 2007, Goff & Carré 2009):
 * drag drops sharply around 12-16 m/s, lift grows with the spin parameter r*w/v.
 */
export const R = 0.11, MASS = 0.43, G = 9.81;
const AREA = Math.PI * R * R, RHO = 1.2, K = (0.5 * RHO * AREA) / MASS;

export interface Surface { restitution: number; friction: number; roll: number }
export const SURFACES: Record<string, Surface> = {
  grass: { restitution: 0.62, friction: 0.5, roll: 0.075 },
  wet: { restitution: 0.56, friction: 0.3, roll: 0.058 },
  snow: { restitution: 0.42, friction: 0.42, roll: 0.105 },
  sand: { restitution: 0.24, friction: 0.7, roll: 0.17 },
  concrete: { restitution: 0.74, friction: 0.55, roll: 0.022 },
  dirt: { restitution: 0.6, friction: 0.55, roll: 0.045 },
};
export interface GoalFrame { x: number; halfW: number; h: number; depth: number }
export interface Bounds { goals: GoalFrame[]; walls?: { x: number; z: number; h: number }; boards?: { x: number; z: number; h: number }; solids?: SolidSet }

export const dragCoef = (v: number) => 0.19 + 0.26 / (1 + Math.exp((v - 13.5) / 1.6));
export const liftCoef = (s: number) => 0.36 * (1 - Math.exp(-3.4 * s));

export class Ball {
  p = v3(0, R, 0); v = v3(); w = v3();
  wind = v3(); surface: Surface = SURFACES.grass;
  /** set when something was hit during the last step */
  hit: { kind: 'bounce' | 'post' | 'net' | 'wall' | ''; speed: number; solid: Solid | null; bar: boolean } = { kind: '', speed: 0, solid: null, bar: false };
  inNet = 0; private t = 0; knuckle = 0;
  get speed() { return Math.hypot(this.v.x, this.v.y, this.v.z); }
  place(x: number, z: number, y = R) { this.p.x = x; this.p.y = y; this.p.z = z; this.v.x = this.v.y = this.v.z = 0; this.w.x = this.w.y = this.w.z = 0; this.inNet = 0; this.knuckle = 0; }
  copyFrom(b: Ball) { Object.assign(this.p, b.p); Object.assign(this.v, b.v); Object.assign(this.w, b.w); this.surface = b.surface; Object.assign(this.wind, b.wind); }

  step(dt: number, sub: number, bounds?: Bounds) {
    this.hit.kind = ''; this.hit.solid = null; this.hit.bar = false; const h = dt / sub; for (let i = 0; i < sub; i++) this.sub(h, bounds);
  }
  private sub(h: number, bounds?: Bounds) {
    const { p, v, w } = this; this.t += h;
    const grounded = p.y <= R + 0.004 && Math.abs(v.y) < 0.35;
    // --- aerodynamics relative to the wind
    const ax = v.x - this.wind.x, ay = v.y, az = v.z - this.wind.z, s = Math.sqrt(ax * ax + ay * ay + az * az);
    if (s > 0.05) {
      const kd = K * dragCoef(s) * s; v.x -= ax * kd * h; v.y -= ay * kd * h; v.z -= az * kd * h;
      const ws = Math.sqrt(w.x * w.x + w.y * w.y + w.z * w.z);
      if (ws > 0.5 && !grounded) {
        // Magnus: F = 1/2 rho A Cl v^2 (w x v)/|w x v|
        let cx = w.y * az - w.z * ay, cy = w.z * ax - w.x * az, cz = w.x * ay - w.y * ax; const cl = Math.sqrt(cx * cx + cy * cy + cz * cz);
        if (cl > 1e-6) { const f = (K * liftCoef((R * ws) / s) * s * s * h) / cl; v.x += cx * f; v.y += cy * f; v.z += cz * f; }
      }
      // almost no spin at high speed: seam-driven knuckling
      if (this.knuckle > 0 && s > 14 && ws < 8) { const k = this.knuckle * h * Math.min(1, (s - 14) / 8); v.z += Math.sin(this.t * 9.1 + 1.3) * k * 7; v.y += Math.sin(this.t * 7.3) * k * 4; }
    }
    const sd = Math.exp(-(grounded ? 1.5 : 0.12) * h); w.x *= sd; w.y *= sd; w.z *= sd;
    if (grounded) {
      p.y = R; v.y = 0; const gs = Math.sqrt(v.x * v.x + v.z * v.z);
      // slip at the contact point, converts to rolling
      const sx = v.x + w.z * R, sz = v.z - w.x * R, sl = Math.sqrt(sx * sx + sz * sz);
      if (sl > 0.12) {
        const f = Math.min(this.surface.friction * G * h, sl * 0.2857), ux = sx / sl, uz = sz / sl;
        v.x -= ux * f; v.z -= uz * f; w.z -= (ux * f * 2.5) / R; w.x += (uz * f * 2.5) / R;
      } else { w.z = -v.x / R; w.x = v.z / R; }
      if (gs > 0) { const d = Math.min(gs, this.surface.roll * G * (1 + gs * 0.02) * h), k = (gs - d) / gs; v.x *= k; v.z *= k; }
      if (gs < 0.05) { v.x = v.z = 0; w.x = w.z = 0; }
    } else v.y -= G * h;
    p.x += v.x * h; p.y += v.y * h; p.z += v.z * h;
    if (p.y < R && v.y < 0) {
      const vn = -v.y; p.y = R; let e = this.surface.restitution * (1 - clamp((vn - 4) * 0.012, 0, 0.16)); if (vn < 0.55) e = 0;
      // sliding or gripping contact (Garwin) with a thin-shell inertia of 2/3 m r^2
      const sx = v.x + w.z * R, sz = v.z - w.x * R, sl = Math.sqrt(sx * sx + sz * sz);
      if (sl > 1e-4) { const j = Math.min(this.surface.friction * (1 + e) * vn, sl * 0.4), ux = sx / sl, uz = sz / sl; v.x -= ux * j; v.z -= uz * j; w.z -= (ux * j * 1.5) / R; w.x += (uz * j * 1.5) / R; }
      v.y = vn * e; if (vn > 0.9) this.note('bounce', vn);
    }
    if (bounds) this.collide(bounds, h);
  }
  private note(kind: 'bounce' | 'post' | 'net' | 'wall', speed: number) { if (this.hit.kind === '' || this.hit.kind === 'bounce') { this.hit.kind = kind; this.hit.speed = speed; } }
  /** reflect from a surface point with outward normal n and penetration d */
  bounceOff(nx: number, ny: number, nz: number, d: number, e: number): number {
    const { p, v } = this; p.x += nx * d; p.y += ny * d; p.z += nz * d; const vn = v.x * nx + v.y * ny + v.z * nz;
    if (vn < 0) { const k = (1 + e) * vn; v.x -= nx * k; v.y -= ny * k; v.z -= nz * k; return -vn; } return 0;
  }
  private collide(b: Bounds, h: number) {
    const { p, v } = this;
    for (const g of b.goals) {
      const s = Math.sign(g.x), dx = (p.x - g.x) * s; if (dx < -0.6 || dx > g.depth + 1 || Math.abs(p.z) > g.halfW + 1 || p.y > g.h + 1) continue;
      const pr = 0.06, rr = R + pr;
      for (const side of [-1, 1]) { // posts
        const ex = p.x - (g.x + s * pr), ez = p.z - side * (g.halfW + pr), d = Math.sqrt(ex * ex + ez * ez);
        if (d < rr && p.y < g.h + pr && d > 1e-5) { const vn = this.bounceOff(ex / d, 0, ez / d, rr - d, 0.62); if (vn > 0.8) this.note('post', vn); }
      }
      { const ex = p.x - (g.x + s * pr), ey = p.y - (g.h + pr), d = Math.sqrt(ex * ex + ey * ey); if (d < rr && Math.abs(p.z) < g.halfW + pr && d > 1e-5) { const vn = this.bounceOff(ex / d, ey / d, 0, rr - d, 0.62); if (vn > 0.8) { this.note('post', vn); this.hit.bar = true; } } }
      // the net: a soft box behind the line that swallows energy from either side
      const top = g.h - Math.max(0, dx - 0.9) * 0.55, inside = dx > 0.1 && dx < g.depth + 0.25 && Math.abs(p.z) < g.halfW + 0.2 && p.y < top + 0.2;
      if (inside) {
        const soft = (pen: number, nx: number, ny: number, nz: number) => {
          if (pen <= 0) return; const vn = v.x * nx + v.y * ny + v.z * nz; if (this.inNet === 0) this.note('net', this.speed); this.inNet = 1;
          const a = (Math.min(pen, 0.8) * 45 - Math.min(vn, 0) * 30) * h, k = Math.exp(-7 * h); v.x = v.x * k + nx * a; v.y = v.y * k + ny * a; v.z = v.z * k + nz * a;
        };
        const was = this.wasInside; // decided by the side the ball came from
        const dir = was ? 1 : -1;
        soft((dx - (g.depth - 0.35)) * dir + (was ? 0 : 0.0), -s * dir, 0, 0);
        soft((Math.abs(p.z) - (g.halfW - 0.12)) * dir, 0, 0, -Math.sign(p.z) * dir);
        if (was) soft(p.y - (top - 0.12), 0, -1, 0);
      }
      this.wasInside = dx > 0.05 && dx < g.depth + 0.6 && Math.abs(p.z) < g.halfW + 0.4 && p.y < g.h + 0.4 ? this.wasInside || (dx < 0.45 && Math.abs(p.z) < g.halfW && p.y < g.h) : false;
    }
    if (b.solids) for (const q of b.solids.near(p.x, p.z)) {
      if (q.off || p.y > q.y1 + R || p.y < q.y0 - R) continue; const c = Math.cos(q.a ?? 0), n = Math.sin(q.a ?? 0), dx = p.x - q.x, dz = p.z - q.z; let nx = 0, ny = 0, nz = 0, d = 0; const top = q.y1 + R - p.y, bot = p.y - (q.y0 - R);
      if (q.r) { const l = Math.sqrt(dx * dx + dz * dz); d = q.r + R - l; if (d <= 0) continue; if (l > 1e-5) { nx = dx / l; nz = dz / l; } else nx = 1; }
      else { const lx = dx * c - dz * n, lz = dx * n + dz * c, ex = q.hx + R - Math.abs(lx), ez = q.hz + R - Math.abs(lz); if (ex <= 0 || ez <= 0) continue; if (ex < ez) { const s = Math.sign(lx) || 1; nx = s * c; nz = -s * n; d = ex; } else { const s = Math.sign(lz) || 1; nx = s * n; nz = s * c; d = ez; } }
      if (top < d && top < 0.3 && v.y <= 0) { nx = nz = 0; ny = 1; d = top; } else if (bot < d && q.y0 > R * 2 && bot < 0.3 && v.y > 0) { nx = nz = 0; ny = -1; d = bot; }
      const vn = this.bounceOff(nx, ny, nz, d, q.e ?? 0.55); if (vn > 0.6) { this.note('wall', vn); this.hit.solid = q; }
    }
    const wl = b.walls ?? b.boards;
    if (wl) {
      const e = b.walls ? 0.6 : 0.35; const inGoal = (z: number) => b.goals.some((g) => Math.abs(z) < g.halfW + 0.12 && p.y < g.h + 0.12 && Math.sign(g.x) === Math.sign(p.x));
      if (p.y < wl.h) {
        if (Math.abs(p.z) > wl.z - R && Math.abs(p.z) < wl.z + 0.5) { const s = -Math.sign(p.z), vn = this.bounceOff(0, 0, s, Math.abs(p.z) - (wl.z - R), e); if (vn > 1) this.note('wall', vn); }
        if (Math.abs(p.x) > wl.x - R && Math.abs(p.x) < wl.x + 0.5 && !inGoal(p.z)) { const s = -Math.sign(p.x), vn = this.bounceOff(s, 0, 0, Math.abs(p.x) - (wl.x - R), e); if (vn > 1) this.note('wall', vn); }
      }
    }
  }
  private wasInside = false;
}

// ---------- kick solvers: find the launch that reaches a target in the real flight model
const probe = new Ball();
export interface Launch { vx: number; vy: number; vz: number; wx: number; wy: number; wz: number; t: number }
/** how fast a rolling ball loses speed (m/s²) */
export const slowing = (v: number, s: Surface) => s.roll * G * (1 + v * 0.02) + K * dragCoef(v) * v * v;
/** ground pass: launch speed needed to roll `d` metres and arrive at `va` m/s, with travel time */
export function groundSpeed(d: number, va: number, s: Surface): { v: number; t: number } {
  // integrate backwards in time from the arrival speed
  let v = va, x = 0, t = 0; const h = 1 / 60;
  while (x < d && t < 6) { v += (s.roll * G * (1 + v * 0.02) + K * dragCoef(v) * v * v) * h; x += v * h; t += h; }
  return { v: v * 1.02, t };
}
/** simulate a launch; calls back every 1/60 s until it returns true */
export function fly(from: V3, l: Launch, surface: Surface, wind: V3, cb: (b: Ball, t: number) => boolean, max = 5) {
  probe.place(from.x, from.z, from.y); probe.v.x = l.vx; probe.v.y = l.vy; probe.v.z = l.vz; probe.w.x = l.wx; probe.w.y = l.wy; probe.w.z = l.wz; probe.surface = surface; probe.wind.x = wind.x; probe.wind.z = wind.z;
  for (let t = 0; t < max; t += 1 / 60) { probe.step(1 / 60, 2); if (cb(probe, t + 1 / 60)) return; }
}
/**
 * Lofted or driven kick through a target point. `speed` fixes the pace, or pass 0 with `loft` (radians) to fix the angle.
 * spin: side = curl (+ bends to the kicker's right), top = topspin(+)/backspin(-), in rad/s.
 */
export function solveKick(from: V3, to: V3, o: { speed?: number; loft?: number; side?: number; top?: number }, surface: Surface, wind: V3): Launch {
  const d = Math.hypot(to.x - from.x, to.z - from.z) || 0.01, az0 = Math.atan2(to.z - from.z, to.x - from.x);
  let az = az0, el = o.loft ?? 0.15, v = o.speed || Math.sqrt((G * d) / Math.max(0.2, Math.sin(2 * (o.loft ?? 0.6)))) * 1.12; const side = o.side ?? 0, top = o.top ?? 0;
  const mk = (): Launch => { const c = Math.cos(el), dx = Math.cos(az), dz = Math.sin(az); return { vx: v * c * dx, vy: v * Math.sin(el), vz: v * c * dz, wx: dz * top, wy: -side, wz: -dx * top, t: 0 }; };
  let l = mk();
  for (let i = 0; i < 9; i++) {
    l = mk(); let hy = 0, hoff = 0, ht = 0, reach = 0; const ux = Math.cos(az0), uz = Math.sin(az0);
    fly(from, l, surface, wind, (b, t) => { const fx = b.p.x - from.x, fz = b.p.z - from.z, along = fx * ux + fz * uz; if (along > d) { hy = b.p.y; hoff = -fx * uz + fz * ux; ht = t; reach = along; return true; } if (t > 0.1 && b.hit.kind === 'bounce' && b.p.y < 0.2) { reach = along; hy = -(d - along) * 0.6; hoff = -fx * uz + fz * ux; ht = t; return true; } reach = along; ht = t; return false; });
    l.t = ht; const ey = to.y - hy;
    if (Math.abs(ey) < 0.05 && Math.abs(hoff) < 0.05) break;
    az -= Math.atan2(hoff, Math.max(reach, 1)) * 0.95;
    if (o.speed) el = clamp(el + Math.atan2(ey, d) * 0.85, -0.05, 1.25); else v = clamp(v * (1 + clamp(ey / d, -0.3, 0.3) * 0.75), 3, 40);
  }
  return l;
}
