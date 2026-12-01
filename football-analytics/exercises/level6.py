"""Level 6 exercises: tracking data (synthetic inputs, so they run without downloads).

Run:  footlab progress --level 6
"""
from __future__ import annotations

import numpy as np


def frame_velocities(x, y, fps: int = 25) -> np.ndarray:
    """Speed (m/s) per frame from positions by simple differencing.

    speed[i] = distance(frame i-1 -> frame i) * fps ; speed[0] = NaN. Same length as x.
    """
    raise NotImplementedError


def distance_covered(speeds, fps: int = 25) -> float:
    """Total metres covered: sum of speed * (1 / fps), ignoring NaNs."""
    raise NotImplementedError


def count_sprints(speeds, fps: int = 25, threshold: float = 7.0, min_duration: float = 1.0) -> int:
    """Number of contiguous runs with speed >= ``threshold`` lasting at least ``min_duration`` seconds.

    NaN counts as below the threshold. A run of k frames lasts k / fps seconds.
    """
    raise NotImplementedError


def nearest_player_control(points, home_xy, away_xy) -> float:
    """Voronoi-style control: share of ``points`` (N x 2) whose nearest player is a home player.

    ``home_xy`` and ``away_xy`` are (n_players x 2). Ties go to the away team.
    """
    raise NotImplementedError


def time_to_intercept(pos, vel, target, reaction_time: float = 0.7, max_speed: float = 5.0) -> float:
    """Spearman's simple time-to-intercept for one player and one target location.

    The player keeps their velocity during ``reaction_time``, then runs straight to the target
    at ``max_speed``: t = reaction_time + |target - (pos + vel * reaction_time)| / max_speed
    """
    raise NotImplementedError
