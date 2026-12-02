import { DatabaseSync } from "node:sqlite";
import { getConfig } from "./config";

const globalForDb = globalThis as unknown as {
  __malayalamRagDb?: DatabaseSync;
};

export function getDb(): DatabaseSync {
  if (globalForDb.__malayalamRagDb) {
    return globalForDb.__malayalamRagDb;
  }

  const config = getConfig();
  const db = new DatabaseSync(config.databasePath);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");

  db.exec(`
    CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      department TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT '',
      source_url TEXT NOT NULL DEFAULT '',
      language TEXT NOT NULL DEFAULT 'Malayalam/English',
      doc_type TEXT NOT NULL,
      file_path TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'indexed',
      chunk_count INTEGER NOT NULL DEFAULT 0,
      error_message TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS chunks (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL,
      chunk_index INTEGER NOT NULL,
      content TEXT NOT NULL,
      page_number INTEGER,
      metadata_json TEXT NOT NULL,
      FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_chunks_document_id ON chunks(document_id);

    CREATE TABLE IF NOT EXISTS datasets (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      is_sample INTEGER NOT NULL DEFAULT 0,
      question_count INTEGER NOT NULL DEFAULT 0,
      data_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS experiment_runs (
      id TEXT PRIMARY KEY,
      dataset_id TEXT NOT NULL,
      dataset_name TEXT NOT NULL,
      mode TEXT NOT NULL,
      top_k INTEGER NOT NULL DEFAULT 5,
      total_questions INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'completed',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS experiment_results (
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL,
      question_id TEXT NOT NULL,
      group_id TEXT NOT NULL DEFAULT '',
      question TEXT NOT NULL,
      language TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT '',
      reference_answer TEXT NOT NULL DEFAULT '',
      expected_facts_json TEXT NOT NULL DEFAULT '[]',
      source_document TEXT NOT NULL DEFAULT '',
      source_url TEXT NOT NULL DEFAULT '',
      mode TEXT NOT NULL,
      generated_answer TEXT NOT NULL DEFAULT '',
      retrieved_chunks_json TEXT NOT NULL DEFAULT '[]',
      citations_json TEXT NOT NULL DEFAULT '[]',
      response_time_ms INTEGER NOT NULL DEFAULT 0,
      error_status TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (run_id) REFERENCES experiment_runs(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_results_run_id ON experiment_results(run_id);

    CREATE TABLE IF NOT EXISTS evaluations (
      id TEXT PRIMARY KEY,
      result_id TEXT NOT NULL UNIQUE,
      run_id TEXT NOT NULL,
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
      hallucination_detected INTEGER NOT NULL DEFAULT 0,
      failure_category TEXT NOT NULL DEFAULT '',
      comments TEXT NOT NULL DEFAULT '',
      evaluated_at TEXT NOT NULL,
      FOREIGN KEY (result_id) REFERENCES experiment_results(id) ON DELETE CASCADE,
      FOREIGN KEY (run_id) REFERENCES experiment_runs(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS chats (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL DEFAULT 'New Chat',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS chat_messages (
      id TEXT PRIMARY KEY,
      chat_id TEXT NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      mode TEXT,
      detected_language TEXT,
      response_language TEXT,
      sources_json TEXT NOT NULL DEFAULT '[]',
      latency_ms INTEGER,
      error TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (chat_id) REFERENCES chats(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_chat_messages_chat_id ON chat_messages(chat_id);

    CREATE TABLE IF NOT EXISTS shared_memory (
      id TEXT PRIMARY KEY,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  // Safe migrations for existing SQLite databases
  const evalCols = db
    .prepare("PRAGMA table_info(evaluations)")
    .all() as Array<{ name: string }>;
  const colNames = new Set(evalCols.map((c) => c.name));
  if (!colNames.has("completeness")) {
    db.exec("ALTER TABLE evaluations ADD COLUMN completeness INTEGER;");
  }
  if (!colNames.has("relevance")) {
    db.exec("ALTER TABLE evaluations ADD COLUMN relevance INTEGER;");
  }

  globalForDb.__malayalamRagDb = db;
  return db;
}
