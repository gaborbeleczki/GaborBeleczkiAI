/* Matchday Lab · Demo mode: narrated, animated showcases of the finished models on real data. */
(function () {
  const { h, esc } = K;
  const LIME = "#c8ff2e", BLUE = "#2f9ae8", CORAL = "#f2602f", AQUA = "#00a888", GOLD = "#ffd23f", CHALK = "#eef4ea";
  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
  const lerp = (a, b, t) => a + (b - a) * t;
  const limeA = (v) => `rgba(200,255,46,${(0.05 + 0.9 * Math.max(0, Math.min(1, v))).toFixed(3)})`;
  const svg = (W, H, g) => `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${g}</svg>`;
  const dot = (P, x, y, r, f, ex = "") => { const [a, b] = P.map(x, y); return `<circle cx="${a}" cy="${b}" r="${r}" fill="${f}" ${ex}/>`; };
  const arrow = (P, x1, y1, x2, y2, c, w = 1.6, op = 0.85) => { const [a, b] = P.map(x1, y1), [cc, d] = P.map(x2, y2); return `<line x1="${a}" y1="${b}" x2="${cc}" y2="${d}" stroke="${c}" stroke-width="${w}" stroke-opacity="${op}" marker-end="url(#ah)"/>`; };
  const label = (P, x, y, t, ex = "") => { const [a, b] = P.map(x, y); return `<text x="${a}" y="${b}" class="lbl" ${ex}>${esc(t)}</text>`; };
  const DEFS = `<defs><marker id="ah" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="context-stroke"/></marker></defs>`;
  const pitchSvg = (W, H, kind, view, body, under = () => "", pad = 8) => { const P = K.projector(W, H, kind, view, pad); return svg(W, H, DEFS + K.pitchMarkup(P) + under(P) + body(P)); };

  // ---------------------------------------------------------------- shared data helpers
  const ev1 = (D) => {
    if (ev1._c) return ev1._c;
    const d = D.l1;
    return (ev1._c = d.events.map((r) => ({ type: d.types[r[0]], team: r[1], p: r[2], per: r[3], min: r[4], x: r[5], y: r[6], ex: r[7], ey: r[8], out: r[9] == null ? null : d.outcomes[r[9]], xg: r[10], rec: r[12] })));
  };
  const clip = (D) => {
    if (clip._c) return clip._c;
    const d = D.l6;
    return (clip._c = d.frames.map((r) => ({ f: r[0], t: r[1], ball: { x: r[2], y: r[3] },
      pl: d.ids.map((id, i) => { const o = 4 + i * 4; return { id, x: r[o], y: r[o + 1], vx: r[o + 2], vy: r[o + 3], home: id.startsWith("Home"), gk: id === d.gk.Home || id === d.gk.Away }; }).filter((p) => p.x != null) })));
  };
  const shotsRows = (D) => {
    if (shotsRows._c) return shotsRows._c;
    const d = D.shots, c = Object.fromEntries(d.cols.map((k, i) => [k, i]));
    return (shotsRows._c = d.rows.map((r) => ({ x: r[c.x], y: r[c.y], goal: r[c.goal], head: r[c.head], sb: r[c.sb_xg], our: r[c.our_xg] })));
  };
  const l3players = (D) => {
    if (l3players._c) return l3players._c;
    const d = D.l3;
    return (l3players._c = d.players.map((r) => { const o = { name: r[0], team: r[1], pos: r[2], minutes: r[3] }; d.metric_cols.forEach((m, i) => (o[m] = r[4 + i])); return o; }));
  };
  const trackMarks = (P, f, opt = {}) => {
    let g = "";
    for (const p of f.pl) {
      const [x, y] = P.map(p.x, p.y);
      if (opt.vel && p.vx != null) { const [x2, y2] = P.map(p.x + p.vx, p.y + p.vy); g += `<line x1="${x}" y1="${y}" x2="${x2}" y2="${y2}" stroke="${p.home ? "#7cc0f5" : "#ff8e66"}" stroke-width="2" marker-end="url(#ah)"/>`; }
      g += `<circle cx="${x}" cy="${y}" r="${opt.r || 7}" fill="${p.home ? BLUE : CORAL}" stroke="${p.gk ? GOLD : "#06110b"}" stroke-width="${p.gk ? 2.5 : 1.5}"/>`;
    }
    if (f.ball.x != null) { const [bx, by] = P.map(f.ball.x, f.ball.y); g += `<circle cx="${bx}" cy="${by}" r="4.5" fill="${CHALK}" stroke="#06110b" stroke-width="2"/>`; }
    return g;
  };
  const surfRects = (P, s, nx, ny, colorFn) => {
    let g = "";
    const cw = 106 / nx, chh = 68 / ny;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const [x0, y0] = P.map(i * cw, (j + 1) * chh), [x1, y1] = P.map((i + 1) * cw, j * chh);
      g += `<rect x="${x0}" y="${y0}" width="${x1 - x0 + 0.5}" height="${y1 - y0 + 0.5}" fill="${colorFn(s[j * nx + i], j * nx + i)}"/>`;
    }
    return g;
  };
  const pcCol = (v) => { const a = (0.08 + 0.6 * Math.abs(v - 0.5) * 2).toFixed(3); return v >= 0.5 ? `rgba(47,154,232,${a})` : `rgba(242,96,47,${a})`; };
  const xtOnTrack = (grid) => (x, y) => { const sx = (x / 106) * 120, sy = ((68 - y) / 68) * 80; return grid[Math.min(11, Math.floor(sy / (80 / 12))) * 16 + Math.min(15, Math.floor(sx / 7.5))]; };

  // ---------------------------------------------------------------- demo definitions
  const DEMOS = [];

  // ================================================================ 1 · the final replayed
  DEMOS.push({
    id: "final", kicker: "Event data · World Cup 2022", title: "The final, replayed in data", train: "l1-5", data: ["l1"],
    blurb: "4,407 events become a match you can watch: every pass, every shot, the xG race and the scoreboard, minute by minute.",
    scenes: [
      { t: "Kick-off: every touch is an event", d: "Each arrow is one completed or failed pass, drawn from the passer's position to the target. France are mirrored so both teams attack their real goal.", dur: 7000, c: [0, 22] },
      { t: "23' · Messi's penalty: 0.78 xG", d: "Penalties carry about 0.78 expected goals each. Watch Argentina's blue line jump.", dur: 4000, c: [22, 24] },
      { t: "36' · Di María finishes a counter", d: "A 0.30 xG chance from a five-pass counter-attack. Argentina lead 2–0 and have created far more.", dur: 5000, c: [24, 37] },
      { t: "80' · Mbappé: two goals in 97 seconds", d: "A penalty (0.78) and a volley (0.10). France's line was flat for 70 minutes, then it jumps twice.", dur: 7000, c: [37, 82] },
      { t: "108'–118' · Messi, then Mbappé's hat-trick", d: "Extra time: 3–3. Final xG Argentina 2.76, France 2.27, but non-penalty xG 1.97 vs 0.71.", dur: 8000, c: [82, 124.2] },
      { t: "The shape behind it: Argentina's pass network", d: "Average positions and pass links until the first substitution, built pass by pass. Enzo Fernández is the hub; De Paul and Messi own the right side.", dur: 7000, c: [0, 63.85], net: true },
    ],
    built: { pipeline: ["fetch_json events/3869685.json", "flatten_events → 4,407 × 110", "France mirrored: x → 120 − x", "cumsum of shot xG per team", "pass_network until first sub"], code: `ev = sb.events(3869685)\nshots = ev[(ev.type == "Shot") & (ev.period <= 4)]\nrace = shots.groupby("team")["shot_statsbomb_xg"].cumsum()\nnodes, edges = metrics.pass_network(ev, "Argentina")` },
    results: [["Final score", "3–3 (4–2 pens)"], ["Argentina xG", "2.76 (1.97 np)"], ["France xG", "2.27 (0.71 np)"], ["Shots", "20 vs 10"], ["Pass completion", "81% vs 76%"]],
    thumb(W, H, D) {
      const ev = ev1(D).filter((e) => e.type === "Shot" && e.per <= 4);
      return pitchSvg(W, H, "sb", "full", (P) => ev.map((e) => { const [x, y] = e.team ? [120 - e.x, 80 - e.y] : [e.x, e.y]; return dot(P, x, y, 3 + Math.sqrt(e.xg) * 9, e.team ? CORAL : BLUE, `fill-opacity=".8" stroke="${e.out === "Goal" ? GOLD : "#06110b"}" stroke-width="1.5"`); }).join(""), undefined, 4);
    },
    create(stage, D) {
      const ev = ev1(D), shots = ev.filter((e) => e.type === "Shot" && e.per <= 4).sort((a, b) => a.min - b.min);
      const passes = ev.filter((e) => e.type === "Pass" && e.per <= 4 && e.ex != null);
      let clock = 0, net = false;
      stage.style.display = "grid"; stage.style.gridTemplateRows = "auto minmax(0,1fr)"; stage.style.gap = "10px";
      const sb = h("div", { class: "sb" });
      const split = h("div", { class: "split" }), pa = h("div"), pb = h("div");
      split.append(pa, pb);
      stage.append(sb, split);
      const pm = K.mount(pa, (W, H) => pitchSvg(W, H, "sb", "full", (P) => {
        let g = "";
        if (net) {
          const ps = passes.filter((e) => e.team === 0 && e.out === "Complete" && e.min <= clock && e.rec != null);
          const acc = {}, edges = {};
          for (const e of ps) {
            for (const [p, x, y] of [[e.p, e.x, e.y], [e.rec, e.ex, e.ey]]) { (acc[p] ||= { x: 0, y: 0, n: 0, k: 0 }); acc[p].x += x; acc[p].y += y; acc[p].n++; }
            acc[e.p].k++;
            const key = [e.p, e.rec].sort((a, b) => a - b).join("-"); edges[key] = (edges[key] || 0) + 1;
          }
          const mx = Math.max(1, ...Object.values(edges));
          for (const [k, c] of Object.entries(edges)) { if (c < 3) continue; const [a, b] = k.split("-"); const A = acc[a], B = acc[b]; if (!A || !B) continue; const [x1, y1] = P.map(A.x / A.n, A.y / A.n), [x2, y2] = P.map(B.x / B.n, B.y / B.n); g += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#7cc0f5" stroke-opacity="${0.25 + 0.6 * c / mx}" stroke-width="${1 + 7 * c / mx}" stroke-linecap="round"/>`; }
          const mk = Math.max(1, ...Object.values(acc).map((v) => v.k));
          for (const [p, v] of Object.entries(acc)) {
            const pl = D.l1.players[p]; const [x, y] = P.map(v.x / v.n, v.y / v.n); const r = 8 + 12 * Math.sqrt(v.k / mk);
            g += `<circle cx="${x}" cy="${y}" r="${r}" fill="${BLUE}" stroke="${CHALK}" stroke-width="1.5"/><text x="${x}" y="${y + 5}" text-anchor="middle" class="kit" font-size="${Math.max(12, r)}" fill="#06110b">${esc(pl?.k ?? "")}</text>`;
          }
          return g;
        }
        for (const e of passes) {
          const age = clock - e.min;
          if (age < 0 || age > 2.6) continue;
          let [x, y, x2, y2] = [e.x, e.y, e.ex, e.ey];
          if (e.team) { x = 120 - x; y = 80 - y; x2 = 120 - x2; y2 = 80 - y2; }
          g += arrow(P, x, y, x2, y2, e.team ? CORAL : BLUE, 1.6, Math.max(0.08, 0.9 * (1 - age / 2.6)));
        }
        for (const s of shots) {
          if (s.min > clock) continue;
          const [x, y] = s.team ? [120 - s.x, 80 - s.y] : [s.x, s.y];
          const fresh = clock - s.min < 1.5;
          g += dot(P, x, y, 4 + Math.sqrt(s.xg) * 13, s.team ? CORAL : BLUE, `fill-opacity="${s.out === "Goal" ? 0.95 : 0.5}" stroke="${s.out === "Goal" ? GOLD : "#06110b"}" stroke-width="2.5"`);
          if (fresh) g += dot(P, x, y, 18, "none", `stroke="${LIME}" stroke-width="2"`) + label(P, x - 3, y - 4.5, `${D.l1.players[s.p]?.n || ""} · ${s.xg.toFixed(2)} xG`, `fill="${LIME}"`);
        }
        return g;
      }));
      const cm = K.mount(pb, (W, H) => {
        const m = { l: 34, r: 40, t: 18, b: 26 }, END = 124.2;
        const xs = K.scale(0, END, m.l, W - m.r), ys = K.scale(0, 3, H - m.b, m.t);
        let g = K.axes(W, H, m, xs, ys, { xt: [0, 45, 90, 120], xf: (v) => v + "'", yl: "cumulative xG" });
        for (const tm of [0, 1]) {
          let cum = 0, d = `M${xs(0)} ${ys(0)}`;
          for (const s of shots.filter((s) => s.team === tm && s.min <= clock)) { d += ` H${xs(s.min)} V${ys(cum + s.xg)}`; cum += s.xg; }
          d += ` H${xs(Math.min(clock, END))}`;
          g += `<path d="${d}" fill="none" stroke="${tm ? CORAL : BLUE}" stroke-width="3"/><text x="${xs(Math.min(clock, END)) + 5}" y="${ys(cum) + 4}" class="lbl">${cum.toFixed(2)}</text>`;
        }
        return svg(W, H, g);
      });
      const paint = () => {
        const g = [0, 1].map((tm) => shots.filter((s) => s.team === tm && s.min <= clock && s.out === "Goal").length);
        sb.innerHTML = `<span class="t" style="color:#7cc0f5">Argentina</span><span class="g">${g[0]}</span><span class="clk">${net ? "XI" : Math.floor(clock) + "'"}</span><span class="g">${g[1]}</span><span class="t" style="color:#ff8e66">France</span>`;
        pm.redraw(); cm.redraw();
      };
      return {
        scene(i, sc) { net = !!sc.net; clock = sc.c[0]; paint(); },
        tick(dt, sc, p) { clock = lerp(sc.c[0], sc.c[1], sc.net ? ease(p) : p); paint(); },
        state: () => ({ minute: Math.floor(clock), view: net ? "pass network" : "replay" }),
        destroy() { pm.ro.disconnect(); cm.ro.disconnect(); },
      };
    },
  });

  // ================================================================ 2 · expected goals
  DEMOS.push({
    id: "xg", kicker: "Modelling · 16.6k shots", title: "Expected goals, from scratch", train: "l4-2", data: ["shots", "l4"],
    blurb: "From a cloud of 8,000 real shots to a calibrated model that reads the defence, benchmarked against StatsBomb's commercial xG.",
    scenes: [
      { t: "8,061 real shots, one dot each", d: "A match-complete sample from 320 matches. Lime dots are goals (9.4%). Notice how few goals come from outside the box.", dur: 6500 },
      { t: "Model 1 · distance and angle", d: "A logistic regression turns location into probability. The surface is the model's xG for a right-footed open-play shot.", dur: 6000 },
      { t: "The defence changes everything", d: "Mbappé's volley: location alone says 0.11. With the freeze frame, defenders in the cone and the keeper's position, our model says 0.04; StatsBomb says 0.10.", dur: 7000 },
      { t: "Is it any good? Out-of-fold, grouped by match", d: "Log loss for each model (lower is better) and calibration: when the model says 0.2, about 20% go in.", dur: 7500 },
      { t: "What the model learned", d: "Mean absolute SHAP contribution. Keeper and defender positions (lime) are features event-only models can't see.", dur: 6500 },
    ],
    built: { pipeline: ["shot_table: 16,779 shots + key passes", "build_features: geometry, context, freeze frame", "logistic → LightGBM", "GroupKFold(5) by match", "calibration + TreeSHAP"], code: `X = xg.build_features(shots)           # 40 features incl. freeze frame\noof = xg.cross_val_predict(shots, lambda: xg.XGModel(kind="gbm"))\nxg.evaluate(shots.goal, oof)            # log loss 0.2567, AUC 0.789` },
    results: [["Distance + angle", "0.2730 log loss"], ["+ context (GBM)", "0.2631"], ["+ freeze frame (GBM)", "0.2567"], ["StatsBomb xG", "0.2525"], ["Calibration (ECE)", "0.007"]],
    thumb(W, H, D) {
      const S = shotsRows(D).filter((_, i) => i % 5 === 0);
      return pitchSvg(W, H, "sb", "vhalf", (P) => S.map((s) => dot(P, s.x, s.y, s.goal ? 2.6 : 1.6, s.goal ? LIME : "rgba(238,244,234,.35)")).join(""), undefined, 4);
    },
    create(stage, D) {
      const S = shotsRows(D), d4 = D.l4;
      const vol = d4.famous.find((f) => f.label.startsWith("Mbapp"));
      let sc = 0, p = 0;
      const box = h("div", { style: { position: "absolute", inset: "10px" } });
      stage.append(box);
      const m = K.mount(box, (W, H) => {
        if (sc <= 1) {
          const n = sc === 0 ? Math.floor(S.length * ease(p)) : S.length;
          return pitchSvg(W, H, "sb", "vhalf", (P) => {
            let g = "";
            for (let i = 0; i < n; i++) {
              const s = S[i];
              if (s.x < 60) continue;
              const col = sc === 1 ? limeA(M.xgGeo(d4.geo, s.x, s.y, s.head) * 2.2) : s.goal ? LIME : "rgba(238,244,234,.3)";
              g += dot(P, s.x, s.y, s.goal ? 2.6 : 1.7, col);
            }
            g += `<text x="${W - 14}" y="${H - 16}" text-anchor="end" style="font:900 40px 'Big Shoulders Display'" fill="${CHALK}">${n.toLocaleString()} shots</text>`;
            return g;
          }, (P) => {
            if (sc !== 1) return "";
            let g = "";
            for (let x = 60; x < 120; x += 2) for (let y = 0; y < 80; y += 2) {
              const [a, b] = P.map(x + 2, y), [c, e] = P.map(x, y + 2);
              g += `<rect x="${Math.min(a, c)}" y="${Math.min(b, e)}" width="${Math.abs(c - a) + 0.5}" height="${Math.abs(e - b) + 0.5}" fill="rgba(200,255,46,${(Math.min(1, M.xgGeo(d4.geo, x + 1, y + 1, false) * 1.8) * 0.75 * ease(p)).toFixed(3)})"/>`;
            }
            return g;
          });
        }
        if (sc === 2) {
          const show = Math.floor(vol.frame.length * Math.min(1, p * 2));
          const opps = vol.frame.filter((f) => !f.tm).map((f) => ({ x: f.x, y: f.y, gk: f.gk }));
          const geoV = M.xgGeo(d4.geo, vol.x, vol.y, false);
          const ffV = M.xgFF(d4.ff, vol.x, vol.y, false, M.ffFeatures(vol.x, vol.y, opps));
          const shown = p < 0.5 ? geoV : p < 0.75 ? ffV : vol.gbm_xg;
          const lab = p < 0.5 ? "location only" : p < 0.75 ? "+ defenders & keeper (logistic)" : "full GBM (StatsBomb: 0.10)";
          return pitchSvg(W, H, "sb", "vhalf", (P) => {
            const [bx, by] = P.map(vol.x, vol.y), [l1, l2] = P.map(120, 36), [r1, r2] = P.map(120, 44);
            let g = `<polygon points="${bx},${by} ${l1},${l2} ${r1},${r2}" fill="rgba(200,255,46,.18)" stroke="${LIME}"/>`;
            vol.frame.slice(0, show).forEach((f) => { g += dot(P, f.x, f.y, 9, f.tm ? "rgba(124,192,245,.65)" : f.gk ? GOLD : CORAL, 'stroke="#06110b" stroke-width="1.5"'); });
            g += `<circle cx="${bx}" cy="${by}" r="10" fill="${CHALK}" stroke="#06110b" stroke-width="2.5"/>`;
            g += `<text x="18" y="${H - 54}" style="font:900 64px 'Big Shoulders Display'" fill="${LIME}">${shown.toFixed(2)} xG</text><text x="20" y="${H - 26}" fill="#a2b8a8" font-size="14">${esc(lab)}</text>`;
            return g;
          });
        }
        if (sc === 3) {
          const comp = d4.comparison;
          const hw = W * 0.48, m2 = { l: 44, r: 16, t: 30, b: 34 };
          let g = `<text x="0" y="16" fill="#a2b8a8" font-size="12" font-family="JetBrains Mono">OUT-OF-FOLD LOG LOSS (lower is better)</text>`;
          const bh = Math.min(46, (H - 60) / comp.length - 10);
          comp.forEach((r, i) => {
            const w = (hw - 150) * ((0.29 - r.log_loss) / 0.045) * ease(Math.min(1, p * 1.5));
            const y = 34 + i * (bh + 12);
            g += `<text x="0" y="${y + bh / 2 + 4}" fill="${i === 2 ? LIME : CHALK}" font-size="12.5">${esc(r.model.replace(/^\d /, "").slice(0, 26))}</text>`;
            g += `<rect x="150" y="${y}" width="${Math.max(2, w)}" height="${bh}" rx="5" fill="${i === 2 ? LIME : i === 3 ? CORAL : "rgba(238,244,234,.35)"}"/>`;
            g += `<text x="${158 + Math.max(2, w)}" y="${y + bh / 2 + 5}" class="lbl">${r.log_loss.toFixed(4)}</text>`;
          });
          const ox = W * 0.54, cw = W - ox - 10;
          const xs = K.scale(0, 0.5, ox + m2.l, ox + cw - m2.r), ys = K.scale(0, 0.5, H - m2.b, m2.t);
          g += `<g transform="translate(0,0)">${K.axes(W, H, { l: ox + m2.l, r: 10 + m2.r, t: m2.t, b: m2.b }, xs, ys, { xl: "predicted", yl: "observed" })}</g>`;
          g += `<line x1="${xs(0)}" y1="${ys(0)}" x2="${xs(0.5)}" y2="${ys(0.5)}" stroke="rgba(238,244,234,.35)" stroke-dasharray="4 4"/>`;
          for (const [k, col] of [["ours", LIME], ["statsbomb", CORAL]]) {
            d4.calibration[k].forEach((r, i) => {
              const t = ease(Math.max(0, Math.min(1, p * 1.6 - i * 0.05)));
              const x = xs(Math.min(0.5, r.predicted)), y = lerp(ys(0.5), ys(Math.min(0.5, r.observed)), t);
              g += `<circle cx="${x}" cy="${y}" r="5" fill="${col}" fill-opacity="${t}"/>`;
            });
          }
          return svg(W, H, g);
        }
        // sc 4: shap
        const items = d4.shap;
        const mx = items[0].v, bh = Math.min(30, (H - 40) / items.length - 6);
        let g = `<text x="0" y="16" fill="#a2b8a8" font-size="12" font-family="JetBrains Mono">MEAN |SHAP| · LIME = FREEZE-FRAME FEATURES</text>`;
        items.forEach((s, i) => {
          const y = 30 + i * (bh + 6), t = ease(Math.max(0, Math.min(1, p * 1.8 - i * 0.06)));
          const w = (W - 260) * (s.v / mx) * t;
          g += `<text x="0" y="${y + bh / 2 + 4}" fill="${s.ff ? LIME : CHALK}" font-size="13">${esc(s.f)}</text><rect x="210" y="${y}" width="${w}" height="${bh}" rx="4" fill="${s.ff ? LIME : "rgba(238,244,234,.35)"}"/><text x="${216 + w}" y="${y + bh / 2 + 4}" class="lbl">${(s.v * t).toFixed(2)}</text>`;
        });
        return svg(W, H, g);
      });
      return {
        scene(i) { sc = i; p = 0; m.redraw(); },
        tick(dt, s, pp) { p = pp; m.redraw(); },
        state: () => ({ scene: sc }),
        destroy() { m.ro.disconnect(); },
      };
    },
  });

  // ================================================================ 3 · expected threat
  DEMOS.push({
    id: "xt", kicker: "Possession value · ~1M actions", title: "Expected Threat, solved live", train: "l5-2", data: ["l5"],
    blurb: "Watch a Markov chain learn how dangerous every zone of the pitch is, then use it to rate Argentina's counter-attack pass by pass.",
    scenes: [
      { t: "192 zones: where do teams shoot?", d: "The grid shows s(z), the share of actions in each zone that are shots. Shooting only really happens near goal.", dur: 5000 },
      { t: "Value iteration: threat flows backwards", d: "xT = s·g + m·Σ T·xT, solved by substitution. Each iteration lets value flow one more pass back from where goals happen. 46 iterations to converge.", dur: 10000 },
      { t: "Where moves from midfield go", d: "The transition matrix T: successful moves from one central zone, arrow width = probability.", dur: 6000 },
      { t: "Rating a real counter-attack", d: "Each successful pass or carry earns xT(end) − xT(start). Mac Allister's final ball into the box is worth the most.", dur: 8000 },
    ],
    built: { pipeline: ["model_actions: open-play passes, carries, shots", "zone counts on a 16 × 12 grid", "s, g, m and T (192 × 192)", "value iteration to 1e-6", "xT added per action"], code: `xt = ExpectedThreat(nx=16, ny=12).fit(events)\nfor it in range(100):\n    new = s * g + m * (T @ xt)\nev["xt_added"] = xt.rate(ev)` },
    results: [["Iterations", "46"], ["Max xT (six-yard box)", "0.255"], ["Own box", "0.004"], ["Top xT/90, PL 15/16", "Payet 0.51"]],
    thumb(W, H, D) { const d = D.l5; return pitchSvg(W, H, "sb", "full", () => "", (P) => grid(P, d.grid, d.nx, d.ny, (v) => limeA(Math.sqrt(v / 0.26))), 4); },
    create(stage, D) {
      const d = D.l5, X = M.xt(d);
      let sc = 0, p = 0, vals = d.s, it = 0;
      const box = h("div", { style: { position: "absolute", inset: "10px" } });
      stage.append(box);
      const seq = d.sequence.filter((a) => a.xt != null);
      const m = K.mount(box, (W, H) => pitchSvg(W, H, "sb", "full", (P) => {
        let g = "";
        if (sc === 1) g += `<text x="16" y="${H - 18}" style="font:900 48px 'Big Shoulders Display'" fill="${LIME}">iteration ${it}</text>`;
        if (sc === 2) {
          const from = X.zone(66, 33), cw = 120 / d.nx, ch = 80 / d.ny;
          const sx = (from % d.nx) * cw + cw / 2, sy = Math.floor(from / d.nx) * ch + ch / 2;
          const top = X.rows[from].slice().sort((a, b) => b[1] - a[1]).slice(0, 16), mx = top[0][1];
          top.forEach(([j, v], k) => { if (j === from || k / top.length > p * 1.3) return; g += arrow(P, sx, sy, (j % d.nx) * cw + cw / 2, Math.floor(j / d.nx) * ch + ch / 2, LIME, 1 + 7 * v / mx, 0.35 + 0.6 * v / mx); });
          g += dot(P, sx, sy, 8, CHALK, 'stroke="#06110b" stroke-width="2"');
        }
        if (sc === 3) {
          const k = Math.min(seq.length, Math.floor(p * (seq.length + 1)));
          seq.slice(0, k).forEach((a, i) => {
            g += arrow(P, a.x, a.y, a.ex, a.ey, i === k - 1 ? LIME : "#7cc0f5", i === k - 1 ? 3.5 : 2, 1);
            g += label(P, (a.x + a.ex) / 2, (a.y + a.ey) / 2 - 2.5, `${a.player.split(" ").slice(-1)[0]} ${a.xt >= 0 ? "+" : ""}${a.xt.toFixed(3)}`, i === k - 1 ? `fill="${LIME}"` : "");
          });
        }
        return g;
      }, (P) => grid(P, vals, d.nx, d.ny, sc === 0 ? (v) => limeA(Math.sqrt(v / 0.35)) : (v) => limeA(Math.sqrt(v / 0.26)), sc === 1 && P.pw > 600)));
      return {
        scene(i) { sc = i; p = 0; vals = i === 0 ? d.s : i === 1 ? X.iterate(0) : d.grid; it = 0; m.redraw(); },
        tick(dt, s, pp) {
          p = pp;
          if (sc === 0) vals = d.s.map((v) => v * ease(Math.min(1, pp * 1.5)));
          if (sc === 1) { const ni = Math.min(d.iterations, Math.floor(pp * (d.iterations + 6))); if (ni !== it) { it = ni; vals = X.iterate(it); } }
          m.redraw();
        },
        state: () => ({ scene: sc, iteration: it }),
        destroy() { m.ro.disconnect(); },
      };
    },
  });
  function grid(P, vals, nx, ny, colorFn, annotate) {
    let g = "";
    const cw = 120 / nx, chh = 80 / ny;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const v = vals[j * nx + i];
      const [a, b] = P.map(i * cw, j * chh), [c, e] = P.map((i + 1) * cw, (j + 1) * chh);
      const x = Math.min(a, c), y = Math.min(b, e), w = Math.abs(c - a), hh = Math.abs(e - b);
      g += `<rect x="${x + 0.5}" y="${y + 0.5}" width="${w - 1}" height="${hh - 1}" rx="2" fill="${colorFn(v)}"/>`;
      if (annotate && w > 34) g += `<text x="${x + w / 2}" y="${y + hh / 2 + 4}" text-anchor="middle" font-size="10" font-family="JetBrains Mono" fill="${v > 0.09 ? "#06110b" : "rgba(238,244,234,.7)"}">${v.toFixed(2)}</text>`;
    }
    return g;
  }

  // ================================================================ 4 · VAEP
  DEMOS.push({
    id: "vaep", kicker: "Action values · 1.36M actions", title: "VAEP: valuing every action", train: "l5-4", data: ["l5"],
    blurb: "Two gradient-boosted models estimate P(score) and P(concede) after every action. Watch them value a goal, then a whole Premier League season.",
    scenes: [
      { t: "Argentina's 36th-minute counter", d: "Eight actions from Molina's pass to Di María's finish. The bars show P(score within 10 actions) after each one: 0.5% → 25% → goal.", dur: 9000 },
      { t: "Each action's value", d: "VAEP = ΔP(score) − ΔP(concede). Álvarez's pass and Mac Allister's ball into the box carry the move.", dur: 5500 },
      { t: "Scaled up: Premier League 2015/16", d: "Summed per player per 90 (min. 1,800'). Payet, Mahrez, Agüero, De Bruyne, Tadić lead. Blue = offensive, coral = defensive.", dur: 6500 },
      { t: "Read it critically", d: "Schmeichel 8th? Goal kicks after missed shots look like 'danger removed', so VAEP credits the keeper. A blind spot of the method, not a scouting tip.", dur: 6500 },
    ],
    built: { pipeline: ["to_actions: SPADL-style", "labels: scores/concedes in next 10", "features: last 3 actions, mirrored", "LightGBM × 2, GroupKFold(3)", "value = ΔP(score) − ΔP(concede)"], code: `a = vaep.to_actions(events)\nX, y = vaep.features(a), vaep.labels(a)\nprobs = vaep.fit_predict(X, y, a.match_id)\nvalues = vaep.value(a, probs)` },
    results: [["Actions", "1,360,540"], ["P(score) AUC", "0.815"], ["Predicted vs actual", "14,262 vs 14,302"], ["Top VAEP/90", "Payet 0.42"]],
    thumb(W, H, D) { const s = D.l5.sequence; return pitchSvg(W, H, "sb", "full", (P) => s.map((a, i) => arrow(P, a.x, a.y, a.ex, a.ey, i === s.length - 1 ? LIME : "#7cc0f5", 2, 1)).join(""), undefined, 4); },
    create(stage, D) {
      const d = D.l5, seq = d.sequence;
      let sc = 0, p = 0;
      const box = h("div", { style: { position: "absolute", inset: "10px" } });
      stage.append(box);
      const m = K.mount(box, (W, H) => {
        if (sc <= 1) {
          const k = sc === 0 ? Math.min(seq.length - 1, Math.floor(p * seq.length)) : seq.length - 1;
          const ph = Math.max(150, H * 0.58);
          const top = pitchSvg(W, ph, "sb", "full", (P) => seq.slice(0, k + 1).map((a, i) => arrow(P, a.x, a.y, a.ex, a.ey, i === k && sc === 0 ? LIME : "#7cc0f5", i === k ? 3.5 : 2, 1) + (i === k && sc === 0 ? label(P, a.x - 2, a.y - 3.5, a.player) : "")).join(""), undefined, 4);
          const ch = H - ph - 8, bw = W / seq.length;
          let g = "";
          seq.forEach((a, i) => {
            const x = i * bw + 4, on = i <= k;
            if (sc === 0) {
              const hh = (ch - 30) * a.ps * (on ? 1 : 0);
              g += `<rect x="${x}" y="${ch - 18 - hh}" width="${bw - 8}" height="${hh}" rx="4" fill="${i === k ? LIME : "rgba(200,255,46,.45)"}"/>` + (on ? `<text x="${x + (bw - 8) / 2}" y="${ch - 22 - hh}" text-anchor="middle" class="lbl">${(a.ps * 100).toFixed(1)}%</text>` : "");
            } else {
              const mx = Math.max(...seq.map((s) => Math.abs(s.v))), mid = (ch - 18) / 2, hh = (mid - 14) * Math.abs(a.v) / mx * ease(p);
              g += `<rect x="${x}" y="${a.v >= 0 ? mid - hh : mid}" width="${bw - 8}" height="${hh}" rx="4" fill="${a.v >= 0 ? BLUE : CORAL}"/><text x="${x + (bw - 8) / 2}" y="${a.v >= 0 ? mid - hh - 4 : mid + hh + 13}" text-anchor="middle" class="lbl">${(a.v >= 0 ? "+" : "") + a.v.toFixed(3)}</text>`;
            }
            g += `<text x="${x + (bw - 8) / 2}" y="${ch - 3}" text-anchor="middle" fill="#a2b8a8" font-size="11">${esc(a.player.split(" ").slice(-1)[0])}</text>`;
          });
          return top.replace("</svg>", "") + "</svg>" + `<svg width="${W}" height="${ch}" style="margin-top:8px">${g}</svg>`;
        }
        const rows = d.vaep_pl;
        const mx = Math.max(...rows.map((r) => r.offensive_value_p90 + Math.max(0, r.defensive_value_p90)));
        const bh = Math.min(26, (H - 20) / rows.length - 5);
        let g = "";
        rows.forEach((r, i) => {
          const y = 8 + i * (bh + 5), t = ease(Math.max(0, Math.min(1, (sc === 2 ? p * 1.6 : 1) - i * 0.04)));
          const kas = r.name.includes("Schmeichel");
          const dim = sc === 3 && !kas ? 0.3 : 1;
          const wo = (W - 330) * Math.max(0, r.offensive_value_p90) / mx * t, wd = (W - 330) * Math.max(0, r.defensive_value_p90) / mx * t;
          g += `<g opacity="${dim}"><text x="0" y="${y + bh / 2 + 4}" fill="${kas && sc === 3 ? LIME : CHALK}" font-size="13">${esc(r.name)}</text><rect x="190" y="${y}" width="${wo}" height="${bh}" fill="${BLUE}" rx="3"/><rect x="${190 + wo}" y="${y}" width="${wd}" height="${bh}" fill="${CORAL}" rx="3"/><text x="${196 + wo + wd}" y="${y + bh / 2 + 4}" class="lbl">${(r.vaep_value_p90 * t).toFixed(3)}</text></g>`;
        });
        return svg(W, H, g);
      });
      return { scene(i) { sc = i; p = 0; m.redraw(); }, tick(dt, s, pp) { p = pp; m.redraw(); }, state: () => ({ scene: sc }), destroy() { m.ro.disconnect(); } };
    },
  });

  // ================================================================ 5 · pitch control in motion
  DEMOS.push({
    id: "pc", kicker: "Tracking · 25 fps", title: "Pitch control in motion", train: "l6-3", data: ["l6"],
    blurb: "Fifteen seconds before a goal, with space ownership recomputed on every frame: Voronoi, then Spearman's physics-based model, then valued with xT.",
    scenes: [
      { t: "Voronoi: the nearest player owns the space", d: "Simple and fast, but it ignores momentum: a player sprinting away still 'owns' the space behind him.", dur: 6000, a: 0, b: 0.4 },
      { t: "Spearman pitch control", d: "Arrival times from position, velocity, a 0.7 s reaction and 5 m/s top speed, with uncertainty. Blue = home control probability, coral = away.", dur: 7000, a: 0.4, b: 0.78 },
      { t: "Value the space: control × xT", d: "Weighting owned space by how dangerous it is. The line shows the attackers' valuable space over time: it spikes as the cross is played.", dur: 8000, a: 0, b: 1, val: true },
      { t: "The assist, in slow motion", d: "Two seconds around the cross. Watch the lime pocket open in the box as the run arrives.", dur: 7000, slow: true, val: true },
    ],
    built: { pipeline: ["tracking(2): metres, home attacks →", "Savitzky–Golay velocities", "time-to-intercept per player", "integrate control rates (per cell)", "× xT resampled to the grid"], code: `tv = kinematics.add_velocities(metrica.tracking(2))\nP, xs, ys = pitch_control.pitch_control(frame, "Home")\nvalue = xt.resample(len(xs), len(ys), flip_y=True)\npitch_control.space_value(P, value)` },
    results: [["Frames in clip", "182 (12.5 fps)"], ["Compute per frame", "~5–10 ms"], ["Reaction time", "0.7 s"], ["Max speed", "5 m/s"]],
    thumb(W, H, D) { const f = clip(D); const fr = f[Math.floor(f.length * 0.7)]; const s = M.control(fr.pl, fr.ball, "pc", M.PC, 24, 16); return pitchSvg(W, H, "tr", "full", (P) => trackMarks(P, fr, { r: 3.5 }), (P) => surfRects(P, s, 24, 16, pcCol), 4); },
    create(stage, D) {
      const F = clip(D), d = D.l6;
      const ai = F.findIndex((f) => f.f >= d.assist_frame);
      const nx = 40, ny = 26, xtv = xtOnTrack(d.xt_grid);
      const val = new Float32Array(nx * ny);
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) val[j * nx + i] = xtv(((i + 0.5) / nx) * 106, ((j + 0.5) / ny) * 68);
      const series = new Array(F.length).fill(null);
      let sc = 0, fi = 0, mode = "voronoi", valOn = false, surf = null, sAt = -1, sMode = "";
      stage.style.display = "grid"; stage.style.gridTemplateRows = "minmax(0,1fr) 120px"; stage.style.gap = "8px";
      const a = h("div", { style: { position: "relative" } }), b = h("div", { style: { position: "relative" } });
      stage.append(a, b);
      const compute = () => {
        if (sAt === fi && sMode === mode) return;
        const f = F[fi];
        surf = M.control(f.pl, f.ball, mode === "voronoi" ? "voronoi" : "pc", M.PC, nx, ny);
        sAt = fi; sMode = mode;
        if (mode !== "voronoi") { let v = 0; for (let q = 0; q < surf.length; q++) v += surf[q] * val[q]; series[fi] = v / surf.length; }
      };
      const pm = K.mount(a, (W, H) => { compute(); return pitchSvg(W, H, "tr", "full", (P) => trackMarks(P, F[fi], { vel: mode !== "voronoi" }), (P) => surfRects(P, surf, nx, ny, valOn ? (v, k) => limeA(Math.sqrt(v * val[k] / 0.2)) : pcCol), 6); });
      const cm = K.mount(b, (W, H) => {
        const m = { l: 44, r: 10, t: 16, b: 22 };
        const xs = K.scale(0, F.length - 1, m.l, W - m.r), mx = Math.max(0.004, ...series.filter((v) => v != null));
        const ys = K.scale(0, mx * 1.1, H - m.b, m.t);
        let g = K.axes(W, H, m, K.scale(0, F[F.length - 1].t - F[0].t, m.l, W - m.r), ys, { yl: "attackers' valuable space", yf: (v) => v.toFixed(3), xf: (v) => v + "s" });
        let pth = "";
        series.forEach((v, k) => { if (v != null) pth += (pth ? "L" : "M") + xs(k) + " " + ys(v); });
        g += `<path d="${pth}" fill="none" stroke="${LIME}" stroke-width="2.5"/><line x1="${xs(ai)}" x2="${xs(ai)}" y1="${m.t}" y2="${H - m.b}" stroke="${GOLD}" stroke-dasharray="4 4"/><line x1="${xs(fi)}" x2="${xs(fi)}" y1="${m.t}" y2="${H - m.b}" stroke="${CHALK}" stroke-opacity=".6"/>`;
        return svg(W, H, g);
      });
      return {
        scene(i, s) { sc = i; mode = i === 0 ? "voronoi" : "pc"; valOn = !!s.val; fi = s.slow ? Math.max(0, ai - 12) : Math.floor(s.a * (F.length - 1)); pm.redraw(); cm.redraw(); },
        tick(dt, s, p) {
          const nf = s.slow ? Math.min(F.length - 1, ai - 12 + Math.floor(p * 24)) : Math.floor(lerp(s.a, s.b, p) * (F.length - 1));
          if (nf !== fi) { fi = nf; pm.redraw(); cm.redraw(); }
        },
        state: () => ({ scene: sc, model: mode, frame: F[fi].f, spaceValue: series[fi] }),
        destroy() { pm.ro.disconnect(); cm.ro.disconnect(); },
      };
    },
  });

  // ================================================================ 6 · physical
  DEMOS.push({
    id: "physical", kicker: "Tracking · sports science", title: "Physical output, measured", train: "l6-2", data: ["l6"],
    blurb: "Speeds from smoothed tracking data: live trails coloured by speed, who's sprinting right now, and the full-match distance and sprint tables.",
    scenes: [
      { t: "Trails coloured by speed", d: "The last 1.2 seconds of every player's path. Brighter lime = faster. Above 7 m/s (25 km/h) is a sprint.", dur: 8000 },
      { t: "Who's moving fastest, right now", d: "Live speed of the ten quickest players in each frame, from Savitzky–Golay-smoothed velocities.", dur: 7000 },
      { t: "Full match: distance covered", d: "Outfield players 9–12 km, keepers ~3.5 km. Blue = home, coral = away.", dur: 6000 },
      { t: "Sprints", d: "Runs above 7 m/s lasting at least a second. The wide players and forwards dominate.", dur: 5000 },
    ],
    built: { pipeline: ["positions (25 fps, metres)", "differences / dt", "Savitzky–Golay, cap 12 m/s", "speed zones: HSR > 5.5, sprint > 7 m/s", "per-player summary"], code: `tv = kinematics.add_velocities(tr, window=7, polyorder=1)\nphys = kinematics.physical_summary(tv)\nphys.sort_values("distance_km", ascending=False)` },
    results: [["Top distance", "~11.9 km"], ["HSR threshold", "5.5 m/s"], ["Sprint threshold", "7 m/s ≥ 1 s"], ["Keeper distance", "~3.6 km"]],
    thumb(W, H, D) { const F = clip(D); return pitchSvg(W, H, "tr", "full", (P) => { let g = ""; for (const id of D.l6.ids) { const pts = F.filter((_, i) => i % 3 === 0).map((f) => f.pl.find((p) => p.id === id)).filter(Boolean).map((p) => P.map(p.x, p.y).join(",")); g += `<polyline points="${pts.join(" ")}" fill="none" stroke="${id.startsWith("Home") ? BLUE : CORAL}" stroke-width="1.5" stroke-opacity=".7"/>`; } return g; }, undefined, 4); },
    create(stage, D) {
      const F = clip(D), phys = D.l6.physical;
      let sc = 0, fi = 0, p = 0;
      const box = h("div", { style: { position: "absolute", inset: "10px" } });
      stage.append(box);
      const sp = (q) => (q && q.vx != null ? Math.hypot(q.vx, q.vy) : 0);
      const m = K.mount(box, (W, H) => {
        if (sc <= 1) {
          const pw = sc === 1 ? W * 0.62 : W;
          let out = pitchSvg(pw, H, "tr", "full", (P) => {
            let g = "";
            for (const pl of F[fi].pl) {
              const hist = F.slice(Math.max(0, fi - 15), fi + 1).map((f) => f.pl.find((q) => q.id === pl.id)).filter(Boolean);
              for (let k = 1; k < hist.length; k++) {
                const [x1, y1] = P.map(hist[k - 1].x, hist[k - 1].y), [x2, y2] = P.map(hist[k].x, hist[k].y);
                g += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${limeA(sp(hist[k]) / 8)}" stroke-width="3" stroke-linecap="round"/>`;
              }
            }
            return g + trackMarks(P, F[fi], { r: 6 });
          }, undefined, 6);
          if (sc === 1) {
            const now = F[fi].pl.map((q) => ({ id: q.id, home: q.home, v: sp(q) })).sort((a, b) => b.v - a.v).slice(0, 10);
            let g = "";
            const bh = Math.min(28, (H - 20) / 10 - 6);
            now.forEach((q, i) => {
              const y = 10 + i * (bh + 6), w = (W - pw - 120) * Math.min(1, q.v / 9);
              g += `<text x="0" y="${y + bh / 2 + 4}" fill="${q.home ? "#7cc0f5" : "#ff8e66"}" font-size="13" font-family="JetBrains Mono">${esc(q.id.replace("_", " #"))}</text><rect x="76" y="${y}" width="${w}" height="${bh}" rx="4" fill="${q.v >= 7 ? LIME : q.v >= 5.5 ? GOLD : "rgba(238,244,234,.35)"}"/><text x="${82 + w}" y="${y + bh / 2 + 4}" class="lbl">${(q.v * 3.6).toFixed(1)} km/h</text>`;
            });
            out += `<svg width="${W - pw - 10}" height="${H}" style="position:absolute;left:${pw + 10}px;top:0">${g}</svg>`;
          }
          return out;
        }
        const key = sc === 2 ? "distance_km" : "sprints";
        const rows = phys.filter((r) => r.minutes > 60).slice().sort((a, b) => b[key] - a[key]);
        const mx = rows[0][key], bh = Math.min(22, (H - 10) / rows.length - 3);
        let g = "";
        rows.forEach((r, i) => {
          const y = 4 + i * (bh + 3), t = ease(Math.max(0, Math.min(1, p * 1.6 - i * 0.03))), w = (W - 190) * (r[key] / mx) * t;
          g += `<text x="0" y="${y + bh / 2 + 4}" fill="#a2b8a8" font-size="12" font-family="JetBrains Mono">${esc(r.player.replace("_", " #"))}</text><rect x="90" y="${y}" width="${w}" height="${bh}" rx="3" fill="${r.team === "Home" ? BLUE : CORAL}"/><text x="${96 + w}" y="${y + bh / 2 + 4}" class="lbl">${key === "sprints" ? Math.round(r[key] * t) : (r[key] * t).toFixed(1) + " km"}</text>`;
        });
        return svg(W, H, g);
      });
      return {
        scene(i) { sc = i; p = 0; fi = i === 1 ? Math.floor(F.length * 0.45) : 0; m.redraw(); },
        tick(dt, s, pp) { p = pp; if (sc <= 1) fi = Math.min(F.length - 1, (sc === 1 ? Math.floor(F.length * 0.45) : 0) + Math.floor(pp * (sc === 1 ? F.length * 0.55 : F.length * 0.95))); m.redraw(); },
        state: () => ({ scene: sc }),
        destroy() { m.ro.disconnect(); },
      };
    },
  });

  // ================================================================ 7 · scouting engine
  DEMOS.push({
    id: "scout", kicker: "Recruitment · 5 tournaments", title: "The scouting engine", train: "l3-5", data: ["l3"],
    blurb: "Percentile radars and cosine similarity across 788 players: from Lamine Yamal's profile to a shortlist of stylistic matches in seconds.",
    scenes: [
      { t: "Lamine Yamal: percentile profile", d: "Eight winger metrics, each ranked against the 100 wingers with 270+ minutes. 98th percentile for expected assists, 99th for key passes.", dur: 5500 },
      { t: "Search: who plays like him?", d: "Z-score every metric within the position group, then compare profile vectors by cosine similarity.", dur: 9500 },
      { t: "The shortlist", d: "Similar style is not equal quality. The shortlist is where the video work starts, not where it ends.", dur: 5000 },
    ],
    built: { pipeline: ["player_table: per 90, min 270'", "percentiles within position", "StandardScaler z-scores", "PCA (90% variance)", "cosine similarity ranking"], code: `pct = table.groupby("position_group")[metrics].rank(pct=True) * 100\nsims = scouting.similar_players(table, yamal_id, n=8)` },
    results: [["Players", "788"], ["Wingers (270'+)", "100"], ["Closest to Yamal", "Grealish 0.98"], ["Method", "z-score → cosine"]],
    thumb(W, H, D) { const P = l3players(D), y = P.find((p) => p.name === "Lamine Yamal") || P[0]; return radarSvg(W, H, D, y, null, 1, true); },
    create(stage, D) {
      const P = l3players(D), d = D.l3;
      const A = P.find((p) => p.name === "Lamine Yamal") || P[0];
      const mets = d.role_metrics[A.pos], pool = P.filter((p) => p.pos === A.pos);
      const { Z } = M.standardize(pool.map((x) => mets.map((m) => x[m])));
      const ia = pool.indexOf(A);
      const sims = pool.map((x, j) => ({ x, s: M.cosine(Z[j], Z[ia]) })).filter((o) => o.x !== A).sort((a, b) => b.s - a.s).slice(0, 8);
      let sc = 0, p = 0;
      const box = h("div", { style: { position: "absolute", inset: "10px" } });
      stage.append(box);
      const m = K.mount(box, (W, H) => {
        if (sc === 0) return radarSvg(W, H, D, A, null, ease(p));
        if (sc === 1) { const k = Math.min(3, Math.floor(p * 4)), q = (p * 4) % 1; return radarSvg(W, H, D, A, sims[k].x, ease(Math.min(1, q * 2)), false, `${sims[k].x.name} · ${sims[k].x.team} · similarity ${sims[k].s.toFixed(3)}`); }
        let g = `<text x="0" y="18" fill="#a2b8a8" font-size="12" font-family="JetBrains Mono">CLOSEST WINGERS TO LAMINE YAMAL</text>`;
        const bh = Math.min(34, (H - 40) / sims.length - 8);
        sims.forEach((o, i) => { const y = 34 + i * (bh + 8), t = ease(Math.max(0, Math.min(1, p * 1.7 - i * 0.07))); const w = (W - 330) * o.s * t; g += `<text x="0" y="${y + bh / 2 + 5}" fill="${CHALK}" font-size="14">${esc(o.x.name)} · ${esc(o.x.team)}</text><rect x="250" y="${y}" width="${w}" height="${bh}" rx="5" fill="${i === 0 ? LIME : "rgba(238,244,234,.4)"}"/><text x="${256 + w}" y="${y + bh / 2 + 5}" class="lbl">${(o.s * t).toFixed(3)}</text>`; });
        return svg(W, H, g);
      });
      return { scene(i) { sc = i; p = 0; m.redraw(); }, tick(dt, s, pp) { p = pp; m.redraw(); }, state: () => ({ scene: sc }), destroy() { m.ro.disconnect(); } };
    },
  });
  function radarSvg(W, H, D, A, B, t = 1, mini = false, caption = "") {
    const d = D.l3, mets = d.role_metrics[A.pos] || d.role_metrics.CM, pool = l3players(D).filter((x) => x.pos === A.pos);
    const pct = (p) => mets.map((m) => M.pctRank(pool.map((x) => x[m]), p[m]));
    const va = pct(A), vb = B ? pct(B) : null;
    const cx = W / 2, cy = H / 2 + (mini ? 0 : 10), R = Math.min(W, H) / 2 - (mini ? 14 : 64), n = mets.length;
    const pt = (i, v) => { const a = -Math.PI / 2 + (i / n) * 2 * Math.PI; return [cx + Math.cos(a) * R * v / 100, cy + Math.sin(a) * R * v / 100]; };
    let g = "";
    for (const r of [25, 50, 75, 100]) g += `<polygon points="${mets.map((_, i) => pt(i, r).join(",")).join(" ")}" fill="none" stroke="rgba(238,244,234,${r === 100 ? 0.25 : 0.09})"/>`;
    if (!mini) mets.forEach((m, i) => { const [lx, ly] = pt(i, 122); g += `<text x="${lx}" y="${ly + 4}" text-anchor="middle" fill="#a2b8a8" font-size="12">${esc(d.metric_labels[m] || m)}</text>`; });
    g += `<polygon points="${va.map((v, i) => pt(i, v * (B ? 1 : t)).join(",")).join(" ")}" fill="${LIME}" fill-opacity=".16" stroke="${LIME}" stroke-width="2.5"/>`;
    if (vb) g += `<polygon points="${vb.map((v, i) => pt(i, v * t).join(",")).join(" ")}" fill="${CORAL}" fill-opacity=".14" stroke="${CORAL}" stroke-width="2.5"/>`;
    if (!mini) g += `<text x="10" y="22" fill="${LIME}" font-size="14" font-weight="700">${esc(A.name)}</text>` + (caption ? `<text x="10" y="42" fill="${CORAL}" font-size="14" font-weight="700">${esc(caption)}</text>` : "");
    return svg(W, H, g);
  }

  // ================================================================ 8 · team styles
  DEMOS.push({
    id: "styles", kicker: "Unsupervised learning · 120 teams", title: "Team styles, discovered", train: "l7-1", data: ["l7"],
    blurb: "Ten style features per team per tournament, projected with PCA and clustered with k-means: watch the archetypes emerge iteration by iteration.",
    scenes: [
      { t: "120 teams, 10 style features each", d: "Possession, PPDA, field tilt, defensive height, directness, pass length, crossing, counters, set pieces, high turnovers. Each dot is one team at one tournament.", dur: 4500 },
      { t: "PCA: squash 10 features into 2 axes", d: "The first two principal components keep the most variance. Similar teams land close together.", dur: 5000 },
      { t: "k-means finds 3 archetypes", d: "Centroids (rings) start at random teams; every iteration reassigns teams and moves the centroids, until nothing changes.", dur: 8000 },
      { t: "Meet the archetypes", d: "Possession and territory; deep block and passive press; direct and cross-heavy. Low silhouette (≈0.2): styles blend, so treat these as archetypes, not boxes.", dur: 7500 },
    ],
    built: { pipeline: ["team_style_table: 10 features", "StandardScaler", "PCA → 2 components", "k-means (k=3, k-means++)", "describe centroids"], code: `Z = StandardScaler().fit_transform(style[features])\nkm = KMeans(n_clusters=3, n_init=20).fit(Z)\nxy = PCA(n_components=2).fit_transform(Z)` },
    results: [["Teams", "120"], ["Silhouette k=2", "0.210"], ["Silhouette k=3", "0.202"], ["Silhouette k=4", "0.164"]],
    thumb(W, H, D) { const S = styleModel(D); return svg(W, H, S.rows.map((r, i) => `<circle cx="${S.sx(W)(S.xy[i][0])}" cy="${S.sy(H)(S.xy[i][1])}" r="3.5" fill="${[BLUE, CORAL, AQUA][S.final[i]]}"/>`).join("")); },
    create(stage, D) {
      const S = styleModel(D);
      let sc = 0, p = 0;
      const box = h("div", { style: { position: "absolute", inset: "10px" } });
      stage.append(box);
      let s0 = 3;
      const rnd = S.rows.map(() => [((s0 = (s0 * 16807) % 2147483647) / 2147483647), ((s0 = (s0 * 16807) % 2147483647) / 2147483647)]);
      const m = K.mount(box, (W, H) => {
        const sx = S.sx(W), sy = S.sy(H);
        let g = "";
        const hist = S.hist, step = sc === 2 ? Math.min(hist.length - 1, Math.floor(p * hist.length)) : hist.length - 1;
        S.rows.forEach((r, i) => {
          const [px, py] = sc === 0 ? [rnd[i][0] * W, rnd[i][1] * H] : sc === 1 ? [lerp(rnd[i][0] * W, sx(S.xy[i][0]), ease(p)), lerp(rnd[i][1] * H, sy(S.xy[i][1]), ease(p))] : [sx(S.xy[i][0]), sy(S.xy[i][1])];
          const lab = sc >= 2 ? hist[step].labels[i] : -1;
          let col = lab >= 0 ? [BLUE, CORAL, AQUA][lab] : "rgba(238,244,234,.45)";
          let op = sc === 0 ? ease(Math.min(1, p * 2)) : 1;
          if (sc === 3) { const k = Math.min(2, Math.floor(p * 3)); if (lab !== k) { col = "rgba(238,244,234,.18)"; } }
          g += `<circle cx="${px}" cy="${py}" r="${sc === 3 ? 6 : 5}" fill="${col}" fill-opacity="${op}" stroke="#06110b"/>`;
          if (sc === 3 && lab === Math.min(2, Math.floor(p * 3)) && ["Spain", "Germany", "Argentina", "France", "Morocco", "England", "Japan", "Portugal", "Uruguay", "Italy"].includes(r.team)) g += `<text x="${px + 8}" y="${py + 4}" class="lbl">${esc(r.team)} ${esc(S.tag[r.comp])}</text>`;
        });
        if (sc === 2) hist[step].centers.forEach((c, k) => { const [x, y] = S.proj(c); g += `<circle cx="${sx(x)}" cy="${sy(y)}" r="16" fill="none" stroke="${[BLUE, CORAL, AQUA][k]}" stroke-width="3"/><circle cx="${sx(x)}" cy="${sy(y)}" r="3" fill="${CHALK}"/>`; });
        if (sc === 2) g += `<text x="12" y="${H - 14}" style="font:900 40px 'Big Shoulders Display'" fill="${LIME}">iteration ${step + 1}</text>`;
        if (sc === 3) { const k = Math.min(2, Math.floor(p * 3)); g += `<text x="12" y="${H - 14}" style="font:900 34px 'Big Shoulders Display'" fill="${[BLUE, CORAL, AQUA][k]}">${esc(S.describe(k))}</text>`; }
        return svg(W, H, g);
      });
      return { scene(i) { sc = i; p = 0; m.redraw(); }, tick(dt, s, pp) { p = pp; m.redraw(); }, state: () => ({ scene: sc }), destroy() { m.ro.disconnect(); } };
    },
  });
  function styleModel(D) {
    if (styleModel._c) return styleModel._c;
    const d = D.l7;
    const rows = d.rows.map((r) => ({ team: r[0], comp: r[1], f: r.slice(3) }));
    const { Z } = M.standardize(rows.map((r) => r.f));
    const pca = M.pca2(Z);
    // k-means with recorded history (deterministic k-means++)
    let s = 7;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const d2 = (a, b) => a.reduce((t, v, i) => t + (v - b[i]) ** 2, 0);
    const C = [Z[Math.floor(rnd() * Z.length)].slice()];
    while (C.length < 3) {
      const ds = Z.map((z) => Math.min(...C.map((c) => d2(z, c)))), tot = ds.reduce((a, b) => a + b, 0);
      let r = rnd() * tot, i = 0;
      while (r > ds[i] && i < ds.length - 1) { r -= ds[i]; i++; }
      C.push(Z[i].slice());
    }
    const hist = [];
    let lab = Z.map(() => -1);
    for (let it = 0; it < 30; it++) {
      const nl = Z.map((z) => { let b = 0, bd = Infinity; C.forEach((c, j) => { const dd = d2(z, c); if (dd < bd) { bd = dd; b = j; } }); return b; });
      hist.push({ labels: nl, centers: C.map((c) => c.slice()) });
      if (nl.every((v, i) => v === lab[i])) break;
      lab = nl;
      for (let j = 0; j < 3; j++) { const mem = Z.filter((_, i) => lab[i] === j); if (mem.length) C[j] = mem[0].map((_, f) => M.mean(mem.map((q) => q[f]))); }
    }
    const xs = pca.xy.map((p) => p[0]), ys = pca.xy.map((p) => p[1]);
    const proj = (c) => pca.comps.map((cp) => c.reduce((t, x, i) => t + x * cp.v[i], 0));
    const final = hist[hist.length - 1];
    const describe = (k) => final.centers[k].map((v, j) => [v, j]).sort((a, b) => Math.abs(b[0]) - Math.abs(a[0])).slice(0, 3).map(([v, j]) => d.phrases[d.features[j]][v > 0 ? 0 : 1]).join(", ");
    return (styleModel._c = {
      rows, xy: pca.xy, hist, proj, describe, final: final.labels,
      sx: (W) => K.scale(Math.min(...xs) - 0.6, Math.max(...xs) + 0.6, 16, W - 16), sy: (H) => K.scale(Math.min(...ys) - 0.6, Math.max(...ys) + 0.6, H - 60, 16),
      tag: { wc2022: "WC22", euro2024: "E24", euro2020: "E20", copa2024: "CA24", afcon2023: "AFCON" },
    });
  }

  // ================================================================ 9 · finishing
  DEMOS.push({
    id: "finishing", kicker: "Statistics · Bayesian shrinkage", title: "Skill or luck? Finishing", train: "l4-6", data: ["l4"],
    blurb: "The 12 'best finishers' by goals ÷ xG, then the same players after Bayesian shrinkage, and why more shots means more certainty.",
    scenes: [
      { t: "The 12 'best finishers' (raw goals ÷ xG)", d: "Rashford 2.5×, Grimaldo 1.9×, Shaqiri 1.9×… Most from fewer than 80 shots.", dur: 5000 },
      { t: "Shrink towards the average", d: "Goals ~ Poisson(θ × xG), θ ~ Gamma (sd 0.15). The posterior pulls small samples hard towards the league average; the bars are 90% intervals.", dur: 6500 },
      { t: "Rashford's posterior, shot by shot", d: "Start from the prior (dashed) and add his 8 goals from 3.2 xG: the curve moves right, but only a little.", dur: 6500 },
      { t: "Same ratio, ten times the shots", d: "Keep 2.5× but grow the sample to 30 xG: the posterior tightens and moves much closer to the raw ratio. Sample size is everything.", dur: 6500 },
    ],
    built: { pipeline: ["goals and xG per player", "Gamma prior (mean, sd)", "posterior Gamma(a + G, b + xG)", "90% credible interval", "split-half reliability"], code: `shr = finishing.shrink(players, prior_sd=0.15)\nfinishing.split_half_reliability(shots)    # 0.01` },
    results: [["League goals/xG", "1.08"], ["Split-half reliability", "0.01"], ["Rashford raw → shrunk", "2.51× → 1.17×"], ["Prior sd", "0.15"]],
    thumb(W, H, D) { const f = D.l4.finishers; const xs = K.scale(0.8, 2.6, 10, W - 10); return svg(W, H, f.map((r, i) => { const y = 12 + i * ((H - 24) / f.length); return `<line x1="${xs(r.posterior_mean)}" x2="${xs(r.raw_ratio)}" y1="${y}" y2="${y}" stroke="rgba(238,244,234,.2)"/><circle cx="${xs(r.raw_ratio)}" cy="${y}" r="3.5" fill="none" stroke="#a2b8a8"/><circle cx="${xs(r.posterior_mean)}" cy="${y}" r="4" fill="${LIME}"/>`; }).join("")); },
    create(stage, D) {
      const d = D.l4, f = d.finishers, mean = d.league_mean;
      let sc = 0, p = 0;
      const box = h("div", { style: { position: "absolute", inset: "10px" } });
      stage.append(box);
      const m = K.mount(box, (W, H) => {
        if (sc <= 1) {
          const xs = K.scale(0.7, 2.7, 200, W - 20), rh = (H - 40) / f.length;
          let g = `<line x1="${xs(mean)}" x2="${xs(mean)}" y1="10" y2="${H - 26}" stroke="rgba(238,244,234,.35)"/><text x="${xs(mean) + 4}" y="${H - 10}" fill="#a2b8a8" font-size="12">league average ${mean.toFixed(2)}×</text>`;
          f.forEach((r, i) => {
            const y = 14 + i * rh + rh / 2, t = sc === 0 ? ease(Math.max(0, Math.min(1, p * 1.6 - i * 0.05))) : 1, s = sc === 1 ? ease(Math.max(0, Math.min(1, p * 1.4 - i * 0.03))) : 0;
            g += `<text x="0" y="${y + 4}" fill="${CHALK}" font-size="13">${esc(r.name)} <tspan fill="#6d8a76">${r.goals}G / ${r.xg.toFixed(1)}xG</tspan></text>`;
            if (sc === 1) g += `<line x1="${xs(lerp(r.posterior_mean, r.ci_low, s))}" x2="${xs(lerp(r.posterior_mean, r.ci_high, s))}" y1="${y}" y2="${y}" stroke="${LIME}" stroke-opacity=".4" stroke-width="5" stroke-linecap="round"/>`;
            g += `<circle cx="${xs(r.raw_ratio)}" cy="${y}" r="6" fill="none" stroke="#a2b8a8" stroke-width="2" opacity="${t}"/>`;
            if (sc === 1) g += `<circle cx="${xs(lerp(r.raw_ratio, r.posterior_mean, s))}" cy="${y}" r="7" fill="${LIME}" stroke="#06110b"/>`;
          });
          return svg(W, H, g);
        }
        const G = sc === 2 ? 8 * ease(p) : 8 * (1 + 9 * ease(p)), X = sc === 2 ? 3.2 * ease(p) + 1e-6 : 3.2 * (1 + 9 * ease(p));
        const post = M.posterior(G, X, mean, 0.15);
        const mm = { l: 40, r: 16, t: 24, b: 36 }, xs = K.scale(0, 3, mm.l, W - mm.r);
        const ymax = 14;
        const ys = K.scale(0, ymax, H - mm.b, mm.t);
        let g = K.axes(W, H, mm, xs, ys, { xl: "finishing multiplier θ", yt: [] });
        let pp = "", pr = "";
        for (let x = 0.02; x <= 3; x += 0.01) { pp += (pp ? "L" : "M") + xs(x) + " " + ys(Math.min(ymax, M.gammaPdf(x, post.a, post.b))); pr += (pr ? "L" : "M") + xs(x) + " " + ys(Math.min(ymax, M.gammaPdf(x, post.a0, post.b0))); }
        g += `<path d="${pr}" fill="none" stroke="rgba(238,244,234,.35)" stroke-dasharray="5 4"/><path d="${pp}" fill="none" stroke="${LIME}" stroke-width="3"/>`;
        g += `<line x1="${xs(2.5)}" x2="${xs(2.5)}" y1="${mm.t}" y2="${H - mm.b}" stroke="${CORAL}" stroke-width="2"/><text x="${xs(2.5) + 5}" y="${mm.t + 12}" fill="${CORAL}" font-size="12">raw 2.5×</text>`;
        g += `<text x="${W - 16}" y="${mm.t + 14}" text-anchor="end" style="font:900 30px 'Big Shoulders Display'" fill="${LIME}">${G.toFixed(0)} goals / ${X.toFixed(1)} xG → ${post.mean.toFixed(2)}×</text><text x="${W - 16}" y="${mm.t + 36}" text-anchor="end" fill="#a2b8a8" font-size="13">90% interval ${post.lo.toFixed(2)}–${post.hi.toFixed(2)}</text>`;
        return svg(W, H, g);
      });
      return { scene(i) { sc = i; p = 0; m.redraw(); }, tick(dt, s, pp) { p = pp; m.redraw(); }, state: () => ({ scene: sc }), destroy() { m.ro.disconnect(); } };
    },
  });

  // ---------------------------------------------------------------- mode: gallery + player
  window.DEMO_LIST = DEMOS;
  window.DH = { ev1, clip, shotsRows, l3players, styleModel, pitchSvg, trackMarks, surfRects, pcCol, xtOnTrack, grid, radarSvg, svg, dot, arrow, label, DEFS, ease, lerp, limeA };
  window.DEMO = {
    mount(el, APP, sub) {
      let player = null;
      const show = async (id) => {
        if (player) { player.destroy(); player = null; }
        el.innerHTML = "";
        const d = DEMOS.find((x) => x.id === id);
        if (!d) return gallery();
        player = await play(el, APP, d);
      };
      const gallery = async () => {
        el.innerHTML = "";
        const head = h("div", { class: "subhead" }, h("h1", {}, "Demo"), h("span", { class: "hint" }, "Nine finished solutions, narrated and animated on real data. Pick one; each takes about 25 seconds."));
        const g = h("div", { class: "gallery" });
        el.append(head, g);
        APP.setCoach(() => ({ where: "the Demo gallery", about: "A gallery of animated demos: " + DEMOS.map((d) => d.title).join("; "), state: {} }));
        const need = [...new Set(DEMOS.flatMap((d) => d.data))];
        await Promise.all(need.map(APP.load));
        for (const d of DEMOS) {
          const vis = h("div", { class: "dv" });
          const seen = APP.isMarked("demo_" + d.id);
          const card = h("button", { type: "button", class: "dcard" }, vis, h("div", { class: "db" }, h("div", { class: "dk" }, d.kicker), h("h3", {}, d.title), h("p", {}, d.blurb), h("div", { class: "seen" + (seen ? " ok" : "") }, seen ? "✓ watched" : `▶ ${d.scenes.length} scenes`)));
          card.onclick = () => APP.nav("demo-" + d.id);
          g.append(card);
          const mm = K.mount(vis, (W, H) => { try { return d.thumb(W, H, APP.DATA); } catch (e) { return ""; } });
          void mm;
        }
      };
      show(sub);
      return { update: (s) => show(s), destroy() { if (player) player.destroy(); } };
    },
  };

  async function play(el, APP, d) {
    const wrap = h("div", { class: "player" });
    const head = h("div", { class: "subhead" }, K.btn("← All demos", () => APP.nav("demo")), h("h1", {}, d.title), h("span", { class: "hint" }, d.kicker));
    el.append(head, wrap);
    const capS = h("span", { class: "sc" }), capT = h("span", { class: "ct" }), capD = h("span", { class: "cs" });
    const pv = h("div", { class: "pv" });
    const pc = h("div", { class: "pc" });
    const stg = h("div", { class: "pstage" }, h("div", { class: "cap" }, capS, capT, capD), pv, pc);
    const side = h("div", { class: "side" });
    wrap.append(stg, side);
    pv.innerHTML = '<p class="note">Loading data…</p>';
    await Promise.all(d.data.map(APP.load));
    pv.innerHTML = "";
    const inner = h("div", { style: { position: "absolute", inset: "0" } });
    pv.append(inner);
    const demo = d.create(inner, APP.DATA);
    let si = 0, t = 0, playing = !matchMedia("(prefers-reduced-motion: reduce)").matches, speed = 1, raf = 0, last = 0, alive = true;
    const playBtn = K.btn(playing ? "❚❚" : "▶", () => { playing = !playing; playBtn.textContent = playing ? "❚❚" : "▶"; if (playing && si === d.scenes.length - 1 && t >= d.scenes[si].dur) { enter(0); } });
    const restart = K.btn("↺", () => { enter(0); playing = true; playBtn.textContent = "❚❚"; });
    const spd = K.btn("1×", () => { speed = speed === 1 ? 2 : speed === 2 ? 0.5 : 1; spd.textContent = speed + "×"; });
    const chips = d.scenes.map((s, i) => { const b = h("button", { type: "button", class: "scn", title: s.t }, h("i"), h("span", {}, `${i + 1} · ${s.t}`)); b.onclick = () => { enter(i); }; return b; });
    pc.append(playBtn, restart, spd, ...chips);
    // side panel
    let tab = "see";
    const tabs = h("div", { class: "tabs" }), body = h("div", { class: "pbody" });
    side.append(tabs, body);
    const paintSide = () => {
      tabs.innerHTML = "";
      for (const [k, tt] of [["see", "What you see"], ["built", "How it's built"], ["res", "Results"]]) {
        const b = h("button", { type: "button", class: tab === k ? "on" : "" }, tt);
        b.onclick = () => { tab = k; paintSide(); };
        tabs.append(b);
      }
      body.innerHTML = "";
      if (tab === "see") {
        body.append(h("div", { class: "kick" }, d.kicker.toUpperCase()), h("h2", {}, d.title), h("p", { class: "brief" }, d.blurb));
        const mv = h("div", { class: "moves" }, h("h3", {}, "Scenes"));
        d.scenes.forEach((s, i) => { const r = h("div", { class: "mv" + (i < si ? " ok" : i === si ? " next" : ""), style: { cursor: "pointer" } }, h("span", { class: "ck" }, i < si ? "✓" : String(i + 1)), h("span", {}, h("b", {}, s.t), h("br"), h("span", { class: "hint" }, s.d))); r.onclick = () => enter(i); mv.append(r); });
        body.append(mv);
      } else if (tab === "built") {
        const mv = h("div", { class: "moves", style: { marginTop: 0, borderTop: 0, paddingTop: 0 } }, h("h3", {}, "Pipeline"));
        d.built.pipeline.forEach((s, i) => mv.append(h("div", { class: "mv" }, h("span", { class: "ck", style: { background: "transparent", color: "#c8ff2e", borderColor: "#c8ff2e" } }, String(i + 1)), h("span", {}, s))));
        body.append(mv, h("h3", { style: { font: "800 16px var(--disp)", textTransform: "uppercase", color: "#a2b8a8", margin: "14px 0 8px" } }, "Key code"), h("pre", { class: "code", html: K.code(d.built.code) }));
      } else {
        const t2 = h("div");
        body.append(h("h3", { style: { font: "800 16px var(--disp)", textTransform: "uppercase", color: "#a2b8a8", margin: "0 0 8px" } }, "Real numbers"), t2);
        K.table(t2, [{ k: 0, t: "Metric" }, { k: 1, t: "Value", num: true }], d.results);
      }
      body.append(h("div", { style: { marginTop: "16px" } }, K.btn("Try it yourself in Training →", () => APP.nav(d.train), "go")));
    };
    const paintCap = () => {
      const s = d.scenes[si];
      capS.textContent = `${si + 1}/${d.scenes.length}`; capT.textContent = s.t; capD.textContent = s.d;
      chips.forEach((c, i) => { c.classList.toggle("on", i === si); c.firstChild.style.width = (i < si ? 100 : i === si ? Math.min(100, (t / s.dur) * 100) : 0) + "%"; });
    };
    function enter(i) {
      si = i; t = 0;
      demo.scene(i, d.scenes[i]);
      paintCap(); if (tab === "see") paintSide();
    }
    APP.setCoach(() => ({ where: `Demo "${d.title}", scene ${si + 1}: ${d.scenes[si].t}`, about: d.blurb + " " + d.scenes[si].d, state: demo.state ? demo.state() : {} }));
    const loop = (ts) => {
      if (!alive) return;
      const dt = Math.min(100, ts - (last || ts));
      last = ts;
      if (playing && !document.hidden) {
        const s = d.scenes[si];
        t += dt * speed;
        demo.tick(dt * speed, s, Math.min(1, t / s.dur));
        if (t >= s.dur) {
          if (si < d.scenes.length - 1) enter(si + 1);
          else { t = s.dur; playing = false; playBtn.textContent = "▶"; if (APP.mark("demo_" + d.id)) APP.toast("Demo watched ✓"); }
        }
        paintCap();
      }
      raf = requestAnimationFrame(loop);
    };
    paintSide();
    enter(0);
    if (!playing) demo.tick(0, d.scenes[0], 1);
    raf = requestAnimationFrame(loop);
    return { destroy() { alive = false; cancelAnimationFrame(raf); demo.destroy && demo.destroy(); } };
  }
})();
