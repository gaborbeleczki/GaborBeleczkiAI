import * as THREE from 'three';
import type { Engine } from './engine.ts';
import { MATS, type Mat } from './matlist.ts';
import { fsMat, FsPass } from './post.ts';

/**
 * Photo scanned surfaces (tools/build_mats.py) in two texture arrays: colour + roughness, relief + height.
 * A material samples them by kind: uMk[kind] = layer, repeats per metre, strength of the relief, change of roughness.
 */
const flat = (r: number, g: number, b: number, a: number, srgb: boolean) => { const t = new THREE.DataArrayTexture(new Uint8Array([r, g, b, a]), 1, 1, 1); t.format = THREE.RGBAFormat; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; t.userData.shared = true; return t; };
const noC = flat(160, 160, 160, 217, true), noN = flat(128, 128, 128, 255, false); export const KINDS = 32;
export const MU = { uMc: { value: noC as THREE.Texture }, uMn: { value: noN as THREE.Texture }, uMk: { value: Array.from({ length: KINDS }, () => new THREE.Vector4(-1, 0.4, 0, 0)) } };
export const MAT_GLSL = `uniform sampler2DArray uMc,uMn; uniform vec4 uMk[${KINDS}];
struct Mt { vec3 c; vec2 n; float r,h; };
Mt mtAt(float L,vec2 p,vec2 dx,vec2 dy){ Mt m; vec4 a=textureGrad(uMc,vec3(p,L),dx,dy),b=textureGrad(uMn,vec3(p,L),dx,dy); m.c=a.rgb*2.857; m.r=a.a; m.n=b.xy*2.-1.; m.h=b.z; return m; }
/* once, as laid: bricks, tiles, planks */
Mt mt(int k,vec2 p,vec2 dx,vec2 dy){ vec4 u=uMk[k]; if(u.x<0.) return Mt(vec3(1.),vec2(0.),.85,.5); Mt m=mtAt(u.x,p*u.y,dx*u.y*.8,dy*u.y*.8); m.n*=u.z; m.r=clamp(m.r+u.w,.04,1.); return m; }
/* twice at random offsets, joined where a slow noise says so: no visible repeat on open ground and big walls */
Mt mtR(sampler2D ns,int k,vec2 p,vec2 dx,vec2 dy){ vec4 u=uMk[k]; if(u.x<0.) return Mt(vec3(1.),vec2(0.),.85,.5); p*=u.y; dx*=u.y*.8; dy*=u.y*.8; float q=texture2D(ns,p*.043).r*9.,i=floor(q),f=q-i; Mt a=mtAt(u.x,p+sin(vec2(3.,7.)*i)*.5,dx,dy),b=mtAt(u.x,p+sin(vec2(3.,7.)*(i+1.))*.5,dx,dy); float w=smoothstep(.25,.75,f-.25*(a.h-b.h)); Mt m; m.c=mix(a.c,b.c,w); m.n=mix(a.n,b.n,w)*u.z; m.r=clamp(mix(a.r,b.r,w)+u.w,.04,1.); m.h=mix(a.h,b.h,w); return m; }`;

/** kind -> [material, edge length in metres (0 = real size), relief, roughness change] */
export type MatUse = Record<number, [Mat, number?, number?, number?]>;
export class MatSet {
  private c: THREE.WebGLArrayRenderTarget | null = null; private n: THREE.WebGLArrayRenderTarget | null = null; private k: THREE.Vector4[] = [];
  static async load(eng: Engine, use: MatUse): Promise<MatSet> {
    const s = new MatSet(), names = [...new Set(Object.values(use).map((u) => u[0]))], N = eng.set.tex >= 1024 ? 1024 : 512, dir = 'mat/' + (N < 1024 ? 's/' : ''), tl = new THREE.TextureLoader(), r = eng.r, fs = new FsPass();
    const mk = (srgb: boolean) => { const t = new THREE.WebGLArrayRenderTarget(N, N, names.length, { depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: eng.set.aniso, colorSpace: srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace }); return t; }; s.c = mk(true); s.n = mk(false);
    const F = `uniform sampler2D t,d; vec4 q(ivec2 o){ ivec2 p=ivec2(gl_FragCoord.xy); return texelFetch(d,p+o*${N},0); }`, mc = fsMat(`${F} void main(){ gl_FragColor=vec4(texelFetch(t,ivec2(gl_FragCoord.xy),0).rgb,q(ivec2(0,0)).r); }`, { t: { value: null }, d: { value: null } }), mn = fsMat(`${F} void main(){ gl_FragColor=vec4(q(ivec2(0,1)).r,q(ivec2(1,1)).r,q(ivec2(1,0)).r,1.); }`, { d: { value: null }, t: { value: null } });
    const got = await Promise.all(names.map((m) => Promise.all([tl.loadAsync(`${dir}${m}.webp`), tl.loadAsync(`${dir}${m}_d.webp`)]).catch(() => null))), prev = r.getRenderTarget();
    got.forEach((g, i) => { if (!g) return; const [t, d] = g; t.colorSpace = THREE.SRGBColorSpace; for (const x of g) { x.generateMipmaps = false; x.minFilter = x.magFilter = THREE.NearestFilter; } const last = i === got.length - 1; for (const [m, rt] of [[mc, s.c!], [mn, s.n!]] as const) { m.uniforms.t.value = t; m.uniforms.d.value = d; rt.texture.generateMipmaps = last; fs.draw(r, m, rt, i); } t.dispose(); d.dispose(); });
    r.setRenderTarget(prev); mc.dispose(); mn.dispose(); for (let k = 0; k < KINDS; k++) { const u = use[k]; s.k.push(u && got[names.indexOf(u[0])] ? new THREE.Vector4(names.indexOf(u[0]), 1 / (u[1] || MATS[u[0]].t), u[2] ?? 1, u[3] ?? 0) : new THREE.Vector4(-1, 0.4, 0, 0)); } return s;
  }
  use() { MU.uMc.value = this.c!.texture; MU.uMn.value = this.n!.texture; this.k.forEach((v, i) => MU.uMk.value[i].copy(v)); }
  dispose() { if (MU.uMc.value === this.c?.texture) { MU.uMc.value = noC; MU.uMn.value = noN; } this.c?.dispose(); this.n?.dispose(); }
}
