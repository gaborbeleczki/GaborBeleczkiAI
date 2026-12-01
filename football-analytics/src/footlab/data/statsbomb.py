"""StatsBomb open data: download, cache and flatten into tidy pandas tables.

Design choices worth understanding (they are the same ones pro data teams make):

* **Cache raw, derive everything else.** Raw JSON is saved under
  ``data/raw/statsbomb`` in exactly the layout of the statsbomb/open-data repo, so
  any other tool (statsbombpy, socceraction, kloppy) can read the same files.
* **One row per event, flat columns.** Nested ``{"id", "name"}`` objects become
  a ``name`` column (plus ``*_id`` for teams/players). Type-specific payloads are
  prefixed: ``pass_length``, ``shot_statsbomb_xg``, ``duel_type`` ...
* **Unified columns** for the questions you ask most often: ``x, y, end_x,
  end_y, outcome``. A pass without an outcome is a *completed* pass in
  StatsBomb's convention, so we make that explicit.
"""
from __future__ import annotations

import json
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Iterable

import numpy as np
import pandas as pd
import requests

from footlab import config

_SESSION = requests.Session()

# Event payload objects that carry type-specific detail.
_SUBTYPE_KEYS = {
    "pass", "carry", "shot", "dribble", "duel", "goalkeeper", "interception",
    "clearance", "ball_receipt", "ball_recovery", "foul_committed", "foul_won",
    "substitution", "50_50", "bad_behaviour", "block", "miscontrol",
    "player_off", "injury_stoppage", "half_start", "half_end",
}
_ID_KEYS = {"team", "player", "possession_team", "type", "position", "play_pattern"}
_FLAG_COLUMNS = [
    "under_pressure", "counterpress", "off_camera", "out",
    "pass_cross", "pass_switch", "pass_cut_back", "pass_shot_assist", "pass_goal_assist",
    "pass_through_ball", "pass_aerial_won", "pass_deflected",
    "shot_first_time", "shot_one_on_one", "shot_open_goal", "shot_aerial_won",
    "shot_follows_dribble", "shot_deflected", "shot_redirect",
    "dribble_nutmeg", "dribble_overrun",
]


# --------------------------------------------------------------------------- #
# Download + cache
# --------------------------------------------------------------------------- #
def fetch_json(rel_path: str, *, refresh: bool = False, retries: int = 4):
    """Return parsed JSON for ``rel_path`` (relative to open-data ``data/``).

    Downloads once, then serves from the local cache. Returns ``None`` if the
    file does not exist upstream (e.g. 360 data for an older match).
    """
    path = config.STATSBOMB_RAW / rel_path
    if path.exists() and not refresh:
        with open(path, "rb") as f:
            return json.load(f)
    path.parent.mkdir(parents=True, exist_ok=True)
    url = f"{config.STATSBOMB_BASE_URL}/{rel_path}"
    for attempt in range(retries):
        try:
            r = _SESSION.get(url, timeout=60)
            if r.status_code == 404:
                return None
            r.raise_for_status()
            tmp = path.with_suffix(".part")
            tmp.write_bytes(r.content)
            tmp.replace(path)
            return r.json()
        except (requests.RequestException, ValueError):
            if attempt == retries - 1:
                raise
            time.sleep(2 ** attempt)
    return None


def download_matches(match_ids: Iterable[int], *, with_360: bool = True, workers: int = 16,
                     progress: bool = True) -> None:
    """Fetch events, lineups (and 360 frames) for many matches in parallel."""
    paths = []
    for mid in match_ids:
        paths += [f"events/{mid}.json", f"lineups/{mid}.json"]
        if with_360:
            paths.append(f"three-sixty/{mid}.json")
    todo = [p for p in paths if not (config.STATSBOMB_RAW / p).exists()]
    if not todo:
        return
    bar = None
    if progress:
        from tqdm.auto import tqdm
        bar = tqdm(total=len(todo), desc="StatsBomb files", unit="file")
    with ThreadPoolExecutor(max_workers=workers) as pool:
        futures = [pool.submit(fetch_json, p) for p in todo]
        for fut in as_completed(futures):
            fut.result()
            if bar:
                bar.update()
    if bar:
        bar.close()


# --------------------------------------------------------------------------- #
# Competitions and matches
# --------------------------------------------------------------------------- #
def competitions() -> pd.DataFrame:
    df = pd.DataFrame(fetch_json("competitions.json"))
    return df.sort_values(["competition_name", "season_name"]).reset_index(drop=True)


def matches(competition_id: int, season_id: int) -> pd.DataFrame:
    raw = fetch_json(f"matches/{competition_id}/{season_id}.json") or []
    rows = []
    for m in raw:
        rows.append({
            "match_id": m["match_id"],
            "match_date": pd.to_datetime(m["match_date"]),
            "kick_off": m.get("kick_off"),
            "competition_id": m["competition"]["competition_id"],
            "competition": m["competition"]["competition_name"],
            "season_id": m["season"]["season_id"],
            "season": m["season"]["season_name"],
            "stage": (m.get("competition_stage") or {}).get("name"),
            "match_week": m.get("match_week"),
            "home_team_id": m["home_team"]["home_team_id"],
            "home_team": m["home_team"]["home_team_name"],
            "away_team_id": m["away_team"]["away_team_id"],
            "away_team": m["away_team"]["away_team_name"],
            "home_score": m["home_score"],
            "away_score": m["away_score"],
            "stadium": (m.get("stadium") or {}).get("name"),
            "referee": (m.get("referee") or {}).get("name"),
            "has_360": m.get("match_status_360") == "available",
        })
    return pd.DataFrame(rows).sort_values(["match_date", "match_id"]).reset_index(drop=True)


def competition_matches(key: str) -> pd.DataFrame:
    """Matches for a preset key from :data:`footlab.config.COMPETITIONS`."""
    c = config.COMPETITIONS[key]
    df = matches(c.competition_id, c.season_id)
    df.insert(0, "competition_key", key)
    return df


# --------------------------------------------------------------------------- #
# Events
# --------------------------------------------------------------------------- #
def _flatten_event(e: dict) -> dict:
    rec: dict = {}
    for k, v in e.items():
        if k == "location":
            rec["x"], rec["y"] = v[0], v[1]
        elif k == "tactics":
            rec["tactics_formation"] = v.get("formation")
            rec["tactics_lineup"] = json.dumps(
                [{"player_id": p["player"]["id"], "player": p["player"]["name"],
                  "position": p["position"]["name"], "jersey_number": p.get("jersey_number")}
                 for p in v.get("lineup", [])]
            )
        elif k == "related_events":
            rec["related_events"] = json.dumps(v)
        elif k in _ID_KEYS and isinstance(v, dict):
            rec[k] = v.get("name")
            if k in ("team", "player", "possession_team"):
                rec[f"{k}_id"] = v.get("id")
        elif k in _SUBTYPE_KEYS and isinstance(v, dict):
            prefix = k.replace("50_50", "fifty_fifty")
            for k2, v2 in v.items():
                col = f"{prefix}_{k2}"
                if k2 == "end_location":
                    rec[f"{prefix}_end_x"] = v2[0]
                    rec[f"{prefix}_end_y"] = v2[1]
                    if len(v2) > 2:
                        rec[f"{prefix}_end_z"] = v2[2]
                elif k2 == "freeze_frame":
                    rec[col] = json.dumps(
                        [{"x": p["location"][0], "y": p["location"][1], "teammate": p["teammate"],
                          "keeper": (p.get("position") or {}).get("name") == "Goalkeeper",
                          "player_id": (p.get("player") or {}).get("id")} for p in v2]
                    )
                elif isinstance(v2, dict):
                    rec[col] = v2.get("name")
                    if k2 in ("recipient", "replacement"):
                        rec[f"{col}_id"] = v2.get("id")
                else:
                    rec[col] = v2
        else:
            rec[k] = v
    return rec


def flatten_events(raw: list[dict], match_id: int) -> pd.DataFrame:
    """Turn a raw StatsBomb event list into one tidy DataFrame."""
    df = pd.DataFrame([_flatten_event(e) for e in raw])
    df.insert(0, "match_id", match_id)

    for col in _FLAG_COLUMNS:
        if col not in df:
            df[col] = False
        df[col] = df[col].astype("boolean").fillna(False).astype(bool)

    # Unified end location (pass / carry / shot / goalkeeper all have one).
    for axis in ("x", "y"):
        df[f"end_{axis}"] = np.nan
        for prefix in ("pass", "carry", "shot", "goalkeeper"):
            col = f"{prefix}_end_{axis}"
            if col in df:
                df[f"end_{axis}"] = df[f"end_{axis}"].fillna(df[col])

    # Unified outcome. Passes without an outcome are complete by convention.
    outcome_cols = [c for c in df.columns if c.endswith("_outcome")]
    df["outcome"] = df[outcome_cols].bfill(axis=1).iloc[:, 0] if outcome_cols else np.nan
    is_pass = df["type"].eq("Pass")
    if "pass_outcome" in df:
        df.loc[is_pass & df["pass_outcome"].isna(), "outcome"] = "Complete"
    else:
        df.loc[is_pass, "outcome"] = "Complete"

    # Clock helpers. ``minute`` is the running game clock (2nd half starts at 45).
    df["game_time"] = df["minute"] + df["second"] / 60.0
    ts = pd.to_timedelta(df["timestamp"])
    df["period_seconds"] = ts.dt.total_seconds()

    for col in ("x", "y"):
        if col not in df:
            df[col] = np.nan
    return df


def events(match_id: int) -> pd.DataFrame:
    """Tidy events for one match (downloads on first use)."""
    raw = fetch_json(f"events/{match_id}.json")
    if raw is None:
        raise FileNotFoundError(f"No StatsBomb events for match {match_id}")
    return flatten_events(raw, match_id)


def frames_360(match_id: int) -> pd.DataFrame:
    """360 freeze frames in long format: one row per visible player per event.

    Columns: ``event_id, teammate, actor, keeper, x, y`` (from the acting team's
    point of view, same as the event). Empty frame if the match has no 360 data.
    """
    raw = fetch_json(f"three-sixty/{match_id}.json")
    cols = ["match_id", "event_id", "teammate", "actor", "keeper", "x", "y"]
    if not raw:
        return pd.DataFrame(columns=cols)
    rows = [
        (match_id, fr["event_uuid"], p["teammate"], p["actor"], p["keeper"],
         p["location"][0], p["location"][1])
        for fr in raw for p in fr["freeze_frame"]
    ]
    return pd.DataFrame(rows, columns=cols)


def visible_areas_360(match_id: int) -> pd.DataFrame:
    raw = fetch_json(f"three-sixty/{match_id}.json") or []
    return pd.DataFrame(
        [{"match_id": match_id, "event_id": fr["event_uuid"],
          "visible_area": json.dumps(fr.get("visible_area", []))} for fr in raw]
    )


# --------------------------------------------------------------------------- #
# Lineups and minutes
# --------------------------------------------------------------------------- #
def lineups(match_id: int) -> pd.DataFrame:
    raw = fetch_json(f"lineups/{match_id}.json") or []
    rows = []
    for team in raw:
        for p in team["lineup"]:
            positions = p.get("positions") or []
            rows.append({
                "match_id": match_id,
                "team_id": team["team_id"],
                "team": team["team_name"],
                "player_id": p["player_id"],
                "player": p["player_name"],
                "display_name": p.get("player_nickname") or p["player_name"],
                "jersey_number": p.get("jersey_number"),
                "country": (p.get("country") or {}).get("name"),
                "primary_position": positions[0]["position"] if positions else None,
                "started": bool(positions) and positions[0].get("start_reason") == "Starting XI",
            })
    return pd.DataFrame(rows)


def player_minutes(ev: pd.DataFrame) -> pd.DataFrame:
    """Minutes played per player in one match, derived from the event stream.

    on  = 0 for starters, substitution time for replacements
    off = substitution / red card time, otherwise end of play (excl. shootout)
    """
    play = ev[ev["period"] <= 4]
    match_end = float(play["game_time"].max())
    on: dict[int, float] = {}
    off: dict[int, float] = {}
    info: dict[int, tuple] = {}

    for _, row in ev[ev["type"].eq("Starting XI")].iterrows():
        for p in json.loads(row["tactics_lineup"]):
            on[p["player_id"]] = 0.0
            info[p["player_id"]] = (p["player"], row["team"], row["team_id"], p["position"])

    subs = ev[ev["type"].eq("Substitution")]
    for _, row in subs.iterrows():
        t = float(row["game_time"])
        off[int(row["player_id"])] = t
        rid = row.get("substitution_replacement_id")
        if pd.notna(rid):
            on[int(rid)] = t
            info[int(rid)] = (row["substitution_replacement"], row["team"], row["team_id"], None)

    card_cols = [c for c in ("foul_committed_card", "bad_behaviour_card") if c in ev]
    for c in card_cols:
        sent = ev[ev[c].isin(["Red Card", "Second Yellow"]) & ev["player_id"].notna()]
        for _, row in sent.iterrows():
            pid = int(row["player_id"])
            off[pid] = min(off.get(pid, match_end), float(row["game_time"]))

    rows = []
    for pid, t_on in on.items():
        name, team, team_id, pos = info[pid]
        t_off = off.get(pid, match_end)
        rows.append({"match_id": ev["match_id"].iat[0], "player_id": pid, "player": name,
                     "team": team, "team_id": team_id, "start_position": pos,
                     "minute_on": t_on, "minute_off": t_off,
                     "minutes": max(0.0, t_off - t_on)})
    return pd.DataFrame(rows)


def team_names(ev: pd.DataFrame) -> list[str]:
    return list(dict.fromkeys(ev.loc[ev["type"].eq("Starting XI"), "team"]))
