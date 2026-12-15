# ALEXA — Master Prompt & Product Brief

> Canonical brief for the Air University Learning & EXploration Assistant (ALEXA).
> This document captures the requirements, constraints and acceptance criteria the
> implementation is measured against. It intentionally contains **no invented AU
> policies, dates, fees or contacts** — official material must come from the knowledge
> library once an administrator uploads it.

---

## 1. Product vision

Build ALEXA, a production-quality AI learning companion for Air University students. It
should feel like a calm, trustworthy study partner: approachable enough for everyday
questions, rigorous enough to cite official documents, and honest enough to say “I don’t
have that information” instead of guessing.

The experience must hold up as a real product, not a mock-up: persistent data, working
uploads, real streaming, responsive layouts, graceful failures and a coherent visual
identity.

---

## 2. Audience and jobs to be done

| Persona | Job |
| --- | --- |
| Student | Understand a course concept, plan study time, summarise own notes, find official university information |
| Student | Keep useful answers and revisit past conversations |
| Administrator | Publish official documents into the knowledge library and keep them indexed |
| Institution | Offer a private, auditable assistant without fabricating policy |

Primary jobs:

1. “Explain this concept to me at my level.”
2. “Help me work through my own document.”
3. “Where is this officially stated, and on which page?”
4. “Keep this answer for later.”
5. “Let me control my data.”

---

## 3. Functional requirements

### 3.1 Conversation experience

- Landing page with a time-aware greeting, companion avatar, a prominent composer and
  suggested prompts.
- Streaming assistant replies with visible progress and a stop control.
- Persistent conversations: create, list, reopen, search, pin, rename, delete.
- Regenerate the latest answer; retry a failed generation without duplicating messages.
- Markdown rendering (headings, lists, tables, code with highlighting), copy action.
- Helpful / not-helpful feedback persisted per message.
- Save assistant answers and revisit them in a dedicated page.
- Attach up to five processed personal documents as context.
- Optionally restrict knowledge retrieval to a single collection.
- Citations beneath grounded answers: title, page, category, version, authority, excerpt.
- Honest development-mode response when no LLM is configured, including what is missing
  and how to enable live answers.
- Inline error state with retry/dismiss; partial or stopped output clearly labelled.

### 3.2 Personal document library

- Upload PDF, DOCX, TXT and Markdown; validate extension and content; size limit.
- Show progress, then extraction status (`pending`, `processing`, `ready`, `failed`).
- Extract and store readable text; PDF page count.
- In-app reader: PDF.js canvas viewer with paging and zoom; text preview for others.
- Search by name/folder, filter by type and folder, sort by date/name/size.
- Rename, move to folder, remove from folder, download, delete.
- Empty, loading and error states for every collection view.
- Never expose another user’s files.

### 3.3 Knowledge library (RAG)

- Seed nine empty collections: Admissions, Academics, Examinations, Fees, Departments,
  Scholarships, University Policies, Campus Information, General Information.
- Allow administrators to create/update/delete collections.
- Upload one or many official documents with metadata: collection, title, campus,
  version, issuing authority, source URL, auto-index.
- Extract text page-by-page, chunk with overlap, embed, and index into a vector store.
- Show indexing status, chunk count, page count, errors and last indexed time.
- Re-index existing documents after an embedding change.
- Search the library independently with a relevance threshold and abstention flag.
- Delete documents and their vectors cleanly.
- If nothing relevant is retrieved, the assistant must abstain — no invented policy.
- Source files are administrator-only.

### 3.4 Workspace, preferences and data control

- Female and male companion avatars; selected avatar persisted.
- Editable assistant name, greeting style and response style.
- Theme: light, dark, system.
- Glass transparency: solid, balanced, airy.
- Animation intensity: full, subtle, off (respect reduced-motion).
- Text scale: small, default, large.
- Show/hide cited sources; auto-title conversations.
- System status panel that reports the *actual* LLM, embedding, vector store, database
  and storage state.
- Account summary and local/deployment mode explanation.
- Export conversations as JSON or Markdown.
- Clear conversation history.
- Delete all workspace content (conversations, documents, saved items, feedback) while
  keeping the account and appearance settings.
- Statistics: conversations, messages, documents, knowledge documents/chunks, saved
  items, storage used.

### 3.5 Optional authentication

- Local development opens into a private demo workspace by default.
- Optional `AUTH_REQUIRED=true` mode with registration, login, logout and session cookies.
- Passwords hashed with a memory-hard KDF; sessions opaque and database-backed.
- Roles: student and administrator.
- All data queries scoped to the acting user; the sign-in screen appears only when the
  API demands authentication.

---

## 4. Visual and interaction requirements

- **Five-colour palette**, used consistently:
  - Navy `#243A64`
  - Denim `#5375A4`
  - Periwinkle `#B3C1DF`
  - Glacier `#BCD4EB`
  - Peach `#FADAD0`
- Glassmorphism: translucent surfaces, backdrop blur, soft navy shadows, restrained
  borders. Never at the cost of text contrast.
- Calm, academic, contemporary. No generic purple SaaS gradients, no clutter.
- Typography: a distinctive display face paired with a highly legible body face.
- Both themes must preserve hierarchy and contrast.
- Responsive from small phones to wide desktops:
  - desktop collapsible sidebar, mobile drawer with scrim;
  - single-column chat with comfortable reading width;
  - document/knowledge grids collapse predictably;
  - touch targets and focus states remain usable.
- Motion is purposeful: page entrance, streaming caret, toast, drawer, hover lift.
  Disable or reduce it globally through the preference and reduced-motion media query.
- Loading skeletons, empty states with a next action, and human-readable errors.
- The supplied Air University logo must be used as-is: no redrawing, recolouring,
  cropping or non-uniform scaling. Preserve its square aspect ratio.
- Both avatars must be original assets (no copyrighted characters or paid stock), with
  a consistent art direction across the pair.
- Keyboard: Enter sends, Shift+Enter adds a line, Escape closes overlays, dialogs trap
  focus and restore it, icon-only controls have labels.
- Accessible names, `aria-pressed`/`aria-expanded` where relevant, visible focus, and no
  colour-only status indicators.

---

## 5. Technical requirements

### Frontend
- React + TypeScript + Vite.
- Tailwind CSS design tokens, Framer Motion, Lucide icons, Zustand, React Router.
- Typed API client with JSON, multipart progress and SSE parsing.
- No `any`-driven API responses; shared domain types.
- Production build must pass `tsc --noEmit` and Vite build.

### Backend
- FastAPI + SQLAlchemy 2 + Pydantic 2.
- PostgreSQL as the primary production database; SQLite for zero-config local use.
- Alembic migration baseline.
- ChromaDB vector store when available, JSON fallback otherwise.
- Pluggable embeddings: OpenAI, Gemini, sentence-transformers, deterministic hash.
- Pluggable LLMs: OpenAI, Gemini, Groq, Ollama; no provider required to run.
- Environment-driven configuration; no secrets in source.
- Secure upload validation, path confinement, ownership checks, security headers.
- Server-Sent Events for streaming (POST body support and cancellation).
- Tests covering the main API and RAG behaviours.

### Deployment
- Dockerfile (multi-stage frontend build, non-root runtime, healthcheck).
- docker-compose with PostgreSQL and persistent storage.
- `.env.example`, `.gitignore`, README with setup/configuration/deployment.
- API and architecture documentation.

---

## 6. Honesty and safety rules (non-negotiable)

1. Never invent Air University policies, deadlines, fees, programme requirements,
   contacts or campus facts.
2. If no AI provider is configured, say so plainly and do not simulate an answer.
3. If retrieved evidence is below the relevance threshold, abstain.
4. Cite the documents and pages used for grounded answers.
5. Distinguish a partial/stopped/failed answer from a complete one.
6. Never claim a capability the runtime does not have; health and settings must reflect
   actual configuration.
7. Do not send user data to a provider that has not been explicitly configured.
8. Do not ship copyrighted characters, paid stock imagery or fabricated screenshots.
9. Keep the official AU crest unmodified.
10. Provide clear paths to export and delete user data.

---

## 7. Out of scope for this iteration

- Real institutional SSO / LMS integration.
- OCR for scanned PDFs.
- Push/email notifications or calendar sync.
- Multi-tenant organisation administration.
- Model fine-tuning or training on user data.
- Public content moderation workflow.
- A native mobile application.

These are extension points, not hidden claims.

---

## 8. Acceptance checklist

- [x] App runs locally with only Python and Node dependencies (no paid services).
- [x] Chat streams, persists and can be stopped, retried and regenerated.
- [x] No provider configured → honest development-mode reply; no invented AU facts.
- [x] Conversations can be pinned, renamed, searched and deleted.
- [x] Feedback and saved answers persist.
- [x] PDF/DOCX/TXT/MD upload, extraction, preview, download and deletion work.
- [x] Knowledge collections seed empty; upload → index → search works with citations.
- [x] Relevance threshold can produce an explicit abstention.
- [x] Female/male avatars and every appearance preference persist.
- [x] Light/dark/system themes, transparency, motion and text scale apply immediately.
- [x] Responsive shell with drawer, skeletons, empty and error states.
- [x] Data export, history clearing and full workspace deletion work.
- [x] Official logo is unmodified and undistorted; avatars are original.
- [x] PostgreSQL configuration and Alembic baseline exist; SQLite works out of the box.
- [x] Docker image and compose stack are provided.
- [x] Backend tests, frontend typecheck and production build pass.
- [x] README, architecture, API and this brief are present.

---

## 9. Definition of done

A new developer can clone the repository, follow the README, and within minutes have a
working assistant that is transparent about its limits. With official documents and an
API key, the same application produces grounded, cited answers. Nothing in the UI or
docs promises more than the code delivers.
