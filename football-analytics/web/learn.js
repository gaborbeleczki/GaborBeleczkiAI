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
  /** Pitch with a caption band underneath, so captions never sit on the drawing. */
  const CAP = 60;
  const pitchC = (W, H, kind, view, body, under) => { const P = K.projector(W, H - CAP, kind, view, 8); return DH().svg(W, H, DH().DEFS + K.pitchMarkup(P) + (under ? under(P) : "") + body(P)); };

  // ================================================================== TERMS
  const T = [];
  const term = (o) => T.push({ sec: "terms", ...o });

  term({ id: "event", name: "Event data", tag: "data", data: ["l5"], train: "l1-1",
    def: "Every ==on-ball action==, logged by hand: who, what, where, and how it ended.",
    formula: "1 match ≈ 3,500 events\n{type, team, player, x, y, end_x, end_y, outcome, …}",
    pills: [["~3,500", "events a match"], ["8", "in Di María's goal move"]],
    why: "The base for xG, xA, PPDA, xT and VAEP.",
    pitfall: "It only sees the ball. Runs and space are invisible.",
    viz: (el, D) => { const s = D.l5.sequence; return anim(el, (W, H, p) => { const k = Math.min(s.length, Math.floor(p * (s.length + 2))); const ph = Math.min(H - 200, W * 0.7); let g = pitch(W, ph, "sb", "full", (P) => s.slice(0, k).map((a, i) => DH().arrow(P, a.x, a.y, a.ex, a.ey, i === k - 1 ? LIME : "#7cc0f5", 2.4, 1) + DH().dot(P, a.x, a.y, 4, BLUE)).join("")); let t = `<text x="0" y="14" fill="#6d8a76" font-size="11" font-family="JetBrains Mono" style="white-space:pre">#  TYPE      PLAYER          X     Y    →  END X  END Y</text>`; const rh = Math.min(22, (H - ph - 30) / s.length); s.slice(0, k).forEach((a, i) => { t += `<text x="0" y="${34 + i * rh}" fill="${i === k - 1 ? LIME : "#a2b8a8"}" font-size="12.5" font-family="JetBrains Mono" style="white-space:pre">${String(i + 1).padEnd(3)}${esc(a.type.padEnd(10))}${esc(a.player.split(" ").slice(-1)[0].padEnd(16))}${a.x.toFixed(1).padStart(5)} ${a.y.toFixed(1).padStart(5)}    ${a.ex.toFixed(1).padStart(5)}  ${a.ey.toFixed(1).padStart(5)}</text>`; }); return g + `<svg width="${W}" height="${H - ph}" style="position:absolute;left:0;top:${ph}px">${t}</svg>`; }, 9000, 30); } });

  term({ id: "freeze", name: "Freeze frames & 360", tag: "data", data: ["l4"], train: "l4-3",
    def: "Where ==everyone in shot== was at the moment of an event.",
    formula: "freeze_frame = [{x, y, teammate, keeper}, …]",
    pills: [["10", "players in Messi's 108' frame"], ["360", "frames for every event"]],
    why: "Adds the defence without full tracking.",
    pitfall: "Only players the camera sees are in it.",
    viz: (el, D) => { const f = D.l4.famous.find((x) => x.label.startsWith("Messi's")) || D.l4.famous[0]; return anim(el, (W, H, p) => { const k = Math.floor(f.frame.length * seg(p, 0.05, 0.7)); return pitchC(W, H, "sb", "vhalf", (P) => { const [bx, by] = P.map(f.x, f.y), [l1, l2] = P.map(120, 36), [r1, r2] = P.map(120, 44); let g = `<polygon points="${bx},${by} ${l1},${l2} ${r1},${r2}" fill="rgba(200,255,46,.16)" stroke="${LIME}"/>`; f.frame.slice(0, k).forEach((q) => { g += DH().dot(P, q.x, q.y, 9, q.tm ? "rgba(124,192,245,.7)" : q.gk ? GOLD : CORAL, 'stroke="#06110b" stroke-width="1.5"'); }); g += `<circle cx="${bx}" cy="${by}" r="9" fill="${CHALK}" stroke="#06110b" stroke-width="2.5"/><text x="16" y="${H - 18}" style="font:900 30px var(--disp)" fill="${LIME}">${k} players · ${f.label}</text>`; return g; }); }, 6000, 30); } });

  term({ id: "tracking", name: "Tracking data", tag: "data", data: ["l6"], train: "l6-1",
    def: "Every player and the ball, ==25 times a second==.",
    formula: "1 match ≈ 140,000 frames × 23 objects\n(Metrica: 25 fps; SkillCorner broadcast: 10 fps)",
    pills: [["25", "fps (Metrica)"], ["140k", "frames a match"], ["23", "objects a frame"]],
    why: "Unlocks runs, pressing shape and space.",
    pitfall: "Teams swap ends at half-time. Re-orient first.",
    viz: (el, D) => { const F = DH().clip(D); return anim(el, (W, H, p) => { const f = F[Math.floor(p * (F.length - 1))]; return pitch(W, H, "tr", "full", (P) => DH().trackMarks(P, f, {})); }, 14500, 13); } });

  term({ id: "xg", name: "Expected goals (xG)", tag: "metric", data: ["l4"], train: "l4-2",
    def: "The ==chance a shot goes in==, judged on thousands of similar shots.",
    formula: "xG = P(goal | shot features)\nσ(β₀ + β₁·distance + β₂·angle + …)",
    pills: [["0.30", "Di María, 36'"], ["2.76", "Argentina in the final"], ["2.27", "France"]],
    why: "Predicts future goals better than goals do.",
    pitfall: "One shot's xG means little. Add them up.",
    viz: (el, D) => { const F = D.l4.famous; return anim(el, (W, H, p, ms) => { const f = F[Math.floor(ms / 4000) % F.length], q = (ms % 4000) / 4000; return pitchC(W, H, "sb", "vhalf", (P) => { const t = seg(q, 0.25, 0.7); const gx = 120, gy = 37 + ((f.y * 7) % 6); const bx = f.x + (gx - f.x) * t, by = f.y + (gy - f.y) * t; const [a, b] = P.map(f.x, f.y), [l1, l2] = P.map(120, 36), [r1, r2] = P.map(120, 44); let g = `<polygon points="${a},${b} ${l1},${l2} ${r1},${r2}" fill="rgba(200,255,46,.15)" stroke="${LIME}"/>`; g += DH().dot(P, bx, by, 8, CHALK, 'stroke="#06110b" stroke-width="2"'); g += `<text x="16" y="${H - 14}" style="font:900 44px var(--board)" fill="${LIME}">${(f.sb_xg * seg(q, 0, 0.6)).toFixed(2)} xG</text><text x="${Math.min(W * 0.45, 190)}" y="${H - 22}" fill="#a2b8a8" font-size="14">${esc(f.label)} · ${esc(f.outcome)}</text>`; return g; }); }, 4000, 40); } });

  term({ id: "npxg", name: "Non-penalty xG", tag: "metric", data: ["l1"], train: "l1-5",
    def: "xG ==without penalties==, which are worth about 0.78 each.",
    formula: "npxG = Σ xG over shots where shot_type ≠ Penalty",
    pills: [["1.97", "Argentina npxG"], ["0.71", "France npxG"]],
    why: "Fair comparisons of open-play threat.",
    pitfall: "Leave pens in and the taker looks elite.",
    viz: (el, D) => { const sh = final(D).filter((e) => e.type === "Shot" && e.per <= 4); const tot = [0, 1].map((t) => sh.filter((s) => s.team === t).reduce((a, s) => a + s.xg, 0)), np = [0, 1].map((t) => sh.filter((s) => s.team === t && s.xg < 0.78).reduce((a, s) => a + s.xg, 0)); return anim(el, (W, H, p) => { const k = seg(p, 0.4, 0.75); let g = ""; ["Argentina", "France"].forEach((n, i) => { const y = H * 0.22 + i * H * 0.36, v = tot[i] - (tot[i] - np[i]) * k, w = (W - 220) * v / 3; g += `<text x="0" y="${y - 12}" style="font:800 22px var(--disp)" fill="${i ? "#ff8e66" : "#7cc0f5"}">${n.toUpperCase()}</text><rect x="0" y="${y}" width="${(W - 220) * tot[i] / 3}" height="40" rx="6" fill="rgba(238,244,234,.08)"/><rect x="0" y="${y}" width="${w}" height="40" rx="6" fill="${i ? CORAL : BLUE}"/><text x="${w + 10}" y="${y + 28}" style="font:900 30px var(--disp)" fill="${CHALK}">${v.toFixed(2)}</text>`; }); g += `<text x="0" y="${H - 14}" fill="${k > 0.5 ? LIME : "#a2b8a8"}" font-size="14">${k > 0.5 ? "penalties removed: non-penalty xG" : "total xG incl. penalties"}</text>`; return S(W, H, g); }, 5000, 40); } });

  term({ id: "xa", name: "Expected assists (xA)", tag: "metric", data: ["l5"], train: "l2-1",
    def: "The xG of the shot ==your pass set up==.",
    formula: "xA(pass) = xG(shot it assisted)",
    pills: [["0.30", "Mac Allister → Di María"], ["0.37", "Yamal xA per 90"]],
    why: "Credits the creator, not the finisher.",
    pitfall: "Ignores the pass before the key pass.",
    viz: (el, D) => { const s = D.l5.sequence, ap = s[s.length - 2], sh = s[s.length - 1]; return anim(el, (W, H, p) => pitchC(W, H, "sb", "full", (P) => { let g = ""; const t1 = seg(p, 0.05, 0.4), t2 = seg(p, 0.45, 0.65); g += DH().arrow(P, ap.x, ap.y, ap.x + (ap.ex - ap.x) * t1, ap.y + (ap.ey - ap.y) * t1, "#7cc0f5", 3, 1); if (t2 > 0) g += DH().arrow(P, sh.x, sh.y, sh.x + (120 - sh.x) * t2, sh.y + (40 - sh.y) * t2, LIME, 3, 1); g += DH().label(P, ap.x - 4, ap.y - 4, ap.player); g += DH().label(P, sh.x + 2, sh.y + 6, sh.player, 'text-anchor="end"'); if (p > 0.7) g += `<text x="16" y="${H - 20}" style="font:900 40px var(--disp)" fill="${LIME}">xA +0.30 → ${esc(ap.player)}</text>`; return g; }), 5000, 40); } });

  term({ id: "per90", name: "Per 90s", tag: "method", data: ["l2"], train: "l2-1",
    def: "Totals ÷ minutes × 90, plus a ==minimum-minutes filter==.",
    formula: "metric per 90 = total ÷ minutes × 90\nkeep players with minutes ≥ ~270 (tournament) or ~900 (season)",
    pills: [["2.39", "Lukaku, 63'"], ["0.70", "Lautaro, 273'"]],
    why: "Every fair ranking is per 90.",
    pitfall: "No filter and subs top every list.",
    viz: (el, D) => { const d = D.l2, c = Object.fromEntries(d.player_cols.map((k, i) => [k, i])); const L = d.players.find((r) => r[0] === "Romelu Lukaku"), M2 = d.players.find((r) => r[0] === "Lautaro Martínez"); return anim(el, (W, H, p) => { const k = seg(p, 0.3, 0.55), f = seg(p, 0.65, 0.8); let g = ""; [L, M2].forEach((r, i) => { if (!r) return; const tot = r[c.npxg], p90 = tot / r[c.minutes] * 90, v = tot + (p90 - tot) * k, y = H * 0.2 + i * H * 0.34, w = (W - 240) * v / 2.6, out = i === 0 && f > 0.5; g += `<g opacity="${out ? 0.25 : 1}"><text x="0" y="${y - 10}" style="font:800 20px var(--disp)" fill="${CHALK}">${esc(r[0]).toUpperCase()} · ${Math.round(r[c.minutes])}'</text><rect x="0" y="${y}" width="${w}" height="36" rx="6" fill="${i ? LIME : GOLD}"/><text x="${w + 10}" y="${y + 26}" style="font:900 28px var(--disp)" fill="${CHALK}">${v.toFixed(2)}</text></g>`; if (out) g += `<text x="${W - 230}" y="${y + 26}" fill="${CORAL}" font-size="14">below 270' → filtered out</text>`; }); g += `<text x="0" y="${H - 14}" fill="#a2b8a8" font-size="14">${k < 0.5 ? "total npxG" : f < 0.5 ? "npxG per 90" : "per 90, min. 270 minutes"}</text>`; return S(W, H, g); }, 6500, 40); } });

  term({ id: "progressive", name: "Progressive passes", tag: "metric", data: ["l1"], train: "l2-2",
    def: "A pass or carry that moves the ball ==much closer to goal==.",
    formula: "d1 ≤ 0.75 · d0  and  end_x ≥ 60\nor  outside box → inside box",
    pills: [["25%", "closer (our rule)"], ["6.5%", "of WC passes and carries"]],
    why: "Finds the players who drive the ball forward.",
    pitfall: "Every site defines it differently. Say yours.",
    viz: (el, D) => { const ps = final(D).filter((e) => e.type === "Pass" && e.out === "Complete" && e.team === 0 && e.ex != null); const pr = ps.filter((e) => M.progressive(e.x, e.y, e.ex, e.ey).ok).slice(0, 10).concat(ps.filter((e) => !M.progressive(e.x, e.y, e.ex, e.ey).ok).slice(40, 46)); pr.sort((a, b) => a.min - b.min); return anim(el, (W, H, p, ms) => { const e = pr[Math.floor(ms / 2200) % pr.length], q = (ms % 2200) / 2200, r = M.progressive(e.x, e.y, e.ex, e.ey); return pitchC(W, H, "sb", "full", (P) => { const [gx, gy] = P.map(120, 40); let g = `<circle cx="${gx}" cy="${gy}" r="${0.75 * r.d0 * P.s}" fill="rgba(200,255,46,.05)" stroke="${LIME}" stroke-dasharray="6 5"/>`; const t = seg(q, 0.1, 0.5); g += DH().arrow(P, e.x, e.y, e.x + (e.ex - e.x) * t, e.y + (e.ey - e.y) * t, q > 0.55 ? (r.ok ? LIME : CORAL) : CHALK, 3.2, 1); if (q > 0.55) g += `<text x="16" y="${H - 18}" style="font:900 34px var(--disp)" fill="${r.ok ? LIME : CORAL}">${r.ok ? "PROGRESSIVE" : "NOT PROGRESSIVE"} · ${esc(D.l1.players[e.p]?.n || "")}</text>`; return g; }); }, 2200 * 16, 40); } });

  term({ id: "ppda", name: "PPDA", tag: "metric", data: ["l1"], train: "l2-3",
    def: "Passes you allow per ==defensive action== up the pitch. Lower = harder press.",
    formula: "PPDA = opponent passes (x < 72) ÷ defensive actions (x ≥ 48)",
    pills: [["8.53", "Argentina"], ["10.76", "France"]],
    why: "The standard public pressing number.",
    pitfall: "It mixes pressing with how much they had the ball.",
    viz: (el, D) => { const ev = LV.events(); const open = (e) => e.det == null || e.det === "Recovery" || e.det === "Interception"; const allowed = ev.filter((e) => e.per <= 4 && e.team === 1 && e.type === "Pass" && open(e) && e.x != null && e.x < 72), acts = ev.filter((e) => e.per <= 4 && e.team === 0 && e.x != null && e.x >= 48 && ((e.type === "Duel" && e.det === "Tackle") || ["Interception", "Foul Committed", "Dribbled Past"].includes(e.type))); return anim(el, (W, H, p) => { const k = seg(p, 0, 0.75); const na = Math.floor(allowed.length * k), nd = Math.floor(acts.length * k); return pitchC(W, H, "sb", "full", (P) => { let g = ""; allowed.slice(0, na).forEach((e) => { g += DH().dot(P, 120 - e.x, 80 - e.y, 2.6, "rgba(238,244,234,.45)"); }); acts.slice(0, nd).forEach((e) => { const [a, b] = P.map(e.x, e.y); g += `<path d="M${a - 4} ${b - 4}L${a + 4} ${b + 4}M${a + 4} ${b - 4}L${a - 4} ${b + 4}" stroke="${LIME}" stroke-width="2.2"/>`; }); g += `<text x="16" y="${H - 18}" style="font:900 34px var(--disp)" fill="${CHALK}">${na} passes ÷ <tspan fill="${LIME}">${nd} actions</tspan> = ${(na / Math.max(1, nd)).toFixed(2)}</text>`; return g; }); }, 7000, 30); } });

  term({ id: "tilt", name: "Field tilt", tag: "metric", data: ["l1"], train: "l2-3",
    def: "Your share of ==final-third passes==.",
    formula: "field tilt = team final-third passes ÷ all final-third passes",
    pills: [["62%", "Argentina in the final"], ["79%", "Spain at the World Cup"]],
    why: "Possession says who has it; tilt says where.",
    pitfall: "Territory isn't chances. Check xG too.",
    viz: (el, D) => { const ev = final(D).filter((e) => e.per <= 4 && e.type === "Pass" && e.x != null && e.x >= 80); return anim(el, (W, H, p) => { const n = Math.floor(ev.length * seg(p, 0, 0.7)); const a = ev.slice(0, n).filter((e) => e.team === 0).length, b = n - a; const ph = H - 70; let g = pitch(W, ph, "sb", "full", (P) => ev.slice(0, n).map((e) => { const [x, y] = e.team ? [120 - e.x, 80 - e.y] : [e.x, e.y]; return DH().dot(P, x, y, 2.6, e.team ? CORAL : BLUE, 'fill-opacity=".75"'); }).join("")); const wa = (W - 20) * a / Math.max(1, n); g += `<svg width="${W}" height="70" style="position:absolute;left:0;top:${ph}px"><rect x="10" y="20" width="${wa}" height="30" rx="6" fill="${BLUE}"/><rect x="${10 + wa}" y="20" width="${W - 20 - wa}" height="30" rx="6" fill="${CORAL}"/><text x="18" y="41" style="font:900 22px var(--disp)" fill="${CHALK}">ARG ${Math.round(100 * a / Math.max(1, n))}%</text><text x="${W - 18}" y="41" text-anchor="end" style="font:900 22px var(--disp)" fill="${CHALK}">FRA ${Math.round(100 * b / Math.max(1, n))}%</text></svg>`; return g; }, 6500, 30); } });

  term({ id: "network", name: "Pass network", tag: "visual", data: ["l1"], train: "l2-4",
    def: "Players at their ==average position==, lines for the passes between them.",
    formula: "node = mean(x, y) of passes + receptions\nedge = count of passes between the pair (undirected)",
    pills: [["1 XI", "until the first sub"], ["3+", "passes to draw a line"]],
    why: "Shows build-up shape and the key links.",
    pitfall: "Averages hide movement.",
    viz: (el, D) => { const ps = final(D).filter((e) => e.team === 0 && e.type === "Pass" && e.out === "Complete" && e.rec != null && e.min < 63.85); return anim(el, (W, H, p) => { const n = Math.floor(ps.length * seg(p, 0, 0.8)); const acc = {}, ed = {}; ps.slice(0, n).forEach((e) => { for (const [q, x, y] of [[e.p, e.x, e.y], [e.rec, e.ex, e.ey]]) { (acc[q] ||= [0, 0, 0]); acc[q][0] += x; acc[q][1] += y; acc[q][2]++; } const k = [e.p, e.rec].sort((a, b) => a - b).join("-"); ed[k] = (ed[k] || 0) + 1; }); const mx = Math.max(1, ...Object.values(ed)); return pitchC(W, H, "sb", "full", (P) => { let g = ""; for (const [k, c] of Object.entries(ed)) { if (c < 3) continue; const [a, b] = k.split("-"); const A = acc[a], B = acc[b]; const [x1, y1] = P.map(A[0] / A[2], A[1] / A[2]), [x2, y2] = P.map(B[0] / B[2], B[1] / B[2]); g += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#7cc0f5" stroke-opacity="${0.25 + 0.6 * c / mx}" stroke-width="${1 + 7 * c / mx}"/>`; } for (const [q, v] of Object.entries(acc)) { const [x, y] = P.map(v[0] / v[2], v[1] / v[2]); g += `<circle cx="${x}" cy="${y}" r="13" fill="${BLUE}" stroke="${CHALK}"/><text x="${x}" y="${y + 5}" text-anchor="middle" class="kit" font-size="13" fill="#06110b">${esc(D.l1.players[q]?.k ?? "")}</text>`; } return g + `<text x="16" y="${H - 16}" fill="#a2b8a8" font-size="13">${n} completed passes</text>`; }); }, 8000, 30); } });

  term({ id: "xgchain", name: "xG chain", tag: "metric", data: ["l5"], train: "l2-1",
    def: "Everyone in the move gets ==the shot's xG==. Buildup leaves out the shooter and the assister.",
    formula: "xG chain(player) = Σ xG of possessions they touched\nxG buildup = same, minus shooter and key passer",
    pills: [["+0.30", "each of 5 players"], ["3", "also get buildup"]],
    why: "Rewards the deep players who start attacks.",
    pitfall: "Full credit for a small part.",
    viz: (el, D) => { const s = D.l5.sequence; const ppl = [...new Set(s.map((a) => a.player))]; return anim(el, (W, H, p) => { const k = Math.floor(seg(p, 0, 0.5) * s.length), c = seg(p, 0.55, 0.8); const side = W >= 560; const pw = side ? W * 0.6 : W, ph = side ? H : Math.min(H * 0.55, W * 0.7); const lx = side ? pw : 0, ly = side ? 0 : ph, lw = side ? W - pw : W, lh = side ? H : H - ph; let g = pitch(pw, ph, "sb", "full", (P) => s.slice(0, k).map((a) => DH().arrow(P, a.x, a.y, a.ex, a.ey, "#7cc0f5", 2.2, 1)).join("")); const rh = Math.min(30, (lh - 34) / ppl.length); let t = ""; ppl.forEach((n, i) => { const last2 = n === s[s.length - 1].player || n === s[s.length - 2].player; t += `<text x="12" y="${42 + i * rh}" fill="${c > 0 ? LIME : "#a2b8a8"}" font-size="14">${esc(n)}</text><text x="${lw - 12}" y="${42 + i * rh}" text-anchor="end" fill="${c > 0 ? LIME : "#6d8a76"}" font-family="JetBrains Mono" font-size="13">+${(0.30 * c).toFixed(2)}${last2 ? "" : " ●"}</text>`; }); return g + `<svg width="${lw}" height="${lh}" style="position:absolute;left:${lx}px;top:${ly}px"><text x="12" y="18" fill="#6d8a76" font-size="11" font-family="JetBrains Mono">XG CHAIN · ● = BUILDUP TOO</text>${t}</svg>`; }, 7000, 30); } });

  term({ id: "xt", name: "Expected Threat (xT)", tag: "model", data: ["l5"], train: "l5-2",
    def: "How likely ==the ball in this zone== leads to a goal soon.",
    formula: "xT(z) = s(z)·g(z) + m(z)·Σ T(z→z′)·xT(z′)",
    pills: [["0.26", "six-yard box"], ["0.07", "edge of the box"], ["0.004", "own box"]],
    why: "Credits progression, not just the last pass.",
    pitfall: "Defending gets no credit.",
    viz: (el, D) => { const d = D.l5, X = M.xt(d); const cache = {}; return anim(el, (W, H, p) => { const it = Math.min(d.iterations, Math.floor(p * (d.iterations + 8))); const v = (cache[it] ||= X.iterate(it)); return pitchC(W, H, "sb", "full", () => `<text x="16" y="${H - 16}" style="font:900 34px var(--disp)" fill="${LIME}">iteration ${it}</text>`, (P) => DH().grid(P, v, d.nx, d.ny, (x) => DH().limeA(Math.sqrt(x / 0.26)))); }, 7000, 20); } });

  term({ id: "vaep", name: "VAEP", tag: "model", data: ["l5"], train: "l5-4",
    def: "Each action's change in ==P(score) − P(concede)==.",
    formula: "VAEP = ΔP(score) − ΔP(concede)",
    pills: [["0.5%", "start of the move"], ["25%", "final ball"], ["97%", "after the shot"]],
    why: "Passes, dribbles, tackles and shots on one scale.",
    pitfall: "Goal kicks inflate keepers.",
    viz: (el, D) => { const s = D.l5.sequence; return anim(el, (W, H, p) => { const k = Math.min(s.length, Math.floor(p * (s.length + 2))); const bw = W / s.length; let g = ""; s.forEach((a, i) => { const hh = (H - 70) * a.ps * (i < k ? 1 : 0); g += `<rect x="${i * bw + 6}" y="${H - 34 - hh}" width="${bw - 12}" height="${hh}" rx="5" fill="${i === k - 1 ? LIME : "rgba(200,255,46,.45)"}"/>` + (i < k ? `<text x="${i * bw + bw / 2}" y="${H - 40 - hh}" text-anchor="middle" class="lbl">${(a.ps * 100).toFixed(1)}%</text>` : "") + `<text x="${i * bw + bw / 2}" y="${H - 12}" text-anchor="middle" fill="#a2b8a8" font-size="11">${esc(a.player.split(" ").slice(-1)[0])}</text>`; }); return S(W, H, `<text x="0" y="16" fill="#a2b8a8" font-size="12" font-family="JetBrains Mono">P(SCORE WITHIN 10 ACTIONS) AFTER EACH ACTION</text>` + g); }, 8000, 30); } });

  term({ id: "pitchcontrol", name: "Pitch control", tag: "model", data: ["l6"], train: "l6-3",
    def: "Who would ==win the ball== if it went there right now, for every spot.",
    formula: "time-to-intercept = reaction + |target − (pos + vel·reaction)| / vmax\ncontrol builds at rate λ once a player has (probably) arrived",
    pills: [["0.7 s", "reaction"], ["5 m/s", "top speed"], ["1,500", "spots solved"]],
    why: "Turns tracking into owned space.",
    pitfall: "Average players, not the real ones.",
    viz: (el, D) => { const F = DH().clip(D); return anim(el, (W, H, p) => { const f = F[Math.floor(p * (F.length - 1))]; const s = M.control(f.pl, f.ball, "pc", M.PC, 36, 23); return pitch(W, H, "tr", "full", (P) => DH().trackMarks(P, f, { vel: true }), (P) => DH().surfRects(P, s, 36, 23, DH().pcCol)); }, 14500, 10); } });

  term({ id: "spacevalue", name: "Valuable space", tag: "model", data: ["l6"], train: "l6-4",
    def: "Pitch control × xT: ==space that's actually dangerous==.",
    formula: "space value = Σ PC(r) · xT(r) / cells",
    pills: [["PC × xT", "per spot"], ["EPV", "what clubs build"]],
    why: "The idea behind club possession-value models.",
    pitfall: "xT is a rough value map.",
    viz: (el, D) => { const F = DH().clip(D), d = D.l6, xv = DH().xtOnTrack(d.xt_grid); const nx = 36, ny = 23, val = []; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) val.push(xv(((i + 0.5) / nx) * 106, ((j + 0.5) / ny) * 68)); return anim(el, (W, H, p) => { const f = F[Math.floor(p * (F.length - 1))]; const s = M.control(f.pl, f.ball, "pc", M.PC, nx, ny); return pitch(W, H, "tr", "full", (P) => DH().trackMarks(P, f, {}), (P) => DH().surfRects(P, s, nx, ny, (v, k) => DH().limeA(Math.sqrt(v * val[k] / 0.2)))); }, 14500, 10); } });

  term({ id: "speed", name: "Sprints & HSR", tag: "metric", data: ["l6"], train: "l6-2",
    def: "Running above ==5.5 m/s== is high-speed; above 7 m/s is a sprint.",
    formula: "speed = |Δposition| / Δt, smoothed (Savitzky–Golay)\nHSR > 5.5 m/s · sprint > 7 m/s for ≥ 1 s",
    pills: [["5.5", "m/s HSR"], ["7.0", "m/s sprint"], ["9–12", "km a match"]],
    why: "Load, injury risk and athletic profile.",
    pitfall: "Raw positions make fake sprints. Smooth first.",
    viz: (el, D) => { const F = DH().clip(D); const ids = D.l6.ids; const top = ids.map((id) => ({ id, v: Math.max(...F.map((f) => { const q = f.pl.find((x) => x.id === id); return q && q.vx != null ? Math.hypot(q.vx, q.vy) : 0; })) })).sort((a, b) => b.v - a.v)[0].id; return anim(el, (W, H, p) => { const m = { l: 40, r: 16, t: 26, b: 30 }, n = Math.floor(p * F.length); const xs = K.scale(0, F.length, m.l, W - m.r), ys = K.scale(0, 9, H - m.b, m.t); let g = K.axes(W, H, m, K.scale(0, F[F.length - 1].t - F[0].t, m.l, W - m.r), ys, { yl: `${top.replace("_", " #")} speed (m/s)`, yt: [0, 3, 5.5, 7, 9], xf: (v) => v + "s" }); for (const [v, c, l] of [[5.5, GOLD, "HSR"], [7, CORAL, "sprint"]]) g += `<line x1="${m.l}" x2="${W - m.r}" y1="${ys(v)}" y2="${ys(v)}" stroke="${c}" stroke-dasharray="5 4"/><text x="${W - m.r}" y="${ys(v) - 4}" text-anchor="end" fill="${c}" font-size="11">${l}</text>`; let pth = ""; F.slice(0, n).forEach((f, i) => { const q = f.pl.find((x) => x.id === top); if (q && q.vx != null) pth += (pth ? "L" : "M") + xs(i) + " " + ys(Math.min(9, Math.hypot(q.vx, q.vy))); }); return S(W, H, g + `<path d="${pth}" fill="none" stroke="${LIME}" stroke-width="3"/>`); }, 7000, 30); } });

  term({ id: "possession", name: "Possession", tag: "metric", data: ["l1"], train: "l2-3",
    def: "Your ==share of the ball==, usually your share of the passes.",
    formula: "possession ≈ team passes ÷ all passes",
    pills: [["55%", "Argentina in the final"], ["75%", "Spain at the World Cup"]],
    why: "The headline style number.",
    pitfall: "Having the ball isn't winning.",
    viz: (el, D) => { const ps = final(D).filter((e) => e.type === "Pass"); return anim(el, (W, H, p) => { const n = Math.floor(ps.length * seg(p, 0, 0.75)), a = ps.slice(0, n).filter((e) => e.team === 0).length, b = n - a, wa = (W - 20) * a / Math.max(1, n); const fs = Math.min(84, H * 0.22, W * 0.16), y0 = H * 0.1 + fs, ly = y0 + fs * 0.3 + 18, by = ly + 26; return S(W, H, `<text x="10" y="${y0}" style="font:400 ${fs}px var(--board)" fill="#7cc0f5">${a}</text><text x="${W - 10}" y="${y0}" text-anchor="end" style="font:400 ${fs}px var(--board)" fill="#ff8e66">${b}</text><text x="10" y="${ly}" fill="#a2b8a8" font-size="13">Argentina passes</text><text x="${W - 10}" y="${ly}" text-anchor="end" fill="#a2b8a8" font-size="13">France passes</text><rect x="10" y="${by}" width="${wa}" height="44" rx="8" fill="${BLUE}"/><rect x="${10 + wa}" y="${by}" width="${W - 20 - wa}" height="44" rx="8" fill="${CORAL}"/><text x="20" y="${by + 31}" style="font:400 28px var(--board)" fill="${CHALK}">${Math.round(100 * a / Math.max(1, n))}%</text><text x="${W - 20}" y="${by + 31}" text-anchor="end" style="font:400 28px var(--board)" fill="${CHALK}">${Math.round(100 * b / Math.max(1, n))}%</text>`); }, 6000, 30); } });

  // ================================================================== STATISTICS
  const ST = [];
  const stat = (o) => ST.push({ sec: "stats", ...o });

  stat({ id: "calibration", name: "Calibration", tag: "core", data: ["shots"], train: "l4-4",
    def: "Of all the 0.20 chances, ==about 20% should go in==.",
    formula: "bin predictions → compare mean predicted vs observed rate per bin",
    pills: [["8,061", "real shots"], ["0.007", "our calibration error"]],
    why: "Clubs act on these probabilities.",
    pitfall: "A good ranking can still be badly calibrated.",
    viz: (el, D) => { const R = DH().shotsRows(D); const bins = Array.from({ length: 8 }, () => ({ n: 0, g: 0, p: 0 })); const edge = [0, 0.03, 0.06, 0.1, 0.15, 0.25, 0.4, 0.6, 1]; R.forEach((r) => { const b = edge.findIndex((e, i) => r.sb >= e && r.sb < edge[i + 1]); if (b >= 0 && b < 8) { bins[b].n++; bins[b].g += r.goal; bins[b].p += r.sb; } }); return anim(el, (W, H, p) => { const m = { l: 44, r: 14, t: 28, b: 40 }, bw = (W - m.l - m.r) / 8; const ys = K.scale(0, 0.8, H - m.b, m.t); let g = K.axes(W, H, m, K.scale(0, 8, m.l, W - m.r), ys, { yl: "goal rate", yf: (v) => Math.round(v * 100) + "%", xt: [] }); bins.forEach((b, i) => { const t = seg(p, i * 0.06, i * 0.06 + 0.4), obs = b.g / b.n, pred = b.p / b.n, x = m.l + i * bw; g += `<rect x="${x + 6}" y="${ys(pred)}" width="${bw / 2 - 8}" height="${ys(0) - ys(pred)}" rx="3" fill="rgba(238,244,234,.3)"/><rect x="${x + bw / 2}" y="${ys(obs * t)}" width="${bw / 2 - 8}" height="${ys(0) - ys(obs * t)}" rx="3" fill="${LIME}"/><text x="${x + bw / 2}" y="${H - m.b + 15}" text-anchor="middle" fill="#a2b8a8" font-size="10.5">${edge[i]}–${edge[i + 1]}</text><text x="${x + bw / 2}" y="${H - m.b + 28}" text-anchor="middle" fill="#6d8a76" font-size="10">n=${b.n}</text>`; }); g += `<text x="${W - m.r}" y="${m.t - 10}" text-anchor="end" fill="#a2b8a8" font-size="12">grey = predicted · lime = observed</text>`; return S(W, H, g); }, 6000, 30); } });

  stat({ id: "logistic", name: "Logistic regression", tag: "model", data: ["shots"], train: "l4-2",
    def: "A weighted sum squeezed into a ==probability between 0 and 1==.",
    formula: "P(goal) = 1 / (1 + e^−(β₀ + β₁·x))\nupdate: β ← β − η · ∂logloss/∂β",
    pills: [["σ", "the S-curve"], ["8,061", "shots, fitted live"]],
    why: "The base of most football probability models.",
    pitfall: "Scale features before gradient descent.",
    viz: (el, D) => { const R = DH().shotsRows(D).filter((r) => r.x >= 60); const X = R.map((r) => M.dist(r.x, r.y)), Y = R.map((r) => r.goal); const mu = M.mean(X), sd = M.std(X); const Z = X.map((x) => (x - mu) / sd); let b0 = 0, b1 = 0; const traj = []; for (let it = 0; it < 120; it++) { let g0 = 0, g1 = 0, ll = 0; for (let i = 0; i < Z.length; i++) { const pp = 1 / (1 + Math.exp(-(b0 + b1 * Z[i]))); g0 += pp - Y[i]; g1 += (pp - Y[i]) * Z[i]; ll -= Y[i] ? Math.log(pp) : Math.log(1 - pp); } traj.push([b0, b1, ll / Z.length]); b0 -= 1.5 * g0 / Z.length; b1 -= 1.5 * g1 / Z.length; } const bins = []; for (let d = 0; d < 40; d += 3) { const s = R.filter((r, i) => X[i] >= d && X[i] < d + 3); if (s.length > 20) bins.push([d + 1.5, s.reduce((a, r) => a + r.goal, 0) / s.length]); } return anim(el, (W, H, p) => { const k = Math.min(traj.length - 1, Math.floor(seg(p, 0, 0.85) * traj.length)); const [c0, c1, ll] = traj[k]; const m = { l: 44, r: 14, t: 28, b: 34 }; const xs = K.scale(0, 40, m.l, W - m.r), ys = K.scale(0, 0.7, H - m.b, m.t); let g = K.axes(W, H, m, xs, ys, { xl: "distance to goal (yd)", yl: "P(goal)", yf: (v) => Math.round(v * 100) + "%" }); bins.forEach(([d, r]) => { g += `<circle cx="${xs(d)}" cy="${ys(r)}" r="5" fill="rgba(238,244,234,.5)"/>`; }); let pth = ""; for (let d = 1; d <= 40; d += 0.5) pth += (pth ? "L" : "M") + xs(d) + " " + ys(1 / (1 + Math.exp(-(c0 + c1 * (d - mu) / sd)))); g += `<path d="${pth}" fill="none" stroke="${LIME}" stroke-width="3"/><text x="${W - m.r}" y="${m.t + 30}" text-anchor="end" style="font:900 ${Math.min(26, W / 15)}px var(--disp)" fill="${LIME}">step ${k + 1} · log loss ${ll.toFixed(4)}</text>`; return S(W, H, g); }, 7000, 30); } });

  stat({ id: "logloss", name: "Log loss", tag: "metric", data: ["l4"], train: "l4-4",
    def: "Scores probabilities: ==confident and wrong costs most==.",
    formula: "log loss = −mean[y·ln p + (1−y)·ln(1−p)]\nBrier = mean[(p − y)²]",
    pills: [["0.2567", "our xG"], ["0.2525", "StatsBomb"], ["3.0", "cost of a 0.05 goal"]],
    why: "How you compare models fairly.",
    pitfall: "Accuracy is useless when goals are rare.",
    viz: (el, D) => anim(el, (W, H, p) => { const q = 0.02 + 0.96 * (0.5 - 0.5 * Math.cos(p * 2 * Math.PI)); const m = { l: 44, r: 14, t: 28, b: 34 }; const xs = K.scale(0, 1, m.l, W - m.r), ys = K.scale(0, 4, H - m.b, m.t); let g = K.axes(W, H, m, xs, ys, { xl: "predicted probability p", yl: "penalty" }); let a = "", b = ""; for (let x = 0.01; x <= 0.99; x += 0.01) { a += (a ? "L" : "M") + xs(x) + " " + ys(Math.min(4, -Math.log(x))); b += (b ? "L" : "M") + xs(x) + " " + ys(Math.min(4, -Math.log(1 - x))); } g += `<path d="${a}" fill="none" stroke="${LIME}" stroke-width="3"/><path d="${b}" fill="none" stroke="${CORAL}" stroke-width="3"/><line x1="${xs(q)}" x2="${xs(q)}" y1="${m.t}" y2="${H - m.b}" stroke="${CHALK}" stroke-opacity=".5"/><circle cx="${xs(q)}" cy="${ys(Math.min(4, -Math.log(q)))}" r="6" fill="${LIME}"/><circle cx="${xs(q)}" cy="${ys(Math.min(4, -Math.log(1 - q)))}" r="6" fill="${CORAL}"/><text x="${(m.l + W - m.r) / 2}" y="${m.t + 30}" text-anchor="middle" style="font:900 ${Math.min(24, W / 17)}px var(--disp)" fill="${CHALK}">p = ${q.toFixed(2)} · goal ${(-Math.log(q)).toFixed(2)} · miss ${(-Math.log(1 - q)).toFixed(2)}</text><text x="${(m.l + W - m.r) / 2}" y="${m.t + 56}" text-anchor="middle" fill="${LIME}" font-size="12">if it's a goal: −ln p</text><text x="${(m.l + W - m.r) / 2}" y="${m.t + 74}" text-anchor="middle" fill="${CORAL}" font-size="12">if it's a miss: −ln(1−p)</text>`; return S(W, H, g); }, 8000, 40) });

  stat({ id: "groupcv", name: "Testing on unseen matches", tag: "validation", data: [], train: "l4-4",
    def: "Train on some matches, ==test on ones it never saw==, repeat.",
    formula: "GroupKFold(n_splits=5).split(X, groups=match_id)",
    pills: [["5", "folds"], ["by match", "not by shot"]],
    why: "Honest performance on new games.",
    pitfall: "Random splits flatter the model.",
    viz: (el) => anim(el, (W, H, p, ms) => { const mode = Math.floor(ms / 6000) % 2, fold = Math.floor((ms % 6000) / 1200); let s = 11; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647); const rows = 18, rh = (H - 40) / rows; let g = `<text x="0" y="16" fill="${mode ? CORAL : LIME}" font-size="13" font-family="JetBrains Mono">${mode ? "RANDOM SPLIT · matches leak into both sets" : "GROUPED BY MATCH · fold " + (fold + 1) + " of 5"}</text>`; let leaks = 0; for (let i = 0; i < rows; i++) { const n = 12 + Math.floor(rnd() * 10); let te = 0, tr = 0; for (let j = 0; j < n; j++) { const f = Math.floor(rnd() * 5); const test = mode ? f === fold : i % 5 === fold; test ? te++ : tr++; g += `<rect x="${j * ((W - 60) / 22)}" y="${30 + i * rh}" width="${(W - 60) / 22 - 3}" height="${rh - 4}" rx="2" fill="${test ? LIME : "rgba(238,244,234,.22)"}"/>`; } if (te && tr) { leaks++; g += `<text x="${W - 4}" y="${30 + i * rh + rh - 6}" text-anchor="end" fill="${CORAL}" font-size="11">leak</text>`; } } return S(W, H, g); }, 12000, 10) });

  stat({ id: "regression", name: "Regression to the mean", tag: "core", data: ["shots"], train: "l4-6",
    def: "Small samples throw up extremes that ==fade with more data==.",
    formula: "spread of (goals − xG) per shot ∝ 1 / √(shots)",
    pills: [["0.01", "finishing split-half reliability"], ["60", "identical average players"]],
    why: "The most common mistake in football media.",
    pitfall: "Selling a player after a hot streak.",
    viz: (el, D) => { const R = DH().shotsRows(D).map((r) => r.sb); let s = 5; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647); return anim(el, (W, H, p) => { const N = Math.round(10 + 190 * (0.5 - 0.5 * Math.cos(p * 2 * Math.PI))); s = 5; const res = []; for (let k = 0; k < 60; k++) { let g = 0, x = 0; for (let i = 0; i < N; i++) { const v = R[Math.floor(rnd() * R.length)]; x += v; if (rnd() < v) g++; } res.push((g - x) / N); } const m = { l: 30, r: 14, t: 34, b: 34 }; const xs = K.scale(-0.2, 0.2, m.l, W - m.r); let g = K.axes(W, H, m, xs, K.scale(0, 1, H - m.b, m.t), { xl: "(goals − xG) per shot", yt: [], xf: (v) => (v > 0 ? "+" : "") + v.toFixed(2) }); g += `<line x1="${xs(0)}" x2="${xs(0)}" y1="${m.t}" y2="${H - m.b}" stroke="rgba(238,244,234,.4)"/>`; const best = Math.max(...res); res.forEach((v, i) => { g += `<circle cx="${xs(Math.max(-0.2, Math.min(0.2, v)))}" cy="${m.t + 10 + (i % 15) * ((H - m.t - m.b - 20) / 15)}" r="6" fill="${v === best ? LIME : "rgba(238,244,234,.5)"}"/>`; }); g += `<text x="${W - m.r}" y="${m.t - 10}" text-anchor="end" style="font:900 26px var(--disp)" fill="${LIME}">${N} shots each · every player is average</text>`; return S(W, H, g); }, 9000, 8); } });

  stat({ id: "shrinkage", name: "Shrinkage", tag: "model", data: ["l4"], train: "l4-6",
    def: "Blend ==what's typical== with the player's data. Small samples move less.",
    formula: "goals ~ Poisson(θ·xG), θ ~ Gamma(a, b)\nposterior mean = (a + goals) / (b + xG)",
    pills: [["2.51×", "Rashford raw"], ["1.17×", "after shrinkage"], ["0.93–1.43", "90% range"]],
    why: "Stops models over-reacting to streaks.",
    pitfall: "Say which prior you used, and test it.",
    viz: (el, D) => { const mean = D.l4.league_mean; return anim(el, (W, H, p) => { const G = 8 * seg(p, 0, 0.8), X = 3.2 * seg(p, 0, 0.8) + 1e-6; const post = M.posterior(G, X, mean, 0.15); const m = { l: 40, r: 14, t: 28, b: 34 }, xs = K.scale(0, 3, m.l, W - m.r), ys = K.scale(0, 3.6, H - m.b, m.t); let g = K.axes(W, H, m, xs, ys, { xl: "finishing multiplier θ", yt: [] }); let a = "", b = ""; for (let x = 0.02; x <= 3; x += 0.01) { a += (a ? "L" : "M") + xs(x) + " " + ys(M.gammaPdf(x, post.a, post.b)); b += (b ? "L" : "M") + xs(x) + " " + ys(M.gammaPdf(x, post.a0, post.b0)); } g += `<path d="${b}" fill="none" stroke="rgba(238,244,234,.35)" stroke-dasharray="5 4"/><path d="${a}" fill="none" stroke="${LIME}" stroke-width="3"/><line x1="${xs(2.51)}" x2="${xs(2.51)}" y1="${m.t}" y2="${H - m.b}" stroke="${CORAL}" stroke-width="2"/><text x="${W - m.r}" y="${m.t + 8}" text-anchor="end" style="font:900 26px var(--disp)" fill="${LIME}">${G.toFixed(0)} G / ${X.toFixed(1)} xG → ${post.mean.toFixed(2)}×</text>`; return S(W, H, g); }, 6000, 40); } });

  stat({ id: "zscore", name: "Z-scores & percentiles", tag: "core", data: ["l3"], train: "l3-4",
    def: "How far from ==the group's average==, on one shared scale.",
    formula: "z = (x − mean) / sd\npercentile = rank within group ÷ group size × 100",
    pills: [["+2.2", "Yamal xA z-score"], ["98th", "percentile"]],
    why: "Radars, similarity and ratings all need it.",
    pitfall: "Only compare within the same position.",
    viz: (el, D) => { const P = DH().l3players(D).filter((x) => x.pos === "W"); const v = P.map((x) => x.xa), mu = M.mean(v), sd = M.std(v); const show = ["Lamine Yamal", "Jamal Musiala", "Ousmane Dembélé", "Nico Williams", "Vinícius Júnior", "Bukayo Saka"].map((n) => P.find((x) => x.name === n)).filter(Boolean); return anim(el, (W, H, p, ms) => { const pl = show[Math.floor(ms / 2500) % show.length]; const m = { l: 30, r: 14, t: 34, b: 36 }; const mx = Math.max(...v); const xs = K.scale(0, mx * 1.05, m.l, W - m.r); const nb = 16, bins = new Array(nb).fill(0); v.forEach((x) => bins[Math.min(nb - 1, Math.floor(x / (mx * 1.05) * nb))]++); const ys = K.scale(0, Math.max(...bins), H - m.b, m.t); let g = K.axes(W, H, m, xs, ys, { xl: "xA per 90 · 100 wingers", yt: [] }); bins.forEach((c, i) => { const x0 = xs(i * mx * 1.05 / nb), x1 = xs((i + 1) * mx * 1.05 / nb); g += `<rect x="${x0 + 1}" y="${ys(c)}" width="${x1 - x0 - 2}" height="${ys(0) - ys(c)}" rx="2" fill="rgba(238,244,234,.3)"/>`; }); const z = (pl.xa - mu) / sd, pc = M.pctRank(v, pl.xa); g += `<line x1="${xs(pl.xa)}" x2="${xs(pl.xa)}" y1="${m.t}" y2="${H - m.b}" stroke="${LIME}" stroke-width="3"/><text x="${W - m.r}" y="${m.t - 8}" text-anchor="end" style="font:900 24px var(--disp)" fill="${LIME}">${esc(pl.name)} · ${pl.xa.toFixed(2)} · z ${z >= 0 ? "+" : ""}${z.toFixed(1)} · ${Math.round(pc)}th pct</text>`; return S(W, H, g); }, 2500 * 6, 20); } });

  stat({ id: "similarity", name: "Cosine similarity", tag: "method", data: ["l3"], train: "l3-5",
    def: "Two players are alike when their profiles ==point the same way==.",
    formula: "cos θ = (a · b) / (|a| |b|)",
    pills: [["1.0", "identical style"], ["0", "unrelated"]],
    why: "Powers every 'find me the next…' search.",
    pitfall: "Same shape, not the same level.",
    viz: (el, D) => { const P = DH().l3players(D).filter((x) => x.pos === "W"); const k = P.map((x) => x.key_passes), c = P.map((x) => x.progressive_carries); const mk = M.mean(k), sk = M.std(k), mc = M.mean(c), sc = M.std(c); const z = (x) => [(x.key_passes - mk) / sk, (x.progressive_carries - mc) / sc]; const A = P.find((x) => x.name === "Lamine Yamal") || P[0]; const others = P.filter((x) => x !== A).sort((a, b) => b.minutes - a.minutes).slice(0, 8); return anim(el, (W, H, p, ms) => { const B = others[Math.floor(ms / 2500) % others.length]; const cx = W / 2, cy = H / 2 + 10, R = Math.min(W, H) / 2 - 50; const za = z(A), zb = z(B); const sc2 = R / 3.2; const cos = (za[0] * zb[0] + za[1] * zb[1]) / (Math.hypot(...za) * Math.hypot(...zb)); let g = `<line x1="${cx - R}" x2="${cx + R}" y1="${cy}" y2="${cy}" stroke="rgba(238,244,234,.2)"/><line x1="${cx}" x2="${cx}" y1="${cy - R}" y2="${cy + R}" stroke="rgba(238,244,234,.2)"/><text x="${cx + R}" y="${cy - 6}" text-anchor="end" fill="#a2b8a8" font-size="11">key passes (z)</text><text x="${cx + 6}" y="${cy - R + 10}" fill="#a2b8a8" font-size="11">prog. carries (z)</text>`; const tip = (v) => [cx + v[0] * sc2, cy - v[1] * sc2]; const [ax, ay] = tip(za), [bx, by0] = tip(zb); const by = Math.abs(ay - by0) < 18 && Math.abs(ax - bx) < 150 ? (by0 >= ay ? ay + 18 : ay - 18) : by0; for (const [v, col, n, ly] of [[za, LIME, A.name, ay], [zb, CORAL, B.name, by]]) { const [tx] = tip(v); const right = tx < W - 120; g += `<line x1="${cx}" y1="${cy}" x2="${tx}" y2="${cy - v[1] * sc2}" stroke="${col}" stroke-width="3.5" marker-end="url(#ah)"/><text x="${right ? tx + 8 : tx - 8}" y="${ly}" text-anchor="${right ? "start" : "end"}" fill="${col}" font-size="13" font-weight="700" class="lbl">${esc(n)}</text>`; } g += `<text x="16" y="${H - 16}" style="font:900 30px var(--disp)" fill="${CHALK}">cos θ = ${cos.toFixed(2)}</text>`; return S(W, H, DH().DEFS + g); }, 2500 * 8, 20); } });

  stat({ id: "clustering", name: "Clustering", tag: "model", data: ["l7"], train: "l7-1",
    def: "PCA squashes the features; k-means ==groups teams by style==.",
    formula: "k-means: assign → recompute centroids → repeat until stable\nsilhouette: how much closer a point is to its cluster than the next",
    pills: [["120", "teams"], ["3", "archetypes"], ["≈0.2", "silhouette"]],
    why: "Finds structure without labels.",
    pitfall: "k-means always finds k groups.",
    viz: (el, D) => { const Sm = DH().styleModel(D); return anim(el, (W, H, p) => { const sx = Sm.sx(W), sy = Sm.sy(H); const step = Math.min(Sm.hist.length - 1, Math.floor(seg(p, 0.05, 0.85) * Sm.hist.length)); const hh = Sm.hist[step]; let g = ""; Sm.rows.forEach((r, i) => { g += `<circle cx="${sx(Sm.xy[i][0])}" cy="${sy(Sm.xy[i][1])}" r="5" fill="${[BLUE, CORAL, AQUA][hh.labels[i]]}" stroke="#06110b"/>`; }); hh.centers.forEach((c, k) => { const [x, y] = Sm.proj(c); g += `<circle cx="${sx(x)}" cy="${sy(y)}" r="15" fill="none" stroke="${[BLUE, CORAL, AQUA][k]}" stroke-width="3"/>`; }); g += `<text x="12" y="${H - 14}" style="font:900 34px var(--disp)" fill="${LIME}">k-means iteration ${step + 1}</text>`; return S(W, H, g); }, 6000, 20); } });

  // ================================================================== DATA SOURCES
  const DS = [];
  const src = (o) => DS.push({ sec: "data", ...o });
  src({ id: "types", name: "Event, 360, tracking", tag: "overview", data: ["l5", "l4", "l6"], train: "l1-1",
    def: "Event = the ball. 360 = ==who's in shot==. Tracking = everyone, always.",
    formula: "event ~3,500 rows/match · 360 ~3,500 frames × ~15 players · tracking ~140,000 frames × 23 objects",
    pills: [["3,500", "events"], ["~15", "players per 360 frame"], ["140k", "tracking frames"]],
    why: "Your question picks the data.",
    pitfall: "Don't pay for tracking you don't need.",
    viz: (el, D) => { const s = D.l5.sequence, f = D.l4.famous.find((x) => x.label.startsWith("Messi's")) || D.l4.famous[0], F = DH().clip(D); return anim(el, (W, H, p, ms) => { const mode = Math.floor(ms / 5000) % 3, q = (ms % 5000) / 5000; const lab = ["EVENT DATA · the Di María counter", "FREEZE FRAME · Messi 108'", "TRACKING · Metrica game 2"][mode]; let body; if (mode === 0) body = pitch(W, H - 30, "sb", "full", (P) => s.slice(0, Math.ceil(q * s.length)).map((a) => DH().arrow(P, a.x, a.y, a.ex, a.ey, "#7cc0f5", 2.2, 1) + DH().dot(P, a.x, a.y, 4, BLUE)).join("")); else if (mode === 1) body = pitch(W, H - 30, "sb", "vhalf", (P) => f.frame.slice(0, Math.ceil(q * 1.5 * f.frame.length)).map((r) => DH().dot(P, r.x, r.y, 8, r.tm ? "rgba(124,192,245,.7)" : r.gk ? GOLD : CORAL, 'stroke="#06110b"')).join("") + DH().dot(P, f.x, f.y, 8, CHALK, 'stroke="#06110b" stroke-width="2"')); else body = pitch(W, H - 30, "tr", "full", (P) => DH().trackMarks(P, F[Math.floor(q * (F.length - 1))], {})); return `<div style="font:700 13px var(--mono);color:#c8ff2e;height:30px">${esc(lab)}</div>` + body; }, 15000, 13); } });
  const CAT = [
    ["StatsBomb Open Data", "Event + 360", "free (non-commercial)", "Full seasons, World Cups, Euros, women's football; 360 for recent tournaments.", "This lab's backbone (Levels 1–5).", "github.com/statsbomb/open-data"],
    ["Metrica Sports sample", "Tracking + events", "free", "3 anonymised matches at 25 fps, events synced to frames.", "Level 6: velocities, pitch control.", "github.com/metrica-sports/sample-data"],
    ["SkillCorner Open Data", "Broadcast tracking", "free (credit)", "10 A-League 2024/25 matches at 10 fps, dynamic events, EPV, body pose for 2.", "Benchmark your pitch control.", "github.com/SkillCorner/opendata"],
    ["PFF FC World Cup 2022", "Event + tracking", "free (registration)", "All 64 matches of Qatar 2022.", "Compare providers on one tournament.", "PFF FC website"],
    ["Wyscout public dataset", "Event", "CC BY 4.0", "~1,900 matches: 2017/18 top-5 leagues, WC 2018, Euro 2016.", "League-wide models.", "figshare (Pappalardo et al., 2019)"],
    ["Understat", "Shot xG", "personal use", "Top-5 leagues + Russia since 2014/15.", "Multi-season finishing studies.", "soccerdata / understat package"],
    ["FBref", "Aggregates", "personal use", "Season and match stats for many leagues.", "Quick screening.", "soccerdata (rate-limit politely)"],
    ["football-data.co.uk", "Results + xG + odds", "free", "20+ leagues since the 1990s; shots and match xG for the current season, updated weekly.", "Level 8 and the weekly round review.", "CSV downloads"],
    ["Transfermarkt datasets", "Values + transfers", "open dataset", "Market values, transfers, appearances.", "Value-for-money recruitment.", "transfermarkt-datasets project"],
    ["ClubElo", "Ratings", "free API", "Daily Elo for European clubs.", "Strength-of-schedule adjustments.", "api.clubelo.com"],
    ["SoccerNet", "Video + labels", "NDA for video", "Broadcast video with action, tracking and calibration labels.", "Build tracking from video (CV).", "soccer-net.org"],
  ];
  src({ id: "catalogue", name: "Where to get data", tag: "catalogue", data: [], train: "l1-1",
    def: "Eleven sources worth knowing, ==from free events to video==.",
    formula: "start: StatsBomb + Metrica → add one source per project, only when a question needs it",
    pills: [["11", "sources"], ["3", "used here"]],
    why: "Knowing what exists is half the job.",
    pitfall: "Collecting data instead of answering questions.",
    viz: (el) => { const box = h("div", { class: "card", style: { height: "100%", overflow: "auto" } }); el.append(box); let open = -1; const paint = () => { box.innerHTML = ""; CAT.forEach((c, i) => { const r = h("button", { type: "button", class: "mv" + (open === i ? " ok" : ""), style: { width: "100%", textAlign: "left", cursor: "pointer", display: "grid", gridTemplateColumns: "minmax(0,1.4fr) minmax(0,1fr) minmax(0,1fr)", gap: "8px" } }, h("b", {}, c[0]), h("span", { class: "pill" }, c[1]), h("span", { class: "hint" }, c[2])); r.onclick = () => { open = open === i ? -1 : i; paint(); }; box.append(r); if (open === i) box.append(h("div", { class: "tip", style: { margin: "0 0 8px" } }, `${c[3]} Best for: ${c[4]} Where: ${c[5]}.`)); }); }; paint(); return { destroy() {} }; } });
  src({ id: "rates", name: "Frame rates", tag: "tracking", data: ["l6"], train: "l6-1",
    def: "Same ball, three feeds: ==25 fps, 10 fps, or just the touches==.",
    formula: "positions per second: 25 vs 10 vs ~0.5",
    pills: [["25", "optical fps"], ["10", "broadcast fps"], ["~0.5", "events a second"]],
    why: "Frame rate decides what you can measure.",
    pitfall: "Broadcast tracking guesses off-camera players.",
    viz: (el, D) => { const F = DH().clip(D).filter((f) => f.ball.x != null); return anim(el, (W, H, p) => { const n = Math.floor(p * F.length); const lanes = [["25 fps optical", 1], ["10 fps broadcast", 3], ["event data", 25]]; const lh = H / 3; let g = ""; lanes.forEach(([lab, stp], i) => { const P = K.projector(W, lh - 22, "tr", "full", 4); g += `<g transform="translate(0,${i * lh + 20})">${K.pitchMarkup(P, { stripes: false })}`; for (let k = 0; k < n; k += stp) { const [x, y] = P.map(F[k].ball.x, F[k].ball.y); g += `<circle cx="${x}" cy="${y}" r="${stp > 20 ? 5 : 2.5}" fill="${stp > 20 ? GOLD : LIME}"/>`; } g += `</g><text x="6" y="${i * lh + 14}" fill="#a2b8a8" font-size="12" font-family="JetBrains Mono">${lab}</text>`; }); return S(W, H, g); }, 8000, 20); } });
  src({ id: "funnel", name: "The scouting funnel", tag: "aggregates", data: [], train: "l3-5",
    def: "Clubs narrow ==40,000 players to 5==, cheap data first.",
    formula: "aggregates → event metrics → tracking & video → live scouting → decision",
    pills: [["40k", "players"], ["5", "on the director's desk"]],
    why: "Saves the scouts' time.",
    pitfall: "League strength and role change everything.",
    viz: (el) => anim(el, (W, H, p) => { const st = [["Players in covered leagues", 40000], ["Pass aggregate filters", 3000], ["Event-metric profile", 300], ["Tracking + video", 30], ["Live scouting", 5]]; let g = ""; const bh = (H - 30) / st.length - 10; st.forEach(([lab, n], i) => { const t = seg(p, i * 0.15, i * 0.15 + 0.3), w = (W - 40) * Math.max(0.12, Math.log10(n) / Math.log10(40000)) * t; const x = (W - w) / 2, y = 10 + i * (bh + 10); g += `<rect x="${x}" y="${y}" width="${w}" height="${bh}" rx="8" fill="${i === st.length - 1 ? LIME : `rgba(200,255,46,${0.12 + i * 0.12})`}"/><text x="${W / 2}" y="${y + bh / 2 + 6}" text-anchor="middle" style="font:800 ${Math.min(20, bh * 0.45)}px var(--disp)" fill="${i >= 3 ? "#06110b" : CHALK}">${t > 0.5 ? esc(lab) + " · " + n.toLocaleString() : ""}</text>`; }); return S(W, H, g); }, 6000, 30) });
  const QS = [["How did a match unfold?", [0, 1]], ["Who creates the most chances in a league?", [0, 4, 6]], ["Is a player's finishing real?", [0, 5]], ["How does a team press?", [0, 2]], ["Which runs create space?", [1, 2, 3]], ["Who should we sign for the money?", [0, 8, 6]], ["Will we win on Saturday?", [7, 9]]];
  src({ id: "which", name: "Which data for which question", tag: "decision", data: [], train: "l3-1",
    def: "Start from ==the question==, then pick the cheapest data that answers it.",
    formula: "question → data type → source → method",
    pills: [["7", "club questions"], ["11", "sources"]],
    why: "The first thing a head of analytics asks.",
    pitfall: "Starting from a dataset and hunting for questions.",
    viz: (el) => { const box = h("div", { class: "whichv" }); el.append(box); let qi = 0; const paint = () => { const [q, ss] = QS[qi]; box.innerHTML = `<div class="wq"><span class="cnt">${qi + 1} / ${QS.length}</span><b>${esc(q)}</b></div><div class="wsrc">${CAT.map((c, j) => `<span class="pl ${ss.includes(j) ? "lime on" : "off"}"><b>${ss.includes(j) ? "✓" : "·"}</b>${esc(c[0])}</span>`).join("")}</div><div class="wdots">${QS.map((_, i) => `<button type="button" data-i="${i}" class="${i === qi ? "on" : ""}" aria-label="Question ${i + 1}"></button>`).join("")}</div>`; }; box.onclick = (e) => { const i = e.target.dataset && e.target.dataset.i; if (i != null) { qi = +i; paint(); } }; paint(); const timer = RM ? 0 : setInterval(() => { qi = (qi + 1) % QS.length; paint(); }, 2600); return { destroy() { clearInterval(timer); } }; } });
  src({ id: "ethics", name: "Licences & ethics", tag: "rules", data: [], train: "l1-1",
    def: "==Credit the provider==, respect the licence, treat tracking as personal data.",
    formula: "credit · non-commercial · cache · GDPR · careful claims",
    pills: [["credit", "on every chart"], ["GDPR", "covers tracking"]],
    why: "It's a small industry. People notice.",
    pitfall: "Big claims about players from 300 minutes.",
    viz: (el) => anim(el, (W, H, p) => { const rules = ["Credit the provider on every chart", "Non-commercial means portfolio, blog, research", "Cache downloads: hit each server once", "Tracking data is personal data (GDPR)", "Be careful with claims about individuals"]; let g = ""; rules.forEach((r, i) => { const t = seg(p, i * 0.12, i * 0.12 + 0.2), y = 20 + i * ((H - 40) / 5); g += `<circle cx="22" cy="${y + 14}" r="13" fill="${t > 0.5 ? LIME : "rgba(238,244,234,.12)"}"/><text x="22" y="${y + 19}" text-anchor="middle" font-weight="700" fill="#06110b">${t > 0.5 ? "✓" : ""}</text><text x="48" y="${y + 20}" style="font:800 ${Math.min(22, H / 16)}px var(--disp)" fill="${CHALK}" opacity="${0.3 + 0.7 * t}">${esc(r)}</text>`; }); return S(W, H, g); }, 6000, 30) });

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
  car({ id: "roles", name: "The jobs", tag: "map", data: [], train: "l1-1",
    def: "Six jobs, ==six different skill mixes==.",
    formula: "skills scale: 1 (helpful) to 5 (core)",
    pills: [["6", "roles"], ["1–5", "skill scale"]],
    why: "Aim at a role, not 'analytics'.",
    pitfall: "The wrong portfolio for the role.",
    viz: (el) => anim(el, (W, H, p, ms) => { const r = ROLES[Math.floor(ms / 3500) % ROLES.length], q = seg((ms % 3500) / 3500, 0, 0.4); let g = `<text x="0" y="34" style="font:900 34px var(--disp)" fill="${LIME}">${esc(r[0]).toUpperCase()}</text><text x="0" y="58" fill="#a2b8a8" font-size="13.5">${esc(r[2])}</text>`; const bh = Math.min(28, (H - 90) / SKILLS.length - 8); SKILLS.forEach((s, i) => { const y = 76 + i * (bh + 8), w = (W - 200) * r[1][i] / 5 * q; g += `<text x="0" y="${y + bh / 2 + 4}" fill="${CHALK}" font-size="13">${esc(s)}</text><rect x="170" y="${y}" width="${W - 200}" height="${bh}" rx="4" fill="rgba(238,244,234,.06)"/><rect x="170" y="${y}" width="${w}" height="${bh}" rx="4" fill="${LIME}"/>`; }); return S(W, H, g); }, 3500 * 6, 30) });
  car({ id: "skills", name: "Your skills", tag: "you", data: [], train: "l1-1",
    def: "Rate yourself, ==pick a role==, see the gaps.",
    formula: "gap = target level − your level (only positive gaps shown)",
    pills: [["6", "skills"], ["3", "next moves"]],
    why: "Practise what closes the gap.",
    pitfall: "Rate what you've built, not what you've read.",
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
  car({ id: "plan", name: "12-month plan", tag: "plan", data: [], train: "l1-1",
    def: "Four quarters, ==each with a gate== to pass.",
    formula: "Q1 L1–3 · Q2 L4–5 + pipelines · Q3 L6 + one new source · Q4 frontier capstone + copilot",
    pills: [["5 h", "a week"], ["4", "gates"]],
    why: "Gates keep you honest.",
    pitfall: "Still setting up tools in month three.",
    viz: (el) => anim(el, (W, H, p) => { const Q = [["Q1", "Levels 1–3", "Match report + shortlist note"], ["Q2", "Levels 4–5", "xG write-up · Leicester value post"], ["Q3", "Level 6 + SkillCorner", "Pitch-control explainer"], ["Q4", "Level 7 capstone", "Analyst copilot with evals"]]; const rh = Math.min(110, (H - 50) / 4), t = seg(p, 0, 0.85) * 3; let g = `<line x1="30" x2="30" y1="30" y2="${30 + rh * 3}" stroke="rgba(200,255,46,.2)" stroke-width="5" stroke-linecap="round"/><line x1="30" x2="30" y1="30" y2="${30 + rh * t}" stroke="${LIME}" stroke-width="5" stroke-linecap="round"/>`; Q.forEach(([q, a, b], i) => { const on = t >= i - 0.01, y = 30 + i * rh; g += `<circle cx="30" cy="${y}" r="17" fill="${on ? LIME : "#0d2a1b"}" stroke="${LIME}" stroke-width="2"/><text x="30" y="${y + 6}" text-anchor="middle" style="font:400 17px var(--board)" fill="${on ? "#06110b" : LIME}">${q}</text><text x="62" y="${y + 2}" style="font:400 ${Math.min(26, W / 14)}px var(--disp)" fill="${on ? CHALK : "#6d8a76"}">${esc(a).toUpperCase()}</text><text x="62" y="${y + 24}" fill="${on ? "#a2b8a8" : "#6d8a76"}" font-size="13.5">gate: ${esc(b)}</text>`; }); return S(W, H, g); }, 7000, 30) });
  car({ id: "portfolio", name: "Your portfolio", tag: "output", data: [], train: "l1-5",
    def: "==Five public pieces== beat any certificate.",
    formula: "1 match report · 2 recruitment shortlist · 3 xG write-up · 4 player-value deep dive · 5 tracking explainer",
    pills: [["5", "pieces"], ["1", "chart each"]],
    why: "Hiring managers read work, not CVs.",
    pitfall: "Ten half-finished notebooks.",
    viz: (el) => anim(el, (W, H, p, ms) => { const P = [["Match report", "Did the 3–3 reflect the chances?", "l1-5"], ["Shortlist", "A ball-progressing centre-back for €8m", "l3-5"], ["xG write-up", "What freeze frames add to xG", "l4-4"], ["Player value", "Leicester 2015/16: who mattered most?", "l5-5"], ["Tracking", "Pitch control on one goal", "l6-3"]]; const i = Math.floor(ms / 2800) % P.length, q = seg((ms % 2800) / 2800, 0, 0.3); const w = Math.min(W - 40, 520), x = (W - w) / 2, y = 20; let g = `<rect x="${x}" y="${y}" width="${w}" height="${H - 40}" rx="16" fill="#0d2a1b" stroke="${LIME}" stroke-opacity="${q}"/><text x="${x + 20}" y="${y + 34}" fill="${LIME}" font-size="12" font-family="JetBrains Mono">PIECE ${i + 1} OF 5 · ${esc(P[i][0]).toUpperCase()}</text><text x="${x + 20}" y="${y + 74}" style="font:900 30px var(--disp)" fill="${CHALK}">${esc(P[i][1])}</text>`; for (let k = 0; k < 6; k++) g += `<rect x="${x + 20 + k * (w - 40) / 6}" y="${y + H - 40 - 60 - 30 * Math.abs(Math.sin(k + i))}" width="${(w - 40) / 6 - 8}" height="${30 * Math.abs(Math.sin(k + i)) + 20}" rx="4" fill="rgba(200,255,46,${0.25 + 0.1 * k})"/>`; g += `<text x="${x + 20}" y="${y + H - 54}" fill="#a2b8a8" font-size="12">one chart · one claim · one caveat · "Data: StatsBomb Open Data"</text>`; return S(W, H, g); }, 2800 * 5, 30) });
  car({ id: "community", name: "Where analysts hang out", tag: "network", data: [], train: "l1-1",
    def: "Where ==practitioners share work==, and notice yours.",
    formula: "watch talks · contribute one PR · publish monthly · go to one event",
    pills: [["4", "conferences"], ["3", "open-source projects"]],
    why: "Most hires come through people.",
    pitfall: "Lurking. Post something every month.",
    viz: (el) => anim(el, (W, H, p) => { const N = [["Conferences", "Sloan · StatsBomb · Stats Perform Pro Forum · MLSA"], ["Open source", "mplsoccer · kloppy · socceraction"], ["Communities", "PySport · Friends of Tracking"], ["Publishing", "LinkedIn · a blog · GitHub Pages"]]; const cx = W / 2, cy = H / 2, R = Math.min(W, H) / 2 - 70; let g = `<circle cx="${cx}" cy="${cy}" r="38" fill="${LIME}"/><text x="${cx}" y="${cy + 6}" text-anchor="middle" style="font:900 20px var(--disp)" fill="#06110b">YOU</text>`; N.forEach(([a, b], i) => { const ang = -Math.PI / 2 + i * Math.PI / 2 + p * Math.PI * 2 * 0.15, x = cx + Math.cos(ang) * R, y = cy + Math.sin(ang) * R; g += `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="rgba(200,255,46,.35)" stroke-width="2"/><circle cx="${x}" cy="${y}" r="30" fill="#0d2a1b" stroke="${LIME}"/><text x="${x}" y="${y + 5}" text-anchor="middle" style="font:800 13px var(--disp)" fill="${CHALK}">${esc(a).toUpperCase()}</text><text x="${x}" y="${y + 48}" text-anchor="middle" fill="#a2b8a8" font-size="11">${esc(b)}</text>`; }); return S(W, H, g); }, 12000, 30) });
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
    def: "Eight likely questions, ==with strong answers==.",
    formula: "answer = definition + real number + caveat + what you'd do next",
    pills: [["8", "questions"], ["4", "parts to a good answer"]],
    why: "Interviews test judgement.",
    pitfall: "Definitions without a real example.",
    viz: (el) => { const g = h("div", { style: { height: "100%", overflow: "auto", display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(230px,1fr))", gap: "10px", alignContent: "start" } }); el.append(g); IQ.forEach(([q, a]) => { let open = false; const c = h("button", { type: "button", class: "card", style: { textAlign: "left", cursor: "pointer", minHeight: "120px" } }); const paint = () => { c.innerHTML = ""; c.append(h("div", { style: { font: "800 18px/1.15 var(--disp)", textTransform: "uppercase" } }, q)); c.append(open ? h("p", { style: { margin: "8px 0 0", color: "#c8ff2e", fontSize: "14px" } }, a) : h("p", { class: "hint", style: { margin: "8px 0 0" } }, "Click to reveal")); }; c.onclick = () => { open = !open; paint(); }; paint(); g.append(c); }); return { destroy() {} }; } });

  const SECTIONS = [["terms", "Lingo", T], ["stats", "Stats", ST], ["data", "Data", DS], ["career", "Career", CR]];
  const mk = (s) => esc(s).replace(/==(.+?)==/g, "<mark>$1</mark>");
  const plain = (s) => String(s).replace(/==/g, "");

  // ================================================================== mode
  window.LEARN = {
    mount(el, APP, sub) {
      let viz = null;
      const show = async (sub) => {
        const [secId, topicId] = (sub || "terms").split("-");
        const sec = SECTIONS.find((s) => s[0] === secId) || SECTIONS[0];
        const topic = sec[2].find((t) => t.id === topicId) || sec[2][0];
        await Promise.all((topic.data || []).map(APP.load)); // some topics read their numbers from the data
        if (viz && viz.destroy) viz.destroy();
        viz = null;
        el.innerHTML = "";
        const tabs = h("div", { class: "subtabs" }, ...SECTIONS.map(([id, name, list]) => { const b = h("button", { type: "button", class: id === sec[0] ? "on" : "" }, name, h("span", { class: "cnt" }, String(list.length))); b.onclick = () => APP.nav(`learn-${id}`); return b; }));
        el.append(h("div", { class: "subhead" }, h("h1", {}, "Playbook"), tabs));
        const wrap = h("div", { class: "learn" });
        el.append(wrap);
        const list = h("div", { class: "tlist" });
        const search = h("input", { type: "text", placeholder: "Search…", "aria-label": "Search topics" });
        const items = h("div", { class: "items" });
        list.append(search, items);
        const paintList = () => {
          items.innerHTML = "";
          const q = search.value.toLowerCase();
          sec[2].filter((t) => !q || t.name.toLowerCase().includes(q) || plain(t.def).toLowerCase().includes(q)).forEach((t) => {
            const b = h("button", { type: "button", class: "titem" + (t === topic ? " on" : "") }, h("span", { class: "ok" + (APP.isMarked("learn_" + t.id) ? " y" : "") }), h("span", { class: "tn" }, t.name), h("span", { class: "tg" }, t.tag));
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
        tv.append(h("div", { class: "tvh" }, h("div", { class: "tkick" }, h("span", { class: "tag" }, topic.tag), h("span", { class: "cnt" }, `${idx + 1} / ${sec[2].length}`)), nav), tvb);
        const tx = h("div", { class: "tx" },
          h("h2", {}, topic.name),
          h("p", { class: "def", html: mk(topic.def) }),
          topic.pills && topic.pills.length ? h("div", { class: "stats" }, ...topic.pills.map(([v, l]) => h("div", { class: "stat" }, h("b", { class: v.length > 11 ? "xs" : v.length > 7 ? "sm" : "" }, v), h("span", {}, l)))) : null,
          h("div", { class: "formula" }, h("span", { class: "fl" }, "The maths"), topic.formula),
          h("div", { class: "co why" }, h("i", {}, "✓"), h("span", {}, topic.why)),
          h("div", { class: "co warn" }, h("i", {}, "!"), h("span", {}, topic.pitfall)),
          h("div", { class: "tbtns" },
            K.btn("Try the drill →", () => APP.nav(topic.train), "go"),
            K.btn("Ask the coach", () => APP.openCoach())));
        det.append(tv, tx);
        wrap.append(list, det);
        APP.setCoach(() => ({ where: `Playbook → ${sec[1]} → "${topic.name}"`, about: `${plain(topic.def)} Formula: ${topic.formula}. Numbers: ${(topic.pills || []).map((p) => p.join(" ")).join("; ")}. Why: ${topic.why} Watch out: ${topic.pitfall}`, state: {} }));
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
  window.LEARN_KIT = { anim, seg };
})();
