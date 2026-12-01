import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { getDb } from "@/lib/db";
import { computeRetrievalMetrics } from "@/lib/metrics";
import { RetrievedChunk } from "@/lib/types";

export async function GET() {
  try {
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT r.id as result_id, r.run_id, r.mode, r.question_id, r.group_id,
                r.question, r.language, r.category, r.generated_answer,
                r.source_document, r.retrieved_chunks_json, r.response_time_ms,
                r.error_status, e.correctness, e.faithfulness, e.malayalam_quality,
                e.clarity, e.naturalness, e.grammar, e.terminology,
                e.citation_accuracy, e.hallucination_detected,
                e.failure_category, e.comments, e.evaluated_at
         FROM experiment_results r
         LEFT JOIN evaluations e ON e.result_id = r.id
         ORDER BY r.created_at DESC`
      )
      .all() as Array<Record<string, unknown>>;

    const modes = ["llm_only", "basic_rag", "hybrid_rag"] as const;
    const summaryByMode = modes.map((mode) => {
      const modeRows = rows.filter((r) => r.mode === mode);
      const evaluatedRows = modeRows.filter((r) => r.evaluated_at !== null);

      const avg = (field: string) => {
        const vals = evaluatedRows
          .map((r) => r[field])
          .filter((v): v is number => typeof v === "number");
        if (vals.length === 0) return null;
        return Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2));
      };

      const avgLatencyMs =
        modeRows.length > 0
          ? Math.round(
              modeRows.reduce(
                (acc, r) => acc + Number(r.response_time_ms || 0),
                0
              ) / modeRows.length
            )
          : null;

      const hallucinationCount = evaluatedRows.filter(
        (r) => Boolean(r.hallucination_detected)
      ).length;
      const hallucinationPct =
        evaluatedRows.length > 0
          ? Number(((hallucinationCount / evaluatedRows.length) * 100).toFixed(1))
          : null;

      // Retrieval metrics for RAG modes when source_document is provided
      let avgPrecision: number | null = null;
      let avgRecall: number | null = null;
      let avgMrr: number | null = null;

      if (mode !== "llm_only") {
        const retMetrics = modeRows
          .map((r) => {
            const chunks: RetrievedChunk[] = JSON.parse(
              String(r.retrieved_chunks_json || "[]")
            );
            return computeRetrievalMetrics(
              chunks,
              String(r.source_document || "")
            );
          })
          .filter((m) => m.precision_at_k !== null);

        if (retMetrics.length > 0) {
          avgPrecision = Number(
            (
              retMetrics.reduce((a, b) => a + (b.precision_at_k || 0), 0) /
              retMetrics.length
            ).toFixed(3)
          );
          avgRecall = Number(
            (
              retMetrics.reduce((a, b) => a + (b.recall_at_k || 0), 0) /
              retMetrics.length
            ).toFixed(3)
          );
          avgMrr = Number(
            (
              retMetrics.reduce((a, b) => a + (b.mrr || 0), 0) /
              retMetrics.length
            ).toFixed(3)
          );
        }
      }

      return {
        mode,
        total_runs: modeRows.length,
        evaluated_count: evaluatedRows.length,
        avg_correctness: avg("correctness"),
        avg_faithfulness: mode === "llm_only" ? null : avg("faithfulness"),
        avg_malayalam_quality: avg("malayalam_quality"),
        avg_citation_accuracy:
          mode === "llm_only" ? null : avg("citation_accuracy"),
        hallucination_pct: hallucinationPct,
        avg_latency_ms: avgLatencyMs,
        precision_at_k: avgPrecision,
        recall_at_k: avgRecall,
        mrr: avgMrr,
      };
    });

    const failureCases = rows
      .filter(
        (r) =>
          (r.failure_category && String(r.failure_category).trim() !== "") ||
          Boolean(r.hallucination_detected)
      )
      .map((r) => ({
        result_id: r.result_id,
        mode: r.mode,
        question_id: r.question_id,
        language: r.language,
        question: r.question,
        failure_category: r.failure_category || "Unsupported claim",
        hallucination_detected: Boolean(r.hallucination_detected),
        comments: r.comments || "",
      }));

    return NextResponse.json({
      summary: summaryByMode,
      failure_cases: failureCases,
      total_results: rows.length,
    });
  } catch (err) {
    return NextResponse.json(
      { error: `Failed to fetch evaluations: ${String(err)}` },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const resultId = typeof body.result_id === "string" ? body.result_id : "";
    const runId = typeof body.run_id === "string" ? body.run_id : "";

    if (!resultId || !runId) {
      return NextResponse.json(
        { error: "result_id and run_id are required." },
        { status: 400 }
      );
    }

    const db = getDb();
    const evalId = crypto.randomUUID();
    const evaluatedAt = new Date().toISOString();

    const toScore = (v: unknown) =>
      typeof v === "number" && v >= 1 && v <= 5 ? Math.round(v) : null;

    db.prepare(
      `INSERT INTO evaluations (
        id, result_id, run_id, correctness, faithfulness, malayalam_quality,
        clarity, naturalness, grammar, terminology, citation_accuracy,
        hallucination_detected, failure_category, comments, evaluated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(result_id) DO UPDATE SET
        correctness = excluded.correctness,
        faithfulness = excluded.faithfulness,
        malayalam_quality = excluded.malayalam_quality,
        clarity = excluded.clarity,
        naturalness = excluded.naturalness,
        grammar = excluded.grammar,
        terminology = excluded.terminology,
        citation_accuracy = excluded.citation_accuracy,
        hallucination_detected = excluded.hallucination_detected,
        failure_category = excluded.failure_category,
        comments = excluded.comments,
        evaluated_at = excluded.evaluated_at`
    ).run(
      evalId,
      resultId,
      runId,
      toScore(body.correctness),
      toScore(body.faithfulness),
      toScore(body.malayalam_quality),
      toScore(body.clarity),
      toScore(body.naturalness),
      toScore(body.grammar),
      toScore(body.terminology),
      toScore(body.citation_accuracy),
      body.hallucination_detected ? 1 : 0,
      typeof body.failure_category === "string" ? body.failure_category : "",
      typeof body.comments === "string" ? body.comments : "",
      evaluatedAt
    );

    return NextResponse.json({ saved: true, result_id: resultId, evaluated_at: evaluatedAt });
  } catch (err) {
    return NextResponse.json(
      { error: `Failed to save evaluation: ${String(err)}` },
      { status: 500 }
    );
  }
}
