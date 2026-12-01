"""Build a local analytics warehouse: raw JSON -> tidy Parquet -> DuckDB views.

Why this matters (Level 3): notebooks that re-parse JSON every time do not
scale past a handful of matches. A columnar store (Parquet) + an in-process SQL
engine (DuckDB) lets you query 650+ matches / 2M+ events in milliseconds on a
laptop. It is the same pattern clubs use, just with cloud storage and a
warehouse (BigQuery, Snowflake, Databricks) in place of local files.

    footlab build --bundle core      # download + process + register views
    footlab sql "SELECT team, SUM(shot_statsbomb_xg) xg FROM shots GROUP BY 1"
"""
from __future__ import annotations

from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from typing import Iterable

import numpy as np
import pandas as pd
import pyarrow as pa

from footlab import config
from footlab.data import statsbomb as sb

TABLES = ("events", "minutes", "lineups", "frames_360")


def _table_dir(name: str) -> Path:
    return config.PROCESSED_DIR / name


def _parquet_safe(df: pd.DataFrame) -> pd.DataFrame:
    """Make mixed-type object columns writable to Parquet."""
    df = df.copy()
    for col in df.columns:
        if df[col].dtype == object:
            vals = df[col].where(df[col].notna(), None)
            try:
                pa.array(vals.tolist())
                df[col] = vals
            except (pa.ArrowInvalid, pa.ArrowTypeError):
                df[col] = vals.map(lambda v: None if v is None else str(v))
    for col in ("player_id", "team_id", "possession_team_id", "pass_recipient_id",
                "substitution_replacement_id"):
        if col in df and df[col].dtype.kind == "f":
            df[col] = df[col].astype("Int64")
    return df


def _process_match(args: tuple[int, bool]) -> dict[str, pd.DataFrame]:
    match_id, with_360 = args
    ev = sb.events(match_id)
    out = {
        "events": ev,
        "minutes": sb.player_minutes(ev),
        "lineups": sb.lineups(match_id),
    }
    if with_360:
        out["frames_360"] = sb.frames_360(match_id)
    return out


def build_competition(key: str, *, workers: int = 4, force: bool = False) -> None:
    comp = config.COMPETITIONS[key]
    config.ensure_dirs()
    target = _table_dir("events") / f"{key}.parquet"
    if target.exists() and not force:
        print(f"[skip] {key}: already built")
        return
    m = sb.competition_matches(key)
    print(f"[{key}] {comp.label}: {len(m)} matches")
    sb.download_matches(m["match_id"], with_360=comp.has_360)

    parts: dict[str, list[pd.DataFrame]] = {t: [] for t in TABLES}
    with ProcessPoolExecutor(max_workers=workers) as pool:
        for res in pool.map(_process_match, [(int(i), comp.has_360) for i in m["match_id"]],
                            chunksize=4):
            for t, df in res.items():
                if len(df):
                    parts[t].append(df)

    for t, dfs in parts.items():
        if not dfs:
            continue
        df = pd.concat(dfs, ignore_index=True)
        df.insert(0, "competition_key", key)
        d = _table_dir(t)
        d.mkdir(parents=True, exist_ok=True)
        _parquet_safe(df).to_parquet(d / f"{key}.parquet", index=False)
        print(f"  {t:<11} {len(df):>10,} rows")

    md = _table_dir("matches")
    md.mkdir(parents=True, exist_ok=True)
    m.to_parquet(md / f"{key}.parquet", index=False)


def build(keys: Iterable[str], *, workers: int = 4, force: bool = False) -> None:
    for k in keys:
        build_competition(k, workers=workers, force=force)
    register_views()


def built_keys() -> list[str]:
    d = _table_dir("events")
    return sorted(p.stem for p in d.glob("*.parquet")) if d.exists() else []


# --------------------------------------------------------------------------- #
# DuckDB
# --------------------------------------------------------------------------- #
VIEW_SQL = {
    "shots": """
        SELECT * FROM events WHERE type = 'Shot'
    """,
    "passes": """
        SELECT * FROM events WHERE type = 'Pass'
    """,
    "team_match": """
        SELECT e.competition_key, e.match_id, e.team, e.team_id,
               COUNT(*) FILTER (WHERE type = 'Shot')                                   AS shots,
               SUM(shot_statsbomb_xg) FILTER (WHERE type = 'Shot')                     AS xg,
               SUM(shot_statsbomb_xg) FILTER (WHERE type = 'Shot' AND shot_type <> 'Penalty') AS npxg,
               COUNT(*) FILTER (WHERE type = 'Shot' AND outcome = 'Goal')              AS goals,
               COUNT(*) FILTER (WHERE type = 'Pass')                                   AS passes,
               COUNT(*) FILTER (WHERE type = 'Pass' AND outcome = 'Complete')          AS passes_completed,
               COUNT(*) FILTER (WHERE type = 'Pass' AND x >= 80)                       AS final_third_passes,
               COUNT(*) FILTER (WHERE type = 'Pressure')                               AS pressures
        FROM events e
        WHERE period <= 4
        GROUP BY ALL
    """,
}


def connect(read_only: bool = False):
    import duckdb

    config.ensure_dirs()
    con = duckdb.connect(str(config.WAREHOUSE_PATH), read_only=read_only)
    return con


def register_views(con=None) -> None:
    """(Re)create DuckDB views over the Parquet files. Cheap: no data copied."""
    own = con is None
    con = con or connect()
    for t in (*TABLES, "matches"):
        d = _table_dir(t)
        if d.exists() and any(d.glob("*.parquet")):
            con.execute(
                f"CREATE OR REPLACE VIEW {t} AS SELECT * FROM "
                f"read_parquet('{d.as_posix()}/*.parquet', union_by_name = true)"
            )
    for name, sql in VIEW_SQL.items():
        con.execute(f"CREATE OR REPLACE VIEW {name} AS {sql}")
    if own:
        con.close()


def sql(query: str) -> pd.DataFrame:
    """Run SQL against the warehouse and return a DataFrame."""
    con = connect(read_only=False)
    try:
        register_views(con)
        return con.execute(query).df()
    finally:
        con.close()


# --------------------------------------------------------------------------- #
# Pandas loaders
# --------------------------------------------------------------------------- #
def _load(table: str, keys: Iterable[str] | None, columns: list[str] | None = None) -> pd.DataFrame:
    keys = list(keys) if keys is not None else built_keys()
    dfs = []
    for k in keys:
        p = _table_dir(table) / f"{k}.parquet"
        if not p.exists():
            raise FileNotFoundError(
                f"{table}/{k}.parquet not found. Run:  footlab build --competitions {k}"
            )
        if columns is not None:
            import pyarrow.parquet as pq
            avail = set(pq.read_schema(p).names)
            dfs.append(pd.read_parquet(p, columns=[c for c in columns if c in avail]))
        else:
            dfs.append(pd.read_parquet(p))
    if not dfs:
        return pd.DataFrame()
    return pd.concat(dfs, ignore_index=True)


def load_events(keys: Iterable[str] | None = None, columns: list[str] | None = None) -> pd.DataFrame:
    return _load("events", keys, columns)


def load_matches(keys: Iterable[str] | None = None) -> pd.DataFrame:
    return _load("matches", keys)


def load_minutes(keys: Iterable[str] | None = None) -> pd.DataFrame:
    return _load("minutes", keys)


def load_lineups(keys: Iterable[str] | None = None) -> pd.DataFrame:
    return _load("lineups", keys)


def load_frames_360(keys: Iterable[str] | None = None) -> pd.DataFrame:
    keys = [k for k in (keys or built_keys()) if config.COMPETITIONS[k].has_360]
    return _load("frames_360", keys)


def player_names(keys: Iterable[str] | None = None) -> pd.Series:
    """player_id -> short display name (nickname if StatsBomb has one)."""
    lu = load_lineups(keys)
    return lu.drop_duplicates("player_id").set_index("player_id")["display_name"]
