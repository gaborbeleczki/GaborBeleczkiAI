import type { V3 } from '../core/math.ts';
import type { SolidSet } from './solids.ts';
export type Pos = 'GK' | 'CB' | 'LB' | 'RB' | 'DM' | 'CM' | 'AM' | 'LM' | 'RM' | 'LW' | 'RW' | 'ST';
export const ATTRS = ['pac', 'acc', 'fin', 'pow', 'pas', 'lng', 'dri', 'ctl', 'tac', 'mrk', 'hea', 'str', 'sta', 'agg', 'cur', 'ref', 'han', 'pos'] as const;
export type AttrKey = (typeof ATTRS)[number];
export type Attrs = Record<AttrKey, number>;
export interface PlayerDef { id: number; name: string; short: string; num: number; pos: Pos; foot: 'L' | 'R' | 'B'; height: number; ovr: number; a: Attrs; look: { skin: number; hair: string; hairColor: string; beard: number }; /** 0..1 condition at kick-off */ fit?: number; morale?: number }
/** every slider runs 0..1 except mentality (-2..2) */
export interface Tactics { formation: string; mentality: number; press: number; line: number; width: number; tempo: number }
export const defaultTactics = (formation = '4-3-3'): Tactics => ({ formation, mentality: 0, press: 0.5, line: 0.5, width: 0.5, tempo: 0.5 });
export interface TeamDef { id: string; name: string; code: string; xi: PlayerDef[]; bench: PlayerDef[]; tac: Tactics; captain?: number; /** 0..1 how comfortable: home advantage, morale */ boost?: number }
export interface PitchCfg { L: number; W: number; goalHalfW: number; goalH: number; goalDepth: number; walls: boolean; /** scales the box: 1 on a full pitch */ box: number }
export const FULL_PITCH: PitchCfg = { L: 105, W: 68, goalHalfW: 3.66, goalH: 2.44, goalDepth: 2, walls: false, box: 1 };
export interface MatchCfg {
  seed: number; teams: [TeamDef, TeamDef]; pitch: PitchCfg; surface: string; wind: V3; /** real seconds per half */ halfSec: number;
  offside: boolean; fouls: boolean; keepers: boolean; /** 0 easy .. 3 legend: how sharp the side playing against the human is */ difficulty: number; human: 0 | 1 | -1; /** stay on one player all match */ lockId?: number; /** street rules: first to n goals */ firstTo?: number; extraTime?: boolean; penalties?: boolean; subs: number; /** open world: no rules, no clock, just a player, a ball and a city */ free?: boolean; solids?: SolidSet; /** nothing but a shoot-out */ pensOnly?: boolean;
}
export type ActKind = 'pass' | 'shot' | 'drive' | 'cross' | 'header' | 'volley' | 'poke' | 'slide' | 'throwin' | 'dive' | 'gkcatch' | 'gkhold' | 'gkthrow' | 'gkroll' | 'punt' | 'gkup' | 'fall' | 'getup' | 'chest' | 'thigh' | 'celebrate' | 'despair' | 'skill';
export interface KickSpec { kind: 'pass' | 'through' | 'lob' | 'cross' | 'shot' | 'clear' | 'throw'; to?: P; x: number; z: number; y: number; power: number; side: number; low?: boolean; first?: boolean; /** how likely the passer thought it was to arrive */ pr?: number; /** a wall to clear: distance to it and the height the ball must have there */ over?: { d: number; h: number } }
export interface Act { k: ActKind; t: number; hit: number; dur: number; done: boolean; foot: 'L' | 'R'; spec?: KickSpec; dx: number; dz: number; y: number; v: number; clip?: string; /** kicks: played on the run, and where the ball was struck */ run?: boolean; px?: number; py?: number; pz?: number; /** headers: where the ball will be, and how far ahead of him that is */ mx?: number; mz?: number; ahead?: number }
/** where the ball lies when it is kicked, seen from the hips: metres towards the target and out to the side of the kicking foot. In recorded kicks the hips always pass beside the ball, further out the harder the strike */
export const spot = (k: ActKind, foot: 'L' | 'R', dx: number, dz: number): [number, number] => { const f = k === 'pass' ? 0.31 : 0.25, l = (k === 'pass' ? 0.33 : 0.52) * (foot === 'L' ? 1 : -1); return [dx * f + dz * l, dz * f - dx * l]; };
/** seen from his hips in metres, for a player of 1.82 m: ball ahead of him when he heads it, and the hands when a throw-in leaves them (to the side, up, ahead) */
/** where a referee with a card stands, seen from the booked player, and the way that player turns for him */
export const REF = { x: 1.25, z: 0.6 }, REFSIDE = Math.atan2(1.25, 0.6);
export const AHEAD = 0.62, /** a flick-on: nearly above him */ OVER = 0.05, THROW = [0, 1.9, 0.6];
/** how a keeper gives the ball back: where it leaves hand or foot (to that side, up, ahead), after how many seconds, and how long it all takes. DROP: seconds the ball falls before a drop kick */
export const GIVE: Partial<Record<ActKind, number[]>> = { gkroll: [0.16, 0.4, 0.71, 0.42, 1.05], gkthrow: [0.26, 2.03, 0.39, 0.49, 1.15], punt: [0.07, 0.56, 0.92, 0.64, 1.35] }, DROP = 0.3;
/** a ball in the air and how he gets to it: when, where, and how far he has to jump */
export interface Meet extends V3 { t: number; lift: number }
export interface PStat { goals: number; assists: number; shots: number; onT: number; xg: number; pass: number; passOk: number; tackles: number; inter: number; saves: number; fouls: number; dist: number; touches: number; keyPass: number; dribbles: number }
export const pstat = (): PStat => ({ goals: 0, assists: 0, shots: 0, onT: 0, xg: 0, pass: 0, passOk: 0, tackles: 0, inter: 0, saves: 0, fouls: 0, dist: 0, touches: 0, keyPass: 0, dribbles: 0 });
export class P {
  i: number; team: 0 | 1; def: PlayerDef; slot: number; gk: boolean; x = 0; z = 0; y = 0; vx = 0; vz = 0; h = 0; ax = 0; az = 0;
  tx = 0; tz = 0; tv = 0.6; face: number | null = null; st = 1; act: Act | null = null; cool = 0; stun = 0; think = 0; run: { t: number; x: number; z: number } | null = null; mark: P | null = null; /** which of the places around the man on the ball he offers himself in */ opt = -1;
  yellow = 0; off = false; /** seconds since he was sent off, while he is still on his way out */ leave = 0; vmax = 8; s: PStat = pstat(); /** seconds since this player last had the ball at his feet */ hold = 0; press = 9; it = 9; ix = 0; iz = 0; iy = 0; sprint = false;
  /** dribbling: seconds until he touches the ball again, with which foot (0 left, 1 right) and whether that foot has to hurry; the last touch: how long ago, which foot */ nextTouch = 0; tf = 0; rush = false; since = 9; lf = 0; /** the same, less the moment the boot is early because the ball lies closer */ due = 0;
  /** his legs, left foot then right foot: seconds until the boot is where it meets a ball in front of him, how far ahead of the hips and how far to the left that is (metres). A view that shows him keeps it true (`seen`: seconds since it last did), otherwise a clock of his own runs */ step = new Float32Array(6).fill(99); seen = 9; /** how fast the way he wants to go is turning (radians per second) */ bend = 0; way = 0; /** the way he wanted to go when he last planned a touch */ aim = 0; /** heading his body shows, which follows `h` a moment later, and how fast it turns */ hv = 9; hw = 0; /** where the legs want to go: velocity, distance left, facing */ ux = 0; uz = 0; rem = 99; want = 0; /** how much of a hurry he is in: 0 keeps his place in the team, 1 gives everything */ haste = 1; /** the place he keeps, and how fast it moves: a man without hurry does not jump after every new thought; where he was a moment ago */ cx = 0; cz = 0; cu = 0; cw = 0; px = 0; pz = 0; wob = 0; /** stepped into the goal through its mouth */ net = false; /** where a person wants to take the ball that is on its way */ stick: { x: number; z: number; v: number } | null = null; /** steered by a person right now */ manual = false; /** the kick he has made up his mind about at a restart */ pend: KickSpec | null = null; /** stands in the wall */ wall = false; /** who wore this shirt before a substitution */ hist: { def: PlayerDef; s: PStat }[] | null = null; /** a keeper's guess at a penalty, and the penalty it was made for */ /** where arms, legs, trunk and head really are, 7 numbers each (from, to, radius); only filled when a view can tell */ limbs: Float32Array | null = null; /** shove received since the view last looked */ jx = 0; jz = 0; guess: number | undefined = undefined; guessT: unknown = null;
  constructor(i: number, team: 0 | 1, def: PlayerDef, slot: number) { this.i = i; this.team = team; this.def = def; this.slot = slot; this.gk = slot === 0; this.st = def.fit ?? 1; this.tune(); }
  tune() { this.vmax = (6.75 + 3.0 * (this.def.a.pac / 100)) * (0.88 + 0.12 * Math.min(1, this.st * 1.25)); }
  a(k: AttrKey) { return (this.def.a[k] / 100) * (0.9 + 0.1 * Math.min(1, this.st * 1.4)); }
  get speed() { return Math.sqrt(this.vx * this.vx + this.vz * this.vz); }
}
export type EvType = 'goal' | 'shot' | 'save' | 'post' | 'miss' | 'foul' | 'yellow' | 'red' | 'corner' | 'offside' | 'kick' | 'bounce' | 'net' | 'wall' | 'whistle' | 'cut' | 'half' | 'full' | 'sub' | 'tackle' | 'throw' | 'goalkick' | 'freekick' | 'penalty' | 'kickoff' | 'catch' | 'header' | 'touch' | 'inter' | 'chance' | 'block' | 'extra' | 'shootout';
export interface Ev { t: EvType; min: number; team: 0 | 1; p?: P; p2?: P; v?: number; x?: number; z?: number; own?: boolean }
export interface Input { mx: number; mz: number; sprint: boolean; close: boolean; pass: boolean; shoot: boolean; lob: boolean; through: boolean; tackle: boolean; slide: boolean; sw: boolean; skill: boolean; press: boolean }
export const emptyInput = (): Input => ({ mx: 0, mz: 0, sprint: false, close: false, pass: false, shoot: false, lob: false, through: false, tackle: false, slide: false, sw: false, skill: false, press: false });
