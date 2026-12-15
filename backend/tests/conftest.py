"""Test configuration.

Environment variables are set before importing the app so tests run against an
isolated SQLite database and a temporary storage directory, never against the
developer's real data.
"""

from __future__ import annotations

import os
import shutil
import tempfile
from pathlib import Path

import pytest

TEST_ROOT = Path(tempfile.mkdtemp(prefix="alexa-tests-"))
os.environ["DATABASE_URL"] = f"sqlite:///{TEST_ROOT / 'test.db'}"
os.environ["STORAGE_DIR"] = str(TEST_ROOT / "storage")
os.environ["LLM_PROVIDER"] = "none"
os.environ["EMBEDDING_PROVIDER"] = "hash"
os.environ["VECTOR_STORE"] = "json"
os.environ["AUTH_REQUIRED"] = "false"
os.environ["MAX_UPLOAD_MB"] = "2"
os.environ["AUTO_IMPORT_CORPUS"] = "false"
os.environ["BOOTSTRAP_USERNAME"] = ""
os.environ["BOOTSTRAP_PASSWORD"] = ""
os.environ["AI_PROXY_URL"] = ""

from fastapi.testclient import TestClient  # noqa: E402

from app import rag  # noqa: E402
from app.config import settings  # noqa: E402
from app.database import SessionLocal  # noqa: E402
from app.main import app  # noqa: E402
from app.models import (  # noqa: E402
    Conversation,
    Document,
    Feedback,
    KnowledgeChunk,
    KnowledgeDocument,
    Message,
    RetrievalLog,
    SavedItem,
)


def _wipe_storage() -> None:
    for directory in (settings.documents_dir, settings.knowledge_dir, settings.processed_dir, settings.vector_store_dir):
        if directory.exists():
            for child in directory.iterdir():
                if child.is_dir():
                    shutil.rmtree(child, ignore_errors=True)
                else:
                    child.unlink(missing_ok=True)


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture(autouse=True)
def clean_state(client):
    """Start every test from an empty user-content state."""
    yield
    with SessionLocal() as db:
        db.query(RetrievalLog).delete()
        db.query(Feedback).delete()
        db.query(SavedItem).delete()
        db.query(Message).delete()
        db.query(Conversation).delete()
        db.query(Document).delete()
        db.query(KnowledgeChunk).delete()
        db.query(KnowledgeDocument).delete()
        db.commit()
    rag._store = None
    _wipe_storage()
    client.cookies.clear()


@pytest.fixture(scope="session")
def test_root() -> Path:
    return TEST_ROOT
