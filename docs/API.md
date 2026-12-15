# ALEXA API Reference

Base URL: `http://127.0.0.1:8000`  
API prefix: `/api`  
Interactive schema: `/docs` (Swagger UI) or `/openapi.json`

All timestamps are ISO-8601 UTC strings ending in `Z`. All endpoints are JSON unless
noted. Requests are scoped to the acting user; knowledge management requires an
administrator.

---

## Authentication

With `AUTH_REQUIRED=false` (the development default), every request is attributed to the
seeded local demo profile and no cookie is needed.

With `AUTH_REQUIRED=true`, authenticate first; the returned `Set-Cookie` is HTTP-only.
Send it on subsequent requests (`credentials: 'include'` or a cookie jar).

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/api/auth/register` | Create a username/password account and start a session |
| `POST` | `/api/auth/login` | Start a session with username + password |
| `POST` | `/api/auth/logout` | Revoke the current session and clear the cookie |
| `GET` | `/api/auth/me` | Current user profile (falls back to the demo profile in local mode) |
| `GET` | `/api/auth/session` | Whether this browser has a real session; never falls back |

```http
POST /api/auth/login
Content-Type: application/json

{ "username": "ayesha.k", "password": "correct horse battery staple" }
```

```json
{
  "id": "usr_…",
  "username": "student",
  "email": "student@alexa.local",
  "display_name": "Local Student",
  "role": "administrator",
  "created_at": "2026-01-04T09:15:00Z"
}
```

Registration only requires a username and password:

```json
{
  "username": "ayesha.k",
  "password": "at-least-8-characters",
  "display_name": "Ayesha Khan"
}
```

`display_name` and `email` are optional. When email is omitted the server stores a
unique internal address (`<username>@users.alexa.local`); the UI never asks for it.

Registration always creates a `student`. The seeded demo profile has a role configured
by `DEMO_ROLE` (administrator by default) and no password.

```http
GET /api/auth/session
```

```json
{ "authenticated": true, "auth_required": false, "user": { "username": "ayesha.k", "…": "…" } }
```

---

## Errors

FastAPI validation errors use the standard `detail` array. Service errors use a single
human-readable string:

```json
{ "detail": "Unsupported file type '.exe'. Allowed: .pdf, .docx, .txt, .md, .markdown, .html, .htm." }
```

| Status | Meaning |
| --- | --- |
| 400 | Invalid state (e.g. regenerating a non-latest reply) |
| 401 | Session required/expired, or invalid credentials |
| 403 | Administrator role required |
| 404 | Resource not found or not owned by the caller |
| 409 | Username already registered |
| 413 | Upload exceeds `MAX_UPLOAD_MB` |
| 422 | Validation failure or unsupported/corrupt file |
| 500 | Unexpected server error (logged; traceback not returned) |

---

## System

### `GET /api/health`

Public. Reports actual runtime configuration; never claims AI is connected when it is not.

```json
{
  "status": "ok",
  "app": "ALEXA",
  "version": "0.1.0",
  "environment": "development",
  "database": "sqlite",
  "storage_writable": true,
  "llm": {
    "configured": false,
    "provider": "demo",
    "model": null,
    "mode": "unconfigured",
    "message": "Development mode — no AI provider is configured. …"
  },
  "embeddings": {
    "provider": "local-hash",
    "model": "feature-hash-512",
    "dimensions": 512,
    "configured": true,
    "message": "Using the built-in lexical hash embedder (development baseline). …"
  },
  "vector_store": "json",
  "counts": { "knowledge_documents": 0, "knowledge_chunks": 0 }
}
```

### `GET /api/stats`

Conversation/message/document/saved counts and storage bytes for the current user.

### `GET /api/me/summary`

Profile plus conversation/document counts and whether the deployment is locked down.

---

## Chat

### `POST /api/chat` → `text/event-stream`

Body:

```json
{
  "message": "Summarise the academic integrity policy.",
  "conversation_id": "optional-existing-id",
  "attachment_ids": ["personal-document-id"],
  "category": "university-policies",
  "prompt_strategy": "few_shot",
  "answer_language": "auto"
}
```

- `message` 1–12,000 characters.
- Up to five `attachment_ids`, each a ready document owned by the caller.
- `category` is a knowledge-collection slug; omit or use `"all"` for every collection.
- `prompt_strategy` (optional) overrides the account setting:
  `zero_shot`, `few_shot` or `instruction`.
- `answer_language` (optional) overrides the account setting:
  `auto`, `english` or `urdu`.

The response is SSE with four event types:

```text
event: meta
data: {"conversation":{…},"user_message":{…},"mode":"demo|live","provider":"…","model":null,"sources":[…]}

event: delta
data: {"text":"partial answer text"}

event: done
data: {"conversation":{…},"message":{…}}

event: error
data: {"message":"…","partial":false,"message_id":null}
```

`meta` is always first. `sources` contains retrieved passages:

```json
{
  "chunk_id": "…",
  "document_id": "…",
  "document_title": "Academic Integrity Policy",
  "category": "university-policies",
  "page_number": 4,
  "source_url": "https://…",
  "version": "2025.1",
  "source_authority": "Office of the Registrar",
  "excerpt": "…",
  "score": 0.82
}
```

A stream can end with `error` instead of `done`. If non-empty partial text was generated,
`partial` is `true` and `message_id` points at the persisted partial message.

### Conversations

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/conversations?q=&pinned=` | List, pinned first then most recently updated; `q` searches titles and message text |
| `POST` | `/api/conversations` | Create an empty conversation (`{"title": "…"}` optional) |
| `GET` | `/api/conversations/{id}` | Conversation summary |
| `PATCH` | `/api/conversations/{id}` | Rename (`title`) or pin (`is_pinned`) |
| `DELETE` | `/api/conversations/{id}` | Delete conversation and its messages |
| `GET` | `/api/conversations/{id}/messages` | Messages in chronological order |

Conversation shape:

```json
{
  "id": "…",
  "title": "Hello ALEXA",
  "is_pinned": false,
  "created_at": "…",
  "updated_at": "…",
  "message_count": 2,
  "last_message_preview": "…"
}
```

Message shape:

```json
{
  "id": "…",
  "conversation_id": "…",
  "role": "assistant",
  "content": "Markdown answer…",
  "created_at": "…",
  "meta": {
    "mode": "demo",
    "provider": null,
    "model": null,
    "sources": [],
    "demo": true,
    "saved": false,
    "feedback": "helpful"
  }
}
```

### `POST /api/messages/{id}/feedback`

```json
{ "rating": "helpful", "comment": "optional, ≤1000 chars" }
```

Only assistant messages accept feedback. Re-submitting updates the existing rating.

### `POST /api/messages/{id}/regenerate` → SSE

- Pass an assistant ID to replace the latest answer (its preceding user message is reused).
- Pass the latest user ID to retry a failed request; trailing assistant messages are
  discarded first.
- Only the latest assistant reply / latest user message is eligible (400 otherwise).
- Returns the same SSE events as `/api/chat`.

### Saved answers

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/saved?q=` | List saved answers, newest first; `q` filters message text |
| `POST` | `/api/messages/{id}/save` | Save an assistant answer; optional `{"note": "…"}` |
| `DELETE` | `/api/messages/{id}/save` | Unsave by message ID |
| `DELETE` | `/api/saved/{item_id}` | Remove a saved item by its own ID |

---

## Personal documents

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/api/documents/upload` | Multipart upload (`file`, optional `folder`, `document_category`) |
| `GET` | `/api/documents?q=&file_type=&folder=&sort=` | List/search; `sort` = `newest`, `oldest`, `name`, `size`; `folder=__none__` for unfiled |
| `GET` | `/api/documents/folders` | Distinct folder names |
| `GET` | `/api/documents/{id}` | Metadata |
| `PATCH` | `/api/documents/{id}` | Rename, move folder (`null` to clear), change category |
| `DELETE` | `/api/documents/{id}` | Delete metadata and stored files |
| `GET` | `/api/documents/{id}/preview` | Extracted text (truncated) or PDF descriptor |
| `GET` | `/api/documents/{id}/file?download=true` | Inline file or attachment download |

Upload response:

```json
{
  "id": "…",
  "original_filename": "lecture-notes.pdf",
  "file_type": "pdf",
  "file_size": 482113,
  "document_category": "notes",
  "folder": "Semester 4",
  "processing_status": "ready",
  "processing_error": null,
  "page_count": 12,
  "created_at": "…",
  "updated_at": "…",
  "file_url": "/api/documents/…/file",
  "download_url": "/api/documents/…/file?download=true"
}
```

Accepted types: PDF, DOCX, TXT, Markdown (personal library). Knowledge uploads also accept XLSX workbooks and HTML. Validation checks both extension and file
signature. Files are stored under generated IDs; the original filename is metadata only.

---

## Knowledge library (RAG)

### Collections

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/knowledge/collections` | List with document/indexed/chunk counts |
| `POST` | `/api/knowledge/collections` | Create (admin); `{name, description?, icon?}` |
| `PATCH` | `/api/knowledge/collections/{id}` | Update (admin) |
| `DELETE` | `/api/knowledge/collections/{id}` | Delete empty collection (admin) |

Seeded slugs: `admissions`, `academics`, `examinations`, `fees`, `departments`,
`scholarships`, `university-policies`, `campus-information`, `general`.

### Overview and documents

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/knowledge/overview` | Collection/document/chunk totals, embedding + LLM status |
| `GET` | `/api/knowledge/documents?q=&category=&status=` | List/filter knowledge documents |
| `POST` | `/api/knowledge/documents` | Upload 1–10 files (admin, multipart) |
| `POST` | `/api/knowledge/documents/{id}/index` | Re-index one document (admin) |
| `GET` | `/api/knowledge/documents/{id}/file?download=` | Source file (admin) |
| `DELETE` | `/api/knowledge/documents/{id}` | Delete document, chunks, vectors and file (admin) |

Upload form fields:

| Field | Required | Notes |
| --- | --- | --- |
| `files` | yes | 1–10 PDF/DOCX/XLSX/TXT/MD/HTML files (`.xlsx`: one page per worksheet, header-labelled rows) |
| `category` | yes | Collection slug |
| `title` | no | Used when a single file is uploaded; defaults to filename |
| `source_url` | no | Must be a valid HTTP(S) URL |
| `campus` | no | e.g. Islamabad / Multan |
| `version` | no | e.g. `2025.1` |
| `source_authority` | no | Issuing office; defaults to `Unspecified` |
| `auto_index` | no | Defaults to `true`; `false` leaves status `not_indexed` |

Each uploaded file returns:

```json
{
  "document": {
    "id": "…",
    "title": "Academic Integrity Policy",
    "category": "university-policies",
    "category_name": "University Policies",
    "source_url": null,
    "campus": "Islamabad",
    "version": "2025.1",
    "source_authority": "Office of the Registrar",
    "indexing_status": "indexed",
    "indexing_error": null,
    "file_type": "pdf",
    "file_size": 221034,
    "page_count": 14,
    "chunk_count": 27,
    "created_at": "…",
    "updated_at": "…",
    "last_indexed_at": "…"
  },
  "chunk_count": 27,
  "status": "indexed",
  "message": "Indexed 27 chunks."
}
```

### `POST /api/knowledge/search`

```json
{ "query": "attendance requirement", "category": "university-policies", "top_k": 6 }
```

Response:

```json
{
  "query": "attendance requirement",
  "results": [ { "chunk_id": "…", "document_title": "…", "page_number": 4, "excerpt": "…", "score": 0.78 } ],
  "minimum_relevance": 0.12,
  "vector_store": "json",
  "embedding_provider": "local-hash",
  "abstained": false
}
```

`abstained: true` means nothing cleared `MIN_RELEVANCE`; callers should not treat that as
an error.

---

## Preferences, export and privacy

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/preferences` | Load appearance/companion settings |
| `PATCH` | `/api/preferences` | Update any subset of preferences |
| `GET` | `/api/export/conversations?format=json|markdown` | Download all conversations |
| `DELETE` | `/api/conversations` | Delete all conversation history |
| `DELETE` | `/api/account/data` | Delete conversations, documents, saved items and feedback |

Preferences:

```json
{
  "selected_avatar": "female",
  "theme": "system",
  "animation_intensity": "full",
  "glass_transparency": "medium",
  "assistant_name": "ALEXA",
  "greeting_style": "auto",
  "response_style": "balanced",
  "show_sources": true,
  "auto_title_conversations": true,
  "text_scale": "default"
}
```

`DELETE /api/account/data` keeps the account and appearance preferences; it returns counts
of removed records. The export endpoint sets a `Content-Disposition` attachment filename
and includes conversation titles, messages, metadata and sources.

---

## cURL examples

```bash
# Health and honest mode
curl -s http://127.0.0.1:8000/api/health | python3 -m json.tool

# Stream a demo reply
curl -N -X POST http://127.0.0.1:8000/api/chat \
  -H 'Content-Type: application/json' \
  -d '{"message":"What can you help me with?"}'

# Upload a personal document
curl -X POST http://127.0.0.1:8000/api/documents/upload \
  -F 'file=@notes.pdf' -F 'document_category=notes'

# Search indexed knowledge
curl -X POST http://127.0.0.1:8000/api/knowledge/search \
  -H 'Content-Type: application/json' \
  -d '{"query":"scholarship eligibility","top_k":4}'

# Export conversations as Markdown
curl -OJ 'http://127.0.0.1:8000/api/export/conversations?format=markdown'
```
