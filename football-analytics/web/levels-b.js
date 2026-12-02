/* Matchday Lab · Levels 4-7 */
(function () {
  const { h, esc, fmt } = K;
  const LV = window.LV;
  const D = () => window.DATA;
  const LIME = "#c8ff2e", CORAL = "#f2602f", BLUE = "#2f9ae8";
  const limeRamp = (v) => `rgba(200,255,46,${(0.05 + 0.9 * Math.max(0, Math.min(1, v))).toFixed(3)})`;

  // ================================================================== LEVEL 4 · expected goals
  const L4 = {
    id: "l4", name: "Expected goals", short: "xG", tag: "16.6k shots", data: ["l4"],
    flow: ["Shots", "Features", "Model", "Validate", "Explain", "Finishing"],
    steps: [],
  };

  L4.steps.push({
    id: "dist", title: "Distance is (almost) everything", flow: 0,
    brief: `<p>Before any model, look at the data: the share of shots that became goals, by distance, across <b>16,596 non-penalty shots</b> from 664 matches.</p><p>A model is a smooth version of this curve plus context. The lime line is a logistic regression on distance and angle for a central, right-footed shot.</p>`,
    tasks: [{ id: "curve", t: "Toggle the model curve on" }, { id: "far", t: "Hover a bar beyond 20 yards: how rare are goals there?" }],
    code: `X = xg.build_features(shots)\nbins = pd.cut(X["distance"], np.arange(0, 42, 2))\nshots.groupby(bins)["goal"].agg(["mean", "size"])`,
    render(api) {
      const d = api.D.l4;
      let curve = false, hov = null, geo = null;
      api.row(K.toggle({ label: "Show model curve", value: false, onChange: (v) => { curve = v; if (v) api.done("curve"); ch.redraw(); } }));
      const el = api.box();
      const ch = K.mount(el, (W, H) => {
        const m = { l: 46, r: 16, t: 24, b: 36 };
        const xs = K.scale(0, 40, m.l, W - m.r), ys = K.scale(0, 0.85, H - m.b, m.t);
        geo = { xs, ys };
        let g = K.axes(W, H, m, xs, ys, { xl: "distance to goal centre (yards)", yl: "goal rate", yf: (v) => Math.round(v * 100) + "%" });
        for (const b of d.dist_bins) {
          const x0 = xs(b.lo) + 1, x1 = xs(b.hi) - 1;
          const on = hov === b;
          g += `<rect x="${x0}" y="${ys(b.rate)}" width="${x1 - x0}" height="${ys(0) - ys(b.rate)}" rx="3" fill="${on ? LIME : "rgba(238,244,234,.32)"}"/>`;
        }
        if (curve) {
          let p = "";
          for (let dd = 1; dd <= 40; dd += 0.5) p += (p ? "L" : "M") + xs(dd) + " " + ys(M.xgGeo(d.geo, 120 - dd, 40, false));
          g += `<path d="${p}" fill="none" stroke="${LIME}" stroke-width="3"/>`;
        }
        return `<svg width="${W}" height="${H}">${g}</svg>`;
      });
      el.addEventListener("pointermove", (e) => {
        if (!geo) return;
        const r = el.getBoundingClientRect();
        const dist = (e.clientX - r.left - geo.xs(0)) / (geo.xs(1) - geo.xs(0));
        const b = d.dist_bins.find((b) => dist >= b.lo && dist < b.hi);
        if (b && b !== hov) {
          hov = b; ch.redraw();
          if (b.lo >= 20) api.done("far");
          api.read([{ k: "Distance", v: `${b.lo}–${b.hi} yd` }, { k: "Goal rate", v: K.pct(b.rate, 1), c: "hi" }, { k: "Shots", v: String(b.n) }, { k: "Model (central)", v: K.pct(M.xgGeo(d.geo, 120 - (b.lo + b.hi) / 2, 40, false), 1) }]);
          api.ctx({ bin: b });
        }
      });
      api.read([{ k: "Shots", v: d.n_shots.toLocaleString() }, { k: "Penalty conv.", v: K.pct(d.penalty_rate) }]);
    },
  });

  L4.steps.push({
    id: "sim", title: "The shot simulator", flow: 2,
    brief: `<p>Drag the ball anywhere in the attacking half. The xG comes from a <b>logistic regression</b> fitted on 16.6k real shots: <code>σ(β₀ + β₁·distance + β₂·angle + β₃·log(distance) + β₄·header)</code>.</p><p>The lime triangle is the <b>shooting cone</b>: the goal's opening as seen from the ball. Wider cone, higher xG.</p>`,
    tasks: [{ id: "40", t: "Find a spot worth at least <b>0.40 xG</b>" }, { id: "head", t: "Make it a header: how much does xG drop?" }, { id: "surf", t: "Show the full xG surface" }],
    code: `m = xg.XGModel(kind="logit").fit(shots)\nm.model.coef_      # distance -0.119, angle 1.532, header -1.143, log_dist 0.503\n\nxg_value = m.predict(shot_row)`,
    render(api) {
      const d = api.D.l4;
      const ball = { x: 104, y: 34 };
      let head = false, surf = false;
      api.row(K.toggle({ label: "Header", value: false, onChange: (v) => { head = v; if (v) api.done("head"); upd(); } }), K.toggle({ label: "xG surface", value: false, onChange: (v) => { surf = v; if (v) api.done("surf"); upd(); } }), h("span", { class: "hint" }, "Drag the ball"));
      const el = api.box();
      const pitch = K.pitch(el, {
        view: "vhalf",
        under: (P) => {
          if (!surf) return "";
          let g = "";
          for (let x = 60; x < 120; x += 2) for (let y = 0; y < 80; y += 2) {
            const v = M.xgGeo(d.geo, x + 1, y + 1, head);
            const [a, b] = P.map(x + 2, y), [c, e] = P.map(x, y + 2);
            g += `<rect x="${Math.min(a, c)}" y="${Math.min(b, e)}" width="${Math.abs(c - a) + 0.5}" height="${Math.abs(e - b) + 0.5}" fill="${limeRamp(v * 1.6)}"/>`;
          }
          return g;
        },
        draw: (P) => {
          const [bx, by] = P.map(ball.x, ball.y), [l1, l2] = P.map(120, 36), [r1, r2] = P.map(120, 44);
          let g = `<polygon points="${bx},${by} ${l1},${l2} ${r1},${r2}" fill="rgba(200,255,46,.22)" stroke="${LIME}" stroke-width="1.5"/>`;
          g += `<circle cx="${bx}" cy="${by}" r="11" fill="#eef4ea" stroke="#06110b" stroke-width="2.5" class="grab"/><circle cx="${bx}" cy="${by}" r="4" fill="#06110b"/>`;
          const v = M.xgGeo(d.geo, ball.x, ball.y, head);
          g += `<text x="${bx + 16}" y="${by - 10}" class="lbl" font-size="22" style="font-family:'Big Shoulders Display';font-weight:900" fill="${LIME}">${v.toFixed(2)} xG</text>`;
          return g;
        },
      });
      K.drag(el, pitch.P, () => [{ id: "b", ...ball, r: 3 }], (id, x, y) => { ball.x = Math.max(60, x); ball.y = y; upd(); });
      function upd() {
        const v = M.xgGeo(d.geo, ball.x, ball.y, head);
        pitch.redraw();
        api.read([{ k: "xG", v: v.toFixed(3), c: "hi" }, { k: "Distance", v: M.dist(ball.x, ball.y).toFixed(1) + " yd" }, { k: "Angle", v: (M.angle(ball.x, ball.y) * 180 / Math.PI).toFixed(1) + "°" }, { k: "Body", v: head ? "Header" : "Foot" }]);
        api.ctx({ ball, header: head, xg: +v.toFixed(3) });
        if (v >= 0.4) api.done("40");
      }
      upd();
    },
  });

  L4.steps.push({
    id: "ff", title: "Add defenders and a keeper", flow: 1,
    brief: `<p>Location alone misses the defence. StatsBomb's <b>freeze frame</b> gives every player's position at the moment of each shot, so we can add features: <b>defenders in the cone</b>, <b>keeper in the cone</b>, <b>keeper off the shot line</b>, <b>nearest defender</b>.</p><p>Drag the ball, the keeper (gold ring) and the defenders. Or load a real shot from the final to see its exact frame. This simplified logistic model scores 0.263 log loss; the full gradient-boosted model gets 0.257.</p>`,
    tasks: [{ id: "cone", t: "Drag a defender into the shooting cone" }, { id: "gk", t: "Pull the keeper 3+ yards off the shot line" }, { id: "mbappe", t: "Load Mbappé's volley from the final" }],
    code: `ff = json.loads(shot["shot_freeze_frame"])\nopps = [p for p in ff if not p["teammate"]]\nn_def_cone = sum(point_in_triangle(p["x"], p["y"], sx, sy, 120, 36, 120, 44)\n                 for p in opps if not p["keeper"])\n\nmodel = xg.XGModel(kind="gbm")      # + 9 freeze-frame features\nmodel.fit(shots)`,
    render(api) {
      const d = api.D.l4;
      let st = { ball: { x: 104, y: 36 }, opps: [{ x: 118.5, y: 40, gk: true }, { x: 109, y: 27 }, { x: 106, y: 31 }, { x: 107, y: 48 }], mates: [], head: false, meta: null };
      const load = (f) => {
        st = { ball: { x: f.x, y: f.y }, head: f.head, opps: f.frame.filter((p) => !p.tm).map((p) => ({ x: p.x, y: p.y, gk: p.gk })), mates: f.frame.filter((p) => p.tm).map((p) => ({ x: p.x, y: p.y })), meta: f };
        if (f.label.startsWith("Mbappé")) api.done("mbappe");
        upd();
      };
      api.row(K.select({ label: "Load a real shot", options: [["", "Sandbox (your own)"], ...d.famous.map((f, i) => [String(i), `${f.label} · ${Math.floor(f.minute)}'`])], value: "", onChange: (v) => { if (v === "") { st.meta = null; upd(); } else load(d.famous[+v]); } }),
        h("span", { class: "legend" }, h("span", {}, h("i", { style: { background: CORAL } }), "defenders"), h("span", {}, h("i", { style: { background: "#ffd23f" } }), "keeper"), h("span", {}, h("i", { style: { background: "rgba(124,192,245,.6)" } }), "teammates")));
      const el = api.box();
      const pitch = K.pitch(el, {
        view: "vhalf",
        draw: (P) => {
          const { ball } = st;
          const [bx, by] = P.map(ball.x, ball.y), [l1, l2] = P.map(120, 36), [r1, r2] = P.map(120, 44);
          let g = `<polygon points="${bx},${by} ${l1},${l2} ${r1},${r2}" fill="rgba(200,255,46,.16)" stroke="${LIME}" stroke-width="1.2"/>`;
          for (const m of st.mates) g += LV.dot(P, m.x, m.y, 7, "rgba(124,192,245,.55)", 'stroke="#06110b"');
          for (const o of st.opps) {
            const inC = !o.gk && M.inCone(o.x, o.y, ball.x, ball.y);
            g += LV.dot(P, o.x, o.y, o.gk ? 10 : 9, o.gk ? "#ffd23f" : CORAL, `stroke="${inC ? LIME : "#06110b"}" stroke-width="${inC ? 3 : 1.5}" class="grab"`);
          }
          g += `<circle cx="${bx}" cy="${by}" r="10" fill="#eef4ea" stroke="#06110b" stroke-width="2.5" class="grab"/><circle cx="${bx}" cy="${by}" r="3.5" fill="#06110b"/>`;
          return g;
        },
      });
      let draggedDef = false;
      K.drag(el, pitch.P, () => [{ id: "ball", ...st.ball, r: 2.5 }, ...st.opps.map((o, i) => ({ id: i, x: o.x, y: o.y, r: 2.5 }))], (id, x, y) => {
        x = Math.max(60, x);
        if (id === "ball") st.ball = { x, y }; else { st.opps[id].x = x; st.opps[id].y = y; if (!st.opps[id].gk) draggedDef = true; else draggedGk = true; }
        upd();
      });
      let draggedGk = false;
      function upd() {
        const f = M.ffFeatures(st.ball.x, st.ball.y, st.opps);
        const geo = M.xgGeo(d.geo, st.ball.x, st.ball.y, st.head), ff = M.xgFF(d.ff, st.ball.x, st.ball.y, st.head, f);
        pitch.redraw();
        const reads = [{ k: "Location-only xG", v: geo.toFixed(2) }, { k: "With defence", v: ff.toFixed(2), c: "hi" }, { k: "Defenders in cone", v: String(f.nCone) }, { k: "Keeper off line", v: f.gkLine.toFixed(1) + " yd" }];
        if (st.meta) reads.push({ k: "StatsBomb", v: st.meta.sb_xg.toFixed(2) }, { k: "Our GBM", v: st.meta.gbm_xg.toFixed(2) }, { k: "Outcome", v: st.meta.outcome });
        api.read(reads);
        api.ctx({ shot: st.meta ? `${st.meta.label} (${st.meta.player})` : "sandbox", features: f, xgLocationOnly: +geo.toFixed(3), xgWithDefence: +ff.toFixed(3) });
        if (draggedDef && f.nCone >= 1) api.done("cone");
        if (draggedGk && f.gkLine >= 3) api.done("gk");
      }
      upd();
    },
  });

  L4.steps.push({
    id: "val", title: "Validate like a pro", flow: 3,
    brief: `<p>Shots from one match share a keeper, weather and game state. A <b>random split</b> puts some of a match's shots in training and some in testing, so the model "recognises" the match and looks better than it is. <b>Group the folds by match.</b></p><p>Then judge with proper scoring rules (<b>log loss</b>, Brier) and <b>calibration</b>: a 0.30 chance must go in about 30% of the time.</p>`,
    tasks: [{ id: "rand", t: "Switch to a random split and spot the leak" }, { id: "fold", t: "Step through the five folds" }, { id: "cal", t: "Hide StatsBomb's line on the calibration chart, then compare" }],
    code: `from sklearn.model_selection import GroupKFold\n\noof = np.zeros(len(shots))\nfor train, test in GroupKFold(5).split(shots, groups=shots["match_id"]):\n    m = make_model().fit(shots.iloc[train])\n    oof[test] = m.predict(shots.iloc[test])\n\nxg.evaluate(shots["goal"], oof)        # log loss, brier, auc, ece`,
    render(api) {
      const d = api.D.l4;
      let mode = "group", fold = 0, showSB = true;
      const folds = new Set([0]);
      api.row(K.seg({ label: "Split", options: [["group", "Grouped by match"], ["random", "Random shots"]], value: mode, onChange: (v) => { mode = v; if (v === "random") api.done("rand"); a1.redraw(); } }),
        K.slider({ label: "Test fold", min: 1, max: 5, value: 1, onInput: (v) => { fold = v - 1; folds.add(fold); if (folds.size >= 5) api.done("fold"); a1.redraw(); } }),
        K.toggle({ label: "StatsBomb line", value: true, onChange: (v) => { showSB = v; if (!v) api.done("cal"); c1.redraw(); } }));
      const [a, b] = api.split("split even");
      const aTop = h("div", { style: { height: "58%" } }), aBot = h("div", { class: "card", style: { height: "40%", marginTop: "2%" } });
      a.append(aTop, aBot);
      let s = 11;
      const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      const matches = Array.from({ length: 24 }, (_, i) => ({ f: i % 5, shots: Array.from({ length: 14 + Math.floor(rnd() * 12) }, () => Math.floor(rnd() * 5)) }));
      const a1 = K.mount(aTop, (W, H) => {
        const rows = matches.length, rh = (H - 20) / rows;
        let g = `<text x="0" y="12" fill="#a2b8a8" font-size="11.5" font-family="JetBrains Mono">each row = one match · each tick = one shot · lime = test fold</text>`;
        let leaks = 0;
        matches.forEach((m, i) => {
          const y = 20 + i * rh;
          let anyTest = false, anyTrain = false;
          m.shots.forEach((sf, j) => {
            const test = mode === "group" ? m.f === fold : sf === fold;
            anyTest ||= test; anyTrain ||= !test;
            g += `<rect x="${4 + j * ((W - 70) / 26)}" y="${y + 2}" width="${(W - 70) / 26 - 3}" height="${Math.max(3, rh - 4)}" rx="2" fill="${test ? LIME : "rgba(238,244,234,.22)"}"/>`;
          });
          if (anyTest && anyTrain) { leaks++; g += `<text x="${W - 6}" y="${y + rh - 3}" text-anchor="end" fill="${CORAL}" font-size="11" font-family="JetBrains Mono">leak</text>`; }
        });
        api.read([{ k: "Split", v: mode === "group" ? "By match" : "Random" }, { k: "Test fold", v: String(fold + 1) }, { k: "Leaky matches", v: String(leaks), c: leaks ? "away" : "hi" }]);
        return `<svg width="${W}" height="${H}">${g}</svg>`;
      });
      K.bars(aBot, d.comparison.map((r, i) => ({ label: r.model.replace(/^\d /, ""), value: r.log_loss, hi: i === 2 })), { max: 0.28, fmt: (v) => v.toFixed(4) });
      aBot.prepend(h("h4", {}, "Out-of-fold log loss (lower is better)"));
      const c1 = K.mount(b, (W, H) => {
        const m = { l: 44, r: 14, t: 28, b: 36 };
        const xs = K.scale(0, 0.5, m.l, W - m.r), ys = K.scale(0, 0.5, H - m.b, m.t);
        let g = K.axes(W, H, m, xs, ys, { xl: "predicted goal probability", yl: "observed goal rate" });
        g += `<line x1="${xs(0)}" y1="${ys(0)}" x2="${xs(0.5)}" y2="${ys(0.5)}" stroke="rgba(238,244,234,.35)" stroke-dasharray="4 4"/>`;
        for (const [k, col, on] of [["ours", LIME, true], ["statsbomb", CORAL, showSB]]) {
          if (!on) continue;
          const pts = d.calibration[k].map((r) => [xs(Math.min(0.5, r.predicted)), ys(Math.min(0.5, r.observed))]);
          g += `<polyline points="${pts.map((p) => p.join(",")).join(" ")}" fill="none" stroke="${col}" stroke-width="2.5"/>` + pts.map((p) => `<circle cx="${p[0]}" cy="${p[1]}" r="4" fill="${col}"/>`).join("");
        }
        g += `<text x="${m.l + 8}" y="${m.t + 4}" fill="${LIME}" font-size="12">footlab GBM</text>` + (showSB ? `<text x="${m.l + 8}" y="${m.t + 20}" fill="${CORAL}" font-size="12">StatsBomb</text>` : "");
        return `<svg width="${W}" height="${H}">${g}</svg>`;
      });
      api.ctx({ comparison: d.comparison.map((r) => ({ model: r.model, log_loss: r.log_loss, auc: r.roc_auc })) });
    },
  });

  L4.steps.push({
    id: "shap", title: "Explain a single shot", flow: 4,
    brief: `<p>A model you can't explain won't be trusted in a dressing room. <b>SHAP</b> splits each prediction into feature contributions (in log-odds): blue pushes xG up, coral pushes it down.</p><p>Pick a shot from the final. Two good models can disagree on one shot. xG is meant to be summed over many.</p>`,
    tasks: [{ id: "two", t: "Open two different shots" }, { id: "volley", t: "Find which feature sank Mbappé's volley" }],
    code: `model = xg.XGModel(kind="gbm").fit(shots[shots.match_id != FINAL])\ncontrib = model.shap_values(shot_row)       # LightGBM TreeSHAP (pred_contrib=True)\ncontrib.drop(columns="base_value").T.sort_values(0)`,
    render(api) {
      const d = api.D.l4;
      let cur = 0;
      const seen = new Set();
      api.row(K.seg({ label: "Shot", options: d.famous.map((f, i) => [i, f.label.split(",")[0].replace("Messi's winner in extra time", "Messi 108'")]), value: 0, onChange: (v) => { cur = v; seen.add(v); if (seen.size >= 2) api.done("two"); if (d.famous[v].label.startsWith("Mbappé")) api.done("volley"); upd(); } }));
      seen.add(0);
      const [a, b] = api.split("split even");
      const pitchEl = h("div", { style: { height: "100%" } });
      a.append(pitchEl);
      const right = h("div", { class: "card", style: { height: "100%" } });
      b.append(right);
      const pitch = K.pitch(pitchEl, {
        view: "vhalf",
        draw: (P) => {
          const f = d.famous[cur];
          const [bx, by] = P.map(f.x, f.y), [l1, l2] = P.map(120, 36), [r1, r2] = P.map(120, 44);
          let g = `<polygon points="${bx},${by} ${l1},${l2} ${r1},${r2}" fill="rgba(200,255,46,.16)" stroke="${LIME}"/>`;
          for (const p of f.frame) g += LV.dot(P, p.x, p.y, 8, p.tm ? "rgba(124,192,245,.6)" : p.gk ? "#ffd23f" : CORAL, 'stroke="#06110b" stroke-width="1.5"');
          g += `<circle cx="${bx}" cy="${by}" r="9" fill="#eef4ea" stroke="#06110b" stroke-width="2.5"/>`;
          g += `<text x="${bx + 14}" y="${by + 4}" class="lbl">${esc(f.player)}</text>`;
          return g;
        },
      });
      function upd() {
        const f = d.famous[cur];
        pitch.redraw();
        right.innerHTML = "";
        right.append(h("h4", {}, `${f.label} · ${Math.floor(f.minute)}'`));
        const sh = h("div");
        right.append(sh);
        const mx = Math.max(...f.shap.map((s) => Math.abs(s.v)));
        K.bars(sh, f.shap.map((s) => ({ label: s.f, value: s.v, color: s.v >= 0 ? BLUE : CORAL })), { max: mx, diverging: true, fmt: (v) => (v >= 0 ? "+" : "") + v.toFixed(2) });
        right.append(h("h4", { style: { marginTop: "14px" } }, "Across all shots: mean |SHAP|"));
        const gl = h("div");
        right.append(gl);
        K.bars(gl, d.shap.slice(0, 8).map((s) => ({ label: s.f, value: s.v, hi: s.ff })), { fmt: (v) => v.toFixed(2) });
        right.append(h("p", { class: "hint" }, "Lime = freeze-frame features that event-only models can't see."));
        api.read([{ k: "StatsBomb xG", v: f.sb_xg.toFixed(2) }, { k: "Our GBM", v: f.gbm_xg.toFixed(2), c: "hi" }, { k: "Outcome", v: f.outcome }, { k: "Biggest factor", v: f.shap[0].f }]);
        api.ctx({ shot: f.label, player: f.player, sb: f.sb_xg, ours: f.gbm_xg, contributions: f.shap });
      }
      upd();
    },
  });

  L4.steps.push({
    id: "fin", title: "Skill or luck?", flow: 5,
    brief: `<p>"8 goals from 3.2 xG, elite finisher!" Is it? Model goals as Poisson(θ × xG) with a prior on the finishing multiplier θ, and you get a <b>posterior</b> that shrinks small samples towards average.</p><p>In our data, a player's over-performance in one random half of his shots predicts the other half with correlation <b>≈ 0.01</b>: mostly noise. Play with sample size and prior to feel it.</p>`,
    tasks: [{ id: "rash", t: "Load Marcus Rashford from the list" }, { id: "prior", t: "Loosen the prior to sd ≥ 0.30: what changes?" }, { id: "big", t: "Keep the ratio but grow the sample to 20+ xG" }],
    code: `# goals ~ Poisson(theta * xG),  theta ~ Gamma(a, b)\npost_mean = (a + goals) / (b + xG)\n\nfinishing.shrink(players, prior_sd=0.15)\nfinishing.split_half_reliability(shots)     # 0.01 in this data`,
    render(api) {
      const d = api.D.l4;
      const s = { g: 8, x: 3.2, sd: 0.15 };
      const gS = K.slider({ label: "Goals", min: 0, max: 40, value: s.g, onInput: (v) => { s.g = v; upd(); } });
      const xS = K.slider({ label: "xG", min: 1, max: 30, step: 0.1, value: s.x, fmt: (v) => v.toFixed(1), onInput: (v) => { s.x = v; upd(); } });
      const pS = K.slider({ label: "Prior sd", min: 0.05, max: 0.5, step: 0.01, value: s.sd, fmt: (v) => v.toFixed(2), onInput: (v) => { s.sd = v; if (v >= 0.3) api.done("prior"); upd(); } });
      api.row(gS, xS, pS);
      const [a, b] = api.split();
      const list = h("div", { class: "card", style: { height: "100%" } });
      b.append(list);
      list.append(h("h4", {}, "Top 12 by raw goals ÷ xG (click to load)"));
      const lb = h("div");
      list.append(lb);
      K.bars(lb, d.finishers.map((f) => ({ label: f.name, sub: `${f.goals}G / ${f.xg.toFixed(1)}xG`, value: f.raw_ratio, f })), {
        fmt: (v) => v.toFixed(2) + "×",
        onClick: (it) => { s.g = it.f.goals; s.x = +it.f.xg.toFixed(1); gS.set(s.g); xS.set(s.x); if (it.f.name.includes("Rashford")) api.done("rash"); upd(); },
      });
      let post;
      const ch = K.mount(a, (W, H) => {
        const m = { l: 40, r: 14, t: 28, b: 36 };
        const xs = K.scale(0, 3, m.l, W - m.r);
        const ymax = Math.max(...Array.from({ length: 150 }, (_, i) => M.gammaPdf(0.02 + i * 0.02, post.a, post.b))) * 1.08;
        const ys = K.scale(0, ymax, H - m.b, m.t);
        let g = K.axes(W, H, m, xs, ys, { xl: "finishing multiplier θ (1 = average)", yl: "posterior density", yt: [] });
        let p = "", pr = "", area = `M${xs(post.lo)} ${ys(0)}`;
        for (let x = 0.01; x <= 3; x += 0.01) {
          p += (p ? "L" : "M") + xs(x) + " " + ys(M.gammaPdf(x, post.a, post.b));
          pr += (pr ? "L" : "M") + xs(x) + " " + ys(Math.min(ymax, M.gammaPdf(x, post.a0, post.b0)));
          if (x >= post.lo && x <= post.hi) area += `L${xs(x)} ${ys(M.gammaPdf(x, post.a, post.b))}`;
        }
        area += `L${xs(post.hi)} ${ys(0)}Z`;
        g += `<path d="${area}" fill="rgba(200,255,46,.14)"/><path d="${pr}" fill="none" stroke="rgba(238,244,234,.35)" stroke-dasharray="5 4"/><path d="${p}" fill="none" stroke="${LIME}" stroke-width="3"/>`;
        const raw = s.g / s.x;
        g += `<line x1="${xs(Math.min(3, raw))}" x2="${xs(Math.min(3, raw))}" y1="${m.t}" y2="${H - m.b}" stroke="${CORAL}" stroke-width="2"/><text x="${xs(Math.min(3, raw)) - 6}" y="${m.t + 12}" text-anchor="end" class="lbl" fill="${CORAL}">raw ${raw.toFixed(2)}×</text>`;
        g += `<line x1="${xs(d.league_mean)}" x2="${xs(d.league_mean)}" y1="${m.t}" y2="${H - m.b}" stroke="rgba(238,244,234,.4)"/><text x="${xs(d.league_mean) + 4}" y="${H - m.b - 6}" class="lbl">average</text>`;
        g += `<text x="${W - m.r}" y="${m.t + 12}" text-anchor="end" fill="#a2b8a8" font-size="11.5">dashed = prior · lime = posterior · band = 90%</text>`;
        return `<svg width="${W}" height="${H}">${g}</svg>`;
      });
      function upd() {
        post = M.posterior(s.g, s.x, d.league_mean, s.sd);
        ch.redraw();
        api.read([{ k: "Raw ratio", v: (s.g / s.x).toFixed(2) + "×", c: "away" }, { k: "Shrunk", v: post.mean.toFixed(2) + "×", c: "hi" }, { k: "90% interval", v: `${post.lo.toFixed(2)}–${post.hi.toFixed(2)}` }, { k: "P(above avg)", v: K.pct(post.above) }]);
        api.ctx({ goals: s.g, xg: s.x, priorSd: s.sd, rawRatio: +(s.g / s.x).toFixed(2), posteriorMean: +post.mean.toFixed(2), interval: [+post.lo.toFixed(2), +post.hi.toFixed(2)], splitHalfReliability: d.split_half });
        if (s.x >= 20 && Math.abs(s.g / s.x - 2.5) < 0.6) api.done("big");
      }
      upd();
    },
  });

  L4.steps.push({
    id: "quiz", title: "Full-time quiz", flow: 5, brief: "<p>Lock in Level 4.</p>",
    tasks: [{ id: "q1", t: "Question 1" }, { id: "q2", t: "Question 2" }, { id: "q3", t: "Question 3" }],
    quiz: [
      { q: "Why group cross-validation folds by match?", o: ["It's faster", "Shots from one match share context; mixing them leaks information and flatters the model", "StatsBomb requires it"], a: 1, why: "Grouped folds keep each match entirely in train or test." },
      { q: "Our model's calibration curve sits on the diagonal. What does that mean?", o: ["It has a high AUC", "When it says 0.2, about 20% of those shots go in", "It never misses"], a: 1, why: "Calibration checks predicted probabilities against observed frequencies." },
      { q: "A striker has 8 goals from 3.2 xG. Best statement?", o: ["Elite finisher", "Likely above average, but the interval easily includes average; more shots needed", "Bad xG model"], a: 1, why: "Shrinkage and split-half reliability (≈0.01) say small samples are mostly noise." },
    ],
  });

  // ================================================================== LEVEL 5 · xT and VAEP
  const L5 = {
    id: "l5", name: "Valuing actions: xT & VAEP", short: "Value", tag: "1.36M actions", data: ["l5"],
    flow: ["Moves", "Zones", "Transitions", "Iterate", "xT", "Actions", "VAEP"],
    steps: [],
  };
  const grid16 = (P, vals, nx, ny, colorFn, annotate, sel) => {
    let g = "";
    const cw = 120 / nx, chh = 80 / ny;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const v = vals[j * nx + i];
      const [a, b] = P.map(i * cw, j * chh), [c, e] = P.map((i + 1) * cw, (j + 1) * chh);
      const x = Math.min(a, c), y = Math.min(b, e), w = Math.abs(c - a), hh = Math.abs(e - b);
      g += `<rect x="${x + 0.5}" y="${y + 0.5}" width="${w - 1}" height="${hh - 1}" rx="2" fill="${colorFn(v)}" ${sel === j * nx + i ? `stroke="${LIME}" stroke-width="2.5"` : ""}/>`;
      if (annotate && w > 30) g += `<text x="${x + w / 2}" y="${y + hh / 2 + 4}" text-anchor="middle" font-size="10" font-family="JetBrains Mono" fill="${v > 0.09 ? "#06110b" : "rgba(238,244,234,.7)"}">${v.toFixed(2)}</text>`;
    }
    return g;
  };
  const xtColor = (v) => limeRamp(Math.sqrt(v / 0.26));

  L5.steps.push({
    id: "zones", title: "Where do moves go?", flow: 2,
    brief: `<p>Expected Threat cuts the pitch into a <b>16 × 12 grid</b>. From ~1M open-play actions we learn, for every zone: how often teams <b>shoot</b> there (s), how often those shots score (g), how often they <b>move</b> the ball (m), and <b>where successful moves go</b> (T).</p><p>Click a zone to see its moves. Arrow width = probability.</p>`,
    tasks: [{ id: "box", t: "Click a zone inside the penalty box" }, { id: "own", t: "Click a zone in your own half" }],
    code: `xt = ExpectedThreat(nx=16, ny=12).fit(events)\nxt.shot_prob     # s(z)\nxt.goal_prob     # g(z)\nxt.move_prob     # m(z)\nxt.transition    # T[z, z'] = successful moves z->z' / all moves from z`,
    render(api) {
      const d = api.D.l5, X = M.xt(d);
      let sel = X.zone(80, 30);
      const el = api.box();
      const pitch = K.pitch(el, {
        under: (P) => grid16(P, d.grid, d.nx, d.ny, (v) => `rgba(200,255,46,${(0.03 + 0.25 * Math.sqrt(v / 0.26)).toFixed(3)})`, false, sel),
        draw: (P) => {
          const cw = 120 / d.nx, chh = 80 / d.ny;
          const ci = sel % d.nx, cj = Math.floor(sel / d.nx);
          const [sx, sy] = [ci * cw + cw / 2, cj * chh + chh / 2];
          const top = X.rows[sel].slice().sort((a, b) => b[1] - a[1]).slice(0, 14);
          const mx = top[0] ? top[0][1] : 1;
          let g = "";
          for (const [j, v] of top) {
            if (j === sel) continue;
            const ex = (j % d.nx) * cw + cw / 2, ey = Math.floor(j / d.nx) * chh + chh / 2;
            g += LV.arrow(P, sx, sy, ex, ey, LIME, 1 + 6 * v / mx, 0.35 + 0.6 * v / mx);
          }
          g += LV.dot(P, sx, sy, 7, "#eef4ea", 'stroke="#06110b" stroke-width="2"');
          return g;
        },
      });
      el.addEventListener("click", (e) => {
        const P = pitch.P(); if (!P) return;
        const r = el.getBoundingClientRect();
        const [x, y] = P.inv(e.clientX - r.left, e.clientY - r.top);
        if (x < 0 || x > 120 || y < 0 || y > 80) return;
        sel = X.zone(x, y);
        if (x >= 102 && y >= 18 && y <= 62) api.done("box");
        if (x < 60) api.done("own");
        upd();
      });
      function upd() {
        pitch.redraw();
        const keep = X.rows[sel].reduce((s, [, v]) => s + v, 0);
        api.read([{ k: "Shoot s", v: K.pct(d.s[sel], 1) }, { k: "Score g", v: K.pct(d.g[sel], 1) }, { k: "Move m", v: K.pct(d.m[sel], 1) }, { k: "Move succeeds", v: K.pct(keep, 0) }, { k: "xT", v: d.grid[sel].toFixed(3), c: "hi" }]);
        api.ctx({ zone: sel, s: d.s[sel], g: d.g[sel], m: d.m[sel], xt: d.grid[sel] });
      }
      upd();
    },
  });

  L5.steps.push({
    id: "iter", title: "Value iteration", flow: 3,
    brief: `<p>Now solve <code>xT(z) = s·g + m·Σ T(z→z′)·xT(z′)</code> by starting from zero and substituting repeatedly. Each iteration lets threat flow <b>one more pass</b> back from where shots happen.</p><p>This runs live in your browser on the real matrices: watch the edge of the box light up, then midfield.</p>`,
    tasks: [{ id: "one", t: "Set iteration 1: only shooting counts" }, { id: "conv", t: "Play until it converges" }],
    code: `xt = np.zeros(n_zones)\nfor it in range(100):\n    new = s * g + m * (T @ xt)\n    if np.abs(new - xt).max() < 1e-6:\n        break\n    xt = new        # converges in ~46 iterations`,
    render(api) {
      const d = api.D.l5, X = M.xt(d);
      let it = 0, vals = X.iterate(0), playing = false, raf;
      const sl = K.slider({ label: "Iteration", min: 0, max: d.iterations, value: 0, onInput: (v) => { it = v; if (v === 1) api.done("one"); upd(); } });
      const play = K.btn("▶ Play", () => { playing = !playing; play.textContent = playing ? "❚❚" : "▶ Play"; if (playing) { if (it >= d.iterations) it = 0; loop(); } });
      api.row(play, sl);
      const el = api.box();
      const pitch = K.pitch(el, { under: (P) => grid16(P, vals, d.nx, d.ny, xtColor, true, null) });
      function upd() {
        vals = X.iterate(it);
        pitch.redraw();
        const mx = Math.max(...vals), mid = vals[X.zone(70, 40)];
        api.read([{ k: "Iteration", v: String(it), c: "hi" }, { k: "Max xT", v: mx.toFixed(3) }, { k: "Midfield xT", v: mid.toFixed(4) }]);
        api.ctx({ iteration: it, maxXT: mx, midfieldXT: mid });
        if (it >= d.iterations) api.done("conv");
      }
      function loop() { if (!playing) return; it = Math.min(d.iterations, it + 1); sl.set(it); upd(); if (it >= d.iterations) { playing = false; play.textContent = "▶ Play"; return; } raf = setTimeout(loop, 140); }
      api.cleanup(() => { playing = false; clearTimeout(raf); });
      upd();
    },
  });

  L5.steps.push({
    id: "rate", title: "Rate a pass with xT", flow: 4,
    brief: `<p>A successful pass or carry earns <b>xT(end) − xT(start)</b>: how much more dangerous possession became. Drag the pass. Sideways passes in midfield are worth almost nothing; a ball into the six-yard box is worth a lot; a back-pass costs value.</p><p>Below the pitch: Argentina's real counter for Di María's goal, rated the same way.</p>`,
    tasks: [{ id: "big", t: "Make a pass worth more than <b>+0.10</b> xT" }, { id: "neg", t: "Make a pass that <b>loses</b> threat" }],
    code: `ev["xt_added"] = xt.value(ev.end_x, ev.end_y) - xt.value(ev.x, ev.y)\nplayer_xt90 = ev.groupby("player_id")["xt_added"].sum() / minutes * 90`,
    render(api) {
      const d = api.D.l5, X = M.xt(d);
      const p = { s: { x: 70, y: 50 }, e: { x: 98, y: 44 } };
      const el = api.box();
      const pitch = K.pitch(el, {
        under: (P) => grid16(P, d.grid, d.nx, d.ny, xtColor, false, null),
        draw: (P) => {
          const v = X.value(p.e.x, p.e.y) - X.value(p.s.x, p.s.y);
          let g = LV.arrow(P, p.s.x, p.s.y, p.e.x, p.e.y, v >= 0 ? "#eef4ea" : CORAL, 3.5, 1);
          g += LV.dot(P, p.s.x, p.s.y, 9, BLUE, 'stroke="#eef4ea" stroke-width="2" class="grab"') + LV.dot(P, p.e.x, p.e.y, 9, "#eef4ea", 'stroke="#06110b" stroke-width="2" class="grab"');
          g += LV.text(P, p.e.x + 2, p.e.y - 3, (v >= 0 ? "+" : "") + v.toFixed(3) + " xT", `font-size="17" fill="${v >= 0 ? LIME : CORAL}"`);
          for (const a of d.sequence.filter((a) => a.xt != null)) g += LV.arrow(P, a.x, a.y, a.ex, a.ey, "rgba(124,192,245,.55)", 1.6, 0.7);
          return g;
        },
      });
      K.drag(el, pitch.P, () => [{ id: "s", ...p.s, r: 3 }, { id: "e", ...p.e, r: 3 }], (id, x, y) => { p[id] = { x, y }; upd(); });
      function upd() {
        const a = X.value(p.s.x, p.s.y), b = X.value(p.e.x, p.e.y);
        pitch.redraw();
        api.read([{ k: "xT start", v: a.toFixed(3) }, { k: "xT end", v: b.toFixed(3) }, { k: "xT added", v: (b - a >= 0 ? "+" : "") + (b - a).toFixed(3), c: b - a >= 0 ? "hi" : "away" }]);
        api.ctx({ start: p.s, end: p.e, xtAdded: +(b - a).toFixed(4) });
        if (b - a > 0.1) api.done("big");
        if (b - a < -0.002) api.done("neg");
      }
      upd();
    },
  });

  L5.steps.push({
    id: "vaep", title: "VAEP: a goal, action by action", flow: 6,
    brief: `<p><b>VAEP</b> values every on-ball action by how it changes two probabilities, estimated by gradient-boosted models trained on 1.36M actions: <b>P(score)</b> and <b>P(concede)</b> in the next 10 actions.</p><p>Step through Argentina's 36th-minute counter. Watch P(score) climb from 0.5% to 25% at Mac Allister's final ball, then the shot.</p>`,
    tasks: [{ id: "all", t: "Step through every action to the goal" }, { id: "best", t: "Click the action that added the most value" }],
    code: `actions = vaep.to_actions(events)            # SPADL-style actions\nX, y = vaep.features(actions), vaep.labels(actions)\nprobs = vaep.fit_predict(X, y, groups=actions.match_id)\nvalues = vaep.value(actions, probs)          # offensive + defensive`,
    render(api) {
      const seq = api.D.l5.sequence;
      let k = 0, clickedBest = false;
      const prev = K.btn("← Back", () => { k = Math.max(0, k - 1); upd(); }), nxt = K.btn("Next action →", () => { k = Math.min(seq.length - 1, k + 1); upd(); }, "go");
      api.row(prev, nxt, h("span", { class: "hint" }, "Argentina 2–0 France, 36'"));
      const [a, b] = api.split();
      const pitch = K.pitch(a, {
        draw: (P) => {
          let g = "";
          seq.slice(0, k + 1).forEach((s, i) => {
            const on = i === k;
            g += LV.arrow(P, s.x, s.y, s.ex, s.ey, on ? LIME : "rgba(124,192,245,.65)", on ? 3.5 : 2, 1);
            g += LV.dot(P, s.x, s.y, on ? 8 : 5, BLUE, 'stroke="#eef4ea" stroke-width="1.5"');
            if (on) g += LV.text(P, s.x - 2, s.y - 3.5, LV.short(s.player));
          });
          return g;
        },
      });
      const right = h("div", { style: { height: "100%", display: "flex", flexDirection: "column", gap: "8px" } });
      b.append(right);
      const chartEl = h("div", { style: { flex: "1", minHeight: "150px", position: "relative" } });
      const card = h("div", { class: "card", style: { flex: "none" } });
      right.append(chartEl, card);
      const best = seq.reduce((bi, s, i) => (s.v > seq[bi].v ? i : bi), 0);
      let geo;
      const ch = K.mount(chartEl, (W, H) => {
        const m = { l: 40, r: 10, t: 22, b: 26 };
        const bw = (W - m.l - m.r) / seq.length;
        const ys = K.scale(0, 1, H - m.b, m.t);
        geo = { m, bw };
        let g = K.axes(W, H, m, K.scale(0, seq.length, m.l, W - m.r), ys, { yl: "P(score) after action", yt: [0, 0.25, 0.5, 0.75, 1], yf: (v) => Math.round(v * 100) + "%", xt: [] });
        seq.forEach((s, i) => {
          const x = m.l + i * bw;
          const on = i <= k;
          g += `<rect x="${x + 3}" y="${ys(s.ps)}" width="${bw - 6}" height="${ys(0) - ys(s.ps)}" rx="3" fill="${i === k ? LIME : on ? "rgba(200,255,46,.45)" : "rgba(238,244,234,.12)"}"/>`;
          g += `<text x="${x + bw / 2}" y="${H - 8}" text-anchor="middle" fill="#a2b8a8" font-size="11" font-family="JetBrains Mono">${i + 1}</text>`;
          if (on) g += `<text x="${x + bw / 2}" y="${ys(s.ps) - 5}" text-anchor="middle" class="lbl" font-size="11">${(s.v >= 0 ? "+" : "") + s.v.toFixed(3)}</text>`;
        });
        return `<svg width="${W}" height="${H}">${g}</svg>`;
      });
      chartEl.addEventListener("click", (e) => {
        if (!geo) return;
        const r = chartEl.getBoundingClientRect();
        const i = Math.floor((e.clientX - r.left - geo.m.l) / geo.bw);
        if (i >= 0 && i < seq.length) { k = i; if (i === best) clickedBest = true; upd(); }
      });
      function upd() {
        const s = seq[k];
        pitch.redraw(); ch.redraw();
        card.innerHTML = "";
        card.append(h("h4", {}, `${k + 1}/${seq.length} · ${s.player} · ${s.type}`), h("div", { style: { fontSize: "14px" } }, `P(score) ${K.pct(s.ps, 1)} · P(concede) ${K.pct(s.pc, 2)} · offensive ${s.off >= 0 ? "+" : ""}${s.off.toFixed(4)} · defensive ${s.def >= 0 ? "+" : ""}${s.def.toFixed(4)}` + (s.xt != null ? ` · xT ${s.xt >= 0 ? "+" : ""}${s.xt.toFixed(3)}` : "")));
        api.read([{ k: "Action", v: `${k + 1} · ${s.type}` }, { k: "P(score)", v: K.pct(s.ps, 1), c: "hi" }, { k: "VAEP", v: (s.v >= 0 ? "+" : "") + s.v.toFixed(4) }]);
        api.ctx({ action: k + 1, player: s.player, type: s.type, pScore: s.ps, pConcede: s.pc, vaep: s.v });
        prev.disabled = k === 0; nxt.disabled = k === seq.length - 1;
        if (k === seq.length - 1) api.done("all");
        if (clickedBest) api.done("best");
      }
      upd();
    },
  });

  L5.steps.push({
    id: "board", title: "Leaderboards & blind spots", flow: 6,
    brief: `<p>Sum VAEP per player per 90 and you get a ranking of on-ball contribution. Premier League 2015/16: <b>Payet, Mahrez, Agüero, De Bruyne, Tadić</b>. Sensible.</p><p>Now the pro skill: <b>read it critically</b>. Why is a goalkeeper 8th? Click him. Then switch to tournaments and ask what 400 minutes can tell you.</p>`,
    tasks: [{ id: "kasper", t: "Click Kasper Schmeichel and read why he ranks so high" }, { id: "tour", t: "Switch to the tournament leaderboard" }],
    code: `ratings = actions.groupby("player_id")[["offensive_value", "defensive_value",\n                                        "vaep_value"]].sum()\nratings = ratings.join(minutes).query("minutes >= 1800")\nratings["vaep90"] = ratings.vaep_value / ratings.minutes * 90`,
    render(api) {
      const d = api.D.l5;
      let which = "pl", pick = null;
      api.row(K.seg({ label: "Board", options: [["pl", "Premier League 15/16"], ["tour", "Tournaments (400'+)"]], value: which, onChange: (v) => { which = v; pick = null; if (v === "tour") api.done("tour"); upd(); } }),
        h("span", { class: "legend" }, h("span", {}, h("i", { style: { background: BLUE } }), "offensive"), h("span", {}, h("i", { style: { background: CORAL } }), "defensive")));
      const [a, b] = api.split();
      const list = h("div", { class: "card", style: { height: "100%" } });
      a.append(list);
      const card = h("div", { class: "card", style: { height: "100%" } });
      b.append(card);
      function upd() {
        const rows = which === "pl" ? d.vaep_pl : d.vaep_tour;
        list.innerHTML = "";
        const mx = Math.max(...rows.map((r) => r.offensive_value_p90 + Math.max(0, r.defensive_value_p90)));
        rows.forEach((r) => {
          const row = h("div", { class: "bar click" + (pick === r ? " hi" : ""), style: { gridTemplateColumns: "minmax(0,1.3fr) minmax(0,1.5fr) auto" } },
            h("span", { class: "bl" }, r.name, h("small", {}, " " + r.team)),
            h("span", { class: "bt", style: { display: "flex" } }, h("i", { style: { width: (Math.max(0, r.offensive_value_p90) / mx) * 100 + "%", background: BLUE, borderRadius: "4px 0 0 4px" } }), h("i", { style: { width: (Math.max(0, r.defensive_value_p90) / mx) * 100 + "%", background: CORAL, borderRadius: "0 4px 4px 0" } })),
            h("span", { class: "bv" }, r.vaep_value_p90.toFixed(3)));
          row.onclick = () => { pick = r; if (r.name.includes("Schmeichel")) api.done("kasper"); upd(); };
          list.append(row);
        });
        card.innerHTML = "";
        if (!pick) {
          card.append(h("h4", {}, "Value by action type (all 1.36M actions)"));
          const t = h("div"); card.append(t);
          K.table(t, [{ k: "type_name", t: "Action" }, { k: "mean", t: "Mean", num: true, f: (v) => v.toFixed(4) }, { k: "sum", t: "Total", num: true, f: (v) => v.toFixed(0) }, { k: "count", t: "Count", num: true, f: (v) => v.toLocaleString() }], d.by_type);
        } else {
          const gk = pick.name.includes("Schmeichel");
          card.append(h("h4", {}, `${pick.name} · ${pick.team}`),
            h("div", { style: { font: "900 44px var(--disp)", color: LIME } }, pick.vaep_value_p90.toFixed(3) + " / 90"),
            h("p", {}, `Offensive ${pick.offensive_value_p90.toFixed(3)} · defensive ${pick.defensive_value_p90.toFixed(3)} · ${Math.round(pick.minutes)} minutes`),
            h("p", { class: gk ? "tip" : "hint" }, gk ? "Blind spot: after an opponent's missed shot, the next action is usually the keeper's goal kick. Danger disappears, so VAEP credits whoever acts at that moment: the keeper. Goal kicks average +0.018 each. It's a property of the method, not proof Schmeichel was the league's 8th-best player." : which === "tour" ? "Tournament samples are 400–1,000 minutes. Big per-90 numbers here are as much about a few great matches as about the player." : "Offensive value dominates for attackers. Off-ball work (runs, pressing without a tackle) is invisible to any event-based model."));
        }
        api.read([{ k: "Board", v: which === "pl" ? "PL 15/16" : "Tournaments" }, { k: "#1", v: rows[0].name, c: "hi" }, { k: "VAEP/90", v: rows[0].vaep_value_p90.toFixed(3) }]);
        api.ctx({ board: which, top5: rows.slice(0, 5).map((r) => r.name), picked: pick?.name });
      }
      upd();
    },
  });

  L5.steps.push({
    id: "quiz", title: "Full-time quiz", flow: 6, brief: "<p>Lock in Level 5.</p>",
    tasks: [{ id: "q1", t: "Question 1" }, { id: "q2", t: "Question 2" }, { id: "q3", t: "Question 3" }],
    quiz: [
      { q: "Why does xT give a tackle zero credit?", o: ["Tackles are bad", "xT only values moves of the ball (passes, carries) by where they go", "Tackles have no location"], a: 1, why: "xT is a function of ball location; defensive actions don't move the ball between zones." },
      { q: "VAEP's first models predicted half the real scoring rate on new matches. The cause?", o: ["Too little data", "An over-flexible model memorised rare positives; fixed with stronger regularisation, checked by mean prediction vs base rate", "A bug in SPADL"], a: 1, why: "With rare targets, always compare the held-out mean prediction to the base rate." },
      { q: "A goalkeeper ranks 8th by VAEP. Best response?", o: ["Sign him", "Investigate which actions drive it: goal kicks after missed shots inflate keeper value", "Delete keepers"], a: 1, why: "Read leaderboards critically and find the mechanism behind surprises." },
    ],
  });

  // ================================================================== LEVEL 6 · tracking
  const L6 = {
    id: "l6", name: "Tracking data", short: "Tracking", tag: "25 fps", data: ["l6"],
    flow: ["Frames", "Orient", "Velocity", "Physical", "Control", "Space value"],
    steps: [],
  };
  LV.clip = () => {
    if (LV._clip) return LV._clip;
    const d = D().l6;
    const frames = d.frames.map((r) => {
      const pl = d.ids.map((id, i) => { const o = 4 + i * 4; return { id, x: r[o], y: r[o + 1], vx: r[o + 2], vy: r[o + 3], home: id.startsWith("Home"), gk: id === d.gk.Home || id === d.gk.Away }; }).filter((p) => p.x != null);
      return { f: r[0], t: r[1], ball: { x: r[2], y: r[3] }, pl };
    });
    LV._clip = frames;
    return frames;
  };
  const trackDraw = (P, fr, opt = {}) => {
    let g = "";
    if (opt.trails) {
      const fs = LV.clip();
      const i0 = fs.indexOf(fr);
      for (const p of fr.pl) {
        const pts = fs.slice(Math.max(0, i0 - 14), i0 + 1).map((f) => f.pl.find((q) => q.id === p.id)).filter(Boolean).map((q) => P.map(q.x, q.y).join(","));
        if (pts.length > 1) g += `<polyline points="${pts.join(" ")}" fill="none" stroke="${p.home ? BLUE : CORAL}" stroke-opacity=".45" stroke-width="2"/>`;
      }
    }
    for (const p of fr.pl) {
      const [x, y] = P.map(p.x, p.y);
      if (opt.vel && p.vx != null) { const [x2, y2] = P.map(p.x + p.vx, p.y + p.vy); g += `<line x1="${x}" y1="${y}" x2="${x2}" y2="${y2}" stroke="${p.home ? "#7cc0f5" : "#ff8e66"}" stroke-width="2.2" marker-end="url(#ah)"/>`; }
      g += `<circle cx="${x}" cy="${y}" r="${opt.sel === p.id ? 10 : 7.5}" fill="${p.home ? BLUE : CORAL}" stroke="${opt.sel === p.id ? LIME : p.gk ? "#ffd23f" : "#06110b"}" stroke-width="${opt.sel === p.id || p.gk ? 3 : 1.5}" class="${opt.grab ? "grab" : ""}"/>`;
      if (opt.labels) g += `<text x="${x}" y="${y - 11}" text-anchor="middle" font-size="10" class="lbl">${esc(p.id.split("_")[1])}</text>`;
    }
    if (fr.ball.x != null) { const [bx, by] = P.map(fr.ball.x, fr.ball.y); g += `<circle cx="${bx}" cy="${by}" r="5" fill="#eef4ea" stroke="#06110b" stroke-width="2"/>`; }
    return g;
  };

  L6.steps.push({
    id: "watch", title: "Watch the data move", flow: 0,
    brief: `<p>Event data sees ~3,500 moments a match. <b>Tracking data</b> sees every player and the ball <b>25 times a second</b>: about 140,000 frames. This clip is the 15 seconds before the home side's first goal in Metrica's sample game 2.</p><p>footlab already did the boring-but-critical part: metres on a 106 × 68 pitch, and the <b>home team always attacking right</b> (teams swap ends at half-time).</p>`,
    tasks: [{ id: "play", t: "Play the clip" }, { id: "vel", t: "Turn on velocity arrows (1 second ahead)" }, { id: "trail", t: "Turn on trails to see the runs" }],
    code: `tr = metrica.tracking(2)          # 141,156 frames x 56 columns\ntr.loc[12180, ["Home_10_x", "Home_10_y", "ball_x", "ball_y"]]\n\n# home always attacks towards x = 106 (footlab flips the halves)`,
    render(api) {
      const fs = LV.clip(), d = api.D.l6;
      let i = 0, playing = false, vel = false, trails = false, raf;
      const play = K.btn("▶ Play", () => { playing = !playing; play.textContent = playing ? "❚❚ Pause" : "▶ Play"; if (playing) { api.done("play"); if (i >= fs.length - 1) i = 0; loop(); } });
      const sl = K.slider({ label: "Time", min: 0, max: fs.length - 1, value: 0, fmt: (v) => (fs[v].t - fs[0].t).toFixed(1) + "s", onInput: (v) => { i = v; upd(); } });
      api.row(play, sl, K.toggle({ label: "Velocity", value: false, onChange: (v) => { vel = v; if (v) api.done("vel"); upd(); } }), K.toggle({ label: "Trails", value: false, onChange: (v) => { trails = v; if (v) api.done("trail"); upd(); } }));
      const el = api.box();
      const pitch = K.pitch(el, { kind: "tr", draw: (P) => trackDraw(P, fs[i], { vel, trails, labels: true }) });
      let last = 0;
      function loop(ts) {
        if (!playing) return;
        if (!ts || ts - last > 76) { last = ts || 0; i++; if (i >= fs.length) { i = fs.length - 1; playing = false; play.textContent = "▶ Play"; } sl.set(i); upd(); }
        if (playing) raf = requestAnimationFrame(loop);
      }
      api.cleanup(() => { playing = false; cancelAnimationFrame(raf); });
      function upd() {
        pitch.redraw();
        const fr = fs[i];
        const ev = d.events.filter((e) => e.frame <= fr.f).slice(-1)[0];
        api.read([{ k: "Frame", v: String(fr.f) }, { k: "Clock", v: (fr.t / 60).toFixed(0) + ":" + String(Math.floor(fr.t % 60)).padStart(2, "0") }, { k: "Last event", v: ev ? `${ev.type}${ev.subtype ? " · " + ev.subtype : ""}` : "–", c: ev && ev.type === "SHOT" ? "hi" : "" }, { k: "From", v: ev ? ev.from.replace("Player", "#") : "–" }]);
        api.ctx({ frame: fr.f, secondsIntoClip: +(fr.t - fs[0].t).toFixed(1), lastEvent: ev });
      }
      upd();
    },
  });

  L6.steps.push({
    id: "speed", title: "Speed, sprints, distance", flow: 3,
    brief: `<p>Velocity = change in position ÷ time, smoothed with a <b>Savitzky–Golay</b> filter so tracking noise doesn't become fake sprints. From speed come the physical metrics coaches and sports scientists use: <b>distance</b>, <b>high-speed running</b> (&gt;5.5 m/s), <b>sprints</b> (&gt;7 m/s for 1 s+).</p><p>Click a player on the pitch to see their speed through the clip, and their full-match numbers.</p>`,
    tasks: [{ id: "pick", t: "Click a player on the pitch" }, { id: "fast", t: "Find the player who hits sprint speed in this clip" }],
    code: `tv = kinematics.add_velocities(tr)        # Savitzky-Golay, window 7\nphys = kinematics.physical_summary(tv)\n# distance_km, hsr_m (>5.5 m/s), sprint_m (>7 m/s), sprints, top_speed_kmh`,
    render(api) {
      const fs = LV.clip(), d = api.D.l6;
      const fi = fs.findIndex((f) => f.f >= d.assist_frame) - 20;
      let sel = api.D.l6.gk.Home;
      const [a, b] = api.split();
      const pitch = K.pitch(a, { kind: "tr", draw: (P) => trackDraw(P, fs[Math.max(0, fi)], { sel, labels: true }) });
      a.addEventListener("click", (e) => {
        const P = pitch.P(); if (!P) return;
        const r = a.getBoundingClientRect();
        const p = LV.nearest(P, fs[Math.max(0, fi)].pl, e.clientX - r.left, e.clientY - r.top, (p) => [p.x, p.y], 20);
        if (p) { sel = p.id; api.done("pick"); upd(); }
      });
      const right = h("div", { style: { height: "100%", display: "flex", flexDirection: "column", gap: "8px" } });
      b.append(right);
      const chartEl = h("div", { style: { flex: "1", minHeight: "160px" } });
      const card = h("div", { class: "card", style: { flex: "none", maxHeight: "48%" } });
      right.append(chartEl, card);
      const ch = K.mount(chartEl, (W, H) => {
        const m = { l: 36, r: 10, t: 22, b: 28 };
        const xs = K.scale(0, fs[fs.length - 1].t - fs[0].t, m.l, W - m.r), ys = K.scale(0, 9, H - m.b, m.t);
        let g = K.axes(W, H, m, xs, ys, { xl: "seconds", yl: `${sel} speed (m/s)`, yt: [0, 3, 5.5, 7, 9] });
        for (const [v, lab] of [[5.5, "HSR"], [7, "sprint"]]) g += `<line x1="${m.l}" x2="${W - m.r}" y1="${ys(v)}" y2="${ys(v)}" stroke="${v === 7 ? CORAL : "#ffd23f"}" stroke-dasharray="5 4"/><text x="${W - m.r - 4}" y="${ys(v) - 4}" text-anchor="end" fill="${v === 7 ? CORAL : "#ffd23f"}" font-size="11">${lab}</text>`;
        let p = "";
        fs.forEach((f) => { const q = f.pl.find((x) => x.id === sel); if (q && q.vx != null) p += (p ? "L" : "M") + xs(f.t - fs[0].t) + " " + ys(Math.min(9, Math.hypot(q.vx, q.vy))); });
        g += `<path d="${p}" fill="none" stroke="${LIME}" stroke-width="2.5"/>`;
        return `<svg width="${W}" height="${H}">${g}</svg>`;
      });
      function upd() {
        pitch.redraw(); ch.redraw();
        const top = Math.max(...fs.map((f) => { const q = f.pl.find((x) => x.id === sel); return q && q.vx != null ? Math.hypot(q.vx, q.vy) : 0; }));
        const ph = d.physical.find((r) => r.player === sel);
        card.innerHTML = "";
        card.append(h("h4", {}, `${sel} · full match`));
        const t = h("div"); card.append(t);
        if (ph) K.table(t, [{ k: "k", t: "Metric" }, { k: "v", t: "Value", num: true }], [{ k: "Minutes", v: ph.minutes.toFixed(0) }, { k: "Distance", v: ph.distance_km.toFixed(2) + " km" }, { k: "High-speed running", v: Math.round(ph.hsr_m) + " m" }, { k: "Sprints", v: String(ph.sprints) }, { k: "Top speed", v: ph.top_speed_kmh.toFixed(1) + " km/h" }]);
        api.read([{ k: "Player", v: sel, c: "hi" }, { k: "Top speed (clip)", v: (top * 3.6).toFixed(1) + " km/h" }, { k: "Distance (match)", v: ph ? ph.distance_km.toFixed(1) + " km" : "–" }]);
        api.ctx({ player: sel, clipTopSpeedMs: +top.toFixed(2), match: ph });
        if (top >= 7) api.done("fast");
      }
      upd();
    },
  });

  const pcColor = (v) => {
    // diverging: away coral (0) <-> neutral (0.5) <-> home blue (1)
    const t = Math.abs(v - 0.5) * 2, a = (0.08 + 0.6 * t).toFixed(3);
    return v >= 0.5 ? `rgba(47,154,232,${a})` : `rgba(242,96,47,${a})`;
  };
  L6.steps.push({
    id: "pc", title: "Who owns the space?", flow: 4,
    brief: `<p>Three models of space, each smarter than the last:</p><p><b>Voronoi</b>: the nearest player owns each spot. <b>Time-to-intercept</b>: whoever can <i>arrive</i> first, given a reaction time and their current velocity. <b>Pitch control</b> (Spearman 2018): arrival is uncertain and control builds over time, giving a <b>probability</b>.</p><p>Drag any player. Everything recomputes live, ~1,500 locations at once.</p>`,
    tasks: [{ id: "pcmode", t: "Switch to pitch control" }, { id: "drag", t: "Drag a defender and watch the space change" }, { id: "react", t: "Change the reaction time" }],
    code: `def pitch_control(frame, attacking, params):\n    tti = reaction_time + dist(target, pos + vel * reaction_time) / max_speed\n    # integrate: dP/dt = (1 - P_att - P_def) * P(arrived by t) * lambda\n    ...\n\nP, xs, ys = pitch_control.pitch_control(frame, "Home")`,
    render(api) {
      const fs = LV.clip(), d = api.D.l6;
      let fi = Math.max(0, fs.findIndex((f) => f.f >= d.assist_frame));
      let mode = "voronoi";
      const prm = { ...M.PC };
      let players = fs[fi].pl.map((p) => ({ ...p })), ball = { ...fs[fi].ball }, surf = null, ms = 0;
      const nx = 48, ny = 31;
      api.row(K.seg({ label: "Model", options: [["voronoi", "Voronoi"], ["tti", "Time-to-intercept"], ["pc", "Pitch control"]], value: mode, onChange: (v) => { mode = v; if (v === "pc") api.done("pcmode"); comp(); } }),
        K.slider({ label: "Reaction", min: 0.2, max: 1.5, step: 0.05, value: prm.react, fmt: (v) => v.toFixed(2) + "s", onInput: (v) => { prm.react = v; api.done("react"); comp(); } }),
        K.slider({ label: "Top speed", min: 3, max: 8, step: 0.25, value: prm.vmax, fmt: (v) => v + " m/s", onInput: (v) => { prm.vmax = v; comp(); } }),
        K.btn("↺ Reset frame", () => { players = fs[fi].pl.map((p) => ({ ...p })); comp(); }));
      const el = api.box();
      const pitch = K.pitch(el, {
        kind: "tr",
        under: (P) => {
          if (!surf) return "";
          let g = "";
          const cw = 106 / nx, chh = 68 / ny;
          for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
            const [a, b] = P.map(i * cw, (j + 1) * chh), [c, e] = P.map((i + 1) * cw, j * chh);
            g += `<rect x="${a}" y="${b}" width="${c - a + 0.4}" height="${e - b + 0.4}" fill="${pcColor(surf[j * nx + i])}"/>`;
          }
          return g;
        },
        draw: (P) => trackDraw(P, { pl: players, ball }, { vel: mode !== "voronoi", grab: true }),
      });
      K.drag(el, pitch.P, () => players.map((p, i) => ({ id: i, x: p.x, y: p.y, r: 2 })), (i, x, y) => { players[i].x = x; players[i].y = y; if (!players[i].home) api.done("drag"); comp(); });
      const comp = K.raf(() => {
        const t0 = performance.now();
        surf = M.control(players, ball, mode, prm, nx, ny);
        ms = performance.now() - t0;
        pitch.redraw();
        const share = surf.reduce((s, v) => s + v, 0) / surf.length;
        api.read([{ k: "Model", v: mode === "pc" ? "Pitch control" : mode === "tti" ? "Time-to-intercept" : "Voronoi" }, { k: "Home controls", v: K.pct(share), c: "home" }, { k: "Away controls", v: K.pct(1 - share), c: "away" }, { k: "Compute", v: ms.toFixed(0) + " ms" }]);
        api.ctx({ model: mode, reactionTime: prm.react, maxSpeed: prm.vmax, homeShare: +share.toFixed(3) });
      });
      comp();
    },
  });

  L6.steps.push({
    id: "space", title: "Value the space", flow: 5,
    brief: `<p>Not all space is equal: owning your own corner flag is worthless; owning the six-yard box is gold. Multiply <b>pitch control</b> by your Level 5 <b>xT surface</b> and you get the expected threat of the space the attackers own: an EPV-style idea built from your own models.</p><p>The timeline is computed frame by frame across the clip. Scrub it and find where the value peaks.</p>`,
    tasks: [{ id: "assist", t: "Scrub to the assist (the cross)" }, { id: "peak", t: "Find the frame where valuable space peaks" }],
    code: `value = xt.resample(nx, ny, flip_y=True)      # xT on the tracking grid\nP, xs, ys = pitch_control.pitch_control(frame, "Home")\nspace_value = (P * value).sum() / P.size`,
    render(api) {
      const fs = LV.clip(), d = api.D.l6;
      const nx = 32, ny = 21;
      const xtv = (x, y) => { const sx = (x / 106) * 120, sy = ((68 - y) / 68) * 80; const cx = Math.min(15, Math.floor(sx / 7.5)), cy = Math.min(11, Math.floor(sy / (80 / 12))); return d.xt_grid[cy * 16 + cx]; };
      const val = new Float32Array(nx * ny);
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) val[j * nx + i] = xtv(((i + 0.5) / nx) * 106, ((j + 0.5) / ny) * 68);
      const series = new Array(fs.length).fill(null);
      let i = Math.max(0, fs.findIndex((f) => f.f >= d.assist_frame) - 30), surf = null, computing = 0, cancelled = false;
      const ai = fs.findIndex((f) => f.f >= d.assist_frame);
      const sl = K.slider({ label: "Time", min: 0, max: fs.length - 1, value: i, fmt: (v) => (fs[v].t - fs[0].t).toFixed(1) + "s", onInput: (v) => { i = v; upd(); } });
      api.row(sl, h("span", { class: "hint", id: "spaceStatus" }, "computing timeline…"));
      const [a, b] = api.split();
      const pitch = K.pitch(a, {
        kind: "tr",
        under: (P) => {
          if (!surf) return "";
          let g = "";
          const cw = 106 / nx, chh = 68 / ny;
          for (let j = 0; j < ny; j++) for (let k = 0; k < nx; k++) {
            const v = surf[j * nx + k] * val[j * nx + k];
            const [x0, y0] = P.map(k * cw, (j + 1) * chh), [x1, y1] = P.map((k + 1) * cw, j * chh);
            g += `<rect x="${x0}" y="${y0}" width="${x1 - x0 + 0.4}" height="${y1 - y0 + 0.4}" fill="${limeRamp(Math.sqrt(v / 0.2))}"/>`;
          }
          return g;
        },
        draw: (P) => trackDraw(P, fs[i], {}),
      });
      let geo;
      const ch = K.mount(b, (W, H) => {
        const m = { l: 44, r: 12, t: 24, b: 30 };
        const xs = K.scale(0, fs.length - 1, m.l, W - m.r);
        const done = series.filter((v) => v != null);
        const mx = Math.max(0.005, ...done);
        const ys = K.scale(0, mx * 1.1, H - m.b, m.t);
        geo = { xs };
        let g = K.axes(W, H, m, K.scale(0, fs[fs.length - 1].t - fs[0].t, m.l, W - m.r), ys, { xl: "seconds", yl: "valuable space owned by home", yf: (v) => v.toFixed(3) });
        let p = "";
        series.forEach((v, k) => { if (v != null) p += (p ? "L" : "M") + xs(k) + " " + ys(v); });
        g += `<path d="${p}" fill="none" stroke="${LIME}" stroke-width="2.5"/>`;
        g += `<line x1="${xs(ai)}" x2="${xs(ai)}" y1="${m.t}" y2="${H - m.b}" stroke="#ffd23f" stroke-dasharray="4 4"/><text x="${xs(ai) + 4}" y="${m.t + 10}" fill="#ffd23f" font-size="11">assist</text>`;
        g += `<line x1="${xs(i)}" x2="${xs(i)}" y1="${m.t}" y2="${H - m.b}" stroke="#eef4ea" stroke-opacity=".6"/>`;
        return `<svg width="${W}" height="${H}">${g}</svg>`;
      });
      b.addEventListener("click", (e) => { if (!geo) return; const r = b.getBoundingClientRect(); const k = Math.round((e.clientX - r.left - geo.xs(0)) / (geo.xs(1) - geo.xs(0))); if (k >= 0 && k < fs.length) { i = k; sl.set(i); upd(); } });
      const at = (k) => { const f = fs[k]; const s = M.control(f.pl, f.ball, "pc", M.PC, nx, ny); let v = 0; for (let q = 0; q < s.length; q++) v += s[q] * val[q]; return [s, v / s.length]; };
      function upd() {
        const [s, v] = at(i);
        surf = s; series[i] = v;
        pitch.redraw(); ch.redraw();
        const done = series.map((v, k) => [v, k]).filter(([v]) => v != null);
        const peak = done.reduce((b, c) => (c[0] > b[0] ? c : b), [0, 0]);
        api.read([{ k: "Space value", v: v.toFixed(4), c: "hi" }, { k: "Peak so far", v: peak[0].toFixed(4) }, { k: "At", v: (fs[peak[1]].t - fs[0].t).toFixed(1) + "s" }]);
        api.ctx({ secondsIntoClip: +(fs[i].t - fs[0].t).toFixed(1), spaceValue: +v.toFixed(4), framesFromAssist: i - ai });
        if (Math.abs(i - ai) <= 2) api.done("assist");
        if (computing >= fs.length && Math.abs(i - peak[1]) <= 2) api.done("peak");
      }
      const step = () => {
        if (cancelled) return;
        for (let n = 0; n < 4 && computing < fs.length; n++, computing++) if (series[computing] == null) series[computing] = at(computing)[1];
        ch.redraw();
        const stEl = document.getElementById("spaceStatus");
        if (computing < fs.length) { if (stEl) stEl.textContent = `computing timeline… ${Math.round((computing / fs.length) * 100)}%`; setTimeout(step, 0); }
        else if (stEl) stEl.textContent = "timeline ready: click it to jump";
      };
      api.cleanup(() => { cancelled = true; });
      upd();
      setTimeout(step, 30);
    },
  });

  L6.steps.push({
    id: "quiz", title: "Full-time quiz", flow: 5, brief: "<p>Lock in Level 6.</p>",
    tasks: [{ id: "q1", t: "Question 1" }, { id: "q2", t: "Question 2" }, { id: "q3", t: "Question 3" }],
    quiz: [
      { q: "Why must tracking data be re-oriented per half?", o: ["The pitch changes size", "Teams swap ends at half-time; without flipping, attacks point both ways", "The ball changes"], a: 1, why: "footlab normalises so the home team always attacks towards x = 106." },
      { q: "Voronoi overrates the space of a player sprinting away from the ball. Why?", o: ["It ignores velocity and reaction time: it only uses distance", "It uses the wrong pitch", "It ignores the ball"], a: 0, why: "Time-to-intercept and pitch control account for momentum and reaction." },
      { q: "What does 'space value = pitch control × xT' measure?", o: ["Distance covered", "The expected threat of the space the attacking team currently controls", "Pass accuracy"], a: 1, why: "It weights controlled space by how dangerous possession there would be." },
    ],
  });

  // ================================================================== LEVEL 7 · frontier
  const L7 = {
    id: "l7", name: "Frontier & product", short: "Frontier", tag: "AI + scale", data: ["l7", "l3"],
    flow: ["Style features", "Cluster", "Brief", "Claude", "Verify", "Scale"],
    steps: [],
  };
  L7.steps.push({
    id: "styles", title: "A team-style taxonomy", flow: 1,
    brief: `<p>Ten style features per team per tournament (possession, PPDA, field tilt, defensive height, directness, pass length, crossing, counters, set-piece reliance, high turnovers) → <b>z-scores</b> → <b>k-means</b> → a 2-D <b>PCA</b> map. All computed live.</p><p>Choose <i>k</i> honestly: silhouette scores are low (≈0.2) because styles blend. Present clusters as <b>archetypes</b>, not boxes.</p>`,
    tasks: [{ id: "k", t: "Try three different values of k" }, { id: "cl", t: "Select a cluster and read its members" }],
    code: `Z = StandardScaler().fit_transform(style[features])\nkm = KMeans(n_clusters=k, n_init=20).fit(Z)\nsilhouette_score(Z, km.labels_)        # 0.21 (k=2), 0.20 (k=3), 0.16 (k=4)\nxy = PCA(n_components=2).fit_transform(Z)`,
    render(api) {
      const d = api.D.l7;
      const rows = d.rows.map((r) => ({ team: r[0], comp: r[1], matches: r[2], f: r.slice(3) }));
      const { Z } = M.standardize(rows.map((r) => r.f));
      const pca = M.pca2(Z);
      let k = 3, selC = 0, res;
      const ks = new Set();
      const TAG = { wc2022: "WC22", euro2024: "E24", euro2020: "E20", copa2024: "CA24", afcon2023: "AFCON" };
      const chipsEl = h("div", { class: "chips" });
      api.row(K.slider({ label: "k", min: 2, max: 6, value: k, onInput: (v) => { k = v; ks.add(v); if (ks.size >= 3) api.done("k"); selC = 0; run(); } }), chipsEl);
      ks.add(3);
      const [a, b] = api.split();
      const card = h("div", { class: "card", style: { height: "100%" } });
      b.append(card);
      let geo;
      const ch = K.mount(a, (W, H) => {
        const m = { l: 20, r: 20, t: 20, b: 20 };
        const xv = pca.xy.map((p) => p[0]), yv = pca.xy.map((p) => p[1]);
        const xs = K.scale(Math.min(...xv) - 0.5, Math.max(...xv) + 0.5, m.l, W - m.r), ys = K.scale(Math.min(...yv) - 0.5, Math.max(...yv) + 0.5, H - m.b, m.t);
        geo = { xs, ys };
        let g = `<text x="${m.l}" y="${H - 6}" fill="#6d8a76" font-size="11" font-family="JetBrains Mono">PC1 ${(pca.ratio[0] * 100).toFixed(0)}% · PC2 ${(pca.ratio[1] * 100).toFixed(0)}% of variance</text>`;
        rows.forEach((r, i) => {
          const on = res.labels[i] === selC;
          const [x, y] = [xs(pca.xy[i][0]), ys(pca.xy[i][1])];
          g += `<circle cx="${x}" cy="${y}" r="${on ? 6.5 : 5}" fill="${on ? LIME : "rgba(238,244,234,.22)"}" stroke="#06110b"/>`;
          if (on && ["Spain", "Germany", "Argentina", "France", "Morocco", "England", "Japan", "Portugal", "Brazil", "Italy", "Uruguay", "Croatia"].includes(r.team)) g += `<text x="${x + 8}" y="${y + 4}" class="lbl">${esc(r.team)} ${TAG[r.comp]}</text>`;
        });
        return `<svg width="${W}" height="${H}">${g}</svg>`;
      });
      a.addEventListener("click", (e) => {
        if (!geo) return;
        const r = a.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
        let best = -1, bd = 14;
        pca.xy.forEach((p, i) => { const dd = Math.hypot(geo.xs(p[0]) - px, geo.ys(p[1]) - py); if (dd < bd) { bd = dd; best = i; } });
        if (best >= 0) { selC = res.labels[best]; api.done("cl"); paint(); }
      });
      function describe(c) {
        return c.map((v, j) => [v, j]).sort((a, b) => Math.abs(b[0]) - Math.abs(a[0])).slice(0, 3).map(([v, j]) => { const ph = d.phrases[d.features[j]]; return v > 0 ? ph[0] : ph[1]; }).join(", ");
      }
      function run() { res = M.kmeans(Z, k, 7); paint(); }
      function paint() {
        ch.redraw();
        chipsEl.innerHTML = "";
        res.centers.forEach((c, j) => {
          const n = res.labels.filter((l) => l === j).length;
          chipsEl.append(h("button", { type: "button", class: "chip", style: j === selC ? { borderColor: LIME, color: LIME } : {}, onclick: () => { selC = j; api.done("cl"); paint(); } }, `${j + 1} · ${n} teams`));
        });
        const mem = rows.filter((_, i) => res.labels[i] === selC).sort((a, b) => a.f[0] < b.f[0] ? 1 : -1);
        card.innerHTML = "";
        card.append(h("h4", {}, `Archetype ${selC + 1}: ${describe(res.centers[selC])}`), h("p", { class: "hint" }, mem.map((r) => `${r.team} ${TAG[r.comp]}`).join(" · ")));
        const sil = d.silhouette[String(k)];
        api.read([{ k: "k", v: String(k) }, { k: "Silhouette", v: sil != null ? sil.toFixed(3) : "–", c: "hi" }, { k: "Cluster size", v: String(mem.length) }]);
        api.ctx({ k, silhouette: sil, archetype: describe(res.centers[selC]), members: mem.slice(0, 12).map((r) => r.team + " " + r.comp) });
      }
      run();
    },
  });

  L7.steps.push({
    id: "llm", title: "Grounded AI scouting reports", flow: 3, liveCode: true,
    brief: `<p>Where AI genuinely helps an analyst: turning numbers into a first draft a coach will read. Where it doesn't: inventing facts. So the pattern is <b>grounded generation</b>:</p><p>verified numbers → a strict JSON <b>brief</b> → Claude drafts → an automatic <b>number check</b> → the analyst signs off.</p><p>This uses your own Claude account, from inside the page.</p>`,
    tasks: [{ id: "brief", t: "Load a player and read their brief" }, { id: "gen", t: "Generate a report with Claude" }, { id: "check", t: "Read the number check: are all cited numbers in the brief?" }],
    code: "",
    render(api) {
      const P = LV.l3players(), d3 = api.D.l3, d7 = api.D.l7;
      let A = P.find((p) => p.name === "Lamine Yamal") || P[0], brief, ctl = null;
      const genBtn = K.btn("✦ Generate with Claude", () => gen(), "go");
      const stopBtn = K.btn("Stop", () => ctl && ctl.abort());
      stopBtn.hidden = true;
      api.row(K.search({ label: "Player", items: P.map((p) => p.name), value: A.name, onPick: (n) => { A = P.find((p) => p.name === n); api.done("brief"); build(); } }), genBtn, stopBtn);
      const [a, b] = api.split("split even");
      const pre = h("pre", { class: "code", style: { height: "100%", overflow: "auto" } });
      a.append(pre);
      const out = h("div", { class: "card", style: { height: "100%", whiteSpace: "pre-wrap", fontSize: "14.5px" } });
      b.append(out);
      function build() {
        const mets = d3.role_metrics[A.pos] || d3.role_metrics.CM;
        const pct = LV.percentiles(A, mets);
        const sims = LV.similar(A, 5); sims.pop();
        brief = { player: A.name, team: A.team, position_group: A.pos, competitions: "WC 2022, Euro 2020, Euro 2024, Copa América 2024, AFCON 2023", minutes: A.minutes, comparison_pool_size: P.filter((p) => p.pos === A.pos).length,
          metrics_per90: Object.fromEntries(mets.map((m) => [d3.metric_labels[m] || m, { value: +A[m].toFixed(2), percentile: Math.round(pct[m]) }])),
          similar_players: sims.map((s) => ({ name: s.name, team: s.team, similarity: +s.sim.toFixed(3) })) };
        pre.innerHTML = K.code(JSON.stringify(brief, null, 2));
        out.textContent = "Press Generate to ask Claude for a scouting report grounded in this brief.";
        api.code(`from footlab.llm.scout_report import build_brief, write_report\n\nbrief = build_brief(table, player_id)       # the JSON on the left\nreport = write_report(brief)                # Claude, grounded in the brief\n\n# page version: sample(SYSTEM_PROMPT + brief) on your own Claude account`);
        api.read([{ k: "Player", v: A.name, c: "hi" }, { k: "Minutes", v: String(A.minutes) }, { k: "Metrics", v: String(mets.length) }]);
        api.ctx({ player: A.name, brief });
      }
      async function gen() {
        const sample = window.claude && window.claude.use ? await window.claude.use("sample").catch(() => null) : null;
        if (!sample) { out.textContent = "Report generation runs on Claude, so it works when this page is open inside Claude (claude.ai or the Claude app). The brief on the left is exactly what it would send."; return; }
        ctl = new AbortController();
        genBtn.disabled = true; stopBtn.hidden = false;
        out.textContent = "Thinking… (Claude reads the brief first; this can take up to a minute)";
        try {
          const { text } = await sample(`${d7.system_prompt}\n\nScouting brief:\n\`\`\`json\n${JSON.stringify(brief, null, 2)}\n\`\`\`\n\nWrite the report now, in plain text with short section titles (no markdown symbols).`, { signal: ctl.signal, onText: ({ text }) => { out.textContent = text; } });
          api.done("gen");
          check(text);
        } catch (e) {
          if (e && e.code === "cancelled") out.textContent = (e.text || "") + "\n\n(stopped)";
          else if (e && (e.code === "not_granted" || e.code === "sampling_disabled")) out.textContent = "Claude isn't allowed for this page in this view. The brief on the left is what it would receive.";
          else if (e && e.code === "rate_limited") out.textContent = "Rate limited. Try again in a minute.";
          else out.textContent = (e && e.text) || "Couldn't reach Claude. Try again.";
        } finally { genBtn.disabled = false; stopBtn.hidden = true; }
      }
      function check(text) {
        const allowed = new Set();
        const add = (v) => { allowed.add(String(v)); allowed.add(String(+v)); if (typeof v === "number") { allowed.add(v.toFixed(1)); allowed.add(v.toFixed(2)); allowed.add(String(Math.round(v))); } };
        add(brief.minutes); add(brief.comparison_pool_size);
        Object.values(brief.metrics_per90).forEach((m) => { add(m.value); add(m.percentile); });
        brief.similar_players.forEach((s) => add(s.similarity));
        ["2022", "2020", "2024", "2023", "90", "1", "2", "3", "4", "5", "6"].forEach((v) => allowed.add(v));
        const nums = (text.match(/\d+(?:\.\d+)?/g) || []);
        const bad = [...new Set(nums.filter((n) => !allowed.has(n) && !allowed.has(String(+n))))];
        out.textContent = "";
        const frag = document.createDocumentFragment();
        const parts = text.split(/(\d+(?:\.\d+)?)/);
        parts.forEach((p, i) => { if (i % 2 && bad.includes(p)) { const s = h("mark", { style: { background: "rgba(255,84,112,.3)", color: "#fff" } }, p); frag.append(s); } else frag.append(document.createTextNode(p)); });
        out.append(frag, h("div", { class: "tip", style: { whiteSpace: "normal" } }, bad.length ? `Number check: ${nums.length} numbers cited, ${bad.length} not found in the brief (highlighted). Verify or edit before sharing.` : `Number check: all ${nums.length} numbers cited appear in the brief. ✓`));
        api.done("check");
        api.read([{ k: "Numbers cited", v: String(nums.length) }, { k: "Unverified", v: String(bad.length), c: bad.length ? "away" : "hi" }]);
      }
      build();
    },
  });

  const STAGES = [
    ["Notebooks", "Explore one match at a time.", "Copy-pasting the same cell into a third notebook.", "Done: the lessons"],
    ["Package + tests", "footlab: loaders, metrics, models, 46 tests.", "Analysis needs many competitions; JSON is slow.", "Done: src/footlab"],
    ["Local warehouse", "Parquet + DuckDB: 2.3M events in 0.2 s.", "New data weekly; steps get forgotten.", "Done: footlab build / sql"],
    ["Pipelines", "dbt-duckdb models (staging → marts) + a scheduler, with data-quality tests.", "Others need the data; the laptop isn't always on.", "Your next build"],
    ["Cloud warehouse", "MotherDuck, BigQuery or Snowflake; Parquet/Iceberg on object storage.", "Non-coders want answers.", "Reuse your Snowflake operating-model playbook"],
    ["Serving", "Streamlit, Tableau or Power BI on the marts; a model API; a model registry.", "Questions are repetitive and well-defined.", "Your BI background applies directly"],
    ["AI-native", "An analyst copilot over the warehouse with evals; grounded reports; video tagging.", "Scale of video and text outgrows people.", "Your day job, applied to football"],
  ];
  L7.steps.push({
    id: "scale", title: "Scale it: seven stages", flow: 5,
    brief: `<p>The rule: <b>only scale what gets used</b>. Each stage has a trigger, the pain that tells you it's time. Stages 0–2 are already built in this lab.</p><p>Click through the stages. The last two are where your AI programme background is an unfair advantage: evals, governance, cost control.</p>`,
    tasks: [{ id: "three", t: "Open three stages" }, { id: "ai", t: "Open the AI-native stage" }],
    code: `raw (JSON, CSV, video)\n  └─ staging        flatten_events, frames_360, lineups        [stg_*]\n      └─ intermediate  actions (SPADL), possessions, minutes   [int_*]\n          └─ marts      team_match, player_season, shots_xg     [fct_*, dim_*]\n              └─ consumers  notebooks, Streamlit, Tableau, LLM copilot`,
    codeTitle: "Stage 3 layout · dbt-style",
    render(api) {
      let sel = 2;
      const seen = new Set();
      const wrap = api.box("viz");
      wrap.style.display = "grid"; wrap.style.gridTemplateRows = "auto 1fr"; wrap.style.gap = "12px";
      const road = h("div", { style: { display: "grid", gridTemplateColumns: "repeat(7,minmax(0,1fr))", gap: "6px" } });
      const card = h("div", { class: "card" });
      wrap.append(road, card);
      function paint() {
        road.innerHTML = "";
        STAGES.forEach((s, i) => {
          const done = i <= 2, on = i === sel;
          const b = h("button", { type: "button", class: "card", style: { textAlign: "left", cursor: "pointer", borderColor: on ? LIME : done ? "rgba(200,255,46,.3)" : "", padding: "10px" } },
            h("div", { style: { font: "28px/1 var(--sten)", color: on ? LIME : done ? "#a2b8a8" : "#6d8a76" } }, String(i)),
            h("div", { style: { font: "800 15px/1.1 var(--disp)", textTransform: "uppercase", marginTop: "4px" } }, s[0]),
            h("div", { class: "hint" }, done ? "in the lab" : i === 3 ? "next" : "later"));
          b.onclick = () => { sel = i; seen.add(i); if (seen.size >= 3) api.done("three"); if (i === 6) api.done("ai"); paint(); };
          road.append(b);
        });
        const s = STAGES[sel];
        card.innerHTML = "";
        card.append(h("h4", {}, `Stage ${sel} · ${s[0]}`), h("p", { style: { fontSize: "16px" } }, s[1]), h("p", {}, h("b", {}, "Trigger: "), s[2]), h("p", { class: "tip" }, s[3]));
        api.read([{ k: "Stage", v: `${sel} · ${s[0]}`, c: "hi" }, { k: "Built", v: "0–2" }]);
        api.ctx({ stage: s[0], what: s[1], trigger: s[2] });
      }
      paint();
    },
  });

  const CAPSTONES = [
    ["Leicester 2015/16, decoded", "xT, VAEP and minutes for Vardy, Mahrez, Kanté, Drinkwater and Schmeichel; what each metric misses.", "Levels 4–5 · 2 weekends"],
    ["Same tournament, two providers", "Compare StatsBomb and PFF FC data for the 2022 World Cup: event definitions, xG, coverage.", "Levels 1–3 · 3 weekends"],
    ["Your pitch control vs SkillCorner's", "Load SkillCorner's A-League open data with kloppy; compare your control surfaces with their EPV and pressure columns.", "Level 6 · 3 weekends"],
    ["An analyst copilot with evals", "Claude + read-only SQL over your DuckDB warehouse; a 30-question eval set with known answers; cost and accuracy tracked.", "Level 7 · 4 weekends"],
    ["Corners with 360 data", "Delivery zones, runs and first-contact probability from freeze frames, inspired by TacticAI.", "Levels 4 + 6 · 4 weekends"],
  ];
  L7.steps.push({
    id: "cap", title: "Pick your capstone", flow: 5,
    brief: `<p>The real level-up check: someone who has never met you reads your public write-up and asks to talk.</p><p>Pick one project. Each is portfolio-grade, builds on levels you've done, and is sized for a few weekends. Publish it with code, one chart, one claim and one caveat.</p>`,
    tasks: [{ id: "pick", t: "Pick a capstone project" }],
    code: `# the publishing checklist\n# 1. one question, stated in the title\n# 2. one chart that answers it\n# 3. one caveat (sample size, definitions, provider)\n# 4. code + data credit: "Data: StatsBomb Open Data"`,
    render(api) {
      let sel = null;
      const wrap = api.box("viz");
      wrap.style.display = "grid"; wrap.style.gridTemplateColumns = "repeat(auto-fit,minmax(230px,1fr))"; wrap.style.gap = "12px"; wrap.style.alignContent = "start"; wrap.style.overflow = "auto";
      function paint() {
        wrap.innerHTML = "";
        CAPSTONES.forEach((c, i) => {
          const on = sel === i;
          const b = h("button", { type: "button", class: "card", style: { textAlign: "left", cursor: "pointer", borderColor: on ? LIME : "", background: on ? "rgba(200,255,46,.07)" : "" } },
            h("div", { style: { font: "34px/1 var(--sten)", color: on ? LIME : "#6d8a76" } }, String(i + 1)),
            h("div", { style: { font: "900 22px/1.05 var(--disp)", textTransform: "uppercase", margin: "6px 0" } }, c[0]),
            h("p", { style: { margin: "0 0 8px", fontSize: "14px" } }, c[1]), h("div", { class: "hint" }, c[2]));
          b.onclick = () => { sel = i; api.done("pick"); paint(); };
          wrap.append(b);
        });
        api.read([{ k: "Your capstone", v: sel == null ? "–" : CAPSTONES[sel][0], c: "hi" }]);
        api.ctx({ capstone: sel == null ? null : CAPSTONES[sel] });
      }
      paint();
    },
  });

  window.LEVELS.push(L4, L5, L6, L7);
})();
