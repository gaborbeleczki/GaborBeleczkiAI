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
# # Level 1 · Event data fundamentals
# **Case study: World Cup 2022 final, Argentina 3–3 France (Argentina won on penalties).**
#
# By the end of this lesson you can:
# 1. load any StatsBomb match and explain its schema,
# 2. reason about the coordinate system and the clock,
# 3. draw a shot map and an xG race, and say whether the result reflected the chances.
#
# > **Coach:** read every markdown cell. The code is short on purpose; the *judgement* is the lesson.

# %%
import warnings

import matplotlib.pyplot as plt
import pandas as pd

from footlab import config, viz
from footlab.data import statsbomb as sb

warnings.filterwarnings("ignore")
pd.set_option("display.max_columns", 30)
pd.set_option("display.width", 160)

# %% [markdown]
# ## 1. What's in the open data?
# `competitions.json` is the catalogue. Each row is a competition-season you can download.

# %%
comps = sb.competitions()
print(f"{len(comps)} competition-seasons available")
comps[["competition_id", "season_id", "competition_name", "season_name", "match_available_360"]].tail(8)

# %% [markdown]
# ## 2. Find the final
# Matches are listed per competition-season. The World Cup 2022 is competition 43, season 106.

# %%
matches = sb.competition_matches("wc2022")
final = matches[matches["stage"] == "Final"]
final[["match_id", "match_date", "home_team", "away_team", "home_score", "away_score", "stadium"]]

# %% [markdown]
# ## 3. Load the events
# One row per event. `footlab` flattens StatsBomb's nested JSON: `{"type": {"id": 30, "name": "Pass"}}`
# becomes `type = "Pass"`, and pass details become `pass_length`, `pass_height`, `pass_recipient`, …

# %%
ev = sb.events(config.WC2022_FINAL_ID)
print(ev.shape)
ev[["index", "period", "minute", "second", "team", "player", "type", "x", "y", "end_x", "end_y", "outcome"]].head(12)

# %% [markdown]
# **Analyst's reading of these rows**
# * Rows 0–1 are `Starting XI` (lineups + formation), then `Half Start` events: metadata, not football.
# * A pass is followed by a `Ball Receipt*` and often a `Carry`. That's how StatsBomb chains possession:
#   *pass → receipt → carry → next pass*.
# * `outcome` is empty for a completed pass in the raw data. `footlab` fills it with `"Complete"` so
#   you never make the classic beginner mistake of counting completed passes as missing data.

# %%
ev["type"].value_counts().head(15)

# %% [markdown]
# ## 4. The coordinate system (the #1 source of bugs)
# * Pitch is **120 × 80**. `x` runs along the length, `y` across.
# * **Every event is recorded from the acting team's point of view**: the team doing the action
#   always attacks towards x = 120. A French defender's clearance and an Argentine shot both have
#   "their" goal at x = 120.
# * Consequence: to put two teams on one pitch you must *flip* one of them (`footlab.geometry.flip`).

# %%
shots = ev[(ev["type"] == "Shot") & (ev["period"] <= 4)]
shots.groupby("team")[["x", "y"]].mean().round(1)

# %% [markdown]
# Both teams' shots average x ≈ 100+: near *their* attacking goal, as expected.

# %% [markdown]
# ## 5. The clock
# * `period`: 1–2 normal time, 3–4 extra time, **5 = penalty shootout**.
# * `minute` runs continuously (the second half starts at 45), so stoppage time in the first half
#   overlaps with the start of the second. `footlab` adds `game_time = minute + second/60`.
# * Shootout kicks are recorded as `Shot` events in period 5. They're not open play, so we exclude them
#   from xG totals.

# %%
ev.groupby("period")["game_time"].agg(["min", "max", "count"]).round(1)

# %% [markdown]
# ## 6. Shots and xG
# StatsBomb provides `shot_statsbomb_xg`, the probability a shot is scored given its location, body
# part, assist type, defenders' positions and more. In Level 4 you'll build your own and compare.

# %%
names = sb.lineups(config.WC2022_FINAL_ID).set_index("player_id")["display_name"]
ev["player_short"] = ev["player_id"].map(names).fillna(ev["player"])
shots = ev[(ev["type"] == "Shot") & (ev["period"] <= 4)].copy()
cols = ["game_time", "team", "player_short", "shot_type", "shot_body_part", "shot_statsbomb_xg", "outcome"]
shots[cols].sort_values("shot_statsbomb_xg", ascending=False).head(10).round(3)

# %%
summary = shots.groupby("team").agg(
    shots=("id", "size"),
    goals=("outcome", lambda s: (s == "Goal").sum()),
    xg=("shot_statsbomb_xg", "sum"),
    npxg=("shot_statsbomb_xg", lambda s: s[shots.loc[s.index, "shot_type"] != "Penalty"].sum()),
)
summary.round(2)

# %% [markdown]
# **Analyst's reading.** Argentina created more (2.76 xG, 1.97 without penalties) than France (2.27 xG, but
# only 0.71 non-penalty). Three of France's goals came from two penalties and one Mbappé volley.
# A 3–3 draw was a generous outcome for France on chance quality. That's the kind of one-line
# conclusion a coach can use.

# %% [markdown]
# ## 7. Visualise: xG race and shot maps

# %%
fig, ax = plt.subplots(figsize=(10, 4.2))
viz.xg_race(ev, ["Argentina", "France"], ax=ax, title="World Cup 2022 final: cumulative xG")
viz.subtitle(ax, "Dots = goals. Shootout excluded.")
plt.show()

# %%
fig, axes = plt.subplots(1, 2, figsize=(12, 5))
for ax, team, color in zip(axes, ["Argentina", "France"], [viz.TEAM_A, viz.TEAM_B]):
    s = shots[shots["team"] == team]
    viz.shot_map(s, ax=ax, color=color, title=f"{team}: {len(s)} shots, {s['shot_statsbomb_xg'].sum():.2f} xG")
plt.show()

# %% [markdown]
# ## 8. A pass map for one player
# Messi's completed passes in the final. Every arrow is from Argentina's point of view, attacking right.

# %%
messi = ev[(ev["player_short"] == "Lionel Messi") & (ev["type"] == "Pass")]
p = viz.pitch()
fig, ax = p.draw(figsize=(9, 6))
done = messi["outcome"] == "Complete"
p.arrows(messi.loc[done, "x"], messi.loc[done, "y"], messi.loc[done, "end_x"], messi.loc[done, "end_y"],
         ax=ax, color=viz.TEAM_A, width=1.5, headwidth=4, alpha=0.8)
p.arrows(messi.loc[~done, "x"], messi.loc[~done, "y"], messi.loc[~done, "end_x"], messi.loc[~done, "end_y"],
         ax=ax, color=viz.MUTED, width=1.5, headwidth=4, alpha=0.8)
ax.set_title(f"Messi's passes: {done.sum()} completed (blue), {(~done).sum()} not (grey)")
plt.show()

# %% [markdown]
# ## 9. Your turn
# Open `exercises/level1.py`. Implement the functions, then run:
#
# ```bash
# footlab progress --level 1
# ```
#
# **Mini-project:** pick a World Cup 2022 match *you* remember (`sb.competition_matches("wc2022")`),
# make an xG race + shot maps, and write three sentences: did the result reflect the chances?
#
# **Level-up check:** can you explain (1) why both teams' shots have x > 90, (2) why a penalty is
# 0.78 xG, (3) why we drop period 5?
