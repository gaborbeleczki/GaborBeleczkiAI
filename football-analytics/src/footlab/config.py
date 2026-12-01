"""Paths, competition presets and bundles.

Everything downloaded or derived lives under ``data/`` (git-ignored). Override the
location with the ``FOOTLAB_DATA`` environment variable, e.g. to share one cache
between several checkouts.
"""
from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = Path(os.environ.get("FOOTLAB_DATA", PROJECT_ROOT / "data"))
RAW_DIR = DATA_DIR / "raw"
STATSBOMB_RAW = RAW_DIR / "statsbomb"          # mirrors statsbomb/open-data/data/
METRICA_RAW = RAW_DIR / "metrica"
PROCESSED_DIR = DATA_DIR / "processed"
WAREHOUSE_PATH = DATA_DIR / "warehouse.duckdb"
FIGURES_DIR = PROJECT_ROOT / "reports" / "figures"

STATSBOMB_BASE_URL = "https://raw.githubusercontent.com/statsbomb/open-data/master/data"
METRICA_BASE_URL = "https://raw.githubusercontent.com/metrica-sports/sample-data/master/data"


@dataclass(frozen=True)
class Competition:
    key: str
    competition_id: int
    season_id: int
    label: str
    has_360: bool


COMPETITIONS: dict[str, Competition] = {
    c.key: c
    for c in [
        Competition("wc2022", 43, 106, "FIFA World Cup 2022", True),
        Competition("euro2024", 55, 282, "UEFA Euro 2024", True),
        Competition("euro2020", 55, 43, "UEFA Euro 2020", True),
        Competition("afcon2023", 1267, 107, "Africa Cup of Nations 2023", False),
        Competition("copa2024", 223, 282, "Copa América 2024", False),
        Competition("leverkusen2324", 9, 281, "Bundesliga 2023/24 (Leverkusen matches)", True),
        Competition("pl1516", 2, 27, "Premier League 2015/16 (full season)", False),
        Competition("wwc2023", 72, 107, "FIFA Women's World Cup 2023", True),
        Competition("weuro2025", 53, 315, "UEFA Women's Euro 2025", True),
    ]
}

BUNDLES: dict[str, list[str]] = {
    # ~64 matches, ~250 MB raw. Enough for Levels 1-2.
    "starter": ["wc2022"],
    # ~660 matches, ~5 GB raw. Everything the lessons and showcase models use.
    "core": ["wc2022", "euro2024", "euro2020", "afcon2023", "copa2024", "leverkusen2324", "pl1516"],
    # Women's tournaments: same schema, great for a transfer/generalisation study.
    "women": ["wwc2023", "weuro2025"],
}
BUNDLES["all"] = BUNDLES["core"] + BUNDLES["women"]

# Showcase World Cup 2022 final: Argentina 3-3 France (Argentina won on penalties).
WC2022_FINAL_ID = 3869685


def ensure_dirs() -> None:
    for d in (STATSBOMB_RAW, METRICA_RAW, PROCESSED_DIR, FIGURES_DIR):
        d.mkdir(parents=True, exist_ok=True)
