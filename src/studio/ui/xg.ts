import { xgModel, xgShots, type XgShot } from '../../../content/xg-shots.ts';

// "Beat the xG model": a small game from Matchday Lab, on the side-quest wall. Six chances from
// the 2022 World Cup final, drawn from the freeze frame; the visitor guesses the chance of a goal,
// then sees what the lab's model and StatsBomb said, and what happened. Scored like a forecaster
// (Brier: the squared miss, lower is better), the visitor against the model.

const PAL = { stands: '#06110b', turf: '#0d3b24', turf2: '#0f4329', chalk: 'rgba(238,244,234,0.86)', blue: '#2f9ae8', coral: '#f2602f', lime: '#c8ff2e' };
const PW = 720;
const PH = 322;
const K = 8.4; // pixels per yard
const OX = (PW - 80 * K) / 2;
const OY = 40;
/** StatsBomb pitch (120 x 80 yd, attacking to x = 120) to the canvas, the goal at the top */
const P = (x: number, y: number): [number, number] => [OX + y * K, OY + (120 - x) * K];

const OUTCOME: Record<string, string> = { Goal: 'Goal', Saved: 'Saved', Blocked: 'Blocked', 'Off T': 'Off target' };
const pct = (p: number) => `${Math.round(p * 100)}%`;
const brier = (p: number, goal: boolean) => (p - (goal ? 1 : 0)) ** 2;

export interface XgEvents {
  /** all six played: did the visitor beat the model? */
  onDone(beat: boolean): void;
  /** closed: the keyboard goes back to the room */
  onClose(): void;
  announce(text: string): void;
}

export class XgGame {
  private readonly root = document.createElement('div');
  private readonly canvas: HTMLCanvasElement;
  private readonly range: HTMLInputElement;
  private i = 0;
  private guesses: number[] = [];
  private revealed = false;

  constructor(host: HTMLElement, private readonly events: XgEvents) {
    this.root.className = 'xg';
    this.root.hidden = true;
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-labelledby', 'xg-title');
    this.root.innerHTML = `
      <div class="xg__card">
        <header class="xg__bar">
          <b class="xg__logo">Matchday <span>Lab</span></b>
          <span class="xg__count" aria-live="polite"></span>
          <button type="button" class="xg__close" data-x="close" aria-label="Close">×</button>
        </header>
        <div class="xg__body">
          <div class="xg__left">
            <canvas class="xg__pitch" width="${PW}" height="${PH}" role="img"></canvas>
            <p class="xg__legend"><i class="is-lime"></i>shooter <i class="is-blue"></i>team-mates <i class="is-coral"></i>defenders <i class="is-keeper"></i>keeper</p>
          </div>
          <div class="xg__right">
            <h2 id="xg-title" class="xg__title">Beat the xG model</h2>
            <p class="xg__meta"></p>
            <div class="xg__guess">
              <label for="xg-range">Your chance of a goal <output>20%</output></label>
              <input id="xg-range" type="range" min="0" max="100" step="1" value="20" />
              <button type="button" class="xg__btn is-go" data-x="lock">Lock it in</button>
            </div>
            <div class="xg__reveal" hidden aria-live="polite">
              <div class="xg__nums">
                <span>You <b data-v="you"></b></span>
                <span>The lab’s model <b data-v="model"></b></span>
                <span>StatsBomb <b data-v="sb"></b></span>
              </div>
              <p class="xg__result"></p>
              <p class="xg__why"></p>
              <button type="button" class="xg__btn is-go xg__next" data-x="next">Next shot</button>
            </div>
            <footer class="xg__score"></footer>
          </div>
        </div>
      </div>`;
    host.appendChild(this.root);
    this.canvas = this.root.querySelector('canvas')!;
    this.range = this.root.querySelector('input')!;
    const out = this.root.querySelector('output')!;
    this.range.addEventListener('input', () => (out.textContent = `${this.range.value}%`));
    this.root.addEventListener('click', (e) => {
      const x = (e.target as HTMLElement).closest<HTMLElement>('[data-x]')?.dataset.x;
      if (x === 'close') this.close();
      else if (x === 'lock') this.lock();
      else if (x === 'next') this.next();
      else if (x === 'again') this.restart();
      else if (e.target === this.root) this.close();
    });
    this.range.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.lock();
      }
    });
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  open(): void {
    if (this.isOpen) return;
    this.root.hidden = false;
    if (this.i >= xgShots.length) this.restart();
    else this.show();
    this.events.announce('Beat the xG model: six chances from the 2022 World Cup final. Guess the chance of a goal, then see what the model said.');
  }

  close(): void {
    if (!this.isOpen) return;
    this.root.hidden = true;
    this.events.onClose();
  }

  private restart(): void {
    this.i = 0;
    this.guesses = [];
    this.show();
  }

  private get shot(): XgShot {
    return xgShots[this.i];
  }

  private show(): void {
    const s = this.shot;
    this.revealed = false;
    const q = (sel: string) => this.root.querySelector<HTMLElement>(sel)!;
    q('.xg__count').textContent = `Shot ${this.i + 1} of ${xgShots.length}`;
    q('.xg__title').textContent = 'Beat the xG model';
    q('.xg__meta').textContent = `World Cup final 2022 · ${s.minute} · ${s.player}, ${s.team} · ${s.head ? 'header' : s.technique === 'Normal' ? 'shot' : s.technique.toLowerCase()}`;
    q('.xg__guess').hidden = false;
    q('.xg__reveal').hidden = true;
    q('.xg__legend').hidden = false;
    this.range.value = '20';
    q('output').textContent = '20%';
    this.score();
    this.draw(false);
    this.canvas.setAttribute('aria-label', this.describe(s));
    this.range.focus({ preventScroll: true });
  }

  /** The chance in words, for screen readers. */
  private describe(s: XgShot): string {
    const d = Math.hypot(120 - s.x, 40 - s.y);
    const side = s.y < 37 ? 'left of centre' : s.y > 43 ? 'right of centre' : 'central';
    const inCone = s.frame.filter((p) => !p[2] && !p[3] && this.inCone(s, p[0], p[1])).length;
    return `A shot from ${Math.round(d)} yards, ${side}, with ${inCone} defender${inCone === 1 ? '' : 's'} between the ball and the goal.`;
  }

  private inCone(s: XgShot, px: number, py: number): boolean {
    // inside the triangle from the ball to the two posts
    const t = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    const a = t(s.x, s.y, 120, 36, px, py);
    const b = t(120, 36, 120, 44, px, py);
    const c = t(120, 44, s.x, s.y, px, py);
    return (a >= 0 && b >= 0 && c >= 0) || (a <= 0 && b <= 0 && c <= 0);
  }

  private lock(): void {
    if (this.revealed) return;
    const s = this.shot;
    const you = Number(this.range.value) / 100;
    this.guesses[this.i] = you;
    this.revealed = true;
    const goal = s.outcome === 'Goal';
    const q = (sel: string) => this.root.querySelector<HTMLElement>(sel)!;
    q('[data-v="you"]').textContent = pct(you);
    q('[data-v="model"]').textContent = pct(s.model);
    q('[data-v="sb"]').textContent = pct(s.sb);
    const closer = Math.abs(you - (goal ? 1 : 0)) < Math.abs(s.model - (goal ? 1 : 0)) ? 'You were closer than the model.' : 'The model was closer.';
    q('.xg__result').innerHTML = `<b class="${goal ? 'is-goal' : ''}">${OUTCOME[s.outcome] ?? s.outcome}.</b> ${s.label}. ${closer}`;
    q('.xg__why').textContent = `What weighed most for the model: ${s.why.map((w) => w.toLowerCase()).join(', ')}.`;
    q('.xg__guess').hidden = true;
    q('.xg__reveal').hidden = false;
    const last = this.i === xgShots.length - 1;
    const btn = q('.xg__next');
    btn.textContent = last ? 'See the result' : 'Next shot';
    btn.dataset.x = 'next';
    this.score();
    this.draw(true);
    btn.focus({ preventScroll: true });
  }

  private next(): void {
    if (this.i < xgShots.length - 1) {
      this.i++;
      return this.show();
    }
    this.i = xgShots.length;
    this.final();
  }

  private totals(): { you: number; model: number; sb: number; n: number } {
    let you = 0;
    let model = 0;
    let sb = 0;
    let n = 0;
    xgShots.forEach((s, i) => {
      if (this.guesses[i] === undefined) return;
      const goal = s.outcome === 'Goal';
      you += brier(this.guesses[i], goal);
      model += brier(s.model, goal);
      sb += brier(s.sb, goal);
      n++;
    });
    return { you: n ? you / n : 0, model: n ? model / n : 0, sb: n ? sb / n : 0, n };
  }

  private score(): void {
    const t = this.totals();
    this.root.querySelector('.xg__score')!.textContent = t.n
      ? `Brier score after ${t.n} (the squared miss, lower is better): you ${t.you.toFixed(3)} · the model ${t.model.toFixed(3)}`
      : 'Scored like a forecast: the squared miss, lower is better.';
  }

  private final(): void {
    const t = this.totals();
    const beat = t.you < t.model;
    const q = (sel: string) => this.root.querySelector<HTMLElement>(sel)!;
    q('.xg__count').textContent = 'Full time';
    q('.xg__title').textContent = beat ? 'You beat the model' : 'The model wins this one';
    q('.xg__meta').textContent = `Brier score: you ${t.you.toFixed(3)} · the lab’s model ${t.model.toFixed(3)} · StatsBomb ${t.sb.toFixed(3)}`;
    q('.xg__legend').hidden = true;
    q('.xg__result').innerHTML = beat
      ? `Six shots is a small sample, though. The model learnt from ${xgModel.shots.toLocaleString('en-GB')} of them, and over all of those it scores a log loss of ${xgModel.logLoss}, against StatsBomb’s ${xgModel.statsbomb}.`
      : `It has seen ${xgModel.shots.toLocaleString('en-GB')} shots; you have seen six. Over all of them it scores a log loss of ${xgModel.logLoss}, against StatsBomb’s ${xgModel.statsbomb}.`;
    q('.xg__why').textContent = 'Matchday Lab teaches how a model like this is built, one level at a time, on open data.';
    q('[data-v="you"]').textContent = t.you.toFixed(3);
    q('[data-v="model"]').textContent = t.model.toFixed(3);
    q('[data-v="sb"]').textContent = t.sb.toFixed(3);
    const btn = q('.xg__next');
    btn.textContent = 'Play again';
    btn.dataset.x = 'again';
    this.drawFinal(t.you, t.model, t.sb);
    this.canvas.setAttribute('aria-label', `Final score. You ${t.you.toFixed(3)}, the model ${t.model.toFixed(3)}, StatsBomb ${t.sb.toFixed(3)}. Lower is better.`);
    this.events.onDone(beat);
    btn.focus({ preventScroll: true });
  }

  // ------------------------------------------------------------------ the pitch

  private pitch(g: CanvasRenderingContext2D): void {
    g.fillStyle = PAL.stands;
    g.fillRect(0, 0, PW, PH);
    // mown stripes, five yards each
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
    // the penalty spot and the D
    const [sx, sy] = P(108, 40);
    g.fillStyle = PAL.chalk;
    g.beginPath();
    g.arc(sx, sy, 2.6, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    const a = Math.acos(6 / 10);
    g.arc(sx, sy, 10 * K, Math.PI / 2 - a, Math.PI / 2 + a);
    g.stroke();
    // the goal and its net
    const [g0] = P(120, 36);
    const [g1] = P(120, 44);
    g.fillStyle = 'rgba(238,244,234,0.12)';
    g.fillRect(g0, t - 2.2 * K, g1 - g0, 2.2 * K);
    g.strokeRect(g0, t - 2.2 * K, g1 - g0, 2.2 * K);
  }

  private draw(reveal: boolean): void {
    const g = this.canvas.getContext('2d');
    if (!g) return;
    const s = this.shot;
    this.pitch(g);
    // the shooting cone
    const [bx, by] = P(s.x, s.y);
    const [p0x, p0y] = P(120, 36);
    const [p1x, p1y] = P(120, 44);
    g.fillStyle = 'rgba(200,255,46,0.14)';
    g.beginPath();
    g.moveTo(bx, by);
    g.lineTo(p0x, p0y);
    g.lineTo(p1x, p1y);
    g.closePath();
    g.fill();
    // everyone in the freeze frame
    for (const [x, y, mate, gk] of s.frame) {
      const [px, py] = P(x, y);
      g.beginPath();
      g.arc(px, py, 8, 0, Math.PI * 2);
      g.fillStyle = mate ? PAL.blue : PAL.coral;
      g.fill();
      if (gk) {
        g.lineWidth = 3;
        g.strokeStyle = '#eef4ea';
        g.stroke();
      }
    }
    // the shooter, and on the reveal the ball's way to goal
    if (reveal) {
      g.strokeStyle = s.outcome === 'Goal' ? PAL.lime : 'rgba(238,244,234,0.7)';
      g.setLineDash([6, 6]);
      g.lineWidth = 2.5;
      g.beginPath();
      g.moveTo(bx, by);
      const ty = s.outcome === 'Off T' ? (s.y < 40 ? 47 : 33) : s.outcome === 'Goal' ? 40 + (s.y < 40 ? 2.4 : -2.4) : 40;
      const tx = s.outcome === 'Blocked' ? s.x + 2.2 : 120;
      const [ex, ey] = P(tx, s.outcome === 'Blocked' ? s.y + (40 - s.y) * 0.15 : ty);
      g.lineTo(ex, ey);
      g.stroke();
      g.setLineDash([]);
    }
    g.beginPath();
    g.arc(bx, by, 10, 0, Math.PI * 2);
    g.fillStyle = PAL.lime;
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = PAL.stands;
    g.stroke();
    // the minute, on the stadium board
    g.fillStyle = 'rgba(2,8,5,0.85)';
    g.fillRect(PW - 118, PH - 46, 104, 34);
    g.font = '700 18px ui-monospace, Menlo, monospace';
    g.fillStyle = PAL.lime;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(s.minute, PW - 66, PH - 29);
    if (reveal) {
      g.fillStyle = 'rgba(2,8,5,0.85)';
      g.fillRect(14, PH - 46, 210, 34);
      g.fillStyle = s.outcome === 'Goal' ? PAL.lime : '#eef4ea';
      g.fillText(`${(OUTCOME[s.outcome] ?? s.outcome).toUpperCase()} · xG ${s.model.toFixed(2)}`, 119, PH - 29);
    }
  }

  /** Full time: three bars, the squared miss of each forecaster. */
  private drawFinal(you: number, model: number, sb: number): void {
    const g = this.canvas.getContext('2d');
    if (!g) return;
    this.pitch(g);
    g.fillStyle = 'rgba(2,8,5,0.78)';
    g.fillRect(0, 0, PW, PH);
    const rows: [string, number, string][] = [
      ['You', you, PAL.lime],
      ['The lab’s model', model, PAL.blue],
      ['StatsBomb', sb, '#eef4ea'],
    ];
    const max = Math.max(you, model, sb, 0.05);
    g.textBaseline = 'middle';
    rows.forEach(([name, v, c], k) => {
      const y = 110 + k * 84;
      g.font = '600 20px -apple-system, BlinkMacSystemFont, "Inter Variable", sans-serif';
      g.fillStyle = '#eef4ea';
      g.textAlign = 'left';
      g.fillText(name, 60, y - 24);
      g.fillStyle = 'rgba(238,244,234,0.12)';
      g.fillRect(60, y - 8, 520, 26);
      g.fillStyle = c;
      g.fillRect(60, y - 8, Math.max(4, (520 * v) / max), 26);
      g.font = '700 20px ui-monospace, Menlo, monospace';
      g.fillStyle = '#eef4ea';
      g.fillText(v.toFixed(3), 596, y + 5);
    });
    g.font = '500 15px -apple-system, BlinkMacSystemFont, "Inter Variable", sans-serif';
    g.fillStyle = 'rgba(238,244,234,0.7)';
    g.textAlign = 'center';
    g.fillText('Brier score over the six shots: the squared miss, lower is better', PW / 2, PH - 28);
  }
}
