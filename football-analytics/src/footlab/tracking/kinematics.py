"""Velocities and physical output from tracking data.

Raw positions are noisy; differentiating noise gives absurd speeds. The
standard fix is a Savitzky-Golay filter (a moving local polynomial fit),
applied per half, plus a physical cap (nobody runs faster than ~12 m/s).
"""
from __future__ import annotations

import numpy as np
import pandas as pd
from scipy.signal import savgol_filter

from footlab.data.metrica import FPS, players

MAX_SPEED = 12.0         # m/s, anything faster is a tracking glitch
HSR_THRESHOLD = 5.5      # m/s  (19.8 km/h) high-speed running
SPRINT_THRESHOLD = 7.0   # m/s  (25.2 km/h)
SPRINT_MIN_DURATION = 1.0  # s


def add_velocities(df: pd.DataFrame, window: int = 7, polyorder: int = 1,
                   max_speed: float = MAX_SPEED) -> pd.DataFrame:
    """Add ``{player}_vx, _vy, _speed`` columns (m/s) for every player."""
    df = df.copy()
    dt = 1.0 / FPS
    new = {}
    for p in players(df):
        vx = np.full(len(df), np.nan)
        vy = np.full(len(df), np.nan)
        for period in df["Period"].unique():
            m = (df["Period"] == period).to_numpy()
            x = df.loc[m, f"{p}_x"].to_numpy()
            y = df.loc[m, f"{p}_y"].to_numpy()
            dx = np.diff(x, prepend=np.nan) / dt
            dy = np.diff(y, prepend=np.nan) / dt
            raw_speed = np.hypot(dx, dy)
            dx[raw_speed > max_speed] = np.nan
            dy[raw_speed > max_speed] = np.nan
            ok = ~np.isnan(dx)
            if ok.sum() > window:
                dx_s = dx.copy()
                dy_s = dy.copy()
                # Filter contiguous valid stretches only (players subbed on/off have NaNs).
                idx = np.flatnonzero(ok)
                breaks = np.flatnonzero(np.diff(idx) > 1) + 1
                for seg in np.split(idx, breaks):
                    if len(seg) > window:
                        dx_s[seg] = savgol_filter(dx[seg], window, polyorder)
                        dy_s[seg] = savgol_filter(dy[seg], window, polyorder)
                dx, dy = dx_s, dy_s
            vx[m], vy[m] = dx, dy
        new[f"{p}_vx"] = vx
        new[f"{p}_vy"] = vy
        new[f"{p}_speed"] = np.hypot(vx, vy)
    return pd.concat([df, pd.DataFrame(new, index=df.index)], axis=1)


def _runs(mask: np.ndarray) -> list[tuple[int, int]]:
    """Start/end indices of contiguous True runs."""
    padded = np.concatenate([[False], mask, [False]])
    d = np.diff(padded.astype(int))
    return list(zip(np.flatnonzero(d == 1), np.flatnonzero(d == -1)))


def physical_summary(df: pd.DataFrame) -> pd.DataFrame:
    """Distance, high-speed running, sprints and top speed per player."""
    dt = 1.0 / FPS
    rows = []
    for p in players(df):
        s = df[f"{p}_speed"].to_numpy()
        valid = ~np.isnan(s)
        if valid.sum() == 0:
            continue
        s0 = np.nan_to_num(s)
        sprint_runs = [r for r in _runs(s0 >= SPRINT_THRESHOLD)
                       if (r[1] - r[0]) * dt >= SPRINT_MIN_DURATION]
        rows.append({
            "player": p,
            "team": p.split("_")[0],
            "minutes": valid.sum() * dt / 60,
            "distance_km": s0.sum() * dt / 1000,
            "hsr_m": s0[s0 >= HSR_THRESHOLD].sum() * dt,
            "sprint_m": s0[s0 >= SPRINT_THRESHOLD].sum() * dt,
            "sprints": len(sprint_runs),
            "top_speed_kmh": np.nanpercentile(s, 99.9) * 3.6,
        })
    out = pd.DataFrame(rows)
    out["distance_per90_km"] = out["distance_km"] / out["minutes"] * 90
    return out.sort_values(["team", "distance_km"], ascending=[True, False]).reset_index(drop=True)
