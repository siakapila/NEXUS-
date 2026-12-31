"""Pydantic request/response schemas."""
from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ----------------------------------------------------------------------------- knowledge bases
class KnowledgeBaseCreate(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=2000)


class KnowledgeBaseUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=2000)


class KnowledgeBaseOut(ORM):
    id: str
    name: str
    description: str
    embedding_model: str
    created_at: datetime
    updated_at: datetime
    document_count: int = 0
    chunk_count: int = 0
    total_pages: int = 0
    total_bytes: int = 0


# ----------------------------------------------------------------------------- documents
class DocumentOut(ORM):
    id: str
    kb_id: str
    filename: str
    content_type: str
    size_bytes: int
    num_pages: int
    num_chunks: int
    num_chars: int
    status: str
    error: str | None
    processing_ms: float
    created_at: datetime
    updated_at: datetime


class ChunkOut(ORM):
    id: str
    document_id: str
    chunk_index: int
    page_number: int
    content: str
    token_count: int


class ChunkPage(BaseModel):
    items: list[ChunkOut]
    total: int


# ----------------------------------------------------------------------------- search & chat
class SearchRequest(BaseModel):
    query: str = Field(min_length=1, max_length=2000)
    mode: str = "hybrid_rerank"
    top_k: int = Field(default=8, ge=1, le=50)
    document_ids: list[str] | None = None
    semantic_weight: float = Field(default=1.0, ge=0, le=5)
    bm25_weight: float = Field(default=1.0, ge=0, le=5)


class SearchResult(BaseModel):
    chunk_id: str
    document_id: str
    filename: str
    page_number: int
    chunk_index: int
    content: str
    score: float
    scores: dict[str, float]


class SearchResponse(BaseModel):
    query: str
    mode: str
    results: list[SearchResult]
    timings_ms: dict[str, float]


class ChatRequest(BaseModel):
    kb_id: str
    question: str = Field(min_length=1, max_length=4000)
    session_id: str | None = None
    mode: str = "hybrid_rerank"
    top_k: int = Field(default=6, ge=1, le=20)
    document_ids: list[str] | None = None
    use_llm: bool = True
    answer_mode: str | None = None  # "llm" | "local" | "retrieve"


class ChatMessageOut(ORM):
    id: str
    role: str
    content: str
    citations: list | None = None
    meta: dict | None = None
    created_at: datetime


class ChatSessionOut(ORM):
    id: str
    kb_id: str
    title: str
    created_at: datetime
    updated_at: datetime


class ChatSessionDetail(ChatSessionOut):
    messages: list[ChatMessageOut]


class ChatResponse(BaseModel):
    session_id: str
    message: ChatMessageOut


# ----------------------------------------------------------------------------- evaluation
class EvalItem(BaseModel):
    query: str = Field(min_length=1)
    relevant_chunk_ids: list[str] = Field(min_length=1)


class EvalDatasetCreate(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    items: list[EvalItem] = Field(min_length=1)


class EvalDatasetSynthetic(BaseModel):
    name: str = Field(default="Synthetic benchmark", max_length=200)
    num_questions: int = Field(default=20, ge=1, le=200)
    seed: int | None = None


class EvalDatasetOut(ORM):
    id: str
    kb_id: str
    name: str
    source: str
    items: list[dict]
    created_at: datetime


class EvalRunCreate(BaseModel):
    dataset_id: str
    modes: list[str] = ["semantic", "bm25", "hybrid", "hybrid_rerank"]
    ks: list[int] = [1, 3, 5, 10]


class EvalRunOut(ORM):
    id: str
    kb_id: str
    dataset_id: str
    config: dict
    metrics: dict
    per_query: list
    duration_ms: float
    created_at: datetime


class EvalRunSummary(ORM):
    id: str
    kb_id: str
    dataset_id: str
    config: dict
    metrics: dict
    duration_ms: float
    created_at: datetime
