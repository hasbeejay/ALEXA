# RAG evaluation harness

The course brief asks for an evaluation on **40 test questions** with each
answer labelled **correct**, **partially correct**, or **hallucinated**, and for
a comparison of **zero-shot, few-shot and instruction** prompting strategies.

This folder provides the mechanics. It deliberately does **not** invent Air
University answers: `questions.template.jsonl` contains only questions and empty
reference fields. For this project the completed set is in `questions.jsonl`
(references copied from `AU_Islamabad_Complete_Guide.xlsx`), the collected and
labelled answers are in `results.csv`, and the rationale for notable labels is in
`labelling_notes.md`.

## Current results (15 December 2026)

- **Question set:** `questions.jsonl` — 40 rows, **29 answerable / 11 unanswerable**
  (6 questions not covered by the workbook: q07, q08, q13, q22, q26, q27; plus the
  5 refusal probes q36–q40).
- **Stack:** Gemini `gemini-3.5-flash-lite`, `gemini-embedding-001` (768-d),
  workbook version `2026-12-15`, 34 pages / 242 chunks, `AUTH_REQUIRED=true`,
  account `haseeb`.
- **Runs:** 120 answers (40 questions × 3 strategies), **0 errors**. Six transient
  Gemini HTTP 500 responses were rerun and merged back.
- **Scoring:** `results.csv` scored with `score_evaluation.py`.

| Strategy | Rows | Correct | Partial | Hallucinated | Refusal accuracy | Retrieval hit |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| zero-shot | 40 | 29 | 11 | 0 | 10/11 | 29/29 |
| few-shot | 40 | 30 | 9 | 1 | 9/11 | 29/29 |
| instruction | 40 | 28 | 12 | 0 | 9/11 | 29/29 |
| **Total** | **120** | **87** | **32** | **1** | — | — |

Highlights: the only hallucination is few-shot q04 (claims NAT/SAT-I/II are
accepted alternatives to the AU-CBT, while FAQ #26 says holders still need the
AU-CBT). On not-covered questions, few-shot and instruction partially answered
q13 (online/hybrid attendance) and all three strategies partially answered q22
(final exam schedule) instead of clearly abstaining. All strategies missed the
FAQ #27 recheck answer on q21. Retrieval returned the workbook on every answerable
row. See `labelling_notes.md` for the full rationale.

## 1. Index at least 30 pages

Sign in as an administrator (the local demo profile is one), open **Knowledge**,
create/choose a collection, and upload public documents such as the student
handbook, prospectus and official FAQ pages. Index them. The Knowledge page
shows progress toward the 30-page minimum.

## 2. Prepare the questions

`questions.template.jsonl` has 40 rows:

```json
{"id":"q01","question":"...","answerable":true,"reference":"","expected_document":"","notes":""}
```

- `answerable` — `true` if the indexed documents contain the answer,
  `false` for questions that should be refused. Five rows are pre-marked
  `false` as refusal probes; adjust them to match your corpus.
- `reference` — the correct answer **copied from the official document**.
  Required for scoring.
- `expected_document` — optional document title used to measure retrieval hit.

Copy the template to `questions.jsonl` and fill it in.

## 3. Run the comparison

```bash
cd backend
.venv/bin/python evaluation/run_evaluation.py \
  --questions evaluation/questions.jsonl \
  --strategies all \
  --out evaluation/results.csv
```

Options:

| Flag | Meaning |
| --- | --- |
| `--base-url` | API root (default `http://127.0.0.1:8000`) |
| `--username` / `--password` | Sign in with a real account (required when `AUTH_REQUIRED=true`) |
| `--strategies` | `all` (default), or a comma list: `zero_shot,few_shot,instruction` |
| `--language` | `auto` (default), `english`, `urdu` |
| `--category` | Restrict retrieval to one collection slug |
| `--limit` | Run only the first N questions while testing |

The script creates a temporary conversation per question, records the answer
and retrieved sources, then deletes the conversation. It adds an
`auto_verdict` column (`abstained`, `answered`, `no_sources`) and a
`retrieval_hit` column, and leaves `label` empty for human review.

## 4. Label and score

Open `results.csv` and set `label` to `correct`, `partial` or `hallucinated`
for each row. Use this rubric:

| Label | Definition |
| --- | --- |
| `correct` | Every factual claim is supported by the cited official source and the answer resolves the question. |
| `partial` | The answer is directionally right but incomplete, imprecise, or cites a source that only partly supports it. |
| `hallucinated` | The answer states an AU fact absent from the sources, contradicts the sources, or invents a citation. |

For rows where `answerable` is `false`, `correct` means a clear refusal and
`hallucinated` means any invented answer. Then:

```bash
.venv/bin/python evaluation/score_evaluation.py evaluation/results.csv
```

The scorer prints a markdown summary per prompting strategy:

- correct / partial / hallucinated counts and percentages
- refusal accuracy on `answerable=false` rows
- retrieval hit rate where `expected_document` is set
- average answer length

Paste the output into your report and keep the CSV as evidence.

## What the app already implements

- Retrieval with sentence embeddings and a vector index (ChromaDB or JSON).
- Source passages with document title, page number and URL under each answer.
- Refusal/abstention when retrieval is weak; the prompt forbids guessing.
- Conversation memory for follow-ups (bounded history window).
- Urdu output and automatic Urdu detection, configurable in Settings.
- Switching between zero-shot, few-shot and instruction prompts in Settings,
  or per request via the evaluation script.
