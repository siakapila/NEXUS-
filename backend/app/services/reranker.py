"""Cross-encoder reranking."""
from __future__ import annotations

import logging
import threading
from functools import lru_cache

import numpy as np

from app.core.config import get_settings

log = logging.getLogger(__name__)


class CrossEncoderReranker:
    def __init__(self, model: str, cache_dir: str):
        from fastembed.rerank.cross_encoder import TextCrossEncoder

        self.model = model
        self._lock = threading.Lock()
        self._m = TextCrossEncoder(model_name=model, cache_dir=cache_dir)

    def score(self, query: str, passages: list[str]) -> list[float]:
        if not passages:
            return []
        with self._lock:
            scores = list(self._m.rerank(query, passages, batch_size=32))
        # Map logits to (0,1) for display; ordering is unchanged.
        return [float(1 / (1 + np.exp(-s))) for s in scores]


@lru_cache
def get_reranker() -> CrossEncoderReranker | None:
    s = get_settings()
    if not s.reranker_enabled:
        return None
    log.info("Loading reranker %s", s.reranker_model)
    return CrossEncoderReranker(s.reranker_model, str(s.model_cache_dir))
