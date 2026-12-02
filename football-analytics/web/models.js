/* Matchday Lab · the footlab models, ported to the browser so every step computes live. */
(function () {
  const M = (window.M = {});

  // ------------------------------------------------------------------ geometry (StatsBomb 120 x 80)
  M.dist = (x, y) => Math.hypot(120 - x, 40 - y);
  M.angle = (x, y) => {
    const a = Math.abs(Math.atan2(44 - y, 120 - x) - Math.atan2(36 - y, 120 - x));
    return a > Math.PI ? 2 * Math.PI - a : a;
  };
  M.inBox = (x, y) => x >= 102 && y >= 18 && y <= 62;
  M.inTri = (px, py, ax, ay, bx, by, cx, cy) => {
    const s = (x1, y1, x2, y2, x3, y3) => (x1 - x3) * (y2 - y3) - (x2 - x3) * (y1 - y3);
    const d1 = s(px, py, ax, ay, bx, by), d2 = s(px, py, bx, by, cx, cy), d3 = s(px, py, cx, cy, ax, ay);
    const neg = d1 < 0 || d2 < 0 || d3 < 0, pos = d1 > 0 || d2 > 0 || d3 > 0;
    return !(neg && pos);
  };
  M.inCone = (px, py, sx, sy) => M.inTri(px, py, sx, sy, 120, 36, 120, 44);
  const sig = (z) => 1 / (1 + Math.exp(-z));

  // ------------------------------------------------------------------ xG
  M.xgGeo = (m, x, y, head) => {
    const d = M.dist(x, y), a = M.angle(x, y), c = m.coef;
    return sig(m.intercept + c.distance * d + c.angle * a + c.is_head * (head ? 1 : 0) + c.log_distance * Math.log(d + 1));
  };
  /** Freeze-frame features for a shot at (sx,sy) given opponents [{x,y,gk}]. */
  M.ffFeatures = (sx, sy, opps) => {
    const field = opps.filter((o) => !o.gk), gk = opps.find((o) => o.gk);
    const nCone = field.filter((o) => M.inCone(o.x, o.y, sx, sy)).length;
    const nearest = field.length ? Math.min(...field.map((o) => Math.hypot(o.x - sx, o.y - sy))) : 40;
    let gkIn = 0, gkLine = 15;
    if (gk) {
      gkIn = M.inCone(gk.x, gk.y, sx, sy) ? 1 : 0;
      const vx = 120 - sx, vy = 40 - sy;
      gkLine = Math.abs(vx * (sy - gk.y) - (sx - gk.x) * vy) / (Math.hypot(vx, vy) + 1e-9);
    }
    return { nCone, nearest, gkIn, gkLine };
  };
  M.xgFF = (m, x, y, head, f) => {
    const d = M.dist(x, y), a = M.angle(x, y), c = m.coef;
    return sig(m.intercept + c.distance * d + c.angle * a + c.log_distance * Math.log(d + 1) + c.is_head * (head ? 1 : 0) +
      c.ff_n_def_cone * f.nCone + c.ff_gk_in_cone * f.gkIn + c.ff_gk_dist_line * Math.min(15, f.gkLine) +
      c.ff_nearest_def * Math.min(15, f.nearest));
  };

  // ------------------------------------------------------------------ progressive
  M.progressive = (x, y, ex, ey) => {
    const d0 = M.dist(x, y), d1 = M.dist(ex, ey);
    const gain = d1 <= 0.75 * d0 && ex >= 60;
    const entry = !M.inBox(x, y) && M.inBox(ex, ey);
    return { d0, d1, gain, entry, ok: gain || entry };
  };

  // ------------------------------------------------------------------ xT
  M.xt = (L5) => {
    const n = L5.nx * L5.ny;
    const rows = Array.from({ length: n }, () => []);
    for (const [i, j, v] of L5.T) rows[i].push([j, v]);
    const iterate = (k) => {
      let xt = new Float64Array(n);
      for (let it = 0; it < k; it++) {
        const nxt = new Float64Array(n);
        for (let i = 0; i < n; i++) {
          let acc = 0;
          for (const [j, v] of rows[i]) acc += v * xt[j];
          nxt[i] = L5.s[i] * L5.g[i] + L5.m[i] * acc;
        }
        xt = nxt;
      }
      return xt;
    };
    const zone = (x, y) => {
      const cx = Math.min(L5.nx - 1, Math.max(0, Math.floor((x / 120) * L5.nx)));
      const cy = Math.min(L5.ny - 1, Math.max(0, Math.floor((y / 80) * L5.ny)));
      return cy * L5.nx + cx;
    };
    return { n, rows, iterate, zone, grid: L5.grid, value: (x, y) => L5.grid[zone(x, y)] };
  };

  // ------------------------------------------------------------------ stats helpers
  M.mean = (a) => a.reduce((s, v) => s + v, 0) / (a.length || 1);
  M.std = (a) => { const m = M.mean(a); return Math.sqrt(M.mean(a.map((v) => (v - m) ** 2))) || 1; };
  M.pctRank = (vals, v) => {
    // pandas rank(pct=True) with average ties
    let lt = 0, eq = 0;
    for (const x of vals) { if (x < v) lt++; else if (x === v) eq++; }
    return ((lt + (eq + 1) / 2) / vals.length) * 100;
  };
  M.cosine = (a, b) => {
    let d = 0, na = 0, nb = 0;
    for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; na += a[i] ** 2; nb += b[i] ** 2; }
    return d / (Math.sqrt(na * nb) || 1);
  };
  M.standardize = (rows) => {
    const k = rows[0].length;
    const mu = [], sd = [];
    for (let j = 0; j < k; j++) { const col = rows.map((r) => r[j]); mu.push(M.mean(col)); sd.push(M.std(col)); }
    return { Z: rows.map((r) => r.map((v, j) => (v - mu[j]) / sd[j])), mu, sd };
  };
  /** k-means with deterministic k-means++ seeding */
  M.kmeans = (Z, k, seed = 7, iters = 60) => {
    let s = seed;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const d2 = (a, b) => a.reduce((t, v, i) => t + (v - b[i]) ** 2, 0);
    const C = [Z[Math.floor(rnd() * Z.length)].slice()];
    while (C.length < k) {
      const ds = Z.map((z) => Math.min(...C.map((c) => d2(z, c))));
      const tot = ds.reduce((a, b) => a + b, 0);
      let r = rnd() * tot, i = 0;
      while (r > ds[i] && i < ds.length - 1) { r -= ds[i]; i++; }
      C.push(Z[i].slice());
    }
    let lab = new Array(Z.length).fill(0);
    for (let it = 0; it < iters; it++) {
      const nl = Z.map((z) => { let b = 0, bd = Infinity; C.forEach((c, j) => { const d = d2(z, c); if (d < bd) { bd = d; b = j; } }); return b; });
      const same = nl.every((v, i) => v === lab[i]);
      lab = nl;
      for (let j = 0; j < k; j++) {
        const mem = Z.filter((_, i) => lab[i] === j);
        if (mem.length) C[j] = mem[0].map((_, f) => M.mean(mem.map((m) => m[f])));
      }
      if (same && it > 0) break;
    }
    return { labels: lab, centers: C };
  };
  /** Top-2 principal components via power iteration on the covariance matrix. */
  M.pca2 = (Z) => {
    const k = Z[0].length, n = Z.length;
    const cov = Array.from({ length: k }, (_, i) => Array.from({ length: k }, (_, j) => Z.reduce((s, z) => s + z[i] * z[j], 0) / n));
    const comps = [];
    let A = cov.map((r) => r.slice());
    for (let c = 0; c < 2; c++) {
      let v = Array.from({ length: k }, (_, i) => 1 / Math.sqrt(k) + i * 1e-3);
      for (let it = 0; it < 200; it++) {
        const w = A.map((r) => r.reduce((s, a, j) => s + a * v[j], 0));
        const nrm = Math.hypot(...w) || 1;
        v = w.map((x) => x / nrm);
      }
      const lam = v.reduce((s, vi, i) => s + vi * A[i].reduce((t, a, j) => t + a * v[j], 0), 0);
      comps.push({ v, lam });
      A = A.map((r, i) => r.map((a, j) => a - lam * v[i] * v[j]));
    }
    const total = cov.reduce((s, r, i) => s + r[i], 0);
    return { xy: Z.map((z) => comps.map((c) => z.reduce((s, x, i) => s + x * c.v[i], 0))), comps, ratio: comps.map((c) => c.lam / total) };
  };

  // ------------------------------------------------------------------ finishing (gamma-poisson)
  const lgamma = (z) => {
    const g = 7, c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
      12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
    if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - lgamma(1 - z);
    z -= 1;
    let x = c[0];
    for (let i = 1; i < g + 2; i++) x += c[i] / (z + i);
    const t = z + g + 0.5;
    return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
  };
  M.gammaPdf = (x, a, b) => (x <= 0 ? 0 : Math.exp(a * Math.log(b) - lgamma(a) + (a - 1) * Math.log(x) - b * x));
  M.posterior = (goals, xg, mean, sd) => {
    const a0 = (mean / sd) ** 2, b0 = mean / sd ** 2;
    const a = a0 + goals, b = b0 + xg;
    // numeric 90% interval
    const xs = [], step = 0.002;
    let cdf = 0, lo = null, hi = null;
    for (let x = step; x < 4; x += step) {
      cdf += M.gammaPdf(x, a, b) * step;
      if (lo == null && cdf >= 0.05) lo = x;
      if (hi == null && cdf >= 0.95) hi = x;
      xs.push(x);
    }
    let above = 0;
    for (let x = mean; x < 4; x += step) above += M.gammaPdf(x, a, b) * step;
    return { a, b, a0, b0, mean: a / b, lo, hi, above };
  };

  // ------------------------------------------------------------------ tracking: space control (metres, 106 x 68)
  M.PC = { vmax: 5, react: 0.7, sigma: 0.45, lambda: 4.3, gkFactor: 3, ball: 15, dt: 0.04, maxT: 10 };
  M.tti = (p, tx, ty, prm) => {
    const rx = p.x + (p.vx || 0) * prm.react, ry = p.y + (p.vy || 0) * prm.react;
    return prm.react + Math.hypot(tx - rx, ty - ry) / prm.vmax;
  };
  /** players: [{x,y,vx,vy,home:boolean,gk:boolean}], returns Float32Array (ny*nx) of P(home controls). */
  M.control = (players, ball, mode, prm, nx = 48, ny = 31) => {
    const out = new Float32Array(nx * ny);
    const H = players.filter((p) => p.home), A = players.filter((p) => !p.home);
    const k = Math.PI / Math.sqrt(3) / prm.sigma;
    const ttc = 3 * Math.log(10) * (Math.sqrt(3) * prm.sigma / Math.PI + 1 / prm.lambda);
    for (let j = 0; j < ny; j++) {
      const ty = ((j + 0.5) / ny) * 68;
      for (let i = 0; i < nx; i++) {
        const tx = ((i + 0.5) / nx) * 106;
        let v;
        if (mode === "voronoi") {
          const dh = Math.min(...H.map((p) => Math.hypot(p.x - tx, p.y - ty)));
          const da = Math.min(...A.map((p) => Math.hypot(p.x - tx, p.y - ty)));
          v = dh < da ? 1 : 0;
        } else {
          const th = H.map((p) => M.tti(p, tx, ty, prm)), ta = A.map((p) => M.tti(p, tx, ty, prm));
          const mh = Math.min(...th), ma = Math.min(...ta);
          if (mode === "tti") v = mh < ma ? 1 : 0;
          else {
            const bt = ball && ball.x != null ? Math.hypot(tx - ball.x, ty - ball.y) / prm.ball : 0;
            if (ma - Math.max(bt, mh) >= ttc) v = 1;
            else if (mh - Math.max(bt, ma) >= ttc) v = 0;
            else {
              const rh = [], ra = [];
              H.forEach((p, q) => { if (th[q] - mh < ttc) rh.push([th[q], prm.lambda]); });
              A.forEach((p, q) => { if (ta[q] - ma < ttc) ra.push([ta[q], p.gk ? prm.lambda * prm.gkFactor : prm.lambda]); });
              let ph = 0, pa = 0;
              for (let t = bt - prm.dt; t < bt + prm.maxT; t += prm.dt) {
                const rem = 1 - ph - pa;
                if (rem < 0.01) break;
                let dh = 0, da = 0;
                for (const [tt, lam] of rh) dh += rem * lam / (1 + Math.exp(-k * (t - tt)));
                for (const [tt, lam] of ra) da += rem * lam / (1 + Math.exp(-k * (t - tt)));
                ph += Math.max(0, dh) * prm.dt; pa += Math.max(0, da) * prm.dt;
              }
              v = ph + pa > 0 ? ph / (ph + pa) : 0.5;
            }
          }
        }
        out[j * nx + i] = v;
      }
    }
    return out;
  };
})();
