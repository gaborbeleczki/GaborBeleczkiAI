"""Convert lessons/*.py (jupytext percent format) into executed notebooks/*.ipynb.

    python scripts/build_notebooks.py            # all lessons
    python scripts/build_notebooks.py L1 L4      # selected
"""
from __future__ import annotations

import sys
import time
from pathlib import Path

import jupytext
from nbclient import NotebookClient

ROOT = Path(__file__).resolve().parents[1]


def build(path: Path) -> None:
    t0 = time.time()
    nb = jupytext.read(path)
    nb.metadata["kernelspec"] = {"display_name": "Python 3", "language": "python", "name": "python3"}
    NotebookClient(nb, timeout=1800, kernel_name="python3",
                   resources={"metadata": {"path": str(ROOT)}}).execute()
    out = ROOT / "notebooks" / (path.stem + ".ipynb")
    out.parent.mkdir(exist_ok=True)
    jupytext.write(nb, out)
    print(f"{path.name} -> {out.relative_to(ROOT)}  ({time.time() - t0:.0f}s)")


if __name__ == "__main__":
    wanted = sys.argv[1:]
    for p in sorted((ROOT / "lessons").glob("L*.py")):
        if not wanted or any(p.name.startswith(w) for w in wanted):
            build(p)
