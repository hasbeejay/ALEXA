"""Small shared helpers used across the backend."""

from __future__ import annotations

import re
import unicodedata
import uuid
from datetime import UTC, datetime
from pathlib import Path

from .config import settings

ALLOWED_EXTENSIONS = {
    "pdf",
    "docx",
    "xlsx",
    "txt",
    "md",
    "markdown",
    "html",
    "htm",
}


def utcnow() -> datetime:
    return datetime.now(UTC)


def iso_utc(value: datetime | None) -> str | None:
    if value is None:
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=UTC)
    return value.astimezone(UTC).isoformat().replace("+00:00", "Z")


def new_id() -> str:
    return str(uuid.uuid4())


def slugify(value: str, fallback: str = "item") -> str:
    normalised = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode()
    slug = re.sub(r"[^a-zA-Z0-9]+", "-", normalised).strip("-").lower()
    return slug or fallback


def safe_display_filename(filename: str) -> str:
    """Keep a human-readable original name, never a filesystem path."""
    name = Path(filename or "document").name
    name = re.sub(r"[\x00-\x1f\x7f]", "", name).strip()
    name = name.replace("\\", "").replace("/", "")
    if not name:
        name = "document"
    return name[:180]


def file_extension(filename: str) -> str:
    ext = Path(filename).suffix.lower().lstrip(".")
    return "md" if ext == "markdown" else ext


def resolve_storage_path(relative_path: str) -> Path:
    """Resolve a stored relative path and refuse anything outside storage."""
    base = settings.storage_dir.resolve()
    candidate = (base / relative_path).resolve()
    if candidate != base and base not in candidate.parents:
        raise ValueError("Invalid storage path")
    return candidate


def relative_storage_path(path: Path) -> str:
    return str(path.resolve().relative_to(settings.storage_dir.resolve()))


def truncate(text: str, limit: int) -> str:
    text = " ".join(text.split())
    if len(text) <= limit:
        return text
    return text[: limit - 1].rstrip() + "…"


def title_from_message(message: str) -> str:
    cleaned = re.sub(r"[#*`>_~\[\]()]", "", message)
    cleaned = " ".join(cleaned.split())
    if not cleaned:
        return "New conversation"
    if len(cleaned) <= 58:
        return cleaned
    cut = cleaned[:58].rsplit(" ", 1)[0]
    return (cut or cleaned[:58]) + "…"
