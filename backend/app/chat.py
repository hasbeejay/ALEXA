"""Conversation persistence and streaming chat.

The HTTP endpoint saves the user message and builds retrieval context, then a
StreamingResponse emits SSE events while the assistant reply is generated. The
generator owns its own database session because FastAPI closes request-scoped
dependencies before a streaming body finishes.
"""

from __future__ import annotations

import asyncio
import json
import logging
from collections.abc import AsyncIterator
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import StreamingResponse
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from .auth import get_current_user
from .config import settings
from .database import SessionLocal, get_db
from .documents import attachment_context
from .llm import (
    LLMError,
    build_history,
    build_system_prompt,
    get_llm_provider,
    unconfigured_reply,
)
from .models import Conversation, Feedback, Message, SavedItem, User, UserPreference
from .rag import (
    build_attachments_block,
    build_knowledge_block,
    knowledge_stats,
    log_retrieval,
    retrieve,
    source_payload,
)
from .schemas import (
    ChatRequest,
    ConversationCreate,
    ConversationOut,
    ConversationUpdate,
    FeedbackIn,
    MessageOut,
)
from .utils import new_id, title_from_message, truncate, utcnow

logger = logging.getLogger("alexa.chat")

router = APIRouter(tags=["chat"])


# --------------------------------------------------------------------- helpers
def _latest_message_ids(db: Session, conversation_ids: list[str]) -> dict[str, str]:
    if not conversation_ids:
        return {}
    ranked = (
        db.query(
            Message.conversation_id.label("conversation_id"),
            Message.id.label("message_id"),
            func.row_number()
            .over(partition_by=Message.conversation_id, order_by=Message.created_at.desc())
            .label("rank"),
        )
        .filter(Message.conversation_id.in_(conversation_ids))
        .subquery()
    )
    rows = db.query(ranked.c.conversation_id, ranked.c.message_id).filter(ranked.c.rank == 1).all()
    return {row.conversation_id: row.message_id for row in rows}


def conversation_payload(db: Session, conversation: Conversation) -> ConversationOut:
    count = db.query(func.count(Message.id)).filter(Message.conversation_id == conversation.id).scalar() or 0
    last = (
        db.query(Message)
        .filter(Message.conversation_id == conversation.id)
        .order_by(Message.created_at.desc())
        .first()
    )
    preview = None
    if last is not None:
        preview = truncate(last.content, 120) if last.content else None
    return ConversationOut(
        id=conversation.id,
        title=conversation.title,
        is_pinned=conversation.is_pinned,
        created_at=conversation.created_at,
        updated_at=conversation.updated_at,
        message_count=int(count),
        last_message_preview=preview,
    )


def conversations_payload(db: Session, conversations: list[Conversation]) -> list[ConversationOut]:
    if not conversations:
        return []
    ids = [conversation.id for conversation in conversations]
    counts = dict(
        db.query(Message.conversation_id, func.count(Message.id))
        .filter(Message.conversation_id.in_(ids))
        .group_by(Message.conversation_id)
        .all()
    )
    latest_ids = _latest_message_ids(db, ids)
    latest: dict[str, Message] = {}
    if latest_ids:
        latest = {
            message.conversation_id: message
            for message in db.query(Message).filter(Message.id.in_(list(latest_ids.values()))).all()
        }
    output = []
    for conversation in conversations:
        last = latest.get(conversation.id)
        output.append(
            ConversationOut(
                id=conversation.id,
                title=conversation.title,
                is_pinned=conversation.is_pinned,
                created_at=conversation.created_at,
                updated_at=conversation.updated_at,
                message_count=int(counts.get(conversation.id, 0)),
                last_message_preview=truncate(last.content, 120) if last and last.content else None,
            )
        )
    return output


def message_payload(db: Session, message: Message, user_id: str) -> MessageOut:
    meta = dict(message.meta or {})
    feedback = (
        db.query(Feedback)
        .filter(Feedback.message_id == message.id, Feedback.user_id == user_id)
        .first()
    )
    saved = (
        db.query(SavedItem.id)
        .filter(SavedItem.message_id == message.id, SavedItem.user_id == user_id)
        .first()
    )
    if feedback:
        meta["feedback"] = feedback.rating
    meta["saved"] = bool(saved)
    return MessageOut(
        id=message.id,
        conversation_id=message.conversation_id,
        role=message.role,
        content=message.content,
        created_at=message.created_at,
        meta=meta,
    )


def get_owned_conversation(db: Session, conversation_id: str, user: User) -> Conversation:
    conversation = (
        db.query(Conversation)
        .filter(Conversation.id == conversation_id, Conversation.user_id == user.id)
        .first()
    )
    if conversation is None:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    return conversation


def _preferences(db: Session, user: User) -> UserPreference:
    preferences = db.query(UserPreference).filter(UserPreference.user_id == user.id).first()
    if preferences is None:
        preferences = UserPreference(id=new_id(), user_id=user.id)
        db.add(preferences)
        db.commit()
        db.refresh(preferences)
    return preferences


def _sse(event: str, data: dict[str, Any]) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


def _stream_headers() -> dict[str, str]:
    return {
        "Cache-Control": "no-cache, no-transform",
        "Connection": "keep-alive",
        "X-Accel-Buffering": "no",
    }


def _source_lines(sources: list[dict[str, Any]]) -> list[str]:
    lines = []
    for index, source in enumerate(sources, start=1):
        location = f" — page {source['page_number']}" if source.get("page_number") else ""
        lines.append(
            f"{index}. **{source['document_title']}**{location} · "
            f"{round(source['score'] * 100)}% match\n   > {source['excerpt']}"
        )
    return lines


# ------------------------------------------------------------- streaming core
async def _assistant_stream(
    *,
    conversation_id: str,
    user_id: str,
    history: list[dict[str, str]],
    sources: list[dict[str, Any]],
    knowledge_block: str,
    attachments_block: str,
    attachment_names: list[str],
    has_indexed_documents: bool,
    knowledge_document_count: int,
    assistant_name: str,
    response_style: str,
    prompt_strategy: str,
    answer_language: str,
    question: str,
    mode: str,
    provider_name: str | None,
    provider_model: str | None,
) -> AsyncIterator[str]:
    """Generate, stream and persist one assistant reply."""
    accumulated: list[str] = []
    provider = get_llm_provider() if mode == "live" else None

    try:
        if provider is not None:
            system_prompt = build_system_prompt(
                assistant_name=assistant_name,
                response_style=response_style,
                knowledge_block=knowledge_block,
                attachments_block=attachments_block,
                has_indexed_documents=has_indexed_documents,
                prompt_strategy=prompt_strategy,
                answer_language=answer_language,
                question=question,
            )
            async for delta in provider.stream(history, system_prompt):
                if delta:
                    accumulated.append(delta)
                    yield _sse("delta", {"text": delta})
        else:
            reply = unconfigured_reply(
                retrieved_count=len(sources),
                source_lines=_source_lines(sources),
                attachment_names=attachment_names,
                knowledge_document_count=knowledge_document_count,
                retrieval_used=knowledge_document_count > 0,
            )
            # The demo text is generated without a model; stream it in small
            # chunks purely for a consistent reading experience.
            for start in range(0, len(reply), 18):
                piece = reply[start : start + 18]
                accumulated.append(piece)
                yield _sse("delta", {"text": piece})
                await asyncio.sleep(0.008)
    except asyncio.CancelledError:
        _persist_assistant(
            conversation_id,
            user_id,
            "".join(accumulated),
            sources,
            mode,
            provider_name,
            provider_model,
            extra={"stopped": True},
        )
        raise
    except LLMError as exc:
        logger.warning("LLM streaming error: %s", exc)
        persisted = None
        if "".join(accumulated).strip():
            persisted = _persist_assistant(
                conversation_id,
                user_id,
                "".join(accumulated),
                sources,
                mode,
                provider_name,
                provider_model,
                extra={"error": str(exc), "partial": True},
            )
        yield _sse("error", {"message": str(exc), "partial": bool(persisted), "message_id": persisted})
        return
    except Exception:
        logger.exception("Unexpected chat streaming error")
        yield _sse(
            "error",
            {
                "message": "Something went wrong while generating the response. Please try again.",
                "partial": False,
            },
        )
        return

    text = "".join(accumulated).strip()
    if not text:
        yield _sse(
            "error",
            {"message": "The AI provider returned an empty response. Please try again.", "partial": False},
        )
        return

    message_id = _persist_assistant(
        conversation_id, user_id, text, sources, mode, provider_name, provider_model
    )
    if message_id is None:
        yield _sse("error", {"message": "This conversation was deleted before the response completed."})
        return

    with SessionLocal() as db:
        conversation = db.get(Conversation, conversation_id)
        message = db.get(Message, message_id)
        if conversation is None or message is None:
            yield _sse("error", {"message": "The conversation is no longer available."})
            return
        payload = {
            "conversation": conversation_payload(db, conversation).model_dump(mode="json"),
            "message": message_payload(db, message, user_id).model_dump(mode="json"),
        }
    yield _sse("done", payload)


def _persist_assistant(
    conversation_id: str,
    user_id: str,
    content: str,
    sources: list[dict[str, Any]],
    mode: str,
    provider_name: str | None,
    provider_model: str | None,
    extra: dict[str, Any] | None = None,
) -> str | None:
    if not content.strip():
        return None
    with SessionLocal() as db:
        conversation = (
            db.query(Conversation)
            .filter(Conversation.id == conversation_id, Conversation.user_id == user_id)
            .first()
        )
        if conversation is None:
            return None
        meta: dict[str, Any] = {
            "mode": mode,
            "provider": provider_name,
            "model": provider_model,
            "sources": sources,
            "demo": mode == "demo",
        }
        if extra:
            meta.update(extra)
        message = Message(
            id=new_id(),
            conversation_id=conversation.id,
            role="assistant",
            content=content.strip(),
            meta=meta,
        )
        db.add(message)
        conversation.updated_at = utcnow()
        db.commit()
        return message.id


# ---------------------------------------------------------------------- routes
@router.post("/chat")
async def chat(
    payload: ChatRequest,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    message_text = payload.message.strip()
    if not message_text:
        raise HTTPException(status_code=422, detail="Message cannot be empty.")

    preferences = _preferences(db, user)
    created = False
    if payload.conversation_id:
        conversation = get_owned_conversation(db, payload.conversation_id, user)
    else:
        conversation = Conversation(
            id=new_id(),
            user_id=user.id,
            title=title_from_message(message_text) if preferences.auto_title_conversations else "New conversation",
        )
        db.add(conversation)
        db.flush()
        created = True

    attachments = attachment_context(db, user, payload.attachment_ids)
    attachment_names = [item["title"] for item in attachments]
    user_message = Message(
        id=new_id(),
        conversation_id=conversation.id,
        role="user",
        content=message_text,
        meta={
            "attachment_ids": payload.attachment_ids,
            "attachment_names": attachment_names,
            "category_filter": payload.category,
        },
    )
    db.add(user_message)
    conversation.updated_at = utcnow()
    if created and preferences.auto_title_conversations:
        conversation.title = title_from_message(message_text)
    db.commit()
    db.refresh(conversation)
    db.refresh(user_message)

    # Conversation context for the provider (bounded).
    recent = (
        db.query(Message)
        .filter(Message.conversation_id == conversation.id, Message.role.in_(["user", "assistant"]))
        .order_by(Message.created_at.asc())
        .all()
    )
    history = build_history(
        [{"role": item.role, "content": item.content} for item in recent[-20:]]
    )

    stats = knowledge_stats(db)
    has_indexed = stats["indexed_documents"] > 0
    sources: list[dict[str, Any]] = []
    knowledge_block = ""
    if has_indexed:
        retrieved = retrieve(
            db,
            message_text,
            category=payload.category if payload.category and payload.category != "all" else None,
        )
        if retrieved:
            sources = source_payload(retrieved)
            knowledge_block = build_knowledge_block(retrieved)
        log_retrieval(db, message_text, retrieved, conversation.id)

    mode = "live" if get_llm_provider() is not None else "demo"
    provider = get_llm_provider()
    meta_payload = {
        "conversation": conversation_payload(db, conversation).model_dump(mode="json"),
        "user_message": message_payload(db, user_message, user.id).model_dump(mode="json"),
        "mode": mode,
        "provider": provider.name if provider else "demo",
        "model": provider.model if provider else None,
        "sources": sources,
    }
    attachments_block = build_attachments_block(attachments)

    # Capture plain values before the request session is closed.
    conversation_id = conversation.id
    user_id = user.id
    assistant_name = preferences.assistant_name
    response_style = preferences.response_style
    prompt_strategy = payload.prompt_strategy or preferences.prompt_strategy
    answer_language = payload.answer_language or preferences.answer_language
    indexed_count = int(stats["indexed_documents"])
    provider_name = provider.name if provider else None
    provider_model = provider.model if provider else None

    async def event_stream() -> AsyncIterator[str]:
        yield _sse("meta", meta_payload)
        async for event in _assistant_stream(
            conversation_id=conversation_id,
            user_id=user_id,
            history=history,
            sources=sources,
            knowledge_block=knowledge_block,
            attachments_block=attachments_block,
            attachment_names=attachment_names,
            has_indexed_documents=has_indexed,
            knowledge_document_count=indexed_count,
            assistant_name=assistant_name,
            response_style=response_style,
            prompt_strategy=prompt_strategy,
            answer_language=answer_language,
            question=message_text,
            mode=mode,
            provider_name=provider_name,
            provider_model=provider_model,
        ):
            yield event

    return StreamingResponse(event_stream(), media_type="text/event-stream", headers=_stream_headers())


@router.get("/conversations", response_model=list[ConversationOut])
def list_conversations(
    q: str | None = Query(default=None, max_length=200),
    pinned: bool | None = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(Conversation).filter(Conversation.user_id == user.id)
    if q and q.strip():
        term = f"%{q.strip()}%"
        query = query.filter(
            or_(
                Conversation.title.ilike(term),
                Conversation.messages.any(Message.content.ilike(term)),
            )
        )
    if pinned is not None:
        query = query.filter(Conversation.is_pinned.is_(pinned))
    conversations = query.order_by(Conversation.is_pinned.desc(), Conversation.updated_at.desc()).all()
    return conversations_payload(db, conversations)


@router.post("/conversations", response_model=ConversationOut, status_code=status.HTTP_201_CREATED)
def create_conversation(
    payload: ConversationCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    conversation = Conversation(
        id=new_id(),
        user_id=user.id,
        title=(payload.title or "New conversation").strip() or "New conversation",
    )
    db.add(conversation)
    db.commit()
    db.refresh(conversation)
    return conversation_payload(db, conversation)


@router.get("/conversations/{conversation_id}", response_model=ConversationOut)
def get_conversation(
    conversation_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    return conversation_payload(db, get_owned_conversation(db, conversation_id, user))


@router.patch("/conversations/{conversation_id}", response_model=ConversationOut)
def update_conversation(
    conversation_id: str,
    payload: ConversationUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    conversation = get_owned_conversation(db, conversation_id, user)
    data = payload.model_dump(exclude_unset=True)
    if "title" in data and data["title"] is not None:
        conversation.title = data["title"].strip() or conversation.title
    if "is_pinned" in data and data["is_pinned"] is not None:
        conversation.is_pinned = data["is_pinned"]
    db.commit()
    db.refresh(conversation)
    return conversation_payload(db, conversation)


@router.delete("/conversations/{conversation_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_conversation(
    conversation_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    conversation = get_owned_conversation(db, conversation_id, user)
    db.delete(conversation)
    db.commit()
    return None


@router.get("/conversations/{conversation_id}/messages", response_model=list[MessageOut])
def list_messages(
    conversation_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    get_owned_conversation(db, conversation_id, user)
    messages = (
        db.query(Message)
        .filter(Message.conversation_id == conversation_id)
        .order_by(Message.created_at.asc())
        .all()
    )
    return [message_payload(db, message, user.id) for message in messages]


@router.post("/messages/{message_id}/feedback")
def submit_feedback(
    message_id: str,
    payload: FeedbackIn,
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
    if message.role != "assistant":
        raise HTTPException(status_code=400, detail="Feedback can only be submitted for assistant messages.")

    feedback = (
        db.query(Feedback)
        .filter(Feedback.message_id == message_id, Feedback.user_id == user.id)
        .first()
    )
    if feedback is None:
        feedback = Feedback(
            id=new_id(),
            user_id=user.id,
            message_id=message_id,
            rating=payload.rating,
            comment=payload.comment,
        )
        db.add(feedback)
    else:
        feedback.rating = payload.rating
        feedback.comment = payload.comment
    db.commit()
    return {"message_id": message_id, "rating": payload.rating}


@router.post("/messages/{message_id}/regenerate")
async def regenerate_response(
    message_id: str,
    request: Request,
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

    conversation = message.conversation
    messages_to_remove: list[Message] = []

    if message.role == "user":
        # Retry of a failed request: only the latest user message can be retried,
        # and any trailing assistant messages (for example a partial reply) are replaced.
        later = (
            db.query(Message)
            .filter(
                Message.conversation_id == conversation.id,
                Message.id != message.id,
                Message.created_at > message.created_at,
            )
            .order_by(Message.created_at.asc())
            .all()
        )
        if any(item.role == "user" for item in later):
            raise HTTPException(status_code=400, detail="Only the latest user message can be retried.")
        messages_to_remove = later
        previous_user = message
    elif message.role == "assistant":
        later_count = (
            db.query(func.count(Message.id))
            .filter(
                Message.conversation_id == conversation.id,
                Message.created_at > message.created_at,
            )
            .scalar()
            or 0
        )
        if later_count:
            raise HTTPException(status_code=400, detail="Only the latest response can be regenerated.")
        previous_user = (
            db.query(Message)
            .filter(
                Message.conversation_id == conversation.id,
                Message.role == "user",
                Message.created_at <= message.created_at,
            )
            .order_by(Message.created_at.desc())
            .first()
        )
        messages_to_remove = [message]
    else:
        raise HTTPException(status_code=400, detail="This message cannot be regenerated.")

    if previous_user is None:
        raise HTTPException(status_code=400, detail="There is no user message to regenerate from.")

    preferences = _preferences(db, user)
    attachment_ids = (previous_user.meta or {}).get("attachment_ids") or []
    attachments = attachment_context(db, user, attachment_ids)
    attachment_names = [item["title"] for item in attachments]
    previous_history = (
        db.query(Message)
        .filter(
            Message.conversation_id == conversation.id,
            Message.created_at <= previous_user.created_at,
            Message.role.in_(["user", "assistant"]),
        )
        .order_by(Message.created_at.asc())
        .all()
    )
    history = build_history(
        [{"role": item.role, "content": item.content} for item in previous_history[-20:]]
    )

    stats = knowledge_stats(db)
    has_indexed = stats["indexed_documents"] > 0
    sources: list[dict[str, Any]] = []
    knowledge_block = ""
    if has_indexed:
        category = (previous_user.meta or {}).get("category_filter")
        retrieved = retrieve(
            db, previous_user.content, category=category if category and category != "all" else None
        )
        if retrieved:
            sources = source_payload(retrieved)
            knowledge_block = build_knowledge_block(retrieved)
        log_retrieval(db, previous_user.content, retrieved, conversation.id)

    conversation_id = conversation.id
    user_id = user.id
    previous_user_payload = message_payload(db, previous_user, user.id).model_dump(mode="json")

    # Remove the old response(s) only after all inputs are captured.
    for item in messages_to_remove:
        db.delete(item)
    conversation.updated_at = utcnow()
    db.flush()
    db.commit()
    db.refresh(conversation)
    conversation_payload_data = conversation_payload(db, conversation).model_dump(mode="json")

    mode = "live" if get_llm_provider() is not None else "demo"
    provider = get_llm_provider()
    attachments_block = build_attachments_block(attachments)
    indexed_count = int(stats["indexed_documents"])
    assistant_name = preferences.assistant_name
    response_style = preferences.response_style
    prompt_strategy = preferences.prompt_strategy
    answer_language = preferences.answer_language
    provider_name = provider.name if provider else None
    provider_model = provider.model if provider else None
    meta_payload = {
        "conversation": conversation_payload_data,
        "user_message": previous_user_payload,
        "mode": mode,
        "provider": provider_name or "demo",
        "model": provider_model,
        "sources": sources,
        "regenerated": True,
    }

    async def event_stream() -> AsyncIterator[str]:
        yield _sse("meta", meta_payload)
        async for event in _assistant_stream(
            conversation_id=conversation_id,
            user_id=user_id,
            history=history,
            sources=sources,
            knowledge_block=knowledge_block,
            attachments_block=attachments_block,
            attachment_names=attachment_names,
            has_indexed_documents=has_indexed,
            knowledge_document_count=indexed_count,
            assistant_name=assistant_name,
            response_style=response_style,
            prompt_strategy=prompt_strategy,
            answer_language=answer_language,
            question=previous_user.content,
            mode=mode,
            provider_name=provider_name,
            provider_model=provider_model,
        ):
            yield event

    return StreamingResponse(event_stream(), media_type="text/event-stream", headers=_stream_headers())
