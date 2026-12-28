// The liquid and the snow. Velocities live on an N³ grid fixed to the glass, so turning the globe
// appears as the Euler and Coriolis forces that a rotating observer feels.
function makeWater(H, count) {
  const N = 24, h = 2 / N, S = N * N * N, F = () => new Float32Array(S);
  let u = F(), v = F(), w = F(), u2 = F(), v2 = F(), w2 = F();
  const p = F(), div = F(), load = F(), cx = F(), cy = F(), cz = F(), cm = F(), solid = new Uint8Array(S);
  const at = (i, j, k) => i + N * (j + N * k), pos = i => (i + .5) * h - 1;
  for (let k = 0; k < N; k++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = pos(i), y = pos(j), z = pos(k);
    solid[at(i, j, k)] = Math.min(i, j, k) < 1 || Math.max(i, j, k) > N - 2 || x * x + y * y + z * z > .97 || y < GROUND + H[cellOf(z) * MAP + cellOf(x)] ? 1 : 0;
  }
  const live = []; for (let i = 0; i < S; i++) if (!solid[i]) live.push(i);
  const cells = Int32Array.from(live), X = F(), Y = F(), Z = F();
  for (const c of cells) { X[c] = pos(c % N); Y[c] = pos((c / N | 0) % N); Z[c] = pos(c / N / N | 0); }
  const got = [0, 0, 0];
  function sample(x, y, z, a, b, c) { // trilinear, x y z in -1..1
    x = clamp((x + 1) / h - .5, 0, N - 1.001); y = clamp((y + 1) / h - .5, 0, N - 1.001); z = clamp((z + 1) / h - .5, 0, N - 1.001);
    const i = x | 0, j = y | 0, k = z | 0, fx = x - i, fy = y - j, fz = z - k, o = i + N * (j + N * k), n2 = N * N;
    const w0 = (1 - fx) * (1 - fy) * (1 - fz), w1 = fx * (1 - fy) * (1 - fz), w2_ = (1 - fx) * fy * (1 - fz), w3 = fx * fy * (1 - fz), w4 = (1 - fx) * (1 - fy) * fz, w5 = fx * (1 - fy) * fz, w6 = (1 - fx) * fy * fz, w7 = fx * fy * fz;
    const f = q => q[o] * w0 + q[o + 1] * w1 + q[o + N] * w2_ + q[o + N + 1] * w3 + q[o + n2] * w4 + q[o + n2 + 1] * w5 + q[o + n2 + N] * w6 + q[o + n2 + N + 1] * w7;
    got[0] = f(a); got[1] = f(b); got[2] = f(c);
  }
  const n2 = N * N;
  // om, al: angular velocity and acceleration of the glass; g: unit "down", all in the globe's own frame
  function flow(dt, om, al, g) {
    const conf = .10;
    for (const c of cells) { // curl, for vorticity confinement
      cx[c] = (w[c + N] - w[c - N] - v[c + n2] + v[c - n2]) / (2 * h); cy[c] = (u[c + n2] - u[c - n2] - w[c + 1] + w[c - 1]) / (2 * h); cz[c] = (v[c + 1] - v[c - 1] - u[c + N] + u[c - N]) / (2 * h);
      cm[c] = Math.hypot(cx[c], cy[c], cz[c]);
    }
    for (const c of cells) {
      const x = X[c], y = Y[c], z = Z[c], U = u[c], V = v[c], W = w[c];
      let nx = cm[c + 1] - cm[c - 1], ny = cm[c + N] - cm[c - N], nz = cm[c + n2] - cm[c - n2]; const l = Math.hypot(nx, ny, nz) + 1e-4; nx /= l; ny /= l; nz /= l;
      const k = conf * h, f = load[c] * .005;
      u[c] = U + dt * (-(al[1] * z - al[2] * y) - 2 * (om[1] * W - om[2] * V) + k * (ny * cz[c] - nz * cy[c]) * 6 + g[0] * f);
      v[c] = V + dt * (-(al[2] * x - al[0] * z) - 2 * (om[2] * U - om[0] * W) + k * (nz * cx[c] - nx * cz[c]) * 6 + g[1] * f);
      w[c] = W + dt * (-(al[0] * y - al[1] * x) - 2 * (om[0] * V - om[1] * U) + k * (nx * cy[c] - ny * cx[c]) * 6 + g[2] * f);
    }
    const damp = Math.exp(-dt * .16);
    for (const c of cells) {
      sample(X[c] - u[c] * dt, Y[c] - v[c] * dt, Z[c] - w[c] * dt, u, v, w);
      u2[c] = clamp(got[0] * damp, -4, 4); v2[c] = clamp(got[1] * damp, -4, 4); w2[c] = clamp(got[2] * damp, -4, 4);
    }
    [u, u2] = [u2, u];[v, v2] = [v2, v];[w, w2] = [w2, w];
    for (const c of cells) div[c] = -.5 * (u[c + 1] - u[c - 1] + v[c + N] - v[c - N] + w[c + n2] - w[c - n2]);
    for (let it = 0; it < 14; it++) for (const c of cells) { // pressure, walls let nothing through
      const q = p[c];
      const s = (solid[c + 1] ? q : p[c + 1]) + (solid[c - 1] ? q : p[c - 1]) + (solid[c + N] ? q : p[c + N]) + (solid[c - N] ? q : p[c - N]) + (solid[c + n2] ? q : p[c + n2]) + (solid[c - n2] ? q : p[c - n2]);
      p[c] = q + 1.5 * ((s + div[c]) / 6 - q);
    }
    for (const c of cells) {
      const q = p[c];
      u[c] -= .5 * ((solid[c + 1] ? q : p[c + 1]) - (solid[c - 1] ? q : p[c - 1]));
      v[c] -= .5 * ((solid[c + N] ? q : p[c + N]) - (solid[c - N] ? q : p[c - N]));
      w[c] -= .5 * ((solid[c + n2] ? q : p[c + n2]) - (solid[c - n2] ? q : p[c - n2]));
    }
  }

  // --- snow: xyz + size for each flake
  const flakes = new Float32Array(count * 4), sink = new Float32Array(count), rest = new Uint8Array(count), acc = new Float32Array(MAP * MAP);
  const top = (x, z) => GROUND + H[cellOf(z) * MAP + cellOf(x)];
  for (let i = 0; i < count; i++) {
    let x, y, z; do { x = Math.random() * 2 - 1; y = Math.random() * 2 - 1; z = Math.random() * 2 - 1; } while (x * x + y * y + z * z > .9 || y < top(x, z) + .01 || bank(x, z) < .01 && y < GROUND + .2);
    const o = i * 4, s = Math.random(); flakes[o + 3] = .0028 + .0042 * s * s; sink[i] = .016 + .034 * s + .012 * Math.random();
    if (i % 100 < 50 && Math.hypot(x, z) < .88) { y = top(x, z) + .002; rest[i] = bank(x, z) > 0 ? 1 : 0; }
    flakes[o] = x; flakes[o + 1] = y; flakes[o + 2] = z;
  }
  let air = 0;
  function snow(dt, g, stir, t) {
    load.fill(0); acc.fill(0); air = 0;
    for (let i = 0; i < count; i++) {
      const o = i * 4; let x = flakes[o], y = flakes[o + 1], z = flakes[o + 2];
      if (rest[i]) {
        sample(x, y + .05, z, u, v, w);
        const s = Math.hypot(got[0], got[1], got[2]);
        if (Math.random() < stir * dt * 9 || s > .42 && Math.random() < dt * 5) { rest[i] = 0; y += .012; }
        else { acc[cellOf(z) * MAP + cellOf(x)]++; continue; }
      }
      air++;
      sample(x, y, z, u, v, w);
      const f = sink[i], wob = f * .5, a = i * 1.7 + t * (1.2 + f * 9);
      const vx = got[0] + g[0] * f + Math.sin(a) * wob, vy = got[1] + g[1] * f, vz = got[2] + g[2] * f + Math.cos(a * .83) * wob;
      let X1 = x + vx * dt, Y1 = y + vy * dt, Z1 = z + vz * dt;
      const r = Math.hypot(X1, Y1, Z1); if (r > .965) { const q = .965 / r; X1 *= q; Y1 *= q; Z1 *= q; }
      const T = top(X1, Z1);
      if (Y1 < T + .002) {
        if (y < T - .015) { X1 = x; Z1 = z; Y1 = Math.max(Y1, top(x, z) + .002); } // met a wall: slide down it
        else {
          Y1 = T + .002;
          const b = bank(X1, Z1);
          if (b < .004 && T < GROUND) { // the river is slick: flakes slip to the bank
            const e = .01, gx = bank(X1 + e, Z1) - b, gz = bank(X1, Z1 + e) - b; X1 += gx / e * dt * .22; Z1 += gz / e * dt * .22;
          } else if (stir < .05 && vx * vx + vz * vz < .010) rest[i] = 1;
        }
      }
      flakes[o] = X1; flakes[o + 1] = Y1; flakes[o + 2] = Z1;
      const c = at(clamp((X1 + 1) / h | 0, 0, N - 1), clamp((Y1 + 1) / h | 0, 0, N - 1), clamp((Z1 + 1) / h | 0, 0, N - 1)); load[c]++;
    }
  }
  const seeds = Array.from({ length: 2600 }, () => { let a; do a = [Math.random() * 2 - 1, Math.random() * 1.4 - .4, Math.random() * 2 - 1]; while (len(a) > .92 || a[1] < top(a[0], a[2])); return a; });
  const lines = new Float32Array(seeds.length * 2 * 4);
  function streaks() { // short lines along the current, for "Show currents"
    seeds.forEach((s, i) => {
      sample(s[0], s[1], s[2], u, v, w);
      const m = Math.hypot(...got), k = .5 * Math.min(.3, .13 / (m + .02)), o = i * 8;
      for (const e of [0, 1]) { const q = e ? k : -k; for (let a = 0; a < 3; a++) lines[o + e * 4 + a] = s[a] + got[a] * q; lines[o + e * 4 + 3] = m * (e ? 1 : .25); }
    });
    return lines;
  }
  return { flow, snow, streaks, flakes, acc, count, get air() { return air; } };
}
