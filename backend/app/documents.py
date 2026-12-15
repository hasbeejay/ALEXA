"""Personal document library: secure upload, processing, preview and deletion.

User documents live under storage/documents/<user_id>/ and are completely
separate from the official knowledge base. Every query is scoped to the user
who owns the document.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Literal

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from .auth import get_current_user
from .config import settings
from .database import SessionLocal, get_db
from .models import Document, User
from .rag import extract_pages
from .schemas import DocumentOut, DocumentPreviewOut, DocumentUpdate
from .utils import (
    file_extension,
    new_id,
    relative_storage_path,
    resolve_storage_path,
    safe_display_filename,
)

logger = logging.getLogger("alexa.documents")

router = APIRouter(prefix="/documents", tags=["documents"])

PERSONAL_EXTENSIONS = {"pdf", "docx", "txt", "md"}
MEDIA_TYPES = {
    "pdf": "application/pdf",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "txt": "text/plain; charset=utf-8",
    "md": "text/markdown; charset=utf-8",
}


@dataclass
class SavedUpload:
    original_filename: str
    stored_filename: str
    file_type: str
    file_size: int
    absolute_path: Path
    relative_path: str


def _normalise_extension(filename: str) -> str:
    return file_extension(filename)


def _check_signature(file_type: str, head: bytes, filename: str) -> None:
    if file_type == "pdf" and not head.startswith(b"%PDF-"):
        raise HTTPException(status_code=400, detail=f"'{filename}' does not look like a valid PDF.")
    if file_type == "docx" and not head.startswith(b"PK\x03\x04"):
        raise HTTPException(status_code=400, detail=f"'{filename}' does not look like a valid DOCX file.")
    if file_type == "xlsx" and not head.startswith(b"PK\x03\x04"):
        raise HTTPException(status_code=400, detail=f"'{filename}' does not look like a valid XLSX workbook.")
    if file_type in {"txt", "md"} and b"\x00" in head:
        raise HTTPException(status_code=400, detail=f"'{filename}' is not a readable text file.")


async def save_upload(
    upload: UploadFile, destination: Path, *, allowed: set[str], max_bytes: int | None = None
) -> SavedUpload:
    """Stream an upload to disk with extension, size and signature checks."""
    original = safe_display_filename(upload.filename or "document")
    file_type = _normalise_extension(original)
    if file_type not in allowed:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail=f"Unsupported file type '.{file_type}'. Allowed: {', '.join(sorted(allowed))}.",
        )

    max_bytes = max_bytes or settings.max_upload_bytes
    destination.mkdir(parents=True, exist_ok=True)
    stored_name = f"{new_id()}.{file_type}"
    target = destination / stored_name

    size = 0
    head = b""
    try:
        with target.open("wb") as handle:
            while True:
                chunk = await upload.read(1024 * 1024)
                if not chunk:
                    break
                if len(head) < 16:
                    head += chunk[: 16 - len(head)]
                size += len(chunk)
                if size > max_bytes:
                    raise HTTPException(
                        status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                        detail=f"'{original}' exceeds the {settings.max_upload_mb} MB upload limit.",
                    )
                handle.write(chunk)
        if size == 0:
            raise HTTPException(status_code=400, detail=f"'{original}' is empty.")
        _check_signature(file_type, head, original)
    except HTTPException:
        target.unlink(missing_ok=True)
        raise
    except OSError as exc:
        target.unlink(missing_ok=True)
        logger.exception("Failed to store upload")
        raise HTTPException(status_code=500, detail="The file could not be stored.") from exc
    finally:
        await upload.close()

    return SavedUpload(
        original_filename=original,
        stored_filename=stored_name,
        file_type=file_type,
        file_size=size,
        absolute_path=target,
        relative_path=relative_storage_path(target),
    )


# ------------------------------------------------------------- processing job
def process_personal_document(document_id: str) -> None:
    """Extract a previewable text representation for a personal document."""
    with SessionLocal() as db:
        document = db.get(Document, document_id)
        if document is None:
            return
        try:
            path = resolve_storage_path(document.storage_path)
            pages = extract_pages(path, document.file_type)
            text = "\n\n".join(page.text.strip() for page in pages if page.text.strip())
            processed_path = settings.processed_dir / f"{document.id}.txt"
            processed_path.parent.mkdir(parents=True, exist_ok=True)
            processed_path.write_text(text, encoding="utf-8")
            document.extracted_text_path = relative_storage_path(processed_path)
            document.page_count = max(1, len(pages)) if document.file_type == "pdf" else 0
            document.processing_status = "ready"
            document.processing_error = None
        except Exception as exc:
            logger.warning("Processing failed for document %s: %s", document_id, exc)
            document.processing_status = "failed"
            document.processing_error = str(exc)[:480]
        db.commit()


# --------------------------------------------------------------------- helpers
def get_owned_document(db: Session, document_id: str, user: User) -> Document:
    document = (
        db.query(Document).filter(Document.id == document_id, Document.user_id == user.id).first()
    )
    if document is None:
        raise HTTPException(status_code=404, detail="Document not found.")
    return document


def attachment_context(db: Session, user: User, document_ids: list[str]) -> list[dict[str, str]]:
    """Collect extracted text for document-grounded chat (ownership enforced)."""
    if not document_ids:
        return []
    documents = (
        db.query(Document)
        .filter(Document.id.in_(document_ids), Document.user_id == user.id)
        .all()
    )
    contexts: list[dict[str, str]] = []
    for document in documents[:5]:
        if not document.extracted_text_path:
            continue
        try:
            path = resolve_storage_path(document.extracted_text_path)
            content = path.read_text(encoding="utf-8", errors="replace")[:5000]
        except (OSError, ValueError):
            continue
        contexts.append({"title": document.original_filename, "content": content})
    return contexts


def _remove_document_files(document: Document) -> None:
    for relative in (document.storage_path, document.extracted_text_path):
        if not relative:
            continue
        try:
            resolve_storage_path(relative).unlink(missing_ok=True)
        except (OSError, ValueError):
            logger.warning("Could not delete file for document %s", document.id)


# ---------------------------------------------------------------------- routes
@router.post("/upload", response_model=DocumentOut, status_code=status.HTTP_201_CREATED)
async def upload_document(
    file: UploadFile = File(...),
    folder: str | None = Form(default=None),
    document_category: str = Form(default="Personal"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    destination = settings.documents_dir / user.id
    saved = await save_upload(file, destination, allowed=PERSONAL_EXTENSIONS)

    folder_value = (folder or "").strip()[:120] or None
    document = Document(
        id=new_id(),
        user_id=user.id,
        filename=saved.stored_filename,
        original_filename=saved.original_filename,
        file_type=saved.file_type,
        file_size=saved.file_size,
        storage_path=saved.relative_path,
        document_category=(document_category or "Personal").strip()[:80] or "Personal",
        folder=folder_value,
        processing_status="processing",
    )
    db.add(document)
    db.commit()
    db.refresh(document)

    await run_in_threadpool(process_personal_document, document.id)
    db.refresh(document)
    return document


@router.get("", response_model=list[DocumentOut])
def list_documents(
    q: str | None = Query(default=None, max_length=200),
    file_type: str | None = Query(default=None, max_length=16),
    folder: str | None = Query(default=None, max_length=120),
    sort: Literal["newest", "oldest", "name", "size"] = "newest",
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(Document).filter(Document.user_id == user.id)
    if q and q.strip():
        term = f"%{q.strip()}%"
        query = query.filter(or_(Document.original_filename.ilike(term), Document.folder.ilike(term)))
    if file_type and file_type != "all":
        query = query.filter(Document.file_type == file_type.lower())
    if folder:
        if folder == "__none__":
            query = query.filter(Document.folder.is_(None))
        else:
            query = query.filter(Document.folder == folder)

    order = {
        "newest": Document.created_at.desc(),
        "oldest": Document.created_at.asc(),
        "name": func.lower(Document.original_filename).asc(),
        "size": Document.file_size.desc(),
    }[sort]
    return query.order_by(order).all()


@router.get("/folders", response_model=list[str])
def list_folders(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = (
        db.query(Document.folder)
        .filter(Document.user_id == user.id, Document.folder.is_not(None), Document.folder != "")
        .distinct()
        .order_by(Document.folder.asc())
        .all()
    )
    return [row[0] for row in rows]


@router.get("/{document_id}", response_model=DocumentOut)
def get_document(
    document_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    return get_owned_document(db, document_id, user)


@router.patch("/{document_id}", response_model=DocumentOut)
def update_document(
    document_id: str,
    payload: DocumentUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    document = get_owned_document(db, document_id, user)
    data = payload.model_dump(exclude_unset=True)

    if "original_filename" in data and data["original_filename"] is not None:
        new_name = safe_display_filename(data["original_filename"])
        if "." not in new_name:
            new_name = f"{new_name}.{document.file_type}"
        document.original_filename = new_name
    if "folder" in data:
        folder = (data["folder"] or "").strip()[:120]
        document.folder = folder or None
    if "document_category" in data and data["document_category"] is not None:
        document.document_category = data["document_category"].strip()[:80] or "Personal"

    db.commit()
    db.refresh(document)
    return document


@router.delete("/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_document(
    document_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    document = get_owned_document(db, document_id, user)
    _remove_document_files(document)
    db.delete(document)
    db.commit()
    return None


@router.get("/{document_id}/preview", response_model=DocumentPreviewOut)
def preview_document(
    document_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    document = get_owned_document(db, document_id, user)
    metadata: dict[str, Any] = {
        "filename": document.original_filename,
        "file_type": document.file_type,
        "file_size": document.file_size,
        "folder": document.folder,
        "document_category": document.document_category,
        "processing_status": document.processing_status,
        "created_at": document.created_at.isoformat() if document.created_at else None,
    }
    if document.file_type == "pdf":
        return DocumentPreviewOut(
            id=document.id,
            kind="pdf",
            file_type=document.file_type,
            file_url=f"/api/documents/{document.id}/file",
            page_count=document.page_count,
            metadata=metadata,
        )

    content: str | None = None
    truncated = False
    if document.extracted_text_path:
        try:
            path = resolve_storage_path(document.extracted_text_path)
            content = path.read_text(encoding="utf-8", errors="replace")
        except (OSError, ValueError):
            content = None
    if content is None and document.processing_status == "failed":
        raise HTTPException(
            status_code=422,
            detail=document.processing_error or "This document could not be processed into readable text.",
        )
    limit = 250_000
    if content and len(content) > limit:
        content = content[:limit]
        truncated = True
    return DocumentPreviewOut(
        id=document.id,
        kind="text",
        file_type=document.file_type,
        file_url=f"/api/documents/{document.id}/file",
        page_count=0,
        content=content or "",
        truncated=truncated,
        metadata=metadata,
    )


@router.get("/{document_id}/file")
def download_document(
    document_id: str,
    download: bool = False,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    document = get_owned_document(db, document_id, user)
    try:
        path = resolve_storage_path(document.storage_path)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Invalid document path.") from exc
    if not path.is_file():
        raise HTTPException(status_code=404, detail="The stored file is missing from disk.")
    return FileResponse(
        path,
        media_type=MEDIA_TYPES.get(document.file_type, "application/octet-stream"),
        filename=document.original_filename,
        content_disposition_type="attachment" if download else "inline",
        headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"},
    )
