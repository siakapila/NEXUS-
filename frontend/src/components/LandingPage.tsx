"use client";

import React from "react";
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  FileText,
  FlaskConical,
  MessageSquare,
  UploadCloud,
} from "lucide-react";
import type { KnowledgeBase, SystemStats } from "@/lib/types";

interface LandingPageProps {
  kbs: KnowledgeBase[];
  stats: SystemStats | null;
  onEnter: (view: "chat" | "documents" | "overview" | "eval", kbId?: string) => void;
}

const HIGHLIGHTS = [
  "Hybrid Semantic + BM25 Search",
  "Local Cross-Encoder + MMR AI",
  "Exact Page & Document Citations",
  "Built-in Precision, Recall & MRR Lab",
];

export function LandingPage({ kbs, stats, onEnter }: LandingPageProps) {
  const primaryKb = kbs[0];

  return (
    <div className="nexus-hero-bg relative flex min-h-screen w-full items-center overflow-hidden px-6 py-8 lg:px-12">
      {/* Background contour lines */}
      <svg
        className="animate-float-slow pointer-events-none absolute -left-24 -top-24 h-[420px] w-[420px] opacity-25"
        viewBox="0 0 400 400"
        fill="none"
      >
        <circle cx="150" cy="150" r="110" stroke="white" strokeWidth="1.2" />
        <circle cx="150" cy="150" r="145" stroke="white" strokeWidth="1" />
        <circle cx="150" cy="150" r="180" stroke="white" strokeWidth="0.9" />
      </svg>
      <svg
        className="animate-float-reverse pointer-events-none absolute -bottom-24 -right-16 h-[520px] w-[520px] opacity-25"
        viewBox="0 0 500 500"
        fill="none"
      >
        <path
          d="M60 440 C 120 280, 260 220, 440 160"
          stroke="white"
          strokeWidth="1.2"
        />
        <path
          d="M110 470 C 170 310, 300 250, 470 190"
          stroke="white"
          strokeWidth="1"
        />
        <ellipse cx="360" cy="310" rx="140" ry="190" transform="rotate(-25 360 310)" stroke="white" strokeWidth="1" />
        <ellipse cx="360" cy="310" rx="100" ry="145" transform="rotate(-25 360 310)" stroke="white" strokeWidth="0.9" />
      </svg>

      <div className="relative z-10 grid w-full grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-10">
        {/* Preview cards */}
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-stretch lg:col-span-7">
          {/* Card 1: Knowledge Base & Corpus Preview */}
          <div className="animate-fade-up anim-delay-1 flex w-full flex-col justify-between rounded-[28px] bg-white p-7 shadow-[0_24px_60px_rgba(24,62,46,0.18)] transition hover:-translate-y-1 sm:w-[48%]">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">Your Library</span>
                <span className="rounded-full bg-emerald-50 px-3 py-0.5 text-[11px] font-semibold text-emerald-700">
                  {stats?.documents ?? 0} Docs
                </span>
              </div>

              <div className="mt-4 space-y-2.5">
                {kbs.length === 0 ? (
                  <div className="rounded-2xl bg-amber-50/80 p-4 text-xs text-slate-600">
                    Create your first knowledge base and drop PDFs or DOCX files to begin.
                  </div>
                ) : (
                  kbs.slice(0, 4).map((kb) => (
                    <button
                      key={kb.id}
                      type="button"
                      onClick={() => onEnter("chat", kb.id)}
                      className="flex w-full items-center justify-between rounded-2xl bg-gradient-to-r from-[#fef9e7] via-[#f4fbf6] to-[#fdf4f8] p-3.5 text-left transition hover:brightness-95 cursor-pointer"
                    >
                      <div className="min-w-0 pr-2">
                        <div className="truncate text-xs font-semibold text-slate-800">{kb.name}</div>
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          {kb.document_count} files · {kb.chunk_count} chunks
                        </div>
                      </div>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    </button>
                  ))
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => onEnter("documents", primaryKb?.id)}
              className="mt-6 flex w-full items-center justify-center gap-2 rounded-full bg-amber-400 py-3 text-xs font-bold text-slate-900 shadow-[0_8px_20px_rgba(245,158,11,0.28)] transition hover:bg-amber-300 cursor-pointer"
            >
              <UploadCloud className="h-4 w-4" />
              Upload Documents
            </button>
          </div>

          {/* Card 2: Main Elevated Answer Preview Card */}
          <div className="animate-fade-up anim-delay-2 flex w-full flex-col justify-between rounded-[32px] bg-white p-7 shadow-[0_28px_70px_rgba(24,62,46,0.22)] transition hover:-translate-y-1 sm:w-[52%]">
            <div>
              <div className="rounded-2xl bg-gradient-to-br from-[#fef3c7] via-[#e4f5ea] to-[#d9f0e2] p-6">
                <div className="flex items-center justify-between text-[11px] font-semibold text-emerald-800">
                  <span>Grounded Answer</span>
                  <span className="rounded-full bg-white/90 px-2.5 py-0.5 text-[10px] text-emerald-700">Local AI · MMR</span>
                </div>
                <p className="mt-3 text-base font-bold leading-snug text-slate-900">
                  Ask natural questions across all your PDFs, Word docs, and notes.
                </p>
                <p className="mt-2 text-xs leading-relaxed text-slate-600">
                  Every response highlights exact source chunks, page numbers, and reranker confidence scores.
                </p>
                <div className="mt-4 flex flex-wrap gap-1.5">
                  <span className="rounded-full bg-white px-2.5 py-1 text-[10px] font-semibold text-emerald-700 shadow-xs">
                    [1] Page 2 · 0.94
                  </span>
                  <span className="rounded-full bg-white px-2.5 py-1 text-[10px] font-semibold text-amber-700 shadow-xs">
                    {stats?.chunks ?? 0} Indexed Chunks
                  </span>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2.5 text-center">
                <div className="rounded-2xl bg-amber-50 py-3">
                  <div className="text-lg font-bold text-slate-900">{stats?.documents ?? 0}</div>
                  <div className="text-[10px] font-semibold text-amber-800">Docs</div>
                </div>
                <div className="rounded-2xl bg-emerald-50 py-3">
                  <div className="text-lg font-bold text-slate-900">{stats?.pages ?? 0}</div>
                  <div className="text-[10px] font-semibold text-emerald-800">Pages</div>
                </div>
                <div className="rounded-2xl bg-lime-50 py-3">
                  <div className="text-lg font-bold text-slate-900">{stats?.eval_runs ?? 0}</div>
                  <div className="text-[10px] font-semibold text-lime-800">Evals</div>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onEnter("chat", primaryKb?.id)}
              className="mt-6 flex w-full items-center justify-center gap-2 rounded-full bg-[#1f7a5c] py-3 text-sm font-semibold text-white shadow-[0_10px_24px_rgba(31,122,92,0.35)] transition hover:bg-[#176249] cursor-pointer"
            >
              <MessageSquare className="h-4 w-4" />
              Start Asking Questions
            </button>
          </div>
        </div>

        {/* Hero copy & navigation */}
        <div className="animate-fade-up anim-delay-3 space-y-6 text-white lg:col-span-5">
          <div>
            <div className="inline-block rounded-3xl bg-white/18 px-6 py-4 backdrop-blur-md">
              <h1 className="text-4xl font-extrabold tracking-tight text-white sm:text-5xl">NEXUS</h1>
              <p className="mt-1 text-base font-medium text-white/90">Document Intelligence Workspace</p>
            </div>
          </div>

          <div className="rounded-3xl border border-white/25 bg-white/16 p-6 backdrop-blur-md">
            <ul className="space-y-3.5">
              {HIGHLIGHTS.map((item) => (
                <li key={item} className="flex items-center gap-3 text-sm font-medium text-white">
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-white" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Super Easy Entry Buttons */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => onEnter("chat", primaryKb?.id)}
              className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-semibold text-emerald-800 shadow-[0_12px_30px_rgba(20,58,42,0.18)] transition hover:bg-amber-50 cursor-pointer"
            >
              Open Chat
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onEnter("documents", primaryKb?.id)}
              className="inline-flex items-center gap-2 rounded-full border border-white/40 bg-white/15 px-5 py-3 text-sm font-medium text-white backdrop-blur-md transition hover:bg-white/25 cursor-pointer"
            >
              <FileText className="h-4 w-4" />
              Documents
            </button>
            <button
              type="button"
              onClick={() => onEnter("eval", primaryKb?.id)}
              className="inline-flex items-center gap-2 rounded-full border border-white/40 bg-white/15 px-5 py-3 text-sm font-medium text-white backdrop-blur-md transition hover:bg-white/25 cursor-pointer"
            >
              <FlaskConical className="h-4 w-4" />
              Metrics &amp; Eval
            </button>
            <button
              type="button"
              onClick={() => onEnter("overview", primaryKb?.id)}
              className="inline-flex items-center gap-2 rounded-full border border-white/30 bg-white/10 px-4 py-3 text-xs font-medium text-white/95 backdrop-blur-md transition hover:bg-white/20 cursor-pointer"
            >
              <BarChart3 className="h-3.5 w-3.5" />
              Overview
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
