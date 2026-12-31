"""NEXUS API entrypoint."""
from __future__ import annotations

import logging
import os
import threading
from contextlib import asynccontextmanager

os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")

from fastapi import FastAPI  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402
from sqlalchemy import update  # noqa: E402

from app.api import chat, documents, evaluation, knowledge_bases, system  # noqa: E402
from app.core.config import get_settings  # noqa: E402
from app.db.models import Document  # noqa: E402
from app.db.session import SessionLocal, init_db  # noqa: E402

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("nexus")
settings = get_settings()


def _warm_models() -> None:
    try:
        from app.services.embeddings import get_embedder
        from app.services.reranker import get_reranker

        get_embedder().embed_query("warmup")
        r = get_reranker()
        if r:
            r.score("warmup", ["warmup"])
        log.info("Models warmed up")
    except Exception:  # noqa: BLE001
        log.exception("Model warmup failed")


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    # Documents left "processing" by a previous crash/restart cannot finish; mark them failed.
    with SessionLocal() as db:
        db.execute(
            update(Document)
            .where(Document.status == "processing")
            .values(status="failed", error="Processing interrupted by server restart. Click reprocess.")
        )
        db.commit()
    threading.Thread(target=_warm_models, daemon=True).start()
    log.info("NEXUS started (db=%s, llm=%s)", "postgres" if settings.is_postgres else "sqlite", settings.llm_provider)
    yield


app = FastAPI(title="NEXUS API", version="1.0.0", description="Enterprise Knowledge Intelligence (RAG)", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_origin_regex=os.getenv("CORS_ORIGIN_REGEX") or None,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

for r in (system.router, knowledge_bases.router, documents.router, chat.router, evaluation.router):
    app.include_router(r)


@app.get("/")
def root():
    return {"name": "NEXUS API", "docs": "/docs", "health": "/api/health"}
