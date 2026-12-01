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
# # Level 6 · Tracking data: movement, space and control
# **Data: Metrica Sports sample game 2**: 22 players + ball at 25 frames per second (`footlab metrica`).
#
# Event data sees ~3,500 moments per match. Tracking sees **~140,000 frames**, including everything
# off the ball: runs, distances, the shape of the press, the space behind it. Plan for the lesson:
#
# 1. load, orient and sanity-check tracking data
# 2. velocities and physical output
# 3. space control in three steps: **Voronoi → time-to-intercept → Spearman pitch control**
# 4. value the space with your Level 5 xT surface (an EPV-style idea)

# %%
import time
import warnings

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from matplotlib.colors import LinearSegmentedColormap

from footlab import config, viz
from footlab.data import metrica
from footlab.models.xt import ExpectedThreat
from footlab.tracking import kinematics
from footlab.tracking import pitch_control as pc

warnings.filterwarnings("ignore")
pd.set_option("display.width", 170)

tr = metrica.tracking(2)
ev = metrica.events(2)
print(tr.shape, "| frames per second:", metrica.FPS, "| minutes:", round(len(tr) / metrica.FPS / 60, 1))
tr.iloc[:3, :8]

# %% [markdown]
# ## 1. Orientation: the bug that ruins tracking analyses
# Teams swap ends at half-time. `footlab` normalises so the **home team always attacks towards x = 106**.
# Never trust it: check it. The home goalkeeper should sit near x = 0 in both halves.

# %%
gk = metrica.goalkeeper(tr, "home")
tr.groupby("Period")[[f"{gk}_x"]].mean().round(1)

# %%
pitch = viz.tracking_pitch()
fig, ax = pitch.draw(figsize=(9, 6))
f = tr.iloc[5000]
for team, c in (("Home", viz.TEAM_A), ("Away", viz.TEAM_B)):
    ids = [p for p in metrica.players(tr, team) if not np.isnan(f[f"{p}_x"])]
    pitch.scatter([f[f"{p}_x"] for p in ids], [f[f"{p}_y"] for p in ids], ax=ax, s=90, color=c,
                  edgecolor=viz.SURFACE, lw=1.5, zorder=3)
pitch.scatter(f["ball_x"], f["ball_y"], ax=ax, s=40, color=viz.INK, zorder=4)
ax.set_title(f"One frame (t = {f['time']:.1f}s): blue = home attacking →, orange = away")
plt.show()

# %% [markdown]
# ## 2. Velocities: why smoothing matters
# Differentiating raw positions amplifies measurement noise. Compare raw speed with a Savitzky–Golay
# smoothed version for one player over 20 seconds.

# %%
tv = kinematics.add_velocities(tr)
player = "Home_6"
seg = slice(10000, 10500)
raw_speed = np.hypot(tr[f"{player}_x"].diff(), tr[f"{player}_y"].diff()) * metrica.FPS
fig, ax = plt.subplots(figsize=(10, 3.5))
t = tr["time"].iloc[seg]
ax.plot(t, raw_speed.iloc[seg], color=viz.MUTED, lw=1, label="raw (frame-to-frame)")
ax.plot(t, tv[f"{player}_speed"].iloc[seg], color=viz.TEAM_A, lw=2, label="Savitzky–Golay smoothed")
ax.axhline(kinematics.SPRINT_THRESHOLD, color=viz.AXIS, lw=1)
ax.text(t.iloc[0], kinematics.SPRINT_THRESHOLD + 0.2, "sprint threshold 7 m/s", fontsize=8, color=viz.INK_2)
ax.set_xlabel("time (s)")
ax.set_ylabel("speed (m/s)")
ax.set_title(f"{player}: raw vs smoothed speed")
ax.legend(loc="upper right")
plt.show()

# %% [markdown]
# Metrica's sample is already fairly clean, so the gap here is modest: small spikes at ~412 s and ~419 s.
# On raw provider feeds (or broadcast tracking) the raw line is far noisier, and unsmoothed speeds
# inflate sprint counts badly. Smoothing also caps physically impossible values (> 12 m/s).

# %%
phys = kinematics.physical_summary(tv)
phys.round(2).head(12)

# %% [markdown]
# **Sanity check like a pro:** outfield players 9–12 km, goalkeepers ~3.5 km, top speeds 27–32 km/h.
# If you see 15 km or 45 km/h, something is wrong (units, orientation, or unsmoothed velocities).

# %% [markdown]
# ## 3. Space control, step by step
# We study the moment of the assist for the home team's first goal.

# %%
goals = ev[(ev["type"] == "SHOT") & ev["subtype"].str.contains("GOAL", na=False) & ~ev["subtype"].str.contains("OUT", na=False)]
g = goals.iloc[0]
prev = ev.iloc[: ev.index.get_loc(g.name)]
assist = prev[(prev["type"] == "PASS") & (prev["team"] == g["team"])].iloc[-1]
frame = tv.loc[int(assist["start_frame"])]
print(f"goal by {g['team']} at {g['start_time'] / 60:.1f} min; assist frame {int(assist['start_frame'])}")

# %% [markdown]
# **Step 1 · Voronoi:** each location belongs to the nearest player.
# **Step 2 · Time-to-intercept:** each location belongs to whoever *arrives first*, given a 0.7 s reaction
# (continuing on current velocity) and a 5 m/s top speed.
# **Step 3 · Spearman pitch control:** arrival times are uncertain (σ = 0.45 s) and control is gained at a
# rate λ once players arrive; integrate to get a *probability* of control.

# %%
V, xs, ys = pc.voronoi_control(frame, "Home", n_x=60)

params = pc.PCParams()
gxx, gyy = np.meshgrid(xs, ys)
targets = np.column_stack([gxx.ravel(), gyy.ravel()])
_, hp, hv = pc._team_state(frame, "Home")
_, ap, av = pc._team_state(frame, "Away")
tti_home = pc.time_to_intercept(hp, hv, targets, params).min(1)
tti_away = pc.time_to_intercept(ap, av, targets, params).min(1)
TTI = (tti_home < tti_away).astype(float).reshape(gxx.shape)

t0 = time.time()
P, _, _ = pc.pitch_control(frame, "Home", n_x=60)
print(f"Spearman pitch control for {P.size:,} locations in {time.time() - t0:.2f}s")

cmap = LinearSegmentedColormap.from_list("pc", [viz.TEAM_B, "#fbe3d6", "#efefef", "#d6e6fa", viz.TEAM_A])
fig, axes = plt.subplots(1, 3, figsize=(20, 5))
for ax, surf, title in [(axes[0], V, "1 · Voronoi"), (axes[1], TTI, "2 · Time-to-intercept"),
                        (axes[2], P, "3 · Spearman pitch control")]:
    p = viz.tracking_pitch(line_zorder=2)
    p.draw(ax=ax)
    ax.imshow(surf, extent=(0, 106, 0, 68), origin="lower", cmap=cmap, vmin=0, vmax=1, alpha=0.8, zorder=1, aspect="auto")
    for team, c in (("Home", viz.TEAM_A), ("Away", viz.TEAM_B)):
        ids = [q for q in metrica.players(tv, team) if not np.isnan(frame[f"{q}_x"])]
        px = np.array([frame[f"{q}_x"] for q in ids]); py = np.array([frame[f"{q}_y"] for q in ids])
        vx = np.array([np.nan_to_num(frame[f"{q}_vx"]) for q in ids]); vy = np.array([np.nan_to_num(frame[f"{q}_vy"]) for q in ids])
        ax.quiver(px, py, vx, vy, color=c, scale_units="xy", scale=1, width=0.003, zorder=3)
        ax.scatter(px, py, s=60, color=c, edgecolor=viz.SURFACE, lw=1.2, zorder=4)
    ax.scatter(frame["ball_x"], frame["ball_y"], s=35, color=viz.INK, zorder=5)
    ax.set_title(title)
plt.show()

# %% [markdown]
# **Analyst's reading.** Voronoi gives the home side almost the whole pitch because the away team is
# packed in its box. Time-to-intercept already shrinks that: players sprinting *away* from a zone lose
# it. Spearman adds uncertainty, so contested areas turn grey instead of flipping colour.
# The reference implementation loops over cells in Python; `footlab` solves the whole grid with NumPy
# broadcasting, fast enough to run on every frame of a match.

# %% [markdown]
# ## 4. Value of space = pitch control × xT
# Your Level 5 xT grid says how valuable each zone is. Multiply by who controls it and you get an
# EPV-style measure of *valuable space* the attackers own. Compare the assist frame with 2 seconds before.

# %%
grid_path = config.DATA_DIR / "models" / "xt_grid.npy"
xt = ExpectedThreat()
if grid_path.exists():
    xt.grid = np.load(grid_path)
else:
    from footlab.data import warehouse as wh
    xt.fit(wh.load_events(["pl1516"]))
value = xt.resample(len(xs), len(ys), flip_y=True)   # StatsBomb y=0 is the top; tracking y=0 is the bottom

for label, fr in [("2 s before the assist", int(assist["start_frame"]) - 50), ("at the assist", int(assist["start_frame"]))]:
    Pf, _, _ = pc.pitch_control(tv.loc[fr], "Home", n_x=60)
    print(f"{label:>22}: home controls {Pf.mean():.0%} of the pitch; valuable space (Σ PC·xT / cells) = {pc.space_value(Pf, value):.4f}")

# %% [markdown]
# ## 5. Your turn
# `exercises/level6.py` → `footlab progress --level 6`
#
# **Mini-project:** pick another goal (there are 5 in game 2, more in game 1). Plot pitch control at
# the assist and 2 seconds earlier, identify the run that created the space, and quantify it with
# `space_value`. Make it a 3-panel figure with one-sentence captions: a perfect LinkedIn post.
