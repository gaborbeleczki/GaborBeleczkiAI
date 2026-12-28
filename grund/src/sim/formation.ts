import type { Pos } from './types.ts';
/** slot = position, depth 0 (centre-back line) .. 1 (striker), side -1 (left) .. 1 (right) */
export interface Slot { pos: Pos; d: number; s: number }
const g: Slot = { pos: 'GK', d: -0.6, s: 0 }; const S = (pos: Pos, d: number, s: number): Slot => ({ pos, d, s });
const back4 = [S('RB', 0.08, 0.78), S('CB', 0, 0.26), S('CB', 0, -0.26), S('LB', 0.08, -0.78)], back3 = [S('CB', 0, 0.46), S('CB', -0.03, 0), S('CB', 0, -0.46)], back5 = [S('RB', 0.12, 0.86), ...back3, S('LB', 0.12, -0.86)];
export const FORMATIONS: Record<string, Slot[]> = {
  '4-3-3': [g, ...back4, S('DM', 0.32, 0), S('CM', 0.48, 0.34), S('CM', 0.48, -0.34), S('RW', 0.86, 0.76), S('LW', 0.86, -0.76), S('ST', 1, 0)],
  '4-2-3-1': [g, ...back4, S('DM', 0.34, 0.22), S('DM', 0.34, -0.22), S('RW', 0.76, 0.76), S('AM', 0.7, 0), S('LW', 0.76, -0.76), S('ST', 1, 0)],
  '4-4-2': [g, ...back4, S('RM', 0.52, 0.8), S('CM', 0.42, 0.24), S('CM', 0.42, -0.24), S('LM', 0.52, -0.8), S('ST', 0.96, 0.2), S('ST', 0.96, -0.2)],
  '4-1-4-1': [g, ...back4, S('DM', 0.3, 0), S('RM', 0.62, 0.78), S('CM', 0.54, 0.26), S('CM', 0.54, -0.26), S('LM', 0.62, -0.78), S('ST', 1, 0)],
  '3-5-2': [g, ...back3, S('RM', 0.42, 0.88), S('CM', 0.44, 0.3), S('DM', 0.32, 0), S('CM', 0.44, -0.3), S('LM', 0.42, -0.88), S('ST', 0.96, 0.2), S('ST', 0.96, -0.2)],
  '3-4-3': [g, ...back3, S('RM', 0.44, 0.86), S('CM', 0.4, 0.22), S('CM', 0.4, -0.22), S('LM', 0.44, -0.86), S('RW', 0.88, 0.6), S('LW', 0.88, -0.6), S('ST', 1, 0)],
  '5-3-2': [g, ...back5, S('CM', 0.42, 0.34), S('DM', 0.32, 0), S('CM', 0.42, -0.34), S('ST', 0.96, 0.2), S('ST', 0.96, -0.2)],
  '4-3-1-2': [g, ...back4, S('CM', 0.42, 0.4), S('DM', 0.3, 0), S('CM', 0.42, -0.4), S('AM', 0.72, 0), S('ST', 0.98, 0.24), S('ST', 0.98, -0.24)],
  // small-sided
  '5': [g, S('CB', 0.1, 0), S('RM', 0.5, 0.65), S('LM', 0.5, -0.65), S('ST', 0.95, 0)],
  '4': [g, S('CB', 0.1, 0.1), S('CM', 0.55, 0.55), S('ST', 0.9, -0.3)], '1k': [g, S('ST', 0.6, 0)],
  '3': [S('CB', 0.05, 0), S('RM', 0.6, 0.6), S('LM', 0.75, -0.55)], '2': [S('CB', 0.15, 0.3), S('ST', 0.8, -0.3)], '1': [S('ST', 0.5, 0)],
};
export const FORMATION_LIST = ['4-3-3', '4-2-3-1', '4-4-2', '4-1-4-1', '4-3-1-2', '3-5-2', '3-4-3', '5-3-2'];
/** how well a player trained in `have` plays in `slot` (1 = natural) */
const FAM: Record<Pos, Partial<Record<Pos, number>>> = {
  GK: {}, CB: { DM: 0.88, RB: 0.86, LB: 0.86 }, LB: { LM: 0.92, CB: 0.86, RB: 0.88, LW: 0.84, DM: 0.82 }, RB: { RM: 0.92, CB: 0.86, LB: 0.88, RW: 0.84, DM: 0.82 }, DM: { CM: 0.95, CB: 0.88, AM: 0.84 }, CM: { DM: 0.95, AM: 0.94, RM: 0.86, LM: 0.86 }, AM: { CM: 0.93, LW: 0.93, RW: 0.93, ST: 0.9, LM: 0.9, RM: 0.9 },
  LM: { LW: 0.97, LB: 0.88, RM: 0.93, CM: 0.88, AM: 0.9 }, RM: { RW: 0.97, RB: 0.88, LM: 0.93, CM: 0.88, AM: 0.9 }, LW: { LM: 0.96, RW: 0.95, AM: 0.93, ST: 0.92, RM: 0.9 }, RW: { RM: 0.96, LW: 0.95, AM: 0.93, ST: 0.92, LM: 0.9 }, ST: { LW: 0.9, RW: 0.9, AM: 0.89 },
};
export const familiarity = (have: Pos, slot: Pos) => (have === slot ? 1 : have === 'GK' || slot === 'GK' ? 0.25 : FAM[have][slot] ?? 0.76);
/** best line-up for a formation from anything with a position, a rating and a fitness */
export function pickXI<T extends { pos: Pos; ovr: number }>(squad: T[], formation: string, score: (p: T) => number = (p) => p.ovr): { xi: T[]; bench: T[] } {
  const slots = FORMATIONS[formation], left = squad.slice(), xi: (T | undefined)[] = new Array(slots.length); const pairs: [number, number, T][] = [];
  slots.forEach((s, i) => left.forEach((p) => pairs.push([score(p) * familiarity(p.pos, s.pos) + (s.pos === p.pos ? 1.5 : 0), i, p]))); pairs.sort((a, b) => b[0] - a[0]); const used = new Set<T>();
  for (const [, i, p] of pairs) if (!xi[i] && !used.has(p)) { xi[i] = p; used.add(p); }
  // hill-climb: swap pairs while it helps
  const v = (p: T, i: number) => score(p) * familiarity(p.pos, slots[i].pos); for (let k = 0; k < 3; k++) for (let i = 1; i < slots.length; i++) for (let j = i + 1; j < slots.length; j++) { const a = xi[i]!, b = xi[j]!; if (a && b && v(b, i) + v(a, j) > v(a, i) + v(b, j) + 0.01) { xi[i] = b; xi[j] = a; } }
  const rest = left.filter((p) => !used.has(p)).sort((a, b) => score(b) - score(a)), bench: T[] = []; const gk = rest.find((p) => p.pos === 'GK'); if (gk) bench.push(gk); for (const p of rest) if (bench.length < 9 && p !== gk && p.pos !== 'GK') bench.push(p); return { xi: xi as T[], bench };
}
