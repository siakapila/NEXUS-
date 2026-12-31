"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  BookOpen,
  Check,
  Clock,
  Cpu,
  ExternalLink,
  FileText,
  Filter,
  History,
  Loader2,
  MessageSquare,
  Plus,
  Send,
  Sparkles,
  Square,
  Trash2,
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
  SystemStatus,
} from "@/lib/types";
import { CustomPopover, CustomSelect } from "./ui/Dropdown";

interface ChatViewProps {
  kb: KnowledgeBase | null;
  documents: DocumentItem[];
  status: SystemStatus | null;
  initialSessionId?: string | null;
  onError: (msg: string) => void;
  onGoToDocs: () => void;
}

const MODE_LABELS: { value: RetrievalMode; label: string; short: string }[] = [
  { value: "hybrid_rerank", label: "Hybrid + Rerank", short: "Hybrid+Rerank" },
  { value: "hybrid", label: "Hybrid (RRF)", short: "Hybrid" },
  { value: "semantic", label: "Semantic Vector", short: "Semantic" },
  { value: "bm25", label: "BM25 Lexical", short: "BM25" },
];

const SUGGESTED_QUESTIONS = [
  "Summarize the key findings and highlights across these documents.",
  "What are the main policies, rules, or requirements mentioned?",
  "List any specific numbers, dates, or limits in these documents.",
];

export function ChatView({ kb, documents, status, initialSessionId, onError, onGoToDocs }: ChatViewProps) {
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingSession, setLoadingSession] = useState(false);

  const [showHistory, setShowHistory] = useState(true);
  const [showEvidence, setShowEvidence] = useState(true);

  const [answerMode, setAnswerMode] = useState<AnswerMode>("local");
  const [mode, setMode] = useState<RetrievalMode>("hybrid_rerank");
  const [topK, setTopK] = useState(6);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [showDocFilter, setShowDocFilter] = useState(false);
  const [input, setInput] = useState("");

  const [streaming, setStreaming] = useState(false);
  const [stage, setStage] = useState<string | null>(null);
  const [streamText, setStreamText] = useState("");
  const [streamSources, setStreamSources] = useState<Citation[]>([]);
  const [streamQuery, setStreamQuery] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(null);
  const [highlightedCitation, setHighlightedCitation] = useState<number | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const readyDocs = documents.filter((d) => d.status === "ready");

  const loadSessions = useCallback(async () => {
    if (!kb) return;
    try {
      const list = await api.listSessions(kb.id);
      setSessions(list);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to load sessions");
    }
  }, [kb, onError]);

  useEffect(() => {
    setActiveSessionId(null);
    setMessages([]);
    setSelectedMessageId(null);
    setSelectedDocIds([]);
    setShowDocFilter(false);
    if (kb) loadSessions();
  }, [kb, loadSessions]);

  useEffect(() => {
    if (initialSessionId && kb) {
      openSession(initialSessionId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialSessionId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streamText]);

  const openSession = async (sessionId: string) => {
    setLoadingSession(true);
    try {
      const detail = await api.getSession(sessionId);
      setActiveSessionId(detail.id);
      setMessages(detail.messages);
      const lastAssistant = [...detail.messages].reverse().find((m) => m.role === "assistant");
      setSelectedMessageId(lastAssistant?.id || null);
      setHighlightedCitation(null);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to load conversation");
    } finally {
      setLoadingSession(false);
    }
  };

  const startNewChat = () => {
    if (streaming) abortRef.current?.abort();
    setActiveSessionId(null);
    setMessages([]);
    setSelectedMessageId(null);
    setHighlightedCitation(null);
    setStreamSources([]);
    setStreamText("");
  };

  const handleDeleteSession = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await api.deleteSession(id);
      setSessions((prev) => prev.filter((s) => s.id !== id));
      if (activeSessionId === id) startNewChat();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to delete session");
    }
  };

  const handleSend = async (questionOverride?: string) => {
    const q = (questionOverride ?? input).trim();
    if (!kb || !q || streaming) return;
    setInput("");
    setShowDocFilter(false);
    setStreaming(true);
    setStage("condense");
    setStreamText("");
    setStreamSources([]);
    setStreamQuery(null);
    setHighlightedCitation(null);

    const tempUserMsg: ChatMessage = {
      id: `temp-u-${Date.now()}`,
      role: "user",
      content: q,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, tempUserMsg]);

    const ac = new AbortController();
    abortRef.current = ac;

    try {
      await streamChat(
        {
          kb_id: kb.id,
          question: q,
          session_id: activeSessionId,
          mode,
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
              return [{ id: session_id, kb_id: kb.id, title, created_at: now, updated_at: now }, ...prev];
            });
          },
          onStep: (node) => setStage(node),
          onSources: ({ search_query, sources }) => {
            setStreamQuery(search_query);
            setStreamSources(sources.map((s, i) => ({ ...s, index: i + 1, cited: false })));
            setStage("generate");
          },
          onToken: (text) => {
            setStreamText((prev) => prev + text);
          },
          onDone: (msg) => {
            setMessages((prev) => [...prev, msg]);
            setSelectedMessageId(msg.id);
            setStreamText("");
            setStreamSources([]);
            setStage(null);
            loadSessions();
          },
          onError: (detail) => {
            onError(detail);
          },
        },
        ac.signal
      );
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        onError(err instanceof Error ? err.message : "Failed to stream answer");
      }
    } finally {
      setStreaming(false);
      setStage(null);
      abortRef.current = null;
    }
  };

  const activeMessage = messages.find((m) => m.id === selectedMessageId && m.role === "assistant");
  const inspectorCitations: Citation[] = streaming ? streamSources : activeMessage?.citations || [];
  const inspectorSearchQuery = streaming ? streamQuery : activeMessage?.meta?.search_query;

  const toggleDocFilter = (docId: string) => {
    setSelectedDocIds((prev) => (prev.includes(docId) ? prev.filter((x) => x !== docId) : [...prev, docId]));
  };

  if (!kb) {
    return (
      <div className="flex h-full items-center justify-center p-8 text-sm text-slate-500">
        Select or create a knowledge base in the top bar to start asking questions.
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Clean Light Control Bar */}
      <div className="relative z-20 flex flex-wrap items-center justify-between gap-2 border-b border-emerald-100 bg-white/85 px-4 py-2.5 backdrop-blur-md">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
              showHistory
                ? "border-emerald-300 bg-emerald-50 text-emerald-700"
                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            <History className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">History</span>
          </button>

          <button
            type="button"
            onClick={startNewChat}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#1f7a5c] px-3.5 py-1.5 text-xs font-semibold text-white shadow-[0_4px_14px_rgba(31,122,92,0.3)] transition hover:bg-[#176249] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            New Chat
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* 3-Mode Answer Engine */}
          <div className="inline-flex rounded-full border border-emerald-200/80 bg-[#f6f8f4] p-0.5">
            <button
              type="button"
              onClick={() => setAnswerMode("local")}
              title="Local Cross-Encoder + MMR summarizer (zero API calls, zero hallucinations)"
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                answerMode === "local" ? "bg-white text-emerald-700 shadow-xs" : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <Cpu className="h-3 w-3 text-emerald-500" />
              Local AI
            </button>
            <button
              type="button"
              disabled={!status?.llm.enabled}
              onClick={() => setAnswerMode("llm")}
              title={
                status?.llm.enabled
                  ? `Generative answer via ${status.llm.model}`
                  : "Add LLM_API_KEY in backend/.env to enable Cloud LLM"
              }
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 ${
                answerMode === "llm" && status?.llm.enabled
                  ? "bg-white text-emerald-700 shadow-xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <Sparkles className="h-3 w-3 text-emerald-500" />
              Cloud LLM
            </button>
            <button
              type="button"
              onClick={() => setAnswerMode("retrieve")}
              title="Show raw matching document passages verbatim"
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                answerMode === "retrieve" ? "bg-white text-amber-700 shadow-xs" : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <FileText className="h-3 w-3 text-amber-500" />
              Passages
            </button>
          </div>

          {/* Retrieval Mode */}
          <div className="inline-flex rounded-full border border-slate-200/90 bg-[#f6f8f4] p-0.5">
            {MODE_LABELS.map((m) => (
              <button
                key={m.value}
                type="button"
                onClick={() => setMode(m.value)}
                className={`rounded-full px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                  mode === m.value ? "bg-white text-slate-900 font-semibold shadow-xs" : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {m.short}
              </button>
            ))}
          </div>

          <CustomSelect
            value={topK}
            prefix="Top-K"
            widthClass="w-36"
            options={[3, 5, 6, 8, 10, 15].map((k) => ({ value: k, label: `${k} chunks` }))}
            onChange={(val) => setTopK(Number(val))}
          />

          <CustomPopover
            open={showDocFilter}
            onClose={() => setShowDocFilter(false)}
            title="Filter Documents"
            align="left"
            widthClass="w-80 sm:w-96"
            trigger={
              <button
                type="button"
                onClick={() => setShowDocFilter((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                  showDocFilter || selectedDocIds.length > 0
                    ? "border-emerald-400 bg-emerald-50 text-emerald-800"
                    : "border-emerald-200/80 bg-white text-slate-700 hover:border-emerald-300"
                }`}
              >
                <Filter className="h-3.5 w-3.5 text-emerald-500" />
                <span>{selectedDocIds.length > 0 ? `${selectedDocIds.length} selected` : "All docs"}</span>
              </button>
            }
          >
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-500">
                  {selectedDocIds.length === 0
                    ? `Searching all ${readyDocs.length} documents`
                    : `${selectedDocIds.length} of ${readyDocs.length} selected`}
                </span>
                {selectedDocIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedDocIds([])}
                    className="font-semibold text-emerald-600 hover:underline cursor-pointer"
                  >
                    Reset to all
                  </button>
                )}
              </div>

              <div className="max-h-60 space-y-1.5 overflow-y-auto pr-1">
                {readyDocs.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-400">No ready documents in this KB.</div>
                ) : (
                  readyDocs.map((d) => {
                    const checked = selectedDocIds.includes(d.id);
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => toggleDocFilter(d.id)}
                        className={`flex w-full items-center gap-2.5 rounded-xl border px-3 py-2 text-left text-xs transition cursor-pointer ${
                          checked
                            ? "border-emerald-300 bg-emerald-50 text-slate-900"
                            : "border-slate-200/80 bg-[#f6f8f4] text-slate-700 hover:border-emerald-200"
                        }`}
                      >
                        <span
                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition ${
                            checked ? "border-emerald-500 bg-emerald-500 text-white" : "border-slate-300 bg-white"
                          }`}
                        >
                          {checked && <Check className="h-3 w-3 stroke-[3]" />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium text-slate-800" title={d.filename}>
                            {d.filename}
                          </div>
                          <div className="font-mono text-[10px] text-slate-400">
                            {d.num_pages} pages · {d.num_chunks} chunks
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              <div className="flex justify-end border-t border-emerald-100 pt-2.5">
                <button
                  type="button"
                  onClick={() => setShowDocFilter(false)}
                  className="rounded-full bg-[#1f7a5c] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#176249] cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          </CustomPopover>
        </div>

        <button
          type="button"
          onClick={() => setShowEvidence((v) => !v)}
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
            showEvidence
              ? "border-emerald-300 bg-emerald-50 text-emerald-700"
              : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
          }`}
        >
          <BookOpen className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Sources</span>
          {inspectorCitations.length > 0 && (
            <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] text-emerald-700">
              {inspectorCitations.length}
            </span>
          )}
        </button>
      </div>

      {/* Workspace Body */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Conversations Sidebar */}
        {showHistory && (
          <aside className="flex w-64 shrink-0 flex-col border-r border-emerald-100 bg-white/80">
            <div className="flex items-center justify-between border-b border-emerald-100 px-4 py-3">
              <span className="text-xs font-semibold text-slate-700">Conversations</span>
              <button
                type="button"
                onClick={() => setShowHistory(false)}
                className="rounded-full p-1 text-slate-400 hover:bg-emerald-50 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="flex-1 space-y-1 overflow-y-auto p-2.5">
              {sessions.length === 0 ? (
                <div className="px-3 py-8 text-center text-xs text-slate-400">No conversations yet.</div>
              ) : (
                sessions.map((s) => {
                  const active = s.id === activeSessionId;
                  return (
                    <div
                      key={s.id}
                      onClick={() => openSession(s.id)}
                      className={`group flex cursor-pointer items-center justify-between gap-2 rounded-2xl px-3 py-2.5 text-xs transition ${
                        active
                          ? "border border-emerald-200 bg-emerald-50 text-emerald-950 font-semibold"
                          : "border border-transparent text-slate-600 hover:bg-[#f6f8f4] hover:text-slate-900"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate">{s.title}</div>
                        <div className="mt-0.5 text-[10px] text-slate-400">{formatRelative(s.updated_at)}</div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => handleDeleteSession(s.id, e)}
                        className="rounded-full p-1 text-slate-400 opacity-0 transition hover:bg-rose-100 hover:text-rose-600 group-hover:opacity-100 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </aside>
        )}

        {/* Center Chat Stream */}
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto px-5 py-6 lg:px-8">
            <div className="w-full space-y-5">
              {loadingSession ? (
                <div className="flex items-center justify-center py-16 text-xs text-slate-500">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin text-emerald-500" />
                  Loading conversation...
                </div>
              ) : messages.length === 0 && !streaming ? (
                <div className="py-12 text-center">
                  <h2 className="text-2xl font-bold tracking-tight text-slate-900">{kb.name}</h2>
                  <p className="mx-auto mt-2 max-w-lg text-sm text-slate-500">
                    Ask a question across your uploaded documents. Every answer includes page citations and source scores.
                  </p>

                  {readyDocs.length === 0 ? (
                    <div className="mx-auto mt-6 max-w-md rounded-2xl border border-emerald-200 bg-white p-5 text-xs text-slate-600 shadow-xs">
                      This knowledge base has no indexed documents yet.{" "}
                      <button onClick={onGoToDocs} className="font-semibold text-emerald-600 underline cursor-pointer">
                        Upload documents
                      </button>{" "}
                      to start querying.
                    </div>
                  ) : (
                    <div className="mt-7 grid grid-cols-1 gap-3 sm:grid-cols-3">
                      {SUGGESTED_QUESTIONS.map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => handleSend(q)}
                          className="nexus-card-interactive rounded-2xl p-4 text-left text-xs leading-relaxed text-slate-700 cursor-pointer"
                        >
                          <MessageSquare className="mb-2 h-4 w-4 text-emerald-500" />
                          {q}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <>
                  {messages.map((m) => {
                    const isAssistant = m.role === "assistant";
                    const isSelected = m.id === selectedMessageId;
                    const citedCount = m.citations?.filter((c) => c.cited).length ?? 0;
                    const totalSources = m.citations?.length ?? 0;
                    return (
                      <div key={m.id} className={`flex ${isAssistant ? "justify-start" : "justify-end"}`}>
                        {isAssistant ? (
                          <div
                            onClick={() => {
                              setSelectedMessageId(m.id);
                              setHighlightedCitation(null);
                            }}
                            className={`w-full rounded-3xl border bg-white p-5 transition ${
                              isSelected
                                ? "border-emerald-300 shadow-[0_10px_30px_rgba(31,122,92,0.1)]"
                                : "border-emerald-100/90 shadow-xs hover:border-emerald-200"
                            }`}
                          >
                            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                              <div className="flex items-center gap-2">
                                <span className="font-semibold text-slate-800">Answer</span>
                                {m.meta?.answer_mode === "local" && (
                                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-700">
                                    Local AI
                                  </span>
                                )}
                                {m.meta?.answer_mode === "llm" && m.meta?.llm_used && (
                                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-700">
                                    Cloud LLM
                                  </span>
                                )}
                                {(m.meta?.answer_mode === "retrieve" || (!m.meta?.answer_mode && m.meta?.llm_used === false)) && (
                                  <span className="rounded-full bg-amber-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-700">
                                    Passages
                                  </span>
                                )}
                                {m.meta?.mode && (
                                  <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-500">
                                    {m.meta.mode}
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-2.5 font-mono text-[10px] text-slate-400">
                                {m.meta?.timings?.total != null && (
                                  <span className="inline-flex items-center gap-1">
                                    <Clock className="h-3 w-3" />
                                    {formatMs(m.meta.timings.total)}
                                  </span>
                                )}
                                {totalSources > 0 && (
                                  <span className="font-semibold text-emerald-600">
                                    {citedCount > 0 ? `${citedCount} cited · ` : ""}
                                    {totalSources} sources
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="nexus-prose">
                              <ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown>
                            </div>

                            {m.citations && m.citations.length > 0 && (
                              <div className="mt-4 flex flex-wrap gap-1.5 border-t border-emerald-100 pt-3">
                                {m.citations.map((c) => (
                                  <button
                                    key={c.chunk_id}
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedMessageId(m.id);
                                      setHighlightedCitation(c.index);
                                      setShowEvidence(true);
                                    }}
                                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] transition cursor-pointer ${
                                      c.cited
                                        ? "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                                        : "border-slate-200 bg-[#f6f8f4] text-slate-600 hover:border-emerald-200"
                                    }`}
                                  >
                                    <span className="font-mono font-bold text-emerald-600">[{c.index}]</span>
                                    <span className="max-w-[180px] truncate">{c.filename}</span>
                                    <span className="font-mono text-[10px] text-slate-400">p.{c.page_number}</span>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="max-w-[82%] rounded-3xl rounded-tr-md bg-[#1f7a5c] px-4 py-3 text-sm font-medium text-white shadow-[0_6px_18px_rgba(31,122,92,0.28)]">
                            {m.content}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {streaming && (
                    <div className="rounded-3xl border border-emerald-300 bg-white p-5 shadow-[0_10px_30px_rgba(31,122,92,0.12)]">
                      <div className="mb-3 flex items-center justify-between text-[11px]">
                        <div className="flex items-center gap-2">
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-500" />
                          <span className="font-mono uppercase tracking-wider text-emerald-600">
                            {stage === "condense" && "Preparing query..."}
                            {stage === "retrieve" && "Retrieving & reranking chunks..."}
                            {stage === "generate" && "Building grounded answer..."}
                            {!stage && "Processing..."}
                          </span>
                        </div>
                        {streamSources.length > 0 && (
                          <span className="font-mono text-slate-400">{streamSources.length} passages retrieved</span>
                        )}
                      </div>
                      {streamText ? (
                        <div className="nexus-prose">
                          <ReactMarkdown remarkPlugins={[remarkGfm]}>{streamText}</ReactMarkdown>
                        </div>
                      ) : (
                        <div className="space-y-2 py-2">
                          <div className="h-3 w-3/4 animate-pulse rounded-full bg-emerald-100" />
                          <div className="h-3 w-1/2 animate-pulse rounded-full bg-emerald-100" />
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
              <div ref={endRef} />
            </div>
          </div>

          {/* Composer */}
          <div className="border-t border-emerald-100 bg-white/90 px-5 py-3.5 backdrop-blur-md">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSend();
              }}
              className="flex w-full items-end gap-2.5 rounded-full border border-emerald-200 bg-[#fbf9f6] px-4 py-2 focus-within:border-emerald-400 focus-within:bg-white focus-within:shadow-[0_6px_24px_rgba(16,185,129,0.12)]"
            >
              <textarea
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                placeholder={
                  readyDocs.length > 0
                    ? `Ask a question across ${selectedDocIds.length || readyDocs.length} document${
                        (selectedDocIds.length || readyDocs.length) === 1 ? "" : "s"
                      }...`
                    : "Upload documents first to ask grounded questions..."
                }
                className="max-h-32 flex-1 resize-none bg-transparent py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
              />
              {streaming ? (
                <button
                  type="button"
                  onClick={() => abortRef.current?.abort()}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-rose-100 text-rose-600 hover:bg-rose-200 cursor-pointer"
                  title="Stop generating"
                >
                  <Square className="h-4 w-4" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!input.trim() || readyDocs.length === 0}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#1f7a5c] text-white shadow-[0_4px_14px_rgba(31,122,92,0.35)] transition hover:bg-[#176249] disabled:opacity-40 cursor-pointer"
                  title="Send question"
                >
                  <Send className="h-4 w-4" />
                </button>
              )}
            </form>
          </div>
        </div>

        {/* Right Evidence & Citations Inspector */}
        {showEvidence && (
          <aside className="hidden w-80 shrink-0 flex-col border-l border-emerald-100 bg-white/80 md:flex xl:w-96">
            <div className="flex items-center justify-between border-b border-emerald-100 px-4 py-3">
              <div className="flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-emerald-500" />
                <span className="text-xs font-semibold text-slate-800">Sources &amp; Citations</span>
              </div>
              <button
                type="button"
                onClick={() => setShowEvidence(false)}
                className="rounded-full p-1 text-slate-400 hover:bg-emerald-50 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {inspectorSearchQuery && (
              <div className="border-b border-emerald-100 bg-[#f6f8f4] px-4 py-2 text-[11px]">
                <span className="font-mono uppercase text-slate-400">Query: </span>
                <span className="text-slate-700">{inspectorSearchQuery}</span>
              </div>
            )}

            <div className="flex-1 space-y-3 overflow-y-auto p-3.5">
              {inspectorCitations.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center px-4 text-center text-xs text-slate-400">
                  <FileText className="mb-2 h-6 w-6 text-emerald-200" />
                  Retrieved passages, page numbers, and relevance scores appear here when you ask a question.
                </div>
              ) : (
                inspectorCitations.map((c) => {
                  const isHighlighted = highlightedCitation === c.index;
                  return (
                    <div
                      key={`${c.chunk_id}-${c.index}`}
                      className={`rounded-2xl border p-3.5 transition ${
                        isHighlighted
                          ? "border-emerald-400 bg-emerald-50/70 ring-2 ring-emerald-200"
                          : c.cited
                          ? "border-emerald-200 bg-white shadow-xs"
                          : "border-slate-200/80 bg-[#f6f8f4]"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-700">
                              [{c.index}]
                            </span>
                            <span className="truncate text-xs font-semibold text-slate-800" title={c.filename}>
                              {c.filename}
                            </span>
                          </div>
                          <div className="mt-1 flex items-center gap-2 font-mono text-[10px] text-slate-400">
                            <span>Page {c.page_number}</span>
                            <span>·</span>
                            <span>Chunk #{c.chunk_index}</span>
                            {c.cited && (
                              <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 font-semibold text-emerald-700">
                                CITED
                              </span>
                            )}
                          </div>
                        </div>
                        <a
                          href={api.documentFileUrl(c.document_id)}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded-full p-1 text-slate-400 hover:bg-emerald-50 hover:text-emerald-600"
                          title="Open source document"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      </div>

                      <div className="mt-2.5 flex flex-wrap gap-1.5 font-mono text-[10px]">
                        {c.scores.rerank != null && (
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700">
                            rerank {c.scores.rerank.toFixed(3)}
                          </span>
                        )}
                        {c.scores.rrf != null && (
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700">
                            rrf {c.scores.rrf.toFixed(4)}
                          </span>
                        )}
                        {c.scores.semantic != null && (
                          <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-indigo-700">
                            sem {c.scores.semantic.toFixed(3)}
                          </span>
                        )}
                        {c.scores.bm25 != null && (
                          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-amber-700">
                            bm25 {c.scores.bm25.toFixed(2)}
                          </span>
                        )}
                      </div>

                      <p className="mt-2.5 whitespace-pre-wrap text-xs leading-relaxed text-slate-600">{c.content}</p>
                    </div>
                  );
                })
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
