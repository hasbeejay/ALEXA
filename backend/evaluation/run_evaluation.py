#!/usr/bin/env python3
"""Run the 40-question RAG evaluation against a running ALEXA backend.

The script only *collects* answers and retrieval evidence. Correctness labels
are added by a human (or an agreed judge) afterwards — see score_evaluation.py.
No Air University facts are invented here.
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
import time
from pathlib import Path
from typing import Any

import httpx

STRATEGIES = ["zero_shot", "few_shot", "instruction"]

REFUSAL_MARKERS = [
    "cannot verify",
    "can't verify",
    "unable to verify",
    "not enough information",
    "do not have enough",
    "don't have enough",
    "cannot answer",
    "can't answer",
    "no official document",
    "not in the available",
    "couldn't find",
    "could not find",
    "معلومات موجود نہیں",
    "تصدیق نہیں",
]


def read_questions(path: Path, limit: int | None) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    with path.open(encoding="utf-8") as handle:
        for line_number, line in enumerate(handle, start=1):
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            try:
                row = json.loads(line)
            except ValueError as exc:
                raise SystemExit(f"{path}:{line_number}: invalid JSON — {exc}") from exc
            row.setdefault("id", f"q{len(rows) + 1:02d}")
            row.setdefault("question", "")
            row.setdefault("answerable", None)
            row.setdefault("reference", "")
            row.setdefault("expected_document", "")
            if not row["question"]:
                raise SystemExit(f"{path}:{line_number}: missing question")
            rows.append(row)
            if limit and len(rows) >= limit:
                break
    return rows


def stream_answer(
    client: httpx.Client,
    base_url: str,
    question: str,
    strategy: str,
    language: str,
    category: str | None,
) -> tuple[str, list[dict[str, Any]], str | None, str | None]:
    """Return (answer, sources, conversation_id, error)."""
    payload: dict[str, Any] = {
        "message": question,
        "prompt_strategy": strategy,
        "answer_language": language,
    }
    if category:
        payload["category"] = category

    answer_parts: list[str] = []
    sources: list[dict[str, Any]] = []
    conversation_id: str | None = None
    error: str | None = None
    event_name: str | None = None

    with client.stream("POST", f"{base_url}/api/chat", json=payload, timeout=180) as response:
        if response.status_code >= 400:
            detail = response.read().decode("utf-8", "replace")
            return "", [], None, f"HTTP {response.status_code}: {detail[:300]}"
        for line in response.iter_lines():
            if line.startswith("event:"):
                event_name = line.split(":", 1)[1].strip()
                continue
            if not line.startswith("data:"):
                continue
            raw = line.split(":", 1)[1].strip()
            try:
                data = json.loads(raw)
            except ValueError:
                continue
            if event_name == "meta":
                conversation_id = (data.get("conversation") or {}).get("id")
                sources = data.get("sources") or []
            elif event_name == "delta":
                answer_parts.append(data.get("text") or "")
            elif event_name == "error":
                error = data.get("message") or "stream error"
    return "".join(answer_parts).strip(), sources, conversation_id, error


def auto_verdict(answer: str, sources: list[dict[str, Any]]) -> str:
    text = answer.lower()
    if any(marker in text for marker in REFUSAL_MARKERS):
        return "abstained"
    if not sources:
        return "no_sources"
    return "answered"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", default="http://127.0.0.1:8000")
    parser.add_argument(
        "--questions",
        default=str(Path(__file__).with_name("questions.template.jsonl")),
    )
    parser.add_argument("--out", default=str(Path(__file__).with_name("results.csv")))
    parser.add_argument(
        "--strategies",
        default="all",
        help="all, or a comma-separated list of zero_shot,few_shot,instruction",
    )
    parser.add_argument("--language", default="auto", choices=["auto", "english", "urdu"])
    parser.add_argument("--category", default=None)
    parser.add_argument("--username", default=None)
    parser.add_argument("--password", default=None)
    parser.add_argument("--limit", type=int, default=None)
    args = parser.parse_args()

    base_url = args.base_url.rstrip("/")
    questions = read_questions(Path(args.questions), args.limit)
    if not questions:
        print("No questions found.", file=sys.stderr)
        return 1

    strategies = STRATEGIES if args.strategies == "all" else [s.strip() for s in args.strategies.split(",")]
    for strategy in strategies:
        if strategy not in STRATEGIES:
            print(f"Unknown strategy: {strategy}", file=sys.stderr)
            return 1

    rows: list[dict[str, Any]] = []
    with httpx.Client(follow_redirects=True) as client:
        if args.username:
            response = client.post(
                f"{base_url}/api/auth/login",
                json={"username": args.username, "password": args.password or ""},
            )
            if response.status_code != 200:
                print(f"Login failed: {response.status_code} {response.text[:200]}", file=sys.stderr)
                return 1
            print(f"Signed in as {args.username}.")

        total = len(questions) * len(strategies)
        completed = 0
        for strategy in strategies:
            print(f"\n=== {strategy} ===")
            for question in questions:
                completed += 1
                started = time.perf_counter()
                answer, sources, conversation_id, error = stream_answer(
                    client,
                    base_url,
                    question["question"],
                    strategy,
                    args.language,
                    args.category,
                )
                latency = round(time.perf_counter() - started, 2)
                titles = [source.get("document_title") or "" for source in sources]
                pages = [source.get("page_number") for source in sources]
                urls = [source.get("source_url") or "" for source in sources]
                expected = (question.get("expected_document") or "").strip().lower()
                hit = ""
                if expected:
                    hit = "yes" if any(expected in title.lower() for title in titles) else "no"

                rows.append(
                    {
                        "strategy": strategy,
                        "id": question["id"],
                        "question": question["question"],
                        "answerable": question.get("answerable"),
                        "reference": question.get("reference", ""),
                        "label": "",
                        "auto_verdict": auto_verdict(answer, sources),
                        "retrieval_hit": hit,
                        "answer": answer,
                        "source_titles": " | ".join(titles),
                        "source_pages": " | ".join("" if page is None else str(page) for page in pages),
                        "source_urls": " | ".join(urls),
                        "conversation_id": conversation_id or "",
                        "latency_s": latency,
                        "error": error or "",
                    }
                )

                # Keep the workspace tidy: the evaluation does not need history.
                if conversation_id:
                    client.delete(f"{base_url}/api/conversations/{conversation_id}")

                status = error or auto_verdict(answer, sources)
                print(f"[{completed}/{total}] {question['id']} {latency:>5.2f}s  {status}")

    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with out_path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=list(rows[0].keys()))
        writer.writeheader()
        writer.writerows(rows)
    print(f"\nWrote {len(rows)} rows to {out_path}")
    print("Next: fill the 'label' column (correct/partial/hallucinated), then run:")
    print(f"  python evaluation/score_evaluation.py {out_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
