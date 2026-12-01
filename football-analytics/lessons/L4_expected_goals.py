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
# # Level 4 · Expected goals: build, validate, interpret
# **Data: 16,779 shots from 664 matches** (`core` bundle).
#
# You will build three xG models of increasing sophistication and hold them to the professional
# standard: **grouped cross-validation, proper scoring rules, calibration, a commercial benchmark,
# and explanations.** Then you'll use xG to answer a question the media gets wrong every week:
# *is this player an elite finisher?*
#
# > **Coach:** this is the level where your evaluation-design background pays off. Treat an xG model
# > exactly like an AI system you'd sign off at work: what's the baseline, how is it validated, is it
# > calibrated, where does it fail, can you explain a single prediction?

# %%
import json
import warnings

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

from footlab import config, viz
from footlab.data import warehouse as wh
from footlab.geometry import GOAL_X, POST_LEFT_Y, POST_RIGHT_Y
from footlab.models import finishing, xg

warnings.filterwarnings("ignore")
pd.set_option("display.width", 170)
pd.set_option("display.max_columns", 30)

shots = xg.shot_table(wh.load_events())
nonpen = shots[shots["shot_type"] != "Penalty"].reset_index(drop=True)
print(f"{len(shots):,} shots ({len(nonpen):,} non-penalty), goal rate {shots['goal'].mean():.3f}")
print(f"penalty conversion: {shots.loc[shots['shot_type'] == 'Penalty', 'goal'].mean():.3f}")

# %% [markdown]
# ## 1. Start with the data, not the model
# Goal rate by distance. Every model is a smoothed version of this curve plus context.

# %%
X = xg.build_features(nonpen, freeze_frame=False)
bins = pd.cut(X["distance"], np.arange(0, 42, 3))
by_dist = nonpen.groupby(bins)["goal"].agg(["mean", "size"])
fig, ax = plt.subplots(figsize=(8, 4))
mids = [b.mid for b in by_dist.index]
ax.bar(mids, by_dist["mean"], width=2.6, color=viz.TEAM_A, edgecolor=viz.SURFACE)
ax.set_xlabel("Distance to goal centre (yards)")
ax.set_ylabel("Goal rate")
ax.set_title("Goal rate falls off a cliff with distance")
viz.subtitle(ax, "Non-penalty shots, 3-yard bins")
plt.show()

# %% [markdown]
# ## 2. Model 1: logistic regression on geometry
# `P(goal) = σ(β₀ + β₁·distance + β₂·angle + …)`: interpretable and a strong baseline. Our version adds
# `log(distance)` and a header flag.

# %%
m1 = xg.XGModel(kind="logit").fit(shots)
coef = pd.Series(m1.model.coef_[0], index=m1.columns)
print(coef.round(3))

# xG surface over the attacking half
gx, gy = np.meshgrid(np.linspace(60, 119.5, 120), np.linspace(0.5, 79.5, 80))
grid_shots = pd.DataFrame({"x": gx.ravel(), "y": gy.ravel(), "shot_body_part": "Right Foot", "shot_type": "Open Play"})
for c in ["shot_technique", "play_pattern", "shot_key_pass_id", "shot_freeze_frame"]:
    grid_shots[c] = None
for c in ["shot_first_time", "shot_one_on_one", "shot_open_goal", "shot_follows_dribble", "shot_aerial_won", "under_pressure"]:
    grid_shots[c] = False
surface = m1.predict(grid_shots).reshape(gx.shape)
p = viz.pitch(half=True, line_zorder=2)
fig, ax = p.draw(figsize=(8, 6))
im = ax.imshow(surface, extent=(60, 120, 80, 0), cmap=viz.SEQ_CMAP, vmin=0, vmax=0.6, zorder=1)
cs = ax.contour(gx, gy, surface, levels=[0.05, 0.1, 0.2, 0.4], colors=viz.INK_2, linewidths=0.8, zorder=3)
ax.clabel(cs, fmt="%.2f", fontsize=8)
ax.set_title("Model 1: xG of a right-footed open-play shot by location")
plt.show()

# %% [markdown]
# ## 3. Validation done properly: grouped cross-validation
# Shots from the same match share context (same keeper, same weather, same game state). A random split
# puts some of a match's shots in train and some in test, so the model "recognises" the match.
# **Group folds by `match_id`.** `xg.cross_val_predict` does this with `GroupKFold`.
#
# Scoring rules:
# * **log loss**: punishes confident mistakes; the main metric (lower is better)
# * **Brier score**: mean squared error of probabilities
# * **ROC AUC**: ranking only; ignores calibration, so never use it alone
# * **ECE**: average gap between predicted and observed rates across bins

# %%
variants = {
    "1 distance + angle (logistic)": lambda: xg.XGModel(kind="logit"),
    "2 + body part, assist, context (GBM)": lambda: xg.XGModel(kind="gbm", freeze_frame=False),
    "3 + freeze frame (GBM)": lambda: xg.XGModel(kind="gbm"),
}
oof = {name: xg.cross_val_predict(nonpen, mk) for name, mk in variants.items()}
rows = [{"model": k, **xg.evaluate(nonpen["goal"], v)} for k, v in oof.items()]
rows.append({"model": "StatsBomb xG (benchmark)", **xg.evaluate(nonpen["goal"], nonpen["shot_statsbomb_xg"])})
results = pd.DataFrame(rows).set_index("model")[["log_loss", "brier", "roc_auc", "ece", "xg_sum", "goals"]]
results.round(4)

# %% [markdown]
# **Analyst's reading.** Each step helps. The freeze-frame features (where the defenders and keeper
# are) close most of the gap to StatsBomb's commercial model, which is trained on far more data.
# All models are well calibrated (`xg_sum` ≈ `goals`, ECE < 0.01).

# %%
best = list(variants)[-1]
fig, ax = plt.subplots(figsize=(6, 5.5))
ax.plot([0, 0.6], [0, 0.6], color=viz.AXIS, lw=1)
for label, pr, c in [("footlab model 3", oof[best], viz.TEAM_A), ("StatsBomb xG", nonpen["shot_statsbomb_xg"], viz.TEAM_B)]:
    cal = xg.calibration_table(nonpen["goal"], pr, bins=12)
    ax.plot(cal["predicted"], cal["observed"], marker="o", lw=2, color=c, label=label)
ax.set_xlabel("Predicted")
ax.set_ylabel("Observed")
ax.set_title("Calibration (out-of-fold)")
ax.legend()
plt.show()

# %% [markdown]
# ## 4. Inside a single shot: the freeze frame
# Mbappé's 81st-minute volley in the final. The **shooting cone** is the triangle from the ball to the
# posts; defenders inside it block the goal.

# %%
s = shots[(shots["match_id"] == config.WC2022_FINAL_ID) & (shots["player"].str.contains("Mbapp"))
          & (shots["goal"] == 1) & (shots["shot_type"] == "Open Play")].iloc[0]
ff = pd.DataFrame(json.loads(s["shot_freeze_frame"]))
model3 = xg.XGModel(kind="gbm").fit(shots[~shots["match_id"].eq(config.WC2022_FINAL_ID)])
our = model3.predict(s.to_frame().T)[0]

p = viz.pitch(half=True)
fig, ax = p.draw(figsize=(8, 6))
ax.fill([s["x"], GOAL_X, GOAL_X], [s["y"], POST_LEFT_Y, POST_RIGHT_Y], color=viz.TEAM_B, alpha=0.15, zorder=1)
opp = ff[~ff["teammate"]]
p.scatter(opp["x"], opp["y"], ax=ax, s=110, color=viz.TEAM_A, edgecolor=viz.SURFACE, lw=1.5, zorder=3, label="Argentina")
mates = ff[ff["teammate"]]
p.scatter(mates["x"], mates["y"], ax=ax, s=110, color=viz.TEAM_B, edgecolor=viz.SURFACE, lw=1.5, zorder=3, label="France")
p.scatter(s["x"], s["y"], ax=ax, s=180, marker="*", color=viz.INK, zorder=4, label="Mbappé (shot)")
ax.legend(loc="lower left")
ax.set_title(f"Mbappé 81': our xG {our:.2f} vs StatsBomb {s['shot_statsbomb_xg']:.2f}")
plt.show()

contrib = model3.shap_values(s.to_frame().T).iloc[0].drop("base_value")
top = contrib.reindex(contrib.abs().sort_values(ascending=False).index).head(8)
pd.DataFrame({"feature": [xg.FEATURE_LABELS.get(i, i) for i in top.index], "log-odds contribution": top.values.round(2)})

# %% [markdown]
# **Reading SHAP.** Positive values push xG up from the baseline (the average shot), negative values push
# it down. The volley technique is the biggest negative: volleys are hard to keep on target. Our model says
# 0.04, StatsBomb 0.10. The models disagree on the size, but agree it was a low-probability chance. Mbappé
# scored it: elite execution *once*, which is not the same as elite finishing *always*.
#
# > When two good models disagree by 2.5× on one shot, that's normal. Single-shot xG is noisy; xG is
# > meant to be summed over many shots.

# %% [markdown]
# ## 5. Global explanation: what drives the model?

# %%
shap = model3.shap_values(nonpen.sample(5000, random_state=0)).drop(columns="base_value")
imp = shap.abs().mean().sort_values(ascending=False).head(12)
fig, ax = plt.subplots(figsize=(7, 5))
viz.ranked_bars([xg.FEATURE_LABELS.get(i, i) for i in imp.index], imp.values, ax=ax,
                highlight={xg.FEATURE_LABELS.get(i, i) for i in imp.index if i.startswith("ff_")},
                title="Mean |SHAP| (blue = freeze-frame features)", fmt="{:.2f}")
plt.show()

# %% [markdown]
# ## 6. Is finishing a skill? Shrinkage and reliability
# Raw "goals ÷ xG" over small samples is mostly noise. Two tools:
# 1. **Split-half reliability**: split each player's shots randomly in two; does overperformance in one
#    half predict the other? (1 = perfectly repeatable, 0 = pure noise.)
# 2. **Empirical Bayes**: model goals ~ Poisson(θ·xG), θ ~ Gamma; estimate the prior from everyone,
#    then each player's posterior shrinks towards the average in proportion to their sample size.

# %%
rel = finishing.split_half_reliability(nonpen)
print(f"split-half reliability of goals-minus-xG per shot (players with 40+ shots): {rel:.3f}")

by = nonpen.groupby("player_id").agg(goals=("goal", "sum"), xg=("shot_statsbomb_xg", "sum"), shots=("goal", "size"))
by = by[by["xg"] >= 3]
eb = finishing.shrink(by)
print("empirical-Bayes prior:", {k: round(v, 4) for k, v in eb.attrs["prior"].items() if k in ("mean", "sd")})

# %% [markdown]
# **The finding.** In this sample (mostly one Premier League season + tournaments) the data cannot
# detect *any* spread in finishing skill: the estimated prior standard deviation collapses to ~0.
# That doesn't prove finishing skill doesn't exist. Multi-season studies find a small, real effect.
# It proves that **one season is not enough to see it**. So we use an informative prior (sd = 0.15)
# to get honest intervals:

# %%
shr = finishing.shrink(by, prior_sd=0.15)
shr["name"] = wh.player_names().reindex(shr.index).values
shr.sort_values("raw_ratio", ascending=False)[["name", "shots", "goals", "xg", "raw_ratio", "posterior_mean", "ci_low", "ci_high"]].head(10).round(2)

# %% [markdown]
# Rashford's 8 goals from 3.2 xG (a 2.5× ratio) becomes a ~1.17× posterior with an interval that easily
# includes 1.0 (average). **That's the sentence to say on a podcast.**

# %% [markdown]
# ## 7. Your turn
# `exercises/level4.py` → `footlab progress --level 4`
#
# **Mini-project:** add *one* feature you believe in (rebound shots via `related_events`, a "big chance"
# proxy, shots after a cut-back…). Compare out-of-fold log loss **with and without** it on the same folds.
# Report negative results honestly. In industry, most feature ideas don't help.
