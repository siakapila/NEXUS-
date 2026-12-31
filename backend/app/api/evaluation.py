from __future__ import annotations

import time

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_kb_or_404
from app.db.models import Chunk, EvalDataset, EvalRun
from app.db.session import get_db
from app.schemas import (
    EvalDatasetCreate,
    EvalDatasetOut,
    EvalDatasetSynthetic,
    EvalRunCreate,
    EvalRunOut,
    EvalRunSummary,
)
from app.services.evaluation import generate_synthetic_items, run_evaluation
from app.services.retrieval import RETRIEVAL_MODES

router = APIRouter(prefix="/api", tags=["evaluation"])


@router.get("/knowledge-bases/{kb_id}/eval/datasets", response_model=list[EvalDatasetOut])
def list_datasets(kb_id: str, db: Session = Depends(get_db)):
    get_kb_or_404(db, kb_id)
    return db.scalars(
        select(EvalDataset).where(EvalDataset.kb_id == kb_id).order_by(EvalDataset.created_at.desc())
    ).all()


@router.post("/knowledge-bases/{kb_id}/eval/datasets", response_model=EvalDatasetOut, status_code=201)
def create_dataset(kb_id: str, body: EvalDatasetCreate, db: Session = Depends(get_db)):
    get_kb_or_404(db, kb_id)
    all_ids = {cid for it in body.items for cid in it.relevant_chunk_ids}
    found = set(db.scalars(select(Chunk.id).where(Chunk.kb_id == kb_id, Chunk.id.in_(all_ids))).all())
    missing = all_ids - found
    if missing:
        raise HTTPException(400, f"Unknown chunk ids for this knowledge base: {sorted(missing)[:5]}")
    ds = EvalDataset(kb_id=kb_id, name=body.name, source="manual", items=[it.model_dump() for it in body.items])
    db.add(ds)
    db.commit()
    db.refresh(ds)
    return ds


@router.post("/knowledge-bases/{kb_id}/eval/datasets/synthetic", response_model=EvalDatasetOut, status_code=201)
def create_synthetic_dataset(kb_id: str, body: EvalDatasetSynthetic, db: Session = Depends(get_db)):
    get_kb_or_404(db, kb_id)
    try:
        items = generate_synthetic_items(db, kb_id, body.num_questions, body.seed)
    except RuntimeError as exc:
        raise HTTPException(400, str(exc)) from exc
    ds = EvalDataset(kb_id=kb_id, name=body.name, source="synthetic", items=items)
    db.add(ds)
    db.commit()
    db.refresh(ds)
    return ds


@router.delete("/eval/datasets/{dataset_id}", status_code=204)
def delete_dataset(dataset_id: str, db: Session = Depends(get_db)):
    ds = db.get(EvalDataset, dataset_id)
    if ds is None:
        raise HTTPException(404, "Dataset not found")
    db.delete(ds)
    db.commit()


@router.post("/knowledge-bases/{kb_id}/eval/runs", response_model=EvalRunOut, status_code=201)
def create_run(kb_id: str, body: EvalRunCreate, db: Session = Depends(get_db)):
    get_kb_or_404(db, kb_id)
    ds = db.get(EvalDataset, body.dataset_id)
    if ds is None or ds.kb_id != kb_id:
        raise HTTPException(404, "Dataset not found")
    bad = [m for m in body.modes if m not in RETRIEVAL_MODES]
    if bad or not body.modes:
        raise HTTPException(400, f"modes must be a non-empty subset of {RETRIEVAL_MODES}")
    ks = sorted({k for k in body.ks if 1 <= k <= 50}) or [1, 3, 5, 10]
    t0 = time.perf_counter()
    metrics, per_query = run_evaluation(db, kb_id, ds.items, body.modes, ks)
    run = EvalRun(
        kb_id=kb_id,
        dataset_id=ds.id,
        config={"modes": body.modes, "ks": ks, "dataset_name": ds.name, "num_queries": len(ds.items)},
        metrics=metrics,
        per_query=per_query,
        duration_ms=(time.perf_counter() - t0) * 1000,
    )
    db.add(run)
    db.commit()
    db.refresh(run)
    return run


@router.get("/knowledge-bases/{kb_id}/eval/runs", response_model=list[EvalRunSummary])
def list_runs(kb_id: str, db: Session = Depends(get_db)):
    get_kb_or_404(db, kb_id)
    return db.scalars(select(EvalRun).where(EvalRun.kb_id == kb_id).order_by(EvalRun.created_at.desc())).all()


@router.get("/eval/runs/{run_id}", response_model=EvalRunOut)
def get_run(run_id: str, db: Session = Depends(get_db)):
    run = db.get(EvalRun, run_id)
    if run is None:
        raise HTTPException(404, "Run not found")
    return run
