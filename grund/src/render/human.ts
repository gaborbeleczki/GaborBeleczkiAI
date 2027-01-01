import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Animator, DIRS, TIPS, MIRROR, RING, SIDE, type Girth, type RigDef } from '../anim/animator.ts';
import { parseClips, parsePack, type ClipSet } from '../anim/clips.ts';
import { asset, binary } from '../core/asset.ts';
import { buildMoves, type Moves } from '../anim/moves.ts';
import { clamp, hash, Rng } from '../core/math.ts';
import { ATLAS, PRINT, setSeams, type KitTex } from './kit.ts';

export interface Look {
  seed: number; height: number; /** 0 light .. 1 dark, negative = east-asian face family */ skin: number; hair: string; hairColor: string; beard: number;
  bulk?: number; slim?: number; heavy?: number; female?: number;
}
export type Outfit = 'kit' | 'keeper' | 'c_tee' | 'c_white' | 'c_shirt' | 'c_jacket' | 'c_suit' | 'c_fem1' | 'c_fem2';
interface PartDef { name: string; lod: number; n: number; t: number; pos: number; uv: number; idx: number; wid?: number; nor?: number; tan?: number; ci?: number; cw?: number; si: number; sw: number; mor: Record<string, number[]> }

/** a hairstyle: card part (null = only painted), how dense the painted scalp under it is, and how far the sides are faded */
const HAIR: Record<string, [string | null, number, number]> = { bald: [null, 0.1, 0], buzz: [null, 0.78, 0.55], crop: ['h_crop', 0.98, 0.35], quiff: ['h_quiff', 0.98, 0.6], part: ['h_part', 0.98, 0], slick: ['h_slick', 0.98, 0], curls: ['h_curls', 0.98, 0.75], mop: ['h_mop', 0.95, 0], afro: ['h_afro', 0.95, 0], afrolow: ['h_afrolow', 0.95, 0], rows: ['h_rows', 0.55, 0.1], twists: ['h_twists', 0.98, 0.7], bun: ['h_bun', 0.98, 0], curtain: ['h_curtain', 0.95, 0], long: ['h_long', 0.95, 0] };
/** the broad style in the player data, narrowed down so that team-mates do not share one haircut */
export function hairStyle(l: Look): string {
  const n = (l.seed * 7919 + 13) % 97, pick = (a: string[]) => a[n % a.length], dark = l.skin > 0.55;
  switch (l.hair) {
    case 'short': return dark ? pick(['buzz', 'curls', 'buzz', 'afrolow']) : pick(['crop', 'quiff', 'crop', 'part', 'quiff']);
    case 'side': return dark ? pick(['curls', 'buzz']) : pick(['part', 'part', 'quiff']);
    case 'curly': return dark ? pick(['curls', 'twists', 'curls']) : pick(['mop', 'mop', 'curls']);
    case 'afro': return pick(['afrolow', 'afrolow', 'afro']); case 'braids': return pick(['rows', 'twists']); case 'long': return l.female ? 'long' : pick(['curtain', 'long', 'curtain']);
    default: return HAIR[l.hair] ? l.hair : 'crop';
  }
}
export const HAIR_COL: Record<string, number> = { black: 0x0e0b0a, brown: 0x412a1b, blond: 0xb08a55, ginger: 0x93461d, grey: 0x86868a, bleached: 0xd9c48f, darkbrown: 0x22160f };
export class HumanLib {
  rig!: RigDef; clips!: ClipSet; moves!: Moves; private head: any; private base = 0; private buf!: ArrayBuffer; private parts = new Map<string, PartDef>(); faces = 18;
  tex: Record<string, THREE.Texture> = {}; private texLoader = new THREE.TextureLoader(); private root = 'human/'; aniso = 4;
  async load(root = 'human/', onProgress?: (n: number) => void) {
    this.root = root; this.init(...(await Promise.all([binary(root + 'human.bin'), binary(root + 'anim.bin'), binary(root + 'moves.bin')]))); onProgress?.(0.5);
    await Promise.all(['skin_light.jpg', 'skin_light2.jpg', 'skin_dark.jpg', 'skin_dark2.jpg', 'skin_asian.jpg', 'skin_d.jpg', 'cloth.jpg', 'mask.png', 'brow.png', 'hair.png'].map((f) => this.texture(f))); onProgress?.(1);
  }
  /** bodies and movements, without the pictures */
  init(h: ArrayBuffer, a: ArrayBuffer, mv: ArrayBuffer) {
    const { head, base, buf } = parsePack(h); this.head = head; this.base = base; this.buf = buf; this.faces = head.faces;
    const J = new Float32Array(63); head.joints.forEach((j: number[], i: number) => J.set(j, i * 3)); this.rig = { bones: head.bones, parents: head.parents, joints: J, drop: head.drop };
    for (const p of head.parts) this.parts.set(p.name + p.lod, p); setSeams(head.seams); this.clips = parseClips(a, MIRROR); this.moves = buildMoves(mv, this.clips, this.rig.joints, this.rig.parents, MIRROR);
  }
  async texture(f: string) { const k = f.replace(/\..*/, ''); if (this.tex[k]) return this.tex[k]; const t = await this.texLoader.loadAsync(asset(this.root + f)); t.colorSpace = ['mask', 'brow', 'skin_d', 'cloth', 'hair'].includes(k) ? THREE.NoColorSpace : THREE.SRGBColorSpace; t.anisotropy = this.aniso; if (k.startsWith('c_')) t.wrapS = t.wrapT = THREE.RepeatWrapping; this.tex[k] = t; return t; }

  weights(l: Look): Record<string, number> {
    const r = new Rng(l.seed), w: Record<string, number> = {}, dark = l.skin < 0 ? 0 : l.skin; w.african = clamp((dark - 0.35) * 1.7, 0, 1); w.asian = l.skin < 0 ? 0.95 : 0; w.bulk = l.bulk ?? 0; w.slim = l.slim ?? 0; w.heavy = l.heavy ?? 0; w.female = l.female ?? 0;
    for (let i = 0; i < this.faces; i++) w['f' + i] = clamp(r.gauss() * 0.34, -0.75, 0.75) * (l.female ? 0.5 : 1) * (i < 4 ? 0.42 : i > 17 && i < 23 ? 0.6 : 1); return w;
  }
  joints(w: Record<string, number>) { const J = this.rig.joints.slice(); for (const k in this.head.jmorph) { const a = w[k] ?? 0; if (a) this.head.jmorph[k].forEach((d: number[], i: number) => { J[i * 3] += d[0] * a; J[i * 3 + 1] += d[1] * a; J[i * 3 + 2] += d[2] * a; }); } return J; }

  private palms: Float32Array | null = null;
  /** points spread over the skin of both hands, where they go when a hand closes and opens */
  private hands(): Float32Array {
    if (this.palms) return this.palms; const c = this.part('skin', 0, {}), at = (k: string) => c.getAttribute(k).array, p = at('position'), si = at('skinIndex'), sw = at('skinWeight'), fi = at('aFist'), op = at('aOpen'), J = this.rig.joints, out = (this.palms = new Float32Array(2 * TIPS * 9));
    for (const s of [0, 1]) { const bone = s ? 16 : 8, V: number[][] = []; for (let i = 0; i < p.length / 3; i++) { let f = 0; for (let q = 0; q < 4; q++) if (si[i * 4 + q] === bone) f += sw[i * 4 + q]; if (f > 200) V.push([0, 1, 2].map((j) => p[i * 3 + j] - J[bone * 3 + j]).concat([0, 1, 2].map((j) => fi[i * 4 + j] * 0.00005), [0, 1, 2].map((j) => op[i * 4 + j] * 0.00005))); }
      const d = V.map((v) => 1 / Math.hypot(v[0], v[1], v[2])), far = (a: number[], b: number[]) => { let q = 0; for (let j = 0; j < 3; j++) q += (a[j] - b[j]) ** 2 + (a[j] + a[j + 3] - b[j] - b[j + 3]) ** 2 + 0.5 * (a[j] + a[j + 6] - b[j] - b[j + 6]) ** 2; return q; }; let k = d.indexOf(Math.min(...d)); d.fill(Infinity);
      for (let n = 0; n < TIPS; n++) { const v = V[k]; out.set(v, (s * TIPS + n) * 9); let m = 0; for (let i = 0; i < V.length; i++) { d[i] = Math.min(d[i], far(V[i], v)); if (d[i] > d[m]) m = i; } k = m; } }
    return out;
  }
  private girths = new Map<string, Girth>();
  /** outline of the clothes of this build, sleeves left out: slices through trunk and thighs, stretched tight like a band around them */
  girth(outfit: Outfit, w: Record<string, number>): Girth {
    const kit = outfit === 'kit' || outfit === 'keeper', B = ['bulk', 'slim', 'heavy', 'female'], v: Record<string, number> = {}; for (const k of B) v[k] = Math.round((w[k] ?? 0) * 5) / 5; const id = (kit ? 'kit' : outfit) + B.map((k) => v[k]).join(); let g = this.girths.get(id); if (g) return g;
    const J = this.joints(v), hip = J[28], n = 13, tn = 11; g = { y: hip - 0.12, n, r: new Float32Array(n * DIRS), z: new Float32Array(n), ty: hip - 0.02, tn, leg: new Float32Array(tn * DIRS), hand: this.hands() }; const body: number[][] = Array.from({ length: n }, () => []), legs: number[][] = Array.from({ length: tn }, () => []);
    for (const nm of kit ? ['shirt', 'shorts'] : outfit === 'c_fem2' ? [outfit, 'shirt'] : [outfit]) {
      const c = this.part(nm, 1, v), p = c.getAttribute('position').array, si = c.getAttribute('skinIndex').array, sw = c.getAttribute('skinWeight').array, ix = c.getIndex()!.array, arm = (i: number) => { let s = 0; for (let q = 0; q < 4; q++) { const b = si[i * 4 + q]; if ((b > 5 && b < 9) || (b > 13 && b < 17)) s += sw[i * 4 + q]; } return s > 90; };
      const slice = (t: number, y: number, out: number[]) => { for (let e = 0; e < 3; e++) { const a = ix[t + e] * 3, b = ix[t + ((e + 1) % 3)] * 3, ya = p[a + 1] - y, yb = p[b + 1] - y; if (ya < 0 === yb < 0) continue; const u = ya / (ya - yb); out.push(p[a] + (p[b] - p[a]) * u, p[a + 2] + (p[b + 2] - p[a + 2]) * u); } };
      for (let t = 0; t < ix.length; t += 3) {
        if (arm(ix[t]) || arm(ix[t + 1]) || arm(ix[t + 2])) continue; const a = p[ix[t] * 3 + 1], b = p[ix[t + 1] * 3 + 1], d = p[ix[t + 2] * 3 + 1], y0 = Math.min(a, b, d), y1 = Math.max(a, b, d);
        for (let k = Math.max(0, Math.ceil((y0 - g.y) / RING)); k < n && g.y + k * RING <= y1; k++) slice(t, g.y + k * RING, body[k]);
        if (nm !== 'shirt') for (let k = Math.max(0, Math.ceil((g.ty - y1) / RING)); k < tn && g.ty - k * RING >= y0; k++) slice(t, g.ty - k * RING, legs[k]);
      }
    }
    body.forEach((P, k) => { let lo = 9, hi = -9; for (let i = 0; i < P.length; i += 2) if (Math.abs(P[i]) < 0.06) { lo = Math.min(lo, P[i + 1]); hi = Math.max(hi, P[i + 1]); } g!.z[k] = lo < hi ? (lo + hi) / 2 : k ? g!.z[k - 1] : 0; band(g!.r, k * DIRS, P, SIDE, g!.z[k]); });
    legs.forEach((P, k) => band(g!.leg, k * DIRS, P, 0, J[29] + ((J[32] - J[29]) * (J[28] - (g!.ty - k * RING))) / (J[28] - J[31])));
    for (const [T, m] of [[g.r, n], [g.leg, tn]] as const) for (let o = DIRS; o < m * DIRS; o++) if (!T[o]) T[o] = T[o - DIRS] * (T === g.r ? 1 : 0.9); /* bare skin below the hem */ this.girths.set(id, g); return g;
  }

  /** mixes the morph targets on the CPU and returns a ready skinned geometry */
  part(name: string, lod: number, w: Record<string, number>): THREE.BufferGeometry {
    const p = this.parts.get(name + lod) ?? this.parts.get(name + '0')!, b = this.base, B = this.buf, n3 = p.n * 3, pos = new Float32Array(n3), raw = new Int16Array(B, b + p.pos, n3); for (let i = 0; i < n3; i++) pos[i] = raw[i] / 16000;
    for (const k in p.mor) {
      const a = (w[k] ?? 0) / 20000; if (!a) continue; const m = p.mor[k];
      if (m.length === 1) { const d = new Int16Array(B, b + m[0], n3); for (let i = 0; i < n3; i++) pos[i] += d[i] * a; }
      else { const d = new Int16Array(B, b + m[0], m[2] * 3), ix = new Uint16Array(B, b + m[1], m[2]); for (let i = 0; i < ix.length; i++) { const o = ix[i] * 3; pos[o] += d[i * 3] * a; pos[o + 1] += d[i * 3 + 1] * a; pos[o + 2] += d[i * 3 + 2] * a; } }
    }
    if (p.ci !== undefined) { // hair rides on a small cage of skull points
      const nc = this.head.ncage as number, cage = new Float32Array(nc * 3); for (const k in this.head.cage) { const a = (w[k] ?? 0) / 20000; if (!a) continue; const d = new Int16Array(B, b + this.head.cage[k], nc * 3); for (let i = 0; i < d.length; i++) cage[i] += d[i] * a; }
      const ci = new Uint8Array(B, b + p.ci, p.n * 4), cw = new Uint8Array(B, b + p.cw!, p.n * 4); for (let i = 0; i < p.n; i++) for (let q = 0; q < 4; q++) { const o = ci[i * 4 + q] * 3, f = cw[i * 4 + q] / 255; pos[i * 3] += cage[o] * f; pos[i * 3 + 1] += cage[o + 1] * f; pos[i * 3 + 2] += cage[o + 2] * f; }
    }
    const idx = new Uint16Array(B, b + p.idx, p.t * 3), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    if (p.mor.down) { // the shape shoulders and sleeves take when the arms hang
      const m = p.mor.down, dn = new Int16Array(p.n * 4), n = m.length === 1 ? p.n : m[2], d = new Int16Array(B, b + m[0], n * 3), ix = m.length === 1 ? null : new Uint16Array(B, b + m[1], n); for (let i = 0; i < n; i++) dn.set(d.subarray(i * 3, i * 3 + 3), (ix ? ix[i] : i) * 4); g.setAttribute('aDown', new THREE.BufferAttribute(dn, 4));
    }
    if (p.mor.fist) { // how every point of the hand moves when the fingers close or spread, and which points belong to the first finger
      const fist = new Int16Array(p.n * 4), open = new Int16Array(p.n * 4), get = (k: string, f: (i: number, x: number, y: number, z: number) => void) => { const m = p.mor[k], n = m.length === 1 ? p.n : m[2], d = new Int16Array(B, b + m[0], n * 3), ix = m.length === 1 ? null : new Uint16Array(B, b + m[1], n); for (let i = 0; i < n; i++) f(ix ? ix[i] : i, d[i * 3], d[i * 3 + 1], d[i * 3 + 2]); };
      get('fist', (i, x, y, z) => { fist[i * 4] = x; fist[i * 4 + 1] = y; fist[i * 4 + 2] = z; }); get('index', (i, x) => { fist[i * 4 + 3] = x; }); get('open', (i, x, y, z) => { open[i * 4] = x; open[i * 4 + 1] = y; open[i * 4 + 2] = z; }); g.setAttribute('aFist', new THREE.BufferAttribute(fist, 4)); g.setAttribute('aOpen', new THREE.BufferAttribute(open, 4));
    }
    if (p.nor !== undefined) { g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(B.slice(b + p.nor, b + p.nor + n3)), 3, true)); g.setAttribute('aTan', new THREE.BufferAttribute(new Int8Array(B.slice(b + p.tan!, b + p.tan! + n3)), 3, true)); }
    else {
      const wid = new Uint16Array(B, b + p.wid!, p.n), acc = new Float32Array(n3), nor = new Float32Array(n3);
      for (let i = 0; i < idx.length; i += 3) {
        const a = idx[i] * 3, c = idx[i + 1] * 3, d = idx[i + 2] * 3, ux = pos[c] - pos[a], uy = pos[c + 1] - pos[a + 1], uz = pos[c + 2] - pos[a + 2], vx = pos[d] - pos[a], vy = pos[d + 1] - pos[a + 1], vz = pos[d + 2] - pos[a + 2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        for (const q of [idx[i], idx[i + 1], idx[i + 2]]) { const o = wid[q] * 3; acc[o] += nx; acc[o + 1] += ny; acc[o + 2] += nz; }
      }
      for (let i = 0; i < p.n; i++) { const o = wid[i] * 3, l = Math.hypot(acc[o], acc[o + 1], acc[o + 2]) || 1; nor[i * 3] = acc[o] / l; nor[i * 3 + 1] = acc[o + 1] / l; nor[i * 3 + 2] = acc[o + 2] / l; }
      g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    }
    const ur = new Int16Array(B, b + p.uv, p.n * 2), uv = new Float32Array(p.n * 2); for (let i = 0; i < uv.length; i++) uv[i] = ur[i] / 32000; g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(B.slice(b + p.si, b + p.si + p.n * 4)), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(B.slice(b + p.sw, b + p.sw + p.n * 4)), 4, true)); g.setIndex(new THREE.BufferAttribute(idx.slice(), 1)); return g;
  }
  static remap(g: THREE.BufferGeometry, r: readonly number[], size = 1024) { const u = g.getAttribute('uv') as THREE.BufferAttribute; for (let i = 0; i < u.count; i++) u.setXY(i, (r[0] + clamp(u.getX(i), 0.004, 0.996) * r[2]) / size, 1 - (r[1] + (1 - clamp(u.getY(i), 0.004, 0.996)) * r[3]) / size); return g; }
  /** the same data for parts without fingers, so that they can share one mesh with the hands */
  static armless(g: THREE.BufferGeometry) { if (!g.getAttribute('aDown')) g.setAttribute('aDown', new THREE.BufferAttribute(new Int16Array(g.getAttribute('position').count * 4), 4)); return g; }
  static handless(g: THREE.BufferGeometry) { if (!g.getAttribute('aFist')) for (const k of ['aFist', 'aOpen']) g.setAttribute(k, new THREE.BufferAttribute(new Int16Array(g.getAttribute('position').count * 4), 4)); return g; }
  static tag(g: THREE.BufferGeometry, v: number) { const n = g.getAttribute('position').count, a = new Float32Array(n).fill(v); g.setAttribute('tag', new THREE.BufferAttribute(a, 1)); return g; }
}

/** hanging arms: uDown says how far the left and the right arm hang */
const ARM_DEF = 'attribute vec4 aDown; uniform vec2 uDown;', ARM = 'transformed+=aDown.xyz*(position.x>0.?uDown.x:uDown.y)*.00005;';
/** fingers: uHand holds left and right hand (1 loosely closed, 0 hanging relaxed, -1 spread) and how far each first finger points */
const HAND_DEF = 'attribute vec4 aFist,aOpen; uniform vec4 uHand;', HAND = `{ bool lf=position.x>0.; float h=lf?uHand.x:uHand.y; h=mix(h,-.6,(lf?uHand.z:uHand.w)*aFist.w*.001); transformed+=(aFist.xyz*max(h,0.)+aOpen.xyz*max(-h,0.))*.00005; }`;
const noColor = new THREE.Color(0);
let sharedTime = { value: 0 }; export const humanTime = sharedTime;
/** average forehead colour of each painted skin, and the tones players should end up with, from fair to very dark */
const SKIN_BASE: Record<string, string> = { skin_light: '#ecb490', skin_light2: '#d8a582', skin_dark: '#583827', skin_dark2: '#663c27', skin_asian: '#d2a282' };
const TONES: [number, string][] = [[0, '#e9bda4'], [0.2, '#dcab8b'], [0.35, '#c99673'], [0.5, '#aa7a59'], [0.65, '#865a41'], [0.8, '#654332'], [1, '#4a3126']];
export function skinTone(s: number) { if (s < 0) return new THREE.Color('#d9ab88'); let i = 0; while (i < TONES.length - 2 && s > TONES[i + 1][0]) i++; const a = TONES[i], b = TONES[i + 1]; return new THREE.Color(a[1]).lerp(new THREE.Color(b[1]), clamp((s - a[0]) / (b[0] - a[0]), 0, 1)); }
let grainTex: THREE.DataTexture | null = null;
/** single hairs seen from above, tileable: stubble and shaved scalps */
function grain() {
  if (grainTex) return grainTex; const N = 256, r = new Rng(17), a = new Float32Array(N * N); for (let i = 0; i < 5200; i++) { const x = r.next() * N, y = r.next() * N, h = 0.55 + r.next() * 0.45, an = 1.2 + r.next() * 0.7; for (let k = 0; k < 4; k++) { const px = Math.floor(x + Math.cos(an) * k * 0.8 + N) % N, py = Math.floor(y + Math.sin(an) * k * 0.8 + N) % N; a[py * N + px] = Math.max(a[py * N + px], h * (1 - k * 0.12)); } }
  const d = new Uint8Array(N * N * 4); for (let i = 0; i < a.length; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = a[i] * 255; d[i * 4 + 3] = 255; } grainTex = new THREE.DataTexture(d, N, N); grainTex.wrapS = grainTex.wrapT = THREE.RepeatWrapping; grainTex.magFilter = THREE.LinearFilter; grainTex.minFilter = THREE.LinearMipmapLinearFilter; grainTex.generateMipmaps = true; grainTex.anisotropy = 4; grainTex.needsUpdate = true; return grainTex;
}
/** the detail maps keep the slope in red and green and the shade between folds in blue */
const DETAIL = `vec3 dt=texture2D(normalMap,vNormalMapUv).rgb; vec3 mapN=vec3(dt.rg*2.-1.,0.); mapN.xy*=normalScale; mapN.z=sqrt(saturate(1.-dot(mapN.xy,mapN.xy))); normal=normalize(tbn*mapN);`;
/** skin with pores, lips, stubble, brows, a shaved or faded scalp, wet eyes and optional long sleeves painted on the arms */
function skinMaterial(lib: HumanLib, l: Look, sleeve: THREE.Color | null, cloth = false) {
  const s = l.skin, alt = l.seed % 5 < 2, key = s < 0 ? 'skin_asian' : s > 0.55 ? (alt ? 'skin_dark2' : 'skin_dark') : alt && !l.female ? 'skin_light2' : 'skin_light', m = new THREE.MeshStandardMaterial({ map: lib.tex[key], normalMap: lib.tex.skin_d, roughness: 0.54, metalness: 0 }); m.normalScale.setScalar(l.female ? 0.6 : 0.9);
  const t = skinTone(s), b = new THREE.Color(SKIN_BASE[key]), v = (hash('t' + l.seed) % 100) / 100 - 0.5; m.color.setRGB((t.r / b.r) * (1 + v * 0.10), (t.g / b.g) * (1 + v * 0.04), (t.b / b.b) * (1 - v * 0.02)); const hc = new THREE.Color(HAIR_COL[l.hairColor] ?? HAIR_COL.black), st = HAIR[hairStyle(l)], bw = (l.seed * 31) % 10 / 10;
  const u = { uMask: { value: lib.tex.mask }, uBrow: { value: lib.tex.brow }, uGrain: { value: grain() }, uHair: { value: hc }, uAmt: { value: new THREE.Vector4(st[1], l.female ? 0 : l.beard === 0 ? 0.1 : l.beard === 1 ? 0.55 : 1, l.female ? 0.62 : 0.8 + bw * 0.3, st[2]) }, uBr: { value: bw > 0.5 ? 1 : 0 }, uSleeve: { value: sleeve ?? noColor }, uSl: { value: sleeve ? 1 : 0 }, uWet: { value: 0 }, uSh: { value: 1 }, uCov: { value: cloth ? 1 : 0 }, uTor: { value: l.female ? 0.016 : 0.010 }, uHand: { value: new THREE.Vector4() }, uDown: { value: new THREE.Vector2() }, /* shoulder and elbow; heights of neck, head, hip and knee of this very body */ uJa: { value: new THREE.Vector4() }, uJb: { value: new THREE.Vector4() } };
  m.userData.u = u;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + HAND_DEF + ARM_DEF + '\nvarying float vArm; varying vec3 vRest,vRN; varying float vHy; uniform float uSl,uCov,uTor; uniform vec4 uJa,uJb;').replace('#include <begin_vertex>', `#include <begin_vertex>
      ${HAND} ${ARM}
      vRest=position; vRN=normal; vArm=0.; for(int i=0;i<4;i++){ float b=skinIndex[i]; if((b>5.5&&b<7.5)||(b>13.5&&b<15.5)) vArm+=skinWeight[i]; } transformed+=normal*uSl*.0045*smoothstep(.4,.6,vArm);
      { float ax=abs(position.x), t=dot(vec2(ax,position.y)-uJa.xy,uJa.zw), leg=(position.y-uJb.w)/(uJb.z-uJb.w); vHy=position.y-uJb.y;
        if(ax>uJa.x-.016&&leg>1.) transformed-=normal*uCov*.014*smoothstep(.80,.68,t); else if(leg>1.02) transformed-=normal*uTor*smoothstep(uJb.x-.04,uJb.x-.12,position.y); else transformed-=normal*uCov*(.020*smoothstep(.235,.315,leg)+.010*smoothstep(.40,.47,leg)+.009*smoothstep(-.055,-.10,leg)); }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vArm,vHy; varying vec3 vRest,vRN; uniform sampler2D uMask,uBrow,uGrain; uniform vec3 uHair,uSleeve; uniform vec4 uAmt; uniform float uSl,uWet,uSh,uBr;').replace('#include <map_fragment>', `#include <map_fragment>
      float eye=step(vMapUv.x,.385)*step(vMapUv.y,.1315); vec3 mk=texture2D(uMask,vMapUv).rgb*(1.-eye); float gr=texture2D(uGrain,vMapUv*7.).r, far=smoothstep(.25,1.6,length(fwidth(vMapUv*7.*256.))*.5); gr=mix(gr,.42,far);
      float cov=step(.93,uAmt.x), fade=mix(1.,smoothstep(-.004,.096,vHy),uAmt.w); float gs=mix(texture2D(uGrain,vMapUv*11.).r,.42,smoothstep(.2,1.3,length(fwidth(vMapUv*11.*256.))*.5)); float sc=mix(smoothstep(.16,.86,mk.r+(gs-.42)*.55*smoothstep(1.,.3,mk.r))*(.62+.55*gs),smoothstep(.14,.52,mk.r+(gs-.42)*.4)*1.02,cov)*uAmt.x*fade; float bm=smoothstep(.04,.85,mk.g); float bd=mix(smoothstep(.40,.95,bm+(min(gr*1.5,1.)-.45)*.8),bm,far)*uAmt.y; float br=max(mk.b,uBr*texture2D(uBrow,vMapUv).r*(1.-eye)); br=smoothstep(.08,.85,br+(gr-.5)*.5*step(.03,br))*uAmt.z;
      vec3 hc=mix(uHair,diffuseColor.rgb*.3,.12*(1.-cov*sc)); float hv=clamp(max(max(sc,bd),br),0.,.97+.03*cov)*(1.-eye); diffuseColor.rgb=mix(diffuseColor.rgb,hc,hv)*(1.-.45*sc*sc);
      diffuseColor.rgb=mix(diffuseColor.rgb,texture2D(map,vMapUv).rgb*mix(.26,.70,smoothstep(.55,-.10,vRN.y)),eye);
      float slv=uSl*smoothstep(.45,.55,vArm); diffuseColor.rgb=mix(diffuseColor.rgb,uSleeve,slv);`)
      .replace('#include <normal_fragment_maps>', DETAIL.replace('*=normalScale;', '*=normalScale*(1.-.85*sc);') + ' normal=normalize(mix(normal,nonPerturbedNormal,max(eye,slv)));')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(mix(roughness+.22*max(sc,bd),.06,eye),.85,slv)-uWet*.2*(1.-eye);')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      float ao=mix(mix(dt.b,1.,.6*sc),1.,max(eye,slv)); reflectedLight.indirectDiffuse*=mix(vec3(1.),vec3(ao),vec3(.75,.95,1.)); reflectedLight.indirectSpecular*=ao*ao; reflectedLight.directSpecular*=ao; reflectedLight.directDiffuse*=mix(vec3(1.),vec3(ao),vec3(.35,.55,.6));
      #if NUM_DIR_LIGHTS > 0
      { float nl=dot(nonPerturbedNormal,directionalLights[0].direction); float k=smoothstep(-.13,.05,nl)*(1.-smoothstep(.05,.34,nl)); reflectedLight.directDiffuse+=diffuseColor.rgb*directionalLights[0].color*vec3(.042,.013,.006)*k*(1.-slv)*(1.-eye)*ao; }
      #endif
      reflectedLight.directDiffuse*=uSh; reflectedLight.directSpecular*=uSh;`);
  }; m.customProgramCacheKey = () => 'skin15'; return m;
}
const rectV = (r: readonly number[]) => `vec4(${r.map((v) => v.toFixed(1)).join(',')})`;
const PRINTS = Object.values(PRINT).map((r) => `{ vec2 p=(au-${rectV(r.slice(0, 4))}.xy)/${rectV(r.slice(0, 4))}.zw; if(p.x>0.&&p.y>0.&&p.x<1.&&p.y<1.){ vec4 r=${rectV(r.slice(4))}/512.; vec2 q=r.xy+p*r.zw; q.y=1.-q.y; vec2 k=r.zw/${rectV(r.slice(0, 4))}.zw*1024.; vec4 d=textureGrad(uPrint,q,dFdx(vMapUv)*k,dFdy(vMapUv)*k); diffuseColor.rgb=diffuseColor.rgb*(1.-d.a)+d.rgb; } }`).join('\n');
export function clothMaterial(map: THREE.Texture, rough = 0.78, flutter = 1, tint?: { top: THREE.Color; leg: number; split: number }, kit?: KitTex | null, folds?: THREE.Texture, hand?: { value: THREE.Vector4 }, down?: { value: THREE.Vector2 }) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: rough, metalness: 0, side: THREE.DoubleSide, normalMap: folds ?? null }), bc = new THREE.Color('#' + (kit?.boots ?? 'f5f5f5')), light = bc.r * 0.3 + bc.g * 0.6 + bc.b * 0.1 > 0.3; m.normalScale.setScalar(1.25);
  const u = { uT: sharedTime, uFl: { value: 0 }, uDy: { value: 0 }, uWet: { value: 0 }, uSh: { value: 1 }, uTint: { value: tint?.top ?? new THREE.Color(1, 1, 1) }, uLeg: { value: new THREE.Vector2(tint?.leg ?? 1, tint?.split ?? 9) }, uPrint: { value: kit?.print ?? null }, uBoot: { value: bc }, uBoot2: { value: new THREE.Color(light ? '#141414' : '#f2f2f2') }, uBand: { value: kit?.band ? new THREE.Vector4(...new THREE.Color('#' + kit.band).toArray(), 1) : new THREE.Vector4(0, 0, 0, 0) } }; if (hand) (u as any).uHand = hand; (u as any).uDown = down ?? { value: new THREE.Vector2() }; m.userData.u = u; const pr = !!kit?.print;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + (hand ? HAND_DEF : '') + ARM_DEF + '\nattribute float tag; attribute vec2 aHem; uniform float uT,uFl,uDy; varying float vTag; varying vec3 vRest;').replace('#include <skinning_vertex>', `#include <skinning_vertex>
#ifdef USE_SKINNING
      { /* the hem of the shirt hangs freely, but a thigh or the seat that comes out from under it carries it along */ float s=aHem.x+aHem.y; if(s>0.){ vec3 n=normalize(objectNormal),b=((getBoneMatrix(0.)*(1.-s)+getBoneMatrix(9.)*aHem.x+getBoneMatrix(17.)*aHem.y)*vec4(position,1.)).xyz+n*.003; transformed=mix(transformed,b,smoothstep(-.006,.014,dot(b-transformed,n))*smoothstep(1.05,.97,position.y-uDy)); } }
#endif`).replace('#include <begin_vertex>', `#include <begin_vertex>
      ${hand ? HAND : ''} ${ARM}
      vTag=tag; vRest=position; if(tag<1.5){ float py=position.y-uDy, hang=tag<.5?smoothstep(1.32,.92,py):smoothstep(.95,.6,py); float w=sin(position.y*31.+uT*19.+position.x*9.)*.55+sin(position.x*27.-uT*23.+position.z*17.)*.45; transformed+=normal*w*uFl*hang*.010*${flutter.toFixed(1)}; if(tag>.5) transformed-=normal*.015*smoothstep(.85,.92,py); }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vTag; varying vec3 vRest; uniform float uWet,uSh; uniform vec3 uTint,uBoot,uBoot2; uniform vec2 uLeg; uniform vec4 uBand; uniform sampler2D uPrint;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vTag>2.5&&vTag<3.5?.36:roughness; roughnessFactor-=uWet*.25; ')
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + (tint ? 'diffuseColor.rgb*=vMapUv.y>.58||vMapUv.x>uLeg.y?uTint:vec3(uLeg.x);' : kit ? `vec2 au=vec2(vMapUv.x,1.-vMapUv.y)*1024.;
        if(vTag>2.5&&vTag<3.5){ vec3 k=diffuseColor.rgb; diffuseColor.rgb=uBoot*k.r+uBoot2*k.g*(1.-k.r)+vec3(.02)*k.b; }
        else if(vTag<1.5){ ${pr ? PRINTS : ''} if(vTag<.5&&au.x>850.&&au.x<888.&&au.y<297.) diffuseColor.rgb=mix(diffuseColor.rgb,uBand.rgb,uBand.a); }` : ''))
      .replace('#include <normal_fragment_maps>', (folds ? DETAIL : 'vec3 dt=vec3(.5,.5,1.);') + `
      if(vTag<2.5){ vec2 k=vRest.xy*1500.; float f=length(fwidth(k)); float a=.13*smoothstep(2.6,.5,f); normal=normalize(normal+a*vec3(sin(k.x)*cos(k.y),cos(k.x)*sin(k.y),0.)); }`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      { float ao=gl_FrontFacing?dt.b:.35; reflectedLight.indirectDiffuse*=ao; reflectedLight.indirectSpecular*=ao; reflectedLight.directDiffuse*=mix(1.,ao,.55); reflectedLight.directSpecular*=ao; } reflectedLight.directDiffuse*=uSh; reflectedLight.directSpecular*=uSh;`)
      .replace('#include <opaque_fragment>', `{ float ndv=saturate(dot(normal,normalize(vViewPosition))); if(vTag<2.5) outgoingLight+=(diffuseColor.rgb*.8+.03)*pow(1.-ndv,3.)*.22*(reflectedLight.indirectDiffuse+reflectedLight.directDiffuse); }\n#include <opaque_fragment>`)
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n#if defined(GLX)&&defined(STANDARD)\n if(uGiA.w<0.&&vTag>4.5) gl_FragColor*=.8; /* pictures for the crowd: street clothes can be told from skin */\n#endif');
  }; m.customProgramCacheKey = () => 'cloth9' + flutter + (hand ? 'h' : '') + (tint ? 't' : '') + (kit ? 'k' : '') + (pr ? 'p' : ''); return m;
}
/** strands: soft-edged cards lit along their length, with the two highlights real hair has */
function hairMaterial(lib: HumanLib, l: Look) {
  const c = new THREE.Color(HAIR_COL[l.hairColor] ?? HAIR_COL.black); c.offsetHSL(0, 0, ((l.seed % 17) - 8) * 0.002); const m = new THREE.MeshStandardMaterial({ map: lib.tex.hair, color: c, roughness: 0.72, alphaTest: 0.4, side: THREE.DoubleSide, alphaToCoverage: true }), u = { uSh: { value: 1 } }; m.userData.u = u;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aTan; attribute float tag; varying vec3 vTan; varying float vTag,vLm;').replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\n vTag=tag; vLm=length(aTan); vTan=(modelViewMatrix*vec4((skinMatrix*vec4(aTan,0.)).xyz,0.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTan; varying float vTag,vLm; uniform float uSh;')
      .replace('#include <map_fragment>', `vec4 hs=texture2D(map,vMapUv); float lum=hs.r; { vec2 dx=dFdx(vMapUv)*1024.,dy=dFdy(vMapUv)*1024.; float lv=max(0.,.5*log2(max(dot(dx,dx),dot(dy,dy)))); hs.a*=1.+lv*.30; if(vTag>.5) hs.a*=.62; }
      diffuseColor.a*=min(hs.a,1.); diffuseColor.rgb=vTag>.5?vec3(.012):diffuseColor.rgb*(.45+.80*lum)*(.35+.85*vLm);`)
      .replace('#include <normal_fragment_begin>', 'float faceDirection=1.; vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      #if NUM_DIR_LIGHTS > 0
      if(vTag<.5){ vec3 V=normalize(vViewPosition),L=directionalLights[0].direction,H=normalize(L+V),T=normalize(vTan); float sh=(lum-.6)*.35,a=dot(normalize(T+normal*(sh-.06)),H),b=dot(normalize(T+normal*(sh+.12)),H),nl=smoothstep(-.1,.5,dot(normal,L)); reflectedLight.directSpecular+=directionalLights[0].color*nl*(vec3(.030)*pow(max(0.,1.-a*a),70.)+(diffuse*.55+.004)*pow(max(0.,1.-b*b),18.))*lum; }
      #endif
      reflectedLight.indirectSpecular*=.22; reflectedLight.directSpecular*=.7; reflectedLight.indirectDiffuse*=.55+.45*vLm;
      reflectedLight.directDiffuse*=uSh; reflectedLight.directSpecular*=uSh;`);
  }; m.customProgramCacheKey = () => 'hair4'; return m;
}

/** duck-typed skeleton: the animator writes the bone matrices, three.js only uploads them once per frame */
class PoseSkeleton { boneMatrices: Float32Array; boneTexture: THREE.DataTexture; bones: any[] = []; frame = -1; uuid = THREE.MathUtils.generateUUID(); isSkeleton = true; previousBoneMatrices = null; previousBoneTexture = null;
  /** called once per drawn frame */ onDraw: (() => void) | null = null;
  constructor(m: Float32Array) { this.boneMatrices = new Float32Array(12 * 12 * 4); this.boneTexture = new THREE.DataTexture(this.boneMatrices, 12, 12, THREE.RGBAFormat, THREE.FloatType); this.src = m; }
  private src: Float32Array; init() {} calculateInverses() {} pose() {} computeBoneTexture() { return this; } update() { this.onDraw?.(); this.boneMatrices.set(this.src); this.boneTexture.needsUpdate = true; } dispose() { this.boneTexture.dispose(); } }

/** how far a tight band around the points (x, z, ...) and their mirror image reaches in every direction, seen from a place `side` metres to the right of the middle and at depth zc */
function band(T: Float32Array, o: number, P: number[], side: number, zc: number) {
  if (P.length < 6) return; const N = 48, far = new Float32Array(N); for (let f = 0; f < N; f++) { const a = (f / N) * 2 * Math.PI, sx = Math.sin(a), sz = Math.cos(a); let m = -9; for (let i = 0; i < P.length; i += 2) m = Math.max(m, Math.abs(P[i]) * Math.abs(sx) + side * sx + (P[i + 1] - zc) * sz); far[f] = m; }
  for (let d = 0; d < DIRS; d++) { let r = 9; for (let f = 0; f < N; f++) { const c = Math.cos((f / N - d / DIRS) * 2 * Math.PI); if (c > 0.05) r = Math.min(r, far[f] / c); } T[o + d] = Math.max(0.01, r); }
}
/** drops triangles whose corners are all hidden (skin under trousers, a top under a looser one) */
function cutaway(g: THREE.BufferGeometry, hidden: (x: number, y: number) => boolean) { const p = g.getAttribute('position'), ix = g.getIndex(), n = ix ? ix.count : p.count, out: number[] = []; for (let i = 0; i < n; i += 3) { const t = [0, 1, 2].map((k) => (ix ? ix.getX(i + k) : i + k)); if (!t.every((v) => hidden(Math.abs(p.getX(v)), p.getY(v)))) out.push(...t); } g.setIndex(out); return g; }
/** a little ease in the sleeves and hem so skin does not show through */
function ease(g: THREE.BufferGeometry, d: number) { const p = g.getAttribute('position'), n = g.getAttribute('normal'); for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + n.getX(i) * d, p.getY(i) + n.getY(i) * d, p.getZ(i) + n.getZ(i) * d); return g; }
/** how much each thigh moves the shorts right under every point of the shirt's lower part */
const HEMS = new Map<number, Float32Array>();
function hemOf(lib: HumanLib, lod: number, w: Record<string, number>) {
  let a = HEMS.get(lod); if (a) return a; const s = lib.part('shirt', lod, w).getAttribute('position'), t = lib.part('shorts', 0, w), p = t.getAttribute('position'), si = t.getAttribute('skinIndex'), sw = t.getAttribute('skinWeight'); a = new Float32Array(s.count * 2);
  for (let i = 0; i < s.count; i++) { if (s.getY(i) > 1.09) continue; let L = 0, R = 0, S = 0; for (let k = 0; k < p.count; k++) { const d = (s.getX(i) - p.getX(k)) ** 2 + (s.getY(i) - p.getY(k)) ** 2 + (s.getZ(i) - p.getZ(k)) ** 2; if (d > 0.0036) continue; const f = 1 / (d + 1e-5) ** 2; S += f; for (let q = 0; q < 4; q++) { const b = si.getComponent(k, q), v = sw.getComponent(k, q) * f; if (b === 9) L += v; else if (b === 17) R += v; } } if (S) { a[i * 2] = L / S; a[i * 2 + 1] = R / S; } }
  HEMS.set(lod, a); return a;
}
let plainTex: THREE.DataTexture | null = null;
const plainCloth = () => { if (!plainTex) { plainTex = new THREE.DataTexture(new Uint8Array([212, 212, 212, 255]), 1, 1); plainTex.colorSpace = THREE.SRGBColorSpace; plainTex.needsUpdate = true; } return plainTex; };
/** street clothes with long sleeves */
const LONG = new Set(['c_shirt', 'c_jacket', 'c_suit']);
const TOPS: Record<string, number> = { c_tee: 9, c_white: 9, c_fem1: 0.73, c_fem2: 0.73 };
export interface HumanOpts { /** colour of a plain top, brightness of the trousers */ top?: string; leg?: number; look: Look; outfit: Outfit; kitTex?: KitTex; sleeve?: THREE.Color | null; shadowLod?: boolean; lods?: boolean }
export class Human {
  group = new THREE.Group(); anim: Animator; skel: PoseSkeleton; private lod0: THREE.Object3D[] = []; private lod1: THREE.Object3D[] = []; mats: THREE.Material[] = []; look: Look; kit?: KitTex; clothU: any; skinU: any; hairU: any = null;
  constructor(lib: HumanLib, o: HumanOpts) {
    const l = o.look, w = lib.weights(l); this.look = l; this.kit = o.kitTex; this.anim = new Animator(lib.rig, lib.clips, lib.joints(w)); this.anim.moves = lib.moves; this.anim.girth = lib.girth(o.outfit, w); this.anim.scale = l.height / (l.female ? 1.72 : 1.82); this.skel = new PoseSkeleton(this.anim.mats); const kit = o.outfit === 'kit' || o.outfit === 'keeper';
    const skin = skinMaterial(lib, l, o.sleeve ?? null, !!o.kitTex); this.skinU = skin.userData.u; this.mats.push(skin); const hv = this.skinU.uHand.value as THREE.Vector4; const dn = this.skinU.uDown as { value: THREE.Vector2 }; this.skel.onDraw = () => { hv.fromArray(this.anim.grip); dn.value.set(this.anim.down[0], this.anim.down[1]); };
    const blue = l.skin >= 0 && l.skin < 0.3 && l.hairColor !== 'black' && l.seed % 3 !== 0, light = l.skin >= 0 && l.skin < 0.45 && l.seed % 7 < 3, cell = [blue ? 138.2 : light ? 266.2 : 10.2, 892.9, 117.8, 117.8];
    const cloth = kit ? clothMaterial(o.kitTex!.map, 0.78, 1, undefined, o.kitTex, lib.tex.cloth, o.outfit === 'keeper' ? this.skinU.uHand : undefined, dn) : null; if (cloth) { this.clothU = cloth.userData.u; this.mats.push(cloth); }
    const kitGeo = (lod: number) => { const sheet: [string, number][] = [['shirt', 0], ['shorts', 1]], n: [string, readonly number[], number][] = [['socks', ATLAS.socks, 2], ['boots', ATLAS.boots, 3]]; if (o.outfit === 'keeper') n.push(['gloves', ATLAS.gloves, 4]); const all = [...sheet.map(([k, t]) => HumanLib.tag(l.female && k === 'shirt' ? ease(lib.part(k, lod, w), 0.007) : lib.part(k, lod, w), t)), ...n.map(([k, r, t]) => HumanLib.tag(HumanLib.remap(lib.part(k, lod, w), r), t))]; all.forEach((g, i) => g.setAttribute('aHem', new THREE.BufferAttribute(i ? new Float32Array(g.getAttribute('position').count * 2) : hemOf(lib, lod, w), 2))); all.forEach(HumanLib.armless); if (o.outfit === 'keeper') all.forEach(HumanLib.handless); return mergeGeometries(all)!; };
    // under the shirt there is no need for skin: up to just inside the cuffs and below the collar
    const J = lib.joints(w), ax = J[18], ay = J[19], ux = J[21] - ax, uy = J[22] - ay, uu = ux * ux + uy * uy, low = J[10] - 0.13, under = (x: number, y: number) => (y > low - 0.24 && x > ax - 0.066 && ((x - ax) * ux + (y - ay) * uy) / uu < 0.65) || (x < ax - 0.046 && y > low - 0.24 && y < low);
    this.skinU.uJa.value.set(ax, ay, ux / uu, uy / uu); this.skinU.uJb.value.set(J[10], J[13], J[28], J[31]); if (this.clothU) this.clothU.uDy.value = J[28] - 0.99;
    const skinGeo = (lod: number) => { const s = lib.part('skin', lod, kit ? { ...w, tuck: 1 } : w); cutaway(s, kit ? under : (x, y) => (y < 0.88 && x < 0.4) || (LONG.has(o.outfit) && x > ax && ((x - ax) * (J[24] - ax) + (y - ay) * (J[25] - ay)) / ((J[24] - ax) ** 2 + (J[25] - ay) ** 2) < 0.9)); const e = HumanLib.remap(lib.part('eyes', lod, w), cell); HumanLib.armless(e); return mergeGeometries(lod ? [s, e] : [HumanLib.handless(s), HumanLib.handless(e)])!; };
    const add = (g: THREE.BufferGeometry, m: THREE.Material, list: THREE.Object3D[], shadow = true) => { const s = new THREE.SkinnedMesh(g, m); s.bindMode = 'detached'; s.bind(this.skel as any, new THREE.Matrix4()); s.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.7); s.castShadow = shadow; s.receiveShadow = true; this.group.add(s); list.push(s); return s; };
    add(skinGeo(0), skin, this.lod0, !kit);
    if (kit) { add(kitGeo(0), cloth!, this.lod0, false); if (o.lods !== false) { add(skinGeo(1), skin, this.lod1, false); const k1 = kitGeo(1); add(k1, cloth!, this.lod1, false);
      // one light proxy casts the shadow for the whole body
      const sg = mergeGeometries([lib.part('skin', 1, w), lib.part('shirt', 1, w), lib.part('shorts', 1, w), lib.part('boots', 1, w)].map(HumanLib.armless))!; const sm = add(sg, shadowOnly, [], true); sm.receiveShadow = false; } else { add(skinGeo(1), shadowOnly, [], true); add(kitGeo(1), shadowOnly, [], true); } }
    else { const c = HumanLib.tag(LONG.has(o.outfit) ? lib.part(o.outfit, 0, w) : ease(lib.part(o.outfit, 0, w), 0.004), 5); if (o.outfit === 'c_fem2') { cutaway(c, (_x, y) => y > 0.97); const tm = clothMaterial(plainCloth(), 0.85, 1, { top: new THREE.Color(o.top ?? '#d8d4c8'), leg: 1, split: -1 }, null, lib.tex.cloth, undefined, dn); this.mats.push(tm); add(HumanLib.tag(ease(lib.part('shirt', 0, w), 0.008), 0), tm, this.lod0); } const cm = clothMaterial(lib.tex[o.outfit], 0.85, 1, TOPS[o.outfit] ? { top: new THREE.Color(o.top ?? '#d8d4c8'), leg: o.leg ?? 1, split: TOPS[o.outfit] } : undefined, undefined, undefined, undefined, dn); this.mats.push(cm); add(c, cm, this.lod0); const sh = clothMaterial(lib.tex.c_shoes, 0.6); this.mats.push(sh); add(HumanLib.tag(l.female ? cutaway(lib.part('c_shoes', 0, w), (_x, y) => y > 0.1) : lib.part('c_shoes', 0, w), 5), sh, this.lod0, false); }
    const st = HAIR[hairStyle(l)][0], hm = hairMaterial(lib, l); this.hairU = hm.userData.u; this.mats.push(hm); const crowd = o.lods === false, cards = (lod: number) => { const g: THREE.BufferGeometry[] = []; if (st) g.push(HumanLib.tag(lib.part(st, lod, w), 0)); if (!crowd && !lod) g.push(HumanLib.tag(lib.part('h_lash', 0, w), 1)); return g.length ? mergeGeometries(g)! : null; };
    const h0 = cards(crowd ? 1 : 0); if (h0) add(h0, hm, this.lod0, false); if (this.lod1.length) { const h1 = cards(1); if (h1) add(h1, hm, this.lod1, false); }
    this.setLod(0);
  }
  /** 1 in the sun, 0 under the stadium roof's shadow */
  shade(k: number) { this.skinU.uSh.value = k; if (this.clothU) this.clothU.uSh.value = k; if (this.hairU) this.hairU.uSh.value = k; }
  setLod(n: number) { if (!this.lod1.length) return; for (const m of this.lod0) m.visible = n === 0; for (const m of this.lod1) m.visible = n > 0; }
  place(x: number, y: number, z: number, heading: number) { this.group.position.set(x, y, z); this.group.rotation.y = heading; }
  dispose() { this.group.traverse((o) => { if ((o as THREE.Mesh).geometry) (o as THREE.Mesh).geometry.dispose(); }); for (const m of this.mats) m.dispose(); this.skel.dispose(); }
}
const shadowOnly = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); shadowOnly.onBeforeCompile = () => {};
