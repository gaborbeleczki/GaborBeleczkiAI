export interface Clip { name: string; n: number; loop: boolean; dur: number; speed: number; stride: number; dir: number; key: number; at?: number[]; q: Float32Array; r: Float32Array }
export async function gunzip(url: string): Promise<ArrayBuffer> {
  const packed = import.meta.env?.PROD === true; if (packed) url = url.replace(/\.bin$/, '.json'); // see vite.config.ts
  const res = await fetch(url); if (!res.ok) throw new Error(`${url}: ${res.status}`); let buf: ArrayBuffer;
  if (packed) { const s = atob(await res.json()), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); buf = b.buffer; } else buf = await res.arrayBuffer();
  const u = new Uint8Array(buf);
  if (u[0] !== 0x1f || u[1] !== 0x8b) return buf; // some servers already inflate it
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
export function parsePack(buf: ArrayBuffer): { head: any; base: number; buf: ArrayBuffer } { const n = new DataView(buf).getUint32(0, true); return { head: JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), base: 4 + n, buf }; }
export type ClipSet = Record<string, Clip>;
export function parseClips(buf: ArrayBuffer, mirrorMap: number[]): ClipSet {
  const { head, base } = parsePack(buf), out: ClipSet = {}, B = mirrorMap.length;
  for (const k in head) {
    const c = head[k], qi = new Int16Array(buf, base + c.q, c.n * B * 4), r = new Float32Array(buf, base + c.r, c.n * 3), q = new Float32Array(qi.length); for (let i = 0; i < q.length; i++) q[i] = qi[i] / 32767;
    out[k] = { name: k, n: c.n, loop: !!c.loop, dur: c.dur, speed: c.speed || 0, stride: (c.speed || 0) * c.dur, dir: ((c.dir || 0) * Math.PI) / 180, key: c.key || 0, at: c.at, q, r };
    // mirrored twin: swap left/right bones and reflect across the sagittal plane
    const mq = new Float32Array(q.length), mr = new Float32Array(r.length);
    for (let f = 0; f < c.n; f++) { for (let b = 0; b < B; b++) { const s = (f * B + mirrorMap[b]) * 4, d = (f * B + b) * 4; mq[d] = q[s]; mq[d + 1] = -q[s + 1]; mq[d + 2] = -q[s + 2]; mq[d + 3] = q[s + 3]; } mr[f * 3] = -r[f * 3]; mr[f * 3 + 1] = r[f * 3 + 1]; mr[f * 3 + 2] = r[f * 3 + 2]; }
    out[k + '~'] = { ...out[k], name: k + '~', q: mq, r: mr, dir: -out[k].dir, at: c.at && [-c.at[0], c.at[1], c.at[2]] };
  }
  return out;
}
