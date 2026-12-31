import * as THREE from 'three';
import type { Engine } from './engine.ts';
import { FOG_GLSL, fogUniforms, LU, setHaze, type Haze } from './light.ts';
import { noiseTex } from './noise.ts';
import { SKIES } from './skies.ts';
import { asset } from '../core/asset.ts';
export type Tod = 'day' | 'golden' | 'night' | 'dusk'; export type Weather = 'clear' | 'cloudy' | 'rain' | 'snow' | 'fog';
/** all light is on one scale: a white sheet on open ground in daylight shines with 1 */
export interface LightSet { sun: THREE.Vector3; sunColor: THREE.Color; sunI: number; /** light of the sky alone on open ground */ amb: THREE.Color; exposure: number; fog: THREE.Color; fogD: number; crowd: THREE.Color; flood: number; bloom: number; sky: string; level: number; haze: Haze; disc: number; wet?: number }
const C = (r: number, g: number, b: number) => new THREE.Color(r, g, b);
/** which photo stands over which hour and weather, and how bright it is */
const PICK: Record<Tod, [clear: string, grey: string, level: number, exposure: number]> = { day: ['day', 'overcast', 1, 0.62], golden: ['golden', 'overcast', 0.8, 0.8], dusk: ['dusk', 'overcast', 0.16, 2.2], night: ['night', 'night', 0.012, 1] };

export function lightSet(t: Tod, w: Weather, az = 0.9, name?: string): LightSet {
  const [a, b, level, ex] = PICK[t], grey = w === 'rain' || w === 'fog' || w === 'snow' || w === 'cloudy', sky = name ?? (grey ? b : a), M = SKIES[sky] ?? SKIES.day, k = level * (grey && t !== 'night' ? 0.55 : 1); let el = (M.el * Math.PI) / 180; const amb = C(...(M.sky as [number, number, number])).multiplyScalar(k / Math.PI);
  let s = C(...(M.sun as [number, number, number])).multiplyScalar(k); const weak = Math.max(s.r, s.g, s.b) < 0.25 * k; if (weak) { /* sun behind cloud: the brightest part of the sky still gives a direction */ s = C(...(M.hz[2] as [number, number, number])); s.multiplyScalar((k * (t === 'dusk' ? 1.5 : 0.7)) / Math.max(s.r, s.g, s.b)); el = Math.max(el, t === 'dusk' ? 0.32 : 0.7); } if (t === 'night') { el = 0.9; s = C(0.7, 0.8, 1).multiplyScalar(0.03); }
  const I = Math.max(s.r, s.g, s.b), sun = new THREE.Vector3(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)), hz = M.hz.map((q) => C(...(q as [number, number, number])).multiplyScalar(k)); const all = amb.clone().add(s.clone().multiplyScalar(Math.max(0.35, sun.y) / Math.PI)), d = { clear: 0.0007, cloudy: 0.0011, rain: 0.0012, snow: 0.002, fog: 0.016 }[w] * (t === 'golden' ? 1.2 : 1);
  return { sun, sunColor: s.clone().multiplyScalar(1 / I), sunI: I, amb, exposure: ex * (grey ? 1.5 : 1), fog: hz[1].clone(), fogD: d, crowd: all.clone().multiplyScalar(0.8), flood: t === 'night' ? 1 : t === 'dusk' ? 0.8 : t === 'golden' ? 0.2 : 0, bloom: t === 'night' ? 1.3 : t === 'dusk' ? 1.1 : t === 'golden' ? 1 : 0.8, sky, level: k, haze: { away: hz[0], side: hz[1], sun: hz[2].clone().multiplyScalar(0.8), density: d, falloff: w === 'fog' ? 0.05 : 0.012 }, disc: weak || t === 'night' ? 0 : 1, wet: w === 'rain' ? 1 : 0 };
}
/** the same evening under the lamps of a stadium: the eye follows the bright pitch, so the sky falls dark */
export function floodlit(L: LightSet, foggy = false): LightSet { const c = C(0.95, 0.985, 1), I = 2.5, g = foggy ? 0.2 : 0.012, h = (q: THREE.Color) => q.clone().add(c.clone().multiplyScalar(g)); return { ...L, sun: new THREE.Vector3(0.48, 0.8, 0.36).normalize(), sunColor: c, sunI: I, exposure: 0.74, bloom: 1, flood: 1, disc: 0, amb: c.clone().multiplyScalar(0.16), crowd: c.clone().multiplyScalar(0.4), haze: { ...L.haze, away: h(L.haze.away), side: h(L.haze.side), sun: h(L.haze.sun) } }; }
const VS = 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*viewMatrix*vec4(cameraPosition+position*200.,1.); gl_Position=vec4(p.xy,p.w*.9999995,p.w); }';
const FS = `varying vec3 vD; uniform sampler2D tB,tG,nz; uniform float uRot,uK,uEnv,uT; uniform vec3 uSun,uDisc,uGround; ${FOG_GLSL}
void main(){ vec3 d=normalize(vD); float el=degrees(asin(clamp(d.y,-1.,1.))); vec2 u=vec2(.5+(atan(d.z,d.x)-uRot)*.15915494,1.-(90.-el)/95.625); vec2 q=d.xz/(abs(d.y)+.25); u+=(texture2D(nz,q*.9+uT*.0006).rg-.5)*vec2(.0007,.0014)*step(uEnv,.5);
 vec3 c=pow(textureLod(tB,u,0.).rgb,vec3(2.2))*exp2(textureLod(tG,u,0.).r*6.)*uK; float mu=dot(d,uSun);
 if(uEnv<.5){ float r=degrees(acos(clamp(mu,-1.,1.))); c+=uDisc*(smoothstep(.55,.42,r)*90.+exp(-r*2.2)*3.+exp(-r*.35)*.12); c=mix(glHaze(d),c,glClear(vec3(d.x,max(d.y,.0005),d.z),30000.,cameraPosition.y)); }
 else c=mix(c,uGround,smoothstep(.01,-.02,d.y));
 gl_FragColor=vec4(c,1.); }`;
type Pair = { b: THREE.Texture; g: THREE.Texture }; const CACHE = new Map<string, Promise<Pair>>();
const load = (n: string) => { let p = CACHE.get(n); if (!p) { const one = async (f: string) => { const t = await new THREE.TextureLoader().loadAsync(asset(`sky/${f}.webp`)); t.colorSpace = THREE.NoColorSpace; t.wrapS = THREE.RepeatWrapping; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter; t.userData.shared = true; return t; }; p = Promise.all([one(n), one(n + '_g')]).then(([b, g]) => ({ b, g })); CACHE.set(n, p); while (CACHE.size > 3) { const k = CACHE.keys().next().value!; CACHE.get(k)!.then((q) => { q.b.dispose(); q.g.dispose(); }); CACHE.delete(k); } } return p; };

/** The photo of a sky: a dome for the eye, light and reflections for everything under it. */
export class Sky {
  dome: THREE.Mesh; env: THREE.WebGLCubeRenderTarget | null = null; private r: THREE.WebGLRenderer; u: Record<string, THREE.IUniform>;
  constructor(r: THREE.WebGLRenderer) {
    this.r = r; this.u = { tB: { value: null }, tG: { value: null }, nz: { value: noiseTex() }, uRot: { value: 0 }, uK: { value: 1 }, uEnv: { value: 0 }, uT: { value: 0 }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uDisc: { value: new THREE.Color(0) }, uGround: { value: new THREE.Color(0.2, 0.19, 0.17) }, ...fogUniforms() };
    this.dome = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: this.u, side: THREE.BackSide, depthWrite: false, fog: false })); this.dome.frustumCulled = false; this.dome.renderOrder = 900;
  }
  /** ground: what the land reflects upwards, as a colour */
  async apply(scene: THREE.Scene, L: LightSet, ground = new THREE.Color(0.3, 0.28, 0.25)) {
    const { u, r } = this; let t: Pair | null = null; try { t = await load(L.sky); } catch { console.warn('sky photo missing', L.sky); } if (t) { u.tB.value = t.b; u.tG.value = t.g; } u.uRot.value = Math.atan2(L.sun.z, L.sun.x); u.uK.value = t ? L.level : 0; u.uSun.value.copy(L.sun); u.uDisc.value.copy(L.sunColor).multiplyScalar(L.disc * Math.min(1, L.sunI / 3)); const e = L.sunColor.clone().multiplyScalar((L.sunI * Math.max(0, L.sun.y)) / Math.PI).add(L.amb); u.uGround.value.copy(ground).multiply(e);
    setHaze(L.haze, L.sun); const s = new THREE.Scene(); u.uEnv.value = 1; s.add(this.dome); const pm = new THREE.PMREMGenerator(r); this.env?.dispose(); this.env = pm.fromScene(s, 0, 0.05, 1000) as THREE.WebGLCubeRenderTarget; pm.dispose(); u.uEnv.value = 0;
    scene.add(this.dome); scene.background = null; scene.environment = this.env.texture; scene.environmentIntensity = 1; scene.fog = new THREE.FogExp2(0, L.fogD * 1.6); (scene.fog as THREE.FogExp2).color.copy(L.fog);
  }
  private room: { t: THREE.WebGLRenderTarget; a: THREE.Vector4; b: THREE.Vector4; p: THREE.Vector4 } | null = null;
  /** photographs the finished surroundings from one spot, so that windows and wet stone show the real street; lo and hi are the walls round it */
  surround(eng: Engine, scene: THREE.Scene, at: THREE.Vector3, lo: THREE.Vector3, hi: THREE.Vector3, size = 256) {
    const pm = new THREE.PMREMGenerator(this.r); eng.bind(scene); const t = pm.fromScene(scene, 0, 0.25, 1500, { size, position: at }); pm.dispose(); this.room?.t.dispose(); this.room = { t, a: new THREE.Vector4(lo.x, lo.y, lo.z, 0), b: new THREE.Vector4(hi.x, hi.y, hi.z, 0), p: new THREE.Vector4(at.x, at.y, at.z, 1) }; scene.environment = t.texture; this.use();
  }
  use() { const q = this.room; if (!q) return; LU.uBoxA.value.copy(q.a); LU.uBoxB.value.copy(q.b); LU.uBoxP.value.copy(q.p); }
  dispose() { this.room?.t.dispose(); this.room = null; this.env?.dispose(); this.env = null; this.dome.removeFromParent(); this.dome.geometry.dispose(); (this.dome.material as THREE.Material).dispose(); }
}
