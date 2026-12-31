from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.models import ChatMessage, ChatSession, Chunk, Document, EvalRun, KnowledgeBase
from app.db.session import get_db

router = APIRouter(prefix="/api", tags=["system"])


@router.get("/health")
def health(db: Session = Depends(get_db)):
    db.execute(text("SELECT 1"))
    return {"status": "ok"}


@router.get("/system/status")
def status():
    s = get_settings()
    return {
        "app": s.app_name,
        "environment": s.environment,
        "database": "postgresql+pgvector" if s.is_postgres else "sqlite",
        "embedding": {"provider": s.embedding_provider, "model": s.embedding_model, "dim": s.embedding_dim},
        "reranker": {"enabled": s.reranker_enabled, "model": s.reranker_model if s.reranker_enabled else None},
        "llm": {
            "provider": s.llm_provider,
            "model": s.resolved_llm_model if s.llm_enabled else None,
            "enabled": s.llm_enabled,
        },
        "chunking": {"chunk_size": s.chunk_size, "chunk_overlap": s.chunk_overlap},
        "retrieval": {"candidates": s.retrieval_candidates, "rrf_k": s.rrf_k, "default_top_k": s.default_top_k},
        "max_upload_mb": s.max_upload_mb,
    }


@router.get("/stats")
def stats(db: Session = Depends(get_db)):
    def count(model):
        return db.scalar(select(func.count()).select_from(model)) or 0

    by_status = dict(db.execute(select(Document.status, func.count()).group_by(Document.status)).all())
    return {
        "knowledge_bases": count(KnowledgeBase),
        "documents": count(Document),
        "documents_by_status": by_status,
        "chunks": count(Chunk),
        "pages": int(db.scalar(select(func.coalesce(func.sum(Document.num_pages), 0))) or 0),
        "bytes": int(db.scalar(select(func.coalesce(func.sum(Document.size_bytes), 0))) or 0),
        "sessions": count(ChatSession),
        "questions": db.scalar(select(func.count()).select_from(ChatMessage).where(ChatMessage.role == "user")) or 0,
        "eval_runs": count(EvalRun),
    }
