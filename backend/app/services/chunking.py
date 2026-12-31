"""Page-aware, structure-aware recursive chunking."""
from __future__ import annotations

import re
from dataclasses import dataclass

from langchain_text_splitters import RecursiveCharacterTextSplitter

from app.core.config import get_settings
from app.services.extraction import Page

# Paragraphs -> lines -> sentences -> clauses -> words: keeps semantic units intact when possible.
SEPARATORS = ["\n\n", "\n", ". ", "? ", "! ", "; ", ", ", " ", ""]


@dataclass
class TextChunk:
    index: int
    page_number: int
    content: str
    token_count: int


def estimate_tokens(text: str) -> int:
    return max(1, int(len(re.findall(r"\w+|[^\w\s]", text)) * 0.75))


def chunk_pages(pages: list[Page], chunk_size: int | None = None, chunk_overlap: int | None = None) -> list[TextChunk]:
    s = get_settings()
    size = chunk_size or s.chunk_size
    overlap = chunk_overlap if chunk_overlap is not None else s.chunk_overlap
    splitter = RecursiveCharacterTextSplitter(
        chunk_size=size,
        chunk_overlap=overlap,
        separators=SEPARATORS,
        keep_separator="end",
        strip_whitespace=True,
    )
    chunks: list[TextChunk] = []
    carry: TextChunk | None = None  # tiny trailing fragment merged forward
    for page in pages:
        if not page.text:
            continue
        for piece in splitter.split_text(page.text):
            piece = piece.strip()
            if not piece:
                continue
            if carry is not None:
                piece = f"{carry.content}\n{piece}"
                page_no = carry.page_number
                carry = None
            else:
                page_no = page.number
            if len(piece) < s.min_chunk_chars:
                carry = TextChunk(0, page_no, piece, 0)
                continue
            chunks.append(TextChunk(len(chunks), page_no, piece, estimate_tokens(piece)))
    if carry is not None:
        if chunks and len(chunks[-1].content) + len(carry.content) <= size * 1.5:
            last = chunks[-1]
            last.content = f"{last.content}\n{carry.content}"
            last.token_count = estimate_tokens(last.content)
        else:
            chunks.append(TextChunk(len(chunks), carry.page_number, carry.content, estimate_tokens(carry.content)))
    return chunks
