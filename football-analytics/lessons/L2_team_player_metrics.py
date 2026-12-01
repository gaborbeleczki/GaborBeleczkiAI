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
# # Level 2 · Team and player performance metrics
# **Data: all 64 matches of the 2022 World Cup** (`footlab build --bundle starter`).
#
# You'll learn the metrics analysts report first, and, more importantly, the *definition
# choices* behind each one:
#
# | Metric | Question it answers |
# |---|---|
# | per 90 | how productive is a player, independent of minutes? |
# | progressive actions | who moves the ball towards goal? |
# | PPDA | how intensely does a team press? |
# | field tilt | who controls territory? |
# | pass network | what is a team's shape and who connects it? |
# | xG chain / buildup | who is involved in dangerous possessions, beyond shooters? |

# %%
import warnings

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

from footlab import config, metrics, viz
from footlab.data import warehouse as wh

warnings.filterwarnings("ignore")
pd.set_option("display.width", 160)
pd.set_option("display.max_columns", 30)

ev = wh.load_events(["wc2022"])
minutes = wh.load_minutes(["wc2022"])
names = wh.player_names(["wc2022"])
print(f"{ev['match_id'].nunique()} matches, {len(ev):,} events")

# %% [markdown]
# ## 1. Why per 90 (and why a minutes threshold)
# Mbappé played ~650 minutes, many squad players under 100. Totals compare *playing time*.
# Per-90 compares *rates*, but rates from tiny samples are wild (one shot in 12 minutes = 7.5 shots/90).
# The convention: **per 90, with a minimum of ~3 full matches** (270 min) for a tournament,
# ~900–1,800 for a league season.

# %%
totals = metrics.player_totals(ev)
mins = minutes.groupby("player_id")["minutes"].sum()
raw = totals[["shots", "npxg"]].join(mins).assign(name=lambda d: d.index.map(names))
raw["npxg_p90"] = raw["npxg"] / raw["minutes"] * 90
print("Top npxG/90 with NO minutes filter:")
display(raw.sort_values("npxg_p90", ascending=False).head(5).round(2))
print("…and with a 270-minute filter:")
display(raw[raw["minutes"] >= 270].sort_values("npxg_p90", ascending=False).head(5).round(2))

# %% [markdown]
# Without the filter, the leaderboard is substitutes who got one chance. With it, you see Lautaro
# Martínez (0.70 npxG/90 and zero non-penalty goals, the most wasteful striker of the tournament)
# and Giroud.

# %% [markdown]
# ## 2. Progressive actions: definitions matter
# `footlab`'s definition (see `metrics.is_progressive`): a completed pass or carry that ends
# **≥25% closer to the goal centre and in the opponent half**, *or* enters the box; corners excluded.
# Other public definitions use "10 yards towards goal" or "from the furthest point in the last six
# passes". None is right; **yours must be stated**.

# %%
play = ev[ev["period"] <= 4].copy()
play["progressive"] = metrics.is_progressive(play)
p = play[play["type"].isin(["Pass", "Carry"])]
print("Share of completed passes/carries that are progressive:",
      round(p.loc[p["type"].eq("Carry") | p["outcome"].eq("Complete"), "progressive"].mean(), 3))
ex = p[p["progressive"] & p["type"].eq("Pass")].sample(40, random_state=1)
pitch = viz.pitch()
fig, ax = pitch.draw(figsize=(9, 6))
pitch.arrows(ex["x"], ex["y"], ex["end_x"], ex["end_y"], ax=ax, color=viz.TEAM_A, width=1.5, headwidth=4)
ax.set_title("40 random progressive passes (attacking left to right)")
plt.show()

# %% [markdown]
# ## 3. Team metrics: possession, PPDA, field tilt
# * **Possession** here = share of passes (a common proxy; time-based possession needs clock data).
# * **PPDA** = opponent passes in their own 60% ÷ our defensive actions there. *Lower = more pressing.*
# * **Field tilt** = our share of all final-third passes in the match. *Territory.*

# %%
tm = metrics.team_match_summary(ev)
final = tm[tm["match_id"] == config.WC2022_FINAL_ID]
final[["team", "goals", "xg", "npxg", "shots", "possession", "ppda", "field_tilt", "progressive_actions", "box_entries"]].round(2)

# %%
teams = tm.groupby("team")[["xg", "xg_against", "possession", "ppda", "field_tilt"]].mean()
teams["xg_diff"] = teams["xg"] - teams["xg_against"]
teams.sort_values("xg_diff", ascending=False).head(10).round(2)

# %%
fig, ax = plt.subplots(figsize=(7.5, 6.5))
ax.scatter(teams["possession"] * 100, teams["ppda"], s=55, color=viz.MUTED, edgecolor=viz.SURFACE, lw=1.5)
for t in ["Spain", "Germany", "Argentina", "France", "Morocco", "Japan", "Croatia", "England", "Brazil"]:
    r = teams.loc[t]
    ax.scatter(r["possession"] * 100, r["ppda"], s=65, color=viz.HIGHLIGHT, edgecolor=viz.SURFACE, lw=1.5, zorder=3)
    ax.annotate(t, (r["possession"] * 100, r["ppda"]), xytext=(5, 3), textcoords="offset points", fontsize=8)
ax.invert_yaxis()
ax.set_xlabel("Possession (% of passes)")
ax.set_ylabel("PPDA (inverted: up = more pressing)")
ax.set_title("World Cup 2022: control vs pressing")
plt.show()

# %% [markdown]
# **Analyst's reading.** Spain dominated the ball (75%) and pressed hard, yet went out in the last 16.
# Morocco and Japan sat low with little possession and reached the semi-final and last 16. Style ≠
# success in a 7-match tournament. Correlation with results needs far more matches (that's Level 3's
# warehouse).

# %% [markdown]
# ## 4. Pass networks
# Average position of each player (where they passed *and* received) until the first substitution;
# lines = number of completed passes between the pair.

# %%
final_ev = ev[ev["match_id"] == config.WC2022_FINAL_ID].copy()
final_ev["short"] = final_ev["player_id"].map(names).fillna(final_ev["player"])
fig, axes = plt.subplots(1, 2, figsize=(16, 5.8))
for ax, team, c in zip(axes, ["Argentina", "France"], [viz.TEAM_A, viz.TEAM_B]):
    nodes, edges = metrics.pass_network(final_ev, team)
    short = final_ev.drop_duplicates("player").set_index("player")["short"]
    nodes["label"] = nodes["player"].map(short).map(viz.short_name)
    viz.pass_network(nodes, edges, ax=ax, color=c, title=f"{team} (until first substitution)")
plt.show()

# %% [markdown]
# **Analyst's reading.** Argentina's network is dense and central: De Paul–Messi on the right,
# Enzo Fernández as the hub. France's is stretched: Lloris → Giroud long balls, few links into Mbappé.
# Watch the match video next to this: France made two substitutions before half-time, so their
# window is short, which is the limit of "until first sub".

# %% [markdown]
# ## 5. Player profiles: creators, progressors, and xG chain
# `metrics.player_table` builds per-90 profiles with a position group and a minutes filter.

# %%
table = metrics.player_table(ev, minutes, names, min_minutes=270)
cols = ["name", "team", "position_group", "minutes", "npxg", "xa", "key_passes", "progressive_passes",
        "progressive_carries", "xg_chain", "xg_buildup"]
print("Top chance creators (xA per 90):")
display(table.sort_values("xa", ascending=False)[cols].head(8).round(2))
print("Top deep contributors (xG buildup per 90, CMs and CBs):")
display(table[table["position_group"].isin(["CM", "CB"])].sort_values("xg_buildup", ascending=False)[cols].head(8).round(2))

# %%
top = table[table["position_group"].isin(["W", "AM", "ST"])].sort_values("progressive_carries", ascending=False).head(12)
fig, ax = plt.subplots(figsize=(7, 5))
viz.ranked_bars(top["name"] + " (" + top["team"] + ")", top["progressive_carries"], ax=ax,
                highlight={top["name"].iloc[0] + " (" + top["team"].iloc[0] + ")"},
                title="Progressive carries per 90: attackers", fmt="{:.1f}")
viz.subtitle(ax, "World Cup 2022, min. 270 minutes")
plt.show()

# %% [markdown]
# ## 6. Your turn
# `exercises/level2.py` → `footlab progress --level 2`
#
# **Mini-project:** "Who were the World Cup's most complete midfielders?" Choose 6 metrics, justify each
# in one line, filter to CMs with ≥270 minutes, and show a top 5. Then: what would you check on video?
