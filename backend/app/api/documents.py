from __future__ import annotations

import mimetypes
import re
from pathlib import Path

from fastapi import APIRouter, BackgroundTasks, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_doc_or_404, get_kb_or_404
from app.core.config import get_settings
from app.db.models import Chunk, Document
from app.db.session import get_db
from app.schemas import ChunkOut, ChunkPage, DocumentOut
from app.services.extraction import SUPPORTED_EXTENSIONS
from app.services.ingestion import ingest_document
from app.services.retrieval import get_retriever

router = APIRouter(prefix="/api", tags=["documents"])


def _safe_name(name: str) -> str:
    name = Path(name).name
    return re.sub(r"[^\w.\- ()]+", "_", name)[:200] or "document"


@router.get("/knowledge-bases/{kb_id}/documents", response_model=list[DocumentOut])
def list_documents(kb_id: str, db: Session = Depends(get_db)):
    get_kb_or_404(db, kb_id)
    return db.scalars(select(Document).where(Document.kb_id == kb_id).order_by(Document.created_at.desc())).all()


@router.post("/knowledge-bases/{kb_id}/documents", response_model=list[DocumentOut], status_code=201)
async def upload_documents(
    kb_id: str,
    background: BackgroundTasks,
    files: list[UploadFile] = File(...),
    db: Session = Depends(get_db),
):
    s = get_settings()
    kb = get_kb_or_404(db, kb_id)
    if not files:
        raise HTTPException(400, "No files provided")
    created: list[Document] = []
    errors: list[str] = []
    kb_dir = s.storage_dir / kb.id
    kb_dir.mkdir(parents=True, exist_ok=True)
    for f in files:
        fname = _safe_name(f.filename or "document")
        ext = Path(fname).suffix.lower()
        if ext not in SUPPORTED_EXTENSIONS:
            errors.append(f"{fname}: unsupported type")
            continue
        data = await f.read()
        if not data:
            errors.append(f"{fname}: empty file")
            continue
        if len(data) > s.max_upload_mb * 1024 * 1024:
            errors.append(f"{fname}: exceeds {s.max_upload_mb} MB")
            continue
        doc = Document(
            kb_id=kb.id,
            filename=fname,
            content_type=f.content_type or mimetypes.guess_type(fname)[0] or "application/octet-stream",
            size_bytes=len(data),
            status="processing",
        )
        db.add(doc)
        db.flush()
        path = kb_dir / f"{doc.id}{ext}"
        path.write_bytes(data)
        doc.storage_path = str(path)
        created.append(doc)
    if not created:
        db.rollback()
        raise HTTPException(400, "; ".join(errors) or "No valid files")
    db.commit()
    for d in created:
        background.add_task(ingest_document, d.id)
    return created


@router.get("/documents/{doc_id}", response_model=DocumentOut)
def get_document(doc_id: str, db: Session = Depends(get_db)):
    return get_doc_or_404(db, doc_id)


@router.delete("/documents/{doc_id}", status_code=204)
def delete_document(doc_id: str, db: Session = Depends(get_db)):
    doc = get_doc_or_404(db, doc_id)
    kb_id, path = doc.kb_id, doc.storage_path
    db.delete(doc)
    db.commit()
    if path:
        Path(path).unlink(missing_ok=True)
    get_retriever().invalidate(kb_id)


@router.post("/documents/{doc_id}/reprocess", response_model=DocumentOut)
def reprocess_document(doc_id: str, background: BackgroundTasks, db: Session = Depends(get_db)):
    doc = get_doc_or_404(db, doc_id)
    if doc.status == "processing":
        raise HTTPException(409, "Document is already processing")
    doc.status = "processing"
    doc.error = None
    db.commit()
    background.add_task(ingest_document, doc.id)
    return doc


@router.get("/documents/{doc_id}/chunks", response_model=ChunkPage)
def list_chunks(
    doc_id: str,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=500),
    q: str | None = None,
    db: Session = Depends(get_db),
):
    get_doc_or_404(db, doc_id)
    base = select(Chunk).where(Chunk.document_id == doc_id)
    if q:
        base = base.where(Chunk.content.ilike(f"%{q}%"))
    total = db.scalar(select(func.count()).select_from(base.subquery())) or 0
    items = db.scalars(base.order_by(Chunk.chunk_index).offset(offset).limit(limit)).all()
    return ChunkPage(items=[ChunkOut.model_validate(c) for c in items], total=total)


@router.get("/chunks/{chunk_id}", response_model=ChunkOut)
def get_chunk(chunk_id: str, db: Session = Depends(get_db)):
    c = db.get(Chunk, chunk_id)
    if c is None:
        raise HTTPException(404, "Chunk not found")
    return c


@router.get("/documents/{doc_id}/file")
def get_document_file(doc_id: str, db: Session = Depends(get_db)):
    doc = get_doc_or_404(db, doc_id)
    if not doc.storage_path or not Path(doc.storage_path).exists():
        raise HTTPException(404, "Original file not available")
    return FileResponse(
        doc.storage_path,
        media_type=doc.content_type or "application/octet-stream",
        filename=doc.filename,
        content_disposition_type="inline",
    )
