"use client";

import React from "react";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Cpu,
  Database,
  FileText,
  FlaskConical,
  Layers,
  Search,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";

interface AboutViewProps {
  onNavigate: (view: "home" | "documents" | "eval" | "overview") => void;
}

const PIPELINE = [
  {
    step: "01",
    title: "Ingest & Chunk",
    desc: "Extracts page-aware text from PDF, DOCX, Markdown, HTML, TXT, CSV, and JSON, then splits into overlapping 1,000-char chunks while keeping page numbers intact.",
  },
  {
    step: "02",
    title: "Dual Indexing",
    desc: "Embeds every chunk into 384-dim dense vectors (BAAI/bge-small-en-v1.5) stored in PostgreSQL + pgvector (or SQLite locally) alongside an Okapi BM25 inverted index.",
  },
  {
    step: "03",
    title: "Hybrid Fusion (RRF)",
    desc: "Runs vector search and BM25 in parallel and merges both ranked lists using Reciprocal Rank Fusion so neither semantic meaning nor exact keywords get missed.",
  },
  {
    step: "04",
    title: "Cross-Encoder Rerank",
    desc: "Re-scores the top fused candidates with Xenova/ms-marco-MiniLM-L-6-v2, applying full query-passage attention to push the most exact evidence to rank #1.",
  },
  {
    step: "05",
    title: "Grounded Answer",
    desc: "Synthesizes a cited response using either the zero-API Local AI (Cross-Encoder + MMR), a streaming Cloud LLM, or raw verbatim passages.",
  },
];

const ANSWER_ENGINES = [
  {
    name: "Local AI (Cross-Encoder + MMR)",
    badge: "Zero API · Zero Hallucinations",
    icon: Cpu,
    accent: "bg-emerald-50 text-emerald-700 border-emerald-200",
    why: "Runs 100% locally on CPU with no API key, no rate limits, and complete data privacy. Splits retrieved chunks into sentences, scores each sentence against your question with the cross-encoder + lexical coverage, and uses Maximal Marginal Relevance (MMR) to remove duplicate points while attaching exact [1] citations.",
    bestFor: "Instant, trustworthy, air-gapped answers where every word must come directly from your source documents.",
  },
  {
    name: "Cloud LLM (Streaming SSE)",
    badge: "Deep Synthesis & Reasoning",
    icon: Sparkles,
    accent: "bg-amber-50 text-amber-800 border-amber-200",
    why: "Streams natural-language answers token-by-token over Server-Sent Events using any OpenAI-compatible provider (Gemini, OpenAI, Groq, OpenRouter, or local Ollama). Also condenses multi-turn follow-up questions via LangGraph before retrieval.",
    bestFor: "Complex comparisons, multi-document summaries, and natural conversational explanations.",
  },
  {
    name: "Passages (Raw Chunk Retrieval)",
    badge: "Direct Evidence Inspection",
    icon: FileText,
    accent: "bg-slate-100 text-slate-700 border-slate-200",
    why: "Bypasses all summarization and returns the exact top-ranked source chunks verbatim with page numbers and retriever scores.",
    bestFor: "Legal/compliance auditing, verifying exact wording, and debugging retrieval quality.",
  },
];

const RETRIEVAL_MODES = [
  {
    mode: "Hybrid + Rerank",
    formula: "Semantic + BM25 → RRF → Cross-Encoder",
    tag: "Recommended",
    tagColor: "bg-emerald-100 text-emerald-800",
    how: "Retrieves top candidates from both dense vectors and BM25, fuses them via RRF, and re-scores the top pool with a Cross-Encoder neural model that reads query and passage together.",
    when: "Default for production Q&A — highest top-1 and top-3 accuracy.",
  },
  {
    mode: "Hybrid (RRF)",
    formula: "score(d) = Σ w / (k + rank(d))",
    tag: "Fast & Balanced",
    tagColor: "bg-teal-100 text-teal-800",
    how: "Combines semantic and lexical rankings using Reciprocal Rank Fusion without the cross-encoder step. Rewards passages that both retrievers agree on.",
    when: "Low-latency search (< 15 ms) when you still want both keyword and semantic coverage.",
  },
  {
    mode: "Semantic Vector",
    formula: "Cosine Similarity (384d BGE)",
    tag: "Conceptual",
    tagColor: "bg-indigo-100 text-indigo-800",
    how: "Encodes the query and chunks into dense 384-dimensional embeddings and ranks by cosine similarity.",
    when: "Paraphrased questions where the user's wording doesn't match the exact words in the document.",
  },
  {
    mode: "BM25 Lexical",
    formula: "Okapi BM25 (TF-IDF + length norm)",
    tag: "Exact Match",
    tagColor: "bg-amber-100 text-amber-800",
    how: "Custom inverted index with stopword removal and light suffix stemming that scores exact term frequency and inverse document frequency.",
    when: "Exact acronyms, product codes (e.g. SEV-1, ISP-01), numbers, names, and rare technical terms.",
  },
];

const EVAL_METRICS = [
  {
    name: "Precision@K",
    desc: "Of the top K retrieved chunks, what fraction are actually relevant? Measures how clean and noise-free the context window is.",
  },
  {
    name: "Recall@K",
    desc: "Of all ground-truth relevant chunks in the corpus, what fraction did the retriever find in the top K?",
  },
  {
    name: "MRR (Mean Reciprocal Rank)",
    desc: "Average of 1 / rank of the first relevant chunk. MRR = 1.0 means the right answer was ranked #1 every single time.",
  },
  {
    name: "nDCG@K",
    desc: "Normalized Discounted Cumulative Gain — rewards putting relevant chunks higher up in the ranking (rank #1 counts more than rank #5).",
  },
];

const WHAT_IS_WHAT = [
  {
    term: "Knowledge Base",
    plain: "A separate folder/collection of documents (e.g. HR Policies or ML Reports). Queries only search inside your active Knowledge Base.",
  },
  {
    term: "Chunks",
    plain: "Documents are split into overlapping ~1,000-character passages so NEXUS can pinpoint the exact paragraph and page that answers your question.",
  },
  {
    term: "Top-K",
    plain: "How many top-ranked chunks (3 to 15) are retrieved and fed into the answer engine. Higher Top-K gives broader context; lower Top-K is tighter and faster.",
  },
  {
    term: "Document Scope (All docs)",
    plain: "Click files in the Knowledge Base panel (or use the All docs dropdown) to restrict your question to specific documents.",
  },
  {
    term: "Inline Citations [1]",
    plain: "Every factual claim links back to a numbered source chunk. Click any [1] pill to read the exact passage, page number, and retrieval scores.",
  },
  {
    term: "Cross-Encoder + MMR",
    plain: "Powers Local AI: scores every sentence directly against your question, then uses Maximal Marginal Relevance to pick diverse, non-repeating points.",
  },
];

const HOW_TO_OPERATE = [
  {
    step: "1",
    title: "Choose or create a Knowledge Base",
    detail: "Use the Knowledge Base dropdown in the top bar to pick an existing corpus or click + New Knowledge Base.",
  },
  {
    step: "2",
    title: "Upload your documents",
    detail: "Click Upload & Manage Docs to drop PDF, DOCX, Markdown, HTML, TXT, CSV, or JSON files. Status switches from indexing to ready automatically.",
  },
  {
    step: "3",
    title: "Pick your retrieval settings",
    detail: "Right on the Home page, click specific documents to filter scope, choose Top-K chunks, and select Hybrid + Rerank (recommended), Hybrid, Semantic, or BM25.",
  },
  {
    step: "4",
    title: "Choose Local AI, Cloud LLM, or Passages",
    detail: "Use Local AI for instant zero-API summaries, Cloud LLM for deeper generative synthesis (when an API key is set), or Passages for raw text.",
  },
  {
    step: "5",
    title: "Verify citations & benchmark accuracy",
    detail: "Click any [1] source pill to inspect the exact chunk and page. Open Metrics & Eval to benchmark Precision@K, Recall@K, nDCG@K, and MRR.",
  },
];

export function AboutView({ onNavigate }: AboutViewProps) {
  return (
    <div className="h-full overflow-y-auto px-4 py-6 pb-16 sm:px-6 lg:px-10">
      <div className="w-full space-y-8">
        {/* Hero Banner */}
        <section className="nexus-hero-bg relative overflow-hidden rounded-[28px] p-6 text-white shadow-[0_20px_50px_rgba(20,54,40,0.16)] sm:p-9">
          <div className="relative z-10 flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-3xl space-y-3">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/30 bg-[#12261e]/40 px-3.5 py-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-amber-200 backdrop-blur-sm">
                <BookOpen className="h-3.5 w-3.5" />
                Architecture &amp; System Guide
              </div>
              <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                How NEXUS Works Under the Hood
              </h1>
              <p className="text-sm leading-relaxed text-white/90 sm:text-base">
                NEXUS is a full-stack Retrieval-Augmented Generation (RAG) platform built to show how modern document
                intelligence goes far beyond naive vector search — combining hybrid retrieval, cross-encoder reranking,
                a custom zero-API local MMR summarizer, and quantitative retrieval benchmarking.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => onNavigate("home")}
                className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-xs font-bold text-emerald-900 shadow-sm hover:bg-amber-50 cursor-pointer"
              >
                Try Ask NEXUS
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate("eval")}
                className="inline-flex items-center gap-2 rounded-full border border-white/35 bg-[#12261e]/40 px-5 py-2.5 text-xs font-semibold text-white backdrop-blur-sm hover:bg-[#12261e]/60 cursor-pointer"
              >
                <FlaskConical className="h-3.5 w-3.5" />
                Open Eval Lab
              </button>
            </div>
          </div>
        </section>

        {/* What Is What (Terminology) & How to Operate */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <section className="nexus-card rounded-3xl p-6 lg:col-span-6">
            <div className="mb-4 flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-emerald-600" />
              <h2 className="text-lg font-bold text-slate-900">What Is What (Terminology)</h2>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {WHAT_IS_WHAT.map((item) => (
                <div key={item.term} className="rounded-2xl border border-emerald-100 bg-[#f6f9f4] p-3.5">
                  <div className="text-xs font-bold text-emerald-900">{item.term}</div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">{item.plain}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="nexus-card rounded-3xl p-6 lg:col-span-6">
            <div className="mb-4 flex items-center gap-2">
              <Zap className="h-4 w-4 text-amber-600" />
              <h2 className="text-lg font-bold text-slate-900">How to Operate NEXUS</h2>
            </div>
            <div className="space-y-2.5">
              {HOW_TO_OPERATE.map((item) => (
                <div key={item.step} className="flex items-start gap-3 rounded-2xl bg-[#f6f8f4] p-3.5">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-700 font-mono text-xs font-bold text-white">
                    {item.step}
                  </span>
                  <div>
                    <div className="text-xs font-bold text-slate-900">{item.title}</div>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-600">{item.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* End-to-End Pipeline */}
        <section className="nexus-card rounded-3xl p-6 sm:p-7">
          <div className="mb-5 flex items-center gap-2">
            <Layers className="h-4 w-4 text-emerald-600" />
            <h2 className="text-lg font-bold text-slate-900">End-to-End RAG Pipeline</h2>
          </div>
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-5">
            {PIPELINE.map((p) => (
              <div key={p.step} className="rounded-2xl border border-emerald-100 bg-[#f6f9f4] p-4">
                <div className="font-mono text-xs font-bold text-emerald-700">STEP {p.step}</div>
                <div className="mt-1 text-sm font-bold text-slate-900">{p.title}</div>
                <p className="mt-2 text-xs leading-relaxed text-slate-600">{p.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Why the 3 Answer Engines Matter */}
        <section className="space-y-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Why Three Answer Engines?</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Enterprise RAG systems need graceful degradation: cloud intelligence when available, zero-hallucination
              local synthesis when offline or rate-limited, and raw evidence for auditing.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {ANSWER_ENGINES.map((eng) => (
              <div key={eng.name} className="nexus-card flex flex-col justify-between rounded-3xl p-6">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className={`inline-flex h-10 w-10 items-center justify-center rounded-2xl border ${eng.accent}`}>
                      <eng.icon className="h-5 w-5" />
                    </div>
                    <span className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${eng.accent}`}>
                      {eng.badge}
                    </span>
                  </div>
                  <h3 className="mt-4 text-base font-bold text-slate-900">{eng.name}</h3>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600">{eng.why}</p>
                </div>
                <div className="mt-4 rounded-2xl bg-[#f6f8f4] p-3 text-xs text-slate-700">
                  <span className="font-semibold text-emerald-800">Best for: </span>
                  {eng.bestFor}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* How the 4 Retrieval Modes Differ */}
        <section className="space-y-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">How the 4 Retrieval Modes Differ</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Switch between all four modes live in Ask NEXUS or compare them side-by-side in the Metrics &amp; Eval Lab.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {RETRIEVAL_MODES.map((r) => (
              <div key={r.mode} className="nexus-card rounded-3xl p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Search className="h-4 w-4 text-emerald-600" />
                    <h3 className="text-base font-bold text-slate-900">{r.mode}</h3>
                  </div>
                  <span className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold ${r.tagColor}`}>
                    {r.tag}
                  </span>
                </div>
                <div className="mt-2 inline-block rounded-lg bg-[#f4f7f2] px-2.5 py-1 font-mono text-[11px] text-emerald-800">
                  {r.formula}
                </div>
                <p className="mt-3 text-xs leading-relaxed text-slate-600">{r.how}</p>
                <div className="mt-3 border-t border-emerald-100 pt-2.5 text-xs text-slate-700">
                  <span className="font-semibold text-slate-900">When to use: </span>
                  {r.when}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Chunking + Evaluation Metrics + Tech Stack */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <section className="nexus-card rounded-3xl p-6 lg:col-span-7">
            <div className="mb-4 flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-emerald-600" />
              <h2 className="text-base font-bold text-slate-900">Retrieval Evaluation Metrics</h2>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {EVAL_METRICS.map((m) => (
                <div key={m.name} className="rounded-2xl bg-[#f6f8f4] p-4">
                  <div className="font-mono text-xs font-bold text-emerald-800">{m.name}</div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{m.desc}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="nexus-card flex flex-col justify-between rounded-3xl p-6 lg:col-span-5">
            <div>
              <div className="mb-4 flex items-center gap-2">
                <Database className="h-4 w-4 text-emerald-600" />
                <h2 className="text-base font-bold text-slate-900">Technology Stack</h2>
              </div>
              <div className="space-y-2.5 text-xs">
                <div className="flex items-start gap-2.5 rounded-2xl bg-[#f6f8f4] p-3">
                  <Zap className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <div>
                    <span className="font-semibold text-slate-900">Backend:</span>{" "}
                    <span className="text-slate-600">Python 3.11, FastAPI, LangGraph, SQLAlchemy 2, SSE streaming</span>
                  </div>
                </div>
                <div className="flex items-start gap-2.5 rounded-2xl bg-[#f6f8f4] p-3">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <div>
                    <span className="font-semibold text-slate-900">AI &amp; Search:</span>{" "}
                    <span className="text-slate-600">
                      FastEmbed ONNX (BGE-small-en-v1.5), Cross-Encoder (ms-marco-MiniLM-L-6-v2), Okapi BM25, RRF, MMR
                    </span>
                  </div>
                </div>
                <div className="flex items-start gap-2.5 rounded-2xl bg-[#f6f8f4] p-3">
                  <Database className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
                  <div>
                    <span className="font-semibold text-slate-900">Data &amp; Frontend:</span>{" "}
                    <span className="text-slate-600">
                      PostgreSQL + pgvector (HNSW) / SQLite, Next.js 16, TypeScript, Tailwind CSS, Docker Compose
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onNavigate("documents")}
                className="rounded-full bg-amber-400 px-4 py-2 text-xs font-bold text-slate-900 hover:bg-amber-300 cursor-pointer"
              >
                Upload Documents
              </button>
              <button
                type="button"
                onClick={() => onNavigate("overview")}
                className="rounded-full border border-emerald-200 bg-white px-4 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 cursor-pointer"
              >
                System Overview
              </button>
            </div>
          </section>
        </div>

        {/* Bottom Transition Banner: Move to Using It Right Away */}
        <section className="flex flex-col items-center justify-between gap-4 rounded-3xl border border-emerald-200 bg-white p-6 shadow-sm sm:flex-row">
          <div>
            <h3 className="text-base font-bold text-slate-900">Ready to try NEXUS?</h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Jump straight into the live workspace to upload documents, select Top-K, and ask grounded questions.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate("home")}
            className="inline-flex shrink-0 items-center gap-2 rounded-full bg-[#1f7a5c] px-6 py-3 text-sm font-semibold text-white shadow-[0_10px_24px_rgba(31,122,92,0.3)] transition hover:bg-[#176249] cursor-pointer"
          >
            Move to Using It Right Away
            <ArrowRight className="h-4 w-4" />
          </button>
        </section>
      </div>
    </div>
  );
}
