import type { PortfolioDuty, RoleGameApi, RoleGameStats } from 'virtual:portfolio-game';

export type HostedPhase = 'ready' | 'playing' | 'paused' | 'over' | 'won' | 'flag' | 'walk';

export interface HostedOptions {
  /** the game's size in CSS pixels: it fits the level to the height, the width shows more of it */
  w: number;
  h: number;
  reduce: boolean;
  onCollect?(i: number): void;
  onPhase?(phase: HostedPhase, stats: RoleGameStats): void;
}

/**
 * The game listens for keys on an element it is given, and pauses when that element loses
 * focus. Here it gets a stand-in it can neither focus nor lose: the studio hands it the keys.
 */
class KeyPort extends EventTarget {
  focus(): void {}
  contains(): boolean {
    return true;
  }
}

/**
 * "A day in the role", the platformer from the portfolio page, exactly as the portfolio ships
 * it: virtual:portfolio-game unpacks its module from the portfolio's export when the site is
 * built. It is mounted off-screen, in a host of its own, and the studio paints its canvas onto
 * the display or the television. The game runs its own frames, and only while it is shown.
 */
export class HostedGame {
  phase: HostedPhase = 'ready';
  stats: RoleGameStats = { got: 0, coins: 0, stomps: 0, time: '0:00' };
  duties: PortfolioDuty[] = [];
  /** which build of the game this is (a hash of its code and duties) */
  sha = '';
  /** keys the game acted on (it cancels the ones it uses) */
  taken = 0;
  /** the deliverables collected so far (they stay collected from one run to the next) */
  readonly collected = new Set<number>();
  private api: RoleGameApi | null = null;
  private shown = false;
  private readonly port = new KeyPort();
  private readonly host = document.createElement('div');
  private readonly hud = document.createElement('div');

  constructor(private readonly o: HostedOptions) {
    this.host.className = 'hosted-game';
    this.host.setAttribute('aria-hidden', 'true');
    // laid out (so the game can measure itself and knows it is on view) but never seen
    this.host.style.cssText = `position:fixed;left:0;top:0;width:${o.w}px;height:${o.h}px;opacity:0;pointer-events:none;z-index:-1;overflow:hidden;contain:strict;display:none`;
    this.hud.innerHTML = '<span data-g="coins">000</span><span data-g="lives">3</span><span data-g="time">0:00</span>';
    this.hud.hidden = true;
    document.body.append(this.host, this.hud);
  }

  /** Fetch the game's module and mount it. Throws if the build could not read it. */
  async load(): Promise<void> {
    if (this.api) return;
    const mod = await import('virtual:portfolio-game');
    if (!mod.mount || !mod.portfolioDuties.length) throw new Error(mod.portfolioGame.reason || 'no game in the portfolio export');
    this.duties = mod.portfolioDuties;
    this.sha = mod.portfolioGame.sha ?? '';
    this.host.style.display = 'block';
    this.api = mod.mount(this.host, {
      duties: this.duties,
      reduce: this.o.reduce,
      keyTarget: this.port,
      hudRoot: this.hud,
      onCollect: (i) => {
        this.collected.add(i);
        this.o.onCollect?.(i);
      },
      onPhase: (ph, st) => {
        this.phase = ph as HostedPhase;
        this.stats = st;
        this.o.onPhase?.(this.phase, st);
      },
    });
    this.host.style.display = this.shown ? 'block' : 'none';
  }

  get loaded(): boolean {
    return !!this.api;
  }

  get canvas(): HTMLCanvasElement | null {
    return this.host.querySelector('canvas');
  }

  get playing(): boolean {
    return this.phase === 'playing' || this.phase === 'flag' || this.phase === 'walk';
  }

  /** one of the game's own read-outs, kept up to date while it runs: coins, lives, time */
  read(k: 'coins' | 'lives' | 'time'): string {
    return this.hud.querySelector(`[data-g="${k}"]`)?.textContent ?? '';
  }

  /** On view, the game runs and draws; hidden, it pauses and keeps its last picture. */
  show(on: boolean): void {
    this.shown = on;
    if (!on) this.api?.pause();
    if (this.api) this.host.style.display = on ? 'block' : 'none';
  }

  /** Start, resume, or play again, whichever fits. */
  play(): void {
    const api = this.api;
    if (!api) return;
    if (this.phase === 'paused') api.resume();
    else if (this.phase === 'over' || this.phase === 'won') api.restart();
    else if (!this.playing) api.start();
  }

  pause(): void {
    this.api?.pause();
  }

  reveal(): void {
    this.api?.reveal();
  }

  press(k: 'left' | 'right' | 'jump' | 'run', down: boolean): void {
    this.api?.press(k, down);
  }

  /** Hand the game a key as if it had been typed into it. True if the game used it. */
  send(e: KeyboardEvent, down: boolean): boolean {
    if (!this.api) return false;
    const ev = new KeyboardEvent(down ? 'keydown' : 'keyup', { code: e.code, key: e.key, cancelable: true });
    this.port.dispatchEvent(ev);
    if (!ev.defaultPrevented) return false;
    if (down) this.taken++;
    e.preventDefault();
    return true;
  }

  destroy(): void {
    this.api?.destroy();
    this.api = null;
    this.host.remove();
    this.hud.remove();
  }
}
