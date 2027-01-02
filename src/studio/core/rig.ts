import * as THREE from 'three';
import { Glide, Glide3, Spring, Wander } from './physics.ts';

export interface Pose {
  pos: THREE.Vector3;
  target: THREE.Vector3;
  /** width/height (m) of the region around the target that must stay in frame */
  fit: [number, number];
}

/** How far the pointer moves the eye and the point looked at (metres for a full swing). */
export interface Look {
  eye: [number, number];
  target: [number, number];
  /** idle drift of the eye, metres */
  drift: number;
}

export const LOOKS: Record<string, Look> = {
  // a glance around the room: the eye moves a little, the gaze more
  home: { eye: [0.05, 0.025], target: [0.16, 0.08], drift: 0 },
  // at the display the view holds still: no sway, no drift
  desk: { eye: [0, 0], target: [0, 0], drift: 0 },
  objects: { eye: [0.02, 0.012], target: [0.05, 0.03], drift: 0 },
  shelf: { eye: [0.03, 0.015], target: [0.08, 0.04], drift: 0 },
  record: { eye: [0.03, 0.015], target: [0.08, 0.04], drift: 0 },
  // reading: whatever is held stays exactly where it is
  read: { eye: [0, 0], target: [0, 0], drift: 0 },
  // at the window you lean: the eye travels, the gaze barely turns, the city shifts in depth
  window: { eye: [0.08, 0.04], target: [0.03, 0.015], drift: 0 },
  // the telescope pans: the eye stays at the eyepiece, the gaze travels along the river
  scope: { eye: [0, 0], target: [1.9, 0.42], drift: 0 },
  // the side-quest wall, the cork board up close, the runner's corner
  quests: { eye: [0.04, 0.02], target: [0.1, 0.05], drift: 0 },
  board: { eye: [0.02, 0.012], target: [0.04, 0.02], drift: 0 },
  run: { eye: [0.04, 0.02], target: [0.08, 0.04], drift: 0 },
  // crouching by the shoes: walk half round them
  shoes: { eye: [0.16, 0.05], target: [0.02, 0.01], drift: 0 },
  // the console corner; at the television the picture holds still, like the display
  console: { eye: [0.02, 0.012], target: [0.04, 0.02], drift: 0 },
  crt: { eye: [0, 0], target: [0, 0], drift: 0 },
};

/** The widest a view opens, in degrees: any wider and the room would bend. */
const OPENS = 72;

/**
 * Camera that glides between curated poses on critically damped springs (soft start, soft
 * landing, interruptible at any time). Each pose frames a rectangle around its target, so the
 * composition holds on wide and tall screens. The pointer moves the eye and the gaze; at the
 * window it becomes a lean, which is what makes the photo outside read as depth.
 */
export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  private readonly pos: Glide3;
  private readonly target: Glide3;
  private readonly fov: Glide;
  /** what a narrow screen cuts off a pose's frame, metres a side: the gaze swings that much further */
  private readonly cut: Glide;
  private to: Pose;
  private from: THREE.Vector3;
  private lift = 0;
  private aspect = 16 / 9;
  // the pointer moves the view slowly and without overshoot: a steady room, not a shaky one
  private readonly lookX = new Spring(0, 0.55, 1);
  private readonly lookY = new Spring(0, 0.55, 1);
  private look: Look = LOOKS.home;
  private prevLook: Look = LOOKS.home;
  private readonly blend = new Spring(1, 0.8, 1); // eases between look profiles
  private readonly wx = new Wander(0.13);
  private readonly wy = new Wander(0.11);
  private readonly drift = new THREE.Vector2();
  private readonly fwd = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly eye = new THREE.Vector3();
  private readonly gaze = new THREE.Vector3();
  /** no idle drift (reduced motion, captures) */
  calm = false;

  constructor(initial: Pose) {
    this.camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.03, 80);
    this.to = initial;
    this.from = initial.pos.clone();
    this.pos = new Glide3(initial.pos);
    this.target = new Glide3(initial.target);
    this.fov = new Glide(this.fovFor(initial));
    this.cut = new Glide(this.cutOff(initial));
    this.apply();
  }

  fovFor(p: Pose): number {
    const d = p.pos.distanceTo(p.target);
    const halfH = Math.max(p.fit[1] / 2, p.fit[0] / 2 / this.aspect);
    const fov = THREE.MathUtils.radToDeg(2 * Math.atan(halfH / d));
    return THREE.MathUtils.clamp(fov, 18, OPENS);
  }

  /** Half the width of what a pose shows at its target, metres. */
  private halfWidth(p: Pose): number {
    return p.pos.distanceTo(p.target) * Math.tan(THREE.MathUtils.degToRad(this.fovFor(p) / 2)) * this.aspect;
  }

  private cutOff(p: Pose): number {
    const cut = p.fit[0] / 2 - this.halfWidth(p);
    return cut > 0.08 ? cut : 0;
  }

  /** Is this view wider than the screen? Then the pointer, or a finger, moves along it. */
  get roams(): boolean {
    return this.cut.goal > 0;
  }

  /** How far a finger travels for a full swing, in pixels of a picture this wide: the room follows it. */
  swipe(width: number): number {
    return this.roams ? ((this.look.target[0] + this.cut.goal) / (2 * this.halfWidth(this.to))) * width : 200;
  }

  /** Where the gaze is headed, -1 (left) .. 1. */
  get aside(): number {
    return this.lookX.target;
  }

  setAspect(aspect: number): void {
    this.aspect = aspect;
    this.camera.aspect = aspect;
    if (this.moving) {
      this.fov.to(this.fovFor(this.to));
      this.cut.to(this.cutOff(this.to));
    } else {
      this.fov.snap(this.fovFor(this.to));
      this.cut.snap(this.cutOff(this.to));
    }
    this.apply();
  }

  /** What a pose shows on this screen with the pointer in the middle and in each corner. */
  extremes(pose: Pose, look: Look): THREE.PerspectiveCamera[] {
    const rig = new CameraRig(pose);
    rig.look = look;
    rig.setAspect(this.aspect);
    return [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, y]) => {
      rig.lookX.snap(x);
      rig.lookY.snap(y);
      rig.apply();
      return rig.camera.clone();
    });
  }

  /** Glide to a pose; `duration` is roughly how long the move takes. */
  goTo(pose: Pose, duration = 1.4, instant = false): void {
    this.from = this.pos.value.clone();
    this.to = pose;
    const f = 1 / Math.max(duration, 0.05);
    this.pos.freq = f;
    this.target.freq = f;
    this.fov.freq = f;
    this.cut.freq = f;
    // arc slightly upwards on long moves so the camera clears the furniture
    this.lift = Math.min(0.25, this.from.distanceTo(pose.pos) * 0.06);
    if (instant) {
      this.pos.snap(pose.pos);
      this.target.snap(pose.target);
      this.fov.snap(this.fovFor(pose));
      this.cut.snap(this.cutOff(pose));
      this.from = pose.pos.clone();
      this.lift = 0;
      this.apply();
      return;
    }
    this.pos.to(pose.pos);
    this.target.to(pose.target);
    this.fov.to(this.fovFor(pose));
    this.cut.to(this.cutOff(pose));
  }

  /** Switch how the pointer moves the camera (per pose). */
  setLook(look: Look): void {
    if (look === this.look) return;
    this.prevLook = this.currentLook();
    this.look = look;
    this.blend.snap(0);
    this.blend.target = 1;
  }

  get moving(): boolean {
    return !(this.pos.settled && this.target.settled);
  }

  /** Pointer in normalised device coordinates (-1..1). Under a finger the view follows closely. */
  setPointer(x: number, y: number, finger = false): void {
    this.lookX.freq = finger ? 1.8 : 0.55;
    this.lookX.target = x;
    this.lookY.target = y;
  }

  /** Physics step (fixed rate). */
  step(h: number): void {
    this.pos.step(h);
    this.target.step(h);
    this.fov.step(h);
    this.cut.step(h);
    this.lookX.step(h);
    this.lookY.step(h);
    this.blend.step(h);
    const d = this.calm ? 0 : 1;
    this.drift.set(this.wx.step(h) * d, this.wy.step(h) * d);
  }

  private currentLook(): Look {
    const k = THREE.MathUtils.clamp(this.blend.value, 0, 1);
    const a = this.prevLook;
    const b = this.look;
    const mix = (p: number, q: number) => p + (q - p) * k;
    return {
      eye: [mix(a.eye[0], b.eye[0]), mix(a.eye[1], b.eye[1])],
      target: [mix(a.target[0], b.target[0]), mix(a.target[1], b.target[1])],
      drift: mix(a.drift, b.drift),
    };
  }

  /** Place the camera (every frame, after physics). */
  apply(): void {
    const look = this.currentLook();
    const p = this.pos.value;
    // progress along the current move, for the arc
    const total = this.from.distanceTo(this.to.pos);
    const k = total > 1e-3 ? THREE.MathUtils.clamp(1 - p.distanceTo(this.to.pos) / total, 0, 1) : 1;
    this.eye.copy(p);
    this.eye.y += Math.sin(Math.PI * k) * this.lift;
    this.gaze.copy(this.target.value);
    this.fwd.subVectors(this.gaze, this.eye).normalize();
    this.right.crossVectors(this.fwd, THREE.Object3D.DEFAULT_UP).normalize();
    this.up.crossVectors(this.right, this.fwd).normalize();
    const lx = this.lookX.value;
    const ly = this.lookY.value;
    this.eye
      .addScaledVector(this.right, lx * look.eye[0] + this.drift.x * look.drift)
      .addScaledVector(this.up, ly * look.eye[1] + this.drift.y * look.drift * 0.6);
    this.gaze.addScaledVector(this.right, lx * (look.target[0] + this.cut.value)).addScaledVector(this.up, ly * look.target[1]);
    this.camera.position.copy(this.eye);
    this.camera.lookAt(this.gaze);
    this.camera.fov = this.fov.value;
    this.camera.updateProjectionMatrix();
  }

  /** Still on the way to the view asked for? From the very first moment, before it has picked up speed. */
  get underway(): boolean {
    return this.pos.value.distanceTo(this.to.pos) > 0.12 || this.target.value.distanceTo(this.to.target) > 0.2;
  }

  /** Eye speed (m/s), for the air it stirs. */
  get speed(): number {
    return this.pos.follow.velocity.length();
  }
}
