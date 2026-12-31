"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  ExternalLink,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Filter,
  FlaskConical,
  History,
  Loader2,
  Plus,
  Search,
  Send,
  Sparkles,
  Square,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import { api, formatMs, formatRelative, streamChat } from "@/lib/api";
import type {
  AnswerMode,
  ChatMessage,
  ChatSession,
  Citation,
  DocumentItem,
  KnowledgeBase,
  RetrievalMode,
  SystemStats,
  SystemStatus,
} from "@/lib/types";
import { CustomPopover, CustomSelect } from "./ui/Dropdown";

interface LandingPageProps {
  kbs: KnowledgeBase[];
  activeKbId: string | null;
  documents: DocumentItem[];
  docsLoading: boolean;
  stats: SystemStats | null;
  status: SystemStatus | null;
  onSelectKb: (kbId: string) => void;
  onOpenNewKb: () => void;
  onOpenWelcome: () => void;
  onEnter: (view: "documents" | "overview" | "eval" | "about", kbId?: string) => void;
  onError: (msg: string) => void;
}

const PIPELINE_STEPS = [
  { label: "Query", sub: "Natural language" },
  { label: "Hybrid Search", sub: "BGE + BM25" },
  { label: "RRF", sub: "Rank fusion" },
  { label: "Reranker", sub: "MiniLM-L-6" },
  { label: "Answer", sub: "Cited output" },
];

const RETRIEVAL_OPTIONS: { value: RetrievalMode; label: string; sublabel: string }[] = [
  { value: "hybrid_rerank", label: "Hybrid + Rerank", sublabel: "Vector + BM25 + Cross-Encoder" },
  { value: "hybrid", label: "Hybrid (RRF)", sublabel: "Vector + BM25 rank fusion" },
  { value: "semantic", label: "Semantic", sublabel: "Dense BGE vector search" },
  { value: "bm25", label: "BM25 Lexical", sublabel: "Exact keyword scoring" },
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
  onOpenNewKb,
  onOpenWelcome,
  onEnter,
  onError,
}: LandingPageProps) {
  const activeKb = kbs.find((k) => k.id === activeKbId) || kbs[0] || null;
  const readyDocs = useMemo(() => documents.filter((d) => d.status === "ready"), [documents]);

  // Knowledge base document search/filter & scope selection
  const [docSearch, setDocSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "ready" | "processing" | "failed">("all");
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [showDocPopover, setShowDocPopover] = useState(false);

  const filteredDocs = useMemo(() => {
    const q = docSearch.trim().toLowerCase();
    return documents.filter((d) => {
      if (statusFilter !== "all" && d.status !== statusFilter) return false;
      if (q && !d.filename.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [documents, docSearch, statusFilter]);

  // Full multi-turn Chat state right inside Home
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingSession, setLoadingSession] = useState(false);

  const [answerMode, setAnswerMode] = useState<AnswerMode>("local");
  const [retrievalMode, setRetrievalMode] = useState<RetrievalMode>("hybrid_rerank");
  const [topK, setTopK] = useState(6);
  const [question, setQuestion] = useState("");

  const [streaming, setStreaming] = useState(false);
  const [stage, setStage] = useState<string | null>(null);
  const [streamText, setStreamText] = useState("");
  const [streamSources, setStreamSources] = useState<Citation[]>([]);
  const [expandedCite, setExpandedCite] = useState<{ msgId: string; cite: Citation } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  const loadSessions = useCallback(async () => {
    if (!activeKb) return;
    try {
      const list = await api.listSessions(activeKb.id);
      setSessions(list);
    } catch {
      /* handled silently on initial load */
    }
  }, [activeKb]);

  useEffect(() => {
    setActiveSessionId(null);
    setMessages([]);
    setSelectedDocIds([]);
    setExpandedCite(null);
    setShowDocPopover(false);
    setShowHistory(false);
    if (activeKb) loadSessions();
  }, [activeKb?.id, loadSessions]);

  useEffect(() => {
    if (messages.length === 0 && !streaming) return;
    const el = chatScrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, streamText, streaming]);

  const toggleDocScope = (docId: string) => {
    setSelectedDocIds((prev) => (prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId]));
  };

  const startNewChat = () => {
    if (streaming) abortRef.current?.abort();
    setActiveSessionId(null);
    setMessages([]);
    setStreamText("");
    setStreamSources([]);
    setExpandedCite(null);
    setShowHistory(false);
  };

  const openSession = async (sessionId: string) => {
    setLoadingSession(true);
    setShowHistory(false);
    try {
      const detail = await api.getSession(sessionId);
      setActiveSessionId(detail.id);
      setMessages(detail.messages);
      setExpandedCite(null);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to load conversation");
    } finally {
      setLoadingSession(false);
    }
  };

  const handleDeleteSession = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await api.deleteSession(id);
      setSessions((prev) => prev.filter((s) => s.id !== id));
      if (activeSessionId === id) startNewChat();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to delete conversation");
    }
  };

  const handleAsk = async (qOverride?: string) => {
    const q = (qOverride ?? question).trim();
    if (!activeKb || !q || streaming || readyDocs.length === 0) return;

    setQuestion("");
    setShowDocPopover(false);
    setShowHistory(false);
    setStreaming(true);
    setStage("condense");
    setStreamText("");
    setStreamSources([]);

    const tempUser: ChatMessage = {
      id: `temp-u-${Date.now()}`,
      role: "user",
      content: q,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, tempUser]);

    const ac = new AbortController();
    abortRef.current = ac;

    try {
      await streamChat(
        {
          kb_id: activeKb.id,
          question: q,
          session_id: activeSessionId,
          mode: retrievalMode,
          top_k: topK,
          document_ids: selectedDocIds.length ? selectedDocIds : null,
          answer_mode: answerMode === "llm" && !status?.llm.enabled ? "local" : answerMode,
        },
        {
          onSession: ({ session_id, title }) => {
            setActiveSessionId(session_id);
            setSessions((prev) => {
              if (prev.some((s) => s.id === session_id)) return prev;
              const now = new Date().toISOString();
              return [{ id: session_id, kb_id: activeKb.id, title, created_at: now, updated_at: now }, ...prev];
            });
          },
          onStep: (node) => setStage(node),
          onSources: ({ sources }) => {
            setStreamSources(sources.map((s, i) => ({ ...s, index: i + 1, cited: false })));
            setStage("generate");
          },
          onToken: (text) => setStreamText((prev) => prev + text),
          onDone: (msg) => {
            setMessages((prev) => [...prev, msg]);
            setStreamText("");
            setStreamSources([]);
            setStage(null);
            loadSessions();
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
      setStreaming(false);
      setStage(null);
      abortRef.current = null;
    }
  };

  return (
    <div className="nexus-hero-bg relative flex min-h-screen w-full flex-col overflow-x-hidden px-3 py-3 pb-16 sm:px-5 sm:py-4 lg:px-8 lg:py-5">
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

      {/* Top Navigation Bar: Workspace KB (Left) | Separate Advanced Views (Right) */}
      <header className="relative z-30 mb-3 flex shrink-0 flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-white/30 bg-[#12261e]/42 px-3 py-2.5 backdrop-blur-md lg:mb-4 lg:rounded-full lg:px-4 lg:py-2">
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={onOpenWelcome}
            className="flex items-center gap-2 pl-1 text-left transition hover:opacity-85 cursor-pointer sm:pl-2"
            title="Back to welcome screen"
          >
            <span className="font-display text-base font-extrabold tracking-tight text-white sm:text-lg">NEXUS</span>
            <span className="hidden text-xs font-medium text-white/75 sm:inline">Document Intelligence</span>
          </button>
          <div className="hidden h-4 w-px bg-white/25 sm:block" />
          <CustomSelect
            value={activeKb?.id || ""}
            placeholder="Select Knowledge Base"
            icon={<Database className="h-3.5 w-3.5 text-emerald-600" />}
            widthClass="w-64 sm:w-72"
            options={kbs.map((k) => ({
              value: k.id,
              label: k.name,
              sublabel: `${k.document_count} docs · ${k.chunk_count} chunks`,
            }))}
            onChange={(id) => onSelectKb(String(id))}
            footerAction={{
              label: "New Knowledge Base",
              icon: <Plus className="h-3.5 w-3.5" />,
              onClick: onOpenNewKb,
            }}
          />
        </div>

        <nav className="flex flex-wrap items-center gap-1.5" aria-label="Advanced Views">
          <button
            type="button"
            onClick={() => onEnter("documents", activeKb?.id)}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/30 bg-white/15 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-white/25 cursor-pointer"
          >
            <FileText className="h-3.5 w-3.5" />
            Documents
          </button>
          <button
            type="button"
            onClick={() => onEnter("eval", activeKb?.id)}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/30 bg-white/15 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-white/25 cursor-pointer"
          >
            <FlaskConical className="h-3.5 w-3.5" />
            Metrics &amp; Eval
          </button>
          <button
            type="button"
            onClick={() => onEnter("overview", activeKb?.id)}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/30 bg-white/15 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-white/25 cursor-pointer"
          >
            <BarChart3 className="h-3.5 w-3.5" />
            Overview
          </button>
        </nav>
      </header>

      {/* Main 3-Column Full-Viewport Enterprise Dashboard */}
      <div className="relative z-10 grid min-h-0 flex-1 grid-cols-1 gap-4 lg:h-[calc(100vh-116px)] lg:grid-cols-12">
        {/* PANEL 1: Knowledge Base & Interactive Document Scope */}
        <section className="animate-fade-up anim-delay-1 order-2 flex min-h-0 flex-col rounded-[24px] bg-white/98 p-4 shadow-[0_24px_60px_rgba(20,54,40,0.18)] sm:rounded-[28px] sm:p-5 lg:order-1 lg:col-span-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900">Knowledge Base</h2>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {selectedDocIds.length > 0 ? (
                  <span className="font-semibold text-emerald-700">
                    Scoping {selectedDocIds.length} of {readyDocs.length} docs
                  </span>
                ) : (
                  <span>Click any file to filter search</span>
                )}
              </p>
            </div>
            {selectedDocIds.length > 0 ? (
              <button
                type="button"
                onClick={() => setSelectedDocIds([])}
                className="shrink-0 rounded-full bg-emerald-100 px-2.5 py-1 text-[10px] font-bold text-emerald-800 hover:bg-emerald-200 cursor-pointer"
              >
                All docs
              </button>
            ) : (
              <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-1 font-mono text-[11px] font-semibold text-emerald-700">
                {documents.length} files
              </span>
            )}
          </div>

          <div className="mt-3.5 space-y-2">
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

            <div className="flex flex-wrap items-center gap-1">
              {(["all", "ready", "processing", "failed"] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-full px-2.5 py-1 text-[10px] font-semibold capitalize transition cursor-pointer ${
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

          {/* Document List (Clickable to select scope) */}
          <div className="mt-3.5 max-h-[320px] min-h-0 flex-1 space-y-2 overflow-y-auto pr-1 lg:max-h-none">
            {docsLoading ? (
              <div className="flex items-center justify-center py-12 text-xs text-slate-400">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-emerald-600" />
                Loading documents...
              </div>
            ) : filteredDocs.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-emerald-200 bg-[#f8faf7] px-4 py-10 text-center">
                <FileText className="h-6 w-6 text-emerald-300" />
                <p className="mt-2 text-xs font-semibold text-slate-700">
                  {documents.length === 0 ? "No documents indexed yet" : "No matching documents"}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  {documents.length === 0
                    ? "Upload PDF, DOCX, Markdown, or HTML files to start querying."
                    : "Clear your filter to view all files."}
                </p>
              </div>
            ) : (
              filteredDocs.map((doc) => {
                const { Icon, color } = getFileIcon(doc.filename);
                const isSelected = selectedDocIds.includes(doc.id);
                const selectable = doc.status === "ready";
                return (
                  <div
                    key={doc.id}
                    onClick={() => selectable && toggleDocScope(doc.id)}
                    className={`group flex items-center gap-2.5 rounded-2xl border p-2.5 transition ${
                      selectable ? "cursor-pointer" : "opacity-75"
                    } ${
                      isSelected
                        ? "border-emerald-400 bg-emerald-50/80 shadow-xs"
                        : "border-emerald-100/90 bg-[#fafbf8] hover:border-emerald-300 hover:bg-emerald-50/40"
                    }`}
                  >
                    <div
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition ${
                        isSelected ? "bg-emerald-700 text-white" : color
                      }`}
                    >
                      {isSelected ? <Check className="h-4 w-4 stroke-[2.5]" /> : <Icon className="h-4 w-4" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-semibold text-slate-800" title={doc.filename}>
                        {doc.filename}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 font-mono text-[10px] text-slate-500">
                        <span>{doc.num_chunks} chunks</span>
                        <span>·</span>
                        <span>{doc.num_pages}p</span>
                        <span>·</span>
                        <span>{formatRelative(doc.created_at)}</span>
                      </div>
                    </div>
                    <div className="shrink-0">
                      {doc.status === "ready" && (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-label="ready" />
                      )}
                      {doc.status === "processing" && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-600" aria-label="indexing" />
                      )}
                      {doc.status === "failed" && (
                        <AlertCircle className="h-3.5 w-3.5 text-rose-600" aria-label="failed" />
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="mt-3.5 border-t border-emerald-100 pt-3.5">
            <button
              type="button"
              onClick={() => onEnter("documents", activeKb?.id)}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-amber-400 py-2.5 text-xs font-bold text-slate-900 shadow-[0_6px_16px_rgba(245,158,11,0.25)] transition hover:bg-amber-300 cursor-pointer"
            >
              <UploadCloud className="h-4 w-4" />
              Upload &amp; Manage Docs
            </button>
          </div>
        </section>

        {/* PANEL 2: Full-Featured Ask NEXUS Chat (Right on Home!) */}
        <section className="animate-fade-up anim-delay-2 order-1 flex min-h-[480px] flex-col rounded-[24px] bg-white/98 p-4 shadow-[0_24px_60px_rgba(20,54,40,0.2)] sm:rounded-[28px] sm:p-5 lg:order-2 lg:col-span-6 lg:min-h-0">
          {/* Chat Header + Complete Controls Bar */}
          <div className="relative z-20 space-y-2.5 border-b border-emerald-100 pb-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-slate-900">Ask NEXUS</h2>
                <CustomPopover
                  open={showHistory}
                  onClose={() => setShowHistory(false)}
                  title="Conversations"
                  align="left"
                  widthClass="w-72"
                  trigger={
                    <button
                      type="button"
                      onClick={() => setShowHistory((v) => !v)}
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                        showHistory
                          ? "border-emerald-400 bg-emerald-50 text-emerald-800"
                          : "border-slate-200 bg-[#f6f8f4] text-slate-600 hover:border-emerald-300"
                      }`}
                    >
                      <History className="h-3 w-3" />
                      History
                      {sessions.length > 0 && (
                        <span className="font-mono text-[10px] text-emerald-700">({sessions.length})</span>
                      )}
                    </button>
                  }
                >
                  <div className="max-h-64 space-y-1 overflow-y-auto">
                    {sessions.length === 0 ? (
                      <div className="py-6 text-center text-xs text-slate-400">No saved conversations yet.</div>
                    ) : (
                      sessions.map((s) => (
                        <div
                          key={s.id}
                          onClick={() => openSession(s.id)}
                          className={`group flex cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs transition ${
                            s.id === activeSessionId
                              ? "bg-emerald-50 font-semibold text-emerald-900"
                              : "text-slate-700 hover:bg-slate-50"
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="truncate">{s.title}</div>
                            <div className="text-[10px] text-slate-400">{formatRelative(s.updated_at)}</div>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => handleDeleteSession(s.id, e)}
                            className="rounded-full p-1 text-slate-400 opacity-0 hover:bg-rose-100 hover:text-rose-600 group-hover:opacity-100 cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </CustomPopover>

                <button
                  type="button"
                  onClick={startNewChat}
                  className="inline-flex items-center gap-1 rounded-full bg-[#1f7a5c] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#176249] cursor-pointer"
                >
                  <Plus className="h-3 w-3" />
                  New
                </button>
              </div>

              {/* Answer Mode Switch */}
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
                  Cloud LLM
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

            {/* Row 2: Retrieval Mode + Top-K + Document Scope Filter right on Home */}
            <div className="flex flex-wrap items-center gap-2">
              <CustomSelect
                value={retrievalMode}
                prefix="Mode"
                widthClass="w-56"
                options={RETRIEVAL_OPTIONS}
                onChange={(val) => setRetrievalMode(val as RetrievalMode)}
              />

              <CustomSelect
                value={topK}
                prefix="Top-K"
                widthClass="w-36"
                options={[3, 5, 6, 8, 10, 15].map((k) => ({ value: k, label: `${k} chunks` }))}
                onChange={(val) => setTopK(Number(val))}
              />

              <CustomPopover
                open={showDocPopover}
                onClose={() => setShowDocPopover(false)}
                title="Documents to Search"
                align="left"
                widthClass="w-80"
                trigger={
                  <button
                    type="button"
                    onClick={() => setShowDocPopover((v) => !v)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                      showDocPopover || selectedDocIds.length > 0
                        ? "border-emerald-400 bg-emerald-50 text-emerald-800"
                        : "border-emerald-200/80 bg-white text-slate-700 hover:border-emerald-300"
                    }`}
                  >
                    <Filter className="h-3.5 w-3.5 text-emerald-600" />
                    <span>
                      {selectedDocIds.length > 0
                        ? `${selectedDocIds.length} doc${selectedDocIds.length === 1 ? "" : "s"}`
                        : `All docs (${readyDocs.length})`}
                    </span>
                  </button>
                }
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-500">
                      {selectedDocIds.length === 0
                        ? `Using all ${readyDocs.length} ready documents`
                        : `${selectedDocIds.length} of ${readyDocs.length} selected`}
                    </span>
                    {selectedDocIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedDocIds([])}
                        className="font-semibold text-emerald-700 hover:underline cursor-pointer"
                      >
                        Reset to all
                      </button>
                    )}
                  </div>
                  <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                    {readyDocs.map((d) => {
                      const checked = selectedDocIds.includes(d.id);
                      return (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => toggleDocScope(d.id)}
                          className={`flex w-full items-center gap-2.5 rounded-xl border px-3 py-2 text-left text-xs transition cursor-pointer ${
                            checked
                              ? "border-emerald-400 bg-emerald-50 text-slate-900"
                              : "border-slate-200/80 bg-[#f6f8f4] text-slate-700 hover:border-emerald-200"
                          }`}
                        >
                          <span
                            className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                              checked ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-300 bg-white"
                            }`}
                          >
                            {checked && <Check className="h-3 w-3 stroke-[3]" />}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="truncate font-medium">{d.filename}</div>
                            <div className="font-mono text-[10px] text-slate-400">
                              {d.num_chunks} chunks · {d.num_pages}p
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex justify-end border-t border-emerald-100 pt-2">
                    <button
                      type="button"
                      onClick={() => setShowDocPopover(false)}
                      className="rounded-full bg-[#1f7a5c] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#176249] cursor-pointer"
                    >
                      Done
                    </button>
                  </div>
                </div>
              </CustomPopover>
            </div>
          </div>

          {/* Multi-turn Conversation Stream */}
          <div ref={chatScrollRef} className="mt-3.5 min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
            {loadingSession ? (
              <div className="flex items-center justify-center py-16 text-xs text-slate-400">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-emerald-600" />
                Loading conversation...
              </div>
            ) : messages.length === 0 && !streaming ? (
              <div className="space-y-3 py-4">
                <div className="rounded-2xl border border-emerald-100 bg-gradient-to-br from-[#fef9e7] via-[#f4faf5] to-[#eef7f1] p-5">
                  <div className="text-xs font-bold text-emerald-900">Suggested questions</div>
                  <div className="mt-3 space-y-2">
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
                    Upload at least one document in the left panel to begin asking questions.
                  </p>
                )}
              </div>
            ) : (
              <>
                {messages.map((m) => {
                  const isAssistant = m.role === "assistant";
                  return (
                    <div key={m.id} className={`flex ${isAssistant ? "justify-start" : "justify-end"}`}>
                      {isAssistant ? (
                        <div className="w-full rounded-2xl border border-emerald-200/80 bg-[#fafbf8] p-4">
                          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                            <div className="flex items-center gap-1.5">
                              <span className="font-semibold text-slate-800">Answer</span>
                              <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-800">
                                {m.meta?.answer_mode === "llm" && m.meta.llm_used
                                  ? "Cloud LLM"
                                  : m.meta?.answer_mode === "retrieve"
                                  ? "Passages"
                                  : "Local AI"}
                              </span>
                              {m.meta?.mode && (
                                <span className="rounded-full bg-white px-2 py-0.5 font-mono text-[10px] text-slate-500">
                                  {m.meta.mode}
                                </span>
                              )}
                            </div>
                            {m.meta?.timings?.total != null && (
                              <span className="inline-flex items-center gap-1 font-mono text-[10px] text-slate-400">
                                <Clock className="h-3 w-3" />
                                {formatMs(m.meta.timings.total)}
                              </span>
                            )}
                          </div>

                          <div className="nexus-prose text-[13px]">
                            <ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown>
                          </div>

                          {m.citations && m.citations.length > 0 && (
                            <div className="mt-3 border-t border-emerald-100 pt-3">
                              <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                <BookOpen className="h-3 w-3 text-emerald-600" />
                                Sources (click to inspect passage)
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {m.citations.map((c) => {
                                  const isOpen =
                                    expandedCite?.msgId === m.id && expandedCite.cite.chunk_id === c.chunk_id;
                                  return (
                                    <button
                                      key={c.chunk_id}
                                      type="button"
                                      onClick={() => setExpandedCite(isOpen ? null : { msgId: m.id, cite: c })}
                                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] transition cursor-pointer ${
                                        isOpen
                                          ? "border-emerald-600 bg-emerald-700 text-white"
                                          : c.cited
                                          ? "border-emerald-300 bg-emerald-50 font-semibold text-emerald-900 hover:bg-emerald-100"
                                          : "border-slate-200 bg-white text-slate-600 hover:border-emerald-300"
                                      }`}
                                    >
                                      <span className="font-mono font-bold">[{c.index}]</span>
                                      <span className="max-w-[150px] truncate">{c.filename}</span>
                                      <span className="font-mono text-[10px] opacity-75">p.{c.page_number}</span>
                                    </button>
                                  );
                                })}
                              </div>

                              {/* Inline Source Passage Inspector */}
                              {expandedCite?.msgId === m.id && (
                                <div className="animate-pop mt-2.5 rounded-xl border border-emerald-200 bg-white p-3.5 text-xs">
                                  <div className="flex items-start justify-between gap-2">
                                    <div>
                                      <span className="font-semibold text-slate-900">
                                        [{expandedCite.cite.index}] {expandedCite.cite.filename}
                                      </span>
                                      <span className="ml-2 font-mono text-[10px] text-slate-400">
                                        Page {expandedCite.cite.page_number} · Chunk #{expandedCite.cite.chunk_index}
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-1">
                                      <a
                                        href={api.documentFileUrl(expandedCite.cite.document_id)}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="rounded-full p-1 text-slate-400 hover:bg-emerald-50 hover:text-emerald-700"
                                        title="Open original file"
                                      >
                                        <ExternalLink className="h-3.5 w-3.5" />
                                      </a>
                                      <button
                                        type="button"
                                        onClick={() => setExpandedCite(null)}
                                        className="rounded-full p-1 text-slate-400 hover:bg-slate-100 cursor-pointer"
                                      >
                                        <X className="h-3.5 w-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                  <div className="mt-2 flex flex-wrap gap-1.5 font-mono text-[10px]">
                                    {expandedCite.cite.scores.rerank != null && (
                                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700">
                                        rerank {expandedCite.cite.scores.rerank.toFixed(3)}
                                      </span>
                                    )}
                                    {expandedCite.cite.scores.rrf != null && (
                                      <span className="rounded-full bg-teal-50 px-2 py-0.5 text-teal-700">
                                        rrf {expandedCite.cite.scores.rrf.toFixed(4)}
                                      </span>
                                    )}
                                    {expandedCite.cite.scores.semantic != null && (
                                      <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-indigo-700">
                                        sem {expandedCite.cite.scores.semantic.toFixed(3)}
                                      </span>
                                    )}
                                    {expandedCite.cite.scores.bm25 != null && (
                                      <span className="rounded-full bg-amber-50 px-2 py-0.5 text-amber-700">
                                        bm25 {expandedCite.cite.scores.bm25.toFixed(2)}
                                      </span>
                                    )}
                                  </div>
                                  <p className="mt-2 whitespace-pre-wrap leading-relaxed text-slate-600">
                                    {expandedCite.cite.content}
                                  </p>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-[#1f7a5c] px-4 py-2.5 text-xs font-medium text-white shadow-xs">
                          {m.content}
                        </div>
                      )}
                    </div>
                  );
                })}

                {streaming && (
                  <div className="rounded-2xl border border-emerald-300 bg-[#fafbf8] p-4">
                    <div className="mb-2 flex items-center justify-between text-[11px]">
                      <div className="flex items-center gap-2">
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600" />
                        <span className="font-mono text-emerald-700">
                          {stage === "condense" && "Preparing query..."}
                          {stage === "retrieve" && "Retrieving & reranking chunks..."}
                          {stage === "generate" && "Synthesizing grounded answer..."}
                          {!stage && "Processing..."}
                        </span>
                      </div>
                      {streamSources.length > 0 && (
                        <span className="font-mono text-[10px] text-slate-400">
                          {streamSources.length} passages found
                        </span>
                      )}
                    </div>
                    {streamText ? (
                      <div className="nexus-prose text-[13px]">
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>{streamText}</ReactMarkdown>
                      </div>
                    ) : (
                      <div className="space-y-2 py-2">
                        <div className="h-2.5 w-3/4 animate-pulse rounded-full bg-emerald-100" />
                        <div className="h-2.5 w-1/2 animate-pulse rounded-full bg-emerald-100" />
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Question Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAsk();
            }}
            className="mt-3.5 flex items-center gap-2 rounded-full border border-emerald-200 bg-[#f6f8f4] px-4 py-1.5 focus-within:border-emerald-500 focus-within:bg-white focus-within:shadow-sm"
          >
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              disabled={readyDocs.length === 0 || streaming}
              placeholder={
                readyDocs.length > 0
                  ? `Ask across ${selectedDocIds.length || readyDocs.length} doc${
                      (selectedDocIds.length || readyDocs.length) === 1 ? "" : "s"
                    } (Top-${topK})...`
                  : "Upload a document first..."
              }
              className="flex-1 bg-transparent py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none disabled:opacity-50"
            />
            {streaming ? (
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-rose-100 text-rose-600 hover:bg-rose-200 cursor-pointer"
                title="Stop generating"
              >
                <Square className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!question.trim() || readyDocs.length === 0}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#1f7a5c] text-white shadow-sm hover:bg-[#176249] disabled:opacity-40 cursor-pointer"
                title="Send question"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            )}
          </form>
        </section>

        {/* PANEL 3: High-Contrast System Overview & Pipeline Visual */}
        <section className="animate-fade-up anim-delay-3 order-3 flex min-h-0 flex-col justify-between gap-4 overflow-y-auto rounded-[24px] border border-white/25 bg-[#12261e]/48 p-4 text-white shadow-[0_24px_60px_rgba(16,42,32,0.22)] backdrop-blur-md sm:rounded-[28px] sm:p-5 lg:col-span-3">
          <div className="space-y-4">
            <div>
              <h2 className="text-base font-bold text-white">System Overview</h2>
              <p className="mt-0.5 text-xs text-white/80">Live corpus telemetry &amp; pipeline</p>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl border border-white/18 bg-white/12 p-3">
                <div className="font-mono text-2xl font-bold text-white">
                  {stats ? stats.documents.toLocaleString() : "—"}
                </div>
                <div className="mt-0.5 text-[11px] font-medium text-white/80">Indexed Docs</div>
              </div>
              <div className="rounded-2xl border border-white/18 bg-white/12 p-3">
                <div className="font-mono text-2xl font-bold text-white">
                  {stats ? stats.chunks.toLocaleString() : "—"}
                </div>
                <div className="mt-0.5 text-[11px] font-medium text-white/80">Total Chunks</div>
              </div>
              <div className="rounded-2xl border border-white/18 bg-white/12 p-3">
                <div className="font-mono text-2xl font-bold text-amber-200">4</div>
                <div className="mt-0.5 text-[11px] font-medium text-white/80">Retrieval Modes</div>
              </div>
              <div className="rounded-2xl border border-white/18 bg-white/12 p-3">
                <div className="font-mono text-2xl font-bold text-emerald-200">
                  {stats ? stats.eval_runs.toLocaleString() : "—"}
                </div>
                <div className="mt-0.5 text-[11px] font-medium text-white/80">Eval Runs</div>
              </div>
            </div>

            {/* Compact Pipeline Visual */}
            <div className="rounded-2xl border border-white/18 bg-[#0e1f18]/45 p-3.5">
              <div className="mb-2.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-amber-200/90">
                Retrieval Pipeline
              </div>
              <div className="space-y-1.5">
                {PIPELINE_STEPS.map((step, i) => (
                  <div key={step.label} className="flex items-center gap-2">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/18 font-mono text-[10px] font-bold text-white">
                      {i + 1}
                    </span>
                    <div className="flex min-w-0 flex-1 items-baseline justify-between gap-2 rounded-xl bg-white/10 px-2.5 py-1.5">
                      <span className="text-xs font-semibold text-white">{step.label}</span>
                      <span className="truncate font-mono text-[10px] text-white/75">{step.sub}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {status && (
              <div className="space-y-1 rounded-2xl border border-white/15 bg-white/10 px-3 py-2 font-mono text-[10px] text-white/85">
                <div className="truncate">Store: {status.database}</div>
                <div className="truncate">Embed: {status.embedding.model} ({status.embedding.dim}d)</div>
                <div className="truncate">
                  Rerank: {status.reranker.enabled ? status.reranker.model : "disabled"}
                </div>
              </div>
            )}
          </div>

          <div className="space-y-2 pt-1">
            <button
              type="button"
              onClick={() => onEnter("eval", activeKb?.id)}
              className="flex w-full items-center justify-between rounded-full bg-white px-4 py-2.5 text-xs font-bold text-emerald-900 shadow-sm transition hover:bg-amber-50 cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <FlaskConical className="h-3.5 w-3.5 text-emerald-700" />
                Metrics &amp; Eval Lab
              </span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onEnter("overview", activeKb?.id)}
              className="flex w-full items-center justify-between rounded-full border border-white/30 bg-white/12 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-white/22 cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <BarChart3 className="h-3.5 w-3.5" />
                System Overview
              </span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </section>
      </div>

      {/* Bottom Scroll-Down Transition: Move to Learning About the Project */}
      <div className="relative z-10 mt-6 flex flex-col items-center justify-between gap-4 rounded-[26px] border border-white/25 bg-[#12261e]/48 px-6 py-5 text-white shadow-[0_16px_40px_rgba(16,42,32,0.18)] backdrop-blur-md sm:flex-row">
        <div>
          <h3 className="font-display text-base font-bold text-white">Want to understand how NEXUS works?</h3>
          <p className="mt-0.5 text-xs text-white/80">
            Learn what Hybrid + Rerank, RRF, Semantic, BM25, Local AI, and Cloud LLM do — plus a complete guide on how
            to operate every feature.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onEnter("about", activeKb?.id)}
          className="inline-flex shrink-0 items-center gap-2 rounded-full bg-amber-400 px-6 py-3 text-sm font-bold text-slate-900 shadow-[0_10px_24px_rgba(245,158,11,0.3)] transition hover:bg-amber-300 cursor-pointer"
        >
          <BookOpen className="h-4 w-4" />
          Move to Learning About the Project
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
