# 03 · Scaling roadmap: from hobby notebook to a real analytics platform (and a career)

> Coach's rule for scaling: **only scale what is being used.** Every stage below has a
> *trigger*: the pain that tells you it's time. If you don't feel the pain, don't build the stage.

---

## A. Technical scaling: seven stages

| Stage | What you have | Trigger to move on | What to build next | Status in this lab |
|---|---|---|---|---|
| **0 · Notebooks** | Exploratory code, one match at a time | copy-pasting the same cell into a third notebook | a package with functions and tests | the lessons |
| **1 · Package + tests** | `footlab`: loaders, metrics, models; `pytest` | analysis needs many competitions; JSON parsing is slow | a columnar store | ✅ `src/footlab`, `tests/` |
| **2 · Local warehouse** | Parquet + DuckDB, 664 matches / 2.3M events queried in < 1 s | new data arrives weekly; you forget to re-run steps | orchestrated, incremental pipelines | ✅ `footlab build`, `footlab sql` |
| **3 · Pipelines** | scheduled ingestion → staging → marts; data-quality tests | others need the data; laptop isn't always on | a cloud warehouse | next: dbt-duckdb + Dagster/Prefect, or a GitHub Actions cron |
| **4 · Cloud warehouse** | MotherDuck / BigQuery / Snowflake; Parquet or Iceberg on object storage | non-coders want answers | serving layer | you already know Snowflake operating models: reuse that playbook |
| **5 · Serving** | dashboards (Streamlit, Tableau, Power BI), a model API (FastAPI), a model registry (MLflow) | questions are repetitive and well-defined | automation + AI assistance | Level 7 *Product* track |
| **6 · AI-native** | LLM copilots over the warehouse, grounded report generation, vision models on video | scale of video / text outgrows people | evals, governance, cost control | `footlab.llm.scout_report` is the seed |

### What "Stage 3" looks like concretely (your next engineering project)

```
raw (JSON, CSV, video)          ← fetch_json / provider APIs; immutable, cached
  └─ staging   (1:1 tidy tables) ← flatten_events, frames_360, lineups      [dbt models: stg_*]
      └─ intermediate            ← actions (SPADL), possessions, minutes     [int_*]
          └─ marts                ← team_match, player_season, shots_xg,     [fct_*, dim_*]
                                    vaep_ratings, style_clusters
              └─ consumers        ← notebooks, Streamlit, Tableau, LLM copilot
```

* **Data-quality tests** at each layer (dbt tests or `pytest`): goals in events = goals in
  the match result; minutes per team ≈ 11 × match length; no shot outside the pitch; every
  pass recipient is in the lineup.
* **Model artefacts are data too:** version the xG model with its training window and
  metrics (`reports/results/xg_model_comparison.csv` is the start of a model card).
* **Incremental loads:** only new match IDs are downloaded (the cache already does this).

### The AI-native stage (where your day job is an unfair advantage)

| Capability | How | The hard part (your strength) |
|---|---|---|
| **Analyst copilot**: "Which Euro 2024 full-backs progressed the ball most under pressure?" | Claude + a tool that runs read-only SQL against DuckDB; the schema and metric definitions in the system prompt | evals: a test set of questions with known answers; guardrails on cost and data access |
| **Grounded scouting reports** | `build_brief` → Claude → analyst edit (see `footlab/llm/scout_report.py`) | a check that every number in the report exists in the brief; a style guide coaches like |
| **Video tagging** | vision models + tracking (SoccerNet) to pre-tag events for analysts | human-in-the-loop review, error budgets |
| **Opposition briefs at scale** | batch generation per upcoming opponent from the marts | consistency, provenance, sign-off workflow |

---

## B. Analytical scaling: depth, not just volume

```
describe (what happened)  →  explain (why)  →  predict (what will happen)  →  prescribe (what to do)
   L1–L2 counts, maps          L3–L4 models,       L4–L5 xG, VAEP, ratings     L6–L7 space value,
                               context, video                                   set-piece design,
                                                                                recruitment decisions
```

And along a second axis:

```
one match → a tournament → a full season → multiple seasons → multiple leagues and providers
```

Each step to the right demands more rigour: league/era adjustments, provider differences
(StatsBomb vs Wyscout vs PFF definitions), aging curves, strength-of-schedule, uncertainty
intervals. That's why Levels 3–5 invest in validation and shrinkage before you scale.

---

## C. Career scaling: turning the lab into opportunities

### The portfolio (aim for 5 strong pieces in 12 months)

1. **Match report**: Level 1–2, a match people care about (fast, shareable)
2. **Recruitment shortlist**: Level 3, with a clear profile and caveats
3. **xG model write-up**: Level 4, including what *didn't* work
4. **Player value deep-dive**: Level 5, e.g. Leicester 2015/16 with xT vs VAEP
5. **A tracking explainer**: Level 6, pitch control on one goal, animated

Publish each as a short post (LinkedIn, a blog, or GitHub Pages) **with code**. One chart,
one claim, one caveat per post. Credit the data provider.

### Community and credibility

* **Conferences** (talks are free to watch, many publish papers): MIT Sloan Sports Analytics
  Conference, the StatsBomb Conference, the Stats Perform Pro Forum (formerly OptaPro),
  and academic workshops such as MLSA at ECML-PKDD.
* **Open source:** a docs fix or small feature in `mplsoccer`, `kloppy` or `socceraction` is
  a visible, respected credential.
* **The Friends of Tracking material** and the PySport community are where practitioners hang out.

### Where your profile fits best

| Path | Why you | What to emphasise |
|---|---|---|
| **Analytics lead / head of data** at a club or federation | programme management, governance, stakeholder translation, AI strategy | portfolio pieces 2 and 4 + the AI-native stage |
| **Product manager at a data provider** (event/tracking/analytics vendors) | product ownership, UX collaboration, AI integration | provider-comparison study (StatsBomb vs PFF on WC 2022) |
| **AI × sport consulting** | enterprise AI delivery + football domain | the analyst copilot with evals |
| **Hands-on data scientist** | requires the deepest technical investment | Levels 4–7 done to a high standard, open-source contributions |

---

## D. A 12-month plan with decision gates

| Quarter | Focus | Gate to pass before moving on |
|---|---|---|
| Q1 | Levels 1–3, portfolio pieces 1–2 | someone outside your circle finds piece 2 useful |
| Q2 | Levels 4–5, pieces 3–4; start Stage 3 pipelines | your xG model's calibration curve is on the diagonal and you can explain why |
| Q3 | Level 6, piece 5; add one Tier-2 source (SkillCorner or Wyscout) | you can load a provider you've never seen in under a day (kloppy helps) |
| Q4 | Level 7: one frontier project + the analyst copilot with an eval suite | a practitioner asks how you built it |
