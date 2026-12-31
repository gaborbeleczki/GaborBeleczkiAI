import * as THREE from 'three';
import { app } from '../game/app.ts';
import { clamp, damp, smooth } from '../core/math.ts';
import { h } from '../ui/dom.ts';
import { sound } from '../audio/audio.ts';
import { Earth } from '../render/earth.ts';
import type { Mood } from '../render/engine.ts';
import { BALLS, BallView } from '../render/props.ts';
import type { Tod } from '../render/sky.ts';
import type { CityDef } from './city.ts';

const D = Math.PI / 180;
export const onGlobe = (lat: number, lon: number, r = 1) => { const a = lat * D, b = lon * D; return new THREE.Vector3(Math.cos(a) * Math.sin(b) * r, Math.sin(a) * r, Math.cos(a) * Math.cos(b) * r); };
/** how far the sun has moved on since noon in the chosen city, in degrees */
const PAST: Record<Tod, number> = { day: 26, golden: 70, dusk: 85, night: 151 };
function arcOf(a: THREE.Vector3, b: THREE.Vector3, lift: number) { const P: THREE.Vector3[] = [], w = a.angleTo(b), s = Math.sin(w) || 1; for (let i = 0; i <= 64; i++) { const t = i / 64, p = a.clone().multiplyScalar(Math.sin((1 - t) * w) / s).add(b.clone().multiplyScalar(Math.sin(t * w) / s)); P.push(p.normalize().multiplyScalar(1.006 + Math.sin(Math.PI * t) * lift)); } return new THREE.CatmullRomCurve3(P); }
const LINE = 'varying float u; void main(){ u=uv.x; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }';
const near = (from: number, to: number) => to + Math.round((from - to) / 360) * 360;

/** Pick a city on the earth; the ball flies there and the camera dives into the clouds after it. */
export class Globe {
  scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(32, 1, 0.02, 60); g = new THREE.Group(); earth = new Earth(); lat = 30; lon = 10; tla = 30; tlo = 10; dist = 4.4; el: HTMLElement; mist: HTMLElement; pins: { c: CityDef; e: HTMLElement; v: THREE.Vector3; open: boolean; sx: number; sy: number; vis: boolean }[] = []; from: CityDef; sel: CityDef; curve: THREE.CatmullRomCurve3 | null = null; shift = 0; private way: THREE.Mesh[] = []; private ball = new BallView(BALLS[0], 0.024); private clock = -1; private haste = 1; private done: (() => void) | null = null; private down: { x: number; y: number } | null = null; private sun = { lon: 0, to: 0 }; private key = new THREE.DirectionalLight('#fff4e2', 3.4); private hop = 1; private q = new THREE.Quaternion(); private keep: number[]; private idle = 0; private at: Tod = 'day';
  constructor(cities: CityDef[], from: CityDef, isOpen: (c: CityDef) => boolean, onPick: (c: CityDef) => void) {
    this.from = this.sel = from; const e = app.eng; this.keep = [e.exposure, e.bloom, e.adapt, e.vignette]; this.scene.background = new THREE.Color(0); this.scene.userData.mood = { ao: [0.01, 0], look: { contrast: 1.34, sat: 1.12, shadow: [-0.004, 0, 0.012], film: 0.4 } } satisfies Mood; this.ball.mesh.visible = false; this.ball.mesh.castShadow = false; this.ball.mesh.renderOrder = 5; this.g.add(this.earth.root, this.ball.mesh); this.scene.add(this.g, this.key, new THREE.HemisphereLight('#c9dcff', '#8d99b0', 0.9)); void this.earth.load(e);
    this.mist = h('div.mist'); this.el = h('div.globe-pins'); for (const c of cities) { const open = isOpen(c), b = h('button.pin' + (open ? '' : '.shut'), { onclick: () => onPick(c) }, h('i'), h('span', null, c.name[app.set.lang === 'hu' ? 0 : 1])); this.pins.push({ c, e: b, v: onGlobe(c.lat, c.lon, 1.006), open, sx: 0, sy: 0, vis: false }); this.el.append(b); }
    this.el.onpointerdown = (e) => { if ((e.target as HTMLElement).closest('.pin')) return; this.down = { x: e.clientX, y: e.clientY }; this.el.setPointerCapture(e.pointerId); }; this.el.onpointermove = (e) => { if (!this.down || this.clock >= 0) return; this.idle = -4; const k = this.dist / 4.1; this.tlo -= (e.clientX - this.down.x) * 0.2 * k; this.tla = clamp(this.tla + (e.clientY - this.down.y) * 0.16 * k, -70, 75); this.down = { x: e.clientX, y: e.clientY }; }; this.el.onpointerup = () => (this.down = null);
    this.lat = this.tla = from.lat - 8; this.lon = this.tlo = from.lon - 24; this.sun.lon = this.sun.to = from.lon - PAST[from.tod]; this.ball.mesh.quaternion.setFromEuler(new THREE.Euler(0.4, 0.6, 0));
  }
  /** the sun goes to where it stands at this hour in the chosen city */
  hour(t: Tod) { this.at = t; this.sun.to = near(this.sun.lon, this.sel.lon - PAST[t]); }
  select(c: CityDef, t: Tod = c.tod) {
    const tall = app.eng.w < app.eng.h; /* upright screens: the card covers the lower half, so the city has to come up */ this.sel = c; this.tla = clamp(Math.min((c.lat + this.from.lat) / 2 - 6, tall ? c.lat + 20 : 99), -40, 46); let d = c.lon - this.from.lon; if (d > 180) d -= 360; if (d < -180) d += 360; this.tlo = near(this.lon, this.from.lon + d * (tall ? 0.8 : 0.62)); this.hour(t); for (const m of this.way) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); m.removeFromParent(); } this.way = []; this.curve = null; if (c === this.from) return;
    const a = onGlobe(this.from.lat, this.from.lon), b = onGlobe(c.lat, c.lon), w = a.angleTo(b); this.curve = arcOf(a, b, 0.02 + w * 0.11); this.hop = clamp(w * 1.05, 0.42, 1); const add = (r: number, fs: string, add2 = false) => { const m = new THREE.Mesh(new THREE.TubeGeometry(this.curve!, 160, r, 6), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: add2 ? THREE.AdditiveBlending : THREE.NormalBlending, toneMapped: false, uniforms: { t: { value: 0 }, k: { value: 0 }, n: { value: Math.max(5, Math.round(w * 26)) } }, vertexShader: LINE, fragmentShader: `varying float u; uniform float t,k,n; void main(){ ${fs} }` })); m.renderOrder = 4; this.g.add(m); this.way.push(m); };
    add(0.0032, 'if(u<k) discard; float d=fract(u*n-t); float a=smoothstep(.62,.56,d)*smoothstep(0.,.05,d); gl_FragColor=vec4(vec3(3.4,2.2,.12),a);'); add(0.0016 + 0.0016 * this.hop, 'if(u>k) discard; float a=pow(smoothstep(k-.55,k,u),2.6)*smoothstep(k+.001,k-.03,u); gl_FragColor=vec4(mix(vec3(.9,.5,.12),vec3(1.5,1.32,1.),a)*a,1.);', true);
  }
  /** resolves when the camera is inside the clouds */
  flight(): Promise<void> { return new Promise((r) => { if (!this.curve) return r(); this.clock = 0; /* a tap or any key makes it quick */ this.haste = 1; const hurry = () => { if (this.clock > 0.5) this.haste = 5; }, stop = () => { removeEventListener('pointerdown', hurry); removeEventListener('keydown', hurry); r(); }; addEventListener('pointerdown', hurry); addEventListener('keydown', hurry); this.done = stop; this.mist.className = 'mist ' + this.at; this.ball.mesh.visible = true; sound.kick(26); this.el.classList.add('fly'); }); }
  private look(to: THREE.Quaternion, p: THREE.Vector3, at: THREE.Vector3, up: THREE.Vector3) { to.setFromRotationMatrix(new THREE.Matrix4().lookAt(p, at, up)); }
  frame(dt: number) {
    const e = app.eng, asp = e.w / e.h, C = this.cam; this.earth.update(dt); this.idle += dt; if (this.clock < 0 && this.idle > 3 && !this.down) this.tlo += dt * 0.35 * Math.sin(this.idle * 0.12); this.sun.lon = damp(this.sun.lon, this.sun.to, 2, dt); const S = onGlobe(13, this.sun.lon); this.earth.sun.copy(S); this.key.position.copy(S).multiplyScalar(10);
    this.lat = damp(this.lat, this.tla, 3.6, dt); this.lon = damp(this.lon, this.tlo, 3.6, dt); this.dist = damp(this.dist, asp < 1 ? 5.9 : 4.1, 2.4, dt); const d = onGlobe(this.lat, this.lon); C.position.copy(d).multiplyScalar(this.dist); this.look(C.quaternion, C.position, new THREE.Vector3(), new THREE.Vector3(0, 1, 0)); let fov = 32, off = 1, fog = 0; const trail = this.way[1] && (this.way[1].material as THREE.ShaderMaterial).uniforms, dash = this.way[0] && (this.way[0].material as THREE.ShaderMaterial).uniforms; if (dash) dash.t.value += dt * 1.2;
    if (this.clock >= 0 && this.curve) {
      this.clock += dt * this.haste; const t = this.clock, u = smooth(0.35, 4.6, t), P = this.curve.getPointAt(u), T = this.curve.getTangentAt(Math.min(0.999, u)), N = P.clone().normalize(), side = T.clone().cross(N).normalize(), s = this.hop * (asp < 1 ? 1.25 : 1); trail.k.value = dash.k.value = u; this.ball.mesh.position.copy(P); this.ball.mesh.scale.setScalar(0.45 + 0.55 * this.hop); this.ball.spin({ x: side.x * -9, y: side.y * -9, z: side.z * -9 }, dt); this.ball.mesh.quaternion.copy(this.ball.q);
      // behind the ball and above it, so that the horizon with its thin blue air stays in the picture
      const c = P.clone().addScaledVector(T, -0.66 * s).addScaledVector(N, 0.4 * s).addScaledVector(side, 0.12 * s), at = P.clone().addScaledVector(T, 0.34 * s).addScaledVector(N, -0.02), a = smooth(0, 2.1, t), q2 = this.q; const r = THREE.MathUtils.lerp(C.position.length(), c.length(), a), dir = C.position.clone().normalize(), w = dir.angleTo(c.clone().normalize()), sn = Math.sin(w); if (sn > 1e-3) { const cn = c.clone().normalize(); dir.multiplyScalar(Math.sin((1 - a) * w) / sn).addScaledVector(cn, Math.sin(a * w) / sn); } C.position.copy(dir.normalize().multiplyScalar(r)); this.look(C.quaternion, C.position, at.multiplyScalar(smooth(0, 0.85, a)), new THREE.Vector3(0, 1, 0).lerp(N, smooth(0.1, 1, a)).normalize());
      // down through the clouds
      const z = smooth(4.1, 5.9, t); if (z > 0) { const B = onGlobe(this.sel.lat, this.sel.lon), T2 = this.curve.getTangentAt(0.999), top = B.clone().multiplyScalar(1.035).addScaledVector(T2, -0.02); this.look(q2, top.clone().multiplyScalar(1.2).addScaledVector(T2, -0.08), B, T2); C.position.lerp(top, z * z); C.quaternion.slerp(q2, z); } fov = 32 + 10 * a + 14 * z; off = 1 - a; fog = smooth(5.0, 5.75, t); if (t > 5.85) { const f = this.done; this.done = null; f?.(); }
    }
    this.mist.style.opacity = String(fog); C.fov = fov; C.aspect = asp; if (asp > 1.15) C.setViewOffset(e.w, e.h, e.w * this.shift * off, 0, e.w, e.h); else C.setViewOffset(e.w, e.h, 0, e.h * 0.15 * off, e.w, e.h); C.updateProjectionMatrix(); C.updateMatrixWorld(); const dark = smooth(0.12, -0.3, C.position.clone().normalize().dot(S)); e.exposure = 0.5 + 0.62 * dark; e.bloom = 1.1 + 0.3 * dark; e.adapt = 0; e.vignette = 0.22; e.render(this.scene, C, dt); this.labels();
  }
  private labels() {
    const W = this.el.clientWidth, H = this.el.clientHeight, eye = this.cam.position; for (const p of this.pins) { const q = p.v.clone(); p.vis = q.clone().normalize().dot(eye.clone().sub(q).normalize()) > 0.06; q.project(this.cam); p.sx = (q.x * 0.5 + 0.5) * W; p.sy = (0.5 - q.y * 0.5) * H; p.e.style.transform = `translate(${p.sx}px,${p.sy}px)`; p.e.classList.toggle('back', !p.vis); p.e.classList.toggle('on', p.c === this.sel); p.e.classList.toggle('orig', p.c === this.from); }
    for (const p of this.pins) p.e.classList.toggle('lft', this.pins.some((o) => o !== p && o.vis && o.sx - p.sx > 0 && o.sx - p.sx < 120 && Math.abs(o.sy - p.sy) < 26));
  }
  dispose() { const e = app.eng; [e.exposure, e.bloom, e.adapt, e.vignette] = this.keep; this.el.remove(); this.mist.remove(); this.earth.dispose(); this.scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material)?.dispose?.(); }); }
}
