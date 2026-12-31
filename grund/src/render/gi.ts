import * as THREE from 'three';
import { gunzipSync } from 'three/examples/jsm/libs/fflate.module.js';
import { LU } from './light.ts';

/** Path traced light of a place (tools/bake/light.py): a grid of probes for everything that stands or moves, a map for the ground. */
export interface Gi { use(): void; dispose(): void; /** light of the surroundings at a point, for things with their own shader */ at(x: number, y: number, z: number): THREE.Color }
async function unzip(r: Response): Promise<Uint8Array> { const b = new Uint8Array(await r.arrayBuffer()); if (b[0] !== 0x1f || b[1] !== 0x8b) return b; /* the server may already have unpacked it */ return gunzipSync(b); }

export async function loadGi(name: string): Promise<Gi | null> {
  let u: Uint8Array, g: THREE.Texture; try { const [r, t] = await Promise.all([fetch(`light/${name}.bin`), new THREE.TextureLoader().loadAsync(`light/${name}.webp`)]); if (!r.ok) return null; u = await unzip(r); g = t; } catch { return null; }
  const hl = u[0] | (u[1] << 8) | (u[2] << 16) | (u[3] << 24), H = JSON.parse(new TextDecoder().decode(u.subarray(4, 4 + hl))) as { n: number[]; min: number[]; size: number[]; pow: number; k: number }; const [nx, ny, nz] = H.n, N = nx * ny * nz, o = 4 + hl;
  for (let p = 0; p < 14; p++) { const s = o + p * N; let v = 0; for (let i = 0; i < N; i++) { v = (v + u[s + i]) & 255; u[s + i] = v; } } const F = THREE.DataUtils, S = nx * ny, D = 3 * (nz + 2), d = new Uint16Array(S * D * 4), r0 = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { const l = F.fromHalfFloat(u[o + i] | (u[o + N + i] << 8)), z = Math.floor(i / S); for (let c = 0; c < 3; c++) { const q = u[o + (2 + c) * N + i] / 255, R = q * q * 4 * l; r0[i * 3 + c] = R; const j = (c * (nz + 2) * S + S + i) * 4; for (let a = 0; a < 3; a++) { const s = u[o + (5 + a * 3 + c) * N + i]; d[j + a] = F.toHalfFloat(((s > 127 ? s - 256 : s) / 127) * R); } d[j + 3] = F.toHalfFloat(R); if (z === 0) d.copyWithin(j - S * 4, j, j + 4); if (z === nz - 1) d.copyWithin(j + S * 4, j, j + 4); } }
  const t = new THREE.Data3DTexture(d, nx, ny, D); t.type = THREE.HalfFloatType; t.format = THREE.RGBAFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping; t.needsUpdate = true; g.flipY = false; g.colorSpace = THREE.NoColorSpace; g.generateMipmaps = false; g.minFilter = THREE.LinearFilter; g.needsUpdate = true;
  return {
    use() { LU.uGi.value = t; LU.uGiA.value.set(H.min[0], H.min[1], H.min[2], 1); LU.uGiB.value.set(H.size[0], H.size[1], H.size[2], nz); LU.uGl.value = g; LU.uGlR.value.set(H.min[0], H.min[2], 1 / H.size[0], 1 / H.size[2]); LU.uGlK.value = H.k; }, dispose() { t.dispose(); g.dispose(); },
    at(x, y, z) { const f = (v: number, m: number, s: number, n: number) => Math.min(n - 1, Math.max(0, Math.round(((v - m) / s) * (n - 1)))), i = f(x, H.min[0], H.size[0], nx), k = f(z, H.min[2], H.size[2], nz), j = Math.min(ny - 1, Math.round(Math.pow(Math.max(0, y) / H.size[1], 1 / H.pow) * (ny - 1))), q = (k * S + j * nx + i) * 3; return new THREE.Color(r0[q], r0[q + 1], r0[q + 2]); },
  };
}
