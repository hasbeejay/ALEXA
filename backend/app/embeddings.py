"""Configurable embedding providers for the RAG pipeline.

Priority when EMBEDDING_PROVIDER=auto: local sentence-transformers if it is
installed, otherwise a deterministic local-hash embedder. The hash embedder is
lexical, not semantic — it exists so ingestion, indexing and retrieval can be
exercised offline, and the UI labels it as a development embedder.
"""

from __future__ import annotations

import hashlib
import importlib.util
import logging
import re
import threading
import time
from functools import lru_cache
from typing import Any

import httpx

from .config import settings

logger = logging.getLogger("alexa.embeddings")

TOKEN_RE = re.compile(r"[a-z0-9]+", re.IGNORECASE)


class EmbeddingError(RuntimeError):
    pass


def _retry_delay_seconds(response: httpx.Response) -> float:
    """Best-effort wait time for a rate-limited embedding response."""
    header = response.headers.get("retry-after")
    if header:
        try:
            return min(max(float(header), 1.0), 75.0)
        except ValueError:
            pass
    match = re.search(r"retry in ([0-9]+(?:\.[0-9]+)?)s", response.text)
    if match:
        return min(max(float(match.group(1)) + 1.0, 1.0), 75.0)
    return 30.0


class EmbeddingProvider:
    name: str = "base"
    model: str = ""

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        raise NotImplementedError

    def embed_query(self, text: str) -> list[float]:
        return self.embed_documents([text])[0]

    @property
    def dimensions(self) -> int | None:
        return None


class HashEmbeddingProvider(EmbeddingProvider):
    """Deterministic feature-hashing embedder (lexical baseline, no downloads)."""

    name = "local-hash"

    def __init__(self, dimensions: int | None = None):
        self._dimensions = dimensions or settings.hash_embedding_dimensions
        self.model = f"feature-hash-{self._dimensions}"

    @property
    def dimensions(self) -> int:
        return self._dimensions

    def _embed(self, text: str) -> list[float]:
        vector = [0.0] * self._dimensions
        tokens = TOKEN_RE.findall(text.lower())
        features: list[str] = []
        for token in tokens:
            features.append(token)
            if len(token) > 3:
                # Character trigrams give partial robustness to typos/inflections.
                features.extend("~" + token[i : i + 3] for i in range(len(token) - 2))
        for a, b in zip(tokens, tokens[1:]):
            features.append(a + "_" + b)
        for feature in features:
            digest = hashlib.blake2b(feature.encode("utf-8"), digest_size=8).digest()
            number = int.from_bytes(digest, "big")
            index = number % self._dimensions
            sign = 1.0 if (number >> 63) & 1 else -1.0
            vector[index] += sign
        norm = sum(value * value for value in vector) ** 0.5
        if norm > 0:
            vector = [value / norm for value in vector]
        return vector

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        return [self._embed(text) for text in texts]


class SentenceTransformerProvider(EmbeddingProvider):
    name = "sentence-transformers"

    def __init__(self, model: str):
        self.model = model
        self._encoder: Any = None
        self._lock = threading.Lock()

    def _load(self):
        if self._encoder is None:
            with self._lock:
                if self._encoder is None:
                    try:
                        from sentence_transformers import SentenceTransformer
                    except ImportError as exc:  # pragma: no cover - optional dependency
                        raise EmbeddingError(
                            "sentence-transformers is not installed. Install backend/requirements-ai.txt or set EMBEDDING_PROVIDER=hash."
                        ) from exc
                    logger.info("Loading embedding model %s", self.model)
                    self._encoder = SentenceTransformer(self.model)
        return self._encoder

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        encoder = self._load()
        vectors = encoder.encode(texts, normalize_embeddings=True, show_progress_bar=False)
        return [list(map(float, vector)) for vector in vectors]

    @property
    def dimensions(self) -> int | None:
        if self._encoder is None:
            return None
        try:
            return int(self._encoder.get_sentence_embedding_dimension())
        except Exception:  # pragma: no cover
            return None


class OpenAICompatibleEmbeddingProvider(EmbeddingProvider):
    """OpenAI `/embeddings` protocol. Also used for Gemini's OpenAI-compatible endpoint."""

    def __init__(
        self,
        name: str,
        api_key: str,
        base_url: str,
        model: str,
        dimensions: int | None = None,
    ):
        self.name = name
        self.api_key = api_key
        self.base_url = base_url.rstrip("/")
        self.model = model
        self._dimensions = dimensions
        self._requested_dimensions = dimensions

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        # Gemini counts each input text against the request quota; packing up to
        # 96 texts per call keeps ingestion within the free-tier rate limit.
        batch_size = 96
        vectors: list[list[float]] = []
        headers = {"Authorization": f"Bearer {self.api_key}", "Content-Type": "application/json"}
        try:
            with httpx.Client(timeout=httpx.Timeout(60.0, connect=10.0), proxy=settings.ai_proxy) as client:
                for start in range(0, len(texts), batch_size):
                    batch = texts[start : start + batch_size]
                    body: dict[str, Any] = {"model": self.model, "input": batch}
                    if self._requested_dimensions:
                        body["dimensions"] = self._requested_dimensions
                    response = None
                    for attempt in range(5):
                        response = client.post(f"{self.base_url}/embeddings", headers=headers, json=body)
                        if response.status_code != 429:
                            break
                        # Free-tier embedding quotas are counted per input text and
                        # reset every minute. Wait for the delay the provider asks
                        # for, then retry the same batch instead of failing startup.
                        delay = _retry_delay_seconds(response)
                        logger.warning(
                            "Embedding provider %s rate-limited (HTTP 429); retrying in %.1fs (attempt %d/5)",
                            self.name,
                            delay,
                            attempt + 1,
                        )
                        time.sleep(delay)
                    assert response is not None
                    if response.status_code >= 400:
                        raise EmbeddingError(f"Embedding provider {self.name} returned HTTP {response.status_code}.")
                    data = response.json().get("data") or []
                    data.sort(key=lambda item: item.get("index", 0))
                    vectors.extend(list(map(float, item["embedding"])) for item in data)
        except httpx.HTTPError as exc:
            raise EmbeddingError(f"Could not reach the {self.name} embedding provider.") from exc
        if len(vectors) != len(texts):
            raise EmbeddingError(f"The {self.name} embedding provider returned an unexpected number of vectors.")
        if vectors:
            self._dimensions = len(vectors[0])
        return vectors

    @property
    def dimensions(self) -> int | None:
        return self._dimensions


@lru_cache(maxsize=8)
def get_embedding_provider() -> EmbeddingProvider:
    choice = (settings.embedding_provider or "auto").strip().lower()

    if choice == "auto":
        if importlib.util.find_spec("sentence_transformers") is not None:
            return SentenceTransformerProvider(settings.embedding_model)
        return HashEmbeddingProvider()

    if choice in {"hash", "local-hash", "local_hash", "dev"}:
        return HashEmbeddingProvider()

    if choice in {"sentence-transformers", "sentence_transformers", "local"}:
        return SentenceTransformerProvider(settings.embedding_model)

    if choice == "openai":
        if not settings.openai_api_key:
            raise EmbeddingError("EMBEDDING_PROVIDER=openai requires OPENAI_API_KEY.")
        return OpenAICompatibleEmbeddingProvider(
            "openai", settings.openai_api_key, settings.openai_base_url, settings.openai_embedding_model
        )

    if choice == "gemini":
        if not settings.gemini_api_key:
            raise EmbeddingError("EMBEDDING_PROVIDER=gemini requires GEMINI_API_KEY.")
        return OpenAICompatibleEmbeddingProvider(
            "gemini",
            settings.gemini_api_key,
            "https://generativelanguage.googleapis.com/v1beta/openai",
            settings.gemini_embedding_model,
            dimensions=settings.gemini_embedding_dimensions or None,
        )

    raise EmbeddingError(f"Unknown EMBEDDING_PROVIDER={choice!r}.")


def embedding_status() -> dict[str, Any]:
    choice = (settings.embedding_provider or "auto").strip().lower()
    try:
        provider = get_embedding_provider()
    except EmbeddingError as exc:
        return {
            "provider": "unavailable",
            "model": None,
            "dimensions": None,
            "configured": False,
            "message": str(exc),
        }
    is_hash = isinstance(provider, HashEmbeddingProvider)
    message = (
        "Using the built-in lexical hash embedder (development baseline). Install requirements-ai.txt for semantic embeddings."
        if is_hash
        else f"Using {provider.name} embeddings ({provider.model})."
    )
    return {
        "provider": provider.name,
        "model": provider.model,
        "dimensions": provider.dimensions,
        "configured": True,
        "message": message,
    }
