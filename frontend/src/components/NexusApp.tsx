"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Database,
  FileText,
  FlaskConical,
  Home,
  Loader2,
  Plus,
  X,
} from "lucide-react";
import { api, API_BASE } from "@/lib/api";
import type { DocumentItem, KnowledgeBase, SystemStats, SystemStatus } from "@/lib/types";
import { AboutView } from "./AboutView";
import { DocumentsView } from "./DocumentsView";
import { EvaluationLabView } from "./EvaluationLabView";
import { LandingPage } from "./LandingPage";
import { OverviewView } from "./OverviewView";
import { WelcomeGate } from "./WelcomeGate";
import { CustomSelect } from "./ui/Dropdown";

type ViewId = "welcome" | "home" | "documents" | "eval" | "overview" | "about";

interface Toast {
  id: number;
  kind: "error" | "success";
  text: string;
}

export function NexusApp() {
  const [view, setView] = useState<ViewId>("welcome");

  const [booting, setBooting] = useState(true);
  const [backendOnline, setBackendOnline] = useState<boolean | null>(null);
  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [stats, setStats] = useState<SystemStats | null>(null);
  const [kbs, setKbs] = useState<KnowledgeBase[]>([]);
  const [activeKbId, setActiveKbId] = useState<string | null>(null);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [docsLoading, setDocsLoading] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);

  // Quick Create KB Modal
  const [showNewKbModal, setShowNewKbModal] = useState(false);
  const [newKbName, setNewKbName] = useState("");
  const [newKbDesc, setNewKbDesc] = useState("");
  const [creatingKb, setCreatingKb] = useState(false);

  const pushToast = useCallback((kind: "error" | "success", text: string) => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev.slice(-3), { id, kind, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const onError = useCallback((msg: string) => pushToast("error", msg), [pushToast]);
  const onSuccess = useCallback((msg: string) => pushToast("success", msg), [pushToast]);

  const refreshGlobal = useCallback(async () => {
    try {
      const [st, sta, kbList] = await Promise.all([api.status(), api.stats(), api.listKBs()]);
      setStatus(st);
      setStats(sta);
      setKbs(kbList);
      setBackendOnline(true);
      setActiveKbId((prev) => {
        if (prev && kbList.some((k) => k.id === prev)) return prev;
        return kbList[0]?.id ?? null;
      });
    } catch {
      setBackendOnline(false);
    } finally {
      setBooting(false);
    }
  }, []);

  const refreshDocuments = useCallback(
    async (kbId?: string | null) => {
      const target = kbId ?? activeKbId;
      if (!target) {
        setDocuments([]);
        return;
      }
      setDocsLoading(true);
      try {
        const [docs, kbList, sta] = await Promise.all([
          api.listDocuments(target),
          api.listKBs(),
          api.stats(),
        ]);
        setDocuments(docs);
        setKbs(kbList);
        setStats(sta);
      } catch (err) {
        onError(err instanceof Error ? err.message : "Failed to load documents");
      } finally {
        setDocsLoading(false);
      }
    },
    [activeKbId, onError]
  );

  useEffect(() => {
    refreshGlobal();
  }, [refreshGlobal]);

  useEffect(() => {
    if (activeKbId) refreshDocuments(activeKbId);
    else setDocuments([]);
  }, [activeKbId, refreshDocuments]);

  const activeKb = kbs.find((k) => k.id === activeKbId) || null;

  const handleCreateKb = async (name: string, description: string) => {
    try {
      const created = await api.createKB({ name, description });
      await refreshGlobal();
      setActiveKbId(created.id);
      onSuccess(`Created knowledge base "${created.name}".`);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to create knowledge base");
    }
  };

  const handleQuickCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKbName.trim()) return;
    setCreatingKb(true);
    try {
      await handleCreateKb(newKbName.trim(), newKbDesc.trim());
      setNewKbName("");
      setNewKbDesc("");
      setShowNewKbModal(false);
    } finally {
      setCreatingKb(false);
    }
  };

  const handleUpdateKb = async (id: string, name: string, description: string) => {
    try {
      await api.updateKB(id, { name, description });
      await refreshGlobal();
      onSuccess("Updated knowledge base.");
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to update knowledge base");
    }
  };

  const handleDeleteKb = async (id: string) => {
    try {
      await api.deleteKB(id);
      await refreshGlobal();
      onSuccess("Deleted knowledge base.");
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to delete knowledge base");
    }
  };

  if (view === "welcome") {
    return (
      <WelcomeGate
        stats={stats}
        onDiveIn={() => setView("home")}
        onLearnAbout={() => setView("about")}
      />
    );
  }

  if (view === "home") {
    return (
      <>
        <LandingPage
          kbs={kbs}
          activeKbId={activeKbId}
          documents={documents}
          docsLoading={docsLoading}
          stats={stats}
          status={status}
          onSelectKb={(id) => setActiveKbId(id)}
          onOpenNewKb={() => setShowNewKbModal(true)}
          onOpenWelcome={() => setView("welcome")}
          onError={onError}
          onEnter={(targetView, kbId) => {
            if (kbId) setActiveKbId(kbId);
            setView(targetView);
          }}
        />
        {showNewKbModal && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-xs"
            onClick={() => setShowNewKbModal(false)}
          >
            <div
              className="w-full max-w-md rounded-3xl border border-emerald-100 bg-white p-6 shadow-[0_24px_60px_rgba(24,58,44,0.2)]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900">New Knowledge Base</h3>
                <button
                  onClick={() => setShowNewKbModal(false)}
                  className="rounded-full p-1 text-slate-400 hover:bg-emerald-50 hover:text-slate-700 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <form onSubmit={handleQuickCreateSubmit} className="mt-5 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Name</label>
                  <input
                    type="text"
                    required
                    maxLength={200}
                    value={newKbName}
                    onChange={(e) => setNewKbName(e.target.value)}
                    placeholder="e.g. ML Project Reports"
                    className="mt-1.5 w-full rounded-xl border border-emerald-200 bg-[#f6f8f4] px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-400 focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Description</label>
                  <textarea
                    rows={3}
                    maxLength={2000}
                    value={newKbDesc}
                    onChange={(e) => setNewKbDesc(e.target.value)}
                    placeholder="Optional description"
                    className="mt-1.5 w-full rounded-xl border border-emerald-200 bg-[#f6f8f4] px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-400 focus:bg-white focus:outline-none"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowNewKbModal(false)}
                    className="rounded-full border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={creatingKb || !newKbName.trim()}
                    className="rounded-full bg-[#1f7a5c] px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#176249] disabled:opacity-50 cursor-pointer"
                  >
                    {creatingKb ? "Creating..." : "Create"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </>
    );
  }

  const isMetricsSection = view === "overview" || view === "eval";

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden nexus-backdrop">
      {/* Clean White Top Bar: Home + KB + Chat/Docs (Left) | Separate Metrics Section (Right) */}
      <header className="z-30 flex flex-wrap items-center justify-between gap-3 border-b border-emerald-100 bg-white/95 px-4 py-2.5 shadow-[0_2px_14px_rgba(24,58,44,0.04)] backdrop-blur-md lg:px-6">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setView("home")}
            className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3.5 py-1.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-100 cursor-pointer"
            title="Back to opening page"
          >
            <Home className="h-3.5 w-3.5" />
            Home
          </button>

          <CustomSelect
            value={activeKbId || ""}
            placeholder="Select Knowledge Base"
            icon={<Database className="h-3.5 w-3.5 text-emerald-500" />}
            widthClass="w-72"
            options={kbs.map((k) => ({
              value: k.id,
              label: k.name,
              sublabel: `${k.document_count} docs · ${k.chunk_count} chunks · ${k.total_pages} pages`,
            }))}
            onChange={(id) => setActiveKbId(id || null)}
            footerAction={{
              label: "New Knowledge Base",
              icon: <Plus className="h-3.5 w-3.5" />,
              onClick: () => setShowNewKbModal(true),
            }}
          />

          <div className="hidden h-5 w-px bg-emerald-100 sm:block" />

          <nav className="flex items-center gap-1.5" aria-label="Workspace">
            <button
              type="button"
              onClick={() => setView("documents")}
              className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-semibold transition cursor-pointer ${
                view === "documents"
                  ? "bg-[#1f7a5c] text-white shadow-[0_6px_16px_rgba(31,122,92,0.32)]"
                  : "text-slate-600 hover:bg-emerald-50 hover:text-slate-900"
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              Documents
              {activeKb && activeKb.document_count > 0 && (
                <span
                  className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                    view === "documents" ? "bg-white/25 text-white" : "bg-emerald-100 text-emerald-700"
                  }`}
                >
                  {activeKb.document_count}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setView("about")}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                view === "about"
                  ? "bg-amber-400 text-slate-900 shadow-xs"
                  : "text-slate-600 hover:bg-amber-50 hover:text-slate-900"
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              About Project
            </button>
          </nav>
        </div>

        {/* Right: Completely Separate Metrics & Evaluation Section */}
        <div
          className={`flex items-center gap-1 rounded-full border p-1 transition ${
            isMetricsSection
              ? "border-emerald-300 bg-emerald-50"
              : "border-emerald-200/80 bg-emerald-50/50"
          }`}
          aria-label="Metrics and Evaluation"
        >
          <span className="hidden px-2.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-700 md:inline">
            Metrics
          </span>
          <button
            type="button"
            onClick={() => setView("overview")}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition cursor-pointer ${
              view === "overview"
                ? "bg-emerald-600 text-white shadow-xs"
                : "text-emerald-900 hover:bg-white"
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5" />
            Overview
          </button>
          <button
            type="button"
            onClick={() => setView("eval")}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition cursor-pointer ${
              view === "eval"
                ? "bg-emerald-600 text-white shadow-xs"
                : "text-emerald-900 hover:bg-white"
            }`}
          >
            <FlaskConical className="h-3.5 w-3.5" />
            Search &amp; Eval
          </button>
        </div>
      </header>

      {/* Offline Banner */}
      {backendOnline === false && (
        <div className="flex items-center justify-between gap-3 border-b border-rose-200 bg-rose-50 px-6 py-2 text-xs text-rose-800">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-500" />
            <span>
              Cannot reach backend at <code className="font-mono">{API_BASE}</code>. Start the FastAPI server and retry.
            </span>
          </div>
          <button
            onClick={refreshGlobal}
            className="rounded-full bg-rose-600 px-3 py-1 font-semibold text-white hover:bg-rose-700 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Main Workspace */}
      <main key={view} className="animate-fade-in min-h-0 flex-1 overflow-hidden">
        {booting ? (
          <div className="flex h-full items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
            Loading workspace...
          </div>
        ) : view === "overview" ? (
          <OverviewView
            kbs={kbs}
            activeKbId={activeKbId}
            stats={stats}
            status={status}
            onSelectKb={(id, goTo) => {
              setActiveKbId(id);
              if (goTo === "chat") setView("home");
              else if (goTo) setView(goTo);
            }}
            onCreateKb={handleCreateKb}
            onUpdateKb={handleUpdateKb}
            onDeleteKb={handleDeleteKb}
          />
        ) : view === "about" ? (
          <AboutView onNavigate={(target) => setView(target)} />
        ) : view === "documents" ? (
          <DocumentsView
            kb={activeKb}
            documents={documents}
            loading={docsLoading}
            onRefresh={() => refreshDocuments(activeKbId)}
            onError={onError}
            onSuccess={onSuccess}
          />
        ) : (
          <EvaluationLabView
            kb={activeKb}
            documents={documents}
            status={status}
            onError={onError}
            onSuccess={onSuccess}
          />
        )}
      </main>

      {/* Quick Create KB Modal */}
      {showNewKbModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-xs"
          onClick={() => setShowNewKbModal(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl border border-emerald-100 bg-white p-6 shadow-[0_24px_60px_rgba(24,58,44,0.2)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">New Knowledge Base</h3>
              <button
                onClick={() => setShowNewKbModal(false)}
                className="rounded-full p-1 text-slate-400 hover:bg-emerald-50 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleQuickCreateSubmit} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Name</label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={newKbName}
                  onChange={(e) => setNewKbName(e.target.value)}
                  placeholder="e.g. ML Project Reports"
                  className="mt-1.5 w-full rounded-xl border border-emerald-200 bg-[#f6f8f4] px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-400 focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Description</label>
                <textarea
                  rows={3}
                  maxLength={2000}
                  value={newKbDesc}
                  onChange={(e) => setNewKbDesc(e.target.value)}
                  placeholder="Optional description of what documents belong here"
                  className="mt-1.5 w-full rounded-xl border border-emerald-200 bg-[#f6f8f4] px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-400 focus:bg-white focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewKbModal(false)}
                  className="rounded-full border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingKb || !newKbName.trim()}
                  className="rounded-full bg-[#1f7a5c] px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#176249] disabled:opacity-50 cursor-pointer"
                >
                  {creatingKb ? "Creating..." : "Create"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Toasts */}
      {toasts.length > 0 && (
        <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`animate-pop flex items-center gap-2.5 rounded-2xl border px-4 py-2.5 text-xs font-medium shadow-xl ${
                t.kind === "error"
                  ? "border-rose-200 bg-rose-50 text-rose-800"
                  : "border-emerald-200 bg-white text-slate-800"
              }`}
            >
              {t.kind === "error" ? (
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-500" />
              ) : (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
              )}
              <span>{t.text}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
