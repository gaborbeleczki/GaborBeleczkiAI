"""Level 2 reference solutions: team and player metrics."""
from __future__ import annotations

import numpy as np
import pandas as pd


def per90(values: pd.Series, minutes: pd.Series, min_minutes: float = 270) -> pd.Series:
    m = minutes.reindex(values.index)
    keep = m >= min_minutes
    return values[keep] / m[keep] * 90


def is_progressive_pass(x, y, end_x, end_y) -> np.ndarray:
    def dist(a, b):
        return np.hypot(120 - np.asarray(a, float), 40 - np.asarray(b, float))

    def in_box(a, b):
        a, b = np.asarray(a, float), np.asarray(b, float)
        return (a >= 102) & (b >= 18) & (b <= 62)

    d0, d1 = dist(x, y), dist(end_x, end_y)
    gain = (d1 <= 0.75 * d0) & (np.asarray(end_x, float) >= 60)
    entry = ~in_box(x, y) & in_box(end_x, end_y)
    return gain | entry


def ppda(ev: pd.DataFrame, team: str) -> float:
    play = ev[ev["period"] <= 4]
    opp = [t for t in play["team"].dropna().unique() if t != team][0]
    open_play = play["pass_type"].isna() | play["pass_type"].isin(["Recovery", "Interception"])
    allowed = play[(play["team"] == opp) & (play["type"] == "Pass") & open_play & (play["x"] < 72)]
    tackle = (play["type"] == "Duel") & (play["duel_type"] == "Tackle")
    other = play["type"].isin(["Interception", "Foul Committed", "Dribbled Past"])
    actions = play[(play["team"] == team) & (tackle | other) & (play["x"] >= 48)]
    return len(allowed) / len(actions)


def field_tilt(ev: pd.DataFrame, team: str) -> float:
    p = ev[(ev["period"] <= 4) & (ev["type"] == "Pass") & (ev["x"] >= 80)]
    return float((p["team"] == team).mean())


def pass_pairs(ev: pd.DataFrame, team: str) -> pd.DataFrame:
    p = ev[(ev["team"] == team) & (ev["type"] == "Pass") & (ev["outcome"] == "Complete")
           & ev["pass_recipient"].notna()]
    pairs = [tuple(sorted(t)) for t in zip(p["player"], p["pass_recipient"])]
    s = pd.Series(pairs).value_counts()
    return pd.DataFrame({"a": [k[0] for k in s.index], "b": [k[1] for k in s.index], "count": s.values})


def xg_chain(ev: pd.DataFrame) -> pd.Series:
    play = ev[(ev["period"] <= 4) & ev["player_id"].notna()]
    shots = play[play["type"] == "Shot"]
    poss_xg = shots.groupby(["possession", "team"])["shot_statsbomb_xg"].sum()
    involved = play[play["team"] == play["possession_team"]].groupby(["possession", "team"])["player_id"].apply(set)
    credit: dict[int, float] = {}
    for key, xg in poss_xg.items():
        for pid in involved.get(key, set()):
            credit[int(pid)] = credit.get(int(pid), 0.0) + xg
    return pd.Series(credit).sort_values(ascending=False)
