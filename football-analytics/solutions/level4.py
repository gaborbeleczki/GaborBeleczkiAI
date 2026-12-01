"""Level 4 reference solutions: expected goals."""
from __future__ import annotations

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression


def shot_distance_angle(x, y):
    x, y = np.asarray(x, float), np.asarray(y, float)
    dist = np.hypot(120 - x, 40 - y)
    a1 = np.arctan2(36 - y, 120 - x)
    a2 = np.arctan2(44 - y, 120 - x)
    return dist, np.abs(a2 - a1)


def fit_logistic_xg(shots: pd.DataFrame) -> LogisticRegression:
    d, a = shot_distance_angle(shots["x"], shots["y"])
    X = np.column_stack([d, a])
    return LogisticRegression(max_iter=1000).fit(X, shots["goal"])


def log_loss_by_hand(y, p) -> float:
    y = np.asarray(y, float)
    p = np.clip(np.asarray(p, float), 1e-15, 1 - 1e-15)
    return float(-np.mean(y * np.log(p) + (1 - y) * np.log(1 - p)))


def calibration_bins(y, p, n_bins: int = 10) -> pd.DataFrame:
    y, p = np.asarray(y, float), np.asarray(p, float)
    b = np.clip((p * n_bins).astype(int), 0, n_bins - 1)
    df = pd.DataFrame({"bin": b, "y": y, "p": p})
    out = df.groupby("bin").agg(predicted=("p", "mean"), observed=("y", "mean"), n=("y", "size"))
    return out


def defenders_in_cone(shot_x: float, shot_y: float, freeze_frame: list[dict]) -> int:
    def sign(px, py, ax, ay, bx, by):
        return (px - bx) * (ay - by) - (ax - bx) * (py - by)

    count = 0
    for p in freeze_frame:
        if p["teammate"] or p.get("keeper"):
            continue
        d1 = sign(p["x"], p["y"], shot_x, shot_y, 120, 36)
        d2 = sign(p["x"], p["y"], 120, 36, 120, 44)
        d3 = sign(p["x"], p["y"], 120, 44, shot_x, shot_y)
        neg = (d1 < 0) or (d2 < 0) or (d3 < 0)
        pos = (d1 > 0) or (d2 > 0) or (d3 > 0)
        count += not (neg and pos)
    return count


def shrink_ratio(goals: float, xg: float, prior_mean: float = 1.0, prior_sd: float = 0.15) -> float:
    alpha = (prior_mean / prior_sd) ** 2
    beta = prior_mean / prior_sd ** 2
    return (alpha + goals) / (beta + xg)
