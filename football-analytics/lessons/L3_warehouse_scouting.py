# ---
# jupyter:
#   jupytext:
#     text_representation:
#       extension: .py
#       format_name: percent
#   kernelspec:
#     display_name: Python 3
#     language: python
#     name: python3
# ---

# %% [markdown]
# # Level 3 · Scale it: warehouse, SQL, data quality and scouting
# **Data: the `core` bundle: 664 matches, 2.3M events, 7 competitions** (`footlab build --bundle core`).
#
# Two skills that separate hobbyists from professionals:
# 1. **Working at scale**: a columnar warehouse you can query in SQL in milliseconds, with
#    data-quality checks you trust.
# 2. **Scouting with data**: profiles, percentiles within position groups, similarity search,
#    always ending in "what to check on video".
#
# > **Coach:** with your Tableau/Alteryx/Snowflake background, this is home turf. The new part is
# > football-specific *definitions* and the discipline of position-relative comparison.

# %%
import time
import warnings

import matplotlib.pyplot as plt
import pandas as pd

from footlab import metrics, scouting, viz
from footlab.data import warehouse as wh

warnings.filterwarnings("ignore")
pd.set_option("display.width", 170)
pd.set_option("display.max_columns", 30)

# %% [markdown]
# ## 1. The warehouse: raw JSON → Parquet → DuckDB views
# `footlab build` downloaded raw JSON once, flattened it with the Level 1 code, and wrote one Parquet
# file per competition and table. DuckDB then exposes **views** over those files: no copy, no server.

# %%
print("Built competitions:", wh.built_keys())
t0 = time.time()
overview = wh.sql("""
    SELECT m.competition, m.season,
           COUNT(DISTINCT e.match_id)                                         AS matches,
           COUNT(*)                                                           AS events,
           COUNT(*) FILTER (WHERE e.type = 'Shot' AND e.period <= 4)          AS shots,
           ROUND(SUM(e.shot_statsbomb_xg) FILTER (WHERE e.period <= 4), 1)    AS xg
    FROM events e JOIN matches m USING (match_id)
    GROUP BY ALL ORDER BY matches DESC
""")
print(f"query over {overview['events'].sum():,} events took {time.time() - t0:.2f}s")
overview

# %% [markdown]
# ## 2. SQL for football questions
# Views available: `events`, `shots`, `passes`, `matches`, `minutes`, `lineups`, `frames_360`, `team_match`.
# Question: **Premier League 2015/16 table by expected goal difference.** Was Leicester's title a fluke?

# %%
pl_table = wh.sql("""
    WITH tm AS (
        SELECT t.match_id, t.team, t.xg, t.goals,
               o.xg AS xga, o.goals AS ga
        FROM team_match t
        JOIN team_match o ON o.match_id = t.match_id AND o.team <> t.team
        WHERE t.competition_key = 'pl1516'
    )
    SELECT team,
           COUNT(*) AS played,
           SUM(CASE WHEN goals > ga THEN 3 WHEN goals = ga THEN 1 ELSE 0 END) AS points,
           SUM(goals) - SUM(ga)               AS goal_diff,
           ROUND(SUM(xg) - SUM(xga), 1)       AS xg_diff
    FROM tm GROUP BY team ORDER BY points DESC
""")
pl_table.head(10)

# %% [markdown]
# **Analyst's reading.** Leicester top the table with a solid +20 xG difference, but **four other teams
# had a better one**: Arsenal (+31.5), Tottenham (+26.8), Manchester City (+25.5) and Liverpool (+20.3).
# Leicester's title was real (no xG fluke: they were a top-five team on chances) *and* their margin
# was helped by converting and defending above expectation. That nuance is what good analysis sounds like.
#
# > Note: this query shows Leicester on **80** points; the official total is **81**. `team_match` counts
# > shots that scored, and StatsBomb records **own goals** as separate events (`Own Goal For`). A one-point
# > gap is exactly the kind of thing a data-quality check should explain, which leads to…

# %% [markdown]
# ## 3. Data-quality checks (do this before every analysis)
# Professionals test their data like code. Three checks:

# %%
# (a) do event goals (shots + own goals) match the official scoreline?
dq = wh.sql("""
    WITH g AS (
        SELECT match_id, team,
               COUNT(*) FILTER (WHERE type = 'Shot' AND outcome = 'Goal' AND period <= 4)
             + COUNT(*) FILTER (WHERE type = 'Own Goal For') AS goals
        FROM events GROUP BY ALL
    )
    SELECT m.competition_key, COUNT(*) AS matches,
           SUM(CASE WHEN COALESCE(h.goals,0) = m.home_score AND COALESCE(a.goals,0) = m.away_score THEN 1 ELSE 0 END) AS consistent
    FROM matches m
    LEFT JOIN g h ON h.match_id = m.match_id AND h.team = m.home_team
    LEFT JOIN g a ON a.match_id = m.match_id AND a.team = m.away_team
    GROUP BY ALL ORDER BY 1
""")
dq

# %%
# (b) minutes: each team should have ~11 x match length (fewer after red cards)
mins = wh.load_minutes()
per_team = mins.groupby(["match_id", "team"])["minutes"].sum()
print((per_team / 11).describe().round(1))

# %%
# (c) coordinates inside the pitch?
bad = wh.sql("SELECT COUNT(*) AS n FROM events WHERE x < 0 OR x > 120 OR y < 0 OR y > 80")
print("events outside the pitch:", int(bad['n'].iloc[0]))

# %% [markdown]
# **Reading the checks.** (a) Once own goals are added, every match's events reproduce the official
# score, so the 80-vs-81 gap above is explained. (b) Median ≈ 94.5 minutes per player slot: normal time
# plus stoppage; the max (≈126) is extra time, the min (≈82) is a team that had players sent off.
# (c) A handful of events out of 2.3M sit outside the pitch: log it, clip or drop, move on.
# Write these checks once; run them on every new data load (doc 03, Stage 3).

# %% [markdown]
# ## 4. Player profiles across five international tournaments
# Tournaments are short, so we pool five of them (each player-tournament counts once per player id) and
# use a 270-minute minimum.

# %%
keys = ["wc2022", "euro2024", "euro2020", "copa2024", "afcon2023"]
ev = wh.load_events(keys)
table = metrics.player_table(ev, wh.load_minutes(keys), wh.player_names(keys), min_minutes=270)
print(table.shape)
table["position_group"].value_counts()

# %% [markdown]
# ## 5. Percentiles *within* position groups
# A centre-back with 2 key passes per 90 is extraordinary; a winger with 2 is ordinary. Percentiles
# must be computed against the right reference group.

# %%
metrics_w = scouting.ROLE_METRICS["W"]
pct = scouting.percentiles(table, metrics_w)
wingers = table[table["position_group"] == "W"].join(pct, rsuffix="_pct")
wingers.sort_values("xa_pct", ascending=False)[["name", "team", "minutes", "xa", "xa_pct", "key_passes", "key_passes_pct"]].head(8).round(2)

# %% [markdown]
# Notice the top of this list: Pablo Sarabia with 274 minutes, barely above the threshold. Lamine Yamal's
# 98th percentile over 517 minutes is far more trustworthy. **Always show minutes next to a percentile.**

# %%
yamal = table.index[table["name"].eq("Lamine Yamal")][0]
musiala = table.index[table["name"].eq("Jamal Musiala")][0]
fig, ax = scouting.radar(table, yamal, compare_id=musiala, title="Lamine Yamal vs Jamal Musiala")
plt.show()

# %% [markdown]
# **Radar pitfalls** (say these out loud when you present one): the metrics chosen define the
# story; adjacent metrics that correlate exaggerate area; percentiles hide *how far* apart players are;
# and 500 tournament minutes is a small sample.

# %% [markdown]
# ## 6. "Find me the next …": similarity search
# Steps: z-score each metric within the position group → PCA (keeps 90% of variance, removes
# redundancy) → cosine similarity. It returns *stylistic* neighbours, not necessarily *equally good* players.

# %%
sims = scouting.similar_players(table, yamal, n=8)
sims[["name", "team", "minutes", "similarity"]].round(3)

# %% [markdown]
# ## 7. Your turn
# `exercises/level3.py` → `footlab progress --level 3` (SQL, data quality, percentiles, similarity).
#
# **Mini-project (recruitment brief):** *"We need a ball-progressing centre-back from the Euros or World
# Cup."* Define 5–8 metrics with a one-line reason each, produce a shortlist of 5 with radars, and list
# three things to verify on video. Keep it to one page. That's what a sporting director reads.
