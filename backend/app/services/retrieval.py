"""Hybrid retrieval: dense vector search + BM25, fused with Reciprocal Rank Fusion, optional cross-encoder rerank."""
from __future__ import annotations

import logging
import threading
import time
from dataclasses import dataclass, field
from typing import Literal

import numpy as np
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.models import Chunk, Document
from app.services.bm25 import BM25Index
from app.services.embeddings import get_embedder
from app.services.reranker import get_reranker

log = logging.getLogger(__name__)

RetrievalMode = Literal["semantic", "bm25", "hybrid", "hybrid_rerank"]
RETRIEVAL_MODES: tuple[str, ...] = ("semantic", "bm25", "hybrid", "hybrid_rerank")


@dataclass
class RetrievedChunk:
    chunk_id: str
    document_id: str
    filename: str
    page_number: int
    chunk_index: int
    content: str
    score: float = 0.0
    scores: dict[str, float] = field(default_factory=dict)

    def to_dict(self) -> dict:
        return {
            "chunk_id": self.chunk_id,
            "document_id": self.document_id,
            "filename": self.filename,
            "page_number": self.page_number,
            "chunk_index": self.chunk_index,
            "content": self.content,
            "score": round(self.score, 6),
            "scores": {k: round(v, 6) for k, v in self.scores.items()},
        }


@dataclass
class RetrievalResult:
    chunks: list[RetrievedChunk]
    timings: dict[str, float]
    mode: str


class _KBIndex:
    """In-memory per-KB index (BM25 always; dense matrix only when not using pgvector)."""

    def __init__(self, signature: tuple, ids: list[str], doc_ids: list[str], texts: list[str], matrix: np.ndarray | None):
        self.signature = signature
        self.ids = ids
        self.doc_ids = np.asarray(doc_ids)
        self.id_pos = {cid: i for i, cid in enumerate(ids)}
        self.bm25 = BM25Index(ids, texts)
        self.matrix = matrix


class Retriever:
    def __init__(self):
        self.settings = get_settings()
        self._cache: dict[str, _KBIndex] = {}
        self._lock = threading.Lock()

    # ------------------------------------------------------------------ index management
    def _signature(self, db: Session, kb_id: str) -> tuple:
        row = db.execute(
            select(func.count(Document.id), func.coalesce(func.sum(Document.num_chunks), 0), func.max(Document.updated_at))
            .where(Document.kb_id == kb_id, Document.status == "ready")
        ).one()
        return (int(row[0]), int(row[1]), str(row[2]))

    def _get_index(self, db: Session, kb_id: str) -> _KBIndex:
        sig = self._signature(db, kb_id)
        cached = self._cache.get(kb_id)
        if cached and cached.signature == sig:
            return cached
        with self._lock:
            cached = self._cache.get(kb_id)
            if cached and cached.signature == sig:
                return cached
            t0 = time.perf_counter()
            cols = [Chunk.id, Chunk.document_id, Chunk.content]
            if not self.settings.is_postgres:
                cols.append(Chunk.embedding)
            rows = db.execute(
                select(*cols)
                .join(Document, Document.id == Chunk.document_id)
                .where(Chunk.kb_id == kb_id, Document.status == "ready")
                .order_by(Chunk.document_id, Chunk.chunk_index)
            ).all()
            ids = [r[0] for r in rows]
            doc_ids = [r[1] for r in rows]
            texts = [r[2] for r in rows]
            matrix = None
            if not self.settings.is_postgres:
                dim = self.settings.embedding_dim
                matrix = np.vstack([r[3] for r in rows]).astype(np.float32) if rows else np.zeros((0, dim), np.float32)
            idx = _KBIndex(sig, ids, doc_ids, texts, matrix)
            self._cache[kb_id] = idx
            log.info("Built index for KB %s: %d chunks in %.0f ms", kb_id, len(ids), (time.perf_counter() - t0) * 1000)
            return idx

    def invalidate(self, kb_id: str) -> None:
        self._cache.pop(kb_id, None)

    # ------------------------------------------------------------------ retrievers
    def _semantic(
        self, db: Session, kb_id: str, idx: _KBIndex, qvec: np.ndarray, k: int, doc_filter: set[str] | None
    ) -> list[tuple[str, float]]:
        if self.settings.is_postgres:
            dist = Chunk.embedding.cosine_distance(qvec)
            stmt = (
                select(Chunk.id, (1 - dist).label("sim"))
                .join(Document, Document.id == Chunk.document_id)
                .where(Chunk.kb_id == kb_id, Document.status == "ready")
                .order_by(dist)
                .limit(k)
            )
            if doc_filter:
                stmt = stmt.where(Chunk.document_id.in_(doc_filter))
            return [(r[0], float(r[1])) for r in db.execute(stmt).all()]
        if idx.matrix is None or idx.matrix.shape[0] == 0:
            return []
        sims = idx.matrix @ qvec
        if doc_filter:
            mask = np.isin(idx.doc_ids, list(doc_filter))
            sims = np.where(mask, sims, -np.inf)
        k = min(k, sims.shape[0])
        top = np.argpartition(-sims, k - 1)[:k]
        top = top[np.argsort(-sims[top])]
        return [(idx.ids[i], float(sims[i])) for i in top if np.isfinite(sims[i])]

    def _bm25(self, idx: _KBIndex, query: str, k: int, doc_filter: set[str] | None) -> list[tuple[str, float]]:
        hits = idx.bm25.search(query, k * 4 if doc_filter else k)
        if doc_filter:
            hits = [h for h in hits if idx.doc_ids[idx.id_pos[h[0]]] in doc_filter]
        return hits[:k]

    @staticmethod
    def rrf(rankings: list[list[tuple[str, float]]], k: int = 60, weights: list[float] | None = None) -> list[tuple[str, float]]:
        weights = weights or [1.0] * len(rankings)
        fused: dict[str, float] = {}
        for w, ranking in zip(weights, rankings):
            for rank, (cid, _) in enumerate(ranking, start=1):
                fused[cid] = fused.get(cid, 0.0) + w / (k + rank)
        return sorted(fused.items(), key=lambda x: x[1], reverse=True)

    # ------------------------------------------------------------------ public API
    def retrieve(
        self,
        db: Session,
        kb_id: str,
        query: str,
        mode: str = "hybrid_rerank",
        top_k: int | None = None,
        document_ids: list[str] | None = None,
        semantic_weight: float = 1.0,
        bm25_weight: float = 1.0,
    ) -> RetrievalResult:
        if mode not in RETRIEVAL_MODES:
            raise ValueError(f"Unknown retrieval mode '{mode}'")
        s = self.settings
        top_k = top_k or s.default_top_k
        n_cand = max(s.retrieval_candidates, top_k * 3)
        doc_filter = set(document_ids) if document_ids else None
        timings: dict[str, float] = {}

        t0 = time.perf_counter()
        idx = self._get_index(db, kb_id)
        timings["index"] = (time.perf_counter() - t0) * 1000
        if not idx.ids:
            return RetrievalResult([], timings, mode)

        sem_hits: list[tuple[str, float]] = []
        bm_hits: list[tuple[str, float]] = []
        if mode != "bm25":
            t = time.perf_counter()
            qvec = get_embedder().embed_query(query)
            timings["embed"] = (time.perf_counter() - t) * 1000
            t = time.perf_counter()
            sem_hits = self._semantic(db, kb_id, idx, qvec, n_cand, doc_filter)
            timings["semantic"] = (time.perf_counter() - t) * 1000
        if mode != "semantic":
            t = time.perf_counter()
            bm_hits = self._bm25(idx, query, n_cand, doc_filter)
            timings["bm25"] = (time.perf_counter() - t) * 1000

        sem_map = dict(sem_hits)
        bm_map = dict(bm_hits)
        if mode == "semantic":
            ranked = sem_hits
        elif mode == "bm25":
            ranked = bm_hits
        else:
            ranked = self.rrf([sem_hits, bm_hits], k=s.rrf_k, weights=[semantic_weight, bm25_weight])
        rrf_map = dict(ranked) if mode in ("hybrid", "hybrid_rerank") else {}

        rerank_pool = ranked[: max(top_k * 3, 20)] if mode == "hybrid_rerank" else ranked[:top_k]
        chunks = self._hydrate(db, [cid for cid, _ in rerank_pool])
        for c in chunks:
            if c.chunk_id in sem_map:
                c.scores["semantic"] = sem_map[c.chunk_id]
            if c.chunk_id in bm_map:
                c.scores["bm25"] = bm_map[c.chunk_id]
            if c.chunk_id in rrf_map:
                c.scores["rrf"] = rrf_map[c.chunk_id]
        base_scores = dict(rerank_pool)
        for c in chunks:
            c.score = base_scores[c.chunk_id]

        if mode == "hybrid_rerank":
            reranker = get_reranker()
            if reranker is not None and chunks:
                t = time.perf_counter()
                scores = reranker.score(query, [c.content for c in chunks])
                timings["rerank"] = (time.perf_counter() - t) * 1000
                for c, sc in zip(chunks, scores):
                    c.scores["rerank"] = sc
                    c.score = sc
                chunks.sort(key=lambda c: c.score, reverse=True)
        chunks = chunks[:top_k]
        timings["total"] = (time.perf_counter() - t0) * 1000
        return RetrievalResult(chunks, timings, mode)

    def ranked_ids(self, db: Session, kb_id: str, query: str, mode: str, top_k: int) -> list[str]:
        return [c.chunk_id for c in self.retrieve(db, kb_id, query, mode=mode, top_k=top_k).chunks]

    @staticmethod
    def _hydrate(db: Session, ids: list[str]) -> list[RetrievedChunk]:
        if not ids:
            return []
        rows = db.execute(
            select(Chunk.id, Chunk.document_id, Document.filename, Chunk.page_number, Chunk.chunk_index, Chunk.content)
            .join(Document, Document.id == Chunk.document_id)
            .where(Chunk.id.in_(ids))
        ).all()
        by_id = {r[0]: RetrievedChunk(r[0], r[1], r[2], r[3], r[4], r[5]) for r in rows}
        return [by_id[i] for i in ids if i in by_id]


_retriever: Retriever | None = None


def get_retriever() -> Retriever:
    global _retriever
    if _retriever is None:
        _retriever = Retriever()
    return _retriever
