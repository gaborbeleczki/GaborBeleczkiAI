/** Files of the public folder. In the finished build every folder is named after its contents, so a browser never mixes old and new files, and packed numbers travel as text because some hosts hand out .bin only as a download (see vite.config.ts). */
declare const __DIRS__: Record<string, string>;
const DIRS: Record<string, string> = typeof __DIRS__ === 'undefined' ? {} : __DIRS__;
/** where a file is, given as folder/name */
export const asset = (p: string) => { const i = p.indexOf('/'), d = p.slice(0, i); return (DIRS[d] ?? d) + p.slice(i); };
/** contents of a packed file, unzipped */
export async function binary(p: string): Promise<ArrayBuffer> {
  const packed = import.meta.env?.PROD === true, url = packed ? asset(p).replace(/\.bin$/, '.json') : asset(p), res = await fetch(url); if (!res.ok) throw new Error(`${url}: ${res.status}`); let buf: ArrayBuffer;
  if (packed) { const s = atob(await res.json()), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); buf = b.buffer; } else buf = await res.arrayBuffer();
  const u = new Uint8Array(buf); if (u[0] !== 0x1f || u[1] !== 0x8b) return buf; // some servers already inflate it
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
