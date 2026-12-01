export type RetrievalMode = "llm_only" | "basic_rag" | "hybrid_rag";

export interface SourceCitation {
  document_id: string;
  document_name: string;
  department: string;
  category: string;
  page_number: number | null;
  source_url: string;
  score?: number;
  snippet?: string;
}

export interface RetrievedChunk {
  id: string;
  document_id: string;
  document_name: string;
  department: string;
  category: string;
  source_url: string;
  page_number: number | null;
  language: string;
  content: string;
  score: number;
  vector_score?: number;
  bm25_score?: number;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  mode?: RetrievalMode;
  detected_language?: string;
  response_language?: string;
  sources?: SourceCitation[];
  latency_ms?: number;
  error?: string;
}

export interface DocumentRecord {
  id: string;
  name: string;
  department: string;
  category: string;
  source_url: string;
  language: string;
  doc_type: "pdf" | "txt" | "url";
  file_path: string;
  status: "indexed" | "error" | "processing";
  chunk_count: number;
  error_message: string;
  created_at: string;
}

export interface DatasetQuestion {
  id: string;
  group_id?: string;
  question: string;
  language: "Malayalam" | "English" | "Manglish" | string;
  category: string;
  reference_answer: string;
  expected_facts: string[];
  source_url: string;
  source_document: string;
  reference_document_id?: string;
}

export interface DatasetRecord {
  id: string;
  name: string;
  description: string;
  is_sample: boolean;
  question_count: number;
  questions: DatasetQuestion[];
  created_at: string;
}

export interface ExperimentRun {
  id: string;
  dataset_id: string;
  dataset_name: string;
  mode: RetrievalMode;
  top_k: number;
  total_questions: number;
  status: string;
  created_at: string;
}

export interface ExperimentResult {
  id: string;
  run_id: string;
  question_id: string;
  group_id: string;
  question: string;
  language: string;
  category: string;
  reference_answer: string;
  expected_facts: string[];
  source_document: string;
  source_url: string;
  mode: RetrievalMode;
  generated_answer: string;
  retrieved_chunks: RetrievedChunk[];
  citations: SourceCitation[];
  response_time_ms: number;
  error_status: string;
  created_at: string;
}

export interface HumanEvaluation {
  id: string;
  result_id: string;
  run_id: string;
  correctness: number | null;
  faithfulness: number | null;
  malayalam_quality: number | null;
  clarity: number | null;
  naturalness: number | null;
  grammar: number | null;
  terminology: number | null;
  citation_accuracy: number | null;
  hallucination_detected: boolean;
  failure_category: string;
  comments: string;
  evaluated_at: string;
}
