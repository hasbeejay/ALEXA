# Group 09 requirements — compliance audit

**Project:** Air University FAQ Chatbot using LLMs and RAG (implemented as ALEXA)
**Audit date:** 15 December 2026

This document maps every item in the Group 09 brief to the implementation and
states honestly what is complete and what still depends on data or credentials.
Code can be complete while an evidence item (30 indexed pages, 40 labelled
answers) is still pending — both are called out separately.

## Summary

| # | Requirement | Status | Where |
| --- | --- | --- | --- |
| 1 | Collect and chunk public university documents | **Done — official workbook + uploads** | `backend/app/rag.py`, `bootstrap.py`, Knowledge UI |
| 2 | Retriever using sentence embeddings + vector index | **Implemented** | `embeddings.py`, `rag.py`, `requirements-ai.txt` |
| 3 | Open LLM from Hugging Face | **Implemented — provider-selectable; live Gemini configured** | `llm.py`, `HF_TOKEN` / `GEMINI_API_KEY` |
| 4 | Grounded answers with source citations | **Implemented** | chat prompt, `SourceList` |
| 5 | Compare zero-shot / few-shot / instruction prompts | **Implemented** | `llm.py`, Settings, evaluation harness |
| 6 | At least 30 pages of public documents indexed | **Done — workbook auto-import (34 worksheets)** | Knowledge page coverage meter, `AUTO_IMPORT_CORPUS` |
| 7 | Evaluation on 40 questions (correct/partial/hallucinated) | **Harness ready — labels pending** | `backend/evaluation/` |
| 8 | Refuses when documents do not contain the answer | **Implemented** | retrieval threshold + prompt + demo mode |
| 9 | Chat interface | **Implemented (React web app)** | `frontend/` |
| 10 | Urdu question support (bonus) | **Implemented** | language setting + prompt |
| 11 | Conversation memory (bonus) | **Implemented** | bounded history in `chat.py` |
| 12 | Cite public URLs | **Implemented** | `source_url` metadata + source links |
| 13 | Ethical considerations | **Addressed** | prompt rules, docs, privacy design |

## Detail

### 1. Document collection and chunking

- Upload PDF, DOCX, XLSX, TXT, MD and HTML through **Knowledge → Upload source**.
- Extraction uses PyMuPDF, python-docx and a standard-library XLSX reader (each
  worksheet becomes one page with header-labelled data rows); text is chunked with
  overlap (`CHUNK_SIZE=900`, `CHUNK_OVERLAP=150`).
- Every chunk stores the document id, page number and metadata for citation.
- The repository includes the official compilation
  `AU_Islamabad_Complete_Guide.xlsx` (34 worksheets, source URLs recorded per row).
  With `AUTO_IMPORT_CORPUS=true` it is copied into `storage/knowledge/` and indexed
  into the `general` collection on first startup (`backend/app/bootstrap.py`).

### 2. Sentence embeddings and vector index

- The live setup uses Gemini embeddings (`gemini-embedding-001`, 768 dimensions via
  the OpenAI-compatible endpoint), configured with `EMBEDDING_PROVIDER=gemini`.
  `sentence-transformers` (`all-MiniLM-L6-v2`) remains supported when
  `backend/requirements-ai.txt` is installed and `EMBEDDING_PROVIDER=auto`.
- ChromaDB is used when installed; otherwise a JSON vector store with cosine
  similarity is used.
- **Important nuance:** without any API key or optional AI packages, embeddings
  fall back to a deterministic feature-hash embedder so the app still runs offline.
  That fallback is lexical, not semantic. The Settings page and `/api/health` show
  the active provider. Gemini's free tier counts each input text against a
  per-minute embedding quota; the client retries HTTP 429 with the provider's
  requested delay, so first indexing can take a minute or two.

### 3. Open LLM from Hugging Face

`LLM_PROVIDER=huggingface` uses the Hugging Face Inference Providers router
(`https://router.huggingface.co/v1`) through an OpenAI-compatible streaming
client. `HF_MODEL` defaults to `mistralai/Mistral-7B-Instruct-v0.3` — an open
model. Any chat-completions model available to your token can be substituted.
The delivered live configuration in this workspace uses Google Gemini
(`LLM_PROVIDER=gemini`, `GEMINI_MODEL=gemini-3.5-flash-lite`) with outbound calls
optionally routed through `AI_PROXY_URL`. Without a configured provider key,
ALEXA stays in an explicit development mode and does not pretend to generate an
answer.

### 4. Source passages and citations

- The prompt requires a `[n]` citation for every university-specific claim and
  forbids citing a source number that does not exist.
- The UI shows each retrieved passage, document title, page number, authority,
  version, match score and the original URL.
- Chat messages persist the source metadata, so citations survive reloads.

### 5. Prompting strategies

Settings → **Companion → Prompting strategy** offers:

- **Zero-shot** — direct answer with grounding rules only.
- **Few-shot** — format examples (placeholder text, no invented AU facts).
- **Instruction** — explicit identify/discard/refuse/answer steps (default).

The choice is stored per account and can be overridden per request via
`ChatRequest.prompt_strategy`, which the evaluation script uses to compare all
three strategies on the same questions.

### 6. Minimum 30 indexed pages

- The Knowledge overview reports `pages_indexed`, `pages_required` and
  `meets_page_requirement`.
- The Knowledge page shows a progress bar and an explicit statement when the
  target is not met.
- **Done:** the auto-imported workbook indexes **34 worksheets as 34 pages** in the
  `general` collection (metadata: official AU sources, version `2026-12-15`, source
  URL `https://www.au.edu.pk/`), meeting the 30-page requirement. Additional
  official documents can be uploaded and add to the same meter.

### 7. Evaluation on 40 questions

`backend/evaluation/` contains:

- `questions.template.jsonl` — exactly 40 questions, including 5 refusal probes.
- `run_evaluation.py` — runs all three prompting strategies, records answers and
  retrieved sources, deletes the temporary conversations, and writes
  `results.csv`.
- `score_evaluation.py` — summarises correct / partial / hallucinated, refusal
  accuracy and retrieval hit rate per strategy.
- `README.md` — labelling rubric and procedure.

**Gap:** the template questions are not yet filled with references or run/labelled
against the live corpus. Ground-truth references and human labels must come from
`AU_Islamabad_Complete_Guide.xlsx`; the harness deliberately does not invent
answers. Record the model name (`gemini-3.5-flash-lite`), prompt strategy, date and
corpus version (`2026-12-15`) with the results.

### 8. Refusal on unknown questions

- Retrieval drops passages below `MIN_RELEVANCE`; if nothing remains, no
  knowledge block is sent.
- The system prompt says abstaining is correct and guessing is not.
- The demo mode also refuses to invent university facts and explains why.
- The evaluation template includes privacy, future-fact and guarantee questions
  that must be refused.

### 9. Chat interface

The brief suggests Gradio or Streamlit. ALEXA uses a production-style React web
interface with streaming answers, conversation history, source cards, document
uploads and settings. This exceeds the interface requirement; the suggested
frameworks were tools, not a mandated deliverable. If the course rubric requires
Gradio/Streamlit specifically, the FastAPI endpoints (`/api/chat` SSE,
`/api/knowledge/search`) can be wrapped by a thin Gradio client without changing
the RAG core.

### 10. Urdu support (bonus)

- `answer_language` supports `auto`, `english`, `urdu`.
- `auto` detects Arabic/Urdu script (`\u0600-\u06FF`) in the question and answers
  in Urdu.
- The prompt keeps citations and document titles intact and asks for natural,
  respectful Urdu.
- Urdu text renders in the existing Markdown pipeline; the UI is not forced into
  RTL for mixed English/Urdu content. A dedicated RTL mode would be a future
  refinement.

### 11. Conversation memory (bonus)

`build_history` sends the last 20 messages, bounded to 16 messages / 14,000
characters, so follow-up questions such as “and what about the fee?” work without
re-sending the whole conversation.

### 12. Public URLs

Each knowledge document accepts a `source_url`; the source list links to it. The
brief asks for cited URLs, so administrators should fill this field for every
document. Personal document uploads are intentionally not part of the public
knowledge base.

### 13. Ethics

- **Hallucination:** grounding rules, source-number validation, retrieval
  threshold, abstention, visible passages and the evaluation harness.
- **Privacy:** no personal student data is requested or bundled; accounts need
  only a username and password; the refusal probes include personal-data
  questions; uploaded personal documents are scoped to the signed-in user.
- **Authority:** the UI states that ALEXA summarises documents and that official
  Air University offices have the final word. The bundled workbook was supplied by
  the team as the official compilation and records its own source URLs; the app
  only answers from indexed passages.

## Remaining work before submission

1. ~~Index official public AU documents totalling at least 30 pages~~ — done:
   `AU_Islamabad_Complete_Guide.xlsx` indexes as 34 pages with source URLs and
   authority metadata.
2. ~~Configure a live LLM and semantic embeddings~~ — done: Gemini
   `gemini-3.5-flash-lite` + `gemini-embedding-001` (768-d).
3. Fill `evaluation/questions.jsonl` references from the workbook, run all three
   prompting strategies, label the 40 answers, and archive `results.csv` plus the
   scorer output.
4. Add the evaluation table and corpus URLs (already listed in the workbook) to the
   final report.
