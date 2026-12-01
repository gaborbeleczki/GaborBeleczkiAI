"""Level 1 checks (World Cup 2022 final)."""
import numpy as np
import pytest

from tests.conftest import todo


@pytest.fixture(scope="module")
def ex(level):
    return level(1)


def test_count_events_by_type(ex, final_events):
    out = todo(ex.count_events_by_type, final_events)
    assert out.index[0] == "Pass" and int(out.iloc[0]) == 1263
    assert int(out["Shot"]) == 38
    assert list(out.values) == sorted(out.values, reverse=True), "sort descending"


def test_team_shots(ex, final_events):
    out = todo(ex.team_shots, final_events)
    assert len(out) == 30, "38 shots minus 8 shootout kicks"
    assert out["period"].max() <= 4
    assert set(out["type"]) == {"Shot"}


def test_pass_completion(ex, final_events):
    out = todo(ex.pass_completion, final_events)
    assert out["Argentina"] == pytest.approx(560 / 693, abs=1e-6)
    assert out["France"] == pytest.approx(434 / 570, abs=1e-6)


def test_xg_by_team(ex, final_events):
    out = todo(ex.xg_by_team, final_events)
    assert out.loc["Argentina", "xg"] == pytest.approx(2.76, abs=0.01)
    assert out.loc["Argentina", "npxg"] == pytest.approx(1.97, abs=0.01)
    assert out.loc["France", "npxg"] == pytest.approx(0.71, abs=0.01)


def test_first_goal_minute(ex, final_events):
    out = todo(ex.first_goal_minute, final_events)
    assert out == pytest.approx(22.4, abs=0.05), "Messi's penalty, 22:24"


def test_shots_in_box(ex, final_events):
    out = todo(ex.shots_in_box, final_events)
    s = final_events[(final_events["type"] == "Shot") & (final_events["period"] <= 4)]
    expected = int(((s["x"] >= 102) & (s["y"].between(18, 62))).sum())
    assert int(out) == expected


def test_top_passers(ex, final_events):
    out = todo(ex.top_passers, final_events, n=3)
    assert len(out) == 3
    assert np.all(np.diff(out.values) <= 0)
    done = final_events[(final_events["type"] == "Pass") & (final_events["outcome"] == "Complete")]
    assert out.index[0] == done["player"].value_counts().index[0]
