/** The way into a city: through the clouds, in over the roofs with the landmark in view, down to the square and behind the hero. */
import * as THREE from 'three';
import { clamp } from '../core/math.ts';
import type { CamPose } from '../render/matchview.ts';
import type { Solid } from '../sim/solids.ts';
import type { City } from './city.ts';

/** place of the camera and what it looks at */
export type Shot = [x: number, y: number, z: number, tx: number, ty: number, tz: number];
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);

export class Arrival {
  k = 0; dur: number; done = false; /** middle of what is seen, for shadows and lamps */ focus = new THREE.Vector3(); private p: THREE.CatmullRomCurve3; private t: THREE.CatmullRomCurve3; private c: City; private last: Shot; private quick = 0;
  /** `end`: where the camera of the game waits */
  constructor(c: City, end: CamPose, full: boolean) {
    this.c = c; const S = c.def.fly, E: Shot = [...end.p, ...end.t], dx = end.p[0] - end.t[0], dz = end.p[2] - end.t[2], l = Math.hypot(dx, dz) || 1; const over: Shot = [end.t[0] + (dx / l) * 15, 13, end.t[2] + (dz / l) * 15, end.t[0] - (dx / l) * 5, 1, end.t[2] - (dz / l) * 5], K = [...(full ? S : S.slice(-1)), over, E]; this.last = E; this.dur = full ? 9.5 : 4.6;
    const v = (q: Shot, o: 0 | 3) => new THREE.Vector3(q[o], q[o + 1], q[o + 2]), mk = (o: 0 | 3) => new THREE.CatmullRomCurve3(K.map((q) => v(q, o)), false, 'centripetal'); this.p = mk(0); this.t = mk(3);
    // never through a house: lift the nearest corner of the path until it is clear
    for (let n = 0; n < 40; n++) { let hit = -1, by = 0; for (let i = 0; i <= 90; i++) { const u = i / 90, q = this.p.getPoint(u), h = this.roof(q.x, q.z, 1.6 + 2 * (1 - u)) + 1.2; if (h > 1.3 && q.y < h && h - q.y > by) { by = h - q.y; hit = u; } } if (hit < 0) break; const P = this.p.points, i = clamp(Math.round(hit * (P.length - 1)), 0, P.length - 2); P[i].y += by + 0.5; this.p.updateArcLengths(); }
    this.pose(0);
  }
  private roof(x: number, z: number, m: number) { let h = 0; for (const s of this.c.solids.all as Solid[]) if (s.tag === 'house' && Math.abs(x - s.x) < s.hx + m && Math.abs(z - s.z) < s.hz + m) h = Math.max(h, s.y1); return h; }
  skip() { if (!this.quick && this.k < this.dur - 0.7) this.quick = 1; }
  /** 0..1 along the way */ get u() { return clamp(this.k / this.dur, 0, 1); }
  /** `end` moves with the hero and is met exactly */
  pose(dt: number, end?: CamPose): CamPose {
    this.k += dt * (this.quick ? 5 : 1); const u = this.u, e = ease(Math.min(1, u * 1.02)), a = this.p.getPoint(e), b = this.t.getPoint(e); if (end) { const w = clamp((u - 0.62) / 0.38, 0, 1), s = w * w * (3 - 2 * w), L = this.last; a.x += (end.p[0] - L[0]) * s; a.y += (end.p[1] - L[1]) * s; a.z += (end.p[2] - L[2]) * s; b.x += (end.t[0] - L[3]) * s; b.y += (end.t[1] - L[4]) * s; b.z += (end.t[2] - L[5]) * s; }
    if (u >= 1) this.done = true; const c = this.c, d = b.clone().sub(a), g = d.y < -0.02 ? Math.min(1, -a.y / d.y) : 1; this.focus.set(clamp(a.x + d.x * g, c.x0, c.x1), 0, clamp(a.z + d.z * g, c.z0, c.z1)).lerp(new THREE.Vector3(end?.t[0] ?? 0, 0, end?.t[2] ?? 0), clamp((u - 0.5) / 0.3, 0, 1));
    return { p: [a.x, a.y, a.z], t: [b.x, b.y, b.z], fov: 50 + ((end?.fov ?? 54) - 50) * clamp((u - 0.6) / 0.4, 0, 1), sm: 200, st: 200, yaw: end?.yaw ?? Math.PI };
  }
}
