import * as THREE from 'three';

/** what a colourist would set for a scene */
export interface Look {
  /** stops */ ev?: number; contrast?: number; sat?: number;
  /** -1 cold .. 1 warm, -1 green .. 1 magenta */ temp?: number; tint?: number;
  /** colour pushed into the dark and the bright end, linear rgb around 0 */ shadow?: [number, number, number]; high?: [number, number, number];
  /** lifted blacks like a film print, 0..1 */ fade?: number;
  /** how much the print film bends hues (teal shadows, softer reds), 0..1 */ film?: number;
}
export const LOOKS: Record<string, Look> = {
  plain: { contrast: 1.3, sat: 1.12, film: 0.35 },
  gold: { contrast: 1.36, sat: 1.16, temp: 0.1, shadow: [-0.006, 0.0, 0.016], high: [0.03, 0.012, -0.02], film: 0.55 },
  rain: { contrast: 1.34, sat: 0.95, temp: -0.1, shadow: [-0.006, 0.002, 0.01], high: [0.0, 0.006, 0.01], film: 0.6 },
  summer: { contrast: 1.38, sat: 1.22, temp: 0.03, shadow: [-0.008, 0.002, 0.014], high: [0.02, 0.012, -0.008], film: 0.45 },
  dusk: { contrast: 1.34, sat: 1.18, temp: 0.06, tint: 0.05, shadow: [0.004, -0.004, 0.02], high: [0.03, 0.008, -0.012], film: 0.55 },
  neon: { contrast: 1.4, sat: 1.22, temp: -0.04, tint: 0.06, shadow: [-0.006, 0.0, 0.018], high: [0.012, 0.0, 0.008], film: 0.5 },
  flood: { contrast: 1.36, sat: 1.14, temp: -0.02, shadow: [-0.004, 0.0, 0.01], high: [0.008, 0.008, 0.0], film: 0.4 },
};

const N = 40, LO = -11, HI = 7.5; // log2 range covered by the table
export const LUT_GLSL = `uniform highp sampler3D uLut; vec3 grade(vec3 c){ vec3 q=(log2(max(c,vec3(1e-6)))-(${LO.toFixed(1)}))/${(HI - LO).toFixed(1)}; q=clamp(q,0.,1.)*${((N - 1) / N).toFixed(6)}+${(0.5 / N).toFixed(6)}; return textureLod(uLut,q,0.).rgb; }`;

type M3 = number[]; // row major
const mul = (m: M3, r: number, g: number, b: number): [number, number, number] => [m[0] * r + m[1] * g + m[2] * b, m[3] * r + m[4] * g + m[5] * b, m[6] * r + m[7] * g + m[8] * b];
// AgX: Troy Sobotka's picture formation, with the polynomial fit of its curve by Benjamin Wrensch (MIT)
const TO2020: M3 = [0.6274, 0.3293, 0.0433, 0.0691, 0.9195, 0.0113, 0.0164, 0.088, 0.8956], FROM2020: M3 = [1.6605, -0.5876, -0.0728, -0.1246, 1.1329, -0.0083, -0.0182, -0.1006, 1.1187];
const INSET: M3 = [0.856627153315983, 0.0951212405381588, 0.0482516061458583, 0.137318972929847, 0.761241990602591, 0.101439036467562, 0.11189821299995, 0.0767994186031903, 0.811302368396859];
const OUTSET: M3 = [1.1271005818144368, -0.11060664309660323, -0.016493938717834573, -0.1413297634984383, 1.157823702216272, -0.016493938717834257, -0.14132976349843826, -0.11060664309660294, 1.2519364065950405];
const curve = (x: number) => { const a = x * x, b = a * a; return 15.5 * b * a - 40.14 * b * x + 31.96 * b - 6.868 * a * x + 0.4298 * a + 0.1191 * x - 0.00232; };
const lum = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** exposure, film curve, colour split and print emulation in one table; the shader needs a single lookup for all of it */
export function makeLut(k: Look): THREE.Data3DTexture {
  const d = new Uint16Array(N * N * N * 4), H = THREE.DataUtils.toHalfFloat, ev = 2 ** (k.ev ?? 0), ct = k.contrast ?? 1, sa = k.sat ?? 1, t = k.temp ?? 0, ti = k.tint ?? 0, film = k.film ?? 0, fade = k.fade ?? 0; const sh = k.shadow ?? [0, 0, 0], hi = k.high ?? [0, 0, 0]; let p = 0;
  for (let bi = 0; bi < N; bi++) for (let gi = 0; gi < N; gi++) for (let ri = 0; ri < N; ri++) {
    const f = (i: number) => 2 ** (LO + ((HI - LO) * i) / (N - 1)); let r = f(ri) * ev, g = f(gi) * ev, b = f(bi) * ev;
    r *= 1 + 0.16 * t + 0.05 * ti; g *= 1 - 0.06 * ti; b *= 1 - 0.18 * t + 0.05 * ti;
    [r, g, b] = mul(TO2020, r, g, b); [r, g, b] = mul(INSET, r, g, b); const q = (v: number) => curve(Math.min(1, Math.max(0, (Math.log2(Math.max(v, 1e-10)) + 12.47393) / 16.5))); r = q(r); g = q(g); b = q(b);
    // look, in the display's own space: contrast around middle grey, then saturation
    const c = (v: number) => { const m = 0.44; return v <= 0 ? 0 : m * Math.pow(v / m, ct * (v < m ? 1.06 : 1)); }; r = c(r); g = c(g); b = c(b); let l = lum(r, g, b); r = l + (r - l) * sa * 1.12; g = l + (g - l) * sa * 1.12; b = l + (b - l) * sa * 1.12;
    [r, g, b] = mul(OUTSET, r, g, b); const e = (v: number) => Math.pow(Math.max(0, v), 2.2); [r, g, b] = mul(FROM2020, e(r), e(g), e(b)); const s = (v: number) => { v = Math.min(1, Math.max(0, v)); return v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055; }; r = s(r); g = s(g); b = s(b);
    // colour split and a print film's crossed dye curves
    l = lum(r, g, b); const lo = (1 - l) ** 3 * Math.min(1, l * 8), up = l * l * (1 - l) * 2.2; r += sh[0] * lo * 2 + hi[0] * up; g += sh[1] * lo * 2 + hi[1] * up; b += sh[2] * lo * 2 + hi[2] * up;
    if (film) { const w = film * 0.5; r += w * (0.045 * Math.sin((r - 0.5) * Math.PI) * 0.5 - 0.012 * lo); g += w * (0.03 * Math.sin((g - 0.46) * Math.PI) * 0.5 + 0.004 * lo); b += w * (0.02 * Math.sin((b - 0.42) * Math.PI) * 0.5 + 0.018 * lo - 0.022 * up); const y = Math.max(0, Math.min(r, g) - b); r -= w * y * 0.05; }
    if (fade) { const w = fade * 0.06; r = w + r * (1 - w); g = w * 1.02 + g * (1 - w); b = w * 1.15 + b * (1 - w); } const o = (v: number) => H(Math.min(1, Math.max(0, v))); d[p++] = o(r); d[p++] = o(g); d[p++] = o(b); d[p++] = H(1);
  }
  const x = new THREE.Data3DTexture(d, N, N, N); x.type = THREE.HalfFloatType; x.format = THREE.RGBAFormat; x.minFilter = x.magFilter = THREE.LinearFilter; x.wrapS = x.wrapT = x.wrapR = THREE.ClampToEdgeWrapping; x.needsUpdate = true; return x;
}
