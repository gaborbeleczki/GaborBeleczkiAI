"""Unit tests for the footlab library (fast; data-dependent ones skip without the cache)."""
import numpy as np
import pandas as pd
import pytest

from footlab import geometry, metrics
from footlab.data import statsbomb as sb
from footlab.models import finishing, vaep, xg
from footlab.models.xt import ExpectedThreat
from footlab.tracking import pitch_control as pc


# --------------------------------------------------------------------------- geometry
def test_goal_geometry():
    assert geometry.distance_to_goal(108, 40) == pytest.approx(12)
    assert geometry.goal_angle(108, 40) == pytest.approx(2 * np.arctan(4 / 12))
    assert geometry.goal_angle(60, 40) < geometry.goal_angle(100, 40)
    assert geometry.in_penalty_box(105, 40) and not geometry.in_penalty_box(101, 40)
    x, y = geometry.flip(20, 10)
    assert (x, y) == (100, 70)


def test_point_in_triangle():
    assert geometry.point_in_triangle(115, 40, 108, 40, 120, 36, 120, 44)
    assert not geometry.point_in_triangle(110, 20, 108, 40, 120, 36, 120, 44)


# --------------------------------------------------------------------------- flattening
RAW = [
    {"id": "a", "index": 1, "period": 1, "timestamp": "00:00:01.000", "minute": 0, "second": 1,
     "type": {"id": 30, "name": "Pass"}, "possession": 1, "possession_team": {"id": 1, "name": "A"},
     "play_pattern": {"id": 1, "name": "Regular Play"}, "team": {"id": 1, "name": "A"},
     "player": {"id": 10, "name": "P10"}, "location": [60.0, 40.0],
     "pass": {"length": 20.0, "end_location": [80.0, 40.0], "recipient": {"id": 11, "name": "P11"}}},
    {"id": "b", "index": 2, "period": 1, "timestamp": "00:00:03.000", "minute": 0, "second": 3,
     "type": {"id": 30, "name": "Pass"}, "possession": 1, "possession_team": {"id": 1, "name": "A"},
     "play_pattern": {"id": 1, "name": "Regular Play"}, "team": {"id": 1, "name": "A"},
     "player": {"id": 11, "name": "P11"}, "location": [80.0, 40.0],
     "pass": {"length": 30.0, "end_location": [110.0, 40.0], "outcome": {"id": 9, "name": "Incomplete"}}},
]


def test_flatten_events_conventions():
    df = sb.flatten_events(RAW, 1)
    assert df["outcome"].tolist() == ["Complete", "Incomplete"], "missing pass outcome = completed"
    assert df["end_x"].tolist() == [80.0, 110.0]
    assert df["pass_recipient_id"].iloc[0] == 11
    assert df["period_seconds"].tolist() == [1.0, 3.0]
    assert df["under_pressure"].dtype == bool


# --------------------------------------------------------------------------- metrics
def test_progressive_definition():
    ev = pd.DataFrame({"type": ["Pass", "Pass", "Carry", "Pass"], "outcome": ["Complete", "Incomplete", None, "Complete"],
                       "x": [60, 60, 95, 40], "y": [40, 40, 40, 40], "end_x": [100, 100, 104, 50], "end_y": [40, 40, 40, 40],
                       "pass_type": [None, None, None, None]})
    assert metrics.is_progressive(ev).tolist() == [True, False, True, False]


# --------------------------------------------------------------------------- xT
def test_xt_toy_chain_converges():
    # Build events where a move from zone A always reaches zone B, and B always shoots (50% goals).
    rows = []
    for i in range(200):
        rows.append({"match_id": 1, "period": 1, "type": "Pass", "x": 50, "y": 40, "end_x": 110, "end_y": 40,
                     "outcome": "Complete", "pass_type": None, "shot_type": None})
        rows.append({"match_id": 1, "period": 1, "type": "Shot", "x": 110, "y": 40, "end_x": np.nan, "end_y": np.nan,
                     "outcome": "Goal" if i % 2 else "Saved", "pass_type": None, "shot_type": "Open Play"})
    m = ExpectedThreat().fit(pd.DataFrame(rows))
    assert m.value(110, 40) == pytest.approx(0.5)
    assert m.value(50, 40) == pytest.approx(0.5)


# --------------------------------------------------------------------------- VAEP
def _toy_actions():
    return pd.DataFrame({
        "match_id": [1] * 6, "period": [1] * 6, "team": ["A", "A", "B", "A", "A", "B"],
        "type_name": ["pass", "dribble", "tackle", "pass", "shot", "pass"],
        "result_name": ["success", "success", "success", "success", "success", "success"],
    })


def test_vaep_labels_and_reset_after_goal():
    a = _toy_actions()
    y = vaep.labels(a, n_future=3)          # window = this action + the next 2; goal is action 4
    assert y["scores"].tolist() == [False, False, False, True, True, False]
    assert y["concedes"].tolist() == [False, False, True, False, False, False]
    probs = pd.DataFrame({"p_scores": [0.01, 0.02, 0.01, 0.05, 0.3, 0.01],
                          "p_concedes": [0.01, 0.01, 0.02, 0.01, 0.01, 0.01]})
    v = vaep.value(a, probs)
    assert v.loc[5, "offensive_value"] == pytest.approx(0.01), "kick-off after a goal resets the baseline"
    assert v.loc[2, "offensive_value"] == pytest.approx(0.01 - 0.01), "team switch swaps probabilities"


# --------------------------------------------------------------------------- xG + finishing
def test_xg_evaluate_and_calibration():
    rng = np.random.default_rng(0)
    p = rng.uniform(0, 0.5, 5000)
    y = (rng.random(5000) < p).astype(int)
    r = xg.evaluate(y, p)
    assert r["ece"] < 0.03 and 0.6 < r["roc_auc"] < 0.8
    assert len(xg.calibration_table(y, p, bins=5)) == 5


def test_finishing_shrinkage_pulls_to_mean():
    df = pd.DataFrame({"goals": [8, 1, 20], "xg": [3.0, 3.0, 20.0]})
    out = finishing.shrink(df, prior_sd=0.15)
    assert out["posterior_mean"].iloc[0] < out["raw_ratio"].iloc[0]
    assert out["posterior_mean"].iloc[1] > out["raw_ratio"].iloc[1]
    assert (out["ci_low"] < out["posterior_mean"]).all() and (out["posterior_mean"] < out["ci_high"]).all()


# --------------------------------------------------------------------------- pitch control
def _frame(home, away, ball):
    d = {"ball_x": ball[0], "ball_y": ball[1]}
    for team, pts in (("Home", home), ("Away", away)):
        for i, (x, y) in enumerate(pts, start=1):
            d.update({f"{team}_{i}_x": x, f"{team}_{i}_y": y, f"{team}_{i}_vx": 0.0, f"{team}_{i}_vy": 0.0})
    return pd.Series(d)


def test_pitch_control_is_probability_and_local():
    home = [(5, 34), (40, 20), (40, 48), (60, 34)]
    away = [(101, 34), (70, 20), (70, 48), (80, 34)]
    P, xs, ys = pc.pitch_control(_frame(home, away, (60, 34)), "Home", n_x=30, offside=False)
    assert P.min() >= 0 and P.max() <= 1
    i_home, i_away = np.argmin(abs(xs - 40)), np.argmin(abs(xs - 75))
    j = np.argmin(abs(ys - 20))
    assert P[j, i_home] > 0.9 and P[j, i_away] < 0.1


def test_offside_mask():
    att = np.array([[90.0, 30.0], [70.0, 30.0]])
    dfn = np.array([[100.0, 34.0], [85.0, 30.0], [80.0, 40.0]])
    assert pc.offside_mask(att, dfn, ball_x=60.0, attack_dir=1).tolist() == [True, False]


# --------------------------------------------------------------------------- real data (cached)
@pytest.mark.data
def test_world_cup_final_minutes_balance():
    try:
        ev = sb.events(3869685)
    except Exception:
        pytest.skip("needs data")
    m = sb.player_minutes(ev)
    per_team = m.groupby("team")["minutes"].sum()
    assert per_team["Argentina"] == pytest.approx(per_team["France"])
    assert per_team["Argentina"] / 11 == pytest.approx(ev.loc[ev["period"] <= 4, "game_time"].max(), rel=1e-6)
