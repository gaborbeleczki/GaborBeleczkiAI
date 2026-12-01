"""Shared fixtures.

Exercise checks import ``exercises.levelN`` (your workbook) by default.
``pytest --solutions`` (or FOOTLAB_SOLUTIONS=1) checks ``solutions.levelN`` instead.
A function still raising NotImplementedError is reported as a skipped "TODO", not a failure.
"""
from __future__ import annotations

import importlib
import os
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))


def pytest_addoption(parser):
    parser.addoption("--solutions", action="store_true", help="check reference solutions instead of exercises")


@pytest.fixture(scope="session")
def use_solutions(request) -> bool:
    return request.config.getoption("--solutions") or os.environ.get("FOOTLAB_SOLUTIONS") == "1"


@pytest.fixture(scope="session")
def level(use_solutions):
    pkg = "solutions" if use_solutions else "exercises"
    return lambda n: importlib.import_module(f"{pkg}.level{n}")


def todo(fn, *args, **kwargs):
    """Call a workbook function; an unimplemented one becomes a TODO skip."""
    try:
        return fn(*args, **kwargs)
    except NotImplementedError:
        pytest.skip(f"TODO: implement {fn.__name__}")


@pytest.fixture(scope="session")
def final_events():
    from footlab import config
    from footlab.data import statsbomb as sb

    try:
        return sb.events(config.WC2022_FINAL_ID)
    except Exception as e:  # no network and no cache
        pytest.skip(f"needs data: World Cup final events unavailable ({e})")


@pytest.fixture(scope="session")
def warehouse_wc2022():
    from footlab.data import warehouse as wh

    if "wc2022" not in wh.built_keys():
        pytest.skip("needs data: run `footlab build --bundle starter`")
    return wh
