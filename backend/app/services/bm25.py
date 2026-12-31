"""Okapi BM25 lexical retrieval."""
from __future__ import annotations

import math
import re
from collections import Counter

import numpy as np

STOPWORDS = frozenset(
    """a an and are as at be been but by can could did do does for from had has have he her his how i if in into
    is it its me my no not of on or our she so than that the their them then there these they this those to too
    us was we were what when where which who whom why will with would you your yours about above after again
    all am any because before being below between both down during each few further here more most other out
    over own same should some such through under until up very while""".split()
)

_TOKEN_RE = re.compile(r"[a-z0-9]+(?:[.'][a-z0-9]+)*")


def _stem(tok: str) -> str:
    """Very light suffix stripping (plural / verb forms) to improve recall without a stemmer dependency."""
    if len(tok) <= 3 or tok.isdigit():
        return tok
    for suf, rep in (("ies", "y"), ("sses", "ss"), ("ing", ""), ("edly", ""), ("ed", ""), ("es", ""), ("s", "")):
        if tok.endswith(suf) and len(tok) - len(suf) >= 3:
            if suf == "s" and tok.endswith("ss"):
                return tok
            return tok[: -len(suf)] + rep
    return tok


def tokenize(text: str) -> list[str]:
    return [_stem(t) for t in _TOKEN_RE.findall(text.lower()) if t not in STOPWORDS]


class BM25Index:
    def __init__(self, ids: list[str], texts: list[str], k1: float = 1.5, b: float = 0.75):
        self.ids = ids
        self.k1 = k1
        self.b = b
        self.doc_tfs: list[Counter] = []
        self.doc_lens = np.zeros(len(texts), dtype=np.float32)
        df: Counter = Counter()
        for i, t in enumerate(texts):
            toks = tokenize(t)
            tf = Counter(toks)
            self.doc_tfs.append(tf)
            self.doc_lens[i] = len(toks)
            df.update(tf.keys())
        n = len(texts)
        self.avgdl = float(self.doc_lens.mean()) if n else 0.0
        self.idf = {term: math.log(1 + (n - f + 0.5) / (f + 0.5)) for term, f in df.items()}
        # Inverted index: term -> list of (doc_idx, tf)
        self.postings: dict[str, list[tuple[int, int]]] = {}
        for i, tf in enumerate(self.doc_tfs):
            for term, c in tf.items():
                self.postings.setdefault(term, []).append((i, c))

    def search(self, query: str, top_k: int) -> list[tuple[str, float]]:
        if not self.ids:
            return []
        scores = np.zeros(len(self.ids), dtype=np.float32)
        norm = self.k1 * (1 - self.b + self.b * self.doc_lens / (self.avgdl or 1.0))
        for term in set(tokenize(query)):
            idf = self.idf.get(term)
            if idf is None:
                continue
            for i, tf in self.postings[term]:
                scores[i] += idf * (tf * (self.k1 + 1)) / (tf + norm[i])
        nz = np.nonzero(scores)[0]
        if nz.size == 0:
            return []
        order = nz[np.argsort(-scores[nz])][:top_k]
        return [(self.ids[i], float(scores[i])) for i in order]
