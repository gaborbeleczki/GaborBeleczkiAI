"""Level 4 exercises: expected goals.

Run:  footlab progress --level 4
"""
from __future__ import annotations

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression


def shot_distance_angle(x, y):
    """Return ``(distance, angle)`` arrays for shot locations.

    distance: Euclidean distance to the goal centre (120, 40)
    angle:    opening angle in radians between the posts at (120, 36) and (120, 44).
              Hint: angle = |atan2(44 - y, 120 - x) - atan2(36 - y, 120 - x)|
    From the penalty spot (108, 40): distance 12, angle ~0.6435.
    """
    raise NotImplementedError


def fit_logistic_xg(shots: pd.DataFrame) -> LogisticRegression:
    """Fit sklearn LogisticRegression on two features [distance, angle] to predict ``goal``.

    ``shots`` has columns x, y, goal (0/1). Return the fitted model; the checks call
    ``model.predict_proba([[distance, angle]])``.
    """
    raise NotImplementedError


def log_loss_by_hand(y, p) -> float:
    """Mean binary log loss: -mean(y*log(p) + (1-y)*log(1-p)). Clip p to [1e-15, 1-1e-15]."""
    raise NotImplementedError


def calibration_bins(y, p, n_bins: int = 10) -> pd.DataFrame:
    """Equal-width calibration table.

    Bin = floor(p * n_bins), clipped to [0, n_bins-1]. For each non-empty bin return
    ``predicted`` (mean p), ``observed`` (mean y) and ``n``; index = bin number.
    """
    raise NotImplementedError


def defenders_in_cone(shot_x: float, shot_y: float, freeze_frame: list[dict]) -> int:
    """Count OPPONENT outfield players inside the triangle shot -> (120, 36) -> (120, 44).

    ``freeze_frame`` is a list of dicts with keys x, y, teammate (bool), keeper (bool).
    Skip teammates and the keeper. Points on an edge count as inside.
    """
    raise NotImplementedError


def shrink_ratio(goals: float, xg: float, prior_mean: float = 1.0, prior_sd: float = 0.15) -> float:
    """Posterior mean finishing multiplier under a Gamma prior and Poisson likelihood.

    prior: theta ~ Gamma(alpha, beta) with mean prior_mean and sd prior_sd
           -> alpha = (mean/sd)^2, beta = mean/sd^2
    data:  goals ~ Poisson(theta * xg)
    posterior mean = (alpha + goals) / (beta + xg)
    """
    raise NotImplementedError
