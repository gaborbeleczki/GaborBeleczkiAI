/** static obstacles of the open world: upright boxes (optionally turned) and cylinders */
export interface Solid { x: number; z: number; /** half sizes; hz ignored when r is set */ hx: number; hz: number; r?: number; /** rotation in radians */ a?: number; y0: number; y1: number; /** bounciness */ e?: number; tag?: string; off?: boolean; /** people walk through (nets, signs above) */ soft?: boolean; id?: number }
export const box = (x: number, z: number, w: number, d: number, h: number, o: Partial<Solid> = {}): Solid => ({ x, z, hx: w / 2, hz: d / 2, y0: 0, y1: h, ...o });
export const cyl = (x: number, z: number, r: number, h: number, o: Partial<Solid> = {}): Solid => ({ x, z, hx: r, hz: r, r, y0: 0, y1: h, ...o });
/** buckets so that a ball in a big district only looks at its neighbours */
export class SolidSet {
  all: Solid[] = []; /** moving things: trams, buses */ dyn: Solid[] = []; private g = new Map<number, Solid[]>(); private S = 8;
  constructor(l: Solid[] = []) { for (const s of l) this.add(s); }
  private k(i: number, j: number) { return (i + 512) * 1024 + (j + 512); }
  add(s: Solid) { s.id = this.all.length; this.all.push(s); const R = s.r ?? (s.a ? Math.hypot(s.hx, s.hz) : 0), rx = R || s.hx, rz = R || s.hz, S = this.S; for (let i = Math.floor((s.x - rx - 0.6) / S); i <= Math.floor((s.x + rx + 0.6) / S); i++) for (let j = Math.floor((s.z - rz - 0.6) / S); j <= Math.floor((s.z + rz + 0.6) / S); j++) { const q = this.k(i, j); const c = this.g.get(q); if (c) c.push(s); else this.g.set(q, [s]); } return s; }
  /** take solids out again */
  drop(l: Solid[]) { const d = new Set(l); for (const s of l) s.off = true; for (const [k, c] of this.g) if (c.some((s) => d.has(s))) this.g.set(k, c.filter((s) => !d.has(s))); this.dyn = this.dyn.filter((s) => !d.has(s)); this.all = this.all.filter((s) => !d.has(s)); }
  near(x: number, z: number): Solid[] { const l = this.g.get(this.k(Math.floor(x / this.S), Math.floor(z / this.S))) ?? EMPTY; return this.dyn.length ? l.concat(this.dyn) : l; }
  /** push a standing circle out of everything; returns true if it touched something */
  push(p: { x: number; z: number; vx?: number; vz?: number }, r: number): boolean {
    let hit = false; for (let it = 0; it < 2; it++) for (const s of this.near(p.x, p.z)) {
      if (s.off || s.soft || s.y0 > 1.5 || s.y1 < 0.3) continue; let nx = 0, nz = 0, d = 0; if (s.r) { const dx = p.x - s.x, dz = p.z - s.z, l = Math.hypot(dx, dz); if (l >= s.r + r) continue; if (l < 1e-4) nx = 1; else { nx = dx / l; nz = dz / l; } d = s.r + r - l; }
      else { const c = Math.cos(s.a ?? 0), n = Math.sin(s.a ?? 0), dx = p.x - s.x, dz = p.z - s.z, lx = dx * c - dz * n, lz = dx * n + dz * c, qx = Math.max(-s.hx, Math.min(s.hx, lx)), qz = Math.max(-s.hz, Math.min(s.hz, lz)); let ex = lx - qx, ez = lz - qz, l = Math.hypot(ex, ez); if (l >= r) continue; if (l > 1e-5) { ex /= l; ez /= l; d = r - l; } else { const ax = s.hx - Math.abs(lx), az = s.hz - Math.abs(lz); if (ax < az) { ex = Math.sign(lx) || 1; ez = 0; d = ax + r; } else { ex = 0; ez = Math.sign(lz) || 1; d = az + r; } } nx = ex * c + ez * n; nz = -ex * n + ez * c; }
      p.x += nx * d; p.z += nz * d; hit = true; if (p.vx !== undefined) { const v = p.vx * nx + p.vz! * nz; if (v < 0) { p.vx -= v * nx; p.vz! -= v * nz; } }
    } return hit;
  }
  /** distance along a ray until something solid, for the camera */
  ray(x: number, y: number, z: number, dx: number, dy: number, dz: number, max: number, r = 0.25): number { for (let t = 0.4; t < max; t += 0.35) { const X = x + dx * t, Y = y + dy * t, Z = z + dz * t; for (const s of this.near(X, Z)) { if (s.off || s.soft || Y < s.y0 - r || Y > s.y1 + r) continue; if (s.r ? Math.hypot(X - s.x, Z - s.z) < s.r + r : inBox(s, X, Z, r)) { if (s.r && s.r < 0.45) continue; return Math.max(0.6, t - 0.4); } } } return max; }
  /** nothing solid at a point in the air */
  clear(x: number, y: number, z: number, r: number) { for (const s of this.near(x, z)) if (!s.off && !s.soft && y > s.y0 - r && y < s.y1 + r && (s.r ? Math.hypot(x - s.x, z - s.z) < s.r + r : inBox(s, x, z, r))) return false; return true; }
  free(x: number, z: number, r: number) { for (const s of this.near(x, z)) if (!s.off && !s.soft && s.y0 < 1.5 && s.y1 > 0.3 && (s.r ? Math.hypot(x - s.x, z - s.z) < s.r + r : inBox(s, x, z, r))) return false; return true; }
}
const EMPTY: Solid[] = []; const inBox = (s: Solid, x: number, z: number, r: number) => { const c = Math.cos(s.a ?? 0), n = Math.sin(s.a ?? 0), dx = x - s.x, dz = z - s.z; return Math.abs(dx * c - dz * n) < s.hx + r && Math.abs(dx * n + dz * c) < s.hz + r; };
