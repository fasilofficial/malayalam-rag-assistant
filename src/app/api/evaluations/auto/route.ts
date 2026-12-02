import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { getSupabase } from "@/lib/supabase";
import { autoEvaluateResult } from "@/lib/autoEvaluator";
import { RetrievalMode, RetrievedChunk, SourceCitation } from "@/lib/types";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const runId =
      typeof body.run_id === "string" &&
      body.run_id.trim() &&
      body.run_id !== "all"
        ? body.run_id.trim()
        : null;
    const modelOverride =
      typeof body.model === "string" && body.model.trim()
        ? body.model.trim()
        : undefined;

    const supabase = getSupabase();
    let query = supabase
      .from("experiment_results")
      .select("*, evaluations(id)");

    if (runId) {
      query = query.eq("run_id", runId);
    }

    const { data: results, error } = await query;

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    let evaluatedCount = 0;

    for (const r of (results || []) as Array<Record<string, unknown>>) {
      const existingEval = Array.isArray(r.evaluations)
        ? r.evaluations[0]
        : r.evaluations;
      if (existingEval) continue;

      const retrievedChunks: RetrievedChunk[] = Array.isArray(
        r.retrieved_chunks_json
      )
        ? (r.retrieved_chunks_json as RetrievedChunk[])
        : JSON.parse(String(r.retrieved_chunks_json || "[]"));

      const citations: SourceCitation[] = Array.isArray(r.citations_json)
        ? (r.citations_json as SourceCitation[])
        : JSON.parse(String(r.citations_json || "[]"));

      const expectedFacts: string[] = Array.isArray(r.expected_facts_json)
        ? (r.expected_facts_json as string[])
        : JSON.parse(String(r.expected_facts_json || "[]"));

      const ev = await autoEvaluateResult({
        question: String(r.question || ""),
        language: String(r.language || "Malayalam"),
        reference_answer: String(r.reference_answer || ""),
        expected_facts: expectedFacts,
        mode: r.mode as RetrievalMode,
        generated_answer: String(r.generated_answer || ""),
        retrieved_chunks: retrievedChunks,
        citations,
        error_status: String(r.error_status || ""),
        modelOverride,
      });

      await supabase.from("evaluations").upsert(
        {
          id: crypto.randomUUID(),
          result_id: String(r.id),
          run_id: String(r.run_id),
          ...ev,
          evaluated_at: new Date().toISOString(),
        },
        { onConflict: "result_id" }
      );

      evaluatedCount++;
    }

    return NextResponse.json({
      evaluated_count: evaluatedCount,
      run_id: runId || "all",
    });
  } catch (err) {
    return NextResponse.json(
      { error: `Auto-evaluation failed: ${String(err)}` },
      { status: 500 }
    );
  }
}
