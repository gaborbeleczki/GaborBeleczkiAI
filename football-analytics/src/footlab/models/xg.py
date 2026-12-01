"""Expected goals (Level 4): from a two-feature logistic regression to a
gradient-boosted model that reads the defensive picture at the moment of the shot.

The progression mirrors how xG evolved in industry:

1. distance + angle                       (early public models, ~2012)
2. + body part, shot type, assist type,   (Opta/StatsBomb-era event models)
     game situation
3. + freeze-frame features: defenders in  (StatsBomb, 2018+; tracking-based
     the shooting cone, goalkeeper position   models at clubs today)

Validation is grouped **by match**: shots from the same match share context, so
a random split leaks information and flatters the model.
"""
from __future__ import annotations

import json
import pickle
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import brier_score_loss, log_loss, roc_auc_score
from sklearn.model_selection import GroupKFold

from footlab.geometry import (GOAL_X, GOAL_Y, POST_LEFT_Y, POST_RIGHT_Y, distance_to_goal,
                              goal_angle, point_in_triangle)

PLAY_PATTERNS = ["Regular Play", "From Counter", "From Corner", "From Free Kick", "From Throw In",
                 "From Goal Kick", "From Keeper", "From Kick Off"]
TECHNIQUES = ["Normal", "Half Volley", "Volley", "Lob", "Backheel", "Overhead Kick", "Diving Header"]


# --------------------------------------------------------------------------- #
# Data
# --------------------------------------------------------------------------- #
def shot_table(ev: pd.DataFrame) -> pd.DataFrame:
    """Shots (no shootouts) joined with their key pass, plus the target ``goal``."""
    shots = ev[(ev["type"] == "Shot") & (ev["period"] <= 4)].copy()
    pass_cols = ["id", "pass_cross", "pass_cut_back", "pass_switch", "pass_height",
                 "pass_technique", "pass_type", "pass_length", "x", "y"]
    passes = ev.loc[ev["type"].eq("Pass"), [c for c in pass_cols if c in ev]].rename(
        columns={c: f"kp_{c}" if not c.startswith("pass_") else c.replace("pass_", "kp_")
                 for c in pass_cols})
    shots = shots.merge(passes, left_on="shot_key_pass_id", right_on="kp_id", how="left")
    shots["goal"] = shots["outcome"].eq("Goal").astype(int)
    return shots.reset_index(drop=True)


# --------------------------------------------------------------------------- #
# Features
# --------------------------------------------------------------------------- #
def _freeze_frame_features(ff_json, sx: float, sy: float) -> dict:
    out = {"ff_n_def_cone": np.nan, "ff_n_att_cone": np.nan, "ff_gk_in_cone": np.nan,
           "ff_gk_dist_goal": np.nan, "ff_gk_dist_line": np.nan, "ff_gk_dist_shooter": np.nan,
           "ff_nearest_def": np.nan, "ff_n_def_within_3": np.nan, "ff_n_def_within_6": np.nan}
    if not isinstance(ff_json, str):
        return out
    ff = json.loads(ff_json)
    if not ff:
        return out
    opp = [p for p in ff if not p["teammate"]]
    mates = [p for p in ff if p["teammate"]]
    gk = [p for p in opp if p.get("keeper")]
    field_opp = [p for p in opp if not p.get("keeper")]
    if field_opp:
        ox = np.array([p["x"] for p in field_opp])
        oy = np.array([p["y"] for p in field_opp])
        in_cone = point_in_triangle(ox, oy, sx, sy, GOAL_X, POST_LEFT_Y, GOAL_X, POST_RIGHT_Y)
        d = np.hypot(ox - sx, oy - sy)
        out.update(ff_n_def_cone=int(in_cone.sum()), ff_nearest_def=float(d.min()),
                   ff_n_def_within_3=int((d <= 3).sum()), ff_n_def_within_6=int((d <= 6).sum()))
    else:
        out.update(ff_n_def_cone=0, ff_nearest_def=40.0, ff_n_def_within_3=0, ff_n_def_within_6=0)
    if mates:
        mx = np.array([p["x"] for p in mates])
        my = np.array([p["y"] for p in mates])
        out["ff_n_att_cone"] = int(point_in_triangle(mx, my, sx, sy, GOAL_X, POST_LEFT_Y,
                                                     GOAL_X, POST_RIGHT_Y).sum())
    else:
        out["ff_n_att_cone"] = 0
    if gk:
        gx, gy = gk[0]["x"], gk[0]["y"]
        out["ff_gk_in_cone"] = int(point_in_triangle(gx, gy, sx, sy, GOAL_X, POST_LEFT_Y,
                                                     GOAL_X, POST_RIGHT_Y))
        out["ff_gk_dist_goal"] = float(np.hypot(GOAL_X - gx, GOAL_Y - gy))
        out["ff_gk_dist_shooter"] = float(np.hypot(gx - sx, gy - sy))
        # perpendicular distance from GK to the line shooter -> goal centre
        vx, vy = GOAL_X - sx, GOAL_Y - sy
        out["ff_gk_dist_line"] = float(abs(vx * (sy - gy) - (sx - gx) * vy) / (np.hypot(vx, vy) + 1e-9))
    return out


def build_features(shots: pd.DataFrame, freeze_frame: bool = True) -> pd.DataFrame:
    """Model matrix for non-penalty shots. Missing values are left as NaN
    (gradient boosting handles them; the logistic baseline uses only geometry)."""
    X = pd.DataFrame(index=shots.index)
    X["distance"] = distance_to_goal(shots["x"], shots["y"])
    X["angle"] = goal_angle(shots["x"], shots["y"])
    X["x"] = shots["x"]
    X["abs_y_offset"] = (shots["y"] - GOAL_Y).abs()
    X["is_head"] = shots["shot_body_part"].eq("Head").astype(int)
    X["is_other_body"] = shots["shot_body_part"].eq("Other").astype(int)
    X["is_free_kick"] = shots["shot_type"].eq("Free Kick").astype(int)
    for t in TECHNIQUES[1:]:
        X[f"tech_{t.lower().replace(' ', '_')}"] = shots["shot_technique"].eq(t).astype(int)
    for p in PLAY_PATTERNS[1:]:
        X[f"pp_{p.lower().replace(' ', '_')}"] = shots["play_pattern"].eq(p).astype(int)
    for flag in ("shot_first_time", "shot_one_on_one", "shot_open_goal", "shot_follows_dribble",
                 "shot_aerial_won", "under_pressure"):
        X[flag.replace("shot_", "")] = shots[flag].astype(int) if flag in shots else 0
    X["assisted"] = shots["shot_key_pass_id"].notna().astype(int)
    X["kp_cross"] = shots.get("kp_cross", pd.Series(False, index=shots.index)).fillna(False).astype(int)
    X["kp_cut_back"] = shots.get("kp_cut_back", pd.Series(False, index=shots.index)).fillna(False).astype(int)
    X["kp_through_ball"] = shots.get("kp_technique", pd.Series(index=shots.index)).eq("Through Ball").astype(int)
    X["kp_high"] = shots.get("kp_height", pd.Series(index=shots.index)).eq("High Pass").astype(int)
    X["kp_set_piece"] = shots.get("kp_type", pd.Series(index=shots.index)).isin(
        ["Corner", "Free Kick", "Throw-in"]).astype(int)
    X["kp_length"] = shots.get("kp_length", pd.Series(np.nan, index=shots.index))
    if freeze_frame and "shot_freeze_frame" in shots:
        ff = [
            _freeze_frame_features(f, sx, sy)
            for f, sx, sy in zip(shots["shot_freeze_frame"], shots["x"], shots["y"])
        ]
        X = X.join(pd.DataFrame(ff, index=shots.index))
    return X.astype(float)


GEOMETRY = ["distance", "angle"]

FEATURE_LABELS = {
    "distance": "Distance to goal", "angle": "Goal opening angle", "x": "Shot x (depth)",
    "abs_y_offset": "Distance from centre line", "is_head": "Header", "is_other_body": "Other body part",
    "is_free_kick": "Direct free kick", "assisted": "Assisted", "kp_cross": "Assist: cross",
    "kp_cut_back": "Assist: cut-back", "kp_through_ball": "Assist: through ball", "kp_high": "Assist: high pass",
    "kp_set_piece": "Assist: set piece", "kp_length": "Assist pass length", "first_time": "First-time shot",
    "one_on_one": "One-on-one", "open_goal": "Open goal", "follows_dribble": "After a dribble",
    "aerial_won": "Aerial won", "under_pressure": "Under pressure",
    "ff_n_def_cone": "Defenders in shooting cone", "ff_n_att_cone": "Teammates in shooting cone",
    "ff_gk_in_cone": "Keeper in shooting cone", "ff_gk_dist_goal": "Keeper distance from goal",
    "ff_gk_dist_line": "Keeper off the shot line", "ff_gk_dist_shooter": "Keeper distance to shooter",
    "ff_nearest_def": "Nearest defender distance", "ff_n_def_within_3": "Defenders within 3 yd",
    "ff_n_def_within_6": "Defenders within 6 yd",
    **{f"tech_{t.lower().replace(' ', '_')}": f"Technique: {t.lower()}" for t in TECHNIQUES[1:]},
    **{f"pp_{p.lower().replace(' ', '_')}": f"Pattern: {p.lower()}" for p in PLAY_PATTERNS[1:]},
}


# --------------------------------------------------------------------------- #
# Evaluation
# --------------------------------------------------------------------------- #
def evaluate(y, p) -> dict:
    p = np.clip(np.asarray(p, float), 1e-6, 1 - 1e-6)
    y = np.asarray(y, int)
    bins = np.clip((p * 10).astype(int), 0, 9)
    ece = sum(abs(y[bins == b].mean() - p[bins == b].mean()) * (bins == b).mean()
              for b in range(10) if (bins == b).any())
    return {"n": len(y), "goals": int(y.sum()), "xg_sum": float(p.sum()),
            "log_loss": log_loss(y, p), "brier": brier_score_loss(y, p),
            "roc_auc": roc_auc_score(y, p), "ece": float(ece)}


def calibration_table(y, p, bins: int = 10) -> pd.DataFrame:
    p = np.asarray(p, float)
    edges = np.quantile(p, np.linspace(0, 1, bins + 1))
    edges[0], edges[-1] = 0, 1
    idx = np.clip(np.searchsorted(edges, p, side="right") - 1, 0, bins - 1)
    df = pd.DataFrame({"y": y, "p": p, "bin": idx})
    return df.groupby("bin").agg(predicted=("p", "mean"), observed=("y", "mean"), n=("y", "size"))


# --------------------------------------------------------------------------- #
# Models
# --------------------------------------------------------------------------- #
LGBM_PARAMS = dict(n_estimators=600, learning_rate=0.02, num_leaves=15, min_child_samples=40,
                   subsample=0.8, subsample_freq=1, colsample_bytree=0.8, reg_lambda=2.0,
                   objective="binary", verbose=-1)


@dataclass
class XGModel:
    """Non-penalty xG model + an empirical penalty conversion rate."""
    kind: str = "gbm"                      # "logit" (geometry only) or "gbm"
    freeze_frame: bool = True
    params: dict = field(default_factory=lambda: dict(LGBM_PARAMS))
    model: object = None
    columns: list = field(default_factory=list)
    penalty_xg: float = 0.78

    def _X(self, shots):
        X = build_features(shots, freeze_frame=self.freeze_frame and self.kind == "gbm")
        if self.kind == "logit":
            X = X[GEOMETRY + ["is_head"]].copy()
            X["log_distance"] = np.log(X["distance"] + 1)
        return X

    def fit(self, shots: pd.DataFrame) -> "XGModel":
        pens = shots["shot_type"].eq("Penalty")
        if pens.any():
            self.penalty_xg = float(shots.loc[pens, "goal"].mean())
        s = shots[~pens]
        X = self._X(s)
        self.columns = list(X.columns)
        if self.kind == "logit":
            self.model = LogisticRegression(max_iter=1000).fit(X, s["goal"])
        else:
            import lightgbm as lgb

            self.model = lgb.LGBMClassifier(**self.params).fit(X, s["goal"])
        return self

    def predict(self, shots: pd.DataFrame) -> np.ndarray:
        out = np.full(len(shots), self.penalty_xg)
        pens = shots["shot_type"].eq("Penalty").to_numpy()
        if (~pens).any():
            X = self._X(shots[~pens])[self.columns]
            out[~pens] = self.model.predict_proba(X)[:, 1]
        return out

    def shap_values(self, shots: pd.DataFrame) -> pd.DataFrame:
        """Per-feature contributions (log-odds) from LightGBM's built-in TreeSHAP."""
        if self.kind != "gbm":
            raise ValueError("SHAP contributions are available for the gbm model")
        X = self._X(shots)[self.columns]
        contrib = self.model.predict_proba(X, pred_contrib=True)
        return pd.DataFrame(contrib, index=X.index, columns=self.columns + ["base_value"])

    def save(self, path: str | Path) -> None:
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        with open(path, "wb") as f:
            pickle.dump(self, f)

    @staticmethod
    def load(path: str | Path) -> "XGModel":
        with open(path, "rb") as f:
            return pickle.load(f)


def cross_val_predict(shots: pd.DataFrame, make_model, n_splits: int = 5) -> np.ndarray:
    """Out-of-fold predictions with folds grouped by match."""
    oof = np.zeros(len(shots))
    for train, test in GroupKFold(n_splits=n_splits).split(shots, groups=shots["match_id"]):
        m = make_model().fit(shots.iloc[train])
        oof[test] = m.predict(shots.iloc[test])
    return oof
