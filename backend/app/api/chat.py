from __future__ import annotations

import json
import logging
import time
from collections.abc import Iterator

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_kb_or_404
from app.db.models import ChatMessage, ChatSession
from app.db.session import SessionLocal, get_db
from app.schemas import (
    ChatMessageOut,
    ChatRequest,
    ChatResponse,
    ChatSessionDetail,
    ChatSessionOut,
    SearchRequest,
    SearchResponse,
)
from app.services.rag_graph import rag_graph
from app.services.retrieval import RETRIEVAL_MODES, get_retriever

log = logging.getLogger(__name__)
router = APIRouter(prefix="/api", tags=["chat"])


@router.post("/knowledge-bases/{kb_id}/search", response_model=SearchResponse)
def search(kb_id: str, body: SearchRequest, db: Session = Depends(get_db)):
    get_kb_or_404(db, kb_id)
    if body.mode not in RETRIEVAL_MODES:
        raise HTTPException(400, f"mode must be one of {RETRIEVAL_MODES}")
    res = get_retriever().retrieve(
        db,
        kb_id,
        body.query,
        mode=body.mode,
        top_k=body.top_k,
        document_ids=body.document_ids,
        semantic_weight=body.semantic_weight,
        bm25_weight=body.bm25_weight,
    )
    return SearchResponse(
        query=body.query, mode=res.mode, results=[c.to_dict() for c in res.chunks], timings_ms=res.timings
    )


# ----------------------------------------------------------------------------- sessions
@router.get("/knowledge-bases/{kb_id}/sessions", response_model=list[ChatSessionOut])
def list_sessions(kb_id: str, db: Session = Depends(get_db)):
    get_kb_or_404(db, kb_id)
    return db.scalars(
        select(ChatSession).where(ChatSession.kb_id == kb_id).order_by(ChatSession.updated_at.desc())
    ).all()


@router.get("/sessions/{session_id}", response_model=ChatSessionDetail)
def get_session(session_id: str, db: Session = Depends(get_db)):
    s = db.get(ChatSession, session_id)
    if s is None:
        raise HTTPException(404, "Session not found")
    return s


@router.delete("/sessions/{session_id}", status_code=204)
def delete_session(session_id: str, db: Session = Depends(get_db)):
    s = db.get(ChatSession, session_id)
    if s is None:
        raise HTTPException(404, "Session not found")
    db.delete(s)
    db.commit()


# ----------------------------------------------------------------------------- chat
def _prepare(db: Session, body: ChatRequest) -> tuple[ChatSession, list[dict]]:
    get_kb_or_404(db, body.kb_id)
    if body.mode not in RETRIEVAL_MODES:
        raise HTTPException(400, f"mode must be one of {RETRIEVAL_MODES}")
    if body.session_id:
        session = db.get(ChatSession, body.session_id)
        if session is None or session.kb_id != body.kb_id:
            raise HTTPException(404, "Session not found")
    else:
        title = body.question.strip().replace("\n", " ")
        session = ChatSession(kb_id=body.kb_id, title=title[:80] + ("…" if len(title) > 80 else ""))
        db.add(session)
        db.flush()
    history = [{"role": m.role, "content": m.content} for m in session.messages][-8:]
    db.add(ChatMessage(session_id=session.id, role="user", content=body.question))
    db.commit()
    return session, history


def _initial_state(body: ChatRequest, history: list[dict]) -> dict:
    answer_mode = body.answer_mode if body.answer_mode in ("llm", "local", "retrieve") else (
        "llm" if body.use_llm else "retrieve"
    )
    return {
        "kb_id": body.kb_id,
        "question": body.question,
        "history": history,
        "mode": body.mode,
        "top_k": body.top_k,
        "document_ids": body.document_ids,
        "use_llm": answer_mode == "llm",
        "answer_mode": answer_mode,
        "timings": {},
    }


def _citations(chunks: list[dict], cited: list[int]) -> list[dict]:
    return [{**c, "index": i, "cited": i in cited} for i, c in enumerate(chunks, start=1)]


def _save_answer(db: Session, session: ChatSession, final: dict, started: float) -> ChatMessage:
    meta = {
        "search_query": final.get("search_query"),
        "mode": final.get("mode"),
        "answer_mode": final.get("answer_mode"),
        "llm_used": final.get("llm_used", False),
        "timings": {**(final.get("timings") or {}), "total": (time.perf_counter() - started) * 1000},
        "error": final.get("error"),
    }
    msg = ChatMessage(
        session_id=session.id,
        role="assistant",
        content=final.get("answer", ""),
        citations=_citations(final.get("chunks") or [], final.get("cited") or []),
        meta=meta,
    )
    db.add(msg)
    session.title = session.title  # touch
    db.merge(session)
    db.commit()
    db.refresh(msg)
    return msg


@router.post("/chat", response_model=ChatResponse)
def chat(body: ChatRequest, db: Session = Depends(get_db)):
    started = time.perf_counter()
    session, history = _prepare(db, body)
    final = rag_graph.invoke(_initial_state(body, history), config={"configurable": {"db": db}})
    msg = _save_answer(db, session, final, started)
    return ChatResponse(session_id=session.id, message=ChatMessageOut.model_validate(msg))


def _sse(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data, default=str)}\n\n"


@router.post("/chat/stream")
def chat_stream(body: ChatRequest):
    # Own session: the request-scoped dependency would be closed before streaming finishes.
    db = SessionLocal()
    try:
        session, history = _prepare(db, body)
    except Exception:
        db.close()
        raise

    def gen() -> Iterator[str]:
        started = time.perf_counter()
        final: dict = _initial_state(body, history)
        try:
            yield _sse("session", {"session_id": session.id, "title": session.title})
            for mode, payload in rag_graph.stream(
                final, config={"configurable": {"db": db}}, stream_mode=["custom", "updates"]
            ):
                if mode == "custom":
                    if payload.get("type") == "sources":
                        yield _sse("sources", payload)
                    elif payload.get("type") == "token":
                        yield _sse("token", {"text": payload["text"]})
                elif mode == "updates":
                    for node, update in payload.items():
                        if update:
                            final.update(update)
                        yield _sse("step", {"node": node})
            msg = _save_answer(db, session, final, started)
            yield _sse("done", ChatMessageOut.model_validate(msg).model_dump(mode="json"))
        except Exception as exc:  # noqa: BLE001
            log.exception("Chat stream failed")
            yield _sse("error", {"detail": str(exc)})
        finally:
            db.close()

    return StreamingResponse(
        gen(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no", "Connection": "keep-alive"},
    )
