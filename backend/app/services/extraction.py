"""Text extraction from uploaded documents, page-aware."""
from __future__ import annotations

import io
import re
from dataclasses import dataclass
from pathlib import Path

SUPPORTED_EXTENSIONS = {".pdf", ".docx", ".txt", ".md", ".markdown", ".csv", ".json", ".html", ".htm"}


class ExtractionError(Exception):
    pass


@dataclass
class Page:
    number: int  # 1-indexed
    text: str


def _clean(text: str) -> str:
    text = text.replace("\x00", "")
    text = re.sub(r"(\w)-\n(\w)", r"\1\2", text)  # de-hyphenate words broken across lines
    text = re.sub(r"[ \t\u00a0]+", " ", text)
    text = re.sub(r" *\n *", "\n", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def _reflow(text: str) -> str:
    """Join soft line-wraps (common in PDFs) so sentences are not split across lines."""
    lines = text.split("\n")
    out: list[str] = []
    for line in lines:
        if out and out[-1] and line and not re.search(r"[.!?:;]$", out[-1]) and re.match(r"[a-z0-9(\"'%$]", line):
            out[-1] = f"{out[-1]} {line}"
        else:
            out.append(line)
    return "\n".join(out)


def _extract_pdf(data: bytes) -> list[Page]:
    from pypdf import PdfReader

    try:
        reader = PdfReader(io.BytesIO(data))
    except Exception as exc:  # noqa: BLE001
        raise ExtractionError(f"Could not open PDF: {exc}") from exc
    if reader.is_encrypted:
        try:
            reader.decrypt("")
        except Exception as exc:  # noqa: BLE001
            raise ExtractionError("PDF is encrypted") from exc
    pages = []
    for i, page in enumerate(reader.pages, start=1):
        try:
            txt = page.extract_text() or ""
        except Exception:  # noqa: BLE001
            txt = ""
        pages.append(Page(i, _reflow(_clean(txt))))
    return pages


def _extract_docx(data: bytes) -> list[Page]:
    import docx

    d = docx.Document(io.BytesIO(data))
    parts: list[str] = []
    for p in d.paragraphs:
        if p.text.strip():
            prefix = "# " if p.style is not None and p.style.name.lower().startswith("heading") else ""
            parts.append(prefix + p.text)
    for table in d.tables:
        for row in table.rows:
            parts.append(" | ".join(c.text.strip() for c in row.cells))
    # DOCX has no fixed pagination; treat as a single logical page.
    return [Page(1, _clean("\n\n".join(parts)))]


def _extract_html(data: bytes) -> list[Page]:
    raw = data.decode("utf-8", errors="ignore")
    raw = re.sub(r"(?is)<(script|style).*?</\1>", " ", raw)
    raw = re.sub(r"(?i)<br\s*/?>|</p>|</div>|</h\d>|</li>", "\n", raw)
    raw = re.sub(r"<[^>]+>", " ", raw)
    import html

    return [Page(1, _clean(html.unescape(raw)))]


def _extract_text(data: bytes) -> list[Page]:
    for enc in ("utf-8", "utf-16", "latin-1"):
        try:
            txt = data.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    else:  # pragma: no cover
        txt = data.decode("utf-8", errors="ignore")
    # Honour form-feed page breaks when present.
    raw_pages = txt.split("\f") if "\f" in txt else [txt]
    return [Page(i, _clean(p)) for i, p in enumerate(raw_pages, start=1)]


def extract_pages(filename: str, data: bytes) -> list[Page]:
    ext = Path(filename).suffix.lower()
    if ext not in SUPPORTED_EXTENSIONS:
        raise ExtractionError(f"Unsupported file type '{ext}'. Supported: {', '.join(sorted(SUPPORTED_EXTENSIONS))}")
    if ext == ".pdf":
        pages = _extract_pdf(data)
    elif ext == ".docx":
        pages = _extract_docx(data)
    elif ext in {".html", ".htm"}:
        pages = _extract_html(data)
    else:
        pages = _extract_text(data)
    if not any(p.text for p in pages):
        raise ExtractionError(
            "No extractable text found. The file may be scanned/image-only (OCR is not enabled) or empty."
        )
    return pages
