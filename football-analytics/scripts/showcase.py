"""Reproduce every showcase result and figure in reports/.

    python scripts/showcase.py                 # everything (~10 min, needs `footlab build --bundle core`)
    python scripts/showcase.py --only xg xt    # a subset

Writes:
    reports/figures/*.png       figures referenced from the README and docs
    reports/results/*.csv|json  small result tables (committed)
    data/models/*.pkl           trained models (git-ignored, rebuilt here)
"""
from __future__ import annotations

import argparse
import json
import time
import warnings

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

from footlab import config, metrics, scouting, viz
from footlab.data import warehouse as wh

warnings.filterwarnings("ignore")
RESULTS = config.PROJECT_ROOT / "reports" / "results"
MODELS = config.DATA_DIR / "models"
SUMMARY: dict = {}


def _log(msg: str, t0: float | None = None):
    print(f"[showcase] {msg}" + (f"  ({time.time() - t0:.1f}s)" if t0 else ""), flush=True)


def _short_names(ev: pd.DataFrame) -> pd.DataFrame:
    names = wh.player_names()
    ev = ev.copy()
    ev["player_short"] = ev["player_id"].map(names).fillna(ev["player"])
    return ev


# --------------------------------------------------------------------------- #
# Level 1-2: the World Cup final
# --------------------------------------------------------------------------- #
def match_report():
    t0 = time.time()
    ev = _short_names(wh.load_events(["wc2022"]))
    final = ev[ev["match_id"] == config.WC2022_FINAL_ID]
    teams = ["Argentina", "France"]

    fig, ax = plt.subplots(figsize=(10, 4.2))
    viz.xg_race(final, teams, ax=ax, title="World Cup 2022 final: Argentina 3-3 France")
    viz.subtitle(ax, "Cumulative StatsBomb xG incl. extra time (penalties in open play count, shootout excluded). Dots = goals.", y=1.0)
    viz.save(fig, "l1_wc_final_xg_race")
    plt.close(fig)

    fig, axes = plt.subplots(1, 2, figsize=(12, 5))
    shots = final[(final["type"] == "Shot") & (final["period"] <= 4)]
    for ax, team, c in zip(axes, teams, (viz.TEAM_A, viz.TEAM_B)):
        s = shots[shots["team"] == team]
        viz.shot_map(s, ax=ax, color=c, title=f"{team}: {len(s)} shots, {s['shot_statsbomb_xg'].sum():.2f} xG")
        viz.subtitle(ax, "Marker size = xG; filled = goal. Incl. extra time.")
    viz.save(fig, "l1_wc_final_shot_maps")
    plt.close(fig)

    fig, axes = plt.subplots(1, 2, figsize=(16, 5.8))
    for ax, team, c in zip(axes, teams, (viz.TEAM_A, viz.TEAM_B)):
        nodes, edges = metrics.pass_network(final, team)
        short = final.drop_duplicates("player").set_index("player")["player_short"]
        nodes["label"] = nodes["player"].map(short).map(viz.short_name)
        viz.pass_network(nodes, edges, ax=ax, color=c, title=f"{team} pass network (until first sub)")
    viz.save(fig, "l2_wc_final_pass_networks")
    plt.close(fig)

    summary = metrics.team_match_summary(final)
    SUMMARY["wc_final"] = summary.round(3).to_dict(orient="records")
    summary.round(3).to_csv(RESULTS / "wc_final_team_summary.csv", index=False)
    _log("match report", t0)


def tournament_tables():
    t0 = time.time()
    keys = ["wc2022"]
    ev = wh.load_events(keys)
    tm = metrics.team_match_summary(ev)
    team = tm.groupby("team")[["xg", "xg_against", "possession", "ppda", "field_tilt", "progressive_actions"]].mean()
    team["xg_diff"] = team["xg"] - team["xg_against"]
    team = team.sort_values("xg_diff", ascending=False)
    team.round(3).to_csv(RESULTS / "wc2022_team_table.csv")

    fig, ax = plt.subplots(figsize=(7.5, 6.5))
    ax.scatter(team["possession"] * 100, team["ppda"], s=60, color=viz.MUTED, edgecolor=viz.SURFACE, lw=1.5)
    hi = ["Argentina", "France", "Spain", "Germany", "Morocco", "Croatia", "Japan", "Brazil", "England"]
    for t in hi:
        r = team.loc[t]
        ax.scatter(r["possession"] * 100, r["ppda"], s=70, color=viz.HIGHLIGHT, edgecolor=viz.SURFACE, lw=1.5, zorder=3)
        ax.annotate(t, (r["possession"] * 100, r["ppda"]), xytext=(5, 3), textcoords="offset points", fontsize=8)
    ax.invert_yaxis()
    ax.set_xlabel("Possession (share of passes, %)")
    ax.set_ylabel("PPDA (inverted: higher = more intense press)")
    ax.set_title("World Cup 2022 team styles: control vs pressing")
    viz.subtitle(ax, "Average per match, 32 teams. Selected teams highlighted.")
    viz.save(fig, "l2_wc2022_possession_vs_ppda")
    plt.close(fig)
    _log("tournament tables", t0)


# --------------------------------------------------------------------------- #
# Level 3: warehouse + scouting
# --------------------------------------------------------------------------- #
def warehouse_stats():
    t0 = time.time()
    q = """
    SELECT m.competition, m.season, COUNT(DISTINCT e.match_id) AS matches, COUNT(*) AS events,
           COUNT(*) FILTER (WHERE e.type = 'Shot' AND e.period <= 4) AS shots,
           ROUND(SUM(e.shot_statsbomb_xg) FILTER (WHERE e.period <= 4), 1) AS xg,
           COUNT(*) FILTER (WHERE e.type = 'Shot' AND e.outcome = 'Goal' AND e.period <= 4) AS goals
    FROM events e JOIN matches m USING (match_id)
    GROUP BY ALL ORDER BY matches DESC
    """
    df = wh.sql(q)
    df.to_csv(RESULTS / "warehouse_overview.csv", index=False)
    SUMMARY["warehouse"] = {"matches": int(df["matches"].sum()), "events": int(df["events"].sum()),
                            "shots": int(df["shots"].sum()), "competitions": int(len(df))}
    _log("warehouse stats", t0)


def scouting_showcase():
    t0 = time.time()
    keys = ["wc2022", "euro2024", "euro2020", "copa2024", "afcon2023"]
    ev = wh.load_events(keys)
    table = metrics.player_table(ev, wh.load_minutes(keys), wh.player_names(keys))
    table.to_parquet(config.PROCESSED_DIR / "player_table_tournaments.parquet")

    yamal = table.index[table["name"].eq("Lamine Yamal")][0]
    musiala = table.index[table["name"].eq("Jamal Musiala")][0]
    fig, _ = scouting.radar(table, yamal, compare_id=musiala,
                            title="Lamine Yamal vs Jamal Musiala: wide creators")
    viz.save(fig, "l3_radar_yamal_musiala")
    plt.close(fig)

    sims = scouting.similar_players(table, yamal, n=8)
    sims[["name", "team", "minutes", "similarity"]].round(3).to_csv(RESULTS / "similar_to_yamal.csv")
    SUMMARY["similar_to_yamal"] = sims["name"].head(5).tolist()

    tm = metrics.team_match_summary(ev)
    style = scouting.team_style_table(ev, tm)
    style = style[style["matches"] >= 3]
    # k = 3: the colour palette is validated for at most 3 categories in a scatter
    clustered, loadings, centers, var = scouting.style_clusters(style, k=3)
    labels = scouting.describe_clusters(centers, top=3)
    clustered.round(3).to_csv(RESULTS / "team_style_clusters.csv", index=False)
    SUMMARY["style_clusters"] = {int(k): v for k, v in labels.items()}

    fig, ax = plt.subplots(figsize=(10, 7))
    palette = [viz.TEAM_A, viz.TEAM_B, viz.THIRD]
    for c in sorted(clustered["cluster"].unique()):
        d = clustered[clustered["cluster"] == c]
        ax.scatter(d["pc1"], d["pc2"], s=55, color=palette[c], edgecolor=viz.SURFACE, lw=1.5,
                   label=f"{labels[c]}  (n={len(d)})")
    show = {("Spain", "euro2024"), ("Spain", "wc2022"), ("Germany", "wc2022"), ("Argentina", "wc2022"),
            ("France", "wc2022"), ("Morocco", "wc2022"), ("Japan", "wc2022"), ("England", "euro2024"),
            ("Italy", "euro2024"), ("Ivory Coast", "afcon2023"), ("Uruguay", "copa2024"),
            ("Argentina", "copa2024"), ("Costa Rica", "wc2022"), ("Portugal", "euro2024")}
    tags = {"wc2022": "WC22", "euro2024": "E24", "euro2020": "E20", "copa2024": "CA24", "afcon2023": "AFCON"}
    for _, r in clustered.iterrows():
        if (r["team"], r["competition_key"]) in show:
            ax.annotate(f"{r['team']} {tags[r['competition_key']]}", (r["pc1"], r["pc2"]), xytext=(5, 4),
                        textcoords="offset points", fontsize=8, color=viz.INK)
    ax.set_xlabel(f"Style axis 1 ({var[0]:.0%} of variance): " + _axis_label(loadings["pc1"]))
    ax.set_ylabel(f"Style axis 2 ({var[1]:.0%}): " + _axis_label(loadings["pc2"]))
    ax.set_title("Team style map: 5 international tournaments, k-means (k = 3) on 10 style features")
    viz.subtitle(ax, "Each dot = one team at one tournament. Axes = first two principal components of the style features.")
    ax.legend(loc="upper left", bbox_to_anchor=(0, -0.1), ncol=1, fontsize=9)
    viz.save(fig, "l7_team_style_map")
    plt.close(fig)
    _log("scouting", t0)


def _axis_label(load: pd.Series) -> str:
    top = load.abs().sort_values(ascending=False).index[:2]
    return " / ".join(("+" if load[f] > 0 else "-") + f.replace("_", " ") for f in top)


# --------------------------------------------------------------------------- #
# Level 4: expected goals + finishing
# --------------------------------------------------------------------------- #
def xg_showcase():
    from footlab.models import finishing, xg

    t0 = time.time()
    ev = wh.load_events()
    shots = xg.shot_table(ev)
    shots.to_parquet(config.PROCESSED_DIR / "shots_all.parquet")
    nonpen = shots[shots["shot_type"].ne("Penalty")].reset_index(drop=True)

    variants = {
        "1 Distance + angle (logistic)": lambda: xg.XGModel(kind="logit"),
        "2 + body part, assist, context (GBM)": lambda: xg.XGModel(kind="gbm", freeze_frame=False),
        "3 + freeze frame: defenders & keeper (GBM)": lambda: xg.XGModel(kind="gbm"),
    }
    rows, oof = [], {}
    for name, mk in variants.items():
        p = xg.cross_val_predict(nonpen, mk)
        oof[name] = p
        rows.append({"model": name, **xg.evaluate(nonpen["goal"], p)})
    rows.append({"model": "StatsBomb xG (commercial benchmark)",
                 **xg.evaluate(nonpen["goal"], nonpen["shot_statsbomb_xg"])})
    res = pd.DataFrame(rows)
    res.round(4).to_csv(RESULTS / "xg_model_comparison.csv", index=False)
    SUMMARY["xg"] = res.round(4).to_dict(orient="records")
    _log("xg cross-validation", t0)

    # Calibration plot for the best model vs StatsBomb
    best = list(variants)[-1]
    fig, ax = plt.subplots(figsize=(6.5, 6))
    ax.plot([0, 0.8], [0, 0.8], color=viz.AXIS, lw=1, zorder=0)
    for label, p, c in [("footlab GBM + freeze frame", oof[best], viz.TEAM_A),
                        ("StatsBomb xG", nonpen["shot_statsbomb_xg"], viz.TEAM_B)]:
        cal = xg.calibration_table(nonpen["goal"], p, bins=12)
        ax.plot(cal["predicted"], cal["observed"], marker="o", ms=6, lw=2, color=c, label=label)
    ax.set_xlabel("Predicted goal probability (bin mean)")
    ax.set_ylabel("Observed goal rate")
    ax.set_title("xG calibration: out-of-fold, grouped by match")
    viz.subtitle(ax, f"{len(nonpen):,} non-penalty shots, 664 matches. On the diagonal = well calibrated.")
    ax.legend(loc="upper left")
    viz.save(fig, "l4_xg_calibration")
    plt.close(fig)

    # Final model on all shots + SHAP importance
    model = xg.XGModel(kind="gbm").fit(shots)
    MODELS.mkdir(parents=True, exist_ok=True)
    model.save(MODELS / "xg_gbm.pkl")
    shap = model.shap_values(nonpen).drop(columns="base_value")
    imp = shap.abs().mean().sort_values(ascending=False).head(15)
    labels = [xg.FEATURE_LABELS.get(i, i) for i in imp.index]
    fig, ax = plt.subplots(figsize=(7, 5.5))
    viz.ranked_bars(labels, imp.values, ax=ax, title="What drives the xG model? (mean |SHAP|, log-odds)",
                    highlight={xg.FEATURE_LABELS.get(i, i) for i in imp.index if i.startswith("ff_")},
                    fmt="{:.2f}")
    viz.subtitle(ax, "Blue = freeze-frame features (defenders, goalkeeper) that event-only models cannot see.")
    viz.save(fig, "l4_xg_shap_importance")
    plt.close(fig)

    # Finishing: raw vs shrunk
    nonpen["xg_footlab"] = oof[best]
    by = nonpen.groupby("player_id").agg(goals=("goal", "sum"), xg=("shot_statsbomb_xg", "sum"),
                                         shots=("goal", "size"))
    by = by[by["xg"] >= 3]
    eb = finishing.shrink(by)
    shr = finishing.shrink(by, prior_sd=0.15)
    shr["name"] = wh.player_names().reindex(shr.index).values
    rel = finishing.split_half_reliability(nonpen)
    SUMMARY["finishing"] = {"empirical_bayes_prior_sd": eb.attrs["prior"]["sd"],
                            "split_half_reliability": rel, "players": int(len(by)),
                            "league_goals_per_xg": shr.attrs["prior"]["mean"]}
    top = shr.sort_values("raw_ratio", ascending=False).head(12)
    top.round(3).to_csv(RESULTS / "finishing_shrinkage_top12.csv")
    fig, ax = plt.subplots(figsize=(9, 6))
    y = np.arange(len(top))[::-1]
    ax.scatter(top["raw_ratio"], y, s=55, facecolor="none", edgecolor=viz.MUTED, lw=1.5, label="Raw goals / xG", zorder=3)
    ax.hlines(y, top["ci_low"], top["ci_high"], color=viz.TEAM_A, lw=2, alpha=0.35)
    ax.scatter(top["posterior_mean"], y, s=60, color=viz.TEAM_A, edgecolor=viz.SURFACE, lw=1.5,
               label="Shrunk estimate (90% interval)", zorder=4)
    ax.axvline(shr.attrs["prior"]["mean"], color=viz.AXIS, lw=1)
    ax.set_yticks(y, [f"{n}  ({int(g)} G / {x:.1f} xG)" for n, g, x in zip(top["name"], top["goals"], top["xg"])])
    ax.grid(axis="y", visible=False)
    ax.set_xlabel("Finishing multiplier (goals per xG)")
    ax.set_title("The 12 'best finishers' by raw goals/xG, after Bayesian shrinkage")
    viz.subtitle(ax, f"Split-half reliability of goals-minus-xG: {rel:.2f}. Small samples are mostly luck.")
    ax.legend(loc="lower right")
    viz.save(fig, "l4_finishing_shrinkage")
    plt.close(fig)
    _log("xg showcase", t0)


# --------------------------------------------------------------------------- #
# Level 5: xT and VAEP
# --------------------------------------------------------------------------- #
def xt_showcase():
    from footlab.models.xt import ExpectedThreat

    t0 = time.time()
    cols = ["match_id", "competition_key", "period", "type", "x", "y", "end_x", "end_y", "outcome",
            "pass_type", "shot_type", "player_id", "team"]
    ev = wh.load_events(columns=cols)
    model = ExpectedThreat().fit(ev)
    pd.DataFrame(model.grid).round(5).to_csv(RESULTS / "xt_grid_16x12.csv", index=False)
    MODELS.mkdir(parents=True, exist_ok=True)
    np.save(MODELS / "xt_grid.npy", model.grid)
    SUMMARY["xt"] = {"iterations": len(model.history) - 1, "max": float(model.grid.max())}

    fig, ax = plt.subplots(figsize=(10, 7))
    viz.grid_surface(model.grid, ax=ax, annotate=True, fmt="{:.2f}", colorbar_label="xT",
                     title="Expected Threat (xT): value of having the ball in each zone")
    viz.subtitle(ax, "16x12 grid, Markov value iteration on ~1M open-play passes/carries/shots. Attacking left to right.")
    viz.save(fig, "l5_xt_grid")
    plt.close(fig)

    fig, axes = plt.subplots(1, 4, figsize=(18, 3.6))
    for ax, k in zip(axes, [1, 2, 5, len(model.history) - 1]):
        viz.grid_surface(model.history[k], ax=ax, vmin=0, vmax=model.grid.max(),
                         title=f"Iteration {k}" + (" (converged)" if k == len(model.history) - 1 else ""))
    fig.suptitle("How xT is learned: threat flows backwards from shots, one more pass per iteration",
                 x=0.01, ha="left", fontsize=11, color=viz.INK)
    viz.save(fig, "l5_xt_iterations")
    plt.close(fig)

    ev["xt_added"] = model.rate(ev)
    mins = wh.load_minutes()
    names = wh.player_names()
    pl = ev[ev["competition_key"].eq("pl1516")]
    m = mins[mins["competition_key"].eq("pl1516")].groupby("player_id")["minutes"].sum()
    tot = pl.groupby("player_id")["xt_added"].sum()
    rate = (tot / m * 90)[m >= 1500].sort_values(ascending=False).head(15)
    out = pd.DataFrame({"name": names.reindex(rate.index).values, "xt_per90": rate.values,
                        "minutes": m.reindex(rate.index).values}, index=rate.index)
    out.round(4).to_csv(RESULTS / "xt_top_pl1516.csv")
    SUMMARY["xt_top_pl1516"] = out["name"].head(5).tolist()
    _log("xt showcase", t0)


def vaep_showcase():
    from footlab.models import vaep
    from footlab.models.xg import evaluate

    t0 = time.time()
    ev = wh.load_events()
    a = vaep.to_actions(ev)
    del ev
    y = vaep.labels(a)
    X = vaep.features(a)
    _log(f"vaep features {X.shape}", t0)
    probs = vaep.fit_predict(X, y, a["match_id"], n_splits=3)
    del X
    SUMMARY["vaep_models"] = {
        "scores": {k: round(v, 4) for k, v in evaluate(y["scores"], probs["p_scores"]).items()},
        "concedes": {k: round(v, 4) for k, v in evaluate(y["concedes"], probs["p_concedes"]).items()},
    }
    vals = vaep.value(a, probs)
    a = pd.concat([a, probs, vals], axis=1)
    keep = ["match_id", "event_id", "team", "player_id", "type_name", "result_name", "start_x", "start_y",
            "end_x", "end_y", "p_scores", "p_concedes", "offensive_value", "defensive_value", "vaep_value"]
    comp = wh.load_events(columns=["match_id", "competition_key"]).drop_duplicates("match_id")
    a = a.merge(comp, on="match_id", how="left")
    a[keep + ["competition_key"]].to_parquet(config.PROCESSED_DIR / "vaep_values.parquet", index=False)

    names = wh.player_names()
    mins = wh.load_minutes()
    by_type = a.groupby("type_name")["vaep_value"].agg(["mean", "sum", "count"]).sort_values("sum", ascending=False)
    by_type.round(4).to_csv(RESULTS / "vaep_by_action_type.csv")

    def ratings(keys, min_minutes):
        aa = a[a["competition_key"].isin(keys)]
        mm = mins[mins["competition_key"].isin(keys)].groupby("player_id")["minutes"].sum()
        g = aa.groupby("player_id")[["offensive_value", "defensive_value", "vaep_value"]].sum()
        g = g.join(mm, how="inner")
        g = g[g["minutes"] >= min_minutes]
        for c in ("offensive_value", "defensive_value", "vaep_value"):
            g[c + "_p90"] = g[c] / g["minutes"] * 90
        g["name"] = names.reindex(g.index).values
        team = aa.groupby("player_id")["team"].agg(lambda s: s.value_counts().index[0])
        g["team"] = team.reindex(g.index).values
        return g.sort_values("vaep_value_p90", ascending=False)

    pl = ratings(["pl1516"], 1800)
    pl.head(25).round(4).to_csv(RESULTS / "vaep_top_pl1516.csv")
    tour = ratings(["wc2022", "euro2024", "euro2020", "copa2024", "afcon2023"], 400)
    tour.head(25).round(4).to_csv(RESULTS / "vaep_top_tournaments.csv")
    SUMMARY["vaep_top_pl1516"] = pl["name"].head(5).tolist()
    SUMMARY["vaep_top_tournaments"] = tour["name"].head(5).tolist()

    vaep_plots()
    _log("vaep showcase", t0)


def vaep_plots():
    """Leaderboards from the saved rating tables (no retraining needed)."""
    for key, title in [("pl1516", "Premier League 2015/16 (min. 1,800 min)"),
                       ("tournaments", "5 international tournaments (min. 400 min)")]:
        top = pd.read_csv(RESULTS / f"vaep_top_{key}.csv").head(15)
        fig, ax = plt.subplots(figsize=(8.5, 6.2))
        yy = np.arange(len(top))[::-1]
        off, dfn, tot = top["offensive_value_p90"], top["defensive_value_p90"], top["vaep_value_p90"]
        ax.barh(yy, off, color=viz.TEAM_A, height=0.7, label="Offensive value", edgecolor=viz.SURFACE)
        # positive defensive value stacks after the offensive bar; negative draws left of zero
        left = np.where(dfn > 0, off, 0)
        ax.barh(yy, dfn, left=left, color=viz.TEAM_B, height=0.7, label="Defensive value",
                edgecolor=viz.SURFACE)
        for y_, t, o, d in zip(yy, tot, off, dfn):
            ax.text(max(o + max(d, 0), 0) + 0.005, y_, f"{t:.2f}", va="center", fontsize=8, color=viz.INK_2)
        ax.axvline(0, color=viz.AXIS, lw=1)
        ax.set_yticks(yy, [f"{n} ({t})" for n, t in zip(top["name"], top["team"])])
        ax.grid(axis="y", visible=False)
        ax.set_xlabel("VAEP per 90 (label = total)")
        ax.set_title(f"Top 15 by VAEP/90: {title}")
        viz.subtitle(ax, "Each on-ball action valued by its change in P(score) and P(concede) within 10 actions.")
        ax.legend(loc="lower right")
        viz.save(fig, f"l5_vaep_top_{key}")
        plt.close(fig)


# --------------------------------------------------------------------------- #
# Level 6: tracking
# --------------------------------------------------------------------------- #
def tracking_showcase():
    from footlab.data import metrica
    from footlab.models.xt import ExpectedThreat
    from footlab.tracking import kinematics
    from footlab.tracking import pitch_control as pc

    t0 = time.time()
    tr = kinematics.add_velocities(metrica.tracking(2))
    ev = metrica.events(2)
    phys = kinematics.physical_summary(tr)
    phys.round(3).to_csv(RESULTS / "metrica_game2_physical.csv", index=False)

    goals = ev[(ev["type"] == "SHOT") & ev["subtype"].str.contains("GOAL", na=False)
               & ~ev["subtype"].str.contains("OUT", na=False)]
    SUMMARY["metrica_goals"] = len(goals)
    g = goals.iloc[0]
    i = ev.index.get_loc(g.name)
    prev = ev.iloc[:i]
    assist = prev[(prev["type"] == "PASS") & (prev["team"] == g["team"])].iloc[-1]
    frame = tr.loc[int(assist["start_frame"])]
    attacking = g["team"].capitalize()
    attack_dir = 1 if attacking == "Home" else -1

    t1 = time.time()
    P, xs, ys = pc.pitch_control(frame, attacking, attack_dir=attack_dir, n_x=80)
    pc_ms = (time.time() - t1) * 1000
    V, _, _ = pc.voronoi_control(frame, attacking, n_x=80)

    grid = np.load(MODELS / "xt_grid.npy") if (MODELS / "xt_grid.npy").exists() else None
    if grid is None:
        xt_model = ExpectedThreat().fit(wh.load_events(["pl1516"]))
    else:
        xt_model = ExpectedThreat()
        xt_model.grid = grid
    # xT is defined attacking towards x=120 with y=0 at the top; tracking has y=0 at the bottom.
    value = xt_model.resample(len(xs), len(ys), flip_y=True)
    if attack_dir < 0:
        value = value[::-1, ::-1]
    sv = pc.space_value(P, value)
    SUMMARY["pitch_control"] = {"ms_per_frame_80x51": round(pc_ms, 1), "space_value": round(sv, 4),
                                "attacking": attacking, "goal_minute": round(g["start_time"] / 60, 1)}

    from matplotlib.colors import LinearSegmentedColormap

    cmap = LinearSegmentedColormap.from_list("pc", [viz.TEAM_B, "#fbe3d6", "#efefef", "#d6e6fa", viz.TEAM_A])
    if attacking == "Away":
        cmap = cmap.reversed()
    fig, axes = plt.subplots(1, 2, figsize=(16, 5.6))
    for ax, surf, title in [(axes[0], V, "Step 1: Voronoi (nearest player wins)"),
                            (axes[1], P, "Step 3: Spearman pitch control (velocity, reaction, uncertainty)")]:
        p = viz.tracking_pitch(line_zorder=2)
        p.draw(ax=ax)
        ax.imshow(surf, extent=(0, 106, 0, 68), origin="lower", cmap=cmap, vmin=0, vmax=1, alpha=0.75, zorder=1,
                  aspect="auto")
        for team, c in (("Home", viz.TEAM_A), ("Away", viz.TEAM_B)):
            ids = [q for q in metrica.players(tr, team) if not np.isnan(frame[f"{q}_x"])]
            px = np.array([frame[f"{q}_x"] for q in ids])
            py = np.array([frame[f"{q}_y"] for q in ids])
            vx = np.array([np.nan_to_num(frame[f"{q}_vx"]) for q in ids])
            vy = np.array([np.nan_to_num(frame[f"{q}_vy"]) for q in ids])
            ax.quiver(px, py, vx, vy, color=c, scale_units="xy", scale=1, width=0.0025, zorder=3)
            ax.scatter(px, py, s=70, color=c, edgecolor=viz.SURFACE, lw=1.5, zorder=4)
        ax.scatter(frame["ball_x"], frame["ball_y"], s=40, color=viz.INK, edgecolor=viz.SURFACE, zorder=5)
        ax.set_title(title)
    fig.suptitle(f"Metrica sample game 2: space at the moment of the assist for the {attacking.lower()} team's goal "
                 f"(blue = home control, orange = away). Arrows = velocity over 1 s.",
                 x=0.01, ha="left", fontsize=10, color=viz.INK_2)
    viz.save(fig, "l6_pitch_control_voronoi_vs_spearman")
    plt.close(fig)

    fig, ax = plt.subplots(figsize=(8, 6))
    d = phys[phys["minutes"] > 60].sort_values("distance_per90_km")
    cols = [viz.TEAM_A if t == "Home" else viz.TEAM_B for t in d["team"]]
    ax.barh(d["player"], d["distance_per90_km"], color=cols, height=0.7, edgecolor=viz.SURFACE)
    ax.grid(axis="y", visible=False)
    ax.set_xlabel("Distance covered per 90 (km)")
    ax.set_title("Physical output from tracking data (Metrica game 2)")
    viz.subtitle(ax, "Blue = home, orange = away. Goalkeepers ~3.5 km; outfield 9-12 km.")
    viz.save(fig, "l6_physical_distance")
    plt.close(fig)
    _log("tracking showcase", t0)


STEPS = {"vaep_plots": vaep_plots, "match": match_report, "tournament": tournament_tables, "warehouse": warehouse_stats,
         "scouting": scouting_showcase, "xg": xg_showcase, "xt": xt_showcase, "vaep": vaep_showcase,
         "tracking": tracking_showcase}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", nargs="*", choices=list(STEPS))
    args = ap.parse_args()
    RESULTS.mkdir(parents=True, exist_ok=True)
    config.FIGURES_DIR.mkdir(parents=True, exist_ok=True)
    summary_path = RESULTS / "summary.json"
    if summary_path.exists():
        SUMMARY.update(json.loads(summary_path.read_text()))
    for name in (args.only or [k for k in STEPS if k != "vaep_plots"]):
        STEPS[name]()
        summary_path.write_text(json.dumps(SUMMARY, indent=2, default=float))


if __name__ == "__main__":
    main()
