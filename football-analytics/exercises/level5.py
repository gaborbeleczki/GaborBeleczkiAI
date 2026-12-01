"""Level 5 exercises: Expected Threat and VAEP building blocks (all synthetic inputs).

Run:  footlab progress --level 5
"""
from __future__ import annotations

import numpy as np
import pandas as pd


def zone_of(x, y, nx: int = 16, ny: int = 12):
    """Map StatsBomb coordinates (120 x 80) to grid cells ``(col, row)`` as int arrays.

    col = floor(x / 120 * nx), row = floor(y / 80 * ny). Points on the far edge
    (x = 120 or y = 80) belong to the last cell, so clip before flooring.
    """
    raise NotImplementedError


def transition_matrix(start, end, success, n_zones: int) -> np.ndarray:
    """T[z, z'] = (# SUCCESSFUL moves from z to z') / (# ALL moves from z, successful or not).

    ``start`` and ``end`` are flat zone indices, ``success`` booleans. Rows with no moves are 0.
    Rows therefore sum to the success rate of moves from that zone (<= 1).
    """
    raise NotImplementedError


def xt_value_iteration(s, g, m, T, n_iter: int = 50) -> np.ndarray:
    """Iterate xT <- s*g + m * (T @ xT), starting from zeros, ``n_iter`` times. Return xT."""
    raise NotImplementedError


def xt_added(grid: np.ndarray, x, y, end_x, end_y) -> np.ndarray:
    """xT(end zone) - xT(start zone) for each move. ``grid`` has shape (ny, nx), indexed [row, col]."""
    raise NotImplementedError


def vaep_labels(team, goal, owngoal, n_future: int = 10) -> pd.DataFrame:
    """VAEP labels for a single match's action sequence.

    For action i, look at actions i .. i+n_future-1 (inclusive, within bounds):
      scores[i]   = any of them is a goal by team[i], or an own goal by the other team
      concedes[i] = any of them is a goal by the other team, or an own goal by team[i]
    Return DataFrame with boolean columns ``scores`` and ``concedes``.
    """
    raise NotImplementedError


def vaep_value(p_scores, p_concedes, same_team_as_prev) -> pd.DataFrame:
    """Offensive, defensive and total VAEP from per-action probabilities.

    "before" probabilities come from the previous action, swapped when the team changed:
        before_scores   = p_scores[i-1]   if same team else p_concedes[i-1]
        before_concedes = p_concedes[i-1] if same team else p_scores[i-1]
    For the first action both "before" values are 0.
        offensive = p_scores[i] - before_scores
        defensive = -(p_concedes[i] - before_concedes)
    Return columns ``offensive``, ``defensive``, ``vaep`` (= sum).
    """
    raise NotImplementedError
