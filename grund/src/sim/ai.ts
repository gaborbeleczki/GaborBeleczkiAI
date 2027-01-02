import { angDiff, clamp, dist2, hyp, lerp, smooth } from '../core/math.ts';
import { groundSpeed } from './ball.ts';
import type { Match } from './match.ts';
import { REFSIDE, spot, type KickSpec, type P } from './types.ts';

/** match balance, tuned against real per-match averages with tests/calib.ts */
export const tune = { /** extra reaction time of keepers in the small street goals */ cage: 0.2, shotc: -0.07, shot: 0.032, err: 1.2, def: 1, zone: 0, tack: 3.4, poke: 0.4, mark: 0.88, block: 2.5, fat: 3.2, foul: 1.5, slide: 1.6, fwd: 1, pass: 1, runs: 2, gk: -0.24, cut: 0.4, near: 0.6, lost: 0.75, nick: 0.6, shield: 0.98, open: 0.92, carry: 1.12, gap: -0.8, thr: 0.85, cr: 1.4, v2: 0.35, dive: 0.62, aim: 1.65, line: 0, deep: 0, pv: 0, react: 0.7, wf: 1, ws: 1, wt: 1, fp: 0.9, al: -34, as: 0.42, aw: 0.8, so: 0.75, s2: 0.4, sr: 10, de: 0.7, pe: 0.4, sv: 0.15, dl: 0, lunge: 1.7, wide: 0.12, brave: 0.35, ke: 0.4, pb: 0.002, rc: 0.25, hu: 0, tw: 0.82, ft: 3.6, lag: 0.8, sh: 0.006, /** calm players: how much of it (1 all), strongest push, brake and turn (m/s²), how near the ball nobody is calm (m), how eagerly they close a gap (1/s) */ calm: 1, ca: 2.6, cb: 3.4, cl: 3.6, cn: 11, ck: 0.9, wv: 1, /** how close an opponent has to be (m), or how soon at the ball (s), before a high ball is headed on */ duel: 1, duelT: 0, /** longest pass with the head (m) */ nod: 14 };
const scale = (m: Match) => m.cfg.pitch.L / 105;
/** chance of scoring if the team simply has the ball here (expected possession value) */
export function value(m: Match, team: number, x: number, z: number) { const k = scale(m), dx = Math.max(0.5, m.L2 - m.adv(team, x)) / k, az = Math.abs(z) / k, d = hyp(dx, az), c = dx / d; return 0.008 + tune.v2 * Math.exp(-d / 9.5) * (0.3 + 0.7 * c) + 0.032 * Math.exp(-d / 30); }
/** a ball behind the last defender is worth far more than its position alone */
const clearRun = (m: Match, t: number, x: number) => (m.adv(t, x) > m.offLine[1 - t] + 0.8 && m.L2 - m.adv(t, x) < 48 * scale(m) ? 2.1 : 1);
/** chance of scoring with a shot from here, with bodies in the way */
/** chance of a goal from here; soft below 1: how it looks to a player who does not mind legs in the way */
export function xgAt(m: Match, team: number, x: number, z: number, p?: P, soft = 1) {
  const k = scale(m), dx = Math.max(0.3, m.L2 - m.adv(team, x)) / k, d = hyp(dx, z / k), c = dx / d; let g = (0.95 * Math.exp(-d / 7.2) + 0.015) * Math.pow(c, 1.1) * (k < 0.7 ? 1.5 : 1); const gx = m.dir[team] * m.L2; let keeper = false, block = 1;
  for (const o of m.teams[1 - team]) { if (o.off) continue; const ax = gx - x, az = -z, l = hyp(ax, az) || 1, t = ((o.x - x) * ax + (o.z - z) * az) / (l * l); if (t <= 0.02 || t > 1.02) continue; const off = Math.abs((o.x - x) * (az / l) - (o.z - z) * (ax / l)), half = m.cfg.pitch.goalHalfW * t + 0.45; if (off < half) { if (o.gk) keeper = true; else block *= 0.45 + 0.4 * (off / half); } }
  g *= soft === 1 ? block : Math.pow(block, soft); if (!keeper) g = Math.min(0.92, g * 2.4 + 0.12 * Math.exp(-d / 14)); if (block === 1 && d < 20) g *= 1.25; if (p) g *= clamp(1.12 - 0.35 * clamp(1 - (p.press - 0.6) / 1.6, 0, 1), 0.7, 1.12); return clamp(g, 0.004, 0.95);
}
export function passProb(m: Match, p: P, to: P, x: number, z: number, air: boolean, quick = false, firm = 1) {
  const b = m.ball.p, D = dist2(b.x, b.z, x, z); if (D < 2) return 0; const pas = p.a(air ? 'lng' : 'pas'), avg = air ? 15 : clamp(8.5 + tune.pv + D * 0.2, 9, 17) * firm, tb = D / avg + (air ? 0.55 : 0.1); let pr = 1;
  for (const o of m.teams[1 - p.team]) {
    if (o.off || o.stun > 0.4) continue; const ox = o.x - b.x, oz = o.z - b.z, along = (ox * (x - b.x) + oz * (z - b.z)) / D; if (along < -2 || along > D + 14) continue; const od = hyp(ox, oz); if (!air && od < 2 && along > 0.84 * od) pr *= tune.near; let worst = 0;
    for (let i = air ? 6 : 1; i <= 6; i++) { const f = i / 6, px = b.x + (x - b.x) * f, pz = b.z + (z - b.z) * f, e = m.eta(o, px, pz) + 0.12, mg = e - tb * (air ? 1 : f * (0.85 + 0.15 * f)); worst = Math.max(worst, clamp(0.45 - mg * 1.7, 0, 0.95)); if (worst > 0.9) break; } pr *= 1 - worst * (o.gk && air ? 1 : 0.92); if (pr < 0.03) return pr;
  }
  const tr = m.eta(to, x, z); if (tr > tb + 0.25) pr *= clamp(1 - (tr - tb - 0.25) * 0.8, 0.05, 1); return pr * (1 - Math.min(0.75, Math.pow(D / 90, 1.5) * (1.7 - pas))) * (quick ? 0.93 : 1);
}
interface Opt { u: number; spec?: KickSpec; mv?: { x: number; z: number; v: number; sprint: boolean } }
const spec = (kind: KickSpec['kind'], x: number, z: number, o: Partial<KickSpec> = {}): KickSpec => ({ kind, x, z, y: 0.2, power: 0.5, side: 0, ...o });
export const offside = (m: Match, r: P) => m.cfg.offside && m.adv(r.team, r.x) > Math.max(m.offLine[1 - r.team], m.adv(r.team, m.ball.p.x)) + 0.15 && m.adv(r.team, r.x) > 0;

export function shotSpec(m: Match, p: P, first = false): KickSpec {
  const g = m.cfg.pitch, gx = m.dir[p.team] * m.L2, k = m.gk(1 - p.team), b = m.ball.p, D = dist2(b.x, b.z, gx, 0), kz = k ? k.z : 0; const far = Math.abs(kz) > 0.25 ? -Math.sign(kz) : m.rng.chance(0.6) ? -Math.sign(b.z || 1) : Math.sign(b.z || 1); const s = m.rng.chance(0.82) ? far : -far; const z = s * (g.goalHalfW - (g.walls ? lerp(0.45, 0.24, p.a('fin')) : lerp(0.75, 0.42, p.a('fin')))); const place = D < 13 && p.press > 1.4; const pw = place ? 0.5 + m.rng.next() * 0.2 : clamp(0.55 + D * 0.014 + m.rng.next() * 0.12, 0.55, 0.98); const y = first && b.y > 1.4 ? 0.4 + m.rng.next() * 1.2 : place ? 0.25 + m.rng.next() * 0.6 : m.rng.chance(0.55) ? 0.35 + m.rng.next() * 0.5 : 1.2 + m.rng.next() * 0.75;
  return spec('shot', gx, z, { y: Math.min(y, g.goalH - 0.35), power: pw, side: clamp((Math.sign(z - b.z) * m.dir[p.team]) * (place || D > 18 ? 0.55 : 0.2), -1, 1), first });
}
/** where exactly to play it: to the safe foot, a step short or into the space, and how hard. Good passers see more of it */
export function weigh(m: Match, p: P, to: P, x: number, z: number, thr: boolean): { x: number; z: number; firm: number } {
  const t = p.team, d = m.dir[t], b = m.ball.p, k = scale(m), eye = clamp((0.5 + 0.5 * p.a('pas')) * (0.7 + 0.3 * p.a('pos')) * m.skill[t], 0.3, 1), D = dist2(b.x, b.z, x, z) || 1, ux = (x - b.x) / D, uz = (z - b.z) / D; let foe: P | null = null, fd = 7; for (const o of m.teams[1 - t]) { const e = dist2(o.x, o.z, x, z); if (!o.off && e < fd) { fd = e; foe = o; } } const ax = foe ? (x - foe.x) / (fd || 1) : 0, az = foe ? (z - foe.z) / (fd || 1) : 0;
  const spots: [number, number][] = thr ? [[0, 0], [d * 3 * k, 0], [d * 6 * k, 0], [d * 9.5 * k, 0], [d * 5 * k, 3.5 * k], [d * 5 * k, -3.5 * k], [d * 9 * k, 5 * k], [d * 9 * k, -5 * k]] : [[0, 0], [ax * 1.3, az * 1.3], [ax * 2.6, az * 2.6], [-ux * 2.5, -uz * 2.5], [-ux * 1.3 + ax * 1.5, -uz * 1.3 + az * 1.5], [d * 2.2, 0]];
  let best = { x, z, firm: 1 }, bu = -9; for (const [ox, oz] of spots) for (const firm of [1, 1.28]) { if (firm > 1 && !tune.wf) continue; if (thr && !tune.wt && ox + oz) continue; const e = (thr ? 1 : eye) * tune.ws, px = clamp(x + ox * e, -m.L2 + 1, m.L2 - 1), pz = clamp(z + oz * e, -m.W2 + 0.8, m.W2 - 0.8); const pr = passProb(m, p, to, px, pz, false, false, firm), v = thr ? value(m, t, px, pz) * clearRun(m, t, px) + 0.012 : value(m, t, px, pz) + 0.03; const u = pr * v * (firm > 1 ? tune.fp + 0.07 * to.a('ctl') : 1) * (ox || oz ? 0.985 : 1) + m.rng.gauss() * 0.0015 * (1 - eye); if (u > bu) { bu = u; best = { x: px, z: pz, firm }; } }
  return best;
}
/** the brain of whoever has the ball */
export function options(m: Match, p: P, first = false): Opt {
  const t = p.team, b = m.ball.p, k = scale(m), tac = m.cfg.teams[t].tac, opts: Opt[] = [], sharp = clamp(p.a('pos') * 0.6 + p.a('pas') * 0.4, 0.2, 1) * m.skill[t], noise = 0.008 * (1.25 - sharp), adv = m.adv(t, b.x), v0 = value(m, t, b.x, b.z), held = m.held === p; const n = () => m.rng.gauss() * noise; const near = m.L2 - adv;
  const lost = (x: number, z: number) => value(m, 1 - t, x, z) * tune.lost + 0.004; const urge = Math.min(0.02, Math.max(0, p.hold - 1.2) * 0.008) - (first || p.press < 1.7 || held ? 0 : Math.max(0, 0.75 - tac.tempo * 0.35 - p.hold) * 0.05);
  // shoot
  if (!held && near < 34 * k && !p.gk) { const g = xgAt(m, t, b.x, b.z, p, m.cfg.pitch.walls ? 1 : tune.brave) * (0.62 + 0.55 * p.a('fin')) * (first ? 0.85 : 1); let u = g * 1.15 - 0.004 + (m.cfg.pitch.walls && m.cfg.keepers ? tune.shotc : near < 28 * k ? tune.shot : 0) + n() * 0.6; if (near < 26 * k && near > 15 * k) u += 0.02 * p.a('pow') * p.a('fin'); if (near < 27 * k && Math.abs(b.z) < 16 * k) u += 0.012 + (p.press > 2 ? 0.012 : 0); if (g > 0.02) opts.push({ u, spec: shotSpec(m, p, first) }); }
  // pass
  for (const r of m.teams[t]) {
    if (r === p || r.off || (r.act && r.act.k === 'fall')) continue; if (r.gk && (near < 60 * k || held)) continue; if (offside(m, r) && m.rng.chance(r.run ? 0.55 : 0.93)) continue; const D0 = dist2(b.x, b.z, r.x, r.z); if (D0 < 3 * k || D0 > 58) continue;
    const tm = groundSpeed(D0, 6, m.ball.surface).t, lx = clamp(r.x + clamp(r.vx * tm * 0.85, -8, 8), -m.L2 + 1, m.L2 - 1), lz = clamp(r.z + clamp(r.vz * tm * 0.85, -7, 7), -m.W2 + 1, m.W2 - 1), open = clamp((r.press - 1) / 5, 0, 1), callB = r === m.ctrl && (m.hs.callT > 0) ? 0.06 : 0;
    if (D0 < 38) { const pr = Math.pow(passProb(m, p, r, lx, lz, false, first), tune.pe); if (pr > 0.45) { const gain = value(m, t, lx, lz) * (clearRun(m, t, lx) > 1 ? 1.5 : 1); const fwd = (m.adv(t, lx) - adv) / 40; opts.push({ u: pr * (gain * (0.86 + 0.24 * open) + tune.pb + fwd * 0.012 * tune.fwd * (0.6 + tac.tempo + tac.mentality * 0.25)) - (1 - pr) * lost(lerp(b.x, lx, 0.7), lerp(b.z, lz, 0.7)) + urge + callB + n() - (r.gk ? 0.014 + (D0 < 12 ? 0.02 : 0) : 0) + clamp((2.4 - p.press) * 0.004, 0, 0.01) - (p.press > 1.8 && k > 0.7 ? tune.sh * Math.max(0, 1 - D0 / 15) : 0), spec: spec('pass', lx, lz, { to: r, power: D0 > 22 ? 0.7 : 0.4, first, pr }) }); } }
    // through ball for a runner
    if (r.run && !held && m.adv(t, r.x) > adv - 12) { const rx = clamp(r.x + m.dir[t] * 9 * k + r.vx * 0.5, -m.L2 + 2, m.L2 - 3), rz = clamp(lerp(r.z, r.run.z, 0.6), -m.W2 + 2, m.W2 - 2); const air = passProb(m, p, r, rx, rz, true) * 0.92, gr = passProb(m, p, r, rx, rz, false), pq = Math.max(air, gr), pr = 0.22 + 0.45 * pq; if (pq > 0.14) opts.push({ u: pr * value(m, t, rx, rz) * clearRun(m, t, rx) * tune.thr - (1 - pr) * lost(rx, rz) * 0.6 + 0.004 + urge + n(), spec: air > gr ? spec('lob', rx, rz, { to: r, y: 0.3, first, pr }) : spec('through', rx, rz, { to: r, power: 0.6, first, pr }) }); }
    // long diagonal or chip
    if (D0 > 17 && open > 0.3) { const pr = passProb(m, p, r, lx, lz, true, first); if (pr > 0.4) opts.push({ u: pr * value(m, t, lx, lz) * (1 + 0.35 * open) - (1 - pr) * lost(lx, lz) * 0.7 + urge + n(), spec: spec('lob', lx, lz, { to: r, y: 0.5, first, pr }) }); }
    // cross
    if (!held && near < 24 * k && Math.abs(b.z) > 13 * k && m.inBox(r.x, r.z, 1 - t) && Math.abs(r.z) < 11 * k) { const o = clamp((r.press - 0.4) / 2.2, 0.1, 1); opts.push({ u: (0.3 + 0.45 * o) * xgAt(m, t, r.x, r.z) * 0.95 * tune.cr * (0.6 + 0.5 * r.a('hea')) + 0.012 * p.a('lng') + urge + n(), spec: spec('cross', clamp(r.x + m.dir[t] * 0.8, -m.L2 + 1, m.L2 - 1), r.z * 0.85, { to: r, y: 1.7, side: Math.sign(b.z) * m.dir[t] * 0.6, first }) }); }
  }
  // carry
  if (!first && !held) {
    const dri = p.a('dri') * m.skill[t], hx = Math.atan2(p.vx, p.vz); for (let i = 0; i < 9; i++) {
      const a = Math.atan2(m.dir[t], 0) + (i - 4) * 0.62, dx = Math.sin(a), dz = Math.cos(a), len = 6 * k; let ex = b.x + dx * len, ez = b.z + dz * len; if (Math.abs(ex) > m.L2 - 0.8 || Math.abs(ez) > m.W2 - 0.8) continue; const turn = p.speed > 2 ? Math.abs(angDiff(hx, a)) : 0; let keep = 1, gap = 12;
      for (const o of m.teams[1 - t]) { if (o.off || o.stun > 0.3) continue; const e1 = m.eta(o, b.x + dx * len * 0.45, b.z + dz * len * 0.45) - 0.42 - turn * 0.1, e2 = m.eta(o, ex, ez) - 0.95 - turn * 0.1; const w = Math.max(clamp(0.45 - e1 * 0.9, 0, 0.9), clamp(0.4 - e2 * 0.7, 0, 0.85)); keep *= 1 - w * (tune.carry - dri * 0.72); const al = (o.x - b.x) * dx + (o.z - b.z) * dz; const q = hyp(o.x - b.x, o.z - b.z), sd = Math.abs((o.x - b.x) * dz - (o.z - b.z) * dx); if (al > 0) { gap = Math.min(gap, q); if (al < 3.2 && sd < 0.95) keep *= 0.42 + 0.25 * dri; } }
      const g = value(m, t, ex, ez) * (clearRun(m, t, ex) > 1 ? 1.7 : 1); if (m.adv(t, ex) < -m.L2 + 5 * k && Math.abs(ez) < 7 * k) continue; keep = Math.pow(keep, tune.ke); opts.push({ u: keep * (g * 1.0 + (g - v0) * 0.35) - (1 - keep) * lost(b.x, b.z) + n() - turn * 0.0022 - (p.gk ? 0.05 : 0) - Math.max(0, p.hold - 3.5) * 0.004 - (m.L2 - m.adv(t, ex) < 6 * k ? 0.05 : 0), mv: { x: ex + dx * 6, z: ez + dz * 6, v: gap > 7 ? 1 : gap > 3.5 ? 0.82 : 0.62, sprint: gap > 8 } });
    }
  }
  // clear the danger
  if (near > 78 * k && (p.press < 2.2 || first) && !held) opts.push({ u: -0.006 + (p.press < 1.2 ? 0.012 : 0) + n(), spec: spec('clear', b.x + m.dir[t] * 42 * k, clamp(b.z * 1.6 + m.rng.gauss() * 8, -m.W2 + 3, m.W2 - 3), { first }) });
  let best: Opt = { u: -9 }; for (const o of opts) if (o.u > best.u) best = o; return best;
}

/** who presses, who covers, who marks whom: refreshed ten times a second */
export function assign(m: Match, t: 0 | 1) {
  const foe = m.owner ?? m.held, target = foe && foe.team !== t ? foe : null, b = m.ball.p, gx = -m.dir[t] * m.L2; let px = b.x, pz = b.z; if (target) { px = target.x + target.vx * 0.35; pz = target.z + target.vz * 0.35; }
  const l = hyp(gx - px, -pz) || 1; px += ((gx - px) / l) * 0.9; pz += (-pz / l) * 0.9; let b1: P | null = null, e1 = 99; for (const p of m.teams[t]) { if (p.off || p.gk) continue; const behind = m.adv(t, p.x) > m.adv(t, b.x) + 1 ? 0.5 : 0, e = m.eta(p, px, pz) + behind - (m.presser[t] === p ? 0.35 : 0); if (e < e1) { e1 = e; b1 = p; } } m.presser[t] = b1;
  const foes = m.teams[1 - t].filter((o) => !o.off && !o.gk && o !== target).map((o) => ({ o, d: value(m, 1 - t, o.x, o.z) + (o.run ? 0.05 : 0) })).sort((a, c) => c.d - a.d); const free = new Set(m.teams[t].filter((p) => !p.off && !p.gk && p !== b1)), old = m.teams[t].map((p) => p.mark); for (const p of m.teams[t]) p.mark = null;
  for (const { o, d } of foes) { if (d < 0.03) break; let bp: P | null = null, bd = 17; for (const p of free) { const q = dist2(p.x, p.z, o.x, o.z) + (m.adv(t, p.x) > m.adv(t, o.x) + 1 ? 4 : 0) - (old[m.teams[t].indexOf(p)] === o ? 2.5 : 0) /* nobody swaps his man for a step */; if (q < bd) { bd = q; bp = p; } } if (bp) { bp.mark = o; free.delete(bp); } }
}
/** the last steps to a rolling ball: get into its path instead of running along beside it */
export function meet(m: Match, p: P): [number, number] {
  const b = m.ball.p, v = m.ball.v, D = dist2(b.x, b.z, p.x, p.z); if (D > 3.2 || b.y > 0.9 || D < 0.05) return [p.ix, p.iz]; const w = Math.min(p.vmax, Math.max(p.speed, 2.5) + 1.2); let x = b.x, z = b.z; for (let T = 0; T <= 0.72; T += 0.06) { const k = T * (1 - 0.06 * T); x = b.x + v.x * k; z = b.z + v.z * k; if (dist2(x, z, p.x, p.z) <= 0.22 + w * T) break; }
  const l = dist2(x, z, p.x, p.z) || 1, e = l > 0.25 ? 0.55 : 0; return [x + ((x - p.x) / l) * e, z + ((z - p.z) / l) * e];
}
const go = (p: P, x: number, z: number, v: number, face: number | null = null) => { p.tx = x; p.tz = z; p.tv = v; p.face = face; p.sprint = v > 0.93; };
const faceTo = (p: P, x: number, z: number) => Math.atan2(x - p.x, z - p.z);

/** nobody plays the ball behind his own back: whoever has a moment turns with it first */
function turnFirst(m: Match, p: P, s: KickSpec) { const b = m.ball.p, a = Math.atan2(s.x - b.x, s.z - b.z), d = Math.abs(angDiff(p.speed > 1 ? Math.atan2(p.vx, p.vz) : p.h, a)); if (d < 1.8 || p.press < 3.2 || p.hold > 5) return false; go(p, b.x + Math.sin(a) * 6, b.z + Math.cos(a) * 6, 0.5); return true; }

export function think(m: Match, p: P) {
  const b = m.ball.p, t = p.team, k = scale(m); p.manual = false; if (p.gk && m.phase === 'play') return;
  if (m.phase === 'goal' || m.phase === 'break') { const s = m.scorer; if (m.phase === 'goal' && s && s.team === t && !p.gk && s !== p) { const d = dist2(p.x, p.z, s.x, s.z); go(p, s.x + Math.sin(p.i * 2.1) * 1.3, s.z + Math.cos(p.i * 2.1) * 1.3, d > 3 ? 0.72 : 0.3, faceTo(p, s.x, s.z)); if (d < 3.2 && !p.act) p.act = m.mk(p, 'celebrate', 9, 2.4, 0, 0, { clip: 'armsup' }); return; } if (s && s.team !== t && p.i % 3 === 0 && !p.act && m.celebT < 0.4) { p.act = m.mk(p, 'despair', 9, 2.1, 0, 0); return; } const [x, z] = m.anchor(p, false, true); go(p, x, z, 0.24); return; }
  if (m.phase === 'dead') { if (m.booked === p) { go(p, p.x, p.z, 0.1, REFSIDE); return; } const pd = m.pending as any; if (pd?.type === 'throw' && pd.taker === p) { go(p, pd.x, pd.z, 0.85); return; } const [x, z] = m.anchor(p, pd?.team === t); go(p, x, z, 0.42, faceTo(p, b.x, b.z)); return; }
  if (m.phase === 'restart' || m.phase === 'shootout') { const r = m.restart; if (!r) { go(p, p.x, p.z, 0.2, faceTo(p, b.x, b.z)); return; } if (r.taker === p) { if (r.t > r.wait) take(m, p); else go(p, p.x, p.z, 0.2, r.aim); return; } if (r.type === 'throw' || (r.type === 'freekick' && !r.direct) || r.type === 'goalkick') { if (r.team === t) support(m, p); else { assignIfStale(m); defend(m, p); } p.tv = Math.min(p.tv, 0.62); } else if (r.type === 'corner' && r.t > r.wait * 0.6) { go(p, p.tx + m.rng.gauss() * 0.6, p.tz + m.rng.gauss() * 0.6, 0.4, faceTo(p, b.x, b.z)); } else go(p, p.x, p.z, 0.2, faceTo(p, b.x, b.z)); return; }
  if (m.phase === 'full') { go(p, p.x, p.z, 0.2); return; }
  if (m.owner === p) { if (p.act) return; const bd = dist2(p.x, p.z, b.x, b.z), bv = m.ball.v; if (bd > 1.02 || (bd > 0.62 && (b.x - p.x) * (bv.x - p.vx) + (b.z - p.z) * (bv.z - p.vz) > 0.35 * bd)) { /* run onto the ball, not up to it */ const l = hyp(bv.x, bv.z) || 1, T = bd * 0.22; go(p, b.x + bv.x * T + (bv.x / l) * 1.6, b.z + bv.z * T + (bv.z / l) * 1.6, 1); return; } if (p.hold < 0.1 + 0.16 * (1 - p.a('pos')) && p.press > 1.1) { const o = m.want(p); if (hyp(o[0], o[1]) < 0.4) go(p, p.x + m.dir[t] * 6, p.z, 0.6); return; } const o = options(m, p); if (o.spec) { if (!turnFirst(m, p, o.spec)) m.kick(p, o.spec); } else if (o.mv) go(p, o.mv.x, o.mv.z, o.mv.v), (p.sprint = o.mv.sprint); return; }
  if (m.held === p) return; const mine = m.owner?.team === t || m.held?.team === t, loose = !m.owner && !m.held;
  if (loose) {
    const me = m.best[t] === p || m.recv === p, foe = m.best[1 - t]; if (m.last?.off.has(p) && m.last.team === t) { go(p, p.x, p.z, 0.3); return; }
    if (me || (m.second[t] === p && m.last?.team !== t && p.it < 1.6)) {
      if (p.it < 0.62 && !p.act && me) firstTime(m, p, foe); if (p.act?.spec) return; const late = foe ? foe.it - p.it : 1; const tight = late < 0.8 || Math.abs(m.ball.v.x) + Math.abs(m.ball.v.z) > 3; const [qx, qz] = meet(m, p); go(p, qx, qz, tight ? 1 : 0.8, faceTo(p, b.x, b.z)); if (dist2(p.x, p.z, p.ix, p.iz) < 0.5) p.face = faceTo(p, b.x, b.z); return;
    }
    if (m.last && m.last.team === t) support(m, p); else defend(m, p); return;
  }
  if (mine) support(m, p); else defend(m, p); void k;
}
function assignIfStale(m: Match) { if (m.tick % 12 === 0) { assign(m, 0); assign(m, 1); } }
/** meet the ball first time: header, volley, one-touch pass or clearance */
function firstTime(m: Match, p: P, foe: P | null) {
  const t = p.team, k = scale(m), rush = p.press < 2.6 || (foe ? foe.it < p.it + 0.5 : false), air = p.iy > 1.2 || m.ball.p.y > 1.45 ? m.meetAir(p, rush) : null, high = !!air; if (air ? air.t > (air.lift ? 0.5 : 0.37) : p.iy > 1.45 || p.it > 0.2) return; const lastKind = m.last?.kind; if (!high && lastKind === 'touch') return; if (high && m.last && m.time - m.last.t < 0.2) return; /* nobody reacts faster than that */
  const x = air ? air.x : p.ix, z = air ? air.z : p.iz, near = m.L2 - m.adv(t, x), own = -m.adv(t, x) > m.L2 - 26 * k; if (near < 17 * k && Math.abs(z) < 13 * k) { const g = xgAt(m, t, x, z, p) * (high ? 0.62 : 0.9); if (g > (rush ? 0.045 : 0.09) || (high && near < 13 * k)) { m.kick(p, shotSpec(m, p, true)); return; } }
  if (high) { if (p.press > tune.duel && !(foe && foe.it < air!.t + tune.duelT)) return; /* nobody near: he takes it down */ const o = options(m, p, true); if (own) m.kick(p, { kind: 'clear', x: x + m.dir[t] * 24, z: z * 1.5 + m.rng.gauss() * 6, y: 1, power: 0.7, side: 0, first: true }); else if (o.spec && o.spec.kind !== 'shot' && dist2(o.spec.x, o.spec.z, p.x, p.z) < tune.nod) m.kick(p, o.spec.kind === 'lob' ? { ...o.spec, kind: 'pass' } : o.spec); else if (p.press < 0.7 && rush) m.kick(p, { kind: 'pass', x: x + m.dir[t] * 9, z: z + m.rng.gauss() * 6, y: 0.3, power: 0.4, side: 0, first: true }); return; }
  if (p.press < 2 && m.rng.chance(0.08 + 0.3 * p.a('pas'))) { const o = options(m, p, true); if (o.spec && o.u > value(m, t, p.x, p.z) * 0.7) m.kick(p, o.spec); }
}
/** movement of team-mates when we have the ball */
function support(m: Match, p: P) {
  const t = p.team, d = m.dir[t], k = scale(m), o = m.owner ?? m.held ?? m.recv ?? m.last?.p, slot = m.slots[t][p.slot]; let [x, z] = m.anchor(p, true); const line = Math.max(m.offLine[1 - t], m.adv(t, m.ball.p.x)); if (!o || !slot) { go(p, x, z, 0.6); return; }
  if (p.run) { const cap = m.cfg.offside ? line - (t === m.cfg.human ? 0.7 : 0.35) + 0.7 * Math.sin(p.i * 5 + m.time * 1.3) * (1.15 - p.a('pos')) : 99, ax = m.adv(t, p.x), wantX = m.adv(t, p.run.x); if (m.recv !== p && ax > cap - 3.5) { /* at the shoulder of the last defender he bends his run along the line until the ball is played */ const f = clamp((cap - 0.45 - ax) * 1.9, -3, 8), s = clamp((p.run.z - p.z) * 0.9, -4.8, 4.8); go(p, p.x + d * f, p.z + s, Math.min(1, hyp(f, s) / p.vmax)); } else go(p, d * wantX, p.run.z, 1); return; }
  const D = dist2(p.x, p.z, o.x, o.z), tac = m.cfg.teams[t].tac;
  // start a run behind the defence
  if (m.owner && m.owner.team === t && m.owner.hold > 0.25 && slot.d > 0.38 && D < 42 * k && m.adv(t, m.ball.p.x) > -22 * k) { const runs = m.teams[t].filter((q) => q.run).length, rate = tune.runs * (slot.d > 0.65 ? 0.11 : 0.035) * (0.5 + p.a('pos')) * (0.8 + 0.25 * tac.mentality + 0.3 * tac.tempo); if (runs < 3 && p.st > 0.2 && m.adv(t, p.x) > line - 14 * k && m.rng.chance(rate)) { const side = Math.sign(p.z || m.rng.next() - 0.5); p.run = { t: 1.7 + m.rng.next() * 1.2, x: d * Math.min(m.L2 - 4, line + 13 * k), z: clamp(p.z * 0.55 + side * (m.rng.next() - 0.45) * 9 * k, -m.W2 + 3, m.W2 - 3) }; return; } }
  if (slot.d > 0.65 && Math.sin(m.time * 0.45 + p.i * 2.4) > 0.25) x -= d * 7 * k;
  // short option for a team-mate under pressure
  if (D < 24 * k && !p.gk && slot.d > -0.1) { const closer = m.teams[t].filter((q) => q !== o && q !== p && !q.off && !q.gk && dist2(q.x, q.z, o.x, o.z) < D).length; if (closer < 2) { let bu = -9, bx = x, bz = z, bi = -1; for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.283 + p.i, r = (tune.sr + (i % 2) * 4) * k, cx = o.x + Math.sin(a) * r, cz = o.z + Math.cos(a) * r; if (Math.abs(cx) > m.L2 - 2 || Math.abs(cz) > m.W2 - 1.5) continue; let mn = 9; for (const q of m.teams[1 - t]) { if (q.off) continue; mn = Math.min(mn, dist2(q.x, q.z, cx, cz), dist2(q.x, q.z, (cx + o.x) / 2, (cz + o.z) / 2) * 1.6); } const u = Math.min(mn, 6) * 0.5 - dist2(cx, cz, x, z) * 0.16 - dist2(cx, cz, p.x, p.z) * 0.1 + d * (cx - o.x) * 0.05 + (i === p.opt ? 0.5 : 0); if (u > bu) { bu = u; bx = cx; bz = cz; bi = i; } } p.opt = bi; const w = closer ? tune.s2 : tune.so; x = lerp(x, bx, w); z = lerp(z, bz, w); } }
  let rx = 0, rz = 0; for (const q of m.teams[1 - t]) { const dx = p.x - q.x, dz = p.z - q.z, e = hyp(dx, dz); if (e < 6 && e > 0.01) { rx += (dx / e) * (6 - e) * 0.42; rz += (dz / e) * (6 - e) * 0.42; } } for (const q of m.teams[t]) { if (q === p) continue; const dx = p.x - q.x, dz = p.z - q.z, e = hyp(dx, dz); if (e < 8 * k && e > 0.01) { rx += (dx / e) * (8 * k - e) * 0.35; rz += (dz / e) * (8 * k - e) * 0.35; } } x += clamp(rx, -4, 4); z += clamp(rz, -4, 4);
  // arrive in the box for a cross
  const wide = Math.abs(m.ball.p.z) > 14 * k && m.adv(t, m.ball.p.x) > m.L2 - 26 * k; if (wide && slot.d > 0.45 && Math.abs(m.ball.p.z - p.z) > 9 * k) { const n = p.i % 3; x = d * (m.L2 - [6.5, 10, 13.5][n] * k); z = -Math.sign(m.ball.p.z) * [1.5, 4.5, -2][n] * k + Math.sin(m.time * 0.9 + p.i) * 1.5; }
  if (m.cfg.offside && m.adv(t, x) > line - 0.5) x = d * (line - 0.5); const far = dist2(p.x, p.z, x, z); go(p, clamp(x, -m.L2 + 1, m.L2 - 1), clamp(z, -m.W2 + 0.8, m.W2 - 0.8), Math.min(1, (far > 16 ? 0.9 : far > 6 ? 0.68 : 0.42) + tune.sv), faceTo(p, m.ball.p.x, m.ball.p.z));
}
/** movement without the ball */
function defend(m: Match, p: P) {
  const t = p.team, d = m.dir[t], k = scale(m), foe = m.owner && m.owner.team !== t ? m.owner : m.held && m.held.team !== t ? m.held : null, b = m.ball.p, tac = m.cfg.teams[t].tac, slot = m.slots[t][p.slot], gx = -d * m.L2; const [ax, az] = m.anchor(p, false); const fb = faceTo(p, b.x, b.z), deep = -m.adv(t, b.x);
  if (p === m.presser[t] && (m.phase === 'play')) {
    if (m.held && m.held.team !== t) { go(p, ax, az, 0.5, fb); return; } const tgt = foe, px = tgt ? tgt.x + tgt.vx * 0.4 : p.ix, pz = tgt ? tgt.z + tgt.vz * 0.4 : p.iz, l = hyp(gx - px, -pz) || 1, D = dist2(p.x, p.z, b.x, b.z); const danger0 = clamp((deep + 4) / (30 * k), 0, 1); const zone = clamp((deep + (14 + tune.zone) * k + tac.press * 44) / (24 * k), 0.12, 1); // how far up the pitch the press starts
    if (zone < 0.5 && D > 5) { go(p, lerp(ax, px, zone), lerp(az, pz, zone), 0.55, fb); return; }
    const gap = tgt ? (tgt.hold > 2.4 + 1.8 * (1 - tac.press) || danger0 > 0.75 ? 1.15 - tune.hu * 0.35 : lerp(2.7, 1.7, tac.press) + tune.gap - tune.hu * Math.min(0.8, tgt.hold * 0.3)) : 0; const own = m.ctrl; /* the person is on the ball already: cover behind, step in only when called with the press button or right in front of goal */ if (tgt && t === m.cfg.human && m.cfg.lockId === undefined && own && own !== p && !own.gk && !m.input.pass && !m.input.press && danger0 < 0.9 && dist2(own.x, own.z, b.x, b.z) < 7) { const cx = px + ((gx - px) / l) * 5.5, cz = pz + (-pz / l) * 5.5; go(p, cx, cz, dist2(p.x, p.z, cx, cz) > 4 ? 0.9 : 0.6, fb); return; } go(p, px + ((gx - px) / l) * gap, pz + (-pz / l) * gap, D > 3.2 || (tgt && tgt.speed > 5) ? 1 : 0.72, fb);
    if (tgt && !p.act && p.stun <= 0 && b.y < 0.6) {
      const reach = dist2(p.x + Math.sin(p.h) * 0.3, p.z + Math.cos(p.h) * 0.3, b.x, b.z), exposed = dist2(tgt.x, tgt.z, b.x, b.z), behind = Math.cos(angDiff(tgt.h, Math.atan2(tgt.x - p.x, tgt.z - p.z))) > 0.6, box = m.inBox(b.x, b.z, t), vsH = t !== m.cfg.human && m.cfg.human >= 0 ? [0.35, 0.5, 0.65, 0.8][m.cfg.difficulty] : 1; const ang = Math.atan2(b.x - p.x, b.z - p.z);
      if (reach < 1.15 + tune.rc) { const c = (0.02 + 0.05 * p.a('agg') + (exposed > tune.open ? 0.2 : 0) + 0.04 * p.a('tac') + Math.min(0.12, tgt.hold * 0.03)) * (behind ? (box ? 0.08 : 0.3) : 1) * (box ? 0.45 : 1) * (p.yellow ? 0.55 : 1) * vsH * tune.tack; if (m.rng.chance(c)) p.act = m.mk(p, 'poke', 0.14, 0.42, Math.sin(ang), Math.cos(ang)); }
      else if (reach < 2.6 && reach > 1.4 && tgt.speed > 5 && !box && !p.yellow && m.rng.chance(0.007 * tune.slide * (0.4 + p.a('agg')) * vsH)) { const la = Math.atan2(b.x + m.ball.v.x * 0.25 - p.x, b.z + m.ball.v.z * 0.25 - p.z); p.act = m.mk(p, 'slide', 0.3, 1.35, Math.sin(la), Math.cos(la), { v: Math.max(5.5, p.speed) }); }
    } return;
  }
  let x = ax, z = az, v = 0.6; const danger = clamp((deep - 6 * k) / (34 * k), 0, 1); if (p.mark) { const o = p.mark, l = hyp(gx - o.x, -o.z) || 1, bd = dist2(o.x, o.z, b.x, b.z), gap = lerp(3.6, 1.0, danger), pull = clamp((bd - 8) * 0.011, 0, 0.3) * (m.inBox(o.x, o.z, t) ? 0.3 : 1), mx = lerp(o.x + ((gx - o.x) / l) * gap, ax, pull), mz = lerp(o.z + (-o.z / l) * gap, b.z, pull); let w = lerp(0.2, 0.85, danger) * tune.mark; if (o.run && dist2(o.x, o.z, p.x, p.z) < 9) w = Math.max(w, 0.8); x = lerp(ax, mx, w); z = lerp(az, mz, w); }
  // cover behind the press
  if (foe && slot && p === m.second[t] && danger > 0.2) { const l = hyp(gx - foe.x, -foe.z) || 1; x = lerp(x, foe.x + ((gx - foe.x) / l) * 5, 0.5); z = lerp(z, foe.z + (-foe.z / l) * 5, 0.5); }
  // the back line stays level and holds the offside trap until the ball is close
  if (slot && slot.d < 0.12 && m.cfg.offside && m.adv(t, b.x) > -m.L2 + 22) { const lx = m.adv(t, ax); if (!(p.mark && p.mark.run)) x = d * lerp(m.adv(t, x), lx, 0.7); }
  const far = dist2(p.x, p.z, x, z), urgent = m.adv(t, p.x) > m.adv(t, b.x) + 2; v = (far > 12 || (urgent && far > 4) ? 1 : far > 5 ? 0.8 : far > 2 ? 0.55 : 0.4) * tune.def; go(p, clamp(x, -m.L2 + 0.3, m.L2 - 0.3), clamp(z, -m.W2 + 0.5, m.W2 - 0.5), v, fb); void smooth;
}
/** AI takes a dead ball */
export function take(m: Match, p: P) {
  if (p.pend) { approach(m, p, p.pend); return; } /* he has made up his mind and is on his way */ const r = m.restart!, t = p.team, d = m.dir[t], b = m.ball.p, k = scale(m); if (r.type === 'throw') { let bu = -9, to: P | null = null; for (const q of m.teams[t]) { if (q === p || q.off || q.gk) continue; const D = dist2(q.x, q.z, b.x, b.z); if (D > 24 || D < 2.5) continue; const u = Math.min(q.press, 5) * 0.5 - D * 0.05 + d * (q.x - b.x) * 0.03 + m.rng.next(); if (u > bu) { bu = u; to = q; } } const q = to ?? m.teams[t].filter((q) => q !== p && !q.off)[0]; m.kick(p, spec('throw', q.x, q.z, { to: q })); return; }
  if (r.type === 'penalty') { const s = m.rng.chance(0.5) ? 1 : -1, z = m.rng.chance(0.12) ? 0 : s * (m.cfg.pitch.goalHalfW - 0.62); approach(m, p, spec('shot', d * m.L2, z, { y: m.rng.chance(0.65) ? 0.35 : 1.5, power: 0.62 + m.rng.next() * 0.2 })); return; }
  if (r.type === 'corner') { const box = m.teams[t].filter((q) => !q.off && q !== p && m.inBox(q.x, q.z, 1 - t)).map((q) => ({ q, w: q.def.a.hea + m.rng.next() * 40 })).sort((a, c) => c.w - a.w), q = box[0]?.q; if (!q || m.rng.chance(0.1)) { const o = options(m, p); if (o.spec) { approach(m, p, o.spec); return; } } approach(m, p, spec('cross', d * (m.L2 - (5.5 + m.rng.next() * 5) * k), Math.sign(b.z) * (m.rng.next() * 7 - 4) * k, { to: q, y: 1.9, side: (m.rng.chance(0.5) ? 1 : -1) * 0.8 })); return; }
  if (r.type === 'freekick' && r.direct) { const D = hyp(m.L2 - m.adv(t, b.x), b.z); if (D < 29 && m.rng.chance(0.75)) { const s = m.rng.chance(0.65) ? Math.sign(b.z || 1) : -Math.sign(b.z || 1); approach(m, p, spec('shot', d * m.L2, s * (m.cfg.pitch.goalHalfW - 0.55), { y: 1.95, power: 0.6 + D * 0.006, side: Math.sign(s) * d * 0.9 })); } else approach(m, p, spec('cross', d * (m.L2 - 8), -Math.sign(b.z) * 2, { to: m.teams[t].filter((q) => !q.off && q !== p && !q.gk).sort((a, c) => c.def.a.hea - a.def.a.hea)[0], y: 1.9, side: 0.6 })); return; }
  if (r.type === 'kickoff') { const q = m.teams[t].filter((q) => q !== p && !q.off && !q.gk).sort((a, c) => dist2(a.x, a.z, 0, 0) - dist2(c.x, c.z, 0, 0))[m.rng.int(2)] ?? m.teams[t].find((q) => q !== p); if (q) approach(m, p, spec('pass', q.x, q.z, { to: q })); else m.soloStart(p); return; }
  const o = options(m, p); if (o.spec && o.spec.kind !== 'shot' && (r.type !== 'goalkick' || m.rng.chance(0.65))) approach(m, p, o.spec); else { const f = m.teams[t].filter((q) => !q.off && !q.gk && q !== p).sort((a, c) => m.adv(t, c.x) - m.adv(t, a.x))[m.rng.int(3)]; if (f) approach(m, p, spec('lob', f.x, f.z, { to: f, y: 1.6 })); }
}
/** short run-up, then strike */
export function approach(m: Match, p: P, s: KickSpec) {
  const b = m.ball.p, l = dist2(s.x, s.z, b.x, b.z) || 1, soft = s.kind === 'pass' || s.kind === 'through', [ox, oz] = spot(soft ? 'pass' : 'shot', p.def.foot === 'L' ? 'L' : 'R', (s.x - b.x) / l, (s.z - b.z) / l), dx = b.x - ox - p.x, dz = b.z - oz - p.z, D = hyp(dx, dz), r = m.restart!; r.wait = Math.min(r.wait, r.t);
  if (D > p.speed * (soft ? 0.2 : 0.26) + 0.06) { const k = 1 + 1.5 / D; go(p, p.x + dx * k, p.z + dz * k, D < 0.5 ? 0.3 : soft ? 0.36 : 0.5); p.pend = s; } else { p.pend = null; m.kick(p, s); }
}
