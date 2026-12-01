"""Level 3 checks (need the wc2022 warehouse)."""
import numpy as np
import pandas as pd
import pytest

from footlab import scouting
from tests.conftest import todo


@pytest.fixture(scope="module")
def ex(level):
    return level(3)


def test_top_scorers_sql(ex, warehouse_wc2022):
    sql = todo(ex.top_scorers_sql, "wc2022", 3)
    out = warehouse_wc2022.sql(sql)
    assert list(out.columns[:2]) == ["player", "goals"]
    assert "Mbapp" in out.iloc[0]["player"] and int(out.iloc[0]["goals"]) == 8, "Golden Boot: Mbappé, 8"
    assert "Messi" in out.iloc[1]["player"] and int(out.iloc[1]["goals"]) == 7


def test_team_xg_table_sql(ex, warehouse_wc2022):
    out = warehouse_wc2022.sql(todo(ex.team_xg_table_sql, "wc2022"))
    ev = warehouse_wc2022.load_events(["wc2022"])
    s = ev[(ev["type"] == "Shot") & (ev["period"] <= 4)].groupby("team")["shot_statsbomb_xg"].sum()
    assert len(out) == 32
    assert out.iloc[0]["team"] == s.idxmax()
    assert out.iloc[0]["xg"] == pytest.approx(s.max(), rel=1e-6)


def test_goals_match_scoreline(ex, warehouse_wc2022):
    ev = warehouse_wc2022.load_events(["wc2022"])
    m = warehouse_wc2022.load_matches(["wc2022"])
    out = todo(ex.goals_match_scoreline, ev, m)
    assert len(out) == 64 and out["consistent"].all()
    broken = m.copy()
    broken.loc[0, "home_score"] += 1
    assert not todo(ex.goals_match_scoreline, ev, broken)["consistent"].all(), "must catch a wrong score"


def test_percentile_within_group(ex):
    df = pd.DataFrame({"position_group": ["CB", "CB", "CB", "W", "W"], "xa": [0.0, 0.1, 0.2, 0.5, 0.1]})
    out = todo(ex.percentile_within_group, df, "xa")
    ref = scouting.percentiles(df, ["xa"])["xa"]
    assert np.allclose(np.asarray(out, float), ref.values)


def test_cosine_similarity_ranking(ex):
    f = pd.DataFrame({"a": [1.0, 2.0, 0.0, 1.0], "b": [0.0, 0.1, 1.0, 1.0]}, index=["ref", "near", "far", "mid"])
    out = todo(ex.cosine_similarity_ranking, f, "ref")
    assert list(out.index) == ["near", "mid", "far"]
    assert out["far"] == pytest.approx(0.0, abs=1e-9)
