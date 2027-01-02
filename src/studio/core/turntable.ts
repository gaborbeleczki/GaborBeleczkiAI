import * as THREE from 'three';
import { Spring } from './physics.ts';

/** the label's share of the record's radius */
const LABEL = 1 / 3;

/** A lamp, or a pane of the window, as the record sees it. `evening` and `day`: its light at one metre. */
export interface Glint {
  pos: THREE.Vector3;
  /** how wide its wedge is: a large shade close by spreads more than a small one far away */
  wide: number;
  evening: [number, number, number];
  day: [number, number, number];
}

const GLINTS = 8;
const scratch = new THREE.Vector3();

/**
 * Light on grooves. A groove runs round, so it can only mirror a lamp to the eye where the direction
 * half-way between the two stands square to it: that is the pair of bright wedges on every record,
 * which swings round as you move. Worked out per pixel from where the lamps are; nothing is painted.
 */
function grooveLight(mid: THREE.Vector3, radius: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'grooves',
    uniforms: {
      lampAt: { value: Array.from({ length: GLINTS }, () => new THREE.Vector4(0, -9, 0, 0.1)) },
      lampTint: { value: Array.from({ length: GLINTS }, () => new THREE.Vector3()) },
      mid: { value: mid.clone() },
      radius: { value: radius },
    },
    vertexShader: /* glsl */ `
      varying vec3 vAt;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vAt = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec4 lampAt[${GLINTS}]; // w: how wide its wedge is
      uniform vec3 lampTint[${GLINTS}];
      uniform vec3 mid;
      uniform float radius;
      varying vec3 vAt;

      // four songs a side: loud passages are cut wide and catch more, the gaps between songs are smooth
      float cut(float r) {
        float loud = 0.80 + 0.14 * sin(r * 41.0 + 0.6) + 0.06 * sin(r * 97.0);
        float gap = 1.0;
        for (int i = 0; i < 3; i++) gap *= 1.0 - 0.55 * exp(-pow((r - 0.545 - 0.135 * float(i)) / 0.007, 2.0));
        return loud * gap;
      }

      void main() {
        vec3 q = vec3(vAt.x - mid.x, 0.0, vAt.z - mid.z);
        float r = length(q) / radius;
        vec3 outward = q / max(length(q), 1e-5);
        vec3 along = vec3(-outward.z, 0.0, outward.x);
        vec3 eye = normalize(cameraPosition - vAt);
        vec3 sum = vec3(0.0);
        for (int i = 0; i < ${GLINTS}; i++) {
          vec3 l = lampAt[i].xyz - vAt;
          float d2 = dot(l, l);
          l *= inversesqrt(d2);
          vec3 h = normalize(l + eye);
          float a = dot(h, along) / lampAt[i].w;
          // the walls and the rounded lands send light through a wide range of tilts, least the steepest
          float tilt = dot(h, outward) / max(h.y, 0.05);
          float glance = 1.0 + 2.0 * pow(1.0 - clamp(dot(eye, h), 0.0, 1.0), 5.0);
          sum += lampTint[i] * smoothstep(0.0, 0.25, l.y) / (d2 + 0.06) * exp(-a * a) * (0.3 + 0.7 * exp(-tilt * tilt)) * glance;
        }
        float ring = smoothstep(${(LABEL + 0.03).toFixed(4)}, ${(LABEL + 0.055).toFixed(4)}, r) * (1.0 - smoothstep(0.955, 0.98, r));
        // (added to the finished picture, so already as the eye sees it: it may shine, not glare)
        vec3 c = sum * ring * cut(r);
        gl_FragColor = vec4(0.8 * c / (0.8 + max(c.r, max(c.g, c.b))), 1.0);
      }
    `,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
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
  /** the light on the grooves: warm by the lamps, paler by day */
  private shine?: THREE.ShaderMaterial;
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
    private readonly glints: Glint[] = [],
  ) {
    this.START = THREE.MathUtils.degToRad(angles.start);
    this.END = THREE.MathUtils.degToRad(angles.end);
    if (record) {
      const box = new THREE.Box3().setFromObject(record, true);
      const mid = record.getWorldPosition(new THREE.Vector3());
      const r = (box.max.x - box.min.x) / 2 - 0.0015;
      // laid in place in the room, then handed to its parent (`attach`): the parts of the model carry
      // the optimiser's own scale, and a plain child would shrink with it
      const disc = (mat: THREE.Material, lift: number, parent: THREE.Object3D) => {
        const m = new THREE.Mesh(new THREE.CircleGeometry(r, 128), mat);
        m.rotation.x = -Math.PI / 2;
        m.position.set(mid.x, box.max.y + lift, mid.z);
        m.raycast = () => {};
        parent.updateWorldMatrix(true, false);
        parent.attach(m);
      };
      // vinyl itself is black and dull; what shines on it is the light on the grooves
      disc(new THREE.MeshStandardMaterial({ map: vinylTexture(), roughness: 0.85, metalness: 0 }), 0.0004, record);
      this.shine = grooveLight(mid, r);
      // (beside the record, not on it: the light stays while the record turns)
      disc(this.shine, 0.0009, record.parent ?? record);
      this.glints.slice(0, GLINTS).forEach((g, i) => this.shine!.uniforms.lampAt.value[i].set(g.pos.x, g.pos.y, g.pos.z, g.wide));
      this.setLight(0);
    }
    this.arm = new Spring(this.REST, 0.9, 0.85);
    if (tonearm) tonearm.rotation.y = this.REST;
  }

  setLight(day: number): void {
    const tint = this.shine?.uniforms.lampTint.value as THREE.Vector3[] | undefined;
    if (tint) this.glints.slice(0, GLINTS).forEach((g, i) => tint[i].fromArray(g.evening).lerp(scratch.fromArray(g.day), day));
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
