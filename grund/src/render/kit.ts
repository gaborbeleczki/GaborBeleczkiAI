import * as THREE from 'three';
import { hash } from '../core/math.ts';

export interface KitSpec { pattern: string; c1: string; c2: string; shorts: string; socks: string }
export interface KitPrint { number?: number; name?: string; sponsor?: string; code?: string; boots?: string; captain?: boolean; longSleeve?: boolean }
const css = (h: string) => '#' + h;
export const lum = (h: string) => { const n = parseInt(h, 16), f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(n >> 16) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255); };
export const contrast = (a: string, b: string) => { const x = lum(a) + 0.05, y = lum(b) + 0.05; return x > y ? x / y : y / x; };
export const colorDist = (a: string, b: string) => { const p = parseInt(a, 16), q = parseInt(b, 16), dr = (p >> 16) - (q >> 16), dg = ((p >> 8) & 255) - ((q >> 8) & 255), db = (p & 255) - (q & 255), m = ((p >> 16) + (q >> 16)) / 512; return Math.sqrt((2 + m) * dr * dr + 4 * dg * dg + (3 - m) * db * db); };
/** dominant colour as seen from the stand */
export const mainColor = (k: KitSpec) => { if (k.pattern === 's' || k.pattern === 'h' || k.pattern === 'l' || k.pattern === 'q') { const a = parseInt(k.c1, 16), b = parseInt(k.c2, 16); const m = (s: number) => Math.round((((a >> s) & 255) + ((b >> s) & 255)) / 2); return ((m(16) << 16) | (m(8) << 8) | m(0)).toString(16).padStart(6, '0'); } return k.c1; };
const SPONSORS = ['NIMBUS', 'VOLTA', 'ORBIS', 'AERO9', 'KOBALT', 'MERIDIAN', 'LUMEN', 'TARN', 'HALCYON', 'FJORD', 'PAPRIKA', 'ZEPHYR', 'ONDA', 'KELVIN', 'SOLARA', 'BRIO'];
export const sponsorOf = (club: string) => SPONSORS[hash(club) % SPONSORS.length];
export const BOOTS = ['f5f5f5', '111111', 'd7ff2f', 'ff4b2e', '2ee6d6', 'ffffff', 'ff3d8b', '1f49ff', 'ffd21f'];

/** the flat kit sheet, in 1/1024: x, y (from the top), w, h. Cloth panels are laid out at 660 px per metre. */
export const ATLAS = { front: [0, 0, 402, 511], back: [403, 0, 402, 511], sleeveL: [808, 0, 216, 296], sleeveR: [808, 297, 216, 296], sfrontL: [286, 512, 284, 255], sfrontR: [0, 512, 284, 255], sbackL: [286, 768, 284, 255], sbackR: [0, 768, 284, 255], socks: [574, 516, 230, 174], boots: [574, 694, 256, 174], gloves: [834, 694, 186, 174] } as const;
type Panel = keyof typeof ATLAS; type Seg = [Panel, number, number, number, number];
/** where each player's own print goes: rectangle on the kit sheet -> rectangle on his 512 px print (x, y, w, h) */
export const PRINT = { back: [505, 88, 198, 304, 0, 0, 334, 512], chest: [161, 224, 80, 90, 340, 0, 160, 180], shorts: [432, 676, 50, 56, 340, 190, 160, 180] } as const;
let SEAM: Record<string, Seg[]> = {}; export const setSeams = (s: Record<string, Seg[]>) => { SEAM = s; };
const PX = 660, FX = 201, BX = 604, yOf = (y: number) => (1.632 - y) * PX, SF = "'Saira Extra Condensed','Arial Narrow',sans-serif";
type C2 = CanvasRenderingContext2D;
const inPanel = (c: C2, p: Panel, f: (r: readonly number[]) => void) => { const r = ATLAS[p]; c.save(); c.beginPath(); c.rect(r[0], r[1], r[2], r[3]); c.clip(); f(r); c.restore(); };
/** strokes along the real edges of the cloth: collar, cuffs, hems and seams */
function edge(c: C2, kind: string, w: number, col: string, only?: (s: Seg) => boolean) { c.lineCap = 'round'; c.lineWidth = w * 2; c.strokeStyle = col; const by = new Map<Panel, Seg[]>(); for (const s of SEAM[kind] ?? []) if (!only || only(s)) by.set(s[0], [...(by.get(s[0]) ?? []), s]); for (const [p, l] of by) inPanel(c, p, () => { c.beginPath(); for (const s of l) { c.moveTo(s[1], s[2]); c.lineTo(s[3], s[4]); } c.stroke(); }); }
const inkOf = (k: KitSpec) => ['ffffff', '101010', k.c2, 'f5d020'].map((h) => ({ h, v: Math.min(contrast(h, k.c1), 'pv'.includes(k.pattern) ? 99 : contrast(h, k.c2) * 1.6) * (h === k.c2 ? 1.25 : 1) })).sort((a, b) => b.v - a.v)[0].h;
const busyOf = (k: KitSpec) => 'shqltcd'.includes(k.pattern);
const lineOf = (ink: string) => (lum(ink) > 0.35 ? 'rgba(0,0,0,.8)' : 'rgba(255,255,255,.9)');
function text(c: C2, s: string, x: number, y: number, h: number, maxW: number, font: string, ink: string, stroke = 0, k = 1) { c.save(); c.translate(x, y); c.font = font.replace('%', h.toFixed(1) + 'px'); c.textAlign = 'center'; c.textBaseline = 'middle'; const w = c.measureText(s).width; if (w > maxW) c.scale(maxW / w, 1); if (stroke) { c.strokeStyle = lineOf(ink); c.lineWidth = stroke * k; c.lineJoin = 'round'; c.strokeText(s, 0, 0); } c.fillStyle = css(ink); c.fillText(s, 0, 0); c.restore(); }

/** the woven-in tone-on-tone design of this club's shirt */
function tonal(c: C2, k: KitSpec, seed: number) {
  const kind = busyOf(k) ? 5 : seed % 6, dark = lum(k.c1) > 0.5; c.save(); c.strokeStyle = c.fillStyle = dark ? 'rgba(0,0,0,.05)' : 'rgba(255,255,255,.07)';
  for (const [p, x] of [['front', FX], ['back', BX]] as const) inPanel(c, p, () => {
    if (kind === 0) for (let i = -14; i < 26; i++) { c.lineWidth = 7; c.beginPath(); c.moveTo(x - 210, i * 26 + 60); c.lineTo(x, i * 26); c.lineTo(x + 210, i * 26 + 60); c.stroke(); }
    if (kind === 1) for (let i = -20; i < 21; i++) c.fillRect(x + i * 11 - 1, 0, 2.4, 512);
    if (kind === 2) for (let i = 0; i < 26; i++) for (let j = 0; j < 22; j++) { c.beginPath(); const q = 8 * (1 - i / 30); const a = x - 205 + j * 19 + (i % 2) * 9.5, b = i * 19; c.moveTo(a, b - q); c.lineTo(a + q, b); c.lineTo(a, b + q); c.lineTo(a - q, b); c.fill(); }
    if (kind === 3) for (let i = 0; i < 18; i++) c.fillRect(x - 210, i * 28, 420, 5 + (i % 3) * 5);
    if (kind === 4) { const g = c.createLinearGradient(0, 60, 0, 512); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, dark ? 'rgba(0,0,0,.10)' : 'rgba(0,0,0,.22)'); c.fillStyle = g; c.fillRect(x - 205, 0, 410, 512); }
  }); c.restore();
}
function paintKit(canvas: HTMLCanvasElement, k: KitSpec, p: KitPrint) {
  const S = canvas.width, c = canvas.getContext('2d')!; c.setTransform(S / 1024, 0, 0, S / 1024, 0, 0); c.imageSmoothingQuality = 'high'; const seed = hash(k.pattern + k.c1 + k.c2 + (p.code ?? '')), A = css(k.c1), B = css(k.c2), ink = inkOf(k); c.fillStyle = A; c.fillRect(0, 0, 1024, 1024);
  for (const [pn, x, sg] of [['front', FX, 1], ['back', BX, -1]] as const) inPanel(c, pn, () => {
    c.fillStyle = B; const m = PX;
    switch (k.pattern) {
      case 's': for (let i = -5; i <= 5; i++) if (i % 2) c.fillRect(x + (i * 0.078 - 0.039) * m, 0, 0.078 * m, 512); break;
      case 't': for (let i = -9; i <= 9; i++) c.fillRect(x + i * 0.036 * m - 1.3, 0, 2.6, 512); break;
      case 'h': for (let i = 0; i < 5; i++) c.fillRect(x - 210, 124 + i * 104, 420, 52); break;
      case 'l': c.fillRect(sg > 0 ? x : x - 210, 0, 210, 512); break;
      case 'q': c.fillRect(sg > 0 ? x : x - 210, 0, 210, 293); c.fillRect(sg > 0 ? x - 210 : x, 293, 210, 230); break;
      case 'd': c.beginPath(); c.moveTo(x - sg * 150, 40); c.lineTo(x - sg * 66, 40); c.lineTo(x + sg * 176, 512); c.lineTo(x + sg * 72, 512); c.fill(); break;
      case 'c': c.fillRect(x - 50, 0, 100, 512); break;
      case 'b': c.fillRect(x - 210, 206, 420, 84); break;
    }
  });
  for (const s of ['sleeveL', 'sleeveR'] as const) inPanel(c, s, (r) => { // length runs from the cuff (left) to the shoulder
    const fill = k.pattern === 'v' || (k.pattern === 'l' && s === 'sleeveL') || (k.pattern === 'q' && s === 'sleeveL'); if (fill) { c.fillStyle = B; c.fillRect(r[0], r[1], r[2], r[3]); }
    c.fillStyle = B; if (k.pattern === 's') for (let i = -2; i <= 2; i++) if (i % 2 === 0) c.fillRect(r[0], r[1] + r[3] / 2 + i * 51 - 25, r[2], 51); if (k.pattern === 't') for (let i = -6; i <= 6; i++) c.fillRect(r[0], r[1] + r[3] / 2 + i * 24 - 1.3, r[2], 2.6); if (k.pattern === 'h') c.fillRect(r[0] + 74, r[1], 52, r[3]);
  });
  tonal(c, k, seed);
  const trim = css(contrast(k.c2, k.c1) > 1.25 ? k.c2 : ink), cuff = k.pattern === 'v' ? A : trim; if (seed % 3 === 0 && !busyOf(k)) edge(c, 'seam', 9, trim, (s) => (s[0] === 'front' || s[0] === 'back') && s[2] > 215);
  edge(c, 'seam', 1.1, 'rgba(0,0,0,.22)'); edge(c, 'cuff', seed % 2 ? 13 : 8, cuff); if (seed % 2) edge(c, 'cuff', 4, css(k.c1)); edge(c, 'hem', 9, 'rgba(0,0,0,.05)'); edge(c, 'hem', 1.6, 'rgba(0,0,0,.25)'); for (const [q, w] of [['front', 11], ['back', 7]] as const) { edge(c, 'collar', w + 1.5, 'rgba(0,0,0,.18)', (s) => s[0] === q); edge(c, 'collar', w, trim, (s) => s[0] === q); } if (seed % 4 === 1) edge(c, 'collar', 4, css(k.c1));
  if (p.sponsor) text(c, p.sponsor, FX, yOf(1.262), 50, 176, `italic 800 % 'Archivo Variable',Arial,sans-serif`, ink, busyOf(k) ? 7 : 0);
  if (p.code) { // an invented crest over the heart and the maker's mark opposite
    const x = FX + 62, y = yOf(1.392), w = 18, h = 23; c.beginPath(); c.moveTo(x - w, y - h * 0.8); c.quadraticCurveTo(x, y - h * 1.08, x + w, y - h * 0.8); c.lineTo(x + w, y + h * 0.1); c.quadraticCurveTo(x + w * 0.9, y + h * 0.75, x, y + h); c.quadraticCurveTo(x - w * 0.9, y + h * 0.75, x - w, y + h * 0.1); c.closePath(); const base = k.c2 === k.c1 ? ink : k.c2; c.fillStyle = css(base); c.fill(); c.save(); c.clip(); c.fillStyle = css(k.c1); if (hash(p.code) % 2) c.fillRect(x - 5, y - h, 10, h * 2); else c.fillRect(x - w, y - h, w * 2, h * 0.75); c.fillStyle = css(base); c.fillRect(x - w, y - 7, w * 2, 15); c.restore(); c.lineWidth = 2.2; c.strokeStyle = css(ink); c.stroke(); c.fillStyle = css(contrast('ffffff', base) > contrast('101010', base) ? 'ffffff' : '101010'); c.font = `800 13.5px ${SF}`; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.fillText(p.code, x, y + 5.4);
    c.strokeStyle = css(ink); c.lineWidth = 3; c.lineCap = 'butt'; const mx = FX - 62; c.beginPath(); c.moveTo(mx - 11, y + 5); c.lineTo(mx - 4, y - 8); c.lineTo(mx + 1, y + 5); c.lineTo(mx + 11, y - 10); c.stroke();
  }
  // shorts: a stripe down the outer seam and the stitched hem
  const tr = contrast(k.shorts, k.c1) > 1.35 ? k.c1 : contrast(k.shorts, k.c2) > 1.35 ? k.c2 : lum(k.shorts) > 0.4 ? '222222' : 'dddddd'; for (const s of ['sfrontL', 'sfrontR', 'sbackL', 'sbackR'] as const) inPanel(c, s, (r) => { c.fillStyle = css(k.shorts); c.fillRect(r[0], r[1], r[2], r[3]); });
  const outer = (s: Seg) => s[0] === 'sfrontL' ? s[1] > 480 : s[0] === 'sfrontR' ? s[1] < 90 : s[0] === 'sbackL' ? s[1] < 376 : s[0] === 'sbackR' ? s[1] > 194 : false; if (seed % 4 !== 2) edge(c, 'seam', seed % 2 ? 8 : 5, css(tr), outer); edge(c, 'seam', 1, 'rgba(0,0,0,.25)', (s) => s[0][0] === 's' && s[0][1] !== 'l'); edge(c, 'leg', 9, 'rgba(0,0,0,.06)'); edge(c, 'leg', 1.6, 'rgba(0,0,0,.3)');
  // socks with a turn-over band
  const [ox, oy, ow, oh] = ATLAS.socks; c.fillStyle = css(k.socks); c.fillRect(ox - 1, oy - 1, ow + 2, oh + 3); const so = contrast(k.socks, k.c1) > 1.4 ? k.c1 : contrast(k.socks, k.c2) > 1.4 ? k.c2 : lum(k.socks) > 0.4 ? '333333' : 'e8e8e8'; c.fillStyle = css(so); if (seed % 3 === 0) c.fillRect(ox, oy, ow, oh * 0.15); else for (const [a, b] of seed % 3 === 1 ? [[0.03, 0.045], [0.105, 0.03]] : [[0.05, 0.03], [0.1, 0.03], [0.15, 0.03]]) c.fillRect(ox, oy + oh * a, ow, oh * b); c.fillStyle = 'rgba(0,0,0,.05)'; for (let i = 0; i < ow; i += 5) c.fillRect(ox + i, oy, 2, oh);
  // boots are a mask: red = main colour, green = second colour, blue = sole and laces
  const [bx, by, bw, bh] = ATLAS.boots; c.fillStyle = '#ff0000'; c.fillRect(bx, by, bw, bh); c.fillStyle = '#00ff00'; c.beginPath(); c.moveTo(bx + bw * 0.34, by + bh * 0.84); c.quadraticCurveTo(bx + bw * 0.5, by + bh * 0.76, bx + bw * 0.66, by + bh * 0.4); c.lineTo(bx + bw * 0.6, by + bh * 0.4); c.quadraticCurveTo(bx + bw * 0.47, by + bh * 0.66, bx + bw * 0.3, by + bh * 0.7); c.fill(); c.fillRect(bx, by + bh * 0.3, bw * 0.05, bh * 0.4); c.fillStyle = '#7a0000'; c.fillRect(bx, by, bw * 0.4, bh * 0.13); c.fillStyle = '#ffff00'; for (let i = 0; i < 5; i++) c.fillRect(bx + bw * (0.44 + i * 0.05), by + bh * (0.05 + i * 0.05), 4, bh * 0.16); c.fillStyle = '#00ff00'; c.fillRect(bx, by + bh * 0.84, bw, bh * 0.035); c.fillStyle = '#0000ff'; c.fillRect(bx, by + bh * 0.875, bw, bh * 0.125);
  const [gx, gy, gw, gh] = ATLAS.gloves; c.fillStyle = css(lum(k.c1) > 0.5 ? '1b1b1b' : 'f2f2f2'); c.fillRect(gx, gy, gw, gh);
}
/** name and numbers of one player */
function paintPrint(cv: HTMLCanvasElement, k: KitSpec, p: KitPrint) {
  const c = cv.getContext('2d')!, ink = inkOf(k), w = busyOf(k) ? 1 : 0.55, q = PRINT.back, sx = q[6] / q[2], X = q[4] + q[6] / 2, Y = (y: number) => q[5] + (yOf(y) - q[1]) * sx, num = p.number === undefined ? '' : String(p.number);
  if (num) { text(c, num, X, Y(1.195), 0.355 * PX * sx, 0.265 * PX * sx, `800 % ${SF}`, ink, 11, w); if (!p.sponsor) text(c, num, 420, 94, 178, 130, `800 % ${SF}`, ink, 9, w); const sh = lum(k.shorts) > 0.35 ? '101010' : 'ffffff'; text(c, num, 420, 284, 176, 130, `800 % ${SF}`, sh); }
  if (p.name) text(c, p.name.toUpperCase(), X, Y(1.418), 0.086 * PX * sx, 0.285 * PX * sx, `700 % ${SF}`, ink, busyOf(k) ? 7 : 0);
}
const tex = (cv: HTMLCanvasElement, aniso: number) => { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t; };
const canvas = (n: number) => { const c = document.createElement('canvas'); c.width = c.height = n; return c; };
/** the smaller versions of a sheet average its colours the way the eye does, so stripes keep their colour from the stands */
const shrink = (t: THREE.Texture, cv: HTMLCanvasElement) => { const L = [cv]; for (let c = cv; c.width > 1;) { const n = canvas(c.width >> 1); n.getContext('2d')!.drawImage(c, 0, 0, n.width, n.width); L.push(n); c = n; } t.mipmaps = L as any; t.generateMipmaps = false; return t; };
/** one shirt sheet is shared by the whole team; each player adds his own small print */
export interface KitTex { map: THREE.Texture; print: THREE.Texture | null; boots: string; band: string | null; dispose(): void }
const shared = new Map<string, { t: THREE.Texture; n: number }>();
export function kitTexture(k: KitSpec, p: KitPrint, size = 1024, aniso = 4): KitTex {
  const key = [k.pattern, k.c1, k.c2, k.shorts, k.socks, p.sponsor, p.code, size, aniso].join('|'); let s = shared.get(key); if (!s) { const cv = canvas(size); paintKit(cv, k, p); s = { t: shrink(tex(cv, aniso), cv), n: 0 }; shared.set(key, s); } s.n++; const own = s;
  let print: THREE.Texture | null = null; if (p.number !== undefined || p.name) { const cv = canvas(512); paintPrint(cv, k, p); print = tex(cv, aniso); print.premultiplyAlpha = true; }
  const band = p.captain ? (['ffd21f', 'f4f4f4', '16181c'].sort((a, b) => colorDist(b, k.pattern === 'v' ? k.c2 : k.c1) - colorDist(a, k.pattern === 'v' ? k.c2 : k.c1))[0]) : null; let dead = false;
  return { map: s.t, print, boots: p.boots ?? BOOTS[0], band, dispose: () => { if (dead) return; dead = true; print?.dispose(); if (--own.n <= 0) { own.t.dispose(); if (shared.get(key) === own) shared.delete(key); } } };
}
/** choose home / away shirts that cannot be confused */
export function matchKits(home: string[], away: string[]): [KitSpec, KitSpec] {
  const H: KitSpec = { pattern: home[0], c1: home[1], c2: home[2], shorts: home[3], socks: home[4] }, A: KitSpec = { pattern: away[0], c1: away[1], c2: away[2], shorts: away[3], socks: away[4] }, B: KitSpec = { pattern: 'p', c1: away[5], c2: away[6], shorts: away[7], socks: away[5] };
  const sep = (x: KitSpec, y: KitSpec) => { const a = colorDist(mainColor(x), mainColor(y)); const b = 'shlq'.includes(x.pattern) || 'shlq'.includes(y.pattern) ? Math.min(colorDist(x.c1, y.c1), colorDist(x.c2, y.c1), colorDist(x.c1, y.c2)) + 90 : 999; return Math.min(a, b); };
  const T: KitSpec[] = [A, B, { pattern: 'p', c1: 'f4f4f4', c2: '222222', shorts: 'f4f4f4', socks: 'f4f4f4' }, { pattern: 'p', c1: '1a1a1f', c2: 'e8e8e8', shorts: '1a1a1f', socks: '1a1a1f' }, { pattern: 'p', c1: 'ffd21f', c2: '1a1a1f', shorts: '1a1a1f', socks: 'ffd21f' }];
  const ok = T.find((t) => sep(H, t) > 235) ?? T.slice().sort((a, b) => sep(H, b) - sep(H, a))[0]; return [H, ok];
}
/** keeper shirt far from both outfield colours, the grass and the other keeper */
export function keeperKit(avoid: string[]): KitSpec {
  const opts = ['f2e205', 'ff7a1a', '35c8ff', 'e8357f', '9b5cff', '22252b', '1fd18a', 'cfd4da']; const best = opts.map((o) => ({ o, d: Math.min(...avoid.map((a) => colorDist(a, o)), colorDist(o, '3c7a2c')) })).sort((a, b) => b.d - a.d)[0].o; return { pattern: 'p', c1: best, c2: lum(best) > 0.3 ? '15171c' : 'e8e8e8', shorts: best, socks: best };
}
