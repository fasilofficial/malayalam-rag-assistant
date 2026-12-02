-- Enable pgvector extension for vector similarity search
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  department TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT '',
  source_url TEXT NOT NULL DEFAULT '',
  language TEXT NOT NULL DEFAULT 'Malayalam/English',
  doc_type TEXT NOT NULL,
  file_path TEXT NOT NULL DEFAULT '',
  raw_text TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'indexed',
  chunk_count INTEGER NOT NULL DEFAULT 0,
  error_message TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS chunks (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL,
  content TEXT NOT NULL,
  page_number INTEGER,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  embedding vector
);

CREATE INDEX IF NOT EXISTS idx_chunks_document_id ON chunks(document_id);

-- Vector similarity search RPC
CREATE OR REPLACE FUNCTION match_chunks (
  query_embedding vector,
  match_count INT DEFAULT 5
)
RETURNS TABLE (
  id TEXT,
  document_id TEXT,
  chunk_index INT,
  content TEXT,
  page_number INT,
  metadata_json JSONB,
  similarity FLOAT
)
LANGUAGE SQL STABLE
AS $$
  SELECT
    c.id,
    c.document_id,
    c.chunk_index,
    c.content,
    c.page_number,
    c.metadata_json,
    1 - (c.embedding <=> query_embedding) AS similarity
  FROM chunks c
  WHERE c.embedding IS NOT NULL
  ORDER BY c.embedding <=> query_embedding
  LIMIT match_count;
$$;

CREATE TABLE IF NOT EXISTS datasets (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  is_sample BOOLEAN NOT NULL DEFAULT FALSE,
  question_count INTEGER NOT NULL DEFAULT 0,
  data_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS experiment_runs (
  id TEXT PRIMARY KEY,
  dataset_id TEXT NOT NULL,
  dataset_name TEXT NOT NULL,
  mode TEXT NOT NULL,
  top_k INTEGER NOT NULL DEFAULT 5,
  total_questions INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'completed',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS experiment_results (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES experiment_runs(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL,
  group_id TEXT NOT NULL DEFAULT '',
  question TEXT NOT NULL,
  language TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  reference_answer TEXT NOT NULL DEFAULT '',
  expected_facts_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  source_document TEXT NOT NULL DEFAULT '',
  source_url TEXT NOT NULL DEFAULT '',
  mode TEXT NOT NULL,
  generated_answer TEXT NOT NULL DEFAULT '',
  retrieved_chunks_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  citations_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  response_time_ms INTEGER NOT NULL DEFAULT 0,
  error_status TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_results_run_id ON experiment_results(run_id);

CREATE TABLE IF NOT EXISTS evaluations (
  id TEXT PRIMARY KEY,
  result_id TEXT NOT NULL UNIQUE REFERENCES experiment_results(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES experiment_runs(id) ON DELETE CASCADE,
  correctness INTEGER,
  completeness INTEGER,
  relevance INTEGER,
  faithfulness INTEGER,
  malayalam_quality INTEGER,
  clarity INTEGER,
  naturalness INTEGER,
  grammar INTEGER,
  terminology INTEGER,
  citation_accuracy INTEGER,
  hallucination_detected BOOLEAN NOT NULL DEFAULT FALSE,
  failure_category TEXT NOT NULL DEFAULT '',
  comments TEXT NOT NULL DEFAULT '',
  evaluated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS chats (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL DEFAULT 'New Chat',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id TEXT PRIMARY KEY,
  chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  mode TEXT,
  detected_language TEXT,
  response_language TEXT,
  sources_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  latency_ms INTEGER,
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chat_messages_chat_id ON chat_messages(chat_id);

CREATE TABLE IF NOT EXISTS shared_memory (
  id TEXT PRIMARY KEY,
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Ensure service_role has full access to all tables, functions, and sequences
GRANT USAGE ON SCHEMA public TO postgres, anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO postgres, service_role;
GRANT ALL ON ALL FUNCTIONS IN SCHEMA public TO postgres, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO postgres, service_role;
