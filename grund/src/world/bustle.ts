/** The streets one can only look into: cars as plain shapes, their lamps, street lights and the ground these light up. */
import * as THREE from 'three';
import type { Rng } from '../core/math.ts';
import { FOG_GLSL, fogUniforms } from '../render/light.ts';
import { Geo, K } from './mesh.ts';
import type { Street } from './sprawl.ts';
import { sceneryMaterial } from './surfaces.ts';

const PAINT = ['#d9dbdc', '#b9bdc0', '#8b9094', '#1b1d20', '#2b2f34', '#4a5056', '#e6e4dd', '#1c2f52', '#6e1518', '#28405c'];
interface Run { x: number; z: number; dx: number; dz: number; len: number; at: number; v: number }
export interface BustleOpts { /** metres of street per car, most cars */ gap: number; most: number; left?: boolean; /** 0 day .. 1 night */ night: number; /** colour of the street lamps */ lamp: string; /** paint seen often here */ paint?: string[]; lampH: number; near: number }

/** small round lights that keep at least a pixel and a half however far away they are */
function sparks(p: Float32Array, c: Float32Array, s: Float32Array) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('size', new THREE.BufferAttribute(s, 1));
  const m = new THREE.ShaderMaterial({ uniforms: { uH: { value: 1000 }, ...fogUniforms() }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    vertexShader: `attribute vec3 color; attribute float size; uniform float uH; varying vec3 vC; ${FOG_GLSL}
void main(){ vec4 w=modelMatrix*vec4(position,1.),q=viewMatrix*w; gl_Position=projectionMatrix*q; float s=size*projectionMatrix[1][1]*uH*.5/max(.1,-q.z),k=min(1.,s*s/2.6); gl_PointSize=clamp(s,1.6,90.); vec3 d=w.xyz-cameraPosition; float l=length(d); vC=color*k*glClear(d/l,l,cameraPosition.y)*smoothstep(6.,40.,l); }`,
    fragmentShader: `varying vec3 vC; void main(){ float d=length(gl_PointCoord-.5)*2.,a=max(0.,exp(-d*d*5.)-.0067); gl_FragColor=vec4(vC*a,1.); }` });
  const q = new THREE.Points(g, m); q.frustumCulled = false; q.renderOrder = 3; q.onBeforeRender = (r) => { const t = r.getRenderTarget(); m.uniforms.uH.value = t ? t.height : r.domElement.height; }; return q;
}
function carGeo() {
  const g = new Geo(), P = '#ffffff', B = '#0d0f11'; g.box(0, 0.27, 0, 4.35, 0.6, 1.76, P, K.car, { taper: 0.975 }); g.box(-0.2, 0.85, 0, 2.6, 0.52, 1.62, '#10151a', K.tint, { taper: 0.76 }); g.box(-0.2, 1.355, 0, 2.02, 0.05, 1.28, P, K.car); for (const x of [-1.33, 1.33]) for (const z of [-0.79, 0.79]) g.box(x, 0, z, 0.62, 0.6, 0.2, B, K.paint, { taper: 0.8 }); g.quad([-2.35, 0.015, 1.05], [2.35, 0.015, 1.05], [2.35, 0.015, -1.05], [-2.35, 0.015, -1.05], [0.012, 0.012, 0.013], K.paint); return g.build();
}
let blob: THREE.DataTexture | null = null;
function pool() { if (blob) return blob; const S = 64, d = new Uint8Array(S * S * 4); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const q = Math.min(1, Math.hypot(x - 31.5, y - 31.5) / 31.5), v = 255 * (1 - q * q) ** 2 / (1 + q * q * 5); d.set([v, v, v, 255], (y * S + x) * 4); } blob = new THREE.DataTexture(d, S, S); blob.minFilter = blob.magFilter = THREE.LinearFilter; blob.needsUpdate = true; blob.userData.shared = true; return blob; }

export class Bustle {
  root = new THREE.Group(); private runs: Run[] = []; private cars: THREE.InstancedMesh | null = null; private heads: THREE.Points | null = null; private left: number;
  constructor(S: Street[], r: Rng, o: BustleOpts) { this.root.userData.noBake = true;
    this.left = o.left ? -1 : 1; const total = S.reduce((a, s) => a + s.len, 0), n = Math.min(o.most, Math.round(total / o.gap));
    for (let i = 0; i < n; i++) { let q = r.next() * total, s = S[0]; for (const k of S) if ((q -= k.len) <= 0) { s = k; break; } const w = r.chance(0.5) ? 1 : -1, off = 1.9 * w * this.left; this.runs.push({ x: (w > 0 ? s.x : s.x + s.dx * s.len) - s.dz * off, z: (w > 0 ? s.z : s.z + s.dz * s.len) + s.dx * off, dx: s.dx * w, dz: s.dz * w, len: s.len, at: r.next() * s.len, v: 6.5 + r.next() * 5 }); }
    if (n) { const m = (this.cars = new THREE.InstancedMesh(carGeo(), sceneryMaterial(), n)), col = new THREE.Color(), M = new THREE.Matrix4(); this.runs.forEach((q, i) => { M.makeRotationY(Math.atan2(-q.dz, q.dx)); m.setMatrixAt(i, M); m.setColorAt(i, col.set(r.pick(o.paint && r.chance(0.35) ? o.paint : PAINT))); }); m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.receiveShadow = true; this.root.add(m); }
    if (o.night < 0.5) { this.update(0); return; }
    if (n) { const p = new Float32Array(n * 6), c = new Float32Array(n * 6), s = new Float32Array(n * 2); for (let i = 0; i < n; i++) { s[i * 2] = 1.5; s[i * 2 + 1] = 1.1; } this.heads = sparks(p, c, s); (this.heads.geometry.getAttribute('position') as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage); (this.heads.geometry.getAttribute('color') as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage); this.root.add(this.heads); }
    // street lamps, left and right in turn
    const P: number[] = [], C: number[] = [], Z: number[] = [], base = new THREE.Color(o.lamp); for (const s of S) { let k = 0; for (let d = 9; d < s.len; d += 27, k++) { const w = (k % 2 ? 1 : -1) * 4.6, x = s.x + s.dx * d - s.dz * w, z = s.z + s.dz * d + s.dx * w; if (r.chance(0.06)) continue; const v = (0.8 + r.next() * 0.4) * o.night * 3.4; P.push(x, o.lampH, z); C.push(base.r * v, base.g * v, base.b * v); Z.push(1.15); } }
    if (P.length) { this.root.add(sparks(new Float32Array(P), new Float32Array(C), new Float32Array(Z))); const N = P.length / 3, q = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: pool(), color: base.clone().multiplyScalar(0.075 * o.night), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), N), M = new THREE.Matrix4(); for (let i = 0; i < N; i++) { M.makeScale(25, 1, 25).setPosition(P[i * 3], 0.03, P[i * 3 + 2]); q.setMatrixAt(i, M); } q.computeBoundingSphere(); q.renderOrder = 2; this.root.add(q); }
    this.update(0);
  }
  private eye = new THREE.Vector3();
  update(dt: number, cam?: THREE.Vector3) {
    const m = this.cars; if (!m) return; if (cam) this.eye.copy(cam); const a = m.instanceMatrix.array, H = this.heads?.geometry, p = H?.getAttribute('position').array, c = H?.getAttribute('color').array;
    this.runs.forEach((q, i) => {
      q.at += q.v * dt; if (q.at > q.len) q.at -= q.len; const x = q.x + q.dx * q.at, z = q.z + q.dz * q.at, o = i * 16, y = q.at < 5 || q.at > q.len - 5 ? -3 : 0; a[o + 12] = x; a[o + 13] = y; a[o + 14] = z; if (!p || !c) return;
      for (const [k, d, w] of [[0, 2.25, 1], [3, -2.25, -1]] as const) { const X = x + q.dx * d, Z = z + q.dz * d, j = i * 6 + k; p[j] = X; p[j + 1] = y + 0.68; p[j + 2] = Z; const ex = this.eye.x - X, ey = this.eye.y - 0.7, ez = this.eye.z - Z, f = Math.max(0, ((ex * q.dx + ez * q.dz) * w) / Math.hypot(ex, ey, ez)), v = k ? 0.25 + f * 1.6 : 0.06 + f * f * 6; if (k) { c[j] = v; c[j + 1] = v * 0.05; c[j + 2] = v * 0.03; } else { c[j] = v; c[j + 1] = v * 0.93; c[j + 2] = v * 0.8; } }
    });
    m.instanceMatrix.needsUpdate = true; if (H) { H.getAttribute('position').needsUpdate = true; H.getAttribute('color').needsUpdate = true; }
  }
}
