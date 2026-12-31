"""Tests the LLM streaming client + generation node against a mocked OpenAI-compatible endpoint."""
import json

import httpx

from app.services import llm as llm_mod
from app.services import rag_graph


def _sse_body(tokens):
    lines = [f"data: {json.dumps({'choices': [{'delta': {'content': t}}]})}\n\n" for t in tokens]
    return ("".join(lines) + "data: [DONE]\n\n").encode()


def _make_client(handler):
    c = llm_mod.LLMClient.__new__(llm_mod.LLMClient)
    c.provider, c.model, c.base_url = "openai", "test-model", "http://mock/v1"
    c.temperature, c.max_tokens = 0.1, 256
    c._client = httpx.Client(transport=httpx.MockTransport(handler))
    return c


def test_stream_and_generate_with_citations(monkeypatch):
    seen = {}

    def handler(request: httpx.Request):
        body = json.loads(request.content)
        seen["body"] = body
        assert request.url.path == "/v1/chat/completions"
        if body["stream"]:
            return httpx.Response(200, content=_sse_body(["Primary caregivers get ", "20 weeks [1]", "."]))
        return httpx.Response(200, json={"choices": [{"message": {"content": "ok"}}]})

    client = _make_client(handler)
    assert client.complete([{"role": "user", "content": "hi"}]) == "ok"
    monkeypatch.setattr(rag_graph, "get_llm", lambda: client)
    chunks = [
        {"filename": "h.pdf", "page_number": 2, "content": "Primary caregivers are entitled to 20 weeks."},
        {"filename": "s.pdf", "page_number": 1, "content": "Unrelated."},
    ]
    out = rag_graph.generate_node({"question": "parental leave?", "chunks": chunks, "history": []})
    assert out["answer"] == "Primary caregivers get 20 weeks [1]."
    assert out["cited"] == [1] and out["llm_used"] is True
    prompt = seen["body"]["messages"][-1]["content"]
    assert "[1] (source: h.pdf, page 2)" in prompt and "[2] (source: s.pdf, page 1)" in prompt
    assert seen["body"]["messages"][0]["role"] == "system"


def test_generate_reports_provider_error(monkeypatch):
    client = _make_client(lambda r: httpx.Response(401, json={"error": "bad key"}))
    monkeypatch.setattr(rag_graph, "get_llm", lambda: client)
    out = rag_graph.generate_node(
        {"question": "q", "chunks": [{"filename": "a", "page_number": 1, "content": "c"}], "history": []}
    )
    assert out["llm_used"] is False and "401" in out["answer"]
