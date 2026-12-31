"""Document ingestion pipeline: extract -> chunk -> embed -> store."""
from __future__ import annotations

import logging
import time
from pathlib import Path

from sqlalchemy import delete

from app.db.models import Chunk, Document
from app.db.session import SessionLocal
from app.services.chunking import chunk_pages
from app.services.embeddings import get_embedder
from app.services.extraction import extract_pages

log = logging.getLogger(__name__)


def build_embedding_text(filename: str, page: int, content: str) -> str:
    """Contextual embedding: prepend lightweight document context to each chunk before embedding."""
    title = Path(filename).stem.replace("_", " ").replace("-", " ")
    return f"Document: {title} | Page {page}\n{content}"


def ingest_document(document_id: str) -> None:
    """Runs in a background task. Updates the document's status to ready/failed."""
    db = SessionLocal()
    t0 = time.perf_counter()
    try:
        doc = db.get(Document, document_id)
        if doc is None:
            return
        data = Path(doc.storage_path).read_bytes()
        pages = extract_pages(doc.filename, data)
        chunks = chunk_pages(pages)
        if not chunks:
            raise ValueError("Document produced no chunks")
        embedder = get_embedder()
        vectors = embedder.embed_documents([build_embedding_text(doc.filename, c.page_number, c.content) for c in chunks])

        db.execute(delete(Chunk).where(Chunk.document_id == doc.id))
        db.add_all(
            Chunk(
                document_id=doc.id,
                kb_id=doc.kb_id,
                chunk_index=c.index,
                page_number=c.page_number,
                content=c.content,
                token_count=c.token_count,
                embedding=vectors[i],
            )
            for i, c in enumerate(chunks)
        )
        doc.num_pages = len(pages)
        doc.num_chunks = len(chunks)
        doc.num_chars = sum(len(p.text) for p in pages)
        doc.status = "ready"
        doc.error = None
        doc.processing_ms = (time.perf_counter() - t0) * 1000
        db.commit()
        log.info("Ingested %s: %d pages, %d chunks in %.0f ms", doc.filename, len(pages), len(chunks), doc.processing_ms)
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        log.exception("Ingestion failed for %s", document_id)
        doc = db.get(Document, document_id)
        if doc is not None:
            doc.status = "failed"
            doc.error = str(exc)[:2000]
            doc.processing_ms = (time.perf_counter() - t0) * 1000
            db.commit()
    finally:
        db.close()
