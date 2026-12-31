"""Local extractive answer synthesizer using Cross-Encoder scoring + Maximal Marginal Relevance (MMR).

Runs 100% locally on CPU with zero external LLM API calls and zero hallucinations:
  1. Splits retrieved chunks into clean, self-contained sentences.
  2. Scores each sentence against the user's question with the cross-encoder reranker
     (or bi-encoder cosine similarity if the reranker is disabled).
  3. Embeds candidate sentences and selects a diverse, non-redundant set via MMR:
       MMR(s) = lambda * rel(s, q) - (1 - lambda) * max_{t in S} sim(s, t)
  4. Formats a concise lead answer + supporting bullet points with exact inline [i] citations.
"""
from __future__ import annotations

import re
import time
from dataclasses import dataclass

import numpy as np

from app.services.embeddings import get_embedder
from app.services.reranker import get_reranker

# Split on sentence-ending punctuation followed by whitespace, or on newlines/bullets.
_SENT_SPLIT_RE = re.compile(r"(?<=[.!?])\s+(?=[A-Z0-9(\"'`])|\n+")
_BULLET_PREFIX_RE = re.compile(r"^\s*(?:[-*•]+|\d+[.)])\s+")


@dataclass
class _Candidate:
    text: str
    source_index: int  # 1-based citation index
    filename: str
    page_number: int
    order: int
    relevance: float = 0.0


def split_sentences(text: str) -> list[str]:
    """Split a chunk into readable, standalone sentences while discarding tiny fragments."""
    raw_parts = _SENT_SPLIT_RE.split(text.strip())
    sentences: list[str] = []
    for part in raw_parts:
        s = _BULLET_PREFIX_RE.sub("", part).strip()
        s = re.sub(r"\s+", " ", s)
        # Skip short headings / page numbers / noise
        if len(s) < 28 or len(s.split()) < 5:
            continue
        # Ensure clean terminal punctuation
        if s[-1] not in ".!?":
            s = s + "."
        sentences.append(s)
    return sentences


def select_mmr(
    relevance: np.ndarray,
    embeddings: np.ndarray,
    max_sentences: int = 5,
    lambda_param: float = 0.72,
    min_relevance: float = 0.15,
    max_redundancy: float = 0.88,
) -> list[int]:
    """Select diverse, high-relevance sentence indices using Maximal Marginal Relevance."""
    n = len(relevance)
    if n == 0:
        return []

    # Normalize relevance to [0, 1] for stable combination with cosine similarity.
    r_min, r_max = float(relevance.min()), float(relevance.max())
    rel_norm = (relevance - r_min) / (r_max - r_min) if r_max > r_min else np.ones(n, dtype=np.float32)

    sim_matrix = embeddings @ embeddings.T
    selected: list[int] = []
    remaining = list(range(n))

    while remaining and len(selected) < max_sentences:
        best_idx = -1
        best_score = -1e9
        for i in remaining:
            if selected and float(relevance[i]) < min_relevance:
                continue
            max_sim = max(float(sim_matrix[i, j]) for j in selected) if selected else 0.0
            if selected and max_sim > max_redundancy:
                continue
            mmr = lambda_param * float(rel_norm[i]) - (1.0 - lambda_param) * max_sim
            if mmr > best_score:
                best_score = mmr
                best_idx = i
        if best_idx == -1:
            break
        selected.append(best_idx)
        remaining.remove(best_idx)
    return selected


def synthesize_local_answer(
    question: str,
    chunks: list[dict],
    max_sentences: int = 5,
    lambda_param: float = 0.72,
) -> tuple[str, list[int], float]:
    """Return (markdown_answer, cited_indices, duration_ms)."""
    t0 = time.perf_counter()
    if not chunks:
        return ("No relevant passages were found in this knowledge base.", [], 0.0)

    candidates: list[_Candidate] = []
    for idx, c in enumerate(chunks, start=1):
        for sent in split_sentences(c["content"]):
            candidates.append(
                _Candidate(
                    text=sent,
                    source_index=idx,
                    filename=c["filename"],
                    page_number=c["page_number"],
                    order=len(candidates),
                )
            )

    # Fallback if chunks have no standard multi-word sentences (e.g., short tabular snippets)
    if not candidates:
        c0 = chunks[0]
        excerpt = c0["content"].strip().replace("\n", " ")[:360]
        return (f"{excerpt} [1]", [1], (time.perf_counter() - t0) * 1000)

    # Cap candidate pool for crisp <300ms CPU latency
    candidates = candidates[:48]
    texts = [c.text for c in candidates]

    embedder = get_embedder()
    sent_embs = embedder.embed_documents(texts)

    reranker = get_reranker()
    if reranker is not None:
        rel_scores = np.asarray(reranker.score(question, texts), dtype=np.float32)
    else:
        q_emb = embedder.embed_query(question)
        rel_scores = np.clip(sent_embs @ q_emb, 0.0, 1.0).astype(np.float32)

    for c, sc in zip(candidates, rel_scores):
        c.relevance = float(sc)

    chosen_idx = select_mmr(
        rel_scores,
        sent_embs,
        max_sentences=min(max_sentences, len(candidates)),
        lambda_param=lambda_param,
    )
    if not chosen_idx:
        chosen_idx = [int(np.argmax(rel_scores))]

    chosen = [candidates[i] for i in chosen_idx]
    # Keep the highest-relevance sentence as the direct lead answer, then order supporting points cleanly.
    lead = chosen[0]
    supporting = sorted(chosen[1:], key=lambda c: (c.source_index, c.order))

    lines: list[str] = [f"{lead.text} [{lead.source_index}]"]
    if supporting:
        lines.append("")
        for s in supporting:
            lines.append(f"- {s.text} [{s.source_index}]")

    cited: list[int] = []
    for c in [lead, *supporting]:
        if c.source_index not in cited:
            cited.append(c.source_index)

    ms = (time.perf_counter() - t0) * 1000
    return ("\n".join(lines), cited, ms)
