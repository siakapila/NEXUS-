"use client";

import React, { useState } from "react";
import {
  Activity,
  ArrowRight,
  Cpu,
  Database,
  FileText,
  FlaskConical,
  Layers,
  MessageSquare,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { formatBytes, formatRelative } from "@/lib/api";
import type { KnowledgeBase, SystemStats, SystemStatus } from "@/lib/types";

interface OverviewViewProps {
  kbs: KnowledgeBase[];
  activeKbId: string | null;
  stats: SystemStats | null;
  status: SystemStatus | null;
  onSelectKb: (id: string, goTo?: "chat" | "documents" | "eval") => void;
  onCreateKb: (name: string, description: string) => Promise<void>;
  onUpdateKb: (id: string, name: string, description: string) => Promise<void>;
  onDeleteKb: (id: string) => Promise<void>;
}

export function OverviewView({
  kbs,
  activeKbId,
  stats,
  status,
  onSelectKb,
  onCreateKb,
  onUpdateKb,
  onDeleteKb,
}: OverviewViewProps) {
  const [modalMode, setModalMode] = useState<"create" | "edit" | null>(null);
  const [editingKb, setEditingKb] = useState<KnowledgeBase | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const openCreate = () => {
    setEditingKb(null);
    setName("");
    setDescription("");
    setModalMode("create");
  };

  const openEdit = (kb: KnowledgeBase, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingKb(kb);
    setName(kb.name);
    setDescription(kb.description);
    setModalMode("edit");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      if (modalMode === "create") await onCreateKb(name.trim(), description.trim());
      else if (modalMode === "edit" && editingKb) await onUpdateKb(editingKb.id, name.trim(), description.trim());
      setModalMode(null);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (kb: KnowledgeBase, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm(`Delete knowledge base "${kb.name}" and all its documents, chunks, and sessions?`)) return;
    setDeletingId(kb.id);
    try {
      await onDeleteKb(kb.id);
    } finally {
      setDeletingId(null);
    }
  };

  const metrics = [
    {
      label: "Knowledge Bases",
      value: stats?.knowledge_bases ?? kbs.length,
      sub: "Isolated corpora",
      icon: Database,
      accent: "text-emerald-500 bg-emerald-50",
    },
    {
      label: "Indexed Documents",
      value: stats?.documents ?? 0,
      sub: `${stats?.pages ?? 0} pages · ${formatBytes(stats?.bytes ?? 0)}`,
      icon: FileText,
      accent: "text-indigo-500 bg-indigo-50",
    },
    {
      label: "Vector Chunks",
      value: stats?.chunks ?? 0,
      sub: status ? `${status.embedding.dim}-dim dense + BM25` : "Hybrid indexed",
      icon: Layers,
      accent: "text-emerald-600 bg-emerald-50",
    },
    {
      label: "Queries & Evals",
      value: (stats?.questions ?? 0) + (stats?.eval_runs ?? 0),
      sub: `${stats?.questions ?? 0} Q&A · ${stats?.eval_runs ?? 0} eval runs`,
      icon: Activity,
      accent: "text-amber-600 bg-amber-50",
    },
  ];

  return (
    <div className="h-full overflow-y-auto px-6 py-7 lg:px-8">
      <div className="w-full space-y-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">System Overview</h1>
            <p className="mt-1 text-sm text-slate-500">
              Corpus inventory, retrieval pipeline settings, and knowledge base management.
            </p>
          </div>
          <button
            onClick={openCreate}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-[#1f7a5c] px-5 py-2.5 text-sm font-semibold text-white shadow-[0_8px_20px_rgba(31,122,92,0.3)] transition hover:bg-[#176249] cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            New Knowledge Base
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {metrics.map((m) => (
            <div key={m.label} className="nexus-card rounded-3xl p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">{m.label}</span>
                <div className={`flex h-8 w-8 items-center justify-center rounded-xl ${m.accent}`}>
                  <m.icon className="h-4 w-4" />
                </div>
              </div>
              <div className="mt-3 font-mono text-3xl font-bold tracking-tight text-slate-900">
                {m.value.toLocaleString()}
              </div>
              <div className="mt-1 text-xs text-slate-500">{m.sub}</div>
            </div>
          ))}
        </div>

        {status && (
          <div className="nexus-card rounded-3xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Cpu className="h-4 w-4 text-emerald-600" />
                <h2 className="text-sm font-bold text-slate-900">Active RAG Pipeline</h2>
              </div>
              <span className="rounded-full bg-emerald-50 px-3 py-1 font-mono text-[11px] font-semibold text-emerald-700">
                {status.database}
              </span>
            </div>

            {/* Compact Pipeline Visual */}
            <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-[#f6f8f4] p-3.5">
              {[
                { name: "Query", detail: "Natural language" },
                { name: "Hybrid Search", detail: "BGE + BM25" },
                { name: "RRF", detail: `k=${status.retrieval.rrf_k}` },
                { name: "Reranker", detail: status.reranker.enabled ? "MiniLM-L-6" : "Off" },
                { name: "Answer", detail: "Cited output" },
              ].map((step, i, arr) => (
                <React.Fragment key={step.name}>
                  <div className="flex items-center gap-2 rounded-xl border border-emerald-200/80 bg-white px-3 py-2">
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-100 font-mono text-[10px] font-bold text-emerald-800">
                      {i + 1}
                    </span>
                    <div>
                      <div className="text-xs font-semibold text-slate-900">{step.name}</div>
                      <div className="font-mono text-[10px] text-slate-400">{step.detail}</div>
                    </div>
                  </div>
                  {i < arr.length - 1 && <ArrowRight className="h-3.5 w-3.5 shrink-0 text-emerald-500" />}
                </React.Fragment>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl bg-[#f6f8f4] p-4">
                <div className="font-mono text-[10px] font-semibold uppercase text-slate-400">Dense Embeddings</div>
                <div className="mt-1 truncate font-mono text-xs font-semibold text-slate-800" title={status.embedding.model}>
                  {status.embedding.model}
                </div>
                <div className="mt-1 text-[11px] text-slate-500">
                  {status.embedding.provider} · {status.embedding.dim}d cosine
                </div>
              </div>
              <div className="rounded-2xl bg-[#f6f8f4] p-4">
                <div className="font-mono text-[10px] font-semibold uppercase text-slate-400">Cross-Encoder Reranker</div>
                <div className="mt-1 truncate font-mono text-xs font-semibold text-slate-800">
                  {status.reranker.enabled ? status.reranker.model : "Disabled"}
                </div>
                <div className="mt-1 text-[11px] text-slate-500">
                  RRF k={status.retrieval.rrf_k} · {status.retrieval.candidates} candidates
                </div>
              </div>
              <div className="rounded-2xl bg-[#f6f8f4] p-4">
                <div className="font-mono text-[10px] font-semibold uppercase text-slate-400">Answer Engines</div>
                <div className="mt-1 truncate font-mono text-xs font-semibold text-slate-800">
                  Local AI (MMR) {status.llm.enabled ? `+ ${status.llm.model}` : ""}
                </div>
                <div className="mt-1 text-[11px] text-slate-500">
                  {status.llm.enabled ? "Local + Cloud LLM + Passages" : "Local AI + Passages"}
                </div>
              </div>
              <div className="rounded-2xl bg-[#f6f8f4] p-4">
                <div className="font-mono text-[10px] font-semibold uppercase text-slate-400">Chunking Strategy</div>
                <div className="mt-1 font-mono text-xs font-semibold text-slate-800">
                  {status.chunking.chunk_size} chars / {status.chunking.chunk_overlap} overlap
                </div>
                <div className="mt-1 text-[11px] text-slate-500">
                  Page-aware recursive · max {status.max_upload_mb} MB
                </div>
              </div>
            </div>
          </div>
        )}

        <div>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">Knowledge Bases</h2>
            <span className="font-mono text-xs text-slate-400">{kbs.length} total</span>
          </div>

          {kbs.length === 0 ? (
            <div className="nexus-card flex flex-col items-center justify-center rounded-3xl px-6 py-14 text-center">
              <Database className="h-8 w-8 text-emerald-300" />
              <h3 className="mt-3 text-base font-semibold text-slate-800">No knowledge bases yet</h3>
              <button
                onClick={openCreate}
                className="mt-4 inline-flex items-center gap-2 rounded-full bg-[#1f7a5c] px-5 py-2 text-sm font-semibold text-white hover:bg-[#176249] cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                Create Knowledge Base
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {kbs.map((kb) => {
                const isActive = kb.id === activeKbId;
                return (
                  <div
                    key={kb.id}
                    onClick={() => onSelectKb(kb.id, "chat")}
                    className={`nexus-card-interactive group flex cursor-pointer flex-col justify-between rounded-3xl p-5 ${
                      isActive ? "border-emerald-400 ring-2 ring-emerald-200/70" : ""
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <h3 className="truncate text-base font-bold text-slate-900 group-hover:text-emerald-600 transition">
                              {kb.name}
                            </h3>
                            {isActive && (
                              <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-700">
                                ACTIVE
                              </span>
                            )}
                          </div>
                          <p className="mt-1 line-clamp-2 text-xs text-slate-500">
                            {kb.description || "No description provided."}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            onClick={(e) => openEdit(kb, e)}
                            className="rounded-full p-1.5 text-slate-400 hover:bg-emerald-50 hover:text-slate-800 cursor-pointer"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={(e) => handleDelete(kb, e)}
                            disabled={deletingId === kb.id}
                            className="rounded-full p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer disabled:opacity-40"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="mt-4 grid grid-cols-3 gap-2 rounded-2xl bg-[#f6f8f4] p-3 text-center">
                        <div>
                          <div className="font-mono text-sm font-bold text-slate-900">{kb.document_count}</div>
                          <div className="text-[10px] font-medium uppercase text-slate-400">Docs</div>
                        </div>
                        <div>
                          <div className="font-mono text-sm font-bold text-slate-900">{kb.chunk_count}</div>
                          <div className="text-[10px] font-medium uppercase text-slate-400">Chunks</div>
                        </div>
                        <div>
                          <div className="font-mono text-sm font-bold text-slate-900">{kb.total_pages}</div>
                          <div className="text-[10px] font-medium uppercase text-slate-400">Pages</div>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 flex items-center justify-between border-t border-emerald-100 pt-3">
                      <span className="font-mono text-[11px] text-slate-400">
                        {formatBytes(kb.total_bytes)} · {formatRelative(kb.updated_at)}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectKb(kb.id, "documents");
                          }}
                          className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:border-emerald-300 hover:text-emerald-700 cursor-pointer"
                        >
                          <FileText className="h-3 w-3" />
                          Docs
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectKb(kb.id, "eval");
                          }}
                          className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:border-emerald-300 hover:text-emerald-700 cursor-pointer"
                        >
                          <FlaskConical className="h-3 w-3" />
                          Eval
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectKb(kb.id, "chat");
                          }}
                          className="inline-flex items-center gap-1 rounded-full bg-[#1f7a5c] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#176249] cursor-pointer"
                        >
                          <MessageSquare className="h-3 w-3" />
                          Ask
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {modalMode && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-xs"
          onClick={() => setModalMode(null)}
        >
          <div
            className="w-full max-w-md rounded-3xl border border-emerald-100 bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {modalMode === "create" ? "New Knowledge Base" : "Edit Knowledge Base"}
              </h3>
              <button
                onClick={() => setModalMode(null)}
                className="rounded-full p-1 text-slate-400 hover:bg-emerald-50 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Name</label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Corporate Policies"
                  className="mt-1.5 w-full rounded-xl border border-emerald-200 bg-[#f6f8f4] px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-400 focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Description</label>
                <textarea
                  rows={3}
                  maxLength={2000}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-emerald-200 bg-[#f6f8f4] px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-400 focus:bg-white focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalMode(null)}
                  className="rounded-full border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || !name.trim()}
                  className="rounded-full bg-[#1f7a5c] px-5 py-2 text-xs font-semibold text-white hover:bg-[#176249] disabled:opacity-50 cursor-pointer"
                >
                  {saving ? "Saving..." : modalMode === "create" ? "Create" : "Save"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
