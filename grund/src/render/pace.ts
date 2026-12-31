/** what the pace keeper may change: share of the pixels that is drawn, effects left out, and the level as a whole */
export interface Paced { dynamic: number; lean: number; resize(): void; /** go to a simpler level; false when there is none, or the player chose this one */ simpler(): boolean }
const STEPS = [0.55, 0.65, 0.77, 0.88, 1];
/** Keeps the picture smooth. Too slow: fewer pixels first, then fewer effects, then a simpler level. After a calm stretch it tries for more, rarer each time that fails. */
export class Pace {
  avg = 16.7; /** time per picture this screen allows: 33 ms where the system saves power by drawing only every second one */ base = 16.7;
  private dev = 0; private since = 0; private wait = 9000; private trial = false; private slow = 0;
  /** forget the last seconds, because something about the picture has changed */
  rest(all = false) { this.avg = this.base + 0.8; this.since = 0; if (all) this.slow = 0; }
  tick(ms: number, e: Paced) {
    this.dev += (Math.abs(ms - this.avg) - this.dev) * 0.05; this.avg += (ms - this.avg) * 0.05; this.since += ms; this.slow = ms > 42 ? this.slow + 1 : Math.max(0, this.slow - 2);
    if (this.base > 20 && this.avg < 18) this.base = 16.7;
    if (this.slow > 36) { this.slow = 0; if (e.simpler()) { this.rest(true); return; } }
    const i = STEPS.findIndex((s) => s >= e.dynamic - 0.01), go = (n: number) => { e.dynamic = STEPS[n]; this.rest(); e.resize(); }, b = this.base;
    if (this.avg > b * 1.23 && this.since > 1600) {
      if (this.trial && this.since < 6000) this.wait = Math.min(180000, this.wait * 2); this.trial = false;
      if (i > 0) go(i - 1); else if (e.lean < 2 && this.avg > b * 1.44) { e.lean++; this.rest(); }
      // still exactly every second picture with next to nothing left to draw: that is the screen, not the machine
      else if (b < 20 && e.lean === 2 && this.dev < 1.5 && Math.abs(this.avg - 33.4) < 1.3) { this.base = 33.4; e.lean = 0; go(STEPS.length - 1); }
      else if (this.since > 4000) { if (this.avg > b * 1.55 && e.simpler()) this.rest(true); else this.since = 0; }
    } else if (this.avg < b * 1.055 && this.since > this.wait) { this.trial = true; if (e.lean) { e.lean--; this.since = 0; } else if (i < STEPS.length - 1) go(i + 1); else this.since = 0; }
  }
}
