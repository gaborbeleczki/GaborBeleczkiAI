/**
 * What lies beyond the streets one can walk. The streets run on, blocks of houses fill the land between them, rivers and
 * beaches keep their course and parks stay open round the landmarks, so that a city reaches the horizon from every roof.
 */
import { Rng } from '../core/math.ts';
import type { City } from './city.ts';
import { BAY, FLOOR } from './facade.ts';
import { Geo, K, rgb } from './mesh.ts';

const CELL = 8;
export interface Land {
  /** cells between two streets, west to east and north to south */ bx?: number; bz?: number;
  /** lowest and highest house, how deep they are */ fl?: [number, number]; deep?: number;
  /** x where the land on the other side of the river starts */ bank?: number;
  /** what stands or grows in places kept clear: x0, z0, x1, z1, kind of ground */ zones?: [number, number, number, number, string][];
  /** share of houses with a flat roof */ flat?: number; /** colours of the walls out there */ tints?: string[];
  /** haze and heights of far quarters */ far?: [number, number];
}
/** a straight stretch of road: start, direction, length */
export interface Street { x: number; z: number; dx: number; dz: number; len: number }
type C3 = [number, number, number];
const isH = (c: string) => c >= '1' && c <= '9';
/** the four quarters, so that what is behind the camera costs nothing */
const quarter = (x: number, z: number) => (Math.abs(x) > Math.abs(z) ? (x > 0 ? 1 : 3) : z > 0 ? 2 : 0);

export class Sprawl {
  /** walls per quarter and style, everything else per quarter */ walls: Geo[][]; rest: Geo[]; trees = 0; houses = 0; private c: City; private r: Rng; private L: Land; private N: number; private cols: Record<'n' | 's', Map<number, string>>; private rows: Record<'w' | 'e', Map<number, string>>; private wet = { w: -1e9, e: 1e9, s: 1e9 }; private side: C3;
  reach: number;
  constructor(c: City, reach: number) {
    const { def, nx, nz } = c, L = (this.L = def.land ?? {}), bx = L.bx ?? 8, bz = L.bz ?? 7; this.c = c; this.r = new Rng(def.seed * 17 + 3); this.reach = reach; const N = (this.N = Math.round(reach / CELL)), q = () => new Geo(); this.walls = [0, 1, 2, 3].map(() => def.styles.map(q)); this.rest = [0, 1, 2, 3].map(q); this.side = rgb(def.sideCol ?? (def.side === 'brick' ? '#8d4c35' : '#b9ae9c'));
    const paved = def.map.some((m) => m.includes('=')) ? '=' : '.';
    /** streets that leave the map run on, wide gaps get a side street, further ones follow at the pace of the city */
    const run = (n: number, f: (k: number) => string, step: number) => { const on: number[] = [], m = new Map<number, string>(); for (let k = 0; k < n; k++) { const a = f(k); if (a === '=' || (a === '.' && isH(f(k - 1)) && isH(f(k + 1)))) { on.push(k); m.set(k, a); } } if (!on.length) on.push(-1), m.set(-1, paved); for (let k = 1; k < on.length; k++) { const g = on[k] - on[k - 1], p = Math.round(g / (step + 1)); for (let i = 1; i < p; i++) m.set(Math.round(on[k - 1] + (g * i) / p), paved); } for (let k = on[0] - step - 1; k >= -N; k -= step + 1) m.set(k, paved); for (let k = on[on.length - 1] + step + 1; k < n + N; k += step + 1) m.set(k, paved); return m; };
    const cn = run(nx, (i) => c.at(i, 0), bx), cs = run(nx, (i) => c.at(i, nz - 1), bx), rw = run(nz, (j) => c.at(0, j), bz), re = run(nz, (j) => c.at(nx - 1, j), bz); const mix = (a: Map<number, string>, b: Map<number, string>, n: number) => { const m = new Map<number, string>(); for (const [k, v] of a) if (k < 0 || k >= n) m.set(k, v); for (const [k, v] of b) if (k >= 0 && k < n) m.set(k, v); return m; }; this.cols = { n: cn, s: mix(cn, cs, nx) }; const base = def.outer.w === 'water' ? re : rw; this.rows = { w: mix(base, rw, nz), e: mix(base, re, nz) };
    const o = def.outer; if (o.w === 'water') { let i = 0; while (c.at(i, 0) === 'w') i++; this.wet.w = i; } if (o.e === 'water') { let i = nx - 1; while (c.at(i, 0) === 'w') i--; this.wet.e = i + 1; } if (o.s === 'water') { let j = nz - 1; while (c.at(0, j) === 'w') j--; this.wet.s = j + 1; }
  }
  private col(i: number, j: number) { return (j < 0 ? this.cols.n : this.cols.s).get(i); } private row(i: number, j: number) { return (i < 0 ? this.rows.w : this.rows.e).get(j); }
  /** ground at a cell outside the map: = street, . pavement, h houses, g lawn, T trees, s sand, c square, d dirt, w water */
  kind(i: number, j: number): string {
    const { c, L, wet } = this, { def, nx, nz } = c, x = c.cx(i), z = c.cz(j), ein = i >= 0 && i < nx, jin = j >= 0 && j < nz; if (ein && jin) return ' ';
    if (i < wet.w) { if (L.bank === undefined || x > L.bank) return 'w'; } if (i >= wet.e || j >= wet.s) return 'w'; for (const [x0, z0, x1, z1, k] of L.zones ?? []) if (x > x0 && x < x1 && z > z0 && z < z1) return k;
    if (ein || jin) { const e = c.at(ein ? i : i < 0 ? 0 : nx - 1, jin ? j : j < 0 ? 0 : nz - 1), coast = (e_: string) => (isH(e_) ? 'h' : e_ === 't' || e_ === 'b' ? '.' : e_); if (e === 's' || e === 'S') return 's'; if (ein && wet.w > 0 && i < wet.w + 5) { let k = i; while (k > wet.w && c.at(k, j < 0 ? 0 : nz - 1) !== '=') k--; if (k === wet.w && e !== '=') return coast(e); } if (ein && wet.e < 1e8) { let k = i; while (k < wet.e && c.at(k, j < 0 ? 0 : nz - 1) !== '=') k++; if (k >= wet.e && e !== '=') return coast(e); } if (jin && wet.s < 1e8) { let k = j; while (k < wet.s && c.at(i < 0 ? 0 : nx - 1, k) !== '=') k++; if (k >= wet.s && e !== '=') return coast(e); } }
    const a = this.col(i, j), b = this.row(i, j); return a === '=' || b === '=' ? '=' : a || b ? '.' : def.outer[j < 0 ? 'n' : j >= nz ? 's' : i < 0 ? 'w' : 'e'] === 'hill' ? 'g' : 'h';
  }
  /** lays streets, lawns and yards, in as few pieces as possible */
  ground(g: Geo, look: (k: string) => [number, string]) {
    const { c, N } = this, { nx, nz } = c, open = new Map<string, number>(), put = (key: string, j0: number, j1: number) => { const [a, b, k] = key.split(','), [q, col] = look(k), x0 = c.ox + +a * CELL, x1 = c.ox + +b * CELL, z0 = c.oz + j0 * CELL, z1 = c.oz + j1 * CELL; g.quad([x0, -0.012, z1], [x1, -0.012, z1], [x1, -0.012, z0], [x0, -0.012, z0], rgb(col), q); };
    for (let j = -N; j <= nz + N; j++) { const now = new Set<string>(); if (j < nz + N) for (let i = -N; i < nx + N; ) { const k = this.kind(i, j); let e = i + 1; while (e < nx + N && this.kind(e, j) === k) e++; if (k !== ' ' && k !== 'w') now.add(`${i},${e},${k}`); i = e; } for (const [k, j0] of open) if (!now.has(k)) { put(k, j0, j); open.delete(k); } for (const k of now) if (!open.has(k)) open.set(k, j); }
  }
  /** land that no longer shows any streets */
  plains(g: Geo, look: (k: string) => [number, string], R = 4200) {
    const { c, N, L, wet } = this, x0 = c.ox - N * CELL, x1 = c.ox + (c.nx + N) * CELL, z0 = c.oz - N * CELL, z1 = c.oz + (c.nz + N) * CELL, [q, col] = look('h'), lay = (a: number, b: number, d: number, e: number) => { if (d > a && e > b) g.quad([a, -0.03, e], [d, -0.03, e], [d, -0.03, b], [a, -0.03, b], rgb(col), q); }; const zs = wet.s < 1e8 ? c.oz + wet.s * CELL : R, I: [number, number][] = wet.w > 0 ? [...(L.bank !== undefined ? [[-R, L.bank] as [number, number]] : []), [c.ox + wet.w * CELL, R]] : wet.e < 1e8 ? [[-R, c.ox + wet.e * CELL]] : [[-R, R]];
    for (const [a, b] of I) { lay(a, -R, b, Math.min(z0, zs)); lay(a, Math.min(z1, zs), b, zs); lay(a, z0, Math.min(b, x0), Math.min(z1, zs)); lay(Math.max(a, x1), z0, b, Math.min(z1, zs)); }
  }
  /** embankments that follow the river or the bay */
  coast(col: string, y0: number) {
    const { c, N, L, wet } = this, z0 = c.oz, z1 = c.oz + c.nz * CELL, R = this.reach + 500, wall = (x: number, a: number, b: number) => { for (let z = a; z < b - 1; ) { const e = Math.min(b, Math.abs(z) < 500 ? z + 40 : z + 200), m = (z + e) / 2, g = this.rest[quarter(x, m)]; g.box(x, y0, m, 0.5, -y0, e - z, col, K.stone); g.box(x, 0, m, 0.38, 0.82, e - z, col, K.stone); g.box(x, 0.82, m, 0.52, 0.12, e - z, '#b9b2a2', K.stone, { bottom: true }); z = e; } }; void N;
    if (wet.w > 0) { const x = c.ox + wet.w * CELL; wall(x, -R, z0); wall(x, z1, R); if (L.bank !== undefined) wall(L.bank, -R, R); } if (wet.e < 1e8 && c.at(wet.e - 1, 0) !== 's') { const x = c.ox + wet.e * CELL; wall(x, -R, z0); wall(x, z1, R); }
  }
  /** every stretch of road out there; those that come out of the map start `gap` metres further on */
  streets(gap: number, min = 48): Street[] {
    const { c, N } = this, { nx, nz } = c, R: Street[] = [], scan = (a: number, b: number, on: (k: number) => boolean, inside: [number, number] | null, mk: (k: number, len: number) => Street) => { let s = NaN; for (let k = a; k <= b; k++) { const y = k < b && on(k); if (y && Number.isNaN(s)) s = k; if (!y && !Number.isNaN(s)) { let p = s * CELL, q = k * CELL; if (inside) { if (s === inside[1]) p += gap; if (k === inside[0]) q -= gap; } if (q - p >= min) R.push(mk(p, q - p)); s = NaN; } } };
    const cs = new Set([...this.cols.n, ...this.cols.s].filter(([, v]) => v === '=').map(([k]) => k)), rs = new Set([...this.rows.w, ...this.rows.e].filter(([, v]) => v === '=').map(([k]) => k)); for (const i of cs) scan(-N, nz + N, (j) => this.kind(i, j) === '=', i >= 0 && i < nx ? [0, nz] : null, (p, len) => ({ x: c.cx(i), z: c.oz + p, dx: 0, dz: 1, len })); for (const j of rs) scan(-N, nx + N, (i) => this.kind(i, j) === '=', j >= 0 && j < nz ? [0, nx] : null, (p, len) => ({ x: c.ox + p, z: c.cz(j), dx: 1, dz: 0, len })); return R;
  }
  /** how far a road goes on from the edge of the map, in metres */
  onward(i: number, j: number, dx: number, dz: number) { let k = 1; while (k < this.N && this.kind(i + dx * k, j + dz * k) === '=') k++; return (k - 1) * CELL; }
  private free(x0: number, z0: number, x1: number, z1: number) { const { c } = this; for (const x of [x0 + 0.5, (x0 + x1) / 2, x1 - 0.5]) for (const z of [z0 + 0.5, (z0 + z1) / 2, z1 - 0.5]) { const [i, j] = c.cell(x, z); if (this.kind(i, j) !== 'h') return false; } return true; }
  /** one house: a wall is one piece whose windows the material works out, plus a roof that is worth looking at */
  house(x: number, z: number, w: number, d: number, fl: number, si: number, ends: [number, number], alongX: boolean, plain = false) {
    const { c, r, side } = this, { def } = c, q = quarter(x, z), W = this.walls[q][si], g = this.rest[q], t = rgb(r.pick(this.L.tints ?? def.tints)), k = 0.86 + r.next() * 0.22, col: C3 = [t[0] * k, t[1] * k, t[2] * k], H = fl * FLOOR + 0.25, id = fl + r.next() * 0.98; this.houses++;
    const S: [number, number, number, number, number][] = [[x, z + d / 2, 0, w, alongX ? -1 : ends[1]], [x, z - d / 2, Math.PI, w, alongX ? -1 : ends[0]], [x + w / 2, z, Math.PI / 2, d, alongX ? ends[1] : -1], [x - w / 2, z, -Math.PI / 2, d, alongX ? ends[0] : -1]];
    for (const [sx, sz, a, len, nb] of S) { if (nb >= fl) continue; if (nb > 0) { const y = nb * FLOOR; g.at(sx, 0, sz, a, () => g.quad([-len / 2, y, 0], [len / 2, y, 0], [len / 2, H, 0], [-len / 2, H, 0], side, def.side === 'brick' ? K.brick : K.plaster)); continue; } const n = Math.max(1, Math.round(len / BAY)); W.at(sx, 0, sz, a, () => W.quad([-len / 2, 0, 0], [len / 2, 0, 0], [len / 2, H, 0], [-len / 2, H, 0], col, id, [0, 0, n, fl])); }
    const flat = r.chance(this.L.flat ?? (def.roof === 'flat' ? 1 : def.roof === 'gable' ? 0.08 : 0.35)), rc = r.pick(def.roofCol); if (flat) { const m = rgb(def.roof === 'flat' ? '#8d877b' : '#7d7a72'), v = 0.8 + r.next() * 0.45; g.quad([x - w / 2, H, z + d / 2], [x + w / 2, H, z + d / 2], [x + w / 2, H, z - d / 2], [x - w / 2, H, z - d / 2], [m[0] * v, m[1] * v, m[2] * v], K.stone); if (plain) return; const P = 0.7, cc = rgb(def.cornice ?? '#cfc6b4'); g.quad([x - w / 2, H, z - d / 2 + 0.3], [x + w / 2, H, z - d / 2 + 0.3], [x + w / 2, H + P, z - d / 2 + 0.3], [x - w / 2, H + P, z - d / 2 + 0.3], cc, K.plaster); g.quad([x + w / 2, H, z + d / 2 - 0.3], [x - w / 2, H, z + d / 2 - 0.3], [x - w / 2, H + P, z + d / 2 - 0.3], [x + w / 2, H + P, z + d / 2 - 0.3], cc, K.plaster); g.quad([x - w / 2 + 0.3, H, z + d / 2], [x - w / 2 + 0.3, H, z - d / 2], [x - w / 2 + 0.3, H + P, z - d / 2], [x - w / 2 + 0.3, H + P, z + d / 2], cc, K.plaster); g.quad([x + w / 2 - 0.3, H, z - d / 2], [x + w / 2 - 0.3, H, z + d / 2], [x + w / 2 - 0.3, H + P, z + d / 2], [x + w / 2 - 0.3, H + P, z - d / 2], cc, K.plaster); for (const [a, b, e, f] of [[0, d / 2 - 0.15, w, 0.3], [0, -d / 2 + 0.15, w, 0.3], [w / 2 - 0.15, 0, 0.3, d], [-w / 2 + 0.15, 0, 0.3, d]]) g.quad([x + a - e / 2, H + P, z + b + f / 2], [x + a + e / 2, H + P, z + b + f / 2], [x + a + e / 2, H + P, z + b - f / 2], [x + a - e / 2, H + P, z + b - f / 2], cc, K.plaster); for (const [sx, sz, a, len] of S) g.at(sx, 0, sz, a, () => g.quad([-len / 2, H, 0], [len / 2, H, 0], [len / 2, H + P, 0], [-len / 2, H + P, 0], cc, K.plaster)); g.box(x + (r.next() - 0.5) * w * 0.5, H, z + (r.next() - 0.5) * d * 0.4, 2.6, 2.4, 3, def.sideCol ?? '#a3937c', K.plaster); if (r.chance(0.5)) g.box(x + (r.next() - 0.5) * w * 0.7, H, z + (r.next() - 0.5) * d * 0.6, 1.5, 1.1, 1.2, r.pick(['#b7bab8', '#5b6064', '#2b5f8c', '#8c5a3a']), K.metal); return; }
    const lx = alongX, a = lx ? 0 : Math.PI / 2, W0 = lx ? w : d, D0 = lx ? d : w, h = D0 * 0.3; const st = def.styles[si], wb = rgb(st.base ?? '#e9e6df'), open = !plain && ends.includes(0); g.gable(x, H, z, W0, D0, h, plain ? 0 : 0.5, rc, a, open ? [wb[0] * col[0], wb[1] * col[1], wb[2] * col[2]] : side, K.roof, (open ? st.wall : def.side) === 'brick' ? K.brick : K.plaster); if (plain) return; for (let i = r.int(3); i >= 0; i--) { const u = (r.next() - 0.5) * W0 * 0.7, v = (r.next() - 0.5) * D0 * 0.25; g.box(x + (lx ? u : v), H + h * 0.4, z + (lx ? v : u), 0.6, h * 0.6 + 1.2, 1, '#9a5a41', K.brick); }
  }
  /** a line of houses, wall to wall */
  private line(x0: number, z0: number, x1: number, z1: number, alongX: boolean, base: number, plain: boolean) {
    const { r, c } = this, len = alongX ? x1 - x0 : z1 - z0, n = Math.max(1, Math.round(len / (13 + r.next() * 5))), [lo, hi] = this.L.fl ?? c.def.outerH ?? [3, 6]; let cuts = [0]; for (let i = 1; i < n; i++) cuts.push((i + (r.next() - 0.5) * 0.5) / n); cuts.push(1); const H = cuts.slice(1).map(() => Math.max(lo, Math.min(hi, base + r.int(3) - 1))), box = (i: number) => (alongX ? [x0 + len * cuts[i], z0, x0 + len * cuts[i + 1], z1] : [x0, z0 + len * cuts[i], x1, z0 + len * cuts[i + 1]]) as [number, number, number, number], on = H.map((_, i) => this.free(...box(i))), nb = (i: number) => (i < 0 || i >= n || !on[i] ? 0 : H[i]);
    for (let i = 0; i < n; i++) if (on[i]) { const [a, b, d, e] = box(i); this.house((a + d) / 2, (b + e) / 2, d - a, e - b, H[i], r.int(c.def.styles.length), [nb(i - 1), nb(i + 1)], alongX, plain); }
  }
  /** houses round a yard, or back to back where there is no room for one */
  private block(x0: number, z0: number, x1: number, z1: number) {
    const { r, L, c } = this, w = x1 - x0, d = z1 - z0, D = L.deep ?? 12, [lo, hi] = L.fl ?? c.def.outerH ?? [3, 6], base = lo + r.int(hi - lo + 1), far = Math.max(Math.abs((x0 + x1) / 2), Math.abs((z0 + z1) / 2)) > 260; if (Math.min(w, d) < 8) return;
    if (Math.min(w, d) <= 20) { this.line(x0, z0, x1, z1, w >= d, base, far); return; } if (Math.min(w, d) <= D * 2 + 7) { if (w >= d) { this.line(x0, z0, x1, (z0 + z1) / 2, true, base, far); this.line(x0, (z0 + z1) / 2, x1, z1, true, base, far); } else { this.line(x0, z0, (x0 + x1) / 2, z1, false, base, far); this.line((x0 + x1) / 2, z0, x1, z1, false, base, far); } return; }
    this.line(x0, z0, x1, z0 + D, true, base, far); this.line(x0, z1 - D, x1, z1, true, base, far); this.line(x0, z0 + D, x0 + D, z1 - D, false, base, far); this.line(x1 - D, z0 + D, x1, z1 - D, false, base, far); if (far) return; const n = 1 + r.int(3); for (let i = 0; i < n; i++) this.tree(x0 + D + 3 + r.next() * (w - D * 2 - 6), z0 + D + 3 + r.next() * (d - D * 2 - 6), 0.8 + r.next() * 0.4);
  }
  private tree(x: number, z: number, s: number) { const [i, j] = this.c.cell(x, z), k = this.kind(i, j); if (k === ' ' || k === 'w' || k === '=') return; this.trees++; this.c.trees.add(x, 0, z, this.r.next() * 6.28, s, this.r); }
  build() {
    const { c, N, r } = this, { nx, nz } = c, X = (i: number) => c.ox + i * CELL, Z = (j: number) => c.oz + j * CELL, sort = (m: Map<number, string>, a: number, b: number) => [...m.keys()].filter((k) => k >= a && k < b).sort((p, q) => p - q);
    const fill = (cols: Map<number, string>, i0: number, i1: number, rows: Map<number, string>, j0: number, j1: number) => { const A = [i0 - 1, ...sort(cols, i0, i1), i1], B = [j0 - 1, ...sort(rows, j0, j1), j1], gap = (m: Map<number, string>, k: number, e: number) => (k === e ? 3 : m.get(k) === '=' ? 3.2 : 0.2); for (let b = 1; b < B.length; b++) for (let a = 1; a < A.length; a++) { const p = A[a - 1], q = A[a], s = B[b - 1], t = B[b]; this.block(X(p + 1) + gap(cols, p, i0 - 1), Z(s + 1) + gap(rows, s, j0 - 1), X(q) - gap(cols, q, i1), Z(t) - gap(rows, t, j1)); } };
    fill(this.cols.n, -N, nx + N, this.rows.w, -N, 0); fill(this.cols.s, -N, nx + N, this.rows.w, nz, nz + N); fill(this.cols.n, -N, 0, this.rows.w, 0, nz); fill(this.cols.n, nx, nx + N, this.rows.e, 0, nz);
    // parks and avenues
    for (let j = -N; j < nz + N; j++) for (let i = -N; i < nx + N; i++) { const k = this.kind(i, j), d = Math.max(Math.abs(c.cx(i)), Math.abs(c.cz(j))); if (k === 'T') { if (r.chance(0.8)) this.tree(c.cx(i) + (r.next() - 0.5) * 6, c.cz(j) + (r.next() - 0.5) * 6, 0.85 + r.next() * 0.45); } else if (k === 'P') { if (d < 330 && r.chance(d < 180 ? 0.42 : 0.26)) this.tree(c.cx(i) + (r.next() - 0.5) * 7, c.cz(j) + (r.next() - 0.5) * 7, 0.8 + r.next() * 0.5); } else if (k === '.' && (i + j) % 3 === 0 && Math.max(Math.abs(c.cx(i)), Math.abs(c.cz(j))) < 260 && (i < this.wet.w + 5 && this.wet.w > 0 || i > this.wet.e - 6)) this.tree(c.cx(i), c.cz(j), 0.95); }
  }
  /** quarters so far away that a house is only a few pixels */
  beyond(n: number, R = 1900) {
    const { c, r, L, wet } = this, [lo, hi] = L.far ?? L.fl ?? c.def.outerH ?? [3, 6], E = this.reach + 90, xw = c.ox + wet.w * CELL, xe = c.ox + wet.e * CELL, zs = c.oz + wet.s * CELL; for (let i = 0; i < n; i++) { const a = r.next() * 6.283, q = Math.sqrt(r.next()), d = E + (R - E) * q * q, x = Math.cos(a) * d * 1.05, z = Math.sin(a) * d * 1.05; if (Math.max(Math.abs(x), Math.abs(z)) < E - 20) continue; if ((wet.w > 0 && x < xw + 14 && !(L.bank !== undefined && x < L.bank - 14)) || x > xe - 14 || z > zs - 14) continue; let no = false; for (const [x0, z0, x1, z1] of L.zones ?? []) if (x > x0 - 15 && x < x1 + 15 && z > z0 - 15 && z < z1 + 15) no = true; if (no) continue; const w = 16 + r.next() * 26, e = 14 + r.next() * 16, sw = r.chance(0.5); this.house(x, z, sw ? e : w, sw ? w : e, lo + r.int(hi - lo + 1), r.int(c.def.styles.length), [0, 0], !sw, true); }
  }
}
