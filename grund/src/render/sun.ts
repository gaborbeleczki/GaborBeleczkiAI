import * as THREE from 'three';
import { LU, setSoftness } from './light.ts';
import type { Engine } from './engine.ts';

export interface SunOpts { /** half width of the sharp shadow box round the focus and of the wide one */ near: number; far: number; /** tangent of the sun's angular radius: haze widens it */ tan: number; widest?: number; strength?: number; /** depth range of the shadow cameras */ depth?: number }
/** The sun: a sharp shadow map round whoever matters and a wide one for the rest, drawn only when needed. */
export class SunRig {
  near = new THREE.DirectionalLight(); far = new THREE.DirectionalLight(); dir = new THREE.Vector3(); o: SunOpts; two: boolean; /** middle and reach of a floodlit place; null = the light falls everywhere */ pool: THREE.Vector4 | null = null; private c = new THREE.Vector3(1e9, 0, 0); private m = new THREE.Matrix4(); private dirty = true; private age = 0; private tmp: THREE.WebGLRenderTarget; private atlas: THREE.WebGLRenderTarget; private taps: number; every = 24;
  constructor(eng: Engine, scene: THREE.Scene, L: { sun: THREE.Vector3; sunColor: THREE.Color; sunI: number }, o: SunOpts) {
    this.o = o; const set = eng.set, { near, far } = this, D = o.depth ?? 260; this.two = set.far > 0 && o.far > 0; this.taps = set.soft; this.dir.copy(L.sun).normalize();
    for (const l of [near, far]) { l.color.copy(L.sunColor); l.intensity = L.sunI; const s = l.shadow, c = s.camera, n = l === near; l.castShadow = n || this.two; const h = n ? o.near : o.far, px = n ? set.shadow : set.far || 512; s.mapSize.set(px, px); c.left = c.bottom = -h; c.right = c.top = h; c.near = 1; c.far = D; c.updateProjectionMatrix(); s.radius = 1; s.intensity = o.strength ?? 1; s.normalBias = n ? 0.018 : 0.1; s.bias = n ? -0.00022 : -0.0009; scene.add(l, l.target); }
    far.shadow.autoUpdate = false; far.visible = this.two; const rt = (w: number, h: number) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, format: THREE.RedFormat, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.tmp = rt(512, 512); this.atlas = rt(512, 256); this.atlas.texture.minFilter = this.atlas.texture.magFilter = THREE.LinearFilter;
  }
  set intensity(v: number) { this.near.intensity = this.far.intensity = v; }
  /** keeps both boxes on whole texels so that edges do not crawl while the camera moves */
  private place(l: THREE.DirectionalLight, h: number, f: THREE.Vector3, step: number) { const D = this.o.depth ?? 260, e = this.m.lookAt(this.dir, new THREE.Vector3(), new THREE.Vector3(0, 1, 0)).elements, X = new THREE.Vector3(e[0], e[1], e[2]), Y = new THREE.Vector3(e[4], e[5], e[6]), Z = new THREE.Vector3(e[8], e[9], e[10]); const s = Math.max(step, (2 * h) / l.shadow.mapSize.x), r = (v: number) => Math.round(v / s) * s; const p = new THREE.Vector3().addScaledVector(X, r(f.dot(X))).addScaledVector(Y, r(f.dot(Y))).addScaledVector(Z, r(f.dot(Z))); l.target.position.copy(p); l.position.copy(p).addScaledVector(Z, D * 0.62); l.updateMatrixWorld(); l.target.updateMatrixWorld(); }
  /** the wide map is redrawn after the focus has moved on, and now and then for things that move */
  update(focus: THREE.Vector3) { const o = this.o; this.place(this.near, o.near, focus, 0); if (!this.two) return; this.age++; if (this.dirty || this.c.distanceToSquared(focus) > (o.far * 0.09) ** 2 || (this.every && this.age > this.every)) { if (this.c.distanceToSquared(focus) > 1) { this.c.copy(focus); this.place(this.far, o.far, focus, 0); } this.far.shadow.needsUpdate = true; this.dirty = true; this.age = 0; } }
  refresh() { this.dirty = true; this.c.x = 1e9; }
  bind(eng: Engine) { const o = this.o, D = o.depth ?? 260; if (this.pool) LU.uPool.value.copy(this.pool); else LU.uPool.value.set(0, 0, 0, 0); LU.uBlk.value = this.atlas.texture; LU.uBlkA.value.set(D - 1, D - 1, o.near * 2, o.far * 2); setSoftness(o.tan, eng.lean ? 5 : this.taps, o.widest ?? 1.1, this.two ? 2 : 1); }
  /** right after the shadow maps are drawn: closest caster per block, for the width of the penumbra */
  after(eng: Engine) {
    if (this.taps < 7) return; const { r, post } = eng, gl = r.getContext() as WebGL2RenderingContext, prev = r.getRenderTarget(), face = r.getActiveCubeFace(), level = r.getActiveMipmapLevel(), ac = r.autoClear; r.autoClear = false;
    for (const [l, k] of [[this.near, 0], [this.far, 1]] as const) { const t = (l.shadow.map as any)?.depthTexture as THREE.DepthTexture | undefined; if (!t || !l.castShadow || (k === 1 && !this.dirty)) continue; const w = (r.properties.get(t) as any).__webglTexture; if (!w) continue;
      const cmp = (m: number) => { r.state.activeTexture(gl.TEXTURE0); r.state.bindTexture(gl.TEXTURE_2D, w); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, m); const f = m === gl.NONE ? gl.NEAREST : gl.LINEAR; /* depth read as numbers has to be unfiltered, or WebGL returns zero */ gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f); }; cmp(gl.NONE); post.blk.uniforms.t.value = t; post.blk.uniforms.n.value = Math.max(1, Math.round(l.shadow.mapSize.x / 512)); post.fs.draw(r, post.blk, this.tmp); cmp(gl.COMPARE_REF_TO_TEXTURE);
      this.atlas.viewport.set(k * 256, 0, 256, 256); post.blk2.uniforms.t.value = this.tmp.texture; post.fs.draw(r, post.blk2, this.atlas); }
    this.dirty = false; this.atlas.viewport.set(0, 0, 512, 256); r.autoClear = ac; r.setRenderTarget(prev, face, level); // the side of a cube matters: windows show a photo of the square
  }
  dispose() { for (const l of [this.near, this.far]) { l.removeFromParent(); l.target.removeFromParent(); l.dispose(); } this.tmp.dispose(); this.atlas.dispose(); }
}
