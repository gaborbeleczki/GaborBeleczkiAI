/** Photo mode: the world stops, the camera is yours. Focus, lens, film and format, and a picture averaged from many frames. */
import * as THREE from 'three';
import { sound } from '../audio/audio.ts';
import { clamp, damp } from '../core/math.ts';
import { app } from '../game/app.ts';
import { TouchPad } from '../game/input.ts';
import { LOOKS, type Look } from '../render/grade.ts';
import type { MatchView } from '../render/matchview.ts';
import { h, seg, slider } from './dom.ts';
import { getLang, L } from './i18n.ts';

export interface Sight { name: string; /** its middle */ p: [number, number, number]; /** how tall it is, in metres */ s: number; have: boolean }
export interface PhotoHost {
  view: MatchView; /** the camera stays this close to one point and below this height */ at: { x: number; z: number }; reach: number; top: number; /** nothing solid there */ free(x: number, y: number, z: number): boolean; /** what is sharp at first */ look: [number, number, number];
  title: string; sub: string; sights?: Sight[]; /** a sight is on the picture for the first time: keep the small copy, say what it brought */ card?: (i: number, pic: string) => string; done(): void;
}
const FILMS: [[string, string], Look | null][] = [
  [['Eredeti', 'Original'], null], [['Arany', 'Gold'], LOOKS.gold], [['Nyár', 'Summer'], LOOKS.summer], [['Alkony', 'Dusk'], LOOKS.dusk], [['Neon', 'Neon'], LOOKS.neon],
  [['Dia', 'Slide'], { contrast: 1.5, sat: 1.36, shadow: [-0.008, 0, 0.018], high: [0.02, 0.01, -0.014], film: 0.7 }], [['Retró', 'Retro'], { contrast: 1.14, sat: 0.78, temp: 0.16, tint: 0.03, shadow: [0.012, 0.004, 0], high: [0.03, 0.014, -0.03], fade: 0.5, film: 0.3 }], [['Fekete-fehér', 'Black and white'], { contrast: 1.5, sat: 0, film: 0 }],
];
const SHAPES: [string, number][] = [['', 0], ['16:9', 16 / 9], ['3:2', 1.5], ['1:1', 1], ['4:5', 0.8], ['9:16', 9 / 16]], LONG = { low: 1600, medium: 1920, high: 2560, ultra: 3200 }, FRAMES = { low: 10, medium: 20, high: 36, ultra: 64 };
/** the page may hand files over through its host, directly, or not at all */
let hand: Promise<any> | null = null; const saver = () => (hand ??= (window as any).claude?.use ? Promise.resolve((window as any).claude.use('downloads')).catch(() => null) : Promise.resolve(undefined));
const v0 = new THREE.Vector3(), v1 = new THREE.Vector3(); let shots = 0;

export class PhotoMode {
  private o: PhotoHost; private v: MatchView; private el: HTMLElement; private frame: HTMLElement; private mark: HTMLElement; private tip: HTMLElement; private keep = { loop: app.loop, pause: app.ctl.onPause, touch: app.ctl.touch, cam: null as MatchView['camFn'] | null, hud: false, dof: app.eng.dof };
  private p = new THREE.Vector3(); private vel = new THREE.Vector3(); private yaw = 0; private pitch = 0; private fov = 50; private fovTo = 50; private blur = 0.34; private f = new THREE.Vector3(); private shape = 0; private busy = false; private print: HTMLElement | null = null; private seeT = 0; private urls: string[] = []; private zoomS: HTMLInputElement; private off: (() => void)[] = []; private offF = 0;
  constructor(o: PhotoHost) {
    this.o = o; const v = (this.v = o.view), E = app.eng, d = v.cam.getWorldDirection(v0), R = v.root.position; this.p.copy(v.cam.position).sub(R); this.p.y = clamp(this.p.y, 0.25, o.top); this.yaw = Math.atan2(d.x, d.z); this.pitch = Math.asin(clamp(d.y, -1, 1)); this.fov = this.fovTo = clamp(v.cam.fov, 14, 90); this.f.set(...o.look); this.keep.cam = v.camFn; this.keep.hud = v.hudHidden; v.camFn = () => this.pose(); v.still = true; v.hudHidden = true; void saver();
    const row = (s: string, c: any) => h('label', null, h('span', null, s), c), unfocus = () => (document.activeElement as HTMLElement | null)?.blur?.(); const films = h('div.chips', null, FILMS.map(([n, k], i) => h('button.chip' + (i ? '' : '.on'), { type: 'button', onclick: (e: any) => { films.querySelectorAll('.on').forEach((x: Element) => x.classList.remove('on')); e.currentTarget.classList.add('on'); E.film = k; sound.click(); unfocus(); } }, n[getLang() === 'hu' ? 0 : 1])));
    this.zoomS = slider(this.zoomOf(this.fov), (x) => (this.fovTo = 90 * (12 / 90) ** x), { label: 'zoom', step: 0.005 }); const hasKeys = app.ctl.device !== 'touch';
    this.el = h('div.photo', null, (this.frame = h('div.ph-frame.full', null, h('i'), h('i'), h('i'), h('i'))), (this.mark = h('div.ph-focus')), (this.tip = h('div.ph-tip')),
      h('div.ph-ui.ph-top', null, h('button.btn', { type: 'button', onclick: () => this.close() }, L('Vissza', 'Back')), hasKeys ? h('p', null, h('kbd', null, 'W A S D'), L(' mozgás ', ' move '), h('kbd', null, 'Q'), ' ', h('kbd', null, 'E'), L(' le, fel ', ' down, up '), h('kbd', null, L('Görgő', 'Wheel')), L(' zoom ', ' zoom '), h('kbd', null, 'H'), L(' panel ', ' panel ')) : h('p', null, L('Koppints arra, ami éles legyen. Két ujjal zoomolhatsz.', 'Tap what should be sharp. Pinch to zoom.')), h('button.btn.ph-set', { type: 'button', onclick: () => this.el.classList.toggle('open') }, L('Beállítások', 'Settings'))),
      h('div.ph-ui.ph-panel', null, hasKeys ? h('p.hint', null, L('Húzással nézel körül, kattintással élességet állítasz.', 'Drag to look around, click to set the focus.')) : null, h('div.ph-row', null, h('span', null, 'Film'), films), row('Zoom', this.zoomS), row(L('Elmosódás', 'Blur'), slider(this.blur, (x) => (this.blur = x), { label: 'blur', step: 0.01 })), row(L('Fény', 'Light'), slider(0, (x) => (E.push = 2 ** x), { label: 'light', min: -2, max: 2, step: 0.05 })), row(L('Döntés', 'Tilt'), slider(0, (x) => (v.roll = Math.abs(x) < 0.02 ? 0 : -x), { label: 'tilt', min: -0.6, max: 0.6, step: 0.01 })), h('div.ph-row', null, h('span', null, L('Képarány', 'Format')), seg(SHAPES.map(([s], i) => [i, s || L('Teljes', 'Full')] as [number, string]), 0, (i) => { this.shape = i; this.fit(); unfocus(); }))),
      h('button.ph-ui.ph-shot', { type: 'button', 'aria-label': L('Fotó készítése', 'Take the photo'), onclick: () => { unfocus(); void this.shoot(); } }, h('i')));
    app.ui.append(this.el); this.input(); app.ctl.touch = null; if (app.ctl.device === 'touch') { const tp = new TouchPad(this.el, 'match', () => {}); tp.label({}); app.ctl.touch = tp; } app.ctl.onPause = () => (this.print ? this.again() : this.close()); app.loop = (dt) => this.tick(dt); this.fit(); sound.click();
  }
  private zoomOf = (f: number) => Math.log(f / 90) / Math.log(12 / 90);
  private dir(out = v0) { const c = Math.cos(this.pitch); return out.set(Math.sin(this.yaw) * c, Math.sin(this.pitch), Math.cos(this.yaw) * c); }
  /** metres to the sharp plane, and the radius of the lens opening */
  private get dist() { return Math.max(0.35, v1.copy(this.f).sub(this.p).dot(this.dir())); } private get lens() { return this.blur < 0.02 ? 0 : this.blur ** 2 * 0.13; }
  private pose() { const d = this.dir(), k = clamp(this.dist, 2, 12), p = this.p; return { p: [p.x, p.y, p.z] as [number, number, number], t: [p.x + d.x * k, p.y + d.y * k, p.z + d.z * k] as [number, number, number], fov: this.fov, sm: 99, st: 99, yaw: this.yaw }; }
  /** the part of the screen that ends up on the picture */
  private fit() { const W = this.el.clientWidth || innerWidth, H = this.el.clientHeight || innerHeight, a = SHAPES[this.shape][1] || W / H, w = Math.min(W, H * a), k = w / a; this.frame.style.width = w + 'px'; this.frame.style.height = k + 'px'; this.frame.classList.toggle('full', !this.shape); return { w, h: k, W, H }; }

  private input() {
    const el = this.el, P = new Map<number, { x: number; y: number; far: number; t: number }>(), on = (t: EventTarget, e: string, f: any, o?: any) => { t.addEventListener(e, f, o); this.off.push(() => t.removeEventListener(e, f, o)); }; let pinch = 0, mx = 0, my = 0;
    on(el, 'pointerdown', (e: PointerEvent) => { if (this.busy || this.print || (e.target as HTMLElement).closest('.ph-ui,.tp-zone')) return; (document.activeElement as HTMLElement | null)?.blur?.(); P.set(e.pointerId, { x: e.clientX, y: e.clientY, far: 0, t: performance.now() }); pinch = 0; try { el.setPointerCapture(e.pointerId); } catch { /* old browser */ } });
    on(el, 'pointermove', (e: PointerEvent) => {
      const q = P.get(e.pointerId); if (!q) return; const dx = e.clientX - q.x, dy = e.clientY - q.y; q.x = e.clientX; q.y = e.clientY; q.far += Math.abs(dx) + Math.abs(dy); if (P.size === 1) { if (q.far > 5) this.turn(dx, dy, e.pointerType === 'mouse' ? 1.5 : 2); return; }
      const [a, b] = [...P.values()], D = Math.hypot(a.x - b.x, a.y - b.y), X = (a.x + b.x) / 2, Y = (a.y + b.y) / 2; if (pinch) { this.fovTo = clamp(this.fovTo * (pinch / Math.max(20, D)), 12, 90); const k = (this.dist * Math.tan((this.fov * Math.PI) / 360) * 2) / innerHeight, c = Math.cos(this.yaw), s = Math.sin(this.yaw); this.move(c * (X - mx) * k, (Y - my) * k, -s * (X - mx) * k); } pinch = D; mx = X; my = Y;
    });
    const up = (e: PointerEvent) => { const q = P.get(e.pointerId); P.delete(e.pointerId); pinch = 0; if (q && q.far < 6 && performance.now() - q.t < 420 && e.type === 'pointerup') this.focusAt(e.clientX, e.clientY); }; on(el, 'pointerup', up); on(el, 'pointercancel', up);
    on(el, 'wheel', (e: WheelEvent) => { if (this.busy || this.print) return; this.fovTo = clamp(this.fovTo * (e.deltaY > 0 ? 1.09 : 1 / 1.09), 12, 90); this.zoomS.value = String(this.zoomOf(this.fovTo)); }, { passive: true }); on(window, 'resize', () => this.fit());
    on(window, 'keydown', (e: KeyboardEvent) => { if (e.repeat || this.busy) return; if (e.code === 'KeyH' && !this.print) el.classList.toggle('bare'); if (e.code === 'Enter' && !this.onButton() && !this.print) void this.shoot(); });
  }
  private onButton() { return !!(document.activeElement as HTMLElement | null)?.closest?.('.ph-ui,.ph-print'); }
  private turn(dx: number, dy: number, k: number) { const s = (k * this.fov * Math.PI) / 180 / innerHeight; this.yaw -= dx * s; this.pitch = clamp(this.pitch - dy * s, -1.45, 1.45); }
  /** slide along walls instead of going through them */
  private move(x: number, y: number, z: number) { const { p, o } = this, ok = (a: number, b: number, c: number) => Math.hypot(a - o.at.x, c - o.at.z) < o.reach && b > 0.2 && b < o.top && o.free(a, b, c); if (ok(p.x + x, p.y + y, p.z + z)) { p.x += x; p.y += y; p.z += z; return; } if (ok(p.x + x, p.y, p.z)) p.x += x; if (ok(p.x, p.y, p.z + z)) p.z += z; if (ok(p.x, p.y + y, p.z)) p.y += y; }
  private focusAt(cx: number, cy: number) {
    const W = this.el.clientWidth, H = this.el.clientHeight, d = app.eng.depthAt(cx / W, 1 - cy / H), cam = this.v.cam, t = Math.tan((cam.fov * Math.PI) / 360); this.f.set(((cx / W) * 2 - 1) * t * cam.aspect * d, (1 - (cy / H) * 2) * t * d, -d).applyMatrix4(cam.matrixWorld).sub(this.v.root.position); this.mark.style.left = cx + 'px'; this.mark.style.top = cy + 'px'; this.mark.classList.remove('on'); void this.mark.offsetWidth; this.mark.classList.add('on'); setTimeout(() => this.mark.classList.remove('on'), 60); sound.click();
  }

  private tick(dt: number) {
    const c = app.ctl, E = app.eng, D = this.dir(), pad = c.device === 'pad', k = c.keys, up = (k.has('KeyE') || (pad && c.down.sprint) ? 1 : 0) - (k.has('KeyQ') || (pad && c.down.close) ? 1 : 0), sp = (k.has('ShiftLeft') || k.has('ShiftRight') ? 11 : 3.6) * clamp(this.fov / 50, 0.35, 1.2); if (!this.print && !this.busy) {
      const hx = Math.sin(this.yaw), hz = Math.cos(this.yaw); v1.set(D.x * c.iy - hz * c.ix, D.y * c.iy + up, D.z * c.iy + hx * c.ix).multiplyScalar(sp); this.vel.set(damp(this.vel.x, v1.x, 9, dt), damp(this.vel.y, v1.y, 9, dt), damp(this.vel.z, v1.z, 9, dt)); if (this.vel.lengthSq() > 1e-5) this.move(this.vel.x * dt, this.vel.y * dt, this.vel.z * dt); if (pad) { const s = (this.fov / 50) * dt; this.yaw -= c.lx * 1.9 * s; this.pitch = clamp(this.pitch + c.ly * 1.4 * s, -1.45, 1.45); if (c.edge('shoot')) { this.close(); return; } } if (c.edge('pass') && !this.onButton()) { void this.shoot(); return; }
    } else if (this.print && pad && (c.edge('pass') || c.edge('shoot'))) this.again();
    this.fov = damp(this.fov, this.fovTo, 12, dt); const l = this.lens, d = this.dist; E.dof = l ? { d, k: ((l / d) * 1080) / Math.tan((this.fov * Math.PI) / 360) / 4, max: 24 } : null; E.still = dt; this.v.render(1, 0, false);
    // whatever is in the middle gets sharp once the old point has left the picture
    v1.copy(this.f).add(this.v.root.position).project(this.v.cam); const gone = v1.z > 1 || Math.abs(v1.x) > 1.05 || Math.abs(v1.y) > 1.05; if (gone && (this.offF -= dt) < 0) { this.offF = 0.25; const q = Math.min(400, E.depthAt(0.5, 0.5)); this.f.copy(this.p).addScaledVector(this.dir(), q); }
    if ((this.seeT -= dt) < 0) { this.seeT = 0.3; const s = this.o.sights?.[this.sees()[0]]; const x = s ? `${L('Képeslap', 'Postcard')}: ${s.name}` : ''; if (this.tip.textContent !== x) { this.tip.textContent = x; this.tip.classList.toggle('on', !!x); } }
  }
  /** sights that fill enough of the picture, stand free, and are not in the album yet */
  private sees(): number[] {
    const S = this.o.sights; if (!S) return []; const g = this.fit(), gx = g.w / g.W, gy = g.h / g.H, cam = this.v.cam, t = Math.tan((cam.fov * Math.PI) / 360), dir = cam.getWorldDirection(new THREE.Vector3()), r: number[] = []; S.forEach((s, i) => { if (s.have) return; v1.set(...s.p); const d = v1.clone().sub(cam.position).dot(dir); if (d < 1) return; v1.project(cam); if (Math.abs(v1.x) > gx * 0.88 || Math.abs(v1.y) > gy * 0.88 || s.s / (d * t * 2) / gy < 0.13) return; if (app.eng.depthAt((v1.x + 1) / 2, (v1.y + 1) / 2) > d - Math.max(s.s * 0.6, 2)) r.push(i); }); return r;
  }

  // ------------------------------------------------------------- the picture
  private async shoot() {
    if (this.busy || this.print) return; this.busy = true; const E = app.eng, cam = this.v.cam, hit = this.sees(), g = this.fit(), a = g.w / g.h, L1 = Math.min(LONG[E.q], app.ctl.device === 'touch' ? 1920 : 4096), w = Math.round((a >= 1 ? L1 : L1 * a) / 2) * 2, hh = Math.round((a >= 1 ? L1 / a : L1) / 2) * 2, bar = h('u'), dev = h('div.ph-dev', null, h('b', null, L('Előhívás', 'Developing')), h('div', null, bar)); sound.shutter(); app.loop = null; this.el.append(dev); await new Promise((q) => requestAnimationFrame(() => requestAnimationFrame(q)));
    const f0 = cam.fov, a0 = cam.aspect; cam.fov = (Math.atan(Math.tan((f0 * Math.PI) / 360) * (g.h / g.H)) * 360) / Math.PI; cam.aspect = a; cam.updateProjectionMatrix(); let blob: Blob | null = null; try { blob = await E.photo(this.v.scene, cam, { w, h: hh, n: FRAMES[E.q], focus: this.dist, lens: this.lens, step: (f) => (bar.style.transform = `scaleX(${f})`) }); } catch (e) { console.warn(e); }
    cam.fov = f0; cam.aspect = a0; cam.updateProjectionMatrix(); app.loop = (dt) => this.tick(dt); this.busy = false; if (!blob) { dev.remove(); sound.bad(); return; } await this.show(blob, hit); dev.remove();
  }
  private async show(blob: Blob, hit: number[]) {
    const url = URL.createObjectURL(blob), img = h('img', { alt: `${this.o.title}, ${this.o.sub}` }) as HTMLImageElement; this.urls.push(url); img.src = url; await img.decode().catch(() => {}); const file = `grund-${this.o.title.normalize('NFD').replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase()}-${++shots}.jpg`, note = h('p.hint', null, L('Jobb kattintással, telefonon hosszú érintéssel is elmentheted.', 'You can also save it with a right click, or a long press on a phone.'));
    const save = h('button.btn', { type: 'button', hidden: true, onclick: async () => { const d = await saver(); if (d === undefined) { const a = h('a', { href: url, download: file }); a.click(); return; } try { await d.save({ filename: file, data: blob }); note.textContent = L('Elmentve.', 'Saved.'); } catch (e: any) { if (e?.code !== 'declined') { save.hidden = true; note.textContent = L('Itt nem menthető gombbal. Kattints a képre jobb gombbal, vagy telefonon érintsd meg hosszan.', 'The button does not work here. Right-click the picture, or press it for a while on a phone.'); } } } }, L('Kép mentése', 'Save picture')); void saver().then((d) => (save.hidden = d === null));
    const got = hit.map((i) => { const s = this.o.sights![i]; s.have = true; const say = this.o.card?.(i, small(img)) ?? ''; return h('div.ph-stamp', null, h('small', null, L('Új képeslap', 'New postcard')), h('b', null, s.name), say ? h('span', null, say) : null); }); if (got.length) sound.good();
    this.print = h('div.ph-print', null, h('figure', null, img, h('figcaption', null, h('b', null, this.o.title), h('span', null, this.o.sub)), got), note, h('footer', null, save, h('button.btn.pri', { type: 'button', onclick: () => this.again() }, L('Új fotó', 'Take another')))); this.el.append(this.print!);
  }
  private again() { this.print?.remove(); this.print = null; (document.activeElement as HTMLElement | null)?.blur?.(); }
  close() {
    if (this.busy) return; const v = this.v, E = app.eng, k = this.keep; this.off.forEach((f) => f()); this.el.remove(); for (const u of this.urls) URL.revokeObjectURL(u); v.camFn = k.cam!; v.still = false; v.roll = 0; v.hudHidden = k.hud; v.cut(); E.film = null; E.push = 1; E.still = 0; E.dof = k.dof; app.ctl.onPause = k.pause; app.ctl.touch = k.touch; app.loop = k.loop; this.o.done();
  }
}
/** a copy the size of a postcard for the album */
function small(img: HTMLImageElement) { const c = document.createElement('canvas'), W = 420, H = 280, k = Math.max(W / img.naturalWidth, H / img.naturalHeight); c.width = W; c.height = H; const x = c.getContext('2d')!; x.imageSmoothingQuality = 'high'; x.drawImage(img, (W - img.naturalWidth * k) / 2, (H - img.naturalHeight * k) / 2, img.naturalWidth * k, img.naturalHeight * k); return c.toDataURL('image/jpeg', 0.74); }
