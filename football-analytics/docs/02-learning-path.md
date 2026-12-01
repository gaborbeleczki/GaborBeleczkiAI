# 02 · The learning path: seven levels, from first event file to the frontier

Every level has the same shape, so you always know what "done" means:

| Part | What it is | Where |
|---|---|---|
| **Concepts** | the football + analytics ideas, in plain language | this page |
| **Lesson** | a guided walkthrough on real data, with the analyst's commentary | `lessons/LX_*.py` (executed copy in `notebooks/`) |
| **Exercises** | functions you implement; auto-checked | `exercises/levelX.py` → `footlab progress --level X` |
| **Mini-project** | an open question you answer in a one-page note | below, per level |
| **Level-up check** | what you should be able to explain without notes | below, per level |
| **Showcase** | what "state of the art" looks like at this level | `reports/figures/lX_*.png`, `src/footlab/...` |

Time estimates assume **~5 hours/week** at a steady, comfortable pace (3–4 short sessions).

```
L1 Event data ──► L2 Team & player metrics ──► L3 Scale: warehouse + scouting
     │                                                   │
     └──────────► L4 Expected goals ──► L5 Valuing actions (xT, VAEP)
                                                         │
                       L6 Tracking data & space ◄────────┘
                                 │
                       L7 Frontier & productisation
```

---

## Level 1 · Event data fundamentals (2 weeks)

**Case study:** the 2022 World Cup final, Argentina 3–3 France.

**Concepts.** What an event is; the StatsBomb schema (types, nested details, outcomes);
the coordinate system (120×80, every event from the actor's point of view); possessions and
play patterns; why "no outcome" means "completed pass"; game clock vs period clock.

**Lesson:** `lessons/L1_event_data.py`. Load a match, inspect the schema, count events,
draw a shot map, pass map and xG race, read a match like an analyst.

**Exercises (`exercises/level1.py`):**
1. `count_events_by_type`: the shape of a match
2. `team_shots`: filter shots, exclude the shootout
3. `pass_completion`: per team, with StatsBomb's outcome convention
4. `xg_by_team`: total and non-penalty xG
5. `first_goal_minute`: navigate the clock
6. `shots_in_box`: use pitch geometry
7. `top_passers`: group, sort, and handle names

**Mini-project.** Pick a World Cup 2022 match you remember. Produce an xG race + both
shot maps + three sentences: *did the result reflect the chances?*

**Level-up check.** Explain why a team can "win the xG" and lose the match, and what a
0.78 xG shot is (a penalty).

---

## Level 2 · Team and player performance metrics (3 weeks)

**Concepts.** Per-90 normalisation and minimum-minutes filters; possession (pass share)
and why it's a proxy; **progressive actions** (and why definitions differ); **PPDA** (pressing
intensity); **field tilt** (territory); **pass networks**; **xG chain / xG buildup**
(credit for everyone in a dangerous possession); position groups.

**Lesson:** `lessons/L2_team_player_metrics.py`. Pass networks of the final, World
Cup team styles (possession vs PPDA), the tournament's top creators and progressors.

**Exercises (`exercises/level2.py`):** `per90`, `is_progressive_pass`, `ppda`, `field_tilt`,
`pass_pairs` (the edges of a network), `xg_chain`.

**Mini-project.** "Who were the World Cup's most complete midfielders?" Choose 6 metrics,
justify each in one line, rank players (min. 270 minutes), show the top 5 with a table.

**Level-up check.** Explain PPDA to a coach in one sentence. Name two reasons a
centre-back's progressive pass count can be misleading.

**Showcase:** `reports/figures/l2_wc_final_pass_networks.png`, `l2_wc2022_possession_vs_ppda.png`

---

## Level 3 · Scale it: warehouse, SQL and scouting (3 weeks)

**Concepts.** Raw → tidy → analytical layers; Parquet (columnar) + DuckDB (in-process SQL);
data quality checks (do goals match the scoreline? do minutes sum to 11×90?); percentile ranks
**within position groups**; radars and their pitfalls; similarity search (z-scores → PCA →
cosine); why scouting with data is a *funnel*, not a ranking.

**Lesson:** `lessons/L3_warehouse_scouting.py`. Build the warehouse over 664 matches,
answer questions in SQL in milliseconds, run data-quality checks, build player profiles,
radars and a "find me the next Lamine Yamal" similarity search.

**Exercises (`exercises/level3.py`):** SQL queries against the warehouse (`top_scorers_sql`,
`team_xg_table_sql`), `goals_match_scoreline` (a data-quality check), `percentile_within_group`,
`cosine_similarity_ranking`.

**Mini-project.** A recruitment brief: "We need a ball-progressing centre-back from the
Euros or World Cup." Define the profile (5–8 metrics), produce a shortlist of 5 with radars,
and state what you'd check on video.

**Level-up check.** Why must percentiles be computed within position groups? What breaks
if you compare a 300-minute player with a 2,000-minute player?

**Showcase:** `reports/figures/l3_radar_yamal_musiala.png`, `reports/results/similar_to_yamal.csv`

---

## Level 4 · Expected goals: build, validate, interpret (4 weeks)

**Concepts.** Shot outcome as a probability; logistic regression; gradient boosting;
**grouped cross-validation**; log loss, Brier score, ROC AUC, **calibration**; feature
engineering from freeze frames (defenders in the shooting cone, keeper position);
**SHAP** explanations; penalties as a separate model; finishing skill vs luck;
**empirical-Bayes shrinkage**; split-half reliability.

**Lesson:** `lessons/L4_expected_goals.py`. Three models of increasing sophistication on
16.6k shots, benchmarked against StatsBomb's commercial xG; calibration curves; what drives
the model; why the "best finishers" list is mostly noise.

**Results you'll reproduce** (5-fold, grouped by match, non-penalty shots):

| Model | Log loss ↓ | ROC AUC ↑ |
|---|---|---|
| Distance + angle (logistic) | 0.2730 | 0.754 |
| + body part, assist type, context (GBM) | 0.2631 | 0.774 |
| + freeze frame: defenders & keeper (GBM) | **0.2567** | **0.789** |
| StatsBomb xG (commercial benchmark) | 0.2525 | 0.797 |

**Exercises (`exercises/level4.py`):** `shot_distance_angle`, `fit_logistic_xg`,
`log_loss_by_hand`, `calibration_bins`, `defenders_in_cone`, `shrink_ratio`.

**Mini-project.** Add one feature you believe matters (e.g. "shot after a rebound" via
`related_events`, or "keeper moving": see the 360 frames). Show the change in out-of-fold
log loss with a *paired* comparison. Negative results count. Write them up honestly.

**Level-up check.** Why does a random train/test split overstate performance? What does it
mean that our model's calibration curve sits on the diagonal? Why does the empirical-Bayes
prior collapse to (almost) zero spread in our data, and what would change that?

**Showcase:** `reports/figures/l4_xg_calibration.png`, `l4_xg_shap_importance.png`,
`l4_finishing_shrinkage.png`, `src/footlab/models/xg.py`, `finishing.py`

---

## Level 5 · Valuing actions: Expected Threat and VAEP (4 weeks)

**Concepts.** Possession value: crediting the actions *before* the shot; **Markov chains**
and value iteration (xT); SPADL, one action language for all providers; **VAEP**:
P(score) and P(concede) in the next 10 actions, with offensive and defensive value; why rare
targets need strong regularisation (and how we caught the bug: held-out mean P halved);
ratings per 90 and their blind spots (off-ball work is invisible).

**Lesson:** `lessons/L5_valuing_actions.py`. Learn xT on ~1M actions and watch it converge;
rate passes and carries; convert events to SPADL actions; train VAEP on 1.36M actions;
the Premier League 2015/16 and tournament leaderboards; compare xT and VAEP rankings.

**Exercises (`exercises/level5.py`):** `zone_of`, `transition_matrix`, `xt_value_iteration`,
`xt_added`, `vaep_labels`, `vaep_value`.

**Mini-project.** "Who was Leicester's most valuable player in 2015/16: Vardy, Mahrez or
Kanté?" Use xT, VAEP (offensive vs defensive) and minutes. Explain what each metric *cannot* see.

**Level-up check.** Why does xT give zero credit to a tackle? Why does VAEP compare to the
*previous* action's probabilities? What is the 10-action horizon trading off?

**Showcase:** `reports/figures/l5_xt_grid.png`, `l5_xt_iterations.png`, `l5_vaep_top_*.png`

---

## Level 6 · Tracking data: movement, space and control (4 weeks)

**Concepts.** Frames, frame rates, coordinate systems and **orientation** (teams switch ends);
smoothing and velocities (Savitzky–Golay); physical metrics (distance, high-speed running,
sprints); **Voronoi** dominant regions → **time-to-intercept** → **Spearman pitch control**;
offside handling; **value of space** = pitch control × xT (an EPV-style surface built from
your own Level 5 model).

**Lesson:** `lessons/L6_tracking.py`. Load 141k frames, verify orientation, compute
velocities and physical output, then build space control step by step to a vectorised
Spearman model (~0.1 s per frame for the full pitch), and value the space at a goal's assist.

**Exercises (`exercises/level6.py`):** `frame_velocities`, `distance_covered`,
`count_sprints`, `nearest_player_control`, `time_to_intercept`.

**Mini-project.** Pick one goal from Metrica game 1 or 2. Show pitch control at the
moment of the assist and 2 seconds earlier. Which run created the space? Quantify it with the
space value before/after.

**Level-up check.** Why does Voronoi overestimate the space of a player running away from
the ball? What do the reaction time and σ parameters represent physically?

**Showcase:** `reports/figures/l6_pitch_control_voronoi_vs_spearman.png`, `l6_physical_distance.png`

---

## Level 7 · Frontier and productisation (ongoing)

This level is a menu. Pick projects by interest; each one is portfolio-grade.

| Track | Project | Builds on |
|---|---|---|
| **Tactics** | Team style taxonomy: cluster teams, pick *k* with silhouette scores, name the clusters, validate with video | L2, L3 (`l7_team_style_map.png`) |
| **AI × analytics** | Grounded LLM scouting reports: metrics → JSON brief → Claude → analyst edit (`footlab.llm.scout_report`). Build an eval: does the report only cite numbers in the brief? | L3, your AI-PM skills |
| **Modern tracking** | Load SkillCorner's A-League open data with `kloppy`; compare your pitch control with their EPV/pressure columns | L6 |
| **Deep learning** | Graph neural networks on tracking frames (`unravelsports`): predict the next pass receiver or counter-attack success | L6 |
| **Sequence models** | A transformer over SPADL action sequences predicting the next action, or possession outcome | L5 |
| **Bayesian** | Hierarchical finishing and keeper models across multiple seasons (PyMC / NumPyro) | L4 |
| **Set pieces** | Corner analysis with 360 frames: delivery zones, runs, first-contact probability (inspired by TacticAI, 2024) | L4, L6 |
| **Computer vision** | From broadcast video to tracking data with SoccerNet: detection, tracking, pitch calibration | L6 |
| **Product** | A Streamlit (or Tableau/Power BI) app over the DuckDB warehouse for match reports and scouting | L3 |

**Level-up check (the real one).** Someone who has never met you reads your public
write-up and asks to talk. That's the bar.

---

## How I'd sequence your first 6 months

| Month | Levels | Output you keep |
|---|---|---|
| 1 | L1 + L2 | match report notebook for a match you love |
| 2 | L3 | the warehouse + a recruitment shortlist note |
| 3 | L4 | an xG model write-up with your own feature experiment |
| 4 | L5 | the Leicester 2015/16 player-value post |
| 5 | L6 | a pitch-control explainer for one goal (great for LinkedIn) |
| 6 | L7 | one frontier project, published with code |

After that: see **doc 03, Scaling roadmap**.
