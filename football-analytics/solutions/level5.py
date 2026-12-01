"""Level 5 reference solutions: Expected Threat and VAEP building blocks."""
from __future__ import annotations

import numpy as np
import pandas as pd


def zone_of(x, y, nx: int = 16, ny: int = 12):
    x = np.clip(np.asarray(x, float), 0, 120 - 1e-9)
    y = np.clip(np.asarray(y, float), 0, 80 - 1e-9)
    return (x / 120 * nx).astype(int), (y / 80 * ny).astype(int)


def transition_matrix(start, end, success, n_zones: int) -> np.ndarray:
    start = np.asarray(start, int)
    end = np.asarray(end, int)
    success = np.asarray(success, bool)
    counts = np.zeros((n_zones, n_zones))
    np.add.at(counts, (start[success], end[success]), 1)
    moves = np.bincount(start, minlength=n_zones).astype(float)
    with np.errstate(invalid="ignore", divide="ignore"):
        return np.where(moves[:, None] > 0, counts / moves[:, None], 0.0)


def xt_value_iteration(s, g, m, T, n_iter: int = 50) -> np.ndarray:
    s, g, m = (np.asarray(a, float) for a in (s, g, m))
    xt = np.zeros_like(s)
    for _ in range(n_iter):
        xt = s * g + m * (np.asarray(T) @ xt)
    return xt


def xt_added(grid: np.ndarray, x, y, end_x, end_y) -> np.ndarray:
    ny, nx = grid.shape
    cx, cy = zone_of(x, y, nx, ny)
    ex, ey = zone_of(end_x, end_y, nx, ny)
    return grid[ey, ex] - grid[cy, cx]


def vaep_labels(team, goal, owngoal, n_future: int = 10) -> pd.DataFrame:
    team = np.asarray(team)
    goal = np.asarray(goal, bool)
    owngoal = np.asarray(owngoal, bool)
    n = len(team)
    scores = np.zeros(n, bool)
    concedes = np.zeros(n, bool)
    for i in range(n):
        for j in range(i, min(n, i + n_future)):
            same = team[j] == team[i]
            if (goal[j] and same) or (owngoal[j] and not same):
                scores[i] = True
            if (goal[j] and not same) or (owngoal[j] and same):
                concedes[i] = True
    return pd.DataFrame({"scores": scores, "concedes": concedes})


def vaep_value(p_scores, p_concedes, same_team_as_prev) -> pd.DataFrame:
    p_s = np.asarray(p_scores, float)
    p_c = np.asarray(p_concedes, float)
    same = np.asarray(same_team_as_prev, bool)
    prev_s = np.concatenate([[0.0], p_s[:-1]])
    prev_c = np.concatenate([[0.0], p_c[:-1]])
    before_s = np.where(same, prev_s, prev_c)
    before_c = np.where(same, prev_c, prev_s)
    before_s[0] = before_c[0] = 0.0
    off = p_s - before_s
    dfn = -(p_c - before_c)
    return pd.DataFrame({"offensive": off, "defensive": dfn, "vaep": off + dfn})
