"""Level 2 checks."""
import numpy as np
import pandas as pd
import pytest

from footlab import metrics
from tests.conftest import todo


@pytest.fixture(scope="module")
def ex(level):
    return level(2)


def test_per90(ex):
    values = pd.Series({1: 3.0, 2: 1.0, 3: 5.0})
    minutes = pd.Series({1: 270.0, 2: 90.0, 3: 450.0})
    out = todo(ex.per90, values, minutes, min_minutes=200)
    assert set(out.index) == {1, 3}
    assert out[1] == pytest.approx(1.0)
    assert out[3] == pytest.approx(1.0)


def test_is_progressive_pass(ex):
    x = [60, 30, 100, 95]
    y = [40, 40, 10, 40]
    ex_ = [100, 45, 104, 104]
    ey = [40, 40, 10, 40]
    out = np.asarray(todo(ex.is_progressive_pass, x, y, ex_, ey), bool)
    # 1: 60->100 central, big gain, in opp half: yes | 2: ends at x=45 (own half): no
    # 3: 100->104 wide (y=10): small gain, not into box: no | 4: enters the box: yes
    assert out.tolist() == [True, False, False, True]


def test_ppda(ex, final_events):
    out = todo(ex.ppda, final_events, "Argentina")
    ref = metrics.ppda(final_events).set_index("team").loc["Argentina", "ppda"]
    assert out == pytest.approx(ref, rel=1e-6)


def test_field_tilt(ex, final_events):
    out = todo(ex.field_tilt, final_events, "France")
    ref = metrics.field_tilt(final_events).set_index("team").loc["France", "field_tilt"]
    assert out == pytest.approx(ref, rel=1e-6)


def test_pass_pairs(ex, final_events):
    out = todo(ex.pass_pairs, final_events, "Argentina")
    assert list(out.columns[:3]) == ["a", "b", "count"]
    assert (out["a"] <= out["b"]).all(), "pairs must be sorted alphabetically"
    p = final_events[(final_events["team"] == "Argentina") & (final_events["type"] == "Pass")
                     & (final_events["outcome"] == "Complete") & final_events["pass_recipient"].notna()]
    assert out["count"].sum() == len(p)
    assert out["count"].iloc[0] == out["count"].max()


def test_xg_chain(ex, final_events):
    out = todo(ex.xg_chain, final_events)
    ref = metrics.xg_chain(final_events).set_index("player_id")["xg_chain"]
    common = ref.index.intersection(out.index)
    assert len(common) == len(ref)
    assert np.allclose(out.reindex(ref.index).values, ref.values, atol=1e-6)
