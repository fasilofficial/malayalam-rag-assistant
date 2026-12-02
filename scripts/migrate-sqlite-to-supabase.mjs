import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = (process.env.SUPABASE_URL || "").trim();
const SUPABASE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error(
    "ERROR: Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env before running this script."
  );
  process.exit(1);
}

const dbPath = path.resolve(process.cwd(), process.env.DATABASE_PATH || "./data/app.db");
const vectorPath = path.resolve(process.cwd(), "./data/vectors/vectors.json");

if (!fs.existsSync(dbPath)) {
  console.error(`ERROR: SQLite database not found at ${dbPath}`);
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const db = new DatabaseSync(dbPath);

// Load vectors map
const vectorMap = new Map();
if (fs.existsSync(vectorPath)) {
  const vectors = JSON.parse(fs.readFileSync(vectorPath, "utf-8"));
  for (const v of vectors) {
    vectorMap.set(v.chunkId, v.embedding);
  }
}

async function upsertTable(table, rows, onConflict = "id") {
  if (!rows || rows.length === 0) {
    console.log(`- ${table}: 0 rows (skipped)`);
    return;
  }
  const { error } = await supabase.from(table).upsert(rows, { onConflict });
  if (error) {
    throw new Error(`Failed migrating ${table}: ${error.message}`);
  }
  console.log(`- ${table}: migrated ${rows.length} row(s)`);
}

async function main() {
  console.log("Starting migration from local SQLite + vectors.json to Supabase...\n");

  // 1. Documents
  const docs = db.prepare("SELECT * FROM documents").all().map((d) => {
    let rawText = "";
    if (d.file_path && fs.existsSync(d.file_path) && d.doc_type === "txt") {
      rawText = JSON.stringify([
        { pageNumber: null, text: fs.readFileSync(d.file_path, "utf-8") },
      ]);
    }
    return {
      id: d.id,
      name: d.name,
      department: d.department || "",
      category: d.category || "",
      source_url: d.source_url || "",
      language: d.language || "Malayalam/English",
      doc_type: d.doc_type,
      file_path: d.file_path || "",
      raw_text: rawText,
      status: d.status || "indexed",
      chunk_count: d.chunk_count || 0,
      error_message: d.error_message || "",
      created_at: d.created_at,
    };
  });
  await upsertTable("documents", docs);

  // 2. Chunks + Embeddings
  const chunks = db.prepare("SELECT * FROM chunks").all().map((c) => ({
    id: c.id,
    document_id: c.document_id,
    chunk_index: c.chunk_index,
    content: c.content,
    page_number: c.page_number ?? null,
    metadata_json: JSON.parse(c.metadata_json || "{}"),
    embedding: vectorMap.get(c.id) || null,
  }));
  await upsertTable("chunks", chunks);

  // 3. Datasets
  const datasets = db.prepare("SELECT * FROM datasets").all().map((ds) => ({
    id: ds.id,
    name: ds.name,
    description: ds.description || "",
    is_sample: Boolean(ds.is_sample),
    question_count: ds.question_count || 0,
    data_json: JSON.parse(ds.data_json || "[]"),
    created_at: ds.created_at,
  }));
  await upsertTable("datasets", datasets);

  // 4. Experiment Runs
  const runs = db.prepare("SELECT * FROM experiment_runs").all();
  await upsertTable("experiment_runs", runs);

  // 5. Experiment Results
  const results = db.prepare("SELECT * FROM experiment_results").all().map((r) => ({
    id: r.id,
    run_id: r.run_id,
    question_id: r.question_id,
    group_id: r.group_id || "",
    question: r.question,
    language: r.language,
    category: r.category || "",
    reference_answer: r.reference_answer || "",
    expected_facts_json: JSON.parse(r.expected_facts_json || "[]"),
    source_document: r.source_document || "",
    source_url: r.source_url || "",
    mode: r.mode,
    generated_answer: r.generated_answer || "",
    retrieved_chunks_json: JSON.parse(r.retrieved_chunks_json || "[]"),
    citations_json: JSON.parse(r.citations_json || "[]"),
    response_time_ms: r.response_time_ms || 0,
    error_status: r.error_status || "",
    created_at: r.created_at,
  }));
  await upsertTable("experiment_results", results);

  // 6. Evaluations
  const evals = db.prepare("SELECT * FROM evaluations").all().map((e) => ({
    id: e.id,
    result_id: e.result_id,
    run_id: e.run_id,
    correctness: e.correctness ?? null,
    completeness: e.completeness ?? null,
    relevance: e.relevance ?? null,
    faithfulness: e.faithfulness ?? null,
    malayalam_quality: e.malayalam_quality ?? null,
    clarity: e.clarity ?? null,
    naturalness: e.naturalness ?? null,
    grammar: e.grammar ?? null,
    terminology: e.terminology ?? null,
    citation_accuracy: e.citation_accuracy ?? null,
    hallucination_detected: Boolean(e.hallucination_detected),
    failure_category: e.failure_category || "",
    comments: e.comments || "",
    evaluated_at: e.evaluated_at,
  }));
  await upsertTable("evaluations", evals);

  // 7. Chats
  const chats = db.prepare("SELECT * FROM chats").all();
  await upsertTable("chats", chats);

  // 8. Chat Messages
  const msgs = db.prepare("SELECT * FROM chat_messages").all().map((m) => ({
    id: m.id,
    chat_id: m.chat_id,
    role: m.role,
    content: m.content,
    mode: m.mode || null,
    detected_language: m.detected_language || null,
    response_language: m.response_language || null,
    sources_json: JSON.parse(m.sources_json || "[]"),
    latency_ms: m.latency_ms ?? null,
    error: m.error || null,
    created_at: m.created_at,
  }));
  await upsertTable("chat_messages", msgs);

  // 9. Shared Memory
  const memory = db.prepare("SELECT * FROM shared_memory").all();
  await upsertTable("shared_memory", memory);

  console.log("\nMigration completed successfully!");
}

main().catch((err) => {
  console.error("Migration error:", err);
  process.exit(1);
});
