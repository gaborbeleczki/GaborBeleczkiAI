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
# # Level 7 · Frontier and productisation
# This level is a **menu of portfolio projects** (see `docs/02-learning-path.md`). This lesson gives you
# working starting points for two of them:
#
# 1. **Tactics:** an unsupervised team-style taxonomy, including how to choose *k* honestly
# 2. **AI × analytics:** grounded LLM scouting reports, where the model writes and the data decides
#
# …and closes with how to take the lab from notebooks to a product.

# %%
import warnings

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from sklearn.cluster import KMeans
from sklearn.metrics import silhouette_score
from sklearn.preprocessing import StandardScaler

from footlab import metrics, scouting, viz
from footlab.data import warehouse as wh
from footlab.llm.scout_report import SYSTEM_PROMPT, build_brief

warnings.filterwarnings("ignore")
pd.set_option("display.width", 170)
pd.set_option("display.max_columns", 30)

# %% [markdown]
# ## 1. Team-style taxonomy
# One row per team per tournament, ten interpretable style features (possession, PPDA, field tilt,
# defensive height, directness, pass length, crossing, counters, set-piece reliance, high turnovers).

# %%
keys = ["wc2022", "euro2024", "euro2020", "copa2024", "afcon2023"]
ev = wh.load_events(keys)
style = scouting.team_style_table(ev, metrics.team_match_summary(ev))
style = style[style["matches"] >= 3].reset_index(drop=True)
print(style.shape)
style.sort_values("possession", ascending=False).head(6).round(2)

# %% [markdown]
# ### Choosing k: don't just pick a number that makes a nice chart
# Silhouette score: how much closer each team is to its own cluster than to the next one (higher = cleaner).
# Football styles are a continuum, so expect modest scores. That's a finding, not a failure.

# %%
features = list(scouting.STYLE_FEATURES)
Z = StandardScaler().fit_transform(style[features])
scores = {k: silhouette_score(Z, KMeans(n_clusters=k, n_init=20, random_state=0).fit_predict(Z)) for k in range(2, 9)}
fig, ax = plt.subplots(figsize=(6, 3.5))
ax.plot(list(scores), list(scores.values()), marker="o", color=viz.TEAM_A, lw=2)
ax.set_xlabel("k (number of clusters)")
ax.set_ylabel("silhouette score")
ax.set_title("How many team styles are there?")
plt.show()
{k: round(v, 3) for k, v in scores.items()}

# %%
# %% [markdown]
# k = 2 and k = 3 score almost identically, and both are low (≈0.2). We choose **k = 3**: equally
# well separated, and one more archetype is more useful to a coach than "possession vs not".

# %%
clustered, loadings, centers, var = scouting.style_clusters(style, k=3)
labels = scouting.describe_clusters(centers)
for c, name in labels.items():
    teams = clustered.loc[clustered["cluster"] == c].sort_values("possession", ascending=False)
    print(f"Cluster {c} · {name} (n={len(teams)}): " + ", ".join(teams["team"].head(8) + " " + teams["competition_key"].str.upper().head(8)))

# %% [markdown]
# **Analyst's reading.** Three styles emerge: possession-dominant teams (Spain, Germany, Portugal…),
# deep-block teams that concede territory, and direct, cross-heavy sides. Silhouette scores are low,
# because styles blend, so present clusters as *archetypes* with members near the boundary flagged,
# never as hard labels. Next step (your project): validate one cluster with video, and test whether
# style predicts results *after controlling for team strength* (xG difference).

# %% [markdown]
# ## 2. Grounded LLM scouting reports
# The pattern that makes generative AI trustworthy in analytics:
#
# ```
# verified numbers (footlab)  →  strict JSON brief  →  Claude drafts  →  analyst edits & signs off
# ```
# The brief below is exactly what the model sees: no hidden context, nothing to hallucinate from.

# %%
table = metrics.player_table(ev, wh.load_minutes(keys), wh.player_names(keys))
pid = table.index[table["name"].eq("Lamine Yamal")][0]
brief = build_brief(table, pid, competitions="WC 2022, Euro 2020, Euro 2024, Copa América 2024, AFCON 2023")
print(brief)

# %%
print(SYSTEM_PROMPT)

# %% [markdown]
# To generate the report (needs an Anthropic API key or `ant auth login`, and `uv pip install -e ".[llm]"`):
#
# ```python
# from footlab.llm.scout_report import write_report
# print(write_report(brief))
# ```
#
# **Your project (where your AI-PM skills shine): build an eval.**
# 1. Generate reports for 30 players.
# 2. Automatically check that every number in each report appears in its brief (regex the digits).
# 3. Have a human rate usefulness 1–5 on a rubric (accuracy, football insight, actionability).
# 4. Iterate on the system prompt; keep a changelog with scores. That's an evaluation programme in miniature.

# %% [markdown]
# ## 3. From notebooks to a product
# You now have a warehouse (`footlab build`), models (`scripts/showcase.py`), and a library. The natural next
# product is a small app: pick a match → report; pick a player → profile, similar players, LLM draft.
#
# * **Streamlit** sits directly on `footlab.data.warehouse.sql(...)` and the plotting functions in `footlab.viz`.
# * **Tableau / Power BI** connect to the Parquet files or a DuckDB/MotherDuck database. Your existing skills apply.
# * See `docs/03-scaling-roadmap.md` for the pipeline, cloud and AI-native stages.
#
# ## 4. Other frontier projects (pick one)
# * **SkillCorner open data** (10 A-League 2024/25 matches with broadcast tracking, dynamic events and EPV):
#   compare your Level 6 pitch control with their pressure and EPV columns.
# * **Graph neural networks** on tracking frames (`unravelsports`): predict the pass receiver.
# * **Sequence models**: a small transformer over SPADL actions predicting the next action type.
# * **Bayesian multi-season finishing**: extend Level 4 with Understat data and a hierarchical model.
# * **Corners with 360 frames**: delivery zones and first-contact probability (inspired by TacticAI).
