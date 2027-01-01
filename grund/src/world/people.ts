import type { ActionState } from '../anim/animator.ts';
import { angDiff, clamp, dist2, hyp, Rng } from '../core/math.ts';
import { Human, type HumanLib, type Look, type Outfit } from '../render/human.ts';
import { BALLS, BallView } from '../render/props.ts';
import { cyl, type Solid } from '../sim/solids.ts';
import type { City } from './city.ts';

const TOPS = ['#e9e4d8', '#e9e4d8', '#22262b', '#22262b', '#7d8a93', '#a63a2e', '#2f5d8a', '#5b7a4a', '#d9a43a', '#c9b79a', '#6b3f56', '#d98f7c', '#31545a', '#8d8f7a'];
const CIV: Outfit[] = ['c_tee', 'c_white', 'c_shirt', 'c_jacket', 'c_suit', 'c_fem1', 'c_fem2'];
/** faces and hair typical for a place; a mix everywhere */
export interface Folk { skin: [number, number]; hair: string[]; asian?: number }
export const FOLK: Record<string, Folk> = { eu: { skin: [0, 0.22], hair: ['brown', 'darkbrown', 'blond', 'black', 'grey'] }, med: { skin: [0.12, 0.4], hair: ['black', 'darkbrown', 'brown', 'grey'] }, na: { skin: [0.25, 0.55], hair: ['black', 'black', 'grey'] }, br: { skin: [0.1, 0.95], hair: ['black', 'darkbrown', 'brown'] }, jp: { skin: [0, 0.1], hair: ['black', 'black', 'darkbrown'], asian: 0.93 }, uk: { skin: [0, 0.9], hair: ['brown', 'black', 'blond', 'ginger', 'grey'] } };
export function randomLook(r: Rng, f: Folk, female = r.chance(0.42)): Look { const mix = r.chance(0.12); const skin = f.asian && r.chance(f.asian) ? -1 : mix ? r.next() * 0.9 : f.skin[0] + (f.skin[1] - f.skin[0]) * r.next(); return { seed: r.int(99999), height: female ? 1.6 + r.next() * 0.14 : 1.7 + r.next() * 0.18, skin, hair: female ? r.pick(['long', 'long', 'bun', 'slick']) : r.pick(skin > 0.55 ? ['buzz', 'afro', 'short', 'braids', 'bald'] : ['short', 'side', 'slick', 'curly', 'buzz', 'bald']), hairColor: r.pick(f.hair), beard: female ? 0 : r.int(3), female: female ? 1 : 0, heavy: r.chance(0.3) ? r.next() * 0.7 : 0, slim: r.next() * 0.5, bulk: female ? 0 : r.next() * 0.4 }; }
export async function loadClothes(lib: HumanLib) { await Promise.all(['c_tee.jpg', 'c_white.jpg', 'c_shirt.jpg', 'c_jacket.jpg', 'c_suit.jpg', 'c_fem1.jpg', 'c_fem2.jpg', 'c_shoes.jpg'].map((f) => lib.texture(f))); }

/** the juggling movement: when right and left foot strike, how long a round takes, and where the ball is then (metres beside, above and in front of the player's standing point); in flight it swings `out` past the knee */
export const JUG = { right: 0.16, left: 0.71, round: 1.1, x: 0.11, y: 0.48, z: 0.5, out: 0.1 };
/** the ball of somebody who is good at keepy-uppies: in the air in time with the feet, otherwise at rest in front of them */
class Toy {
  ball: BallView; private y = 0.11; private vy = 0; private x = 0.16; private z = 0.5; private n = 0; private rest: number; private a: Actor;
  constructor(a: Actor, style: number) { this.a = a; this.ball = new BallView(BALLS[style % BALLS.length]); this.rest = 1 + a.r.next() * 4; }
  update(dt: number, calm: boolean) {
    const a = this.a, S = a.hum.anim.scale; if (!a.hum.group.visible) { this.ball.mesh.visible = false; return; } this.ball.mesh.visible = true; const up = a.clip === 'juggle', g = 9.81 / S; let spin = 0;
    if (up) { const r = ((a.ct - JUG.right) % JUG.round + JUG.round) % JUG.round, k = r < JUG.round / 2 ? 0 : 1, q = r / (JUG.round / 2) - k, s = k ? 1 : -1, T = JUG.round / 2, first = a.ct < JUG.right + T, y0 = first ? 0.11 : JUG.y; if (a.ct < JUG.right) { const e = 1 - Math.exp(-9 * dt); this.x += (-JUG.x - this.x) * e; this.z += (JUG.z - this.z) * e; this.y = 0.11; } else { this.x = s * JUG.x * (1 - 2 * q); this.z = JUG.z + JUG.out * 4 * q * (1 - q); const v = (JUG.y - y0) / T + (g * T) / 2, t = q * T; this.y = y0 + v * t - (g / 2) * t * t; this.vy = v - g * t; spin = 7; if (a.ct > this.n * T && q < 0.2) { a.play(null); this.rest = 3 + a.r.next() * 7; } } }
    else { this.vy -= g * dt; this.y += this.vy * dt; if (this.y < 0.11) { this.y = 0.11; this.vy = this.vy < -0.9 ? -this.vy * 0.5 : 0; } const e = 1 - Math.exp(-2.2 * dt); this.x += (0.15 - this.x) * e; this.z += (0.46 - this.z) * e; spin = this.vy ? 4 : 0; if (calm && a.mode === 'stand' && !a.clip && (this.rest -= dt) < 0) { this.n = 12 + a.r.int(30); a.play('juggle', true); } }
    const cs = Math.cos(a.h), sn = Math.sin(a.h); this.ball.mesh.position.set(a.x + (this.x * cs + this.z * sn) * S, 0.012 + Math.max(0.11, this.y * S), a.z + (-this.x * sn + this.z * cs) * S); if (spin) this.ball.spin({ x: -cs * spin, y: 0, z: sn * spin }, dt); this.ball.mesh.quaternion.copy(this.ball.q);
  }
}
export type Mode = 'stand' | 'walk' | 'goto' | 'watch';
export class Actor {
  hum: Human; x = 0; z = 0; h = 0; vx = 0; vz = 0; mode: Mode = 'stand'; tx = 0; tz = 0; vmax = 1.25; clip: string | null = null; ct = 0; face: { x: number; z: number } | null = null; body: Solid; home: { x: number; z: number; h: number } | null = null; name = ''; id = ''; vis = true; cell: [number, number] = [0, 0]; prev: [number, number] = [0, 0]; pause = 0; gest = 0; loop = false; r: Rng; far = false; /** the ball of a juggler */ toy: Toy | null = null; private skip = 0; private stance: string;
  constructor(lib: HumanLib, look: Look, outfit: Outfit, seed: number, top?: string) { this.r = new Rng(seed); this.hum = new Human(lib, { look, outfit, top: top ?? this.r.pick(TOPS), leg: this.r.pick([1, 1, 0.55, 0.3, 1.25]) }); this.body = cyl(0, 0, 0.24, 1.75, { tag: 'person', e: 0.35 }); this.vmax = 1.05 + this.r.next() * 0.45; this.stance = this.r.pick(['idle', 'idle2', 'idle3', 'idle4', 'idle7', 'hips5', 'hips6', 'folded', 'folded2']) + (this.r.chance(0.5) ? '~' : ''); }
  put(x: number, z: number, h = 0) { this.x = x; this.z = z; this.h = h; this.vx = this.vz = 0; this.sync(); }
  play(clip: string | null, loop = false) { if (this.clip === clip && loop) return; if (clip === 'talk' && this.r.chance(0.5)) clip = 'talk2'; this.clip = clip; this.ct = 0; this.loop = loop; }
  private sync() { this.body.x = this.x; this.body.z = this.z; this.hum.place(this.x, 0.012, this.z, this.h); }
  update(dt: number, city: City, eye: { x: number; z: number }) {
    const d = dist2(this.x, this.z, eye.x, eye.z); this.hum.group.visible = this.vis && d < 95; let wx = 0, wz = 0; if (this.mode === 'goto' || this.mode === 'walk') { const dx = this.tx - this.x, dz = this.tz - this.z, l = hyp(dx, dz); if (this.pause > 0) this.pause -= dt; else if (l > 0.35) { const v = Math.min(this.vmax, l * 1.6); wx = (dx / l) * v; wz = (dz / l) * v; } else if (this.mode === 'goto') this.mode = 'stand'; else this.next(city); }
    const k = 1 - Math.exp(-5 * dt), ox = this.vx, oz = this.vz; this.vx += (wx - this.vx) * k; this.vz += (wz - this.vz) * k; this.x += this.vx * dt; this.z += this.vz * dt; const sp = hyp(this.vx, this.vz); if (this.mode !== 'stand' || sp > 0.1) { const b = this.body, on = b.off; b.off = true; const p = { x: this.x, z: this.z, vx: this.vx, vz: this.vz }; if (city.solids.push(p, 0.26)) { this.x = p.x; this.z = p.z; if (this.mode === 'walk' && this.r.chance(dt * 1.5)) this.next(city, true); } b.off = on; }
    const want = sp > 0.25 ? Math.atan2(this.vx, this.vz) : this.face ? Math.atan2(this.face.x - this.x, this.face.z - this.z) : this.home && this.mode === 'stand' ? this.home.h : this.h, td = clamp(angDiff(this.h, want), -4.5 * dt, 4.5 * dt); this.h += td; this.ct += dt; let act: ActionState | null = null; const C = this.hum.anim.clips; if (this.clip && C[this.clip]) { const c = C[this.clip]; if (!c.loop && this.ct > c.dur - 0.02) { if (this.loop) this.ct = 0; else this.clip = null; } if (this.clip) act = { clip: this.clip, t: c.loop ? this.ct : Math.min(this.ct, c.dur - 0.01), upper: this.clip === 'wave' || this.clip === 'talk' || this.clip === 'talk2' || this.clip === 'clap' || this.clip === 'point' }; }
    this.sync(); if (!this.hum.group.visible) return; this.skip += dt; const every = d > 45 ? 0.1 : d > 26 ? 0.05 : 0; if (this.skip < every) return; const step = this.skip; this.skip = 0; const fx = Math.sin(this.h), fz = Math.cos(this.h), ax = (this.vx - ox) / dt, az = (this.vz - oz) / dt; this.hum.anim.look = d < 9 && this.mode !== 'walk' && this.clip !== 'juggle' ? { x: (eye.x - this.x) * fz - (eye.z - this.z) * fx, y: 1.6, z: (eye.x - this.x) * fx + (eye.z - this.z) * fz } : null as any; const near = every === 0; this.hum.anim.near = near; this.hum.anim.update(step, { at: near ? { x: this.x, z: this.z, h: this.h } : undefined, speed: sp, dir: sp > 0.08 ? angDiff(this.h, Math.atan2(this.vx, this.vz)) : 0, turn: td / dt, accF: ax * fx + az * fz, accS: ax * fz - az * fx, idle: this.stance }, act);
  }
  /** wander from paving stone to paving stone */
  next(city: City, back = false) { const [i, j] = city.cell(this.x, this.z), o: [number, number][] = []; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) { const c = city.at(i + a, j + b); if (!'.,tcbms='.includes(c) || c === '') continue; if (c === '=' && !this.r.chance(city.at(i, j) === '=' ? 0.6 : 0.12)) continue; if (!back && i + a === this.prev[0] && j + b === this.prev[1] && !this.r.chance(0.1)) continue; o.push([i + a, j + b]); } if (!o.length) { this.prev = [-9, -9]; this.pause = 0.5; return; } const n = this.r.pick(o); this.prev = [i, j]; const c = city.at(n[0], n[1]) === '=' ? 1.2 : 2.7; this.tx = city.cx(n[0]) + (this.r.next() - 0.5) * 2 * c; this.tz = city.cz(n[1]) + (this.r.next() - 0.5) * 2 * c; if (this.r.chance(0.05)) this.pause = 2 + this.r.next() * 5; }
  walk(city: City) { this.mode = 'walk'; this.next(city); }
  goto(x: number, z: number, v = 1.6) { this.mode = 'goto'; this.tx = x; this.tz = z; this.vmax = v; }
  dispose() { this.hum.dispose(); this.hum.group.removeFromParent(); this.toy?.ball.mesh.removeFromParent(); }
}
/** passers-by; a handful of real people kept near the hero instead of a crowd nobody sees */
export class People {
  list: Actor[] = []; city: City; r: Rng; crowd: Actor[] = [];
  constructor(lib: HumanLib, city: City, n: number, folk: Folk) { this.city = city; this.r = new Rng(city.def.seed + 11); for (let i = 0; i < n; i++) { const fem = this.r.chance(0.45), o = fem ? this.r.pick(['c_fem1', 'c_fem2'] as Outfit[]) : this.r.pick(CIV.slice(0, 5)); const a = new Actor(lib, randomLook(this.r, folk, fem), o, 500 + i * 13); const [x, z] = city.spot(this.r); a.put(x, z, this.r.next() * 6.28); a.walk(city); this.add(a); } }
  /** somebody who plays keepy-uppy all day */
  juggler(a: Actor, style: number) { a.toy = new Toy(a, style); this.city.scene.add(a.toy.ball.mesh); }
  add(a: Actor) { this.list.push(a); this.city.scene.add(a.hum.group); this.city.solids.dyn.push(a.body); return a; }
  update(dt: number, eye: { x: number; z: number }, yaw: number) { for (const a of this.list) { if (a.mode === 'walk' && dist2(a.x, a.z, eye.x, eye.z) > 78 && this.r.chance(dt * 0.6)) { for (let k = 0; k < 14; k++) { const [x, z] = this.city.spot(this.r), d = dist2(x, z, eye.x, eye.z), vis = Math.cos(angDiff(yaw, Math.atan2(x - eye.x, z - eye.z))) > 0.45; if (d > 24 && d < 62 && !vis) { a.put(x, z); a.next(this.city); break; } } } a.update(dt, this.city, eye); a.toy?.update(dt, this.calm); } } /** nobody is being spoken to */ calm = true;
  /** bring some of them to the touchline */
  gather(on: boolean) { const c = this.city.cfg; if (!on) { for (const a of this.crowd) { a.face = null; a.play(null); a.walk(this.city); } this.crowd = []; return; } const L = this.list.filter((a) => a.mode === 'walk').slice(0, 11); L.forEach((a, i) => { const s = i % 3 === 0 ? 1 : -1, x = -c.L / 2 + 2.5 + ((i * 2.63) % 1) * 0 + (i / Math.max(1, L.length - 1)) * (c.L - 8), z = s * (c.W / 2 + 1.35 + (i % 2) * 0.5); a.put(x, z, s > 0 ? Math.PI : 0); a.mode = 'stand'; a.home = { x, z, h: s > 0 ? Math.PI : 0 }; a.face = { x: 0, z: 0 }; }); this.crowd = L; }
  cheer(k = 1) { for (const a of this.crowd) if (this.r.chance(0.8 * k)) a.play(this.r.pick(['armsup', 'clap', 'jump'])); }
  dispose() { for (const a of this.list) a.dispose(); this.list = []; }
}
