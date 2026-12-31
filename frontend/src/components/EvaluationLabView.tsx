"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  BarChart3,
  Check,
  Clock,
  FlaskConical,
  Loader2,
  Play,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { api, formatMs, formatRelative } from "@/lib/api";
import type {
  ChunkItem,
  DocumentItem,
  EvalDataset,
  EvalDatasetItem,
  EvalRun,
  EvalRunSummary,
  KnowledgeBase,
  RetrievalMode,
  SearchResponse,
  SystemStatus,
} from "@/lib/types";
import { CustomSelect } from "./ui/Dropdown";

interface EvaluationLabViewProps {
  kb: KnowledgeBase | null;
  documents: DocumentItem[];
  status: SystemStatus | null;
  onError: (msg: string) => void;
  onSuccess: (msg: string) => void;
}

const ALL_MODES: { id: RetrievalMode; label: string; color: string; bar: string }[] = [
  { id: "semantic", label: "Semantic", color: "text-indigo-600", bar: "#6366f1" },
  { id: "bm25", label: "BM25", color: "text-amber-600", bar: "#f59e0b" },
  { id: "hybrid", label: "Hybrid (RRF)", color: "text-emerald-600", bar: "#1f7a5c" },
  { id: "hybrid_rerank", label: "Hybrid + Rerank", color: "text-emerald-600", bar: "#10b981" },
];

export function EvaluationLabView({ kb, documents, status, onError, onSuccess }: EvaluationLabViewProps) {
  const [tab, setTab] = useState<"search" | "eval">("eval");

  const [searchQuery, setSearchQuery] = useState("");
  const [searchMode, setSearchMode] = useState<RetrievalMode>("hybrid_rerank");
  const [searchTopK, setSearchTopK] = useState(8);
  const [semWeight, setSemWeight] = useState(1.0);
  const [bm25Weight, setBm25Weight] = useState(1.0);
  const [searching, setSearching] = useState(false);
  const [searchResp, setSearchResp] = useState<SearchResponse | null>(null);

  const [datasets, setDatasets] = useState<EvalDataset[]>([]);
  const [runs, setRuns] = useState<EvalRunSummary[]>([]);
  const [selectedDatasetId, setSelectedDatasetId] = useState<string>("");
  const [selectedRun, setSelectedRun] = useState<EvalRun | null>(null);
  const [runModes, setRunModes] = useState<RetrievalMode[]>(["semantic", "bm25", "hybrid", "hybrid_rerank"]);
  const [ksInput, setKsInput] = useState("1, 3, 5, 10");
  const [runningEval, setRunningEval] = useState(false);
  const [loadingRun, setLoadingRun] = useState(false);

  const [showBuilder, setShowBuilder] = useState(false);
  const [dsName, setDsName] = useState("");
  const [dsItems, setDsItems] = useState<EvalDatasetItem[]>([]);
  const [draftQuery, setDraftQuery] = useState("");
  const [draftDocId, setDraftDocId] = useState("");
  const [draftChunks, setDraftChunks] = useState<ChunkItem[]>([]);
  const [draftChunkSearch, setDraftChunkSearch] = useState("");
  const [draftSelectedChunkIds, setDraftSelectedChunkIds] = useState<string[]>([]);
  const [savingDs, setSavingDs] = useState(false);

  const [showSynthetic, setShowSynthetic] = useState(false);
  const [synName, setSynName] = useState("Synthetic Benchmark");
  const [synCount, setSynCount] = useState(10);
  const [generatingSyn, setGeneratingSyn] = useState(false);

  const readyDocs = documents.filter((d) => d.status === "ready");

  const loadEvalData = useCallback(async () => {
    if (!kb) return;
    try {
      const [dsList, runList] = await Promise.all([api.listEvalDatasets(kb.id), api.listEvalRuns(kb.id)]);
      setDatasets(dsList);
      setRuns(runList);
      if (dsList.length && !selectedDatasetId) setSelectedDatasetId(dsList[0].id);
      if (runList.length && !selectedRun) {
        const full = await api.getEvalRun(runList[0].id);
        setSelectedRun(full);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to load evaluation data");
    }
  }, [kb, onError, selectedDatasetId, selectedRun]);

  useEffect(() => {
    setDatasets([]);
    setRuns([]);
    setSelectedDatasetId("");
    setSelectedRun(null);
    setSearchResp(null);
    if (kb) loadEvalData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kb?.id]);

  useEffect(() => {
    if (!showBuilder || !draftDocId) {
      setDraftChunks([]);
      return;
    }
    const t = setTimeout(async () => {
      try {
        const res = await api.listChunks(draftDocId, { limit: 60, q: draftChunkSearch.trim() || undefined });
        setDraftChunks(res.items);
      } catch {
        setDraftChunks([]);
      }
    }, 180);
    return () => clearTimeout(t);
  }, [showBuilder, draftDocId, draftChunkSearch]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kb || !searchQuery.trim()) return;
    setSearching(true);
    try {
      const res = await api.search(kb.id, {
        query: searchQuery.trim(),
        mode: searchMode,
        top_k: searchTopK,
        semantic_weight: semWeight,
        bm25_weight: bm25Weight,
      });
      setSearchResp(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Search failed");
    } finally {
      setSearching(false);
    }
  };

  const addDraftItem = () => {
    if (!draftQuery.trim() || draftSelectedChunkIds.length === 0) return;
    setDsItems((prev) => [...prev, { query: draftQuery.trim(), relevant_chunk_ids: draftSelectedChunkIds }]);
    setDraftQuery("");
    setDraftSelectedChunkIds([]);
  };

  const handleCreateDataset = async () => {
    if (!kb || !dsName.trim() || dsItems.length === 0) return;
    setSavingDs(true);
    try {
      const created = await api.createEvalDataset(kb.id, { name: dsName.trim(), items: dsItems });
      setDatasets((prev) => [created, ...prev]);
      setSelectedDatasetId(created.id);
      setShowBuilder(false);
      setDsName("");
      setDsItems([]);
      onSuccess(`Created dataset "${created.name}" (${created.items.length} queries).`);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to create dataset");
    } finally {
      setSavingDs(false);
    }
  };

  const handleGenerateSynthetic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kb) return;
    setGeneratingSyn(true);
    try {
      const created = await api.createSyntheticDataset(kb.id, {
        name: synName.trim() || "Synthetic Benchmark",
        num_questions: synCount,
      });
      setDatasets((prev) => [created, ...prev]);
      setSelectedDatasetId(created.id);
      setShowSynthetic(false);
      onSuccess(`Generated "${created.name}" with ${created.items.length} questions.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Synthetic generation failed");
    } finally {
      setGeneratingSyn(false);
    }
  };

  const handleDeleteDataset = async (id: string) => {
    if (!confirm("Delete this evaluation dataset and its runs?")) return;
    try {
      await api.deleteEvalDataset(id);
      setDatasets((prev) => prev.filter((d) => d.id !== id));
      if (selectedDatasetId === id) setSelectedDatasetId("");
      const runList = kb ? await api.listEvalRuns(kb.id) : [];
      setRuns(runList);
      if (selectedRun?.dataset_id === id) setSelectedRun(null);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Delete failed");
    }
  };

  const handleRunEval = async () => {
    if (!kb || !selectedDatasetId || runModes.length === 0) return;
    const ks = ksInput
      .split(",")
      .map((x) => parseInt(x.trim(), 10))
      .filter((n) => !Number.isNaN(n) && n >= 1 && n <= 50);
    setRunningEval(true);
    try {
      const run = await api.createEvalRun(kb.id, {
        dataset_id: selectedDatasetId,
        modes: runModes,
        ks: ks.length ? ks : [1, 3, 5, 10],
      });
      setSelectedRun(run);
      const runList = await api.listEvalRuns(kb.id);
      setRuns(runList);
      onSuccess(`Evaluation complete in ${formatMs(run.duration_ms)}.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Evaluation failed");
    } finally {
      setRunningEval(false);
    }
  };

  const openRun = async (id: string) => {
    setLoadingRun(true);
    try {
      const full = await api.getEvalRun(id);
      setSelectedRun(full);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to load run");
    } finally {
      setLoadingRun(false);
    }
  };

  const toggleRunMode = (m: RetrievalMode) => {
    setRunModes((prev) => (prev.includes(m) ? (prev.length > 1 ? prev.filter((x) => x !== m) : prev) : [...prev, m]));
  };

  if (!kb) {
    return (
      <div className="flex h-full items-center justify-center p-8 text-sm text-slate-500">
        Select or create a knowledge base to run search inspection or retrieval evaluation.
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Sub-navigation bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-100 bg-white/85 px-6 py-3">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setTab("eval")}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-semibold transition cursor-pointer ${
              tab === "eval"
                ? "bg-slate-900 text-white shadow-xs"
                : "text-slate-600 hover:bg-emerald-50 hover:text-slate-900"
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5" />
            Retrieval Evaluation
          </button>
          <button
            onClick={() => setTab("search")}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-semibold transition cursor-pointer ${
              tab === "search"
                ? "bg-slate-900 text-white shadow-xs"
                : "text-slate-600 hover:bg-emerald-50 hover:text-slate-900"
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Hybrid Search Inspector
          </button>
        </div>
        <span className="font-mono text-xs text-slate-400">
          {kb.name} · {kb.chunk_count} chunks
        </span>
      </div>

      {/* TAB 1: Hybrid Search Inspector */}
      {tab === "search" && (
        <div className="flex-1 overflow-y-auto px-6 py-6 lg:px-8">
          <div className="w-full space-y-6">
            <form onSubmit={handleSearch} className="nexus-card space-y-4 rounded-3xl p-5">
              <div className="flex flex-col gap-3 sm:flex-row">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-4 top-3 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Enter a query to inspect semantic, BM25, RRF and reranker scores..."
                    className="w-full rounded-full border border-emerald-200 bg-[#f6f8f4] py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-400 focus:bg-white focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={searching || !searchQuery.trim()}
                  className="inline-flex items-center justify-center gap-2 rounded-full bg-[#1f7a5c] px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#176249] disabled:opacity-50 cursor-pointer"
                >
                  {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                  Inspect
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-4 border-t border-emerald-100 pt-3.5 text-xs">
                <div className="inline-flex rounded-full border border-slate-200 bg-[#f6f8f4] p-0.5">
                  {ALL_MODES.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSearchMode(m.id)}
                      className={`rounded-full px-3 py-1 text-xs font-medium transition cursor-pointer ${
                        searchMode === m.id ? "bg-white font-semibold text-slate-900 shadow-xs" : "text-slate-500"
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                <label className="flex items-center gap-2 font-mono text-slate-500">
                  TOP-K
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={searchTopK}
                    onChange={(e) => setSearchTopK(Number(e.target.value) || 8)}
                    className="w-16 rounded-full border border-emerald-200 bg-[#f6f8f4] px-2.5 py-1 text-center text-slate-900"
                  />
                </label>

                {(searchMode === "hybrid" || searchMode === "hybrid_rerank") && (
                  <>
                    <label className="flex items-center gap-2 font-mono text-indigo-600">
                      SEM {semWeight.toFixed(1)}
                      <input
                        type="range"
                        min={0}
                        max={2}
                        step={0.1}
                        value={semWeight}
                        onChange={(e) => setSemWeight(parseFloat(e.target.value))}
                        className="w-20 accent-indigo-500"
                      />
                    </label>
                    <label className="flex items-center gap-2 font-mono text-amber-600">
                      BM25 {bm25Weight.toFixed(1)}
                      <input
                        type="range"
                        min={0}
                        max={2}
                        step={0.1}
                        value={bm25Weight}
                        onChange={(e) => setBm25Weight(parseFloat(e.target.value))}
                        className="w-20 accent-amber-500"
                      />
                    </label>
                  </>
                )}
              </div>
            </form>

            {searchResp && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-emerald-100 bg-white px-4 py-2.5 font-mono text-xs">
                  <Clock className="h-3.5 w-3.5 text-emerald-500" />
                  <span className="text-slate-500">Timings:</span>
                  {Object.entries(searchResp.timings_ms).map(([k, v]) => (
                    <span key={k} className="rounded-full bg-[#f6f8f4] px-2.5 py-0.5 text-slate-700">
                      {k}: <span className="font-semibold text-emerald-600">{formatMs(v)}</span>
                    </span>
                  ))}
                  <span className="ml-auto text-slate-400">{searchResp.results.length} results</span>
                </div>

                {searchResp.results.length === 0 ? (
                  <div className="nexus-card rounded-3xl p-10 text-center text-sm text-slate-500">
                    No matching chunks found.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {searchResp.results.map((r, i) => (
                      <div key={r.chunk_id} className="nexus-card rounded-3xl p-5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-mono text-xs font-bold text-emerald-700">
                              #{i + 1}
                            </span>
                            <span className="text-sm font-semibold text-slate-900">{r.filename}</span>
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600">
                              Page {r.page_number}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                            {r.scores.rerank != null && (
                              <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-emerald-700">
                                rerank {r.scores.rerank.toFixed(4)}
                              </span>
                            )}
                            {r.scores.rrf != null && (
                              <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-emerald-700">
                                rrf {r.scores.rrf.toFixed(4)}
                              </span>
                            )}
                            {r.scores.semantic != null && (
                              <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-indigo-700">
                                sem {r.scores.semantic.toFixed(4)}
                              </span>
                            )}
                            {r.scores.bm25 != null && (
                              <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-amber-700">
                                bm25 {r.scores.bm25.toFixed(3)}
                              </span>
                            )}
                          </div>
                        </div>
                        <p className="mt-3 whitespace-pre-wrap text-xs leading-relaxed text-slate-600">{r.content}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Retrieval Evaluation Suite */}
      {tab === "eval" && (
        <div className="flex-1 overflow-y-auto px-6 py-6 lg:px-8">
          <div className="w-full space-y-6">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              {/* Datasets */}
              <div className="nexus-card flex flex-col justify-between rounded-3xl p-5">
                <div>
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold text-slate-900">1. Datasets</h2>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => {
                          setShowBuilder(true);
                          if (readyDocs[0] && !draftDocId) setDraftDocId(readyDocs[0].id);
                        }}
                        disabled={readyDocs.length === 0}
                        className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-40 cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                        Manual
                      </button>
                      <button
                        onClick={() => setShowSynthetic(true)}
                        disabled={readyDocs.length === 0 || !status?.llm.enabled}
                        className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-3 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-40 cursor-pointer"
                      >
                        <Sparkles className="h-3 w-3" />
                        Synthetic
                      </button>
                    </div>
                  </div>
                  <div className="mt-3 max-h-40 space-y-1.5 overflow-y-auto">
                    {datasets.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-emerald-200 p-4 text-center text-xs text-slate-400">
                        Create a dataset to benchmark Precision@K, Recall@K, and MRR.
                      </div>
                    ) : (
                      datasets.map((ds) => (
                        <div
                          key={ds.id}
                          onClick={() => setSelectedDatasetId(ds.id)}
                          className={`flex cursor-pointer items-center justify-between rounded-2xl border px-3.5 py-2 text-xs transition ${
                            selectedDatasetId === ds.id
                              ? "border-emerald-300 bg-emerald-50 text-emerald-950 font-semibold"
                              : "border-slate-200/80 bg-[#f6f8f4] text-slate-700 hover:border-emerald-200"
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="truncate">{ds.name}</div>
                            <div className="font-mono text-[10px] text-slate-400">
                              {ds.items.length} queries · {ds.source}
                            </div>
                          </div>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteDataset(ds.id);
                            }}
                            className="rounded-full p-1 text-slate-400 hover:bg-rose-100 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>

              {/* Run Config */}
              <div className="nexus-card flex flex-col justify-between rounded-3xl p-5">
                <div className="space-y-3">
                  <h2 className="text-sm font-bold text-slate-900">2. Configure &amp; Run</h2>
                  <div className="flex flex-wrap gap-1.5">
                    {ALL_MODES.map((m) => {
                      const on = runModes.includes(m.id);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => toggleRunMode(m.id)}
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                            on
                              ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                              : "border-slate-200 bg-[#f6f8f4] text-slate-500"
                          }`}
                        >
                          {on && <Check className="h-3 w-3 text-emerald-600" />}
                          {m.label}
                        </button>
                      );
                    })}
                  </div>
                  <div>
                    <label className="block font-mono text-[10px] uppercase text-slate-400">K cutoffs</label>
                    <input
                      type="text"
                      value={ksInput}
                      onChange={(e) => setKsInput(e.target.value)}
                      className="mt-1 w-full rounded-full border border-emerald-200 bg-[#f6f8f4] px-3.5 py-1.5 font-mono text-xs text-slate-900 focus:border-emerald-400 focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>
                <button
                  onClick={handleRunEval}
                  disabled={runningEval || !selectedDatasetId}
                  className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#1f7a5c] px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#176249] disabled:opacity-40 cursor-pointer"
                >
                  {runningEval ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                  {runningEval ? "Evaluating..." : "Run Evaluation"}
                </button>
              </div>

              {/* Recent Runs */}
              <div className="nexus-card rounded-3xl p-5">
                <h2 className="text-sm font-bold text-slate-900">3. Recent Runs</h2>
                <div className="mt-3 max-h-44 space-y-1.5 overflow-y-auto">
                  {runs.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-400">No runs yet.</div>
                  ) : (
                    runs.map((r) => (
                      <div
                        key={r.id}
                        onClick={() => openRun(r.id)}
                        className={`flex cursor-pointer items-center justify-between rounded-2xl border px-3.5 py-2 text-xs transition ${
                          selectedRun?.id === r.id
                            ? "border-emerald-300 bg-emerald-50 text-emerald-950 font-semibold"
                            : "border-slate-200/80 bg-[#f6f8f4] text-slate-700 hover:border-emerald-200"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="truncate">{r.config.dataset_name || "Eval Run"}</div>
                          <div className="font-mono text-[10px] text-slate-400">
                            {r.config.num_queries}q · {formatMs(r.duration_ms)} · {formatRelative(r.created_at)}
                          </div>
                        </div>
                        <span className="font-mono text-[11px] font-bold text-emerald-600">
                          MRR{" "}
                          {(
                            r.metrics.hybrid_rerank?.mrr ??
                            r.metrics.hybrid?.mrr ??
                            Object.values(r.metrics)[0]?.mrr ??
                            0
                          ).toFixed(2)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            {loadingRun ? (
              <div className="flex items-center justify-center py-16 text-xs text-slate-500">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-emerald-500" />
                Loading evaluation run...
              </div>
            ) : selectedRun ? (
              <div className="space-y-6">
                <div className="nexus-card rounded-3xl p-6">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        Retrieval Quality Comparison — {selectedRun.config.dataset_name}
                      </h3>
                      <p className="text-xs text-slate-500">
                        {selectedRun.config.num_queries} queries · K = [{selectedRun.config.ks.join(", ")}] ·{" "}
                        {formatMs(selectedRun.duration_ms)}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-3 text-xs">
                      {ALL_MODES.filter((m) => selectedRun.metrics[m.id]).map((m) => (
                        <div key={m.id} className="flex items-center gap-1.5">
                          <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: m.bar }} />
                          <span className="text-slate-600">{m.label}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                    {[
                      { key: "mrr", label: "MRR (Mean Reciprocal Rank)" },
                      {
                        key: `precision@${selectedRun.config.ks.includes(3) ? 3 : selectedRun.config.ks[0]}`,
                        label: `Precision@${selectedRun.config.ks.includes(3) ? 3 : selectedRun.config.ks[0]}`,
                      },
                      {
                        key: `recall@${selectedRun.config.ks.includes(5) ? 5 : selectedRun.config.ks[selectedRun.config.ks.length - 1]}`,
                        label: `Recall@${selectedRun.config.ks.includes(5) ? 5 : selectedRun.config.ks[selectedRun.config.ks.length - 1]}`,
                      },
                    ].map((metric) => (
                      <div key={metric.key} className="rounded-2xl bg-[#f6f8f4] p-4">
                        <div className="mb-3 font-mono text-xs font-semibold text-slate-700">{metric.label}</div>
                        <div className="space-y-2.5">
                          {ALL_MODES.filter((m) => selectedRun.metrics[m.id]).map((m) => {
                            const val = selectedRun.metrics[m.id]?.[metric.key] ?? 0;
                            return (
                              <div key={m.id}>
                                <div className="mb-1 flex justify-between font-mono text-[11px]">
                                  <span className="text-slate-500">{m.label}</span>
                                  <span className="font-semibold text-slate-900">{(val * 100).toFixed(1)}%</span>
                                </div>
                                <div className="h-2 w-full overflow-hidden rounded-full bg-emerald-100/80">
                                  <div
                                    className="h-full rounded-full transition-all duration-500"
                                    style={{ width: `${Math.max(2, val * 100)}%`, backgroundColor: m.bar }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="nexus-card overflow-hidden rounded-3xl">
                  <div className="border-b border-emerald-100 px-5 py-3.5 text-xs font-bold uppercase tracking-wider text-slate-600">
                    Detailed Metric Matrix
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left font-mono text-xs">
                      <thead>
                        <tr className="border-b border-emerald-100 bg-[#f6f9f4] text-[11px] text-slate-500">
                          <th className="px-4 py-3">Mode</th>
                          <th className="px-4 py-3 text-right">MRR</th>
                          {selectedRun.config.ks.map((k) => (
                            <React.Fragment key={k}>
                              <th className="px-3 py-3 text-right">P@{k}</th>
                              <th className="px-3 py-3 text-right">R@{k}</th>
                              <th className="px-3 py-3 text-right">nDCG@{k}</th>
                            </React.Fragment>
                          ))}
                          <th className="px-4 py-3 text-right">Avg Latency</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-emerald-100/70">
                        {Object.entries(selectedRun.metrics).map(([modeId, vals]) => {
                          const meta = ALL_MODES.find((m) => m.id === modeId);
                          return (
                            <tr key={modeId} className="hover:bg-[#f3f8f2]">
                              <td className={`px-4 py-3 font-bold ${meta?.color || "text-slate-800"}`}>
                                {meta?.label || modeId}
                              </td>
                              <td className="px-4 py-3 text-right font-semibold text-slate-900">
                                {(vals.mrr ?? 0).toFixed(3)}
                              </td>
                              {selectedRun.config.ks.map((k) => (
                                <React.Fragment key={k}>
                                  <td className="px-3 py-3 text-right text-slate-700">
                                    {(vals[`precision@${k}`] ?? 0).toFixed(3)}
                                  </td>
                                  <td className="px-3 py-3 text-right text-slate-700">
                                    {(vals[`recall@${k}`] ?? 0).toFixed(3)}
                                  </td>
                                  <td className="px-3 py-3 text-right text-slate-500">
                                    {(vals[`ndcg@${k}`] ?? 0).toFixed(3)}
                                  </td>
                                </React.Fragment>
                              ))}
                              <td className="px-4 py-3 text-right text-slate-500">{formatMs(vals.latency_ms_avg)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="nexus-card overflow-hidden rounded-3xl">
                  <div className="border-b border-emerald-100 px-5 py-3.5 text-xs font-bold uppercase tracking-wider text-slate-600">
                    Per-Query Rank Breakdown
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-emerald-100 bg-[#f6f9f4] font-mono text-[11px] text-slate-500">
                          <th className="px-4 py-3">Query</th>
                          {selectedRun.config.modes.map((m) => (
                            <th key={m} className="px-4 py-3 text-right">
                              {m} (Rank / RR)
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-emerald-100/70">
                        {selectedRun.per_query.map((pq, idx) => (
                          <tr key={idx} className="hover:bg-[#f3f8f2]">
                            <td className="max-w-md px-4 py-3 font-medium text-slate-800">{pq.query}</td>
                            {selectedRun.config.modes.map((m) => {
                              const r = pq.results[m];
                              const rank = r?.first_relevant_rank;
                              return (
                                <td key={m} className="px-4 py-3 text-right font-mono">
                                  {rank ? (
                                    <span className={rank === 1 ? "font-bold text-emerald-600" : "text-emerald-600"}>
                                      #{rank} ({(r.reciprocal_rank ?? 0).toFixed(2)})
                                    </span>
                                  ) : (
                                    <span className="text-rose-500">miss</span>
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            ) : (
              <div className="nexus-card flex flex-col items-center justify-center rounded-3xl py-16 text-center">
                <FlaskConical className="h-8 w-8 text-emerald-300" />
                <p className="mt-3 text-sm font-semibold text-slate-700">No evaluation results selected</p>
                <p className="mt-1 max-w-md text-xs text-slate-500">
                  Create a benchmark dataset above and click Run Evaluation to compare Semantic, BM25, Hybrid RRF, and
                  Cross-Encoder Reranking.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Manual Dataset Builder Modal */}
      {showBuilder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-xs"
          onClick={() => setShowBuilder(false)}
        >
          <div
            className="flex max-h-[88vh] w-full max-w-3xl flex-col rounded-3xl border border-emerald-100 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-emerald-100 px-6 py-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">Create Evaluation Dataset</h3>
                <p className="text-xs text-slate-500">Pair test queries with ground-truth relevant chunks.</p>
              </div>
              <button
                onClick={() => setShowBuilder(false)}
                className="rounded-full p-1 text-slate-400 hover:bg-emerald-50 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto p-6">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Dataset Name</label>
                <input
                  type="text"
                  value={dsName}
                  onChange={(e) => setDsName(e.target.value)}
                  placeholder="e.g. Policy & Finance Benchmark"
                  className="mt-1.5 w-full rounded-xl border border-emerald-200 bg-[#f6f8f4] px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-400 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="space-y-3 rounded-2xl border border-emerald-100 bg-[#f7faf5] p-4">
                <div className="text-xs font-bold text-emerald-700">Add Benchmark Query</div>
                <input
                  type="text"
                  value={draftQuery}
                  onChange={(e) => setDraftQuery(e.target.value)}
                  placeholder="Test question..."
                  className="w-full rounded-xl border border-emerald-200 bg-white px-3.5 py-2 text-xs text-slate-900 focus:border-emerald-400 focus:outline-none"
                />

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <CustomSelect
                    value={draftDocId}
                    placeholder="Choose document..."
                    widthClass="w-full"
                    options={readyDocs.map((d) => ({
                      value: d.id,
                      label: d.filename,
                      sublabel: `${d.num_chunks} chunks · ${d.num_pages} pages`,
                    }))}
                    onChange={(id) => setDraftDocId(String(id))}
                  />
                  <input
                    type="text"
                    value={draftChunkSearch}
                    onChange={(e) => setDraftChunkSearch(e.target.value)}
                    placeholder="Filter chunks by keyword..."
                    className="rounded-full border border-emerald-200 bg-white px-3.5 py-1.5 text-xs text-slate-900 focus:border-emerald-400 focus:outline-none"
                  />
                </div>

                <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
                  {draftChunks.map((c) => {
                    const checked = draftSelectedChunkIds.includes(c.id);
                    return (
                      <label
                        key={c.id}
                        className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-2.5 text-xs transition ${
                          checked ? "border-emerald-300 bg-emerald-50 text-slate-900" : "border-slate-200 bg-white text-slate-700"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setDraftSelectedChunkIds((prev) =>
                              prev.includes(c.id) ? prev.filter((x) => x !== c.id) : [...prev, c.id]
                            )
                          }
                          className="mt-0.5 accent-emerald-500"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="font-mono text-[10px] font-semibold text-emerald-600">
                            Chunk #{c.chunk_index} · Page {c.page_number}
                          </div>
                          <div className="mt-0.5 line-clamp-2 text-slate-600">{c.content}</div>
                        </div>
                      </label>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={addDraftItem}
                  disabled={!draftQuery.trim() || draftSelectedChunkIds.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-200 disabled:opacity-40 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Query ({draftSelectedChunkIds.length} chunk{draftSelectedChunkIds.length === 1 ? "" : "s"})
                </button>
              </div>

              {dsItems.length > 0 && (
                <div className="space-y-2">
                  <div className="font-mono text-[11px] uppercase text-slate-400">Queued Items ({dsItems.length})</div>
                  {dsItems.map((it, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between rounded-2xl border border-emerald-100 bg-[#f6f8f4] px-3.5 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-medium text-slate-800">{it.query}</div>
                        <div className="font-mono text-[10px] text-slate-400">
                          {it.relevant_chunk_ids.length} relevant chunk(s)
                        </div>
                      </div>
                      <button
                        onClick={() => setDsItems((prev) => prev.filter((_, i) => i !== idx))}
                        className="rounded-full p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 border-t border-emerald-100 px-6 py-4">
              <button
                onClick={() => setShowBuilder(false)}
                className="rounded-full border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleCreateDataset}
                disabled={savingDs || !dsName.trim() || dsItems.length === 0}
                className="rounded-full bg-[#1f7a5c] px-5 py-2 text-xs font-semibold text-white hover:bg-[#176249] disabled:opacity-40 cursor-pointer"
              >
                {savingDs ? "Saving..." : `Save Dataset (${dsItems.length})`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Synthetic Dataset Modal */}
      {showSynthetic && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-xs"
          onClick={() => setShowSynthetic(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl border border-emerald-100 bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Generate Synthetic Benchmark</h3>
              <button
                onClick={() => setShowSynthetic(false)}
                className="rounded-full p-1 text-slate-400 hover:bg-emerald-50 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleGenerateSynthetic} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Dataset Name</label>
                <input
                  type="text"
                  value={synName}
                  onChange={(e) => setSynName(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-emerald-200 bg-[#f6f8f4] px-3.5 py-2 text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Number of Questions</label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={synCount}
                  onChange={(e) => setSynCount(Number(e.target.value) || 10)}
                  className="mt-1.5 w-full rounded-xl border border-emerald-200 bg-[#f6f8f4] px-3.5 py-2 font-mono text-sm text-slate-900"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSynthetic(false)}
                  className="rounded-full border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={generatingSyn}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#1f7a5c] px-5 py-2 text-xs font-semibold text-white hover:bg-[#176249] disabled:opacity-50 cursor-pointer"
                >
                  {generatingSyn && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {generatingSyn ? "Generating..." : "Generate"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
