/* Matchday Lab · Learn mode: terms, statistics, data sources and career, each animated on real data. */
(function () {
  const { h, esc } = K;
  const LIME = "#c8ff2e", BLUE = "#2f9ae8", CORAL = "#f2602f", GOLD = "#ffd23f", CHALK = "#eef4ea", AQUA = "#00a888";
  const RM = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const DH = () => window.DH;

  /** rAF-driven redraw. draw(W,H,p,ms) with p = loop phase 0..1. */
  function anim(el, draw, period = 6000, fps = 60) {
    const t0 = performance.now();
    let alive = true, raf = 0, last = 0;
    const m = K.mount(el, (W, H) => { const ms = RM ? period * 0.999 : performance.now() - t0; return draw(W, H, (ms % period) / period, ms); });
    const loop = (ts) => { if (!alive) return; if (!document.hidden && ts - last >= 1000 / fps) { last = ts; m.redraw(); } raf = requestAnimationFrame(loop); };
    if (!RM) raf = requestAnimationFrame(loop);
    return { destroy() { alive = false; cancelAnimationFrame(raf); m.ro.disconnect(); }, redraw: m.redraw };
  }
  const seg = (p, a, b) => Math.max(0, Math.min(1, (p - a) / (b - a)));
  const final = (D) => DH().ev1(D);
  const S = (W, H, g) => DH().svg(W, H, g);
  const pitch = (W, H, kind, view, body, under) => DH().pitchSvg(W, H, kind, view, body, under || (() => ""), 8);

  // ================================================================== TERMS
  const T = [];
  const term = (o) => T.push({ sec: "terms", ...o });

  term({ id: "event", name: "Event data", tag: "data", data: ["l5"], train: "l1-1",
    def: "A log of every on-ball action (pass, shot, tackle, carry) tagged by trained human coders, with time, player, location and outcome.",
    formula: "1 match ≈ 3,500 events\n{type, team, player, x, y, end_x, end_y, outcome, …}",
    example: "Di María's goal in the World Cup final is the last of 8 events in one possession: Molina → Mac Allister → Messi → Messi → Álvarez → Álvarez → Mac Allister → Di María.",
    why: "It's the backbone of almost every public metric: xG, xA, PPDA, xT, VAEP all start here.",
    pitfall: "It only sees the ball. Off-ball runs, pressing shape and space are invisible.",
    viz: (el, D) => { const s = D.l5.sequence; return anim(el, (W, H, p) => { const k = Math.min(s.length, Math.floor(p * (s.length + 2))); const ph = Math.min(H - 200, W * 0.7); let g = pitch(W, ph, "sb", "full", (P) => s.slice(0, k).map((a, i) => DH().arrow(P, a.x, a.y, a.ex, a.ey, i === k - 1 ? LIME : "#7cc0f5", 2.4, 1) + DH().dot(P, a.x, a.y, 4, BLUE)).join("")); let t = `<text x="0" y="14" fill="#6d8a76" font-size="11" font-family="JetBrains Mono" style="white-space:pre">#  TYPE      PLAYER          X     Y    →  END X  END Y</text>`; const rh = Math.min(22, (H - ph - 30) / s.length); s.slice(0, k).forEach((a, i) => { t += `<text x="0" y="${34 + i * rh}" fill="${i === k - 1 ? LIME : "#a2b8a8"}" font-size="12.5" font-family="JetBrains Mono" style="white-space:pre">${String(i + 1).padEnd(3)}${esc(a.type.padEnd(10))}${esc(a.player.split(" ").slice(-1)[0].padEnd(16))}${a.x.toFixed(1).padStart(5)} ${a.y.toFixed(1).padStart(5)}    ${a.ex.toFixed(1).padStart(5)}  ${a.ey.toFixed(1).padStart(5)}</text>`; }); return g + `<svg width="${W}" height="${H - ph}" style="position:absolute;left:0;top:${ph}px">${t}</svg>`; }, 9000, 30); } });

  term({ id: "freeze", name: "Freeze frame / 360", tag: "data", data: ["l4"], train: "l4-3",
    def: "A snapshot of player positions at the moment of an event. StatsBomb provides one for every shot, and with 360 data for every event (visible players only).",
    formula: "freeze_frame = [{x, y, teammate, keeper}, …]",
    example: "Messi's 108th-minute goal: 10 players in the frame. Defenders in the shooting cone and the keeper's position change xG far more than distance alone.",
    why: "It adds defensive context to event data without full tracking: the key ingredient in modern xG.",
    pitfall: "360 frames only include players visible on the broadcast camera.",
    viz: (el, D) => { const f = D.l4.famous.find((x) => x.label.startsWith("Messi's")) || D.l4.famous[0]; return anim(el, (W, H, p) => { const k = Math.floor(f.frame.length * seg(p, 0.05, 0.7)); return pitch(W, H, "sb", "vhalf", (P) => { const [bx, by] = P.map(f.x, f.y), [l1, l2] = P.map(120, 36), [r1, r2] = P.map(120, 44); let g = `<polygon points="${bx},${by} ${l1},${l2} ${r1},${r2}" fill="rgba(200,255,46,.16)" stroke="${LIME}"/>`; f.frame.slice(0, k).forEach((q) => { g += DH().dot(P, q.x, q.y, 9, q.tm ? "rgba(124,192,245,.7)" : q.gk ? GOLD : CORAL, 'stroke="#06110b" stroke-width="1.5"'); }); g += `<circle cx="${bx}" cy="${by}" r="9" fill="${CHALK}" stroke="#06110b" stroke-width="2.5"/><text x="16" y="${H - 18}" style="font:900 30px 'Big Shoulders Display'" fill="${LIME}">${k} players · ${f.label}</text>`; return g; }); }, 6000, 30); } });

  term({ id: "tracking", name: "Tracking data", tag: "data", data: ["l6"], train: "l6-1",
    def: "The x, y of all 22 players and the ball, 10–25 times per second, from optical cameras or broadcast video.",
    formula: "1 match ≈ 140,000 frames × 23 objects\n(Metrica: 25 fps; SkillCorner broadcast: 10 fps)",
    example: "These are the real 15 seconds before the home team's first goal in Metrica's sample game 2.",
    why: "It unlocks everything off the ball: space, pressing, runs, physical load.",
    pitfall: "Orientation flips at half-time, and raw positions are noisy. Always re-orient and smooth.",
    viz: (el, D) => { const F = DH().clip(D); return anim(el, (W, H, p) => { const f = F[Math.floor(p * (F.length - 1))]; return pitch(W, H, "tr", "full", (P) => DH().trackMarks(P, f, {})); }, 14500, 13); } });

  term({ id: "xg", name: "Expected goals (xG)", tag: "metric", data: ["l4"], train: "l4-2",
    def: "The probability that a shot becomes a goal, given its characteristics: location, angle, body part, assist type, defenders and keeper.",
    formula: "xG = P(goal | shot features)\nσ(β₀ + β₁·distance + β₂·angle + …)",
    example: "Di María 36' = 0.30 · Mbappé's volley = 0.10 · a penalty ≈ 0.78. Argentina created 2.76 xG in the final, France 2.27.",
    why: "It separates chance quality from finishing luck, so it predicts future goals better than past goals do.",
    pitfall: "One shot's xG is noisy; xG is meant to be summed over many shots.",
    viz: (el, D) => { const F = D.l4.famous; return anim(el, (W, H, p, ms) => { const f = F[Math.floor(ms / 4000) % F.length], q = (ms % 4000) / 4000; return pitch(W, H, "sb", "vhalf", (P) => { const t = seg(q, 0.25, 0.7); const gx = 120, gy = 37 + ((f.y * 7) % 6); const bx = f.x + (gx - f.x) * t, by = f.y + (gy - f.y) * t; const [a, b] = P.map(f.x, f.y), [l1, l2] = P.map(120, 36), [r1, r2] = P.map(120, 44); let g = `<polygon points="${a},${b} ${l1},${l2} ${r1},${r2}" fill="rgba(200,255,46,.15)" stroke="${LIME}"/>`; g += DH().dot(P, bx, by, 8, CHALK, 'stroke="#06110b" stroke-width="2"'); g += `<text x="16" y="${H - 50}" style="font:900 56px 'Big Shoulders Display'" fill="${LIME}">${(f.sb_xg * seg(q, 0, 0.6)).toFixed(2)} xG</text><text x="18" y="${H - 22}" fill="#a2b8a8" font-size="14">${esc(f.label)} · ${esc(f.outcome)}</text>`; return g; }); }, 4000, 40); } });

  term({ id: "npxg", name: "Non-penalty xG (npxG)", tag: "metric", data: ["l1"], train: "l1-5",
    def: "xG excluding penalties. Penalties are worth ~0.78 each and depend on referee decisions, so they distort comparisons of open-play threat.",
    formula: "npxG = Σ xG over shots where shot_type ≠ Penalty",
    example: "World Cup final: Argentina 2.76 xG → 1.97 npxG; France 2.27 xG → 0.71 npxG. Three penalties change the story.",
    why: "Player and team comparisons (npxG/90) should reflect chances created in play.",
    pitfall: "Leaving penalties in makes a penalty-taker look like an elite chance-getter.",
    viz: (el, D) => { const sh = final(D).filter((e) => e.type === "Shot" && e.per <= 4); const tot = [0, 1].map((t) => sh.filter((s) => s.team === t).reduce((a, s) => a + s.xg, 0)), np = [0, 1].map((t) => sh.filter((s) => s.team === t && s.xg < 0.78).reduce((a, s) => a + s.xg, 0)); return anim(el, (W, H, p) => { const k = seg(p, 0.4, 0.75); let g = ""; ["Argentina", "France"].forEach((n, i) => { const y = H * 0.22 + i * H * 0.36, v = tot[i] - (tot[i] - np[i]) * k, w = (W - 220) * v / 3; g += `<text x="0" y="${y - 12}" style="font:800 22px 'Big Shoulders Display'" fill="${i ? "#ff8e66" : "#7cc0f5"}">${n.toUpperCase()}</text><rect x="0" y="${y}" width="${(W - 220) * tot[i] / 3}" height="40" rx="6" fill="rgba(238,244,234,.08)"/><rect x="0" y="${y}" width="${w}" height="40" rx="6" fill="${i ? CORAL : BLUE}"/><text x="${w + 10}" y="${y + 28}" style="font:900 30px 'Big Shoulders Display'" fill="${CHALK}">${v.toFixed(2)}</text>`; }); g += `<text x="0" y="${H - 14}" fill="${k > 0.5 ? LIME : "#a2b8a8"}" font-size="14">${k > 0.5 ? "penalties removed: non-penalty xG" : "total xG incl. penalties"}</text>`; return S(W, H, g); }, 5000, 40); } });

  term({ id: "xa", name: "Expected assists (xA)", tag: "metric", data: ["l5"], train: "l2-1",
    def: "The xG of the shot a pass directly set up, credited to the passer. It rewards creating chances regardless of whether the shooter scores.",
    formula: "xA(pass) = xG(shot it assisted)",
    example: "Mac Allister's ball to Di María earned 0.30 xA. Across five tournaments Lamine Yamal produced 0.37 xA per 90 (98th percentile among wingers).",
    why: "Assists depend on the finisher; xA isolates the creator's contribution.",
    pitfall: "It ignores the pass before the key pass. That's what xG chain and possession-value models are for.",
    viz: (el, D) => { const s = D.l5.sequence, ap = s[s.length - 2], sh = s[s.length - 1]; return anim(el, (W, H, p) => pitch(W, H, "sb", "full", (P) => { let g = ""; const t1 = seg(p, 0.05, 0.4), t2 = seg(p, 0.45, 0.65); g += DH().arrow(P, ap.x, ap.y, ap.x + (ap.ex - ap.x) * t1, ap.y + (ap.ey - ap.y) * t1, "#7cc0f5", 3, 1); if (t2 > 0) g += DH().arrow(P, sh.x, sh.y, sh.x + (120 - sh.x) * t2, sh.y + (40 - sh.y) * t2, LIME, 3, 1); g += DH().label(P, ap.x - 4, ap.y - 4, ap.player); g += DH().label(P, sh.x - 2, sh.y + 6, sh.player); if (p > 0.7) g += `<text x="16" y="${H - 20}" style="font:900 40px 'Big Shoulders Display'" fill="${LIME}">xA +0.30 → ${esc(ap.player)}</text>`; return g; }), 5000, 40); } });

  term({ id: "per90", name: "Per 90 & minimum minutes", tag: "method", data: ["l2"], train: "l2-1",
    def: "Counting stats divided by minutes played × 90, so players with different playing time compare fairly, with a minimum-minutes filter to avoid tiny samples.",
    formula: "metric per 90 = total ÷ minutes × 90\nkeep players with minutes ≥ ~270 (tournament) or ~900 (season)",
    example: "Lukaku: 1.68 npxG in 63 minutes = 2.39 per 90, top of the World Cup with no filter. With 270' minimum, Lautaro Martínez leads with 0.70.",
    why: "Every ranking you'll ever publish is per 90 with a stated threshold.",
    pitfall: "Without the filter, your leaderboard is substitutes who got one chance.",
    viz: (el, D) => { const d = D.l2, c = Object.fromEntries(d.player_cols.map((k, i) => [k, i])); const L = d.players.find((r) => r[0] === "Romelu Lukaku"), M2 = d.players.find((r) => r[0] === "Lautaro Martínez"); return anim(el, (W, H, p) => { const k = seg(p, 0.3, 0.55), f = seg(p, 0.65, 0.8); let g = ""; [L, M2].forEach((r, i) => { if (!r) return; const tot = r[c.npxg], p90 = tot / r[c.minutes] * 90, v = tot + (p90 - tot) * k, y = H * 0.2 + i * H * 0.34, w = (W - 240) * v / 2.6, out = i === 0 && f > 0.5; g += `<g opacity="${out ? 0.25 : 1}"><text x="0" y="${y - 10}" style="font:800 20px 'Big Shoulders Display'" fill="${CHALK}">${esc(r[0]).toUpperCase()} · ${Math.round(r[c.minutes])}'</text><rect x="0" y="${y}" width="${w}" height="36" rx="6" fill="${i ? LIME : GOLD}"/><text x="${w + 10}" y="${y + 26}" style="font:900 28px 'Big Shoulders Display'" fill="${CHALK}">${v.toFixed(2)}</text></g>`; if (out) g += `<text x="${W - 230}" y="${y + 26}" fill="${CORAL}" font-size="14">below 270' → filtered out</text>`; }); g += `<text x="0" y="${H - 14}" fill="#a2b8a8" font-size="14">${k < 0.5 ? "total npxG" : f < 0.5 ? "npxG per 90" : "per 90, min. 270 minutes"}</text>`; return S(W, H, g); }, 6500, 40); } });

  term({ id: "progressive", name: "Progressive pass / carry", tag: "metric", data: ["l1"], train: "l2-2",
    def: "A completed pass or carry that moves the ball substantially towards goal. Definitions vary; footlab's: ends ≥ 25% closer to goal and in the opponent half, or enters the box.",
    formula: "d1 ≤ 0.75 · d0  and  end_x ≥ 60\nor  outside box → inside box",
    example: "6.5% of completed passes and carries in the World Cup were progressive. Musiala led attackers with 11.2 progressive carries per 90.",
    why: "It finds the players who move the ball forward: progressive centre-backs, carrying wingers.",
    pitfall: "Every site uses a different definition. Always state yours.",
    viz: (el, D) => { const ps = final(D).filter((e) => e.type === "Pass" && e.out === "Complete" && e.team === 0 && e.ex != null); const pr = ps.filter((e) => M.progressive(e.x, e.y, e.ex, e.ey).ok).slice(0, 10).concat(ps.filter((e) => !M.progressive(e.x, e.y, e.ex, e.ey).ok).slice(40, 46)); pr.sort((a, b) => a.min - b.min); return anim(el, (W, H, p, ms) => { const e = pr[Math.floor(ms / 2200) % pr.length], q = (ms % 2200) / 2200, r = M.progressive(e.x, e.y, e.ex, e.ey); return pitch(W, H, "sb", "full", (P) => { const [gx, gy] = P.map(120, 40); let g = `<circle cx="${gx}" cy="${gy}" r="${0.75 * r.d0 * P.s}" fill="rgba(200,255,46,.05)" stroke="${LIME}" stroke-dasharray="6 5"/>`; const t = seg(q, 0.1, 0.5); g += DH().arrow(P, e.x, e.y, e.x + (e.ex - e.x) * t, e.y + (e.ey - e.y) * t, q > 0.55 ? (r.ok ? LIME : CORAL) : CHALK, 3.2, 1); if (q > 0.55) g += `<text x="16" y="${H - 18}" style="font:900 34px 'Big Shoulders Display'" fill="${r.ok ? LIME : CORAL}">${r.ok ? "PROGRESSIVE" : "NOT PROGRESSIVE"} · ${esc(D.l1.players[e.p]?.n || "")}</text>`; return g; }); }, 2200 * 16, 40); } });

  term({ id: "ppda", name: "PPDA", tag: "metric", data: ["l1"], train: "l2-3",
    def: "Passes allowed per defensive action: the opponent's passes in their first 60% of the pitch divided by your tackles, interceptions, fouls and failed challenges there.",
    formula: "PPDA = opponent passes (x < 72) ÷ defensive actions (x ≥ 48)",
    example: "In the final, Argentina's PPDA was 8.53 and France's 10.76: Argentina pressed harder. Spain (8.96) and Mexico (8.41) were among the most intense at the tournament.",
    why: "The standard public measure of pressing intensity.",
    pitfall: "It mixes pressing with possession share: a team with the ball all game has few chances to press.",
    viz: (el, D) => { const ev = LV.events(); const open = (e) => e.det == null || e.det === "Recovery" || e.det === "Interception"; const allowed = ev.filter((e) => e.per <= 4 && e.team === 1 && e.type === "Pass" && open(e) && e.x != null && e.x < 72), acts = ev.filter((e) => e.per <= 4 && e.team === 0 && e.x != null && e.x >= 48 && ((e.type === "Duel" && e.det === "Tackle") || ["Interception", "Foul Committed", "Dribbled Past"].includes(e.type))); return anim(el, (W, H, p) => { const k = seg(p, 0, 0.75); const na = Math.floor(allowed.length * k), nd = Math.floor(acts.length * k); return pitch(W, H, "sb", "full", (P) => { let g = ""; allowed.slice(0, na).forEach((e) => { g += DH().dot(P, 120 - e.x, 80 - e.y, 2.6, "rgba(238,244,234,.45)"); }); acts.slice(0, nd).forEach((e) => { const [a, b] = P.map(e.x, e.y); g += `<path d="M${a - 4} ${b - 4}L${a + 4} ${b + 4}M${a + 4} ${b - 4}L${a - 4} ${b + 4}" stroke="${LIME}" stroke-width="2.2"/>`; }); g += `<text x="16" y="${H - 18}" style="font:900 34px 'Big Shoulders Display'" fill="${CHALK}">${na} passes ÷ <tspan fill="${LIME}">${nd} actions</tspan> = ${(na / Math.max(1, nd)).toFixed(2)}</text>`; return g; }); }, 7000, 30); } });

  term({ id: "tilt", name: "Field tilt", tag: "metric", data: ["l1"], train: "l2-3",
    def: "A team's share of all final-third passes in a match: a simple measure of territorial dominance.",
    formula: "field tilt = team final-third passes ÷ all final-third passes",
    example: "World Cup final: Argentina 62%, France 38%. Spain averaged 79% across their World Cup.",
    why: "Possession says who has the ball; field tilt says where.",
    pitfall: "Territory isn't chances: compare with xG.",
    viz: (el, D) => { const ev = final(D).filter((e) => e.per <= 4 && e.type === "Pass" && e.x != null && e.x >= 80); return anim(el, (W, H, p) => { const n = Math.floor(ev.length * seg(p, 0, 0.7)); const a = ev.slice(0, n).filter((e) => e.team === 0).length, b = n - a; const ph = H - 70; let g = pitch(W, ph, "sb", "full", (P) => ev.slice(0, n).map((e) => { const [x, y] = e.team ? [120 - e.x, 80 - e.y] : [e.x, e.y]; return DH().dot(P, x, y, 2.6, e.team ? CORAL : BLUE, 'fill-opacity=".75"'); }).join("")); const wa = (W - 20) * a / Math.max(1, n); g += `<svg width="${W}" height="70" style="position:absolute;left:0;top:${ph}px"><rect x="10" y="20" width="${wa}" height="30" rx="6" fill="${BLUE}"/><rect x="${10 + wa}" y="20" width="${W - 20 - wa}" height="30" rx="6" fill="${CORAL}"/><text x="18" y="41" style="font:900 22px 'Big Shoulders Display'" fill="${CHALK}">ARG ${Math.round(100 * a / Math.max(1, n))}%</text><text x="${W - 18}" y="41" text-anchor="end" style="font:900 22px 'Big Shoulders Display'" fill="${CHALK}">FRA ${Math.round(100 * b / Math.max(1, n))}%</text></svg>`; return g; }, 6500, 30); } });

  term({ id: "network", name: "Pass network", tag: "visual", data: ["l1"], train: "l2-4",
    def: "Each player at the average location of their passes and receptions, linked by lines whose width is the number of completed passes between them.",
    formula: "node = mean(x, y) of passes + receptions\nedge = count of passes between the pair (undirected)",
    example: "Argentina until France's first sub (64'): Otamendi–Romero is the strongest link (21 passes), Enzo Fernández the hub.",
    why: "Opposition analysts use it to read a team's build-up shape and key connectors.",
    pitfall: "Average positions hide movement; stop at the first substitution so it shows one XI.",
    viz: (el, D) => { const ps = final(D).filter((e) => e.team === 0 && e.type === "Pass" && e.out === "Complete" && e.rec != null && e.min < 63.85); return anim(el, (W, H, p) => { const n = Math.floor(ps.length * seg(p, 0, 0.8)); const acc = {}, ed = {}; ps.slice(0, n).forEach((e) => { for (const [q, x, y] of [[e.p, e.x, e.y], [e.rec, e.ex, e.ey]]) { (acc[q] ||= [0, 0, 0]); acc[q][0] += x; acc[q][1] += y; acc[q][2]++; } const k = [e.p, e.rec].sort((a, b) => a - b).join("-"); ed[k] = (ed[k] || 0) + 1; }); const mx = Math.max(1, ...Object.values(ed)); return pitch(W, H, "sb", "full", (P) => { let g = ""; for (const [k, c] of Object.entries(ed)) { if (c < 3) continue; const [a, b] = k.split("-"); const A = acc[a], B = acc[b]; const [x1, y1] = P.map(A[0] / A[2], A[1] / A[2]), [x2, y2] = P.map(B[0] / B[2], B[1] / B[2]); g += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#7cc0f5" stroke-opacity="${0.25 + 0.6 * c / mx}" stroke-width="${1 + 7 * c / mx}"/>`; } for (const [q, v] of Object.entries(acc)) { const [x, y] = P.map(v[0] / v[2], v[1] / v[2]); g += `<circle cx="${x}" cy="${y}" r="13" fill="${BLUE}" stroke="${CHALK}"/><text x="${x}" y="${y + 5}" text-anchor="middle" class="kit" font-size="13" fill="#06110b">${esc(D.l1.players[q]?.k ?? "")}</text>`; } return g + `<text x="16" y="${H - 16}" fill="#a2b8a8" font-size="13">${n} completed passes</text>`; }); }, 8000, 30); } });

  term({ id: "xgchain", name: "xG chain & xG buildup", tag: "metric", data: ["l5"], train: "l2-1",
    def: "Every player involved in a possession that ends in a shot is credited with that shot's xG. xG buildup excludes the shooter and the key passer, rewarding the deep players who start attacks.",
    formula: "xG chain(player) = Σ xG of possessions they touched\nxG buildup = same, minus shooter and key passer",
    example: "Di María's 0.30 xG chance: Molina, Mac Allister, Messi, Álvarez and Di María all get +0.30 xG chain; Molina, Messi and Álvarez also get +0.30 buildup.",
    why: "It surfaces midfielders and defenders whose work never shows up as shots or assists.",
    pitfall: "Everyone in a long possession gets full credit, however small their part.",
    viz: (el, D) => { const s = D.l5.sequence; const ppl = [...new Set(s.map((a) => a.player))]; return anim(el, (W, H, p) => { const k = Math.floor(seg(p, 0, 0.5) * s.length), c = seg(p, 0.55, 0.8); const pw = W * 0.6; let g = pitch(pw, H, "sb", "full", (P) => s.slice(0, k).map((a) => DH().arrow(P, a.x, a.y, a.ex, a.ey, "#7cc0f5", 2.2, 1)).join("")); let t = ""; ppl.forEach((n, i) => { const last2 = n === s[s.length - 1].player || n === s[s.length - 2].player; t += `<text x="12" y="${36 + i * 30}" fill="${c > 0 ? LIME : "#a2b8a8"}" font-size="14">${esc(n)}</text><text x="${W - pw - 12}" y="${36 + i * 30}" text-anchor="end" fill="${c > 0 ? LIME : "#6d8a76"}" font-family="JetBrains Mono" font-size="13">+${(0.30 * c).toFixed(2)}${last2 ? "" : " ●"}</text>`; }); return g + `<svg width="${W - pw}" height="${H}" style="position:absolute;left:${pw}px;top:0"><text x="12" y="16" fill="#6d8a76" font-size="11" font-family="JetBrains Mono">XG CHAIN · ● = BUILDUP TOO</text>${t}</svg>`; }, 7000, 30); } });

  term({ id: "xt", name: "Expected Threat (xT)", tag: "model", data: ["l5"], train: "l5-2",
    def: "The probability that possession in a pitch zone leads to a goal soon, learned with a Markov model. A pass or carry is worth xT(end) − xT(start).",
    formula: "xT(z) = s(z)·g(z) + m(z)·Σ T(z→z′)·xT(z′)",
    example: "The six-yard box is worth 0.26, the edge of the area ~0.07, your own box 0.004. Payet led the 2015/16 Premier League in xT per 90 (0.51).",
    why: "It credits ball progression, not just the last pass.",
    pitfall: "Defensive actions get zero credit, and only location matters, not pressure or context.",
    viz: (el, D) => { const d = D.l5, X = M.xt(d); const cache = {}; return anim(el, (W, H, p) => { const it = Math.min(d.iterations, Math.floor(p * (d.iterations + 8))); const v = (cache[it] ||= X.iterate(it)); return pitch(W, H, "sb", "full", () => `<text x="16" y="${H - 16}" style="font:900 34px 'Big Shoulders Display'" fill="${LIME}">iteration ${it}</text>`, (P) => DH().grid(P, v, d.nx, d.ny, (x) => DH().limeA(Math.sqrt(x / 0.26)))); }, 7000, 20); } });

  term({ id: "vaep", name: "VAEP", tag: "model", data: ["l5"], train: "l5-4",
    def: "Valuing Actions by Estimating Probabilities: every on-ball action is worth its change in P(score) minus its change in P(concede) within the next 10 actions.",
    formula: "VAEP = ΔP(score) − ΔP(concede)",
    example: "Argentina's 36th-minute counter: P(score) climbs from 0.5% to 25% at Mac Allister's final ball, then 97% after the shot.",
    why: "It values passes, dribbles, tackles and shots on one scale.",
    pitfall: "It credits whoever acts when danger changes, so goal kicks inflate goalkeepers.",
    viz: (el, D) => { const s = D.l5.sequence; return anim(el, (W, H, p) => { const k = Math.min(s.length, Math.floor(p * (s.length + 2))); const bw = W / s.length; let g = ""; s.forEach((a, i) => { const hh = (H - 70) * a.ps * (i < k ? 1 : 0); g += `<rect x="${i * bw + 6}" y="${H - 34 - hh}" width="${bw - 12}" height="${hh}" rx="5" fill="${i === k - 1 ? LIME : "rgba(200,255,46,.45)"}"/>` + (i < k ? `<text x="${i * bw + bw / 2}" y="${H - 40 - hh}" text-anchor="middle" class="lbl">${(a.ps * 100).toFixed(1)}%</text>` : "") + `<text x="${i * bw + bw / 2}" y="${H - 12}" text-anchor="middle" fill="#a2b8a8" font-size="11">${esc(a.player.split(" ").slice(-1)[0])}</text>`; }); return S(W, H, `<text x="0" y="16" fill="#a2b8a8" font-size="12" font-family="JetBrains Mono">P(SCORE WITHIN 10 ACTIONS) AFTER EACH ACTION</text>` + g); }, 8000, 30); } });

  term({ id: "pitchcontrol", name: "Pitch control", tag: "model", data: ["l6"], train: "l6-3",
    def: "For every location, the probability that each team would gain control of a ball played there now, from positions, velocities, reaction time and top speed (Spearman, 2018).",
    formula: "time-to-intercept = reaction + |target − (pos + vel·reaction)| / vmax\ncontrol builds at rate λ once a player has (probably) arrived",
    example: "Live on the stage: the home side's attack seconds before their first goal in Metrica game 2. Blue = home control, coral = away.",
    why: "It turns tracking data into space: who owns it, who creates it, who concedes it.",
    pitfall: "Parameters (reaction 0.7 s, 5 m/s) are averages; real players differ.",
    viz: (el, D) => { const F = DH().clip(D); return anim(el, (W, H, p) => { const f = F[Math.floor(p * (F.length - 1))]; const s = M.control(f.pl, f.ball, "pc", M.PC, 36, 23); return pitch(W, H, "tr", "full", (P) => DH().trackMarks(P, f, { vel: true }), (P) => DH().surfRects(P, s, 36, 23, DH().pcCol)); }, 14500, 10); } });

  term({ id: "spacevalue", name: "Space value (EPV-style)", tag: "model", data: ["l6"], train: "l6-4",
    def: "Pitch control weighted by how dangerous each location is (here: xT). It measures the valuable space the attacking team owns, frame by frame.",
    formula: "space value = Σ PC(r) · xT(r) / cells",
    example: "In the clip, the attackers' valuable space spikes as the cross is played into the box.",
    why: "It's the core idea behind expected possession value (EPV) models used by top clubs.",
    pitfall: "xT is a crude value surface; full EPV models use the whole game state.",
    viz: (el, D) => { const F = DH().clip(D), d = D.l6, xv = DH().xtOnTrack(d.xt_grid); const nx = 36, ny = 23, val = []; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) val.push(xv(((i + 0.5) / nx) * 106, ((j + 0.5) / ny) * 68)); return anim(el, (W, H, p) => { const f = F[Math.floor(p * (F.length - 1))]; const s = M.control(f.pl, f.ball, "pc", M.PC, nx, ny); return pitch(W, H, "tr", "full", (P) => DH().trackMarks(P, f, {}), (P) => DH().surfRects(P, s, nx, ny, (v, k) => DH().limeA(Math.sqrt(v * val[k] / 0.2)))); }, 14500, 10); } });

  term({ id: "speed", name: "High-speed running & sprints", tag: "metric", data: ["l6"], train: "l6-2",
    def: "Physical metrics from tracking: distance above 5.5 m/s (19.8 km/h) is high-speed running; above 7 m/s (25.2 km/h) for at least a second is a sprint.",
    formula: "speed = |Δposition| / Δt, smoothed (Savitzky–Golay)\nHSR > 5.5 m/s · sprint > 7 m/s for ≥ 1 s",
    example: "The fastest player in the clip passes sprint speed during the attack; across the match outfield players cover 9–12 km.",
    why: "Sports scientists use it to manage load and injury risk; recruiters to check athletic profile.",
    pitfall: "Unsmoothed positions create fake sprints.",
    viz: (el, D) => { const F = DH().clip(D); const ids = D.l6.ids; const top = ids.map((id) => ({ id, v: Math.max(...F.map((f) => { const q = f.pl.find((x) => x.id === id); return q && q.vx != null ? Math.hypot(q.vx, q.vy) : 0; })) })).sort((a, b) => b.v - a.v)[0].id; return anim(el, (W, H, p) => { const m = { l: 40, r: 16, t: 26, b: 30 }, n = Math.floor(p * F.length); const xs = K.scale(0, F.length, m.l, W - m.r), ys = K.scale(0, 9, H - m.b, m.t); let g = K.axes(W, H, m, K.scale(0, F[F.length - 1].t - F[0].t, m.l, W - m.r), ys, { yl: `${top.replace("_", " #")} speed (m/s)`, yt: [0, 3, 5.5, 7, 9], xf: (v) => v + "s" }); for (const [v, c, l] of [[5.5, GOLD, "HSR"], [7, CORAL, "sprint"]]) g += `<line x1="${m.l}" x2="${W - m.r}" y1="${ys(v)}" y2="${ys(v)}" stroke="${c}" stroke-dasharray="5 4"/><text x="${W - m.r}" y="${ys(v) - 4}" text-anchor="end" fill="${c}" font-size="11">${l}</text>`; let pth = ""; F.slice(0, n).forEach((f, i) => { const q = f.pl.find((x) => x.id === top); if (q && q.vx != null) pth += (pth ? "L" : "M") + xs(i) + " " + ys(Math.min(9, Math.hypot(q.vx, q.vy))); }); return S(W, H, g + `<path d="${pth}" fill="none" stroke="${LIME}" stroke-width="3"/>`); }, 7000, 30); } });

  term({ id: "possession", name: "Possession %", tag: "metric", data: ["l1"], train: "l2-3",
    def: "The share of the ball a team had. Public data usually approximates it with the share of passes; providers with clocks use time.",
    formula: "possession ≈ team passes ÷ all passes",
    example: "World Cup final: Argentina 693 passes, France 570 → 55% vs 45%. Spain averaged 75% at the tournament and went out in the last 16.",
    why: "The headline style metric, and the context for almost every other team stat.",
    pitfall: "Possession isn't dominance: compare with field tilt and xG.",
    viz: (el, D) => { const ps = final(D).filter((e) => e.type === "Pass"); return anim(el, (W, H, p) => { const n = Math.floor(ps.length * seg(p, 0, 0.75)), a = ps.slice(0, n).filter((e) => e.team === 0).length, b = n - a, wa = (W - 20) * a / Math.max(1, n); return S(W, H, `<text x="10" y="${H * 0.3}" style="font:900 ${Math.min(90, H * 0.28)}px 'Big Shoulders Display'" fill="#7cc0f5">${a}</text><text x="${W - 10}" y="${H * 0.3}" text-anchor="end" style="font:900 ${Math.min(90, H * 0.28)}px 'Big Shoulders Display'" fill="#ff8e66">${b}</text><text x="10" y="${H * 0.3 + 24}" fill="#a2b8a8" font-size="13">Argentina passes</text><text x="${W - 10}" y="${H * 0.3 + 24}" text-anchor="end" fill="#a2b8a8" font-size="13">France passes</text><rect x="10" y="${H * 0.55}" width="${wa}" height="44" rx="8" fill="${BLUE}"/><rect x="${10 + wa}" y="${H * 0.55}" width="${W - 20 - wa}" height="44" rx="8" fill="${CORAL}"/><text x="20" y="${H * 0.55 + 30}" style="font:900 26px 'Big Shoulders Display'" fill="${CHALK}">${Math.round(100 * a / Math.max(1, n))}%</text><text x="${W - 20}" y="${H * 0.55 + 30}" text-anchor="end" style="font:900 26px 'Big Shoulders Display'" fill="${CHALK}">${Math.round(100 * b / Math.max(1, n))}%</text>`); }, 6000, 30); } });

  // ================================================================== STATISTICS
  const ST = [];
  const stat = (o) => ST.push({ sec: "stats", ...o });

  stat({ id: "calibration", name: "Probability & calibration", tag: "core", data: ["shots"], train: "l4-4",
    def: "A probability model is calibrated when its predictions match reality on average: of all shots given 0.20 xG, about 20% should go in.",
    formula: "bin predictions → compare mean predicted vs observed rate per bin",
    example: "8,061 real shots binned by StatsBomb xG: each bin's goal rate sits close to its predicted value. Our model is equally calibrated (ECE 0.007).",
    why: "Clubs act on probabilities. A miscalibrated model gives confident wrong numbers.",
    pitfall: "AUC can be high while calibration is poor. Check both.",
    viz: (el, D) => { const R = DH().shotsRows(D); const bins = Array.from({ length: 8 }, () => ({ n: 0, g: 0, p: 0 })); const edge = [0, 0.03, 0.06, 0.1, 0.15, 0.25, 0.4, 0.6, 1]; R.forEach((r) => { const b = edge.findIndex((e, i) => r.sb >= e && r.sb < edge[i + 1]); if (b >= 0 && b < 8) { bins[b].n++; bins[b].g += r.goal; bins[b].p += r.sb; } }); return anim(el, (W, H, p) => { const m = { l: 44, r: 14, t: 28, b: 40 }, bw = (W - m.l - m.r) / 8; const ys = K.scale(0, 0.8, H - m.b, m.t); let g = K.axes(W, H, m, K.scale(0, 8, m.l, W - m.r), ys, { yl: "goal rate", yf: (v) => Math.round(v * 100) + "%", xt: [] }); bins.forEach((b, i) => { const t = seg(p, i * 0.06, i * 0.06 + 0.4), obs = b.g / b.n, pred = b.p / b.n, x = m.l + i * bw; g += `<rect x="${x + 6}" y="${ys(pred)}" width="${bw / 2 - 8}" height="${ys(0) - ys(pred)}" rx="3" fill="rgba(238,244,234,.3)"/><rect x="${x + bw / 2}" y="${ys(obs * t)}" width="${bw / 2 - 8}" height="${ys(0) - ys(obs * t)}" rx="3" fill="${LIME}"/><text x="${x + bw / 2}" y="${H - m.b + 15}" text-anchor="middle" fill="#a2b8a8" font-size="10.5">${edge[i]}–${edge[i + 1]}</text><text x="${x + bw / 2}" y="${H - m.b + 28}" text-anchor="middle" fill="#6d8a76" font-size="10">n=${b.n}</text>`; }); g += `<text x="${W - m.r}" y="${m.t - 10}" text-anchor="end" fill="#a2b8a8" font-size="12">grey = predicted · lime = observed</text>`; return S(W, H, g); }, 6000, 30); } });

  stat({ id: "logistic", name: "Logistic regression", tag: "model", data: ["shots"], train: "l4-2",
    def: "A model that maps a weighted sum of features through the sigmoid to a probability between 0 and 1. Fitted by minimising log loss with gradient descent.",
    formula: "P(goal) = 1 / (1 + e^−(β₀ + β₁·x))\nupdate: β ← β − η · ∂logloss/∂β",
    example: "Live: gradient descent fitting P(goal) from distance on the 8,061 real shots. The curve starts flat and bends to the data; the loss falls.",
    why: "The baseline of almost every probability model in football: xG, win probability, pass success.",
    pitfall: "Features need scaling for gradient descent; the relationship must be roughly monotonic in the link.",
    viz: (el, D) => { const R = DH().shotsRows(D).filter((r) => r.x >= 60); const X = R.map((r) => M.dist(r.x, r.y)), Y = R.map((r) => r.goal); const mu = M.mean(X), sd = M.std(X); const Z = X.map((x) => (x - mu) / sd); let b0 = 0, b1 = 0; const traj = []; for (let it = 0; it < 120; it++) { let g0 = 0, g1 = 0, ll = 0; for (let i = 0; i < Z.length; i++) { const pp = 1 / (1 + Math.exp(-(b0 + b1 * Z[i]))); g0 += pp - Y[i]; g1 += (pp - Y[i]) * Z[i]; ll -= Y[i] ? Math.log(pp) : Math.log(1 - pp); } traj.push([b0, b1, ll / Z.length]); b0 -= 1.5 * g0 / Z.length; b1 -= 1.5 * g1 / Z.length; } const bins = []; for (let d = 0; d < 40; d += 3) { const s = R.filter((r, i) => X[i] >= d && X[i] < d + 3); if (s.length > 20) bins.push([d + 1.5, s.reduce((a, r) => a + r.goal, 0) / s.length]); } return anim(el, (W, H, p) => { const k = Math.min(traj.length - 1, Math.floor(seg(p, 0, 0.85) * traj.length)); const [c0, c1, ll] = traj[k]; const m = { l: 44, r: 14, t: 28, b: 34 }; const xs = K.scale(0, 40, m.l, W - m.r), ys = K.scale(0, 0.7, H - m.b, m.t); let g = K.axes(W, H, m, xs, ys, { xl: "distance to goal (yd)", yl: "P(goal)", yf: (v) => Math.round(v * 100) + "%" }); bins.forEach(([d, r]) => { g += `<circle cx="${xs(d)}" cy="${ys(r)}" r="5" fill="rgba(238,244,234,.5)"/>`; }); let pth = ""; for (let d = 1; d <= 40; d += 0.5) pth += (pth ? "L" : "M") + xs(d) + " " + ys(1 / (1 + Math.exp(-(c0 + c1 * (d - mu) / sd)))); g += `<path d="${pth}" fill="none" stroke="${LIME}" stroke-width="3"/><text x="${W - m.r}" y="${m.t + 4}" text-anchor="end" style="font:900 26px 'Big Shoulders Display'" fill="${LIME}">step ${k + 1} · log loss ${ll.toFixed(4)}</text>`; return S(W, H, g); }, 7000, 30); } });

  stat({ id: "logloss", name: "Log loss & Brier score", tag: "metric", data: ["l4"], train: "l4-4",
    def: "Proper scoring rules for probabilities. Log loss punishes confident mistakes hard; Brier is the mean squared error of probabilities. Lower is better for both.",
    formula: "log loss = −mean[y·ln p + (1−y)·ln(1−p)]\nBrier = mean[(p − y)²]",
    example: "A shot given 0.05 xG that goes in costs −ln(0.05) = 3.0; a 0.05 miss costs only 0.05. Our xG: 0.2567 log loss, 0.0721 Brier; StatsBomb's: 0.2525 and 0.0705.",
    why: "They're how you compare models fairly, including against a commercial benchmark.",
    pitfall: "Accuracy is useless for rare events: predicting 'no goal' every time is 90% accurate.",
    viz: (el, D) => anim(el, (W, H, p) => { const q = 0.02 + 0.96 * (0.5 - 0.5 * Math.cos(p * 2 * Math.PI)); const m = { l: 44, r: 14, t: 28, b: 34 }; const xs = K.scale(0, 1, m.l, W - m.r), ys = K.scale(0, 4, H - m.b, m.t); let g = K.axes(W, H, m, xs, ys, { xl: "predicted probability p", yl: "penalty" }); let a = "", b = ""; for (let x = 0.01; x <= 0.99; x += 0.01) { a += (a ? "L" : "M") + xs(x) + " " + ys(Math.min(4, -Math.log(x))); b += (b ? "L" : "M") + xs(x) + " " + ys(Math.min(4, -Math.log(1 - x))); } g += `<path d="${a}" fill="none" stroke="${LIME}" stroke-width="3"/><path d="${b}" fill="none" stroke="${CORAL}" stroke-width="3"/><line x1="${xs(q)}" x2="${xs(q)}" y1="${m.t}" y2="${H - m.b}" stroke="${CHALK}" stroke-opacity=".5"/><circle cx="${xs(q)}" cy="${ys(Math.min(4, -Math.log(q)))}" r="6" fill="${LIME}"/><circle cx="${xs(q)}" cy="${ys(Math.min(4, -Math.log(1 - q)))}" r="6" fill="${CORAL}"/><text x="${W - m.r}" y="${m.t + 6}" text-anchor="end" style="font:900 24px 'Big Shoulders Display'" fill="${CHALK}">p = ${q.toFixed(2)} · goal ${(-Math.log(q)).toFixed(2)} · miss ${(-Math.log(1 - q)).toFixed(2)}</text><text x="${m.l + 8}" y="${m.t + 30}" fill="${LIME}" font-size="12">if it's a goal: −ln p</text><text x="${m.l + 8}" y="${m.t + 48}" fill="${CORAL}" font-size="12">if it's a miss: −ln(1−p)</text>`; return S(W, H, g); }, 8000, 40) });

  stat({ id: "groupcv", name: "Grouped cross-validation", tag: "validation", data: [], train: "l4-4",
    def: "Split data into folds, train on all but one, test on the held-out fold, repeat. Group the folds by match so no match appears in both training and testing.",
    formula: "GroupKFold(n_splits=5).split(X, groups=match_id)",
    example: "Shots from the same match share keeper, weather and score state. A random split leaks that context and flatters the model.",
    why: "It's how you give an honest estimate of performance on matches you've never seen.",
    pitfall: "Random splits on grouped data overstate performance, sometimes dramatically.",
    viz: (el) => anim(el, (W, H, p, ms) => { const mode = Math.floor(ms / 6000) % 2, fold = Math.floor((ms % 6000) / 1200); let s = 11; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647); const rows = 18, rh = (H - 40) / rows; let g = `<text x="0" y="16" fill="${mode ? CORAL : LIME}" font-size="13" font-family="JetBrains Mono">${mode ? "RANDOM SPLIT · matches leak into both sets" : "GROUPED BY MATCH · fold " + (fold + 1) + " of 5"}</text>`; let leaks = 0; for (let i = 0; i < rows; i++) { const n = 12 + Math.floor(rnd() * 10); let te = 0, tr = 0; for (let j = 0; j < n; j++) { const f = Math.floor(rnd() * 5); const test = mode ? f === fold : i % 5 === fold; test ? te++ : tr++; g += `<rect x="${j * ((W - 60) / 22)}" y="${30 + i * rh}" width="${(W - 60) / 22 - 3}" height="${rh - 4}" rx="2" fill="${test ? LIME : "rgba(238,244,234,.22)"}"/>`; } if (te && tr) { leaks++; g += `<text x="${W - 4}" y="${30 + i * rh + rh - 6}" text-anchor="end" fill="${CORAL}" font-size="11">leak</text>`; } } return S(W, H, g); }, 12000, 10) });

  stat({ id: "regression", name: "Sample size & regression to the mean", tag: "core", data: ["shots"], train: "l4-6",
    def: "With small samples, extreme results are mostly luck, and they drift back towards average when you collect more data.",
    formula: "spread of (goals − xG) per shot ∝ 1 / √(shots)",
    example: "Simulated on real shot xG values: 60 players with identical, average finishing skill. After 20 shots some look like elite finishers; after 200 the spread collapses. In our real data, split-half reliability is 0.01.",
    why: "It's the single most common analytical mistake in football media, and in recruitment.",
    pitfall: "Celebrating (or selling) a player after a hot or cold streak.",
    viz: (el, D) => { const R = DH().shotsRows(D).map((r) => r.sb); let s = 5; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647); return anim(el, (W, H, p) => { const N = Math.round(10 + 190 * (0.5 - 0.5 * Math.cos(p * 2 * Math.PI))); s = 5; const res = []; for (let k = 0; k < 60; k++) { let g = 0, x = 0; for (let i = 0; i < N; i++) { const v = R[Math.floor(rnd() * R.length)]; x += v; if (rnd() < v) g++; } res.push((g - x) / N); } const m = { l: 30, r: 14, t: 34, b: 34 }; const xs = K.scale(-0.2, 0.2, m.l, W - m.r); let g = K.axes(W, H, m, xs, K.scale(0, 1, H - m.b, m.t), { xl: "(goals − xG) per shot", yt: [], xf: (v) => (v > 0 ? "+" : "") + v.toFixed(2) }); g += `<line x1="${xs(0)}" x2="${xs(0)}" y1="${m.t}" y2="${H - m.b}" stroke="rgba(238,244,234,.4)"/>`; const best = Math.max(...res); res.forEach((v, i) => { g += `<circle cx="${xs(Math.max(-0.2, Math.min(0.2, v)))}" cy="${m.t + 10 + (i % 15) * ((H - m.t - m.b - 20) / 15)}" r="6" fill="${v === best ? LIME : "rgba(238,244,234,.5)"}"/>`; }); g += `<text x="${W - m.r}" y="${m.t - 10}" text-anchor="end" style="font:900 26px 'Big Shoulders Display'" fill="${LIME}">${N} shots each · every player is average</text>`; return S(W, H, g); }, 9000, 8); } });

  stat({ id: "shrinkage", name: "Bayesian shrinkage", tag: "model", data: ["l4"], train: "l4-6",
    def: "Combine a prior (what's typical) with a player's data. Small samples are pulled towards the prior; large samples keep more of their own signal.",
    formula: "goals ~ Poisson(θ·xG), θ ~ Gamma(a, b)\nposterior mean = (a + goals) / (b + xG)",
    example: "Rashford, 8 goals from 3.2 xG: raw 2.51×, posterior 1.17× with a 90% interval of 0.93–1.43.",
    why: "It's how professional models avoid over-reacting to streaks.",
    pitfall: "The prior is a choice; state it and test how sensitive your conclusion is.",
    viz: (el, D) => { const mean = D.l4.league_mean; return anim(el, (W, H, p) => { const G = 8 * seg(p, 0, 0.8), X = 3.2 * seg(p, 0, 0.8) + 1e-6; const post = M.posterior(G, X, mean, 0.15); const m = { l: 40, r: 14, t: 28, b: 34 }, xs = K.scale(0, 3, m.l, W - m.r), ys = K.scale(0, 3.6, H - m.b, m.t); let g = K.axes(W, H, m, xs, ys, { xl: "finishing multiplier θ", yt: [] }); let a = "", b = ""; for (let x = 0.02; x <= 3; x += 0.01) { a += (a ? "L" : "M") + xs(x) + " " + ys(M.gammaPdf(x, post.a, post.b)); b += (b ? "L" : "M") + xs(x) + " " + ys(M.gammaPdf(x, post.a0, post.b0)); } g += `<path d="${b}" fill="none" stroke="rgba(238,244,234,.35)" stroke-dasharray="5 4"/><path d="${a}" fill="none" stroke="${LIME}" stroke-width="3"/><line x1="${xs(2.51)}" x2="${xs(2.51)}" y1="${m.t}" y2="${H - m.b}" stroke="${CORAL}" stroke-width="2"/><text x="${W - m.r}" y="${m.t + 8}" text-anchor="end" style="font:900 26px 'Big Shoulders Display'" fill="${LIME}">${G.toFixed(0)} G / ${X.toFixed(1)} xG → ${post.mean.toFixed(2)}×</text>`; return S(W, H, g); }, 6000, 40); } });

  stat({ id: "zscore", name: "z-scores & percentiles", tag: "core", data: ["l3"], train: "l3-4",
    def: "A z-score says how many standard deviations a value is from the group mean; a percentile says what share of the group is below it. Both put different metrics on one scale.",
    formula: "z = (x − mean) / sd\npercentile = rank within group ÷ group size × 100",
    example: "Expected assists per 90 among 100 tournament wingers: Lamine Yamal 0.37 → z ≈ +2.3, 98th percentile.",
    why: "Radars, similarity search and composite ratings all need comparable scales.",
    pitfall: "Compare within the same position group, or a centre-back's numbers look tiny.",
    viz: (el, D) => { const P = DH().l3players(D).filter((x) => x.pos === "W"); const v = P.map((x) => x.xa), mu = M.mean(v), sd = M.std(v); const show = ["Lamine Yamal", "Jamal Musiala", "Ousmane Dembélé", "Nico Williams", "Vinícius Júnior", "Bukayo Saka"].map((n) => P.find((x) => x.name === n)).filter(Boolean); return anim(el, (W, H, p, ms) => { const pl = show[Math.floor(ms / 2500) % show.length]; const m = { l: 30, r: 14, t: 34, b: 36 }; const mx = Math.max(...v); const xs = K.scale(0, mx * 1.05, m.l, W - m.r); const nb = 16, bins = new Array(nb).fill(0); v.forEach((x) => bins[Math.min(nb - 1, Math.floor(x / (mx * 1.05) * nb))]++); const ys = K.scale(0, Math.max(...bins), H - m.b, m.t); let g = K.axes(W, H, m, xs, ys, { xl: "xA per 90 · 100 wingers", yt: [] }); bins.forEach((c, i) => { const x0 = xs(i * mx * 1.05 / nb), x1 = xs((i + 1) * mx * 1.05 / nb); g += `<rect x="${x0 + 1}" y="${ys(c)}" width="${x1 - x0 - 2}" height="${ys(0) - ys(c)}" rx="2" fill="rgba(238,244,234,.3)"/>`; }); const z = (pl.xa - mu) / sd, pc = M.pctRank(v, pl.xa); g += `<line x1="${xs(pl.xa)}" x2="${xs(pl.xa)}" y1="${m.t}" y2="${H - m.b}" stroke="${LIME}" stroke-width="3"/><text x="${W - m.r}" y="${m.t - 8}" text-anchor="end" style="font:900 24px 'Big Shoulders Display'" fill="${LIME}">${esc(pl.name)} · ${pl.xa.toFixed(2)} · z ${z >= 0 ? "+" : ""}${z.toFixed(1)} · ${Math.round(pc)}th pct</text>`; return S(W, H, g); }, 2500 * 6, 20); } });

  stat({ id: "similarity", name: "Cosine similarity", tag: "method", data: ["l3"], train: "l3-5",
    def: "Treat each player's z-scored profile as a vector; the cosine of the angle between two vectors measures how similar their shape is (1 = same direction).",
    formula: "cos θ = (a · b) / (|a| |b|)",
    example: "Two of Lamine Yamal's metrics (key passes and progressive carries, z-scored): players whose arrows point the same way have similar style, whatever their length.",
    why: "It's the engine behind 'find me the next…' searches.",
    pitfall: "Similar shape ≠ similar level. A lower-level player can point the same way.",
    viz: (el, D) => { const P = DH().l3players(D).filter((x) => x.pos === "W"); const k = P.map((x) => x.key_passes), c = P.map((x) => x.progressive_carries); const mk = M.mean(k), sk = M.std(k), mc = M.mean(c), sc = M.std(c); const z = (x) => [(x.key_passes - mk) / sk, (x.progressive_carries - mc) / sc]; const A = P.find((x) => x.name === "Lamine Yamal") || P[0]; const others = P.filter((x) => x !== A).sort((a, b) => b.minutes - a.minutes).slice(0, 8); return anim(el, (W, H, p, ms) => { const B = others[Math.floor(ms / 2500) % others.length]; const cx = W / 2, cy = H / 2 + 10, R = Math.min(W, H) / 2 - 50; const za = z(A), zb = z(B); const sc2 = R / 3.2; const cos = (za[0] * zb[0] + za[1] * zb[1]) / (Math.hypot(...za) * Math.hypot(...zb)); let g = `<line x1="${cx - R}" x2="${cx + R}" y1="${cy}" y2="${cy}" stroke="rgba(238,244,234,.2)"/><line x1="${cx}" x2="${cx}" y1="${cy - R}" y2="${cy + R}" stroke="rgba(238,244,234,.2)"/><text x="${cx + R}" y="${cy - 6}" text-anchor="end" fill="#a2b8a8" font-size="11">key passes (z)</text><text x="${cx + 6}" y="${cy - R + 10}" fill="#a2b8a8" font-size="11">prog. carries (z)</text>`; for (const [v, col, n] of [[za, LIME, A.name], [zb, CORAL, B.name]]) g += `<line x1="${cx}" y1="${cy}" x2="${cx + v[0] * sc2}" y2="${cy - v[1] * sc2}" stroke="${col}" stroke-width="3.5" marker-end="url(#ah)"/><text x="${cx + v[0] * sc2 + 8}" y="${cy - v[1] * sc2}" fill="${col}" font-size="13" font-weight="700">${esc(n)}</text>`; g += `<text x="16" y="${H - 16}" style="font:900 30px 'Big Shoulders Display'" fill="${CHALK}">cos θ = ${cos.toFixed(2)}</text>`; return S(W, H, DH().DEFS + g); }, 2500 * 8, 20); } });

  stat({ id: "clustering", name: "PCA & k-means clustering", tag: "model", data: ["l7"], train: "l7-1",
    def: "PCA squashes many correlated features into a few axes that keep the most variance. k-means groups points by repeatedly assigning them to the nearest centroid and moving the centroids.",
    formula: "k-means: assign → recompute centroids → repeat until stable\nsilhouette: how much closer a point is to its cluster than the next",
    example: "120 international teams, 10 style features, k = 3: possession sides, deep blocks, direct crossers. Silhouette ≈ 0.20: styles blend.",
    why: "It finds structure (team archetypes, player roles) without labels.",
    pitfall: "k-means always returns k clusters, even when there's no real structure. Check silhouette and use judgement.",
    viz: (el, D) => { const Sm = DH().styleModel(D); return anim(el, (W, H, p) => { const sx = Sm.sx(W), sy = Sm.sy(H); const step = Math.min(Sm.hist.length - 1, Math.floor(seg(p, 0.05, 0.85) * Sm.hist.length)); const hh = Sm.hist[step]; let g = ""; Sm.rows.forEach((r, i) => { g += `<circle cx="${sx(Sm.xy[i][0])}" cy="${sy(Sm.xy[i][1])}" r="5" fill="${[BLUE, CORAL, AQUA][hh.labels[i]]}" stroke="#06110b"/>`; }); hh.centers.forEach((c, k) => { const [x, y] = Sm.proj(c); g += `<circle cx="${sx(x)}" cy="${sy(y)}" r="15" fill="none" stroke="${[BLUE, CORAL, AQUA][k]}" stroke-width="3"/>`; }); g += `<text x="12" y="${H - 14}" style="font:900 34px 'Big Shoulders Display'" fill="${LIME}">k-means iteration ${step + 1}</text>`; return S(W, H, g); }, 6000, 20); } });

  // ================================================================== DATA SOURCES
  const DS = [];
  const src = (o) => DS.push({ sec: "data", ...o });
  src({ id: "types", name: "Event vs 360 vs tracking", tag: "overview", data: ["l5", "l4", "l6"], train: "l1-1",
    def: "Three levels of detail. Event data: what happened on the ball. 360 / freeze frames: where the visible players were at those moments. Tracking: where everyone was, all the time.",
    formula: "event ~3,500 rows/match · 360 ~3,500 frames × ~15 players · tracking ~140,000 frames × 23 objects",
    example: "The stage cycles through all three: the Di María counter as events, Messi's 108th-minute shot as a freeze frame, and a Metrica tracking clip.",
    why: "Your question decides the data type: chance quality needs events (+freeze frames); space and pressing need tracking.",
    pitfall: "Don't pay for tracking when events answer the question; don't fake off-ball analysis with events.",
    viz: (el, D) => { const s = D.l5.sequence, f = D.l4.famous.find((x) => x.label.startsWith("Messi's")) || D.l4.famous[0], F = DH().clip(D); return anim(el, (W, H, p, ms) => { const mode = Math.floor(ms / 5000) % 3, q = (ms % 5000) / 5000; const lab = ["EVENT DATA · the Di María counter", "FREEZE FRAME · Messi 108'", "TRACKING · Metrica game 2"][mode]; let body; if (mode === 0) body = pitch(W, H - 30, "sb", "full", (P) => s.slice(0, Math.ceil(q * s.length)).map((a) => DH().arrow(P, a.x, a.y, a.ex, a.ey, "#7cc0f5", 2.2, 1) + DH().dot(P, a.x, a.y, 4, BLUE)).join("")); else if (mode === 1) body = pitch(W, H - 30, "sb", "vhalf", (P) => f.frame.slice(0, Math.ceil(q * 1.5 * f.frame.length)).map((r) => DH().dot(P, r.x, r.y, 8, r.tm ? "rgba(124,192,245,.7)" : r.gk ? GOLD : CORAL, 'stroke="#06110b"')).join("") + DH().dot(P, f.x, f.y, 8, CHALK, 'stroke="#06110b" stroke-width="2"')); else body = pitch(W, H - 30, "tr", "full", (P) => DH().trackMarks(P, F[Math.floor(q * (F.length - 1))], {})); return `<div style="font:700 13px var(--mono);color:#c8ff2e;height:30px">${esc(lab)}</div>` + body; }, 15000, 13); } });
  const CAT = [
    ["StatsBomb Open Data", "Event + 360", "free (non-commercial)", "Full seasons, World Cups, Euros, women's football; 360 for recent tournaments.", "This lab's backbone (Levels 1–5).", "github.com/statsbomb/open-data"],
    ["Metrica Sports sample", "Tracking + events", "free", "3 anonymised matches at 25 fps, events synced to frames.", "Level 6: velocities, pitch control.", "github.com/metrica-sports/sample-data"],
    ["SkillCorner Open Data", "Broadcast tracking", "free (credit)", "10 A-League 2024/25 matches at 10 fps, dynamic events, EPV, body pose for 2.", "Benchmark your pitch control.", "github.com/SkillCorner/opendata"],
    ["PFF FC World Cup 2022", "Event + tracking", "free (registration)", "All 64 matches of Qatar 2022.", "Compare providers on one tournament.", "PFF FC website"],
    ["Wyscout public dataset", "Event", "CC BY 4.0", "~1,900 matches: 2017/18 top-5 leagues, WC 2018, Euro 2016.", "League-wide models.", "figshare (Pappalardo et al., 2019)"],
    ["Understat", "Shot xG", "personal use", "Top-5 leagues + Russia since 2014/15.", "Multi-season finishing studies.", "soccerdata / understat package"],
    ["FBref", "Aggregates", "personal use", "Season and match stats for many leagues.", "Quick screening.", "soccerdata (rate-limit politely)"],
    ["football-data.co.uk", "Results + odds", "free", "20+ leagues since the 1990s.", "Match-outcome and market models.", "CSV downloads"],
    ["Transfermarkt datasets", "Values + transfers", "open dataset", "Market values, transfers, appearances.", "Value-for-money recruitment.", "transfermarkt-datasets project"],
    ["ClubElo", "Ratings", "free API", "Daily Elo for European clubs.", "Strength-of-schedule adjustments.", "api.clubelo.com"],
    ["SoccerNet", "Video + labels", "NDA for video", "Broadcast video with action, tracking and calibration labels.", "Build tracking from video (CV).", "soccer-net.org"],
  ];
  src({ id: "catalogue", name: "The source catalogue", tag: "catalogue", data: [], train: "l1-1",
    def: "Eleven sources worth knowing, from the free event data this lab uses to video for computer vision.",
    formula: "start: StatsBomb + Metrica → add one source per project, only when a question needs it",
    example: "The stage lists each source's type, licence, coverage and best use. Click a row for how to load it.",
    why: "Knowing what exists (and its licence) is half of being useful on day one.",
    pitfall: "Collecting sources instead of answering questions.",
    viz: (el) => { const box = h("div", { class: "card", style: { height: "100%", overflow: "auto" } }); el.append(box); let open = -1; const paint = () => { box.innerHTML = ""; CAT.forEach((c, i) => { const r = h("button", { type: "button", class: "mv" + (open === i ? " ok" : ""), style: { width: "100%", textAlign: "left", cursor: "pointer", display: "grid", gridTemplateColumns: "minmax(0,1.4fr) minmax(0,1fr) minmax(0,1fr)", gap: "8px" } }, h("b", {}, c[0]), h("span", { class: "pill" }, c[1]), h("span", { class: "hint" }, c[2])); r.onclick = () => { open = open === i ? -1 : i; paint(); }; box.append(r); if (open === i) box.append(h("div", { class: "tip", style: { margin: "0 0 8px" } }, `${c[3]} Best for: ${c[4]} Where: ${c[5]}.`)); }); }; paint(); return { destroy() {} }; } });
  src({ id: "rates", name: "Sampling rates", tag: "tracking", data: ["l6"], train: "l6-1",
    def: "The same run recorded three ways: optical tracking (25 fps), broadcast tracking (~10 fps) and event data (only when the ball is touched).",
    formula: "positions per second: 25 vs 10 vs ~0.5",
    example: "The ball's real path in Metrica's clip, sampled at each rate. Event data sees a handful of points; tracking sees the whole curve.",
    why: "Frame rate decides what you can measure: accelerations and sprints need high rates.",
    pitfall: "Broadcast tracking extrapolates players off camera; check detection flags.",
    viz: (el, D) => { const F = DH().clip(D).filter((f) => f.ball.x != null); return anim(el, (W, H, p) => { const n = Math.floor(p * F.length); const lanes = [["25 fps optical", 1], ["10 fps broadcast", 3], ["event data", 25]]; const lh = H / 3; let g = ""; lanes.forEach(([lab, stp], i) => { const P = K.projector(W, lh - 22, "tr", "full", 4); g += `<g transform="translate(0,${i * lh + 20})">${K.pitchMarkup(P, { stripes: false })}`; for (let k = 0; k < n; k += stp) { const [x, y] = P.map(F[k].ball.x, F[k].ball.y); g += `<circle cx="${x}" cy="${y}" r="${stp > 20 ? 5 : 2.5}" fill="${stp > 20 ? GOLD : LIME}"/>`; } g += `</g><text x="6" y="${i * lh + 14}" fill="#a2b8a8" font-size="12" font-family="JetBrains Mono">${lab}</text>`; }); return S(W, H, g); }, 8000, 20); } });
  src({ id: "funnel", name: "Aggregates & the recruitment funnel", tag: "aggregates", data: [], train: "l3-5",
    def: "Clubs narrow thousands of players to a shortlist in stages, using cheaper data first and expensive data (tracking, video, live scouting) last.",
    formula: "aggregates → event metrics → tracking & video → live scouting → decision",
    example: "From 40,000 players in data-covered leagues to 5 names a sporting director will see.",
    why: "Knowing which data fits which stage is how analysts save scouts' time.",
    pitfall: "Ranking on aggregates alone: league strength and role change everything.",
    viz: (el) => anim(el, (W, H, p) => { const st = [["Players in covered leagues", 40000], ["Pass aggregate filters", 3000], ["Event-metric profile", 300], ["Tracking + video", 30], ["Live scouting", 5]]; let g = ""; const bh = (H - 30) / st.length - 10; st.forEach(([lab, n], i) => { const t = seg(p, i * 0.15, i * 0.15 + 0.3), w = (W - 40) * Math.max(0.12, Math.log10(n) / Math.log10(40000)) * t; const x = (W - w) / 2, y = 10 + i * (bh + 10); g += `<rect x="${x}" y="${y}" width="${w}" height="${bh}" rx="8" fill="${i === st.length - 1 ? LIME : `rgba(200,255,46,${0.12 + i * 0.12})`}"/><text x="${W / 2}" y="${y + bh / 2 + 6}" text-anchor="middle" style="font:800 ${Math.min(20, bh * 0.45)}px 'Big Shoulders Display'" fill="${i >= 3 ? "#06110b" : CHALK}">${t > 0.5 ? esc(lab) + " · " + n.toLocaleString() : ""}</text>`; }); return S(W, H, g); }, 6000, 30) });
  const QS = [["How did a match unfold?", [0, 1]], ["Who creates the most chances in a league?", [0, 4, 6]], ["Is a player's finishing real?", [0, 5]], ["How does a team press?", [0, 2]], ["Which runs create space?", [1, 2, 3]], ["Who should we sign for the money?", [0, 8, 6]], ["Will we win on Saturday?", [7, 9]]];
  src({ id: "which", name: "Which source for which question", tag: "decision", data: [], train: "l3-1",
    def: "Start from the question, then pick the cheapest data that answers it.",
    formula: "question → data type → source → method",
    example: "The matrix cycles through typical club questions and lights up the sources that answer them.",
    why: "It's the first thing a head of analytics asks you: what would you need to answer this?",
    pitfall: "Starting from a dataset and hunting for questions.",
    viz: (el) => anim(el, (W, H, p, ms) => { const qi = Math.floor(ms / 2500) % QS.length; const cols = CAT.map((c) => c[0].split(" ")[0]); const cw = (W - 230) / cols.length, rh = (H - 70) / QS.length; let g = ""; cols.forEach((c, j) => { g += `<text x="${230 + j * cw + cw / 2}" y="54" text-anchor="end" transform="rotate(-35 ${230 + j * cw + cw / 2} 54)" fill="#a2b8a8" font-size="11">${esc(c)}</text>`; }); QS.forEach(([q, ss], i) => { const y = 66 + i * rh, on = i === qi; g += `<text x="0" y="${y + rh / 2 + 4}" fill="${on ? LIME : "#a2b8a8"}" font-size="12.5">${esc(q)}</text>`; ss.forEach((j) => { g += `<circle cx="${230 + j * cw + cw / 2}" cy="${y + rh / 2}" r="${on ? 9 : 5}" fill="${on ? LIME : "rgba(238,244,234,.3)"}"/>`; }); }); return S(W, H, g); }, 2500 * 7, 10) });
  src({ id: "ethics", name: "Licences & ethics", tag: "rules", data: [], train: "l1-1",
    def: "Open football data is generous but conditional. Respect licences, credit providers, scrape politely and treat tracking data as personal data.",
    formula: "credit · non-commercial · cache · GDPR · careful claims",
    example: "Every chart you publish from this lab should carry 'Data: StatsBomb Open Data' (or Metrica, SkillCorner…).",
    why: "Reputation matters in a small industry; providers notice who credits them.",
    pitfall: "A paid app built on non-commercial data, or a public 'player X is bad' post from 300 minutes.",
    viz: (el) => anim(el, (W, H, p) => { const rules = ["Credit the provider on every chart", "Non-commercial means portfolio, blog, research", "Cache downloads: hit each server once", "Tracking data is personal data (GDPR)", "Be careful with claims about individuals"]; let g = ""; rules.forEach((r, i) => { const t = seg(p, i * 0.12, i * 0.12 + 0.2), y = 20 + i * ((H - 40) / 5); g += `<circle cx="22" cy="${y + 14}" r="13" fill="${t > 0.5 ? LIME : "rgba(238,244,234,.12)"}"/><text x="22" y="${y + 19}" text-anchor="middle" font-weight="700" fill="#06110b">${t > 0.5 ? "✓" : ""}</text><text x="48" y="${y + 20}" style="font:800 ${Math.min(22, H / 16)}px 'Big Shoulders Display'" fill="${CHALK}" opacity="${0.3 + 0.7 * t}">${esc(r)}</text>`; }); return S(W, H, g); }, 6000, 30) });

  // ================================================================== CAREER
  const CR = [];
  const car = (o) => CR.push({ sec: "career", ...o });
  const SKILLS = ["Python", "SQL & data eng.", "Stats & ML", "Football knowledge", "Communication", "Product & strategy"];
  const ROLES = [
    ["Performance analyst", [2, 1, 1, 5, 5, 2], "Tags video, prepares match reports, sits with the coaching staff."],
    ["Data analyst", [4, 4, 3, 4, 4, 2], "Builds reports and dashboards, answers the daily questions."],
    ["Data scientist", [5, 3, 5, 3, 3, 2], "Builds models: xG, possession value, physical risk, player valuation."],
    ["Data engineer", [5, 5, 2, 2, 2, 2], "Ingests provider feeds, owns the warehouse and pipelines."],
    ["Recruitment analyst", [3, 3, 3, 5, 4, 3], "Screens leagues, builds shortlists, writes scouting reports."],
    ["Head of data / analytics lead", [3, 3, 3, 4, 5, 5], "Sets the roadmap, earns the coaches' trust, decides what to build."],
  ];
  car({ id: "roles", name: "Roles in football analytics", tag: "map", data: [], train: "l1-1",
    def: "Six roles you'll see at clubs, federations, data providers and media, and what each one demands.",
    formula: "skills scale: 1 (helpful) to 5 (core)",
    example: "The stage cycles the roles. Your profile (AI programme management, evaluation, BI tools, stakeholder work) maps strongly onto analytics lead and recruitment-analyst work once the Python and modelling gap is closed.",
    why: "Aim at a role, not 'football analytics' in general.",
    pitfall: "Applying to data-scientist roles with a dashboard portfolio, or the reverse.",
    viz: (el) => anim(el, (W, H, p, ms) => { const r = ROLES[Math.floor(ms / 3500) % ROLES.length], q = seg((ms % 3500) / 3500, 0, 0.4); let g = `<text x="0" y="34" style="font:900 34px 'Big Shoulders Display'" fill="${LIME}">${esc(r[0]).toUpperCase()}</text><text x="0" y="58" fill="#a2b8a8" font-size="13.5">${esc(r[2])}</text>`; const bh = Math.min(28, (H - 90) / SKILLS.length - 8); SKILLS.forEach((s, i) => { const y = 76 + i * (bh + 8), w = (W - 200) * r[1][i] / 5 * q; g += `<text x="0" y="${y + bh / 2 + 4}" fill="${CHALK}" font-size="13">${esc(s)}</text><rect x="170" y="${y}" width="${W - 200}" height="${bh}" rx="4" fill="rgba(238,244,234,.06)"/><rect x="170" y="${y}" width="${w}" height="${bh}" rx="4" fill="${LIME}"/>`; }); return S(W, H, g); }, 3500 * 6, 30) });
  car({ id: "skills", name: "Your skills map", tag: "you", data: [], train: "l1-1",
    def: "Rate yourself 1–5 on the six skills and pick a target role. The gap bars tell you where to spend the next three months. Your answers are saved privately.",
    formula: "gap = target level − your level (only positive gaps shown)",
    example: "A starting estimate from your background is pre-filled: strong communication and product/strategy, solid SQL/BI, Python and modelling to build. Adjust it honestly.",
    why: "Deliberate practice beats random tutorials.",
    pitfall: "Rating yourself on what you've read about, not what you've built.",
    viz: (el, D, APP) => {
      const st = APP.st.skills || { me: [2, 3, 2, 3, 5, 5], role: 5 };
      const card = h("div", { class: "card", style: { height: "100%", overflow: "auto" } });
      el.append(card);
      const paint = () => {
        card.innerHTML = "";
        const roleSel = K.select({ label: "Target role", options: ROLES.map((r, i) => [String(i), r[0]]), value: String(st.role), onChange: (v) => { st.role = +v; APP.saveSkills({ ...st }); paint(); } });
        card.append(roleSel);
        const target = ROLES[st.role][1];
        SKILLS.forEach((s, i) => {
          const gap = Math.max(0, target[i] - st.me[i]);
          const sl = K.slider({ label: s, min: 1, max: 5, value: st.me[i], onInput: (v) => { st.me[i] = v; APP.saveSkills({ ...st }); paint2(); } });
          const bar = h("div", { class: "bt", style: { height: "10px", margin: "2px 0 10px" } }, h("i", { style: { width: (st.me[i] / 5) * 100 + "%", background: "#a2b8a8" } }));
          card.append(h("div", { style: { marginTop: "8px" } }, sl), bar, h("div", { class: "hint", "data-gap": i }, gap ? `gap ${gap} to ${ROLES[st.role][0]}` : "on target ✓"));
        });
        paint2();
      };
      const NEXT = { 0: "Training Levels 1–3 + the workshops (pandas every day)", 1: "Level 3: warehouse + SQL console; then dbt-duckdb", 2: "Levels 4–5 and the Statistics toolkit", 3: "Watch 2 matches a week with the data open; Learn → Terms", 4: "Publish one portfolio piece a month", 5: "Career → 12-month plan; the analyst-copilot capstone" };
      const paint2 = () => {
        const target = ROLES[st.role][1];
        card.querySelectorAll("[data-gap]").forEach((n) => { const i = +n.dataset.gap, gap = Math.max(0, target[i] - st.me[i]); n.textContent = gap ? `gap ${gap} to ${ROLES[st.role][0]}` : "on target ✓"; n.style.color = gap ? "#ff8e66" : "#c8ff2e"; });
        const gaps = SKILLS.map((s, i) => [target[i] - st.me[i], i]).filter(([g]) => g > 0).sort((a, b) => b[0] - a[0]).slice(0, 3);
        card.querySelectorAll(".plan").forEach((n) => n.remove());
        card.append(h("div", { class: "tip plan" }, gaps.length ? "Your next three moves: " + gaps.map(([, i]) => `${SKILLS[i]}: ${NEXT[i]}`).join(" · ") : "You're on target for this role. Pick a capstone and publish it."));
      };
      paint();
      return { destroy() {} };
    } });
  car({ id: "plan", name: "Your 12-month plan", tag: "plan", data: [], train: "l1-1",
    def: "Four quarters, each with a gate you must pass before moving on. About five hours a week.",
    formula: "Q1 L1–3 · Q2 L4–5 + pipelines · Q3 L6 + one new source · Q4 frontier capstone + copilot",
    example: "Gates: Q1 someone outside your circle finds your shortlist note useful; Q2 your xG calibration curve sits on the diagonal; Q3 you load a new provider in a day; Q4 a practitioner asks how you built it.",
    why: "Gates keep you honest; dates alone don't.",
    pitfall: "Spending month 3 still configuring tools.",
    viz: (el) => anim(el, (W, H, p) => { const Q = [["Q1", "Levels 1–3", "Match report + shortlist note"], ["Q2", "Levels 4–5", "xG write-up · Leicester value post"], ["Q3", "Level 6 + SkillCorner", "Pitch-control explainer"], ["Q4", "Level 7 capstone", "Analyst copilot with evals"]]; const cw = (W - 20) / 4; let g = `<line x1="10" x2="${10 + (W - 20) * seg(p, 0, 0.85)}" y1="60" y2="60" stroke="${LIME}" stroke-width="6" stroke-linecap="round"/>`; Q.forEach(([q, a, b], i) => { const on = seg(p, 0, 0.85) * 4 > i; const x = 10 + i * cw; g += `<circle cx="${x + 14}" cy="60" r="12" fill="${on ? LIME : "#0d2a1b"}" stroke="${LIME}"/><text x="${x}" y="30" style="font:900 28px 'Saira Stencil One'" fill="${on ? LIME : "#6d8a76"}">${q}</text><text x="${x}" y="100" style="font:800 20px 'Big Shoulders Display'" fill="${CHALK}">${esc(a).toUpperCase()}</text><text x="${x}" y="122" fill="#a2b8a8" font-size="12.5">${esc(b)}</text>`; }); return S(W, H, g); }, 7000, 30) });
  car({ id: "portfolio", name: "Portfolio pieces", tag: "output", data: [], train: "l1-5",
    def: "Five public pieces in a year beat any certificate. One question, one chart, one caveat, code linked, data credited.",
    formula: "1 match report · 2 recruitment shortlist · 3 xG write-up · 4 player-value deep dive · 5 tracking explainer",
    example: "Every piece maps to something you've already built here: the xG race (1), the shortlist workshop (2), your own xG model (3), the VAEP leaderboard (4), pitch control in motion (5).",
    why: "Hiring managers read work, not CVs.",
    pitfall: "Ten half-finished notebooks on GitHub and no published conclusion.",
    viz: (el) => anim(el, (W, H, p, ms) => { const P = [["Match report", "Did the 3–3 reflect the chances?", "l1-5"], ["Shortlist", "A ball-progressing centre-back for €8m", "l3-5"], ["xG write-up", "What freeze frames add to xG", "l4-4"], ["Player value", "Leicester 2015/16: who mattered most?", "l5-5"], ["Tracking", "Pitch control on one goal", "l6-3"]]; const i = Math.floor(ms / 2800) % P.length, q = seg((ms % 2800) / 2800, 0, 0.3); const w = Math.min(W - 40, 520), x = (W - w) / 2, y = 20; let g = `<rect x="${x}" y="${y}" width="${w}" height="${H - 40}" rx="16" fill="#0d2a1b" stroke="${LIME}" stroke-opacity="${q}"/><text x="${x + 20}" y="${y + 34}" fill="${LIME}" font-size="12" font-family="JetBrains Mono">PIECE ${i + 1} OF 5 · ${esc(P[i][0]).toUpperCase()}</text><text x="${x + 20}" y="${y + 74}" style="font:900 30px 'Big Shoulders Display'" fill="${CHALK}">${esc(P[i][1])}</text>`; for (let k = 0; k < 6; k++) g += `<rect x="${x + 20 + k * (w - 40) / 6}" y="${y + H - 40 - 60 - 30 * Math.abs(Math.sin(k + i))}" width="${(w - 40) / 6 - 8}" height="${30 * Math.abs(Math.sin(k + i)) + 20}" rx="4" fill="rgba(200,255,46,${0.25 + 0.1 * k})"/>`; g += `<text x="${x + 20}" y="${y + H - 54}" fill="#a2b8a8" font-size="12">one chart · one claim · one caveat · "Data: StatsBomb Open Data"</text>`; return S(W, H, g); }, 2800 * 5, 30) });
  car({ id: "community", name: "Where the community lives", tag: "network", data: [], train: "l1-1",
    def: "Conferences, open-source projects and communities where practitioners share work, and where you get noticed.",
    formula: "watch talks · contribute one PR · publish monthly · go to one event",
    example: "MIT Sloan Sports Analytics Conference, the StatsBomb Conference, the Stats Perform Pro Forum (formerly OptaPro), ECML-PKDD's MLSA workshop; open source: mplsoccer, kloppy, socceraction; the PySport community and Friends of Tracking material.",
    why: "Most hires in football analytics come through people who've seen your work.",
    pitfall: "Lurking. Ask one good question in public each month.",
    viz: (el) => anim(el, (W, H, p) => { const N = [["Conferences", "Sloan · StatsBomb · Stats Perform Pro Forum · MLSA"], ["Open source", "mplsoccer · kloppy · socceraction"], ["Communities", "PySport · Friends of Tracking"], ["Publishing", "LinkedIn · a blog · GitHub Pages"]]; const cx = W / 2, cy = H / 2, R = Math.min(W, H) / 2 - 70; let g = `<circle cx="${cx}" cy="${cy}" r="38" fill="${LIME}"/><text x="${cx}" y="${cy + 6}" text-anchor="middle" style="font:900 20px 'Big Shoulders Display'" fill="#06110b">YOU</text>`; N.forEach(([a, b], i) => { const ang = -Math.PI / 2 + i * Math.PI / 2 + p * Math.PI * 2 * 0.15, x = cx + Math.cos(ang) * R, y = cy + Math.sin(ang) * R; g += `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="rgba(200,255,46,.35)" stroke-width="2"/><circle cx="${x}" cy="${y}" r="30" fill="#0d2a1b" stroke="${LIME}"/><text x="${x}" y="${y + 5}" text-anchor="middle" style="font:800 13px 'Big Shoulders Display'" fill="${CHALK}">${esc(a).toUpperCase()}</text><text x="${x}" y="${y + 48}" text-anchor="middle" fill="#a2b8a8" font-size="11">${esc(b)}</text>`; }); return S(W, H, g); }, 12000, 30) });
  const IQ = [
    ["Explain xG to a coach in one sentence.", "It's the chance a shot like that goes in, based on thousands of similar shots: 0.3 means three in ten."],
    ["Our striker is +5 goals over xG. Sign a new one?", "Check the sample (shots), split-half reliability (≈0.01 over a season), and shrink towards average before deciding."],
    ["How would you validate an xG model?", "Grouped cross-validation by match, log loss and Brier, a calibration curve, and a benchmark like StatsBomb's xG."],
    ["What can't event data tell you?", "Off-ball work: runs, positioning, pressing shape and space. That needs tracking data."],
    ["Build a shortlist for a ball-playing CB.", "Define the role in 5–8 per-90 metrics, compare within CBs with minutes filters, rank by a weighted z-score, then video."],
    ["A model says our keeper is a top-10 player. Reaction?", "Find the mechanism: in VAEP, goal kicks after missed shots inflate keepers. Read leaderboards critically."],
    ["How do you get coaches to use your work?", "Answer their question, one chart, their language, fast turnaround, and always show the video clip next to the number."],
    ["Where would you use an LLM in a club?", "Grounded drafting (scouting reports from verified data, with a number check), a SQL copilot with evals; never as a source of facts."],
  ];
  car({ id: "interview", name: "Interview prep", tag: "practice", data: [], train: "l1-1",
    def: "Eight questions you're likely to get, with the shape of a strong answer. Each one draws on something you've done in this lab.",
    formula: "answer = definition + real number + caveat + what you'd do next",
    example: "Click a card to reveal a model answer. Then ask the coach to grill you with follow-ups.",
    why: "Interviews in analytics test judgement more than formulas.",
    pitfall: "Reciting definitions without a real example or a caveat.",
    viz: (el) => { const g = h("div", { style: { height: "100%", overflow: "auto", display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(230px,1fr))", gap: "10px", alignContent: "start" } }); el.append(g); IQ.forEach(([q, a]) => { let open = false; const c = h("button", { type: "button", class: "card", style: { textAlign: "left", cursor: "pointer", minHeight: "120px" } }); const paint = () => { c.innerHTML = ""; c.append(h("div", { style: { font: "800 18px/1.15 var(--disp)", textTransform: "uppercase" } }, q)); c.append(open ? h("p", { style: { margin: "8px 0 0", color: "#c8ff2e", fontSize: "14px" } }, a) : h("p", { class: "hint", style: { margin: "8px 0 0" } }, "Click to reveal")); }; c.onclick = () => { open = !open; paint(); }; paint(); g.append(c); }); return { destroy() {} }; } });

  const SECTIONS = [["terms", "Key terms", T], ["stats", "Statistics toolkit", ST], ["data", "Data sources", DS], ["career", "Career kit", CR]];

  // ================================================================== mode
  window.LEARN = {
    mount(el, APP, sub) {
      let viz = null;
      const show = async (sub) => {
        const [secId, topicId] = (sub || "terms").split("-");
        const sec = SECTIONS.find((s) => s[0] === secId) || SECTIONS[0];
        const topic = sec[2].find((t) => t.id === topicId) || sec[2][0];
        if (viz && viz.destroy) viz.destroy();
        viz = null;
        el.innerHTML = "";
        const tabs = h("div", { class: "subtabs" }, ...SECTIONS.map(([id, name, list]) => { const b = h("button", { type: "button", class: id === sec[0] ? "on" : "" }, `${name} · ${list.length}`); b.onclick = () => APP.nav(`learn-${id}`); return b; }));
        el.append(h("div", { class: "subhead" }, h("h1", {}, "Learn"), tabs));
        const wrap = h("div", { class: "learn" });
        el.append(wrap);
        const list = h("div", { class: "tlist" });
        const search = h("input", { type: "text", placeholder: "Search topics…", "aria-label": "Search topics" });
        const items = h("div", { class: "items" });
        list.append(search, items);
        const paintList = () => {
          items.innerHTML = "";
          const q = search.value.toLowerCase();
          sec[2].filter((t) => !q || t.name.toLowerCase().includes(q) || t.def.toLowerCase().includes(q)).forEach((t) => {
            const b = h("button", { type: "button", class: "titem" + (t === topic ? " on" : "") }, h("span", { class: "ok" + (APP.isMarked("learn_" + t.id) ? " y" : "") }), t.name, h("span", { class: "tg" }, t.tag));
            b.onclick = () => APP.nav(`learn-${sec[0]}-${t.id}`);
            items.append(b);
          });
        };
        search.oninput = paintList;
        paintList();
        const det = h("div", { class: "tdetail" });
        const tv = h("div", { class: "tv" }), tvb = h("div", { class: "tvb" });
        const idx = sec[2].indexOf(topic);
        const nav = h("div", { style: { display: "flex", gap: "6px" } },
          K.btn("←", () => APP.nav(`learn-${sec[0]}-${sec[2][(idx - 1 + sec[2].length) % sec[2].length].id}`)),
          K.btn("Next →", () => APP.nav(`learn-${sec[0]}-${sec[2][(idx + 1) % sec[2].length].id}`), "go"));
        tv.append(h("div", { class: "tvh" }, h("span", { class: "kick" }, `${sec[1].toUpperCase()} · ${idx + 1}/${sec[2].length}`), nav), tvb);
        const tx = h("div", { class: "tx" },
          h("div", { class: "kick" }, topic.tag.toUpperCase()), h("h2", {}, topic.name),
          h("p", { class: "def" }, topic.def),
          h("h5", {}, "Formula / rule"), h("div", { class: "formula" }, topic.formula),
          h("h5", {}, "Real example"), h("p", {}, topic.example),
          h("h5", {}, "Why clubs care"), h("p", {}, topic.why),
          h("h5", {}, "Pitfall"), h("p", {}, topic.pitfall),
          h("div", { style: { display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "14px" } },
            K.btn("Practise it in Training →", () => APP.nav(topic.train), "go"),
            K.btn("Ask the coach", () => APP.openCoach())));
        det.append(tv, tx);
        wrap.append(list, det);
        APP.setCoach(() => ({ where: `Learn → ${sec[1]} → "${topic.name}"`, about: `${topic.def} Formula: ${topic.formula}. Example: ${topic.example}. Pitfall: ${topic.pitfall}`, state: {} }));
        tvb.innerHTML = '<p class="note">Loading data…</p>';
        await Promise.all((topic.data || []).map(APP.load));
        tvb.innerHTML = "";
        const box = h("div", { style: { position: "absolute", inset: "0 12px 12px 12px" } });
        tvb.append(box);
        try { viz = topic.viz(box, APP.DATA, APP); } catch (e) { console.error(e); box.append(h("p", { class: "err" }, "Couldn't draw this visual: " + e.message)); }
        if (APP.mark("learn_" + topic.id)) paintList();
      };
      show(sub);
      return { update: (s) => show(s), destroy() { if (viz && viz.destroy) viz.destroy(); } };
    },
  };
  window.LEARN_SECTIONS = SECTIONS;
})();
