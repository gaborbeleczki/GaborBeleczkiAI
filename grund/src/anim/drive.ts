import { angDiff, clamp, dist2, hyp, lerp, smooth } from '../core/math.ts';
import type { Match } from '../sim/match.ts';
import { DROP, GIVE, OVER, spot, type P } from '../sim/types.ts';
import type { ActionState, Animator, MoveState } from './animator.ts';
import type { ClipSet } from './clips.ts'; import { STANCES, type Stance } from './moves.ts';

/** What the renderer needs to know about one person per simulation step, and how that becomes a pose.
 *  Free of three.js so that tests can animate whole matches without a screen. */
export const F = 29, HEAD = 10; // floats per person, ball header
export const CLIPS = ['', 'pass', 'pass2', 'shot', 'shot2', 'shot3', 'drive', 'cross', 'chip', 'header', 'leap', 'poke', 'slide', 'throwin', 'divehigh', 'divelow', 'gkcatch', 'gkhold', 'gkthrow', 'tumble', 'fallback', 'skill', 'chest', 'thighup', 'plane', 'kneeslide', 'armsup', 'despair', 'card', 'clap', 'wave', 'point', 'jump', 'juggle', 'dance', 'dance2', 'talk', 'leap2', 'trap', 'block', 'throwhold', 'gkscoop', 'gkhigh', 'divemid', 'gkroll', 'punt', 'flick', 'leapflick', 'flagup'];
export const CI = Object.fromEntries(CLIPS.map((c, i) => [c, i])); export const MIR = 1, UPPER = 2, HIDE = 4, HANDBALL = 8, FL = 16, FR = 32, HANDS = 64, /** ball in one hand: the left one in a mirrored clip */ ONE = 128, RED = 256, /** the foot has to hurry to the ball */ RUSH = 512, /** left or right sole rests on the ball */ SL = 1024, SR = 2048;

/** maps a simulation action to a motion clip */
export function actClip(p: P, m: Match, C: ClipSet, sideOf: Record<string, number>): [number, number, number] {
  const a = p.act; if (!a) { if (m.held === p) return [CI.gkhold, m.time, UPPER]; return [0, 0, 0]; } const L = a.foot === 'L' ? MIR : 0, at = (c: string, k = 1) => (C[c].key || 0) + (a.t - a.hit) * k;
  switch (a.k) {
    case 'pass': case 'cross': case 'drive': case 'volley': case 'shot': { const s = a.spec, far = s ? dist2(p.x, p.z, s.x, s.z) : 0, c = a.k === 'pass' ? (far > 21 || s?.kind === 'through' ? 'pass2' : 'pass') : a.k === 'shot' ? ['shot', 'shot2', 'shot3'][p.i % 3] : a.k === 'cross' ? (s?.kind === 'lob' && far < 26 ? 'chip' : 'cross') : 'drive', t = a.t - a.hit; return [CI[c], C[c].key + (t < 0 ? t * Math.max(1, 0.2 / a.hit) : t) /* a short swing is a quick one */, L]; }
    case 'header': { const on = a.ahead === OVER; if (a.y <= 0) return on ? [CI.flick, at('flick'), 0] : [CI.header, at('header'), 0]; const c = on ? 'leapflick' : a.run ? 'leap2' : 'leap'; return [CI[c], at(c, clamp(Math.sqrt(0.43 / a.y), 0.8, 1.45)) /* a small jump is over sooner */, L]; }
    case 'poke': return a.v > 0 ? [CI.block, at('block'), a.foot === 'L' ? 0 : MIR] : [CI.poke, at('poke'), L]; case 'slide': return [CI.slide, a.t, L]; case 'throwin': return [CI.throwin, at('throwin'), 0];
    case 'dive': case 'gkup': { const up = a.k === 'gkup', lat = up ? a.v : a.dx * Math.cos(p.h) - a.dz * Math.sin(p.h), c = a.y > 1.6 ? 'divehigh' : a.y > 0.9 ? 'divemid' : 'divelow', t = up ? (a.y > 0.9 ? 1.25 : 1.1) + a.t : a.t; return [CI[c], t, (lat > 0) === (sideOf[c] > 0) ? 0 : MIR]; }
    case 'gkcatch': { const c = a.y > 1.75 ? 'gkhigh' : a.y < 0.5 ? 'gkscoop' : 'gkcatch'; return [CI[c], at(c), 0]; } case 'gkhold': return [CI.gkhold, a.t, UPPER]; case 'gkthrow': case 'gkroll': case 'punt': return [CI[a.k], at(a.k), L];
    case 'fall': case 'getup': { const c = a.clip === 'tumble' ? 'tumble' : 'fallback'; return [CI[c], (a.t + (a.k === 'getup' ? 1.25 : 0)) * (C[c].dur / 2.15), p.i % 2]; }
    case 'chest': return [CI.chest, at('chest'), 0]; case 'thigh': return [CI.thighup, at('thighup'), L]; case 'despair': return [CI.despair, Math.min(a.t, C.despair.dur - 0.01), 0];
    case 'celebrate': { const c = a.clip ?? 'armsup'; if (c === 'kneeslide') return a.t < 1.35 ? [CI.armsup, a.t, UPPER] : [CI.kneeslide, a.t - 1.35, 0]; if (c === 'plane') return [CI.plane, a.t % 4.4, UPPER]; if (CI[c] !== undefined) return [CI[c], a.t, c === 'armsup' ? UPPER : c === 'juggle' && a.foot === 'R' ? MIR : 0]; return [CI.armsup, a.t, UPPER]; }
    case 'skill': return [CI.skill, a.t * 1.15, L];
  } return [0, 0, 0];
}
/** which way the dives of the library go: on which side the hands meet the ball */
export function diveSides(C: ClipSet) { const side: Record<string, number> = {}; for (const c of ['divehigh', 'divemid', 'divelow']) side[c] = Math.sign(C[c].at?.[0] ?? 1) || 1; return side; }

/** the ball for everyone, written once per step */
export function captureBall(m: Match, cur: Float32Array) { const b = m.ball; cur[0] = b.p.x; cur[1] = b.p.y; cur[2] = b.p.z; cur[3] = b.w.x; cur[4] = b.w.y; cur[5] = b.w.z; cur[6] = b.v.x; cur[7] = b.v.y; cur[8] = b.v.z; cur[9] = m.phase === 'play' ? 1 : 0; }
export const thrower = (m: Match) => (m.phase === 'restart' && m.restart!.type === 'throw' && !m.restart!.kicked ? m.restart!.taker : null);
const st = (s: Stance) => STANCES.indexOf(s), IDLE = st('idle'), HIPS = st('hips'), KNEES = st('knees'), ALERT = st('alert'), READY = st('ready'), GKREADY = st('gkready'), GKALERT = st('gkalert'); export const FOLDED = st('folded'), rush = [0, 0, 0, 2, 3, 3, 1, 0];
/** how a player feels: decides the way he stands, how he breathes and when he looks over his shoulder. Nothing here touches the match itself */
class Mood { stance = IDLE; t = 0; puff = 0; r = Math.random(); hold = 5 + Math.random() * 20; scan = 0; next = Math.random() * 4; /** he has the ball; it lies still at his feet since so many seconds; sole on it (0 none, SL, SR) and seconds until he changes that */ had = false; lie = 0; top = 0; swap = 1; }
const moods = new WeakMap<P, Mood>();
function mood(p: P, m: Match, bd: number, low: boolean): Mood {
  let q = moods.get(p); if (!q) moods.set(p, (q = new Mood())); const dt = 1 / 60, play = m.phase === 'play', free = !!m.cfg.free; q.puff = clamp(q.puff + (p.speed > 4.6 ? (p.speed - 4.6) * 0.034 : -0.035) * dt, 0, 1); if ((q.hold -= dt) < 0) { q.r = Math.random(); q.hold = 12 + Math.random() * 20; }
  const puff = q.puff + 0.5 * (1 - p.st), r = m.restart, lost = m.phase === 'goal' && m.scorers.length > 0 && m.scorers[m.scorers.length - 1].team !== p.team;
  // hands go to the hips when play has stopped or is far away, to the knees after one sprint too many; near the ball everybody is on his toes
  const calm = puff > 0.62 && q.r < 0.55 ? KNEES : q.r < 0.2 + puff * 0.75 + (lost ? 0.4 : 0) ? HIPS : IDLE;
  const w = p.gk ? (play && m.held !== p ? (bd < 36 ? GKREADY : bd < 55 ? GKALERT : q.r < 0.35 ? HIPS : IDLE) : m.phase === 'shootout' || (r?.type === 'penalty' && !r.kicked) ? GKREADY : calm === KNEES ? HIPS : calm) : free || q.top ? (puff > 0.5 && !q.top ? calm : q.r < (q.top ? 0.5 : 0.16) ? HIPS : IDLE) : play ? (low ? READY : bd < 20 || m.recv === p ? ALERT : puff > 0.45 ? calm : IDLE) : r && !r.kicked && r.taker !== p && r.type !== 'kickoff' && bd < 24 && q.r > 0.3 ? ALERT : calm;
  if (w === q.stance) q.t = 0; else if ((q.t += dt) > (rush[w] > rush[q.stance] ? 0.1 : 0.8 + 2.2 * q.r)) { q.stance = w; q.t = 0; }
  q.next -= dt; const b = m.ball, mine = m.owner === p && !p.act && bd < 1.7 && b.p.y < 0.45; if (!mine) { q.had = false; q.lie = q.top = 0; }
  else { // whoever has the ball looks down when he plays it and up at the game in between: long looks while he stands, from touch to touch while he runs
    const rest = p.speed < 0.6; if (!q.had) { q.had = true; q.scan = 0; q.next = 0.4; } const s = Math.random() < 0.5 ? -1 : 1;
    if (q.scan) { if (q.next < 0 && (rest || p.due < 0.28)) { q.scan = 0; q.next = (rest ? 0.4 : 0.3) + 0.5 * Math.random(); } } else if (q.next < 0 && !p.rush && (rest || (p.since > 0.05 && p.since < 0.25))) { q.scan = s * (0.03 + (rest ? 0.95 : 0.4) * Math.random()); q.next = rest ? 1.5 + 3.5 * Math.random() : 0.3 + 0.8 * Math.random(); }
    // left alone with a resting ball he puts a sole on it after a moment, and takes it down again some time later
    const still = p.speed < 0.1 && p.nextTouch > 50 && hyp(b.v.x, b.v.z) < 0.05 && b.p.y < 0.2; q.lie = still ? q.lie + dt : 0; if (!still) { q.top = 0; q.swap = 0.9 + 1.6 * Math.random(); }
    else if ((q.swap -= dt) < 0) { q.swap = q.top ? 4 + 9 * Math.random() : 7 + 14 * Math.random(); q.top = q.top ? 0 : soleOn(p, m); }
    return q;
  }
  // a good player looks around before the ball comes: short glances, more often while it is in play
  if (q.next < 0) { if (q.scan) { q.scan = 0; q.next = (play ? 1.4 : 3) + Math.random() * (play ? 4 : 7); } else { q.scan = (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random() * 0.9); q.next = 0.35 + Math.random() * (play ? 0.35 : 1.3); } } if (m.recv === p || p.act || bd < 6 || (p.gk && bd < 32)) { q.scan = 0; q.next = Math.max(q.next, 0.5); }
  return q;
}
/** the foot that can rest on the ball without a step: it lies a short stride ahead of that hip, and nobody is close enough to take it away */
function soleOn(p: P, m: Match): number {
  for (const o of m.ps) if (o.team !== p.team && !o.off && dist2(o.x, o.z, p.x, p.z) < 6) return 0;
  const S = p.def.height / 1.82, x = (m.ball.p.x - p.x) / S, z = (m.ball.p.z - p.z) / S, c = Math.cos(p.h), s = Math.sin(p.h), lat = x * c - z * s, fwd = x * s + z * c; if (fwd < 0.2 || fwd > 0.6) return 0;
  const l = lat - 0.11, r = -lat - 0.11, k = Math.abs(l - 0.04) < Math.abs(r - 0.04) ? l : r; return k < -0.13 || k > 0.27 ? 0 : k === l ? SL : SR;
}
/** where the ball is met, seen from where he will be then; it stays there once it has been met */
const spots = new WeakMap<object, Float32Array>();
function spotOf(key: object, p: P, m: Match, T: number, live: boolean): Float32Array { let s = spots.get(key); if (!s) { s = new Float32Array(3); spots.set(key, s); live = true; } if (live) { const b = m.ball; s[0] = b.p.x + b.v.x * T - p.x - p.vx * T; s[1] = Math.max(0.11, b.p.y + b.v.y * T - (b.p.y > 0.2 ? 4.905 * T * T : 0)); s[2] = b.p.z + b.v.z * T - p.z - p.vz * T; } return s; }
/** a ball on its way to him: foot, thigh or chest go out to meet it before it is there. Looks only: the touch itself belongs to the match */
class Touch { on = false; c = 0; tau = 0; mir = false; run = false; done = false; }
const touches = new WeakMap<P, Touch>(), LEAD: Record<string, number> = { trap: 0.24, thighup: 0.24, chest: 0.28 }, v3 = { x: 0, y: 0, z: 0 };
function touch(p: P, m: Match): Touch | null {
  let q = touches.get(p); const mine = m.owner === p, a = p.act, b = m.ball;
  if (q?.on) {
    q.tau += 1 / 60; if (!q.done) { if (mine) { q.done = true; q.tau = Math.max(q.tau, 0); } else if (m.owner || m.held || q.tau > 0.07) q.on = false; } else if (q.tau > (q.c === CI.chest ? 0.5 : 0.3) || (!q.run && q.tau > 0.14 && p.speed > 1.4)) q.on = false;
    if (a && a.k !== 'chest' && a.k !== 'thigh') q.on = false; if (q.on) { spotOf(q, p, m, Math.max(0, -q.tau), !q.done); return q; }
  }
  if (a || mine || m.owner || m.held || m.phase !== 'play' || p.off || p.stun > 0 || p.cool > 0.2 || (p !== m.recv && p !== m.best[p.team]) || p.it > 0.6 || (p.gk && m.inBox(p.x, p.z, p.team)) || dist2(p.x, p.z, b.p.x, b.p.z) > 9) return null;
  const sx = Math.sin(p.h) * 0.22, sz = Math.cos(p.h) * 0.22; for (let T = 0.02; T < 0.29; T += 1 / 60) {
    if (!m.later(T + 1 / 60, v3)) return null; const x = p.x + p.vx * T, z = p.z + p.vz * T, y = v3.y, d = dist2(x + sx, z + sz, v3.x, v3.z); if (d > (y < 0.75 ? 0.6 : y < 1.5 ? 0.4 : 0)) continue;
    const c = y < 0.72 ? 'trap' : y < 1.02 ? 'thighup' : 'chest'; if (T > LEAD[c]) return null; if (T < 0.05) return null; if (!q) touches.set(p, (q = new Touch())); const ox = v3.x - x, oz = v3.z - z, lat = ox * Math.cos(p.h) - oz * Math.sin(p.h); q.on = true; q.done = false; q.c = CI[c]; q.tau = -T; q.run = p.speed > 1.5; q.mir = c === 'trap' ? (Math.abs(lat) > 0.07 ? lat > 0 : p.def.foot === 'L') : c === 'thighup' && p.def.foot === 'L'; spotOf(q, p, m, T, true); return q;
  } return null;
}
/** one player, written at offset o */
export function capturePlayer(p: P, m: Match, C: ClipSet, side: Record<string, number>, thr: P | null, cur: Float32Array, o: number) {
  const b = m.ball, sp = p.speed; cur[o] = p.x; cur[o + 1] = p.y; cur[o + 2] = p.z; cur[o + 3] = p.h; cur[o + 4] = sp; cur[o + 5] = sp > 0.08 ? angDiff(p.h, Math.atan2(p.vx, p.vz)) : 0; const fx = Math.sin(p.h), fz = Math.cos(p.h); cur[o + 6] = p.ax * fx + p.az * fz; cur[o + 7] = p.ax * fz - p.az * fx; let [c, t, fl] = actClip(p, m, C, side); let w = 0;
  if (thr === p && !p.act) { c = CI.throwhold; t = m.time; fl = 0; } if (p.off && !p.leave) fl |= HIDE; const a = p.act; if (thr === p || (m.held === p && !(a?.k === 'punt' && a.t > a.hit - DROP))) fl |= HANDBALL; if (a && (a.k === 'gkthrow' || a.k === 'gkroll') && a.t > 0.12) fl |= ONE;
  const kick = !!a && !!a.spec && a.k !== 'throwin' && a.k !== 'header' && !GIVE[a.k]; const q0 = touch(p, m); if (m.owner === p && !a && !q0 && b.p.y < 0.5) { const d = dist2(p.x, p.z, b.p.x, b.p.z); if (d < 1.3 && smooth(0.5, 1.3, Math.max(sp, hyp(b.v.x, b.v.z))) > 0.5) /* standing over a resting ball the foot stays down */ { const past = p.since < 0.12 && p.due > 0.1; w = past ? p.since + 1 / 60 : -Math.max(0.001, p.due); fl |= ((past ? p.lf : p.tf) ? FR : FL) | (!past && p.rush ? RUSH : 0); } }
  if (a && (a.k === 'gkcatch' || a.k === 'dive') && dist2(p.x, p.z, b.p.x, b.p.z) < 2.3) { fl |= HANDS; w = a.k === 'dive' ? smooth(0.1, 0.3, a.t) * smooth(0.75, 0.5, a.t) : 0.9 * smooth(0.5, 0.2, a.t); } cur[o + 8] = c; cur[o + 9] = Math.max(0, t); cur[o + 10] = fl; cur[o + 11] = w;
  const has = m.owner?.team ?? m.held?.team ?? -1, bd = dist2(p.x, p.z, b.p.x, b.p.z), low = m.phase === 'play' && (p.gk ? m.held !== p && bd < 38 : p.face !== null && has >= 0 && has !== p.team && bd < 8 && sp < 4.8), q = mood(p, m, bd, low); if (q.top && !a) cur[o + 10] = fl |= q.top; capturePlan(cur, o, p.vx, p.vz, p.ux, p.uz, p.rem, p.want, low, q.stance, clamp(q.puff + 0.35 * (1 - p.st), 0, 1), q.scan);
  const mode = (s: Float32Array | null, dir: number, run: boolean) => { if (s) { cur[o + 22] = s[0]; cur[o + 23] = s[1]; cur[o + 24] = s[2]; } cur[o + 25] = dir; cur[o + 26] = run ? 4 : 3; cur[o + 27] = s ? 1 : 0; };
  if (q0 && (!a || q0.c === c)) { cur[o + 8] = q0.c; cur[o + 9] = C[CLIPS[q0.c]].key + q0.tau; cur[o + 10] = fl | (q0.mir ? MIR : 0); mode(spots.get(q0)!, p.h, q0.run); }
  else if (a && (a.k === 'header' || a.k === 'chest' || a.k === 'thigh' || a.k === 'poke' || a.k === 'gkcatch')) mode(spotOf(a, p, m, Math.max(0, a.hit - a.t - 1 / 60), !a.done), a.dx || a.dz ? Math.atan2(a.dx, a.dz) : p.h, !!a.run && a.k !== 'gkcatch' && !(a.k === 'header' && a.y > 0) && !(a.k === 'poke' && a.v > 0));
  else if (a?.k === 'skill') mode(null, p.h, true);
  if (kick) { const [ox, oz] = spot(a.k, a.foot, a.dx, a.dz), T = Math.max(0, a.hit - a.t - 1 / 60), miss = a.done && a.px === undefined; cur[o + 22] = a.px ?? (miss ? p.x + ox : b.p.x + b.v.x * T); cur[o + 23] = a.py ?? Math.max(0.11, b.p.y + b.v.y * T - 4.9 * T * T * (b.p.y > 0.2 ? 1 : 0)); cur[o + 24] = a.pz ?? (miss ? p.z + oz : b.p.z + b.v.z * T); cur[o + 25] = Math.atan2(a.dx, a.dz); cur[o + 26] = a.run ? 2 : 1; cur[o + 27] = ox; cur[o + 28] = oz; }
}
/** what the legs are asked to do next */
export function capturePlan(cur: Float32Array, o: number, vx: number, vz: number, ux: number, uz: number, rem: number, want: number, low = false, stance = 0, effort = 0.1, scan = 0) { cur[o + 12] = vx; cur[o + 13] = vz; cur[o + 14] = ux; cur[o + 15] = uz; cur[o + 16] = rem; cur[o + 17] = want; cur[o + 18] = low ? 1 : 0; cur[o + 19] = stance; cur[o + 20] = effort; cur[o + 21] = scan; cur[o + 26] = 0; }

/** nobody runs fast with the hips square to the ball: they turn into the run, eyes and chest stay on the play */
const hips = (h: number, vx: number, vz: number, low: boolean) => { const d = angDiff(h, Math.atan2(vx, vz)); return d * 0.88 * smooth(low ? 2.2 : 1.2, low ? 3.8 : 2.6, hyp(vx, vz)) * smooth(3, 2.5, Math.abs(d)); };
export interface Placed { x: number; y: number; z: number; h: number; mv: MoveState; act: ActionState | null }
/** the match hears from the picture when his boots are where they can play the ball (`lag`: how far the picture is behind, seconds) */
export function tellFeet(p: P, an: Animator, lag = 0) { if (an.reach(p.step, lag)) p.seen = 0; }
/** pose input for one person between two captured steps; also aims eyes, striking foot and hands at the ball (bx, by, bz) */
export function readPerson(A: Float32Array, B: Float32Array, o: number, a: number, bx: number, by: number, bz: number, C: ClipSet, an: Animator, dt: number, out: Placed, eyes?: { x: number; y: number; z: number } | null): Placed {
  const fl = B[o + 10], far = Math.abs(A[o] - B[o]) + Math.abs(A[o + 2] - B[o + 2]) > 1.5, k = far ? 1 : a, S = an.scale; const x = (out.x = lerp(A[o], B[o], k)), z = (out.z = lerp(A[o + 2], B[o + 2], k)), h0 = A[o + 3] + angDiff(A[o + 3], B[o + 3]) * k, full = !!B[o + 8] && !(fl & UPPER) && B[o + 26] !== 2 && B[o + 26] !== 4, hip = full ? 0 : hips(h0, B[o + 12], B[o + 13], B[o + 18] > 0), hs = h0 + hip, hd = (out.h = far ? (an.reset(), an.turnTo(hs, dt, true)) : B[o + 26] === 1 ? an.turnTo(B[o + 25], dt, true, 0.115) : an.turnTo(hs, dt, full)); out.y = lerp(A[o + 1], B[o + 1], a); const cs = Math.cos(hd), sn = Math.sin(hd), lx = ((bx - x) * cs - (bz - z) * sn) / S, lz = ((bx - x) * sn + (bz - z) * cs) / S, ly = by / S, c = CLIPS[B[o + 8]];
  const vx = lerp(A[o + 12], B[o + 12], k), vz = lerp(A[o + 13], B[o + 13], k); out.mv = { speed: lerp(A[o + 4], B[o + 4], k), dir: B[o + 5], turn: 0, accF: B[o + 6], accS: B[o + 7], idle: STANCES[B[o + 19]], at: { x, z, h: hd }, plan: { vx, vz, ux: B[o + 14], uz: B[o + 15], rem: B[o + 16], want: B[o + 17] + (hip ? hips(B[o + 17], B[o + 14], B[o + 15], B[o + 18] > 0) : 0), low: B[o + 18] > 0 } };
  out.act = null; if (c) { const same = A[o + 8] === B[o + 8] && B[o + 9] >= A[o + 9]; const act: ActionState = (out.act = { clip: c, t: same ? lerp(A[o + 9], B[o + 9], k) : B[o + 9], mirror: !!(fl & MIR), upper: !!(fl & UPPER) }); if (!C[c].loop) act.t = Math.min(act.t, C[c].dur - 0.001); if (B[o + 26] > 2) { act.over = B[o + 26] === 4; if (B[o + 27]) act.meet = { x: B[o + 22], y: B[o + 23], z: B[o + 24], dir: B[o + 25] }; } else if (B[o + 26]) act.kick = { x: B[o + 22], y: B[o + 23], z: B[o + 24], dir: B[o + 25], ox: B[o + 27], oz: B[o + 28], run: B[o + 26] === 2 }; } else if (B[o + 19] === HIPS && out.mv.speed > 0.25 && out.mv.speed < 2.3 && !eyes) out.act = { clip: 'hips', t: an.idleT, upper: true }; // the hands stay where they are when he strolls on
  if (eyes) an.look = { x: ((eyes.x - x) * cs - (eyes.z - z) * sn) / S, y: eyes.y / S, z: ((eyes.x - x) * sn + (eyes.z - z) * cs) / S }; else if (B[o + 21]) { const g = (hyp(lx, lz) < 1.75 ? 0 /* from the ball at his feet he looks up, and ahead */ : Math.atan2(lx, lz)) + B[o + 21]; an.look = { x: Math.sin(g) * 14, y: 1.5, z: Math.cos(g) * 14 }; } else an.look = { x: lx, y: Math.max(0.3, ly), z: lz }; an.effort = B[o + 20];
  const w = B[o + 11]; an.tap = null; an.hands = null; an.sole = fl & (SL | SR) ? { f: fl & SR ? 1 : 0, x: lx, y: ly, z: lz } : null; an.dodge = !c && !(fl & HANDBALL) && hyp(lx, lz) < 1.3 && ly < 0.35 ? { x: lx, y: Math.max(0.11, ly), z: lz } : null; if (fl & (FL | FR) && !c) { const t = (A[o + 10] & (FL | FR)) === (fl & (FL | FR)) && A[o + 11] * w > 0 ? lerp(A[o + 11], w, k) : w; if (t > -0.3) { const T = Math.max(0, -t), X = bx + B[6] * T - x - vx * T, Z = bz + B[8] * T - z - vz * T, g = hd + an.spin * T, gc = Math.cos(g), gs = Math.sin(g); an.tap = { f: fl & FL ? 0 : 1, t, x: (X * gc - Z * gs) / S, y: Math.max(0.11, ly), z: (X * gs + Z * gc) / S, w: 1, rush: !!(fl & RUSH) }; } } if (fl & HANDS && w > 0.02 && !(fl & HANDBALL)) an.hands = { x: lx, y: clamp(ly, 0.12, 2.6), z: lz - 0.05, w: w * 0.85 };
  return out;
}
