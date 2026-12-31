import { test } from 'node:test'; import assert from 'node:assert/strict';
import { Pace } from '../src/render/pace.ts';
/** a machine that needs `cost` ms for a full picture at each level; the screen shows a picture every `beat` ms at best */
function run(sec: number, cost: number[], o: { level?: number; beat?: number; locked?: boolean; spike?: (t: number) => number } = {}) {
  const beat = o.beat ?? 16.7, P = new Pace(), log: string[] = []; let level = o.level ?? cost.length - 1, t = 0;
  const e = { dynamic: 1, lean: 0, resize() { log.push(`${(t / 1000).toFixed(1)}:${this.dynamic}`); }, simpler() { if (o.locked || level < 1) return false; level--; this.dynamic = 1; this.lean = 0; log.push(`${(t / 1000).toFixed(1)}:L${level}`); return true; } };
  while (t < sec * 1000) { const need = (3 + (cost[level] - 3) * e.dynamic ** 2 * (1 - 0.15 * e.lean)) + (o.spike?.(t) ?? 0), ms = Math.min(100, Math.max(1, Math.ceil(need / beat - 1e-6)) * beat); t += ms; P.tick(ms, e); }
  return { level, e, log, P };
}
test('a fast machine is left alone', () => { const r = run(120, [4, 6, 9]); assert.equal(r.level, 2); assert.equal(r.e.dynamic, 1); assert.equal(r.log.length, 0); });
test('a machine that is a little too slow draws fewer pixels and keeps its level', () => { const r = run(60, [5, 12, 24]); assert.equal(r.level, 2); assert.ok(r.e.dynamic < 1); assert.ok(r.P.avg < 20, `${r.P.avg}`); });
test('a very slow machine reaches the simplest level within ten seconds', () => { const r = run(11, [30, 90, 260]); assert.equal(r.level, 0, r.log.join(' ')); });
test('a level chosen by the player stays', () => { const r = run(60, [30, 90, 260], { locked: true }); assert.equal(r.level, 2); assert.equal(r.e.dynamic, 0.55); });
test('power saving at 30 pictures a second does not cost quality', () => { const r = run(60, [4, 6, 9], { beat: 33.4 }); assert.equal(r.level, 2, r.log.join(' ')); assert.equal(r.e.dynamic, 1, r.log.join(' ')); assert.equal(r.e.lean, 0); });
test('a short hiccup changes no level', () => { const r = run(40, [4, 6, 9], { spike: (t) => (t > 5000 && t < 6400 ? 100 : 0) }); assert.equal(r.level, 2, r.log.join(' ')); });
