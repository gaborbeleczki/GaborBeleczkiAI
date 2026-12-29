// how a match looks on the pitch, against tracking-data averages: node --experimental-strip-types tests/shape.ts [games] [halfSec] [human 0|1]
import { readFileSync } from 'node:fs'; import { parseDb } from '../src/core/db.ts'; import { baseCfg, teamOf } from '../src/sim/setup.ts'; import { Match } from '../src/sim/match.ts'; import { tune } from '../src/sim/ai.ts';
if (process.env.T) Object.assign(tune, JSON.parse(process.env.T));
const db = parseDb(JSON.parse(readFileSync(new URL('../public/data/db.json', import.meta.url), 'utf8'))), n = +(process.argv[2] ?? 6), half = +(process.argv[3] ?? 240), pl = db.clubsOf.get('GB1')!;
const S: Record<string, number> = {}, N: Record<string, number> = {}; const add = (k: string, v: number) => { S[k] = (S[k] ?? 0) + v; N[k] = (N[k] ?? 0) + 1; }; const med = (a: number[]) => a.sort((x, y) => x - y)[a.length >> 1]; const t0 = Date.now();
for (let g = 0; g < n; g++) {
  const m = new Match(baseCfg(teamOf(db, pl[(g * 3) % 20]), teamOf(db, pl[(g * 3 + 7) % 20]), 11 + g * 13, half)); let k = 0, own = -1, os = 0; const live = { p: 0, all: 0 };
  while (m.phase !== 'full' && k++ < 200000) {
    m.step(); m.events.length = 0; live.all++; if (m.phase === 'play') live.p++; if (m.phase !== 'play' || k % 15) continue; const b = m.ball.p, t = m.owner?.team ?? -1; if (t >= 0) { if (own !== t) { if (own >= 0) { add('possession spell s', (m.time - os)); } own = t; os = m.time; } }
    let c10 = 0, c15 = 0; for (const p of m.ps) if (!p.off) { const d = Math.hypot(p.x - b.x, p.z - b.z); if (d < 10) c10++; if (d < 15) c15++; } add('players <10 m of ball', c10); add('players <15 m of ball', c15); add('ball beyond halfway third %', Math.abs(b.x) > 17.5 ? 100 : 0);
    for (const s of [0, 1] as const) { const o = m.teams[s].filter((p) => !p.gk && !p.off), x = o.map((p) => p.x), z = o.map((p) => p.z), w = t === s ? 'att ' : t >= 0 ? 'def ' : 'loose '; add(w + 'length', Math.max(...x) - Math.min(...x)); add(w + 'width', Math.max(...z) - Math.min(...z)); if (t === s) add('press on ball carrier m', m.owner!.press); }
    add('mean speed km/h', (m.ps.reduce((q, p) => q + p.speed, 0) / 22) * 3.6);
  }
  const s = m.stat; add('goals', m.score[0] + m.score[1]); for (const q of ['shots', 'onT', 'xg', 'pass', 'passOk', 'corners', 'fouls', 'tackles'] as const) add('match ' + q, s[0][q] + s[1][q]); add('ball in play %', (live.p / live.all) * 100); add('real minutes', k / 3600);
}
for (const k of Object.keys(S).sort()) console.log(k.padEnd(30), (S[k] / N[k]).toFixed(2)); void med; console.log(((Date.now() - t0) / n).toFixed(0), 'ms a match');
