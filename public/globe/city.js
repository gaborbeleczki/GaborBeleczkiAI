// The miniature city. Everything is built in "globe space": the glass is a sphere of radius 1,
// the ground lies at y = GROUND, and +z faces the viewer.
const GROUND = -0.40, WATER = -0.018, STRIDE = 15; // floats per vertex: pos3 normal3 colour3 aux4 uv2
const rnd = (s => () => (s = Math.imul(s ^ s >>> 15, 0x2c1b3c6d) + 0x9e3779b9 | 0, ((s ^ s >>> 13) >>> 0) / 4294967296))(20261);
const mix = (a, b, t) => a + (b - a) * t, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sstep = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };

// surface kinds understood by the city shader
const K = { plain: 0, gothic: 1, house: 2, lamp: 4, land: 5, bulb: 6, metal: 7, tiles: 8, tram: 9 };

// ---------------------------------------------------------------- mesh builder
let out = [], frames = [{ x: 0, y: 0, z: 0, s: 0, c: 1, k: 1, h: 1 }]; // k and h scale width and height
function group(x, y, z, ry, fn, k = 1, h = 1) {
  const f = frames[frames.length - 1], s = Math.sin(ry), c = Math.cos(ry);
  frames.push({ x: f.x + f.k * (f.c * x + f.s * z), y: f.y + f.h * y, z: f.z + f.k * (f.c * z - f.s * x), s: f.s * c + f.c * s, c: f.c * c - f.s * s, k: f.k * k, h: f.h * h });
  fn(); frames.pop();
}
function vert(p, n, m, u, v) {
  const f = frames[frames.length - 1];
  out.push(f.x + f.k * (f.c * p[0] + f.s * p[2]), f.y + f.h * p[1], f.z + f.k * (f.c * p[2] - f.s * p[0]),
    f.c * n[0] + f.s * n[2], n[1], -f.s * n[0] + f.c * n[2],
    m.c[0], m.c[1], m.c[2], m.k || 0, m.s || 0, m.f || 0, 0, u, v);
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], len = a => Math.hypot(...a);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const lerp3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
// a b c d run counter-clockwise seen from outside; long faces are split so the lens can bend them
function quad(a, b, c, d, m, uv) {
  let n = cross(sub(b, a), sub(d, a)); if (len(n) < 1e-9) n = cross(sub(c, b), sub(d, b)); n = unit(n);
  const w = Math.max(len(sub(b, a)), len(sub(c, d))), h = Math.max(len(sub(d, a)), len(sub(c, b)));
  const nu = Math.ceil(w / .06), nv = Math.ceil(h / .08);
  const U = uv || [-w / 2, 0, w / 2, h];
  const P = (i, j) => { const s = i / nu, t = j / nv; return [lerp3(lerp3(a, b, s), lerp3(d, c, s), t), mix(U[0], U[2], s), mix(U[1], U[3], t)]; };
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const q = [P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)];
    for (const k of [0, 1, 2, 0, 2, 3]) vert(q[k][0], n, m, q[k][1], q[k][2]);
  }
}
function box(x, y, z, w, h, d, m, top) {
  const a = x - w / 2, b = x + w / 2, e = z - d / 2, f = z + d / 2, t = y + h;
  quad([a, y, f], [b, y, f], [b, t, f], [a, t, f], m);
  quad([b, y, e], [a, y, e], [a, t, e], [b, t, e], m);
  quad([b, y, f], [b, y, e], [b, t, e], [b, t, f], m);
  quad([a, y, e], [a, y, f], [a, t, f], [a, t, e], m);
  quad([a, t, f], [b, t, f], [b, t, e], [a, t, e], top || { c: m.c, f: m.f });
}
// roof over a w×d rectangle whose ridge is shortened by `inset` at each end (0 = gable)
function roof(x, y, z, w, h, d, inset, m, gable) {
  const o = .004, a = x - w / 2 - o, b = x + w / 2 + o, e = z - d / 2 - o, f = z + d / 2 + o, t = y + h, r0 = a + inset, r1 = b - inset;
  quad([a, y, f], [b, y, f], [r1, t, z], [r0, t, z], m);
  quad([b, y, e], [a, y, e], [r0, t, z], [r1, t, z], m);
  quad([b, y, f], [b, y, e], [r1, t, z], [r1, t, z], gable || m);
  quad([a, y, e], [a, y, f], [r0, t, z], [r0, t, z], gable || m);
}
// surface of revolution from [radius, height] pairs
function lathe(x, y, z, prof, n, m, smooth) {
  let vv = 0;
  for (let j = 0; j < prof.length - 1; j++) {
    const [r0, y0] = prof[j], [r1, y1] = prof[j + 1], dl = Math.hypot(r1 - r0, y1 - y0) || 1e-6, nr = (y1 - y0) / dl, ny = (r0 - r1) / dl;
    for (let i = 0; i < n; i++) {
      const A = i / n * 6.283185, B = (i + 1) / n * 6.283185, M = (A + B) / 2, R = Math.max(r0, r1);
      const p = (r, a, h) => [x + r * Math.sin(a), y + h, z + r * Math.cos(a)];
      const nn = a => smooth ? [nr * Math.sin(a), ny, nr * Math.cos(a)] : [nr * Math.sin(M), ny, nr * Math.cos(M)];
      const q = [[p(r0, A, y0), nn(A), A * R, vv], [p(r0, B, y0), nn(B), B * R, vv], [p(r1, B, y1), nn(B), B * R, vv + dl], [p(r1, A, y1), nn(A), A * R, vv + dl]];
      for (const k of r0 < 1e-6 ? [0, 2, 3] : r1 < 1e-6 ? [0, 1, 2] : [0, 1, 2, 0, 2, 3]) vert(q[k][0], q[k][1], m, q[k][2], q[k][3]);
    }
    vv += dl;
  }
}
const cyl = (x, y, z, r0, r1, h, n, m, smooth) => lathe(x, y, z, r1 ? [[r0, 0], [r1, h], [0, h]] : [[r0, 0], [0, h]], n, m, smooth);
const ball = (x, y, z, r, m, n = 6) => lathe(x, y, z, Array.from({ length: n + 1 }, (_, i) => [Math.max(0, r * Math.sin(i / n * Math.PI)) * (i % n ? 1 : 0), -r * Math.cos(i / n * Math.PI)]), n + 2, m, true);
function tube(pts, r, m, n = 4) {
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], d = unit(sub(b, a)), s = unit(cross(d, Math.abs(d[1]) > .9 ? [1, 0, 0] : [0, 1, 0])), t = cross(s, d);
    const c = (p, k) => { const A = k / n * 6.283185; return [0, 1, 2].map(q => p[q] + r * (Math.cos(A) * s[q] + Math.sin(A) * t[q])); };
    for (let k = 0; k < n; k++) quad(c(a, k + 1), c(a, k), c(b, k), c(b, k + 1), m);
  }
}

function torus(ring, mid, r, m) { // smooth ring lying in the xy plane
  const c = (i, k) => { const p = ring[i], o = unit(sub(p, mid)), a = k / 14 * 6.283185, n = [o[0] * Math.cos(a), o[1] * Math.cos(a), Math.sin(a)]; return [p.map((x, q) => x + n[q] * r), n]; };
  for (let i = 0; i < ring.length - 1; i++) for (let k = 0; k < 14; k++) { const q = [c(i, k), c(i + 1, k), c(i + 1, k + 1), c(i, k + 1)]; for (const j of [0, 1, 2, 0, 2, 3]) vert(q[j][0], q[j][1], m, 0, 0); }
}

// ---------------------------------------------------------------- the river
// centre line with half-widths: it passes the Parliament, then turns towards the viewer
const riverPts = [[-1.3, .10, .10], [-.75, .13, .10], [-.33, .155, .115], [-.02, .29, .19], [.05, .52, .225], [.06, .8, .24], [.05, 1.3, .27]];
const river = [];
for (let i = 0; i < riverPts.length - 1; i++) {
  const p = k => riverPts[clamp(i + k, 0, riverPts.length - 1)];
  for (let s = 0; s < 8; s++) {
    const t = s / 8, q = [0, 1, 2].map(a => .5 * (2 * p(0)[a] + (p(1)[a] - p(-1)[a]) * t + (2 * p(-1)[a] - 5 * p(0)[a] + 4 * p(1)[a] - p(2)[a]) * t * t + (3 * p(0)[a] - p(-1)[a] - 3 * p(1)[a] + p(2)[a]) * t * t * t));
    river.push(q);
  }
}
river.push(riverPts[riverPts.length - 1]);
// signed distance to the bank: negative in the water
function bank(x, z) {
  let best = 9;
  for (let i = 0; i < river.length - 1; i++) {
    const a = river[i], b = river[i + 1], dx = b[0] - a[0], dz = b[1] - a[1];
    const t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz), 0, 1);
    best = Math.min(best, Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) - mix(a[2], b[2], t));
  }
  return best;
}
const hill = (x, z) => { const d = Math.hypot((x + .57) / .27, (z - .47) / .25); return .125 * sstep(1.05, .3, d); };
const land = (x, z) => hill(x, z) + .005 * (Math.sin(x * 17 + z * 5) * Math.sin(z * 13 - x * 4));
const terrain = (x, z, s = bank(x, z)) => mix(-.055, sstep(.02, .09, s) * land(x, z), sstep(-.012, .010, s));
// walk along a line that keeps a fixed distance from the water
function follow(x, z, off, steps, dir) {
  const pts = [], e = .004;
  for (let i = 0; i < steps; i++) {
    let gx, gz;
    for (let k = 0; k < 3; k++) {
      const s = bank(x, z); gx = (bank(x + e, z) - bank(x - e, z)) / (2 * e); gz = (bank(x, z + e) - bank(x, z - e)) / (2 * e);
      const l = Math.hypot(gx, gz) || 1; gx /= l; gz /= l; x -= gx * (s - off); z -= gz * (s - off);
    }
    pts.push([x, z]); x += -gz * dir * .01; z += gx * dir * .01;
  }
  return pts;
}

// ---------------------------------------------------------------- buildings
const stone = { c: [.80, .71, .57], k: K.gothic, f: 1 }, trim = { c: [.84, .76, .62], f: 1 };
const rust = { c: [.33, .13, .10] }, gilt = { c: [.95, .68, .25], k: K.metal, f: .5 }, white = { c: [.83, .79, .72], f: .75 };
const lamps = []; // [x, z, strength], used to light the snow around them
const lampOn = { c: [1, .66, .3], k: K.lamp };
const abs = (x, z) => { const f = frames[frames.length - 1]; return [f.x + f.k * (f.c * x + f.s * z), f.z + f.k * (f.c * z - f.s * x)]; };
const glow = (x, z, s) => lamps.push([...abs(x, z), s]);
function spire(x, y, z, w, h, sp, n = 8) {
  box(x, y, z, w, h, w, stone);
  box(x, y + h, z, w * 1.2, .005, w * 1.2, trim);
  for (const a of [-1, 1]) for (const b of [-1, 1]) cyl(x + a * w * .48, y + h + .005, z + b * w * .48, w * .13, 0, w * .85, 4, trim);
  cyl(x, y + h + .005, z, w * .47, 0, sp, n, rust);
  cyl(x, y + h + sp - .002, z, .0014, 0, .016, 4, gilt);
}
function parliament() {
  box(0, 0, .015, .98, .022, .215, { ...stone, k: K.plain });
  for (let i = 0; i < 40; i++) box(-.4775 + i * .0245, .004, .1235, .014, .013, .002, { c: [.2, .12, .08], k: K.lamp, s: .35 });
  box(0, .022, 0, .92, .078, .125, stone); roof(0, .1, 0, .92, .046, .125, .02, rust);
  box(0, .022, .055, .5, .05, .06, stone); box(0, .072, .055, .505, .005, .064, trim);
  for (const s of [-1, 1]) for (let i = 0; i < 24; i++) { // buttresses and pinnacles along both long sides
    const x = -.448 + i * .03896, z = s * .0645;
    box(x, .022, z, .0045, .084, .006, trim); cyl(x, .106, z, .0036, 0, .024, 4, trim);
  }
  for (const s of [-1, 1]) {
    box(s * .245, .022, 0, .145, .108, .185, stone); roof(s * .245, .13, 0, .145, .072, .185, .05, rust);
    for (const a of [-1, 1]) for (const b of [-1, 1]) spire(s * .245 + a * .07, .022, b * .09, .021, .132, .062);
    box(s * .447, .022, 0, .085, .09, .2, stone); roof(s * .447, .112, 0, .085, .058, .2, .03, rust);
    for (const a of [-1, 1]) for (const b of [-1, 1]) spire(s * .447 + a * .04, .022, b * .097, .016, .102, .046);
    spire(s * .098, .022, .088, .026, .165, .088); spire(s * .098, .022, -.088, .026, .165, .088);
  }
  box(0, .022, 0, .17, .118, .19, stone); roof(0, .14, .05, .17, .04, .1, .02, rust); roof(0, .14, -.05, .17, .04, .1, .02, rust);
  box(0, .022, .1, .05, .13, .02, stone); roof(0, .152, .1, .05, .034, .02, .02, rust);
  // the dome
  const D = .078;
  cyl(0, .13, 0, D, D, .088, 16, stone); cyl(0, .216, 0, D * 1.05, D * 1.05, .006, 16, trim);
  for (let i = 0; i < 16; i++) {
    const a = (i + .5) / 16 * 6.283185, x = Math.sin(a), z = Math.cos(a);
    box(x * D * 1.03, .13, z * D * 1.03, .007, .096, .007, trim); cyl(x * D * 1.03, .226, z * D * 1.03, .0052, 0, .034, 4, trim);
  }
  const prof = Array.from({ length: 13 }, (_, i) => { const t = i / 12; return [D * .93 * Math.pow(Math.cos(t * 1.44), .82), .222 + .118 * Math.sin(t * 1.5)]; });
  lathe(0, 0, 0, [...prof, [0, prof[12][1]]], 32, { c: [.42, .16, .11] }, true);
  for (let i = 0; i < 16; i++) { const a = (i + .5) / 16 * 6.283185; tube(prof.map(([r, y]) => [Math.sin(a) * r * 1.015, y, Math.cos(a) * r * 1.015]), .0017, trim, 3); }
  cyl(0, .334, 0, .015, .015, .034, 8, stone); cyl(0, .368, 0, .019, .019, .004, 8, trim);
  for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283185; cyl(Math.sin(a) * .017, .37, Math.cos(a) * .017, .003, 0, .018, 4, trim); }
  cyl(0, .372, 0, .013, 0, .088, 8, rust); ball(0, .462, 0, .0045, gilt); cyl(0, .464, 0, .0013, 0, .026, 4, gilt);
  for (let i = -6; i <= 6; i++) glow(i * .075, .15, .75);
  for (let i = -4; i <= 4; i++) glow(i * .1, -.14, .5);
}
const walls = [[.86, .66, .38], [.80, .50, .42], [.88, .80, .64], [.62, .70, .60], [.76, .42, .30], [.84, .74, .52], [.66, .62, .70]];
const tileRoof = () => ({ c: [mix(.42, .56, rnd()), mix(.17, .24, rnd()), .13] });
function house(x, z, w, d, h, ry) {
  const y = Math.min(terrain(x, z), terrain(x + w / 2, z), terrain(x - w / 2, z), terrain(x, z + d / 2), terrain(x, z - d / 2)) - .006;
  const m = { c: walls[rnd() * walls.length | 0], k: K.house, s: rnd() * 90 };
  group(x, y, z, ry, () => {
    box(0, 0, 0, w, h, d, m); roof(0, h, 0, w, d * mix(.42, .62, rnd()), d, rnd() < .4 ? w * .22 : 0, tileRoof(), { c: m.c });
    box(w * .24, h, d * .16, .007, d * .55, .008, { c: [.45, .25, .2] });
    if (rnd() < .7) glow(0, d * .75, .35);
  });
}
function fir(x, z, h) {
  const y = terrain(x, z);
  cyl(x, y, z, h * .05, h * .05, h * .2, 5, { c: [.25, .15, .1] });
  for (let i = 0; i < 4; i++) cyl(x, y + h * (.14 + i * .19), z, h * (.27 - i * .055), 0, h * (.36 - i * .03), 9, { c: [.07, .2 + rnd() * .05, .13], f: 0 });
}
function lampPost(x, z, y = terrain(x, z)) {
  cyl(x, y, z, .0016, .0012, .034, 4, { c: [.08, .1, .1] }); ball(x, y + .036, z, .0042, lampOn, 4); glow(x, z, 1);
}
function bastion() {
  const yb = .09, tower = (x, z, r, h) => {
    cyl(x, yb - .05, z, r, r, h + .05, 12, { ...white, k: K.gothic, s: 3 }); cyl(x, yb + h, z, r * 1.14, r * 1.14, .005, 12, white);
    cyl(x, yb + h + .005, z, r * 1.02, 0, r * 2.9, 12, white);
  };
  const p = [[-.76, .33], [-.66, .285], [-.55, .275], [-.45, .305], [-.375, .37], [-.35, .46]];
  p.forEach(([x, z], i) => {
    tower(x, z, i == 2 ? .023 : .016, i == 2 ? .055 : .034);
    if (i < p.length - 1) {
      const [X, Z] = p[i + 1], l = Math.hypot(X - x, Z - z);
      group((x + X) / 2, yb - .06, (z + Z) / 2, -Math.atan2(Z - z, X - x), () => {
        box(0, 0, 0, l, .078, .012, white);
        for (let k = 0; k < l / .012; k++) box(-l / 2 + .006 + k * .012, .078, 0, .006, .006, .012, white);
      });
    }
    glow(x, z, .6);
  });
}
function church() { // Matthias Church with its patterned roof
  group(-.56, .115, .44, .35, () => {
    const w = { ...white, k: K.gothic, s: 7 };
    box(0, 0, 0, .15, .062, .062, w); roof(0, .062, 0, .15, .062, .062, 0, { c: [.72, .34, .12], k: K.tiles }, w);
    box(-.078, 0, .03, .036, .135, .036, w); box(-.078, .135, .03, .042, .005, .042, white);
    for (const a of [-1, 1]) for (const b of [-1, 1]) cyl(-.078 + a * .017, .14, .03 + b * .017, .0045, 0, .03, 4, white);
    cyl(-.078, .14, .03, .0165, 0, .095, 8, white); cyl(-.078, .233, .03, .0013, 0, .018, 4, gilt);
    box(-.078, 0, -.022, .03, .085, .03, w); cyl(-.078, .085, -.022, .02, 0, .042, 4, { c: [.72, .34, .12], k: K.tiles });
    glow(0, .06, .9); glow(-.1, .05, .7);
  }, 1.12, 1.3);
}
const wheel = { x: .62, y: .195, z: .17, r: .15, ry: .25 };
const bridge = { z: .5, x: .055, deck: .05 };
function chainBridge() {
  group(bridge.x, 0, bridge.z, .06, () => {
    const L = .405, T = .145, H = .172, m = { c: [.72, .66, .56], f: .9 }, iron = { c: [.2, .26, .25], k: K.metal };
    const deckY = x => bridge.deck * (1 - Math.pow(Math.abs(x) / L, 3) * .85);
    for (let i = 0; i < 20; i++) {
      const a = mix(-L, L, i / 20), b = mix(-L, L, (i + 1) / 20), A = deckY(a), B = deckY(b), w = .025;
      quad([a, A, w], [b, B, w], [b, B, -w], [a, A, -w], { c: [.32, .3, .3] });
      for (const s of [-1, 1]) { const f = s > 0 ? [a, b, A, B] : [b, a, B, A]; quad([f[0], f[2] - .011, s * w], [f[1], f[3] - .011, s * w], [f[1], f[3] + .005, s * w], [f[0], f[2] + .005, s * w], iron); }
    }
    for (const s of [-1, 1]) {
      const x = s * T;
      box(x, -.06, 0, .05, .085, .075, m);
      for (const q of [-1, 1]) box(x, .02, q * .0265, .032, H - .055, .017, m); // the two legs of the gate
      box(x, H - .058, 0, .034, .024, .07, m); box(x, H - .034, 0, .044, .007, .08, m); box(x, H - .027, 0, .032, .012, .066, m); box(x, H - .015, 0, .04, .005, .074, m);
      for (const q of [-1, 1]) { // chains, hangers and the strings of bulbs
        const main = [], back = [];
        for (let i = 0; i <= 14; i++) { const t = i / 14; main.push([s * T * (1 - t), mix(H - .045, deckY(0) + .014, 1 - (1 - t) * (1 - t)), q * .022]); }
        for (let i = 0; i <= 12; i++) { const t = i / 12, e = 1 - (1 - t) * (1 - t); back.push([s * mix(T, L - .012, t), mix(H - .045, deckY(L - .012) + .006, mix(t, e, .55)), q * .022]); }
        for (const c of [main, back]) {
          tube(c, .0021, iron, 4);
          for (let i = 1; i < c.length - 1; i++) { const p = c[i]; box(p[0], deckY(p[0]), p[2], .0014, p[1] - deckY(p[0]), .0014, iron); ball(p[0], p[1] + .004, p[2], .0026, lampOn, 3); }
        }
      }
      for (const q of [-1, 1]) { // the stone lions at each end
        const z = q * .036, X = s * (L - .008);
        box(X, -.004, z, .03, .03, .015, m); box(X, .026, z, .022, .008, .009, m); ball(X + s * .010, .038, z, .0062, m, 5); box(X + s * .015, .026, z, .012, .003, .009, m);
      }
      glow(s * (L - .02), 0, 1.2);
    }
  }, 1, 1.3);
}
function wheelStand() {
  const w = wheel;
  group(w.x, 0, w.z, w.ry, () => {
    for (const s of [-1, 1]) for (const q of [-1, 1]) tube([[s * .07, 0, q * .028], [0, w.y, q * .015]], .003, { c: [.86, .84, .8], f: .5 }, 5);
    box(0, 0, 0, .19, .008, .08, { c: [.7, .2, .2] }); glow(0, .06, 1.4); glow(0, -.05, 1);
  });
}
function tree() { // the Christmas tree on the square
  const x = .535, z = .43, y = 0, h = .205;
  cyl(x, y, z, .012, .012, .03, 8, { c: [.25, .15, .1] });
  for (let i = 0; i < 6; i++) cyl(x, y + .018 + i * h * .135, z, h * (.30 - i * .046), 0, h * .3, 14, { c: [.05, .22, .13] });
  for (let i = 0; i < 74; i++) { const t = i / 74, a = i * 2.39996, r = h * (.285 - t * .27); ball(x + Math.sin(a) * r, y + .026 + t * h * .9, z + Math.cos(a) * r, .0033, { c: [[1, .25, .15], [1, .7, .2], [.3, .75, 1], [1, .9, .7]][i % 4], k: K.bulb, s: i }, 3); }
  ball(x, y + h * 1.12, z, .0085, { c: [1, .8, .35], k: K.bulb, s: 0 }, 4);
  for (let i = 0; i < 6; i++) glow(x + Math.sin(i) * .05, z + Math.cos(i) * .05, .8);
  for (let i = 0; i < 5; i++) { // market stalls round the tree
    const a = .1 + i * .62, X = x + Math.cos(a) * .115, Z = z + Math.sin(a) * .1;
    if (Math.hypot(X, Z) < .8 && bank(X, Z) > .03) group(X, terrain(X, Z), Z, -a - 1.57, () => {
      box(0, 0, 0, .034, .02, .022, { c: [.42, .24, .14] }); box(0, .006, -.0115, .026, .011, .001, { c: [1, .7, .35], k: K.lamp, s: .5 });
      roof(0, .02, 0, .036, .014, .026, 0, { c: i % 2 ? [.7, .12, .12] : [.86, .8, .7] }); glow(0, -.03, .8);
    });
  }
}

// ---------------------------------------------------------------- put it together
function buildCity() {
  out = [];
  const N = 132, R = Math.sqrt(1 - GROUND * GROUND) - .004, g = [];
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { // a square grid pulled into a disc
    const a = i / N * 2 - 1, b = j / N * 2 - 1, x = a * Math.sqrt(1 - b * b / 2) * R, z = b * Math.sqrt(1 - a * a / 2) * R, s = bank(x, z), e = .004;
    const n = unit([terrain(x - e, z) - terrain(x + e, z), 2 * e, terrain(x, z - e) - terrain(x, z + e)]);
    g.push([[x, terrain(x, z, s), z], n, s]);
  }
  const lm = { c: [.93, .94, .97], k: K.land };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const q = [g[j * (N + 1) + i], g[(j + 1) * (N + 1) + i], g[(j + 1) * (N + 1) + i + 1], g[j * (N + 1) + i + 1]];
    for (const k of [0, 1, 2, 0, 2, 3]) vert(q[k][0], q[k][1], lm, q[k][2], hill(q[k][0][0], q[k][0][2]));
  }
  for (let i = 0; i < 160; i++) {
    const A = i / 160 * 6.283185, B = (i + 1) / 160 * 6.283185, p = (a, y) => [Math.sin(a) * R, y, Math.cos(a) * R];
    quad(p(A, -.09), p(B, -.09), p(B, terrain(...[p(B, 0)[0], p(B, 0)[2]])), p(A, terrain(...[p(A, 0)[0], p(A, 0)[2]])), { c: lm.c });
  }
  group(0, 0, -.255, 0, parliament, 1.12, 1.42);
  church(); bastion(); chainBridge(); wheelStand(); tree();
  // streets of houses behind the Parliament, along the right bank and on the Buda slope
  const taken = [];
  const free = (x, z, r) => {
    if (Math.hypot(x, z) + r > .845 || bank(x, z) < r + .05) return false;
    if (Math.abs(x) < .60 + r && z > -.42 - r && z < .02) return false;
    if (Math.hypot(x - .535, z - .43) < .15 + r || Math.hypot(x - wheel.x, z - wheel.z) < .1 + r) return false;
    if (Math.hypot(x + .55, z - .44) < .15 + r) return false;
    if (Math.abs(z - bridge.z) < .035 + r && Math.abs(x - .055) < .5) return false;
    return taken.every(t => Math.hypot(t[0] - x, t[1] - z) > (t[2] + r) * .92);
  };
  for (let i = 0; i < 2600; i++) {
    const a = rnd() * 6.283, q = Math.sqrt(rnd()) * .85, x = Math.sin(a) * q, z = Math.cos(a) * q, w = mix(.05, .085, rnd()), d = mix(.042, .055, rnd());
    if (!free(x, z, w * .56)) continue;
    taken.push([x, z, w * .56]);
    house(x, z, w, d, z < -.3 ? mix(.055, .1, rnd()) : mix(.034, .06, rnd()), Math.round(rnd() * 3) * 1.5708 + (z > .2 ? .35 : 0) + rnd() * .12);
  }
  for (let i = 0; i < 1800; i++) {
    const a = rnd() * 6.283, q = Math.sqrt(rnd()) * .87, x = Math.sin(a) * q, z = Math.cos(a) * q, h = mix(.035, .085, rnd());
    if (!free(x, z, .018) || taken.length > 330) continue;
    taken.push([x, z, .018]); fir(x, z, h);
  }
  const far = follow(-.86, -.03, .062, 170, 1), near = follow(-.86, .28, .05, 150, -1);
  for (const line of [far, near]) line.forEach(([x, z], i) => { if (i % 9 == 4 && Math.hypot(x, z) < .87 && Math.abs(z - bridge.z) > .05 && Math.abs(bank(x, z)) < .09) lampPost(x, z); });
  const city = new Float32Array(out);

  out = []; // tram 2: one car, drawn twice
  const yel = { c: [.93, .66, .05], k: K.tram }, dark = { c: [.12, .12, .13] };
  box(0, .003, 0, .066, .005, .014, dark); box(0, .008, 0, .07, .009, .0175, { c: yel.c }); box(0, .017, 0, .07, .009, .0175, yel); box(0, .026, 0, .066, .003, .015, { c: [.86, .84, .78] });
  tube([[-.008, .029, 0], [.006, .039, 0], [-.004, .046, 0]], .0009, dark, 3);
  const tram = new Float32Array(out);

  out = []; // the wheel turns about its own z axis
  const w = wheel, rim = { c: [.9, .88, .84], f: .5 };
  for (const q of [-1, 1]) for (const r of [w.r, w.r * .84]) tube(Array.from({ length: 49 }, (_, i) => [Math.sin(i / 48 * 6.283185) * r, Math.cos(i / 48 * 6.283185) * r, q * .009]), .0016, rim, 3);
  for (let i = 0; i < 18; i++) {
    const a = i / 18 * 6.283185, x = Math.sin(a), y = Math.cos(a);
    for (const q of [-1, 1]) tube([[0, 0, q * .009], [x * w.r, y * w.r, q * .009]], .0008, rim, 3);
    for (const q of [-1, 1]) for (const r of [1, .84, .55]) ball(x * w.r * r, y * w.r * r, q * .012, .0027, { c: r == 1 ? [1, .82, .6] : r == .84 ? [1, .35, .3] : [1, .7, .3], k: K.bulb, s: 0 }, 3);
  }
  cyl(0, -.006, 0, .009, .009, .012, 8, rim);
  const spokes = new Float32Array(out);
  out = []; box(0, -.02, 0, .017, .014, .016, { c: [.93, .93, .95], k: K.tram }); box(0, -.006, 0, .019, .002, .018, { c: [.7, .14, .14] });
  const cabin = new Float32Array(out);

  out = []; // river boat
  const hull = { c: [.9, .9, .9] };
  for (const s of [-1, 1]) quad([-.055, 0, s * .013], [.045, 0, s * .013], [.05, .013, s * .015], [-.058, .013, s * .015], hull);
  quad([.045, 0, .013], [.045, 0, -.013], [.05, .013, -.015], [.05, .013, .015], hull);
  quad([-.055, 0, -.013], [-.055, 0, .013], [-.058, .013, .015], [-.058, .013, -.015], hull);
  for (const s of [-1, 1]) { quad([.045, 0, .013 * s], [.07, .004, 0], [.078, .015, 0], [.05, .013, .015 * s], hull); quad([-.058, .013, 0], [.05, .013, 0], [.05, .013, .015 * s], [-.058, .013, .015 * s], { c: [.5, .34, .2] }); }
  box(-.008, .013, 0, .074, .011, .021, { c: [.9, .88, .84], k: K.tram }); box(.004, .024, 0, .03, .008, .014, { c: [.9, .88, .84], k: K.tram }); box(-.008, .024, 0, .078, .0015, .023, { c: [.7, .14, .14] });
  const boat = new Float32Array(out);

  out = []; // flat sheet for the river surface
  const W = 34;
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
    const x = i / W * 1.8 - .9, z = j / W * 1.8 - .9, s = 1.8 / W;
    if (Math.hypot(x + s / 2, z + s / 2) > .93 || bank(x + s / 2, z + s / 2) > .06) continue;
    quad([x, 0, z + s], [x + s, 0, z + s], [x + s, 0, z], [x, 0, z], { c: [0, 0, 0] });
  }
  const water = new Float32Array(out);
  const boatPath = river.filter((p, i) => i > 5 && i < 41).map(p => [p[0] + (p[1] > .3 ? .075 : 0), p[1]]);
  const tramPath = follow(-.74, -.02, .03, 105, 1);

  // --- base and winding key, outside the glass. kind 10 = lacquer, 11 = brass
  out = [];
  const br = { c: [1, 1, 1], k: 11 }, lq = { c: [1, 1, 1], k: 10 };
  const smoothLathe = (pr, m) => { // smooth normals along the profile as well as round it
    const n = pr.map((p, i) => { const a = pr[Math.max(0, i - 1)], b = pr[Math.min(pr.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, (a[0] - b[0]) / l]; });
    for (let j = 0; j < pr.length - 1; j++) for (let i = 0; i < 160; i++) {
      const A = i / 160 * 6.283185 - Math.PI, B = (i + 1) / 160 * 6.283185 - Math.PI, v = (k, a) => [[pr[k][0] * Math.sin(a), pr[k][1], pr[k][0] * Math.cos(a)], [n[k][0] * Math.sin(a), n[k][1], n[k][0] * Math.cos(a)], a, pr[k][1]];
      const q = [v(j, A), v(j, B), v(j + 1, B), v(j + 1, A)];
      for (const k of [0, 1, 2, 0, 2, 3]) vert(q[k][0], q[k][1], m, q[k][2], q[k][3]);
    }
  };
  const arc = (cx, cy, r, a0, a1, n) => Array.from({ length: n + 1 }, (_, i) => { const a = mix(a0, a1, i / n); return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });
  smoothLathe([[.88, -.478], ...arc(.93, -.478, .034, 2.6, -1.4, 12)].reverse(), br);
  // one smooth curve from the foot to the collar
  smoothLathe([...Array.from({ length: 41 }, (_, i) => { const t = i / 40; return [.945 + .19 * Math.pow(1 - t, 1.7), mix(-1.03, -.505, t)]; }), [.90, -.5]], lq);
  smoothLathe([[1.12, -1.1], ...arc(1.125, -1.064, .036, -1.5, 1.6, 12), [1.1, -1.028]], br);
  const base = new Float32Array(out);
  out = [];
  lathe(0, 0, 0, [[.03, 0], [.03, .012], [.016, .016], [.016, .11], [0, .11]], 20, br, true);
  for (const s of [-1, 1]) { // butterfly wings, modelled along +y and turned sideways when drawn
    const ring = Array.from({ length: 33 }, (_, i) => { const a = i / 32 * 6.283185; return [s * .050 + Math.cos(a) * .040, .118 + Math.sin(a) * .036, 0]; });
    torus(ring, [s * .050, .118, 0], .019, br);
  }
  const key = new Float32Array(out);
  return { city, tram, spokes, cabin, boat, water, base, key, tramPath, boatPath };
}

// ---------------------------------------------------------------- maps read by the shader and the snow
const MAP = 192;
const cellOf = x => clamp((x * .5 + .5) * MAP | 0, 0, MAP - 1);
function heightMap(v) { // top-down height of the city, by filling every triangle
  const H = new Float32Array(MAP * MAP).fill(-.09);
  for (let i = 0; i < v.length; i += STRIDE * 3) {
    const p = [0, 1, 2].map(k => { const o = i + k * STRIDE; return [(v[o] * .5 + .5) * MAP - .5, v[o + 1], (v[o + 2] * .5 + .5) * MAP - .5]; });
    const [a, b, c] = p, den = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
    for (const q of p) { const k = clamp(Math.round(q[2]), 0, MAP - 1) * MAP + clamp(Math.round(q[0]), 0, MAP - 1); if (q[1] > H[k]) H[k] = q[1]; }
    if (Math.abs(den) < 1e-6) continue;
    const x0 = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]))), x1 = Math.min(MAP - 1, Math.floor(Math.max(a[0], b[0], c[0])));
    const z0 = Math.max(0, Math.ceil(Math.min(a[2], b[2], c[2]))), z1 = Math.min(MAP - 1, Math.floor(Math.max(a[2], b[2], c[2])));
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const s = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / den, t = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / den;
      if (s < -.001 || t < -.001 || s + t > 1.001) continue;
      const y = s * a[1] + t * b[1] + (1 - s - t) * c[1], k = z * MAP + x; if (y > H[k]) H[k] = y;
    }
  }
  for (let i = 0; i < H.length; i++) H[i] = Math.max(H[i], WATER);
  return H;
}
function blur(src, r, n = MAP) {
  let a = src;
  for (let pass = 0; pass < 2; pass++) for (const [dx, dy] of [[1, 0], [0, 1]]) {
    const b = new Float32Array(n * n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let s = 0; for (let k = -r; k <= r; k++) s += a[clamp(y + k * dy, 0, n - 1) * n + clamp(x + k * dx, 0, n - 1)]; b[y * n + x] = s / (2 * r + 1); }
    a = b;
  }
  return a;
}
function lampMap() { // pools of lamplight on the snow
  const L = new Float32Array(MAP * MAP);
  for (const [x, z, s] of lamps) {
    const cx = (x * .5 + .5) * MAP - .5, cz = (z * .5 + .5) * MAP - .5;
    for (let j = -14; j <= 14; j++) for (let i = -14; i <= 14; i++) {
      const X = Math.round(cx) + i, Z = Math.round(cz) + j; if (X < 0 || Z < 0 || X >= MAP || Z >= MAP) continue;
      const d = ((X - cx) ** 2 + (Z - cz) ** 2) / 9; L[Z * MAP + X] += s * .8 / (1 + d * d * .7 + d) * sstep(14, 8, Math.hypot(i, j));
    }
  }
  return L;
}
