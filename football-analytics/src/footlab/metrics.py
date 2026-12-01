"""Descriptive team and player metrics (Level 2).

Every metric here has a *definition choice* baked in. Pros always state theirs,
because two "progressive pass" numbers from different sites are rarely the same
thing. Read the docstrings: the definition is the product.
"""
from __future__ import annotations

import json

import numpy as np
import pandas as pd

from footlab.geometry import distance_to_goal, in_penalty_box

OPEN_PLAY_PASS_TYPES = {None, "Recovery", "Interception"}  # pass_type is null for most
DEFENSIVE_ACTIONS = ("Interception", "Foul Committed", "Dribbled Past")
SUCCESS = {"Won", "Success", "Success In Play", "Success Out"}


# --------------------------------------------------------------------------- #
# Action-level flags
# --------------------------------------------------------------------------- #
def is_progressive(ev: pd.DataFrame, min_gain: float = 0.25, min_end_x: float = 60.0) -> pd.Series:
    """Completed pass/carry that moves the ball substantially towards goal.

    Definition used in footlab:
      * the ball ends at least ``min_gain`` (25%) closer to the goal centre, and
        ends in the opponent half (``end_x >= 60``), **or**
      * it enters the penalty box from outside;
      * corners and kick-offs are excluded.
    """
    is_move = ev["type"].isin(["Pass", "Carry"])
    done = ev["type"].eq("Carry") | ev["outcome"].eq("Complete")
    not_setpiece = ~ev.get("pass_type", pd.Series(index=ev.index, dtype=object)).isin(["Corner", "Kick Off"])
    d0 = distance_to_goal(ev["x"], ev["y"])
    d1 = distance_to_goal(ev["end_x"], ev["end_y"])
    gain = (d1 <= (1 - min_gain) * d0) & (ev["end_x"] >= min_end_x)
    box_entry = ~in_penalty_box(ev["x"], ev["y"]) & in_penalty_box(ev["end_x"], ev["end_y"])
    return (is_move & done & not_setpiece & (gain | box_entry)).fillna(False)


def is_box_entry(ev: pd.DataFrame) -> pd.Series:
    done = ev["type"].eq("Carry") | ev["outcome"].eq("Complete")
    return (ev["type"].isin(["Pass", "Carry"]) & done & ~in_penalty_box(ev["x"], ev["y"])
            & in_penalty_box(ev["end_x"], ev["end_y"])).fillna(False)


def is_defensive_action(ev: pd.DataFrame) -> pd.Series:
    """Tackles, interceptions, fouls and failed challenges (the PPDA denominator)."""
    tackle = ev["type"].eq("Duel") & ev.get("duel_type", pd.Series(index=ev.index)).eq("Tackle")
    return tackle | ev["type"].isin(DEFENSIVE_ACTIONS)


# --------------------------------------------------------------------------- #
# Team-match metrics
# --------------------------------------------------------------------------- #
def _opponent_map(ev: pd.DataFrame) -> dict:
    teams = ev.groupby("match_id")["team"].unique()
    out = {}
    for mid, ts in teams.items():
        ts = list(ts)
        if len(ts) == 2:
            out[(mid, ts[0])] = ts[1]
            out[(mid, ts[1])] = ts[0]
    return out


def ppda(ev: pd.DataFrame, zone_x: float = 48.0) -> pd.DataFrame:
    """Passes allowed Per Defensive Action: lower = more intense pressing.

    numerator   opponent open-play passes in *their* first 60% of the pitch
                (x < 72 from the passer's point of view)
    denominator our defensive actions in the same zone (x >= 48 from our view)
    """
    play = ev[ev["period"] <= 4]
    opp = _opponent_map(play)
    passes = play[play["type"].eq("Pass") & play["pass_type"].isin(OPEN_PLAY_PASS_TYPES | {np.nan})
                  & (play["x"] < 120 - zone_x)]
    passes_by_team = passes.groupby(["match_id", "team"]).size()
    da = play[is_defensive_action(play) & (play["x"] >= zone_x)].groupby(["match_id", "team"]).size()
    rows = []
    for (mid, team), opp_team in opp.items():
        allowed = passes_by_team.get((mid, opp_team), 0)
        actions = da.get((mid, team), 0)
        rows.append({"match_id": mid, "team": team, "passes_allowed": allowed,
                     "def_actions": actions, "ppda": allowed / actions if actions else np.nan})
    return pd.DataFrame(rows)


def field_tilt(ev: pd.DataFrame) -> pd.DataFrame:
    """Share of the match's final-third passes made by each team (territory proxy)."""
    play = ev[(ev["period"] <= 4) & ev["type"].eq("Pass") & (ev["x"] >= 80)]
    c = play.groupby(["match_id", "team"]).size().rename("final_third_passes").reset_index()
    c["field_tilt"] = c["final_third_passes"] / c.groupby("match_id")["final_third_passes"].transform("sum")
    return c


def team_match_summary(ev: pd.DataFrame) -> pd.DataFrame:
    """One row per team per match with the metrics an analyst reports first."""
    play = ev[ev["period"] <= 4].copy()
    play["progressive"] = is_progressive(play)
    play["box_entry"] = is_box_entry(play)
    shots = play[play["type"].eq("Shot")]
    passes = play[play["type"].eq("Pass")]
    g = play.groupby(["match_id", "team"])
    out = pd.DataFrame({
        "goals": shots[shots["outcome"].eq("Goal")].groupby(["match_id", "team"]).size(),
        "shots": shots.groupby(["match_id", "team"]).size(),
        "xg": shots.groupby(["match_id", "team"])["shot_statsbomb_xg"].sum(),
        "npxg": shots[shots["shot_type"].ne("Penalty")].groupby(["match_id", "team"])["shot_statsbomb_xg"].sum(),
        "passes": passes.groupby(["match_id", "team"]).size(),
        "pass_completion": passes.groupby(["match_id", "team"])["outcome"].apply(lambda s: (s == "Complete").mean()),
        "progressive_actions": g["progressive"].sum(),
        "box_entries": g["box_entry"].sum(),
        "pressures": play[play["type"].eq("Pressure")].groupby(["match_id", "team"]).size(),
    }).fillna(0)
    # own goals are recorded as "Own Goal For" for the benefiting team
    og = play[play["type"].eq("Own Goal For")].groupby(["match_id", "team"]).size()
    out["goals"] = out["goals"].add(og, fill_value=0)
    out["possession"] = out["passes"] / out.groupby(level="match_id")["passes"].transform("sum")
    out = out.reset_index()
    out = out.merge(ppda(ev)[["match_id", "team", "ppda"]], on=["match_id", "team"], how="left")
    out = out.merge(field_tilt(ev)[["match_id", "team", "field_tilt"]], on=["match_id", "team"], how="left")
    opp = _opponent_map(play)
    out["opponent"] = [opp.get((m, t)) for m, t in zip(out["match_id"], out["team"])]
    against = out.set_index(["match_id", "team"])[["goals", "xg", "npxg", "shots"]]
    for col in ("goals", "xg", "npxg", "shots"):
        out[f"{col}_against"] = [against[col].get((m, o), np.nan) for m, o in zip(out["match_id"], out["opponent"])]
    if "competition_key" in ev:
        comp = ev.drop_duplicates("match_id").set_index("match_id")["competition_key"]
        out.insert(0, "competition_key", out["match_id"].map(comp))
    return out


# --------------------------------------------------------------------------- #
# Pass networks
# --------------------------------------------------------------------------- #
def pass_network(ev: pd.DataFrame, team: str, until_first_sub: bool = True):
    """Average positions and pass links for one team in one match.

    Returns ``(nodes, edges)``. Positions average where a player passed *and*
    received. By default the window stops at the team's first substitution so the
    shape is a single XI.
    """
    t = ev[ev["team"].eq(team)]
    end = np.inf
    if until_first_sub:
        subs = t[t["type"].eq("Substitution")]
        if len(subs):
            end = subs["game_time"].min()
    p = t[t["type"].eq("Pass") & t["outcome"].eq("Complete") & (t["game_time"] < end)
          & t["pass_recipient"].notna()]
    locs = pd.concat([
        p[["player", "x", "y"]],
        p[["pass_recipient", "end_x", "end_y"]].set_axis(["player", "x", "y"], axis=1),
    ])
    nodes = locs.groupby("player").agg(x=("x", "mean"), y=("y", "mean")).reset_index()
    nodes = nodes.merge(p.groupby("player").size().rename("passes").reset_index(), on="player", how="left")
    nodes["passes"] = nodes["passes"].fillna(0)
    pair = p.apply(lambda r: tuple(sorted((r["player"], r["pass_recipient"]))), axis=1)
    edges = pair.value_counts().rename("count").reset_index()
    edges[["a", "b"]] = pd.DataFrame(edges["index"].tolist() if "index" in edges else edges.iloc[:, 0].tolist(),
                                     index=edges.index)
    return nodes, edges[["a", "b", "count"]]


# --------------------------------------------------------------------------- #
# Possession chains: xG chain / xG buildup
# --------------------------------------------------------------------------- #
def xg_chain(ev: pd.DataFrame) -> pd.DataFrame:
    """Credit every player involved in a possession that ends in a shot.

    xg_chain   : the possession's shot xG, credited to every involved player
    xg_buildup : the same, excluding the shooter and the key passer -
                 rewards the deep players who start attacks.
    """
    play = ev[(ev["period"] <= 4) & ev["player_id"].notna()]
    shots = play[play["type"].eq("Shot")]
    poss_xg = shots.groupby(["match_id", "possession", "team"])["shot_statsbomb_xg"].sum()
    shooters = shots.groupby(["match_id", "possession"])["player_id"].apply(set)
    key_ids = set(shots["shot_key_pass_id"].dropna())
    key_passers = play[play["id"].isin(key_ids)].groupby(["match_id", "possession"])["player_id"].apply(set)
    inv = play[play["team"].eq(play["possession_team"])].groupby(
        ["match_id", "possession", "team"])["player_id"].apply(set)
    rows = []
    for key, xg in poss_xg.items():
        mid, poss, team = key
        players = inv.get(key, set())
        excl = shooters.get((mid, poss), set()) | key_passers.get((mid, poss), set())
        for pid in players:
            rows.append((pid, team, xg, xg if pid not in excl else 0.0))
    df = pd.DataFrame(rows, columns=["player_id", "team", "xg_chain", "xg_buildup"])
    return df.groupby(["player_id", "team"], as_index=False)[["xg_chain", "xg_buildup"]].sum()


# --------------------------------------------------------------------------- #
# Player tables
# --------------------------------------------------------------------------- #
def player_totals(ev: pd.DataFrame) -> pd.DataFrame:
    """Counting stats per player (sum over all matches in ``ev``)."""
    play = ev[(ev["period"] <= 4) & ev["player_id"].notna()].copy()
    play["progressive"] = is_progressive(play)
    play["box_entry"] = is_box_entry(play)
    shot = play["type"].eq("Shot")
    np_shot = shot & play["shot_type"].ne("Penalty")
    is_pass = play["type"].eq("Pass")
    shots_by_key = play.loc[np_shot & play["shot_key_pass_id"].notna()].set_index("shot_key_pass_id")["shot_statsbomb_xg"]
    play["xa"] = play["id"].map(shots_by_key).fillna(0.0)
    duel_won = play["type"].eq("Duel") & play["duel_type"].eq("Tackle") & play["outcome"].isin(SUCCESS)
    inter_won = play["type"].eq("Interception") & play["outcome"].isin(SUCCESS)
    box_rec = play["type"].eq("Ball Receipt*") & play["outcome"].isna() & in_penalty_box(play["x"], play["y"])

    agg = pd.DataFrame({
        "player_id": play["player_id"].astype(int),
        "shots": np_shot,
        "npxg": np.where(np_shot, play["shot_statsbomb_xg"], 0.0),
        "np_goals": np_shot & play["outcome"].eq("Goal"),
        "xa": play["xa"],
        "key_passes": is_pass & (play["pass_shot_assist"] | play["pass_goal_assist"]),
        "assists": is_pass & play["pass_goal_assist"],
        "passes": is_pass,
        "passes_completed": is_pass & play["outcome"].eq("Complete"),
        "progressive_passes": is_pass & play["progressive"],
        "progressive_carries": play["type"].eq("Carry") & play["progressive"],
        "box_entries": play["box_entry"],
        "box_receptions": box_rec,
        "dribbles_completed": play["type"].eq("Dribble") & play["outcome"].eq("Complete"),
        "pressures": play["type"].eq("Pressure"),
        "tackles_won": duel_won,
        "interceptions": inter_won,
        "ball_recoveries": play["type"].eq("Ball Recovery") & ~play.get(
            "ball_recovery_recovery_failure", pd.Series(False, index=play.index)).fillna(False).astype(bool),
        "turnovers": play["type"].isin(["Dispossessed", "Miscontrol"]),
    })
    totals = agg.groupby("player_id").sum(numeric_only=True)
    return totals.astype(float)


def per90(totals: pd.DataFrame, minutes: pd.Series, min_minutes: float = 270) -> pd.DataFrame:
    """Normalise counting stats to per-90 minutes; drop small samples."""
    m = minutes.reindex(totals.index)
    keep = m >= min_minutes
    out = totals[keep].div(m[keep], axis=0) * 90
    out.insert(0, "minutes", m[keep])
    return out


def player_table(ev: pd.DataFrame, minutes_df: pd.DataFrame, names: pd.Series | None = None,
                 min_minutes: float = 270) -> pd.DataFrame:
    """Per-90 player profile table with team, position and display name."""
    totals = player_totals(ev)
    chain = xg_chain(ev).groupby("player_id")[["xg_chain", "xg_buildup"]].sum()
    totals = totals.join(chain, how="left").fillna(0.0)
    mins = minutes_df.groupby("player_id")["minutes"].sum()
    p90 = per90(totals, mins, min_minutes)
    meta = (minutes_df.sort_values("minutes", ascending=False)
            .groupby("player_id").agg(team=("team", "first"), player=("player", "first")))
    pos = position_groups(ev)
    p90 = meta.join(pos, how="right").join(p90, how="inner")
    if names is not None:
        p90.insert(0, "name", names.reindex(p90.index).fillna(p90["player"]))
    p90["pass_completion"] = (totals["passes_completed"] / totals["passes"].replace(0, np.nan)).reindex(p90.index)
    return p90


POSITION_GROUPS = {
    "Goalkeeper": "GK",
    "Right Back": "FB", "Left Back": "FB", "Right Wing Back": "FB", "Left Wing Back": "FB",
    "Right Center Back": "CB", "Left Center Back": "CB", "Center Back": "CB",
    "Right Defensive Midfield": "CM", "Left Defensive Midfield": "CM", "Center Defensive Midfield": "CM",
    "Right Center Midfield": "CM", "Left Center Midfield": "CM", "Center Midfield": "CM",
    "Right Midfield": "W", "Left Midfield": "W", "Right Wing": "W", "Left Wing": "W",
    "Right Attacking Midfield": "AM", "Left Attacking Midfield": "AM", "Center Attacking Midfield": "AM",
    "Right Center Forward": "ST", "Left Center Forward": "ST", "Center Forward": "ST", "Secondary Striker": "ST",
}


def position_groups(ev: pd.DataFrame) -> pd.Series:
    """Most frequent position group per player (by number of events)."""
    p = ev[ev["player_id"].notna() & ev["position"].notna()]
    df = pd.DataFrame({"player_id": p["player_id"].astype(int),
                       "group": p["position"].map(POSITION_GROUPS)}).dropna()
    mode = (df.value_counts().reset_index(name="n")
            .drop_duplicates("player_id").set_index("player_id")["group"])
    return mode.rename("position_group")


def starting_xi(ev: pd.DataFrame) -> pd.DataFrame:
    rows = []
    for _, r in ev[ev["type"].eq("Starting XI")].iterrows():
        for p in json.loads(r["tactics_lineup"]):
            rows.append({"team": r["team"], "formation": r["tactics_formation"], **p})
    return pd.DataFrame(rows)
