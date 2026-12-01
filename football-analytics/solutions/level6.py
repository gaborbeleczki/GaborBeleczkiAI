"""Level 6 reference solutions: tracking data."""
from __future__ import annotations

import numpy as np


def frame_velocities(x, y, fps: int = 25) -> np.ndarray:
    x, y = np.asarray(x, float), np.asarray(y, float)
    v = np.hypot(np.diff(x), np.diff(y)) * fps
    return np.concatenate([[np.nan], v])


def distance_covered(speeds, fps: int = 25) -> float:
    return float(np.nansum(np.asarray(speeds, float)) / fps)


def count_sprints(speeds, fps: int = 25, threshold: float = 7.0, min_duration: float = 1.0) -> int:
    fast = np.nan_to_num(np.asarray(speeds, float)) >= threshold
    padded = np.concatenate([[False], fast, [False]]).astype(int)
    d = np.diff(padded)
    starts, ends = np.flatnonzero(d == 1), np.flatnonzero(d == -1)
    return int(sum((e - s) / fps >= min_duration for s, e in zip(starts, ends)))


def nearest_player_control(points, home_xy, away_xy) -> float:
    pts = np.asarray(points, float)
    dh = np.linalg.norm(pts[:, None, :] - np.asarray(home_xy, float)[None], axis=-1).min(1)
    da = np.linalg.norm(pts[:, None, :] - np.asarray(away_xy, float)[None], axis=-1).min(1)
    return float((dh < da).mean())


def time_to_intercept(pos, vel, target, reaction_time: float = 0.7, max_speed: float = 5.0) -> float:
    pos, vel, target = (np.asarray(a, float) for a in (pos, vel, target))
    after = pos + vel * reaction_time
    return float(reaction_time + np.linalg.norm(target - after) / max_speed)
