"""Retrieval evaluation: Precision@K, Recall@K, Hit@K, nDCG@K and MRR across retrieval modes."""
from __future__ import annotations

import json
import logging
import math
import random
import re
import time

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db.models import Chunk, Document
from app.services.llm import LLMError, get_llm
from app.services.retrieval import get_retriever

log = logging.getLogger(__name__)


# ----------------------------------------------------------------------------- metrics
def precision_at_k(retrieved: list[str], relevant: set[str], k: int) -> float:
    if k <= 0:
        return 0.0
    return sum(1 for r in retrieved[:k] if r in relevant) / k


def recall_at_k(retrieved: list[str], relevant: set[str], k: int) -> float:
    if not relevant:
        return 0.0
    return sum(1 for r in retrieved[:k] if r in relevant) / len(relevant)


def hit_at_k(retrieved: list[str], relevant: set[str], k: int) -> float:
    return 1.0 if any(r in relevant for r in retrieved[:k]) else 0.0


def reciprocal_rank(retrieved: list[str], relevant: set[str]) -> float:
    for i, r in enumerate(retrieved, start=1):
        if r in relevant:
            return 1.0 / i
    return 0.0


def ndcg_at_k(retrieved: list[str], relevant: set[str], k: int) -> float:
    dcg = sum(1.0 / math.log2(i + 1) for i, r in enumerate(retrieved[:k], start=1) if r in relevant)
    ideal = sum(1.0 / math.log2(i + 1) for i in range(1, min(len(relevant), k) + 1))
    return dcg / ideal if ideal else 0.0


def evaluate_rankings(rankings: list[list[str]], relevants: list[set[str]], ks: list[int]) -> dict[str, float]:
    n = len(rankings)
    if n == 0:
        return {}
    out: dict[str, float] = {}
    for k in ks:
        out[f"precision@{k}"] = sum(precision_at_k(r, rel, k) for r, rel in zip(rankings, relevants)) / n
        out[f"recall@{k}"] = sum(recall_at_k(r, rel, k) for r, rel in zip(rankings, relevants)) / n
        out[f"hit@{k}"] = sum(hit_at_k(r, rel, k) for r, rel in zip(rankings, relevants)) / n
        out[f"ndcg@{k}"] = sum(ndcg_at_k(r, rel, k) for r, rel in zip(rankings, relevants)) / n
    out["mrr"] = sum(reciprocal_rank(r, rel) for r, rel in zip(rankings, relevants)) / n
    return out


def run_evaluation(db: Session, kb_id: str, items: list[dict], modes: list[str], ks: list[int]) -> tuple[dict, list]:
    retriever = get_retriever()
    ks = sorted(set(ks))
    depth = max(ks + [10])
    metrics: dict[str, dict] = {}
    per_query: list[dict] = [
        {"query": it["query"], "relevant_chunk_ids": it["relevant_chunk_ids"], "results": {}} for it in items
    ]
    relevants = [set(it["relevant_chunk_ids"]) for it in items]
    for mode in modes:
        rankings: list[list[str]] = []
        latencies: list[float] = []
        for i, it in enumerate(items):
            t = time.perf_counter()
            ids = retriever.ranked_ids(db, kb_id, it["query"], mode, depth)
            latencies.append((time.perf_counter() - t) * 1000)
            rankings.append(ids)
            rr = reciprocal_rank(ids, relevants[i])
            per_query[i]["results"][mode] = {
                "retrieved": ids,
                "first_relevant_rank": int(round(1 / rr)) if rr else None,
                "reciprocal_rank": rr,
                **{f"hit@{k}": hit_at_k(ids, relevants[i], k) for k in ks},
            }
        m = evaluate_rankings(rankings, relevants, ks)
        m["latency_ms_avg"] = sum(latencies) / len(latencies) if latencies else 0.0
        m["latency_ms_p95"] = sorted(latencies)[max(0, int(len(latencies) * 0.95) - 1)] if latencies else 0.0
        metrics[mode] = m
    return metrics, per_query


# ----------------------------------------------------------------------------- synthetic dataset
QGEN_PROMPT = """You are creating a retrieval benchmark. Read the passage and write ONE specific question that:
- can be answered using this passage alone,
- uses natural wording a real employee would use (do not copy long phrases verbatim),
- is not answerable by generic world knowledge.

Passage (from "{filename}", page {page}):
\"\"\"{content}\"\"\"

Respond with JSON only: {{"question": "..."}}"""


def _parse_question(text: str) -> str | None:
    m = re.search(r"\{.*\}", text, re.S)
    if m:
        try:
            q = json.loads(m.group(0)).get("question", "")
            return q.strip() or None
        except json.JSONDecodeError:
            pass
    text = text.strip().strip('"')
    return text if text.endswith("?") and len(text) < 400 else None


def generate_synthetic_items(db: Session, kb_id: str, n: int, seed: int | None = None) -> list[dict]:
    llm = get_llm()
    if llm is None:
        raise RuntimeError("Synthetic dataset generation requires an LLM provider (set LLM_PROVIDER and LLM_API_KEY).")
    rows = db.execute(
        select(Chunk.id, Chunk.content, Chunk.page_number, Document.filename, Chunk.document_id)
        .join(Document, Document.id == Chunk.document_id)
        .where(Chunk.kb_id == kb_id, Document.status == "ready", func.length(Chunk.content) >= 200)
    ).all()
    if not rows:
        raise RuntimeError("No sufficiently long chunks available. Upload documents first.")
    rng = random.Random(seed)
    # Stratify across documents so every document is represented.
    by_doc: dict[str, list] = {}
    for r in rows:
        by_doc.setdefault(r[4], []).append(r)
    for lst in by_doc.values():
        rng.shuffle(lst)
    sample = []
    while len(sample) < min(n, len(rows)):
        for lst in by_doc.values():
            if lst and len(sample) < n:
                sample.append(lst.pop())
    items = []
    for cid, content, page, filename, _ in sample:
        try:
            out = llm.complete(
                [{"role": "user", "content": QGEN_PROMPT.format(filename=filename, page=page, content=content[:1800])}],
                temperature=0.3,
                max_tokens=150,
            )
        except LLMError as exc:
            log.warning("Question generation failed: %s", exc)
            continue
        q = _parse_question(out)
        if q:
            items.append({"query": q, "relevant_chunk_ids": [cid]})
    if not items:
        raise RuntimeError("The LLM failed to generate any questions.")
    return items
