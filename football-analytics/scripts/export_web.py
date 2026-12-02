"""Export compact JSON for the Matchday Lab web app (web/data/l1..l7.json).

    python scripts/export_web.py        # needs the core bundle, Metrica data and a showcase run

Everything here is derived from the same pipeline as the lessons, so the
browser shows the real data and the real model parameters.
"""
from __future__ import annotations

import json
import math
import warnings

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import GroupKFold

from footlab import config, metrics, scouting
from footlab.data import metrica, statsbomb as sb, warehouse as wh
from footlab.models import finishing, xg
from footlab.models.xt import ExpectedThreat
from footlab.tracking import kinematics

warnings.filterwarnings("ignore")
OUT = config.PROJECT_ROOT / "web" / "data"
RESULTS = config.PROJECT_ROOT / "reports" / "results"
FINAL = config.WC2022_FINAL_ID


def clean(o):
    if isinstance(o, dict):
        return {str(k): clean(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [clean(v) for v in o]
    if isinstance(o, (np.integer,)):
        return int(o)
    if isinstance(o, (np.floating, float)):
        return None if (o is None or math.isnan(o) or math.isinf(o)) else round(float(o), 4)
    if isinstance(o, (np.bool_,)):
        return bool(o)
    if o is pd.NA or o is pd.NaT:
        return None
    if isinstance(o, str):
        return _NAME_FIX.get(o, o)
    return o


_NAME_FIX = {"Randal Kolo": "Randal Kolo Muani"}   # StatsBomb's nickname field is truncated upstream


def dump(name: str, obj) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    p = OUT / f"{name}.json"
    p.write_text(json.dumps(clean(obj), ensure_ascii=False, separators=(",", ":")))
    print(f"{name}.json  {p.stat().st_size / 1024:.0f} KB")


def short_names(keys=None):
    return wh.player_names(keys)


# --------------------------------------------------------------------------- L1 / L2: the final
def export_final():
    raw = sb.fetch_json(f"events/{FINAL}.json")
    ev = sb.events(FINAL)
    lu = sb.lineups(FINAL)
    names = lu.set_index("player_id")["display_name"]
    kit = lu.set_index("player_id")["jersey_number"]
    teams = ["Argentina", "France"]

    by_id = {e["id"]: e for e in raw}
    pen = ev[(ev["type"] == "Shot") & (ev["shot_type"] == "Penalty") & (ev["period"] == 1)].iloc[0]
    first_pass = ev[(ev["type"] == "Pass") & (ev["team"] == "Argentina")].iloc[0]
    carry = ev[(ev["type"] == "Carry") & (ev["team"] == "Argentina")].iloc[3]
    raw_pen = dict(by_id[pen["id"]])
    shot = dict(raw_pen["shot"])
    raw_pen["shot"] = shot
    raw_examples = [
        {"label": "Messi's penalty, 23'", "raw": raw_pen},
        {"label": "Argentina's first pass", "raw": by_id[first_pass["id"]]},
        {"label": "A carry", "raw": by_id[carry["id"]]},
    ]
    flat_cols = ["id", "index", "period", "minute", "second", "type", "team", "team_id", "player", "player_id",
                 "position", "possession", "play_pattern", "x", "y", "end_x", "end_y", "outcome", "under_pressure",
                 "shot_statsbomb_xg", "shot_type", "shot_body_part", "shot_technique", "pass_length", "pass_height",
                 "pass_recipient", "pass_body_part", "duration", "game_time"]
    flat_examples = []
    for r in (pen, first_pass, carry):
        row = {c: r.get(c) for c in flat_cols if c in r.index and pd.notna(r.get(c))}
        flat_examples.append(row)

    # compact event table
    type_list = list(ev["type"].value_counts().index)
    out_list = sorted(set(ev["outcome"].dropna()))
    det_vals = sorted(set(ev["pass_type"].dropna()) | set(ev["duel_type"].dropna()) | set(ev["shot_type"].dropna()))
    pids = sorted(set(ev["player_id"].dropna().astype(int)) | set(ev["pass_recipient_id"].dropna().astype(int)))
    pidx = {p: i for i, p in enumerate(pids)}
    players = []
    team_of = ev.dropna(subset=["player_id"]).drop_duplicates("player_id").set_index("player_id")["team"]
    pos_of = (ev.dropna(subset=["player_id", "position"]).groupby("player_id")["position"]
              .agg(lambda s: s.value_counts().index[0]))
    for p in pids:
        players.append({"n": names.get(p, str(p)), "k": kit.get(p), "t": teams.index(team_of.get(p, "Argentina")),
                        "pos": pos_of.get(p)})
    rows = []
    for _, r in ev.iterrows():
        det = r["pass_type"] if r["type"] == "Pass" else r["duel_type"] if r["type"] == "Duel" else \
            r["shot_type"] if r["type"] == "Shot" else None
        rows.append([
            type_list.index(r["type"]),
            teams.index(r["team"]) if r["team"] in teams else -1,
            pidx.get(int(r["player_id"])) if pd.notna(r["player_id"]) else None,
            int(r["period"]), round(float(r["game_time"]), 2),
            None if pd.isna(r["x"]) else round(float(r["x"]), 1),
            None if pd.isna(r["y"]) else round(float(r["y"]), 1),
            None if pd.isna(r["end_x"]) else round(float(r["end_x"]), 1),
            None if pd.isna(r["end_y"]) else round(float(r["end_y"]), 1),
            out_list.index(r["outcome"]) if pd.notna(r["outcome"]) else None,
            None if pd.isna(r.get("shot_statsbomb_xg")) else round(float(r["shot_statsbomb_xg"]), 4),
            det_vals.index(det) if isinstance(det, str) else None,
            pidx.get(int(r["pass_recipient_id"])) if pd.notna(r.get("pass_recipient_id")) else None,
            int(r["possession"]),
            1 if r["under_pressure"] else 0,
        ])
    subs = ev[ev["type"] == "Substitution"].groupby("team")["game_time"].min()
    l1 = {
        "teams": teams, "types": type_list, "outcomes": out_list, "details": det_vals, "players": players,
        "cols": ["type", "team", "player", "period", "minute", "x", "y", "end_x", "end_y", "outcome", "xg",
                 "detail", "recipient", "possession", "pressure"],
        "events": rows, "first_sub": {t: float(subs.get(t, 200)) for t in teams},
        "raw_examples": raw_examples, "flat_examples": flat_examples,
        "match": {"date": "2022-12-18", "stadium": "Lusail Stadium", "score": [3, 3], "pens": [4, 2]},
    }
    dump("l1", l1)


# --------------------------------------------------------------------------- L2
def export_l2():
    ev = wh.load_events(["wc2022"])
    mins = wh.load_minutes(["wc2022"])
    names = short_names(["wc2022"])
    tot = metrics.player_totals(ev)
    m = mins.groupby("player_id")["minutes"].sum()
    pos = metrics.position_groups(ev)
    team = mins.sort_values("minutes", ascending=False).drop_duplicates("player_id").set_index("player_id")["team"]
    rows = []
    for pid in tot.index:
        if pid not in m.index:
            continue
        rows.append([names.get(pid, str(pid)), team.get(pid), pos.get(pid), round(float(m[pid]), 1),
                     round(float(tot.loc[pid, "npxg"]), 3), int(tot.loc[pid, "shots"]), int(tot.loc[pid, "np_goals"]),
                     round(float(tot.loc[pid, "xa"]), 3), int(tot.loc[pid, "progressive_passes"]),
                     int(tot.loc[pid, "progressive_carries"])])
    tm = metrics.team_match_summary(ev)
    teams = tm.groupby("team").agg(matches=("match_id", "nunique"), xg=("xg", "mean"), xga=("xg_against", "mean"),
                                   possession=("possession", "mean"), ppda=("ppda", "mean"),
                                   tilt=("field_tilt", "mean"), prog=("progressive_actions", "mean"),
                                   goals=("goals", "sum"), ga=("goals_against", "sum")).reset_index()
    dump("l2", {"player_cols": ["name", "team", "pos", "minutes", "npxg", "shots", "np_goals", "xa", "prog_passes",
                                "prog_carries"],
                "players": rows, "teams": teams.round(3).to_dict(orient="records")})


# --------------------------------------------------------------------------- L3
def export_l3():
    keys = ["wc2022", "euro2024", "euro2020", "copa2024", "afcon2023"]
    ev = wh.load_events(keys)
    table = metrics.player_table(ev, wh.load_minutes(keys), wh.player_names(keys), min_minutes=270)
    mets = sorted({m for v in scouting.ROLE_METRICS.values() for m in v})
    players = [[r["name"], r["team"], r["position_group"], round(float(r["minutes"]))] +
               [round(float(r[m]), 3) for m in mets] for _, r in table.iterrows()]
    overview = pd.read_csv(RESULTS / "warehouse_overview.csv")
    comp_keys = wh.built_keys()
    labels = {k: config.COMPETITIONS[k].label for k in comp_keys}
    scorers, xgt = {}, {}
    for k in comp_keys:
        scorers[k] = wh.sql(f"""SELECT player, COUNT(*) AS goals, ROUND(SUM(shot_statsbomb_xg),2) AS xg
                               FROM shots WHERE competition_key='{k}' AND outcome='Goal' AND period<=4
                               GROUP BY player ORDER BY goals DESC, xg DESC LIMIT 8""").to_dict(orient="records")
        xgt[k] = wh.sql(f"""SELECT team, COUNT(DISTINCT match_id) AS matches, ROUND(SUM(shot_statsbomb_xg),1) AS xg,
                                   COUNT(*) FILTER (WHERE outcome='Goal') AS goals
                            FROM shots WHERE competition_key='{k}' AND period<=4
                            GROUP BY team ORDER BY xg DESC LIMIT 10""").to_dict(orient="records")
    pl = wh.sql("""
        WITH tm AS (SELECT t.match_id, t.team, t.xg, t.goals, o.xg AS xga, o.goals AS ga
                    FROM team_match t JOIN team_match o ON o.match_id=t.match_id AND o.team<>t.team
                    WHERE t.competition_key='pl1516')
        SELECT team, COUNT(*) AS played,
               SUM(CASE WHEN goals>ga THEN 3 WHEN goals=ga THEN 1 ELSE 0 END) AS points,
               SUM(goals)-SUM(ga) AS goal_diff, ROUND(SUM(xg)-SUM(xga),1) AS xg_diff
        FROM tm GROUP BY team ORDER BY points DESC LIMIT 10""").to_dict(orient="records")
    sizes = {}
    for t in ("events", "frames_360", "minutes", "lineups", "matches"):
        d = config.PROCESSED_DIR / t
        sizes[t] = sum(p.stat().st_size for p in d.glob("*.parquet")) / 1e6
    raw_mb = sum(p.stat().st_size for p in config.STATSBOMB_RAW.rglob("*.json")) / 1e6
    dump("l3", {"metric_cols": mets, "players": players, "overview": overview.to_dict(orient="records"),
                "labels": labels, "scorers": scorers, "xg_tables": xgt, "pl1516": pl,
                "sizes_mb": sizes, "raw_mb": raw_mb, "role_metrics": scouting.ROLE_METRICS,
                "metric_labels": scouting.LABELS})


# --------------------------------------------------------------------------- L4
NAME_FIX = {"Randal Kolo": "Randal Kolo Muani"}   # nickname field truncated upstream

FF_FEATS = ["distance", "angle", "log_distance", "is_head", "ff_n_def_cone", "ff_gk_in_cone",
            "ff_gk_dist_line", "ff_nearest_def"]


def _ff_matrix(X: pd.DataFrame) -> pd.DataFrame:
    Z = X.copy()
    Z["log_distance"] = np.log(Z["distance"] + 1)
    Z["ff_nearest_def"] = Z["ff_nearest_def"].clip(0, 15)
    Z["ff_gk_dist_line"] = Z["ff_gk_dist_line"].clip(0, 15)
    return Z[FF_FEATS]


def export_l4():
    shots = pd.read_parquet(config.PROCESSED_DIR / "shots_all.parquet")
    nonpen = shots[shots["shot_type"] != "Penalty"].reset_index(drop=True)
    X = xg.build_features(nonpen)
    d = X["distance"]
    bins = np.arange(0, 42, 2)
    cut = pd.cut(d, bins)
    dist = nonpen.groupby(cut)["goal"].agg(["mean", "size"]).reset_index()
    dist_bins = [{"lo": float(b.left), "hi": float(b.right), "rate": float(r), "n": int(n)}
                 for b, r, n in zip(dist[d.name if d.name in dist else "distance"], dist["mean"], dist["size"]) if n > 0]

    geo = xg.XGModel(kind="logit").fit(shots)
    geo_coef = dict(zip(geo.columns, geo.model.coef_[0]))
    Z = _ff_matrix(X)
    ok = Z.notna().all(axis=1)
    ffm = LogisticRegression(max_iter=2000).fit(Z[ok], nonpen.loc[ok, "goal"])
    oof = np.zeros(ok.sum())
    Zok, yok, gok = Z[ok].reset_index(drop=True), nonpen.loc[ok, "goal"].reset_index(drop=True), nonpen.loc[ok, "match_id"].reset_index(drop=True)
    for tr, te in GroupKFold(5).split(Zok, groups=gok):
        oof[te] = LogisticRegression(max_iter=2000).fit(Zok.iloc[tr], yok.iloc[tr]).predict_proba(Zok.iloc[te])[:, 1]
    ff_eval = xg.evaluate(yok, oof)

    # famous shots from the final, explained by a GBM trained without the final
    gbm = xg.XGModel(kind="gbm").fit(shots[shots["match_id"] != FINAL])
    ev = sb.events(FINAL)
    lu = sb.lineups(FINAL).set_index("player_id")["display_name"]
    pick = [(35.37, "Di María's goal"), (80.98, "Mbappé's volley"), (107.97, "Messi's winner in extra time"),
            (104.47, "Lautaro, blocked"), (122.73, "Kolo Muani, saved by Martínez"), (59.85, "Messi, off target")]
    fs = shots[shots["match_id"] == FINAL]
    famous = []
    for t, label in pick:
        s = fs.iloc[(fs["game_time"] - t).abs().argmin()]
        frame = json.loads(s["shot_freeze_frame"]) if isinstance(s["shot_freeze_frame"], str) else []
        contrib = gbm.shap_values(s.to_frame().T).iloc[0].drop("base_value")
        top = contrib.reindex(contrib.abs().sort_values(ascending=False).index).head(6)
        famous.append({
            "label": label, "player": NAME_FIX.get(lu.get(s["player_id"], s["player"]), lu.get(s["player_id"], s["player"])), "team": s["team"], "minute": float(s["game_time"]),
            "x": float(s["x"]), "y": float(s["y"]), "head": bool(s["shot_body_part"] == "Head"),
            "technique": s["shot_technique"], "outcome": s["outcome"], "sb_xg": float(s["shot_statsbomb_xg"]),
            "gbm_xg": float(gbm.predict(s.to_frame().T)[0]),
            "frame": [{"x": p["x"], "y": p["y"], "tm": p["teammate"], "gk": p["keeper"]} for p in frame],
            "shap": [{"f": xg.FEATURE_LABELS.get(k, k), "v": float(v)} for k, v in top.items()],
        })
    comp = pd.read_csv(RESULTS / "xg_model_comparison.csv")
    oofdf = pd.read_parquet(config.PROCESSED_DIR / "xg_oof.parquet")
    cal = {}
    for col, name in (("xg_gbm", "ours"), ("shot_statsbomb_xg", "statsbomb")):
        t = xg.calibration_table(oofdf["goal"], oofdf[col], bins=12)
        cal[name] = t.reset_index().to_dict(orient="records")
    shap_imp = gbm.shap_values(nonpen.sample(4000, random_state=0)).drop(columns="base_value").abs().mean()
    shap_imp = shap_imp.sort_values(ascending=False).head(12)
    by = nonpen.groupby("player_id").agg(goals=("goal", "sum"), xg=("shot_statsbomb_xg", "sum"), shots=("goal", "size"))
    by = by[by["xg"] >= 3]
    shr = finishing.shrink(by, prior_sd=0.15)
    shr["name"] = wh.player_names().reindex(shr.index).values
    top = shr.sort_values("raw_ratio", ascending=False).head(12)
    dump("l4", {
        "dist_bins": dist_bins,
        "geo": {"intercept": float(geo.model.intercept_[0]), "coef": geo_coef},
        "ff": {"intercept": float(ffm.intercept_[0]), "coef": dict(zip(FF_FEATS, ffm.coef_[0])),
               "eval": ff_eval},
        "famous": famous, "comparison": comp.to_dict(orient="records"), "calibration": cal,
        "shap": [{"f": xg.FEATURE_LABELS.get(k, k), "v": float(v), "ff": k.startswith("ff_")} for k, v in shap_imp.items()],
        "finishers": top[["name", "shots", "goals", "xg", "raw_ratio", "posterior_mean", "ci_low", "ci_high"]].to_dict(orient="records"),
        "league_mean": float(shr.attrs["prior"]["mean"]),
        "split_half": float(finishing.split_half_reliability(nonpen)),
        "penalty_rate": float(shots.loc[shots["shot_type"] == "Penalty", "goal"].mean()),
        "n_shots": int(len(nonpen)),
    })


# --------------------------------------------------------------------------- L5
def export_l5():
    cols = ["match_id", "competition_key", "period", "type", "x", "y", "end_x", "end_y", "outcome", "pass_type",
            "shot_type", "player_id", "team"]
    allev = wh.load_events(columns=cols)
    model = ExpectedThreat().fit(allev)
    n = model.nx * model.ny
    T = model.transition
    ii, jj = np.nonzero(T > 2e-4)
    sparse = [[int(i), int(j), round(float(T[i, j]), 5)] for i, j in zip(ii, jj)]

    ev = sb.events(FINAL)
    names = sb.lineups(FINAL).set_index("player_id")["display_name"]
    v = pd.read_parquet(config.PROCESSED_DIR / "vaep_values.parquet", filters=[("match_id", "=", FINAL)])
    seq_ev = ev[(ev["possession"] == 52)]
    seq = v[v["event_id"].isin(seq_ev["id"])].merge(seq_ev[["id", "game_time", "type", "index"]], left_on="event_id",
                                                     right_on="id").sort_values("index")
    seq_rows = [{"player": names.get(r["player_id"], ""), "team": r["team"], "type": r["type_name"],
                 "result": r["result_name"], "x": r["start_x"], "y": r["start_y"], "ex": r["end_x"], "ey": r["end_y"],
                 "t": r["game_time"], "ps": r["p_scores"], "pc": r["p_concedes"], "off": r["offensive_value"],
                 "def": r["defensive_value"], "v": r["vaep_value"],
                 "xt": float(model.value(r["end_x"], r["end_y"]) - model.value(r["start_x"], r["start_y"]))
                 if r["type_name"] in ("pass", "dribble", "cross") and r["result_name"] == "success" else None}
                for _, r in seq.iterrows()]
    pl = pd.read_csv(RESULTS / "vaep_top_pl1516.csv").head(15)
    tour = pd.read_csv(RESULTS / "vaep_top_tournaments.csv").head(15)
    keep = ["name", "team", "minutes", "offensive_value_p90", "defensive_value_p90", "vaep_value_p90"]
    xt_top = pd.read_csv(RESULTS / "xt_top_pl1516.csv").head(10)
    by_type = pd.read_csv(RESULTS / "vaep_by_action_type.csv")
    dump("l5", {"nx": model.nx, "ny": model.ny, "s": model.shot_prob.ravel().tolist(),
                "g": model.goal_prob.ravel().tolist(), "m": model.move_prob.ravel().tolist(), "T": sparse,
                "grid": model.grid.ravel().tolist(), "iterations": len(model.history) - 1,
                "sequence": seq_rows, "vaep_pl": pl[keep].to_dict(orient="records"),
                "vaep_tour": tour[keep].to_dict(orient="records"), "xt_pl": xt_top.to_dict(orient="records"),
                "by_type": by_type.to_dict(orient="records"), "n_actions": 1360540})


# --------------------------------------------------------------------------- L6
def export_l6():
    tr = kinematics.add_velocities(metrica.tracking(2))
    ev = metrica.events(2)
    goals = ev[(ev["type"] == "SHOT") & ev["subtype"].str.contains("GOAL", na=False) & ~ev["subtype"].str.contains("OUT", na=False)]
    g = goals.iloc[0]
    prev = ev.iloc[: ev.index.get_loc(g.name)]
    assist = prev[(prev["type"] == "PASS") & (prev["team"] == g["team"])].iloc[-1]
    f0, f1 = int(assist["start_frame"]) - 300, int(g["start_frame"]) + 40
    clip = tr.loc[f0:f1:2]
    ids = metrica.players(tr)
    ids = [p for p in ids if not np.isnan(clip[f"{p}_x"]).all()]
    frames = []
    for fr, r in clip.iterrows():
        row = [int(fr), round(float(r["time"]), 2),
               None if np.isnan(r["ball_x"]) else round(float(r["ball_x"]), 2),
               None if np.isnan(r["ball_y"]) else round(float(r["ball_y"]), 2)]
        for p in ids:
            vals = [r[f"{p}_x"], r[f"{p}_y"], r.get(f"{p}_vx", np.nan), r.get(f"{p}_vy", np.nan)]
            row += [None if np.isnan(v) else round(float(v), 2) for v in vals]
        frames.append(row)
    cev = ev[(ev["start_frame"] >= f0) & (ev["start_frame"] <= f1)]
    clip_events = [{"frame": int(r["start_frame"]), "end_frame": int(r["end_frame"]), "team": r["team"],
                    "type": r["type"], "subtype": r["subtype"] if isinstance(r["subtype"], str) else "",
                    "from": r["from"], "to": r["to"] if isinstance(r["to"], str) else ""} for _, r in cev.iterrows()]
    phys = kinematics.physical_summary(tr)
    gk = {"Home": metrica.goalkeeper(tr, "home"), "Away": metrica.goalkeeper(tr, "away")}
    grid = np.load(config.DATA_DIR / "models" / "xt_grid.npy")
    dump("l6", {"ids": ids, "frames": frames, "events": clip_events, "assist_frame": int(assist["start_frame"]),
                "goal_frame": int(g["start_frame"]), "attacking": g["team"], "gk": gk,
                "physical": phys.round(2).to_dict(orient="records"), "xt_grid": grid.ravel().tolist(),
                "fps": metrica.FPS, "step": 2})


# --------------------------------------------------------------------------- L7
def export_l7():
    keys = ["wc2022", "euro2024", "euro2020", "copa2024", "afcon2023"]
    ev = wh.load_events(keys)
    style = scouting.team_style_table(ev, metrics.team_match_summary(ev))
    style = style[style["matches"] >= 3].reset_index(drop=True)
    feats = list(scouting.STYLE_FEATURES)
    from sklearn.cluster import KMeans
    from sklearn.metrics import silhouette_score
    from sklearn.preprocessing import StandardScaler

    Zs = StandardScaler().fit_transform(style[feats])
    sil = {k: float(silhouette_score(Zs, KMeans(n_clusters=k, n_init=20, random_state=0).fit_predict(Zs)))
           for k in range(2, 7)}
    rows = [[r["team"], r["competition_key"], int(r["matches"])] + [round(float(r[f]), 4) for f in feats]
            for _, r in style.iterrows()]
    from footlab.llm.scout_report import SYSTEM_PROMPT
    dump("l7", {"features": feats, "feature_labels": scouting.STYLE_FEATURES, "phrases": scouting.STYLE_PHRASES,
                "rows": rows, "silhouette": sil, "system_prompt": SYSTEM_PROMPT})


# --------------------------------------------------------------------------- shots sample (builders, demos, stats)
def export_shots(n_matches: int = 320, seed: int = 7):
    """Match-complete sample of non-penalty shots with model features and both xGs."""
    path = config.PROCESSED_DIR / "shots_all.parquet"
    shots = pd.read_parquet(path) if path.exists() else xg.shot_table(wh.load_events())
    nonpen = shots[shots["shot_type"] != "Penalty"].reset_index(drop=True)
    oof_path = config.PROCESSED_DIR / "xg_oof.parquet"
    if oof_path.exists():
        oof = pd.read_parquet(oof_path).set_index("id")["xg_gbm"]
        nonpen["our_xg"] = nonpen["id"].map(oof)
    else:
        nonpen["our_xg"] = xg.cross_val_predict(nonpen, lambda: xg.XGModel(kind="gbm"))
    X = xg.build_features(nonpen)
    rng = np.random.default_rng(seed)
    mids = rng.choice(nonpen["match_id"].unique(), size=n_matches, replace=False)
    keep = nonpen["match_id"].isin(mids)
    s, F = nonpen[keep].reset_index(drop=True), X[keep].reset_index(drop=True)
    midx = {m: i for i, m in enumerate(sorted(s["match_id"].unique()))}
    comps = sorted(s["competition_key"].unique())

    def num(v, d=2, cap=None):
        if v is None or (isinstance(v, float) and math.isnan(v)):
            return None
        v = float(v)
        if cap is not None:
            v = min(cap, v)
        return round(v, d)

    rows = []
    for i in range(len(s)):
        r, f = s.iloc[i], F.iloc[i]
        rows.append([midx[r["match_id"]], comps.index(r["competition_key"]), num(r["x"], 1), num(r["y"], 1), int(r["goal"]),
                     int(f["is_head"]), int(f["first_time"]), int(f["under_pressure"]), int(f["pp_from_counter"]),
                     int(f["kp_cross"]), int(f["kp_through_ball"]), num(f["ff_n_def_cone"], 0), num(f["ff_gk_in_cone"], 0),
                     num(f["ff_gk_dist_line"], 2, 15), num(f["ff_nearest_def"], 2, 15), num(r["shot_statsbomb_xg"], 4),
                     num(r["our_xg"], 4)])
    dump("shots", {"cols": ["match", "comp", "x", "y", "goal", "head", "first_time", "under_pressure", "counter",
                            "cross", "through_ball", "def_cone", "gk_cone", "gk_line", "nearest_def", "sb_xg", "our_xg"],
                   "comps": comps, "rows": rows, "n_matches": n_matches,
                   "full": {"shots": int(len(nonpen)), "matches": int(nonpen["match_id"].nunique())}})


if __name__ == "__main__":
    import sys
    only = sys.argv[1:]
    if only:
        for name in only:
            globals()[name]()
        raise SystemExit
    export_shots()
    export_final()
    export_l2()
    export_l3()
    export_l4()
    export_l5()
    export_l6()
    export_l7()
