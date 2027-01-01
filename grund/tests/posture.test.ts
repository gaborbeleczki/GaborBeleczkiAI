// do the players of a simulated match stand, run and strike the ball the way footballers do? limits after measured gait and match pictures
import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { before, test } from 'node:test'; import { gunzipSync } from 'node:zlib';
import { Animator, MIRROR, type RigDef } from '../src/anim/animator.ts'; import { parseClips, parsePack } from '../src/anim/clips.ts'; import { captureBall, capturePlayer, diveSides, F, HEAD, readPerson, tellFeet, thrower, type Placed } from '../src/anim/drive.ts'; import { buildMoves } from '../src/anim/moves.ts'; import { parseDb } from '../src/core/db.ts'; import { Match } from '../src/sim/match.ts'; import { baseCfg, teamOf } from '../src/sim/setup.ts';

const rd = (f: string) => { const b = readFileSync(new URL('../public/human/' + f, import.meta.url)), u = b[0] === 0x1f ? gunzipSync(b) : b; return u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer; };
const hp = parsePack(rd('human.bin')).head, rig: RigDef = { bones: hp.bones, parents: hp.parents, joints: new Float32Array(hp.joints.flat()) }, clips = parseClips(rd('anim.bin'), MIRROR), ix = (n: string) => rig.bones.indexOf(n) * 3;
type V = number[]; const sub = (a: V, b: V) => a.map((x, k) => x - b[k]), ang = (a: V, b: V) => (Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b))))) * 180) / Math.PI;
/** angles in degrees, lengths in centimetres, by what a player is doing */
const D: Record<string, Record<string, number[]>> = {}, gaps: number[] = []; const part = (k: string, x: string, q: number) => { const v = D[k][x].sort((a, b) => a - b); return v[Math.floor(q * (v.length - 1))]; };
const inside = (k: string, x: string, q: number, lo: number, hi: number) => { const v = part(k, x, q); assert.ok(v >= lo && v <= hi, `${k}: ${x} is ${v.toFixed(0)} at ${q * 100} %, expected ${lo} to ${hi}`); };
before(() => {
  let r = 7; const rnd = Math.random; Math.random = () => (r = (r * 16807) % 2147483647) / 2147483647;
  const moves = buildMoves(rd('moves.bin'), clips, rig.joints, rig.parents, MIRROR), db = parseDb(JSON.parse(readFileSync(new URL('../public/data/db.json', import.meta.url), 'utf8'))), lg = db.clubsOf.get('GB1')!, cfg = baseCfg(teamOf(db, lg[0]), teamOf(db, lg[7]), 3); cfg.human = -1; const m = new Match(cfg), n = m.ps.length, side = diveSides(clips); let A = new Float32Array(HEAD + n * F), B = A.slice();
  const an = m.ps.map((p) => { const q = new Animator(rig, clips); q.scale = p.def.height / 1.82; q.moves = moves; return q; }), T: Placed[] = m.ps.map(() => ({ x: 0, y: 0, z: 0, h: 0, mv: null as never, act: null })), calm = m.ps.map(() => 0), struck = new Set<unknown>();
  for (let f = 0; f < 75 * 60; f++) {
    m.step(); m.events.length = 0; [A, B] = [B, A]; captureBall(m, B); const thr = thrower(m); for (let i = 0; i < n; i++) capturePlayer(m.ps[i], m, clips, side, thr, B, HEAD + i * F); if (!f) A.set(B);
    for (let i = 0; i < n; i++) {
      const p = m.ps[i], a = p.act, q = an[i], w = readPerson(A, B, HEAD + i * F, 1, B[0], B[1], B[2], clips, q, 1 / 60, T[i]); q.update(1 / 60, w.mv, w.act); tellFeet(p, q); const P = (b: string): V => { const k = ix(b); return [q.P[k], q.P[k + 1], q.P[k + 2]]; };
      if (a?.spec && a.px !== undefined && a.k !== 'header' && a.k !== 'throwin' && !struck.has(a)) { struck.add(a); const S = q.scale, c = Math.cos(w.h), s = Math.sin(w.h), W = (v: V) => [w.x + (v[0] * c + v[2] * s) * S, w.y + v[1] * S, w.z + (v[2] * c - v[0] * s) * S], e = W(P('foot' + a.foot)), t = W(P('toe' + a.foot)); let g = 9; for (let u = -0.3; u <= 1.25; u += 0.05) g = Math.min(g, Math.hypot(e[0] + (t[0] - e[0]) * u - a.px, e[1] + (t[1] - e[1]) * u - a.py!, e[2] + (t[2] - e[2]) * u - a.pz!)); gaps.push(g * 100); }
      const v = Math.hypot(p.vx, p.vz); calm[i] = v < 0.25 && !w.act ? calm[i] + 1 : 0; if (w.act || f % 5) continue; const ahead = Math.abs(((Math.atan2(p.vx, p.vz) - p.h + 9 * Math.PI) % (2 * Math.PI)) - Math.PI) < 0.5, k = calm[i] > 60 ? 'stands' : !ahead ? '' : v > 2.4 && v < 4.4 && Math.hypot(p.ax, p.az) < 2 /* whoever speeds up or brakes leans */ ? 'jogs' : v > 6.3 ? 'sprints' : ''; if (!k) continue;
      const add = (x: string, y: number) => ((D[k] ??= {})[x] ??= []).push(y), feet = sub(P('footL'), P('footR')); add('trunk', ang(sub(P('head'), P('hips')), [0, 1, 0])); add('feet apart', Math.hypot(feet[0], feet[2]) * 100);
      for (const S of 'LR') { const ua = sub(P('fore' + S), P('arm' + S)); add('upper arm', ang(ua, [0, -1, 0])); add('elbow', ang(ua, sub(P('hand' + S), P('fore' + S)))); add('hand to thigh', Math.hypot(...sub(P('hand' + S), P('thigh' + S))) * 100); add('knee', ang(sub(P('shin' + S), P('thigh' + S)), sub(P('foot' + S), P('shin' + S)))); }
    }
  }
  Math.random = rnd;
});
test('players who wait stand upright and relaxed, arms hanging by their sides', () => { inside('stands', 'trunk', 0.5, 0, 8); inside('stands', 'trunk', 0.9, 0, 20); inside('stands', 'upper arm', 0.5, 4, 24); inside('stands', 'elbow', 0.5, 15, 60); inside('stands', 'hand to thigh', 0.5, 8, 20); inside('stands', 'knee', 0.5, 5, 25); inside('stands', 'feet apart', 0.5, 18, 42); inside('stands', 'feet apart', 0.9, 20, 55); });
test('joggers stay nearly upright, sprinters lean forward but do not bow', () => { inside('jogs', 'trunk', 0.5, 3, 18); inside('sprints', 'trunk', 0.5, 10, 20); inside('sprints', 'trunk', 0.9, 12, 30); });
test('elbows are bent like a runner’s and the swinging leg folds', () => { inside('jogs', 'elbow', 0.5, 65, 100); inside('sprints', 'elbow', 0.5, 75, 100); inside('sprints', 'knee', 0.95, 115, 150); });
test('the boot meets the ball', () => { gaps.sort((a, b) => a - b); assert.ok(gaps.length > 15, `only ${gaps.length} kicks seen`); const g = gaps[Math.floor(gaps.length * 0.9)]; assert.ok(g < 17, `nine in ten kicks: foot ${g.toFixed(0)} cm from the middle of the ball`); });
test('no knee, hand or back sinks into the grass in any action', () => {
  const need: Record<string, number> = { hips: 0.1, spine: 0.1, chest: 0.11, head: 0.1, shinL: 0.055, shinR: 0.055, footL: 0.05, footR: 0.05, foreL: 0.045, foreR: 0.045, handL: 0.03, handR: 0.03, thighL: 0.1, thighR: 0.1 }, a = new Animator(rig, clips), bad: string[] = [];
  for (const [n, c] of Object.entries(clips)) { if (n.endsWith('~')) continue; for (let f = 0; f < c.n; f += 2) { const t = (f / (c.n - 1)) * c.dur; a.reset(); a.update(1e-4, { speed: 0, dir: 0, turn: 0, accF: 0, accS: 0 }, { clip: n, t, out: 0.001, rootXZ: true } as never); for (const b in need) { const d = a.P[ix(b) + 1] - need[b]; if (d < -0.02) bad.push(`${n} ${b} ${(d * 100).toFixed(0)} cm at ${t.toFixed(2)} s`); } } }
  assert.deepEqual(bad.slice(0, 5), []);
});
