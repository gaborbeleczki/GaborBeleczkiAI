{
const $ = id => document.getElementById(id), canvas = $('c');
const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
// inside the studio this page is a dialog's frame: it tells the room when something happens
const host = parent !== window ? m => parent.postMessage({ globe: m }, location.origin) : () => {};
const startAt = clamp(parseFloat(new URLSearchParams(location.search).get('at')) || 16.5, 6, 23.5);
const calm = matchMedia('(prefers-reduced-motion: reduce)');
if (!gl || !gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) { $('fail').hidden = false; $('look').disabled = $('shake').disabled = $('midnight').disabled = true; }
else {

// ---------------------------------------------------------------- small WebGL helpers
function program([vs, fs]) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) console.error(gl.getShaderInfoLog(s), src.split('\n').slice(0, 30).join('\n'));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) console.error(gl.getProgramInfoLog(p));
  const u = {}; for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const a = gl.getActiveUniform(p, i), n = a.name.replace('[0]', ''); u[n] = { loc: gl.getUniformLocation(p, a.name), type: a.type, size: a.size }; }
  return { p, u };
}
const P = Object.fromEntries(Object.entries(GLSL).map(([k, v]) => [k, program(v)]));
const units = { uShadow: 0, uMaps: 1, uAcc: 2, uRefl: 3, uCaus: 4, uPlate: 5, uT: 6, uB: 7 };
const common = {}; let cur;
function put(name, v) {
  const u = cur.u[name]; if (!u || v === undefined) return; const { loc, type, size } = u;
  if (type === gl.FLOAT) gl.uniform1f(loc, v); else if (type === gl.FLOAT_VEC2) gl.uniform2fv(loc, v); else if (type === gl.FLOAT_VEC3) gl.uniform3fv(loc, v); else if (type === gl.FLOAT_VEC4) gl.uniform4fv(loc, v);
  else if (type === gl.FLOAT_MAT4) gl.uniformMatrix4fv(loc, false, v); else if (type === gl.FLOAT_MAT3) gl.uniformMatrix3fv(loc, false, v); else gl.uniform1i(loc, v);
}
function use(prog, extra = {}) { cur = prog; gl.useProgram(prog.p); for (const k in common) put(k, common[k]); for (const k in units) if (cur.u[k]) gl.uniform1i(cur.u[k].loc, units[k]); for (const k in extra) put(k, extra[k]); }
function mesh(data) {
  const vao = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  let o = 0; [3, 3, 3, 4, 2].forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, STRIDE * 4, o); o += n * 4; });
  return { vao, n: data.length / STRIDE };
}
function points(data, n, usage) { const vao = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, usage); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, n, gl.FLOAT, false, 0, 0); return { vao, b, n: data.length / n }; }
const draw = (m, mode = gl.TRIANGLES) => { gl.bindVertexArray(m.vao); gl.drawArrays(mode, 0, m.n); };
const empty = gl.createVertexArray();
function tex(unit, ifmt, w, h, fmt, type, data, filter = gl.LINEAR) {
  const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, w, h, 0, fmt, type, data);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  return t;
}
const bind = (unit, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); };
function target(w, h, depth) {
  const t = tex(6, gl.RGBA16F, w, h, gl.RGBA, gl.HALF_FLOAT, null), f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
  let d; if (depth) { d = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, d); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d); }
  return { t, f, w, h, free() { gl.deleteTexture(t); gl.deleteFramebuffer(f); if (d) gl.deleteRenderbuffer(d); } };
}

// ---------------------------------------------------------------- matrices (column-major)
const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[r + 4] * b[c * 4 + 1] + a[r + 8] * b[c * 4 + 2] + a[r + 12] * b[c * 4 + 3]; return o; };
const persp = (f, a, n, z) => { const t = 1 / Math.tan(f / 2); return new Float32Array([t / a, 0, 0, 0, 0, t, 0, 0, 0, 0, (z + n) / (n - z), -1, 0, 0, 2 * z * n / (n - z), 0]); };
const ortho = (r, n, z) => new Float32Array([1 / r, 0, 0, 0, 0, 1 / r, 0, 0, 0, 0, -2 / (z - n), 0, 0, 0, -(z + n) / (z - n), 1]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const view = (e, c) => { const z = unit(sub(e, c)), x = unit(cross([0, 1, 0], z)), y = cross(z, x); return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1]); };
function inverse(m) { const a = Array.from({ length: 4 }, (_, r) => [m[r], m[r + 4], m[r + 8], m[r + 12], +(r == 0), +(r == 1), +(r == 2), +(r == 3)]); for (let i = 0; i < 4; i++) { let p = i; for (let r = i; r < 4; r++) if (Math.abs(a[r][i]) > Math.abs(a[p][i])) p = r;[a[i], a[p]] = [a[p], a[i]]; const d = a[i][i]; for (let c = 0; c < 8; c++) a[i][c] /= d; for (let r = 0; r < 4; r++) if (r != i) { const f = a[r][i]; for (let c = 0; c < 8; c++) a[r][c] -= f * a[i][c]; } } const o = new Float32Array(16); for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) o[c * 4 + r] = a[r][c + 4]; return o; }
const rotM = (ax, a) => { const s = Math.sin(a), c = Math.cos(a); return ax == 0 ? [1, 0, 0, 0, c, s, 0, -s, c] : ax == 1 ? [c, 0, -s, 0, 1, 0, s, 0, c] : [c, s, 0, -s, c, 0, 0, 0, 1]; };
const mul3 = (a, b) => { const o = new Float32Array(9); for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) o[c * 3 + r] = a[r] * b[c * 3] + a[r + 3] * b[c * 3 + 1] + a[r + 6] * b[c * 3 + 2]; return o; };
const tmul = (m, v) => [0, 1, 2].map(c => m[c * 3] * v[0] + m[c * 3 + 1] * v[1] + m[c * 3 + 2] * v[2]);
const place = (r, x, y, z) => new Float32Array([r[0], r[1], r[2], 0, r[3], r[4], r[5], 0, r[6], r[7], r[8], 0, x, y, z, 1]);
const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1], I4 = place(I3, 0, 0, 0);

// ---------------------------------------------------------------- build the world
const B = buildCity(), M = Object.fromEntries(['city', 'tram', 'spokes', 'cabin', 'boat', 'water', 'base', 'key'].map(k => [k, mesh(B[k])]));
const H = heightMap(B.city), Hb = blur(H, 6), Lm = lampMap(), maps = new Float32Array(MAP * MAP * 4);
for (let i = 0; i < MAP * MAP; i++) { maps[i * 4] = H[i]; maps[i * 4 + 1] = Hb[i]; maps[i * 4 + 2] = Lm[i]; maps[i * 4 + 3] = 1; }
tex(1, gl.RGBA16F, MAP, MAP, gl.RGBA, gl.FLOAT, maps);
const small = Math.min(innerWidth, innerHeight) < 600;
const sea = makeWater(H, small ? 7000 : 10000), flakeMesh = points(sea.flakes, 4, gl.DYNAMIC_DRAW), flowMesh = points(sea.streaks(), 4, gl.DYNAMIC_DRAW);
$('nTri').textContent = Math.round((B.city.length + B.tram.length * 2 + B.spokes.length + B.cabin.length * 9 + B.boat.length) / STRIDE / 3).toLocaleString('en');

const accF = new Float32Array(MAP * MAP), acc8 = new Uint8Array(MAP * MAP); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
const accT = tex(2, gl.R8, MAP, MAP, gl.RED, gl.UNSIGNED_BYTE, acc8);
function settleMap(rate) { const b = blur(sea.acc, 1), k = small ? 3.6 : 2.6; for (let i = 0; i < b.length; i++) { accF[i] += (Math.min(1, b[i] * k) - accF[i]) * rate; acc8[i] = accF[i] * 255; } bind(2, accT); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, MAP, MAP, gl.RED, gl.UNSIGNED_BYTE, acc8); }

const SH = 2048, shT = tex(0, gl.DEPTH_COMPONENT24, SH, SH, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
const shF = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, shF); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shT, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);

// engraved plate
const plate = document.createElement('canvas'); plate.width = 1024; plate.height = 256; const plateT = tex(5, gl.RGBA, 1024, 256, gl.RGBA, gl.UNSIGNED_BYTE, null, gl.LINEAR);
function engrave() {
  const c = plate.getContext('2d'); c.fillStyle = '#000'; c.fillRect(0, 0, 1024, 256); c.fillStyle = c.strokeStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = '400 128px Federo, "Albert Sans", sans-serif'; if ('letterSpacing' in c) c.letterSpacing = '14px'; c.fillText('BUDAPEST', 519, 134, 860); c.lineWidth = 5; c.beginPath(); c.roundRect(36, 30, 952, 196, 60); c.stroke();
  for (const x of [84, 940]) { c.beginPath(); c.arc(x, 128, 9, 0, 7); c.fill(); }
  bind(5, plateT); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, plate); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
}
engrave(); document.fonts?.load('128px Federo').then(engrave).catch(() => {});

// caustic: follow rays of light through the ball and count where they land on the table
const CS = 192, causT = tex(4, gl.R16F, CS, CS, gl.RED, gl.FLOAT, new Float32Array(CS * CS)); let causKey = '';
function caustic(L, n) {
  const id = L.map(x => x.toFixed(2)) + n.toFixed(2); if (id === causKey) return; causKey = id;
  const g = new Float32Array(CS * CS), d = L.map(x => -x), U = unit(cross([0, 1, 0], d)), V = cross(d, U), G = 190;
  const refr = (i, m, e) => { const c = -dot(i, m), k = 1 - e * e * (1 - c * c); return k < 0 ? null : i.map((x, a) => e * x + (e * c - Math.sqrt(k)) * m[a]); };
  for (let a = 0; a < G; a++) for (let b = 0; b < G; b++) {
    const x = (a + .5) / G * 2 - 1, y = (b + .5) / G * 2 - 1, r2 = x * x + y * y; if (r2 > .985) continue;
    const s = [0, 1, 2].map(q => U[q] * x + V[q] * y - d[q] * Math.sqrt(1 - r2)); if (s[1] < -.45) continue;
    const t = refr(d, s, 1 / n); if (!t) continue; const l = -2 * dot(t, s), e = s.map((q, i) => q + t[i] * l); if (e[1] < -.45) continue;
    const o = refr(t, e.map(q => -q), n); if (!o || o[1] >= -.02) continue;
    let k = (-1.1 - e[1]) / o[1]; const px = e[0] + o[0] * k, pz = e[2] + o[2] * k, X = (px / 8 + .5) * CS | 0, Z = (pz / 8 + .5) * CS | 0;
    if (X >= 0 && Z >= 0 && X < CS && Z < CS) g[Z * CS + X] += 1;
  }
  const cell = (8 / CS) ** 2 * L[1] / (2 / G) ** 2, b = blur(g, 1, CS); for (let i = 0; i < b.length; i++) b[i] = Math.min(b[i] / cell, 5);
  bind(4, causT); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, CS, CS, gl.RED, gl.FLOAT, b);
}

// ---------------------------------------------------------------- the time of day
const hex = s => [1, 3, 5].map(i => (parseInt(s.slice(i, i + 2), 16) / 255) ** 2.2);
//      hour  wall top   wall foot  table      disc       key light           sky light        lamps sun x  y    z    disc x, y
const DAY = [
  [6,    '#f3b48f', '#e58a80', '#f0c0ac', '#ffe3b8', [1.35, .72, .46], [.40, .36, .48], .7, -.78, .42, .30, -.20, -.19],
  [8.5,  '#a9d8ea', '#f4d9b8', '#f3e6d6', '#fff3d2', [2.15, 1.75, 1.3], [.52, .60, .74], .1, -.72, .58, .38, -.22, -.12],
  [12.5, '#5db0e2', '#b9e0f0', '#e6eef0', '#fffbe9', [2.35, 2.2, 1.95], [.55, .68, .86], 0, -.40, .80, .44, .16, -.06],
  [16.5, '#ef9179', '#db5f68', '#eeaa9a', '#ffd39a', [1.45, .74, .45], [.30, .235, .36], .85, .82, .42, .24, .235, -.135],
  [18.6, '#8c2238', '#c04a48', '#a8504e', '#f7a35c', [.55, .26, .24], [.24, .15, .23], 1, .80, .46, .28, .27, -.20],
  [21,   '#0a3a42', '#12605f', '#1f6462', '#f4e6c4', [.24, .33, .42], [.085, .15, .20], 1, .60, .66, .34, .25, -.12],
  [24,   '#072b36', '#0d4b50', '#17504f', '#fbf0d2', [.24, .33, .44], [.075, .13, .19], 1, .45, .76, .40, .23, -.09]
].map(r => r.map((v, i) => typeof v === 'string' ? hex(v) : v));
function daylight(h) {
  let i = 0; while (i < DAY.length - 2 && h > DAY[i + 1][0]) i++;
  const a = DAY[i], b = DAY[i + 1], t = sstep(0, 1, (h - a[0]) / (b[0] - a[0])), g = k => Array.isArray(a[k]) ? lerp3(a[k], b[k], t) : mix(a[k], b[k], t);
  const night = g(7), wa = g(1), wb = g(2), dim = 1 - .0 * night;
  Object.assign(common, { uWallA: wa, uWallB: wb.map(x => x * dim), uTable: g(3), uDisc: g(4).map(x => x * .92), uKey: g(5), uSky: g(6), uGnd: g(6).map((x, k) => x * .35 + g(3)[k] * .12 * (1 - night * .7)), uNight: night, uKeyDir: unit([g(8), g(9), g(10)]), uDiscDir: unit([g(11), g(12), -1]) });
}

// ---------------------------------------------------------------- fireworks
const sphere = n => Array.from({ length: n }, (_, i) => { const y = 1 - (i + .5) * 2 / n, r = Math.sqrt(1 - y * y), a = i * 2.39996; return [r * Math.cos(a), y, r * Math.sin(a)]; });
const now0 = new Date(), year = now0.getFullYear() + (now0.getMonth() > 5 ? 1 : 0);
function digits() { // sample the coming year's numerals into sparks
  const c = document.createElement('canvas'); c.width = 360; c.height = 130; const x = c.getContext('2d', { willReadFrequently: true }); x.font = '700 128px "Albert Sans", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(year, 180, 70, 350);
  const d = x.getImageData(0, 0, 360, 130).data, p = []; for (let j = 0; j < 130; j += 5) for (let i = 0; i < 360; i += 5) if (d[(j * 360 + i) * 4 + 3] > 120) p.push([(i - 180) / 180 * .55, (65 - j) / 180 * .55, 0]); return p;
}
const F3 = a => points(new Float32Array(a.flat()), 3, gl.STATIC_DRAW);
const shellMesh = [F3(Array.from({ length: 80 }, (_, i) => { const a = i / 80 * 6.283185; return [Math.cos(a), Math.sin(a) * .35, Math.sin(a) * .94]; })), F3(sphere(230)), F3(sphere(150)), F3(digits())];
const C = { red: [1, .16, .12], gold: [1, .62, .20], white: [1, .9, .75], green: [.2, 1, .42], blue: [.25, .55, 1], pink: [1, .3, .55] };
let queue = [], shells = [];
function show(t) {
  queue = []; shells = []; const cs = Object.values(C), R = Math.random;
  const add = (at, kind, x, y, z, a, b, life) => queue.push({ at: t + at, kind, o: [x, y, z], a, b, life, seed: R() * 50 });
  add(.1, 1, -.32, .36, -.12, C.gold, C.red, 2.2); add(.7, 1, .34, .42, -.15, C.green, C.white, 2.2); add(1.2, 0, 0, .50, -.2, C.pink, C.gold, 1.8);
  add(2.6, 3, 0, .43, .02, C.gold, C.pink, 6.5);
  for (let i = 0; i < 8; i++) add(5.0 + i * .55, i % 4 == 3 ? 0 : 1, (i % 2 ? 1 : -1) * mix(.28, .48, R()), mix(.02, .16, R()), mix(-.35, -.1, R()), cs[i % 6], cs[(i + 2) % 6], 2);
  for (let i = 0; i < 9; i++) add(9.4 + i * .5, [1, 1, 2, 0][i % 4], mix(-.42, .42, R()), mix(.28, .56, R()), mix(-.3, .1, R()), cs[(i * 5 + 1) % 6], cs[(i + 3) % 6], [2, 2.2, 3.4][i % 4] || 2);
  for (const [i, x] of [-.42, -.21, 0, .21, .42].entries()) add(14.6 + i * .09, 2, x, .42 + .14 * Math.cos(x * 3.4), -.1, C.gold, C.white, 4);
}
function drawFire(mirror) {
  if (!shells.length) return; gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
  use(P.fire, { uMirror: mirror });
  for (const s of shells) { const m = shellMesh[s.kind]; put('uO', [...s.o.map((x, i) => x + common.uCtr[i]), s.t]); put('uC1', [...s.a, s.life]); put('uC2', s.b); put('uKind', s.kind); gl.bindVertexArray(m.vao); gl.drawArraysInstanced(gl.POINTS, 0, m.n, s.kind > 2 ? 3 : s.kind > 1 ? 14 : 9); }
  gl.disable(gl.BLEND); gl.depthMask(true);
}

// ---------------------------------------------------------------- state and input
let hour = startAt, goal = null, yaw = -.30, spin = 0, pitch = .27, zoom = 1, shakeT = 9, ior = 1.33, wire = false, flowOn = false, keyTurn = .75, touched = false, lastShow = -99, T = 0;
const ptr = new Map(); let pinch = 0, dragV = 0, px = 0, py = 0, lx = 0, ly = 0;
canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); ptr.set(e.pointerId, [e.clientX, e.clientY]); touched = true; if (ptr.size == 2) { const [a, b] = [...ptr.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); } });
canvas.addEventListener('pointermove', e => {
  if (e.pointerType === 'mouse') { px = e.clientX / innerWidth * 2 - 1; py = e.clientY / innerHeight * 2 - 1; }
  const p = ptr.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; p[0] = e.clientX; p[1] = e.clientY;
  if (ptr.size == 2) { const [a, b] = [...ptr.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); zoom = clamp(zoom * pinch / d, .5, 1.25); pinch = d; return; }
  dragV += dx * 5.2 / Math.min(innerWidth, innerHeight * 1.2); pitch = clamp(pitch + dy * .0045, .03, .95);
});
for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, e => ptr.delete(e.pointerId));
canvas.addEventListener('wheel', e => { e.preventDefault(); zoom = clamp(zoom * Math.exp(e.deltaY * .0012), .5, 1.25); }, { passive: false });
const shake = () => { if (shakeT > 1.5) { shakeT = 0; host('shake'); } touched = true; };
canvas.addEventListener('dblclick', shake);
canvas.addEventListener('keydown', e => { const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (k) { spin += k[0] * 1.1; pitch = clamp(pitch + k[1] * .08, .03, .95); touched = true; e.preventDefault(); } else if (e.key === ' ') { shake(); e.preventDefault(); } });
$('shake').onclick = shake;
const box_ = $('music'); box_.onclick = () => { if (music.on) music.stop(); else { host('music'); music.start(() => { box_.setAttribute('aria-pressed', false); box_.textContent = 'Wind music box'; }); box_.setAttribute('aria-pressed', true); box_.textContent = 'Stop music box'; } };
const clock = () => { const m = Math.round(hour * 12) * 5 % 1440; $('clock').textContent = String(m / 60 | 0).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); $('time').setAttribute('aria-valuetext', $('clock').textContent); document.documentElement.classList.toggle('night', hour > 17.6); };
$('time').oninput = e => { goal = null; const h = +e.target.value; if (h >= 24 && hour < 24) { show(T + .3); lastShow = T; } hour = h; clock(); };
$('midnight').onclick = () => { goal = 24; lastShow = -99; if (calm.matches) hour = 23.9; };
$('look').onclick = () => { const p = $('panel'); p.hidden = !p.hidden; $('look').setAttribute('aria-expanded', !p.hidden); };
addEventListener('keydown', e => { if (e.key !== 'Escape') return; if ($('panel').hidden) host('close'); else { $('look').click(); $('look').focus(); } });
$('ior').oninput = e => { ior = +e.target.value; $('iorv').textContent = (ior < 1.005 ? 'Empty, ' : Math.abs(ior - 1.33) < .006 ? 'Water, ' : Math.abs(ior - 1.47) < .006 ? 'Glycerine, ' : '') + ior.toFixed(2); };
$('flow').onchange = e => flowOn = e.target.checked; $('wire').onchange = e => wire = e.target.checked;
$('time').value = hour; clock();

// ---------------------------------------------------------------- sizes and buffers
const samples = Math.min(4, ...[gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES)?.[0] ?? 0]);
let scale = 1, W = 0, Hh = 0, ms, resolve, refl, chain = [];
function resize() {
  const d = Math.min(devicePixelRatio || 1, 2) * scale, w = Math.max(2, Math.round(innerWidth * d)), h = Math.max(2, Math.round(innerHeight * d)); if (w === W && h === Hh) return;
  W = canvas.width = w; Hh = canvas.height = h;
  if (ms) { gl.deleteFramebuffer(ms.f); ms.r.forEach(r => gl.deleteRenderbuffer(r)); resolve.free(); refl.free(); chain.forEach(c => c.free()); }
  resolve = target(w, h); refl = target(w >> 1, h >> 1, true); chain = []; for (let i = 0, a = w >> 1, b = h >> 1; i < 6 && b > 8 && a > 8; i++, a >>= 1, b >>= 1) chain.push(target(a, b));
  ms = { f: gl.createFramebuffer(), r: [] }; gl.bindFramebuffer(gl.FRAMEBUFFER, ms.f);
  for (const [fmt, at] of [[gl.RGBA16F, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]]) { const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, fmt, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, r); ms.r.push(r); }
}

// ---------------------------------------------------------------- things that move by themselves
const along = (path, s) => { s = clamp(s, 0, .9999) * (path.length - 1); const i = s | 0, f = s - i, a = path[i], b = path[i + 1], p = path[Math.max(0, i - 1)], q = path[Math.min(path.length - 1, i + 2)]; const dx = mix(b[0] - p[0], q[0] - a[0], f), dz = mix(b[1] - p[1], q[1] - a[1], f), l = Math.hypot(dx, dz) || 1; return [mix(a[0], b[0], f), mix(a[1], b[1], f), dx / l, dz / l]; };
const heading = (p, y) => new Float32Array([p[2], 0, p[3], 0, 0, 1, 0, 0, -p[3], 0, p[2], 0, p[0], y, p[1], 1]);
function movers(t) {
  const m = [], u = (t / 34 + .18) % 1, s = .5 - .5 * Math.cos(sstep(.04, .96, u < .5 ? u * 2 : 2 - u * 2) * Math.PI);
  for (const o of [.075, .147]) m.push([M.tram, heading(along(B.tramPath, .02 + s * .80 + o), .002)]);
  const b = (t / 90 + .30) % 1, bp = along(B.boatPath, b), sink_ = .02 * (sstep(.03, 0, b) + sstep(.97, 1, b)); m.push([M.boat, heading(bp, WATER - .002 - sink_ + .0008 * Math.sin(t * 1.3))]);
  const w = wheel, a = t * .10, Ry = rotM(1, w.ry); m.push([M.spokes, place(mul3(Ry, rotM(2, a)), w.x, w.y, w.z)]);
  for (let i = 0; i < 9; i++) { const q = a + i / 9 * 6.283185, X = -Math.sin(q) * w.r; m.push([M.cabin, place(Ry, w.x + Math.cos(w.ry) * X, w.y + Math.cos(q) * w.r, w.z - Math.sin(w.ry) * X)]); }
  return m;
}
const drawCity = list => { put('uModel', I4); draw(M.city); for (const [m, x] of list) { put('uModel', x); draw(m); } };

// ---------------------------------------------------------------- one frame
let last = 0, Rprev = null, om = [0, 0, 0], alS = [0, 0, 0], vel = [0, 0, 0], posP = [0, 0, 0], frame = 0, slow = 0, seen = 0;
function step(ms_) {
  requestAnimationFrame(step);
  const raw = (ms_ - last) / 1000; last = ms_; if (!(raw > 0)) return; const dt = Math.min(raw, 1 / 30); T += dt; frame++;
  // drop resolution if the machine can't keep up
  if (raw < .5 && !window.fixedScale) { slow = slow * .95 + raw * .05; if (++seen > 60 && slow > .027 && scale > .45) { scale *= .82; seen = 0; slow = .016; } }
  resize();
  if (goal !== null) { hour += clamp(goal - hour, -1, 1) * (1 - Math.exp(-dt * 2.6)) + Math.sign(goal - hour) * dt * .3; if (Math.abs(goal - hour) < .05 || hour > goal) { hour = goal; goal = null; if (T - lastShow > 5) { show(T); lastShow = T; } } $('time').value = hour; clock(); }

  // how the glass moves
  if (ptr.size) { const want = clamp(dragV / dt, -14, 14); spin += (want - spin) * .35; dragV -= spin * dt; } else { dragV = 0; const rest = music.on ? .32 * music.speed : touched || calm.matches ? 0 : .10 * Math.cos(T * .16); spin += (rest - spin) * (1 - Math.exp(-dt * 1.1)); }
  yaw += spin * dt; keyTurn += dt * 1.6 * music.speed;
  shakeT += dt; const q = clamp(shakeT / 1.9, 0, 1), e = calm.matches ? 0 : Math.sin(q * Math.PI) ** 1.4, sT = shakeT;
  const ctr = [.13 * Math.sin(sT * 17) * e, .30 * e + .05 * Math.sin(sT * 23) * e, .05 * Math.sin(sT * 13) * e];
  const Rot = mul3(mul3(rotM(2, .42 * Math.sin(sT * 14.5) * e), rotM(0, .30 * Math.sin(sT * 11.3 + .6) * e)), rotM(1, yaw + .55 * Math.sin(sT * 8.7) * e));
  let al = [0, 0, 0], g = [0, -1, 0];
  if (Rprev) { // angular velocity in the globe's own frame, from the change in orientation
    const d = mul3([Rprev[0], Rprev[3], Rprev[6], Rprev[1], Rprev[4], Rprev[7], Rprev[2], Rprev[5], Rprev[8]], Rot), o2 = [d[5] - d[7], d[6] - d[2], d[1] - d[3]].map(x => x / (2 * dt));
    al = o2.map((x, i) => clamp((x - om[i]) / dt, -90, 90)); om = o2;
    const v2 = ctr.map((x, i) => (x - posP[i]) / dt), a = v2.map((x, i) => clamp((x - vel[i]) / dt, -120, 120)); vel = v2; g = tmul(Rot, [-a[0] * .02, -1 - a[1] * .02, -a[2] * .02]);
  }
  Rprev = Rot; posP = ctr;
  const stir = q < 1 && shakeT < 1.9 ? Math.max(e, calm.matches ? .9 : 0) : 0;
  alS = alS.map((x, i) => x + al[i] * .5); if (frame & 1) { sea.flow(dt * 2, om, alS, g); alS = [0, 0, 0]; } sea.snow(dt, g, stir, T); if (frame % 4 == 1) settleMap(frame < 8 ? 1 : .22);
  if (frame % 20 == 0 && !$('panel').hidden) { $('nAir').textContent = sea.air.toLocaleString('en'); $('nRest').textContent = (sea.count - sea.air).toLocaleString('en'); }

  // fireworks light the city
  for (const s of queue.filter(s => s.at <= T)) { shells.push({ ...s, t: 0 }); if (music.on) music.boom(s.kind == 3 ? .5 : 1); } queue = queue.filter(s => s.at > T);
  shells.forEach(s => s.t = T - s.at); shells = shells.filter(s => s.t < s.life + .8);
  const flash = s => s.kind == 3 ? .45 * sstep(0, .3, s.t) * sstep(s.life, s.life * .6, s.t) : 1.5 * Math.exp(-s.t * 2.1) * sstep(0, .06, s.t);
  const top3 = shells.map(s => [flash(s), s]).sort((a, b) => b[0] - a[0]).slice(0, 3), fp = new Float32Array(9), fc = new Float32Array(9);
  top3.forEach(([f, s], i) => { for (let k = 0; k < 3; k++) { fp[i * 3 + k] = s.o[k] + ctr[k]; fc[i * 3 + k] = s.a[k] * f; } });

  // camera
  lx += (px - lx) * (1 - Math.exp(-dt * 3)); ly += (py - ly) * (1 - Math.exp(-dt * 3)); const asp = W / Hh, fov = .52, k = Math.tan(fov / 2), par = calm.matches ? 0 : 1;
  const D = Math.max(1.60 / k, 1.24 / asp / k) * zoom, el = pitch - ly * .025 * par, az = lx * .06 * par, tgt = [0, (asp < .8 ? -.04 : -.23) * Math.min(1, zoom + .1) + (1 - Math.min(zoom, 1)) * -.1, 0];
  const cam = [tgt[0] + D * Math.sin(az) * Math.cos(el), tgt[1] + D * Math.sin(el), tgt[2] + D * Math.cos(az) * Math.cos(el)], VP = mul(persp(fov, asp, .5, 30), view(cam, tgt));
  daylight(hour); caustic(common.uKeyDir, ior);
  const Ld = common.uKeyDir, shVP = mul(ortho(1.0, .5, 5), view(ctr.map((x, i) => x + Ld[i] * 2.5), ctr));
  Object.assign(common, { uVP: VP, uCam: cam, uCtr: ctr, uRot: Rot, uIor: Math.max(ior, 1.0001), uTime: T, uFwPos: fp, uFwCol: fc, uHop: e, uShVP: shVP, uPx: Hh / k * .5 * 2, uRes: [W, Hh], uMirror: 0, uWire: wire, uShadowPass: 0 });
  const list = movers(calm.matches ? 9 : T);

  gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL);
  // 1 shadows
  bind(0, null); gl.bindFramebuffer(gl.FRAMEBUFFER, shF); gl.viewport(0, 0, SH, SH); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2); use(P.city, { uShadowPass: 1 }); drawCity(list); gl.disable(gl.POLYGON_OFFSET_FILL); bind(0, shT);
  // 2 the city upside down, for the river to reflect
  bind(3, null); gl.bindFramebuffer(gl.FRAMEBUFFER, refl.f); gl.viewport(0, 0, refl.w, refl.h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); use(P.city, { uMirror: 1, uWire: 0 }); drawCity(list); drawFire(1); bind(3, refl.t);
  // 3 the picture
  gl.bindFramebuffer(gl.FRAMEBUFFER, ms.f); gl.viewport(0, 0, W, Hh); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(empty); use(P.bg, { uInv: inverse(VP) }); gl.drawArrays(gl.TRIANGLES, 0, 3);
  use(P.glass, { uBack: 1 }); gl.drawArrays(gl.TRIANGLES, 0, 128 * 64 * 6); gl.enable(gl.DEPTH_TEST);
  use(P.city); drawCity(list); use(P.water); put('uModel', place(I3, 0, WATER, 0)); draw(M.water);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
  gl.bindBuffer(gl.ARRAY_BUFFER, flakeMesh.b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, sea.flakes); use(P.snow); draw(flakeMesh, gl.POINTS);
  if (flowOn) { gl.bindBuffer(gl.ARRAY_BUFFER, flowMesh.b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, sea.streaks()); use(P.flow); draw(flowMesh, gl.LINES); }
  drawFire(0);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(true); gl.depthFunc(gl.ALWAYS); gl.bindVertexArray(empty); use(P.glass, { uBack: 0 }); gl.drawArrays(gl.TRIANGLES, 0, 128 * 64 * 6); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND);
  use(P.base, { uModel: I4 }); draw(M.base);
  { const A = 1.02, r = 1.075, s = Math.sin(A), c = Math.cos(A), X = [c, 0, -s], Z = [s, 0, c], tc = Math.cos(keyTurn), ts = Math.sin(keyTurn); // the key turns about the line it sticks out along
    const a1 = X.map((x, i) => x * tc + (i == 1 ? 1 : 0) * ts), a2 = X.map((x, i) => -x * ts + (i == 1 ? 1 : 0) * tc); put('uModel', place([...a1, ...Z, ...a2], s * r, -.82, c * r)); draw(M.key); }
  // 4 resolve, glow, finish
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, ms.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, resolve.f); gl.blitFramebuffer(0, 0, W, Hh, 0, 0, W, Hh, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(empty); let src = resolve;
  use(P.down); chain.forEach((c, i) => { bind(6, src.t); gl.bindFramebuffer(gl.FRAMEBUFFER, c.f); gl.viewport(0, 0, c.w, c.h); put('uPxl', [1 / src.w, 1 / src.h]); put('uFirst', +(i == 0)); gl.drawArrays(gl.TRIANGLES, 0, 3); src = c; });
  use(P.up); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); for (let i = chain.length - 1; i > 0; i--) { const c = chain[i - 1]; bind(6, chain[i].t); gl.bindFramebuffer(gl.FRAMEBUFFER, c.f); gl.viewport(0, 0, c.w, c.h); put('uPxl', [1 / chain[i].w, 1 / chain[i].h]); gl.drawArrays(gl.TRIANGLES, 0, 3); } gl.disable(gl.BLEND);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, Hh); bind(6, resolve.t); bind(7, chain[0].t); use(P.post); gl.drawArrays(gl.TRIANGLES, 0, 3); bind(6, null); bind(7, null);
}
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); $('fail').textContent = 'The graphics card reset. Reload the page to bring the globe back.'; $('fail').hidden = false; });
requestAnimationFrame(step);
if (parent !== window) canvas.focus({ preventScroll: true });
}
}
