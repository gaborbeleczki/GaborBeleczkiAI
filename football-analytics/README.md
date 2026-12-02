# ⚽ Football Analytics Lab

**A levelled, hands-on path from your first event file to state-of-the-art football models, built
entirely on open data.** Seven levels, each with a lesson on real matches, auto-checked exercises
and a mini-project, alongside a working reference library that shows what "good" looks like at
every step.

> Start here: **[docs/00-coach-briefing.md](docs/00-coach-briefing.md)** (how the field works and where you start),
> then **[docs/02-learning-path.md](docs/02-learning-path.md)** (the seven levels).

---

## What you get

| | |
|---|---|
| **Curriculum** | [Coach's briefing](docs/00-coach-briefing.md) · [Open-data landscape](docs/01-open-data-landscape.md) · [Learning path](docs/02-learning-path.md) · [Scaling roadmap](docs/03-scaling-roadmap.md) · [Scouting & talent prediction](docs/05-scouting-and-talent-prediction.md) · [Glossary](docs/glossary.md) · [Reading list](docs/reading-list.md) |
| **Lessons** | 7 lessons as plain Python ([`lessons/`](lessons)) + executed notebooks with outputs ([`notebooks/`](notebooks)) |
| **Exercises** | 35 kata-style functions ([`exercises/`](exercises)) auto-checked by `footlab progress`; reference answers in [`solutions/`](solutions) |
| **Library** | [`src/footlab`](src/footlab): data loaders + DuckDB warehouse, metrics, xG, xT, VAEP, finishing skill, tracking kinematics, pitch control, scouting, LLM scouting briefs |
| **Showcase** | [`scripts/showcase.py`](scripts/showcase.py) reproduces every figure in [`reports/figures`](reports/figures) and table in [`reports/results`](reports/results) |

## The levels

| Level | Topic | Case study | Showcase |
|---|---|---|---|
| 1 | Event data fundamentals | World Cup 2022 final | xG race, shot maps |
| 2 | Team & player metrics | all 64 World Cup 2022 matches | pass networks, PPDA vs possession |
| 3 | Warehouse, SQL, data quality, scouting | 664 matches, 2.3M events | similarity search, percentile radars |
| 4 | Expected goals | 16.6k shots | GBM + freeze-frame xG within 1.7% of StatsBomb's log loss |
| 5 | Valuing actions | Premier League 2015/16 | xT via value iteration, VAEP on 1.36M actions |
| 6 | Tracking data | Metrica sample game | vectorised Spearman pitch control × xT space value |
| 7 | Frontier & product | 5 tournaments | team-style taxonomy, grounded LLM scouting reports |
| 8 | Last weekend in the PL (web app) | the latest Premier League round, refreshed weekly | xG v score, Poisson expected points, odds as probabilities, the xG table |
| Scout Room | Football Manager-style recruitment game (web app) | every under-22 in 14 European leagues, 2021 and 2026 | one-screen data hub with a market map, scouts who watch real games, 1-20 data fingerprints, model explanations and comparables, a talent model tested out of time, fast-forward to real outcomes |

## Selected results (all reproducible)

**Expected goals.** 5-fold cross-validation grouped by match, 16,596 non-penalty shots:

| Model | Log loss ↓ | Brier ↓ | ROC AUC ↑ |
|---|---|---|---|
| Distance + angle (logistic) | 0.2730 | 0.0765 | 0.754 |
| + body part, assist type, context (gradient boosting) | 0.2631 | 0.0738 | 0.774 |
| + freeze frame: defenders in cone, keeper position | **0.2567** | **0.0721** | **0.789** |
| StatsBomb xG (commercial benchmark) | 0.2525 | 0.0705 | 0.797 |

<p align="center"><img src="reports/figures/l4_xg_calibration.png" width="45%"> <img src="reports/figures/l4_xg_shap_importance.png" width="52%"></p>

**Is finishing a skill?** Split-half reliability of goals-minus-xG ≈ **0.01** in this sample; Bayesian
shrinkage turns "Rashford: 8 goals from 3.2 xG (2.5×)" into a ~1.17× multiplier with an interval spanning 1.0.

<p align="center"><img src="reports/figures/l4_finishing_shrinkage.png" width="70%"></p>

**Valuing every action.** VAEP trained on 1.36M actions (calibrated: 14,262 predicted vs 14,302 actual
scoring sequences). Premier League 2015/16 top five per 90: Payet, Mahrez, Agüero, De Bruyne, Tadić.
The lesson also dissects the model's blind spots (why Schmeichel ranks 8th).

<p align="center"><img src="reports/figures/l5_xt_grid.png" width="48%"> <img src="reports/figures/l5_vaep_top_pl1516.png" width="48%"></p>

**Space and control from tracking data.** Voronoi → time-to-intercept → Spearman pitch control,
solved for the whole pitch at once with NumPy (~0.15 s per frame on a 60×38 grid).

<p align="center"><img src="reports/figures/l6_pitch_control_voronoi_vs_spearman.png" width="95%"></p>

<p align="center"><img src="reports/figures/l2_wc_final_pass_networks.png" width="95%"></p>

<p align="center"><img src="reports/figures/l3_radar_yamal_musiala.png" width="45%"> <img src="reports/figures/l7_team_style_map.png" width="52%"></p>

---

## Quickstart

Requires Python 3.11+ and [uv](https://docs.astral.sh/uv/) (or plain `pip`).

```bash
cd football-analytics
uv venv && source .venv/bin/activate
uv pip install -e ".[dev]"
```

```bash
footlab build --bundle starter      # World Cup 2022: ~1 min, enough for Levels 1-2
footlab build --bundle core         # all 7 competitions (~664 matches, ~5 GB raw): Levels 3-5
footlab metrica                     # tracking sample games: Level 6
```

```bash
footlab progress                    # your exercise scoreboard (all "todo" at the start)
footlab sql "SELECT team, ROUND(SUM(shot_statsbomb_xg),1) AS xg FROM shots WHERE competition_key='wc2022' GROUP BY 1 ORDER BY 2 DESC LIMIT 5"
footlab competitions                # everything in StatsBomb open data
```

Open a lesson as a notebook (VS Code or Jupyter with jupytext), or read the executed copy in `notebooks/`:

```bash
jupyter lab lessons/L1_event_data.py
```

Reproduce every showcase figure and result (~6 min with the core bundle), and rebuild the notebooks:

```bash
python scripts/showcase.py
python scripts/build_notebooks.py
```

Run all tests: library unit tests plus exercise checks against the reference solutions:

```bash
pytest --solutions
```

Refresh the Premier League round used by Level 8 and the Matchweek reel in the Matchday Lab web app
(downloads football-data.co.uk's free season CSV and writes `web/data/pl.json`; run it each Monday):

```bash
python scripts/export_weekend.py
```

Rebuild the Scout Room data and talent model (downloads the CC0 transfermarkt-datasets tables, about 70 MB,
and writes `web/data/scout2021.json` and `web/data/scout2026.json`; add `--refresh` for the latest weekly snapshot):

```bash
python scripts/export_scouting.py
```

Optional, Level 7 LLM scouting reports (needs an Anthropic API key):

```bash
uv pip install -e ".[llm]"
```

## Repository map

```
football-analytics/
├── docs/           curriculum: briefing, data landscape, learning path, scaling roadmap, glossary, reading list
├── lessons/        L1–L7 lessons (jupytext .py)        notebooks/   the same, executed
├── exercises/      your workbook (35 functions)         solutions/   reference answers
├── tests/          exercise checks + library unit tests
├── src/footlab/
│   ├── data/       statsbomb.py (download, cache, flatten, 360, minutes) · metrica.py · warehouse.py (Parquet + DuckDB)
│   ├── metrics.py  per90, progressive actions, PPDA, field tilt, pass networks, xG chain, player tables
│   ├── models/     xg.py · finishing.py · xt.py · vaep.py
│   ├── tracking/   kinematics.py (velocities, physical output) · pitch_control.py (Voronoi, TTI, Spearman)
│   ├── scouting.py percentiles, radars, similarity search, team styles
│   ├── llm/        scout_report.py (grounded briefs → Claude)
│   ├── viz.py      pitch plots in one colour-blind-safe house style
│   └── cli.py      `footlab build | sql | progress | metrica | competitions`
├── scripts/        showcase.py · build_notebooks.py · export_web.py · export_weekend.py · export_scouting.py
├── web/            Matchday Lab, the interactive app (published as a claude.ai artifact)
└── reports/        figures/ + results/ (committed showcase outputs)
```

## Data and credits

* **Event data:** [StatsBomb Open Data](https://github.com/statsbomb/open-data) (Hudl StatsBomb). Free for
  non-commercial use under the StatsBomb user agreement; please credit StatsBomb in anything you publish.
* **Tracking data:** [Metrica Sports sample data](https://github.com/metrica-sports/sample-data).
* **Young players for the Scout Room:** [transfermarkt-datasets](https://github.com/dcaribou/transfermarkt-datasets)
  by David Cariboo (CC0), compiled from Transfermarkt: appearances, market values and transfers.
* **Current Premier League round:** [football-data.co.uk](https://www.football-data.co.uk/englandm.php) season CSVs
  (results, shots, cards, match xG, bookmaker odds). StatsBomb open data has no current season, so this is the weekly source.
* Downloaded data lives in `data/` (git-ignored) and is rebuilt with `footlab build`.
* Methods follow the published work of Karun Singh (xT), Decroos et al. (VAEP/SPADL), William Spearman
  (pitch control) and the Friends of Tracking community. See [docs/reading-list.md](docs/reading-list.md).
