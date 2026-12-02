import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { computeRetrievalMetrics } from "@/lib/metrics";
import { RetrievedChunk } from "@/lib/types";

export async function GET(req: NextRequest) {
  try {
    const db = getDb();
    const runId = req.nextUrl.searchParams.get("run_id");

    const runs = db
      .prepare("SELECT * FROM experiment_runs ORDER BY created_at DESC")
      .all();

    if (runId) {
      const rawResults = db
        .prepare(
          `SELECT r.*, e.id as eval_id, e.correctness, e.completeness, e.relevance,
                  e.faithfulness, e.malayalam_quality, e.clarity, e.naturalness,
                  e.grammar, e.terminology, e.citation_accuracy, e.hallucination_detected,
                  e.failure_category, e.comments, e.evaluated_at
           FROM experiment_results r
           LEFT JOIN evaluations e ON e.result_id = r.id
           WHERE r.run_id = ?
           ORDER BY r.rowid ASC`
        )
        .all(runId) as Array<Record<string, unknown>>;

      const results = rawResults.map((row) => {
        const retrievedChunks: RetrievedChunk[] = JSON.parse(
          String(row.retrieved_chunks_json || "[]")
        );
        const retrievalMetrics =
          row.mode !== "llm_only"
            ? computeRetrievalMetrics(
                retrievedChunks,
                String(row.source_document || "")
              )
            : { precision_at_k: null, recall_at_k: null, mrr: null };

        return {
          id: row.id,
          run_id: row.run_id,
          question_id: row.question_id,
          group_id: row.group_id,
          question: row.question,
          language: row.language,
          category: row.category,
          reference_answer: row.reference_answer,
          expected_facts: JSON.parse(String(row.expected_facts_json || "[]")),
          source_document: row.source_document,
          source_url: row.source_url,
          mode: row.mode,
          generated_answer: row.generated_answer,
          retrieved_chunks: retrievedChunks,
          citations: JSON.parse(String(row.citations_json || "[]")),
          response_time_ms: row.response_time_ms,
          error_status: row.error_status,
          created_at: row.created_at,
          retrieval_metrics: retrievalMetrics,
          evaluation: row.eval_id
            ? {
                id: row.eval_id,
                correctness: row.correctness,
                completeness: row.completeness,
                relevance: row.relevance,
                faithfulness: row.faithfulness,
                malayalam_quality: row.malayalam_quality,
                clarity: row.clarity,
                naturalness: row.naturalness,
                grammar: row.grammar,
                terminology: row.terminology,
                citation_accuracy: row.citation_accuracy,
                hallucination_detected: Boolean(row.hallucination_detected),
                failure_category: row.failure_category,
                comments: row.comments,
                evaluated_at: row.evaluated_at,
              }
            : null,
        };
      });

      return NextResponse.json({ runs, results });
    }

    return NextResponse.json({ runs });
  } catch (err) {
    return NextResponse.json(
      { error: `Failed to fetch experiments: ${String(err)}` },
      { status: 500 }
    );
  }
}
