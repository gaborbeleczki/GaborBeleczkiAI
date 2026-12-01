"""Level 1 reference solutions: event data fundamentals."""
from __future__ import annotations

import pandas as pd


def count_events_by_type(ev: pd.DataFrame) -> pd.Series:
    return ev["type"].value_counts()


def team_shots(ev: pd.DataFrame) -> pd.DataFrame:
    return ev[(ev["type"] == "Shot") & (ev["period"] <= 4)]


def pass_completion(ev: pd.DataFrame) -> pd.Series:
    passes = ev[ev["type"] == "Pass"]
    return passes.groupby("team")["outcome"].apply(lambda s: (s == "Complete").mean())


def xg_by_team(ev: pd.DataFrame) -> pd.DataFrame:
    shots = team_shots(ev)
    xg = shots.groupby("team")["shot_statsbomb_xg"].sum()
    npxg = shots[shots["shot_type"] != "Penalty"].groupby("team")["shot_statsbomb_xg"].sum()
    return pd.DataFrame({"xg": xg, "npxg": npxg}).fillna(0.0)


def first_goal_minute(ev: pd.DataFrame) -> float:
    goals = team_shots(ev)
    goals = goals[goals["outcome"] == "Goal"]
    return float(goals["game_time"].min())


def shots_in_box(ev: pd.DataFrame) -> int:
    s = team_shots(ev)
    return int(((s["x"] >= 102) & (s["y"] >= 18) & (s["y"] <= 62)).sum())


def top_passers(ev: pd.DataFrame, n: int = 5) -> pd.Series:
    done = ev[(ev["type"] == "Pass") & (ev["outcome"] == "Complete")]
    return done["player"].value_counts().head(n)
