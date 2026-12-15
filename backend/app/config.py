"""Centralised application configuration.

Every setting can be overridden with an environment variable (or a `.env` file
in the repository root). Secrets are never hardcoded here.
"""

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT_DIR = Path(__file__).resolve().parents[2]
DEFAULT_STORAGE_DIR = ROOT_DIR / "storage"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(ROOT_DIR / ".env", ROOT_DIR / "backend" / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    # ------------------------------------------------------------------ app
    app_name: str = "ALEXA"
    app_description: str = "Air University Learning & EXploration Assistant"
    app_version: str = "0.1.0"
    environment: str = "development"
    api_prefix: str = "/api"
    debug: bool = True
    cors_origins: str = (
        "http://localhost:5173,http://127.0.0.1:5173,"
        "http://localhost:4173,http://127.0.0.1:4173"
    )

    # --------------------------------------------------------------- storage
    storage_dir: Path = DEFAULT_STORAGE_DIR
    max_upload_mb: int = 25

    # -------------------------------------------------------------- database
    # PostgreSQL is the primary database. SQLite keeps local development
    # zero-config; both use exactly the same SQLAlchemy models.
    database_url: str = f"sqlite:///{DEFAULT_STORAGE_DIR / 'alexa.db'}"

    # ------------------------------------------------------------------ auth
    auth_required: bool = False
    session_cookie_name: str = "alexa_session"
    session_ttl_days: int = 14
    demo_email: str = "student@alexa.local"
    demo_username: str = "student"
    demo_display_name: str = "Local Student"
    # The local demo profile is an administrator so knowledge ingestion can be
    # exercised offline. Real deployments must set AUTH_REQUIRED=true.
    demo_role: str = "administrator"

    # ------------------------------------------------------------------- LLM
    # none | auto | huggingface | openai | gemini | groq | ollama
    llm_provider: str = "none"
    llm_temperature: float = 0.35
    llm_max_tokens: int = 1200
    llm_timeout_seconds: int = 90

    # Hugging Face Inference Providers (open models served through the
    # OpenAI-compatible router). This is the recommended path for the course
    # requirement "use an open LLM from Hugging Face".
    hf_token: str | None = None
    hf_model: str = "mistralai/Mistral-7B-Instruct-v0.3"
    hf_base_url: str = "https://router.huggingface.co/v1"

    openai_api_key: str | None = None
    openai_model: str = "gpt-4o-mini"
    openai_base_url: str = "https://api.openai.com/v1"

    gemini_api_key: str | None = None
    gemini_model: str = "gemini-3.5-flash-lite"

    groq_api_key: str | None = None
    groq_model: str = "llama-3.3-70b-versatile"
    groq_base_url: str = "https://api.groq.com/openai/v1"

    ollama_base_url: str = "http://localhost:11434"
    ollama_model: str = "llama3.1"

    # Optional explicit HTTP(S) proxy URL for outbound AI provider calls.
    # httpx otherwise honours the standard HTTPS_PROXY environment variable.
    ai_proxy_url: str | None = None

    # ------------------------------------------------------------- embeddings
    # auto | hash | sentence-transformers | openai | gemini
    embedding_provider: str = "auto"
    embedding_model: str = "all-MiniLM-L6-v2"  # sentence-transformers model
    openai_embedding_model: str = "text-embedding-3-small"
    gemini_embedding_model: str = "gemini-embedding-001"
    gemini_embedding_dimensions: int = 768
    hash_embedding_dimensions: int = 512

    # auto | chroma | json
    vector_store: str = "auto"

    # ------------------------------------------------------------ bootstrap
    # Optional first-run provisioning. Both steps are idempotent: an existing
    # username is never overwritten and an already-indexed corpus is skipped.
    bootstrap_username: str | None = None
    bootstrap_password: str | None = None
    bootstrap_display_name: str | None = None
    bootstrap_role: str = "administrator"
    auto_import_corpus: bool = False
    corpus_file: str | None = None
    corpus_title: str = "AU Islamabad Complete Guide"
    corpus_collection: str = "general"
    corpus_source_url: str = "https://www.au.edu.pk/"
    corpus_source_authority: str = (
        "Air University official sources (au.edu.pk, webdata.au.edu.pk, Academic Regulations PDF)"
    )
    corpus_version: str = "2026-12-15"

    # -------------------------------------------------------------------- RAG
    retrieval_top_k: int = 6
    chunk_size: int = 900
    chunk_overlap: int = 150
    min_relevance: float = 0.12

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024

    @property
    def frontend_dist(self) -> Path:
        return ROOT_DIR / "frontend" / "dist"

    @property
    def is_sqlite(self) -> bool:
        return self.database_url.startswith("sqlite")

    @property
    def ai_proxy(self) -> str | None:
        value = (self.ai_proxy_url or "").strip()
        return value or None

    @property
    def corpus_path(self) -> Path:
        if self.corpus_file:
            candidate = Path(self.corpus_file).expanduser()
            return candidate if candidate.is_absolute() else ROOT_DIR / candidate
        for candidate in (
            ROOT_DIR / "corpus" / "AU_Islamabad_Complete_Guide.xlsx",
            ROOT_DIR / "AU_Islamabad_Complete_Guide.xlsx",
        ):
            if candidate.is_file():
                return candidate
        return ROOT_DIR / "AU_Islamabad_Complete_Guide.xlsx"

    def ensure_directories(self) -> None:
        for path in (
            self.storage_dir,
            self.documents_dir,
            self.knowledge_dir,
            self.processed_dir,
            self.vector_store_dir,
        ):
            path.mkdir(parents=True, exist_ok=True)

    @property
    def documents_dir(self) -> Path:
        return self.storage_dir / "documents"

    @property
    def knowledge_dir(self) -> Path:
        return self.storage_dir / "knowledge"

    @property
    def processed_dir(self) -> Path:
        return self.storage_dir / "processed"

    @property
    def vector_store_dir(self) -> Path:
        return self.storage_dir / "vector_store"


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    settings.ensure_directories()
    return settings


settings = get_settings()
