// How sharp and how rich the picture may be: whatever this machine draws sixty times a second.
//
// A ladder of settings, best first: fewer pixels down to one per point of the screen, then without
// the glow, then without the fine relief of the surfaces, and fewer pixels again last. Frames are
// judged a second and a half at a time, and two things keep it calm:
// - a rung that proved too slow is not tried again for a good while (each change is a hitch itself);
// - if stepping all the way down to one pixel per point does not make frames come sooner, drawing
//   was not what held them up. Phones in low-power mode show thirty a second whatever they draw.
//   Then the better picture comes back, and stays.

export interface Rung {
  dpr: number;
  glow: boolean;
  relief: boolean;
}

const WINDOW = 90;
const EVERY = 0.25;

export class Pace {
  private at: number;
  private readonly rungs: Rung[] = [];
  private sum = 0;
  private frames = 0;
  /** the best rung that may be tried now, and when to forget that */
  private best = 0;
  private retry = Infinity;
  private patience = 60;
  /** the rung last stepped up to */
  private tried = -1;
  /** where the present way down began, and how long frames took there */
  private top: { at: number; avg: number } | null = null;
  /** what this screen takes at best, once stepping down proved no help */
  private cap = 0;

  /** From `max` pixels per point downwards, starting at `start`. */
  constructor(start: number, max: number) {
    for (let d = max; d > 1; d -= EVERY) this.rungs.push({ dpr: d, glow: true, relief: true });
    this.rungs.push({ dpr: 1, glow: true, relief: true }, { dpr: 1, glow: false, relief: true }, { dpr: 1, glow: false, relief: false }, { dpr: 0.75, glow: false, relief: false });
    this.at = this.rungs.findIndex((r) => r.dpr <= Math.max(start, 1));
  }

  get now(): Rung {
    return this.rungs[this.at];
  }

  /**
   * One more frame, `dt` seconds long, at `time`. `settled`: everything has been loaded, so a slow
   * frame is the picture's own doing. Returns the new settings when they change.
   */
  frame(dt: number, time: number, settled: boolean): Rung | null {
    this.sum += dt;
    if (++this.frames < WINDOW) return null;
    const avg = this.sum / this.frames;
    this.sum = 0;
    this.frames = 0;

    if (time > this.retry) {
      this.best = 0;
      this.retry = Infinity;
    }
    if (avg < this.cap * 0.85) this.cap = 0;
    if (this.top && avg < this.top.avg * 0.93) this.top = null; // it helps: fewer pixels, quicker frames

    const rung = this.rungs[this.at];
    const last = this.at === this.rungs.length - 1;
    // below one pixel per point it costs the look: put up with forty frames a second first
    const slow = avg > (rung.dpr > 1 ? 1 / 53 : 1 / 40) && avg > this.cap * 1.15;
    if (slow && this.top && (last || (rung.dpr <= 1 && this.rungs[this.top.at].dpr > 1))) {
      // all the way down and no quicker: back up, and take this pace for what the screen gives
      const { at } = this.top;
      this.top = null;
      this.cap = avg;
      this.best = 0;
      this.retry = Infinity;
      return this.go(at);
    }
    // (while things are still loading only the pixels give way, and nothing is held against them)
    if (slow && !last && (settled || rung.dpr > 1)) {
      this.top ??= { at: this.at, avg };
      if (settled) {
        // a rung we had just stepped up to: wait longer before trying it again
        if (this.tried === this.at) this.patience = Math.min(this.patience * 2, 900);
        this.best = this.at + 1;
        this.retry = time + this.patience;
      }
      return this.go(this.at + 1);
    }
    if (settled && avg < 1 / 58 && this.at > this.best) {
      this.top = null;
      this.tried = this.at - 1;
      return this.go(this.at - 1);
    }
    return null;
  }

  private go(i: number): Rung {
    this.at = Math.min(Math.max(i, 0), this.rungs.length - 1);
    return this.rungs[this.at];
  }
}
