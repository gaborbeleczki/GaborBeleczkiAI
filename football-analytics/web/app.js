/* Matchday Lab · app core: modes, navigation, progress, training engine, coach. */
(function () {
  const { h, esc } = K;
  const LEVELS = window.LEVELS;
  const $ = (id) => document.getElementById(id);
  const DATA = (window.DATA = {});
  const loading = {};
  // one file, retried: phone viewers sometimes drop a request
  const getJSON = async (file, tries = 3) => {
    for (let i = 1; ; i++) {
      try {
        const r = await fetch(`data/${file}.json`);
        if (!r.ok) throw new Error(`${file}.json: HTTP ${r.status}`);
        return JSON.parse(await r.text());
      } catch (e) {
        if (i >= tries) throw e;
        await new Promise((ok) => setTimeout(ok, 400 * i));
      }
    }
  };
  // big tables come as a head file plus parts (name-0, name-1, ...) that are stitched back together
  const loadOne = async (name) => {
    const d = await getJSON(name);
    if (d.parts) {
      const parts = await Promise.all(Array.from({ length: d.parts }, (_, i) => getJSON(`${name}-${i}`)));
      d.players = [].concat(...parts);
      if (d.n_players && d.players.length !== d.n_players) throw new Error(`${name}: ${d.players.length} of ${d.n_players} players loaded`);
    }
    return (DATA[name] = d);
  };
  const load = (name) => (loading[name] ||= loadOne(name).catch((e) => { delete loading[name]; throw e; }));

  const st = { mode: "home", li: 0, si: 0, done: {}, skills: null, tab: "learn", chats: {} };
  let cleanups = [], codeSrc = "", ctxObj = {}, readItems = [];

  // ------------------------------------------------------------------ progress store
  const Store = {
    mode: "local", ref: null,
    loadLocal() {
      try { Object.assign(st.done, JSON.parse(localStorage.getItem("mdl-done") || "{}")); } catch (e) {}
      try { st.skills = JSON.parse(localStorage.getItem("mdl-skills") || "null"); } catch (e) {}
      try { st.scout = JSON.parse(localStorage.getItem("mdl-scout") || "null"); } catch (e) {}
      this.migrate();
    },
    // Workshops were inserted before each quiz: move quiz answers saved at the old step index.
    migrate() {
      LEVELS.forEach((L, li) => {
        const w = L.steps.findIndex((s) => s.workshop), q = L.steps.findIndex((s) => s.id === "quiz");
        if (w < 0 || q !== w + 1) return;
        for (const k of Object.keys(st.done)) {
          const m = k.match(new RegExp(`^l${li + 1}_s${w + 1}_(q\\d+)$`));
          if (m) { st.done[tid(li, q, m[1])] = true; delete st.done[k]; }
        }
      });
    },
    async init() {
      try {
        const c = window.claude;
        if (!c || !c.use) return;
        const [user, db] = await Promise.all([c.use("user"), c.use("db")]);
        if (!user || !db) return;
        const id = await user.id();
        if (!id) return;
        this.ref = db.doc("data/users/" + id + "/progress");
        const snap = await this.ref.get();
        if (snap.exists) {
          const d = snap.data() || {};
          Object.assign(st.done, d.done || {});
          if (d.skills && !st.skills) st.skills = d.skills;
          if (d.scout && !st.scout) st.scout = d.scout;
          this.migrate();
        }
        this.mode = "cloud";
        paintLed();
        if (st.mode === "train") paintChrome();
        if (current && current.refresh) current.refresh();
      } catch (e) { this.ref = null; this.mode = "local"; }
    },
    save: K.debounce(async function () {
      try { localStorage.setItem("mdl-done", JSON.stringify(st.done)); localStorage.setItem("mdl-skills", JSON.stringify(st.skills)); localStorage.setItem("mdl-scout", JSON.stringify(st.scout || null)); } catch (e) {}
      if (Store.ref) {
        try { await Store.ref.set({ done: { ...st.done }, skills: st.skills || null, scout: st.scout || null, last: `l${st.li + 1}-${st.si + 1}`, v: 2 }); }
        catch (e) { Store.ref = null; Store.mode = "local"; }
      }
    }, 900),
  };

  const tid = (li, si, t) => `l${li + 1}_s${si + 1}_${t}`;
  const stepTasks = (li, si) => LEVELS[li].steps[si].tasks || [];
  const stepDone = (li, si) => { const t = stepTasks(li, si); return t.length > 0 && t.every((x) => st.done[tid(li, si, x.id)]); };
  const levelFrac = (li) => {
    let a = 0, b = 0;
    LEVELS[li].steps.forEach((s, si) => (s.tasks || []).forEach((t) => { b++; if (st.done[tid(li, si, t.id)]) a++; }));
    return b ? a / b : 0;
  };
  const totals = () => {
    let a = 0, b = 0;
    LEVELS.forEach((L, li) => L.steps.forEach((s, si) => (s.tasks || []).forEach((t) => { b++; if (st.done[tid(li, si, t.id)]) a++; })));
    return [a, b];
  };
  const resumePoint = () => {
    for (let li = 0; li < LEVELS.length; li++) for (let si = 0; si < LEVELS[li].steps.length; si++) if (!stepDone(li, si)) return [li, si];
    return [0, 0];
  };

  function toast(msg) {
    const t = $("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove("show"), 1600);
  }
  function paintLed() {
    const [a, b] = totals();
    $("led").innerHTML = `Moves <b>${a}</b>/${b}` + (Store.mode === "cloud" ? " · synced" : "");
  }

  // ------------------------------------------------------------------ public API for mode modules
  let coachCtxFn = () => ({ where: "Home page", about: "", state: {} });
  const APP = (window.APP = {
    DATA, load, st, LEVELS, toast, totals, levelFrac, stepDone, resumePoint,
    mark(key) { if (st.done[key]) return false; st.done[key] = true; Store.save(); paintLed(); return true; },
    isMarked: (key) => !!st.done[key],
    saveSkills(s) { st.skills = s; Store.save(); },
    saveScout(s) { st.scout = s; Store.save(); },
    nav(hash) { if (location.hash !== "#" + hash) location.hash = hash; else route(); },
    setCoach(fn) { coachCtxFn = fn; },
    openCoach() { openDrawer(); },
  });

  // ------------------------------------------------------------------ modes
  const MODES = [["home", "Home", "⌂"], ["train", "Training", "⚑"], ["demo", "Highlights", "▶"], ["learn", "Playbook", "✎"], ["scout", "Scouting", "◎"]];
  function paintModes() {
    const n = $("modes");
    n.innerHTML = "";
    for (const [k, t, ic] of MODES) {
      const b = h("button", { type: "button", class: "mode" + (st.mode === k ? " on" : ""), "aria-current": st.mode === k ? "page" : null },
        h("span", { class: "mi", "aria-hidden": "true" }, ic), h("span", { class: "ml" }, t));
      b.onclick = () => APP.nav(k === "train" ? `l${st.li + 1}-${st.si + 1}` : k);
      n.append(b);
    }
  }
  let current = null, currentMode = null;
  function showMode(mode, sub) {
    if (currentMode !== mode) {
      if (current && current.destroy) { try { current.destroy(); } catch (e) {} }
      current = null;
      if (currentMode === "train") { cleanups.forEach((f) => { try { f(); } catch (e) {} }); cleanups = []; }
      closeDrawer();
    }
    st.mode = mode;
    for (const [k, id] of [["home", "vHome"], ["train", "vTrain"], ["demo", "vDemo"], ["learn", "vLearn"], ["scout", "vScout"]]) $(id).hidden = k !== mode;
    paintModes();
    if (mode === "train") { currentMode = mode; return; }
    const mod = { home: window.HOME, demo: window.DEMO, learn: window.LEARN, scout: window.SCOUT }[mode];
    const box = $({ home: "vHome", demo: "vDemo", learn: "vLearn", scout: "vScout" }[mode]);
    try {
      if (!mod) throw new Error("this part of the app didn't load; reload the page");
      if (currentMode === mode && current && current.update) current.update(sub);
      else current = mod.mount(box, APP, sub);
    } catch (e) {
      console.error(e); current = null;
      box.innerHTML = "";
      box.append(K.h("div", { class: "subhead" }, K.h("p", { class: "note" }, "Something went wrong opening this view: " + ((e && e.message) || e))));
    }
    currentMode = mode;
  }

  // ------------------------------------------------------------------ training chrome
  function paintChrome() {
    const lv = $("levels");
    lv.innerHTML = "";
    LEVELS.forEach((L, i) => {
      const b = h("button", { class: "lv" + (i === st.li ? " on" : ""), type: "button", "aria-current": i === st.li ? "true" : null, title: L.name },
        h("span", { class: "num" }, String(i + 1)),
        h("span", { class: "nm" }, L.short, h("small", {}, L.tag)),
        h("span", { class: "prog", style: { width: levelFrac(i) * 100 + "%" } }));
      b.onclick = () => go(i, 0);
      lv.append(b);
    });
    paintLed();
    const tr = $("track");
    tr.innerHTML = "";
    LEVELS[st.li].steps.forEach((s, i) => {
      const done = stepDone(st.li, i);
      const b = h("button", { class: "st" + (i === st.si ? " on" : "") + (done ? " done" : ""), type: "button", title: s.title, "aria-current": i === st.si ? "step" : null },
        h("span", { class: "mn" }, (done ? "✓ " : "") + (i + 1) + (s.workshop ? " ⚒" : "")), h("span", { class: "tt" }, s.title));
      b.onclick = () => go(st.li, i);
      tr.append(b);
    });
    $("prev").disabled = st.li === 0 && st.si === 0;
    const last = st.li === LEVELS.length - 1 && st.si === LEVELS[st.li].steps.length - 1;
    $("next").textContent = st.si === LEVELS[st.li].steps.length - 1 ? (last ? "Full time" : "Next level →") : "Next →";
    $("next").disabled = last;
    paintFlow();
  }

  function paintFlow() {
    const L = LEVELS[st.li], S = L.steps[st.si];
    const f = $("flow");
    f.innerHTML = "";
    f.append(h("span", { class: "fl" }, "Data flow"));
    L.flow.forEach((n, i) => {
      if (i) f.append(h("span", { class: "pass" + (i <= S.flow ? " past" : "") }));
      f.append(h("span", { class: "node" + (i < S.flow ? " past" : i === S.flow ? " now" : "") }, h("i"), n));
    });
  }

  function paintPanel() {
    const L = LEVELS[st.li], S = L.steps[st.si];
    const tabs = $("tabs");
    tabs.innerHTML = "";
    const tasks = S.tasks || [];
    const open = tasks.filter((t) => !st.done[tid(st.li, st.si, t.id)]).length;
    for (const [k, t] of [["learn", "Drill"], ["code", "Code"], ["coach", "Coach"]]) {
      const b = h("button", { type: "button", role: "tab", class: st.tab === k ? "on" : "", "aria-selected": String(st.tab === k) }, t,
        k === "learn" && open ? h("span", { class: "dot", title: open + " moves to do" }) : null);
      b.onclick = () => { st.tab = k; paintPanel(); };
      tabs.append(b);
    }
    const body = $("pbody");
    body.innerHTML = "";
    $("askbar").hidden = st.tab !== "coach";
    if (st.tab === "learn") {
      body.append(h("div", { class: "tkick" }, h("span", { class: "tag" }, `Level ${st.li + 1}`), h("span", { class: "cnt" }, `${st.si + 1} / ${L.steps.length}`), S.workshop ? h("span", { class: "tag gold" }, "Build it") : null));
      body.append(h("h2", {}, S.title));
      body.append(h("div", { class: "brief", html: S.brief }));
      if (tasks.length) {
        const mv = h("div", { class: "moves" }, h("h3", {}, "Your moves"));
        let firstOpen = true;
        tasks.forEach((t) => {
          const ok = !!st.done[tid(st.li, st.si, t.id)];
          const cls = "mv" + (ok ? " ok" : firstOpen ? " next" : "");
          if (!ok) firstOpen = false;
          mv.append(h("div", { class: cls }, h("span", { class: "ck" }, ok ? "✓" : ""), h("span", { html: t.t })));
        });
        body.append(mv);
      }
      if (S.tip) body.append(h("div", { class: "tip", html: S.tip }));
    } else if (st.tab === "code") {
      body.append(h("div", { class: "codehead" }, h("span", {}, S.codeTitle || "Python · footlab"), h("span", { class: "live" }, S.liveCode ? "● updates as you play" : "")));
      body.append(h("pre", { class: "code", html: K.code(codeSrc || S.code || "") }));
      body.append(h("p", { class: "note", style: { marginTop: "10px" } }, "The code behind the stage. In the repo: src/footlab and lessons/."));
    } else {
      chatInto(body, $("askbar"), `t${st.li}-${st.si}`, trainCtx, `Coach here. Ask me anything about "${S.title}": the data, the method, or how clubs use it.`);
    }
  }
  function trainCtx() {
    const L = LEVELS[st.li], S = L.steps[st.si];
    const tmp = document.createElement("div");
    tmp.innerHTML = S.brief;
    return {
      where: `Training · Level ${st.li + 1} "${L.name}", step ${st.si + 1} "${S.title}"`,
      about: tmp.textContent.slice(0, 1500),
      moves: (S.tasks || []).map((t) => t.t.replace(/<[^>]+>/g, "")).join("; "),
      state: ctxObj, reads: readItems.map((r) => r.k + "=" + r.v).join(", "),
    };
  }

  // ------------------------------------------------------------------ coach (Claude via sample)
  let samplePromise = null;
  const getSample = () => (samplePromise ||= (window.claude && window.claude.use ? window.claude.use("sample") : Promise.resolve(null)).catch(() => null));
  let coachCtl = null, coachBlocked = false;

  function chatInto(body, bar, key, ctxFn, greeting) {
    const turns = (st.chats[key] ||= []);
    body.innerHTML = "";
    const chat = h("div", { class: "chat" });
    chat.append(h("div", { class: "msg ai" }, greeting));
    for (const t of turns) chat.append(h("div", { class: "msg " + (t.role === "user" ? "me" : "ai") }, t.content));
    const chips = h("div", { class: "chips" });
    for (const q of ["Explain it simply", "Why do clubs use this?", "Give me a harder drill", "What could go wrong?"]) {
      chips.append(h("button", { class: "chip", type: "button", onclick: () => ask(q) }, q));
    }
    body.append(chat, h("div", { style: { height: "10px" } }), chips);
    if (coachBlocked) body.append(h("p", { class: "note" }, "The coach isn't available in this view."));
    bar.innerHTML = "";
    const inp = h("input", { type: "text", placeholder: "Ask the coach…", "aria-label": "Ask the coach" });
    const send = h("button", { class: "btn go", type: "button" }, "Ask");
    send.onclick = () => { if (inp.value.trim()) { ask(inp.value.trim()); inp.value = ""; } };
    inp.onkeydown = (e) => { if (e.key === "Enter") send.onclick(); };
    bar.append(inp, send);
    body.scrollTop = body.scrollHeight;
    bar._inp = inp;

    async function ask(q) {
      turns.push({ role: "user", content: q });
      chat.append(h("div", { class: "msg me" }, q));
      const bubble = h("div", { class: "msg ai" }, "Thinking…");
      chat.append(bubble);
      body.scrollTop = body.scrollHeight;
      const sample = await getSample();
      if (!sample) {
        bubble.textContent = "The coach runs on Claude, so it works when this page is open inside Claude (claude.ai or the Claude app).";
        turns.pop();
        return;
      }
      const c = ctxFn();
      const rules = `You are a professional football data analyst and a warm, sharp coach inside "Matchday Lab", an interactive app that teaches football analytics on StatsBomb open data and Metrica tracking data. The learner is an experienced AI programme manager (strong in BI tools, stakeholder work and evaluation; newer to Python and football models) who wants to start a career in football analytics.
Where they are: ${c.where}
What this part covers: ${c.about || "(see where they are)"}
${c.moves ? "Their moves here: " + c.moves + "\n" : ""}Live state on screen (JSON): ${JSON.stringify(c.state || {}).slice(0, 2500)}
${c.reads ? "Readouts on screen: " + c.reads + "\n" : ""}Answer in plain text (no markdown headings or tables), under 140 words unless they ask for more. Refer to what is on their screen, use correct football and data terms, and end with one concrete thing to try next in the app.`;
      coachCtl = new AbortController();
      try {
        const { text } = await sample([{ role: "user", content: rules }, ...turns], {
          modelTier: "quick", cache: false, signal: coachCtl.signal,
          onText: ({ text }) => { bubble.textContent = text; body.scrollTop = body.scrollHeight; },
        });
        turns.push({ role: "assistant", content: text });
      } catch (e) {
        turns.pop();
        const code = e && e.code;
        if (["not_granted", "sampling_disabled", "not_declared", "capability_disabled"].includes(code)) {
          coachBlocked = true;
          bubble.textContent = "The coach needs permission to use Claude in this page. It stays off for this visit.";
        } else if (code === "rate_limited") bubble.textContent = "The coach needs a breather. Try again in a minute.";
        else if (code === "cancelled") bubble.textContent = e.text || "Stopped.";
        else bubble.textContent = (e && e.text) || "Couldn't reach the coach just now. Try again.";
      }
    }
  }

  function openDrawer() {
    const c = coachCtxFn();
    $("drawer").hidden = false;
    chatInto($("dbody"), $("dask"), "d:" + c.where, coachCtxFn, `Coach here. Ask me about anything on screen, or about getting into football analytics.`);
    setTimeout(() => $("dask")._inp && $("dask")._inp.focus(), 50);
  }
  function closeDrawer() { $("drawer").hidden = true; if (coachCtl) { coachCtl.abort(); coachCtl = null; } }
  $("drawerClose").onclick = closeDrawer;
  $("coachBtn").onclick = () => {
    if (st.mode === "train") { st.tab = "coach"; paintPanel(); setTimeout(() => $("askbar")._inp && $("askbar")._inp.focus(), 50); }
    else openDrawer();
  };
  $("homeBtn").onclick = () => APP.nav("home");

  // ------------------------------------------------------------------ training stage
  function paintReads() {
    const r = $("reads");
    r.innerHTML = "";
    for (const it of readItems) r.append(h("div", { class: "rd" + (it.c ? " " + it.c : "") }, h("span", {}, it.k), h("b", {}, it.v)));
  }

  function makeApi(L, S, body) {
    return {
      L, S, D: DATA, el: body, K, M,
      row: (...n) => { const r = h("div", { class: "ctrls" }, ...n); body.append(r); return r; },
      box: (cls = "viz") => { const b = h("div", { class: cls }); body.append(b); return b; },
      split: (cls = "split") => { const s = h("div", { class: cls }), a = h("div"), b = h("div"); s.append(a, b); body.append(s); return [a, b]; },
      done: (t) => {
        const k = tid(st.li, st.si, t);
        if (st.done[k]) return;
        if (st.mode !== "train" || L !== LEVELS[st.li] || S !== L.steps[st.si]) return;
        st.done[k] = true;
        Store.save();
        toast(stepDone(st.li, st.si) ? "Step complete ⚽" : "Move done ✓");
        paintChrome();
        if (st.tab === "learn") paintPanel();
      },
      isDone: (t) => !!st.done[tid(st.li, st.si, t)],
      code: (src) => { codeSrc = src; if (st.tab === "code") paintPanel(); },
      read: (items) => { readItems = items; paintReads(); },
      ctx: (o) => { ctxObj = o; },
      cleanup: (fn) => cleanups.push(fn),
      toast,
    };
  }

  function renderQuiz(api, S) {
    const wrap = api.box("viz quiz");
    S.quiz.forEach((q, qi) => {
      const card = h("div", { class: "q" }, h("h4", {}, `${qi + 1}. ${q.q}`));
      const opts = h("div", { class: "opts" });
      const why = h("div", { class: "why" });
      q.o.forEach((o, oi) => {
        const b = h("button", { type: "button" }, o);
        b.onclick = () => {
          [...opts.children].forEach((c) => c.classList.remove("right", "wrong"));
          if (oi === q.a) { b.classList.add("right"); why.textContent = "✓ " + q.why; api.done("q" + (qi + 1)); }
          else { b.classList.add("wrong"); why.textContent = "Not quite. Look again at the stage in the earlier steps, or ask the coach."; }
        };
        opts.append(b);
      });
      card.append(opts, why);
      wrap.append(card);
    });
    api.read([{ k: "Questions", v: String(S.quiz.length) }]);
  }

  let renderToken = 0;
  async function paintStage() {
    const L = LEVELS[st.li], S = L.steps[st.si];
    const my = ++renderToken;
    cleanups.forEach((f) => { try { f(); } catch (e) {} });
    cleanups = [];
    codeSrc = S.code || "";
    ctxObj = {};
    readItems = [];
    paintReads();
    $("stitle").innerHTML = `<span class="sn">${st.li + 1}.${st.si + 1}</span> ${esc(S.title)}`;
    const body = $("sbody");
    body.innerHTML = '<p class="note">Loading data…</p>';
    try { await Promise.all((L.data || []).concat(S.data || []).map(load)); } catch (e) { body.innerHTML = '<p class="err">Could not load data for this level.</p>'; return; }
    if (my !== renderToken) return;
    body.innerHTML = "";
    const api = makeApi(L, S, body);
    try {
      if (S.quiz) renderQuiz(api, S);
      else S.render(api);
    } catch (e) {
      console.error(e);
      body.append(h("p", { class: "err" }, "Something went wrong drawing this step: " + e.message));
    }
    if (st.tab === "code") paintPanel();
  }

  // ------------------------------------------------------------------ navigation
  function go(li, si) {
    li = K.clamp(li, 0, LEVELS.length - 1);
    si = K.clamp(si, 0, LEVELS[li].steps.length - 1);
    const hash = `#l${li + 1}-${si + 1}`;
    if (location.hash !== hash) { location.hash = hash; return; }
    enterStep(li, si);
  }
  function enterStep(li, si) {
    if (coachCtl) { coachCtl.abort(); coachCtl = null; }
    const changed = st.mode !== "train" || li !== st.li || si !== st.si;
    st.li = li; st.si = si;
    showMode("train");
    if (st.tab === "code") st.tab = "learn";
    paintChrome();
    paintPanel();
    if (changed || !$("sbody").childElementCount) paintStage();
  }
  function route() {
    const hs = (location.hash || "").slice(1);
    let m;
    if ((m = /^l(\d+)-(\d+)$/.exec(hs))) {
      const li = K.clamp(Number(m[1]) - 1, 0, LEVELS.length - 1);
      enterStep(li, K.clamp(Number(m[2]) - 1, 0, LEVELS[li].steps.length - 1));
    } else if (hs === "train") {
      const [li, si] = resumePoint();
      go(li, si);
    } else if (hs === "demo" || hs.startsWith("demo-")) showMode("demo", hs.slice(5));
    else if (hs === "learn" || hs.startsWith("learn-")) showMode("learn", hs.slice(6));
    else if (hs === "scout" || hs.startsWith("scout-")) showMode("scout", hs.slice(6));
    else showMode("home");
  }
  window.addEventListener("hashchange", route);
  $("prev").onclick = () => (st.si > 0 ? go(st.li, st.si - 1) : go(st.li - 1, LEVELS[st.li - 1].steps.length - 1));
  $("next").onclick = () => (st.si < LEVELS[st.li].steps.length - 1 ? go(st.li, st.si + 1) : go(st.li + 1, 0));
  document.addEventListener("keydown", (e) => {
    if (st.mode !== "train" || e.target.closest("input,select,textarea")) return;
    if (e.key === "ArrowRight" && !$("next").disabled) $("next").click();
    if (e.key === "ArrowLeft" && !$("prev").disabled) $("prev").click();
  });

  Store.loadLocal();
  paintLed();
  route();
  Store.init();
})();
