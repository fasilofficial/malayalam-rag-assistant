import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { getConfig } from "@/lib/config";
import { getDb } from "@/lib/db";
import { detectLanguage, resolveResponseLanguage } from "@/lib/language";
import { generateGroqResponse } from "@/lib/groq";
import {
  retrieveBasicRag,
  retrieveHybridRag,
  extractCitations,
} from "@/lib/retrieval";
import { DatasetQuestion, RetrievalMode, RetrievedChunk, SourceCitation } from "@/lib/types";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const datasetId = typeof body.dataset_id === "string" ? body.dataset_id : "";
    const mode: RetrievalMode =
      body.mode === "basic_rag" || body.mode === "hybrid_rag"
        ? body.mode
        : "llm_only";

    const config = getConfig();
    const topK =
      typeof body.top_k === "number" && body.top_k > 0
        ? Math.min(body.top_k, 20)
        : config.topK;

    if (!datasetId) {
      return NextResponse.json(
        { error: "Please select a dataset to run the experiment." },
        { status: 400 }
      );
    }

    const db = getDb();
    const datasetRow = db
      .prepare("SELECT * FROM datasets WHERE id = ?")
      .get(datasetId) as
      | { id: string; name: string; data_json: string }
      | undefined;

    if (!datasetRow) {
      return NextResponse.json({ error: "Dataset not found." }, { status: 404 });
    }

    if (mode !== "llm_only") {
      const chunkCount = db
        .prepare("SELECT COUNT(*) as count FROM chunks")
        .get() as { count: number };
      if (!chunkCount || chunkCount.count === 0) {
        return NextResponse.json(
          {
            error:
              "Knowledge base is empty. Upload or ingest official documents before running Basic RAG or Hybrid RAG experiments.",
          },
          { status: 400 }
        );
      }
    }

    const questions: DatasetQuestion[] = JSON.parse(datasetRow.data_json);
    const runId = crypto.randomUUID();
    const runCreatedAt = new Date().toISOString();

    db.prepare(
      `INSERT INTO experiment_runs (id, dataset_id, dataset_name, mode, top_k, total_questions, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'running', ?)`
    ).run(runId, datasetRow.id, datasetRow.name, mode, topK, questions.length, runCreatedAt);

    const insertResult = db.prepare(`
      INSERT INTO experiment_results (
        id, run_id, question_id, group_id, question, language, category,
        reference_answer, expected_facts_json, source_document, source_url,
        mode, generated_answer, retrieved_chunks_json, citations_json,
        response_time_ms, error_status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const savedResults = [];

    for (const q of questions) {
      const qStart = Date.now();
      let generatedAnswer = "";
      let retrievedChunks: RetrievedChunk[] = [];
      let citations: SourceCitation[] = [];
      let errorStatus = "";

      try {
        const detectedLang = detectLanguage(q.question);
        const responseLang =
          q.language === "English"
            ? "English"
            : q.language === "Malayalam"
            ? "Malayalam"
            : resolveResponseLanguage(detectedLang, "Auto");

        if (mode === "basic_rag") {
          retrievedChunks = await retrieveBasicRag(q.question, topK);
          citations = extractCitations(retrievedChunks);
        } else if (mode === "hybrid_rag") {
          retrievedChunks = await retrieveHybridRag(q.question, topK);
          citations = extractCitations(retrievedChunks);
        }

        generatedAnswer = await generateGroqResponse({
          question: q.question,
          mode,
          detectedLang,
          responseLang,
          chunks: retrievedChunks,
          modelOverride: typeof body.model === "string" ? body.model : undefined,
        });
      } catch (err) {
        errorStatus = err instanceof Error ? err.message : String(err);
      }

      const elapsed = Date.now() - qStart;
      const resultId = crypto.randomUUID();
      const createdAt = new Date().toISOString();

      insertResult.run(
        resultId,
        runId,
        q.id,
        q.group_id || "",
        q.question,
        q.language,
        q.category || "",
        q.reference_answer || "",
        JSON.stringify(q.expected_facts || []),
        q.source_document || "",
        q.source_url || "",
        mode,
        generatedAnswer,
        JSON.stringify(retrievedChunks),
        JSON.stringify(citations),
        elapsed,
        errorStatus,
        createdAt
      );

      savedResults.push({
        id: resultId,
        question_id: q.id,
        mode,
        response_time_ms: elapsed,
        error_status: errorStatus,
      });
    }

    db.prepare("UPDATE experiment_runs SET status = 'completed' WHERE id = ?").run(
      runId
    );

    return NextResponse.json(
      {
        run: {
          id: runId,
          dataset_id: datasetRow.id,
          dataset_name: datasetRow.name,
          mode,
          top_k: topK,
          total_questions: questions.length,
          status: "completed",
          created_at: runCreatedAt,
        },
        results_summary: savedResults,
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: `Experiment execution failed: ${String(err)}` },
      { status: 500 }
    );
  }
}
