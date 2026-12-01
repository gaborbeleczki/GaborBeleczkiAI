"""Level 3 exercises: warehouse, SQL, data quality, scouting.

SQL exercises return a SQL *string*; the checks run it with ``footlab.data.warehouse.sql``.
Available views: events, shots, passes, matches, minutes, lineups, team_match.
Needs the World Cup 2022 in your warehouse:  footlab build --bundle starter
Run:  footlab progress --level 3
"""
from __future__ import annotations

import numpy as np
import pandas as pd


def top_scorers_sql(competition_key: str, n: int = 5) -> str:
    """SQL returning columns ``player``, ``goals`` for the top ``n`` scorers of a competition.

    Count shots with outcome 'Goal' in periods 1-4 (penalties count, shootouts don't),
    order by goals descending.
    """
    raise NotImplementedError


def team_xg_table_sql(competition_key: str) -> str:
    """SQL returning ``team``, ``xg`` (sum of shot_statsbomb_xg, periods 1-4), highest first."""
    raise NotImplementedError


def goals_match_scoreline(ev: pd.DataFrame, matches: pd.DataFrame) -> pd.DataFrame:
    """Data-quality check: do event goals reproduce each official scoreline?

    A team's goals = its shots with outcome 'Goal' (periods 1-4) + its 'Own Goal For' events.
    Return a DataFrame with columns ``match_id`` and ``consistent`` (bool), one row per match
    in ``matches`` (which has home_team, away_team, home_score, away_score).
    """
    raise NotImplementedError


def percentile_within_group(df: pd.DataFrame, metric: str, group_col: str = "position_group") -> pd.Series:
    """Percentile rank (0-100] of ``metric`` within each ``group_col`` group.

    Hint: groupby + rank(pct=True).
    """
    raise NotImplementedError


def cosine_similarity_ranking(features: pd.DataFrame, ref) -> pd.Series:
    """Cosine similarity of every row to row ``ref`` (an index label), excluding ``ref`` itself,
    sorted from most to least similar."""
    raise NotImplementedError
