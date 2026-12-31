"use client";

import React, { useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  ExternalLink,
  FileCode2,
  FileSpreadsheet,
  FileText,
  FlaskConical,
  Loader2,
  MessageSquare,
  Search,
  Send,
  Sparkles,
  UploadCloud,
  AlertCircle,
} from "lucide-react";
import { api, formatMs, formatRelative, streamChat } from "@/lib/api";
import type {
  AnswerMode,
  ChatMessage,
  Citation,
  DocumentItem,
  KnowledgeBase,
  SystemStats,
  SystemStatus,
} from "@/lib/types";
import { CustomSelect } from "./ui/Dropdown";

interface LandingPageProps {
  kbs: KnowledgeBase[];
  activeKbId: string | null;
  documents: DocumentItem[];
  docsLoading: boolean;
  stats: SystemStats | null;
  status: SystemStatus | null;
  onSelectKb: (kbId: string) => void;
  onEnter: (view: "chat" | "documents" | "overview" | "eval", opts?: { kbId?: string; sessionId?: string }) => void;
  onError: (msg: string) => void;
}

const PIPELINE_STEPS = [
  { label: "Query", sub: "Natural language" },
  { label: "Hybrid Search", sub: "BGE + BM25" },
  { label: "RRF", sub: "Rank fusion" },
  { label: "Reranker", sub: "MiniLM-L-6" },
  { label: "Answer", sub: "Cited output" },
];

const SUGGESTED_QUESTIONS = [
  "What are the key findings or policies across these documents?",
  "Summarize the main requirements, numbers, or limits.",
  "What security, compliance, or operational rules are defined?",
];

export function getFileIcon(filename: string) {
  const ext = filename.split(".").pop()?.toLowerCase() || "";
  if (ext === "pdf") return { Icon: FileText, color: "text-rose-600 bg-rose-50" };
  if (ext === "docx" || ext === "doc") return { Icon: FileText, color: "text-blue-600 bg-blue-50" };
  if (ext === "csv") return { Icon: FileSpreadsheet, color: "text-emerald-700 bg-emerald-50" };
  if (ext === "md" || ext === "markdown" || ext === "json" || ext === "html" || ext === "htm") {
    return { Icon: FileCode2, color: "text-amber-700 bg-amber-50" };
  }
  return { Icon: FileText, color: "text-slate-600 bg-slate-100" };
}

export function LandingPage({
  kbs,
  activeKbId,
  documents,
  docsLoading,
  stats,
  status,
  onSelectKb,
  onEnter,
  onError,
}: LandingPageProps) {
  const activeKb = kbs.find((k) => k.id === activeKbId) || kbs[0] || null;
  const readyDocs = useMemo(() => documents.filter((d) => d.status === "ready"), [documents]);

  // Knowledge base document search/filter
  const [docSearch, setDocSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "ready" | "processing" | "failed">("all");

  const filteredDocs = useMemo(() => {
    const q = docSearch.trim().toLowerCase();
    return documents.filter((d) => {
      if (statusFilter !== "all" && d.status !== statusFilter) return false;
      if (q && !d.filename.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [documents, docSearch, statusFilter]);

  // Live Ask NEXUS state (real backend streaming — zero fabricated answers)
  const [question, setQuestion] = useState("");
  const [answerMode, setAnswerMode] = useState<AnswerMode>("local");
  const [asking, setAsking] = useState(false);
  const [stage, setStage] = useState<string | null>(null);
  const [liveSessionId, setLiveSessionId] = useState<string | null>(null);
  const [liveQuestion, setLiveQuestion] = useState<string | null>(null);
  const [streamText, setStreamText] = useState("");
  const [streamSources, setStreamSources] = useState<Citation[]>([]);
  const [finalMessage, setFinalMessage] = useState<ChatMessage | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const handleAsk = async (qOverride?: string) => {
    const q = (qOverride ?? question).trim();
    if (!activeKb || !q || asking || readyDocs.length === 0) return;

    setQuestion("");
    setLiveQuestion(q);
    setFinalMessage(null);
    setStreamText("");
    setStreamSources([]);
    setAsking(true);
    setStage("retrieve");

    const ac = new AbortController();
    abortRef.current = ac;

    try {
      await streamChat(
        {
          kb_id: activeKb.id,
          question: q,
          session_id: liveSessionId,
          mode: "hybrid_rerank",
          top_k: 5,
          answer_mode: answerMode === "llm" && !status?.llm.enabled ? "local" : answerMode,
        },
        {
          onSession: ({ session_id }) => setLiveSessionId(session_id),
          onStep: (node) => setStage(node),
          onSources: ({ sources }) => {
            setStreamSources(sources.map((s, i) => ({ ...s, index: i + 1, cited: false })));
            setStage("generate");
          },
          onToken: (text) => setStreamText((prev) => prev + text),
          onDone: (msg) => {
            setFinalMessage(msg);
            setStreamText("");
            setStage(null);
          },
          onError: (detail) => onError(detail),
        },
        ac.signal
      );
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        onError(err instanceof Error ? err.message : "Failed to query NEXUS");
      }
    } finally {
      setAsking(false);
      setStage(null);
      abortRef.current = null;
    }
  };

  const activeCitations = finalMessage?.citations || streamSources;
  const activeAnswer = finalMessage?.content || streamText;

  return (
    <div className="nexus-hero-bg relative flex min-h-screen w-full flex-col overflow-x-hidden px-5 py-5 lg:px-10 lg:py-6">
      {/* Background contour lines */}
      <svg
        className="animate-float-slow pointer-events-none absolute -left-24 -top-24 h-[420px] w-[420px] opacity-20"
        viewBox="0 0 400 400"
        fill="none"
      >
        <circle cx="150" cy="150" r="110" stroke="white" strokeWidth="1.2" />
        <circle cx="150" cy="150" r="145" stroke="white" strokeWidth="1" />
        <circle cx="150" cy="150" r="180" stroke="white" strokeWidth="0.9" />
      </svg>
      <svg
        className="animate-float-reverse pointer-events-none absolute -bottom-24 -right-16 h-[500px] w-[500px] opacity-20"
        viewBox="0 0 500 500"
        fill="none"
      >
        <path d="M60 440 C 120 280, 260 220, 440 160" stroke="white" strokeWidth="1.2" />
        <ellipse cx="360" cy="310" rx="140" ry="190" transform="rotate(-25 360 310)" stroke="white" strokeWidth="1" />
      </svg>

      {/* Top Navigation Bar on Dashboard */}
      <header className="relative z-20 mb-6 flex flex-wrap items-center justify-between gap-3 rounded-full border border-white/30 bg-[#12261e]/35 px-4 py-2 backdrop-blur-md">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 pl-2">
            <span className="font-display text-lg font-extrabold tracking-tight text-white">NEXUS</span>
            <span className="hidden text-xs font-medium text-white/75 sm:inline">Document Intelligence</span>
          </div>
          <div className="hidden h-4 w-px bg-white/25 sm:block" />
          <CustomSelect
            value={activeKb?.id || ""}
            placeholder="Select Knowledge Base"
            icon={<Database className="h-3.5 w-3.5 text-emerald-600" />}
            widthClass="w-72"
            options={kbs.map((k) => ({
              value: k.id,
              label: k.name,
              sublabel: `${k.document_count} docs · ${k.chunk_count} chunks`,
            }))}
            onChange={(id) => {
              onSelectKb(String(id));
              setLiveSessionId(null);
              setFinalMessage(null);
              setLiveQuestion(null);
              setStreamSources([]);
            }}
          />
        </div>

        <nav className="flex flex-wrap items-center gap-1.5" aria-label="Primary Navigation">
          <button
            type="button"
            onClick={() => onEnter("chat", { kbId: activeKb?.id, sessionId: liveSessionId || undefined })}
            className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-emerald-900 shadow-xs hover:bg-amber-50 cursor-pointer"
          >
            <MessageSquare className="h-3.5 w-3.5" />
            Chat
          </button>
          <button
            type="button"
            onClick={() => onEnter("documents", { kbId: activeKb?.id })}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/30 bg-white/15 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-white/25 cursor-pointer"
          >
            <FileText className="h-3.5 w-3.5" />
            Documents
          </button>
          <button
            type="button"
            onClick={() => onEnter("eval", { kbId: activeKb?.id })}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/30 bg-white/15 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-white/25 cursor-pointer"
          >
            <FlaskConical className="h-3.5 w-3.5" />
            Metrics &amp; Eval
          </button>
          <button
            type="button"
            onClick={() => onEnter("overview", { kbId: activeKb?.id })}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/30 bg-white/15 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-white/25 cursor-pointer"
          >
            <BarChart3 className="h-3.5 w-3.5" />
            Overview
          </button>
        </nav>
      </header>

      {/* Main 3-Column Enterprise Dashboard Grid */}
      <div className="relative z-10 grid flex-1 grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch">
        {/* PANEL 1: Knowledge Base & Document Inventory */}
        <section className="animate-fade-up anim-delay-1 flex flex-col rounded-[28px] bg-white/98 p-6 shadow-[0_24px_60px_rgba(20,54,40,0.18)] lg:col-span-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900">Knowledge Base</h2>
              <p className="mt-0.5 truncate text-xs text-slate-500">
                {activeKb ? activeKb.name : "No knowledge base selected"}
              </p>
            </div>
            <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-1 font-mono text-[11px] font-semibold text-emerald-700">
              {documents.length} files
            </span>
          </div>

          {/* Search & Status Filter */}
          <div className="mt-4 space-y-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={docSearch}
                onChange={(e) => setDocSearch(e.target.value)}
                placeholder="Search documents..."
                className="w-full rounded-full border border-emerald-200/80 bg-[#f6f8f4] py-2 pl-9 pr-3.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-emerald-400 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(["all", "ready", "processing", "failed"] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold capitalize transition cursor-pointer ${
                    statusFilter === st
                      ? "bg-emerald-700 text-white"
                      : "bg-[#f3f7f2] text-slate-600 hover:bg-emerald-100/70"
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {/* Real Document List */}
          <div className="mt-4 flex-1 space-y-2 overflow-y-auto pr-1" style={{ maxHeight: "420px" }}>
            {docsLoading ? (
              <div className="flex items-center justify-center py-12 text-xs text-slate-400">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-emerald-600" />
                Loading documents...
              </div>
            ) : filteredDocs.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-emerald-200 bg-[#f8faf7] px-4 py-10 text-center">
                <FileText className="h-6 w-6 text-emerald-300" />
                <p className="mt-2 text-xs font-semibold text-slate-700">
                  {documents.length === 0 ? "No documents indexed yet" : "No documents match your filter"}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  {documents.length === 0
                    ? "Upload PDF, DOCX, Markdown, or HTML files to start querying."
                    : "Try clearing the search or status filter."}
                </p>
              </div>
            ) : (
              filteredDocs.map((doc) => {
                const { Icon, color } = getFileIcon(doc.filename);
                return (
                  <div
                    key={doc.id}
                    onClick={() => onEnter("documents", { kbId: activeKb?.id })}
                    className="group flex cursor-pointer items-center gap-3 rounded-2xl border border-emerald-100/90 bg-[#fafbf8] p-3 transition hover:border-emerald-300 hover:bg-emerald-50/40"
                  >
                    <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${color}`}>
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-semibold text-slate-800 group-hover:text-emerald-800" title={doc.filename}>
                        {doc.filename}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[10px] text-slate-500">
                        <span>{doc.num_chunks} chunks</span>
                        <span>·</span>
                        <span>{doc.num_pages}p</span>
                        <span>·</span>
                        <span>{formatRelative(doc.created_at)}</span>
                      </div>
                    </div>
                    <div className="shrink-0">
                      {doc.status === "ready" && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-700">
                          <CheckCircle2 className="h-3 w-3" />
                          ready
                        </span>
                      )}
                      {doc.status === "processing" && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-700">
                          <Loader2 className="h-3 w-3 animate-spin" />
                          indexing
                        </span>
                      )}
                      {doc.status === "failed" && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-rose-700">
                          <AlertCircle className="h-3 w-3" />
                          failed
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="mt-4 flex items-center gap-2 border-t border-emerald-100 pt-4">
            <button
              type="button"
              onClick={() => onEnter("documents", { kbId: activeKb?.id })}
              className="flex flex-1 items-center justify-center gap-2 rounded-full bg-amber-400 py-2.5 text-xs font-bold text-slate-900 shadow-[0_6px_16px_rgba(245,158,11,0.25)] transition hover:bg-amber-300 cursor-pointer"
            >
              <UploadCloud className="h-4 w-4" />
              Upload &amp; Manage
            </button>
          </div>
        </section>

        {/* PANEL 2: Functional Ask NEXUS Panel */}
        <section className="animate-fade-up anim-delay-2 flex flex-col rounded-[28px] bg-white/98 p-6 shadow-[0_24px_60px_rgba(20,54,40,0.2)] lg:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">Ask NEXUS</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {readyDocs.length > 0
                  ? `Querying ${readyDocs.length} ready document${readyDocs.length === 1 ? "" : "s"} (${activeKb?.chunk_count ?? 0} chunks)`
                  : "Upload documents to enable grounded Q&A"}
              </p>
            </div>

            {/* Compact Answer Mode Switch */}
            <div className="inline-flex rounded-full border border-emerald-200/80 bg-[#f6f8f4] p-0.5">
              <button
                type="button"
                onClick={() => setAnswerMode("local")}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                  answerMode === "local" ? "bg-white text-emerald-800 shadow-xs" : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <Cpu className="h-3 w-3 text-emerald-600" />
                Local AI
              </button>
              <button
                type="button"
                disabled={!status?.llm.enabled}
                onClick={() => setAnswerMode("llm")}
                title={status?.llm.enabled ? `Use ${status.llm.model}` : "Configure LLM_API_KEY in backend/.env"}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer disabled:opacity-40 ${
                  answerMode === "llm" && status?.llm.enabled
                    ? "bg-white text-emerald-800 shadow-xs"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <Sparkles className="h-3 w-3 text-amber-500" />
                LLM
              </button>
              <button
                type="button"
                onClick={() => setAnswerMode("retrieve")}
                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                  answerMode === "retrieve" ? "bg-white text-amber-800 shadow-xs" : "text-slate-500 hover:text-slate-800"
                }`}
              >
                Passages
              </button>
            </div>
          </div>

          {/* Live Answer / Suggested Questions Area */}
          <div className="mt-4 flex-1 overflow-y-auto pr-1" style={{ maxHeight: "400px" }}>
            {!liveQuestion && !asking ? (
              <div className="space-y-3">
                <div className="rounded-2xl border border-emerald-100 bg-gradient-to-br from-[#fef9e7] via-[#f4faf5] to-[#eef7f1] p-4">
                  <div className="text-xs font-semibold text-emerald-900">Try a question</div>
                  <div className="mt-2.5 space-y-2">
                    {SUGGESTED_QUESTIONS.map((q) => (
                      <button
                        key={q}
                        type="button"
                        disabled={readyDocs.length === 0}
                        onClick={() => handleAsk(q)}
                        className="flex w-full items-center justify-between gap-2 rounded-xl border border-emerald-200/70 bg-white px-3.5 py-2.5 text-left text-xs font-medium text-slate-700 transition hover:border-emerald-400 hover:text-emerald-900 disabled:opacity-45 cursor-pointer"
                      >
                        <span>{q}</span>
                        <ArrowRight className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      </button>
                    ))}
                  </div>
                </div>
                {readyDocs.length === 0 && (
                  <p className="text-center text-xs text-slate-500">
                    No ready documents in this knowledge base yet. Upload files on the left to ask questions.
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {/* User Question Bubble */}
                <div className="flex justify-end">
                  <div className="max-w-[88%] rounded-2xl rounded-tr-sm bg-[#1f7a5c] px-4 py-2.5 text-xs font-medium text-white">
                    {liveQuestion}
                  </div>
                </div>

                {/* Grounded Answer Card */}
                <div className="rounded-2xl border border-emerald-200/80 bg-[#fafbf8] p-4">
                  <div className="mb-2 flex items-center justify-between text-[11px]">
                    <div className="flex items-center gap-2">
                      {asking ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600" />
                          <span className="font-mono text-emerald-700">
                            {stage === "retrieve" ? "Retrieving & reranking..." : "Synthesizing answer..."}
                          </span>
                        </>
                      ) : (
                        <>
                          <span className="font-semibold text-slate-800">Grounded Answer</span>
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-800">
                            {finalMessage?.meta?.answer_mode === "llm" && finalMessage.meta.llm_used
                              ? "Cloud LLM"
                              : finalMessage?.meta?.answer_mode === "retrieve"
                              ? "Passages"
                              : "Local AI"}
                          </span>
                        </>
                      )}
                    </div>
                    {finalMessage?.meta?.timings?.total != null && (
                      <span className="inline-flex items-center gap-1 font-mono text-[10px] text-slate-500">
                        <Clock className="h-3 w-3" />
                        {formatMs(finalMessage.meta.timings.total)}
                      </span>
                    )}
                  </div>

                  {activeAnswer ? (
                    <div className="nexus-prose text-xs">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>{activeAnswer}</ReactMarkdown>
                    </div>
                  ) : (
                    <div className="space-y-2 py-2">
                      <div className="h-2.5 w-3/4 animate-pulse rounded-full bg-emerald-100" />
                      <div className="h-2.5 w-1/2 animate-pulse rounded-full bg-emerald-100" />
                    </div>
                  )}

                  {/* Real Source Citations with Page Numbers */}
                  {activeCitations.length > 0 && (
                    <div className="mt-3 border-t border-emerald-100 pt-3">
                      <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        <BookOpen className="h-3 w-3 text-emerald-600" />
                        Source Citations
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {activeCitations.map((c) => (
                          <a
                            key={c.chunk_id}
                            href={api.documentFileUrl(c.document_id)}
                            target="_blank"
                            rel="noreferrer"
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] transition ${
                              c.cited
                                ? "border-emerald-300 bg-emerald-50 font-semibold text-emerald-900 hover:bg-emerald-100"
                                : "border-slate-200 bg-white text-slate-600 hover:border-emerald-300"
                            }`}
                          >
                            <span className="font-mono font-bold text-emerald-700">[{c.index}]</span>
                            <span className="max-w-[140px] truncate">{c.filename}</span>
                            <span className="font-mono text-[10px] text-slate-400">p.{c.page_number}</span>
                            <ExternalLink className="h-2.5 w-2.5 text-slate-400" />
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {liveSessionId && !asking && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => onEnter("chat", { kbId: activeKb?.id, sessionId: liveSessionId })}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:text-emerald-900 hover:underline cursor-pointer"
                    >
                      Continue in full Chat
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Functional Question Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAsk();
            }}
            className="mt-4 flex items-center gap-2 rounded-full border border-emerald-200 bg-[#f6f8f4] px-3.5 py-1.5 focus-within:border-emerald-500 focus-within:bg-white focus-within:shadow-sm"
          >
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              disabled={readyDocs.length === 0 || asking}
              placeholder={
                readyDocs.length > 0 ? "Ask a question about your documents..." : "Upload a document first..."
              }
              className="flex-1 bg-transparent py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={!question.trim() || readyDocs.length === 0 || asking}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#1f7a5c] text-white shadow-sm hover:bg-[#176249] disabled:opacity-40 cursor-pointer"
              title="Ask NEXUS"
            >
              {asking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            </button>
          </form>
        </section>

        {/* PANEL 3: High-Contrast System Overview & Pipeline Visual */}
        <section className="animate-fade-up anim-delay-3 flex flex-col justify-between gap-4 rounded-[28px] border border-white/25 bg-[#12261e]/48 p-6 text-white shadow-[0_24px_60px_rgba(16,42,32,0.22)] backdrop-blur-md lg:col-span-3">
          <div className="space-y-5">
            <div>
              <h2 className="text-base font-bold text-white">System Overview</h2>
              <p className="mt-0.5 text-xs text-white/80">Live corpus telemetry &amp; retrieval stack</p>
            </div>

            {/* Real Metrics Grid */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl border border-white/18 bg-white/12 p-3.5">
                <div className="font-mono text-2xl font-bold text-white">
                  {stats ? stats.documents.toLocaleString() : "—"}
                </div>
                <div className="mt-0.5 text-[11px] font-medium text-white/80">Indexed Docs</div>
              </div>
              <div className="rounded-2xl border border-white/18 bg-white/12 p-3.5">
                <div className="font-mono text-2xl font-bold text-white">
                  {stats ? stats.chunks.toLocaleString() : "—"}
                </div>
                <div className="mt-0.5 text-[11px] font-medium text-white/80">Total Chunks</div>
              </div>
              <div className="rounded-2xl border border-white/18 bg-white/12 p-3.5">
                <div className="font-mono text-2xl font-bold text-amber-200">4</div>
                <div className="mt-0.5 text-[11px] font-medium text-white/80">Retrieval Modes</div>
              </div>
              <div className="rounded-2xl border border-white/18 bg-white/12 p-3.5">
                <div className="font-mono text-2xl font-bold text-emerald-200">
                  {stats ? stats.eval_runs.toLocaleString() : "—"}
                </div>
                <div className="mt-0.5 text-[11px] font-medium text-white/80">Eval Runs</div>
              </div>
            </div>

            {/* Compact Retrieval Pipeline Visual */}
            <div className="rounded-2xl border border-white/18 bg-[#0e1f18]/45 p-4">
              <div className="mb-3 font-mono text-[10px] font-semibold uppercase tracking-wider text-amber-200/90">
                Retrieval Pipeline
              </div>
              <div className="space-y-2">
                {PIPELINE_STEPS.map((step, i) => (
                  <div key={step.label} className="flex items-center gap-2.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/18 font-mono text-[10px] font-bold text-white">
                      {i + 1}
                    </span>
                    <div className="flex min-w-0 flex-1 items-baseline justify-between gap-2 rounded-xl bg-white/10 px-3 py-1.5">
                      <span className="text-xs font-semibold text-white">{step.label}</span>
                      <span className="truncate font-mono text-[10px] text-white/75">{step.sub}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Active Backend Config Summary */}
            {status && (
              <div className="space-y-1 rounded-2xl border border-white/15 bg-white/10 px-3.5 py-2.5 font-mono text-[10px] text-white/85">
                <div className="truncate">Store: {status.database}</div>
                <div className="truncate">Embed: {status.embedding.model} ({status.embedding.dim}d)</div>
                <div className="truncate">
                  Rerank: {status.reranker.enabled ? status.reranker.model : "disabled"}
                </div>
              </div>
            )}
          </div>

          {/* Direct Navigation Actions */}
          <div className="space-y-2 pt-2">
            <button
              type="button"
              onClick={() => onEnter("eval", { kbId: activeKb?.id })}
              className="flex w-full items-center justify-between rounded-full bg-white px-4 py-2.5 text-xs font-bold text-emerald-900 shadow-sm transition hover:bg-amber-50 cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <FlaskConical className="h-3.5 w-3.5 text-emerald-700" />
                Open Metrics &amp; Eval Lab
              </span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onEnter("overview", { kbId: activeKb?.id })}
              className="flex w-full items-center justify-between rounded-full border border-white/30 bg-white/12 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-white/22 cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <BarChart3 className="h-3.5 w-3.5" />
                Full System Overview
              </span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
