"""Level 5 checks (synthetic)."""
import numpy as np
import pytest

from footlab.geometry import zone_index
from tests.conftest import todo


@pytest.fixture(scope="module")
def ex(level):
    return level(5)


def test_zone_of(ex):
    cx, cy = todo(ex.zone_of, [0, 119.9, 120, 60], [0, 79.9, 80, 40])
    rx, ry = zone_index(np.array([0, 119.9, 120, 60]), np.array([0, 79.9, 80, 40]))
    assert np.array_equal(cx, rx) and np.array_equal(cy, ry)
    assert cx.tolist() == [0, 15, 15, 8]


def test_transition_matrix(ex):
    start = [0, 0, 0, 1]
    end = [1, 1, 0, 2]
    success = [True, False, True, True]
    T = todo(ex.transition_matrix, start, end, success, 3)
    assert T.shape == (3, 3)
    assert T[0, 1] == pytest.approx(1 / 3) and T[0, 0] == pytest.approx(1 / 3)
    assert T[1, 2] == pytest.approx(1.0)
    assert T[2].sum() == 0


def test_xt_value_iteration(ex):
    # zone 0 always passes successfully to zone 1; zone 1 always shoots and scores 50%
    s = np.array([0.0, 1.0]); g = np.array([0.0, 0.5]); m = np.array([1.0, 0.0])
    T = np.array([[0.0, 1.0], [0.0, 0.0]])
    xt = todo(ex.xt_value_iteration, s, g, m, T, 10)
    assert xt == pytest.approx([0.5, 0.5])


def test_xt_added(ex):
    grid = np.zeros((12, 16))
    grid[6, 15] = 0.3
    out = todo(ex.xt_added, grid, [100.0, 116.0], [42.0, 42.0], [116.0, 100.0], [42.0, 42.0])
    assert out == pytest.approx([0.3, -0.3])


def test_vaep_labels(ex):
    team = ["A", "A", "B", "A", "B"]
    goal = [False, False, False, True, False]
    owngoal = [False, False, False, False, False]
    out = todo(ex.vaep_labels, team, goal, owngoal, 2)
    assert out["scores"].tolist() == [False, False, False, True, False]
    assert out["concedes"].tolist() == [False, False, True, False, False]
    og = todo(ex.vaep_labels, ["A", "B"], [False, False], [False, True], 10)
    assert og["scores"].tolist() == [True, False] and og["concedes"].tolist() == [False, True]


def test_vaep_value(ex):
    out = todo(ex.vaep_value, [0.01, 0.05, 0.02], [0.01, 0.01, 0.03], [True, True, False])
    assert out["offensive"].tolist() == pytest.approx([0.01, 0.04, 0.02 - 0.01])
    assert out["defensive"].tolist() == pytest.approx([-0.01, 0.0, -(0.03 - 0.05)])
    assert out["vaep"].tolist() == pytest.approx((out["offensive"] + out["defensive"]).tolist())
