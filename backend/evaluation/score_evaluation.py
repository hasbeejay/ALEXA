#!/usr/bin/env python3
"""Summarise a labelled ALEXA evaluation CSV.

Usage:
    python evaluation/score_evaluation.py evaluation/results.csv
"""

from __future__ import annotations

import argparse
import csv
from collections import Counter, defaultdict
from pathlib import Path

VALID_LABELS = {"correct", "partial", "hallucinated"}


def truthy(value: str | None) -> bool:
    return (value or "").strip().lower() in {"1", "true", "yes", "y"}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv_path", nargs="?", default="results.csv")
    args = parser.parse_args()

    path = Path(args.csv_path)
    with path.open(encoding="utf-8") as handle:
        rows = list(csv.DictReader(handle))
    if not rows:
        print("No rows found.")
        return 1

    by_strategy: dict[str, list[dict[str, str]]] = defaultdict(list)
    for row in rows:
        by_strategy[row.get("strategy") or "default"].append(row)

    print("# ALEXA RAG evaluation summary\n")
    print(f"Source: `{path}` · {len(rows)} rows\n")
    print("| Strategy | Rows | Labeled | Correct | Partial | Hallucinated | Refusal accuracy | Retrieval hit |")
    print("| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |")

    grand: Counter[str] = Counter()
    for strategy in sorted(by_strategy):
        group = by_strategy[strategy]
        labels = Counter(
            (row.get("label") or "").strip().lower()
            for row in group
            if (row.get("label") or "").strip().lower() in VALID_LABELS
        )
        labeled = sum(labels.values())
        grand.update(labels)

        refusal_rows = [row for row in group if not truthy(row.get("answerable"))]
        refusal_ok = 0
        for row in refusal_rows:
            label = (row.get("label") or "").strip().lower()
            if label:
                refusal_ok += label == "correct"
            else:
                refusal_ok += (row.get("auto_verdict") or "") == "abstained"
        refusal_rate = f"{refusal_ok}/{len(refusal_rows)}" if refusal_rows else "—"

        hit_rows = [row for row in group if (row.get("retrieval_hit") or "") in {"yes", "no"}]
        hits = sum(1 for row in hit_rows if row["retrieval_hit"] == "yes")
        hit_rate = f"{hits}/{len(hit_rows)}" if hit_rows else "—"

        print(
            f"| {strategy} | {len(group)} | {labeled} | {labels['correct']} | "
            f"{labels['partial']} | {labels['hallucinated']} | {refusal_rate} | {hit_rate} |"
        )

    total_labeled = sum(grand.values())
    print()
    if total_labeled:
        print(
            f"Across all labeled rows: **{grand['correct']} correct**, "
            f"**{grand['partial']} partially correct**, "
            f"**{grand['hallucinated']} hallucinated** "
            f"(n={total_labeled})."
        )
        if grand["hallucinated"]:
            print(
                "\nHallucinated answers must be investigated: confirm the source passage, "
                "the prompt grounding rules and the retrieval threshold before reporting."
            )
    else:
        print(
            "No `label` values found. Open the CSV, add `correct` / `partial` / "
            "`hallucinated` to the `label` column, then run this script again."
        )

    unlabeled = sum(1 for row in rows if not (row.get("label") or "").strip())
    errors = sum(1 for row in rows if (row.get("error") or "").strip())
    if unlabeled:
        print(f"\n{unlabeled} row(s) still have no label.")
    if errors:
        print(f"{errors} row(s) recorded a transport or provider error.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
