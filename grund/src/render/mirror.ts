import * as THREE from 'three';
import { LU } from './light.ts';
import type { Engine } from './engine.ts';

const P = new THREE.Vector3(), Q = new THREE.Vector4(), N = new THREE.Vector3(0, 1, 0), D = new THREE.Vector3(), PL = new THREE.Plane(), CP = new THREE.Vector4(), BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
/**
 * One level mirror per scene: the wet street, or the sea. Everything above it is drawn a second time from below the
 * surface at a smaller size; surfaces with GLMIRROR defined look it up and blur it as far as they are rough.
 */
export class Mirror {
  y: number; /** share of the picture's size */ scale: number; /** how far away the reflected things typically are */ far: number; hide: THREE.Object3D[] = []; private rt: THREE.WebGLRenderTarget | null = null; private cam = new THREE.PerspectiveCamera(); private q: WebGLQuery | null = null; private open = false; private busy = false; private seen = true; private drawn = 0; private watched = false; private n = 0;
  constructor(y: number, scale: number, far: number) { this.y = y; this.scale = scale; this.far = far; }
  /** only drawn while some of this surface is really on the screen */
  watch(m: THREE.Mesh, r: THREE.WebGLRenderer) {
    const gl = r.getContext() as WebGL2RenderingContext; this.watched = true; m.onBeforeRender = () => { this.drawn = this.n; if (this.busy || this.open) return; this.q ??= gl.createQuery(); if (!this.q) return; gl.beginQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE, this.q); this.open = true; };
    m.onAfterRender = () => { if (!this.open) return; gl.endQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE); this.open = false; this.busy = true; }; this.poll = () => { if (this.busy && this.q && gl.getQueryParameter(this.q, gl.QUERY_RESULT_AVAILABLE)) { this.seen = !!gl.getQueryParameter(this.q, gl.QUERY_RESULT); this.busy = false; } if (this.n - this.drawn > 3) this.seen = false; };
  }
  private poll = () => {};
  draw(eng: Engine, scene: THREE.Scene, cam: THREE.PerspectiveCamera) {
    this.n++; this.poll(); const u = LU.uMirP.value; cam.updateMatrixWorld(); P.setFromMatrixPosition(cam.matrixWorld); if (P.y < this.y + 0.03 || eng.lean > 1 || (this.watched && !this.seen)) { u.x = 0; return; }
    const r = eng.r, k = this.scale * (eng.lean ? 0.7 : 1), w = Math.max(8, Math.round(eng.w * k)), h = Math.max(8, Math.round(eng.h * k)); if (!this.rt || this.rt.width !== w || this.rt.height !== h) { this.rt?.dispose(); this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true }); this.rt.texture.name = 'mirror'; }
    const c = this.cam; c.position.set(P.x, 2 * this.y - P.y, P.z); cam.getWorldDirection(D); c.up.set(0, 1, 0).applyQuaternion(cam.getWorldQuaternion(new THREE.Quaternion())).reflect(N); c.lookAt(P.x + D.x, 2 * this.y - (P.y + D.y), P.z + D.z); c.near = cam.near; c.far = cam.far; c.updateMatrixWorld(); c.projectionMatrix.copy(cam.projectionMatrix);
    LU.uMirM.value.copy(BIAS).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse); LU.uMir.value = this.rt.texture; u.set(1, this.y, this.far, (h * c.projectionMatrix.elements[5]) / 2);
    // cut away everything below the surface (oblique near plane)
    PL.setFromNormalAndCoplanarPoint(N, D.set(0, this.y - 0.01, 0)).applyMatrix4(c.matrixWorldInverse); CP.set(PL.normal.x, PL.normal.y, PL.normal.z, PL.constant); const e = c.projectionMatrix.elements; Q.set((Math.sign(CP.x) + e[8]) / e[0], (Math.sign(CP.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); CP.multiplyScalar(2 / CP.dot(Q)); e[2] = CP.x; e[6] = CP.y; e[10] = CP.z + 1; e[14] = CP.w; c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    const vis = this.hide.map((o) => o.visible); this.hide.forEach((o) => (o.visible = false)); const au = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false; const on = u.x; u.x = 0; r.setRenderTarget(this.rt); r.clear(); r.render(scene, c); u.x = on; r.shadowMap.autoUpdate = au; this.hide.forEach((o, i) => (o.visible = vis[i])); r.setRenderTarget(null);
  }
  dispose() { this.rt?.dispose(); this.rt = null; LU.uMirP.value.x = 0; }
}
/** open water: a square of wind waves, drawn anew every frame; every wave runs at the speed its length gives it */
export class Waves {
  rt: THREE.WebGLRenderTarget; private m: THREE.ShaderMaterial; size: number;
  constructor(px: number, size = 21, wind = 0.6, seed = 3) {
    this.size = size; this.rt = new THREE.WebGLRenderTarget(px, px, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, depthBuffer: false, anisotropy: 8 }); let s = seed * 9301 + 49297; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647), W: THREE.Vector4[] = [], used = new Set<string>();
    for (let i = 0; W.length < 44 && i < 4000; i++) { const n = 1 + Math.floor(1.6 ** (rnd() * 8.2)), a = wind + (rnd() + rnd() - 1) * 1.35, x = Math.round(Math.cos(a) * n), z = Math.round(Math.sin(a) * n), k = x + ',' + z; if ((!x && !z) || used.has(k)) continue; used.add(k); const l = Math.hypot(x, z), d = Math.max(0.15, Math.cos(Math.atan2(z, x) - wind)); W.push(new THREE.Vector4(x, z, (0.105 / l ** 0.62) * d, rnd() * 6.283)); }
    this.m = new THREE.ShaderMaterial({ uniforms: { w: { value: W }, t: { value: 0 }, L: { value: size } }, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: `varying vec2 u; uniform vec4 w[${W.length}]; uniform float t,L; void main(){ vec2 s=vec2(0.); float h=0.; for(int i=0;i<${W.length};i++){ vec2 k=w[i].xy*6.2831853; float kl=length(k)/L, a=dot(k,u)-sqrt(9.81*kl)*t+w[i].w, q=w[i].z; s+=normalize(k)*q*cos(a); h+=q/kl*sin(a); } gl_FragColor=vec4(s,dot(s,s),h); }` });
  }
  update(eng: Engine, t: number) { this.m.uniforms.t.value = t; const p = eng.r.getRenderTarget(); eng.fs.draw(eng.r, this.m, this.rt); eng.r.setRenderTarget(p); }
  dispose() { this.rt.dispose(); this.m.dispose(); }
}
