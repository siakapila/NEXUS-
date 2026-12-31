<div align="center">

# NEXUS

**Document Intelligence & Retrieval-Augmented Generation Platform**

Upload PDFs, Word docs, and notes — ask questions in plain English, get cited answers with exact page references, and benchmark retrieval quality across semantic, lexical, hybrid, and reranked pipelines.

![Python](https://img.shields.io/badge/Python-3.11-3776AB?style=flat-square&logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-0.115+-009688?style=flat-square&logo=fastapi&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=next.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-pgvector-4169E1?style=flat-square&logo=postgresql&logoColor=white)

</div>

---

## Why I Built This

Most RAG demos stop at naive vector search and a single LLM wrapper. In practice, dense embeddings alone miss exact acronyms, error codes, and numbers, while relying solely on an external LLM API breaks whenever a key is missing or rate-limited.

I built **NEXUS** to explore the full retrieval stack end-to-end:
- **Hybrid Retrieval**: Combines local dense embeddings (`BAAI/bge-small-en-v1.5`) with a custom Okapi BM25 inverted index using **Reciprocal Rank Fusion (RRF)**.
- **Cross-Encoder Reranking**: Re-scores fused candidates with `Xenova/ms-marco-MiniLM-L-6-v2` for sharper top-K precision.
- **3-Mode Answer Engine**: Switch per question between:
  - **Local AI** — a custom sentence-level Cross-Encoder + **Maximal Marginal Relevance (MMR)** extractive synthesizer that runs 100% locally on CPU with zero API calls and zero hallucinations.
  - **Cloud LLM** — streams grounded answers via any OpenAI-compatible provider (Gemini, OpenAI, Groq, OpenRouter, or local Ollama).
  - **Passages** — returns raw matching source chunks verbatim.
- **Built-in Retrieval Evaluation Lab**: Compare `Semantic`, `BM25`, `Hybrid (RRF)`, and `Hybrid + Rerank` side-by-side on **Precision@K, Recall@K, Hit@K, nDCG@K, MRR, and latency**.

---

## Architecture

```text
Next.js + TypeScript + Tailwind CSS (frontend/)
        │  REST + Server-Sent Events (/api/chat/stream)
        ▼
FastAPI + LangGraph (backend/)
  ├── Extraction & Chunking   PDF / DOCX / MD / TXT / CSV / JSON / HTML → page-aware recursive chunks
  ├── Dense Embeddings        FastEmbed ONNX (BAAI/bge-small-en-v1.5, 384d) or OpenAI
  ├── Lexical Search          Custom Okapi BM25 inverted index with stemming & stopword filtering
  ├── Fusion & Reranking      Reciprocal Rank Fusion (RRF) + Cross-Encoder (ms-marco-MiniLM-L-6-v2)
  ├── Answer Synthesis        Local Cross-Encoder + MMR summarizer / OpenAI-compatible LLM streaming
  └── Storage                 PostgreSQL + pgvector (HNSW cosine index) or SQLite for local dev
```

---

## Features

- **Knowledge Bases**: Organize documents into separate workspaces with live document, page, and chunk counts.
- **Document Upload & Chunk Explorer**: Drag-and-drop multi-file upload, background indexing with status polling, reprocessing, original file preview, and a searchable chunk inspector.
- **Grounded Chat & Citations**: Persistent chat history, retrieval mode selector, `Top-K` control, per-document filtering, live streaming, inline `[1]` citations, and a collapsible **Sources & Citations** panel with `rerank`, `rrf`, `semantic`, and `bm25` scores.
- **Metrics & Evaluation Section**: Separate analytics & evaluation workspace with a **Hybrid Search Inspector** (adjustable Semantic/BM25 weight sliders + stage timings) and a **Retrieval Evaluation Suite** (manual chunk-picker dataset builder, optional synthetic question generator, metric matrices, and per-query rank breakdowns).

---

## Running Locally

### 1. Backend

```bash
cd backend
python -m venv .venv

# Windows (PowerShell)
.\.venv\Scripts\Activate.ps1
# macOS / Linux
# source .venv/bin/activate

pip install -r requirements.txt
cp .env.example .env
```

*(Optional)* To enable **Cloud LLM** mode, add a provider and API key in `backend/.env` (e.g. `LLM_PROVIDER=gemini` and `LLM_API_KEY=...`). Without an API key, **Local AI** and **Passages** modes work out of the box.

```bash
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

Interactive API docs: `http://127.0.0.1:8000/docs`

### 2. Frontend

```bash
cd frontend
npm install
cp .env.example .env.local
npm run dev
```

Open **`http://localhost:3000`**.

### 3. Docker Compose (PostgreSQL + pgvector)

```bash
docker compose up --build
```

---

## Tests

```bash
cd backend
pip install -r requirements-dev.txt
pytest -q
```

Covers BM25 indexing, RRF fusion, chunking, citation parsing, Local AI MMR deduplication, mocked LLM SSE streaming, and full end-to-end API + evaluation flows (41 tests).

---

## Project Layout

```text
NEXUS/
├── backend/
│   ├── app/
│   │   ├── api/            # FastAPI routers (knowledge_bases, documents, chat, evaluation, system)
│   │   ├── core/           # Environment & model configuration
│   │   ├── db/             # SQLAlchemy models & pgvector/SQLite session setup
│   │   ├── services/       # Extraction, chunking, embeddings, BM25, reranker, MMR summarizer, LangGraph, eval
│   │   └── main.py
│   ├── tests/              # Unit & end-to-end integration tests
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── app/            # Layout, global styles, entry page
│   │   ├── components/     # LandingPage, NexusApp, ChatView, DocumentsView, OverviewView, EvaluationLabView
│   │   └── lib/            # Typed API & SSE streaming client
│   └── Dockerfile
├── samples/                # Sample enterprise PDFs & Markdown corpus generator
├── docker-compose.yml      # PostgreSQL (pgvector) + Backend + Frontend
└── render.yaml             # Render deployment blueprint
```
