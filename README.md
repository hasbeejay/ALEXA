<div align="center">
  <img src="frontend/public/logo/au-logo.jpeg" alt="Air University crest" width="110" height="110" />

  <h1 align="center">ALEXA</h1>

  <h3 align="center">Air University Learning &amp; EXploration Assistant</h3>

  <p align="center">
    A full-stack AI study companion for Air University students — combining
    citation-grounded RAG chat, a personal document library, an institution
    knowledge base, and a five-colour AU glassmorphism interface.
  </p>

  <p align="center">
    <img src="https://img.shields.io/badge/Python-3.11%2B-3776AB?style=for-the-badge&logo=python&logoColor=white" alt="Python 3.11+" />
    <img src="https://img.shields.io/badge/FastAPI-0.115%2B-009688?style=for-the-badge&logo=fastapi&logoColor=white" alt="FastAPI" />
    <img src="https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black" alt="React 19" />
    <img src="https://img.shields.io/badge/TypeScript-5.9-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript 5.9" />
  </p>

  <p align="center">
    <img src="https://img.shields.io/badge/Tailwind_CSS-3.4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS" />
    <img src="https://img.shields.io/badge/PostgreSQL-16-4169E1?style=for-the-badge&logo=postgresql&logoColor=white" alt="PostgreSQL 16" />
    <img src="https://img.shields.io/badge/Docker-Ready-2496ED?style=for-the-badge&logo=docker&logoColor=white" alt="Docker ready" />
    <img src="https://img.shields.io/badge/Gemini-Powered-8E75B2?style=for-the-badge&logo=googlegemini&logoColor=white" alt="Gemini powered" />
    <img src="https://img.shields.io/badge/Tests-20_passed-brightgreen?style=for-the-badge&logo=pytest&logoColor=white" alt="20 tests passed" />
  </p>
</div>

---

> [!NOTE]
> **Honest by design.** With no AI provider configured, ALEXA does not invent
> answers or university policies: it explains that it is in development mode,
> reports the knowledge-base status, and shows exactly how to enable live replies.
> With a provider and indexed documents, every answer is grounded in retrieved
> passages with page-level citations — and the assistant abstains when sources do
> not support a claim.

---

<a id="toc"></a>

## 📖 Table of Contents

- [🌟 Feature Highlights](#feature-highlights)
- [🧰 Tech Stack](#tech-stack)
- [🏗️ Architecture at a Glance](#architecture)
- [🚀 Quick Start](#quick-start)
- [🔐 Accounts & Authentication](#accounts)
- [⚙️ Configuration](#configuration)
- [🤖 Enabling Live AI Answers](#live-ai)
- [📚 Official Corpus & First-Run Setup](#corpus)
- [📊 Course Requirements & Evaluation](#evaluation)
- [🐘 PostgreSQL & Migrations](#postgresql)
- [🐳 Docker](#docker)
- [🌐 Publishing Online](#publishing)
- [🧪 Testing](#testing)
- [📁 Project Structure](#project-structure)
- [🎨 Design System](#design-system)
- [🔒 Privacy, Safety & Honesty](#privacy)
- [⚠️ Known Limitations](#limitations)

---

<a id="feature-highlights"></a>

## 🌟 Feature Highlights

### 💬 Chat

- ⚡ **Streaming responses** — token-by-token output over Server-Sent Events, with a typing indicator, stop/retry and regenerate controls.
- 📌 **Persistent conversations** — stored in the database; pin, rename, search, delete and resume any conversation.
- 📝 **Rich answers** — Markdown rendering with code highlighting, copy, helpful/not-helpful feedback and saved answers.
- 📎 **Context attachments** — attach up to five ready documents as context and optionally restrict knowledge retrieval to one collection. The compose popover can also upload a new file directly (progress, inline validation, retry and success notices) without leaving the conversation.
- 🛡️ **Honest failure handling** — development-mode replies when no LLM is configured; provider errors are surfaced inline and can be retried without duplicating messages.

### 📄 Personal Document Library

- 📤 **Broad format support** — upload PDF, DOCX, TXT and Markdown files (25 MB default limit), validated by extension **and** content signature.
- 👀 **In-app reading** — PDF.js page viewer with zoom and navigation; extracted-text view for Office and plain-text files.
- 🗂️ **Organisation tools** — search, filter by type/folder, sort, rename, move into folders, download and delete. Upload progress and extraction status are visible.

### 📚 Knowledge Library (RAG)

- 🏛️ **Nine seeded collections** — Admissions, Academics, Examinations, Fees, Departments, Scholarships, University Policies, Campus Information and General Information.
- 📥 **Administrator ingestion** — official documents (PDF, DOCX, XLSX workbooks, TXT, Markdown, HTML) with source authority, version, campus and source URL metadata. Each worksheet of an `.xlsx` workbook is treated as one page; header rows label the cells of each data row so spreadsheets read naturally as RAG chunks.
- ✂️ **Chunking & indexing** — automatic chunking with page attribution, indexing status, re-indexing and collection management.
- 🚀 **Idempotent first-run provisioning** — `BOOTSTRAP_USERNAME` / `BOOTSTRAP_PASSWORD` creates the requested account, and `AUTO_IMPORT_CORPUS=true` indexes `AU_Islamabad_Complete_Guide.xlsx` into the Knowledge library on startup. Both steps are skipped when already done.
- 🎯 **Grounded retrieval** — a minimum-relevance threshold lets the assistant abstain rather than fabricate. Sources are displayed with excerpts and page numbers.
- 🔌 **Pluggable retrieval stack** — ChromaDB when installed, a JSON vector store otherwise; embeddings from API providers, sentence-transformers, or a deterministic local hash baseline.

### ✨ Workspace & Experience

- 🎭 **Companion avatars** — female and male ALEXA portrait avatars with an interactive 3D-style motion rig; the chosen companion is persisted.
- 🎨 **Personalisation** — light, dark and system themes; glass transparency, animation intensity and text scale preferences saved to the account.
- 📦 **Workspace controls** — saved answers page, statistics, account summary, data export (JSON/Markdown), clear-history and full workspace deletion.
- 📱 **Responsive & accessible** — collapsible desktop sidebar, mobile drawer, loading skeletons, empty states, error states and accessible controls.
- 🔐 **Optional authentication** — session-cookie sign-in/registration screen. Local development opens straight into a private demo profile.

---

<a id="tech-stack"></a>

## 🧰 Tech Stack

| Layer | Technologies |
| --- | --- |
| 🎨 **Frontend** | React 19, TypeScript 5.9, Vite 6, Tailwind CSS 3.4, Framer Motion 12, Zustand 5, React Router 7 |
| 📄 **Document viewing** | PDF.js 4.10, `react-markdown`, `highlight.js` |
| ⚙️ **Backend** | Python 3.11+, FastAPI, Uvicorn, Pydantic 2, SQLAlchemy 2, Alembic |
| 🐘 **Persistence** | SQLite (local development) · PostgreSQL 16 (production / Docker) |
| 🤖 **AI providers** | Google Gemini, Hugging Face Inference Providers, OpenAI-compatible APIs, Groq, Ollama |
| 🔎 **RAG & embeddings** | Gemini embeddings (768-d), OpenAI embeddings, sentence-transformers, hash baseline; ChromaDB or JSON vector store |
| 📑 **Extraction** | PyMuPDF (PDF), `python-docx` (DOCX), native `.xlsx` workbook parser, plain text / Markdown / HTML |
| 🐳 **Deployment** | Multi-stage Docker image, Docker Compose, health checks, persistent volumes |
| 🧪 **Testing** | `pytest` (20 tests), TypeScript strict typecheck, production build |

---

<a id="architecture"></a>

## 🏗️ Architecture at a Glance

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
single container exposes the SPA at `/` and the API at `/api`.

📘 **Further reading**

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — request flows and the data model
- [`docs/API.md`](docs/API.md) — endpoint reference
- [`docs/REQUIREMENTS.md`](docs/REQUIREMENTS.md) — Group 09 brief mapping
- [`docs/MASTER_PROMPT.md`](docs/MASTER_PROMPT.md) — project specification

---

<a id="quick-start"></a>

## 🚀 Quick Start

### 📋 Requirements

- 🐍 Python **3.11+**
- 🟢 Node.js **20+** and npm
- 🐘 Optional: PostgreSQL 14+, ChromaDB / sentence-transformers for semantic retrieval
- 🐳 Optional: Docker for container deployment

### 1️⃣ Backend

```bash
cp .env.example .env          # optional: defaults work without edits
python3 -m venv backend/.venv
backend/.venv/bin/pip install -r backend/requirements.txt

cd backend
.venv/bin/python -m uvicorn app.main:app --reload --port 8000
```

🌐 **Local URLs**

- API: <http://127.0.0.1:8000>
- Interactive docs: <http://127.0.0.1:8000/docs>
- Health check: <http://127.0.0.1:8000/api/health>

On first start ALEXA creates the SQLite database and storage folders, seeds the nine
knowledge collections and creates the local demo profile (`student@alexa.local`,
administrator role). No password is needed while `AUTH_REQUIRED=false`.

### 2️⃣ Frontend

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open <http://127.0.0.1:5173>. Vite proxies `/api`, `/docs`, `/redoc` and
`/openapi.json` to the backend, so cookies and streaming work without CORS setup.

### 3️⃣ Production-Style Single Origin (Optional)

```bash
cd frontend && npm run build && cd ..
cd backend && .venv/bin/python -m uvicorn app.main:app --port 8000
```

Open <http://127.0.0.1:8000>. FastAPI serves `frontend/dist` and falls back to
`index.html` for client-side routes.

### 🧠 Optional Semantic Embeddings / ChromaDB

```bash
backend/.venv/bin/pip install -r backend/requirements-ai.txt
```

Restart the backend. `EMBEDDING_PROVIDER=auto` and `VECTOR_STORE=auto` will now use
sentence-transformers and ChromaDB. Existing documents must be re-indexed to use the
new embedding space (open **Knowledge → Re-index**).

---

<a id="accounts"></a>

## 🔐 Accounts & Authentication

Accounts use a **username + password** — no email address is requested.

- 📝 **Register:** visit `/register` or **Settings → Account & security → Create account**.
- 🔑 **Sign in:** visit `/login`.
- 🛡️ **Security:** passwords are hashed with PBKDF2-SHA256 and sessions are opaque, HTTP-only cookies.
- 🔒 **Require auth:** set `AUTH_REQUIRED=true` to require sign-in for every request; the app then shows the account screen automatically.

---

<a id="configuration"></a>

## ⚙️ Configuration

Copy `.env.example` to `.env` in the repository root. Every value is optional.

### 🖥️ Application & Storage

| Variable | Default | Purpose |
| --- | --- | --- |
| `ENVIRONMENT` | `development` | Runtime label shown in health and settings. |
| `DEBUG` | `true` | Debug logging / development conveniences. |
| `CORS_ORIGINS` | local Vite origins | Comma-separated allowed origins. |
| `STORAGE_DIR` | `<repo>/storage` | Uploads, extracted text, SQLite, vectors. |
| `MAX_UPLOAD_MB` | `25` | Per-file upload limit. |
| `DATABASE_URL` | SQLite in `storage/` | SQLAlchemy URL; `postgresql+psycopg://…` for Postgres. |

### 🔐 Authentication, Demo Profile & Bootstrap

| Variable | Default | Purpose |
| --- | --- | --- |
| `AUTH_REQUIRED` | `false` | Require a session cookie for every request. Signup is username + password; no email needed. |
| `SESSION_TTL_DAYS` | `14` | Session lifetime. |
| `DEMO_EMAIL` / `DEMO_USERNAME` | `student@alexa.local` / `student` | Local demo profile identity. |
| `DEMO_DISPLAY_NAME` / `DEMO_ROLE` | `Local Student` / `administrator` | Local demo profile display name and role. |
| `BOOTSTRAP_USERNAME` / `BOOTSTRAP_PASSWORD` | — | Optional account created on startup (idempotent; existing users are not overwritten). |
| `BOOTSTRAP_DISPLAY_NAME` / `BOOTSTRAP_ROLE` | — / `administrator` | Profile name and role for the bootstrap account. |

### 🤖 AI Providers

| Variable | Default | Purpose |
| --- | --- | --- |
| `LLM_PROVIDER` | `none` | `none`, `auto`, `huggingface`, `openai`, `gemini`, `groq`, `ollama`. |
| `LLM_TEMPERATURE` | `0.35` | Sampling temperature. |
| `LLM_MAX_TOKENS` | `1200` | Maximum response length. |
| `LLM_TIMEOUT_SECONDS` | `90` | Provider request timeout. |
| `HF_TOKEN` / `HF_MODEL` | — / `mistralai/Mistral-7B-Instruct-v0.3` | Hugging Face Inference Providers (open models). |
| `OPENAI_API_KEY` / `OPENAI_MODEL` | — / `gpt-4o-mini` | OpenAI or compatible gateway (`OPENAI_BASE_URL` overrides the endpoint). |
| `GEMINI_API_KEY` / `GEMINI_MODEL` | — / `gemini-3.5-flash-lite` | Google Gemini (sent as `x-goog-api-key`). |
| `AI_PROXY_URL` | — | Optional explicit HTTP(S) proxy for outbound AI provider calls (embeddings + LLM). In Docker Compose use `DOCKER_AI_PROXY_URL`. |
| `GROQ_API_KEY` / `GROQ_MODEL` | — / `llama-3.3-70b-versatile` | Groq. |
| `OLLAMA_BASE_URL` / `OLLAMA_MODEL` | `localhost:11434` / `llama3.1` | Local Ollama. |

### 🔎 Embeddings, Retrieval & Vector Store

| Variable | Default | Purpose |
| --- | --- | --- |
| `EMBEDDING_PROVIDER` | `auto` | `auto`, `hash`, `sentence-transformers`, `openai`, `gemini`. |
| `EMBEDDING_MODEL` | `all-MiniLM-L6-v2` | Local sentence-transformers model. |
| `OPENAI_EMBEDDING_MODEL` | `text-embedding-3-small` | OpenAI embedding model. |
| `GEMINI_EMBEDDING_MODEL` / `GEMINI_EMBEDDING_DIMENSIONS` | `gemini-embedding-001` / `768` | Gemini embeddings through the OpenAI-compatible endpoint. |
| `HASH_EMBEDDING_DIMENSIONS` | `512` | Deterministic local baseline embeddings. |
| `VECTOR_STORE` | `auto` | `auto`, `chroma`, `json`. |
| `RETRIEVAL_TOP_K` | `6` | Passages retrieved per question. |
| `CHUNK_SIZE` / `CHUNK_OVERLAP` | `900` / `150` | Ingestion chunking. |
| `MIN_RELEVANCE` | `0.12` | Abstention threshold. |

### 📚 Official Corpus

| Variable | Default | Purpose |
| --- | --- | --- |
| `AUTO_IMPORT_CORPUS` | `false` | Index the bundled workbook on startup when not already indexed at the same size. |
| `CORPUS_FILE` | root workbook or `/app/corpus/…` | Path to the official workbook to import. |
| `CORPUS_TITLE` / `CORPUS_COLLECTION` | `AU Islamabad Complete Guide` / `general` | Knowledge document title and collection slug. |
| `CORPUS_SOURCE_URL` / `CORPUS_SOURCE_AUTHORITY` / `CORPUS_VERSION` | `https://www.au.edu.pk/` / official AU sources / `2026-12-15` | Citation metadata stored with the corpus. |

> [!IMPORTANT]
> Provider keys are read only from the environment. They are never exposed to the
> browser or written to logs.

---

<a id="live-ai"></a>

## 🤖 Enabling Live AI Answers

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

The health endpoint and **Settings → System & AI status** report which provider and
model are actually active. If a provider is configured but unreachable, the chat
shows an error with a retry action; it does not silently fall back to a canned answer.

> [!TIP]
> Gemini's free tier counts every input text against its embeddings-per-minute quota.
> The embedding client retries HTTP 429 responses after the delay the provider asks
> for, so a first-time corpus import can take one to two minutes without failing.

---

<a id="corpus"></a>

## 📚 Official Corpus & First-Run Setup

Set these in the gitignored `.env` (see `.env.example` for values):

```dotenv
AUTH_REQUIRED=true
BOOTSTRAP_USERNAME=your-username
BOOTSTRAP_PASSWORD=your-password
AUTO_IMPORT_CORPUS=true
```

On startup ALEXA creates the account if it does not exist and imports
`AU_Islamabad_Complete_Guide.xlsx` into the `general` collection (34 worksheets →
34 pages, 242 chunks, source metadata from `CORPUS_*`). Re-running startup skips the
import when the indexed workbook has the same size, and retries automatically if a
previous attempt failed. Never commit `.env` or real credentials.

### 🧭 Grounding Answers in Official Material

1. 🔑 Sign in as an administrator (local mode gives the demo profile that role, or use the account from `BOOTSTRAP_USERNAME` / `BOOTSTRAP_PASSWORD`).
2. 📂 Open **Knowledge** and choose a collection (e.g. University Policies).
3. 📤 Upload official PDF/DOCX/XLSX/TXT/MD/HTML files, adding source authority and version metadata.
4. ⏳ Wait for indexing, then ask a question. Sources with page numbers appear beneath the answer.

The repository ships `AU_Islamabad_Complete_Guide.xlsx` in the project root as the
official reference workbook. With `AUTO_IMPORT_CORPUS=true` it is indexed on first
startup; without that flag the knowledge library starts empty so operators can
choose what to ingest. The application never invents university facts: answers are
limited to indexed passages and abstain when retrieval finds nothing relevant.

### 🎓 Official Document Metadata (Current Corpus)

| Field | Value |
| --- | --- |
| 📘 Title | `AU Islamabad Complete Guide` |
| 🗂️ Collection | `general` |
| 🌐 Source URL | <https://www.au.edu.pk/> |
| 🏛️ Authority | Air University official sources (au.edu.pk, webdata.au.edu.pk, Academic Regulations PDF) |
| 🏷️ Version | `2026-12-15` |
| 📑 Indexed size | 34 pages / 242 chunks |
| 🤖 Model stack | `gemini-3.5-flash-lite` + `gemini-embedding-001` (768-d) |

---

<a id="evaluation"></a>

## 📊 Course Requirements & Evaluation

The Group 09 brief maps to this build in [`docs/REQUIREMENTS.md`](docs/REQUIREMENTS.md),
including the 30-page coverage meter, the 40-question evaluation harness and the
prompting-strategy comparison.

```bash
cd backend
.venv/bin/python evaluation/run_evaluation.py --strategies all --out evaluation/results.csv
# add correct/partial/hallucinated labels to results.csv
.venv/bin/python evaluation/score_evaluation.py evaluation/results.csv
```

### 📈 Evaluation Results — 15 December 2026

Completed evaluation evidence lives in `backend/evaluation/`:

- 📝 **`questions.jsonl`** — 40 questions with references copied from `AU_Islamabad_Complete_Guide.xlsx`; **29 answerable** and **11 unanswerable** (6 not covered by the workbook: q07, q08, q13, q22, q26, q27, plus refusal probes q36–q40).
- 📊 **`results.csv`** — 120 answers (40 × zero-shot, few-shot, instruction) with verdicts, retrieved sources and labels. Run against the Docker stack at `http://127.0.0.1:8000` with account `haseeb`; **0 errors** after rerunning 6 transient Gemini HTTP 500 responses.
- 🗒️ **`labelling_notes.md`** — label rubric and rationale for notable labels.

Configuration: chat model `gemini-3.5-flash-lite`, embeddings `gemini-embedding-001`
(768-d), corpus version `2026-12-15`, 34 pages / 242 chunks.

| Strategy | Correct ✅ | Partial 🟡 | Hallucinated ❌ | Refusal accuracy 🛡️ | Retrieval hit 🎯 |
| --- | ---: | ---: | ---: | ---: | ---: |
| zero-shot | 29 | 11 | 0 | 10/11 | 29/29 |
| few-shot | 30 | 9 | 1 | 9/11 | 29/29 |
| instruction | 28 | 12 | 0 | 9/11 | 29/29 |
| **Total (n=120)** | **87** | **32** | **1** | — | — |

**Key findings**

- 🚨 The single hallucination is **few-shot q04**, which claims NAT/SAT-I/II are accepted alternatives to the AU-CBT whereas the workbook FAQ #26 says holders still need the AU-CBT.
- 🎯 All strategies retrieved the workbook on every answerable question.
- ⚠️ The main weakness is over-answering or failing to clearly abstain on questions the workbook does not cover (notably q13 and q22), and missing the FAQ #27 result-recheck answer on q21.

> [!TIP]
> Prompting strategy (**zero-shot**, **few-shot**, **instruction**) and answer language
> (**auto**, **English**, **Urdu**) are selectable in **Settings → Companion**.

---

<a id="postgresql"></a>

## 🐘 PostgreSQL & Migrations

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

<a id="docker"></a>

## 🐳 Docker

A multi-stage image builds the frontend and runs FastAPI as a non-root user.
`docker-compose.yml` adds PostgreSQL and persistent volumes.

```bash
# Optional but recommended for any shared deployment:
export POSTGRES_PASSWORD="$(openssl rand -hex 16)"

docker compose up --build
```

Open <http://localhost:8000>. Data survives restarts in the `alexa-storage` and
`alexa-postgres` volumes.

- 📦 Compose reads the root `.env`. The live Gemini key, `LLM_PROVIDER`, `EMBEDDING_PROVIDER`, bootstrap account and `AUTO_IMPORT_CORPUS` values are passed into the container, and the workbook is copied into the image at `/app/corpus/AU_Islamabad_Complete_Guide.xlsx`.
- 🌐 If outbound AI calls inside the container need a proxy, set `DOCKER_AI_PROXY_URL` in `.env` (for example `http://host.docker.internal:8899`); Compose maps it to `AI_PROXY_URL` in the container. `AI_PROXY_URL` in `.env` is for local (non-Docker) runs.
- 🧠 Build with semantic retrieval using local models: `INSTALL_AI=true docker compose build` (the default live Gemini setup needs no extra AI packages because it uses the JSON vector store and API embeddings).
- 🔒 Put the app behind HTTPS before setting `AUTH_REQUIRED=true` for a public deployment; session cookies are marked `Secure` automatically when the request arrives over HTTPS.
- ⏳ First startup indexes the workbook into the `general` collection; the container becomes healthy once indexing finishes.
- 🔓 The compose defaults keep `AUTH_REQUIRED=false` when `.env` does not override it. A production `.env` sets it to `true` to exercise the sign-in/registration screen and account-scoped data.

To run without Compose:

```bash
docker build -t alexa .
docker run --rm -p 8000:8000 -v alexa-storage:/app/storage alexa
```

---

<a id="publishing"></a>

## 🌐 Publishing Online

### ⚡ Option A — Quick Public Demo Link

With the Docker stack running locally on port 8000:

```bash
brew install cloudflared
cloudflared tunnel --url http://localhost:8000
```

Cloudflare prints a temporary `https://<random>.trycloudflare.com` URL. Keep your Mac
awake and the stack running while sharing it. The URL changes each time you restart the
tunnel.

### 🌍 Option B — Permanent VPS Deployment

1. 🖥️ Create an Ubuntu 24.04 VPS (~2 GB RAM) and point your domain’s **A record** to its IP.
2. 🐳 Install Docker, Compose and Caddy:

   ```bash
   apt update && apt install -y docker.io docker-compose-plugin caddy
   systemctl enable --now docker
   ```

3. 📤 Copy the project to the server (excluding local secrets, dependencies and storage):

   ```bash
   rsync -avz --exclude '.venv' --exclude 'node_modules' --exclude 'storage' \
     --exclude '.env' --exclude 'frontend/dist' \
     "./" root@YOUR_SERVER_IP:/opt/alexa/
   ```

4. ⚙️ Create `/opt/alexa/.env` with production values:

   ```dotenv
   ALEXA_PORT=127.0.0.1:8000
   CORS_ORIGINS=https://alexa.yourdomain.com
   AUTH_REQUIRED=true
   POSTGRES_PASSWORD=<long-random-password>

   BOOTSTRAP_USERNAME=haseeb
   BOOTSTRAP_PASSWORD=<your-password>
   BOOTSTRAP_DISPLAY_NAME=Haseeb
   BOOTSTRAP_ROLE=administrator

   LLM_PROVIDER=gemini
   GEMINI_API_KEY=<your-gemini-key>
   GEMINI_MODEL=gemini-3.5-flash-lite
   EMBEDDING_PROVIDER=gemini
   AUTO_IMPORT_CORPUS=true
   ```

5. 🚀 Start the stack and wait until healthy (first workbook indexing can take 1–2 minutes):

   ```bash
   cd /opt/alexa
   docker compose up -d --build
   curl http://127.0.0.1:8000/api/health
   ```

6. 🔐 Put HTTPS in front with Caddy — edit `/etc/caddy/Caddyfile`:

   ```caddyfile
   alexa.yourdomain.com {
       reverse_proxy 127.0.0.1:8000
   }
   ```

   Then reload Caddy and open the firewall:

   ```bash
   systemctl reload caddy
   ufw allow OpenSSH
   ufw allow 80,443/tcp
   ufw enable
   ```

Visit `https://alexa.yourdomain.com` and sign in with your bootstrap account. Caddy
obtains and renews the HTTPS certificate automatically.

> [!WARNING]
> Never commit `.env`, expose port 8000 directly to the internet, or share the Gemini
> API key. Use a strong `POSTGRES_PASSWORD` and change the initial account password
> before wide public use.

---

<a id="testing"></a>

## 🧪 Testing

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

✅ **Current status:** 20 backend tests passing; frontend typecheck and production build passing.

📘 The API contract is also browsable at `/docs` while the backend is running.

---

<a id="project-structure"></a>

## 📁 Project Structure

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
│   ├── evaluation/          # 40-question harness, references, results and notes
│   │   ├── questions.jsonl
│   │   ├── results.csv
│   │   ├── labelling_notes.md
│   │   ├── run_evaluation.py
│   │   └── score_evaluation.py
│   ├── migrations/          # Alembic environment and revisions
│   ├── tests/               # 20 integration/unit tests
│   ├── alembic.ini
│   ├── requirements.txt
│   └── requirements-ai.txt
├── frontend/
│   ├── public/
│   │   ├── avatars/         # female/male portraits + circular alpha cuts + SVG fallback
│   │   └── logo/au-logo.jpeg # supplied AU crest, unmodified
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
│   ├── REQUIREMENTS.md
│   └── MASTER_PROMPT.md
├── storage/                 # runtime data (gitignored)
├── AU_Islamabad_Complete_Guide.xlsx  # official RAG corpus
├── .env.example
├── Dockerfile
├── docker-compose.yml
└── README.md
```

---

<a id="design-system"></a>

## 🎨 Design System

The interface is built on the fixed Air University palette:

| Token | Hex | Use |
| --- | --- | --- |
| 🔵 **Navy** | `#243A64` | Primary actions, user bubbles, crest tile |
| 🩵 **Denim** | `#5375A4` | Accents, focus rings, gradients |
| 🪻 **Periwinkle** | `#B3C1DF` | Soft borders and secondary surfaces |
| 🧊 **Glacier** | `#BCD4EB` | Highlights, dark-mode accents |
| 🍑 **Peach** | `#FADAD0` | Warm status accents and development-mode chips |

Glass surfaces combine translucent fills, blurred backdrops and soft navy shadows.
The palette remains recognisable in both themes. Motion is centralised in CSS variables
so the **Animation** preference can reduce or disable transitions without changing
layout. Typography uses **Sora** for display and **Inter** for body text, both bundled
locally.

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

<a id="privacy"></a>

## 🔒 Privacy, Safety & Honesty

- 🚫 **No fabricated university information.** With an empty knowledge library or no AI provider, ALEXA says so. Retrieved answers include citations; low-relevance matches are discarded.
- 🏠 **Local by default.** Conversations, uploads and vectors stay in `storage/` on the machine running the backend. Nothing is sent to an AI provider unless one is explicitly configured.
- 👤 **Scoped data.** Queries are filtered by the acting user; document access is ownership-checked; knowledge management requires an administrator.
- 🛡️ **Upload safety.** Files are validated by extension and signature, size-limited, stored under generated IDs, served with `nosniff` and never executed.
- 🧹 **Privacy controls.** Export or permanently delete conversations, documents, saved answers and feedback from Settings.
- 🔐 **Session security.** Passwords use PBKDF2-SHA256 with per-user salts; sessions are opaque random tokens stored hashed, delivered as HTTP-only, SameSite=Lax cookies, and marked Secure over HTTPS.

---

<a id="limitations"></a>

## ⚠️ Known Limitations

- 🧪 The demo mode is intentionally not a language model. It will not answer academic questions until a provider is configured.
- 🔎 The bundled hash embedder is a deterministic lexical baseline. Install `requirements-ai.txt` for semantic retrieval; re-index existing documents afterwards.
- 📄 PDF extraction depends on text-bearing PDFs. Scanned documents require OCR, which is not bundled.
- 🏛️ Knowledge uploads are administratively controlled; there is no public moderation workflow or institutional SSO integration in this repository.
- 🖼️ Browser screenshots/interaction tests are not part of the automated suite; API integration tests, TypeScript strict checking and the production build are.

---

<div align="center">

**ALEXA** · Air University Learning &amp; EXploration Assistant

<sub>Built for the Air University community · Group 09 course project</sub>

</div>
