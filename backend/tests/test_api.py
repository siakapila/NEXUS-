"""End-to-end API test with the real ingestion + retrieval pipeline (local models, SQLite)."""
import json
import time

import pytest
from fastapi.testclient import TestClient

from tests.conftest import SAMPLES


@pytest.fixture(scope="module")
def client():
    from app.main import app

    with TestClient(app) as c:
        yield c


@pytest.fixture(scope="module")
def kb(client):
    r = client.post("/api/knowledge-bases", json={"name": "Orion", "description": "test"})
    assert r.status_code == 201
    kb = r.json()
    files = [
        ("files", (p.name, p.read_bytes(), "application/octet-stream"))
        for p in sorted(SAMPLES.glob("Orion_*"))
        if p.suffix in (".pdf", ".md")
    ]
    assert len(files) >= 4
    r = client.post(f"/api/knowledge-bases/{kb['id']}/documents", files=files)
    assert r.status_code == 201, r.text
    deadline = time.time() + 180
    while time.time() < deadline:
        docs = client.get(f"/api/knowledge-bases/{kb['id']}/documents").json()
        if all(d["status"] != "processing" for d in docs):
            break
        time.sleep(0.5)
    assert all(d["status"] == "ready" for d in docs), docs
    return kb


def test_health_and_status(client):
    assert client.get("/api/health").json() == {"status": "ok"}
    st = client.get("/api/system/status").json()
    assert st["embedding"]["dim"] == 384


def test_rejects_unsupported_file(client, kb):
    r = client.post(f"/api/knowledge-bases/{kb['id']}/documents", files=[("files", ("x.exe", b"MZ", "application/x"))])
    assert r.status_code == 400


def test_documents_and_chunks(client, kb):
    docs = client.get(f"/api/knowledge-bases/{kb['id']}/documents").json()
    pdf = next(d for d in docs if d["filename"] == "Orion_Employee_Handbook_2026.pdf")
    assert pdf["num_pages"] == 5 and pdf["num_chunks"] > 0
    chunks = client.get(f"/api/documents/{pdf['id']}/chunks").json()
    assert chunks["total"] == pdf["num_chunks"]
    assert {c["page_number"] for c in chunks["items"]} == {1, 2, 3, 4, 5}
    assert client.get(f"/api/documents/{pdf['id']}/file").status_code == 200
    kbo = client.get(f"/api/knowledge-bases/{kb['id']}").json()
    assert kbo["document_count"] == 4


@pytest.mark.parametrize(
    "query,filename,page",
    [
        ("How many PTO days can I carry over to next year?", "Orion_Employee_Handbook_2026.pdf", 2),
        ("minimum password length", "Orion_Information_Security_Policy.pdf", 2),
        ("What was total revenue in Q3 2026?", "Orion_Q3_2026_Financial_Report.pdf", 1),
        ("hotel cap per night in London", "Orion_Employee_Handbook_2026.pdf", 4),
        ("on-call stipend per week", "Orion_Engineering_Onboarding.md", 1),
    ],
)
@pytest.mark.parametrize("mode", ["semantic", "bm25", "hybrid", "hybrid_rerank"])
def test_search_modes_find_answer(client, kb, query, filename, page, mode):
    r = client.post(f"/api/knowledge-bases/{kb['id']}/search", json={"query": query, "mode": mode, "top_k": 3})
    assert r.status_code == 200, r.text
    res = r.json()["results"]
    assert any(x["filename"] == filename and x["page_number"] == page for x in res), (mode, query, res[:3])
    if mode == "hybrid_rerank":
        assert "rerank" in res[0]["scores"] and "rrf" in res[0]["scores"]


def test_document_filter(client, kb):
    docs = client.get(f"/api/knowledge-bases/{kb['id']}/documents").json()
    sec = next(d for d in docs if "Security" in d["filename"])
    r = client.post(
        f"/api/knowledge-bases/{kb['id']}/search",
        json={"query": "revenue", "mode": "hybrid", "top_k": 5, "document_ids": [sec["id"]]},
    )
    assert all(x["document_id"] == sec["id"] for x in r.json()["results"])


def test_chat_stream_returns_sources_and_persists(client, kb):
    with client.stream(
        "POST", "/api/chat/stream", json={"kb_id": kb["id"], "question": "What is the parental leave policy?"}
    ) as r:
        assert r.status_code == 200
        body = "".join(r.iter_text())
    events = [blk for blk in body.split("\n\n") if blk.strip()]
    names = [e.split("\n")[0].removeprefix("event: ") for e in events]
    assert names[0] == "session" and "sources" in names and "token" in names and names[-1] == "done"
    done = json.loads(events[-1].split("data: ", 1)[1])
    assert done["role"] == "assistant" and done["content"]
    assert any(c["page_number"] == 2 and "Handbook" in c["filename"] for c in done["citations"])
    sid = json.loads(events[0].split("data: ", 1)[1])["session_id"]
    sess = client.get(f"/api/sessions/{sid}").json()
    assert [m["role"] for m in sess["messages"]] == ["user", "assistant"]


def test_chat_non_stream(client, kb):
    r = client.post("/api/chat", json={"kb_id": kb["id"], "question": "What is the RTO for Helios?"})
    assert r.status_code == 200
    cites = r.json()["message"]["citations"]
    assert any("Security" in c["filename"] and c["page_number"] == 4 for c in cites)


def test_evaluation_run(client, kb):
    queries = {
        "How long do expense reports have to be submitted?": ("Handbook", "Expense reports must be submitted"),
        "Which MFA methods are allowed?": ("Security", "SMS-based MFA is not permitted"),
        "Revenue from the Helios Cloud Platform segment": ("Financial", "Helios Cloud Platform segment generated"),
        "When are production deployments allowed?": ("Onboarding", "Production deployments are allowed"),
    }
    docs = {d["filename"]: d for d in client.get(f"/api/knowledge-bases/{kb['id']}/documents").json()}
    items = []
    for q, (fname_part, needle) in queries.items():
        doc = next(d for n, d in docs.items() if fname_part in n)
        chunks = client.get(f"/api/documents/{doc['id']}/chunks", params={"q": needle}).json()["items"]
        assert chunks, needle
        items.append({"query": q, "relevant_chunk_ids": [c["id"] for c in chunks]})
    ds = client.post(f"/api/knowledge-bases/{kb['id']}/eval/datasets", json={"name": "gold", "items": items})
    assert ds.status_code == 201, ds.text
    run = client.post(f"/api/knowledge-bases/{kb['id']}/eval/runs", json={"dataset_id": ds.json()["id"], "ks": [1, 3, 5]})
    assert run.status_code == 201, run.text
    m = run.json()["metrics"]
    assert set(m) == {"semantic", "bm25", "hybrid", "hybrid_rerank"}
    for mode, vals in m.items():
        assert 0 <= vals["mrr"] <= 1 and "precision@3" in vals and "recall@5" in vals
    assert m["hybrid_rerank"]["recall@5"] >= 0.75
    print(json.dumps({k: {kk: round(v, 3) for kk, v in vals.items()} for k, vals in m.items()}, indent=1))


def test_synthetic_requires_llm(client, kb):
    r = client.post(f"/api/knowledge-bases/{kb['id']}/eval/datasets/synthetic", json={"num_questions": 2})
    assert r.status_code == 400


def test_delete_document_updates_index(client, kb):
    docs = client.get(f"/api/knowledge-bases/{kb['id']}/documents").json()
    md = next(d for d in docs if d["filename"].endswith(".md"))
    assert client.delete(f"/api/documents/{md['id']}").status_code == 204
    r = client.post(
        f"/api/knowledge-bases/{kb['id']}/search", json={"query": "on-call stipend", "mode": "bm25", "top_k": 10}
    )
    assert all(x["document_id"] != md["id"] for x in r.json()["results"])
