"""Pitch plots and charts in one consistent house style.

Colour rules used everywhere in the project (from a validated, colour-blind
safe palette):
* two teams          -> TEAM_A blue, TEAM_B orange (fixed order, never by rank)
* one highlighted    -> HIGHLIGHT blue, everything else MUTED gray
* magnitude          -> single blue ramp, light = low, dark = high (SEQ_CMAP)
* value gained/lost  -> blue <-> red with a neutral gray midpoint (DIV_CMAP)
"""
from __future__ import annotations

import matplotlib as mpl
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from matplotlib.colors import LinearSegmentedColormap
from mplsoccer import Pitch, VerticalPitch

INK = "#191919"
INK_2 = "#666666"
GRID = "#e7e7e7"
AXIS = "#c2c2c2"
SURFACE = "#ffffff"
TEAM_A = "#257de0"
TEAM_B = "#f47230"
THIRD = "#00b894"
HIGHLIGHT = TEAM_A
MUTED = "#b9b9b9"
GOAL = "#191919"

SEQ_CMAP = LinearSegmentedColormap.from_list(
    "footlab_seq", ["#f4f8fd", "#cce3fd", "#84b9f3", "#338ced", "#2370cd", "#1757ac", "#0e3d7e"])
DIV_CMAP = LinearSegmentedColormap.from_list(
    "footlab_div", ["#1757ac", "#519ced", "#b6d5f8", "#efefef", "#f6b5b5", "#ec4647", "#a81f20"])


def set_style() -> None:
    mpl.rcParams.update({
        "figure.facecolor": SURFACE,
        "axes.facecolor": SURFACE,
        "axes.edgecolor": AXIS,
        "axes.labelcolor": INK_2,
        "axes.titlecolor": INK,
        "axes.titlesize": 13,
        "axes.titleweight": "bold",
        "axes.titlelocation": "left",
        "axes.spines.top": False,
        "axes.spines.right": False,
        "axes.grid": True,
        "grid.color": GRID,
        "grid.linewidth": 0.8,
        "xtick.color": INK_2,
        "ytick.color": INK_2,
        "text.color": INK,
        "font.family": "DejaVu Sans",
        "font.size": 10,
        "legend.frameon": False,
        "figure.dpi": 110,
        "savefig.dpi": 150,
        "savefig.bbox": "tight",
    })


set_style()


def pitch(vertical: bool = False, half: bool = False, **kw):
    """StatsBomb-coordinate pitch in the house style."""
    cls = VerticalPitch if vertical else Pitch
    opts = dict(pitch_type="statsbomb", line_color=AXIS, pitch_color=SURFACE,
                linewidth=1, half=half, goal_type="box", corner_arcs=True)
    opts.update(kw)
    return cls(**opts)


def tracking_pitch(**kw):
    """Pitch for footlab tracking coordinates (metres, 106 x 68, origin bottom-left)."""
    opts = dict(pitch_type="custom", pitch_length=106, pitch_width=68, line_color=AXIS,
                pitch_color=SURFACE, linewidth=1, goal_type="box")
    opts.update(kw)
    return Pitch(**opts)


def subtitle(ax, text: str, y: float = 1.0) -> None:
    """Grey one-line explanation under the axes title (title is pushed up to make room)."""
    title = ax.get_title(loc="left")
    if title:
        ax.set_title(title, loc="left", pad=20)
    ax.annotate(text, xy=(0, y), xycoords="axes fraction", xytext=(0, 5),
                textcoords="offset points", color=INK_2, fontsize=9, va="bottom")


def short_name(name: str) -> str:
    """'Rodrigo De Paul' -> 'De Paul', 'Lionel Messi' -> 'Messi', 'Neymar' -> 'Neymar'."""
    if not isinstance(name, str):
        return ""
    parts = name.split()
    return " ".join(parts[1:]) if len(parts) > 1 else name


# --------------------------------------------------------------------------- #
# Event-data plots
# --------------------------------------------------------------------------- #
def shot_map(shots: pd.DataFrame, ax=None, color: str = TEAM_A, xg_col: str = "shot_statsbomb_xg",
             title: str | None = None, label_goals: bool = True):
    """Half-pitch shot map; marker area ~ xG, filled = goal, hollow = no goal."""
    p = pitch(vertical=True, half=True, pad_bottom=-10)
    if ax is None:
        fig, ax = p.draw(figsize=(6, 5.2))
    else:
        p.draw(ax=ax)
    goals = shots["outcome"].eq("Goal")
    sizes = 40 + 900 * shots[xg_col].fillna(0.05)
    p.scatter(shots.loc[~goals, "x"], shots.loc[~goals, "y"], s=sizes[~goals], ax=ax,
              facecolor="none", edgecolor=color, linewidth=1.4, alpha=0.9, zorder=3)
    p.scatter(shots.loc[goals, "x"], shots.loc[goals, "y"], s=sizes[goals], ax=ax,
              facecolor=color, edgecolor=SURFACE, linewidth=1.5, zorder=4)
    if label_goals and "player_short" in shots:
        g = shots[goals].assign(spot=lambda d: d["x"].round(0).astype(str) + "," + d["y"].round(0).astype(str))
        for (_, name), grp in g.groupby(["spot", "player_short"]):
            r = grp.iloc[0]
            label = name if len(grp) == 1 else f"{name} x{len(grp)}"
            p.annotate(label, (r["x"] + 3.2, r["y"]), ax=ax, fontsize=8, color=INK, ha="center",
                       va="bottom", zorder=5)
    if title:
        ax.set_title(title)
    return ax


def xg_race(ev: pd.DataFrame, teams: list[str], ax=None, colors=(TEAM_A, TEAM_B),
            title: str = "Cumulative xG"):
    """Step chart of cumulative xG with goals marked. Excludes shootouts."""
    if ax is None:
        _, ax = plt.subplots(figsize=(9, 4))
    shots = ev[(ev["type"] == "Shot") & (ev["period"] <= 4)].sort_values("game_time")
    end = ev.loc[ev["period"] <= 4, "game_time"].max()
    for team, c in zip(teams, colors):
        s = shots[shots["team"] == team]
        t = np.concatenate([[0], s["game_time"].to_numpy(), [end]])
        cum = np.concatenate([[0], s["shot_statsbomb_xg"].cumsum().to_numpy()])
        cum = np.append(cum, cum[-1])
        ax.step(t, cum, where="post", color=c, lw=2, label=f"{team}  {cum[-1]:.2f} xG")
        g = s[s["outcome"] == "Goal"]
        gy = s["shot_statsbomb_xg"].cumsum()[g.index]
        ax.scatter(g["game_time"], gy, s=70, color=c, edgecolor=SURFACE, linewidth=2, zorder=4)
        times = g["game_time"].to_numpy()
        for k, (_, r) in enumerate(g.iterrows()):
            # a goal followed closely by another: label to the left so the two don't collide
            crowded = k + 1 < len(times) and times[k + 1] - times[k] < 6
            ax.annotate(r.get("player_short", r["player"]), (r["game_time"], gy[r.name]),
                        xytext=(-6, 4) if crowded else (4, 6), textcoords="offset points",
                        ha="right" if crowded else "left", fontsize=8, color=INK)
    for m in (45, 90, 105):
        if m < end:
            ax.axvline(m, color=AXIS, lw=0.8, zorder=0)
    ax.set_xlim(0, end + 1)
    ax.set_ylim(0, None)
    ax.set_xlabel("Minute")
    ax.set_ylabel("Cumulative xG")
    ax.legend(loc="upper left")
    ax.set_title(title)
    return ax


def pass_network(nodes: pd.DataFrame, edges: pd.DataFrame, ax=None, color: str = TEAM_A,
                 title: str | None = None, min_passes: int = 3):
    """nodes: player, x, y, passes, label ; edges: a, b, count (undirected)."""
    p = pitch()
    if ax is None:
        fig, ax = p.draw(figsize=(9, 6))
    else:
        p.draw(ax=ax)
    pos = nodes.set_index("player")[["x", "y"]]
    e = edges[edges["count"] >= min_passes]
    max_c = max(e["count"].max(), 1) if len(e) else 1
    for _, r in e.iterrows():
        if r["a"] in pos.index and r["b"] in pos.index:
            (x1, y1), (x2, y2) = pos.loc[r["a"]], pos.loc[r["b"]]
            p.lines(x1, y1, x2, y2, ax=ax, lw=0.5 + 6 * r["count"] / max_c, color=color,
                    alpha=0.25 + 0.6 * r["count"] / max_c, zorder=2)
    size = 150 + 1200 * nodes["passes"] / nodes["passes"].max()
    p.scatter(nodes["x"], nodes["y"], s=size, ax=ax, color=color, edgecolor=SURFACE,
              linewidth=2, zorder=3)
    for _, r in nodes.iterrows():
        p.annotate(r.get("label", r["player"]), (r["x"], r["y"] + 4.2), ax=ax, fontsize=8,
                   ha="center", va="top", color=INK, zorder=4)
    if title:
        ax.set_title(title)
    return ax


def heatmap(x, y, ax=None, bins=(12, 8), title: str | None = None, statistic="count",
            values=None, cmap=SEQ_CMAP, vertical=False, colorbar_label: str | None = None):
    p = pitch(vertical=vertical, line_zorder=2)
    if ax is None:
        fig, ax = p.draw(figsize=(9, 6))
    stat = p.bin_statistic(x, y, values=values, statistic=statistic, bins=bins)
    pcm = p.heatmap(stat, ax=ax, cmap=cmap, edgecolor=SURFACE, lw=0.5)
    if colorbar_label:
        cb = plt.colorbar(pcm, ax=ax, fraction=0.03, pad=0.02)
        cb.set_label(colorbar_label, color=INK_2)
        cb.outline.set_visible(False)
    if title:
        ax.set_title(title)
    return ax, stat


def grid_surface(values: np.ndarray, ax=None, cmap=SEQ_CMAP, title: str | None = None,
                 colorbar_label: str | None = None, vmin=None, vmax=None, annotate: bool = False,
                 fmt: str = "{:.2f}"):
    """Draw an (ny, nx) grid over a StatsBomb pitch (row 0 = y near 0)."""
    p = pitch(line_zorder=2)
    if ax is None:
        fig, ax = p.draw(figsize=(10, 6.6))
    else:
        p.draw(ax=ax)
    ny, nx = values.shape
    im = ax.imshow(values, extent=(0, 120, 80, 0), cmap=cmap, vmin=vmin, vmax=vmax,
                   interpolation="nearest", zorder=1, aspect="auto")
    if annotate:
        for j in range(ny):
            for i in range(nx):
                v = values[j, i]
                light = (v - (vmin if vmin is not None else values.min())) / (
                    (vmax if vmax is not None else values.max()) - (vmin if vmin is not None else values.min()) + 1e-12)
                ax.text((i + 0.5) * 120 / nx, (j + 0.5) * 80 / ny, fmt.format(v), ha="center",
                        va="center", fontsize=6, color=SURFACE if light > 0.6 else INK_2, zorder=3)
    if colorbar_label:
        cb = plt.colorbar(im, ax=ax, fraction=0.03, pad=0.02)
        cb.set_label(colorbar_label, color=INK_2)
        cb.outline.set_visible(False)
    if title:
        ax.set_title(title)
    return ax


def ranked_bars(labels, values, ax=None, highlight: set | None = None, title: str | None = None,
                xlabel: str | None = None, fmt: str = "{:.2f}"):
    """Horizontal ranked bars; highlighted entities in blue, the rest gray."""
    labels = list(labels)
    values = np.asarray(values, float)
    if ax is None:
        _, ax = plt.subplots(figsize=(7, 0.32 * len(labels) + 1))
    colors = [HIGHLIGHT if (highlight is None or l in highlight) else MUTED for l in labels]
    y = np.arange(len(labels))[::-1]
    ax.barh(y, values, color=colors, height=0.72, edgecolor=SURFACE, linewidth=1)
    ax.set_yticks(y, labels)
    ax.grid(axis="y", visible=False)
    ax.tick_params(axis="y", length=0)
    for yi, v in zip(y, values):
        ax.text(v, yi, " " + fmt.format(v), va="center", fontsize=8, color=INK_2)
    if xlabel:
        ax.set_xlabel(xlabel)
    if title:
        ax.set_title(title)
    return ax


def save(fig, name: str):
    from footlab.config import FIGURES_DIR

    FIGURES_DIR.mkdir(parents=True, exist_ok=True)
    path = FIGURES_DIR / f"{name}.png"
    fig.savefig(path)
    return path
