import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Animator, MIRROR, type RigDef } from '../anim/animator.ts';
import { gunzip, parseClips, parsePack, type ClipSet } from '../anim/clips.ts';
import { clamp, hash, Rng } from '../core/math.ts';

export interface Look {
  seed: number; height: number; /** 0 light .. 1 dark, negative = east-asian face family */ skin: number; hair: string; hairColor: string; beard: number;
  bulk?: number; slim?: number; heavy?: number; female?: number;
}
export type Outfit = 'kit' | 'keeper' | 'c_tee' | 'c_white' | 'c_shirt' | 'c_jacket' | 'c_suit' | 'c_fem1' | 'c_fem2';
interface PartDef { name: string; lod: number; n: number; t: number; pos: number; uv: number; idx: number; wid: number; si: number; sw: number; mor: Record<string, number[]> }

const HAIR_PART: Record<string, [string, string] | null> = { bald: null, buzz: null, short: ['h_short', 'h_short'], side: ['h_side', 'h_side'], slick: ['h_slick', 'h_slick'], curly: ['h_curly', 'h_afro'], afro: ['h_afro', 'h_afro'], braids: ['h_pony', 'h_pony'], bun: ['h_pony', 'h_pony'], long: ['h_long', 'h_bob'] };
export const HAIR_COL: Record<string, number> = { black: 0x15110f, brown: 0x4a3020, blond: 0xb98f56, ginger: 0x9a4a1f, grey: 0x8d8d8d, bleached: 0xd9c48f, darkbrown: 0x2a1b13 };
/** where each garment lives inside the 1024x1024 kit atlas: x, y (from the top), w, h */
export const ATLAS = { shirt: [0, 0, 1024, 512], shorts: [0, 512, 512, 256], socks: [512, 512, 256, 256], boots: [768, 512, 256, 256], gloves: [768, 768, 256, 256] } as const;

export class HumanLib {
  rig!: RigDef; clips!: ClipSet; private head: any; private base = 0; private buf!: ArrayBuffer; private parts = new Map<string, PartDef>(); faces = 18;
  tex: Record<string, THREE.Texture> = {}; private texLoader = new THREE.TextureLoader(); private root = 'human/'; aniso = 4;
  async load(root = 'human/', onProgress?: (n: number) => void) {
    this.root = root; const [h, a] = await Promise.all([gunzip(root + 'human.bin'), gunzip(root + 'anim.bin')]); onProgress?.(0.5);
    const { head, base, buf } = parsePack(h); this.head = head; this.base = base; this.buf = buf; this.faces = head.faces;
    const J = new Float32Array(63); head.joints.forEach((j: number[], i: number) => J.set(j, i * 3)); this.rig = { bones: head.bones, parents: head.parents, joints: J };
    for (const p of head.parts) this.parts.set(p.name + p.lod, p); this.clips = parseClips(a, MIRROR);
    await Promise.all(['skin_light.jpg', 'skin_dark.jpg', 'skin_asian.jpg', 'mask.png', 'h_short.png', 'h_side.png', 'h_slick.png', 'h_afro.png', 'h_pony.png', 'h_bob.png'].map((f) => this.texture(f))); onProgress?.(1);
  }
  async texture(f: string) { const k = f.replace(/\..*/, ''); if (this.tex[k]) return this.tex[k]; const t = await this.texLoader.loadAsync(this.root + f); t.colorSpace = k === 'mask' ? THREE.NoColorSpace : THREE.SRGBColorSpace; t.anisotropy = this.aniso; if (k.startsWith('c_')) t.wrapS = t.wrapT = THREE.RepeatWrapping; this.tex[k] = t; return t; }

  weights(l: Look): Record<string, number> {
    const r = new Rng(l.seed), w: Record<string, number> = {}, dark = l.skin < 0 ? 0 : l.skin; w.african = clamp((dark - 0.35) * 1.7, 0, 1); w.asian = l.skin < 0 ? 0.95 : 0; w.bulk = l.bulk ?? 0; w.slim = l.slim ?? 0; w.heavy = l.heavy ?? 0; w.female = l.female ?? 0;
    for (let i = 0; i < this.faces; i++) w['f' + i] = clamp(r.gauss() * 0.3, -0.62, 0.62) * (l.female ? 0.5 : 1); return w;
  }
  joints(w: Record<string, number>) { const J = this.rig.joints.slice(); for (const k in this.head.jmorph) { const a = w[k] ?? 0; if (a) this.head.jmorph[k].forEach((d: number[], i: number) => { J[i * 3] += d[0] * a; J[i * 3 + 1] += d[1] * a; J[i * 3 + 2] += d[2] * a; }); } return J; }

  /** mixes the morph targets on the CPU and returns a ready skinned geometry */
  part(name: string, lod: number, w: Record<string, number>): THREE.BufferGeometry {
    const p = this.parts.get(name + lod) ?? this.parts.get(name + '0')!, b = this.base, B = this.buf; const pos = new Float32Array(B.slice(b + p.pos, b + p.pos + p.n * 12));
    for (const k in p.mor) {
      const a = (w[k] ?? 0) / 20000; if (!a) continue; const m = p.mor[k];
      if (m.length === 1) { const d = new Int16Array(B, b + m[0], p.n * 3); for (let i = 0; i < d.length; i++) pos[i] += d[i] * a; }
      else { const d = new Int16Array(B, b + m[0], m[2] * 3), ix = new Uint16Array(B, b + m[1], m[2]); for (let i = 0; i < ix.length; i++) { const o = ix[i] * 3; pos[o] += d[i * 3] * a; pos[o + 1] += d[i * 3 + 1] * a; pos[o + 2] += d[i * 3 + 2] * a; } }
    }
    const idx = new Uint16Array(B, b + p.idx, p.t * 3), wid = new Uint16Array(B, b + p.wid, p.n), acc = new Float32Array(p.n * 3), nor = new Float32Array(p.n * 3);
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i] * 3, c = idx[i + 1] * 3, d = idx[i + 2] * 3, ux = pos[c] - pos[a], uy = pos[c + 1] - pos[a + 1], uz = pos[c + 2] - pos[a + 2], vx = pos[d] - pos[a], vy = pos[d + 1] - pos[a + 1], vz = pos[d + 2] - pos[a + 2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const q of [idx[i], idx[i + 1], idx[i + 2]]) { const o = wid[q] * 3; acc[o] += nx; acc[o + 1] += ny; acc[o + 2] += nz; }
    }
    for (let i = 0; i < p.n; i++) { const o = wid[i] * 3, l = Math.hypot(acc[o], acc[o + 1], acc[o + 2]) || 1; nor[i * 3] = acc[o] / l; nor[i * 3 + 1] = acc[o + 1] / l; nor[i * 3 + 2] = acc[o + 2] / l; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(B.slice(b + p.uv, b + p.uv + p.n * 8)), 2));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(B.slice(b + p.si, b + p.si + p.n * 4)), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(B.slice(b + p.sw, b + p.sw + p.n * 4)), 4, true)); g.setIndex(new THREE.BufferAttribute(idx.slice(), 1)); return g;
  }
  static remap(g: THREE.BufferGeometry, r: readonly number[], size = 1024) { const u = g.getAttribute('uv') as THREE.BufferAttribute; for (let i = 0; i < u.count; i++) u.setXY(i, (r[0] + clamp(u.getX(i), 0.004, 0.996) * r[2]) / size, 1 - (r[1] + (1 - clamp(u.getY(i), 0.004, 0.996)) * r[3]) / size); return g; }
  static tag(g: THREE.BufferGeometry, v: number) { const n = g.getAttribute('position').count, a = new Float32Array(n).fill(v); g.setAttribute('tag', new THREE.BufferAttribute(a, 1)); return g; }
}

const noColor = new THREE.Color(0);
let sharedTime = { value: 0 }; export const humanTime = sharedTime;
/** skin with stubble, brows, buzz-cut scalp, wet eyes and optional long sleeves painted on the arms */
function skinMaterial(lib: HumanLib, l: Look, sleeve: THREE.Color | null) {
  const s = l.skin, map = s < 0 ? lib.tex.skin_asian : s > 0.55 ? lib.tex.skin_dark : lib.tex.skin_light; const m = new THREE.MeshStandardMaterial({ map, roughness: 0.52, metalness: 0 });
  const t = new THREE.Color(1, 1, 1); if (s >= 0) { if (s <= 0.55) t.setRGB(1 - s * 0.62, 1 - s * 0.86, 1 - s * 1.05); else { const k = (1 - s) / 0.45; t.setRGB(0.82 + k * 0.75, 0.8 + k * 0.62, 0.78 + k * 0.52); } } else t.setRGB(1, 0.97, 0.92);
  m.color.copy(t); const hc = new THREE.Color(HAIR_COL[l.hairColor] ?? HAIR_COL.black);
  const u = { uMask: { value: lib.tex.mask }, uHair: { value: hc }, uAmt: { value: new THREE.Vector3(l.hair === 'bald' ? 0.12 : l.hair === 'buzz' ? 0.82 : 0.55, l.beard === 0 ? 0.07 : l.beard === 1 ? 0.42 : 0.82, l.female ? 0.55 : 0.8) }, uSleeve: { value: sleeve ?? noColor }, uSl: { value: sleeve ? 1 : 0 }, uWet: { value: 0 }, uSh: { value: 1 } };
  m.userData.u = u;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vArm;').replace('#include <begin_vertex>', `#include <begin_vertex>
      vArm=0.; for(int i=0;i<4;i++){ float b=skinIndex[i]; if((b>5.5&&b<7.5)||(b>13.5&&b<15.5)) vArm+=skinWeight[i]; }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vArm; uniform sampler2D uMask; uniform vec3 uHair,uAmt,uSleeve; uniform float uSl,uWet,uSh;').replace('#include <map_fragment>', `#include <map_fragment>
      vec3 mk=texture2D(uMask,vMapUv).rgb*uAmt; float eye=step(.822,vMapUv.x)*step(.825,vMapUv.y); mk*=1.-eye;
      diffuseColor.rgb=mix(diffuseColor.rgb,uHair*(.75+.5*texture2D(map,vMapUv*1.7).g),clamp(max(max(mk.r,mk.g),mk.b),0.,.93));
      float slv=uSl*smoothstep(.45,.55,vArm); diffuseColor.rgb=mix(diffuseColor.rgb,uSleeve,slv);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(mix(roughness,.08,eye),.85,slv)-uWet*.18*(1.-eye);')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      reflectedLight.directDiffuse*=uSh; reflectedLight.directSpecular*=uSh;
      { float ndv=saturate(dot(normal,normalize(vViewPosition))); reflectedLight.directDiffuse+=diffuseColor.rgb*vec3(.10,.025,.012)*pow(1.-ndv,2.)*(1.-slv)*(1.-eye)*dot(reflectedLight.directDiffuse,vec3(.8)); }`);
  }; m.customProgramCacheKey = () => 'skin2'; return m;
}
/** tileable fold map: ridged, warped noise stored as a normal-map gradient */
let wrTex: THREE.DataTexture | null = null;
function wrinkles() {
  if (wrTex) return wrTex; const N = 256, r = new Rng(11), h = new Float32Array(N * N), W: number[][] = []; for (let i = 0; i < 26; i++) W.push([r.int(5) - 2, 1 + r.int(5), r.next() * 6.28, 0.4 + r.next()]);
  const P = (x: number, y: number) => { let wx = x, wy = y; wx += 0.05 * Math.sin(6.283 * (y * 2 + x)) + 0.03 * Math.sin(6.283 * (3 * x - y)); wy += 0.05 * Math.sin(6.283 * (x * 2)) + 0.03 * Math.cos(6.283 * (2 * x + 2 * y)); let v = 0; for (const [a, b, p, w] of W) { const s = Math.sin(6.283 * (a * wx + b * wy * 0.8 + 0) + p); v += w * (1 - Math.abs(s)) ** 2 / (1 + 0.4 * (Math.abs(a) + b)); } return v; };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) h[y * N + x] = P(x / N, y / N); const d = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const gx = h[y * N + ((x + 1) % N)] - h[y * N + ((x + N - 1) % N)], gy = h[((y + 1) % N) * N + x] - h[((y + N - 1) % N) * N + x], o = (y * N + x) * 4; d[o] = clamp(128 - gx * 300, 0, 255); d[o + 1] = clamp(128 - gy * 300, 0, 255); d[o + 2] = 255; d[o + 3] = 255; }
  wrTex = new THREE.DataTexture(d, N, N); wrTex.wrapS = wrTex.wrapT = THREE.RepeatWrapping; wrTex.magFilter = THREE.LinearFilter; wrTex.minFilter = THREE.LinearMipmapLinearFilter; wrTex.generateMipmaps = true; wrTex.needsUpdate = true; return wrTex;
}
export function clothMaterial(map: THREE.Texture, rough = 0.78, flutter = 1, tint?: { top: THREE.Color; leg: number; split: number }) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: rough, metalness: 0, side: THREE.DoubleSide }), u = { uT: sharedTime, uFl: { value: 0 }, uWet: { value: 0 }, uSh: { value: 1 }, uWr: { value: wrinkles() }, uTint: { value: tint?.top ?? new THREE.Color(1, 1, 1) }, uLeg: { value: new THREE.Vector2(tint?.leg ?? 1, tint?.split ?? 9) } }; m.userData.u = u;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float tag; uniform float uT,uFl; varying float vTag; varying vec3 vRest;').replace('#include <begin_vertex>', `#include <begin_vertex>
      vTag=tag; vRest=position; if(tag<1.5){ float hang=tag<.5?smoothstep(1.32,.92,position.y):smoothstep(.95,.6,position.y); float w=sin(position.y*31.+uT*19.+position.x*9.)*.55+sin(position.x*27.-uT*23.+position.z*17.)*.45; transformed+=normal*w*uFl*hang*.011*${flutter.toFixed(1)}; transformed-=normal*(tag<.5?.007*smoothstep(.2,.3,abs(position.x)):.016*smoothstep(.89,.97,position.y)); }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vTag; varying vec3 vRest; uniform float uWet,uSh; uniform vec3 uTint; uniform vec2 uLeg; uniform sampler2D uWr;').replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse*=uSh; reflectedLight.directSpecular*=uSh;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vTag>2.5&&vTag<3.5?.34:roughness; roughnessFactor-=uWet*.25; ')
      .replace('#include <map_fragment>', tint ? '#include <map_fragment>\ndiffuseColor.rgb*=vMapUv.y>.58||vMapUv.x>uLeg.y?uTint:vec3(uLeg.x);' : '#include <map_fragment>')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      if(vTag<1.5){ vec2 q=vRest.xy*vec2(2.1,1.35)+vec2(vRest.z>0.?.0:.37,0.); float amt=.66*(vTag<.5?mix(.16,.5,smoothstep(1.38,.95,vRest.y)+smoothstep(.2,.42,abs(vRest.x))*.8):.45); vec2 g=(texture2D(uWr,q).rg-.5)*2.+(texture2D(uWr,q*2.7+.3).rg-.5)*.9; vec3 tx=normalize(dFdx(vViewPosition)*dFdy(vRest.x)-dFdy(vViewPosition)*dFdx(vRest.x)+1e-6); vec3 ty=normalize(cross(normal,tx)+1e-6); normal=normalize(normal+(tx*g.y+ty*g.x)*amt); }
      if(vTag<2.5){ vec2 k=vRest.xy*vec2(1400.,1400.); float f=length(fwidth(k)); float a=.10*smoothstep(2.6,.5,f); normal=normalize(normal+a*vec3(sin(k.x)*cos(k.y),cos(k.x)*sin(k.y),0.)); }`)
      .replace('#include <opaque_fragment>', `{ float ndv=saturate(dot(normal,normalize(vViewPosition))); if(vTag<2.5) outgoingLight+=diffuseColor.rgb*pow(1.-ndv,3.)*.10*(reflectedLight.indirectDiffuse+reflectedLight.directDiffuse); }\n#include <opaque_fragment>`);
  }; m.customProgramCacheKey = () => 'cloth3' + flutter + (tint ? 't' : ''); return m;
}
function hairMaterial(map: THREE.Texture, color: string, seed: number) {
  const c = new THREE.Color(HAIR_COL[color] ?? HAIR_COL.black).multiplyScalar(1.25); c.offsetHSL(0, 0, ((seed % 17) - 8) * 0.002);
  return new THREE.MeshStandardMaterial({ map, color: c, roughness: 0.55, alphaTest: 0.42, side: THREE.DoubleSide });
}

/** duck-typed skeleton: the animator writes the bone matrices, three.js only uploads them once per frame */
class PoseSkeleton { boneMatrices: Float32Array; boneTexture: THREE.DataTexture; bones: any[] = []; frame = -1; uuid = THREE.MathUtils.generateUUID(); isSkeleton = true; previousBoneMatrices = null; previousBoneTexture = null;
  constructor(m: Float32Array) { this.boneMatrices = new Float32Array(12 * 12 * 4); this.boneTexture = new THREE.DataTexture(this.boneMatrices, 12, 12, THREE.RGBAFormat, THREE.FloatType); this.src = m; }
  private src: Float32Array; init() {} calculateInverses() {} pose() {} computeBoneTexture() { return this; } update() { this.boneMatrices.set(this.src); this.boneTexture.needsUpdate = true; } dispose() { this.boneTexture.dispose(); } }

/** drops triangles whose corners are all hidden (skin under trousers, a top under a looser one) */
function cutaway(g: THREE.BufferGeometry, hidden: (x: number, y: number) => boolean) { const p = g.getAttribute('position'), ix = g.getIndex(), n = ix ? ix.count : p.count, out: number[] = []; for (let i = 0; i < n; i += 3) { const t = [0, 1, 2].map((k) => (ix ? ix.getX(i + k) : i + k)); if (!t.every((v) => hidden(Math.abs(p.getX(v)), p.getY(v)))) out.push(...t); } g.setIndex(out); return g; }
/** a little ease in the sleeves and hem so skin does not show through */
function ease(g: THREE.BufferGeometry, d: number) { const p = g.getAttribute('position'), n = g.getAttribute('normal'); for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + n.getX(i) * d, p.getY(i) + n.getY(i) * d, p.getZ(i) + n.getZ(i) * d); return g; }
let plainTex: THREE.DataTexture | null = null;
const plainCloth = () => { if (!plainTex) { plainTex = new THREE.DataTexture(new Uint8Array([212, 212, 212, 255]), 1, 1); plainTex.colorSpace = THREE.SRGBColorSpace; plainTex.needsUpdate = true; } return plainTex; };
const TOPS: Record<string, number> = { c_tee: 9, c_white: 9, c_fem1: 0.73, c_fem2: 0.73 };
export interface HumanOpts { /** colour of a plain top, brightness of the trousers */ top?: string; leg?: number; look: Look; outfit: Outfit; kitTex?: THREE.Texture; sleeve?: THREE.Color | null; shadowLod?: boolean; lods?: boolean }
export class Human {
  group = new THREE.Group(); anim: Animator; skel: PoseSkeleton; private lod0: THREE.Object3D[] = []; private lod1: THREE.Object3D[] = []; mats: THREE.Material[] = []; look: Look; clothU: any; skinU: any;
  constructor(lib: HumanLib, o: HumanOpts) {
    const l = o.look, w = lib.weights(l); this.look = l; this.anim = new Animator(lib.rig, lib.clips, lib.joints(w)); this.anim.scale = l.height / (l.female ? 1.72 : 1.82); this.skel = new PoseSkeleton(this.anim.mats); const kit = o.outfit === 'kit' || o.outfit === 'keeper';
    const skin = skinMaterial(lib, l, o.sleeve ?? null); this.skinU = skin.userData.u; this.mats.push(skin);
    const blue = l.skin >= 0 && l.skin < 0.3 && l.hairColor !== 'black' && l.seed % 3 !== 0, cell = blue ? [2, 600, 130, 130] : [845, 5, 170, 170];
    const cloth = kit ? clothMaterial(o.kitTex!) : null; if (cloth) { this.clothU = cloth.userData.u; this.mats.push(cloth); }
    const kitGeo = (lod: number) => { const n: [string, readonly number[], number][] = [['shirt', ATLAS.shirt, 0], ['shorts', ATLAS.shorts, 1], ['socks', ATLAS.socks, 2], ['boots', ATLAS.boots, 3]]; if (o.outfit === 'keeper') n.push(['gloves', ATLAS.gloves, 4]); return mergeGeometries(n.map(([k, r, t]) => HumanLib.tag(HumanLib.remap(l.female && k === 'shirt' ? ease(lib.part(k, lod, w), 0.007) : lib.part(k, lod, w), r), t)))!; };
    const skinGeo = (lod: number) => { const s = lib.part('skin', lod, w); if (!kit) cutaway(s, (x, y) => y < 0.88 && x < 0.4); if (lod) return s; return mergeGeometries([s, HumanLib.remap(lib.part('eyes', 0, w), cell)])!; };
    const add = (g: THREE.BufferGeometry, m: THREE.Material, list: THREE.Object3D[], shadow = true) => { const s = new THREE.SkinnedMesh(g, m); s.bindMode = 'detached'; s.bind(this.skel as any, new THREE.Matrix4()); s.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.7); s.castShadow = shadow; s.receiveShadow = true; this.group.add(s); list.push(s); return s; };
    add(skinGeo(0), skin, this.lod0, !kit);
    if (kit) { add(kitGeo(0), cloth!, this.lod0, false); if (o.lods !== false) { add(skinGeo(1), skin, this.lod1, false); const k1 = kitGeo(1); add(k1, cloth!, this.lod1, false);
      // one light proxy casts the shadow for the whole body
      const sg = mergeGeometries([lib.part('skin', 1, w), lib.part('shirt', 1, w), lib.part('shorts', 1, w), lib.part('boots', 1, w)])!; const sm = add(sg, shadowOnly, [], true); sm.receiveShadow = false; } else { add(skinGeo(1), shadowOnly, [], true); add(kitGeo(1), shadowOnly, [], true); } }
    else { const c = HumanLib.tag(lib.part(o.outfit, 0, w), 5); if (o.outfit === 'c_fem2') { cutaway(c, (_x, y) => y > 0.97); const tm = clothMaterial(plainCloth(), 0.85, 1, { top: new THREE.Color(o.top ?? '#d8d4c8'), leg: 1, split: -1 }); this.mats.push(tm); add(HumanLib.tag(ease(lib.part('shirt', 0, w), 0.008), 0), tm, this.lod0); } const cm = clothMaterial(lib.tex[o.outfit], 0.85, 1, TOPS[o.outfit] ? { top: new THREE.Color(o.top ?? '#d8d4c8'), leg: o.leg ?? 1, split: TOPS[o.outfit] } : undefined); this.mats.push(cm); add(c, cm, this.lod0); const sh = clothMaterial(lib.tex.c_shoes, 0.6); this.mats.push(sh); add(HumanLib.tag(l.female ? cutaway(lib.part('c_shoes', 0, w), (_x, y) => y > 0.1) : lib.part('c_shoes', 0, w), 5), sh, this.lod0, false); }
    const h = HAIR_PART[l.hair]; if (h) { const hm = hairMaterial(lib.tex[h[1]], l.hairColor, l.seed); this.mats.push(hm); add(lib.part(h[0], 0, w), hm, [], false); }
    this.setLod(0);
  }
  /** 1 in the sun, 0 under the stadium roof's shadow */
  shade(k: number) { this.skinU.uSh.value = k; if (this.clothU) this.clothU.uSh.value = k; }
  setLod(n: number) { if (!this.lod1.length) return; for (const m of this.lod0) m.visible = n === 0; for (const m of this.lod1) m.visible = n > 0; }
  place(x: number, y: number, z: number, heading: number) { this.group.position.set(x, y, z); this.group.rotation.y = heading; }
  dispose() { this.group.traverse((o) => { if ((o as THREE.Mesh).geometry) (o as THREE.Mesh).geometry.dispose(); }); for (const m of this.mats) m.dispose(); this.skel.dispose(); }
}
const shadowOnly = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); shadowOnly.onBeforeCompile = () => {};
export const lookSeed = (s: string | number) => hash(String(s));
