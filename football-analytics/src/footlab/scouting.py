"""Scouting tools: percentiles, radars, similarity search and team style maps.

The recruitment workflow these support:
    1. define a role as a *profile* (which per-90 metrics matter, and why)
    2. compare players only within the same position group
    3. shortlist by similarity to a reference player or an ideal profile
    4. go and watch the video - data narrows the search, it does not decide
"""
from __future__ import annotations

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from sklearn.cluster import KMeans
from sklearn.decomposition import PCA
from sklearn.preprocessing import StandardScaler

from footlab import viz
from footlab.metrics import is_defensive_action, is_progressive

ROLE_METRICS = {
    "ST": ["npxg", "shots", "np_goals", "xa", "box_receptions", "dribbles_completed", "pressures", "xg_chain"],
    "W": ["npxg", "xa", "key_passes", "progressive_carries", "dribbles_completed", "box_entries",
          "pressures", "xg_chain"],
    "AM": ["npxg", "xa", "key_passes", "progressive_passes", "progressive_carries", "box_entries",
           "pressures", "xg_buildup"],
    "CM": ["progressive_passes", "progressive_carries", "passes_completed", "xg_buildup", "xa",
           "tackles_won", "interceptions", "pressures"],
    "FB": ["progressive_passes", "progressive_carries", "xa", "box_entries", "tackles_won",
           "interceptions", "pressures", "xg_buildup"],
    "CB": ["passes_completed", "progressive_passes", "progressive_carries", "tackles_won", "interceptions",
           "ball_recoveries", "pressures", "xg_buildup"],
}

LABELS = {
    "npxg": "Non-penalty xG", "shots": "Shots", "np_goals": "NP goals", "xa": "xA",
    "key_passes": "Key passes", "progressive_passes": "Prog. passes", "progressive_carries": "Prog. carries",
    "dribbles_completed": "Dribbles", "box_entries": "Box entries", "box_receptions": "Box receptions",
    "pressures": "Pressures", "tackles_won": "Tackles won", "interceptions": "Interceptions",
    "ball_recoveries": "Recoveries", "passes_completed": "Passes completed", "xg_chain": "xG chain",
    "xg_buildup": "xG buildup", "turnovers": "Turnovers", "vaep90": "VAEP/90", "xt90": "xT/90",
}


def percentiles(table: pd.DataFrame, metrics: list[str], group_col: str = "position_group") -> pd.DataFrame:
    """Percentile rank (0-100) of each metric within each position group."""
    return table.groupby(group_col)[metrics].rank(pct=True) * 100


def similar_players(table: pd.DataFrame, player_id: int, metrics: list[str] | None = None,
                    n: int = 10, same_group: bool = True, var_kept: float = 0.9) -> pd.DataFrame:
    """Cosine similarity in a PCA space of z-scored per-90 metrics.

    z-scoring puts metrics on one scale; PCA removes redundancy (npxG and shots
    say similar things) so correlated metrics do not count twice.
    """
    ref = table.loc[player_id]
    group = ref["position_group"]
    metrics = metrics or ROLE_METRICS.get(group, ROLE_METRICS["CM"])
    pool = table[table["position_group"].eq(group)] if same_group else table
    Z = StandardScaler().fit_transform(pool[metrics].fillna(0))
    pca = PCA(n_components=var_kept, svd_solver="full").fit(Z)
    E = pca.transform(Z)
    E = E / (np.linalg.norm(E, axis=1, keepdims=True) + 1e-12)
    i = pool.index.get_loc(player_id)
    sim = E @ E[i]
    out = pool.assign(similarity=sim).drop(index=player_id).sort_values("similarity", ascending=False)
    return out.head(n)


def radar(table: pd.DataFrame, player_id: int, compare_id: int | None = None,
          metrics: list[str] | None = None, title: str | None = None):
    """Percentile radar (vs position group) for one or two players."""
    from mplsoccer import Radar

    group = table.loc[player_id, "position_group"]
    metrics = metrics or ROLE_METRICS.get(group, ROLE_METRICS["CM"])
    pool = table[table["position_group"].eq(group)]
    pct = percentiles(pool, metrics)
    r = Radar([LABELS.get(m, m) for m in metrics], [0] * len(metrics), [100] * len(metrics),
              round_int=[True] * len(metrics), num_rings=4, ring_width=1, center_circle_radius=1)
    fig, ax = r.setup_axis(figsize=(7, 7))
    r.draw_circles(ax=ax, facecolor="#f4f4f4", edgecolor="#e7e7e7")
    v1 = pct.loc[player_id, metrics].to_numpy()
    # light fills + solid outlines: identity is carried by the outline, so overlaps stay readable
    def _draw(values, color, fill_alpha):
        _, _, verts = r.draw_radar(values, ax=ax, kwargs_radar={"facecolor": color, "alpha": fill_alpha},
                                   kwargs_rings={"facecolor": color, "alpha": 0.0})
        loop = np.vstack([verts, verts[:1]])
        ax.plot(loop[:, 0], loop[:, 1], color=color, lw=2.5, zorder=5)

    _draw(pct.loc[player_id, metrics].to_numpy(), viz.TEAM_A, 0.22)
    if compare_id is not None:
        _draw(pct.loc[compare_id, metrics].to_numpy(), viz.TEAM_B, 0.15)
    r.draw_range_labels(ax=ax, fontsize=8, color=viz.INK_2)
    r.draw_param_labels(ax=ax, fontsize=10, color=viz.INK)
    name = table.loc[player_id].get("name", player_id)
    head = title or f"{name}: percentile vs {group}s"
    fig.text(0.05, 0.97, head, fontsize=14, fontweight="bold", color=viz.INK, va="top")
    sub = f"{name} (blue)"
    if compare_id is not None:
        sub += f"  vs  {table.loc[compare_id].get('name', compare_id)} (orange)"
    fig.text(0.05, 0.93, sub + f"   ·   per 90, min. {int(table['minutes'].min())} min",
             fontsize=9, color=viz.INK_2, va="top")
    return fig, ax


# --------------------------------------------------------------------------- #
# Team styles
# --------------------------------------------------------------------------- #
STYLE_FEATURES = {
    "possession": "Possession (pass share)",
    "ppda": "PPDA (lower = more pressing)",
    "field_tilt": "Field tilt",
    "def_action_height": "Defensive action height (x)",
    "directness": "Directness (progressive share of passes)",
    "pass_length": "Average pass length",
    "cross_share": "Crosses per 100 passes",
    "counter_shot_share": "Share of shots from counters",
    "setpiece_xg_share": "Share of xG from set pieces",
    "high_turnovers": "High turnovers per match",
}


def team_style_table(ev: pd.DataFrame, team_match: pd.DataFrame) -> pd.DataFrame:
    """One row per team (per competition) with interpretable style features."""
    play = ev[ev["period"] <= 4].copy()
    passes = play[play["type"].eq("Pass")].copy()
    passes["prog"] = is_progressive(passes)
    shots = play[play["type"].eq("Shot")]
    da = play[is_defensive_action(play) | play["type"].isin(["Pressure", "Ball Recovery"])]
    recov = play[play["type"].isin(["Ball Recovery", "Interception"]) & (play["x"] >= 80)]
    key = ["competition_key", "team"]
    n_matches = play.groupby(key)["match_id"].nunique()
    sp = shots["play_pattern"].isin(["From Corner", "From Free Kick", "From Throw In"])
    style = pd.DataFrame({
        "def_action_height": da.groupby(key)["x"].mean(),
        "directness": passes.groupby(key)["prog"].mean(),
        "pass_length": passes.groupby(key)["pass_length"].mean(),
        "cross_share": passes.groupby(key)["pass_cross"].mean() * 100,
        "counter_shot_share": shots.groupby(key)["play_pattern"].apply(lambda s: (s == "From Counter").mean()),
        "setpiece_xg_share": shots.assign(sp=sp).groupby(key).apply(
            lambda d: d.loc[d["sp"], "shot_statsbomb_xg"].sum() / max(d["shot_statsbomb_xg"].sum(), 1e-9),
            include_groups=False),
        "high_turnovers": recov.groupby(key).size() / n_matches,
    })
    tm = team_match.groupby(key)[["possession", "ppda", "field_tilt", "xg", "xg_against"]].mean()
    out = tm.join(style).join(n_matches.rename("matches")).reset_index()
    return out


def style_clusters(style: pd.DataFrame, k: int = 5, seed: int = 0, features: list[str] | None = None):
    """K-means on z-scored style features + a 2-D PCA map for plotting."""
    features = features or list(STYLE_FEATURES)
    Z = StandardScaler().fit_transform(style[features])
    km = KMeans(n_clusters=k, n_init=20, random_state=seed).fit(Z)
    pca = PCA(n_components=2).fit(Z)
    xy = pca.transform(Z)
    out = style.assign(cluster=km.labels_, pc1=xy[:, 0], pc2=xy[:, 1])
    loadings = pd.DataFrame(pca.components_.T, index=features, columns=["pc1", "pc2"])
    centers = pd.DataFrame(km.cluster_centers_, columns=features)
    return out, loadings, centers, pca.explained_variance_ratio_


STYLE_PHRASES = {
    "possession": ("dominant possession", "little possession"),
    "ppda": ("passive press", "intense press"),
    "field_tilt": ("territorial dominance", "pinned back"),
    "def_action_height": ("high line", "deep block"),
    "directness": ("direct", "patient build-up"),
    "pass_length": ("long passing", "short passing"),
    "cross_share": ("cross-heavy", "few crosses"),
    "counter_shot_share": ("counter-attacking", "few counters"),
    "setpiece_xg_share": ("set-piece reliant", "open-play threat"),
    "high_turnovers": ("wins ball high", "few high turnovers"),
}


def describe_clusters(centers: pd.DataFrame, top: int = 3) -> dict[int, str]:
    """Readable label per cluster from its most extreme standardised features."""
    names = {}
    for c, row in centers.iterrows():
        parts = []
        for f in row.abs().sort_values(ascending=False).index[:top]:
            hi, lo = STYLE_PHRASES.get(f, (f"high {f}", f"low {f}"))
            parts.append(hi if row[f] > 0 else lo)
        names[c] = ", ".join(parts)
    return names
