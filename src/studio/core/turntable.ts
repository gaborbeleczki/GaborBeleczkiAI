import * as THREE from 'three';
import { Spring } from './physics.ts';

/** the label's share of the record's radius */
const LABEL = 1 / 3;

/** Light on grooves: two soft fans that stay where the lamp puts them while the record turns. */
function grooveLight(): THREE.CanvasTexture {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d')!;
  const fan = g.createConicGradient(0, s / 2, s / 2);
  for (const [at, k] of [[0, 0], [0.06, 0.02], [0.115, 0.34], [0.17, 0.02], [0.5, 0], [0.57, 0.02], [0.615, 0.26], [0.67, 0.02], [1, 0]] as const) fan.addColorStop(at, `rgba(255,255,255,${k})`);
  g.fillStyle = fan;
  g.beginPath();
  g.arc(s / 2, s / 2, s * 0.49, 0, Math.PI * 2);
  g.arc(s / 2, s / 2, (s / 2) * (LABEL + 0.03), 0, Math.PI * 2, true);
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function vinylTexture(): THREE.CanvasTexture {
  const s = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d')!;
  g.fillStyle = '#0d0d0f';
  g.beginPath();
  g.arc(s / 2, s / 2, s / 2, 0, Math.PI * 2);
  g.fill();
  // grooves
  for (let r = (s / 2) * (LABEL + 0.06); r < s * 0.492; r += 1.6) {
    g.strokeStyle = `rgba(255,255,255,${0.025 + 0.03 * Math.random()})`;
    g.lineWidth = 0.9;
    g.beginPath();
    g.arc(s / 2, s / 2, r, 0, Math.PI * 2);
    g.stroke();
  }
  // label
  g.fillStyle = '#C8432B';
  g.beginPath();
  g.arc(s / 2, s / 2, (s / 2) * LABEL, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#F5F2EC';
  g.textAlign = 'center';
  g.font = '600 46px -apple-system, BlinkMacSystemFont, "Inter Variable", sans-serif';
  g.fillText('STUDIO', s / 2, s / 2 - 62);
  g.font = '500 30px -apple-system, BlinkMacSystemFont, "Inter Variable", sans-serif';
  g.fillText('Budapest sessions', s / 2, s / 2 + 84);
  g.fillStyle = '#0d0d0f';
  g.beginPath();
  g.arc(s / 2, s / 2, 10, 0, Math.PI * 2);
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/**
 * Belt-driven record player. The platter has inertia: the motor pulls it up to 33⅓ rpm through
 * the belt, and when stopped it coasts down against bearing friction. The tonearm swings on a
 * spring, lifts while it travels (cueing) and settles into the groove, then tracks inwards.
 */
export class Turntable {
  private playing = false;
  private omega = 0; // rad/s
  private progress = 0;
  private readonly arm: Spring;
  private readonly lift = new Spring(0, 2.2, 0.9);
  private wobble = 0;
  /** the light on the grooves: warm by the lamp, paler by day */
  private shine?: THREE.MeshBasicMaterial;
  // the arm rests along +x; these turn it over the lead-in and the run-out groove
  private readonly REST = 0;
  private readonly START: number;
  private readonly END: number;
  private static readonly RPM33 = (33.333 / 60) * Math.PI * 2;

  constructor(
    private readonly platter: THREE.Object3D | undefined,
    private readonly record: THREE.Object3D | undefined,
    private readonly tonearm: THREE.Object3D | undefined,
    angles: { start: number; end: number },
  ) {
    this.START = THREE.MathUtils.degToRad(angles.start);
    this.END = THREE.MathUtils.degToRad(angles.end);
    if (record) {
      const box = new THREE.Box3().setFromObject(record, true);
      const mid = record.getWorldPosition(new THREE.Vector3());
      const r = (box.max.x - box.min.x) / 2 - 0.0015;
      const disc = (mat: THREE.Material, lift: number) => {
        const m = new THREE.Mesh(new THREE.CircleGeometry(r, 128), mat);
        m.rotation.x = -Math.PI / 2;
        m.position.y = box.max.y - mid.y + lift;
        m.raycast = () => {};
        return m;
      };
      record.add(disc(new THREE.MeshStandardMaterial({ map: vinylTexture(), roughness: 0.34, metalness: 0.05 }), 0.0004));
      const light = disc(new THREE.MeshBasicMaterial({ map: grooveLight(), color: 0x4a4540, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }), 0.0009);
      light.position.add(mid).sub(record.parent?.getWorldPosition(new THREE.Vector3()) ?? new THREE.Vector3());
      (record.parent ?? record).add(light);
      this.shine = light.material as THREE.MeshBasicMaterial;
    }
    this.arm = new Spring(this.REST, 0.9, 0.85);
    if (tonearm) tonearm.rotation.y = this.REST;
  }

  setLight(day: number): void {
    this.shine?.color.setRGB(0.075 + 0.045 * day, 0.058 + 0.062 * day, 0.04 + 0.085 * day);
  }

  get isPlaying(): boolean {
    return this.playing;
  }

  setPlaying(on: boolean): void {
    this.playing = on;
    if (on) this.progress = 0;
  }

  get busy(): boolean {
    return this.playing || this.omega > 0.001 || !this.arm.settled || !this.lift.settled;
  }

  /** Physics step (fixed rate). */
  step(h: number): void {
    // platter: belt torque towards 33⅓ when the motor runs, friction otherwise
    if (this.playing) this.omega += (Turntable.RPM33 - this.omega) * 1.6 * h;
    else this.omega = Math.max(0, this.omega - (0.55 + this.omega * 0.35) * h);
    this.wobble += h;
    const flutter = this.playing ? 1 + Math.sin(this.wobble * 2.1) * 0.002 : 1;
    const d = this.omega * flutter * h;
    if (this.platter) this.platter.rotation.y -= d;
    if (this.record) this.record.rotation.y -= d;
    // tonearm: swing to the lead-in once the platter is up to speed, then follow the groove
    const upToSpeed = this.omega > Turntable.RPM33 * 0.85;
    if (this.playing && upToSpeed) this.progress = Math.min(1, this.progress + h / 240);
    const goal = this.playing && upToSpeed ? THREE.MathUtils.lerp(this.START, this.END, this.progress) : this.REST;
    this.arm.target = goal;
    this.arm.step(h);
    // cue lever: up while the arm travels, down when it has (nearly) arrived
    this.lift.target = Math.abs(this.arm.value - goal) > THREE.MathUtils.degToRad(1.2) ? 1 : 0;
    this.lift.step(h);
  }

  update(): void {
    if (this.tonearm) {
      this.tonearm.rotation.y = this.arm.value;
      // (the arm points along +x, so about z is up)
      this.tonearm.rotation.z = THREE.MathUtils.degToRad(2.2) * THREE.MathUtils.clamp(this.lift.value, 0, 1.2);
    }
  }
}
