"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileText,
  Layers,
  Loader2,
  RefreshCw,
  Search,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import { api, formatBytes, formatMs, formatRelative } from "@/lib/api";
import type { ChunkItem, DocumentItem, KnowledgeBase } from "@/lib/types";
import { getFileIcon } from "./LandingPage";

interface DocumentsViewProps {
  kb: KnowledgeBase | null;
  documents: DocumentItem[];
  loading: boolean;
  onRefresh: () => Promise<void>;
  onError: (msg: string) => void;
  onSuccess: (msg: string) => void;
}

const ACCEPTED = ".pdf,.docx,.txt,.md,.markdown,.csv,.json,.html,.htm";

export function DocumentsView({ kb, documents, loading, onRefresh, onError, onSuccess }: DocumentsViewProps) {
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [busyDocId, setBusyDocId] = useState<string | null>(null);
  const [docSearch, setDocSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "ready" | "processing" | "failed">("all");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const filteredDocs = documents.filter((d) => {
    if (statusFilter !== "all" && d.status !== statusFilter) return false;
    if (docSearch.trim() && !d.filename.toLowerCase().includes(docSearch.trim().toLowerCase())) return false;
    return true;
  });

  const [inspectDoc, setInspectDoc] = useState<DocumentItem | null>(null);
  const [chunks, setChunks] = useState<ChunkItem[]>([]);
  const [chunkTotal, setChunkTotal] = useState(0);
  const [chunkQuery, setChunkQuery] = useState("");
  const [chunkLoading, setChunkLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const hasProcessing = documents.some((d) => d.status === "processing");
  useEffect(() => {
    if (!hasProcessing) return;
    const t = setInterval(() => {
      onRefresh();
    }, 1500);
    return () => clearInterval(t);
  }, [hasProcessing, onRefresh]);

  const loadChunks = useCallback(
    async (doc: DocumentItem, q: string) => {
      setChunkLoading(true);
      try {
        const res = await api.listChunks(doc.id, { limit: 100, q: q.trim() || undefined });
        setChunks(res.items);
        setChunkTotal(res.total);
      } catch (err) {
        onError(err instanceof Error ? err.message : "Failed to load chunks");
      } finally {
        setChunkLoading(false);
      }
    },
    [onError]
  );

  useEffect(() => {
    if (!inspectDoc) return;
    const t = setTimeout(() => {
      loadChunks(inspectDoc, chunkQuery);
    }, 200);
    return () => clearTimeout(t);
  }, [inspectDoc, chunkQuery, loadChunks]);

  const handleUpload = async (files: FileList | File[]) => {
    if (!kb) return;
    const arr = Array.from(files);
    if (!arr.length) return;
    setUploading(true);
    try {
      const created = await api.uploadDocuments(kb.id, arr);
      onSuccess(`Uploaded ${created.length} document${created.length > 1 ? "s" : ""} for indexing.`);
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleReprocess = async (doc: DocumentItem) => {
    setBusyDocId(doc.id);
    try {
      await api.reprocessDocument(doc.id);
      onSuccess(`Reprocessing ${doc.filename}`);
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Reprocess failed");
    } finally {
      setBusyDocId(null);
    }
  };

  const handleDelete = async (doc: DocumentItem) => {
    if (!confirm(`Delete "${doc.filename}" and remove all its indexed chunks?`)) return;
    setBusyDocId(doc.id);
    try {
      await api.deleteDocument(doc.id);
      if (inspectDoc?.id === doc.id) setInspectDoc(null);
      onSuccess(`Deleted ${doc.filename}`);
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setBusyDocId(null);
    }
  };

  const copyChunkId = (id: string) => {
    navigator.clipboard?.writeText(id);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  if (!kb) {
    return (
      <div className="flex h-full items-center justify-center p-8 text-sm text-slate-500">
        Select or create a knowledge base to manage documents.
      </div>
    );
  }

  return (
    <div className="flex h-full overflow-hidden">
      <div className="flex-1 overflow-y-auto px-6 py-7 lg:px-8">
        <div className="w-full space-y-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">Documents</h1>
              <p className="mt-0.5 text-sm text-slate-500">
                <span className="font-semibold text-emerald-600">{kb.name}</span> · {documents.length} files ·{" "}
                {kb.chunk_count.toLocaleString()} indexed chunks
              </p>
            </div>
            <button
              onClick={() => onRefresh()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-emerald-50 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading || hasProcessing ? "animate-spin text-emerald-500" : ""}`} />
              Refresh
            </button>
          </div>

          {/* Drag & Drop Upload Zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              if (e.dataTransfer.files?.length) handleUpload(e.dataTransfer.files);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`group relative flex cursor-pointer flex-col items-center justify-center rounded-3xl border-2 border-dashed px-6 py-10 text-center transition ${
              dragging
                ? "border-emerald-400 bg-emerald-50"
                : "border-emerald-200 bg-white hover:border-emerald-400 hover:bg-emerald-50/40"
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept={ACCEPTED}
              className="hidden"
              onChange={(e) => e.target.files && handleUpload(e.target.files)}
            />
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-600 transition group-hover:scale-105">
              {uploading ? <Loader2 className="h-5 w-5 animate-spin" /> : <UploadCloud className="h-5 w-5" />}
            </div>
            <div className="mt-3 text-sm font-semibold text-slate-800">
              {uploading ? "Uploading & indexing..." : "Drop documents here or click to upload"}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              Supports PDF, DOCX, Markdown, TXT, CSV, JSON, HTML · Multi-file upload
            </div>
          </div>

          {/* Search & Filter Bar */}
          {documents.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative w-full sm:w-80">
                <Search className="pointer-events-none absolute left-3.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={docSearch}
                  onChange={(e) => setDocSearch(e.target.value)}
                  placeholder="Search documents by filename..."
                  className="w-full rounded-full border border-emerald-200 bg-white py-2 pl-9 pr-3.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-emerald-400 focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-1.5">
                {(["all", "ready", "processing", "failed"] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold capitalize transition cursor-pointer ${
                      statusFilter === st
                        ? "bg-emerald-700 text-white"
                        : "border border-emerald-200/70 bg-white text-slate-600 hover:bg-emerald-50"
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Documents List */}
          {documents.length === 0 ? (
            <div className="nexus-card rounded-3xl px-6 py-12 text-center">
              <FileText className="mx-auto h-8 w-8 text-emerald-200" />
              <p className="mt-3 text-sm font-semibold text-slate-700">No documents uploaded yet</p>
              <p className="mt-1 text-xs text-slate-500">Drop PDFs or Word documents above to build your index.</p>
            </div>
          ) : filteredDocs.length === 0 ? (
            <div className="nexus-card rounded-3xl px-6 py-10 text-center text-xs text-slate-500">
              No documents match your current search or status filter.
            </div>
          ) : (
            <div className="nexus-card overflow-hidden rounded-3xl">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-emerald-100 bg-[#f6f9f4] text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="px-5 py-3.5">Document</th>
                      <th className="px-4 py-3.5">Status</th>
                      <th className="px-4 py-3.5 text-right">Pages</th>
                      <th className="px-4 py-3.5 text-right">Chunks</th>
                      <th className="px-4 py-3.5 text-right">Size</th>
                      <th className="px-4 py-3.5 text-right">Ingest</th>
                      <th className="px-5 py-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-emerald-100/70">
                    {filteredDocs.map((doc) => {
                      const selected = inspectDoc?.id === doc.id;
                      const { Icon, color } = getFileIcon(doc.filename);
                      return (
                        <tr
                          key={doc.id}
                          className={`transition hover:bg-[#f3f8f2] ${selected ? "bg-emerald-50/70" : ""}`}
                        >
                          <td className="px-5 py-3.5">
                            <div className="flex items-start gap-2.5">
                              <div className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${color}`}>
                                <Icon className="h-3.5 w-3.5" />
                              </div>
                              <div className="min-w-0">
                                <div className="max-w-xs truncate font-semibold text-slate-800" title={doc.filename}>
                                  {doc.filename}
                                </div>
                                <div className="text-[11px] text-slate-400">
                                  Uploaded {formatRelative(doc.created_at)}
                                  {doc.num_chars > 0 && ` · ${(doc.num_chars / 1000).toFixed(1)}k chars`}
                                </div>
                                {doc.error && <div className="mt-1 text-xs text-rose-600">{doc.error}</div>}
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3.5">
                            {doc.status === "ready" && (
                              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-700">
                                <CheckCircle2 className="h-3 w-3" />
                                ready
                              </span>
                            )}
                            {doc.status === "processing" && (
                              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-700">
                                <Loader2 className="h-3 w-3 animate-spin" />
                                indexing
                              </span>
                            )}
                            {doc.status === "failed" && (
                              <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-rose-700">
                                <AlertCircle className="h-3 w-3" />
                                failed
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-right font-mono text-xs text-slate-700">{doc.num_pages}</td>
                          <td className="px-4 py-3.5 text-right font-mono text-xs text-slate-700">{doc.num_chunks}</td>
                          <td className="px-4 py-3.5 text-right font-mono text-xs text-slate-500">
                            {formatBytes(doc.size_bytes)}
                          </td>
                          <td className="px-4 py-3.5 text-right font-mono text-xs text-slate-500">
                            {doc.processing_ms ? formatMs(doc.processing_ms) : "—"}
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                onClick={() => {
                                  setInspectDoc(doc);
                                  setChunkQuery("");
                                }}
                                disabled={doc.status !== "ready"}
                                className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-emerald-400 hover:text-emerald-700 disabled:opacity-40 cursor-pointer"
                              >
                                <Layers className="h-3 w-3 text-emerald-500" />
                                Chunks
                              </button>
                              <a
                                href={api.documentFileUrl(doc.id)}
                                target="_blank"
                                rel="noreferrer"
                                title="Open original file"
                                className="rounded-full p-1.5 text-slate-400 hover:bg-emerald-50 hover:text-emerald-600"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                              <button
                                onClick={() => handleReprocess(doc)}
                                disabled={busyDocId === doc.id || doc.status === "processing"}
                                title="Reprocess document"
                                className="rounded-full p-1.5 text-slate-400 hover:bg-emerald-50 hover:text-emerald-600 disabled:opacity-40 cursor-pointer"
                              >
                                <RefreshCw className="h-3.5 w-3.5" />
                              </button>
                              <button
                                onClick={() => handleDelete(doc)}
                                disabled={busyDocId === doc.id}
                                title="Delete document"
                                className="rounded-full p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right Chunk Explorer Drawer (full-screen overlay on mobile, docked drawer on desktop) */}
      {inspectDoc && (
        <aside className="fixed inset-0 z-40 flex w-full flex-col border-l border-emerald-100 bg-white lg:static lg:z-auto lg:max-w-md lg:w-[440px]">
          <div className="flex items-center justify-between border-b border-emerald-100 px-5 py-4">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-600">
                <Layers className="h-3.5 w-3.5" />
                Chunk Explorer
              </div>
              <div className="mt-0.5 truncate text-sm font-bold text-slate-900" title={inspectDoc.filename}>
                {inspectDoc.filename}
              </div>
            </div>
            <button
              onClick={() => setInspectDoc(null)}
              className="rounded-full p-1.5 text-slate-400 hover:bg-emerald-50 hover:text-slate-700 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="border-b border-emerald-100 px-5 py-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={chunkQuery}
                onChange={(e) => setChunkQuery(e.target.value)}
                placeholder="Filter chunks by text..."
                className="w-full rounded-full border border-emerald-200 bg-[#f6f8f4] py-2 pl-9 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-emerald-400 focus:bg-white focus:outline-none"
              />
            </div>
            <div className="mt-2 flex items-center justify-between font-mono text-[11px] text-slate-400">
              <span>{chunkTotal} matching chunks</span>
              <span>Click ID to copy</span>
            </div>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto p-4">
            {chunkLoading ? (
              <div className="flex items-center justify-center py-12 text-xs text-slate-500">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-emerald-500" />
                Loading chunks...
              </div>
            ) : chunks.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400">No chunks match that filter.</div>
            ) : (
              chunks.map((c) => (
                <div key={c.id} className="rounded-2xl border border-emerald-100 bg-[#f7faf5] p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-mono text-[11px]">
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-700">
                        #{c.chunk_index}
                      </span>
                      <span className="rounded-full bg-white px-2 py-0.5 text-slate-600">p.{c.page_number}</span>
                      <span className="text-slate-400">{c.token_count} tok</span>
                    </div>
                    <button
                      onClick={() => copyChunkId(c.id)}
                      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] text-slate-500 hover:bg-emerald-100 hover:text-emerald-700 cursor-pointer"
                    >
                      {copiedId === c.id ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-600" />
                          copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          {c.id.slice(0, 8)}
                        </>
                      )}
                    </button>
                  </div>
                  <p className="mt-2.5 whitespace-pre-wrap text-xs leading-relaxed text-slate-700">{c.content}</p>
                </div>
              ))
            )}
          </div>
        </aside>
      )}
    </div>
  );
}
