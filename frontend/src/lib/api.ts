import type {
  AnswerMode,
  ChatMessage,
  ChatSession,
  ChatSessionDetail,
  ChunkPage,
  DocumentItem,
  EvalDataset,
  EvalDatasetItem,
  EvalRun,
  EvalRunSummary,
  KnowledgeBase,
  RetrievalMode,
  SearchResponse,
  SearchResult,
  SystemStats,
  SystemStatus,
} from "./types";

export const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000").replace(/\/$/, "");

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (typeof data?.detail === "string") detail = data.detail;
      else if (Array.isArray(data?.detail)) detail = data.detail.map((d: { msg?: string }) => d.msg).join(", ");
    } catch {
      const txt = await res.text().catch(() => "");
      if (txt) detail = txt.slice(0, 300);
    }
    throw new ApiError(res.status, detail);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export const api = {
  // System
  health: () => request<{ status: string }>("/api/health"),
  status: () => request<SystemStatus>("/api/system/status"),
  stats: () => request<SystemStats>("/api/stats"),

  // Knowledge Bases
  listKBs: () => request<KnowledgeBase[]>("/api/knowledge-bases"),
  createKB: (body: { name: string; description: string }) =>
    request<KnowledgeBase>("/api/knowledge-bases", { method: "POST", body: JSON.stringify(body) }),
  updateKB: (id: string, body: { name?: string; description?: string }) =>
    request<KnowledgeBase>(`/api/knowledge-bases/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteKB: (id: string) => request<void>(`/api/knowledge-bases/${id}`, { method: "DELETE" }),

  // Documents & Chunks
  listDocuments: (kbId: string) => request<DocumentItem[]>(`/api/knowledge-bases/${kbId}/documents`),
  uploadDocuments: (kbId: string, files: File[]) => {
    const fd = new FormData();
    files.forEach((f) => fd.append("files", f));
    return request<DocumentItem[]>(`/api/knowledge-bases/${kbId}/documents`, { method: "POST", body: fd });
  },
  deleteDocument: (docId: string) => request<void>(`/api/documents/${docId}`, { method: "DELETE" }),
  reprocessDocument: (docId: string) => request<DocumentItem>(`/api/documents/${docId}/reprocess`, { method: "POST" }),
  listChunks: (docId: string, params?: { offset?: number; limit?: number; q?: string }) => {
    const sp = new URLSearchParams();
    if (params?.offset) sp.set("offset", String(params.offset));
    if (params?.limit) sp.set("limit", String(params.limit));
    if (params?.q) sp.set("q", params.q);
    const qs = sp.toString();
    return request<ChunkPage>(`/api/documents/${docId}/chunks${qs ? `?${qs}` : ""}`);
  },
  documentFileUrl: (docId: string) => `${API_BASE}/api/documents/${docId}/file`,

  // Search
  search: (
    kbId: string,
    body: {
      query: string;
      mode: RetrievalMode;
      top_k: number;
      document_ids?: string[] | null;
      semantic_weight?: number;
      bm25_weight?: number;
    }
  ) =>
    request<SearchResponse>(`/api/knowledge-bases/${kbId}/search`, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  // Chat Sessions
  listSessions: (kbId: string) => request<ChatSession[]>(`/api/knowledge-bases/${kbId}/sessions`),
  getSession: (sessionId: string) => request<ChatSessionDetail>(`/api/sessions/${sessionId}`),
  deleteSession: (sessionId: string) => request<void>(`/api/sessions/${sessionId}`, { method: "DELETE" }),

  // Evaluation
  listEvalDatasets: (kbId: string) => request<EvalDataset[]>(`/api/knowledge-bases/${kbId}/eval/datasets`),
  createEvalDataset: (kbId: string, body: { name: string; items: EvalDatasetItem[] }) =>
    request<EvalDataset>(`/api/knowledge-bases/${kbId}/eval/datasets`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  createSyntheticDataset: (kbId: string, body: { name: string; num_questions: number }) =>
    request<EvalDataset>(`/api/knowledge-bases/${kbId}/eval/datasets/synthetic`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  deleteEvalDataset: (datasetId: string) => request<void>(`/api/eval/datasets/${datasetId}`, { method: "DELETE" }),
  listEvalRuns: (kbId: string) => request<EvalRunSummary[]>(`/api/knowledge-bases/${kbId}/eval/runs`),
  getEvalRun: (runId: string) => request<EvalRun>(`/api/eval/runs/${runId}`),
  createEvalRun: (kbId: string, body: { dataset_id: string; modes: RetrievalMode[]; ks: number[] }) =>
    request<EvalRun>(`/api/knowledge-bases/${kbId}/eval/runs`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
};

export interface StreamHandlers {
  onSession?: (data: { session_id: string; title: string }) => void;
  onStep?: (node: string) => void;
  onSources?: (data: { search_query: string; sources: SearchResult[]; timings: Record<string, number> }) => void;
  onToken?: (text: string) => void;
  onDone?: (msg: ChatMessage) => void;
  onError?: (detail: string) => void;
}

export async function streamChat(
  body: {
    kb_id: string;
    question: string;
    session_id?: string | null;
    mode: RetrievalMode;
    top_k: number;
    document_ids?: string[] | null;
    use_llm?: boolean;
    answer_mode?: AnswerMode;
  },
  handlers: StreamHandlers,
  signal?: AbortSignal
): Promise<void> {
  const res = await fetch(`${API_BASE}/api/chat/stream`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok || !res.body) {
    let detail = `Chat request failed (${res.status})`;
    try {
      const err = await res.json();
      if (err?.detail) detail = String(err.detail);
    } catch {
      /* ignore */
    }
    throw new ApiError(res.status, detail);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const dispatch = (block: string) => {
    const lines = block.split(/\r?\n/);
    let event = "message";
    const dataLines: string[] = [];
    for (const line of lines) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
    }
    if (!dataLines.length) return;
    let payload: unknown;
    try {
      payload = JSON.parse(dataLines.join("\n"));
    } catch {
      return;
    }
    if (event === "session") handlers.onSession?.(payload as { session_id: string; title: string });
    else if (event === "step") handlers.onStep?.((payload as { node: string }).node);
    else if (event === "sources")
      handlers.onSources?.(payload as { search_query: string; sources: SearchResult[]; timings: Record<string, number> });
    else if (event === "token") handlers.onToken?.((payload as { text: string }).text);
    else if (event === "done") handlers.onDone?.(payload as ChatMessage);
    else if (event === "error") handlers.onError?.((payload as { detail: string }).detail || "Stream error");
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buffer.indexOf("\n\n")) !== -1) {
      const block = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 2);
      if (block) dispatch(block);
    }
  }
  if (buffer.trim()) dispatch(buffer.trim());
}

export function formatBytes(bytes: number): string {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let v = bytes;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v >= 10 || i === 0 ? v.toFixed(0) : v.toFixed(1)} ${units[i]}`;
}

export function formatMs(ms?: number | null): string {
  if (ms == null || Number.isNaN(ms)) return "—";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

export function formatRelative(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const s = Math.max(0, Math.floor(diff / 1000));
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(iso).toLocaleDateString();
}
