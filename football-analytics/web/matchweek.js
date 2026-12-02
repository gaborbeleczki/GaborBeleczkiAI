/* Matchday Lab · last weekend's Premier League round: Level 8, a Highlights reel, two Playbook topics.
   Data: football-data.co.uk (results, shots, cards, match xG, closing market-average odds),
   exported by scripts/export_weekend.py. Everything here is computed from that file. */
(function () {
  const { h, esc } = K;
  const LIME = "#c8ff2e", BLUE = "#2f9ae8", CORAL = "#f2602f", GOLD = "#ffd23f", CHALK = "#eef4ea", HOMEL = "#7cc0f5", AWAYL = "#ff8e66", INK2 = "#a2b8a8", INK3 = "#6d8a76";
  const CREDIT = "Data: football-data.co.uk";
  const svg = (W, H, g) => `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${g}</svg>`;
  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
  const clamp01 = (t) => Math.max(0, Math.min(1, t));
  const pct = (p) => (p < 0.005 ? "<1%" : Math.round(p * 100) + "%");
  const mk = (s) => esc(s).replace(/==(.+?)==/g, "<mark>$1</mark>");

  // ================================================================== data helpers
  const PL = (window.PL = {});
  const CODES = { Arsenal: "ARS", "Aston Villa": "AVL", Bournemouth: "BOU", Brentford: "BRE", Brighton: "BHA", Burnley: "BUR", Chelsea: "CHE", Coventry: "COV", "Crystal Palace": "CRY", Everton: "EVE", Fulham: "FUL", Hull: "HUL", Ipswich: "IPS", Leeds: "LEE", Leicester: "LEI", Liverpool: "LIV", "Man City": "MCI", "Man United": "MUN", Newcastle: "NEW", "Nott'm Forest": "NFO", Southampton: "SOU", Sunderland: "SUN", Tottenham: "TOT", "West Ham": "WHU", Wolves: "WOL", Middlesbrough: "MID", "Sheffield United": "SHU", "Sheffield Weds": "SHW", Norwich: "NOR", Watford: "WAT", "West Brom": "WBA", Luton: "LUT", Millwall: "MIL", Stoke: "STK", Swansea: "SWA", Cardiff: "CAR", "Bristol City": "BRC", Derby: "DER", QPR: "QPR", Portsmouth: "POR", Wrexham: "WRE", Preston: "PNE", Blackburn: "BLB", Charlton: "CHA", Oxford: "OXF", Plymouth: "PLY" };
  PL.code = (t) => CODES[t] || String(t).replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase();
  PL.d = () => window.DATA.pl;
  PL.ready = () => !!(window.DATA && window.DATA.pl);
  PL.rows = () => {
    const d = PL.d();
    if (PL._src === d) return PL._r;
    const c = Object.fromEntries(d.cols.map((k, i) => [k, i]));
    PL._src = d; PL._t = null;
    return (PL._r = d.matches.map((r, i) => { const o = { i }; for (const k of d.cols) o[k] = r[c[k]]; return o; }));
  };
  PL.week = () => PL.d().week.map((i) => PL.rows()[i]);
  const FACT = [1]; for (let i = 1; i < 20; i++) FACT[i] = FACT[i - 1] * i;
  PL.pois = (l, k) => Math.exp(-l) * l ** k / FACT[k];
  PL.wdl = (lh, la, n = 11) => { let a = 0, b = 0, c = 0; for (let i = 0; i < n; i++) { const pi = PL.pois(lh, i); for (let j = 0; j < n; j++) { const p = pi * PL.pois(la, j); if (i > j) a += p; else if (i === j) b += p; else c += p; } } return [a, b, c]; };
  PL.res = (m) => (m.hg > m.ag ? 0 : m.hg === m.ag ? 1 : 2);
  PL.implied = (m) => { const inv = [1 / m.oh, 1 / m.od, 1 / m.oa], s = inv[0] + inv[1] + inv[2]; return { inv, p: inv.map((x) => x / s), over: s - 1 }; };
  PL.misleading = (m) => Math.abs((m.hg - m.ag) - (m.hxg - m.axg));
  PL.lessWon = (m) => { const r = PL.res(m); return (r === 0 && m.hxg < m.axg) || (r === 2 && m.axg < m.hxg); };
  PL.loserChance = (m) => { const r = PL.res(m); if (r === 1) return -1; const p = PL.wdl(m.hxg, m.axg); return r === 0 ? p[2] : p[0]; };
  PL.when = (m) => new Date(m.date + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  PL.dates = () => { const [a, b] = PL.d().window; const f = (s) => new Date(s + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }); return a === b ? f(a) : `${f(a)} – ${f(b)}`; };
  PL.mw = () => `MW${PL.d().round}`;
  PL.score = (m, codes = true) => `${codes ? PL.code(m.home) : m.home} ${m.hg}–${m.ag} ${codes ? PL.code(m.away) : m.away}`;
  PL.table = () => {
    PL.rows();
    if (PL._t) return PL._t;
    const T = {};
    const add = (t) => (T[t] ||= { t, P: 0, pts: 0, xpts: 0, gf: 0, ga: 0, xgf: 0, xga: 0 });
    for (const m of PL.rows()) {
      const [ph, pd, pa] = PL.wdl(m.hxg, m.axg), r = PL.res(m), H = add(m.home), A = add(m.away);
      H.P++; A.P++; H.gf += m.hg; H.ga += m.ag; A.gf += m.ag; A.ga += m.hg; H.xgf += m.hxg; H.xga += m.axg; A.xgf += m.axg; A.xga += m.hxg;
      H.xpts += 3 * ph + pd; A.xpts += 3 * pa + pd;
      H.pts += r === 0 ? 3 : r === 1 ? 1 : 0; A.pts += r === 2 ? 3 : r === 1 ? 1 : 0;
    }
    const L = Object.values(T);
    L.forEach((e) => { e.gd = e.gf - e.ga; e.xgd = e.xgf - e.xga; e.diff = e.pts - e.xpts; });
    const rank = (key, cmp) => [...L].sort(cmp).forEach((e, i) => (e[key] = i + 1));
    rank("rank", (a, b) => b.pts - a.pts || b.gd - a.gd || b.gf - a.gf || a.t.localeCompare(b.t));
    rank("xrank", (a, b) => b.xpts - a.xpts);
    rank("gdrank", (a, b) => b.gd - a.gd || b.gf - a.gf);
    rank("xgdrank", (a, b) => b.xgd - a.xgd);
    return (PL._t = [...L].sort((a, b) => a.rank - b.rank));
  };
  PL.stats = () => {
    if (PL._sS === PL.d() && PL._s) return PL._s;
    PL._sS = PL.d();
    const W = PL.week();
    const lied = W.reduce((a, m) => (PL.misleading(m) > PL.misleading(a) ? m : a), W[0]);
    const upset = W.reduce((a, m) => (PL.implied(m).p[PL.res(m)] < PL.implied(a).p[PL.res(a)] ? m : a), W[0]);
    const robbed = W.reduce((a, m) => (PL.loserChance(m) > PL.loserChance(a) ? m : a), W[0]);
    const T = PL.table(), over = T.reduce((a, e) => (e.diff > a.diff ? e : a)), under = T.reduce((a, e) => (e.diff < a.diff ? e : a));
    return (PL._s = { W, lied, upset, robbed, over, under, goals: W.reduce((s, m) => s + m.hg + m.ag, 0), xg: W.reduce((s, m) => s + m.hxg + m.axg, 0), margin: W.reduce((s, m) => s + PL.implied(m).over, 0) / W.length });
  };
  const RES_WORD = (m) => { const r = PL.res(m); return r === 1 ? "draw" : `${r === 0 ? m.home : m.away} win`; };
  const RESULT_LINE = (m) => { const r = PL.res(m); return r === 0 ? `${m.home}'s ${m.hg}–${m.ag} win over ${m.away}` : r === 2 ? `${m.away}'s ${m.ag}–${m.hg} win at ${m.home}` : `${m.home} ${m.hg}–${m.ag} ${m.away}, a draw`; };

  // ================================================================== shared charts (pure SVG)
  /** Mirrored xG bars, one row per match, score in the middle. Returns {svg, lay}. */
  function drawLie(W, H, ms, o = {}) {
    const t = o.t ?? 1, top = 30, n = ms.length, rh = (H - top - 18) / n, roomy = rh >= 44, narrow = W < 560;
    const cx = W / 2, gap = 48, lab = narrow ? (roomy ? 42 : 80) : (roomy ? 118 : 160), maxL = Math.max(10, cx - gap - lab - 8);
    const mx = Math.max(3, ...ms.flatMap((m) => [m.hxg, m.axg]));
    let g = `<text x="${cx - gap}" y="16" text-anchor="end" fill="${HOMEL}" font-size="11" font-family="JetBrains Mono">← HOME xG</text><text x="${cx + gap}" y="16" fill="${AWAYL}" font-size="11" font-family="JetBrains Mono">AWAY xG →</text>`;
    ms.forEach((m, i) => {
      const y = top + i * rh, bh = roomy ? Math.min(16, rh * 0.34) : Math.max(6, rh * 0.42), by = roomy ? y + rh * 0.5 - bh / 2 - 6 : y + (rh - bh) / 2;
      const ti = ease(clamp01(t * 1.4 - i * 0.04)), wl = maxL * (m.hxg / mx) * ti, wr = maxL * (m.axg / mx) * ti;
      const less = PL.lessWon(m), on = m === o.sel || m === o.hi;
      if (on || less) g += `<rect x="2" y="${y + 1}" width="${W - 4}" height="${rh - 3}" rx="8" fill="${on ? "rgba(200,255,46,.08)" : "none"}" stroke="${on ? LIME : "rgba(255,210,63,.55)"}" ${on ? "" : 'stroke-dasharray="4 4"'}/>`;
      g += `<rect x="${cx - gap - wl}" y="${by}" width="${wl}" height="${bh}" rx="3" fill="${BLUE}"/><rect x="${cx + gap}" y="${by}" width="${wr}" height="${bh}" rx="3" fill="${CORAL}"/>`;
      const fs = roomy ? 12.5 : Math.min(12, rh * 0.62), ly = by + bh / 2 + fs * 0.36;
      if (roomy) {
        g += `<text x="10" y="${ly}" fill="${CHALK}" font-size="${fs}">${esc(narrow ? PL.code(m.home) : m.home)}</text><text x="${W - 10}" y="${ly}" text-anchor="end" fill="${CHALK}" font-size="${fs}">${esc(narrow ? PL.code(m.away) : m.away)}</text>`;
        g += `<text x="${cx}" y="${by + bh + 1}" text-anchor="middle" style="font:400 24px var(--board)" fill="${GOLD}">${m.hg}–${m.ag}</text>`;
        g += `<text x="${cx}" y="${by + bh + 17}" text-anchor="middle" fill="${INK2}" font-size="11" font-family="JetBrains Mono">${m.hxg.toFixed(2)} · ${m.axg.toFixed(2)}</text>`;
        if (less && !narrow) g += `<text x="${W - 10}" y="${by + bh + 17}" text-anchor="end" fill="${GOLD}" font-size="11">won on less xG</text>`;
      } else {
        g += `<text x="8" y="${ly}" fill="${CHALK}" font-size="${fs}">${esc(PL.code(m.home))} <tspan fill="${HOMEL}">${m.hxg.toFixed(2)}</tspan></text><text x="${W - 8}" y="${ly}" text-anchor="end" fill="${CHALK}" font-size="${fs}"><tspan fill="${AWAYL}">${m.axg.toFixed(2)}</tspan> ${esc(PL.code(m.away))}</text>`;
        g += `<text x="${cx}" y="${ly + 2}" text-anchor="middle" style="font:400 ${Math.min(22, rh * 0.8)}px var(--board)" fill="${GOLD}">${m.hg}–${m.ag}</text>`;
      }
    });
    g += `<text x="${W - 6}" y="${H - 4}" text-anchor="end" fill="${INK3}" font-size="10" font-family="JetBrains Mono">${CREDIT}</text>`;
    return { svg: svg(W, H, g), lay: { top, rh } };
  }

  /** Stacked home/draw/away probability bars per match. mode: "xg" | "market" | "both". */
  function drawWdl(W, H, ms, o = {}) {
    const t = o.t ?? 1, mode = o.mode || "xg", top = 30, n = ms.length, rh = (H - top - 18) / n;
    const x0 = 108, x1 = W - (W < 420 ? 50 : 72), bw = Math.max(20, x1 - x0);
    let g = `<text x="${x0}" y="16" fill="${HOMEL}" font-size="11" font-family="JetBrains Mono">HOME</text><text x="${x0 + bw / 2}" y="16" text-anchor="middle" fill="${INK2}" font-size="11" font-family="JetBrains Mono">DRAW</text><text x="${x1}" y="16" text-anchor="end" fill="${AWAYL}" font-size="11" font-family="JetBrains Mono">AWAY</text><text x="${W - 4}" y="16" text-anchor="end" fill="${GOLD}" font-size="10.5" font-family="JetBrains Mono">${W < 420 ? "" : "RESULT"}</text>`;
    const bar = (p, y, hgt, r, lab) => {
      let x = x0, s = "";
      p.forEach((v, k) => {
        const w = bw * v * t, col = [BLUE, "rgba(238,244,234,.28)", CORAL][k];
        s += `<rect x="${x}" y="${y}" width="${Math.max(0, w - 1.5)}" height="${hgt}" rx="3" fill="${col}" ${k === r ? `stroke="${GOLD}" stroke-width="2.5"` : ""}/>`;
        if (w > 34 && hgt >= 12) s += `<text x="${x + w / 2}" y="${y + hgt / 2 + 4}" text-anchor="middle" fill="#06110b" font-size="${Math.min(11.5, hgt * 0.8)}" font-weight="700">${pct(v)}</text>`;
        x += w;
      });
      if (lab) s += `<text x="${x0 - 6}" y="${y + hgt / 2 + 3.5}" text-anchor="end" fill="${INK3}" font-size="9.5" font-family="JetBrains Mono">${lab}</text>`;
      return s;
    };
    if (mode === "both") g += `<text x="${x0}" y="${H - 4}" fill="${INK2}" font-size="10.5" font-family="JetBrains Mono">thick = market odds · thin = xG (after the match)</text>`;
    ms.forEach((m, i) => {
      const y = top + i * rh, r = PL.res(m), on = m === o.sel || m === o.hi;
      const pm = PL.implied(m).p, px = PL.wdl(m.hxg, m.axg), p = mode === "market" ? pm : px;
      if (on) g += `<rect x="2" y="${y + 1}" width="${W - 4}" height="${rh - 3}" rx="8" fill="rgba(200,255,46,.08)" stroke="${LIME}"/>`;
      const fs = Math.min(12.5, rh * 0.42);
      g += `<text x="8" y="${y + rh / 2 + fs * 0.36}" fill="${CHALK}" font-size="${fs}" font-family="JetBrains Mono">${esc(PL.score(m))}</text>`;
      if (mode === "both") {
        const h1 = Math.min(18, rh * 0.36), h2 = Math.min(12, rh * 0.24), y1 = y + rh / 2 - h1 - 1, y2 = y + rh / 2 + 2;
        g += bar(pm, y1, h1, r) + bar(px, y2, h2, r);
      } else {
        const hb = Math.min(22, rh * 0.56);
        g += bar(p, y + (rh - hb) / 2, hb, r);
      }
      const pa = (mode === "market" || mode === "both" ? pm : px)[r];
      g += `<text x="${W - 6}" y="${y + rh / 2 + 6}" text-anchor="end" style="font:400 ${Math.min(19, rh * 0.5)}px var(--board)" fill="${GOLD}">${pct(pa * t)}</text>`;
    });
    g += `<text x="${W - 6}" y="${H - 4}" text-anchor="end" fill="${INK3}" font-size="10" font-family="JetBrains Mono">${CREDIT}</text>`;
    return { svg: svg(W, H, g), lay: { top, rh } };
  }

  /** Market probability of what actually happened, lowest first. */
  function drawUpset(W, H, ms, o = {}) {
    const t = o.t ?? 1, top = 30, sorted = [...ms].sort((a, b) => PL.implied(a).p[PL.res(a)] - PL.implied(b).p[PL.res(b)]), n = sorted.length, rh = (H - top - 18) / n;
    const x0 = W < 520 ? 96 : 230, x1 = W - 60, bw = Math.max(20, x1 - x0);
    let g = `<text x="8" y="16" fill="${INK2}" font-size="11" font-family="JetBrains Mono">WHAT THE MARKET GAVE THE ACTUAL RESULT</text>`;
    sorted.forEach((m, i) => {
      const y = top + i * rh, p = PL.implied(m).p[PL.res(m)], w = bw * p * ease(clamp01(t * 1.5 - i * 0.05)), first = i === 0;
      const fs = Math.min(12.5, rh * 0.42), cy = y + rh / 2;
      g += `<text x="8" y="${cy + fs * 0.36}" fill="${first ? LIME : CHALK}" font-size="${fs}" font-family="JetBrains Mono">${esc(PL.score(m))}</text>`;
      if (W >= 520) g += `<text x="${x0 - 8}" y="${cy + fs * 0.36}" text-anchor="end" fill="${INK2}" font-size="${Math.min(11.5, fs)}">${esc(RES_WORD(m))}</text>`;
      g += `<rect x="${x0}" y="${cy - Math.min(11, rh * 0.28)}" width="${w}" height="${Math.min(22, rh * 0.56)}" rx="4" fill="${first ? LIME : "rgba(238,244,234,.3)"}"/>`;
      g += `<text x="${x0 + w + 6}" y="${cy + 6}" style="font:400 ${Math.min(20, rh * 0.52)}px var(--board)" fill="${first ? LIME : CHALK}">${pct(p * t)}</text>`;
    });
    g += `<text x="${W - 6}" y="${H - 4}" text-anchor="end" fill="${INK3}" font-size="10" font-family="JetBrains Mono">${CREDIT} · closing market-average odds</text>`;
    return { svg: svg(W, H, g), sorted, lay: { top, rh } };
  }

  /** Slope chart: actual table on the left, the xG table on the right. */
  function drawSlope(W, H, T, o = {}) {
    const t = o.t ?? 1, gd = o.mode === "gd", top = 40, n = T.length, rh = (H - top - 20) / n, narrow = W < 560;
    const lx = W * (narrow ? 0.34 : 0.37), rx = W * (narrow ? 0.66 : 0.63), fs = Math.min(12.5, rh * 0.66);
    const lr = (e) => (gd ? e.gdrank : e.rank), rr = (e) => (gd ? e.xgdrank : e.xrank);
    const lv = (e) => (gd ? (e.gd > 0 ? "+" : "") + e.gd : String(e.pts)), rv = (e) => (gd ? (e.xgd > 0 ? "+" : "") + e.xgd.toFixed(1) : e.xpts.toFixed(1));
    const dv = (e) => (gd ? e.gd - e.xgd : e.diff);
    const col = (e) => (dv(e) > 2 ? LIME : dv(e) < -2 ? CORAL : "rgba(238,244,234,.35)");
    const yv = (r) => top + (r - 0.5) * rh;
    let g = `<text x="${lx - 10}" y="20" text-anchor="end" style="font:400 17px var(--disp)" fill="${CHALK}">${gd ? "GOAL DIFF" : "TABLE"}</text><text x="${rx + 10}" y="20" style="font:400 17px var(--disp)" fill="${LIME}">${gd ? "xG DIFF" : "xG TABLE"}</text>`;
    for (const e of T) {
      const y1 = yv(lr(e)), y2 = yv(rr(e)), on = e === o.sel, ti = ease(clamp01(t * 1.3 - lr(e) * 0.012));
      g += `<line x1="${lx}" y1="${y1}" x2="${lx + (rx - lx) * ti}" y2="${y1 + (y2 - y1) * ti}" stroke="${on ? GOLD : col(e)}" stroke-width="${on ? 4 : 2}" stroke-linecap="round"/>`;
    }
    for (const e of T) {
      const y1 = yv(lr(e)), y2 = yv(rr(e)), on = e === o.sel, name = narrow ? PL.code(e.t) : e.t, c = on ? GOLD : CHALK;
      g += `<circle cx="${lx}" cy="${y1}" r="3.5" fill="${col(e)}"/><text x="${lx - 10}" y="${y1 + fs * 0.36}" text-anchor="end" font-size="${fs}" fill="${c}" ${on ? 'font-weight="700"' : ""}>${lr(e)}. ${esc(name)} <tspan fill="${on ? GOLD : INK2}" font-family="JetBrains Mono">${lv(e)}</tspan></text>`;
      if (t > 0.6) g += `<circle cx="${rx}" cy="${y2}" r="3.5" fill="${col(e)}"/><text x="${rx + 10}" y="${y2 + fs * 0.36}" font-size="${fs}" fill="${c}" ${on ? 'font-weight="700"' : ""} opacity="${clamp01((t - 0.6) / 0.3)}"><tspan fill="${on ? GOLD : INK2}" font-family="JetBrains Mono">${rv(e)}</tspan> ${esc(name)} ${rr(e)}</text>`;
    }
    g += `<text x="${W - 6}" y="${H - 4}" text-anchor="end" fill="${INK3}" font-size="10" font-family="JetBrains Mono">${CREDIT} · season to date</text>`;
    return { svg: svg(W, H, g), lay: { top, rh, lx, rx } };
  }

  /** Poisson scoreline grid for one match. */
  function drawMatrix(W, H, m, hx, ax, o = {}) {
    const n = 6, t = o.t ?? 1, pad = { l: 46, t: 46 }, cell = Math.max(18, Math.min((W - pad.l - 12) / n, (H - pad.t - 30) / n));
    const P = []; let mx = 0, best = [0, 0];
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const p = PL.pois(hx, i) * PL.pois(ax, j); P.push(p); if (p > mx) { mx = p; best = [i, j]; } }
    let g = `<text x="${pad.l + (n * cell) / 2}" y="16" text-anchor="middle" fill="${AWAYL}" font-size="11.5" font-family="JetBrains Mono">${esc(PL.code(m.away))} GOALS →</text>`;
    g += `<text transform="translate(14 ${pad.t + (n * cell) / 2}) rotate(-90)" text-anchor="middle" fill="${HOMEL}" font-size="11.5" font-family="JetBrains Mono">${esc(PL.code(m.home))} GOALS →</text>`;
    for (let j = 0; j < n; j++) g += `<text x="${pad.l + j * cell + cell / 2}" y="${pad.t - 8}" text-anchor="middle" fill="${INK2}" style="font:400 16px var(--board)">${j}</text>`;
    for (let i = 0; i < n; i++) g += `<text x="${pad.l - 10}" y="${pad.t + i * cell + cell / 2 + 5}" text-anchor="end" fill="${INK2}" style="font:400 16px var(--board)">${i}</text>`;
    const shown = Math.floor(n * n * clamp01(t));
    for (let k = 0; k < n * n; k++) {
      const i = Math.floor(k / n), j = k % n, p = P[k], x = pad.l + j * cell, y = pad.t + i * cell, vis = k < shown;
      const fill = vis ? `rgba(200,255,46,${(0.06 + 0.85 * Math.sqrt(p / mx)).toFixed(3)})` : "rgba(255,255,255,.03)";
      const isAct = i === m.hg && j === m.ag && !o.noActual, isBest = i === best[0] && j === best[1];
      g += `<rect x="${x + 1}" y="${y + 1}" width="${cell - 2}" height="${cell - 2}" rx="4" fill="${fill}" ${isAct ? `stroke="${GOLD}" stroke-width="3"` : isBest && vis ? `stroke="${CHALK}" stroke-dasharray="4 3" stroke-width="1.5"` : ""}/>`;
      if (vis && cell >= 30) g += `<text x="${x + cell / 2}" y="${y + cell / 2 + 4}" text-anchor="middle" fill="${p / mx > 0.45 ? "#06110b" : CHALK}" font-size="${Math.min(12.5, cell * 0.3)}" font-weight="700">${p < 0.005 ? "·" : Math.round(p * 100) + "%"}</text>`;
    }
    const ly = pad.t + n * cell + 18;
    if (ly < H) g += `<text x="${pad.l}" y="${ly}" fill="${INK2}" font-size="11"><tspan fill="${GOLD}">■</tspan> actual score  <tspan fill="${CHALK}">⬚</tspan> most likely ${best[0]}–${best[1]}</text>`;
    return svg(W, H, g);
  }

  const rowAt = (el, e, lay, n) => { const r = el.getBoundingClientRect(); const i = Math.floor((e.clientY - r.top - lay.top) / lay.rh); return i >= 0 && i < n ? i : -1; };

  // ================================================================== Level 8
  const B = (t, pills = []) => `<p>${t.replace(/==(.+?)==/g, "<mark>$1</mark>")}</p>` + (pills.length ? `<div class="bpills">${pills.map(([v, l, c]) => `<span class="pl ${c || ""}"><b>${v}</b>${l}</span>`).join("")}</div>` : "");
  const L8 = { id: "l8", name: "Last weekend in the PL", short: "This week", tag: "Premier League", data: ["pl"], flow: ["CSV", "Results", "xG", "Poisson", "Odds", "Table"], steps: [] };
  window.LEVELS.push(L8);

  L8.steps.push({
    id: "results", title: "Last weekend's results", flow: 1,
    brief: B("The latest round, ==straight from a free CSV==: score, shots, xG, corners and cards for every match.", [["1 row", "per match"], ["xG", "in the file"], ["weekly", "updates"]]),
    tasks: [{ id: "three", t: "Open three matches" }, { id: "lied", t: "Open the match where the score <b>lied most</b> (compare goals with xG)" }],
    code: `import pandas as pd\n\npl = pd.read_csv("https://www.football-data.co.uk/mmz4281/2627/E0.csv")\npl["Date"] = pd.to_datetime(pl.Date, dayfirst=True)\nweek = pl[pl.Date >= pl.Date.max() - pd.Timedelta(days=3)]\nweek[["HomeTeam", "AwayTeam", "FTHG", "FTAG", "HxG", "AxG", "HS", "AS"]]`,
    render(api) {
      const S = PL.stats(), W8 = S.W, seen = new Set();
      let sel = null;
      const [a, b] = api.split("split even");
      a.style.overflow = "auto";
      const grid = h("div", { class: "mwgrid" });
      a.append(grid);
      const card = h("div", { class: "card mwcard" });
      b.append(card);
      const boxes = W8.map((m) => {
        const tot = m.hxg + m.axg || 1;
        const bx = h("button", { type: "button", class: "mwbox", html: `<div class="mwk">${esc(PL.when(m))} · ${esc(m.time)}</div><div class="mwsc"><span class="tc h">${esc(PL.code(m.home))}</span><b>${m.hg}</b><i>–</i><b>${m.ag}</b><span class="tc a">${esc(PL.code(m.away))}</span></div><div class="mwx"><i style="width:${(100 * m.hxg) / tot}%;background:${BLUE}"></i><i style="width:${(100 * m.axg) / tot}%;background:${CORAL}"></i></div><div class="mwxl"><span>xG ${m.hxg.toFixed(2)}</span><span>${m.axg.toFixed(2)}</span></div>` });
        bx.onclick = () => { sel = m; seen.add(m.i); if (seen.size >= 3) api.done("three"); if (m === S.lied) api.done("lied"); paint(); };
        grid.append(bx);
        return bx;
      });
      const row = (l, hv, av, fmt = (v) => v) => { const mx = Math.max(hv, av, 0.01); return `<div class="mwrow"><b>${fmt(hv)}</b><span class="lb"><i style="width:${(100 * hv) / mx}%"></i></span><em>${l}</em><span class="rb"><i style="width:${(100 * av) / mx}%"></i></span><b>${fmt(av)}</b></div>`; };
      function paint() {
        boxes.forEach((bx, k) => bx.classList.toggle("on", W8[k] === sel));
        if (!sel) {
          card.innerHTML = `<h4>${esc(PL.mw())} · ${esc(PL.dates())}</h4><div class="stats">${[[String(W8.length), "matches"], [String(S.goals), "goals"], [S.xg.toFixed(1), "total xG"], [String(W8.filter((m) => m.hg > m.ag).length), "home wins"]].map(([v, l]) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`).join("")}</div><p class="note">Click any match for the full stat sheet.</p><p class="credit">${CREDIT}</p>`;
        } else {
          const m = sel;
          card.innerHTML = `<div class="mwhead"><span class="tn" style="color:${HOMEL}">${esc(m.home)}</span><b>${m.hg}–${m.ag}</b><span class="tn" style="color:${AWAYL}">${esc(m.away)}</span></div><div class="mwmeta">${esc(PL.when(m))} · HT ${m.hhg}–${m.hag} · ref ${esc(m.ref)}</div>${row("xG", m.hxg, m.axg, (v) => v.toFixed(2))}${row("Shots", m.hs, m.as)}${row("On target", m.hst, m.ast)}${row("Corners", m.hc, m.ac)}${row("Yellows", m.hy, m.ay)}${m.hr || m.ar ? row("Reds", m.hr, m.ar) : ""}<p class="credit">${CREDIT}</p>`;
        }
        api.read([{ k: "Round", v: PL.mw() }, { k: "Goals", v: String(S.goals) }, { k: "xG", v: S.xg.toFixed(1) }, { k: "Open", v: sel ? PL.score(sel) : "–", c: "hi" }]);
        api.ctx({ round: PL.d().round, dates: PL.dates(), matches: W8.map((m) => ({ match: PL.score(m, false), xg: [m.hxg, m.axg], shots: [m.hs, m.as], onTarget: [m.hst, m.ast] })), selected: sel ? PL.score(sel, false) : null });
      }
      paint();
    },
  });

  L8.steps.push({
    id: "lie", title: "Did the score lie?", flow: 2,
    brief: B("xG says how good the chances were. When it ==disagrees with the score==, finishing or luck settled it.", [["xG", "chance quality"], ["goals", "what went in"]]),
    tasks: [{ id: "sort", t: "Sort by <b>most misleading</b>" }, { id: "less", t: "Click a match won by the side with <b>less xG</b> (gold dashed)" }],
    code: `week["xg_diff"] = week.HxG - week.AxG\nweek["goal_diff"] = week.FTHG - week.FTAG\nweek["misleading"] = (week.goal_diff - week.xg_diff).abs()\nweek.sort_values("misleading", ascending=False)`,
    render(api) {
      const S = PL.stats();
      let order = "ko", sel = null, lay = null;
      api.row(K.seg({ label: "Order", options: [["ko", "Kick-off"], ["lie", "Most misleading"]], value: order, onChange: (v) => { order = v; if (v === "lie") api.done("sort"); m.redraw(); } }));
      const el = api.box();
      const list = () => (order === "ko" ? S.W : [...S.W].sort((a, b) => PL.misleading(b) - PL.misleading(a)));
      const m = K.mount(el, (W, H) => { const r = drawLie(W, H, list(), { sel }); lay = r.lay; return r.svg; });
      el.style.cursor = "pointer";
      el.onclick = (e) => {
        const L = list(), i = lay ? rowAt(el, e, lay, L.length) : -1;
        if (i < 0) return;
        sel = L[i]; m.redraw();
        if (PL.lessWon(sel) || !S.W.some(PL.lessWon)) api.done("less");
        upd();
      };
      function upd() {
        const x = sel || S.lied;
        api.read([{ k: sel ? "Match" : "Biggest gap", v: PL.score(x), c: "hi" }, { k: "xG", v: `${x.hxg.toFixed(2)} – ${x.axg.toFixed(2)}` }, { k: "Shots", v: `${x.hs} – ${x.as}` }, { k: "On target", v: `${x.hst} – ${x.ast}` }]);
        api.ctx({ order, selected: sel ? PL.score(sel, false) : null, mostMisleading: PL.score(S.lied, false), wonOnLessXg: S.W.filter(PL.lessWon).map((q) => PL.score(q, false)) });
      }
      upd();
    },
  });

  L8.steps.push({
    id: "poisson", title: "Who deserved the points?", flow: 3,
    brief: B("Treat each side's xG as a ==Poisson average== and every scoreline gets a probability. Drag the xG to ask what-if.", [["Poisson", "goal model"], ["xPts", "3·W + 1·D"]]),
    tasks: [{ id: "flip", t: "Load a match where the <b>loser</b> had the better xG win chance" }, { id: "what", t: "What if: push the home xG to <b>3.0</b>" }, { id: "even", t: "Set both xG <b>equal</b> and read the draw chance" }],
    code: `from scipy.stats import poisson\n\ngoals = range(11)\nph = poisson.pmf(goals, home_xg)\npa = poisson.pmf(goals, away_xg)\ngrid = np.outer(ph, pa)                 # P(home i, away j)\nwin, draw, loss = np.tril(grid, -1).sum(), np.trace(grid), np.triu(grid, 1).sum()\nxpts_home = 3 * win + draw`,
    liveCode: true,
    render(api) {
      const S = PL.stats();
      let m = S.W[0], hx = m.hxg, ax = m.axg, moved = false;
      const sel = K.select({ label: "Match", options: S.W.map((q) => [String(q.i), PL.score(q)]), value: String(m.i), onChange: (v) => { m = S.W.find((q) => String(q.i) === v); hx = m.hxg; ax = m.axg; moved = false; s1.set(hx); s2.set(ax); if (PL.loserChance(m) > (PL.res(m) === 0 ? PL.wdl(m.hxg, m.axg)[0] : PL.wdl(m.hxg, m.axg)[2])) api.done("flip"); upd(); } });
      const s1 = K.slider({ label: "Home xG", min: 0, max: 4, step: 0.05, value: hx, fmt: (v) => (+v).toFixed(2), onInput: (v) => { hx = v; moved = true; if (hx >= 3) api.done("what"); upd(); } });
      const s2 = K.slider({ label: "Away xG", min: 0, max: 4, step: 0.05, value: ax, fmt: (v) => (+v).toFixed(2), onInput: (v) => { ax = v; moved = true; upd(); } });
      api.row(sel, s1, s2, K.btn("Reset", () => { hx = m.hxg; ax = m.axg; moved = false; s1.set(hx); s2.set(ax); upd(); }));
      const [a, b] = api.split();
      const card = h("div", { class: "card", style: { height: "100%" } });
      b.append(card);
      const mx = K.mount(a, (W, H) => drawMatrix(W, H, m, hx, ax));
      function upd() {
        const [pw, pd, pl] = PL.wdl(hx, ax), r = PL.res(m), act = [r === 0 ? 3 : r === 1 ? 1 : 0, r === 2 ? 3 : r === 1 ? 1 : 0];
        if (moved && Math.abs(hx - ax) < 0.051) api.done("even");
        mx.redraw();
        const bar = (l, v, c) => `<div class="mwp"><span>${l}</span><span class="bt"><i style="width:${v * 100}%;background:${c}"></i></span><b>${pct(v)}</b></div>`;
        card.innerHTML = `<h4>${esc(m.home)} ${m.hg}–${m.ag} ${esc(m.away)}</h4>${bar(PL.code(m.home) + " win", pw, BLUE)}${bar("Draw", pd, "rgba(238,244,234,.45)")}${bar(PL.code(m.away) + " win", pl, CORAL)}
          <div class="stats"><div class="stat"><b>${(3 * pw + pd).toFixed(2)}</b><span>${esc(PL.code(m.home))} xPts · got ${act[0]}</span></div><div class="stat"><b>${(3 * pl + pd).toFixed(2)}</b><span>${esc(PL.code(m.away))} xPts · got ${act[1]}</span></div></div>
          ${moved ? `<p class="note">What-if xG: ${hx.toFixed(2)} v ${ax.toFixed(2)} (real: ${m.hxg.toFixed(2)} v ${m.axg.toFixed(2)})</p>` : ""}<p class="credit">${CREDIT}</p>`;
        api.read([{ k: "Home win", v: pct(pw), c: "home" }, { k: "Draw", v: pct(pd) }, { k: "Away win", v: pct(pl), c: "away" }, { k: "Result", v: `${m.hg}–${m.ag}`, c: "hi" }]);
        api.ctx({ match: PL.score(m, false), xg: [hx, ax], realXg: [m.hxg, m.axg], pWinDrawLoss: [pw, pd, pl].map((v) => +v.toFixed(3)), xPts: [+(3 * pw + pd).toFixed(2), +(3 * pl + pd).toFixed(2)], actualPoints: act });
        api.code(`from scipy.stats import poisson\n\nph = poisson.pmf(range(11), ${hx.toFixed(2)})   # ${m.home}\npa = poisson.pmf(range(11), ${ax.toFixed(2)})   # ${m.away}\ngrid = np.outer(ph, pa)\nwin, draw, loss = np.tril(grid, -1).sum(), np.trace(grid), np.triu(grid, 1).sum()\n# -> ${pw.toFixed(3)}, ${pd.toFixed(3)}, ${pl.toFixed(3)}`);
      }
      upd();
    },
  });

  L8.steps.push({
    id: "odds", title: "What the bookies thought", flow: 4,
    brief: B("Odds of 2.00 mean ==a 50% chance==, minus the bookmaker's cut. Line the market up against what happened.", [["1 / odds", "probability"], ["~5–7%", "bookmaker margin"]]),
    tasks: [{ id: "upset", t: "Show the <b>biggest upsets</b> first" }, { id: "margin", t: "Click a match to see the bookmaker's margin" }, { id: "xg", t: "Turn on the <b>xG view</b> and compare" }],
    code: `inv = 1 / week[["AvgCH", "AvgCD", "AvgCA"]]        # closing market-average odds\nmargin = inv.sum(axis=1) - 1                       # the bookmaker's cut\nprob = inv.div(inv.sum(axis=1), axis=0)            # normalised probabilities\nresult = week.FTR.map({"H": "AvgCH", "D": "AvgCD", "A": "AvgCA"})\nweek["p_actual"] = [prob.loc[i, c] for i, c in result.items()]`,
    render(api) {
      const S = PL.stats();
      let view = "ko", both = false, sel = null, lay = null;
      api.row(K.seg({ label: "Show", options: [["ko", "Odds by kick-off"], ["upset", "Biggest upsets"]], value: view, onChange: (v) => { view = v; if (v === "upset") api.done("upset"); m.redraw(); upd(); } }),
        K.toggle({ label: "xG view", value: false, onChange: (v) => { both = v; if (v) api.done("xg"); m.redraw(); } }));
      const el = api.box();
      let sortedU = S.W;
      const m = K.mount(el, (W, H) => {
        if (view === "upset") { const r = drawUpset(W, H, S.W); sortedU = r.sorted; lay = r.lay; return r.svg; }
        const r = drawWdl(W, H, S.W, { mode: both ? "both" : "market", sel }); lay = r.lay; return r.svg;
      });
      el.style.cursor = "pointer";
      el.onclick = (e) => { const L = view === "upset" ? sortedU : S.W, i = lay ? rowAt(el, e, lay, L.length) : -1; if (i < 0) return; sel = L[i]; api.done("margin"); m.redraw(); upd(); };
      function upd() {
        const x = sel || S.upset, im = PL.implied(x);
        api.read([{ k: sel ? "Match" : "Biggest upset", v: PL.score(x), c: "hi" }, { k: "Odds H/D/A", v: `${x.oh.toFixed(2)} / ${x.od.toFixed(2)} / ${x.oa.toFixed(2)}` }, { k: "Margin", v: (im.over * 100).toFixed(1) + "%" }, { k: "Market gave result", v: pct(im.p[PL.res(x)]) }]);
        api.ctx({ view, xgView: both, selected: PL.score(x, false), odds: [x.oh, x.od, x.oa], implied: im.p.map((v) => +v.toFixed(3)), margin: +im.over.toFixed(3), biggestUpset: PL.score(S.upset, false), avgMargin: +S.margin.toFixed(3) });
      }
      upd();
    },
  });

  L8.steps.push({
    id: "table", title: "The table xG would write", flow: 5,
    brief: B("Add up every match's ==expected points== and you get the table the chances deserved.", [["xPts", "per match"], ["season", "to date"]]),
    tasks: [{ id: "over", t: "Click the biggest <b>over-performer</b> (most points above xPts)" }, { id: "under", t: "Click the biggest <b>under-performer</b>" }, { id: "gd", t: "Switch to goal difference v xG difference" }],
    code: `rows = []\nfor m in season.itertuples():\n    w, d, l = wdl(m.HxG, m.AxG)            # Poisson, as in the last drill\n    rows += [(m.HomeTeam, 3 * w + d), (m.AwayTeam, 3 * l + d)]\nxpts = pd.DataFrame(rows, columns=["team", "xpts"]).groupby("team").xpts.sum()\n(table.points - xpts).sort_values()          # luck, in points`,
    render(api) {
      const T = PL.table(), S = PL.stats();
      let mode = "pts", sel = null, lay = null;
      api.row(K.seg({ label: "Compare", options: [["pts", "Points v xPts"], ["gd", "Goal diff v xG diff"]], value: mode, onChange: (v) => { mode = v; if (v === "gd") api.done("gd"); m.redraw(); } }));
      const el = api.box();
      const m = K.mount(el, (W, H) => { const r = drawSlope(W, H, T, { mode, sel }); lay = r.lay; return r.svg; });
      el.style.cursor = "pointer";
      el.onclick = (e) => {
        if (!lay) return;
        const r = el.getBoundingClientRect(), x = e.clientX - r.left, k = Math.floor((e.clientY - r.top - lay.top) / lay.rh) + 1;
        if (k < 1 || k > T.length) return;
        const right = x > (lay.lx + lay.rx) / 2, key = mode === "gd" ? (right ? "xgdrank" : "gdrank") : right ? "xrank" : "rank";
        sel = T.find((e2) => e2[key] === k);
        if (sel === S.over) api.done("over");
        if (sel === S.under) api.done("under");
        m.redraw(); upd();
      };
      function upd() {
        const x = sel || S.over;
        api.read([{ k: sel ? "Team" : "Most above xPts", v: x.t, c: "hi" }, { k: "Points", v: String(x.pts) }, { k: "xPts", v: x.xpts.toFixed(1) }, { k: "Luck", v: (x.diff > 0 ? "+" : "") + x.diff.toFixed(1) }]);
        api.ctx({ mode, selected: x.t, table: T.map((e) => ({ team: e.t, pts: e.pts, xpts: +e.xpts.toFixed(1), gd: e.gd, xgd: +e.xgd.toFixed(1) })) });
      }
      upd();
    },
  });

  L8.steps.push({
    id: "quiz", title: "Full-time quiz", flow: 5, brief: "<p>Lock in Level 8.</p>",
    tasks: [{ id: "q1", t: "Question 1" }, { id: "q2", t: "Question 2" }, { id: "q3", t: "Question 3" }],
    quiz: [
      { q: "A side loses 0–4 on 2.39 xG v 2.43. Best read?", o: ["They were thrashed", "The chances were even; finishing and goalkeeping decided it", "xG is broken"], a: 1, why: "xG measures the chances. Over one match, finishing variance can swing the score a long way from it." },
      { q: "Closing odds 2.00 / 3.50 / 4.00. Roughly what home-win chance does the market imply?", o: ["50%", "About 48%", "40%"], a: 1, why: "1/2 + 1/3.5 + 1/4 = 1.036, so the margin is 3.6%; 0.50 ÷ 1.036 ≈ 48%." },
      { q: "A team is 7 points below its xPts after 12 games. What should a club analyst say?", o: ["Sack the manager", "Results are likely to improve if the chance quality holds; check finishing, keeping and game states", "They are bad at football"], a: 1, why: "Points regress towards xPts over time. Look for the cause before acting." },
    ],
  });

  // ================================================================== Highlights reel
  const DL = window.DEMO_LIST;
  if (DL) DL.push({
    id: "mw", train: "l8-1", data: ["pl"],
    get kicker() { return PL.ready() ? `Premier League · ${PL.mw()}` : "Premier League"; },
    title: "Last weekend, in data",
    blurb: "The latest round: ==scores, xG, odds== and the table the chances deserve.",
    get scenes() {
      const S = PL.ready() ? PL.stats() : null, f = (fn, alt) => (S ? fn(S) : alt);
      return [
        { t: "The results", d: f((S) => `${S.W.length} matches, ==${S.goals} goals== from ${S.xg.toFixed(1)} xG.`, "The round's results."), dur: 6000 },
        { t: "Did the score lie?", d: f((S) => `Biggest gap: ==${PL.score(S.lied, false)}== on ${S.lied.hxg.toFixed(2)} v ${S.lied.axg.toFixed(2)} xG.`, "Goals against xG."), dur: 6500 },
        { t: "Who deserved what?", d: f((S) => (PL.loserChance(S.robbed) > 0 ? `${S.robbed.hg > S.robbed.ag ? S.robbed.away : S.robbed.home} lost with a ==${pct(PL.loserChance(S.robbed))} win chance== on xG.` : "Win, draw and loss chances from xG."), ""), dur: 6500 },
        { t: "The biggest upset", d: f((S) => `${RESULT_LINE(S.upset)}: the market gave it ==${pct(PL.implied(S.upset).p[PL.res(S.upset)])}==.`, "What the market expected."), dur: 6000 },
        { t: "Points v expected points", d: f((S) => `${S.over.t} ==${S.over.diff > 0 ? "+" : ""}${S.over.diff.toFixed(1)}== above xPts; ${S.under.t} ${S.under.diff.toFixed(1)} below.`, "The xG table."), dur: 8000 },
      ];
    },
    built: { pipeline: ["football-data.co.uk E0.csv, refreshed weekly", "match xG → Poisson scoreline grid", "P(win/draw/loss) → expected points", "closing odds → implied probability", "season xPts table v the real table"], code: `pl = pd.read_csv(".../mmz4281/2627/E0.csv")\nweek = pl[pl.Date >= pl.Date.max() - pd.Timedelta(days=3)]\nw, d, l = wdl(week.HxG, week.AxG)          # Poisson on match xG\nimplied = 1 / week[["AvgCH", "AvgCD", "AvgCA"]]\nimplied = implied.div(implied.sum(axis=1), axis=0)` },
    get results() {
      if (!PL.ready()) return [];
      const S = PL.stats();
      return [["Matches", String(S.W.length)], ["Goals", String(S.goals)], ["Total xG", S.xg.toFixed(1)], ["Biggest upset", `${pct(PL.implied(S.upset).p[PL.res(S.upset)])} (${PL.score(S.upset)})`], ["Avg bookmaker margin", (S.margin * 100).toFixed(1) + "%"]];
    },
    thumb(W, H) {
      const W8 = PL.week(), cols = 5, rows = Math.ceil(W8.length / cols), bw = (W - 16) / cols, bh = (H - 16) / rows;
      let g = "";
      const roomy = bw >= 78 && bh >= 80, fs = Math.min(30, bh * (roomy ? 0.36 : 0.5), bw * 0.3);
      W8.forEach((m, k) => {
        const x = 8 + (k % cols) * bw, y = 8 + Math.floor(k / cols) * bh;
        g += `<rect x="${x + 3}" y="${y + 3}" width="${bw - 6}" height="${bh - 6}" rx="8" fill="#020805" stroke="rgba(238,244,234,.18)"/>`;
        if (roomy) g += `<text x="${x + bw / 2}" y="${y + bh * 0.34}" text-anchor="middle" fill="${INK2}" font-size="10" font-family="JetBrains Mono">${esc(PL.code(m.home))} · ${esc(PL.code(m.away))}</text>`;
        g += `<text x="${x + bw / 2}" y="${y + (roomy ? bh * 0.8 : bh / 2 + fs * 0.36)}" text-anchor="middle" style="font:400 ${fs}px var(--board)" fill="${GOLD}">${m.hg}–${m.ag}</text>`;
      });
      return svg(W, H, g);
    },
    create(stage) {
      let sc = 0, p = 0;
      const box = h("div", { style: { position: "absolute", inset: "10px" } });
      stage.append(box);
      const S = PL.stats(), T = PL.table();
      const m = K.mount(box, (W, H) => {
        const t = ease(clamp01(p * 1.6));
        if (sc === 0) {
          const cols = W > 760 ? 5 : W > 460 ? 2 : 1, rows = Math.ceil(S.W.length / cols), bw = W / cols, bh = Math.min(120, H / rows);
          let g = "";
          S.W.forEach((mm, k) => {
            const vis = clamp01(p * 1.4 * S.W.length - k), x = (k % cols) * bw, y = Math.floor(k / cols) * bh, cy = y + bh / 2;
            if (vis <= 0) return;
            g += `<g opacity="${vis}"><rect x="${x + 5}" y="${y + 5}" width="${bw - 10}" height="${bh - 10}" rx="12" fill="#020805" stroke="rgba(238,244,234,.18)"/>`;
            g += `<text x="${x + 18}" y="${cy + 7}" style="font:400 ${Math.min(24, bh * 0.24)}px var(--disp)" fill="${HOMEL}">${esc(PL.code(mm.home))}</text><text x="${x + bw - 18}" y="${cy + 7}" text-anchor="end" style="font:400 ${Math.min(24, bh * 0.24)}px var(--disp)" fill="${AWAYL}">${esc(PL.code(mm.away))}</text>`;
            g += `<text x="${x + bw / 2}" y="${cy + 12}" text-anchor="middle" style="font:400 ${Math.min(40, bh * 0.38)}px var(--board)" fill="${GOLD}">${mm.hg}–${mm.ag}</text>`;
            if (bh > 70) g += `<text x="${x + bw / 2}" y="${y + bh - 16}" text-anchor="middle" fill="${INK2}" font-size="10.5" font-family="JetBrains Mono">xG ${mm.hxg.toFixed(2)} · ${mm.axg.toFixed(2)}</text>`;
            g += `</g>`;
          });
          return svg(W, H, g);
        }
        if (sc === 1) return drawLie(W, H, S.W, { t, hi: p > 0.55 ? S.lied : null }).svg;
        if (sc === 2) return drawWdl(W, H, S.W, { t, mode: "xg", hi: p > 0.55 && PL.loserChance(S.robbed) > 0 ? S.robbed : null }).svg;
        if (sc === 3) return drawUpset(W, H, S.W, { t }).svg;
        return drawSlope(W, H, T, { t: clamp01(p * 1.3), sel: p > 0.75 ? S.over : null }).svg;
      });
      return { scene(i) { sc = i; p = 0; m.redraw(); }, tick(dt, s, pp) { p = pp; m.redraw(); }, state: () => ({ scene: sc, round: PL.d().round }), destroy() { m.ro.disconnect(); } };
    },
  });

  // ================================================================== Playbook topics
  const LS = window.LEARN_SECTIONS, LK = window.LEARN_KIT;
  if (LS && LK) {
    const sec = (id) => (LS.find((s) => s[0] === id) || [])[2];
    const st = sec("stats"), dt = sec("data");
    st && st.push({
      sec: "stats", id: "xpts", name: "Expected points (xPts)", tag: "model", data: ["pl"], train: "l8-3",
      def: "Turn each side's xG into ==the points they'd expect==, by giving every scoreline a probability.",
      formula: "P(i–j) = Pois(i; xG home) · Pois(j; xG away)\nxPts = 3·P(win) + 1·P(draw)",
      get pills() {
        if (!PL.ready()) return [];
        const S = PL.stats(), r = S.robbed;
        return [[`${S.over.diff > 0 ? "+" : ""}${S.over.diff.toFixed(1)}`, `${S.over.t} v xPts`], [S.under.diff.toFixed(1), `${S.under.t} v xPts`], [pct(Math.max(0, PL.loserChance(r))), `${PL.code(r.hg > r.ag ? r.away : r.home)}'s win chance, lost`]];
      },
      why: "Separates results from performance over a season.",
      pitfall: "Poisson on match totals ignores how the chances were spread; shot-by-shot simulation is better.",
      viz: (el) => LK.anim(el, (W, H, p, ms) => {
        const W8 = PL.week(), m = W8[Math.floor(ms / 6000) % W8.length], q = (ms % 6000) / 6000;
        const top = Math.max(150, H - 110);
        let g = drawMatrix(W, top, m, m.hxg, m.axg, { t: clamp01(q * 1.6) }).replace(/^<svg[^>]*>|<\/svg>$/g, "");
        const [pw, pd, pl] = PL.wdl(m.hxg, m.axg), k = LK.seg(q, 0.55, 0.85);
        const y = top + 16, bw = W - 20;
        let x = 10;
        [[pw, BLUE, PL.code(m.home)], [pd, "rgba(238,244,234,.35)", "draw"], [pl, CORAL, PL.code(m.away)]].forEach(([v, c, l]) => { const w = bw * v * k; g += `<rect x="${x}" y="${y}" width="${Math.max(0, w - 2)}" height="28" rx="5" fill="${c}"/>`; if (w > 60) g += `<text x="${x + 8}" y="${y + 19}" fill="#06110b" font-size="12" font-weight="700">${esc(l)} ${pct(v)}</text>`; x += w; });
        g += `<text x="10" y="${y + 62}" style="font:400 ${Math.min(26, W / 18)}px var(--board)" fill="${LIME}">${esc(PL.code(m.home))} ${(3 * pw + pd).toFixed(2)} xPts · ${esc(PL.code(m.away))} ${(3 * pl + pd).toFixed(2)} xPts</text><text x="10" y="${y + 84}" fill="${INK2}" font-size="12">${esc(PL.score(m, false))} · ${CREDIT}</text>`;
        return svg(W, H, g);
      }, 6000 * 10, 30),
    });
    dt && dt.push({
      sec: "data", id: "odds", name: "Odds as probabilities", tag: "markets", data: ["pl"], train: "l8-4",
      def: "Decimal odds of 2.00 mean ==a 50% chance==, minus the bookmaker's margin.",
      formula: "p = (1 / odds) ÷ Σ(1 / odds)\nmargin = Σ(1 / odds) − 1",
      get pills() {
        if (!PL.ready()) return [];
        const S = PL.stats();
        return [[(S.margin * 100).toFixed(1) + "%", `avg margin, ${PL.mw()}`], [pct(PL.implied(S.upset).p[PL.res(S.upset)]), `${PL.score(S.upset)}, biggest upset`]];
      },
      why: "The market is the toughest benchmark any model has to beat.",
      pitfall: "The margin isn't spread evenly: long shots usually carry more of it.",
      viz: (el) => LK.anim(el, (W, H, p, ms) => {
        const W8 = PL.week(), m = W8[Math.floor(ms / 5000) % W8.length], q = (ms % 5000) / 5000, im = PL.implied(m), r = PL.res(m);
        const a = LK.seg(q, 0.08, 0.4), b = LK.seg(q, 0.45, 0.8), cw = (W - 40) / 3, base = H - 70, hmax = H - 200;
        let g = `<text x="10" y="24" style="font:400 ${Math.min(24, W / 18)}px var(--disp)" fill="${CHALK}">${esc(PL.score(m, false)).toUpperCase()}</text><text x="10" y="44" fill="${INK2}" font-size="12">closing market-average odds · ${CREDIT}</text>`;
        ["Home", "Draw", "Away"].forEach((l, k) => {
          const x = 20 + k * cw, v = im.inv[k] + (im.p[k] - im.inv[k]) * b, hh = hmax * v * a, c = [BLUE, "rgba(238,244,234,.4)", CORAL][k];
          g += `<text x="${x + cw / 2}" y="84" text-anchor="middle" style="font:400 30px var(--board)" fill="${GOLD}">${[m.oh, m.od, m.oa][k].toFixed(2)}</text>`;
          g += `<rect x="${x + 14}" y="${base - hh}" width="${cw - 28}" height="${hh}" rx="6" fill="${c}" ${k === r ? `stroke="${GOLD}" stroke-width="3"` : ""}/>`;
          if (a > 0.5) g += `<text x="${x + cw / 2}" y="${base - hh - 8}" text-anchor="middle" style="font:400 22px var(--board)" fill="${CHALK}">${(v * 100).toFixed(1)}%</text>`;
          g += `<text x="${x + cw / 2}" y="${base + 20}" text-anchor="middle" fill="${k === r ? GOLD : INK2}" font-size="12">${l}${k === r ? " ✓" : ""}</text>`;
        });
        const tot = (im.inv.reduce((s, v) => s + v, 0) * (1 - b) + b) * 100;
        g += `<text x="10" y="${H - 14}" style="font:400 ${Math.min(22, W / 20)}px var(--board)" fill="${b > 0.5 ? LIME : CORAL}">${b > 0.5 ? "normalised: 100%" : `sum of 1/odds: ${tot.toFixed(1)}% · margin ${(im.over * 100).toFixed(1)}%`}</text>`;
        return svg(W, H, g);
      }, 5000 * 10, 30),
    });
  }
})();
