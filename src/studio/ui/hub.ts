import * as THREE from 'three';
import { ownSwipe } from './touch.ts';

// The Family Hub on the side-quest wall. The real app reads the family mailbox every morning, has
// Claude work out what each mail asks for, and deals the results as a deck of cards: swipe right
// to act (pay, plan, add to Spotify), left to dismiss, up to star, down for later. Here the deck is
// a made-up morning (no real family, no real mail); what each swipe sets off is what the app does.

type Dir = 'right' | 'left' | 'up' | 'down';
type Wire = 'gmail' | 'claude' | 'calendar' | 'pay' | 'spotify' | 'weather' | 'db';

interface Card {
  chip: string;
  tint: string;
  title: string;
  when: string;
  from: string;
  primary: string;
  /** what swiping right sets off, and where */
  did: string;
  wire: Wire;
  /** a different word for some other direction, where the app has one */
  other?: Partial<Record<Dir, string>>;
}

const DECK: Card[] = [
  {
    chip: 'Test',
    tint: '#F6BEC4',
    title: 'Maths test: fractions',
    when: 'Thursday',
    from: 'A school notice, forwarded by the class teacher',
    primary: 'Plan it',
    did: 'Three study blocks, Monday to Wednesday after school, and “pack the bag” on Wednesday at 19:30: placed in free time on the family calendar.',
    wire: 'calendar',
  },
  {
    chip: 'Money',
    tint: '#FAE27A',
    title: 'Lunch money for next month',
    when: 'Due Friday · 12 400 Ft',
    from: 'The school canteen',
    primary: 'Paid',
    did: 'Marked as paid, with the account number and reference copied. The bank’s “successful payment” mail would have closed it on its own.',
    wire: 'pay',
  },
  {
    chip: 'Bring',
    tint: '#CFE3C6',
    title: 'Gym kit and a swimming cap',
    when: 'Monday',
    from: 'The class group',
    primary: 'Got it',
    did: 'On Monday’s backpack list, on the home screen, the evening before.',
    wire: 'db',
  },
  {
    chip: 'Podcast',
    tint: '#C8D6F0',
    title: 'A new episode from a show you follow',
    when: 'From a newsletter',
    from: 'A newsletter, read in the morning batch',
    primary: 'Add to Spotify',
    did: 'Found the episode on Spotify (the mail’s own show first) and added it to the listening playlist.',
    wire: 'spotify',
  },
  {
    chip: 'Bill',
    tint: '#FAD7B5',
    title: 'Electricity bill',
    when: 'Due in 6 days · 18 900 Ft',
    from: 'The supplier, with the invoice attached',
    primary: 'Pay slot',
    did: 'A 15-minute payment slot two days before the deadline, with the pay-online link from the mail.',
    wire: 'calendar',
  },
  {
    chip: 'Training',
    tint: '#BFE3F2',
    title: 'Tempo run, 12 km',
    when: 'Tomorrow',
    from: 'The marathon plan',
    primary: 'Plan it',
    did: 'Best weather window tomorrow: 06:30–08:00, dry (Open-Meteo). The session ticks itself off when the run arrives from Strava.',
    wire: 'weather',
  },
  {
    chip: 'Newsletter',
    tint: '#E6E1DA',
    title: 'A newsletter nobody opens',
    when: 'Every week',
    from: 'Inbox hygiene',
    primary: 'Keep',
    did: 'Kept. The briefing will ask again next month.',
    wire: 'db',
    other: { left: 'Dismissed, with a suggestion: unsubscribe. Opened 0 times in the last 12 weeks.' },
  },
  {
    chip: 'To review',
    tint: '#E9D8F5',
    title: 'Class trip “sometime next week”',
    when: 'The week is known, the day is not',
    from: 'The parents’ group',
    primary: 'Confirm',
    did: 'Confirmed for the week; it waits in the calendar’s “sometime this week” lane until the day is known.',
    wire: 'calendar',
    other: { down: 'Sent to “To review” with the sentence it came from, so a person decides the day.' },
  },
];

const WIRES: [Wire, string, string, string][] = [
  ['gmail', 'Gmail', 'read-only · 8 mails this morning · login codes never reach the AI', '#EA4335'],
  ['claude', 'Claude', 'reads each mail into an item: type, date, child, amount', '#D97757'],
  ['calendar', 'Google Calendar', 'study blocks, reminders and payment slots, in free time', '#4285F4'],
  ['pay', 'Payments', 'one tap “paid”; receipts close bills by themselves', '#C9A227'],
  ['spotify', 'Spotify', 'podcast mails become a listening playlist', '#1DB954'],
  ['weather', 'Open-Meteo + Strava', 'a weather window for each run, ticked by the real run', '#FC5200'],
  ['db', 'Postgres', 'every action logged with undo, row-level security on', '#416180'],
];

const STAMP: Record<Dir, string> = { right: '', left: 'Dismiss', up: 'Star', down: 'Later' };

export interface HubEvents {
  onDone(): void;
  onClose(): void;
  announce(text: string): void;
  reduceMotion?: boolean;
}

export class HubDeck {
  private readonly root = document.createElement('div');
  private readonly deck: HTMLElement;
  private readonly log: HTMLElement;
  private i = 0;
  private t0 = 0;
  private readonly counts: Record<string, number> = {};
  private drag: { id: number; x: number; y: number; el: HTMLElement } | null = null;
  private busy = false;
  /** a key pressed while a card is still flying waits its turn instead of being lost */
  private queued: Dir | null = null;

  constructor(host: HTMLElement, private readonly events: HubEvents) {
    this.root.className = 'hub';
    this.root.hidden = true;
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-labelledby', 'hub-title');
    this.root.innerHTML = `
      <div class="hub__card lit-glass">
        <header class="hub__bar">
          <b class="hub__logo">Family <span>Hub</span></b>
          <span class="hub__count" aria-live="polite"></span>
          <button type="button" class="hub__close" data-h="close" aria-label="Close">×</button>
        </header>
        <div class="hub__body">
          <section class="hub__left">
            <p class="hub__kicker">A made-up Tuesday · 07:12 · the mail was read before breakfast</p>
            <div class="hub__deck" aria-live="polite"></div>
            <div class="hub__keys" role="group" aria-label="Sort this card">
              <button type="button" data-h="left"><kbd>←</kbd> Dismiss</button>
              <button type="button" data-h="down"><kbd>↓</kbd> Later</button>
              <button type="button" data-h="up"><kbd>↑</kbd> Star</button>
              <button type="button" class="is-go" data-h="right"><kbd>→</kbd> <span data-v="primary">Act</span></button>
            </div>
          </section>
          <section class="hub__right">
            <h2 id="hub-title" class="hub__title">Sort the morning</h2>
            <p class="hub__how">Each card is a mail Claude has already read. Swipe it, or use the arrow keys: right does the thing, left dismisses, up stars, down waits. Watch where it goes.</p>
            <ul class="hub__wires">${WIRES.map(([k, n, d, c]) => `<li data-w="${k}" style="--c:${c}"><i></i><b>${n}</b><span>${d}</span><em></em></li>`).join('')}</ul>
            <ol class="hub__log"></ol>
          </section>
        </div>
      </div>`;
    host.appendChild(this.root);
    this.deck = this.root.querySelector('.hub__deck')!;
    this.log = this.root.querySelector('.hub__log')!;
    this.root.addEventListener('click', (e) => {
      const h = (e.target as HTMLElement).closest<HTMLElement>('[data-h]')?.dataset.h;
      if (h === 'close') this.close();
      else if (h === 'again') this.deal();
      else if (h === 'left' || h === 'right' || h === 'up' || h === 'down') this.swipe(h);
      else if (e.target === this.root) this.close();
    });
    this.deck.addEventListener('touchmove', ownSwipe, { passive: false });
    this.deck.addEventListener('pointerdown', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('.hub__item.is-top');
      if (!el || this.busy) return;
      el.setPointerCapture(e.pointerId);
      this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, el };
      el.classList.add('is-drag');
    });
    this.deck.addEventListener('pointermove', (e) => {
      const d = this.drag;
      if (!d || d.id !== e.pointerId) return;
      const dx = e.clientX - d.x;
      const dy = e.clientY - d.y;
      d.el.style.transform = `translate(${dx}px, ${dy}px) rotate(${dx * 0.06}deg)`;
      this.mark(d.el, this.dirOf(dx, dy, 40));
    });
    const end = (e: PointerEvent) => {
      const d = this.drag;
      if (!d || d.id !== e.pointerId) return;
      this.drag = null;
      d.el.classList.remove('is-drag');
      const dir = this.dirOf(e.clientX - d.x, e.clientY - d.y, 90);
      if (dir) this.swipe(dir);
      else {
        d.el.style.transform = '';
        this.mark(d.el, null);
      }
    };
    this.deck.addEventListener('pointerup', end);
    this.deck.addEventListener('pointercancel', end);
    this.root.addEventListener('keydown', (e) => {
      const dir = ({ ArrowRight: 'right', ArrowLeft: 'left', ArrowUp: 'up', ArrowDown: 'down' } as Record<string, Dir>)[e.key];
      if (dir) {
        e.preventDefault();
        if (this.busy) this.queued = dir;
        else this.swipe(dir);
      }
    });
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  open(): void {
    if (this.isOpen) return;
    this.root.hidden = false;
    this.deal();
    this.root.querySelector<HTMLButtonElement>('[data-h="right"]')!.focus({ preventScroll: true });
  }

  close(): void {
    if (!this.isOpen) return;
    this.root.hidden = true;
    this.events.onClose();
  }

  /** For checks. */
  debug(): { left: number; done: boolean; log: number } {
    return { left: DECK.length - this.i, done: this.i >= DECK.length, log: this.log.children.length };
  }

  /** The stamp on a card as it is dragged: what letting go would do. */
  private mark(el: HTMLElement, dir: Dir | null): void {
    el.dataset.dir = dir ?? '';
    const c = DECK[this.i];
    el.querySelector('.hub__stamp')!.textContent = !dir || !c ? '' : dir === 'right' ? c.primary : STAMP[dir];
  }

  private dirOf(dx: number, dy: number, min: number): Dir | null {
    if (Math.max(Math.abs(dx), Math.abs(dy)) < min) return null;
    return Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
  }

  private deal(): void {
    this.i = 0;
    this.busy = false;
    this.queued = null;
    this.t0 = performance.now();
    for (const k of Object.keys(this.counts)) delete this.counts[k];
    this.log.innerHTML = '';
    this.root.querySelector('.hub__title')!.textContent = 'Sort the morning';
    this.root.querySelectorAll('.hub__wires li').forEach((li) => {
      li.classList.remove('is-on', 'is-ping');
      li.querySelector('em')!.textContent = '';
    });
    this.root.querySelector<HTMLElement>('.hub__keys')!.hidden = false;
    this.deck.innerHTML = DECK.map(
      (c, k) => `
        <article class="hub__item" data-k="${k}" style="--t:${c.tint};z-index:${DECK.length - k}">
          <span class="hub__chip">${c.chip}</span>
          <h3>${c.title}</h3>
          <p class="hub__when">${c.when}</p>
          <p class="hub__from">From: ${c.from}</p>
          <span class="hub__stamp"></span>
        </article>`,
    ).join('');
    // the mail was read before the deck was dealt
    this.ping('gmail', '8 read');
    this.ping('claude', '8 items');
    this.layout();
  }

  /** Fan the cards that are left: the top one flat, the next two peeking out behind it. */
  private layout(): void {
    const items = [...this.deck.querySelectorAll<HTMLElement>('.hub__item:not(.is-gone)')];
    items.forEach((el, k) => {
      el.classList.toggle('is-top', k === 0);
      el.style.transform = k === 0 ? '' : `translateY(${Math.min(k, 3) * 10}px) scale(${1 - Math.min(k, 3) * 0.04})`;
      el.style.opacity = k > 3 ? '0' : '1';
      el.setAttribute('aria-hidden', k === 0 ? 'false' : 'true');
    });
    const c = DECK[this.i];
    this.root.querySelector('.hub__count')!.textContent = c ? `${DECK.length - this.i} cards left` : 'Morning sorted';
    if (c) {
      this.root.querySelector('[data-v="primary"]')!.textContent = c.primary;
      this.events.announce(`${c.chip}: ${c.title}. ${c.when}. Right: ${c.primary}.`);
    }
  }

  private ping(w: Wire, note: string): void {
    const li = this.root.querySelector<HTMLElement>(`.hub__wires [data-w="${w}"]`);
    if (!li) return;
    li.classList.add('is-on');
    li.querySelector('em')!.textContent = note;
    li.classList.remove('is-ping');
    void li.offsetWidth;
    li.classList.add('is-ping');
  }

  private swipe(dir: Dir): void {
    const c = DECK[this.i];
    const el = this.deck.querySelector<HTMLElement>(`.hub__item[data-k="${this.i}"]`);
    if (!c || !el || this.busy) return;
    this.busy = true;
    this.mark(el, dir);
    const off = { right: [520, 40], left: [-520, 40], up: [0, -460], down: [0, 420] }[dir];
    el.style.transition = this.events.reduceMotion ? 'none' : '';
    el.style.transform = `translate(${off[0]}px, ${off[1]}px) rotate(${off[0] * 0.04}deg)`;
    el.classList.add('is-gone');
    el.classList.remove('is-top');
    el.setAttribute('aria-hidden', 'true');
    // what the swipe sets off
    let line: string;
    if (dir === 'right') {
      line = c.did;
      this.counts[c.wire] = (this.counts[c.wire] ?? 0) + 1;
      const n = this.counts[c.wire];
      const note: Record<Wire, string> = {
        gmail: '',
        claude: '',
        calendar: `${n} added`,
        pay: `${n} paid`,
        spotify: `${n} queued`,
        weather: 'window found',
        db: `${n} saved`,
      };
      this.ping(c.wire, note[c.wire]);
    } else {
      line = c.other?.[dir] ?? { left: 'Dismissed. The history keeps an undo.', up: 'Starred: pinned to today’s top priorities on the home screen.', down: 'Snoozed: back in tomorrow morning’s deck.' }[dir as Exclude<Dir, 'right'>];
    }
    this.ping('db', `${this.log.children.length + 1} logged`);
    const li = document.createElement('li');
    li.innerHTML = `<b>${dir === 'right' ? c.primary : STAMP[dir]}</b> · ${c.title}<span>${line}</span>`;
    this.log.prepend(li);
    this.events.announce(`${dir === 'right' ? c.primary : STAMP[dir]}. ${line}`);
    this.i++;
    window.setTimeout(
      () => {
        this.busy = false;
        this.layout();
        if (this.i >= DECK.length) return this.done();
        const next = this.queued;
        this.queued = null;
        if (next && this.isOpen) this.swipe(next);
      },
      this.events.reduceMotion ? 0 : 260,
    );
  }

  private done(): void {
    const secs = Math.round((performance.now() - this.t0) / 1000);
    const m = Math.floor(secs / 60);
    const s = String(secs % 60).padStart(2, '0');
    this.root.querySelector('.hub__title')!.textContent = `Morning sorted in ${m}:${s}`;
    this.root.querySelector<HTMLElement>('.hub__keys')!.hidden = true;
    const parts = [
      this.counts.calendar && `${this.counts.calendar} in the calendar`,
      this.counts.pay && `${this.counts.pay} paid`,
      this.counts.spotify && `${this.counts.spotify} on the playlist`,
      this.counts.weather && 'a run planned around the weather',
    ].filter(Boolean);
    this.deck.innerHTML = `
      <div class="hub__end">
        <b>Inbox zero, family edition</b>
        <p>${parts.length ? parts.join(' · ') : 'Everything parked for later'}. Times somebody asked “was that today?”: 0.</p>
        <button type="button" class="is-go" data-h="again">Deal again</button>
      </div>`;
    this.events.announce(`Morning sorted in ${m} minutes ${s} seconds.`);
    this.events.onDone();
  }
}

/** The tablet's own screen: the app's “Today” page, drawn for the room (and its time of day). */
export class HubScreen {
  readonly texture: THREE.CanvasTexture;
  private readonly canvas = document.createElement('canvas');
  private night = false;

  constructor(private readonly mesh: THREE.Mesh) {
    this.canvas.width = 640;
    this.canvas.height = 440;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.flipY = false;
    this.texture.anisotropy = 4;
    mesh.material = new THREE.MeshBasicMaterial({ map: this.texture, toneMapped: false, fog: false });
    this.draw();
  }

  setNight(night: boolean): void {
    if (night === this.night) return;
    this.night = night;
    this.draw();
  }

  private draw(): void {
    const g = this.canvas.getContext('2d');
    if (!g) return;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const sky = g.createLinearGradient(0, 0, 0, 170);
    sky.addColorStop(0, this.night ? '#2A3358' : '#A9CCF0');
    sky.addColorStop(1, this.night ? '#5B5486' : '#F3E9F7');
    g.fillStyle = '#F6F3FA';
    g.fillRect(0, 0, W, H);
    g.fillStyle = sky;
    g.fillRect(0, 0, W, 170);
    // the sun (or the moon) and two soft clouds
    g.beginPath();
    g.arc(W - 90, 62, 30, 0, Math.PI * 2);
    g.fillStyle = this.night ? '#F1EEDC' : '#FFD66E';
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.7)';
    for (const [x, y, r] of [
      [120, 70, 26],
      [150, 60, 32],
      [184, 72, 24],
      [380, 100, 20],
      [404, 92, 26],
    ]) {
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
    const font = (w: number, s: number) => `${w} ${s}px -apple-system, BlinkMacSystemFont, "Inter Variable", "Segoe UI", sans-serif`;
    g.fillStyle = this.night ? '#FFFFFF' : '#1D2D3D';
    g.font = font(800, 40);
    g.fillText('Ma', 28, 132);
    g.font = font(600, 18);
    g.fillText(this.night ? 'Holnap: 3 teendő · 1 dolgozat' : 'Kedd · 4 teendő · 1 dolgozat', 30, 160);
    // today's rows
    const rows: [string, string, string][] = [
      ['#F6BEC4', 'Matek témazáró', 'csütörtök · 3 tanulóblokk'],
      ['#CFE3C6', 'Tornazsák, úszósapka', 'hétfő · bepakolni'],
      ['#FAE27A', 'Menza befizetés', 'péntekig · 12 400 Ft'],
      ['#BFE3F2', 'Tempófutás 12 km', 'holnap 06:30 · száraz'],
    ];
    rows.forEach(([c, t, s], k) => {
      const y = 186 + k * 52;
      g.fillStyle = '#FFFFFF';
      g.beginPath();
      g.roundRect(20, y, W - 40, 44, 12);
      g.fill();
      g.fillStyle = c;
      g.beginPath();
      g.roundRect(32, y + 9, 26, 26, 8);
      g.fill();
      g.fillStyle = '#1D1D1F';
      g.font = font(700, 18);
      g.fillText(t, 72, y + 21);
      g.fillStyle = '#6E7781';
      g.font = font(500, 14);
      g.fillText(s, 72, y + 38);
    });
    // the tab bar
    g.fillStyle = 'rgba(255,255,255,0.92)';
    g.fillRect(0, H - 34, W, 34);
    g.fillStyle = '#6E6A86';
    g.font = font(650, 13);
    ['Ma', 'Iskola', 'Teendők', 'Naptár', 'Számlák'].forEach((t, k) => g.fillText(t, 34 + k * 120, H - 12));
    this.texture.needsUpdate = true;
  }
}
