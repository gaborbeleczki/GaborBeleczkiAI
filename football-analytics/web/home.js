/* Matchday Lab · landing page: pick a session. Everything moving here is real data. */
(function () {
  const { h, esc } = K;
  const BLUE = "#2f9ae8", CORAL = "#f2602f", LIME = "#c8ff2e";
  const RM = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const FLASH = [
    ["xG", "0.30", "Di María, 36', World Cup final"],
    ["PPDA", "8.53", "Argentina's press in the final"],
    ["xT", "0.26", "ball in the six-yard box"],
    ["Field tilt", "62%", "Argentina's final-third share"],
    ["Reliability", "0.01", "finishing, season to season"],
    ["VAEP / 90", "0.42", "Payet, Premier League 15/16"],
    ["Log loss", "0.2567", "our xG v StatsBomb's 0.2525"],
  ];

  function clipFrames(d) {
    return d.frames.map((r) => ({
      t: r[1], ball: { x: r[2], y: r[3] },
      pl: d.ids.map((id, i) => { const o = 4 + i * 4; return { id, x: r[o], y: r[o + 1], vx: r[o + 2], vy: r[o + 3], home: id.startsWith("Home"), gk: id === d.gk.Home || id === d.gk.Away }; }).filter((p) => p.x != null),
    }));
  }
  const pill = (v, l, cls = "") => h("span", { class: "pl " + cls }, h("b", {}, v), l);

  window.HOME = {
    mount(el, APP) {
      let alive = true, raf = 0, fi = 0, last = 0, ballT = 0, flashI = 0, frames = null, pcSurf = null;
      const [moves, total] = APP.totals();
      const [rli, rsi] = APP.resumePoint();
      const demoSeen = Object.keys(APP.st.done).filter((k) => k.startsWith("demo_")).length;
      const learnSeen = Object.keys(APP.st.done).filter((k) => k.startsWith("learn_")).length;
      const nDemo = (window.DEMO_LIST || []).length || 9;
      el.innerHTML = "";
      const bg = h("div", { class: "herobg", "aria-hidden": "true" });
      const vis = () => { const svgBox = h("div", { class: "mvsvg" }), chip = h("div", { class: "vchip" }); return { box: h("div", { class: "mv0" }, svgBox, chip), svgBox, chip }; };
      const tV = vis(), dV = vis(), lV = vis(), sV = vis();
      const sg = APP.st.scout && APP.st.scout.cur ? APP.st.scout.g[APP.st.scout.cur] : null;
      const card = (v, pills, title, line, frac, cta, hash, label) => {
        const b = h("button", { type: "button", class: "mcard", "aria-label": label }, v.box,
          h("div", { class: "mb" }, h("div", { class: "mpills" }, ...pills), h("h2", {}, title), h("p", { html: line }),
            h("div", { class: "mf" }, h("span", { class: "mprog", title: Math.round(frac * 100) + "% done" }, h("i", { style: { width: Math.max(2, frac * 100) + "%" } })), h("span", { class: "go" }, cta))));
        b.onclick = () => APP.nav(hash);
        return b;
      };
      const hero = h("div", { class: "hero" }, bg,
        h("div", { class: "htop" },
          h("div", { class: "hl" },
            h("div", { class: "hk" }, h("span", { class: "pl" }, "StatsBomb open data"), h("span", { class: "pl" }, "Metrica tracking"), h("span", { class: "pl" }, "Premier League, last weekend"), h("span", { class: "pl" }, "Claude as your coach")),
            h("h1", { html: "Matchday <span>Lab</span>" }),
            h("p", { html: "Football analytics on real match data. <mark>Pick your session.</mark>" })),
          h("div", { class: "ledboard", role: "img", "aria-label": "664 matches, 2.3 million events, 16.6 thousand shots, 141 thousand tracking frames" },
            ...[["664", "matches"], ["2.3M", "events"], ["16.6K", "shots"], ["141K", "frames"]].map(([b, t]) => h("div", {}, h("b", {}, b), h("span", {}, t))))),
        h("div", { class: "cards" },
          card(tV, [pill(String(APP.LEVELS.length), "levels"), pill("3", "builds"), pill(`${moves}/${total}`, "moves")], "Training Ground",
            "Drills on real data. <mark>You make every move.</mark>", total ? moves / total : 0, moves ? `Continue ${rli + 1}.${rsi + 1} →` : "Kick off →", "train", "Open Training Ground"),
          card(dV, [pill(String(nDemo), "reels"), pill("~25 s", "each"), pill(`${demoSeen}/${nDemo}`, "watched")], "Highlights",
            "The finished models, <mark>played back</mark>.", demoSeen / nDemo, "Press play →", "demo", "Open Highlights"),
          card(lV, [pill("18", "terms"), pill("9", "stats"), pill("6", "career")], "Playbook",
            "The lingo, the numbers, <mark>the career path</mark>.", Math.min(1, learnSeen / 39), "Open it →", "learn", "Open the Playbook"),
          card(sV, [pill("2021", "career save"), pill("2026", "live save"), pill("€40M", "budget")], "Scout Room",
            "Football Manager-style recruitment on <mark>real young players</mark>.", sg ? sg.signed.length / 5 : 0, sg ? "Continue →" : "Start scouting →", "scout", "Open the Scout Room")));
      el.append(hero);
      APP.setCoach(() => ({ where: "the Home page (choosing between Training Ground, Highlights and Playbook)", about: "Landing page of Matchday Lab.", state: { moves, total, demoSeen, learnSeen } }));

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
      const tM = K.mount(tV.svgBox, (W, H) => {
        const P = K.projector(W, H, "sb", "vhalf", 6);
        let g = `<svg width="${W}" height="${H}">${K.pitchMarkup(P)}`;
        if (geo) {
          const x = 106 + 8 * Math.sin(ballT * 0.9), y = 40 + 18 * Math.sin(ballT * 0.55);
          const v = M.xgGeo(geo, x, y, false);
          const [bx, by] = P.map(x, y), [l1, l2] = P.map(120, 36), [r1, r2] = P.map(120, 44);
          g += `<polygon points="${bx},${by} ${l1},${l2} ${r1},${r2}" fill="rgba(200,255,46,.22)" stroke="${LIME}"/>`;
          g += `<circle cx="${bx}" cy="${by}" r="8" fill="#eef4ea" stroke="#06110b" stroke-width="2"/>`;
          tV.chip.innerHTML = `<b>${v.toFixed(2)}</b>xG`;
        }
        return g + "</svg>";
      });

      // ---- highlights card: live Spearman pitch control on the moving players
      dV.chip.innerHTML = "<b>LIVE</b>pitch control";
      const dM = K.mount(dV.svgBox, (W, H) => {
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

      // ---- playbook card: flip cards of real numbers
      const lM = K.mount(lV.svgBox, (W, H) => {
        const [term, val, ctx] = FLASH[flashI % FLASH.length];
        lV.chip.innerHTML = `<b>${flashI % FLASH.length + 1}/${FLASH.length}</b>real numbers`;
        const cw = Math.min(W * 0.78, 340), ch = Math.min(H - 44, 150), x0 = (W - cw) / 2, y0 = (H - ch) / 2 + 8;
        return `<svg width="${W}" height="${H}">
          <rect x="${x0 + 14}" y="${y0 - 8}" width="${cw}" height="${ch}" rx="14" fill="#0a1e14" stroke="rgba(238,244,234,.12)" transform="rotate(3 ${W / 2} ${H / 2})"/>
          <rect x="${x0}" y="${y0}" width="${cw}" height="${ch}" rx="14" fill="#0d2a1b" stroke="${LIME}" stroke-opacity=".6"/>
          <text x="${x0 + 18}" y="${y0 + 30}" fill="${LIME}" font-size="12" font-family="JetBrains Mono" letter-spacing=".06em">${esc(term.toUpperCase())}</text>
          <text x="${x0 + 18}" y="${y0 + ch * 0.66}" style="font:400 ${Math.min(58, ch * 0.42)}px var(--board)" fill="#eef4ea">${esc(val)}</text>
          <text x="${x0 + 18}" y="${y0 + ch - 16}" fill="#a2b8a8" font-size="12.5">${esc(ctx)}</text></svg>`;
      });

      // ---- scout card: the 2026 market map; a hidden gem lights up above the "price says" line (no 2021 spoilers)
      let sd = null, sp = null, sPhase = 0;
      const sM = K.mount(sV.svgBox, (W, H) => {
        if (!sd) return "";
        const m = { l: 14, r: 14, t: 74, b: 16 }, x0 = Math.log10(0.03), x1 = Math.log10(90);
        const xs = (v) => m.l + ((Math.log10(Math.max(0.03, v)) - x0) / (x1 - x0)) * (W - m.l - m.r), ys = (p) => H - m.b - Math.sqrt(p) * (H - m.t - m.b);
        const k = sd.coef, pm = (v) => 1 / (1 + Math.exp(-(k[0] + k[1] * Math.log10(v) + k[2] * 19)));
        let g = `<svg width="${W}" height="${H}"><text x="14" y="25" style="font:400 15px var(--disp);letter-spacing:.04em" fill="#a2b8a8">MARKET MAP</text><text x="14" y="64" fill="#6d8a76" font-size="11.5">2026 · price → · make-it chance ↑</text>`;
        let cv = "";
        for (let lv = x0; lv <= x1; lv += 0.08) cv += `${xs(10 ** lv)},${ys(pm(10 ** lv))} `;
        g += `<polyline points="${cv}" fill="none" stroke="#eef4ea" stroke-opacity=".45" stroke-dasharray="5 4" stroke-width="1.4"/>`;
        const shown = Math.min(sd.pts.length, Math.round((sPhase / 4) * sd.pts.length));
        for (let i = 0; i < shown; i++) { const [v, p, e] = sd.pts[i]; g += `<circle cx="${xs(v).toFixed(1)}" cy="${ys(p).toFixed(1)}" r="2.2" fill="${e >= 0.1 ? "#c8ff2e" : "rgba(238,244,234,.28)"}"/>`; }
        if (sp && sPhase >= 4) {
          const x = xs(sp.value), y = ys(sp.p), anc = x > W * 0.6 ? "end" : "start", lx = x + (anc === "end" ? -14 : 14);
          g += `<line x1="${x}" x2="${x}" y1="${y}" y2="${ys(sp.pm)}" stroke="#ffd23f" stroke-width="2" stroke-dasharray="3 3"/><circle cx="${x}" cy="${y}" r="9" fill="none" stroke="#ffd23f" stroke-width="2.5"/>`;
          g += `<text x="${lx}" y="${y - 2}" text-anchor="${anc}" class="lbl" style="font-size:13px">${esc(sp.name)}</text><text x="${lx}" y="${y + 14}" text-anchor="${anc}" class="lbl" style="font-size:11px;fill:#a2b8a8">${esc(sp.pos)} · ${esc(sp.age)} · ${esc(sp.club)}</text>`;
        }
        return g + "</svg>";
      });
      let sTimer = 0;
      APP.load("scout2026").then((d) => {
        if (!alive) return;
        const c = Object.fromEntries(d.cols.map((k, i) => [k, i]));
        sd = { coef: d.model.mkt_coef || [0, 2.4, -0.08], pts: d.players.filter((_, i) => i % 2 === 0).map((r) => [r[c.value], r[c.p], r[c.p] - r[c.p_mkt]]) };
        const L = d.players.filter((r) => r[c.value] <= 8 && r[c.stats][0] >= 900).sort((a, b) => (b[c.p] - b[c.p_mkt]) - (a[c.p] - a[c.p_mkt])).slice(0, 12);
        const pick = (j) => { const r = L[j % Math.max(1, L.length)]; if (!r) return; sp = { name: r[c.name], age: Math.floor(r[c.age]), pos: r[c.pos], club: r[c.club], value: r[c.value], p: r[c.p], pm: r[c.p_mkt] }; sV.chip.innerHTML = `<b>+${Math.round((sp.p - sp.pm) * 100)}</b>pts over price`; };
        let j = 0; pick(j);
        if (RM) { sPhase = 6; sM.redraw(); return; }
        sM.redraw();
        sTimer = setInterval(() => { sPhase++; if (sPhase > 9) { sPhase = 4; pick(++j); } sM.redraw(); }, 650);
      });

      Promise.all([APP.load("l6"), APP.load("l4")]).then(([d6, d4]) => {
        if (!alive) return;
        frames = clipFrames(d6);
        geo = d4.geo;
        pcSurf = M.control(frames[0].pl, frames[0].ball, "pc", M.PC, 32, 21);
        bgM.redraw(); tM.redraw(); dM.redraw();
        if (RM) return;
        let flipT = 0, fiAcc = 0;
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
              if (fi % 2 === 0) { const f = frames[fi]; pcSurf = M.control(f.pl, f.ball, "pc", M.PC, 32, 21); }
              dM.redraw();
            }
            tM.redraw();
          }
          raf = requestAnimationFrame(loop);
        };
        raf = requestAnimationFrame(loop);
      });

      return {
        destroy() { alive = false; cancelAnimationFrame(raf); clearInterval(sTimer); bgM.ro.disconnect(); tM.ro.disconnect(); dM.ro.disconnect(); lM.ro.disconnect(); sM.ro.disconnect(); },
        update() {},
        refresh() {},
      };
    },
  };
})();
