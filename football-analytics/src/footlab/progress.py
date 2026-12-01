"""Exercise scoreboard: ``footlab progress [--level N]``.

Runs the checks in tests/exercises against your workbook (exercises/levelN.py)
and prints how far you've got. Unimplemented functions count as TODO, not failures.
"""
from __future__ import annotations

import re
from collections import defaultdict

from footlab import config

LEVEL_NAMES = {
    1: "Event data fundamentals",
    2: "Team & player metrics",
    3: "Warehouse, SQL & scouting",
    4: "Expected goals",
    5: "Valuing actions (xT, VAEP)",
    6: "Tracking data",
}


class _Collector:
    def __init__(self):
        self.results: dict[int, list[tuple[str, str, str]]] = defaultdict(list)

    def pytest_runtest_logreport(self, report):
        m = re.search(r"test_level(\d)\.py::(\w+)", report.nodeid)
        if not m:
            return
        lvl, name = int(m.group(1)), m.group(2).removeprefix("test_")
        if report.when == "call" or (report.when == "setup" and report.outcome != "passed"):
            reason = ""
            if report.skipped and isinstance(report.longrepr, tuple):
                reason = report.longrepr[2]
            self.results[lvl].append((name, report.outcome, reason))


def scoreboard(level: int | None = None, solutions: bool = False) -> int:
    import pytest

    target = config.PROJECT_ROOT / "tests" / "exercises"
    target = target / f"test_level{level}.py" if level else target
    args = [str(target), "-q", "-p", "no:cacheprovider", "--no-header", "-rN", "--tb=line"]
    if solutions:
        args.append("--solutions")
    col = _Collector()
    pytest.main(args, plugins=[col])

    print("\n  Football Analytics Lab · exercise scoreboard\n")
    total_pass = total = 0
    for lvl in sorted(col.results):
        rows = col.results[lvl]
        passed = sum(o == "passed" for _, o, _ in rows)
        todo = sum(o == "skipped" and "TODO" in r for _, o, r in rows)
        nodata = sum(o == "skipped" and "needs data" in r for _, o, r in rows)
        failed = sum(o == "failed" for _, o, _ in rows)
        n = len(rows)
        total_pass += passed
        total += n
        bar = "█" * passed + "░" * (n - passed)
        print(f"  Level {lvl} · {LEVEL_NAMES.get(lvl, ''):<28} {bar}  {passed}/{n}"
              + (f"   {failed} failing" if failed else "")
              + (f"   {todo} todo" if todo else "")
              + (f"   {nodata} need data" if nodata else ""))
        for name, outcome, reason in rows:
            if outcome == "failed":
                print(f"      ✗ {name}: check failed, read the assertion message above")
            elif outcome == "skipped" and "needs data" in reason:
                print(f"      · {name}: {reason.split('needs data: ')[-1]}")
    print(f"\n  Total: {total_pass}/{total} checks passing")
    if total and total_pass == total:
        print("  All green. Time for the mini-project in docs/02-learning-path.md 🏆")
    return 0
