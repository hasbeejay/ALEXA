"""Pydantic request/response schemas.

Keeping these separate from the ORM models means internal fields (storage
paths, password hashes) never leak through the API by accident.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import AliasChoices, BaseModel, ConfigDict, Field, computed_field, field_serializer

from .utils import iso_utc


class APIModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    @field_serializer(
        "created_at",
        "updated_at",
        "last_indexed_at",
        "expires_at",
        check_fields=False,
    )
    def _serialise_datetimes(self, value: datetime | None) -> str | None:
        return iso_utc(value)


# ----------------------------------------------------------------- auth/users
class UserOut(APIModel):
    id: str
    username: str
    email: str
    display_name: str
    role: str
    created_at: datetime


class RegisterIn(BaseModel):
    """Self-service signup: a username and password are all that is required.

    Email remains accepted for API compatibility (and for institutions that
    want a contact address) but the product never asks for it.
    """

    username: str = Field(min_length=3, max_length=40, pattern=r"^[a-zA-Z0-9_.-]+$")
    password: str = Field(min_length=8, max_length=128)
    display_name: str | None = Field(default=None, max_length=80)
    email: str | None = Field(default=None, max_length=255)


class LoginIn(BaseModel):
    username: str = Field(
        min_length=1,
        max_length=80,
        validation_alias=AliasChoices("username", "identifier"),
    )
    password: str = Field(min_length=1, max_length=128)


class SessionOut(BaseModel):
    authenticated: bool
    auth_required: bool
    user: UserOut | None = None



# ---------------------------------------------------------------- preferences
class PreferencesOut(APIModel):
    id: str
    selected_avatar: str
    theme: str
    animation_intensity: str
    glass_transparency: str
    assistant_name: str
    greeting_style: str
    response_style: str
    show_sources: bool
    auto_title_conversations: bool
    text_scale: str
    prompt_strategy: str
    answer_language: str
    updated_at: datetime


class PreferencesUpdate(BaseModel):
    selected_avatar: Literal["female", "male"] | None = None
    theme: Literal["light", "dark", "system"] | None = None
    animation_intensity: Literal["full", "subtle", "off"] | None = None
    glass_transparency: Literal["low", "medium", "high"] | None = None
    assistant_name: str | None = Field(default=None, min_length=1, max_length=40)
    greeting_style: Literal["auto", "friendly", "minimal"] | None = None
    response_style: Literal["concise", "balanced", "detailed"] | None = None
    show_sources: bool | None = None
    auto_title_conversations: bool | None = None
    text_scale: Literal["small", "default", "large"] | None = None
    prompt_strategy: Literal["zero_shot", "few_shot", "instruction"] | None = None
    answer_language: Literal["auto", "english", "urdu"] | None = None


# ---------------------------------------------------------------- conversations
class ConversationOut(APIModel):
    id: str
    title: str
    is_pinned: bool
    created_at: datetime
    updated_at: datetime
    message_count: int = 0
    last_message_preview: str | None = None


class ConversationCreate(BaseModel):
    title: str | None = Field(default=None, max_length=160)


class ConversationUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=160)
    is_pinned: bool | None = None


class SourceOut(BaseModel):
    chunk_id: str
    document_id: str
    document_title: str
    category: str
    page_number: int | None = None
    source_url: str | None = None
    version: str | None = None
    source_authority: str | None = None
    excerpt: str
    score: float


class MessageOut(APIModel):
    id: str
    conversation_id: str
    role: str
    content: str
    created_at: datetime
    meta: dict[str, Any] = Field(default_factory=dict)


class FeedbackIn(BaseModel):
    rating: Literal["helpful", "not_helpful"]
    comment: str | None = Field(default=None, max_length=1000)


class SavedItemOut(APIModel):
    id: str
    message_id: str
    conversation_id: str
    note: str | None = None
    created_at: datetime
    conversation_title: str = "Conversation"
    message: MessageOut | None = None


# -------------------------------------------------------------------- chat
class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=12000)
    conversation_id: str | None = None
    attachment_ids: list[str] = Field(default_factory=list, max_length=5)
    category: str | None = Field(default=None, max_length=80)
    # Optional per-message overrides, used by the evaluation harness to compare
    # prompting strategies without changing the signed-in user's settings.
    prompt_strategy: Literal["zero_shot", "few_shot", "instruction"] | None = None
    answer_language: Literal["auto", "english", "urdu"] | None = None


# ----------------------------------------------------------------- documents
class DocumentOut(APIModel):
    id: str
    original_filename: str
    file_type: str
    file_size: int
    document_category: str
    folder: str | None
    processing_status: str
    processing_error: str | None = None
    page_count: int
    created_at: datetime
    updated_at: datetime

    @computed_field
    @property
    def file_url(self) -> str:
        return f"/api/documents/{self.id}/file"

    @computed_field
    @property
    def download_url(self) -> str:
        return f"/api/documents/{self.id}/file?download=true"


class DocumentUpdate(BaseModel):
    original_filename: str | None = Field(default=None, min_length=1, max_length=180)
    folder: str | None = Field(default=None, max_length=120)
    document_category: str | None = Field(default=None, max_length=80)


class DocumentPreviewOut(BaseModel):
    id: str
    kind: Literal["pdf", "text"]
    file_type: str
    file_url: str
    page_count: int
    content: str | None = None
    truncated: bool = False
    metadata: dict[str, Any] = Field(default_factory=dict)


# ------------------------------------------------------------------ knowledge
class KnowledgeCollectionOut(BaseModel):
    id: str
    slug: str
    name: str
    description: str
    icon: str
    is_seeded: bool
    document_count: int = 0
    indexed_count: int = 0
    chunk_count: int = 0
    last_indexed_at: datetime | None = None

    @field_serializer("last_indexed_at")
    def _serialise_last_indexed(self, value: datetime | None) -> str | None:
        return iso_utc(value)


class CollectionCreate(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    description: str = Field(default="", max_length=500)
    icon: str = Field(default="library", max_length=40)


class CollectionUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=80)
    description: str | None = Field(default=None, max_length=500)
    icon: str | None = Field(default=None, max_length=40)


class KnowledgeDocumentOut(APIModel):
    id: str
    title: str
    category: str
    category_name: str
    source_url: str | None
    campus: str | None
    version: str | None
    source_authority: str
    indexing_status: str
    indexing_error: str | None
    file_type: str
    file_size: int
    page_count: int
    chunk_count: int
    created_at: datetime
    updated_at: datetime
    last_indexed_at: datetime | None


class KnowledgeIngestResult(BaseModel):
    document: KnowledgeDocumentOut
    chunk_count: int
    status: str
    message: str


class KnowledgeSearchRequest(BaseModel):
    query: str = Field(min_length=2, max_length=1000)
    category: str | None = Field(default=None, max_length=80)
    top_k: int = Field(default=6, ge=1, le=20)


class KnowledgeSearchResponse(BaseModel):
    query: str
    results: list[SourceOut]
    minimum_relevance: float
    vector_store: str
    embedding_provider: str
    abstained: bool


class KnowledgeOverview(BaseModel):
    collections: int
    documents: int
    indexed_documents: int
    chunks: int
    pages_indexed: int = 0
    pages_required: int = 30
    meets_page_requirement: bool = False
    last_indexed_at: datetime | None = None
    embedding_provider: str
    embedding_model: str
    vector_store: str
    llm: dict[str, Any]

    @field_serializer("last_indexed_at")
    def _serialise_last_indexed(self, value: datetime | None) -> str | None:
        return iso_utc(value)


# ------------------------------------------------------------------- system
class ProviderStatus(BaseModel):
    configured: bool
    provider: str
    model: str | None = None
    mode: Literal["connected", "unconfigured"]
    message: str


class HealthOut(BaseModel):
    status: str
    app: str
    version: str
    environment: str
    database: str
    storage_writable: bool
    llm: ProviderStatus
    embeddings: dict[str, Any]
    vector_store: str
    counts: dict[str, int]


class StatsOut(BaseModel):
    conversations: int
    messages: int
    documents: int
    knowledge_documents: int
    knowledge_chunks: int
    saved_items: int
    storage_bytes: int


class SaveMessageIn(BaseModel):
    note: str | None = Field(default=None, max_length=500)


# --------------------------------------------------------------- streaming
class StreamMeta(BaseModel):
    conversation: ConversationOut
    user_message: MessageOut


class StreamDone(BaseModel):
    conversation: ConversationOut
    message: MessageOut
