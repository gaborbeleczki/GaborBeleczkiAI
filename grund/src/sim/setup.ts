import { v3 } from '../core/math.ts';
import { toDef, type Club, type DB, type DbPlayer, type Nation } from '../core/db.ts';
import { pickXI } from './formation.ts';
import { defaultTactics, FULL_PITCH, type MatchCfg, type PlayerDef, type Tactics, type TeamDef } from './types.ts';
/** give everyone a unique shirt number */
export function numbers(ps: PlayerDef[]) { const used = new Set<number>(); return ps.map((p) => { let n = p.num || 0; if (!n || used.has(n)) { n = p.pos === 'GK' ? 1 : 2; while (used.has(n)) n++; } used.add(n); return n === p.num ? p : { ...p, num: n }; }); }
export function teamOf(db: DB, c: Club | Nation, tac?: Tactics, map: (p: DbPlayer) => Partial<PlayerDef> = (_p) => ({})): TeamDef {
  const t = tac ?? defaultTactics(bestFormation(db, c)); const { xi, bench } = pickXI(c.sq.map((i) => toDef(db.players[i], map(db.players[i]))), t.formation), n = numbers([...xi, ...bench]); return { id: String(c.id), name: c.name, code: c.code, xi: n.slice(0, 11), bench: n.slice(11), tac: { ...t } };
}
export function bestFormation(db: DB, c: { sq: number[] }) { let b = '4-3-3', bs = 0; for (const f of ['4-3-3', '4-2-3-1', '4-4-2', '3-5-2', '3-4-3', '4-3-1-2']) { const { xi } = pickXI(c.sq.map((i) => db.players[i]), f); const s = xi.reduce((q, p) => q + (p?.ovr ?? 0), 0) + (f === '4-2-3-1' || f === '4-3-3' ? 1.5 : 0); if (s > bs) { bs = s; b = f; } } return b; }
export const baseCfg = (home: TeamDef, away: TeamDef, seed: number, halfSec = 300): MatchCfg => ({ seed, teams: [home, away], pitch: FULL_PITCH, surface: 'grass', wind: v3(), halfSec, offside: true, fouls: true, keepers: true, difficulty: 1, human: -1, subs: 5 });
