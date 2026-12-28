import { xgModel, xgShots, type XgShot } from '../../../content/xg-shots.ts';

// Matchday Lab on the side-quest wall: six chances from the 2022 World Cup final, everyone where
// StatsBomb's freeze frame put them. The visitor has the ball: shoot (and pick a corner) or pass
// to a team-mate, and a pocket expected-goals model prices every option before the kick. The ball
// then flies, the keeper dives, and the result is drawn from that chance. At full time: the goals,
// the expected goals, and how good the decisions were against the best option on the pitch.

const PAL = { stands: '#06110b', turf: '#0d3b24', turf2: '#0f4329', chalk: 'rgba(238,244,234,0.86)', blue: '#2f9ae8', coral: '#f2602f', lime: '#c8ff2e', ink: '#eef4ea' };
const PW = 720;
const PH = 322;
const K = 8.4; // pixels per yard
const OX = (PW - 80 * K) / 2;
const OY = 40;
/** StatsBomb pitch (120 x 80 yd, attacking towards x = 120) to the canvas, the goal at the top */
const P = (x: number, y: number): [number, number] => [OX + y * K, OY + (120 - x) * K];
/** and back */
const Q = (px: number, py: number): [number, number] => [120 - (py - OY) / K, (px - OX) / K];

type Player = [number, number, number, number];
type Option = { kind: 'shot'; aim: number; p: number; label: string } | { kind: 'pass'; to: Player; pass: number; shot: number; aim: number; p: number; label: string };
type Result = 'Goal' | 'Saved' | 'Blocked' | 'Wide' | 'Intercepted';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const sig = (z: number) => 1 / (1 + Math.exp(-z));
const f2 = (p: number) => p.toFixed(2);
const REAL: Record<string, string> = { Goal: 'went in', Saved: 'was saved', Blocked: 'was blocked', 'Off T': 'went off target' };

/** Is (px, py) inside the triangle a-b-c? */
function inTri(px: number, py: number, ax: number, ay: number, bx: number, by: number, cx: number, cy: number): boolean {
  const d1 = (px - bx) * (ay - by) - (ax - bx) * (py - by);
  const d2 = (px - cx) * (by - cy) - (bx - cx) * (py - cy);
  const d3 = (px - ax) * (cy - ay) - (cx - ax) * (py - ay);
  const neg = d1 < 0 || d2 < 0 || d3 < 0;
  const pos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(neg && pos);
}

/** A pocket xG model: distance, the angle the posts make, bodies in the cone, the keeper's place.
 *  Hand-fitted to sensible anchors; the lab's full model (gradient boosting on the freeze frame) is
 *  what the reveal quotes for the real shot. */
export function pocketXg(x: number, y: number, opps: Player[], head = false): { p: number; blockers: number } {
  const dist = Math.hypot(120 - x, 40 - y);
  const ang = Math.abs(Math.atan2(44 - y, 120 - x) - Math.atan2(36 - y, 120 - x));
  let blockers = 0;
  let keeperIn = false;
  for (const [ox, oy, , gk] of opps) {
    if (!inTri(ox, oy, x, y, 120, 35.6, 120, 44.4)) continue;
    if (gk) keeperIn = true;
    else blockers++;
  }
  const z = -0.2 - 0.1255 * dist + 0.5 * ang - 0.75 * Math.min(blockers, 3) + (keeperIn ? 0 : 1.1) - (head ? 0.9 : 0);
  return { p: clamp(sig(z), 0.005, 0.9), blockers };
}

/** Where the keeper covers on the goal line, seen from the ball. */
function keeperLine(x: number, y: number, opps: Player[]): number {
  const k = opps.find((o) => o[3]);
  if (!k || k[0] <= x) return 40;
  const t = (120 - x) / (k[0] - x);
  return clamp(y + t * (k[1] - y), 34, 46);
}

/** The chance of a goal for a shot from (x, y) aimed at aimY on the goal line. */
function shotP(x: number, y: number, aimY: number, opps: Player[]): number {
  const base = pocketXg(x, y, opps).p;
  const gap = Math.abs(aimY - keeperLine(x, y, opps));
  let f = 0.72 + 0.13 * Math.min(gap, 4.5);
  if (Math.abs(aimY - 40) > 3.2) f *= 0.8; // tight to a post: more go wide
  return clamp(base * f, 0.005, 0.92);
}

function bestAim(x: number, y: number, opps: Player[]): { aim: number; p: number } {
  let best = { aim: 40, p: 0 };
  for (let a = 36.4; a <= 43.61; a += 0.2) {
    const p = shotP(x, y, a, opps);
    if (p > best.p) best = { aim: a, p };
  }
  return best;
}

/** The chance a pass arrives: shorter is safer, a defender near its line is a risk. */
function passP(fx: number, fy: number, tx: number, ty: number, opps: Player[]): number {
  const len = Math.hypot(tx - fx, ty - fy);
  let inter = 0;
  for (const [ox, oy, , gk] of opps) {
    const t = ((ox - fx) * (tx - fx) + (oy - fy) * (ty - fy)) / (len * len || 1);
    if (t < 0.08 || t > 0.96) continue;
    const d = Math.hypot(ox - (fx + t * (tx - fx)), oy - (fy + t * (ty - fy)));
    if (d < (gk ? 1.4 : 1.9)) inter++;
  }
  const pressed = opps.some(([ox, oy, , gk]) => !gk && Math.hypot(ox - tx, oy - ty) < 2.2);
  return clamp(sig(3.0 - 0.06 * len - 1.5 * inter - (pressed ? 0.6 : 0)), 0.03, 0.97);
}

function where(x: number, y: number): string {
  const depth = x >= 114 ? 'in the six-yard box' : x >= 102 ? 'in the box' : 'outside the box';
  const side = y < 30 ? 'on the left' : y > 50 ? 'on the right' : 'in the middle';
  return `${depth}, ${side}`;
}

/** A small seeded random source, so a capture run plays the same match. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface XgEvents {
  /** all six played */
  onDone(goodGame: boolean): void;
  /** closed: the keyboard goes back to the room */
  onClose(): void;
  announce(text: string): void;
  /** a fixed seed (capture runs), otherwise the clock */
  seed?: number;
  reduceMotion?: boolean;
}

interface Played {
  you: Option;
  best: number;
  result: Result;
}

interface Fx {
  ball: [number, number];
  keeper?: [number, number];
  trail: [number, number][];
  net: boolean;
}

export class XgGame {
  private readonly root = document.createElement('div');
  private readonly canvas: HTMLCanvasElement;
  private readonly opts: HTMLElement;
  private i = 0;
  private played: Played[] = [];
  private options: Option[] = [];
  private best = 0;
  private hover: Option | null = null;
  private phase: 'pick' | 'kick' | 'reveal' | 'final' = 'pick';
  private heat = false;
  private anim = 0;
  private readonly random: () => number;

  constructor(host: HTMLElement, private readonly events: XgEvents) {
    this.random = rng(events.seed ?? Date.now());
    this.root.className = 'xg';
    this.root.hidden = true;
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-labelledby', 'xg-title');
    this.root.innerHTML = `
      <div class="xg__card lit-glass">
        <header class="xg__bar">
          <b class="xg__logo">Matchday <span>Lab</span></b>
          <span class="xg__chips" aria-live="polite"></span>
          <span class="xg__count"></span>
          <button type="button" class="xg__close" data-x="close" aria-label="Close">×</button>
        </header>
        <div class="xg__body">
          <div class="xg__left">
            <canvas class="xg__pitch" width="${PW}" height="${PH}" role="img"></canvas>
            <p class="xg__legend"><i class="is-lime"></i>you <i class="is-blue"></i>team-mates <i class="is-coral"></i>defenders <i class="is-keeper"></i>keeper
              <label class="xg__heat"><input type="checkbox" data-x="heat" /> Show the model</label></p>
          </div>
          <div class="xg__right">
            <h2 id="xg-title" class="xg__title">Take the shot</h2>
            <p class="xg__meta"></p>
            <div class="xg__pick">
              <p class="xg__how">You have the ball. Click the goal to shoot, or a ringed team-mate to pass. Every option shows its chance of a goal before you kick.</p>
              <div class="xg__opts" role="group" aria-label="Your options"></div>
            </div>
            <div class="xg__reveal" hidden aria-live="polite">
              <p class="xg__result"></p>
              <div class="xg__nums">
                <span>Your option <b data-v="you"></b></span>
                <span>Best on the pitch <b data-v="best"></b></span>
                <span>The real shot <b data-v="real"></b></span>
              </div>
              <p class="xg__why"></p>
              <button type="button" class="xg__btn is-go xg__next" data-x="next">Next chance</button>
            </div>
            <footer class="xg__score"></footer>
          </div>
        </div>
      </div>`;
    host.appendChild(this.root);
    this.canvas = this.root.querySelector('canvas')!;
    this.opts = this.root.querySelector('.xg__opts')!;
    this.root.addEventListener('click', (e) => {
      const x = (e.target as HTMLElement).closest<HTMLElement>('[data-x]')?.dataset.x;
      if (x === 'close') this.close();
      else if (x === 'next') this.next();
      else if (x === 'again') this.restart();
      else if (x?.startsWith('opt:')) this.kick(this.options[Number(x.slice(4))]);
      else if (e.target === this.root) this.close();
    });
    this.root.addEventListener('change', (e) => {
      const t = e.target as HTMLInputElement;
      if (t.dataset.x !== 'heat') return;
      this.heat = t.checked;
      if (this.phase === 'pick') this.draw();
    });
    const optHover = (e: Event) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-x^="opt:"]');
      if (b && this.phase === 'pick') this.setHover(this.options[Number(b.dataset.x!.slice(4))]);
    };
    this.root.addEventListener('mouseover', optHover);
    this.root.addEventListener('focusin', optHover);
    this.canvas.addEventListener('pointermove', (e) => {
      if (this.phase !== 'pick') return;
      this.setHover(this.optionAt(e));
      this.canvas.style.cursor = this.hover ? 'pointer' : 'default';
    });
    this.canvas.addEventListener('pointerleave', () => this.setHover(null));
    this.canvas.addEventListener('click', (e) => {
      if (this.phase === 'pick') this.kick(this.optionAt(e) ?? undefined);
    });
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  open(): void {
    if (this.isOpen) return;
    this.root.hidden = false;
    this.restart();
  }

  close(): void {
    if (!this.isOpen) return;
    cancelAnimationFrame(this.anim);
    this.root.hidden = true;
    this.events.onClose();
  }

  /** For checks: where the game is. */
  debug(): { i: number; phase: string; options: number; goals: number; quality: number } {
    const t = this.totals();
    return { i: this.i, phase: this.phase, options: this.options.length, goals: t.goals, quality: t.quality };
  }

  private restart(): void {
    this.i = 0;
    this.played = [];
    const next = this.root.querySelector<HTMLButtonElement>('.xg__next')!;
    next.dataset.x = 'next';
    this.root.querySelector<HTMLElement>('.xg__legend')!.hidden = false;
    this.show();
  }

  private get shot(): XgShot {
    return xgShots[this.i];
  }

  private opponents(): Player[] {
    return this.shot.frame.filter((f) => !f[2]) as Player[];
  }

  /** Every option on the pitch now: three places in the goal, and the best-placed team-mates. */
  private build(): void {
    const s = this.shot;
    const opps = this.opponents();
    const shots: Option[] = [
      { kind: 'shot', aim: 36.9, p: shotP(s.x, s.y, 36.9, opps), label: 'Shoot · left corner' },
      { kind: 'shot', aim: 40, p: shotP(s.x, s.y, 40, opps), label: 'Shoot · down the middle' },
      { kind: 'shot', aim: 43.1, p: shotP(s.x, s.y, 43.1, opps), label: 'Shoot · right corner' },
    ];
    const passes: Option[] = (s.frame.filter((f) => f[2] && f[0] >= 88) as Player[])
      .map((to) => {
        const pass = passP(s.x, s.y, to[0], to[1], opps);
        const b = bestAim(to[0], to[1], opps);
        const shot = b.p * (opps.some(([ox, oy, , gk]) => !gk && Math.hypot(ox - to[0], oy - to[1]) < 2.2) ? 0.8 : 1);
        return { kind: 'pass' as const, to, pass, shot, aim: b.aim, p: pass * shot, label: `Pass · team-mate ${where(to[0], to[1])}` };
      })
      .sort((a, b) => b.p - a.p)
      .slice(0, 3);
    this.options = [...shots, ...passes];
    this.best = Math.max(bestAim(s.x, s.y, opps).p, ...passes.map((o) => o.p));
  }

  private show(): void {
    const s = this.shot;
    this.phase = 'pick';
    this.hover = null;
    this.build();
    this.root.querySelector('.xg__title')!.textContent = 'Take the shot';
    this.root.querySelector('.xg__count')!.textContent = `Chance ${this.i + 1} of ${xgShots.length}`;
    this.root.querySelector('.xg__meta')!.textContent = `${s.minute} · ${s.team} · you are where ${s.player} had the ball${s.head ? ' (it came in the air)' : ''}`;
    this.root.querySelector<HTMLElement>('.xg__pick')!.hidden = false;
    this.root.querySelector<HTMLElement>('.xg__reveal')!.hidden = true;
    this.root.querySelector<HTMLElement>('.xg__nums')!.hidden = false;
    this.opts.innerHTML = this.options
      .map((o, k) => `<button type="button" class="xg__opt${o.kind === 'pass' ? ' is-pass' : ''}" data-x="opt:${k}"><span>${o.label}</span><b>${f2(o.p)}</b></button>`)
      .join('');
    this.canvas.setAttribute('aria-label', `The attacking third: you have the ball ${where(s.x, s.y)}, with ${s.frame.filter((f) => f[2]).length} team-mates and ${s.frame.filter((f) => !f[2]).length} opponents around.`);
    this.score();
    this.draw();
    this.events.announce(`Chance ${this.i + 1} of ${xgShots.length}: ${s.minute}, ${s.team}. Shoot or pass.`);
  }

  private setHover(o: Option | null): void {
    if (o === this.hover) return;
    this.hover = o;
    [...this.opts.children].forEach((b, k) => b.classList.toggle('is-hover', this.options[k] === o));
    this.draw();
  }

  /** The option under the pointer: a ringed team-mate, or a place in the goal mouth. */
  private optionAt(e: MouseEvent): Option | null {
    const r = this.canvas.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * PW;
    const py = ((e.clientY - r.top) / r.height) * PH;
    for (const o of this.options) {
      if (o.kind !== 'pass') continue;
      const [tx, ty] = P(o.to[0], o.to[1]);
      if (Math.hypot(px - tx, py - ty) < 15) return o;
    }
    const [, gy] = P(120, 40);
    const y = Q(px, py)[1];
    if (py < gy + 22 && py > gy - 26 && y > 35 && y < 45) {
      const aim = clamp(y, 36.2, 43.8);
      const s = this.shot;
      return { kind: 'shot', aim, p: shotP(s.x, s.y, aim, this.opponents()), label: `Shoot at ${aim < 38.5 ? 'the left corner' : aim > 41.5 ? 'the right corner' : 'the middle'}` };
    }
    return null;
  }

  // ---------------------------------------------------------------- the kick

  private outcome(o: Option): Result {
    if (o.kind === 'pass' && this.random() >= o.pass) return 'Intercepted';
    const from: [number, number] = o.kind === 'pass' ? [o.to[0], o.to[1]] : [this.shot.x, this.shot.y];
    if (this.random() < (o.kind === 'pass' ? o.shot : o.p)) return 'Goal';
    const { blockers } = pocketXg(from[0], from[1], this.opponents());
    const r = this.random();
    if (blockers > 0 && r < 0.45) return 'Blocked';
    return Math.abs(o.aim - 40) > 3.2 && r < 0.75 ? 'Wide' : 'Saved';
  }

  private kick(o: Option | undefined): void {
    if (!o || this.phase !== 'pick') return;
    this.phase = 'kick';
    this.setHover(null);
    const result = this.outcome(o);
    this.played.push({ you: o, best: this.best, result });
    this.root.querySelector<HTMLElement>('.xg__pick')!.hidden = true;
    this.animate(o, result, () => this.reveal());
  }

  /** The ball's flight (the pass first), the keeper's dive, then the net. */
  private animate(o: Option, result: Result, done: () => void): void {
    const s = this.shot;
    const legs: [number, number][] = [[s.x, s.y]];
    if (o.kind === 'pass') legs.push(result === 'Intercepted' ? [s.x + (o.to[0] - s.x) * 0.55, s.y + (o.to[1] - s.y) * 0.55] : [o.to[0], o.to[1]]);
    if (result !== 'Intercepted') {
      const [fx, fy] = legs[legs.length - 1];
      if (result === 'Blocked') legs.push([fx + (120 - fx) * 0.3, fy + (o.aim - fy) * 0.3]);
      else if (result === 'Wide') legs.push([121.5, o.aim < 40 ? 34.6 : 45.4]);
      else legs.push([120.6, o.aim]);
    }
    const k = this.opponents().find((p) => p[3]);
    const dive = result === 'Saved' ? o.aim : result === 'Goal' ? 40 + (40 - o.aim) * 0.4 : (k?.[1] ?? 40);
    const total = this.events.reduceMotion ? 1 : 1300;
    const t0 = performance.now();
    const frame = (now: number) => {
      const t = clamp((now - t0) / total, 0, 1);
      const n = legs.length - 1;
      const seg = Math.min(n - 1, Math.floor(t * n));
      const u = t * n - seg;
      const a = legs[seg];
      const b = legs[seg + 1];
      const e = 1 - (1 - u) * (1 - u);
      const ball: [number, number] = [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e];
      const kt = clamp((t - (n - 1) / n) * n, 0, 1);
      this.draw({ ball, keeper: k ? [k[0] + 0.6 * kt, k[1] + (dive - k[1]) * kt] : undefined, trail: [...legs.slice(0, seg + 1), ball], net: t >= 1 && result === 'Goal' });
      if (t < 1) this.anim = requestAnimationFrame(frame);
      else done();
    };
    this.anim = requestAnimationFrame(frame);
  }

  private reveal(): void {
    this.phase = 'reveal';
    const s = this.shot;
    const last = this.played[this.played.length - 1];
    const q = last.you.p / (last.best || 1);
    const line: Record<Result, string> = {
      Goal: 'GOAL! ',
      Saved: 'Saved. ',
      Blocked: 'Blocked. ',
      Wide: 'Wide of the post. ',
      Intercepted: 'Intercepted: the pass never arrived. ',
    };
    const verdict = q >= 0.97 ? 'The best option on the pitch.' : q >= 0.85 ? 'A very good choice.' : q >= 0.6 ? 'A decent option; there was a better one.' : 'The model would have done something else.';
    const res = this.root.querySelector('.xg__result')!;
    res.textContent = `${line[last.result]}${verdict}`;
    res.classList.toggle('is-goal', last.result === 'Goal');
    const v = (k: string) => this.root.querySelector(`[data-v="${k}"]`)!;
    v('you').textContent = f2(last.you.p);
    v('best').textContent = f2(last.best);
    v('real').innerHTML = `${f2(s.model)} <small>StatsBomb ${f2(s.sb)}</small>`;
    const why = s.why.map((w) => w.charAt(0).toLowerCase() + w.slice(1));
    const list = why.length > 1 ? `${why.slice(0, -1).join(', ')} and ${why[why.length - 1]}` : why[0];
    this.root.querySelector('.xg__why')!.textContent = `In the final, ${s.player}’s shot ${REAL[s.outcome] ?? s.outcome}. The lab’s model gave it ${f2(s.model)}, leaning most on ${list}.`;
    this.root.querySelector<HTMLElement>('.xg__reveal')!.hidden = false;
    const next = this.root.querySelector<HTMLButtonElement>('.xg__next')!;
    next.textContent = this.i + 1 < xgShots.length ? 'Next chance' : 'Full time';
    this.score();
    this.events.announce(`${res.textContent} Your option ${f2(last.you.p)}, the best ${f2(last.best)}.`);
    next.focus({ preventScroll: true });
  }

  private next(): void {
    if (this.phase !== 'reveal') return;
    if (this.i + 1 < xgShots.length) {
      this.i++;
      this.show();
    } else this.final();
  }

  private totals(): { goals: number; xg: number; best: number; quality: number; streak: number; real: number } {
    let streak = 0;
    for (const p of this.played) streak = p.you.p / (p.best || 1) >= 0.9 ? streak + 1 : 0;
    const xg = this.played.reduce((a, p) => a + p.you.p, 0);
    const best = this.played.reduce((a, p) => a + p.best, 0);
    return {
      goals: this.played.filter((p) => p.result === 'Goal').length,
      xg,
      best,
      quality: best ? xg / best : 0,
      streak,
      real: xgShots.slice(0, this.played.length).filter((s) => s.outcome === 'Goal').length,
    };
  }

  private score(): void {
    const t = this.totals();
    this.root.querySelector('.xg__chips')!.innerHTML = this.played.length
      ? `<span>Goals <b>${t.goals}</b></span><span>xG <b>${f2(t.xg)}</b></span><span>Decisions <b>${Math.round(t.quality * 100)}%</b></span>${t.streak >= 2 ? `<span class="is-hot">On fire ×${t.streak}</span>` : ''}`
      : '';
    this.root.querySelector('.xg__score')!.textContent = this.played.length
      ? `You ${t.goals} – ${t.real} the final, after ${this.played.length} chance${this.played.length > 1 ? 's' : ''}.`
      : `The lab’s full model, on ${xgModel.shots.toLocaleString('en')} shots: log loss ${xgModel.logLoss}, StatsBomb ${xgModel.statsbomb}.`;
  }

  private final(): void {
    this.phase = 'final';
    const t = this.totals();
    const rank = t.quality >= 0.9 ? 'Head of recruitment' : t.quality >= 0.75 ? 'First-team analyst' : t.quality >= 0.6 ? 'Academy prospect' : 'Sunday league';
    this.root.querySelector('.xg__title')!.textContent = `Full time: ${rank}`;
    this.root.querySelector('.xg__count')!.textContent = 'Full time';
    this.root.querySelector('.xg__meta')!.textContent = `You ${t.goals} – ${t.real} the final, from the same six chances.`;
    const res = this.root.querySelector('.xg__result')!;
    res.textContent = `Your decisions were worth ${f2(t.xg)} expected goals; the best option every time, ${f2(t.best)}. That is ${Math.round(t.quality * 100)}%.`;
    res.classList.remove('is-goal');
    this.root.querySelector<HTMLElement>('.xg__nums')!.hidden = true;
    // the scoreboard needs no key, and the full model's numbers say more than the score twice
    this.root.querySelector<HTMLElement>('.xg__legend')!.hidden = true;
    this.root.querySelector('.xg__score')!.textContent = `The lab’s full model, on ${xgModel.shots.toLocaleString('en')} shots: log loss ${xgModel.logLoss}, StatsBomb ${xgModel.statsbomb}.`;
    this.root.querySelector('.xg__why')!.textContent = 'Goals are luck on top of decisions; expected goals keep the decisions. That is the idea behind the model, and Level 4 of Matchday Lab.';
    const next = this.root.querySelector<HTMLButtonElement>('.xg__next')!;
    next.textContent = 'Play again';
    next.dataset.x = 'again';
    this.drawFinal(t.goals, t.real, t.quality, rank);
    this.events.announce(`Full time. You ${t.goals}, the final ${t.real}. Decisions ${Math.round(t.quality * 100)} percent: ${rank}.`);
    this.events.onDone(t.quality >= 0.75);
  }

  // ---------------------------------------------------------------- drawing

  private pitch(g: CanvasRenderingContext2D): void {
    g.fillStyle = PAL.stands;
    g.fillRect(0, 0, PW, PH);
    for (let x = 120; x > 80; x -= 5) {
      const [, y0] = P(x, 0);
      g.fillStyle = (120 - x) % 10 ? PAL.turf2 : PAL.turf;
      g.fillRect(OX, y0, 80 * K, 5 * K);
    }
    g.strokeStyle = PAL.chalk;
    g.lineWidth = 2;
    const rect = (x0: number, y0: number, x1: number, y1: number) => {
      const [a, b] = P(x1, y0);
      const [c, d] = P(x0, y1);
      g.strokeRect(a, b, c - a, d - b);
    };
    const [l, t] = P(120, 0);
    g.beginPath();
    g.moveTo(l, PH);
    g.lineTo(l, t);
    g.lineTo(l + 80 * K, t);
    g.lineTo(l + 80 * K, PH);
    g.stroke();
    rect(102, 18, 120, 62);
    rect(114, 30, 120, 50);
    const [sx, sy] = P(108, 40);
    g.fillStyle = PAL.chalk;
    g.beginPath();
    g.arc(sx, sy, 2.6, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    const a = Math.acos(6 / 10);
    g.arc(sx, sy, 10 * K, Math.PI / 2 - a, Math.PI / 2 + a);
    g.stroke();
  }

  private goal(g: CanvasRenderingContext2D, net: boolean): void {
    const [g0, t] = P(120, 36);
    const [g1] = P(120, 44);
    g.fillStyle = net ? 'rgba(200,255,46,0.35)' : 'rgba(238,244,234,0.12)';
    g.fillRect(g0, t - 2.2 * K, g1 - g0, 2.2 * K);
    g.strokeStyle = PAL.chalk;
    g.lineWidth = 2;
    g.strokeRect(g0, t - 2.2 * K, g1 - g0, 2.2 * K);
    g.strokeStyle = 'rgba(238,244,234,0.25)';
    g.lineWidth = 1;
    for (let k = 1; k < 8; k++) {
      const x = g0 + ((g1 - g0) * k) / 8;
      g.beginPath();
      g.moveTo(x, t - 2.2 * K);
      g.lineTo(x + (net ? Math.sin(k * 1.7) * 3 : 0), t);
      g.stroke();
    }
  }

  /** The model's map: the chance of a goal from every spot, these defenders where they are. */
  private heatmap(g: CanvasRenderingContext2D): void {
    const opps = this.opponents();
    const step = 1.5;
    for (let x = 119; x > 88; x -= step) {
      for (let y = 18; y <= 62; y += step) {
        const p = pocketXg(x, y, opps).p;
        if (p < 0.03) continue;
        const [px, py] = P(x, y);
        g.fillStyle = `rgba(200,255,46,${clamp(p * 0.9, 0.04, 0.6).toFixed(3)})`;
        g.fillRect(px - (step * K) / 2, py - (step * K) / 2, step * K, step * K);
      }
    }
  }

  private label(g: CanvasRenderingContext2D, text: string, x: number, y: number, color: string): void {
    g.font = '700 14px ui-monospace, Menlo, monospace';
    const w = g.measureText(text).width + 16;
    const x0 = clamp(x - w / 2, 6, PW - w - 6);
    const y0 = clamp(y, 4, PH - 28);
    g.fillStyle = 'rgba(2,8,5,0.88)';
    g.fillRect(x0, y0, w, 24);
    g.fillStyle = color;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText(text, x0 + 8, y0 + 12);
  }

  private draw(fx?: Fx): void {
    const g = this.canvas.getContext('2d');
    if (!g) return;
    const s = this.shot;
    this.pitch(g);
    if (this.heat && !fx) this.heatmap(g);
    this.goal(g, !!fx?.net);
    const [bx, by] = P(s.x, s.y);
    const h = fx ? null : this.hover;
    if (h) {
      // what the hovered option means: the ball's way, and its price
      g.setLineDash([6, 6]);
      g.lineWidth = 2.5;
      g.strokeStyle = h.kind === 'pass' ? PAL.blue : PAL.lime;
      g.beginPath();
      g.moveTo(bx, by);
      if (h.kind === 'pass') g.lineTo(...P(h.to[0], h.to[1]));
      g.lineTo(...P(120, h.aim));
      g.stroke();
      g.setLineDash([]);
      if (h.kind === 'pass') {
        const [tx, ty] = P(h.to[0], h.to[1]);
        this.label(g, `pass ${Math.round(h.pass * 100)}% × shot ${f2(h.shot)} = ${f2(h.p)}`, tx, ty + 16, '#9fd3ff');
      } else {
        const [ax, ay] = P(120, h.aim);
        this.label(g, `xG ${f2(h.p)}`, ax, ay + 10, PAL.lime);
      }
    } else if (!fx) {
      // the shooting cone, as a hint
      const [p0x, p0y] = P(120, 36);
      const [p1x, p1y] = P(120, 44);
      g.fillStyle = 'rgba(200,255,46,0.1)';
      g.beginPath();
      g.moveTo(bx, by);
      g.lineTo(p0x, p0y);
      g.lineTo(p1x, p1y);
      g.closePath();
      g.fill();
    }
    // everyone in the freeze frame; the team-mates you can pass to wear a ring
    const targets = new Set(this.options.map((o) => (o.kind === 'pass' ? o.to : null)));
    for (const pl of s.frame as Player[]) {
      const [x, y, mate, gk] = pl;
      const [px, py] = fx?.keeper && gk ? P(fx.keeper[0], fx.keeper[1]) : P(x, y);
      if (py > PH + 10) continue;
      g.beginPath();
      g.arc(px, py, 8, 0, Math.PI * 2);
      g.fillStyle = mate ? PAL.blue : PAL.coral;
      g.fill();
      if (gk) {
        g.lineWidth = 3;
        g.strokeStyle = PAL.ink;
        g.stroke();
      }
      if (!fx && targets.has(pl)) {
        g.beginPath();
        g.arc(px, py, 12.5, 0, Math.PI * 2);
        g.lineWidth = h?.kind === 'pass' && h.to === pl ? 3 : 1.5;
        g.strokeStyle = 'rgba(159,211,255,0.9)';
        g.stroke();
      }
    }
    // you
    g.beginPath();
    g.arc(bx, by, 10, 0, Math.PI * 2);
    g.fillStyle = PAL.lime;
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = PAL.stands;
    g.stroke();
    if (fx) {
      // the ball in flight, and the way it came
      g.strokeStyle = 'rgba(238,244,234,0.55)';
      g.lineWidth = 2;
      g.setLineDash([4, 5]);
      g.beginPath();
      fx.trail.forEach(([x, y], k) => (k ? g.lineTo(...P(x, y)) : g.moveTo(...P(x, y))));
      g.stroke();
      g.setLineDash([]);
      const [qx, qy] = P(fx.ball[0], fx.ball[1]);
      g.beginPath();
      g.arc(qx, qy, 5.5, 0, Math.PI * 2);
      g.fillStyle = '#ffffff';
      g.fill();
      g.lineWidth = 1.5;
      g.strokeStyle = '#1d1d1f';
      g.stroke();
      if (fx.net) {
        g.font = '900 56px system-ui, sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillStyle = PAL.lime;
        g.fillText('GOAL!', PW / 2, PH / 2 + 14);
      }
    }
    // the minute, on the stadium board
    g.fillStyle = 'rgba(2,8,5,0.85)';
    g.fillRect(PW - 118, PH - 46, 104, 34);
    g.font = '700 18px ui-monospace, Menlo, monospace';
    g.fillStyle = PAL.lime;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(s.minute, PW - 66, PH - 29);
  }

  /** Full time: the scoreboard, and the decisions as a bar. */
  private drawFinal(goals: number, real: number, quality: number, rank: string): void {
    const g = this.canvas.getContext('2d');
    if (!g) return;
    this.pitch(g);
    g.fillStyle = 'rgba(2,8,5,0.8)';
    g.fillRect(0, 0, PW, PH);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = PAL.ink;
    g.font = '700 15px ui-monospace, Menlo, monospace';
    g.fillText('YOU', PW / 2 - 140, 70);
    g.fillText('THE FINAL', PW / 2 + 140, 70);
    g.font = '900 76px ui-monospace, Menlo, monospace';
    g.fillStyle = PAL.lime;
    g.fillText(String(goals), PW / 2 - 140, 128);
    g.fillStyle = PAL.ink;
    g.fillText('–', PW / 2, 128);
    g.fillText(String(real), PW / 2 + 140, 128);
    g.font = '700 14px ui-monospace, Menlo, monospace';
    g.fillText('DECISIONS AGAINST THE BEST OPTION ON THE PITCH', PW / 2, 196);
    g.fillStyle = 'rgba(238,244,234,0.14)';
    g.fillRect(110, 214, PW - 220, 22);
    g.fillStyle = PAL.lime;
    g.fillRect(110, 214, (PW - 220) * clamp(quality, 0, 1), 22);
    g.fillStyle = PAL.ink;
    g.font = '800 20px system-ui, sans-serif';
    g.fillText(`${Math.round(quality * 100)}% · ${rank}`, PW / 2, 268);
  }
}
