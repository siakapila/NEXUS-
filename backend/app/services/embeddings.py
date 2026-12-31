"""Embedding providers (local ONNX via FastEmbed, or OpenAI)."""
from __future__ import annotations

import logging
import threading
from functools import lru_cache

import httpx
import numpy as np

from app.core.config import get_settings

log = logging.getLogger(__name__)

# BGE models are trained with an instruction prefix for retrieval queries.
BGE_QUERY_PREFIX = "Represent this sentence for searching relevant passages: "


class EmbeddingProvider:
    name: str
    model: str
    dim: int

    def embed_documents(self, texts: list[str]) -> np.ndarray:  # pragma: no cover - interface
        raise NotImplementedError

    def embed_query(self, text: str) -> np.ndarray:  # pragma: no cover - interface
        raise NotImplementedError


def _normalize(arr: np.ndarray) -> np.ndarray:
    arr = np.asarray(arr, dtype=np.float32)
    norms = np.linalg.norm(arr, axis=-1, keepdims=True)
    norms[norms == 0] = 1.0
    return arr / norms


class FastEmbedProvider(EmbeddingProvider):
    name = "fastembed"

    def __init__(self, model: str, dim: int, cache_dir: str, batch_size: int):
        from fastembed import TextEmbedding

        self.model = model
        self.dim = dim
        self.batch_size = batch_size
        self._lock = threading.Lock()
        self._m = TextEmbedding(model_name=model, cache_dir=cache_dir)

    def embed_documents(self, texts: list[str]) -> np.ndarray:
        if not texts:
            return np.zeros((0, self.dim), dtype=np.float32)
        with self._lock:
            vecs = list(self._m.embed(texts, batch_size=self.batch_size))
        return _normalize(np.vstack(vecs))

    def embed_query(self, text: str) -> np.ndarray:
        q = f"{BGE_QUERY_PREFIX}{text}" if "bge" in self.model.lower() else text
        with self._lock:
            vec = next(iter(self._m.embed([q])))
        return _normalize(vec)


class OpenAIEmbeddingProvider(EmbeddingProvider):
    name = "openai"

    def __init__(self, model: str, dim: int, api_key: str, batch_size: int):
        self.model = model
        self.dim = dim
        self.batch_size = max(batch_size, 64)
        self._client = httpx.Client(
            base_url="https://api.openai.com/v1", headers={"Authorization": f"Bearer {api_key}"}, timeout=60
        )

    def _call(self, texts: list[str]) -> np.ndarray:
        r = self._client.post("/embeddings", json={"model": self.model, "input": texts, "dimensions": self.dim})
        r.raise_for_status()
        data = sorted(r.json()["data"], key=lambda d: d["index"])
        return np.asarray([d["embedding"] for d in data], dtype=np.float32)

    def embed_documents(self, texts: list[str]) -> np.ndarray:
        if not texts:
            return np.zeros((0, self.dim), dtype=np.float32)
        out = [self._call(texts[i : i + self.batch_size]) for i in range(0, len(texts), self.batch_size)]
        return _normalize(np.vstack(out))

    def embed_query(self, text: str) -> np.ndarray:
        return _normalize(self._call([text])[0])


@lru_cache
def get_embedder() -> EmbeddingProvider:
    s = get_settings()
    if s.embedding_provider == "openai":
        key = s.openai_embedding_api_key or s.llm_api_key
        if not key:
            raise RuntimeError("EMBEDDING_PROVIDER=openai requires OPENAI_EMBEDDING_API_KEY")
        return OpenAIEmbeddingProvider(s.embedding_model, s.embedding_dim, key, s.embedding_batch_size)
    log.info("Loading FastEmbed model %s", s.embedding_model)
    return FastEmbedProvider(s.embedding_model, s.embedding_dim, str(s.model_cache_dir), s.embedding_batch_size)
