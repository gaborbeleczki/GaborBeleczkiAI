"""Level 6 checks (synthetic)."""
import numpy as np
import pytest

from footlab.tracking import pitch_control as pc
from tests.conftest import todo


@pytest.fixture(scope="module")
def ex(level):
    return level(6)


def test_frame_velocities(ex):
    x = [0.0, 0.2, 0.4, 0.4]
    y = [0.0, 0.0, 0.0, 0.3]
    v = todo(ex.frame_velocities, x, y, 25)
    assert np.isnan(v[0]) and len(v) == 4
    assert v[1:] == pytest.approx([5.0, 5.0, 7.5])


def test_distance_covered(ex):
    speeds = np.array([np.nan, 5.0, 5.0, 10.0])
    assert todo(ex.distance_covered, speeds, 25) == pytest.approx(0.8)


def test_count_sprints(ex):
    s = np.r_[np.full(30, 8.0), np.full(10, 3.0), np.full(20, 8.0), [np.nan], np.full(25, 7.5)]
    # runs: 30 frames (1.2 s) yes, 20 frames (0.8 s) no, 25 frames (1.0 s) yes
    assert todo(ex.count_sprints, s, 25, 7.0, 1.0) == 2


def test_nearest_player_control(ex):
    points = np.array([[10, 34], [96, 34], [53, 10], [53, 60]], float)
    home = np.array([[10, 30], [53, 12]], float)
    away = np.array([[95, 34], [53, 58]], float)
    assert todo(ex.nearest_player_control, points, home, away) == pytest.approx(0.5)


def test_time_to_intercept(ex):
    pos, vel, target = [50.0, 30.0], [4.0, 0.0], [60.0, 30.0]
    out = todo(ex.time_to_intercept, pos, vel, target)
    ref = pc.time_to_intercept(np.array([pos]), np.array([vel]), np.array([target]), pc.PCParams())[0, 0]
    assert out == pytest.approx(ref)
    assert out == pytest.approx(0.7 + (10 - 2.8) / 5)
