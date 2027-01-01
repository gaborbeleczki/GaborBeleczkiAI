import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { test } from 'node:test'; import { gunzipSync } from 'node:zlib';
import { Animator, MIRROR, type MoveState, type RigDef } from '../src/anim/animator.ts'; import { parseClips, parsePack } from '../src/anim/clips.ts'; import { buildMoves } from '../src/anim/moves.ts';

const rd = (f: string) => { const b = readFileSync(new URL('../public/human/' + f, import.meta.url)), u = b[0] === 0x1f ? gunzipSync(b) : b; return u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer; };
const hp = parsePack(rd('human.bin')).head, rig: RigDef = { bones: hp.bones, parents: hp.parents, joints: new Float32Array(hp.joints.flat()) }, clips = parseClips(rd('anim.bin'), MIRROR), moves = buildMoves(rd('moves.bin'), clips, rig.joints, rig.parents, MIRROR);
/** moves somebody at a steady velocity (left, forward) while facing +z; returns how fast the supporting foot slides, in m/s; a foot that is only just coming down does not support yet */
function slip(vx: number, vz: number, matched: boolean, planted = true) {
  let r = 7; const rnd = Math.random; Math.random = () => (r = (r * 16807) % 2147483647) / 2147483647; try { return measure(vx, vz, matched, planted); } finally { Math.random = rnd; }
}
function measure(vx: number, vz: number, matched: boolean, planted: boolean) {
  const a = new Animator(rig, clips); if (!planted) (a as unknown as { plant: () => void }).plant = () => {}; if (matched) a.moves = moves; let x = 0, z = 0, sum = 0, n = 0; const last = [0, 0, 0, 0], was = [false, false], sp = Math.hypot(vx, vz);
  for (let f = 0; f < 360; f++) {
    x += vx / 60; z += vz / 60; const mv: MoveState = { speed: sp, dir: Math.atan2(vx, vz), turn: 0, accF: 0, accS: 0, at: { x, z, h: 0 } }; if (matched) mv.plan = { vx, vz, ux: vx, uz: vz, rem: 99, want: 0, low: false };
    a.update(1 / 60, mv, null); let best = 99; for (const [k, b] of [[0, 12], [2, 20]]) { const px = x + a.P[b * 3], pz = z + a.P[b * 3 + 2], low = a.P[b * 3 + 1] - rig.joints[b * 3 + 1] < 0.02; if (f > 90 && low && was[k >> 1]) best = Math.min(best, Math.hypot(px - last[k], pz - last[k + 1]) * 60); was[k >> 1] = low; last[k] = px; last[k + 1] = pz; } if (best < 99) { sum += best; n++; }
  } return sum / Math.max(1, n);
}
test('feet stay where they are put, in every direction and at every speed', () => {
  for (const [vx, vz, most] of [[0, 1.4, 0.06], [0, 3.6, 0.08], [0, 4.4, 0.08], [0, 6.5, 0.15], [0, 8, 0.3], [1.6, 0, 0.2], [-1.6, 0, 0.2], [3, 0, 0.15], [-3, 0, 0.15], [2.2, 2.2, 0.12], [-2.2, 2.2, 0.12], [0, -2.6, 0.1]]) { const s = slip(vx, vz, true); assert.ok(s < most, `moving ${vx}/${vz}: supporting foot slides ${s.toFixed(2)} m/s`); }
});
test('the measure notices sliding: without planting the same runs slide', () => { assert.ok(slip(0, 3.6, true, false) > slip(0, 3.6, true) * 2); assert.ok(slip(1.6, 0, true, false) > slip(1.6, 0, true) * 1.5); });
test('passers-by walk without sliding', () => { for (const v of [1.1, 1.4]) { const s = slip(0, v, false); assert.ok(s < 0.1, `walking ${v}: ${s.toFixed(2)} m/s`); } });
