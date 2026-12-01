"""Level 4 checks."""
import numpy as np
import pandas as pd
import pytest
from sklearn.metrics import log_loss

from tests.conftest import todo


@pytest.fixture(scope="module")
def ex(level):
    return level(4)


def test_shot_distance_angle(ex):
    d, a = todo(ex.shot_distance_angle, [108.0, 120.0 - 1e-6], [40.0, 10.0])
    assert d[0] == pytest.approx(12.0)
    assert a[0] == pytest.approx(2 * np.arctan(4 / 12), abs=1e-6)
    assert a[1] < 0.01, "on the goal line, far wide: almost no angle"


def test_fit_logistic_xg(ex):
    rng = np.random.default_rng(0)
    n = 4000
    x = rng.uniform(90, 119, n)
    y = rng.uniform(20, 60, n)
    dist = np.hypot(120 - x, 40 - y)
    goal = (rng.random(n) < 1 / (1 + np.exp(-(1.5 - 0.15 * dist)))).astype(int)
    model = todo(ex.fit_logistic_xg, pd.DataFrame({"x": x, "y": y, "goal": goal}))
    near = model.predict_proba([[6.0, 1.2]])[0, 1]
    far = model.predict_proba([[25.0, 0.3]])[0, 1]
    assert near > far, "closer, wider-angle shots must have higher xG"
    assert 0.2 < near < 0.9


def test_log_loss_by_hand(ex):
    y = np.array([1, 0, 0, 1, 0])
    p = np.array([0.8, 0.1, 0.3, 0.4, 0.05])
    assert todo(ex.log_loss_by_hand, y, p) == pytest.approx(log_loss(y, p), rel=1e-9)


def test_calibration_bins(ex):
    y = np.array([0, 1, 0, 1, 1, 0])
    p = np.array([0.05, 0.08, 0.55, 0.52, 0.95, 1.0])
    out = todo(ex.calibration_bins, y, p, 10)
    assert list(out.index) == [0, 5, 9]
    assert out.loc[0, "observed"] == pytest.approx(0.5)
    assert out.loc[9, "n"] == 2, "p = 1.0 belongs to the last bin"
    assert out.loc[5, "predicted"] == pytest.approx(0.535)


def test_defenders_in_cone(ex):
    ff = [
        {"x": 115, "y": 40, "teammate": False, "keeper": False},   # in cone
        {"x": 115, "y": 40, "teammate": True, "keeper": False},    # teammate
        {"x": 118, "y": 40, "teammate": False, "keeper": True},    # keeper
        {"x": 110, "y": 20, "teammate": False, "keeper": False},   # outside
        {"x": 112, "y": 39, "teammate": False, "keeper": False},   # in cone
    ]
    assert todo(ex.defenders_in_cone, 108.0, 40.0, ff) == 2


def test_shrink_ratio(ex):
    out = todo(ex.shrink_ratio, 8, 3.2, 1.0, 0.15)
    a, b = (1 / 0.15) ** 2, 1 / 0.15 ** 2
    assert out == pytest.approx((a + 8) / (b + 3.2))
    assert 1.0 < out < 8 / 3.2, "shrunk towards 1.0 but not all the way"
