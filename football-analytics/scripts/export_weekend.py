"""Export the latest Premier League round for Matchday Lab (Level 8, the Matchweek reel, Playbook).

Source: football-data.co.uk's free season CSV (results, shots, cards, match xG, bookmaker odds).
StatsBomb open data has no current season, so this is the weekly source.

    python scripts/export_weekend.py                 # download the current season and export
    python scripts/export_weekend.py --csv E0.csv    # use a file you already downloaded

Writes web/data/pl.json. Credit "Data: football-data.co.uk" wherever it is shown.
"""
from __future__ import annotations

import argparse
import csv
import io
import json
import urllib.request
from datetime import date, datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "data" / "raw" / "football-data"
OUT = ROOT / "web" / "data" / "pl.json"
URL = "https://www.football-data.co.uk/mmz4281/{code}/E0.csv"

COLS = ["date", "time", "home", "away", "hg", "ag", "hhg", "hag", "hxg", "axg", "hs", "as", "hst", "ast",
        "hc", "ac", "hy", "ay", "hr", "ar", "ref", "oh", "od", "oa"]


def season_code(today: date) -> tuple[str, str]:
    start = today.year if today.month >= 7 else today.year - 1
    return f"{start % 100:02d}{(start + 1) % 100:02d}", f"{start}/{(start + 1) % 100:02d}"


def load_csv(path: Path | None, code: str, refresh: bool) -> str:
    if path:
        return path.read_text(encoding="utf-8-sig")
    CACHE.mkdir(parents=True, exist_ok=True)
    cached = CACHE / f"E0_{code}.csv"
    if refresh or not cached.exists():
        req = urllib.request.Request(URL.format(code=code), headers={"User-Agent": "footlab-learning-project/0.1"})
        with urllib.request.urlopen(req, timeout=60) as r:  # follows the www -> bare-domain redirect
            cached.write_bytes(r.read())
    return cached.read_text(encoding="utf-8-sig")


def num(v: str, kind=float):
    try:
        return kind(v)
    except (TypeError, ValueError):
        return None


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--csv", type=Path)
    ap.add_argument("--refresh", action="store_true", help="download again even if cached")
    ap.add_argument("--today", help="YYYY-MM-DD, for reproducing an export")
    a = ap.parse_args()
    today = date.fromisoformat(a.today) if a.today else date.today()
    code, label = season_code(today)
    rows = list(csv.DictReader(io.StringIO(load_csv(a.csv, code, a.refresh))))
    rows = [r for r in rows if r.get("HomeTeam") and r.get("FTHG") not in (None, "")]
    for r in rows:
        r["_d"] = datetime.strptime(r["Date"], "%d/%m/%Y").date()
    rows.sort(key=lambda r: (r["_d"], r.get("Time", "")))

    # the round = matches within four days of the latest match date (Fri-Mon)
    last = max(r["_d"] for r in rows)
    week = [i for i, r in enumerate(rows) if r["_d"] > last - timedelta(days=4)]
    played: dict[str, int] = {}
    for r in rows:
        for t in (r["HomeTeam"], r["AwayTeam"]):
            played[t] = played.get(t, 0) + 1

    def odds(r, side):  # closing market average, else pre-match average
        return num(r.get(f"AvgC{side}")) or num(r.get(f"Avg{side}"))

    out_rows = []
    for r in rows:
        out_rows.append([
            r["_d"].isoformat(), r.get("Time", ""), r["HomeTeam"], r["AwayTeam"],
            num(r["FTHG"], int), num(r["FTAG"], int), num(r.get("HTHG"), int), num(r.get("HTAG"), int),
            num(r.get("HxG")), num(r.get("AxG")),
            num(r.get("HS"), int), num(r.get("AS"), int), num(r.get("HST"), int), num(r.get("AST"), int),
            num(r.get("HC"), int), num(r.get("AC"), int), num(r.get("HY"), int), num(r.get("AY"), int),
            num(r.get("HR"), int), num(r.get("AR"), int), r.get("Referee", ""),
            odds(r, "H"), odds(r, "D"), odds(r, "A"),
        ])
    payload = {
        "season": label, "round": max(played.values()), "teams": len(played),
        "window": [rows[week[0]]["_d"].isoformat(), rows[week[-1]]["_d"].isoformat()],
        "exported": today.isoformat(),
        "source": "football-data.co.uk: results, shots, cards, match xG and closing market-average odds",
        "cols": COLS, "matches": out_rows, "week": week,
    }
    OUT.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")))
    print(f"pl.json: {label} round {payload['round']}, {len(week)} matches {payload['window'][0]} to {payload['window'][1]}, "
          f"{len(out_rows)} season matches, {OUT.stat().st_size / 1024:.0f} KB")


if __name__ == "__main__":
    main()
