"""Level 2 exercises: team and player performance metrics.

Checks use the World Cup 2022 final (``ev`` = one match) and small synthetic inputs.
Run:  footlab progress --level 2
"""
from __future__ import annotations

import numpy as np
import pandas as pd


def per90(values: pd.Series, minutes: pd.Series, min_minutes: float = 270) -> pd.Series:
    """Convert counting stats to per-90 rates, dropping players below ``min_minutes``.

    ``values`` and ``minutes`` share an index (player id). Return only the kept players.
    """
    raise NotImplementedError


def is_progressive_pass(x, y, end_x, end_y) -> np.ndarray:
    """Boolean array: is each pass progressive under footlab's definition?

    Progressive if EITHER
      * the end point is at least 25% closer to the goal centre (120, 40) than the start
        (end_distance <= 0.75 * start_distance) AND end_x >= 60, OR
      * it starts outside the penalty box and ends inside it
        (box: x >= 102 and 18 <= y <= 62).
    Inputs can be scalars, lists or arrays; work with numpy.
    """
    raise NotImplementedError


def ppda(ev: pd.DataFrame, team: str) -> float:
    """Passes allowed Per Defensive Action for ``team`` in one match (periods 1-4).

    numerator:   the OPPONENT's open-play passes (``pass_type`` is null, "Recovery" or
                 "Interception") with x < 72 (their own first 60%, from their point of view)
    denominator: ``team``'s defensive actions with x >= 48 (from ``team``'s point of view):
                 tackles (type "Duel" with duel_type "Tackle"), "Interception",
                 "Foul Committed" and "Dribbled Past"
    """
    raise NotImplementedError


def field_tilt(ev: pd.DataFrame, team: str) -> float:
    """``team``'s share of all final-third passes (x >= 80) in the match (periods 1-4)."""
    raise NotImplementedError


def pass_pairs(ev: pd.DataFrame, team: str) -> pd.DataFrame:
    """Undirected completed-pass counts between pairs of ``team``'s players (whole match).

    Return columns ``a``, ``b``, ``count`` where (a, b) is the alphabetically sorted pair
    of passer and ``pass_recipient``, sorted by count descending.
    """
    raise NotImplementedError


def xg_chain(ev: pd.DataFrame) -> pd.Series:
    """xG chain per player (index = player_id as int), periods 1-4.

    For every possession (``possession`` + shooting ``team``) that contains shots, sum the
    shots' xG, then credit that total to EVERY player of that team who had an event in the
    possession while their team had the ball (``team == possession_team``).
    """
    raise NotImplementedError
