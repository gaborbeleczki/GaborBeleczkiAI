/* Matchday Lab · app core: navigation, progress, moves, coach. */
(function () {
  const { h, esc } = K;
  const LEVELS = window.LEVELS;
  const $ = (id) => document.getElementById(id);
  const DATA = (window.DATA = {});
  const loading = {};
  const load = (name) => (loading[name] ||= fetch(`data/${name}.json`).then((r) => r.json()).then((d) => (DATA[name] = d)));

  const st = { li: 0, si: 0, done: {}, tab: "learn", chats: {} };
  let cleanups = [], codeSrc = "", ctxObj = {}, readItems = [];

  // ------------------------------------------------------------------ progress store
  const Store = {
    mode: "local", ref: null,
    loadLocal() { try { Object.assign(st.done, JSON.parse(localStorage.getItem("mdl-done") || "{}")); } catch (e) {} },
    async init() {
      this.loadLocal();
      try {
        const c = window.claude;
        if (!c || !c.use) return;
        const [user, db] = await Promise.all([c.use("user"), c.use("db")]);
        if (!user || !db) return;
        const id = await user.id();
        if (!id) return;
        this.ref = db.doc("data/users/" + id + "/progress");
        const snap = await this.ref.get();
        if (snap.exists) Object.assign(st.done, (snap.data() || {}).done || {});
        this.mode = "cloud";
        paintChrome();
      } catch (e) { this.ref = null; this.mode = "local"; }
    },
    save: K.debounce(async function () {
      try { localStorage.setItem("mdl-done", JSON.stringify(st.done)); } catch (e) {}
      if (Store.ref) {
        try { await Store.ref.set({ done: { ...st.done }, last: `l${st.li + 1}-${st.si + 1}`, v: 1 }); } catch (e) { Store.ref = null; Store.mode = "local"; }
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

  function toast(msg) {
    const t = $("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove("show"), 1600);
  }

  // ------------------------------------------------------------------ chrome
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
    const [a, b] = totals();
    $("led").innerHTML = `Moves <b>${a}</b>/${b}` + (Store.mode === "cloud" ? " · synced" : "");
    const tr = $("track");
    tr.innerHTML = "";
    LEVELS[st.li].steps.forEach((s, i) => {
      const done = stepDone(st.li, i);
      const b = h("button", { class: "st" + (i === st.si ? " on" : "") + (done ? " done" : ""), type: "button", title: s.title, "aria-current": i === st.si ? "step" : null },
        h("span", { class: "mn" }, done ? "✓ " + (i + 1) : String(i + 1)), h("span", { class: "tt" }, s.title));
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

  // ------------------------------------------------------------------ coach panel
  function paintPanel() {
    const L = LEVELS[st.li], S = L.steps[st.si];
    const tabs = $("tabs");
    tabs.innerHTML = "";
    const tasks = S.tasks || [];
    const open = tasks.filter((t) => !st.done[tid(st.li, st.si, t.id)]).length;
    for (const [k, t] of [["learn", "Brief & moves"], ["code", "Live code"], ["coach", "Coach"]]) {
      const b = h("button", { type: "button", role: "tab", class: st.tab === k ? "on" : "", "aria-selected": String(st.tab === k) }, t,
        k === "learn" && open ? h("span", { class: "dot", title: open + " moves to do" }) : null);
      b.onclick = () => { st.tab = k; paintPanel(); };
      tabs.append(b);
    }
    const body = $("pbody");
    body.innerHTML = "";
    $("askbar").hidden = st.tab !== "coach";
    if (st.tab === "learn") {
      body.append(h("div", { class: "kick" }, `LEVEL ${st.li + 1} · STEP ${st.si + 1} OF ${L.steps.length}`));
      body.append(h("h2", {}, S.title));
      body.append(h("div", { class: "brief", html: S.brief }));
      if (tasks.length) {
        const mv = h("div", { class: "moves" }, h("h3", {}, "Your moves"));
        let firstOpen = true;
        tasks.forEach((t, i) => {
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
      body.append(h("p", { class: "note", style: { marginTop: "10px" } }, "This is the code that produces what you see on the stage. In the repo it lives in src/footlab and lessons/."));
    } else {
      paintCoach(body);
    }
  }

  // ------------------------------------------------------------------ coach (Claude via sample)
  let samplePromise = null;
  const getSample = () => (samplePromise ||= (window.claude && window.claude.use ? window.claude.use("sample") : Promise.resolve(null)).catch(() => null));
  let coachCtl = null, coachBlocked = false;

  function paintCoach(body) {
    const key = `${st.li}-${st.si}`;
    const turns = (st.chats[key] ||= []);
    const S = LEVELS[st.li].steps[st.si];
    const chat = h("div", { class: "chat" });
    chat.append(h("div", { class: "msg ai" }, `I'm your coach for "${S.title}". Ask me anything about what's on the stage: the data, the method, or how clubs use it.`));
    for (const t of turns) chat.append(h("div", { class: "msg " + (t.role === "user" ? "me" : "ai") }, t.content));
    const chips = h("div", { class: "chips" });
    for (const q of ["Explain this step like I'm new", "Why do clubs care about this?", "Give me a harder challenge", "What could go wrong with this method?"]) {
      chips.append(h("button", { class: "chip", type: "button", onclick: () => ask(q) }, q));
    }
    body.append(chat, h("div", { style: { height: "10px" } }), chips);
    const status = h("p", { class: "note", id: "coachStatus" });
    body.append(status);
    if (coachBlocked) status.textContent = "The coach isn't available in this view.";
    const bar = $("askbar");
    bar.innerHTML = "";
    const inp = h("input", { type: "text", id: "askInput", placeholder: "Ask about this step…", "aria-label": "Ask the coach" });
    const send = h("button", { class: "btn go", type: "button" }, "Ask");
    send.onclick = () => { if (inp.value.trim()) { ask(inp.value.trim()); inp.value = ""; } };
    inp.onkeydown = (e) => { if (e.key === "Enter") send.onclick(); };
    bar.append(inp, send);
    body.scrollTop = body.scrollHeight;
  }

  async function ask(q) {
    const key = `${st.li}-${st.si}`;
    const turns = (st.chats[key] ||= []);
    const L = LEVELS[st.li], S = L.steps[st.si];
    turns.push({ role: "user", content: q });
    st.tab = "coach";
    paintPanel();
    const body = $("pbody");
    const bubble = h("div", { class: "msg ai" }, "Thinking…");
    body.querySelector(".chat").append(bubble);
    body.scrollTop = body.scrollHeight;
    const sample = await getSample();
    if (!sample) {
      bubble.textContent = "The coach runs on Claude, so it works when this page is open inside Claude (claude.ai or the Claude app).";
      turns.pop();
      return;
    }
    const tmp = document.createElement("div");
    tmp.innerHTML = S.brief;
    const rules = `You are a professional football data analyst and a warm, sharp coach inside "Matchday Lab", an interactive course that teaches football analytics on StatsBomb open data and Metrica tracking data. The learner is an experienced AI programme manager (strong in BI tools and evaluation, newer to Python and football models).
They are on Level ${st.li + 1} "${L.name}", step ${st.si + 1} "${S.title}".
What the step teaches: ${tmp.textContent.slice(0, 1500)}
Their moves on this step: ${(S.tasks || []).map((t) => t.t.replace(/<[^>]+>/g, "")).join("; ")}
Live state of the stage right now (JSON): ${JSON.stringify(ctxObj).slice(0, 2500)}
Readouts on screen: ${readItems.map((r) => r.k + "=" + r.v).join(", ")}
Answer in plain text (no markdown headings, no tables), under 140 words unless they ask for more. Refer to what is on their screen, use correct football and data terms, and end with one concrete thing to try in the app.`;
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
      if (code === "not_granted" || code === "sampling_disabled" || code === "not_declared" || code === "capability_disabled") {
        coachBlocked = true;
        bubble.textContent = "The coach needs permission to use Claude in this page. It stays off for this visit.";
      } else if (code === "rate_limited") bubble.textContent = "The coach needs a breather. Try again in a minute.";
      else if (code === "cancelled") bubble.textContent = e.text || "Stopped.";
      else bubble.textContent = (e && e.text) || "Couldn't reach the coach just now. Try again.";
    }
  }
  $("coachBtn").onclick = () => { st.tab = "coach"; paintPanel(); setTimeout(() => $("askInput") && $("askInput").focus(), 50); };

  // ------------------------------------------------------------------ stage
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
        if (L !== LEVELS[st.li] || S !== L.steps[st.si]) return;
        st.done[k] = true;
        Store.save();
        const task = (S.tasks || []).find((x) => x.id === t);
        toast(stepDone(st.li, st.si) ? "Step complete ⚽" : "Move done ✓");
        paintChrome();
        if (st.tab === "learn") paintPanel();
        void task;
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
    try { await Promise.all((L.data || []).map(load)); } catch (e) { body.innerHTML = '<p class="err">Could not load data for this level.</p>'; return; }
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
    if (coachCtl) { coachCtl.abort(); coachCtl = null; }
    st.li = li; st.si = si;
    if (st.tab === "code") st.tab = "learn";
    const hash = `#l${li + 1}-${si + 1}`;
    if (location.hash !== hash) history.replaceState(null, "", hash);
    paintChrome();
    paintPanel();
    paintStage();
  }
  function fromHash() {
    const m = /^#l(\d+)-(\d+)$/.exec(location.hash || "");
    if (m) return [Number(m[1]) - 1, Number(m[2]) - 1];
    return null;
  }
  window.addEventListener("hashchange", () => { const p = fromHash(); if (p && (p[0] !== st.li || p[1] !== st.si)) go(p[0], p[1]); });
  $("prev").onclick = () => (st.si > 0 ? go(st.li, st.si - 1) : go(st.li - 1, LEVELS[st.li - 1].steps.length - 1));
  $("next").onclick = () => (st.si < LEVELS[st.li].steps.length - 1 ? go(st.li, st.si + 1) : go(st.li + 1, 0));
  document.addEventListener("keydown", (e) => {
    if (e.target.closest("input,select,textarea")) return;
    if (e.key === "ArrowRight" && !$("next").disabled) $("next").click();
    if (e.key === "ArrowLeft" && !$("prev").disabled) $("prev").click();
  });

  const start = fromHash() || [0, 0];
  Store.loadLocal();
  go(start[0], start[1]);
  Store.init();
})();
