"""Build the Scout Room data: young-player cohorts, FM-style data attributes, a talent model, real outcomes.

Source: transfermarkt-datasets (CC0, github.com/dcaribou/transfermarkt-datasets), itself compiled from
Transfermarkt: appearances in 14 European first divisions and the European cups since 2012/13, market
values, transfers, player bios.

Two saves:
  * Summer 2021: scout as of 1 July 2021 with only what was knowable then; the potential model is
    trained on windows 2014-2017 only (their four-season outcomes end by 2020/21), so the 2021 test is a
    genuine out-of-time test. Outcomes 2021/22-2025/26 are exported for the fast-forward reveal.
  * Summer 2026: today's under-22s, model trained on windows 2014-2022. No answers yet.

    python scripts/export_scouting.py              # download (if missing) and export both saves
    python scripts/export_scouting.py --refresh    # download the latest weekly snapshot first

Writes web/data/scout2021.json and web/data/scout2026.json (players, match logs, comparables, age curves, model card).
"""
from __future__ import annotations

import argparse
import json
import urllib.request
from datetime import date
from pathlib import Path

import duckdb
import lightgbm as lgb
import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import brier_score_loss, roc_auc_score

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw" / "transfermarkt"
OUT = ROOT / "web" / "data"
BASE = "https://pub-e682421888d945d684bcae8890b0ec20.r2.dev/data/{t}.csv.gz"
TABLES = ["players", "competitions", "clubs", "player_valuations", "appearances", "games", "transfers"]

LEAGUES = ["GB1", "ES1", "IT1", "L1", "FR1", "NL1", "PO1", "BE1", "TR1", "RU1", "SC1", "GR1", "UKR1", "DK1"]
TOP5 = ["GB1", "ES1", "IT1", "L1", "FR1"]
EURO = {"CL": 1.0, "EL": 0.7, "UCOL": 0.5, "CLQ": 0.3, "ELQ": 0.25, "ECLQ": 0.2}
REGIONS = {
    "UK": ("British Isles", ["GB1", "SC1"]),
    "IB": ("Iberia", ["ES1", "PO1"]),
    "IT": ("Italy & Greece", ["IT1", "GR1"]),
    "CE": ("Germany & Low Countries", ["L1", "NL1", "BE1", "DK1"]),
    "FR": ("France", ["FR1"]),
    "EA": ("Türkiye & the East", ["TR1", "RU1", "UKR1"]),
}
LEAGUE_NAMES = {"GB1": "Premier League", "ES1": "LaLiga", "IT1": "Serie A", "L1": "Bundesliga", "FR1": "Ligue 1",
                "NL1": "Eredivisie", "PO1": "Liga Portugal", "BE1": "Pro League", "TR1": "Süper Lig", "RU1": "Russian Premier Liga",
                "SC1": "Scottish Premiership", "GR1": "Super League Greece", "UKR1": "Ukrainian Premier League", "DK1": "Danish Superliga"}
POS = {"Goalkeeper": "GK", "Centre-Back": "CB", "Left-Back": "FB", "Right-Back": "FB", "Defensive Midfield": "DM",
       "Central Midfield": "CM", "Attacking Midfield": "AM", "Left Midfield": "W", "Right Midfield": "W", "Left Winger": "W",
       "Right Winger": "W", "Centre-Forward": "ST", "Second Striker": "ST"}
ATTRS = ["Playing time", "Experience", "League level", "Europe", "Goal threat", "Creativity", "Discipline",
         "Physique", "Value trend", "Price tag", "Early debut"]
SAVES = (2021, 2026)                                        # windows whose last-season match logs are exported
FEATS = ["age", "height", "left", "min1", "min2", "top5min1", "eur1", "cup1", "exp", "lvl", "club_str", "g90", "a90",
         "c90", "debut_age", "lv_now", "growth", "lv_max", "n_val", "min_per_app", "pos_GK", "pos_CB", "pos_FB",
         "pos_DM", "pos_CM", "pos_AM", "pos_W", "pos_ST"]
STAR_EUR = [0.2, 0.5, 1, 2, 4, 8, 15, 25, 40, 60]          # €M thresholds for 0.5 ... 5 stars
REG_MIN = 1800                                              # "made it": a season with 1,800+ top-five-league minutes


def download(refresh: bool) -> None:
    RAW.mkdir(parents=True, exist_ok=True)
    for t in TABLES:
        f = RAW / f"{t}.csv.gz"
        if refresh or not f.exists():
            req = urllib.request.Request(BASE.format(t=t), headers={"User-Agent": "footlab-learning-project/0.1"})
            with urllib.request.urlopen(req, timeout=600) as r:
                f.write_bytes(r.read())


def stars(eur_m: float) -> float:
    s = 0.0
    for i, th in enumerate(STAR_EUR):
        if eur_m >= th:
            s = 0.5 * (i + 1)
    return s


def load(con: duckdb.DuckDBPyConnection) -> dict[str, pd.DataFrame]:
    for t in TABLES:
        con.sql(f"create or replace view {t} as select * from read_csv_auto('{RAW / (t + '.csv.gz')}', sample_size=-1)")
    ps = con.sql("""
        select a.player_id, g.season, a.competition_id comp, sum(a.minutes_played) mins, sum(a.goals) g, sum(a.assists) a,
               sum(a.yellow_cards) y, sum(a.red_cards) r, count(*) apps, arg_max(a.player_club_id, a.date) club_id,
               min(a.date) first_date, g.competition_type ctype
        from appearances a join games g using (game_id)
        group by a.player_id, g.season, a.competition_id, g.competition_type""").df()
    vals = con.sql("""select player_id, cast(date as date) d, market_value_in_eur / 1e6 v, current_club_id club_id,
                       current_club_name club_name, player_club_domestic_competition_id comp
                      from player_valuations where market_value_in_eur > 0 order by d""").df()
    vals["d"] = pd.to_datetime(vals["d"])
    players = con.sql("select * from players").df()
    clubs = con.sql("select club_id, name, domestic_competition_id from clubs").df()
    transfers = con.sql("select player_id, cast(transfer_date as date) d, to_club_name, transfer_fee from transfers").df()
    transfers["d"] = pd.to_datetime(transfers["d"])
    # match-by-match lines for the seasons before each save: what a scout could have gone to watch
    seasons = ",".join(str(s - 1) for s in SAVES)
    games = con.sql(f"""
        select a.player_id, g.season, cast(a.date as date) d, a.competition_id comp, a.minutes_played mins, a.goals g,
               a.assists a, a.player_club_id = g.home_club_id home,
               case when a.player_club_id = g.home_club_id then g.away_club_name else g.home_club_name end opp,
               case when a.player_club_id = g.home_club_id then g.home_club_goals else g.away_club_goals end gf,
               case when a.player_club_id = g.home_club_id then g.away_club_goals else g.home_club_goals end ga
        from appearances a join games g using (game_id)
        where g.season in ({seasons}) and g.competition_type <> 'national_team_competition' and a.minutes_played >= 30""").df()
    games["d"] = pd.to_datetime(games["d"])
    return {"ps": ps, "vals": vals, "players": players, "clubs": clubs, "transfers": transfers, "games": games}


def value_at(vals: pd.DataFrame, ids: pd.Series, when: pd.Timestamp, max_age_days: int = 550) -> pd.DataFrame:
    """Latest valuation on or before `when` for each player (club and league at that moment too)."""
    v = vals[vals.d <= when]
    v = v[v.d >= when - pd.Timedelta(days=max_age_days)]
    last = v.sort_values("d").groupby("player_id").tail(1).set_index("player_id")
    return last.reindex(ids.values)


def strengths(ps: pd.DataFrame, vals: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame]:
    """League and club strength per season: geometric mean value of their regulars (900+ league minutes)."""
    reg = ps[ps.comp.isin(LEAGUES) & (ps.mins >= 900)][["player_id", "season", "comp", "club_id"]].copy()
    reg["when"] = pd.to_datetime((reg.season + 1).astype(str) + "-06-30")
    reg = reg.sort_values("when")
    v = vals[["player_id", "d", "v"]].sort_values("d")
    reg = pd.merge_asof(reg, v, left_on="when", right_on="d", by="player_id", direction="backward", tolerance=pd.Timedelta(days=400))
    reg = reg.dropna(subset=["v"])
    reg["lv"] = np.log10(reg.v)
    lg = reg.groupby(["comp", "season"]).lv.mean().reset_index()
    lg["geo"] = 10 ** lg.lv
    lg["lw"] = np.sqrt(lg.geo / lg.groupby("season").geo.transform("max"))
    cl = reg.groupby(["club_id", "season"]).lv.mean().rename("club_lv").reset_index()
    return lg, cl


def cohort(W: int, D: dict, lg: pd.DataFrame, cl: pd.DataFrame, with_labels: bool, reveal: bool = False) -> pd.DataFrame:
    when = pd.Timestamp(f"{W}-07-01")
    ps, vals, P = D["ps"], D["vals"], D["players"]
    P = P.dropna(subset=["date_of_birth"]).copy()
    P["dob"] = pd.to_datetime(P.date_of_birth)
    P["age"] = (when - P.dob).dt.days / 365.25
    P = P[(P.age >= 15.5) & (P.age < 22)]
    now = value_at(vals, P.player_id, when)
    P = P.assign(v_now=now.v.values, club_id=now.club_id.values, club_name=now.club_name.values, comp=now.comp.values)
    # league minutes in the last two seasons (covered leagues)
    lgm = ps[ps.comp.isin(LEAGUES)]
    last = lgm[lgm.season == W - 1].groupby("player_id").agg(min1=("mins", "sum"), g1=("g", "sum"), a1=("a", "sum"),
                                                              y1=("y", "sum"), r1=("r", "sum"), apps1=("apps", "sum"))
    prev = lgm[lgm.season == W - 2].groupby("player_id").mins.sum().rename("min2")
    P = P.join(last, on="player_id").join(prev, on="player_id")
    # fall back to the last league club if there is no recent valuation
    lastclub = lgm[lgm.season <= W - 1].sort_values("first_date").groupby("player_id").tail(1).set_index("player_id")
    miss = P.comp.isna()
    P.loc[miss, "comp"] = P.loc[miss, "player_id"].map(lastclub.comp)
    P.loc[miss, "club_id"] = P.loc[miss, "player_id"].map(lastclub.club_id)
    # a player counts if his club is one the dataset covers, or he played covered first-division minutes last season;
    # the league comes from the club table (the valuation's league field can be stale)
    cdom = D["clubs"].set_index("club_id").domestic_competition_id
    covered = P.club_id.isin(cdom.index)
    P.loc[covered, "comp"] = P.loc[covered, "club_id"].map(cdom)
    played = P.min1.fillna(0) > 0
    P.loc[~covered & played, "comp"] = P.loc[~covered & played, "player_id"].map(lastclub.comp)
    P = P[(covered | played) & P.comp.isin(LEAGUES) & P.v_now.notna()]
    P = P[(P.min1.fillna(0) + P.min2.fillna(0) > 0) | (P.v_now >= 0.1)]
    for c in ["min1", "min2", "g1", "a1", "y1", "r1", "apps1"]:
        P[c] = P[c].fillna(0)
    # league level and experience capital
    lw = lg.set_index(["comp", "season"]).lw
    P["lvl"] = [lw.get((c, W - 1), np.nan) for c in P.comp]
    P["lvl"] = P.lvl.fillna(lg[lg.season == W - 1].lw.min())
    rec = {W - 1: 1.0, W - 2: 0.5}
    e = ps[ps.season.isin(rec.keys()) & ps.player_id.isin(P.player_id)].copy()
    e["w"] = [lw.get((c, s), np.nan) if c in LEAGUES else EURO.get(c, 0.0) for c, s in zip(e.comp, e.season)]
    e["w"] = e.w.fillna(0) * e.season.map(rec)
    P["exp"] = P.player_id.map((e.mins * e.w).groupby(e.player_id).sum()).fillna(0)
    eur = ps[(ps.season == W - 1) & ps.comp.isin(EURO.keys())].groupby("player_id").mins.sum()
    cup = ps[(ps.season == W - 1) & (ps.ctype == "domestic_cup")].groupby("player_id").mins.sum()
    t5 = ps[(ps.season == W - 1) & ps.comp.isin(TOP5)].groupby("player_id").mins.sum()
    P["eur1"] = P.player_id.map(eur).fillna(0)
    P["cup1"] = P.player_id.map(cup).fillna(0)
    P["top5min1"] = P.player_id.map(t5).fillna(0)
    clv = cl.set_index(["club_id", "season"]).club_lv
    P["club_str"] = [clv.get((c, W - 1), np.nan) for c in P.club_id]
    # output rates, shrunk towards the position mean with four games of prior
    P["pos"] = P.sub_position.map(POS).fillna(P.position.map({"Goalkeeper": "GK", "Defender": "CB", "Midfield": "CM", "Attack": "ST"})).fillna("CM")
    n90 = P.min1 / 90
    for col, src in [("g90", "g1"), ("a90", "a1")]:
        rate = P[src] / n90.replace(0, np.nan)
        prior = P.assign(r=rate).groupby("pos").r.transform("median").fillna(0)
        P[col] = (P[src] + 4 * prior) / (n90 + 4)
    P["c90"] = (P.y1 + 3 * P.r1 + 4 * 0.2) / (n90 + 4)
    debut = ps[ps.comp.isin(LEAGUES) & (ps.season <= W - 1)].groupby("player_id").first_date.min()
    P["debut_age"] = (pd.to_datetime(P.player_id.map(debut)) - P.dob).dt.days / 365.25
    v12 = value_at(vals, P.player_id, when - pd.Timedelta(days=365), 400)
    P["lv_now"] = np.log10(P.v_now)
    P["growth"] = P.lv_now - np.log10(v12.v.values)
    hist = vals[(vals.d <= when) & vals.player_id.isin(P.player_id)]
    P["lv_max"] = np.log10(P.player_id.map(hist.groupby("player_id").v.max()))
    P["n_val"] = P.player_id.map(hist.groupby("player_id").size()).fillna(0)
    P["min_per_app"] = P.min1 / P.apps1.replace(0, np.nan)
    P["height"] = P.height_in_cm.where(P.height_in_cm > 140)
    P["left"] = (P.foot == "left").astype(float)
    for g in ["GK", "CB", "FB", "DM", "CM", "AM", "W", "ST"]:
        P[f"pos_{g}"] = (P.pos == g).astype(float)
    P["window"] = W

    if with_labels:
        fut = ps[ps.comp.isin(TOP5) & ps.season.between(W, W + 3) & ps.player_id.isin(P.player_id)]
        best = fut.groupby(["player_id", "season"]).mins.sum().groupby("player_id").max()
        P["made_it"] = (P.player_id.map(best).fillna(0) >= REG_MIN).astype(int)
        f = vals[(vals.d > when) & (vals.d <= when + pd.Timedelta(days=4 * 365 + 1)) & vals.player_id.isin(P.player_id)]
        P["peak4"] = P.player_id.map(f.groupby("player_id").v.max())
    if reveal:
        end = vals.d.max()
        fut = vals[(vals.d > when) & vals.player_id.isin(P.player_id)]
        P["peak_after"] = P.player_id.map(fut.groupby("player_id").v.max())
        lastv = fut.sort_values("d").groupby("player_id").tail(1).set_index("player_id")
        P["v_end"] = P.player_id.map(lastv.v)
        P["club_end"] = P.player_id.map(lastv.club_name)
        P["v_end_date"] = P.player_id.map(lastv.d)
        P["end_date"] = end
        seasons = list(range(W, int(ps.season.max()) + 1))
        t5s = ps[ps.comp.isin(TOP5) & ps.season.isin(seasons)].groupby(["player_id", "season"]).mins.sum()
        lgs = ps[ps.comp.isin(LEAGUES) & ps.season.isin(seasons)].groupby(["player_id", "season"]).mins.sum()
        P["t5_by_season"] = [[int(t5s.get((p, s), 0)) for s in seasons] for p in P.player_id]
        P["lg_by_season"] = [[int(lgs.get((p, s), 0)) for s in seasons] for p in P.player_id]
        P["seasons_after"] = [seasons] * len(P)
        tr = D["transfers"]
        tr = tr[(tr.d > when) & tr.player_id.isin(P.player_id)].sort_values("d")
        moves = tr.groupby("player_id").apply(lambda g: [[str(d.date()), str(c), (None if pd.isna(f) else round(f / 1e6, 2))] for d, c, f in zip(g.d, g.to_club_name, g.transfer_fee)], include_groups=False)
        P["moves"] = P.player_id.map(moves)
    return P.reset_index(drop=True)


def attributes(P: pd.DataFrame) -> np.ndarray:
    """Eleven data attributes on Football Manager's 1-20 scale (percentiles in the cohort or the position); 0 = no data."""
    def pct(s: pd.Series, by: pd.Series | None = None, invert: bool = False) -> pd.Series:
        r = (s.groupby(by).rank(pct=True) if by is not None else s.rank(pct=True))
        if invert:
            r = 1 - r + 1 / len(s)
        return r
    cols = [
        pct(P.min1), pct(P.exp), pct(P.lvl), pct(P.eur1.where(P.eur1 > 0)),
        pct(P.g90.where(P.pos != "GK"), P.pos), pct(P.a90.where(P.pos != "GK"), P.pos),
        pct(P.c90.where(P.min1 >= 450), invert=True), pct(P.height, P.pos),
        pct(P.growth), pct(P.lv_now), pct(P.debut_age, invert=True),
    ]
    # 0 = no data (goal and assist rates for keepers, discipline under 450 minutes, height not listed, no value a year ago)
    nodata = {4, 5, 6, 7, 8}
    A = np.column_stack([np.where(c.isna(), 0 if j in nodata else 1, 1 + np.round(19 * c.fillna(0).clip(0, 1))) for j, c in enumerate(cols)]).astype(int)
    return A


def train(cohorts: list[pd.DataFrame]) -> dict:
    T = pd.concat(cohorts)
    clf = lgb.LGBMClassifier(n_estimators=500, learning_rate=0.03, num_leaves=15, min_child_samples=40,
                             subsample=0.8, subsample_freq=1, colsample_bytree=0.8, reg_lambda=1.0, verbose=-1)
    clf.fit(T[FEATS], T.made_it)
    R = T.dropna(subset=["peak4"])
    q = {}
    for a in (0.1, 0.5, 0.9):
        m = lgb.LGBMRegressor(objective="quantile", alpha=a, n_estimators=400, learning_rate=0.03, num_leaves=15,
                              min_child_samples=40, subsample=0.8, subsample_freq=1, colsample_bytree=0.8, verbose=-1)
        m.fit(R[FEATS], np.log10(R.peak4))
        q[a] = m
    # what the price alone implies: a logistic fit of "made it" on log market value and age
    mkt = LogisticRegression(C=1.0).fit(T[["lv_now", "age"]], T.made_it)
    return {"clf": clf, "q": q, "mkt": mkt, "n": len(T), "base": float(T.made_it.mean())}


def calib(y: np.ndarray, p: np.ndarray) -> list:
    edges = [0, 0.05, 0.1, 0.2, 0.35, 0.5, 0.7, 1.01]
    out = []
    for lo, hi in zip(edges[:-1], edges[1:]):
        m = (p >= lo) & (p < hi)
        if m.sum() >= 10:
            out.append([round(float(p[m].mean()), 3), round(float(y[m].mean()), 3), int(m.sum())])
    return out


def bands(P: pd.DataFrame, p: np.ndarray) -> list:
    """Inside each price band, does the model still tell who made it? (the scouting edge)"""
    out = []
    b = pd.qcut(P.lv_now, 5, labels=False, duplicates="drop")
    for k in sorted(b.unique()):
        m = (b == k).values
        y = P.made_it.values[m]
        if 0 < y.sum() < len(y):
            out.append([round(float(10 ** P.lv_now.values[m].min()), 2), round(float(10 ** P.lv_now.values[m].max()), 1), int(m.sum()),
                        round(float(y.mean()), 3), round(roc_auc_score(y, p[m]), 3), round(roc_auc_score(y, P.lv_now.values[m]), 3)])
    return out


def curves(D: dict) -> dict:
    """Age curves: the spread of market value by age and position, 2014-2025.

    One number per player and age (his highest valuation at that age, while at a club in the 14 covered leagues),
    so players with many valuations don't dominate. Returns [age, p25, p50, p75, p90, n] rows: the middle half,
    the typical player and the top 10%."""
    vals, P = D["vals"], D["players"].dropna(subset=["date_of_birth"]).copy()
    P["dob"] = pd.to_datetime(P.date_of_birth)
    P["pos"] = P.sub_position.map(POS)
    v = vals[vals.d.dt.year.between(2014, 2025) & vals.comp.isin(LEAGUES)].merge(P[["player_id", "dob", "pos"]], on="player_id")
    v["age"] = ((v.d - v.dob).dt.days / 365.25).astype(int)
    v = v[v.age.between(16, 34)]
    pa = v.groupby(["player_id", "pos", "age"]).v.max().reset_index()
    q = pa.groupby(["pos", "age"]).v.quantile([0.25, 0.5, 0.75, 0.9]).unstack()
    n = pa.groupby(["pos", "age"]).size()
    out = {}
    for g in ["GK", "CB", "FB", "DM", "CM", "AM", "W", "ST"]:
        out[g] = [[a, *[round(float(q.loc[(g, a), k]), 2) for k in (0.25, 0.5, 0.75, 0.9)], int(n[(g, a)])]
                  for a in range(16, 35) if (g, a) in n.index and n[(g, a)] >= 30]
    return out


def path(vals: pd.DataFrame, P: pd.DataFrame, lo: pd.Timestamp, hi: pd.Timestamp) -> pd.Series:
    """Market-value path per player between two dates as [[age, €M], ...], one point per half-year."""
    h = vals[vals.player_id.isin(P.player_id) & (vals.d >= lo) & (vals.d <= hi)].copy()
    h["half"] = h.d.dt.year * 2 + (h.d.dt.month >= 7)
    h = h.sort_values("d").groupby(["player_id", "half"]).tail(1)
    dob = P.set_index("player_id").dob
    h["age"] = (h.d - h.player_id.map(dob)).dt.days / 365.25
    return h.groupby("player_id").apply(lambda s: [[round(float(a), 2), round(float(x), 3)] for a, x in zip(s.age, s.v)], include_groups=False)


def match_log(W: int, D: dict, ids: pd.Series, n: int = 6) -> pd.Series:
    """The player's last n first-team games of season W-1 (30+ minutes): date, opponent, venue, score, minutes, G, A, comp."""
    g = D["games"]
    g = g[(g.season == W - 1) & g.player_id.isin(ids)].sort_values("d", ascending=False).groupby("player_id").head(n)
    return g.groupby("player_id").apply(lambda s: [[str(d.date()), str(o), "H" if hm else "A", f"{int(f)}-{int(a_)}", int(m), int(gl), int(a), c]
                                                   for d, o, hm, f, a_, m, gl, a, c in zip(s.d, s.opp, s.home, s.gf, s.ga, s.mins, s.g, s.a, s.comp)],
                                        include_groups=False)


SIM = ["age", "lv_now", "lmin1", "lmin2", "lvl", "lexp", "leur", "growth", "g90", "a90"]


def comparables(P: pd.DataFrame, pool: pd.DataFrame, k: int = 5) -> tuple[list, list]:
    """For each player, the k most similar under-22s from earlier windows (same position) whose outcome is known."""
    def feats(X: pd.DataFrame) -> pd.DataFrame:
        F = pd.DataFrame({"age": X.age, "lv_now": X.lv_now, "lmin1": np.log1p(X.min1), "lmin2": np.log1p(X.min2), "lvl": X.lvl,
                          "lexp": np.log1p(X.exp), "leur": np.log1p(X.eur1), "growth": X.growth.fillna(0).clip(-1, 1),
                          "g90": X.g90.fillna(0), "a90": X.a90.fillna(0)}, index=X.index)
        return F
    FP, FQ = feats(P), feats(pool)
    mu, sd = FQ.mean(), FQ.std().replace(0, 1)
    wts = pd.Series({"age": 1.2, "lv_now": 1.6, "lmin1": 1.2, "lmin2": 0.6, "lvl": 1.0, "lexp": 0.8, "leur": 0.5, "growth": 0.5, "g90": 0.5, "a90": 0.5})
    ZP, ZQ = ((FP - mu) / sd * wts).values, ((FQ - mu) / sd * wts).values
    used, table, refs = {}, [], []
    pos_q, pid_q = pool.pos.values, pool.player_id.values
    for i in range(len(P)):
        m = np.where((pos_q == P.pos.iat[i]) & (pid_q != P.player_id.iat[i]))[0]
        dist = np.sqrt(((ZQ[m] - ZP[i]) ** 2).sum(1))
        out, seen = [], set()
        for j in m[np.argsort(dist)]:
            if pid_q[j] in seen:
                continue
            seen.add(pid_q[j])
            if j not in used:
                r = pool.iloc[j]
                used[j] = len(table)
                table.append([r["name"], int(r.window), round(float(r.age), 1), str(r.club_label), r.comp, round(float(r.v_now), 2),
                              int(r.made_it), (round(float(r.peak4), 1) if pd.notna(r.peak4) else None)])
            out.append(used[j])
            if len(out) == k:
                break
        refs.append(out)
    return table, refs


def export(save: int, P: pd.DataFrame, model: dict, meta: dict, D: dict, reveal: bool) -> None:
    P = P.copy()
    X = P[FEATS]
    P["p"] = model["clf"].predict_proba(X)[:, 1]
    P["p_mkt"] = model["mkt"].predict_proba(P[["lv_now", "age"]])[:, 1]
    for a, m in model["q"].items():
        P[f"q{int(a * 100)}"] = 10 ** m.predict(X)
    # keep the quantiles ordered
    P["q10"], P["q50"], P["q90"] = np.minimum(P.q10, P.q50), P.q50, np.maximum(P.q90, P.q50)
    A = attributes(P)
    when = pd.Timestamp(f"{save}-07-01")
    vals = D["vals"]
    vh = path(vals, P, when - pd.Timedelta(days=6 * 365), when)
    vf = path(vals, P, when + pd.Timedelta(days=1), vals.d.max()) if reveal else pd.Series(dtype=object)
    games = match_log(save, D, P.player_id)
    # why the model says what it says: per-player contributions (log-odds), positions grouped
    C = pd.DataFrame(model["clf"].booster_.predict(X, pred_contrib=True)[:, :-1], columns=FEATS, index=P.index)
    C = C.T.groupby(lambda f: "position" if f.startswith("pos_") else f).sum().T
    def drivers(c: pd.Series) -> list:
        s = c.sort_values()
        up = [[k, round(float(v), 2)] for k, v in s[::-1].items() if v > 0.08][:3]
        down = [[k, round(float(v), 2)] for k, v in s.items() if v < -0.08][:2]
        return up + down
    table, refs = comparables(P, meta["pool"])
    rows = []
    for i, r in P.iterrows():
        row = [int(r.player_id), r["name"], round(r.age, 1), r.pos, r.sub_position if isinstance(r.sub_position, str) else "",
               r.foot if isinstance(r.foot, str) else "", (int(r.height) if pd.notna(r.height) else None),
               r.country_of_citizenship if isinstance(r.country_of_citizenship, str) else "", r.club_label, r.comp,
               round(r.v_now, 3), round(max(r.v_now, 0.1) * 1.25, 2), A[i].tolist(),
               [int(r.min1), int(r.min2), int(r.top5min1), int(r.eur1), int(r.apps1), int(r.g1), int(r.a1),
                round(float(r.lvl), 3), round(float(r.exp)), (round(float(r.debut_age), 1) if pd.notna(r.debut_age) else None)],
               round(float(r.p), 4), round(float(r.p_mkt), 4), round(float(r.q10), 2), round(float(r.q50), 2), round(float(r.q90), 2),
               vh.get(r.player_id, []),
               [round(float(r.g90), 3), round(float(r.a90), 3), round(float(r.c90), 3), (round(float(10 ** r.growth - 1), 3) if pd.notna(r.growth) else None)],
               drivers(C.loc[i]), refs[P.index.get_loc(i)], games.get(r.player_id, [])]
        if reveal:
            row.append([(round(float(r.v_end), 3) if pd.notna(r.v_end) else None), (round(float(r.peak_after), 3) if pd.notna(r.peak_after) else None),
                        r.club_end if isinstance(r.club_end, str) else "", r.t5_by_season, r.lg_by_season,
                        (r.moves if isinstance(r.moves, list) else []), int(r.made_it), (str(r.v_end_date.date()) if pd.notna(r.v_end_date) else None),
                        vf.get(r.player_id, [])])
        rows.append(row)
    cols = ["id", "name", "age", "pos", "sub", "foot", "height", "nat", "club", "league", "value", "fee", "attrs", "stats", "p", "p_mkt",
            "q10", "q50", "q90", "vh", "raw", "why", "cmp", "games"]
    if reveal:
        cols.append("out")
    lgw = meta["league_table"]
    payload = {
        "save": save, "window": f"{save}-07-01", "season": f"{save - 1}/{str(save)[2:]}", "reveal": reveal,
        "budget": meta["budget"], "slots": 5, "attrs": ATTRS, "stars_eur": STAR_EUR, "made_it_minutes": REG_MIN,
        "regions": {k: {"name": n, "leagues": l} for k, (n, l) in REGIONS.items()},
        "leagues": {c: {"name": LEAGUE_NAMES[c], "level": lgw.get(c), "top5": c in TOP5} for c in LEAGUES},
        "model": meta["model"], "curves": meta["curves"],
        "seasons_after": (P.seasons_after.iloc[0] if reveal else None),
        "data_end": str(D["vals"].d.max().date()),
        "source": "transfermarkt-datasets (CC0) by David Cariboo, compiled from Transfermarkt",
        "comps_from": meta["pool_label"],
        "comps_cols": ["name", "window", "age", "club", "league", "value", "made_it", "peak4"], "comps": table,
        "cols": cols, "players": rows,
    }
    write_split(payload, save)


PART_KB = 350  # small files: the app viewer on phones struggles with one 2 MB download


def write_split(payload: dict, save: int) -> None:
    """Write scout{save}.json (everything but the players) plus scout{save}-{i}.json player chunks."""
    dump = lambda o: json.dumps(o, ensure_ascii=False, separators=(",", ":"), default=lambda v: None)
    rows = payload["players"]
    for old in OUT.glob(f"scout{save}-*.json"):
        old.unlink()
    parts, cur, size = [], [], 0
    for r in rows:
        n = len(dump(r))
        if cur and size + n > PART_KB * 1024:
            parts.append(cur); cur, size = [], 0
        cur.append(r); size += n
    if cur:
        parts.append(cur)
    for i, chunk in enumerate(parts):
        (OUT / f"scout{save}-{i}.json").write_text(dump(chunk))
    head = {**payload, "players": [], "parts": len(parts), "n_players": len(rows)}
    f = OUT / f"scout{save}.json"
    f.write_text(dump(head))
    print(f"{f.name}: {len(rows)} players in {len(parts)} parts, head {f.stat().st_size / 1024:.0f} KB")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--refresh", action="store_true")
    a = ap.parse_args()
    download(a.refresh)
    con = duckdb.connect()
    D = load(con)
    lg, cl = strengths(D["ps"], D["vals"])
    print("strength tables ready")
    C = {W: cohort(W, D, lg, cl, with_labels=(W <= 2022), reveal=(W == 2021)) for W in range(2014, 2023)}
    C[2026] = cohort(2026, D, lg, cl, with_labels=False)
    for W, P in C.items():
        print(W, len(P), f"made_it={P.made_it.mean():.3f}" if "made_it" in P else "")
    cur = curves(D)
    names = D["clubs"].set_index("club_id").name
    for P in C.values():
        P["club_label"] = [c if isinstance(c, str) else names.get(i, "") for c, i in zip(P.club_name, P.club_id)]

    # ---- the 2021 save: validate on 2017, train on 2014-2017, test out-of-time on 2021
    val = train([C[w] for w in (2014, 2015, 2016)])
    pv = val["clf"].predict_proba(C[2017][FEATS])[:, 1]
    m21 = train([C[w] for w in (2014, 2015, 2016, 2017)])
    T21 = C[2021]
    pt = m21["clf"].predict_proba(T21[FEATS])[:, 1]
    imp = pd.Series(m21["clf"].booster_.feature_importance("gain"), index=FEATS)
    imp = imp.groupby(lambda f: "position" if f.startswith("pos_") else f).sum()
    imp = (imp / imp.sum()).sort_values(ascending=False)
    model21 = {
        "trained_on": "windows 2014-2017", "n_train": m21["n"], "base_rate": round(m21["base"], 3),
        "auc_val_2017": round(roc_auc_score(C[2017].made_it, pv), 3),
        "auc_test_2021": round(roc_auc_score(T21.made_it, pt), 3),
        "auc_value_only_2021": round(roc_auc_score(T21.made_it, T21.lv_now), 3),
        "auc_minutes_only_2021": round(roc_auc_score(T21.made_it, T21.min1), 3),
        "brier_test_2021": round(brier_score_loss(T21.made_it, pt), 4),
        "auc_market_model_2021": round(roc_auc_score(T21.made_it, m21["mkt"].predict_proba(T21[["lv_now", "age"]])[:, 1]), 3),
        "bands_2021": bands(T21, pt),
        "made_it_rate_2021": round(float(T21.made_it.mean()), 3),
        "calib_test_2021": calib(T21.made_it.values, pt),
        "importance": [[k, round(float(v), 3)] for k, v in imp.head(12).items()],
        "target": f"a season with {REG_MIN}+ minutes in a top-five league within four seasons",
        "mkt_coef": [round(float(m21["mkt"].intercept_[0]), 4), *[round(float(x), 4) for x in m21["mkt"].coef_[0]]],
    }
    print(json.dumps({k: v for k, v in model21.items() if k not in ("calib_test_2021", "importance")}, indent=1))
    league_table = {c: round(float(lg[(lg.comp == c) & (lg.season == 2020)].geo.iloc[0]), 2) for c in LEAGUES if ((lg.comp == c) & (lg.season == 2020)).any()}
    pool21 = pd.concat([C[w] for w in (2014, 2015, 2016, 2017)], ignore_index=True)
    export(2021, T21, m21, {"budget": 40, "model": model21, "curves": cur, "league_table": league_table, "pool": pool21,
                            "pool_label": "under-22s of summers 2014-2017, outcomes to 2021"}, D, reveal=True)

    # ---- the 2026 save: train on every window with complete labels
    m26 = train([C[w] for w in range(2014, 2023)])
    imp = pd.Series(m26["clf"].booster_.feature_importance("gain"), index=FEATS)
    imp = imp.groupby(lambda f: "position" if f.startswith("pos_") else f).sum()
    imp = (imp / imp.sum()).sort_values(ascending=False)
    model26 = {"trained_on": "windows 2014-2022", "n_train": m26["n"], "base_rate": round(m26["base"], 3),
               "auc_test_2021": model21["auc_test_2021"], "importance": [[k, round(float(v), 3)] for k, v in imp.head(12).items()],
               "target": model21["target"],
               "mkt_coef": [round(float(m26["mkt"].intercept_[0]), 4), *[round(float(x), 4) for x in m26["mkt"].coef_[0]]]}
    league_table = {c: round(float(lg[(lg.comp == c) & (lg.season == 2025)].geo.iloc[0]), 2) for c in LEAGUES if ((lg.comp == c) & (lg.season == 2025)).any()}
    pool26 = pd.concat([C[w] for w in range(2014, 2023)], ignore_index=True)
    export(2026, C[2026], m26, {"budget": 40, "model": model26, "curves": cur, "league_table": league_table, "pool": pool26,
                                "pool_label": "under-22s of summers 2014-2022, outcomes to 2026"}, D, reveal=False)


if __name__ == "__main__":
    main()
