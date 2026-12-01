# 00 · Coach's briefing: read this first

> Two hats in this document. As your **analyst**, I'll tell you how the work is actually done
> at clubs, federations, data providers and media. As your **coach**, I'll tell you where *you*
> should start, what to ignore for now, and how to know you're ready for the next level.

---

## 1. What football analytics actually is

Strip away the buzzwords and the job is one loop:

```
  a football question  →  the right data  →  a defensible method  →  a decision someone acts on
        ▲                                                                       │
        └──────────────────────── feedback from the coach / scout ─────────────┘
```

The hardest and most valuable part is the two ends: **choosing the question** and **getting a
coach or sporting director to act**. The middle (data and methods) is what this lab trains,
because without it you can't do the ends credibly.

### The questions clubs pay for

| Area | Typical question | Data | Lab level |
|---|---|---|---|
| **Recruitment** | "Who can replace our left-back for under €8m?" | event aggregates, xG/xA, VAEP, video | L2, L3, L5, L7 |
| **Opposition analysis** | "How does Saturday's opponent build up, and where do they lose the ball?" | events, pass networks, sequences | L1, L2 |
| **Post-match review** | "Did we deserve to lose? What actually went wrong?" | xG, field tilt, PPDA, pitch control | L1, L2, L4, L6 |
| **Player development** | "Is our 19-year-old's finishing a skill or a hot streak?" | multi-season shots, Bayesian models | L4 |
| **Physical performance** | "Who's at injury risk after three games in seven days?" | tracking / GPS loads | L6 |
| **Set pieces** | "Which corner routine creates the best chances?" | events + 360 freeze frames | L4, L7 |
| **Tactics R&D** | "How much space does our press concede behind it?" | tracking, pitch control, EPV | L6, L7 |

### The four data types (learn to recognise them instantly)

| Type | What it is | Volume per match | Open sources | Unlocks |
|---|---|---|---|---|
| **Event data** | Every on-ball action tagged by humans: pass, shot, tackle, with x/y | ~3,500 rows | StatsBomb Open Data, Wyscout public set | almost everything up to L5 |
| **Freeze frames / 360** | Positions of visible players *at the moment of* each event | ~3,500 frames × ~15 players | StatsBomb 360 | defensive context: L4 xG features |
| **Tracking data** | (x, y) of all 22 players + ball, 10–25 times/second | ~140,000 frames | Metrica sample, SkillCorner, PFF FC WC 2022 | off-ball runs, space, physical: L6 |
| **Aggregates** | Season totals and per-90s per player/team | 1 row per player-season | FBref, Understat, Transfermarkt datasets | quick screening, recruitment funnels |

---

## 2. Who does this work (and where you'd fit)

| Role | Day job | Core skills |
|---|---|---|
| Performance / video analyst | Tags and clips video, prepares match reports for coaches | football knowledge, video tools, communication |
| Data analyst | Builds reports and dashboards, answers ad-hoc questions | SQL, Python/R, viz, football definitions |
| Data scientist | Builds models: xG, possession value, physical risk, player valuation | statistics, ML, validation |
| Data engineer | Ingests provider feeds, builds the warehouse and pipelines | Python, SQL, cloud, orchestration |
| Recruitment analyst | Screens leagues, builds shortlists, writes scouting reports | metrics + video + market knowledge |
| Head of data / analytics lead | Sets the roadmap, earns the coaches' trust, decides what to build | product thinking, stakeholder management |

**Coach's note.** Your background (AI programme management, product ownership, Tableau/Power BI,
Alteryx/Dataiku, evaluation design, governance) maps unusually well onto the *ends* of the
loop: framing questions, defining metrics precisely, evaluating models, and turning analysis
into something people act on. That's the rarest skill in football analytics. The gap to close
is **hands-on Python + statistical modelling + football-specific definitions**. That's exactly
what Levels 1–5 drill.

---

## 3. Principles I'll hold you to (the pro habits)

1. **Start from the question, not the data.** "What's interesting in this dataset?" produces
   charts. "Should we sign X?" produces decisions.
2. **The definition *is* the metric.** "Progressive pass" has at least four public definitions.
   Always write yours down (see `footlab.metrics.is_progressive`).
3. **Per 90, minimum minutes, same position.** Raw totals compare playing time, not players.
4. **Sample size before story.** A striker +4 goals over xG in 20 shots is noise until proven
   otherwise (Level 4 proves it: split-half reliability ≈ 0.01 in our data).
5. **Validate out of sample, grouped by match.** Random splits leak; they flatter models.
6. **Calibration over accuracy.** A 0.3 xG chance must go in about 30% of the time. Check it.
7. **Compare to a benchmark.** Our xG is judged against StatsBomb's; our VAEP against xT.
8. **Charts are arguments.** One message per chart, a title that states it, honest axes.
9. **Data narrows the search; video decides.** Every shortlist ends in a viewing.
10. **Ship small, then scale.** A notebook that answers one question beats a platform that
    answers none. Scale only what gets used.

---

## 4. Where to start: your first 30 days

| Week | Do | Done when |
|---|---|---|
| 1 | Set up (README *Quickstart*), `footlab build --bundle starter`, read docs 01 and 02 | you can load the World Cup final and print its shots |
| 2 | Level 1 lesson + exercises | `footlab progress --level 1` is all green |
| 3 | Level 2 lesson + exercises; reproduce the pass network for a match *you* watched | you can explain PPDA and field tilt to a friend |
| 4 | Pick **one** question you care about (your club, a player) and answer it in a one-page note with two charts | someone who isn't an analyst understands it |

Habit to build from week 1: **a 30-minute session, 3–4 times a week, beats one 4-hour Sunday.**
Each lesson is designed for 2–4 sessions.

---

## 5. How the lab is built (so you can navigate it)

```
football-analytics/
├── docs/                 ← you are here: briefing, data landscape, learning path, scaling roadmap
├── lessons/              ← Level 1–7 lessons as plain .py (open in VS Code / Jupyter via jupytext)
├── notebooks/            ← the same lessons, executed, with outputs (read-only reference)
├── exercises/            ← YOUR workbook: functions with TODOs, one file per level
├── tests/exercises/      ← auto-checks for your workbook  →  `footlab progress`
├── solutions/            ← reference answers (resist peeking until you've tried for 20 min)
├── src/footlab/          ← the library: what a pro analyst would build, readable and tested
├── scripts/showcase.py   ← reproduces every result and figure in reports/
└── reports/              ← figures + result tables (the "state of the art" showcase)
```

Two tracks run in parallel:

* **Learner track (you):** lessons → exercises → `footlab progress` → a mini-project per level.
* **Showcase track (me):** `src/footlab` + `scripts/showcase.py`, a working reference of what
  "good" looks like at each level, from a shot map to a calibrated xG model with freeze-frame
  features, VAEP player ratings and a vectorised pitch-control model.

When a lesson says *"the library does this in one line"*, the point is: **understand it by
building it once (exercise), then use the library (production)**. That's how a pro works.
