"""LLM-assisted scouting reports (Level 7).

Where AI genuinely helps an analyst: turning a wall of numbers into a first
draft a coach will actually read. Where it does not: inventing facts. So the
pattern is **grounded generation**:

    metrics + percentiles + similar players  (computed by footlab, verifiable)
        -> a strict brief: "use only these numbers, flag small samples"
        -> Claude writes the narrative
        -> the analyst edits and signs off

Usage::

    from footlab.llm.scout_report import build_brief, write_report
    brief = build_brief(table, player_id)
    print(brief)                    # inspect exactly what the model will see (no API call)
    print(write_report(brief))      # needs ANTHROPIC_API_KEY (or `ant auth login`)

Install the extra first:  ``uv pip install -e ".[llm]"``
"""
from __future__ import annotations

import json

import pandas as pd

from footlab.scouting import LABELS, ROLE_METRICS, percentiles, similar_players

MODEL = "claude-opus-5-5"

SYSTEM_PROMPT = """You are a senior football recruitment analyst writing for a head coach and \
sporting director. You receive a JSON brief with a player's per-90 metrics, percentile ranks \
versus players in the same position group, sample size, and statistically similar players.

Write a concise scouting report in Markdown with these sections:
1. Summary (2-3 sentences: player type and headline strengths)
2. Strengths (3 bullets, each citing a metric and its percentile)
3. Weaknesses / risks (2-3 bullets, each citing a metric and its percentile)
4. Stylistic comparables (use the similar players list; explain the similarity in footballing terms)
5. What to check on video (3 concrete things the data cannot tell us)
6. Confidence (state the minutes sample and what that means for reliability)

Rules: use only numbers present in the brief; never invent events, transfer fees, ages or \
injuries. Percentiles are relative to the position group in the brief's competitions only. \
If minutes are under 900, say explicitly that the sample is small and conclusions are tentative."""


def build_brief(table: pd.DataFrame, player_id: int, competitions: str = "",
                n_similar: int = 5) -> str:
    """Deterministic JSON brief for one player: everything the model may use."""
    row = table.loc[player_id]
    group = row["position_group"]
    metrics = ROLE_METRICS.get(group, ROLE_METRICS["CM"])
    pool = table[table["position_group"].eq(group)]
    pct = percentiles(pool, metrics).loc[player_id]
    sims = similar_players(table, player_id, metrics, n=n_similar)
    brief = {
        "player": row.get("name", str(player_id)),
        "team": row["team"],
        "position_group": group,
        "competitions": competitions,
        "minutes": round(float(row["minutes"])),
        "comparison_pool_size": int(len(pool)),
        "metrics_per90": {LABELS.get(m, m): {"value": round(float(row[m]), 2),
                                             "percentile": round(float(pct[m]))} for m in metrics},
        "similar_players": [{"name": r.get("name", str(i)), "team": r["team"],
                             "similarity": round(float(r["similarity"]), 3)} for i, r in sims.iterrows()],
    }
    return json.dumps(brief, indent=2, ensure_ascii=False)


def write_report(brief: str, effort: str = "high") -> str:
    """Send the brief to Claude and return the Markdown report.

    Server-side refusal fallbacks are enabled (``fallbacks="default"``): if the
    model declines, the API retries on a fallback model within the same call.
    """
    import anthropic

    client = anthropic.Anthropic()
    response = client.beta.messages.create(
        model=MODEL,
        max_tokens=16000,
        betas=["server-side-fallback-2026-07-01"],
        fallbacks="default",
        thinking={"type": "adaptive"},
        output_config={"effort": effort},
        system=SYSTEM_PROMPT,
        messages=[{"role": "user", "content": f"Scouting brief:\n```json\n{brief}\n```"}],
    )
    if response.stop_reason == "refusal":
        category = response.stop_details.category if response.stop_details else None
        raise RuntimeError(f"Model declined the request (category: {category})")
    return "".join(b.text for b in response.content if b.type == "text")
