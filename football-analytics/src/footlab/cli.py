"""Command line entry point.

    footlab competitions                 list everything in StatsBomb open data
    footlab build --bundle starter       World Cup 2022 only (fast)
    footlab build --bundle core          the 7 competitions the lessons use
    footlab build --competitions pl1516 wc2022
    footlab metrica                      download Metrica sample tracking games
    footlab sql "SELECT ..."             query the DuckDB warehouse
    footlab progress                     your exercise scoreboard
"""
from __future__ import annotations

import argparse
import subprocess
import sys

from footlab import config


def _cmd_competitions(_):
    from footlab.data import statsbomb as sb

    df = sb.competitions()
    cols = ["competition_id", "season_id", "competition_name", "season_name",
            "competition_gender", "match_available_360"]
    import pandas as pd

    with pd.option_context("display.max_rows", 500, "display.width", 160):
        print(df[cols].to_string(index=False))
    print("\nPresets:", ", ".join(f"{k} ({c.label})" for k, c in config.COMPETITIONS.items()))


def _cmd_build(args):
    from footlab.data import warehouse

    keys = args.competitions or config.BUNDLES[args.bundle]
    warehouse.build(keys, workers=args.workers, force=args.force)
    print(f"\nWarehouse ready: {config.WAREHOUSE_PATH}")


def _cmd_metrica(_):
    from footlab.data import metrica

    for g in (1, 2):
        metrica.download_game(g)
    print("Metrica sample games 1 and 2 downloaded to", config.METRICA_RAW)


def _cmd_sql(args):
    import pandas as pd

    from footlab.data import warehouse

    with pd.option_context("display.max_rows", 200, "display.width", 200,
                           "display.max_columns", 30):
        print(warehouse.sql(args.query))


def _cmd_progress(args):
    from footlab.progress import scoreboard

    sys.exit(scoreboard(level=args.level))


def main(argv=None):
    p = argparse.ArgumentParser(prog="footlab", description=__doc__,
                                formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)

    sub.add_parser("competitions").set_defaults(fn=_cmd_competitions)

    b = sub.add_parser("build")
    b.add_argument("--bundle", default="starter", choices=sorted(config.BUNDLES))
    b.add_argument("--competitions", nargs="*", choices=sorted(config.COMPETITIONS))
    b.add_argument("--workers", type=int, default=4)
    b.add_argument("--force", action="store_true")
    b.set_defaults(fn=_cmd_build)

    sub.add_parser("metrica").set_defaults(fn=_cmd_metrica)

    s = sub.add_parser("sql")
    s.add_argument("query")
    s.set_defaults(fn=_cmd_sql)

    pr = sub.add_parser("progress")
    pr.add_argument("--level", type=int)
    pr.set_defaults(fn=_cmd_progress)

    args = p.parse_args(argv)
    args.fn(args)


if __name__ == "__main__":
    main()
