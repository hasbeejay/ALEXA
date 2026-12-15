# ALEXA — Air University Learning & EXploration Assistant

ALEXA is a full-stack AI study companion for Air University students. It combines a
persistent, streaming chat experience with a personal document library, an
institution-focused knowledge library, RAG (retrieval-augmented generation), saved
answers and privacy controls — wrapped in a five-colour AU glassmorphism interface.

The application is deliberately **honest about what it knows**. With no AI provider
configured it does not invent answers or university policies: it explains that it is
in development mode, reports the knowledge-base status, and shows exactly how to
enable live replies. With a provider and indexed documents, answers are grounded in
retrieved passages with page-level citations.

<p align="center">
  <img src="frontend/public/logo/au-logo.jpeg" alt="Air University crest" width="96" height="96">
</p>

---

## Contents

- [Feature highlights](#feature-highlights)
- [Architecture at a glance](#architecture-at-a-glance)
- [Quick start](#quick-start)
- [Configuration](#configuration)
- [Enabling live AI answers](#enabling-live-ai-answers)
- [PostgreSQL and migrations](#postgresql-and-migrations)
- [Docker](#docker)
- [Testing](#testing)
- [Project structure](#project-structure)
- [Design system](#design-system)
- [Privacy, safety and honesty](#privacy-safety-and-honesty)
- [Known limitations](#known-limitations)

---

## Feature highlights

### Chat
- Token-by-token streaming over Server-Sent Events, with a typing indicator,
  stop/retry and regenerate controls.
- Conversations persisted in the database: pin, rename, search, delete, resume.
- Markdown answers with code highlighting, copy, helpful/not-helpful feedback and
  saved answers.
- Attach up to five ready documents as context and optionally restrict knowledge
  retrieval to one collection. The compose popover can also upload a new file
  directly (progress, inline validation, retry and success notices) without leaving
  the conversation.
- Honest development-mode reply when no LLM is configured; provider errors are
  surfaced inline and can be retried without duplicating messages.

### Personal document library
- Upload PDF, DOCX, TXT and Markdown files (25 MB default limit), validated by
  extension **and** content signature.
- In-app reading: PDF.js page viewer with zoom and navigation; extracted-text view
  for Office and plain-text files.
- Search, filter by type/folder, sort, rename, organise into folders, download and
  delete. Upload progress and extraction status are visible.

### Knowledge library (RAG)
- Nine seeded collections: Admissions, Academics, Examinations, Fees, Departments,
  Scholarships, University Policies, Campus Information and General Information.
- Administrator ingestion of official documents (PDF, DOCX, XLSX workbooks, TXT,
  Markdown, HTML) with source authority, version, campus and source URL metadata.
  Each worksheet of an `.xlsx` workbook is treated as one page; header rows label
  the cells of each data row so spreadsheets read naturally as RAG chunks.
- Automatic chunking with page attribution, indexing status, re-indexing and
  collection management.
- Idempotent first-run provisioning: `BOOTSTRAP_USERNAME`/`BOOTSTRAP_PASSWORD`
  creates the requested account, and `AUTO_IMPORT_CORPUS=true` indexes
  `AU_Islamabad_Complete_Guide.xlsx` into the Knowledge library on startup. Both
  steps are skipped when already done.
- Retrieval with a minimum-relevance threshold so the assistant can abstain rather
  than fabricate. Sources are displayed with excerpts and page numbers.
- Pluggable vector store: ChromaDB when installed, a JSON vector store otherwise.
  Pluggable embeddings: API providers, sentence-transformers, or a deterministic
  local hash baseline.

### Workspace and experience
- Both female and male ALEXA portrait avatars with an interactive 3D-style motion rig; the
  chosen companion is persisted.
- Light, dark and system themes; glass transparency, animation intensity and text
  scale preferences saved to the account.
- Saved answers page, statistics, account summary, data export (JSON/Markdown),
  clear-history and full workspace deletion.
- Responsive layout with a desktop collapsible sidebar and mobile drawer, loading
  skeletons, empty states, error states and accessible controls.
- Optional session-cookie authentication with a sign-in/registration screen. Local
  development opens straight into a private demo profile.

---

## Architecture at a glance

```text
┌──────────────────────────────────────────────────────────────────────┐
│ React 19 + TypeScript + Vite + Tailwind + Framer Motion + Zustand    │
│   Landing · Chat · History · Documents · Viewer · Knowledge ·        │
│   Saved · Settings · AuthGate                                        │
└───────────────────────────────┬──────────────────────────────────────┘
                                │ JSON + multipart + SSE (/api)
┌───────────────────────────────▼──────────────────────────────────────┐
│ FastAPI                                                              │
│   auth · chat · documents · knowledge · preferences/saved/export     │
│                                                                      │
│   ┌────────────┐  ┌──────────────┐  ┌─────────────────────────────┐  │
│   │ LLM layer  │  │ RAG pipeline │  │ Persistence                 │  │
│   │ OpenAI     │  │ extraction   │  │ SQLAlchemy 2                │  │
│   │ Gemini     │  │ chunking     │  │ SQLite (local)              │  │
│   │ Groq       │  │ embeddings   │  │ PostgreSQL (production)     │  │
│   │ Ollama     │  │ retrieval    │  │ Alembic migrations          │  │
│   └────────────┘  └──────┬───────┘  └─────────────────────────────┘  │
│                          │                                           │
│                 ┌────────▼─────────┐                                 │
│                 │ ChromaDB / JSON  │                                 │
│                 │ vector store     │                                 │
│                 └──────────────────┘                                 │
└──────────────────────────────────────────────────────────────────────┘
```

The backend can also serve the production frontend build from the same origin, so a
single container exposes the SPA at `/` and the API at `/api`. See
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for request flows and the data model,
and [`docs/API.md`](docs/API.md) for the endpoint reference.

---

## Quick start

### Requirements
- Python **3.11+**
- Node.js **20+** and npm
- Optional: PostgreSQL 14+, ChromaDB/sentence-transformers for semantic retrieval,
  Docker for container deployment

### 1. Backend

```bash
cp .env.example .env          # optional: defaults work without edits
python3 -m venv backend/.venv
backend/.venv/bin/pip install -r backend/requirements.txt

cd backend
.venv/bin/python -m uvicorn app.main:app --reload --port 8000
```

The API is now at <http://127.0.0.1:8000>, interactive docs at
<http://127.0.0.1:8000/docs>, and health at <http://127.0.0.1:8000/api/health>.

On first start ALEXA creates the SQLite database and storage folders, seeds the nine
knowledge collections and creates the local demo profile
(`student@alexa.local`, administrator role). No password is needed while
`AUTH_REQUIRED=false`.

### Accounts

Accounts use a **username + password** — no email address is requested. Visit
`/register` or **Settings → Account & security → Create account** to sign up, and
`/login` to sign in. Passwords are hashed with PBKDF2-SHA256 and sessions are opaque,
HTTP-only cookies. Set `AUTH_REQUIRED=true` to require sign-in for every request; the
app then shows the account screen automatically.

### 2. Frontend

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open <http://127.0.0.1:5173>. Vite proxies `/api`, `/docs`, `/redoc` and
`/openapi.json` to the backend, so cookies and streaming work without CORS setup.

### 3. Production-style single origin (optional)

```bash
cd frontend && npm run build && cd ..
cd backend && .venv/bin/python -m uvicorn app.main:app --port 8000
```

Open <http://127.0.0.1:8000>. FastAPI serves `frontend/dist` and falls back to
`index.html` for client-side routes.

### Optional semantic embeddings / ChromaDB

```bash
backend/.venv/bin/pip install -r backend/requirements-ai.txt
```

Restart the backend. `EMBEDDING_PROVIDER=auto` and `VECTOR_STORE=auto` will now use
sentence-transformers and ChromaDB. Existing documents must be re-indexed to use the
new embedding space (open **Knowledge → Re-index**).

---

## Configuration

Copy `.env.example` to `.env` in the repository root. Every value is optional.

| Variable | Default | Purpose |
| --- | --- | --- |
| `ENVIRONMENT` | `development` | Runtime label shown in health and settings. |
| `DEBUG` | `true` | Debug logging / development conveniences. |
| `CORS_ORIGINS` | local Vite origins | Comma-separated allowed origins. |
| `STORAGE_DIR` | `<repo>/storage` | Uploads, extracted text, SQLite, vectors. |
| `MAX_UPLOAD_MB` | `25` | Per-file upload limit. |
| `DATABASE_URL` | SQLite in `storage/` | SQLAlchemy URL; `postgresql+psycopg://…` for Postgres. |
| `AUTH_REQUIRED` | `false` | Require a session cookie for every request. Signup is username + password; no email needed. |
| `SESSION_TTL_DAYS` | `14` | Session lifetime. |
| `LLM_PROVIDER` | `none` | `none`, `auto`, `huggingface`, `openai`, `gemini`, `groq`, `ollama`. |
| `HF_TOKEN` / `HF_MODEL` | — / `mistralai/Mistral-7B-Instruct-v0.3` | Hugging Face Inference Providers (open models). |
| `OPENAI_API_KEY` / `OPENAI_MODEL` | — / `gpt-4o-mini` | OpenAI or compatible gateway. |
| `GEMINI_API_KEY` / `GEMINI_MODEL` | — / `gemini-3.5-flash-lite` | Google Gemini (sent as `x-goog-api-key`). |
| `AI_PROXY_URL` | — | Optional explicit HTTP(S) proxy for outbound AI provider calls (embeddings + LLM). In Docker Compose use `DOCKER_AI_PROXY_URL`. |
| `GROQ_API_KEY` / `GROQ_MODEL` | — / `llama-3.3-70b-versatile` | Groq. |
| `OLLAMA_BASE_URL` / `OLLAMA_MODEL` | `localhost:11434` / `llama3.1` | Local Ollama. |
| `EMBEDDING_PROVIDER` | `auto` | `auto`, `hash`, `sentence-transformers`, `openai`, `gemini`. |
| `GEMINI_EMBEDDING_MODEL` / `GEMINI_EMBEDDING_DIMENSIONS` | `gemini-embedding-001` / `768` | Gemini embeddings through the OpenAI-compatible endpoint. |
| `VECTOR_STORE` | `auto` | `auto`, `chroma`, `json`. |
| `RETRIEVAL_TOP_K` | `6` | Passages retrieved per question. |
| `CHUNK_SIZE` / `CHUNK_OVERLAP` | `900` / `150` | Ingestion chunking. |
| `MIN_RELEVANCE` | `0.12` | Abstention threshold. |
| `BOOTSTRAP_USERNAME` / `BOOTSTRAP_PASSWORD` | — | Optional account created on startup (idempotent; existing users are not overwritten). |
| `BOOTSTRAP_DISPLAY_NAME` / `BOOTSTRAP_ROLE` | — / `administrator` | Profile name and role for the bootstrap account. |
| `AUTO_IMPORT_CORPUS` | `false` | Index the bundled workbook on startup when not already indexed at the same size. |
| `CORPUS_FILE` | root workbook or `/app/corpus/…` | Path to the official workbook to import. |
| `CORPUS_TITLE` / `CORPUS_COLLECTION` | `AU Islamabad Complete Guide` / `general` | Knowledge document title and collection slug. |
| `CORPUS_SOURCE_URL` / `CORPUS_SOURCE_AUTHORITY` / `CORPUS_VERSION` | `https://www.au.edu.pk/` / official AU sources / `2026-12-15` | Citation metadata stored with the corpus. |

Provider keys are read only from the environment. They are never exposed to the
browser or written to logs.

---

## Enabling live AI answers

Pick one provider and set it in `.env`, then restart the backend:

```dotenv
# Hugging Face Inference Providers (open model, recommended for the course brief)
LLM_PROVIDER=huggingface
HF_TOKEN=hf_...
HF_MODEL=mistralai/Mistral-7B-Instruct-v0.3

# OpenAI
LLM_PROVIDER=openai
OPENAI_API_KEY=sk-...

# Google Gemini (live answers + semantic embeddings)
LLM_PROVIDER=gemini
GEMINI_API_KEY=...
GEMINI_MODEL=gemini-3.5-flash-lite
EMBEDDING_PROVIDER=gemini
GEMINI_EMBEDDING_MODEL=gemini-embedding-001
GEMINI_EMBEDDING_DIMENSIONS=768

# Groq
LLM_PROVIDER=groq
GROQ_API_KEY=...

# Local Ollama (no key)
LLM_PROVIDER=ollama
OLLAMA_MODEL=llama3.1
```

The health endpoint and Settings → **System & AI status** report which provider and
model are actually active. If a provider is configured but unreachable, the chat
shows an error with a retry action; it does not silently fall back to a canned answer.
Gemini's free tier counts every input text against its embeddings-per-minute quota;
the embedding client retries HTTP 429 responses after the delay the provider asks
for, so a first-time corpus import can take one to two minutes without failing.

### First-run account and official corpus

Set these in the gitignored `.env` (see `.env.example` for values):

```dotenv
AUTH_REQUIRED=true
BOOTSTRAP_USERNAME=your-username
BOOTSTRAP_PASSWORD=your-password
AUTO_IMPORT_CORPUS=true
```

On startup ALEXA creates the account if it does not exist and imports
`AU_Islamabad_Complete_Guide.xlsx` into the `general` collection (34 worksheets →
34 pages, source metadata from `CORPUS_*`). Re-running startup skips the import when
the indexed workbook has the same size, and retries automatically if a previous
attempt failed. Never commit `.env` or real credentials.

To ground answers in official material:

1. Sign in as an administrator (local mode gives the demo profile that role, or use
   the account from `BOOTSTRAP_USERNAME`/`BOOTSTRAP_PASSWORD`).
2. Open **Knowledge**, choose a collection (e.g. University Policies).
3. Upload official PDF/DOCX/XLSX/TXT/MD/HTML files, adding source authority and
   version metadata.
4. Wait for indexing, then ask a question. Sources with page numbers appear beneath
   the answer.

The repository ships `AU_Islamabad_Complete_Guide.xlsx` in the project root as the
official reference workbook. With `AUTO_IMPORT_CORPUS=true` it is indexed on first
startup; without that flag the knowledge library starts empty so operators can
choose what to ingest. The application never invents university facts: answers are
limited to indexed passages and abstain when retrieval finds nothing relevant.

### Course requirements and evaluation

The Group 09 brief maps to this build in `docs/REQUIREMENTS.md`, including the
30-page coverage meter, the 40-question evaluation harness and the prompting
strategy comparison:

```bash
cd backend
.venv/bin/python evaluation/run_evaluation.py --strategies all --out evaluation/results.csv
# add correct/partial/hallucinated labels to results.csv
.venv/bin/python evaluation/score_evaluation.py evaluation/results.csv
```

### Evaluation results (15 December 2026)

Completed evaluation evidence lives in `backend/evaluation/`:

- `questions.jsonl` — 40 questions with references copied from
  `AU_Islamabad_Complete_Guide.xlsx`; 29 answerable and 11 unanswerable (6 not
  covered by the workbook: q07, q08, q13, q22, q26, q27, plus refusal probes
  q36–q40).
- `results.csv` — 120 answers (40 × zero-shot, few-shot, instruction) with
  verdicts, retrieved sources and labels. Run against the Docker stack at
  `http://127.0.0.1:8000` with account `haseeb`; **0 errors** after rerunning
  6 transient Gemini HTTP 500 responses.
- `labelling_notes.md` — label rubric and rationale for notable labels.

Configuration: chat model `gemini-3.5-flash-lite`, embeddings
`gemini-embedding-001` (768-d), corpus version `2026-12-15`, 34 pages / 242 chunks.

| Strategy | Correct | Partial | Hallucinated | Refusal accuracy | Retrieval hit |
| --- | ---: | ---: | ---: | ---: | ---: |
| zero-shot | 29 | 11 | 0 | 10/11 | 29/29 |
| few-shot | 30 | 9 | 1 | 9/11 | 29/29 |
| instruction | 28 | 12 | 0 | 9/11 | 29/29 |
| **Total (n=120)** | **87** | **32** | **1** | — | — |

The single hallucination is few-shot q04, which claims NAT/SAT-I/II are accepted
alternatives to the AU-CBT whereas the workbook FAQ #26 says holders still need the
AU-CBT. All strategies retrieved the workbook on every answerable question. The
main weakness is over-answering or failing to clearly abstain on questions the
workbook does not cover (notably q13 and q22), and missing the FAQ #27 result-recheck
answer on q21.

Prompting strategy (**zero-shot**, **few-shot**, **instruction**) and answer
language (**auto**, **English**, **Urdu**) are selectable in Settings → Companion.


---

## PostgreSQL and migrations

Set a PostgreSQL URL:

```dotenv
DATABASE_URL=postgresql+psycopg://alexa:your-password@localhost:5432/alexa
```

The same SQLAlchemy models work on SQLite and PostgreSQL. On startup the app creates
missing tables and seeds defaults.

Versioned migrations live in `backend/migrations` (revisions `0001_initial_schema`
and `0002_prompt_and_language`). For a managed deployment, apply them on a fresh
database before the first application start:

```bash
cd backend
.venv/bin/alembic upgrade head
```

If the application has already created the schema, mark that revision as applied
instead of running it again:

```bash
cd backend
.venv/bin/alembic stamp head
```

---

## Docker

A multi-stage image builds the frontend and runs FastAPI as a non-root user.
`docker-compose.yml` adds PostgreSQL and persistent volumes.

```bash
# Optional but recommended for any shared deployment:
export POSTGRES_PASSWORD="$(openssl rand -hex 16)"

docker compose up --build
```

Open <http://localhost:8000>. Data survives restarts in the `alexa-storage` and
`alexa-postgres` volumes.

- Compose reads the root `.env`. The live Gemini key, `LLM_PROVIDER`,
  `EMBEDDING_PROVIDER`, bootstrap account and `AUTO_IMPORT_CORPUS` values are passed
  into the container, and the workbook is copied into the image at
  `/app/corpus/AU_Islamabad_Complete_Guide.xlsx`.
- If outbound AI calls inside the container need a proxy, set
  `DOCKER_AI_PROXY_URL` in `.env` (for example
  `http://host.docker.internal:8899`); Compose maps it to `AI_PROXY_URL` in the
  container. `AI_PROXY_URL` in `.env` is for local (non-Docker) runs.
- Build with semantic retrieval using local models: `INSTALL_AI=true docker compose build`
  (the default live Gemini setup needs no extra AI packages because it uses the
  JSON vector store and API embeddings).
- Put the app behind HTTPS before setting `AUTH_REQUIRED=true` for a public
  deployment; session cookies are marked `Secure` automatically when the request
  arrives over HTTPS.
- First startup indexes the workbook into the `general` collection; the container
  becomes healthy once indexing finishes.
- The compose defaults keep `AUTH_REQUIRED=false` when `.env` does not override it.
  A production `.env` sets it to `true` to exercise the sign-in/registration screen
  and account-scoped data.

To run without Compose:

```bash
docker build -t alexa .
docker run --rm -p 8000:8000 -v alexa-storage:/app/storage alexa
```

---

## Testing

Backend integration tests exercise health/demo honesty, preferences, streaming chat,
conversation lifecycle, export/privacy, document upload/validation/preview, PDF/DOCX
extraction, XLSX worksheet ingestion, attachments, knowledge ingestion/search/collections
and auth:

```bash
cd backend
.venv/bin/python -m pytest -q
```

Frontend type safety and production build:

```bash
cd frontend
npm run typecheck
npm run build
```

The API contract is also browsable at `/docs` while the backend is running.

---

## Project structure

```text
ALEXA/
├── backend/
│   ├── app/
│   │   ├── auth.py          # passwords, sessions, sign-in/registration
│   │   ├── chat.py          # SSE streaming, conversations, feedback, regenerate
│   │   ├── config.py        # environment-driven settings
│   │   ├── database.py      # engine, sessions, first-run seeding
│   │   ├── documents.py     # personal document upload, extraction, preview
│   │   ├── embeddings.py    # API/ST/hash embedding providers
│   │   ├── knowledge.py     # collections, ingestion, indexing, search
│   │   ├── llm.py           # provider abstraction, prompt, honest demo reply
│   │   ├── main.py          # app factory, middleware, SPA serving
│   │   ├── models.py        # SQLAlchemy models
│   │   ├── rag.py           # chunking, vector stores, retrieval
│   │   ├── routes.py        # health, preferences, saved, export, privacy
│   │   └── schemas.py       # request/response contracts
│   ├── migrations/          # Alembic environment and initial revision
│   ├── tests/               # 19 integration/unit tests
│   ├── alembic.ini
│   ├── requirements.txt
│   └── requirements-ai.txt
├── frontend/
│   ├── public/
│   │   ├── avatars/         # supplied female/male portraits + circular alpha cuts + SVG fallback
│   │   └── logo/au-logo.jpeg# supplied AU crest, unmodified
│   ├── src/
│   │   ├── components/      # layout, chat, documents, knowledge, UI, auth
│   │   ├── pages/           # Home, Chat, History, Documents, Viewer, Knowledge, Saved, Settings
│   │   ├── services/api.ts  # typed fetch client + SSE parser + upload progress
│   │   ├── store/           # Zustand chat, preferences, system, UI stores
│   │   ├── styles/          # five-colour design system, light/dark, glass
│   │   └── types/
│   └── package.json
├── docs/
│   ├── ARCHITECTURE.md
│   ├── API.md
│   └── MASTER_PROMPT.md
├── storage/                 # runtime data (gitignored)
├── .env.example
├── Dockerfile
├── docker-compose.yml
└── README.md
```

---

## Design system

The interface is built on the fixed Air University palette:

| Token | Hex | Use |
| --- | --- | --- |
| Navy | `#243A64` | Primary actions, user bubbles, crest tile |
| Denim | `#5375A4` | Accents, focus rings, gradients |
| Periwinkle | `#B3C1DF` | Soft borders and secondary surfaces |
| Glacier | `#BCD4EB` | Highlights, dark-mode accents |
| Peach | `#FADAD0` | Warm status accents and development-mode chips |

Glass surfaces combine translucent fills, blurred backdrops and soft navy shadows.
The palette remains recognisable in both themes. Motion is centralised in CSS variables
so the **Animation** preference can reduce or disable transitions without changing
layout. Typography uses Sora for display and Inter for body text, both bundled locally.

The official crest is reproduced from the supplied JPEG without redrawing, cropping or
stretching (`object-contain`, fixed square tile).

The two companion portraits come from the project owner's supplied `female.jpeg` and
`male.jpeg` references. They were cropped to a circular alpha mask with Lanczos
downscaling and exported as compact WebP with a PNG fallback and the earlier SVG as a
last resort, so no AI image generation or stock art is involved. Presentation is a CSS
3D rig: `perspective` on the wrapper, pointer-driven tilt/parallax that is blended into
the float keyframes, a breathing portrait scale, a rotating conic halo and a glass rim
with a moving sheen. The rig activates for large (≥64 px) avatars and whenever ALEXA is
thinking or responding; small idle bubbles stay static to avoid wasted rendering.
`prefers-reduced-motion` and the **Animation** preference disable the rig.

---

## Privacy, safety and honesty

- **No fabricated university information.** With an empty knowledge library or no AI
  provider, ALEXA says so. Retrieved answers include citations; low-relevance matches
  are discarded.
- **Local by default.** Conversations, uploads and vectors stay in `storage/` on the
  machine running the backend. Nothing is sent to an AI provider unless one is
  explicitly configured.
- **Scoped data.** Queries are filtered by the acting user; document access is
  ownership-checked; knowledge management requires an administrator.
- **Upload safety.** Files are validated by extension and signature, size-limited,
  stored under generated IDs, served with `nosniff` and never executed.
- **Privacy controls.** Export or permanently delete conversations, documents, saved
  answers and feedback from Settings.
- **Session security.** Passwords use PBKDF2-SHA256 with per-user salts; sessions are
  opaque random tokens stored hashed, delivered as HTTP-only, SameSite=Lax cookies,
  and marked Secure over HTTPS.

---

## Known limitations

- The demo mode is intentionally not a language model. It will not answer academic
  questions until a provider is configured.
- The bundled hash embedder is a deterministic lexical baseline. Install
  `requirements-ai.txt` for semantic retrieval; re-index existing documents afterwards.
- PDF extraction depends on text-bearing PDFs. Scanned documents require OCR, which is
  not bundled.
- Knowledge uploads are administratively controlled; there is no public moderation
  workflow or institutional SSO integration in this repository.
- Browser screenshots/interaction tests are not part of the automated suite; API
  integration tests, TypeScript strict checking and the production build are.
