/* Matchday Lab · component kit: DOM helpers, pitch renderer, charts, controls, code highlighter. */
(function () {
  const K = (window.K = {});

  // ------------------------------------------------------------------ basics
  K.esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  K.h = (tag, attrs = {}, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === "class") el.className = v;
      else if (k === "text") el.textContent = v;
      else if (k === "html") el.innerHTML = v;
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (k === "style" && typeof v === "object") for (const [sk, sv] of Object.entries(v)) { if (sk.startsWith("--")) el.style.setProperty(sk, sv); else el.style[sk] = sv; }
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const c of kids.flat()) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
    return el;
  };
  K.fmt = (v, d = 2) => (v == null || Number.isNaN(v) ? "–" : Number(v).toFixed(d));
  K.pct = (v, d = 0) => (v == null ? "–" : (v * 100).toFixed(d) + "%");
  K.clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  K.lin = (d0, d1, r0, r1) => (v) => r0 + ((v - d0) / (d1 - d0 || 1)) * (r1 - r0);
  K.debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  K.raf = (fn) => { let q = false; return (...a) => { if (q) return; q = true; requestAnimationFrame(() => { q = false; fn(...a); }); }; };
  K.niceTicks = (lo, hi, n = 5) => {
    const span = hi - lo || 1, step0 = span / n, mag = 10 ** Math.floor(Math.log10(step0));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= n) || mag * 10;
    const out = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(10));
    return out;
  };

  // ------------------------------------------------------------------ controls
  K.slider = ({ label, min, max, step = 1, value, fmt = (v) => v, onInput, id }) => {
    const out = K.h("output", { class: "sv" }, fmt(value));
    const inp = K.h("input", { type: "range", min, max, step, value, id, "aria-label": label });
    inp.addEventListener("input", () => { out.textContent = fmt(+inp.value); onInput && onInput(+inp.value); });
    const wrap = K.h("label", { class: "ctl slider" }, K.h("span", { class: "cl" }, label), inp, out);
    wrap.set = (v) => { inp.value = v; out.textContent = fmt(+v); };
    wrap.input = inp;
    return wrap;
  };
  K.seg = ({ label, options, value, onChange }) => {
    const wrap = K.h("div", { class: "ctl seg", role: "radiogroup", "aria-label": label || "" });
    if (label) wrap.append(K.h("span", { class: "cl" }, label));
    const box = K.h("div", { class: "segbox" });
    const btns = options.map((o) => {
      const [v, t] = Array.isArray(o) ? o : [o, o];
      const b = K.h("button", { type: "button", role: "radio", "aria-checked": String(v === value), class: v === value ? "on" : "" }, t);
      b.onclick = () => { wrap.set(v); onChange && onChange(v); };
      b._v = v;
      return b;
    });
    box.append(...btns);
    wrap.append(box);
    wrap.set = (v) => btns.forEach((b) => { b.classList.toggle("on", b._v === v); b.setAttribute("aria-checked", String(b._v === v)); });
    return wrap;
  };
  K.select = ({ label, options, value, onChange }) => {
    const sel = K.h("select", { "aria-label": label });
    for (const o of options) {
      const [v, t] = Array.isArray(o) ? o : [o, o];
      sel.append(K.h("option", { value: v, selected: v === value }, t));
    }
    sel.onchange = () => onChange && onChange(sel.value);
    const wrap = K.h("label", { class: "ctl" }, K.h("span", { class: "cl" }, label), sel);
    wrap.set = (v) => (sel.value = v);
    return wrap;
  };
  K.search = ({ label, items, value, onPick, placeholder }) => {
    const id = "dl" + Math.random().toString(36).slice(2, 8);
    const dl = K.h("datalist", { id }, ...items.map((t) => K.h("option", { value: t })));
    const inp = K.h("input", { type: "text", list: id, value: value || "", placeholder: placeholder || "Search…", "aria-label": label, autocomplete: "off" });
    const pick = () => { if (items.includes(inp.value)) onPick(inp.value); };
    inp.addEventListener("change", pick);
    inp.addEventListener("input", () => { if (items.includes(inp.value)) onPick(inp.value); });
    const wrap = K.h("label", { class: "ctl search" }, K.h("span", { class: "cl" }, label), inp, dl);
    wrap.set = (v) => (inp.value = v);
    return wrap;
  };
  K.btn = (text, onClick, cls = "") => K.h("button", { type: "button", class: "btn " + cls, onclick: onClick }, text);
  K.toggle = ({ label, value, onChange }) => {
    const b = K.h("button", { type: "button", class: "tog" + (value ? " on" : ""), "aria-pressed": String(!!value) }, label);
    b.onclick = () => { value = !value; b.classList.toggle("on", value); b.setAttribute("aria-pressed", String(value)); onChange && onChange(value); };
    b.set = (v) => { value = v; b.classList.toggle("on", v); b.setAttribute("aria-pressed", String(!!v)); };
    return b;
  };

  // ------------------------------------------------------------------ resize-driven svg mounts
  K.mount = (el, draw) => {
    let last = "";
    const run = () => {
      const W = el.clientWidth, H = el.clientHeight;
      if (!W || !H) return;
      const svg = draw(W, H);
      if (svg !== last) { el.innerHTML = svg; last = svg; }
    };
    const ro = new ResizeObserver(K.raf(run));
    ro.observe(el);
    return { redraw: () => { last = ""; run(); }, ro };
  };

  // ------------------------------------------------------------------ pitch
  const SPEC = {
    sb: { L: 120, W: 80, box: [18, 44], six: [6, 20], spot: 12, circle: 10, goal: 8, yDown: true },
    tr: { L: 106, W: 68, box: [16.5, 40.3], six: [5.5, 18.3], spot: 11, circle: 9.15, goal: 7.32, yDown: false },
  };
  K.SPEC = SPEC;

  /** Build a pitch projector for a box W×H.
   *  view: 'full' (horizontal), 'vhalf' (attacking half, goal at top). */
  K.projector = (W, H, kind = "sb", view = "full", pad = 10) => {
    const S = SPEC[kind];
    let s, ox, oy, map, inv, pw, ph;
    if (view === "vhalf") {
      const lenShown = S.L / 2 + 4;
      s = Math.min((W - 2 * pad) / S.W, (H - 2 * pad) / lenShown);
      pw = S.W * s; ph = lenShown * s;
      ox = (W - pw) / 2; oy = (H - ph) / 2 + 4 * s;
      // attacking up: x (length) -> screen y; y -> screen x (y=0 at attacker's left)
      map = (x, y) => [ox + (S.yDown ? y : S.W - y) * s, oy + (S.L - x) * s];
      inv = (px, py) => [S.L - (py - oy) / s, S.yDown ? (px - ox) / s : S.W - (px - ox) / s];
    } else {
      s = Math.min((W - 2 * pad) / S.L, (H - 2 * pad) / S.W);
      pw = S.L * s; ph = S.W * s;
      ox = (W - pw) / 2; oy = (H - ph) / 2;
      map = (x, y) => [ox + x * s, S.yDown ? oy + y * s : oy + (S.W - y) * s];
      inv = (px, py) => [(px - ox) / s, S.yDown ? (py - oy) / s : S.W - (py - oy) / s];
    }
    return { kind, view, S, s, ox, oy, pw, ph, W, H, map, inv };
  };

  K.pitchMarkup = (P, { stripes = true } = {}) => {
    const { S, s, map } = P;
    const cy = S.W / 2;
    const line = (x1, y1, x2, y2) => { const [a, b] = map(x1, y1), [c, d] = map(x2, y2); return `<line x1="${a}" y1="${b}" x2="${c}" y2="${d}"/>`; };
    const rect = (x1, y1, x2, y2, extra = "") => {
      const [a, b] = map(x1, y1), [c, d] = map(x2, y2);
      return `<rect x="${Math.min(a, c)}" y="${Math.min(b, d)}" width="${Math.abs(c - a)}" height="${Math.abs(d - b)}" ${extra}/>`;
    };
    let g = "";
    const half = P.view === "vhalf";
    const x0 = half ? S.L / 2 : 0;
    if (stripes) {
      const n = half ? 6 : 12, step = (S.L - x0) / n;
      for (let i = 0; i < n; i++) g += rect(x0 + i * step, 0, x0 + (i + 1) * step, S.W, `fill="${i % 2 ? "#0f4229" : "#0d3b24"}" stroke="none"`);
    }
    g += `<g fill="none" stroke="rgba(238,244,234,.78)" stroke-width="${Math.max(1, s * 0.22)}">`;
    g += rect(x0, 0, S.L, S.W);
    if (!half) g += line(S.L / 2, 0, S.L / 2, S.W);
    const [ccx, ccy] = map(S.L / 2, cy);
    g += `<circle cx="${ccx}" cy="${ccy}" r="${S.circle * s}"/>`;
    for (const end of half ? [1] : [0, 1]) {
      const gx = end ? S.L : 0, d = end ? -1 : 1;
      g += rect(gx, cy - S.box[1] / 2, gx + d * S.box[0], cy + S.box[1] / 2);
      g += rect(gx, cy - S.six[1] / 2, gx + d * S.six[0], cy + S.six[1] / 2);
      g += rect(gx, cy - S.goal / 2, gx - d * 2.2, cy + S.goal / 2, `fill="rgba(238,244,234,.12)"`);
      const [sx, sy] = map(gx + d * S.spot, cy);
      g += `<circle cx="${sx}" cy="${sy}" r="${Math.max(1.5, s * 0.35)}" fill="rgba(238,244,234,.78)"/>`;
      // penalty arc outside the box
      const r = S.circle, dx = S.box[0] - S.spot, ang = Math.acos(dx / r);
      const p1 = map(gx + d * (S.spot + r * Math.cos(ang)), cy - r * Math.sin(ang));
      const p2 = map(gx + d * (S.spot + r * Math.cos(ang)), cy + r * Math.sin(ang));
      const sweep = (P.view === "vhalf") ? 0 : (end ? 0 : 1);
      g += `<path d="M${p1[0]} ${p1[1]} A${r * s} ${r * s} 0 0 ${sweep} ${p2[0]} ${p2[1]}"/>`;
    }
    const [hx, hy] = map(S.L / 2, cy);
    g += `<circle cx="${hx}" cy="${hy}" r="${Math.max(1.5, s * 0.35)}" fill="rgba(238,244,234,.78)"/>`;
    g += `</g>`;
    return g;
  };

  /** Mount an interactive pitch. draw(P) returns marks markup; returns {redraw, P()} */
  K.pitch = (el, { kind = "sb", view = "full", draw = () => "", under = () => "", pad = 10 } = {}) => {
    let P = null;
    el.classList.add("pitchbox");
    const m = K.mount(el, (W, H) => {
      P = K.projector(W, H, kind, view, pad);
      return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
        <defs><radialGradient id="fl" cx="50%" cy="0%" r="90%"><stop offset="0" stop-color="#fffbe0" stop-opacity=".10"/><stop offset="1" stop-color="#fffbe0" stop-opacity="0"/></radialGradient>
        <marker id="ah" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="context-stroke"/></marker></defs>
        ${K.pitchMarkup(P)}${under(P)}<rect x="0" y="0" width="${W}" height="${H}" fill="url(#fl)" pointer-events="none"/>${draw(P)}</svg>`;
    });
    return { redraw: m.redraw, P: () => P, el };
  };

  /** Pointer dragging over a mounted pitch. handles(): [{id,x,y,r}] in pitch units. */
  K.drag = (el, getP, handles, onMove, onEnd) => {
    let active = null;
    const pt = (e) => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    el.addEventListener("pointerdown", (e) => {
      const P = getP(); if (!P) return;
      const [px, py] = pt(e);
      let best = null, bd = Infinity;
      for (const h of handles()) {
        const [hx, hy] = P.map(h.x, h.y);
        const d = Math.hypot(hx - px, hy - py);
        if (d < Math.max(22, (h.r || 2) * P.s) && d < bd) { best = h; bd = d; }
      }
      if (!best) return;
      active = best.id;
      el.setPointerCapture(e.pointerId);
      el.classList.add("dragging");
      e.preventDefault();
    });
    el.addEventListener("pointermove", (e) => {
      if (active == null) return;
      const P = getP();
      const [px, py] = pt(e);
      let [x, y] = P.inv(px, py);
      x = K.clamp(x, 0, P.S.L); y = K.clamp(y, 0, P.S.W);
      onMove(active, x, y);
    });
    const end = () => { if (active != null) { const a = active; active = null; el.classList.remove("dragging"); onEnd && onEnd(a); } };
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
  };

  // ------------------------------------------------------------------ charts
  /** Greedy label placement: returns fits(x, y, text, size, anchor) that refuses a label overlapping an earlier one. */
  K.labeler = () => {
    const boxes = [];
    return (x, y, text, size = 11, anchor = "middle") => {
      const w = String(text).length * size * 0.58, x0 = anchor === "middle" ? x - w / 2 : anchor === "end" ? x - w : x;
      const b = [x0 - 2, y - size, x0 + w + 2, y + 3];
      if (boxes.some((q) => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1])) return false;
      boxes.push(b);
      return true;
    };
  };
  K.axes = (W, H, m, xs, ys, { xl = "", yl = "", xt, yt, xf = (v) => v, yf = (v) => v } = {}) => {
    let g = `<g class="ax">`;
    for (const v of yt || K.niceTicks(ys.lo, ys.hi, 4)) {
      const y = ys(v);
      g += `<line x1="${m.l}" x2="${W - m.r}" y1="${y}" y2="${y}" class="grid"/><text x="${m.l - 6}" y="${y + 4}" text-anchor="end">${K.esc(yf(v))}</text>`;
    }
    // with a tight bottom margin the centred axis title shares a row with the ticks: drop ticks under it
    const tight = xl && m.b < 34, half = (String(xl).length * 6.8) / 2 + 6, mid = (m.l + W - m.r) / 2;
    for (const v of xt || K.niceTicks(xs.lo, xs.hi, Math.max(2, Math.floor((W - m.l - m.r) / 70)))) {
      const x = xs(v), lab = String(xf(v)), hw = (lab.length * 6.8) / 2;
      if (tight && x + hw > mid - half && x - hw < mid + half) continue;
      g += `<text x="${x}" y="${H - m.b + 16}" text-anchor="middle">${K.esc(lab)}</text>`;
    }
    g += `<line x1="${m.l}" x2="${W - m.r}" y1="${H - m.b}" y2="${H - m.b}" class="base"/>`;
    if (xl) g += `<text x="${(m.l + W - m.r) / 2}" y="${H - 4}" text-anchor="middle" class="al">${K.esc(xl)}</text>`;
    if (yl) g += `<text x="${m.l}" y="${m.t - 8}" class="al">${K.esc(yl)}</text>`;
    return g + `</g>`;
  };
  K.scale = (lo, hi, r0, r1) => { const f = K.lin(lo, hi, r0, r1); f.lo = lo; f.hi = hi; return f; };

  /** Horizontal bar list in HTML: items [{label, value, sub, hi, color}] */
  K.bars = (el, items, { max, fmt = (v) => K.fmt(v), onClick, diverging = false } = {}) => {
    const mx = max ?? Math.max(...items.map((i) => Math.abs(i.value)), 1e-9);
    el.innerHTML = "";
    el.classList.add("bars");
    for (const it of items) {
      const w = (Math.abs(it.value) / mx) * (diverging ? 50 : 100);
      const row = K.h("div", { class: "bar" + (it.hi ? " hi" : "") + (onClick ? " click" : ""), tabindex: onClick ? 0 : null },
        K.h("span", { class: "bl" }, it.label, it.sub ? K.h("small", {}, " " + it.sub) : null),
        K.h("span", { class: "bt" }, K.h("i", { style: diverging ? { width: w + "%", marginLeft: it.value < 0 ? 50 - w + "%" : "50%", background: it.color || "" } : { width: w + "%", background: it.color || "" } })),
        K.h("span", { class: "bv" }, fmt(it.value)));
      if (onClick) { row.onclick = () => onClick(it); row.onkeydown = (e) => { if (e.key === "Enter") onClick(it); }; }
      el.append(row);
    }
  };

  /** Simple data table. cols: [{k, t, f, num}] */
  K.table = (el, cols, rows, { onRow, hiRow } = {}) => {
    const t = K.h("table", { class: "dt" });
    t.append(K.h("thead", {}, K.h("tr", {}, ...cols.map((c) => K.h("th", { class: c.num ? "n" : "" }, c.t)))));
    const tb = K.h("tbody");
    rows.forEach((r, i) => {
      const tr = K.h("tr", { class: (hiRow && hiRow(r, i) ? "hi" : "") + (onRow ? " click" : "") },
        ...cols.map((c) => K.h("td", { class: c.num ? "n" : "" }, c.f ? c.f(r[c.k], r) : r[c.k] ?? "")));
      if (onRow) tr.onclick = () => onRow(r, i);
      tb.append(tr);
    });
    t.append(tb);
    el.innerHTML = "";
    el.append(K.h("div", { class: "scroll" }, t));
  };

  // ------------------------------------------------------------------ code
  const KW = /\b(import|from|as|def|return|for|in|if|else|elif|and|or|not|lambda|with|True|False|None|SELECT|FROM|WHERE|GROUP|BY|ORDER|LIMIT|JOIN|ON|AS|AND|DESC|COUNT|SUM|ROUND|FILTER|CASE|WHEN|THEN|END|WITH)\b/g;
  const commentAt = (ln) => {
    if (/^\s*--/.test(ln)) return ln.indexOf("--");
    let q = null;
    for (let i = 0; i < ln.length; i++) {
      const c = ln[i];
      if (q) { if (c === q) q = null; }
      else if (c === '"' || c === "'") q = c;
      else if (c === "#") return i;
    }
    return -1;
  };
  const hlCode = (raw) => {
    // tokenise strings first so keywords/numbers inside them stay untouched
    const parts = raw.split(/("[^"]*"|'[^']*')/);
    return parts.map((p, i) => {
      if (i % 2) return `<span class="s">${K.esc(p)}</span>`;
      return K.esc(p)
        .replace(KW, '<span class="k">$1</span>')
        .replace(/(?<![\w">-])(\d+(?:\.\d+)?)(?![\w])/g, '<span class="m">$1</span>');
    }).join("");
  };
  K.code = (src) => src.split("\n").map((ln) => {
    const ci = commentAt(ln);
    const code = ci >= 0 ? ln.slice(0, ci) : ln, com = ci >= 0 ? ln.slice(ci) : "";
    return hlCode(code) + (com ? `<span class="c">${K.esc(com)}</span>` : "");
  }).join("\n");
})();
