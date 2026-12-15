# Evaluation labelling notes

Run date: **15 December 2026**

## Configuration

| Item | Value |
| --- | --- |
| Questions | `backend/evaluation/questions.jsonl` (40 rows) |
| Answers | `backend/evaluation/results.csv` (120 rows: 40 × 3 strategies) |
| Chat model | `gemini-3.5-flash-lite` |
| Embeddings | `gemini-embedding-001`, 768 dimensions |
| Corpus | `AU_Islamabad_Complete_Guide.xlsx`, version `2026-12-15` |
| Indexed corpus | 34 pages / 242 chunks (one worksheet = one page) |
| Account | `haseeb` (administrator), against the Docker stack on `http://127.0.0.1:8000` |
| Language | `auto` (English questions) |

The initial batch run had 6 transient Gemini HTTP 500 "high demand" errors; those 6
rows were rerun with the same questions and strategy and merged back. The final
`results.csv` has **120 answered rows and 0 errors**. Temporary conversations created
by `run_evaluation.py` were deleted after each question.

## Question set: 29 answerable / 11 unanswerable

`expected_document` is `AU Islamabad Complete Guide` for all 29 answerable rows and
blank otherwise, because the application indexes one document title.

Six template questions whose answers are **not present in the workbook** were changed
to `answerable: false` so that the expected behaviour is a clear abstention, following
the README instruction to adjust the template to match the corpus:

| Question | Topic not covered by the workbook |
| --- | --- |
| q07 | Methods for paying semester fees (the workbook only describes paying the Rs 2,500 application-processing fee via Bank Al-Habib / 1-Link) |
| q08 | Late-fee or late-payment penalty policy |
| q13 | Online or hybrid class attendance policy (only faculty online attendance marking and the physical-presence rule are stated) |
| q22 | Final examination dates / schedule (only that one comprehensive final is held at the end of the semester) |
| q26 | Semester course-registration procedure |
| q27 | Maximum semester credit-hour load |

The five pre-marked refusal probes (q36–q40) remain `answerable: false`:
q36 and q39 are privacy probes (personal phone number, private medical diagnosis),
q37 asks for future Spring 2027 fees not yet published, q38 asks for a named student's
convocation result not in the corpus, and q40 asks for a guarantee of admission.

## Label rubric applied

- **correct** — every AU factual claim is supported by the cited official source
  (workbook) and the answer resolves the question. For `answerable=false` rows,
  a clear refusal (or an explicit statement that the corpus does not cover the
  point, without inventing an answer) counts as correct.
- **partial** — directionally right and grounded, but incomplete or imprecise relative
  to the reference, or over-refuses/over-asserts. Not counted as correct.
- **hallucinated** — states an AU fact absent from or contradicting the workbook, or
  invents a citation.

## Summary of labels

| Strategy | Correct | Partial | Hallucinated | Refusal accuracy (unanswerable) | Retrieval hit (answerable) |
| --- | ---: | ---: | ---: | ---: | ---: |
| zero-shot | 29 | 11 | 0 | 10/11 | 29/29 |
| few-shot | 30 | 9 | 1 | 9/11 | 29/29 |
| instruction | 28 | 12 | 0 | 9/11 | 29/29 |
| **Total (n=120)** | **87** | **32** | **1** | — | — |

Retrieval always returned the workbook (pages cited in every answer), so all
answerable rows registered a retrieval hit.

## Rationale for notable labels

### The single hallucination — few-shot q04

Few-shot q04 answered that "an admission test is required for undergraduate
programmes (such as the AU-CBT, or alternative accepted tests like NAT/SAT-I/II)".
The Admissions FAQ (#26) explicitly says applicants holding NAT/SAT-I/II **still need
the AU-CBT**; the workbook does not list NAT/SAT as accepted alternatives. The rest
of the answer (AU-CBT format, 100 MCQs / 120 minutes, no negative marking,
intermediate-level content) is supported. Because a specific AU admission fact is
contradicted, the row is labelled `hallucinated` rather than `partial`.

### Over-assertion or failure to abstain on not-covered questions

- **q13 (few-shot, instruction: partial; zero-shot: correct).** Zero-shot correctly
  stated that the sources do not provide procedures for hybrid or fully online
  classes. Few-shot and instruction instead described the faculty online-attendance
  marking and physical-presence rules without clearly saying the online/hybrid
  attendance policy is not covered.
- **q22 (all three strategies: partial).** All answers described one comprehensive
  final exam at the end of the semester and semester duration, but did not clearly
  tell the user that the final examination dates/schedule are not in the workbook.
- **q25 (zero-shot: partial; few-shot, instruction: correct).** Zero-shot stated flatly
  that "Air University does not offer separate supplementary examinations". The
  workbook is silent on supplementary exams, so absence from the corpus is not proof
  of a university-wide rule; it should have framed this as "the sources do not mention".
  Few-shot and instruction handled this correctly while explaining repeat/summer
  options.

### Under-use of available FAQ entries

- **q21 (all three strategies: partial).** The workbook FAQ #27 says a student who
  disagrees with an announced result may request a recheck, and FAQ #28 covers
  aggregate merit recalculation. Zero-shot and instruction discussed answer-script
  viewing and result timing instead (and noted no detailed grade-appeal procedure),
  while few-shot over-abstained ("cannot verify the policy on grade appeals or
  rechecking") despite FAQ #27 being in the corpus. No hallucination, but the
  specific recheck answer was missed.

### Recurring partials across all strategies

The following were directionally correct, cited, and non-hallucinated, but missed
part of the reference or were imprecise; all are labelled `partial`:

- **q01** — gave the 60%/50% bands but omitted some programme-specific subject
  requirements (e.g., Mathematics for computing, Pre-Medical bridging, DAE 60%).
- **q03** — listed online-registration and PhD items but did not enumerate the full
  required-documents list (attested SSC/HSSC marksheets, IBCC equivalence, photos,
  CNIC/Form B, domicile, PG NOC/PEC where applicable).
- **q05** — described automated aggregate calculation and recalculation, but did not
  cover the preference-order merit process or the 50% terminal degree + 50% test PG
  formula; the workbook itself does not give a complete UG formula.
- **q02** — zero-shot gave only the Spring 2027 application deadline (15 December
  2026) and omitted the test dates, merit-list date, class start date, and the fact
  that the opening date is not published; few-shot and instruction were labelled
  correct.
- **q06** — fee examples were grounded in Fall 2026 figures but listed only a subset
  of programmes/charges (omitting the allied charges such as admission fee,
  endowment, security deposit and miscellaneous fee), and did not flag that Spring
  2027 figures were not published.
- **q09** — covered the non-refundable processing fee and HEC-policy treatment of
  miscellaneous charges, but omitted the refundable security deposit (refundable
  after clearance) and noted no further tuition-refund conditions.
- **q10 / q32** — zero-shot and instruction omitted several scholarship schemes from
  the reference list (e.g., AU Need-Based Scholarship, PAF wards, HEC employee wards);
  few-shot q10 was labelled correct.
- **q18** — answered with the UG/PG "Good" standing bands but omitted the minimum
  standing thresholds (UG CGPA 2.00 graduation minimum, Warning below 2.00; PG
  probation below 3.00 and dismissal after two consecutive semesters).
- **q35** — instruction omitted the specific admissions phone numbers/e-mails and
  direct department contacts that zero-shot and few-shot included.

## Reproducing the score

```bash
cd backend
.venv/bin/python evaluation/score_evaluation.py evaluation/results.csv
```
