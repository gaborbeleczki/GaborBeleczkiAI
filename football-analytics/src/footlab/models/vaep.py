"""VAEP: Valuing Actions by Estimating Probabilities (Decroos et al., KDD 2019).

xT only values passes and carries, and only by *where* the ball goes. VAEP values
*every* on-ball action (tackles, interceptions, dribbles, shots, clearances...)
by how much it changed two probabilities:

    P_scores(t)   the acting team scores within the next 10 actions
    P_concedes(t) the acting team concedes within the next 10 actions

    offensive value = P_scores(after)   - P_scores(before)
    defensive value = -(P_concedes(after) - P_concedes(before))
    VAEP            = offensive + defensive

Both probabilities come from gradient-boosted classifiers that see the last
three actions (type, result, body part, location, movement, timing) plus the
score and the clock. Pipeline:

    StatsBomb events --to_actions()--> SPADL-style actions
                     --features()/labels()--> model matrix
                     --fit()--> two classifiers --value()--> ratings

The SPADL idea (one common action language for all providers) and the reference
implementation live in the open-source ``socceraction`` library (KU Leuven).
This module re-implements a compact version so every step is readable.
"""
from __future__ import annotations

import numpy as np
import pandas as pd
from sklearn.model_selection import GroupKFold

from footlab.geometry import PITCH_LENGTH, PITCH_WIDTH, distance_to_goal, goal_angle

ACTION_TYPES = ["pass", "cross", "throw_in", "freekick", "corner", "goalkick", "dribble", "take_on",
                "shot", "shot_penalty", "shot_freekick", "tackle", "interception", "clearance",
                "keeper_save", "keeper_claim", "keeper_punch", "keeper_pick_up", "foul", "bad_touch",
                "non_action"]
RESULTS = ["fail", "success", "offside", "owngoal", "yellow_card", "red_card"]
BODYPARTS = ["foot", "head", "other"]
SUCCESS = {"Won", "Success", "Success In Play", "Success Out", "Complete"}
KEEPER_TYPES = {"Shot Saved": "keeper_save", "Save": "keeper_save", "Penalty Saved": "keeper_save",
                "Smother": "keeper_save", "Claim": "keeper_claim", "Collected": "keeper_claim",
                "Punch": "keeper_punch", "Keeper Sweeper": "keeper_pick_up"}
N_PREV = 3
N_FUTURE = 10


# --------------------------------------------------------------------------- #
# 1) Events -> actions
# --------------------------------------------------------------------------- #
def _bodypart(ev: pd.DataFrame) -> pd.Series:
    bp = (ev.get("pass_body_part").fillna(ev.get("shot_body_part"))
          .fillna(ev.get("clearance_body_part")).fillna(ev.get("goalkeeper_body_part")))
    out = pd.Series("foot", index=ev.index)
    out[bp.eq("Head")] = "head"
    out[bp.isin(["Other", "Both Hands", "Chest", "Left Hand", "Right Hand", "Keeper Arm",
                 "No Touch", "Drop Kick"])] = "other"
    return out


def to_actions(ev: pd.DataFrame) -> pd.DataFrame:
    """Convert StatsBomb events to SPADL-style on-ball actions.

    Coordinates stay in StatsBomb units, from the acting team's point of view.
    """
    e = ev[ev["period"] <= 4].copy()
    t = e["type"]
    atype = pd.Series(pd.NA, index=e.index, dtype=object)
    result = pd.Series("success", index=e.index, dtype=object)

    # passes and their set-piece flavours
    is_pass = t.eq("Pass")
    ptype = e["pass_type"]
    atype[is_pass] = "pass"
    atype[is_pass & e["pass_cross"]] = "cross"
    atype[is_pass & ptype.eq("Throw-in")] = "throw_in"
    atype[is_pass & ptype.eq("Free Kick")] = "freekick"
    atype[is_pass & ptype.eq("Corner")] = "corner"
    atype[is_pass & ptype.eq("Goal Kick")] = "goalkick"
    result[is_pass & ~e["outcome"].eq("Complete")] = "fail"
    result[is_pass & e["outcome"].eq("Pass Offside")] = "offside"

    is_carry = t.eq("Carry")
    atype[is_carry] = "dribble"

    is_takeon = t.eq("Dribble")
    atype[is_takeon] = "take_on"
    result[is_takeon & ~e["outcome"].eq("Complete")] = "fail"

    is_shot = t.eq("Shot")
    stype = e["shot_type"]
    atype[is_shot] = "shot"
    atype[is_shot & stype.eq("Penalty")] = "shot_penalty"
    atype[is_shot & stype.eq("Free Kick")] = "shot_freekick"
    result[is_shot & ~e["outcome"].eq("Goal")] = "fail"

    is_tackle = t.eq("Duel") & e["duel_type"].eq("Tackle")
    atype[is_tackle] = "tackle"
    result[is_tackle & ~e["outcome"].isin(SUCCESS)] = "fail"

    is_int = t.eq("Interception")
    atype[is_int] = "interception"
    result[is_int & ~e["outcome"].isin(SUCCESS)] = "fail"

    atype[t.eq("Clearance")] = "clearance"
    atype[t.eq("Block")] = "clearance"

    gk = t.eq("Goal Keeper")
    gk_type = e["goalkeeper_type"].map(KEEPER_TYPES)
    atype[gk & gk_type.notna()] = gk_type[gk & gk_type.notna()]
    result[gk & e["outcome"].isin(["Fail", "No Touch", "In Play Danger", "Touched In",
                                    "Lost In Play", "Lost Out"])] = "fail"

    is_foul = t.eq("Foul Committed")
    atype[is_foul] = "foul"
    result[is_foul] = "fail"
    card = e.get("foul_committed_card")
    if card is not None:
        result[is_foul & card.eq("Yellow Card")] = "yellow_card"
        result[is_foul & card.isin(["Red Card", "Second Yellow"])] = "red_card"

    atype[t.isin(["Miscontrol", "Dispossessed"])] = "bad_touch"
    result[t.isin(["Miscontrol", "Dispossessed"])] = "fail"

    og = t.eq("Own Goal Against")
    atype[og] = "bad_touch"
    result[og] = "owngoal"

    keep = atype.notna() & e["x"].notna() & e["team"].notna()
    a = pd.DataFrame({
        "match_id": e["match_id"], "event_id": e["id"], "index": e["index"],
        "period": e["period"], "time_seconds": e["period_seconds"], "game_time": e["game_time"],
        "team": e["team"], "player_id": e["player_id"], "player": e["player"],
        "type_name": atype, "result_name": result, "bodypart_name": _bodypart(e),
        "start_x": e["x"], "start_y": e["y"],
        "end_x": e["end_x"].fillna(e["x"]), "end_y": e["end_y"].fillna(e["y"]),
    })[keep]
    # shots: the useful "end" is the goal mouth, not the 3D end location
    shot = a["type_name"].str.startswith("shot")
    a.loc[shot, ["end_x", "end_y"]] = [PITCH_LENGTH, PITCH_WIDTH / 2]
    a = a.sort_values(["match_id", "period", "index"]).reset_index(drop=True)
    a["action_id"] = a.groupby("match_id").cumcount()
    return a


# --------------------------------------------------------------------------- #
# 2) Labels
# --------------------------------------------------------------------------- #
def _goal_flags(a: pd.DataFrame):
    goal = a["type_name"].str.startswith("shot") & a["result_name"].eq("success")
    owngoal = a["result_name"].eq("owngoal")
    return goal.to_numpy(), owngoal.to_numpy()


def labels(a: pd.DataFrame, n_future: int = N_FUTURE) -> pd.DataFrame:
    """``scores`` / ``concedes`` within the next ``n_future`` actions (same match)."""
    goal, owngoal = _goal_flags(a)
    team = a["team"].to_numpy()
    match = a["match_id"].to_numpy()
    n = len(a)
    scores = np.zeros(n, bool)
    concedes = np.zeros(n, bool)
    for k in range(n_future):
        idx = np.arange(n) + k
        valid = idx < n
        j = np.where(valid, idx, n - 1)
        same_match = valid & (match[j] == match)
        same_team = team[j] == team
        scores |= same_match & ((goal[j] & same_team) | (owngoal[j] & ~same_team))
        concedes |= same_match & ((goal[j] & ~same_team) | (owngoal[j] & same_team))
    return pd.DataFrame({"scores": scores, "concedes": concedes}, index=a.index)


# --------------------------------------------------------------------------- #
# 3) Features
# --------------------------------------------------------------------------- #
def features(a: pd.DataFrame, n_prev: int = N_PREV) -> pd.DataFrame:
    """Game-state features from the current action and the ``n_prev - 1`` before it.

    Previous actions by the *other* team are mirrored into the current team's
    point of view, so "x = 110" always means "near the goal we attack".
    """
    team = a["team"].to_numpy()
    match = a["match_id"].to_numpy()
    period = a["period"].to_numpy()
    goal, owngoal = _goal_flags(a)

    # running score from the acting team's point of view (before the action)
    feats = {}
    first_team = pd.Series(team).groupby(match).transform("first").to_numpy()
    is_a = team == first_team
    a_scores = ((goal & is_a) | (owngoal & ~is_a)).astype(float)
    b_scores = ((goal & ~is_a) | (owngoal & is_a)).astype(float)
    cum_a = pd.Series(a_scores).groupby(match).cumsum().to_numpy() - a_scores
    cum_b = pd.Series(b_scores).groupby(match).cumsum().to_numpy() - b_scores
    goals_for = np.where(is_a, cum_a, cum_b)
    goals_against = np.where(is_a, cum_b, cum_a)
    feats["goal_diff"] = goals_for - goals_against
    feats["game_time"] = a["game_time"].to_numpy()
    feats["period"] = period

    sx, sy = a["start_x"].to_numpy(float), a["start_y"].to_numpy(float)
    ex, ey = a["end_x"].to_numpy(float), a["end_y"].to_numpy(float)
    ts = a["time_seconds"].to_numpy(float)
    types = a["type_name"].to_numpy()
    results = a["result_name"].to_numpy()
    bodyparts = a["bodypart_name"].to_numpy()

    for k in range(n_prev):
        j = np.arange(len(a)) - k
        valid = (j >= 0)
        j = np.where(valid, j, 0)
        valid &= (match[j] == match) & (period[j] == period)
        same = team[j] == team
        # mirror other team's coordinates
        psx = np.where(same, sx[j], PITCH_LENGTH - sx[j])
        psy = np.where(same, sy[j], PITCH_WIDTH - sy[j])
        pex = np.where(same, ex[j], PITCH_LENGTH - ex[j])
        pey = np.where(same, ey[j], PITCH_WIDTH - ey[j])
        nan = ~valid
        p = f"a{k}_"
        for name, arr in (("start_x", psx), ("start_y", psy), ("end_x", pex), ("end_y", pey)):
            feats[p + name] = np.where(nan, np.nan, arr)
        feats[p + "dx"] = feats[p + "end_x"] - feats[p + "start_x"]
        feats[p + "dy"] = feats[p + "end_y"] - feats[p + "start_y"]
        feats[p + "move_len"] = np.hypot(feats[p + "dx"], feats[p + "dy"])
        feats[p + "start_dist_goal"] = distance_to_goal(feats[p + "start_x"], feats[p + "start_y"])
        feats[p + "end_dist_goal"] = distance_to_goal(feats[p + "end_x"], feats[p + "end_y"])
        feats[p + "start_angle_goal"] = goal_angle(feats[p + "start_x"], feats[p + "start_y"])
        feats[p + "end_angle_goal"] = goal_angle(feats[p + "end_x"], feats[p + "end_y"])
        for tname in ACTION_TYPES[:-1]:
            feats[p + "type_" + tname] = np.where(nan, np.nan, (types[j] == tname).astype(float))
        for r in RESULTS:
            feats[p + "result_" + r] = np.where(nan, np.nan, (results[j] == r).astype(float))
        for b in BODYPARTS:
            feats[p + "bodypart_" + b] = np.where(nan, np.nan, (bodyparts[j] == b).astype(float))
        if k > 0:
            feats[p + "same_team"] = np.where(nan, np.nan, same.astype(float))
            feats[p + "time_delta"] = np.where(nan, np.nan, ts - ts[j])
            feats[p + "space_delta"] = np.where(
                nan, np.nan, np.hypot(feats["a0_start_x"] - pex, feats["a0_start_y"] - pey))
    return pd.DataFrame(feats, index=a.index).astype(np.float32)


# --------------------------------------------------------------------------- #
# 4) Models and values
# --------------------------------------------------------------------------- #
# Strongly regularised on purpose. Goals are rare (~1% of actions are followed by
# one within 10 actions); a flexible model memorises the training positives and
# then *under*-predicts on unseen matches (held-out mean P halves). Check the
# mean prediction vs the base rate on held-out data whenever the target is rare.
VAEP_LGBM = dict(n_estimators=300, learning_rate=0.03, num_leaves=15, min_child_samples=300,
                 subsample=0.8, subsample_freq=1, colsample_bytree=0.5, reg_lambda=5.0, verbose=-1)


def fit_predict(X: pd.DataFrame, y: pd.DataFrame, groups, n_splits: int = 3,
                params: dict | None = None) -> pd.DataFrame:
    """Out-of-fold P(scores), P(concedes) with folds grouped by match."""
    import lightgbm as lgb

    params = params or VAEP_LGBM
    out = pd.DataFrame(index=X.index, columns=["p_scores", "p_concedes"], dtype=float)
    for train, test in GroupKFold(n_splits=n_splits).split(X, groups=groups):
        for col, target in (("p_scores", "scores"), ("p_concedes", "concedes")):
            m = lgb.LGBMClassifier(**params).fit(X.iloc[train], y[target].iloc[train])
            out.iloc[test, out.columns.get_loc(col)] = m.predict_proba(X.iloc[test])[:, 1]
    return out


def value(a: pd.DataFrame, probs: pd.DataFrame, penalty_conversion: float = 0.78) -> pd.DataFrame:
    """Offensive, defensive and total VAEP value for each action."""
    p_s = probs["p_scores"].to_numpy(float)
    p_c = probs["p_concedes"].to_numpy(float)
    team = a["team"].to_numpy()
    match = a["match_id"].to_numpy()
    period = a["period"].to_numpy()
    goal, owngoal = _goal_flags(a)

    prev_s = np.roll(p_s, 1)
    prev_c = np.roll(p_c, 1)
    same = np.roll(team, 1) == team
    prev_scores = np.where(same, prev_s, prev_c)
    prev_concedes = np.where(same, prev_c, prev_s)
    # reset at the start of each match/period and after goals (kick-off follows)
    reset = (np.roll(match, 1) != match) | (np.roll(period, 1) != period)
    after_goal = np.roll(goal | owngoal, 1)
    reset[0] = True
    prev_scores[reset | after_goal] = 0.0
    prev_concedes[reset | after_goal] = 0.0
    pen = a["type_name"].eq("shot_penalty").to_numpy()
    prev_scores[pen] = penalty_conversion
    prev_concedes[pen] = 0.0

    off = p_s - prev_scores
    dfn = -(p_c - prev_concedes)
    return pd.DataFrame({"offensive_value": off, "defensive_value": dfn, "vaep_value": off + dfn},
                        index=a.index)
