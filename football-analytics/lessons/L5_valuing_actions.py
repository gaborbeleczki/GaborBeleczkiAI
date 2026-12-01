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
# # Level 5 · Valuing actions: Expected Threat (xT) and VAEP
# xG only values the *last* action of an attack. But Kanté's interception, De Bruyne's through ball and
# Mahrez's dribble all made goals more likely. **Possession-value models** credit them.
#
# | | xT (Singh, 2018) | VAEP (Decroos et al., 2019) |
# |---|---|---|
# | values | passes & carries | every on-ball action |
# | by | where the ball moves (zone → zone) | full context of the last 3 actions |
# | method | Markov chain, value iteration | two gradient-boosted classifiers |
# | defence | invisible | P(concede) captures it (partly) |
# | strength | transparent, few assumptions | rich, rates all players |
#
# > **Coach:** these are the models clubs use (in commercial form) for recruitment shortlists. Learn
# > their blind spots as well as their outputs. That's what earns trust in the room.

# %%
import warnings

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

from footlab import viz
from footlab.data import warehouse as wh
from footlab.models import vaep
from footlab.models.xg import evaluate
from footlab.models.xt import ExpectedThreat

warnings.filterwarnings("ignore")
pd.set_option("display.width", 170)
pd.set_option("display.max_columns", 30)

# %% [markdown]
# ## Part A · Expected Threat
# ### 1. The idea in one equation
# For a ball in zone *z*: **xT(z) = s(z)·g(z) + m(z)·Σ T(z→z′)·xT(z′)**
# shoot now (probability *s*, scoring *g*), or move it (probability *m*) to wherever moves from *z* go (*T*),
# and inherit *that* zone's threat. Solve by iterating from xT = 0.

# %%
cols = ["match_id", "competition_key", "period", "type", "x", "y", "end_x", "end_y", "outcome",
        "pass_type", "shot_type", "player_id", "team"]
ev = wh.load_events(columns=cols)
model = ExpectedThreat(nx=16, ny=12).fit(ev)
print(f"converged after {len(model.history) - 1} iterations; max xT = {model.grid.max():.3f}")

fig, axes = plt.subplots(1, 4, figsize=(18, 3.6))
for ax, k in zip(axes, [1, 2, 5, len(model.history) - 1]):
    viz.grid_surface(model.history[k], ax=ax, vmin=0, vmax=model.grid.max(), title=f"iteration {k}")
plt.show()

# %% [markdown]
# Iteration 1 = "shoot from here" only. Each iteration lets threat flow back one more move. By the end, the
# edge of the box is valuable because good things happen *next*.

# %%
fig, ax = plt.subplots(figsize=(10, 6.6))
viz.grid_surface(model.grid, ax=ax, annotate=True, colorbar_label="xT", title="Converged xT grid")
plt.show()

# %% [markdown]
# ### 2. Rating players with xT
# A successful pass/carry earns `xT(end) − xT(start)`. Sum per player, per 90.

# %%
ev["xt_added"] = model.rate(ev)
mins = wh.load_minutes()
names = wh.player_names()
pl = ev[ev["competition_key"] == "pl1516"]
m = mins[mins["competition_key"] == "pl1516"].groupby("player_id")["minutes"].sum()
xt90 = (pl.groupby("player_id")["xt_added"].sum() / m * 90)[m >= 1500].sort_values(ascending=False)
pd.DataFrame({"name": names.reindex(xt90.index).values, "xT/90": xt90.values.round(3)}, index=xt90.index).head(10)

# %% [markdown]
# Payet, Özil, De Bruyne: the league's creators. Note who's missing: strikers (they *finish* threat,
# rather than move it) and defenders (xT gives a tackle zero).

# %% [markdown]
# ## Part B · VAEP
# ### 3. Events → SPADL actions
# SPADL is a provider-independent action language: every action has a type, result, body part, start and end.
# Converting StatsBomb → SPADL is the same pattern you'd use for Wyscout or Opta.
# To keep this lesson fast we train on the three biggest tournaments (~360k actions);
# `scripts/showcase.py` trains on all 1.36M.

# %%
keys = ["wc2022", "euro2024", "euro2020"]
events = wh.load_events(keys)
actions = vaep.to_actions(events)
print(f"{len(events):,} events -> {len(actions):,} actions")
actions["type_name"].value_counts().head(10)

# %% [markdown]
# ### 4. Labels and features
# * `scores`: does the acting team score within the next 10 actions? `concedes`: do they concede?
# * Features describe the current action and the two before it. Previous actions by the *other* team are
#   mirrored into the current team's view, so x = 110 always means "near the goal we attack".

# %%
y = vaep.labels(actions)
X = vaep.features(actions)
print(X.shape, "| positive rates:", y.mean().round(4).to_dict())

# %% [markdown]
# ### 5. Train, then check what matters most for rare events: calibration of the mean
# Only ~1% of actions are followed by a goal within 10 actions. **A flexible model memorises those
# positives and then under-predicts on new matches.** This exact bug happened while building this lab:
# with 63 leaves the held-out mean P(scores) was *half* the true rate. The fix was strong regularisation
# (15 leaves, ≥300 samples per leaf). The check that caught it is below: compare predicted sum to actual.

# %%
probs = vaep.fit_predict(X, y, actions["match_id"], n_splits=3)
for target, col in [("scores", "p_scores"), ("concedes", "p_concedes")]:
    r = evaluate(y[target], probs[col])
    print(f"{target:9s} predicted {r['xg_sum']:7.1f} vs actual {r['goals']:5d} | AUC {r['roc_auc']:.3f} | log loss {r['log_loss']:.4f}")

# %% [markdown]
# ### 6. Values and ratings

# %%
vals = vaep.value(actions, probs)
actions = pd.concat([actions, probs, vals], axis=1)
actions.groupby("type_name")["vaep_value"].agg(["mean", "sum", "count"]).sort_values("sum", ascending=False).round(4)

# %%
tmins = wh.load_minutes(keys).groupby("player_id")["minutes"].sum()
r = actions.groupby("player_id")[["offensive_value", "defensive_value", "vaep_value"]].sum().join(tmins)
r = r[r["minutes"] >= 400]
r["vaep90"] = r["vaep_value"] / r["minutes"] * 90
r["name"] = names.reindex(r.index).values
r.sort_values("vaep90", ascending=False)[["name", "minutes", "offensive_value", "defensive_value", "vaep90"]].head(12).round(3)

# %% [markdown]
# ### 7. Read the leaderboard critically (the pro skill)
# The full-data run (`reports/results/vaep_top_pl1516.csv`) ranks Payet, Mahrez, Agüero, De Bruyne,
# Tadić, Coutinho, Özil… sensible. But **Kasper Schmeichel is 8th**, almost entirely from *defensive*
# value. Why? Look at the action types: after an opponent's missed shot, the goalkeeper's goal kick
# "reduces the danger", so VAEP credits whoever acts when danger dissipates. That's a known blind spot,
# not a revelation about Schmeichel. Other blind spots:
# * off-ball work (runs, positioning, pressing without a tackle) is invisible
# * the 10-action horizon favours actions close to goal
# * tournament samples (400–700 minutes) produce noisy leaderboards
#
# ### 8. xT vs VAEP: do they agree?

# %%
pl_all = pd.read_csv("reports/results/vaep_top_pl1516.csv")
xt_top = set(xt90.head(25).index)
both = pl_all[pl_all["player_id"].isin(xt_top)]
print(f"{len(both)} of VAEP's top 25 are also in xT's top 25 (PL 2015/16):")
print(", ".join(both["name"].head(12)))

# %% [markdown]
# ## 9. Your turn
# `exercises/level5.py` → `footlab progress --level 5`
#
# **Mini-project: "Leicester 2015/16: who mattered most?"** Compare Vardy, Mahrez, Kanté, Drinkwater
# and Schmeichel on xT/90, offensive VAEP/90 and defensive VAEP/90. Then write the paragraph a sporting
# director needs: what each metric says, and what none of them can see (Kanté's ground covered).
