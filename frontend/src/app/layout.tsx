import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "NEXUS — Knowledge Intelligence",
  description:
    "Document intelligence platform with hybrid semantic + BM25 search, cross-encoder reranking, local MMR summarization, and retrieval evaluation.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600&family=Outfit:wght@500;600;700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-full nexus-backdrop text-[#1a211d] selection:bg-emerald-200 selection:text-emerald-950">
        {children}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed bottom-2.5 right-3.5 z-40 select-none rounded-full border border-white/30 bg-slate-900/25 px-3 py-1 font-display text-[11px] font-medium tracking-wide text-white/85 backdrop-blur-sm"
        >
          Sia Kapila
        </div>
      </body>
    </html>
  );
}
