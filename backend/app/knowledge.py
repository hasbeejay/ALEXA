"""Official university knowledge base management.

Collections are organisational categories only. Nothing in this module
fabricates university information — documents and metadata are supplied by an
administrator and indexed into chunks + vectors for grounded retrieval.
"""

from __future__ import annotations

import logging
from typing import Literal

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse
from sqlalchemy import case, func
from sqlalchemy.orm import Session, selectinload

from .auth import get_current_user, require_admin
from .config import settings
from .database import get_db
from .documents import save_upload
from .embeddings import embedding_status
from .llm import provider_status
from .models import KnowledgeCollection, KnowledgeDocument, User
from .rag import (
    delete_document_vectors,
    ingest_document,
    knowledge_stats,
    log_retrieval,
    retrieve,
    source_payload,
    vector_store_name,
)
from .schemas import (
    CollectionCreate,
    CollectionUpdate,
    KnowledgeCollectionOut,
    KnowledgeDocumentOut,
    KnowledgeIngestResult,
    KnowledgeOverview,
    KnowledgeSearchRequest,
    KnowledgeSearchResponse,
)
from .utils import new_id, resolve_storage_path, slugify

logger = logging.getLogger("alexa.knowledge")

router = APIRouter(prefix="/knowledge", tags=["knowledge"])

KNOWLEDGE_EXTENSIONS = {"pdf", "docx", "xlsx", "txt", "md", "html"}
KNOWLEDGE_MEDIA_TYPES = {
    "pdf": "application/pdf",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "txt": "text/plain; charset=utf-8",
    "md": "text/markdown; charset=utf-8",
    "html": "text/html; charset=utf-8",
}


# --------------------------------------------------------------------- helpers
def _collection_out(db: Session, collection: KnowledgeCollection) -> KnowledgeCollectionOut:
    aggregate = (
        db.query(
            func.count(KnowledgeDocument.id),
            func.coalesce(func.sum(case((KnowledgeDocument.indexing_status == "indexed", 1), else_=0)), 0),
            func.coalesce(func.sum(KnowledgeDocument.chunk_count), 0),
            func.max(KnowledgeDocument.last_indexed_at),
        )
        .filter(KnowledgeDocument.collection_id == collection.id)
        .one()
    )
    return KnowledgeCollectionOut(
        id=collection.id,
        slug=collection.slug,
        name=collection.name,
        description=collection.description,
        icon=collection.icon,
        is_seeded=collection.is_seeded,
        document_count=int(aggregate[0] or 0),
        indexed_count=int(aggregate[1] or 0),
        chunk_count=int(aggregate[2] or 0),
        last_indexed_at=aggregate[3],
    )


def _get_collection(db: Session, collection_id: str) -> KnowledgeCollection:
    collection = db.get(KnowledgeCollection, collection_id)
    if collection is None:
        raise HTTPException(status_code=404, detail="Collection not found.")
    return collection


def _get_knowledge_document(db: Session, document_id: str) -> KnowledgeDocument:
    document = (
        db.query(KnowledgeDocument)
        .options(selectinload(KnowledgeDocument.collection))
        .filter(KnowledgeDocument.id == document_id)
        .first()
    )
    if document is None:
        raise HTTPException(status_code=404, detail="Knowledge document not found.")
    return document


def _validate_url(value: str | None) -> str | None:
    if not value:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    if not (cleaned.startswith("http://") or cleaned.startswith("https://")):
        raise HTTPException(status_code=422, detail="source_url must start with http:// or https://")
    if len(cleaned) > 1000:
        raise HTTPException(status_code=422, detail="source_url is too long.")
    return cleaned


def _ingest_result(db: Session, document_id: str, outcome) -> KnowledgeIngestResult:
    db.expire_all()
    document = _get_knowledge_document(db, document_id)
    return KnowledgeIngestResult(
        document=KnowledgeDocumentOut.model_validate(document),
        chunk_count=outcome.chunk_count,
        status=outcome.status,
        message=outcome.message or ("Indexed successfully." if outcome.status == "indexed" else "Indexing failed."),
    )


# ----------------------------------------------------------------- collections
@router.get("/collections", response_model=list[KnowledgeCollectionOut])
def list_collections(
    user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    collections = db.query(KnowledgeCollection).order_by(KnowledgeCollection.name.asc()).all()
    return [_collection_out(db, collection) for collection in collections]


@router.post("/collections", response_model=KnowledgeCollectionOut, status_code=status.HTTP_201_CREATED)
def create_collection(
    payload: CollectionCreate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    base = slugify(payload.name, "collection")
    slug = base
    suffix = 2
    while db.query(KnowledgeCollection).filter(KnowledgeCollection.slug == slug).first():
        slug = f"{base}-{suffix}"
        suffix += 1
    collection = KnowledgeCollection(
        id=new_id(),
        slug=slug,
        name=payload.name.strip(),
        description=payload.description.strip(),
        icon=payload.icon.strip() or "library",
        is_seeded=False,
    )
    db.add(collection)
    db.commit()
    db.refresh(collection)
    return _collection_out(db, collection)


@router.patch("/collections/{collection_id}", response_model=KnowledgeCollectionOut)
def update_collection(
    collection_id: str,
    payload: CollectionUpdate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    collection = _get_collection(db, collection_id)
    data = payload.model_dump(exclude_unset=True)
    if data.get("name") is not None:
        collection.name = data["name"].strip()
    if data.get("description") is not None:
        collection.description = data["description"].strip()
    if data.get("icon") is not None:
        collection.icon = data["icon"].strip() or collection.icon
    db.commit()
    db.refresh(collection)
    return _collection_out(db, collection)


@router.delete("/collections/{collection_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_collection(
    collection_id: str,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    collection = _get_collection(db, collection_id)
    count = db.query(func.count(KnowledgeDocument.id)).filter(
        KnowledgeDocument.collection_id == collection.id
    ).scalar()
    if count:
        raise HTTPException(
            status_code=409,
            detail="This collection still contains documents. Remove or move them before deleting the collection.",
        )
    db.delete(collection)
    db.commit()
    return None


# -------------------------------------------------------------------- overview
@router.get("/overview", response_model=KnowledgeOverview)
def overview(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    stats = knowledge_stats(db)
    collections = db.query(func.count(KnowledgeCollection.id)).scalar() or 0
    embedding = embedding_status()
    return KnowledgeOverview(
        collections=int(collections),
        documents=stats["documents"],
        indexed_documents=stats["indexed_documents"],
        chunks=stats["chunks"],
        pages_indexed=stats["pages_indexed"],
        pages_required=30,
        meets_page_requirement=stats["pages_indexed"] >= 30,
        last_indexed_at=stats["last_indexed_at"],
        embedding_provider=embedding["provider"],
        embedding_model=embedding["model"],
        vector_store=vector_store_name(),
        llm=provider_status(),
    )


# ------------------------------------------------------------------- documents
@router.get("/documents", response_model=list[KnowledgeDocumentOut])
def list_knowledge_documents(
    q: str | None = Query(default=None, max_length=200),
    category: str | None = Query(default=None, max_length=80),
    status_filter: Literal["all", "indexed", "not_indexed", "failed", "indexing"] = Query(
        default="all", alias="status"
    ),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(KnowledgeDocument).options(selectinload(KnowledgeDocument.collection))
    if q and q.strip():
        term = f"%{q.strip()}%"
        query = query.filter(
            KnowledgeDocument.title.ilike(term)
            | KnowledgeDocument.source_authority.ilike(term)
            | KnowledgeDocument.version.ilike(term)
        )
    if category and category != "all":
        query = query.join(KnowledgeCollection).filter(KnowledgeCollection.slug == category)
    if status_filter != "all":
        query = query.filter(KnowledgeDocument.indexing_status == status_filter)
    documents = query.order_by(KnowledgeDocument.created_at.desc()).all()
    return [KnowledgeDocumentOut.model_validate(document) for document in documents]


@router.post("/documents", response_model=list[KnowledgeIngestResult], status_code=status.HTTP_201_CREATED)
async def upload_knowledge_documents(
    files: list[UploadFile] = File(...),
    category: str = Form(...),
    title: str | None = Form(default=None),
    source_url: str | None = Form(default=None),
    campus: str | None = Form(default=None),
    version: str | None = Form(default=None),
    source_authority: str = Form(default="Unspecified"),
    auto_index: bool = Form(default=True),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    if not files:
        raise HTTPException(status_code=422, detail="Select at least one file to upload.")
    if len(files) > 10:
        raise HTTPException(status_code=422, detail="Upload at most 10 files at a time.")

    collection = db.query(KnowledgeCollection).filter(KnowledgeCollection.slug == category).first()
    if collection is None:
        raise HTTPException(status_code=404, detail=f"Unknown knowledge collection '{category}'.")
    safe_source_url = _validate_url(source_url)
    clean_title = (title or "").strip()

    created: list[tuple[str, str]] = []
    for upload in files:
        document_id = new_id()
        destination = settings.knowledge_dir / document_id
        saved = await save_upload(upload, destination, allowed=KNOWLEDGE_EXTENSIONS)
        doc_title = clean_title if clean_title and len(files) == 1 else saved.original_filename
        document = KnowledgeDocument(
            id=document_id,
            collection_id=collection.id,
            title=doc_title[:255],
            source_url=safe_source_url,
            campus=(campus or "").strip()[:120] or None,
            version=(version or "").strip()[:40] or None,
            source_authority=((source_authority or "Unspecified").strip() or "Unspecified")[:160],
            indexing_status="not_indexed",
            file_type=saved.file_type,
            file_size=saved.file_size,
            file_path=saved.relative_path,
            uploaded_by=admin.id,
        )
        db.add(document)
        db.commit()
        created.append((document.id, saved.original_filename))

    results: list[KnowledgeIngestResult] = []
    for document_id, _name in created:
        if auto_index:
            outcome = await run_in_threadpool(ingest_document, document_id)
            results.append(_ingest_result(db, document_id, outcome))
        else:
            document = _get_knowledge_document(db, document_id)
            results.append(
                KnowledgeIngestResult(
                    document=KnowledgeDocumentOut.model_validate(document),
                    chunk_count=0,
                    status="not_indexed",
                    message="Uploaded. Index this document to make it searchable.",
                )
            )
    return results


@router.post("/documents/{document_id}/index", response_model=KnowledgeIngestResult)
async def index_knowledge_document(
    document_id: str,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    _get_knowledge_document(db, document_id)
    outcome = await run_in_threadpool(ingest_document, document_id)
    return _ingest_result(db, document_id, outcome)


@router.get("/documents/{document_id}/file")
def get_knowledge_file(
    document_id: str,
    download: bool = False,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    document = _get_knowledge_document(db, document_id)
    try:
        path = resolve_storage_path(document.file_path)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Invalid document path.") from exc
    if not path.is_file():
        raise HTTPException(status_code=404, detail="The stored knowledge file is missing.")
    return FileResponse(
        path,
        media_type=KNOWLEDGE_MEDIA_TYPES.get(document.file_type, "application/octet-stream"),
        filename=document.title + "." + document.file_type,
        content_disposition_type="attachment" if download else "inline",
        headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"},
    )


@router.delete("/documents/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_knowledge_document(
    document_id: str,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    document = _get_knowledge_document(db, document_id)
    delete_document_vectors(document.id)
    try:
        resolve_storage_path(document.file_path).unlink(missing_ok=True)
    except (OSError, ValueError):
        logger.warning("Could not delete knowledge file for %s", document.id)
    db.delete(document)
    db.commit()
    return None


# ---------------------------------------------------------------------- search
@router.post("/search", response_model=KnowledgeSearchResponse)
def search_knowledge(
    payload: KnowledgeSearchRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    results = retrieve(
        db,
        payload.query,
        top_k=payload.top_k,
        category=payload.category if payload.category and payload.category != "all" else None,
    )
    log_retrieval(db, payload.query, results)
    embedding = embedding_status()
    return KnowledgeSearchResponse(
        query=payload.query,
        results=source_payload(results),
        minimum_relevance=settings.min_relevance,
        vector_store=vector_store_name(),
        embedding_provider=embedding["provider"],
        abstained=len(results) == 0,
    )
