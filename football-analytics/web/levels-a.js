/* Matchday Lab · Levels 1-3 */
(function () {
  const { h, esc, fmt } = K;
  const LV = (window.LV = {});
  const D = () => window.DATA;
  LV.TEAM = ["#2f9ae8", "#f2602f"];
  LV.TEAMLITE = ["#7cc0f5", "#ff8e66"];
  LV.TC = ["home", "away"];

  // ------------------------------------------------------------------ shared helpers
  LV.events = () => {
    if (LV._ev) return LV._ev;
    const d = D().l1;
    LV._ev = d.events.map((r, i) => ({
      i, type: d.types[r[0]], team: r[1], p: r[2], per: r[3], min: r[4], x: r[5], y: r[6], ex: r[7], ey: r[8],
      out: r[9] == null ? null : d.outcomes[r[9]], xg: r[10], det: r[11] == null ? null : d.details[r[11]],
      rec: r[12], poss: r[13], press: r[14],
    }));
    return LV._ev;
  };
  LV.pname = (i) => (i == null ? "" : D().l1.players[i]?.n || "");
  LV.short = (n) => { const p = String(n || "").split(" "); return p.length > 1 ? p.slice(1).join(" ") : n; };
  LV.flip = (x, y) => [120 - x, 80 - y];
  LV.dot = (P, x, y, r, fill, extra = "") => { const [a, b] = P.map(x, y); return `<circle cx="${a}" cy="${b}" r="${r}" fill="${fill}" ${extra}/>`; };
  LV.arrow = (P, x1, y1, x2, y2, col, w = 1.6, op = 0.85) => {
    const [a, b] = P.map(x1, y1), [c, d] = P.map(x2, y2);
    return `<line x1="${a}" y1="${b}" x2="${c}" y2="${d}" stroke="${col}" stroke-width="${w}" stroke-opacity="${op}" marker-end="url(#ah)"/>`;
  };
  LV.text = (P, x, y, t, extra = "") => { const [a, b] = P.map(x, y); return `<text x="${a}" y="${b}" class="lbl" ${extra}>${esc(t)}</text>`; };
  LV.nearest = (P, items, px, py, getXY, maxPx = 14) => {
    let best = null, bd = maxPx;
    for (const it of items) { const [x, y] = getXY(it); const [a, b] = P.map(x, y); const d = Math.hypot(a - px, b - py); if (d < bd) { bd = d; best = it; } }
    return best;
  };
  LV.hover = (el, fn) => {
    el.addEventListener("pointermove", (e) => { const r = el.getBoundingClientRect(); fn(e.clientX - r.left, e.clientY - r.top); });
  };

  const L1 = {
    id: "l1", name: "Event data fundamentals", short: "Event data", tag: "WC final", data: ["l1"],
    flow: ["Raw JSON", "Flatten", "Events table", "Filter", "Shots", "xG race"],
    steps: [],
  };

  // ================================================================== 1.1 raw JSON
  const KEYINFO = {
    id: "A unique id. Other events point to it through related_events.",
    index: "Order of the event within the match: your sort key.",
    period: "1–2 normal time, 3–4 extra time, 5 = penalty shootout.",
    timestamp: "Clock within the period (resets at each half).",
    minute: "Running game clock: the second half starts at 45.",
    type: "What happened. Always an {id, name} pair: footlab keeps the name.",
    possession: "Possession counter: all events of one spell on the ball share it.",
    possession_team: "Which team had the ball during this possession.",
    play_pattern: "How the possession started: regular play, counter, corner…",
    team: "The acting team. Coordinates are from THEIR point of view.",
    player: "The acting player.",
    position: "The player's position at that moment.",
    location: "[x, y] on a 120 × 80 pitch, attacking towards x = 120.",
    duration: "Seconds the action took.",
    related_events: "Linked events, e.g. the pass that was received.",
    under_pressure: "True when an opponent was pressing the player.",
    shot: "Type-specific payload. Only shots have it.",
    "shot.statsbomb_xg": "StatsBomb's expected goals: P(goal) for this shot.",
    "shot.end_location": "Where the ball ended: [x, y, z] (z = height).",
    "shot.outcome": "Goal, Saved, Off T, Blocked, Wayward, Post…",
    "shot.type": "Open Play, Free Kick, Penalty, Corner.",
    "shot.body_part": "Right Foot, Left Foot, Head, Other.",
    "shot.technique": "Normal, Volley, Half Volley, Lob…",
    "shot.freeze_frame": "Every player's position at the moment of the shot. Gold for xG models (Level 4).",
    pass: "Type-specific payload for passes.",
    "pass.end_location": "Where the pass arrived.",
    "pass.recipient": "Who received it.",
    "pass.length": "Yards travelled.",
    "pass.height": "Ground Pass, Low Pass or High Pass.",
    "pass.outcome": "Only present when the pass FAILED. Missing = completed.",
    carry: "A carry = the player moving with the ball.",
    "carry.end_location": "Where the carry ended.",
  };
  function jsonHTML(v, path = "", ind = 0) {
    const pad = "  ".repeat(ind);
    if (Array.isArray(v)) {
      if (v.length && typeof v[0] !== "object") return `[${v.map((x) => jsonHTML(x)).join(", ")}]`;
      if (v.length > 3) return `[\n${v.slice(0, 2).map((x) => pad + "  " + jsonHTML(x, path, ind + 1)).join(",\n")},\n${pad}  <span class="jn">… ${v.length - 2} more players</span>\n${pad}]`;
      return `[\n${v.map((x) => pad + "  " + jsonHTML(x, path, ind + 1)).join(",\n")}\n${pad}]`;
    }
    if (v && typeof v === "object") {
      const ent = Object.entries(v);
      return `{\n${ent.map(([k, x]) => { const p = path ? path + "." + k : k; return `${pad}  <span class="jk" data-p="${esc(p)}">"${esc(k)}"</span>: ${jsonHTML(x, p, ind + 1)}`; }).join(",\n")}\n${pad}}`;
    }
    if (typeof v === "string") return `<span class="js">"${esc(v)}"</span>`;
    if (typeof v === "boolean") return `<span class="jb">${v}</span>`;
    return `<span class="jn">${esc(v)}</span>`;
  }
  L1.steps.push({
    id: "raw", title: "One event, raw", flow: 0,
    brief: `<p>A match in StatsBomb's open data is a JSON file of about <b>3,500 events</b>. On the stage is one of them, exactly as published: Messi's penalty in the 2022 World Cup final.</p><p>Notice the two shapes everywhere: <code>{"id", "name"}</code> pairs for categories, and a <b>type-specific payload</b> (<code>shot</code>, <code>pass</code>, <code>carry</code>) holding the details.</p>`,
    tasks: [{ id: "loc", t: "Click the <code>location</code> key and watch the pitch" }, { id: "end", t: "Click an <code>end_location</code> key" }, { id: "xg", t: "Find the xG value inside <code>shot</code>" }],
    tip: "Every provider (Opta, Wyscout, StatsBomb) ships JSON like this. Learning to read one raw record is the fastest way to understand any new feed.",
    code: `import json\n\nraw = json.load(open("data/raw/statsbomb/events/3869685.json"))\nprint(len(raw))                # 4407 events in the final\n\npen = next(e for e in raw if e["type"]["name"] == "Shot"\n           and e["shot"]["type"]["name"] == "Penalty")\npen["location"]                # [108.0, 40.0], the penalty spot\npen["shot"]["statsbomb_xg"]    # 0.7835`,
    render(api) {
      const ex = api.D.l1.raw_examples;
      let cur = 0, sel = null;
      const segc = K.seg({ label: "Event", options: ex.map((e, i) => [i, e.label]), value: 0, onChange: (v) => { cur = v; sel = null; draw(); } });
      api.row(segc);
      const [a, b] = api.split();
      const jv = h("div", { class: "json" });
      a.append(jv);
      const info = h("div", { class: "card", style: { marginBottom: "10px", flex: "none" } });
      const pitchEl = h("div", { class: "viz", style: { height: "calc(100% - 120px)", minHeight: "220px" } });
      b.style.display = "flex"; b.style.flexDirection = "column";
      b.append(info, pitchEl);
      const pitch = K.pitch(pitchEl, {
        draw: (P) => {
          const r = ex[cur].raw;
          let g = "";
          const loc = r.location, payload = r.shot || r.pass || r.carry || {};
          const end = payload.end_location;
          if (loc && end) g += LV.arrow(P, loc[0], loc[1], end[0], end[1], sel && sel.endsWith("end_location") ? "#c8ff2e" : "rgba(238,244,234,.6)", 2.2, 1);
          if (loc) g += LV.dot(P, loc[0], loc[1], sel === "location" ? 10 : 6, sel === "location" ? "#c8ff2e" : LV.TEAM[0], 'stroke="#06110b" stroke-width="2"');
          if (end && sel && sel.endsWith("end_location")) g += LV.dot(P, end[0], end[1], 8, "#c8ff2e", 'stroke="#06110b" stroke-width="2"');
          if (r.shot && sel === "shot.statsbomb_xg") g += LV.text(P, loc[0] - 14, loc[1] - 4, `xG ${r.shot.statsbomb_xg.toFixed(2)}`, 'font-size="18" fill="#c8ff2e"');
          return g;
        },
      });
      function draw() {
        jv.innerHTML = jsonHTML(ex[cur].raw);
        jv.querySelectorAll(".jk").forEach((k) => { if (k.dataset.p === sel) k.classList.add("on"); });
        const key = sel || "location";
        info.innerHTML = "";
        info.append(h("h4", {}, sel ? sel : "Click any blue key"), h("div", { class: "hint" }, KEYINFO[sel] || KEYINFO[key.split(".").slice(-1)[0]] || (sel ? "Part of the event payload." : "Each key explains itself here, and location keys light up on the pitch.")));
        pitch.redraw();
        const r = ex[cur].raw;
        api.read([{ k: "Type", v: r.type.name }, { k: "Team", v: r.team.name }, { k: "Minute", v: `${r.minute}:${String(r.second).padStart(2, "0")}` }, r.shot ? { k: "xG", v: r.shot.statsbomb_xg.toFixed(3), c: sel === "shot.statsbomb_xg" ? "hi" : "" } : { k: "Keys", v: String(Object.keys(r).length) }]);
        api.ctx({ event: ex[cur].label, selectedKey: sel });
      }
      jv.addEventListener("click", (e) => {
        const k = e.target.closest(".jk");
        if (!k) return;
        sel = k.dataset.p;
        if (sel === "location") api.done("loc");
        if (sel.endsWith("end_location")) api.done("end");
        if (sel === "shot.statsbomb_xg") api.done("xg");
        draw();
      });
      draw();
    },
  });

  // ================================================================== 1.2 flatten
  function flatten(raw) {
    const rows = [];
    for (const [k, v] of Object.entries(raw)) {
      if (k === "location") { rows.push({ p: "location[0]", c: "x", v: v[0] }, { p: "location[1]", c: "y", v: v[1] }); continue; }
      if (k === "related_events") { rows.push({ p: k, c: "related_events", v: `${v.length} ids (kept as JSON)` }); continue; }
      if (v && typeof v === "object" && !Array.isArray(v) && "name" in v && Object.keys(v).length <= 2) {
        rows.push({ p: k + ".name", c: k, v: v.name });
        if (["team", "player", "possession_team"].includes(k)) rows.push({ p: k + ".id", c: k + "_id", v: v.id });
        continue;
      }
      if (v && typeof v === "object" && !Array.isArray(v)) {
        for (const [k2, v2] of Object.entries(v)) {
          if (k2 === "end_location") { rows.push({ p: `${k}.end_location[0]`, c: `${k}_end_x → end_x`, v: v2[0] }, { p: `${k}.end_location[1]`, c: `${k}_end_y → end_y`, v: v2[1] }); }
          else if (k2 === "freeze_frame") rows.push({ p: `${k}.freeze_frame`, c: `${k}_freeze_frame`, v: `${v2.length} players (JSON)` });
          else if (v2 && typeof v2 === "object") rows.push({ p: `${k}.${k2}.name`, c: `${k}_${k2}`, v: v2.name });
          else rows.push({ p: `${k}.${k2}`, c: `${k}_${k2}`, v: v2 });
        }
        continue;
      }
      rows.push({ p: k, c: k, v });
    }
    if (raw.type.name === "Pass" && !(raw.pass || {}).outcome) rows.push({ p: "(no pass.outcome)", c: "outcome", v: "Complete", gold: true });
    if (raw.shot) rows.push({ p: "shot.outcome.name", c: "outcome (unified)", v: raw.shot.outcome.name, gold: true });
    return rows;
  }
  L1.steps.push({
    id: "flat", title: "Flatten into a row", flow: 1,
    brief: `<p>Analysis needs <b>tables</b>, not trees. footlab's <code>flatten_events</code> applies three rules to every event:</p><p>1. <code>{"id","name"}</code> objects become a <b>name column</b> (plus <code>_id</code> for teams and players).<br>2. Payload fields get a <b>prefix</b>: <code>shot.statsbomb_xg</code> → <code>shot_statsbomb_xg</code>.<br>3. <code>location</code> becomes <code>x</code> and <code>y</code>; every <code>end_location</code> is unified into <code>end_x</code>, <code>end_y</code>.</p><p>Gold rows are conventions we add: a pass with no outcome is <b>completed</b>.</p>`,
    tasks: [{ id: "three", t: "Click three different rows to trace them" }, { id: "rcp", t: "Switch to the pass and find its <code>pass_recipient</code>" }, { id: "gold", t: "Click a gold convention row" }],
    code: `def flatten_event(e):\n    rec = {}\n    for k, v in e.items():\n        if k == "location":\n            rec["x"], rec["y"] = v[0], v[1]\n        elif isinstance(v, dict) and "name" in v:      # {"id", "name"}\n            rec[k] = v["name"]\n        elif k in ("pass", "shot", "carry"):            # payloads\n            for k2, v2 in v.items():\n                rec[f"{k}_{k2}"] = v2["name"] if isinstance(v2, dict) else v2\n        else:\n            rec[k] = v\n    return rec\n\nev = sb.events(3869685)      # 4407 rows x 110 columns`,
    render(api) {
      const ex = api.D.l1.raw_examples;
      let cur = 0;
      const seen = new Set();
      api.row(K.seg({ label: "Event", options: ex.map((e, i) => [i, e.label]), value: 0, onChange: (v) => { cur = v; draw(); } }));
      const box = api.box("viz card");
      function draw() {
        const rows = flatten(ex[cur].raw);
        K.table(box, [{ k: "p", t: "JSON path", f: (v) => v }, { k: "arrow", t: "", f: () => "→" }, { k: "c", t: "Column", f: (v) => v }, { k: "v", t: "Value", f: (v) => (typeof v === "number" ? +v.toFixed(4) : String(v)) }], rows, {
          hiRow: (r) => r.gold,
          onRow: (r) => {
            seen.add(cur + r.p);
            if (seen.size >= 3) api.done("three");
            if (r.c.startsWith("pass_recipient")) api.done("rcp");
            if (r.gold) api.done("gold");
            api.read([{ k: "Path", v: r.p }, { k: "Column", v: r.c, c: "hi" }]);
          },
        });
        api.read([{ k: "JSON keys", v: String(Object.keys(ex[cur].raw).length) }, { k: "Columns", v: String(rows.length) }]);
        api.ctx({ event: ex[cur].label, columns: rows.length });
      }
      draw();
    },
  });

  // ================================================================== 1.3 perspective
  L1.steps.push({
    id: "pov", title: "Whose point of view?", flow: 2,
    brief: `<p>StatsBomb records every event from the <b>acting team's perspective</b>: the team on the ball always attacks towards <code>x = 120</code>. So both teams' shots pile up at the <b>same</b> end.</p><p>To show two teams on one pitch, mirror one of them: <code>x → 120 − x</code>, <code>y → 80 − y</code>. This is the number-one source of bugs in football data. Now you'll never make it.</p>`,
    tasks: [{ id: "hov", t: "Hover a shot to read its coordinates" }, { id: "flip", t: "Flip France's shots to their real end" }],
    code: `shots = ev[(ev.type == "Shot") & (ev.period <= 4)].copy()\n\nfra = shots.team == "France"\nshots.loc[fra, "x"] = 120 - shots.loc[fra, "x"]\nshots.loc[fra, "y"] = 80 - shots.loc[fra, "y"]`,
    render(api) {
      const shots = LV.events().filter((e) => e.type === "Shot" && e.per <= 4);
      let t = 0, target = 0, hov = null, anim = null;
      api.row(K.seg({ label: "View", options: [[0, "As recorded"], [1, "France flipped"]], value: 0, onChange: (v) => { target = v; if (v) api.done("flip"); run(); } }),
        h("div", { class: "legend" }, h("span", {}, h("i", { style: { background: LV.TEAM[0] } }), "Argentina"), h("span", {}, h("i", { style: { background: LV.TEAM[1] } }), "France"), h("span", { class: "hint" }, "size = xG, ring = goal")));
      const el = api.box();
      const pitch = K.pitch(el, {
        draw: (P) => shots.map((s) => {
          let x = s.x, y = s.y;
          if (s.team === 1) { x = x + (120 - 2 * x) * t; y = y + (80 - 2 * y) * t; }
          const r = 4 + Math.sqrt(s.xg) * 14;
          const goal = s.out === "Goal";
          return LV.dot(P, x, y, r, LV.TEAM[s.team], `fill-opacity="${goal ? 0.95 : 0.55}" stroke="${goal ? "#ffd23f" : "#06110b"}" stroke-width="${goal ? 2.5 : 1}"`) + (hov === s ? LV.dot(P, x, y, r + 5, "none", 'stroke="#c8ff2e" stroke-width="2"') : "");
        }).join(""),
      });
      const run = () => {
        cancelAnimationFrame(anim);
        const step = () => { t += (target - t) * 0.16; if (Math.abs(target - t) < 0.005) t = target; pitch.redraw(); if (t !== target) anim = requestAnimationFrame(step); };
        step();
      };
      api.cleanup(() => cancelAnimationFrame(anim));
      LV.hover(el, (px, py) => {
        const P = pitch.P(); if (!P) return;
        const s = LV.nearest(P, shots, px, py, (s) => (s.team === 1 && t > 0.5 ? LV.flip(s.x, s.y) : [s.x, s.y]), 16);
        if (s && s !== hov) {
          hov = s; api.done("hov"); pitch.redraw();
          api.read([{ k: "Player", v: LV.pname(s.p) }, { k: "Minute", v: Math.floor(s.min) + "'" }, { k: "x, y", v: `${s.x}, ${s.y}`, c: "hi" }, { k: "xG", v: s.xg.toFixed(2) }, { k: "Outcome", v: s.out }]);
          api.ctx({ hovered: { player: LV.pname(s.p), x: s.x, y: s.y, team: api.D.l1.teams[s.team] }, flipped: !!target });
        }
      });
      api.read([{ k: "Shots", v: String(shots.length) }, { k: "ARG mean x", v: fmt(K.lin(0, 1, 0, 1)(shots.filter((s) => !s.team).reduce((a, s) => a + s.x, 0) / shots.filter((s) => !s.team).length), 1) }, { k: "FRA mean x", v: fmt(shots.filter((s) => s.team).reduce((a, s) => a + s.x, 0) / shots.filter((s) => s.team).length, 1) }]);
    },
  });

  // ================================================================== 1.4 query builder
  const OUTCOMES = { Pass: ["Any", "Complete", "Incomplete", "Out", "Pass Offside", "Unknown"], Shot: ["Any", "Goal", "Saved", "Off T", "Blocked", "Wayward", "Post"] };
  L1.steps.push({
    id: "query", title: "Ask the data a question", flow: 3, liveCode: true,
    brief: `<p>Most analysis time looks like this: <b>filter → count → look</b>. Build a filter with the controls; the stage shows exactly the rows you selected and the <b>Live code</b> tab writes the pandas for you.</p><p>Both teams together? France is mirrored so each attacks its real goal.</p>`,
    tasks: [{ id: "arg", t: "How many passes did Argentina <b>complete</b>? Filter until you see it" }, { id: "et", t: "Show France's shots in <b>extra time</b>" }, { id: "press", t: "Show France's pressures in Argentina's half (<code>Opp half</code>)" }],
    code: "",
    render(api) {
      const ev = LV.events();
      const q = { type: "Pass", team: "both", per: "all", out: "Any", zone: "all" };
      const types = ["Pass", "Shot", "Carry", "Pressure", "Ball Recovery", "Duel", "Dribble", "Interception", "Clearance", "Foul Committed", "Miscontrol"];
      let outSel;
      const outWrap = h("span");
      const rebuildOut = () => {
        outWrap.innerHTML = "";
        outSel = K.select({ label: "Outcome", options: OUTCOMES[q.type] || ["Any"], value: q.out, onChange: (v) => { q.out = v; draw(); } });
        outWrap.append(outSel);
      };
      api.row(
        K.select({ label: "Type", options: types, value: q.type, onChange: (v) => { q.type = v; q.out = "Any"; rebuildOut(); draw(); } }),
        K.seg({ label: "Team", options: [["both", "Both"], ["0", "ARG"], ["1", "FRA"]], value: "both", onChange: (v) => { q.team = v; draw(); } }),
        K.seg({ label: "Period", options: [["all", "All"], ["1", "1st"], ["2", "2nd"], ["et", "Extra"]], value: "all", onChange: (v) => { q.per = v; draw(); } }),
        K.seg({ label: "Zone", options: [["all", "All"], ["own", "Own half"], ["opp", "Opp half"], ["f3", "Final third"]], value: "all", onChange: (v) => { q.zone = v; draw(); } }),
        outWrap);
      rebuildOut();
      const [a, b] = api.split();
      const pitch = K.pitch(a, { draw: (P) => marks(P) });
      const side = h("div", { class: "card", style: { height: "100%" } });
      b.append(side);
      let sel = [];
      function filt() {
        return ev.filter((e) => e.type === q.type && (q.team === "both" || e.team === +q.team) &&
          (q.per === "all" || (q.per === "et" ? e.per === 3 || e.per === 4 : e.per === +q.per)) && e.per <= 4 &&
          (q.out === "Any" || e.out === q.out) &&
          (q.zone === "all" || (e.x != null && (q.zone === "own" ? e.x < 60 : q.zone === "opp" ? e.x >= 60 : e.x >= 80))));
      }
      function marks(P) {
        let g = "";
        const both = q.team === "both";
        for (const e of sel.slice(0, 1500)) {
          if (e.x == null) continue;
          let [x, y] = [e.x, e.y], ex = e.ex, ey = e.ey;
          if (both && e.team === 1) { [x, y] = LV.flip(x, y); if (ex != null) [ex, ey] = LV.flip(ex, ey); }
          const col = LV.TEAM[e.team];
          if ((e.type === "Pass" || e.type === "Carry") && ex != null) g += LV.arrow(P, x, y, ex, ey, col, 1.2, 0.55);
          else if (e.type === "Shot") g += LV.dot(P, x, y, 4 + Math.sqrt(e.xg) * 13, col, `fill-opacity=".7" stroke="${e.out === "Goal" ? "#ffd23f" : "#06110b"}" stroke-width="2"`);
          else g += LV.dot(P, x, y, 3.2, col, 'fill-opacity=".8"');
        }
        return g;
      }
      function draw() {
        sel = filt();
        pitch.redraw();
        const names = { both: null, 0: "Argentina", 1: "France" };
        const conds = [`(ev["type"] == "${q.type}")`];
        if (q.team !== "both") conds.push(`(ev["team"] == "${names[q.team]}")`);
        if (q.per === "et") conds.push(`(ev["period"].isin([3, 4]))`);
        else if (q.per !== "all") conds.push(`(ev["period"] == ${q.per})`);
        else conds.push(`(ev["period"] <= 4)`);
        if (q.zone === "own") conds.push(`(ev["x"] < 60)`);
        if (q.zone === "opp") conds.push(`(ev["x"] >= 60)`);
        if (q.zone === "f3") conds.push(`(ev["x"] >= 80)`);
        if (q.out !== "Any") conds.push(`(ev["outcome"] == "${q.out}")`);
        api.code(`ev = sb.events(3869685)          # the World Cup final\n\nsel = ev[\n    ${conds.join("\n  & ")}\n]\nlen(sel)                          # ${sel.length}`);
        side.innerHTML = "";
        side.append(h("h4", {}, `${sel.length} rows`));
        const rows = sel.slice(0, 40).map((e) => ({ m: Math.floor(e.min) + "'", t: api.D.l1.teams[e.team]?.slice(0, 3).toUpperCase(), p: LV.short(LV.pname(e.p)), o: e.out || "", x: e.x, y: e.y }));
        const tb = h("div");
        side.append(tb);
        K.table(tb, [{ k: "m", t: "Min" }, { k: "t", t: "Team" }, { k: "p", t: "Player" }, { k: "o", t: "Outcome" }, { k: "x", t: "x", num: true }, { k: "y", t: "y", num: true }], rows);
        api.read([{ k: "Rows", v: String(sel.length), c: "hi" }, { k: "Type", v: q.type }, { k: "Team", v: names[q.team] || "Both" }]);
        api.ctx({ filter: q, rows: sel.length });
        if (q.type === "Pass" && q.team === "0" && q.out === "Complete" && q.per === "all" && q.zone === "all") api.done("arg");
        if (q.type === "Shot" && q.team === "1" && q.per === "et") api.done("et");
        if (q.type === "Pressure" && q.team === "1" && q.zone === "opp") api.done("press");
      }
      draw();
    },
  });

  // ================================================================== 1.5 xG race
  L1.steps.push({
    id: "race", title: "Replay the final in xG", flow: 5,
    brief: `<p><b>Cumulative xG</b> turns 30 shots into a story. Each shot adds its probability of scoring to its team's line; goals light up the scoreboard.</p><p>Drag the match clock or press play. Watch what the result hides: Argentina created far more from open play, and France's comeback came from <b>two penalties and one volley</b>.</p>`,
    tasks: [{ id: "81", t: "Scrub past 81': two Mbappé goals in 97 seconds" }, { id: "end", t: "Play the match to the final whistle" }],
    code: `shots = ev[(ev.type == "Shot") & (ev.period <= 4)].sort_values("game_time")\n\nfor team, s in shots.groupby("team"):\n    s["cum_xg"] = s["shot_statsbomb_xg"].cumsum()\n    plt.step(s["game_time"], s["cum_xg"], where="post", label=team)\n\n# Argentina 2.76 xG (1.97 non-penalty) · France 2.27 (0.71)`,
    render(api) {
      const shots = LV.events().filter((e) => e.type === "Shot" && e.per <= 4).sort((a, b) => a.min - b.min);
      const END = 124.2;
      let t = 0, playing = false, raf = null;
      const sb = h("div", { class: "sb" });
      api.el.append(sb);
      const playBtn = K.btn("▶ Play", () => { playing = !playing; playBtn.textContent = playing ? "❚❚ Pause" : "▶ Play"; if (playing) { if (t >= END) t = 0; loop(); } });
      const sl = K.slider({ label: "Match clock", min: 0, max: END, step: 0.1, value: 0, fmt: (v) => Math.floor(v) + "'", onInput: (v) => { t = v; upd(); } });
      api.row(playBtn, sl);
      const [a, b] = api.split("split even");
      const chart = K.mount(a, (W, H) => {
        const m = { l: 36, r: 12, t: 22, b: 30 };
        const xs = K.scale(0, END, m.l, W - m.r), ys = K.scale(0, 3, H - m.b, m.t);
        let g = K.axes(W, H, m, xs, ys, { xl: "minute", yl: "cumulative xG", xt: [0, 30, 45, 60, 90, 105, 120] });
        for (const tm of [0, 1]) {
          let cum = 0, d = `M${xs(0)} ${ys(0)}`;
          for (const s of shots.filter((s) => s.team === tm && s.min <= t)) { d += ` H${xs(s.min)} V${ys(cum + s.xg)}`; cum += s.xg; }
          d += ` H${xs(t)}`;
          g += `<path d="${d}" fill="none" stroke="${LV.TEAM[tm]}" stroke-width="3"/>`;
          let c2 = 0;
          for (const s of shots.filter((s) => s.team === tm && s.min <= t)) { c2 += s.xg; if (s.out === "Goal") g += `<circle cx="${xs(s.min)}" cy="${ys(c2)}" r="6" fill="${LV.TEAM[tm]}" stroke="#ffd23f" stroke-width="2.5"/>`; }
          g += `<text x="${xs(t) + 6}" y="${ys(cum) + 4}" class="lbl">${cum.toFixed(2)}</text>`;
        }
        g += `<line x1="${xs(t)}" x2="${xs(t)}" y1="${m.t}" y2="${H - m.b}" stroke="#ffd23f" stroke-opacity=".5"/>`;
        return `<svg width="${W}" height="${H}">${g}</svg>`;
      });
      const pitch = K.pitch(b, {
        draw: (P) => shots.filter((s) => s.min <= t).map((s) => {
          const [x, y] = s.team === 1 ? LV.flip(s.x, s.y) : [s.x, s.y];
          const fresh = t - s.min < 1.2;
          return LV.dot(P, x, y, 4 + Math.sqrt(s.xg) * 13, LV.TEAM[s.team], `fill-opacity="${s.out === "Goal" ? 0.95 : 0.5}" stroke="${s.out === "Goal" ? "#ffd23f" : "#06110b"}" stroke-width="2"`) + (fresh ? LV.dot(P, x, y, 16, "none", 'stroke="#c8ff2e" stroke-width="2"') : "");
        }).join(""),
      });
      function upd() {
        const g = [0, 1].map((tm) => shots.filter((s) => s.team === tm && s.min <= t && s.out === "Goal").length);
        const x = [0, 1].map((tm) => shots.filter((s) => s.team === tm && s.min <= t).reduce((a, s) => a + s.xg, 0));
        sb.innerHTML = `<span class="t" style="color:#7cc0f5">Argentina</span><span class="g">${g[0]}</span><span class="clk">${Math.floor(t)}'</span><span class="g">${g[1]}</span><span class="t" style="color:#ff8e66">France</span>`;
        chart.redraw(); pitch.redraw();
        api.read([{ k: "ARG xG", v: x[0].toFixed(2), c: "home" }, { k: "FRA xG", v: x[1].toFixed(2), c: "away" }, { k: "Shots", v: String(shots.filter((s) => s.min <= t).length) }]);
        api.ctx({ minute: Math.floor(t), score: g, xg: x.map((v) => +v.toFixed(2)) });
        if (t >= 81.1) api.done("81");
        if (t >= END - 0.05) api.done("end");
      }
      function loop() {
        if (!playing) return;
        t = Math.min(END, t + 0.32);
        sl.set(t); upd();
        if (t >= END) { playing = false; playBtn.textContent = "▶ Play"; return; }
        raf = requestAnimationFrame(loop);
      }
      api.cleanup(() => { playing = false; cancelAnimationFrame(raf); });
      upd();
    },
  });

  // ================================================================== 1.6 quiz
  L1.steps.push({
    id: "quiz", title: "Full-time quiz", flow: 5,
    brief: `<p>Three questions to lock in Level 1. Get all three right to complete the level.</p>`,
    tasks: [{ id: "q1", t: "Question 1" }, { id: "q2", t: "Question 2" }, { id: "q3", t: "Question 3" }],
    quiz: [
      { q: "Argentina's and France's shots both average x ≈ 104. Why?", o: ["Both teams shot at the same goal", "Every event is recorded from the acting team's view, attacking towards x = 120", "StatsBomb mirrors the second half"], a: 1, why: "Each team's events are stored from its own perspective; flip one team to plot both on one pitch." },
      { q: "A pass event has no pass.outcome key. What happened?", o: ["The data is missing", "The pass was completed", "The pass went out of play"], a: 1, why: "StatsBomb only records an outcome when a pass fails. footlab fills in 'Complete'." },
      { q: "Argentina 2.76 xG, France 2.27 xG, but France's non-penalty xG was only 0.71. What's the fair read of 3–3?", o: ["An even match", "Argentina created much more in open play; penalties and one volley kept France level", "France were unlucky"], a: 1, why: "Penalties carry ~0.78 xG each. Excluding them shows the open-play gap: 1.97 vs 0.71." },
    ],
  });

  // ================================================================== LEVEL 2
  const L2 = {
    id: "l2", name: "Team & player metrics", short: "Metrics", tag: "World Cup", data: ["l1", "l2"],
    flow: ["Events", "Minutes", "Per 90", "Definitions", "Team metrics", "Networks"],
    steps: [],
  };
  L2.steps.push({
    id: "p90", title: "Per 90 & the minutes trap", flow: 2,
    brief: `<p>Totals measure playing time, not quality. <b>Per 90</b> = total ÷ minutes × 90 compares rates. But rates from tiny samples are wild: one shot in 12 minutes is 7.5 shots per 90.</p><p>The pro habit: <b>per 90 + a minimum-minutes filter</b>. For a tournament, ~3 full matches (270').</p>`,
    tasks: [{ id: "zero", t: "Drop the filter to <b>0</b>: who tops non-penalty xG per 90?" }, { id: "270", t: "Raise it to <b>270+</b>: who tops it now?" }, { id: "metric", t: "Switch to progressive carries" }],
    code: `totals = metrics.player_totals(ev)            # counting stats per player\nminutes = mins.groupby("player_id")["minutes"].sum()\n\ndef per90(values, minutes, min_minutes=270):\n    keep = minutes >= min_minutes\n    return values[keep] / minutes[keep] * 90`,
    render(api) {
      const d = api.D.l2, rows = d.players.map((r) => Object.fromEntries(d.player_cols.map((c, i) => [c, r[i]])));
      const MET = { npxg: "Non-penalty xG", xa: "Expected assists", prog_carries: "Progressive carries", shots: "Shots" };
      let thr = 120, met = "npxg";
      const sl = K.slider({ label: "Min minutes", min: 0, max: 600, step: 10, value: thr, fmt: (v) => v + "'", onInput: (v) => { thr = v; draw(); } });
      api.row(sl, K.seg({ label: "Metric", options: Object.entries(MET), value: met, onChange: (v) => { met = v; draw(); } }));
      const box = api.box("viz card");
      function draw() {
        const top = rows.filter((r) => r.minutes >= Math.max(thr, 1)).map((r) => ({ ...r, v: (r[met] / r.minutes) * 90 })).sort((a, b) => b.v - a.v).slice(0, 14);
        K.bars(box, top.map((r, i) => ({ label: r.name, sub: `${r.team} · ${Math.round(r.minutes)}'`, value: r.v, hi: i === 0 })), { fmt: (v) => v.toFixed(2) });
        const pool = rows.filter((r) => r.minutes >= Math.max(thr, 1)).length;
        api.read([{ k: "Leader", v: top[0]?.name || "–", c: "hi" }, { k: "Per 90", v: top[0] ? top[0].v.toFixed(2) : "–" }, { k: "Players kept", v: String(pool) }]);
        api.ctx({ threshold: thr, metric: met, leader: top[0]?.name, leaderMinutes: top[0]?.minutes });
        if (thr <= 30 && met === "npxg") api.done("zero");
        if (thr >= 270 && met === "npxg") api.done("270");
        if (met === "prog_carries") api.done("metric");
      }
      draw();
    },
  });

  L2.steps.push({
    id: "prog", title: "What counts as progressive?", flow: 3,
    brief: `<p>"Progressive pass" has at least four public definitions. footlab's: a completed pass or carry that ends <b>at least 25% closer to goal</b> and in the opponent half, <b>or</b> enters the box from outside.</p><p>Drag the two handles. The dashed ring is the 25% target: end inside it to count.</p>`,
    tasks: [{ id: "gain", t: "Make a progressive pass that stays <b>outside</b> the box" }, { id: "long", t: "Make a 30+ yard pass that is <b>not</b> progressive" }, { id: "box", t: "Enter the box from outside" }],
    code: `def is_progressive(x, y, end_x, end_y):\n    d0 = distance_to_goal(x, y)\n    d1 = distance_to_goal(end_x, end_y)\n    gain = (d1 <= 0.75 * d0) & (end_x >= 60)\n    box_entry = ~in_box(x, y) & in_box(end_x, end_y)\n    return gain | box_entry`,
    render(api) {
      const p = { s: { x: 40, y: 30 }, e: { x: 55, y: 20 } };
      const el = api.box();
      const pitch = K.pitch(el, {
        draw: (P) => {
          const r = M.progressive(p.s.x, p.s.y, p.e.x, p.e.y);
          const [gx, gy] = P.map(120, 40);
          const col = r.ok ? "#c8ff2e" : "#ff5470";
          let g = `<circle cx="${gx}" cy="${gy}" r="${r.d0 * P.s}" fill="none" stroke="rgba(238,244,234,.25)"/>`;
          g += `<circle cx="${gx}" cy="${gy}" r="${0.75 * r.d0 * P.s}" fill="rgba(200,255,46,.05)" stroke="#c8ff2e" stroke-dasharray="6 5" stroke-opacity=".8"/>`;
          const [bx, by] = P.map(102, 18), [bx2, by2] = P.map(120, 62);
          g += `<rect x="${bx}" y="${by}" width="${bx2 - bx}" height="${by2 - by}" fill="rgba(255,210,63,.07)"/>`;
          g += LV.arrow(P, p.s.x, p.s.y, p.e.x, p.e.y, col, 3.2, 1);
          g += LV.dot(P, p.s.x, p.s.y, 9, LV.TEAM[0], 'stroke="#eef4ea" stroke-width="2" class="grab"');
          g += LV.dot(P, p.e.x, p.e.y, 9, col, 'stroke="#06110b" stroke-width="2" class="grab"');
          g += LV.text(P, p.s.x - 3, p.s.y - 3.5, "start") + LV.text(P, p.e.x - 2, p.e.y - 3.5, "end");
          return g;
        },
      });
      K.drag(el, pitch.P, () => [{ id: "s", ...p.s, r: 3 }, { id: "e", ...p.e, r: 3 }], (id, x, y) => { p[id] = { x, y }; upd(); });
      function upd() {
        const r = M.progressive(p.s.x, p.s.y, p.e.x, p.e.y);
        const len = Math.hypot(p.e.x - p.s.x, p.e.y - p.s.y);
        pitch.redraw();
        api.read([{ k: "Verdict", v: r.ok ? "Progressive" : "Not progressive", c: r.ok ? "hi" : "" }, { k: "Closer by", v: Math.round((1 - r.d1 / r.d0) * 100) + "%" }, { k: "Length", v: len.toFixed(0) + " yd" }, { k: "Reason", v: r.entry ? "box entry" : r.gain ? "25% gain" : p.e.x < 60 ? "ends own half" : "too little gain" }]);
        api.ctx({ start: p.s, end: p.e, progressive: r.ok, gainPct: Math.round((1 - r.d1 / r.d0) * 100) });
        if (r.gain && !M.inBox(p.e.x, p.e.y)) api.done("gain");
        if (!r.ok && len >= 30) api.done("long");
        if (r.entry) api.done("box");
      }
      upd();
    },
  });

  L2.steps.push({
    id: "ppda", title: "PPDA: who pressed harder?", flow: 4,
    brief: `<p><b>PPDA</b> (passes allowed per defensive action) measures pressing. Count the opponent's passes in their first 60% of the pitch, divide by your tackles, interceptions, fouls and failed challenges in the same zone. <b>Lower = more intense pressing.</b></p><p>The stage shows the pressing team attacking right: grey dots are passes they allowed, lime crosses their defensive actions.</p>`,
    tasks: [{ id: "both", t: "Compare PPDA for both teams" }, { id: "zone", t: "Move the press zone line and watch PPDA move" }],
    code: `def ppda(ev, team, zone_x=48):\n    opp = ev[(ev.team != team) & (ev.type == "Pass") & open_play]\n    allowed = opp[opp.x < 120 - zone_x]                 # their first 60%\n    actions = ev[(ev.team == team) & is_defensive_action(ev)\n                 & (ev.x >= zone_x)]\n    return len(allowed) / len(actions)`,
    render(api) {
      const ev = LV.events();
      let team = 0, z = 48;
      const seen = new Set();
      const calc = (tm, zz) => {
        const open = (e) => e.det == null || e.det === "Recovery" || e.det === "Interception";
        const allowed = ev.filter((e) => e.per <= 4 && e.team === 1 - tm && e.type === "Pass" && open(e) && e.x != null && e.x < 120 - zz);
        const acts = ev.filter((e) => e.per <= 4 && e.team === tm && e.x != null && e.x >= zz && ((e.type === "Duel" && e.det === "Tackle") || ["Interception", "Foul Committed", "Dribbled Past"].includes(e.type)));
        return { allowed, acts, ppda: allowed.length / Math.max(1, acts.length) };
      };
      api.row(K.seg({ label: "Pressing team", options: [[0, "Argentina"], [1, "France"]], value: 0, onChange: (v) => { team = v; seen.add(v); if (seen.size >= 2) api.done("both"); draw(); } }),
        K.slider({ label: "Press zone from x =", min: 36, max: 72, step: 2, value: z, onInput: (v) => { z = v; if (v !== 48) api.done("zone"); draw(); } }));
      seen.add(0);
      const el = api.box();
      let cur;
      const pitch = K.pitch(el, {
        draw: (P) => {
          const [zx] = P.map(z, 0), [, top] = P.map(0, 0), [x2, bot] = P.map(120, 80);
          let g = `<rect x="${zx}" y="${top}" width="${x2 - zx}" height="${bot - top}" fill="rgba(200,255,46,.06)"/><line x1="${zx}" x2="${zx}" y1="${top}" y2="${bot}" stroke="#c8ff2e" stroke-dasharray="6 5"/>`;
          for (const e of cur.allowed) { const [x, y] = LV.flip(e.x, e.y); g += LV.dot(P, x, y, 2.6, "rgba(238,244,234,.45)"); }
          for (const e of cur.acts) { const [a, b] = P.map(e.x, e.y); g += `<path d="M${a - 5} ${b - 5}L${a + 5} ${b + 5}M${a + 5} ${b - 5}L${a - 5} ${b + 5}" stroke="#c8ff2e" stroke-width="2.4"/>`; }
          g += LV.text(P, z + 1, 4, "press zone →", 'fill="#c8ff2e"');
          return g;
        },
      });
      function draw() {
        cur = calc(team, z);
        const other = calc(1 - team, z);
        pitch.redraw();
        api.read([{ k: "Passes allowed", v: String(cur.allowed.length) }, { k: "Def. actions", v: String(cur.acts.length) }, { k: (team ? "FRA" : "ARG") + " PPDA", v: cur.ppda.toFixed(2), c: "hi" }, { k: (team ? "ARG" : "FRA") + " PPDA", v: other.ppda.toFixed(2) }]);
        api.ctx({ pressingTeam: team ? "France" : "Argentina", zoneX: z, ppda: +cur.ppda.toFixed(2), opponentPpda: +other.ppda.toFixed(2) });
      }
      draw();
    },
  });

  L2.steps.push({
    id: "net", title: "Build a pass network", flow: 5,
    brief: `<p>A <b>pass network</b> shows a team's shape and its connections: each player sits at the average location of their passes and receptions; lines are completed passes between the pair.</p><p>It's computed live from the 4,407 events. Use the window "until first sub" so it shows a single XI.</p>`,
    tasks: [{ id: "click", t: "Click the busiest player (biggest circle)" }, { id: "fra", t: "Switch to France: spot the long-ball link" }, { id: "thr", t: "Raise the minimum passes to 8+" }],
    code: `passes = ev[(ev.team == team) & (ev.type == "Pass")\n           & (ev.outcome == "Complete") & (ev.game_time < first_sub)]\n\nnodes = pd.concat([passes[["player", "x", "y"]],\n                   passes[["pass_recipient", "end_x", "end_y"]]\n                     .set_axis(["player", "x", "y"], axis=1)])\nnodes = nodes.groupby("player")[["x", "y"]].mean()\nedges = passes.apply(lambda r: tuple(sorted((r.player, r.pass_recipient))), axis=1).value_counts()`,
    render(api) {
      const ev = LV.events(), d = api.D.l1;
      let team = 0, thr = 3, win = "sub", picked = null, model;
      api.row(K.seg({ label: "Team", options: [[0, "Argentina"], [1, "France"]], value: 0, onChange: (v) => { team = v; picked = null; if (v === 1) api.done("fra"); build(); } }),
        K.slider({ label: "Min passes", min: 1, max: 20, value: thr, onInput: (v) => { thr = v; if (v >= 8) api.done("thr"); pitch.redraw(); } }),
        K.seg({ label: "Window", options: [["sub", "Until first sub"], ["all", "Whole match"]], value: win, onChange: (v) => { win = v; build(); } }));
      const el = api.box();
      function build() {
        const end = win === "sub" ? d.first_sub[d.teams[team]] : 999;
        const ps = ev.filter((e) => e.team === team && e.type === "Pass" && e.out === "Complete" && e.min < end && e.rec != null && e.per <= 4);
        const acc = {};
        const add = (p, x, y) => { (acc[p] ||= { x: 0, y: 0, n: 0, passes: 0 }); acc[p].x += x; acc[p].y += y; acc[p].n++; };
        const edges = {};
        for (const e of ps) {
          add(e.p, e.x, e.y); add(e.rec, e.ex, e.ey); acc[e.p].passes++;
          const k = [e.p, e.rec].sort((a, b) => a - b).join("-");
          edges[k] = (edges[k] || 0) + 1;
        }
        const nodes = Object.entries(acc).map(([p, v]) => ({ p: +p, x: v.x / v.n, y: v.y / v.n, passes: v.passes, recv: v.n - v.passes }));
        model = { nodes, edges: Object.entries(edges).map(([k, c]) => ({ a: +k.split("-")[0], b: +k.split("-")[1], c })), n: ps.length };
        pitch.redraw();
        info();
      }
      const pitch = K.pitch(el, {
        draw: (P) => {
          if (!model) return "";
          const pos = Object.fromEntries(model.nodes.map((n) => [n.p, n]));
          const mx = Math.max(...model.edges.map((e) => e.c), 1), mp = Math.max(...model.nodes.map((n) => n.passes), 1);
          let g = "";
          for (const e of model.edges.filter((e) => e.c >= thr)) {
            const A = pos[e.a], B = pos[e.b]; if (!A || !B) continue;
            const on = picked != null && (e.a === picked || e.b === picked);
            const [x1, y1] = P.map(A.x, A.y), [x2, y2] = P.map(B.x, B.y);
            g += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${on ? "#c8ff2e" : LV.TEAMLITE[team]}" stroke-opacity="${on ? 0.95 : 0.25 + 0.6 * e.c / mx}" stroke-width="${1 + 7 * e.c / mx}" stroke-linecap="round"/>`;
          }
          for (const n of model.nodes) {
            const [x, y] = P.map(n.x, n.y), r = 9 + 13 * Math.sqrt(n.passes / mp);
            const pl = d.players[n.p];
            g += `<circle cx="${x}" cy="${y}" r="${r}" fill="${LV.TEAM[team]}" stroke="${picked === n.p ? "#c8ff2e" : "#eef4ea"}" stroke-width="${picked === n.p ? 3 : 1.5}"/>`;
            g += `<text x="${x}" y="${y + 6}" text-anchor="middle" class="kit" font-size="${Math.max(13, r * 0.95)}" fill="#06110b">${esc(pl?.k ?? "")}</text>`;
            g += `<text x="${x}" y="${y + r + 13}" text-anchor="middle" class="lbl">${esc(LV.short(pl?.n))}</text>`;
          }
          return g;
        },
      });
      el.addEventListener("click", (e) => {
        const P = pitch.P(); if (!P || !model) return;
        const r = el.getBoundingClientRect();
        const n = LV.nearest(P, model.nodes, e.clientX - r.left, e.clientY - r.top, (n) => [n.x, n.y], 26);
        picked = n ? n.p : null;
        if (n && n.passes === Math.max(...model.nodes.map((m) => m.passes))) api.done("click");
        pitch.redraw(); info();
      });
      function info() {
        const top = model.edges.slice().sort((a, b) => b.c - a.c)[0];
        const pn = picked != null ? model.nodes.find((n) => n.p === picked) : null;
        api.read(pn ? [{ k: "Player", v: LV.pname(pn.p), c: "hi" }, { k: "Passes", v: String(pn.passes) }, { k: "Received", v: String(pn.recv) }]
          : [{ k: "Completed passes", v: String(model.n) }, { k: "Strongest link", v: top ? `${LV.short(LV.pname(top.a))}–${LV.short(LV.pname(top.b))}` : "–", c: "hi" }, { k: "Count", v: top ? String(top.c) : "–" }]);
        api.ctx({ team: d.teams[team], window: win, threshold: thr, picked: pn ? LV.pname(pn.p) : null, strongest: top ? [LV.pname(top.a), LV.pname(top.b), top.c] : null });
      }
      build();
    },
  });

  L2.steps.push({
    id: "styles", title: "Team styles at the World Cup", flow: 4,
    brief: `<p>Put two team metrics on one chart and styles appear: <b>possession</b> (share of passes) against <b>PPDA</b> (pressing). Top-right teams dominate the ball and press; bottom-left teams sit deep and counter.</p><p>Style isn't success over seven matches: compare where the semi-finalists sit.</p>`,
    tasks: [{ id: "esp", t: "Find Spain" }, { id: "mar", t: "Find Morocco, the low-possession semi-finalists" }],
    code: `tm = metrics.team_match_summary(ev)          # one row per team per match\nteams = tm.groupby("team")[["possession", "ppda", "xg", "xg_against"]].mean()\n\nplt.scatter(teams.possession * 100, teams.ppda)\nplt.gca().invert_yaxis()                      # up = more pressing`,
    render(api) {
      const T = api.D.l2.teams;
      let pick = "Argentina";
      api.row(K.select({ label: "Team", options: T.map((t) => t.team).sort(), value: pick, onChange: (v) => { pick = v; upd(); } }), h("span", { class: "hint" }, "or click a dot"));
      const el = api.box();
      let geo = null;
      const ch = K.mount(el, (W, H) => {
        const m = { l: 48, r: 16, t: 26, b: 34 };
        const xs = K.scale(30, 78, m.l, W - m.r), ys = K.scale(36, 6, H - m.b, m.t);
        geo = { xs, ys };
        let g = K.axes(W, H, m, xs, ys, { xl: "possession (% of passes)", yl: "PPDA (up = more pressing)", yt: [10, 15, 20, 25, 30, 35] });
        g += `<text x="${W - m.r - 4}" y="${m.t + 14}" text-anchor="end" fill="#6d8a76" font-size="12">dominate + press</text><text x="${m.l + 6}" y="${H - m.b - 8}" fill="#6d8a76" font-size="12">sit deep + counter</text>`;
        for (const t of T) {
          const on = t.team === pick;
          g += `<circle cx="${xs(t.possession * 100)}" cy="${ys(t.ppda)}" r="${on ? 9 : 6}" fill="${on ? "#c8ff2e" : "rgba(238,244,234,.35)"}" stroke="#06110b" stroke-width="1.5"/>`;
          if (on || ["Spain", "Morocco", "Argentina", "France", "Germany", "Japan", "Croatia"].includes(t.team)) g += `<text x="${xs(t.possession * 100) + 10}" y="${ys(t.ppda) + 4}" class="lbl" ${on ? 'fill="#c8ff2e"' : ""}>${esc(t.team)}</text>`;
        }
        return `<svg width="${W}" height="${H}">${g}</svg>`;
      });
      el.addEventListener("click", (e) => {
        if (!geo) return;
        const r = el.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
        let best = null, bd = 18;
        for (const t of T) { const d = Math.hypot(geo.xs(t.possession * 100) - px, geo.ys(t.ppda) - py); if (d < bd) { bd = d; best = t; } }
        if (best) { pick = best.team; upd(); }
      });
      function upd() {
        const t = T.find((x) => x.team === pick);
        ch.redraw();
        api.read([{ k: "Team", v: t.team, c: "hi" }, { k: "Possession", v: K.pct(t.possession) }, { k: "PPDA", v: t.ppda.toFixed(1) }, { k: "xG / match", v: t.xg.toFixed(2) }, { k: "xGA / match", v: t.xga.toFixed(2) }, { k: "Goals", v: `${t.goals}–${t.ga}` }]);
        api.ctx({ team: t });
        if (pick === "Spain") api.done("esp");
        if (pick === "Morocco") api.done("mar");
      }
      upd();
    },
  });

  L2.steps.push({
    id: "quiz", title: "Full-time quiz", flow: 5, brief: "<p>Lock in Level 2.</p>",
    tasks: [{ id: "q1", t: "Question 1" }, { id: "q2", t: "Question 2" }, { id: "q3", t: "Question 3" }],
    quiz: [
      { q: "With no minutes filter, Romelu Lukaku tops npxG per 90. Why shouldn't you trust that?", o: ["Per 90 is the wrong unit", "He played only 63 minutes: tiny samples give extreme rates", "xG doesn't apply to strikers"], a: 1, why: "A minimum-minutes filter (about 270' in a tournament) removes small-sample noise." },
      { q: "Team A has a PPDA of 8, team B 17. Which presses more intensely?", o: ["Team A", "Team B", "Can't tell"], a: 0, why: "Fewer opponent passes per defensive action means a more aggressive press." },
      { q: "Why stop a pass network at the first substitution?", o: ["To show one coherent XI's shape", "Substitutes have no passes", "StatsBomb has no data after subs"], a: 0, why: "Mixing two line-ups blurs the average positions; one XI gives a readable shape." },
    ],
  });

  // ================================================================== LEVEL 3
  const L3 = {
    id: "l3", name: "Warehouse, SQL & scouting", short: "Scale & scout", tag: "664 matches", data: ["l3"],
    flow: ["Raw JSON", "Parquet", "DuckDB", "SQL", "Quality", "Profiles", "Similarity"],
    steps: [],
  };
  const COMP_SHORT = { wc2022: "World Cup 2022", euro2024: "Euro 2024", euro2020: "Euro 2020", afcon2023: "AFCON 2023", copa2024: "Copa América 2024", leverkusen2324: "Leverkusen 23/24", pl1516: "Premier League 15/16" };
  L3.steps.push({
    id: "build", title: "From 3 GB of JSON to 0.2 seconds", flow: 2,
    brief: `<p>Parsing JSON for every question doesn't scale past a few matches. The lab's warehouse does what clubs do with cloud tools, on your laptop:</p><p><b>raw JSON</b> (cached once) → <b>Parquet</b> (columnar, compressed) → <b>DuckDB</b> (SQL over the files, no server).</p><p>Press the button to watch the build. The sizes and counts are the real ones from this lab.</p>`,
    tasks: [{ id: "run", t: "Run <code>footlab build</code>" }],
    code: `$ footlab build --bundle core\n\n# python equivalent\nfrom footlab.data import warehouse\nwarehouse.build(["wc2022", "euro2024", "euro2020", "afcon2023",\n                 "copa2024", "leverkusen2324", "pl1516"])\nwarehouse.sql("SELECT COUNT(*) FROM events")     # 2,329,990`,
    render(api) {
      const d = api.D.l3, ov = d.overview;
      let prog = 0, raf = null;
      const btn = K.btn("▶ Run footlab build", () => { prog = 0; btn.disabled = true; anim(); }, "go");
      api.row(btn, h("span", { class: "hint" }, "Replays the real build: 664 matches, about a minute of downloads and parsing."));
      const [a, b] = api.split("split even");
      const stages = h("div", { class: "card", style: { height: "100%" } });
      a.append(stages);
      const bars = h("div", { class: "card", style: { height: "100%" } });
      b.append(bars);
      const tot = ov.reduce((s, r) => s + r.matches, 0);
      function paint() {
        const pq = Object.values(d.sizes_mb).reduce((s, v) => s + v, 0);
        const k = Math.min(1, prog);
        stages.innerHTML = "";
        stages.append(h("h4", {}, "The pipeline"));
        for (const [name, val, sub, on] of [["Raw JSON", (d.raw_mb / 1000).toFixed(1) + " GB", "data/raw/statsbomb · cached once", k > 0], ["Parquet", (pq / 1000).toFixed(2) + " GB", "data/processed · 1 file per competition", k > 0.55], ["DuckDB", "0.2 s", "per query over 2.3M events", k >= 1]]) {
          stages.append(h("div", { class: "mv" + (on ? " ok" : "") }, h("span", { class: "ck" }, on ? "✓" : ""), h("div", {}, h("b", { style: { font: "800 22px var(--disp)" } }, name + " · " + val), h("div", { class: "hint" }, sub))));
        }
        K.bars(bars, ov.map((r) => ({ label: r.competition + " " + r.season, value: r.matches * k, sub: (r.events / 1000).toFixed(0) + "k events" })), { max: Math.max(...ov.map((r) => r.matches)), fmt: (v) => Math.round(v) + " matches" });
        bars.prepend(h("h4", {}, "Matches built"));
        api.read([{ k: "Matches", v: String(Math.round(tot * k)), c: k >= 1 ? "hi" : "" }, { k: "Events", v: (2.33 * k).toFixed(2) + "M" }, { k: "Shots", v: String(Math.round(ov.reduce((s, r) => s + r.shots, 0) * k)) }]);
      }
      function anim() {
        prog += 0.012;
        paint();
        if (prog < 1) raf = requestAnimationFrame(anim);
        else { btn.disabled = false; btn.textContent = "↻ Run again"; api.done("run"); }
      }
      api.cleanup(() => cancelAnimationFrame(raf));
      paint();
      api.ctx({ rawMB: d.raw_mb, parquetMB: d.sizes_mb, matches: tot });
    },
  });

  const QUERIES = {
    scorers: { name: "Top scorers", sql: (c) => `SELECT player, COUNT(*) AS goals,\n       ROUND(SUM(shot_statsbomb_xg), 2) AS xg\nFROM shots\nWHERE competition_key = '${c}'\n  AND outcome = 'Goal' AND period <= 4\nGROUP BY player\nORDER BY goals DESC, xg DESC\nLIMIT 8` },
    xg: { name: "Team xG table", sql: (c) => `SELECT team, COUNT(DISTINCT match_id) AS matches,\n       ROUND(SUM(shot_statsbomb_xg), 1) AS xg,\n       COUNT(*) FILTER (WHERE outcome = 'Goal') AS goals\nFROM shots\nWHERE competition_key = '${c}' AND period <= 4\nGROUP BY team\nORDER BY xg DESC\nLIMIT 10` },
    pl: { name: "PL 15/16: points vs xG", sql: () => `WITH tm AS (\n  SELECT t.match_id, t.team, t.xg, t.goals,\n         o.xg AS xga, o.goals AS ga\n  FROM team_match t\n  JOIN team_match o ON o.match_id = t.match_id AND o.team <> t.team\n  WHERE t.competition_key = 'pl1516')\nSELECT team, COUNT(*) AS played,\n       SUM(CASE WHEN goals > ga THEN 3 WHEN goals = ga THEN 1 ELSE 0 END) AS points,\n       SUM(goals) - SUM(ga) AS goal_diff,\n       ROUND(SUM(xg) - SUM(xga), 1) AS xg_diff\nFROM tm GROUP BY team ORDER BY points DESC LIMIT 10` },
  };
  L3.steps.push({
    id: "sql", title: "The SQL console", flow: 3, liveCode: true,
    brief: `<p>With the warehouse built, any question is one SQL query away. Views available: <code>events</code>, <code>shots</code>, <code>passes</code>, <code>team_match</code>, <code>matches</code>, <code>minutes</code>.</p><p>Pick a query and a competition, press <b>Run</b>. The results are what DuckDB returned in this lab.</p>`,
    tasks: [{ id: "three", t: "Run three different queries" }, { id: "euro", t: "Find the Euro 2024 top scorers" }, { id: "pl", t: "Check whether Leicester had the best xG difference in 2015/16" }],
    code: "",
    render(api) {
      const d = api.D.l3;
      let qk = "scorers", comp = "wc2022";
      const ran = new Set();
      const compSel = K.select({ label: "Competition", options: Object.keys(d.scorers).map((k) => [k, COMP_SHORT[k] || k]), value: comp, onChange: (v) => { comp = v; show(false); } });
      api.row(K.seg({ label: "Query", options: Object.entries(QUERIES).map(([k, v]) => [k, v.name]), value: qk, onChange: (v) => { qk = v; compSel.style.display = v === "pl" ? "none" : ""; show(false); } }), compSel,
        K.btn("▶ Run", () => show(true), "go"));
      const [a, b] = api.split("split even");
      const sqlBox = h("pre", { class: "code", style: { height: "100%", overflow: "auto" } });
      a.append(sqlBox);
      const res = h("div", { class: "card", style: { height: "100%" } });
      b.append(res);
      function show(run) {
        const sql = QUERIES[qk].sql(comp);
        sqlBox.innerHTML = K.code(sql);
        api.code(`from footlab.data import warehouse\n\nwarehouse.sql("""\n${sql}\n""")`);
        res.innerHTML = "";
        if (!run) { res.append(h("p", { class: "hint" }, "Press Run to execute.")); return; }
        const rows = qk === "scorers" ? d.scorers[comp] : qk === "xg" ? d.xg_tables[comp] : d.pl1516;
        const cols = Object.keys(rows[0] || {}).map((k) => ({ k, t: k, num: typeof rows[0][k] === "number" }));
        const t = h("div");
        res.append(h("h4", {}, `${rows.length} rows · 0.2 s`), t);
        const best = qk === "pl" ? Math.max(...rows.map((r) => r.xg_diff)) : null;
        K.table(t, cols, rows, { hiRow: (r, i) => (qk === "pl" ? r.xg_diff === best || r.team === "Leicester City" : i === 0) });
        ran.add(qk + comp);
        if (ran.size >= 3) api.done("three");
        if (qk === "scorers" && comp === "euro2024") api.done("euro");
        if (qk === "pl") api.done("pl");
        api.read([{ k: "Rows", v: String(rows.length) }, { k: "Top", v: String(rows[0]?.player || rows[0]?.team || ""), c: "hi" }]);
        api.ctx({ query: QUERIES[qk].name, competition: comp, result: rows.slice(0, 5) });
      }
      show(false);
    },
  });

  L3.steps.push({
    id: "dq", title: "Trust, but verify", flow: 4,
    brief: `<p>Pros test their data like code. Before any analysis on a new load, run checks you trust. Three that matter for event data:</p><p><b>Do the events reproduce the score?</b> · <b>Do minutes add up?</b> · <b>Are coordinates on the pitch?</b></p><p>Open each check to see what it found in our 664 matches, and what a failure would mean.</p>`,
    tasks: [{ id: "c1", t: "Open the scoreline check" }, { id: "c2", t: "Open the minutes check" }, { id: "c3", t: "Open the coordinates check" }],
    code: `-- (a) events reproduce the official score (shots + own goals)\nSELECT competition_key, COUNT(*) AS matches,\n       SUM(CASE WHEN h.goals = home_score AND a.goals = away_score THEN 1 ELSE 0 END) AS consistent\nFROM matches ...\n\n-- (b) minutes per team ~ 11 x match length\n-- (c) SELECT COUNT(*) FROM events WHERE x < 0 OR x > 120 OR y < 0 OR y > 80`,
    codeTitle: "SQL · data-quality checks",
    render(api) {
      const checks = [
        { id: "c1", name: "Goals match the scoreline", status: "pass", big: "664 / 664", detail: "Once own goals ('Own Goal For' events) are added, every match's events reproduce the official result. Without them, Leicester's 2015/16 total would be one point short: exactly the kind of gap a check should explain." },
        { id: "c2", name: "Minutes add up", status: "pass", big: "median 94.5'", detail: "Summed per team and divided by 11: median 94.5 minutes (normal time + stoppage), max 126.1 (extra time), min 82.3 (teams with players sent off). Anything outside that range would mean missing substitutions." },
        { id: "c3", name: "Coordinates on the pitch", status: "warn", big: "4 of 2.3M", detail: "Four events sit slightly outside 0–120 × 0–80. Negligible: log them, clip or drop, move on. A thousand would mean a coordinate-system bug." },
      ];
      let open = null;
      const wrap = api.box("viz");
      wrap.style.display = "grid"; wrap.style.gridTemplateColumns = "repeat(auto-fit,minmax(220px,1fr))"; wrap.style.gap = "12px"; wrap.style.alignContent = "start"; wrap.style.overflow = "auto";
      function paint() {
        wrap.innerHTML = "";
        for (const c of checks) {
          const col = c.status === "pass" ? "#c8ff2e" : "#ffd23f";
          const card = h("button", { type: "button", class: "card", style: { textAlign: "left", cursor: "pointer", borderColor: open === c.id ? col : "" } },
            h("div", { style: { display: "flex", alignItems: "center", gap: "10px" } }, h("span", { style: { width: "14px", height: "14px", borderRadius: "50%", background: col, boxShadow: `0 0 14px ${col}` } }), h("h4", { style: { margin: 0 } }, c.name)),
            h("div", { style: { font: "900 38px var(--disp)", margin: "8px 0 4px", color: col } }, c.big),
            h("div", { class: "hint" }, c.status === "pass" ? "PASS" : "WARN · tolerable"),
            open === c.id ? h("p", { style: { margin: "10px 0 0", fontSize: "14px" } }, c.detail) : h("p", { class: "hint", style: { margin: "10px 0 0" } }, "Click to open"));
          card.onclick = () => { open = c.id; api.done(c.id); paint(); };
          wrap.append(card);
        }
        api.read([{ k: "Checks", v: "3" }, { k: "Passing", v: "2", c: "hi" }, { k: "Warnings", v: "1" }]);
        api.ctx({ opened: open });
      }
      paint();
    },
  });

  // players table helpers
  LV.l3players = () => {
    if (LV._p3) return LV._p3;
    const d = D().l3;
    LV._p3 = d.players.map((r) => { const o = { name: r[0], team: r[1], pos: r[2], minutes: r[3] }; d.metric_cols.forEach((m, i) => (o[m] = r[4 + i])); return o; });
    return LV._p3;
  };
  LV.percentiles = (p, metrics) => {
    const pool = LV.l3players().filter((x) => x.pos === p.pos);
    return Object.fromEntries(metrics.map((m) => [m, M.pctRank(pool.map((x) => x[m]), p[m])]));
  };
  LV.similar = (p, n = 8) => {
    const d = D().l3, metrics = d.role_metrics[p.pos] || d.role_metrics.CM;
    const pool = LV.l3players().filter((x) => x.pos === p.pos);
    const { Z } = M.standardize(pool.map((x) => metrics.map((m) => x[m])));
    const i = pool.indexOf(p);
    return pool.map((x, j) => ({ ...x, sim: M.cosine(Z[j], Z[i]), z: Z[j] })).filter((x) => x !== pool[i] && x.name !== p.name).sort((a, b) => b.sim - a.sim).slice(0, n).concat([{ ...p, z: Z[i], self: true }]);
  };
  const POS = { ST: "striker", W: "winger", AM: "attacking mid", CM: "midfielder", FB: "full-back", CB: "centre-back", GK: "goalkeeper" };

  LV.radar = (...a) => radarSVG(...a);
  function radarSVG(W, H, labels, series) {
    const cx = W / 2, cy = H / 2 + 6, R = Math.min(W, H) / 2 - 58, n = labels.length;
    const pt = (i, v) => { const a = -Math.PI / 2 + (i / n) * 2 * Math.PI; return [cx + Math.cos(a) * R * v / 100, cy + Math.sin(a) * R * v / 100]; };
    let g = "";
    for (const r of [25, 50, 75, 100]) g += `<polygon points="${labels.map((_, i) => pt(i, r).join(",")).join(" ")}" fill="none" stroke="rgba(238,244,234,${r === 100 ? 0.25 : 0.09})"/>`;
    labels.forEach((l, i) => { const [x, y] = pt(i, 100); const [lx, ly] = pt(i, 122); g += `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="rgba(238,244,234,.08)"/><text x="${lx}" y="${ly + 4}" text-anchor="middle" fill="#a2b8a8" font-size="11.5">${esc(l)}</text>`; });
    for (const s of series) {
      const pts = s.v.map((v, i) => pt(i, v).join(",")).join(" ");
      g += `<polygon points="${pts}" fill="${s.c}" fill-opacity=".16" stroke="${s.c}" stroke-width="2.5"/>`;
      s.v.forEach((v, i) => { const [x, y] = pt(i, v); g += `<circle cx="${x}" cy="${y}" r="3.5" fill="${s.c}"/>`; });
    }
    return `<svg width="${W}" height="${H}">${g}</svg>`;
  }

  L3.steps.push({
    id: "radar", title: "Percentiles & radars", flow: 5,
    brief: `<p>A winger with 2 key passes per 90 is ordinary; a centre-back with 2 is extraordinary. So percentiles are computed <b>within the position group</b>, here across five international tournaments (min. 270').</p><p>Radar pitfalls to say out loud: the chosen metrics define the story, and percentiles hide how far apart players really are.</p>`,
    tasks: [{ id: "pick", t: "Load any player with the search box" }, { id: "cb", t: "Look at a <b>centre-back</b>: the metrics change with the role" }, { id: "cmp", t: "Compare two players of the same position" }],
    code: `pool = table[table.position_group == player.position_group]\npct = pool[metrics].rank(pct=True) * 100        # 0-100 within the group\n\nscouting.radar(table, player_id, compare_id=other_id)`,
    render(api) {
      const P = LV.l3players(), d = api.D.l3, names = P.map((p) => p.name);
      let A = P.find((p) => p.name === "Lamine Yamal") || P[0], B = P.find((p) => p.name === "Jamal Musiala") || null;
      api.row(K.search({ label: "Player", items: names, value: A.name, onPick: (n) => { A = P.find((p) => p.name === n); api.done("pick"); if (A.pos === "CB") api.done("cb"); if (B && B.pos !== A.pos) B = null; upd(); } }),
        K.search({ label: "Compare", items: names, value: B?.name || "", placeholder: "Same position…", onPick: (n) => { const c = P.find((p) => p.name === n); if (c.pos === A.pos) { B = c; api.done("cmp"); } else api.toast("Pick the same position group"); upd(); } }));
      const [a, b] = api.split();
      const tbl = h("div", { class: "card", style: { height: "100%" } });
      b.append(tbl);
      let mets = [], pa = {}, pb = {};
      const ch = K.mount(a, (W, H) => radarSVG(W, H, mets.map((m) => d.metric_labels[m] || m), [{ v: mets.map((m) => pa[m]), c: "#c8ff2e" }].concat(B ? [{ v: mets.map((m) => pb[m]), c: "#f2602f" }] : [])));
      function upd() {
        mets = d.role_metrics[A.pos] || d.role_metrics.CM;
        pa = LV.percentiles(A, mets);
        pb = B ? LV.percentiles(B, mets) : {};
        ch.redraw();
        const rows = mets.map((m) => ({ m: d.metric_labels[m] || m, a: A[m], ap: pa[m], b: B ? B[m] : null, bp: B ? pb[m] : null }));
        const cols = [{ k: "m", t: "Per 90" }, { k: "a", t: A.name.split(" ").slice(-1)[0], num: true, f: (v) => fmt(v) }, { k: "ap", t: "pct", num: true, f: (v) => Math.round(v) }];
        if (B) cols.push({ k: "b", t: B.name.split(" ").slice(-1)[0], num: true, f: (v) => fmt(v) }, { k: "bp", t: "pct", num: true, f: (v) => Math.round(v) });
        tbl.innerHTML = "";
        tbl.append(h("h4", {}, `${A.name} · ${POS[A.pos] || A.pos} · ${A.minutes}'`), h("div", { class: "legend", style: { marginBottom: "8px" } }, h("span", {}, h("i", { style: { background: "#c8ff2e" } }), A.name), B ? h("span", {}, h("i", { style: { background: "#f2602f" } }), B.name) : null));
        const t = h("div"); tbl.append(t);
        K.table(t, cols, rows);
        const best = mets.reduce((m, k) => (pa[k] > pa[m] ? k : m), mets[0]);
        api.read([{ k: "Player", v: A.name, c: "hi" }, { k: "Group", v: A.pos }, { k: "Minutes", v: String(A.minutes) }, { k: "Best metric", v: (d.metric_labels[best] || best) + " · " + Math.round(pa[best]) }]);
        api.ctx({ player: A.name, position: A.pos, minutes: A.minutes, percentiles: Object.fromEntries(mets.map((m) => [m, Math.round(pa[m])])), compare: B?.name });
      }
      upd();
    },
  });

  L3.steps.push({
    id: "sim", title: "Find me the next…", flow: 6,
    brief: `<p>Similarity search turns a reference player into a shortlist: <b>z-score</b> each metric within the position group (so all metrics share one scale), then rank everyone by <b>cosine similarity</b> of their profile vectors.</p><p>The heat strip shows each profile: lime = above average, coral = below. Similar style ≠ equally good. That's what the video is for.</p>`,
    tasks: [{ id: "yamal", t: "Click Yamal's closest match to make him the new reference" }, { id: "other", t: "Search a striker or a centre-back and compare the strips" }],
    code: `Z = StandardScaler().fit_transform(pool[metrics])     # z-scores within position\nZ = PCA(n_components=0.9).fit_transform(Z)              # drop redundancy (in footlab)\nsims = cosine_similarity(Z, Z[ref_index])\nshortlist = pool.assign(similarity=sims).nlargest(8, "similarity")`,
    render(api) {
      const P = LV.l3players(), d = api.D.l3;
      let A = P.find((p) => p.name === "Lamine Yamal") || P[0];
      const refSearch = K.search({ label: "Reference player", items: P.map((p) => p.name), value: A.name, onPick: (n) => { A = P.find((p) => p.name === n); upd(); } });
      api.row(refSearch, h("span", { class: "hint" }, "Click any name in the list to make them the reference"));
      const box = api.box("viz card");
      function upd() {
        const mets = d.role_metrics[A.pos] || d.role_metrics.CM;
        const sims = LV.similar(A);
        const self = sims.pop();
        box.innerHTML = "";
        const grid = h("div", { style: { display: "grid", gridTemplateColumns: `minmax(150px,1.3fr) repeat(${mets.length},minmax(18px,1fr)) minmax(110px,1fr)`, gap: "3px", alignItems: "center", fontSize: "13px" } });
        grid.append(h("span", { class: "cl" }, "Player"), ...mets.map((m) => h("span", { class: "cl", title: d.metric_labels[m] || m, style: { writingMode: "vertical-rl", transform: "rotate(180deg)", height: "86px", fontSize: "10px" } }, d.metric_labels[m] || m)), h("span", { class: "cl" }, "Similarity"));
        const cell = (z) => { const v = Math.max(-2, Math.min(2, z)); const c = v >= 0 ? `rgba(200,255,46,${0.15 + 0.4 * v})` : `rgba(242,96,47,${0.15 - 0.4 * v})`; return h("span", { style: { height: "22px", borderRadius: "4px", background: c } }); };
        const rowEl = (p, isSelf, rank) => {
          const nm = h(isSelf ? "span" : "button", { type: isSelf ? null : "button", title: isSelf ? null : "Make reference", style: { color: isSelf ? "#c8ff2e" : "", fontWeight: isSelf ? 700 : 400, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", textAlign: "left", background: "none", border: 0, padding: 0, cursor: isSelf ? "default" : "pointer", textDecoration: isSelf ? "none" : "underline dotted rgba(238,244,234,.35)" } }, `${p.name} · ${p.team}`);
          if (!isSelf) nm.onclick = () => { if (rank === 0 && A.name === "Lamine Yamal") api.done("yamal"); A = P.find((x) => x.name === p.name) || A; upd(); };
          return [nm, ...p.z.map(cell), h("span", { class: "bt", style: { height: "14px" } }, isSelf ? h("i", { style: { width: "100%", background: "#c8ff2e" } }) : h("i", { style: { width: Math.max(0, p.sim) * 100 + "%", background: "#a2b8a8" } }))];
        };
        grid.append(...rowEl(self, true, -1));
        sims.forEach((p, i) => grid.append(...rowEl(p, false, i)));
        box.append(h("h4", {}, `Closest ${POS[A.pos] || A.pos}s to ${A.name}`), grid);
        refSearch.set(A.name);
        api.read([{ k: "Reference", v: A.name }, { k: "Closest", v: sims[0]?.name || "–", c: "hi" }, { k: "Cosine", v: sims[0] ? sims[0].sim.toFixed(3) : "–" }, { k: "Pool", v: String(P.filter((x) => x.pos === A.pos).length) }]);
        api.ctx({ reference: A.name, position: A.pos, top: sims.slice(0, 5).map((s) => [s.name, +s.sim.toFixed(3)]) });
        if (A.name !== "Lamine Yamal" && ["ST", "CB"].includes(A.pos)) api.done("other");
      }
      upd();
    },
  });

  L3.steps.push({
    id: "quiz", title: "Full-time quiz", flow: 6, brief: "<p>Lock in Level 3.</p>",
    tasks: [{ id: "q1", t: "Question 1" }, { id: "q2", t: "Question 2" }, { id: "q3", t: "Question 3" }],
    quiz: [
      { q: "Why Parquet + DuckDB instead of re-reading JSON?", o: ["JSON can't store events", "Columnar files + an in-process SQL engine query millions of rows in milliseconds", "DuckDB adds xG"], a: 1, why: "The same pattern as a cloud warehouse, on a laptop: parse once, query many times." },
      { q: "Without own goals, Leicester's 2015/16 points come out one short. What does that teach?", o: ["StatsBomb is wrong", "Run data-quality checks that reconcile with known facts before trusting a table", "Own goals don't matter"], a: 1, why: "Checks like goals-vs-scoreline explain gaps before they reach a decision." },
      { q: "Yamal's nearest 'similar player' has cosine 0.98. What does that mean?", o: ["They're equally good", "Their per-90 profiles point in nearly the same direction (similar style)", "They play for the same team"], a: 1, why: "Cosine compares the shape of profiles, not their level. Video decides quality." },
    ],
  });

  window.LEVELS = [L1, L2, L3];
})();
