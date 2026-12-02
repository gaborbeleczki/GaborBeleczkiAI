/* Matchday Lab · Workshops: build-your-own steps inserted before each level's quiz (L2, L3, L4). */
(function () {
  const { h, esc, fmt } = K;
  const LIME = "#c8ff2e", CORAL = "#f2602f", GOLD = "#ffd23f", BLUE = "#2f9ae8", CHALK = "#eef4ea";
  const D = () => window.DATA;
  const insert = (li, step) => {
    const L = window.LEVELS[li];
    const qi = L.steps.findIndex((s) => s.id === "quiz");
    L.steps.splice(qi < 0 ? L.steps.length : qi, 0, { workshop: true, ...step });
  };
  const copy = async (text, api, what) => {
    try { await navigator.clipboard.writeText(text); api.toast(`${what} copied`); }
    catch (e) {
      const ta = h("textarea", { style: { position: "fixed", opacity: "0" } }, text);
      document.body.append(ta); ta.select();
      try { document.execCommand("copy"); api.toast(`${what} copied`); } catch (e2) { api.toast("Copy blocked by the browser"); }
      ta.remove();
    }
  };

  // ================================================================== L2 · your own progressive definition
  insert(1, {
    id: "ws-prog", title: "Workshop: your own progressive pass", flow: 3,
    brief: `<p><b>Your brief:</b> the head coach wants a "ball progression" leaderboard from the World Cup final, and asks what you mean by progressive. Every data provider answers differently, so <b>you</b> write the definition.</p><p>Tune the rules on the right. The pitch shows every completed pass and carry that qualifies: <b style="color:#c8ff2e">lime</b> counts under both your rule and footlab's default, <b style="color:#ffd23f">gold</b> only under yours, <b style="color:#ff8e66">coral</b> only under the default. The leaderboard shows how your choice changes who looks good.</p>`,
    tasks: [
      { id: "strict", t: "Make it strict: require at least <b>40%</b> closer to goal" },
      { id: "leader", t: "Find settings where a <b>different player</b> tops the leaderboard (try both teams)" },
      { id: "carry", t: "Exclude carries and watch who drops" },
      { id: "copy", t: "Copy your definition as Python" },
    ],
    render(api) {
      const ev = LV.events().filter((e) => e.per <= 4 && e.ex != null && ((e.type === "Pass" && e.out === "Complete") || e.type === "Carry"));
      const cfg = { gain: 25, endx: 60, box: true, carries: true, team: "0" };
      const DEF = { gain: 25, endx: 60, box: true, carries: true };
      const isProg = (e, c) => {
        if (!c.carries && e.type === "Carry") return false;
        const d0 = M.dist(e.x, e.y), d1 = M.dist(e.ex, e.ey);
        const gain = d1 <= (1 - c.gain / 100) * d0 && e.ex >= c.endx;
        const entry = c.box && !M.inBox(e.x, e.y) && M.inBox(e.ex, e.ey);
        return gain || entry;
      };
      const board = (c, pool) => {
        const n = {};
        pool.forEach((e) => { if (isProg(e, c)) n[e.p] = (n[e.p] || 0) + 1; });
        return Object.entries(n).map(([p, v]) => ({ p: +p, v })).sort((a, b) => b.v - a.v);
      };
      const pyCode = (c) => `def is_progressive(x, y, end_x, end_y, kind):\n    """My definition: ${c.gain}% closer to goal, ending beyond x = ${c.endx}${c.box ? ", or a box entry" : ""}${c.carries ? "" : "; passes only"}."""\n${c.carries ? "" : '    if kind == "Carry":\n        return False\n'}    d0 = distance_to_goal(x, y)\n    d1 = distance_to_goal(end_x, end_y)\n    gain = (d1 <= ${(1 - c.gain / 100).toFixed(2)} * d0) & (end_x >= ${c.endx})\n${c.box ? "    box_entry = ~in_box(x, y) & in_box(end_x, end_y)\n    return gain | box_entry" : "    return gain"}`;
      api.row(
        K.seg({ label: "Team", options: [["0", "Argentina"], ["1", "France"], ["both", "Both"]], value: cfg.team, onChange: (v) => { cfg.team = v; upd(); } }),
        K.btn("Reset to footlab default", () => { Object.assign(cfg, DEF); sl1.set(cfg.gain); sl2.set(cfg.endx); t1.set(true); t2.set(true); upd(); }),
        K.btn("Copy as Python", () => { copy(pyCode(cfg), api, "Definition"); api.done("copy"); }, "go"));
      const [a, b] = api.split();
      const right = h("div", { class: "card", style: { height: "100%", display: "flex", flexDirection: "column", gap: "10px" } });
      b.append(right);
      const sl1 = K.slider({ label: "Closer to goal by ≥", min: 10, max: 50, step: 5, value: cfg.gain, fmt: (v) => v + "%", onInput: (v) => { cfg.gain = v; upd(); } });
      const sl2 = K.slider({ label: "Must end beyond x =", min: 40, max: 90, step: 5, value: cfg.endx, onInput: (v) => { cfg.endx = v; upd(); } });
      const t1 = K.toggle({ label: "Box entries always count", value: true, onChange: (v) => { cfg.box = v; upd(); } });
      const t2 = K.toggle({ label: "Include carries", value: true, onChange: (v) => { cfg.carries = v; upd(); } });
      const lb = h("div", { style: { flex: "1", minHeight: "0", overflow: "auto" } });
      right.append(h("h4", { style: { margin: 0 } }, "Your rules"), sl1, sl2, h("div", { class: "ctrls" }, t1, t2), h("h4", { style: { margin: "6px 0 0" } }, "Leaderboard · progressive actions in the final"), lb);
      let pool = [], mine = new Set(), dflt = new Set();
      const pitch = K.pitch(a, {
        draw: (P) => {
          let g = "";
          const [gx, gy] = P.map(120, 40);
          g += `<line x1="${P.map(cfg.endx, 0)[0]}" x2="${P.map(cfg.endx, 80)[0]}" y1="${P.map(0, 0)[1]}" y2="${P.map(0, 80)[1]}" stroke="${GOLD}" stroke-dasharray="6 5" stroke-opacity=".8"/>`;
          g += `<text x="${P.map(cfg.endx, 0)[0] + 5}" y="${P.map(0, 2)[1]}" fill="${GOLD}" font-size="11" font-family="JetBrains Mono">end x ≥ ${cfg.endx}</text>`;
          for (const e of pool) {
            const m = mine.has(e), d = dflt.has(e);
            if (!m && !d) continue;
            const [x, y, ex, ey] = e.team === 1 && cfg.team === "both" ? [120 - e.x, 80 - e.y, 120 - e.ex, 80 - e.ey] : [e.x, e.y, e.ex, e.ey];
            const col = m && d ? LIME : m ? GOLD : "#ff8e66";
            g += LV.arrow(P, x, y, ex, ey, col, m && d ? 1.6 : 2.2, m && d ? 0.55 : 0.95);
          }
          return g + `<circle cx="${gx}" cy="${gy}" r="3" fill="${CHALK}"/>`;
        },
      });
      const defLeader = {};
      ["0", "1", "both"].forEach((t) => { const pl = t === "both" ? ev : ev.filter((e) => e.team === +t); defLeader[t] = board(DEF, pl)[0]?.p; });
      function upd() {
        pool = cfg.team === "both" ? ev : ev.filter((e) => e.team === +cfg.team);
        mine = new Set(pool.filter((e) => isProg(e, cfg)));
        dflt = new Set(pool.filter((e) => isProg(e, DEF)));
        pitch.redraw();
        const bm = board(cfg, pool), bd = board(DEF, pool);
        const rankD = Object.fromEntries(bd.map((r, i) => [r.p, i]));
        K.bars(lb, bm.slice(0, 10).map((r, i) => {
          const was = rankD[r.p], mv = was == null ? "new" : was === i ? "=" : was > i ? `▲${was - i}` : `▼${i - was}`;
          return { label: `${i + 1}. ${LV.short(LV.pname(r.p))}`, sub: mv, value: r.v, hi: i === 0, color: D().l1.players[r.p]?.t ? CORAL : BLUE };
        }), { max: Math.max(1, bm[0]?.v || 1), fmt: (v) => String(v) });
        const only = [...mine].filter((e) => !dflt.has(e)).length, lost = [...dflt].filter((e) => !mine.has(e)).length;
        const leader = bm[0] ? LV.pname(bm[0].p) : "–";
        api.read([{ k: "Yours", v: `${mine.size} actions`, c: "hi" }, { k: "Default", v: `${dflt.size}` }, { k: "Only yours / lost", v: `+${only} / −${lost}` }, { k: "Leader", v: LV.short(leader) }]);
        api.ctx({ definition: { ...cfg }, yourCount: mine.size, defaultCount: dflt.size, leader, top5: bm.slice(0, 5).map((r) => [LV.pname(r.p), r.v]) });
        api.code(pyCode(cfg));
        if (cfg.gain >= 40) api.done("strict");
        if (bm[0] && bm[0].p !== defLeader[cfg.team]) api.done("leader");
        if (!cfg.carries) api.done("carry");
      }
      upd();
    },
  });

  // ================================================================== L3 · recruitment shortlist
  insert(2, {
    id: "ws-list", title: "Workshop: build a recruitment shortlist", flow: 5,
    brief: `<p><b>Your brief:</b> the sporting director wants five names for a role, by Friday. You decide what the role means in data.</p><p>Pick a position group, switch metrics on and weight them (×1 to ×3). Each player's score is the weighted average of their <b>percentiles within the position group</b>, among players above your minutes threshold. Click a name to put them on the radar next to your #1.</p><p>This is the same pipeline as <code>footlab.scouting</code>, on 788 players from five international tournaments.</p>`,
    tasks: [
      { id: "three", t: "Pick a position and switch on at least <b>three</b> metrics" },
      { id: "weight", t: "Give your most important metric weight <b>×3</b>" },
      { id: "min", t: "Raise the minutes threshold to <b>450+</b> and see who drops out" },
      { id: "cmp", t: "Click a name to compare them with your #1" },
      { id: "copy", t: "Copy your shortlist" },
    ],
    render(api) {
      const d = D().l3, P = LV.l3players();
      const POSN = [["CB", "Centre-back"], ["FB", "Full-back"], ["CM", "Midfield"], ["AM", "Att. mid"], ["W", "Winger"], ["ST", "Striker"]];
      const st = { pos: "CB", min: 270, w: {}, pick: null };
      const preset = (pos) => { st.w = {}; (d.role_metrics[pos] || []).slice(0, 3).forEach((m) => (st.w[m] = 1)); };
      preset(st.pos);
      let ranked = [];
      api.row(
        K.seg({ label: "Position", options: POSN, value: st.pos, onChange: (v) => { st.pos = v; st.pick = null; preset(v); paintMetrics(); upd(); } }),
        K.slider({ label: "Min. minutes", min: 270, max: 900, step: 30, value: st.min, onInput: (v) => { st.min = v; upd(); } }),
        K.btn("Copy shortlist", () => {
          const mets = Object.keys(st.w);
          const rows = [["rank", "player", "team", "minutes", "score"].concat(mets).join(",")].concat(ranked.slice(0, 10).map((r, i) => [i + 1, `"${r.p.name}"`, `"${r.p.team}"`, r.p.minutes, r.s.toFixed(1)].concat(mets.map((m) => fmt(r.p[m]))).join(",")));
          copy(rows.join("\n"), api, "Shortlist (CSV)");
          api.done("copy");
        }, "go"));
      const [a, b] = api.split("split even");
      const listEl = h("div", { style: { height: "100%", overflow: "auto" } });
      a.append(listEl);
      const radarEl = h("div", { style: { height: "52%" } });
      const mc = h("div", { class: "card", style: { height: "46%", marginTop: "2%", overflow: "auto" } });
      b.append(radarEl, mc);
      function paintMetrics() {
        mc.innerHTML = "";
        mc.append(h("h4", { style: { marginTop: 0 } }, "Metrics & weights"), h("p", { class: "note", style: { marginTop: 0 } }, `Suggested for this role: ${(d.role_metrics[st.pos] || []).map((m) => d.metric_labels[m]).join(", ")}`));
        d.metric_cols.forEach((m) => {
          const on = st.w[m] != null;
          const row = h("div", { class: "wrow" + (on ? " on" : "") });
          const tg = K.toggle({ label: d.metric_labels[m] || m, value: on, onChange: (v) => { if (v) st.w[m] = 1; else delete st.w[m]; paintMetrics(); upd(); } });
          row.append(tg);
          if (on) {
            const seg = K.seg({ options: [[1, "×1"], [2, "×2"], [3, "×3"]], value: st.w[m], onChange: (v) => { st.w[m] = v; if (v === 3) api.done("weight"); upd(); } });
            row.append(seg);
          }
          mc.append(row);
        });
      }
      const rad = K.mount(radarEl, (W, H) => {
        const mets = Object.keys(st.w);
        if (mets.length < 3 || !ranked.length) return `<svg width="${W}" height="${H}"><text x="${W / 2}" y="${H / 2}" text-anchor="middle" fill="#6d8a76">Switch on 3+ metrics to draw the radar</text></svg>`;
        const top = ranked[0], other = st.pick && ranked.find((r) => r.p === st.pick);
        const series = [{ v: mets.map((m) => top.pct[m]), c: LIME }].concat(other && other !== top ? [{ v: mets.map((m) => other.pct[m]), c: CORAL }] : []);
        return LV.radar(W, H, mets.map((m) => d.metric_labels[m] || m), series).replace("</svg>", `<text x="8" y="16" fill="${LIME}" font-size="12.5" font-weight="700">${esc(top.p.name)}</text>${other && other !== top ? `<text x="8" y="33" fill="${CORAL}" font-size="12.5" font-weight="700">${esc(other.p.name)}</text>` : ""}</svg>`);
      });
      function upd() {
        const mets = Object.keys(st.w);
        const pool = P.filter((p) => p.pos === st.pos && p.minutes >= st.min);
        const cols = Object.fromEntries(mets.map((m) => [m, pool.map((p) => p[m])]));
        const wsum = mets.reduce((s, m) => s + st.w[m], 0) || 1;
        ranked = pool.map((p) => {
          const pct = Object.fromEntries(mets.map((m) => [m, M.pctRank(cols[m], p[m])]));
          return { p, pct, s: mets.reduce((s, m) => s + st.w[m] * pct[m], 0) / wsum };
        }).sort((x, y) => y.s - x.s);
        listEl.innerHTML = "";
        listEl.append(h("h4", { style: { margin: "0 0 6px" } }, `Shortlist · ${pool.length} ${POSN.find((x) => x[0] === st.pos)[1].toLowerCase()}s with ${st.min}'+`));
        const bars = h("div");
        listEl.append(bars);
        K.bars(bars, ranked.slice(0, 10).map((r, i) => ({ label: `${i + 1}. ${r.p.name}`, sub: `${r.p.team} · ${Math.round(r.p.minutes)}'`, value: r.s, hi: r.p === st.pick || (!st.pick && i === 0), _p: r.p })),
          { max: 100, fmt: (v) => v.toFixed(0), onClick: (it) => { st.pick = it._p; api.done("cmp"); upd(); } });
        rad.redraw();
        if (mets.length >= 3) api.done("three");
        if (st.min >= 450) api.done("min");
        const top = ranked[0];
        api.read([{ k: "Role", v: POSN.find((x) => x[0] === st.pos)[1] }, { k: "Pool", v: `${pool.length} players` }, { k: "Metrics", v: String(mets.length) }, { k: "#1", v: top ? top.p.name : "–", c: "hi" }]);
        api.ctx({ position: st.pos, minMinutes: st.min, weights: Object.fromEntries(mets.map((m) => [d.metric_labels[m] || m, st.w[m]])), top5: ranked.slice(0, 5).map((r) => ({ player: r.p.name, team: r.p.team, minutes: r.p.minutes, score: +r.s.toFixed(1) })) });
        api.code(`pool = players[(players.position_group == "${st.pos}") & (players.minutes >= ${st.min})]\nweights = {${mets.map((m) => `"${m}": ${st.w[m]}`).join(", ")}}\n\npct = pool[list(weights)].rank(pct=True) * 100      # percentile within the role\nscore = sum(pct[m] * w for m, w in weights.items()) / sum(weights.values())\nshortlist = pool.assign(score=score).nlargest(10, "score")`);
      }
      paintMetrics();
      upd();
    },
  });

  // ================================================================== L4 · your own xG model
  const FEATS = [
    { id: "dist", n: "Distance", g: "Geometry", f: (r) => r.dist },
    { id: "logdist", n: "log(distance)", g: "Geometry", f: (r) => Math.log(r.dist) },
    { id: "angle", n: "Goal angle", g: "Geometry", f: (r) => r.angle },
    { id: "head", n: "Header", g: "Shot context", f: (r) => r.head },
    { id: "first_time", n: "First time", g: "Shot context", f: (r) => r.first_time },
    { id: "under_pressure", n: "Under pressure", g: "Shot context", f: (r) => r.under_pressure },
    { id: "counter", n: "Counter-attack", g: "Shot context", f: (r) => r.counter },
    { id: "cross", n: "From a cross", g: "Shot context", f: (r) => r.cross },
    { id: "through_ball", n: "From a through ball", g: "Shot context", f: (r) => r.through_ball },
    { id: "def_cone", n: "Defenders in cone", g: "Freeze frame", f: (r) => r.def_cone },
    { id: "gk_cone", n: "Keeper in cone", g: "Freeze frame", f: (r) => r.gk_cone },
    { id: "gk_line", n: "Keeper off line", g: "Freeze frame", f: (r) => r.gk_line },
    { id: "nearest_def", n: "Nearest defender", g: "Freeze frame", f: (r) => r.nearest_def },
  ];
  const FF = new Set(["def_cone", "gk_cone", "gk_line", "nearest_def"]);
  const angleOf = (x, y) => Math.abs(Math.atan2(8 * (120 - x), (120 - x) ** 2 + (y - 40) ** 2 - 16));
  let SHOTS = null;
  function shotTable() {
    if (SHOTS) return SHOTS;
    const d = D().shots, c = Object.fromEntries(d.cols.map((k, i) => [k, i]));
    const gl = d.rows.map((r) => r[c.gk_line]).filter((v) => v != null).sort((a, b) => a - b);
    const glMed = gl[Math.floor(gl.length / 2)];
    const rows = d.rows.map((r) => {
      const x = r[c.x], y = r[c.y];
      return { match: r[c.match], goal: r[c.goal], sb: r[c.sb_xg], x, y, dist: Math.max(0.5, Math.hypot(120 - x, 40 - y)), angle: angleOf(x, y),
        head: r[c.head], first_time: r[c.first_time], under_pressure: r[c.under_pressure], counter: r[c.counter], cross: r[c.cross], through_ball: r[c.through_ball],
        def_cone: r[c.def_cone], gk_cone: r[c.gk_cone] ?? 0, gk_line: r[c.gk_line] ?? glMed, nearest_def: r[c.nearest_def] };
    });
    // grouped folds: shuffle matches with a fixed seed
    let s = 20221218;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const ms = [...new Set(rows.map((r) => r.match))];
    for (let i = ms.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [ms[i], ms[j]] = [ms[j], ms[i]]; }
    const fold = Object.fromEntries(ms.map((m, i) => [m, i % 5]));
    rows.forEach((r) => (r.fold = fold[r.match]));
    const Y = Float64Array.from(rows, (r) => r.goal);
    const base = Y.reduce((a, b) => a + b, 0) / Y.length;
    SHOTS = { rows, Y, base, glMed, n: rows.length, matches: ms.length };
    SHOTS.sb = scoreOf(Float64Array.from(rows, (r) => r.sb), Y);
    SHOTS.baseLL = scoreOf(new Float64Array(rows.length).fill(base), Y).ll;
    return SHOTS;
  }
  function scoreOf(p, Y) {
    let ll = 0, br = 0;
    for (let i = 0; i < Y.length; i++) { const q = Math.min(1 - 1e-6, Math.max(1e-6, p[i])); ll -= Y[i] ? Math.log(q) : Math.log(1 - q); br += (q - Y[i]) ** 2; }
    // AUC by rank sum
    const idx = Array.from(p.keys()).sort((a, b) => p[a] - p[b]);
    let r1 = 0, n1 = 0;
    idx.forEach((k, i) => { if (Y[k]) { r1 += i + 1; n1++; } });
    const n0 = Y.length - n1;
    const auc = n1 && n0 ? (r1 - (n1 * (n1 + 1)) / 2) / (n1 * n0) : 0.5;
    return { ll: ll / Y.length, brier: br / Y.length, auc };
  }
  /** Logistic regression by full-batch gradient descent on standardised columns, iterated in chunks. */
  function makeFit(cols, Y, rowsIdx, iters = 150, lr = 1.0, l2 = 1e-3) {
    const k = cols.length, n = rowsIdx.length;
    const mu = new Float64Array(k), sd = new Float64Array(k);
    for (let j = 0; j < k; j++) {
      let s = 0; for (const i of rowsIdx) s += cols[j][i]; mu[j] = s / n;
      let v = 0; for (const i of rowsIdx) v += (cols[j][i] - mu[j]) ** 2; sd[j] = Math.sqrt(v / n) || 1;
    }
    const Z = cols.map((c, j) => Float64Array.from(rowsIdx, (i) => (c[i] - mu[j]) / sd[j]));
    const y = Float64Array.from(rowsIdx, (i) => Y[i]);
    const ybar = y.reduce((a, b) => a + b, 0) / n;
    const w = new Float64Array(k);
    let b = Math.log(ybar / (1 - ybar)), it = 0;
    const curve = [];
    const eta = new Float64Array(n), g = new Float64Array(n);
    return {
      mu, sd, w, get b() { return b; }, curve, get done() { return it >= iters; }, iters, get it() { return it; },
      step(m) {
        for (let s = 0; s < m && it < iters; s++, it++) {
          let ll = 0, gb = 0;
          eta.fill(b);
          for (let j = 0; j < k; j++) { const z = Z[j], wj = w[j]; for (let i = 0; i < n; i++) eta[i] += wj * z[i]; }
          for (let i = 0; i < n; i++) { const p = 1 / (1 + Math.exp(-eta[i])); g[i] = p - y[i]; gb += g[i]; const q = Math.min(1 - 1e-9, Math.max(1e-9, p)); ll -= y[i] ? Math.log(q) : Math.log(1 - q); }
          for (let j = 0; j < k; j++) { const z = Z[j]; let gj = 0; for (let i = 0; i < n; i++) gj += g[i] * z[i]; w[j] -= lr * (gj / n + l2 * w[j]); }
          b -= lr * gb / n;
          curve.push(ll / n);
        }
      },
      predict(vals) { let e = b; for (let j = 0; j < k; j++) e += w[j] * (vals[j] - mu[j]) / sd[j]; return 1 / (1 + Math.exp(-e)); },
    };
  }

  insert(3, {
    id: "ws-xg", title: "Workshop: build your own xG model", flow: 2, data: ["shots"],
    brief: `<p><b>Your brief:</b> build an xG model from scratch, validate it honestly, and see how close you get to StatsBomb's commercial model.</p><p>Choose features on the right and press <b>Train</b>. Your browser fits a logistic regression by gradient descent on <b>8,061 real shots</b> from 320 matches, five times, each time holding out a fifth of the <b>matches</b> (grouped cross-validation). Every score you see is out-of-fold: the model never saw those shots.</p><p>Then read the three views: the training curves, the calibration chart, and your model's xG map.</p>`,
    tasks: [
      { id: "base", t: "Train a baseline with <b>distance + angle</b> only" },
      { id: "head", t: "Add <b>Header</b> and beat your baseline" },
      { id: "ff", t: "Add freeze-frame features and get below <b>0.266</b> log loss" },
      { id: "sb", t: "Get within 0.015 of StatsBomb: below <b>0.259</b>" },
    ],
    render(api) {
      const S = shotTable();
      const sel = new Set(["dist", "angle"]);
      const runs = [];
      let view = "curve", train = null, raf = 0, cur = null;
      api.cleanup(() => cancelAnimationFrame(raf));
      const trainBtn = K.btn("▶ Train & cross-validate", () => start(), "go");
      api.row(trainBtn,
        K.seg({ label: "View", options: [["curve", "Training"], ["cal", "Calibration"], ["map", "xG map"], ["coef", "Coefficients"]], value: view, onChange: (v) => { view = v; stage.redraw(); } }));
      const [a, b] = api.split();
      const right = h("div", { class: "card", style: { height: "100%", overflow: "auto" } });
      b.append(right);
      const featBox = h("div"), score = h("div", { style: { marginTop: "12px" } });
      right.append(h("h4", { style: { marginTop: 0 } }, "Features"), featBox, h("h4", { style: { margin: "14px 0 6px" } }, "Scoreboard · out-of-fold log loss"), score);
      const groups = [...new Set(FEATS.map((f) => f.g))];
      groups.forEach((g) => {
        featBox.append(h("div", { class: "note", style: { margin: "8px 0 4px" } }, g + (g === "Freeze frame" ? " (StatsBomb 360 at the shot)" : "")));
        featBox.append(h("div", { class: "ctrls" }, ...FEATS.filter((f) => f.g === g).map((f) => K.toggle({ label: f.n, value: sel.has(f.id), onChange: (v) => { v ? sel.add(f.id) : sel.delete(f.id); paintScore(); } }))));
      });

      function paintScore() {
        score.innerHTML = "";
        const items = [{ label: "Base rate (no model)", value: S.baseLL }]
          .concat(runs.slice(-5).map((r) => ({ label: `Run ${r.k}`, sub: r.names.join(" + "), value: r.ll, hi: r === runs[runs.length - 1], color: r === runs[runs.length - 1] ? LIME : "" })))
          .concat([{ label: "StatsBomb xG", sub: "commercial benchmark", value: S.sb.ll, color: CORAL }]);
        const bx = h("div");
        score.append(bx);
        K.bars(bx, items, { max: 0.32, fmt: (v) => v.toFixed(4) });
        score.append(h("p", { class: "note" }, sel.size ? `Next run: ${[...sel].map((id) => FEATS.find((f) => f.id === id).n).join(" + ")}` : "Pick at least one feature."));
      }
      paintScore();

      function start() {
        if (!sel.size) { api.toast("Pick at least one feature"); return; }
        if (train) return;
        const names = FEATS.filter((f) => sel.has(f.id));
        const cols = names.map((f) => Float64Array.from(S.rows, f.f));
        const folds = [0, 1, 2, 3, 4].map((k) => ({ tr: [], te: [] }));
        S.rows.forEach((r, i) => folds.forEach((f, k) => (r.fold === k ? f.te : f.tr).push(i)));
        const oof = new Float64Array(S.n);
        train = { names, cols, folds, k: 0, fit: makeFit(cols, S.Y, folds[0].tr), curves: [], oof, full: null };
        trainBtn.disabled = true;
        view = "curve";
        const loop = () => {
          const T = train;
          if (!T) return;
          if (!T.full) {
            T.fit.step(12);
            if (T.fit.done) {
              T.curves.push(T.fit.curve);
              for (const i of T.folds[T.k].te) T.oof[i] = T.fit.predict(T.cols.map((c) => c[i]));
              T.k++;
              if (T.k < 5) T.fit = makeFit(T.cols, S.Y, T.folds[T.k].tr);
              else T.full = makeFit(T.cols, S.Y, S.rows.map((_, i) => i));
            }
          } else {
            T.full.step(25);
            if (T.full.done) { finish(T); return; }
          }
          stage.redraw();
          raf = requestAnimationFrame(loop);
        };
        raf = requestAnimationFrame(loop);
      }
      function finish(T) {
        const sc = scoreOf(T.oof, S.Y);
        const run = { k: runs.length + 1, ids: T.names.map((f) => f.id), names: T.names.map((f) => f.n), ...sc, oof: T.oof, curves: T.curves, model: T.full, feats: T.names };
        runs.push(run);
        train = null;
        cur = run;
        trainBtn.disabled = false;
        api.toast(`Run ${run.k}: log loss ${run.ll.toFixed(4)} · AUC ${run.auc.toFixed(3)}`);
        const ids = new Set(run.ids);
        const baseRuns = runs.filter((r) => r.ids.length === 2 && r.ids.includes("dist") && r.ids.includes("angle"));
        if (run.ids.length === 2 && ids.has("dist") && ids.has("angle")) api.done("base");
        const bestBase = Math.min(...baseRuns.map((r) => r.ll));
        if (ids.has("head") && baseRuns.length && run.ll < bestBase - 0.003) api.done("head");
        if ([...ids].some((i) => FF.has(i)) && run.ll < 0.266) api.done("ff");
        if (run.ll < 0.259) api.done("sb");
        paintScore();
        if (view === "curve") view = "cal";
        stage.redraw();
        report();
      }
      function report() {
        const best = runs.reduce((m, r) => (!m || r.ll < m.ll ? r : m), null);
        api.read([{ k: "Last run", v: cur ? cur.ll.toFixed(4) : "–", c: "hi" }, { k: "AUC", v: cur ? cur.auc.toFixed(3) : "–" }, { k: "Best", v: best ? best.ll.toFixed(4) : "–" }, { k: "StatsBomb", v: S.sb.ll.toFixed(4) }]);
        api.ctx({ shots: S.n, matches: S.matches, folds: "5, grouped by match", statsbomb: { logLoss: +S.sb.ll.toFixed(4), auc: +S.sb.auc.toFixed(3) }, baseRate: +S.base.toFixed(3),
          runs: runs.map((r) => ({ features: r.names, logLoss: +r.ll.toFixed(4), auc: +r.auc.toFixed(3), brier: +r.brier.toFixed(4) })),
          lastCoefficients: cur ? Object.fromEntries(cur.feats.map((f, j) => [f.n, +cur.model.w[j].toFixed(3)])) : null });
        api.code(`from sklearn.linear_model import LogisticRegression\nfrom sklearn.model_selection import GroupKFold\nfrom sklearn.pipeline import make_pipeline\nfrom sklearn.preprocessing import StandardScaler\n\nfeatures = [${(cur ? cur.ids : [...sel]).map((f) => `"${f}"`).join(", ")}]\noof = np.zeros(len(shots))\nfor tr, te in GroupKFold(5).split(shots, groups=shots.match_id):\n    m = make_pipeline(StandardScaler(), LogisticRegression(C=1000))\n    m.fit(shots.iloc[tr][features], shots.iloc[tr].goal)\n    oof[te] = m.predict_proba(shots.iloc[te][features])[:, 1]\n\nlog_loss(shots.goal, oof)${cur ? `   # ${cur.ll.toFixed(4)}` : ""}`);
      }
      report();

      const stage = K.mount(a, (W, H) => {
        const m = { l: 48, r: 16, t: 34, b: 38 };
        if (view === "curve" || train) {
          const curves = train ? train.curves.concat(train.full ? [] : [train.fit.curve]) : cur ? cur.curves : [];
          const xs = K.scale(0, 150, m.l, W - m.r), ys = K.scale(0.24, 0.32, H - m.b, m.t);
          let g = K.axes(W, H, m, xs, ys, { xl: "gradient-descent iteration", yl: "training log loss", yt: [0.24, 0.26, 0.28, 0.3, 0.32], yf: (v) => v.toFixed(2) });
          g += `<line x1="${m.l}" x2="${W - m.r}" y1="${ys(S.sb.ll)}" y2="${ys(S.sb.ll)}" stroke="${CORAL}" stroke-dasharray="6 5"/><text x="${W - m.r}" y="${ys(S.sb.ll) + 15}" text-anchor="end" fill="${CORAL}" font-size="12">StatsBomb ${S.sb.ll.toFixed(4)} (out of sample)</text>`;
          curves.forEach((c, k) => { let p = ""; c.forEach((v, i) => { p += (p ? "L" : "M") + xs(i) + " " + ys(Math.max(0.24, Math.min(0.32, v))); }); g += `<path d="${p}" fill="none" stroke="${k === curves.length - 1 && train ? LIME : "rgba(200,255,46,.45)"}" stroke-width="2.5"/>`; });
          const head = train ? (train.full ? "final fit on all shots for the coefficients" : `fold ${train.k + 1} of 5 · iteration ${train.fit.it}`) : cur ? `run ${cur.k} · 5 folds trained` : "press Train to fit your first model";
          g += `<text x="${m.l}" y="${m.t - 12}" style="font:900 ${W < 520 ? 15 : 22}px 'Big Shoulders Display'" fill="${LIME}">${esc(head.toUpperCase())}</text>`;
          return `<svg width="${W}" height="${H}">${g}</svg>`;
        }
        if (!cur) return "";
        if (view === "cal") {
          const xs = K.scale(0, 0.6, m.l, W - m.r), ys = K.scale(0, 0.6, H - m.b, m.t);
          let g = K.axes(W, H, m, xs, ys, { xl: "predicted xG (out of fold)", yl: "observed goal rate", xf: (v) => v.toFixed(1), yf: (v) => v.toFixed(1) });
          g += `<line x1="${xs(0)}" y1="${ys(0)}" x2="${xs(0.6)}" y2="${ys(0.6)}" stroke="rgba(238,244,234,.35)" stroke-dasharray="4 4"/>`;
          const edges = [0, 0.03, 0.06, 0.1, 0.15, 0.25, 0.4, 0.6, 1.01];
          for (const [p, col, lab] of [[Float64Array.from(S.rows, (r) => r.sb), CORAL, "StatsBomb"], [cur.oof, LIME, `Your run ${cur.k}`]]) {
            const pts = [];
            for (let e = 0; e < edges.length - 1; e++) {
              let n = 0, sp = 0, sy = 0;
              for (let i = 0; i < S.n; i++) if (p[i] >= edges[e] && p[i] < edges[e + 1]) { n++; sp += p[i]; sy += S.Y[i]; }
              if (n >= 15) pts.push([xs(Math.min(0.6, sp / n)), ys(Math.min(0.6, sy / n)), n]);
            }
            g += `<polyline points="${pts.map((q) => q[0] + "," + q[1]).join(" ")}" fill="none" stroke="${col}" stroke-width="2.5"/>` + pts.map((q) => `<circle cx="${q[0]}" cy="${q[1]}" r="${3 + Math.sqrt(q[2]) / 8}" fill="${col}" fill-opacity=".85"/>`).join("");
            g += `<text x="${m.l + 10}" y="${m.t + (col === LIME ? 6 : 24)}" fill="${col}" font-size="12.5" font-weight="700">${esc(lab)}</text>`;
          }
          g += `<text x="${W - m.r}" y="${H - m.b - 10}" text-anchor="end" fill="#a2b8a8" font-size="12">dot size = shots in bin · on the diagonal = calibrated</text>`;
          return `<svg width="${W}" height="${H}">${g}</svg>`;
        }
        if (view === "coef") {
          const items = cur.feats.map((f, j) => ({ n: f.n, w: cur.model.w[j] })).sort((x, y) => Math.abs(y.w) - Math.abs(x.w));
          const mx = Math.max(...items.map((i) => Math.abs(i.w)), 0.1), cx = W / 2 + 60, bw = (W / 2 - 80), rh = Math.min(34, (H - 60) / items.length);
          let g = `<text x="12" y="22" style="font:900 ${W < 520 ? 16 : 22}px 'Big Shoulders Display'" fill="${LIME}">STANDARDISED COEFFICIENTS · RUN ${cur.k}</text><text x="12" y="40" fill="#a2b8a8" font-size="12">effect on log-odds of a goal per 1 standard deviation · lime raises xG, coral lowers it</text><line x1="${cx}" x2="${cx}" y1="50" y2="${56 + items.length * rh}" stroke="rgba(238,244,234,.3)"/>`;
          items.forEach((it, i) => { const y = 56 + i * rh, w = (Math.abs(it.w) / mx) * bw; g += `<text x="${cx - 10 - (it.w < 0 ? w : 0)}" y="${y + rh / 2 + 4}" text-anchor="end" fill="${CHALK}" font-size="13">${esc(it.n)}</text><rect x="${it.w < 0 ? cx - w : cx}" y="${y + 4}" width="${w}" height="${rh - 8}" rx="3" fill="${it.w >= 0 ? LIME : CORAL}"/><text x="${it.w < 0 ? cx + 6 : cx + w + 6}" y="${y + rh / 2 + 4}" fill="#a2b8a8" font-size="12" font-family="JetBrains Mono">${it.w >= 0 ? "+" : ""}${it.w.toFixed(2)}</text>`; });
          return `<svg width="${W}" height="${H}">${g}</svg>`;
        }
        // xG map: your model on a grid of shot locations (foot, open play, typical context)
        const P = K.projector(W, H - 26, "sb", "vhalf", 8);
        const typical = { head: 0, first_time: 0, under_pressure: 0, counter: 0, cross: 0, through_ball: 0, def_cone: 1, gk_cone: 1, gk_line: S.glMed, nearest_def: 3 };
        let g = "";
        const step = 2;
        for (let x = 60; x < 120; x += step) for (let y = 0; y < 80; y += step) {
          const cx = x + step / 2, cy = y + step / 2, dist = Math.max(0.5, Math.hypot(120 - cx, 40 - cy));
          const r = { ...typical, dist, angle: angleOf(cx, cy) };
          const v = cur.model.predict(cur.feats.map((f) => f.f(r)));
          const [x0, y0] = P.map(x, y + step), [x1, y1] = P.map(x + step, y);
          g += `<rect x="${Math.min(x0, x1)}" y="${Math.min(y0, y1)}" width="${Math.abs(x1 - x0) + 0.6}" height="${Math.abs(y1 - y0) + 0.6}" fill="rgba(200,255,46,${(0.04 + 0.9 * Math.min(1, Math.sqrt(v / 0.5))).toFixed(3)})"/>`;
        }
        const probe = [[108, 40, "penalty spot"], [114, 40, "6-yard box"], [102, 40, "edge of box"], [108, 14, "tight angle"], [95, 40, "25 yards"]];
        let lab = "";
        probe.forEach(([x, y, t]) => { const r = { ...typical, dist: Math.hypot(120 - x, 40 - y), angle: angleOf(x, y) }; const v = cur.model.predict(cur.feats.map((f) => f.f(r))); const [a1, b1] = P.map(x, y); lab += `<circle cx="${a1}" cy="${b1}" r="4" fill="${CHALK}" stroke="#06110b"/><text x="${a1 + 7}" y="${b1 + 4}" class="lbl">${v.toFixed(2)} · ${t}</text>`; });
        return `<svg width="${W}" height="${H}"><svg width="${W}" height="${H - 26}">${K.pitchMarkup(P, { stripes: false })}${g}${lab}</svg><text x="10" y="${H - 8}" fill="#a2b8a8" font-size="12">Run ${cur.k}: a footed, open-play shot with one defender and the keeper in the cone</text></svg>`;
      });
    },
  });
})();
