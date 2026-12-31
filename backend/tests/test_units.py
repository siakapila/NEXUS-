from app.services.bm25 import BM25Index, tokenize
from app.services.chunking import chunk_pages
from app.services.evaluation import (
    evaluate_rankings,
    ndcg_at_k,
    precision_at_k,
    recall_at_k,
    reciprocal_rank,
)
from app.services.extraction import Page, _reflow
from app.services.rag_graph import parse_citations
from app.services.retrieval import Retriever


def test_tokenize_stems_and_drops_stopwords():
    assert tokenize("The policies are applied") == ["policy", "appli"]


def test_bm25_ranks_exact_term_first():
    idx = BM25Index(["a", "b", "c"], ["vacation days and PTO carry over", "password rotation policy", "PTO PTO accrual"])
    hits = idx.search("PTO accrual", 3)
    assert hits[0][0] == "c"
    assert {h[0] for h in hits} == {"a", "c"}
    assert idx.search("nonexistentterm", 3) == []


def test_rrf_fusion_rewards_agreement():
    fused = Retriever.rrf([[("x", 0.9), ("y", 0.8)], [("y", 5.0), ("z", 3.0)]], k=60)
    assert fused[0][0] == "y"
    assert {f[0] for f in fused} == {"x", "y", "z"}


def test_metrics():
    retrieved = ["a", "b", "c", "d"]
    rel = {"b", "d"}
    assert precision_at_k(retrieved, rel, 2) == 0.5
    assert recall_at_k(retrieved, rel, 2) == 0.5
    assert recall_at_k(retrieved, rel, 4) == 1.0
    assert reciprocal_rank(retrieved, rel) == 0.5
    assert reciprocal_rank(["x"], rel) == 0.0
    assert 0 < ndcg_at_k(retrieved, rel, 4) < 1
    agg = evaluate_rankings([retrieved, ["b"]], [rel, {"b"}], [1])
    assert agg["mrr"] == (0.5 + 1.0) / 2
    assert agg["precision@1"] == 0.5


def test_chunking_keeps_pages_and_sizes():
    pages = [Page(1, "Sentence one. " * 200), Page(2, "Short page with enough characters to be a chunk.")]
    chunks = chunk_pages(pages, chunk_size=300, chunk_overlap=50)
    assert all(len(c.content) <= 300 for c in chunks if c.page_number == 1)
    assert chunks[-1].page_number == 2
    assert [c.index for c in chunks] == list(range(len(chunks)))


def test_reflow_joins_soft_wraps():
    assert _reflow("secondary caregivers\nto 8 weeks.\nNext") == "secondary caregivers to 8 weeks.\nNext"


def test_parse_citations():
    assert parse_citations("Yes [1]. Also [2, 3] and [9].", 3) == [1, 2, 3]
