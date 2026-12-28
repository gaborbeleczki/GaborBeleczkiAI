import * as THREE from 'three';
import { ATLAS } from './human.ts';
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

function shirtHalf(c: CanvasRenderingContext2D, k: KitSpec, x0: number, W: number, H: number) { // one side, x0 is its left edge
  const cx = x0 + W / 2, m = (v: number) => (v / 1.12) * W; c.save(); c.beginPath(); c.rect(x0, 0, W, H); c.clip(); c.fillStyle = css(k.c1); c.fillRect(x0, 0, W, H); c.fillStyle = css(k.c2);
  const arm = m(0.215);
  switch (k.pattern) {
    case 's': for (let i = -5; i <= 5; i++) if (i % 2) c.fillRect(cx + m(i * 0.074) - m(0.037), 0, m(0.074), H); break;
    case 't': for (let i = -9; i <= 9; i++) c.fillRect(cx + m(i * 0.05) - 1.4, 0, 2.8, H); break;
    case 'h': for (let i = 0; i < 9; i += 2) c.fillRect(x0, H * (0.12 + i * 0.105), W, H * 0.105); break;
    case 'l': c.fillRect(cx, 0, W / 2, H); break;
    case 'q': c.fillRect(cx, 0, W / 2, H * 0.5); c.fillRect(x0, H * 0.5, W / 2, H * 0.5); break;
    case 'd': c.beginPath(); c.moveTo(cx - m(0.25), H * 0.12); c.lineTo(cx - m(0.1), H * 0.12); c.lineTo(cx + m(0.27), H * 0.9); c.lineTo(cx + m(0.1), H * 0.9); c.fill(); break;
    case 'c': c.fillRect(cx - m(0.075), 0, m(0.15), H); break;
    case 'b': c.fillRect(cx - m(0.24), H * 0.33, m(0.48), H * 0.15); break;
    case 'v': c.fillRect(x0, 0, W / 2 - arm, H); c.fillRect(cx + arm, 0, W / 2 - arm, H); break;
  }
  // cuffs, side seams and soft tonal shading
  c.globalAlpha = 0.9; if (k.pattern !== 'v') { c.fillStyle = css(k.c2); } else c.fillStyle = css(k.c1); c.fillRect(cx - m(0.47), 0, m(0.022), H); c.fillRect(cx + m(0.448), 0, m(0.022), H); c.globalAlpha = 1;
  const g = c.createLinearGradient(cx - m(0.24), 0, cx + m(0.24), 0); g.addColorStop(0, 'rgba(0,0,0,.20)'); g.addColorStop(0.16, 'rgba(0,0,0,0)'); g.addColorStop(0.84, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.20)'); c.fillStyle = g; c.fillRect(cx - m(0.24), 0, m(0.48), H);
  c.fillStyle = 'rgba(0,0,0,.16)'; c.fillRect(x0, H * 0.975, W, 2);
  c.restore();
}
export function paintKit(canvas: HTMLCanvasElement, k: KitSpec, p: KitPrint) {
  const S = canvas.width, c = canvas.getContext('2d')!; c.setTransform(S / 1024, 0, 0, S / 1024, 0, 0); c.imageSmoothingQuality = 'high';
  const [sx, sy, sw, sh] = ATLAS.shirt, half = sw / 2, m = (v: number) => (v / 1.12) * half; shirtHalf(c, k, sx, half, sh); shirtHalf(c, k, sx + half, half, sh);
  const back = k.pattern === 's' || k.pattern === 'h' || k.pattern === 'q' || k.pattern === 'l' ? mainColor(k) : k.c1; const ink = ['ffffff', '101010', k.c2, 'f5d020'].map((h) => ({ h, v: Math.min(contrast(h, k.c1), k.pattern === 'p' || k.pattern === 'v' ? 99 : contrast(h, k.c2) * 1.6) * (h === k.c2 ? 1.25 : 1) })).sort((a, b) => b.v - a.v)[0].h;
  const busy = 'shqltcd'.includes(k.pattern), outline = lum(ink) > 0.35 ? 'rgba(0,0,0,.75)' : 'rgba(255,255,255,.85)'; const yOf = (y: number) => sy + ((1.56 - y) / 0.86) * sh, aspect = (sh / 0.86) / (half / 1.12); // px per metre differ in x and y
  const text = (s: string, x: number, y: number, hM: number, maxW: number, font: string, stroke = busy ? 5 : 0) => { c.save(); c.translate(x, y); c.scale(1 / aspect, 1); const px = (hM / 0.86) * sh; c.font = `${font.replace('%', px.toFixed(1) + 'px')}`; c.textAlign = 'center'; c.textBaseline = 'middle'; const w = c.measureText(s).width, mw = m(maxW) * aspect; if (w > mw) c.scale(mw / w, 1); if (stroke) { c.strokeStyle = outline; c.lineWidth = stroke; c.lineJoin = 'round'; c.strokeText(s, 0, 0); } c.fillStyle = css(ink); c.fillText(s, 0, 0); c.restore(); };
  const fc = sx + half / 2, bc = sx + half * 1.5, SF = "'Saira Extra Condensed','Arial Narrow',sans-serif";
  // collar
  c.strokeStyle = css(contrast(k.c2, k.c1) > 1.3 ? k.c2 : ink); c.lineWidth = 8; c.beginPath(); c.ellipse(fc, yOf(1.585), m(0.083), 34, 0, 0, Math.PI); c.stroke(); c.fillStyle = c.strokeStyle; c.fillRect(bc - m(0.095), sy, m(0.19), 7);
  if (p.sponsor) text(p.sponsor, fc, yOf(1.235), 0.072, 0.25, `italic 800 % 'Archivo Variable',Arial,sans-serif`, busy ? 6 : 0);
  if (p.code) { // generic crest on the heart side, maker mark on the other
    const x = fc + m(0.088), y = yOf(1.385), w = m(0.03), h = 26; c.beginPath(); c.moveTo(x - w, y - h * 0.8); c.lineTo(x + w, y - h * 0.8); c.lineTo(x + w, y + h * 0.1); c.quadraticCurveTo(x + w * 0.9, y + h * 0.75, x, y + h); c.quadraticCurveTo(x - w * 0.9, y + h * 0.75, x - w, y + h * 0.1); c.closePath(); c.fillStyle = css(k.c2 === k.c1 ? ink : k.c2); c.fill(); c.lineWidth = 2.5; c.strokeStyle = css(ink); c.stroke(); c.save(); c.translate(x, y); c.scale(1 / aspect, 1); c.fillStyle = css(contrast(k.c1, k.c2) > 1.6 ? k.c1 : ink); c.font = `800 17px ${SF}`; c.textAlign = 'center'; c.fillText(p.code, 0, 5); c.restore();
    c.strokeStyle = css(ink); c.lineWidth = 3.4; c.beginPath(); const mx = fc - m(0.09); c.moveTo(mx - 9, y + 5); c.lineTo(mx - 3, y - 7); c.lineTo(mx + 1, y + 5); c.lineTo(mx + 9, y - 9); c.stroke();
  }
  if (p.number !== undefined) { text(String(p.number), bc, yOf(1.205), 0.31, 0.27, `800 % ${SF}`, 9); if (!p.sponsor) text(String(p.number), fc - m(0.0), yOf(1.27), 0.13, 0.12, `800 % ${SF}`); }
  if (p.name) text(p.name.toUpperCase(), bc, yOf(1.415), 0.078, 0.29, `700 % ${SF}`, busy ? 5 : 0);
  if (p.captain) { c.fillStyle = '#ffd21f'; const ax = fc + m(0.29); c.fillRect(ax, 0, m(0.05), sh); c.fillRect(sx + sw - (ax - sx) - m(0.05), 0, m(0.05), sh); }
  // shorts
  const [hx, hy, hw, hh] = ATLAS.shorts; c.fillStyle = css(k.shorts); c.fillRect(hx, hy, hw, hh); const tr = contrast(k.shorts, k.c1) > 1.35 ? k.c1 : contrast(k.shorts, k.c2) > 1.35 ? k.c2 : lum(k.shorts) > 0.4 ? '222222' : 'dddddd'; c.fillStyle = css(tr); c.globalAlpha = 0.85; for (const q of [0.03, 0.455, 0.53, 0.955]) c.fillRect(hx + hw * q, hy, hw * 0.016, hh); c.globalAlpha = 1; c.fillStyle = 'rgba(0,0,0,.18)'; c.fillRect(hx, hy + hh * 0.1, hw, 3);
  if (p.number !== undefined) { c.save(); c.translate(hx + hw * 0.34, hy + hh * 0.66); c.scale(0.8, 1); c.font = `800 46px ${SF}`; c.textAlign = 'center'; c.fillStyle = css(lum(k.shorts) > 0.35 ? '101010' : 'ffffff'); c.fillText(String(p.number), 0, 0); c.restore(); }
  // socks with a turn-over band
  const [ox, oy, ow, oh] = ATLAS.socks; c.fillStyle = css(k.socks); c.fillRect(ox, oy, ow, oh); const so = contrast(k.socks, k.c1) > 1.4 ? k.c1 : contrast(k.socks, k.c2) > 1.4 ? k.c2 : lum(k.socks) > 0.4 ? '333333' : 'e8e8e8'; c.fillStyle = css(so); c.fillRect(ox, oy + oh * 0.03, ow, oh * 0.05); c.fillRect(ox, oy + oh * 0.11, ow, oh * 0.025); c.fillStyle = 'rgba(0,0,0,.05)'; for (let i = 0; i < ow; i += 4) c.fillRect(ox + i, oy, 1.4, oh);
  // boots
  const [bx, by, bw, bh] = ATLAS.boots, bcol = p.boots ?? BOOTS[0]; c.fillStyle = css(bcol); c.fillRect(bx, by, bw, bh); const ac = lum(bcol) > 0.4 ? '161616' : 'f4f4f4'; c.fillStyle = css(ac); c.save(); c.translate(bx + bw * 0.45, by + bh * 0.62); c.transform(1, 0, -0.45, 1, 0, 0); for (let i = 0; i < 2; i++) c.fillRect(i * 26, -bh * 0.2, 13, bh * 0.4); c.restore(); c.fillStyle = 'rgba(0,0,0,.28)'; for (let i = 0; i < 5; i++) c.fillRect(bx + bw * (0.52 + i * 0.05), by + bh * 0.18, 4, bh * 0.14); c.fillStyle = css(ac === '161616' ? 'c9c9c9' : '3a3a3a'); c.fillRect(bx, by + bh * 0.86, bw, bh * 0.14);
  const [gx, gy, gw, gh] = ATLAS.gloves; c.fillStyle = css(lum(k.c1) > 0.5 ? '1b1b1b' : 'f2f2f2'); c.fillRect(gx, gy, gw, gh);
}
export function kitTexture(k: KitSpec, p: KitPrint, size = 1024, aniso = 4) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size; paintKit(cv, k, p); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t;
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
