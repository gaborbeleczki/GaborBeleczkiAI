import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { parseDb } from '../src/core/db.ts'; import { baseCfg, teamOf } from '../src/sim/setup.ts'; import { Match } from '../src/sim/match.ts'; import { emptyInput } from '../src/sim/types.ts';
const db = parseDb(JSON.parse(readFileSync(new URL('../public/data/db.json', import.meta.url), 'utf8'))), pl = db.clubsOf.get('GB1')!; const game = (human: 0 | -1 = -1, seed = 5) => { const c = baseCfg(teamOf(db, pl[0]), teamOf(db, pl[1]), seed, 240); c.human = human; return new Match(c); };
const open = (m: Match) => { while (m.phase !== 'play') m.step(); };
/** everyone but one man is parked far away */
const alone = (m: Match, keep: number[]) => { for (const p of m.ps) if (!keep.includes(p.i)) p.off = true; };

test('nobody walks through the goal net or the posts', () => {
  const m = game(); open(m); const p = m.ps[9], L = m.L2, w = m.cfg.pitch.goalHalfW, d = m.cfg.pitch.goalDepth; m.owner = null; let n = 0;
  for (const s of [-1, 1]) for (let i = 0; i < 48; i++) { // run at the goal from all round, at full speed, towards the far side of it
    const a = (i / 48) * 6.283, cx = s * (L + d / 2), r = 7; p.x = Math.max(-L - 3.5, Math.min(L + 3.5, cx + Math.cos(a) * r)); p.z = Math.sin(a) * r; p.vx = p.vz = 0; p.net = false; p.act = null; p.stun = 0; const tx = cx - Math.cos(a) * r, tz = -Math.sin(a) * r;
    let px = p.x, pz = p.z; for (let k = 0; k < 150; k++) {
      (p as any).manual = true; const l = Math.hypot(tx - p.x, tz - p.z) || 1; p.tx = p.x + ((tx - p.x) / l) * 20; p.tz = p.z + ((tz - p.z) / l) * 20; p.tv = 1; p.sprint = true; (m as any).locomote(p, 1 / 60); (m as any).nets(p); const q = (x: number, z: number) => ({ dx: x * s - L, az: Math.abs(z) }), A = q(px, pz), B = q(p.x, p.z); const inA = A.dx > 0 && A.dx < d && A.az < w, inB = B.dx > 0 && B.dx < d && B.az < w;
      if (inA !== inB) { n++; assert.ok(Math.min(A.dx, B.dx) <= 0.1, `through the net at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`); } px = p.x; pz = p.z; }
  } assert.ok(n > 0, 'somebody should still be able to run into the goal through its mouth');
});
test('in a whole match no player crosses the netting', () => {
  for (const seed of [3, 8]) { const m = game(-1, seed), L = m.L2, w = m.cfg.pitch.goalHalfW, d = m.cfg.pitch.goalDepth, was = new Map<number, boolean>(); let k = 0; while (m.phase !== 'full' && k++ < 60000) { const cut = m.phase === 'dead' || m.phase === 'goal' || m.phase === 'break'; m.step(); if (cut && m.phase === 'restart') was.clear(); for (const p of m.ps) { const dx = Math.abs(p.x) - L, inn = dx > 0.13 && dx < d && Math.abs(p.z) < w - 0.05, o = was.get(p.i); if (o === false && inn) assert.ok(dx < 0.45, `${p.def.short} came in through the net`); was.set(p.i, inn); } m.events.length = 0; } }
});
test('the ball stays with a man who sprints and turns', () => {
  const m = game(0); open(m); const p = m.teams[0][9]; alone(m, [p.i]); m.ctrl = p; p.x = p.z = 0; m.ball.place(0.5, 0); m.owner = p; p.stun = p.cool = 0; let far = 0, lost = 0, n = 0; const r = m.rng; let a = 0; for (let k = 0; k < 60 * 60; k++) { if (k % 50 === 0) { a = Math.atan2(-p.x, -p.z) + (r.next() - 0.5) * (Math.hypot(p.x, p.z) > 18 ? 1 : 6.2); } const i = emptyInput(); i.mx = Math.sin(a); i.mz = Math.cos(a); i.sprint = k % 200 < 140; m.input = i; if (m.phase !== 'play') break; m.clock = 5; m.step(); m.events.length = 0; const d = Math.hypot(p.x - m.ball.p.x, p.z - m.ball.p.z); n++; if (d > 1.4) far++; if (!m.owner) lost++; }
  assert.ok(n > 3000, `stopped after ${n}`); assert.ok(far / n < 0.06, `ball more than 1.4 m away ${((far / n) * 100).toFixed(1)}% of the time`); assert.ok(lost / n < 0.01, `nobody on the ball ${((lost / n) * 100).toFixed(1)}% of the time`);
});
test('an unopposed pass is always collected, whatever the stick says', () => {
  const miss: string[] = []; let ok = 0, n = 0; for (let q = 0; q < 24; q++) { const m = game(0, 20 + q); m.cfg.offside = false; open(m); const [a, b] = [m.teams[0][7], m.teams[0][9]]; alone(m, [a.i, b.i]); const an = (q / 24) * 6.283, D = 8 + (q % 4) * 6; a.x = a.z = 0; a.h = an; b.x = Math.sin(an) * D; b.z = Math.cos(an) * D; m.ball.place(Math.sin(an) * 0.5, Math.cos(an) * 0.5); m.owner = a; m.ctrl = a; a.stun = a.cool = b.stun = b.cool = 0; n++; let got = false; for (let k = 0; k < 260 && !got; k++) { const i = emptyInput(); i.mx = Math.sin(an); i.mz = Math.cos(an); i.pass = k > 2 && k < 12; m.input = i; m.clock = 5; m.step(); m.events.length = 0; got = m.owner === b; } if (got) ok++; else miss.push(`${D} m at ${((an * 180) / Math.PI).toFixed(0)}°`); } assert.equal(ok, n, 'not collected: ' + miss.join(', '));
});
test('a shoot-out does not change the match statistics', () => {
  const m = game(-1, 11); m.cfg.penalties = true; let k = 0; while (m.phase !== 'full' && !m.shoot && k++ < 60000) { m.step(); m.score = [0, 0]; } assert.ok(m.shoot, 'there should be a shoot-out'); const was = JSON.stringify([m.stat, m.ps.map((p) => p.s)]);
  while ((m.phase as string) !== 'full' && k++ < 90000) m.step(); assert.equal(m.phase, 'full'); assert.ok(m.pens[0].length >= 3); assert.equal(JSON.stringify([m.stat, m.ps.map((p) => p.s)]), was);
});
test('corners and throw-ins can only be aimed into the pitch', () => {
  for (const [type, x, z] of [['corner', 1, 1], ['corner', -1, 1], ['corner', 1, -1], ['throw', 0.3, 1], ['throw', -0.5, -1], ['goalkick', 1, 0.1]] as const) for (const [mx, mz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const m = game(0, 4); open(m); const t = m.teams[0][8]; m.phase = 'restart'; m.ball.place(x * m.L2 * (type === 'goalkick' ? 0.9 : 1), z * m.W2); m.restart = { type, team: 0, x: m.ball.p.x, z: m.ball.p.z, taker: t, t: 0, wait: 99, aim: Math.atan2(-x, -z), kicked: false } as any; m.ctrl = t;
    for (let i = 0; i < 100 && m.restart && !m.restart.kicked; i++) { Object.assign(m.input, emptyInput(), { mx, mz }); m.step(); const r = m.restart; if (!r) break; const nx = r.x + Math.sin(r.aim) * 0.5, nz = r.z + Math.cos(r.aim) * 0.5; assert.ok(Math.abs(nx) <= m.L2 + 0.001 && Math.abs(nz) <= m.W2 + 0.001, `${type} aimed off the pitch: ${nx.toFixed(1)}, ${nz.toFixed(1)}`); }
  }
});
test('two men go up for the same ball: only one of them heads it', () => {
  let heads = 0; for (const seed of [2, 6, 9]) { const m = game(-1, seed), seen = new Set<unknown>(); let last = -9; for (let f = 0; f < 9000 && m.phase !== 'full'; f++) { m.step(); m.events.length = 0; for (const p of m.ps) { const a = p.act; if (!a || a.k !== 'header' || !a.done || a.px === undefined || seen.has(a)) continue; seen.add(a); heads++; assert.ok(m.time - last > 0.15, `two headers ${(m.time - last).toFixed(2)} s apart in match ${seed} at ${m.time.toFixed(0)} s`); last = m.time; } } } assert.ok(heads > 5, `only ${heads} headers seen`);
});
test('a player who is sent off waits for the card and then walks to the touchline', () => {
  const m = game(); open(m); const p = m.ps.find((q) => !q.team && !q.gk)!, o = m.ps.find((q) => q.team && !q.gk)!; p.x = 10; p.z = o.z = 5; o.x = 10.6; p.yellow = 1; for (let i = 0; i < 60 && !p.off; i++) { m.phase = 'play'; m.foul(p, o, 1); } assert.ok(p.off, 'second yellow'); const x = p.x, z = p.z;
  for (let f = 0; f < 180; f++) m.step(); assert.ok(Math.hypot(p.x - x, p.z - z) < 1, 'stands there while the card is shown'); let fast = 0; for (let f = 0; f < 3000 && p.leave; f++) { m.step(); fast = Math.max(fast, p.speed); } assert.equal(p.leave, 0); assert.ok(Math.abs(p.z) > m.W2 + 2, 'over the touchline'); assert.ok(fast > 1 && fast < 3, `walks, ${fast.toFixed(1)} m/s`);
});
