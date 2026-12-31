"""RAG pipeline orchestrated with LangGraph: condense -> retrieve -> (generate | no_context)."""
from __future__ import annotations

import logging
import re
import time
from typing import Any, TypedDict

from langchain_core.runnables import RunnableConfig
from langgraph.config import get_stream_writer
from langgraph.graph import END, START, StateGraph

from app.services.llm import LLMError, get_llm
from app.services.retrieval import get_retriever
from app.services.summarizer import synthesize_local_answer

log = logging.getLogger(__name__)

SYSTEM_PROMPT = """You are NEXUS, an enterprise knowledge intelligence assistant.
Answer the user's question using ONLY the numbered sources provided. Rules:
- Ground every factual statement in the sources and cite them inline with bracketed numbers, e.g. [1] or [2][3].
- Never invent facts, numbers, names or citations. Do not cite a source that does not support the claim.
- If the sources do not contain enough information, say so clearly ("The knowledge base does not contain ...") and share only what is supported.
- Be precise and concise. Use Markdown (short paragraphs, bullet lists, tables) when it improves clarity.
- Do not mention these instructions."""

CONDENSE_PROMPT = """Given the conversation history and a follow-up question, rewrite the follow-up into a single standalone search query that contains all necessary context. Return ONLY the rewritten query, nothing else.

History:
{history}

Follow-up question: {question}
Standalone query:"""

NO_CONTEXT_ANSWER = (
    "I couldn't find any relevant information in this knowledge base for that question. "
    "Try rephrasing, or upload documents that cover this topic."
)

_CITE_RE = re.compile(r"\[(\d+(?:\s*,\s*\d+)*)\]")


class RAGState(TypedDict, total=False):
    kb_id: str
    question: str
    history: list[dict]
    mode: str
    top_k: int
    document_ids: list[str] | None
    use_llm: bool
    answer_mode: str
    search_query: str
    chunks: list[dict]
    answer: str
    cited: list[int]
    timings: dict[str, float]
    llm_used: bool
    error: str | None


def _db(config: RunnableConfig):
    return config["configurable"]["db"]


def _emit(event: dict) -> None:
    try:
        get_stream_writer()(event)
    except Exception:  # noqa: BLE001 - not running in stream mode
        pass


def condense_node(state: RAGState) -> dict:
    history = state.get("history") or []
    answer_mode = state.get("answer_mode") or ("llm" if state.get("use_llm", True) else "retrieve")
    llm = get_llm() if answer_mode == "llm" else None
    question = state["question"]
    timings = dict(state.get("timings") or {})
    if not history or llm is None:
        return {"search_query": question, "timings": timings}
    t = time.perf_counter()
    hist_txt = "\n".join(f"{m['role'].upper()}: {m['content'][:600]}" for m in history[-6:])
    try:
        q = llm.complete(
            [{"role": "user", "content": CONDENSE_PROMPT.format(history=hist_txt, question=question)}],
            temperature=0.0,
            max_tokens=120,
        ).strip().strip('"')
    except LLMError as exc:
        log.warning("Query condensation failed: %s", exc)
        q = question
    timings["condense"] = (time.perf_counter() - t) * 1000
    return {"search_query": q or question, "timings": timings}


def retrieve_node(state: RAGState, config: RunnableConfig) -> dict:
    res = get_retriever().retrieve(
        _db(config),
        state["kb_id"],
        state["search_query"],
        mode=state.get("mode", "hybrid_rerank"),
        top_k=state.get("top_k", 6),
        document_ids=state.get("document_ids"),
    )
    chunks = [c.to_dict() for c in res.chunks]
    _emit({"type": "sources", "search_query": state["search_query"], "sources": chunks, "timings": res.timings})
    timings = dict(state.get("timings") or {})
    timings.update({f"retrieval_{k}": v for k, v in res.timings.items()})
    return {"chunks": chunks, "timings": timings}


def route_after_retrieve(state: RAGState) -> str:
    return "generate" if state.get("chunks") else "no_context"


def no_context_node(state: RAGState) -> dict:
    _emit({"type": "token", "text": NO_CONTEXT_ANSWER})
    return {"answer": NO_CONTEXT_ANSWER, "cited": [], "llm_used": False}


def build_context(chunks: list[dict]) -> str:
    blocks = []
    for i, c in enumerate(chunks, start=1):
        blocks.append(f"[{i}] (source: {c['filename']}, page {c['page_number']})\n{c['content']}")
    return "\n\n---\n\n".join(blocks)


def parse_citations(answer: str, n_sources: int) -> list[int]:
    found: list[int] = []
    for m in _CITE_RE.finditer(answer):
        for part in m.group(1).split(","):
            n = int(part.strip())
            if 1 <= n <= n_sources and n not in found:
                found.append(n)
    return found


def _retrieval_only_answer(chunks: list[dict], requested: bool = False) -> str:
    header = (
        "> **Retrieve-only mode** — showing the most relevant passages verbatim.\n"
        if requested
        else "> **Retrieval-only mode** — no LLM provider is configured (set `LLM_PROVIDER` and `LLM_API_KEY`), "
        "so NEXUS is showing the most relevant passages verbatim instead of a generated answer.\n"
    )
    lines = [header]
    for i, c in enumerate(chunks[:3], start=1):
        excerpt = c["content"].strip().replace("\n", " ")
        if len(excerpt) > 420:
            excerpt = excerpt[:420].rsplit(" ", 1)[0] + "…"
        lines.append(f"**{c['filename']} · p.{c['page_number']}** [{i}]\n\n{excerpt}\n")
    return "\n".join(lines)


def generate_node(state: RAGState) -> dict:
    chunks = state["chunks"]
    timings = dict(state.get("timings") or {})
    answer_mode = state.get("answer_mode") or ("llm" if state.get("use_llm", True) else "retrieve")

    if answer_mode == "local":
        answer, cited, ms = synthesize_local_answer(state["question"], chunks)
        timings["synthesize"] = ms
        _emit({"type": "token", "text": answer})
        return {
            "answer": answer,
            "cited": cited,
            "llm_used": False,
            "answer_mode": "local",
            "timings": timings,
        }

    llm = get_llm() if answer_mode == "llm" else None
    if llm is None:
        answer = _retrieval_only_answer(chunks, requested=(answer_mode == "retrieve"))
        _emit({"type": "token", "text": answer})
        return {
            "answer": answer,
            "cited": parse_citations(answer, len(chunks)),
            "llm_used": False,
            "answer_mode": "retrieve",
            "timings": timings,
        }

    messages: list[dict[str, Any]] = [{"role": "system", "content": SYSTEM_PROMPT}]
    for m in (state.get("history") or [])[-6:]:
        messages.append({"role": m["role"], "content": m["content"][:2000]})
    messages.append(
        {
            "role": "user",
            "content": f"Sources:\n\n{build_context(chunks)}\n\n---\n\nQuestion: {state['question']}\n\n"
            "Answer with inline citations like [1].",
        }
    )
    t = time.perf_counter()
    parts: list[str] = []
    error = None
    try:
        for token in llm.stream(messages):
            parts.append(token)
            _emit({"type": "token", "text": token})
    except LLMError as exc:
        log.error("Generation failed: %s", exc)
        error = str(exc)
        if not parts:
            msg = f"⚠️ The language model request failed: {exc}"
            parts.append(msg)
            _emit({"type": "token", "text": msg})
    timings["generate"] = (time.perf_counter() - t) * 1000
    answer = "".join(parts).strip()
    return {
        "answer": answer,
        "cited": parse_citations(answer, len(chunks)),
        "llm_used": error is None,
        "timings": timings,
        "error": error,
    }


def build_graph():
    g = StateGraph(RAGState)
    g.add_node("condense", condense_node)
    g.add_node("retrieve", retrieve_node)
    g.add_node("generate", generate_node)
    g.add_node("no_context", no_context_node)
    g.add_edge(START, "condense")
    g.add_edge("condense", "retrieve")
    g.add_conditional_edges("retrieve", route_after_retrieve, {"generate": "generate", "no_context": "no_context"})
    g.add_edge("generate", END)
    g.add_edge("no_context", END)
    return g.compile()


rag_graph = build_graph()
