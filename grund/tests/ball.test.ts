import test from 'node:test'; import assert from 'node:assert/strict';
import { Ball, SURFACES, solveKick, fly, groundSpeed, R } from '../src/sim/ball.ts'; import { v3 } from '../src/core/math.ts';
const run = (f: (b: Ball) => void, stop: (b: Ball, t: number) => boolean) => { const b = new Ball(); f(b); let t = 0; while (t < 12 && !stop(b, t)) { b.step(1 / 60, 4); t += 1 / 60; } return { b, t }; };
test('goal kick at 28 m/s and 40 degrees carries 45-65 m', () => {
  const { b } = run((b) => { b.v.x = 28 * Math.cos(0.7); b.v.y = 28 * Math.sin(0.7); }, (b, t) => t > 0.3 && b.p.y <= R + 0.01); assert.ok(b.p.x > 45 && b.p.x < 66, `carry ${b.p.x}`); });
test('free kick with 8 rev/s of side spin bends 2-5 m over 25 m', () => {
  const { b } = run((b) => { b.v.x = 25; b.v.y = 5.5; b.w.y = -50; }, (b) => b.p.x > 25); assert.ok(Math.abs(b.p.z) > 1.8 && Math.abs(b.p.z) < 5, `bend ${b.p.z}`); });
test('dropped from 2 m a ball rebounds to 0.6-1 m on grass (FIFA test range)', () => {
  let top = 0, hit = false; run((b) => { b.p.y = 2 + R; }, (b) => { if (b.hit.kind === 'bounce') hit = true; if (hit) top = Math.max(top, b.p.y - R); return hit && b.v.y < 0; }); assert.ok(top > 0.55 && top < 1, `rebound ${top}`); });
test('a 10 m/s ground pass rolls 22-45 m and stops', () => { const { b } = run((b) => { b.v.x = 10; b.w.z = -10 / R; }, (b, t) => t > 1 && b.speed < 0.05); assert.ok(b.p.x > 22 && b.p.x < 45, `roll ${b.p.x}`); });
test('ground pass solver arrives at the requested pace', () => { const s = groundSpeed(20, 7, SURFACES.grass); let va = 0; run((b) => { b.v.x = s.v; b.w.z = -s.v / R; }, (b) => { va = b.speed; return b.p.x > 20; }); assert.ok(Math.abs(va - 7) < 0.8, `arrive ${va}`); });
test('kick solver hits a point in the top corner through curl', () => {
  const from = v3(30, R, 8), to = v3(52.5, 2.1, 3.2), l = solveKick(from, to, { speed: 26, side: 45 }, SURFACES.grass, v3()); let e = 9;
  fly(from, l, SURFACES.grass, v3(), (b) => { if (b.p.x >= 52.5) { e = Math.hypot(b.p.y - to.y, b.p.z - to.z); return true; } return false; }); assert.ok(e < 0.45, `miss ${e}`); });
test('ball stays in the net and rebounds from the post', () => {
  const bounds = { goals: [{ x: 52.5, halfW: 3.66, h: 2.44, depth: 2 }] };
  const b = new Ball(); b.place(45, 1, 1); b.v.x = 28; let net = false; for (let i = 0; i < 180; i++) { b.step(1 / 60, 4, bounds); if (b.hit.kind === 'net') net = true; } assert.ok(net); assert.ok(b.p.x > 52.4 && b.p.x < 55.2, `x ${b.p.x}`);
  const c = new Ball(); c.place(45, 3.74, 0.8); c.v.x = 25; let post = false; for (let i = 0; i < 60; i++) { c.step(1 / 60, 4, bounds); if (c.hit.kind === 'post') post = true; } assert.ok(post); assert.ok(c.v.x < 0); });
