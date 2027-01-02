import * as THREE from 'three';

// The clock on the side-quest wall tells the time in Budapest, whatever the visitor's own time
// zone. The second hand sweeps rather than ticks: in a still room, a jump once a second nags.

const budapest = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Budapest', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });

export class WallClock {
  private readonly hands: Partial<Record<'hour' | 'minute' | 'second', THREE.Object3D>> = {};
  /** whole minutes of Budapest's offset from UTC; looked up again now and then (summer time) */
  private offset = 0;
  private checked = -1e9;

  /** `at`: the middle of the dial. `still`: for pictures, always ten past ten */
  constructor(root: THREE.Object3D, at: THREE.Vector3, private readonly still: boolean) {
    for (const k of ['hour', 'minute', 'second'] as const) {
      const hand = root.getObjectByName(`clock_${k}`);
      if (!hand) continue;
      // a hand turns about the dial's middle: give it a pivot there (the optimiser moved its origin)
      const pivot = new THREE.Object3D();
      pivot.position.copy(at);
      hand.parent!.add(pivot);
      pivot.updateMatrixWorld(true);
      pivot.attach(hand);
      this.hands[k] = pivot;
    }
    this.update();
  }

  static now(): { h: number; m: number; s: number; label: string } {
    const part = Object.fromEntries(budapest.formatToParts(new Date()).map((p) => [p.type, p.value]));
    return { h: Number(part.hour) % 24, m: Number(part.minute), s: Number(part.second), label: `${part.hour}:${part.minute}` };
  }

  update(): void {
    if (!this.hands.hour) return;
    const t = Date.now() / 1000;
    if (t - this.checked > 600) {
      this.checked = t;
      const n = WallClock.now();
      // seconds into Budapest's day, less seconds into UTC's
      this.offset = Math.round((n.h * 3600 + n.m * 60 + n.s - (t % 86400)) / 900) * 900;
    }
    const s = this.still ? 10 * 3600 + 9 * 60 + 34 : (t + this.offset + 86400) % 86400;
    // the face looks along -x; clockwise, seen from the room, is a positive turn about x
    const turn = (o: THREE.Object3D | undefined, part: number) => o && (o.rotation.x = part * Math.PI * 2);
    turn(this.hands.hour, (s % 43200) / 43200);
    turn(this.hands.minute, (s % 3600) / 3600);
    turn(this.hands.second, (s % 60) / 60);
  }
}
