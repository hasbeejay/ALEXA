"""End-to-end API tests for ALEXA."""

from __future__ import annotations

import io
import json
import zipfile
from pathlib import Path

import pytest

from app.config import settings
from app.database import SessionLocal
from app.models import KnowledgeDocument, User
from app.rag import chunk_pages, PageText, retrieve


# --------------------------------------------------------------------- helpers
def parse_sse(raw: str) -> list[tuple[str, dict]]:
    events: list[tuple[str, dict]] = []
    for block in raw.replace("\r\n", "\n").split("\n\n"):
        if not block.strip():
            continue
        event = "message"
        data_lines = []
        for line in block.split("\n"):
            if line.startswith("event:"):
                event = line[6:].strip()
            elif line.startswith("data:"):
                data_lines.append(line[5:].strip())
        if data_lines:
            events.append((event, json.loads("\n".join(data_lines))))
    return events


def chat(client, message: str, conversation_id: str | None = None, **extra):
    payload = {"message": message, **extra}
    if conversation_id:
        payload["conversation_id"] = conversation_id
    response = client.post("/api/chat", json=payload)
    assert response.status_code == 200, response.text
    assert response.headers["content-type"].startswith("text/event-stream")
    return parse_sse(response.text)


def make_pdf_bytes(text: str) -> bytes:
    import pymupdf

    document = pymupdf.open()
    for line in text.split("\n\n"):
        page = document.new_page()
        page.insert_text((72, 72), line, fontsize=12)
    data = document.tobytes()
    document.close()
    return data


def make_docx_bytes(paragraphs: list[str]) -> bytes:
    from docx import Document as DocxDocument

    document = DocxDocument()
    for paragraph in paragraphs:
        document.add_paragraph(paragraph)
    buffer = io.BytesIO()
    document.save(buffer)
    return buffer.getvalue()


def make_xlsx_bytes() -> bytes:
    """Build a tiny two-sheet workbook with inline strings and a numeric cell."""
    main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
    rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
    pkg = "http://schemas.openxmlformats.org/package/2006/relationships"

    def inline(cell: str, text: str) -> str:
        return f'<c r="{cell}" t="inlineStr"><is><t>{text}</t></is></c>'

    sheet1 = (
        f'<worksheet xmlns="{main}"><sheetData>'
        f'<row r="1">{inline("A1", "Tuition Fees")}</row>'
        f'<row r="3">{inline("A3", "Programme")}{inline("B3", "Tuition per Cr Hr (Rs)")}</row>'
        f'<row r="4">{inline("A4", "BS Computer Science")}<c r="B4"><v>9150</v></c></row>'
        "</sheetData></worksheet>"
    )
    sheet2 = (
        f'<worksheet xmlns="{main}"><sheetData>'
        f'<row r="1">{inline("A1", "Library Loans")}</row>'
        f'<row r="3">{inline("A3", "Member")}{inline("B3", "Loan rule")}</row>'
        f'<row r="4">{inline("A4", "Undergraduate")}{inline("B4", "6 books for 30 days")}</row>'
        "</sheetData></worksheet>"
    )
    workbook = (
        f'<workbook xmlns="{main}" xmlns:r="{rel}"><sheets>'
        '<sheet name="Fees" sheetId="1" r:id="rId1"/>'
        '<sheet name="Library" sheetId="2" r:id="rId2"/>'
        "</sheets></workbook>"
    )
    rels = (
        f'<Relationships xmlns="{pkg}">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>'
        "</Relationships>"
    )
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("xl/workbook.xml", workbook)
        archive.writestr("xl/_rels/workbook.xml.rels", rels)
        archive.writestr("xl/worksheets/sheet1.xml", sheet1)
        archive.writestr("xl/worksheets/sheet2.xml", sheet2)
    return buffer.getvalue()


# ----------------------------------------------------------------------- health
def test_health_reports_honest_demo_mode(client):
    response = client.get("/api/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert data["llm"]["configured"] is False
    assert data["llm"]["mode"] == "unconfigured"
    assert "Development mode" in data["llm"]["message"]
    assert data["database"] == "sqlite"
    assert data["embeddings"]["configured"] is True


def test_seeded_knowledge_collections_are_empty(client):
    response = client.get("/api/knowledge/collections")
    assert response.status_code == 200
    collections = response.json()
    slugs = {item["slug"] for item in collections}
    assert {
        "admissions",
        "academics",
        "examinations",
        "fees",
        "departments",
        "scholarships",
        "university-policies",
        "campus-information",
        "general",
    } <= slugs
    assert all(item["document_count"] == 0 for item in collections)


# ------------------------------------------------------------------ preferences
def test_preferences_persist(client):
    response = client.patch(
        "/api/preferences",
        json={
            "selected_avatar": "male",
            "theme": "dark",
            "animation_intensity": "subtle",
            "glass_transparency": "high",
            "assistant_name": "Nova",
            "response_style": "concise",
        },
    )
    assert response.status_code == 200
    assert response.json()["selected_avatar"] == "male"
    again = client.get("/api/preferences").json()
    assert again["theme"] == "dark"
    assert again["assistant_name"] == "Nova"
    assert again["animation_intensity"] == "subtle"

    invalid = client.patch("/api/preferences", json={"selected_avatar": "robot"})
    assert invalid.status_code == 422

    client.patch("/api/preferences", json={"selected_avatar": "female", "theme": "system", "assistant_name": "ALEXA"})


# ------------------------------------------------------------------ chat system
def test_chat_streams_demo_reply_and_persists(client):
    events = chat(client, "What are the admission requirements?")
    names = [name for name, _ in events]
    assert names[0] == "meta"
    assert names[-1] == "done"
    assert "delta" in names

    meta = events[0][1]
    assert meta["mode"] == "demo"
    assert meta["conversation"]["title"] == "What are the admission requirements?"
    conversation_id = meta["conversation"]["id"]

    streamed = "".join(data["text"] for name, data in events if name == "delta")
    done = events[-1][1]
    assert "Development mode" in streamed
    assert "won't guess or invent" in streamed
    assert done["message"]["role"] == "assistant"
    assert done["message"]["content"] == streamed.strip()
    assert done["message"]["meta"]["demo"] is True

    # Persistence across "refresh"
    conversations = client.get("/api/conversations").json()
    assert len(conversations) == 1
    assert conversations[0]["message_count"] == 2
    messages = client.get(f"/api/conversations/{conversation_id}/messages").json()
    assert [item["role"] for item in messages] == ["user", "assistant"]
    assert client.get(f"/api/conversations/{conversation_id}").json()["title"] == meta["conversation"]["title"]


def test_conversation_lifecycle_and_search(client):
    first = chat(client, "Explain vector databases")
    conversation_id = first[0][1]["conversation"]["id"]

    # Continue the same conversation
    second = chat(client, "Give me a simple analogy", conversation_id)
    assert second[0][1]["conversation"]["id"] == conversation_id
    assert second[-1][1]["conversation"]["message_count"] == 4

    # Rename + pin
    renamed = client.patch(
        f"/api/conversations/{conversation_id}", json={"title": "Vector DB notes", "is_pinned": True}
    )
    assert renamed.status_code == 200
    assert renamed.json()["title"] == "Vector DB notes"
    assert renamed.json()["is_pinned"] is True

    # Search by title and by message content
    assert len(client.get("/api/conversations", params={"q": "Vector DB"}).json()) == 1
    assert len(client.get("/api/conversations", params={"q": "simple analogy"}).json()) == 1
    assert len(client.get("/api/conversations", params={"q": "no-such-term"}).json()) == 0

    # Feedback
    assistant = second[-1][1]["message"]
    feedback = client.post(f"/api/messages/{assistant['id']}/feedback", json={"rating": "helpful", "comment": "clear"})
    assert feedback.status_code == 200
    updated = client.post(f"/api/messages/{assistant['id']}/feedback", json={"rating": "not_helpful"})
    assert updated.json()["rating"] == "not_helpful"
    messages = client.get(f"/api/conversations/{conversation_id}/messages").json()
    assert messages[-1]["meta"]["feedback"] == "not_helpful"

    # Save / unsave
    saved = client.post(f"/api/messages/{assistant['id']}/save", json={"note": "useful"})
    assert saved.status_code == 201
    saved_list = client.get("/api/saved").json()
    assert len(saved_list) == 1
    assert saved_list[0]["conversation_title"] == "Vector DB notes"
    assert saved_list[0]["message"]["id"] == assistant["id"]
    assert client.delete(f"/api/messages/{assistant['id']}/save").status_code == 204
    assert client.get("/api/saved").json() == []

    # Regenerate replaces the old assistant message
    regenerated = client.post(f"/api/messages/{assistant['id']}/regenerate")
    assert regenerated.status_code == 200
    regen_events = parse_sse(regenerated.text)
    assert regen_events[0][1]["regenerated"] is True
    assert regen_events[-1][0] == "done"
    new_assistant = regen_events[-1][1]["message"]
    assert new_assistant["id"] != assistant["id"]
    messages_after = client.get(f"/api/conversations/{conversation_id}/messages").json()
    assert len(messages_after) == 4
    assert messages_after[-1]["id"] == new_assistant["id"]

    # Delete
    assert client.delete(f"/api/conversations/{conversation_id}").status_code == 204
    assert client.get(f"/api/conversations/{conversation_id}").status_code == 404
    assert client.get("/api/conversations").json() == []


def test_empty_message_rejected(client):
    response = client.post("/api/chat", json={"message": "   "})
    assert response.status_code == 422


def test_export_and_clear_data(client):
    chat(client, "First conversation")
    chat(client, "Second conversation")
    export_json = client.get("/api/export/conversations", params={"format": "json"})
    assert export_json.status_code == 200
    payload = json.loads(export_json.text)
    assert len(payload["conversations"]) == 2
    assert "attachment" in export_json.headers["content-disposition"]

    export_md = client.get("/api/export/conversations", params={"format": "markdown"})
    assert export_md.status_code == 200
    assert "# ALEXA conversation export" in export_md.text
    assert "First conversation" in export_md.text

    assert client.delete("/api/conversations").json()["deleted"] == 2
    assert client.get("/api/conversations").json() == []


# ------------------------------------------------------------------ documents
def test_document_upload_preview_rename_delete(client):
    content = b"ALEXA test note\n\nThis is a private study document."
    upload = client.post(
        "/api/documents/upload",
        files={"file": ("study-notes.txt", content, "text/plain")},
        data={"folder": "Semester 1"},
    )
    assert upload.status_code == 201, upload.text
    doc = upload.json()
    assert doc["original_filename"] == "study-notes.txt"
    assert doc["file_type"] == "txt"
    assert doc["processing_status"] == "ready"
    assert doc["folder"] == "Semester 1"
    assert doc["file_size"] == len(content)

    listing = client.get("/api/documents", params={"q": "study"}).json()
    assert [item["id"] for item in listing] == [doc["id"]]
    assert client.get("/api/documents", params={"file_type": "pdf"}).json() == []
    assert client.get("/api/documents/folders").json() == ["Semester 1"]

    preview = client.get(f"/api/documents/{doc['id']}/preview").json()
    assert preview["kind"] == "text"
    assert "private study document" in preview["content"]

    file_response = client.get(f"/api/documents/{doc['id']}/file")
    assert file_response.status_code == 200
    assert file_response.content == content
    download = client.get(f"/api/documents/{doc['id']}/file", params={"download": "true"})
    assert "attachment" in download.headers["content-disposition"]

    renamed = client.patch(
        f"/api/documents/{doc['id']}", json={"original_filename": "renamed-notes.md", "folder": "Archive"}
    ).json()
    assert renamed["original_filename"] == "renamed-notes.md"
    assert renamed["folder"] == "Archive"

    # Deleting removes the record and the stored file
    with SessionLocal() as db:
        from app.models import Document

        stored = db.get(Document, doc["id"]).storage_path
    stored_path = settings.storage_dir / stored
    assert stored_path.exists()
    assert client.delete(f"/api/documents/{doc['id']}").status_code == 204
    assert not stored_path.exists()
    assert client.get(f"/api/documents/{doc['id']}").status_code == 404


def test_document_validation(client):
    bad_type = client.post(
        "/api/documents/upload", files={"file": ("script.exe", b"MZ\x90\x00", "application/octet-stream")}
    )
    assert bad_type.status_code == 415

    fake_pdf = client.post(
        "/api/documents/upload", files={"file": ("fake.pdf", b"not a pdf", "application/pdf")}
    )
    assert fake_pdf.status_code == 400

    empty = client.post("/api/documents/upload", files={"file": ("empty.txt", b"", "text/plain")})
    assert empty.status_code == 400

    too_big = client.post(
        "/api/documents/upload", files={"file": ("big.txt", b"a" * (settings.max_upload_bytes + 10), "text/plain")}
    )
    assert too_big.status_code == 413

    traversal = client.post(
        "/api/documents/upload", files={"file": ("../../etc/passwd.txt", b"hello", "text/plain")}
    )
    assert traversal.status_code == 201
    assert traversal.json()["original_filename"] == "passwd.txt"
    assert ".." not in traversal.json()["file_url"]
    assert "etc" not in traversal.json()["file_url"]


def test_pdf_and_docx_processing(client):
    pdf_bytes = make_pdf_bytes("First page content about library timings.\n\nSecond page about lab rules.")
    pdf = client.post("/api/documents/upload", files={"file": ("handbook.pdf", pdf_bytes, "application/pdf")})
    assert pdf.status_code == 201, pdf.text
    pdf_doc = pdf.json()
    assert pdf_doc["processing_status"] == "ready"
    assert pdf_doc["page_count"] == 2
    preview = client.get(f"/api/documents/{pdf_doc['id']}/preview").json()
    assert preview["kind"] == "pdf"
    assert preview["page_count"] == 2
    assert preview["file_url"].endswith("/file")

    docx_bytes = make_docx_bytes(["Course outline paragraph one.", "Assessment details paragraph two."])
    docx = client.post(
        "/api/documents/upload",
        files={
            "file": (
                "outline.docx",
                docx_bytes,
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            )
        },
    )
    assert docx.status_code == 201, docx.text
    docx_doc = docx.json()
    assert docx_doc["processing_status"] == "ready"
    docx_preview = client.get(f"/api/documents/{docx_doc['id']}/preview").json()
    assert "Course outline paragraph one" in docx_preview["content"]
    assert "Assessment details paragraph two" in docx_preview["content"]


def test_chat_with_attachment_mentions_document(client):
    client.post(
        "/api/documents/upload",
        files={"file": ("my-notes.txt", b"Photosynthesis converts light energy.", "text/plain")},
    )
    document_id = client.get("/api/documents").json()[0]["id"]
    events = chat(client, "Summarise this document", attachment_ids=[document_id])
    text = "".join(data["text"] for name, data in events if name == "delta")
    assert "my-notes.txt" in text
    assert "saved in your Documents library" in text


# ------------------------------------------------------------------ knowledge
def test_knowledge_upload_index_search_and_delete(client):
    response = client.post(
        "/api/knowledge/documents",
        files={"files": ("policy.txt", b"Library opening hours are from 8am to 10pm on weekdays during the semester.", "text/plain")},
        data={
            "title": "Library Timings Notice",
            "category": "campus-information",
            "source_url": "https://example.edu/library-timings",
            "campus": "Main Campus",
            "version": "1.0",
            "source_authority": "University Library",
            "auto_index": "true",
        },
    )
    assert response.status_code == 201, response.text
    result = response.json()[0]
    assert result["status"] == "indexed"
    assert result["chunk_count"] >= 1
    document = result["document"]
    assert document["category"] == "campus-information"
    assert document["indexing_status"] == "indexed"
    assert document["title"] == "Library Timings Notice"

    overview = client.get("/api/knowledge/overview").json()
    assert overview["documents"] == 1
    assert overview["indexed_documents"] == 1
    assert overview["chunks"] >= 1
    assert overview["vector_store"] == "json"

    collections = client.get("/api/knowledge/collections").json()
    campus = next(item for item in collections if item["slug"] == "campus-information")
    assert campus["document_count"] == 1
    assert campus["indexed_count"] == 1

    search = client.post(
        "/api/knowledge/search", json={"query": "library opening hours weekdays", "category": "campus-information"}
    ).json()
    assert search["abstained"] is False
    assert search["results"][0]["document_title"] == "Library Timings Notice"
    assert search["results"][0]["score"] > 0

    # Metadata filter that excludes the document leads to abstention
    filtered = client.post(
        "/api/knowledge/search", json={"query": "library opening hours", "category": "fees"}
    ).json()
    assert filtered["results"] == []
    assert filtered["abstained"] is True

    # Chat without an LLM still surfaces matched passages honestly
    events = chat(client, "What are the library opening hours?")
    meta = events[0][1]
    assert len(meta["sources"]) >= 1
    reply = "".join(data["text"] for name, data in events if name == "delta")
    assert "Matching passages found in the knowledge base" in reply
    assert "Library Timings Notice" in reply
    assert "1 official document indexed" in reply
    done = events[-1][1]
    assert done["message"]["meta"]["sources"][0]["document_title"] == "Library Timings Notice"

    # Unrelated query abstains
    unrelated = chat(client, "zzzz qqqq xxxx")
    unrelated_text = "".join(data["text"] for name, data in unrelated if name == "delta")
    assert "couldn't find a sufficiently relevant passage" in unrelated_text

    # Non-empty collection cannot be deleted
    campus_id = campus["id"]
    assert client.delete(f"/api/knowledge/collections/{campus_id}").status_code == 409

    # File endpoint is available and re-index works
    file_response = client.get(f"/api/knowledge/documents/{document['id']}/file")
    assert file_response.status_code == 200
    assert b"Library opening hours" in file_response.content
    reindex = client.post(f"/api/knowledge/documents/{document['id']}/index")
    assert reindex.status_code == 200
    assert reindex.json()["status"] == "indexed"
    assert reindex.json()["chunk_count"] == result["chunk_count"]

    # Deletion removes vectors and chunks
    assert client.delete(f"/api/knowledge/documents/{document['id']}").status_code == 204
    assert client.get("/api/knowledge/overview").json()["chunks"] == 0
    after = client.post("/api/knowledge/search", json={"query": "library opening hours"}).json()
    assert after["abstained"] is True
    assert client.delete(f"/api/knowledge/collections/{campus_id}").status_code == 204


def test_knowledge_pdf_page_attribution(client):
    pdf_bytes = make_pdf_bytes("Admission deadline is listed on page one.\n\nScholarship details are on page two.")
    response = client.post(
        "/api/knowledge/documents",
        files={"files": ("regulations.pdf", pdf_bytes, "application/pdf")},
        data={"category": "admissions", "source_authority": "Registrar Office", "auto_index": "true"},
    )
    assert response.status_code == 201, response.text
    result = response.json()[0]
    assert result["status"] == "indexed"
    assert result["document"]["page_count"] == 2
    with SessionLocal() as db:
        document = db.get(KnowledgeDocument, result["document"]["id"])
        pages = {chunk.page_number for chunk in document.chunks}
    assert pages == {1, 2}

    search = client.post("/api/knowledge/search", json={"query": "scholarship details page two", "category": "admissions"}).json()
    assert search["results"]
    assert any(item["page_number"] == 2 for item in search["results"])


def test_knowledge_xlsx_sheets_become_pages(client):
    response = client.post(
        "/api/knowledge/documents",
        files={"files": ("guide.xlsx", make_xlsx_bytes(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
        data={"category": "general", "title": "Test Workbook", "source_authority": "Registrar Office", "auto_index": "true"},
    )
    assert response.status_code == 201, response.text
    result = response.json()[0]
    assert result["status"] == "indexed", result
    assert result["document"]["page_count"] == 2
    assert result["document"]["file_type"] == "xlsx"

    with SessionLocal() as db:
        document = db.get(KnowledgeDocument, result["document"]["id"])
        pages = {chunk.page_number for chunk in document.chunks}
        titles = {chunk.page_number: chunk.content for chunk in document.chunks}
    assert pages == {1, 2}
    assert "Programme: BS Computer Science" in titles[1]
    assert "Tuition per Cr Hr (Rs): 9150" in titles[1]
    assert "Library Loans" in titles[2]

    search = client.post(
        "/api/knowledge/search", json={"query": "undergraduate library loan rule books 30 days", "category": "general"}
    ).json()
    assert search["results"]
    assert any(item["page_number"] == 2 for item in search["results"])


def test_knowledge_collection_management_and_validation(client):
    created = client.post(
        "/api/knowledge/collections", json={"name": "Research Office", "description": "Research notices", "icon": "flask-conical"}
    )
    assert created.status_code == 201
    slug = created.json()["slug"]
    assert slug == "research-office"

    updated = client.patch(f"/api/knowledge/collections/{created.json()['id']}", json={"name": "Research & Grants"})
    assert updated.json()["name"] == "Research & Grants"

    unknown_category = client.post(
        "/api/knowledge/documents",
        files={"files": ("x.txt", b"some text", "text/plain")},
        data={"category": "does-not-exist"},
    )
    assert unknown_category.status_code == 404

    bad_url = client.post(
        "/api/knowledge/documents",
        files={"files": ("x.txt", b"some text", "text/plain")},
        data={"category": slug, "source_url": "javascript:alert(1)"},
    )
    assert bad_url.status_code == 422

    # Upload without auto-index, then index explicitly
    pending = client.post(
        "/api/knowledge/documents",
        files={"files": ("notes.md", b"# Notice\n\nOffice hours are 9am to 5pm.", "text/markdown")},
        data={"category": slug, "auto_index": "false"},
    )
    assert pending.status_code == 201
    assert pending.json()[0]["status"] == "not_indexed"
    doc_id = pending.json()[0]["document"]["id"]
    indexed = client.post(f"/api/knowledge/documents/{doc_id}/index").json()
    assert indexed["status"] == "indexed"
    assert client.get("/api/knowledge/overview").json()["documents"] == 1

    assert client.delete(f"/api/knowledge/collections/{created.json()['id']}").status_code == 409
    assert client.delete(f"/api/knowledge/documents/{doc_id}").status_code == 204
    assert client.delete(f"/api/knowledge/collections/{created.json()['id']}").status_code == 204


def test_knowledge_rejects_unsupported_files(client):
    response = client.post(
        "/api/knowledge/documents",
        files={"files": ("image.png", b"\x89PNG\r\n\x1a\n", "image/png")},
        data={"category": "general"},
    )
    assert response.status_code == 415


# ----------------------------------------------------------------------- auth
def test_registration_login_logout_and_ownership(client):
    register = client.post(
        "/api/auth/register",
        json={
            "username": "alice",
            "password": "correct-horse-battery",
            "display_name": "Alice",
        },
    )
    assert register.status_code == 201, register.text
    alice = register.json()
    assert alice["role"] == "student"
    assert alice["username"] == "alice"
    assert alice["display_name"] == "Alice"
    assert alice["email"] == "alice@users.alexa.local"
    assert "password" not in alice
    assert client.get("/api/auth/session").json()["authenticated"] is True

    with SessionLocal() as db:
        stored = db.query(User).filter(User.username == "alice").first().password_hash
    assert stored and "correct-horse-battery" not in stored
    assert stored.startswith("pbkdf2_sha256$")

    # Alice's conversation is private
    events = chat(client, "Alice private question")
    alice_conversation = events[0][1]["conversation"]["id"]
    assert client.get(f"/api/conversations/{alice_conversation}").status_code == 200

    # Logout returns the client to the local demo profile, which cannot read it
    assert client.post("/api/auth/logout").status_code == 200
    assert client.get(f"/api/conversations/{alice_conversation}").status_code == 404
    assert client.get("/api/auth/me").json()["email"] == settings.demo_email
    assert client.get("/api/auth/session").json()["authenticated"] is False

    # Login again with the username restores access
    bad = client.post("/api/auth/login", json={"username": "alice", "password": "wrong-password"})
    assert bad.status_code == 401
    login = client.post("/api/auth/login", json={"username": "alice", "password": "correct-horse-battery"})
    assert login.status_code == 200
    assert client.get(f"/api/conversations/{alice_conversation}").status_code == 200

    # Duplicate registration rejected
    duplicate = client.post(
        "/api/auth/register",
        json={"username": "alice", "password": "another-secure-password"},
    )
    assert duplicate.status_code == 409

    # Students cannot manage official knowledge
    forbidden = client.post("/api/knowledge/collections", json={"name": "Student Collection"})
    assert forbidden.status_code == 403


def test_username_only_registration(client):
    client.post("/api/auth/logout")
    response = client.post(
        "/api/auth/register",
        json={"username": "bilal.k", "password": "another-secure-password"},
    )
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["display_name"] == "Bilal K"
    assert body["email"] == "bilal.k@users.alexa.local"
    assert client.get("/api/auth/session").json()["authenticated"] is True


def test_auth_required_rejects_anonymous_requests(client, monkeypatch):
    monkeypatch.setattr(settings, "auth_required", True)
    try:
        assert client.get("/api/auth/me").status_code == 401
        assert client.get("/api/conversations").status_code == 401
        # Health and the session probe stay public
        assert client.get("/api/health").status_code == 200
        session = client.get("/api/auth/session").json()
        assert session["authenticated"] is False
        assert session["auth_required"] is True
    finally:
        monkeypatch.setattr(settings, "auth_required", False)


# ---------------------------------------------------------------- unit: chunking
def test_chunking_preserves_pages_and_overlap():
    long_text = " ".join(f"Sentence number {index} about university procedures." for index in range(80))
    pages = [PageText(1, long_text), PageText(2, "Short second page content.")]
    chunks = chunk_pages(pages, size=300, overlap=50)
    assert len(chunks) > 3
    assert chunks[0].page_number == 1
    assert chunks[-1].page_number == 2
    assert chunks[-1].content == "Short second page content."
    assert all(len(chunk.content) <= 320 for chunk in chunks)
