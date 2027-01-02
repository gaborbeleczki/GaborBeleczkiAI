import * as THREE from 'three';
import type { PortfolioDuty, RoleGameStats } from 'virtual:portfolio-game';
import { HostedGame } from './hosted-game.ts';
import { GLOW_LAYER } from './post.ts';

/** Where things are in the console corner (world space, from build_scene.py). */
export interface ArcadeMeta {
  screen: { center: number[]; size: [number, number] };
  lidHinge: number[];
  lidAxis: number[];
  discRest: number[];
  discSlot: number[];
  discR: number;
}

export type GamePhase = 'none' | 'loading' | 'error' | 'ready' | 'playing' | 'paused' | 'over' | 'won' | 'flag' | 'walk';

export interface ArcadeEvents {
  /** the game moved to another phase (ready, playing, paused, over, won…) */
  onPhase(phase: GamePhase): void;
  /** a deliverable came out of its crate */
  onCollect(duty: PortfolioDuty, got: number): void;
  announce(text: string): void;
}

// the television's picture: 4:3, a status bar along the top like the portfolio's own
const W = 640;
const H = 480;
const BAR = 40;
const C = { navy: '#1d2d3d', navy2: '#24384c', ink: '#f5f5f8', soft: '#94bce3', pale: '#d6ebff', coral: '#ff8a6e', red: '#c8432b', paper: '#f2f2f3', yellow: '#f2c230' };
const MONO = 'ui-monospace, "SFMono-Regular", Menlo, Consolas, "Liberation Mono", monospace';
const SHAPES: Record<string, (g: CanvasRenderingContext2D, x: number, y: number, r: number) => void> = {
  circle: (g, x, y, r) => g.arc(x, y, r, 0, Math.PI * 2),
  diamond: (g, x, y, r) => (g.moveTo(x, y - r), g.lineTo(x + r, y), g.lineTo(x, y + r), g.lineTo(x - r, y), g.closePath()),
  hex: (g, x, y, r) => {
    for (let i = 0; i < 6; i++) g.lineTo(x + r * Math.cos((i * Math.PI) / 3), y + r * Math.sin((i * Math.PI) / 3));
    g.closePath();
  },
  square: (g, x, y, r) => g.rect(x - r * 0.85, y - r * 0.85, r * 1.7, r * 1.7),
  tri: (g, x, y, r) => (g.moveTo(x, y - r), g.lineTo(x + r, y + r * 0.85), g.lineTo(x - r, y + r * 0.85), g.closePath()),
};
/** the keys the game itself reads (everything else stays with the studio) */
const GAME_KEYS = new Set(['ArrowLeft', 'KeyA', 'ArrowRight', 'KeyD', 'ArrowUp', 'KeyW', 'Space', 'KeyZ', 'ShiftLeft', 'ShiftRight', 'KeyX']);

interface Tween {
  t: number;
  d: number;
  step(k: number): void;
  done(): void;
}

const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);

/** Move a mesh's origin to the middle of its geometry, keeping it where it is. */
function centerOrigin(o: THREE.Mesh): void {
  const geo = o.geometry;
  geo.computeBoundingBox();
  const c = geo.boundingBox!.getCenter(new THREE.Vector3());
  if (c.lengthSq() < 1e-10) return;
  geo.translate(-c.x, -c.y, -c.z);
  geo.computeBoundingSphere();
  o.position.add(c.multiply(o.scale).applyQuaternion(o.quaternion));
  o.updateMatrix();
}

/**
 * The console corner: a top-loading console, its yellow disc and a small CRT. Put the disc in
 * and the television plays the game from the portfolio page, the module itself, read out of
 * the portfolio's export when the site is built (virtual:portfolio-game).
 */
export class Arcade {
  readonly canvas = document.createElement('canvas');
  readonly texture: THREE.CanvasTexture;
  phase: GamePhase = 'none';
  /** the disc is in the console (or on its way in) */
  discIn = false;
  private readonly g: CanvasRenderingContext2D;
  private readonly screen?: THREE.Mesh;
  private readonly glass?: THREE.Material | THREE.Material[];
  private readonly picture = new THREE.MeshBasicMaterial({ toneMapped: false, fog: false });
  private readonly lid?: THREE.Object3D;
  private readonly lidAxis = new THREE.Vector3(0, 0, -1);
  private readonly disc?: THREE.Mesh;
  private readonly discRest = new THREE.Vector3();
  private readonly discRestQ = new THREE.Quaternion();
  private readonly discSlot = new THREE.Vector3();
  private readonly consoleLed?: THREE.MeshStandardMaterial;
  private readonly crtLed?: THREE.MeshStandardMaterial;
  private tweens: Tween[] = [];
  private busy = false;
  private power: 'off' | 'warming' | 'on' = 'off';
  private powerT = 0;
  private time = 0;
  private game: HostedGame | null = null;
  private duties: PortfolioDuty[] = [];
  private version = '';
  private failure = '';
  private stats: RoleGameStats = { got: 0, coins: 0, stomps: 0, time: '0:00' };
  private got: boolean[] = [];
  private note: { i: number; t: number } | null = null;
  private active = false;
  private readonly pad: HTMLDivElement;
  private readonly coarse = matchMedia('(pointer: coarse)').matches;

  constructor(
    root: THREE.Object3D,
    meta: ArcadeMeta,
    private readonly overlayHost: HTMLElement,
    private readonly events: ArcadeEvents,
    private readonly reduce: boolean,
  ) {
    this.canvas.width = W;
    this.canvas.height = H;
    this.g = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
    // glTF UVs run top-down, so a canvas goes on as it is
    this.texture.flipY = false;
    this.picture.map = this.texture;

    root.updateWorldMatrix(true, true);
    this.screen = root.getObjectByName('crt_screen') as THREE.Mesh | undefined;
    this.glass = this.screen?.material;

    // the lid lifts about its hinge at the back of the console
    const lid = root.getObjectByName('console_lid');
    if (lid?.parent) {
      const pivot = new THREE.Object3D();
      pivot.position.copy(lid.parent.worldToLocal(new THREE.Vector3().fromArray(meta.lidHinge)));
      lid.parent.add(pivot);
      pivot.updateWorldMatrix(true, false);
      pivot.attach(lid);
      this.lid = pivot;
      this.lidAxis.fromArray(meta.lidAxis).normalize();
    }

    // the disc rests in its case; its origin goes to its middle so it can be carried and spun
    const disc = root.getObjectByName('disc') as THREE.Mesh | undefined;
    if (disc?.isMesh) {
      centerOrigin(disc);
      this.disc = disc;
      this.discRest.copy(disc.position);
      this.discRestQ.copy(disc.quaternion);
      this.discSlot.copy(disc.parent ? disc.parent.worldToLocal(new THREE.Vector3().fromArray(meta.discSlot)) : new THREE.Vector3().fromArray(meta.discSlot));
      disc.material = new THREE.MeshStandardMaterial({ map: this.discLabel(disc.geometry), roughness: 0.42, metalness: 0.0 });
    }

    const led = (name: string, color: string, on: number) => {
      const m = root.getObjectByName(name) as THREE.Mesh | undefined;
      if (!m?.isMesh) return undefined;
      const mat = new THREE.MeshStandardMaterial({ color: '#1a1a1a', emissive: new THREE.Color(color), emissiveIntensity: on, roughness: 0.4 });
      m.material = mat;
      m.layers.enable(GLOW_LAYER);
      return mat;
    };
    this.consoleLed = led('console_led', '#38e07a', 0);
    this.crtLed = led('crt_led', '#ff4a3a', 1.2);

    // touch: left, right and jump under the thumbs while a game runs
    this.pad = document.createElement('div');
    this.pad.className = 'arcade-pad';
    this.pad.hidden = true;
    this.pad.innerHTML = `
      <div class="arcade-pad__move"><button type="button" data-k="left" aria-label="Move left">◀</button><button type="button" data-k="right" aria-label="Move right">▶</button></div>
      <button type="button" class="arcade-pad__jump" data-k="jump" aria-label="Jump">Jump</button>`;
    for (const b of this.pad.querySelectorAll<HTMLButtonElement>('button[data-k]')) {
      const k = b.dataset.k as 'left' | 'right' | 'jump';
      const set = (down: boolean) => (e: Event) => {
        e.preventDefault();
        this.game?.press(k, down);
      };
      b.addEventListener('pointerdown', set(true));
      for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, set(false));
    }
    overlayHost.appendChild(this.pad);
    this.draw();
  }

  // ------------------------------------------------------------------ the disc

  /** Put the disc in: the lid lifts, the disc goes over, the lid shuts, the television warms up. */
  async insert(): Promise<boolean> {
    if (this.busy || this.discIn) return false;
    this.busy = true;
    this.discIn = true;
    const loading = this.load();
    await this.lidTo(1.78, 0.45);
    await this.carry(this.discRest, this.discSlot, true);
    await this.lidTo(0, 0.4);
    if (this.consoleLed) this.consoleLed.emissiveIntensity = 2.2;
    if (this.crtLed) this.crtLed.color.set('#1a1a1a'), this.crtLed.emissive.set('#38e07a');
    this.power = 'warming';
    this.powerT = 0;
    if (this.screen) this.screen.material = this.picture;
    await loading;
    this.busy = false;
    return true;
  }

  /** Take the disc out again: the game stops, the television goes dark. */
  async eject(): Promise<void> {
    if (this.busy || !this.discIn) return;
    this.busy = true;
    this.game?.destroy();
    this.game = null;
    this.setPhase('none');
    this.power = 'off';
    if (this.screen && this.glass) this.screen.material = this.glass;
    if (this.consoleLed) this.consoleLed.emissiveIntensity = 0;
    if (this.crtLed) this.crtLed.emissive.set('#ff4a3a');
    await this.lidTo(1.78, 0.4);
    await this.carry(this.discSlot, this.discRest, false);
    await this.lidTo(0, 0.4);
    this.discIn = false;
    this.busy = false;
  }

  private lidTo(angle: number, d: number): Promise<void> {
    const lid = this.lid;
    if (!lid) return Promise.resolve();
    const q0 = lid.quaternion.clone();
    const q1 = new THREE.Quaternion().setFromAxisAngle(lid.parent ? this.axisIn(lid.parent) : this.lidAxis, angle);
    return this.tween(d, (k) => lid.quaternion.slerpQuaternions(q0, q1, ease(k)));
  }

  /** the hinge's axis in the lid's parent's space */
  private axisIn(parent: THREE.Object3D): THREE.Vector3 {
    const q = parent.getWorldQuaternion(new THREE.Quaternion()).invert();
    return this.lidAxis.clone().applyQuaternion(q).normalize();
  }

  /** Lift the disc, carry it over and set it down, turning it a little on the way. */
  private carry(from: THREE.Vector3, to: THREE.Vector3, spin: boolean): Promise<void> {
    const disc = this.disc;
    if (!disc) return Promise.resolve();
    const lift = 0.09;
    const a = from.clone();
    const b = from.clone().setY(Math.max(from.y, to.y) + lift);
    const c = to.clone().setY(Math.max(from.y, to.y) + lift);
    const d = to.clone();
    const up = new THREE.Vector3(0, 1, 0);
    const p = new THREE.Vector3();
    return this.tween(1.05, (k) => {
      const t = ease(k);
      const u = 1 - t;
      // a cubic Bézier: up, across, down
      p.copy(a).multiplyScalar(u * u * u).addScaledVector(b, 3 * u * u * t).addScaledVector(c, 3 * u * t * t).addScaledVector(d, t * t * t);
      disc.position.copy(p);
      const turn = (spin ? t : 1 - t) * Math.PI * 0.9;
      disc.quaternion.setFromAxisAngle(up, turn).multiply(this.discRestQ);
      disc.updateMatrix();
    });
  }

  private tween(d: number, step: (k: number) => void): Promise<void> {
    if (this.reduce || d <= 0) {
      step(1);
      return Promise.resolve();
    }
    return new Promise((done) => this.tweens.push({ t: 0, d, step, done }));
  }

  // ------------------------------------------------------------------ the game

  /** Fetch the portfolio's game (its own module, from the build) and mount it. */
  private async load(): Promise<void> {
    if (this.game) return;
    this.setPhase('loading');
    // the television's picture is 4:3 under a status bar: the game gets the rest
    const game = new HostedGame({
      w: 480,
      h: 333,
      reduce: this.reduce,
      onCollect: (i) => {
        this.got[i] = true;
        this.note = { i, t: this.time };
        this.events.onCollect(this.duties[i], this.got.filter(Boolean).length);
      },
      onPhase: (ph, stats) => {
        this.stats = stats;
        this.setPhase(ph);
      },
    });
    try {
      await game.load();
      this.game = game;
      this.version = game.sha;
      this.duties = game.duties;
      this.got = this.duties.map(() => false);
      game.show(this.active);
      this.setPhase('ready');
    } catch (e) {
      game.destroy();
      this.failure = e instanceof Error ? e.message : String(e);
      console.warn('The console could not load the portfolio game:', this.failure);
      this.setPhase('error');
    }
  }

  private setPhase(p: GamePhase): void {
    if (p === this.phase) return;
    this.phase = p;
    this.syncPad();
    this.events.onPhase(p);
  }

  get playing(): boolean {
    return this.phase === 'playing' || this.phase === 'flag' || this.phase === 'walk';
  }

  /** Start, resume, or play again, whichever fits. */
  play(): void {
    this.game?.play();
  }

  pause(): void {
    this.game?.pause();
  }

  /** Show every deliverable without playing. */
  reveal(): void {
    if (!this.game) return;
    this.game.reveal();
    this.got = this.duties.map(() => true);
    this.note = { i: 0, t: this.time };
  }

  /** The visitor is at the console or the television: the game may run (and is drawn). */
  setActive(on: boolean): void {
    if (on === this.active) return;
    this.active = on;
    // shown only while someone is there: the game skips its frames when it cannot be seen
    this.game?.show(on);
    this.syncPad();
  }

  /** A key while the visitor is at the television. True if the game took it. */
  key(e: KeyboardEvent, down: boolean): boolean {
    if (!this.game || !GAME_KEYS.has(e.code)) return false;
    if (down && !this.playing) return false;
    this.game.send(e, down);
    e.preventDefault();
    return true;
  }

  private syncPad(): void {
    this.pad.hidden = !(this.coarse && this.active && this.playing);
  }

  get collected(): number {
    return this.got.filter(Boolean).length;
  }

  // ------------------------------------------------------------------ frame

  update(dt: number): void {
    this.time += dt;
    if (this.tweens.length) {
      for (const t of this.tweens) {
        t.t = Math.min(t.d, t.t + dt);
        t.step(t.t / t.d);
      }
      const done = this.tweens.filter((t) => t.t >= t.d);
      this.tweens = this.tweens.filter((t) => t.t < t.d);
      done.forEach((t) => t.done());
    }
    if (this.power === 'warming') {
      this.powerT += dt;
      if (this.powerT > (this.reduce ? 0 : 0.7)) this.power = 'on';
    }
    if (this.power !== 'off') {
      this.draw();
      this.texture.needsUpdate = true;
    }
  }

  // ------------------------------------------------------------------ the picture

  private draw(): void {
    const g = this.g;
    g.save();
    g.fillStyle = '#05080a';
    g.fillRect(0, 0, W, H);
    if (this.power === 'warming') {
      // a line across the middle that opens into the picture
      const k = Math.min(1, this.powerT / 0.7);
      const h = Math.max(2, H * Math.pow(k, 2.2));
      g.fillStyle = `rgba(230,240,255,${0.9 - 0.5 * k})`;
      g.fillRect(0, H / 2 - h / 2, W, h);
    } else if (this.power === 'on') {
      if (this.phase === 'loading' || this.phase === 'none') this.drawTitle('Loading the disc…');
      else if (this.phase === 'error') this.drawError();
      else {
        this.drawGame();
        this.drawOverlay();
        this.drawNote();
      }
    }
    this.drawGlass();
    g.restore();
  }

  private text(t: string, x: number, y: number, size: number, color: string, weight = 700, align: CanvasTextAlign = 'left'): void {
    const g = this.g;
    g.font = `${weight} ${size}px ${MONO}`;
    g.fillStyle = color;
    g.textAlign = align;
    g.textBaseline = 'alphabetic';
    g.fillText(t, x, y);
  }

  /** Draw text wrapped to a width (or, with draw false, only count its lines). */
  private wrap(t: string, x: number, y: number, maxW: number, size: number, lh: number, color: string, weight = 500, maxLines = 6, draw = true): number {
    const g = this.g;
    g.font = `${weight} ${size}px ${MONO}`;
    const words = t.split(/\s+/);
    let line = '';
    let n = 0;
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (g.measureText(next).width > maxW && line) {
        if (n === maxLines - 1) {
          line += '…';
          break;
        }
        if (draw) this.text(line, x, y + n * lh, size, color, weight);
        n++;
        line = w;
      } else line = next;
    }
    if (line && draw) this.text(line, x, y + n * lh, size, color, weight);
    return n + 1;
  }

  private drawTitle(sub: string): void {
    const g = this.g;
    g.fillStyle = C.navy;
    g.fillRect(0, 0, W, H);
    // a band of pixel skyline along the bottom, the game's own colours
    g.fillStyle = C.navy2;
    for (let i = 0; i < 16; i++) g.fillRect(i * 42, H - 90 - ((i * 37) % 60), 34, 200);
    this.text('INSERT · DISC 1', W / 2, 92, 16, C.soft, 700, 'center');
    this.text('A DAY IN', W / 2, 170, 54, C.ink, 800, 'center');
    this.text('THE ROLE', W / 2, 230, 54, C.yellow, 800, 'center');
    this.text('PORTFOLIO EDITION', W / 2, 266, 16, C.soft, 700, 'center');
    if (Math.floor(this.time * 2) % 2 === 0) this.text(sub, W / 2, 340, 22, C.coral, 700, 'center');
  }

  private drawError(): void {
    this.drawTitle('');
    const g = this.g;
    g.fillStyle = 'rgba(5,8,10,0.82)';
    g.fillRect(60, 290, W - 120, 120);
    this.text('DISC ERROR', W / 2, 330, 22, C.coral, 800, 'center');
    this.g.textAlign = 'left';
    this.wrap('The game could not be read from the portfolio page. It is still there at /page/.', 84, 362, W - 168, 15, 20, C.ink, 500, 3);
  }

  private drawGame(): void {
    const g = this.g;
    // the status bar, as on the portfolio page
    g.fillStyle = C.navy;
    g.fillRect(0, 0, W, BAR);
    const val = (k: 'coins' | 'lives' | 'time') => this.game?.read(k) ?? '';
    let x = 16;
    this.text('DELIVERABLES', x, 26, 13, C.soft, 700);
    x += 112;
    this.duties.forEach((d, i) => {
      g.beginPath();
      (SHAPES[d.s] ?? SHAPES.circle)(g, x + i * 17, 21, 6);
      g.fillStyle = this.got[i] ? C.coral : 'rgba(148,188,227,0.35)';
      g.fill();
    });
    x += this.duties.length * 17 + 4;
    this.text(`${this.collected}/${this.duties.length}`, x, 26, 13, C.ink, 700);
    this.text('USE CASES', 316, 26, 13, C.soft, 700);
    this.text(val('coins'), 400, 26, 13, C.ink, 700);
    this.text('LIVES', 452, 26, 13, C.soft, 700);
    this.text(val('lives'), 500, 26, 13, C.ink, 700);
    this.text('TIME', 534, 26, 13, C.soft, 700);
    this.text(val('time'), 576, 26, 13, C.ink, 700);
    // the level, as the game draws it
    g.fillStyle = C.paper;
    g.fillRect(0, BAR, W, H - BAR);
    const cv = this.game?.canvas;
    if (cv && cv.width > 1) g.drawImage(cv, 0, BAR, W, H - BAR);
  }

  private panel(kick: string, title: string, lines: string[], action: string): void {
    const g = this.g;
    g.fillStyle = 'rgba(242,242,243,0.6)';
    g.fillRect(0, BAR, W, H - BAR);
    const pw = 470;
    // as tall as its text: the title, the wrapped lines, then the button below them
    const count = lines.reduce((n, l) => n + this.wrap(l, 0, 0, pw - 48, 15, 22, '', 500, 3, false), 0);
    const ph = 150 + count * 22;
    const px = (W - pw) / 2;
    const py = BAR + (H - BAR - ph) / 2;
    g.fillStyle = '#fbfbfc';
    g.fillRect(px, py, pw, ph);
    g.strokeStyle = C.navy;
    g.lineWidth = 2;
    g.strokeRect(px + 1, py + 1, pw - 2, ph - 2);
    this.text(kick.toUpperCase(), px + 24, py + 34, 13, C.red, 700);
    this.text(title.toUpperCase(), px + 24, py + 70, 28, C.navy, 800);
    let y = py + 102;
    for (const l of lines) y += 22 * this.wrap(l, px + 24, y, pw - 48, 15, 22, '#3a3a3d', 500, 3);
    if (Math.floor(this.time * 1.6) % 3 !== 2) {
      g.font = `700 15px ${MONO}`;
      const w = g.measureText(action.toUpperCase()).width + 28;
      g.fillStyle = C.navy;
      g.fillRect(px + 24, y - 4, w, 32);
      this.text(action.toUpperCase(), px + 38, y + 17, 15, C.ink, 700);
    }
  }

  private drawOverlay(): void {
    const n = this.collected;
    const st = this.stats;
    const keys = this.coarse ? 'Use the arrows and Jump under the screen.' : '← → move · Space jump · Shift run · P pause';
    switch (this.phase) {
      case 'ready':
        return this.panel('Mini game · from the portfolio page', 'Deliver the strategy', ['Run through five zones and hit each crate from below to release a deliverable. Collect use cases, stomp shelfware, reach HQ.', keys], this.coarse ? 'Tap to start' : 'Press start · Enter');
      case 'paused':
        return this.panel('Paused', 'Game paused', ['Press Enter or click the screen to carry on.', keys], 'Resume · Enter');
      case 'over':
        return this.panel('Game over', 'Out of lives', [`You kept ${n} of ${this.duties.length} deliverables. They stay collected for the next run.`], 'Try again · Enter');
      case 'won':
        return this.panel('Level complete', st.got === this.duties.length ? 'Strategy delivered' : 'You reached HQ', [`Deliverables ${st.got}/${this.duties.length} · Use cases ${st.coins} · Cleared ${st.stomps} · Time ${st.time}`], 'Play again · Enter');
    }
  }

  /** The deliverable just collected, typed out on a note in the corner. */
  private drawNote(): void {
    const note = this.note;
    if (!note) return;
    const age = this.time - note.t;
    if (age > 8) {
      this.note = null;
      return;
    }
    const d = this.duties[note.i];
    if (!d) return;
    const g = this.g;
    const a = Math.min(1, age * 4, (8 - age) * 2);
    g.globalAlpha = a;
    const w = 300;
    const x = note.i === 4 ? 12 : W - w - 12;
    const y = BAR + 12;
    g.fillStyle = '#fbfbfc';
    g.fillRect(x, y, w, 150);
    g.strokeStyle = 'rgba(29,31,32,0.35)';
    g.lineWidth = 1;
    g.strokeRect(x + 0.5, y + 0.5, w - 1, 149);
    this.text(`DELIVERABLE ${d.n} · COLLECTED`, x + 14, y + 24, 11, C.red, 700);
    this.wrap(d.t.toUpperCase(), x + 14, y + 48, w - 28, 17, 20, C.navy, 800, 2);
    const typed = d.d.slice(0, Math.floor(age * 70));
    this.wrap(typed, x + 14, y + 80, w - 28, 12, 16, '#3a3a3d', 500, 4);
    g.globalAlpha = 1;
  }

  /** Scanlines, a little vignette and the glass's own sheen. */
  private drawGlass(): void {
    const g = this.g;
    if (this.power === 'on') {
      g.fillStyle = 'rgba(0,0,0,0.11)';
      for (let y = 0; y < H; y += 3) g.fillRect(0, y, W, 1);
    }
    const v = g.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.82);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(0,0,0,0.5)');
    g.fillStyle = v;
    g.fillRect(0, 0, W, H);
    const s = g.createLinearGradient(0, 0, W * 0.5, H * 0.6);
    s.addColorStop(0, 'rgba(255,255,255,0.09)');
    s.addColorStop(0.5, 'rgba(255,255,255,0.0)');
    g.fillStyle = s;
    g.fillRect(0, 0, W, H);
  }

  /** The disc's printed face: yellow, the title by hand, a little runner from the game. */
  private discLabel(geo: THREE.BufferGeometry): THREE.CanvasTexture {
    const s = 512;
    const c = document.createElement('canvas');
    c.width = c.height = s;
    const g = c.getContext('2d')!;
    const r = s / 2;
    const grd = g.createRadialGradient(r, r, r * 0.15, r, r, r);
    grd.addColorStop(0, '#f6d04a');
    grd.addColorStop(1, '#eab723');
    g.fillStyle = grd;
    g.fillRect(0, 0, s, s);
    // the rim and the clear hub ring
    g.strokeStyle = 'rgba(29,45,61,0.25)';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(r, r, r * 0.97, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.beginPath();
    g.arc(r, r, r * 0.3, 0, Math.PI * 2);
    g.arc(r, r, r * 0.13, 0, Math.PI * 2, true);
    g.fill();
    g.fillStyle = '#1d2d3d';
    g.textAlign = 'center';
    g.font = '700 58px Caveat, "Comic Sans MS", cursive';
    g.fillText('A day in', r, r - 150);
    g.fillText('the role', r, r - 100);
    g.font = '500 34px Caveat, "Comic Sans MS", cursive';
    g.fillText('portfolio edition', r, r + 160);
    g.font = `700 16px ${MONO}`;
    g.fillStyle = 'rgba(29,45,61,0.7)';
    g.fillText('DISC 1 · PLAY ON TV', r, r + 196);
    // the hero, in pixels
    const px = 7;
    const ox = r + 92;
    const oy = r - 30;
    const sprite = ['..ooo..', '..ooo..', '...o...', '.ooooo.', 'o.ooo.o', '..o.o..', '.o...o.'];
    g.fillStyle = '#1d2d3d';
    sprite.forEach((row, y) => [...row].forEach((ch, x) => ch === 'o' && g.fillRect(ox + x * px, oy + y * px, px, px)));
    g.fillStyle = '#c8432b';
    g.fillRect(ox + 3 * px, oy + 3 * px, px, px * 2);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    t.flipY = false;
    // the printed face has its own UV layer (the second, if the mesh has two)
    if (geo.getAttribute('uv1')) t.channel = 1;
    return t;
  }

  dispose(): void {
    this.game?.destroy();
    this.pad.remove();
    this.texture.dispose();
    this.picture.dispose();
  }
}
