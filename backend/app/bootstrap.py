"""Idempotent first-run provisioning for accounts and the official corpus.

Both steps are driven by optional environment settings and are safe to run on
every startup:

* ``BOOTSTRAP_USERNAME`` / ``BOOTSTRAP_PASSWORD`` create a password account
  (administrator by default) if the username does not exist yet.
* ``AUTO_IMPORT_CORPUS=true`` indexes the workbook at ``CORPUS_FILE`` (or the
  bundled ``AU_Islamabad_Complete_Guide.xlsx``) into the knowledge base once.
  An already-indexed workbook with the same byte size is left untouched.
"""

from __future__ import annotations

import logging
import shutil

from sqlalchemy.orm import Session

from .auth import _display_name_from_username, hash_password
from .config import settings
from .database import SessionLocal, get_or_create_demo_user
from .models import KnowledgeChunk, KnowledgeCollection, KnowledgeDocument, User, UserPreference
from .rag import delete_document_vectors, ingest_document
from .utils import new_id, relative_storage_path

logger = logging.getLogger("alexa.bootstrap")


def ensure_bootstrap_account(db: Session) -> User | None:
    username = (settings.bootstrap_username or "").strip().lower()
    password = settings.bootstrap_password or ""
    if not username or not password:
        return None

    email = f"{username}@users.alexa.local"
    user = db.query(User).filter(User.username == username).first()
    if user is None:
        user = User(
            id=new_id(),
            username=username,
            email=email,
            display_name=(settings.bootstrap_display_name or "").strip()
            or _display_name_from_username(username),
            password_hash=hash_password(password),
            role=(settings.bootstrap_role or "student").strip() or "student",
        )
        db.add(user)
        db.flush()
        db.add(UserPreference(user_id=user.id))
        db.commit()
        db.refresh(user)
        logger.info("Bootstrap account '%s' created (%s)", username, user.role)
        return user

    changed = False
    if user.preferences is None:
        db.add(UserPreference(user_id=user.id))
        changed = True
    if not user.password_hash:
        user.password_hash = hash_password(password)
        changed = True
    desired_role = (settings.bootstrap_role or "").strip()
    if desired_role and user.role != desired_role:
        user.role = desired_role
        changed = True
    if changed:
        db.commit()
        db.refresh(user)
    return user


def _new_corpus_document(db: Session, collection: KnowledgeCollection, uploader: User, source) -> KnowledgeDocument:
    document_id = new_id()
    destination_dir = settings.knowledge_dir / document_id
    destination_dir.mkdir(parents=True, exist_ok=True)
    stored = destination_dir / f"{document_id}.xlsx"
    shutil.copy2(source, stored)

    document = KnowledgeDocument(
        id=document_id,
        collection_id=collection.id,
        title=settings.corpus_title[:255],
        source_url=settings.corpus_source_url or None,
        campus="Islamabad Main Campus",
        version=settings.corpus_version or None,
        source_authority=settings.corpus_source_authority[:160],
        indexing_status="not_indexed",
        file_type="xlsx",
        file_size=stored.stat().st_size,
        file_path=relative_storage_path(stored),
        uploaded_by=uploader.id,
    )
    db.add(document)
    db.commit()
    db.refresh(document)
    return document


def ensure_corpus_imported(db: Session, uploader: User) -> None:
    if not settings.auto_import_corpus:
        return
    source = settings.corpus_path
    if not source.is_file():
        logger.warning("AUTO_IMPORT_CORPUS is enabled but no workbook was found at %s", source)
        return

    source_size = source.stat().st_size
    collection = db.query(KnowledgeCollection).filter(KnowledgeCollection.slug == settings.corpus_collection).first()
    if collection is None:
        collection = KnowledgeCollection(
            id=new_id(),
            slug=settings.corpus_collection,
            name=settings.corpus_title[:120],
            description="Official Air University reference material indexed for RAG.",
            icon="library",
            is_seeded=False,
        )
        db.add(collection)
        db.commit()
        db.refresh(collection)

    document = (
        db.query(KnowledgeDocument)
        .filter(KnowledgeDocument.title == settings.corpus_title[:255])
        .order_by(KnowledgeDocument.created_at.desc())
        .first()
    )
    needs_ingest = False
    if document is None:
        document = _new_corpus_document(db, collection, uploader, source)
        needs_ingest = True
        logger.info("Bootstrap corpus '%s' added (%d bytes)", document.title, source_size)
    else:
        try:
            stored_path = settings.storage_dir / document.file_path
        except (TypeError, ValueError):
            stored_path = None
        same_file = stored_path is not None and stored_path.is_file() and stored_path.stat().st_size == source_size
        if document.indexing_status == "indexed" and same_file:
            logger.info(
                "Bootstrap corpus '%s' already indexed (%d pages, %d chunks)",
                document.title,
                document.page_count,
                document.chunk_count,
            )
            return
        # Re-ingest when the workbook changed, the file vanished, or a previous
        # attempt failed (for example while offline).
        if not same_file:
            destination = settings.knowledge_dir / document.id / f"{document.id}.xlsx"
            destination.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(source, destination)
            document.file_path = relative_storage_path(destination)
            document.file_size = destination.stat().st_size
            document.file_type = "xlsx"
            if document.source_url is None:
                document.source_url = settings.corpus_source_url or None
            db.commit()
        needs_ingest = True

    if not needs_ingest:
        return

    # Clean any stale vectors/chunks before re-indexing.
    delete_document_vectors(document.id)
    db.query(KnowledgeChunk).filter(KnowledgeChunk.document_id == document.id).delete()
    db.commit()

    outcome = ingest_document(document.id)
    if outcome.status == "indexed":
        logger.info("Bootstrap corpus '%s' indexed: %d chunks", document.title, outcome.chunk_count)
    else:
        logger.warning("Bootstrap corpus '%s' could not be indexed: %s", document.title, outcome.message)


def bootstrap_application() -> None:
    """Create the bootstrap account and import the corpus when configured."""
    with SessionLocal() as db:
        account = ensure_bootstrap_account(db)
        uploader = account or get_or_create_demo_user(db)
        try:
            ensure_corpus_imported(db, uploader)
        except Exception:  # pragma: no cover - startup must not crash on corpus issues
            logger.exception("Bootstrap corpus import failed; the app will continue without it")
