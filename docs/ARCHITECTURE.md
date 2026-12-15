# ALEXA Architecture

> Air University Learning & EXploration Assistant — technical design

This document explains how the React frontend, FastAPI backend, persistence layer and
retrieval pipeline fit together, and why the important boundaries are where they are.

---

## 1. System overview

ALEXA is a single-repository, two-tier application:

| Tier | Technology | Responsibility |
| --- | --- | --- |
| Browser | React 19, TypeScript, Vite, Tailwind, Framer Motion, Zustand, React Router | Rendering, local UI state, SSE consumption, optimistic interactions |
| API | FastAPI, SQLAlchemy 2, Pydantic 2, SSE | Auth, chat orchestration, persistence, document extraction, RAG, exports |
| Data | SQLite or PostgreSQL | Users, sessions, conversations, messages, documents, knowledge metadata, feedback, saved items, retrieval logs |
| Vectors | ChromaDB or JSON file store | Chunk embeddings + metadata for similarity search |
| AI | Gemini (live default) / Hugging Face / OpenAI / Groq / Ollama (all optional) | Live answer generation and optional API embeddings; none is required for the app to run in development mode |

In production the API also serves the compiled SPA, giving one origin and one port.
During development Vite proxies `/api`, `/docs`, `/redoc` and `/openapi.json` to the
FastAPI server, which keeps cookies same-origin and avoids CORS surprises.

```text
Browser ──HTTP(S)──► FastAPI router ──► service modules ──► SQLAlchemy ──► DB
   │                      │                    │
   │◄──── SSE events ─────┘                    ├──► embeddings provider
   │                                           └──► vector store
   └── multipart upload ──► extraction (PyMuPDF / python-docx / stdlib XLSX) ──► storage/
```

---

## 2. Backend modules

| Module | Responsibility |
| --- | --- |
| `config.py` | Pydantic Settings; reads root `.env`, resolves storage paths, exposes provider/configuration state |
| `database.py` | Engine creation, SQLite PRAGMAs, session factory, table creation, first-run seeding |
| `models.py` | SQLAlchemy mappings for all persistent entities |
| `schemas.py` | Request/response contracts with UTC timestamp serialisation |
| `auth.py` | PBKDF2 password hashing, opaque session tokens, cookie handling, `get_current_user`, `require_admin` |
| `llm.py` | Provider registry, prompt construction, history bounding, streaming adapters, honest unconfigured reply |
| `embeddings.py` | Embedding provider selection (`openai`, `gemini`, `sentence-transformers`, `hash`) |
| `bootstrap.py` | Idempotent startup provisioning: bootstrap account + auto-import of the official `.xlsx` corpus |
| `rag.py` | Page-aware extraction (PDF, DOCX, XLSX worksheets, HTML, text), chunking, JSON/Chroma stores, ingestion, retrieval, relevance scoring, source formatting, retrieval logging |
| `documents.py` | Personal library upload, validation, extraction, preview, file serving, folder operations, attachment context |
| `knowledge.py` | Collections, administrator ingestion, indexing, file access, search, overview |
| `chat.py` | Conversation CRUD, streaming chat, regeneration/retry, feedback |
| `routes.py` | Health, stats, preferences, saved items, exports, privacy deletion, user summary |
| `main.py` | App factory/lifespan (init DB → bootstrap account/corpus), CORS, security headers, exception shaping, static SPA serving |

### Streaming ownership of database sessions

FastAPI closes request-scoped dependencies after the response headers are sent. A
streaming generator that keeps using the request's `Session` would therefore fail.
`chat.py` solves this by:

1. Persisting the user message and computing retrieval/history **before** returning the
   `StreamingResponse`.
2. Capturing plain scalar values (IDs, names, prompt fragments) into the generator.
3. Opening a fresh `SessionLocal()` inside `_persist_assistant()` when the assistant
   message is written.

This also makes cancellation safe: the generator catches `asyncio.CancelledError`,
persists the partial text with `meta.stopped = true`, and re-raises.

---

## 3. Request flows

### 3.1 Streaming a chat reply

```text
POST /api/chat {message, conversation_id?, attachment_ids?, category?}
  │
  ├─ authenticate (session cookie or local demo profile)
  ├─ load or create conversation, persist user message
  ├─ load last 20 messages as bounded history
  ├─ if indexed knowledge exists: embed query → vector search → threshold → sources
  ├─ build system prompt (style, knowledge block, attachment block, honesty rules)
  └─ StreamingResponse (text/event-stream)
        event: meta   {conversation, user_message, mode, provider, model, sources}
        event: delta  {text}            … repeated
        event: done   {conversation, message}
        event: error  {message, partial?, message_id?}
```

The frontend parser in `services/api.ts` buffers by SSE block, tolerates chunk splits,
and reports a stream that ends without `done`/`error` as an incomplete answer. The chat
store keeps a placeholder assistant message while deltas arrive, then replaces it with
the persisted message on `done`.

### 3.2 Regeneration and retry

`POST /api/messages/{id}/regenerate` supports two cases:

- **Assistant message**: only the latest assistant reply may be regenerated. The old
  reply is deleted after its preceding user message, history and attachments are
  captured, then a new stream starts.
- **User message**: used when a request failed before producing an answer. Only the
  latest user message may be retried; trailing assistant messages (including partial
  output) are removed so the thread does not accumulate duplicates.

The frontend's retry path uses this endpoint when a `meta` event provided a user message
ID, and otherwise re-sends the original draft.

### 3.3 Document ingestion (personal library)

```text
multipart upload → signature + extension validation → generated storage path
                 → extract text (PyMuPDF / python-docx / decode)
                 → processing_status = ready | failed (+ error message)
```

Personal documents are not added to the shared knowledge vector index. They are only
used when explicitly attached to a chat, where `attachment_context()` verifies ownership,
reads extracted text, and `build_attachments_block()` inserts a bounded excerpt into the
system prompt.

### 3.4 Knowledge ingestion (RAG)

```text
admin upload → KnowledgeDocument(indexing_status=not_indexed)
             → background worker thread: ingest_document()
                 → extract pages (each XLSX worksheet becomes one page)
                 → chunk (size/overlap) → embed (Gemini/OpenAI/etc. with 429 retry)
                 → replace vectors for the document
                 → insert KnowledgeChunk rows
                 → indexing_status=indexed (+ chunk/page counts)
```

Failure is persisted (`failed` + human-readable reason) rather than swallowed, so the
Knowledge UI can explain scanned-PDF or provider problems. Re-indexing replaces the
previous chunk rows and vectors atomically from the reader's perspective.

### 3.5 Retrieval and abstention

1. Embed the query using the configured provider.
2. Query the vector store for `max(top_k * 3, 12)` candidates, optionally filtered by
   collection.
3. Hydrate candidates from `KnowledgeChunk`, requiring `indexing_status = indexed`.
4. Combine vector similarity (85%) with lexical overlap (15%). The lexical component
   stabilises the deterministic hash embedder and favours exact terminology.
5. Drop anything below `MIN_RELEVANCE`; sort and keep `top_k`.
6. Format citations with document title, category, page, version, authority and excerpt.
7. Log the retrieval event for diagnostics (query, chunk IDs, scores, conversation).

If no candidate clears the threshold, the answer path receives no knowledge block. The
system prompt instructs the model to say the material is not available instead of
guessing.

---

## 4. Data model

```text
User 1──1 UserPreference
User 1──* Conversation 1──* Message 1──* Feedback
User 1──* Document
User 1──* SavedItem ──1 Message
User 1──* AuthSession
User 1──* RetrievalLog

KnowledgeCollection 1──* KnowledgeDocument 1──* KnowledgeChunk
```

Key choices:

- **String UUID primary keys** rather than auto-increment integers: safe to expose in
  URLs, portable across SQLite/Postgres, and generated in application code.
- **JSON columns** for message metadata (sources, attachment names, demo/live mode,
  errors, stopped flag) and chunk metadata. SQLAlchemy maps these to native JSON types
  where available and text on SQLite.
- **Timestamps in UTC** with a custom serialiser that appends `Z`, so browser date
  parsing is unambiguous.
- **Explicit ownership filters** on every query touching conversations, documents,
  saved items and feedback. Knowledge management additionally requires the
  `administrator` role.
- **No password field for the demo profile.** It exists only for local mode; real
  accounts created through registration always have a PBKDF2 hash.

### Vector store

`JsonVectorStore` writes `storage/vector_store/embeddings.json` with records containing
id, vector, metadata and document text. It computes cosine similarity in Python and is
adequate for a few thousand chunks. `ChromaVectorStore` uses a persistent Chroma
collection with metadata filtering. Selection is automatic (`auto`) or forced with
`VECTOR_STORE`.

The vector record ID is the `KnowledgeChunk.id`, so a database query is always the
authority on whether a chunk is still valid and indexed.

---

## 5. Authentication and authorisation

Two modes share one code path:

| Mode | Behaviour |
| --- | --- |
| `AUTH_REQUIRED=false` (default) | Anonymous requests resolve to the seeded demo profile. The SPA opens directly into a private workspace. |
| `AUTH_REQUIRED=true` | A valid session cookie is mandatory. The SPA shows the sign-in/registration screen. |

- Passwords: PBKDF2-HMAC-SHA256, 390,000 iterations, 16-byte random salt, constant-time
  comparison.
- Sessions: a 48-byte URL-safe random token is returned to the browser; only its SHA-256
  hash is stored. Expired sessions are revoked on use.
- Cookies: HTTP-only, SameSite=Lax, `Secure` when the request arrives over HTTPS,
  bounded by `SESSION_TTL_DAYS`.
- Roles: `student` and `administrator`. Only administrators may create/update/delete
  collections, upload/index knowledge documents, or access knowledge source files.
- Registration always creates a student account. In a locked-down deployment, promote
  administrators through an explicit database/ops step (or set `DEMO_ROLE` before the
  demo profile is first seeded).

The development security header middleware adds `X-Content-Type-Options`,
`X-Frame-Options`, `Referrer-Policy` and a restrictive `Permissions-Policy` to all
responses.

---

## 6. Frontend architecture

### Routing

```text
/                     Home (greeting, suggestions, composer)
/chat/:conversationId  Streaming conversation
/history               All conversations, pin/rename/delete
/documents             Personal library
/documents/:id         PDF.js or extracted-text reader
/knowledge             Collections, documents, indexing, search
/saved                 Saved assistant answers
/settings              Appearance, companion, system status, data controls
*                      Not found
```

`AppShell` owns the sidebar, top bar, background and toaster. It also bootstraps
appearance, preferences and system status, and swaps in `AuthGate` when the API reports
that authentication is required.

### State boundaries

| Store | Contents | Persistence |
| --- | --- | --- |
| `chatStore` | conversations, current thread, streaming placeholder, retry metadata, feedback/save actions | Server (database); in-memory stream state |
| `preferencesStore` | appearance/companion preferences and optimistic updates | Server |
| `systemStore` | health, stats, current user, auth-required flag | Server |
| `uiStore` | sidebar/mobile drawer, theme/motion/glass/text scale, toasts | `localStorage` (UI-only), with server preferences taking precedence |

The chat store guards against stale streams with a monotonically increasing nonce and an
`AbortController`. Deltas from an aborted or superseded request are ignored. On stop, it
reloads the persisted thread so the server's partial/stopped state wins.

### API client

`services/api.ts` centralises:

- JSON requests with consistent error extraction from FastAPI validation payloads.
- A hand-written SSE parser (fetch + `ReadableStream`) because the browser
  `EventSource` cannot POST bodies or send custom cancellation.
- XHR-based uploads so progress can be displayed.
- Authenticated blob downloads for exports, preserving the server filename.
- Cookie credentials on every request (`credentials: 'include'`).

### Design system

`styles/index.css` defines CSS variables for the five brand colours, semantic surface
tokens, glass blur/transparency levels, spacing, focus states, markdown and PDF viewer
styles. Theme (`data-theme`), motion (`data-motion`), glass (`data-glass`) and text scale
(`data-text-scale`) are set on `<html>`, so preferences apply instantly and survive
navigation. Motion respects `prefers-reduced-motion` as well as the explicit preference.

Components are split into layout, chat, documents, knowledge, auth and generic UI
primitives. Pages own data loading and error/empty/skeleton states; presentational
components receive typed props.

The companion avatar (`components/avatar/AlexaAvatar.tsx`) is a CSS 3D rig rather than
a WebGL scene: the wrapper sets `perspective`, pointer position writes
`--avatar-tilt-x/y` and `--avatar-shift-x/y`, and the float keyframes combine those
variables with a gentle bob. A breathing scale on the portrait, a rotating conic halo
masked to a thin rim and a translucent glass edge complete the depth cue. Assets are the
project owner's supplied portraits, cropped to circular alpha and exported as
WebP → PNG → SVG fallbacks; the animation runs only for large avatars or active
thinking/responding states.

---

## 7. Failure handling

| Failure | Behaviour |
| --- | --- |
| No LLM configured | Honest demo reply describing mode and knowledge-base status; no invented facts |
| Provider error mid-stream | SSE `error` event; partial text persisted only if non-empty and marked partial; UI offers retry |
| Client stops generation | Request aborted; server persists partial text with `stopped` metadata; UI reconciles and labels it |
| Vector store unavailable | Retrieval returns no results (logged), chat continues without knowledge |
| Unsupported/corrupt upload | 422 with a clear message; failed extraction recorded on the document |
| Duplicate/oversized/invalid knowledge upload | Validation before storage or a failed indexing state with reason |
| Expired session | 401; SPA shows the auth gate on the next bootstrap/focus check |
| Unexpected server exception | Logged with traceback; generic 500 JSON, never a leaked stack trace |

---

## 8. Extension points

- **New LLM provider**: implement the provider interface in `llm.py` (name, model,
  `stream(history, system_prompt)`) and register it in the factory.
- **New embedding provider**: implement `embed_documents` / `embed_query` and add
  selection logic in `embeddings.py`.
- **Different vector database**: implement the small store interface
  (`upsert`, `delete_ids`, `delete_document`, `query`) and update `get_vector_store()`.
- **New document type**: extend allowed extensions/media types, extraction in `rag.py`,
  and the file icon map in `DocumentsPage`.
- **Background processing**: knowledge ingestion currently uses a threadpool; for large
  corpora, replace `run_in_threadpool(ingest_document, …)` with a durable queue
  (Celery/RQ/Arq) without changing the API contract.
- **Institutional integration**: mount the app behind SSO, map identity provider claims
  to `User`, and keep the existing session/ownership model.

---

## 9. Deployment topology

```text
            TLS / reverse proxy
                    │
        ┌───────────▼───────────┐
        │  ALEXA container      │
        │  uvicorn :8000        │
        │  /        → SPA dist  │
        │  /api     → FastAPI   │
        │  /docs    → OpenAPI   │
        └───────┬───────┬───────┘
                │       │
        ┌───────▼──┐  ┌─▼──────────────────────┐
        │ Postgres │  │ storage volume         │
        │          │  │ uploads / vectors / db │
        └──────────┘  └────────────────────────┘
```

The container runs as a non-root user, exposes a healthcheck against `/api/health`, and
keeps all mutable data under `/app/storage` and PostgreSQL. The frontend is built in a
separate stage and copied in, so no Node runtime ships in production.
