/* Matchday Lab · Scout Room: a Football Manager-style recruitment game on real young-player data.
   Data: transfermarkt-datasets (CC0), compiled from Transfermarkt; exported by scripts/export_scouting.py.
   Summer 2021 save: scout with what was knowable on 1 July 2021, then fast-forward to see what really happened.
   Summer 2026 save: today's under-22s; no answers yet.
   The loop is the one clubs run: the data screens the market, scouts watch the few, the board signs. */
(function () {
  const { h, esc } = K;
  const LIME = "#c8ff2e", BLUE = "#2f9ae8", CORAL = "#f2602f", GOLD = "#ffd23f", CHALK = "#eef4ea", INK2 = "#a2b8a8", INK3 = "#6d8a76", AQUA = "#5cf2b5";
  const svg = (W, H, g) => `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${g}</svg>`;
  const eur = (m) => (m == null ? "–" : m >= 10 ? `€${Math.round(m)}M` : m >= 1 ? `€${m.toFixed(1)}M` : `€${Math.round(m * 1000)}k`);
  const tickE = (v) => (v >= 1 ? `€${v}M` : `€${Math.round(v * 1000)}k`);
  const pct = (p) => (p == null ? "?" : Math.round(p * 100) + "%");
  const pts = (x) => (x >= 0 ? "+" : "−") + Math.abs(Math.round(x * 100));
  const fmtN = (n) => Math.round(n || 0).toLocaleString("en-GB");
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const hash = (a, b = 0) => { let x = (a * 2654435761 + b * 40503) >>> 0; x ^= x >>> 15; x = Math.imul(x, 2246822507) >>> 0; x ^= x >>> 13; return (x >>> 0) / 4294967296; };
  const gauss = (a, b) => Math.sqrt(-2 * Math.log(Math.max(1e-9, hash(a, b)))) * Math.cos(2 * Math.PI * hash(a, b + 7777));
  const sig = (x) => 1 / (1 + Math.exp(-x));
  const WEEKS = 8, MAXV = 6;

  const POSN = { GK: "Goalkeeper", CB: "Centre-back", FB: "Full-back", DM: "Defensive mid", CM: "Central mid", AM: "Attacking mid", W: "Winger", ST: "Striker" };
  const GROUP = { GK: "D", CB: "D", FB: "D", DM: "M", CM: "M", AM: "M", W: "A", ST: "A" };
  // Three fictional scouts. "Eye" is Football Manager's Judging Player Potential: how close a viewing gets to the truth.
  const SCOUTS = [
    { id: "s1", name: "Callum Reid", ini: "CR", eye: 15, spec: "D", specName: "defenders & keepers", base: "Manchester" },
    { id: "s2", name: "Inês Duarte", ini: "ID", eye: 17, spec: "M", specName: "midfielders", base: "Lisbon" },
    { id: "s3", name: "Mira Kovač", ini: "MK", eye: 13, spec: "A", specName: "wingers & strikers", base: "Zagreb" },
  ];
  const SC = Object.fromEntries(SCOUTS.map((s) => [s.id, s]));
  const eyeFor = (sc, o) => sc.eye + (GROUP[o.pos] === sc.spec ? 3 : 0);
  const sdRead = (sc, o) => Math.max(0.6, 2.2 - 0.07 * eyeFor(sc, o));
  // The projection ladder: what a scout writes at the bottom of a report. Levels are defined on real outcomes.
  const LADDER = [
    { name: "Lower level", short: "Lower", line: "none of the rungs above" },
    { name: "Good-league pro", short: "Pro", line: "a €2M+ player, or a regular in one of the 14 leagues" },
    { name: "Top-five squad player", short: "Squad", line: "500+ minutes in a top-five-league season, or €8M+" },
    { name: "Top-five starter", short: "Starter", line: "1,800+ minutes in a top-five-league season" },
    { name: "Elite", short: "Elite", line: "becomes a €40M+ player" },
  ];
  const LCOL = ["#6d8a76", "#a2b8a8", GOLD, LIME, AQUA];

  // data attributes: what each 1–20 number means and the real number behind it
  const ATTR = [
    { s: "Minutes", raw: (o) => `${fmtN(o.min1)}′ in the league`, tip: "League minutes last season, against all under-22s" },
    { s: "Experience", raw: (o) => `${fmtN(o.exp)} weighted min`, tip: "Minutes over two seasons, weighted by league strength and European games (CIES-style experience capital)" },
    { s: "League", raw: (o) => LG(o.league), tip: "How strong his league is: the average value of its regulars" },
    { s: "Europe", raw: (o) => (o.eur1 ? `${fmtN(o.eur1)}′ in Europe` : "no European games"), tip: "Minutes in the Champions League, Europa League, Conference League and qualifiers" },
    { s: "Goals", raw: (o) => `${o.raw[0].toFixed(2)} goals/90`, tip: "Goals per 90, pulled towards the position average when minutes are few; against his position" },
    { s: "Creativity", raw: (o) => `${o.raw[1].toFixed(2)} assists/90`, tip: "Assists per 90, pulled towards the position average when minutes are few; against his position" },
    { s: "Discipline", raw: (o) => `${o.raw[2].toFixed(2)} cards/90`, tip: "Fewer cards = higher (red counts as three)" },
    { s: "Height", raw: (o) => (o.height ? `${o.height} cm` : "not listed"), tip: "Height against his position: the only physical number in open data" },
    { s: "Trend", raw: (o) => (o.raw[3] == null ? "first valuation" : `${o.raw[3] >= 0 ? "+" : "−"}${Math.abs(Math.round(o.raw[3] * 100))}% in a year`), tip: "Change in market value over the last 12 months" },
    { s: "Price", raw: (o) => eur(o.value), tip: "Market value against all under-22s. High means expensive, not better" },
    { s: "Debut", raw: (o) => (o.debut ? `league debut at ${o.debut.toFixed(1)}` : "no league debut"), tip: "Age at his first league game: earlier = higher" },
  ];
  const RADAR = [0, 1, 2, 3, 10, 4, 5, 6, 7, 8, 9];
  // model features in plain words, with the player's own value
  const FEAT = {
    lv_now: ["Market value", (o) => eur(o.value)], lv_max: ["Highest value so far", () => ""], top5min1: ["Top-five-league minutes", (o) => `${fmtN(o.t5)}′`],
    lvl: ["League level", (o) => LG(o.league)], club_str: ["Club strength", (o) => o.club], height: ["Height", (o) => (o.height ? o.height + " cm" : "n/a")],
    position: ["Position", (o) => POSN[o.pos]], growth: ["Value trend", (o) => ATTR[8].raw(o)], debut_age: ["Debut age", (o) => (o.debut ? o.debut.toFixed(1) : "no debut")],
    age: ["Age", (o) => o.age.toFixed(1)], c90: ["Cards per 90", (o) => o.raw[2].toFixed(2)], min_per_app: ["Minutes per game", (o) => (o.apps ? Math.round(o.min1 / o.apps) + "′" : "–")],
    n_val: ["Time on the radar", (o) => `${(o.vh || []).length} valuations`], cup1: ["Cup minutes", () => ""], min1: ["League minutes", (o) => `${fmtN(o.min1)}′`],
    min2: ["Minutes the season before", (o) => `${fmtN(o.min2)}′`], exp: ["Experience", (o) => fmtN(o.exp)], eur1: ["European minutes", (o) => `${fmtN(o.eur1)}′`],
    g90: ["Goals per 90", (o) => o.raw[0].toFixed(2)], a90: ["Assists per 90", (o) => o.raw[1].toFixed(2)], left: ["Left foot", (o) => o.foot || ""],
  };

  // ================================================================== data
  const S = { d: null, rows: null, byId: null, avg: null };
  const LG = (c) => (S.d && S.d.leagues[c] ? S.d.leagues[c].name : c);
  function prep(d) {
    if (S.d === d) return;
    const c = Object.fromEntries(d.cols.map((k, i) => [k, i]));
    S.d = d;
    S.rows = d.players.map((r) => {
      const o = {};
      for (const k of d.cols) o[k] = r[c[k]];
      o.edge = o.p - o.p_mkt;
      const st = o.stats;
      o.min1 = st[0]; o.min2 = st[1]; o.t5 = st[2]; o.eur1 = st[3]; o.apps = st[4]; o.g = st[5]; o.a = st[6]; o.lvl = st[7]; o.exp = st[8]; o.debut = st[9];
      o.games = o.games || [];
      return o;
    });
    S.byId = new Map(S.rows.map((o) => [o.id, o]));
    S.avg = {};
    for (const p of Object.keys(POSN)) {
      const L = S.rows.filter((o) => o.pos === p);
      S.avg[p] = new Array(11).fill(0).map((_, i) => { const v = L.map((o) => o.attrs[i]).filter((x) => x > 0); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0; });
    }
  }
  const pMkt = (v, age) => { const k = S.d.model.mkt_coef || [0, 2.5, -0.1]; return sig(k[0] + k[1] * Math.log10(Math.max(0.01, v)) + k[2] * age); };
  /** Real outcome on the ladder (2021 save only). */
  function truth(o) {
    if (!o.out) return null;
    const [, peak, , t5, lg, , made] = o.out, mt5 = Math.max(0, ...(t5 || [])), mlg = Math.max(0, ...(lg || []));
    if ((peak || 0) >= 40) return 4;
    if (made || mt5 >= 1800) return 3;
    if (mt5 >= 500 || (peak || 0) >= 8) return 2;
    if ((peak || 0) >= 2 || mlg >= 1800) return 1;
    return 0;
  }

  // ================================================================== game state
  const freshGame = (save) => ({
    v: 2, save, week: 1, spent: 0, signed: [], list: [], views: {}, calls: {}, book: { s1: null, s2: null, s3: null },
    inbox: [{ w: 1, t: "board", text: `Five places, ${eur(40)}, eight weeks. The board wants under-22s who become top-five-league starters. No scout report, no signature.` }],
    over: false, revealed: false,
  });
  const arr = (x) => (Array.isArray(x) ? x : x && typeof x === "object" ? Object.values(x) : []);
  const obj = (x) => (x && typeof x === "object" && !Array.isArray(x) ? x : {});
  /** Fill in anything a saved game is missing (cloud copies can drop empty lists and maps). */
  function normalize(g) {
    const save = +g.save === 2026 ? 2026 : 2021, n = freshGame(save);
    n.week = clamp(+g.week || 1, 1, WEEKS); n.spent = +g.spent || 0;
    n.signed = arr(g.signed).map(Number).filter(Boolean);
    n.list = [...new Set(arr(g.list).map(Number).filter(Boolean).concat(n.signed))];
    for (const [id, v] of Object.entries(obj(g.views))) { const l = arr(v).filter((x) => x && x.by); if (l.length) n.views[id] = l; }
    n.calls = obj(g.calls);
    const bk = obj(g.book); for (const k of Object.keys(n.book)) n.book[k] = bk[k] ? +bk[k] : null;
    const ib = arr(g.inbox).filter((m) => m && m.text); if (ib.length) n.inbox = ib;
    n.over = !!g.over; n.revealed = !!g.revealed;
    return n;
  }
  function migrate(g) {
    if (!g || typeof g !== "object") return null;
    if (g.v === 2) return normalize(g);
    const n = freshGame(g.save);
    Object.assign(n, { week: g.week || 1, spent: g.spent || 0, signed: g.signed || [], over: !!g.over, revealed: !!g.revealed });
    n.list = [...new Set([...(g.shortlist || []), ...(g.signed || [])])];
    for (const [id, r] of Object.entries(g.reported || {})) n.views[id] = [{ w: r.w || 1, by: r.by || "s2" }];
    n.inbox = arr(g.inbox).filter((m) => m && (m.t === "board" || m.t === "sign")).concat(n.inbox).slice(0, 40);
    return normalize(n);
  }
  let APPR = null;
  const games = () => {
    let G = APPR.st.scout;
    if (!G || typeof G !== "object" || Array.isArray(G)) G = APPR.st.scout = { cur: null, g: {} };
    if (!G.g || typeof G.g !== "object") G.g = {};
    return G;
  };
  const game = () => {
    const G = games(); if (!G.cur || !G.g[G.cur]) return null;
    if (!G.g[G.cur].__ok) { const m = migrate(G.g[G.cur]); if (!m) { delete G.g[G.cur]; G.cur = null; return null; } Object.defineProperty(m, "__ok", { value: 1 }); G.g[G.cur] = m; }
    return G.g[G.cur];
  };
  const persist = () => APPR.saveScout && APPR.saveScout(games());

  const viewsOf = (g, id) => g.views[id] || [];
  /** What the scouts have seen: each viewing is a noisy read of the real outcome; reads are pooled by precision. */
  function reads(o, g) {
    const V = viewsOf(g, o.id);
    if (!V.length) return null;
    const t = truth(o);
    const list = V.map((v, i) => {
      const sc = SC[v.by] || SCOUTS[1], s = sdRead(sc, o);
      const r = t == null ? null : t + s * gauss(o.id, i * 97 + sc.eye);
      return { ...v, i, sc, s, r, lvl: r == null ? null : clamp(Math.round(r), 0, 4), game: o.games[i] || null };
    });
    if (t == null) return { list, level: g.calls[o.id] ?? null, own: true };
    let sw = 0, sm = 0;
    list.forEach((x) => { const w = 1 / (x.s * x.s); sw += w; sm += w * x.r; });
    const mean = sm / sw, sd = Math.sqrt(1 / sw);
    return { list, mean, sd, level: clamp(Math.round(mean), 0, 4), conf: sd < 0.6 ? "High" : sd < 0.9 ? "Medium" : "Low" };
  }
  const bookedOn = (g, id) => SCOUTS.filter((s) => g.book[s.id] === id);
  const gameLine = (gm) => (gm ? `${gm[0].slice(8, 10)}/${gm[0].slice(5, 7)}/${gm[0].slice(2, 4)} v ${gm[1]} (${gm[2]}) ${gm[3]} · ${gm[4]}′${gm[5] ? ` · ${gm[5]}G` : ""}${gm[6] ? ` · ${gm[6]}A` : ""}` : "youth or reserve game (no public match data)");

  // ================================================================== small components
  const pill = (v, l, cls = "") => h("span", { class: "pl " + cls }, h("b", {}, v), l);
  const attrCol = (v) => (!v ? INK3 : v >= 16 ? AQUA : v >= 11 ? LIME : v >= 6 ? GOLD : "#ff8e66");
  const aTxt = (v) => (v ? String(v) : "–");
  const rung = (k, extra = "") => (k == null ? h("span", { class: "sr-rung none" }, "not watched") : h("span", { class: "sr-rung", style: { "--c": LCOL[k] } }, h("b", {}, LADDER[k].short), extra));
  const avatar = (sc, cls = "") => h("span", { class: "sr-av " + cls, title: sc.name }, sc.ini);

  // ================================================================== mode
  window.SCOUT = {
    mount(el, APP, sub) {
      APPR = APP;
      let tab = "hub", sel = null, destroyFns = [];
      const cleanup = () => { destroyFns.forEach((f) => { try { f(); } catch (e) {} }); destroyFns = []; };
      const go = (t, id) => APP.nav("scout" + (t ? "-" + t + (id ? "-" + id : "") : ""));
      const mountChart = (box, draw) => { const m = K.mount(box, draw); destroyFns.push(() => m.ro.disconnect()); return m; };
      const narrow = () => innerWidth <= 820;

      /** Never leave a blank screen: say what went wrong and offer a way out. */
      function renderError(e, what) {
        cleanup(); el.innerHTML = "";
        const G = games();
        el.append(h("div", { class: "subhead" }, h("h1", {}, "Scout Room")),
          h("div", { class: "sr-err" },
            h("h2", {}, what === "data" ? "The scouting database didn't load" : "This save couldn't be opened"),
            h("p", {}, what === "data" ? "Check the connection and try again. It comes in a few small files." : "Something in the saved game didn't match this version. You can try again, or start the save fresh."),
            h("p", { class: "sr-errmsg" }, String((e && e.message) || e)),
            e && e.stack ? h("p", { class: "sr-errmsg" }, String(e.stack).split("\n").slice(0, 3).map((l) => l.replace(/^.*\//, "")).join(" · ")) : null,
            h("p", { class: "note" }, "If this keeps happening, a screenshot of this box tells us exactly where it broke."),
            h("div", { class: "tbtns" },
              K.btn("Try again", () => show(sub || ""), "go"),
              what === "data" ? null : K.btn("Start this save fresh", () => { const y = G.cur || "2021"; G.g[y] = freshGame(+y); G.cur = y; persist(); show("hub"); }),
              K.btn("All saves", () => go("saves")))));
      }
      async function show(s) {
        try { await show1(s); } catch (e) { console.error(e); renderError(e, e && e.__data ? "data" : "save"); }
      }
      async function show1(s) {
        sub = s;
        cleanup();
        const parts = (s || "").split("-");
        el.innerHTML = "";
        const G = games();
        if (parts[0] === "new" && (parts[1] === "2021" || parts[1] === "2026")) { G.g[parts[1]] = freshGame(+parts[1]); G.cur = parts[1]; persist(); return go("hub"); }
        if (parts[0] === "load" && G.g[parts[1]]) { G.cur = parts[1]; persist(); return go("hub"); }
        const g = game();
        if (!g || parts[0] === "saves") return renderSaves();
        el.append(h("div", { class: "subhead" }, h("p", { class: "note" }, "Loading the scouting database…")));
        try { await APP.load("scout" + g.save); if (!APP.DATA["scout" + g.save]) throw new Error("empty response"); }
        catch (e) { const x = new Error("Loading the " + g.save + " database failed: " + ((e && e.message) || e)); x.__data = 1; throw x; }
        prep(APP.DATA["scout" + g.save]);
        el.innerHTML = "";
        tab = parts[0] || "hub";
        if (parts[0] === "p") sel = +parts[1];
        renderShell(g);
      }
      const rerender = () => show(tab === "p" ? `p-${sel}` : tab);

      // ---------------------------------------------------------- save select
      function renderSaves() {
        const G = games();
        el.append(h("div", { class: "subhead" }, h("h1", {}, "Scout Room"), pill("U22", "real young players"), pill("14", "European leagues")));
        const wrap = h("div", { class: "sr-saves" });
        const card = (year, title, line, pills, cta) => {
          const has = !!G.g[year];
          wrap.append(h("div", { class: "sr-save" },
            h("div", { class: "sr-yr" }, `SUMMER ${year}`), h("h2", {}, title), h("p", { html: line }),
            h("div", { class: "mpills" }, ...pills.map(([v, l]) => pill(v, l))),
            h("div", { class: "tbtns" }, K.btn(has ? "Continue save →" : cta, () => go(has ? "load-" + year : "new-" + year), "go"), has ? K.btn("Start over", () => { if (confirm("Start this save again? Your signings and reports will be cleared.")) go("new-" + year); }) : null)));
        };
        card("2021", "Career mode", "Recruit from the class of 2021 with <mark>only what was known then</mark>. At deadline day, fast-forward five years and see how your signings really turned out.", [["2,520", "players"], ["3", "scouts"], ["€40M", "budget"]], "Start the 2021 save →");
        card("2026", "Live window", "Today's under-22s, rated by a model trained on 2014–2022. <mark>Nobody knows the answers yet.</mark>", [["1,534", "players"], ["3", "scouts"], ["live", "no spoilers"]], "Start the 2026 save →");
        const how = h("div", { class: "sr-loop" }, ...[["1", "Screen", "the data hub ranks every player"], ["2", "Watch", "scouts see real games"], ["3", "Sign", "five places, €40M"], ["4", "Fast-forward", "see what really happened"]].map(([n, t, s]) => h("div", {}, h("b", {}, n), h("span", {}, h("strong", {}, t), s))));
        el.append(wrap, how, h("p", { class: "credit sr-credit" }, "Data: transfermarkt-datasets (CC0), compiled from Transfermarkt. Scouts are fictional. Players are real: learn methods, don't judge people."));
        APP.setCoach(() => ({ where: "the Scout Room save menu", about: "A Football Manager-style recruitment game on real young-player data (transfermarkt-datasets). 2021 save reveals real outcomes; 2026 save is live.", state: {} }));
      }

      // ---------------------------------------------------------- shell
      function renderShell(g) {
        const d = S.d, left = d.budget - g.spent, free = SCOUTS.filter((s) => !g.book[s.id]).length;
        const head = h("div", { class: "subhead sr-head" },
          h("h1", {}, "Scout Room"),
          h("span", { class: "sr-led" }, h("b", {}, `S${g.save}`), "save"),
          h("span", { class: "sr-led" }, h("b", {}, g.over ? "SHUT" : `WK ${g.week}/${WEEKS}`), "window"),
          h("span", { class: "sr-led" }, h("b", {}, eur(left)), "to spend"),
          h("span", { class: "sr-led" }, h("b", {}, `${g.signed.length}/5`), "signed"),
          g.over ? null : h("span", { class: "sr-led" }, h("b", {}, `${free}/3`), "scouts free"),
          h("span", { class: "sr-sp" }),
          g.over ? (d.reveal ? K.btn(g.revealed ? "Results →" : "Fast-forward to 2026 ▶", () => go("reveal"), "go") : null) : K.btn(g.week === WEEKS ? "Deadline day ▶" : "Next week ▶", () => advance(g), "go"),
          g.over ? null : K.btn("Close the window", () => { if (confirm("Close the window now? No more viewings or signings.")) closeWindow(g); }),
          K.btn("Saves", () => go("saves")));
        const T = [["hub", "Desk"], ["search", "Data hub"], ["list", `Shortlist · ${g.list.length}`], ["model", "The model"], ["pros", "How pros scout"]].concat(g.over && d.reveal ? [["reveal", "Fast-forward"]] : []);
        const tabs = h("div", { class: "subtabs sr-tabs" }, ...T.map(([k, t]) => { const b = h("button", { type: "button", class: tab === k || (tab === "p" && k === "search") ? "on" : "" }, t); b.onclick = () => go(k); return b; }));
        const body = h("div", { class: "sr-body" });
        el.append(head, tabs, body);
        ({ hub, search, list: shortlist, model, pros, reveal, p: profile }[tab] || hub)(body, g);
      }

      // ---------------------------------------------------------- weekly loop and actions
      function closeWindow(g) {
        g.over = true;
        g.book = { s1: null, s2: null, s3: null };
        g.inbox.unshift({ w: g.week, t: "board", text: S.d.reveal ? "The window is shut. Fast-forward to see how your recruitment really turned out." : "The window is shut. Your calls are saved: check back on them next summer." });
        persist(); APP.toast("Window shut ⏱"); rerender();
      }
      function advance(g) {
        let n = 0;
        for (const sc of SCOUTS) {
          const id = g.book[sc.id];
          g.book[sc.id] = null;
          const o = id && S.byId.get(id);
          if (!o) continue;
          (g.views[id] ||= []).push({ w: g.week, by: sc.id });
          g.inbox.unshift({ w: g.week, t: "report", id, by: sc.id, n: g.views[id].length - 1 });
          n++;
        }
        if (g.week >= WEEKS) { closeWindow(g); return; }
        g.week++;
        persist();
        APP.toast(n ? `Week ${g.week} · ${n} report${n > 1 ? "s" : ""} in` : `Week ${g.week}`);
        rerender();
      }
      function book(g, sc, o) {
        if (g.over) return APP.toast("The window is shut");
        if (g.book[sc.id] === o.id) { g.book[sc.id] = null; persist(); return APP.toast(`${sc.name.split(" ")[0]} is free again`); }
        if (viewsOf(g, o.id).length + bookedOn(g, o.id).length >= MAXV) return APP.toast("Seen enough: six viewings max");
        g.book[sc.id] = o.id;
        if (!g.list.includes(o.id)) g.list.push(o.id);
        persist();
        APP.toast(`${sc.name.split(" ")[0]} watches ${o.name.split(" ").slice(-1)[0]} this week`);
      }
      const toggleList = (g, o) => { const i = g.list.indexOf(o.id); if (i >= 0) { if (g.signed.includes(o.id)) return; g.list.splice(i, 1); SCOUTS.forEach((s) => { if (g.book[s.id] === o.id) g.book[s.id] = null; }); } else g.list.push(o.id); persist(); };
      function sign(g, o) {
        if (g.over) return APP.toast("The window is shut");
        if (!viewsOf(g, o.id).length) return APP.toast("No scout report, no signature");
        if (g.signed.includes(o.id)) return;
        if (g.signed.length >= 5) return APP.toast("All five places are filled");
        if (o.fee > S.d.budget - g.spent + 1e-9) return APP.toast("Over budget");
        g.signed.push(o.id); g.spent = +(g.spent + o.fee).toFixed(3);
        if (!g.list.includes(o.id)) g.list.push(o.id);
        g.inbox.unshift({ w: g.week, t: "sign", id: o.id, text: `Signed ${o.name} from ${o.club} for ${eur(o.fee)}.` });
        persist(); APP.toast(`Signed ✍ ${o.name}`);
      }
      /** Three scout buttons: who watches this player this week. */
      function bookCtl(g, o, after) {
        const box = h("div", { class: "sr-book" });
        if (g.over) return box;
        const full = viewsOf(g, o.id).length + bookedOn(g, o.id).length >= MAXV;
        box.append(h("span", { class: "cl" }, "Send to watch"));
        for (const sc of SCOUTS) {
          const mine = g.book[sc.id] === o.id, busy = g.book[sc.id] && !mine, e = eyeFor(sc, o);
          const b = h("button", { type: "button", class: "sr-bk" + (mine ? " on" : "") + (busy ? " busy" : ""), title: `${sc.name}: eye ${e}/20 for a ${POSN[o.pos].toLowerCase()}${busy ? ` · booked on ${S.byId.get(g.book[sc.id])?.name}` : ""}` },
            avatar(sc), h("span", {}, h("b", {}, sc.name.split(" ")[0]), h("small", {}, mine ? "booked ✓" : busy ? "busy" : `eye ${e}`)));
          b.disabled = (busy || full) && !mine;
          b.onclick = (ev) => { ev.stopPropagation(); book(g, sc, o); after(); };
          box.append(b);
        }
        return box;
      }
      const statusOf = (g, o) => (g.signed.includes(o.id) ? "signed" : viewsOf(g, o.id).length ? "scouted" : bookedOn(g, o.id).length ? "booked" : g.list.includes(o.id) ? "watch" : "");

      // ---------------------------------------------------------- Desk (HQ)
      function hub(body, g) {
        const d = S.d;
        body.classList.add("fill");
        const grid = h("div", { class: "sr-desk" });
        body.append(grid);
        // board brief + the week, as a flow
        const left = d.budget - g.spent;
        const steps = [["search", "1", "Screen", "Data hub: who does the data rate above his price?"], ["list", "2", "Shortlist", "Star the few worth a trip"], ["hub", "3", "Book scouts", "One game per scout per week"], ["next", "4", "Next week", "Reports land in the inbox"], ["list", "5", "Sign", "Only players a scout has watched"]];
        const board = h("div", { class: "card sr-card sr-board" },
          h("h4", {}, "Board brief"),
          h("p", { class: "def", html: `Sign up to <mark>five under-22s for ${eur(d.budget)}</mark> who become <mark>top-five-league starters</mark>. ${d.reveal ? "In 2026 the board checks what really happened." : "Nobody knows yet: your calls are saved."}` }),
          h("div", { class: "sr-kpis" },
            h("div", {}, h("b", {}, eur(left)), h("span", {}, "to spend")),
            h("div", {}, h("b", {}, `${5 - g.signed.length}`), h("span", {}, "places left")),
            h("div", {}, h("b", {}, g.over ? "–" : `${WEEKS - g.week + 1}`), h("span", {}, "weeks left")),
            h("div", {}, h("b", {}, String(Object.values(g.views).reduce((s, v) => s + v.length, 0))), h("span", {}, "viewings"))),
          h("h4", { class: "sr-mini" }, "Your five"),
          h("div", { class: "sr-squad" }, ...[0, 1, 2, 3, 4].map((i) => {
            const o = S.byId.get(g.signed[i]);
            if (!o) return h("div", { class: "sr-slot" }, h("b", {}, String(i + 1)), h("span", {}, "open"));
            const sl = h("div", { class: "sr-slot on click" }, h("b", {}, o.pos), h("span", {}, o.name.split(" ").slice(-1)[0]), h("small", {}, eur(o.fee)));
            sl.onclick = () => go("p", o.id);
            return sl;
          })),
          h("h4", { class: "sr-mini" }, "Each week"),
          h("div", { class: "sr-steps" }, ...steps.map(([k, n, t, s]) => { const b = h("button", { type: "button", class: "sr-step" }, h("b", {}, n), h("span", {}, h("strong", {}, t), h("small", {}, s))); b.onclick = () => (k === "next" ? (!g.over && advance(g)) : go(k)); return b; })));
        // scouts
        const sc = h("div", { class: "card sr-card sr-scouts" }, h("h4", {}, g.over ? "Your scouts" : `Scouts · week ${g.week}`));
        const cand = g.list.map((id) => S.byId.get(id)).filter((o) => o && !g.signed.includes(o.id));
        for (const s of SCOUTS) {
          const cur = g.book[s.id] ? S.byId.get(g.book[s.id]) : null;
          const done = Object.values(g.views).flat().filter((v) => v.by === s.id).length;
          const opts = [["", g.over ? "–" : "Free this week"]].concat(cand.filter((o) => viewsOf(g, o.id).length < MAXV).map((o) => [String(o.id), `${o.name} · ${o.pos} · eye ${eyeFor(s, o)} · seen ${viewsOf(g, o.id).length}×`]));
          const selEl = K.select({ label: "This week", options: opts, value: cur ? String(cur.id) : "", onChange: (v) => { if (!v) { g.book[s.id] = null; persist(); } else book(g, s, S.byId.get(+v)); rerender(); } });
          if (g.over || !cand.length) selEl.querySelector("select").disabled = true;
          sc.append(h("div", { class: "sr-scout" },
            avatar(s, "lg"),
            h("div", { class: "sr-sc-id" }, h("b", {}, s.name), h("span", {}, `${s.base} · best on ${s.specName}`)),
            h("div", { class: "sr-eye", title: "Eye for talent (Football Manager's Judging Player Potential), +3 in the specialty" },
              h("span", {}, h("b", {}, String(s.eye)), "eye"), h("i", { style: { "--w": (s.eye / 20) * 100 + "%", "--x": ((s.eye + 3) / 20) * 100 + "%" } }), h("small", {}, `${done} game${done === 1 ? "" : "s"} watched`)),
            selEl));
        }
        sc.append(h("div", { class: "co why" }, h("i", {}, "?"), h("span", { html: "Every club has the same data. <b>Scouts see what it can't</b>: here, each viewing is a noisy read of how good the player really became. Better eye and more viewings, sharper read." })));
        if (!cand.length && !g.over) sc.append(h("p", { class: "note" }, "Shortlist players in the data hub first: scouts can only be sent to your shortlist."));
        if (cand.length) {
          sc.append(h("h4", { class: "sr-mini" }, "Targets"));
          cand.slice().sort((a, b) => b.p - a.p).slice(0, 8).forEach((o) => {
            const R = reads(o, g), bk = bookedOn(g, o.id);
            const r = h("div", { class: "sr-tg click" }, h("span", { class: "nm" }, h("b", {}, o.name), h("small", {}, `${o.pos} · ${Math.floor(o.age)} · ${eur(o.fee)}`)),
              h("span", { class: "mono c-lime" }, pct(o.p)), h("span", { class: "sr-tgs" }, ...bk.map((x) => avatar(x)), R && R.level != null ? rung(R.level) : !bk.length ? h("span", { class: "c-dim" }, R ? `${R.list.length}× seen` : "not seen") : null));
            r.onclick = () => go("p", o.id);
            sc.append(r);
          });
        }
        // inbox
        const inbox = h("div", { class: "card sr-card sr-inbox" }, h("h4", {}, "Inbox"));
        const ib = h("div", { class: "sr-ibx" });
        inbox.append(ib);
        g.inbox.slice(0, 40).forEach((m) => {
          let r;
          if (m.t === "report") {
            const o = S.byId.get(m.id), s = SC[m.by];
            if (!o || !s) return;
            const R = reads(o, g), x = R && R.list[m.n];
            r = h("div", { class: "sr-msg report" }, h("span", { class: "w" }, `WK${m.w}`), avatar(s),
              h("span", { class: "tx" }, h("b", {}, o.name), ` · ${o.pos}, ${Math.floor(o.age)}, ${o.club}`, h("small", {}, gameLine(x && x.game))),
              x && x.lvl != null ? rung(x.lvl) : h("span", { class: "sr-rung none" }, "your call"));
          } else r = h("div", { class: "sr-msg " + m.t }, h("span", { class: "w" }, `WK${m.w}`), h("span", { class: "tx" }, m.text));
          if (m.id) { r.classList.add("click"); r.onclick = () => go("p", m.id); }
          ib.append(r);
        });
        grid.append(board, sc, inbox);
        APP.setCoach(() => ({ where: `Scout Room ${g.save} save, desk, week ${g.week}`, about: "FM-style recruitment: the data hub screens players, three scouts each watch one shortlisted player a week (real games), each viewing gives a noisy read of the real outcome; sign up to five watched players within budget.", state: { week: g.week, budget_left: +(d.budget - g.spent).toFixed(1), signed: g.signed.map((id) => S.byId.get(id)?.name), shortlist: g.list.length, booked: Object.fromEntries(SCOUTS.map((s) => [s.name, S.byId.get(g.book[s.id])?.name || null])) } }));
      }

      // ---------------------------------------------------------- Data hub: one-screen command centre
      const filt = { pos: "all", age: 21, fee: 40, lg: "all", min: 0, gem: false, sort: "p", desc: true };
      function search(body, g) {
        const d = S.d;
        body.classList.add("fill");
        const cc = h("div", { class: "sr-cc" });
        body.append(cc);
        const F = h("div", { class: "card sr-card sr-cc-f" });
        const mapC = h("div", { class: "card sr-card sr-cc-map" });
        const tabC = h("div", { class: "card sr-card sr-cc-t" });
        const P = h("div", { class: "card sr-card sr-cc-p" });
        cc.append(F, mapC, tabC, P);
        if (sel == null || !S.byId.has(sel)) sel = null;

        // filters + funnel
        const funnel = h("div", { class: "sr-funnel" });
        F.append(h("h4", {}, "Filters"),
          K.seg({ label: "", options: [["all", "All"], ...Object.keys(POSN).map((k) => [k, k])], value: filt.pos, onChange: (v) => { filt.pos = v; paint(); } }),
          K.slider({ label: "Max age", min: 16, max: 21, step: 1, value: filt.age, onInput: (v) => { filt.age = v; paintSoon(); } }),
          K.slider({ label: "Max price", min: 0.5, max: 60, step: 0.5, value: filt.fee, fmt: (v) => eur(v), onInput: (v) => { filt.fee = v; paintSoon(); } }),
          K.slider({ label: "Min league minutes", min: 0, max: 2700, step: 270, value: filt.min, fmt: (v) => fmtN(v), onInput: (v) => { filt.min = v; paintSoon(); } }),
          K.select({ label: "League", options: [["all", "All 14 leagues"], ["t5", "Top five only"], ["nt5", "Outside the top five"], ...Object.entries(d.leagues).map(([k, l]) => [k, l.name])], value: filt.lg, onChange: (v) => { filt.lg = v; paint(); } }),
          K.toggle({ label: "Hidden gems only (+10 pts or more)", value: filt.gem, onChange: (v) => { filt.gem = v; paint(); } }),
          h("h4", { class: "sr-mini" }, "Funnel"), funnel);

        // market map
        const mbox = h("div", { class: "sr-mapbox" }), tip = h("div", { class: "sr-tip" }), svgHost = h("div", { class: "sr-svgh" });
        mapC.append(h("div", { class: "sr-ch" }, h("h4", {}, "Market map"), h("span", { class: "note", html: "price → · make-it chance ↑ · <b style='color:#c8ff2e'>●</b> data rates him above his price" })), mbox);
        mbox.append(svgHost, tip);
        let L = [], P2 = [];
        const redrawMap = () => { const W = svgHost.clientWidth, H = svgHost.clientHeight; if (!W || !H) return; const r = marketMap(W, H, L, sel, g); P2 = r.pts; svgHost.innerHTML = r.svg; };
        const near = (e) => { const b = svgHost.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top; let best = null, bd = 144; for (const p of P2) { const dd = (p.x - x) ** 2 + (p.y - y) ** 2; if (dd < bd) { bd = dd; best = p; } } return best; };
        svgHost.onmousemove = (e) => {
          const p = near(e);
          if (!p) { tip.style.display = "none"; return; }
          const o = p.o;
          tip.innerHTML = `<b>${esc(o.name)}</b><span>${Math.floor(o.age)} · ${o.pos} · ${esc(o.club)}</span><span>${eur(o.value)} · make-it <b>${pct(o.p)}</b> · price says ${pct(o.p_mkt)}</span>`;
          tip.style.display = "block";
          tip.style.left = Math.min(p.x + 12, svgHost.clientWidth - 220) + "px";
          tip.style.top = Math.max(4, p.y - 64) + "px";
        };
        svgHost.onmouseleave = () => (tip.style.display = "none");
        svgHost.onclick = (e) => { const p = near(e); if (p) pick(p.o.id); };

        // table
        const COLS = [["", null], ["Player", null], ["Age", "age"], ["Pos", null], ["Lg", null], ["Price", "fee"], ["Make-it", "p"], ["Price says", "p_mkt"], ["Edge", "edge"], ["Mins", "min1"], ["Scout", null]];
        const thead = h("div", { class: "sr-tr sr-th" });
        COLS.forEach(([t, k]) => { const s = h("span", { class: k ? "srt" + (filt.sort === k ? " on" : "") : "" }, t + (k && filt.sort === k ? (filt.desc ? " ▾" : " ▴") : "")); if (k) s.onclick = () => { if (filt.sort === k) filt.desc = !filt.desc; else { filt.sort = k; filt.desc = k !== "age" && k !== "fee"; } paint(); }; thead.append(s); });
        const rowsBox = h("div", { class: "sr-rows" }), cnt = h("span", { class: "note" });
        tabC.append(h("div", { class: "sr-ch" }, h("h4", {}, "Players"), cnt), h("div", { class: "sr-table" }, thead, rowsBox));

        function pick(id) { sel = id; redrawMap(); paintRows(); paintPanel(); }

        function filtered() {
          return S.rows.filter((o) => (filt.pos === "all" || o.pos === filt.pos) && Math.floor(o.age) <= filt.age && o.fee <= filt.fee && o.min1 >= filt.min &&
            (filt.lg === "all" || (filt.lg === "t5" ? d.leagues[o.league]?.top5 : filt.lg === "nt5" ? !d.leagues[o.league]?.top5 : o.league === filt.lg)) && (!filt.gem || o.edge >= 0.1));
        }
        function paintRows() {
          const k = filt.sort, sgn = filt.desc ? -1 : 1;
          const R = L.slice().sort((a, b) => sgn * (a[k] - b[k]) || b.p - a.p);
          rowsBox.innerHTML = "";
          cnt.textContent = `${fmtN(L.length)} match · top ${Math.min(150, L.length)} shown`;
          R.slice(0, 150).forEach((o) => {
            const st = statusOf(g, o), inL = g.list.includes(o.id);
            const star = h("button", { type: "button", class: "sr-star" + (inL ? " on" : ""), title: "Shortlist", "aria-label": "Shortlist " + o.name }, inL ? "★" : "☆");
            star.onclick = (e) => { e.stopPropagation(); toggleList(g, o); paintRows(); paintFunnel(); redrawMap(); if (sel === o.id) paintPanel(); };
            const R2 = reads(o, g);
            const row = h("div", { class: "sr-tr" + (o.id === sel ? " sel" : "") + (st === "signed" ? " signed" : "") }, star,
              h("span", { class: "sr-nm" }, h("b", {}, o.name), h("small", {}, o.club)),
              h("span", { class: "mono" }, String(Math.floor(o.age))), h("span", { class: "mono" }, o.pos), h("span", { class: "mono" }, o.league),
              h("span", { class: "mono" }, eur(o.fee)),
              h("span", { class: "mono c-lime" }, pct(o.p)), h("span", { class: "mono c-dim" }, pct(o.p_mkt)),
              h("span", { class: "mono " + (o.edge >= 0.1 ? "c-gold" : o.edge <= -0.1 ? "c-neg" : "") }, pts(o.edge)),
              h("span", { class: "mono c-dim" }, o.min1 ? fmtN(o.min1) : "–"),
              st === "signed" ? h("span", { class: "tag gold" }, "Signed") : R2 && R2.level != null ? rung(R2.level) : st === "booked" ? h("span", { class: "sr-rung none" }, "booked") : h("span", { class: "c-dim" }, "–"));
            row.onclick = () => (narrow() ? go("p", o.id) : pick(o.id));
            rowsBox.append(row);
          });
          if (!L.length) rowsBox.append(h("p", { class: "note", style: { padding: "12px" } }, "No players match. Loosen a filter."));
        }
        function paintFunnel() {
          const all = S.rows.length, gems = L.filter((o) => o.edge >= 0.1).length, wl = g.list.length, sc = Object.keys(g.views).length, sg = g.signed.length;
          funnel.innerHTML = "";
          [["In the database", all], ["Match the filters", L.length], ["…of which hidden gems", gems], ["Shortlist", wl], ["Watched by a scout", sc], ["Signed", sg]].forEach(([t, n], i) => {
            funnel.append(h("div", { class: "sr-fn" }, h("span", {}, t), h("i", { style: { width: Math.max(2, (Math.sqrt(n) / Math.sqrt(all)) * 100) + "%", background: i < 3 ? (i === 2 ? LIME : "rgba(238,244,234,.35)") : GOLD } }), h("b", {}, fmtN(n))));
          });
        }
        function paintPanel() {
          P.innerHTML = "";
          const o = sel != null ? S.byId.get(sel) : (L.slice().sort((a, b) => b.edge - a.edge)[0] || null);
          if (!o) { P.append(h("p", { class: "note" }, "Click a player on the map or in the table.")); return; }
          if (sel == null) P.append(h("span", { class: "kick" }, "BIGGEST EDGE IN THIS VIEW"));
          playerPanel(P, o, g, () => { paintPanel(); paintRows(); paintFunnel(); redrawMap(); });
        }
        function paint() { L = filtered(); paintFunnel(); paintRows(); redrawMap(); paintPanel(); setCoach(); }
        const paintSoon = K.debounce(paint, 120);
        const ro = new ResizeObserver(K.raf(() => redrawMap()));
        ro.observe(svgHost);
        destroyFns.push(() => ro.disconnect());
        const setCoach = () => APP.setCoach(() => ({ where: `Scout Room data hub (${g.save} save)`, about: "Command centre: filters, a market map (price v make-it chance; dots above the dashed line are rated higher by the data than by the price), a player table and a selected-player panel.", state: { filters: { ...filt }, results: L.length, selected: sel ? S.byId.get(sel)?.name : null, top_edges: L.slice().sort((a, b) => b.edge - a.edge).slice(0, 6).map((o) => ({ name: o.name, age: Math.floor(o.age), pos: o.pos, club: o.club, fee: o.fee, makeIt: +o.p.toFixed(2), priceSays: +o.p_mkt.toFixed(2) })) } }));
        paint();
      }
      /** The selected-player panel in the data hub. */
      function playerPanel(P, o, g, after) {
        const R = reads(o, g), inL = g.list.includes(o.id), signed = g.signed.includes(o.id);
        P.append(h("div", { class: "sr-pp-h" }, h("span", { class: "tag" }, POSN[o.pos]), h("h3", {}, o.name),
          h("p", { class: "note" }, `${Math.floor(o.age)} · ${o.club} · ${LG(o.league)}`)));
        P.append(h("div", { class: "mpills" }, pill(eur(o.fee), "asking price"), pill(o.min1 ? fmtN(o.min1) + "′" : "0′", "league mins")));
        const rb = h("div", { class: "sr-radar sm" });
        P.append(rb);
        mountChart(rb, (W, H) => radar(W, H, o, true));
        P.append(marketView(o, true));
        const why = h("div", { class: "sr-why" }, h("h4", { class: "sr-mini" }, "Why the model rates him"));
        driverRows(why, o, 3);
        P.append(why);
        P.append(h("div", { class: "sr-pp-s" }, h("span", { class: "cl" }, "Scouts"), R && R.level != null ? rung(R.level, R.conf ? ` · ${R.conf.toLowerCase()} confidence` : " · your call") : h("span", { class: "note" }, R ? `${R.list.length} viewing${R.list.length > 1 ? "s" : ""}` : "not watched yet")));
        P.append(bookCtl(g, o, after));
        P.append(h("div", { class: "tbtns" },
          signed ? h("span", { class: "tag gold" }, "Signed") : K.btn(inL ? "★ On shortlist" : "☆ Shortlist", () => { toggleList(g, o); after(); }),
          K.btn("Full profile →", () => go("p", o.id), "go")));
      }

      // ---------------------------------------------------------- Player profile
      function profile(body, g) {
        const o = S.byId.get(sel);
        if (!o) return search(body, g);
        const d = S.d, R = reads(o, g), inL = g.list.includes(o.id), signed = g.signed.includes(o.id), n = viewsOf(g, o.id).length;
        const grid = h("div", { class: "sr-pf" });
        body.append(grid);
        const redo = () => show(`p-${o.id}`);
        // header strip
        const head = h("div", { class: "card sr-card sr-pf-h" },
          h("div", { class: "sr-pn" }, h("span", { class: "tag" }, POSN[o.pos] || o.pos), h("h2", {}, o.name),
            h("p", { class: "note" }, [o.age.toFixed(1) + " yrs", o.nat, o.foot ? o.foot + " foot" : "", o.height ? o.height + " cm" : "", `${o.club}, ${LG(o.league)}`].filter(Boolean).join(" · ")),
            h("div", { class: "tbtns sr-pf-b" },
              signed ? h("span", { class: "tag gold" }, "Signed") : K.btn(inL ? "★ On shortlist" : "☆ Shortlist", () => { toggleList(g, o); redo(); }),
              !signed && !g.over ? K.btn(n ? `Sign for ${eur(o.fee)}` : "Sign (needs a viewing)", () => { sign(g, o); redo(); }, n ? "go" : "") : null,
              K.btn("← Data hub", () => go("search")))),
          h("div", { class: "stats" },
            h("div", { class: "stat" }, h("b", {}, eur(o.value)), h("span", {}, "market value")),
            h("div", { class: "stat" }, h("b", {}, eur(o.fee)), h("span", {}, "asking price (×1.25)")),
            h("div", { class: "stat" }, h("b", {}, fmtN(o.min1)), h("span", {}, `league minutes ${d.season}`)),
            h("div", { class: "stat" }, h("b", {}, `${o.g}·${o.a}`), h("span", {}, "goals · assists")),
            h("div", { class: "stat" }, h("b", { style: { color: o.edge >= 0.1 ? GOLD : CHALK } }, pts(o.edge)), h("span", {}, "edge: data v price"))),
          );
        // fingerprint
        const fp = h("div", { class: "card sr-card sr-fp" }, h("div", { class: "sr-ch" }, h("h4", {}, "Data fingerprint"), h("span", { class: "note", html: `<b style="color:#c8ff2e">■</b> him · <b style="color:#a2b8a8">┅</b> average ${esc((POSN[o.pos] || "").toLowerCase())}` })));
        const fpg = h("div", { class: "sr-fpg" }), rb = h("div", { class: "sr-radar" }), al = h("div", { class: "sr-alist" });
        fpg.append(rb, al);
        fp.append(fpg);
        mountChart(rb, (W, H) => radar(W, H, o, false));
        const avg = S.avg[o.pos];
        RADAR.forEach((i) => {
          const v = o.attrs[i], a = avg[i];
          al.append(h("div", { class: "sr-ar", title: ATTR[i].tip },
            h("span", { class: "nm" }, d.attrs[i]),
            h("span", { class: "bt" }, h("i", { style: { width: (v / 20) * 100 + "%", background: attrCol(v) } }), a ? h("u", { style: { left: (a / 20) * 100 + "%" } }) : null),
            h("b", { style: { color: attrCol(v) } }, aTxt(v)),
            h("small", {}, v ? ATTR[i].raw(o) : i === 6 ? "under 450 minutes" : i === 8 ? "no value a year ago" : i === 7 ? "not listed" : "keeper: not rated")));
        });
        const diffs = RADAR.filter((i) => i !== 9 && o.attrs[i] > 0).map((i) => [i, o.attrs[i] - avg[i]]).sort((a, b) => b[1] - a[1]);
        fp.append(h("div", { class: "sr-pc" }, ...diffs.slice(0, 2).filter((x) => x[1] > 2).map(([i, x]) => h("span", { class: "pl lime" }, h("b", {}, "+" + Math.round(x)), d.attrs[i] + " v position")),
          ...diffs.slice(-2).filter((x) => x[1] < -2).map(([i, x]) => h("span", { class: "pl warn" }, h("b", {}, "−" + Math.abs(Math.round(x))), d.attrs[i]))));
        // market view + drivers
        const mv = h("div", { class: "card sr-card sr-mv" }, h("h4", {}, "Data v price"), marketView(o, false));
        const why = h("div", { class: "sr-why" }, h("h4", { class: "sr-mini" }, "Why the model says that"));
        driverRows(why, o, 5);
        mv.append(why);
        // age curve
        const ac = h("div", { class: "card sr-card sr-ac" }, h("div", { class: "sr-ch" }, h("h4", {}, "Value by age"), h("span", { class: "note" }, `${(POSN[o.pos] || "").toLowerCase()}s, 2014–2025`)));
        const ab = h("div", { class: "sr-cbox" });
        ac.append(ab, h("p", { class: "credit" }, `Band: middle half of ${(POSN[o.pos] || "").toLowerCase()}s at each age. Dashed: top 10%. Box: the model's range for his peak value in the next four years.${g.revealed && o.out ? " Coral: what really happened." : ""}`));
        mountChart(ab, (W, H) => ageCurve(W, H, o, g.revealed && o.out));
        // scouting
        const sc = h("div", { class: "card sr-card sr-scb" }, h("h4", {}, "Scouting"));
        const lad = h("div", { class: "sr-ladder" });
        for (let k = 4; k >= 0; k--) {
          const on = R && R.level === k;
          const r = h("div", { class: "sr-lr" + (on ? " on" : ""), style: { "--c": LCOL[k] } }, h("b", {}, LADDER[k].name), h("small", {}, LADDER[k].line));
          if (R && R.own === true && !g.over) { r.classList.add("click"); r.title = "Your call"; r.onclick = () => { g.calls[o.id] = k; persist(); redo(); }; }
          if (R && R.mean != null) { const near = Math.exp(-((k - R.mean) ** 2) / (2 * R.sd * R.sd)); r.style.setProperty("--a", (0.08 + 0.55 * near).toFixed(2)); }
          lad.append(r);
        }
        sc.append(h("div", { class: "sr-scrow" }, lad, h("div", { class: "sr-scv" },
          R && R.level != null ? h("div", {}, h("span", { class: "cl" }, R.own ? "Your call" : "Scouts' projection"), rung(R.level), R.conf ? h("span", { class: "pl" + (R.conf === "High" ? " lime" : R.conf === "Low" ? " warn" : "") }, h("b", {}, R.conf), "confidence") : null)
            : h("p", { class: "note" }, R ? (R.own ? "Live save: nobody knows yet. Watch the games, then make your call on the ladder." : "") : "Not watched yet. Book a scout: the first report arrives next week."),
          bookCtl(g, o, redo),
          n ? K.btn("Written report (Claude)", () => writeReport(o, g, repBox)) : null)));
        const repBox = h("div", { class: "sr-rep" });
        sc.append(repBox);
        if (R) {
          const rl = h("div", { class: "sr-reps" });
          R.list.slice().reverse().forEach((x) => rl.append(h("div", { class: "sr-msg report" }, h("span", { class: "w" }, `WK${x.w}`), avatar(x.sc), h("span", { class: "tx" }, h("b", {}, x.sc.name.split(" ")[0]), ` · eye ${eyeFor(x.sc, o)}`, h("small", {}, gameLine(x.game))), x.lvl != null ? rung(x.lvl) : null)));
          sc.append(rl);
        }
        // comparables
        const cm = h("div", { class: "card sr-card sr-cmpc" }, h("div", { class: "sr-ch" }, h("h4", {}, "Players like him, before"), h("span", { class: "note" }, d.comps_from)));
        const CMP = (o.cmp || []).map((i) => d.comps[i]).filter(Boolean);
        const made = CMP.filter((c) => c[6]).length, peaks = CMP.map((c) => c[7] || 0).sort((a, b) => a - b);
        cm.append(h("div", { class: "mpills" }, pill(`${made}/${CMP.length}`, "became top-five starters"), pill(eur(peaks[Math.floor(peaks.length / 2)] || 0), "median best value in 4 yrs")));
        CMP.forEach((c) => cm.append(h("div", { class: "sr-cmprow" + (c[6] ? " made" : "") },
          h("span", { class: "nm" }, h("b", {}, c[0]), h("small", {}, `summer ${c[1]} · ${Math.floor(c[2])} · ${c[3]}`)),
          h("span", { class: "mono" }, `${eur(c[5])} → ${eur(c[7])}`),
          h("span", { class: "tag" + (c[6] ? "" : " grey") }, c[6] ? "Made it" : "Didn't"))));
        cm.append(h("p", { class: "note" }, "Nearest under-22s at the same position: age, price, minutes, league level, experience, output. The comparables method pros use to sanity-check a model."));
        // match log
        const ml = h("div", { class: "card sr-card sr-ml" }, h("h4", {}, `Recent games · ${d.season}`));
        if (o.games.length) o.games.forEach((gm, i) => ml.append(h("div", { class: "sr-gm" + (i < n ? " seen" : "") },
          h("span", { class: "mono" }, `${gm[0].slice(8, 10)}/${gm[0].slice(5, 7)}`), h("span", { class: "nm" }, `${gm[2] === "H" ? "v" : "@"} ${gm[1]}`), h("span", { class: "mono" }, gm[3]),
          h("span", { class: "mono" }, `${gm[4]}′`), h("span", { class: "mono c-lime" }, `${gm[5] ? gm[5] + "G " : ""}${gm[6] ? gm[6] + "A" : ""}`), h("span", { class: "c-dim" }, i < n ? "watched" : ""))));
        else ml.append(h("p", { class: "note" }, "No first-team games of 30+ minutes last season: scouts watch him in youth or reserve football, where there's no public data."));
        ml.append(h("p", { class: "note" }, "Scouts watch these in order, most recent first."));
        grid.append(head, fp, mv, sc, ac, cm, ml);
        APP.setCoach(() => ({ where: `Scout Room player profile: ${o.name}`, about: "Profile: data fingerprint (1–20 percentiles with raw values), data v price (make-it chance v what the price implies), model drivers, age curve, scouting reports (noisy reads of the real outcome), comparables.", state: { player: o.name, age: o.age, pos: o.pos, club: o.club, league: LG(o.league), value: o.value, fee: o.fee, makeIt: o.p, priceImplies: o.p_mkt, peakRange: [o.q10, o.q50, o.q90], drivers: (o.why || []).map(([k, v]) => [FEAT[k]?.[0] || k, v]), scouts: R ? { viewings: R.list.length, projection: R.level != null ? LADDER[R.level].name : null, confidence: R.conf || null } : null, comparables: CMP.map((c) => ({ name: c[0], summer: c[1], value: c[5], madeIt: !!c[6], peak4: c[7] })) } }));
      }
      /** Make-it chance against the chance the price implies, and the peak-value range. */
      function marketView(o, compact) {
        const box = h("div", { class: "sr-mkt" + (compact ? " sm" : "") });
        const row = (t, v, col, sub) => h("div", { class: "sr-mb" }, h("span", { class: "nm" }, t, sub ? h("small", {}, sub) : null), h("span", { class: "bt" }, h("i", { style: { width: Math.max(1.5, v * 100) + "%", background: col } })), h("b", { style: { color: col } }, pct(v)));
        box.append(row("Data says", o.p, LIME, compact ? null : "talent model"), row("Price says", o.p_mkt, "rgba(238,244,234,.55)", compact ? null : "players at this age and price"));
        const e = o.edge;
        box.append(h("p", { class: "sr-verdict", html: e >= 0.1 ? `<mark>${pts(e)} pts</mark> the data rates him above his price: a possible hidden gem.` : e <= -0.1 ? `<b class="c-neg">${pts(e)} pts</b> the price is ahead of the data: you'd pay for reputation.` : `${pts(e)} pts: the price and the data agree.` }));
        if (!compact) box.append(h("div", { class: "stats" },
          h("div", { class: "stat" }, h("b", { class: "sm" }, `${eur(o.q10)}–${eur(o.q90)}`), h("span", {}, "peak value in 4 yrs, 80% range")),
          h("div", { class: "stat" }, h("b", { class: "sm" }, eur(o.q50)), h("span", {}, "most likely peak"))));
        return box;
      }
      function driverRows(box, o, n) {
        const W = (o.why || []).slice(0, n), mx = Math.max(1, ...W.map((x) => Math.abs(x[1])));
        if (!W.length) { box.append(h("p", { class: "note" }, "No single factor stands out: close to the average prospect.")); return; }
        W.forEach(([k, v]) => {
          const [name, f] = FEAT[k] || [k, () => ""];
          const w = (Math.abs(v) / mx) * 50;
          box.append(h("div", { class: "sr-dr" }, h("span", { class: "nm" }, name, h("small", {}, f(o))),
            h("span", { class: "bt div" }, h("i", { style: { width: w + "%", marginLeft: v < 0 ? 50 - w + "%" : "50%", background: v < 0 ? CORAL : LIME } })),
            h("b", { style: { color: v < 0 ? CORAL : LIME } }, v < 0 ? "▼" : "▲")));
        });
      }
      function radar(W, H, o, small) {
        const cx = W / 2, cy = H / 2 + (small ? 2 : 4), R = Math.max(30, Math.min(W / 2 - (small ? 48 : 62), H / 2 - (small ? 18 : 24)));
        const n = RADAR.length, ang = (i) => -Math.PI / 2 + (i / n) * 2 * Math.PI, P = (i, v) => [cx + Math.cos(ang(i)) * R * (v / 20), cy + Math.sin(ang(i)) * R * (v / 20)];
        let g = "";
        [5, 10, 15, 20].forEach((v) => { g += `<polygon points="${RADAR.map((_, i) => P(i, v).join(",")).join(" ")}" fill="none" stroke="rgba(238,244,234,${v === 20 ? 0.18 : 0.07})"/>`; });
        RADAR.forEach((_, i) => { const [x, y] = P(i, 20); g += `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="rgba(238,244,234,.06)"/>`; });
        const avg = S.avg[o.pos];
        g += `<polygon points="${RADAR.map((a, i) => P(i, avg[a] || 0).join(",")).join(" ")}" fill="none" stroke="${INK2}" stroke-width="1.5" stroke-dasharray="4 3"/>`;
        g += `<polygon points="${RADAR.map((a, i) => P(i, o.attrs[a]).join(",")).join(" ")}" fill="rgba(200,255,46,.18)" stroke="${LIME}" stroke-width="2.2"/>`;
        RADAR.forEach((a, i) => { const [x, y] = P(i, o.attrs[a]); g += `<circle cx="${x}" cy="${y}" r="2.6" fill="${attrCol(o.attrs[a])}"/>`; });
        RADAR.forEach((a, i) => {
          const t = ang(i), x = cx + Math.cos(t) * (R + 10), y = cy + Math.sin(t) * (R + 10) + 4, c = Math.cos(t);
          const anc = Math.abs(c) < 0.25 ? "middle" : c > 0 ? "start" : "end";
          g += `<text x="${x}" y="${y + (Math.sin(t) < -0.9 ? -2 : Math.sin(t) > 0.9 ? 6 : 0)}" text-anchor="${anc}" fill="${INK2}" font-size="${small ? 10.5 : 11.5}" font-family="Archivo">${ATTR[a].s}${small ? "" : ` <tspan fill="${attrCol(o.attrs[a])}" font-family="Jersey 10" font-size="15">${aTxt(o.attrs[a])}</tspan>`}</text>`;
        });
        return svg(W, H, g);
      }
      /** Value by age: the position's spread (log scale), his path, the model's peak box, and (after the reveal) what happened. */
      function ageCurve(W, H, o, future) {
        const m = { l: 46, r: 12, t: 22, b: 30 };
        const C = S.d.curves[o.pos] || [];
        const fut = future ? o.out[8] || [] : [];
        const a1 = Math.max(26, Math.ceil(o.age + 5), ...fut.map((p) => Math.ceil(p[0])));
        const xs = K.scale(16, Math.min(34, a1), m.l, W - m.r);
        const lo = Math.log10(0.02), hi = Math.log10(Math.max(60, o.q90 * 1.3, ...fut.map((p) => p[1] * 1.3)));
        const ys0 = K.scale(lo, hi, H - m.b, m.t), ys = (v) => ys0(Math.log10(Math.max(0.02, v)));
        const tk = [0.05, 0.25, 1, 5, 25, 100].filter((v) => Math.log10(v) <= hi);
        let g = `<g class="ax">`;
        tk.forEach((v) => { g += `<line x1="${m.l}" x2="${W - m.r}" y1="${ys(v)}" y2="${ys(v)}" class="grid"/><text x="${m.l - 6}" y="${ys(v) + 4}" text-anchor="end">${tickE(v)}</text>`; });
        for (let a = 16; a <= Math.min(34, a1); a += 2) g += `<text x="${xs(a)}" y="${H - m.b + 16}" text-anchor="middle">${a}</text>`;
        g += `<line x1="${m.l}" x2="${W - m.r}" y1="${H - m.b}" y2="${H - m.b}" class="base"/><text x="${W - m.r}" y="${H - 4}" text-anchor="end" class="al">age</text></g>`;
        const Cv = C.filter((c) => c[0] <= a1), fits = K.labeler(), L2 = [];
        const lab = (x, y, t, anc, col, sz = 11.5) => L2.push([x, y, t, anc, col, sz]);
        if (Cv.length) {
          g += `<path d="M${Cv.map((c) => `${xs(c[0])},${ys(c[3])}`).join("L")}L${Cv.slice().reverse().map((c) => `${xs(c[0])},${ys(c[1])}`).join("L")}Z" fill="rgba(238,244,234,.09)"/>`;
          g += `<polyline points="${Cv.map((c) => `${xs(c[0])},${ys(c[2])}`).join(" ")}" fill="none" stroke="rgba(238,244,234,.5)" stroke-width="1.8"/>`;
          g += `<polyline points="${Cv.map((c) => `${xs(c[0])},${ys(c[4])}`).join(" ")}" fill="none" stroke="${GOLD}" stroke-opacity=".7" stroke-width="1.6" stroke-dasharray="5 4"/>`;
          const last = Cv[Cv.length - 1];
          lab(xs(last[0]) - 4, ys(last[4]) - 6, "top 10%", "end", GOLD);
          lab(xs(last[0]) - 4, ys(last[2]) - 6, "typical", "end", CHALK);
        }
        // model box: peak value in the next four years
        const bx0 = xs(Math.min(o.age + 0.3, a1)), bx1 = xs(Math.min(o.age + 4, a1));
        g += `<rect x="${bx0}" y="${ys(o.q90)}" width="${Math.max(4, bx1 - bx0)}" height="${Math.max(3, ys(o.q10) - ys(o.q90))}" rx="4" fill="rgba(47,154,232,.16)" stroke="${BLUE}" stroke-dasharray="3 3"/><line x1="${bx0}" x2="${bx1}" y1="${ys(o.q50)}" y2="${ys(o.q50)}" stroke="${BLUE}" stroke-width="2"/>`;
        lab(bx0 + 4, ys(o.q90) - 5, "model peak", "start", "#7cc0f5");
        if (fut.length) {
          const fp = [[o.age, o.value], ...fut];
          g += `<polyline points="${fp.map((p) => `${xs(p[0])},${ys(p[1])}`).join(" ")}" fill="none" stroke="${CORAL}" stroke-width="2.5" stroke-dasharray="6 3"/>`;
          const pk = fut.reduce((a, p) => (p[1] > a[1] ? p : a), fut[0]);
          g += `<circle cx="${xs(pk[0])}" cy="${ys(pk[1])}" r="4.5" fill="${CORAL}"/>`;
          lab(Math.min(xs(pk[0]), W - m.r - 4), ys(pk[1]) - 9, `real peak ${eur(pk[1])}`, xs(pk[0]) > W - m.r - 80 ? "end" : "middle", "#ff9b78");
        }
        const P = (o.vh || []).filter((p) => p[0] <= o.age + 0.05);
        if (P.length) g += `<polyline points="${P.map((p) => `${xs(p[0])},${ys(p[1])}`).join(" ")}" fill="none" stroke="${LIME}" stroke-width="3"/>` + P.map((p) => `<circle cx="${xs(p[0])}" cy="${ys(p[1])}" r="3" fill="${LIME}"/>`).join("");
        g += `<circle cx="${xs(o.age)}" cy="${ys(o.value)}" r="6" fill="${GOLD}" stroke="#06110b" stroke-width="2"/>`;
        const nowAnc = xs(o.age) - m.l > 70 ? "end" : "start";
        L2.unshift([xs(o.age) + (nowAnc === "end" ? -9 : 9), ys(o.value) + 4, `now ${eur(o.value)}`, nowAnc, CHALK, 11.5]);
        for (const [x, y, t, anc, col, sz] of L2) if (fits(x, y, t, sz, anc)) g += `<text x="${x}" y="${y}" text-anchor="${anc}" class="lbl" style="fill:${col};font-size:${sz}px">${esc(t)}</text>`;
        return svg(W, H, g);
      }
      /** Price (log) against make-it chance (√ scale). The dashed line is what the price alone implies. */
      function marketMap(W, H, L, selId, g) {
        const m = { l: 40, r: 12, t: 14, b: 30 };
        const x0 = Math.log10(0.03), x1 = Math.log10(90);
        const xs = K.scale(x0, x1, m.l, W - m.r), ys0 = K.scale(0, 1, H - m.b, m.t), ys = (p) => ys0(Math.sqrt(Math.max(0, p)));
        let s = `<g class="ax">`;
        [0.01, 0.05, 0.1, 0.25, 0.5, 0.75].forEach((p) => { s += `<line x1="${m.l}" x2="${W - m.r}" y1="${ys(p)}" y2="${ys(p)}" class="grid"/><text x="${m.l - 5}" y="${ys(p) + 4}" text-anchor="end">${Math.round(p * 100)}%</text>`; });
        const xt = W > 520 ? [0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 25, 50] : [0.1, 1, 10, 50];
        xt.forEach((v) => { s += `<text x="${xs(Math.log10(v))}" y="${H - m.b + 15}" text-anchor="middle">${tickE(v)}</text>`; });
        s += `<line x1="${m.l}" x2="${W - m.r}" y1="${H - m.b}" y2="${H - m.b}" class="base"/></g>`;
        const ages = L.map((o) => o.age).sort((a, b) => a - b), age = ages.length ? ages[Math.floor(ages.length / 2)] : 19;
        const cv = [];
        for (let lv = x0; lv <= x1 + 1e-9; lv += 0.05) cv.push([xs(lv), ys(pMkt(10 ** lv, age))]);
        s += `<path d="M${cv.map((p) => p.join(",")).join("L")}L${W - m.r},${m.t}L${m.l},${m.t}Z" fill="rgba(200,255,46,.05)"/>`;
        s += `<polyline points="${cv.map((p) => p.join(",")).join(" ")}" fill="none" stroke="${CHALK}" stroke-opacity=".55" stroke-width="1.6" stroke-dasharray="6 4"/>`;
        const out = [], r = W > 700 ? 3.2 : 2.7;
        let dots = "", rings = "";
        const list = new Set(g.list), signed = new Set(g.signed);
        for (const o of L) {
          const x = xs(clamp(Math.log10(Math.max(0.03, o.value)) + (hash(o.id, 3) - 0.5) * 0.05, x0, x1)), y = ys(o.p);
          out.push({ x, y, o });
          const c = o.edge >= 0.1 ? LIME : o.edge <= -0.1 ? "rgba(242,96,47,.5)" : "rgba(238,244,234,.3)";
          dots += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}" fill="${c}"/>`;
          if (signed.has(o.id)) rings += `<circle cx="${x}" cy="${y}" r="${r + 3}" fill="${GOLD}" stroke="#06110b" stroke-width="1.5"/>`;
          else if (list.has(o.id)) rings += `<circle cx="${x}" cy="${y}" r="${r + 3}" fill="none" stroke="${GOLD}" stroke-width="2"/>`;
        }
        s += dots + rings;
        const fits = K.labeler();
        fits(m.l + 8, m.t + 14, "▲ data rates him above his price", 11, "start");
        s += `<text x="${m.l + 8}" y="${m.t + 14}" fill="${LIME}" font-size="11" class="lbl" style="fill:${LIME}">▲ data rates him above his price</text>`;
        const pl = W < 560 ? "dashed: price says" : `dashed: what the price says (age ${Math.round(age)})`, plw = pl.length * 10.5 * 0.58;
        const lx = Math.min(xs(Math.log10(4)) + 6, W - m.r - plw - 2), ly = ys(pMkt(10 ** ((lx - m.l) / (W - m.l - m.r) * (x1 - x0) + x0), age));
        if (fits(lx, ly + 18, pl, 10.5, "start")) s += `<text x="${lx}" y="${ly + 18}" class="lbl" style="font-size:10.5px;fill:${INK2}">${pl}</text>`;
        const sp = selId != null ? out.find((p) => p.o.id === selId) : null;
        const top = L.filter((o) => o.edge >= 0.1).sort((a, b) => b.edge - a.edge).slice(0, 6).map((o) => out.find((p) => p.o === o));
        if (sp) { s += `<circle cx="${sp.x}" cy="${sp.y}" r="${r + 7}" fill="none" stroke="${CHALK}" stroke-width="2"/>`; const nm = sp.o.name; const anc = sp.x > W * 0.7 ? "end" : "start", lx2 = sp.x + (anc === "end" ? -12 : 12); fits(lx2, sp.y + 4, nm, 12, anc); s += `<text x="${lx2}" y="${sp.y + 4}" text-anchor="${anc}" class="lbl" style="font-size:12px">${esc(nm)}</text>`; }
        top.forEach((p) => { if (!p || p === sp) return; const nm = p.o.name.split(" ").slice(-1)[0]; const anc = p.x > W * 0.75 ? "end" : "start", lx2 = p.x + (anc === "end" ? -7 : 7); if (fits(lx2, p.y - 6, nm, 10.5, anc)) s += `<text x="${lx2}" y="${p.y - 6}" text-anchor="${anc}" class="lbl" style="font-size:10.5px">${esc(nm)}</text>`; });
        return { svg: svg(W, H, s), pts: out };
      }
      async function writeReport(o, g, box) {
        box.innerHTML = '<p class="note">Writing the report…</p>';
        try {
          const sample = window.claude && window.claude.use ? await window.claude.use("sample") : null;
          if (!sample) { box.innerHTML = '<p class="note">Written reports use Claude, so they work when this page is open inside Claude.</p>'; return; }
          const d = S.d, R = reads(o, g);
          const brief = { player: o.name, age: +o.age.toFixed(1), position: POSN[o.pos], club: o.club, league: LG(o.league), as_of: d.window, market_value_m: o.value, asking_price_m: o.fee,
            data_attributes_1_to_20: Object.fromEntries(d.attrs.map((a, i) => [a, o.attrs[i]])), last_season: { league_minutes: o.min1, games: o.apps, goals: o.g, assists: o.a, european_minutes: o.eur1, minutes_season_before: o.min2 },
            model: { chance_top5_starter_within_4_seasons: +o.p.toFixed(3), chance_implied_by_price: +o.p_mkt.toFixed(3), peak_value_m_p10_p50_p90: [o.q10, o.q50, o.q90], main_drivers: (o.why || []).map(([k, v]) => `${FEAT[k]?.[0] || k} ${v > 0 ? "up" : "down"}`) },
            games_watched: R ? R.list.map((x) => (x.game ? `${x.game[0]} v ${x.game[1]} ${x.game[3]}, ${x.game[4]} min, ${x.game[5]} G ${x.game[6]} A` : "youth/reserve game")) : [],
            scouts_projection: R && R.level != null ? `${LADDER[R.level].name}${R.conf ? `, ${R.conf.toLowerCase()} confidence` : " (the user's own call)"}` : null };
          const { text } = await sample(`You are a professional football scout writing for a sporting director. Write a short scouting report (90-130 words, plain text, no headings) on the player below, as of ${d.window}. Use ONLY the facts in the JSON; do not invent traits, actions in games or numbers. Attributes are data-derived percentiles (1-20), not skill ratings. End with one line: "Verdict:" and a recommendation (sign / monitor / pass) with the main reason, weighing the price.\n\n${JSON.stringify(brief)}`, { modelTier: "quick", cache: false });
          box.innerHTML = "";
          box.append(h("div", { class: "msg ai" }, text));
        } catch (e) { box.innerHTML = `<p class="note">${esc((e && e.text) || "Couldn't reach Claude just now.")}</p>`; }
      }

      // ---------------------------------------------------------- Shortlist: a recruitment pipeline
      function shortlist(body, g) {
        const d = S.d;
        body.classList.add("fill");
        const wrap = h("div", { class: "sr-pipe" });
        const L = g.list.map((id) => S.byId.get(id)).filter(Boolean);
        const COLS = [["watch", "Shortlist", "Star more in the data hub"], ["booked", "Scout booked", "Reports land next week"], ["scouted", "Scouted", "Ready to sign"], ["signed", "Signed", `${g.signed.length}/5 · ${eur(d.budget - g.spent)} left`]];
        COLS.forEach(([k, t, s]) => {
          const items = L.filter((o) => statusOf(g, o) === k);
          const col = h("div", { class: "sr-pcol " + k }, h("div", { class: "sr-ph2" }, h("b", {}, t), h("span", { class: "cnt" }, String(items.length)), h("small", {}, s)));
          const box = h("div", { class: "sr-pbox" });
          col.append(box);
          if (k === "scouted") items.sort((a, b) => (reads(b, g)?.level ?? -1) - (reads(a, g)?.level ?? -1));
          items.forEach((o) => {
            const R = reads(o, g);
            const c = h("div", { class: "sr-pc2" },
              h("div", { class: "sr-pc2-h" }, h("b", {}, o.name), h("span", { class: "mono" }, eur(o.fee))),
              h("small", {}, `${Math.floor(o.age)} · ${o.pos} · ${o.club}`),
              h("div", { class: "sr-pc2-m" }, h("span", {}, "make-it ", h("b", { class: "c-lime" }, pct(o.p))), h("span", {}, "edge ", h("b", { class: o.edge >= 0.1 ? "c-gold" : "" }, pts(o.edge))), R && R.level != null ? rung(R.level, R.conf ? ` · ${R.list.length}×` : "") : R ? h("span", { class: "c-dim" }, `${R.list.length}× watched`) : null),
              k === "signed" ? null : bookCtl(g, o, () => show("list")),
              h("div", { class: "tbtns" }, K.btn("Profile", () => go("p", o.id)), k === "scouted" && !g.over ? K.btn(`Sign ${eur(o.fee)}`, () => { sign(g, o); show("list"); }, "go") : null, k !== "signed" ? K.btn("✕", () => { toggleList(g, o); show("list"); }) : null));
            box.append(c);
          });
          if (!items.length) box.append(h("p", { class: "note" }, k === "watch" ? "Nobody waiting. Star players in the data hub." : "–"));
          wrap.append(col);
        });
        const ctr = h("div", { class: "ctrls sr-pctl" }, K.btn("Copy as CSV", () => {
          const rows = [["name", "age", "position", "club", "league", "market_value_m", "fee_m", "viewings", "scout_projection", "make_it", "price_implies", "peak_p10_m", "peak_p50_m", "peak_p90_m", ...d.attrs]];
          L.forEach((o) => { const R = reads(o, g); rows.push([o.name, o.age, o.pos, o.club, o.league, o.value, o.fee, viewsOf(g, o.id).length, R && R.level != null ? LADDER[R.level].name : "", o.p, o.p_mkt, o.q10, o.q50, o.q90, ...o.attrs]); });
          const csv = rows.map((r) => r.map((x) => (typeof x === "string" && /[,"]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x)).join(",")).join("\n");
          (navigator.clipboard ? navigator.clipboard.writeText(csv) : Promise.reject()).then(() => APP.toast("Shortlist copied as CSV"), () => APP.toast("Copy blocked by the browser"));
        }), h("span", { class: "note" }, "Book scouts here or on the desk. A player moves right as he's watched and signed."));
        body.append(ctr, wrap);
        APP.setCoach(() => ({ where: `Scout Room shortlist pipeline (${g.save} save)`, about: "Recruitment pipeline: shortlist → scout booked → scouted → signed.", state: { pipeline: Object.fromEntries(COLS.map(([k]) => [k, L.filter((o) => statusOf(g, o) === k).map((o) => o.name)])), left: d.budget - g.spent } }));
      }

      // ---------------------------------------------------------- The model
      function model(body, g) {
        const d = S.d, M = d.model;
        body.classList.add("fill");
        const grid = h("div", { class: "sr-model" });
        body.append(grid);
        const a = h("div", { class: "card sr-card" }, h("h4", {}, "The talent model"),
          h("p", { class: "def", html: `Predicts <mark>${esc(M.target)}</mark>, from minutes, league level, value, age and output. Trained on ${esc(M.trained_on)}.` }));
        if (M.auc_val_2017 != null) a.append(h("div", { class: "stats" },
          h("div", { class: "stat" }, h("b", {}, M.auc_test_2021.toFixed(2)), h("span", {}, "AUC, 2021 class (never seen)")),
          h("div", { class: "stat" }, h("b", {}, M.auc_value_only_2021.toFixed(2)), h("span", {}, "price alone")),
          h("div", { class: "stat" }, h("b", {}, M.auc_minutes_only_2021.toFixed(2)), h("span", {}, "minutes alone")),
          h("div", { class: "stat" }, h("b", {}, pct(M.made_it_rate_2021)), h("span", {}, "of the class made it"))));
        else a.append(h("div", { class: "stats" }, h("div", { class: "stat" }, h("b", {}, M.auc_test_2021.toFixed(2)), h("span", {}, "AUC when tested on the 2021 class")), h("div", { class: "stat" }, h("b", {}, pct(M.base_rate)), h("span", {}, "made it in training"))));
        a.append(h("div", { class: "co why" }, h("i", {}, "✓"), h("span", { html: "AUC 0.90 = pick a player who made it and one who didn't: the model ranks them right <b>9 times in 10</b>." })),
          h("div", { class: "co warn" }, h("i", {}, "!"), h("span", {}, "The price alone gets close: the market already knows most of it. The edge is inside a price band (right).")));
        const bandsC = h("div", { class: "card sr-card" }, h("div", { class: "sr-ch" }, h("h4", {}, "Same price, who makes it?"), h("span", { class: "note" }, "AUC inside each price band, 2021 class")));
        const bb = h("div", { class: "sr-cbox" });
        bandsC.append(bb);
        if (M.bands_2021) mountChart(bb, (W, H) => bandChart(W, H, M.bands_2021));
        else bb.append(h("p", { class: "note" }, "Price-band results are in the 2021 save, where the outcomes are known."));
        const imp = h("div", { class: "card sr-card" }, h("h4", {}, "What it leans on"));
        const ib = h("div");
        imp.append(ib);
        K.bars(ib, M.importance.slice(0, 9).map(([k, v], i) => ({ label: (FEAT[k] || [k])[0], value: v, hi: i === 0 })), { fmt: (v) => Math.round(v * 100) + "%" });
        const ac = h("div", { class: "card sr-card" }, h("div", { class: "sr-ch" }, h("h4", {}, "Value by age"), h("span", { class: "note" }, "band: middle half · line: typical · dashed: top 10%")));
        let pos = "W";
        const ab = h("div", { class: "sr-cbox" });
        ac.append(K.seg({ options: Object.keys(POSN).map((k) => [k, k]), value: pos, onChange: (v) => { pos = v; am.redraw(); } }), ab);
        const am = mountChart(ab, (W, H) => posCurve(W, H, pos));
        grid.append(a, bandsC, imp, ac);
        APP.setCoach(() => ({ where: "Scout Room: the model card", about: "How the talent model was trained and tested; price bands; age curves.", state: { model: M } }));
      }
      function bandChart(W, H, B) {
        const m = { l: 40, r: 12, t: 24, b: 40 }, n = B.length, bw = (W - m.l - m.r) / n;
        const ys = K.scale(0.4, 0.9, H - m.b, m.t);
        let g = K.axes(W, H, m, K.scale(0, n, m.l, W - m.r), ys, { yt: [0.5, 0.6, 0.7, 0.8, 0.9], xt: [] });
        g += `<line x1="${m.l}" x2="${W - m.r}" y1="${ys(0.5)}" y2="${ys(0.5)}" stroke="${CORAL}" stroke-dasharray="4 4"/>`;
        B.forEach(([lo, hi, nn, rate, am, av], i) => {
          const x = m.l + i * bw, w = Math.min(26, bw / 3);
          g += `<rect x="${x + bw / 2 - w - 2}" y="${ys(Math.max(0.4, av))}" width="${w}" height="${ys(0.4) - ys(Math.max(0.4, av))}" rx="3" fill="rgba(238,244,234,.35)"/><rect x="${x + bw / 2 + 2}" y="${ys(am)}" width="${w}" height="${ys(0.4) - ys(am)}" rx="3" fill="${LIME}"/>`;
          g += `<text x="${x + bw / 2}" y="${H - m.b + 14}" text-anchor="middle" fill="${INK2}" font-size="10" font-family="JetBrains Mono">${eur(lo)}–${eur(hi)}</text><text x="${x + bw / 2}" y="${H - m.b + 27}" text-anchor="middle" fill="${INK3}" font-size="9.5">${Math.round(rate * 100)}% made it</text>`;
        });
        g += `<text x="${W - m.r}" y="${m.t - 9}" text-anchor="end" fill="${INK2}" font-size="10.5">grey: price · lime: model · dashed: coin flip</text>`;
        return svg(W, H, g);
      }
      function posCurve(W, H, pos) {
        const m = { l: 46, r: 12, t: 18, b: 30 }, C = S.d.curves[pos] || [];
        const xs = K.scale(16, 34, m.l, W - m.r), lo = Math.log10(0.02), hi = Math.log10(60), ys0 = K.scale(lo, hi, H - m.b, m.t), ys = (v) => ys0(Math.log10(Math.max(0.02, v)));
        let g = `<g class="ax">`;
        [0.05, 0.25, 1, 5, 25].forEach((v) => { g += `<line x1="${m.l}" x2="${W - m.r}" y1="${ys(v)}" y2="${ys(v)}" class="grid"/><text x="${m.l - 6}" y="${ys(v) + 4}" text-anchor="end">${tickE(v)}</text>`; });
        for (let a = 16; a <= 34; a += 2) g += `<text x="${xs(a)}" y="${H - m.b + 16}" text-anchor="middle">${a}</text>`;
        g += `<line x1="${m.l}" x2="${W - m.r}" y1="${H - m.b}" y2="${H - m.b}" class="base"/></g>`;
        if (!C.length) return svg(W, H, g);
        g += `<path d="M${C.map((c) => `${xs(c[0])},${ys(c[3])}`).join("L")}L${C.slice().reverse().map((c) => `${xs(c[0])},${ys(c[1])}`).join("L")}Z" fill="rgba(238,244,234,.1)"/>`;
        g += `<polyline points="${C.map((c) => `${xs(c[0])},${ys(c[2])}`).join(" ")}" fill="none" stroke="${LIME}" stroke-width="2.6"/>`;
        g += `<polyline points="${C.map((c) => `${xs(c[0])},${ys(c[4])}`).join(" ")}" fill="none" stroke="${GOLD}" stroke-width="1.8" stroke-dasharray="5 4"/>`;
        const pk = C.reduce((a, c) => (c[4] > a[4] ? c : a), C[0]), pm = C.reduce((a, c) => (c[2] > a[2] ? c : a), C[0]);
        g += `<circle cx="${xs(pk[0])}" cy="${ys(pk[4])}" r="5" fill="${GOLD}"/><text x="${xs(pk[0])}" y="${ys(pk[4]) - 10}" text-anchor="middle" class="lbl">top 10% peak at ${pk[0]}: ${eur(pk[4])}</text>`;
        g += `<circle cx="${xs(pm[0])}" cy="${ys(pm[2])}" r="4" fill="${LIME}"/><text x="${xs(pm[0])}" y="${ys(pm[2]) + 18}" text-anchor="middle" class="lbl">typical peak at ${pm[0]}: ${eur(pm[2])}</text>`;
        return svg(W, H, g);
      }

      // ---------------------------------------------------------- How pros scout: the workflow, step by step
      function pros(body, g) {
        body.classList.add("fill");
        const ICO = [
          '<path d="M3 4h18l-7 8v6l-4 2v-8z"/>', '<path d="M12 3v18M6 21h12M5 7h14M5 7l-3 6h6zM19 7l-3 6h6z"/>', '<path d="M3 20c4-9 8-13 17-16"/><path d="M15 4h5v5"/>',
          '<circle cx="8" cy="8" r="3"/><circle cx="16" cy="8" r="3"/><path d="M2 20c0-4 3-6 6-6s6 2 6 6M10 20c0-4 3-6 6-6s6 2 6 6"/>', '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', '<path d="M4 20l4-1 11-11-3-3L5 16z"/><path d="M14 6l3 3"/>'];
        const STEPS = [
          ["Screen the market", "Thousands of players down to a few dozen worth a look.", ["Hudl Wyscout", "StatsBomb IQ", "Driblab", "smarterscout"], "Data hub: filters + market map", "search"],
          ["Adjust for the league", "1,000 minutes in Serie A ≠ 1,000 in Denmark. Weight by league strength.", ["TransferLab ClubStrength+", "smarterscout", "Driblab league ELO"], "League level + experience attributes", "search"],
          ["Project the future", "Where will he be at 23–25? A range, not a number.", ["SciSports SciSkill Potential", "TransferLab Age Curve 2.0", "CIES"], "Make-it chance, peak range, age curve", "model"],
          ["Compare with history", "Who looked like this before, and what became of them?", ["StatsBomb similar players", "Wyscout", "smarterscout"], "“Players like him, before” on every profile", "search"],
          ["Watch him live", "Attitude, technique, decisions: what the data can't see.", ["Scouting networks", "Hudl / Wyscout video", "SkillCorner tracking"], "Book scouts: each viewing sharpens the projection", "hub"],
          ["Do the deal", "Price, availability, places in the squad.", ["TransferRoom", "Agents", "CIES valuations"], "Asking price, €40M budget, five places", "list"],
        ];
        const grid = h("div", { class: "sr-flow" });
        STEPS.forEach(([t, why, P, here, link], i) => {
          const c = h("div", { class: "card sr-card sr-fstep" },
            h("div", { class: "sr-fn2" }, h("b", {}, String(i + 1)), h("span", { class: "sr-ico", html: `<svg viewBox="0 0 24 24" width="28" height="28">${ICO[i]}</svg>` }), h("h4", {}, t)),
            h("p", {}, why),
            h("span", { class: "cl" }, "Pros use"), h("div", { class: "mpills" }, ...P.map((x) => h("span", { class: "pl" }, x))),
            h("span", { class: "cl" }, "Here"), h("p", { class: "sr-here" }, here),
            K.btn("Do it →", () => go(link)));
          grid.append(c);
        });
        const fm = h("div", { class: "card sr-card sr-fm" }, h("h4", {}, "Football Manager ↔ Scout Room"),
          h("div", { class: "sr-map2" }, ...[["Current / potential ability", "make-it chance + projection ladder"], ["Scout's Judging Potential", "eye for talent (+3 in specialty)"], ["Scout reports & knowledge %", "viewings: confidence grows with each"], ["Recruitment focus", "filters + market map"], ["Shortlist", "pipeline: shortlist → booked → scouted → signed"]].map(([a, b]) => h("div", {}, h("span", {}, a), h("i", {}, "→"), h("b", {}, b)))),
          h("p", { class: "note" }, "Full write-up with sources: docs/05-scouting-and-talent-prediction.md."));
        body.append(grid, fm);
      }

      // ---------------------------------------------------------- Fast-forward
      function reveal(body, g) {
        const d = S.d;
        if (!d.reveal) return hub(body, g);
        if (!g.over) { body.append(h("p", { class: "note", style: { padding: "16px" } }, "Fast-forward unlocks after deadline day.")); return; }
        if (!g.revealed) { g.revealed = true; persist(); }
        const oc = (o) => ({ vEnd: o.out[0], peak: o.out[1], clubEnd: o.out[2], t5: o.out[3], lg: o.out[4], moves: o.out[5], made: o.out[6] });
        const mine = g.signed.map((id) => S.byId.get(id)).filter(Boolean);
        const sq = (L) => ({ fee: L.reduce((s, o) => s + o.fee, 0), now: L.reduce((s, o) => s + (oc(o).vEnd || 0), 0), made: L.filter((o) => oc(o).made).length });
        const best5 = (score) => {
          const C = S.rows.filter((o) => score(o) > 0).sort((a, b) => score(b) - score(a)).slice(0, 300);
          const B = Math.round(d.budget * 10), K5 = 5, Wt = C.map((o) => Math.max(1, Math.round(o.fee * 10)));
          const dp = Array.from({ length: K5 + 1 }, (_, k) => new Float64Array(B + 1).fill(k ? -1e9 : 0));
          const take = C.map(() => Array.from({ length: K5 + 1 }, () => new Uint8Array(B + 1)));
          C.forEach((o, i) => { const w = Wt[i], v = score(o); for (let k = K5; k >= 1; k--) for (let b = B; b >= w; b--) { const c = dp[k - 1][b - w] + v; if (c > dp[k][b]) { dp[k][b] = c; take[i][k][b] = 1; } } });
          let k = K5; while (k > 0 && dp[k][B] < 0) k--;
          const out = []; let b = B;
          for (let i = C.length - 1; i >= 0 && k > 0; i--) if (take[i][k][b]) { out.push(C[i]); b -= Wt[i]; k--; }
          return out;
        };
        const modelPicks = best5((o) => o.p), marketPicks = best5((o) => o.value), gemPicks = best5((o) => o.edge);
        const R = [];
        for (let t = 0; t < 2000; t++) { let sp = 0, now = 0, n = 0, tries = 0; while (n < 5 && tries < 60) { const o = S.rows[Math.floor(hash(t, tries + 7) * S.rows.length)]; tries++; if (sp + o.fee <= d.budget) { sp += o.fee; now += oc(o).vEnd || 0; n++; } } R.push(now - sp); }
        R.sort((a, b) => a - b);
        const you = sq(mine), gain = you.now - you.fee, beat = R.filter((x) => x < gain).length / R.length;
        const grade = !mine.length ? "–" : beat >= 0.95 ? "A+" : beat >= 0.85 ? "A" : beat >= 0.65 ? "B" : beat >= 0.4 ? "C" : beat >= 0.2 ? "D" : "F";
        const top = h("div", { class: "card sr-card sr-rv" },
          h("div", { class: "sr-grade" }, h("b", {}, grade), h("span", {}, mine.length ? `beat ${Math.round(beat * 100)}% of 2,000 random recruitment teams` : "you signed nobody")),
          h("div", { class: "stats" },
            h("div", { class: "stat" }, h("b", {}, eur(you.fee)), h("span", {}, "spent, summer 2021")),
            h("div", { class: "stat" }, h("b", {}, eur(you.now)), h("span", {}, `worth at ${d.data_end.slice(0, 7)}`)),
            h("div", { class: "stat" }, h("b", { style: { color: gain >= 0 ? LIME : CORAL } }, (gain >= 0 ? "+" : "−") + eur(Math.abs(gain)).slice(1)), h("span", {}, "value created")),
            h("div", { class: "stat" }, h("b", {}, `${you.made}/${mine.length}`), h("span", {}, "became top-five starters"))));
        const cmp = h("div", { class: "card sr-card" }, h("h4", {}, "Against the other approaches · same €40M, five players"));
        const line = (name, L, cls) => { const s = sq(L); return h("div", { class: "sr-cmp " + (cls || "") }, h("b", {}, name), h("span", { class: "mono" }, `${eur(s.fee)} → ${eur(s.now)}`), h("span", { class: "mono" }, `${s.made}/${L.length} made it`), h("small", {}, L.map((o) => o.name.split(" ").slice(-1)[0]).join(", "))); };
        cmp.append(line("You", mine, "you"), line("Data only: most likely to make it", modelPicks), line("Hidden gems: biggest edge over price", gemPicks), line("The market: most value for the money", marketPicks));
        const hist = h("div", { class: "sr-cbox sm" });
        cmp.append(h("h4", { style: { marginTop: "12px" } }, "Value created by 2,000 random recruitment teams"), hist);
        mountChart(hist, (W, H) => histChart(W, H, R, mine.length ? gain : null));
        // scouts against reality
        const watched = Object.keys(g.views).map((id) => S.byId.get(+id)).filter(Boolean);
        const sv = h("div", { class: "card sr-card sr-svr" }, h("h4", {}, "Your scouts v what happened"));
        if (watched.length) {
          let hit = 0, near = 0;
          const rows = watched.map((o) => { const r = reads(o, g), t = truth(o); if (r.level === t) hit++; if (Math.abs(r.level - t) <= 1) near++; return { o, r, t }; }).sort((a, b) => b.t - a.t);
          sv.append(h("div", { class: "mpills" }, pill(`${hit}/${watched.length}`, "projections spot on"), pill(`${near}/${watched.length}`, "within one rung")));
          const tb = h("div", { class: "sr-svt" });
          rows.slice(0, 14).forEach(({ o, r, t }) => tb.append(h("div", { class: "sr-svrow" + (g.signed.includes(o.id) ? " mine" : "") }, h("span", { class: "nm" }, o.name, h("small", {}, `${r.list.length}× · ${r.conf.toLowerCase()} confidence`)), rung(r.level), h("i", {}, "→"), rung(t))));
          sv.append(tb, h("p", { class: "note" }, "Left: the scouts' projection in 2021. Right: what really happened. Scout reads are simulated from the real outcome with noise set by the scout's eye; data can't measure the eye test."));
        } else sv.append(h("p", { class: "note" }, "No viewings this save."));
        const cards = h("div", { class: "sr-list" });
        mine.forEach((o) => {
          const x = oc(o), r = reads(o, g), t = truth(o);
          const t5 = (x.t5 || []).map((m, i) => `<i style="height:${Math.min(100, (m / 3420) * 100)}%" title="${(d.seasons_after || [])[i]}: ${m}′"></i>`).join("");
          const cb = h("div", { class: "sr-cbox xs" });
          cards.append(h("div", { class: "card sr-card sr-out" + (x.made ? " made" : "") },
            h("div", { class: "sr-sl-h" }, h("b", {}, o.name), rung(t)),
            h("p", { class: "note" }, `${eur(o.fee)} from ${o.club} → now ${x.clubEnd || "–"}${r ? ` · scouts said ${LADDER[r.level].short}` : ""}`),
            h("div", { class: "stats" }, h("div", { class: "stat" }, h("b", {}, eur(x.vEnd)), h("span", {}, "value now")), h("div", { class: "stat" }, h("b", {}, eur(x.peak)), h("span", {}, "peak since 2021"))),
            cb,
            h("div", { class: "sr-t5", html: t5 }), h("small", { class: "note" }, `top-five-league minutes per season, ${(d.seasons_after || [2021])[0]}/${String((d.seasons_after || [2021])[0] + 1).slice(2)} on`),
            h("div", { class: "mpills" }, ...(x.moves || []).slice(0, 4).map(([dt, c, f]) => h("span", { class: "pl" }, h("b", {}, dt.slice(0, 4)), `${c}${f ? " · " + eur(f) : ""}`)))));
          mountChart(cb, (W, H) => ageCurve(W, H, o, true));
        });
        if (!mine.length) cards.append(h("p", { class: "note" }, "No signings this time. Start the save again and sign up to five watched players."));
        body.append(h("div", { class: "sr-rvw" }, top, cmp, sv), h("h4", { class: "sr-h4" }, "Your signings, five years on"), cards, h("p", { class: "credit sr-credit" }, `Outcomes to ${d.data_end}. Data: transfermarkt-datasets (CC0), compiled from Transfermarkt.`));
        APP.setCoach(() => ({ where: "Scout Room fast-forward results (2021 save)", about: "Real outcomes of the user's 2021 signings compared with the model, the market and random picks; scouts' projections v reality.", state: { grade, beatRandomShare: +beat.toFixed(2), you: { ...you, players: mine.map((o) => ({ name: o.name, fee: o.fee, valueNow: oc(o).vEnd, madeIt: !!oc(o).made })) }, model: sq(modelPicks), gems: sq(gemPicks), market: sq(marketPicks) } }));
      }
      function histChart(W, H, R, you) {
        const m = { l: 40, r: 12, t: 10, b: 26 }, lo = R[Math.floor(R.length * 0.01)], hi = Math.max(R[Math.floor(R.length * 0.99)], you ?? -Infinity);
        const nb = 30, bins = new Array(nb).fill(0), bw = (hi - lo) / nb || 1;
        R.forEach((x) => { const i = Math.min(nb - 1, Math.max(0, Math.floor((x - lo) / bw))); bins[i]++; });
        const xs = K.scale(lo, hi, m.l, W - m.r), ys = K.scale(0, Math.max(...bins), H - m.b, m.t);
        let g = K.axes(W, H, m, xs, ys, { yt: [], xf: (v) => (v >= 0 ? "+" : "−") + eur(Math.abs(v)).slice(1) });
        bins.forEach((c, i) => { g += `<rect x="${xs(lo + i * bw) + 1}" y="${ys(c)}" width="${Math.max(1, xs(lo + (i + 1) * bw) - xs(lo + i * bw) - 2)}" height="${ys(0) - ys(c)}" fill="rgba(238,244,234,.3)"/>`; });
        if (you != null) g += `<line x1="${xs(you)}" x2="${xs(you)}" y1="${m.t}" y2="${H - m.b}" stroke="${LIME}" stroke-width="3"/><text x="${Math.min(xs(you) + 6, W - 40)}" y="${m.t + 12}" class="lbl" fill="${LIME}">you</text>`;
        return svg(W, H, g);
      }

      show(sub);
      return { update: (s) => show(s), destroy() { cleanup(); } };
    },
  };
})();
