"""Level 1 exercises: event data fundamentals.

Every function receives ``ev``: the tidy events of ONE match, as returned by
``footlab.data.statsbomb.events(match_id)``. The checks use the World Cup 2022 final.

Run your checks:      footlab progress --level 1
Delete the ``raise NotImplementedError`` line and write your code.
Stuck for 20 minutes? Re-read lessons/L1_event_data.py, then peek at solutions/level1.py.
"""
from __future__ import annotations

import pandas as pd


def count_events_by_type(ev: pd.DataFrame) -> pd.Series:
    """Number of events of each ``type``, sorted from most to least frequent.

    Hint: one pandas method does this.
    """
    raise NotImplementedError


def team_shots(ev: pd.DataFrame) -> pd.DataFrame:
    """All shots EXCLUDING the penalty shootout (period 5).

    Hint: filter on ``type`` and ``period``.
    """
    raise NotImplementedError


def pass_completion(ev: pd.DataFrame) -> pd.Series:
    """Share of each team's passes that were completed (index = team, values 0..1).

    Remember: footlab marks completed passes with ``outcome == "Complete"``.
    """
    raise NotImplementedError


def xg_by_team(ev: pd.DataFrame) -> pd.DataFrame:
    """Total xG and non-penalty xG per team, shootout excluded.

    Return a DataFrame indexed by team with columns ``xg`` and ``npxg``
    (use ``shot_statsbomb_xg``; penalties have ``shot_type == "Penalty"``).
    """
    raise NotImplementedError


def first_goal_minute(ev: pd.DataFrame) -> float:
    """``game_time`` (minutes, float) of the first goal scored from a shot, shootout excluded."""
    raise NotImplementedError


def shots_in_box(ev: pd.DataFrame) -> int:
    """How many shots (shootout excluded) were taken inside the penalty box?

    The box: x >= 102 and 18 <= y <= 62 (StatsBomb coordinates, attacking towards x = 120).
    """
    raise NotImplementedError


def top_passers(ev: pd.DataFrame, n: int = 5) -> pd.Series:
    """The ``n`` players with most COMPLETED passes: index = player name, values = count, descending."""
    raise NotImplementedError
