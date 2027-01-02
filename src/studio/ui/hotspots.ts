import * as THREE from 'three';

// A dot on each thing in the room you can use, so nothing has to be found by accident. The dots
// are real buttons (reachable with Tab, labelled for screen readers) placed over the 3D view.

export interface Spot {
  id: string;
  label: string;
  at: THREE.Vector3;
  /** camera focuses in which the dot shows */
  focus: string[];
  /** for something behind the visitor: when out of view, the dot waits on this edge and points */
  edge?: 'left' | 'right';
  /** shown only while this holds (the disc's dot, once the disc is in, is not) */
  when?: () => boolean;
  /** where the name goes: beside the dot (the default) or centred under it (cards on the board) */
  place?: 'side' | 'below';
}

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** The part of the picture the bars leave free: between `top` and `bottom`, and not in `boxes`. */
export interface Clear {
  top: number;
  bottom: number;
  boxes: Box[];
}

interface Item {
  spot: Spot;
  el: HTMLButtonElement;
  label: HTMLElement;
  shown: boolean;
  w: number;
  x: number;
  y: number;
  side: string;
  tf?: string;
  /** on the edge of the view: how high it sits, and how wide its name is there */
  edgeY?: number;
  edgeW?: number;
}

const hit = (a: Box, b: Box, gap = 0) => a.x0 - gap < b.x1 && b.x0 < a.x1 + gap && a.y0 - gap < b.y1 && b.y0 < a.y1 + gap;

export class Hotspots {
  readonly root: HTMLDivElement;
  private readonly items: Item[] = [];
  private readonly v = new THREE.Vector3();
  private named = false;

  constructor(host: HTMLElement, spots: Spot[], onPick: (id: string) => void) {
    this.root = document.createElement('div');
    this.root.className = 'spots';
    host.appendChild(this.root);
    for (const spot of spots) {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = `spot is-hidden${spot.place === 'below' ? ' is-below' : ''}`;
      el.setAttribute('aria-label', spot.label);
      el.tabIndex = -1;
      el.innerHTML = `<span class="spot__dot"></span><span class="spot__label">${spot.label}</span>`;
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        onPick(spot.id);
      });
      for (const type of ['pointerdown', 'pointerup', 'pointermove'] as const) el.addEventListener(type, (e) => e.stopPropagation());
      this.root.appendChild(el);
      this.items.push({ spot, el, label: el.querySelector('.spot__label')!, shown: false, w: 0, x: 0, y: 0, side: '' });
    }
  }

  /** Show every label for a moment (a first-visit hint). */
  nameAll(on: boolean): void {
    if (this.named === on) return;
    this.named = on;
    for (const it of this.items) it.el.classList.toggle('is-named', on);
  }

  update(cam: THREE.PerspectiveCamera, focus: string, enabled: boolean, w: number, h: number, clear: Clear): void {
    // first where every dot lands, so that no name is laid over a dot placed after it
    const placed: Box[] = [...clear.boxes];
    const inView: Item[] = [];
    const edges: Item[] = [];
    for (const it of this.items) {
      let show = enabled && it.spot.focus.includes(focus) && (!it.spot.when || it.spot.when());
      if (show) {
        this.v.copy(it.spot.at).project(cam);
        const visible = this.v.z < 1 && Math.abs(this.v.x) < 0.96 && Math.abs(this.v.y) < 0.92;
        const edge = !visible && it.spot.edge;
        show = visible || !!edge;
        if (visible) {
          const x = (this.v.x * 0.5 + 0.5) * w;
          // (a dot under a bar could not be tapped: it waits at the bar's edge)
          let y = THREE.MathUtils.clamp((-this.v.y * 0.5 + 0.5) * h, clear.top + 12, clear.bottom - 12);
          for (const b of clear.boxes) if (hit({ x0: x - 12, y0: y - 12, x1: x + 12, y1: y + 12 }, b)) y = b.y1 + 12;
          it.x = x;
          it.y = y;
          this.place(it, `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`);
          placed.push({ x0: x - 9, y0: y - 9, x1: x + 9, y1: y + 9 });
          inView.push(it);
        } else if (edge) {
          if (!it.shown) it.edgeY = undefined;
          edges.push(it);
        }
        it.el.classList.toggle('is-edge', !!edge);
      }
      if (show !== it.shown) {
        it.shown = show;
        it.el.classList.toggle('is-hidden', !show);
        it.el.tabIndex = show ? 0 : -1;
      }
    }
    // what is behind you, on the edge of the view, clear of every dot
    for (const it of edges) this.edge(it, w, h, placed);
    // then the names, each where it covers neither a dot nor a name already placed
    for (const it of inView) this.side(it, this.layout(it, it.x, it.y, w, placed));
  }

  /** The arrow to what is behind you, with its name: a little below the middle of the view's edge,
   *  or the nearest height where it covers no dot. It stays put for as long as that is so. */
  private edge(it: Item, w: number, h: number, placed: Box[]): void {
    const right = it.spot.edge === 'right';
    it.edgeW ||= it.label.offsetWidth;
    const reach = 42 + it.edgeW;
    const at = (y: number): Box => ({ x0: right ? w - reach : 4, y0: y - 22, x1: right ? w - 4 : reach, y1: y + 22 });
    const free = (y: number, gap: number) => !placed.some((p) => hit(at(y), p, gap));
    const usual = h * 0.58;
    if (it.edgeY === undefined || !free(it.edgeY, 0)) {
      it.edgeY = usual;
      for (let d = 0; d <= h * 0.34; d += 6) {
        const y = [usual + d, usual - d].find((v) => v < h * 0.78 && free(v, 8));
        if (y === undefined) continue;
        it.edgeY = y;
        break;
      }
    }
    placed.push(at(it.edgeY));
    this.place(it, `translate3d(${right ? w - 30 : 30}px, ${it.edgeY.toFixed(1)}px, 0)`);
    this.side(it, right ? 'left' : 'right');
    it.el.classList.toggle('is-edge-left', !right);
  }

  /** Move a dot; while the view holds still, nothing is written (no style work in that frame). */
  private place(it: Item, tf: string): void {
    if (it.tf === tf) return;
    it.tf = tf;
    it.el.style.transform = tf;
  }

  /** Where this dot's name fits: its own side first, then the other, without covering a dot or
   *  a name already placed this frame. When none fits, the name waits for hover or focus. */
  private layout(it: Item, x: number, y: number, w: number, placed: Box[]): string {
    if (!it.w) it.w = it.label.offsetWidth;
    const lw = it.w || it.spot.label.length * 7 + 24;
    const boxes: Record<string, Box> = {
      below: { x0: x - lw / 2, y0: y + 10, x1: x + lw / 2, y1: y + 38 },
      right: { x0: x + 12, y0: y - 14, x1: x + 12 + lw, y1: y + 14 },
      left: { x0: x - 12 - lw, y0: y - 14, x1: x - 12, y1: y + 14 },
    };
    const order = it.spot.place === 'below' ? ['below', 'right', 'left'] : x > w * 0.72 ? ['left', 'right'] : ['right', 'left'];
    for (const side of order) {
      const b = boxes[side];
      if (b.x0 < 4 || b.x1 > w - 4) continue;
      if (placed.some((p) => hit(p, b))) continue;
      placed.push(b);
      return side;
    }
    return `${order[0]} crowded`;
  }

  private side(it: Item, side: string): void {
    if (side === it.side) return;
    it.side = side;
    const [s, crowded] = side.split(' ');
    it.el.classList.toggle('is-left', s === 'left');
    it.el.classList.toggle('is-below', s === 'below');
    it.el.classList.toggle('is-crowded', !!crowded);
  }

  dispose(): void {
    this.root.remove();
  }
}
