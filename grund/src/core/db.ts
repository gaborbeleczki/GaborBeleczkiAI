import { ATTRS, type Attrs, type PlayerDef, type Pos } from '../sim/types.ts';
export interface Season { apps: number; goals: number; assists: number; min: number; yellow: number; red: number; cs: number; allApps: number; allGoals: number; allAssists: number; xg?: number; xa?: number }
export interface DbPlayer { idx: number; id: number; name: string; short: string; nat: number; birth: string; pos: Pos; foot: 'L' | 'R' | 'B'; height: number; value: number; ovr: number; pot: number; a: Attrs; real: Season; look: PlayerDef['look']; num: number; caps: number; intGoals: number; fict: boolean }
export interface Club { id: number; name: string; code: string; lg: string; kit: string[]; city: string; sq: number[]; st: string; cap: number }
export interface League { id: string; name: string; country: string; iso: string; fx: [number, string, number, number, number, number][]; real?: [number, number][] }
export interface Nation { id: string; name: string; hu: string; code: string; iso: string; kit: string[]; sq: number[] }
export interface DB { season: string; nats: [string, string][]; leagues: League[]; clubs: Club[]; nations: Nation[]; players: DbPlayer[]; clubById: Map<number, Club>; leagueById: Map<string, League>; clubsOf: Map<string, Club[]> }
export function parseDb(j: any): DB {
  const players: DbPlayer[] = j.players.map((p: any[], idx: number) => { const a = {} as Attrs; ATTRS.forEach((k, i) => (a[k] = p[11][i])); const s = p[12]; return { idx, id: p[0], name: p[1], short: p[2], nat: p[3], birth: p[4], pos: p[5] === 'SS' ? 'AM' : p[5], foot: p[6], height: p[7] / 100, value: p[8] * 1000, ovr: p[9], pot: p[10], a, real: { apps: s[0], goals: s[1], assists: s[2], min: s[3], yellow: s[4], red: s[5], cs: s[6], allApps: s[7], allGoals: s[8], allAssists: s[9], xg: s[10], xa: s[11] }, look: { skin: p[13][0], hair: p[13][1], hairColor: p[13][2], beard: p[13][3] }, num: p[14], caps: p[15], intGoals: p[16], fict: !!p[17] }; });
  const clubs: Club[] = j.clubs, leagues: League[] = j.leagues, clubsOf = new Map<string, Club[]>(); for (const l of leagues) clubsOf.set(l.id, clubs.filter((c) => c.lg === l.id));
  return { season: j.season, nats: j.nats, leagues, clubs, nations: j.nations, players, clubById: new Map(clubs.map((c) => [c.id, c])), leagueById: new Map(leagues.map((l) => [l.id, l])), clubsOf };
}
export const toDef = (p: DbPlayer, o: Partial<PlayerDef> = {}): PlayerDef => ({ id: p.id, name: p.name, short: p.short, num: p.num, pos: p.pos, foot: p.foot, height: p.height, ovr: p.ovr, a: p.a, look: p.look, ...o });
export const ageOf = (birth: string, date: string) => { const b = birth.split('-').map(Number), d = date.split('-').map(Number); return d[0] - b[0] - (d[1] < b[1] || (d[1] === b[1] && d[2] < b[2]) ? 1 : 0); };
