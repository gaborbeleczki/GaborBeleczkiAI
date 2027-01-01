// hands and forearms of running, standing and playing footballers stay outside their shirt and shorts, and staying outside does not make them twitch
import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { before, test } from 'node:test'; import { gunzipSync } from 'node:zlib';
import { Animator } from '../src/anim/animator.ts'; import { captureBall, capturePlayer, diveSides, F, HEAD, readPerson, tellFeet, thrower, type Placed } from '../src/anim/drive.ts'; import { parseDb } from '../src/core/db.ts'; import { HumanLib } from '../src/render/human.ts'; import { Match } from '../src/sim/match.ts'; import { baseCfg, teamOf } from '../src/sim/setup.ts';

const rd = (f: string) => { const b = readFileSync(new URL('../public/human/' + f, import.meta.url)), u = b[0] === 0x1f ? gunzipSync(b) : b; return u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer; };
const POINTS = 24; let seen = 0, touch = 0, deep = 0; const jerk: number[][] = [[], []];
before(() => {
  let r = 7; const rnd = Math.random; Math.random = () => (r = (r * 16807) % 2147483647) / 2147483647;
  const lib = new HumanLib(); lib.init(rd('human.bin'), rd('anim.bin'), rd('moves.bin')); const { clips, rig, moves } = lib;
  // points on the real hands, and the real kit around the body
  const skin = lib.part('skin', 0, {}), at = (n: string) => skin.getAttribute(n).array, sp = at('position'), si = at('skinIndex'), sw = at('skinWeight'), hands = ['handL', 'handR'].map((b) => { const k = rig.bones.indexOf(b), all: number[] = []; for (let i = 0; i < sp.length / 3; i++) { let f = 0; for (let q = 0; q < 4; q++) if (si[i * 4 + q] === k) f += sw[i * 4 + q]; if (f > 200) all.push(i); } return Array.from({ length: POINTS }, (_, i) => all[Math.floor((i * all.length) / POINTS)]); });
  const kit = ['shirt', 'shorts'].map((n) => { const g = lib.part(n, 1, {}), a = (k: string) => g.getAttribute(k).array; return { p: a('position'), si: a('skinIndex'), sw: a('skinWeight'), ix: g.getIndex()!.array, w: new Float32Array(a('position').length) }; });
  const put = (M: Float32Array, si: ArrayLike<number>, sw: ArrayLike<number>, p: ArrayLike<number>, i: number, o: Float32Array, k: number) => { o[k] = o[k + 1] = o[k + 2] = 0; for (let q = 0; q < 4; q++) { const f = sw[i * 4 + q] / 255, b = si[i * 4 + q] * 16; for (let j = 0; f && j < 3; j++) o[k + j] += f * (M[b + j] * p[i * 3] + M[b + 4 + j] * p[i * 3 + 1] + M[b + 8 + j] * p[i * 3 + 2] + M[b + 12 + j]); } }, V = new Float32Array(3);
  const inside = (M: Float32Array, i: number) => { // winding number of the kit around a point of the hand
    put(M, si, sw, sp, i, V, 0); let s = 0; for (const c of kit) for (let t = 0; t < c.ix.length; t += 3) { const a = c.ix[t] * 3, b = c.ix[t + 1] * 3, d = c.ix[t + 2] * 3, W = c.w, ax = W[a] - V[0], ay = W[a + 1] - V[1], az = W[a + 2] - V[2], bx = W[b] - V[0], by = W[b + 1] - V[1], bz = W[b + 2] - V[2], cx = W[d] - V[0], cy = W[d + 1] - V[1], cz = W[d + 2] - V[2], la = Math.sqrt(ax * ax + ay * ay + az * az), lb = Math.sqrt(bx * bx + by * by + bz * bz), lc = Math.sqrt(cx * cx + cy * cy + cz * cz); s += Math.atan2(ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx), la * lb * lc + (ax * bx + ay * by + az * bz) * lc + (bx * cx + by * cy + bz * cz) * la + (cx * ax + cy * ay + cz * az) * lb); } return Math.abs(s) > Math.PI; };
  const db = parseDb(JSON.parse(readFileSync(new URL('../public/data/db.json', import.meta.url), 'utf8'))), lg = db.clubsOf.get('GB1')!, cfg = baseCfg(teamOf(db, lg[0]), teamOf(db, lg[7]), 3); cfg.human = -1; const m = new Match(cfg), n = m.ps.length, side = diveSides(clips); let A = new Float32Array(HEAD + n * F), B = A.slice();
  const an = m.ps.map(() => [true, false].map((on) => { const q = new Animator(rig, clips); q.moves = moves; if (on) q.girth = lib.girth('kit', {}); return q; })), T: Placed[] = m.ps.map(() => ({ x: 0, y: 0, z: 0, h: 0, mv: null as never, act: null })), L = [rig.bones.indexOf('handL') * 3, rig.bones.indexOf('handR') * 3], past = m.ps.map(() => new Float32Array(24));
  for (let f = 0; f < 12 * 60; f++) {
    m.step(); m.events.length = 0; [A, B] = [B, A]; captureBall(m, B); const thr = thrower(m); for (let i = 0; i < n; i++) capturePlayer(m.ps[i], m, clips, side, thr, B, HEAD + i * F); if (!f) A.set(B);
    for (let i = 0; i < n; i++) for (let k = 0; k < 2; k++) {
      const q = an[i][k], w = readPerson(A, B, HEAD + i * F, 1, B[0], B[1], B[2], clips, q, 1 / 60, T[i]); q.update(1 / 60, w.mv, w.act); if (!k) tellFeet(m.ps[i], q);
      for (let h = 0; h < 2; h++) { const o = (k * 2 + h) * 6, p = past[i]; let s = 0; for (let j = 0; j < 3; j++) { const x = q.P[L[h] + j]; s += (x - 2 * p[o + j] + p[o + 3 + j]) ** 2; p[o + 3 + j] = p[o + j]; p[o + j] = x; } if (f > 30) jerk[k].push(Math.sqrt(s) * 3600); }
      if (k || f < 30 || (f + i * 7) % 24) continue; const M = q.mats; for (const c of kit) for (let j = 0; j < c.p.length / 3; j++) put(M, c.si, c.sw, c.p, j, c.w, j * 3);
      for (const h of hands) { let c = 0; for (const j of h) if (inside(M, j)) c++; seen++; if (c > 1) touch++; if (c > POINTS * 0.4) deep++; }
    }
  }
  Math.random = rnd; for (const j of jerk) j.sort((a, b) => a - b);
});
test('hands stay outside shirt and shorts', () => { assert.ok(seen > 1000, `${seen} hands seen`); assert.ok(touch / seen < 0.06, `${((100 * touch) / seen).toFixed(1)} % of the hands reach into the clothes`); assert.ok(deep / seen < 0.005, `${deep} of ${seen} hands are in the body`); });
test('hands that give way to the body do not twitch', () => { for (const q of [0.9, 0.99, 0.999]) { const [a, b] = jerk.map((j) => j[Math.floor(q * (j.length - 1))]); assert.ok(a < b * 1.3, `${q * 100} % of the accelerations: ${a.toFixed(0)} instead of ${b.toFixed(0)} m/s²`); } });
