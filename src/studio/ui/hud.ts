import { drawSnapshot } from './snapshots.ts';
import { loadingLines, type Achievement } from '../../../content/gags.ts';
import { folios, type FolioId } from '../../../content/profile.ts';
import './hud.css';
import type { Box, Clear } from './hotspots.ts';

const ICON = {
  back: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3.5 5.5 8l4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  sun: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="3.2" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M3.4 12.6l1.1-1.1M11.5 4.5l1.1-1.1" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
  moon: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13.2 10.2A5.6 5.6 0 0 1 5.8 2.8a5.6 5.6 0 1 0 7.4 7.4Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>',
  sound: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 6.2h2.6L8.5 3.3v9.4L5.1 9.8H2.5Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M10.8 5.6a3.4 3.4 0 0 1 0 4.8M12.6 3.9a5.8 5.8 0 0 1 0 8.2" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
  page: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 1.8h5.2L12.5 5v9.2H4Z M9 1.8V5.2h3.5 M6 8.5h4.5 M6 11h4.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round"/></svg>',
  list: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5.5 4h8M5.5 8h8M5.5 12h8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><circle cx="2.6" cy="4" r="1" fill="currentColor"/><circle cx="2.6" cy="8" r="1" fill="currentColor"/><circle cx="2.6" cy="12" r="1" fill="currentColor"/></svg>',
  play: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.2v9.6L12.6 8Z" fill="currentColor"/></svg>',
  run: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 11.5c2.2.2 3.6-.4 4.6-2.2l1.2-2.4 2.4 1.6 3.3.4M7.8 6.9l1-2.6 2.4.6M4.2 13.6l3-.2 1.6-2.4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="10.6" cy="2.6" r="1.2" fill="currentColor"/></svg>',
  pin: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 14.2s4.4-4 4.4-7.4A4.4 4.4 0 0 0 3.6 6.8c0 3.4 4.4 7.4 4.4 7.4Z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><circle cx="8" cy="6.7" r="1.5" fill="currentColor"/></svg>',
};

export interface HudActions {
  back(): void;
  toggleLights(): void;
  toggleSound(): void;
  pageView(): void;
  open(id: FolioId): void;
  prev(): void;
  next(): void;
  close(): void;
  act(id: string): void;
}

export interface HudAction {
  label: string;
  href?: string;
  act?: string;
  quiet?: boolean;
}

export interface ReaderState {
  title: string;
  sub: string;
  pager: boolean;
  canPrev?: boolean;
  canNext?: boolean;
  actions?: HudAction[];
}

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function actionHtml(a: HudAction): string {
  const cls = `hud__link${a.quiet ? ' is-quiet' : ''}`;
  if (a.href) {
    const ext = /^https?:/.test(a.href);
    return `<a class="${cls}" href="${esc(a.href)}"${ext ? ' target="_blank" rel="noopener"' : ''}>${esc(a.label)}</a>`;
  }
  return `<button type="button" class="${cls}" data-act="x:${esc(a.act ?? '')}">${esc(a.label)}</button>`;
}

export class Hud {
  readonly root: HTMLDivElement;
  private readonly hint: HTMLDivElement;
  private readonly tip: HTMLDivElement;
  private readonly live: HTMLDivElement;
  private readonly backBtn: HTMLButtonElement;
  private readonly lightsBtn: HTMLButtonElement;
  private readonly soundBtn: HTMLButtonElement;
  private readonly ring: SVGCircleElement;
  private readonly pct: HTMLParagraphElement;
  private readonly menu: HTMLDivElement;
  private readonly reader: HTMLDivElement;
  private readonly caption: HTMLDivElement;
  private readonly adoption: HTMLDivElement;
  private readonly toast: HTMLDivElement;
  private free: Clear | null = null;
  private toastTimer = 0;
  private gagTimer = 0;

  constructor(host: HTMLElement, private readonly actions: HudActions) {
    const root = document.createElement('div');
    root.className = 'hud';
    root.innerHTML = `
      <div class="hud__brand glass"><span class="mono">GB</span><span class="hud__name">Gábor Béleczki</span><small>· Studio</small></div>
      <div class="hud__controls glass" role="toolbar" aria-label="Studio controls">
        <button type="button" class="hud__btn" data-act="lights" aria-pressed="false" title="Day or evening (L)">${ICON.moon}<span class="label">Evening</span></button>
        <button type="button" class="hud__btn" data-act="sound" aria-pressed="false" title="Music (M)">${ICON.sound}<span class="label">Music</span></button>
        <button type="button" class="hud__btn hud__quests" data-act="x:quests" title="Side quests, on the wall behind you (Q)">${ICON.pin}<span class="label">Side quests</span></button>
        <button type="button" class="hud__btn hud__meter" data-act="adoption" aria-expanded="false" title="Studio adoption (yes, it is measured)"><span class="hud__gauge" aria-hidden="true"></span><span class="label">Adoption</span> <b>0%</b></button>
        <button type="button" class="hud__btn" data-act="menu" aria-expanded="false" title="Chapters">${ICON.list}<span class="label">Chapters</span></button>
        <button type="button" class="hud__btn" data-act="page" title="Read as a page">${ICON.page}<span class="label">Page</span></button>
      </div>
      <button type="button" class="hud__btn hud__back glass" data-act="back">${ICON.back}<span>Studio</span></button>
      <div class="hud__menu glass" role="menu" aria-label="Chapters">
        ${folios
          .map((f) => `<button type="button" role="menuitem" data-open="${f.id}"><span class="sw" style="background:${f.color}"></span>${f.n} · ${f.title}</button>`)
          .join('')}
        <hr />
        <button type="button" role="menuitem" data-act="x:legend"><span class="ic">${ICON.play}</span>The legend · 1 min film</button>
        <button type="button" role="menuitem" data-act="x:runlog"><span class="ic">${ICON.run}</span>Training log · Sub-2:55</button>
        <button type="button" role="menuitem" data-act="x:quests"><span class="ic">${ICON.pin}</span>Side quests</button>
      </div>
      <div class="hud__adoption glass" role="region" aria-label="Studio adoption">
        <h3>Studio adoption <b>0%</b></h3>
        <p>Every programme needs a metric. This one counts what you have tried in the room. It stays in this browser.</p>
        <ul></ul>
      </div>
      <div class="hud__toast glass" role="status" aria-live="polite"><span class="hud__toast-badge" aria-hidden="true">✓</span><div class="hud__toast-text"><strong></strong><span></span></div></div>
      <div class="hud__hint glass" aria-hidden="true"></div>
      <div class="hud__caption glass" role="region" aria-label="About this object">
        <button type="button" class="hud__caption-x" data-act="caption-close" aria-label="Close">×</button>
        <canvas class="hud__caption-snap" width="840" height="330" hidden aria-hidden="true"></canvas>
        <h3></h3><p class="hud__caption-text"></p>
        <div class="hud__caption-more" hidden>
          <p class="hud__caption-what"></p>
          <h4>What is in it</h4>
          <ul class="hud__caption-parts"></ul>
          <p class="hud__caption-built"></p>
        </div>
        <div class="hud__caption-actions"></div>
      </div>
      <div class="hud__reader glass" role="toolbar" aria-label="Reading">
        <button type="button" class="hud__btn" data-act="prev" aria-label="Previous page">${ICON.back}</button>
        <div class="hud__reader-title"><strong></strong><span></span></div>
        <button type="button" class="hud__btn" data-act="next" aria-label="Next page"><span style="display:inline-flex;transform:scaleX(-1)">${ICON.back}</span></button>
        <div class="hud__reader-actions"></div>
        <button type="button" class="hud__btn" data-act="close" aria-label="Put it down">Close</button>
      </div>
      <div class="hud__tip" aria-hidden="true"></div>
      <div class="hud__loader glass" role="status">
        <svg class="hud__ring" viewBox="0 0 54 54"><circle class="bg" cx="27" cy="27" r="23"/><circle class="fg" cx="27" cy="27" r="23" stroke-dasharray="144.5" stroke-dashoffset="144.5" transform="rotate(-90 27 27)"/></svg>
        <h2>Preparing the studio</h2>
        <p>Loading 0%</p>
        <p class="hud__loader-gag" aria-hidden="true"></p>
        <a data-act="page">Read the page instead</a>
      </div>
      <div class="sr-only" aria-live="polite"></div>
      <article class="sr-only hud__text" aria-label="The text of what you are reading" hidden></article>
    `;
    host.appendChild(root);
    this.root = root;
    this.hint = root.querySelector('.hud__hint')!;
    this.tip = root.querySelector('.hud__tip')!;
    // the announcer has its own region: the toast is a live region too, and must keep its markup
    this.live = root.querySelector('.sr-only[aria-live]')!;
    this.backBtn = root.querySelector('.hud__back')!;
    this.lightsBtn = root.querySelector('[data-act="lights"]')!;
    this.soundBtn = root.querySelector('[data-act="sound"]')!;
    this.ring = root.querySelector('.hud__ring .fg')!;
    this.pct = root.querySelector('.hud__loader p')!;
    this.menu = root.querySelector('.hud__menu')!;
    this.reader = root.querySelector('.hud__reader')!;
    this.caption = root.querySelector('.hud__caption')!;
    this.adoption = root.querySelector('.hud__adoption')!;
    this.toast = root.querySelector('.hud__toast')!;
    // something to read while the room arrives
    const gag = root.querySelector<HTMLElement>('.hud__loader-gag')!;
    let gi = Math.floor(Math.random() * loadingLines.length);
    const nextGag = () => {
      gag.textContent = loadingLines[gi++ % loadingLines.length];
    };
    nextGag();
    this.gagTimer = window.setInterval(() => {
      if (host.classList.contains('is-ready')) window.clearInterval(this.gagTimer);
      else nextGag();
    }, 1700);
    root.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act],[data-open]');
      if (!el) return;
      e.stopPropagation();
      const act = el.dataset.act ?? '';
      if (act.startsWith('x:')) {
        this.toggleMenu(false);
        return this.actions.act(act.slice(2));
      }
      const open = el.dataset.open as FolioId | undefined;
      if (open) {
        this.toggleMenu(false);
        return this.actions.open(open);
      }
      switch (el.dataset.act) {
        case 'back':
          return this.actions.back();
        case 'lights':
          return this.actions.toggleLights();
        case 'sound':
          return this.actions.toggleSound();
        case 'page':
          return this.actions.pageView();
        case 'menu':
          this.toggleAdoption(false);
          return this.toggleMenu();
        case 'adoption':
          this.toggleMenu(false);
          return this.toggleAdoption();
        case 'prev':
          return this.actions.prev();
        case 'next':
          return this.actions.next();
        case 'close':
          return this.actions.close();
        case 'caption-close':
          return this.showCaption(null);
      }
    });
    // keep pointer events on the HUD from reaching the 3D canvas
    for (const type of ['pointerdown', 'pointerup', 'pointermove', 'wheel'] as const) {
      root.addEventListener(type, (e) => {
        if ((e.target as HTMLElement) !== root) e.stopPropagation();
      });
    }
  }

  /** The bar under something held: page controls for a dossier, actions for the rest. */
  setReader(state: ReaderState | null): void {
    const r = this.reader;
    r.classList.toggle('is-on', !!state);
    r.closest('.studio')?.classList.toggle('is-reading', !!state);
    if (!state) return;
    r.querySelector('strong')!.textContent = state.title;
    r.querySelector('.hud__reader-title span')!.textContent = state.sub;
    const prev = r.querySelector<HTMLButtonElement>('[data-act="prev"]')!;
    const next = r.querySelector<HTMLButtonElement>('[data-act="next"]')!;
    prev.hidden = next.hidden = !state.pager;
    prev.disabled = !state.canPrev;
    next.disabled = !state.canNext;
    const html = (state.actions ?? []).map(actionHtml).join('');
    const box = r.querySelector('.hud__reader-actions')!;
    if (box.innerHTML !== html) box.innerHTML = html;
  }

  /** The words on the pages being read, for screen readers. */
  setText(html: string | null): void {
    const el = this.root.querySelector<HTMLElement>('.hud__text')!;
    el.hidden = !html;
    el.innerHTML = html ?? '';
  }

  /** A small card about the thing just touched, with a way onwards. A side quest's card is wider:
   *  a snapshot of the thing, what it does, what is in it, and how it was made. */
  showCaption(c: { title: string; text: string; actions?: HudAction[]; snap?: string; what?: string; parts?: string[]; built?: string } | null): void {
    this.caption.classList.toggle('is-on', !!c);
    if (!c) return;
    const snap = this.caption.querySelector<HTMLCanvasElement>('.hud__caption-snap')!;
    snap.hidden = !(c.snap && drawSnapshot(c.snap, snap));
    this.caption.querySelector('h3')!.textContent = c.title;
    this.caption.querySelector('.hud__caption-text')!.textContent = c.text;
    const more = this.caption.querySelector<HTMLElement>('.hud__caption-more')!;
    const parts = c.parts ?? [];
    more.hidden = !c.what && !parts.length && !c.built;
    more.querySelector('.hud__caption-what')!.textContent = c.what ?? '';
    more.querySelector('h4')!.hidden = !parts.length;
    more.querySelector('.hud__caption-parts')!.innerHTML = parts.map((p) => `<li>${esc(p)}</li>`).join('');
    more.querySelector('.hud__caption-built')!.textContent = c.built ?? '';
    this.caption.classList.toggle('is-wide', !snap.hidden || !more.hidden);
    this.caption.querySelector('.hud__caption-actions')!.innerHTML = (c.actions ?? []).map(actionHtml).join('');
    this.caption.scrollTop = 0;
    this.announce([`${c.title}. ${c.text}`, c.what, parts.length ? `What is in it: ${parts.join('; ')}.` : '', c.built].filter(Boolean).join(' '));
  }

  get captionOpen(): boolean {
    return this.caption.classList.contains('is-on');
  }

  // ------------------------------------------------------------------ adoption meter

  toggleAdoption(force?: boolean): void {
    const open = force ?? !this.adoption.classList.contains('is-open');
    this.adoption.classList.toggle('is-open', open);
    this.root.querySelector('[data-act="adoption"]')!.setAttribute('aria-expanded', String(open));
  }

  get panelOpen(): boolean {
    return this.adoption.classList.contains('is-open') || this.menu.classList.contains('is-open');
  }

  /** The meter in the toolbar and the list behind it. */
  setAdoption(percent: number, list: { a: Achievement; done: boolean }[]): void {
    const btn = this.root.querySelector<HTMLElement>('[data-act="adoption"]')!;
    btn.querySelector('b')!.textContent = `${percent}%`;
    btn.style.setProperty('--p', String(percent));
    btn.setAttribute('aria-label', `Studio adoption ${percent} percent. Show the list`);
    this.adoption.querySelector('h3 b')!.textContent = `${percent}%`;
    this.adoption.querySelector('ul')!.innerHTML = list
      .map(({ a, done }) => `<li class="${done ? 'is-done' : ''}"><span aria-hidden="true">${done ? '✓' : '○'}</span><div><strong>${esc(done ? a.title : '???')}</strong><small>${esc(done ? a.line : a.hint)}</small></div></li>`)
      .join('');
  }

  /** At the side-quest wall the toolbar's side-quest button becomes the way back to the desk. */
  atWall(on: boolean): void {
    const b = this.root.querySelector<HTMLButtonElement>('.hud__quests');
    if (!b || b.classList.contains('is-back') === on) return;
    b.classList.toggle('is-back', on);
    b.innerHTML = on ? `${ICON.back}<span class="label">Back to the desk</span>` : `${ICON.pin}<span class="label">Side quests</span>`;
    b.title = on ? 'Back to the desk (Q)' : 'Side quests, on the wall behind you (Q)';
  }

  /** A small banner for a first: an achievement, or a line worth a moment. */
  showToast(title: string, text: string): void {
    this.toast.querySelector('.hud__toast-text strong')!.textContent = title;
    this.toast.querySelector('.hud__toast-text span')!.textContent = text;
    this.toast.classList.add('is-on');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toast.classList.remove('is-on'), 5200);
  }

  toggleMenu(force?: boolean): void {
    const open = force ?? !this.menu.classList.contains('is-open');
    this.menu.classList.toggle('is-open', open);
    this.root.querySelector('[data-act="menu"]')!.setAttribute('aria-expanded', String(open));
    if (open) this.menu.querySelector('button')?.focus();
  }

  progress(p: number): void {
    const v = Math.max(0, Math.min(1, p));
    this.ring.setAttribute('stroke-dashoffset', String(144.5 * (1 - v)));
    this.pct.textContent = `Loading ${Math.round(v * 100)}%`;
  }

  setHint(html: string): void {
    this.hint.innerHTML = html;
    this.free = null;
  }

  setFocused(focused: boolean): void {
    this.backBtn.classList.toggle('is-on', focused);
    this.free = null;
  }

  /** What the bars leave free of the picture. Measured once after a change, not in every frame. */
  get clear(): Clear {
    if (this.free) return this.free;
    const o = this.root.getBoundingClientRect();
    const box = (sel: string): Box | null => {
      const r = this.root.querySelector(sel)?.getBoundingClientRect();
      return r?.width ? { x0: r.left - o.left, y0: r.top - o.top, x1: r.right - o.left, y1: r.bottom - o.top } : null;
    };
    const back = box('.hud__back.is-on');
    return (this.free = {
      top: Math.max(box('.hud__brand')?.y1 ?? 0, box('.hud__controls')?.y1 ?? 0),
      bottom: box('.hud__hint')?.y0 ?? innerHeight,
      boxes: back ? [back] : [],
    });
  }

  resized(): void {
    this.free = null;
  }

  setNight(night: boolean): void {
    this.lightsBtn.innerHTML = `${night ? ICON.moon : ICON.sun}<span class="label">${night ? 'Evening' : 'Day'}</span>`;
    this.lightsBtn.setAttribute('aria-pressed', String(!night));
    this.lightsBtn.setAttribute('aria-label', night ? 'Evening light. Switch to day' : 'Daylight. Switch to evening');
  }

  setSound(on: boolean): void {
    this.soundBtn.setAttribute('aria-pressed', String(on));
  }

  setCurrent(id: FolioId): void {
    this.menu.querySelectorAll('button').forEach((b) => b.setAttribute('aria-current', String(b.dataset.open === id)));
  }

  showTip(text: string | null, x = 0, y = 0): void {
    if (!text) {
      this.tip.classList.remove('is-on');
      return;
    }
    this.tip.textContent = text;
    this.tip.style.left = `${x}px`;
    this.tip.style.top = `${y}px`;
    this.tip.classList.add('is-on');
  }

  announce(text: string): void {
    this.live.textContent = '';
    window.setTimeout(() => (this.live.textContent = text), 30);
  }

  dispose(): void {
    window.clearTimeout(this.toastTimer);
    window.clearInterval(this.gagTimer);
    this.root.remove();
  }
}
