/* Matchday Lab · Scout Room: a Football Manager-style recruitment game on real young-player data.
   Data: transfermarkt-datasets (CC0), compiled from Transfermarkt; exported by scripts/export_scouting.py.
   Summer 2021 save: scout with what was knowable on 1 July 2021, then fast-forward to see what really happened.
   Summer 2026 save: today's under-22s; no answers yet. */
(function () {
  const { h, esc } = K;
  const LIME = "#c8ff2e", BLUE = "#2f9ae8", CORAL = "#f2602f", GOLD = "#ffd23f", CHALK = "#eef4ea", INK2 = "#a2b8a8", INK3 = "#6d8a76", AQUA = "#5cf2b5";
  const svg = (W, H, g) => `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${g}</svg>`;
  const eur = (m) => (m == null ? "–" : m >= 10 ? `€${Math.round(m)}M` : m >= 1 ? `€${m.toFixed(1)}M` : `€${Math.round(m * 1000)}k`);
  const pct = (p) => (p == null ? "?" : Math.round(p * 100) + "%");
  const hash = (a, b = 0) => { let x = (a * 2654435761 + b * 40503) >>> 0; x ^= x >>> 15; x = Math.imul(x, 2246822507) >>> 0; x ^= x >>> 13; return (x >>> 0) / 4294967296; };
  const SCOUTS = [
    { id: "s1", name: "Callum Reid", home: "UK", jpa: 16, jpp: 13, note: "British Isles network" },
    { id: "s2", name: "Inês Duarte", home: "IB", jpa: 14, jpp: 17, note: "reads potential" },
    { id: "s3", name: "Mira Kovač", home: "EA", jpa: 15, jpp: 15, note: "East & Italy" },
  ];
  const BASE_K = { UK: 55, IB: 30, IT: 20, CE: 25, FR: 20, EA: 10 };
  const POSN = { GK: "Goalkeeper", CB: "Centre-back", FB: "Full-back", DM: "Defensive mid", CM: "Central mid", AM: "Attacking mid", W: "Winger", ST: "Striker" };
  const GROUPS = [["Pathway", [0, 1, 2, 3, 10]], ["Output", [4, 5, 6]], ["Profile", [7, 8, 9]]];
  const PUBLIC = new Set([8, 9]); // momentum and market value are public on Transfermarkt
  const WEEKS = 8;

  // ================================================================== data
  const S = { d: null, rows: null, byId: null, regionOf: null };
  function prep(d) {
    if (S.d === d) return;
    const c = Object.fromEntries(d.cols.map((k, i) => [k, i]));
    const reg = {};
    for (const [k, r] of Object.entries(d.regions)) for (const l of r.leagues) reg[l] = k;
    S.d = d; S.regionOf = reg;
    S.rows = d.players.map((r) => {
      const o = {};
      for (const k of d.cols) o[k] = r[c[k]];
      o.region = reg[o.league];
      o.gem = o.p - o.p_mkt;
      const st = o.stats;
      o.min1 = st[0]; o.min2 = st[1]; o.t5 = st[2]; o.eur1 = st[3]; o.apps = st[4]; o.g = st[5]; o.a = st[6]; o.lvl = st[7]; o.exp = st[8]; o.debut = st[9];
      return o;
    });
    S.byId = new Map(S.rows.map((o) => [o.id, o]));
  }
  const starsOf = (m) => { let s = 0; (S.d.stars_eur || []).forEach((t, i) => { if (m >= t) s = 0.5 * (i + 1); }); return s; };

  // ================================================================== game state
  const freshGame = (save) => ({
    save, week: 1, spent: 0, signed: [], shortlist: [], reported: {}, k: { ...BASE_K },
    assign: { s1: null, s2: null, s3: null }, inbox: [{ w: 1, t: "board", text: `Welcome. You have ${eur(40)} and five places for under-22s. The board wants players who become top-five-league regulars, and a squad that grows in value. Scout before you sign.` }],
    over: false, revealed: false,
  });
  let APPR = null;
  const games = () => (APPR.st.scout ||= { cur: null, g: {} });
  const game = () => { const G = games(); return G.cur ? G.g[G.cur] : null; };
  const persist = () => APPR.saveScout && APPR.saveScout(games());

  const knowOf = (o, g) => (g.reported[o.id] ? 100 : g.k[o.region] || 0);
  /** Attribute as the player sees it: exact, or a range that narrows with knowledge. */
  function seen(o, i, g) {
    const v = o.attrs[i], k = knowOf(o, g);
    if (PUBLIC.has(i) || k >= 90) return { v, lo: v, hi: v, exact: true };
    const w = Math.ceil(((100 - k) / 100) * 5), off = Math.round((hash(o.id, i) - 0.5) * w);
    const mid = Math.max(1, Math.min(20, v + off));
    return { v: mid, lo: Math.max(1, mid - w), hi: Math.min(20, mid + w), exact: false };
  }
  const modelVisible = (o, g) => !!g.reported[o.id] || (g.k[o.region] || 0) >= 50;
  const scoutStars = (o, g) => {
    // the scout's own view of potential: the model's median with noise that shrinks with Judging Player Potential
    const by = SCOUTS.find((s) => s.id === g.reported[o.id]?.by) || SCOUTS[1];
    const n = (hash(o.id, 99) - 0.5) * (20 - by.jpp) * 0.12;
    return Math.max(0.5, Math.min(5, Math.round((starsOf(o.q50) + n) * 2) / 2));
  };
  const attrCol = (v) => (v >= 16 ? AQUA : v >= 11 ? LIME : v >= 6 ? GOLD : "#ff8e66");

  // ================================================================== small components
  const starsEl = (lo, hi = lo, unknown = false) => {
    if (unknown) return h("span", { class: "sr-stars unk", title: "Not scouted yet" }, "?????");
    return h("span", { class: "sr-stars", style: { "--lo": (lo / 5) * 100 + "%", "--hi": (hi / 5) * 100 + "%" }, title: lo === hi ? `${lo} stars` : `${lo}–${hi} stars` }, "★★★★★");
  };
  const pill = (v, l, cls = "") => h("span", { class: "pl " + cls }, h("b", {}, v), l);
  const attrCell = (s) => h("b", { class: "sr-a" + (s.exact ? "" : " rng"), style: { color: s.exact ? attrCol(s.v) : INK2 } }, s.exact ? String(s.v) : `${s.lo}–${s.hi}`);

  // ================================================================== mode
  window.SCOUT = {
    mount(el, APP, sub) {
      APPR = APP;
      let tab = "hub", sel = null, destroyFns = [];
      const cleanup = () => { destroyFns.forEach((f) => { try { f(); } catch (e) {} }); destroyFns = []; };
      const go = (t, id) => APP.nav("scout" + (t ? "-" + t + (id ? "-" + id : "") : ""));

      async function show(s) {
        cleanup();
        const parts = (s || "").split("-");
        el.innerHTML = "";
        const G = games();
        if (parts[0] === "new" && (parts[1] === "2021" || parts[1] === "2026")) { G.g[parts[1]] = freshGame(+parts[1]); G.cur = parts[1]; persist(); return go("hub"); }
        if (parts[0] === "load" && G.g[parts[1]]) { G.cur = parts[1]; persist(); return go("hub"); }
        const g = game();
        if (!g || parts[0] === "saves") return renderSaves();
        el.append(h("div", { class: "subhead" }, h("p", { class: "note" }, "Loading the scouting database…")));
        await APP.load("scout" + g.save);
        prep(APP.DATA["scout" + g.save]);
        el.innerHTML = "";
        tab = parts[0] || "hub";
        sel = parts[0] === "p" ? +parts[1] : null;
        renderShell(g);
      }

      // ---------------------------------------------------------- save select
      function renderSaves() {
        const G = games();
        el.append(h("div", { class: "subhead" }, h("h1", {}, "Scout Room"), h("span", { class: "pl" }, h("b", {}, "U22"), "real young players"), h("span", { class: "pl" }, h("b", {}, "14"), "European leagues")));
        const wrap = h("div", { class: "sr-saves" });
        const card = (year, title, line, pills, cta) => {
          const has = !!G.g[year];
          const c = h("div", { class: "sr-save" },
            h("div", { class: "sr-yr" }, `SUMMER ${year}`), h("h2", {}, title), h("p", { html: line }),
            h("div", { class: "mpills" }, ...pills.map(([v, l]) => pill(v, l))),
            h("div", { class: "tbtns" }, K.btn(has ? "Continue save →" : cta, () => go(has ? "load-" + year : "new-" + year), "go"), has ? K.btn("Start over", () => { if (confirm("Start this save again? Your signings and reports will be cleared.")) go("new-" + year); }) : null));
          wrap.append(c);
        };
        card("2021", "Career mode", "Scout the class of 2021 with <mark>only what was known then</mark>. At deadline day, fast-forward five years and see how your signings really turned out.", [["2,520", "players"], ["€40M", "budget"], ["5", "signings"]], "Start the 2021 save →");
        card("2026", "Live window", "Today's under-22s, scored by a model trained on 2014–2022. <mark>Nobody knows the answers yet.</mark>", [["1,534", "players"], ["€40M", "budget"], ["live", "no spoilers"]], "Start the 2026 save →");
        el.append(wrap, h("p", { class: "credit sr-credit" }, "Data: transfermarkt-datasets (CC0), compiled from Transfermarkt. Scouts are fictional. Players are real: learn methods, don't judge people."));
        APP.setCoach(() => ({ where: "the Scout Room save menu", about: "A Football Manager-style recruitment game on real young-player data (transfermarkt-datasets). 2021 save reveals real outcomes; 2026 save is live.", state: {} }));
      }

      // ---------------------------------------------------------- shell
      function renderShell(g) {
        const d = S.d;
        const left = d.budget - g.spent;
        const head = h("div", { class: "subhead sr-head" },
          h("h1", {}, "Scout Room"),
          h("span", { class: "sr-led" }, h("b", {}, `S${g.save}`), "save"),
          h("span", { class: "sr-led" }, h("b", {}, g.over ? "DEADLINE" : `WK ${g.week}/${WEEKS}`), "window"),
          h("span", { class: "sr-led" }, h("b", {}, eur(left)), "left"),
          h("span", { class: "sr-led" }, h("b", {}, `${g.signed.length}/5`), "signed"),
          h("span", { class: "sr-sp" }),
          g.over ? (d.reveal ? K.btn(g.revealed ? "Results →" : "Fast-forward to 2026 ▶", () => go("reveal"), "go") : null) : K.btn("Advance week ▶", () => advance(g), "go"),
          K.btn("Saves", () => go("saves")));
        const tabs = h("div", { class: "subtabs sr-tabs" }, ...[["hub", "Hub"], ["search", "Data hub"], ["shortlist", `Shortlist · ${g.shortlist.length}`], ["model", "Model room"], ["pros", "Pro tools"]].concat(g.over && d.reveal ? [["reveal", "Fast-forward"]] : []).map(([k, t]) => { const b = h("button", { type: "button", class: tab === k || (tab === "p" && k === "search") ? "on" : "" }, t); b.onclick = () => go(k); return b; }));
        el.append(head, tabs);
        const body = h("div", { class: "sr-body" });
        el.append(body);
        ({ hub, search, shortlist, model, pros, reveal, p: profile }[tab] || hub)(body, g);
      }

      // ---------------------------------------------------------- weekly loop
      function advance(g) {
        const swept = new Set();
        for (const sc of SCOUTS) {
          const a = g.assign[sc.id];
          if (!a) continue;
          if (a.type === "region") {
            const before = g.k[a.r];
            g.k[a.r] = Math.min(100, g.k[a.r] + (sc.home === a.r ? 35 : 25));
            swept.add(a.r);
            g.inbox.unshift({ w: g.week, t: "region", text: `${sc.name}: ${S.d.regions[a.r].name} sweep done. Knowledge ${before}% → ${g.k[a.r]}%.` });
          } else if (a.type === "player") {
            const o = S.byId.get(a.id);
            if (o && !g.reported[o.id]) {
              g.reported[o.id] = { w: g.week, by: sc.id };
              const st = scoutStars(o, g);
              g.inbox.unshift({ w: g.week, t: "report", id: o.id, text: `${sc.name} on ${o.name} (${o.pos}, ${Math.floor(o.age)}, ${o.club}): potential ${st}★. Data: ${pct(o.p)} to become a top-five regular; the price implies ${pct(o.p_mkt)}.` });
            }
          }
          g.assign[sc.id] = null;
        }
        for (const r of Object.keys(g.k)) if (!swept.has(r)) g.k[r] = Math.max(BASE_K[r], g.k[r] - 3); // knowledge fades without visits
        g.week++;
        if (g.week > WEEKS) { g.over = true; g.week = WEEKS; g.inbox.unshift({ w: WEEKS, t: "board", text: S.d.reveal ? "Deadline day has passed. Fast-forward to 2026 to see how your recruitment worked out." : "The window is shut. Export your shortlist, or start the 2021 save to test yourself against real outcomes." }); }
        persist();
        APP.toast(g.over ? "Deadline day ⏱" : `Week ${g.week}`);
        show(tab === "p" ? `p-${sel}` : tab);
      }
      const freeScout = (g) => SCOUTS.find((s) => !g.assign[s.id]);
      function sendReport(g, o) {
        if (g.over) return APP.toast("The window is shut");
        if (g.reported[o.id]) return APP.toast("Already scouted");
        if (Object.values(g.assign).some((a) => a && a.type === "player" && a.id === o.id)) return APP.toast("A scout is already on it");
        const sc = freeScout(g);
        if (!sc) return APP.toast("All scouts are busy this week");
        g.assign[sc.id] = { type: "player", id: o.id };
        persist();
        APP.toast(`${sc.name.split(" ")[0]} will report next week`);
      }
      const toggleShort = (g, o) => { const i = g.shortlist.indexOf(o.id); if (i >= 0) g.shortlist.splice(i, 1); else g.shortlist.push(o.id); persist(); };
      function sign(g, o) {
        if (g.over) return APP.toast("The window is shut");
        if (!g.reported[o.id]) return APP.toast("Scout the player first: no report, no signature");
        if (g.signed.includes(o.id)) return;
        if (g.signed.length >= 5) return APP.toast("All five places are filled");
        if (o.fee > S.d.budget - g.spent + 1e-9) return APP.toast("Over budget");
        g.signed.push(o.id); g.spent = +(g.spent + o.fee).toFixed(3);
        if (!g.shortlist.includes(o.id)) g.shortlist.push(o.id);
        g.inbox.unshift({ w: g.week, t: "sign", id: o.id, text: `Signed ${o.name} from ${o.club} for ${eur(o.fee)}.` });
        persist(); APP.toast(`Signed ✍ ${o.name}`);
      }

      // ---------------------------------------------------------- Hub
      function hub(body, g) {
        const d = S.d;
        const grid = h("div", { class: "sr-hub" });
        body.append(grid);
        // board + scouts
        const board = h("div", { class: "card sr-card" },
          h("h4", {}, "Board brief"),
          h("p", { class: "def", html: `Sign up to <mark>five under-22s for ${eur(d.budget)}</mark>. The board wants top-five-league regulars and a squad that grows in value.` }),
          h("div", { class: "mpills" }, pill(`${WEEKS}`, "weeks"), pill("3", "scouts"), pill(d.season, "last season"), pill(d.reveal ? "real" : "live", d.reveal ? "outcomes at the end" : "no answers yet")));
        const scouts = h("div", { class: "card sr-card" }, h("h4", {}, `Scouts · week ${g.week}`));
        for (const sc of SCOUTS) {
          const a = g.assign[sc.id];
          const opts = [["", g.over ? "–" : "Free"]].concat(Object.entries(d.regions).map(([k, r]) => ["r:" + k, `Sweep ${r.name}`])).concat(g.shortlist.filter((id) => !g.reported[id]).map((id) => ["p:" + id, `Report on ${S.byId.get(id)?.name}`]));
          const val = a ? (a.type === "region" ? "r:" + a.r : "p:" + a.id) : "";
          const selEl = K.select({ label: "This week", options: opts, value: val, onChange: (v) => { g.assign[sc.id] = !v ? null : v[0] === "r" ? { type: "region", r: v.slice(2) } : { type: "player", id: +v.slice(2) }; persist(); } });
          if (g.over) selEl.querySelector("select").disabled = true;
          if (a && a.type === "player" && !opts.some((o) => o[0] === val)) { const s2 = selEl.querySelector("select"); s2.append(h("option", { value: val, selected: true }, `Report on ${S.byId.get(a.id)?.name}`)); }
          scouts.append(h("div", { class: "sr-scout" },
            h("div", { class: "sr-sc-id" }, h("b", {}, sc.name), h("span", {}, `${d.regions[sc.home].name} · ${sc.note}`)),
            h("div", { class: "sr-jp" }, h("span", {}, h("b", {}, String(sc.jpa)), "JPA"), h("span", {}, h("b", {}, String(sc.jpp)), "JPP")),
            selEl));
        }
        scouts.append(h("p", { class: "note" }, "A region sweep raises knowledge (+35 in the scout's home region, +25 elsewhere). A report reveals one player fully. Knowledge fades 3 points a week without visits."));
        // knowledge
        const know = h("div", { class: "card sr-card" }, h("h4", {}, "Region knowledge"));
        for (const [k, r] of Object.entries(d.regions)) {
          const n = S.rows.filter((o) => o.region === k).length, v = g.k[k];
          know.append(h("div", { class: "sr-kn" }, h("span", { class: "nm" }, r.name), h("span", { class: "bt" }, h("i", { style: { width: v + "%", background: v >= 90 ? AQUA : v >= 50 ? LIME : v >= 25 ? GOLD : "#ff8e66" } })), h("b", {}, v + "%"), h("span", { class: "n" }, `${n}`)));
        }
        know.append(h("p", { class: "note" }, "50%+ shows the data department's numbers for a region. 90%+ shows exact attributes. Numbers on the right: players in the region."));
        // inbox
        const inbox = h("div", { class: "card sr-card sr-inbox" }, h("h4", {}, "Inbox"));
        g.inbox.slice(0, 30).forEach((m) => {
          const r = h("div", { class: "sr-msg " + m.t }, h("span", { class: "w" }, `WK${m.w}`), h("span", {}, m.text));
          if (m.id) { r.style.cursor = "pointer"; r.onclick = () => go("p", m.id); }
          inbox.append(r);
        });
        grid.append(board, scouts, know, inbox);
        APP.setCoach(() => ({ where: `Scout Room ${g.save} save, hub, week ${g.week}`, about: "FM-style recruitment game: assign scouts to regions or players, then sign reported players within budget.", state: { week: g.week, budget_left: +(d.budget - g.spent).toFixed(1), signed: g.signed.map((id) => S.byId.get(id)?.name), knowledge: g.k, shortlist: g.shortlist.length } }));
      }

      // ---------------------------------------------------------- Data hub (search)
      const filt = { pos: "all", age: 21, fee: 40, region: "all", known: false, sort: "p" };
      function search(body, g) {
        const ctr = h("div", { class: "ctrls sr-ctrls" });
        body.append(ctr);
        const out = h("div", { class: "sr-table" });
        body.append(out);
        ctr.append(
          K.seg({ label: "Position", options: [["all", "All"], ...Object.keys(POSN).map((k) => [k, k])], value: filt.pos, onChange: (v) => { filt.pos = v; paint(); } }),
          K.slider({ label: "Max age", min: 16, max: 21, step: 1, value: filt.age, onInput: (v) => { filt.age = v; paint(); } }),
          K.slider({ label: "Max fee €M", min: 0.5, max: 60, step: 0.5, value: filt.fee, onInput: (v) => { filt.fee = v; paint(); } }),
          K.select({ label: "Region", options: [["all", "All regions"], ...Object.entries(S.d.regions).map(([k, r]) => [k, r.name])], value: filt.region, onChange: (v) => { filt.region = v; paint(); } }),
          K.select({ label: "Sort", options: [["p", "Make-it chance"], ["gem", "Hidden gem"], ["q50", "Potential"], ["value", "Market value"], ["min1", "Playing time"], ["age", "Youngest"]], value: filt.sort, onChange: (v) => { filt.sort = v; paint(); } }),
          K.toggle({ label: "Scouted only", value: filt.known, onChange: (v) => { filt.known = v; paint(); } }));
        let limit = 60;
        function paint() {
          const L = S.rows.filter((o) => (filt.pos === "all" || o.pos === filt.pos) && Math.floor(o.age) <= filt.age && o.fee <= filt.fee && (filt.region === "all" || o.region === filt.region) && (!filt.known || g.reported[o.id]));
          const key = filt.sort, vis = (o) => modelVisible(o, g);
          const val = (o) => key === "p" ? (vis(o) ? o.p : -1) : key === "gem" ? (vis(o) ? o.gem : -9) : key === "q50" ? (vis(o) ? o.q50 : -1) : key === "value" ? o.value : key === "min1" ? seen(o, 0, g).v : -o.age;
          L.sort((a, b) => val(b) - val(a) || b.value - a.value);
          out.innerHTML = "";
          const head = h("div", { class: "sr-tr sr-th" }, ...["", "Player", "Age", "Pos", "Lg", "Fee", "Potential", "Make-it", "Gem", "PT", "EXP", "LVL"].map((t) => h("span", {}, t)));
          out.append(head);
          L.slice(0, limit).forEach((o) => {
            const v = vis(o), ps = scoutStars(o, g), rep = !!g.reported[o.id];
            const potEl = !v ? starsEl(0, 0, true) : rep ? starsEl(ps) : starsEl(starsOf(o.q10), starsOf(o.q90));
            const star = h("button", { type: "button", class: "sr-star" + (g.shortlist.includes(o.id) ? " on" : ""), title: "Shortlist", "aria-label": "Shortlist " + o.name }, g.shortlist.includes(o.id) ? "★" : "☆");
            star.onclick = (e) => { e.stopPropagation(); toggleShort(g, o); paint(); };
            const row = h("div", { class: "sr-tr" + (g.signed.includes(o.id) ? " signed" : "") }, star,
              h("span", { class: "sr-nm" }, h("b", {}, o.name), h("small", {}, `${o.club}${rep ? " · scouted" : ""}`)),
              h("span", { class: "mono" }, String(Math.floor(o.age))), h("span", { class: "mono" }, o.pos), h("span", { class: "mono" }, o.league),
              h("span", { class: "mono" }, eur(o.fee)), potEl,
              h("span", { class: "mono" + (v ? " lime" : "") }, v ? pct(o.p) : "?"),
              h("span", { class: "mono" + (v && o.gem > 0.15 ? " gold" : "") }, v ? (o.gem >= 0 ? "+" : "") + Math.round(o.gem * 100) : "?"),
              attrCell(seen(o, 0, g)), attrCell(seen(o, 1, g)), attrCell(seen(o, 2, g)));
            row.onclick = () => go("p", o.id);
            out.append(row);
          });
          if (L.length > limit) { const more = K.btn(`Show more (${L.length - limit} left)`, () => { limit += 60; paint(); }); out.append(h("div", { style: { padding: "10px" } }, more)); }
          if (!L.length) out.append(h("p", { class: "note", style: { padding: "12px" } }, "No players match. Loosen a filter."));
          APP.setCoach(() => ({ where: `Scout Room data hub (${g.save} save)`, about: "Player search with fog of war: unscouted regions show attribute ranges and hide model numbers.", state: { filters: { ...filt }, results: L.length, top: L.slice(0, 8).map((o) => ({ name: o.name, age: Math.floor(o.age), pos: o.pos, club: o.club, fee: o.fee, makeIt: vis(o) ? +o.p.toFixed(2) : null, gem: vis(o) ? +o.gem.toFixed(2) : null })) } }));
        }
        paint();
      }

      // ---------------------------------------------------------- Player profile
      function profile(body, g) {
        const o = S.byId.get(sel);
        if (!o) return search(body, g);
        const d = S.d, v = modelVisible(o, g), rep = g.reported[o.id], k = knowOf(o, g);
        const grid = h("div", { class: "sr-prof" });
        body.append(grid);
        // header card
        const ps = scoutStars(o, g);
        const head = h("div", { class: "card sr-card sr-ph" },
          h("div", { class: "sr-pn" }, h("span", { class: "tag" }, POSN[o.pos] || o.pos), h("h2", {}, o.name),
            h("p", { class: "note" }, `${Math.floor(o.age)} · ${o.nat || "–"} · ${o.foot || "–"} foot · ${o.height ? o.height + " cm" : "height n/a"}`),
            h("p", {}, h("b", {}, o.club), ` · ${d.leagues[o.league]?.name || o.league}`)),
          h("div", { class: "sr-pst" },
            h("div", {}, h("span", { class: "cl" }, "Current"), starsEl(starsOf(o.value))),
            h("div", {}, h("span", { class: "cl" }, rep ? "Potential (scout)" : "Potential (range)"), !v ? starsEl(0, 0, true) : rep ? starsEl(ps) : starsEl(starsOf(o.q10), starsOf(o.q90)))),
          h("div", { class: "stats" },
            h("div", { class: "stat" }, h("b", {}, eur(o.value)), h("span", {}, "market value")),
            h("div", { class: "stat" }, h("b", {}, eur(o.fee)), h("span", {}, "asking price")),
            h("div", { class: "stat" }, h("b", { style: { color: v ? LIME : INK3 } }, v ? pct(o.p) : "?"), h("span", {}, "make-it chance")),
            h("div", { class: "stat" }, h("b", { style: { color: v ? (o.gem > 0.15 ? GOLD : CHALK) : INK3 } }, v ? (o.gem >= 0 ? "+" : "") + Math.round(o.gem * 100) : "?"), h("span", {}, "gem: points above price")),
            h("div", { class: "stat" }, h("b", { class: "xs" }, v ? `${eur(o.q10)}–${eur(o.q90)}` : "?"), h("span", {}, "peak value, 80% range"))),
          h("div", { class: "tbtns" },
            K.btn(g.shortlist.includes(o.id) ? "★ Shortlisted" : "☆ Shortlist", () => { toggleShort(g, o); show(`p-${o.id}`); }),
            !rep ? K.btn("Send a scout", () => { sendReport(g, o); show(`p-${o.id}`); }, "go") : null,
            rep && !g.signed.includes(o.id) ? K.btn(`Sign for ${eur(o.fee)}`, () => { sign(g, o); show(`p-${o.id}`); }, "go") : null,
            g.signed.includes(o.id) ? h("span", { class: "tag gold" }, "Signed") : null,
            rep ? K.btn("Written report (Claude)", () => writeReport(o, g, repBox)) : null),
          h("p", { class: "note" }, rep ? `Scouted in week ${rep.w}: everything exact.` : `Knowledge of ${d.regions[o.region].name}: ${k}%. ${v ? "" : "Below 50%: the data department's numbers stay hidden. "}Ranges narrow as you scout.`));
        const repBox = h("div", { class: "sr-rep" });
        head.append(repBox);
        // attributes
        const at = h("div", { class: "card sr-card" }, h("h4", {}, "Data attributes · 1–20"));
        for (const [gname, idx] of GROUPS) {
          at.append(h("div", { class: "sr-ag" }, gname));
          for (const i of idx) { const s = seen(o, i, g); at.append(h("div", { class: "sr-ar" }, h("span", {}, d.attrs[i]), h("span", { class: "bt" }, h("i", { style: { width: (s.v / 20) * 100 + "%", background: s.exact ? attrCol(s.v) : "rgba(238,244,234,.25)" } })), attrCell(s))); }
        }
        const pros = [], cons = [];
        o.attrs.forEach((a, i) => { const s = seen(o, i, g); if (s.exact && a >= 16) pros.push(d.attrs[i]); if (s.exact && a <= 5) cons.push(d.attrs[i]); });
        if (pros.length || cons.length) at.append(h("div", { class: "sr-pc" }, ...pros.slice(0, 4).map((t) => h("span", { class: "pl lime" }, "+ " + t)), ...cons.slice(0, 4).map((t) => h("span", { class: "pl warn" }, "– " + t))));
        // charts: value history + age curve
        const ch = h("div", { class: "card sr-card sr-chart" }, h("h4", {}, "Market value so far · and the age curve"));
        const box = h("div", { class: "sr-cbox" });
        ch.append(box, h("p", { class: "credit" }, `Lime: ${o.name}'s value to ${d.window.slice(0, 4)}. Grey: median ${POSN[o.pos] || o.pos} by age (2014–2025).`));
        const cm = K.mount(box, (W, H) => valueChart(W, H, o, d));
        destroyFns.push(() => cm.ro.disconnect());
        // minutes and output
        const mins = h("div", { class: "card sr-card" }, h("h4", {}, `Last season · ${d.season}`),
          h("div", { class: "stats" },
            h("div", { class: "stat" }, h("b", {}, o.min1.toLocaleString()), h("span", {}, "league minutes")),
            h("div", { class: "stat" }, h("b", {}, String(o.apps)), h("span", {}, "league games")),
            h("div", { class: "stat" }, h("b", {}, `${o.g} · ${o.a}`), h("span", {}, "goals · assists")),
            h("div", { class: "stat" }, h("b", {}, o.eur1.toLocaleString()), h("span", {}, "European minutes")),
            h("div", { class: "stat" }, h("b", {}, o.min2.toLocaleString()), h("span", {}, "minutes the season before")),
            h("div", { class: "stat" }, h("b", {}, o.debut ? o.debut.toFixed(1) : "–"), h("span", {}, "age at league debut"))));
        // similar players
        const simC = h("div", { class: "card sr-card" }, h("h4", {}, `Similar profiles · ${POSN[o.pos] || o.pos}s`));
        similar(o).forEach(({ x, s }) => { const r = h("div", { class: "sr-sim" }, h("span", {}, h("b", {}, x.name), h("small", {}, ` ${Math.floor(x.age)} · ${x.club}`)), h("span", { class: "mono" }, eur(x.fee)), h("span", { class: "mono lime" }, s.toFixed(2))); r.onclick = () => go("p", x.id); simC.append(r); });
        simC.append(h("p", { class: "note" }, "Cosine similarity on the 11 attributes, within the position. Same shape, not the same level."));
        grid.append(head, at, ch, mins, simC);
        APP.setCoach(() => ({ where: `Scout Room player profile: ${o.name}`, about: "Player profile with FM-style data attributes, stars and the talent model.", state: { player: o.name, age: o.age, pos: o.pos, club: o.club, league: d.leagues[o.league]?.name, value: o.value, fee: o.fee, scouted: !!rep, knowledge: k, attributes: Object.fromEntries(d.attrs.map((a, i) => [a, seen(o, i, g).exact ? o.attrs[i] : `${seen(o, i, g).lo}-${seen(o, i, g).hi}`])), makeIt: v ? o.p : null, priceImplies: v ? o.p_mkt : null, peakRange: v ? [o.q10, o.q90] : null, lastSeason: { minutes: o.min1, goals: o.g, assists: o.a, europeMinutes: o.eur1 } } }));
      }
      function similar(o) {
        const pool = S.rows.filter((x) => x.pos === o.pos && x.id !== o.id);
        const nrm = (v) => Math.hypot(...v);
        const c = (a, b) => a.reduce((s, x, i) => s + (x - 10.5) * (b[i] - 10.5), 0) / (nrm(a.map((x) => x - 10.5)) * nrm(b.map((x) => x - 10.5)) || 1);
        return pool.map((x) => ({ x, s: c(o.attrs, x.attrs) })).sort((a, b) => b.s - a.s).slice(0, 6);
      }
      function valueChart(W, H, o, d) {
        const m = { l: 46, r: 14, t: 16, b: 30 };
        const curve = d.curves[o.pos] || [];
        const ageAt = (ym) => o.age - (+d.window.slice(0, 4) - Math.floor(ym / 100) - ((ym % 100) >= 7 ? 0 : 0.5));
        const pts = (o.vh || []).map(([ym, v]) => [ageAt(ym), v]);
        const ymax = Math.max(1, ...pts.map((p) => p[1]), ...curve.filter((c) => c[0] <= 24).map((c) => c[1])) * 1.15;
        const xs = K.scale(15, 25, m.l, W - m.r), ys = K.scale(0, ymax, H - m.b, m.t);
        let g = K.axes(W, H, m, xs, ys, { xl: "age", yf: (v) => eur(v), xt: [16, 18, 20, 22, 24] });
        const cp = curve.filter((c) => c[0] <= 25).map((c) => `${xs(c[0])},${ys(c[1])}`).join(" ");
        if (cp) g += `<polyline points="${cp}" fill="none" stroke="rgba(238,244,234,.4)" stroke-width="2" stroke-dasharray="5 4"/>`;
        if (pts.length) g += `<polyline points="${pts.map((p) => `${xs(p[0])},${ys(p[1])}`).join(" ")}" fill="none" stroke="${LIME}" stroke-width="3"/>` + pts.map((p) => `<circle cx="${xs(p[0])}" cy="${ys(p[1])}" r="3.5" fill="${LIME}"/>`).join("");
        const [nx, ny] = [xs(o.age), ys(o.value)];
        g += `<circle cx="${nx}" cy="${ny}" r="6" fill="${GOLD}" stroke="#06110b" stroke-width="2"/>`;
        return svg(W, H, g);
      }
      async function writeReport(o, g, box) {
        box.innerHTML = '<p class="note">Writing the report…</p>';
        try {
          const sample = window.claude && window.claude.use ? await window.claude.use("sample") : null;
          if (!sample) { box.innerHTML = '<p class="note">Written reports use Claude, so they work when this page is open inside Claude.</p>'; return; }
          const d = S.d;
          const brief = { player: o.name, age: +o.age.toFixed(1), position: POSN[o.pos], club: o.club, league: d.leagues[o.league]?.name, as_of: d.window, market_value_m: o.value,
            attributes_1_to_20: Object.fromEntries(d.attrs.map((a, i) => [a, o.attrs[i]])), last_season: { league_minutes: o.min1, games: o.apps, goals: o.g, assists: o.a, european_minutes: o.eur1, minutes_season_before: o.min2 },
            model: { chance_top5_regular_within_4_seasons: +o.p.toFixed(3), chance_implied_by_price: +o.p_mkt.toFixed(3), peak_value_m_p10_p50_p90: [o.q10, o.q50, o.q90] } };
          const { text } = await sample(`You are a professional football scout writing for a sporting director. Write a short scouting report (90-130 words, plain text, no headings) on the player below, as of ${d.window}. Use ONLY the facts in the JSON; do not invent clubs, matches, traits or numbers. Attributes are data-derived percentiles (1-20) within under-22s or the same position, not skill ratings: say so if relevant. End with one line: "Verdict:" and a recommendation (sign / monitor / pass) with the main reason.\n\n${JSON.stringify(brief)}`, { modelTier: "quick", cache: false });
          box.innerHTML = "";
          box.append(h("div", { class: "msg ai" }, text));
        } catch (e) { box.innerHTML = `<p class="note">${esc((e && e.text) || "Couldn't reach Claude just now.")}</p>`; }
      }

      // ---------------------------------------------------------- Shortlist
      function shortlist(body, g) {
        const d = S.d;
        const ctr = h("div", { class: "ctrls" }, K.btn("Export CSV", () => {
          const rows = [["name", "age", "position", "club", "league", "market_value_m", "fee_m", "scouted", "make_it", "price_implies", "peak_p10_m", "peak_p50_m", "peak_p90_m", ...d.attrs]];
          g.shortlist.map((id) => S.byId.get(id)).filter(Boolean).forEach((o) => { const v = modelVisible(o, g); rows.push([o.name, o.age, o.pos, o.club, o.league, o.value, o.fee, !!g.reported[o.id], v ? o.p : "", v ? o.p_mkt : "", v ? o.q10 : "", v ? o.q50 : "", v ? o.q90 : "", ...o.attrs.map((a, i) => (seen(o, i, g).exact ? a : ""))]); });
          const csv = rows.map((r) => r.map((x) => (typeof x === "string" && /[,"]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x)).join(",")).join("\n");
          (navigator.clipboard ? navigator.clipboard.writeText(csv) : Promise.reject()).then(() => APP.toast("Shortlist copied as CSV"), () => APP.toast("Copy blocked by the browser"));
        }), h("span", { class: "note" }, `${g.shortlist.length} players · ${g.signed.length}/5 signed · ${eur(d.budget - g.spent)} left`));
        body.append(ctr);
        const grid = h("div", { class: "sr-list" });
        body.append(grid);
        if (!g.shortlist.length) grid.append(h("p", { class: "note" }, "Star players in the data hub to shortlist them."));
        g.shortlist.map((id) => S.byId.get(id)).filter(Boolean).forEach((o) => {
          const v = modelVisible(o, g), rep = g.reported[o.id], signed = g.signed.includes(o.id);
          const c = h("div", { class: "card sr-card sr-sl" + (signed ? " signed" : "") },
            h("div", { class: "sr-sl-h" }, h("b", {}, o.name), signed ? h("span", { class: "tag gold" }, "Signed") : rep ? h("span", { class: "tag" }, "Scouted") : h("span", { class: "tag grey" }, "Unscouted")),
            h("p", { class: "note" }, `${Math.floor(o.age)} · ${o.pos} · ${o.club}`),
            h("div", { class: "mpills" }, pill(eur(o.fee), "fee"), pill(v ? pct(o.p) : "?", "make-it"), pill(v ? (o.gem >= 0 ? "+" : "") + Math.round(o.gem * 100) : "?", "gem")),
            h("div", { class: "tbtns" }, K.btn("Profile", () => go("p", o.id)), !rep ? K.btn("Send a scout", () => { sendReport(g, o); show("shortlist"); }) : null, rep && !signed ? K.btn(`Sign ${eur(o.fee)}`, () => { sign(g, o); show("shortlist"); }, "go") : null, !signed ? K.btn("Remove", () => { toggleShort(g, o); show("shortlist"); }) : null));
          grid.append(c);
        });
        APP.setCoach(() => ({ where: `Scout Room shortlist (${g.save} save)`, about: "Shortlist and signings.", state: { shortlist: g.shortlist.map((id) => S.byId.get(id)?.name), signed: g.signed.map((id) => S.byId.get(id)?.name), left: d.budget - g.spent } }));
      }

      // ---------------------------------------------------------- Model room
      function model(body, g) {
        const d = S.d, M = d.model;
        const grid = h("div", { class: "sr-model" });
        body.append(grid);
        const a = h("div", { class: "card sr-card" }, h("h4", {}, "The data department's model"),
          h("p", { class: "def", html: `Predicts <mark>${esc(M.target)}</mark>. Gradient-boosted trees on 20 features, trained on ${esc(M.trained_on)} (${(M.n_train || 0).toLocaleString()} player-windows).` }));
        if (M.auc_val_2017 != null) a.append(h("div", { class: "stats" },
          h("div", { class: "stat" }, h("b", {}, M.auc_test_2021.toFixed(3)), h("span", {}, "AUC on the real 2021 class (never seen)")),
          h("div", { class: "stat" }, h("b", {}, M.auc_value_only_2021.toFixed(3)), h("span", {}, "market value alone")),
          h("div", { class: "stat" }, h("b", {}, M.auc_minutes_only_2021.toFixed(3)), h("span", {}, "minutes alone")),
          h("div", { class: "stat" }, h("b", {}, pct(M.made_it_rate_2021)), h("span", {}, "of the 2021 class made it"))));
        else a.append(h("div", { class: "stats" }, h("div", { class: "stat" }, h("b", {}, M.auc_test_2021.toFixed(3)), h("span", {}, "AUC when this setup was tested on the 2021 class")), h("div", { class: "stat" }, h("b", {}, pct(M.base_rate)), h("span", {}, "base rate in training"))));
        a.append(h("div", { class: "co why" }, h("i", {}, "✓"), h("span", {}, "The market already prices most potential. The edge is inside a price band.")), h("div", { class: "co warn" }, h("i", {}, "!"), h("span", {}, "Pathway data (minutes, level, value), not skill: a scout still has to watch the player.")));
        const bandsC = h("div", { class: "card sr-card" }, h("h4", {}, "Inside each price band: model v price"));
        const bb = h("div", { class: "sr-cbox" });
        bandsC.append(bb);
        if (M.bands_2021) { const bm = K.mount(bb, (W, H) => bandChart(W, H, M.bands_2021)); destroyFns.push(() => bm.ro.disconnect()); }
        else bb.append(h("p", { class: "note" }, "Price-band results are in the 2021 save, where the outcomes are known."));
        const imp = h("div", { class: "card sr-card" }, h("h4", {}, "What the model leans on"));
        const ib = h("div");
        imp.append(ib);
        const NAMES = { lv_now: "market value", lv_max: "highest value so far", exp: "experience capital", min1: "minutes last season", top5min1: "top-five minutes", age: "age", lvl: "league level", club_str: "club strength", growth: "value momentum", min2: "minutes season before", eur1: "European minutes", n_val: "valuation history", debut_age: "debut age", height: "height", g90: "goals per 90", a90: "assists per 90", c90: "cards per 90", cup1: "cup minutes", min_per_app: "minutes per game", position: "position", left: "left foot" };
        K.bars(ib, M.importance.map(([k, v], i) => ({ label: NAMES[k] || k, value: v, hi: i === 0 })), { fmt: (v) => Math.round(v * 100) + "%" });
        const ac = h("div", { class: "card sr-card" }, h("h4", {}, "Age curves · median value by age"));
        let pos = "W";
        const ab = h("div", { class: "sr-cbox" });
        ac.append(K.seg({ options: Object.keys(POSN).map((k) => [k, k]), value: pos, onChange: (v) => { pos = v; am.redraw(); } }), ab);
        const am = K.mount(ab, (W, H) => ageChart(W, H, d.curves[pos] || []));
        destroyFns.push(() => am.ro.disconnect());
        grid.append(a, bandsC, imp, ac);
        APP.setCoach(() => ({ where: "Scout Room model room", about: "How the talent model was trained and tested; price bands; age curves.", state: { model: M } }));
      }
      function bandChart(W, H, B) {
        const m = { l: 46, r: 14, t: 26, b: 44 }, n = B.length, bw = (W - m.l - m.r) / n;
        const ys = K.scale(0.4, 0.9, H - m.b, m.t);
        let g = K.axes(W, H, m, K.scale(0, n, m.l, W - m.r), ys, { yl: "AUC", yt: [0.4, 0.5, 0.6, 0.7, 0.8, 0.9], xt: [] });
        g += `<line x1="${m.l}" x2="${W - m.r}" y1="${ys(0.5)}" y2="${ys(0.5)}" stroke="${CORAL}" stroke-dasharray="4 4"/>`;
        B.forEach(([lo, hi, nn, rate, am, av], i) => {
          const x = m.l + i * bw, w = Math.min(28, bw / 3);
          g += `<rect x="${x + bw / 2 - w - 2}" y="${ys(Math.max(0.4, av))}" width="${w}" height="${ys(0.4) - ys(Math.max(0.4, av))}" rx="3" fill="rgba(238,244,234,.35)"/><rect x="${x + bw / 2 + 2}" y="${ys(am)}" width="${w}" height="${ys(0.4) - ys(am)}" rx="3" fill="${LIME}"/>`;
          g += `<text x="${x + bw / 2}" y="${H - m.b + 15}" text-anchor="middle" fill="${INK2}" font-size="10.5" font-family="JetBrains Mono">${eur(lo)}–${eur(hi)}</text><text x="${x + bw / 2}" y="${H - m.b + 29}" text-anchor="middle" fill="${INK3}" font-size="10">${Math.round(rate * 100)}% made it</text>`;
        });
        g += `<text x="${W - m.r}" y="${m.t - 10}" text-anchor="end" fill="${INK2}" font-size="11">grey = price alone · lime = model · dashed = coin flip</text>`;
        return svg(W, H, g);
      }
      function ageChart(W, H, C) {
        const m = { l: 50, r: 46, t: 30, b: 30 };
        const xs = K.scale(16, 34, m.l, W - m.r), ymax = Math.max(0.5, ...C.map((c) => c[1])) * 1.1, ys = K.scale(0, ymax, H - m.b, m.t), ym = K.scale(0, 3000, H - m.b, m.t);
        let g = K.axes(W, H, m, xs, ys, { xl: "age", yf: (v) => eur(v), xt: [16, 20, 24, 28, 32] });
        g += `<polyline points="${C.map((c) => `${xs(c[0])},${ym(c[2])}`).join(" ")}" fill="none" stroke="${BLUE}" stroke-width="2" stroke-dasharray="5 4"/>`;
        g += `<polyline points="${C.map((c) => `${xs(c[0])},${ys(c[1])}`).join(" ")}" fill="none" stroke="${LIME}" stroke-width="3"/>`;
        const peak = C.reduce((a, c) => (c[1] > a[1] ? c : a), C[0] || [0, 0]);
        if (C.length) g += `<circle cx="${xs(peak[0])}" cy="${ys(peak[1])}" r="5" fill="${GOLD}"/><text x="${xs(peak[0])}" y="${ys(peak[1]) - 10}" text-anchor="middle" class="lbl">peak value at ${peak[0]}</text>`;
        g += `<text x="${W - m.r + 6}" y="${ym(3000) + 4}" fill="${BLUE}" font-size="10">3,000′</text><text x="${W - m.r}" y="12" text-anchor="end" fill="${INK2}" font-size="10.5">lime: median value · blue dashed: median league minutes</text>`;
        return svg(W, H, g);
      }

      // ---------------------------------------------------------- Pro tools
      function pros(body) {
        const P = [
          ["Hudl Wyscout", "video + events", ["advanced search", "shadow teams", "report templates"], "Data hub filters, shortlist"],
          ["Hudl StatsBomb", "events + freeze frames", ["radar templates", "similar players", "radar → clips"], "Attribute panel, similar profiles"],
          ["TransferLab", "Analytics FC × LCP", ["Age Curve 2.0", "ClubStrength+", "Emerge (youth)"], "Age curves, league level"],
          ["SciSports", "ratings & value", ["SciSkill Potential", "transfer value", "tree models"], "Potential as a range"],
          ["smarterscout", "60+ leagues", ["benchmark league", "young-prospect flags", "duel ratings"], "Make-it target: reach a top league"],
          ["SkillCorner", "broadcast tracking", ["physical benchmarks", "Data On Demand", "youth matches"], "Missing here: no open physical data"],
          ["TransferRoom", "marketplace", ["availability", "club needs", "xTV"], "Asking price, budget"],
          ["CIES Observatory", "research", ["experience capital", "value model", "U20 rankings"], "Experience capital attribute"],
          ["Driblab", "110+ youth comps", ["league ELO", "0–100 score", "alerts"], "Colour-banded attributes"],
          ["Football Manager 26", "the game", ["CA/PA hidden", "scout JPA/JPP", "region knowledge"], "Fog of war, stars, scouts"],
        ];
        const grid = h("div", { class: "sr-pros" });
        body.append(h("p", { class: "def sr-intro", html: "What the paid tools and the game do, and <mark>which part the Scout Room borrows</mark>. Full write-up with sources: docs/05-scouting-and-talent-prediction.md." }), grid);
        P.forEach(([n, t, f, us]) => grid.append(h("div", { class: "card sr-card sr-pro" }, h("div", { class: "sr-sl-h" }, h("b", {}, n), h("span", { class: "tag" }, t)), h("div", { class: "mpills" }, ...f.map((x) => h("span", { class: "pl" }, x))), h("p", { class: "note" }, "→ " + us))));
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
        // best five within the budget for a given score: 0/1 knapsack with a player-count dimension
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
        const modelPicks = best5((o) => o.p), marketPicks = best5((o) => o.value), gemPicks = best5((o) => o.gem);
        // random recruitment teams under the same rules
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
            h("div", { class: "stat" }, h("b", {}, `${you.made}/${mine.length}`), h("span", {}, "became top-five regulars"))));
        const cmp = h("div", { class: "card sr-card" }, h("h4", {}, "Against the other approaches · same €40M, five players"));
        const line = (name, L, cls) => { const s = sq(L); return h("div", { class: "sr-cmp " + (cls || "") }, h("b", {}, name), h("span", { class: "mono" }, `${eur(s.fee)} → ${eur(s.now)}`), h("span", { class: "mono" }, `${s.made}/${L.length} made it`), h("small", {}, L.map((o) => o.name.split(" ").slice(-1)[0]).join(", "))); };
        cmp.append(line("You", mine, "you"), line("Data dept: most likely to make it", modelPicks), line("Hidden gems: model above price", gemPicks), line("The market: most value for the money", marketPicks));
        const hist = h("div", { class: "sr-cbox sm" });
        cmp.append(h("h4", { style: { marginTop: "12px" } }, "Value created by 2,000 random recruitment teams"), hist);
        const hm = K.mount(hist, (W, H) => histChart(W, H, R, mine.length ? gain : null));
        destroyFns.push(() => hm.ro.disconnect());
        const cards = h("div", { class: "sr-list" });
        mine.forEach((o) => {
          const x = oc(o);
          const t5 = (x.t5 || []).map((m, i) => `<i style="height:${Math.min(100, (m / 3420) * 100)}%" title="${(d.seasons_after || [])[i]}: ${m}′"></i>`).join("");
          cards.append(h("div", { class: "card sr-card sr-out" + (x.made ? " made" : "") },
            h("div", { class: "sr-sl-h" }, h("b", {}, o.name), h("span", { class: "tag" + (x.made ? "" : " grey") }, x.made ? "Made it" : "Didn't")),
            h("p", { class: "note" }, `${eur(o.fee)} from ${o.club} → now ${x.clubEnd || "–"}`),
            h("div", { class: "stats" }, h("div", { class: "stat" }, h("b", {}, eur(x.vEnd)), h("span", {}, "value now")), h("div", { class: "stat" }, h("b", {}, eur(x.peak)), h("span", {}, "peak since 2021"))),
            h("div", { class: "sr-t5", html: t5 }), h("small", { class: "note" }, `top-five-league minutes, ${(d.seasons_after || [2021])[0]}/${String((d.seasons_after || [2021])[0] + 1).slice(2)} on`),
            h("div", { class: "mpills" }, ...(x.moves || []).slice(0, 4).map(([dt, c, f]) => h("span", { class: "pl" }, h("b", {}, dt.slice(0, 4)), `${c}${f ? " · " + eur(f) : ""}`)))));
        });
        if (!mine.length) cards.append(h("p", { class: "note" }, "No signings this time. Start the save again and sign up to five reported players."));
        body.append(h("div", { class: "sr-rvw" }, top, cmp), h("h4", { class: "sr-h4" }, "Your signings, five years on"), cards, h("p", { class: "credit sr-credit" }, `Outcomes to ${d.data_end}. Data: transfermarkt-datasets (CC0), compiled from Transfermarkt.`));
        APP.setCoach(() => ({ where: "Scout Room fast-forward results (2021 save)", about: "Real outcomes of the user's 2021 signings compared with the model, the market and random picks.", state: { grade, beatRandomShare: +beat.toFixed(2), you: { ...you, players: mine.map((o) => ({ name: o.name, fee: o.fee, valueNow: oc(o).vEnd, madeIt: !!oc(o).made })) }, model: sq(modelPicks), gems: sq(gemPicks), market: sq(marketPicks) } }));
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
