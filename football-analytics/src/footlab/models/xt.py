"""Expected Threat (xT), after Karun Singh (2018).

Split the pitch into a grid. For a ball in zone z the team either shoots or
moves the ball, so the threat of z is

    xT(z) = s(z) * g(z)  +  m(z) * sum_z' T(z -> z') * xT(z')

    s(z)  share of actions in z that are shots       g(z)  goal rate of those shots
    m(z)  share of actions in z that are moves       T     where successful moves go

This is a Markov chain; solving it by repeated substitution (value iteration)
converges in a few dozen steps. A pass or carry is then worth
``xT(end) - xT(start)``: how much it increased the chance of scoring soon.
"""
from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np
import pandas as pd

from footlab.geometry import PITCH_LENGTH, PITCH_WIDTH, zone_index

SET_PIECE_PASSES = {"Corner", "Free Kick", "Throw-in", "Goal Kick", "Kick Off"}


def model_actions(ev: pd.DataFrame, min_carry: float = 3.0) -> pd.DataFrame:
    """Open-play passes, carries (>= ``min_carry`` yards) and non-penalty shots."""
    e = ev[ev["period"] <= 4]
    passes = e["type"].eq("Pass") & ~e["pass_type"].isin(SET_PIECE_PASSES)
    carry_len = np.hypot(e["end_x"] - e["x"], e["end_y"] - e["y"])
    carries = e["type"].eq("Carry") & (carry_len >= min_carry)
    shots = e["type"].eq("Shot") & e["shot_type"].ne("Penalty")
    a = e[passes | carries | shots].copy()
    a["kind"] = np.where(a["type"].eq("Shot"), "shot", "move")
    a["success"] = np.where(a["type"].eq("Shot"), a["outcome"].eq("Goal"),
                            a["type"].eq("Carry") | a["outcome"].eq("Complete"))
    return a.dropna(subset=["x", "y"])


@dataclass
class ExpectedThreat:
    nx: int = 16
    ny: int = 12
    grid: np.ndarray | None = None          # (ny, nx)
    history: list = field(default_factory=list)
    shot_prob: np.ndarray | None = None
    move_prob: np.ndarray | None = None
    goal_prob: np.ndarray | None = None
    transition: np.ndarray | None = None     # (ny*nx, ny*nx)

    def fit(self, ev: pd.DataFrame, max_iter: int = 100, tol: float = 1e-6) -> "ExpectedThreat":
        a = model_actions(ev)
        n = self.nx * self.ny
        cx, cy = zone_index(a["x"], a["y"], self.nx, self.ny)
        z = cy * self.nx + cx
        is_shot = a["kind"].eq("shot").to_numpy()
        is_goal = (is_shot & a["success"].to_numpy())
        shots = np.bincount(z[is_shot], minlength=n).astype(float)
        goals = np.bincount(z[is_goal], minlength=n).astype(float)
        moves = np.bincount(z[~is_shot], minlength=n).astype(float)

        ok = (~is_shot) & a["success"].to_numpy() & a["end_x"].notna().to_numpy()
        ex, ey = zone_index(a.loc[ok, "end_x"], a.loc[ok, "end_y"], self.nx, self.ny)
        z_end = ey * self.nx + ex
        counts = np.zeros((n, n))
        np.add.at(counts, (z[ok], z_end), 1)

        total = shots + moves
        with np.errstate(invalid="ignore", divide="ignore"):
            s = np.where(total > 0, shots / total, 0)
            m = np.where(total > 0, moves / total, 0)
            g = np.where(shots > 0, goals / shots, 0)
            T = np.where(moves[:, None] > 0, counts / moves[:, None], 0)

        xt = np.zeros(n)
        self.history = [xt.reshape(self.ny, self.nx).copy()]
        for _ in range(max_iter):
            new = s * g + m * (T @ xt)
            self.history.append(new.reshape(self.ny, self.nx).copy())
            if np.abs(new - xt).max() < tol:
                xt = new
                break
            xt = new
        self.grid = xt.reshape(self.ny, self.nx)
        self.shot_prob = s.reshape(self.ny, self.nx)
        self.move_prob = m.reshape(self.ny, self.nx)
        self.goal_prob = g.reshape(self.ny, self.nx)
        self.transition = T
        return self

    def value(self, x, y) -> np.ndarray:
        cx, cy = zone_index(x, y, self.nx, self.ny)
        return self.grid[cy, cx]

    def value_interp(self, x, y) -> np.ndarray:
        """Bilinear interpolation of the grid (smoother surface, same scale)."""
        from scipy.interpolate import RegularGridInterpolator

        xs = (np.arange(self.nx) + 0.5) * PITCH_LENGTH / self.nx
        ys = (np.arange(self.ny) + 0.5) * PITCH_WIDTH / self.ny
        f = RegularGridInterpolator((ys, xs), self.grid, bounds_error=False, fill_value=None)
        return f(np.column_stack([np.asarray(y, float), np.asarray(x, float)]))

    def rate(self, ev: pd.DataFrame) -> pd.Series:
        """xT added by every successful pass/carry in ``ev`` (NaN for other events)."""
        moves = ev["type"].isin(["Pass", "Carry"]) & (ev["type"].eq("Carry") | ev["outcome"].eq("Complete"))
        moves &= ev["end_x"].notna() & ev["x"].notna()
        out = pd.Series(np.nan, index=ev.index)
        m = ev[moves]
        out[moves] = self.value(m["end_x"], m["end_y"]) - self.value(m["x"], m["y"])
        return out

    def resample(self, nx: int, ny: int, flip_y: bool = False) -> np.ndarray:
        """xT on a different grid (e.g. the tracking/pitch-control grid)."""
        xs = (np.arange(nx) + 0.5) * PITCH_LENGTH / nx
        ys = (np.arange(ny) + 0.5) * PITCH_WIDTH / ny
        gx, gy = np.meshgrid(xs, ys)
        v = self.value_interp(gx.ravel(), gy.ravel()).reshape(ny, nx)
        return v[::-1] if flip_y else v
