"""Level 3 reference solutions: warehouse, SQL, data quality, scouting."""
from __future__ import annotations

import numpy as np
import pandas as pd


def top_scorers_sql(competition_key: str, n: int = 5) -> str:
    return f"""
        SELECT player, COUNT(*) AS goals
        FROM shots
        WHERE competition_key = '{competition_key}' AND outcome = 'Goal' AND period <= 4
        GROUP BY player
        ORDER BY goals DESC, player
        LIMIT {n}
    """


def team_xg_table_sql(competition_key: str) -> str:
    return f"""
        SELECT team, SUM(shot_statsbomb_xg) AS xg
        FROM shots
        WHERE competition_key = '{competition_key}' AND period <= 4
        GROUP BY team
        ORDER BY xg DESC
    """


def goals_match_scoreline(ev: pd.DataFrame, matches: pd.DataFrame) -> pd.DataFrame:
    play = ev[ev["period"] <= 4]
    scored = (((play["type"] == "Shot") & (play["outcome"] == "Goal")) | (play["type"] == "Own Goal For"))
    g = play[scored].groupby(["match_id", "team"]).size()
    rows = []
    for _, m in matches.iterrows():
        hg = int(g.get((m["match_id"], m["home_team"]), 0))
        ag = int(g.get((m["match_id"], m["away_team"]), 0))
        rows.append({"match_id": m["match_id"], "consistent": hg == m["home_score"] and ag == m["away_score"]})
    return pd.DataFrame(rows)


def percentile_within_group(df: pd.DataFrame, metric: str, group_col: str = "position_group") -> pd.Series:
    return df.groupby(group_col)[metric].rank(pct=True) * 100


def cosine_similarity_ranking(features: pd.DataFrame, ref) -> pd.Series:
    X = features.to_numpy(float)
    X = X / (np.linalg.norm(X, axis=1, keepdims=True) + 1e-12)
    sims = pd.Series(X @ X[features.index.get_loc(ref)], index=features.index)
    return sims.drop(index=ref).sort_values(ascending=False)
