import { readFileSync } from 'node:fs'; import { parseDb } from '../src/core/db.ts'; import { baseCfg, teamOf } from '../src/sim/setup.ts'; import { Match } from '../src/sim/match.ts'; import { dist2 } from '../src/core/math.ts';
const db = parseDb(JSON.parse(readFileSync(new URL('../public/data/db.json', import.meta.url), 'utf8'))), pl = db.clubsOf.get('GB1')!; const T: any = {}; const samples: string[] = []; const hold: number[] = []; let shotsD: number[] = [];
for (let i = 0; i < +(process.argv[2] ?? 3); i++) {
  const m = new Match(baseCfg(teamOf(db, pl[i * 3 % 20]), teamOf(db, pl[(i * 3 + 7) % 20]), i * 7 + 3)); let L: any = null, d = 0, first = false, to = ''; let ticks = 0, prevOwner: any = null, h = 0;
  const end = (r: string) => { if (!L) return; const k = `${L.kind}${first ? '*' : ''}`; T[k] ??= { n: 0, ok: 0, foe: 0, out: 0, self: 0, d: 0, off: 0 }; T[k].n++; T[k].d += d; T[k][r]++; if (r !== 'ok' && samples.length < 14 && L.kind === 'pass') samples.push(`${k} d=${d.toFixed(0)} -> ${r} after ${(m.time - L.t).toFixed(2)}s to ${to}`); L = null; };
  while (m.phase !== 'full' && ticks++ < 40000) {
    const o0 = m.owner; if (o0) h = o0.hold; m.step(); if (m.owner !== prevOwner) { if (prevOwner) hold.push(h); prevOwner = m.owner; }
    if (L && L !== m.last) { if (m.phase === 'play') end(m.lastTouch?.team === L.team ? 'ok' : 'foe'); else end('out'); }
    if (L) { if (m.phase !== 'play') end(m.events.some((e) => e.t === 'offside') ? 'off' : 'out'); else if (m.owner || m.held) { const o = m.owner ?? m.held!; end(o === L.p ? 'self' : o.team === L.team ? 'ok' : 'foe'); } }
    if (m.last && m.last !== L && m.time - m.last.t < 0.02) { if (m.last.kind === 'shot') { shotsD.push(+dist2(m.last.x, m.last.z, m.dir[m.last.team] * 52.5, 0).toFixed(0)); } else { L = m.last; first = !!m.last.p.act?.spec?.first; d = m.last.to ? dist2(m.last.x, m.last.z, m.last.to.x, m.last.to.z) : 0; to = m.last.to?.def.short ?? '-'; } } m.events.length = 0;
  }
}
for (const k in T) { const t = T[k]; console.log(k.padEnd(9), 'n', t.n, 'ok', (t.ok / t.n).toFixed(2), 'foe', (t.foe / t.n).toFixed(2), 'out', (t.out / t.n).toFixed(2), 'self', (t.self / t.n).toFixed(2), 'off', t.off, 'dist', (t.d / t.n).toFixed(1)); } console.log(samples.join('\n')); hold.sort((a, b) => a - b); console.log('hold median', hold[hold.length >> 1]?.toFixed(2), 'n', hold.length); console.log('shot distances', shotsD.sort((a, b) => a - b).join(' '));
