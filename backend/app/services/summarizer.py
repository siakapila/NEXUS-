"""Local extractive answer synthesizer using Cross-Encoder scoring + Maximal Marginal Relevance (MMR).

Runs 100% locally on CPU with zero external LLM API calls and zero hallucinations:
  1. Splits retrieved chunks into clean, readable sentences (handling PDF wraps and bullet lists).
  2. Scores every candidate sentence against the user's question using the cross-encoder reranker
     blended with a light lexical query-term overlap boost.
  3. Embeds candidate sentences and selects a diverse, non-redundant set via MMR:
       MMR(s) = lambda * rel(s, q) - (1 - lambda) * max_{t in S} sim(s, t)
  4. Formats a clear direct-answer lead followed by concise supporting points with inline [i] citations.
"""
from __future__ import annotations

import re
import time
from dataclasses import dataclass

import numpy as np

from app.services.bm25 import tokenize
from app.services.embeddings import get_embedder
from app.services.reranker import get_reranker

_SENT_SPLIT_RE = re.compile(r"(?<=[.!?])\s+(?=[A-Z0-9(\"'`])|\n+")
_BULLET_PREFIX_RE = re.compile(r"^\s*(?:[-*•–—]+|\d+[.)])\s+")
_HEADING_PREFIX_RE = re.compile(r"^\s*#{1,6}\s+")
_PAGE_NOISE_RE = re.compile(r"^page\s+\d+(?:\s+of\s+\d+)?\.?$", re.I)


@dataclass
class _Candidate:
    text: str
    source_index: int
    filename: str
    page_number: int
    order: int
    relevance: float = 0.0


def split_sentences(text: str) -> list[str]:
    """Split a chunk into readable, standalone sentences while discarding noise/headers."""
    raw_parts = _SENT_SPLIT_RE.split(text.strip())
    sentences: list[str] = []
    seen_norm: set[str] = set()
    for part in raw_parts:
        s = _HEADING_PREFIX_RE.sub("", part)
        s = _BULLET_PREFIX_RE.sub("", s).strip()
        s = re.sub(r"\s+", " ", s)
        s = re.sub(r"\s+([.,;:!?])", r"\1", s)
        if len(s) < 28 or len(s.split()) < 5 or _PAGE_NOISE_RE.match(s):
            continue
        # Capitalize leading letter if it started mid-list
        if s[0].islower():
            s = s[0].upper() + s[1:]
        if s[-1] not in ".!?":
            s = s + "."
        norm = re.sub(r"[^a-z0-9]+", "", s.lower())
        if norm in seen_norm:
            continue
        seen_norm.add(norm)
        sentences.append(s)
    return sentences


def _lexical_overlap(query_tokens: set[str], sentence: str) -> float:
    if not query_tokens:
        return 0.0
    sent_tokens = set(tokenize(sentence))
    if not sent_tokens:
        return 0.0
    return len(query_tokens & sent_tokens) / len(query_tokens)


def select_mmr(
    relevance: np.ndarray,
    embeddings: np.ndarray,
    max_sentences: int = 5,
    lambda_param: float = 0.72,
    min_relevance: float = 0.12,
    max_redundancy: float = 0.85,
) -> list[int]:
    """Select diverse, high-relevance sentence indices using Maximal Marginal Relevance."""
    n = len(relevance)
    if n == 0:
        return []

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

    if not candidates:
        c0 = chunks[0]
        excerpt = re.sub(r"\s+", " ", c0["content"].strip())[:380]
        return (f"{excerpt} [1]", [1], (time.perf_counter() - t0) * 1000)

    candidates = candidates[:48]
    texts = [c.text for c in candidates]

    embedder = get_embedder()
    sent_embs = embedder.embed_documents(texts)

    reranker = get_reranker()
    if reranker is not None:
        neural_scores = np.asarray(reranker.score(question, texts), dtype=np.float32)
    else:
        q_emb = embedder.embed_query(question)
        neural_scores = np.clip(sent_embs @ q_emb, 0.0, 1.0).astype(np.float32)

    q_tokens = set(tokenize(question))
    lex_scores = np.asarray([_lexical_overlap(q_tokens, t) for t in texts], dtype=np.float32)
    # Blend cross-encoder relevance (85%) with exact query-term coverage (15%) for sharper answers.
    blended = 0.85 * neural_scores + 0.15 * lex_scores

    for c, sc in zip(candidates, blended):
        c.relevance = float(sc)

    chosen_idx = select_mmr(
        blended,
        sent_embs,
        max_sentences=min(max_sentences, len(candidates)),
        lambda_param=lambda_param,
    )
    if not chosen_idx:
        chosen_idx = [int(np.argmax(blended))]

    chosen = [candidates[i] for i in chosen_idx]
    lead = chosen[0]
    supporting = sorted(chosen[1:], key=lambda c: (c.source_index, c.order))

    lines: list[str] = [f"{lead.text} [{lead.source_index}]"]
    if supporting:
        lines.append("")
        lines.append("**Key supporting details:**")
        for s in supporting:
            lines.append(f"- {s.text} [{s.source_index}]")

    cited: list[int] = []
    for c in [lead, *supporting]:
        if c.source_index not in cited:
            cited.append(c.source_index)

    ms = (time.perf_counter() - t0) * 1000
    return ("\n".join(lines), cited, ms)
