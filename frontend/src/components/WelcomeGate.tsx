"use client";

import React from "react";
import { ArrowRight, BookOpen, Cpu, FileText, FlaskConical, Rocket } from "lucide-react";
import type { SystemStats } from "@/lib/types";

interface WelcomeGateProps {
  stats: SystemStats | null;
  onDiveIn: () => void;
  onLearnAbout: () => void;
}

export function WelcomeGate({ stats, onDiveIn, onLearnAbout }: WelcomeGateProps) {
  return (
    <div className="nexus-hero-bg relative flex min-h-screen w-full flex-col items-center justify-center overflow-hidden px-5 py-10 pb-16 lg:px-12">
      {/* Background contour lines */}
      <svg
        className="animate-float-slow pointer-events-none absolute -left-24 -top-24 h-[440px] w-[440px] opacity-22"
        viewBox="0 0 400 400"
        fill="none"
      >
        <circle cx="150" cy="150" r="110" stroke="white" strokeWidth="1.2" />
        <circle cx="150" cy="150" r="145" stroke="white" strokeWidth="1" />
        <circle cx="150" cy="150" r="180" stroke="white" strokeWidth="0.9" />
      </svg>
      <svg
        className="animate-float-reverse pointer-events-none absolute -bottom-24 -right-16 h-[520px] w-[520px] opacity-22"
        viewBox="0 0 500 500"
        fill="none"
      >
        <path d="M60 440 C 120 280, 260 220, 440 160" stroke="white" strokeWidth="1.2" />
        <ellipse cx="360" cy="310" rx="140" ry="190" transform="rotate(-25 360 310)" stroke="white" strokeWidth="1" />
      </svg>

      <div className="relative z-10 mx-auto w-full max-w-5xl space-y-8">
        {/* Hero Heading */}
        <div className="animate-fade-up text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/30 bg-[#12261e]/40 px-4 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-amber-200 backdrop-blur-md">
            Document Intelligence &amp; Hybrid RAG
          </div>
          <h1 className="mt-4 font-display text-5xl font-extrabold tracking-tight text-white sm:text-6xl">
            NEXUS
          </h1>
          <p className="mx-auto mt-3 max-w-2xl text-sm leading-relaxed text-white/90 sm:text-base">
            Upload documents, ask natural-language questions, verify grounded page citations, and benchmark retrieval
            accuracy across semantic, lexical, hybrid, and reranked pipelines.
          </p>
        </div>

        {/* Two Major Choice Cards */}
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {/* Option 1: Dive Right Into It */}
          <button
            type="button"
            onClick={onDiveIn}
            className="animate-fade-up anim-delay-1 group flex flex-col justify-between rounded-[30px] bg-white/98 p-7 text-left shadow-[0_26px_65px_rgba(20,54,40,0.22)] transition hover:-translate-y-1.5 hover:shadow-[0_32px_75px_rgba(20,54,40,0.28)] cursor-pointer sm:p-8"
          >
            <div>
              <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700 transition group-hover:scale-105">
                <Rocket className="h-6 w-6" />
              </div>
              <h2 className="mt-5 font-display text-2xl font-bold text-slate-900 sm:text-3xl">
                Dive Right Into It
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Open the live workspace immediately — browse your knowledge base, select documents &amp; Top-K, and ask
                questions with Local AI or Cloud LLM.
              </p>

              {stats && (
                <div className="mt-5 flex flex-wrap gap-2 font-mono text-[11px]">
                  <span className="rounded-full bg-emerald-50 px-3 py-1 font-semibold text-emerald-800">
                    {stats.documents} indexed docs
                  </span>
                  <span className="rounded-full bg-amber-50 px-3 py-1 font-semibold text-amber-800">
                    {stats.chunks} chunks ready
                  </span>
                </div>
              )}
            </div>

            <div className="mt-7 flex items-center justify-between rounded-full bg-[#1f7a5c] px-5 py-3 text-sm font-semibold text-white shadow-[0_10px_24px_rgba(31,122,92,0.32)] transition group-hover:bg-[#176249]">
              <span>Open Workspace</span>
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </div>
          </button>

          {/* Option 2: About the Project / Learn How to Use It */}
          <button
            type="button"
            onClick={onLearnAbout}
            className="animate-fade-up anim-delay-2 group flex flex-col justify-between rounded-[30px] border border-white/30 bg-[#12261e]/55 p-7 text-left text-white shadow-[0_26px_65px_rgba(16,42,32,0.26)] backdrop-blur-md transition hover:-translate-y-1.5 hover:bg-[#12261e]/68 cursor-pointer sm:p-8"
          >
            <div>
              <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-200/40 bg-amber-300/20 text-amber-200 transition group-hover:scale-105">
                <BookOpen className="h-6 w-6" />
              </div>
              <h2 className="mt-5 font-display text-2xl font-bold text-white sm:text-3xl">
                About the Project
              </h2>
              <p className="mt-1 text-sm font-semibold text-amber-200">
                Learn How to Use It
              </p>
              <p className="mt-2 text-sm leading-relaxed text-white/85">
                New here? Explore what every term means — Cloud LLM vs. Local AI, Hybrid + Rerank, RRF, Semantic, and
                BM25 — plus a step-by-step guide on how to operate NEXUS.
              </p>

              <div className="mt-5 flex flex-wrap gap-2 font-mono text-[11px]">
                <span className="inline-flex items-center gap-1 rounded-full bg-white/14 px-3 py-1 text-white/90">
                  <Cpu className="h-3 w-3 text-amber-200" />
                  What Is What
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-white/14 px-3 py-1 text-white/90">
                  <FileText className="h-3 w-3 text-emerald-200" />
                  How to Operate
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-white/14 px-3 py-1 text-white/90">
                  <FlaskConical className="h-3 w-3 text-amber-200" />
                  Metrics Guide
                </span>
              </div>
            </div>

            <div className="mt-7 flex items-center justify-between rounded-full bg-amber-400 px-5 py-3 text-sm font-bold text-slate-900 shadow-[0_10px_24px_rgba(245,158,11,0.3)] transition group-hover:bg-amber-300">
              <span>Explore Guide &amp; Terminologies</span>
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </div>
          </button>
        </div>
      </div>
    </div>
  );
}
