"""System, preferences, saved items, export and privacy routes."""

from __future__ import annotations

import json
import logging
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from fastapi.responses import JSONResponse
from sqlalchemy import func, text
from sqlalchemy.orm import Session, selectinload

from .auth import get_current_user
from .chat import message_payload, conversations_payload
from .config import settings
from .database import engine, get_db
from .documents import _remove_document_files
from .embeddings import embedding_status
from .llm import provider_status
from .models import (
    Conversation,
    Document,
    Feedback,
    KnowledgeChunk,
    KnowledgeDocument,
    Message,
    SavedItem,
    User,
    UserPreference,
)
from .rag import knowledge_stats, vector_store_name
from .schemas import (
    HealthOut,
    MessageOut,
    PreferencesOut,
    PreferencesUpdate,
    SaveMessageIn,
    SavedItemOut,
    StatsOut,
)
from .utils import new_id, utcnow

logger = logging.getLogger("alexa.routes")

router = APIRouter(tags=["system"])


# ---------------------------------------------------------------------- health
@router.get("/health", response_model=HealthOut)
def health(db: Session = Depends(get_db)):
    database_ok = True
    try:
        db.execute(text("SELECT 1"))
    except Exception:
        database_ok = False

    storage_writable = True
    try:
        probe = settings.storage_dir / ".write-test"
        probe.write_text("ok", encoding="utf-8")
        probe.unlink(missing_ok=True)
    except OSError:
        storage_writable = False

    stats = knowledge_stats(db)
    return HealthOut(
        status="ok" if database_ok and storage_writable else "degraded",
        app=settings.app_name,
        version=settings.app_version,
        environment=settings.environment,
        database="sqlite" if settings.is_sqlite else "postgresql",
        storage_writable=storage_writable,
        llm=provider_status(),
        embeddings=embedding_status(),
        vector_store=vector_store_name(),
        counts={
            "knowledge_documents": stats["documents"],
            "knowledge_chunks": stats["chunks"],
        },
    )


@router.get("/stats", response_model=StatsOut)
def stats(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    conversations = db.query(func.count(Conversation.id)).filter(Conversation.user_id == user.id).scalar() or 0
    messages = (
        db.query(func.count(Message.id))
        .join(Conversation)
        .filter(Conversation.user_id == user.id)
        .scalar()
        or 0
    )
    documents = db.query(func.count(Document.id)).filter(Document.user_id == user.id).scalar() or 0
    storage_bytes = (
        db.query(func.coalesce(func.sum(Document.file_size), 0))
        .filter(Document.user_id == user.id)
        .scalar()
        or 0
    )
    saved = db.query(func.count(SavedItem.id)).filter(SavedItem.user_id == user.id).scalar() or 0
    knowledge = knowledge_stats(db)
    return StatsOut(
        conversations=int(conversations),
        messages=int(messages),
        documents=int(documents),
        knowledge_documents=knowledge["documents"],
        knowledge_chunks=knowledge["chunks"],
        saved_items=int(saved),
        storage_bytes=int(storage_bytes),
    )


# ----------------------------------------------------------------- preferences
def _get_preferences(db: Session, user: User) -> UserPreference:
    preferences = db.query(UserPreference).filter(UserPreference.user_id == user.id).first()
    if preferences is None:
        preferences = UserPreference(id=new_id(), user_id=user.id)
        db.add(preferences)
        db.commit()
        db.refresh(preferences)
    return preferences


@router.get("/preferences", response_model=PreferencesOut)
def get_preferences(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return _get_preferences(db, user)


@router.patch("/preferences", response_model=PreferencesOut)
def update_preferences(
    payload: PreferencesUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    preferences = _get_preferences(db, user)
    for field, value in payload.model_dump(exclude_unset=True).items():
        if value is not None:
            setattr(preferences, field, value.strip() if isinstance(value, str) else value)
    preferences.updated_at = utcnow()
    db.commit()
    db.refresh(preferences)
    return preferences


# ----------------------------------------------------------------- saved items
@router.get("/saved", response_model=list[SavedItemOut])
def list_saved(
    q: str | None = Query(default=None, max_length=200),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = (
        db.query(SavedItem)
        .options(selectinload(SavedItem.message))
        .filter(SavedItem.user_id == user.id)
    )
    items = query.order_by(SavedItem.created_at.desc()).all()
    results: list[SavedItemOut] = []
    for item in items:
        if item.message is None:
            continue
        if q and q.strip():
            term = q.strip().lower()
            if term not in (item.message.content or "").lower():
                continue
        conversation = db.get(Conversation, item.conversation_id)
        results.append(
            SavedItemOut(
                id=item.id,
                message_id=item.message_id,
                conversation_id=item.conversation_id,
                note=item.note,
                created_at=item.created_at,
                conversation_title=conversation.title if conversation else "Conversation",
                message=message_payload(db, item.message, user.id),
            )
        )
    return results


@router.post("/messages/{message_id}/save", response_model=SavedItemOut, status_code=status.HTTP_201_CREATED)
def save_message(
    message_id: str,
    payload: SaveMessageIn | None = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    message = (
        db.query(Message)
        .join(Conversation)
        .filter(Message.id == message_id, Conversation.user_id == user.id)
        .first()
    )
    if message is None:
        raise HTTPException(status_code=404, detail="Message not found.")
    existing = (
        db.query(SavedItem)
        .filter(SavedItem.message_id == message_id, SavedItem.user_id == user.id)
        .first()
    )
    if existing:
        return SavedItemOut(
            id=existing.id,
            message_id=existing.message_id,
            conversation_id=existing.conversation_id,
            note=existing.note,
            created_at=existing.created_at,
            conversation_title=message.conversation.title,
            message=message_payload(db, message, user.id),
        )
    item = SavedItem(
        id=new_id(),
        user_id=user.id,
        message_id=message.id,
        conversation_id=message.conversation_id,
        note=(payload.note if payload else None),
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return SavedItemOut(
        id=item.id,
        message_id=item.message_id,
        conversation_id=item.conversation_id,
        note=item.note,
        created_at=item.created_at,
        conversation_title=message.conversation.title,
        message=message_payload(db, message, user.id),
    )


@router.delete("/messages/{message_id}/save", status_code=status.HTTP_204_NO_CONTENT)
def unsave_message(
    message_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    item = (
        db.query(SavedItem)
        .filter(SavedItem.message_id == message_id, SavedItem.user_id == user.id)
        .first()
    )
    if item is None:
        raise HTTPException(status_code=404, detail="Saved item not found.")
    db.delete(item)
    db.commit()
    return None


@router.delete("/saved/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_saved_item(
    item_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    item = db.query(SavedItem).filter(SavedItem.id == item_id, SavedItem.user_id == user.id).first()
    if item is None:
        raise HTTPException(status_code=404, detail="Saved item not found.")
    db.delete(item)
    db.commit()
    return None


# --------------------------------------------------------------------- exports
@router.get("/export/conversations")
def export_conversations(
    format: str = Query(default="json", pattern="^(json|markdown|md)$"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    conversations = (
        db.query(Conversation)
        .filter(Conversation.user_id == user.id)
        .order_by(Conversation.created_at.asc())
        .all()
    )
    stamp = datetime.now(UTC).strftime("%Y%m%d-%H%M%S")

    if format == "json":
        payload = {
            "exported_at": datetime.now(UTC).isoformat(),
            "application": f"{settings.app_name} {settings.app_version}",
            "user": {"username": user.username, "email": user.email},
            "conversations": [
                {
                    "id": conversation.id,
                    "title": conversation.title,
                    "is_pinned": conversation.is_pinned,
                    "created_at": conversation.created_at.isoformat(),
                    "updated_at": conversation.updated_at.isoformat(),
                    "messages": [
                        {
                            "id": message.id,
                            "role": message.role,
                            "content": message.content,
                            "created_at": message.created_at.isoformat(),
                            "metadata": message.meta,
                        }
                        for message in sorted(conversation.messages, key=lambda item: item.created_at)
                    ],
                }
                for conversation in conversations
            ],
        }
        return Response(
            content=json.dumps(payload, ensure_ascii=False, indent=2),
            media_type="application/json",
            headers={"Content-Disposition": f'attachment; filename="alexa-conversations-{stamp}.json"'},
        )

    lines = [
        f"# {settings.app_name} conversation export",
        "",
        f"Exported {datetime.now(UTC).strftime('%d %B %Y, %H:%M UTC')} by {user.display_name}.",
        "",
    ]
    for conversation in conversations:
        lines += ["---", "", f"## {conversation.title}", ""]
        lines.append(f"*Created {conversation.created_at.strftime('%d %b %Y, %H:%M UTC')}*")
        lines.append("")
        for message in sorted(conversation.messages, key=lambda item: item.created_at):
            role = "You" if message.role == "user" else settings.app_name
            lines += [f"### {role}", "", message.content, ""]
    return Response(
        content="\n".join(lines),
        media_type="text/markdown; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="alexa-conversations-{stamp}.md"'},
    )


# --------------------------------------------------------------------- privacy
@router.delete("/conversations")
def clear_conversations(
    user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    count = db.query(func.count(Conversation.id)).filter(Conversation.user_id == user.id).scalar() or 0
    db.query(Conversation).filter(Conversation.user_id == user.id).delete(synchronize_session=False)
    db.commit()
    return {"deleted": int(count), "detail": "Conversation history cleared."}


@router.delete("/account/data")
def clear_user_data(
    user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    """Delete user-generated content while keeping the account and theme preferences."""
    documents = db.query(Document).filter(Document.user_id == user.id).all()
    for document in documents:
        _remove_document_files(document)
    document_count = len(documents)

    conversation_count = (
        db.query(func.count(Conversation.id)).filter(Conversation.user_id == user.id).scalar() or 0
    )
    saved_count = db.query(func.count(SavedItem.id)).filter(SavedItem.user_id == user.id).scalar() or 0
    feedback_count = db.query(func.count(Feedback.id)).filter(Feedback.user_id == user.id).scalar() or 0

    db.query(SavedItem).filter(SavedItem.user_id == user.id).delete(synchronize_session=False)
    db.query(Feedback).filter(Feedback.user_id == user.id).delete(synchronize_session=False)
    db.query(Document).filter(Document.user_id == user.id).delete(synchronize_session=False)
    db.query(Conversation).filter(Conversation.user_id == user.id).delete(synchronize_session=False)
    db.commit()
    return {
        "detail": "Your conversations, documents and saved items were deleted.",
        "deleted": {
            "conversations": int(conversation_count),
            "documents": int(document_count),
            "saved_items": int(saved_count),
            "feedback": int(feedback_count),
        },
    }


@router.get("/me/summary")
def user_summary(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    conversation_count = (
        db.query(func.count(Conversation.id)).filter(Conversation.user_id == user.id).scalar() or 0
    )
    document_count = db.query(func.count(Document.id)).filter(Document.user_id == user.id).scalar() or 0
    return {
        "user": {
            "id": user.id,
            "display_name": user.display_name,
            "username": user.username,
            "email": user.email,
            "role": user.role,
        },
        "conversations": int(conversation_count),
        "documents": int(document_count),
        "auth_required": settings.auth_required,
        "local_mode": not settings.auth_required,
    }
