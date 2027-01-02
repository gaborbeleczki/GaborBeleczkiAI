import { angDiff, clamp, dist2, hyp, lerp, Rng, smooth, type V3 } from '../core/math.ts';
import { Ball, groundSpeed, R, slowing, solveKick, SURFACES, type Bounds, type Surface } from './ball.ts';
import { FORMATIONS, familiarity, type Slot } from './formation.ts';
import { assign, think, weigh, xgAt, tune } from './ai.ts';
import { dribble, follow, onto, settle, withBall } from './dribble.ts';
import { keeperAct, keeperContact } from './keeper.ts';
import { humanControl, HumanState } from './human.ts';
import type { Solid } from './solids.ts';
import { AHEAD, DROP, emptyInput, GIVE, OVER, P, REFSIDE, spot, THROW, type Act, type ActKind, type Ev, type EvType, type Input, type KickSpec, type MatchCfg, type Meet, type PlayerDef } from './types.ts';

export type Phase = 'dead' | 'restart' | 'play' | 'goal' | 'break' | 'shootout' | 'full';
export type RestartType = 'kickoff' | 'throw' | 'corner' | 'goalkick' | 'freekick' | 'penalty' | 'drop';
export interface Restart { type: RestartType; team: 0 | 1; x: number; z: number; taker: P; t: number; wait: number; direct: boolean; /** world direction the taker is aiming at */ aim: number; kicked: boolean }
export interface Kick { p: P; team: 0 | 1; kind: KickSpec['kind'] | 'header' | 'touch'; to?: P; t: number; x: number; z: number; xg: number; off: Set<P>; counted: boolean; shotOn?: boolean; prev?: P }
export interface TStat { shots: number; onT: number; xg: number; pass: number; passOk: number; poss: number; corners: number; fouls: number; offs: number; saves: number; tackles: number; yellow: number; red: number }
const tstat = (): TStat => ({ shots: 0, onT: 0, xg: 0, pass: 0, passOk: 0, poss: 0, corners: 0, fouls: 0, offs: 0, saves: 0, tackles: 0, yellow: 0, red: 0 });
const SLOW = [1.6, 1.3, 1, 0.75];
export const NP = 60, PDT = 1 / 15; // prediction samples

/** The whole match: fixed 60 Hz physics, rules, both teams. No rendering in here, so it also runs headless. */
/** up and over: the fastest strike with topspin that still clears the wall and comes down on the target */
function dip(from: V3, to: V3, over: { d: number; h: number }, vmax: number, side: number, sf: Surface, w: V3) {
  let L = solveKick(from, to, { speed: 12, side, top: 46 }, sf, w); const dx = to.x - from.x, dz = to.z - from.z, D = Math.hypot(dx, dz) || 1, t = new Ball(); t.surface = sf; Object.assign(t.wind, w);
  for (let v = Math.min(vmax, 25); v > 12; v -= 0.75) { const q = solveKick(from, to, { speed: v, side, top: 46 }, sf, w); Object.assign(t.p, from); t.v.x = q.vx; t.v.y = q.vy; t.v.z = q.vz; t.w.x = q.wx; t.w.y = q.wy; t.w.z = q.wz; let y = 0; for (let i = 0; i < 90; i++) { t.step(1 / 60, 2); if (((t.p.x - from.x) * dx + (t.p.z - from.z) * dz) / D >= over.d) { y = t.p.y; break; } } if (y >= over.h) { L = q; break; } }
  return L;
}
export class Match {
  cfg: MatchCfg; rng: Rng; ball = new Ball(); ps: P[] = []; teams: [P[], P[]] = [[], []]; slots: [Slot[], Slot[]]; dir: [1 | -1, 1 | -1] = [1, -1]; bounds: Bounds;
  phase: Phase = 'dead'; time = 0; /** match minutes */ clock = 0; half = 1; added = 1; score: [number, number] = [0, 0]; events: Ev[] = []; owner: P | null = null; held: P | null = null; heldT = 0; recv: P | null = null;
  last: Kick | null = null; lastTouch: P | null = null; restart: Restart | null = null; stopT = 0; pending: { type: RestartType; team: 0 | 1; x: number; z: number; direct?: boolean; taker?: P } | null = null; hold = false;
  pred = new Float32Array(NP * 3); private predT = 0; /** the ball has a new path */ stale() { this.predT = 0; } best: [P | null, P | null] = [null, null]; second: [P | null, P | null] = [null, null]; presser: [P | null, P | null] = [null, null]; offLine: [number, number] = [0, 0];
  stat: [TStat, TStat] = [tstat(), tstat()]; private keptStat: TStat[] = []; private keptS: P['s'][] = []; ctrl: P | null = null; input: Input = emptyInput(); hs = new HumanState(); scorers: { team: 0 | 1; p: P; min: number; own: boolean; pen: boolean }[] = []; subsUsed: [number, number] = [0, 0]; outList: PlayerDef[] = []; intensity = 0; kickoffTeam: 0 | 1 = 0; pens: [boolean[], boolean[]] = [[], []]; shoot: { turn: 0 | 1; t: number; state: 'aim' | 'fly' | 'wait'; order: [number, number] } | null = null; scorer: P | null = null; skill: [number, number]; tick = 0; /** short matches are played more openly, so that a real result fits into them */ open = 1; /** how late each side reacts to a pass; the difficulty setting works mostly through this */ slow: [number, number] = [1, 1]; celebT = 0; ending = false; subQ: { team: 0 | 1; out: P; inn: PlayerDef }[] = [];
  constructor(cfg: MatchCfg) {
    this.cfg = cfg; this.rng = new Rng(cfg.seed); if (!cfg.pitch.walls) this.open = clamp((240 / cfg.halfSec) ** 0.7, 0.42, 1.25); const pc = cfg.pitch; this.ball.surface = SURFACES[cfg.surface] ?? SURFACES.grass; Object.assign(this.ball.wind, cfg.wind);
    const goals = [-1, 1].map((s) => ({ x: (s * pc.L) / 2, halfW: pc.goalHalfW, h: pc.goalH, depth: pc.goalDepth })); this.bounds = pc.walls ? { goals, walls: { x: pc.L / 2, z: pc.W / 2, h: 3.2 } } : { goals, boards: { x: pc.L / 2 + 5.2, z: pc.W / 2 + 4.4, h: 0.95 } };
    this.slots = [FORMATIONS[cfg.teams[0].tac.formation], FORMATIONS[cfg.teams[1].tac.formation]]; let i = 0; for (const t of [0, 1] as const) cfg.teams[t].xi.forEach((d, s) => { const p = new P(i++, t, this.tuned(d, t, s), s); if (!cfg.keepers) p.gk = false; this.ps.push(p); this.teams[t].push(p); });
    const hum = cfg.human, D = [0.76, 0.9, 1, 1.06][cfg.difficulty] ?? 1; const avg = (t: 0 | 1) => { const x = cfg.teams[t].xi; return x.reduce((q, p) => q + p.ovr, 0) / Math.max(1, x.length); }, gap = clamp((avg(0) - avg(1)) * 0.0045, -0.09, 0.09); /* the better side also reads the game better */ this.skill = [(hum === 1 ? D : 1) + gap, (hum === 0 ? D : 1) - gap]; if (hum >= 0) { const q = SLOW[cfg.difficulty] ?? 1; this.slow = hum === 0 ? [1.1, q] : [q, 1.1]; } this.kickoffTeam = this.rng.int(2) as 0 | 1; if (hum >= 0) this.ctrl = this.teams[hum as 0 | 1][this.teams[0].length - 1]; if (cfg.lockId !== undefined) this.ctrl = this.ps.find((p) => p.def.id === cfg.lockId) ?? this.ctrl;
    this.pending = { type: 'kickoff', team: this.kickoffTeam, x: 0, z: 0 }; this.stopT = 0.01; if (cfg.solids) this.bounds.solids = cfg.solids; if (cfg.free) { this.bounds = { goals, solids: cfg.solids }; this.phase = 'play'; this.pending = null; } if (cfg.pensOnly) { this.pending = null; this.startShootout(); }
  }
  /** out-of-position players lose part of their game */
  private tuned(d: PlayerDef, t: 0 | 1, slot: number): PlayerDef { const s = this.slots[t][slot], f = familiarity(d.pos, s.pos), b = this.cfg.teams[t].boost ?? 0, m = 1 + b + ((d.morale ?? 0.5) - 0.5) * 0.05; if (f === 1 && Math.abs(m - 1) < 1e-4) return d; const a = { ...d.a }; for (const k in a) (a as any)[k] = clamp((a as any)[k] * m * (['pac', 'acc', 'str', 'sta'].includes(k) ? 1 : 0.35 + 0.65 * f), 5, 99); return { ...d, a }; }
  get L2() { return this.cfg.pitch.L / 2; } get W2() { return this.cfg.pitch.W / 2; }
  ev(t: EvType, team: 0 | 1, o: Partial<Ev> = {}) { this.events.push({ t, team, min: Math.floor(this.clock) + 1, x: this.ball.p.x, z: this.ball.p.z, ...o }); }
  /** progress towards the opponent goal, -L/2 .. L/2 */
  adv(team: number, x: number) { return x * this.dir[team]; }
  gk(team: number): P | null { return this.teams[team].find((p) => p.gk && !p.off) ?? null; }
  inBox(x: number, z: number, defTeam: number) { const k = this.cfg.pitch.box; return -this.adv(defTeam, x) > this.L2 - 16.5 * k && Math.abs(z) < 20.16 * k; }

  // ------------------------------------------------------------------ main step
  step(dt = 1 / 60) {
    if (this.phase === 'full') return; this.time += dt; this.tick++; const { ball } = this;
    const live = this.phase === 'play' || this.phase === 'restart' || this.phase === 'dead'; if (live && !this.shoot) this.clock += (dt * 45) / this.cfg.halfSec;
    if (this.phase === 'play') { const t = this.owner?.team ?? this.held?.team ?? this.last?.team; if (t !== undefined) this.stat[t].poss += dt; }
    if (this.shoot) this.shootoutStep(dt);
    else if (this.phase === 'dead') { this.stopT -= dt; if (this.stopT <= 0) this.setup(); }
    else if (this.phase === 'goal' || this.phase === 'break') { this.celebT += dt; if (!this.hold) this.stopT -= dt; if (this.stopT <= 0) { if (this.ending) this.finish(); else if (this.phase === 'break') this.nextHalf(); else { this.pending = { type: 'kickoff', team: this.kickoffTeam, x: 0, z: 0 }; this.setup(); } } }
    else if (this.phase === 'restart') this.restartStep(dt);
    { const q = tune.lag > 0 ? 1 - Math.exp(-dt / tune.lag) : 1; this.lagX = lerp(this.lagX, ball.p.x, q); this.lagZ = lerp(this.lagZ, ball.p.z, q); } if (--this.predT <= 0) this.predict(); if (this.tick % 6 === 0) this.assess();
    if (this.cfg.human >= 0) humanControl(this, dt);
    for (const p of this.ps) {
      if (p.off) { if (p.leave > 0) this.walkOff(p, dt); continue; } p.cool -= dt; p.stun -= dt; p.nextTouch -= dt; p.since += dt; if (this.owner === p) { p.step[0] -= dt; p.step[3] -= dt; p.seen += dt; } p.hold = this.owner === p || this.held === p ? p.hold + dt : 0; if (p.run) { p.run.t -= dt; if (p.run.t <= 0) p.run = null; }
      if (p !== this.ctrl || p.gk || this.phase === 'goal') { p.think -= dt; if (p.think <= 0) { p.think = 0.09 + this.rng.next() * 0.05; think(this, p); } }
      if (p.gk) keeperAct(this, p, dt); this.locomote(p, dt);
    }
    this.separate(); for (const p of this.ps) if (!p.off && Math.abs(p.x) > this.L2 - 0.6) this.nets(p); this.actions(dt);
    if (this.held) this.carry(this.held); else if (this.phase !== 'restart' || this.restart!.kicked) { const sp = ball.speed; ball.step(dt, sp > 12 ? 4 : 2, this.bounds); const h = ball.hit; if (h.kind) { if (h.kind === 'bounce' && h.speed > 1.2) this.ev('bounce', 0, { v: h.speed }); else if (h.kind === 'post') { this.ev('post', this.last?.team ?? 0, { v: h.speed, p: this.last?.p, own: h.bar }); } else if (h.kind === 'wall') { this.ev('wall', 0, { v: h.speed }); if (h.solid) this.solidHit?.(h.solid, h.speed); } else if (h.kind === 'net') this.ev('net', 0, { v: h.speed }); if (h.kind !== 'bounce') this.predT = 0; } }
    if (this.phase === 'play' || (this.shoot && this.shoot.state === 'fly')) { this.contacts(dt); this.bodies(dt); if (!this.cfg.free) this.rules(); }
    const near = Math.max(this.adv(0, ball.p.x), this.adv(1, ball.p.x)); this.intensity = lerp(this.intensity, this.phase === 'goal' ? 1 : clamp((near - 15) / 32, 0, 1) * (this.owner || this.last?.kind === 'shot' ? 1 : 0.7), 0.01);
    if (!this.shoot && !this.cfg.free) this.time45(); if (this.events.length > 400) this.events.splice(0, 200);
  }
  /** open world: called when the ball strikes something */
  solidHit: ((s: Solid, v: number) => void) | null = null; /** things worth aiming at, for the gentle aim assist */ targets: (V3 & { /** how strongly the height is corrected */ pull?: number })[] = []; /** a wall in front of the goal (free-kick challenge), at x and of height h */ barrier: { x: number; h: number } | null = null;
  private time45() {
    const end = this.half <= 2 ? this.half * 45 : 90 + (this.half - 2) * 15; if (this.clock < end + this.added || this.phase !== 'play') return;
    const near = this.adv(0, this.ball.p.x) > this.L2 - 28 || this.adv(1, this.ball.p.x) > this.L2 - 28; if (near && this.clock < end + this.added + 2.5) return; // let the attack finish
    this.ev('whistle', 0, { v: 2 }); this.owner = this.held = null; const draw = this.score[0] === this.score[1];
    if (this.half === 1 || this.half === 3) { this.ev('half', 0); this.phase = 'break'; this.stopT = 2.5; this.celebT = 0; }
    else if (draw && this.half === 2 && this.cfg.extraTime) { this.ev('extra', 0); this.phase = 'break'; this.stopT = 2.5; }
    else if (draw && this.cfg.penalties) this.startShootout(); else this.finish();
  }
  finish() { this.phase = 'full'; this.ev('full', this.score[0] >= this.score[1] ? 0 : 1); }
  private nextHalf() { this.half++; this.clock = this.half === 2 ? 45 : 90 + (this.half - 3) * 15; this.added = 1 + this.rng.int(3); this.dir = [this.dir[1], this.dir[0]]; this.kickoffTeam = this.half % 2 ? this.kickoffTeam : ((1 - this.kickoffTeam) as 0 | 1); for (const p of this.ps) p.st = Math.min(1, p.st + 0.12); this.pending = { type: 'kickoff', team: this.kickoffTeam, x: 0, z: 0 }; this.setup(); }

  // ------------------------------------------------------------------ prediction and who gets there first
  private probe = new Ball();
  predict() {
    this.predT = 6; const b = this.probe, a = this.pred; b.copyFrom(this.ball); for (let i = 0; i < NP; i++) { a[i * 3] = b.p.x; a[i * 3 + 1] = b.p.y; a[i * 3 + 2] = b.p.z; if (!this.held) { b.step(PDT, 3, i < 24 ? this.bounds : undefined); } }
  }
  /** the ball `T` seconds from now if nobody touches it; false when that is not known */
  later(T: number, o: V3): boolean { if (this.predT <= 0 || this.held) return false; const u = (T + (6 - this.predT) / 60) / PDT, i = Math.floor(u), f = u - i, a = this.pred; if (i >= NP - 1) return false; o.x = lerp(a[i * 3], a[i * 3 + 3], f); o.y = lerp(a[i * 3 + 1], a[i * 3 + 4], f); o.z = lerp(a[i * 3 + 2], a[i * 3 + 5], f); return true; }
  /** the moment at which a ball in the air is best met with the forehead. `rush`: somebody else wants it too, so the earliest one counts; `dir`: where he has to face; `flick`: with the top of the forehead, to play it on behind him */
  meetAir(p: P, rush: boolean, dir?: number, flick = false): Meet | null {
    const S = p.def.height / 1.82, top = 0.34 + 0.3 * p.a('hea'), r = (flick ? OVER : AHEAD) * S, H = flick ? 1.93 : 1.59, fx = dir === undefined ? 0 : Math.sin(dir) * r, fz = dir === undefined ? 0 : Math.cos(dir) * r, o = { x: 0, y: 0, z: 0 }; let best: Meet | null = null, bc = 9;
    for (let k = 6; k <= 36; k++) {
      const t = k / 60; if (!this.later(t, o)) break; const h = o.y / S; if (h < H - 0.25 || h > H + top) continue; const lift = h < H + 0.01 ? 0 : Math.max(0.06, h - H) * S; if (t < 0.1 + Math.sqrt((2 * lift) / 9.81)) continue; /* too late to get off the ground */
      const e = Math.max(0, hyp(o.x - fx - p.x - p.vx * t, o.z - fz - p.z - p.vz * t) - (dir === undefined ? r : 0)); if (e > 0.25 + 3 * t * t) continue; const c = t * (rush ? 1.4 : 0.35) + Math.abs(h - H + 0.01) * 0.5 + e * 0.5; if (c < bc) { bc = c; best = { t, x: o.x, y: o.y, z: o.z, lift }; }
    } return best;
  }
  /** the first moment at which a ball in the air has dropped low enough for the foot, and he is there */
  private drops(p: P): Meet | null { const o = { x: 0, y: 0, z: 0 }; for (let k = 7; k <= 30; k++) { const t = k / 60; if (!this.later(t, o)) return null; if (o.y < 0.85 && hyp(o.x - p.x - p.vx * t, o.z - p.z - p.vz * t) < 0.75 + 3 * t * t) return { t, x: o.x, y: o.y, z: o.z, lift: 0 }; } return null; }
  private aloft(p: P) { return this.ball.p.y > 0.95 || (p.it < 1 && p.iy > 0.95); }
  /** is it time to play the ball on its way first time? */
  due(p: P): boolean { if (!this.aloft(p)) return p.it < 0.19; const h = this.meetAir(p, p.press < 2.6); if (h) return h.t <= (h.lift ? 0.5 : 0.37); const d = this.drops(p); return !!d && d.t < 0.3; }
  /** seconds to run to a point given the present velocity */
  eta(p: P, x: number, z: number) { const dx = x - p.x, dz = z - p.z, d = Math.sqrt(dx * dx + dz * dz); if (d < 0.35) return 0; const va = (p.vx * dx + p.vz * dz) / d, v0 = clamp(va, -2, p.vmax), n = Math.max(0, d - 0.45); return n / p.vmax + 0.42 * (1 - v0 / p.vmax) * Math.min(1, n / 2.2) + Math.max(0, -va) * 0.05 + (p.act && p.act.k !== 'pass' ? Math.max(0, p.act.dur - p.act.t) * 0.8 : 0) + Math.max(0, p.stun); }
  assess() {
    const a = this.pred, slow = !this.held && !this.owner; for (const t of [0, 1] as const) {
      const b0 = this.best[t], s0 = this.second[t], w = (p: P) => p.it - (p === b0 ? 0.06 : p === s0 ? 0.03 : 0) /* two men as near as each other do not take turns */; let b: P | null = null, s: P | null = null; for (const p of this.teams[t]) {
        if (p.off) { p.it = 99; continue; } p.it = 99; const own = -this.adv(t, this.ball.p.x) > this.L2 - 24, nearG = this.adv(t, this.ball.p.x) > this.L2 - 18, hMax = p.gk && this.inBox(p.x, p.z, t) ? 2.5 : p.press > 2.6 && !own && !nearG ? 1.25 : 2.05 + p.a('hea') * 0.25;
        for (let i = 0; i < NP; i++) { const y = a[i * 3 + 1]; if (y > hMax) continue; const x = a[i * 3], z = a[i * 3 + 2]; if (!this.cfg.free && (Math.abs(x) > this.L2 + 0.4 || Math.abs(z) > this.W2 + 0.4)) break; const T = i * PDT, e = this.eta(p, x, z) + (y > 1.1 ? 0.18 : 0); if (e <= T + 0.04 || i === NP - 1) { p.it = Math.max(T, e); p.ix = x; p.iz = z; p.iy = y; break; } }
        if (p.it > 90) { p.ix = a[(NP - 1) * 3]; p.iz = a[(NP - 1) * 3 + 2]; p.it = 5 + this.eta(p, p.ix, p.iz); }
        if (p.gk && !this.inBox(p.ix, p.iz, t)) p.it += 0.8; if (this.last?.off.has(p) && this.last.team === t && this.phase === 'play' && !this.owner && this.recv !== p) p.it += 4;
        if (!b || w(p) < w(b)) { s = b; b = p; } else if (!s || w(p) < w(s)) s = p;
      }
      this.best[t] = b; this.second[t] = s;
      // offside line for attacks against team t: second-last man or the ball
      const xs = this.teams[t].filter((p) => !p.off).map((p) => -this.adv(t, p.x)).sort((q, r) => r - q); this.offLine[t] = Math.max(xs[1] ?? 0, 0); // distance from halfway towards t's goal
    }
    for (const p of this.ps) { let m = 99; for (const o of this.teams[1 - p.team]) if (!o.off) m = Math.min(m, dist2(p.x, p.z, o.x, o.z)); p.press = m; } if (this.phase === 'play') { const h = this.owner?.team ?? this.held?.team ?? this.last?.team; if (h !== 0) assign(this, 0); if (h !== 1) assign(this, 1); } void slow;
  }

  // ------------------------------------------------------------------ movement
  locomote(p: P, dt: number) {
    let ux: number, uz: number, calm = 0; const a = p.act, sp = p.speed, has = this.owner === p;
    let cap = p.vmax * (has ? 0.86 + 0.09 * p.a('dri') : 1); if (this.held === p) cap = 3; p.st = Math.max(0.05, p.st);
    if (p.stun > 0) { ux = p.vx * 0.4; uz = p.vz * 0.4; }
    else if (a && a.k !== 'chest' && a.k !== 'thigh') {
      if (a.k === 'dive') { ux = a.dx * a.v * smooth(0.95, 0.35, a.t); uz = a.dz * a.v * smooth(0.95, 0.35, a.t); p.vx = ux; p.vz = uz; }
      else if (a.k === 'slide') { const v = a.v * smooth(0.85, 0.2, a.t) + 1.5 * smooth(0.78, 0.95, a.t) * smooth(1.42, 1.2, a.t) /* up again over the front foot */; ux = p.vx = a.dx * v; uz = p.vz = a.dz * v; }
      else if (a.k === 'fall' || a.k === 'getup') { /* someone tripped at speed rolls on, someone knocked over drops on the spot */ const f = a.clip === 'tumble' ? Math.max(0, 1 - (3.6 * dt) / Math.max(sp, 0.1)) : 0.9; ux = p.vx * f; uz = p.vz * f; }
      else if (a.k === 'celebrate') { const v = a.v * (a.clip === 'kneeslide' ? 1 - smooth(1.5, 2.6, a.t) : 1); ux = a.dx * v; uz = a.dz * v; }
      else if (a.k === 'header') { /* to where the ball comes down; off the ground nobody changes direction */ const T = a.hit - a.t, up = Math.sqrt((2 * a.y) / 9.81); if (T > Math.max(0.03, up)) { const S = ((a.ahead ?? AHEAD) * p.def.height) / 1.82; ux = clamp((a.mx! - a.dx * S - p.x) / T, -6, 6); uz = clamp((a.mz! - a.dz * S - p.z) / T, -6, 6); } else { const f = a.t < a.hit + up ? 1 : a.run ? 0.985 : 0.93; ux = p.vx * f; uz = p.vz * f; } }
      else if (a.k === 'throwin' || GIVE[a.k]) { const v = a.k === 'throwin' ? 0.42 * smooth(0.3, 0.42, a.t) * smooth(1.1, 0.95, a.t) : a.k === 'punt' ? 1.8 * smooth(0.05, 0.2, a.t) * (1 - 0.62 * smooth(0.6, 0.76, a.t)) * smooth(1.3, 0.95, a.t) : 0.64 * smooth(0.15, 0.3, a.t) * smooth(1.1, 0.92, a.t); ux = a.dx * v; uz = a.dz * v; }
      else if (a.k === 'poke' && a.v > 0) { /* throws himself into the line of a shot */ const f = a.t < a.hit ? 0.3 : 0.1, v = a.t < a.hit ? a.v : 0; ux = p.vx = lerp(p.vx, a.dx * v, f); uz = p.vz = lerp(p.vz, a.dz * v, f); }
      else if (a.t < a.hit) { /* a pass is played on the run, a hard strike slows him down, a ball back to where he came from nearly stops him; whoever stands takes a step into the ball */ const kick = !!a.spec, back = kick ? smooth(1.5, 2.5, Math.acos(clamp((p.vx * a.dx + p.vz * a.dz) / (sp || 1), -1, 1))) * smooth(0.6, 1.6, sp) : 0, v = Math.min(sp, lerp(kick && a.k !== 'pass' ? 3.9 : 4.6, 1.6, back)); ux = sp > 0.2 ? (p.vx / sp) * v : 0; uz = sp > 0.2 ? (p.vz / sp) * v : 0; if (kick && sp < 1.1) { ux += a.dx * (1.1 - sp); uz += a.dz * (1.1 - sp); } if (has && kick && this.phase === 'play') [ux, uz] = onto(this, p, a, ux, uz); if (!has && (this.phase === 'play' || (kick && this.phase === 'restart'))) { const T = Math.max(0.05, a.hit - a.t), [ox, oz] = kick ? spot(a.k, a.foot, a.dx, a.dz) : [a.dx * 0.42, a.dz * 0.42]; ux = clamp((this.ball.p.x + this.ball.v.x * T - ox - p.x) / T, -5, 5); uz = clamp((this.ball.p.z + this.ball.v.z * T - oz - p.z) / T, -5, 5); } }
      else { const f = !a.spec ? 0.85 : a.k === 'pass' ? 0.975 : 0.93; ux = p.vx * f; uz = p.vz * f; if (a.spec && !a.run) { /* the swing carries him over his standing foot */ const on = 1.35 * smooth(0.45, 0.12, a.t - a.hit) - (ux * a.dx + uz * a.dz); if (on > 0) { ux += a.dx * on; uz += a.dz * on; } } }
    } else {
      const [tx, tz] = Math.abs(p.x) > this.L2 ? this.round(p) : [p.tx, p.tz]; calm = this.calm(p, tx, tz, cap, dt); const dx = tx - p.x, dz = tz - p.z, d = Math.sqrt(dx * dx + dz * dz); let v = p.tv * cap; if (!p.manual) v = Math.min(v, Math.sqrt(2 * 5.5 * Math.max(0, d - 0.12)) + d * 0.4); /* someone at rest away from the ball does not shuffle after every small correction */ { const bd = dist2(p.x, p.z, this.ball.p.x, this.ball.p.z); if (d < (sp < 0.35 && !p.manual && !p.gk && bd > 6 ? clamp(0.4 + bd * 0.045, 0.6, 2) : 0.18)) v = 0; } ux = d > 0.01 ? (dx / d) * v : 0; uz = d > 0.01 ? (dz / d) * v : 0; if (calm > 0) { ux += (this.cv[0] - ux) * calm; uz += (this.cv[1] - uz) * calm; }
      if (has && !a && this.phase === 'play') [ux, uz] = withBall(this, p, ux, uz); else if (!has && !a && !p.manual && tune.wv) { [ux, uz] = this.weave(p, ux, uz); calm *= 1 - this.dodge; }
    }
    p.ux = ux; p.uz = uz; p.rem = a || p.manual ? 99 : dist2(p.tx, p.tz, p.x, p.z) + calm * hyp(p.cu, p.cw);
    // limited forward drive, stronger brakes, limited sideways grip
    const acc = p.a('acc'), grip = this.cfg.surface === 'wet' ? 0.92 : this.cfg.surface === 'snow' ? 0.85 : 1; let ex = ux - p.vx, ez = uz - p.vz; const ox = p.vx, oz = p.vz;
    if (!a || (a.k !== 'dive' && a.k !== 'slide')) {
      const lat = lerp((8.5 + 4.5 * acc) * grip * (has ? 0.95 : 1), tune.cl, calm), br = lerp(12.5 * grip, tune.cb, calm);
      if (sp > 0.4) {
        const nx = p.vx / sp, nz = p.vz / sp; let al = ex * nx + ez * nz, sx = ex - nx * al, sz = ez - nz * al; const s = Math.sqrt(sx * sx + sz * sz), af = lerp(((6 + 5 * acc) * Math.max(0, 1 - sp / (p.vmax * 1.05)) + 0.5) * grip, tune.ca, calm);
        al = clamp(al, -br * dt, af * dt); const ms = lat * dt; if (s > ms) { sx *= ms / s; sz *= ms / s; } p.vx += nx * al + sx; p.vz += nz * al + sz;
      } else { const e = Math.sqrt(ex * ex + ez * ez), m = lerp((6 + 5 * acc) * grip, tune.ca, calm) * dt; if (e > m) { ex *= m / e; ez *= m / e; } p.vx += ex; p.vz += ez; }
    }
    p.ax = (p.vx - ox) / dt; p.az = (p.vz - oz) / dt; p.x += p.vx * dt; p.z += p.vz * dt; const s2 = p.speed; if (!this.shoot && this.phase !== 'full') p.s.dist += s2 * dt;
    const drain = (dt * 45) / this.cfg.halfSec / 90; p.st -= drain * tune.fat * (0.16 + 0.5 * clamp((s2 - 4) / 4, 0, 1) ** 1.5) * (1.45 - p.a('sta')); if (this.tick % 120 === p.i) p.tune();
    // heading
    let want: number; if (a && a.k === 'dive') want = p.face ?? p.h; else if (a && a.k === 'poke' && a.v > 0) /* whoever blocks a shot faces it */ want = Math.atan2(this.ball.p.x - p.x, this.ball.p.z - p.z); else if (a && a.t < a.hit + 0.12 && (a.dx || a.dz)) want = Math.atan2(a.dx, a.dz); else if (s2 > (p.face === null ? 0.5 : 4.4)) want = Math.atan2(p.vx, p.vz); else want = p.face ?? p.h; p.want = want;
    const dh = angDiff(p.h, want), rate = (a ? (a.spec ? 10 : 15) : s2 > 5 ? 9 : 11) * dt; p.h += clamp(dh, -rate, rate); if (p.h > Math.PI) p.h -= 2 * Math.PI; else if (p.h < -Math.PI) p.h += 2 * Math.PI;
    follow(p, dt);
    if (this.cfg.solids) this.cfg.solids.push(p, 0.34); if (this.cfg.free) return; const m = this.cfg.pitch.walls ? -0.35 : 3.6; p.x = clamp(p.x, -this.L2 - m, this.L2 + m); p.z = clamp(p.z, -this.W2 - m, this.W2 + m);
  }
  private cv = [0, 0]; private dodge = 0;
  /** he is on the ball or on his way to it */
  private after(p: P) { return this.owner === p || this.held === p || this.recv === p || this.presser[p.team] === p || (!this.owner && !this.held && (this.best[p.team] === p || this.second[p.team] === p)); }
  /** Nobody runs blindly into somebody else: he sees the meeting coming a second ahead and bends his run round the other one. Only the fight for the ball itself is not avoided, and defenders do not step out of the way of the man on the ball. */
  private weave(p: P, ux: number, uz: number): [number, number] {
    this.dodge = 0; const u = hyp(ux, uz), sp = p.speed, B = this.ball.p; if (u < 0.7 && sp < 0.7) return [ux, uz]; const mine = this.after(p), vx = (p.vx + ux) * 0.5, vz = (p.vz + uz) * 0.5; let sx = 0, sz = 0;
    for (const q of this.ps) {
      if (q === p || q.off) continue; const dx = q.x - p.x, dz = q.z - p.z; if (Math.abs(dx) > 10 || Math.abs(dz) > 10) continue; const foe = q.team !== p.team; if (foe && (this.owner === q || (mine && this.after(q) && dist2(B.x, B.z, p.x + dx / 2, p.z + dz / 2) < 3.5))) continue;
      const rx = q.vx - vx, rz = q.vz - vz, r2 = rx * rx + rz * rz; if (r2 < 1) continue; const t = -(dx * rx + dz * rz) / r2; if (t <= 0 || t > 1.25) continue; const mx = dx + rx * t, mz = dz + rz * t, m = hyp(mx, mz), room = 1.1; if (m >= room) continue;
      const r = Math.sqrt(r2), nx = -mx + (rz / r) * 0.12, nz = -mz - (rx / r) * 0.12 /* straight ahead: everybody to the same hand */, n = hyp(nx, nz) || 1, yields = q.manual || this.owner === q || q.speed < 0.7 || !!q.act ? 1 : foe && (this.owner?.team ?? this.last?.team) === q.team ? 0.45 : 0.75, k = Math.min(4, ((room - m) / Math.max(0.18, t)) * yields) * smooth(1.25, 0.85, t); sx += (nx / n) * k; sz += (nz / n) * k;
    }
    if (!sx && !sz) return [ux, uz]; const l = hyp(sx, sz); this.dodge = Math.min(1, l / 1.2); const f = l > 3.5 ? 3.5 / l : 1, wx = ux + sx * f, wz = uz + sz * f, w = hyp(wx, wz), top = Math.max(u, 1.2); return w > top ? [(wx * top) / w, (wz * top) / w] : [wx, wz];
  }
  /** Whoever only keeps his place in the team walks or jogs there with the play, in one smooth movement, and does not chase every new thought at full power. Gives how calm he is (1: no hurry at all) and, in `cv`, the velocity he wants. */
  private calm(p: P, tx: number, tz: number, cap: number, dt: number) {
    const t = p.team, bd = dist2(p.x, p.z, this.ball.p.x, this.ball.p.z), loose = !this.owner && !this.held; let h = 1;
    if (!(p.manual || p.gk || this.owner === p || this.held === p || this.recv === p || p.run || this.cfg.pitch.walls)) h = this.phase !== 'play' ? smooth(0.7, 0.9, p.tv) : (loose && (this.best[t] === p || this.second[t] === p)) || this.presser[t] === p ? 1 : Math.max(smooth(0.75, 1, p.tv), smooth(tune.cn, tune.cn * 0.4, bd), p.mark?.run ? smooth(16, 9, dist2(p.x, p.z, p.mark.x, p.mark.z)) : 0);
    h = lerp(1, h, tune.calm); p.haste += (h - p.haste) * (1 - Math.exp(-dt / (h > p.haste ? 0.12 : 0.5))); if (h > 0.999 && p.haste > 0.97) p.haste = 1;
    if (p.haste === 1 || dist2(p.x, p.z, p.px, p.pz) > 0.8) { p.cx = tx; p.cz = tz; p.cu = p.cw = 0; } p.px = p.x; p.pz = p.z; if (p.haste === 1) return 0;
    const k = 1 - Math.exp(-dt / 0.35), q = 1 - Math.exp(-dt / 0.4), ox = p.cx, oz = p.cz; p.cx += (tx - p.cx) * k; p.cz += (tz - p.cz) * k; p.cu += ((p.cx - ox) / dt - p.cu) * q; p.cw += ((p.cz - oz) / dt - p.cw) * q; const m = hyp(p.cu, p.cw), lim = m > 4 ? 4 / m : 1, sp = p.speed;
    let x = p.cu * lim + (p.cx - p.x) * tune.ck, z = p.cw * lim + (p.cz - p.z) * tune.ck; const w = hyp(x, z), v = p.tv * cap, s = w > v ? v / w : 1, still = w < (sp < 0.35 ? 0.6 : 0.3) || (sp < 0.35 && hyp(p.cx - p.x, p.cz - p.z) < clamp(0.4 + bd * 0.045, 0.6, 2)); this.cv[0] = still ? 0 : x * s; this.cv[1] = still ? 0 : z * s; return 1 - p.haste;
  }
  /** goal frame and netting stop people: posts are solid, the net holds from inside and from outside */
  private nets(p: P) {
    const g = this.cfg.pitch, s = Math.sign(p.x) || 1, w = g.goalHalfW; let dx = p.x * s - this.L2, az = Math.abs(p.z); if (dx < -0.6 || dx > g.goalDepth + 0.6 || az > w + 0.7) { p.net = false; return; }
    const sz = Math.sign(p.z) || 1, stop = (nx: number, nz: number) => { const v = p.vx * nx + p.vz * nz; if (v < 0) { p.vx -= v * nx; p.vz -= v * nz; } };
    if (dx <= 0.12) p.net = az < w; const ex = dx - 0.06, ez = az - w - 0.06, e = hyp(ex, ez); if (e < 0.3) { const nx = e > 1e-4 ? ex / e : -1, nz = e > 1e-4 ? ez / e : 0; dx += nx * (0.3 - e); az += nz * (0.3 - e); stop(nx * s, nz * sz); }
    else if (dx > 0.12) {
      if (p.net) { const back = g.goalDepth * 0.5 + 0.12, side = w - 0.26; if (dx > back) { dx = back; stop(-s, 0); } if (az > side) { az = side; stop(0, -sz); } }
      else { const b = g.goalDepth + 0.3 - dx, c = w + 0.32 - az; if (b > 0 && c > 0) { if (b < c) { dx += b; stop(s, 0); } else { az += c; stop(0, sz); } } }
    } p.x = s * (this.L2 + dx); p.z = sz * az;
  }
  /** the way round the goal when it stands between a man and where he wants to be */
  private round(p: P): [number, number] {
    const g = this.cfg.pitch, s = Math.sign(p.x) || 1, w = g.goalHalfW, dx = p.x * s - this.L2, tx = p.tx * s - this.L2; if (dx < 0.05 || Math.abs(p.z) > w + 0.6 || p.manual) return [p.tx, p.tz];
    if (p.net) { if (tx < dx || Math.abs(p.tz) > w) return tx < -0.4 && Math.abs(p.z) < w - 0.5 && Math.abs(p.z + ((p.tz - p.z) * dx) / (dx - tx)) < w - 0.4 ? [p.tx, p.tz] : [s * (this.L2 - 0.6), clamp(p.z, -w + 0.6, w - 0.6)]; return [p.tx, p.tz]; }
    if (dx > g.goalDepth && tx < g.goalDepth) return [p.x, (Math.sign(p.tz - p.z * 0.5) || 1) * (w + 0.9)]; return [p.tx, p.tz];
  }
  /** does the ball run into this very body within the next `far` metres? [distance, normal x, y, z] of the first contact */
  private limbHit(p: P, far: number): number[] | null {
    const L = p.limbs, b = this.ball; if (!L) return null; const rx = b.v.x - p.vx, ry = b.v.y, rz = b.v.z - p.vz, rl = Math.sqrt(rx * rx + ry * ry + rz * rz); if (rl < 1) return null; const ux = rx / rl, uy = ry / rl, uz = rz / rl;
    for (let s = 0; s <= far; s += 0.07) {
      const x = b.p.x + ux * s, y = b.p.y + uy * s, z = b.p.z + uz * s; let best = 0, nx = 0, ny = 0, nz = 0;
      for (let i = 0; i < L.length; i += 7) {
        const ax = L[i], ay = L[i + 1], az = L[i + 2], ex = L[i + 3] - ax, ey = L[i + 4] - ay, ez = L[i + 5] - az, t = clamp(((x - ax) * ex + (y - ay) * ey + (z - az) * ez) / (ex * ex + ey * ey + ez * ez + 1e-6), 0, 1), dx = x - ax - ex * t, dy = y - ay - ey * t, dz = z - az - ez * t, d = Math.sqrt(dx * dx + dy * dy + dz * dz), pen = L[i + 6] + 0.11 - d;
        if (pen > best && d > 1e-4 && dx * ux + dy * uy + dz * uz < 0) { best = pen; nx = dx / d; ny = dy / d; nz = dz / d; }
      }
      if (best > 0) return [s, nx, ny, nz];
    }
    return null;
  }
  /** the ball bounces off a shin, a back, a head: angle and pace follow from where it hits */
  private deflect(p: P, hit: number[], rs: number) {
    const b = this.ball, rx = b.v.x - p.vx, ry = b.v.y, rz = b.v.z - p.vz, rl = Math.sqrt(rx * rx + ry * ry + rz * rz) || 1, s = hit[0], nx = hit[1], ny = hit[2], nz = hit[3], vn = rx * nx + ry * ny + rz * nz, e = b.p.y > 1.45 ? 1.5 : 1.34;
    b.p.x += (rx / rl) * s; b.p.y = Math.max(0.11, b.p.y + (ry / rl) * s); b.p.z += (rz / rl) * s; b.v.x = p.vx + (rx - nx * vn * e) * 0.72; b.v.y = (ry - ny * vn * e) * 0.72; b.v.z = p.vz + (rz - nz * vn * e) * 0.72; if (b.p.y < 0.2 && b.v.y < 0) b.v.y *= -0.4;
    p.jx += rx * 0.05; p.jz += rz * 0.05; p.cool = Math.max(p.cool, 0.22); const foe = this.last !== null && this.last.team !== p.team; if (foe && this.last && this.last.kind === 'shot') this.ev('block', p.team, { p, v: rs }); if (this.last && foe) { this.last.counted = true; this.last.off.clear(); } this.lastTouch = p; this.owner = null; this.predT = 0; this.ev('kick', p.team, { v: rs * 0.5 });
  }
  /** fast balls also hit those who are not looking: on the ground, turning away, or in the wrong place */
  private bodies(dt: number) {
    const b = this.ball; if (this.held || this.owner) return; const sp = Math.sqrt(b.v.x * b.v.x + b.v.z * b.v.z); if (sp < 7) return;
    for (const p of this.ps) { if (!p.limbs || p.off || p === this.lastTouch || (this.last && this.last.p === p)) continue; if (!(p.cool > 0 || p.stun > 0 || p.act)) continue; if (p.gk && this.inBox(p.x, p.z, p.team)) continue; if (p.act && p.act.spec && !p.act.done) continue; if (dist2(p.x, p.z, b.p.x, b.p.z) > 2.2) continue; const hit = this.limbHit(p, sp * dt); if (hit) { this.deflect(p, hit, sp); return; } }
  }
  private separate() { // bodies are solid; stronger and heavier players hold their ground
    const ps = this.ps, n = ps.length; for (let i = 0; i < n; i++) { const a = ps[i]; if (a.off) continue; for (let j = i + 1; j < n; j++) {
      const b = ps[j]; if (b.off) continue; const dx = b.x - a.x, dz = b.z - a.z; if (Math.abs(dx) > 0.8 || Math.abs(dz) > 0.8) continue; const d = Math.sqrt(dx * dx + dz * dz), r = a.team === b.team ? 0.7 : 0.62; if (d >= r || d < 1e-4) continue;
      if ((a.act?.k === 'fall' || a.act?.k === 'slide' || b.act?.k === 'fall' || b.act?.k === 'slide')) continue; const nx = dx / d, nz = dz / d, sa = a.a('str') + 0.5, sb = b.a('str') + 0.5, k = sb / (sa + sb), core = Math.max(0, r - 0.13 - d), o = core + (r - d - core) * 0.15, e = core > 0 ? 0.55 : 0.2 /* arms and shoulders give way, the trunk does not */; a.x -= nx * o * k; a.z -= nz * o * k; b.x += nx * o * (1 - k); b.z += nz * o * (1 - k);
      const rv = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz; if (rv < 0) { const g = rv * e, h = g * 1.2; a.jx += nx * h * k; a.jz += nz * h * k; b.jx -= nx * h * (1 - k); b.jz -= nz * h * (1 - k); a.vx += nx * g * k; a.vz += nz * g * k; b.vx -= nx * g * (1 - k); b.vz -= nz * g * (1 - k); }
    } }
  }

  // ------------------------------------------------------------------ ball at the feet
  /** velocity the player wants to have, used to steer the dribble */
  want(p: P): [number, number] { if (p.stick && this.owner !== p) { const v = p.stick.v * p.vmax * 0.92; return [p.stick.x * v, p.stick.z * v]; } const dx = p.tx - p.x, dz = p.tz - p.z, d = Math.sqrt(dx * dx + dz * dz); if (d < 0.2) return [0, 0]; const v = p.tv * p.vmax * 0.92; return [(dx / d) * v, (dz / d) * v]; }
  /** the ball rolls without slipping */ roll() { const b = this.ball; b.w.x = b.v.z / R; b.w.z = -b.v.x / R; b.w.y *= 0.3; }
  private carry(p: P) { const b = this.ball, a = p.act, f = 0.34, S = p.def.height / 1.82; if (this.phase === 'restart' && this.restart?.type === 'throw') { const k = THROW[2] * S * (a ? smooth(0.3, 0.5, a.t) : 0); b.place(p.x + Math.sin(p.h) * k, p.z + Math.cos(p.h) * k, THROW[1] * S); return; } const g = a && GIVE[a.k]; if (a && g) { // it leaves him where hand or foot really are then
      let z: number, y: number, k = 1; if (a.k === 'punt') { const u = a.t - a.hit + DROP; if (u < 0) { k = 0; z = lerp(f, 0.54, smooth(0, 0.18, a.t)); y = lerp(1.12, 1.04, smooth(0, 0.18, a.t)); } else { k = Math.min(1, u / DROP); z = lerp(0.54, g[2], k); y = 1.04 - 0.128 * u - 4.905 * u * u; } } else { k = smooth(0.1, a.hit, a.t); z = lerp(f, g[2], k); y = lerp(1.12, g[1], k); }
      const x = (a.foot === 'L' ? g[0] : -g[0]) * k, c = Math.cos(p.h), n = Math.sin(p.h); b.place(p.x + (n * z + c * x) * S, p.z + (c * z - n * x) * S, Math.max(0.12, y * S)); return; } const x = p.x + Math.sin(p.h) * f, z = p.z + Math.cos(p.h) * f; b.place(x, z, a && a.k === 'dive' ? Math.max(R, 1 - a.t * 1.6) : 1.12); b.v.x = p.vx; b.v.z = p.vz; }
  /** one against one: nobody to pass to, so the taker just starts */
  soloStart(p: P) { this.restart = null; this.phase = 'play'; this.last = null; this.take(p); this.assess(); }
  take(p: P, clean = true) {
    const L = this.last; if (L && !L.counted && (L.kind === 'pass' || L.kind === 'through' || L.kind === 'lob' || L.kind === 'cross' || L.kind === 'throw')) { L.counted = true; if (L.team === p.team && L.p !== p) { this.stat[p.team].passOk++; L.p.s.passOk++; } else if (L.team !== p.team) { p.s.inter++; this.ev('inter', p.team, { p, p2: L.p }); } }
    if (L && L.team === p.team && L.off.has(p) && this.cfg.offside && L.p !== p) { this.stat[p.team].offs++; this.ev('offside', p.team, { p }); this.stop('freekick', (1 - p.team) as 0 | 1, p.x, p.z, 1.3); return; }
    if (this.owner !== p) { p.hold = 0; p.nextTouch = 0; p.rush = false; p.bend = 0; if (p.act?.k === 'poke') p.act = null; } this.owner = p; this.lastTouch = p; this.recv = null; p.run = null; if (this.cfg.human === p.team && this.cfg.lockId === undefined && !p.gk) this.ctrl = p; void clean;
  }
  /** first touch: cushion the ball in the direction of the next move, worse with pace, height, pressure */
  private control(p: P) {
    const b = this.ball, rvx = b.v.x - p.vx, rvz = b.v.z - p.vz, rs = Math.sqrt(rvx * rvx + rvz * rvz + b.v.y * b.v.y * 0.5), ctl = p.a('ctl') * this.skill[p.team], foe = this.last && this.last.team !== p.team && this.last.kind !== 'touch'; const pr = clamp(1 - (p.press - 0.5) / 1.8, 0, 1);
    const stray = !foe && p.limbs !== null && rs > 16 && this.last !== null && this.last.kind === 'shot';
    if ((foe || stray) && rs > 13 && b.p.y < 1.9) { // block or interception at full pace
      const hit = p.limbs ? this.limbHit(p, 0.95) : null; if (p.limbs && !hit && (stray || this.rng.chance(0.4))) { p.cool = 0.1; return; } /* just past the outstretched leg, or between the legs */ if (hit && (stray || rs > 17)) { this.deflect(p, hit, rs); return; }
      const lunge = p.act !== null && p.act.k === 'poke' && p.act.v > 0, ok = lunge || (this.last !== null && this.last.kind === 'shot' && rs > 17) ? 0.06 : clamp(0.25 + ctl * 0.75 - (rs - 13) * 0.05, 0.04, 0.8); if (!this.rng.chance(ok)) { const on = this.rng.chance(0.45), /* glances on past him, or comes back off him */ k = on ? -0.35 - this.rng.next() * 0.3 : 0.18 + this.rng.next() * 0.25, an = on ? (this.rng.chance(0.5) ? 1 : -1) * (0.35 + this.rng.next() * 0.75) : (this.rng.next() - 0.5) * 2.4; const c = Math.cos(an), s = Math.sin(an), vx = -b.v.x * k, vz = -b.v.z * k; b.v.x = vx * c - vz * s; b.v.z = vx * s + vz * c; b.v.y = Math.abs(b.v.y) * 0.3 + this.rng.next() * 3; p.cool = 0.22; this.lastTouch = p; this.owner = null; if (this.last?.kind === 'shot') this.ev('block', p.team, { p, v: rs }); if (this.last) { this.last.counted = true; this.last.off.clear(); } this.predT = 0; this.ev('kick', p.team, { v: rs * 0.5 }); return; } }
    const st = p.stick; this.take(p); if (this.phase !== 'play' && !this.shoot) return; const hard = clamp((rs - 5) / 20, 0, 1.2) + (b.p.y > 0.7 ? 0.25 : 0) + pr * 0.3; const e = Math.max(0, hard * (1.28 - ctl) * (0.6 + 0.6 * Math.abs(this.rng.gauss()))), [ux, uz] = st ? [st.x * st.v * p.vmax * 0.92, st.z * st.v * p.vmax * 0.92] : this.want(p), us = Math.sqrt(ux * ux + uz * uz);
    if (b.p.y > 0.75 && b.p.y < 1.6) { p.act ??= this.mk(p, b.p.y > 1.02 ? 'chest' : 'thigh', 0.02, 0.34, 0, 0); if (p.act.k === 'chest' || p.act.k === 'thigh') p.act.done = true; }
    let cx = us > 0.6 ? ux / us : Math.sin(p.h), cz = us > 0.6 ? uz / us : Math.cos(p.h); if (!st && (!p.manual || us < 0.6)) { // take it away from the nearest opponent
      let o: P | null = null, od = 3; for (const q of this.teams[1 - p.team]) { const e = dist2(q.x, q.z, p.x, p.z); if (!q.off && e < od) { od = e; o = q; } } if (o) { const wx = p.x - o.x, wz = p.z - o.z, w = 1.3 * (1 - od / 3), far = Math.max(od, 0.05) /* two in the same corner */; cx += (wx / far) * w; cz += (wz / far) * w; const l = hyp(cx, cz) || 1; cx /= l; cz /= l; if (!p.manual) { if (this.adv(p.team, p.x) < -this.L2 + 9 && Math.abs(p.z) < 9 && cx * this.dir[p.team] < 0.2) { cx = this.dir[p.team] * 0.5; cz = (Math.sign(p.z) || 1) * 0.86; } p.tx = p.x + cx * 6; p.tz = p.z + cz * 6; } } }
    const air = b.p.y > 0.75; if (!p.manual) { const q = air ? 1.3 : 6; p.tx = p.x + p.vx * (air ? 0.35 : 0) + cx * q; p.tz = p.z + p.vz * (air ? 0.35 : 0) + cz * q; p.tv = Math.max(p.tv, 0.6); } const an = this.rng.next() * 6.28, push = (0.75 + Math.min(us, p.speed + 1.5) * 0.12) * (air ? 0.5 : 1), kp = air ? 0.6 : 0.82;
    let ox = cx * push + Math.sin(an) * e * tune.ft + rvx * e * 0.2, oz = cz * push + Math.cos(an) * e * tune.ft + rvz * e * 0.2; const ol = hyp(ox, oz), cap = 1.5 + (1.1 - ctl) * 3.4 * Math.min(1, 0.4 + hard); if (ol > cap) { ox *= cap / ol; oz *= cap / ol; } /* even a poor touch stays within a stride or two */
    b.v.x = p.vx * kp + ox; b.v.z = p.vz * kp + oz; b.v.y = b.p.y > 0.4 ? -0.9 : Math.min(1.2, e * 1.4); this.roll(); settle(this, p); p.s.touches++; this.predT = 0; this.ev('touch', p.team, { v: rs });
  }
  private contacts(_dt: number) {
    const b = this.ball; if (this.held) return; if (this.owner) dribble(this, this.owner); let bp: P | null = null, bd = 9;
    for (const p of this.ps) {
      if (p.off || p === this.owner || p.cool > 0 || p.stun > 0) continue; const y = b.p.y; if (y > 2.6) continue; if (p.act && (p.act.k === 'fall' || p.act.k === 'getup' || p.act.k === 'celebrate' || (p.act.spec && !p.act.done) || p.act.k === 'header' || (p.act.k === 'poke' && p.act.v === 0) || p.act.k === 'slide')) continue; const lunge = p.act && p.act.k === 'poke' ? p.act : null;
      const hx = p.x + (lunge ? lunge.dx * 0.4 : Math.sin(p.h) * 0.22), hz = p.z + (lunge ? lunge.dz * 0.4 : Math.cos(p.h) * 0.22), d = dist2(hx, hz, b.p.x, b.p.z); if (p.gk) { if (keeperContact(this, p, d)) return; if (this.inBox(p.x, p.z, p.team)) continue; }
      let r = lunge ? (y < 0.95 ? 0.86 : y < 1.95 ? 0.5 : 0) : y < 0.75 ? 0.66 : y < 1.5 ? 0.42 : y < p.def.height + 0.1 ? 0.3 : 0; if (this.owner) r = y < 0.6 ? 0.42 * tune.nick : 0; // a ball at someone's feet has to be tackled away
      if (this.owner && this.owner.team === p.team) continue; if (this.owner && dist2(this.owner.x, this.owner.z, b.p.x, b.p.z) < tune.shield) continue; if (this.last && this.last.team === p.team && this.last.off.has(p) && this.cfg.offside && d < r + 1.2 && this.best[p.team] !== p) continue;
      if (d < r && d < bd) { bd = d; bp = p; }
    }
    if (bp) this.control(bp);
  }

  // ------------------------------------------------------------------ actions
  mk(p: P, k: ActKind, hit: number, dur: number, dx: number, dz: number, o: Partial<Act> = {}): Act { return { k, t: 0, hit, dur, done: false, foot: p.def.foot === 'L' ? 'L' : 'R', dx, dz, y: 0, v: 0, run: p.speed > 1.5, ...o }; }
  /** starts a pass, a shot, a header ...; false when the ball cannot be played like this (yet) */
  kick(p: P, spec: KickSpec): boolean {
    if (p.act && p.act.t < p.act.hit) return false; const b = this.ball, dx = spec.x - b.p.x, dz = spec.z - b.p.z, d = Math.sqrt(dx * dx + dz * dz) || 1, aim = Math.atan2(dx, dz), turn = Math.abs(angDiff(p.h, aim)), pref = p.def.foot === 'L' ? 'L' : 'R';
    if (this.held === p && this.phase === 'play') { const k: ActKind = spec.kind !== 'pass' && spec.kind !== 'through' ? 'punt' : d < 17 ? 'gkroll' : 'gkthrow', g = GIVE[k]!; p.act = this.mk(p, k, g[3], g[4], dx / d, dz / d, { spec, foot: pref, run: false }); return true; } // a keeper rolls it, throws it, or drops it onto his foot
    if (this.teams[p.team].some((q) => q !== p && q.act?.k === 'header' && !q.act.done && dist2(q.x, q.z, p.x, p.z) < 2)) return false; /* a team-mate has called for it */ let yc = b.p.y, soon = 0; if (spec.kind !== 'throw' && !this.held && this.phase === 'play' && this.aloft(p)) { // a ball in the air: with the head if it can be reached, else when it has dropped
      const rush = p.press < 2.6, hv = hyp(b.v.x, b.v.z), from = hv > 2 ? Math.atan2(-b.v.x, -b.v.z) : aim, q = angDiff(from, aim); let f = from + clamp(q * 0.6 * smooth(3.14, 1.9, Math.abs(q)), -1.15, 1.15), h = this.meetAir(p, rush, f); if (!h) { h = this.meetAir(p, rush); if (h) f = Math.atan2(h.x - p.x - p.vx * h.t, h.z - p.z - p.vz * h.t); }
      let ahead = AHEAD; if (h && Math.abs(angDiff(f, aim)) > (spec.kind === 'shot' ? 1.5 : 1.85)) { /* it has to go on behind him: a flick-on, no shot */ h = spec.kind === 'shot' ? null : this.meetAir(p, rush, from, true); if (!h) return false; f = from; ahead = OVER; }
      if (h) { const S = (ahead * p.def.height) / 1.82, v = hyp(h.x - Math.sin(f) * S - p.x, h.z - Math.cos(f) * S - p.z) / h.t; p.act = this.mk(p, 'header', h.t + 0.0166, h.t + (h.lift ? 0.3 + 2 * Math.sqrt((2 * h.lift) / 9.81) * 0.5 + 0.12 : 0.46), Math.sin(f), Math.cos(f), { spec, foot: pref, y: h.lift, run: v > 1.7, mx: h.x, mz: h.z, ahead }); if (spec.kind === 'shot' || spec.kind === 'cross') this.blockers(p, spec, h.t); return true; }
      const l = this.drops(p); if (!l) return false; yc = l.y; soon = l.t;
    }
    const k: ActKind = spec.kind === 'throw' ? 'throwin' : spec.kind === 'shot' ? (yc > 0.45 ? 'volley' : spec.power > 0.55 ? 'shot' : 'drive') : spec.kind === 'lob' || spec.kind === 'cross' || spec.kind === 'clear' ? 'cross' : 'pass'; let hit = k === 'pass' ? 0.13 : k === 'throwin' ? 0.51 : k === 'cross' ? 0.22 : 0.24; if (!spec.first) hit += turn * 0.05 + Math.max(0, turn - 1.2) * 0.13 + (k === 'pass' ? 0.03 * smooth(3, 1, p.speed) : 0); else hit = Math.min(hit, 0.2); hit = Math.max(hit, soon);
    // choose the foot: the strong one unless the ball or the angle forces the other
    const side = angDiff(p.h, Math.atan2(b.p.x - p.x, b.p.z - p.z)), to = angDiff(p.h, aim); const dead = this.phase === 'restart', foot: 'L' | 'R' = dead ? pref : Math.abs(to) > 0.7 && p.speed > 1.5 ? (to > 0 ? 'R' : 'L') /* on the run the ball is played across the body */ : p.def.foot === 'B' ? (side > 0 ? 'L' : 'R') : Math.abs(side) > 0.75 && p.press < 1.6 ? (side > 0 ? 'L' : 'R') : pref; p.act = this.mk(p, k, hit, k === 'throwin' ? 1.2 : soon + (k === 'pass' ? 0.5 : 0.72), dx / d, dz / d, { spec, foot, run: !dead && p.speed > 2.9 && (spec.first || turn < 2) }); if (dead && k !== 'throwin') p.act.hit = k === 'pass' ? 0.2 : 0.26; if (this.phase === 'play' && (spec.kind === 'shot' || spec.kind === 'cross')) this.blockers(p, spec, hit); return true;
  }
  /** defenders close to the line of a shot or a cross throw a leg or their body in the way */
  private blockers(p: P, s: KickSpec, hit: number) {
    const b = this.ball, x0 = b.p.x + p.vx * hit, z0 = b.p.z + p.vz * hit, tx = s.x - x0, tz = s.z - z0, l = hyp(tx, tz) || 1, ux = tx / l, uz = tz / l, vb = s.kind === 'shot' ? 14 + 12 * s.power : 17;
    for (const q of this.teams[1 - p.team]) {
      if (q.off || q.gk || q.act || q.stun > 0 || q.manual) continue; const dx = q.x - x0, dz = q.z - z0, al = dx * ux + dz * uz; if (al < 0.7 || al > 6 || al > l) continue; const lx = dx - ux * al, lz = dz - uz * al, lat = hyp(lx, lz); const T = hit + al / vb, reach = 0.55 + Math.max(0, T - 0.16 + 0.05 * q.a('mrk')) * (3.4 + 1.6 * q.a('acc')); if (lat > reach + 0.35) continue;
      const vsH = q.team !== this.cfg.human && this.cfg.human >= 0 ? [0.4, 0.6, 0.8, 1][this.cfg.difficulty] : 1; if (!this.rng.chance((0.3 + 0.5 * q.a('tac')) * tune.lunge * vsH)) continue; const m = lat > 0.08 ? lat : 1, ex = lat > 0.08 ? -lx / m : -uz, ez = lat > 0.08 ? -lz / m : ux; q.act = this.mk(q, 'poke', Math.max(0.1, T), Math.max(0.1, T) + 0.34, ex, ez, { v: Math.min(4.6, Math.max(0.2, (lat - 0.35) / T)), foot: Math.cos(q.h) * ex - Math.sin(q.h) * ez > 0 ? 'L' : 'R' });
    }
  }
  private actions(dt: number) {
    for (const p of this.ps) {
      const a = p.act; if (!a || p.off) continue; a.t += dt;
      if (a.k === 'slide' && a.t > 0.08 && a.t < 0.6) this.slideHit(p, a);
      if (!a.done && a.t >= a.hit) { a.done = true; if (a.spec) { if (a.k !== 'header' || this.wins(p, a)) this.strike(p, a); } else if (a.k === 'poke' && a.v === 0) this.poke(p, a); }
      if (a.t >= a.dur) { p.act = null; if (a.k === 'fall') p.act = this.mk(p, 'getup', 0, 0.9, 0, 0, { clip: a.clip }); else if (a.k === 'dive') p.act = this.mk(p, 'gkup', 0, 0.55, 0, 0, { y: a.y, v: a.dx * Math.cos(p.h) - a.dz * Math.sin(p.h) }); else if (a.k === 'slide') p.stun = 0.05; }
    }
  }
  /** two men go up for the same ball: only one of them gets his head to it */
  private wins(p: P, a: Act) {
    if (hyp(this.ball.p.x - (a.mx ?? this.ball.p.x), this.ball.p.z - (a.mz ?? this.ball.p.z)) > 0.5) return false; /* somebody else got to it first */
    const score = (q: P, c: Act) => 1.1 * q.a('hea') + 0.35 * q.a('str') + 1.6 * (q.def.height - 1.8) - 3 * (c.hit - c.t) + 0.22 * this.rng.gauss(); let mine = 0, first = true;
    for (const q of this.ps) { const c = q.act; if (q === p || !c || c.k !== 'header' || c.done || c.hit - c.t > 0.12 || hyp((c.mx ?? q.x) - (a.mx ?? p.x), (c.mz ?? q.z) - (a.mz ?? p.z)) > 0.9) continue; if (first) { mine = score(p, a); first = false; } if (score(q, c) > mine) return false; c.done = true; }
    return true;
  }
  private strike(p: P, a: Act) {
    const b = this.ball, s = a.spec!; const d = dist2(p.x, p.z, b.p.x, b.p.z), dead = this.phase === 'restart'; if (!dead && (this.held ? this.held !== p : d > (s.first ? 1.25 : 1.6) || b.p.y > p.def.height + 0.75)) { p.cool = 0.15; return; }
    if (this.owner && this.owner !== p && !dead && this.owner.team === p.team) return; const press = clamp(1 - (p.press - 0.5) / 2, 0, 1), weak = p.def.foot !== 'B' && a.foot !== p.def.foot ? (a.k === 'pass' ? 1.15 : 1.55) : 1, bodyT = Math.abs(angDiff(p.h, Math.atan2(s.x - b.p.x, s.z - b.p.z))) * (a.k === 'header' ? 0.5 : 1), rush = (1 + press * 0.55) * weak * (s.first ? 1.3 : 1) * (1 + bodyT * 0.4) * (1 + clamp(p.speed - 4.5, 0, 5) * 0.06) * (dead ? 0.72 : 1) / this.skill[p.team];
    const hum = this.cfg.free ? 0.5 : p.team === this.cfg.human && p === this.ctrl ? 0.85 : 1, g = () => this.rng.gauss() * rush * hum, from: V3 = { x: b.p.x, y: Math.max(R, b.p.y), z: b.p.z }, w = b.wind, sf = b.surface; let x = s.x, z = s.z; const head = a.k === 'header'; this.held = null; a.px = from.x; a.py = from.y; a.pz = from.z; let L; const off = new Set<P>();
    if (this.cfg.offside && !(dead && this.restart!.type !== 'freekick')) { const line = Math.max(this.offLine[1 - p.team], this.adv(p.team, b.p.x)); for (const q of this.teams[p.team]) if (q !== p && !q.off && this.adv(p.team, q.x) > line + 0.25 && this.adv(p.team, q.x) > 0) off.add(q); }
    let xg = 0; const prev = this.last && this.last.team === p.team && this.last.p !== p ? this.last.p : undefined;
    if (s.kind === 'shot') {
      xg = this.restart?.type === 'penalty' && dead ? 0.77 : xgAt(this, p.team, b.p.x, b.p.z, p) * (head ? 0.6 : 1); const fin = head ? p.a('hea') : p.a('fin') * 0.75 + p.a('pow') * 0.25, D = dist2(x, z, b.p.x, b.p.z); const sg = tune.aim * (0.026 + 0.15 * (1 - fin) ** 1.15) * (1 + clamp(s.power - 0.72, 0, 0.4) * 1.6);
      z += g() * sg * D; const y = clamp(s.y + Math.abs(this.rng.gauss()) * 0 + g() * sg * D * 0.72 + clamp(s.power - 0.82, 0, 0.3) * D * 0.16, 0.12, 9); const v = head ? 9 + 8 * p.a('hea') : (15.5 + 17 * p.a('pow') * s.power + 3 * s.power) * (weak > 1 ? 0.88 : 1);
      L = s.over ? dip(from, { x, y, z }, s.over, v, s.side * (18 + 34 * p.a('cur')), sf, w) : solveKick(from, { x, y, z }, { speed: v, side: s.side * (18 + 34 * p.a('cur')), top: s.low ? 22 : -6 }, sf, w); b.knuckle = !s.over && s.power > 0.85 && Math.abs(s.side) < 0.2 ? p.a('pow') : 0; p.s.shots++; p.s.xg += xg; this.stat[p.team].shots++; this.stat[p.team].xg += xg; this.ev('shot', p.team, { p, v });
    } else {
      const to = s.to; let firm = 1; b.knuckle = 0; const pas = s.kind === 'cross' || s.kind === 'lob' || s.kind === 'clear' ? p.a('lng') : head ? p.a('hea') * 0.8 : p.a('pas'); const sg = (0.012 + 0.10 * (1 - pas) ** 1.35) * tune.err;
      if (to && !(p === this.ctrl && s.kind === 'throw')) { // lead the runner
        for (let k = 0; k < 2; k++) { const D = dist2(x, z, b.p.x, b.p.z), t = s.kind === 'lob' || s.kind === 'cross' ? 0.75 + D / 26 : groundSpeed(D, 6, sf).t; const lead = s.kind === 'through' ? 1.15 : 0.85; if (s.kind !== 'cross') { x = to.x + clamp(to.vx * t * lead, -11, 11); z = to.z + clamp(to.vz * t * lead, -9, 9); if (s.kind === 'through') { x += this.dir[p.team] * (1 + s.power * 3.5); } } }
        x = clamp(x, -this.L2 + 0.8, this.L2 - 0.8); z = clamp(z, -this.W2 + 0.8, this.W2 - 0.8); if ((s.kind === 'pass' || s.kind === 'through') && !head && !this.cfg.free) { const w = weigh(this, p, to, x, z, s.kind === 'through'); x = w.x; z = w.z; firm = w.firm; }
      }
      const D = dist2(x, z, b.p.x, b.p.z), an = g() * sg, c = Math.cos(an), n = Math.sin(an), ddx = x - b.p.x, ddz = z - b.p.z, wt = 1 + g() * sg * 1.6; x = b.p.x + (ddx * c - ddz * n) * wt; z = b.p.z + (ddx * n + ddz * c) * wt; const side = s.side * (14 + 26 * p.a('cur'));
      if (s.kind === 'throw') (b.p.z = clamp(b.p.z, -this.W2 + 0.05, this.W2 - 0.05)), (L = solveKick({ x: b.p.x, y: b.p.y, z: b.p.z }, { x, y: 0.6, z }, { loft: 0.42 }, sf, w));
      else if (head && a.ahead === OVER) L = solveKick(from, { x: b.p.x + (x - b.p.x) * Math.min(1, 13 / D), y: 0.3, z: b.p.z + (z - b.p.z) * Math.min(1, 13 / D) }, { loft: 0.5 }, sf, w); /* it only changes course a little */
      else if (head) { const T = Math.max(0.3, D / (8.5 + 3 * p.a('hea'))); L = solveKick(from, { x, y: 0.2, z }, { loft: s.kind === 'clear' ? 0.7 : clamp(Math.atan((4.905 * T * T - from.y + 0.2) / D), -0.5, 0.6) /* down to the feet when it is near */ }, sf, w); }
      else if (s.kind === 'lob' || s.kind === 'cross' || s.kind === 'clear') { const loft = s.kind === 'clear' ? 0.72 : s.kind === 'cross' ? clamp(0.62 - D * 0.004, 0.34, 0.6) : clamp(0.95 - D * 0.012, 0.44, 0.85); L = solveKick(from, { x, y: s.y, z }, { loft: loft, side, top: s.kind === 'cross' ? -14 : -34 }, sf, w); }
      else { const va = s.kind === 'through' ? 4.2 * firm : clamp(5.2 + tune.pv + D * 0.11 + s.power * 2.6, 5, 12) + (firm - 1) * 11, r = groundSpeed(D, va, sf), v = Math.min(r.v, 27), dd = Math.hypot(x - b.p.x, z - b.p.z) || 1; L = { vx: ((x - b.p.x) / dd) * v, vy: 0.25 + D * 0.012, vz: ((z - b.p.z) / dd) * v, wx: 0, wy: -side * 0.4, wz: 0, t: r.t }; if (a.k === 'gkthrow') L.vy = clamp(D * 0.05, 0.2, 2); else if (a.k === 'gkroll') L.vy = -0.4; L.wx = L.vz / R * 0.6; L.wz = -L.vx / R * 0.6; }
      if (s.kind !== 'clear') { this.stat[p.team].pass++; p.s.pass++; } this.recv = to ?? null; this.ev(s.kind === 'throw' ? 'throw' : head ? 'header' : 'kick', p.team, { p, v: Math.hypot(L.vx, L.vy, L.vz) });
    }
    b.v.x = L.vx; b.v.y = L.vy; b.v.z = L.vz; b.w.x = L.wx; b.w.y = L.wy; b.w.z = L.wz; if (dead) { this.restart!.kicked = true; }
    this.last = { p, team: p.team, kind: s.kind === 'shot' ? 'shot' : s.kind, to: s.to, t: this.time, x: from.x, z: from.z, xg, off, counted: false, prev }; this.lastTouch = p; this.owner = null; p.cool = 0.4; p.s.touches++;
    // a defender within arm's length only blocks what is struck straight at him
    const kv = hyp(b.v.x, b.v.z) || 1; for (const q of this.teams[1 - p.team]) { if (q.off || q.gk || (q.act && q.act.k === 'poke' && q.act.v > 0)) continue; const qx = q.x - b.p.x, qz = q.z - b.p.z, qd = hyp(qx, qz); if (qd > 1.9) continue; const c = (qx * b.v.x + qz * b.v.z) / (qd * kv || 1); if (c < 0.86 || !this.rng.chance((c - 0.86) * 5 * (s.kind === 'shot' ? 1.2 * tune.block : 0.5 * tune.cut) + (s.kind === 'shot' ? 0.05 * tune.block : 0.05 * tune.cut))) q.cool = Math.max(q.cool, 0.16 + 1.2 / kv); } if (!dead) for (const q of this.teams[1 - p.team]) if (!q.gk) q.think = Math.max(q.think, tune.react * this.open * this.slow[q.team] * (1.45 - q.a('pos')) * (0.7 + this.rng.next() * 0.6)); this.predT = 0; this.predict(); this.assess();
    if (dead && !this.shoot) { this.phase = 'play'; this.restart = null; for (const q of this.ps) q.think = 0; }
    if (s.kind === 'shot' && this.onTarget()) { this.last.shotOn = true; p.s.onT++; this.stat[p.team].onT++; }
  }
  /** would the ball, untouched, end up in the goal? */
  onTarget() { const g = this.cfg.pitch, a = this.pred, d = Math.sign(this.ball.v.x) || 1; for (let i = 1; i < NP; i++) { const x0 = a[i * 3 - 3], x1 = a[i * 3]; if ((x1 * d >= this.L2 && x0 * d < this.L2)) { const t = (this.L2 - x0 * d) / ((x1 - x0) * d), y = lerp(a[i * 3 - 2], a[i * 3 + 1], t), z = lerp(a[i * 3 - 1], a[i * 3 + 2], t); return Math.abs(z) < g.goalHalfW + 0.05 && y < g.goalH + 0.03; } } return false; }
  private poke(p: P, a: Act) {
    const b = this.ball, o = this.owner, fx = p.x + a.dx * 0.55, fz = p.z + a.dz * 0.55, d = dist2(fx, fz, b.p.x, b.p.z); p.cool = 0.12; if (this.held || b.p.y > 0.7 || (o && o.team === p.team)) return;
    if (d < 0.8 && o) {
      const od = dist2(o.x, o.z, b.p.x, b.p.z), behind = clamp(Math.sin(o.h) * a.dx + Math.cos(o.h) * a.dz, 0, 1), sk = this.skill[p.team], hum = p === this.ctrl ? 0.1 : 0; const pr = clamp(tune.poke + 0.95 * (p.a('tac') * sk - o.a('dri') * this.skill[o.team]) + (od - 0.45) * 0.55 - behind * 0.3 + (p.a('str') - o.a('str')) * 0.2 + hum - (o.act?.k === 'skill' ? 0.35 : 0), 0.05, 0.92);
      if (this.rng.chance(pr)) { p.s.tackles++; this.stat[p.team].tackles++; this.ev('tackle', p.team, { p, p2: o }); if (this.rng.chance(tune.tw)) { b.v.x = p.vx * 0.5 + a.dx * 1.8; b.v.z = p.vz * 0.5 + a.dz * 1.8; this.last && (this.last.counted = true); this.last && this.last.off.clear(); this.owner = null; o.cool = 0.45; o.stun = 0.22; p.cool = 0; this.take(p); } else { const s = (this.rng.next() - 0.5) * 2; b.v.x = a.dx * 5 + a.dz * s * 4; b.v.z = a.dz * 5 - a.dx * s * 4; this.owner = null; o.cool = 0.3; p.cool = 0.3; this.lastTouch = p; if (this.last) { this.last.counted = true; this.last.off.clear(); } } this.roll(); this.predT = 0; this.ev('kick', p.team, { v: 6 }); return; }
      if (dist2(p.x, p.z, o.x, o.z) < 1.35 && this.rng.chance((0.09 + behind * 0.24 + p.a('agg') * 0.07) * tune.foul * (p.team === this.cfg.human ? 0.7 : 1) * (this.inBox(o.x, o.z, p.team) ? 0.6 : 1))) { this.foul(p, o, 0.16 + behind * 0.18); return; } p.stun = 0.34; o.s.dribbles++; return;
    }
    if (d < 0.75 && !o) { b.v.x = a.dx * 4 + p.vx * 0.4; b.v.z = a.dz * 4 + p.vz * 0.4; this.lastTouch = p; this.predT = 0; p.cool = 0.1; return; } p.stun = 0.2;
  }
  private slideHit(p: P, a: Act) {
    if (a.done && a.y) return; const b = this.ball, fx = p.x + a.dx * 0.75, fz = p.z + a.dz * 0.75; const o = this.owner && this.owner.team !== p.team ? this.owner : null;
    if (!this.held && b.p.y < 0.6 && dist2(fx, fz, b.p.x, b.p.z) < 0.62) { a.y = 1; a.done = true; const s = (this.rng.next() - 0.5) * 1.4; b.v.x = a.dx * 8 + a.dz * s * 5; b.v.z = a.dz * 8 - a.dx * s * 5; b.v.y = this.rng.next() * 1.6; this.roll(); if (o) { p.s.tackles++; this.stat[p.team].tackles++; this.ev('tackle', p.team, { p, p2: o }); if (this.rng.chance(0.5)) { o.act = this.mk(o, 'fall', 0, 1.1, 0, 0); } o.cool = 0.5; } this.owner = null; this.lastTouch = p; if (this.last) { this.last.counted = true; this.last.off.clear(); } p.cool = 0.5; this.predT = 0; this.ev('kick', p.team, { v: 9 }); return; }
    if (o && !a.y && dist2(p.x + a.dx * 0.5, p.z + a.dz * 0.5, o.x, o.z) < 0.55) { a.y = 1; a.done = true; const behind = clamp(Math.sin(o.h) * a.dx + Math.cos(o.h) * a.dz, 0, 1); if (this.rng.chance(0.62 + behind * 0.3)) this.foul(p, o, 0.38 + behind * 0.35); else o.stun = 0.3; }
  }
  /** the man who has just seen a card waits for the referee */
  booked: P | null = null;
  /** sent off: he stands there until the card has been shown, then walks to the touchline */
  private walkOff(p: P, dt: number) {
    p.leave += dt; if (p.act && (p.act.t += dt) >= p.act.dur) p.act = null; const go = p.leave > 3.2; p.sprint = p.manual = false; p.tx = p.x; p.tz = go ? Math.sign(p.z || 1) * (this.W2 + 6) : p.z; p.tv = go ? 0.24 : 0.1; p.face = go ? null : REFSIDE;
    this.locomote(p, dt); if (Math.abs(p.z) > this.W2 + 2.4 || p.leave > 50) p.leave = 0;
  }
  foul(p: P, o: P, card: number) {
    o.act = this.mk(o, 'fall', 0, 1.25, 0, 0, { clip: o.speed > 3 ? 'tumble' : 'fallback' }); p.stun = 0.5; if (!this.cfg.fouls || this.phase !== 'play') { this.owner = null; return; } p.s.fouls++; this.stat[p.team].fouls++; this.ev('foul', p.team, { p, p2: o }); this.ev('whistle', p.team, { v: 1 }); const clear = this.adv(o.team, o.x) > this.L2 - 30 && this.teams[p.team].filter((q) => !q.off && !q.gk && this.adv(o.team, q.x) > this.adv(o.team, o.x)).length === 0;
    if (this.rng.chance((card * 0.8 + (clear ? 0.3 : 0)) * (p.yellow ? 0.55 : 1)) || (p.s.fouls > 3 && !p.yellow)) { p.yellow++; const red = p.yellow > 1 || (clear && this.rng.chance(0.2)); this.stat[p.team][red ? 'red' : 'yellow']++; this.ev(red ? 'red' : 'yellow', p.team, { p }); this.booked = p; if (red) { p.off = true; p.leave = 0.01; if (this.ctrl === p) this.ctrl = null; if (p.gk) { const s = this.teams[p.team].find((q) => !q.off && !q.gk); if (s) s.gk = true; } } }
    const pen = this.inBox(o.x, o.z, p.team); this.stop(pen ? 'penalty' : 'freekick', o.team, o.x, o.z, this.booked ? 3.4 : 1.7);
  }

  // ------------------------------------------------------------------ rules and restarts
  private prevX = 0; /** where the defending block believes the ball to be */ private lagX = 0; private lagZ = 0;
  private rules() {
    const b = this.ball, { L2, W2 } = this, g = this.cfg.pitch, x = b.p.x, ax = Math.abs(x);
    if (ax > L2 + R) {
      const inside = Math.abs(b.p.z) < g.goalHalfW + 0.02 && b.p.y < g.goalH + 0.02; if (inside && Math.abs(this.prevX) <= L2 + R + 0.8) { this.goal((x * this.dir[0] > 0 ? 0 : 1) as 0 | 1); return; }
      if (!g.walls) { const def = (x * this.dir[0] > 0 ? 1 : 0) as 0 | 1, lt = this.lastTouch?.team ?? def, s = Math.sign(b.p.z) || 1; if (this.last?.kind === 'shot' && !this.last.counted) { this.last.counted = true; this.ev('miss', this.last.team, { p: this.last.p, v: hyp(Math.max(0, Math.abs(b.p.z) - g.goalHalfW), Math.max(0, b.p.y - g.goalH)) }); } if (this.shoot) return; if (lt === def) { this.stat[1 - def].corners++; this.ev('corner', (1 - def) as 0 | 1); this.stop('corner', (1 - def) as 0 | 1, Math.sign(x) * (L2 - 0.35), s * (W2 - 0.35), 1.1); } else { this.ev('goalkick', def); this.stop('goalkick', def, Math.sign(x) * (L2 - 5.5 * g.box), s * 6 * g.box, 1.1); } return; }
    }
    if (!g.walls && Math.abs(b.p.z) > W2 + R && !this.shoot) { const t = (1 - (this.lastTouch?.team ?? 0)) as 0 | 1; if (this.last) this.last.counted = true; this.stop('throw', t, clamp(x, -L2 + 1, L2 - 1), Math.sign(b.p.z) * W2, 0.55); }
    this.prevX = x; if (g.walls && !this.owner && !this.held && b.speed < 0.15 && this.best[0]!.it > 2 && this.best[1]!.it > 2) this.stop('drop', this.rng.int(2) as 0 | 1, 0, 0, 0.5);
  }
  private goal(team: 0 | 1) {
    if (this.shoot) { this.shootResult(true); return; } this.score[team]++; const L = this.last, own = this.lastTouch !== null && this.lastTouch.team !== team && !(L && L.team === team && L.kind === 'shot' && this.time - L.t < 2.5), p = own ? this.lastTouch! : L && L.team === team && L.kind === 'shot' ? L.p : this.lastTouch ?? this.teams[team][0]; const pen = !!L && L.xg === 0.77;
    if (!own) { p.s.goals++; if (L && !L.shotOn && L.kind === 'shot') { p.s.onT++; this.stat[team].onT++; } if (L?.kind !== 'shot') { this.stat[team].shots++; this.stat[team].onT++; p.s.shots++; p.s.onT++; } const as = L?.p === p ? L?.prev : L?.p; if (as && as !== p && as.team === team && !pen) { as.s.assists++; } this.ev('goal', team, { p, p2: as && as !== p ? as : undefined, v: this.ball.speed }); } else this.ev('goal', team, { p, own: true, v: this.ball.speed });
    this.scorers.push({ team, p, min: Math.min(Math.floor(this.clock) + 1, this.half === 1 ? 45 : this.half === 2 ? 90 : 120), own, pen }); this.scorer = own ? null : p; this.phase = 'goal'; this.stopT = 4.2; this.celebT = 0; this.owner = null; this.kickoffTeam = (1 - team) as 0 | 1; this.ev('whistle', team, { v: 1 });
    const cx = this.dir[team] * (this.L2 - 3), cz = Math.sign(p.z || 1) * (this.W2 - 5); for (const q of this.ps) { q.think = 0; if (q.team === team && !own && q === p) { const d = dist2(q.x, q.z, cx, cz) || 1; q.act = this.mk(q, 'celebrate', 9, 9, (cx - q.x) / d, (cz - q.z) / d, { v: 5.5, clip: this.rng.pick(['plane', 'kneeslide', 'armsup', 'plane']) }); } }
    if (this.cfg.firstTo && this.score[team] >= this.cfg.firstTo) this.ending = true;
  }
  stop(type: RestartType, team: 0 | 1, x: number, z: number, delay: number) {
    if (this.phase !== 'play') return; this.phase = 'dead'; this.stopT = delay; this.owner = this.held = null; this.recv = null; const adv = this.adv(team, x), D = hyp(this.L2 - adv, z); this.pending = { type, team, x, z, direct: type === 'freekick' && D < 33 && D > 12 && Math.abs(z) < 24 };
    if (type === 'corner' || type === 'freekick' || type === 'penalty' || type === 'goalkick' || type === 'throw') this.ev(type === 'goalkick' ? 'goalkick' : type === 'throw' ? 'throw' : type === 'corner' ? 'whistle' : type, team, { v: 0.5 });
    if (type === 'throw') { const t = this.teams[team].filter((p) => !p.off && !p.gk).sort((a, b) => dist2(a.x, a.z, x, z) - dist2(b.x, b.z, x, z))[0]; this.pending.taker = t; this.stopT = clamp(dist2(t.x, t.z, x, z) / 7, 0.7, 2.4); }
  }
  private taker(type: RestartType, team: 0 | 1, x: number, z: number): P {
    const on = this.teams[team].filter((p) => !p.off), out = on.filter((p) => !p.gk).length ? on.filter((p) => !p.gk) : on, by = (f: (p: P) => number) => out.slice().sort((a, b) => f(b) - f(a))[0]; if (this.cfg.lockId !== undefined && this.ctrl?.team === team && !this.ctrl.off && (type === 'penalty' || type === 'freekick' || type === 'corner') && this.ctrl.def.a.fin > 60) return this.ctrl;
    if (type === 'goalkick') return this.gk(team) ?? out[0]; if (type === 'penalty') return by((p) => p.def.a.fin + p.def.a.cur * 0.3); if (type === 'corner') return by((p) => p.def.a.lng + p.def.a.cur * 0.6 - p.def.a.hea * 0.4); if (type === 'freekick') return this.pending?.direct ? by((p) => p.def.a.cur + p.def.a.pow * 0.4 + p.def.a.fin * 0.3) : out.sort((a, b) => dist2(a.x, a.z, x, z) - dist2(b.x, b.z, x, z))[0];
    if (type === 'kickoff') return out[out.length - 1]; return this.pending?.taker ?? out.sort((a, b) => dist2(a.x, a.z, x, z) - dist2(b.x, b.z, x, z))[0];
  }
  setup() {
    const r = this.pending!; this.booked = null; this.doSubs(); this.phase = 'restart'; const tk = this.taker(r.type, r.team, r.x, r.z), d = this.dir[r.team], B = this.ball, k = this.cfg.pitch.box; this.owner = this.held = this.recv = null; this.last = null; this.scorer = null; B.place(r.x, r.z); this.lagX = r.x; this.lagZ = r.z; this.prevX = r.x; this.predT = 0; this.predict();
    for (const p of this.ps) { p.act = null; p.stun = 0; p.cool = 0; p.run = null; p.mark = null; p.think = 0; p.manual = false; p.pend = null; }
    const put = (p: P, x: number, z: number, face?: number) => { p.x = clamp(x, -this.L2 - 3.2, this.L2 + 3.2); p.z = clamp(z, -this.W2 - 3.2, this.W2 + 3.2); p.vx = p.vz = 0; p.tx = p.x; p.tz = p.z; p.h = face ?? Math.atan2(B.p.x - p.x, B.p.z - p.z); };
    let aim = Math.atan2(d, 0); let wait = 1.1 + this.rng.next() * 0.8;
    // the taker waits behind the ball and to the side, so that he comes onto it with his better foot
    const runUp = (back: number, side: number, face = aim) => { const s = tk.def.foot === 'L' ? -side : side; put(tk, B.p.x - Math.sin(face) * back + Math.cos(face) * s, B.p.z - Math.cos(face) * back - Math.sin(face) * s); };
    if (r.type !== 'throw') { // the camera cuts, so everybody may be placed at once
      for (const t of [0, 1] as const) for (const p of this.teams[t]) { if (p.off) continue; const [x, z] = this.anchor(p, t === r.team, r.type === 'kickoff'); put(p, x, z); }
      if (r.type === 'kickoff') { for (const p of this.teams[1 - r.team]) if (!p.off && dist2(p.x, p.z, 0, 0) < 9.6 * k) { const q = Math.atan2(p.z, p.x || -this.dir[p.team]); put(p, Math.cos(q) * 9.8 * k * (Math.cos(q) * this.dir[p.team] > 0 ? -1 : 1), Math.sin(q) * 9.8 * k); } put(tk, -d * 0.45, 0.1, Math.atan2(d, 0)); const m = this.teams[r.team].filter((p) => !p.off && p !== tk && !p.gk).slice(-1)[0]; if (m) put(m, -d * 7 * k, 5 * k); }
      if (r.type === 'corner') { this.cornerPos(r, put); aim = Math.atan2(-d * 9 * k, -Math.sign(r.z) * (this.W2 - 3)); runUp(2.5, 1); } if (r.type === 'penalty') { B.place(d * (this.L2 - 11 * k), 0); for (const p of this.ps) { if (p.off || p === tk) continue; if (p.gk && p.team !== r.team) put(p, d * (this.L2 - 0.15), 0); else if (!(p.gk)) put(p, d * (this.L2 - (17.5 + (p.i % 3) * 1.6) * k), (((p.i * 7) % 22) - 11) * 1.25 * k); } runUp(3.3, 1.3); wait = 1.6; }
      if (r.type === 'freekick') { const gx = d * this.L2; aim = Math.atan2(gx - r.x, -r.z); if (r.direct) this.wall(r, put, tk); else { for (const p of this.teams[1 - r.team]) if (!p.off && !p.gk && dist2(p.x, p.z, r.x, r.z) < 9.15) { const q = Math.atan2(-this.dir[r.team] * 0 + p.z - r.z, p.x - r.x || d); put(p, r.x + Math.cos(q) * 9.3, r.z + Math.sin(q) * 9.3); } } if (r.direct) runUp(3.4, 1.7); else runUp(2, 0.6); wait = r.direct ? 2 : 0.9; }
      if (r.type === 'goalkick') { runUp(3.7, 1.3); wait = 1.3; } this.ev('cut', r.team);
    } else { const s = Math.sign(r.z); if (dist2(tk.x, tk.z, r.x, r.z) > 2.5) { this.ev('cut', r.team); } put(tk, r.x, r.z + s * 0.25, Math.atan2(d * 0.4, -s)); tk.z = r.z + s * 0.25; this.held = tk; aim = tk.h; wait = 0.8 + this.rng.next() * 0.6; }
    this.restart = { type: r.type, team: r.team, x: r.x, z: r.z, taker: tk, t: 0, wait, direct: !!r.direct, aim, kicked: false }; if (this.cfg.human === r.team && this.cfg.lockId === undefined) this.ctrl = tk; else if (this.cfg.human >= 0 && this.cfg.lockId === undefined) this.ctrl = this.teams[this.cfg.human as 0 | 1].filter((p) => !p.off && !p.gk).sort((a, b) => dist2(a.x, a.z, r.x, r.z) - dist2(b.x, b.z, r.x, r.z))[0]; this.hs.reset(); this.assess(); if (r.type === 'kickoff') this.ev('kickoff', r.team); if (r.type === 'penalty') this.ev('penalty', r.team, { p: tk, v: 1 });
  }
  private cornerPos(r: { team: 0 | 1; x: number; z: number }, put: (p: P, x: number, z: number, h?: number) => void) {
    const k = this.cfg.pitch.box, d = this.dir[r.team], gx = d * this.L2, s = Math.sign(r.z), att = this.teams[r.team].filter((p) => !p.off && !p.gk), tk = this.taker('corner', r.team, r.x, r.z); const spots: [number, number][] = [[5.5, 2.5], [7, -1.5], [9.5, 4.5], [10.5, -4.5], [6.5, -5.5], [15, 0.5], [19, 9], [21, -8], [38, 6], [41, -8]]; const air = att.filter((p) => p !== tk).sort((a, b) => b.def.a.hea - a.def.a.hea);
    air.forEach((p, i) => { const q = spots[i] ?? [30, 0]; put(p, gx - d * q[0] * k, s * q[1] * k); }); const def = this.teams[1 - r.team].filter((p) => !p.off && !p.gk).sort((a, b) => b.def.a.hea - a.def.a.hea); def.forEach((p, i) => { if (i < 6 && air[i]) { p.mark = air[i]; put(p, air[i].x + d * 0.9 * k, air[i].z + s * 0.35); } else if (i === 6) put(p, gx - d * 0.6, s * (this.cfg.pitch.goalHalfW - 0.3)); else if (i === 7) put(p, gx - d * 5.5 * k, s * 6.5 * k); else put(p, gx - d * (18 + (i - 8) * 9) * k, s * (i - 9) * 7 * k); }); const g = this.gk(1 - r.team); if (g) put(g, gx - d * 1.2, s * 0.2);
  }
  private wall(r: { team: 0 | 1; x: number; z: number }, put: (p: P, x: number, z: number, h?: number) => void, tk: P) {
    const d = this.dir[r.team], gx = d * this.L2, D = hyp(gx - r.x, r.z), n = D > 28 ? 3 : D > 22 ? 4 : 5, near = Math.sign(r.z || 1) * this.cfg.pitch.goalHalfW * 0.55, ux = (gx - r.x), uz = near - r.z, l = hyp(ux, uz), wx = r.x + (ux / l) * 9.15, wz = r.z + (uz / l) * 9.15; const def = this.teams[1 - r.team].filter((p) => !p.off && !p.gk).sort((a, b) => b.def.height - a.def.height); def.forEach((p, i) => { if (i < n) { const o = (i - (n - 1) / 2) * 0.62; put(p, wx - (uz / l) * o, wz + (ux / l) * o); p.wall = true; } else if (i < n + 5) put(p, gx - d * (9 + ((i * 3) % 7)), (((i * 5) % 9) - 4) * 2.6); }); const att = this.teams[r.team].filter((p) => !p.off && !p.gk && p !== tk).sort((a, b) => b.def.a.hea - a.def.a.hea); att.slice(0, 5).forEach((p, i) => put(p, gx - d * (10.5 + ((i * 3) % 7)), (((i * 5) % 9) - 4) * 2.9 + 1)); const g = this.gk(1 - r.team); if (g) put(g, gx - d * 0.9, -near * 0.45);
  }
  private restartStep(dt: number) {
    const r = this.restart!; r.t += dt; const p = r.taker, hum = this.ctrl === p && this.cfg.human === r.team; if (p.off) { this.pending = { ...r }; this.setup(); return; } if (r.type === 'drop') { this.phase = 'play'; this.restart = null; return; } if (p.act || (hum && r.t < 14)) return;
    if (r.t > r.wait) { p.think = 0; think(this, p); }
  }
  /** formation position in world space; `att` = own team has the ball */
  anchor(p: P, att: boolean, kick = false): [number, number] {
    const t = p.team, d = this.dir[t], tac = this.cfg.teams[t].tac, s = this.slots[t][Math.min(p.slot, this.slots[t].length - 1)], K = this.cfg.pitch.L / 105, W = this.W2, ox = att || kick || p.gk ? this.ball.p.x : this.lagX, oz = att || kick || p.gk ? this.ball.p.z : this.lagZ, bx = this.adv(t, ox) / K, bz = oz / W; if (p.gk) return [d * (-this.L2 + 5 * K + Math.max(0, bx + 10) * 0.16 * K), clamp(this.ball.p.z * 0.1, -3, 3)];
    if (kick) return [d * Math.min(-1.2, (-40 + s.d * 37) * K), d * s.s * W * 0.72]; const m = tac.mentality; let line: number, len: number, wid: number, shift: number;
    if (att) { line = clamp(tune.al + (bx + 52) * tune.as + m * 2.5 + tac.line * 5, -40, 10); /* from the own back line up to the last defender: the pitch is made as big as possible */ const top = Math.max(this.offLine[1 - t] / K, bx) + 1; len = clamp(top - line, 28, 52) + tune.deep; wid = tune.aw + tac.width * 0.24; shift = 0.12; if (line + len > 47) len = 47 - line; } else { line = clamp(bx * 0.62 - 22 + tune.line + tac.line * 12 + m * 1.5, -40, 9); len = 29 + tac.press * 7 + tune.dl * this.open; wid = 0.5 + tac.width * 0.1; shift = 0.34; line = Math.min(line, bx - 3 > -38 ? bx - 3 : -38); }
    let x = line + s.d * len, z = s.s * wid; if (att && Math.abs(s.s) > 0.7 && s.d < 0.2) x += 7 + m * 3; if (att && Math.abs(s.s) > 0.6 && s.d > 0.6 && bx > 15) z *= Math.abs(bz) > 0.45 && Math.sign(bz) !== Math.sign(d * s.s) ? 0.5 : 0.9; z = clamp(d * z + bz * shift, -0.95, 0.95); return [d * clamp(x, -50, 47.5) * K, z * W];
  }
  doSubs() { for (const q of this.subQ) { const { out, inn, team } = q; if (this.subsUsed[team] >= this.cfg.subs || out.off) continue; this.subsUsed[team]++; const old = out.def; this.outList.push(old); out.hist = [...(out.hist ?? []), { def: old, s: out.s }]; out.def = this.tuned(inn, team, out.slot); out.s = { ...out.s, goals: 0, assists: 0, shots: 0, onT: 0, xg: 0, pass: 0, passOk: 0, tackles: 0, inter: 0, saves: 0, fouls: 0, dist: 0, touches: 0, keyPass: 0, dribbles: 0 }; out.st = inn.fit ?? 1; out.yellow = 0; out.tune(); this.cfg.teams[team].bench = this.cfg.teams[team].bench.filter((b) => b.id !== inn.id); this.ev('sub', team, { p: out, x: old.id }); (this.events[this.events.length - 1] as any).outName = old.short; } this.subQ = []; }
  setFormation(team: 0 | 1, f: string) { this.cfg.teams[team].tac.formation = f; this.slots[team] = FORMATIONS[f]; }

  // ------------------------------------------------------------------ penalty shoot-out
  private startShootout() { this.phase = 'shootout'; this.ev('shootout', 0); this.shoot = { turn: this.rng.int(2) as 0 | 1, t: 0, state: 'wait', order: [0, 0] }; this.dir = [1, 1]; this.pens = [[], []]; this.keptStat = [{ ...this.stat[0] }, { ...this.stat[1] }]; this.keptS = this.ps.map((p) => ({ ...p.s })); }
  /** kicks of a shoot-out belong to nobody's match statistics */
  private uncount() { this.stat = [{ ...this.keptStat[0] }, { ...this.keptStat[1] }]; for (let i = 0; i < this.ps.length; i++) this.ps[i].s = { ...this.keptS[i] }; }
  private shootoutStep(dt: number) {
    const s = this.shoot!; s.t += dt; if (s.state === 'wait') { if (s.t < 1.5) return; const t = s.turn, list = this.teams[t].filter((p) => !p.off && !p.gk).sort((a, b) => b.def.a.fin - a.def.a.fin), tk = list[s.order[t]++ % list.length], g = this.gk(1 - t)!, k = this.cfg.pitch.box; this.dir = t === 0 ? [1, -1] : [-1, 1]; const d = this.dir[t]; this.ball.place(d * (this.L2 - 11 * k), 0); this.held = this.owner = null; this.last = null; for (const p of this.ps) { p.act = null; p.stun = 0; p.vx = p.vz = 0; p.pend = null; if (p === tk) { p.x = d * (this.L2 - 11 * k - 3.3); p.z = (tk.def.foot === 'L' ? 1.3 : -1.3) * d; p.h = Math.atan2(d * 3.3, -p.z); } else if (p === g) { p.x = d * (this.L2 - 0.15); p.z = 0; } else { p.x = d * -2 + (p.team ? 1 : -1); p.z = (p.slot - 5) * 1.1; if (p.gk) { p.x = d * (this.L2 - 8); p.z = 26; } } p.tx = p.x; p.tz = p.z; } this.ev('cut', t); this.phase = 'restart'; this.restart = { type: 'penalty', team: t, x: this.ball.p.x, z: 0, taker: tk, t: 0, wait: 1.6, direct: true, aim: Math.atan2(d, 0), kicked: false }; if (this.cfg.human === t) this.ctrl = tk; else if (this.cfg.human >= 0) this.ctrl = this.cfg.human === g.team ? g : null; this.hs.reset(); s.state = 'aim'; s.t = 0; this.ev('penalty', t, { p: tk }); this.predict(); this.assess(); return; }
    if (s.state === 'aim') { this.restartStep(dt); if (this.restart?.kicked) { s.state = 'fly'; s.t = 0; this.phase = 'shootout'; this.restart = null; } return; }
    if (s.state === 'fly') { if (this.held || s.t > 2.6 || (this.ball.speed < 1 && s.t > 0.7) || this.ball.v.x * this.dir[s.turn] < -0.5) this.shootResult(false); }
  }
  private shootResult(ok: boolean) {
    const s = this.shoot!; if (s.state !== 'fly') return; this.uncount(); this.pens[s.turn].push(ok); this.ev(ok ? 'goal' : 'save', ok ? s.turn : ((1 - s.turn) as 0 | 1), { p: ok ? this.last?.p : this.gk(1 - s.turn) ?? undefined, v: 99 }); const a = this.pens[0].filter(Boolean).length, b = this.pens[1].filter(Boolean).length, na = this.pens[0].length, nb = this.pens[1].length; const la = Math.max(0, 5 - na), lb = Math.max(0, 5 - nb); if ((na >= 5 && nb >= 5 && na === nb && a !== b) || (na <= 5 && nb <= 5 && (a > b + lb || b > a + la))) { this.shoot = null; this.finish(); return; } s.turn = (1 - s.turn) as 0 | 1; s.state = 'wait'; s.t = 0;
  }
  get winner(): 0 | 1 | -1 { if (this.score[0] !== this.score[1]) return this.score[0] > this.score[1] ? 0 : 1; const a = this.pens[0].filter(Boolean).length, b = this.pens[1].filter(Boolean).length; return a === b ? -1 : a > b ? 0 : 1; }
  /** 1..10 match mark */
  rating(p: P) { const s = p.s, t = this.score[p.team], c = this.score[1 - p.team], acc = s.pass ? s.passOk / s.pass : 0.75; const back = p.slot <= 4 || p.gk; return clamp(6.2 + s.goals * 1.05 + s.assists * 0.7 + (s.onT - s.goals) * 0.1 + s.tackles * 0.13 + s.inter * 0.07 + s.saves * 0.28 + (acc - 0.75) * 1.4 + Math.min(s.pass, 30) * 0.012 + (t > c ? 0.3 : t < c ? -0.25 : 0) + (back ? (c === 0 ? 0.5 : -c * 0.18) : 0) - s.fouls * 0.1 - p.yellow * 0.3 - (p.off ? 1.2 : 0), 3, 10); }
}
