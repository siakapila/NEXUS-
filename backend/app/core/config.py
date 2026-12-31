"""Application configuration loaded from environment variables / .env."""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parents[2]

# OpenAI-compatible endpoints for supported LLM providers.
LLM_BASE_URLS = {
    "openai": "https://api.openai.com/v1",
    "gemini": "https://generativelanguage.googleapis.com/v1beta/openai",
    "groq": "https://api.groq.com/openai/v1",
    "openrouter": "https://openrouter.ai/api/v1",
    "ollama": "http://localhost:11434/v1",
}

LLM_DEFAULT_MODELS = {
    "openai": "gpt-4o-mini",
    "gemini": "gemini-flash-lite-latest",
    "groq": "llama-3.3-70b-versatile",
    "openrouter": "meta-llama/llama-3.3-70b-instruct",
    "ollama": "llama3.1",
}


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=BASE_DIR / ".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "NEXUS"
    environment: str = "development"
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"

    # Database: PostgreSQL + pgvector in production, SQLite fallback for local dev.
    database_url: str = f"sqlite:///{(BASE_DIR / 'data' / 'nexus.db').as_posix()}"

    storage_dir: Path = BASE_DIR / "data" / "uploads"
    model_cache_dir: Path = BASE_DIR / ".cache" / "models"
    max_upload_mb: int = 50

    # Chunking
    chunk_size: int = 1000
    chunk_overlap: int = 150
    min_chunk_chars: int = 40

    # Embeddings
    embedding_provider: str = "fastembed"  # fastembed | openai
    embedding_model: str = "BAAI/bge-small-en-v1.5"
    embedding_dim: int = 384
    embedding_batch_size: int = 32
    openai_embedding_api_key: str | None = None

    # Reranking
    reranker_enabled: bool = True
    reranker_model: str = "Xenova/ms-marco-MiniLM-L-6-v2"

    # Retrieval
    retrieval_candidates: int = 30  # per retriever before fusion
    rrf_k: int = 60
    default_top_k: int = 6

    # LLM
    llm_provider: str = "none"  # gemini | openai | groq | openrouter | ollama | none
    llm_api_key: str | None = None
    llm_model: str | None = None
    llm_base_url: str | None = None
    llm_temperature: float = 0.1
    llm_max_tokens: int = 1024
    llm_timeout: float = 90.0

    @property
    def is_postgres(self) -> bool:
        return self.database_url.startswith("postgresql")

    @property
    def resolved_llm_base_url(self) -> str | None:
        return self.llm_base_url or LLM_BASE_URLS.get(self.llm_provider)

    @property
    def resolved_llm_model(self) -> str | None:
        return self.llm_model or LLM_DEFAULT_MODELS.get(self.llm_provider)

    @property
    def llm_enabled(self) -> bool:
        if self.llm_provider == "none" or not self.resolved_llm_base_url:
            return False
        return bool(self.llm_api_key) or self.llm_provider == "ollama"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    s = Settings()
    if not s.database_url or not s.database_url.strip():
        s.database_url = f"sqlite:///{(BASE_DIR / 'data' / 'nexus.db').as_posix()}"
    if s.database_url.startswith("postgres://"):
        s.database_url = s.database_url.replace("postgres://", "postgresql+psycopg://", 1)
    elif s.database_url.startswith("postgresql://"):
        s.database_url = s.database_url.replace("postgresql://", "postgresql+psycopg://", 1)
    s.storage_dir.mkdir(parents=True, exist_ok=True)
    s.model_cache_dir.mkdir(parents=True, exist_ok=True)
    if s.database_url.startswith("sqlite"):
        (BASE_DIR / "data").mkdir(parents=True, exist_ok=True)
    return s
