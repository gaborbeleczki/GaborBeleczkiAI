"""Metrica Sports open tracking + event sample data (games 1 and 2).

Tracking data = (x, y) of all 22 players and the ball, 25 times per second.
That is ~140k frames per match, versus ~3.5k events. It is what unlocks
off-ball analysis: space, pressure, runs, physical output.

Conventions in footlab (so that every downstream function stays simple):
* metres on a 106 x 68 pitch, origin bottom-left (mplsoccer ``pitch_type='custom'``)
* **the home team always attacks towards x = 106**, in both halves
* wide frame: one row per frame, columns ``Home_9_x, Home_9_y, ..., ball_x, ball_y``
"""
from __future__ import annotations

import numpy as np
import pandas as pd
import requests

from footlab import config

PITCH_LENGTH = 106.0
PITCH_WIDTH = 68.0
FPS = 25

_FILES = {
    "home": "Sample_Game_{g}/Sample_Game_{g}_RawTrackingData_Home_Team.csv",
    "away": "Sample_Game_{g}/Sample_Game_{g}_RawTrackingData_Away_Team.csv",
    "events": "Sample_Game_{g}/Sample_Game_{g}_RawEventsData.csv",
}


def _path(game: int, kind: str):
    return config.METRICA_RAW / _FILES[kind].format(g=game)


def download_game(game: int) -> None:
    for kind in _FILES:
        p = _path(game, kind)
        if p.exists():
            continue
        p.parent.mkdir(parents=True, exist_ok=True)
        url = f"{config.METRICA_BASE_URL}/{_FILES[kind].format(g=game)}"
        r = requests.get(url, timeout=120)
        r.raise_for_status()
        p.write_bytes(r.content)


def _read_team(game: int, team: str) -> pd.DataFrame:
    p = _path(game, team)
    with open(p) as f:
        f.readline()
        jerseys = [x for x in f.readline().strip().split(",")[3:] if x]
        header = f.readline().strip().split(",")
    prefix = team.capitalize()
    cols = header[:3]
    for j in jerseys:
        cols += [f"{prefix}_{j}_x", f"{prefix}_{j}_y"]
    cols += ["ball_x", "ball_y"]
    df = pd.read_csv(p, skiprows=3, names=cols, index_col="Frame")
    return df


def _to_metres(df: pd.DataFrame, xcols, ycols) -> pd.DataFrame:
    df[xcols] = df[xcols] * PITCH_LENGTH
    df[ycols] = (1.0 - df[ycols]) * PITCH_WIDTH
    return df


def _period_signs(game: int) -> dict[int, int]:
    """+1 if the home team attacks towards x=106 in a period, else -1.

    Decided from the home goalkeeper's position (the home player farthest from
    the halfway line) in the first ten seconds of each period.
    """
    home = _read_team(game, "home")
    xcols = [c for c in home.columns if c.startswith("Home") and c.endswith("_x")]
    signs = {}
    for period in home["Period"].dropna().unique():
        first = home.loc[home["Period"] == period, xcols].iloc[:250].mean() * PITCH_LENGTH
        gk_x = first.loc[(first - PITCH_LENGTH / 2).abs().idxmax()]
        signs[int(period)] = 1 if gk_x < PITCH_LENGTH / 2 else -1
    return signs


def tracking(game: int) -> pd.DataFrame:
    """Merged home+away tracking in metres, home attacking left->right throughout."""
    download_game(game)
    home = _read_team(game, "home")
    away = _read_team(game, "away").drop(columns=["Period", "Time [s]", "ball_x", "ball_y"])
    df = home.join(away)
    xcols = [c for c in df.columns if c.endswith("_x")]
    ycols = [c for c in df.columns if c.endswith("_y")]
    df = _to_metres(df, xcols, ycols)
    for period, sign in _period_signs(game).items():
        if sign < 0:
            m = df["Period"] == period
            df.loc[m, xcols] = PITCH_LENGTH - df.loc[m, xcols]
            df.loc[m, ycols] = PITCH_WIDTH - df.loc[m, ycols]
    df = df.rename(columns={"Time [s]": "time"})
    df["Period"] = df["Period"].astype(int)
    return df


def events(game: int) -> pd.DataFrame:
    """Metrica events in the same coordinates/orientation as :func:`tracking`."""
    download_game(game)
    ev = pd.read_csv(_path(game, "events"))
    ev.columns = [c.replace(" [s]", "").replace(" ", "_").lower() for c in ev.columns]
    ev = _to_metres(ev, ["start_x", "end_x"], ["start_y", "end_y"])
    for period, sign in _period_signs(game).items():
        if sign < 0:
            m = ev["period"] == period
            ev.loc[m, ["start_x", "end_x"]] = PITCH_LENGTH - ev.loc[m, ["start_x", "end_x"]]
            ev.loc[m, ["start_y", "end_y"]] = PITCH_WIDTH - ev.loc[m, ["start_y", "end_y"]]
    return ev


def players(df: pd.DataFrame, team: str | None = None) -> list[str]:
    """Player ids like ``Home_9`` present in a tracking frame."""
    ids = sorted({c[:-2] for c in df.columns if c.endswith("_x") and c != "ball_x"},
                 key=lambda s: (s.split("_")[0], int(s.split("_")[1])))
    if team:
        ids = [i for i in ids if i.startswith(team.capitalize())]
    return ids


def goalkeeper(df: pd.DataFrame, team: str) -> str:
    """Goalkeeper = the player closest to their own goal line at kick-off."""
    ids = players(df, team)
    first = df.iloc[0]
    own_goal_x = 0.0 if team.lower() == "home" else PITCH_LENGTH
    return min(ids, key=lambda p: abs(first[f"{p}_x"] - own_goal_x)
               if not np.isnan(first[f"{p}_x"]) else 1e9)
