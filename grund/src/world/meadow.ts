/** Wild grass: blades that stand wherever the ground shows green, along fences and round trees, sway in the wind and give way to whoever walks through. */
import * as THREE from 'three';
import { clamp, Rng } from '../core/math.ts';
import { noiseAt, noiseTex } from '../render/noise.ts';
import type { City } from './city.ts';
import { DRESS } from './dressdata.ts';
import { G } from './mesh.ts';
import { windU } from './things.ts';

const TUFTS = { low: 0, medium: 6000, high: 15000, ultra: 28000 }, PER_M = 3, BLADES = 5;
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** a tuft of blades and, last, a small flower that only a few of them show */
function tuft() {
  const r = new Rng(12), P: number[] = [], B: number[] = [], I: number[] = []; for (let i = 0; i < BLADES; i++) { const a = (i / BLADES) * 6.283 + r.next(), e = 0.012 + r.next() * 0.05, x = Math.cos(a) * e, z = Math.sin(a) * e, la = a + (r.next() - 0.5) * 1.6, l = 0.35 + r.next() * 0.75, lx = Math.cos(la) * l, lz = Math.sin(la) * l, w = 0.0034 + r.next() * 0.0022, h = 0.62 + r.next() * 0.5, sx = -Math.sin(la) * w, sz = Math.cos(la) * w, o = P.length / 3; for (const [t, k] of [[0, 1], [0.45, 0.86], [1, 0]]) for (const s of k ? [-1, 1] : [0]) { P.push(x + sx * s * k, t * h, z + sz * s * k); B.push(lx, lz, t, 0); } I.push(o, o + 1, o + 2, o + 2, o + 1, o + 3, o + 2, o + 3, o + 4); }
  const o = P.length / 3; for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { P.push(x * 0.013, 1.02 + x * 0.006, z * 0.013); B.push(0.2, 0.1, 1, 1); } I.push(o, o + 2, o + 1, o, o + 3, o + 2); return { P: new Float32Array(P), B: new Float32Array(B), I: new Uint16Array(I) };
}
export class Meadow {
  mesh: THREE.Mesh | null = null; private u: Record<string, THREE.IUniform> = {}; private cells = new Set<number>(); private c: City;
  constructor(c: City) {
    this.c = c; const n = TUFTS[c.eng.q], def = c.def; if (!n || c.weather === 'snow') return; const W = Math.round((c.x1 - c.x0) * PER_M), H = Math.round((c.z1 - c.z0) * PER_M), d = new Uint8Array(W * H * 4), px = def.pitch.L / 2 + 0.24, pz = def.pitch.W / 2 + 0.24, bare = def.apron?.[0] === G.dirt;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const x = c.x0 + (i + 0.5) / PER_M, z = c.z0 + (j + 0.5) / PER_M, [ci, cj] = c.cell(x, z), ch = c.at(ci, cj), lawn = ch === 'g' || ch === 'T', earth = ch === 'd' || (ch === 'p' && bare); if ((!lawn && !earth) || (Math.abs(x) < px && Math.abs(z) < pz)) continue;
      const n1 = noiseAt(x * 0.013, z * 0.013), n2 = noiseAt(x * 0.11 + 0.3, z * 0.11 + 0.3), n2g = noiseAt(x * 0.11 + 0.3, z * 0.11 + 0.3, 1), n3 = noiseAt(x * 0.62, z * 0.62, 1); let v = lawn ? 1 - smooth(0.66, 0.8, n2 * 0.6 + n3 * 0.4) : smooth(0.6, 0.69, n1 * 0.55 + n2g * 0.4 + n3 * 0.12), h = lawn ? 0.14 + 0.3 * smooth(0.45, 0.75, n1 * 0.5 + n2 * 0.5) : 0.42 * v + 0.2 * n3; if (!c.solids.free(x, z, 0.05)) continue; if (!c.solids.free(x, z, 0.5)) { v = Math.max(v, lawn ? 1 : smooth(0.34, 0.52, n2g * 0.5 + n3 * 0.5)); h = 0.55 + 0.45 * n3; }
      if (v < 0.04) continue; const o = (j * W + i) * 4; d[o] = v * 255; d[o + 1] = clamp(h, 0, 1) * 255; d[o + 2] = lawn ? 255 : 0; d[o + 3] = n1 * 255; this.cells.add(cj * 1000 + ci);
    }
    if (!this.cells.size) return; const mask = new THREE.DataTexture(d, W, H); mask.magFilter = mask.minFilter = THREE.LinearFilter; mask.needsUpdate = true;
    const q = tuft(), g = new THREE.InstancedBufferGeometry(), r = new Rng(def.seed + 3), a = new Float32Array(n * 4); for (let i = 0; i < n; i++) a.set([r.next(), r.next(), r.next() * 6.283, (i % 2 ? 0.5 : 0) + r.next() * 0.499], i * 4); g.setAttribute('position', new THREE.BufferAttribute(q.P, 3)); g.setAttribute('bl', new THREE.BufferAttribute(q.B, 4)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(q.P.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); /* without normals three switches to flat shading */ g.setIndex(new THREE.BufferAttribute(q.I, 1)); g.setAttribute('inst', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = n;
    const [fresh, dry] = DRESS[def.id]?.grass ?? ['#3f5a1e', '#8f8a4a'], col = (s: string) => ({ value: new THREE.Color(s) }), u = (this.u = { uC: { value: new THREE.Vector4() }, uH: { value: new THREE.Vector4(1e3, 1e3, 1e3, 1e3) }, uB: { value: new THREE.Vector4(c.x0, c.z0, 1 / (c.x1 - c.x0), 1 / (c.z1 - c.z0)) }, uMask: { value: mask }, uN: { value: noiseTex() }, uT: windU.t, uFresh: col(fresh), uDry: col(dry), uLawn: col(def.grass ?? '#24481a'), uSunW: { value: c.L.sun }, uWetG: { value: c.weather === 'rain' ? 0.72 : 1 } });
    const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.8 }); m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
attribute vec4 inst,bl; uniform vec4 uC,uH,uB; uniform sampler2D uMask,uN; uniform float uT,uWetG; uniform vec3 uFresh,uDry,uLawn; varying vec3 vCol,vPw; varying float vTip;`).replace('#include <beginnormal_vertex>', `float far_=step(.5,inst.w),S=mix(12.,40.,far_),r0=fract(inst.w*2.); vec2 of=mod(inst.xy*S-uC.xz,S)-S*.5,w=uC.xz+of; vec4 mk=texture2D(uMask,(w-uB.xy)*uB.zw); float r1=fract(r0*97.31),r2=fract(r0*31.73),r3=fract(r0*11.17),dd=length(of),on=step(r1*.94+.03,mk.r)*step(.02,mk.r),flw=bl.w;
 float hg=mix(.035,.30,mk.g)*(.55+.9*r2)*(1.-smoothstep(S*.34,S*.5,dd))*on*uC.w*mix(1.,1.3,far_); if(flw>.5) hg*=step(r3,mix(.035,.11,mk.b))*(1.-far_); float cs=cos(inst.z),sn=sin(inst.z); mat2 Rt=mat2(cs,sn,-sn,cs); vec2 ps=Rt*position.xz*mix(1.,1.9,far_)*step(1e-4,hg),ln=Rt*bl.xy; float gu=texture2D(uN,w*.017-uT*vec2(.050,.031)).r,tr=sin(uT*(5.+3.*r2)+inst.z*7.)*.06;
 vec2 bd=ln*.62+vec2(.82,.43)*((gu-.34)*1.5+tr); vec2 h1=w-uH.xy,h2=w-uH.zw; float e1=exp(-dot(h1,h1)*7.),e2=exp(-dot(h2,h2)*30.); bd+=normalize(h1+1e-4)*e1*2.6+normalize(h2+1e-4)*e2*2.2; float fl=max(e1,e2),t=bl.z,L2=dot(bd,bd);
 vec3 gp=vec3(w.x+ps.x+bd.x*t*t*hg,position.y*hg*(1.-.38*min(1.,L2*.35)*t)*(1.-.55*fl),w.y+ps.y+bd.y*t*t*hg); vec3 objectNormal=normalize(vec3(bd.x*.28,1.,bd.y*.28)); vec3 wild=mix(uFresh*1.12,uDry*.86,smoothstep(.42,.95,mk.a*.55+r2*.5)); vCol=mix(wild,mix(uLawn*1.25,wild,.35+.3*r3),mk.b)*mix(.42,1.18,t)*(.8+.45*r1)*uWetG; if(flw>.5) vCol=r2<.45?vec3(.80,.78,.70):r2<.8?vec3(.78,.55,.05):vec3(.55,.10,.22); vTip=t; vPw=gp;`).replace('#include <begin_vertex>', 'vec3 transformed=gp;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCol,vPw; varying float vTip; uniform vec3 uSunW;').replace('#include <color_fragment>', '{ float b=pow(max(0.,dot(normalize(vPw-cameraPosition),uSunW)),5.); diffuseColor.rgb=vCol*(1.+vec3(.62,.60,.16)*b*vTip); }').replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;');
    }; m.customProgramCacheKey = () => 'meadow1'; const me = (this.mesh = new THREE.Mesh(g, m)); me.frustumCulled = false; me.receiveShadow = true; me.userData.noBake = true; c.mirror?.hide.push(me);
  }
  update(cam: THREE.Vector3, a: { x: number; z: number }, b?: { x: number; z: number }) {
    const m = this.mesh; if (!m) return; const [ci, cj] = this.c.cell(cam.x, cam.z); let on = false; for (let j = -2; j <= 2 && !on; j++) for (let i = -2; i <= 2; i++) if (this.cells.has((cj + j) * 1000 + ci + i)) { on = true; break; } const k = 1 - smooth(5, 13, cam.y); m.visible = on && k > 0; if (!m.visible) return; this.u.uC.value.set(cam.x, cam.y, cam.z, k); this.u.uH.value.set(a.x, a.z, b?.x ?? 1e3, b?.z ?? 1e3);
  }
  dispose() { this.u.uMask?.value?.dispose(); this.mesh?.geometry.dispose(); }
}
