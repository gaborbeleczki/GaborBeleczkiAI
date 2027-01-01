import * as THREE from 'three';
import { clamp, dist2, hyp } from '../core/math.ts';
import { sound } from '../audio/audio.ts';
import { L } from '../ui/i18n.ts';
import { box, cyl, type Solid } from '../sim/solids.ts';
import { sceneryMaterial } from './surfaces.ts';
import { JUG } from './people.ts';
import { coneGeo } from './things.ts';
import type { LS } from './city.ts';
import type { Roam } from './roam.ts';

export type XZ = [number, number];
export type TaskDef =
  | { k: 'run'; pts: XZ[]; time: number; cones?: boolean; race?: boolean }
  | { k: 'hit'; boards: [x: number, y: number, z: number, h: number, r: number][]; time: number }
  | { k: 'bar'; n: number; tries: number; dist: number }
  | { k: 'fk'; n: number; tries: number; dist: number; wall: number }
  | { k: 'jug'; n: number }
  | { k: 'find'; items: XZ[]; what: LS; time?: number; as?: 'cloth' | 'orange' | 'coco' | 'lamp' }
  | { k: 'talk'; to: string; lines: LS[] }
  | { k: 'match'; n: 1 | 2 | 3 | 4 | 5; to: number; ovr: number; side: string }
  | { k: 'pens'; ovr: number; side: string };
export const ls = (s: LS) => L(s[0], s[1]);
/** pillar of light marking a place to go */
export function beacon(r = 1.4, h = 2.6, col = '#ffc400') { const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { c: { value: new THREE.Color(col) }, t: { value: 0 } }, vertexShader: 'varying vec3 p; void main(){ p=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `varying vec3 p; uniform vec3 c; uniform float t; void main(){ float y=p.y/${h.toFixed(2)}; float a=pow(1.-y,2.2)*.62+.25*step(fract(y*3.-t*.8),.07)*(1.-y); gl_FragColor=vec4(c*1.6,a); }` }); const g = new THREE.Group(), w = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 36, 1, true).translate(0, h / 2, 0), m); const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.1, r, 48).rotateX(-Math.PI / 2).translate(0, 0.03, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(1.6), transparent: true, opacity: 0.95, depthWrite: false })); g.add(w, ring); g.userData.t = m.uniforms.t; return g; }
let tgtTex: THREE.Texture | null = null;
function targetTexture() { if (tgtTex) return tgtTex; const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d')!; for (const [r, f] of [[126, '#23282c'], [118, '#f1f0ea'], [92, '#d4543a'], [66, '#f1f0ea'], [40, '#d4543a'], [16, '#ffc400']] as const) { x.fillStyle = f; x.beginPath(); x.arc(128, 128, r, 0, 7); x.fill(); } tgtTex = new THREE.CanvasTexture(c); tgtTex.colorSpace = THREE.SRGBColorSpace; tgtTex.userData.shared = true; return tgtTex; }

export class Task {
  state: 'run' | 'ok' | 'fail' = 'run'; left = -1; g = new THREE.Group(); marks: XZ[] = []; title = ''; count = ''; R: Roam; protected sol: Solid[] = []; why = '';
  constructor(R: Roam) { this.R = R; R.city.scene.add(this.g); }
  protected solid(s: Solid) { this.sol.push(this.R.city.solids.add(s)); return s; }
  update(dt: number) { if (this.left >= 0 && this.state === 'run') { const a = Math.ceil(this.left); this.left -= dt; if (this.left < 5 && Math.ceil(this.left) !== a) sound.click(); if (this.left <= 0) { this.left = 0; this.fail(L('Letelt az idő.', 'Time is up.')); } } }
  protected fail(w = '') { if (this.state === 'run') { this.state = 'fail'; this.why = w; } } protected ok() { if (this.state === 'run') this.state = 'ok'; }
  hit(_s: Solid, _v: number) {} event(_t: string, _e: any) {}
  end() { this.g.removeFromParent(); this.g.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry && !m.userData.keep) m.geometry.dispose(); }); this.R.city.solids.drop(this.sol); this.R.m.targets.length = 0; this.R.m.barrier = null; }
}
/** dribble through gates against the clock */
export class RunTask extends Task {
  i = 0; pts: XZ[]; b: THREE.Group; b2: THREE.Group;
  constructor(R: Roam, d: Extract<TaskDef, { k: 'run' }>) {
    super(R); this.pts = d.pts; this.left = d.time; this.title = L('Vezesd végig a labdát a kapukon', 'Dribble through every gate'); this.b = beacon(1.7, 3); this.b2 = beacon(1.2, 1.2, '#f1f0ea'); this.g.add(this.b, this.b2); if (d.cones !== false) { const cg = coneGeo(); for (let i = 0; i < d.pts.length; i++) { const p = d.pts[i], q = d.pts[i + 1] ?? d.pts[i - 1] ?? p, a = Math.atan2(q[0] - p[0], q[1] - p[1]) + Math.PI / 2; for (const s of [-1, 1]) { const m = new THREE.Mesh(cg, sceneryMaterial()); m.position.set(p[0] + Math.sin(a) * 1.75 * s, 0.01, p[1] + Math.cos(a) * 1.75 * s); m.castShadow = true; this.g.add(m); this.solid(cyl(m.position.x, m.position.z, 0.15, 0.5, { tag: 'cone', e: 0.3 })); } } } this.show();
  }
  private show() { const p = this.pts[this.i], q = this.pts[this.i + 1]; if (p) this.b.position.set(p[0], 0, p[1]); this.b2.visible = !!q; if (q) this.b2.position.set(q[0], 0, q[1]); this.marks = p ? [p] : []; this.count = `${this.i}/${this.pts.length}`; }
  update(dt: number) { super.update(dt); this.b.userData.t.value += dt; const p = this.pts[this.i], b = this.R.m.ball.p, h = this.R.hero; if (p && this.state === 'run' && dist2(b.x, b.z, p[0], p[1]) < 1.75 && dist2(h.x, h.z, p[0], p[1]) < 4.5) { this.i++; sound.pick(); if (this.i >= this.pts.length) { this.count = `${this.i}/${this.pts.length}`; this.ok(); } else this.show(); } }
}
/** hit painted boards with the ball */
export class HitTask extends Task {
  L: { m: THREE.Mesh; s: Solid; done: number; p: { x: number; y: number; z: number } }[] = []; n: number;
  constructor(R: Roam, d: Extract<TaskDef, { k: 'hit' }>) { super(R); this.left = d.time; this.n = d.boards.length; this.title = L('Találd el az összes céltáblát', 'Hit every target board'); for (const [x, y, z, h, r] of d.boards) { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.08, 40).rotateX(Math.PI / 2), [new THREE.MeshStandardMaterial({ color: '#23282c' }), new THREE.MeshStandardMaterial({ map: targetTexture(), roughness: 0.6, emissive: '#ffffff', emissiveMap: targetTexture(), emissiveIntensity: 0.12 }), new THREE.MeshStandardMaterial({ map: targetTexture() })]); m.position.set(x, y, z); m.rotation.y = h; m.castShadow = true; this.g.add(m); const s = this.solid(box(x, z, r * 2, 0.14, 1, { a: h, y0: y - r, y1: y + r, tag: 'target', e: 0.35, soft: y - r > 1.6 })); this.L.push({ m, s, done: 0, p: { x, y, z } }); } this.sync(); }
  private sync() { const o = this.L.filter((q) => !q.done); this.R.m.targets = o.map((q) => q.p); this.marks = o.map((q) => [q.p.x, q.p.z]); this.count = `${this.n - o.length}/${this.n}`; }
  hit(s: Solid) { const q = this.L.find((o) => o.s === s && !o.done); if (!q) return; const b = this.R.m.ball.p; if (hyp(b.y - q.p.y, dist2(b.x, b.z, q.p.x, q.p.z)) > (s.y1 - s.y0) / 2 + 0.2) return; q.done = 0.001; s.off = true; sound.post(); sound.pick(); this.sync(); if (this.L.every((o) => o.done)) this.ok(); }
  update(dt: number) { super.update(dt); for (const q of this.L) if (q.done) { q.done += dt; q.m.rotation.x = Math.min(1.4, q.done * 5); q.m.position.y = q.p.y - Math.max(0, q.done - 0.2) ** 2 * 9; if (q.m.position.y < -1) q.m.visible = false; } }
}
/** strikes from a chalk line: the crossbar, or a free kick over a wall */
export class ShotTask extends Task {
  tries: number; need: number; got = 0; used = 0; x: number; z = 0; bar: boolean; private wait = 0; private armed = true; private inNet = false;
  constructor(R: Roam, d: Extract<TaskDef, { k: 'bar' | 'fk' }>) {
    super(R); this.bar = d.k === 'bar'; this.tries = d.tries; this.need = d.n; const p = R.city.cfg, gx = -p.L / 2; this.x = gx + Math.min(d.dist, p.L - 2); this.title = this.bar ? L('Találd el a keresztlécet a vonal mögül', 'Hit the crossbar from behind the line') : L('Szabadrúgásgól a sorfal fölött', 'Score a free kick over the wall'); const ln = new THREE.Mesh(new THREE.PlaneGeometry(0.12, p.W - 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffc400', transparent: true, opacity: 0.9, depthWrite: false })); ln.position.set(this.x, 0.03, 0); this.g.add(ln);
    if (d.k === 'fk') { const wx = gx + Math.max(4.2, d.dist - 6.2); for (let i = 0; i < d.wall; i++) { const z = (i - (d.wall - 1) / 2) * 0.62; const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 1.15, 6, 14), new THREE.MeshStandardMaterial({ color: '#d4543a', roughness: 0.5 })); m.position.set(wx, 0.86, z); m.castShadow = true; const hd = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), m.material); hd.position.set(wx, 1.72, z); hd.castShadow = true; this.g.add(m, hd); this.solid(box(wx, z, 0.5, 0.6, 1.8, { tag: 'dummy', e: 0.25 })); } R.m.barrier = { x: wx, h: 2.05 }; R.m.targets = [{ x: gx, y: p.goalH - 0.45, z: p.goalHalfW - 0.4 }, { x: gx, y: p.goalH - 0.45, z: -p.goalHalfW + 0.4 }]; } else R.m.targets = [{ x: gx, y: p.goalH + 0.04, z: 0, pull: 0.62 }]; this.marks = [[gx, 0]]; this.reset(); this.sync();
  }
  private sync() { this.count = `${this.got}/${this.need} · ${L('lövés', 'shots')}: ${this.used}/${this.tries}`; }
  private reset() { const R = this.R, h = R.hero; R.m.ball.place(this.x + 0.5, 0); h.x = this.x + 1.9; h.z = 0.4; h.vx = h.vz = 0; h.h = -Math.PI / 2; h.act = null; R.m.owner = null; R.yaw = -Math.PI / 2; R.pitch = 0.12; this.armed = true; this.inNet = false; this.wait = 0; R.v.cut(); }
  event(t: string, e: any) { if (t === 'post' && this.bar && e.own && !this.armed && this.wait > 0 && !this.inNet) { this.inNet = true; this.score(); } }
  private score() { this.got++; sound.pick(); sound.roar(0.5); this.R.people.cheer(); this.sync(); if (this.got >= this.need) this.ok(); }
  update(dt: number) { super.update(dt); if (this.state !== 'run') return; const R = this.R, b = R.m.ball, gx = -R.city.cfg.L / 2; if (this.armed) { const l = R.m.last; if (l && l.kind === 'shot' && b.speed > 7) { this.armed = false; this.wait = 3.2; this.used++; this.sync(); if (b.p.x < this.x - 0.6) { this.used--; this.sync(); R.toast(L('A vonal mögül lőj!', 'Shoot from behind the line!')); this.reset(); } } else if (b.p.x < this.x - 1.4 || dist2(b.p.x, b.p.z, R.hero.x, R.hero.z) > 9) this.reset(); } else { this.wait -= dt; if (!this.bar && !this.inNet && b.p.x < gx - 0.05 && Math.abs(b.p.z) < R.city.cfg.goalHalfW && b.p.y < R.city.cfg.goalH) { this.inNet = true; sound.net(); this.score(); } if (this.state === 'run' && this.wait <= 0) { if (this.used >= this.tries && this.got < this.need) this.fail(L('Elfogytak a lövések.', 'No shots left.')); else this.reset(); } } }
}
/** what lies on the ground in a search */
function thingMesh(k?: 'cloth' | 'orange' | 'coco' | 'lamp') { const S = (col: string, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color: col, roughness: 0.6, ...o }); let m: THREE.Mesh; if (k === 'cloth') { const g = new THREE.PlaneGeometry(0.9, 0.7, 14, 12).rotateX(-Math.PI / 2), p = g.getAttribute('position'); for (let i = 0; i < p.count; i++) p.setY(i, 0.05 + 0.05 * Math.sin(p.getX(i) * 13 + 1) * Math.cos(p.getZ(i) * 11) + 0.04 * Math.sin(p.getZ(i) * 19)); g.computeVertexNormals(); m = new THREE.Mesh(g, S(['#f1f0ea', '#7fb0d8', '#d4543a', '#f0c94a'][Math.floor(Math.random() * 4)], { side: THREE.DoubleSide, roughness: 0.95 })); } else if (k === 'lamp') { m = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.34, 12), S('#ffd9a0', { emissive: '#ff9a3c', emissiveIntensity: 1.6 })); m.position.y = 0.19; } else { const r = k === 'coco' ? 0.13 : k === 'orange' ? 0.075 : 0.11; m = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), S(k === 'orange' ? '#f08a1c' : k === 'coco' ? '#6b8f3a' : '#f1f0ea')); m.position.y = r + 0.012; } return m; }
/** find things lying around */
export class FindTask extends Task {
  it: { p: XZ; m: THREE.Object3D; got: boolean }[]; b: THREE.Group;
  constructor(R: Roam, d: Extract<TaskDef, { k: 'find' }>) { super(R); this.left = d.time ?? -1; this.title = ls(d.what); this.b = beacon(1.1, 2.2); this.it = d.items.map((p) => { const m = thingMesh(d.as); const g = new THREE.Group(); m.castShadow = true; const bc = beacon(0.5, 1.5); g.add(m, bc); g.position.set(p[0], 0, p[1]); g.userData.t = bc.userData.t; this.g.add(g); return { p, m: g, got: false }; }); this.sync(); }
  private sync() { const o = this.it.filter((q) => !q.got); this.marks = o.map((q) => q.p); this.count = `${this.it.length - o.length}/${this.it.length}`; if (!o.length) this.ok(); }
  update(dt: number) { super.update(dt); const h = this.R.hero; for (const q of this.it) { q.m.userData.t.value += dt; if (!q.got && dist2(h.x, h.z, q.p[0], q.p[1]) < 1.15) { q.got = true; q.m.visible = false; sound.pick(); this.sync(); } } }
}
/** walk over and tell somebody something */
export class TalkTask extends Task {
  to: string; lines: LS[]; b: THREE.Group; constructor(R: Roam, d: Extract<TaskDef, { k: 'talk' }>) { super(R); this.to = d.to; this.lines = d.lines; const a = R.npcs.get(d.to)!; this.title = L('Keresd meg: ', 'Find ') + a.name; this.marks = [[a.x, a.z]]; this.b = beacon(1.2, 2.8); this.b.position.set(a.x, 0, a.z); this.g.add(this.b); } update(dt: number) { super.update(dt); this.b.userData.t.value += dt; } done() { this.ok(); }
}
/** keepy-uppy: strike when the ring closes */
export class JuggleTask extends Task {
  n = 0; need: number; u = 0; T = 1.05; h = 1.15; phase: 'go' | 'drop' = 'go'; foot = 1; lives = 3; private ok1 = false; private pressT = 0; private dropT = 0; private side = 0; private x0 = -JUG.x; private y0 = JUG.y; private q = 1;
  constructor(R: Roam, d: Extract<TaskDef, { k: 'jug' }>) { super(R); this.need = d.n; this.title = L('Dekázz! Akkor nyomd meg a passzt, amikor a gyűrű összeér.', 'Keepy-uppies! Press pass when the ring closes.'); this.count = `0/${this.need}`; R.hero.vx = R.hero.vz = 0; R.juggling = true; this.u = 0; }
  /** 0..1: how close the ball is to the boot */
  get ring() { return this.u; }
  /** a press a moment too early still counts: the boot then meets the ball on time */
  press() { if (this.phase !== 'go' || this.ok1 || this.pressT > 0) return; const late = (this.u - 1) * this.T, win = 0.14 - Math.min(0.045, this.n * 0.0018); if (Math.abs(late) < win) { this.ok1 = true; this.q = 1 - Math.abs(late) / win; if (late >= 0) this.touch(); } else if (late < -0.16) this.pressT = 0.18; /* far too early: ignored once per ball */ }
  private touch() {
    const [x, y] = this.at(); this.ok1 = false; this.n++; this.count = `${this.n}/${this.need}`; sound.touch(); if (this.n % 10 === 0) this.R.people.cheer(0.6); this.T = clamp(1.05 - this.n * 0.012 + (Math.random() - 0.5) * 0.12, 0.66, 1.1); this.h = 0.45 + this.T * this.T * 0.75; this.x0 = x; this.y0 = y; this.u = 0; this.foot = -this.foot; this.side = (Math.random() - 0.5) * 0.12 * (1.4 - this.q); this.R.T.st.jug = Math.max(this.R.T.st.jug, this.n); if (this.n >= this.need) this.ok();
  }
  /** the ball beside and above the player's standing point */
  private at(): [number, number, number] { const u = Math.min(1.25, this.u); return [this.x0 + (this.foot * JUG.x + this.side - this.x0) * u, Math.max(0.11, this.y0 + (JUG.y - this.y0) * u + 4 * this.h * u * (1 - u)), JUG.z + JUG.out * 4 * u * Math.max(0, 1 - u)]; }
  update(dt: number) {
    super.update(dt); const R = this.R, h = R.hero, b = R.m.ball; if (this.state !== 'run') return; h.vx = h.vz = 0; this.pressT -= dt; const fx = Math.sin(h.h), fz = Math.cos(h.h), rx = fz, rz = -fx, S = R.v.hum[0]!.anim.scale;
    const a = (h.act ??= Object.assign(R.m.mk(h, 'celebrate', 0, 99, 0, 0), { clip: 'juggle', done: true })), pose = (foot: number, t: number) => { a.foot = foot > 0 ? 'L' : 'R'; a.t = clamp(t, JUG.left - 0.25, JUG.left + 0.3); };
    if (this.phase === 'drop') { this.dropT -= dt; a.t = Math.min(JUG.left + 0.3, a.t + dt); b.p.y = Math.max(0.11, b.p.y - dt * 3.5); b.p.x += fx * dt * 1.4; b.p.z += fz * dt * 1.4; if (this.dropT <= 0) { if (--this.lives <= 0) { this.fail(L('Háromszor leesett.', 'You dropped it three times.')); return; } this.phase = 'go'; this.u = 0; this.T = 1.05; this.h = 1.15; this.x0 = -this.foot * JUG.x; this.y0 = JUG.y; this.side = 0; this.n = Math.max(0, this.n - 5); this.count = `${this.n}/${this.need}`; } return; }
    this.u += dt / this.T; if (this.ok1 && this.u >= 1) { this.touch(); if (this.state !== 'run') return; } const to = (1 - this.u) * this.T, [x, y, z] = this.at(); if (to < 0.25) pose(this.foot, JUG.left - to); else pose(-this.foot, JUG.left + this.u * this.T);
    b.p.x = h.x + (fx * z + rx * x) * S; b.p.z = h.z + (fz * z + rz * x) * S; b.p.y = Math.max(0.11, y * S); b.v.x = b.v.y = b.v.z = 0; b.w.x = -rx * 6; b.w.y = 0; b.w.z = -rz * 6; if (this.u > 1.14) { this.ok1 = false; this.phase = 'drop'; this.dropT = 1.0; sound.bounce(4); }
  }
  end() { this.R.juggling = false; this.R.hero.act = null; super.end(); }
}
export function makeTask(R: Roam, d: TaskDef): Task { switch (d.k) { case 'run': return new RunTask(R, d); case 'hit': return new HitTask(R, d); case 'bar': case 'fk': return new ShotTask(R, d); case 'jug': return new JuggleTask(R, d); case 'find': return new FindTask(R, d); case 'talk': return new TalkTask(R, d); default: throw new Error('played on the pitch'); } }
