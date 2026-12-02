/* Matchday Lab · landing page: pick a mode. Everything moving here is real data. */
(function () {
  const { h, esc } = K;
  const BLUE = "#2f9ae8", CORAL = "#f2602f", LIME = "#c8ff2e";
  const RM = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const FLASH = [
    ["xG", "Di María, 36', World Cup final", "0.30"],
    ["PPDA", "Argentina's pressing in the final", "8.53"],
    ["xT", "Ball in the six-yard box", "0.26"],
    ["Field tilt", "Argentina's share of final-third passes", "62%"],
    ["Split-half reliability", "Finishing over one season", "0.01"],
    ["Pitch control", "1,500 locations solved in", "9 ms"],
    ["VAEP", "Payet per 90, PL 2015/16", "0.42"],
    ["Log loss", "Our xG vs StatsBomb's 0.2525", "0.2567"],
  ];

  function clipFrames(d) {
    return d.frames.map((r) => ({
      t: r[1], ball: { x: r[2], y: r[3] },
      pl: d.ids.map((id, i) => { const o = 4 + i * 4; return { id, x: r[o], y: r[o + 1], vx: r[o + 2], vy: r[o + 3], home: id.startsWith("Home"), gk: id === d.gk.Home || id === d.gk.Away }; }).filter((p) => p.x != null),
    }));
  }

  window.HOME = {
    mount(el, APP) {
      let alive = true, raf = 0, fi = 0, last = 0, ballT = 0, flashI = 0, frames = null, pcSurf = null, pcAt = -1;
      const [moves, total] = APP.totals();
      const [rli, rsi] = APP.resumePoint();
      const demoSeen = Object.keys(APP.st.done).filter((k) => k.startsWith("demo_")).length;
      const learnSeen = Object.keys(APP.st.done).filter((k) => k.startsWith("learn_")).length;
      el.innerHTML = "";
      const bg = h("div", { class: "herobg", "aria-hidden": "true" });
      const tCard = h("div", { class: "mv0" }), dCard = h("div", { class: "mv0" }), lCard = h("div", { class: "mv0" });
      const card = (vis, kick, title, text, foot, cta, hash, label) => {
        const b = h("button", { type: "button", class: "mcard", "aria-label": label }, vis,
          h("div", { class: "mb" }, h("div", { class: "mk" }, kick), h("h2", {}, title), h("p", {}, text),
            h("div", { class: "mf" }, h("span", {}, foot), h("span", { class: "go" }, cta))));
        b.onclick = () => APP.nav(hash);
        return b;
      };
      const hero = h("div", { class: "hero" }, bg,
        h("div", { class: "htop" },
          h("div", {}, h("h1", { html: "Matchday<br><span>Lab</span>" }),
            h("p", {}, "Learn football analytics the way clubs do it: on real event and tracking data, with real models you can touch. Pick how you want to play today.")),
          h("div", { class: "kpis" }, ...[["664", "matches"], ["2.3M", "events"], ["16.6k", "shots modelled"], ["141k", "tracking frames"]].map(([b, t]) => h("div", {}, h("b", {}, b), t)))),
        h("div", { class: "cards" },
          card(tCard, "Mode 1 · Training", "Training", "Follow the coach through 7 levels and 3 workshops. Every step is a move you make on real data, from your first event file to building your own xG model.",
            `${moves}/${total} moves · next ${rli + 1}.${rsi + 1}`, moves ? "Continue →" : "Kick off →", "train", "Open training mode"),
          card(dCard, "Mode 2 · Demo", "Demo", "Sit back and watch the finished models run: the World Cup final replayed, pitch control in motion, VAEP valuing a goal, clusters forming live.",
            `${demoSeen}/9 demos watched`, "Watch →", "demo", "Open demo mode"),
          card(lCard, "Mode 3 · Learn", "Learn", "The vocabulary, statistics and data sources of the job, each one animated on real data, plus a career kit to plan your move into football.",
            `${learnSeen} topics explored`, "Learn →", "learn", "Open learn mode")),
        h("div", { class: "facts" }, ...[
          ["2.76 vs 2.27", "xG in the World Cup final, but France's non-penalty xG was only 0.71"],
          ["0.2567", "our xG model's log loss; StatsBomb's commercial model scores 0.2525"],
          ["0.01", "split-half reliability of finishing over a season: mostly luck"],
          ["9 ms", "to solve pitch control for 1,500 locations while you drag a player"],
        ].map(([b, t]) => h("div", { class: "fact" }, h("b", {}, b), t))));
      el.append(hero);
      APP.setCoach(() => ({ where: "the Home page (choosing between Training, Demo and Learn)", about: "Landing page of Matchday Lab.", state: { moves, total, demoSeen, learnSeen } }));

      // ---- background: tracking clip on a full pitch
      const bgM = K.mount(bg, (W, H) => {
        if (!frames) return "";
        const P = K.projector(W, H, "tr", "full", 0);
        const f = frames[fi];
        let g = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${K.pitchMarkup(P)}`;
        for (const p of f.pl) { const [x, y] = P.map(p.x, p.y); g += `<circle cx="${x}" cy="${y}" r="${Math.max(5, P.s * 0.9)}" fill="${p.home ? BLUE : CORAL}" stroke="#06110b" stroke-width="2"/>`; }
        if (f.ball.x != null) { const [bx, by] = P.map(f.ball.x, f.ball.y); g += `<circle cx="${bx}" cy="${by}" r="${Math.max(3, P.s * 0.5)}" fill="#eef4ea"/>`; }
        return g + "</svg>";
      });

      // ---- training card: ball roaming the box, priced by the real logistic model
      let geo = null;
      const tM = K.mount(tCard, (W, H) => {
        const P = K.projector(W, H, "sb", "vhalf", 6);
        let g = `<svg width="${W}" height="${H}">${K.pitchMarkup(P)}`;
        if (geo) {
          const x = 106 + 8 * Math.sin(ballT * 0.9), y = 40 + 18 * Math.sin(ballT * 0.55);
          const v = M.xgGeo(geo, x, y, false);
          const [bx, by] = P.map(x, y), [l1, l2] = P.map(120, 36), [r1, r2] = P.map(120, 44);
          g += `<polygon points="${bx},${by} ${l1},${l2} ${r1},${r2}" fill="rgba(200,255,46,.22)" stroke="${LIME}"/>`;
          g += `<circle cx="${bx}" cy="${by}" r="8" fill="#eef4ea" stroke="#06110b" stroke-width="2"/>`;
          g += `<text x="${W - 12}" y="${H - 14}" text-anchor="end" style="font:900 34px 'Big Shoulders Display'" fill="${LIME}">${v.toFixed(2)} xG</text>`;
        }
        return g + "</svg>";
      });

      // ---- demo card: live Spearman pitch control on the moving players
      const dM = K.mount(dCard, (W, H) => {
        if (!frames) return "";
        const P = K.projector(W, H, "tr", "full", 4);
        const nx = 32, ny = 21;
        let g = `<svg width="${W}" height="${H}">${K.pitchMarkup(P, { stripes: false })}`;
        if (pcSurf) {
          const cw = 106 / nx, chh = 68 / ny;
          for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
            const v = pcSurf[j * nx + i], a = (0.1 + 0.6 * Math.abs(v - 0.5) * 2).toFixed(2);
            const [x0, y0] = P.map(i * cw, (j + 1) * chh), [x1, y1] = P.map((i + 1) * cw, j * chh);
            g += `<rect x="${x0}" y="${y0}" width="${x1 - x0 + 0.5}" height="${y1 - y0 + 0.5}" fill="${v >= 0.5 ? `rgba(47,154,232,${a})` : `rgba(242,96,47,${a})`}"/>`;
          }
        }
        for (const p of frames[fi].pl) { const [x, y] = P.map(p.x, p.y); g += `<circle cx="${x}" cy="${y}" r="3.6" fill="${p.home ? BLUE : CORAL}" stroke="#06110b"/>`; }
        return g + "</svg>";
      });

      // ---- learn card: flip cards of real numbers
      const lM = K.mount(lCard, (W, H) => {
        const [term, ctx, val] = FLASH[flashI % FLASH.length];
        const [t2] = FLASH[(flashI + 1) % FLASH.length];
        return `<svg width="${W}" height="${H}">
          <rect x="${W * 0.14}" y="22" width="${W * 0.78}" height="${H - 44}" rx="14" fill="#0a1e14" stroke="rgba(238,244,234,.12)" transform="rotate(4 ${W / 2} ${H / 2})"/>
          <text x="${W * 0.5 + 30}" y="44" fill="#6d8a76" font-size="12" font-family="JetBrains Mono" transform="rotate(4 ${W / 2} ${H / 2})">${esc(t2)}</text>
          <rect x="${W * 0.08}" y="18" width="${W * 0.8}" height="${H - 40}" rx="14" fill="#0d2a1b" stroke="${LIME}" stroke-opacity=".6"/>
          <text x="${W * 0.08 + 18}" y="48" fill="${LIME}" font-size="12" font-family="JetBrains Mono" letter-spacing=".06em">${esc(term.toUpperCase())}</text>
          <text x="${W * 0.08 + 18}" y="${H / 2 + 22}" style="font:900 ${Math.min(64, H * 0.36)}px 'Big Shoulders Display'" fill="#eef4ea">${esc(val)}</text>
          <text x="${W * 0.08 + 18}" y="${H - 36}" fill="#a2b8a8" font-size="12.5">${esc(ctx)}</text></svg>`;
      });

      Promise.all([APP.load("l6"), APP.load("l4")]).then(([d6, d4]) => {
        if (!alive) return;
        frames = clipFrames(d6);
        geo = d4.geo;
        bgM.redraw(); tM.redraw(); dM.redraw();
        if (RM) return;
        let flipT = 0;
        const loop = (ts) => {
          if (!alive) return;
          const dt = Math.min(100, ts - (last || ts));
          last = ts;
          if (!document.hidden) {
            ballT += dt / 1000;
            flipT += dt;
            if (flipT > 2400) { flipT = 0; flashI++; lM.redraw(); }
            fiAcc += dt;
            if (fiAcc > 80) {
              fiAcc = 0;
              fi = (fi + 1) % frames.length;
              bgM.redraw();
              if (fi % 2 === 0 || pcAt < 0) {
                const f = frames[fi];
                pcSurf = M.control(f.pl, f.ball, "pc", M.PC, 32, 21);
                pcAt = fi;
              }
              dM.redraw();
            }
            tM.redraw();
          }
          raf = requestAnimationFrame(loop);
        };
        let fiAcc = 0;
        raf = requestAnimationFrame(loop);
      });

      return {
        destroy() { alive = false; cancelAnimationFrame(raf); bgM.ro.disconnect(); tM.ro.disconnect(); dM.ro.disconnect(); lM.ro.disconnect(); },
        update() {},
        refresh() { /* progress arrived from the cloud: re-mount to show it */ },
      };
    },
  };
})();
