from __future__ import annotations

import shutil

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_kb_or_404
from app.core.config import get_settings
from app.db.models import Document, KnowledgeBase
from app.db.session import get_db
from app.schemas import KnowledgeBaseCreate, KnowledgeBaseOut, KnowledgeBaseUpdate
from app.services.retrieval import get_retriever

router = APIRouter(prefix="/api/knowledge-bases", tags=["knowledge-bases"])


def _stats(db: Session, kb_ids: list[str]) -> dict[str, tuple]:
    if not kb_ids:
        return {}
    rows = db.execute(
        select(
            Document.kb_id,
            func.count(Document.id),
            func.coalesce(func.sum(Document.num_chunks), 0),
            func.coalesce(func.sum(Document.num_pages), 0),
            func.coalesce(func.sum(Document.size_bytes), 0),
        )
        .where(Document.kb_id.in_(kb_ids))
        .group_by(Document.kb_id)
    ).all()
    return {r[0]: (int(r[1]), int(r[2]), int(r[3]), int(r[4])) for r in rows}


def _out(kb: KnowledgeBase, st: tuple | None) -> KnowledgeBaseOut:
    out = KnowledgeBaseOut.model_validate(kb)
    if st:
        out.document_count, out.chunk_count, out.total_pages, out.total_bytes = st
    return out


@router.get("", response_model=list[KnowledgeBaseOut])
def list_kbs(db: Session = Depends(get_db)):
    kbs = db.scalars(select(KnowledgeBase).order_by(KnowledgeBase.updated_at.desc())).all()
    st = _stats(db, [k.id for k in kbs])
    return [_out(k, st.get(k.id)) for k in kbs]


@router.post("", response_model=KnowledgeBaseOut, status_code=201)
def create_kb(body: KnowledgeBaseCreate, db: Session = Depends(get_db)):
    kb = KnowledgeBase(name=body.name.strip(), description=body.description.strip())
    db.add(kb)
    db.commit()
    db.refresh(kb)
    return _out(kb, None)


@router.get("/{kb_id}", response_model=KnowledgeBaseOut)
def get_kb(kb_id: str, db: Session = Depends(get_db)):
    kb = get_kb_or_404(db, kb_id)
    return _out(kb, _stats(db, [kb.id]).get(kb.id))


@router.patch("/{kb_id}", response_model=KnowledgeBaseOut)
def update_kb(kb_id: str, body: KnowledgeBaseUpdate, db: Session = Depends(get_db)):
    kb = get_kb_or_404(db, kb_id)
    if body.name is not None:
        kb.name = body.name.strip()
    if body.description is not None:
        kb.description = body.description.strip()
    db.commit()
    db.refresh(kb)
    return _out(kb, _stats(db, [kb.id]).get(kb.id))


@router.delete("/{kb_id}", status_code=204)
def delete_kb(kb_id: str, db: Session = Depends(get_db)):
    kb = get_kb_or_404(db, kb_id)
    db.delete(kb)
    db.commit()
    shutil.rmtree(get_settings().storage_dir / kb_id, ignore_errors=True)
    get_retriever().invalidate(kb_id)
