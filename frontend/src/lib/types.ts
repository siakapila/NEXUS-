export type RetrievalMode = "hybrid_rerank" | "hybrid" | "semantic" | "bm25";
export type AnswerMode = "local" | "llm" | "retrieve";

export interface SystemStatus {
  app: string;
  environment: string;
  database: string;
  embedding: {
    provider: string;
    model: string;
    dim: number;
  };
  reranker: {
    enabled: boolean;
    model: string | null;
  };
  llm: {
    provider: string;
    model: string | null;
    enabled: boolean;
  };
  chunking: {
    chunk_size: number;
    chunk_overlap: number;
  };
  retrieval: {
    candidates: number;
    rrf_k: number;
    default_top_k: number;
  };
  max_upload_mb: number;
}

export interface SystemStats {
  knowledge_bases: number;
  documents: number;
  documents_by_status: Record<string, number>;
  chunks: number;
  pages: number;
  bytes: number;
  sessions: number;
  questions: number;
  eval_runs: number;
}

export interface KnowledgeBase {
  id: string;
  name: string;
  description: string;
  embedding_model: string;
  created_at: string;
  updated_at: string;
  document_count: number;
  chunk_count: number;
  total_pages: number;
  total_bytes: number;
}

export interface DocumentItem {
  id: string;
  kb_id: string;
  filename: string;
  content_type: string;
  size_bytes: number;
  num_pages: number;
  num_chunks: number;
  num_chars: number;
  status: "processing" | "ready" | "failed";
  error: string | null;
  processing_ms: number;
  created_at: string;
  updated_at: string;
}

export interface ChunkItem {
  id: string;
  document_id: string;
  chunk_index: number;
  page_number: number;
  content: string;
  token_count: number;
}

export interface ChunkPage {
  items: ChunkItem[];
  total: number;
}

export interface SearchResult {
  chunk_id: string;
  document_id: string;
  filename: string;
  page_number: number;
  chunk_index: number;
  content: string;
  score: number;
  scores: Record<string, number>;
}

export interface SearchResponse {
  query: string;
  mode: RetrievalMode;
  results: SearchResult[];
  timings_ms: Record<string, number>;
}

export interface Citation extends SearchResult {
  index: number;
  cited: boolean;
}

export interface ChatMessageMeta {
  search_query?: string;
  mode?: RetrievalMode;
  answer_mode?: AnswerMode;
  llm_used?: boolean;
  timings?: Record<string, number>;
  error?: string | null;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations?: Citation[] | null;
  meta?: ChatMessageMeta | null;
  created_at: string;
}

export interface ChatSession {
  id: string;
  kb_id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface ChatSessionDetail extends ChatSession {
  messages: ChatMessage[];
}

export interface EvalDatasetItem {
  query: string;
  relevant_chunk_ids: string[];
}

export interface EvalDataset {
  id: string;
  kb_id: string;
  name: string;
  source: "manual" | "synthetic";
  items: EvalDatasetItem[];
  created_at: string;
}

export interface EvalRunSummary {
  id: string;
  kb_id: string;
  dataset_id: string;
  config: {
    modes: RetrievalMode[];
    ks: number[];
    dataset_name?: string;
    num_queries?: number;
  };
  metrics: Record<string, Record<string, number>>;
  duration_ms: number;
  created_at: string;
}

export interface EvalPerQueryModeResult {
  retrieved: string[];
  first_relevant_rank: number | null;
  reciprocal_rank: number;
  [key: string]: unknown;
}

export interface EvalPerQuery {
  query: string;
  relevant_chunk_ids: string[];
  results: Record<string, EvalPerQueryModeResult>;
}

export interface EvalRun extends EvalRunSummary {
  per_query: EvalPerQuery[];
}
