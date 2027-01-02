import * as THREE from 'three';

// The city outside is a photograph, and a photograph ends. Past its edge the window shader mirrors
// it, so a line of sight that got there would show a bridge tower a second time. Here is the
// arithmetic that keeps every line of sight inside: which part of the pane a camera shows, how far
// across a photo the lines through it reach, and how little the photo has to turn (or, on a very
// wide screen, widen) for both of its edges to stay out of sight.
//
// Window space: metres, x to the right, y up, z out into the city; the pane is z = 0.

/** How a photo hangs outside: turned, tipped, and as wide as `half` = tan(half its angle). */
export interface Hang {
  yaw: number;
  pitch: number;
  half: number;
  /** inverse distance of its nearest plane (the trees below the terrace) */
  near: number;
}

/** The turn (radians) and the widening (1 = none) that keep a photo's edges out of sight. */
export interface Aim {
  turn: number;
  wide: number;
}

/** What stays hidden beyond each edge, as a share of the photo: swaying leaves reach a little further. */
const MARGIN = 0.006;
/** So wide and no wider: beyond this the pane is a mirror anyway. */
const WIDEST = 1.4;
const MAX = 12;

/** Lines of sight through the corners of the visible part of the pane. */
export class Sights {
  /** per line: where it passes the pane (x, y), and where it heads (x, y, z) */
  readonly lines: number[][] = [];
  count = 0;
  /** where the photos were taken from: from there nothing in them slides against anything else */
  readonly stand = new THREE.Vector3();
  private a: number[][] = Array.from({ length: MAX }, () => [0, 0, 0, 0, 0]);
  private b: number[][] = Array.from({ length: MAX }, () => [0, 0, 0, 0, 0]);
  private readonly vp = new THREE.Matrix4();
  private readonly v = new THREE.Vector4();

  clear(): this {
    this.count = 0;
    return this;
  }

  /**
   * Add what one camera sees: the pane cut off at the sides of the picture. Across a flat pane the
   * reach to the side is greatest at a corner, so the corners are all that is needed.
   */
  add(camera: THREE.PerspectiveCamera, centre: THREE.Vector3, width: number, height: number): this {
    const z = centre.z - camera.position.z;
    if (z > -1e-3) return this; // outside, or in the plane of the glass
    camera.updateMatrixWorld();
    this.vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    let n = 0;
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const px = (sx * width) / 2;
      const py = (sy * height) / 2;
      this.v.set(centre.x + px, centre.y + py, centre.z, 1).applyMatrix4(this.vp);
      const c = this.a[n++];
      c[0] = this.v.x;
      c[1] = this.v.y;
      c[2] = this.v.w;
      c[3] = px;
      c[4] = py;
    }
    for (let side = 0; side < 5 && n; side++) {
      const inside = (c: number[]) => (side === 0 ? c[2] - 1e-4 : side === 1 ? c[2] + c[0] : side === 2 ? c[2] - c[0] : side === 3 ? c[2] + c[1] : c[2] - c[1]);
      let m = 0;
      for (let i = 0; i < n; i++) {
        const p = this.a[i];
        const q = this.a[(i + 1) % n];
        const dp = inside(p);
        const dq = inside(q);
        if (dp >= 0) for (let k = 0; k < 5; k++) this.b[m][k] = p[k];
        if (dp >= 0) m++;
        if (dp < 0 !== dq < 0) {
          const t = dp / (dp - dq);
          for (let k = 0; k < 5; k++) this.b[m][k] = p[k] + (q[k] - p[k]) * t;
          m++;
        }
      }
      [this.a, this.b] = [this.b, this.a];
      n = m;
    }
    const ex = camera.position.x - centre.x;
    const ey = camera.position.y - centre.y;
    for (let i = 0; i < n; i++) {
      const line = (this.lines[this.count] ??= [0, 0, 0, 0, 0]);
      line[0] = this.a[i][3];
      line[1] = this.a[i][4];
      line[2] = line[0] - ex;
      line[3] = line[1] - ey;
      line[4] = -z;
      this.count++;
    }
    return this;
  }

  /** How far across a photo these lines reach: 0 its left edge, 1 its right. */
  reach(h: Hang, aim: Aim, out: [number, number]): [number, number] {
    const a = Math.cos(h.yaw + aim.turn);
    const b = Math.sin(h.yaw + aim.turn);
    const e = Math.cos(h.pitch);
    const f = Math.sin(h.pitch);
    const wide = 2 * h.half * aim.wide;
    out[0] = Infinity;
    out[1] = -Infinity;
    for (let i = 0; i < this.count; i++) {
      const [px, py, dx, dy, dz] = this.lines[i];
      const n = (a * dx + b * dz) / Math.max(-dy * f + (a * dz - b * dx) * e, 1e-3);
      const x = px - this.stand.x;
      const y = py - this.stand.y;
      const z = -this.stand.z;
      const shift = (a * x + b * z - n * (-y * f + (a * z - b * x) * e)) * h.near;
      out[0] = Math.min(out[0], 0.5 + Math.min(n, n + shift) / wide);
      out[1] = Math.max(out[1], 0.5 + Math.max(n, n + shift) / wide);
    }
    return out;
  }

  /** Turn a photo, starting from `from`, just as far as it takes to keep its edges out of sight. */
  aim(hang: Hang, from: Aim, out: Aim): Aim {
    out.turn = from.turn;
    out.wide = from.wide;
    if (!this.count) return out;
    const r: [number, number] = [0, 0];
    for (let i = 0; i < 8; i++) {
      const [lo, hi] = this.reach(hang, out, r);
      const left = MARGIN - lo;
      const right = hi - (1 - MARGIN);
      if (left < 1e-5 && right < 1e-5) break;
      const s = 2 * hang.half * out.wide;
      const angle = (u: number) => Math.atan((u - 0.5) * s);
      const from0 = angle(lo);
      const to0 = angle(hi);
      const most = angle(1 - MARGIN);
      if (to0 - from0 > 2 * most) {
        // more of the city in view than the photo holds: the middle of it, hung a little wider
        out.turn -= (from0 + to0) / 2;
        out.wide = Math.min((out.wide * Math.tan((to0 - from0) / 2)) / Math.tan(most), WIDEST);
      } else out.turn -= right > left ? to0 - most : from0 + most;
    }
    return out;
  }
}
