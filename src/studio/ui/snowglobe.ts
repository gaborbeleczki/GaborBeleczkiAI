// The snow globe, picked up from the bench: a page of its own (public/globe/, also at /globe/),
// shown over the room in a frame. The frame exists only while it is open, so its graphics
// memory is handed back when it closes.

export interface SnowGlobeEvents {
  onOpen(): void;
  /** it was shaken for the first time */
  onShake(): void;
  /** its music box was wound: the record player gives way */
  onMusic(): void;
  onClose(): void;
}

export class SnowGlobeView {
  private readonly root = document.createElement('div');
  private frame: HTMLIFrameElement | null = null;
  private readonly onMessage = (e: MessageEvent) => {
    if (e.origin !== location.origin || !this.frame || e.source !== this.frame.contentWindow) return;
    const what = (e.data as { globe?: string } | null)?.globe;
    if (what === 'close') this.close();
    else if (what === 'shake') this.events.onShake();
    else if (what === 'music') this.events.onMusic();
  };

  constructor(host: HTMLElement, private readonly events: SnowGlobeEvents) {
    this.root.className = 'snowglobe';
    this.root.hidden = true;
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-label', 'Budapest snow globe');
    this.root.innerHTML = '<p class="snowglobe__wait">Taking the globe off the bench…</p><button type="button" class="snowglobe__close" aria-label="Put the snow globe back">×</button>';
    host.appendChild(this.root);
    this.root.querySelector('button')!.addEventListener('click', () => this.close());
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  /** `night`: the light in the room, which the globe starts in as well. */
  open(night: boolean): void {
    if (this.isOpen) return;
    window.addEventListener('message', this.onMessage);
    const f = document.createElement('iframe');
    f.title = 'Budapest snow globe';
    f.allow = 'autoplay';
    f.src = `/globe/?at=${night ? 21 : 10}`;
    f.addEventListener('load', () => {
      f.classList.add('is-ready');
      if (document.activeElement === this.root.querySelector('button')) f.focus();
    });
    this.frame = f;
    this.root.classList.toggle('is-night', night);
    // over the waiting line, under the close button
    this.root.querySelector('button')!.before(f);
    this.root.hidden = false;
    this.root.querySelector('button')!.focus({ preventScroll: true });
    this.events.onOpen();
  }

  close(): void {
    if (!this.isOpen) return;
    window.removeEventListener('message', this.onMessage);
    this.root.hidden = true;
    this.frame?.remove();
    this.frame = null;
    this.events.onClose();
  }

  dispose(): void {
    window.removeEventListener('message', this.onMessage);
  }
}
